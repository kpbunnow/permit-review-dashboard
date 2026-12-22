"""Roadmap Q2 (6.00): typed, bound request parameters. Values are checked
before anything runs, reach SQL Server only as typed parameters (never SQL
text, also across the linked-server hop), and never appear in logs or error
text. Scoped answers say what they answer; paging positions are bound to their
list. Nothing reaches a database (tests/synthetic_sql_views.py fakes it)."""

import no_city; no_city.on()  # no test may reach a city server
import base64
import http.client
import logging
import os
import shutil
import sys
import tempfile
import threading
import unittest
import xml.etree.ElementTree as ET
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(__file__))
import report_scripts  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import synthetic_sql_views as syn  # noqa: E402

PERMIT = "BLD-2099-00001"


class NormalizationTests(unittest.TestCase):
    def norm(self, d, raw):
        return sd._normalize_param(dict(d, name="x"), raw)

    def test_record_numbers_are_upper_cased_and_limited_to_their_characters(self):
        d = {"type": "record", "max_len": 20}
        self.assertEqual(self.norm(d, " bld-2099-00001 "), PERMIT)
        for bad in ("BLD 2099", "BLD'--", "-BLD", "A" * 21, "BLD%", "BLD;DROP", "ВLD"):
            with self.assertRaises(sd.ParameterError, msg=bad):
                self.norm(d, bad)

    def test_text_is_nfc_trimmed_literal_and_bounded(self):
        d = {"type": "text", "max_len": 10}
        self.assertEqual(self.norm(d, " Café "), "Café")
        self.assertEqual(self.norm(d, "50% _off'"), "50% _off'")     # literal: bound, never a pattern
        for bad in ("a\x00b", "line\nbreak", "   ", "x" * 11):
            with self.assertRaises(sd.ParameterError):
                self.norm(d, bad)

    def test_dates_are_real_calendar_days_in_range(self):
        d = {"type": "date", "min": "2020-01-01", "max": "2030-12-31"}
        self.assertEqual(self.norm(d, "2028-02-29"), "2028-02-29")
        for bad in ("2027-02-29", "2026-13-01", "2026-1-5", "2019-12-31", "2026-11-02T00:00", "11/02/2026"):
            with self.assertRaises(sd.ParameterError, msg=bad):
                self.norm(d, bad)

    def test_whole_numbers_and_enums(self):
        self.assertEqual(self.norm({"type": "int", "min": 1, "max": 50}, "007"), "7")
        for bad in ("0", "51", "1.5", "1e2", " 3", "-"):
            with self.assertRaises(sd.ParameterError, msg=bad):
                self.norm({"type": "int", "min": 1, "max": 50}, bad)
        self.assertEqual(self.norm({"type": "enum", "values": ("BLD", "ZON")}, "ZON"), "ZON")
        with self.assertRaises(sd.ParameterError):
            self.norm({"type": "enum", "values": ("BLD", "ZON")}, "zon")

    def test_an_empty_value_is_refused_for_every_type(self):
        for d in ({"type": "record", "max_len": 5}, {"type": "text", "max_len": 5}, {"type": "date"},
                  {"type": "int", "min": 0, "max": 1}, {"type": "enum", "values": ("A",)}, {"type": "cursor"}):
            with self.assertRaises(sd.ParameterError):
                self.norm(d, "")


