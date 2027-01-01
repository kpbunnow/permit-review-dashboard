"""6.89: one definition each of completed, outstanding, resulted and
cancelled inspection work (arrival_actuals), the fixed queries held to it,
and the day's completed rows processed once per answer, not once per use.
All synthetic."""

import no_city; no_city.on()  # no test may reach a city server
import importlib.util
import os
import re
import sys
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import arrival_actuals as actuals  # noqa: E402
import arrival_progress  # noqa: E402
import arrival_review  # noqa: E402
import arrival_service as svc  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_dev  # noqa: E402

_spec = importlib.util.spec_from_file_location("fixture_tool", os.path.join(ROOT, "tools", "make_arrival_envelope_fixture.py"))
fx = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fx)


def flat(sql):
    """A query's text as SQL Server runs it, with its whitespace collapsed
    (a count probe's EXEC ('...') AT text is unquoted too)."""
    text = sql_dev.remote_body(sql)[0]
    if text.startswith("EXEC ('"):
        text = text.replace("''", "'")
    return re.sub(r"\s+", " ", text)


def completed_sql(alias):
    return ("ISNULL(%s.INSP_RESULT_TYPE,'') <> '' AND ISNULL(%s.G6_STATUS,'') <> '%s'"
            % (alias, alias, actuals.INSPECTION_RESCHEDULED))


