"""tools/arrival_windows.py (TRIAL-114): saved windows against entered results.
Synthetic days only; the expected numbers are worked out by hand."""
import no_city; no_city.on()  # no test may reach a city server
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import arrival_accuracy as acc  # noqa: E402
import arrival_actuals as aa  # noqa: E402
import arrival_windows as aw  # noqa: E402

DAY = "2099-03-04"


def row(n, minutes, inspector="PEXAMPLE", day=DAY, **over):
    """One completed inspection; every n is a place of its own, a mile apart."""
    hour, minute = divmod(minutes, 60)
    base = {"Agency": "MADISON", "AccelaID1": "99SYN", "AccelaID2": "00000", "AccelaID3": "%05d" % n,
            "InspectionId": str(3900000 + n), "RecordID": "BLDNRC-2099-%05d" % n, "CompletedDate": day,
            "CompletedClock": "%d:%02d" % ((hour - 1) % 12 + 1, minute), "CompletedAmPm": "PM" if hour >= 12 else "AM",
            "InspectorId": inspector, "InspectionType": "Final", "RecordType": "Building", "InspectionCategory": "Residential",
            "Status": "Approved", "ResultType": "APPROVED", "ScheduledDate": day, "RouteOrder": str(n),
            "Address": "%d EXAMPLE ST" % (100 + n), "X": "%d.00" % (800000 + 5280 * n), "Y": "480000.00"}
    base.update(over)
    return base


def key(n):
    return "MADISON|99SYN|00000|%05d|%d" % (n, 3900000 + n)


def saved(first, *later):
    """A stop's saved record: [projected, earliest, latest, saved at, basis]."""
    return {"inspector": "PEXAMPLE", "first": list(first), "last": list((later or (first,))[-1]), "updates": [list(e) for e in later]}


def history(stops, version="street-1", day=DAY):
    return {"format": acc.FORMAT, "schema": acc.SCHEMA, "date": day, "model": {"version": version, "short_hash": "abc"},
            "stops": {key(n): record for n, record in stops.items()}, "score": None}


PLAN = (600, 570, 630, 420, "plan")
UPDATE = (640, 625, 655, 560, "progress")


def many(days, stops, progress_error, progress_half=15):
    """Days on which the plan is 20 minutes off and progress progress_error off."""
    out = []
    for d in range(days):
        day = "2099-03-%02d" % (d + 2)
        rows, kept = [], {}
        for n in range(1, stops + 1):
            at = 600 + (n % 5) * 10
            rows.append(row(n, at, "INSP%d" % n, day))
            mid = at + progress_error
            kept[n] = saved((at - 20, at - 50, at + 10, 420, "plan"), (mid, mid - progress_half, mid + progress_half, 500, "progress"))
        out.append((day, history(kept, day=day), rows))
    return out


class MeasureTests(unittest.TestCase):
    def test_the_numbers_of_one_group(self):
        got = aw.measure([((600, 590, 610, 1, "plan"), 600), ((600, 590, 610, 1, "plan"), 611), ((600, 580, 620, 1, "plan"), 570)])
        self.assertEqual(got, {"n": 3, "median_absolute_error": 11, "median_error": 0, "inside": 0.333, "entered_before_window": 0.333,
                               "entered_after_window": 0.333, "median_width": 20, "small": True})
        self.assertIsNone(aw.measure([]))

    def test_the_edge_of_a_window_is_inside(self):
        self.assertEqual(aw.measure([((600, 590, 610, 1, "plan"), 610), ((600, 590, 610, 1, "plan"), 590)])["inside"], 1)

    def test_thirty_is_not_small(self):
        self.assertNotIn("small", aw.measure([(PLAN, 600)] * 30))
        self.assertIn("small", aw.measure([(PLAN, 600)] * 29))


class ForecastTests(unittest.TestCase):
    def test_the_last_of_each_basis_before_the_result(self):
        later = (650, 640, 660, 600, "progress")
        self.assertEqual(aw.forecasts(saved(PLAN, UPDATE, later), 645), {"plan": list(PLAN), "progress": list(later)})
        self.assertEqual(aw.forecasts(saved(PLAN, UPDATE, later), 600), {"plan": list(PLAN), "progress": list(UPDATE)})

    def test_one_saved_in_the_minute_of_the_result_does_not_count(self):
        self.assertEqual(aw.forecasts(saved(PLAN), 420), {})
        self.assertEqual(aw.forecasts(saved(PLAN), 421), {"plan": list(PLAN)})

    def test_a_first_forecast_can_already_be_progress(self):
        self.assertEqual(aw.forecasts(saved(UPDATE), 640), {"progress": list(UPDATE)})


