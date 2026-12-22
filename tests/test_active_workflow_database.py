"""The active workflow straight from the database (serve_dashboard.py,
ACTIVE_WORKFLOW_SOURCE, 5.62; direct-SQL migration Phase 2).

Everything runs with subprocess mocked, except the last class, which runs the
REAL PowerShell script on Windows (the CI runner) in its self-test mode: a
small built-in table instead of the database, so the report-shaped XML is
checked on Windows PowerShell 5.1 itself.
"""

import no_city; no_city.on()  # no test may reach a city server
import base64
import configparser
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
import launch_app as la  # noqa: E402
import report_scripts  # noqa: E402
import serve_dashboard as sd  # noqa: E402

NS = "{Permit_Active_Workflow}"

# The columns the dashboard reads from the active workflow report (AGENTS.md).
DASHBOARD_COLUMNS = [
    "RECORD_ID", "ADDR_LINE", "DESCRIPTION", "Intake_STATUS_DATE", "BALANCE_DUE", "ACTIVE_WORKFLOW",
    "PlanReview_STATUS", "PlanReview_ACTION_BY_NAME_FML", "PlanReview_STATUS_DATE", "PlanReview_COMMENTS",
    "ZoningReview_STATUS", "ZoningReview_ACTION_BY_NAME_FML", "ZoningReview_STATUS_DATE", "ZoningReview_COMMENTS",
    "Prof_Business_Name", "Prof_Phone1", "Prof_Email",
    "ASI_CONTACT_PERSON", "ASI_TELEPHONE_NUMBER", "ASI_EMAIL", "T_ID1", "T_ID2", "T_ID3",
]


def _completed(stdout):
    return subprocess.CompletedProcess(args=[], returncode=0, stdout=stdout.encode("utf-8"), stderr=b"")


class SourceTests(unittest.TestCase):
    def setUp(self):
        saved = sd.ACTIVE_WORKFLOW_SOURCE
        self.addCleanup(setattr, sd, "ACTIVE_WORKFLOW_SOURCE", saved)

    def use(self, source):
        self.assertTrue(sd.set_data_source("active_workflow", source))

    def test_the_report_server_stays_the_default(self):
        self.assertEqual(report_scripts.ACTIVE_WORKFLOW_SQL, sd.ACTIVE_WORKFLOW_SQL)
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("PERMIT_DASH_ACTIVE_SOURCE", None)
            self.use("report")
        with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<r/>") as fetch, \
             mock.patch.object(sd, "_run_powershell_active_sql") as sql:
            self.assertEqual(sd.fetch_active_workflow_upstream(), b"<r/>")
        fetch.assert_called_once_with()
        sql.assert_not_called()

    def test_database_never_touches_the_report_server(self):
        self.use("Database ")                       # settings.ini spelling is forgiven
        self.assertEqual(sd.ACTIVE_WORKFLOW_SOURCE, "database")
        err = sd.SSRSError(403, "Database: your Windows account cannot read ...")
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_active_sql", side_effect=err):
            with self.assertRaises(sd.SSRSError) as cm:
                sd.fetch_active_workflow_upstream()
        self.assertEqual(cm.exception.http_code, 403)
        fetch.assert_not_called()

    def test_auto_uses_the_database_and_falls_back_to_the_report(self):
        self.use("auto")
        rows = (b'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'
                b'<Details RECORD_ID="TEST-2026-0001"/></Details_Collection></Tablix1></Report>')
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_active_sql", return_value=rows):
            self.assertEqual(sd.fetch_active_workflow_upstream(), rows)
        fetch.assert_not_called()
        for code in (0, 403, 500, 504):
            with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<report/>"), \
                 mock.patch.object(sd, "_run_powershell_active_sql", side_effect=sd.SSRSError(code, "x")), \
                 self.assertLogs("permit_dashboard", "WARNING"):
                self.assertEqual(sd.fetch_active_workflow_upstream(), b"<report/>")

    # The exact shape report_scripts.PS_SQL_SCRIPT writes for zero rows: the
    # Details_Collection wrapper is always there (independent review
    # 2026-12-07, finding 1). The earlier test used <Tablix1/> and missed it.
    EMPTY = (b'<?xml version="1.0" encoding="utf-8"?>'
             b'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow" '
             b'DashboardSource="database"><Tablix1><Details_Collection /></Tablix1></Report>')
    ONE_ROW = (b'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow" '
               b'DashboardSource="database"><Tablix1><Details_Collection>'
               b'<Details RECORD_ID="BLD-2026-00001" ADDR_LINE="1 EXAMPLE ST" />'
               b'</Details_Collection></Tablix1></Report>')

    def test_the_empty_serializer_shape_is_counted_as_no_rows(self):
        self.assertIn(b"<Details", self.EMPTY)  # why the old substring test passed it
        self.assertEqual(sd._report_rows(self.EMPTY)[:2], (0, set()))
        self.assertEqual(sd._report_rows(self.ONE_ROW)[0], 1)
        self.assertIsNone(sd._report_rows(b"<Report><Details"))
        # The serializer's own text still writes the wrapper this test models.
        import report_scripts
        self.assertIn('WriteStartElement("Details_Collection", $ns)', report_scripts.PS_SQL_SCRIPT)

    def test_auto_treats_an_empty_database_answer_as_a_failure(self):
        self.use("auto")
        for empty in (self.EMPTY,
                      b'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow" DashboardSource="database"><Tablix1/></Report>'):
            with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<report/>") as fetch, \
                 mock.patch.object(sd, "_run_powershell_active_sql", return_value=empty), \
                 self.assertLogs("permit_dashboard", "WARNING") as logs:
                self.assertEqual(sd.fetch_active_workflow_upstream(), b"<report/>")
            fetch.assert_called_once_with()
            self.assertIn("no rows", logs.output[0])
        # "database" means the database only, even when it is empty.
        self.use("database")
        with mock.patch.object(sd, "_run_powershell_active_sql", return_value=self.EMPTY), \
             mock.patch.object(sd, "_run_powershell_fetch") as fetch:
            self.assertEqual(sd.fetch_active_workflow_upstream(), self.EMPTY)
        fetch.assert_not_called()

    def test_auto_uses_database_rows(self):
        self.use("auto")
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_active_sql", return_value=self.ONE_ROW):
            self.assertEqual(sd.fetch_active_workflow_upstream(), self.ONE_ROW)
        fetch.assert_not_called()

    def test_auto_falls_back_once_on_an_unusable_layout(self):
        self.use("auto")
        cases = ((b'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Details ADDR_LINE="x" /></Report>',
                  "missing RECORD_ID"),
                 (b'<Report><Details RECORD_ID="x"', "not readable XML"))
        for bad, why in cases:
            with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<report/>") as fetch, \
                 mock.patch.object(sd, "_run_powershell_active_sql", return_value=bad) as db, \
                 self.assertLogs("permit_dashboard", "WARNING") as logs:
                self.assertEqual(sd.fetch_active_workflow_upstream(), b"<report/>")
            fetch.assert_called_once_with()
            db.assert_called_once_with()
            self.assertIn(why, logs.output[0])

    def test_a_typo_changes_nothing(self):
        self.use("database")
        for bad in ("datbase", "sql", "1"):
            self.assertFalse(sd.set_data_source("active_workflow", bad))
            self.assertEqual(sd.ACTIVE_WORKFLOW_SOURCE, "database")
        self.assertTrue(sd.set_data_source("active_workflow", ""))   # blank keeps the current choice
        self.assertEqual(sd.ACTIVE_WORKFLOW_SOURCE, "database")

    def test_the_main_endpoint_goes_through_the_source_setting(self):
        self.assertEqual(sd._cache.fetcher, "fetch_active_workflow_upstream")
        self.assertEqual(sd.REPORT_ENDPOINTS[sd.PROXY_PATH], "fetch_ssrs_xml")


