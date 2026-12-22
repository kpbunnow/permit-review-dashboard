"""The derived arrival answer and the operational date (IA1/IA2b groundwork).

Plan 7.2, 7.4, 7.5, 9.3, 10.5 and 11.1. The route columns are the plan's
DRAFT; every row here is synthetic (the model lab's vector route sheets,
re-keyed as route-day rows). No city source has been read.
"""

import no_city; no_city.on()  # no test may reach a city server
import copy
import datetime
import json
import os
import unittest

import arrival_engine
import arrival_model
import arrival_service as svc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIXTURES = os.path.join(ROOT, "tests", "fixtures", "arrival")
DAY = "2026-12-14"
SOURCE = {"schema": 1, "query_hash": "q" * 16, "fetched_at": "2026-12-14T14:00:00Z", "freshness": "live"}
STAMP = "2026-12-14T14:00:05Z"


def _read(name):
    with open(os.path.join(FIXTURES, name), "rb") as f:
        return f.read()


VECTORS = json.loads(_read("reference_vectors.json").decode("utf-8"))
PACKS = {}
for _name, _info in VECTORS["packs"].items():
    _data = _read(_info["file"])
    _pack = arrival_model.parse_pack_bytes(_data, _read(_info["file"] + ".sha256"), _info["file"])
    PACKS[_name] = ({"pack": _pack, "data": _data, "identity": arrival_model.identity(_pack, _data),
                     "origin": "share", "name": _info["file"], "category": None},
                    arrival_engine.Model(_pack))


def raw_rows(case):
    """A vector case's sheet as draft route-day rows, one inspection each."""
    out = []
    for i, row in enumerate(case["rows"]):
        out.append({"Agency": "MADISON", "AccelaID1": row.get("T_ID1") or "26SYN",
                    "AccelaID2": row.get("T_ID2") or "00000", "AccelaID3": row.get("T_ID3") or "%05d" % i,
                    "InspectionId": str(900000 + i), "RecordID": row.get("Permit_Number") or "SYN-%d" % i,
                    "ScheduledDate": DAY, "InspectorId": row["Inspector_ID"], "InspectorFirst": "Pat",
                    "InspectorLast": "Example", "RouteOrder": row["Route_Order"],
                    "Address": row["Site_Address"], "InspectionType": row["Inspection_Type"],
                    "InspectionCategory": row["Inspection_Category"], "Status": "Scheduled",
                    "ResultType": None})
    return out


def row(**over):
    base = {"Agency": "MADISON", "AccelaID1": "26SYN", "AccelaID2": "00000", "AccelaID3": "00001",
            "InspectionId": "1", "RecordID": "SYN-2026-00001", "ScheduledDate": DAY,
            "InspectorId": "BIZAA", "InspectorFirst": "Pat", "InspectorLast": "Example",
            "RouteOrder": "1", "Address": "100 SAMPLE ST", "InspectionType": "Rough",
            "InspectionCategory": "", "Status": "Scheduled", "ResultType": ""}
    base.update(over)
    return base


def envelope(rows, pack="main", mode="projected"):
    state, model = PACKS[pack]
    if mode == "route_only":
        return svc.build_envelope(DAY, rows, SOURCE, calculated_at=STAMP)
    return svc.build_envelope(DAY, rows, SOURCE, state, model, calculated_at=STAMP)


