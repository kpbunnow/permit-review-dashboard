"""Privacy and behavior checks; never contact real SSRS or run PowerShell."""

import no_city; no_city.on()  # no test may reach a city server
import contextlib
import http.server
import io
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import report_scripts
import serve_dashboard as sd


def no_database(stack):
    """The Site Plan check asks the database first (LAND_USE_SOURCE "auto").
    Both its queries fail here, so the check reads the faked report."""
    for name in ("_run_powershell_land_use_live_sql", "_run_powershell_sql"):
        stack.enter_context(mock.patch.object(sd, name, side_effect=sd.SSRSError(502, "Synthetic: no database")))


class DiagnosticTests(unittest.TestCase):
    def windows_checks(self, **overrides):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.object(sd.os, "name", "nt"))
        stack.enter_context(mock.patch.object(sd.sys, "version_info", (3, 14, 0)))
        stack.enter_context(mock.patch.object(sd.os.path, "isfile", return_value=True))
        stack.enter_context(mock.patch.object(sd, "_diagnostic_powershell", return_value=True))
        stack.enter_context(mock.patch.object(sd, "_diagnostic_local_probe", return_value=True))
        no_database(stack)
        # Each report answers with its own root, as the real ones do.
        def fake_fetch(url=None):
            if url == sd.HISTORIC_URL:
                return (b'<Report xmlns="ActiveLandmarkHistoricReviewPermits">'
                        b'<Details cell0="PRIVATE-456" cell21="hist-secret@example.com"/></Report>')
            if url == sd.LAND_USE_URL:
                return (b'<Report xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks">'
                        b'<TaskTablix><Details_Collection><Details Det_RecordId="PRIVATE-789" '
                        b'Det_ApplicantEmail="lu-secret@example.com"/></Details_Collection></TaskTablix></Report>')
            return b'<Report xmlns="Permit_Active_Workflow"><Details RECORD_ID="PRIVATE-123" Prof_Email="secret@example.com"/></Report>'
        if not overrides:
            overrides = {"side_effect": fake_fetch}
        upstream = stack.enter_context(mock.patch.object(sd, "_run_powershell_fetch", **overrides))
        return upstream

    def test_success_has_only_allowlisted_results_not_report_values(self):
        upstream = self.windows_checks()
        report = sd.collect_diagnostics()
        self.assertEqual(report["result"], "pass")
        # 9 checks since 5.46: the Historic (5.27) and Land Use reports too.
        self.assertEqual(len(report["checks"]), 9)
        self.assertEqual([c["check"] for c in report["checks"][-3:]], ["ssrs", "ssrs_historic", "ssrs_land_use"])
        self.assertTrue(all(c["status"] == "pass" for c in report["checks"]))
        text = json.dumps(report)
        for secret in ("PRIVATE-123", "secret@example.com", sd.SSRS_URL, "RECORD_ID",
                       "PRIVATE-456", "hist-secret@example.com", sd.HISTORIC_URL, "cell0",
                       "PRIVATE-789", "lu-secret@example.com", sd.LAND_USE_URL, "Det_"):
            self.assertNotIn(secret, text)
        self.assertEqual(upstream.call_args_list,
                         [mock.call(), mock.call(sd.HISTORIC_URL), mock.call(sd.LAND_USE_URL)])

    def test_skip_is_incomplete_and_never_fetches(self):
        upstream = self.windows_checks()
        self.assertEqual(sd.collect_diagnostics(skip_ssrs=True)["result"], "incomplete")
        upstream.assert_not_called()

    def test_failures_redact_errors_but_retain_actionable_auth_guidance(self):
        for code in (401, 403, 404, 504, 599):
            with self.subTest(code=code), contextlib.ExitStack() as stack:
                stack.enter_context(mock.patch.object(sd, "_run_powershell_fetch",
                    side_effect=sd.SSRSError(code, "PRIVATE-ERROR token=secret user=staff https://private.invalid")))
                status, message = sd._diagnostic_ssrs()
                self.assertEqual(status, "fail")
                self.assertNotIn("PRIVATE", message)
                self.assertNotIn("secret", message)
                self.assertNotIn("https://", message)
                if code == 401:
                    self.assertIn("authentication", message)

    def test_html_wrong_report_and_unexpected_errors_fail_without_echo(self):
        for data in (b'<html>PRIVATE-ERROR</html>', b'<Report xmlns="Wrong"/>', b'PRIVATE-ERROR'):
            with mock.patch.object(sd, "_run_powershell_fetch", return_value=data):
                status, message = sd._diagnostic_ssrs()
                self.assertEqual(status, "fail")
                self.assertNotIn("PRIVATE-ERROR", message)
        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=RuntimeError("secret")):
            self.assertNotIn("secret", sd._diagnostic_ssrs()[1])

    def test_missing_powershell_does_not_fetch(self):
        upstream = self.windows_checks()
        with mock.patch.object(sd, "_diagnostic_powershell", return_value=False):
            report = sd.collect_diagnostics()
        self.assertEqual(report["result"], "fail")
        self.assertEqual(report["checks"][-2]["status"], "skipped")
        self.assertEqual(report["checks"][-1]["status"], "skipped")
        upstream.assert_not_called()

    def test_non_windows_does_not_run_powershell_or_fetch(self):
        with mock.patch.object(sd.os, 'name', 'posix'), \
                mock.patch.object(sd, '_diagnostic_powershell') as powershell, \
                mock.patch.object(sd, '_run_powershell_fetch') as fetch, \
                mock.patch.object(sd, '_diagnostic_local_probe', return_value=False):
            self.assertEqual(sd.collect_diagnostics()['result'], 'fail')
            powershell.assert_not_called()
            fetch.assert_not_called()

    def test_version_mismatch_fails_without_returning_remote_text(self):
        self.windows_checks()
        with mock.patch.object(sd, '_diagnostic_local_probe', side_effect=[True, False]):
            report = sd.collect_diagnostics()
        self.assertEqual(report['result'], 'fail')
        by_name = {c['check']: c for c in report['checks']}
        self.assertEqual(by_name['local_version']['status'], 'fail')

    def test_invalid_cli_combinations_do_not_start_server(self):
        for flags in (['--skip-ssrs'], ['--diagnostics-output', 'unused.json'], ['--database'],
                      ['--diagnose', '--service'], ['--diagnose', '--print-port']):
            with mock.patch.object(sys, 'argv', ['serve_dashboard.py'] + flags), \
                    mock.patch.object(sd, 'ThreadingHTTPServer') as server, \
                    contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as result:
                sd.main()
            self.assertEqual(result.exception.code, 2)
            server.assert_not_called()

    def test_powershell_version_is_validated_and_subprocess_failures_are_safe(self):
        for output, expected in ((b'5.1.19041.1', True), (b'5.0', False), (b'PRIVATE-ERROR', False)):
            with mock.patch.object(sd.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, output, b'PRIVATE-ERROR')):
                self.assertEqual(sd._diagnostic_powershell(), expected)
        for error in (FileNotFoundError("private path"), subprocess.TimeoutExpired("secret", 10)):
            with mock.patch.object(sd.subprocess, "run", side_effect=error):
                self.assertFalse(sd._diagnostic_powershell())

    def test_cli_does_not_start_logging_browser_or_server(self):
        with mock.patch.object(sys, "argv", ["serve_dashboard.py", "--diagnose", "--skip-ssrs"]), \
                mock.patch.object(sd, "run_diagnostics", return_value=2) as diagnose, \
                mock.patch.object(sd, "setup_logging") as logging, \
                mock.patch.object(sd, "ThreadingHTTPServer") as server, \
                mock.patch.object(sd.webbrowser, "open") as browser:
            with self.assertRaises(SystemExit) as result:
                sd.main()
            self.assertEqual(result.exception.code, 2)
            diagnose.assert_called_once_with(True, None, False)
            logging.assert_not_called()
            server.assert_not_called()
            browser.assert_not_called()

    def test_output_file_is_identical_to_stdout_and_cannot_overwrite(self):
        report = {"result": "pass", "checks": []}
        with tempfile.TemporaryDirectory() as folder:
            target = os.path.join(folder, "support.json")
            out = io.StringIO()
            with mock.patch.object(sd, "collect_diagnostics", return_value=report), contextlib.redirect_stdout(out):
                self.assertEqual(sd.run_diagnostics(output=target), 0)
            with open(target, encoding="utf-8") as fh:
                self.assertEqual(fh.read(), out.getvalue())
            with mock.patch.object(sd, "collect_diagnostics", return_value=report), \
                    contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()) as err:
                self.assertEqual(sd.run_diagnostics(output=target), 2)
            self.assertNotIn(folder, err.getvalue())
            with open(target, encoding="utf-8") as fh:
                self.assertEqual(json.load(fh), report)

    def test_exit_codes_distinguish_failed_and_incomplete_checks(self):
        for result, code in (("pass", 0), ("fail", 1), ("incomplete", 2)):
            with mock.patch.object(sd, "collect_diagnostics", return_value={"result": result}), \
                    contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(sd.run_diagnostics(), code)

    def test_invalid_port_message_never_echoes_environment_value(self):
        with mock.patch.dict(os.environ, {"PERMIT_DASH_PORT": "PRIVATE-SECRET"}), \
                contextlib.redirect_stderr(io.StringIO()) as err, self.assertRaises(SystemExit):
            sd._port_from_env()
        self.assertNotIn("PRIVATE-SECRET", err.getvalue())


