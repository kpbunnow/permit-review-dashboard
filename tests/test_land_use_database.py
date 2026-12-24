"""Land Use straight from the database while its report is not published
(serve_dashboard.py, LAND_USE_SOURCE, 5.48).

The parsing and fallback tests run everywhere with subprocess mocked. The last
class runs the REAL PowerShell script on Windows (the CI runner) in its
self-test mode, which writes a small built-in table instead of querying the
database, so the XML writing is checked on Windows PowerShell 5.1 itself.
"""

import no_city; no_city.on()  # no test may reach a city server
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import serve_dashboard as sd  # noqa: E402

NS = "{Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks}"


def _completed(stdout, returncode=0):
    return subprocess.CompletedProcess(args=[], returncode=returncode,
                                       stdout=stdout.encode("utf-8"), stderr=b"")


class FallbackTests(unittest.TestCase):
    # Roadmap A5 (5.68): auto is database-first, as for the other two sources.
    # These replace the 5.48-5.67 tests that locked "report first, database only
    # while unpublished".
    ROWS = (b'<Report xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks" Name="Land Use Active Workflow Tasks" '
            b'DashboardSource="database"><TaskTablix><Details_Collection>'
            b'<Details Det_RecordId="LNDUSE-2026-00001" Det_Task="Planning Review" />'
            b'</Details_Collection></TaskTablix></Report>')

    def setUp(self):
        saved = sd.LAND_USE_SOURCE
        self.addCleanup(lambda: setattr(sd, "LAND_USE_SOURCE", saved))
        sd.LAND_USE_SOURCE = "auto"
        # 6.14: the database step tries live Accela data first. These tests
        # (written before it) cover the daily copy, so the live query fails
        # here as it does for an account without the ERDBPROD link.
        live = mock.patch.object(sd, "_run_powershell_land_use_live_sql",
                                 side_effect=sd.SSRSError(403, "no link access"))
        live.start()
        self.addCleanup(live.stop)

    def test_auto_reads_the_database_and_does_not_touch_the_report(self):
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_sql", return_value=self.ROWS):
            self.assertEqual(sd.fetch_land_use_upstream(), self.ROWS)
        fetch.assert_not_called()

    @staticmethod
    def answer(named, unnamed):
        """`named` rows with a task and `unnamed` without: missing, empty or blank."""
        rows = [b'<Details Det_RecordId="LNDUSE-2099-%05d" Det_Task="Planning Review" />' % i for i in range(named)] + [
            b'<Details Det_RecordId="LNDUSE-2099-%05d"%s />' % (named + i, (b"", b' Det_Task=""', b' Det_Task="  "')[i % 3]) for i in range(unnamed)]
        return FallbackTests.ROWS.replace(b'<Details Det_RecordId="LNDUSE-2026-00001" Det_Task="Planning Review" />', b"".join(rows))

    def test_how_many_tasks_without_a_name_still_leave_the_answer_usable(self):
        """TRIAL-118: the page's own table (tests/js/site-plan-cases.test.js)."""
        with open(os.path.join(os.path.dirname(__file__), "fixtures", "land_use_unnamed.json"), encoding="utf-8") as fh:
            table = json.load(fh)["answers"]
        for named, unnamed, used in table:
            if named:                                        # with no name at all the column itself is missing
                self.assertEqual(sd._land_use_answer_problem(self.answer(named, unnamed), "land_use") == "", used, (named, unnamed))
        self.assertIn("without a task name", sd._land_use_answer_problem(self.answer(0, 3), "land_use"))

    def test_a_blank_name_is_what_the_page_reads_as_blank(self):
        with open(os.path.join(os.path.dirname(__file__), "fixtures", "land_use_unnamed.json"), encoding="utf-8") as fh:
            table = json.load(fh)
        for texts, used in ((table["blank"], False), (table["named"], True)):
            for text in texts:
                root = ET.fromstring(self.answer(1, 0))
                rows = next(root.iter(NS + "Details_Collection"))
                ET.SubElement(rows, NS + "Details", {"Det_RecordId": "LNDUSE-2099-00009", "Det_Task": text})
                self.assertEqual(sd._land_use_answer_problem(ET.tostring(root), "land_use") == "", used, repr(text))
        self.assertEqual(sd._page_value("\ufeffx "), "x")

    def test_too_many_unnamed_tasks_try_the_next_source(self):
        lost, whole = self.answer(3, 5), self.answer(5, 1)
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_land_use_live_sql", return_value=lost), \
             mock.patch.object(sd, "_run_powershell_sql", return_value=whole):
            self.assertEqual(sd.fetch_land_use_upstream(), whole, "the daily copy, with its one gap")
        fetch.assert_not_called()
        with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<Report/>") as fetch, \
             mock.patch.object(sd, "_run_powershell_sql", return_value=lost):
            self.assertEqual(sd.fetch_land_use_upstream(), b"<Report/>")
        fetch.assert_called_once()

    def test_an_empty_site_plan_answer_is_legitimate(self):
        # The one-year window can genuinely be empty; only the active workflow is never empty.
        empty = (b'<Report xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks" Name="Land Use Active Workflow Tasks" '
                 b'DashboardSource="database"><TaskTablix><Details_Collection /></TaskTablix></Report>')
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_sql", return_value=empty):
            self.assertEqual(sd.fetch_land_use_upstream(), empty)
        fetch.assert_not_called()

    def test_a_failing_database_falls_back_to_the_report_once(self):
        with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<Report r/>") as fetch, \
             mock.patch.object(sd, "_run_powershell_sql", side_effect=sd.SSRSError(403, "no access")) as sql, \
             self.assertLogs("permit_dashboard", "WARNING"):
            self.assertEqual(sd.fetch_land_use_upstream(), b"<Report r/>")
        fetch.assert_called_once_with(sd.LAND_USE_URL)
        sql.assert_called_once_with()

    def test_when_both_fail_the_error_names_both_and_leads_with_the_database(self):
        # The report is not published, so the database's reason is the useful one.
        missing = sd.SSRSError(500, "Report server: The item '/Prod/...' cannot be found. (rsItemNotFound)")
        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=missing), \
             mock.patch.object(sd, "_run_powershell_sql", side_effect=sd.SSRSError(403, "Ask for read access.")), \
             self.assertLogs("permit_dashboard", "WARNING"):
            with self.assertRaises(sd.SSRSError) as cm:
                sd.fetch_land_use_upstream()
        self.assertEqual(cm.exception.http_code, 403)
        self.assertIn("Database: Ask for read access.", cm.exception.message)
        self.assertIn("Report server: ", cm.exception.message)
        self.assertIn("rsItemNotFound", cm.exception.message)

    def test_a_published_report_that_fails_keeps_its_own_code(self):
        err = sd.SSRSError(500, "Report server: An error has occurred during report processing. (rsProcessingAborted)")
        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=err), \
             mock.patch.object(sd, "_run_powershell_sql", side_effect=sd.SSRSError(504, "timed out")), \
             self.assertLogs("permit_dashboard", "WARNING"):
            with self.assertRaises(sd.SSRSError) as cm:
                sd.fetch_land_use_upstream()
        self.assertEqual(cm.exception.http_code, 500)
        self.assertIn("rsProcessingAborted", cm.exception.message)
        self.assertIn("Database: timed out", cm.exception.message)

    def test_rows_without_the_record_column_fall_back(self):
        bad = (b'<Report xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks" Name="Land Use Active Workflow Tasks">'
               b'<Details Det_Task="Planning Review" /></Report>')
        with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<Report r/>") as fetch, \
             mock.patch.object(sd, "_run_powershell_sql", return_value=bad), \
             self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sd.fetch_land_use_upstream(), b"<Report r/>")
        fetch.assert_called_once_with(sd.LAND_USE_URL)
        self.assertTrue(any("missing Det_RecordId" in line for line in logs.output), logs.output)

    def test_it_is_a_per_computer_setting_like_the_others(self):
        self.assertEqual(sd.SOURCE_SETTINGS["land_use"],
                         ("LAND_USE_SOURCE", "land_use_source", "PERMIT_DASH_LAND_USE_SOURCE"))
        self.assertTrue(sd.set_data_source("land_use", "report"))
        self.assertEqual(sd.LAND_USE_SOURCE, "report")
        self.assertFalse(sd.set_data_source("land_use", "sql"))
        self.assertEqual(sd.LAND_USE_SOURCE, "report")

    def test_the_source_setting(self):
        missing = sd.SSRSError(404, "Not Found")
        with mock.patch.object(sd, "LAND_USE_SOURCE", "report"), \
             mock.patch.object(sd, "_run_powershell_fetch", side_effect=missing), \
             mock.patch.object(sd, "_run_powershell_sql") as sql:
            with self.assertRaises(sd.SSRSError):
                sd.fetch_land_use_upstream()
            sql.assert_not_called()
        with mock.patch.object(sd, "LAND_USE_SOURCE", "database"), \
             mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_sql", return_value=b"<db/>"):
            self.assertEqual(sd.fetch_land_use_upstream(), b"<db/>")
            fetch.assert_not_called()

    def test_the_endpoint_uses_the_fallback(self):
        fresh = sd._SSRSCache(0, 0, 5, url=sd.LAND_USE_URL, fetcher="fetch_land_use_upstream")
        with mock.patch.object(sd, "_land_use_cache", fresh), \
             mock.patch.object(sd, "fetch_land_use_upstream", return_value=b"<Report x/>"):
            self.assertEqual(sd.fetch_land_use_xml(), b"<Report x/>")
        self.assertEqual(sd._land_use_cache.fetcher, "fetch_land_use_upstream")