class QueryTests(unittest.TestCase):
    def test_it_selects_every_column_the_dashboard_reads_from_the_view(self):
        sql = report_scripts.ACTIVE_WORKFLOW_SQL
        self.assertEqual(sorted(re.findall(r"w\.\[(\w+)\]", sql)), sorted(DASHBOARD_COLUMNS))
        self.assertIn("FROM dbo.BI_PERMIT_ACTIVE_WORKFLOW AS w", sql)
        self.assertNotIn("http", sql.lower())       # the report's RecordURL column is not needed

    def test_the_query_only_reads(self):
        sql = report_scripts.ACTIVE_WORKFLOW_SQL.upper()
        self.assertTrue(sql.strip().startswith("SELECT"))
        self.assertEqual(sql.count(";"), 1)
        for word in ("INSERT", "UPDATE ", "DELETE", "DROP", "ALTER", "EXEC", "MERGE ", "TRUNCATE", "GRANT"):
            self.assertNotIn(word, sql, word)

    def test_powershell_writes_the_reports_own_xml_shape(self):
        captured = {}
        def fake_run(cmd, **kw):
            captured.update(kw)
            captured["cmd"] = cmd
            return _completed("OK:" + base64.b64encode(b"<Report/>").decode("ascii"))
        with mock.patch.object(sd.subprocess, "run", side_effect=fake_run):
            self.assertEqual(sd._run_powershell_active_sql(), b"<Report/>")
        env = captured["env"]
        self.assertEqual(base64.b64decode(env["REPORT_SQL_B64"]).decode("utf-8"), sd.ACTIVE_WORKFLOW_SQL)
        self.assertEqual((env["REPORT_XML_NS"], env["REPORT_XML_NAME"], env["REPORT_XML_TABLIX"],
                          env["REPORT_XML_PREFIX"], env["REPORT_XML_OMIT_NULL"]),
                         ("Permit_Active_Workflow", "Permit_Active_Workflow", "Tablix1", "", "1"))
        self.assertEqual(env["REPORT_SQL_TIMEOUT_SEC"], str(sd.ACTIVE_WORKFLOW_SQL_TIMEOUT))
        self.assertIn("Integrated Security=SSPI", env["REPORT_SQL_CONNECTION"])
        self.assertNotIn("Password", env["REPORT_SQL_CONNECTION"])
        self.assertEqual(captured["timeout"], sd.ACTIVE_WORKFLOW_SQL_TIMEOUT + 30)
        self.assertEqual(captured["creationflags"], sd._NO_WINDOW)
        self.assertEqual(captured["cmd"][-1], sd._PS_SQL_SCRIPT)

    def test_errors_say_what_to_do_and_how_to_switch_back(self):
        cases = {"ERR:403:Login failed for user 'X'.": (403, "active_workflow_source = report"),
                 "ERR:0:A network-related error occurred": (502, "city network or VPN"),
                 "ERR:504:Execution Timeout Expired": (504, "timed out"),
                 "ERR:500:Invalid object name 'dbo.BI_PERMIT_ACTIVE_WORKFLOW'.": (500, "ACTIVE_WORKFLOW_SQL")}
        for out, (code, words) in cases.items():
            with mock.patch.object(sd.subprocess, "run", return_value=_completed(out)):
                with self.assertRaises(sd.SSRSError) as cm:
                    sd._run_powershell_active_sql()
            self.assertEqual(cm.exception.http_code, code, out)
            self.assertIn(words, cm.exception.message, out)
            self.assertTrue(cm.exception.message.startswith("Database:"), out)
            self.assertNotIn("Site Plan", cm.exception.message, out)

    def test_the_browser_waits_for_database_then_report(self):
        budget = sd.ACTIVE_WORKFLOW_SQL_TIMEOUT + 30 + sd.SSRS_TIMEOUT + 30
        self.assertEqual(sd.ACTIVE_WORKFLOW_FETCH_BUDGET_SECONDS, budget)
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            client_ms = int(re.search(r"ACTIVE_REPORT_TIMEOUT_MS:\s*(\d+)", fh.read()).group(1))
        self.assertGreaterEqual(client_ms, (budget + 30) * 1000)


