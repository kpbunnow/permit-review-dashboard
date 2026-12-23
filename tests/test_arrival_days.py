"""DV6: repeated reads through one day, and days beside a weekend clock
change or a city closure (tools/make_arrival_cases.py, day_reads).

Each read's expectations are written by hand from the documented rules and
the hand-written model. The reads of a sequence go through one runtime, as
a page left open makes them: ROUTE_DAY_SQL and INSPECTION_ACTUALS_SQL on
SQLite, the server's reader, today's answer and the earlier-day review.
Synthetic data only; no model is trained, published or activated.
"""

import no_city; no_city.on()  # no test may reach a city server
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
import arrival_actuals  # noqa: E402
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


# A stop listed without a time says why; a cleared order (D-23) reads as None.
def comparison(review):
    return {"date": review["date"], "inspectors": [i["inspector_id"] for i in review["inspectors"]],
            "rows": dict((r["inspection_id"], [r["result"], r["diff"], r["reason"]]) for r in review["rows"]),
            "unentered": dict((u["inspection_id"], (u["projected"] or {}).get("projected")) for u in review["unentered"])
                              | dict((u["inspection_id"], u["reason"]) for u in review.get("called_off", []))}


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
                self.assertEqual(board(today), dict((k, read[k]) for k in ("day", "stops", "routes")))
                self.assertEqual(today["counts"]["stops"], len(read["stops"]))
                self.assertEqual([k.rsplit("|", 1)[1] for k in today["unassigned"]], read.get("unassigned", []))
                self.assertEqual(comparison(review), read["review"])

    def test_each_read_of_a_changing_day_matches_by_hand(self):
        self.check("spring", self.answers["spring"])

    def test_days_beside_a_city_closure_match_by_hand(self):
        self.check("closure", self.answers["closure"])

    def test_cleared_orders_and_unreadable_times_match_by_hand(self):
        self.check("orders", self.answers["orders"])

    def test_the_stops_left_on_a_route_count_from_one(self):
        # D-10 (maintainer, 2026-12-22), for now. The cancelled and rescheduled
        # ones without a place come last, without a number (D-39).
        for name, answers in self.answers.items():
            for today, _review in answers:
                stops = dict((s["key"], s) for s in today["stops"])
                for r in today["routes"]:
                    left = [stops[k]["position"] for k in r["stops"] if "order_cleared" not in stops[k]["flags"]]
                    while left and left[-1] is None:
                        self.assertTrue({"cancelled", "rescheduled"} & set(stops[r["stops"][len(r["stops"]) - 1]]["flags"]))
                        left.pop()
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

    def small_route(self, results, sites=mk.ORDER_SITES):
        """(today's board, the earlier day's comparison) of one route
        (mk.ORDER_SITES: 9:00, 9:36, 10:12, 10:51), inspections 9501 to 9504,
        as each day's data. results: {stop number: visit options}."""
        out = []
        for day in (mk.ORDER_DAY, mk.ORDER_PRIOR):
            cases = []
            for n, site in enumerate(sites, start=1):
                given = dict({"order": str(n)}, **results.get(n, {}))
                if "clock" in given:
                    given = dict({"status": "Approved", "result": "Approved", "done": day, "half": "AM"}, **given)
                c = mk.Case(9500 + n, "SR%d" % n, "stop %d" % n).site(site)
                c.visit(9500 + n, "BIO1", given.pop("order"), day=day, **given)
                cases.append(c.data())
            rt, patcher = mk.runtime(mk.answers(cases, days=[mk.ORDER_DAY, mk.ORDER_PRIOR]),
                                     clock=mk.utc("2099-04-15T18:00:00Z"))
            try:
                out.append(board(json.loads(rt.predictions()[1]))["stops"] if day == mk.ORDER_DAY
                           else comparison(json.loads(rt.review()[1])))
            finally:
                patcher.stop()
        return out

    def test_one_minute_at_one_address_is_one_visit_only_side_by_side(self):
        # Stops 1 (cleared) and 4 (kept) share an address and a minute, with
        # 2 and 3 between them: stop 4's time was worked out without stop 1.
        today, review = self.small_route({1: {"clock": "9:36", "order": None}, 4: {"clock": "9:36"}})
        gone = ("orders_cleared",)
        self.assertEqual(today, {
            "9501": mk.cleared_at("9:36 AM"), "9502": mk.shown(None, "passed", reasons=gone),
            "9503": mk.shown(None, "passed", reasons=gone), "9504": mk.shown(None, "done", "9:36 AM", reasons=gone)})
        self.assertEqual(review["rows"], {"9501": ["no_projection", None, None],
                                          "9504": ["no_projection", None, "orders_cleared"]})
        self.assertEqual(review["unentered"], {"9502": None, "9503": None})

    def test_no_time_follows_a_result_when_another_has_no_place_or_time(self):
        # D-38: stop 2 is finished, its order cleared and its time unreadable;
        # stop 3's 10:15 may be before it or after it. The board says no stop
        # follows a result, and names the latest one.
        today, _review = self.small_route({2: {"clock": "9:50", "half": None, "order": None}, 3: {"clock": "10:15"}})
        gone = ("orders_cleared",)
        self.assertEqual(today, {
            "9501": mk.shown(None, "passed", reasons=gone), "9502": mk.cleared_at("9:50"),
            "9503": mk.shown(None, "done", "10:15 AM", reasons=gone), "9504": mk.shown(None, "planned", reasons=gone)})
        routes = dict((r["inspector_id"], r["progress"]) for r in self.answers["orders"][0][0]["routes"])
        self.assertEqual((routes["BIO7"]["through"], routes["BIO7"]["updated"]), ("9:10 AM", 0))
        self.assertEqual((routes["BIO3"]["through"], routes["BIO3"]["updated"]), ("9:50 AM", 2))
        moved = [s for s in self.answers["orders"][0][0]["stops"] if s["progress"] == "updated"]
        self.assertEqual(self.answers["orders"][0][0]["progress"]["updated"], len(moved))

    def test_a_stop_passed_before_a_readable_result_is_not_counted_again(self):
        # D-40: stop 3 was entered at 9:10 and stop 1 at 9:50 (at B); stop 2
        # has no result. Stop 4 follows 9:50: + 30 + 6, not 11:05 through stop 2.
        today, _review = self.small_route({1: {"clock": "9:50"}, 3: {"clock": "9:10"}}, sites=("B", "C", "B", "A"))
        self.assertEqual((today["9502"]["progress"], today["9504"]), ("passed", mk.shown("10:26 AM", "updated")))

    def test_a_dated_cancellation_moves_and_marks_nothing_else(self):
        # D-39 and D-50: a cancelled inspection has no time. It neither
        # removes one as a cleared order does (D-08, D-23) nor marks an earlier
        # stop as passed (D-09), and stop 4 is 9:36 at B + 30 + 6 without it.
        cancelled = {"status": "Insp Cancelled", "result": "Cancelled", "clock": "10:15"}
        first = mk.shown("9:00 AM", "done", "9:10 AM")
        after = {"9502": mk.shown("9:46 AM", "updated"), "9504": mk.shown("10:22 AM", "updated")}
        today, review = self.small_route({1: {"clock": "9:10"}, 3: cancelled})
        off = mk.shown(None, None, "10:15 AM", ("cancelled",))
        self.assertEqual(today, dict(after, **{"9501": first, "9503": off}))
        self.assertEqual(review["rows"], {"9501": ["within", 10, None], "9503": ["not_usable", None, "cancelled"]})
        self.assertEqual(review["unentered"], {"9502": "9:36 AM", "9504": "10:12 AM"})
        today, review = self.small_route({1: {"clock": "9:10"}, 3: dict(cancelled, order=None)})
        self.assertEqual(today, dict(after, **{"9501": first, "9503": off}))
        self.assertEqual(review["rows"], {"9501": ["within", 10, None], "9503": ["not_usable", None, "cancelled"]})
        self.assertEqual(review["unentered"], {"9502": "9:36 AM", "9504": "10:12 AM"})

    def test_called_off_inspections_match_by_hand(self):
        self.check("off", self.answers["off"])

    def test_a_called_off_inspection_never_carries_a_time(self):
        today, review = self.answers["off"][0]
        off = [s for s in today["stops"] if {"cancelled", "rescheduled"} & set(s["flags"])]
        self.assertEqual(len(off), 9)
        self.assertTrue(all(s["prediction"] is None and s["progress"] is None for s in off))
        numbered = dict((s["inspection_id"], s["position"]) for s in off if s["position"])
        self.assertEqual(numbered, {"61012": 2, "61073": 3, "61083": 3}, "only a cancelled stop with its order kept")
        rows = dict((r["inspection_id"], r) for r in review["rows"])
        self.assertTrue(all(rows[k]["projected"] is None for k in ("62042", "62072", "62073")))
        self.assertFalse(rows["62069"]["type_changed"])
        # Their own list, in route order, outside the summary: "projected, no
        # result" counts projected stops only.
        self.assertEqual([u["inspection_id"] for u in review["called_off"]], ["62012", "62022", "62032", "62062", "62081"])
        self.assertEqual(review["summary"]["unentered"], len(review["unentered"]))
        self.assertTrue(all(u["projected"] for u in review["unentered"]))
        completed = dict((r["inspector_id"], r["progress"] and r["progress"]["completed"]) for r in today["routes"])
        self.assertEqual((completed["BIF7"], completed["BIF6"]), (1, 2), "a cancellation is not an entered result")

    def test_a_stop_moved_to_another_day_is_on_both_days(self):
        # Accela keeps the old inspection as Rescheduled and adds a new one.
        day, before = mk.OFF_DAY, mk.OFF_PRIOR
        def runtime_answers(old_day):
            c = mk.Case(1, "MV1", "rescheduled").site("A")
            c.visit(7001, "BIF1", "1", day=old_day, status="Rescheduled").visit(7002, "BIF1", "1", day=day)
            rt, patcher = mk.runtime(mk.answers([c.data()], days=[day, before]), clock=mk.utc("2099-05-13T18:00:00Z"))
            try:
                return board(json.loads(rt.predictions()[1])), comparison(json.loads(rt.review()[1]))
            finally:
                patcher.stop()
        today, review = runtime_answers(before)
        self.assertEqual(today["stops"], {"7002": mk.shown("9:00 AM", "planned")})
        self.assertEqual((review["rows"], review["unentered"]), ({}, {"7001": "rescheduled"}))
        # Moved within the day: both, the old one last.
        today, review = runtime_answers(day)
        self.assertEqual(today["routes"], {"BIF1": ["7002", "7001"]})
        self.assertEqual(today["stops"], {"7001": mk.shown(flags=("rescheduled",)), "7002": mk.shown("9:00 AM", "planned")})
        self.assertEqual((review["rows"], review["unentered"]), ({}, {}))

    def test_a_time_shown_before_a_cancellation_is_never_scored_or_trained_on(self):
        # 8:00 AM: stops 1 and 2 at 9:00 and 9:36. By noon 1 was entered at
        # 9:10 and 2 cancelled, with 9:40 entered for it.
        def read(at, *visits):
            cases = []
            for n, (site, given) in enumerate(zip("AB", visits), start=1):
                cases.append(mk.Case(n, "SC%d" % n, "stop %d" % n).site(site)
                             .visit(7100 + n, "BIF1", str(n), day=mk.OFF_DAY, **given))
            return {"id": at, "at": at, "days": [mk.OFF_DAY, mk.OFF_PRIOR], "cases": cases}
        entered = {"status": "Approved", "result": "APPROVED", "done": mk.OFF_DAY, "clock": "9:10", "half": "AM"}
        reads = [read("2099-05-13T13:00:00Z", {}, {}),
                 read("2099-05-13T17:00:00Z", entered, dict(entered, status="Cancelled", clock="9:40"))]
        with tempfile.TemporaryDirectory() as folder:
            store = arrival_accuracy.SnapshotStore(os.path.join(folder, "arrival_history"))
            first, second = (board(pair[0])["stops"] for pair in mk.play(reads, history=store))
            self.assertEqual(first["7102"], mk.shown("9:36 AM", "planned"))
            self.assertEqual(second["7102"], mk.shown(None, None, "9:40 AM", ("cancelled",)))
            self.assertEqual(len(store.load(mk.OFF_DAY)["stops"]), 2, "both were shown a time at 8:00 AM")
            rt, patcher = mk.runtime(mk.answers([c.data() for c in reads[1]["cases"]], days=reads[1]["days"]),
                                     clock=mk.utc(reads[1]["at"]))
            rt.history = store
            try:
                day = json.loads(rt.accuracy()[1])["days"][0]
                rows = rt.route_source.fetch_actuals(mk.OFF_DAY)
            finally:
                patcher.stop()
        self.assertEqual((day["scored"], day["first"]["mae"]), (1, 10.0))
        kept, skipped = arrival_actuals.training_stops(rows)
        self.assertEqual(([s["inspection"] for s in kept], skipped), (["7101"], {"cancelled": 1}))

    def test_without_a_model_a_called_off_stop_still_says_so(self):
        cases = [c.data() for c in self.sequences["off"][0]["cases"]]
        rt, patcher = mk.runtime(mk.answers(cases, days=[mk.OFF_DAY, mk.OFF_PRIOR]), clock=mk.utc("2099-05-13T18:00:00Z"))
        rt.times = False
        try:
            today = json.loads(rt.predictions()[1])
            review = json.loads(rt.review()[1])
        finally:
            patcher.stop()
        self.assertEqual(today["model"]["state"], "not_enabled")
        with_model = self.answers["off"][0][0]
        def off(env):
            return dict((s["key"], (s["flags"], s["position"])) for s in env["stops"]
                        if {"cancelled", "rescheduled"} & set(s["flags"]))
        self.assertEqual(off(today), off(with_model))
        self.assertEqual(review["unentered"], [], "nothing is projected without a model")
        self.assertEqual(review["called_off"], self.answers["off"][0][1]["called_off"])

    def test_the_route_read_or_the_entered_results_is_enough(self):
        # Stop 2 was entered at 9:40, then called off, which cleared its order.
        # The results were read before that, the route after it. Stop 3 follows
        # stop 1's 9:10 at A + 30 + 9 = 9:49; stop 4 is + 39 = 10:28.
        def cases(stop2):
            out = []
            for n, site in enumerate(mk.ORDER_SITES, start=1):
                given = {1: dict(status="Approved", result="APPROVED", done=mk.OFF_DAY, clock="9:10", half="AM"), 2: stop2}.get(n, {})
                given = dict({"order": str(n)}, **given)
                out.append(mk.Case(n, "TR%d" % n, "stop %d" % n).site(site)
                           .visit(7200 + n, "BIF1", given.pop("order"), day=mk.OFF_DAY, **given).data())
            return out
        entered = dict(status="Approved", result="APPROVED", done=mk.OFF_DAY, clock="9:40", half="AM")
        days = [mk.OFF_DAY, mk.OFF_PRIOR]
        before = mk.answers(cases(entered), days=days)
        for status, flag in (("Rescheduled", "rescheduled"), ("Cancelled", "cancelled")):
            for order in (None, "2"):
                after = mk.answers(cases({"status": status, "order": order}), days=days)
                xml = dict((k, (after if k[0] == "route_day" else before)[k]) for k in after)
                rt, patcher = mk.runtime(xml, clock=mk.utc("2099-05-13T18:00:00Z"))
                try:
                    today = json.loads(rt.predictions()[1])
                finally:
                    patcher.stop()
                with self.subTest(status=status, order=order):
                    self.assertEqual([r["state"] for r in today["routes"]], ["projected"])
                    self.assertEqual(board(today)["stops"], {
                        "7201": mk.shown("9:00 AM", "done", "9:10 AM"), "7202": mk.shown(None, None, "9:40 AM", (flag,)),
                        "7203": mk.shown("9:49 AM", "updated"), "7204": mk.shown("10:28 AM", "updated")})
                    self.assertEqual([s["status"] for s in today["stops"] if s["inspection_id"] == "7202"], [status])
                    self.assertEqual(today["routes"][0]["progress"]["completed"], 1)

    def test_stops_with_no_usable_order_are_not_called_projected(self):
        # Three Scheduled stops with an order that cannot be read, and one cancelled.
        cases = [mk.Case(n, "UO%d" % n, "stop %d" % n).site("A").visit(7300 + n, "BIF1", "x", day=mk.OFF_PRIOR).data() for n in (1, 2, 3)]
        cases.append(mk.Case(4, "UO4", "cancelled").site("A").visit(7304, "BIF1", None, day=mk.OFF_PRIOR, **mk.CANCELLED).data())
        rt, patcher = mk.runtime(mk.answers(cases, days=[mk.OFF_DAY, mk.OFF_PRIOR]), clock=mk.utc("2099-05-13T18:00:00Z"))
        try:
            review = json.loads(rt.review()[1])
        finally:
            patcher.stop()
        self.assertEqual((review["unentered"], review["summary"]["unentered"]), ([], 0))
        self.assertEqual([u["inspection_id"] for u in review["called_off"]], ["7304"])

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
        # Only ever a Zoning result (BIZOU). BIZTI's only stop, rescheduled,
        # stays listed without a time (D-39).
        self.assertNotIn("BIZOU", [r["inspector_id"] for r in second["routes"]])
        self.assertNotIn("BIZOU", [s["inspector_id"] for s in second["stops"]])
        only = [s for s in second["stops"] if s["inspector_id"] == "BIZTI"]
        self.assertEqual([(s["flags"], s["position"], s["prediction"]) for s in only], [(["rescheduled"], None, None)])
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
