"""6.57: Report a problem. The server says where the draft goes
(/support.json) and runs the --diagnose connection checks on request
(/diagnostics.json); the address comes from launcher_settings.ini."""
import no_city; no_city.on()  # no test may reach a city server
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import launch_app as la  # noqa: E402
import serve_dashboard as sd  # noqa: E402


class SupportEmailTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(setattr, sd, "SUPPORT_EMAIL", sd.SUPPORT_EMAIL)

    def test_only_one_plain_address_is_accepted(self):
        self.assertTrue(sd.set_support_email("  someone@example.com "))
        self.assertEqual(sd.SUPPORT_EMAIL, "someone@example.com")
        for bad in ("someone", "a@example.com, b@example.com", "a@example.com\nBcc: b@example.com",
                    "a@example.com?bcc=b@example.com", "<a@example.com>", "a b@example.com"):
            self.assertFalse(sd.set_support_email(bad), bad)
            self.assertEqual(sd.SUPPORT_EMAIL, "someone@example.com")   # unchanged
        self.assertTrue(sd.set_support_email(""))
        self.assertEqual(sd.SUPPORT_EMAIL, "")

    def test_the_shipped_settings_name_nobody(self):
        # Never commit a real address; the maintainer fills it in.
        with tempfile.TemporaryDirectory() as root:
            self.assertEqual(la.read_settings(root, ROOT)["support_email"], "")

    def test_the_settings_reach_the_server_and_a_bad_one_is_ignored(self):
        with mock.patch.dict(os.environ, {"PERMIT_DASH_SUPPORT_EMAIL": ""}):
            la.apply_data_sources({"support_email": "maintainer@example.com"})
            self.assertEqual(sd.SUPPORT_EMAIL, "maintainer@example.com")
            with self.assertLogs("permit_dashboard", "WARNING"):
                la.apply_data_sources({"support_email": "not an address"})
            self.assertEqual(sd.SUPPORT_EMAIL, "maintainer@example.com")

    def test_the_environment_wins(self):
        sd.set_support_email("from-env@example.com")
        with mock.patch.dict(os.environ, {"PERMIT_DASH_SUPPORT_EMAIL": "from-env@example.com"}):
            la.apply_data_sources({"support_email": "maintainer@example.com"})
        self.assertEqual(sd.SUPPORT_EMAIL, "from-env@example.com")


class EndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        sd._diagnostics_cache.update(at=None, report=None)
        self.addCleanup(sd._diagnostics_cache.update, at=None, report=None)
        self.addCleanup(setattr, sd, "SUPPORT_EMAIL", sd.SUPPORT_EMAIL)

    def get(self, path, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request("GET", path, headers=headers or {})
            resp = conn.getresponse()
            return resp.status, resp.read()
        finally:
            conn.close()

    def test_support_names_the_version_and_address(self):
        sd.set_support_email("maintainer@example.com")
        status, body = self.get("/support.json")
        self.assertEqual(status, 200)
        info = json.loads(body)
        self.assertEqual((info["version"], info["support_email"]), (sd.VERSION, "maintainer@example.com"))
        # 6.94: how this server runs, in fixed words and numbers only.
        self.assertEqual(set(info), {"version", "support_email", "app", "server_minutes", "python", "sources"})
        self.assertIn(info["app"], ("desktop app", "console", "service", "unknown"))
        self.assertIsInstance(info["server_minutes"], int)
        self.assertEqual(set(info["sources"]), {"main", "historic", "land_use"})
        for value in info["sources"].values():
            self.assertIn(value, sd.DATA_SOURCES)

    def test_support_names_how_the_server_was_started(self):
        self.addCleanup(setattr, sd, "RUNNING_AS", sd.RUNNING_AS)
        for kind, said in (("desktop app", "desktop app"), ("console", "console"), ("a path C:/x", "unknown")):
            sd.RUNNING_AS = kind
            self.assertEqual(json.loads(self.get("/support.json")[1])["app"], said)

    def test_recent_warnings_need_the_dashboard_header_and_are_scrubbed(self):
        if sd.RECENT_PROBLEMS not in sd.log.handlers:      # another test may have removed it
            sd.log.addHandler(sd.RECENT_PROBLEMS)
            self.addCleanup(sd.log.removeHandler, sd.RECENT_PROBLEMS)
        self.assertEqual(self.get("/support_log.json")[0], 403)
        self.assertEqual(self.get("/support_log.json", {sd.ACCELA_OPEN_HEADER: "open"})[0], 403)
        sd.log.warning("Could not read %s: %s", "Permit_Review_Dashboard.html", r"denied: C:\Users\someone\x.html")
        status, body = self.get("/support_log.json", {sd.ACCELA_OPEN_HEADER: "diagnose"})
        self.assertEqual(status, 200)
        answer = json.loads(body)
        self.assertGreaterEqual(answer["count"], 1)
        # Other tests' threads may log too, so look for this line.
        mine = [line for line in answer["lines"] if line["text"].startswith("Could not read")]
        self.assertEqual(mine[-1], {"level": "WARNING", "minutes_ago": 0,
                                    "text": "Could not read Permit_Review_Dashboard.html: denied: <path>"})
        self.assertNotIn("someone", body.decode("ascii"))

    def test_checks_need_the_dashboard_header(self):
        with mock.patch.object(sd, "collect_diagnostics") as collect:
            status, _ = self.get("/diagnostics.json")
            self.assertEqual(status, 403)
            status, _ = self.get("/diagnostics.json", {sd.ACCELA_OPEN_HEADER: "open"})
            self.assertEqual(status, 403)
        collect.assert_not_called()

    def test_checks_run_once_and_say_whether_the_answer_is_fresh(self):
        report = {"schema_version": 1, "result": "pass", "checks": []}
        hdr = {sd.ACCELA_OPEN_HEADER: "diagnose"}
        with mock.patch.object(sd, "collect_diagnostics", return_value=report) as collect:
            states = []
            for _ in range(2):
                status, body = self.get("/diagnostics.json", hdr)
                self.assertEqual(status, 200)
                answer = json.loads(body)
                self.assertEqual(answer["result"], "pass")
                self.assertIsInstance(answer["age_seconds"], int)
                states.append(answer["state"])
        self.assertEqual(states, ["fresh", "cached"])     # SUP1: an earlier run is labelled
        collect.assert_called_once_with()          # no database=True: no counts from a button
        self.assertNotIn("database", collect.call_args.kwargs)

    def test_a_request_during_a_run_is_told_busy_at_once(self):
        # SUP1: a second window (or a retry after the page stopped waiting)
        # must not hang for minutes on the lock.
        started, release = threading.Event(), threading.Event()

        def slow():
            started.set()
            release.wait(10)
            return {"schema_version": 1, "result": "pass", "checks": []}
        hdr = {sd.ACCELA_OPEN_HEADER: "diagnose"}
        with mock.patch.object(sd, "collect_diagnostics", side_effect=slow):
            first = {}
            t = threading.Thread(target=lambda: first.update(answer=self.get("/diagnostics.json", hdr)))
            t.start()
            self.assertTrue(started.wait(5))
            status, body = self.get("/diagnostics.json", hdr)
            self.assertEqual((status, json.loads(body)), (200, {"schema_version": 1, "state": "busy"}))
            release.set()
            t.join(10)
        self.assertEqual(json.loads(first["answer"][1])["state"], "fresh")
        status, body = self.get("/diagnostics.json", hdr)          # the finished run is kept
        self.assertEqual(json.loads(body)["state"], "cached")

    def test_each_report_check_names_its_role_for_this_computer(self):
        report = {"schema_version": 1, "result": "fail", "checks": [
            {"check": "python", "status": "pass", "message": "ok"},
            {"check": "ssrs", "status": "fail", "message": "x"},
            {"check": "ssrs_historic", "status": "fail", "message": "x"},
            {"check": "ssrs_land_use", "status": "pass", "message": "x"}]}
        for active, historic, roles in (("auto", "database", ("backup", "unused")),
                                        ("report", "auto", ("primary", "backup"))):
            with mock.patch.multiple(sd, ACTIVE_WORKFLOW_SOURCE=active, HISTORIC_SOURCE=historic):
                out = sd.page_diagnostics(report, "fresh", 3.7)
            by = {c["check"]: c.get("role") for c in out["checks"]}
            self.assertEqual((by["ssrs"], by["ssrs_historic"]), roles)
            self.assertEqual(by["ssrs_land_use"], "primary")        # follows LAND_USE_SOURCE
            self.assertIsNone(by["python"])
            self.assertEqual((out["result"], out["age_seconds"]), ("fail", 3))   # --diagnose result kept
        self.assertNotIn("role", report["checks"][1])                # the cached report is not changed

    def test_other_host_names_are_refused(self):
        with mock.patch.object(sd, "collect_diagnostics") as collect:
            status, _ = self.get("/diagnostics.json", {"Host": "evil.example.com",
                                                       sd.ACCELA_OPEN_HEADER: "diagnose"})
            self.assertNotEqual(status, 200)
            status, _ = self.get("/support.json", {"Host": "evil.example.com"})
            self.assertNotEqual(status, 200)
            status, _ = self.get("/support_log.json", {"Host": "evil.example.com", sd.ACCELA_OPEN_HEADER: "diagnose"})
            self.assertNotEqual(status, 200)
        collect.assert_not_called()


class SupportLogScrubTests(unittest.TestCase):
    """6.94: a server warning goes into a problem report only after paths,
    addresses, email addresses, quoted values and this computer's user and
    machine names are taken out, and only the last lines are kept."""

    def test_private_parts_are_taken_out(self):
        cases = {
            r"Update check failed (OSError: [Errno 2] \\server\share\x); running 6.9":
                "Update check failed (OSError: [Errno 2] <path> running 6.9",
            r"Permission denied: C:\Users\someone\x.html": "Permission denied: <path>",
            "Refused a request addressed to host 'evil.example'": "Refused a request addressed to host <text>",
            "see https://x.example/a?b=1 and /home/u/file.txt for a@b.example.com":
                "see <address> and <path> for <email>",
            "Site Plan from live Accela data failed (504); using the daily copy":
                "Site Plan from live Accela data failed (504); using the daily copy",
            "first line\nsecond line C:\\x": "first line",
            "first line\rsecond line": "first line",
            r"Read C:\Shared Docs\Private Folder\notes.txt": "Read <path>",
            r"Read \\share\Shared Docs\Private Folder\notes.txt": "Read <path>",
            "tab\there \u00e9": "tab here",
        }
        for raw, want in cases.items():
            self.assertEqual(sd.scrub_support_text(raw, []), want, raw)
        self.assertEqual(sd.scrub_support_text("jdoe on PC-123 failed; jdoes kept", ["PC-123", "jdoe"]),
                         "<name> on <name> failed; jdoes kept")
        self.assertEqual(len(sd.scrub_support_text("x" * 500, [])), sd.SUPPORT_LOG_TEXT)

    def test_only_the_last_warnings_are_kept(self):
        keeper = sd._RecentProblems()
        keeper.identity = []
        logger = sd.logging.getLogger("permit_dashboard.scrubtest")
        logger.propagate = False
        logger.addHandler(keeper)
        self.addCleanup(logger.removeHandler, keeper)
        logger.info("not kept")
        for i in range(sd.SUPPORT_LOG_LINES + 5):
            logger.warning("warning %d", i)
        logger.error("bad %s", object())
        snap = keeper.snapshot()
        self.assertEqual(snap["count"], sd.SUPPORT_LOG_LINES + 6)
        self.assertEqual(len(snap["lines"]), sd.SUPPORT_LOG_LINES)
        self.assertEqual(snap["lines"][0]["text"], "warning 6")
        self.assertEqual(snap["lines"][-1]["level"], "ERROR")
        self.assertTrue(snap["lines"][-1]["text"].startswith("bad <"))

    def test_a_message_that_cannot_be_written_does_not_raise(self):
        keeper = sd._RecentProblems()
        record = sd.logging.LogRecord("x", sd.logging.WARNING, "f", 1, "%d", ("not a number",), None)
        keeper.emit(record)
        self.assertEqual(keeper.snapshot()["lines"][0]["text"], "a message that could not be written")

    def test_the_desktop_app_says_so(self):
        self.addCleanup(setattr, sd, "RUNNING_AS", sd.RUNNING_AS)
        with mock.patch.object(la, "read_settings", return_value={}), \
                mock.patch.object(la, "apply_data_sources"), \
                mock.patch.object(la, "run_app", return_value=0), \
                mock.patch.object(sd, "setup_logging"):
            self.assertEqual(la._main(ROOT, ROOT, ["--no-update"]), 0)
        self.assertEqual(sd.RUNNING_AS, "desktop app")


if __name__ == "__main__":
    unittest.main()
