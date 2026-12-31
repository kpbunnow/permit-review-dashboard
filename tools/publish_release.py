"""Publish a release to the shared folder the desktop app updates from.

    python tools/publish_release.py FOLDER              publish this checkout's version
    python tools/publish_release.py FOLDER --with-installer   ...and write FOLDER/Install too
    python tools/publish_release.py FOLDER --rollback 5.15   point everyone back at 5.15

FOLDER is the "update_source" staff computers are set to (usually a shared
network folder). Its layout:

    FOLDER/latest.txt          one line: the version everyone should run
    FOLDER/5.16/...            that release's files, plus RELEASE_FILES.txt and
                               RELEASE_CHECKS.txt (their names, sizes and SHA-256)
    FOLDER/5.15/...            older releases stay put, so a rollback is instant
    FOLDER/Install/...         (with --with-installer) what a person double-clicks
                               to install; its launcher_settings.ini already
                               names FOLDER as the update folder

Each time the app starts it reads latest.txt and, when it names a different
version than the one installed, copies that release and restarts on it.

The order matters and is why this is safe while people are using the folder:
the version folder is written completely FIRST, and latest.txt is switched
LAST (in one atomic rename). A computer that looks in between still sees the
previous version. Standard library only.
"""

import argparse
import ntpath
import os
import re
import sys
import tempfile
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import make_release  # noqa: E402

sys.path.insert(0, make_release.ROOT)
import install_dashboard  # noqa: E402
import launch_app  # noqa: E402

VERSION_RE = re.compile(r"^[0-9]+(?:\.[0-9]+){0,3}$")


def build(test_version=None):
    """(version, program files, staging files, manifest), optionally relabelled.

    test_version relabels an otherwise identical build with another version
    number so the update and rollback can be tried with a harmless "newer"
    release. It is for testing only: never use it for a real release.
    """
    version, program, staging, manifest = make_release.collect_release()
    if test_version:
        if not VERSION_RE.match(test_version):
            sys.exit("Not a version number: %s" % test_version)
        code, count = re.subn(rb'^VERSION\s*=\s*"[^"]+"',
                              b'VERSION = "' + test_version.encode("ascii") + b'"',
                              program["serve_dashboard.py"], count=1, flags=re.M)
        if count != 1:
            sys.exit("Could not relabel serve_dashboard.py")
        program["serve_dashboard.py"] = code
        version = test_version
    return version, program, staging, manifest


def installer_settings(blank, update_source):
    """launcher_settings.ini text with update_source filled in (CRLF)."""
    text = blank.decode("utf-8")
    line = "update_source =\r\n"
    if text.count(line) != 1:
        sys.exit("launcher_settings.ini does not have the expected blank update_source line")
    return text.replace(line, "update_source = %s\r\n" % update_source).encode("utf-8")


# The problem-report address (6.57 "Report a problem") for one office's
# packages. The repository ships support_email blank: it is public, so a
# real address is written into a package at build time instead of being
# committed. Same rule as the server's set_support_email: one plain address.
SUPPORT_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$")


def with_support_email(settings, address):
    """launcher_settings.ini bytes with support_email set to `address`."""
    address = (address or "").strip()
    if not SUPPORT_EMAIL_RE.match(address):
        sys.exit("--support-email must be one plain email address, for example someone@example.com")
    text = settings.decode("utf-8")
    line = "support_email =\r\n"
    if text.count(line) != 1:
        sys.exit("launcher_settings.ini does not have the expected blank support_email line")
    return text.replace(line, "support_email = %s\r\n" % address).encode("utf-8")


def with_last_check_folder(settings, folder, update_source):
    """launcher_settings.ini bytes with last_check_folder set (7.94). A Windows
    path, checked here as such: the build may run on another system. Staff can
    write there, so it is never the update folder, in it or around it."""
    folder = (folder or "").strip()
    if not re.match(r'^(?:\\\\[^\\/:*?"<>|\s][^/:*?"<>|\x00-\x1f]*\\[^/:*?"<>|\x00-\x1f]+|[A-Za-z]:\\[^/:*?"<>|\x00-\x1f]+)$', folder):
        sys.exit("--last-check-folder must be a full Windows folder path, for example \\\\fileserver\\apps\\LastCheck")
    ours, theirs = (ntpath.normcase(ntpath.normpath(p)).rstrip("\\. ") + "\\" for p in (folder, update_source or ""))
    if update_source and (ours.startswith(theirs) or theirs.startswith(ours)):
        sys.exit("--last-check-folder must be outside the update folder: staff can write to it")
    text = settings.decode("utf-8")
    line = "last_check_folder =\r\n"
    if text.count(line) != 1:
        sys.exit("launcher_settings.ini does not have the expected blank last_check_folder line")
    return text.replace(line, "last_check_folder = %s\r\n" % folder).encode("utf-8")


