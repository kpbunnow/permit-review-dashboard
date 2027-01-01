"""The developer kit's audit (6.89): every registered query checked offline
in CI; the live path (compile, profiled run, row keys, coverage, baselines)
with a synthetic stand-in for SQL Server. Never contacts a database."""
import no_city; no_city.on()  # no test may reach a city server
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import sql_dev as dev  # noqa: E402
import city_baseline as city  # noqa: E402
import sql_discovery as discovery  # noqa: E402
import source_manifest  # noqa: E402
import serve_dashboard as sd  # noqa: E402


def fake_runner(rows_for=None, compile_error=None, failing=(), types=None):
    """A stand-in for sd._run_sql_report: answers shaped like PS_SQL_SCRIPT's,
    with REPORT_SQL_PROFILE's attributes and closing comment when asked."""
    calls = []

    def run(report, selftest=False, request=None, budget=None, worker_pool=None, profile=False):
        src = sd._SQL_REPORTS[report]
        sql = getattr(sd, src["sql"])
        calls.append((report, "NOEXEC ON" in sql, profile))
        if "NOEXEC ON" in sql:
            if report == compile_error:
                exc = sd.SSRSError(500, "compile failed")
                exc.sql_number, exc.sql_line = 207, 12
                raise exc
            return b""
        if report in failing:
            raise sd.SSRSError(403, "no access")
        columns = dev.projection(sql)
        keys = (rows_for or {}).get(report, ["R1", "R2"])
        body = "".join("<Details %s/>" % " ".join(
            '%s%s="%s"' % (src["prefix"], c, k if c == src["key"][0] else ("1" if c in src["key"] else "x"))
            for c in columns) for k in keys)
        kinds = dict.fromkeys(columns, "nvarchar")
        kinds.update((types or {}).get(report, {}))
        extra = (' DashboardProfileColumns="%s" DashboardProfileOpenMs="5" DashboardProfileExecMs="40"'
                 % "|".join("%s:%s" % (c, kinds[c]) for c in columns)) if profile else ""
        xml = ('<Report xmlns="%s" Name="%s" DashboardSource="database"%s><%s><Details_Collection>%s'
               '</Details_Collection></%s></Report>' % (src["ns"], src["name"], extra, src["tablix"], body, src["tablix"]))
        if profile:
            xml += "<!--DashboardProfile read_ms=7 rows=%d-->" % len(keys)
        return xml.encode()
    run.calls = calls
    return run


class OfflineAudit(unittest.TestCase):
    def test_every_registered_query_passes_the_offline_audit(self):
        result = dev.audit(sd)
        self.assertTrue(result["ok"], [(e["report"], e["problems"]) for e in result["queries"]])
        self.assertEqual({e["report"] for e in result["queries"]}, set(sd._SQL_REPORTS))
        self.assertFalse(result["sql_executed"])

    def test_every_query_declares_a_row_key_inside_its_result(self):
        for report, src in sd._SQL_REPORTS.items():
            columns = dev.projection(getattr(sd, src["sql"]))
            self.assertTrue(src.get("key"), report)
            for column in src["key"]:
                self.assertIn(column, columns, report)

    def test_a_query_without_a_key_or_with_a_missing_key_column_is_a_problem(self):
        with mock.patch.dict(sd._SQL_REPORTS["issued"], {"key": ("NoSuchColumn",)}):
            self.assertIn("row key column NoSuchColumn is not in the result", dev.offline_audit(sd, "issued", "issued")["problems"])
        with mock.patch.dict(sd._SQL_REPORTS["issued"], {"key": ()}):
            self.assertTrue(any("declares no row key" in p for p in dev.offline_audit(sd, "issued", "issued")["problems"]))