class OperationalDateTests(unittest.TestCase):
    def utc(self, *args):
        return datetime.datetime(*args, tzinfo=datetime.timezone.utc)

    def test_midnight_and_dst_boundaries(self):
        # 2026: DST starts Sunday March 8, ends Sunday November 1.
        cases = [
            ((2026, 1, 15, 5, 59), "2026-01-14"),   # 11:59 p.m. CST
            ((2026, 1, 15, 6, 0), "2026-01-15"),    # midnight CST
            ((2026, 3, 8, 7, 59), "2026-03-08"),    # 1:59 a.m. CST, before the change
            ((2026, 3, 9, 4, 59), "2026-03-08"),    # 11:59 p.m. CDT
            ((2026, 3, 9, 5, 0), "2026-03-09"),     # midnight CDT
            ((2026, 11, 1, 4, 59), "2026-10-31"),   # 11:59 p.m. CDT
            ((2026, 11, 1, 5, 0), "2026-11-01"),
            ((2026, 11, 2, 5, 59), "2026-11-01"),   # 11:59 p.m. CST after fall back
            ((2026, 11, 2, 6, 0), "2026-11-02"),
            ((2026, 12, 31, 23, 0), "2026-12-31"),
            ((2027, 1, 1, 5, 30), "2026-12-31"),
        ]
        for args, expected in cases:
            self.assertEqual(svc.operational_date(self.utc(*args)), expected, args)

    def test_workstation_zone_does_not_matter(self):
        tokyo = datetime.timezone(datetime.timedelta(hours=9))
        instant = datetime.datetime(2026, 7, 2, 10, 30, tzinfo=tokyo)   # 01:30 UTC = 8:30 p.m. CDT July 1
        self.assertEqual(svc.operational_date(instant), "2026-07-01")

    def test_unknown_years_are_unresolved(self):
        self.assertIsNone(svc.operational_date(self.utc(2006, 6, 1, 12)))
        self.assertIsNone(svc.operational_date(self.utc(2100, 6, 1, 12)))

    def test_rule_matches_the_iana_database_where_available(self):
        try:
            import zoneinfo
            zone = zoneinfo.ZoneInfo("America/Chicago")
        except Exception:                                    # pylint: disable=broad-except
            self.skipTest("no IANA time zone data on this system")
        instant = self.utc(2007, 1, 1, 0, 0)
        end = self.utc(2038, 1, 1, 0, 0)
        checked = 0
        while instant < end:
            for minute in (0, 59):
                at = instant + datetime.timedelta(minutes=minute)
                self.assertEqual(svc.operational_date(at), at.astimezone(zone).date().isoformat(), at)
                checked += 1
            instant += datetime.timedelta(hours=1)
        self.assertGreater(checked, 500000)

    def test_valid_date(self):
        self.assertTrue(svc.valid_date("2026-02-28"))
        for bad in ("2026-02-30", "2026-2-03", "20260203", "2026-02-03T00", None, 20260203, " 2026-02-03"):
            self.assertFalse(svc.valid_date(bad), bad)


class RouteAnswerTests(unittest.TestCase):
    def assert_refused(self, rows, category, date=DAY):
        with self.assertRaises(svc.RouteError) as ctx:
            svc.build_envelope(date, rows, SOURCE, calculated_at=STAMP)
        self.assertEqual(ctx.exception.category, category)

    def test_complete_empty_answer_is_a_valid_day(self):
        env = envelope([], mode="route_only")
        self.assertEqual(env["source"]["state"], "complete")
        self.assertEqual(env["counts"]["stops"], 0)
        self.assertEqual(env["stops"], [])

    def test_structural_identity_is_required_and_unique(self):
        for name in svc.REQUIRED_COLUMNS:
            self.assert_refused([row(**{name: "  "})], "identity")
        self.assert_refused([row(), row(RouteOrder="2")], "identity")
        self.assert_refused([row(InspectionId="1|2")], "identity")
        # The same inspection number on another CAP tuple is a different stop (Q-7).
        env = envelope([row(), row(AccelaID3="00002", RouteOrder="2")], mode="route_only")
        self.assertEqual(env["counts"]["stops"], 2)

    def test_rows_for_another_date_or_bad_dates_fail(self):
        self.assert_refused([row(ScheduledDate="2026-12-15")], "date")
        self.assert_refused([], "date", date="2026-13-01")

    def test_budgets_and_unknown_columns(self):
        self.assert_refused([row(Address="X" * 401)], "too_large")
        self.assert_refused([row(InspectionId=str(i)) for i in range(svc.BUDGETS["stops"] + 1)], "too_large")
        extra = row()
        extra["Comments"] = "free text is never in scope"
        self.assert_refused([extra], "invalid")
        self.assert_refused("rows", "invalid")

    def test_nullable_inputs_keep_the_stop_with_reasons(self):
        rows = [row(), row(InspectionId="2", RouteOrder=None), row(InspectionId="3", Address=" "),
                row(InspectionId="4", InspectorId=None), row(InspectionId="5", RouteOrder="0")]
        env = envelope(rows, mode="route_only")
        self.assertEqual(env["counts"]["stops"], 5)
        reasons = dict((s["inspection_id"], s["reasons"]) for s in env["stops"])
        self.assertEqual(reasons["1"], [])
        self.assertEqual(reasons["2"], [arrival_engine.REASON_ORDER])
        self.assertEqual(reasons["3"], [arrival_engine.REASON_ADDRESS])
        self.assertEqual(reasons["4"], [arrival_engine.REASON_UNASSIGNED])
        self.assertEqual(reasons["5"], [arrival_engine.REASON_ORDER_NOT_POSITIVE])
        self.assertEqual(env["unassigned"], [svc.stop_key(dict(row(InspectionId="4"), InspectorId=None))])

    def test_snapshot_hash_ignores_row_order_and_sees_content(self):
        rows = [row(), row(InspectionId="2", RouteOrder="2")]
        a = envelope(rows, mode="route_only")["source"]["snapshot_hash"]
        b = envelope(list(reversed(rows)), mode="route_only")["source"]["snapshot_hash"]
        c = envelope([row(), row(InspectionId="2", RouteOrder="3")], mode="route_only")["source"]["snapshot_hash"]
        self.assertEqual(a, b)
        self.assertNotEqual(a, c)


