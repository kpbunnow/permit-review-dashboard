"""Views read only from the database (serve_dashboard.DATABASE_VIEWS, roadmap
B1, 5.69): the registry, its /db/<id>.xml endpoints, the answer contract and
the first view, the live workflow-task list (report_scripts.TASKS_SQL).
Subprocess and the query are mocked; nothing reaches a database."""

import no_city; no_city.on()  # no test may reach a city server
import http.client
import os
import re
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
import site_plan_approvals  # noqa: E402
import report_scripts  # noqa: E402
import serve_dashboard as sd  # noqa: E402

ROWS = (b'<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database">'
        b'<Tasks><Details_Collection>'
        b'<Details RecordID="BLD-2026-0001" ProcessId="1" StepId="3" Task="Example Review" Active="Y" Complete="N" />'
        b'</Details_Collection></Tasks></Report>')
EMPTY = (b'<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database">'
         b'<Tasks><Details_Collection /></Tasks></Report>')


class RegistryTests(unittest.TestCase):
    def test_namespace_and_report_name_must_both_match_the_database_source(self):
        answers = [
            ROWS.replace(b'xmlns="DashboardWorkflowTasks"', b'xmlns="Other"'),
            ROWS.replace(b'Name="DashboardWorkflowTasks"', b'Name="Other"'),
            ROWS.replace(b' xmlns="DashboardWorkflowTasks"', b''),
            ROWS.replace(b'<Details RecordID=', b'<Details xmlns="Other" RecordID='),
        ]
        for data in answers:
            with self.subTest(data=data), mock.patch.object(sd, '_run_sql_report', return_value=data):
                with self.assertRaises(sd.SSRSError):
                    sd._fetch_database_view('tasks')

    def test_every_view_is_complete_and_points_at_fixed_text(self):
        for view_id, spec in sd.DATABASE_VIEWS.items():
            self.assertRegex(view_id, r"^[a-z][a-z0-9_]*$")
            report = sd._SQL_REPORTS[spec["report"]]
            # TRIAL-96-G: the location query lives with the match that reads it.
            fixed = site_plan_approvals.PLACES_SQL if view_id == "site_places" else getattr(report_scripts, report["sql"])
            self.assertIs(getattr(sd, report["sql"]), fixed)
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
        root = b'<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks">'
        for bad, why in ((root + b'<Details RecordID="x" Task="y" /></Report>', "missing ProcessId, StepId"),
                         (b"<Report><Details", "not readable XML")):
            with mock.patch.object(sd, "_run_sql_report", return_value=bad):
                with self.assertRaises(sd.SSRSError) as cm:
                    sd._fetch_database_view("tasks")
            self.assertEqual(cm.exception.http_code, 502)
            self.assertIn(why, cm.exception.message)
            self.assertIn("TASKS_SQL", cm.exception.message)

    def test_r8_the_answer_must_be_the_views_own_document_with_a_key_on_every_row(self):
        # Roadmap R8 (5.77): checked before caching, so nothing unusable is
        # ever served as a successful answer.
        root = b'<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks"><Tasks><Details_Collection>'
        tail = b'</Details_Collection></Tasks></Report>'
        bad = (
            (b"<Wrong/>", "wrong root or namespace"),                              # unrelated, empty
            (b'<Report xmlns="Other" Name="Other"><Details_Collection/></Report>', "wrong root or namespace"),
            # The key split across two rows: no row is usable (a union passed).
            (root + b'<Details RecordID="a"/><Details ProcessId="1" StepId="2" Task="Fire Review"/>' + tail,
             "2 rows without RecordID, ProcessId, StepId, Task"),
            (root + b'<Details RecordID="a" ProcessId="1" StepId="2" Task=" "/>' + tail, "1 row without"),
        )
        for data, why in bad:
            with mock.patch.object(sd, "_run_sql_report", return_value=data):
                with self.assertRaises(sd.SSRSError) as cm:
                    sd._fetch_database_view("tasks")
            self.assertIn(why, cm.exception.message)
        # The database serializer always supplies both identity fields; a name
        # alone cannot establish that child rows use the browser namespace.
        named = b'<Report Name="DashboardWorkflowTasks"><Details_Collection/></Report>'
        with mock.patch.object(sd, "_run_sql_report", return_value=named):
            with self.assertRaises(sd.SSRSError):
                sd._fetch_database_view("tasks")

    def test_r8_optional_columns_may_be_null_but_must_exist(self):
        root = b'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection>'
        tail = b'</Details_Collection></Issuance></Report>'
        # FeeNew NULL on one row (the serializer leaves it out): fine.
        ok = (root + b'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordStatus="Open" RecordID="a" Task="Permit Issuance" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1"/>'
              b'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordStatus="Open" RecordID="b" Task="Permit Issuance" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1"/>' + tail)
        with mock.patch.object(sd, "_run_sql_report", return_value=ok):
            self.assertEqual(sd._fetch_database_view("issuance"), ok)
        # A column on no row at all (renamed): refused.
        gone = root + b'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordStatus="Open" RecordID="a" Task="Permit Issuance" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1"/>' + tail
        with mock.patch.object(sd, "_run_sql_report", return_value=gone):
            with self.assertRaises(sd.SSRSError) as cm:
                sd._fetch_database_view("issuance")
        self.assertIn("missing FeeNew", cm.exception.message)

    def test_r8_auto_sources_fall_back_once_on_a_wrong_document(self):
        with mock.patch.object(sd, "ACTIVE_WORKFLOW_SOURCE", "auto"), \
             mock.patch.object(sd, "_run_powershell_active_sql", return_value=b"<Wrong/>") as db, \
             mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<Report r/>") as report, \
             self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sd.fetch_active_workflow_upstream(), b"<Report r/>")
        db.assert_called_once_with()
        report.assert_called_once_with()
        self.assertIn("wrong root or namespace", logs.output[0])

    def test_r8_registry_probes_and_page_agree(self):
        # Invariants that stop the registry, the diagnostics and the page
        # drifting apart: every database view has a live probe, a page URL,
        # the same namespace, and its key is what the page's parser requires.
        probes = [p[0] if isinstance(p, tuple) else p for p in sd.DB_PROBES]
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        pages = {"tasks": "58-tasks.js", "issuance": "59-issuance.js", "issued": "59a-issued.js",
                 "issued_contacts": "59b-issued-contacts.js", "inspections": "59c-inspections.js",
                 "issued_inspections": "59d-issued-inspections.js", "intake": "59e-intake.js",
                 "certificates": "59i-certificates.js", "certificate_contacts": "59b-issued-contacts.js",
                 "history": "91-history.js"}
        # 7.41: the certificate contacts are read by the Issued contacts
        # parser (parseContactRowsXml), so its row checks live in 59b.
        # 6.70: a server-read view (the Inspections routes) has no page URL.
        server_read = set(v for v, s in sd.DATABASE_VIEWS.items() if s.get("reader") == "server")
        self.assertEqual(server_read, {"route_day", "inspection_actuals", "site_places"})
        self.assertEqual(set(pages), set(sd.DATABASE_VIEWS) - server_read)
        for view_id, spec in sd.DATABASE_VIEWS.items():
            self.assertIn("db_%s_live" % view_id, probes)
            if view_id in server_read:
                self.assertNotIn('"/db/%s.xml"' % view_id, config)
                continue
            self.assertIn('"/db/%s.xml"' % view_id, config)
            self.assertIn('NAMESPACE: "%s"' % sd._SQL_REPORTS[spec["report"]]["ns"], config)
            with open(os.path.join(ROOT, "src", "js", pages[view_id]), encoding="utf-8") as fh:
                page = fh.read()
            if spec["role"] == "detail":
                # A scoped source declares its row key (parseScopedAnswer refuses rows without it).
                self.assertIn("required: [%s]" % ", ".join('"%s"' % c for c in spec["required"]), page, view_id)
                continue
            # The fields the page's parser refuses a row without are part of the key.
            needed = set(re.findall(r"!row\.(\w+)", page))
            self.assertTrue(needed, view_id)
            self.assertLessEqual(needed, set(spec["required"]), view_id)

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
        self.assertEqual(headers["X-Dashboard-Schema"], str(sd.DATABASE_VIEWS["tasks"]["schema"]))
        self.assertRegex(headers["X-Dashboard-Fetched-At"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertEqual(self._req("/db/tasks.xml", "HEAD")[0], 200)

    def test_an_answer_says_when_its_read_started_however_it_is_handed_out(self):
        """TRIAL-77: contacts read before a Refresh in the other view can end
        after it, be joined by a later request, or be handed out again from the
        cache. Each time they are dated by the start of their read, also when
        the computer's clock is set back; the fetch time staff see is its end."""
        begun, go, waits, order = threading.Event(), threading.Event(), threading.Event(), []
        base, clock = time.monotonic(), {"passed": 0.0, "back": 0.0}      # moved by hand, so nothing sleeps
        fake = mock.Mock(monotonic=lambda: base + clock["passed"],
                         time=lambda: 4076838000.0 + clock["passed"] - clock["back"])

        class Lock:
            """The cache's own lock; says when a request has to wait for the
            read that holds it, which is what joining a read means."""
            def __init__(self):
                self.lock = threading.Lock()

            def acquire(self, timeout):
                if self.lock.acquire(blocking=False):
                    return True
                waits.set()
                return self.lock.acquire(timeout=timeout)

            def release(self):
                self.lock.release()

        def run(report, **_kw):
            order.append(report)
            if report == "issued_contacts":
                begun.set()
                self.assertTrue(go.wait(10))
            return ROWS

        caches = {v: sd._SSRSCache(20, 5, 10, func=lambda v=v: sd._fetch_database_view(v))
                  for v in ("issued_contacts", "certificate_contacts")}
        caches["issued_contacts"]._fetch_lock = Lock()
        got = {}

        def ask(key):
            got[key] = self._req("/db/issued_contacts.xml")

        with mock.patch.dict(sd._database_view_caches, caches), \
             mock.patch.object(sd, "_run_sql_report", side_effect=run), \
             mock.patch.object(sd, "_database_answer_problem", return_value=None), \
             mock.patch.object(sd.report_cache, "time", fake):
            slow = threading.Thread(target=ask, args=("slow",))
            slow.start()
            self.assertTrue(begun.wait(10))
            clock.update(passed=1.0, back=3600.0)
            _, other, _ = self._req("/db/certificate_contacts.xml")
            joined = threading.Thread(target=ask, args=("joined",))
            joined.start()
            self.assertTrue(waits.wait(10), "the second request must wait for the running read")
            self.assertEqual(got, {})                       # and is not answered before it ends
            clock["passed"] = 3.0
            go.set()
            slow.join(10)
            joined.join(10)
            ask("again")
            conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
            self.addCleanup(conn.close)
            conn.request("GET", "/db/issued_contacts.xml", headers={"X-Dashboard-Snapshot": "new"})
            resp = conn.getresponse()
            resp.read()
            conn.request("GET", "/db/issued_contacts.xml",
                         headers={"X-Dashboard-Snapshot": resp.getheader("X-Dashboard-Snapshot")})
            unchanged = conn.getresponse()
            unchanged.read()
        self.assertEqual(order, ["issued_contacts", "certificate_contacts"])      # two reads in all
        self.assertEqual(unchanged.status, 204)
        name = "X-Dashboard-Read-Started"
        started = {got[k][1][name] for k in ("slow", "joined", "again")} | {unchanged.getheader(name)}
        begins = sd.report_cache._CLOCK_OFFSET + base
        self.assertEqual(started, {str(int(begins * 1000))})
        self.assertEqual(other[name], str(int((begins + 1.0) * 1000)))
        self.assertGreater(got["slow"][1]["X-Dashboard-Fetched-At"], other["X-Dashboard-Fetched-At"])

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

    def test_it_reads_live_data_and_only_creates_its_own_temporary_tables(self):
        self.assertTrue(self.SQL.strip().endswith("EXEC (@q) AT ERDBPROD;"))
        upper = self.SQL.upper()
        for word in ("INSERT ", "UPDATE ", "DELETE ", "MERGE ", "ALTER ", "TRUNCATE ", "GRANT "):
            self.assertNotIn(word, upper, word)
        self.assertEqual(re.findall(r"\bINTO\s+(\S+)", self.SQL), ["#tk", "#tkeys", "#trecords", "#tparents"])
        self.assertEqual(re.findall(r"\bDROP TABLE\s+(\S+)", self.SQL), ["#tparents;", "#trecords;", "#tkeys;", "#tk;"])
        self.assertTrue(all(ord(c) < 128 for c in self.SQL))

    def test_it_returns_identity_assignment_and_flags(self):
        final = self.SQL.split("SELECT r.RecordID AS RecordID,")[1]
        aliases = {"RecordID"} | set(re.findall(r"\bAS (\w+)\s*(?:,|$)", final, re.M))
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
        self.assertEqual(re.findall(r"\bINTO\s+(\S+)", self.SQL), ["#iss", "#fee", "#hold", "#bld"])
        self.assertEqual(sorted(re.findall(r"\bDROP TABLE\s+(#\w+)", self.SQL)), ["#bld", "#fee", "#hold", "#iss"])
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

    def test_no_review_queue_and_diagnostics_share_one_fixed_population(self):
        shared = report_scripts.remote_text(report_scripts.ISSUANCE_CANDIDATE_FROM_SQL)
        self.assertIn(shared, self.SQL)
        for name in ('db_issuance_live', 'db_issuance_fees_new', 'db_issuance_no_review'):
            self.assertIn(shared, dict(report_scripts.DB_PROBES)[name])
        self.assertIn("t.REVIEW_BASIS AS NoReviewReason", self.SQL)
        self.assertIn("THEN 'no_tasks'", report_scripts.ISSUANCE_REVIEW_BASIS_SQL)
        self.assertIn("THEN 'not_required'", report_scripts.ISSUANCE_REVIEW_BASIS_SQL)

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
    def test_cap_ranking_and_payload_use_the_same_nonempty_status_population(self):
        # A recent blank status must not rank an old instance ahead of
        # measurable work while disappearing from the returned boundary.
        ranking, payload = report_scripts.HISTORY_SQL.split("CREATE CLUSTERED INDEX", 1)
        predicate = "NULLIF(H.SD_APP_DES,'''') IS NOT NULL"
        self.assertIn(predicate, ranking)
        self.assertIn(predicate, payload)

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
        # The outer SELECT (5.87) is what reaches the page: passed-through
        # s.<column>s and its own aliases.
        final = re.split(r"SELECT(?: TOP \(\d+\))? s.RecordID", self.SQL)[1].split("FROM (")[0]
        aliases = set(re.findall(r"(?:\bs\.|\bAS )(\w+)\s*(?:,|$)", final, re.M)) | {"RecordID"}
        for column in sd.DATABASE_VIEWS["history"]["required"]:
            self.assertIn(column, aliases)
        with open(os.path.join(ROOT, "src", "js", "91-history.js"), encoding="utf-8") as fh:
            used = set(re.findall(r"\br\.(\w+)", fh.read())) | {"RecordID", "Task", "Status"}
        self.assertEqual(used - aliases - {"ActionBy"}, set())
        self.assertIn("ActionBy", final)

    def test_reads_only_columns_the_live_history_table_has(self):
        # 6.11: the live GPROCESS_HISTORY (checked in INFORMATION_SCHEMA on
        # December 9) has no G6_STAT_DD or GA_FNAME / GA_LNAME; reading them
        # failed the whole query ("Invalid column name"). Its status date is
        # SD_APP_DD and its action-by names are G6_ISS_FNAME / G6_ISS_LNAME.
        verified = {"SERV_PROV_CODE", "B1_PER_ID1", "B1_PER_ID2", "B1_PER_ID3", "RELATION_SEQ_ID",
                    "SD_STP_NUM", "SD_PRO_DES", "SD_APP_DES", "SD_APP_DD", "REC_DATE",
                    "G6_ISS_FNAME", "G6_ISS_LNAME"}
        probe = dict(report_scripts.DB_PROBES)["db_history_live"]
        for text in (self.SQL, probe):
            used = set(re.findall(r"\bH\.([A-Z0-9_]+)", text))
            self.assertTrue(used, text[:40])
            self.assertEqual(used - verified, set())

    def test_only_qualifying_task_instances_in_a_stable_order(self):
        # Roadmap R6: the history of a task instance that qualified itself,
        # not every review task on a qualifying permit; ties broken the same
        # way every time.
        self.assertIn("H.RELATION_SEQ_ID = p.RELATION_SEQ_ID AND H.SD_STP_NUM = p.SD_STP_NUM", self.SQL)
        self.assertIn("ORDER BY H.SD_APP_DD, H.REC_DATE, H.SD_APP_DES) AS SeqN", self.SQL)
        self.assertIn("CONVERT(varchar(20), s.SeqN) AS Seq,", self.SQL)
        self.assertIn("ORDER BY s.RecordID, s.RelSeq, s.StepNum, s.SeqN;", self.SQL)

    def test_the_payload_is_bounded_and_says_so(self):
        # Roadmap F7 (5.87): a hard cap on task instances (most recently
        # active first, a deterministic tie-break) and on statuses per
        # instance, never a silent cut: one extra instance is selected only
        # to set Bounded, and an over-long instance is marked Truncated. The
        # page's caps equal the query's.
        config = self.config()
        tasks = int(re.search(r"MAX_TASKS:\s*(\d+)", config).group(1))
        statuses = int(re.search(r"MAX_STATUSES:\s*(\d+)", config).group(1))
        self.assertIn("SELECT TOP (%d) H.SERV_PROV_CODE" % (tasks + 1), self.SQL)
        self.assertIn("ROW_NUMBER() OVER (ORDER BY MAX(H.SD_APP_DD) DESC, H.B1_PER_ID1", self.SQL)
        self.assertIn("ORDER BY MAX(H.SD_APP_DD) DESC, H.B1_PER_ID1", self.SQL)
        self.assertIn("WHERE Rk > %d) THEN ''Y'' END;" % tasks, self.SQL)
        self.assertIn("WHERE s.Rk <= %d AND s.SeqN <= %d" % (tasks, statuses), self.SQL)
        self.assertIn("CASE WHEN s.SeqTotal > %d THEN ''Y'' END AS Truncated," % statuses, self.SQL)
        self.assertIn("@bounded AS Bounded", self.SQL)
        self.assertEqual(sd.DATABASE_VIEWS["history"]["bounds"],
                         {"tasks": tasks, "statuses_per_task": statuses})
        # Flags are NULL normally, so ordinary rows carry no extra attributes.
        self.assertNotIn("ELSE", re.split(r"SELECT(?: TOP \(\d+\))? s.RecordID", self.SQL)[1].split("FROM (")[0])

    def test_task_names_and_window_match_the_page(self):
        config = self.config()
        for track in ("plan", "zon"):
            names = re.search(track + r':\s*\[([^\]]*)\]', config).group(1)
            for name in re.findall(r'"([^"]+)"', names):
                self.assertEqual(self.SQL.count("''%s''" % name), 2, name)
        days = int(re.search(r"HISTORY: \{[\s\S]*?WINDOW_DAYS:\s*(\d+)", config).group(1))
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
        final = report_scripts.TASKS_SQL.split("SELECT r.RecordID AS RecordID,")[1]
        aliases = {"RecordID"} | set(re.findall(r"\bAS (\w+)\s*(?:,|$)", final, re.M))
        used = set(re.findall(r"\brow\.(\w+)", self.read("58-tasks.js")))
        self.assertTrue(used)
        self.assertEqual(used - aliases, set())

    def test_the_page_waits_longer_than_the_server(self):
        ms = int(re.search(r"TASKS_REPORT_TIMEOUT_MS:\s*(\d+)", self.read("10-config.js")).group(1))
        self.assertGreater(ms, sd._database_view_caches["tasks"].wait_timeout * 1000)


class FoundationContractTests(unittest.TestCase):
    def test_history_schema_agrees_with_the_on_demand_page_loader(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        schema = int(re.search(r'HISTORY: \{\s*NAMESPACE: "[^"]+",\s*SCHEMA: (\d+)', config).group(1))
        self.assertEqual(schema, sd.DATABASE_VIEWS["history"]["schema"])

    """Foundation F3: every database view says what a row is and what its
    answer covers, and the page's source contract says the same."""

    def test_every_view_declares_grain_and_scope(self):
        for view_id, view in sd.DATABASE_VIEWS.items():
            self.assertTrue(view.get("grain"), view_id)
            self.assertTrue(view.get("scope"), view_id)
            self.assertIsInstance(view.get("schema"), int, view_id)

    def test_every_report_endpoint_has_a_schema_version(self):
        self.assertEqual(set(sd.REPORT_SCHEMA), set(sd.REPORT_ENDPOINTS))
        for path, version in sd.REPORT_SCHEMA.items():
            self.assertIsInstance(version, int, path)

    def test_page_contracts_match_server_scope(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "src", "js", "57-reports.js"), encoding="utf-8") as f:
            page = f.read()
        for view_id, view in sd.DATABASE_VIEWS.items():
            if view["role"] in ("history", "detail") or view.get("reader") == "server":
                continue    # read by 91-history.js / SCOPED_SOURCES / the server, not a REPORT_SOURCES entry
            self.assertIn('grain: "%s"' % view["grain"], page, view_id)
            self.assertIn('scope: "%s"' % view["scope"], page, view_id)

    def test_page_and_server_agree_on_each_answer_format(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "src", "js", "57-reports.js"), encoding="utf-8") as f:
            page = f.read()
        starts = [(m.group(1), m.start()) for m in re.finditer(r"\n  (\w+): \{ label:", page)]
        blocks = {}
        for i, (name, at) in enumerate(starts):
            end = starts[i + 1][1] if i + 1 < len(starts) else page.index("\n};", at)
            blocks[name] = page[at:end]
        server = {"main": sd.REPORT_SCHEMA[sd.PROXY_PATH],
                  "historic": sd.REPORT_SCHEMA[sd.HISTORIC_PROXY_PATH],
                  "landuse": sd.REPORT_SCHEMA[sd.LAND_USE_PROXY_PATH],
                  "issuance": sd.DATABASE_VIEWS["issuance"]["schema"],
                  "issued": sd.DATABASE_VIEWS["issued"]["schema"],
                  "issuedContacts": sd.DATABASE_VIEWS["issued_contacts"]["schema"],
                  "issuedInspections": sd.DATABASE_VIEWS["issued_inspections"]["schema"],
                  "intake": sd.DATABASE_VIEWS["intake"]["schema"],
                  "certificates": sd.DATABASE_VIEWS["certificates"]["schema"],
                  "certificateContacts": sd.DATABASE_VIEWS["certificate_contacts"]["schema"],
                  "siteApprovals": sd.DERIVED_ANSWERS[sd.SITE_APPROVALS_PATH]["schema"],
                  "tasks": sd.DATABASE_VIEWS["tasks"]["schema"]}
        self.assertEqual(set(blocks), set(server))
        for name, version in server.items():
            m = re.search(r"schema: (\d+)", blocks[name])
            self.assertIsNotNone(m, name)
            self.assertEqual(int(m.group(1)), version, name)
