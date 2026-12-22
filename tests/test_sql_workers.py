"""6.56: database queries run in PowerShells that are kept running.

Linux tests drive the pool with a stand-in process that speaks the same
line protocol (one query in, the answer and the marker line out). The real
PowerShell is checked on Windows only, where it must give the same bytes
as running the query in its own process, from one reused process.
"""
import no_city; no_city.on()  # no test may reach a city server
import base64
import json
import os
import shutil
import subprocess
import sys
import threading
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import report_scripts  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_workers  # noqa: E402


class FakeWorkerProcess:
    """Stands in for the PowerShell worker. `answer(settings)` returns the
    bytes the script would write; None ends the process without answering;
    the string "hang" never answers."""

    started = []

    def __init__(self, args, **kwargs):
        self.args = args
        self.kwargs = kwargs
        self.seen = []
        self.returncode = None
        read_fd, write_fd = os.pipe()
        self.stdout = os.fdopen(read_fd, "rb", buffering=0)
        self._out = write_fd
        self.stdin = _FakeStdin(self)
        FakeWorkerProcess.started.append(self)

    answer = staticmethod(lambda settings: b"OK:" + base64.b64encode(b"<Report/>"))

    def _line(self, line):
        if line.strip() == b"QUIT":
            self._end()
            return
        marker, payload = line.split(b" ", 1)
        settings = json.loads(base64.b64decode(payload))
        self.seen.append(settings)
        result = type(self).answer(settings)
        if result is None:
            self._end()
        elif result == "hang":
            pass
        else:
            os.write(self._out, result + b"\n" + marker + b"\n")

    def _end(self):
        if self.returncode is None:
            self.returncode = 0
            os.close(self._out)

    def poll(self):
        return self.returncode

    def wait(self, timeout=None):
        return self.returncode

    def kill(self):
        self._end()


class _FakeStdin:
    def __init__(self, proc):
        self.proc = proc
        self.closed = False

    def write(self, data):
        if self.closed or self.proc.returncode is not None:
            raise BrokenPipeError()
        for line in data.splitlines(keepends=True):
            self.proc._line(line)

    def flush(self):
        pass

    def close(self):
        self.closed = True


