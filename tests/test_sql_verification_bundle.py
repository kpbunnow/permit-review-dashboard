"""The handoff kit must work standalone, offline, without the staff installer."""

import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import make_release  # noqa: E402
import make_sql_verification_bundle as kit  # noqa: E402


class VerificationKitTests(unittest.TestCase):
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
                self.assertIn("docs/NEXT_SESSION.md", archive.namelist())
                self.assertIn("docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md", archive.namelist())
                self.assertIn("python tools/sql_dev.py check issued", archive.read("START_HERE.md").decode("utf-8"))
                self.assertNotIn("Install_Dashboard.bat", archive.namelist())
                self.assertIn("docs/SQL_VERIFICATION_SESSION.md", archive.namelist())
                archive.extractall(os.path.join(temp, "kit"))
            result = subprocess.run(
                [sys.executable, "tools/sql_discovery.py", "search", "SYNTHETIC", "--fixture",
                 "tests/fixtures/sql_metadata.json"],
                cwd=os.path.join(temp, "kit"), capture_output=True, timeout=20, check=False)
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


if __name__ == "__main__":
    unittest.main()
