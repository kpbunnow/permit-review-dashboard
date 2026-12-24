"""6.78: live progress from entered results, and the accuracy history.

All synthetic: the page fixtures' day (tools/make_arrival_envelope_fixture.py)
with its synthetic street pack and synthetic completed rows.
"""

import no_city; no_city.on()  # no test may reach a city server
import datetime
import importlib.util
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import arrival_accuracy as acc  # noqa: E402
import arrival_engine  # noqa: E402
import arrival_model  # noqa: E402
import arrival_progress  # noqa: E402
import arrival_service as svc  # noqa: E402

_spec = importlib.util.spec_from_file_location("fixture_tool", os.path.join(ROOT, "tools", "make_arrival_envelope_fixture.py"))
fx = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fx)

DAY = fx.DAY


def read(name):
    with open(os.path.join(fx.FIXTURES, name), "rb") as f:
        return f.read()


def by_id(env):
    return dict((s["inspection_id"], s) for s in env["stops"])


class ProgressTests(unittest.TestCase):
    def test_called_off_elsewhere_does_not_hide_a_real_visit_in_the_same_minute(self):
        real = fx.actual_rows()
        expected = by_id(fx.street_envelope(real))["810004"]["prediction"]
        for status in ("Cancelled", "Rescheduled"):
            off = dict(real[1], InspectionId="819999", X="880000", Address="99 OTHER ST", Status=status)
            for rows in (real + [off], [off] + real):
                stops = by_id(fx.street_envelope(rows))
                self.assertEqual(stops["810003"]["actual"], {"minutes": 590, "time": "9:50 AM"})
                self.assertEqual(stops["810004"]["prediction"], expected)
        # A second actual visit at another site still makes this minute ambiguous.
        other = dict(off, Status="Failed")
        self.assertIsNone(by_id(fx.street_envelope(real + [other]))["810003"]["actual"])

    def test_finished_passed_and_updated_stops(self):
        env = fx.street_envelope(fx.actual_rows())
        stops = by_id(env)
        self.assertEqual(env["progress"], {"state": "applied", "results": 2, "updated": 2})
        self.assertEqual(stops["810001"]["actual"], {"minutes": 522, "time": "8:42 AM"})
        self.assertEqual([stops[str(810000 + n)]["progress"] for n in range(1, 6)],
                         ["done", "passed", "done", "updated", "updated"])
        self.assertIsNone(stops["810002"]["actual"])
        route = [r for r in env["routes"] if r["inspector_id"] == "BIZAA"][0]
        self.assertEqual(route["progress"], {"through": "9:50 AM", "through_min": 590, "completed": 2, "updated": 2})
        # Projected from the 9:50 result, not from the morning: later than it,
        # and in route order.
        p4, p5 = stops["810004"]["prediction"], stops["810005"]["prediction"]
        self.assertEqual((p4["basis"], p5["basis"]), ("progress", "progress"))
        self.assertEqual(p4["pred_min"], 590)  # the next inspection is at the anchor's same site
        self.assertGreater(p5["pred_min"], p4["pred_min"])
        self.assertLessEqual(p4["earliest_min"], p4["pred_min"])
        self.assertGreaterEqual(p4["latest_min"], p4["pred_min"])
        # A passed stop keeps its morning projection.
        morning = by_id(fx.street_envelope())
        self.assertEqual(stops["810002"]["prediction"], morning["810002"]["prediction"])
        self.assertNotIn("basis", morning["810004"]["prediction"])

    def test_no_results_keeps_the_morning_projection(self):
        morning = fx.street_envelope()
        env = fx.street_envelope([])
        self.assertEqual(env["progress"], {"state": "applied", "results": 0, "updated": 0})
        for a, b in zip(morning["stops"], env["stops"]):
            self.assertEqual(a["prediction"], b["prediction"])
            self.assertIsNone(b["actual"])
        self.assertTrue(all(r["progress"] is None for r in env["routes"]))

    def test_late_entries_never_move_times_by_the_clock(self):
        a = fx.street_envelope(fx.actual_rows())
        b = fx.street_envelope(fx.actual_rows())
        self.assertEqual(a, b)

    def test_unusable_results_are_ignored(self):
        rows = fx.actual_rows()
        rows[1]["CompletedClock"], rows[1]["CompletedAmPm"] = "9:50", ""       # no AM/PM: unreadable
        env = fx.street_envelope(rows)
        self.assertEqual(env["progress"]["results"], 1)
        self.assertIsNone(by_id(env)["810003"]["actual"])
        rows = fx.actual_rows()
        rows[1]["Status"] = "Cancelled"
        self.assertEqual(fx.street_envelope(rows)["progress"]["results"], 1)

    def test_reference_engine_does_not_project_from_results(self):
        data, sidecar = (read(n) for n in ("pack_main.json", "pack_main.json.sha256"))
        pack = arrival_model.parse_pack_bytes(data, sidecar, "pack_main.json")
        state = {"pack": pack, "data": data, "identity": arrival_model.identity(pack, data), "origin": "share", "category": None}
        env = svc.build_envelope(DAY, fx.street_rows(), fx.SOURCE, state, arrival_engine.Model(pack), fx.STAMP,
                                 actual_rows=fx.actual_rows())
        self.assertEqual(env["progress"]["state"], "not_supported")
        self.assertEqual(by_id(env)["810001"]["actual"]["time"], "8:42 AM")
        self.assertFalse(any((s["prediction"] or {}).get("basis") for s in env["stops"]))

    def test_unreadable_results_and_failures_keep_the_plan(self):
        morning = fx.street_envelope()
        state, model = self._street()
        env = svc.build_envelope(DAY, fx.street_rows(), fx.SOURCE, state, model, fx.STAMP, actuals_failed=True)
        self.assertEqual(env["progress"]["state"], "unavailable")
        self.assertEqual([s["prediction"] for s in env["stops"]], [s["prediction"] for s in morning["stops"]])

        class Broken(object):
            def __getattr__(self, name):
                return getattr(model, name)

            def predict_route_from(self, *_args):
                raise RuntimeError("synthetic failure")
        env = svc.build_envelope(DAY, fx.street_rows(), fx.SOURCE, state, Broken(), fx.STAMP,
                                 actual_rows=fx.actual_rows())
        self.assertEqual(env["progress"]["state"], "unavailable")
        self.assertEqual([s["prediction"] for s in env["stops"]], [s["prediction"] for s in morning["stops"]])
        self.assertTrue(all(s["actual"] is None and s["progress"] is None for s in env["stops"]))

    def test_entered_without_reliable_clock_is_never_a_future_visit(self):
        actuals = fx.actual_rows()
        actuals[1]["CompletedAmPm"] = ""
        env = fx.street_envelope(actuals)
        stop = by_id(env)["810003"]
        self.assertEqual(stop["progress"], "done")
        self.assertIsNone(stop["actual"])
        self.assertEqual(stop["prediction"], by_id(fx.street_envelope())["810003"]["prediction"])
        self.assertNotIn(stop["key"], acc.record(None, env, 530)["stops"])
        self.assertEqual(env["routes"][0]["progress"]["through_min"], 522)

    def test_result_on_route_alone_is_not_a_forecast(self):
        env = fx.street_envelope([])
        stop = by_id(env)["810001"]
        self.assertNotIn(stop["key"], acc.record(None, env, 500)["stops"])

    def test_missing_results_are_reported_with_times_off(self):
        env = svc.build_envelope(DAY, fx.street_rows(), fx.SOURCE, actuals_failed=True)
        self.assertEqual(env["progress"]["state"], "unavailable")
        self.assertEqual(len(env["stops"]), len(fx.street_rows()))

    def test_route_only_reads_nothing(self):
        env = svc.build_envelope(DAY, fx.street_rows(), fx.SOURCE, actual_rows=fx.actual_rows())
        self.assertEqual(env["progress"]["state"], "not_read")
        self.assertTrue(all(s["actual"] is None for s in env["stops"]))

    def test_progress_module_is_pure(self):
        import ast
        with open(os.path.join(ROOT, "arrival_progress.py"), encoding="utf-8") as f:
            tree = ast.parse(f.read())
        imports = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports.update(a.name for a in node.names)
            elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                self.assertNotIn(node.func.id, ("open", "print"))
        self.assertEqual(imports, {"arrival_actuals", "arrival_engine"})
        self.assertEqual(arrival_progress.STOP_STATES, ("planned", "done", "passed", "updated"))

    def _street(self):
        env_state = {}
        original = svc.build_envelope

        def capture(date, rows, source, pack_state=None, model=None, *args, **kw):
            env_state.update(state=pack_state, model=model)
            return original(date, rows, source, pack_state, model, *args, **kw)
        svc.build_envelope = capture
        try:
            fx.street_envelope()
        finally:
            svc.build_envelope = original
        return env_state["state"], env_state["model"]


