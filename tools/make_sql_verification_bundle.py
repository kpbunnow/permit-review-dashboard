"""Build a separate developer-only SQL verification kit; never runs SQL.

    python tools/make_sql_verification_bundle.py

Extract outside the installed dashboard and start with START_HERE.md.
The normal staff release/update lists are intentionally unchanged.
"""

import hashlib
import json
import os
import zipfile

from make_release import ROOT, read_version

FILES = (
    "serve_dashboard.py", "report_scripts.py", "report_powershell.py", "source_requests.py", "sql_workers.py", "report_cache.py", "arrival_calibration.py", "diagnostics.py", "source_fallback.py", "source_registry.py", "email_drafts.py", "project_email_links.py",
    "arrival_engine.py", "arrival_model.py", "arrival_service.py", "arrival_actuals.py", "arrival_admin.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_progress.py", "arrival_accuracy.py", "arrival_review.py", "tools/arrival_windows.py", "tools/sql_discovery.py", "tools/data_contracts.py", "tools/sql_dev.py", "tools/city_baseline.py",
    "site_plan_approvals.py", "location_match.py", "tools/site_approvals.py", "docs/SITE_PLAN_APPROVAL_TRIAL.md",
    "Permit_Review_Dashboard.html", "docs/SQL_DEVELOPMENT_LOOP.md",
    "docs/NEXT_SESSION.md", "docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md",
    "docs/archive/SQL_VERIFICATION_SESSION.md", "docs/SQL_FIRST_DATASET_CHECKLIST.md",
    "docs/SQL_SOURCE_INTAKE_TEMPLATE.md", "docs/SQL_SOURCE_RECIPE.md",
    "docs/ACCEPTANCE_RECORD_TEMPLATE.md", "docs/SOURCE_MANIFEST.json",
    "tests/fixtures/sql_metadata.json", "tools/date_exceptions.py",
)
START = """# No-Git SQL developer kit

Extract into a new writable folder outside the installed dashboard. This is
not the staff installer and does nothing at startup. Python 3.14+ and Windows
PowerShell 5.1 are used with the existing Windows sign-in; no Git or database
credentials in files are needed.

For the SQL performance baseline, double-click City_SQL_Baseline.bat on an
authorized city PC. Confirm only in the agreed test window. It runs the fixed
queries twice and leaves results under .sql-dev in a new timing folder.
Keep baseline.json and both audit files local. Review TIMINGS.json before
sharing only that file. See docs/SQL_DEVELOPMENT_LOOP.md for command options.

For individual query development start with docs/NEXT_SESSION.md, item 1:

    python tools/sql_dev.py check issued
    python tools/sql_dev.py audit

It must report sql_executed: false. Then follow docs/SQL_DEVELOPMENT_LOOP.md:
prepare a pinned revision, preflight, explicitly run one source with --live,
and return its small --output JSON report. Query-only iterations need no staff
package or installation. A separate preview uses port 8876; stop it with Ctrl+C.

S1 has dated maintainer source acceptance; second-account/DBA-date gates
remain separate. S2 and DEV1 have dated own-account acceptance. Do not repeat the original completed S1 intake by
default. The selected worksheets are included; the full roadmap/review is at:
https://github.com/kpbunnow/permit-review-dashboard/blob/main/docs/ROADMAP.md
Some reference links in older worksheets require that full repository.

Preparation contacts public GitHub only and verifies the candidate source files pinned
to one commit. Live SQL/preview actions are explicit manual city-workstation
steps. Keep real rows, staff names, credentials and raw errors local. Default
reports contain counts, timing, source/schema facts and revision/query hashes.

CONTENTS.json records this kit's runtime version and SHA-256 file hashes.
Neither the kit nor its offline tests prove live permissions or staff acceptance.
"""


BASELINE_LAUNCHER = """@echo off
setlocal
pushd "%~dp0" || exit /b 1
echo City SQL performance baseline - two read-only passes, no dashboard install.
echo Run only from an authorized workstation during an agreed test window.
echo The default skips the single-permit inspection query.
choice /c YN /n /m "Start both passes now? [Y/N] "
if not "%errorlevel%"=="1" (
  popd
  exit /b 1
)
for %%P in (py python python3) do (
  %%P -c "import sys; sys.exit(sys.version_info < (3,14))" >nul 2>&1
  if not errorlevel 1 (
    set "runner=%%P"
    goto found
  )
)
echo Python 3.14 or newer is required.
popd
pause
exit /b 1
:found
%runner% tools\\city_baseline.py --live
set "result=%errorlevel%"
popd
pause
exit /b %result%
"""


def build(destination=None):
    release = read_version()
    payload = {}
    for name in FILES:
        with open(os.path.join(ROOT, name), "rb") as fh:
            payload[name] = fh.read()
    payload["City_SQL_Baseline.bat"] = BASELINE_LAUNCHER.replace("\n", "\r\n").encode("ascii")
    manifest = {"version": release, "purpose": "developer SQL verification only",
                "files": {name: hashlib.sha256(data).hexdigest()
                          for name, data in sorted(payload.items())}}
    destination = destination or os.path.join(ROOT, "dist", "SQL_Verification_v%s.zip" % release)
    os.makedirs(os.path.dirname(os.path.abspath(destination)), exist_ok=True)
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in payload.items():
            archive.writestr(name, data)
        archive.writestr("START_HERE.md", START)
        archive.writestr("CONTENTS.json", json.dumps(manifest, indent=2) + "\n")
    return destination


if __name__ == "__main__":
    print(build())
