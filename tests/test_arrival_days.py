"""DV6: repeated reads through one day, and days beside a weekend clock
change or a city closure (tools/make_arrival_cases.py, day_reads).

Each read's expectations are written by hand from the documented rules and
the hand-written model. The reads of a sequence go through one runtime, as
a page left open makes them: ROUTE_DAY_SQL and INSPECTION_ACTUALS_SQL on
SQLite, the server's reader, today's answer and the earlier-day review.
Synthetic data only; no model is trained, published or activated.
"""

import datetime
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import arrival_accuracy  # noqa: E402
import arrival_service  # noqa: E402
import make_arrival_cases as mk  # noqa: E402


def board(today):
    """What a read's board says, in the shape of its expectations."""
    ids = dict((s["key"], s["inspection_id"]) for s in today["stops"])
    stops = {}
    for s in today["stops"]:
        stops[s["inspection_id"]] = mk.shown((s["prediction"] or {}).get("projected"), s["progress"],
                                             (s["entered"] or {}).get("time"), s["flags"], s["reasons"])
    return {"day": today["date"], "stops": stops,
            "routes": dict((r["inspector_id"], [ids[k] for k in r["stops"]]) for r in today["routes"])}


def comparison(review):
    return {"date": review["date"], "inspectors": [i["inspector_id"] for i in review["inspectors"]],
            "rows": dict((r["inspection_id"], [r["result"], r["diff"], r["reason"]]) for r in review["rows"]),
            "unentered": dict((u["inspection_id"], (u["projected"] or {}).get("projected")) for u in review["unentered"])}


