"""diagnostics.py on its own (refactoring plan R6, 7.15).

What the --diagnose report says, built against a stand-in server whose
probes answer whatever each test needs: no PowerShell, no port, no report
server. tests/test_diagnostics.py still drives the real server's report.
"""
import no_city; no_city.on()  # no test may reach a city server
import json
import os
import sys
import types
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import diagnostics  # noqa: E402

SSRSError = diagnostics.SSRSError
SECRET = "C:\\Users\\someone\\secret-path report row SECRET-TEXT"


class _Arrivals:
    def __init__(self, status=None, read=None, fail=False):
        self._status, self._read, self._fail = status or {}, read, fail

    def status(self):
        if self._fail:
            raise RuntimeError(SECRET)
        return 200, json.dumps(self._status)

    def last_read_summary(self):
        return self._read


def fake_server(**changes):
    s = types.SimpleNamespace(
        __file__=os.path.join(ROOT, "serve_dashboard.py"), DASHBOARD_FILENAME="Permit_Review_Dashboard.html",
        MIN_PYTHON=(3, 0), VERSION="9.99", DB_PROBE_TIMEOUT=120, DB_COPY_MAX_AGE_HOURS=96,
        DB_PROBES=[("db_active_workflow", "SELECT 1"), ("db_historic_live", "SELECT 1")],
        ACTIVE_WORKFLOW_SOURCE="auto", HISTORIC_SOURCE="report",
        ARRIVALS=_Arrivals({"route_source": "live", "available": True, "times": "on"}, {"outcome": "ok", "stops": 3}),
        probes=[], db_answers={"db_active_workflow": 12, "db_historic_live": 4})
    s._diagnostic_powershell = lambda: s.probes.append("powershell") or True
    s._diagnostic_local_probe = lambda path, expected: s.probes.append(path) or True
    s._diagnostic_ssrs = lambda: s.probes.append("ssrs") or ("pass", "main ok")
    s._diagnostic_historic = lambda: s.probes.append("historic") or ("pass", "historic ok")
    s._diagnostic_land_use = lambda: s.probes.append("land_use") or ("pass", "land use ok")
    s._run_powershell_db_probes = lambda: s.db_answers
    s._db_probe_failure = lambda name, code: diagnostics.db_probe_failure(s, name, code)
    s._db_probe_success = lambda name, value: diagnostics.db_probe_success(s, name, value)
    s._diagnostic_database = lambda: diagnostics.database_checks(s)
    s._upstream_checks = lambda skip, database: diagnostics.upstream_checks(s, skip, database)
    s._arrival_diagnostics = lambda: diagnostics.arrivals(s)
    s.sql_worker_stats = lambda: {"kept": 0}
    for k, v in changes.items():
        setattr(s, k, v)
    return s


def statuses(report):
    return dict((c["check"], c["status"]) for c in report["checks"])


class CollectTests(unittest.TestCase):

    def test_on_windows_every_check_runs_in_order_and_all_pass(self):
        s = fake_server()
        with mock.patch.object(diagnostics.os, "name", "nt"):
            report = diagnostics.collect(s, database=True)
        self.assertEqual(report["result"], "pass")
        self.assertEqual([c["check"] for c in report["checks"]],
                         ["python", "windows", "dashboard_file", "powershell", "local_health", "local_version",
                          "ssrs", "ssrs_historic", "ssrs_land_use", "db_active_workflow", "db_historic_live"])
        self.assertEqual(s.probes, ["powershell", "/health", "/version", "ssrs", "historic", "land_use"])
        self.assertEqual((report["dashboard_version"], report["sql_workers"], report["arrivals"]["route_stops"]),
                         ("9.99", {"kept": 0}, 3))

    def test_elsewhere_powershell_and_the_upstream_checks_are_skipped(self):
        s = fake_server()
        with mock.patch.object(diagnostics.os, "name", "posix"):
            report = diagnostics.collect(s, database=True)
        st = statuses(report)
        self.assertEqual((st["windows"], st["powershell"], st["ssrs"], st["db_historic_live"]),
                         ("fail", "skipped", "skipped", "skipped"))
        self.assertNotIn("ssrs", s.probes)
        self.assertEqual(report["result"], "fail")

    def test_skip_ssrs_and_no_database_leave_those_checks_out_or_skipped(self):
        s = fake_server()
        with mock.patch.object(diagnostics.os, "name", "nt"):
            report = diagnostics.collect(s, skip_ssrs=True)
        st = statuses(report)
        self.assertEqual((st["ssrs"], report["result"]), ("skipped", "incomplete"))
        self.assertNotIn("db_active_workflow", st)

    def test_a_failed_probe_fails_the_report_and_a_dead_port_skips_the_version(self):
        s = fake_server()
        s._diagnostic_local_probe = lambda path, expected: s.probes.append(path) or False
        s._diagnostic_historic = lambda: ("fail", "historic down")
        with mock.patch.object(diagnostics.os, "name", "nt"):
            report = diagnostics.collect(s)
        st = statuses(report)
        self.assertEqual((st["local_health"], st["local_version"], st["ssrs_historic"], report["result"]),
                         ("fail", "fail", "fail", "fail"))
        self.assertEqual(s.probes, ["powershell", "/health", "ssrs", "land_use"])

    def test_no_powershell_skips_the_reports(self):
        s = fake_server(_diagnostic_powershell=lambda: False)
        with mock.patch.object(diagnostics.os, "name", "nt"):
            st = statuses(diagnostics.collect(s))
        self.assertEqual((st["powershell"], st["ssrs"]), ("fail", "skipped"))


