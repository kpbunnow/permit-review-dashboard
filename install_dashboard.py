"""Install the Permit Review Dashboard as a desktop app, for the current user.

Run by double-clicking Install_Dashboard.bat (which runs this file). It needs
no administrator rights and touches only the user's own folders:

  %LOCALAPPDATA%\\PermitDashboard\\
      Permit_Dashboard.pyw      what the shortcut starts
      versions\\<number>\\       the program (one folder per release)
      current.txt               which version to run
      settings.ini              this computer's settings (update folder, ...)
      data\\, logs\\             the app window's profile, and logs

  Desktop and Start menu: a "Permit Review Dashboard" shortcut

Run it again at any time to repair or to move to the release in this folder.
`--uninstall` removes the shortcuts and the folder above.

    python install_dashboard.py [--update-source FOLDER] [--no-shortcut]
                                [--root FOLDER] [--uninstall] [--quiet]
                                [--check-folder [FOLDER]]

Standard library only.
"""

import argparse
import configparser
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import launch_app  # noqa: E402  (sits next to this file in the release folder)

SHORTCUT_NAME = "Permit Review Dashboard.lnk"
STAGING_FILES = ("Permit_Dashboard.pyw", "PermitDashboard.ico")
MARKER = "Permit_Dashboard.pyw"          # present in a folder this installer made

_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0

# Creates (or removes) the shortcuts with Windows' own WScript.Shell. It is an
# inline command, not a .ps1 file, so a "scripts must be signed" policy does
# not apply. Every value arrives in an environment variable: nothing is
# spliced into the script text, so no path can change what the script does.
# Windows PowerShell 5.1 syntax only.
_PS_SHORTCUTS = r"""
$ErrorActionPreference = "Stop"
$ws = New-Object -ComObject WScript.Shell
$dirs = @()
foreach ($d in ($env:PD_DIRS -split "\|")) {
  if ($d -eq "@Desktop") { $dirs += [Environment]::GetFolderPath("Desktop") }
  elseif ($d -eq "@Programs") { $dirs += [Environment]::GetFolderPath("Programs") }
  elseif ($d) { $dirs += $d }
}
foreach ($dir in $dirs) {
  $path = Join-Path $dir $env:PD_NAME
  if ($env:PD_REMOVE -eq "1") {
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
    [Console]::Out.WriteLine("REMOVED:" + $path)
    continue
  }
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $s = $ws.CreateShortcut($path)
  $s.TargetPath = $env:PD_TARGET
  $s.Arguments = $env:PD_ARGS
  $s.WorkingDirectory = $env:PD_WORKDIR
  $s.IconLocation = $env:PD_ICON
  $s.Description = "Permit Review Dashboard"
  $s.WindowStyle = 7
  $s.Save()
  [Console]::Out.WriteLine("CREATED:" + $path)
}
"""


class InstallError(Exception):
    """Something the user can act on; the message says what."""


def default_root():
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    return os.path.join(base, "PermitDashboard")


def shortcut_target(root):
    """(program, [arguments]) for the shortcut.

    pyw.exe (the Python launcher) is preferred: it finds the newest installed
    Python 3 each time, so upgrading Python does not break the shortcut. If it
    is missing, use the pythonw.exe that belongs to the Python running this.
    """
    script = os.path.join(root, "Permit_Dashboard.pyw")
    pyw = shutil.which("pyw")
    if pyw:
        return pyw, ["-3", script]
    exe = sys.executable
    sibling = os.path.join(os.path.dirname(exe), "pythonw.exe")
    if os.path.isfile(sibling):
        exe = sibling
    return exe, [script]


def verify_launch(root, timeout=45):
    """Run the EXACT command the shortcut runs, with --check, and report.

    --check (see Permit_Dashboard.pyw) loads the installed program and exits
    without opening anything. So a shortcut that would not start on this
    computer (the Python launcher not resolving, a bad PERMIT_DASH_PORT, a
    broken install) is found here, by the installer, with a message - not
    later by someone double-clicking and seeing nothing. Returns (ok, detail).
    """
    exe, args = shortcut_target(root)
    try:
        result = subprocess.run([exe] + args + ["--check"], capture_output=True,
                                timeout=timeout, creationflags=_NO_WINDOW)
    except (OSError, subprocess.SubprocessError) as exc:
        return False, "%s: %s" % (type(exc).__name__, exc)
    return result.returncode == 0, "exit code %d" % result.returncode


