"""Development-only demo of the SQL foundation path (roadmap Q6): the REAL
serve_dashboard handler, parameter checks, binding payload, scoped caches,
paging and provenance, answering from synthetic data instead of a database.

    python tools/sql_foundation_demo.py [--port 0]

It registers the test-only views in tests/synthetic_sql_views.py, serves a
copy of the built dashboard with tests/fixtures/sql_foundation_profile.js
injected (the page's side of the same test-only views), and prints
"READY <port>" once listening on 127.0.0.1. tools/browser_smoke.cjs starts it
for its end-to-end scenario. The shipped reports answer with empty synthetic
documents. Never shipped; never contacts SSRS, SQL Server or Accela.
"""

import argparse
import os
import shutil
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tests"))
import serve_dashboard as sd  # noqa: E402
import synthetic_sql_views as syn  # noqa: E402

TAIL = "})();"


def demo_page():
    with open(os.path.join(ROOT, "Permit_Review_Dashboard.html"), encoding="utf-8") as fh:
        html = fh.read()
    with open(os.path.join(ROOT, "tests", "fixtures", "sql_foundation_profile.js"), encoding="utf-8") as fh:
        profile = fh.read()
    end = html.rindex(TAIL)
    return html[:end] + "\n" + profile + "\n" + html[end:]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--port", type=int, default=0)
    ns = ap.parse_args(argv)
    work = tempfile.mkdtemp(prefix="sqlfoundation-")
    try:
        with open(os.path.join(work, sd.DASHBOARD_FILENAME), "w", encoding="utf-8", newline="\n") as fh:
            fh.write(demo_page())
        os.chdir(work)
        with syn.register(sd):
            server = sd.ThreadingHTTPServer(("127.0.0.1", ns.port), sd.DashboardHandler)
            print("READY %d" % server.server_address[1], flush=True)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                sys.stdin.read()            # runs until stdin closes (the smoke test ends it)
            except KeyboardInterrupt:
                pass
            server.shutdown()
            server.server_close()
    finally:
        os.chdir(ROOT)
        shutil.rmtree(work, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