class TogetherTests(unittest.TestCase):
    def test_another_place_within_three_minutes(self):
        self.assertEqual(aw.entered_together([row(1, 600), row(2, 603)]), {key(1), key(2)})
        self.assertEqual(aw.entered_together([row(1, 600), row(2, 604)]), set())

    def test_one_place_or_two_inspectors_is_not_a_batch(self):
        same = {"Address": "101 EXAMPLE ST", "X": row(1, 600)["X"]}
        self.assertEqual(aw.entered_together([row(1, 600), row(2, 601, **same)]), set())
        self.assertEqual(aw.entered_together([row(1, 600), row(2, 601, "STEST")]), set())

    def test_a_cancelled_stop_makes_no_batch(self):
        self.assertEqual(aw.entered_together([row(1, 600), row(2, 601, Status="Cancelled")]), set())


class EvaluateTests(unittest.TestCase):
    def test_every_saved_stop_is_counted_once(self):
        stops = {n: saved(PLAN, UPDATE) for n in range(1, 7)}
        stops[5] = saved((700, 690, 710, 690, "plan"))                    # saved after its result
        stops[7] = stops[8] = saved(PLAN, UPDATE)
        rows = [row(1, 640), row(2, 660, Status="Cancelled"), row(3, 680, CompletedClock="soon"), row(5, 660),
                row(6, 700), row(7, 800), row(8, 801), row(9, 850)]       # 4 has no row, 9 was never saved
        report = aw.evaluate([(DAY, history(stops), rows)])
        self.assertEqual(report["counts"], {"saved_stops": 8, "called_off": 1, "result_set_aside": 1, "no_result": 1,
                                            "only_saved_after_the_result": 1, "measured": 4, "entered_together": 2,
                                            "results_without_a_saved_forecast": 1})
        self.assertEqual(report["plan_and_progress_on_the_same_stops"]["plan"]["n"], 2)
        self.assertEqual(report["the_same_with_results_entered_together"]["plan"]["n"], 4)
        self.assertEqual(report["last_window_shown"]["all"]["n"], 2)

    def test_a_day_with_only_results_entered_together_is_not_compared(self):
        report = aw.evaluate([(DAY, history({1: saved(PLAN, UPDATE), 2: saved(PLAN, UPDATE)}), [row(1, 640), row(2, 641)])])
        self.assertEqual((report["counts"]["measured"], report["days_compared"], report["days_progress_was_closer"]), (2, 0, 0))

    def test_plan_and_progress_are_compared_on_the_same_stops(self):
        stops = {1: saved(PLAN, UPDATE), 2: saved(PLAN), 3: saved(UPDATE)}
        report = aw.evaluate([(DAY, history(stops), [row(1, 640), row(2, 700), row(3, 760)])])
        both = report["plan_and_progress_on_the_same_stops"]
        self.assertEqual((both["plan"]["n"], both["plan"]["median_error"], both["plan"]["inside"]), (1, -40, 0))
        self.assertEqual((both["progress"]["n"], both["progress"]["median_error"], both["progress"]["inside"]), (1, 0, 1))
        self.assertEqual({k: v["n"] for k, v in report["last_window_shown"]["by_basis"].items()}, {"plan": 1, "progress": 2})
        self.assertEqual({k: v["n"] for k, v in report["last_window_shown"]["by_time_before_the_result"].items()},
                         {"1 to 2 hours before": 1, "2 to 4 hours before": 1, "over 4 hours before": 1})
        self.assertEqual({k: v["n"] for k, v in report["last_window_shown"]["by_projected_time"].items()}, {"9 to 11 AM": 3})

    def test_a_day_with_two_models_belongs_to_neither(self):
        days = [(DAY, history({1: saved(PLAN)}, "street-1"), [row(1, 640)]),
                ("2099-03-05", history({1: saved(PLAN)}, aw.MIXED, "2099-03-05"), [row(1, 640, day="2099-03-05")])]
        report = aw.evaluate(days)
        self.assertEqual((list(report["by_model"]), report["days_with_mixed_models"]), (["street-1"], 1))
        self.assertEqual(report["last_window_shown"]["all"]["n"], 2)

    def test_the_mixed_label_is_the_one_the_history_writes(self):
        with open(os.path.join(ROOT, "arrival_accuracy.py"), encoding="utf-8") as fh:
            self.assertIn('"%s"' % aw.MIXED, fh.read())

    def test_the_report_names_no_one(self):
        text = json.dumps(aw.evaluate(many(1, 3, 5)))
        for private in ("INSP1", "BLDNRC", "EXAMPLE ST", "99SYN", "3900001", "2099-03-02"):
            self.assertNotIn(private, text)


