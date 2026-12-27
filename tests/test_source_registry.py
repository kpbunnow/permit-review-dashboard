"""source_registry.py on its own (refactoring plan R6, 7.13).

The registry reads everything from the server module it is given, so these
tests hand it a small stand-in with synthetic registries instead of the real
server. The last class checks that the real server's names still answer
exactly what the registry does.
"""
import no_city; no_city.on()  # no test may reach a city server
import os
import sys
import types
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import source_registry  # noqa: E402


class _Cache:
    def __init__(self, ttl, error_ttl, wait_timeout, func=None):
        self.ttl, self.error_ttl, self.wait_timeout, self.func = ttl, error_ttl, wait_timeout, func


class _Scoped:
    def __init__(self):
        self.dropped = []

    def drop_view(self, view_id):
        self.dropped.append(view_id)


REPORT = {"sql": "FAKE_SQL", "timeout": "FAKE_TIMEOUT", "query_name": "FAKE_SQL", "ns": "FakeNs",
          "name": "Fake", "key": ("RecordID",), "label": "Fake"}
VIEW = {"report": "fake", "schema": 1, "freshness": "live", "role": "records", "load": "on demand",
        "grain": "one row per fake record", "scope": "every fake record", "required": ("RecordID",),
        "columns": ("Kind",), "need_rows": False, "probe": "db_fake", "acceptance": "test only"}


def fake_server():
    s = types.SimpleNamespace(
        DATABASE_VIEWS={}, DERIVED_ANSWERS={}, _SQL_REPORTS={}, DATABASE_VIEW_PATHS={}, _database_view_caches={},
        DATABASE_VIEW_PREFIX="/db/", CACHE_TTL_SECONDS=20, ERROR_CACHE_TTL_SECONDS=5,
        FAKE_SQL="SELECT 1", FAKE_TIMEOUT=60, SSRS_TIMEOUT=120,
        REPORT_ENDPOINTS={"/fake.xml": None}, REPORT_SCHEMA={"/fake.xml": 1},
        REPORT_PROVENANCE={"/fake.xml": ("report", "daily")}, REPORT_QUERIES={"/fake.xml": ("fake",)},
        REPORT_FETCH_BUDGETS={"/fake.xml": 240}, DB_PROBES=["db_fake", ("db_other", "x")],
        _SSRSCache=_Cache, _scoped_caches=_Scoped(), fetched=[])
    s.source_contract_problems = lambda view_id, spec: ["grain is missing"] if not spec.get("grain") else []
    s._fetch_database_view = lambda view_id, request=None: s.fetched.append((view_id, request)) or b"<Report/>"
    s._new_view_cache = lambda view_id, request=None: source_registry.new_view_cache(s, view_id, request)
    s._install_database_view = lambda view_id: source_registry.install(s, view_id)
    return s


def empty(server):
    return not (server.DATABASE_VIEWS or server._SQL_REPORTS or server.DATABASE_VIEW_PATHS
                or server._database_view_caches)


class RegistrationTests(unittest.TestCase):

    def test_a_view_gets_its_path_and_cache_and_removal_takes_both(self):
        s = fake_server()
        undo = source_registry.register(s, "fake", dict(VIEW), dict(REPORT))
        self.assertEqual(s.DATABASE_VIEW_PATHS, {"/db/fake.xml": "fake"})
        cache = s._database_view_caches["fake"]
        self.assertEqual((cache.ttl, cache.error_ttl, cache.wait_timeout), (20, 5, 95))
        cache.func()
        self.assertEqual(s.fetched, [("fake", None)])
        undo()
        self.assertTrue(empty(s))
        self.assertEqual(s._scoped_caches.dropped, ["fake"])

    def test_old_cleanup_cannot_remove_a_replacement_registration(self):
        s = fake_server()
        spec = dict(VIEW)
        undo = source_registry.register(s, "fake", spec, dict(REPORT))
        undo()
        replacement = source_registry.register(s, "fake", spec, dict(REPORT))
        cache = s._database_view_caches["fake"]
        undo()
        self.assertIs(s._database_view_caches.get("fake"), cache)
        self.assertEqual(s.DATABASE_VIEW_PATHS.get("/db/fake.xml"), "fake")
        self.assertEqual(s._scoped_caches.dropped, ["fake"])
        self.assertIn("fake", s._SQL_REPORTS)
        replacement()
        self.assertTrue(empty(s))

    def test_invalid_references_fail_cleanly_before_registration(self):
        for report in (None, "", []):
            s = fake_server()
            with self.assertRaisesRegex(ValueError, "report"):
                source_registry.register(s, "fake", dict(VIEW, report=report), dict(REPORT))
            self.assertTrue(empty(s))
        s = fake_server()
        for timeout in (float("nan"), float("inf")):
            s.FAKE_TIMEOUT = timeout
            with self.assertRaisesRegex(ValueError, "timeout"):
                source_registry.register(s, "fake", dict(VIEW), dict(REPORT))
            self.assertTrue(empty(s))

    def test_an_incomplete_contract_leaves_nothing_and_a_corrected_retry_works(self):
        s = fake_server()
        bad = dict(VIEW, grain="")
        with self.assertRaisesRegex(ValueError, "grain is missing"):
            source_registry.register(s, "fake", bad, dict(REPORT))
        self.assertTrue(empty(s))
        source_registry.register(s, "fake", dict(VIEW), dict(REPORT))()
        self.assertTrue(empty(s))

    def test_a_failure_while_building_the_cache_is_rolled_back(self):
        s = fake_server()

        def broken(*_a, **_k):
            raise RuntimeError("cache could not be built")
        s._SSRSCache = broken
        with self.assertRaises(RuntimeError):
            source_registry.register(s, "fake", dict(VIEW), dict(REPORT))
        self.assertTrue(empty(s))

    def test_a_query_or_timeout_that_names_nothing_is_refused(self):
        s = fake_server()
        cases = [({"sql": "MISSING"}, "sql 'MISSING' does not name fixed query text"),
                 ({"sql": 5}, "does not name fixed query text"),
                 ({"timeout": "MISSING"}, "timeout 'MISSING' does not name a positive"),
                 ({"timeout": "FAKE_SQL"}, "does not name a positive"),
                 ({"timeout": "FLAG"}, "does not name a positive"),
                 ({"timeout": "ZERO"}, "does not name a positive")]
        s.FLAG, s.ZERO = True, 0
        for change, message in cases:
            with self.subTest(change=change):
                with self.assertRaisesRegex(ValueError, message):
                    source_registry.register(s, "fake", dict(VIEW), dict(REPORT, **change))
                self.assertTrue(empty(s))
        self.assertEqual(source_registry.report_reference_problems(s, {"report": "nothing"}),
                         ["report 'nothing' is not a registered SQL report"])

    def test_a_view_or_its_report_cannot_be_registered_twice(self):
        s = fake_server()
        undo = source_registry.register(s, "fake", dict(VIEW), dict(REPORT))
        with self.assertRaisesRegex(ValueError, "already registered"):
            source_registry.register(s, "fake", dict(VIEW), dict(REPORT))
        with self.assertRaisesRegex(ValueError, "already registered"):
            source_registry.register(s, "other", dict(VIEW), dict(REPORT))
        s.DATABASE_VIEW_PATHS["/db/third.xml"] = "third"
        with self.assertRaisesRegex(ValueError, "already registered"):
            source_registry.register(s, "third", dict(VIEW))
        undo()

    def test_the_answer_budget_follows_the_timeout_setting_at_call_time(self):
        s = fake_server()
        s._SQL_REPORTS["fake"] = dict(REPORT)
        self.assertEqual(source_registry.answer_budget_seconds(s, "fake"), 95)
        s.FAKE_TIMEOUT = 10
        self.assertEqual(source_registry.answer_budget_seconds(s, "fake"), 45)


