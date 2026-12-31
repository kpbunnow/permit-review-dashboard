"""Desktop launcher: the Permit Review Dashboard as an ordinary desktop app.

The desktop shortcut starts Permit_Dashboard.pyw (a few lines that find the
installed version and call main() here). It runs under pythonw, so there is
no console window at all, and it does five things:

  1. UPDATE   If an update folder is configured (launcher_settings.ini), look
              at <folder>/latest.txt. When it names a different version than
              the installed one, copy that release into versions/<number>,
              point current.txt at it and restart on the new code. If the
              folder cannot be reached quickly, run what is installed.
  2. SERVE    Run the dashboard server INSIDE this process (not as a hidden
              child), so closing the app can never leave a server behind.
  3. WINDOW   Open the dashboard in its own Microsoft Edge (or Chrome) app
              window - no tabs, no address bar - with its own settings
              profile, so saved filters and the theme persist.
  4. WAIT     Stay until that window closes. If the browser hands the window
              to a copy that was already running, watch the page's heartbeat
              (/ping) instead.
  5. QUIT     Stop the server and exit.

Releases never overwrite files in place: each lives in its own versions/
folder, so an update cannot leave a half-replaced program and a rollback is
just pointing at an older folder. Nothing here needs administrator rights.

Standard library only. Written to be importable and testable on any OS; the
few Windows-only calls are isolated and guarded.
"""

import configparser
import ctypes
import hashlib
import http.client
import io
import logging
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
import uuid

# A pythonw process has no console: sys.stdout / sys.stderr are None. print()
# does nothing then, but a direct write (sys.stderr.write) fails. Give them
# somewhere harmless.
for _stream in ("stdout", "stderr"):
    if getattr(sys, _stream) is None:
        setattr(sys, _stream, open(os.devnull, "w", encoding="utf-8"))

# The oldest Python the program supports; equal to serve_dashboard.MIN_PYTHON
# (a test checks). Checked before that import, because an older Python may
# not even parse the server, and pythonw would then fail with no message.
MIN_PYTHON = (3, 14)
PYTHON_TOO_OLD = (
    "This computer runs Python %d.%d, but the dashboard needs Python %d.%d or newer.\n\n"
    "Install a newer Python (ask the dashboard maintainer if you are unsure how), "
    "then open the dashboard again." % (sys.version_info[:2] + MIN_PYTHON))

# serve_dashboard exits at import time on a mistyped PERMIT_DASH_PORT, with a
# message written to stderr. Catch that so it can be shown in a dialog.
IMPORT_PROBLEM = ""
_captured = io.StringIO()
_real_stderr = sys.stderr
if sys.version_info < MIN_PYTHON:
    sd = None
    IMPORT_PROBLEM = PYTHON_TOO_OLD
else:
    try:
        sys.stderr = _captured
        import serve_dashboard as sd
    except SystemExit:
        sd = None
        IMPORT_PROBLEM = _captured.getvalue().strip() or "The dashboard server could not start."
    except Exception as _exc:                                # pylint: disable=broad-except
        # A program file next to serve_dashboard.py (report_scripts.py,
        # report_powershell.py, source_requests.py, sql_workers.py, report_cache.py,
        # source_registry.py, source_fallback.py, diagnostics.py
        # or arrival_*.py) is
        # missing, empty or cut short (an empty one is an AttributeError here,
        # not an ImportError): a damaged copy. main() must still run, because
        # it is what replaces a damaged version. Say what to do instead of failing silently
        # under pythonw, which has no console to show a traceback.
        sd = None
        IMPORT_PROBLEM = ("Part of the dashboard program is missing or damaged on this computer. "
                          "Run Install_Dashboard.bat again from the shared folder, or ask "
                          "the dashboard maintainer.\n\n(%s: %s)" % (type(_exc).__name__, _exc))
    finally:
        sys.stderr = _real_stderr

log = logging.getLogger("permit_dashboard")

APP_TITLE = "Permit Review Dashboard"
VERSION_RE = re.compile(r"^[0-9]+(?:\.[0-9]+){0,3}$")
SIZE_RE = re.compile(r"^([0-9]{3,4})x([0-9]{3,4})$")

MANIFEST_NAME = "RELEASE_FILES.txt"          # which files make up a release
CHECKS_NAME = "RELEASE_CHECKS.txt"           # each file's size and SHA-256 (release_problem)
LATEST_NAME = "latest.txt"                   # in the update folder: version to run
CURRENT_NAME = "current.txt"                 # in the install root: version in use
SETTINGS_NAME = "settings.ini"               # per-machine, survives updates
DEFAULT_SETTINGS_NAME = "launcher_settings.ini"   # shipped with each release
SETTINGS_END = "; end of settings"           # a DEFAULT_SETTINGS_NAME without it was cut short
REQUIRED_FILES = ("serve_dashboard.py", "Permit_Review_Dashboard.html", "launch_app.py")

