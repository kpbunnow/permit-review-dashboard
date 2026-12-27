"""Roadmap DEV2 (6.28): SQL authored as plain text, generated remote quoting,
full-projection preflight and numeric SQL error places. Synthetic only: no
SQL Server, PowerShell or city system is used."""
import no_city; no_city.on()  # no test may reach a city server
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT)]
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_dev as dev  # noqa: E402
import sql_discovery as discovery  # noqa: E402

SOURCE = (ROOT / "report_scripts.py").read_text(encoding="utf-8")


class GeneratorTests(unittest.TestCase):
    def test_quotes_are_generated_and_round_trip(self):
        plain = "\nSELECT 'a' AS A, NULLIF(x,'') AS B -- the applicant's note\nFROM t;\n"
        batch = rs.remote_batch(plain)
        self.assertEqual(batch, "\nDECLARE @q nvarchar(max) = N'" + plain.replace("'", "''") + "';\nEXEC (@q) AT ERDBPROD;\n")
        self.assertEqual(dev.remote_body(batch), (plain, True))
        # 6.12: a quote in a comment ended the hand-written N'...' early.
        self.assertEqual(dev.sql_problems(batch), [])
        self.assertTrue(dev.sql_problems("DECLARE @q nvarchar(max) = N'SELECT 1 -- it's\n';\nEXEC (@q) AT ERDBPROD;"))

    def test_count_probe_shares_the_plain_predicate(self):
        probe = rs.remote_count("FROM t WHERE s = 'A'")
        self.assertEqual(probe, "EXEC ('SELECT COUNT_BIG(*) FROM t WHERE s = ''A''') AT ERDBPROD")
        self.assertEqual(dict(rs.DB_PROBES)["db_tasks_live"], rs.remote_count(rs.TASKS_CANDIDATE_FROM_SQL))

    def test_parameterized_scope_keeps_markers_and_bind_order(self):
        batch = rs.remote_batch("\nSELECT a AS A FROM t WHERE r = ? AND d >= ?;\n", params=("@p_record", "@p_since"))
        self.assertTrue(batch.rstrip().endswith("EXEC (@q, @p_record, @p_since) AT ERDBPROD;"))
        self.assertEqual(sd.binding_problems(batch, ["@p_record", "@p_since"], "ERDBPROD"), [])
        self.assertTrue(sd.binding_problems(batch, ["@p_since", "@p_record", "@p_extra"], "ERDBPROD"))

    def test_remote_text_is_only_written_by_the_generator(self):
        # Hand-doubled remote batches are what broke 6.11 and 6.12; every
        # linked query and probe now goes through remote_batch/remote_count.
        self.assertEqual(SOURCE.count("DECLARE @q nvarchar(max) = N'"), 1)
        self.assertEqual(SOURCE.count('"EXEC (' + "'"), 1)   # remote_count's own text alone
        linked = [spec["sql"] for spec in sd._SQL_REPORTS.values() if spec.get("linked")]
        self.assertTrue(linked)
        for name in linked:
            # 7.41: record_contacts_sql is remote_batch over one shared body.
            if name == "SITE_PLACES_SQL":                # built by site_plan_approvals.places_sql (TRIAL-96-G)
                self.assertIn("    return rs.remote_batch(\n", (ROOT / "site_plan_approvals.py").read_text(encoding="utf-8"))
                continue
            self.assertRegex(SOURCE, r"\n" + name + r" = (remote_batch|record_contacts_sql)\(", name)
        self.assertIn("    return remote_batch(_RECORD_CONTACTS_SQL.replace(", SOURCE)

    def test_live_queries_share_one_street_address_expression(self):
        # 6.30 audit: the four copies became ADDRESS_LINE_SQL; keep it one.
        # 6.70: ROUTE_ADDRESS_SQL is the second, deliberately different: the
        # route sheet's own order (unit before the street, no "#"), which the
        # arrival model's address keys were learned from.
        self.assertEqual(SOURCE.count("+ CASE WHEN ISNULL(y.B1_HSE_FRAC_NBR_START,'')"), 2)
        self.assertIn(rs.remote_text(rs.ROUTE_ADDRESS_SQL), rs.ROUTE_DAY_SQL)
        self.assertNotIn("#", rs.ROUTE_ADDRESS_SQL)
        for name in ("HISTORIC_SQL", "TASKS_SQL", "ISSUANCE_SQL", "ISSUED_SQL"):
            self.assertIn(rs.remote_text(rs.ADDRESS_LINE_SQL), getattr(rs, name), name)


