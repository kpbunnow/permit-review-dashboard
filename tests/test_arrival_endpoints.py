"""6.65: the Inspections endpoints, the model setting and the placeholder
route source. Synthetic routes and the synthetic fixture pack only."""

import no_city; no_city.on()  # no test may reach a city server
import datetime
import hashlib
import http.client
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import arrival_model  # noqa: E402
import arrival_service as svc  # noqa: E402
import launch_app as la  # noqa: E402
import make_arrival_envelope_fixture as fx  # noqa: E402
import serve_dashboard as sd  # noqa: E402

FIXTURES = os.path.join(ROOT, "tests", "fixtures", "arrival")
NOON = datetime.datetime(2026, 12, 14, 18, 0, tzinfo=datetime.timezone.utc)   # noon in Madison
ROUTES = json.dumps({"rows": fx.route_rows()}).encode("utf-8")


def publish_fixture_pack(folder):
    with open(os.path.join(FIXTURES, "pack_main.json"), "rb") as f:
        data = f.read()
    name = "arrival_model_v10_20261212_%s.json" % hashlib.sha256(data).hexdigest()[:12]
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, name), "wb") as f:
        f.write(data)
    with open(os.path.join(folder, name + ".sha256"), "w", newline="\n") as f:
        f.write("%s  %s\n" % (hashlib.sha256(data).hexdigest(), name))
    with open(os.path.join(folder, "current.txt"), "w") as f:
        f.write(name + "\n")


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)

    def runtime(self, routes=None, pack=True, now=NOON, times=True):
        source = svc.FixtureRouteSource(routes or ROUTES) if routes is not False else svc.UnverifiedRouteSource()
        packs = None
        if pack:
            share = os.path.join(self.tmp, "share")
            publish_fixture_pack(share)
            packs = arrival_model.PackSource(share, os.path.join(self.tmp, "local"))
        return svc.ArrivalRuntime(packs, source, clock=lambda: now, times=times)

    def test_times_off_is_route_order_only_even_with_a_ready_model(self):
        # 6.70 (plan IA1 step 4): publishing a model never turns times on.
        rt = self.runtime(times=False)
        env = json.loads(rt.predictions()[1])
        self.assertEqual(env["model"]["state"], "not_enabled")
        self.assertEqual(env["counts"]["projected_stops"], 0)
        self.assertTrue(all(s.get("prediction") is None for s in env["stops"]))
        self.assertTrue(all(r["state"] != "projected" for r in env["routes"]))
        # The model is still checked, so the status says it would be usable.
        status = json.loads(rt.status()[1])
        self.assertEqual((status["available"], status["times"]), (True, "off"))
        self.assertEqual(json.loads(self.runtime().status()[1])["times"], "on")

    def test_a_projected_day_counts_how_each_leg_measured_distance(self):
        rt = self.runtime()
        rows, meta = rt.route_source.fetch("2026-12-14")
        with mock.patch.object(rt.route_source, "fetch", return_value=(rows, meta)):
            env = json.loads(rt.predictions()[1])
            legs = rt.last_read_summary()["legs"]
            self.assertEqual(rt.predictions()[1], rt.predictions()[1])          # cached answer
            self.assertEqual(rt.last_read_summary()["legs"], legs)              # counts kept with it
        expected = dict((m, 0) for m in svc.LEG_METHODS)
        for stop in env["stops"]:
            if stop["prediction"] and stop["prediction"]["distance_method"]:
                expected[stop["prediction"]["distance_method"]] += 1
        self.assertEqual(legs, expected)
        self.assertGreater(sum(legs.values()), 0)
        self.assertIsNone(self.runtime(times=False).last_read_summary())
        off = self.runtime(times=False)
        off.predictions()
        self.assertIsNone(off.last_read_summary()["legs"])                       # nothing projected

    def test_placeholder_source_shows_nothing(self):
        rt = self.runtime(routes=False)
        code, body = rt.status()
        status = json.loads(body)
        self.assertEqual((code, status["route_source"], status["today"]), (200, "not_verified", "2026-12-14"))
        code, body = rt.predictions()
        env = json.loads(body)
        self.assertEqual(code, 200)
        self.assertEqual(env["source"], {"state": "failed", "category": "not_verified"})
        self.assertEqual(env["stops"], [])

    def test_synthetic_routes_with_a_model(self):
        rt = self.runtime()
        rows, meta = rt.route_source.fetch("2026-12-14")
        # Pin provenance too: a new fetched_at legitimately changes the
        # response even when its content hash is unchanged.
        with mock.patch.object(rt.route_source, "fetch", return_value=(rows, meta)):
            code, body = rt.predictions()
            self.assertIs(rt.predictions()[1], body)
        env = json.loads(body)
        self.assertEqual(code, 200)
        self.assertEqual(env["date"], "2026-12-14")
        self.assertEqual(env["source"]["freshness"], "synthetic")
        self.assertEqual(env["model"]["state"], "ready")
        self.assertEqual(env["model"]["origin"], "share")
        self.assertEqual(env["counts"]["projected_stops"], 7)
        status = json.loads(rt.status()[1])
        self.assertTrue(status["available"])
        self.assertEqual(status["route_source"], "synthetic")

    def test_no_model_anywhere_is_route_order_only(self):
        env = json.loads(self.runtime(pack=False).predictions()[1])
        self.assertEqual(env["model"]["state"], "not_enabled")
        self.assertEqual(env["counts"]["stops"], 11)
        status = json.loads(self.runtime(pack=False).status()[1])
        self.assertEqual((status["available"], status["category"]), (False, "not_configured"))

    def test_unchanged_routes_refresh_provenance_and_model_fallback(self):
        rt = self.runtime()
        rows, meta = rt.route_source.fetch("2026-12-14")
        with mock.patch.object(rt.route_source, "fetch", return_value=(rows, meta)):
            first = json.loads(rt.predictions()[1])
            meta["fetched_at"] = "2026-12-14T18:20:00Z"
            second = json.loads(rt.predictions()[1])
            self.assertEqual(first["source"]["snapshot_hash"], second["source"]["snapshot_hash"])
            self.assertEqual(second["source"]["fetched_at"], meta["fetched_at"])
            state = dict(rt.pack_source.current(), origin="last_good", category="unreachable")
            with mock.patch.object(rt.pack_source, "current", return_value=state):
                fallback = json.loads(rt.predictions()[1])
            self.assertEqual(fallback["model"]["origin"], "last_good")
            self.assertEqual(fallback["model"]["category"], "unreachable")
            self.assertEqual(fallback["model"]["identity"], first["model"]["identity"])
            self.assertEqual(json.loads(rt.predictions()[1])["model"]["origin"], "share")

    def test_dates(self):
        staff = self.runtime(routes=False)
        self.assertEqual(staff.predictions("2026-12-13")[0], 400)       # today only
        self.assertEqual(staff.predictions("2026-12-14")[0], 200)
        self.assertEqual(staff.predictions("12/14/2026")[0], 400)
        dev = self.runtime()
        self.assertEqual(json.loads(dev.predictions("2026-12-01")[1])["date"], "2026-12-01")
        lost = self.runtime(now=datetime.datetime(2006, 1, 1, tzinfo=datetime.timezone.utc))
        self.assertEqual(lost.predictions()[0], 503)

    def test_invalid_synthetic_rows_fail_the_answer_not_the_server(self):
        bad = json.dumps({"rows": [{"Agency": "MADISON"}]}).encode("utf-8")
        env = json.loads(self.runtime(routes=bad).predictions()[1])
        self.assertEqual(env["source"], {"state": "failed", "category": "identity"})
        with self.assertRaises(svc.RouteError):
            svc.FixtureRouteSource(b"not json")


class SettingTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(setattr, sd, "ARRIVALS", sd.ARRIVALS)
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)

    def test_default_folder_is_inside_the_update_folder(self):
        with mock.patch.dict(os.environ, {sd.ARRIVAL_MODEL_ENV: "", sd.ARRIVAL_FIXTURE_ENV: ""}):
            rt = sd.set_arrival_sources("", os.path.join(self.tmp, "updates"), os.path.join(self.tmp, "local"))
            self.assertEqual(rt.pack_source._share, os.path.join(self.tmp, "updates", "arrival_model"))
            self.assertEqual(rt.route_source.state, "not_verified")
            rt = sd.set_arrival_sources(os.path.join(self.tmp, "models"), os.path.join(self.tmp, "updates"), None)
            self.assertEqual(rt.pack_source._share, os.path.join(self.tmp, "models"))
            self.assertIsNone(sd.set_arrival_sources("", "", None).pack_source)
            # 6.78: the live source reads completed inspections too, and the
            # history is kept only where launch_app names a folder.
            rt = sd.set_arrival_sources(routes="live", history_folder=os.path.join(self.tmp, "history"))
            self.assertIs(rt.route_source.fetch_actuals, sd._live_actual_rows)
            self.assertEqual(rt.history.folder, os.path.join(self.tmp, "history"))
            self.assertIsNone(sd.set_arrival_sources(routes="live").history)

    def test_the_fixture_is_developer_only_and_checked(self):
        path = os.path.join(self.tmp, "routes.json")
        with open(path, "wb") as f:
            f.write(ROUTES)
        with mock.patch.dict(os.environ, {sd.ARRIVAL_FIXTURE_ENV: path}):
            self.assertEqual(sd.set_arrival_sources().route_source.state, "synthetic")
        with open(path, "wb") as f:
            f.write(b"{")
        with mock.patch.dict(os.environ, {sd.ARRIVAL_FIXTURE_ENV: path}):
            with self.assertLogs("permit_dashboard", "WARNING"):
                self.assertEqual(sd.set_arrival_sources().route_source.state, "not_verified")

    def test_times_are_off_unless_switched_on(self):
        with mock.patch.dict(os.environ, {sd.ARRIVAL_TIMES_ENV: "", sd.ARRIVAL_FIXTURE_ENV: ""}):
            self.assertFalse(sd.set_arrival_sources().times)
            self.assertFalse(sd.set_arrival_sources(times="off").times)
            self.assertTrue(sd.set_arrival_sources(times=" ON ").times)
            with self.assertLogs("permit_dashboard", "WARNING"):
                self.assertFalse(sd.set_arrival_sources(times="yes").times)
        with mock.patch.dict(os.environ, {sd.ARRIVAL_TIMES_ENV: "on"}):
            self.assertTrue(sd.set_arrival_sources(times="off").times)
        with tempfile.TemporaryDirectory() as root:
            settings = la.read_settings(root, ROOT)
            self.assertEqual(settings["arrival_times"], "on")       # ships on (6.70)
            with mock.patch.dict(os.environ, {sd.ARRIVAL_TIMES_ENV: "", sd.ARRIVAL_MODEL_ENV: ""}):
                la.apply_data_sources(dict(settings, update_source=""), root)
            self.assertTrue(sd.ARRIVALS.times)
            with open(os.path.join(root, la.SETTINGS_NAME), "w", encoding="utf-8") as fh:
                fh.write("[launcher]\narrival_times = off\n")
            self.assertEqual(la.read_settings(root, ROOT)["arrival_times"], "off")

    def test_settings_reach_the_server(self):
        with tempfile.TemporaryDirectory() as root:
            settings = la.read_settings(root, ROOT)
            self.assertEqual(settings["arrival_model_source"], "")       # ships blank
        with mock.patch.dict(os.environ, {sd.ARRIVAL_MODEL_ENV: ""}):
            la.apply_data_sources({"arrival_model_source": os.path.join(self.tmp, "m"), "update_source": ""},
                                  self.tmp)
        self.assertEqual(sd.ARRIVALS.pack_source._share, os.path.join(self.tmp, "m"))
        self.assertEqual(sd.ARRIVALS.pack_source._last_good, os.path.join(self.tmp, "arrival_model"))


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
        self.addCleanup(setattr, sd, "ARRIVALS", sd.ARRIVALS)
        sd.ARRIVALS = svc.ArrivalRuntime(None, svc.FixtureRouteSource(ROUTES), clock=lambda: NOON)

    def get(self, path, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request("GET", path, headers=headers or {})
            resp = conn.getresponse()
            return resp.status, resp.getheader("Content-Type"), resp.getheader("Cache-Control"), resp.read()
        finally:
            conn.close()

    def test_status_and_predictions(self):
        code, kind, cache, body = self.get("/arrival_status.json")
        self.assertEqual((code, kind), (200, "application/json"))
        self.assertIn("no-store", cache)
        self.assertEqual(json.loads(body)["route_source"], "synthetic")
        code, _, _, body = self.get("/arrival_predictions.json?date=2026-12-14")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["counts"]["stops"], 11)
        self.assertEqual(self.get("/arrival_predictions.json")[0], 200)

    def test_accuracy_answer(self):
        # 6.78: no history folder (the server alone) keeps nothing.
        code, kind, cache, body = self.get("/arrival_accuracy.json")
        self.assertEqual((code, kind), (200, "application/json"))
        self.assertIn("no-store", cache)
        self.assertEqual(json.loads(body)["state"], "not_kept")
        self.assertNotEqual(self.get("/arrival_accuracy.json", {"Host": "evil.example.com"})[0], 200)

    def test_review_answer(self):
        # 6.79: an earlier day; the fixture source reads synthetic actuals.
        code, kind, _, body = self.get("/arrival_review.json?date=2026-12-11")
        self.assertEqual((code, kind), (200, "application/json"))
        self.assertEqual(json.loads(body)["format"], "DashboardArrivalReview")
        self.assertEqual(self.get("/arrival_review.json?date=2026-12-11&x=1")[0], 400)
        self.assertEqual(self.get("/arrival_review.json?sql=select")[0], 400)
        self.assertNotEqual(self.get("/arrival_review.json", {"Host": "evil.example.com"})[0], 200)

    def test_only_a_date_may_be_asked_for(self):
        for query in ("?sql=select", "?date=2026-12-14&date=2026-12-15", "?date=2026-12-14&x=1", "?%zz"):
            self.assertEqual(self.get("/arrival_predictions.json" + query)[0], 400, query)

    def test_other_host_names_are_refused(self):
        self.assertNotEqual(self.get("/arrival_predictions.json", {"Host": "evil.example.com"})[0], 200)
        self.assertNotEqual(self.get("/arrival_status.json", {"Host": "evil.example.com"})[0], 200)

    def test_a_failure_inside_is_a_safe_500(self):
        class Broken(object):
            def status(self):
                raise RuntimeError("C:\\secret\\path")
        sd.ARRIVALS = Broken()
        with self.assertLogs("permit_dashboard", "WARNING"):
            code, _, _, body = self.get("/arrival_status.json")
        self.assertEqual(code, 500)
        self.assertNotIn(b"secret", body)