UPDATE_CHECK_SECONDS = 5       # longest to wait to READ latest.txt (a dead share can hang)
UPDATE_COPY_SECONDS = 90       # longest to wait for the copy itself
UNREAD_MESSAGE_SECONDS = 60    # longest a finished start stays for its settings message
KEEP_VERSIONS = 2              # installed versions kept (current + one to fall back on)
HANDOFF_SECONDS = 5            # a browser that exits sooner than this handed our window off
FIRST_PING_SECONDS = 60        # after a hand-off, how long to wait for the page to appear
HANDOFF_IDLE_SECONDS = 600     # ...and how long without a heartbeat means it was closed
HEARTBEAT_POLL_SECONDS = 2.0   # how often the fallback looks at the heartbeat

# How a start that relaunch() makes came about. Something can remove or lock
# files as they arrive (an antivirus program), so neither may repeat for ever.
JUST_INSTALLED = "--just-installed"     # it does not install again
FELL_BACK = "--fell-back"               # nor go to yet another version: it says so

_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def show_message(text, error=True):
    """Tell the user something. There is no console, so use a dialog."""
    (log.error if error else log.info)(text.replace("\n", " "))
    if sys.platform == "win32":
        try:
            ctypes.windll.user32.MessageBoxW(0, text, APP_TITLE, 0x10 if error else 0x40)
            return
        except Exception:                                    # pylint: disable=broad-except
            pass
    sys.stderr.write(text + "\n")


def version_key(text):
    return tuple(int(part) for part in text.split("."))


def read_version_from_file(path):
    """The VERSION = "x.y" a serve_dashboard.py file declares, or None."""
    try:
        with open(path, encoding="utf-8") as fh:
            m = re.search(r'^VERSION\s*=\s*"([^"]+)"', fh.read(), re.M)
    except (OSError, UnicodeDecodeError):
        return None
    return m.group(1) if m and VERSION_RE.match(m.group(1)) else None


def call_with_timeout(fn, seconds, default=None):
    """Run fn() but give up after `seconds`; an exception it raises is re-raised here.

    A network folder that is offline can make a plain file read hang for a
    minute or more; the app must not freeze at start-up because of that. The
    worker is a daemon thread, so abandoning it never blocks exit.
    """
    box = {}

    def work():
        try:
            box["value"] = fn()
        except Exception as exc:                             # pylint: disable=broad-except
            box["error"] = exc

    worker = threading.Thread(target=work, daemon=True)
    worker.start()
    worker.join(seconds)
    if worker.is_alive():
        return default
    if "error" in box:
        raise box["error"]
    return box.get("value", default)


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------

def read_settings(root, version_dir):
    """update_source, window_size, active_workflow_source, historic_source,
    land_use_source, support_email, last_check_folder, arrival_model_source, arrival_routes and
    arrival_times.
    Per-machine settings.ini beats the default shipped in the release;
    PERMIT_DASH_UPDATE_SOURCE beats both for the update folder (and
    PERMIT_DASH_*_SOURCE for the data sources, see apply_data_sources).
    A file that cannot be read as settings is left out, and only that file;
    "unreadable" is this computer's own file when it is that one, else ""."""
    section, unreadable, own = {}, "", os.path.join(root, SETTINGS_NAME)
    for path in (os.path.join(version_dir, DEFAULT_SETTINGS_NAME), own):
        parser = configparser.ConfigParser(interpolation=None)   # a "%" in a path is just a "%"
        try:
            with open(path, encoding="utf-8-sig") as fh:         # Notepad may add a BOM
                parser.read_file(fh)
        except FileNotFoundError:
            continue
        except (configparser.Error, UnicodeDecodeError, OSError) as exc:
            log.warning("%s cannot be read as settings (%s); it was left out",
                        os.path.basename(path), type(exc).__name__)
            unreadable = path if path == own else unreadable
            continue
        if parser.has_section("launcher"):
            section.update(parser["launcher"])
    source = os.environ.get("PERMIT_DASH_UPDATE_SOURCE") or section.get("update_source", "")
    size = str(section.get("window_size", "1366x900")).strip()
    m = SIZE_RE.match(size)
    return {
        "unreadable": unreadable,
        "update_source": source.strip().strip('"'),
        "window_size": (int(m.group(1)), int(m.group(2))) if m else (1366, 900),
        # Checked by serve_dashboard.set_data_source; blank = the default.
        "active_workflow_source": str(section.get("active_workflow_source", "")).strip().strip('"'),
        "historic_source": str(section.get("historic_source", "")).strip().strip('"'),
        "land_use_source": str(section.get("land_use_source", "")).strip().strip('"'),
        # 6.57: "Report a problem" drafts go here (sd.set_support_email).
        "support_email": str(section.get("support_email", "")).strip().strip('"'),
        # 7.94: where each person's last check is kept (sd.set_last_check_folder).
        "last_check_folder": str(section.get("last_check_folder", "")).strip().strip('"'),
        # 6.65: the Inspections model folder (sd.set_arrival_sources); blank
        # = the update folder's arrival_model subfolder.
        "arrival_model_source": str(section.get("arrival_model_source", "")).strip().strip('"'),
        # 6.70: where the Inspections section's routes come from ("live",
        # the shipped default, or "off").
        "arrival_routes": str(section.get("arrival_routes", "")).strip().strip('"'),
        # 6.70: "on" (the shipped default) lets a published model show
        # projected times; anything else is route order only.
        "arrival_times": str(section.get("arrival_times", "")).strip().strip('"'),
    }


