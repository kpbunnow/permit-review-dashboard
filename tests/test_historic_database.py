"""The Historic view straight from live Accela data (serve_dashboard.py,
HISTORIC_SOURCE, 5.63; direct-SQL migration Phase 3).

Runs with subprocess mocked, except the last class, which runs the REAL
PowerShell script on Windows in self-test mode (no database).
"""

import no_city; no_city.on()  # no test may reach a city server
import base64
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

NS = "{ActiveLandmarkHistoricReviewPermits}"


def _completed(stdout):
    return subprocess.CompletedProcess(args=[], returncode=0, stdout=stdout.encode("utf-8"), stderr=b"")


def _named_columns():
    with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
        block = re.search(r"NAMED_COLUMNS:\s*\{(.*?)\}", fh.read(), re.S).group(1)
    return sorted(re.findall(r'"(\w+)"', block))


class SourceTests(unittest.TestCase):
    def setUp(self):
        saved = (sd.ACTIVE_WORKFLOW_SOURCE, sd.HISTORIC_SOURCE)
        self.addCleanup(lambda: (setattr(sd, "ACTIVE_WORKFLOW_SOURCE", saved[0]),
                                 setattr(sd, "HISTORIC_SOURCE", saved[1])))

    def test_the_report_server_stays_the_default(self):
        self.assertTrue(sd.set_data_source("historic", "report"))
        with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<r/>") as fetch, \
             mock.patch.object(sd, "_run_powershell_historic_sql") as sql:
            self.assertEqual(sd.fetch_historic_upstream(), b"<r/>")
        fetch.assert_called_once_with(sd.HISTORIC_URL)
        sql.assert_not_called()
        self.assertEqual(sd._historic_cache.fetcher, "fetch_historic_upstream")

    def test_each_report_chooses_independently(self):
        self.assertTrue(sd.set_data_source("historic", "database"))
        self.assertTrue(sd.set_data_source("active_workflow", "report"))
        self.assertEqual((sd.ACTIVE_WORKFLOW_SOURCE, sd.HISTORIC_SOURCE), ("report", "database"))
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_historic_sql", return_value=b"<db/>"):
            self.assertEqual(sd.fetch_historic_upstream(), b"<db/>")
        fetch.assert_not_called()
        self.assertFalse(sd.set_data_source("historic", "live"))
        self.assertEqual(sd.HISTORIC_SOURCE, "database")

    def test_auto_falls_back_to_the_report(self):
        self.assertTrue(sd.set_data_source("historic", "auto"))
        with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<report/>") as fetch, \
             mock.patch.object(sd, "_run_powershell_historic_sql", side_effect=sd.SSRSError(403, "x")), \
             self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sd.fetch_historic_upstream(), b"<report/>")
        fetch.assert_called_once_with(sd.HISTORIC_URL)
        self.assertIn("Historic", logs.output[0])

    def test_auto_keeps_a_legitimately_empty_historic_queue(self):
        # Historic can really be empty; only the active workflow treats empty as broken.
        empty = (b'<Report xmlns="ActiveLandmarkHistoricReviewPermits" Name="ActiveLandmarkHistoricReviewPermits" DashboardSource="database">'
                 b'<Tablix1><Details_Collection /></Tablix1></Report>')
        self.assertTrue(sd.set_data_source("historic", "auto"))
        with mock.patch.object(sd, "_run_powershell_fetch") as fetch, \
             mock.patch.object(sd, "_run_powershell_historic_sql", return_value=empty):
            self.assertEqual(sd.fetch_historic_upstream(), empty)
        fetch.assert_not_called()

    def test_auto_falls_back_when_rows_lack_the_record_column(self):
        bad = (b'<Report xmlns="ActiveLandmarkHistoricReviewPermits" Name="ActiveLandmarkHistoricReviewPermits"><Tablix1><Details_Collection>'
               b'<Details Address="1 EXAMPLE ST" /></Details_Collection></Tablix1></Report>')
        self.assertTrue(sd.set_data_source("historic", "auto"))
        with mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<report/>") as fetch, \
             mock.patch.object(sd, "_run_powershell_historic_sql", return_value=bad), \
             self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sd.fetch_historic_upstream(), b"<report/>")
        fetch.assert_called_once_with(sd.HISTORIC_URL)
        self.assertIn("missing RecordID", logs.output[0])


