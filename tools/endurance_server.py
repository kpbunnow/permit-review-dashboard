"""The dashboard's own server under a long day of refreshes (development only).

    python tools/endurance_server.py [--seconds 45] [--seed 1]

The real server (its handler, caches and worker pool) answers three windows at
once. Each query goes to a real child process that stands in for PowerShell and
answers synthetic rows; some answer late, with an error, with junk, never, or
the process ends. The caches are set to keep nothing, so every read is a query.
Nothing but this computer is contacted.

Memory, threads, open files, child processes and cached bytes are read at rest
after every round. It fails on steady growth, a child process left over, a
refused read after the faults end, or a request that never returned.
"""

import argparse
import ctypes
import gc
import http.client
import json
import os
import random
import statistics
import subprocess
import sys
import threading
import time
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "tools"), os.path.join(ROOT, "tests")]
import no_city; no_city.on()  # noqa: E402,E702  nothing may reach a city server
import report_cache  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_dev  # noqa: E402

# One query a line, as the PowerShell worker reads them (sql_workers.py).
STAND_IN = r'''
import base64, json, os, random, sys, time
pick = random.Random(int(sys.argv[1]))
with open(os.path.join(os.path.dirname(sys.argv[2]), 'answers'), encoding='ascii') as handle: answers = json.load(handle)
for line in sys.stdin.buffer:
    marker, payload = line.split(b" ", 1)
    s = json.loads(base64.b64decode(payload))
    what = pick.random() if os.path.exists(sys.argv[2]) else 1
    if what < .04: sys.exit()
    if what < .06: time.sleep(600)
    if what < .10: out = b"OK:not base64"
    elif what < .20: out = b"ERR:-1:synthetic failure"
    else:
        if what < .30: time.sleep(.05)
        out = b"OK:" + base64.b64encode(answers[s["REPORT_XML_NAME"]].encode())
    sys.stdout.buffer.write(out + b"\n" + marker + b"\n"); sys.stdout.buffer.flush()
'''


def answers():
    """A synthetic answer for each query, with every column it returns."""
    out = {}
    for name, spec in sd._SQL_REPORTS.items():
        columns = sql_dev.projection(getattr(sd, spec["sql"]))
        rows = "".join("<Details %s />" % " ".join('%s%s="%d"' % (spec["prefix"], c, i) for c in columns) for i in range(400))
        out[spec["name"]] = '<Report xmlns="%s" Name="%s"><%s><Details_Collection>%s</Details_Collection></%s></Report>' % (
            spec["ns"], spec["name"], spec["tablix"], rows, spec["tablix"])
    return out


def children():
    """This process's own child processes (Linux)."""
    found = []
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            with open("/proc/%s/stat" % pid, encoding="ascii", errors="replace") as handle:
                found += [int(pid)] if handle.read().rpartition(")")[2].split()[1] == str(os.getpid()) else []
        except OSError:
            pass
    return found


def reading():
    # What the C library keeps for later use is given back first, so a reading is what is held.
    gc.collect()
    try:
        ctypes.CDLL(None).malloc_trim(0)
    except AttributeError:
        pass
    with open("/proc/self/statm", encoding="ascii") as handle:
        pages = int(handle.read().split()[1])
    return {"rss_mb": round(pages * os.sysconf("SC_PAGE_SIZE") / 1048576, 1), "threads": threading.active_count(),
            "files": len(os.listdir("/proc/self/fd")), "children": len(children()), "scoped": len(sd._scoped_caches)}


def get(port, path):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
    try:
        c.request("GET", path)
        r = c.getresponse()
        r.read()
        return r.status
    finally:
        c.close()


