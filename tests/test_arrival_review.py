"""6.79: an earlier day's inspections, projected against entered.

Synthetic only: the page fixtures' day and its synthetic completed rows
(tools/make_arrival_envelope_fixture.py).
"""

import no_city; no_city.on()  # no test may reach a city server
import datetime
import importlib.util
import json
import math
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import arrival_review as rv  # noqa: E402
import arrival_service as svc  # noqa: E402

_spec = importlib.util.spec_from_file_location("fixture_tool_review", os.path.join(ROOT, "tools", "make_arrival_envelope_fixture.py"))
fx = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fx)


def answer(actuals=None):
    return rv.answer(fx.DAY, fx.street_envelope(), fx.review_actual_rows() if actuals is None else actuals,
                     "2026-12-15", fx.STAMP)


def rows(a):
    return dict((r["inspection_id"], r) for r in a["rows"])


class CompareTests(unittest.TestCase):
    def test_matches_exactly_then_by_site(self):
        a = answer()
        r = rows(a)
        self.assertEqual(r["810001"]["result"], "within")
        self.assertEqual(r["810001"]["diff"], 522 - round(r["810001"]["projected"]["pred_min"]))
        self.assertEqual(r["810003"]["result"], "outside")
        self.assertFalse(r["810003"]["type_changed"])
        # Entered as Rough at 120 SAMPLE CT; projected as Final there.
        self.assertTrue(r["819001"]["type_changed"])
        self.assertEqual((r["819001"]["inspection_type"], r["819001"]["projected_type"]), ("Rough", "Final"))
        self.assertEqual(r["819002"]["result"], "no_projection")
        self.assertEqual((r["819003"]["result"], r["819003"]["reason"]), ("not_usable", "time_unreadable"))
        self.assertEqual(sorted(u["inspection_id"] for u in a["unentered"]), ["810004"])
        # 6.83: entered in the same minute as 103 SAMPLE CT; both still compared.
        self.assertTrue(r["810002"]["same_minute"] and r["810003"]["same_minute"])
        self.assertEqual((r["810002"]["result"], r["810002"]["reason"]), ("outside", None))
        # 6.83: the inspector's name comes from the result itself.
        self.assertEqual(r["819002"]["inspector_name"], "Jo Sample")
        # 6.82: entered more than five hours after its projection; entered with no inspector.
        self.assertGreater(r["810009"]["diff"], 300)
        self.assertEqual((r["819004"]["result"], r["819004"]["inspector_id"]), ("no_projection", None))

    def test_exact_stop_without_order_does_not_take_another_projection(self):
        # The result has its own route row, but Accela removed its order.
        # Another inspection on the same permit still has a projection.
        cleared = dict(fx.street_rows()[2], RouteOrder=None, Status="Approved", ResultType="Approved")
        route = fx.street_rows()
        route[2] = cleared
        from unittest.mock import patch
        with patch.object(fx, "street_rows", return_value=route):
            env = fx.street_envelope(keep_restarted=True)      # as the runtime's review builds it
        result = rv.answer(fx.DAY, env, fx.actual_rows(), "2026-12-15", fx.STAMP)
        self.assertEqual(rows(result)["810003"]["result"], "no_projection")
        self.assertFalse(rows(result)["810003"]["type_changed"])
        # It stays listed; its time was worked out without the cleared stop (D-23).
        left = {s["inspection_id"]: s for s in result["unentered"]}
        self.assertIn("810004", left)
        self.assertEqual((left["810004"]["projected"], left["810004"]["reason"]), (None, rv.ORDERS_CLEARED))
        self.assertEqual(result["source"]["order_cleared"], 1)

    def test_window_flag_and_signs(self):
        r = rows(answer())["810008"]
        p = r["projected"]
        self.assertEqual(r["diff"], round(640 - p["pred_min"]))           # positive: later than projected
        self.assertEqual(r["outside_by"], math.ceil(640 - p["latest_min"]))
        self.assertTrue(r["flag"])
        self.assertGreater(r["outside_by"], rv.FLAG_MINUTES)

    def test_summary_and_inspectors(self):
        a = answer()
        s = a["summary"]
        self.assertEqual((s["completed"], s["matched"], s["within"], s["outside"]), (9, 6, 1, 5))
        self.assertEqual((s["no_projection"], s["not_usable"], s["unentered"], s["flagged"]), (2, 1, 1, 3))
        matched = [r for r in a["rows"] if r["result"] in ("within", "outside")]
        self.assertEqual(s["mean_diff"], round(sum(r["diff"] for r in matched) / 6.0, 1))
        by = dict((i["inspector_id"], i) for i in a["inspectors"])
        self.assertEqual((by["BIZAA"]["completed"], by["BIZAA"]["matched"], by["BIZAA"]["unentered"]), (5, 4, 1))
        self.assertEqual(by["BIZAA"]["inspector_name"], "Pat Example")
        self.assertEqual(by["ZIZQQ"]["matched"], 0)

    def test_nothing_entered(self):
        a = answer([])
        self.assertEqual(a["summary"]["completed"], 0)
        self.assertEqual(a["summary"]["unentered"], 7)
        self.assertIsNone(a["summary"]["mean_diff"])

    def test_route_only_lists_results_without_comparing(self):
        env = svc.build_envelope(fx.DAY, fx.street_rows(), fx.SOURCE, calculated_at=fx.STAMP)
        a = rv.answer(fx.DAY, env, fx.review_actual_rows(), "2026-12-15", fx.STAMP)
        self.assertEqual(a["state"], "no_projection")
        self.assertEqual(a["summary"]["matched"], 0)
        self.assertEqual(a["unentered"], [])

    def test_previous_working_day(self):
        self.assertEqual(rv.previous_working_day("2026-12-14"), "2026-12-11")       # Monday -> Friday
        self.assertEqual(rv.previous_working_day("2026-12-15"), "2026-12-14")
        self.assertEqual(rv.previous_working_day("2026-12-13"), "2026-12-11")       # Sunday -> Friday
        # City holidays are skipped (6.80): Dec 24-25 2026 (Thu, Fri) and
        # Thanksgiving with Ho-Chunk Day (Nov 26-27).
        self.assertEqual(rv.previous_working_day("2026-12-28"), "2026-12-23")
        self.assertEqual(rv.previous_working_day("2026-11-30"), "2026-11-25")
        self.assertEqual(rv.previous_working_day("2027-01-04"), "2026-12-30")       # Dec 31 closed

    def test_pure(self):
        import ast
        with open(os.path.join(ROOT, "arrival_review.py"), encoding="utf-8") as f:
            tree = ast.parse(f.read())
        imports = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports.update(a.name for a in node.names)
            elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                self.assertNotIn(node.func.id, ("open", "print"))
        self.assertEqual(imports, {"arrival_actuals", "arrival_engine", "math"})