# ---------------------------------------------------------------------------
# Installed versions
# ---------------------------------------------------------------------------

def read_manifest(folder):
    """File names listed in <folder>/RELEASE_FILES.txt. Plain names only: a
    manifest must never be able to write outside the version folder."""
    names = []
    with open(os.path.join(folder, MANIFEST_NAME), encoding="utf-8") as fh:
        for line in fh:
            name = line.strip()
            if not name or name.startswith("#"):
                continue
            if (name in (".", "..") or name != os.path.basename(name)
                    or any(ch in name for ch in '/\\:*?"<>|')):
                raise ValueError("unsafe file name in %s: %r" % (MANIFEST_NAME, name))
            names.append(name)
    return names


def _read_bytes(folder, name):
    with open(os.path.join(folder, name), "rb") as fh:
        return fh.read()


def read_checks(folder):
    """{file name: (kind, size, SHA-256)} from <folder>/RELEASE_CHECKS.txt, or
    None for a release made before there was one. tools/make_release.py writes it.

    kind is "file" (the program), "installer" (only beside the installer) or
    "settings" (launcher_settings.ini, which an administrator may edit). The
    last line is the number of lines above it and their SHA-256, so a damaged
    list is refused too. Raises ValueError when it is missing or cannot be trusted.
    """
    try:
        data = _read_bytes(folder, CHECKS_NAME)
    except FileNotFoundError:
        # A release whose own launcher knows the list has one: then it was lost.
        if CHECKS_NAME.encode("ascii") in _read_bytes(folder, "launch_app.py"):
            raise ValueError("%s is missing" % CHECKS_NAME) from None
        return None
    body, _, last = data.rstrip(b"\r\n").rpartition(b"\n")
    body += b"\n"
    if last.split() != [b"end", b"%d" % body.count(b"\n"), hashlib.sha256(body).hexdigest().encode("ascii")]:
        raise ValueError("%s is damaged" % CHECKS_NAME)
    checks = {}
    for line in body.decode("utf-8").splitlines():
        if line.startswith("#"):
            continue
        kind, size, value, name = line.split(" ", 3)
        checks[name] = (kind, int(size), value)
    return checks


def file_problem(check, name, data):
    """"" when `data` is the file `name` that was published, else what is wrong."""
    kind, size, value = check
    if kind == "settings":
        try:
            text = data.decode("utf-8-sig")
            configparser.ConfigParser(interpolation=None).read_string(text)
        except (configparser.Error, UnicodeDecodeError):
            return "%s cannot be read as settings" % name
        if SETTINGS_END in [line.strip() for line in text.splitlines()]:
            return ""
        return '%s has no last line "%s" (add it, or copy the file again)' % (name, SETTINGS_END)
    if len(data) != size:
        return "%s has %d bytes instead of %d" % (name, len(data), size)
    return "" if hashlib.sha256(data).hexdigest() == value else "%s is not the published file" % name


def release_problem(folder, names=None):
    """"" when every program file in `folder` is the one that was published (or
    the release is older than the list), else the first that is not. `names`
    are the files a release folder says it has; an installed one has no such
    list of names. Files that belong to neither are never looked at. Raises
    OSError when a file is there but cannot be read: that proves nothing."""
    try:
        checks = read_checks(folder)
        if checks is None:
            return ""
        if names is not None:
            unknown = [n for n in names if n != CHECKS_NAME and n not in checks]
            if unknown:
                return "%s is not in %s" % (unknown[0], CHECKS_NAME)
        for name, check in checks.items():
            if check[0] == "installer" or (names is None and name == MANIFEST_NAME):
                continue
            try:
                problem = file_problem(check, name, _read_bytes(folder, name))
            except FileNotFoundError:
                problem = "%s is missing" % name
            if problem:
                return problem
    except FileNotFoundError as exc:
        return "%s is missing" % os.path.basename(exc.filename)
    except ValueError as exc:
        return str(exc)
    return ""


