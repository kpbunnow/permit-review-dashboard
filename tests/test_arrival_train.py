"""Training the street-based arrival model (6.75): visits from approved
days, the split of each gap into calculated drive and learned site time,
the lookup tables, projections, the fitted window, held-out scoring beside
the published pack, and the maintainer's `train` command. Synthetic map and
synthetic days only."""

import no_city; no_city.on()  # no test may reach a city server
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(__file__))
import arrival_actuals as aa  # noqa: E402
import arrival_admin  # noqa: E402
import arrival_engine  # noqa: E402
import arrival_model  # noqa: E402
import arrival_streets as st  # noqa: E402
import arrival_train as at  # noqa: E402
from test_arrival_streets import X0, Y0, grid_map, as_bytes  # noqa: E402

FIXTURES = os.path.join(ROOT, "tests", "fixtures", "arrival")
SITES = [(X0 + 100, Y0 + 1000), (X0 + 900, Y0 + 1000), (X0 + 1500, Y0 + 1000),
         (X0 + 2000, Y0 + 500), (X0 + 1500, Y0), (X0 + 1000, Y0 + 400)]
SITE_MINUTES = {"FINAL": 20, "FOOTING": 10}
WEEKDAYS = ["2026-11-%02d" % d for d in (2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17, 18, 19, 20)]


def clock(minutes):
    h, m = divmod(int(round(minutes)), 60)
    return "%d:%02d" % ((h - 1) % 12 + 1, m), ("AM" if h < 12 else "PM")


def make_day(street_map, day, inspectors=("BIZAA", "BIZBB"), start=510, extra=0, counter=[0]):
    """Rows for one day: each inspector visits SITES in order, starting at
    `start`, spending SITE_MINUTES (+ extra for BIZBB) at each site, then
    driving the calculated drive."""
    rows = []
    for who in inspectors:
        t = float(start)
        for k, xy in enumerate(SITES):
            typ = "FINAL" if k % 2 == 0 else "FOOTING"
            counter[0] += 1
            n = counter[0]
            ck, ap = clock(t)
            rows.append({"InspectionId": str(3900000 + n), "RecordID": "SYN-2026-%05d" % n,
                         "CompletedDate": day, "CompletedClock": ck, "CompletedAmPm": ap,
                         "InspectorId": who, "InspectionType": typ.title(), "InspectionCategory": "Residential",
                         "Status": "Approved", "ScheduledDate": day, "RouteOrder": str(k + 1),
                         "Address": "%d EXAMPLE ST" % (100 + n), "X": "%.2f" % xy[0], "Y": "%.2f" % xy[1]})
            if k + 1 < len(SITES):
                stay = SITE_MINUTES[typ] + (extra if who == "BIZBB" else 0)
                t = round(t) + stay + street_map.drive(xy, SITES[k + 1], round(t) + stay).minutes
    return rows


class TrainTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.map = st.parse_map(as_bytes(grid_map()))
        cls.data = {d: make_day(cls.map, d, extra=6) for d in WEEKDAYS}

    def days(self, names=WEEKDAYS):
        return [(d, at.day_visits(self.data[d])) for d in names]

    def test_visits_follow_training_rules(self):
        rows = make_day(self.map, "2026-11-02")
        rows.append(dict(rows[0], InspectionId="1", CompletedClock="2:10", CompletedAmPm="AM"))  # AM/PM slip
        rows.append(dict(rows[1], InspectionId="2"))                                          # same visit
        rows.append(dict(rows[1], InspectionId="3", InspectorId="ZONE1"))                     # not modelled
        visits = at.day_visits(rows)
        self.assertEqual(sorted(visits), ["BIZAA", "BIZBB"])
        self.assertEqual(len(visits["BIZAA"]), len(SITES))
        self.assertEqual(visits["BIZAA"][1]["type"], "FOOTING")
        self.assertEqual(at.type_key("  rough   framing "), "ROUGH FRAMING")

    def test_added_work_changes_site_samples_but_not_the_morning_load_band(self):
        rows = make_day(self.map, WEEKDAYS[0], inspectors=("BIZAA",))
        rows[0]["RouteOrder"] = ""
        first, _site, _drives, counts = at.samples([(WEEKDAYS[0], at.day_visits(rows))], self.map)
        self.assertEqual(first[0]["band"], "1-5")
        self.assertEqual(first[0]["value"], _minutes(rows[1]))
        self.assertEqual(counts["gaps"], 5)

    def test_gap_minus_calculated_drive_recovers_site_time(self):
        model = at.train(self.days(), self.map)
        sl1 = model["tables"]["SL1"]
        self.assertAlmostEqual(sl1["BIZAA|FINAL"][0], 20, delta=0.6)
        self.assertAlmostEqual(sl1["BIZAA|FOOTING"][0], 10, delta=0.6)
        self.assertAlmostEqual(sl1["BIZBB|FINAL"][0], 26, delta=0.6)
        self.assertEqual(model["tables"]["FL1"]["BIZAA|6-8"][0], 510)
        self.assertEqual(model["trained_on"]["days"], WEEKDAYS)

    def test_left_out_gaps_are_counted(self):
        rows = make_day(self.map, "2026-11-02", inspectors=("BIZAA",))
        rows[3] = dict(rows[3], X="", Y="")
        late = dict(rows[5])
        rows[5] = dict(late, CompletedClock="3:30", CompletedAmPm="PM")
        _first, site, _drives, counts = at.samples([("2026-11-02", at.day_visits(rows))], self.map)
        self.assertEqual(counts["no_coordinates"], 2)
        self.assertEqual(counts["long_gap"], 1)
        self.assertEqual(len(site), 2)

    def test_robust_spread_ignores_an_atypical_day(self):
        mean, std, n = at.robust_stats([20, 21, 19, 20, 22, 18, 20, 95], 5.0)
        self.assertEqual(n, 8)
        self.assertAlmostEqual(mean, 29.375)
        self.assertEqual(std, 5.0)                 # trimmed spread is tiny; the floor applies

    def test_projection_chains_site_time_and_drive(self):
        model = at.train(self.days(), self.map)
        sm = at.StreetModel(model, self.map)
        visits = self.days(["2026-11-20"])[0][1]["BIZAA"]
        preds = sm.predict("BIZAA", visits)
        for v, p in zip(visits, preds):
            self.assertAlmostEqual(p[0], v["minutes"], delta=2.5)
            self.assertLessEqual(p[2], p[0])
            self.assertGreaterEqual(p[3], p[0])
        # a stop with no coordinates uses the typical drive, never fails
        visits[2] = dict(visits[2], xy=None)
        self.assertEqual(len(sm.predict("BIZAA", visits)), len(visits))

    def test_day_end_and_start_rules(self):
        model = at.train(self.days(), self.map)
        model["tables"]["FL1"] = {}
        model["tables"]["FL2"] = {"BIZAA": [400.0, 15.0, 30]}       # before START_MIN
        sm = at.StreetModel(model, self.map)
        stops = [{"type": "FINAL", "xy": SITES[0]}] * 3
        self.assertEqual(sm.predict("BIZAA", stops)[0][0], at.SETTINGS["START_MIN"])
        model["tables"]["SL1"]["BIZAA|FINAL"] = [300.0, 10.0, 30]  # runs far past END_MAX
        preds = at.StreetModel(model, self.map).predict("BIZAA", stops)
        self.assertAlmostEqual(preds[-1][0], at.SETTINGS["END_MAX"])
        self.assertLessEqual(preds[-1][3], at.SETTINGS["LATEST_CAP"])

    def test_window_holds_about_three_in_four(self):
        noisy = {}
        for i, d in enumerate(WEEKDAYS):
            noisy[d] = make_day(self.map, d, start=495 + (i * 7) % 31, extra=(i * 5) % 13)
        days = [(d, at.day_visits(noisy[d])) for d in WEEKDAYS]
        model = at.train(days, self.map)
        sm = at.StreetModel(model, self.map)
        inside = total = 0
        for _d, by in days:
            for who, visits in by.items():
                for v, p in zip(visits, sm.predict(who, visits)):
                    total += 1
                    inside += p[2] <= v["minutes"] <= p[3]
        self.assertGreater(inside / total, 0.6)
        self.assertLess(inside / total, 0.95)

    def test_evaluate_scores_held_out_days_beside_the_pack(self):
        with open(os.path.join(FIXTURES, "pack_main.json"), "rb") as fh:
            pack = arrival_engine.Model(arrival_model.parse_pack_bytes(fh.read()))
        result = at.evaluate(self.days(), self.map, 5, pack)
        self.assertEqual(result["test_days"], WEEKDAYS[-5:])
        self.assertEqual(result["train_days"], WEEKDAYS[:-5])
        self.assertEqual(result["street"]["stops"], result["pack"]["stops"])
        self.assertEqual(result["street"]["stops"], 5 * 2 * len(SITES))
        self.assertLess(result["street"]["mae"], 3.0)
        self.assertIsNone(at.evaluate(self.days(), self.map, 5)["pack"])
        with self.assertRaises(aa.ApprovalError):
            at.evaluate(self.days(), self.map, len(WEEKDAYS))

    def test_too_little_to_train_says_so(self):
        with self.assertRaises(aa.ApprovalError) as ctx:
            at.train(self.days(WEEKDAYS[:1]), self.map)
        self.assertIn("Approve more days", str(ctx.exception))


def _minutes(row):
    h, m = (int(x) for x in row["CompletedClock"].split(":"))
    return (h % 12 + (12 if row["CompletedAmPm"] == "PM" else 0)) * 60 + m


