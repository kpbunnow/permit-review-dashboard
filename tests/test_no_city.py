"""The guard that keeps every test away from the city servers (no_city.py):
each path it closes has a planted leak here that must fail, by name."""
import no_city; no_city.on()  # no test may reach a city server
import glob
import os
import re
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LINE = "import no_city; no_city.on()  # no test may reach a city server"

# Run as a program of its own, so its failures are read here, not counted.
# Every address is a reserved one that cannot exist (.invalid, 192.0.2.1), so
# a leak the guard missed would still reach nobody.
PLANTED = '''
import sys
sys.path[:0] = [%r, %r]
import no_city; no_city.on()
import http.client, os, socket, subprocess, threading, unittest, urllib.request, webbrowser
import serve_dashboard as sd, sql_workers
sd.SSRS_URL = "https://reports.invalid/x"
sd.LAND_USE_SQL_SERVER = "sql.invalid"
os.environ.update(HTTP_PROXY="http://127.0.0.1:9", HTTPS_PROXY="http://127.0.0.1:9")
webbrowser.register("planted", None, webbrowser.GenericBrowser("no-such-browser"), preferred=True)

NAME = no_city.city_names()[0]      # only a word on the command line of a harmless program

class Leaks(unittest.TestCase):
    def test_report(self): sd._run_powershell_fetch()
    def test_database(self): sd._run_powershell_sql()
    def test_probe(self): sd._run_powershell_db_probes()
    def test_kept_powershell(self):
        try: sql_workers.SqlWorker("exit").stop()
        except OSError: pass                        # no PowerShell here
        sql_workers.SqlWorker.run(object.__new__(sql_workers.SqlWorker), {"REPORT_SQL_CONNECTION": "x"}, 1)
    def test_network(self): urllib.request.urlopen(sd.SSRS_URL, timeout=1)
    def test_proxy(self):
        with socket.create_server(("127.0.0.1", 0)) as s:
            c = http.client.HTTPSConnection("127.0.0.1", s.getsockname()[1], timeout=1)
            c.set_tunnel("reports.invalid", 443); c.request("GET", "/")
    def test_address(self): socket.create_connection(("192.0.2.1", 80), timeout=1)
    def test_browser(self): webbrowser.open("https://records.invalid/")
    def test_program(self): subprocess.run([sys.executable, "-c", "pass", NAME])
    def test_browser_program(self): subprocess.run(["no-such-browser", "--app=https://records.invalid/x"])
    def test_shell(self): os.system("echo " + NAME)
    def test_swallowed(self):
        try: sd._run_powershell_fetch()
        except BaseException: pass
    def test_thread(self):
        t = threading.Thread(target=lambda: sd._run_powershell_sql()); t.start(); t.join()
    def test_child(self):
        subprocess.run([sys.executable, "-c", "import socket; socket.getaddrinfo('reports.invalid', 80)"], stderr=subprocess.DEVNULL)

class Allowed(unittest.TestCase):
    def test_self_tests_of_the_scripts(self):
        for start in (lambda: sd._run_powershell_sql(selftest=True), lambda: sd._run_powershell_db_probes(selftest=True)):
            try: start()
            except sd.SSRSError: pass               # no PowerShell here
    def test_this_computer(self):
        with socket.create_server(("127.0.0.1", 0)) as s:
            socket.create_connection(("localhost", s.getsockname()[1])).close()
    def test_a_program(self): subprocess.run([sys.executable, "-c", "pass"], check=True)

threading.excepthook = lambda *_a: None
unittest.main(argv=["planted", "-v"])
''' % (HERE, ROOT)

FAKE = {"report": "report", "database": "database", "probe": "probe", "kept_powershell": "database", "network": "network", "proxy": "network",
        "address": "network", "browser": "browser", "program": "program", "browser_program": "program",
         "shell": "program", "swallowed": "report",
        "thread": "database", "child": "network"}


def fresh():
    """This environment without the guard this test itself runs under."""
    return {k: v for k, v in os.environ.items() if k not in (no_city.LEAKS, "PYTHONPATH")}


class NoCityTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.planted = subprocess.run([sys.executable, "-c", PLANTED], env=fresh(), cwd=ROOT, capture_output=True,
                                     text=True, encoding="utf-8", timeout=120).stderr

    def test_every_planted_leak_fails_its_test_and_says_what_to_fake(self):
        for name, kind in FAKE.items():
            with self.subTest(name):
                self.assertRegex(self.planted, r"(?m)^test_%s \(.*\.\.\. (ERROR|FAIL)$" % name)
                who = "A program the test started" if name == "child" else r"__main__\.Leaks\.test_" + name
                self.assertRegex(self.planted, r"%s tried to [^.]+\. No test may reach a city server: %s\."
                                 % (who, re.escape(no_city.FAKES[kind])))
        self.assertEqual(set(re.findall(r"(?m)^test_(\w+) \(__main__\.Leaks", self.planted)), set(FAKE))

    def test_local_work_and_the_scripts_own_self_tests_still_run(self):
        self.assertEqual(len(re.findall(r"(?m)^test_\w+ \(__main__\.Allowed.*\.\.\. ok$", self.planted)), 3, self.planted)

    def test_an_outside_address_is_seen_among_the_arguments_and_not_in_a_script(self):
        browser = r"C:\Program Files\Edge\msedge.exe"
        for args, refused in (([browser, "https://records.invalid/a?b=1"], True), ([browser, "--app=HTTPS://records.invalid/"], True),
                              ([browser, "--profile=C:\\a b\\", "http://192.0.2.1/"], True),
                              ([browser, "--app=http://127.0.0.1:8765/"], False), ([browser, "http://localhost:8765/"], False),
                              ([browser, "http://[::1]:8765/"], False),
                              (["powershell.exe", "-Command", '$ns = "https://names.invalid/x"\n# see https://names.invalid/y z'], False)):
            for form in (args, no_city.words(subprocess.list2cmdline(args))):       # as given, and as Windows joins it
                self.assertEqual(any(map(no_city.outside, form)), refused, form)

    def test_the_configured_servers_are_known(self):
        import serve_dashboard as sd
        from urllib.parse import urlsplit
        for host in (urlsplit(sd.SSRS_URL).hostname, urlsplit(sd.HISTORIC_URL).hostname, urlsplit(sd.LAND_USE_URL).hostname,
                     sd.LAND_USE_SQL_SERVER, sd.ACCELA_HOST):
            self.assertTrue(no_city.CITY.search("start " + host), host)

    def test_every_test_file_turns_the_guard_on_before_its_other_imports(self):
        for path in sorted(glob.glob(os.path.join(HERE, "test_*.py"))):
            with open(path, encoding="utf-8") as fh:
                imports = [line for line in fh.read().splitlines() if re.match(r"(import|from) (?!__future__)", line)]
            self.assertEqual(imports[0], LINE, "%s: make this its first import: %s" % (os.path.basename(path), LINE))

    def test_one_file_alone_is_guarded_however_it_is_started(self):
        ask = "import sys, %s; print(sys.modules['no_city']._state['on'])"
        for code, folder in ((ask % "tests.test_docs_links", ROOT), (ask % "test_docs_links", HERE)):
            done = subprocess.run([sys.executable, "-c", code], env=fresh(), cwd=folder, capture_output=True, text=True, timeout=60)
            self.assertEqual(done.stdout.strip(), "True", done.stderr)


if __name__ == "__main__":
    unittest.main()
