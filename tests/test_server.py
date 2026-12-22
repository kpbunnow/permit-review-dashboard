"""Tests for serve_dashboard.py.

Standard library only. PowerShell is never actually invoked: every test that
reaches the SSRS fetch patches subprocess.run or fetch_ssrs_xml, so the suite
runs on Linux, macOS and Windows alike (including GitHub Actions / Codex).

Run from the repo root:
    python -m unittest discover -s tests -v
"""

import no_city; no_city.on()  # no test may reach a city server
import base64
import http.client
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import serve_dashboard as sd  # noqa: E402


def _completed(stdout="", stderr="", returncode=0):
    return subprocess.CompletedProcess(
        args=["powershell.exe"], returncode=returncode,
        stdout=stdout.encode("utf-8"), stderr=stderr.encode("utf-8"))


# ---------------------------------------------------------------------------
# Security invariants - these encode decisions documented in INSTALL_SERVICE.md
# ---------------------------------------------------------------------------

class SecurityInvariantTests(unittest.TestCase):

    def test_binds_loopback_only(self):
        # /ssrs.xml has no authentication; it is safe ONLY because nobody but
        # the logged-in user can reach it. Changing this needs a design review,
        # not a config tweak. See "What this does not do" in INSTALL_SERVICE.md.
        self.assertEqual(sd.BIND_HOST, "127.0.0.1")

    def test_default_port_needs_no_elevation(self):
        self.assertGreaterEqual(sd.PORT, 1024)

    def test_ssrs_url_is_https_xml_render(self):
        self.assertTrue(sd.SSRS_URL.startswith("https://"))
        self.assertIn("rs:Format=XML", sd.SSRS_URL)
        self.assertIn("rs:Command=Render", sd.SSRS_URL)


class HostCheckTests(unittest.TestCase):

    def test_host_is_local(self):
        for ok in ("localhost", "localhost:8765", "LocalHost:1", "localhost.",
                   "127.0.0.1", "127.0.0.1:8765", "[::1]", "[::1]:8765",
                   "", None):
            self.assertTrue(sd.host_is_local(ok), repr(ok))
        for bad in ("evil.example", "evil.example:8765", "localhost.evil.com",
                    "127.0.0.1.evil.example", "localhost@evil.com",
                    "10.0.0.5:8765", "192.168.1.9", "[::2]", "::1", "[::1"):
            self.assertFalse(sd.host_is_local(bad), repr(bad))


class PortSettingTests(unittest.TestCase):
    """PERMIT_DASH_PORT typos must give a readable message, not a traceback."""

    def _port(self, value):
        env = {} if value is None else {"PERMIT_DASH_PORT": value}
        with mock.patch.dict(os.environ, env, clear=False):
            if value is None:
                os.environ.pop("PERMIT_DASH_PORT", None)
            return sd._port_from_env()

    def test_default_and_valid_values(self):
        self.assertEqual(self._port(None), sd.DEFAULT_PORT)
        self.assertEqual(self._port(""), sd.DEFAULT_PORT)
        self.assertEqual(self._port(" 8766 "), 8766)
        self.assertEqual(self._port("1024"), 1024)
        self.assertEqual(self._port("65535"), 65535)

    def test_bad_values_exit_with_guidance(self):
        for bad in ("abc", "80", "1023", "65536", "-5", "87.5"):
            with mock.patch("sys.stderr") as err, self.assertRaises(SystemExit) as cm:
                self._port(bad)
            self.assertEqual(cm.exception.code, 1, bad)
            written = "".join(c.args[0] for c in err.write.call_args_list)
            self.assertIn("PERMIT_DASH_PORT", written)
            self.assertIn("1024", written)


# ---------------------------------------------------------------------------
# Error hints
# ---------------------------------------------------------------------------

class HintTests(unittest.TestCase):

    def test_known_codes_have_hints(self):
        for code in (401, 403, 404, 500):
            self.assertTrue(sd._hint_for_code(code).strip(), code)

    def test_unknown_code_has_no_hint(self):
        self.assertEqual(sd._hint_for_code(418), "")


# ---------------------------------------------------------------------------
# PowerShell output parsing
# ---------------------------------------------------------------------------