class ProjectionTests(unittest.TestCase):
    def test_comment_markers_in_literals_do_not_hide_columns_or_create_placeholders(self):
        for text in ("-- quoted", "/* PLACEHOLDER */", "it's -- text", "/* a */ -- b"):
            sql = "SELECT '" + text.replace("'", "''") + "' AS RecordID, 1 AS N FROM t"
            self.assertEqual(dev.projection(sql), ["RecordID", "N"])
            self.assertEqual(dev.projection_problems(sql, ("RecordID", "N")), [])
            self.assertEqual(dev.sql_problems(sql), [])

    def test_set_operation_output_names_come_from_the_first_select(self):
        for op in ("UNION ALL", "UNION", "INTERSECT", "EXCEPT"):
            self.assertEqual(dev.projection("SELECT a AS RecordID " + op + " SELECT b AS OtherName FROM t"), ["RecordID"])
            self.assertIn("result lacks contract column RecordID",
                          dev.projection_problems("SELECT a AS WrongName " + op + " SELECT b AS RecordID FROM t", ("RecordID",)))

    def test_every_registered_query_has_a_named_result_with_its_contract_columns(self):
        for report, spec in sd._SQL_REPORTS.items():
            sql = getattr(sd, spec["sql"])
            contract = sd.DATABASE_VIEWS.get(report, {})
            needed = tuple(contract.get("required", ())) + tuple(contract.get("columns", ()))
            self.assertEqual(dev.sql_problems(sql), [], report)
            self.assertEqual(dev.projection_problems(sql, needed), [], report)
            self.assertTrue(dev.inspect_source(sd, report)["ok"], report)

    def test_the_result_select_is_the_last_one_not_into_a_staging_table(self):
        sql = rs.remote_batch("\nSELECT a, b INTO #s FROM t;\nSELECT s.a AS RecordID, COUNT(*) AS N, s.[b]\nFROM #s AS s GROUP BY s.a, s.b;\nDROP TABLE #s;\n")
        self.assertEqual(dev.projection(sql), ["RecordID", "N", "b"])
        self.assertEqual(dev.projection("SELECT TOP (5) DISTINCT x.Id FROM x"), ["Id"])

    def test_projection_problems_name_what_is_wrong(self):
        self.assertEqual(dev.projection_problems("SELECT a AS A, a AS A, b + 1 FROM t", ("A", "Missing")),
                         ["a result column has no name (add AS <name>)", "result column A appears more than once",
                          "result lacks contract column Missing"])
        self.assertEqual(dev.projection_problems("DROP TABLE #x"), ["no result SELECT found"])
        self.assertIn("a /* NAME */ splice placeholder was not replaced",
                      dev.sql_problems(rs.remote_batch("SELECT a AS A /* TASK_CANDIDATES */")))

    def test_a_contract_column_removed_from_the_query_is_caught_offline(self):
        broken = sd.ISSUED_SQL.replace(" AS Balance", " AS Balanse")
        with mock.patch.object(sd, "ISSUED_SQL", broken):
            result = dev.inspect_source(sd, "issued")
        self.assertFalse(result["ok"])
        self.assertIn("result lacks contract column Balance", result["problems"])


def _completed(text):
    return subprocess.CompletedProcess([], 0, text.encode("utf-8"), b"")


class ErrorPlaceTests(unittest.TestCase):
    def test_comparison_failure_names_the_copy_query_that_actually_failed(self):
        failure = sd.SSRSError(500, "PRIVATE driver text", sql_number=207, sql_line=12)
        with mock.patch.object(sd, "_run_sql_report", side_effect=failure):
            result = dev.worker(ROOT, "land_use_live", {"live": True, "params": [], "compare": True, "against": "copy"})
        self.assertEqual(result["answer"]["sql_error"]["query"], "LAND_USE_SQL")
        self.assertNotIn("PRIVATE", repr(result))

    def test_ambiguous_authored_lines_do_not_report_the_first_match_as_certain(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "report_scripts.py").write_text('TEST_SQL = remote_batch("""\nSELECT x AS X\nFROM t\nUNION ALL\nSELECT x AS X\nFROM t\n""")\n', encoding="utf-8")
            with mock.patch.object(sd, "TEST_SQL", rs.remote_batch("\nSELECT x AS X\nFROM t\nUNION ALL\nSELECT x AS X\nFROM t\n"), create=True):
                self.assertIsNone(dev.source_line(folder, "TEST_SQL", 5))

    def run_failing(self, text, request=None):
        with mock.patch.object(sd.subprocess, "run", return_value=_completed(text)):
            with self.assertRaises(sd.SSRSError) as caught:
                sd._run_sql_report("issued", request=request)
        return caught.exception

    def test_number_and_batch_line_are_kept_apart_from_the_message(self):
        exc = self.run_failing("ERR:500:SQL#102@12:Incorrect syntax near 'EXAMPLE'.")
        self.assertEqual((exc.sql_number, exc.sql_line), (102, 12))
        self.assertNotIn("SQL#", exc.message)
        self.assertIn("Incorrect syntax", exc.message)          # staff detail unchanged
        plain = self.run_failing("ERR:500:no place given")
        self.assertEqual((plain.sql_number, plain.sql_line), (None, None))

    def test_the_developer_report_has_numbers_and_the_authored_line_never_the_message(self):
        failure = sd.SSRSError(500, "PRIVATE driver text EXAMPLE-HOST", sql_number=207, sql_line=12)
        with mock.patch.object(discovery, "validate", side_effect=discovery.DiscoveryError("query failed", discovery.sql_place(failure))):
            result = dev.worker(ROOT, "issued", {"live": True, "params": []})
        place = result["answer"]["sql_error"]
        self.assertEqual((place["number"], place["batch_line"], place["query"]), (207, 12, "ISSUED_SQL"))
        line = SOURCE.split("\n")[place["source_line"] - 1]
        self.assertEqual(line.strip(), dev.remote_body(sd.ISSUED_SQL)[0].split("\n")[11].strip())
        self.assertNotIn("PRIVATE", repr(result))
        with mock.patch.object(sd, "_run_sql_report", side_effect=failure):
            shape = dev.worker(ROOT, "land_use_live", {"live": True, "params": []})
        self.assertEqual(shape["answer"]["sql_error"]["number"], 207)
        self.assertNotIn("PRIVATE", repr(shape))

    def test_powershell_writes_numbers_only_and_drops_them_for_its_own_refusals(self):
        script = rs.PS_SQL_SCRIPT
        self.assertIn('$diag = "SQL#" + [string]$n + "@" + [string]$e.LineNumber + ":"', script)
        self.assertIn('[Console]::Out.Write("ERR:" + $code + ":" + $diag + $msg)', script)
        self.assertEqual(script.count('$diag = ""'), 3)


if __name__ == "__main__":
    unittest.main()