class LocalDiagnosticTests(unittest.TestCase):
    def test_probes_loopback_only_and_does_not_follow_redirects_or_request_report(self):
        paths = []

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                paths.append(self.path)
                self.send_response(200 if self.path == '/health' else 302)
                self.send_header('Location', 'https://private.invalid')
                self.end_headers()
                self.wfile.write(b'ok')

            def log_message(self, *args):
                pass

        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with mock.patch.object(sd, 'PORT', server.server_port):
                self.assertTrue(sd._diagnostic_local_probe('/health', b'ok'))
                self.assertFalse(sd._diagnostic_local_probe('/version', b'ok'))
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
        self.assertEqual(paths, ['/health', '/version'])


class HistoricDiagnosticTests(unittest.TestCase):
    """The Historic report has its own check (5.27)."""

    def test_both_spellings_of_the_historic_report_are_recognized(self):
        for root in (b'<Report xmlns="ActiveLandmarkHistoricReviewPermits"/>',
                     b'<Report xmlns="Active_x0020_Landmark_x0020_Historic_x0020_Review_x0020_Permits"/>'):
            with mock.patch.object(sd, "_run_powershell_fetch", return_value=root) as fetch:
                self.assertEqual(sd._diagnostic_historic()[0], "pass")
            fetch.assert_called_once_with(sd.HISTORIC_URL)

    def test_the_main_report_is_not_mistaken_for_the_historic_one(self):
        with mock.patch.object(sd, "_run_powershell_fetch",
                               return_value=b'<Report xmlns="Permit_Active_Workflow"/>'):
            status, message = sd._diagnostic_historic()
        self.assertEqual(status, "fail")
        self.assertIn("Historic report", message)

    def test_a_server_side_report_failure_says_so_without_echoing_it(self):
        err = sd.SSRSError(500, "rsProcessingAborted PRIVATE-SQL dataset ActiveReviewPermits https://private.invalid")
        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=err):
            status, message = sd._diagnostic_historic()
        self.assertEqual(status, "fail")
        self.assertIn("could not run the Historic report", message)
        self.assertIn("report's owner", message)
        for leak in ("PRIVATE", "rsProcessingAborted", "https://"):
            self.assertNotIn(leak, message)

    def test_only_the_historic_failing_fails_the_report_and_names_it(self):
        def fetch(url=None):
            if url == sd.HISTORIC_URL:
                raise sd.SSRSError(500, "x")
            return b'<Report xmlns="Permit_Active_Workflow"/>'
        with contextlib.ExitStack() as stack:
            stack.enter_context(mock.patch.object(sd.os, "name", "nt"))
            stack.enter_context(mock.patch.object(sd.sys, "version_info", (3, 14, 0)))
            stack.enter_context(mock.patch.object(sd.os.path, "isfile", return_value=True))
            stack.enter_context(mock.patch.object(sd, "_diagnostic_powershell", return_value=True))
            stack.enter_context(mock.patch.object(sd, "_diagnostic_local_probe", return_value=True))
            no_database(stack)
            stack.enter_context(mock.patch.object(sd, "_run_powershell_fetch", side_effect=fetch))
            report = sd.collect_diagnostics()
        by_name = {c["check"]: c for c in report["checks"]}
        self.assertEqual(by_name["ssrs"]["status"], "pass")
        self.assertEqual(by_name["ssrs_historic"]["status"], "fail")
        self.assertEqual(report["result"], "fail")


