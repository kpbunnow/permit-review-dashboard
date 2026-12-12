"""6.57: Report a problem. The server says where the draft goes
(/support.json) and runs the --diagnose connection checks on request
(/diagnostics.json); the address comes from launcher_settings.ini."""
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
        sd._diagnostics_cache.update(at=None, body=None)
        self.addCleanup(sd._diagnostics_cache.update, at=None, body=None)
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
        self.assertEqual(json.loads(body), {"version": sd.VERSION, "support_email": "maintainer@example.com"})

    def test_checks_need_the_dashboard_header(self):
        with mock.patch.object(sd, "collect_diagnostics") as collect:
            status, _ = self.get("/diagnostics.json")
            self.assertEqual(status, 403)
            status, _ = self.get("/diagnostics.json", {sd.ACCELA_OPEN_HEADER: "open"})
            self.assertEqual(status, 403)
        collect.assert_not_called()

    def test_checks_run_once_a_minute_without_database_counts(self):
        report = {"schema_version": 1, "result": "pass", "checks": []}
        with mock.patch.object(sd, "collect_diagnostics", return_value=report) as collect:
            for _ in range(2):
                status, body = self.get("/diagnostics.json", {sd.ACCELA_OPEN_HEADER: "diagnose"})
                self.assertEqual(status, 200)
                self.assertEqual(json.loads(body), report)
        collect.assert_called_once_with()          # no database=True: no counts from a button
        self.assertNotIn("database", collect.call_args.kwargs)

    def test_other_host_names_are_refused(self):
        with mock.patch.object(sd, "collect_diagnostics") as collect:
            status, _ = self.get("/diagnostics.json", {"Host": "evil.example.com",
                                                       sd.ACCELA_OPEN_HEADER: "diagnose"})
            self.assertNotEqual(status, 200)
            status, _ = self.get("/support.json", {"Host": "evil.example.com"})
            self.assertNotEqual(status, 200)
        collect.assert_not_called()


if __name__ == "__main__":
    unittest.main()