class PoolTests(unittest.TestCase):
    def setUp(self):
        FakeWorkerProcess.started = []
        FakeWorkerProcess.answer = staticmethod(
            lambda settings: b"OK:" + base64.b64encode(b"<Report/>"))
        patcher = mock.patch.object(sd.subprocess, "Popen", FakeWorkerProcess)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.pool = sd._SqlWorkerPool(2)
        self.addCleanup(self.pool.close)

    def test_one_process_answers_query_after_query(self):
        for _ in range(3):
            self.assertEqual(self.pool.run({"REPORT_X": "1"}, 5), b"OK:" + base64.b64encode(b"<Report/>"))
        self.assertEqual(len(FakeWorkerProcess.started), 1)
        self.assertEqual(len(FakeWorkerProcess.started[0].seen), 3)

    def test_it_starts_without_a_console_window_and_the_query_settings(self):
        self.pool.run({"REPORT_X": "1"}, 5)
        proc = FakeWorkerProcess.started[0]
        self.assertEqual(proc.kwargs["creationflags"], sd._NO_WINDOW)
        self.assertIs(proc.args[-1], sd._PS_SQL_WORKER_SCRIPT)
        # Settings travel with each query, never in the process's environment.
        self.assertFalse([k for k in proc.kwargs["env"] if k.startswith("REPORT_")])

    def test_answers_containing_newlines_and_markers_are_kept_whole(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: b"ERR:0:a\nBODY64:b\n0000\n")
        self.assertEqual(self.pool.run({}, 5), b"ERR:0:a\nBODY64:b\n0000\n")

    def test_counts_say_how_processes_were_used(self):
        # PERF2 (6.68): reuse is measured before it is tuned.
        for _ in range(3):
            self.pool.run({"REPORT_X": "1"}, 5)
        FakeWorkerProcess.answer = staticmethod(lambda s: None)
        with self.assertRaises(sql_workers.WorkerFailed):
            self.pool.run({"REPORT_X": "1"}, 5)
        self.assertEqual(self.pool.stats(), {"started": 1, "reused": 3, "answered": 3, "failed": 1,
                                             "timed_out": 0, "idle_ended": 0, "waiting": 0, "busy": 0})

    def test_queries_side_by_side_each_get_a_process(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: b"OK:")
        first = self.pool._take()
        second = self.pool._take()
        self.assertIsNot(first, second)
        self.pool._give(first)
        self.pool._give(second)
        third = sd._SqlWorker()
        self.pool._give(third)              # a third idle one is not kept
        self.assertEqual(len(self.pool.idle), 2)
        self.assertIsNotNone(third.proc.poll())

    def test_a_process_that_ends_is_not_reused(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: None)
        with self.assertRaises(sd._WorkerFailed):
            self.pool.run({}, 5)
        self.assertEqual(self.pool.idle, [])

    def test_a_query_that_takes_too_long_ends_that_process(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: "hang")
        with self.assertRaises(sd._WorkerTimedOut):
            self.pool.run({}, 0.2)
        self.assertIsNotNone(FakeWorkerProcess.started[0].poll())
        self.assertEqual(self.pool.idle, [])
        self.assertEqual((self.pool.stats()["timed_out"], self.pool.stats()["failed"]), (1, 0))

    def test_a_blocked_input_pipe_is_inside_the_query_timeout(self):
        worker = sd._SqlWorker()
        entered, released = threading.Event(), threading.Event()
        errors = []
        original_kill = worker.proc.kill

        def blocked_write(data):
            entered.set()
            released.wait(5)
            raise BrokenPipeError()

        def kill():
            original_kill()
            released.set()

        def run():
            try:
                worker.run({"REPORT_X": "synthetic"}, .1)
            except Exception as exc:
                errors.append(exc)

        worker.proc.stdin.write = blocked_write
        worker.proc.kill = kill
        caller = threading.Thread(target=run, daemon=True)
        caller.start()
        try:
            self.assertTrue(entered.wait(1))
            caller.join(1)
            self.assertFalse(caller.is_alive(), "query timeout did not cover stdin.write")
            self.assertIsInstance(errors[0], sd._WorkerTimedOut)
        finally:
            released.set()
            worker.proc.kill()
            worker.stop()
            caller.join(2)

    def test_unused_processes_are_ended(self):
        self.pool.run({}, 5)
        worker = self.pool.idle[0]
        worker.last_used -= sd.SQL_WORKER_IDLE_SECONDS + 1
        self.pool.run({}, 5)
        self.assertIsNotNone(worker.proc.poll())
        self.assertEqual(len(FakeWorkerProcess.started), 2)

    def test_closing_ends_every_process(self):
        self.pool.run({}, 5)
        self.pool.close()
        self.assertIsNotNone(FakeWorkerProcess.started[0].poll())
        with self.assertRaises(sd._WorkerClosed):
            self.pool.run({}, 5)
        self.assertEqual(len(FakeWorkerProcess.started), 1)
        self.assertEqual(self.pool.idle, [])

    def test_closing_cancels_an_active_query_without_waiting_for_its_deadline(self):
        entered = threading.Event()
        errors = []

        def answer(settings):
            entered.set()
            return "hang"

        def run():
            try:
                self.pool.run({}, 10)
            except Exception as exc:
                errors.append(exc)

        FakeWorkerProcess.answer = staticmethod(answer)
        caller = threading.Thread(target=run, daemon=True)
        caller.start()
        self.assertTrue(entered.wait(1))
        try:
            self.pool.close()
            caller.join(1)
            self.assertFalse(caller.is_alive(), "shutdown left a query/child alive")
            self.assertIsInstance(errors[0], sd._WorkerClosed)
            self.assertIsNotNone(FakeWorkerProcess.started[0].poll())
            self.assertEqual(self.pool.idle, [])
        finally:
            for proc in FakeWorkerProcess.started:
                proc.kill()
            caller.join(2)

    def test_closing_during_process_start_retires_it_before_any_query(self):
        entered, released = threading.Event(), threading.Event()
        errors = []

        def start(*args, **kwargs):
            proc = FakeWorkerProcess(*args, **kwargs)
            entered.set()
            released.wait(5)
            return proc

        def run():
            try:
                self.pool.run({}, 5)
            except Exception as exc:
                errors.append(exc)

        with mock.patch.object(sql_workers.subprocess, "Popen", side_effect=start):
            caller = threading.Thread(target=run, daemon=True)
            caller.start()
            try:
                self.assertTrue(entered.wait(1))
                self.pool.close()
                released.set()
                caller.join(2)
                self.assertFalse(caller.is_alive())
                self.assertIsInstance(errors[0], sd._WorkerClosed)
                self.assertEqual(FakeWorkerProcess.started[0].seen, [])
                self.assertIsNotNone(FakeWorkerProcess.started[0].poll())
                self.assertEqual(self.pool.active, set())
            finally:
                released.set()
                caller.join(2)


