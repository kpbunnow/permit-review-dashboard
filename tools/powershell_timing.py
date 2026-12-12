"""How long the server's PowerShell steps take on this Windows computer.

    python tools/powershell_timing.py

Development and CI only (6.56 performance work). It never contacts a
database or report server: the SQL runs use the script's own self-test table
(REPORT_SQL_SELFTEST). It prints one JSON line of timings in milliseconds
(the median of several runs):

  bare        powershell.exe starting and exiting
  sql_compiled  one self-test query, compiling the C# row writer (today's path)
  sql_script  the same query with the interpreted row loop (no compiling)
  sql_worker  the same query sent to a PowerShell kept running (6.56: what
              the server does now, after the first query)

sql_compiled - sql_script is roughly the compile cost every database request
pays; bare is the start-up cost every request pays. Timing only: never a
failure, except when PowerShell itself is missing.
"""

import json
import os
import statistics
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import serve_dashboard as sd  # noqa: E402

RUNS = int(os.environ.get("TIMING_RUNS", "5"))


def _ms(run):
    times = []
    for _ in range(RUNS):
        start = time.perf_counter()
        run()
        times.append((time.perf_counter() - start) * 1000)
    return {"median": round(statistics.median(times)), "min": round(min(times)), "max": round(max(times))}


def _bare():
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", "exit 0"],
                   check=True, capture_output=True, creationflags=sd._NO_WINDOW)


def _sql(writer):
    def run():
        old = os.environ.get("REPORT_XML_WRITER")
        if writer:
            os.environ["REPORT_XML_WRITER"] = writer
        else:
            os.environ.pop("REPORT_XML_WRITER", None)
        try:
            body = sd._run_powershell_sql(selftest=True)
        finally:
            if old is None:
                os.environ.pop("REPORT_XML_WRITER", None)
            else:
                os.environ["REPORT_XML_WRITER"] = old
        if b"<Details" not in body:
            raise SystemExit("the self-test answer has no rows")
    return run


def _worker_ms():
    sd._sql_workers = sd._SqlWorkerPool(1)
    try:
        _sql(None)()          # starts it and compiles the writer; not counted
        return _ms(_sql(None))
    finally:
        sd.stop_sql_workers()


def main():
    if os.name != "nt":
        raise SystemExit("Windows only: this measures powershell.exe.")
    _bare()   # first start loads PowerShell from disk; not counted
    print(json.dumps({"runs": RUNS, "bare": _ms(_bare), "sql_compiled": _ms(_sql(None)),
                      "sql_script": _ms(_sql("script")), "sql_worker": _worker_ms()}))


if __name__ == "__main__":
    main()
