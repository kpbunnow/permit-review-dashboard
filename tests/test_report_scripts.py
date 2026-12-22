"""report_scripts.py: the fixed SQL / PowerShell text serve_dashboard.py runs."""

import no_city; no_city.on()  # no test may reach a city server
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
        # The PowerShell moved to report_powershell.py in 6.54; both files are
        # fixed text, and the only import between them is that one.
        for name, allowed in (("report_scripts.py", {"re", "report_powershell"}),
                              ("report_powershell.py", set())):
            with open(os.path.join(ROOT, name), encoding="utf-8") as fh:
                code = re.sub(r'r?"""[\s\S]*?"""', '""', fh.read())
            imports = set(re.findall(r"^\s*(?:import|from)\s+([\w.]+)", code, re.M))
            self.assertEqual(imports, allowed, name)
            self.assertNotRegex(code, r"\bopen\(|\bexec\(|\beval\(|__import__", name)

    def test_the_building_permit_lists_share_one_scope(self):
        # 6.59: the active, non-void Madison Building/Zoning predicate is one
        # fragment; each candidate list (and so each query) still carries it.
        scope = report_scripts.BUILDING_PERMIT_SCOPE_SQL
        for name in ("TASKS_CANDIDATE_FROM_SQL", "ISSUED_CANDIDATE_FROM_SQL",
                     "ISSUED_CANDIDATE_PER_PERMIT_SQL"):
            self.assertEqual(getattr(report_scripts, name).count(scope), 1, name)
        for name in ("TASKS_SQL", "ISSUED_SQL"):
            self.assertIn(scope.replace("'", "''"), getattr(report_scripts, name), name)

    def test_powershell_stays_ascii(self):
        for script in (report_scripts.PS_FETCH_SCRIPT, report_scripts.PS_SQL_SCRIPT,
                       report_scripts.PS_DB_PROBE_SCRIPT):
            self.assertTrue(all(ord(c) < 128 for c in script))


class RowWriterTests(unittest.TestCase):
    """6.44: rows are written by compiled C# where the computer allows it,
    with the PowerShell loop as the fallback; both keep the budget rules."""

    def test_compiled_writer_with_a_fallback(self):
        script = report_scripts.PS_SQL_SCRIPT
        self.assertIn("Add-Type -TypeDefinition $DashboardXmlSource", script)
        self.assertIn('if ($env:REPORT_XML_WRITER -ne "script")', script)
        self.assertIn("} catch { $fast = $false }", script)
        self.assertIn("[DashboardXmlRows]::Write($reader, $w, $ms, $ns, $prefix, $omitNull, $maxRows, $maxBytes, $maxChars)", script)
        source = script[script.index("$DashboardXmlSource = @'"):script.index("\n'@\n")]
        # The same refusals and value rules as the loop.
        self.assertEqual(source.count('throw new InvalidOperationException("DASHBOARD_PAYLOAD_LIMIT")'), 3)
        self.assertIn('ToString("yyyy-MM-ddTHH:mm:ss", inv)', source)
        self.assertIn('Bad.Replace(Convert.ToString(o, inv), " ")', source)
        self.assertIn("if (omitNull) continue;", source)
        # C# 5 (the .NET Framework compiler): no newer syntax.
        self.assertNotIn("$\"", source)
        self.assertNotIn("=>", source)
        self.assertNotRegex(source, r"\bis \w+ \w+\)")
        # The final byte check still runs after the last row.
        self.assertIn('if ($maxBytes -gt 0 -and $ms.Length -gt $maxBytes) { throw "DASHBOARD_PAYLOAD_LIMIT" }', script)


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
