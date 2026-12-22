"""No test may reach a city server (TRIAL-69-S).

Seven tests faked the report server but not the database. On Windows each
started a real PowerShell that tried to connect to the city's SQL server; on a
city PC it would have run the live query with that person's sign-in.

`on()` makes any such attempt fail the test that made it, with what to fake.
One made outside a test (setUpClass, a thread still running at the end) fails
the next test, or the whole run after the last one.
It refuses, before anything starts or connects:

  - a program given a report address or a database connection, unless it is the
    script's own self-test, or started with a configured server's name or on an outside address;
  - a Python program started without this guard in its environment;
  - a query sent to a PowerShell that is kept running;
  - a network connection, or a name lookup, beyond this computer;
  - a browser or file opened on an address beyond this computer.

Every test file turns it on in its first import, so it holds for one file as
for all. Python programs a test starts are guarded too (child_guard/), unless
started with -I or -E. What it cannot see:
  - a program that is not Python and connects on its own, from an address
    written inside it or inside a longer script it is given;
  - what a thread does that the program does not wait for (daemon) when it ends.
"""

import ipaddress
import os
import re
import subprocess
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
    "child": "start it with dict(os.environ, ...), so that it is guarded too",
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
POPEN = subprocess.Popen                # the real one, before any test replaces it
_state = {"on": False, "test": "Something outside a test", "file": None, "told": 0}


class CityAccess(BaseException):
    """Not an Exception, so code that handles any error cannot carry on."""


def refuse(kind, what):
    message = "%s tried to %s. No test may reach a city server: %s." % (_state["test"], what, FAKES[kind])
    with open(_state["file"], "a", encoding="utf-8") as fh:
        fh.write(message + "\n")
    raise CityAccess(message)


def local(host):
    # getaddrinfo accepts None as a missing host. The string "none" is a DNS name.
    if host is None:
        return True
    host = (host.decode("ascii", "replace") if isinstance(host, bytes) else str(host)).lower()
    if host.startswith("[") and host.endswith("]") and ":" in host:
        host = host[1:-1]
    if host in ("", "localhost"):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback or host in ("0.0.0.0", "::")
    except ValueError:
        return False


def tunnel(data):
    """Whether an HTTP request asks a proxy for a server beyond this computer.
    The proxy itself can be on this computer, so the connection looks local."""
    asked = re.match(rb"(?:CONNECT |[A-Z]+ https?://)(\[[^\]]+\]|[^:/ ]+)", data)
    return bool(asked) and not local(asked.group(1))


def local_database(connection):
    """Whether a connection string names only this computer. One that names no
    server, or that is hard to read, does not."""
    servers = re.findall(r"(?:^|;)\s*(?:data source|server|addr|address|network address|failover partner)\s*=([^;]*)", connection, re.I)
    hosts = [re.split(r"[,\\]", s.strip().lower().removeprefix("tcp:"))[0] for s in servers]
    return bool(hosts) and all(h in (".", "(local)") or h and local(h) for h in hosts)


def check_settings(settings):
    """Refuse settings (an environment, or a kept PowerShell's request) that
    send a program to a report server or a database."""
    address = settings.get("SSRS_URL")
    if address and not local(urlsplit(address).hostname):
        refuse("report", "fetch a report from its server")
    for name, self_test in SELF_TEST.items():
        if settings.get(name) and settings.get(self_test) != "1" and not local_database(settings[name]):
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


def unguarded(args, env):
    """Whether this starts Python without the guard. A test of the guard itself
    says so with an empty NO_CITY_LEAKS."""
    first = (words(args) if isinstance(args, str) else [os.fsdecode(a) for a in args or ()])[:1]
    if not first or not re.match(r"pythonw?[\d.]*(\.exe)?$", re.split(r"[\\/]", first[0])[-1], re.I):
        return False
    return LEAKS not in env or bool(env[LEAKS]) and "child_guard" not in env.get("PYTHONPATH", "")


