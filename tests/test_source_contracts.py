"""Roadmap Q1 (6.00): every database view is registered through one checked
contract, the generated source manifest is current, and a new (synthetic,
test-only) view goes through the real handler without any new branch.
Nothing reaches a database: subprocess is faked (tests/synthetic_sql_views.py)."""

import http.client
import os
import re
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.dirname(__file__))
import serve_dashboard as sd  # noqa: E402
import source_manifest  # noqa: E402
import synthetic_sql_views as syn  # noqa: E402
import make_release  # noqa: E402


class ContractTests(unittest.TestCase):
    def test_every_shipped_view_meets_the_contract_and_none_is_test_only(self):
        for view_id, spec in sd.DATABASE_VIEWS.items():
            self.assertEqual(sd.source_contract_problems(view_id, spec), [], view_id)
            self.assertNotIn("test_only", spec, view_id)
            self.assertIn(spec["probe"], [name for name, _sql in sd.DB_PROBES], view_id)

    def test_an_incomplete_or_unknown_contract_is_refused_and_leaves_nothing_behind(self):
        good = dict(syn.ISSUED_VIEW)
        cases = {
            "grain": dict(good, grain=" "),
            "role": dict(good, role="everything"),
            "load": dict(good, load="always"),
            "required": dict(good, required=()),
            "colour": dict(good, colour="blue"),
            "payload": {k: v for k, v in good.items() if k != "payload"},
            "probe": {k: v for k, v in good.items() if k != "test_only"},
        }
        with mock.patch.object(sd, "SYNTH_ISSUED_SQL", syn.ISSUED_SQL, create=True), \
             mock.patch.object(sd, "SYNTH_TIMEOUT", 10, create=True):
            for field, spec in cases.items():
                before = (dict(sd.DATABASE_VIEWS), dict(sd.DATABASE_VIEW_PATHS), dict(sd._SQL_REPORTS))
                with self.assertRaises(ValueError, msg=field) as caught:
                    sd.register_database_view("sqlsyn_bad", spec, dict(syn.ISSUED_REPORT))
                self.assertIn(field, str(caught.exception))
                self.assertEqual((dict(sd.DATABASE_VIEWS), dict(sd.DATABASE_VIEW_PATHS), dict(sd._SQL_REPORTS)),
                                 before, field)
                self.assertNotIn("sqlsyn_bad", sd._database_view_caches)

    def _registries(self):
        return (dict(sd.DATABASE_VIEWS), dict(sd.DATABASE_VIEW_PATHS), dict(sd._SQL_REPORTS),
                dict(sd._database_view_caches))

    def test_a_bad_query_or_timeout_reference_leaves_nothing_and_a_corrected_retry_works(self):
        # Maintenance plan R1: a timeout setting that does not exist used to
        # raise KeyError while the cache was built, leaving the view and its
        # path registered without a cache, so the corrected retry was refused.
        cases = {
            "timeout": dict(syn.ISSUED_REPORT, timeout="SYNTH_NO_SUCH_TIMEOUT"),
            "sql": dict(syn.ISSUED_REPORT, sql="SYNTH_NO_SUCH_SQL"),
        }
        with mock.patch.object(sd, "SYNTH_ISSUED_SQL", syn.ISSUED_SQL, create=True), \
             mock.patch.object(sd, "SYNTH_TIMEOUT", 10, create=True):
            for field, report in cases.items():
                before = self._registries()
                with self.assertRaises(ValueError, msg=field) as caught:
                    sd.register_database_view("sqlsyn_issued", dict(syn.ISSUED_VIEW), report)
                self.assertIn(field, str(caught.exception))
                self.assertEqual(self._registries(), before, field)
                unregister = sd.register_database_view("sqlsyn_issued", dict(syn.ISSUED_VIEW),
                                                       dict(syn.ISSUED_REPORT))
                try:
                    self.assertEqual(sd.DATABASE_VIEW_PATHS["/db/sqlsyn_issued.xml"], "sqlsyn_issued")
                    self.assertIn("sqlsyn_issued", sd._database_view_caches)
                finally:
                    unregister()
                self.assertEqual(self._registries(), before, field)

    def test_an_unexpected_failure_while_building_the_cache_is_rolled_back(self):
        with mock.patch.object(sd, "SYNTH_ISSUED_SQL", syn.ISSUED_SQL, create=True), \
             mock.patch.object(sd, "SYNTH_TIMEOUT", 10, create=True):
            before = self._registries()
            with mock.patch.object(sd, "_new_view_cache", side_effect=RuntimeError("synthetic")):
                with self.assertRaises(RuntimeError):
                    sd.register_database_view("sqlsyn_issued", dict(syn.ISSUED_VIEW), dict(syn.ISSUED_REPORT))
            self.assertEqual(self._registries(), before)
            sd.register_database_view("sqlsyn_issued", dict(syn.ISSUED_VIEW), dict(syn.ISSUED_REPORT))()
            self.assertEqual(self._registries(), before)

    def test_a_view_cannot_be_registered_twice(self):
        with self.assertRaises(ValueError):
            sd.register_database_view("tasks", dict(sd.DATABASE_VIEWS["tasks"]))

    def test_registration_and_removal_are_symmetric(self):
        before = (set(sd.DATABASE_VIEWS), set(sd.DATABASE_VIEW_PATHS), set(sd._SQL_REPORTS), set(sd._database_view_caches))
        with syn.register(sd):
            self.assertEqual(sd.DATABASE_VIEW_PATHS["/db/sqlsyn_events.xml"], "sqlsyn_events")
        self.assertEqual((set(sd.DATABASE_VIEWS), set(sd.DATABASE_VIEW_PATHS), set(sd._SQL_REPORTS),
                          set(sd._database_view_caches)), before)