class QueryTests(unittest.TestCase):
    def test_it_returns_every_column_the_historic_view_reads(self):
        aliases = re.findall(r"\bAS (\w+)\s*(?:,|$)", report_scripts.HISTORIC_SQL.split("Step 2")[1], re.M)
        for column in _named_columns():
            self.assertIn(column, aliases)

    def test_it_reports_explicit_task_flags(self):
        # Roadmap A2: the page reads task presence from these, not from blank fields.
        sql = report_scripts.HISTORIC_SQL
        self.assertIn("SD_CHK_LV1", sql)
        self.assertIn("SD_CHK_LV2", sql)
        for alias in ("LandmarkActive", "LandmarkComplete", "HistoricActive", "HistoricComplete"):
            self.assertIn("AS %s" % alias, sql)

    def test_it_reads_live_data_and_only_creates_its_own_temporary_table(self):
        sql = report_scripts.HISTORIC_SQL
        self.assertTrue(sql.strip().endswith("EXEC (@q) AT ERDBPROD;"))
        upper = sql.upper()
        for word in ("INSERT ", "UPDATE ", "DELETE ", "MERGE ", "ALTER ", "TRUNCATE ", "GRANT "):
            self.assertNotIn(word, upper, word)
        self.assertEqual(re.findall(r"\bINTO\s+(\S+)", sql), ["#rp"])
        self.assertEqual(re.findall(r"\bDROP TABLE\s+(\S+)", sql), ["#rp;"])
        self.assertEqual(re.findall(r"\bCREATE\s+\w+\s+\w+\s+\w+\s+ON\s+(\S+)", sql), ["#rp"])
        self.assertTrue(all(ord(c) < 128 for c in sql))

    def test_powershell_writes_the_reports_own_xml_shape(self):
        captured = {}
        def fake_run(cmd, **kw):
            captured.update(kw)
            return _completed("OK:" + base64.b64encode(b"<Report/>").decode("ascii"))
        with mock.patch.object(sd.subprocess, "run", side_effect=fake_run):
            self.assertEqual(sd._run_powershell_historic_sql(), b"<Report/>")
        env = captured["env"]
        self.assertEqual(base64.b64decode(env["REPORT_SQL_B64"]).decode("utf-8"), sd.HISTORIC_SQL)
        self.assertEqual((env["REPORT_XML_NS"], env["REPORT_XML_NAME"], env["REPORT_XML_PREFIX"],
                          env["REPORT_XML_OMIT_NULL"]),
                         ("ActiveLandmarkHistoricReviewPermits", "ActiveLandmarkHistoricReviewPermits", "", "1"))
        self.assertNotIn("Password", env["REPORT_SQL_CONNECTION"])
        self.assertEqual(captured["creationflags"], sd._NO_WINDOW)
        # The environment block must stay well under Windows' 32,767-character limit.
        self.assertLess(len(env["REPORT_SQL_B64"]), 30000)

    def test_refused_access_names_the_link_and_how_to_switch_back(self):
        with mock.patch.object(sd.subprocess, "run",
                               return_value=_completed("ERR:403:Access to the remote server is denied")):
            with self.assertRaises(sd.SSRSError) as cm:
                sd._run_powershell_historic_sql()
        self.assertEqual(cm.exception.http_code, 403)
        self.assertIn("historic_source = report", cm.exception.message)
        self.assertIn("database administrator", cm.exception.message)
        self.assertIn("live Accela data for the Historic view", cm.exception.message)

    def test_the_browser_waits_for_database_then_report(self):
        budget = sd.HISTORIC_SQL_TIMEOUT + 30 + sd.SSRS_TIMEOUT + 30
        self.assertEqual(sd.HISTORIC_FETCH_BUDGET_SECONDS, budget)
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            client_ms = int(re.search(r"HISTORIC_REPORT_TIMEOUT_MS:\s*(\d+)", fh.read()).group(1))
        self.assertGreaterEqual(client_ms, (budget + 30) * 1000)


