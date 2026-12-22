"""Prediction accuracy calibration (7.24, roadmap INSP3): the maintainer's
report comparing the published model with a candidate on held-out days.
Synthetic map and synthetic days only (the training tests' helpers)."""

import no_city; no_city.on()  # no test may reach a city server
import copy
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(__file__))
import arrival_admin  # noqa: E402
import arrival_calibration as ac  # noqa: E402
import arrival_engine  # noqa: E402
import arrival_model  # noqa: E402
import arrival_streets as st  # noqa: E402
import arrival_train as at  # noqa: E402
from test_arrival_streets import grid_map, as_bytes  # noqa: E402
from test_arrival_train import FIXTURES, WEEKDAYS, make_day  # noqa: E402

LOW = {"min_test_days": 1, "min_visits": 1, "min_group_visits": 30}


class CalibrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.map = st.parse_map(as_bytes(grid_map()))
        cls.data = {d: make_day(cls.map, d, extra=6) for d in WEEKDAYS}
        with open(os.path.join(FIXTURES, "pack_main.json"), "rb") as fh:
            cls.pack = arrival_engine.Model(arrival_model.parse_pack_bytes(fh.read()))

    def days(self, data=None):
        data = data or self.data
        return [(d, at.day_visits(data[d])) for d in WEEKDAYS]

    def test_interval_score_penalizes_misses_and_unnecessary_width(self):
        stats = ac.metrics([(540, a, 530, 550) for a in (525, 530, 550, 555)])
        self.assertEqual((stats["before_window"], stats["after_window"], stats["inside"]), (1, 1, .5))
        self.assertEqual(stats["interval75"], 40)
        self.assertLess(ac.metrics([(540, 540, 530, 550)])["interval75"],
                        ac.metrics([(540, 540, 520, 560)])["interval75"])

    def test_next_stop_is_paired_and_does_not_use_the_target_clock(self):
        days = self.days()
        visits = days[-1][1]["BIZAA"]
        days[-1][1].pop("BIZBB")
        del visits[2:]
        visits[0]["minutes"] += 30
        visits[1]["minutes"] += 30
        pairs = ac.calibrate(days, self.map, 1, self.pack)["next_stop"]
        self.assertEqual((pairs["possible_pairs"], pairs["scored_pairs"]), (1, 1))
        self.assertNotIn("current", pairs)  # reference pack has no progress model
        self.assertGreater(pairs["candidate"]["morning"]["mean_abs"], 25)
        self.assertLess(pairs["candidate"]["updated"]["mean_abs"], 1)
        visits[1]["minutes"] += 15
        after = ac.calibrate(days, self.map, 1, self.pack)["next_stop"]
        self.assertAlmostEqual(after["candidate"]["updated"]["bias"],
                               pairs["candidate"]["updated"]["bias"] - 15)
        visits[1]["stop"]["route_order"] = "1"
        self.assertEqual(ac.calibrate(days, self.map, 1, self.pack)["next_stop"]["scored_pairs"], 0)

    def test_bias_is_predicted_minus_actual(self):
        late = ac.metrics([(600, 590, 580, 620), (610, 600, 600, 640)])     # projected 10 minutes late
        early = ac.metrics([(580, 590, 570, 600)])                           # projected 10 minutes early
        self.assertEqual(late["bias"], 10.0)
        self.assertEqual(early["bias"], -10.0)
        self.assertEqual(late["mean_abs"], 10.0)
        self.assertEqual(late["window"], 40.0)
        self.assertEqual(late["inside"], 1.0)
        self.assertIsNone(ac.metrics([]))
        # End to end: a candidate whose first visits start 30 minutes late
        # reports a positive bias of about that much.
        train, _test = ac.split_days(self.days(), 5)
        candidate = at.train(train, self.map)
        for key, row in candidate["tables"]["FL1"].items():
            candidate["tables"]["FL1"][key] = [row[0] + 30] + list(row[1:])
        report = ac.calibrate(self.days(), self.map, 5, self.pack, thresholds=LOW, candidate=candidate)
        bias = report["replays"]["primary"]["candidate"]["overall"]["bias"]
        self.assertGreater(bias, 20)
        self.assertEqual(report["replays"]["primary"]["candidate"]["by_position"]["1st stop"]["bias"] > 25, True)

    def test_training_and_held_out_days_never_overlap(self):
        train, test = ac.split_days(self.days(), 5)
        self.assertEqual(set(d for d, _ in train) & set(d for d, _ in test), set())
        self.assertEqual([d for d, _ in test], WEEKDAYS[-5:])
        report = ac.calibrate(self.days(), self.map, 5, self.pack, thresholds=LOW)
        self.assertEqual(report["days_overlap"], [])
        self.assertEqual(report["train_days"], WEEKDAYS[:-5])
        self.assertTrue(report["scored_before_refit"])
        # A candidate that saw a held-out day is refused.
        everything = at.train(self.days(), self.map)
        with self.assertRaises(ValueError):
            ac.calibrate(self.days(), self.map, 5, self.pack, candidate=everything)
        with self.assertRaises(ValueError):
            ac.split_days(self.days(), len(WEEKDAYS))
        dup = self.days()
        dup.append(dup[0])
        with self.assertRaises(ValueError):
            ac.split_days(dup, 1)

    def test_dates_must_be_distinct_and_oldest_first(self):
        days = self.days()
        for bad in (days + [days[-1]], days[::-1]):
            with self.assertRaises(ValueError):
                ac.split_days(bad, 5)

    def test_current_pack_trained_on_a_test_day_blocks_the_decision(self):
        published = mock.Mock(wraps=self.pack, inspector_categories={})
        published.model = mock.Mock()
        published.model.m = {"trained_on": {"days": WEEKDAYS[-1:]}}
        report = ac.calibrate(self.days(), self.map, 5, published, thresholds=LOW)
        self.assertEqual(report["decision"]["verdict"], "insufficient_evidence")
        self.assertEqual(report["current_training_overlap"], WEEKDAYS[-1:])

    def test_a_day_with_no_comparable_routes_does_not_count(self):
        predict = at.pack_predictions
        # Leave one paired inspector-day across a five-day holdout.
        calls = []
        def once(*args):
            calls.append(1)
            return predict(*args) if len(calls) == 1 else None
        with mock.patch.object(at, "pack_predictions", side_effect=once):
            report = ac.calibrate(self.days(), self.map, 5, self.pack, thresholds=dict(LOW, min_test_days=2))
        self.assertEqual(report["decision"]["verdict"], "insufficient_evidence")
        self.assertEqual(len(report["paired_days"]), 1)

    def test_at_the_exact_five_point_coverage_limit(self):
        primary = {"current": {"overall": dict(mean_abs=10, p90_abs=10, bias=0, inside=0.8)},
                   "candidate": {"overall": dict(mean_abs=8, p90_abs=10, bias=0, inside=0.75)}}
        self.assertEqual(ac.decide(primary, ac.THRESHOLDS, [])["verdict"], "change")

    def test_report_is_reproducible_from_pinned_inputs(self):
        pins = {"days": {d: "f" * 64 for d in WEEKDAYS}, "street_map": "a" * 64, "current_model": "b" * 64}
        a = ac.calibrate(self.days(), self.map, 5, self.pack, pins=pins)
        b = ac.calibrate(self.days(), self.map, 5, self.pack, pins=copy.deepcopy(pins))
        self.assertEqual(ac.canonical(a), ac.canonical(b))
        self.assertEqual(a["report_hash"], ac.report_hash(a))
        self.assertEqual(a["pins"], pins)
        changed = ac.calibrate(self.days(), self.map, 5, self.pack, pins=dict(pins, street_map="c" * 64))
        self.assertNotEqual(changed["report_hash"], a["report_hash"])

    def test_breakdowns_coverage_and_small_samples(self):
        report = ac.calibrate(self.days(), self.map, 5, self.pack)
        primary = report["replays"]["primary"]
        n = 5 * 2 * 6
        self.assertEqual(primary["scored_visits"], n)
        self.assertEqual(primary["coverage"], 1.0)
        for model in ("current", "candidate"):
            part = primary[model]
            self.assertEqual(part["overall"]["n"], n)
            self.assertEqual(sum(g["n"] for g in part["by_position"].values()), n)
            self.assertEqual(sum(g["n"] for g in part["by_time"].values()), n)
            self.assertEqual(sum(g["n"] for g in part["by_trade"].values()), n)
            for key in ("mean_abs", "median_abs", "p90_abs", "bias", "window", "inside"):
                self.assertIn(key, part["overall"])
        self.assertTrue(primary["candidate"]["by_position"]["1st stop"]["small"])     # 10 visits < 30
        self.assertIn("small_sample", report["flags"])
        self.assertEqual(report["decision"]["verdict"], "insufficient_evidence")
        self.assertEqual(report["baseline"]["transition_minutes"], 3.0)
        self.assertNotIn("transition_not_baseline", report["flags"])

    def test_missing_route_orders_are_flagged_and_reported_apart(self):
        data = dict(self.data)
        last = WEEKDAYS[-1]
        data[last] = [dict(r, RouteOrder="") if r["InspectorId"] == "BIZAA" else r for r in data[last]]
        report = ac.calibrate(self.days(data), self.map, 5, self.pack, thresholds=LOW)
        self.assertIn("missing_original_orders", report["flags"])
        self.assertEqual(report["exclusions"]["routes_without_route_order"], 1)
        self.assertEqual(report["exclusions"]["visits_without_route_order"], 6)
        # The all-visit replay still scores them; the primary one does not.
        self.assertEqual(report["replays"]["primary"]["scored_visits"], 5 * 2 * 6 - 6)
        self.assertEqual(report["replays"]["all_visits"]["scored_visits"], 5 * 2 * 6)
        data[last] = [dict(r, RouteOrder="") for r in data[last]]
        report = ac.calibrate(self.days(data), self.map, 5, self.pack, thresholds=LOW)
        self.assertEqual(report["days_without_route_orders"], [last])
        self.assertIn("days_without_route_orders", report["flags"])

    def test_decision_keep_change_or_insufficient(self):
        good = ac.calibrate(self.days(), self.map, 5, self.pack, thresholds=LOW)
        cur = good["replays"]["primary"]["current"]["overall"]
        cand = good["replays"]["primary"]["candidate"]["overall"]
        self.assertLess(cand["mean_abs"], cur["mean_abs"])      # the synthetic days follow the street model
        self.assertEqual(good["decision"]["verdict"], "change")
        self.assertIn("separate approval", good["decision"]["reasons"][0])
        strict = ac.calibrate(self.days(), self.map, 5, self.pack, thresholds=dict(LOW, min_mae_gain=10 ** 6))
        self.assertEqual(strict["decision"]["verdict"], "keep")
        none = ac.calibrate(self.days(), self.map, 5, None, thresholds=LOW)
        self.assertEqual(none["decision"]["verdict"], "insufficient_evidence")
        self.assertIsNone(none["replays"]["primary"]["current"])
        self.assertIn("activation needs separate approval", none["note"])


    def test_a_transition_other_than_three_minutes_refuses_a_decision(self):
        from unittest import mock
        with mock.patch.object(st, "TRIP_ALLOWANCE_MINUTES", 4.0):
            report = ac.calibrate(self.days(), self.map, 5, self.pack, thresholds=LOW)
        self.assertIn("transition_not_baseline", report["flags"])
        self.assertEqual(report["baseline"]["transition_minutes"], 4.0)
        self.assertEqual(report["decision"]["verdict"], "insufficient_evidence")