def template_update_source(template):
    """The update_source a release's launcher_settings.ini names ('' if none)."""
    parser = configparser.ConfigParser(interpolation=None)
    try:
        parser.read(template, encoding="utf-8-sig")
        return parser.get("launcher", "update_source", fallback="").strip().strip('"')
    except (OSError, configparser.Error, UnicodeDecodeError):
        return ""


def update_status(root, version):
    """One line telling the installer's user whether updates will work."""
    settings = launch_app.read_settings(root, os.path.join(root, "versions", version))
    source = settings["update_source"]
    if not source:
        return "Automatic updates are OFF (no update folder is set)."
    published = launch_app.call_with_timeout(
        lambda: launch_app.read_published(source), launch_app.UPDATE_CHECK_SECONDS)
    if published:
        return "Updates: this computer follows %s (it publishes version %s)." % (source, published)
    return ("WARNING: the update folder could not be read:\n  %s\n"
            "(no latest.txt there, or no access). The app will still open, but it "
            "will not update until this is fixed." % source)


def _run_shortcut_script(env_extra):
    env = dict(os.environ)
    env.update(env_extra)
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive",
             "-ExecutionPolicy", "Bypass", "-Command", _PS_SHORTCUTS],
            env=env, capture_output=True, timeout=60, creationflags=_NO_WINDOW)
    except (OSError, subprocess.SubprocessError) as exc:
        raise InstallError("Windows PowerShell could not be run to create the "
                           "shortcut (%s)." % exc)
    out = result.stdout.decode("utf-8", errors="replace")
    if result.returncode != 0:
        detail = result.stderr.decode("utf-8", errors="replace").strip()
        raise InstallError("Windows would not create the shortcut. %s" % detail[:300])
    return [line.split(":", 1)[1] for line in out.splitlines() if ":" in line]


def create_shortcuts(root, dirs=("@Desktop", "@Programs")):
    """Create the shortcuts; returns the paths. `dirs` may name folders
    ('@Desktop' and '@Programs' are the user's Desktop and Start menu)."""
    target, args = shortcut_target(root)
    arguments = subprocess.list2cmdline(args)
    return _run_shortcut_script({
        "PD_DIRS": "|".join(dirs), "PD_NAME": SHORTCUT_NAME,
        "PD_TARGET": target, "PD_ARGS": arguments, "PD_WORKDIR": root,
        "PD_ICON": os.path.join(root, "PermitDashboard.ico"), "PD_REMOVE": "0"})


def remove_shortcuts(dirs=("@Desktop", "@Programs")):
    return _run_shortcut_script({"PD_DIRS": "|".join(dirs), "PD_NAME": SHORTCUT_NAME,
                                 "PD_REMOVE": "1"})


def write_settings(root, update_source):
    """Set the update folder in this computer's settings.ini, keeping any
    other choice already made there (active_workflow_source, ...).

    None means repair only. If a previously locked file is now readable,
    leave it untouched, including its existing update folder.

    Only update_source is ever written. Until 5.64 a package that named a
    folder had its whole launcher_settings.ini copied here, which froze that
    release's defaults on this computer: a settings.ini value beats the
    release's own, so a later release changing a default (as 5.64 did for the
    data sources) never reached it.
    """
    path = os.path.join(root, launch_app.SETTINGS_NAME)
    kept = []
    try:
        parser = configparser.ConfigParser(interpolation=None)
        with open(path, encoding="utf-8-sig") as fh:
            parser.read_file(fh)
        if update_source is None:
            return
        if parser.has_section("launcher"):
            kept = [(k, v) for k, v in parser.items("launcher") if k != "update_source"]
    except (configparser.Error, UnicodeDecodeError):
        # Its choices cannot be told apart. Kept beside it, for whoever wants
        # to copy them back; the app needs a file that it can read.
        backup = path + ".unreadable"
        suffix = 0
        with open(path, "rb") as original:
            while True:
                try:
                    target = open(backup if not suffix else backup + "." + str(suffix), "xb")
                    break
                except FileExistsError:
                    suffix += 1
            with target:
                shutil.copyfileobj(original, target)
    except FileNotFoundError:
        pass                    # any other failure stops here: its choices must not be lost
    lines = ["[launcher]", "update_source = %s" % (update_source or "")]
    lines += ["%s = %s" % (k, v) for k, v in kept]
    with open(path, "w", encoding="utf-8", newline="") as fh:
        fh.write("\r\n".join(lines) + "\r\n")