class ServerUseTests(unittest.TestCase):
    def setUp(self):
        FakeWorkerProcess.started = []
        patcher = mock.patch.object(sd.subprocess, "Popen", FakeWorkerProcess)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(sd.stop_sql_workers)

    def test_off_unless_started(self):
        # The other tests mock subprocess.run; they must still see every query.
        self.assertIsNone(sd._sql_workers)

    def test_off_on_other_systems_and_when_set_to_zero(self):
        with mock.patch.object(sd.os, "name", "posix"):
            self.assertIsNone(sd.start_sql_workers())
        with mock.patch.object(sd.os, "name", "nt"), mock.patch.object(sd, "SQL_WORKERS_KEPT", 0):
            self.assertIsNone(sd.start_sql_workers())

    def _use_pool(self):
        sd._sql_workers = sd._SqlWorkerPool(2)

    def test_queries_go_to_the_running_process(self):
        xml = b'<Report xmlns="x" Name="n"/>'
        FakeWorkerProcess.answer = staticmethod(lambda s: b"OK:" + base64.b64encode(xml))
        self._use_pool()
        with mock.patch.object(sd.subprocess, "run") as run:
            self.assertEqual(sd._run_sql_report("land_use", selftest=True), xml)
        run.assert_not_called()
        settings = FakeWorkerProcess.started[0].seen[0]
        self.assertEqual(settings["REPORT_SQL_SELFTEST"], "1")
        self.assertEqual(base64.b64decode(settings["REPORT_SQL_B64"]).decode("utf-8"), sd.LAND_USE_SQL)
        self.assertTrue(all(k.startswith("REPORT_") for k in settings))

    def test_shutdown_cancellation_never_runs_a_fallback_query(self):
        self._use_pool()
        sd._sql_workers.close()
        with mock.patch.object(sd.subprocess, "run") as run:
            with self.assertRaises(sd.SSRSError) as caught:
                sd._run_sql_report("land_use", selftest=True)
        self.assertEqual(caught.exception.http_code, 503)
        self.assertIn("Reopen the dashboard", caught.exception.message)
        run.assert_not_called()
        self.assertEqual(FakeWorkerProcess.started, [])

    def test_warmup_keeps_its_pool_when_shutdown_overlaps_the_query_call(self):
        finished = threading.Event()
        original = sd._run_sql_report

        def close_then_query(*args, **kwargs):
            try:
                sd.stop_sql_workers()
                return original(*args, **kwargs)
            finally:
                finished.set()

        # The warm thread has already checked pool identity when it calls
        # this wrapper. Clearing the global must not make it run one-shot.
        with mock.patch.object(sd.os, "name", "nt"), \
             mock.patch.object(sd, "_run_sql_report", side_effect=close_then_query), \
             mock.patch.object(sd.subprocess, "run") as run:
            sd.start_sql_workers()
            self.assertTrue(finished.wait(2))
        run.assert_not_called()
        self.assertEqual(FakeWorkerProcess.started, [])

    def test_errors_read_the_same_as_before(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: b"ERR:4060:Cannot open database")
        self._use_pool()
        with self.assertRaises(sd.SSRSError) as pooled:
            sd._run_sql_report("land_use")
        sd.stop_sql_workers()
        one = subprocess.CompletedProcess([], 0, stdout=b"ERR:4060:Cannot open database", stderr=b"")
        with mock.patch.object(sd.subprocess, "run", return_value=one):
            with self.assertRaises(sd.SSRSError) as alone:
                sd._run_sql_report("land_use")
        self.assertEqual((pooled.exception.http_code, str(pooled.exception)),
                         (alone.exception.http_code, str(alone.exception)))

    def test_a_failed_process_falls_back_to_its_own_process(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: None)
        self._use_pool()
        xml = b'<Report xmlns="x" Name="n"/>'
        one = subprocess.CompletedProcess([], 0, stdout=b"OK:" + base64.b64encode(xml), stderr=b"")
        with mock.patch.object(sd.subprocess, "run", return_value=one) as run:
            self.assertEqual(sd._run_sql_report("land_use"), xml)
        self.assertEqual(run.call_args.kwargs["creationflags"], sd._NO_WINDOW)

    def test_fallbacks_are_counted_for_the_connection_checks(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: None)
        self._use_pool()
        sd._sql_fallbacks["count"] = 0
        self.addCleanup(sd._sql_fallbacks.update, count=0)
        one = subprocess.CompletedProcess([], 0, stdout=b"OK:" + base64.b64encode(b'<Report xmlns="x" Name="n"/>'), stderr=b"")
        with mock.patch.object(sd.subprocess, "run", return_value=one):
            sd._run_sql_report("land_use")
        stats = sd.sql_worker_stats()
        self.assertEqual((stats["running"], stats["fallbacks"], stats["failed"]), (True, 1, 1))
        sd.stop_sql_workers()
        self.assertEqual(sd.sql_worker_stats(), {"running": False, "fallbacks": 1})
        self.assertTrue(all(isinstance(v, (bool, int)) for v in stats.values()))   # counts only

    def test_bad_framed_answers_retire_the_worker_and_use_the_fallback(self):
        xml = b'<Report xmlns="x" Name="n"/>'
        one = subprocess.CompletedProcess([], 0, stdout=b"OK:" + base64.b64encode(xml), stderr=b"")
        for answer in (b"unexpected output", b"OK:not base64!", b"ERR:broken"):
            with self.subTest(answer=answer):
                FakeWorkerProcess.answer = staticmethod(lambda s, answer=answer: answer)
                self._use_pool()
                try:
                    with mock.patch.object(sd.subprocess, "run", return_value=one) as fallback:
                        self.assertEqual(sd._run_sql_report("land_use"), xml)
                    fallback.assert_called_once()
                    self.assertEqual(sd._sql_workers.idle, [])
                finally:
                    sd.stop_sql_workers()

    def test_a_query_that_takes_too_long_is_reported_not_retried(self):
        FakeWorkerProcess.answer = staticmethod(lambda s: "hang")
        self._use_pool()
        with mock.patch.object(sd, "LAND_USE_SQL_TIMEOUT", -29.8), \
             mock.patch.object(sd.subprocess, "run") as run:
            with self.assertRaises(sd.SSRSError) as caught:
                sd._run_sql_report("land_use")
        run.assert_not_called()
        self.assertEqual(caught.exception.http_code, 504)


