"""FND-05: tools/doctor.py tells required from optional, says what to run for
each failure, and never takes a check that broke for one that passed."""
import no_city; no_city.on()  # no test may reach a city server
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import doctor  # noqa: E402


def said(argv, listed):
    out = io.StringIO()
    with mock.patch.object(doctor, "checks", return_value=listed), contextlib.redirect_stdout(out):
        code = doctor.main(argv)
    return code, out.getvalue()


GOOD = ("Good", lambda: (doctor.PASS, "fine"), "nothing")
MISSING = ("Optional", lambda: (doctor.WARNING, "not installed"), "install it")
BAD = ("Bad", lambda: (doctor.FAIL, "old"), "python tools/fix.py")


class Doctor(unittest.TestCase):
    def test_exit_codes_and_what_to_run(self):
        self.assertEqual(said([], [GOOD, MISSING])[0], 0, "an optional tool is not a failure")
        code, text = said([], [GOOD, MISSING, BAD])
        self.assertEqual(code, 1)
        self.assertIn("run: python tools/fix.py", text)
        self.assertIn("1 passed, 1 warnings, 1 failed", text)
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as wrong:
            doctor.main(["--quick", "--full"])
        self.assertEqual(wrong.exception.code, 2)

    def test_json_is_the_same_answer(self):
        code, text = said(["--json"], [GOOD, BAD])
        data = json.loads(text)
        self.assertEqual((code, data["ok"], data["mode"]), (1, False, "quick"))
        self.assertEqual([c["status"] for c in data["checks"]], ["PASS", "FAIL"])
        self.assertNotIn("fix", data["checks"][0])
        self.assertEqual(data["checks"][1]["fix"], "python tools/fix.py")

    def test_a_check_that_breaks_is_a_failure(self):
        result = doctor.examine([("Broken", lambda: 1 / 0, "look")])[0]
        self.assertEqual(result["status"], doctor.FAIL)
        self.assertIn("could not check", result["detail"])
        self.assertFalse(doctor.run(["no-such-program-at-all"])[0])
        self.assertFalse(doctor.run([sys.executable, "-c", "import sys; sys.exit(3)"])[0])

    def test_versions_of_the_tools(self):
        self.assertEqual(doctor.python_version(version=(3, 13))[0], doctor.FAIL)
        self.assertEqual(doctor.python_version(version=(3, 15))[0], doctor.PASS)
        self.assertEqual([doctor.node_version(said=v)[0] for v in ("v18.1.0", "v22.0.0", "")], ["FAIL", "PASS", "FAIL"])

    def test_three_different_versions_are_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "docs/swarm").mkdir(parents=True)
            (root / "serve_dashboard.py").write_text('VERSION = "1.02"\n', encoding="utf-8")
            (root / "CHANGELOG.md").write_text("## 1.02 x\n", encoding="utf-8")
            (root / "docs/swarm/BACKLOG.md").write_text("| Latest development version | 1.02, in review |\n", encoding="utf-8")
            self.assertEqual(doctor.versions(root)[0], doctor.PASS)
            (root / "docs/swarm/BACKLOG.md").write_text("| Latest development version | 1.01 |\n", encoding="utf-8")
            self.assertEqual(doctor.versions(root)[0], doctor.FAIL)
            self.assertEqual(doctor.packaging(root)[0], doctor.FAIL)

    def test_quick_runs_no_suite_and_every_check_names_a_command(self):
        quick, full = doctor.checks(), doctor.checks(True)
        names = [c[0] for c in quick]
        self.assertLessEqual(set(doctor.REPEATED), set(names))
        self.assertEqual([c[0] for c in full], [n for n in names if n not in doctor.REPEATED] + ["Lint", "Python tests", "JavaScript tests"])
        self.assertTrue(all(fix for _name, _check, fix in full))


if __name__ == "__main__":
    unittest.main()