class AliasChecks(unittest.TestCase):
    def test_aliases_that_differ_only_in_case_are_the_6_85_failure(self):
        sql = ("SELECT A.x, a.y FROM dbo.B1PERMIT A\nOUTER APPLY (SELECT TOP 1 1 AS y FROM dbo.B3ADDRES Z) AS a\nWHERE A.x = 1")
        self.assertTrue(any("used twice" in p and "1011" in p for p in dev.sql_problems(sql)))

    def test_the_same_alias_in_separate_scopes_is_allowed(self):
        sql = ("SELECT A.x FROM t A WHERE EXISTS (SELECT 1 FROM u A WHERE A.id = 1)\n"
               "UNION ALL SELECT A.x FROM v A")
        self.assertEqual(dev.alias_problems(dev._blank(sql)), [])

    def test_a_qualifier_naming_no_table_is_found(self):
        self.assertIn("column qualifier Q names no table or alias in the query",
                      dev.sql_problems("SELECT Q.x FROM dbo.t T WHERE T.y = 1"))
        # Schema-qualified objects and functions are names, not qualifiers.
        self.assertEqual(dev.sql_problems("SELECT T.x, dbo.fn(T.y) AS z FROM dbo.t T JOIN [s].[u] AS U ON U.id = T.id"), [])

    def test_ctes_temporary_tables_and_derived_tables_expose_their_names(self):
        sql = ("WITH c AS (SELECT 1 AS id) SELECT c.id INTO #k FROM c;\n"
               "SELECT #k.id, d.n FROM #k JOIN (SELECT 1 AS n) d ON d.n = #k.id")
        self.assertEqual(dev.alias_problems(dev._blank(sql)), [])

    def test_the_analysis_sees_every_shipped_querys_tables(self):
        for report, src in sd._SQL_REPORTS.items():
            scopes, exposed, _quals = dev.table_scopes(dev._blank(dev.remote_body(getattr(sd, src["sql"]))[0]))
            self.assertTrue(scopes and exposed, report)


class CompileVariant(unittest.TestCase):
    def test_noexec_is_inside_the_remote_text_and_keeps_batch_lines(self):
        for report, src in sd._SQL_REPORTS.items():
            sql = getattr(sd, src["sql"])
            variant = dev.compile_variant(sql)
            body, ok = dev.remote_body(variant)
            original = dev.remote_body(sql)[0]
            self.assertTrue(ok, report)
            self.assertTrue(body.startswith("SET NOEXEC ON; "), report)
            self.assertTrue(body.rstrip().endswith("SET NOEXEC OFF;"), report)
            self.assertEqual(body.split("\n")[1:len(original.split("\n"))], original.split("\n")[1:], report)
            if src.get("linked"):
                self.assertEqual(variant[variant.rindex("EXEC ("):], sql[sql.rindex("EXEC ("):], report)


