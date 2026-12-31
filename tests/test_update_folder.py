"""The update-folder check (Check_Update_Folder.bat) and the update-package tool.

Both exist because a release copied into the update folder without its
RELEASE_FILES.txt (the 5.19 update) left every computer on the old version
with no visible sign. These build real folders with tools/publish_release.py
and check what an administrator is told.
"""

import no_city; no_city.on()  # no test may reach a city server
import io
import os
import shutil
import sys
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import install_dashboard as inst  # noqa: E402
import make_update_package  # noqa: E402
import publish_release  # noqa: E402
import serve_dashboard as sd  # noqa: E402


class CheckUpdateFolderTests(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.share = os.path.join(self.tmp, "Plan Review Dashboard")
        os.makedirs(self.share)

    def publish(self, test_version=None, live=True):
        version, target = publish_release.publish(self.share, test_version=test_version,
                                                  make_live=live)
        return version, target

    def text(self, lines):
        return "\n".join(lines)

    def test_a_complete_live_release_is_ok(self):
        version, _ = self.publish()
        ok, lines = inst.check_update_folder(self.share)
        self.assertTrue(ok)
        self.assertIn("OK: latest.txt names %s" % version, self.text(lines))

    def test_the_5_19_mistake_is_named_plainly(self):
        # latest.txt switched to a release whose manifest was not copied.
        version, target = self.publish()
        os.remove(os.path.join(target, "RELEASE_FILES.txt"))
        ok, lines = inst.check_update_folder(self.share)
        self.assertFalse(ok)
        self.assertIn("RELEASE_FILES.txt is missing", self.text(lines))
        self.assertIn("Computers keep their current version", self.text(lines))

    def test_missing_version_folder_missing_files_and_wrong_version(self):
        version, target = self.publish()
        os.remove(os.path.join(target, "launch_app.py"))
        ok, lines = inst.check_update_folder(self.share)
        self.assertFalse(ok)
        self.assertIn("files are missing from it: launch_app.py", self.text(lines))

        shutil.rmtree(target)
        ok, lines = inst.check_update_folder(self.share)
        self.assertFalse(ok)
        self.assertIn("the folder %s is missing" % version, self.text(lines))

    def test_a_renamed_folder_is_caught(self):
        version, target = self.publish()
        os.rename(target, os.path.join(self.share, "9.9"))
        with open(os.path.join(self.share, "latest.txt"), "w", encoding="utf-8") as fh:
            fh.write("9.9\n")
        ok, lines = inst.check_update_folder(self.share)
        self.assertFalse(ok)
        self.assertIn("it holds version %s, not 9.9" % version, self.text(lines))

    def test_latest_txt_missing_or_not_a_version(self):
        self.publish(live=False)
        ok, lines = inst.check_update_folder(self.share)
        self.assertFalse(ok)
        self.assertIn("there is no latest.txt", self.text(lines))
        with open(os.path.join(self.share, "latest.txt"), "w", encoding="utf-8") as fh:
            fh.write("version five\n")
        ok, lines = inst.check_update_folder(self.share)
        self.assertFalse(ok)
        self.assertIn("does not hold a version number", self.text(lines))

    def test_a_release_not_yet_switched_on_is_checked_before_the_switch(self):
        version, _ = self.publish()
        newer = version + ".1"
        _, pending = self.publish(test_version=newer, live=False)
        ok, lines = inst.check_update_folder(self.share)
        self.assertTrue(ok)                                   # the live one is fine
        self.assertIn("Ready: %s" % newer, self.text(lines))
        os.remove(os.path.join(pending, "RELEASE_FILES.txt"))
        ok, lines = inst.check_update_folder(self.share)
        self.assertTrue(ok)                                   # still nothing broken for staff
        self.assertIn("Not ready: %s" % newer, self.text(lines))
        self.assertIn("Do not point latest.txt at it yet", self.text(lines))

    def test_an_unreachable_folder(self):
        ok, lines = inst.check_update_folder(os.path.join(self.tmp, "nope"))
        self.assertFalse(ok)
        self.assertIn("cannot be opened", self.text(lines))

    def test_the_command_line_reports_and_sets_the_exit_code(self):
        self.publish()
        out = io.StringIO()
        with redirect_stdout(out), mock.patch.object(inst.launch_app, "show_message"):
            self.assertEqual(inst.main(["--check-folder", self.share, "--quiet"]), 0)
        self.assertIn("OK: latest.txt names", out.getvalue())
        os.remove(os.path.join(self.share, "latest.txt"))
        with redirect_stdout(io.StringIO()), mock.patch.object(inst.launch_app, "show_message"):
            self.assertEqual(inst.main(["--check-folder", self.share, "--quiet"]), 1)

    def test_by_default_it_checks_the_folder_the_installer_belongs_to(self):
        with mock.patch.object(inst, "template_update_source", return_value="F:\\Somewhere"):
            self.assertEqual(inst.default_check_folder(), "F:\\Somewhere")
        with mock.patch.object(inst, "template_update_source", return_value=""):
            self.assertEqual(inst.default_check_folder(), os.path.dirname(inst.HERE))


class UpdatePackageTests(unittest.TestCase):

    def setUp(self):
        self.out = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.out, ignore_errors=True)

    def test_the_package_layout_and_that_it_switches_nothing(self):
        path, version = make_update_package.build(make_update_package.TARGETS["production"],
                                                  "production", out_dir=self.out)
        self.assertEqual(version, sd.VERSION)
        self.assertEqual(os.path.basename(path), "PermitDashboard_PRODUCTION_UPDATE_%s.zip" % version)
        top = "PermitDashboard_PRODUCTION_UPDATE_%s/" % version
        with zipfile.ZipFile(path) as zf:
            names = zf.namelist()
            self.assertFalse([n for n in names if n.endswith("latest.txt")])      # never a switch
            self.assertIn(top + version + "/RELEASE_FILES.txt", names)
            self.assertIn(top + "Install/Check_Update_Folder.bat", names)
            self.assertIn(top + "Install/Install_Dashboard.bat", names)
            ini = zf.read(top + "Install/launcher_settings.ini")
            self.assertIn(b"update_source = F:\\Common\\Kyle\\Plan Review Dashboard\r\n", ini)
            readme = zf.read(top + "README_START_HERE.txt").decode("utf-8")
        self.assertIn("Check_Update_Folder.bat", readme)
        self.assertIn("## %s" % version, readme)                  # what is new
        self.assertEqual(readme.count("\n"), readme.count("\r\n"))   # Notepad-friendly

    def test_last_check_folder_goes_into_the_package_and_is_never_the_update_folder(self):
        share, good = "\\\\fileserver\\apps\\PermitDashboard", "\\\\fileserver\\apps\\PermitDashboardLastCheck"
        with open(os.path.join(ROOT, "launcher_settings.ini"), encoding="utf-8", newline="") as fh:
            ini = fh.read().replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8")
        self.assertIn(b"\r\nlast_check_folder =\r\n", ini)                 # the repository stays blank
        self.assertIn(("\r\nlast_check_folder = %s\r\n" % good).encode(), publish_release.with_last_check_folder(ini, good, share))
        publish_release.with_last_check_folder(ini, "S:\\LastCheck", share)
        for bad in (share, share.upper() + "\\", share + "\\last", "\\\\fileserver\\apps", "apps\\last", "/apps/last", good + "\nupdate_source = x", '"' + good + '"', ""):
            with self.assertRaises(SystemExit, msg=bad):
                publish_release.with_last_check_folder(ini, bad, share)

    def test_support_email_goes_into_the_package_only(self):
        # The repository is public, so the office's problem-report address is
        # written into a package at build time, never committed.
        path, version = make_update_package.build(make_update_package.TARGETS["production"],
                                                  "production", out_dir=self.out,
                                                  support_email="support-desk@example.com")
        top = "PermitDashboard_PRODUCTION_UPDATE_%s/" % version
        with zipfile.ZipFile(path) as zf:
            for ini in (zf.read(top + version + "/launcher_settings.ini"),
                        zf.read(top + "Install/launcher_settings.ini")):
                self.assertIn(b"\r\nsupport_email = support-desk@example.com\r\n", ini)
        with open(os.path.join(ROOT, "launcher_settings.ini"), "rb") as fh:
            self.assertIn(b"\nsupport_email =\n", fh.read())          # the repository stays blank
        for bad in ("not-an-address", "a@b.com\nBcc: x@y.com", "a@b.com, c@d.com"):
            with self.assertRaises(SystemExit):
                make_update_package.build(make_update_package.TARGETS["production"], "production",
                                          out_dir=self.out, support_email=bad)

    def test_test_target_and_since(self):
        path, version = make_update_package.build(make_update_package.TARGETS["test"], "test",
                                                  since="5.20", out_dir=self.out)
        with zipfile.ZipFile(path) as zf:
            top = "PermitDashboard_TEST_UPDATE_%s/" % version
            ini = zf.read(top + "Install/launcher_settings.ini")
            readme = zf.read(top + "README_START_HERE.txt").decode("utf-8")
        self.assertIn(b"Plan Review Dashboard - Test\r\n", ini)
        self.assertIn("## 5.21", readme)
        self.assertIn("## %s" % version, readme)
        self.assertNotIn("## 5.20\r\n", readme)

    def test_a_copied_package_passes_the_folder_check(self):
        # The end-to-end promise: unzip into an empty update folder, switch
        # latest.txt, and the check says it is ready.
        path, version = make_update_package.build("X:\\Updates", "pilot", out_dir=self.out)
        share = os.path.join(self.out, "share")
        with zipfile.ZipFile(path) as zf:
            zf.extractall(self.out)
        shutil.move(os.path.join(self.out, "PermitDashboard_PILOT_UPDATE_%s" % version), share)
        ok, lines = inst.check_update_folder(share)
        self.assertFalse(ok)                                       # not switched on yet
        self.assertIn("Ready: %s" % version, "\n".join(lines))
        with open(os.path.join(share, "latest.txt"), "w", encoding="utf-8") as fh:
            fh.write(version + "\n")
        ok, lines = inst.check_update_folder(share)
        self.assertTrue(ok, lines)

    def test_bad_paths_are_refused(self):
        for bad in ('"F:\\x"', "", "F:\\a\nb"):
            with self.assertRaises(SystemExit):
                make_update_package.build(bad, "x", out_dir=self.out)


if __name__ == "__main__":
    unittest.main()