class RouteBoardTests(unittest.TestCase):
    def test_tied_route_predictions_are_independent_of_source_row_order(self):
        rows = [row(InspectionId="2", RouteOrder="1", InspectionType="Final"), row()]
        a, b = envelope(rows), envelope(list(reversed(rows)))
        self.assertEqual(a, b)

    def test_positions_follow_route_order_with_stable_ties(self):
        rows = [row(InspectionId="a", RouteOrder="3"), row(InspectionId="b", RouteOrder="1"),
                row(InspectionId="c", RouteOrder="2.7", Address="200 OTHER AVE"),
                row(InspectionId="d", RouteOrder="2"), row(InspectionId="e", RouteOrder=None)]
        env = envelope(rows, mode="route_only")
        order = [s["inspection_id"] for s in env["stops"]]
        self.assertEqual(order, ["b", "c", "d", "a", "e"])            # 2.7 truncates to 2; ties keep source order
        flags = dict((s["inspection_id"], s["flags"]) for s in env["stops"])
        self.assertEqual(flags["c"], ["fractional_order", "duplicate_order"])
        self.assertEqual(flags["d"], ["duplicate_order"])
        self.assertEqual(env["routes"][0]["flags"], ["duplicate_orders"])
        self.assertEqual([s["position"] for s in env["stops"]], [1, 2, 3, 4, 5])

    def test_ties_go_lowest_inspection_number_first_whatever_the_row_order(self):
        # Maintainer decision, December 13, 2026 (R-RD-7): a refresh never
        # swaps tied stops, and numbers compare as numbers (9 before 10).
        rows = [row(InspectionId="10", RouteOrder="20", Address="1 FIRST ST"),
                row(InspectionId="9", RouteOrder="20", Address="2 SECOND ST"),
                row(InspectionId="3", RouteOrder="10")]
        for ordering in (rows, list(reversed(rows))):
            env = envelope(ordering, mode="route_only")
            self.assertEqual([s["inspection_id"] for s in env["stops"]], ["3", "9", "10"])

    def test_same_site_ties_are_one_visit_and_carry_no_note(self):
        # 54 of 70 ties in four weeks were several inspections at one site
        # (IA0): no note. A different-site tie keeps its note.
        rows = [row(InspectionId="1", RouteOrder="10", Address="12 MAIN ST"),
                row(InspectionId="2", RouteOrder="10", Address=" 12 main st "),
                row(InspectionId="3", RouteOrder="20", Address="40 ELM ST")]
        for mode in ("route_only", "projected"):
            env = envelope(rows, mode=mode)
            self.assertEqual([s["flags"] for s in env["stops"]], [[], [], []], mode)
            self.assertNotIn("duplicate_orders", env["routes"][0]["flags"], mode)
        rows[1]["Address"] = "14 MAIN ST"
        for mode in ("route_only", "projected"):
            env = envelope(rows, mode=mode)
            flags = dict((s["inspection_id"], s["flags"]) for s in env["stops"])
            self.assertEqual(flags["1"], ["duplicate_order"], mode)
            self.assertEqual(flags["2"], ["duplicate_order"], mode)
            self.assertEqual(flags["3"], [], mode)
            self.assertIn("duplicate_orders", env["routes"][0]["flags"], mode)

    def test_two_inspections_on_one_permit_are_two_stops_one_permit(self):
        env = envelope([row(), row(InspectionId="2", RouteOrder="2")], mode="route_only")
        self.assertEqual(env["counts"]["stops"], 2)
        self.assertEqual(env["counts"]["permits"], 1)
        self.assertEqual(env["routes"][0]["permits"], 1)

    def test_permit_totals_use_the_full_parent_identity(self):
        for column in ("Agency", "AccelaID1", "AccelaID2", "AccelaID3"):
            with self.subTest(column=column):
                other = row(InspectionId="2", RouteOrder="2", **{column: "OTHER"})
                env = envelope([row(), other], mode="route_only")
                self.assertEqual(env["counts"]["permits"], 2)
                self.assertEqual(env["routes"][0]["permits"], 2)
        # A different display label for the same parent is still one permit.
        env = envelope([row(), row(InspectionId="2", RouteOrder="2", RecordID="SYN-OTHER")], mode="route_only")
        self.assertEqual(env["counts"]["permits"], 1)
        self.assertEqual(env["routes"][0]["permits"], 1)

    def test_inspector_ids_and_names(self):
        rows = [row(InspectorId=" bizaa "), row(InspectionId="2", InspectorId="BIZAA", RouteOrder="2",
                                                 InspectorFirst=None, InspectorLast=None),
                row(InspectionId="3", InspectorId="BIZBB", InspectorFirst="Lee", InspectorLast="")]
        env = envelope(rows, mode="route_only")
        routes = dict((r["inspector_id"], r) for r in env["routes"])
        self.assertEqual(sorted(routes), ["BIZAA", "BIZBB"])
        self.assertEqual(routes["BIZAA"]["inspector_name"], "Pat Example")
        self.assertEqual(routes["BIZBB"]["inspector_name"], "Lee")
        self.assertEqual(routes["BIZBB"]["flags"], ["single_stop"])

    def test_route_name_when_stops_spell_it_differently(self):
        # 6.82: one stop with the surname only no longer leaves the route
        # unnamed; a full name wins, then the commoner spelling, then A-Z.
        self.assertEqual(svc._route_name(["Example", "Pat Example", "Pat Example", None]), "Pat Example")
        self.assertEqual(svc._route_name(["Pat Example", "Patricia Example", "Patricia Example"]), "Patricia Example")
        self.assertEqual(svc._route_name(["Pat Example", "Pat Q Example"]), "Pat Example")
        self.assertEqual(svc._route_name(["Lee", "Lee"]), "Lee")
        self.assertIsNone(svc._route_name([None, ""]))
        rows = [row(), row(InspectionId="2", RouteOrder="2", InspectorFirst=None)]
        env = envelope(rows, mode="route_only")
        self.assertEqual(env["routes"][0]["inspector_name"], "Pat Example")

    def test_a_resulted_stop_whose_order_was_cleared_stays_on_the_route(self):
        # 6.85 (maintainer): saving a result clears the route order in
        # Accela. The stop stays on the inspector's day, first, without a
        # stop number, in the order its result was entered; the planned
        # stops count from 1. D-08 (maintainer, 2026-12-22; 6.85 kept their
        # times): this model cannot follow an entered result, so their times
        # would start the day over; they show none, with the reason.
        planned = [row(InspectionId=str(i), RouteOrder=str(i * 10), Address="%d SAMPLE ST" % (100 + i))
                   for i in range(1, 4)]
        cleared = [row(InspectionId="7", RouteOrder=None, Address="7 DONE ST", Status="Approved", ResultType="APPROVED"),
                   row(InspectionId="8", RouteOrder=None, Address="8 DONE ST", Status="Partial Approval",
                       ResultType="PARTIAL")]

        def done(ident, clock):
            return dict(row(InspectionId=ident), CompletedClock=clock, CompletedAmPm="AM", Status="Approved")
        actuals = [done("8", "8:05"), done("7", "9:40")]
        env = svc.build_envelope(DAY, planned + cleared, SOURCE, PACKS["main"][0], PACKS["main"][1],
                                 calculated_at=STAMP, actual_rows=actuals)
        stops = dict((s["key"], s) for s in env["stops"])
        route = env["routes"][0]
        listed = [stops[k] for k in route["stops"]]
        self.assertEqual([s["inspection_id"] for s in listed], ["8", "7", "1", "2", "3"])
        self.assertEqual([s["position"] for s in listed], [None, None, 1, 2, 3])
        self.assertEqual([s["flags"] for s in listed[:2]], [["order_cleared"], ["order_cleared"]])
        self.assertEqual([s["reasons"] for s in listed[:2]], [[], []])
        self.assertEqual([s["entered"]["time"] for s in listed[:2]], ["8:05 AM", "9:40 AM"])
        self.assertEqual(route["state"], "projected")
        self.assertTrue(all(s["prediction"] is None for s in listed[:2]))
        self.assertEqual([(s["prediction"], s["reasons"]) for s in listed[2:]], [(None, ["orders_cleared"])] * 3)
        # Without a cleared stop they are projected; the earlier-day review
        # still gets the calculated times, to match results to their stops.
        alone = svc.build_envelope(DAY, planned, SOURCE, PACKS["main"][0], PACKS["main"][1], calculated_at=STAMP)
        self.assertTrue(all(s["prediction"] and not s["reasons"] for s in alone["stops"]))
        kept = svc.build_envelope(DAY, planned + cleared, SOURCE, PACKS["main"][0], PACKS["main"][1],
                                  calculated_at=STAMP, keep_restarted=True)
        self.assertEqual([s["prediction"] for s in kept["stops"]][2:], [s["prediction"] for s in alone["stops"]])
        # Without entered times they keep the inspection-number order.
        env = envelope(planned + list(reversed(cleared)), mode="route_only")
        self.assertEqual([s["inspection_id"] for s in env["stops"]][:2], ["7", "8"])

    def test_only_resulted_stops_count_as_cleared(self):
        # A scheduled stop without an order is still a missing order; a
        # route made only of cleared stops is listed and not projected.
        self.assertFalse(svc.order_cleared(row(RouteOrder=None, Status="Scheduled", ResultType=None)))
        self.assertFalse(svc.order_cleared(row(RouteOrder="10", Status="Approved", ResultType="APPROVED")))
        self.assertTrue(svc.order_cleared(row(RouteOrder=None, Status="Approved", ResultType="APPROVED")))
        env = envelope([row(InspectionId="5", RouteOrder=None, Status="Approved", ResultType="APPROVED")])
        self.assertEqual(env["routes"][0]["state"], "not_projected")
        self.assertEqual(env["stops"][0]["flags"], ["order_cleared"])
        env = envelope([row(RouteOrder=None)])
        self.assertIn(arrival_engine.REASON_ORDER, env["stops"][0]["reasons"])

    def test_route_only_mode_has_no_times(self):
        env = envelope(raw_rows(VECTORS["cases"][0]), mode="route_only")
        self.assertEqual(env["model"], {"state": "not_enabled", "origin": None, "category": None, "identity": None})
        self.assertTrue(all(s["prediction"] is None for s in env["stops"]))
        self.assertEqual(env["counts"]["projected_stops"], 0)