class ManifestTests(unittest.TestCase):
    def test_the_committed_manifest_is_current(self):
        with open(source_manifest.OUTPUT, encoding="utf-8") as fh:
            committed = fh.read()
        self.assertEqual(committed, source_manifest.render(sd),
                         "run python tools/source_manifest.py and commit docs/SOURCE_MANIFEST.json")

    def test_test_only_views_never_reach_the_manifest(self):
        with syn.register(sd):
            views = source_manifest.manifest(sd)["database_views"]
        self.assertEqual(sorted(views), sorted(sd.DATABASE_VIEWS))
        self.assertFalse(any(v.startswith("sqlsyn") for v in views))

    def test_the_manifest_carries_every_fact_the_page_shares(self):
        view = source_manifest.manifest(sd)["database_views"]["issuance"]
        for field in ("path", "schema", "grain", "scope", "required", "params", "bound", "paging",
                      "namespace", "name", "role", "load", "freshness"):
            self.assertIn(field, view)
        self.assertEqual(view["path"], "/db/issuance.xml")

    def test_development_tools_are_not_shipped(self):
        shipped = set(make_release.VERSION_FILES) | set(getattr(make_release, "STAGING_FILES", ()))
        for name in ("tools/source_manifest.py", "source_manifest.py", "docs/SOURCE_MANIFEST.json"):
            self.assertNotIn(name, shipped)


class SyntheticViewThroughTheRealHandler(unittest.TestCase):
    """A new dataset needs a query, a contract and (on the page) a descriptor:
    the handler, caches, checks and headers are the generic ones."""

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

    def _req(self, path, method="GET"):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request(method, path)
            resp = conn.getresponse()
            return resp.status, dict(resp.getheaders()), resp.read()
        finally:
            conn.close()

    def test_a_registered_synthetic_view_is_served_with_its_contract(self):
        with syn.register(sd) as executor:
            status, headers, body = self._req("/db/sqlsyn_issued.xml?since=2026-11-15")
            self.assertEqual(status, 200, body)
            self.assertEqual(headers["X-Dashboard-Schema"], "1")
            self.assertEqual(headers["X-Dashboard-Freshness"], "live")
            self.assertEqual(headers["X-Dashboard-Scope"], "since=2026-11-15")
            self.assertIn(b'DashboardScope="since=2026-11-15"', body)
            self.assertEqual(body.count(b"<Details "), 3)
            self.assertEqual(executor.calls[-1]["params"],
                             [{"n": "@p_since", "t": "Date", "s": 0, "v": "2026-11-15"},
                              {"n": "@p_kind", "t": "NVarChar", "s": 3, "v": None}])
            self.assertEqual(self._req("/db/sqlsyn_issued.xml", "HEAD")[0], 200)
        self.assertEqual(self._req("/db/sqlsyn_issued.xml?since=2026-11-15")[0], 404)

    def test_the_generic_handler_has_no_branch_for_any_view_id(self):
        with open(os.path.join(ROOT, "serve_dashboard.py"), encoding="utf-8") as fh:
            source = fh.read()
        handler = source[source.index("class DashboardHandler"):source.index("def _provenance_headers")]
        for view_id in sd.DATABASE_VIEWS:
            self.assertNotRegex(handler, r"[\"']%s[\"']" % re.escape(view_id))


if __name__ == "__main__":
    unittest.main()
