"""Build the zip an administrator copies into an update folder for a release.

    python tools/make_update_package.py --target production
    python tools/make_update_package.py --target test --since 5.22
    python tools/make_update_package.py --update-source "\\\\server\\share\\Dashboard" --name pilot
    python tools/make_update_package.py --target production --support-email someone@example.com

Writes dist/PermitDashboard_<NAME>_UPDATE_<VERSION>.zip holding:

    <VERSION>/               the release (with RELEASE_FILES.txt)
    Install/                 the installer, its settings naming the update folder,
                             and Check_Update_Folder.bat
    README_START_HERE.txt    copy steps, what is new, how to roll back

It deliberately holds NO latest.txt: copying the zip in changes nothing for
anyone. The administrator switches latest.txt last, after the folder check
says the release is complete. (Copying an incomplete release and switching
latest.txt is exactly what stalled the 5.19 update: staff kept 5.17 and the
only sign was a line in each computer's log.)

Each update folder needs its own package, because Install/'s settings name
the folder. --target picks a known one (TARGETS below); --update-source
gives any other. Standard library only.
"""

import argparse
import os
import re
import shutil
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import publish_release  # noqa: E402

# The update folders, as staff computers see them.
TARGETS = {
    "production": "F:\\Common\\Kyle\\Plan Review Dashboard",
    "test": "F:\\Common\\Kyle\\Plan Review Dashboard - Test",
}

README = """PERMIT REVIEW DASHBOARD - {NAME} UPDATE TO {VERSION}
{RULE}

Copy the contents of this folder into  {SHARE}

  1. Copy the "{VERSION}" folder in. Do not copy anything over an existing
     version folder.
  2. Copy the "Install" folder in too (replace the old one).
  3. Double-click Install\\Check_Update_Folder.bat. It must list {VERSION} as
     "Ready". If it says "Not ready", copy the {VERSION} folder again.
  4. LAST: open latest.txt in that folder with Notepad, change its one line to
     {VERSION} and save. Computers move to {VERSION} the next time they open
     the shortcut.
  5. Run Install\\Check_Update_Folder.bat once more: it should say
     "OK: latest.txt names {VERSION}".

To roll back: change latest.txt back to the earlier version (the check lists
which versions are "Ready").

This package is for {SHARE} only. Do not copy it to another update folder:
its Install folder would send new installs to this one.

WHAT IS NEW
{CHANGES}
"""


def _key(version):
    return tuple(int(x) for x in version.split("."))


def changelog_sections(since=None, upto=None):
    """CHANGELOG.md sections newer than `since` (just `upto` when no since)."""
    with open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8") as fh:
        text = fh.read()
    parts = re.split(r"^## ", text, flags=re.M)[1:]
    out = []
    for part in parts:
        version = part.split("\n", 1)[0].strip()
        if not publish_release.VERSION_RE.match(version):
            continue
        if since is not None:
            if _key(version) <= _key(since):
                continue
        elif version != upto:
            continue
        out.append("## " + part.strip())
    return "\n\n".join(out) or "(see CHANGELOG.md)"


def build(update_source, name, since=None, out_dir=None, support_email=None, last_check_folder=None):
    """Build the package; returns (zip path, version)."""
    update_source = update_source.strip()
    if not update_source or any(ord(c) < 32 for c in update_source) or update_source[0] in "\"'":
        sys.exit("--update-source must be a plain folder path (no quotes, no line breaks).")
    if since is not None and not publish_release.VERSION_RE.match(since):
        sys.exit("--since must be a version number, for example 5.22")
    out_dir = out_dir or os.path.join(ROOT, "dist")
    os.makedirs(out_dir, exist_ok=True)
    label = re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_").upper() or "UPDATE"
    work = tempfile.mkdtemp(prefix="update_package_")
    try:
        version, _target = publish_release.publish(work, with_installer=True,
                                                   update_source=update_source, make_live=False,
                                                   support_email=support_email,
                                                   last_check_folder=last_check_folder)
        if os.path.exists(os.path.join(work, "latest.txt")):      # never ship a switch
            os.remove(os.path.join(work, "latest.txt"))
        heading = "PERMIT REVIEW DASHBOARD - %s UPDATE TO %s" % (label, version)
        text = README.format(NAME=label, VERSION=version, SHARE=update_source,
                             RULE="=" * len(heading),
                             CHANGES=changelog_sections(since, version))
        with open(os.path.join(work, "README_START_HERE.txt"), "w", encoding="utf-8", newline="") as fh:
            fh.write(text.replace("\r\n", "\n").replace("\n", "\r\n"))
        top = "PermitDashboard_%s_UPDATE_%s" % (label, version)
        zip_path = os.path.join(out_dir, top + ".zip")
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for dirpath, dirnames, filenames in os.walk(work):
                dirnames.sort()
                for fname in sorted(filenames):
                    full = os.path.join(dirpath, fname)
                    rel = os.path.relpath(full, work).replace(os.sep, "/")
                    zf.write(full, top + "/" + rel)
        return zip_path, version
    finally:
        shutil.rmtree(work, ignore_errors=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build an update package for one update folder.")
    where = parser.add_mutually_exclusive_group(required=True)
    where.add_argument("--target", choices=sorted(TARGETS), help="a known update folder")
    where.add_argument("--update-source", metavar="PATH",
                       help="any other update folder, as staff computers see it")
    parser.add_argument("--name", help="label in the file name (default: the target's name)")
    parser.add_argument("--since", metavar="VERSION",
                        help="list what is new since this version (default: this version only)")
    parser.add_argument("--out", metavar="FOLDER", help="where to write the zip (default: dist/)")
    parser.add_argument("--support-email", metavar="ADDRESS",
                        help="who Report a problem drafts go to, written into this package's "
                             "launcher_settings.ini only (the public repository keeps it blank)")
    parser.add_argument("--last-check-folder", metavar="PATH",
                        help="a folder staff can write to, outside the update folder, where each person's "
                             "last check is kept (docs/DESKTOP_APP.md); written into this package only")
    args = parser.parse_args(argv)
    source = TARGETS[args.target] if args.target else args.update_source
    name = args.name or args.target or "custom"
    zip_path, version = build(source, name, since=args.since, out_dir=args.out,
                              support_email=args.support_email, last_check_folder=args.last_check_folder)
    print("Built %s (version %s, for %s)" % (os.path.relpath(zip_path, ROOT), version, source))
    return 0


if __name__ == "__main__":
    sys.exit(main())