class QueryTests(unittest.TestCase):
    def test_client_and_single_flight_cover_both_process_budgets(self):
        budget = sd.SSRS_TIMEOUT + 30 + sd.LAND_USE_LIVE_SQL_TIMEOUT + 30 + sd.LAND_USE_SQL_TIMEOUT + 30
        self.assertEqual(sd.LAND_USE_FETCH_BUDGET_SECONDS, budget)
        self.assertGreaterEqual(sd._land_use_cache.wait_timeout, budget)
        with open(os.path.join(os.path.dirname(__file__), "..", "src", "js", "10-config.js"), encoding="utf-8") as fh:
            text = fh.read()
        client_ms = int(re.search(r"LAND_USE_REPORT_TIMEOUT_MS:\s*(\d+)", text).group(1))
        # The browser must outlast the server's own wait (budget + 5 s) with
        # room for response handling on a slow PC.
        self.assertGreaterEqual(client_ms, (budget + 20) * 1000)

    def test_the_query_returns_every_column_the_dashboard_reads(self):
        aliases = set(re.findall(r"\bAS\s+(\w+)", sd.LAND_USE_SQL))
        for col in ("RecordId", "TID1", "TID2", "TID3", "RecordType", "DetailedDescription",
                    "RecordStatus", "RecordOpenDate", "SiteAddress", "RespPartyName",
                    "RespPartyOrg", "RespPartyEmail", "ApplicantName", "ApplicantOrg",
                    "ApplicantEmail", "ParentTask", "Task", "TaskStatus", "IsActive", "IsComplete",
                    "ActionBy", "ActionByDept", "AssignedTo", "AssignedDept", "DateStatus", "Comments"):
            self.assertIn(col, aliases, col)

    def test_active_lm_parent_includes_inactive_unfinished_children(self):
        self.assertNotIn("AND (wf.TASK_IS_ACTIVE = 'Y' OR wf.TASK_IS_COMPLETE = 'Y')", sd.LAND_USE_SQL)
        self.assertIn("p.TASK_IS_ACTIVE = 'Y'", sd.LAND_USE_SQL)
        self.assertIn("wf.[PARENT_TASK#] = 'LM Agency Verification'", sd.LAND_USE_SQL)

    def test_the_query_only_reads(self):
        sql = re.sub(r"--[^\n]*", "", sd.LAND_USE_SQL).upper()
        self.assertTrue(sql.strip().startswith("SELECT"))
        for word in ("INSERT", "UPDATE ", "DELETE", "DROP", "ALTER", "EXEC", "MERGE ", "TRUNCATE", "GRANT"):
            self.assertNotIn(word, sql, word)

    def test_powershell_gets_the_query_and_a_windows_signin_connection(self):
        captured = {}
        def fake_run(cmd, **kw):
            captured.update(kw)
            captured["cmd"] = cmd
            return _completed("OK:" + base64.b64encode(b"<Report/>").decode("ascii"))
        with mock.patch.object(sd.subprocess, "run", side_effect=fake_run):
            self.assertEqual(sd._run_powershell_sql(), b"<Report/>")
        env = captured["env"]
        self.assertEqual(base64.b64decode(env["REPORT_SQL_B64"]).decode("utf-8"), sd.LAND_USE_SQL)
        conn = env["REPORT_SQL_CONNECTION"]
        self.assertIn("Data Source=%s;" % sd.LAND_USE_SQL_SERVER, conn)
        self.assertIn("Initial Catalog=%s;" % sd.LAND_USE_SQL_DATABASE, conn)
        self.assertIn("Integrated Security=SSPI", conn)
        self.assertNotIn("Password", conn)
        self.assertNotIn("REPORT_SQL_SELFTEST", env)
        # The Land Use report's own XML shape: Det_ names, NULL kept as "".
        self.assertEqual((env["REPORT_XML_TABLIX"], env["REPORT_XML_PREFIX"], env["REPORT_XML_OMIT_NULL"]),
                         ("TaskTablix", "Det_", "0"))
        # No console window on the desktop app (rule 10).
        self.assertEqual(captured["creationflags"], sd._NO_WINDOW)
        self.assertEqual(captured["cmd"][-1], sd._PS_SQL_SCRIPT)

    def test_the_script_is_ascii_and_never_reads_the_rdl(self):
        self.assertTrue(all(ord(c) < 128 for c in sd._PS_SQL_SCRIPT))
        self.assertNotIn(".rdl", sd._PS_SQL_SCRIPT.lower())

    def test_errors_say_what_to_do(self):
        cases = {"ERR:403:Login failed for user 'X'.": (403, "cannot read"),
                 "ERR:0:A network-related error occurred": (502, "city network or VPN"),
                 "ERR:504:Execution Timeout Expired": (504, "timed out"),
                 "ERR:500:Invalid object name 'dbo.PL_LAND_WORKFLOW'.": (500, "LAND_USE_SQL")}
        for out, (code, words) in cases.items():
            with mock.patch.object(sd.subprocess, "run", return_value=_completed(out)):
                with self.assertRaises(sd.SSRSError) as cm:
                    sd._run_powershell_sql()
            self.assertEqual(cm.exception.http_code, code, out)
            self.assertIn(words, cm.exception.message, out)
            self.assertTrue(cm.exception.message.startswith("Database:"), out)   # the banner's first line