def grows(values, least):
    """After the first third (warm-up): the end above the start by more than
    `least`, and later readings above earlier ones in most pairs (Kendall's tau)."""
    kept = values[len(values) // 3:]
    pairs = [(b > a) - (b < a) for i, a in enumerate(kept) for b in kept[i + 1:]]
    half = len(kept) // 2
    return len(kept) >= 6 and statistics.median(kept[half:]) - statistics.median(kept[:half]) > least and sum(pairs) > .5 * len(pairs)


def run(seconds, seed, work, leak=False):
    pick, flag = random.Random(seed), os.path.join(work, "faults")
    counting, started, statuses, readings, problems = threading.Lock(), [0], {}, [], []
    real = subprocess.Popen

    def popen(args, **more):
        started[0] += 1
        return real([sys.executable, "-I", "-c", STAND_IN, str(seed * 1000 + started[0]), flag], **more)

    with open(os.path.join(work, "answers"), "w", encoding="ascii") as handle:
        json.dump(answers(), handle)
    kept = []
    paths = ["/db/%s.xml" % v for v, spec in sd.DATABASE_VIEWS.items() if not spec.get("params")]
    # Distinct permits: more than the scoped answers the server keeps (SCOPED_CACHE_ENTRIES).
    scoped = lambda: ["/db/inspections.xml?record=BLD-2099-%05d" % pick.randrange(99999) for _ in range(6)]
    paths += ["/ssrs.xml", "/historic.xml", "/landuse.xml", "/", "/version", "/health", "/support.json"]

    def one(path):
        try:
            status = get(port, path)
        except Exception as exc:                 # a request with no answer at all
            status = type(exc).__name__
        with counting:
            statuses[status] = statuses.get(status, 0) + 1
        if leak:
            kept.append(bytearray(200000))

    def round_of(todo):
        threads = [threading.Thread(target=one, args=(path,)) for path in todo]
        for t in threads:
            t.start()
        for t in threads:
            t.join(40)
        if any(t.is_alive() for t in threads):
            problems.append("a request never returned")

    def no_powershell(*_args, **_more):          # the fallback for a failed worker
        return subprocess.CompletedProcess([], 0, b"ERR:0:synthetic: no PowerShell here", b"")

    # No query carries an address: the guard (no_city) refuses one that does.
    with mock.patch.object(sd, "_land_use_connection_string", lambda: ""), mock.patch.object(sd.sql_workers.subprocess, "Popen", popen), mock.patch.object(sd, "_run_powershell", no_powershell), \
            mock.patch.object(report_cache.ReportCache, "_check_cached", lambda self: None):
        pool = sd.sql_workers.SqlWorkerPool(sd.SQL_WORKERS_KEPT, "stand-in", sd.SQL_WORKER_IDLE_SECONDS)
        run_query = pool.run
        pool.run = lambda settings, timeout: run_query(settings, min(timeout, 1.5))
        sd._sql_workers = pool
        server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        port = server.server_address[1]
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            end, rounds = time.monotonic() + seconds, 0
            while time.monotonic() < end:
                rounds += 1
                if rounds % 3:
                    open(flag, "w").close()
                elif os.path.exists(flag):
                    os.remove(flag)
                round_of(pick.sample(paths, len(paths)) + pick.choices(paths, k=len(paths)) + scoped())
                time.sleep(.05)
                readings.append(reading())
            if os.path.exists(flag):
                os.remove(flag)
            # A stand-in that sleeps through its deadline is ended and replaced.
            statuses_during = dict(statuses)
            statuses.clear()
            round_of(paths)
            if any(not isinstance(s, int) for s in list(statuses_during) + list(statuses)):
                problems.append("a request had no answer")
            stats, after = pool.stats(), dict(statuses)
            refused = sum(n for s, n in after.items() if s != 200)
            if refused:
                problems.append("%d reads refused after the faults ended" % refused)
        finally:
            server.shutdown()
            server.server_close()
            sd.stop_sql_workers()
    time.sleep(.3)
    left = children()
    if left:
        problems.append("%d child processes left after closing" % len(left))
    if max(r["children"] for r in readings) > sd.SQL_WORKERS_KEPT:
        problems.append("more PowerShells kept at rest than SQL_WORKERS_KEPT")
    for name, least in (("rss_mb", 5), ("threads", 3), ("files", 5), ("scoped", 5)):
        if grows([r[name] for r in readings], least):
            problems.append(name + " grows")
    return {"seed": seed, "rounds": rounds, "requests": sum(statuses_during.values()), "statuses": {str(k): v for k, v in statuses_during.items()},
            "after_the_faults": {str(k): v for k, v in after.items()}, "workers": stats, "first": readings[0], "middle": readings[len(readings) // 2], "last": readings[-1],
            "most": {k: max(r[k] for r in readings) for k in readings[0]}, "rss": [r["rss_mb"] for r in readings], "problems": problems}


def main(argv=None):
    import logging
    import tempfile
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--seconds", type=float, default=45)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--leak", action="store_true", help="plant a leak, to see that it is found")
    ns = ap.parse_args(argv)
    if not os.path.isdir("/proc/self/fd"):
        print("Needs Linux (/proc). On Windows, watch the server's memory in Task Manager instead.")
        return 2
    logging.disable(logging.CRITICAL)
    with tempfile.TemporaryDirectory() as work:
        out = run(ns.seconds, ns.seed, work, ns.leak)
    print(json.dumps(out, indent=1))
    print("PROBLEMS: " + "; ".join(out["problems"]) if out["problems"] else "PASSED")
    return 1 if out["problems"] else 0


if __name__ == "__main__":
    sys.exit(main())
