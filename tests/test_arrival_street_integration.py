"""Street-first staff predictions, immutable export/activation and rollback.
Synthetic roads and inspections only; no live city or map service calls.
"""
import no_city; no_city.on()  # no test may reach a city server
import copy
import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

import arrival_actuals as aa
import arrival_admin as admin
import arrival_calibration
import arrival_engine
import arrival_model
import arrival_service as svc
import arrival_street_model as sm
import arrival_streets as streets
import arrival_train as train
from test_arrival_streets import grid_map, as_bytes, X0, Y0
from test_arrival_train import WEEKDAYS, make_day
from test_arrival_service import row, DAY, SOURCE, STAMP


def synthetic_pack(folder):
    network = streets.parse_map(as_bytes(grid_map()))
    raw = {d: make_day(network, d) for d in WEEKDAYS}
    days = [(d, train.day_visits(raw[d])) for d in WEEKDAYS]
    result = train.evaluate(days, network, 3)
    approvals = aa.approve(aa.empty_approvals(), {d: raw.get(d, []) for d in aa.days_between(WEEKDAYS[0], WEEKDAYS[-1])}, "checked")
    name = admin.export_street_model(folder, "synthetic", result,
                                    {d: aa.fingerprint(rows) for d, rows in raw.items()},
                                    approvals, network, {"BIZAA": "Building", "BIZBB": "Building"})
    with open(os.path.join(folder, name), "rb") as f:
        data = f.read()
    return name, data, json.loads(data), result


class StreetIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as folder:
            cls.name, cls.data, cls.pack, cls.result = synthetic_pack(folder)

    def rows(self):
        return [row(InspectionId="1", RouteOrder="1", X=str(X0 + 1100), Y=str(Y0), InspectionType="Footing"),
                row(InspectionId="2", RouteOrder="2", X=str(X0 + 1900), Y=str(Y0), Address="200 SAMPLE ST"),
                row(InspectionId="3", RouteOrder="3", Address="300 SAMPLE ST")]

    def state(self, pack=None):
        pack = pack or self.pack
        data = sm.canonical(pack)
        return {"pack": pack, "data": data, "identity": arrival_model.identity(pack, data),
                "origin": "share", "category": None}

    def test_same_street_model_scores_identically_for_next_stop(self):
        model = sm.Model(self.pack)
        days = [(day, train.day_visits(make_day(model.streets, day))) for day in WEEKDAYS]
        report = arrival_calibration.calibrate(days, model.streets, 3, model, candidate=self.pack["model"])
        pairs = report["next_stop"]
        self.assertEqual(pairs["scored_pairs"], 30)
        self.assertEqual(pairs["current"], pairs["candidate"])
        self.assertEqual(report["replays"]["primary"]["current"], report["replays"]["primary"]["candidate"])

    def test_live_projection_respects_travel_and_spread_across_end_of_day(self):
        pack = copy.deepcopy(self.pack)
        pack["model"]["globals"].update(z_early=1.15, z_late=1.15, end_max=915)
        model = sm.Model(pack)
        stops = [{"inspector": "BIZAA", "site": "200 SAMPLE ST", "type": "FINAL", "xy": (X0 + 1900, Y0)},
                 {"inspector": "BIZAA", "site": "300 SAMPLE ST", "type": "FINAL", "xy": None}]
        previous = None
        for minute in (914, 915, 916, 978):
            anchor = {"minutes": minute, "type": "FINAL", "xy": (X0 + 1100, Y0)}
            rows = model.predict_route_from(anchor, stops, 6)
            self.assertEqual([r["distance_method"] for r in rows], ["road_network", "drive_fallback"])
            start = minute
            for r in rows:
                self.assertGreaterEqual(r["pred_min"] - start + 1e-8, r["travel_minutes"])
                self.assertEqual(r["transition_minutes"], 3)
                self.assertGreater(r["latest_min"], r["pred_min"])
                self.assertGreater(r["pred_sd"], 4)
                start = r["pred_min"]
            if previous is not None and minute <= 916:
                self.assertAlmostEqual(rows[-1]["pred_min"] - previous, 1.0)
            previous = rows[-1]["pred_min"]
        model.model.m["globals"]["z_early"] = 30
        rows = model.predict_route_from(anchor, stops, 6)
        for prediction in rows:
            minute += prediction["travel_minutes"]
            self.assertAlmostEqual(prediction["earliest_min"], minute)

    def test_afternoon_sweep_across_all_fitted_finish_times(self):
        model = sm.Model(copy.deepcopy(self.pack)).model
        model.m["globals"].update(z_early=1.15, z_late=1.15)
        visits = train.day_visits(make_day(model.streets, WEEKDAYS[0]))["BIZAA"]
        for end in train.SETTINGS["END_MAX_CHOICES"]:
            model.end_max = end
            for fallback in (True, False):
                for size in (1, 2, 5):
                    stops = [dict(v, xy=None if fallback else v["xy"]) for v in visits[1:1 + size]]
                    last = None
                    for minute in range(840, 1021):
                        anchor = dict(visits[0], minutes=minute)
                        preds, legs = model.predict_with_legs("BIZAA", stops, anchor=anchor, total=6)
                        if last is not None:
                            # A one-minute change may cross a traffic boundary.
                            self.assertLess(abs(preds[-1][0] - last), 2)
                        last = preds[-1][0]
                        clock = floor = minute
                        for (center, _sd, lower, upper), leg in zip(preds, legs):
                            floor += leg["travel_minutes"]
                            self.assertGreaterEqual(lower + 1e-6, floor)
                            self.assertGreaterEqual(center - clock + 1e-6, leg["travel_minutes"])
                            self.assertGreater(upper, center)
                            clock = center

    def test_replay_matches_staff_for_multiple_tasks_at_one_site(self):
        model = sm.Model(self.pack)
        visits = train.day_visits(make_day(model.streets, WEEKDAYS[0]))["BIZAA"]
        visits[0]["stop"]["inspection"] = "10"
        visits[1]["stop"]["inspection"] = "2"
        visits[1]["address"] = "  " + visits[0]["address"].lower()
        staff = model.predict_route([{"inspector": "BIZAA", "key": "syn|" + v["stop"]["inspection"],
                                      "site": v["address"], "type": v["type"], "xy": v["xy"]} for v in visits])
        expected = [(r["pred_min"], r["pred_sd"], r["earliest_min"], r["latest_min"]) for r in staff]
        self.assertEqual(expected[0], expected[1])
        self.assertEqual(train.pack_predictions(model, "BIZAA", visits), expected)
        self.assertEqual(model.model.predict("BIZAA", visits), expected)
        _first, sites, drives, counts = train.samples([(WEEKDAYS[0], {"BIZAA": visits})], model.streets)
        self.assertEqual((counts["gaps"], len(drives)), (4, 4))
        self.assertEqual(sites[0]["type"], visits[1]["type"])
        self.assertAlmostEqual(sites[0]["value"] + drives[0], visits[2]["minutes"] - visits[0]["minutes"])

    def test_transition_is_three_minutes_and_added_once(self):
        network = streets.parse_map(as_bytes(grid_map()))
        trip = network.drive((X0 + 1100, Y0), (X0 + 1900, Y0))
        self.assertEqual(streets.TRIP_ALLOWANCE_MINUTES, 3)
        self.assertAlmostEqual(trip.minutes, 800 / 5280 / 20 * 60 + 3)
        model = arrival_model.make_model(arrival_model.parse_pack_bytes(self.data))
        stops = [{"inspector": "BIZAA", "type": "FOOTING", "xy": (X0 + 1100, Y0)},
                 {"inspector": "BIZAA", "type": "FINAL", "xy": (X0 + 1900, Y0)}]
        predictions = model.predict_route(stops)
        site = max(model.model.site("BIZAA", "FOOTING")[0], 0)
        self.assertAlmostEqual(predictions[1]["pred_min"] - predictions[0]["pred_min"], site + trip.minutes)
        self.assertEqual(predictions[1]["transition_minutes"], 3)
        self.assertAlmostEqual(predictions[1]["drive_minutes"], trip.drive_minutes)
        self.assertEqual(predictions[1]["distance_method"], "road_network")

    def test_staff_service_uses_streets_then_explicit_fallback(self):
        state = self.state()
        model = arrival_model.make_model(state["pack"])
        env = svc.build_envelope(DAY, self.rows(), SOURCE, state, model, STAMP)
        self.assertEqual(env["engine"]["engine_contract"], sm.ENGINE_CONTRACT)
        self.assertEqual(env["counts"]["projected_stops"], 3)
        self.assertEqual(svc.leg_methods(env)["road_network"], 1)
        self.assertEqual(svc.leg_methods(env)["drive_fallback"], 1)
        self.assertEqual(env["stops"][2]["prediction"]["transition_minutes"], 3)
        self.assertNotIn('"nodes"', svc.encode(env).decode())
        self.assertNotIn('"X"', svc.encode(env).decode())

    def test_off_map_leg_uses_fallback_without_claiming_a_road_route(self):
        model = arrival_model.make_model(self.pack)
        predictions = model.predict_route([
            {"inspector": "BIZAA", "type": "FINAL", "xy": (X0, Y0)},
            {"inspector": "BIZAA", "type": "FINAL", "xy": (X0 + 10000, Y0 + 10000)}])
        self.assertEqual(predictions[1]["distance_method"], "drive_fallback")
        self.assertIsNone(predictions[1]["road_feet"])
        self.assertEqual(predictions[1]["travel_minutes"], self.pack["model"]["globals"]["drive_fallback"])

    def test_bad_model_map_or_drive_policy_is_refused(self):
        def change(path, value):
            p = copy.deepcopy(self.pack)
            obj = p
            for key in path[:-1]:
                obj = obj[key]
            obj[path[-1]] = value
            return p
        for path, value in [(("schema",), True), (("model", "schema"), True),
                            (("map_sha256",), "0" * 64), (("drive_settings", "transition_minutes"), 2),
                            (("model", "globals", "drive_fallback"), True),
                            (("model", "globals", "z_early"), -1), (("model", "tables", "SL1"), {"bad": [1, 2]}),
                            (("provenance", "exported_at"), "2026-99-99T00:00:00Z"),
                            (("base_fingerprint",), "0" * 64),
                            (("provenance", "source_query_sha256"), True),
                            (("engine_contract",), arrival_engine.ENGINE_CONTRACT)]:
            with self.subTest(path=path), self.assertRaises(arrival_model.PackError):
                arrival_model.parse_pack_bytes(sm.canonical(change(path, value)))
        p = copy.deepcopy(self.pack)
        p["unknown"] = 1
        with self.assertRaises(arrival_model.PackError):
            arrival_model.parse_pack_bytes(sm.canonical(p))

    def test_changed_map_is_covered_by_pack_hash_and_answer_cache(self):
        p = copy.deepcopy(self.pack)
        p["map"]["edges"][1][4] = 15
        p["map_sha256"] = sm.digest(p["map"])
        arrival_model.parse_pack_bytes(sm.canonical(p))
        a, b = self.state(), self.state(p)
        self.assertNotEqual(a["identity"]["sha256"], b["identity"]["sha256"])
        self.assertNotEqual(svc.cache_key(DAY, SOURCE, "rows", a), svc.cache_key(DAY, SOURCE, "rows", b))
        self.assertGreater(arrival_model.make_model(p).model.drive((X0 + 1100, Y0), (X0 + 1900, Y0), 600)[0],
                           arrival_model.make_model(self.pack).model.drive((X0 + 1100, Y0), (X0 + 1900, Y0), 600)[0])

    def test_export_does_not_activate_and_keeps_scored_tables(self):
        with tempfile.TemporaryDirectory() as folder:
            name, data, pack, result = synthetic_pack(folder)
            self.assertFalse(os.path.exists(os.path.join(folder, "current.txt")))
            self.assertEqual(pack["model"], result["model"])
            self.assertEqual(pack["provenance"]["calibrated_through"], result["train_days"][-1])
            self.assertLess(pack["model"]["trained_on"]["days"][-1], result["test_days"][0])
            with open(os.path.join(folder, name + ".sha256"), "rb") as f:
                arrival_model.check_sidecar(data, f.read(), name)

    def test_activate_checks_checksum_before_changing_pointer_and_can_roll_back(self):
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(io.StringIO()):
            name, data, _pack, _result = synthetic_pack(folder)
            self.assertEqual(admin.main(["activate", "--folder", folder, name]), 0)
            name2 = "arrival_model_broken_20261213_" + "0" * 12 + ".json"
            with open(os.path.join(folder, name2), "wb") as f:
                f.write(data)
            with open(os.path.join(folder, name2 + ".sha256"), "w") as f:
                f.write("0" * 64 + "  " + name2 + "\n")
            self.assertEqual(admin.main(["activate", "--folder", folder, name2]), 2)
            self.assertEqual(arrival_model.read_share(folder)[0], name)
            self.assertEqual(admin.main(["activate", "--folder", folder, "../escape.json"]), 2)
            self.assertEqual(admin.main(["activate", "--folder", folder, "é"]), 2)

    def test_last_good_keeps_map_and_model_together_when_share_fails(self):
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as cache, redirect_stdout(io.StringIO()):
            name, _data, _pack, _result = synthetic_pack(folder)
            admin.main(["activate", "--folder", folder, name])
            source = arrival_model.PackSource(folder, cache)
            self.assertEqual(source.current()["origin"], "share")
            os.remove(os.path.join(folder, "current.txt"))
            fallback = source.current(refresh=True)
            self.assertEqual(fallback["origin"], "last_good")
            self.assertEqual(fallback["pack"]["map_sha256"], self.pack["map_sha256"])
            model = arrival_model.make_model(fallback["pack"])
            self.assertIsNotNone(model.streets.drive((X0, Y0), (X0 + 1000, Y0)))

    def test_runtime_dispatch_and_disabled_times(self):
        ps = mock.Mock()
        ps.current.return_value = self.state()
        routes = mock.Mock(spec=["state", "fetch"], state="synthetic")   # reads no actuals
        routes.fetch.return_value = self.rows(), SOURCE
        runtime = svc.ArrivalRuntime(ps, routes)
        body = json.loads(runtime.predictions(DAY)[1])
        self.assertEqual(body["model"]["identity"]["engine_contract"], sm.ENGINE_CONTRACT)
        self.assertEqual(body["stops"][1]["prediction"]["distance_method"], "road_network")
        runtime.times = False
        self.assertTrue(all(s["prediction"] is None for s in json.loads(runtime.predictions(DAY)[1])["stops"]))

    def test_same_site_inspections_share_one_arrival_and_one_transition(self):
        rows = self.rows()
        rows[1].update(Address=rows[0]["Address"], X=rows[0]["X"], Y=rows[0]["Y"])
        env = svc.build_envelope(DAY, rows, SOURCE, self.state(), arrival_model.make_model(self.pack), STAMP)
        self.assertEqual(env["counts"]["projected_stops"], 3)
        self.assertEqual(env["stops"][0]["prediction"]["pred_min"], env["stops"][1]["prediction"]["pred_min"])
        self.assertIsNone(env["stops"][1]["prediction"]["distance_method"])
        self.assertEqual(svc.leg_methods(env)["drive_fallback"], 1)

    def test_training_cli_exports_then_activates_without_an_app_release(self):
        from test_arrival_model_source import fixture_bytes, publish
        network = streets.parse_map(as_bytes(grid_map()))
        raw = {d: make_day(network, d) for d in WEEKDAYS}
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(io.StringIO()):
            with open(os.path.join(folder, streets.MAP_NAME), "wb") as f:
                f.write(as_bytes(grid_map()))
            approvals = aa.approve(aa.empty_approvals(),
                                   {d: raw.get(d, []) for d in aa.days_between(WEEKDAYS[0], WEEKDAYS[-1])}, "checked")
            aa.save_approvals(folder, approvals)
            old = fixture_bytes()
            old_name = publish(folder, old)
            self.assertEqual(admin.main(["train", "--folder", folder, "--holdout", "3", "--export", "city-test"],
                                        reader=lambda d: raw.get(d, [])), 0)
            names = [n for n in os.listdir(folder) if n.startswith("arrival_model_city-test_") and n.endswith(".json")]
            self.assertEqual(len(names), 1)
            self.assertEqual(arrival_model.read_share(folder)[0], old_name)
            with open(os.path.join(folder, names[0]), "rb") as f:
                exported = arrival_model.parse_pack_bytes(f.read())
            expected = json.loads(old)["vocabulary"]["inspector_categories"]
            self.assertEqual(exported["inspector_categories"]["BIZAA"], expected["BIZAA"])
            self.assertEqual(admin.main(["activate", "--folder", folder, names[0]]), 0)
            state = arrival_model.PackSource(folder, None).current()
            self.assertEqual(state["identity"]["engine_contract"], sm.ENGINE_CONTRACT)

    def test_reference_pack_can_be_reactivated_without_reinterpreting_its_tables(self):
        from test_arrival_model_source import fixture_bytes, publish
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(io.StringIO()):
            name, _data, _pack, _result = synthetic_pack(folder)
            old_name = publish(folder, fixture_bytes())
            with mock.patch.object(arrival_model.os, "replace", side_effect=OSError("synthetic interrupted pointer")):
                self.assertEqual(admin.main(["activate", "--folder", folder, name]), 2)
            self.assertEqual(arrival_model.read_share(folder)[0], old_name)
            self.assertEqual(admin.main(["activate", "--folder", folder, name]), 0)
            self.assertEqual(admin.main(["activate", "--folder", folder, old_name]), 0)
            state = arrival_model.PackSource(folder, None).current()
            self.assertIsInstance(arrival_model.make_model(state["pack"]), arrival_engine.Model)
            self.assertEqual(state["identity"]["engine_contract"], arrival_engine.ENGINE_CONTRACT)

    def test_bad_export_version_never_reads_actuals(self):
        reader = mock.Mock(side_effect=AssertionError("must not query"))
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(io.StringIO()):
            self.assertEqual(admin.main(["train", "--folder", folder, "--export", "../bad"], reader=reader), 2)
        reader.assert_not_called()

    def test_schema_one_packs_keep_running_unchanged(self):
        # 6.76 exports (live on the share) must stay valid after 6.77, with
        # the lab's fixed rules: no extra time per leg, compressed at 3:15 PM.
        old = copy.deepcopy(self.pack)
        old["model"]["schema"] = 1
        old["model"]["settings"] = dict(train.SETTINGS_V1)
        for key in ("leg_extra", "end_max"):
            del old["model"]["globals"][key]
        arrival_model.parse_pack_bytes(sm.canonical(old))
        same = copy.deepcopy(self.pack)
        same["model"]["globals"].update(leg_extra=0.0, end_max=915)
        stops = [{"inspector": "BIZAA", "site": "%d SAMPLE ST" % i, "type": "FINAL", "xy": (X0 + 300 * i, Y0)}
                 for i in range(12)]
        self.assertEqual([r["pred_min"] for r in sm.Model(old).predict_route(stops)],
                         [r["pred_min"] for r in sm.Model(same).predict_route(stops)])
        refit = copy.deepcopy(old)
        refit["validation"]["method"] = "holdout-then-refit"
        with self.assertRaises(arrival_model.PackError):
            arrival_model.parse_pack_bytes(sm.canonical(refit))

    def test_day_rules_are_bounded(self):
        for change in ({"end_max": 920}, {"end_max": 915.0}, {"leg_extra": 31.0}, {"leg_extra": True}):
            bad = copy.deepcopy(self.pack)
            bad["model"]["globals"].update(change)
            with self.assertRaises(arrival_model.PackError, msg=str(change)):
                arrival_model.parse_pack_bytes(sm.canonical(bad))
        missing = copy.deepcopy(self.pack)
        del missing["model"]["globals"]["end_max"]
        with self.assertRaises(arrival_model.PackError):
            arrival_model.parse_pack_bytes(sm.canonical(missing))

    def test_refit_export_covers_the_holdout_and_says_so(self):
        network = streets.parse_map(as_bytes(grid_map()))
        raw = {d: make_day(network, d) for d in WEEKDAYS}
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(io.StringIO()) as out:
            with open(os.path.join(folder, streets.MAP_NAME), "wb") as f:
                f.write(as_bytes(grid_map()))
            aa.save_approvals(folder, aa.approve(aa.empty_approvals(), {
                d: raw.get(d, []) for d in aa.days_between(WEEKDAYS[0], WEEKDAYS[-1])}, "checked"))
            reader = mock.Mock(side_effect=AssertionError("must not query"))
            self.assertEqual(admin.main(["train", "--folder", folder, "--refit"], reader=reader), 2)
            reader.assert_not_called()
            self.assertEqual(admin.main(["train", "--folder", folder, "--holdout", "3", "--export", "refit-1",
                                         "--refit"], reader=lambda d: raw.get(d, [])), 0)
            name = [n for n in os.listdir(folder) if n.startswith("arrival_model_refit-1_") and n.endswith(".json")][0]
            with open(os.path.join(folder, name), "rb") as f:
                pack = arrival_model.parse_pack_bytes(f.read())
            self.assertEqual(admin.main(["activate", "--folder", folder, name]), 0)
        self.assertEqual(pack["validation"]["method"], "holdout-then-refit")
        self.assertEqual(pack["model"]["trained_on"]["days"], WEEKDAYS)
        self.assertEqual(pack["provenance"]["calibrated_through"], WEEKDAYS[-1])
        self.assertEqual(pack["validation"]["days"], WEEKDAYS[-3:])
        text = out.getvalue()
        self.assertIn("Routed visits replayed in recorded order", text)
        self.assertNotIn("As the morning board projects", text)
        self.assertIn("Refitted on all %d usable day(s)" % len(WEEKDAYS), text)
        self.assertIn("--refit only changes what --export writes", text)

    def test_cached_paths_reapply_departure_slowdown_and_do_not_cross_maps(self):
        model = streets.parse_map(as_bytes(grid_map()))
        a, b = (X0 + 1100, Y0), (X0 + 1900, Y0)
        with mock.patch.object(model, "_quickest", wraps=model._quickest) as paths:
            normal = model.drive(a, b, 600)
            rush = model.drive(a, b, 990)
            self.assertEqual(paths.call_count, 1)
        self.assertAlmostEqual(rush.drive_minutes, normal.drive_minutes * 1.25)
        self.assertEqual(rush.minutes - rush.drive_minutes, 3)
        doc = grid_map()
        doc["edges"][1][4] = 15
        other = streets.parse_map(as_bytes(doc))
        self.assertGreater(other.drive(a, b, 600).drive_minutes, normal.drive_minutes)


if __name__ == "__main__":
    unittest.main()
