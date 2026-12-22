"""December 13 arrival review: synthetic approval, routing and scoring regressions."""
import no_city; no_city.on()  # no test may reach a city server
import copy
import datetime
import hashlib
import os
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(__file__))
import arrival_actuals as aa  # noqa: E402
import arrival_admin as admin  # noqa: E402
import arrival_streets as streets  # noqa: E402
import arrival_train as train  # noqa: E402
import test_arrival_train as fixture  # noqa: E402
from test_arrival_actuals import row  # noqa: E402
from test_arrival_streets import X0, Y0, grid_map, as_bytes  # noqa: E402


class ApprovalRegressions(unittest.TestCase):
    def test_legacy_entries_are_preserved_but_need_explicit_reapproval(self):
        rows = [row(1)]
        legacy = "|".join(str(rows[0][k]) for k in
                          ("InspectionId", "CompletedDate", "CompletedClock", "CompletedAmPm", "InspectorId"))
        data = aa.approve(aa.empty_approvals(), {"2026-12-11": rows}, "checked")
        data["days"]["2026-12-11"]["fingerprint"] = hashlib.sha256(legacy.encode()).hexdigest()
        with tempfile.TemporaryDirectory() as folder:
            aa.save_approvals(folder, data)
            loaded = aa.load_approvals(folder)
        self.assertEqual(loaded, data)
        self.assertEqual(aa.day_state(loaded, "2026-12-11", rows), "changed")
        renewed = aa.approve(loaded, {"2026-12-11": rows}, "rechecked")
        self.assertEqual(aa.day_state(renewed, "2026-12-11", rows), "usable")

    def test_changes_to_training_inputs_invalidate_the_approval(self):
        rows = [row(1), row(2, "11:10")]
        approved = aa.approve(aa.empty_approvals(), {"2026-12-11": rows}, "checked")
        for field, value in (("Status", "Cancelled"), ("ScheduledDate", "2026-12-10"),
                             ("X", "815000"), ("Y", "481000"), ("Address", "OTHER SITE"),
                             ("InspectionType", "Footing"), ("AccelaID3", "other"),
                             ("RecordID", "SYN-OTHER"), ("RouteOrder", "")):
            changed = copy.deepcopy(rows)
            changed[0][field] = value
            with self.subTest(field=field):
                self.assertEqual(aa.day_state(approved, "2026-12-11", changed), "changed")

    def test_total_history_can_exceed_the_single_command_limit(self):
        first = datetime.date(2025, 1, 1)
        days = {(first + datetime.timedelta(days=i)).isoformat(): [] for i in range(400)}
        approved = aa.approve(aa.empty_approvals(), days, "first")
        last = (first + datetime.timedelta(days=400)).isoformat()
        self.assertEqual(aa.approve(approved, {last: []}, "next")["checked_through"], last)

    def test_approval_updates_have_one_writer_and_interrupted_save_keeps_old_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            approved = aa.approve(aa.empty_approvals(), {"2026-12-11": [row(1)]}, "first")
            aa.save_approvals(folder, approved)
            with aa.approval_writer(folder):
                with self.assertRaises(aa.ApprovalError):
                    with aa.approval_writer(folder):
                        self.fail("second writer entered")
            with mock.patch.object(aa.os, "replace", side_effect=OSError("synthetic failure")):
                with self.assertRaises(OSError):
                    aa.save_approvals(folder, aa.exclude(approved, "2026-12-11", "check"))
            self.assertEqual(aa.load_approvals(folder), approved)
            self.assertFalse(any(n.endswith(".new") for n in os.listdir(folder)))


class RoutingRegressions(unittest.TestCase):
    def test_unassigned_results_do_not_form_one_fictitious_inspector_route(self):
        network = streets.parse_map(as_bytes(grid_map()))
        rows = [row(1, inspector=""), row(2, "11:10", inspector="")]
        self.assertEqual(admin.day_drives(rows, network), [])
        self.assertEqual(train.day_visits(rows), {})

    def test_junctions_do_not_force_a_trip_along_an_incidental_one_way_edge(self):
        network = streets.parse_map(as_bytes(grid_map()))
        self.assertAlmostEqual(network.drive((X0, Y0), (X0, Y0 + 1000)).road_feet, 1000)
        self.assertAlmostEqual(network.drive((X0 + 1000, Y0 + 1000), (X0 + 1000, Y0)).road_feet, 1000)

    def test_boolean_map_schema_is_not_a_supported_version(self):
        with self.assertRaises(streets.StreetMapError):
            streets.parse_map(as_bytes(grid_map(schema=True)))


