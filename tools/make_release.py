"""Build the staff deployment zip.

    python tools/make_release.py

Writes dist/PermitDashboard_v<VERSION>.zip. Staff unzip it and double-click
Install_Dashboard.bat once; that puts the program in their own folder and adds
a desktop shortcut (see install_dashboard.py). The zip holds ONLY what staff
need (no tests, no developer docs, no .github). The version is read from
VERSION in serve_dashboard.py, so bump it there first.

Two groups of files:
  VERSION_FILES  the program itself. The installer (and the auto-update from
                 the shared folder) copies exactly these into
                 versions/<number>/ on the staff computer, listed in
                 RELEASE_FILES.txt.
  STAGING_FILES  the installer and the small launcher the shortcut runs.
                 They live beside the versions and are not part of an update.

Batch files, PowerShell scripts and the settings file are written with CRLF
line endings regardless of how they are stored in your working copy: cmd.exe
misparses LF-only .bat files, Windows PowerShell 5.1 is happiest with CRLF,
and old Notepad shows LF-only text as one line.

Standard library only.
"""

import hashlib
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

VERSION_FILES = [
    "Start_Dashboard.bat",
    "Start_Dashboard.ps1",
    "Run_Service.bat",
    "Run_Service.ps1",
    "serve_dashboard.py",
    "report_scripts.py",       # imported by serve_dashboard.py from the same folder
    "report_powershell.py",    # imported by report_scripts.py (6.54)
    "source_requests.py",      # imported by serve_dashboard.py (6.54)
    "sql_workers.py",          # imported by serve_dashboard.py (6.59)
    "project_email_links.py",  # built with the dashboard from reviewed links
    "email_drafts.py",         # local, unsent Outlook messages
    "report_cache.py",         # imported by serve_dashboard.py (6.59)
    "arrival_calibration.py",  # imported by arrival_admin.py calibrate (7.24, INSP3)
    "source_registry.py",      # imported by serve_dashboard.py (7.13)
    "source_fallback.py",      # imported by serve_dashboard.py (7.14)
    "diagnostics.py",          # imported by serve_dashboard.py (7.15)
    "site_plan_approvals.py",  # building plans approved at a Site Plan location, imported by serve_dashboard.py
    "location_match.py",       # its location match, imported by site_plan_approvals.py
    "arrival_engine.py",       # imported by arrival_model.py and arrival_service.py (6.65)
    "arrival_model.py",        # imported by serve_dashboard.py (6.65)
    "arrival_service.py",      # imported by serve_dashboard.py (6.65)
    "arrival_actuals.py",      # imported by arrival_admin.py (6.73)
    "arrival_admin.py",        # maintainer commands: review and approve actual days (6.73)
    "arrival_streets.py",      # street-network drive times, imported by arrival_admin.py (6.74)
    "arrival_street_model.py", # checked street-model pack and runtime adapter (6.76)
    "arrival_train.py",        # training and held-out scoring, imported by arrival_admin.py (6.75)
    "arrival_progress.py",     # live progress from entered results, imported by arrival_service.py (6.78)
    "arrival_accuracy.py",     # each day's shown times kept and scored, imported by arrival_service.py (6.78)
    "arrival_review.py",       # an earlier day projected against entered, imported by arrival_service.py (6.79)
    "launch_app.py",
    "Permit_Review_Dashboard.html",
    "INSTALL_SERVICE.md",
    "launcher_settings.ini",
]

# Built while the release is made, not stored in the repository (6.87): the
# staff user manual, one self-contained page built from docs/manual/ by
# tools/build_manual.py. It ships beside the dashboard so its header button
# "Manual" opens the copy that matches the installed version, with no network
# and no shared drive. An update copies it like any program file.
MANUAL_FILE = "Permit_Dashboard_User_Manual.html"
BUILT_FILES = [MANUAL_FILE]

STAGING_FILES = [
    "Install_Dashboard.bat",
    "Uninstall_Dashboard.bat",
    "Check_Update_Folder.bat",
    "install_dashboard.py",
    "Permit_Dashboard.pyw",
    "PermitDashboard.ico",
]