class ProjectionTests(unittest.TestCase):
    def test_every_vector_case_matches_the_engine_through_the_service(self):
        compared = 0
        for case in VECTORS["cases"]:
            with self.subTest(case=case["id"]):
                rows = raw_rows(case)
                state, model = PACKS[case["pack"]]
                env = svc.build_envelope(DAY, rows, SOURCE, state, model, calculated_at=STAMP)
                engine_rows = [{"key": svc.stop_key(svc.check_rows([r], DAY)[0]), "inspector_id": r["InspectorId"],
                                "route_order": r["RouteOrder"] or None, "address": r["Address"] or None,
                                "inspection_type": r["InspectionType"] or None,
                                "inspection_category": r["InspectionCategory"] or None} for r in rows]
                day = arrival_engine.project_day(model, engine_rows)
                self.assertEqual(env["counts"]["stops"], len(rows))
                stops = dict((s["key"], s) for s in env["stops"])
                for route in day["routes"]:
                    mine = [r for r in env["routes"] if r["inspector_id"] == route["inspector"]][0]
                    self.assertEqual(mine["state"], route["state"])
                    if route["state"] != "not_projected":
                        self.assertEqual(mine["stops"], route["stops"])     # same positions as the engine
                for key, stop in day["stops"].items():
                    self.assertEqual(stops[key]["prediction"], stop["prediction"])
                    if stop["prediction"] is not None:
                        compared += 1
                    for reason in stop["reasons"]:
                        self.assertIn(reason, stops[key]["reasons"])
        self.assertGreater(compared, 250)

    def test_model_states(self):
        rows = [row()]
        ready = envelope(rows)
        self.assertEqual(ready["model"]["state"], "ready")
        self.assertEqual(ready["model"]["identity"]["short_hash"], PACKS["main"][0]["identity"]["short_hash"])
        self.assertIsNotNone(ready["stops"][0]["prediction"])
        missing = svc.build_envelope(DAY, rows, SOURCE, {"identity": None, "category": "unreachable"},
                                     calculated_at=STAMP)
        self.assertEqual((missing["model"]["state"], missing["model"]["category"]), ("unavailable", "unreachable"))
        self.assertIsNone(missing["stops"][0]["prediction"])
        self.assertEqual(missing["counts"]["stops"], 1)             # routes stay without a model

    def test_engine_failure_keeps_routes_and_drops_times(self):
        state, model = PACKS["main"]
        broken = copy.copy(model)

        def explode(_calc):
            raise ZeroDivisionError("boom")
        broken.predict_route = explode
        env = svc.build_envelope(DAY, [row(), row(InspectionId="2", RouteOrder="2")], SOURCE, state, broken,
                                 calculated_at=STAMP)
        self.assertEqual(env["model"]["state"], "engine_failed")
        self.assertEqual(env["counts"]["stops"], 2)
        self.assertTrue(all(s["prediction"] is None for s in env["stops"]))
        self.assertEqual(env["counts"]["projected_routes"], 0)

    def test_filtering_never_reaches_the_calculation(self):
        # R-EN-5: the whole inspector-day is calculated; a later display
        # filter cannot change any time. Dropping a stop from the INPUT does.
        rows = [row(InspectionId=str(i), RouteOrder=str(i), Address="%d SAMPLE ST" % (100 + i)) for i in range(1, 6)]
        full = dict((s["inspection_id"], s["prediction"]["projected"]) for s in envelope(rows)["stops"])
        fewer = dict((s["inspection_id"], s["prediction"]["projected"]) for s in envelope(rows[:3] + rows[4:])["stops"])
        self.assertNotEqual(full["5"], fewer["5"])


