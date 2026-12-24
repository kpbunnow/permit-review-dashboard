"""tools/arrival_windows.py (TRIAL-114): saved windows against entered results.
Synthetic days only; the expected numbers are worked out by hand."""
import no_city; no_city.on()  # no test may reach a city server
import itertools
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


def together(rows):
    return {k for k, r in aw.day_results(rows).items() if r["together"]}


class TogetherTests(unittest.TestCase):
    def test_the_whole_batch_also_the_part_of_one_minute(self):
        self.assertEqual(together([row(1, 960), row(2, 960), row(3, 962), row(4, 990)]), {key(1), key(2), key(3)})
        self.assertEqual(together([row(1, 960), row(2, 960)]), {key(1), key(2)})
        same = {"Address": "101 EXAMPLE ST", "X": row(1, 960)["X"]}
        self.assertEqual(together([row(1, 960), row(2, 961, **same), row(3, 962)]), {key(1), key(2), key(3)}, "the other place comes third")

    def test_one_minute_at_two_places_without_an_inspector_stays_set_aside(self):
        rows = [row(1, 960, ""), row(2, 960, ""), row(3, 700, "")]
        self.assertEqual(list(aw.day_results(rows)), [key(3)])
        report = aw.evaluate([(DAY, history({n: saved(PLAN, UPDATE) for n in (1, 2, 3)}), rows)])
        self.assertEqual((report["counts"]["result_set_aside"], report["counts"]["measured_visits"]), (2, 1))

    def test_a_visit_is_one_place_until_the_inspector_moves_on(self):
        same = {"Address": "101 EXAMPLE ST", "X": row(1, 600)["X"]}
        found = aw.day_results([row(1, 600), row(2, 640, **same), row(3, 700), row(4, 760, **same), row(5, 640, "STEST", **same)])
        visits = [found[key(n)]["visit"] for n in range(1, 6)]
        self.assertEqual(visits[0], visits[1])
        self.assertEqual(len(set(visits)), 4)

    def test_another_place_within_three_minutes(self):
        self.assertEqual(together([row(1, 600), row(2, 603)]), {key(1), key(2)})
        self.assertEqual(together([row(1, 600), row(2, 604)]), set())

    def test_one_place_or_two_inspectors_is_not_a_batch(self):
        same = {"Address": "101 EXAMPLE ST", "X": row(1, 600)["X"]}
        self.assertEqual(together([row(1, 600), row(2, 601, **same)]), set())
        self.assertEqual(together([row(1, 600), row(2, 601, "STEST")]), set())

    def test_a_cancelled_stop_makes_no_batch(self):
        self.assertEqual(together([row(1, 600), row(2, 601, Status="Cancelled")]), set())