class TrainingRegressions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.network = streets.parse_map(as_bytes(grid_map()))
        cls.days = [(day, train.day_visits(fixture.make_day(cls.network, day))) for day in fixture.WEEKDAYS]

    def test_same_minute_same_site_selection_is_independent_of_row_order(self):
        a = row(1, InspectionType="Final")
        b = row(2, InspectionType="Footing", Address=a["Address"])
        self.assertEqual(train.day_visits([a, b]), train.day_visits([b, a]))
        def signature(rows):
            return [(w, a["inspection"], b["inspection"], gap, trip.minutes if trip else None)
                    for w, a, b, gap, trip in admin.day_drives(rows, self.network)]
        self.assertEqual(signature([a, b, row(3, "11:10")]), signature([b, a, row(3, "11:10")]))

    def test_empty_days_do_not_replace_working_days_in_holdout(self):
        result = train.evaluate(self.days + [("2026-12-01", {}), ("2026-12-02", {})], self.network, 2)
        self.assertEqual(result["test_days"], fixture.WEEKDAYS[-2:])
        self.assertGreater(result["street"]["stops"], 0)
        self.assertEqual(result["coverage"]["empty_days"], ["2026-12-01", "2026-12-02"])

    def test_unprojectable_pack_routes_are_counted_and_candidate_score_remains_visible(self):
        class UnsupportedPack:
            def normalize_type(self, _raw):
                return None
        result = train.evaluate(self.days, self.network, 2, UnsupportedPack())
        self.assertIsNone(result["street"])
        self.assertIsNone(result["pack"])
        self.assertEqual(result["coverage"]["pack_unprojectable_routes"], 4)
        self.assertEqual(result["all_street"]["stops"], 24)

    def test_no_stops_produces_no_prediction(self):
        model = train.train(self.days, self.network)
        self.assertEqual(train.StreetModel(model, self.network).predict("BIZAA", []), [])

    def test_added_visits_still_advance_the_route_but_do_not_count_against_primary_score(self):
        visits = [{"minutes": 500, "routed": False}, {"minutes": 540, "routed": True}]
        predictions = [(600, 5, 590, 610), (542, 5, 535, 550)]
        score = train.empty_score()
        train.add_score(score, visits, predictions, routed_only=True)
        summary = train.summary(score)
        self.assertEqual(summary["stops"], 1)
        self.assertEqual(summary["added"], 1)
        self.assertEqual(summary["mae"], 2)
        self.assertIsNone(summary["first_mae"])

    def test_invalid_holdout_is_rejected_before_reading_days(self):
        reader = mock.Mock(side_effect=AssertionError("must not query"))
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(admin, "_out"):
            self.assertEqual(admin.main(["train", "--folder", folder, "--holdout", "0"], reader=reader), 2)
        reader.assert_not_called()

    def test_drive_is_timed_at_departure_not_the_previous_arrival(self):
        class SlowdownMap:
            def drive(self, _a, _b, clock=None):
                drive = 20.0 * streets.slowdown(clock)
                return streets.Trip(drive + 2, 30000, 20000, drive)
        # Reach A 11:20, stay 20, leave at 11:40, drive 25, reach B 12:05.
        rows = [row(1, "11:20", X=str(X0), Y=str(Y0)),
                row(2, "12:05", "PM", X=str(X0 + 1000), Y=str(Y0))]
        _first, site, _drives, counts = train.samples([("2026-12-11", train.day_visits(rows))], SlowdownMap())
        self.assertEqual(counts["gaps"], 1)
        self.assertAlmostEqual(site[0]["value"], 20.0)

    def test_ambiguous_slowdown_boundary_is_not_learned_as_site_time(self):
        base = streets.Trip(22.0, 30000, 20000, 20.0)
        self.assertIsNone(streets.trip_arriving_at(base, 11 * 60 + 53))

    def test_rejected_gaps_cannot_contaminate_the_drive_fallback(self):
        network = mock.Mock()
        network.drive.return_value = streets.Trip(52.0, 50000, 30000, 50.0)
        rows = [row(1, "10:00"), row(2, "10:20", X="811000")]
        _first, site, drives, counts = train.samples([("2026-12-11", train.day_visits(rows))], network)
        self.assertEqual(counts["too_short"], 1)
        self.assertEqual(site, [])
        self.assertEqual(drives, [])


if __name__ == '__main__':
    unittest.main()
