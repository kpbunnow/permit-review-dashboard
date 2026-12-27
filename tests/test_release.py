"""Verify the staff artifact stays self-contained as developer tooling grows."""

import no_city; no_city.on()  # no test may reach a city server
import pathlib
import subprocess
import sys
import unittest
import zipfile


ROOT = pathlib.Path(__file__).resolve().parents[1]


class ReleaseTests(unittest.TestCase):
    def test_staff_zip_has_only_runtime_files_and_windows_line_endings(self):
        result = subprocess.run(
            [sys.executable, str(ROOT / "tools" / "make_release.py")],
            cwd=ROOT, capture_output=True, text=True, check=True,
        )
        artifact_line = result.stdout.splitlines()[0].replace("\\", "/")
        self.assertTrue(artifact_line.startswith("Wrote dist/PermitDashboard_v"))
        artifact = ROOT / artifact_line.removeprefix("Wrote ")
        expected = {
            "Start_Dashboard.bat", "Start_Dashboard.ps1",
            "Run_Service.bat", "Run_Service.ps1", "serve_dashboard.py", "report_scripts.py", "report_powershell.py", "source_requests.py", "sql_workers.py", "report_cache.py", "arrival_calibration.py", "diagnostics.py", "source_fallback.py", "source_registry.py", "site_plan_approvals.py", "location_match.py", "email_drafts.py", "project_email_links.py", "arrival_engine.py", "arrival_model.py", "arrival_service.py", "arrival_actuals.py", "arrival_admin.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_progress.py", "arrival_accuracy.py", "arrival_review.py",
            "launch_app.py", "Permit_Review_Dashboard.html", "INSTALL_SERVICE.md",
            "Permit_Dashboard_User_Manual.html",
            "launcher_settings.ini", "Install_Dashboard.bat", "Uninstall_Dashboard.bat", "Check_Update_Folder.bat",
            "install_dashboard.py",
            "Permit_Dashboard.pyw", "PermitDashboard.ico", "RELEASE_FILES.txt", "RELEASE_CHECKS.txt",
        }
        with zipfile.ZipFile(artifact) as archive:
            self.assertEqual(set(archive.namelist()),
                             {"PermitDashboard/" + name for name in expected})
            self.assertIsNone(archive.testzip())
            for name in expected:
                data = archive.read("PermitDashboard/" + name)
                self.assertTrue(data, name)
                if name.endswith((".bat", ".ps1", ".ini")):
                    self.assertIn(b"\r\n", data)
                    self.assertEqual(data.count(b"\n"), data.count(b"\r\n"), name)
            # The manifest lists exactly the files an update copies, all present in the zip.
            listed = [line.strip() for line in
                      archive.read("PermitDashboard/RELEASE_FILES.txt").decode().splitlines()
                      if line.strip() and not line.startswith("#")]
            self.assertEqual(set(listed), {"Start_Dashboard.bat", "Start_Dashboard.ps1",
                "Run_Service.bat", "Run_Service.ps1", "serve_dashboard.py", "report_scripts.py", "report_powershell.py", "source_requests.py", "sql_workers.py", "report_cache.py", "arrival_calibration.py", "diagnostics.py", "source_fallback.py", "source_registry.py", "site_plan_approvals.py", "location_match.py", "email_drafts.py", "project_email_links.py", "arrival_engine.py", "arrival_model.py", "arrival_service.py", "arrival_actuals.py", "arrival_admin.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_progress.py", "arrival_accuracy.py", "arrival_review.py", "launch_app.py",
                "Permit_Review_Dashboard.html", "INSTALL_SERVICE.md", "launcher_settings.ini",
                "Permit_Dashboard_User_Manual.html", "RELEASE_CHECKS.txt"})
            # 6.87: the user manual is built into the release (not stored in
            # the repository), self-contained, and names the release version.
            manual = archive.read("PermitDashboard/Permit_Dashboard_User_Manual.html").decode("utf-8")
            self.assertTrue(manual.startswith("<!doctype html>"))
            self.assertNotIn('src="images/', manual)
            self.assertIn(artifact.name.removeprefix("PermitDashboard_v").removesuffix(".zip"), manual)
            for name in listed:
                self.assertIn("PermitDashboard/" + name, archive.namelist())


if __name__ == "__main__":
    unittest.main()