def write_installer(folder, program, staging, manifest, update_source):
    """FOLDER/Install: the flat release a person double-clicks to install."""
    target = os.path.join(folder, "Install")
    os.makedirs(target, exist_ok=True)
    files = dict(program)
    files.update(staging)
    files["launcher_settings.ini"] = installer_settings(program["launcher_settings.ini"], update_source)
    for name, data in files.items():
        write_file(os.path.join(target, name), data)
    for name, data in make_release.lists(program, staging, manifest).items():
        write_file(os.path.join(target, name), data)
    return target


def write_file(path, data):
    """Write via a temp file and an atomic rename."""
    tmp = path + "." + uuid.uuid4().hex + ".tmp"
    try:
        with open(tmp, "xb") as fh:
            fh.write(data)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def stage_version(folder, version, files):
    """A version already cached on staff computers must never change."""
    target = os.path.join(folder, version)
    os.makedirs(folder, exist_ok=True)
    if os.path.lexists(target):
        # Allow --no-latest followed by activation of the identical build.
        for name, data in files.items():
            path = os.path.join(target, name)
            if os.path.isfile(path):
                with open(path, "rb") as fh:
                    if fh.read() == data:
                        continue
            sys.exit("Version %s already exists with different or missing %s. "
                     "Publish changes under a new version." % (version, name))
    else:
        # Stage on the same share. A competing publish cannot replace a
        # populated directory with rename, and failures leave no partial version.
        with tempfile.TemporaryDirectory(dir=folder, prefix=".incoming-") as temp:
            staged = os.path.join(temp, version)
            os.mkdir(staged)
            for name, data in files.items():
                write_file(os.path.join(staged, name), data)
            os.rename(staged, target)
    return target


def set_latest(folder, version):
    write_file(os.path.join(folder, "latest.txt"), (version + "\n").encode("ascii"))


def publish(folder, with_installer=False, update_source=None, test_version=None,
            make_live=True, support_email=None, last_check_folder=None):
    """Write a release into FOLDER. Returns (version, version folder).

    The version folder is written completely first; latest.txt is switched
    last (and only if make_live), so nobody ever sees a half-published release.
    """
    version, program, staging, manifest = build(test_version)
    if support_email:
        program["launcher_settings.ini"] = with_support_email(program["launcher_settings.ini"], support_email)
    if last_check_folder:
        program["launcher_settings.ini"] = with_last_check_folder(
            program["launcher_settings.ini"], last_check_folder, update_source or folder)
    files = {**program, **make_release.lists(program, staging, manifest)}
    target = stage_version(folder, version, files)
    if with_installer:
        write_installer(folder, program, staging, manifest, update_source or folder)
    if make_live:
        set_latest(folder, version)                   # last: this is what makes it live
    return version, target


def rollback(folder, version):
    if not VERSION_RE.match(version):
        sys.exit("Not a version number: %s" % version)
    manifest = os.path.join(folder, version, make_release.MANIFEST_NAME)
    if not os.path.isfile(manifest):
        have = sorted(n for n in os.listdir(folder) if VERSION_RE.match(n)) if os.path.isdir(folder) else []
        sys.exit("%s is not published in %s (published: %s)"
                 % (version, folder, ", ".join(have) or "none"))
    problem = install_dashboard.version_folder_problem(folder, version)
    if problem:
        sys.exit("Cannot roll back to %s: %s" % (version, problem))
    names = launch_app.read_manifest(os.path.join(folder, version))
    if not set(launch_app.REQUIRED_FILES).issubset(names):
        sys.exit("Cannot roll back to %s: manifest omits required files" % version)
    set_latest(folder, version)
    return version


def main(argv=None):
    parser = argparse.ArgumentParser(description="Publish a dashboard release.")
    parser.add_argument("folder", help="the update folder (what staff computers are set to)")
    parser.add_argument("--rollback", metavar="VERSION",
                        help="point everyone at an already published version instead")
    parser.add_argument("--with-installer", action="store_true",
                        help="also write FOLDER/Install (the installer, with the update folder preset)")
    parser.add_argument("--update-source", metavar="PATH",
                        help="the update folder as STAFF COMPUTERS see it, for the installer's "
                             "settings (default: FOLDER). Use when you publish to a staging "
                             "copy that will be moved to its real location afterwards.")
    parser.add_argument("--test-version", metavar="VERSION",
                        help="TESTING ONLY: relabel this build as another version number")
    parser.add_argument("--no-latest", action="store_true",
                        help="write the version folder but do not switch latest.txt")
    args = parser.parse_args(argv)
    if args.rollback:
        print("latest.txt now names %s. Computers switch the next time the app starts."
              % rollback(args.folder, args.rollback))
        return 0
    version, target = publish(args.folder, args.with_installer, args.update_source,
                              args.test_version, make_live=not args.no_latest)
    print("Published %s to %s" % (version, target))
    if args.no_latest:
        print("latest.txt was NOT changed; set it to %s when you want computers to switch." % version)
    else:
        print("latest.txt now names %s. Computers update the next time the app starts." % version)
    return 0


if __name__ == "__main__":
    sys.exit(main())