MANIFEST_NAME = "RELEASE_FILES.txt"
# Size and SHA-256 of every file, so an updater can refuse a copy that was cut
# short or changed (launch_app.read_checks reads it). Named in the manifest, so
# updaters that do not know it copy it like any program file.
CHECKS_NAME = "RELEASE_CHECKS.txt"
SETTINGS_FILE = "launcher_settings.ini"
CRLF_SUFFIXES = (".bat", ".ps1", ".ini")


def read_version():
    with open(os.path.join(ROOT, "serve_dashboard.py"), encoding="utf-8") as fh:
        m = re.search(r'^VERSION\s*=\s*"([^"]+)"', fh.read(), re.M)
    if not m:
        sys.exit("Could not find VERSION in serve_dashboard.py")
    return m.group(1)


def to_crlf(data):
    return data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")


def check_dashboard_is_built():
    """Never ship a dashboard that does not match src/."""
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    import build_dashboard
    with open(build_dashboard.OUTPUT, "rb") as fh:
        if fh.read() != build_dashboard.build():
            sys.exit("Permit_Review_Dashboard.html is out of date with src/. "
                     "Run: python tools/build_dashboard.py")


def build_manual_page():
    """The user manual as bytes, built from docs/manual/ like
    tools/build_manual.py does; a problem in its source stops the release."""
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    import build_manual
    with open(build_manual.SOURCE, encoding="utf-8") as fh:
        title, intro, chapters, problems, _ = build_manual.parse(fh.read())
    if problems:
        sys.exit("The user manual's source has problems; run: python tools/build_manual.py --check")
    return build_manual.build(title, intro, chapters, read_version()).encode("utf-8")


def _read(name):
    path = os.path.join(ROOT, name)
    if not os.path.isfile(path):
        sys.exit("Missing runtime file: %s" % name)
    with open(path, "rb") as fh:
        data = fh.read()
    return to_crlf(data) if name.lower().endswith(CRLF_SUFFIXES) else data


def collect_release():
    """(version, program files, staging files, manifest text), each file as
    {name: bytes}. Shared by this script and tools/publish_release.py."""
    check_dashboard_is_built()
    version = read_version()
    program = {name: _read(name) for name in VERSION_FILES}
    program[MANUAL_FILE] = build_manual_page()
    staging = {name: _read(name) for name in STAGING_FILES}
    manifest = ("# Files that make up this release; read by the installer and by\r\n"
                "# the auto-update. One plain file name per line.\r\n"
                # First: a manifest cut short still names it.
                + "".join(name + "\r\n" for name in [CHECKS_NAME] + VERSION_FILES + BUILT_FILES))
    return version, program, staging, manifest


def lists(program, staging, manifest):
    """{name: bytes} of the two lists that go with these files. The same beside
    the installer and in the version folder: the settings file, the only one
    that differs there and that an administrator edits, is listed by name only
    (launch_app.file_problem)."""
    lines = ["# Size and SHA-256 of each file of this release. Checked before an",
             "# update or an installation is used. Do not edit."]

    def add(kind, name, data):
        if name == SETTINGS_FILE:
            lines.append("settings 0 - %s" % name)
        else:
            lines.append("%s %d %s %s" % (kind, len(data), hashlib.sha256(data).hexdigest(), name))

    manifest = manifest.encode("utf-8")
    add("file", MANIFEST_NAME, manifest)
    for name, data in sorted(program.items()):
        add("file", name, data)
    for name, data in sorted(staging.items()):
        add("installer", name, data)
    body = "".join(line + "\r\n" for line in lines).encode("utf-8")
    end = "end %d %s\r\n" % (len(lines), hashlib.sha256(body).hexdigest())
    return {MANIFEST_NAME: manifest, CHECKS_NAME: body + end.encode("ascii")}


def main():
    version, program, staging, manifest = collect_release()
    out_dir = os.path.join(ROOT, "dist")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "PermitDashboard_v%s.zip" % version)
    folder = "PermitDashboard"

    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in {**program, **staging, **lists(program, staging, manifest)}.items():
            zf.writestr("%s/%s" % (folder, name), data)

    print("Wrote %s" % os.path.relpath(out_path, ROOT))
    print("Unzip on the staff machine and double-click Install_Dashboard.bat.")


if __name__ == "__main__":
    main()