def is_valid_version_dir(path, version):
    """A complete release folder that really is `version`: nothing empty and,
    where the release says what its files are, nothing cut short or changed."""
    try:
        if any(os.path.getsize(os.path.join(path, n)) == 0 for n in REQUIRED_FILES):
            return False
    except OSError:
        return False
    if read_version_from_file(os.path.join(path, "serve_dashboard.py")) != version:
        return False
    try:
        return not release_problem(path)
    except OSError:
        return True                         # not proven damaged


def installed_versions(root):
    """Valid installed versions, newest first."""
    base = os.path.join(root, "versions")
    found = []
    try:
        entries = os.listdir(base)
    except OSError:
        return []
    for name in entries:
        if VERSION_RE.match(name) and is_valid_version_dir(os.path.join(base, name), name):
            found.append(name)
    return sorted(found, key=version_key, reverse=True)


def named_version(root):
    """What current.txt says, "" when it cannot be read."""
    try:
        with open(os.path.join(root, CURRENT_NAME), encoding="utf-8") as fh:
            return fh.readline().strip()
    except OSError:
        return ""


def current_version(root):
    """The version current.txt names, else the newest installed, else None."""
    named = named_version(root)
    if VERSION_RE.match(named) and is_valid_version_dir(
            os.path.join(root, "versions", named), named):
        return named
    available = installed_versions(root)
    return available[0] if available else None


class FileLease:
    """OS-released lock: shared for active versions, exclusive for updates.

    Locks live outside version directories. A crash releases the lock; the
    small marker file may remain and is safe to reuse. Never infer liveness
    from Windows refusing to remove a directory after its files are deleted.
    """
    def __init__(self, root, name, exclusive=False):
        folder = os.path.join(root, "data", "locks")
        os.makedirs(folder, exist_ok=True)
        self.file = open(os.path.join(folder, name + ".lock"), "a+b")
        try:
            if os.fstat(self.file.fileno()).st_size == 0:
                self.file.write(b"1")
                self.file.flush()
            self.file.seek(0)
            if sys.platform == "win32":
                import msvcrt
                from ctypes import wintypes

                class Overlapped(ctypes.Structure):
                    _fields_ = [("internal", ctypes.c_size_t), ("internal_high", ctypes.c_size_t),
                                ("offset", wintypes.DWORD), ("offset_high", wintypes.DWORD),
                                ("event", wintypes.HANDLE)]

                self.overlapped = Overlapped()
                lock = ctypes.WinDLL("kernel32", use_last_error=True).LockFileEx
                lock.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD,
                                 wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(Overlapped)]
                lock.restype = wintypes.BOOL
                if not lock(msvcrt.get_osfhandle(self.file.fileno()), 1 | (2 if exclusive else 0),
                            0, 1, 0, ctypes.byref(self.overlapped)):
                    raise ctypes.WinError(ctypes.get_last_error())
            else:
                import fcntl
                fcntl.flock(self.file, (fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH) | fcntl.LOCK_NB)
        except BaseException:
            self.file.close()
            raise

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        self.file.close()