class PowerShellFetchTests(unittest.TestCase):

    def _run(self, **kw):
        with mock.patch.object(sd.subprocess, "run", **kw):
            return sd._run_powershell_fetch()

    def test_ok_payload_is_base64_decoded(self):
        payload = b"<Report><Details RECORD_ID='X'/></Report>"
        out = self._run(return_value=_completed(
            "OK:" + base64.b64encode(payload).decode("ascii")))
        self.assertEqual(out, payload)

    def test_http_error_code_is_propagated(self):
        with self.assertRaises(sd.SSRSError) as ctx:
            self._run(return_value=_completed("ERR:404:Not Found"))
        self.assertEqual(ctx.exception.http_code, 404)
        # 5.46: the hint also covers a report that is not published yet (the
        # Land Use report, until it is).
        self.assertIn("has moved, been renamed or is not published yet", ctx.exception.message)

    def test_error_message_containing_colons_is_preserved(self):
        with self.assertRaises(sd.SSRSError) as ctx:
            self._run(return_value=_completed("ERR:500:a: b: c"))
        self.assertIn("a: b: c", ctx.exception.message)

    def test_code_zero_means_unreachable_502(self):
        with self.assertRaises(sd.SSRSError) as ctx:
            self._run(return_value=_completed("ERR:0:name could not be resolved"))
        self.assertEqual(ctx.exception.http_code, 502)
        self.assertIn("Could not reach", ctx.exception.message)

    def test_powershell_missing_is_500(self):
        with self.assertRaises(sd.SSRSError) as ctx:
            self._run(side_effect=FileNotFoundError())
        self.assertEqual(ctx.exception.http_code, 500)
        self.assertIn("powershell.exe", ctx.exception.message)

    def test_powershell_timeout_is_504(self):
        with self.assertRaises(sd.SSRSError) as ctx:
            self._run(side_effect=subprocess.TimeoutExpired("powershell.exe", 1))
        self.assertEqual(ctx.exception.http_code, 504)

    def test_nonzero_exit_without_protocol_output_is_500(self):
        with self.assertRaises(sd.SSRSError) as ctx:
            self._run(return_value=_completed("", "boom", returncode=1))
        self.assertEqual(ctx.exception.http_code, 500)
        self.assertIn("boom", ctx.exception.message)

    def test_unexpected_output_is_500(self):
        with self.assertRaises(sd.SSRSError) as ctx:
            self._run(return_value=_completed("hello"))
        self.assertEqual(ctx.exception.http_code, 500)

    def test_url_and_timeout_are_passed_by_environment(self):
        # The URL travels in an env var, never interpolated into the script,
        # so a report path can't inject PowerShell.
        captured = {}

        def fake_run(cmd, **kw):
            captured["env"] = kw["env"]
            captured["cmd"] = cmd
            return _completed("OK:" + base64.b64encode(b"x").decode())

        with mock.patch.object(sd.subprocess, "run", side_effect=fake_run):
            sd._run_powershell_fetch()
        self.assertEqual(captured["env"]["SSRS_URL"], sd.SSRS_URL)
        self.assertEqual(captured["env"]["SSRS_TIMEOUT_SEC"], str(sd.SSRS_TIMEOUT))
        self.assertNotIn(sd.SSRS_URL, " ".join(captured["cmd"]))


# ---------------------------------------------------------------------------
# Cache: TTL, error cache, single-flight
# ---------------------------------------------------------------------------