class Clock(object):
    def __init__(self, at):
        self.at = at

    def __call__(self):
        return self.at


def fixture_source(actuals):
    return svc.FixtureRouteSource(json.dumps({"rows": fx.street_rows(), "actuals": actuals}).encode("utf-8"))


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        state, model = ProgressTests._street(self)
        self.pack_source = type("PS", (), {"current": lambda _self: state})()
        self.model = model
        # 2026-12-14 10:00 in Madison (CST, UTC-6).
        self.clock = Clock(datetime.datetime(2026, 12, 14, 16, 0, tzinfo=datetime.timezone.utc))

    def runtime(self, source, history=None):
        rt = svc.ArrivalRuntime(self.pack_source, source, clock=self.clock, history=history)
        rt._models[self.pack_source.current()["identity"]["sha256"]] = self.model
        return rt

    def test_progress_follows_new_results(self):
        source = fixture_source(fx.actual_rows()[:1])
        rt = self.runtime(source)
        first = json.loads(rt.predictions(DAY)[1])
        self.assertEqual(first["progress"]["results"], 1)
        source._actuals = fx.actual_rows()
        second = json.loads(rt.predictions(DAY)[1])
        self.assertEqual(second["progress"]["results"], 2)
        self.assertEqual(rt.last_read["progress"], "read")

    def test_failed_read_is_unavailable(self):
        rt = self.runtime(fixture_source("unavailable"))
        body = json.loads(rt.predictions(DAY)[1])
        self.assertEqual(body["progress"]["state"], "unavailable")
        self.assertTrue(any(s["prediction"] for s in body["stops"]))

    def test_times_off_shows_results_without_reprojecting(self):
        rt = self.runtime(fixture_source(fx.actual_rows()))
        rt.times = False
        body = json.loads(rt.predictions(DAY)[1])
        self.assertEqual(body["progress"]["state"], "not_read")
        self.assertTrue(by_id(body)["810001"]["entered"])

    def test_history_is_kept_and_scored(self):
        with tempfile.TemporaryDirectory() as folder:
            store = acc.SnapshotStore(os.path.join(folder, "arrival_history"))
            # The route read at 8 a.m. must also predate the first result.
            rows = [dict(r, ResultType="", Status="Scheduled") for r in fx.street_rows()]
            source = svc.FixtureRouteSource(json.dumps({"rows": rows, "actuals": []}).encode("utf-8"))
            rt = self.runtime(source, store)
            self.clock.at = datetime.datetime(2026, 12, 14, 14, 0, tzinfo=datetime.timezone.utc)     # 8:00 AM
            rt.predictions(DAY)
            source._actuals = fx.actual_rows()
            self.clock.at = datetime.datetime(2026, 12, 14, 16, 0, tzinfo=datetime.timezone.utc)     # 10:00 AM
            rt.predictions(DAY)
            saved = store.load(DAY)
            self.assertEqual(saved["stops"][by_key(fx.street_rows(), "810004")]["first"][3], 480)
            self.assertEqual(saved["stops"][by_key(fx.street_rows(), "810004")]["last"][4], "progress")
            text = json.dumps(saved)
            for private in ("SAMPLE", "SYN-", "Pat"):
                self.assertNotIn(private, text)                 # no address, permit or name kept
            code, body = rt.accuracy()
            report = json.loads(body)
            self.assertEqual((code, report["state"], report["days"][0]["state"]), (200, "kept", "so_far"))
            day = report["days"][0]
            # Stops 1 and 3 have results; both were projected at 8:00, before them.
            self.assertEqual((day["scored"], day["first"]["n"]), (2, 2))
            firsts = [saved["stops"][by_key(fx.street_rows(), i)]["first"][0] for i in ("810001", "810003")]
            self.assertEqual(day["first"]["mae"], round((abs(firsts[0] - 522) + abs(firsts[1] - 590)) / 2.0, 1))
            # A day two or more days old is final, and its score is stored.
            self.clock.at = datetime.datetime(2026, 12, 16, 16, 0, tzinfo=datetime.timezone.utc)
            self.assertEqual(json.loads(rt.accuracy()[1])["days"][0]["state"], "final")
            self.assertIsNotNone(store.load(DAY)["score"])
            source._actuals = "unavailable"                   # final days need no read
            self.assertEqual(json.loads(rt.accuracy()[1])["days"][0]["state"], "final")

    def test_no_history_says_so(self):
        body = json.loads(self.runtime(fixture_source([])).accuracy()[1])
        self.assertEqual((body["state"], body["days"]), ("not_kept", []))