class ReportCheckTests(unittest.TestCase):

    def test_a_recognized_report_passes_and_anything_else_fails_without_its_text(self):
        roots = diagnostics.MAIN_REPORT_ROOTS
        good = b'<Report xmlns="Permit_Active_Workflow"><x/></Report>'
        self.assertEqual(diagnostics.report_check(lambda: good, roots, "active workflow report"),
                         ("pass", "The active workflow report was reached and recognized."))
        status, message = diagnostics.report_check(lambda: b"<html>" + SECRET.encode() + b"</html>", roots, "X")
        self.assertEqual(status, "fail")
        self.assertNotIn("SECRET", message)

    def test_each_failure_code_has_its_own_advice_and_no_raw_error(self):
        seen = set()
        for code in (401, 403, 404, 500, 504, 418):
            def fetch(code=code):
                raise SSRSError(code, SECRET)
            status, message = diagnostics.report_check(fetch, (), "Historic report")
            self.assertEqual(status, "fail")
            self.assertNotIn("SECRET", message)
            seen.add(message)
        self.assertEqual(len(seen), 6)

        def broken():
            raise OSError(SECRET)
        self.assertEqual(diagnostics.report_check(broken, (), "X"),
                         ("fail", "The report check could not complete. Ask the dashboard maintainer for help."))

    def test_the_server_checks_each_report_with_its_own_roots(self):
        import serve_dashboard as sd
        self.assertIs(sd._diagnostic_report, diagnostics.report_check)
        self.assertIs(sd._DIAGNOSTIC_SOURCE_OF, diagnostics.SOURCE_OF_CHECK)
        for name, xml in (("_diagnostic_ssrs", b'<Report xmlns="Permit_Active_Workflow"/>'),
                          ("_diagnostic_historic", b'<Report xmlns="ActiveLandmarkHistoricReviewPermits"/>')):
            with mock.patch.object(sd, "_run_powershell_fetch", lambda url=None, xml=xml: xml):
                self.assertEqual(getattr(sd, name)()[0], "pass", name)
        with mock.patch.object(sd, "fetch_land_use_upstream",
                               lambda: b'<Report xmlns="LandUseActiveWorkflowTasks"/>'):
            self.assertEqual(sd._diagnostic_land_use()[0], "pass")


