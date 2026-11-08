"""Publish a release to the shared folder the desktop app updates from.

    python tools/publish_release.py FOLDER              publish this checkout's version
    python tools/publish_release.py FOLDER --rollback 5.15   point everyone back at 5.15

FOLDER is the "update_source" staff computers are set to (usually a shared
network folder). Its layout:

    FOLDER/latest.txt          one line: the version everyone should run
    FOLDER/5.16/...            that release's files, plus RELEASE_FILES.txt
    FOLDER/5.15/...            older releases stay put, so a rollback is instant

Each time the app starts it reads latest.txt and, when it names a different
version than the one installed, copies that release and restarts on it.

The order matters and is why this is safe while people are using the folder:
the version folder is written completely FIRST, and latest.txt is switched
LAST (in one atomic rename). A computer that looks in between still sees the
previous version. Standard library only.
"""

import argparse
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import make_release  # noqa: E402

VERSION_RE = re.compile(r"^[0-9]+(?:\.[0-9]+){0,3}$")


def write_file(path, data):
    """Write via a temp file and an atomic rename."""
    tmp = path + ".tmp"
    with open(tmp, "wb") as fh:
        fh.write(data)
    os.replace(tmp, path)


def set_latest(folder, version):
    write_file(os.path.join(folder, "latest.txt"), (version + "\n").encode("ascii"))


def publish(folder):
    version, program, _staging, manifest = make_release.collect_release()
    target = os.path.join(folder, version)
    os.makedirs(target, exist_ok=True)
    for name, data in program.items():
        write_file(os.path.join(target, name), data)
    write_file(os.path.join(target, make_release.MANIFEST_NAME), manifest.encode("utf-8"))
    set_latest(folder, version)                       # last: this is what makes it live
    return version, target


def rollback(folder, version):
    if not VERSION_RE.match(version):
        sys.exit("Not a version number: %s" % version)
    manifest = os.path.join(folder, version, make_release.MANIFEST_NAME)
    if not os.path.isfile(manifest):
        have = sorted(n for n in os.listdir(folder) if VERSION_RE.match(n)) if os.path.isdir(folder) else []
        sys.exit("%s is not published in %s (published: %s)"
                 % (version, folder, ", ".join(have) or "none"))
    set_latest(folder, version)
    return version


def main(argv=None):
    parser = argparse.ArgumentParser(description="Publish a dashboard release.")
    parser.add_argument("folder", help="the update folder (what staff computers are set to)")
    parser.add_argument("--rollback", metavar="VERSION",
                        help="point everyone at an already published version instead")
    args = parser.parse_args(argv)
    if args.rollback:
        print("latest.txt now names %s. Computers switch the next time the app starts."
              % rollback(args.folder, args.rollback))
        return 0
    version, target = publish(args.folder)
    print("Published %s to %s" % (version, target))
    print("latest.txt now names %s. Computers update the next time the app starts." % version)
    return 0


if __name__ == "__main__":
    sys.exit(main())
