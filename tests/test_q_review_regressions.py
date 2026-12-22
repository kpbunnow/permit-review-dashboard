"""Verified Q1–Q6 boundary regressions. Synthetic executors only."""
import no_city; no_city.on()  # no test may reach a city server
import base64
import concurrent.futures
import json
import os
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'tools'))
import serve_dashboard as sd
import synthetic_sql_views as syn
import sql_discovery


class QueryBoundaryTests(unittest.TestCase):
    def test_page_position_cannot_be_edited_or_exceed_its_transport_budget(self):
        with syn.register(sd):
            request = sd.parse_view_request('sqlsyn_events', 'record=BLD-2099-00001')
            cursor = sd.make_cursor(request, ['003'])
            payload = json.loads(base64.urlsafe_b64decode(cursor + '=' * (-len(cursor) % 4)))
            payload['k'] = ['999']
            changed = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip('=')
            with self.assertRaises(sd.ParameterError):
                sd.parse_view_request('sqlsyn_events', 'record=BLD-2099-00001&after=' + changed)
            with self.assertRaises(sd.SSRSError):
                sd.make_cursor(request, ['x' * 400])

    def test_busy_cache_entries_keep_one_query_and_refuse_new_scopes_at_capacity(self):
        with syn.register(sd):
            a = sd.parse_view_request('sqlsyn_issued', 'since=2026-11-01')
            b = sd.parse_view_request('sqlsyn_issued', 'since=2026-12-01')
            entered, release = threading.Event(), threading.Event()
            calls = []
            def fetch(view, request):
                calls.append(request.key)
                entered.set()
                self.assertTrue(release.wait(5))
                return b'example bytes'
            caches = sd._ScopedCaches(1, 1000)
            with mock.patch.object(sd, '_fetch_database_view', fetch), concurrent.futures.ThreadPoolExecutor(2) as pool:
                first = pool.submit(caches.get, a)
                self.assertTrue(entered.wait(2))
                try:
                    same = pool.submit(caches.get, a)
                    with self.assertRaises(sd.SSRSError) as caught:
                        caches.get(b)
                    self.assertEqual(caught.exception.http_code, 503)
                finally:
                    release.set()
                self.assertIs(first.result()[0], same.result()[0])
            self.assertEqual(len(calls), 1)

    def test_driver_failures_are_categories_without_private_details(self):
        executor = syn.Executor()
        executor.fail_with = 'ERR:500:Conversion failed: transformed EXAMPLE-PRIVATE-HOST and EXAMPLE-LOGIN'
        with syn.register(sd, executor=executor):
            request = sd.parse_view_request('sqlsyn_events', 'record=BLD-2099-00001')
            with self.assertRaises(sd.SSRSError) as caught:
                sd._fetch_database_view('sqlsyn_events', request)
            self.assertNotIn('EXAMPLE-', caught.exception.message)

    def test_parameterized_sources_require_all_three_nonboolean_budgets(self):
        with syn.register(sd):
            for budget in ({'max_rows': 50}, {'max_rows': True, 'max_bytes': 1000, 'max_value_chars': 100}):
                self.assertTrue(sd.source_contract_problems('sqlsyn_issued', dict(syn.ISSUED_VIEW, payload=budget)))

    def test_utf16_text_limit_agrees_with_sqlclient_and_browser(self):
        d = {'name': 'text', 'type': 'text', 'max_len': 3}
        self.assertEqual(sd._normalize_param(d, '😀a'), '😀a')
        with self.assertRaises(sd.ParameterError):
            sd._normalize_param(d, '😀😀')

    def test_repeated_failed_scopes_do_not_grow_the_cache(self):
        with syn.register(sd), mock.patch.object(sd, '_fetch_database_view', side_effect=sd.SSRSError(503, 'Synthetic failure')):
            caches = sd._ScopedCaches(2, 1000)
            for day in range(1, 8):
                request = sd.parse_view_request('sqlsyn_issued', 'since=2026-11-%02d' % day)
                with self.assertRaises(sd.SSRSError):
                    caches.get(request)
                self.assertLessEqual(len(caches), 2)

    def test_export_validation_never_assigns_a_request_to_an_unscoped_file(self):
        with syn.register(sd):
            raw = syn._xml(syn.EVENTS_REPORT, syn.EVENT_ROWS['BLD-2099-00001'][:1])
            request = sd.parse_view_request('sqlsyn_events', 'record=BLD-2099-00001')
            scoped = sd._scope_answer(raw, request)
            for body, record, valid in [(scoped, 'BLD-2099-00001', True),
                                        (scoped, 'BLD-2099-00002', False),
                                        (raw, 'BLD-2099-00002', False)]:
                with self.subTest(scoped=body is scoped, record=record), tempfile.NamedTemporaryFile(delete=False) as fh:
                    fh.write(body); path = fh.name
                try:
                    report = sql_discovery.validate('sqlsyn_events', answer=path, params=['record=' + record])
                    self.assertEqual(report['ok'], valid, report)
                finally:
                    os.unlink(path)
