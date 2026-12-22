"""Completed inspections read live (6.72): the arrival model's actuals.

The fixed query's population (the maintainer's "Inspection Data - Actual
Results" report), its registration as a server-read database view and its
count-only probe. Nothing reaches SQL Server. Synthetic values only."""

import no_city; no_city.on()  # no test may reach a city server
import os
import re
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_dev  # noqa: E402

SQL = rs.INSPECTION_ACTUALS_SQL.replace("''", "'")      # as SQL Server runs it


class QueryTests(unittest.TestCase):
    def test_select_only_with_the_date_bound_never_written_in(self):
        self.assertNotRegex(SQL.upper(), r"\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|CREATE|TRUNCATE|GRANT)\b")
        self.assertIn("DECLARE @d date = ?;", SQL)
        self.assertEqual(SQL.count("?"), 1)
        self.assertTrue(rs.INSPECTION_ACTUALS_SQL.rstrip().endswith("EXEC (@q, @p_date) AT ERDBPROD;"))
        self.assertEqual(sd.binding_problems(rs.INSPECTION_ACTUALS_SQL, ["@p_date"], "ERDBPROD"), [])
        self.assertIn("B.G6_COMPL_DD >= @d AND B.G6_COMPL_DD < DATEADD(day, 1, @d)", SQL)

    def test_the_actual_results_report_population(self):
        for rule in ("A.REC_STATUS = 'A' AND B.REC_STATUS = 'A'",
                     "A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning')",
                     "ISNULL(B.G6_STATUS,'') NOT IN ('Rescheduled','Scheduled')"):
            self.assertIn(rule, SQL)

    def test_the_route_order_and_scheduled_day_are_the_inspections_own(self):
        # 6.85: G6ACTION's own columns (V_INSPECTION, joined before, could
        # repeat an inspection through its comment joins).
        self.assertNotIn("V_INSPECTION", SQL)
        self.assertIn("NULLIF(LTRIM(RTRIM(B.G6_REC_TYP)),'') AS RouteOrder", SQL)
        self.assertIn("CONVERT(varchar(10), B.G6_ACT_DD, 23) AS ScheduledDate", SQL)

    def test_the_time_comes_back_as_written_for_the_trainer_to_parse(self):
        self.assertIn("NULLIF(LTRIM(RTRIM(B.G6_COMPL_T2)),'') AS CompletedClock", SQL)
        self.assertIn("NULLIF(LTRIM(RTRIM(B.G6_COMPL_T1)),'') AS CompletedAmPm", SQL)

    def test_the_address_and_coordinates_match_the_route_day_source(self):
        self.assertIn(rs.ROUTE_ADDRESS_SQL, SQL)

    def test_columns_match_the_registration(self):
        spec = sd.DATABASE_VIEWS["inspection_actuals"]
        self.assertEqual(tuple(sql_dev.projection(rs.INSPECTION_ACTUALS_SQL)), spec["required"] + spec["columns"])

    def test_no_contact_fields_are_read(self):
        for name in ("REQUESTOR", "CONTACT", "PHONE", "EMAIL"):
            self.assertNotIn(name, SQL.upper(), name)

    def test_the_only_comment_is_the_result_note_once_per_inspection(self):
        # 6.84 (maintainer): the inspector's result notes on Today's routes.
        self.assertEqual(SQL.upper().count("BACTIVITY_COMMENT"), 1)
        self.assertIn("COMMENT_TYPE = 'Inspection Result Comment'", SQL)
        self.assertIn("SELECT TOP 1 NULLIF(LTRIM(RTRIM(COALESCE(", SQL)
        self.assertIn("rc.G6_ACT_NUM = B.G6_ACT_NUM", SQL)
        # Trimmed below the view's value budget, so a long note never fails the answer.
        self.assertIn("CASE WHEN LEN(nt.Note) > 300 THEN LEFT(nt.Note, 297) + N'...' ELSE nt.Note END AS ResultComment", SQL)
        self.assertLess(300, sd.DATABASE_VIEWS["inspection_actuals"]["payload"]["max_value_chars"])

    def test_the_note_is_never_part_of_an_approval(self):
        import arrival_actuals
        self.assertNotIn("ResultComment", arrival_actuals.FINGERPRINT_FIELDS)

    def test_the_inspector_is_the_results_own(self):
        # 6.83 (maintainer): code and name from the same G6ACTION row.
        self.assertIn("NULLIF(LTRIM(RTRIM(B.GA_USERID)),'') AS InspectorId", SQL)
        self.assertIn("NULLIF(LTRIM(RTRIM(B.GA_FNAME)),'') AS InspectorFirst", SQL)
        self.assertIn("NULLIF(LTRIM(RTRIM(B.GA_LNAME)),'') AS InspectorLast", SQL)

    def test_one_row_over_the_budget_so_an_overflow_is_refused_not_cut(self):
        budget = sd.DATABASE_VIEWS["inspection_actuals"]["payload"]
        self.assertEqual(int(re.search(r"TOP \((\d+)\)", SQL).group(1)), budget["max_rows"] + 1)

    def test_the_probe_counts_the_same_population_for_yesterday(self):
        probe = dict(sd.DB_PROBES)["db_inspection_actuals_live"]
        self.assertTrue(probe.startswith("EXEC ('SELECT COUNT_BIG(*) "))
        self.assertIn(rs.remote_text(rs.INSPECTION_ACTUALS_FROM_SQL), probe)
        self.assertIn("DATEADD(day, -1, CAST(GETDATE() AS date))", probe)


class RegistrationTests(unittest.TestCase):
    def test_a_server_read_view_with_a_required_date(self):
        spec = sd.DATABASE_VIEWS["inspection_actuals"]
        self.assertEqual(spec["reader"], "server")
        self.assertFalse(spec["need_rows"])                 # a weekend is a real, empty answer
        self.assertEqual(sd._SQL_REPORTS["inspection_actuals"]["linked"], "ERDBPROD")
        self.assertEqual(sd.source_contract_problems("inspection_actuals", spec), [])
        for bad in ("", "date=2026-13-01", "date=x"):
            with self.assertRaises(sd.ParameterError, msg=bad):
                sd.parse_view_request("inspection_actuals", bad)
        self.assertEqual(sd.parse_view_request("inspection_actuals", "date=2026-12-11").scope, "date=2026-12-11")


if __name__ == "__main__":
    unittest.main()
