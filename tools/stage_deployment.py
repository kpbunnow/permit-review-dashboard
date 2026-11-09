"""Build a ready-to-deploy package for one update folder.

    python tools/stage_deployment.py --update-source "F:\\Common\\Kyle\\Plan Review Dashboard - Test"

Writes dist/PermitDashboard_Deployment_v<VERSION>/ and a .zip of it:

    README_START_HERE.txt      step by step: copy, install, test, update, move to production
    TESTER_CHECKLIST.txt       what testers check and report
    1_COPY_TO_SHARE/           the CONTENTS go into the update folder:
        latest.txt             names the version everyone runs
        <version>/             the program
        Install/               what people double-click (its settings already
                               name the update folder)
    2_OPTIONAL_UPDATE_TEST/    a harmless "newer" copy (<version>.1) used only to
        <version>.1/           prove that updating and rolling back work

--update-source is the folder as STAFF COMPUTERS see it (for example a mapped
drive path). The same command with the production path builds the production
package. Standard library only.
"""

import argparse
import os
import shutil
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import publish_release  # noqa: E402

TEMPLATES = ("README_START_HERE.txt", "TESTER_CHECKLIST.txt")


def update_test_version(version):
    """The label for the throw-away newer copy: 5.17 -> 5.17.1."""
    parts = version.split(".")
    if len(parts) >= 4:
        sys.exit("Cannot derive an update-test version from %s" % version)
    return ".".join(parts + ["1"])


def check_source(source):
    cleaned = source.strip()
    if not cleaned or any(ord(c) < 32 for c in cleaned) or cleaned[0] in "\"'" or cleaned[-1] in "\"'":
        sys.exit("--update-source must be a plain folder path (no quotes, no line breaks).")
    return cleaned


def render(text, values):
    for key, value in values.items():
        text = text.replace("{%s}" % key, value)
    return text


def stage(update_source, out_dir):
    """Build the package folder; returns (version, test version, folder)."""
    source = check_source(update_source)
    shutil.rmtree(out_dir, ignore_errors=True)
    share = os.path.join(out_dir, "1_COPY_TO_SHARE")
    update_test = os.path.join(out_dir, "2_OPTIONAL_UPDATE_TEST")
    os.makedirs(share)
    os.makedirs(update_test)

    version, _target = publish_release.publish(share, with_installer=True, update_source=source)
    test_version = update_test_version(version)
    publish_release.publish(update_test, test_version=test_version, make_live=False)

    values = {"SHARE": source, "VERSION": version, "TEST_VERSION": test_version}
    for name in TEMPLATES:
        with open(os.path.join(ROOT, "docs", "deployment", name), encoding="utf-8") as fh:
            text = render(fh.read(), values)
        with open(os.path.join(out_dir, name), "w", encoding="utf-8", newline="") as fh:
            fh.write(text.replace("\r\n", "\n").replace("\n", "\r\n"))
    return version, test_version, out_dir


def zip_folder(folder):
    zip_path = folder.rstrip("\\/") + ".zip"
    base = os.path.basename(folder.rstrip("\\/"))
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for dirpath, dirnames, filenames in os.walk(folder):
            dirnames.sort()
            for name in sorted(filenames):
                full = os.path.join(dirpath, name)
                rel = os.path.relpath(full, folder).replace(os.sep, "/")
                zf.write(full, "%s/%s" % (base, rel))
    return zip_path


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build a deployment package.")
    parser.add_argument("--update-source", required=True, metavar="PATH",
                        help="the update folder as staff computers see it, e.g. F:\\Common\\Kyle\\...")
    parser.add_argument("--out", metavar="FOLDER",
                        help="where to build it (default: dist/PermitDashboard_Deployment_v<VERSION>)")
    args = parser.parse_args(argv)
    version = publish_release.make_release.read_version()
    out = args.out or os.path.join(ROOT, "dist", "PermitDashboard_Deployment_v%s" % version)
    version, test_version, folder = stage(args.update_source, out)
    zip_path = zip_folder(folder)
    print("Built %s (update-test version %s)" % (os.path.relpath(folder, ROOT), test_version))
    print("Zip:   %s" % os.path.relpath(zip_path, ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