def set_current(root, version):
    """Point current.txt at `version`. Written to a temp file and swapped in
    so a crash can never leave it empty or half-written."""
    tmp = os.path.join(root, CURRENT_NAME + "." + uuid.uuid4().hex + ".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(version + "\n")
    os.replace(tmp, os.path.join(root, CURRENT_NAME))


def install_version(source_dir, root, version):
    with FileLease(root, "update", exclusive=True):
        return _install_version(source_dir, root, version)


def _install_version(source_dir, root, version):
    """Copy the release in source_dir into root/versions/<version>.

    Copies into a staging folder first and renames it into place only when
    every file is there and the release is what it claims to be, so nothing
    half-copied is ever left where the launcher would pick it up. Raises
    ValueError / OSError when the release is incomplete or unreadable. The
    copies are checked, not the originals: a file can still be arriving in the
    shared folder while it is read.
    """
    if not VERSION_RE.match(version):
        raise ValueError("not a version number: %r" % version)
    versions = os.path.join(root, "versions")
    os.makedirs(versions, exist_ok=True)
    final = os.path.join(versions, version)
    staging = os.path.join(versions, ".incoming-%s-%s" % (version, uuid.uuid4().hex))
    os.makedirs(staging)
    try:
        names = read_manifest(source_dir)
        shutil.copyfile(os.path.join(source_dir, MANIFEST_NAME), os.path.join(staging, MANIFEST_NAME))
        for name in names:
            shutil.copyfile(os.path.join(source_dir, name), os.path.join(staging, name))
        problem = release_problem(staging, names)
        if problem:
            raise ValueError("%s. The copy of the release is damaged or not finished: "
                             "copy the whole folder again" % problem)
        os.remove(os.path.join(staging, MANIFEST_NAME))
        try:
            sound = is_valid_version_dir(final, version) and not release_problem(final)
        except OSError:
            sound = False                   # it cannot be read, so it cannot be kept
        if sound:
            # Immutable healthy installs: reinstalling identical bytes is an
            # idempotent repair, different bytes require a new version.
            if all(n == DEFAULT_SETTINGS_NAME or _same_file(os.path.join(staging, n), os.path.join(final, n)) for n in names):
                shutil.rmtree(staging)
                return final
            raise ValueError("This release number already contains different files. Publish a new version number.")
        for required in REQUIRED_FILES:
            if required not in names:
                raise ValueError("release manifest does not list %s" % required)
        if not is_valid_version_dir(staging, version):
            raise ValueError("release folder is not a complete %s" % version)
        with FileLease(root, "version-" + version, exclusive=True):
            # A damaged copy moves away whole, or stays: never half removed.
            damaged = staging + "-damaged"
            if os.path.lexists(final):
                os.replace(final, damaged)
            try:
                os.replace(staging, final)
            except OSError:
                if os.path.lexists(damaged):
                    os.replace(damaged, final)
                raise
            shutil.rmtree(damaged, ignore_errors=True)
    except BaseException:
        shutil.rmtree(staging, ignore_errors=True)
        raise
    return final


def _same_file(a, b):
    try:
        with open(a, "rb") as left, open(b, "rb") as right:
            return left.read() == right.read()
    except OSError:
        return False


def prune_versions(root, keep=KEEP_VERSIONS):
    try:
        with FileLease(root, "update", exclusive=True):
            _prune_versions(root, keep)
    except OSError:
        return                          # another install/cleanup owns the lock


def _prune_versions(root, keep):
    """Delete old installed versions, keeping the current one and the newest
    others. A folder still in use by another running copy simply stays."""
    current = current_version(root)
    keep_names = {current} if current else set()
    for name in installed_versions(root):
        if len(keep_names) >= keep:
            break
        keep_names.add(name)
    base = os.path.join(root, "versions")
    try:
        entries = os.listdir(base)
    except OSError:
        return
    for name in entries:
        # Staging may belong to a timed-out worker that is still copying.
        # Only its owner removes it; abandoned staging is harmless.
        if VERSION_RE.match(name) and name not in keep_names:
            # Older launchers did not hold leases. Retain those directories
            # even after upgrading; an old window may still be serving them.
            if version_key(name) < (5, 33):
                continue
            try:
                with FileLease(root, "version-" + name, exclusive=True):
                    shutil.rmtree(os.path.join(base, name), ignore_errors=True)
            except OSError:
                pass                    # still running: retain every file


# ---------------------------------------------------------------------------
# Updating from the shared folder
# ---------------------------------------------------------------------------

def read_published(source):
    """The version named in <source>/latest.txt, or None."""
    try:
        with open(os.path.join(source, LATEST_NAME), encoding="utf-8") as fh:
            text = fh.readline().strip()
    except OSError:
        return None
    return text if VERSION_RE.match(text) else None


def check_for_update(root, settings, current, damaged=None):
    """Install the published release if it differs from `current`.

    "Differs", not "is newer": publishing an older version's name in
    latest.txt is how a bad release is rolled back, and every machine then
    follows. Returns the version now to run, or None to keep the current one.
    Never raises: a failed update must not stop the app from starting.
    `damaged` is a version to copy again even where nothing proves it damaged.
    """
    source = settings.get("update_source", "")
    if not source:
        return None
    try:
        published = call_with_timeout(lambda: read_published(source), UPDATE_CHECK_SECONDS)
        if not published or published == current:
            return None
        final = os.path.join(root, "versions", published)
        if published == damaged or not is_valid_version_dir(final, published):
            copied = call_with_timeout(
                lambda: install_version(os.path.join(source, published), root, published),
                UPDATE_COPY_SECONDS)
            if not copied:
                log.warning("Update to %s did not finish; running %s", published, current)
                return None
        set_current(root, published)
        prune_versions(root)
        log.info("Updated %s -> %s from %s", current, published, source)
        return published
    except Exception as exc:                                 # pylint: disable=broad-except
        # Whatever went wrong, the app still starts on what is installed.
        log.warning("Update check failed (%s: %s); running %s", type(exc).__name__, exc, current)
        return None


# ---------------------------------------------------------------------------
# The browser window
# ---------------------------------------------------------------------------

def browser_executable():
    """Path to Edge (preferred) or Chrome, or None. PERMIT_DASH_BROWSER can
    name another one (an unusual install, or a stand-in during tests)."""
    candidates = []
    override = os.environ.get("PERMIT_DASH_BROWSER")
    if override:
        candidates.append(override)
    bases = [os.environ.get(k) for k in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
    for base in bases:
        if base:
            candidates.append(os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"))
    for base in bases:
        if base:
            candidates.append(os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"))
    for name in ("msedge", "chrome"):
        found = shutil.which(name)
        if found:
            candidates.append(found)
    for path in candidates:
        if os.path.isfile(path):
            return path
    return None


def browser_command(url, profile_dir, size):
    """Command line for an app-mode window, or None when no browser is found.

    --app gives a window with no tabs or address bar. A private
    --user-data-dir keeps this window's settings (saved filters, theme) in
    one stable place and keeps it separate from the user's everyday browser,
    so closing it never touches their other windows.
    """
    exe = browser_executable()
    if not exe:
        return None
    return [exe, "--app=" + url, "--user-data-dir=" + profile_dir,
            "--no-first-run", "--no-default-browser-check",
            "--window-size=%d,%d" % size]


def open_app_window(url, root, settings):
    """Open the dashboard window. Returns the browser process, or None when
    the default browser was used instead (which cannot be watched)."""
    profile = os.path.join(root, "data", "browser-profile")
    # "?window=app" tells the page it is in this private-profile window, so
    # it sends Accela links to the default browser through the server, where
    # staff are signed in (6.35; see ACCELA_HOST in serve_dashboard.py).
    command = browser_command(url + "?window=app", profile, settings["window_size"])
    if command is None:
        log.warning("No Edge or Chrome found; opening the default browser")
        webbrowser.open(url)
        return None
    os.makedirs(profile, exist_ok=True)
    return subprocess.Popen(command, close_fds=True)


def dashboard_responding(port, tries=3, delay=0.4):
    """True if a Permit Review Dashboard server already answers on this port."""
    for attempt in range(tries):
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
            try:
                conn.request("GET", "/health")
                resp = conn.getresponse()
                if resp.status == 200 and resp.read(16) == b"ok":
                    return True
            finally:
                conn.close()
        except (OSError, http.client.HTTPException):
            pass
        if attempt + 1 < tries:
            time.sleep(delay)
    return False


def running_version(port):
    """The version the dashboard already running on this port reports at
    /version, or None (not running, not answering, or not a version)."""
    try:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            conn.request("GET", "/version")
            resp = conn.getresponse()
            text = resp.read(64).decode("ascii", "replace").strip()
            if resp.status == 200 and VERSION_RE.match(text):
                return text
        finally:
            conn.close()
    except (OSError, http.client.HTTPException):
        pass
    return None


# ---------------------------------------------------------------------------
# Waiting for the window to close
# ---------------------------------------------------------------------------

def watch_heartbeat(idle_seconds, first_ping_seconds, poll=None, baseline=0):
    """Wait until the page has gone quiet. Returns False if it never appeared.

    The fallback for when the browser process cannot be watched (Edge handed
    our window to a copy that was already running, or the default browser
    was used). The open page pings /ping every HEARTBEAT_SECONDS; the
    generous idle limit covers a minimised window whose timers the browser
    slows down.
    """
    poll = poll or HEARTBEAT_POLL_SECONDS
    started = time.monotonic()
    while True:
        time.sleep(poll)
        quiet = sd.seconds_since_ping()
        if sd.ping_count() - baseline == 0 and not sd.requests_in_flight():
            if time.monotonic() - started > first_ping_seconds:
                return False
        elif quiet > idle_seconds:
            return True


def wait_for_window(proc, idle_seconds=None, first_ping_seconds=None, baseline=0):
    """Block until the user has closed the dashboard. Returns False if the
    window never appeared (the caller then tells the user)."""
    # Read the limits when called, not when the module loads, so they can be changed.
    idle_seconds = HANDOFF_IDLE_SECONDS if idle_seconds is None else idle_seconds
    first_ping_seconds = FIRST_PING_SECONDS if first_ping_seconds is None else first_ping_seconds
    if proc is not None:
        started = time.monotonic()
        proc.wait()
        if time.monotonic() - started >= HANDOFF_SECONDS:
            return True                       # the window ran, and was closed
        log.info("Browser returned at once; watching the page heartbeat instead")
    return watch_heartbeat(idle_seconds, first_ping_seconds, baseline=baseline)


# ---------------------------------------------------------------------------
# Putting it together
# ---------------------------------------------------------------------------

def relaunch(root, reason=JUST_INSTALLED):
    """Start a fresh copy of the launcher (to load the version now current)."""
    script = os.path.join(root, "Permit_Dashboard.pyw")
    subprocess.Popen([sys.executable, script, "--no-update", reason], cwd=root,
                     creationflags=_NO_WINDOW, close_fds=True)


def run_app(root, settings):
    """Serve, open the window, wait, stop. Returns the process exit code."""
    url = "http://localhost:%d/" % sd.PORT
    try:
        server = sd.create_server()
    except OSError as exc:
        if dashboard_responding(sd.PORT):
            # Already running (a second shortcut click): just open another
            # window onto it. The copy that owns the server keeps it alive
            # until every window has closed.
            running = running_version(sd.PORT)
            if running and running != sd.VERSION:
                # Reopening the old copy sends fresh page heartbeats and
                # restarts its idle handoff timer. Repeated shortcut clicks
                # could therefore keep an older release alive indefinitely.
                # Preserve it, but do not open another old-version window.
                log.info("Version %s is installed but %s is still running", sd.VERSION, running)
                show_message("The dashboard is already open, running version %s.\n\n"
                             "Version %s has been installed. To switch to it, close "
                             "every Permit Review Dashboard window and wait up to "
                             "%d minutes without reopening the shortcut, then try again. "
                             "If the old version remains, ask support to check for a "
                             "console or service launcher keeping it open."
                             % (running, sd.VERSION, (HANDOFF_IDLE_SECONDS + 59) // 60 + 1), error=False)
            else:
                log.info("Dashboard already running; opening another window")
                open_app_window(url, root, settings)
            return 0
        show_message("The dashboard could not start because port %d is in use by "
                     "another program (%s).\n\nClose that program, or ask your "
                     "support contact to set a different port (PERMIT_DASH_PORT)."
                     % (sd.PORT, exc))
        return 1

    thread = threading.Thread(target=server.serve_forever, daemon=True,
                              name="dashboard-server")
    thread.start()
    sd.start_sql_workers()              # 6.56: PowerShells kept ready for the database queries
    sd.reset_ping_clock()
    baseline = sd.ping_count()          # heartbeats are counted from this run onward
    log.info("Permit Dashboard v%s serving on port %d", sd.VERSION, sd.PORT)
    code = 0
    try:
        proc = open_app_window(url, root, settings)
        if not wait_for_window(proc, baseline=baseline):
            show_message("The dashboard window did not open.\n\nIf this keeps "
                         "happening, ask your support contact to check the log in "
                         "%s." % os.path.join(root, "logs"))
            code = 1
    except KeyboardInterrupt:
        pass
    except OSError as exc:
        show_message("The dashboard window could not be opened: %s" % exc)
        code = 1
    finally:
        server.shutdown()
        server.server_close()
        sd.stop_sql_workers()
        log.info("Server stopped.")
    return code


def start_log():
    """Write the log to its file, once: a damaged version starts it early."""
    if sd is not None and not any(hasattr(h, "baseFilename") for h in log.handlers):
        sd.setup_logging(to_console=False)


def used_before(root, version):
    """The version that ran before `version`, from the log, or None."""
    log_dir = os.environ.get("PERMIT_DASH_LOG_DIR") or os.path.join(root, "logs")
    try:
        with open(os.path.join(log_dir, "permit_dashboard.log"), encoding="utf-8", errors="replace") as fh:
            started = re.findall(r"Launcher starting \(version folder ([0-9.]+)\)", fh.read())
    except OSError:
        return None
    return next((v for v in reversed(started) if v != version), None)


def set_aside_damaged(root, version_dir, reason=None):
    """When this version is damaged and a whole one is current instead, the
    reason to restart with (JUST_INSTALLED or FELL_BACK); else None.

    The updaters before RELEASE_CHECKS.txt copy a release without checking it,
    so the first program able to notice is the damaged one, when it starts. A
    whole copy in the update folder is installed at once. Without one the
    version used before runs, and this folder loses its page, which makes every
    updater and Permit_Dashboard.pyw treat it as not installed. `reason` is
    why this start was made, so one click installs once and falls back once.
    """
    version = os.path.basename(version_dir)
    try:
        problem = release_problem(version_dir)
    except OSError as exc:
        if sd is not None:
            return None                     # could not be read just now: no proof of damage
        problem = "a file cannot be read: %s" % os.path.basename(str(exc.filename or ""))
    if not problem:
        return None
    os.chdir(root)                          # Windows cannot replace the folder a program is in
    try:
        start_log()
    except Exception:                       # pylint: disable=broad-except
        pass                                # the server file itself is cut short
    log.warning("Version %s is damaged: %s", version, problem)
    if not reason and check_for_update(root, read_settings(root, version_dir),
                                       "the damaged " + version, damaged=version):
        return JUST_INSTALLED
    others = [v for v in installed_versions(root) if v != version] if reason != FELL_BACK else []
    if others:
        before = used_before(root, version)
        other = before if before in others else others[0]
        try:
            set_current(root, other)
        except OSError:
            pass                            # another start is switching it too
        if named_version(root) != version:
            try:
                with FileLease(root, "version-" + version, exclusive=True):
                    try:
                        damaged = release_problem(version_dir)       # or repaired meanwhile?
                    except OSError:
                        damaged = sd is None
                    if damaged:
                        os.remove(os.path.join(version_dir, "Permit_Review_Dashboard.html"))
            except OSError:
                pass                        # open in another window, or already gone
            log.warning("Running %s instead", other)
            return FELL_BACK
    if sd is not None:                      # else _main says that it cannot start
        show_message("The dashboard program on this computer is damaged (%s).\n\n"
                     "Run Install_Dashboard.bat again from the shared folder, or ask the "
                     "dashboard maintainer." % problem)
    os.chdir(version_dir)                   # it runs after all
    return None


def version_lease(root, version):
    """The shared lease of a running version. Another start holds it alone for
    a moment while it replaces that version's folder."""
    for _ in range(50):
        try:
            return FileLease(root, "version-" + version)
        except OSError:
            time.sleep(0.1)
    return FileLease(root, "version-" + version)


def tell_unreadable_settings(settings):
    """One message that this computer's settings.ini was left out. Shown beside
    the dashboard, which must not wait for somebody to answer it. Returns the
    thread, or None."""
    if not settings.get("unreadable"):
        return None
    updates = "" if settings["update_source"] else "this computer gets no updates and "
    text = ("The dashboard settings of this computer cannot be read:\n%s\n\n"
            "Until this is corrected, %sthe dashboard uses its standard settings.\n\n"
            "Run Install_Dashboard.bat from the shared folder. Or correct the file in "
            "Notepad and save it with the encoding UTF-8." % (settings["unreadable"], updates))
    teller = threading.Thread(target=show_message, args=(text,), daemon=True)
    teller.start()
    return teller


def main(root, version_dir, argv=None):
    made_by = next((r for r in (JUST_INSTALLED, FELL_BACK) if r in (argv or [])), None)
    restart = set_aside_damaged(root, version_dir, made_by)
    if restart:
        relaunch(root, restart)
        return 0
    with version_lease(root, os.path.basename(version_dir)):
        os.chdir(version_dir)               # another start may have replaced the folder this one was in
        return _main(root, version_dir, argv)


def _main(root, version_dir, argv=None):
    """Entry point called by Permit_Dashboard.pyw. Returns an exit code."""
    argv = list(argv or [])
    if sd is None:
        show_message(IMPORT_PROBLEM)
        return 1
    start_log()
    sd.email_drafts.cleanup()
    sd.RUNNING_AS = "desktop app"       # 6.94: the problem report says so
    log.info("Launcher starting (version folder %s)", os.path.basename(version_dir))
    settings = read_settings(root, version_dir)
    if "--no-update" not in argv:
        installed = os.path.basename(version_dir)
        updated = check_for_update(root, settings, installed)
        if updated and updated != installed:
            relaunch(root)
            return 0
    apply_data_sources(settings, root)
    teller = tell_unreadable_settings(settings)
    code = run_app(root, settings)
    if teller:
        teller.join(UNREAD_MESSAGE_SECONDS)     # a second click ends at once: leave time to read
    return code


def apply_data_sources(settings, root=None):
    """Hand the settings.ini source choices to the server. A typo must not
    stop the app: that report stays on its default and the log says so
    (there is no console to tell)."""
    for report, (_var, key, env) in sorted(sd.SOURCE_SETTINGS.items()):
        if os.environ.get(env, "").strip():
            continue                    # PERMIT_DASH_*_SOURCE (applied at import) wins, as for the update folder
        value = settings.get(key, "")
        if not sd.set_data_source(report, value):
            log.warning("%s = %r is not one of %s; it was ignored",
                        key, value, ", ".join(sd.DATA_SOURCES))
    log.info("Data sources: active workflow %s, Historic %s, Site Plan %s",
             sd.ACTIVE_WORKFLOW_SOURCE, sd.HISTORIC_SOURCE, sd.LAND_USE_SOURCE)
    if not os.environ.get("PERMIT_DASH_SUPPORT_EMAIL", "").strip() and \
            not sd.set_support_email(settings.get("support_email", "")):
        log.warning("support_email is not one email address; it was ignored")
    if not sd.set_last_check_folder(settings.get("last_check_folder", ""), settings.get("update_source", "")):
        log.warning("last_check_folder must be a full path outside the update folder; it was ignored")
    # The Inspections model pack and this person's last-good copy of it
    # (outside versions/, so an update never replaces it).
    sd.set_arrival_sources(settings.get("arrival_model_source", ""), settings.get("update_source", ""),
                           os.path.join(root, sd.ARRIVAL_MODEL_FOLDER) if root else None,
                           settings.get("arrival_routes", ""), settings.get("arrival_times", ""),
                           os.path.join(root, sd.ARRIVAL_HISTORY_FOLDER) if root else None)
