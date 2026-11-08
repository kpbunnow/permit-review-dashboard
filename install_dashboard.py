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

Standard library only.
"""

import argparse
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
    """(program, arguments) for the shortcut.

    pyw.exe (the Python launcher) is preferred: it finds the newest installed
    Python 3 each time, so upgrading Python does not break the shortcut. If it
    is missing, use the pythonw.exe that belongs to the Python running this.
    """
    script = os.path.join(root, "Permit_Dashboard.pyw")
    pyw = shutil.which("pyw")
    if pyw:
        return pyw, '-3 "%s"' % script
    exe = sys.executable
    sibling = os.path.join(os.path.dirname(exe), "pythonw.exe")
    if os.path.isfile(sibling):
        exe = sibling
    return exe, '"%s"' % script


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
    target, arguments = shortcut_target(root)
    return _run_shortcut_script({
        "PD_DIRS": "|".join(dirs), "PD_NAME": SHORTCUT_NAME,
        "PD_TARGET": target, "PD_ARGS": arguments, "PD_WORKDIR": root,
        "PD_ICON": os.path.join(root, "PermitDashboard.ico"), "PD_REMOVE": "0"})


def remove_shortcuts(dirs=("@Desktop", "@Programs")):
    return _run_shortcut_script({"PD_DIRS": "|".join(dirs), "PD_NAME": SHORTCUT_NAME,
                                 "PD_REMOVE": "1"})


def write_settings(root, update_source):
    """Write this computer's settings.ini naming the update folder."""
    path = os.path.join(root, launch_app.SETTINGS_NAME)
    with open(path, "w", encoding="utf-8", newline="") as fh:
        fh.write("[launcher]\r\nupdate_source = %s\r\n" % update_source)


def install(source_dir, root, shortcuts=True, update_source=None,
            dirs=("@Desktop", "@Programs")):
    """Install the release in source_dir. Returns what was done."""
    version = launch_app.read_version_from_file(os.path.join(source_dir, "serve_dashboard.py"))
    if not version:
        raise InstallError("This folder does not look like a dashboard release "
                           "(serve_dashboard.py with a version is missing).")
    for name in STAGING_FILES:
        if not os.path.isfile(os.path.join(source_dir, name)):
            raise InstallError("%s is missing from this folder. Copy the whole "
                               "dashboard folder again." % name)
    try:
        os.makedirs(root, exist_ok=True)
        launch_app.install_version(source_dir, root, version)
        for name in STAGING_FILES:
            shutil.copyfile(os.path.join(source_dir, name), os.path.join(root, name))
        settings = os.path.join(root, launch_app.SETTINGS_NAME)
        template = os.path.join(source_dir, launch_app.DEFAULT_SETTINGS_NAME)
        if update_source is not None:
            write_settings(root, update_source)
        elif not os.path.exists(settings) and os.path.isfile(template):
            shutil.copyfile(template, settings)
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
    return {"version": version, "root": root, "shortcuts": created,
            "shortcut_problem": problem}


def uninstall(root, dirs=("@Desktop", "@Programs")):
    """Remove the shortcuts and the install folder (only if it is ours)."""
    removed = remove_shortcuts(dirs) if sys.platform == "win32" else []
    if os.path.isfile(os.path.join(root, MARKER)):
        shutil.rmtree(root, ignore_errors=True)
    return {"root": root, "shortcuts": removed}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Install the Permit Review Dashboard.")
    parser.add_argument("--root", default=default_root(), help="Install folder.")
    parser.add_argument("--update-source", metavar="FOLDER",
                        help="Folder new releases are published to (blank turns updates off).")
    parser.add_argument("--no-shortcut", action="store_true", help="Do not create shortcuts.")
    parser.add_argument("--uninstall", action="store_true", help="Remove the app and its shortcuts.")
    parser.add_argument("--quiet", action="store_true", help="No dialog at the end.")
    args = parser.parse_args(argv)

    def say(text, error=False):
        print(text)
        if not args.quiet:
            launch_app.show_message(text, error=error)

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
    say("Permit Review Dashboard %s is installed.\n\n%s" % (done["version"], where))
    return 0


if __name__ == "__main__":
    sys.exit(main())