def by_key(rows, inspection):
    return [svc.stop_key(r) for r in rows if r["InspectionId"] == inspection][0]


def entry(pred, at, basis="plan", band=10):
    return {"pred_min": pred, "earliest_min": pred - band, "latest_min": pred + band, "basis": basis}, at


class AccuracyTests(unittest.TestCase):
    def env(self, stops):
        return {"date": DAY, "model": {"identity": {"model_version": "m", "short_hash": "abc"}},
                "stops": [dict(s, inspector_id="BIZAA") for s in stops]}

    def actual(self, inspection, clock, am_pm="AM"):
        return {"Agency": "MADISON", "AccelaID1": "26SYN", "AccelaID2": "00000", "AccelaID3": "70001",
                "RecordID": "SYN-1", "InspectionId": inspection, "InspectorId": "BIZAA", "ScheduledDate": DAY,
                "CompletedDate": DAY, "CompletedClock": clock, "CompletedAmPm": am_pm, "Status": "Approved",
                "InspectionType": "Final", "Address": "1 SAMPLE CT", "RouteOrder": "1"}

    def key(self, inspection):
        return "MADISON|26SYN|00000|70001|" + inspection

    def test_first_kept_last_follows_until_result(self):
        p, _ = entry(540, 0)
        h = acc.record(None, self.env([{"key": self.key("1"), "prediction": p, "actual": None}]), 470)
        p2, _ = entry(560, 0, "progress")
        h = acc.record(h, self.env([{"key": self.key("1"), "prediction": p2, "actual": None}]), 500)
        self.assertEqual(h["stops"][self.key("1")]["first"], [540, 530, 550, 470, "plan"])
        self.assertEqual(h["stops"][self.key("1")]["last"], [560, 550, 570, 500, "progress"])
        p3, _ = entry(600, 0)
        h = acc.record(h, self.env([{"key": self.key("1"), "prediction": p3, "actual": {"minutes": 555}}]), 600)
        self.assertEqual(h["stops"][self.key("1")]["last"][0], 560)            # frozen once entered

    def test_same_minute_revisions_use_last_eligible_forecast(self):
        history = None
        for at, pred in [(480, 540), (480, 570), (570, 600)]:
            p, _ = entry(pred, at)
            history = acc.record(history, self.env([{"key": self.key("1"), "prediction": p}]), at)
        score = acc.score(history, [self.actual("1", "9:30")])
        self.assertEqual(score["first"]["mae"], 30)
        self.assertEqual(score["last"]["mae"], 0)
        self.assertEqual(score["last"]["inside"], 1)

    def test_score_keeps_real_visit_beside_called_off_result(self):
        prediction, _ = entry(590, 0)
        history = acc.record(None, self.env([{"key": self.key(i), "prediction": prediction}
                                             for i in ("1", "2")]), 480)
        for status in ("Cancelled", "Rescheduled"):
            off = dict(self.actual("2", "9:50"), Status=status, Address="9 OTHER ST")
            score = acc.score(history, [off, self.actual("1", "9:50")])
            self.assertEqual(score["scored"], 1)
            self.assertEqual(acc.score(history, [off])["scored"], 0)

    def test_score_counts_only_forecasts(self):
        h = None
        for ins, pred in (("1", 540), ("2", 600)):
            p, _ = entry(pred, 0)
            h = acc.record(h, self.env([{"key": self.key(ins), "prediction": p, "actual": None}]), 470)
        p, _ = entry(650, 0)
        h = acc.record(h, self.env([{"key": self.key("3"), "prediction": p, "actual": None}]), 700)  # after the visit
        s = acc.score(h, [self.actual("1", "9:15"), self.actual("2", "9:55"), self.actual("3", "10:00")])
        self.assertEqual((s["stops"], s["scored"]), (3, 2))
        self.assertEqual(s["first"]["n"], 2)
        self.assertEqual(s["first"]["mae"], 10.0)            # |540-555| and |600-595|
        self.assertEqual(s["first"]["bias"], -5.0)
        self.assertEqual((s["first"]["within15"], s["first"]["inside"]), (1.0, 0.5))

    def test_totals_weight_by_visits(self):
        days = [{"first": {"n": 1, "mae": 10, "within15": 1, "within30": 1, "inside": 1, "bias": 10}, "last": None},
                {"first": {"n": 3, "mae": 30, "within15": 0, "within30": 1, "inside": 0, "bias": -10}, "last": None}]
        t = acc.totals(days)
        self.assertEqual((t["first"]["n"], t["first"]["mae"], t["first"]["bias"], t["first"]["within15"]),
                         (4, 25.0, -5.0, 0.25))
        self.assertIsNone(t["last"])

    def test_store_prunes_and_never_raises(self):
        with tempfile.TemporaryDirectory() as folder:
            store = acc.SnapshotStore(folder)
            old = dict(acc.record(None, self.env([{"key": "k", "prediction": entry(500, 0)[0], "actual": None}]), 400),
                       date="2026-07-01")
            store.save(old)
            self.assertEqual(store.days(), ["2026-07-01"])
            store.record(self.env([{"key": "k", "prediction": entry(500, 0)[0], "actual": None}]), 400)
            self.assertEqual(store.days(), [DAY])
            with open(os.path.join(folder, "2026-12-13.json"), "w") as f:
                f.write("{damaged")
            self.assertIsNone(store.load("2026-12-13"))
            self.assertEqual([d["date"] for d in store.report(DAY, lambda d: [])["days"]], [DAY])
        with tempfile.TemporaryDirectory() as folder:
            blocked = os.path.join(folder, "file")
            open(blocked, "w").close()                       # a file where the folder should be
            env = self.env([{"key": "k", "prediction": entry(500, 0)[0], "actual": None}])
            self.assertFalse(acc.SnapshotStore(os.path.join(blocked, "history")).record(env, 400))


if __name__ == "__main__":
    unittest.main()
