"""Build the staff deployment zip.

    python tools/make_release.py

Writes dist/PermitDashboard_v<VERSION>.zip containing ONLY the files staff
need on their machine (no tests, no docs for developers, no .github). The
version is read from VERSION in serve_dashboard.py, so bump it there first.

Batch files and PowerShell scripts are written with CRLF line endings
regardless of how they are stored in your working copy: cmd.exe misparses
LF-only .bat files, and Windows PowerShell 5.1 is happiest with CRLF too.

Standard library only.
"""

import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

RUNTIME_FILES = [
    "Start_Dashboard.bat",
    "Start_Dashboard.ps1",
    "Run_Service.bat",
    "Run_Service.ps1",
    "serve_dashboard.py",
    "Permit_Review_Dashboard.html",
    "INSTALL_SERVICE.md",
]


def read_version():
    with open(os.path.join(ROOT, "serve_dashboard.py"), encoding="utf-8") as fh:
        m = re.search(r'^VERSION\s*=\s*"([^"]+)"', fh.read(), re.M)
    if not m:
        sys.exit("Could not find VERSION in serve_dashboard.py")
    return m.group(1)


def to_crlf(data):
    return data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")


def main():
    # Never ship a dashboard that does not match src/.
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    import build_dashboard
    with open(build_dashboard.OUTPUT, "rb") as fh:
        if fh.read() != build_dashboard.build():
            sys.exit("Permit_Review_Dashboard.html is out of date with src/. "
                     "Run: python tools/build_dashboard.py")
    version = read_version()
    out_dir = os.path.join(ROOT, "dist")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "PermitDashboard_v%s.zip" % version)
    folder = "PermitDashboard"

    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for name in RUNTIME_FILES:
            src = os.path.join(ROOT, name)
            if not os.path.isfile(src):
                sys.exit("Missing runtime file: %s" % name)
            with open(src, "rb") as fh:
                data = fh.read()
            if name.lower().endswith((".bat", ".ps1")):
                data = to_crlf(data)
            zf.writestr("%s/%s" % (folder, name), data)

    print("Wrote %s" % os.path.relpath(out_path, ROOT))
    print("Unzip on the staff machine; the files must stay together in one folder.")


if __name__ == "__main__":
    main()