class EnvelopeTests(unittest.TestCase):
    def test_envelope_shape_and_encoding(self):
        env = envelope([row(), row(InspectionId="2", RouteOrder="2", InspectorId=None)])
        self.assertEqual(set(env), {"format", "schema", "date", "source", "model", "engine", "calculated_at",
                                    "counts", "routes", "unassigned", "stops", "progress",
                                    "entered_results"})
        self.assertEqual(env["entered_results"], {"state": "not_read"})
        self.assertEqual(svc.build_envelope(DAY, [row()], SOURCE, actual_rows=[])["entered_results"], {"state": "read"})
        self.assertEqual(svc.build_envelope(DAY, [row()], SOURCE, actuals_failed=True)["entered_results"],
                         {"state": "unavailable"})
        self.assertEqual(svc.failed_envelope(DAY, "timeout")["entered_results"], {"state": "not_read"})
        self.assertEqual((env["format"], env["schema"], env["date"]), (svc.FORMAT, 1, DAY))
        data = svc.encode(env)
        self.assertEqual(json.loads(data.decode("utf-8")), env)
        text = data.decode("utf-8")
        for secret in ("geocodes", "TL1", "first_stop_offset"):
            self.assertNotIn(secret, text)                       # no pack content reaches the page

    def test_page_fixtures_are_current(self):
        import subprocess
        import sys
        done = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "make_arrival_envelope_fixture.py"),
                               "--check"], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)

    def test_failed_source_is_not_an_empty_day(self):
        env = svc.failed_envelope(DAY, "timeout", calculated_at=STAMP)
        self.assertEqual(env["source"], {"state": "failed", "category": "timeout"})
        self.assertIsNone(env["counts"])

    def test_answer_budget(self):
        env = envelope([row()])
        env["stops"][0]["address"] = "X" * (svc.BUDGETS["answer_bytes"] + 1)
        with self.assertRaises(svc.RouteError):
            svc.encode(env)

    def test_cache_key_depends_on_every_identity(self):
        state = PACKS["main"][0]
        base = svc.cache_key(DAY, SOURCE, "h1", state)
        self.assertNotEqual(base, svc.cache_key("2026-12-15", SOURCE, "h1", state))
        self.assertNotEqual(base, svc.cache_key(DAY, dict(SOURCE, query_hash="other"), "h1", state))
        self.assertNotEqual(base, svc.cache_key(DAY, SOURCE, "h2", state))
        self.assertNotEqual(base, svc.cache_key(DAY, SOURCE, "h1", PACKS["structural"][0]))
        self.assertNotEqual(base, svc.cache_key(DAY, SOURCE, "h1", None))

    def test_entered_results_show_what_the_inspector_entered(self):
        # 6.84 (maintainer): Actual arrival, Status and Notes on Today's routes.
        base = {"Agency": "MADISON", "AccelaID1": "26CAP", "AccelaID2": "00000", "AccelaID3": "70001",
                "InspectionId": "810001", "Status": "Approved", "ResultComment": "  Footings to plan.  "}
        got = svc.entered_results([dict(base, CompletedClock="8:42", CompletedAmPm="AM")])
        self.assertEqual(got, {"MADISON|26CAP|00000|70001|810001":
                               {"time": "8:42 AM", "status": "Approved", "note": "Footings to plan."}})
        # A time training would not use is still shown as entered.
        loose = svc.entered_results([dict(base, CompletedClock="9:15", CompletedAmPm="")])
        self.assertEqual(loose["MADISON|26CAP|00000|70001|810001"]["time"], "9:15")
        long_note = svc.entered_results([dict(base, CompletedClock="8:42", CompletedAmPm="AM", ResultComment="x" * 500)])
        self.assertEqual(len(long_note["MADISON|26CAP|00000|70001|810001"]["note"]), svc.NOTE_MAX_CHARS)
        # No identity, no entry; the first row of an inspection wins.
        self.assertEqual(svc.entered_results([dict(base, InspectionId=None)]), {})
        two = svc.entered_results([dict(base, Status="Approved"), dict(base, Status="Disapproved")])
        self.assertEqual(two["MADISON|26CAP|00000|70001|810001"]["status"], "Approved")
        self.assertEqual(svc.entered_results(None), {})

    def test_every_stop_says_what_was_entered_even_without_times(self):
        rows = [row(), row(InspectionId="2", AccelaID3="00002", RouteOrder="2")]
        done = dict(rows[0], CompletedDate=DAY, CompletedClock="10:05", CompletedAmPm="AM", Status="Approved",
                    ResultComment="Okay to cover.")
        env = svc.build_envelope(DAY, rows, SOURCE, actual_rows=[done], calculated_at=STAMP)   # route only
        by_id = dict((s["inspection_id"], s["entered"]) for s in env["stops"])
        self.assertEqual(by_id, {"1": {"time": "10:05 AM", "status": "Approved", "note": "Okay to cover."}, "2": None})
        self.assertTrue(all("entered" in s for s in envelope(rows)["stops"]))

    def test_service_is_pure(self):
        import ast
        with open(os.path.join(ROOT, "arrival_service.py"), encoding="utf-8") as f:
            tree = ast.parse(f.read())
        imports = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports.update(a.name for a in node.names)
            elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                self.assertNotIn(node.func.id, ("open", "print"))
        self.assertEqual(imports, {"arrival_accuracy", "arrival_actuals", "arrival_engine", "arrival_model", "arrival_progress", "arrival_review",
                                   "datetime", "hashlib", "json", "threading"})


if __name__ == "__main__":
    unittest.main()
