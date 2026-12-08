"""Views read only from the database (serve_dashboard.DATABASE_VIEWS, roadmap
B1, 5.69): the registry, its /db/<id>.xml endpoints, the answer contract and
the first view, the live workflow-task list (report_scripts.TASKS_SQL).
Subprocess and the query are mocked; nothing reaches a database."""

import http.client
import os
import re
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
import report_scripts  # noqa: E402
import serve_dashboard as sd  # noqa: E402

ROWS = (b'<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database">'
        b'<Tasks><Details_Collection>'
        b'<Details RecordID="BLD-2026-0001" ProcessId="1" StepId="3" Task="Example Review" Active="Y" Complete="N" />'
        b'</Details_Collection></Tasks></Report>')
EMPTY = (b'<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database">'
         b'<Tasks><Details_Collection /></Tasks></Report>')


class RegistryTests(unittest.TestCase):
    def test_every_view_is_complete_and_points_at_fixed_text(self):
        for view_id, spec in sd.DATABASE_VIEWS.items():
            self.assertRegex(view_id, r"^[a-z][a-z0-9_]*$")
            report = sd._SQL_REPORTS[spec["report"]]
            self.assertIs(getattr(sd, report["sql"]), getattr(report_scripts, report["sql"]))
            self.assertIn(spec["freshness"], ("live", "daily copy", "unknown"))
            self.assertTrue(spec["required"])
            self.assertIn("/db/%s.xml" % view_id, sd.DATABASE_VIEW_PATHS)
            self.assertIn(view_id, sd._database_view_caches)
            # The cache waits at least as long as the query and its PowerShell may take.
            self.assertGreaterEqual(sd._database_view_caches[view_id].wait_timeout,
                                    getattr(sd, report["timeout"]) + 30)

    def test_a_view_answer_is_checked_before_it_is_used(self):
        with mock.patch.object(sd, "_run_sql_report", return_value=ROWS) as run:
            self.assertEqual(sd._fetch_database_view("tasks"), ROWS)
        run.assert_called_once_with("tasks")
        # An empty task list is a real answer (no review work open).
        with mock.patch.object(sd, "_run_sql_report", return_value=EMPTY):
            self.assertEqual(sd._fetch_database_view("tasks"), EMPTY)
        for bad, why in ((b'<Report><Details RecordID="x" Task="y" /></Report>', "missing ProcessId, StepId"),
                         (b"<Report><Details", "not readable XML")):
            with mock.patch.object(sd, "_run_sql_report", return_value=bad):
                with self.assertRaises(sd.SSRSError) as cm:
                    sd._fetch_database_view("tasks")
            self.assertEqual(cm.exception.http_code, 502)
            self.assertIn(why, cm.exception.message)
            self.assertIn("TASKS_SQL", cm.exception.message)

    def test_the_cache_is_single_flight_and_remembers_errors(self):
        cache = sd._SSRSCache(60, 60, 5, func=mock.Mock(side_effect=[ROWS]))
        self.assertEqual(cache.get(), (ROWS, False))
        self.assertEqual(cache.get(), (ROWS, True))
        cache.func.assert_called_once_with()
        failing = sd._SSRSCache(60, 60, 5, func=mock.Mock(side_effect=sd.SSRSError(403, "no")))
        for _ in range(2):
            with self.assertRaises(sd.SSRSError):
                failing.get()
        failing.func.assert_called_once_with()


class EndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._old_cwd = os.getcwd()
        cls._tmp = tempfile.TemporaryDirectory()
        os.chdir(cls._tmp.name)
        cls.server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        os.chdir(cls._old_cwd)
        cls._tmp.cleanup()

    def _req(self, path, method="GET"):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request(method, path)
            resp = conn.getresponse()
            return resp.status, dict(resp.getheaders()), resp.read()
        finally:
            conn.close()

    def test_a_registered_view_is_served_live_with_its_fetch_time(self):
        fresh = sd._SSRSCache(0, 0, 5, func=lambda: sd._fetch_database_view("tasks"))
        with mock.patch.dict(sd._database_view_caches, {"tasks": fresh}), \
             mock.patch.object(sd, "_run_sql_report", return_value=ROWS):
            status, headers, body = self._req("/db/tasks.xml")
        self.assertEqual((status, body), (200, ROWS))
        self.assertEqual(headers["X-Dashboard-Freshness"], "live")
        self.assertRegex(headers["X-Dashboard-Fetched-At"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertEqual(self._req("/db/tasks.xml", "HEAD")[0], 200)

    def test_only_registered_views_exist(self):
        with mock.patch.object(sd, "_run_sql_report") as run:
            for path in ("/db/", "/db/nope.xml", "/db/tasks", "/db/../ssrs.xml", "/db/TASKS.xml",
                         "/db/tasks.xml/x"):
                self.assertEqual(self._req(path)[0], 404, path)
            self.assertEqual(self._req("/db/nope.xml", "HEAD")[0], 404)
        run.assert_not_called()

    def test_a_failing_view_answers_with_its_code_and_advice(self):
        fresh = sd._SSRSCache(0, 0, 5, func=lambda: sd._fetch_database_view("tasks"))
        with mock.patch.dict(sd._database_view_caches, {"tasks": fresh}), \
             mock.patch.object(sd, "_run_sql_report", side_effect=sd.SSRSError(403, "Ask for access.")):
            status, _headers, body = self._req("/db/tasks.xml")
        self.assertEqual((status, body), (403, b"Ask for access."))


class TasksQueryTests(unittest.TestCase):
    SQL = report_scripts.TASKS_SQL

    def test_it_reads_live_data_and_only_creates_its_own_temporary_table(self):
        self.assertTrue(self.SQL.strip().endswith("EXEC (@q) AT ERDBPROD;"))
        upper = self.SQL.upper()
        for word in ("INSERT ", "UPDATE ", "DELETE ", "MERGE ", "ALTER ", "TRUNCATE ", "GRANT "):
            self.assertNotIn(word, upper, word)
        self.assertEqual(re.findall(r"\bINTO\s+(\S+)", self.SQL), ["#tk"])
        self.assertEqual(re.findall(r"\bDROP TABLE\s+(\S+)", self.SQL), ["#tk;"])
        self.assertTrue(all(ord(c) < 128 for c in self.SQL))

    def test_it_returns_identity_assignment_and_flags(self):
        final = self.SQL.split("CREATE CLUSTERED INDEX")[1]
        aliases = set(re.findall(r"\bAS (\w+)\s*(?:,|$)", final, re.M))
        for column in sd.DATABASE_VIEWS["tasks"]["required"] + (
                "AssignedTo", "AssignedDate", "AssignedDept", "ActionBy", "ActionDept",
                "Active", "Complete", "Status", "StatusDate", "ParentTask",
                "Address", "Description", "AccelaID1", "AccelaID2", "AccelaID3"):
            self.assertIn(column, aliases)
        # Current assignment and the last actor come from different columns (A3).
        self.assertIn("B.ASGN_FNAME", self.SQL)
        self.assertIn("B.GA_FNAME", self.SQL)
        self.assertIn("B.SD_CHK_LV1 = ''Y''", self.SQL)


class IssuanceQueryTests(unittest.TestCase):
    """Roadmap C1: the live issuance queue (report_scripts.ISSUANCE_SQL)."""
    SQL = report_scripts.ISSUANCE_SQL

    def test_it_reads_live_data_and_only_creates_its_own_temporary_tables(self):
        self.assertTrue(self.SQL.strip().endswith("EXEC (@q) AT ERDBPROD;"))
        upper = self.SQL.upper()
        for word in ("INSERT ", "UPDATE ", "DELETE ", "MERGE ", "ALTER ", "TRUNCATE ", "GRANT "):
            self.assertNotIn(word, upper, word)
        self.assertEqual(re.findall(r"\bINTO\s+(\S+)", self.SQL), ["#iss", "#fee", "#hold"])
        self.assertEqual(sorted(re.findall(r"\bDROP TABLE\s+(#\w+)", self.SQL)), ["#fee", "#hold", "#iss"])
        self.assertTrue(all(ord(c) < 128 for c in self.SQL))

    def test_fee_and_condition_lines_are_aggregated_before_the_join(self):
        final = self.SQL.split("SELECT A.B1_ALT_ID AS RecordID")[1]
        # The final select joins the per-permit summaries, never the raw lines.
        self.assertNotIn("F4FEEITEM", final)
        self.assertNotIn("B6CONDIT", final)
        fee = self.SQL.split("INTO #fee")[1].split("INTO #hold")[0]
        self.assertIn("GROUP BY f.SERV_PROV_CODE, f.B1_PER_ID1, f.B1_PER_ID2, f.B1_PER_ID3", fee)
        self.assertIn("GF_ITEM_STATUS_FLAG = ''NEW''", self.SQL)
        self.assertIn("B.SD_PRO_DES = ''Permit Issuance''", self.SQL)

    def test_it_returns_every_column_the_page_reads(self):
        final = self.SQL.split("SELECT A.B1_ALT_ID AS RecordID")[1]
        aliases = set(re.findall(r"\bAS (\w+)\s*(?:,|$)", final, re.M)) | {"RecordID"}
        for column in sd.DATABASE_VIEWS["issuance"]["required"]:
            self.assertIn(column, aliases)
        with open(os.path.join(ROOT, "src", "js", "59-issuance.js"), encoding="utf-8") as fh:
            used = set(re.findall(r"\brow\.(\w+)", fh.read()))
        self.assertTrue(used)
        self.assertEqual(used - aliases, set())

    def test_the_page_asks_for_a_registered_view_and_waits_longer(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        url = re.search(r'ISSUANCE_PROXY_URL:\s*"([^"]+)"', config).group(1)
        self.assertEqual(sd.DATABASE_VIEW_PATHS.get(url), "issuance")
        ns = re.search(r'ISSUANCE: \{\s*NAMESPACE:\s*"([^"]+)"', config).group(1)
        self.assertEqual(ns, sd._SQL_REPORTS["issuance"]["ns"])
        ms = int(re.search(r"ISSUANCE_REPORT_TIMEOUT_MS:\s*(\d+)", config).group(1))
        self.assertGreater(ms, sd._database_view_caches["issuance"].wait_timeout * 1000)


class HistoryQueryTests(unittest.TestCase):
    """Roadmap D1: review history for the Metrics panel (report_scripts.HISTORY_SQL)."""
    SQL = report_scripts.HISTORY_SQL

    def config(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            return fh.read()

    def test_it_reads_live_data_and_only_creates_its_own_temporary_table(self):
        self.assertTrue(self.SQL.strip().endswith("EXEC (@q) AT ERDBPROD;"))
        upper = self.SQL.upper()
        for word in ("INSERT ", "UPDATE ", "DELETE ", "MERGE ", "ALTER ", "TRUNCATE ", "GRANT "):
            self.assertNotIn(word, upper, word)
        self.assertEqual(re.findall(r"\bINTO\s+(\S+)", self.SQL), ["#hp"])
        self.assertEqual(re.findall(r"\bDROP TABLE\s+(#\w+)", self.SQL), ["#hp"])
        self.assertTrue(all(ord(c) < 128 for c in self.SQL))

    def test_it_returns_every_column_the_page_reads(self):
        final = self.SQL.split("SELECT A.B1_ALT_ID AS RecordID")[1]
        aliases = set(re.findall(r"\bAS (\w+)\s*(?:,|$)", final, re.M)) | {"RecordID"}
        for column in sd.DATABASE_VIEWS["history"]["required"]:
            self.assertIn(column, aliases)
        with open(os.path.join(ROOT, "src", "js", "91-history.js"), encoding="utf-8") as fh:
            used = set(re.findall(r"\br\.(\w+)", fh.read())) | {"RecordID", "Task", "Status"}
        self.assertEqual(used - aliases - {"ActionBy"}, set())
        self.assertIn("ActionBy", final)

    def test_only_qualifying_task_instances_in_a_stable_order(self):
        # Roadmap R6: the history of a task instance that qualified itself,
        # not every review task on a qualifying permit; ties broken the same
        # way every time.
        self.assertIn("H.RELATION_SEQ_ID = p.RELATION_SEQ_ID AND H.SD_STP_NUM = p.SD_STP_NUM", self.SQL)
        self.assertIn("ORDER BY H.G6_STAT_DD, H.REC_DATE, H.SD_APP_DES)) AS Seq", self.SQL)

    def test_task_names_and_window_match_the_page(self):
        config = self.config()
        for track in ("plan", "zon"):
            names = re.search(track + r':\s*\[([^\]]*)\]', config).group(1)
            for name in re.findall(r'"([^"]+)"', names):
                self.assertEqual(self.SQL.count("''%s''" % name), 2, name)
        days = int(re.search(r"WINDOW_DAYS:\s*(\d+)", config).group(1))
        self.assertIn("DATEADD(day, -%d," % days, self.SQL)

    def test_the_page_asks_for_a_registered_view_and_waits_longer(self):
        config = self.config()
        url = re.search(r'HISTORY_PROXY_URL:\s*"([^"]+)"', config).group(1)
        self.assertEqual(sd.DATABASE_VIEW_PATHS.get(url), "history")
        ns = re.search(r'HISTORY: \{\s*NAMESPACE:\s*"([^"]+)"', config).group(1)
        self.assertEqual(ns, sd._SQL_REPORTS["history"]["ns"])
        ms = int(re.search(r"HISTORY_REPORT_TIMEOUT_MS:\s*(\d+)", config).group(1))
        self.assertGreater(ms, sd._database_view_caches["history"].wait_timeout * 1000)


if __name__ == "__main__":
    unittest.main()


class PageContractTests(unittest.TestCase):
    """The page's side of the task list (src/js/58-tasks.js, 10-config.js)."""

    def read(self, name):
        with open(os.path.join(ROOT, "src", "js", name), encoding="utf-8") as fh:
            return fh.read()

    def test_the_page_asks_for_a_registered_view(self):
        url = re.search(r'TASKS_PROXY_URL:\s*"([^"]+)"', self.read("10-config.js")).group(1)
        self.assertEqual(sd.DATABASE_VIEW_PATHS.get(url), "tasks")
        ns = re.search(r'TASKS: \{\s*NAMESPACE:\s*"([^"]+)"', self.read("10-config.js")).group(1)
        self.assertEqual(ns, sd._SQL_REPORTS["tasks"]["ns"])

    def test_every_column_the_page_reads_is_returned(self):
        final = report_scripts.TASKS_SQL.split("CREATE CLUSTERED INDEX")[1]
        aliases = set(re.findall(r"\bAS (\w+)\s*(?:,|$)", final, re.M))
        used = set(re.findall(r"\brow\.(\w+)", self.read("58-tasks.js")))
        self.assertTrue(used)
        self.assertEqual(used - aliases, set())

    def test_the_page_waits_longer_than_the_server(self):
        ms = int(re.search(r"TASKS_REPORT_TIMEOUT_MS:\s*(\d+)", self.read("10-config.js")).group(1))
        self.assertGreater(ms, sd._database_view_caches["tasks"].wait_timeout * 1000)