class LauncherTests(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.root)
        self.version_dir = os.path.join(self.root, "versions", "9.99")
        os.makedirs(self.version_dir)
        shutil.copyfile(os.path.join(ROOT, "launcher_settings.ini"),
                        os.path.join(self.version_dir, "launcher_settings.ini"))
        saved = (sd.ACTIVE_WORKFLOW_SOURCE, sd.HISTORIC_SOURCE)
        self.addCleanup(lambda: (setattr(sd, "ACTIVE_WORKFLOW_SOURCE", saved[0]),
                                 setattr(sd, "HISTORIC_SOURCE", saved[1])))

    def test_settings_ini_choices_reach_the_server_and_typos_are_ignored(self):
        with open(os.path.join(self.root, la.SETTINGS_NAME), "w", encoding="utf-8") as fh:
            fh.write("[launcher]\nhistoric_source = database\nactive_workflow_source = databse\n")
        settings = la.read_settings(self.root, self.version_dir)
        self.assertEqual(settings["historic_source"], "database")
        sd.ACTIVE_WORKFLOW_SOURCE = "report"
        with self.assertLogs("permit_dashboard", "INFO") as logs:
            la.apply_data_sources(settings)
        self.assertEqual((sd.ACTIVE_WORKFLOW_SOURCE, sd.HISTORIC_SOURCE), ("report", "database"))
        self.assertTrue(any("active_workflow_source" in line and "ignored" in line for line in logs.output))

    def test_the_environment_variable_beats_settings_ini(self):
        sd.HISTORIC_SOURCE = "report"
        with mock.patch.dict(os.environ, {"PERMIT_DASH_HISTORIC_SOURCE": "report"}):
            la.apply_data_sources({"historic_source": "database"})
        self.assertEqual(sd.HISTORIC_SOURCE, "report")

    def test_the_shipped_settings_use_the_database_with_the_report_as_fallback(self):
        # Phase 4 (5.64). A computer can still choose report in its settings.ini.
        settings = la.read_settings(self.root, self.version_dir)
        self.assertEqual((settings["active_workflow_source"], settings["historic_source"]), ("auto", "auto"))
        with open(os.path.join(self.root, la.SETTINGS_NAME), "w", encoding="utf-8") as fh:
            fh.write("[launcher]\nhistoric_source = report\n")
        self.assertEqual(la.read_settings(self.root, self.version_dir)["historic_source"], "report")

    def test_the_console_server_defaults_match(self):
        with open(os.path.join(ROOT, "serve_dashboard.py"), encoding="utf-8") as fh:
            code = fh.read()
        self.assertIn('\nACTIVE_WORKFLOW_SOURCE = "auto"\n', code)
        self.assertIn('\nHISTORIC_SOURCE = "auto"\n', code)


@unittest.skipUnless(sys.platform == "win32" and shutil.which("powershell.exe"),
                     "runs the real PowerShell script, Windows only")
class RealPowerShellTests(unittest.TestCase):
    def test_rows_are_written_as_the_historic_report_exports_them(self):
        root = ET.fromstring(sd._run_powershell_historic_sql(selftest=True))
        self.assertEqual(root.tag, NS + "Report")
        self.assertEqual(root.get("Name"), "ActiveLandmarkHistoricReviewPermits")
        self.assertEqual(root.get("DashboardSource"), "database")
        rows = root.findall(".//%sDetails" % NS)
        self.assertEqual(len(rows), 2)
        self.assertNotIn("Comments", rows[1].attrib)


if __name__ == "__main__":
    unittest.main()
