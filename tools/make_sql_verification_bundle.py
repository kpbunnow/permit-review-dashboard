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
    "serve_dashboard.py", "report_scripts.py", "tools/sql_discovery.py", "tools/sql_dev.py",
    "Permit_Review_Dashboard.html", "docs/SQL_DEVELOPMENT_LOOP.md",
    "docs/SQL_VERIFICATION_SESSION.md", "docs/SQL_FIRST_DATASET_CHECKLIST.md",
    "docs/SQL_SOURCE_INTAKE_TEMPLATE.md", "docs/SQL_SOURCE_RECIPE.md",
    "docs/ACCEPTANCE_RECORD_TEMPLATE.md", "docs/SOURCE_MANIFEST.json",
    "tests/fixtures/sql_metadata.json",
)
START = """# SQL verification kit (developer only)

This is not the staff dashboard installer. For the no-Git development loop,
read docs/SQL_DEVELOPMENT_LOOP.md. Prepare pulls only four pinned source files;
check is offline unless --live is explicit. A separate preview uses port 8876.

This is a separate kit. Extract into a separate local
folder. It does not update or launch the dashboard and does nothing at startup.
Python 3.14+ and Windows PowerShell 5.1 are needed for the manual live steps.

Read docs/SQL_VERIFICATION_SESSION.md. Start at its first item and report one
result at a time. First check the offline fixture and existing-source retests;
new issued-permit fields and query scopes are still unverified.

Only an authorized person on a city workstation may choose --live. No database
credentials are needed in files. The kit contains fixed read-only catalog/query
commands, not an arbitrary SQL editor. Keep real results in approved local
storage. Do not send permit rows, names, credentials or raw driver messages.

CONTENTS.json records the release version and SHA-256 of each included file.
The kit itself is not proof of actual SQL access or completed staff acceptance.
"""


def build(destination=None):
    release = read_version()
    payload = {}
    for name in FILES:
        with open(os.path.join(ROOT, name), "rb") as fh:
            payload[name] = fh.read()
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