class ReadingTests(unittest.TestCase):
    def test_too_little_says_only_that(self):
        for days, stops in ((4, 60), (5, 39)):
            got = aw.evaluate(many(days, stops, 5))["reading"]
            self.assertEqual(len(got), 1)
            self.assertTrue(got[0].startswith("Not enough evidence"), got)

    def test_enough_and_clearly_closer(self):
        got = aw.evaluate(many(5, 40, 5))["reading"]
        self.assertIn("closer than the plan by 15.0 minutes (median), on 5 of 5 days", got[0])
        self.assertIn("calibrate", got[-1])

    def test_further_off_and_no_difference(self):
        self.assertIn("further off than the plan by 20.0", aw.evaluate(many(5, 40, 40))["reading"][0])
        self.assertIn("No clear difference", aw.evaluate(many(5, 40, 19))["reading"][0])

    def test_wider_windows_are_named(self):
        days = many(5, 40, 19, 60)
        for _day, saved_day, _rows in days:                       # the plan misses, by the same 20 minutes
            for record in saved_day["stops"].values():
                record["first"][2] = record["first"][0] + 5
        self.assertIn("also 85 minutes wider", " ".join(aw.evaluate(days)["reading"]))


class CommandTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder, self.said = temp.name, []
        self.days = many(4, 2, 5)
        self.rows = {day: rows for day, _h, rows in self.days}
        store = acc.SnapshotStore(os.path.join(self.folder, "history"))
        for _day, saved_day, _rows in self.days[:3]:
            store.save(saved_day)
        self.approvals = aa.approve(aa.empty_approvals(), self.rows, "2099-04-01T08:00:00")
        aa.save_approvals(self.folder, self.approvals)

    def run_tool(self, *extra, reader=None):
        return aw.main(["--history", os.path.join(self.folder, "history"), "--folder", self.folder] + list(extra),
                       reader=reader or self.rows.__getitem__, out=self.said.append)

    def test_nothing_is_read_without_live(self):
        def never(_day):
            raise AssertionError("read")
        self.assertEqual(self.run_tool(reader=never), 1)

    def test_only_unchanged_approved_days_count(self):
        third = self.days[2][0]
        self.rows[third] = self.rows[third][:1]                   # Accela changed after approval
        path = os.path.join(self.folder, "report.json")
        self.assertEqual(self.run_tool("--live", "--out", path), 0)
        with open(path, encoding="utf-8") as fh:
            report = json.load(fh)
        self.assertEqual((report["days"], report["counts"]["measured"]), (2, 4))
        self.assertEqual(report["days_left_out"], {"not saved here": 1, "changed since approval": 1, "could not be read": 0})

    def test_an_excluded_day_is_not_read(self):
        self.approvals["excluded"][self.days[0][0]] = ""
        aa.save_approvals(self.folder, self.approvals)
        asked = []
        self.assertEqual(self.run_tool("--live", reader=lambda day: asked.append(day) or self.rows[day]), 0)
        self.assertEqual(asked, [self.days[1][0], self.days[2][0]])

    def test_a_failed_read_is_counted_and_not_quoted(self):
        def broken(_day):
            raise RuntimeError("secret-host")
        self.assertEqual(self.run_tool("--live", reader=broken), 1)
        self.assertIn('"could not be read": 3', self.said[-1])
        self.assertNotIn("secret-host", " ".join(self.said))

    def test_no_history_folder_reads_nothing(self):
        self.assertEqual(aw.main(["--history", os.path.join(self.folder, "none"), "--folder", self.folder, "--live"],
                                 reader=self.rows.__getitem__, out=self.said.append), 1)
        self.assertIn("No approved day has saved forecasts here", self.said[-1])


if __name__ == "__main__":
    unittest.main()