class SameMinuteTests(unittest.TestCase):
    def test_compared_but_still_left_out_of_training(self):
        # 6.83 (maintainer): the review compares a shared-minute result;
        # training keeps leaving it out.
        import arrival_actuals
        kept, skipped = arrival_actuals.training_stops(fx.review_actual_rows())
        self.assertEqual(skipped.get("same_time_apart"), 2)
        self.assertEqual(rows(answer())["810003"]["result"], "outside")

    def test_a_cancelled_shared_minute_stays_cancelled(self):
        actual = fx.review_actual_rows()
        for x in actual:
            if x["InspectionId"] == "810002":
                x["Status"] = "Insp Cancelled"
        r = dict((x["inspection_id"], x) for x in answer(actual)["rows"])
        self.assertEqual((r["810002"]["result"], r["810002"]["reason"]), ("not_usable", "cancelled"))


class CategoryTests(unittest.TestCase):
    def test_four_categories(self):
        # 6.82: the comparison shows only Building, Plumbing, Electric, HVAC.
        g = rv.category_group
        self.assertEqual(g("Electrical", "Rough"), "Electric")
        self.assertEqual(g("New HVAC", "Final"), "HVAC")
        self.assertEqual(g("New Plumbing", "Final"), "Plumbing")
        self.assertEqual(g("Raze", "Final"), "Building")
        self.assertEqual(g("Early Start Program", "Final"), "Building")
        self.assertEqual(g("Mechanical", "Final"), "HVAC")
        self.assertEqual(g("Zoning", "Final"), "Building")
        self.assertEqual(g("", "Gas Piping", "Building"), "HVAC")
        self.assertEqual(g(None, "Sewer", "Building"), "Plumbing")
        self.assertEqual(g(None, "Final", "Electric"), "Electric")
        self.assertEqual(g(None, "Final", "Zoning"), "Building")
        self.assertEqual(g(None, None), "Building")

    def test_every_row_has_one(self):
        a = answer()
        self.assertTrue(a["rows"] and a["unentered"])
        for r in a["rows"] + a["unentered"]:
            self.assertIn(r["category"], rv.CATEGORIES)


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        captured = {}
        original = svc.build_envelope

        def capture(date, r, source, pack_state=None, model=None, *args, **kw):
            captured.update(state=pack_state, model=model)
            return original(date, r, source, pack_state, model, *args, **kw)
        svc.build_envelope = capture
        try:
            fx.street_envelope()
        finally:
            svc.build_envelope = original
        state, model = captured["state"], captured["model"]
        self.pack_source = type("PS", (), {"current": lambda _self: state})()
        self.model = model
        self.source = svc.FixtureRouteSource(json.dumps({"rows": fx.street_rows(),
                                                         "actuals": fx.review_actual_rows()}).encode("utf-8"))
        # Tuesday 2026-12-15, 10:00 in Madison.
        self.clock = lambda: datetime.datetime(2026, 12, 15, 16, 0, tzinfo=datetime.timezone.utc)

    def runtime(self, source=None):
        rt = svc.ArrivalRuntime(self.pack_source, source or self.source, clock=self.clock)
        rt._models[self.pack_source.current()["identity"]["sha256"]] = self.model
        return rt

    def test_default_day_and_answer(self):
        code, body = self.runtime().review()
        a = json.loads(body)
        self.assertEqual((code, a["date"], a["state"]), (200, "2026-12-14", "complete"))
        self.assertEqual(a["summary"]["matched"], 6)
        self.assertEqual(a["model"]["identity"]["model_version"], "synthetic-street")
        self.assertNotIn("geocodes", body.decode("utf-8"))

    def test_only_earlier_days(self):
        rt = self.runtime()
        for date in ("2026-12-15", "2026-12-16", "2026-10-01", "12/14/2026"):
            self.assertEqual(rt.review(date)[0], 400, date)
        self.assertEqual(rt.review("2026-12-01")[0], 200)

    def test_without_the_live_source(self):
        rt = svc.ArrivalRuntime(None, svc.UnverifiedRouteSource(), clock=self.clock)
        a = json.loads(rt.review()[1])
        self.assertEqual((a["state"], a["category"]), ("failed", "not_verified"))

    def test_read_failure(self):
        bad = svc.FixtureRouteSource(json.dumps({"rows": fx.street_rows(), "actuals": "unavailable"}).encode("utf-8"))
        a = json.loads(self.runtime(bad).review()[1])
        self.assertEqual((a["state"], a["category"]), ("failed", "unavailable"))

    def test_page_fixture_is_this_answer(self):
        with open(os.path.join(fx.FIXTURES, "derived_review.json"), encoding="utf-8") as f:
            saved = json.load(f)
        self.assertEqual(saved["summary"], answer()["summary"])


