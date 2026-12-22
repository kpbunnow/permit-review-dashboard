"""No test may reach a city server (TRIAL-69-S).

Seven tests faked the report server but not the database. On Windows each
started a real PowerShell that tried to connect to the city's SQL server; on a
city PC it would have run the live query with that person's sign-in.

`on()` makes any such attempt fail the test that made it, with what to fake.
It refuses, before anything starts or connects:

  - a program given a report address or a database connection, unless it is the
    script's own self-test, or started with a configured server's name or on an outside address;
  - a query sent to a PowerShell that is kept running;
  - a network connection, or a name lookup, beyond this computer;
  - a browser or file opened on an address beyond this computer.

Every test file turns it on in its first import, so it holds for one file as
for all. Python programs a test starts are guarded too (child_guard/), unless
started with -I or -E. What it cannot see: a program that is not Python and
connects on its own, from an address written inside it.
"""

import ipaddress
import os
import re
import sys
import tempfile
import unittest
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
LEAKS = "NO_CITY_LEAKS"                 # the file attempts are written to, for child programs too
SELF_TEST = {"REPORT_SQL_CONNECTION": "REPORT_SQL_SELFTEST", "DB_PROBE_CONNECTION": "DB_PROBE_SELFTEST"}
FAKES = {
    "report": "fake serve_dashboard._run_powershell_fetch",
    "database": "fake serve_dashboard._run_sql_report (or the _run_powershell_..._sql function the test reaches)",
    "probe": "fake serve_dashboard._run_powershell_db_probes",
    "network": "use a server on 127.0.0.1, or fake the function that connects",
    "browser": "fake webbrowser.open",
    "program": "fake the function that starts it, or give it synthetic names",
}


def city_names():
    """The servers the dashboard is configured with, from its own source."""
    with open(os.path.join(os.path.dirname(HERE), "serve_dashboard.py"), encoding="utf-8") as fh:
        text = fh.read()
    names = set(re.findall(r'(?m)^\w+_(?:SQL_SERVER|HOST) = "([^"]+)"', text)) - {"127.0.0.1"}
    for block in re.findall(r"(?m)^(?:\w+_)?URL = \(?\s*(?:#[^\n]*\s*)*\"(https?://[^\"]+)\"", text):
        names.add(urlsplit(block).hostname)
    return sorted(names)


CITY = re.compile(r"(?<![\w.-])(?:%s)(?![\w-])" % "|".join(map(re.escape, city_names())), re.I)
_state = {"on": False, "test": "(outside a test)"}


class CityAccess(BaseException):
    """Not an Exception, so code that handles any error cannot carry on."""


def refuse(kind, what):
    message = "%s tried to %s. No test may reach a city server: %s." % (_state["test"], what, FAKES[kind])
    with open(os.environ[LEAKS], "a", encoding="utf-8") as fh:
        fh.write(message + "\n")
    raise CityAccess(message)


def local(host):
    host = str(host if not isinstance(host, bytes) else host.decode("ascii", "replace")).strip("[]").lower()
    if host in ("", "none", "localhost"):
        return True
    try:
        return ipaddress.ip_address(host.split("%")[0]).is_loopback or host in ("0.0.0.0", "::")
    except ValueError:
        return False


def tunnel(data):
    """Whether an HTTP request asks a proxy for a server beyond this computer.
    The proxy itself can be on this computer, so the connection looks local."""
    asked = re.match(rb"(?:CONNECT |[A-Z]+ https?://)(\[[^\]]+\]|[^:/ ]+)", data)
    return bool(asked) and not local(asked.group(1))


def check_settings(settings):
    """Refuse settings (an environment, or a kept PowerShell's request) that
    send a program to a report server or a database."""
    address = settings.get("SSRS_URL")
    if address and not local(urlsplit(address).hostname):
        refuse("report", "fetch a report from its server")
    for name, self_test in SELF_TEST.items():
        if settings.get(name) and settings.get(self_test) != "1":
            refuse("probe" if name.startswith("DB_PROBE") else "database", "connect to the database")


def words(line):
    """The arguments of a command line (Windows joins them before it starts a
    program)."""
    return [w.replace('"', "") for w in re.findall(r'(?:[^\s"]|"(?:\\.|[^"\\])*")+', line)]