if __name__ == '__main__':
    unittest.main()


class LandUseDiagnosticTests(unittest.TestCase):
    """The Land Use report has its own check (5.46)."""

    def setUp(self):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        no_database(stack)

    def test_the_report_is_recognized_under_its_published_names(self):
        for root in (b'<Report xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks"/>',
                     b'<Report xmlns="LandUseActiveWorkflowTasks"/>'):
            with mock.patch.object(sd, "_run_powershell_fetch", return_value=root) as fetch:
                self.assertEqual(sd._diagnostic_land_use()[0], "pass")
            fetch.assert_called_once_with(sd.LAND_USE_URL)

    def test_another_report_is_not_mistaken_for_it(self):
        with mock.patch.object(sd, "_run_powershell_fetch",
                               return_value=b'<Report xmlns="ActiveLandmarkHistoricReviewPermits"/>'):
            status, message = sd._diagnostic_land_use()
        self.assertEqual(status, "fail")
        self.assertIn("Site Plan report", message)

    def test_not_published_yet_says_what_to_do_without_the_address(self):
        # 5.48: a missing report falls back to the database; with the report
        # missing and the database setting it to "report only", the 404 shows.
        with mock.patch.object(sd, "LAND_USE_SOURCE", "report"), \
             mock.patch.object(sd, "_run_powershell_fetch",
                               side_effect=sd.SSRSError(404, "Not Found " + sd.LAND_USE_URL)):
            status, message = sd._diagnostic_land_use()
        self.assertEqual(status, "fail")
        self.assertIn("not found", message)
        self.assertNotIn("https://", message)