class ArrivalDaysTest(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        cls.sequences = mk.sequences()
        cls.answers = dict((name, mk.play(reads)) for name, reads in cls.sequences.items())

    def check(self, name, answers):
        for read, (today, review) in zip(self.sequences[name], answers):
            with self.subTest(read=read["id"], title=read["title"]):
                self.assertEqual(today["source"]["state"], "complete")
                got = board(today)
                for num, want in read["stops"].items():
                    if want["projected"] == mk.UNDECIDED:
                        got["stops"][num]["projected"] = mk.UNDECIDED
                self.assertEqual(got, dict((k, read[k]) for k in ("day", "stops", "routes")))
                self.assertEqual(today["counts"]["stops"], len(read["stops"]))
                self.assertEqual(today["unassigned"], [])
                self.assertEqual(comparison(review), read["review"])

    def test_each_read_of_a_changing_day_matches_by_hand(self):
        self.check("spring", self.answers["spring"])

    def test_days_beside_a_city_closure_match_by_hand(self):
        self.check("closure", self.answers["closure"])

    def test_cleared_orders_and_unreadable_times_match_by_hand(self):
        self.check("orders", self.answers["orders"])

    def test_the_stops_left_on_a_route_count_from_one(self):
        # D-10 (maintainer, 2026-12-22), for now.
        for name, answers in self.answers.items():
            for today, _review in answers:
                stops = dict((s["key"], s) for s in today["stops"])
                for r in today["routes"]:
                    left = [stops[k]["position"] for k in r["stops"] if "order_cleared" not in stops[k]["flags"]]
                    self.assertEqual(left, list(range(1, len(left) + 1)), (name, r["inspector_id"]))

    def test_without_the_results_no_time_starts_the_day_over(self):
        # The read of today's results fails. Routes with a cleared stop show
        # no times; the others keep their morning times.
        read = self.sequences["orders"][0]
        rt, patcher = mk.runtime(mk.answers([c.data() for c in read["cases"]], days=read["days"]),
                                 clock=mk.utc(read["at"]))

        def fail(_date):
            raise arrival_service.RouteError("unavailable", "synthetic failure")
        rt.route_source.fetch_actuals = fail
        try:
            today = json.loads(rt.predictions()[1])
        finally:
            patcher.stop()
        self.assertEqual(today["progress"]["state"], "unavailable")
        cleared = {s["inspector_id"] for s in today["stops"] if "order_cleared" in s["flags"]}
        self.assertEqual(cleared, {"BIO1", "BIO2", "BIO3", "BIO7", "BIO8", "BIO9", "BIO10", "BIO11", "BIO12"})
        for s in today["stops"]:
            got = (s["prediction"] or {}).get("projected")
            if s["inspector_id"] not in cleared:
                self.assertEqual(got, ("9:00 AM", "9:36 AM", "10:12 AM", "10:51 AM")[s["position"] - 1], s["key"])
                continue
            self.assertIsNone(got, s["key"])
            self.assertEqual(s["reasons"], [] if s["position"] is None else ["orders_cleared"], s["key"])

    def test_a_cancellation_never_triggers_the_new_rules(self):
        # Not decided (D-39): until it is, a cancelled inspection neither
        # removes a time as a cleared order (D-08) nor marks an earlier stop
        # as passed (D-09), on either board.
        def answers(order, day):
            out = []
            for n, site in enumerate(mk.ORDER_SITES, start=1):
                c = mk.Case(9500 + n, "D39-%d" % n, "stop %d" % n).site(site)
                if n == 3:
                    c.visit(9500 + n, "BIO1", order, day=day, status="Insp Cancelled", result="Cancelled", done=day,
                            clock="10:15", half="AM")
                elif n == 1:
                    c.visit(9500 + n, "BIO1", "1", day=day, status="Approved", result="Approved", done=day,
                            clock="9:10", half="AM")
                else:
                    c.visit(9500 + n, "BIO1", str(n), day=day)
                out.append(c.data())
            return mk.answers(out, days=[mk.ORDER_DAY, mk.ORDER_PRIOR])
        for order in (None, "3"):
            with self.subTest(order=order):
                rt, patcher = mk.runtime(answers(order, mk.ORDER_DAY), clock=mk.utc("2099-04-15T18:00:00Z"))
                try:
                    stops = dict((s["inspection_id"], s) for s in json.loads(rt.predictions()[1])["stops"])
                finally:
                    patcher.stop()
                self.assertEqual([stops[k]["progress"] for k in ("9501", "9502", "9504")], ["done", "updated", "updated"])
                self.assertTrue(all(s["prediction"] for k, s in stops.items() if k != "9503"))
                self.assertFalse(any("orders_cleared" in s["reasons"] for s in stops.values()))
                rt, patcher = mk.runtime(answers(order, mk.ORDER_PRIOR), clock=mk.utc("2099-04-15T18:00:00Z"))
                try:
                    review = json.loads(rt.review()[1])
                finally:
                    patcher.stop()
                got = comparison(review)
                self.assertEqual(got["rows"]["9501"], ["within", 10, None])
                self.assertTrue(got["unentered"]["9502"] and got["unentered"]["9504"])

    def test_shuffled_loads_give_the_same_reads(self):
        extra = os.environ.get("ARRIVAL_CASE_SEED")
        for name, reads in self.sequences.items():
            for seed in [1, 2, 3] + ([int(extra)] if extra else []):
                self.assertEqual(mk.play(reads, seed=seed), self.answers[name], "%s seed %d" % (name, seed))

    def test_an_earlier_read_never_leaks_into_a_later_one(self):
        # Each read alone, in a new runtime, answers as it does in sequence;
        # and a result removed in Accela puts the morning plan back.
        reads, answers = self.sequences["spring"], self.answers["spring"]
        for read, want in zip(reads, answers):
            alone = mk.play([read])[0]
            # An unchanged comparison keeps the moment it was first worked out.
            alone[1]["calculated_at"] = want[1]["calculated_at"]
            self.assertEqual(alone, want, read["id"])
        back = dict(reads[0], at=reads[2]["at"])
        self.assertEqual(board(mk.play([reads[0], reads[2], back])[2][0]), board(answers[0][0]))

    def test_an_inspector_with_no_stops_has_no_route(self):
        first, second = self.answers["spring"][0][0], self.answers["spring"][1][0]
        self.assertIn("BIZTI", [r["inspector_id"] for r in first["routes"]])
        # Rescheduled away (BIZTI), or only ever a Zoning result (BIZOU).
        for who in ("BIZTI", "BIZOU"):
            self.assertNotIn(who, [r["inspector_id"] for r in second["routes"]])
            self.assertNotIn(who, [s["inspector_id"] for s in second["stops"]])
        # An inspector whose only result had no routed stop still has a
        # line in that day's comparison.
        friday = self.answers["spring"][0][1]
        line = [i for i in friday["inspectors"] if i["inspector_id"] == "BIZTI"][0]
        self.assertEqual((line["completed"], line["matched"], line["unentered"]), (1, 0, 0))

    def test_shown_times_are_scored_only_when_shown_before_the_result(self):
        # First shown at 8:00 AM: M1 9:00 (entered 9:10), M2 9:36 (10:40), M3
        # 10:12 (9:50), V2 9:36 (10:20), V3 10:12 (9:50): -10, -64, +22, -44,
        # +22. The 10:30 read moved M2 to 9:46 before its result (-54); it moved
        # M3 too, but after M3's 9:50, so M3's 8:00 time still counts.
        with tempfile.TemporaryDirectory() as folder:
            store = arrival_accuracy.SnapshotStore(os.path.join(folder, "arrival_history"))
            reads = self.sequences["spring"]
            mk.play(reads, history=store)
            saved = dict((k.rsplit("|", 1)[1], v) for k, v in store.load(mk.SPRING_MON)["stops"].items())
            self.assertEqual(saved["3102"]["first"][3], 8 * 60, "8:00 AM in daylight time")
            self.assertEqual(saved["3102"]["last"][3], 10 * 60 + 30)
            xml = mk.answers([c.data() for c in reads[2]["cases"]], days=reads[2]["days"])
            rt, patcher = mk.runtime(xml, clock=mk.utc(reads[2]["at"]))
            rt.history = store
            try:
                status, body = rt.accuracy()
            finally:
                patcher.stop()
        day = json.loads(body)["days"][0]
        self.assertEqual((status, day["date"], day["scored"]), (200, mk.SPRING_MON, 5))
        self.assertEqual((day["first"]["mae"], day["first"]["bias"]), (32.4, -14.8))
        self.assertEqual((day["last"]["mae"], day["last"]["bias"]), (30.4, -12.8))

    def test_the_clock_change_weekends(self):
        """Daylight time starts 2:00 AM Sunday 8 March 2099 and ends 2:00 AM
        Sunday 1 November: the day, its default earlier day and the minute a
        time was shown, on each side."""
        fri, mon = mk.SPRING_FRI, mk.SPRING_MON
        cases = [
            ("2099-03-06T14:00:00Z", fri, "2099-03-05", 480),               # Friday 8:00 AM, standard
            ("2099-03-08T07:59:00Z", "2099-03-08", fri, 119),              # Sunday 1:59 AM
            ("2099-03-08T08:00:00Z", "2099-03-08", fri, 180),              # one minute later, 3:00 AM
            ("2099-03-09T04:59:00Z", "2099-03-08", fri, 1439),             # Sunday 11:59 PM, daylight
            ("2099-03-09T05:00:00Z", mon, fri, 0),
            ("2099-03-09T13:00:00Z", mon, fri, 480),                       # Monday 8:00 AM, daylight
            ("2099-10-30T13:00:00Z", "2099-10-30", "2099-10-29", 480),     # Friday 8:00 AM, daylight
            ("2099-11-01T06:30:00Z", "2099-11-01", "2099-10-30", 90),      # Sunday 1:30 AM, and again
            ("2099-11-01T07:30:00Z", "2099-11-01", "2099-10-30", 90),
            ("2099-11-02T05:59:00Z", "2099-11-01", "2099-10-30", 1439),    # Sunday 11:59 PM, standard
            ("2099-11-02T06:00:00Z", "2099-11-02", "2099-10-30", 0),
            ("2099-11-02T14:00:00Z", "2099-11-02", "2099-10-30", 480),     # Monday 8:00 AM, standard
        ]
        for at, day, earlier, minute in cases:
            with self.subTest(at=at):
                rt, patcher = mk.runtime({}, clock=mk.utc(at))
                try:
                    self.assertEqual(json.loads(rt.predictions()[1])["date"], day)
                    self.assertEqual(json.loads(rt.review()[1])["date"], earlier)
                    self.assertEqual(rt._chicago_minutes(), minute)
                finally:
                    patcher.stop()

    def test_no_read_shares_an_id_with_a_case(self):
        # decision_replay --case would silently replay the case instead.
        ids = [r["id"] for r in mk.day_reads()] + [c.id for c in mk.hand_cases()]
        self.assertEqual(sorted(i for i in set(ids) if ids.count(i) > 1), [])

    def test_the_expected_days_are_the_calendar_days_named(self):
        names = {mk.SPRING_FRI: "Friday", mk.SPRING_MON: "Monday", mk.CLOSED_WED: "Wednesday",
                 mk.CLOSED_THU: "Thursday", mk.CLOSED_MON: "Monday", mk.CLOSED_TUE: "Tuesday"}
        for day, name in names.items():
            self.assertEqual(datetime.date.fromisoformat(day).strftime("%A"), name)
        for read in mk.day_reads():
            self.assertEqual(arrival_service.operational_date(mk.utc(read["at"])), read["day"])


if __name__ == "__main__":
    unittest.main()