def with_added_visit(rows, after=2, stay=40):
    """Each inspector's day with one inspection added during the day (no
    route order) after route stop `after`: everything later is `stay`
    minutes later, as on a real day the morning board could not foresee."""
    out, seen = [], {}
    for r in rows:
        k = seen.get(r["InspectorId"], 0)
        seen[r["InspectorId"]] = k + 1
        if k > after:
            ck, ap = clock(_minutes(r) + stay)
            r = dict(r, CompletedClock=ck, CompletedAmPm=ap)
        out.append(r)
        if k == after:
            ck, ap = clock(_minutes(r) + stay // 2)
            out.append(dict(r, InspectionId=r["InspectionId"] + "9", RecordID=r["RecordID"] + "A",
                            RouteOrder="", Address="9" + r["Address"], CompletedClock=ck, CompletedAmPm=ap))
    return out


class DayRuleTests(unittest.TestCase):
    """6.77: time per leg and the end of the day are fitted on training days."""

    @classmethod
    def setUpClass(cls):
        cls.map = st.parse_map(as_bytes(grid_map()))

    def board_bias(self, model, days):
        sm = at.StreetModel(model, self.map)
        errors = []
        for _d, by in days:
            for who, visits in by.items():
                board = at.board_visits(visits)
                errors += [p[0] - v["minutes"] for v, p in zip(board, sm.predict(who, board))]
        return sum(errors) / len(errors)

    def test_unforeseen_time_between_route_stops_is_learned(self):
        days = [(d, at.day_visits(with_added_visit(make_day(self.map, d)))) for d in WEEKDAYS]
        self.assertTrue(any(not v["routed"] for v in days[0][1]["BIZAA"]))
        model = at.train(days, self.map)
        self.assertGreater(model["globals"]["leg_extra"], 3.0)
        fixed = json.loads(json.dumps(model))
        fixed["globals"].update(leg_extra=0.0, end_max=at.SETTINGS["END_MAX"])
        early = self.board_bias(fixed, days)
        self.assertLess(early, -5.0)
        self.assertLess(abs(self.board_bias(model, days)), abs(early) / 2)
        result = at.evaluate(days, self.map, 5)
        self.assertEqual(result["board_street"]["added"], 0)
        self.assertLess(result["board_street"]["stops"], result["all_street"]["stops"])

    def test_a_clean_day_learns_nothing_extra(self):
        model = at.train([(d, at.day_visits(make_day(self.map, d))) for d in WEEKDAYS], self.map)
        self.assertLess(abs(model["globals"]["leg_extra"]), 1.0)
        self.assertEqual(model["globals"]["end_max"], at.SETTINGS["END_MAX"])

    def test_end_of_day_follows_days_that_run_late(self):
        days = [(d, at.day_visits(make_day(self.map, d, start=840, extra=6))) for d in WEEKDAYS]
        last = days[-1][1]["BIZBB"][-1]["minutes"]
        self.assertGreater(last, at.SETTINGS["END_MAX"] + 15)
        model = at.train(days, self.map)
        self.assertGreater(model["globals"]["end_max"], at.SETTINGS["END_MAX"])
        self.assertIn(model["globals"]["end_max"], at.SETTINGS["END_MAX_CHOICES"])
        sm = at.StreetModel(model, self.map)
        visits = days[-1][1]["BIZBB"]
        self.assertAlmostEqual(sm.predict("BIZBB", visits)[-1][0], last, delta=5)

    def test_refit_uses_every_usable_day(self):
        days = [(d, at.day_visits(make_day(self.map, d))) for d in WEEKDAYS] + [("2026-11-21", {})]
        model = at.train_all(days, self.map)
        self.assertEqual(model["trained_on"]["days"], WEEKDAYS)


class TrainCommandTests(unittest.TestCase):
    def test_train_command(self):
        street_map = st.parse_map(as_bytes(grid_map()))
        data = {d: make_day(street_map, d) for d in WEEKDAYS}
        reader = lambda day: data.get(day, [])                       # noqa: E731
        out = io.StringIO()
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(out):
            with open(os.path.join(folder, st.MAP_NAME), "wb") as fh:
                fh.write(as_bytes(grid_map()))
            self.assertEqual(arrival_admin.main(["train", "--folder", folder], reader=reader, today="2026-12-13"), 2)
            arrival_admin.main(["approve", "--folder", folder, "--from", WEEKDAYS[0], "--through", WEEKDAYS[-1]],
                               reader=reader, today="2026-12-13")
            data[WEEKDAYS[3]] = data[WEEKDAYS[3]][:-1]                   # corrected in Accela after approval
            code = arrival_admin.main(["train", "--folder", folder, "--holdout", "4"], reader=reader,
                                      today="2026-12-13")
            with open(os.path.join(folder, aa.APPROVALS_FILE)) as fh:
                approved = json.load(fh)
        text = out.getvalue()
        self.assertEqual(code, 0)
        self.assertIn("No approved days to train on", text)
        self.assertIn("left out %s: data or approval input checks changed" % WEEKDAYS[3], text)
        self.assertIn("street model", text)
        self.assertIn("no published pack to compare", text)
        self.assertIn("Nothing was published.", text)
        self.assertIn(WEEKDAYS[0], approved["days"])                       # training changed nothing


if __name__ == "__main__":
    unittest.main()
