"""report_scripts.py: the fixed SQL / PowerShell text serve_dashboard.py runs."""

import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import report_scripts  # noqa: E402
import serve_dashboard as sd  # noqa: E402


class ReportScriptsTests(unittest.TestCase):
    def test_the_server_runs_exactly_this_text(self):
        self.assertIs(sd.LAND_USE_SQL, report_scripts.LAND_USE_SQL)
        self.assertIs(sd._PS_FETCH_SCRIPT, report_scripts.PS_FETCH_SCRIPT)
        self.assertIs(sd._PS_SQL_SCRIPT, report_scripts.PS_SQL_SCRIPT)
        self.assertIs(sd.report_server_reason, report_scripts.report_server_reason)
        self.assertIs(sd.DB_PROBES, report_scripts.DB_PROBES)
        self.assertIs(sd._PS_DB_PROBE_SCRIPT, report_scripts.PS_DB_PROBE_SCRIPT)

    def test_it_is_fixed_text_that_never_reads_a_file(self):
        # AGENTS.md: the query must never come from a shared (editable) file.
        with open(os.path.join(ROOT, "report_scripts.py"), encoding="utf-8") as fh:
            code = re.sub(r'r?"""[\s\S]*?"""', '""', fh.read())
        imports = set(re.findall(r"^\s*(?:import|from)\s+([\w.]+)", code, re.M))
        self.assertEqual(imports, {"re"})
        self.assertNotRegex(code, r"\bopen\(|\bexec\(|\beval\(|__import__")

    def test_powershell_stays_ascii(self):
        for script in (report_scripts.PS_FETCH_SCRIPT, report_scripts.PS_SQL_SCRIPT,
                       report_scripts.PS_DB_PROBE_SCRIPT):
            self.assertTrue(all(ord(c) < 128 for c in script))


class MissingModuleTests(unittest.TestCase):
    def test_a_damaged_copy_explains_itself_instead_of_crashing(self):
        # pythonw has no console: a missing sibling module must become the
        # dialog text, not an unhandled ImportError.
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("launch_app.py", "serve_dashboard.py"):
                shutil.copyfile(os.path.join(ROOT, name), os.path.join(tmp, name))
            probe = ("import sys; sys.path.insert(0, %r); import launch_app; "
                     "print(launch_app.sd is None); print(launch_app.IMPORT_PROBLEM)" % tmp)
            out = subprocess.run([sys.executable, "-I", "-c", probe], cwd=tmp,
                                 capture_output=True, text=True, timeout=60)
            self.assertEqual(out.returncode, 0, out.stderr)
            lines = out.stdout.splitlines()
            self.assertEqual(lines[0], "True")
            self.assertIn("Run Install_Dashboard.bat again", lines[1])


if __name__ == "__main__":
    unittest.main()
