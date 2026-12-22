"""Roadmap Q3: the developer-only discovery and validation tool.
Synthetic metadata and a faked bridge only; nothing reaches a database."""

import no_city; no_city.on()  # no test may reach a city server
import base64
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.dirname(__file__))
import serve_dashboard as sd  # noqa: E402
import sql_discovery  # noqa: E402
import synthetic_sql_views as syn  # noqa: E402
import make_release  # noqa: E402

FIXTURE = os.path.join(os.path.dirname(__file__), "fixtures", "sql_metadata.json")
TASK_ROWS = (b'<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database">'
             b'<Tasks><Details_Collection>'
             b'<Details RecordID="BLD-2099-0001" ProcessId="1" StepId="3" Task="Example Review" />'
             b'</Details_Collection></Tasks></Report>')


def run(*argv):
    out = io.StringIO()
    code = sql_discovery.main(list(argv), out)
    return code, out.getvalue()


class FixtureDiscoveryTests(unittest.TestCase):
    def test_search_columns_keys_and_references(self):
        code, text = run("search", "SYNTHETIC_EV", "--fixture", FIXTURE)
        self.assertEqual(code, 0)
        self.assertEqual([t["TableName"] for t in json.loads(text)], ["SYNTHETIC_EVENTS", "SYNTHETIC_EVENT_NOTES"])
        cols = json.loads(run("columns", "dbo", "SYNTHETIC_EVENTS", "--fixture", FIXTURE)[1])
        self.assertEqual([c["ColumnName"] for c in cols], ["RecordID", "Seq", "EventType", "EventDate", "Result"])
        keys = json.loads(run("keys", "dbo", "SYNTHETIC_EVENTS", "--fixture", FIXTURE)[1])
        self.assertEqual([k["ColumnName"] for k in keys], ["RecordID", "Seq"])
        refs = json.loads(run("refs", "dbo", "SYNTHETIC_EVENTS", "--fixture", FIXTURE)[1])
        self.assertEqual(refs[0]["ToTable"], "SYNTHETIC_ISSUED")

    def test_the_dictionary_records_metadata_and_leaves_meaning_unknown(self):
        code, text = run("dictionary", "dbo", "SYNTHETIC_ISSUED", "--fixture", FIXTURE)
        self.assertEqual(code, 0)
        self.assertIn("| Valuation | decimal(12,2) | Yes | Unknown | Unknown | Unknown |", text)
        self.assertIn("| RecordID | nvarchar(30) | No | Unknown | PK_SYNTHETIC_ISSUED (primary key) | Unknown |", text)
        self.assertIn("does not prove read access", text)
        _code, notes = run("dictionary", "dbo", "SYNTHETIC_EVENT_NOTES", "--fixture", FIXTURE)
        self.assertIn("| Note | nvarchar(max) |", notes)
        _code, missing = run("dictionary", "dbo", "NOT_THERE", "--fixture", FIXTURE)
        self.assertIn("not visible: no such object, or no permission", missing)

    def test_filters_are_checked_like_request_parameters(self):
        code, text = run("search", "a\x00b", "--fixture", FIXTURE)
        self.assertEqual(code, 2)
        self.assertIn("refused", text)


class FixedQueryTests(unittest.TestCase):
    def test_catalog_queries_are_select_only_over_information_schema_and_bind_their_filters(self):
        for kind, sql in sql_discovery.METADATA_SQL.items():
            self.assertTrue(sql.startswith("SELECT "), kind)
            for word in ("INSERT", "UPDATE", "DELETE", "MERGE", "EXEC", "DROP", "ALTER", "CREATE", "#", "LIKE"):
                self.assertNotIn(word, sql.upper().replace("TABLE_", "").replace("CONSTRAINT_", ""), kind)
            self.assertNotRegex(sql, r"\bsys\.|FROM\s+dbo\.", kind)
            self.assertIn("INFORMATION_SCHEMA.", sql)
            names = ["@p_" + d["name"] for d in sql_discovery.METADATA_PARAMS[kind]]
            self.assertEqual(sd.binding_problems(sql, names), [], kind)
            linked = sql_discovery.query_for(kind, linked=True)
            self.assertEqual(sd.binding_problems(linked, names, "ERDBPROD"), [], kind)

    def test_a_live_run_uses_the_bridge_with_typed_values_and_reports_only_a_category(self):
        captured = {}

        def answer(cmd, **kw):
            captured.update(kw["env"])
            xml = (b'<Report xmlns="DashboardDiscovery" Name="DashboardDiscovery"><Rows><Details_Collection>'
                   b'<Details ColumnName="RecordID" Ordinal="1" DataType="nvarchar" IsNullable="NO" />'
                   b'</Details_Collection></Rows></Report>')
            return subprocess.CompletedProcess(cmd, 0, b"OK:" + base64.b64encode(xml), b"")
        with mock.patch.object(sd.subprocess, "run", answer):
            rows = sql_discovery.run_live("columns", {"schema": "dbo", "table": "SYNTHETIC_ISSUED"}, linked=True)
        self.assertEqual(rows, [{"ColumnName": "RecordID", "Ordinal": "1", "DataType": "nvarchar", "IsNullable": "NO"}])
        self.assertEqual(base64.b64decode(captured["REPORT_SQL_B64"]).decode(),
                         sql_discovery.query_for("columns", linked=True))
        self.assertEqual(json.loads(base64.b64decode(captured["REPORT_SQL_PARAMS_B64"])),
                         [{"n": "@p_schema", "t": "NVarChar", "s": 128, "v": "dbo"},
                          {"n": "@p_table", "t": "NVarChar", "s": 128, "v": "SYNTHETIC_ISSUED"}])
        self.assertNotIn("sql_discovery", sd._SQL_REPORTS)

        def refuse(cmd, **kw):
            return subprocess.CompletedProcess(
                cmd, 0, b"ERR:403:Login failed for user 'EXAMPLE\\someone' on host dbhost.example.com", b"")
        with mock.patch.object(sd.subprocess, "run", refuse):
            code, text = run("columns", "dbo", "SYNTHETIC_ISSUED", "--live")
        self.assertEqual(code, 2)
        self.assertIn("no permission", text)
        for leak in ("someone", "dbhost", "Login failed", "EXAMPLE"):
            self.assertNotIn(leak, text)

    def test_malformed_metadata_answer_is_a_safe_category(self):
        for raw in (b'not xml', b'<Other />'):
            body = b'OK:' + base64.b64encode(raw)
            with self.subTest(body=body), mock.patch.object(sd.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, body, b'')):
                with self.assertRaises(sql_discovery.DiscoveryError) as caught:
                    sql_discovery.run_live('columns', {'schema': 'dbo', 'table': 'SYNTHETIC_ISSUED'})
                self.assertEqual(str(caught.exception), 'invalid metadata answer')


