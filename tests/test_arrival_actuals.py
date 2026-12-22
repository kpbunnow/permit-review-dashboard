"""Completed-inspection actuals (6.73): time reading, the maintainer's
suspect-entry review, and the approvals that decide which days may train the
arrival model (arrival_actuals.py, arrival_admin.py). Synthetic values only;
nothing reaches a database."""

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
import arrival_actuals as aa  # noqa: E402
import arrival_admin  # noqa: E402


def row(n, clock="10:35", am_pm="AM", inspector="BIZAA", day="2026-12-11", **over):
    base = {"Agency": "MADISON", "AccelaID1": "26SYN", "AccelaID2": "00000", "AccelaID3": "%05d" % n,
            "InspectionId": str(3900000 + n), "RecordID": "SYN-2026-%05d" % n, "CompletedDate": day,
            "CompletedClock": clock, "CompletedAmPm": am_pm, "InspectorId": inspector,
            "InspectionType": "Final", "RecordType": "Building", "InspectionCategory": "Residential",
            "Status": "Approved", "ResultType": "APPROVED", "ScheduledDate": day, "RouteOrder": str(n),
            "Address": "%d EXAMPLE ST" % (100 + n), "X": "810000.00", "Y": "480000.00"}
    base.update(over)
    return base


class TimeTests(unittest.TestCase):
    def test_clock_and_am_pm_as_accela_keeps_them(self):
        self.assertEqual(aa.parse_minutes("10:35", "AM"), 635)
        self.assertEqual(aa.parse_minutes("1035", "AM"), 635)
        self.assertEqual(aa.parse_minutes("12:05", "PM"), 725)
        self.assertEqual(aa.parse_minutes("12:05", "AM"), 5)
        self.assertEqual(aa.parse_minutes("1:15", "PM"), 795)
        self.assertEqual(aa.parse_minutes(None, "2:40 PM"), 880)    # T1 alone (the report's rule)
        self.assertEqual(aa.parse_minutes("14:40", None), 880)       # unambiguous 24-hour time

    def test_never_guesses(self):
        for clock, half in (("9:30", None), ("", ""), (None, None), ("13:10", "PM"), ("10:75", "AM"),
                            ("ten", "AM"), ("0:30", "AM")):
            self.assertIsNone(aa.parse_minutes(clock, half), (clock, half))


class TrainingStopTests(unittest.TestCase):
    def test_choice_b_leaves_out_entry_time_stops_even_on_approved_days(self):
        kept, skipped = aa.training_stops([
            row(1, "9:40"),
            row(2, "10:20", day="2026-11-15", ScheduledDate="2026-11-13"),   # dated the day it was entered
            row(3, "1:05", "PM", RouteOrder=""),                              # added during the day: kept
            row(4, "10:50", ScheduledDate=""),                                # no scheduled day: kept
            row(5, "2:15", "AM"),
            row(6, "9:30", None),
            row(7, "11:30", Status="Cancelled"),
            row(8, "4:04", "PM", RouteOrder="", X="811000.00"),               # one minute, sites apart
            row(9, "4:04", "PM", RouteOrder="", X="813000.00"),
            row(10, "3:20", "PM", X="810100.00"), row(11, "3:20", "PM"),     # one minute, one visit: kept
        ])
        self.assertEqual([s["inspection"] for s in kept], ["3900001", "3900003", "3900004", "3900010", "3900011"])
        self.assertEqual(skipped, {"date_not_scheduled": 1, "am_pm": 1, "time_unreadable": 1,
                                   "cancelled": 1, "same_time_apart": 2})
        self.assertTrue(all(aa.SKIP_REASONS[r] for r in skipped))


class FingerprintTests(unittest.TestCase):
    def test_order_does_not_matter_but_times_dates_and_inspectors_do(self):
        rows = [row(1), row(2, "11:10")]
        base = aa.fingerprint(rows)
        self.assertEqual(aa.fingerprint(list(reversed(rows))), base)
        self.assertNotEqual(aa.fingerprint([row(1), row(2, "11:10", "PM")]), base)       # AM/PM fixed
        self.assertNotEqual(aa.fingerprint([row(1), row(2, "11:11")]), base)             # time corrected
        self.assertNotEqual(aa.fingerprint([row(1)]), base)                              # moved to another day
        self.assertNotEqual(aa.fingerprint([row(1), row(2, "11:10", inspector="BIZBB")]), base)
        self.assertEqual(aa.fingerprint([row(1), row(2, "11:10", ResultType="DENIED")]), base)
        self.assertEqual(aa.fingerprint([])[0], 0)