class DefinitionTests(unittest.TestCase):

    def setUp(self):
        self.s = fake_server()
        self.undo = source_registry.register(self.s, "fake", dict(VIEW), dict(REPORT))

    def tearDown(self):
        self.undo()

    def test_a_view_definition_joins_its_contract_and_query(self):
        d = source_registry.definition(self.s, "fake")
        self.assertEqual((d["kind"], d["path"], d["key"], d["required"], d["optional"]),
                         ("database view", "/db/fake.xml", ("RecordID",), ("RecordID",), ("Kind",)))
        self.assertEqual(d["queries"][0]["timeout_s"], 60)
        self.assertEqual(d["answer_budget_s"], 95)
        self.assertEqual(source_registry.definition_problems(self.s, "fake"), [])

    def test_a_report_definition_lists_the_queries_it_tries(self):
        d = source_registry.definition(self.s, "/fake.xml")
        self.assertEqual((d["kind"], d["freshness"], d["answer_budget_s"], d["report_server_timeout_s"]),
                         ("report", "daily", 240, 120))
        self.assertEqual([q["id"] for q in d["queries"]], ["fake"])
        with self.assertRaises(KeyError):
            source_registry.definition(self.s, "nothing")

    def test_each_kind_of_inconsistency_is_reported(self):
        s = self.s
        s.DATABASE_VIEWS["fake"].update(probe="db_missing", columns=("RecordID",),
                                        covers={"view": "absent"})
        problems = source_registry.definition_problems(s, "fake")
        self.assertIn("probe db_missing is not a --diagnose --database check", problems)
        self.assertIn("a field cannot be both required and optional", problems)
        self.assertIn("it covers absent, which is not a database view", problems)
        s.DATABASE_VIEWS["fake"]["required"] = ("Other",)
        self.assertTrue(any("shares nothing" in p for p in source_registry.definition_problems(s, "fake")))
        s._SQL_REPORTS["fake"]["key"] = ()
        self.assertIn("query fake declares no row key", source_registry.definition_problems(s, "fake"))
        s._SQL_REPORTS["other"] = dict(REPORT, name="Different")
        s.REPORT_QUERIES["/fake.xml"] = ("fake", "other")
        self.assertIn("its queries disagree on the row key or answer format",
                      source_registry.definition_problems(s, "/fake.xml"))


class ServerNamesTests(unittest.TestCase):
    """The server's names are the registry's, given the server."""

    def test_the_server_answers_what_the_registry_does(self):
        import serve_dashboard as sd
        for source in list(sd.REPORT_ENDPOINTS) + list(sd.DATABASE_VIEWS):
            with self.subTest(source=source):
                self.assertEqual(sd.source_definition(source), source_registry.definition(sd, source))
                self.assertEqual(sd.source_definition_problems(source), [])
                self.assertIn(source_registry.view_path(sd, source) if source in sd.DATABASE_VIEWS
                              else source, set(sd.DATABASE_VIEW_PATHS) | set(sd.REPORT_ENDPOINTS))


if __name__ == "__main__":
    unittest.main()