def install(source_dir, root, shortcuts=True, update_source=None,
            dirs=("@Desktop", "@Programs"), verify=True):
    """Install the release in source_dir. Returns what was done.

    Which update folder this computer follows: --update-source if given; else
    the one the release's launcher_settings.ini names (so installing from a
    new package RE-POINTS a computer, which is how testers move from the test
    folder to production); else whatever this computer already had.
    """
    version = launch_app.read_version_from_file(os.path.join(source_dir, "serve_dashboard.py"))
    if not version:
        raise InstallError("This folder does not look like a dashboard release "
                           "(serve_dashboard.py with a version is missing).")
    for name in STAGING_FILES:
        if not os.path.isfile(os.path.join(source_dir, name)):
            raise InstallError("%s is missing from this folder. Copy the whole "
                               "dashboard folder again." % name)
    try:
        # Read once and checked before anything on this computer changes.
        try:
            checks = launch_app.read_checks(source_dir) or {}
        except ValueError as exc:
            raise ValueError("%s. Copy the whole dashboard folder again" % exc) from exc
        launcher = {}
        for name in STAGING_FILES:
            with open(os.path.join(source_dir, name), "rb") as fh:
                launcher[name] = fh.read()
            problem = launch_app.file_problem(checks[name], name, launcher[name]) if name in checks else ""
            if problem:
                raise ValueError("%s. Copy the whole dashboard folder again" % problem)
        os.makedirs(root, exist_ok=True)
        launch_app.install_version(source_dir, root, version)
        for name, data in launcher.items():
            with open(os.path.join(root, name), "wb") as fh:
                fh.write(data)
        settings = os.path.join(root, launch_app.SETTINGS_NAME)
        template = os.path.join(source_dir, launch_app.DEFAULT_SETTINGS_NAME)
        if update_source is not None:
            write_settings(root, update_source)
        elif (folder := template_update_source(template)):
            write_settings(root, folder)
        elif not os.path.exists(settings) or launch_app.read_settings(root, source_dir)["unreadable"]:
            write_settings(root, None)
        launch_app.set_current(root, version)
        launch_app.prune_versions(root)
    except (OSError, ValueError) as exc:
        raise InstallError("Could not copy the program files: %s" % exc)
    created, problem = [], ""
    if shortcuts:
        try:
            created = create_shortcuts(root, dirs)
        except InstallError as exc:
            # The program IS installed; only the convenience shortcut failed
            # (for example PowerShell is restricted). Say so, don't fail.
            problem = str(exc)
    launch_ok, launch_detail = verify_launch(root) if verify else (True, "not checked")
    return {"version": version, "root": root, "shortcuts": created,
            "shortcut_problem": problem, "launch_ok": launch_ok,
            "launch_detail": launch_detail, "updates": update_status(root, version)}


def uninstall(root, dirs=("@Desktop", "@Programs")):
    """Remove the shortcuts and the install folder (only if it is ours)."""
    removed = remove_shortcuts(dirs) if sys.platform == "win32" else []
    if os.path.isfile(os.path.join(root, MARKER)):
        shutil.rmtree(root, ignore_errors=True)
    return {"root": root, "shortcuts": removed}


# ---------------------------------------------------------------------------
# Checking an update folder (Check_Update_Folder.bat)
# ---------------------------------------------------------------------------

def default_check_folder():
    """The update folder this installer belongs to: the one its settings
    name, else the folder the Install folder sits in."""
    named = template_update_source(os.path.join(HERE, "launcher_settings.ini"))
    return named or os.path.dirname(HERE)


def version_folder_problem(folder, version):
    """'' if <folder>/<version> is a complete release of that version, else
    what is wrong with it, in words an administrator can act on."""
    path = os.path.join(folder, version)
    if not os.path.isdir(path):
        return "the folder %s is missing" % version
    try:
        names = launch_app.read_manifest(path)
    except FileNotFoundError:
        return ("%s is missing from it (copy the whole %s folder again)"
                % (launch_app.MANIFEST_NAME, version))
    except (OSError, ValueError) as exc:
        return "its %s cannot be read (%s)" % (launch_app.MANIFEST_NAME, exc)
    missing = [n for n in names if not os.path.isfile(os.path.join(path, n))]
    if missing:
        return "files are missing from it: %s (copy the whole folder again)" % ", ".join(missing)
    empty = [n for n in names if os.path.getsize(os.path.join(path, n)) == 0]
    if empty:
        return "files in it are empty: %s (copy the whole folder again)" % ", ".join(empty)
    inside = launch_app.read_version_from_file(os.path.join(path, "serve_dashboard.py"))
    if inside != version:
        return ("it holds version %s, not %s (the folder was renamed or mixed up)"
                % (inside or "(unknown)", version))
    try:
        problem = launch_app.release_problem(path, names)
    except OSError as exc:
        return "a file in it cannot be read (%s)" % exc
    return "%s (copy the whole folder again)" % problem if problem else ""