def outside(argument):
    """Whether one argument is an outside web address, alone or as --name=address.
    An address inside a script's text is not one: the script only runs, and what
    it is told to reach is in its settings (check_settings)."""
    found = re.match(r"(?:--?[\w-]+=)?(https?://\S+)$", argument.strip("'"), re.I)
    return bool(found) and not local(urlsplit(found[1]).hostname)


def check_program(args, env):
    env = {str(k).upper(): str(v) for k, v in dict(os.environ if env is None else env).items()}
    check_settings(env)
    text = args if isinstance(args, str) else " ".join(os.fsdecode(a) for a in args or ())
    if CITY.search(text):
        refuse("program", "start a program with a city server's name")
    if any(outside(a) for a in (words(args) if isinstance(args, str) else map(os.fsdecode, args or ()))):
        refuse("program", "start a program on an address beyond this computer")


def watch_worker():
    """A kept PowerShell gets its queries later, over a pipe: watch the class
    that is starting one."""
    frame = sys._getframe(2)
    while frame:
        worker = type(frame.f_locals.get("self"))
        if frame.f_code.co_name == "__init__" and worker.__name__ == "SqlWorker" and not hasattr(worker.run, "watched"):
            run = worker.run

            def watched(self, settings, timeout):
                check_settings(settings)
                return run(self, settings, timeout)
            watched.watched = True
            worker.run = watched
        frame = frame.f_back


def hook(event, args):
    if event == "subprocess.Popen":
        check_program(args[1], args[3])
        watch_worker()
    elif event in ("os.exec", "os.posix_spawn"):
        check_program(args[1], args[2])
    elif event == "os.spawn":
        check_program(args[2], args[3])
    elif event == "os.system":
        check_program(os.fsdecode(args[0]), None)
    elif event == "socket.connect" and isinstance(args[1], tuple) and not local(args[1][0]):
        refuse("network", "connect beyond this computer")
    elif event == "socket.getaddrinfo" and not local(args[0]):
        refuse("network", "look up a server beyond this computer")
    elif event == "urllib.Request" and not local(urlsplit(args[0]).hostname):
        refuse("network", "ask for an address beyond this computer")
    elif event == "http.client.send" and isinstance(args[1], (bytes, bytearray)) and tunnel(bytes(args[1])):
        refuse("network", "reach a server through a proxy")
    elif event in ("webbrowser.open", "os.startfile"):
        parts = urlsplit(str(args[0]))
        if parts.scheme in ("http", "https") and not local(parts.hostname):
            refuse("browser", "open an address beyond this computer")


def _leaks():
    with open(os.environ[LEAKS], encoding="utf-8") as fh:
        return fh.read()


def _watched_run(run):
    """TestCase.run, failing a test whose attempt was caught by other code, or
    happened in a thread or a program it started."""
    def watched(self, result=None):
        own = result is None
        result = self.defaultTestResult() if own else result
        before, outer, bad = _leaks(), _state["test"], len(result.errors) + len(result.failures)
        _state["test"] = self.id()
        try:
            return run(self, result)
        finally:
            _state["test"] = outer
            new = _leaks()[len(before):]
            if new and len(result.errors) + len(result.failures) == bad:
                try:
                    raise AssertionError(new.strip())
                except AssertionError:
                    result.addFailure(self, sys.exc_info())
    return watched


def on():
    if _state["on"]:
        return
    _state["on"] = True
    if LEAKS not in os.environ:
        handle, os.environ[LEAKS] = tempfile.mkstemp(prefix="no_city_")
        os.close(handle)
        import atexit
        atexit.register(lambda path=os.environ[LEAKS]: os.path.exists(path) and os.remove(path))
        # Python programs this one starts load child_guard/sitecustomize.py.
        os.environ["PYTHONPATH"] = os.pathsep.join(
            [os.path.join(HERE, "child_guard")] + [p for p in [os.environ.get("PYTHONPATH")] if p])
        unittest.TestCase.run = _watched_run(unittest.TestCase.run)
    else:
        _state["test"] = "A program the test started"
    sys.addaudithook(hook)