class RequestTests(unittest.TestCase):
    def setUp(self):
        self._reg = syn.register(sd)
        self._reg.__enter__()

    def tearDown(self):
        self._reg.__exit__(None, None, None)

    def test_canonical_scope_is_declared_order_with_defaults(self):
        a = sd.parse_view_request("sqlsyn_events", "record=bld-2099-00001")
        b = sd.parse_view_request("sqlsyn_events", "limit=3&record=BLD-2099-00001")
        self.assertEqual(a.scope, b.scope)
        self.assertEqual(a.key, b.key)
        self.assertEqual(a.scope, "limit=3&record=BLD-2099-00001")
        c = sd.parse_view_request("sqlsyn_issued", "since=2026-11-01")
        self.assertEqual(c.values, (("since", "2026-11-01"), ("kind", None)))      # optional -> SQL NULL

    def test_refusals_name_the_parameter_never_the_value(self):
        secret = "ZZSECRET99"
        cases = [
            ("sqlsyn_events", ""),                                       # required missing
            ("sqlsyn_events", "record=%s&record=%s" % (secret, secret)),  # duplicate
            ("sqlsyn_events", "record=%s&colour=%s" % (secret, secret)),  # unknown
            ("sqlsyn_events", "record="),                                # empty
            ("sqlsyn_events", "record=%s;x" % secret),                   # malformed
            ("sqlsyn_events", "record=%s&limit=%s" % (secret, secret)),   # wrong type
            ("sqlsyn_events", "record=%s&after=%s" % (secret, secret)),   # forged cursor
            ("sqlsyn_events", "record=" + "A" * 2000),                  # too long
            ("sqlsyn_events", "record=%FF"),                             # not UTF-8
            ("tasks", "record=%s" % secret),                             # an unparameterized view
        ]
        for view_id, query in cases:
            with self.assertRaises(sd.ParameterError, msg=query) as caught:
                sd.parse_view_request(view_id, query)
            self.assertNotIn(secret, str(caught.exception))
            self.assertNotIn("A" * 20, str(caught.exception))

    def test_bound_values_are_typed_and_sized(self):
        r = sd.parse_view_request("sqlsyn_events", "record=bld-2099-00001&limit=5")
        self.assertEqual(r.bound(), [
            {"n": "@p_limit", "t": "Int", "s": 0, "v": "6"},
            {"n": "@p_record", "t": "NVarChar", "s": 30, "v": PERMIT},
            {"n": "@p_after_1", "t": "NVarChar", "s": 400, "v": None},
        ])
        self.assertEqual([p["n"] for p in r.bound()], sd.bound_parameter_names(sd.DATABASE_VIEWS["sqlsyn_events"]))

    def test_a_cursor_only_continues_its_own_list(self):
        r = sd.parse_view_request("sqlsyn_events", "record=" + PERMIT)
        cursor = sd.make_cursor(r, ["003"])
        nxt = sd.parse_view_request("sqlsyn_events", "record=%s&after=%s" % (PERMIT, cursor))
        self.assertEqual(nxt.keyset, ("003",))
        for other in ("record=BLD-2099-00002&after=%s" % cursor,             # another permit
                      "record=%s&limit=4&after=%s" % (PERMIT, cursor)):      # another page size
            with self.assertRaises(sd.ParameterError):
                sd.parse_view_request("sqlsyn_events", other)
        with mock.patch.dict(sd.DATABASE_VIEWS["sqlsyn_events"], {"schema": 2}):   # another format version
            with self.assertRaises(sd.ParameterError):
                sd.parse_view_request("sqlsyn_events", "record=%s&after=%s" % (PERMIT, cursor))

    def test_paging_walks_every_row_once_in_key_order(self):
        seen, query = [], "record=" + PERMIT
        for _ in range(10):
            data = sd.fetch_database_view_with_cache("sqlsyn_events", sd.parse_view_request("sqlsyn_events", query))[0]
            root = ET.fromstring(data)
            seen += [el.get("Seq") for el in root.iter("{%s}Details" % syn.NS)]
            cursor = sd.answer_next_cursor(data)
            if not cursor:
                break
            query = "record=%s&after=%s" % (PERMIT, cursor)
        self.assertEqual(seen, ["%03d" % n for n in range(1, 8)])

    def test_a_page_with_more_rows_than_asked_for_is_refused(self):
        r = sd.parse_view_request("sqlsyn_events", "record=" + PERMIT)
        rows = syn.EVENT_ROWS[PERMIT][:5]
        with mock.patch.object(sd, "_run_sql_report", return_value=syn._xml(syn.EVENTS_REPORT, rows)):
            with self.assertRaises(sd.SSRSError) as caught:
                sd._fetch_database_view("sqlsyn_events", r)
        self.assertEqual(caught.exception.http_code, 502)

    def test_driver_messages_lose_the_bound_values(self):
        executor = syn.Executor()
        executor.fail_with = "ERR:500:Conversion failed when converting '%s' near 'BLD'" % PERMIT
        with mock.patch.object(sd.subprocess, "run", executor):
            r = sd.parse_view_request("sqlsyn_events", "record=" + PERMIT)
            with self.assertRaises(sd.SSRSError) as caught:
                sd._fetch_database_view("sqlsyn_events", r)
        self.assertNotIn(PERMIT, caught.exception.message)
        self.assertNotIn("Conversion failed", caught.exception.message)

    def test_scoped_caches_share_one_scope_and_separate_others(self):
        executor = syn.Executor()
        caches = sd._ScopedCaches(2, 10 ** 6)
        with mock.patch.object(sd.subprocess, "run", executor), \
             mock.patch.object(sd, "_scoped_caches", caches), \
             mock.patch.object(sd, "CACHE_TTL_SECONDS", 60):
            one = sd.parse_view_request("sqlsyn_issued", "since=2026-11-01")
            same = sd.parse_view_request("sqlsyn_issued", "since=2026-11-01")
            other = sd.parse_view_request("sqlsyn_issued", "since=2026-12-01")
            a = sd.fetch_database_view_with_cache("sqlsyn_issued", one)[0]
            b = sd.fetch_database_view_with_cache("sqlsyn_issued", same)[0]
            c = sd.fetch_database_view_with_cache("sqlsyn_issued", other)[0]
            self.assertIs(a, b)
            self.assertEqual(len(executor.calls), 2)
            self.assertNotEqual(a, c)
            sd.fetch_database_view_with_cache("sqlsyn_issued", sd.parse_view_request("sqlsyn_issued", "since=2026-11-20"))[0]
            self.assertEqual(len(caches), 2)                  # bounded: the oldest scope was dropped

    def test_scoped_caches_are_bounded_by_bytes(self):
        executor = syn.Executor()
        caches = sd._ScopedCaches(50, 1)
        with mock.patch.object(sd.subprocess, "run", executor), mock.patch.object(sd, "_scoped_caches", caches):
            for since in ("2026-11-01", "2026-11-02", "2026-11-03"):
                sd.fetch_database_view_with_cache("sqlsyn_issued", sd.parse_view_request("sqlsyn_issued", "since=" + since))[0]
        self.assertEqual(len(caches), 0)  # oversized entries are served but not retained


