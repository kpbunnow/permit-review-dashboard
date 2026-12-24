"""Final deployment review: synthetic progress/history/comparison failures."""
import no_city; no_city.on()  # no test may reach a city server
import datetime
import json
import os
import tempfile
import threading
import unittest
from unittest import mock

import arrival_accuracy as acc
import arrival_review as review
import arrival_service as svc
import test_arrival_progress as progress_fixture
from test_arrival_progress import fx, Clock, fixture_source, by_id


def runtime(history=None):
    state, model = progress_fixture.ProgressTests._street(object())
    source = fixture_source([])
    clock = Clock(datetime.datetime(2026, 12, 14, 16, 0, tzinfo=datetime.timezone.utc))
    ps = mock.Mock()
    ps.current.return_value = state
    rt = svc.ArrivalRuntime(ps, source, clock=clock, history=history)
    rt._models[state["identity"]["sha256"]] = model
    return rt, clock


def history(day="2026-12-11"):
    return {"format": acc.FORMAT, "schema": 1, "date": day,
            "model": {"version": "synthetic", "short_hash": "abc"}, "score": None,
            "stops": {"k": {"inspector": "BIZAA", "first": [540, 530, 550, 480, "plan"],
                             "last": [540, 530, 550, 480, "plan"]}}}


class FinalHistoryTests(unittest.TestCase):
    def env(self, pred, actual=None):
        return {"date": "2026-12-11", "model": {"identity": {"model_version": "synthetic", "short_hash": "abc"}},
                "stops": [{"key": "k", "inspector_id": "BIZAA", "actual": actual,
                           "prediction": {"pred_min": pred, "earliest_min": pred - 10,
                                          "latest_min": pred + 10}}]}

    def test_already_resulted_stops_do_not_create_a_forecast(self):
        h = acc.record(None, self.env(540, {"minutes": 540}), 540)
        self.assertEqual(h["stops"], {})

    def test_same_minute_is_not_proof_a_forecast_preceded_the_result(self):
        with mock.patch("arrival_accuracy.arrival_progress.results_today", return_value=({"k": 480}, {})):
            self.assertEqual(acc.score(history(), [])["scored"], 0)

    def test_latest_eligible_snapshot_survives_a_later_result_read_failure(self):
        h = acc.record(None, self.env(540), 480)
        h = acc.record(h, self.env(550), 510)
        h = acc.record(h, self.env(570), 600)  # no result returned during an outage
        with mock.patch("arrival_accuracy.arrival_progress.results_today", return_value=({"k": 560}, {})):
            scored = acc.score(h, [])
        self.assertIsNotNone(scored["last"])
        self.assertEqual(scored["last"]["bias"], -10)

    def test_latest_revision_wins_a_same_minute_tie(self):
        h = acc.record(None, self.env(540), 480)
        h = acc.record(h, self.env(550), 510)
        h = acc.record(h, self.env(570), 510)
        with mock.patch("arrival_accuracy.arrival_progress.results_today", return_value=({"k": 560}, {})):
            self.assertEqual(acc.score(h, [])["last"]["bias"], 10)

    def test_accuracy_budget_stops_starting_additional_database_reads(self):
        tick = [0]
        read = mock.Mock(side_effect=lambda _d: (tick.__setitem__(0, 95), [])[1])
        with tempfile.TemporaryDirectory() as folder:
            store = acc.SnapshotStore(folder)
            store.save(history("2026-12-11"))
            store.save(history("2026-12-10"))
            report = store.report("2026-12-13", read, clock=lambda: tick[0])
        self.assertEqual(read.call_count, 1)
        self.assertEqual(report["days"][1]["state"], "unavailable")

    def test_old_final_score_is_rechecked_under_the_fixed_policy(self):
        h = history("2026-12-09")
        h["score"] = {"stops": 1, "scored": 0, "first": None, "last": None}
        with tempfile.TemporaryDirectory() as folder:
            store = acc.SnapshotStore(folder)
            store.save(h)
            read = mock.Mock(return_value=[])
            store.report("2026-12-14", read)
            self.assertEqual(read.call_count, 1)
            self.assertEqual(store.load(h["date"])["score_policy"], acc.SCORE_POLICY)

    def test_a_score_saved_under_the_policy_before_7_55_is_read_again(self):
        """7.55 leaves called-off stops out of the score; one saved before still holds them."""
        h = history("2026-12-09")
        h.update(score={"stops": 1, "scored": 0, "first": None, "last": None}, score_policy="before-result-workday-v3")
        with tempfile.TemporaryDirectory() as folder:
            store = acc.SnapshotStore(folder)
            store.save(h)
            read = mock.Mock(return_value=[])
            store.report("2026-12-14", read)
            store.report("2026-12-14", read)
            self.assertEqual(read.call_count, 1, "once, and then kept under today's policy")

    def test_updates_are_bounded_and_unchanged_projections_keep_their_first_observation(self):
        h = acc.record(None, self.env(540), 480)
        h = acc.record(h, self.env(540), 500)
        self.assertEqual(h["stops"]["k"]["last"][3], 480)
        for i in range(30):
            h = acc.record(h, self.env(550 + i), 501 + i)
        self.assertLessEqual(len(h["stops"]["k"]["updates"]), acc.MAX_UPDATES)

    def test_midday_model_changes_are_not_labelled_as_one_pack(self):
        h = acc.record(None, self.env(540), 480)
        newer = self.env(550)
        newer["model"]["identity"] = {"model_version": "synthetic-2", "short_hash": "def"}
        h = acc.record(h, newer, 500)
        self.assertEqual(h["model"], {"version": "Mixed models", "short_hash": None})

    def test_friday_scores_wait_until_the_next_working_day_has_ended(self):
        with tempfile.TemporaryDirectory() as folder:
            store = acc.SnapshotStore(folder)
            store.save(history())
            self.assertEqual(store.report("2026-12-13", lambda _d: [])["days"][0]["state"], "so_far")
            self.assertEqual(store.report("2026-12-14", lambda _d: [])["days"][0]["state"], "so_far")
            self.assertEqual(store.report("2026-12-15", lambda _d: [])["days"][0]["state"], "final")

    def test_damaged_nested_history_is_ignored(self):
        for change in (lambda h: h["stops"].update(k={"inspector": "BIZAA", "first": "broken", "last": []}),
                       lambda h: h.update(schema=True), lambda h: h.update(score={"first": "broken"})):
            with self.subTest(change=change), tempfile.TemporaryDirectory() as folder:
                store = acc.SnapshotStore(folder)
                h = history()
                change(h)
                with open(os.path.join(folder, h["date"] + ".json"), "w") as f:
                    json.dump(h, f)
                self.assertIsNone(store.load(h["date"]))

    def test_invalid_calendar_filename_cannot_break_report(self):
        with tempfile.TemporaryDirectory() as folder:
            h = history("2026-99-99")
            with open(os.path.join(folder, h["date"] + ".json"), "w") as f:
                json.dump(h, f)
            self.assertEqual(acc.SnapshotStore(folder).report("2026-12-14", lambda _d: [])["days"], [])