class DatabaseDiagnosticTests(unittest.TestCase):
    """--diagnose --database (5.61): direct-SQL access, numbers only."""

    ANSWERS = {"db_active_workflow": 1234, "db_copy_age_hours": 20,
               "db_site_plan": 56, "db_site_plan_repeats": 2, "db_historic_live": 7, "db_tasks_live": 900,
               "db_issuance_live": 40, "db_issuance_signs": 9, "db_issuance_fees_new": 3,
               "db_issuance_no_review": 6, "db_issuance_unfinished_review": 4, "db_issuance_never_started": 3, "db_issuance_approved_unmarked": 1, "db_issuance_building_waits": 5, "db_issuance_building_other": 2, "db_issuance_no_professional": 8, "db_issuance_people": 38, "db_issued_live": 300, "db_history_live": 5000,
               "db_site_plan_live": 60, "db_issued_contacts_live": 450, "db_inspections_live": 9000,
               "db_issued_assigned": 300, "db_issued_assigned_named": 298,
               "db_issued_one_year": 21000, "db_issued_two_years": 40000, "db_issued_five_years": 90000,
               "db_issued_inspections_live": 25000, "db_issued_old_form": 300,
               "db_intake_live": 1582, "db_intake_queue_intake": 900,
               "db_intake_queue_needinfo": 400, "db_intake_queue_other": 282, "db_intake_building_waits": 150, "db_intake_building_none": 12,
               "db_route_day_live": 31, "db_site_places_live": 410, "db_inspection_actuals_live": 118}
    # CO1 (7.25): the Certificate of Occupancy probes, any counts.
    ANSWERS.update((name, 7) for name, _sql in report_scripts.CO_PROBES)

    def windows(self, stack):
        stack.enter_context(mock.patch.object(sd.os, "name", "nt"))
        stack.enter_context(mock.patch.object(sd.sys, "version_info", (3, 14, 0)))
        stack.enter_context(mock.patch.object(sd.os.path, "isfile", return_value=True))
        stack.enter_context(mock.patch.object(sd, "_diagnostic_powershell", return_value=True))
        stack.enter_context(mock.patch.object(sd, "_diagnostic_local_probe", return_value=True))
        stack.enter_context(mock.patch.object(sd, "_run_powershell_fetch",
                                              return_value=b'<Report xmlns="Permit_Active_Workflow"/>'))
        stack.enter_context(mock.patch.object(sd, "_diagnostic_historic", return_value=("pass", "ok")))
        stack.enter_context(mock.patch.object(sd, "_diagnostic_land_use", return_value=("pass", "ok")))

    def test_off_by_default_and_never_runs_the_probes(self):
        with contextlib.ExitStack() as stack:
            self.windows(stack)
            probes = stack.enter_context(mock.patch.object(sd, "_run_powershell_db_probes"))
            report = sd.collect_diagnostics()
        probes.assert_not_called()
        self.assertEqual(len(report["checks"]), 9)

    def test_each_probe_is_its_own_check_with_counts_only(self):
        with contextlib.ExitStack() as stack:
            self.windows(stack)
            stack.enter_context(mock.patch.object(sd, "_run_powershell_db_probes", return_value=self.ANSWERS))
            report = sd.collect_diagnostics(database=True)
        by_name = {c["check"]: c for c in report["checks"]}
        self.assertEqual([c["check"] for c in report["checks"][-len(sd.DB_PROBES):]], [n for n, _ in sd.DB_PROBES])
        self.assertTrue(all(by_name[n]["status"] == "pass" for n, _ in sd.DB_PROBES))
        self.assertEqual(report["result"], "pass")
        self.assertIn("1234 rows", by_name["db_active_workflow"]["message"])
        self.assertIn("about 20 hours ago", by_name["db_copy_age_hours"]["message"])
        self.assertIn("2 repeated task names", by_name["db_site_plan_repeats"]["message"])
        self.assertIn("3 fee items marked NEW", by_name["db_issuance_fees_new"]["message"])
        self.assertIn("6 with no Plan/Zoning Review tasks or every reported review Not Required",
                      by_name["db_issuance_no_review"]["message"])
        text = json.dumps(report)
        for leak in (sd.LAND_USE_SQL_SERVER, sd.LAND_USE_SQL_DATABASE, "ERDBPROD", "GPROCESS",
                     "BI_PERMIT", "PL_LAND"):
            self.assertNotIn(leak, text)

    def test_skip_ssrs_also_skips_the_database(self):
        with contextlib.ExitStack() as stack:
            self.windows(stack)
            probes = stack.enter_context(mock.patch.object(sd, "_run_powershell_db_probes"))
            report = sd.collect_diagnostics(skip_ssrs=True, database=True)
        probes.assert_not_called()
        self.assertEqual({c["status"] for c in report["checks"][-len(sd.DB_PROBES):]}, {"skipped"})
        self.assertEqual(report["result"], "incomplete")

    def test_failures_say_what_to_do_per_source(self):
        answers = dict(self.ANSWERS, db_historic_live="!404", db_active_workflow="!403",
                       db_site_plan="!504")
        with contextlib.ExitStack() as stack:
            self.windows(stack)
            stack.enter_context(mock.patch.object(sd, "_run_powershell_db_probes", return_value=answers))
            report = sd.collect_diagnostics(database=True)
        by_name = {c["check"]: c for c in report["checks"]}
        self.assertEqual(report["result"], "fail")
        self.assertEqual(by_name["db_copy_age_hours"]["status"], "pass")
        self.assertIn("read access", by_name["db_active_workflow"]["message"])
        self.assertIn("database administrator", by_name["db_historic_live"]["message"])
        self.assertIn("did not answer", by_name["db_site_plan"]["message"])

    def test_a_stale_copy_fails_but_a_long_weekend_does_not(self):
        self.assertEqual(sd._db_probe_success("db_copy_age_hours", 90)[0], "pass")
        self.assertEqual(sd._db_probe_success("db_copy_age_hours", -3), ("pass", sd._db_probe_success("db_copy_age_hours", 0)[1]))
        status, message = sd._db_probe_success("db_copy_age_hours", 200)
        self.assertEqual(status, "fail")
        self.assertIn("200 hours", message)
        self.assertEqual(sd._db_probe_success("db_active_workflow", 0)[0], "fail")
        self.assertEqual(sd._db_probe_success("db_historic_live", 0)[0], "pass")

    def test_powershell_trouble_fails_every_probe_without_detail(self):
        for error in (sd.SSRSError(500, "powershell.exe C:\\Users\\someone"), OSError("secret")):
            with mock.patch.object(sd, "_run_powershell_db_probes", side_effect=error):
                results = sd._diagnostic_database()
            self.assertEqual([r[1] for r in results], ["fail"] * len(sd.DB_PROBES))
            for _name, _status, message in results:
                self.assertNotIn("someone", message)
                self.assertNotIn("secret", message)

    def test_the_runner_passes_fixed_probes_and_keeps_only_numbers(self):
        out = ("db_active_workflow=1234\r\ndb_copy_age_hours=20\ndb_site_plan=!403\n"
               "db_historic_live=Login failed for user CITY\\someone\nnoise\n").encode("ascii")
        completed = subprocess.CompletedProcess([], 0, stdout=out, stderr=b"detail")
        with mock.patch.object(sd.subprocess, "run", return_value=completed) as run:
            answers = sd._run_powershell_db_probes()
        self.assertEqual(answers, {"db_active_workflow": 1234, "db_copy_age_hours": 20,
                                   "db_site_plan": "!403"})
        env = run.call_args.kwargs["env"]
        self.assertEqual(env["DB_PROBE_COUNT"], str(len(sd.DB_PROBES)))
        self.assertIn("Integrated Security=SSPI", env["DB_PROBE_CONNECTION"])
        self.assertNotIn("Password", env["DB_PROBE_CONNECTION"])
        self.assertNotIn("DB_PROBE_SELFTEST", env)
        self.assertEqual(run.call_args.kwargs["creationflags"], sd._NO_WINDOW)

    def test_a_probe_that_times_out_does_not_fail_the_ones_after_it(self):
        # 7.81 on a city PC: one timeout closed the connection and 46 later
        # checks said "could not be read" in 0.0 seconds without being asked.
        script = sd._PS_DB_PROBE_SCRIPT
        loop = script[script.index("for ($i = 1"):script.index("ExecuteScalar")]
        self.assertRegex(loop, r"\$conn\.State -ne \[System\.Data\.ConnectionState\]::Open\) "
                               r"\{ \$conn\.Close\(\); \$conn\.Open\(\) \}")
        self.assertLess(loop.index("$conn.Open()"), loop.index("CreateCommand"))

    def test_the_probes_are_single_read_only_statements(self):
        for name, sql in sd.DB_PROBES:
            self.assertRegex(name, r"^db_[a-z_]+$")
            self.assertRegex(sql, r"^(SELECT |EXEC \('SELECT )")
            self.assertNotIn(";", sql)
            for word in ("INSERT", "UPDATE", "DELETE", "MERGE", "DROP", "ALTER", "CREATE", "TRUNCATE", "GRANT"):
                self.assertNotRegex(sql.upper(), r"\b%s\b" % word)


@unittest.skipUnless(sys.platform == "win32" and __import__("shutil").which("powershell.exe"),
                     "runs the real PowerShell script, Windows only")
class RealDatabaseProbeScriptTests(unittest.TestCase):
    def test_selftest_prints_one_number_per_probe(self):
        answers = sd._run_powershell_db_probes(selftest=True)
        self.assertEqual(answers, {name: 10 * i for i, (name, _sql) in enumerate(sd.DB_PROBES, 1)})