class DiagnosticTests(unittest.TestCase):
    def test_an_unpublished_report_with_a_readable_database_passes(self):
        xml = b'<Report xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks" Name="Land Use Active Workflow Tasks" DashboardSource="database"/>'
        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=sd.SSRSError(404, "x")), \
             mock.patch.object(sd, "_run_powershell_land_use_live_sql", side_effect=sd.SSRSError(502, "x")), \
             mock.patch.object(sd, "_run_powershell_sql", return_value=xml):
            self.assertEqual(sd._diagnostic_land_use()[0], "pass")

    def test_no_database_access_fails_without_names(self):
        err = sd.SSRSError(403, "Database: ... Login failed for user 'CITY\\\\someone' on sqlelam")
        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=sd.SSRSError(404, "x")), \
             mock.patch.object(sd, "_run_powershell_land_use_live_sql", side_effect=err), \
             mock.patch.object(sd, "_run_powershell_sql", side_effect=err):
            status, message = sd._diagnostic_land_use()
        self.assertEqual(status, "fail")
        for leak in ("someone", "sqlelam", "CITY"):
            self.assertNotIn(leak, message)


@unittest.skipUnless(sys.platform == "win32" and shutil.which("powershell.exe"),
                     "runs the real PowerShell script, Windows only")