class CalibrateCommandTests(unittest.TestCase):
    """`arrival_admin.py calibrate`: reads approved days, prints the report's
    summary, writes the JSON only when asked; publishes nothing."""

    @classmethod
    def setUpClass(cls):
        cls.map = st.parse_map(as_bytes(grid_map()))
        cls.data = {d: make_day(cls.map, d, extra=6) for d in WEEKDAYS}

    def test_command_reports_and_writes_reproducible_json(self):
        with tempfile.TemporaryDirectory() as folder:
            with open(os.path.join(folder, st.MAP_NAME), "wb") as fh:
                fh.write(as_bytes(grid_map()))
            reader = lambda day: self.data.get(day, [])                 # noqa: E731
            with redirect_stdout(io.StringIO()):
                arrival_admin.main(["approve", "--folder", folder, "--from", WEEKDAYS[0], "--through", WEEKDAYS[-1]],
                                   reader=reader, today="2026-12-13")
            out_path = os.path.join(folder, "calibration.json")
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = arrival_admin.main(["calibrate", "--folder", folder, "--holdout", "5", "--out", out_path],
                                          reader=reader, today="2026-12-13")
            text = buf.getvalue()
            self.assertEqual(code, 0, text)
            self.assertIn("Next stop after an entered result", text)
            self.assertIn("Decision: insufficient evidence", text)
            self.assertIn("Nothing was published", text)
            with open(out_path, encoding="utf-8") as fh:
                report = json.load(fh)
            self.assertEqual(report["report_hash"], ac.report_hash(report))
            self.assertTrue(set(WEEKDAYS) <= set(report["pins"]["days"]))       # empty approved days are pinned too
            buf2 = io.StringIO()
            with redirect_stdout(buf2):
                arrival_admin.main(["calibrate", "--folder", folder, "--holdout", "5", "--expect", report["report_hash"]],
                                   reader=reader, today="2026-12-13")
            self.assertIn("matches the expected report", buf2.getvalue())
            self.assertEqual(report["pins"]["street_map"], hashlib.sha256(as_bytes(grid_map())).hexdigest())
            with redirect_stdout(io.StringIO()):
                self.assertNotEqual(arrival_admin.main(["calibrate", "--folder", folder, "--holdout", "5",
                                                       "--out", os.path.join(folder, st.MAP_NAME)],
                                                      reader=reader, today="2026-12-13"), 0)
            with open(os.path.join(folder, st.MAP_NAME), "rb") as fh:
                self.assertEqual(fh.read(), as_bytes(grid_map()))


if __name__ == "__main__":
    unittest.main()