class DatabaseCheckTests(unittest.TestCase):

    def test_answers_failures_and_timings(self):
        s = fake_server(DB_PROBES=[("db_active_workflow", ""), ("db_historic_live", ""), ("db_site_plan", ""),
                                   ("db_copy_age_hours", ""), ("db_tasks_live", "")])
        answers = diagnostics_answers({"db_active_workflow": 0, "db_historic_live": "!404",
                                       "db_site_plan": "!404", "db_copy_age_hours": 120}, {"db_active_workflow": 1500})
        s._run_powershell_db_probes = lambda: answers
        results = dict((n, (st, msg)) for n, st, msg in diagnostics.database_checks(s))
        self.assertEqual(results["db_active_workflow"][0], "fail")
        self.assertTrue(results["db_active_workflow"][1].endswith(" Took 1.5 seconds."))
        self.assertIn("Live Accela data could not be reached", results["db_historic_live"][1])
        self.assertEqual(results["db_site_plan"][1],
                         "The Site Plan tables was not found in the reporting database. Ask the dashboard maintainer to check it.")
        self.assertEqual(results["db_copy_age_hours"][0], "fail")
        self.assertEqual(results["db_tasks_live"],
                         ("fail", "The database check could not complete. Ask the dashboard maintainer for help."))

    def test_a_powershell_failure_fails_every_check_without_its_text(self):
        s = fake_server()

        def broken():
            raise OSError(SECRET)
        s._run_powershell_db_probes = broken
        for _name, status, message in diagnostics.database_checks(s):
            self.assertEqual(status, "fail")
            self.assertNotIn("SECRET", message)

    def test_failure_codes_and_the_settings_they_read_at_call_time(self):
        s = fake_server()
        self.assertIn("cannot read the active workflow view", diagnostics.db_probe_failure(s, "db_active_workflow", "!403"))
        self.assertIn("within 120 seconds", diagnostics.db_probe_failure(s, "db_active_workflow", "!504"))
        s.DB_PROBE_TIMEOUT = 30
        self.assertIn("within 30 seconds", diagnostics.db_probe_failure(s, "db_active_workflow", "!504"))
        self.assertIn("could not be reached", diagnostics.db_probe_failure(s, "db_active_workflow", "!0"))
        self.assertIn("could not be read", diagnostics.db_probe_failure(s, "db_active_workflow", "!7"))
        self.assertEqual(diagnostics.db_probe_success(s, "db_copy_age_hours", 96)[0], "pass")
        s.DB_COPY_MAX_AGE_HOURS = 48
        self.assertEqual(diagnostics.db_probe_success(s, "db_copy_age_hours", 96)[0], "fail")
        self.assertEqual(diagnostics.db_probe_success(s, "db_site_plan_repeats", 3)[0], "pass")
        self.assertEqual(diagnostics.db_probe_success(s, "db_tasks_live", 7),
                         ("pass", "Live Accela data for the workflow task list can be read (7 active tasks)."))

    def test_every_shipped_probe_has_words(self):
        import serve_dashboard as sd
        for name, _sql in sd.DB_PROBES:
            with self.subTest(probe=name):
                self.assertIn(name, diagnostics.DB_PROBE_LABELS)
                self.assertIn(diagnostics.db_probe_success(sd, name, 1)[0], ("pass", "fail"))
                self.assertTrue(diagnostics.db_probe_failure(sd, name, "!404"))
        self.assertLessEqual(diagnostics.LIVE_PROBES, set(diagnostics.DB_PROBE_LABELS))


def diagnostics_answers(values, ms):
    answers = dict(values)
    answers = type("Answers", (dict,), {})(answers)
    answers.ms = ms
    return answers


class PageAndArrivalTests(unittest.TestCase):

    def test_each_report_checks_role_follows_this_computers_setting(self):
        s = fake_server()
        report = {"result": "fail", "checks": [{"check": "ssrs"}, {"check": "ssrs_historic"},
                                               {"check": "ssrs_land_use"}, {"check": "python"}]}
        out = diagnostics.for_page(s, report, "fresh", -5)
        self.assertEqual([c.get("role") for c in out["checks"]], ["backup", "primary", "primary", None])
        self.assertEqual((out["state"], out["age_seconds"], out["result"]), ("fresh", 0, "fail"))
        s.ACTIVE_WORKFLOW_SOURCE = "database"
        self.assertEqual(diagnostics.for_page(s, report, "fresh", 1)["checks"][0]["role"], "unused")
        self.assertNotIn("role", report["checks"][0])

    def test_arrival_state_carries_only_tokens_and_counts(self):
        s = fake_server(ARRIVALS=_Arrivals({"route_source": "live", "origin": SECRET, "available": True,
                                            "stale": "yes", "model": {"model_version": "m-1"}},
                                           {"outcome": "ok", "stops": True, "legs": {"geocode": 2}}))
        out = diagnostics.arrivals(s)
        self.assertEqual((out["route_source"], out["model_origin"], out["model_version"], out["route_stops"],
                          out["model_stale"], out["model_available"]), ("live", None, "m-1", None, None, True))
        self.assertEqual(out["route_legs"]["geocode"], 2)

    def test_a_failing_arrival_status_is_reported_as_an_error_code(self):
        s = fake_server(ARRIVALS=_Arrivals(fail=True))
        with self.assertLogs("permit_dashboard", "WARNING") as logs:
            out = diagnostics.arrivals(s)
        self.assertEqual(out, {"route_source": None, "model_available": False, "model_category": "error"})
        self.assertNotIn("SECRET", logs.output[0])


if __name__ == "__main__":
    unittest.main()