if __name__ == "__main__":
    unittest.main()


class VocabularyTests(unittest.TestCase):
    """The modules' state lists name every value their answers use (the
    page validates against the same words); the derived fixtures hold them
    to it."""

    def test_answers_use_only_their_listed_states(self):
        import arrival_progress
        fixtures = os.path.join(ROOT, "tests", "fixtures", "arrival")

        def load(name):
            with open(os.path.join(fixtures, name), encoding="utf-8") as f:
                return json.load(f)
        for name in ("derived_route_only.json", "derived_projected.json", "derived_street.json",
                     "derived_progress.json"):
            env = load(name)
            self.assertIn(env["model"]["state"], svc.MODEL_STATES, name)
            self.assertIn(env["source"]["state"], svc.SOURCE_STATES, name)
            if "progress" in env:
                self.assertIn(env["progress"]["state"], arrival_progress.STATES, name)
                for stop in env["stops"]:
                    if stop.get("progress") is not None:
                        self.assertIn(stop["progress"], arrival_progress.STOP_STATES, name)
        review = load("derived_review.json")
        self.assertTrue(review["rows"])
        for row in review["rows"]:
            self.assertIn(row["result"], rv.RESULTS)
        self.assertEqual(set(svc.ROUTE_SOURCE_STATES),
                         {svc.UnverifiedRouteSource().state, "synthetic", "live"})
