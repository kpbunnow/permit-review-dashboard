"""Rehearse a staff update between two packages (development only).

    python tools/rehearse_update.py OLD.zip NEW.zip

Both are zips made here (tools/make_update_package.py or tools/make_release.py).
In a temporary folder it plays the update folder and one computer: the old
version is installed, takes the new one, goes back, and takes it again. Each step
runs the launcher of the version that is installed then, as on a real computer.
A copy with one damaged file must be refused, each version's programs must load, and the
person's own files must stay as they were. Nothing outside that folder is read or changed. Exit code 0 only when every step did what it should.
"""

import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

STEP = """
import sys
folder, root, share, action = sys.argv[1:5]
sys.path.insert(0, folder)
import launch_app
if action == "install":
    version = sys.argv[5]
    launch_app.install_version(share + "/" + version, root, version)
    launch_app.set_current(root, version)
elif action == "starts":
    # Every module loads. The one .pyw starts the app when run, so it only compiles.
    import glob
    import importlib
    import os
    for name in glob.glob(folder + "/*.pyw"):
        with open(name, "rb") as handle:
            compile(handle.read(), name, "exec")
    for name in sorted(glob.glob(folder + "/*.py")):
        importlib.import_module(os.path.basename(name)[:-3])
    import serve_dashboard
    print(serve_dashboard.VERSION)
    sys.exit()
elif action == "problem":
    print(launch_app.release_problem(share) or "")
    sys.exit()
else:
    launch_app.check_for_update(root, {"update_source": share}, launch_app.current_version(root))
print(launch_app.current_version(root))
"""


# What a person's computer holds beside the versions: no update may touch it.
# (The choices kept inside the browser profile: tools/rehearse_profiles.cjs.)
OWN = {"settings.ini": "[launcher]\nupdate_source = synthetic\nland_use_source = report\nwindow = browser\n",
       "data/browser-profile/Default/Local Storage/leveldb/000003.log": "synthetic",
       "arrival_history/2099-01-05.json": "{}"}


def version_folder(zip_path, into):
    """Unpack, and give (version, its folder): the one a computer runs from."""
    with zipfile.ZipFile(zip_path) as package:
        package.extractall(into)
    found = [folder for folder, _, files in os.walk(into) if "RELEASE_CHECKS.txt" in files and "launch_app.py" in files]
    # An update package holds the version twice: its own folder, and Install.
    found = [f for f in found if os.path.basename(f) != "Install"] or found
    if len(found) != 1:
        raise SystemExit("%s does not hold one release" % zip_path)
    with open(os.path.join(found[0], "serve_dashboard.py"), encoding="utf-8") as handle:
        version = next(line.split('"')[1] for line in handle if line.startswith("VERSION = "))
    return version, found[0]


def step(folder, root, share, action, *more):
    done = subprocess.run([sys.executable, "-I", "-B", "-c", STEP, folder, root, share, action, *more],
                          capture_output=True, text=True, timeout=120)
    if done.returncode:
        return "failed: " + (done.stderr.strip().splitlines() or ["no reason given"])[-1]
    return done.stdout.strip()


def rehearse(old_zip, new_zip, say=print):
    with tempfile.TemporaryDirectory() as work:
        path = lambda *parts: os.path.join(work, *parts)
        old, old_from = version_folder(old_zip, path("old"))
        new, new_from = version_folder(new_zip, path("new"))
        if old == new:
            say("FAIL both packages are version %s" % old)
            return 1
        share, root = path("share"), path("pc")
        os.makedirs(root)
        shutil.copytree(old_from, os.path.join(share, old))
        shutil.copytree(new_from, os.path.join(share, new))

        def publish(version):
            with open(os.path.join(share, "latest.txt"), "w", encoding="ascii") as handle:
                handle.write(version + "\n")

        faults = 0

        def expect(what, got, want):
            nonlocal faults
            faults += got != want
            say("%s %s%s" % ("ok  " if got == want else "FAIL", what, "" if got == want else ": %r, not %r" % (got, want)))

        installed = lambda version: os.path.join(root, "versions", version)
        for version in (old, new):
            expect("%s is whole" % version, step(new_from, root, os.path.join(share, version), "problem"), "")
            expect("%s starts" % version, step(os.path.join(share, version), root, share, "starts"), version)
        expect("%s installed" % old, step(old_from, root, share, "install", old), old)
        # A cut copy first: the computer must stay on what it has.
        page = os.path.join(share, new, "Permit_Review_Dashboard.html")
        with open(page, "rb") as handle:
            whole = handle.read()
        with open(page, "wb") as handle:
            handle.write(whole[:-1000])
        publish(new)
        expect("a damaged %s is refused" % new, step(installed(old), root, share, "update"), old)
        with open(page, "wb") as handle:
            handle.write(whole)
        for name, text in OWN.items():
            os.makedirs(os.path.dirname(os.path.join(root, name)), exist_ok=True)
            with open(os.path.join(root, name), "w", encoding="utf-8") as handle:
                handle.write(text)

        def own_files():
            for name, text in OWN.items():
                with open(os.path.join(root, name), encoding="utf-8") as handle:
                    if handle.read() != text:
                        return name + " changed"
            return "kept"

        now = old
        for version, what in ((new, "%s to %s" % (old, new)), (old, "back to %s" % old), (new, "to %s again" % new)):
            publish(version)
            expect(what, step(installed(now), root, share, "update"), version)
            expect("  own files", own_files(), "kept")
            now = version
        say("PASSED" if not faults else "FAILED: %d" % faults)
        return 1 if faults else 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sys.exit(rehearse(sys.argv[1], sys.argv[2]))