class InspectionStates(unittest.TestCase):
    def test_each_state_has_one_meaning(self):
        cases = [
            # status, result type, completed, outstanding, resulted, cancelled
            ("Scheduled", "", False, True, False, False),
            ("Scheduled", None, False, True, False, False),
            ("Rescheduled", "", False, False, True and False, False),
            ("Approved", "APPROVED", True, False, True, False),
            ("Failed", "DENIED", True, False, True, False),
            ("Insp Cancelled", "DENIED", True, False, True, True),
            ("Cancelled", "", False, False, False, True),
            ("Rescheduled", "APPROVED", False, False, True, False),
            (" scheduled ", "APPROVED", True, False, False, False),
        ]
        for status, kind, done, todo, resulted, cancelled in cases:
            self.assertEqual(actuals.inspection_completed(status, kind), done, (status, kind))
            self.assertEqual(actuals.inspection_outstanding(status, kind), todo, (status, kind))
            self.assertEqual(actuals.inspection_resulted(status, kind), resulted, (status, kind))
            self.assertEqual(actuals.inspection_cancelled(status), cancelled, status)

    def test_called_off_is_read_from_the_status_only(self):
        # D-39. No Access and Not Ready are results, whatever disposition
        # Accela files them under.
        for status, want in (("Cancelled", "cancelled"), ("Insp Cancelled", "cancelled"), (" CANCELLED ", "cancelled"),
                             ("Rescheduled", "rescheduled"), ("RESCHEDULED ", "rescheduled"), ("No Access", ""),
                             ("Not Ready", ""), ("Failed", ""), ("Scheduled", ""), ("", ""), (None, "")):
            self.assertEqual(actuals.inspection_called_off(status), want, status)
            self.assertEqual(svc.called_off({"Status": status}), (want, status if want else None), status)
        # The route and the entered results are two reads: either is enough.
        self.assertEqual(svc.called_off({"Status": "Scheduled"}, {"status": "Cancelled"}), ("cancelled", "Cancelled"))
        self.assertEqual(svc.called_off({"Status": "Rescheduled"}, {"status": "Approved"}), ("rescheduled", "Rescheduled"))
        self.assertEqual(svc.called_off({"Status": "Approved"}, {"status": "Approved"}), ("", None))
        # The route query lists both, and asks for no disposition.
        sql = flat(rs.ROUTE_DAY_SQL)
        self.assertIn("OR B.G6_STATUS LIKE '%%Cancel%%' OR B.G6_STATUS = '%s')" % actuals.INSPECTION_RESCHEDULED, sql)
        self.assertNotIn("DISPOSITION", sql.upper())

    def test_completed_and_outstanding_never_overlap(self):
        for status in ("Scheduled", "Rescheduled", "Approved", "", None, "Cancelled"):
            for kind in ("", "APPROVED", "DENIED", None):
                self.assertFalse(actuals.inspection_completed(status, kind) and actuals.inspection_outstanding(status, kind))

    def test_the_fixed_queries_use_the_same_definitions(self):
        # Completed: Full details (INSPECTIONS_SQL), the issued summary's
        # count (ISSUED_INSPECTIONS_SQL) and both probes that count them.
        probes = dict(rs.DB_PROBES)
        for name, sql in (("INSPECTIONS_SQL", rs.INSPECTIONS_SQL), ("db_inspections_live", probes["db_inspections_live"]),
                          ("db_issued_inspections_live", probes["db_issued_inspections_live"])):
            self.assertIn(completed_sql("I"), flat(sql), name)
        summary = flat(rs.ISSUED_INSPECTIONS_SQL)
        self.assertIn("CASE WHEN " + completed_sql("I") + " THEN 1 ELSE 0 END AS Done", summary)
        self.assertIn("CASE WHEN ISNULL(I.INSP_RESULT_TYPE,'') = '' AND I.G6_STATUS = '%s' THEN 1 ELSE 0 END AS Pending"
                      % actuals.INSPECTION_SCHEDULED, summary)
        # Resulted route stops (6.85) and the completed-inspection actuals.
        self.assertIn("B.G6_STATUS <> '%s' AND ISNULL(B.INSP_RESULT_TYPE,'') <> ''" % actuals.INSPECTION_SCHEDULED,
                      flat(rs.ROUTE_DAY_SQL))
        self.assertIn("NOT IN ('%s','%s')" % (actuals.INSPECTION_RESCHEDULED, actuals.INSPECTION_SCHEDULED),
                      flat(rs.INSPECTION_ACTUALS_SQL))

    def test_no_module_keeps_its_own_copy_of_a_state_rule(self):
        for name in ("arrival_actuals.py", "arrival_review.py", "arrival_service.py", "arrival_progress.py",
                     "arrival_accuracy.py", "arrival_train.py"):
            with open(os.path.join(ROOT, name), encoding="utf-8") as fh:
                text = fh.read()
            body = text.split("def inspection_cancelled", 1)[-1] if name == "arrival_actuals.py" else text
            body = body.split("\n", 3)[-1] if name == "arrival_actuals.py" else body
            self.assertNotIn('"CANCEL" in', body, name)
            self.assertNotIn('!= "SCHEDULED"', text, name)

    def test_order_cleared_reads_the_shared_rule(self):
        row = {"RouteOrder": None, "Status": "Approved", "ResultType": "APPROVED"}
        self.assertTrue(svc.order_cleared(row))
        self.assertFalse(svc.order_cleared(dict(row, Status="Scheduled")))
        self.assertFalse(svc.order_cleared(dict(row, ResultType=None)))
        self.assertFalse(svc.order_cleared(dict(row, RouteOrder="3")))


class ProcessedOnce(unittest.TestCase):
    """The same completed rows were checked twice and their times read four
    times for every answer; now once each."""

    def test_todays_answer_checks_the_completed_rows_once(self):
        rows = fx.actual_rows()
        with mock.patch.object(actuals, "training_stops", wraps=actuals.training_stops) as checks, \
             mock.patch.object(actuals, "parse_minutes", wraps=actuals.parse_minutes) as reads:
            env = fx.street_envelope(rows)
        self.assertEqual(env["progress"]["state"], "applied")
        self.assertEqual(checks.call_count, 1)
        # Once when shown (what was entered), once when checked for progress.
        self.assertEqual(reads.call_count, 2 * len(rows))

    def test_entered_results_are_unchanged(self):
        rows = fx.actual_rows()
        entered, minutes = svc._entered(rows)
        self.assertEqual(svc.entered_results(rows), entered)
        for key, value in minutes.items():
            self.assertIn(key, entered)
            self.assertIsInstance(value, int)

    def test_visits_from_given_stops_match_visits_from_rows(self):
        rows = fx.actual_rows()
        kept, _skipped = actuals.training_stops(rows)
        self.assertEqual(actuals.visits_by_inspector(rows, kept), actuals.visits_by_inspector(rows))