class RealPowerShellTests(unittest.TestCase):
    def test_the_rows_are_written_as_the_report_would_export_them(self):
        data = sd._run_powershell_sql(selftest=True)
        root = ET.fromstring(data)
        self.assertEqual(root.tag, NS + "Report")
        self.assertEqual(root.get("Name"), "Land Use Active Workflow Tasks")
        self.assertEqual(root.get("DashboardSource"), "database")
        # 7.30: every column the query returned, NULL or not, so the answer
        # check accepts a column that is NULL on every row.
        self.assertEqual(root.get("DashboardColumns"), "Det_RecordId Det_RecordOpenDate Det_Comments")
        rows = root.findall("./%sTaskTablix/%sDetails_Collection/%sDetails" % (NS, NS, NS))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0].get("Det_RecordId"), "LNDUSE-2026-1")
        self.assertEqual(rows[0].get("Det_RecordOpenDate"), "2026-11-02T00:00:00")
        self.assertEqual(rows[0].get("Det_Comments"), "A & B <c>  d")     # escaped; control character -> space
        self.assertEqual(rows[1].get("Det_RecordOpenDate"), "")           # NULL -> empty
        self.assertEqual(rows[1].get("Det_Comments"), "")

    def test_the_compiled_and_script_writers_write_the_same_bytes(self):
        # 6.44: the rows are written by compiled C# where allowed, else by the
        # PowerShell loop (REPORT_XML_WRITER=script forces it). Same answer.
        fast = sd._run_powershell_sql(selftest=True)
        with mock.patch.dict(os.environ, {"REPORT_XML_WRITER": "script"}):
            slow = sd._run_powershell_sql(selftest=True)
        self.assertEqual(fast, slow)

    def test_a_profiled_answer_carries_types_and_timings_and_the_same_rows(self):
        # 6.89: the developer kit's audit (REPORT_SQL_PROFILE) only adds
        # root attributes and a closing comment; the rows are unchanged.
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))
        import sql_dev  # pylint: disable=import-outside-toplevel
        plain = sd._run_powershell_sql(selftest=True)
        for writer in ("", "script"):
            with mock.patch.dict(os.environ, {"REPORT_XML_WRITER": writer}):
                data = sd._run_sql_report("land_use", selftest=True, profile=True)
            profile = sql_dev.answer_profile(data)
            self.assertIsNotNone(profile, writer)
            self.assertEqual(profile["rows"], 2)
            self.assertEqual([c["name"] for c in profile["columns"]], ["RecordId", "RecordOpenDate", "Comments"])
            self.assertTrue(all(c["type"] for c in profile["columns"]))
            root = ET.fromstring(data)
            self.assertEqual(ET.tostring(root.find("./%sTaskTablix" % NS)), ET.tostring(ET.fromstring(plain).find("./%sTaskTablix" % NS)))
            self.assertEqual(sd._database_answer_problem(data, False, (), "land_use"), "")


if __name__ == "__main__":
    unittest.main()