class FinalProgressTests(unittest.TestCase):
    def test_progress_windows_use_full_route_visits_rather_than_inspection_count(self):
        state, model = progress_fixture.ProgressTests._street(object())
        rows = fx.street_rows()
        rows.append(dict(rows[0], InspectionId="819999"))
        env = svc.build_envelope(fx.DAY, rows, fx.SOURCE, state, model, fx.STAMP, actual_rows=fx.actual_rows())
        self.assertTrue(by_id(env)["810005"]["prediction"]["low_confidence"])
    def test_remaining_inspection_at_the_anchor_site_has_no_extra_drive_or_site_time(self):
        env = fx.street_envelope(fx.actual_rows())
        stops = by_id(env)
        self.assertEqual(stops["810004"]["prediction"]["pred_min"], 590)
        self.assertIsNone(stops["810004"]["prediction"]["distance_method"])
        self.assertEqual(stops["810004"]["progress"], "updated")
        self.assertIsNone(stops["810004"]["actual"])


class FinalComparisonTests(unittest.TestCase):
    def test_cached_review_refreshes_its_operational_day_after_midnight(self):
        rt, clock = runtime()
        self.assertEqual(json.loads(rt.review("2026-12-11")[1])["today"], "2026-12-14")
        clock.at += datetime.timedelta(days=1)
        self.assertEqual(json.loads(rt.review("2026-12-11")[1])["today"], "2026-12-15")
    def test_same_address_on_another_permit_is_not_a_type_change(self):
        env = fx.street_envelope()
        actual = dict(fx.review_actual_rows()[2], AccelaID3="99999", RecordID="SYN-OTHER")
        row = review.compare(env, [actual])["rows"][0]
        self.assertEqual(row["result"], "no_projection")
        self.assertFalse(row["type_changed"])

    def test_ambiguous_site_match_does_not_steal_a_different_task(self):
        env = fx.street_envelope()
        actual = dict(fx.actual_rows()[1], InspectionId="99999", InspectionType="Other")
        row = review.compare(env, [actual])["rows"][0]
        self.assertEqual(row["result"], "no_projection")
        self.assertFalse(row["type_changed"])

    def test_unusable_result_cannot_consume_a_fallback_candidate(self):
        actuals = fx.review_actual_rows()[2:3]
        bad = dict(actuals[0], InspectionId="1", CompletedClock="9:00", CompletedAmPm="")
        compared = review.compare(fx.street_envelope(), [bad] + actuals)
        by_key = {r["inspection_id"]: r for r in compared["rows"]}
        self.assertTrue(by_key[actuals[0]["InspectionId"]]["type_changed"])
        self.assertFalse(by_key["1"]["type_changed"])

    def test_multiple_site_results_do_not_choose_a_pair_by_sql_row_order(self):
        a = fx.review_actual_rows()[2]
        b = dict(a, InspectionId="2", InspectionType="Other", CompletedClock="11:40")
        for actuals in ([a, b], [b, a]):
            compared = review.compare(fx.street_envelope(), actuals)
            self.assertEqual(compared["summary"]["matched"], 0)

    def test_same_type_with_a_different_inspection_number_is_not_a_type_change(self):
        actual = dict(fx.review_actual_rows()[2], InspectionType="Final")
        self.assertEqual(review.compare(fx.street_envelope(), [actual])["rows"][0]["result"], "no_projection")
    def test_inspectors_with_only_unentered_stops_remain_in_summary_and_filter(self):
        rt, _clock = runtime()
        body = json.loads(rt.review("2026-12-11")[1])
        self.assertEqual(body["summary"]["completed"], 0)
        self.assertTrue(body["inspectors"])
        self.assertEqual(sum(r["unentered"] for r in body["inspectors"]), body["summary"]["unentered"])

    def test_outside_window_fraction_is_not_rounded_inside_the_flag_threshold(self):
        env = fx.street_envelope()
        stop = next(s for s in env["stops"] if s["inspection_id"] == "810001")
        stop["prediction"].update(pred_min=480, earliest_min=480, latest_min=494.8)
        actuals = fx.actual_rows()[:1]
        actuals[0]["CompletedClock"] = "9:00"  # 540: 45.2 past the edge
        answer = review.compare(env, actuals)
        row = answer["rows"][0]
        self.assertTrue(row["flag"])
        self.assertEqual(row["outside_by"], 46)