class WorkerScriptTests(unittest.TestCase):
    def test_the_server_runs_exactly_this_text(self):
        self.assertIs(sd._PS_SQL_WORKER_SCRIPT, report_scripts.PS_SQL_WORKER_SCRIPT)

    def test_it_wraps_the_one_query_script_unchanged(self):
        script = report_scripts.PS_SQL_WORKER_SCRIPT
        self.assertIn(report_scripts.PS_SQL_SCRIPT, script)
        self.assertTrue(all(ord(c) < 128 for c in script))
        self.assertLess(len(script), 30000)          # Windows command-line limit is 32,767
        # Each query's settings replace the last one's.
        self.assertIn('Where-Object { $_.Name -like "REPORT_*" }', script)
        # The compiled writer is compiled once per process.
        self.assertIn('if (-not ("DashboardXmlRows" -as [type]))', report_scripts.PS_SQL_SCRIPT)


@unittest.skipUnless(sys.platform == "win32" and shutil.which("powershell.exe"),
                     "runs the real PowerShell script, Windows only")
class RealWorkerTests(unittest.TestCase):
    def tearDown(self):
        sd.stop_sql_workers()

    def test_same_bytes_as_its_own_process_from_one_process(self):
        alone = sd._run_powershell_sql(selftest=True)
        sd._sql_workers = sd._SqlWorkerPool(2)
        with mock.patch.object(sd.subprocess, "run", side_effect=AssertionError("fell back")):
            first = sd._run_powershell_sql(selftest=True)
            with mock.patch.dict(os.environ, {"REPORT_XML_WRITER": "script"}):
                slow = sd._run_powershell_sql(selftest=True)
            second = sd._run_powershell_sql(selftest=True)
        self.assertEqual(first, alone)
        self.assertEqual(slow, alone)
        self.assertEqual(second, alone)
        self.assertEqual(len(sd._sql_workers.idle), 1)

    def test_an_error_reads_the_same(self):
        def fail():
            return sd._run_sql_report("land_use")
        with mock.patch.object(sd, "_land_use_connection_string",
                               return_value="Server=localhost,1;Connect Timeout=1;Integrated Security=SSPI"):
            with self.assertRaises(sd.SSRSError) as alone:
                fail()
            sd._sql_workers = sd._SqlWorkerPool(2)
            with mock.patch.object(sd.subprocess, "run", side_effect=AssertionError("fell back")):
                with self.assertRaises(sd.SSRSError) as pooled:
                    fail()
        self.assertEqual(pooled.exception.http_code, alone.exception.http_code)


if __name__ == "__main__":
    unittest.main()