class ReviewTests(unittest.TestCase):
    def flags(self, rows):
        return {s["inspection"]: names for s, names in aa.review(rows)}

    def test_a_clean_day_has_nothing_to_check(self):
        self.assertEqual(aa.review([row(1, "9:40"), row(2, "10:20"), row(3, "11:05")]), [])

    def test_each_rule(self):
        found = self.flags([
            row(1, "2:15", "AM"),                                   # AM for PM
            row(2, "9:30", "PM"),                                   # PM for AM
            row(3, "6:40", "AM"),                                   # early
            row(4, "9:30", None),                                   # unreadable
            row(5, "10:00", ScheduledDate="2026-12-10"),            # wrong result date
            row(6, "10:30", Status="Cancelled"),
        ])
        self.assertEqual(found["3900001"], ["am_pm"])
        self.assertEqual(found["3900002"], ["am_pm"])
        self.assertEqual(found["3900003"], ["early_or_late"])
        self.assertEqual(found["3900004"], ["time_unreadable"])
        self.assertIn("date_not_scheduled", found["3900005"])
        self.assertIn("cancelled", found["3900006"])

    def test_same_time_and_long_gap_per_inspector(self):
        found = self.flags([row(1, "9:40"), row(2, "9:40", X="812000.00"),   # two sites, one minute
                            row(3, "1:30", "PM")])                   # 230 minutes later
        self.assertEqual(found["3900001"], ["same_time"])
        self.assertEqual(found["3900002"], ["same_time"])
        self.assertEqual(found["3900003"], ["long_gap"])
        # The same minute at the same address (two inspections, one visit) is fine.
        self.assertEqual(self.flags([row(1, "9:40", Address="1 EXAMPLE ST"), row(2, "9:40", Address="1 EXAMPLE ST")]), {})
        # Within 500 feet is one visit (two permits next door); farther is not.
        self.assertEqual(self.flags([row(1, "9:40", X="810000.00"), row(2, "9:40", X="810450.00")]), {})
        self.assertEqual(set(self.flags([row(1, "9:40", X="810000.00"), row(2, "9:40", X="810600.00")])),
                         {"3900001", "3900002"})
        # Recorded order different from the route order is normal (diversions,
        # added inspections): never flagged.
        rows = [row(n, "%d:%02d" % (9 + (n * 15) // 60, (n * 15) % 60), RouteOrder=str(o))
                for n, o in ((1, 1), (2, 2), (3, 6), (4, 3), (5, 4), (6, 5))]
        self.assertEqual(self.flags(rows), {})
        # Different inspectors never compare.
        self.assertEqual(self.flags([row(1, "9:40"), row(2, "9:40", inspector="BIZBB")]), {})

    def test_every_flag_has_wording(self):
        self.assertTrue(all(aa.FLAGS[name] for name in aa.FLAGS))


class ApprovalTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_nothing_is_approved_until_the_maintainer_says_where_checking_starts(self):
        data = aa.load_approvals(self.folder)
        self.assertEqual(data, aa.empty_approvals())
        with self.assertRaises(aa.ApprovalError):
            aa.approval_range(data, "2026-12-11", None, "2026-12-13")
        self.assertEqual(aa.approval_range(data, "2026-12-11", "2026-12-09", "2026-12-15"),
                         ["2026-12-09", "2026-12-10", "2026-12-11"])

    def test_only_past_days(self):
        with self.assertRaises(aa.ApprovalError):
            aa.approval_range(aa.empty_approvals(), "2026-12-13", "2026-12-12", "2026-12-13")

    def test_city_holidays(self):
        self.assertEqual(sorted(aa.city_holidays(2026)), [
            "2026-01-01", "2026-01-19", "2026-05-25", "2026-06-19", "2026-09-07",
            "2026-11-26", "2026-11-27", "2026-12-24", "2026-12-25", "2026-12-31"])
        self.assertIn("2023-01-02", aa.city_holidays(2023))        # Sunday New Year's -> Monday
        self.assertNotIn("2026-07-03", aa.city_holidays(2026))     # Saturday July 4 closes nothing
        self.assertEqual(aa.next_working_day("2026-12-23"), "2026-12-28")
        self.assertEqual(aa.previous_working_day("2026-12-28"), "2026-12-23")

    def test_city_holidays_fixture_is_current(self):
        # tests/js/dashboard.test.js holds the page's cityHolidays() to this file.
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures",
                               "city_holidays.json"), encoding="utf-8") as f:
            years = json.load(f)["years"]
        self.assertEqual(years, {str(y): sorted(aa.city_holidays(y)) for y in range(2020, 2046)})

    def test_a_day_waits_for_its_next_working_day(self):
        # Friday 2026-12-11: its results are often entered Monday 12-14.
        self.assertEqual(aa.next_working_day("2026-12-11"), "2026-12-14")
        self.assertEqual(aa.next_working_day("2026-12-09"), "2026-12-10")
        with self.assertRaises(aa.ApprovalError) as caught:
            aa.approval_range(aa.empty_approvals(), "2026-12-11", "2026-12-11", "2026-12-14")
        self.assertIn("2026-12-14", str(caught.exception))
        self.assertEqual(aa.approval_range(aa.empty_approvals(), "2026-12-11", "2026-12-11", "2026-12-15"),
                         ["2026-12-11"])
        self.assertEqual(aa.approval_range(aa.empty_approvals(), "2026-12-11", "2026-12-11", "2026-12-13",
                                           recent=True), ["2026-12-11"])

    def test_approve_save_load_and_continue_from_checked_through(self):
        data = aa.approve(aa.empty_approvals(), {"2026-12-10": [row(1)], "2026-12-11": [row(2), row(3)]},
                          "2026-12-13T15:00:00Z")
        aa.save_approvals(self.folder, data)
        again = aa.load_approvals(self.folder)
        self.assertEqual(again["checked_through"], "2026-12-11")
        self.assertEqual(again["days"]["2026-12-11"]["rows"], 2)
        self.assertEqual(aa.approval_range(again, "2026-12-12", None, "2026-12-15"), ["2026-12-12"])
        self.assertFalse(os.path.exists(aa.approvals_path(self.folder) + ".new"))
        with open(aa.approvals_path(self.folder), encoding="utf-8") as fh:
            text = fh.read()
        self.assertNotIn("SYN-", text)              # dates, counts and fingerprints only
        self.assertNotIn("EXAMPLE", text)

    def test_a_gap_inside_the_checked_range_is_refused(self):
        data = aa.approve(aa.empty_approvals(), {"2026-12-09": []}, "t")
        with self.assertRaises(aa.ApprovalError):
            aa.approve(data, {"2026-12-11": []}, "t")

    def test_a_day_changed_after_approval_is_refused_until_approved_again(self):
        data = aa.approve(aa.empty_approvals(), {"2026-12-11": [row(1), row(2, "11:10")]}, "t")
        self.assertEqual(aa.day_state(data, "2026-12-11", [row(2, "11:10"), row(1)]), "usable")
        self.assertEqual(aa.day_state(data, "2026-12-11", [row(1), row(2, "11:10", "PM")]), "changed")
        self.assertEqual(aa.day_state(data, "2026-12-12"), "not_approved")
        data = aa.approve(data, {"2026-12-11": [row(1), row(2, "11:10", "PM")]}, "t2")   # re-approved
        self.assertEqual(aa.day_state(data, "2026-12-11", [row(1), row(2, "11:10", "PM")]), "usable")
        self.assertEqual(data["checked_through"], "2026-12-11")

    def test_excluded_days_never_train(self):
        data = aa.approve(aa.empty_approvals(), {"2026-12-10": [row(1)], "2026-12-11": [row(2)]}, "t")
        data = aa.exclude(data, "2026-12-10", "  staff   training day ")
        self.assertEqual(data["excluded"]["2026-12-10"], "staff training day")
        self.assertEqual(aa.day_state(data, "2026-12-10", [row(1)]), "excluded")
        self.assertEqual(aa.training_days(data), ["2026-12-11"])
        data = aa.include(data, "2026-12-10")
        self.assertEqual(aa.training_days(data), ["2026-12-10", "2026-12-11"])
        with self.assertRaises(aa.ApprovalError):
            aa.include(data, "2026-12-10")
        with self.assertRaises(aa.ApprovalError):
            aa.exclude(data, "2026-12-10", "x" * (aa.NOTE_MAX_CHARS + 1))

    def test_a_damaged_file_is_refused_never_widened(self):
        good = aa.approve(aa.empty_approvals(), {"2026-12-11": [row(1)]}, "t")
        bad_cases = []
        for mutate in (lambda d: d.update(extra=1),
                       lambda d: d.update(checked_through="2026-12-01"),       # a day after it
                       lambda d: d["days"]["2026-12-11"].update(rows=True),
                       lambda d: d["days"]["2026-12-11"].update(fingerprint="abc"),
                       lambda d: d.update(format="Other")):
            d = json.loads(json.dumps(good))
            mutate(d)
            bad_cases.append(d)
        for d in bad_cases:
            with open(aa.approvals_path(self.folder), "w", encoding="utf-8") as fh:
                json.dump(d, fh)
            with self.assertRaises(aa.ApprovalError):
                aa.load_approvals(self.folder)
        with open(aa.approvals_path(self.folder), "w", encoding="utf-8") as fh:
            fh.write("{not json")
        with self.assertRaises(aa.ApprovalError):
            aa.load_approvals(self.folder)


class CommandTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.days = {"2026-12-10": [row(1, day="2026-12-10")],
                     "2026-12-11": [row(2), row(3, "2:15", "AM")]}

    def tearDown(self):
        self.tmp.cleanup()

    def run_cmd(self, *argv):
        out = io.StringIO()
        with redirect_stdout(out):
            code = arrival_admin.main(list(argv), reader=lambda d: self.days.get(d, []), today="2026-12-15")
        return code, out.getvalue()

    def test_review_approve_status_and_recheck(self):
        code, text = self.run_cmd("review", "2026-12-11")
        self.assertEqual(code, 0)
        self.assertIn("2 completed inspections, 1 to check", text)
        self.assertIn("Training would use 1 of them; leave out 1 the time looks like an AM/PM slip", text)
        self.assertNotIn("no route order", text)
        self.days["2026-12-11"].append(row(4, "9:00", RouteOrder="", RecordType="Zoning", inspector="ZNZAA"))
        self.days["2026-12-11"].append(row(5, "11:00", X="812000.00"))
        self.days["2026-12-11"].append(row(6, "11:00"))
        code, text = self.run_cmd("review", "2026-12-11")
        self.assertIn("(no route order; kept), by inspector and record type: ZNZAA Zoning 1", text)
        self.assertIn("same time (2,000 ft apart)", text)
        del self.days["2026-12-11"][2:]
        self.assertIn("AM/PM slip", text)
        code, text = self.run_cmd("approve", "--folder", self.tmp.name, "--from", "2026-12-10", "--through", "2026-12-11")
        self.assertEqual(code, 0)
        self.assertIn("checked through 2026-12-11", text)
        code, text = self.run_cmd("status", "--folder", self.tmp.name, "--recheck")
        self.assertIn("0 need reapproval", text)
        self.days["2026-12-11"][1]["CompletedAmPm"] = "PM"                # corrected in Accela afterwards
        code, text = self.run_cmd("status", "--folder", self.tmp.name, "--recheck")
        self.assertIn("1 need reapproval", text)
        self.assertIn("changed 2026-12-11", text)

    def test_errors_say_what_to_do(self):
        code, text = self.run_cmd("approve", "--folder", self.tmp.name, "--through", "2026-12-11")
        self.assertEqual(code, 2)
        self.assertIn("--from", text)
        code, text = self.run_cmd("approve", "--folder", os.path.join(self.tmp.name, "missing"),
                                  "--from", "2026-12-11", "--through", "2026-12-11")
        self.assertEqual(code, 2)
        self.assertIn("does not exist", text)
        self.assertIn("Nothing was saved", text)
        self.assertNotIn("inspections,", text)          # refused before reading any day
        code, text = self.run_cmd("review", "12/11/2026")
        self.assertEqual(code, 2)


if __name__ == "__main__":
    unittest.main()