class FinalConcurrencyTests(unittest.TestCase):
    def test_read_crossing_midnight_cannot_record_yesterday_as_a_minute_zero_forecast(self):
        store = mock.Mock()
        rt, clock = runtime(store)
        original = rt.route_source.fetch
        def crossed(day):
            clock.at += datetime.timedelta(days=1)
            return original(day)
        rt.route_source.fetch = crossed
        self.assertEqual(rt.predictions(fx.DAY)[0], 200)
        store.record.assert_not_called()
    def check_independent(self, kind):
        entered, release, finished = threading.Event(), threading.Event(), threading.Event()
        store = mock.Mock()
        rt, _clock = runtime(store)
        if kind == "accuracy":
            def held_report(*_args):
                entered.set()
                release.wait(2)
                return {"format": acc.ANSWER_FORMAT, "schema": 1, "today": fx.DAY,
                        "days": [], "totals": acc.totals([])}
            store.report.side_effect = held_report
            run = rt.accuracy
        else:
            original = rt.route_source.fetch
            def held_fetch(day):
                if day != fx.DAY:
                    entered.set()
                    release.wait(2)
                return original(day)
            rt.route_source.fetch = held_fetch
            run = lambda: rt.review("2026-12-11")
        errors = []
        def guarded(fn):
            try:
                fn()
            except Exception as exc:
                errors.append(exc)
        worker = threading.Thread(target=lambda: guarded(run))
        board = threading.Thread(target=lambda: (guarded(lambda: rt.predictions(fx.DAY)), finished.set()))
        try:
            worker.start()
            self.assertTrue(entered.wait(1))
            board.start()
            ready = finished.wait(0.5)
        finally:
            release.set()
            worker.join(3)
            if board.ident:
                board.join(3)
        self.assertFalse(errors)
        self.assertTrue(ready, kind + " blocked today's board")

    def test_accuracy_read_does_not_block_today(self):
        self.check_independent("accuracy")

    def test_past_day_read_does_not_block_today(self):
        self.check_independent("review")

    def test_duplicate_long_reads_return_busy_instead_of_queueing(self):
        store = mock.Mock()
        rt, _clock = runtime(store)
        for lock, call in ((rt._accuracy_lock, rt.accuracy), (rt._review_lock, lambda: rt.review("2026-12-11"))):
            with lock:
                status, body = call()
            self.assertEqual(status, 503)
            self.assertEqual(json.loads(body)["error"], "busy")


if __name__ == "__main__":
    unittest.main()