class CacheTests(unittest.TestCase):

    def test_success_is_cached_within_ttl(self):
        cache = sd._SSRSCache(ttl=60, error_ttl=5, wait_timeout=5)
        with mock.patch.object(sd, "_run_powershell_fetch",
                               return_value=b"data") as fetch:
            self.assertEqual(cache.get(), (b"data", False))
            self.assertEqual(cache.get(), (b"data", True))
        self.assertEqual(fetch.call_count, 1)

    def test_ttl_zero_disables_cache(self):
        cache = sd._SSRSCache(ttl=0, error_ttl=0, wait_timeout=5)
        with mock.patch.object(sd, "_run_powershell_fetch",
                               return_value=b"data") as fetch:
            cache.get()
            cache.get()
        self.assertEqual(fetch.call_count, 2)

    def test_error_is_cached_and_reraised_as_fresh_exception(self):
        cache = sd._SSRSCache(ttl=60, error_ttl=60, wait_timeout=5)
        with mock.patch.object(sd, "_run_powershell_fetch",
                               side_effect=sd.SSRSError(502, "down")) as fetch:
            with self.assertRaises(sd.SSRSError) as first:
                cache.get()
            with self.assertRaises(sd.SSRSError) as second:
                cache.get()
        self.assertEqual(fetch.call_count, 1)
        self.assertEqual(second.exception.http_code, 502)
        self.assertIsNot(first.exception, second.exception)

    def test_success_clears_cached_error(self):
        cache = sd._SSRSCache(ttl=60, error_ttl=0, wait_timeout=5)
        with mock.patch.object(sd, "_run_powershell_fetch",
                               side_effect=[sd.SSRSError(502, "down"), b"ok"]):
            with self.assertRaises(sd.SSRSError):
                cache.get()
            self.assertEqual(cache.get(), (b"ok", False))

    def test_concurrent_callers_share_one_fetch(self):
        cache = sd._SSRSCache(ttl=60, error_ttl=5, wait_timeout=5)
        calls = []

        def slow_fetch():
            calls.append(1)
            time.sleep(0.2)
            return b"shared"

        results = []
        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=slow_fetch):
            threads = [threading.Thread(target=lambda: results.append(cache.get()[0]))
                       for _ in range(8)]
            for t in threads:
                t.start()
            for t in threads:
                t.join()
        self.assertEqual(len(calls), 1)
        self.assertEqual(results, [b"shared"] * 8)

    def test_waiters_give_up_after_wait_timeout(self):
        cache = sd._SSRSCache(ttl=60, error_ttl=5, wait_timeout=0.1)
        release = threading.Event()

        def blocked_fetch():
            release.wait(5)
            return b"late"

        with mock.patch.object(sd, "_run_powershell_fetch", side_effect=blocked_fetch):
            t = threading.Thread(target=cache.get)
            t.start()
            time.sleep(0.05)
            try:
                with self.assertRaises(sd.SSRSError) as ctx:
                    cache.get()
                self.assertEqual(ctx.exception.http_code, 503)
            finally:
                release.set()
                t.join()


# ---------------------------------------------------------------------------
# HTTP handler, end to end on an ephemeral port
# ---------------------------------------------------------------------------

class HandlerTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls._old_cwd = os.getcwd()
        cls._tmp = tempfile.TemporaryDirectory()
        os.chdir(cls._tmp.name)
        with open(sd.DASHBOARD_FILENAME, "wb") as fh:
            fh.write(b"<!DOCTYPE html><title>test dashboard</title>")
        # A file that must NOT be reachable: no directory serving.
        with open("secret.txt", "w") as fh:
            fh.write("do not serve")
        cls.server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        os.chdir(cls._old_cwd)
        cls._tmp.cleanup()

    def _req(self, path, method="GET", host=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request(method, path, headers={"Host": host} if host else (headers or {}))
            resp = conn.getresponse()
            return resp.status, dict(resp.getheaders()), resp.read()
        finally:
            conn.close()

    def test_root_serves_dashboard(self):
        status, headers, body = self._req("/")
        self.assertEqual(status, 200)
        self.assertIn(b"test dashboard", body)
        self.assertIn("text/html", headers["Content-Type"])
        self.assertIn("no-store", headers["Cache-Control"])

    def test_dashboard_by_name_and_query_string(self):
        self.assertEqual(self._req("/" + sd.DASHBOARD_FILENAME)[0], 200)
        self.assertEqual(self._req("/?email=owa")[0], 200)

    def test_health_and_version(self):
        self.assertEqual(self._req("/health")[2], b"ok")
        self.assertEqual(self._req("/version")[2], sd.VERSION.encode())

    def test_other_paths_are_404(self):
        for path in ("/secret.txt", "/serve_dashboard.py", "/logs/",
                     "/../secret.txt", "/favicon.ico"):
            self.assertEqual(self._req(path)[0], 404, path)

    def test_head_requests(self):
        self.assertEqual(self._req("/health", "HEAD")[0], 200)
        self.assertEqual(self._req("/nope", "HEAD")[0], 404)

    def test_same_report_skips_only_the_body_and_never_skips_a_source_check(self):
        header = "X-Dashboard-Snapshot"
        xml = b"<Report/>"
        with mock.patch.object(sd, "fetch_ssrs_xml", return_value=xml) as fetch:
            status, headers, body = self._req(sd.PROXY_PATH, headers={header: "new"})
            self.assertEqual((status, body), (200, xml))
            token = headers[header]
            status, checked, body = self._req(sd.PROXY_PATH, headers={header: token})
            self.assertEqual((status, body), (204, b""))
            self.assertNotIn("Content-Length", checked)
            self.assertEqual(checked[header], token)
            self.assertIn("X-Dashboard-Freshness", checked)
            fetch.return_value = b"<Report>changed</Report>"
            self.assertEqual(self._req(sd.PROXY_PATH, headers={header: token})[0], 200)
            fetch.side_effect = sd.SSRSError(503, "Unavailable")
            self.assertEqual(self._req(sd.PROXY_PATH, headers={header: token})[0], 503)
            self.assertEqual(fetch.call_count, 4)

    def test_proxy_success(self):
        with mock.patch.object(sd, "fetch_ssrs_xml", return_value=b"<Report/>"):
            status, headers, body = self._req(sd.PROXY_PATH)
        self.assertEqual(status, 200)
        self.assertEqual(body, b"<Report/>")
        self.assertIn("application/xml", headers["Content-Type"])

    def test_proxy_says_how_fresh_its_source_is(self):
        # Roadmap A4: the fetch time comes from the cache that produced the
        # bytes, and each endpoint names its source's freshness class.
        data = b"<Report/>"
        with mock.patch.object(sd._cache, "_data", data), \
             mock.patch.object(sd._cache, "_fetched_at", 1796659200.0), \
             mock.patch.object(sd, "fetch_ssrs_xml", return_value=data):
            status, headers, _ = self._req(sd.PROXY_PATH)
        self.assertEqual(status, 200)
        self.assertEqual(headers["X-Dashboard-Freshness"], "live")
        self.assertEqual(headers["X-Dashboard-Fetched-At"], "2026-12-07T16:00:00Z")
        # Foundation F3: the answer format version, and no invented watermark.
        self.assertEqual(headers["X-Dashboard-Schema"], "1")
        self.assertNotIn("X-Dashboard-Source-As-Of", headers)
        # Bytes the cache did not produce get no invented fetch time.
        with mock.patch.object(sd, "fetch_land_use_xml", return_value=b"<Report/>"):
            _, headers, _ = self._req(sd.LAND_USE_PROXY_PATH)
        self.assertEqual(headers["X-Dashboard-Freshness"], "unknown")
        self.assertNotIn("X-Dashboard-Fetched-At", headers)

    def test_proxy_says_how_long_its_fetch_took(self):
        # Roadmap D2: a duration header from the cache's own fetch, only.
        data = b"<Report/>"
        with mock.patch.object(sd._cache, "_data", data), \
             mock.patch.object(sd._cache, "_fetch_ms", 4321), \
             mock.patch.object(sd, "fetch_ssrs_xml", return_value=data):
            _, headers, _ = self._req(sd.PROXY_PATH)
        self.assertEqual(headers["X-Dashboard-Fetch-Ms"], "4321")
        with mock.patch.object(sd, "fetch_land_use_xml", return_value=b"<Report/>"):
            _, headers, _ = self._req(sd.LAND_USE_PROXY_PATH)
        self.assertNotIn("X-Dashboard-Fetch-Ms", headers)

    def test_a_fresh_fetch_records_its_duration(self):
        cache = sd._SSRSCache(0, 0, 5, func=lambda: b"<Report/>")
        data, cached = cache.get()
        self.assertFalse(cached)
        self.assertIsInstance(cache.fetch_ms_for(data), int)
        self.assertIsNone(cache.fetch_ms_for(b"other"))

    def test_every_report_endpoint_has_a_freshness_class(self):
        self.assertEqual(set(sd.REPORT_PROVENANCE), set(sd.REPORT_ENDPOINTS))
        for cache_name, freshness in sd.REPORT_PROVENANCE.values():
            self.assertIsInstance(getattr(sd, cache_name), sd._SSRSCache)
            self.assertIn(freshness, ("live", "daily copy", "unknown"))

    def test_proxy_error_returns_plain_text_with_code(self):
        with mock.patch.object(sd, "fetch_ssrs_xml",
                               side_effect=sd.SSRSError(403, "no access")):
            status, headers, body = self._req(sd.PROXY_PATH)
        self.assertEqual(status, 403)
        self.assertEqual(body, b"no access")
        self.assertIn("text/plain", headers["Content-Type"])

    def test_historic_proxy_success_and_failure_are_independent(self):
        # The Historic report has its own endpoint, and its failure must not
        # touch the main report's (the dashboard keeps working without it).
        with mock.patch.object(sd, "fetch_historic_xml", return_value=b"<Report h/>"), \
             mock.patch.object(sd, "fetch_ssrs_xml", return_value=b"<Report m/>"):
            self.assertEqual(self._req(sd.HISTORIC_PROXY_PATH)[2], b"<Report h/>")
            self.assertEqual(self._req(sd.PROXY_PATH)[2], b"<Report m/>")
        with mock.patch.object(sd, "fetch_historic_xml",
                               side_effect=sd.SSRSError(404, "moved")), \
             mock.patch.object(sd, "fetch_ssrs_xml", return_value=b"<Report m/>"):
            status, _h, body = self._req(sd.HISTORIC_PROXY_PATH)
            self.assertEqual((status, body), (404, b"moved"))
            self.assertEqual(self._req(sd.PROXY_PATH)[0], 200)

    def test_every_report_endpoint_has_a_fetch_function_and_is_answered(self):
        self.assertEqual(set(sd.REPORT_ENDPOINTS),
                         {sd.PROXY_PATH, sd.HISTORIC_PROXY_PATH, sd.LAND_USE_PROXY_PATH})
        for path, name in sd.REPORT_ENDPOINTS.items():
            self.assertTrue(callable(getattr(sd, name, None)), name)
            with mock.patch.object(sd, name, return_value=b"<Report x/>"):
                self.assertEqual(self._req(path)[2], b"<Report x/>", path)
            self.assertEqual(self._req(path, "HEAD")[0], 200, path)

    def test_land_use_endpoint_fails_on_its_own(self):
        # Until the Land Use report is published it answers 404; the other two
        # reports must not notice.
        with mock.patch.object(sd, "fetch_land_use_xml",
                               side_effect=sd.SSRSError(404, "not published")), \
             mock.patch.object(sd, "fetch_historic_xml", return_value=b"<Report h/>"), \
             mock.patch.object(sd, "fetch_ssrs_xml", return_value=b"<Report m/>"):
            status, _h, body = self._req(sd.LAND_USE_PROXY_PATH)
            self.assertEqual((status, body), (404, b"not published"))
            self.assertEqual(self._req(sd.PROXY_PATH)[2], b"<Report m/>")
            self.assertEqual(self._req(sd.HISTORIC_PROXY_PATH)[2], b"<Report h/>")

    def test_land_use_fetch_asks_powershell_for_its_own_url(self):
        captured = {}
        def fake_run(cmd, **kw):
            captured["env"] = kw["env"]
            return _completed("OK:" + base64.b64encode(b"<Report/>").decode("ascii"))
        fresh = sd._SSRSCache(0, 0, 5, url=sd.LAND_USE_URL)
        with mock.patch.object(sd, "_land_use_cache", fresh), \
             mock.patch.object(sd.subprocess, "run", side_effect=fake_run):
            sd.fetch_land_use_xml()
        self.assertEqual(captured["env"]["SSRS_URL"], sd.LAND_USE_URL)

    def test_historic_endpoint_refuses_foreign_hosts(self):
        with mock.patch.object(sd, "fetch_historic_xml", return_value=b"<Report/>") as fetch:
            status, _h, _b = self._req(sd.HISTORIC_PROXY_PATH, host="evil.example")
            self.assertEqual(status, 403)
            fetch.assert_not_called()
        self.assertEqual(self._req(sd.HISTORIC_PROXY_PATH, "HEAD")[0], 200)

    def test_historic_fetch_asks_powershell_for_its_own_url(self):
        captured = {}
        def fake_run(cmd, **kw):
            captured["env"] = kw["env"]
            return _completed("OK:" + base64.b64encode(b"<Report/>").decode("ascii"))
        fresh = sd._SSRSCache(0, 0, 5, url=sd.HISTORIC_URL)          # no caching
        with mock.patch.object(sd, "_historic_cache", fresh), \
             mock.patch.object(sd.subprocess, "run", side_effect=fake_run):
            sd.fetch_historic_xml()
        self.assertEqual(captured["env"]["SSRS_URL"], sd.HISTORIC_URL)

    def test_error_text_names_the_report_that_failed(self):
        with mock.patch.object(sd.subprocess, "run",
                               return_value=_completed("ERR:404:Not Found")):
            with self.assertRaises(sd.SSRSError) as cm:
                sd._run_powershell_fetch(sd.HISTORIC_URL)
        self.assertIn(sd.HISTORIC_URL, cm.exception.message)
        self.assertNotIn(sd.SSRS_URL, cm.exception.message)

    def test_proxy_unexpected_exception_is_500(self):
        with mock.patch.object(sd, "fetch_ssrs_xml", side_effect=RuntimeError("x")):
            self.assertEqual(self._req(sd.PROXY_PATH)[0], 500)

    def test_foreign_host_header_is_refused(self):
        # DNS rebinding: a web page can make its own hostname resolve to
        # 127.0.0.1 and then read /ssrs.xml "same-origin". Such a request
        # carries the attacker's name in Host. See LOCAL_HOSTNAMES.
        with mock.patch.object(sd, "fetch_ssrs_xml", return_value=b"<Report/>") as fetch:
            for host in ("evil.example", "evil.example:%d" % self.port,
                         "127.0.0.1.evil.example", "10.1.2.3:8765"):
                for path in (sd.PROXY_PATH, "/", "/health", "/version"):
                    status, _headers, body = self._req(path, host=host)
                    self.assertEqual(status, 403, (host, path))
                    self.assertNotIn(b"<Report/>", body)
            self.assertEqual(self._req("/health", "HEAD", host="evil.example")[0], 403)
            fetch.assert_not_called()          # never reached SSRS

    def test_loopback_host_names_are_accepted(self):
        for host in ("localhost", "localhost:%d" % self.port, "LOCALHOST",
                     "127.0.0.1:%d" % self.port, "[::1]:%d" % self.port):
            self.assertEqual(self._req("/health", host=host)[0], 200, host)

    def test_dashboard_reread_from_disk_each_request(self):
        with open(sd.DASHBOARD_FILENAME, "wb") as fh:
            fh.write(b"<!DOCTYPE html><title>v2</title>")
        try:
            self.assertIn(b"v2", self._req("/")[2])
        finally:
            with open(sd.DASHBOARD_FILENAME, "wb") as fh:
                fh.write(b"<!DOCTYPE html><title>test dashboard</title>")

    def test_manual_served_from_this_folder_or_explained(self):
        # 6.87: the release's built manual, behind the page's Manual button.
        self.assertFalse(os.path.exists(sd.MANUAL_FILENAME))
        status, _headers, body = self._req(sd.MANUAL_PATH)
        self.assertEqual(status, 404)
        self.assertIn(b"python tools/build_manual.py", body)
        self.assertEqual(self._req(sd.MANUAL_PATH, "HEAD")[0], 404)
        with open(sd.MANUAL_FILENAME, "wb") as fh:
            fh.write(b"<!doctype html><title>Synthetic manual</title>")
        try:
            status, headers, body = self._req(sd.MANUAL_PATH)
            self.assertEqual(status, 200)
            self.assertIn(b"Synthetic manual", body)
            self.assertEqual(self._req(sd.MANUAL_PATH, "HEAD")[0], 200)
        finally:
            os.remove(sd.MANUAL_FILENAME)
        self.assertEqual(self._req(sd.MANUAL_PATH, host="evil.example")[0], 403)


class ConcurrencyCapTests(unittest.TestCase):

    def test_over_capacity_gets_immediate_503(self):
        with mock.patch.object(sd, "MAX_CONCURRENT_REQUESTS", 0):
            # BoundedSemaphore(0) can never be acquired -> every request refused.
            server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        port = server.server_address[1]
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            conn.request("GET", "/health")
            resp = conn.getresponse()
            self.assertEqual(resp.status, 503)
            body = resp.read()
            self.assertIn(b"busy", body)
            # The hard-coded-length bug class: header must match the body.
            self.assertEqual(int(resp.getheader("Content-Length")), len(body))
            conn.close()
        finally:
            server.shutdown()
            server.server_close()


class LogNoiseReviewTests(unittest.TestCase):
    def test_ping_queries_are_quiet_but_real_requests_are_logged(self):
        handler = object.__new__(sd.DashboardHandler)
        handler.address_string = lambda: "synthetic-loopback"
        with mock.patch.object(sd.log, "info") as info:
            handler.log_message("%s", "GET /ping HTTP/1.1")
            handler.log_message("%s", "GET /ping?x=1 HTTP/1.1")
            info.assert_not_called()
            handler.log_message("%s", "GET /version HTTP/1.1")
            info.assert_called_once()


if __name__ == "__main__":
    unittest.main()


class BannerTests(unittest.TestCase):
    def test_no_browser_banner_promises_no_tab(self):
        # The developer preview runs with --no-browser; its banner said a tab
        # would open (6.19).
        import contextlib, io
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            sd._print_banner(False)
        self.assertNotIn("should open automatically", out.getvalue())
        self.assertIn("Open the address above", out.getvalue())
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            sd._print_banner()
        self.assertIn("should open automatically", out.getvalue())


class AccelaOpenTests(unittest.TestCase):
    """6.35: the desktop window hands Accela record links to the default
    browser through POST /open-accela. Only a checked classic record link
    may ever be opened, and only from the dashboard page itself."""

    GOOD = ("https://madison-prod-av.accela.com/portlets/cap/capsummary/CapTabSummary.do"
            "?mode=list&module=Enforcement&serviceProviderCode=MADISON"
            "&ID1=99XX1&ID2=00000&ID3=00101&clearForm=clearForm")

    @classmethod
    def setUpClass(cls):
        cls.server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def _post(self, body, headers=None, path="/open-accela"):
        hdrs = {"Content-Type": "application/json", "X-Permit-Dashboard": "open"}
        hdrs.update(headers or {})
        hdrs = {k: v for k, v in hdrs.items() if v is not None}
        data = body if isinstance(body, bytes) else sd.json.dumps(body).encode("utf-8")
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request("POST", path, body=data, headers=hdrs)
            resp = conn.getresponse()
            return resp.status, resp.read()
        finally:
            conn.close()

    def test_record_link_is_accepted_and_rebuilt(self):
        self.assertEqual(sd.accela_record_url(self.GOOD), self.GOOD)

    def test_anything_else_is_refused(self):
        bad = [
            None, 5, "", "javascript:alert(1)", "file:///C:/Windows/system32/calc.exe",
            self.GOOD.replace("https://", "http://"),
            self.GOOD.replace("madison-prod-av.accela.com", "evil.example"),
            self.GOOD.replace("madison-prod-av.accela.com", "madison-prod-av.accela.com.evil.example"),
            self.GOOD.replace("madison-prod-av.accela.com", "user@madison-prod-av.accela.com"),
            self.GOOD.replace("madison-prod-av.accela.com", "madison-prod-av.accela.com:8443"),
            self.GOOD.replace("/portlets/cap/capsummary/CapTabSummary.do", "/portlets/other.do"),
            self.GOOD + "#x",
            self.GOOD + "&ID1=other",                      # repeated parameter
            self.GOOD + "&next=https://evil.example",      # unknown parameter
            self.GOOD.replace("&ID3=00101", ""),           # missing ID part
            self.GOOD.replace("ID3=00101", "ID3=00101%22%3E"),
            self.GOOD.replace("ID3=00101", "ID3=" + "9" * 41),
            "https://madison-prod-av.accela.com" + "/" * 1000,
        ]
        for raw in bad:
            self.assertIsNone(sd.accela_record_url(raw), repr(raw))

    def test_post_opens_the_checked_link_in_the_default_browser(self):
        with mock.patch.object(sd, "open_in_default_browser", return_value=True) as opened:
            status, body = self._post({"url": self.GOOD},
                                      {"Origin": "http://localhost:%d" % self.port})
        self.assertEqual((status, body), (200, b"ok"))
        opened.assert_called_once_with(self.GOOD)

    def test_post_is_refused_without_the_header_or_from_another_site(self):
        cases = [({"X-Permit-Dashboard": None}, 403),
                 ({"X-Permit-Dashboard": "yes"}, 403),
                 ({"Origin": "https://evil.example"}, 403),
                 ({"Host": "evil.example"}, 403)]
        for headers, code in cases:
            with mock.patch.object(sd, "open_in_default_browser") as opened:
                status, _ = self._post({"url": self.GOOD}, headers)
            self.assertEqual(status, code, headers)
            opened.assert_not_called()

    def test_post_refuses_other_links_bodies_and_paths(self):
        for body in ({"url": "https://evil.example/"}, {"url": None}, [1], b"not json", b"\xff"):
            with mock.patch.object(sd, "open_in_default_browser") as opened:
                status, _ = self._post(body)
            self.assertEqual(status, 400, body)
            opened.assert_not_called()
        with mock.patch.object(sd, "open_in_default_browser") as opened:
            self.assertEqual(self._post({"url": self.GOOD}, path="/ssrs.xml")[0], 404)
            self.assertEqual(self._post(b"x" * 2001)[0], 400)
        opened.assert_not_called()

    def test_browser_failure_is_reported_so_the_page_falls_back(self):
        for effect in (False, OSError("no browser")):
            kwargs = {"side_effect": effect} if isinstance(effect, Exception) else {"return_value": effect}
            with mock.patch.object(sd, "open_in_default_browser", **kwargs):
                self.assertEqual(self._post({"url": self.GOOD})[0], 502)

    def test_email_requires_same_origin_and_validated_text_and_never_launches_downloads(self):
        headers = {"Origin": "http://127.0.0.1:%d" % self.port, "X-Permit-Dashboard": "draft-download"}
        payload = dict(to=["a@example.org"], cc=[], bcc=[], subject="Test", body="{coa}")
        with mock.patch.object(sd.email_drafts, "open_draft") as opened:
            for change in ({"Origin": None}, {"Origin": "http://localhost:9999"}, {"Origin": "null"},
                           {"Content-Type": "text/plain"}, {"X-Permit-Dashboard": None}):
                self.assertEqual(self._post(payload, dict(headers, **change), "/email-draft")[0], 403)
            for bad in (dict(payload, body="[ADDRESS]"), dict(payload, subject="\nBcc: x"), b"null", b"["):
                self.assertEqual(self._post(bad, headers, "/email-draft")[0], 400)
            code, data = self._post(payload, headers, "/email-draft")
            self.assertEqual(code, 200)
            self.assertIn(b"X-Unsent: 1", data)
            headers["X-Permit-Dashboard"] = "draft-open"
            with mock.patch.object(sd, "RUNNING_AS", "service"):
                self.assertEqual(self._post(payload, headers, "/email-draft")[0], 409)
            opened.assert_not_called()
            with mock.patch.object(sd, "RUNNING_AS", "desktop app"), mock.patch.object(sd.os, "name", "nt"):
                self.assertEqual(self._post(payload, headers, "/email-draft"), (200, b"ok"))
                opened.assert_called_once_with(mock.ANY)
                opened.side_effect = OSError("private error")
                status, response = self._post(payload, headers, "/email-draft")
                self.assertEqual(status, 503)
                self.assertNotIn(b"private error", response)