def check_program(args, env):
    env = {str(k).upper(): str(v) for k, v in dict(os.environ if env is None else env).items()}
    check_settings(env)
    text = args if isinstance(args, str) else " ".join(os.fsdecode(a) for a in args or ())
    if CITY.search(text):
        refuse("program", "start a program with a city server's name")
    if any(outside(a) for a in (words(args) if isinstance(args, str) else map(os.fsdecode, args or ()))):
        refuse("program", "start a program on an address beyond this computer")
    known = {"SSRS_URL", *SELF_TEST}                       # check_settings has judged these
    if any(CITY.search(v) for k, v in env.items() if k not in known and v != os.environ.get(k)):
        refuse("program", "give a program a city server's name in its environment")
    if unguarded(args, env):
        refuse("child", "start a Python program without this guard")


def watch_worker():
    """A kept PowerShell gets its queries later, over a pipe: watch the class
    that is starting one."""
    frame = sys._getframe(2)
    while frame:
        worker = type(frame.f_locals.get("self"))
        if frame.f_code.co_name == "__init__" and worker.__name__ == "SqlWorker" and not hasattr(worker.run, "watched"):
            run = worker.run

            def watched(self, settings, timeout):
                if isinstance(self.proc, POPEN):            # not a test's stand-in, which starts nothing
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
    elif event in ("socket.connect", "socket.sendto", "socket.sendmsg") and isinstance(args[1], tuple) and not local(args[1][0]):
        refuse("network", "connect beyond this computer")
    elif event in ("socket.getaddrinfo", "socket.gethostbyname", "socket.gethostbyaddr") and not local(args[0]):
        refuse("network", "look up a server beyond this computer")
    elif event == "socket.getnameinfo" and not local(args[0][0]):
        refuse("network", "look up a server beyond this computer")
    elif event == "urllib.Request" and not local(urlsplit(args[0]).hostname):
        refuse("network", "ask for an address beyond this computer")
    elif event == "http.client.send" and isinstance(args[1], (bytes, bytearray)) and tunnel(bytes(args[1])):
        refuse("network", "reach a server through a proxy")
    elif event in ("webbrowser.open", "os.startfile"):
        parts = urlsplit(str(args[0]))
        if parts.scheme in ("http", "https") and not local(parts.hostname):
            refuse("browser", "open an address beyond this computer")


def _new_leaks():
    """The attempts written down since this was last asked, each told once."""
    with open(_state["file"], encoding="utf-8") as fh:
        lines = fh.read().splitlines()
    new, _state["told"] = lines[_state["told"]:], len(lines)
    return new


def _at_exit():
    """What was tried after the last test belongs to no test: fail the run."""
    left = _new_leaks()
    os.remove(_state["file"])
    if left:
        print("\n".join(["FAILED: after the last test:"] + left), file=sys.stderr, flush=True)
        sys.stdout.flush()
        os._exit(1)                     # the only way to change the answer this late


def _watched_run(run):
    """TestCase.run, failing a test whose attempt was caught by other code, or
    happened in a thread or a program it started."""
    def watched(self, result=None):
        own = result is None
        result = self.defaultTestResult() if own else result
        outer, errors, failures = _state["test"], len(result.errors), len(result.failures)
        _state["test"] = self.id()
        try:
            return run(self, result)
        finally:
            _state["test"] = outer
            said = "".join(text for _test, text in result.errors[errors:] + result.failures[failures:])
            new = [line for line in _new_leaks() if line not in said]
            if new:
                try:
                    raise AssertionError("\n".join(new))
                except AssertionError:
                    result.addFailure(self, sys.exc_info())
    return watched


def on():
    if _state["on"]:
        return
    _state["on"] = True
    _state["file"] = os.environ.get(LEAKS)
    if not _state["file"]:
        handle, _state["file"] = tempfile.mkstemp(prefix="no_city_")
        os.close(handle)
        os.environ[LEAKS] = _state["file"]
        import atexit
        atexit.register(_at_exit)
        # Python programs this one starts load child_guard/sitecustomize.py.
        os.environ["PYTHONPATH"] = os.pathsep.join(
            [os.path.join(HERE, "child_guard")] + [p for p in [os.environ.get("PYTHONPATH")] if p])
        unittest.TestCase.run = _watched_run(unittest.TestCase.run)
    else:
        _state["test"] = "A program the test started"
    sys.addaudithook(hook)