class LauncherSettingTests(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.root)
        self.version_dir = os.path.join(self.root, "versions", "9.99")
        os.makedirs(self.version_dir)
        shutil.copyfile(os.path.join(ROOT, "launcher_settings.ini"),
                        os.path.join(self.version_dir, "launcher_settings.ini"))

    def test_the_shipped_settings_say_auto(self):
        parser = configparser.ConfigParser(interpolation=None)
        parser.read(os.path.join(ROOT, "launcher_settings.ini"), encoding="utf-8")
        # Phase 4 (5.64): the database first, the report server as the fallback.
        self.assertEqual(parser["launcher"]["active_workflow_source"], "auto")
        self.assertEqual(la.read_settings(self.root, self.version_dir)["active_workflow_source"], "auto")

    def test_one_computer_can_choose_the_database(self):
        with open(os.path.join(self.root, la.SETTINGS_NAME), "w", encoding="utf-8") as fh:
            fh.write("[launcher]\nactive_workflow_source = database\n")
        self.assertEqual(la.read_settings(self.root, self.version_dir)["active_workflow_source"], "database")


@unittest.skipUnless(sys.platform == "win32" and shutil.which("powershell.exe"),
                     "runs the real PowerShell script, Windows only")
class RealPowerShellTests(unittest.TestCase):
    def test_inspection_writers_keep_fractions_with_the_same_whole_second_format(self):
        # Reuse the in-memory DataTable. No connection or live rows.
        script = sd._PS_SQL_SCRIPT.replace('"RecordOpenDate"', '"InspectionDate"')
        start = script.index("(Get-Date -Year 2026")
        end = script.index(")", start) + 1
        for ticks, suffix in ((0, ""), (2342000, ".2342"), (1, ".0000001")):
            date = "([datetime]::new(2099,1,1,12,0,0).AddTicks(%d))" % ticks
            with mock.patch.object(sd, "_PS_SQL_SCRIPT", script[:start] + date + script[end:]):
                for writer in ("", "script"):
                    with self.subTest(writer=writer, ticks=ticks), mock.patch.dict(os.environ, {"REPORT_XML_WRITER": writer}):
                        root = ET.fromstring(sd._run_powershell_active_sql(selftest=True))
                        row = root.find(".//" + NS + "Details")
                        self.assertEqual(row.get("InspectionDate"), "2099-01-01T12:00:00" + suffix)

    def test_rows_are_written_as_the_active_workflow_report_exports_them(self):
        root = ET.fromstring(sd._run_powershell_active_sql(selftest=True))
        self.assertEqual(root.tag, NS + "Report")
        self.assertEqual(root.get("Name"), "Permit_Active_Workflow")
        self.assertEqual(root.get("DashboardSource"), "database")
        rows = root.findall("./%sTablix1/%sDetails_Collection/%sDetails" % (NS, NS, NS))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0].get("RecordId"), "LNDUSE-2026-1")      # no Det_ prefix
        self.assertEqual(rows[0].get("RecordOpenDate"), "2026-11-02T00:00:00")
        # NULL leaves the attribute out, as SSRS does.
        self.assertNotIn("RecordOpenDate", rows[1].attrib)
        self.assertNotIn("Comments", rows[1].attrib)


if __name__ == "__main__":
    unittest.main()