def synthetic_actuals(n):
    """n completed inspections over 20 inspectors, every one at its own site
    and minute (counts only; obviously fake identities)."""
    out = []
    for i in range(n):
        minutes = 7 * 60 + (i // 20) % 600
        out.append({"Agency": "MADISON", "AccelaID1": "26TST", "AccelaID2": "%05d" % i, "AccelaID3": "%05d" % (i * 7),
                    "InspectionId": str(900000 + i), "RecordID": "BLD-2099-%05d" % i, "CompletedDate": "2099-01-05",
                    "CompletedClock": "%d:%02d" % (((minutes // 60) - 1) % 12 + 1, minutes % 60),
                    "CompletedAmPm": "AM" if minutes < 720 else "PM", "InspectorId": "TST%02d" % (i % 20),
                    "Status": "Approved", "ResultType": "APPROVED", "ScheduledDate": "2099-01-05",
                    "Address": "%d Example St" % i, "X": str(800000 + i * 1000), "Y": str(480000 + i * 1000)})
    return out


def best_of(fn, repeat=3):
    best = None
    for _ in range(repeat):
        started = time.perf_counter()
        fn()
        took = time.perf_counter() - started
        best = took if best is None else min(best, took)
    return best


class ScalesLinearly(unittest.TestCase):
    """Automated performance regression checks: the work over a day's
    completed rows grows in step with the rows. A rule that compares every
    row with every other (16 times the work for 4 times the rows) fails;
    machine speed cancels out because the same machine times both sizes."""

    def assert_linear(self, fn, small=2000, factor=4, limit=8.0):
        rows_small, rows_large = synthetic_actuals(small), synthetic_actuals(small * factor)
        fn(rows_small)                      # warm imports and caches
        # Measured again when it looks slow: beside other programs a 6 ms reading
        # was held up and the check failed with nothing wrong. A rule that is
        # really slow is slow each time. (thread_time is no answer: on Windows
        # it moves in steps of 15.6 ms.)
        for _ in range(3):
            a = best_of(lambda: fn(rows_small))
            b = best_of(lambda: fn(rows_large))
            if b / max(a, 1e-6) < limit:
                break
        self.assertLess(b / max(a, 1e-6), limit, "%d rows took %.3fs, %d rows %.3fs" % (small, a, small * factor, b))

    def test_changed_types_do_not_scan_unrelated_permits(self):
        # Count lookups instead of timing the clock. Even one inspector at
        # one address may have results on many different parent records.
        class Projection(dict):
            reads = 0

            def __getitem__(self, key):
                Projection.reads += 1
                return super().__getitem__(key)

        env = fx.street_envelope()
        sample = next(s for s in env["stops"] if s["prediction"])
        env["stops"] = []
        rows = synthetic_actuals(200)
        for i, r in enumerate(rows):
            r.update(InspectionType="Updated", InspectorId="TEST", Address="10 Example St",
                     CompletedClock="%d:%02d" % (7 + i // 60, i % 60))
            parent = dict(agency=r["Agency"], id1=r["AccelaID1"], id2=r["AccelaID2"],
                          id3=r["AccelaID3"], record_id=r["RecordID"])
            env["stops"].append(Projection(sample, parent=parent, key="OLD-" + r["InspectionId"],
                                           address=r["Address"], inspector_id=r["InspectorId"], inspection_type="Prior"))
        result = arrival_review.compare(env, rows)
        self.assertEqual(result["summary"]["matched"], len(rows))
        self.assertTrue(all(r["type_changed"] for r in result["rows"]))
        self.assertLess(Projection.reads, len(rows) * 30)

    def test_progress_checks(self):
        self.assert_linear(arrival_progress.results_today)

    def test_entered_results(self):
        self.assert_linear(svc._entered)

    def test_review_flags(self):
        self.assert_linear(actuals.review)


if __name__ == "__main__":
    unittest.main()