def check_update_folder(folder):
    """Check an update folder the way staff computers will use it.

    Returns (ok, lines). ok is False when computers could not update from it:
    latest.txt missing or invalid, or the version it names incomplete. Every
    version folder is checked, so a release copied in but not yet switched on
    is checked BEFORE latest.txt is changed to it.
    """
    lines = ["Update folder: %s" % folder]
    if not os.path.isdir(folder):
        return False, lines + ["PROBLEM: the folder cannot be opened (wrong path, or no access)."]
    live = launch_app.read_published(folder)
    versions = sorted((n for n in os.listdir(folder)
                       if launch_app.VERSION_RE.match(n) and os.path.isdir(os.path.join(folder, n))),
                      key=launch_app.version_key, reverse=True)
    ok = True
    if not os.path.isfile(os.path.join(folder, launch_app.LATEST_NAME)):
        ok = False
        lines.append("PROBLEM: there is no latest.txt, so no computer will update.")
    elif not live:
        ok = False
        lines.append("PROBLEM: latest.txt does not hold a version number on its first line "
                     "(it should be one line, for example 5.25).")
    else:
        problem = version_folder_problem(folder, live)
        if problem:
            ok = False
            lines.append("PROBLEM: latest.txt names %s, but %s. Computers keep their "
                         "current version until this is fixed." % (live, problem))
        else:
            lines.append("OK: latest.txt names %s, and that release is complete. "
                         "Computers update to it the next time they open the shortcut." % live)
    for version in versions:
        if version == live:
            continue
        problem = version_folder_problem(folder, version)
        if problem:
            lines.append("Not ready: %s (%s). Do not point latest.txt at it yet." % (version, problem))
        else:
            lines.append("Ready: %s (complete; latest.txt can be pointed at it, "
                         "for an update or a rollback)." % version)
    return ok, lines


def main(argv=None):
    parser = argparse.ArgumentParser(description="Install the Permit Review Dashboard.")
    parser.add_argument("--root", default=default_root(), help="Install folder.")
    parser.add_argument("--update-source", metavar="FOLDER",
                        help="Folder new releases are published to (blank turns updates off).")
    parser.add_argument("--no-shortcut", action="store_true", help="Do not create shortcuts.")
    parser.add_argument("--uninstall", action="store_true", help="Remove the app and its shortcuts.")
    parser.add_argument("--quiet", action="store_true", help="No dialog at the end.")
    parser.add_argument("--check-folder", nargs="?", const="", metavar="FOLDER",
                        help="Check an update folder instead of installing "
                             "(default: the one this installer belongs to).")
    args = parser.parse_args(argv)

    def say(text, error=False):
        print(text)
        if not args.quiet:
            launch_app.show_message(text, error=error)

    if args.check_folder is not None:
        ok, lines = check_update_folder(args.check_folder or default_check_folder())
        say("\n\n".join(lines), error=not ok)
        return 0 if ok else 1

    if sys.version_info < launch_app.MIN_PYTHON and not args.uninstall:
        say("The dashboard could not be installed.\n\n%s" % launch_app.PYTHON_TOO_OLD, error=True)
        return 1

    try:
        if args.uninstall:
            uninstall(args.root)
            say("The Permit Review Dashboard was removed from this computer.")
            return 0
        done = install(HERE, args.root, shortcuts=not args.no_shortcut,
                       update_source=args.update_source)
    except InstallError as exc:
        say("The dashboard could not be installed.\n\n%s" % exc, error=True)
        return 1
    if done["shortcut_problem"]:
        where = ("The program is installed, but the desktop shortcut could not be "
                 "created:\n%s\n\nYou can still open the dashboard by double-clicking "
                 "this file:\n%s"
                 % (done["shortcut_problem"], os.path.join(done["root"], "Permit_Dashboard.pyw")))
    elif done["shortcuts"]:
        where = ("A \"Permit Review Dashboard\" shortcut was added to your desktop and "
                 "Start menu.\n\nDouble-click it to open the dashboard.")
    else:
        where = "No shortcut was created."
    extra = [done["updates"]]
    if not done["launch_ok"]:
        extra.append("WARNING: a test start of the installed program failed (%s). The "
                     "shortcut may not open the dashboard on this computer; tell your "
                     "support contact." % done["launch_detail"])
    say("Permit Review Dashboard %s is installed.\n\n%s\n\n%s"
        % (done["version"], where, "\n".join(extra)))
    return 0 if done["launch_ok"] else 3


if __name__ == "__main__":
    sys.exit(main())
