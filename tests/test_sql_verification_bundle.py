"""The handoff kit must work standalone, offline, without the staff installer."""

import no_city; no_city.on()  # no test may reach a city server
import ast
import hashlib
import json
import os
import posixpath
import re
import shutil
import signal
import socket
import time
import urllib.request
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import make_release  # noqa: E402
import make_sql_verification_bundle as kit  # noqa: E402
import sql_dev  # noqa: E402


class VerificationKitTests(unittest.TestCase):
    def test_every_local_import_ships_with_each_runtime_distribution(self):
        # Refactoring must not leave a transitive runtime module out of a
        # ZIP or of prepare's pinned candidate. Discover imports rather than
        # repeating a manually maintained list of expected module names.
        for label, files in (("staff", make_release.VERSION_FILES + make_release.STAGING_FILES),
                             ("kit", kit.FILES), ("candidate", sql_dev.FILES)):
            available = set(files)
            for name in files:
                if not name.endswith((".py", ".pyw")):
                    continue
                with open(os.path.join(ROOT, name), encoding="utf-8") as fh:
                    tree = ast.parse(fh.read())
                for node in ast.walk(tree):
                    modules = ([a.name for a in node.names] if isinstance(node, ast.Import)
                               else [node.module] if isinstance(node, ast.ImportFrom) and node.level == 0 else [])
                    for module in modules:
                        if not module:
                            continue
                        local = module.replace(".", "/") + ".py"
                        if os.path.isfile(os.path.join(ROOT, local)):
                            self.assertIn(local, available, "%s: %s imports missing %s" % (label, name, local))

    def test_extracted_kit_checks_synthetic_metadata_and_keeps_developer_tools_separate(self):
        with tempfile.TemporaryDirectory() as temp:
            target = os.path.join(temp, "verification.zip")
            kit.build(target)
            with zipfile.ZipFile(target) as archive:
                self.assertIsNone(archive.testzip())
                manifest = json.loads(archive.read("CONTENTS.json"))
                self.assertEqual(manifest["version"], make_release.read_version())
                for name, expected in manifest["files"].items():
                    self.assertEqual(hashlib.sha256(archive.read(name)).hexdigest(), expected)
                self.assertIn("Permit_Review_Dashboard.html", archive.namelist())
                self.assertIn("tools/sql_dev.py", archive.namelist())
                self.assertIn("tools/city_baseline.py", archive.namelist())
                launcher = archive.read("City_SQL_Baseline.bat")
                self.assertNotIn(b"\n", launcher.replace(b"\r\n", b""))
                self.assertLess(launcher.index(b"choice /c YN"), launcher.index(b"--live"))
                self.assertIn("docs/NEXT_SESSION.md", archive.namelist())
                guide = archive.read("docs/NEXT_SESSION.md").decode("utf-8")
                for link in re.findall(r"\]\(([^\s)]+)\)", guide):
                    if re.match(r"^[a-z][a-z0-9+.-]*:", link) or link.startswith("#"):
                        continue
                    local = link.split("#", 1)[0]
                    if local:
                        self.assertIn(posixpath.normpath(posixpath.join("docs", local)), archive.namelist(),
                                      "The standalone next-session guide has a missing local target: " + link)
                self.assertIn("docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md", archive.namelist())
                self.assertIn("python tools/sql_dev.py check issued", archive.read("START_HERE.md").decode("utf-8"))
                self.assertNotIn("Install_Dashboard.bat", archive.namelist())
                self.assertIn("docs/archive/SQL_VERIFICATION_SESSION.md", archive.namelist())
                archive.extractall(os.path.join(temp, "kit"))
            result = subprocess.run(
                [sys.executable, "tools/sql_discovery.py", "search", "SYNTHETIC", "--fixture",
                 "tests/fixtures/sql_metadata.json"],
                cwd=os.path.join(temp, "kit"), capture_output=True, timeout=20, check=False)
            offline = subprocess.run([sys.executable, "tools/city_baseline.py", "--issued-only"],
                                     cwd=os.path.join(temp, "kit"), capture_output=True, timeout=25, check=True)
            self.assertIn(b"SQL executed: no. Queries checked: 3", offline.stdout)
            preflight = subprocess.run(
                [sys.executable, "tools/sql_dev.py", "check", "issued"],
                cwd=os.path.join(temp, "kit"), capture_output=True, timeout=20, check=False)
            self.assertEqual(preflight.returncode, 0, preflight.stderr.decode("utf-8"))
            self.assertFalse(json.loads(preflight.stdout)["sql_executed"])
            self.assertEqual(result.returncode, 0, result.stderr.decode("utf-8"))
            rows = json.loads(result.stdout)
            self.assertTrue(rows)
            self.assertTrue(all("SYNTHETIC" in row["TableName"] for row in rows))
        self.assertNotIn("tools/sql_discovery.py", make_release.VERSION_FILES + make_release.STAGING_FILES)
        self.assertNotIn("tools/sql_dev.py", make_release.VERSION_FILES + make_release.STAGING_FILES)
        self.assertNotIn("tools/make_sql_verification_bundle.py", make_release.VERSION_FILES + make_release.STAGING_FILES)

    def test_extracted_preview_really_serves_the_requested_loopback_port(self):
        with tempfile.TemporaryDirectory() as temp:
            target=os.path.join(temp,'kit.zip');kit.build(target)
            folder=os.path.join(temp,'kit')
            with zipfile.ZipFile(target) as archive:archive.extractall(folder)
            reserved={8000,8001,8080,8081,8082,8083,8085,8765,9222,31460,50002}
            while True:
                with socket.socket() as probe:
                    probe.bind(('127.0.0.1',0));port=probe.getsockname()[1]
                if port not in reserved:break
            options={'creationflags':subprocess.CREATE_NEW_PROCESS_GROUP} if os.name=='nt' else {'start_new_session':True}
            proc=subprocess.Popen([sys.executable,'tools/sql_dev.py','serve','--live','--port',str(port)],
                                  cwd=folder,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**options)
            try:
                deadline=time.monotonic()+15;ready=False
                while time.monotonic()<deadline and proc.poll() is None:
                    try:
                        with urllib.request.urlopen('http://127.0.0.1:%d/health'%port,timeout=.3) as response:
                            ready=response.read()==b'ok'
                        if ready:break
                    except OSError:time.sleep(.1)
                self.assertTrue(ready,'extracted developer preview did not start on its requested port')
                with urllib.request.urlopen('http://127.0.0.1:%d/version'%port,timeout=2) as response:
                    self.assertEqual(response.read().decode(),make_release.read_version())
                with urllib.request.urlopen('http://127.0.0.1:%d/'%port,timeout=2) as response:
                    with open(os.path.join(folder,'Permit_Review_Dashboard.html'),'rb') as page:
                        self.assertEqual(response.read(),page.read())
                # Never execute the HTML script or request any SQL/SSRS data endpoint.
            finally:
                if os.name=='nt':
                    if proc.poll() is None:
                        subprocess.run(['taskkill','/PID',str(proc.pid),'/T','/F'],capture_output=True,timeout=10,check=False)
                else:
                    try:os.killpg(proc.pid,signal.SIGTERM)
                    except ProcessLookupError:pass
                proc.communicate(timeout=10)
                # Windows releases the ended preview's hold on its folder a
                # moment after the process is gone (WinError 32 on cleanup in
                # CI), so give it a few seconds before the folder is removed.
                for _ in range(50):
                    try:
                        shutil.rmtree(folder)
                        break
                    except FileNotFoundError:
                        break
                    except PermissionError:
                        time.sleep(.1)



if __name__ == "__main__":
    unittest.main()
