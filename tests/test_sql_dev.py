"""No-Git developer loop: synthetic files and mocked GitHub/SQL only."""
import no_city; no_city.on()  # no test may reach a city server
import base64
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import sql_dev as dev  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_discovery as discovery  # noqa: E402

COMMIT = "a" * 40


def github_fixture():
    def fetch(path):
        if path.startswith("commits/"):
            return {"sha": COMMIT}
        name = path[len("contents/"):].split("?", 1)[0]
        data = (ROOT / name).read_bytes()
        return {"path": name, "encoding": "base64", "content": base64.b64encode(data).decode(),
                "sha": hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()}
    return fetch


class DeveloperLoopTests(unittest.TestCase):
    def test_prepare_pins_all_files_without_execution_then_checks_in_fresh_process(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            with mock.patch.object(dev, "github_json", side_effect=github_fixture()) as fetch, \
                 mock.patch.object(dev.subprocess, "run") as execute:
                result = dev.prepare("codex/example", root)
            self.assertFalse(result["sql_executed"]); execute.assert_not_called()
            self.assertTrue(all(COMMIT in call.args[0] for call in fetch.call_args_list[1:]))
            folder, commit = dev.current(root); self.assertEqual(commit, COMMIT)
            checked = dev.check("issued", root=root)
            self.assertTrue(checked["ok"], checked); self.assertEqual(checked["commit"], COMMIT)
            self.assertFalse(checked["sql_executed"])
            self.assertEqual(checked["query_sha256"], hashlib.sha256(sd.ISSUED_SQL.encode()).hexdigest())
            (folder / "report_scripts.py").write_text("# altered\n")
            with self.assertRaises(dev.DevError): dev.check("issued", root=root)

    def test_failed_prepare_preserves_current_and_never_publishes_partial_candidate(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            with mock.patch.object(dev, "github_json", side_effect=github_fixture()): dev.prepare(root=root)
            before = (root / ".sql-dev/current.json").read_bytes()
            original = github_fixture()
            def bad(path):
                if path.startswith('commits/'): return {'sha':'b'*40}
                out = original(path); out['sha'] = '0'*40; return out
            with mock.patch.object(dev, "github_json", side_effect=bad):
                with self.assertRaises(dev.DevError): dev.prepare(root=root)
            self.assertEqual((root / ".sql-dev/current.json").read_bytes(), before)
            self.assertFalse((root / ".sql-dev" / ('b'*40)).exists())

    def test_installed_root_and_pointer_traversal_are_refused(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); (root/'current.txt').touch()
            with mock.patch.object(dev,'github_json') as net:
                with self.assertRaises(dev.DevError):dev.prepare(root=root)
            net.assert_not_called(); (root/'current.txt').unlink(); (root/'.sql-dev').mkdir()
            (root/'.sql-dev/current.json').write_text(json.dumps({'commit':'../../versions'}))
            with self.assertRaises(dev.DevError):dev.current(root)

    def test_offline_worker_and_safe_live_failure_do_not_print_source_values(self):
        opts={'live':False,'report':None,'params':[]}
        with mock.patch.object(discovery,'validate') as query:
            result=dev.worker(ROOT,'issued',opts)
        query.assert_not_called();self.assertFalse(result['sql_executed'])
        with mock.patch.object(discovery,'validate',return_value={'ok':False,'problem':'timed out'}):
            result=dev.worker(ROOT,'issued',dict(opts,live=True))
        self.assertFalse(result['ok']); self.assertTrue(result['sql_executed'])
        with mock.patch.object(sd,'_run_sql_report',side_effect=sd.SSRSError(403,'PRIVATE staff secret')):
            result=dev.worker(ROOT,'land_use_live',dict(opts,live=True))
        self.assertNotIn('PRIVATE',repr(result));self.assertIn('no permission',result['answer']['problem'])

    def test_registered_reports_are_explicitly_shape_only_and_invalid_parameters_do_not_query(self):
        result=dev.inspect_source(sd,'land_use_live')
        self.assertIn('shape only',result['validation'])
        with mock.patch.object(discovery,'validate') as query:
            with self.assertRaises(dev.DevError):dev.worker(ROOT,'issued',{'live':True,'params':['private=value']})
        query.assert_not_called()
        with self.assertRaises(dev.DevError):dev.inspect_source(sd,'issued','tasks')

    def test_preflight_sees_both_real_syntax_failures_and_accepts_current_sources(self):
        for view in sd.DATABASE_VIEWS:self.assertTrue(dev.inspect_source(sd,view)['ok'],view)
        self.assertTrue(dev.sql_problems("DECLARE @q nvarchar(max)=N'SELECT 1 -- 'LEFT'\n'; EXEC (@q) AT ERDBPROD;"))
        self.assertTrue(dev.sql_problems('SELECT a FROM t WHERE x=1 LEFT JOIN u ON u.id=t.id'))
        self.assertEqual(dev.sql_problems("DECLARE @q nvarchar(max)=N'SELECT ''ok'' AS a'; EXEC (@q) AT ERDBPROD;"),[])

    def test_preview_cannot_use_staff_port_or_run_without_explicit_live(self):
        with mock.patch.object(dev.subprocess,'call') as launch, mock.patch.object(dev,'check') as query, \
             mock.patch('sys.stdout',new_callable=io.StringIO),mock.patch('sys.stderr',new_callable=io.StringIO):
            with self.assertRaises(SystemExit):dev.main(['serve'])
            self.assertEqual(dev.main(['serve','--live','--port','8765']),2)
        launch.assert_not_called(); query.assert_not_called()

    def test_preview_refuses_an_existing_server_instead_of_showing_a_stale_candidate(self):
        with mock.patch.object(dev.socket,'socket') as sock, mock.patch.object(dev.subprocess,'call') as launch, \
             mock.patch('sys.stdout',new_callable=io.StringIO):
            sock.return_value.__enter__.return_value.connect_ex.return_value=0
            self.assertEqual(dev.main(['serve','--live','--port','8876']),2)
        launch.assert_not_called()


    def test_preview_runs_the_selected_candidate_on_a_different_loopback_port(self):
        with mock.patch.object(dev.socket,'socket') as sock, mock.patch.object(dev.subprocess,'call',return_value=0) as launch, \
             mock.patch.object(dev,'check',return_value={'ok':True,'commit':COMMIT}), \
             mock.patch.object(dev,'current',return_value=(ROOT,COMMIT)), \
             mock.patch('sys.stdout',new_callable=io.StringIO):
            sock.return_value.__enter__.return_value.connect_ex.return_value=1
            self.assertEqual(dev.main(['serve','--live','--port','8876']),0)
        self.assertEqual(launch.call_args.args[0],[sys.executable,str(ROOT/'serve_dashboard.py'),'--no-browser'])
        self.assertEqual(launch.call_args.kwargs['env']['PERMIT_DASH_PORT'],'8876')
        self.assertEqual(launch.call_args.kwargs['cwd'],ROOT)


    def test_utf8_reports_replace_only_their_own_format(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'result.json'
            value={'ok':True,'format':'permit-sql-dev-report-v1','problem':'synthetic'}
            dev.write_report(path,value);dev.write_report(path,dict(value,ok=False))
            self.assertFalse(json.loads(path.read_text(encoding='utf-8'))['ok'])
            path.write_text('{"personal":"keep"}')
            with self.assertRaises(dev.DevError):dev.write_report(path,value)
            self.assertEqual(path.read_text(),'{"personal":"keep"}')

    def test_comparison_retains_safe_error_categories_and_never_raw_messages(self):
        for message,expected in [('timed out','timed out'),('PRIVATE staff detail', 'comparison query/answer failed')]:
            with mock.patch.object(discovery,'run_compare_site_plan',side_effect=discovery.DiscoveryError(message)):
                result=dev.worker(ROOT,'land_use_live',{'live':True,'compare':True,'against':'copy','params':[]})
            self.assertIn(expected,result['answer']['problem']);self.assertNotIn('PRIVATE',repr(result))


    def test_prepare_says_when_the_kit_tool_itself_is_outdated(self):
        # The #141 port fix did not reach an extracted kit through prepare (2026-12-09).
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            with mock.patch.object(dev, "github_json", side_effect=github_fixture()):
                self.assertEqual(dev.prepare(root=root)["kit_tool"], "current")
            old = root / "old_sql_dev.py"; old.write_text("# an older tool\n")
            with mock.patch.object(dev, "github_json", side_effect=github_fixture()):
                status = dev.kit_tool_status(COMMIT, old)
            self.assertEqual(status["kit_tool"], "outdated")
            self.assertIn("fresh developer kit", status["kit_tool_note"])
            def offline(path):
                if path.startswith("contents/tools/"): raise dev.DevError("GitHub is unavailable")
                return github_fixture()(path)
            with mock.patch.object(dev, "github_json", side_effect=offline):
                result = dev.prepare(root=root)
            self.assertTrue(result["ok"]); self.assertEqual(result["kit_tool"], "unknown")

    def test_prepare_handles_github_contents_omitting_large_file_base64(self):
        original=github_fixture(); encoded=original('contents/Permit_Review_Dashboard.html?ref='+COMMIT)
        def fetch(path):
            if path.startswith('git/blobs/'):return encoded
            result=original(path)
            if path.startswith('contents/Permit_Review_Dashboard.html'):
                result=dict(result,encoding='none',content='')
            return result
        with tempfile.TemporaryDirectory() as temp, mock.patch.object(dev,'github_json',side_effect=fetch):
            self.assertTrue(dev.prepare(root=Path(temp))['ok'])
            folder,_commit=dev.current(Path(temp))
            self.assertEqual((folder/'Permit_Review_Dashboard.html').read_bytes(),(ROOT/'Permit_Review_Dashboard.html').read_bytes())



if __name__ == '__main__':unittest.main()
