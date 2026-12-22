"""Synthetic history budgets; never connects to SQL, SSRS or Accela."""
import no_city; no_city.on()  # no test may reach a city server
import base64
import os
import subprocess
import unittest
from unittest import mock

import serve_dashboard as sd
import report_scripts


class HistoryPayloadTests(unittest.TestCase):
    def test_startup_log_names_every_source_setting(self):
        # 6.64: the Site Plan source was missing from this line.
        with self.assertLogs('permit_dashboard', level='INFO') as logs:
            sd._log_startup()
        line = [m for m in logs.output if 'Data sources:' in m][0]
        self.assertIn('Site Plan %s' % sd.LAND_USE_SOURCE, line)
        self.assertEqual(len(sd.SOURCE_SETTINGS), 3, 'name a new source in the startup log too')

    def test_over_budget_message_names_its_own_source(self):
        # 6.64: every database view's 413 used to say "Review history exceeds...".
        issued = sd._SQL_REPORTS['issued']['label']
        with self.assertRaises(sd.SSRSError) as caught:
            sd._report_rows(b'<r><Details/><Details/></r>', budget={'max_rows': 1}, label=issued)
        self.assertEqual(caught.exception.http_code, 413)
        self.assertIn(issued, str(caught.exception))
        self.assertNotIn('Review history', str(caught.exception))
        with self.assertRaises(sd.SSRSError) as caught:
            sd._sql_report_data(b'OK:' + base64.b64encode(b'x' * 64), {'max_bytes': 8}, issued)
        self.assertIn(issued, str(caught.exception))
        self.assertEqual(sd._limit_hint(sd._SQL_REPORTS['history']['label']), sd.HISTORY_LIMIT_HINT)
        self.assertEqual(sd._limit_hint(), sd.HISTORY_LIMIT_HINT)

    def test_declared_limits_match_sql_and_client(self):
        from pathlib import Path
        config = (Path(__file__).resolve().parents[1] / 'src/js/10-config.js').read_text()
        for key in ('ROWS', 'BYTES', 'VALUE_CHARS'):
            self.assertRegex(config, r'MAX_%s:\s*%d\b' %
                             (key, sd.HISTORY_PAYLOAD_BUDGET['max_' + key.lower()]))
        self.assertIn('SELECT TOP (100001) s.RecordID', report_scripts.HISTORY_SQL)
        self.assertEqual(sd._payload_budget('tasks'), {})

    def test_sql_limits_are_fixed_and_inherited_selftest_is_removed(self):
        answer = subprocess.CompletedProcess([], 0, b'OK:PHIvPg==', b'')
        with mock.patch.dict(os.environ, {'REPORT_SQL_SELFTEST': '1', 'REPORT_MAX_ROWS': '999'}), \
                mock.patch.object(sd.subprocess, 'run', return_value=answer) as run:
            for report, rows in [('history', '100000'), ('tasks', '0')]:
                self.assertEqual(sd._run_sql_report(report), b'<r/>')
                env = run.call_args.kwargs['env']
                self.assertEqual(env['REPORT_MAX_ROWS'], rows)
                self.assertNotIn('REPORT_SQL_SELFTEST', env)

    def test_encoded_budget_is_checked_before_base64_allocation(self):
        answer = subprocess.CompletedProcess([], 0, b'OK:' + b'A' * 100, b'')
        with mock.patch.object(sd, '_payload_budget', return_value={'max_bytes': 8}), \
                mock.patch.object(sd.subprocess, 'run', return_value=answer), \
                mock.patch.object(sd.base64, 'b64decode') as decode:
            with self.assertRaises(sd.SSRSError) as caught:
                sd._run_sql_report('history')
            self.assertEqual(caught.exception.http_code, 413)
            decode.assert_not_called()

    def test_decoded_tail_and_reported_limit_are_rejected_safely(self):
        for body in (b'OK:' + base64.b64encode(b'123456789'), b'ERR:413:SYNTHETIC_PRIVATE_DETAIL'):
            with self.subTest(body=body), mock.patch.object(sd, '_payload_budget', return_value={'max_bytes': 8}), \
                    mock.patch.object(sd.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, body, b'')):
                with self.assertRaises(sd.SSRSError) as caught:
                    sd._run_sql_report('history')
                self.assertEqual(caught.exception.http_code, 413)
                self.assertNotIn('SYNTHETIC_PRIVATE_DETAIL', caught.exception.message)

    def test_rows_bytes_values_and_utf16_units_are_bounded_before_acceptance(self):
        for data, budget in [(b'<r><Details/><Details/></r>', {'max_rows': 1}),
                             (b'<r/>', {'max_bytes': 3}),
                             (b'<r><Details v="abcd"/></r>', {'max_value_chars': 3}),
                             ('<r><Details v="😀😀"/></r>'.encode(), {'max_value_chars': 3})]:
            with self.subTest(budget=budget), self.assertRaises(sd.SSRSError) as caught:
                sd._report_rows(data, budget=budget)
            self.assertEqual(caught.exception.http_code, 413)
        self.assertEqual(sd._report_rows('<r><Details v="😀"/></r>'.encode(), budget={'max_value_chars': 2})[0], 1)

    def test_failed_budget_keeps_the_cache_copy(self):
        cache = sd._SSRSCache(0, 0, 1, func=lambda: sd._report_rows(b'<r><Details/><Details/></r>', budget={'max_rows': 1}))
        cache._data = b'previous synthetic copy'
        with self.assertRaises(sd.SSRSError):
            cache.get()
        self.assertEqual(cache._data, b'previous synthetic copy')

    @unittest.skipUnless(os.name == 'nt', 'Windows PowerShell 5.1 synthetic serializer')
    def test_powershell_serializer_enforces_each_budget_without_a_database(self):
        for budget in ({'max_rows': 1}, {'max_bytes': 20}, {'max_value_chars': 2}):
            with self.subTest(budget=budget), mock.patch.object(sd, '_payload_budget', return_value=budget):
                with self.assertRaises(sd.SSRSError) as caught:
                    sd._run_sql_report('history', selftest=True)
                self.assertEqual(caught.exception.http_code, 413)
        with mock.patch.object(sd, '_payload_budget', return_value=sd.HISTORY_PAYLOAD_BUDGET):
            self.assertEqual(sd._report_rows(sd._run_sql_report('history', selftest=True))[0], 2)
