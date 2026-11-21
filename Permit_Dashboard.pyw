"""Permit Review Dashboard - the desktop shortcut starts this file.

Kept deliberately tiny and stable: it only finds the installed version of the
program and hands over to launch_app.py inside it. Updates replace the version
folders, never this file, so it keeps working while the program changes.

Runs under pythonw, so there is no console window.
"""

import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
TITLE = "Permit Review Dashboard"
VERSION_RE = re.compile(r"^[0-9]+(?:\.[0-9]+){0,3}$")


def fail(text):
    """Say what went wrong in a dialog (there is no console to print to).

    Not when the installer is only checking (--check): it reports the result
    itself, and a modal dialog it cannot see would hang it until it timed out.
    """
    if "--check" in sys.argv[1:]:
        return 1
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, text, TITLE, 0x10)
    except Exception:
        pass
    return 1


def has_program(folder):
    try:
        if any(os.path.getsize(os.path.join(folder, name)) == 0 for name in
               ("launch_app.py", "serve_dashboard.py", "Permit_Review_Dashboard.html")):
            return False
        with open(os.path.join(folder, "serve_dashboard.py"), encoding="utf-8") as fh:
            found = re.search(r'^VERSION\s*=\s*"([^"]+)"', fh.read(), re.M)
        return bool(found and found.group(1) == os.path.basename(folder))
    except (OSError, UnicodeError):
        return False


def pick_version_dir():
    """The folder current.txt names, else the highest-numbered installed one."""
    base = os.path.join(ROOT, "versions")
    try:
        with open(os.path.join(ROOT, "current.txt"), encoding="utf-8") as fh:
            named = fh.readline().strip()
    except OSError:
        named = ""
    if VERSION_RE.match(named) and has_program(os.path.join(base, named)):
        return os.path.join(base, named)
    try:
        names = [n for n in os.listdir(base)
                 if VERSION_RE.match(n) and has_program(os.path.join(base, n))]
    except OSError:
        return None
    names.sort(key=lambda n: tuple(int(p) for p in n.split(".")), reverse=True)
    return os.path.join(base, names[0]) if names else None


def main():
    version_dir = pick_version_dir()
    if not version_dir:
        return fail("The dashboard program files were not found in:\n%s\n\n"
                    "Run Install_Dashboard.bat again from the dashboard folder." % ROOT)
    os.chdir(version_dir)
    sys.path.insert(0, version_dir)
    os.environ.setdefault("PERMIT_DASH_LOG_DIR", os.path.join(ROOT, "logs"))
    try:
        import launch_app
        if "--check" in sys.argv[1:]:
            # Used by the installer to prove this exact command starts the
            # program on this computer. Opens nothing; exit code 0 = fine.
            return 0 if launch_app.sd is not None else 1
        return launch_app.main(ROOT, version_dir, sys.argv[1:])
    except Exception as exc:
        # pythonw swallows an uncaught error silently, which would look like
        # "I double-clicked it and nothing happened". Keep the details for
        # support and tell the user.
        try:
            import traceback
            os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
            with open(os.path.join(ROOT, "logs", "launcher_error.log"), "a", encoding="utf-8") as fh:
                fh.write(traceback.format_exc() + "\n")
        except Exception:
            pass
        return fail("The dashboard stopped because of an unexpected problem:\n%s\n\n"
                    "Details were saved in %s." % (exc, os.path.join(ROOT, "logs")))


if __name__ == "__main__":
    sys.exit(main())