class EvaluateTests(unittest.TestCase):
    def test_every_saved_stop_is_counted_once(self):
        stops = {n: saved(PLAN, UPDATE) for n in range(1, 13)}
        stops[5] = saved((700, 690, 710, 690, "plan"))                    # saved after its result
        del stops[9]
        place = {"Address": "106 EXAMPLE ST", "X": row(6, 700)["X"]}
        rows = [row(1, 640), row(2, 660, Status="Cancelled"), row(3, 680, CompletedClock="soon"), row(5, 660),
                row(6, 700), row(10, 701, **place), row(11, 720, **place),           # one visit of three inspections
                row(7, 800), row(8, 800), row(12, 802), row(9, 850)]                 # a batch; 4 has no row, 9 was never saved
        report = aw.evaluate([(DAY, history(stops), rows)])
        counts = report["counts"]
        self.assertEqual(counts, {"saved_stops": 11, "called_off": 1, "result_set_aside": 1, "no_result": 1,
                                  "only_saved_after_the_result": 1, "measured_visits": 2, "same_visit_as_another": 2,
                                  "entered_together": 3, "results_without_a_saved_forecast": 1})
        self.assertEqual(sum(counts.values()) - counts["saved_stops"] - counts["results_without_a_saved_forecast"], counts["saved_stops"])
        self.assertEqual(report["plan_and_progress_on_the_same_stops"]["plan"]["n"], 2)
        self.assertEqual(report["the_same_with_results_entered_together"]["plan"]["n"], 5)
        self.assertEqual(report["last_window_shown"]["all"]["n"], 2)

    def test_a_day_with_only_results_entered_together_is_not_compared(self):
        report = aw.evaluate([(DAY, history({1: saved(PLAN, UPDATE), 2: saved(PLAN, UPDATE)}), [row(1, 640), row(2, 641)])])
        self.assertEqual((report["counts"]["entered_together"], report["days_compared"], report["inspectors_compared"]), (2, 0, 0))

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

    def test_few_inspectors_are_too_few(self):
        for people, enough in ((2, False), (3, True)):
            days = many(5, 40, 5)
            for _day, saved_day, rows in days:
                for n, r in enumerate(rows):
                    r["InspectorId"] = "INSP%d" % (n % people)
                    hour, minute = divmod(480 + 10 * n, 60)                 # ten minutes apart: no batch
                    r.update(CompletedClock="%d:%02d" % ((hour - 1) % 12 + 1, minute), CompletedAmPm="PM" if hour >= 12 else "AM")
                    saved_day["stops"][key(n + 1)] = saved((480 + 10 * n, 470, 900, 420, "plan"), (480 + 10 * n, 470, 900, 421, "progress"))
            report = aw.evaluate(days)
            self.assertEqual((report["inspectors_compared"], report["plan_and_progress_on_the_same_stops"]["plan"]["n"]), (people, 200))
            self.assertEqual(not report["reading"][0].startswith("Not enough evidence"), enough)

    @staticmethod
    def verdict(plan, progress, closer=5, further=None):
        """Each (median error, share inside, median width)."""
        names = ("median_absolute_error", "inside", "median_width")
        if further is None:                              # as the errors say, on every day
            closer, further = (0, closer) if progress[0] > plan[0] else (closer, 0)
        return aw._verdict(dict(zip(names, plan)), dict(zip(names, progress)), closer, further, 5)

    def test_every_combination_in_both_directions(self):
        """The rule, by hand. A side is better when it is clearly ahead somewhere and nowhere
        behind; an error that does not hold on most days cannot earn that by itself."""
        base, step = (20, .75, 60), ((-5, 0, 5), (.1, 0, -.1), (-20, 0, 20))        # progress ahead, equal, behind
        for error, inside, width in itertools.product((1, 0, -1), repeat=3):
            progress = tuple(base[m] + step[m][1 - g] for m, g in enumerate((error, inside, width)))
            for most in (True, False):
                days = (4 if most else 2) if error else 0
                got = self.verdict(base, progress, *((days, 5 - days) if error > 0 else (5 - days, days) if error else (0, 0)))
                signs = {g for g in (error, inside, width) if g}
                earned = inside or width or most
                want = "Mixed" if len(signs) == 2 else "No clear" if not signs or not earned else \
                    "Progress windows were better" if signs == {1} else "Plan windows were better"
                self.assertTrue(got.startswith(want), (error, inside, width, most, got))

    def test_an_error_of_few_days_still_counts_against_the_other_side(self):
        """Days of 90, 90, 8, 8 and 8 visits: progress is far closer on the two large
        ones, and its windows are wider."""
        days = many(2, 90, 5, 40) + [(day, saved_day, rows) for day, saved_day, rows in many(5, 8, 25, 40)[2:]]
        report = aw.evaluate(days)
        self.assertEqual((report["days_progress_was_closer"], report["days_plan_was_closer"]), (2, 3))
        self.assertTrue(report["reading"][0].startswith("Mixed"), report["reading"][0])

    def test_better_only_when_nothing_is_clearly_worse(self):
        base = (20, .75, 60)
        for progress, want in (((20, .75, 60), "No clear"), ((10, .75, 60), "Progress windows"), ((30, .75, 60), "Plan windows"),
                               ((10, .75, 180), "Mixed"), ((10, .70, 60), "Mixed"), ((20, .45, 60), "Plan windows"), ((30, .95, 60), "Mixed"),
                               ((20, .95, 60), "Progress windows"), ((20, .75, 45), "Progress windows"), ((20, .95, 75), "Mixed"),
                               ((18.1, .799, 74), "No clear"), ((18, .701, 74), "Progress windows"), ((22, .75, 60), "Plan windows")):
            self.assertTrue(self.verdict(base, progress).startswith(want), (progress, self.verdict(base, progress)))

    def test_the_three_numbers_and_the_margins_are_always_given(self):
        self.assertIn("median error 20.0 and 10.0 minutes, inside the window 75.0% and 80.0%, median width 60 and 180 minutes",
                      self.verdict((20, .75, 60), (10, .8, 180)))
        self.assertEqual(aw.evaluate([])["clear_difference"], {"error_minutes": 2, "share_inside": .05, "width_minutes": 15})

    def test_a_smaller_error_on_few_days_is_no_clear_difference(self):
        self.assertTrue(self.verdict((20, .75, 60), (10, .75, 60), closer=2, further=3).startswith("No clear"))

    def test_the_whole_way_from_days_to_words(self):
        got = aw.evaluate(many(5, 40, 5))["reading"]
        self.assertTrue(got[0].startswith("Progress windows were better. Plan, then progress: median error 20.0 and 5.0"), got)
        self.assertIn("closer on 5 and the plan on 0 of 5 days", got[0])
        self.assertIn("calibrate", got[-1])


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
        self.assertEqual((report["days"], report["counts"]["measured_visits"]), (2, 4))
        self.assertEqual(report["days_left_out"], {"not saved here": 1, "saved file unreadable": 0, "changed since approval": 1, "could not be read": 0})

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

    def test_a_damaged_saved_day_is_named_as_that(self):
        with open(os.path.join(self.folder, "history", self.days[0][0] + ".json"), "w", encoding="utf-8") as fh:
            fh.write("{")
        self.assertEqual(self.run_tool("--live"), 0)
        self.assertIn('"saved file unreadable": 1', " ".join(self.said))
        self.assertIn('"not saved here": 1', " ".join(self.said))

    def test_a_mistyped_folder_is_named_and_nothing_is_read(self):
        there, wrong = os.path.join(self.folder, "history"), os.path.join(self.folder, "none")
        for history_folder, folder, name in ((wrong, self.folder, "--history"), (there, wrong, "--folder")):
            self.assertEqual(aw.main(["--history", history_folder, "--folder", folder, "--live"], reader=None, out=self.said.append), 1)
            self.assertIn("given with %s does not exist" % name, self.said[-1])

    def test_a_file_that_cannot_be_written_is_a_message(self):
        self.assertEqual(self.run_tool("--live", "--out", os.path.join(self.folder, "none", "report.json")), 1)
        self.assertIn("could not be written", self.said[-1])
        self.assertIn('"measured_visits"', " ".join(self.said), "the report is on the screen all the same")


if __name__ == "__main__":
    unittest.main()