class ValidateTests(unittest.TestCase):
    def _file(self, data):
        fh = tempfile.NamedTemporaryFile(delete=False, suffix=".xml")
        fh.write(data)
        fh.close()
        self.addCleanup(os.unlink, fh.name)
        return fh.name

    def test_an_exported_answer_is_checked_against_its_contract_without_printing_rows(self):
        code, text = run("validate", "tasks", "--answer", self._file(TASK_ROWS))
        self.assertEqual(code, 0)
        report = json.loads(text)
        self.assertEqual((report["ok"], report["rows"]), (True, 1))
        self.assertNotIn("BLD-2099-0001", text)
        self.assertNotIn("Example Review", text)
        wrong = TASK_ROWS.replace(b"DashboardWorkflowTasks", b"Other")
        code, text = run("validate", "tasks", "--answer", self._file(wrong))
        self.assertEqual(code, 1)
        self.assertIn("wrong root or namespace", text)

    def test_a_missing_optional_column_is_named(self):
        rows = (b'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection>'
                b'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="BLD-2099-0001" Task="Permit Issuance" FeeNew="0" Holds="0" />'
                b'</Details_Collection></Issuance></Report>')
        report = json.loads(run("validate", "issuance", "--answer", self._file(rows))[1])
        self.assertFalse(report["ok"])
        self.assertIn("OtherOpenCount", report["problem"])

    def test_a_live_check_of_a_parameterized_view_reports_counts_timing_and_paging(self):
        with syn.register(sd):
            code, text = run("validate", "sqlsyn_events", "--live", "--param", "record=BLD-2099-00001")
            self.assertEqual(code, 0, text)
            report = json.loads(text)
            self.assertEqual((report["ok"], report["rows"], report["next_page"]), (True, 3, True))
            self.assertIn("ms", report)
            self.assertNotIn("Example Check", text)
            code, text = run("validate", "sqlsyn_events", "--live", "--param", "record=BLD 1")
            self.assertEqual(code, 2)
            self.assertIn("record is not a permit or record number", text)

    def test_scoped_file_schema_and_file_failures_are_safe(self):
        with syn.register(sd):
            request = sd.parse_view_request('sqlsyn_events', 'record=BLD-2099-00001')
            body = sd._scope_answer(syn._xml(syn.EVENTS_REPORT, syn.EVENT_ROWS['BLD-2099-00001'][:1]), request)
            for data in (body.replace(b'DashboardSchema="1"', b'DashboardSchema="99"'),
                         body.replace(b' DashboardSchema="1"', b'')):
                code, text = run('validate', 'sqlsyn_events', '--answer', self._file(data), '--param', 'record=BLD-2099-00001')
                self.assertEqual(code, 1)
                self.assertIn('answer schema', text)
            too_big = b'x' * (syn.EVENTS_VIEW['payload']['max_bytes'] + 1)
            self.assertEqual(run('validate', 'sqlsyn_events', '--answer', self._file(too_big))[0], 2)  # required param
            code, text = run('validate', 'sqlsyn_events', '--answer', self._file(too_big), '--param', 'record=BLD-2099-00001')
            self.assertEqual(code, 1)
            self.assertIn('safe limit', text)
        with mock.patch('builtins.open', side_effect=OSError('EXAMPLE-PRIVATE-PATH')):
            code, text = run('validate', 'tasks', '--answer', 'EXAMPLE-PRIVATE-PATH')
        self.assertEqual(code, 2)
        self.assertNotIn('EXAMPLE-PRIVATE-PATH', text)

    def test_unknown_views_and_missing_sources_are_refused(self):
        self.assertEqual(run("validate", "nope", "--answer", self._file(TASK_ROWS))[0], 2)


class NotShippedTests(unittest.TestCase):
    def test_discovery_tooling_and_fixtures_never_reach_staff(self):
        shipped = set(make_release.VERSION_FILES) | set(getattr(make_release, "STAGING_FILES", ()))
        for name in shipped:
            self.assertNotIn("sql_discovery", name)
            self.assertNotIn("sql_metadata", name)
            self.assertNotIn("synthetic_sql", name)


if __name__ == "__main__":
    unittest.main()
