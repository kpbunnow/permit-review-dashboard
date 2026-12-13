"""The PowerShells kept running for the database queries (6.56).

Every database query used to start its own powershell.exe, which then
compiled the C# row writer (6.44) before reading a single row: seconds of CPU
per query, paid again by each of the several queries a Refresh runs. A worker
runs PS_SQL_WORKER_SCRIPT (report_powershell.py), compiles the writer once and
answers one query at a time: each query is one line (a random marker and the
query's REPORT_* settings as base64 JSON) and the answer ends with the marker.

Split out of serve_dashboard.py in 6.61. The server owns the pool (its
start_sql_workers / stop_sql_workers and when to fall back to a one-shot
PowerShell); this module only runs the processes. Standard library only, and
no console output: it runs under the desktop app (pythonw).
"""

import base64
import json
import os
import re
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


class WorkerClosed(Exception):
    """Shutdown cancelled the request; it must not start a fallback process."""


class SqlWorker:
    """One PowerShell running `script` (PS_SQL_WORKER_SCRIPT), answering one
    query at a time over its stdin and stdout."""

    def __init__(self, script):
        self._stop_lock = threading.Lock()
        self._stopped = False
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
            try:
                fd = self.proc.stdout.fileno()
                while not out.endswith(end):
                    chunk = os.read(fd, 1 << 20)
                    if not chunk:
                        failed.append("ended")
                        break
                    out.extend(chunk)
            except (OSError, ValueError):
                failed.append("read")
            done.set()

        def write():
            try:
                self.proc.stdin.write(line)
                self.proc.stdin.flush()
            except (OSError, ValueError):
                failed.append("write")
                done.set()

        # Pipe writes can block too (for example, a child stuck before it
        # reads a large query). Both I/O directions belong to the deadline.
        reader = threading.Thread(target=read, daemon=True, name="sql-worker-read")
        writer = threading.Thread(target=write, daemon=True, name="sql-worker-write")
        reader.start()
        writer.start()
        if not done.wait(timeout):
            self.stop()
            raise WorkerTimedOut()
        if failed:
            self.stop()
            raise WorkerFailed("the PowerShell ended")
        payload = bytes(out[:-len(end)])
        answer = payload.strip()
        # A marker only establishes framing. A broken worker can still
        # return junk or corrupt base64; retire it before it re-enters the
        # pool so _run_sql_report uses the one-process fallback.
        encoded = memoryview(answer)[3:] if answer.startswith(b"OK:") else None
        valid = (encoded is not None and len(encoded) % 4 == 0 and
                 re.fullmatch(rb"[A-Za-z0-9+/]*={0,2}", encoded) is not None)
        if not valid and re.match(rb"ERR:-?[0-9]{1,9}:", answer) is None:
            self.stop()
            raise WorkerFailed("invalid answer")
        self.last_used = time.monotonic()
        return payload

    def stop(self):
        # close(), the waiting query and a timeout may all retire this same
        # process. Only one caller kills/closes its pipes.
        with self._stop_lock:
            if self._stopped:
                return
            self._stopped = True
            self._stop()

    def _stop(self):
        try:
            if self.alive():
                # Never write QUIT to a pipe whose reader may be stuck.
                # Killing first also releases any blocked writer thread.
                self.proc.kill()
                try:
                    self.proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    pass
        except OSError:
            pass
        for pipe in (self.proc.stdin, self.proc.stdout):
            try:
                pipe.close()
            except (OSError, ValueError):
                pass


# What stats() counts (PERF2, 6.68): how often a query found a running
# PowerShell, how often one had to start, and how runs ended. Counts only:
# never a query, a setting, a message or a time of day.
POOL_COUNTS = ("started", "reused", "answered", "failed", "timed_out", "idle_ended")


class SqlWorkerPool:
    """Running workers kept waiting between queries: at most `kept`, each
    ended once unused for `idle_seconds`. A query that finds none waiting
    starts one, so queries still run side by side."""

    def __init__(self, kept, script, idle_seconds):
        self.kept = kept
        self.script = script
        self.idle_seconds = idle_seconds
        self.idle = []
        self.active = set()
        self.lock = threading.Lock()
        self.closed = False
        self.counts = dict.fromkeys(POOL_COUNTS, 0)

    def _count(self, name):
        with self.lock:
            self.counts[name] += 1

    def stats(self):
        """The counts since this pool started, and how many processes are
        waiting and busy now (PERF2: measure reuse before tuning it)."""
        with self.lock:
            out = dict(self.counts)
            out["waiting"] = len(self.idle)
            out["busy"] = len(self.active)
        return out

    def _take(self):
        now = time.monotonic()
        with self.lock:
            if self.closed:
                raise WorkerClosed()
            stale = [w for w in self.idle if not w.alive() or now - w.last_used > self.idle_seconds]
            self.idle = [w for w in self.idle if w not in stale]
            worker = self.idle.pop() if self.idle else None
            self.counts["idle_ended"] += len(stale)
            self.counts["reused" if worker else "started"] += 1
        for w in stale:
            w.stop()
        worker = worker or SqlWorker(self.script)
        # Starting a process happens outside the lock so simultaneous
        # queries do not serialize. Shutdown may have happened meanwhile.
        with self.lock:
            closed = self.closed
            if not closed:
                self.active.add(worker)
        if closed:
            worker.stop()
            raise WorkerClosed()
        return worker

    def _give(self, worker):
        with self.lock:
            self.active.discard(worker)
            closed = self.closed
            if not self.closed and worker.alive() and len(self.idle) < self.kept:
                self.idle.append(worker)
                return True
        worker.stop()
        return not closed

    def run(self, settings, timeout):
        worker = self._take()
        try:
            out = worker.run(settings, timeout)
        except BaseException as exc:
            worker.stop()
            with self.lock:
                self.active.discard(worker)
                closed = self.closed
                if not closed:
                    if isinstance(exc, WorkerTimedOut):
                        self.counts["timed_out"] += 1
                    elif isinstance(exc, Exception):
                        self.counts["failed"] += 1
            if closed and isinstance(exc, Exception):
                raise WorkerClosed() from None
            raise
        if not self._give(worker):
            raise WorkerClosed()
        self._count("answered")
        return out

    def close(self):
        with self.lock:
            self.closed = True
            workers = self.idle + list(self.active)
            self.idle = []
        for w in workers:
            w.stop()