class BindingProofTests(unittest.TestCase):
    LINKED = ("DECLARE @q nvarchar(max) = N'SELECT a FROM t WHERE r = ? AND d >= ?';\n"
              "EXEC (@q, @p_record, @p_since) AT ERDBPROD;")

    def test_a_bound_linked_query_passes(self):
        self.assertEqual(sd.binding_problems(self.LINKED, ["@p_record", "@p_since"], "ERDBPROD"), [])

    def test_unsafe_or_mismatched_binding_is_caught(self):
        names = ["@p_record", "@p_since"]
        bad = {
            "concatenated": self.LINKED.replace("N'SELECT a FROM t WHERE r = ? AND d >= ?'",
                                                "N'SELECT a FROM t WHERE r = ''' + @p_record + N''' AND d >= ?'"),
            "order": self.LINKED.replace("@p_record, @p_since", "@p_since, @p_record"),
            "markers": self.LINKED.replace("AND d >= ?", "AND d >= GETDATE()"),
            "named remotely": self.LINKED.replace("r = ?", "r = @p_record"),
            "other server": self.LINKED.replace("AT ERDBPROD", "AT OTHERSRV"),
            "sp_executesql": self.LINKED + "\nEXEC sp_executesql @q;",
            "unbound": "DECLARE @q nvarchar(max) = N'SELECT 1';\nEXEC (@q) AT ERDBPROD;",
        }
        for why, sql in bad.items():
            self.assertNotEqual(sd.binding_problems(sql, names, "ERDBPROD"), [], why)

    def test_local_queries_use_named_parameters(self):
        self.assertEqual(sd.binding_problems("SELECT a FROM t WHERE r = @p_record", ["@p_record"]), [])
        self.assertNotEqual(sd.binding_problems("SELECT a FROM t", ["@p_record"]), [])
        self.assertNotEqual(sd.binding_problems("SELECT a FROM t WHERE r = ?", ["@p_record"]), [])

    def test_registration_refuses_a_view_whose_query_does_not_bind(self):
        spec = dict(syn.ISSUED_VIEW)
        with mock.patch.object(sd, "SYNTH_ISSUED_SQL", "SELECT 1", create=True), \
             mock.patch.object(sd, "SYNTH_TIMEOUT", 10, create=True):
            with self.assertRaises(ValueError):
                sd.register_database_view("sqlsyn_issued", spec, dict(syn.ISSUED_REPORT))
        self.assertNotIn("sqlsyn_issued", sd.DATABASE_VIEWS)

    def test_parameter_definitions_are_checked(self):
        base = dict(syn.ISSUED_VIEW)
        for params in (({"name": "Since", "type": "date"},),
                       ({"name": "q", "type": "text"},),                   # no max_len
                       ({"name": "q", "type": "regex", "max_len": 5},),
                       ({"name": "n", "type": "int", "min": 5, "max": 1},),
                       ({"name": "k", "type": "enum", "values": ()},),
                       ({"name": "a", "type": "cursor"},),                  # cursor without paging
                       ({"name": "d", "type": "date", "default": "2026-02-30"},),
                       ({"name": "a", "type": "date"}, {"name": "a", "type": "date"})):
            problems = sd.query_parameter_problems(dict(base, params=params))
            self.assertNotEqual(problems, [], params)

    def test_the_powershell_bridge_binds_with_explicit_types(self):
        script = report_scripts.PS_SQL_SCRIPT
        self.assertIn("function Add-DashboardParams", script)
        self.assertIn("[System.Data.SqlDbType]::NVarChar, $size", script)
        self.assertIn("[System.Data.SqlDbType]::Date", script)
        self.assertIn("[System.Data.SqlDbType]::Int", script)
        self.assertNotIn("AddWithValue", script)
        self.assertNotIn("@(ConvertFrom-Json", script)     # 5.1 would wrap the whole array as one item
        self.assertIn("'^@p_[a-z][a-z0-9_]{0,30}$'", script)
        self.assertEqual(sd._PARAM_NAME.pattern, r"^[a-z][a-z0-9_]{0,30}$")
        self.assertTrue(all(ord(c) < 128 for c in script))

    def test_unparameterized_runs_send_no_parameters(self):
        captured = {}

        def fake(cmd, **kw):
            captured.update(kw["env"])
            return mock.Mock(stdout=b"OK:" + base64.b64encode(b"<x/>"), stderr=b"")
        with mock.patch.dict(os.environ, {"REPORT_SQL_PARAMS_B64": "stale"}), \
             mock.patch.object(sd.subprocess, "run", fake):
            sd._run_sql_report("tasks")
        self.assertNotIn("REPORT_SQL_PARAMS_B64", captured)


class HandlerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._old_cwd = os.getcwd()
        cls._tmp = tempfile.TemporaryDirectory()
        os.chdir(cls._tmp.name)
        cls.server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        os.chdir(cls._old_cwd)
        cls._tmp.cleanup()

    def _req(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request("GET", path)
            resp = conn.getresponse()
            return resp.status, dict(resp.getheaders()), resp.read()
        finally:
            conn.close()

    def test_refused_requests_never_start_a_query_and_logs_drop_values(self):
        with syn.register(sd) as executor, self.assertLogs("permit_dashboard", logging.INFO) as logs:
            for query in ("", "record=%s&record=%s" % (PERMIT, PERMIT), "record=%s&sort=Seq" % PERMIT,
                          "record=%s%%27%%3B" % PERMIT, "record=%s&after=AAAA" % PERMIT):
                status, _h, body = self._req("/db/sqlsyn_events.xml?" + query)
                self.assertEqual(status, 400, query)
                self.assertNotIn(PERMIT.encode(), body)
            self.assertEqual(executor.calls, [])
            status, headers, body = self._req("/db/sqlsyn_events.xml?record=" + PERMIT.lower())
            self.assertEqual(status, 200)
            self.assertEqual(headers["X-Dashboard-Scope"], "limit=3&record=" + PERMIT)
            cursor = headers["X-Dashboard-Next-Cursor"]
            self.assertIn(('DashboardNextCursor="%s"' % cursor).encode(), body)
            status, headers, _b = self._req("/db/sqlsyn_events.xml?record=%s&after=%s" % (PERMIT, cursor))
            self.assertEqual(status, 200)
        self.assertFalse(any(PERMIT in line or PERMIT.lower() in line for line in logs.output), logs.output)
        self.assertTrue(any("?[parameters]" in line for line in logs.output))

    def test_shipped_views_refuse_parameters_they_do_not_declare(self):
        with mock.patch.object(sd, "_run_sql_report") as run:
            status, _h, _b = self._req("/db/tasks.xml?record=X")
        self.assertEqual(status, 400)
        run.assert_not_called()

    def test_unexpected_scoped_failure_does_not_log_or_echo_private_values(self):
        private = PERMIT + ' EXAMPLE-PRIVATE-HOST'
        with syn.register(sd), mock.patch.object(sd, '_fetch_database_view', side_effect=RuntimeError(private)), \
                self.assertLogs('permit_dashboard', logging.ERROR) as logs:
            status, _headers, body = self._req('/db/sqlsyn_events.xml?record=' + PERMIT)
        self.assertEqual(status, 500)
        self.assertNotIn(PERMIT.encode(), body)
        self.assertNotIn('EXAMPLE-PRIVATE-HOST', str(logs.output))
        self.assertNotIn(PERMIT, str(logs.output))


@unittest.skipUnless(sys.platform == "win32" and shutil.which("powershell.exe"),
                     "the binding self-test runs Windows PowerShell")
class PowerShellBindingSelfTest(unittest.TestCase):
    def test_parameters_bind_with_their_declared_types_and_the_text_is_unchanged(self):
        with syn.register(sd, fake_database=False):
            r = sd.parse_view_request("sqlsyn_events", "record=%s&limit=4" % PERMIT)
            r = sd.ViewRequest(r.view_id, r.values, ["O'Brien 50%"])
            data = sd._run_sql_report("sqlsyn_events", selftest=True, request=r,
                                      budget=syn.BUDGET)
        rows = [el.attrib for el in ET.fromstring(data).iter("{%s}Details" % syn.NS)]
        self.assertEqual([(x["Name"], x["SqlDbType"], x["IsNull"], x["Value"]) for x in rows],
                         [("@p_limit", "Int", "False", "5"), ("@p_record", "NVarChar", "False", PERMIT),
                          ("@p_after_1", "NVarChar", "False", "O'Brien 50%")])
        self.assertEqual(rows[1]["Size"], "30")
        self.assertTrue(all(x["Text"] == "True" for x in rows))


if __name__ == "__main__":
    unittest.main()