if __name__ == "__main__":
    unittest.main()


class DiagnosticsTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(setattr, sd, "ARRIVALS", sd.ARRIVALS)
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)

    def test_placeholder_without_a_model(self):
        sd.ARRIVALS = svc.ArrivalRuntime(None, svc.UnverifiedRouteSource(), clock=lambda: NOON)
        self.assertEqual(sd._arrival_diagnostics(), {
            "route_source": "not_verified", "route_read": None, "route_stops": None,
            "route_read_minutes_ago": None, "route_legs": None, "route_progress": None, "times": "on", "model_available": False, "model_origin": None,
            "model_category": "not_configured", "model_version": None, "model_short_hash": None,
            "calibrated_through": None, "model_stale": None})

    def test_a_ready_model_names_identity_but_no_folder(self):
        share = os.path.join(self.tmp, "PRIVATE-share")
        publish_fixture_pack(share)
        packs = arrival_model.PackSource(share, os.path.join(self.tmp, "PRIVATE-local"))
        sd.ARRIVALS = svc.ArrivalRuntime(packs, svc.FixtureRouteSource(ROUTES), clock=lambda: NOON)
        got = sd._arrival_diagnostics()
        self.assertEqual((got["route_source"], got["model_available"], got["model_origin"], got["model_version"]),
                         ("synthetic", True, "share", "v10"))
        self.assertRegex(got["model_short_hash"], r"^[0-9a-f]{12}$")
        self.assertNotIn("PRIVATE", json.dumps(got))
        self.assertNotIn("arrival_model_", json.dumps(got))       # no pack file name
        self.assertIsNone(got["route_progress"])                   # no read yet
        sd.ARRIVALS.predictions()
        self.assertEqual(sd._arrival_diagnostics()["route_progress"], "read")

    def test_odd_text_is_dropped_and_failure_is_safe(self):
        class Odd(object):
            def status(self):
                return 200, json.dumps({"route_source": "C:\\\\Users\\\\someone", "available": True,
                                        "model": {"model_version": "v 10 <b>"}, "stale": "yes",
                                        "times": "on; drop"}).encode()

            def last_read_summary(self):
                return {"outcome": "C:\\Users\\someone", "stops": True, "minutes_ago": "5",
                        "legs": {"geocode": "9", "street": 1.5, "none": None}, "progress": "read; x"}
        sd.ARRIVALS = Odd()
        got = sd._arrival_diagnostics()
        self.assertEqual((got["route_source"], got["model_version"], got["model_stale"]), (None, None, None))
        self.assertEqual((got["route_read"], got["route_stops"], got["route_read_minutes_ago"], got["times"]),
                         (None, None, None, None))
        self.assertEqual(got["route_legs"], dict((m, None) for m in svc.LEG_METHODS))
        self.assertIsNone(got["route_progress"])

        class Broken(object):
            def status(self):
                raise OSError("\\\\\\\\server\\\\share")
        sd.ARRIVALS = Broken()
        with self.assertLogs("permit_dashboard", "WARNING"):
            got = sd._arrival_diagnostics()
        self.assertEqual(got, {"route_source": None, "model_available": False, "model_category": "error"})

    def test_the_latest_route_read_and_the_times_switch_are_reported(self):
        clock = [NOON]
        sd.ARRIVALS = svc.ArrivalRuntime(None, svc.FixtureRouteSource(ROUTES), clock=lambda: clock[0], times=False)
        sd.ARRIVALS.predictions()
        clock[0] = NOON + datetime.timedelta(minutes=7, seconds=30)
        got = sd._arrival_diagnostics()
        self.assertEqual((got["route_read"], got["route_read_minutes_ago"], got["times"]), ("ok", 7, "off"))
        self.assertIsInstance(got["route_stops"], int)
        self.assertGreater(got["route_stops"], 0)

        class Down(object):
            state = "live"

            def fetch(self, date):
                raise svc.RouteError("unavailable", "\\\\server\\share")
        sd.ARRIVALS = svc.ArrivalRuntime(None, Down(), clock=lambda: NOON)
        sd.ARRIVALS.predictions()
        got = sd._arrival_diagnostics()
        self.assertEqual((got["route_source"], got["route_read"], got["route_stops"], got["route_read_minutes_ago"]),
                         ("live", "unavailable", None, 0))
        self.assertNotIn("server", json.dumps(got))

    def test_the_report_carries_it_without_changing_the_result(self):
        sd.ARRIVALS = svc.ArrivalRuntime(None, svc.UnverifiedRouteSource(), clock=lambda: NOON)
        report = sd.collect_diagnostics(skip_ssrs=True)
        self.assertEqual(report["arrivals"]["route_source"], "not_verified")
        self.assertEqual(report["result"], sd.collect_diagnostics(skip_ssrs=True)["result"])
        self.assertNotIn("arrivals", [c["check"] for c in report["checks"]])