class LiveAudit(unittest.TestCase):
    def run_audit(self, runner, **kw):
        with mock.patch.object(sd, "_run_sql_report", runner):
            return dev.audit(sd, discovery, live=True, params=kw.pop("params", ["inspections:record=BLD-2099-00001"]), **kw)

    def test_pair_uses_same_inputs_and_excludes_unmeasured_queries_and_values(self):
        for narrow, params, count in ((True, (), 3), (False, (), 16),
                                      (False, ("inspections:record=BLD-2099-00001",), 17)):
            def run(**kw):
                self.assertTrue(kw["live"])
                self.assertEqual(kw["params"], params)
                data = self.run_audit(fake_runner(), params=kw["params"], only=kw["only"],
                                      baseline=dev.read_baseline(kw["baseline"]) if kw["baseline"] else None)
                data["commit"] = "bundled"
                data["queries"][0]["warnings"].append("private marker")
                return data
            with (tempfile.TemporaryDirectory() as temp, mock.patch.object(dev, "run_audit", side_effect=run) as pair,
                  mock.patch.object(city, "fingerprint", return_value=("bundled", "A"))):
                folder = Path(temp)
                summary = city.collect(folder, folder, params, narrow)
                self.assertEqual(pair.call_count, 2)
                self.assertTrue(summary["paired"])
                self.assertEqual(len(dev.read_baseline(folder / "baseline.json")["queries"]), count)
                self.assertEqual(summary["excluded"], ["inspections"] if count == 16 else [])
                self.assertEqual(len(summary["first"]["slowest_sql"]), 3)
                self.assertEqual(summary["repeat"]["queries"]["issued"]["query_ms"], 40)
                self.assertNotIn("private marker", (folder / "TIMINGS.json").read_text())
                self.assertNotIn("BLD-2099", (folder / "TIMINGS.json").read_text())
                self.assertFalse((folder / "first-profile.json").exists())

    def test_preflight_failure_without_query_results_stops_cleanly(self):
        failure = {"ok": False, "problem": "private marker", "commit": "bundled"}
        with (tempfile.TemporaryDirectory() as temp, mock.patch.object(dev, "run_audit", return_value=failure) as run,
              mock.patch.object(city, "fingerprint", return_value=("bundled", "A"))):
            folder = Path(temp)
            with self.assertRaisesRegex(dev.DevError, "preflight") as error:
                city.collect(folder, folder, params=["inspections:record=invalid"])
            self.assertNotIn("private marker", str(error.exception))
            run.assert_called_once()
            self.assertFalse(list(folder.iterdir()))

    def test_failed_repeat_or_changed_candidate_never_publishes_a_baseline(self):
        first = dict(self.run_audit(fake_runner(), only=city.ISSUED, params=[]), commit="bundled")
        bad = dict(self.run_audit(fake_runner(failing=("issued",)), only=city.ISSUED, params=[]), commit="bundled")
        for mode in ("failure", "changed"):
            with (tempfile.TemporaryDirectory() as temp, mock.patch.object(dev, "run_audit", side_effect=[first, bad]),
                  mock.patch.object(city, "fingerprint", return_value=("bundled", "A")) as fp):
                folder = Path(temp)
                if mode == "changed":
                    fp.side_effect = [("bundled", "A")] * 3 + [("bundled", "B")]
                    with self.assertRaises(dev.DevError):
                        city.collect(folder, folder, issued_only=True)
                else:
                    self.assertFalse(city.collect(folder, folder, issued_only=True)["paired"])
                self.assertFalse((folder / "baseline.json").exists())

    def test_the_states_tell_a_live_success_from_everything_else(self):
        result = self.run_audit(fake_runner(failing=("issued",)), params=[])
        self.assertEqual(result["states"]["failed"], ["issued"])
        self.assertEqual(result["states"]["missing required parameters"], ["inspections"])
        self.assertEqual(result["states"]["requires a city workstation"], [])
        self.assertEqual(len(result["states"]["verified"]), len(sd._SQL_REPORTS) - 2)
        entry = next(e for e in result["queries"] if e["report"] == "certificates")
        self.assertEqual(entry["unexpected_values"]["FeeState"], 2)
        self.assertTrue(any(w.startswith("FeeState holds a value") for w in entry["warnings"]))

    def test_each_query_is_compiled_then_run_once_with_its_timings_and_types(self):
        runner = fake_runner()
        result = self.run_audit(runner)
        self.assertTrue(result["ok"], [(e["report"], e["problems"]) for e in result["queries"]])
        for report in sd._SQL_REPORTS:
            self.assertEqual([c[1:] for c in runner.calls if c[0] == report], [(True, False), (False, True)], report)
        entry = next(e for e in result["queries"] if e["report"] == "issued")
        self.assertTrue(entry["compile"]["ok"])
        run = entry["run"]
        self.assertEqual((run["rows"], run["connect_ms"], run["query_ms"], run["read_ms"], run["duplicate_rows"]), (2, 5, 40, 7, 0))
        for name in ("transfer_ms", "check_ms", "total_ms", "bytes"):
            self.assertIsInstance(run[name], int)
        self.assertEqual(entry["columns"][0], {"name": "RecordID", "type": "nvarchar"})
        # The compile run's text was put back.
        self.assertNotIn("NOEXEC", sd.ISSUED_SQL)

    def test_rankings_distinguish_sql_from_total_and_omit_invalid_results(self):
        result = self.run_audit(fake_runner())
        entries = result["queries"][:6]
        for e, query, read in zip(entries, (10, 60, 40, 60, 99, 101), (180, 0, 50, 1, 0, 2)):
            e["run"].update(query_ms=query, read_ms=read, total_ms=100 + query + read)
        entries[-1]["problems"].append("PRIVATE")
        entries[-2]["run"]["query_ms"] = None
        summary = dev.performance_summary(entries)
        self.assertEqual(summary["profiled"], 4)
        self.assertEqual([e["report"] for e in summary["slowest_sql"]], [entries[i]["report"] for i in (1, 3, 2)])
        self.assertEqual([e["report"] for e in summary["slowest_total"]], [entries[i]["report"] for i in (0, 2, 3)])
        self.assertEqual(summary["slowest_total"][0]["largest_phase"], "read_ms")
        self.assertNotIn("PRIVATE", json.dumps(summary))
        self.assertNotIn("BLD-2099", json.dumps(result))

    def test_phase_deltas_support_older_baselines_and_exclude_skipped_reads(self):
        base = dev.baseline_of(self.run_audit(fake_runner()))
        for query in base["queries"].values():
            query["query_ms"] = 60
            query.pop("check_ms")
        result = self.run_audit(fake_runner(), params=[], baseline=base)
        self.assertEqual(result["performance"]["excluded"], ["inspections"])
        for item in result["performance"]["slowest_sql"]:
            self.assertEqual(item["change_ms"]["query_ms"], -20)
            self.assertEqual(item["change_ms"]["connect_ms"], 0)
            self.assertNotIn("check_ms", item["change_ms"])

    def test_wrong_profile_row_count_cannot_be_baselined(self):
        run = fake_runner()

        def wrong(report, **kwargs):
            return run(report, **kwargs).replace(b"read_ms=7 rows=2", b"read_ms=7 rows=0")

        result = self.run_audit(wrong, only=["issued"], params=[])
        self.assertFalse(result["ok"])
        self.assertEqual(result["performance"]["profiled"], 0)

    def test_a_compile_error_stops_that_query_and_reports_numbers_only(self):
        result = self.run_audit(fake_runner(compile_error="tasks"))
        entry = next(e for e in result["queries"] if e["report"] == "tasks")
        self.assertFalse(result["ok"])
        self.assertEqual(entry["compile"]["sql_error"], {"number": 207, "batch_line": 12})
        self.assertNotIn("run", entry)
        self.assertNotIn("compile failed", json.dumps(result))

    def test_repeated_row_keys_are_a_problem(self):
        result = self.run_audit(fake_runner(rows_for={"intake": ["R1", "R1", "R2"]}))
        entry = next(e for e in result["queries"] if e["report"] == "intake")
        self.assertEqual(entry["run"]["duplicate_rows"], 1)
        self.assertIn("1 row(s) repeat the row key RecordID", entry["problems"])
        self.assertNotIn("R1", json.dumps(result))

    def test_a_companion_missing_or_adding_permits_is_a_coverage_problem(self):
        result = self.run_audit(fake_runner(rows_for={"issued": ["R1", "R2", "R3"], "issued_inspections": ["R1", "R9"],
                                                      "issued_contacts": ["R1"]}))
        coverage = {c["view"]: c for c in result["coverage"]}
        self.assertEqual((coverage["issued_inspections"]["missing"], coverage["issued_inspections"]["extra"]), (2, 1))
        self.assertEqual((coverage["issued_contacts"]["missing"], coverage["issued_contacts"]["extra"]), (None, 0))
        entry = next(e for e in result["queries"] if e["report"] == "issued_inspections")
        self.assertIn("2 issued permit(s) have no row", entry["problems"])
        self.assertIn("1 permit(s) are not in issued", entry["problems"])
        self.assertFalse(result["ok"])

    def test_optional_contact_fields_do_not_hide_duplicates_or_extra_permits(self):
        run = fake_runner(rows_for={"issued_contacts": ["R1", "OTHER", "OTHER"]})

        def sparse(report, **kwargs):
            data = run(report, **kwargs)
            if report == "issued_contacts" and data:
                # Only the first row has a phone. NULL attributes are omitted.
                first, rest = data.split(b'RecordID="OTHER"', 1)
                data = first + b'RecordID="OTHER"' + rest.replace(b' Phone="1"', b'')
            return data

        result = self.run_audit(sparse)
        entry = next(e for e in result["queries"] if e["report"] == "issued_contacts")
        self.assertEqual(entry["run"]["rows_missing_key"], 0)
        self.assertEqual(entry["run"]["duplicate_rows"], 1)
        self.assertEqual(next(e["extra"] for e in result["coverage"] if e["view"] == "issued_contacts"), 1)

    def test_bad_selection_never_runs_an_unintended_query(self):
        for only, params in [(["issued", "typo"], []), ([], ["typo:date=SECRET"]),
                             ([], ["route_day:date=SECRET"]), ([], ["route_day:date"]),
                             ([], ["route_day:date=2026-11-30"] * 2), (["issued"], ["route_day:date=2026-11-30"])]:
            runner = fake_runner()
            with self.subTest(only=only, params=params), self.assertRaises(dev.DevError) as error:
                self.run_audit(runner, only=only, params=params)
            self.assertNotIn("SECRET", str(error.exception))
            self.assertEqual(runner.calls, [])
        result = self.run_audit(fake_runner(), only=["inspections"], params=[])
        self.assertFalse(result["ok"])
        self.assertFalse(result["sql_executed"])

    def test_a_refused_answer_does_not_interrupt_the_rest_or_enter_coverage(self):
        run = fake_runner()

        def broken(report, **kwargs):
            return b"<broken>SECRET" if report == "issued" and kwargs.get("profile") else run(report, **kwargs)

        result = self.run_audit(broken)
        entries = {e["report"]: e for e in result["queries"]}
        self.assertFalse(result["ok"])
        self.assertFalse(entries["issued"]["run"]["ok"])
        self.assertTrue(entries["issued_inspections"]["run"]["ok"])
        self.assertFalse(any(c["covers"] == "issued" for c in result["coverage"]))
        self.assertNotIn("SECRET", json.dumps(result))

    def test_a_record_parameter_must_be_given_and_dates_default_to_today(self):
        result = self.run_audit(fake_runner(), params=[])
        entry = next(e for e in result["queries"] if e["report"] == "inspections")
        self.assertNotIn("run", entry)
        self.assertTrue(any("--param inspections:" in w for w in entry["warnings"]))
        self.assertIn("run", next(e for e in result["queries"] if e["report"] == "route_day"))

    def test_baseline_reports_unexpected_column_and_type_changes(self):
        base = dev.baseline_of(self.run_audit(fake_runner()))
        self.assertEqual(base["format"], dev.BASELINE_FORMAT)
        self.assertNotIn("R1", json.dumps(base))
        same = self.run_audit(fake_runner(), baseline=base)
        self.assertTrue(same["ok"])
        changed = self.run_audit(fake_runner(types={"issued": {"Balance": "money"}}), baseline=base)
        entry = next(e for e in changed["queries"] if e["report"] == "issued")
        self.assertIn("column Balance changed type from nvarchar to money with no change to the query", entry["problems"])
        self.assertFalse(changed["ok"])
        # A changed query explains its own column changes: a warning to review.
        edited = json.loads(json.dumps(base))
        edited["queries"]["issued"]["query_sha256"] = "0" * 64
        warned = self.run_audit(fake_runner(types={"issued": {"Balance": "money"}}), baseline=edited)
        entry = next(e for e in warned["queries"] if e["report"] == "issued")
        self.assertEqual(entry["problems"], [])
        self.assertTrue(any("the query changed since the baseline" in w for w in entry["warnings"]))

    def test_baseline_flags_slower_queries_and_far_fewer_rows(self):
        base = dev.baseline_of(self.run_audit(fake_runner(rows_for={"issued": ["R%d" % i for i in range(10)]})))
        base["queries"]["issued"]["total_ms"] = 1
        base["queries"]["tasks"]["total_ms"] = 10 ** 9
        result = self.run_audit(fake_runner(rows_for={"issued": ["R1", "R2"]}), baseline=base)
        issued = next(e for e in result["queries"] if e["report"] == "issued")
        self.assertTrue(any("far fewer rows" in w for w in issued["warnings"]))
        tasks = next(e for e in result["queries"] if e["report"] == "tasks")
        self.assertFalse(any("slower" in w for w in tasks["warnings"]))
        entry = {"query_sha256": "q", "columns": [], "warnings": [], "problems": [], "run": {"total_ms": 20000, "rows": 5}}
        dev.compare_baseline(entry, {"query_sha256": "q", "total_ms": 6000, "rows": 5})
        self.assertEqual(entry["warnings"], ["slower than the baseline: 20000 ms, was 6000 ms"])
        entry = dict(entry, warnings=[], run={"total_ms": 10000, "rows": 5})
        dev.compare_baseline(entry, {"query_sha256": "q", "total_ms": 6000, "rows": 5})
        self.assertEqual(entry["warnings"], [], "within twice the baseline, or within 5 seconds of it")

    def test_profile_reader_ignores_answers_without_one(self):
        self.assertIsNone(dev.answer_profile(b'<Report xmlns="x" Name="y"><T><Details_Collection/></T></Report>'))

    def test_a_failed_run_reports_its_category(self):
        result = self.run_audit(fake_runner(failing=("history",)))
        entry = next(e for e in result["queries"] if e["report"] == "history")
        self.assertFalse(entry["run"]["ok"])
        self.assertIn("the query failed when run", entry["problems"])


