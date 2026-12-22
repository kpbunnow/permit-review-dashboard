"""Tests for the Windows launchers: Start_Dashboard.bat/.ps1, Run_Service.bat/.ps1.

The .bat files are thin wrappers; the logic is in the .ps1 files. Static
checks run everywhere. The checks that RUN PowerShell run wherever it exists:
Windows PowerShell 5.1 on Windows (what staff have) and `pwsh` on Linux CI.
Each skips itself cleanly when no PowerShell is installed.

Standard library only.
"""

import no_city; no_city.on()  # no test may reach a city server
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

START_PS1 = os.path.join(ROOT, "Start_Dashboard.ps1")
RUN_PS1 = os.path.join(ROOT, "Run_Service.ps1")
SCRIPTS = (START_PS1, RUN_PS1)


def _read(path, mode="rb"):
    with open(path, mode) as fh:
        return fh.read()


def _powershells():
    """Every PowerShell on this machine: [(label, executable)]."""
    found = []
    for label in ("powershell", "pwsh"):
        exe = shutil.which(label)
        if exe:
            found.append((label, exe))
    return found


def _ps_args(exe, *extra):
    return [exe, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"] + list(extra)


class StaticTests(unittest.TestCase):

    def test_scripts_are_ascii_crlf_without_bom(self):
        # Windows PowerShell 5.1 reads a BOM-less file as ANSI, so any
        # non-ASCII character (an en dash in a comment, say) can corrupt it.
        for path in SCRIPTS:
            data = _read(path)
            self.assertFalse(data.startswith(b"\xef\xbb\xbf"), path)
            data.decode("ascii")                       # raises on non-ASCII
            self.assertEqual(data.count(b"\n") - data.count(b"\r\n"), 0,
                             path + " has LF-only line endings")

    def test_scripts_avoid_syntax_newer_than_powershell_5_1(self):
        # Windows PowerShell 5.1 is what city machines have. These are
        # PowerShell 7+ only and are a parse error on 5.1.
        for path in SCRIPTS:
            text = _read(path, "r")
            code = re.sub(r"<#.*?#>", "", text, flags=re.S)
            code = re.sub(r"(?m)^\s*#.*$", "", code)
            for pattern, what in ((r"&&|\|\|", "pipeline chain operators"),
                                  (r"\?\?", "null-coalescing"),
                                  (r"\?\.", "null-conditional"),
                                  (r"\s\?\s.+\s:\s", "ternary operator"),
                                  (r"ForEach-Object\s+-Parallel", "-Parallel")):
                self.assertIsNone(re.search(pattern, code),
                                  "%s uses %s" % (os.path.basename(path), what))

    def test_wrappers_run_the_matching_script_for_one_process_only(self):
        for bat, ps1 in (("Start_Dashboard.bat", "Start_Dashboard.ps1"),
                         ("Run_Service.bat", "Run_Service.ps1")):
            text = _read(os.path.join(ROOT, bat), "r")
            self.assertIn("powershell.exe", text)
            self.assertIn("-ExecutionPolicy Bypass", text)   # this process only
            self.assertIn("-File", text)
            self.assertIn(ps1, text)
            self.assertIn("exit /b", text)                   # pass the code on

    def test_start_wrapper_keeps_the_window_open_on_failure(self):
        # Staff double-click it. If anything fails (including PowerShell
        # refusing to run the script) the window must stay open long
        # enough to read why.
        text = _read(os.path.join(ROOT, "Start_Dashboard.bat"), "r")
        self.assertRegex(text, r'(?s)if not "%EXITCODE%"=="0".*pause')

    def test_service_wrapper_never_pauses(self):
        # Task Scheduler runs it unattended; a pause would hang forever.
        text = _read(os.path.join(ROOT, "Run_Service.bat"), "r")
        self.assertNotRegex(text, r"(?im)^\s*pause\b")

    def test_service_script_passes_service_flag(self):
        self.assertIn("serve_dashboard.py --service", _read(RUN_PS1, "r"))


class PowerShellRunTests(unittest.TestCase):

    def setUp(self):
        if not _powershells():
            self.skipTest("no PowerShell installed")

    def _run(self, exe, args, cwd=ROOT, env=None):
        return subprocess.run(
            _ps_args(exe, *args), cwd=cwd, env=env, timeout=120,
            stdin=subprocess.DEVNULL, capture_output=True, text=True)

    def test_scripts_parse(self):
        command = (
            "$tokens = $null; $errors = $null;"
            "[void][System.Management.Automation.Language.Parser]::ParseFile("
            "$env:PS_FILE, [ref]$tokens, [ref]$errors);"
            "if ($errors -and $errors.Count) {"
            "  $errors | ForEach-Object { $_.Message }; exit 1 };"
            "exit 0")
        for label, exe in _powershells():
            for path in SCRIPTS:
                env = dict(os.environ, PS_FILE=path)
                result = self._run(exe, ["-Command", command], env=env)
                self.assertEqual(result.returncode, 0,
                                 "%s: %s: %s%s" % (label, os.path.basename(path),
                                                   result.stdout, result.stderr))

    def test_self_test_passes_in_the_repo(self):
        for label, exe in _powershells():
            result = self._run(exe, ["-File", START_PS1, "-SelfTest"])
            self.assertEqual(result.returncode, 0, label + result.stdout + result.stderr)
            self.assertIn("SELFTEST OK", result.stdout, label)
            self.assertIn("Python 3", result.stdout, label)

    def test_missing_dashboard_file_is_reported_with_exit_1(self):
        for label, exe in _powershells():
            with tempfile.TemporaryDirectory() as tmp:
                shutil.copy(START_PS1, tmp)
                with open(os.path.join(tmp, "serve_dashboard.py"), "w") as fh:
                    fh.write("# stub\n")
                result = self._run(
                    exe, ["-File", os.path.join(tmp, "Start_Dashboard.ps1"), "-SelfTest"],
                    cwd=tmp)
            self.assertEqual(result.returncode, 1, label + result.stdout + result.stderr)
            self.assertIn("Missing file: Permit_Review_Dashboard.html", result.stdout, label)

    def test_missing_python_is_reported_with_exit_1(self):
        if sys.platform == "win32":
            self.skipTest("emptying PATH is not reliable for powershell.exe on Windows")
        for label, exe in _powershells():
            with tempfile.TemporaryDirectory() as tmp:
                for name in ("Start_Dashboard.ps1",):
                    shutil.copy(os.path.join(ROOT, name), tmp)
                for name in ("serve_dashboard.py", "Permit_Review_Dashboard.html"):
                    with open(os.path.join(tmp, name), "w") as fh:
                        fh.write("stub\n")
                env = dict(os.environ, PATH=tmp)         # no python on PATH
                result = self._run(
                    exe, ["-File", os.path.join(tmp, "Start_Dashboard.ps1"), "-SelfTest"],
                    cwd=tmp, env=env)
            self.assertEqual(result.returncode, 1, label + result.stdout + result.stderr)
            self.assertIn("Python was not found", result.stdout, label)


@unittest.skipUnless(sys.platform == "win32", "cmd.exe wrappers run on Windows only")
class WindowsWrapperTests(unittest.TestCase):

    def test_double_click_path_runs_the_script(self):
        # Exactly what a double-click does, minus starting the server.
        result = subprocess.run(
            ["cmd.exe", "/c", os.path.join(ROOT, "Start_Dashboard.bat"), "-SelfTest"],
            cwd=ROOT, timeout=120, stdin=subprocess.DEVNULL,
            capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("SELFTEST OK", result.stdout)


if __name__ == "__main__":
    unittest.main()
