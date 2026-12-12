"""The PowerShells kept running for the database queries (6.56).

Every database query used to start its own powershell.exe, which then
compiled the C# row writer (6.44) before reading a single row: seconds of CPU
per query, paid again by each of the several queries a Refresh runs. A worker
runs PS_SQL_WORKER_SCRIPT (report_powershell.py), compiles the writer once and
answers one query at a time: each query is one line (a random marker and the
query's REPORT_* settings as base64 JSON) and the answer ends with the marker.

Split out of serve_dashboard.py in 6.59. The server owns the pool (its
start_sql_workers / stop_sql_workers and when to fall back to a one-shot
PowerShell); this module only runs the processes. Standard library only, and
no console output: it runs under the desktop app (pythonw).
"""

import base64
import json
import os
import secrets
import subprocess
import sys
import threading
import time

# The desktop app has no console, so each PowerShell is started with
# CREATE_NO_WINDOW or Windows flashes a black window. 0 on other platforms.
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
_NO_WINDOW = NO_WINDOW


class WorkerFailed(Exception):
    """A running PowerShell did not answer as agreed; the query is retried
    in its own process."""


class WorkerTimedOut(Exception):
    """The query did not finish in time (that PowerShell has been ended)."""


class SqlWorker:
    """One PowerShell running `script` (PS_SQL_WORKER_SCRIPT), answering one
    query at a time over its stdin and stdout."""

    def __init__(self, script):
        env = {k: v for k, v in os.environ.items() if not k.startswith("REPORT_")}
        self.proc = subprocess.Popen(
            ["powershell.exe", "-NoProfile", "-NonInteractive",
             "-ExecutionPolicy", "Bypass", "-Command", script],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env=env, creationflags=_NO_WINDOW)
        self.last_used = time.monotonic()

    def alive(self):
        return self.proc.poll() is None

    def run(self, settings, timeout):
        """One query: `settings` are its REPORT_* values. Returns what the
        script wrote (the OK:/ERR: answer) as bytes."""
        marker = secrets.token_hex(16).encode("ascii")
        line = marker + b" " + base64.b64encode(json.dumps(settings).encode("utf-8")) + b"\n"
        end = b"\n" + marker + b"\n"
        out = bytearray()
        done = threading.Event()
        failed = []

        def read():
            fd = self.proc.stdout.fileno()
            try:
                while not out.endswith(end):
                    chunk = os.read(fd, 1 << 20)
                    if not chunk:
                        failed.append("ended")
                        break
                    out.extend(chunk)
            except OSError:
                failed.append("read")
            done.set()

        reader = threading.Thread(target=read, daemon=True, name="sql-worker-read")
        try:
            self.proc.stdin.write(line)
            self.proc.stdin.flush()
        except OSError:
            raise WorkerFailed("could not send the query")
        reader.start()
        if not done.wait(timeout):
            self.stop()
            raise WorkerTimedOut()
        if failed:
            self.stop()
            raise WorkerFailed("the PowerShell ended")
        self.last_used = time.monotonic()
        return bytes(out[:-len(end)])

    def stop(self):
        try:
            if self.alive():
                try:
                    self.proc.stdin.write(b"QUIT\n")
                    self.proc.stdin.flush()
                except OSError:
                    pass
                try:
                    self.proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    self.proc.kill()
        except OSError:
            pass
        for pipe in (self.proc.stdin, self.proc.stdout):
            try:
                pipe.close()
            except OSError:
                pass


class SqlWorkerPool:
    """Running workers kept waiting between queries: at most `kept`, each
    ended once unused for `idle_seconds`. A query that finds none waiting
    starts one, so queries still run side by side."""

    def __init__(self, kept, script, idle_seconds):
        self.kept = kept
        self.script = script
        self.idle_seconds = idle_seconds
        self.idle = []
        self.lock = threading.Lock()
        self.closed = False

    def _take(self):
        now = time.monotonic()
        with self.lock:
            stale = [w for w in self.idle if not w.alive() or now - w.last_used > self.idle_seconds]
            self.idle = [w for w in self.idle if w not in stale]
            worker = self.idle.pop() if self.idle else None
        for w in stale:
            w.stop()
        return worker or SqlWorker(self.script)

    def _give(self, worker):
        with self.lock:
            if not self.closed and worker.alive() and len(self.idle) < self.kept:
                self.idle.append(worker)
                return
        worker.stop()

    def run(self, settings, timeout):
        worker = self._take()
        try:
            out = worker.run(settings, timeout)
        except BaseException:
            worker.stop()
            raise
        self._give(worker)
        return out

    def close(self):
        with self.lock:
            self.closed = True
            idle, self.idle = self.idle, []
        for w in idle:
            w.stop()