class AuditCommand(unittest.TestCase):
    def test_only_a_successful_profiled_run_can_replace_a_baseline(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch("sys.stdout"), mock.patch.object(dev, "run_audit") as run:
            path = Path(tmp) / "baseline.json"
            args = ["audit", "--live", "--write-baseline", str(path)]
            with mock.patch.object(sd, "_run_sql_report", fake_runner()):
                run.return_value = dev.audit(sd, discovery, live=True)
            self.assertEqual(dev.main(args), 0)
            saved = path.read_bytes()
            with mock.patch.object(sd, "_run_sql_report", fake_runner()):
                run.return_value = dev.audit(sd, discovery, live=True, only=["issued"])
            self.assertNotEqual(dev.main(args + ["--only", "issued"]), 0)
            self.assertEqual(path.read_bytes(), saved)
            self.assertIn("issued", dev.read_baseline(path)["queries"])
            for answer in [{"ok": False}, {"ok": False, "queries": []}, {"ok": True, "queries": []},
                           {"ok": True, "queries": [{"report": "issued", "query_sha256": "q",
                               "run": {"ok": True, "rows": 1, "query_ms": None, "read_ms": None, "total_ms": 1}, "columns": []}]}]:
                run.return_value = answer
                self.assertNotEqual(dev.main(args), 0)
                self.assertEqual(path.read_bytes(), saved)
            path.write_text(json.dumps({"format": dev.BASELINE_FORMAT, "queries": {"issued": {"columns":[{}]}}}))
            with self.assertRaises(dev.DevError):
                dev.read_baseline(path)

    def test_a_baseline_needs_live_and_the_file_must_be_a_baseline(self):
        with mock.patch("sys.stdout"):
            self.assertEqual(dev.main(["audit", "--write-baseline", "b.json"]), 2)
        with tempfile.TemporaryDirectory() as tmp:
            other = Path(tmp) / "other.json"
            other.write_text('{"format": "something else"}', encoding="utf-8")
            with self.assertRaises(dev.DevError):
                dev.read_baseline(other)
            with self.assertRaises(dev.DevError):
                dev.write_report(other, {"format": dev.BASELINE_FORMAT}, dev.BASELINE_FORMAT)


class ProfileScript(unittest.TestCase):
    def test_the_script_profiles_only_when_asked_and_the_server_never_asks_for_staff(self):
        script = sd._PS_SQL_SCRIPT
        self.assertIn('$profiling = ($env:REPORT_SQL_PROFILE -eq "1")', script)
        self.assertEqual(script.count("if ($profiling)"), 2)
        spec = sd._SQL_REPORTS["issued"]
        with mock.patch.dict("os.environ", {"REPORT_SQL_PROFILE": "1"}):
            env = sd._sql_report_env(spec, "SELECT 1", 30, {}, None, False)
            self.assertNotIn("REPORT_SQL_PROFILE", env)
            self.assertEqual(sd._sql_report_env(spec, "SELECT 1", 30, {}, None, False, True)["REPORT_SQL_PROFILE"], "1")

    def test_a_profiled_answer_passes_the_servers_own_checks(self):
        data = fake_runner()("issued", profile=True)
        self.assertEqual(sd._database_answer_problem(data, False, ("RecordID",), "issued"), "")
        self.assertEqual(dev.answer_profile(data)["rows"], 2)


class ManifestColumns(unittest.TestCase):
    def test_every_query_s_result_columns_and_key_are_in_the_manifest(self):
        manifest = source_manifest.manifest(sd)
        self.assertEqual(set(manifest["sql_reports"]), set(sd._SQL_REPORTS))
        for report, entry in manifest["sql_reports"].items():
            self.assertEqual(entry["result_columns"], dev.projection(getattr(sd, sd._SQL_REPORTS[report]["sql"])))
            self.assertEqual(tuple(entry["key"]), sd._SQL_REPORTS[report]["key"])
        self.assertEqual(manifest["database_views"]["issued_inspections"]["covers"], {"view": "issued", "every": True})


if __name__ == "__main__":
    unittest.main()
