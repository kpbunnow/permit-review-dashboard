"""Tests for the desktop app: launch_app.py, install_dashboard.py, the
Permit_Dashboard.pyw bootstrap, and publish_release.py.

The whole life cycle runs on any OS: updating from a shared folder, rolling
back, refusing a broken release, starting the server, opening the window
(a stand-in browser), waiting for it to close and stopping the server. What
only Windows can do - writing a real .lnk - has its own Windows-only test
that reads the shortcut back through the same Windows API.

Standard library only; no real browser, network share or SSRS is used.
"""

import no_city; no_city.on()  # no test may reach a city server
import importlib.util
import os
import re
import socket
import struct
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import install_dashboard as inst  # noqa: E402
import make_icon  # noqa: E402
import launch_app as la  # noqa: E402
import make_release  # noqa: E402
import publish_release  # noqa: E402
import stage_deployment  # noqa: E402
import serve_dashboard as sd  # noqa: E402


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def read_file(path, mode="r", **kw):
    with open(path, mode, **kw) as fh:
        return fh.read()


def write_file(path, data, mode="w", **kw):
    with open(path, mode, **kw) as fh:
        fh.write(data)


def write_release(folder, version):
    """A real release folder (every runtime file + manifest) claiming `version`."""
    _real, program, staging, manifest = make_release.collect_release()
    os.makedirs(folder, exist_ok=True)
    program["serve_dashboard.py"] = re.sub(rb'^VERSION\s*=\s*"[^"]+"', b'VERSION = "' + version.encode() + b'"',
                                           program["serve_dashboard.py"], count=1, flags=re.M)
    for name, data in {**program, **make_release.lists(program, staging, manifest)}.items():
        with open(os.path.join(folder, name), "wb") as fh:
            fh.write(data)
    return program, staging


def port_is_closed(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1):
            return False
    except OSError:
        return True


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.root = os.path.join(self.tmp, "root")
        self.share = os.path.join(self.tmp, "share")
        os.makedirs(self.root)
        os.makedirs(self.share)

    def tearDown(self):
        self._tmp.cleanup()

    def publish(self, version, latest=True):
        write_release(os.path.join(self.share, version), version)
        if latest:
            publish_release.set_latest(self.share, version)

    def install_local(self, version):
        src = os.path.join(self.tmp, "src-" + version)
        write_release(src, version)
        la.install_version(src, self.root, version)
        la.set_current(self.root, version)


# ---------------------------------------------------------------------------
# Manifest, versions, settings
# ---------------------------------------------------------------------------

class ManifestAndVersionTests(Base):

    def test_manifest_rejects_names_that_could_escape_the_version_folder(self):
        for bad in ("../evil.py", "..\\evil.py", "sub/file.py", "C:\\x.py", "a:b", "..", "x*y"):
            with open(os.path.join(self.tmp, la.MANIFEST_NAME), "w") as fh:
                fh.write("ok.py\n" + bad + "\n")
            with self.assertRaises(ValueError, msg=bad):
                la.read_manifest(self.tmp)

    def test_manifest_ignores_comments_and_blank_lines(self):
        with open(os.path.join(self.tmp, la.MANIFEST_NAME), "w") as fh:
            fh.write("# comment\n\n  a.py  \nb.html\n")
        self.assertEqual(la.read_manifest(self.tmp), ["a.py", "b.html"])

    def test_version_ordering_is_numeric_not_alphabetical(self):
        self.assertGreater(la.version_key("5.10"), la.version_key("5.9"))
        self.assertGreater(la.version_key("6.0"), la.version_key("5.99"))

    def test_current_version_falls_back_to_newest_valid_install(self):
        self.install_local("5.9")
        self.install_local("5.10")
        for garbage in ("", "nonsense", "../../etc", "7.7"):     # 7.7 is not installed
            with open(os.path.join(self.root, la.CURRENT_NAME), "w") as fh:
                fh.write(garbage)
            self.assertEqual(la.current_version(self.root), "5.10", repr(garbage))

    def test_a_folder_that_lies_about_its_version_is_not_valid(self):
        self.install_local("5.9")
        os.rename(os.path.join(self.root, "versions", "5.9"), os.path.join(self.root, "versions", "5.8"))
        self.assertFalse(la.is_valid_version_dir(os.path.join(self.root, "versions", "5.8"), "5.8"))
        self.assertEqual(la.installed_versions(self.root), [])


class SettingsTests(Base):

    def test_defaults_then_machine_settings_then_environment(self):
        version_dir = os.path.join(self.tmp, "v")
        os.makedirs(version_dir)
        with open(os.path.join(version_dir, la.DEFAULT_SETTINGS_NAME), "w") as fh:
            fh.write("[launcher]\nupdate_source = \\\\server\\default\nwindow_size = 1000x700\n")
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("PERMIT_DASH_UPDATE_SOURCE", None)
            s = la.read_settings(self.root, version_dir)
            self.assertEqual((s["update_source"], s["window_size"]), ("\\\\server\\default", (1000, 700)))
            with open(os.path.join(self.root, la.SETTINGS_NAME), "w") as fh:
                fh.write('[launcher]\nupdate_source = "D:\\100%\\share"\n')   # quoted, with a percent sign
            self.assertEqual(la.read_settings(self.root, version_dir)["update_source"], "D:\\100%\\share")
            os.environ["PERMIT_DASH_UPDATE_SOURCE"] = "X:\\override"
            self.assertEqual(la.read_settings(self.root, version_dir)["update_source"], "X:\\override")

    def test_bad_window_size_uses_the_default(self):
        version_dir = os.path.join(self.tmp, "v")
        os.makedirs(version_dir)
        with open(os.path.join(version_dir, la.DEFAULT_SETTINGS_NAME), "w") as fh:
            fh.write("[launcher]\nwindow_size = huge\n")
        self.assertEqual(la.read_settings(self.root, version_dir)["window_size"], (1366, 900))


# ---------------------------------------------------------------------------
# Updating from the shared folder
# ---------------------------------------------------------------------------

class UpdateTests(Base):

    def settings(self, source=None):
        return {"update_source": self.share if source is None else source, "window_size": (1366, 900)}

    def test_new_published_version_is_installed_and_made_current(self):
        self.install_local("5.1")
        self.publish("5.2")
        self.assertEqual(la.check_for_update(self.root, self.settings(), "5.1"), "5.2")
        self.assertEqual(la.current_version(self.root), "5.2")
        self.assertTrue(la.is_valid_version_dir(os.path.join(self.root, "versions", "5.2"), "5.2"))

    def test_same_version_changes_nothing(self):
        self.install_local("5.1")
        self.publish("5.1")
        self.assertIsNone(la.check_for_update(self.root, self.settings(), "5.1"))

    def test_rollback_follows_an_older_published_version(self):
        self.install_local("5.2")
        self.publish("5.1")                      # latest.txt names an OLDER version
        self.assertEqual(la.check_for_update(self.root, self.settings(), "5.2"), "5.1")
        self.assertEqual(la.current_version(self.root), "5.1")

    def test_updates_off_or_unreachable_folder_keeps_running_what_is_installed(self):
        self.install_local("5.1")
        self.assertIsNone(la.check_for_update(self.root, self.settings(""), "5.1"))
        self.assertIsNone(la.check_for_update(self.root, self.settings(os.path.join(self.tmp, "missing")), "5.1"))
        self.assertEqual(la.current_version(self.root), "5.1")

    def test_a_dead_share_cannot_freeze_start_up(self):
        self.install_local("5.1")
        started = time.monotonic()
        with mock.patch.object(la, "read_published", side_effect=lambda s: time.sleep(5)), \
                mock.patch.object(la, "UPDATE_CHECK_SECONDS", 0.3):
            self.assertIsNone(la.check_for_update(self.root, self.settings(), "5.1"))
        self.assertLess(time.monotonic() - started, 2)

    def test_incomplete_release_is_refused_and_leaves_nothing_behind(self):
        self.install_local("5.1")
        self.publish("5.2")
        os.remove(os.path.join(self.share, "5.2", "Permit_Review_Dashboard.html"))
        self.assertIsNone(la.check_for_update(self.root, self.settings(), "5.1"))
        self.assertEqual(la.current_version(self.root), "5.1")
        names = os.listdir(os.path.join(self.root, "versions"))
        self.assertEqual(names, ["5.1"], "no half-copied folder may remain: %s" % names)

    def test_release_that_claims_the_wrong_version_is_refused(self):
        self.install_local("5.1")
        write_release(os.path.join(self.share, "5.3"), "5.2")      # folder says 5.3, code says 5.2
        publish_release.set_latest(self.share, "5.3")
        self.assertIsNone(la.check_for_update(self.root, self.settings(), "5.1"))
        self.assertEqual(la.current_version(self.root), "5.1")

    def test_latest_txt_cannot_point_outside_the_share(self):
        self.install_local("5.1")
        with open(os.path.join(self.share, "latest.txt"), "w") as fh:
            fh.write("..\\..\\evil\n")
        self.assertIsNone(la.read_published(self.share))
        self.assertIsNone(la.check_for_update(self.root, self.settings(), "5.1"))

    def test_old_versions_are_pruned_but_current_and_one_fallback_stay(self):
        for v in ("5.33", "5.34", "5.35"):
            self.install_local(v)
        la.prune_versions(self.root)
        self.assertEqual(sorted(os.listdir(os.path.join(self.root, "versions"))), ["5.34", "5.35"])

    def test_staging_folders_are_not_deleted_under_an_active_worker(self):
        self.install_local("5.1")
        leftover = os.path.join(self.root, "versions", ".incoming-9.9-123")
        os.makedirs(leftover)
        la.prune_versions(self.root)
        self.assertTrue(os.path.exists(leftover))


PAGE = "Permit_Review_Dashboard.html"


def cut(path, keep=-500):
    write_file(path, read_file(path, "rb")[:keep], "wb")


def change_a_byte(path):
    data = bytearray(read_file(path, "rb"))
    data[len(data) // 2] ^= 1
    write_file(path, bytes(data), "wb")


class DamagedReleaseTests(Base):
    """TRIAL-104: a release says what its files are (RELEASE_CHECKS.txt), and an
    updater or installer keeps what is installed when a copy is not that."""

    def setUp(self):
        super().setUp()
        self.install_local("5.41")
        self.publish("5.42")
        self.new = os.path.join(self.share, "5.42")
        self.settings = {"update_source": self.share}

    def update(self, current="5.41"):
        with self.assertLogs("permit_dashboard") as logs:
            result = la.check_for_update(self.root, self.settings, current)
        self.log_text = "\n".join(logs.output)
        return result

    def refused(self, expected):
        self.assertIsNone(self.update())
        self.assertIn(expected, self.log_text)
        self.assertEqual(la.current_version(self.root), "5.41")
        self.assertEqual(read_file(os.path.join(self.root, la.CURRENT_NAME)), "5.41\n")
        self.assertEqual(os.listdir(os.path.join(self.root, "versions")), ["5.41"], "nothing left behind")

    def test_a_whole_release_is_installed_with_its_list(self):
        self.assertEqual(self.update(), "5.42")
        installed = os.path.join(self.root, "versions", "5.42")
        self.assertEqual(la.release_problem(installed), "")
        self.assertIn(PAGE, la.read_checks(installed))

    def test_a_file_cut_short_is_refused_whichever_it_is(self):
        # 500 bytes off the page is the defect itself: nothing else noticed it.
        for name in la.read_manifest(self.new) + [la.MANIFEST_NAME]:
            with self.subTest(name):
                path = os.path.join(self.new, name)
                whole = read_file(path, "rb")
                cut(path, -1 if len(whole) < 1000 else -500)
                self.refused(la.CHECKS_NAME if name == la.CHECKS_NAME else name)
                self.assertNotEqual(inst.version_folder_problem(self.share, "5.42"), "")
                write_file(path, whole, "wb")
        self.assertEqual(self.update(), "5.42")

    def test_one_changed_byte_is_refused(self):
        for name in (PAGE, "arrival_engine.py", "Permit_Dashboard_User_Manual.html", la.CHECKS_NAME):
            with self.subTest(name):
                path = os.path.join(self.new, name)
                whole = read_file(path, "rb")
                change_a_byte(path)
                self.refused(name)
                write_file(path, whole, "wb")

    def test_a_missing_file_or_list_is_refused(self):
        for name in ("arrival_engine.py", la.CHECKS_NAME, la.MANIFEST_NAME):
            with self.subTest(name):
                path = os.path.join(self.new, name)
                whole = read_file(path, "rb")
                os.remove(path)
                self.refused(name)
                write_file(path, whole, "wb")

    def test_a_lost_list_is_noticed_even_when_the_manifest_does_not_name_it(self):
        os.remove(os.path.join(self.new, la.CHECKS_NAME))
        manifest = os.path.join(self.new, la.MANIFEST_NAME)
        write_file(manifest, read_file(manifest, newline="").replace(la.CHECKS_NAME + "\r\n", ""), newline="")
        self.refused(la.CHECKS_NAME + " is missing")

    def test_an_extra_file_is_ignored_unless_the_release_claims_it(self):
        write_file(os.path.join(self.new, "Thumbs.db"), "synthetic")
        with self.subTest("claimed"):
            manifest = os.path.join(self.new, la.MANIFEST_NAME)
            whole = read_file(manifest, "rb")
            write_file(manifest, whole + b"Thumbs.db\r\n", "wb")
            self.refused("Thumbs.db is not in")
            write_file(manifest, whole, "wb")
        self.assertEqual(self.update(), "5.42")
        self.assertFalse(os.path.exists(os.path.join(self.root, "versions", "5.42", "Thumbs.db")))

    def test_a_release_still_being_copied_is_taken_at_the_next_start(self):
        path = os.path.join(self.new, PAGE)
        whole = read_file(path, "rb")
        cut(path, len(whole) // 2)
        self.refused(PAGE)
        write_file(path, whole, "wb")
        self.assertEqual(self.update(), "5.42")

    def test_the_copy_is_checked_not_the_original(self):
        # The page is whole in the shared folder but arrives cut short.
        real = la.shutil.copyfile

        def copy(source, target):
            real(source, target)
            if os.path.basename(target) == PAGE:
                cut(target)
        with mock.patch.object(la.shutil, "copyfile", side_effect=copy):
            self.refused(PAGE)

    def test_settings_an_administrator_edited_are_accepted_but_not_when_cut(self):
        path = os.path.join(self.new, la.DEFAULT_SETTINGS_NAME)
        whole = read_file(path, "rb")
        for bad in (whole.replace(b"; end of settings", b""), whole[:-5], whole[:len(whole) // 2], b"\xff" + whole):
            write_file(path, bad, "wb")
            self.refused(la.DEFAULT_SETTINGS_NAME)
        write_file(path, whole[:-5], "wb")
        self.assertIn('no last line "; end of settings" (add it', inst.version_folder_problem(self.share, "5.42"))
        for good in (whole.replace(b"arrival_routes = live", b"arrival_routes = off"),
                     b"\xef\xbb\xbf" + whole,                                    # saved by Notepad with a BOM
                     whole + b"\r\nanother = 1\r\n; a note\r\n",
                     whole.replace(b"\r\nhistoric_source = auto", b"\r\n;historic_source = auto").replace(b"window_size = 1366x900", b"")):
            write_file(path, good, "wb")
            self.assertEqual(inst.version_folder_problem(self.share, "5.42"), "")
        self.assertEqual(self.update(), "5.42")
        write_file(path, b"\xef\xbb\xbf" + whole, "wb")
        self.assertEqual(la.read_settings(self.root, self.new)["arrival_routes"], "live")

    def test_every_setting_has_a_default_when_its_line_is_removed(self):
        folder = os.path.join(self.tmp, "blank")
        os.makedirs(folder)
        write_file(os.path.join(folder, la.DEFAULT_SETTINGS_NAME), "[launcher]\n; end of settings\n")
        with mock.patch.dict(os.environ), mock.patch.object(la.sd, "set_arrival_sources") as arrivals:
            os.environ.pop("PERMIT_DASH_UPDATE_SOURCE", None)
            settings = la.read_settings(folder, folder)
            before = [la.sd.ACTIVE_WORKFLOW_SOURCE, la.sd.HISTORIC_SOURCE, la.sd.LAND_USE_SOURCE]
            la.apply_data_sources(settings, folder)
            self.assertEqual([la.sd.ACTIVE_WORKFLOW_SOURCE, la.sd.HISTORIC_SOURCE, la.sd.LAND_USE_SOURCE], before)
        self.assertEqual(settings["window_size"], (1366, 900))
        self.assertEqual((settings["update_source"], settings["support_email"]), ("", ""))     # updates off, no recipient
        self.assertEqual(arrivals.call_args.args[3:5], ("", ""))                                # both off: see set_arrival_sources

    def without_list(self, folder):
        """The folder as releases were before the list (their launcher does not know it)."""
        os.remove(os.path.join(folder, la.CHECKS_NAME))
        for name in (la.MANIFEST_NAME, "launch_app.py"):
            path = os.path.join(folder, name)
            write_file(path, read_file(path, "rb").replace(la.CHECKS_NAME.encode(), b"x.txt" if name != la.MANIFEST_NAME else b"# "), "wb")

    def test_rollback_to_a_release_without_a_list(self):
        self.assertEqual(self.update(), "5.42")
        self.publish("5.40")
        self.without_list(os.path.join(self.share, "5.40"))
        self.assertEqual(inst.version_folder_problem(self.share, "5.40"), "")
        self.assertEqual(publish_release.rollback(self.share, "5.40"), "5.40")
        self.assertEqual(self.update("5.42"), "5.40")
        self.assertEqual(la.current_version(self.root), "5.40")

    def test_an_installed_version_that_became_damaged_is_copied_again(self):
        self.assertEqual(self.update(), "5.42")
        cut(os.path.join(self.root, "versions", "5.42", PAGE))
        self.assertEqual(la.current_version(self.root), "5.41")
        self.assertEqual(self.update(), "5.42")
        self.assertEqual(la.release_problem(os.path.join(self.root, "versions", "5.42")), "")

    # An updater from before the list, 7.52 or 7.53: it copies what the manifest
    # names and checks only that the three main files are there and not empty.
    def old_updater(self, current="5.41"):
        with mock.patch.object(la, "release_problem", return_value=""):
            return self.update(current)

    def start(self, version, *arguments):
        """(exit code, restarted, ran, told) for a start of an installed version."""
        here = os.getcwd()
        with mock.patch.dict(os.environ, {"PERMIT_DASH_UPDATE_SOURCE": self.share,
                                          "PERMIT_DASH_LOG_DIR": os.path.join(self.tmp, "logs")}), \
                mock.patch.object(la, "relaunch") as relaunch, mock.patch.object(la, "_main", return_value=7) as run, \
                mock.patch.object(la, "show_message") as shown, mock.patch.object(la, "start_log"):
            try:
                code = la.main(self.root, os.path.join(self.root, "versions", version), ["--no-update", *arguments])
                self.ran_in = os.getcwd()
            finally:
                os.chdir(here)
        self.restart_reason = relaunch.call_args.args[1] if relaunch.called else None
        return code, relaunch.called, run.called, shown.called

    RUNS, RESTARTS = (7, False, True, False), (0, True, False, False)

    def bootstrap_picks(self):
        boot = load_bootstrap()
        with mock.patch.object(boot, "ROOT", self.root):
            return os.path.basename(boot.pick_version_dir())

    def installed(self, version, name=PAGE):
        return os.path.join(self.root, "versions", version, name)

    def test_an_older_updater_takes_a_whole_release(self):
        self.assertEqual(self.old_updater(), "5.42")
        self.assertEqual(self.start("5.42"), self.RUNS)

    def test_a_damaged_release_an_older_updater_took_is_set_aside_and_copied_again(self):
        path = os.path.join(self.new, PAGE)
        whole = read_file(path, "rb")
        cut(path)
        self.assertEqual(self.old_updater(), "5.42")
        self.assertEqual(self.start("5.42"), self.RESTARTS)
        self.assertEqual(la.named_version(self.root), "5.41")
        self.assertEqual(self.bootstrap_picks(), "5.41")
        write_file(path, whole, "wb")
        self.assertEqual(self.old_updater(), "5.42", "the older updater copies it afresh")
        self.assertEqual(self.start("5.42"), self.RUNS)

    def test_a_whole_copy_in_the_update_folder_repairs_it_at_once(self):
        # Also the only installed version: nothing else could run.
        self.assertEqual(self.old_updater(), "5.42")
        la.shutil.rmtree(os.path.join(self.root, "versions", "5.41"))
        cut(self.installed("5.42"))
        self.assertEqual(self.start("5.42"), self.RESTARTS)
        self.assertEqual(self.bootstrap_picks(), "5.42")
        self.assertEqual(la.release_problem(os.path.dirname(self.installed("5.42"))), "")
        self.assertEqual(os.listdir(os.path.join(self.root, "versions")), ["5.42"])
        self.assertEqual(self.start("5.42"), self.RUNS)

    def test_a_repair_that_cannot_finish_leaves_the_version_where_it_was(self):
        self.assertEqual(self.old_updater(), "5.42")
        cut(self.installed("5.42"))
        real = la.os.replace

        def replace(source, target):
            if ".incoming-" in source and not source.endswith("-damaged") and target.endswith("5.42"):
                raise PermissionError(13, "synthetic")
            real(source, target)
        with mock.patch.object(la.os, "replace", side_effect=replace):
            self.assertIsNone(self.update())
        self.assertTrue(os.path.isfile(self.installed("5.42")))

    def test_a_file_that_cannot_be_read_proves_nothing(self):
        self.assertEqual(self.old_updater(), "5.42")
        for name in (PAGE, la.CHECKS_NAME, "arrival_engine.py"):
            real = la._read_bytes

            def read(folder, wanted, name=name, real=real):
                if wanted == name:
                    raise PermissionError(13, "synthetic")
                return real(folder, wanted)
            with mock.patch.object(la, "_read_bytes", side_effect=read):
                self.assertEqual(self.start("5.42"), self.RUNS, name)
                self.assertTrue(la.is_valid_version_dir(os.path.dirname(self.installed("5.42")), "5.42"))
                self.assertIn("cannot be read", inst.version_folder_problem(self.share, "5.42"))
                # But such a copy is never installed.
                with self.assertRaises(OSError):
                    la.install_version(self.new, os.path.join(self.tmp, "other"), "5.42")
        self.assertTrue(os.path.isfile(self.installed("5.42")))
        self.assertEqual(la.named_version(self.root), "5.42")

    def test_a_second_start_of_a_version_already_set_aside_restarts_too(self):
        cut(os.path.join(self.new, PAGE))
        self.assertEqual(self.old_updater(), "5.42")
        for _ in range(3):
            self.assertEqual(self.start("5.42"), self.RESTARTS)
        self.assertFalse(os.path.exists(self.installed("5.42")))
        self.assertEqual(self.bootstrap_picks(), "5.41")

    def test_an_open_window_keeps_its_page_and_the_start_still_switches(self):
        cut(os.path.join(self.new, PAGE))
        self.assertEqual(self.old_updater(), "5.42")
        with la.FileLease(self.root, "version-5.42"):
            self.assertEqual(self.start("5.42"), self.RESTARTS)
            self.assertTrue(os.path.isfile(self.installed("5.42")))
        self.assertEqual(self.bootstrap_picks(), "5.41")

    def test_a_version_another_start_just_repaired_keeps_its_page(self):
        self.assertEqual(self.old_updater(), "5.42")
        page = self.installed("5.42")
        whole = read_file(page, "rb")
        cut(page)

        def repaired_elsewhere(*_args, **_kw):
            write_file(page, whole, "wb")
        with mock.patch.object(la, "check_for_update", side_effect=repaired_elsewhere):
            self.assertEqual(self.start("5.42"), self.RESTARTS)
        self.assertEqual(read_file(page, "rb"), whole)

    def test_files_that_keep_disappearing_do_not_restart_it_for_ever(self):
        # An antivirus program removes one file after every installation.
        self.assertEqual(self.old_updater(), "5.42")
        for others in (True, False):
            if not others:
                la.shutil.rmtree(os.path.join(self.root, "versions", "5.41"))
            installs, starts, arguments = [], 0, []
            real = la.install_version
            with mock.patch.object(la, "install_version", side_effect=lambda *a: installs.append(1) or real(*a)):
                while starts < 10:
                    version = self.bootstrap_picks()
                    if version == "5.42" and os.path.isfile(self.installed(version, "arrival_admin.py")):
                        os.remove(self.installed(version, "arrival_admin.py"))
                    starts += 1
                    last = self.start(version, *arguments)
                    if last[2]:
                        break
                    arguments = [self.restart_reason]
            self.assertEqual((starts, len(installs), version), (3, 1, "5.41") if others else (2, 1, "5.42"))
            self.assertEqual(last[3], not others, "told only when nothing else can run")
            la.set_current(self.root, "5.42")
            if others:
                self.assertEqual(self.old_updater(), "5.42")

    def test_a_restart_says_that_it_just_installed(self):
        with mock.patch.object(la.subprocess, "Popen") as popen:
            la.relaunch(self.root)
        self.assertEqual(popen.call_args.args[0][-2:], ["--no-update", la.JUST_INSTALLED])

    def test_two_versions_that_cannot_load_do_not_start_each_other_for_ever(self):
        # Nothing to repair them with, and neither page can be removed.
        self.assertEqual(self.old_updater(), "5.42")
        self.share = ""
        for version in ("5.41", "5.42"):
            self.unreadable_program(version)
        real = la.os.remove

        def remove(path):
            if path.endswith(PAGE):
                raise PermissionError(13, "synthetic")
            real(path)
        starts, arguments = [], []
        with mock.patch.object(la, "sd", None), mock.patch.object(la.os, "remove", side_effect=remove):
            while len(starts) < 10:
                starts.append(self.bootstrap_picks())
                last = self.start(starts[-1], *arguments)
                if not last[1]:
                    break
                arguments = [self.restart_reason]
        self.assertEqual((starts, last[2]), (["5.42", "5.41"], True), "_main says that it cannot start")

    def test_a_shipped_settings_file_cut_in_a_line_is_repaired_from_the_computer_s_own_folder(self):
        # The only installed version; the update folder is named in settings.ini alone.
        self.assertEqual(self.old_updater(), "5.42")
        la.shutil.rmtree(os.path.join(self.root, "versions", "5.41"))
        inst.write_settings(self.root, self.share)
        self.share = ""                                        # no PERMIT_DASH_UPDATE_SOURCE
        shipped = self.installed("5.42", la.DEFAULT_SETTINGS_NAME)
        whole = read_file(shipped, "rb")
        write_file(shipped, whole[:whole.index(b"arrival_times = on") + 8], "wb")
        self.assertEqual(self.start("5.42"), self.RESTARTS)
        self.assertEqual(read_file(shipped, "rb"), whole)

    def test_each_settings_file_is_read_on_its_own(self):
        folder = os.path.dirname(self.installed("5.41"))
        own, shipped = os.path.join(self.root, la.SETTINGS_NAME), os.path.join(folder, la.DEFAULT_SETTINGS_NAME)
        whole = read_file(shipped, "rb")
        for broken in (b"[launcher]\nwindow_si", b"window_size = 1x1\n", b"[launcher]\n\xff\xfe = 1\n"):
            with self.subTest(broken), mock.patch.dict(os.environ):
                os.environ.pop("PERMIT_DASH_UPDATE_SOURCE", None)
                write_file(shipped, broken, "wb")
                write_file(own, b"[launcher]\nupdate_source = X:\\mine\n", "wb")
                with self.assertLogs("permit_dashboard", "WARNING"):
                    settings = la.read_settings(self.root, folder)
                self.assertEqual((settings["update_source"], settings["window_size"]), ("X:\\mine", (1366, 900)))
                write_file(shipped, whole, "wb")
                write_file(own, broken, "wb")
                with self.assertLogs("permit_dashboard", "WARNING"):
                    self.assertEqual(la.read_settings(self.root, folder)["arrival_routes"], "live")

    def test_the_installer_writes_settings_that_7_53_can_read(self):
        # 7.52 and 7.53 fail on a byte-order mark, so a rollback would not open.
        own = os.path.join(self.root, la.SETTINGS_NAME)
        write_file(own, b"\xef\xbb\xbf[launcher]\r\nhistoric_source = report\r\n", "wb")
        inst.write_settings(self.root, "X:\\share")
        self.assertEqual(read_file(own, "rb"), b"[launcher]\r\nupdate_source = X:\\share\r\nhistoric_source = report\r\n")

    def unreadable_program(self, version="5.42"):
        """A folder where a program file belongs: it can never be read."""
        path = self.installed(version, "diagnostics.py")
        os.remove(path)
        os.makedirs(path)
        return path

    def test_a_program_file_that_can_never_be_read_is_repaired_or_set_aside(self):
        self.assertEqual(self.old_updater(), "5.42")
        path = self.unreadable_program()
        with mock.patch.object(la, "sd", None):                # as when the import fails
            self.assertEqual(self.start("5.42"), self.RESTARTS)
        self.assertTrue(os.path.isfile(path), "copied again from the update folder")
        self.unreadable_program()
        with mock.patch.object(la, "sd", None):
            self.assertEqual(self.start("5.42", la.JUST_INSTALLED), self.RESTARTS)
        self.assertEqual(self.bootstrap_picks(), "5.41")
        self.assertFalse(os.path.exists(self.installed("5.42")), "an older updater copies it again")

    def test_the_installer_replaces_a_version_it_cannot_read(self):
        self.assertEqual(self.old_updater(), "5.42")
        path = self.unreadable_program()
        la.install_version(self.new, self.root, "5.42")
        self.assertTrue(os.path.isfile(path))

    def test_a_start_during_a_repair_runs_in_the_new_folder(self):
        # The page is opened by its bare name, so the working folder counts.
        self.assertEqual(self.old_updater(), "5.42")
        folder = os.path.dirname(self.installed("5.42"))
        real = la.version_lease

        def swapped(root, version):
            os.chdir(root)                                       # the old folder is gone
            return real(root, version)
        with mock.patch.object(la, "version_lease", side_effect=swapped):
            self.assertEqual(self.start("5.42"), self.RUNS)
        self.assertEqual(os.path.realpath(self.ran_in), os.path.realpath(folder))

    def test_a_start_waits_while_another_replaces_the_folder(self):
        held = la.FileLease(self.root, "version-5.42", exclusive=True)
        threading.Timer(0.3, held.file.close).start()
        with la.version_lease(self.root, "5.42"):
            pass

    def test_starts_at_the_same_moment_all_restart(self):
        cut(os.path.join(self.new, PAGE))
        self.assertEqual(self.old_updater(), "5.42")
        child = ("import sys; sys.path.insert(0, sys.argv[1]); import launch_app as la; "
                 "la.relaunch = lambda root, reason: print('restart'); la._main = lambda *a: print('ran') or 7; "
                 "la.show_message = lambda *a, **k: print('told'); "
                 "sys.exit(la.main(sys.argv[2], sys.argv[1], ['--no-update']))")
        env = dict(os.environ, PERMIT_DASH_UPDATE_SOURCE=self.share, PERMIT_DASH_LOG_DIR=os.path.join(self.tmp, "logs"))
        starts = [subprocess.Popen([sys.executable, "-c", child, os.path.dirname(self.installed("5.42")), self.root], env=env,
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for _ in range(4)]
        for start in starts:
            out = start.communicate(timeout=60)[0]
            self.assertEqual((start.returncode, "restart" in out, "ran" in out), (0, True, False), out)
        self.assertEqual(self.bootstrap_picks(), "5.41")

    def test_it_goes_back_to_the_version_used_before_not_the_newest(self):
        # Rolled back from 5.41 to 5.40, then given a damaged 5.42.
        self.install_local("5.40")
        cut(os.path.join(self.new, PAGE))
        with la.FileLease(self.root, "version-5.40"):          # it is running, so it is kept
            self.assertEqual(self.old_updater("5.40"), "5.42")
        os.makedirs(os.path.join(self.tmp, "logs"), exist_ok=True)
        write_file(os.path.join(self.tmp, "logs", "permit_dashboard.log"),
                   "".join("x INFO Launcher starting (version folder %s)\n" % v for v in ("5.41", "5.40", "5.42")))
        self.assertEqual(self.start("5.42"), self.RESTARTS)
        self.assertEqual(la.named_version(self.root), "5.40")

    def test_without_any_whole_version_the_person_is_told(self):
        cut(os.path.join(self.new, PAGE))
        self.assertEqual(self.old_updater(), "5.42")
        la.shutil.rmtree(os.path.join(self.root, "versions", "5.41"))
        self.assertEqual(self.start("5.42"), (7, False, True, True))
        self.assertTrue(os.path.isfile(self.installed("5.42")))

    # Every program file of an installed version, emptied and cut between two
    # statements: whatever error that gives, the version must be set aside.
    EACH_FILE = """
import ast, os, sys
root, folder = sys.argv[1:3]
sys.path.insert(0, folder)
sys.dont_write_bytecode = True
names = [n for n in os.listdir(folder) if n.endswith(".py") and n != "launch_app.py"]
page = os.path.join(folder, "Permit_Review_Dashboard.html")
whole_page = open(page, "rb").read()
failed = 0
for name in sorted(names):
    path = os.path.join(folder, name)
    whole = open(path, "rb").read()
    lines = whole.splitlines(keepends=True)
    body = ast.parse(whole).body
    cuts = [b""] + [b"".join(lines[:body[i].end_lineno]) for i in (len(body) // 3, len(body) * 2 // 3)]
    for data in [c for c in cuts if len(c) < len(whole.rstrip())]:
        with open(path, "wb") as fh:
            fh.write(data)
        for loaded in [m for m in sys.modules if m + ".py" in names or m == "launch_app"]:
            del sys.modules[loaded]
        import launch_app as la
        failed += la.sd is None
        restarted = []
        la.relaunch = lambda root, reason: restarted.append(reason)
        la.run_app = lambda *a: 7
        la.show_message = lambda *a, **k: None
        la.set_current(root, "5.42")
        code = la.main(root, folder, ["--no-update"])
        if (code, len(restarted), la.named_version(root)) != (0, 1, "5.41"):
            sys.exit("%s cut to %d bytes: %r" % (name, len(data), (code, restarted, la.named_version(root))))
        with open(page, "wb") as fh:
            fh.write(whole_page)
        for handler in list(la.log.handlers):
            la.log.removeHandler(handler)
            handler.close()
    with open(path, "wb") as fh:
        fh.write(whole)
print(len(names), failed)
"""

    def test_a_damaged_program_file_of_any_kind_is_set_aside(self):
        self.assertEqual(self.old_updater(), "5.42")
        env = dict(os.environ, PERMIT_DASH_UPDATE_SOURCE="", PERMIT_DASH_LOG_DIR=os.path.join(self.tmp, "logs"))
        done = subprocess.run([sys.executable, "-c", self.EACH_FILE, self.root, os.path.dirname(self.installed("5.42"))],
                              env=env, cwd=self.tmp, capture_output=True, text=True, timeout=300)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        files, failed = map(int, done.stdout.split()[-2:])
        self.assertGreater(files, 20)
        self.assertGreater(failed, files, "most of these stop the program from loading")


class PublishTests(Base):

    def test_publish_writes_the_version_then_latest(self):
        with mock.patch.object(publish_release, "set_latest", wraps=publish_release.set_latest) as latest:
            version, target = publish_release.publish(self.share)
        self.assertEqual(version, make_release.read_version())
        self.assertTrue(os.path.isfile(os.path.join(target, la.MANIFEST_NAME)))
        self.assertTrue(la.is_valid_version_dir(target, version))
        latest.assert_called_once()
        self.assertEqual(la.read_published(self.share), version)

    def test_publish_can_activate_identical_staging_but_cannot_replace_a_version(self):
        self.publish("5.1")
        version, target = publish_release.publish(self.share, test_version="5.2", make_live=False)
        self.assertEqual(la.read_published(self.share), "5.1")
        settings = os.path.join(target, "launcher_settings.ini")
        original = read_file(settings, "rb")
        with self.assertRaisesRegex(SystemExit, "5.2"):
            publish_release.publish(self.share, test_version=version, with_installer=True,
                                    support_email="test@example.com")
        self.assertEqual(read_file(settings, "rb"), original)
        self.assertFalse(os.path.exists(os.path.join(self.share, "Install")))
        self.assertEqual(la.read_published(self.share), "5.1")
        publish_release.publish(self.share, test_version=version)
        self.assertEqual(la.read_published(self.share), version)

    def test_interrupted_publication_leaves_no_partial_version_or_pointer(self):
        self.publish("5.1")
        with mock.patch.object(publish_release, "write_file", side_effect=OSError("full")):
            with self.assertRaises(OSError):
                publish_release.publish(self.share, test_version="5.2")
        self.assertEqual(sorted(os.listdir(self.share)), ["5.1", "latest.txt"])
        self.assertEqual(la.read_published(self.share), "5.1")

    def test_rollback_rejects_incomplete_version_and_truncated_manifest(self):
        self.publish("5.1")
        self.publish("5.2")
        old = os.path.join(self.share, "5.1")
        os.remove(os.path.join(old, "report_scripts.py"))
        with self.assertRaises(SystemExit):
            publish_release.rollback(self.share, "5.1")
        write_file(os.path.join(old, la.MANIFEST_NAME), "serve_dashboard.py\n")
        with self.assertRaises(SystemExit):
            publish_release.rollback(self.share, "5.1")
        self.assertEqual(la.read_published(self.share), "5.2")

    def test_rollback_needs_an_existing_published_version(self):
        self.publish("5.1")
        self.publish("5.2")
        self.assertEqual(publish_release.rollback(self.share, "5.1"), "5.1")
        self.assertEqual(la.read_published(self.share), "5.1")
        with self.assertRaises(SystemExit):
            publish_release.rollback(self.share, "4.0")
        with self.assertRaises(SystemExit):
            publish_release.rollback(self.share, "../x")


# ---------------------------------------------------------------------------
# Server, window, wait, stop
# ---------------------------------------------------------------------------

class AppRunTests(Base):
    """run_app() end to end, with a stand-in for the browser."""

    def setUp(self):
        super().setUp()
        self.port = free_port()
        self._patches = [
            mock.patch.object(sd, "PORT", self.port),
            mock.patch.object(la, "show_message"),
            # 6.56: no real PowerShells for the database queries here.
            mock.patch.object(sd, "start_sql_workers"),
            mock.patch.object(sd, "stop_sql_workers"),
        ]
        for p in self._patches:
            p.start()
        self.show = la.show_message
        self.settings = {"update_source": "", "window_size": (1000, 700)}
        os.chdir(ROOT)                  # the server serves the dashboard from the working folder
        # Safety net: if a test ever reaches the heartbeat fallback by accident,
        # fail in seconds rather than waiting out the real 10-minute limit
        # (that is exactly how the Windows duplicate-bind bug was first noticed).
        for name, value in (("HANDOFF_IDLE_SECONDS", 5), ("FIRST_PING_SECONDS", 5),
                            ("HEARTBEAT_POLL_SECONDS", 0.1)):
            patch = mock.patch.object(la, name, value)
            patch.start()
            self._patches.append(patch)

    def tearDown(self):
        for p in reversed(self._patches):
            p.stop()
        super().tearDown()

    def fake_browser(self, body):
        return mock.patch.object(la, "browser_command",
                                 return_value=[sys.executable, "-c", body])

    def test_server_runs_while_the_window_is_open_and_stops_when_it_closes(self):
        flag = os.path.join(self.tmp, "seen")
        body = ("import urllib.request, time\n"
                "r = urllib.request.urlopen('http://127.0.0.1:%d/health')\n"
                "open(%r, 'w').write(r.read().decode())\n"
                "time.sleep(0.7)\n" % (self.port, flag))
        with self.fake_browser(body), mock.patch.object(la, "HANDOFF_SECONDS", 0.2):
            code = la.run_app(self.root, self.settings)
        self.assertEqual(code, 0)
        with open(flag) as fh:
            self.assertEqual(fh.read(), "ok")           # the server answered while the window lived
        self.assertTrue(port_is_closed(self.port))      # ...and is gone now
        self.show.assert_not_called()
        sd.start_sql_workers.assert_called_once_with()  # 6.56: kept ready while the app runs
        sd.stop_sql_workers.assert_called_once_with()

    def test_window_is_opened_on_the_dashboard_address(self):
        with mock.patch.object(la, "browser_command", wraps=la.browser_command) as cmd, \
                mock.patch.object(la, "browser_executable", return_value=sys.executable), \
                mock.patch.object(la, "open_app_window") as opener:
            opener.return_value = None
            with mock.patch.object(la, "wait_for_window", return_value=True):
                la.run_app(self.root, self.settings)
        opener.assert_called_once()
        self.assertEqual(opener.call_args[0][0], "http://localhost:%d/" % self.port)
        del cmd

    def test_browser_command_is_an_app_window_with_its_own_profile(self):
        with mock.patch.dict(os.environ, {"PERMIT_DASH_BROWSER": sys.executable}):
            cmd = la.browser_command("http://localhost:1/", "PROFILE", (1200, 800))
        self.assertEqual(cmd[0], sys.executable)
        self.assertIn("--app=http://localhost:1/", cmd)
        self.assertIn("--user-data-dir=PROFILE", cmd)
        self.assertIn("--window-size=1200,800", cmd)
        self.assertIn("--no-first-run", cmd)

    def test_app_window_is_marked_so_accela_links_go_to_the_default_browser(self):
        # 6.35: only the private-profile app window gets ?window=app; the
        # default-browser fallback below is an ordinary browser and does not.
        with mock.patch.object(la, "browser_command", return_value=[sys.executable]) as cmd, \
                mock.patch.object(la.subprocess, "Popen") as popen:
            la.open_app_window("http://localhost:1/", self.root, self.settings)
        self.assertEqual(cmd.call_args[0][0], "http://localhost:1/?window=app")
        popen.assert_called_once()

    def test_no_browser_found_falls_back_to_the_default_browser(self):
        with mock.patch.object(la, "browser_command", return_value=None), \
                mock.patch.object(la.webbrowser, "open") as opened:
            self.assertIsNone(la.open_app_window("http://localhost:1/", self.root, self.settings))
        opened.assert_called_once_with("http://localhost:1/")

    def test_heartbeats_from_an_earlier_run_do_not_count_for_this_one(self):
        sd.note_ping()                                   # a ping left over from something else
        with self.fake_browser("pass"), mock.patch.object(la, "HANDOFF_SECONDS", 30), \
                mock.patch.object(la, "FIRST_PING_SECONDS", 0.4):
            code = la.run_app(self.root, self.settings)
        self.assertEqual(code, 1)                        # no ping from THIS window: it never appeared

    def test_closing_before_five_seconds_is_treated_as_a_hand_off_and_uses_the_heartbeat(self):
        def pinger():
            time.sleep(0.2)
            for _ in range(5):
                sd.note_ping()
                time.sleep(0.1)
        threading.Thread(target=pinger, daemon=True).start()
        with self.fake_browser("pass"), mock.patch.object(la, "HANDOFF_SECONDS", 30), \
                mock.patch.object(la, "HANDOFF_IDLE_SECONDS", 0.8), \
                mock.patch.object(la, "HEARTBEAT_POLL_SECONDS", 0.1):
            started = time.monotonic()
            code = la.run_app(self.root, self.settings)
        self.assertEqual(code, 0)
        self.assertGreater(time.monotonic() - started, 0.7)     # waited for the pings to stop
        self.assertLess(time.monotonic() - started, 6)
        self.assertTrue(port_is_closed(self.port))

    def test_a_window_that_never_appears_is_reported_and_the_server_stops(self):
        with self.fake_browser("pass"), mock.patch.object(la, "HANDOFF_SECONDS", 30), \
                mock.patch.object(la, "FIRST_PING_SECONDS", 0.4), \
                mock.patch.object(la, "HEARTBEAT_POLL_SECONDS", 0.1):
            code = la.run_app(self.root, self.settings)
        self.assertEqual(code, 1)
        self.show.assert_called_once()
        self.assertIn("did not open", self.show.call_args[0][0])
        self.assertTrue(port_is_closed(self.port))

    def test_second_launch_while_running_opens_another_window_and_starts_no_server(self):
        first = sd.create_server()
        threading.Thread(target=first.serve_forever, daemon=True).start()
        try:
            with mock.patch.object(la, "open_app_window") as opener:
                code = la.run_app(self.root, self.settings)
            self.assertEqual(code, 0)
            opener.assert_called_once()
            self.show.assert_not_called()
            self.assertFalse(port_is_closed(self.port))          # the first server is untouched
        finally:
            first.shutdown()
            first.server_close()

    def test_an_older_copy_is_explained_without_reopening_and_extending_its_handoff(self):
        first = sd.create_server()
        threading.Thread(target=first.serve_forever, daemon=True).start()
        order = []
        try:
            with mock.patch.object(la, "open_app_window", side_effect=lambda *a: order.append("window")), \
                    mock.patch.object(la, "running_version", return_value="5.0"):
                self.show.side_effect = lambda *a, **k: order.append("message")
                code = la.run_app(self.root, self.settings)
            self.assertEqual(code, 0)
            self.assertEqual(order, ["message"])  # no window heartbeat extends the old release
            self.assertIn("without reopening the shortcut", self.show.call_args[0][0])
            text = self.show.call_args[0][0]
            self.assertIn("running version 5.0", text)
            self.assertIn("Version %s has been installed" % sd.VERSION, text)
            self.assertIn("close every Permit Review Dashboard window", text)
            self.assertEqual(self.show.call_args[1].get("error"), False)
        finally:
            first.shutdown()
            first.server_close()

    def test_running_version_reads_the_running_dashboard(self):
        self.assertIsNone(la.running_version(self.port))            # nothing running
        first = sd.create_server()
        threading.Thread(target=first.serve_forever, daemon=True).start()
        try:
            self.assertEqual(la.running_version(self.port), sd.VERSION)
        finally:
            first.shutdown()
            first.server_close()

    def test_running_version_ignores_an_answer_that_is_not_a_version(self):
        import http.server
        class Junk(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"<html>not a version</html>")
            def log_message(self, *a):
                pass
        srv = http.server.HTTPServer(("127.0.0.1", self.port), Junk)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            self.assertIsNone(la.running_version(self.port))
        finally:
            srv.shutdown()
            srv.server_close()

    def test_port_held_by_another_program_is_reported(self):
        with socket.socket() as blocker:
            blocker.bind(("127.0.0.1", self.port))
            blocker.listen(1)
            with mock.patch.object(la, "dashboard_responding", return_value=False):
                code = la.run_app(self.root, self.settings)
        self.assertEqual(code, 1)
        self.assertIn("in use by another program", self.show.call_args[0][0])


class MainTests(Base):

    def setUp(self):
        super().setUp()
        self._env = mock.patch.dict(os.environ, {"PERMIT_DASH_LOG_DIR": os.path.join(self.tmp, "logs")})
        self._env.start()
        self.install_local("5.1")
        self._here = os.getcwd()
        self.version_dir = os.path.join(self.root, "versions", "5.1")

    def tearDown(self):
        os.chdir(self._here)
        for handler in list(sd.log.handlers):
            sd.log.removeHandler(handler)
            handler.close()
        self._env.stop()
        super().tearDown()

    def test_an_update_restarts_the_launcher_on_the_new_version(self):
        self.publish("5.2")
        with mock.patch.dict(os.environ, {"PERMIT_DASH_UPDATE_SOURCE": self.share}), \
                mock.patch.object(la, "relaunch") as relaunch, mock.patch.object(la, "run_app") as run:
            self.assertEqual(la.main(self.root, self.version_dir, []), 0)
        relaunch.assert_called_once_with(self.root)
        run.assert_not_called()

    # Every way settings.ini was found to be unreadable: a choice given twice, no
    # section, a line cut short, and saved as ANSI (with an accent) or as UTF-16.
    UNREADABLE = (b"[launcher]\r\nhistoric_source = auto\r\nhistoric_source = report\r\n",
                  b"historic_source = report\r\n", b"[launcher]\r\nupdate_sou",
                  "[launcher]\r\nupdate_source = X:\\Caf\u00e9\r\n".encode("cp1252"),
                  "[launcher]\r\nupdate_source = X:\\share\r\n".encode("utf-16"))

    def start(self, source=""):
        """The messages of one start, and whether the dashboard ran."""
        with mock.patch.dict(os.environ, {"PERMIT_DASH_UPDATE_SOURCE": source}), \
                mock.patch.object(la, "relaunch"), mock.patch.object(la, "show_message") as shown, \
                mock.patch.object(la, "run_app", return_value=0) as run:
            self.assertEqual(la.main(self.root, self.version_dir, []), 0)
        return [call.args[0] for call in shown.call_args_list], run.called

    def test_an_unreadable_settings_file_of_the_computer_is_told_at_each_start(self):
        own = os.path.join(self.root, la.SETTINGS_NAME)
        for data in self.UNREADABLE:
            with self.subTest(data):
                write_file(own, data, "wb")
                for _ in range(2):
                    messages, ran = self.start()
                    self.assertEqual((len(messages), ran), (1, True))
                    for words in (own, "gets no updates", "standard settings", "Install_Dashboard.bat"):
                        self.assertIn(words, messages[0])
                # With an update folder from elsewhere, updates still work.
                messages, ran = self.start(self.share)
                self.assertEqual((len(messages), ran), (1, True))
                self.assertNotIn("updates", messages[0])
        with mock.patch("builtins.open", side_effect=self.locked(own)):
            self.assertEqual(len(self.start()[0]), 1, "a file that is there but locked")

    @staticmethod
    def locked(path, real=open):
        def opened(name, *args, **kw):
            if name == path and "w" not in args:        # it can be written again a moment later
                raise PermissionError(13, "synthetic")
            return real(name, *args, **kw)
        return opened

    def test_a_readable_or_missing_settings_file_is_not_mentioned(self):
        self.assertEqual(self.start(), ([], True))
        write_file(os.path.join(self.root, la.SETTINGS_NAME), "[launcher]\nupdate_source =\n")
        self.assertEqual(self.start(), ([], True))

    def test_an_unreadable_shipped_settings_file_is_not_mentioned(self):
        write_file(os.path.join(self.version_dir, la.DEFAULT_SETTINGS_NAME), self.UNREADABLE[0], "wb")
        with mock.patch.object(la, "set_aside_damaged", return_value=None):
            self.assertEqual(self.start(), ([], True))

    def test_the_dashboard_opens_while_the_settings_message_waits(self):
        write_file(os.path.join(self.root, la.SETTINGS_NAME), self.UNREADABLE[0], "wb")
        answered = threading.Event()
        self.addCleanup(answered.set)
        with mock.patch.dict(os.environ, {"PERMIT_DASH_UPDATE_SOURCE": ""}), \
                mock.patch.object(la, "show_message", side_effect=lambda *a: answered.wait(30)), \
                mock.patch.object(la, "UNREAD_MESSAGE_SECONDS", 0.1), \
                mock.patch.object(la, "run_app", return_value=0) as run:
            started = time.monotonic()
            self.assertEqual(la.main(self.root, self.version_dir, []), 0)
        self.assertLess(time.monotonic() - started, 10)
        run.assert_called_once()

    def test_a_single_locked_read_never_erases_the_existing_update_folder(self):
        own, source = os.path.join(self.root, la.SETTINGS_NAME), os.path.join(self.tmp, "package")
        _, staging = write_release(source, "5.1")
        for name, data in staging.items():
            write_file(os.path.join(source, name), data, "wb")
        original = "[launcher]\nupdate_source = X:\\mine\nwindow_size = 950x600\n"
        write_file(own, original)
        real, locked = open, [True]

        def once(path, *args, **kwargs):
            if path == own and locked:
                locked.pop()
                raise PermissionError(13, "synthetic")
            return real(path, *args, **kwargs)

        with mock.patch("builtins.open", side_effect=once):
            inst.install(source, self.root, shortcuts=False, verify=False)
        self.assertFalse(locked)
        self.assertEqual(read_file(own), original)

    def test_the_installer_repairs_an_unreadable_settings_file(self):
        own, source = os.path.join(self.root, la.SETTINGS_NAME), os.path.join(self.tmp, "package")
        _program, staging = write_release(source, "5.1")
        for name, data in staging.items():
            write_file(os.path.join(source, name), data, "wb")
        template = os.path.join(source, la.DEFAULT_SETTINGS_NAME)
        blank = read_file(template, "rb")
        backups = []
        for folder in ("X:\\share", ""):                         # the package from the share; one that names none
            write_file(template, blank.replace(b"update_source =\r\n", b"update_source = %s\r\n" % folder.encode()), "wb")
            for data in self.UNREADABLE:
                with self.subTest(folder=folder, data=data):
                    write_file(own, data, "wb")
                    inst.install(source, self.root, shortcuts=False, verify=False)
                    self.assertEqual(self.start(), ([], True))
                    with mock.patch.dict(os.environ):
                        os.environ.pop("PERMIT_DASH_UPDATE_SOURCE", None)
                        self.assertEqual(la.read_settings(self.root, self.version_dir)["update_source"], folder)
                    backups.append(data)
                    for i, expected in enumerate(backups):
                        path = own + ".unreadable" + (".%d" % i if i else "")
                        self.assertEqual(read_file(path, "rb"), expected)
        # A file that is only locked just now keeps its choices.
        write_file(own, "[launcher]\nupdate_source = X:\\mine\n")
        with mock.patch("builtins.open", side_effect=self.locked(own)), self.assertRaises(inst.InstallError):
            inst.install(source, self.root, shortcuts=False, verify=False)
        self.assertIn("X:\\mine", read_file(own))

    def test_no_update_flag_goes_straight_to_the_app(self):
        self.publish("5.2")
        with mock.patch.dict(os.environ, {"PERMIT_DASH_UPDATE_SOURCE": self.share}), \
                mock.patch.object(la, "relaunch") as relaunch, \
                mock.patch.object(la, "run_app", return_value=0) as run:
            self.assertEqual(la.main(self.root, self.version_dir, ["--no-update"]), 0)
        relaunch.assert_not_called()
        run.assert_called_once()

    def test_minimum_python_is_one_value(self):
        # The launcher checks before importing the server (an older Python
        # may not parse it), so it holds its own copy; they must agree, and
        # with the version the installer batch file names.
        self.assertEqual(la.MIN_PYTHON, sd.MIN_PYTHON)
        with open(os.path.join(ROOT, "Install_Dashboard.bat"), encoding="utf-8") as fh:
            self.assertIn("Python %d.%d or newer" % sd.MIN_PYTHON, fh.read())

    def test_an_older_python_gets_a_dialog_not_a_silent_failure(self):
        path = os.path.join(ROOT, "launch_app.py")
        spec = importlib.util.spec_from_file_location("launch_app_old_python", path)
        module = importlib.util.module_from_spec(spec)
        with mock.patch.object(sys, "version_info", (3, 13, 9, "final", 0)):
            spec.loader.exec_module(module)
        self.assertIsNone(module.sd)
        self.assertIn("Python 3.13", module.IMPORT_PROBLEM)
        self.assertIn("3.14 or newer", module.IMPORT_PROBLEM)
        with mock.patch.object(module, "show_message") as shown:
            self.assertEqual(module.main(self.root, self.version_dir, ["--no-update"]), 1)
        shown.assert_called_once_with(module.IMPORT_PROBLEM)


# ---------------------------------------------------------------------------
# Server additions
# ---------------------------------------------------------------------------

class ServerAdditionTests(unittest.TestCase):

    def test_ping_counts_and_resets_the_clock(self):
        before = sd.ping_count()
        sd.note_ping()
        self.assertEqual(sd.ping_count(), before + 1)
        self.assertLess(sd.seconds_since_ping(), 1)
        sd.reset_ping_clock()
        self.assertEqual(sd.ping_count(), before + 1)           # reset is not a ping

    def test_a_request_being_answered_counts_as_the_page_being_open(self):
        # 6.46: pings can queue behind long report reads in the browser; the
        # launcher must not stop the server under a window that is waiting.
        sd.reset_ping_clock()
        with mock.patch.object(sd.time, "monotonic", return_value=time.monotonic() + 10000):
            self.assertGreater(sd.seconds_since_ping(), 9000)
            sd._request_began()
            try:
                self.assertEqual(sd.requests_in_flight(), 1)
                self.assertEqual(sd.seconds_since_ping(), 0.0)
            finally:
                sd._request_ended()
            self.assertGreater(sd.seconds_since_ping(), 9000)
        self.assertEqual(sd.requests_in_flight(), 0)

    def test_heartbeat_watch_waits_while_a_request_is_in_flight(self):
        calls = {"n": 0}

        def in_flight():
            calls["n"] += 1
            return 1 if calls["n"] < 3 else 0
        with mock.patch.object(sd, "ping_count", return_value=0), \
                mock.patch.object(sd, "requests_in_flight", side_effect=in_flight), \
                mock.patch.object(sd, "seconds_since_ping", return_value=0.0):
            # No ping ever arrives; while requests are open it keeps waiting,
            # then gives up as before.
            self.assertFalse(la.watch_heartbeat(600, 0, poll=0.001))
        self.assertGreaterEqual(calls["n"], 3)

    def test_an_unexpected_request_failure_is_logged_not_lost(self):
        # Under pythonw there is no console: socketserver's own report of a
        # failed request vanished and the page saw only "Failed to fetch".
        port = free_port()
        with mock.patch.object(sd, "PORT", port):
            server = sd.create_server()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            import http.client
            with mock.patch.object(sd.DashboardHandler, "_serve_dashboard", side_effect=RuntimeError("boom")), \
                    mock.patch.object(sd.log, "error") as error:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                conn.request("GET", "/")
                with self.assertRaises((http.client.HTTPException, OSError)):
                    conn.getresponse().read()
                conn.close()
                deadline = time.monotonic() + 5
                while not error.called and time.monotonic() < deadline:
                    time.sleep(0.02)
            self.assertTrue(error.called)
            text = error.call_args[0][0] % error.call_args[0][1:]
            self.assertIn("RuntimeError", text)
            self.assertNotIn("boom", text)
        finally:
            server.shutdown()
            server.server_close()

    def test_a_second_server_cannot_share_a_port_that_is_in_use(self):
        # On Windows SO_REUSEADDR would let this succeed, putting two servers
        # on one port; the launcher's "already running" detection (and the
        # console launcher's "already running" message) depend on it failing.
        port = free_port()
        with mock.patch.object(sd, "PORT", port):
            first = sd.create_server()
            try:
                with self.assertRaises(OSError):
                    sd.create_server()
            finally:
                first.server_close()

    def test_ping_endpoint_answers_and_is_not_logged(self):
        port = free_port()
        with mock.patch.object(sd, "PORT", port):
            server = sd.create_server()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            import http.client
            before = sd.ping_count()
            with mock.patch.object(sd.log, "info") as info:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                conn.request("GET", "/ping")
                resp = conn.getresponse()
                self.assertEqual((resp.status, resp.read()), (200, b"ok"))
                conn.close()
                time.sleep(0.1)
            self.assertEqual(sd.ping_count(), before + 1)
            logged = [str(c) for c in info.call_args_list if "/ping" in str(c)]
            self.assertEqual(logged, [])
        finally:
            server.shutdown()
            server.server_close()

    def test_powershell_fetch_never_opens_a_console_window(self):
        # Without CREATE_NO_WINDOW every Refresh would flash a black window
        # when the app runs under pythonw (no console).
        completed = subprocess.CompletedProcess([], 0, stdout=b"OK:", stderr=b"")
        with mock.patch.object(sd.subprocess, "run", return_value=completed) as run:
            sd._run_powershell_fetch()
        expected = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
        self.assertEqual(run.call_args.kwargs.get("creationflags"), expected)

    def test_log_folder_can_be_moved_outside_the_versioned_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = os.path.join(tmp, "logs")
            with mock.patch.dict(os.environ, {"PERMIT_DASH_LOG_DIR": target}):
                sd.setup_logging(to_console=False)
            try:
                self.assertTrue(os.path.isdir(target))
            finally:
                for handler in list(sd.log.handlers):
                    sd.log.removeHandler(handler)
                    handler.close()


# ---------------------------------------------------------------------------
# Icon: the artwork, the .ico and the page favicon must all agree
# ---------------------------------------------------------------------------

class IconTests(unittest.TestCase):
    """Compares DECODED pixels, never compressed bytes, so a different zlib
    build on another machine cannot make these flaky."""

    def test_source_artwork_is_a_square_with_a_transparent_background(self):
        w, h, px = make_icon.load_source()
        self.assertEqual((w, h), (make_icon.SOURCE_SIZE, make_icon.SOURCE_SIZE))
        alpha = lambda x, y: px[(y * w + x) * 4 + 3]                 # noqa: E731
        for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
            self.assertEqual(alpha(x, y), 0, "corner %d,%d must be transparent" % (x, y))
        self.assertEqual(alpha(w // 2, h // 2), 255)

    def test_ico_holds_every_size_as_a_valid_png(self):
        with open(os.path.join(ROOT, "PermitDashboard.ico"), "rb") as fh:
            data = fh.read()
        reserved, kind, count = struct.unpack("<HHH", data[:6])
        self.assertEqual((reserved, kind, count), (0, 1, len(make_icon.SIZES)))
        found = set()
        for i in range(count):
            w, h, _c, _r, _planes, bpp, size, offset = struct.unpack("<BBBBHHII", data[6 + 16 * i:22 + 16 * i])
            w = w or 256
            found.add(w)
            self.assertEqual((w, bpp), (h or 256, 32))
            pw, ph, _px = make_icon.read_png(data[offset:offset + size])
            self.assertEqual((pw, ph), (w, w))
        self.assertEqual(found, set(make_icon.SIZES))

    def test_committed_ico_is_built_from_the_current_artwork(self):
        # Fails if assets/app-icon.png changed without re-running tools/make_icon.py.
        with open(os.path.join(ROOT, "PermitDashboard.ico"), "rb") as fh:
            data = fh.read()
        source = make_icon.load_source()
        for i in range(len(make_icon.SIZES)):
            w, _h, _c, _r, _planes, _bpp, size, offset = struct.unpack("<BBBBHHII", data[6 + 16 * i:22 + 16 * i])
            w = w or 256
            _pw, _ph, committed = make_icon.read_png(data[offset:offset + size])
            expected = make_icon.resize(source[0], source[1], source[2], w, w)
            self.assertEqual(bytes(committed), bytes(expected), "%dpx entry is out of date" % w)

    def test_page_favicon_is_the_current_artwork(self):
        with open(os.path.join(ROOT, "Permit_Review_Dashboard.html"), encoding="utf-8") as fh:
            html = fh.read()
        m = re.search(r'<link rel="icon" type="image/png" href="data:image/png;base64,([A-Za-z0-9+/=]+)">', html)
        self.assertIsNotNone(m, "the page has no favicon")
        import base64
        w, h, committed = make_icon.read_png(base64.b64decode(m.group(1)))
        source = make_icon.load_source()
        expected = make_icon.resize(source[0], source[1], source[2], make_icon.FAVICON_SIZE, make_icon.FAVICON_SIZE)
        self.assertEqual((w, h), (make_icon.FAVICON_SIZE, make_icon.FAVICON_SIZE))
        self.assertEqual(bytes(committed), bytes(expected),
                         "favicon is out of date: run tools/make_icon.py --favicon, put the line in "
                         "src/template.html and rebuild")

    def test_the_png_reader_round_trips(self):
        w, h = 5, 3
        pixels = bytearray()
        for i in range(w * h):
            pixels += bytes((i * 17 % 256, i * 31 % 256, i * 7 % 256, 255 if i % 4 else 90))
        self.assertEqual(make_icon.read_png(make_icon.write_png(w, h, pixels)), (w, h, pixels))


# ---------------------------------------------------------------------------
# Bootstrap and installer
# ---------------------------------------------------------------------------

def load_bootstrap():
    path = os.path.join(ROOT, "Permit_Dashboard.pyw")
    spec = importlib.util.spec_from_loader(
        "permit_dashboard_bootstrap",
        importlib.machinery.SourceFileLoader("permit_dashboard_bootstrap", path))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class BootstrapTests(Base):

    def test_picks_the_version_current_txt_names_else_the_newest(self):
        boot = load_bootstrap()
        boot.ROOT = self.root
        self.assertIsNone(boot.pick_version_dir())
        self.install_local("5.9")
        self.install_local("5.10")
        la.set_current(self.root, "5.9")
        self.assertTrue(boot.pick_version_dir().endswith(os.path.join("versions", "5.9")))
        os.remove(os.path.join(self.root, "current.txt"))
        self.assertTrue(boot.pick_version_dir().endswith(os.path.join("versions", "5.10")))

    def test_is_plain_ascii_and_compiles(self):
        with open(os.path.join(ROOT, "Permit_Dashboard.pyw"), "rb") as fh:
            source = fh.read()
        source.decode("ascii")
        compile(source, "Permit_Dashboard.pyw", "exec")


class InstallerTests(Base):

    def make_source(self):
        src = os.path.join(self.tmp, "release")
        program, staging = write_release(src, make_release.read_version())
        for name, data in staging.items():
            with open(os.path.join(src, name), "wb") as fh:
                fh.write(data)
        return src

    def test_install_lays_out_the_app_and_is_repeatable(self):
        src = self.make_source()
        version = make_release.read_version()
        done = inst.install(src, self.root, shortcuts=False)
        self.assertEqual(done["version"], version)
        for name in ("Permit_Dashboard.pyw", "PermitDashboard.ico", la.SETTINGS_NAME, la.CURRENT_NAME):
            self.assertTrue(os.path.isfile(os.path.join(self.root, name)), name)
        self.assertEqual(la.current_version(self.root), version)
        self.assertTrue(la.is_valid_version_dir(os.path.join(self.root, "versions", version), version))
        inst.install(src, self.root, shortcuts=False)                 # again: no error, same result
        self.assertEqual(la.installed_versions(self.root), [version])

    def test_an_older_python_is_refused_before_anything_is_installed(self):
        with mock.patch.object(inst.sys, "version_info", (3, 13, 9, "final", 0)), \
                mock.patch.object(la, "show_message"), mock.patch("builtins.print"), \
                mock.patch.object(inst, "install") as install:
            self.assertEqual(inst.main(["--root", self.root, "--no-shortcut"]), 1)
        install.assert_not_called()
        self.assertFalse(os.path.exists(os.path.join(self.root, la.CURRENT_NAME)))

    def test_update_source_is_saved_and_read_back(self):
        src = self.make_source()
        inst.install(src, self.root, shortcuts=False, update_source="\\\\fileserver\\apps\\PermitDashboard")
        s = la.read_settings(self.root, os.path.join(self.root, "versions", make_release.read_version()))
        self.assertEqual(s["update_source"], "\\\\fileserver\\apps\\PermitDashboard")

    def test_an_existing_settings_file_is_not_overwritten_by_a_reinstall(self):
        src = self.make_source()
        inst.install(src, self.root, shortcuts=False, update_source="X:\\mine")
        inst.install(src, self.root, shortcuts=False)
        with open(os.path.join(self.root, la.SETTINGS_NAME)) as fh:
            self.assertIn("X:\\mine", fh.read())

    def test_incomplete_folder_gives_a_clear_error_and_installs_nothing(self):
        src = self.make_source()
        os.remove(os.path.join(src, "PermitDashboard.ico"))
        with self.assertRaises(inst.InstallError) as ctx:
            inst.install(src, self.root, shortcuts=False)
        self.assertIn("PermitDashboard.ico", str(ctx.exception))
        self.assertFalse(os.path.exists(os.path.join(self.root, "versions")))

    def test_a_damaged_installer_folder_changes_nothing_on_the_computer(self):
        src = self.make_source()
        inst.install(src, self.root, shortcuts=False, verify=False)
        before = {name: read_file(os.path.join(self.root, name), "rb")
                  for name in (la.CURRENT_NAME, "Permit_Dashboard.pyw", "PermitDashboard.ico")}
        for name in ("Permit_Dashboard.pyw", "PermitDashboard.ico", PAGE, "arrival_engine.py", la.CHECKS_NAME):
            with self.subTest(name):
                path = os.path.join(src, name)
                whole = read_file(path, "rb")
                cut(path, -20)
                with self.assertRaises(inst.InstallError) as ctx:
                    inst.install(src, self.root, shortcuts=False, verify=False)
                self.assertIn(name, str(ctx.exception))
                self.assertIn("opy the whole", str(ctx.exception))
                for kept, data in before.items():
                    self.assertEqual(read_file(os.path.join(self.root, kept), "rb"), data)
                write_file(path, whole, "wb")
        inst.install(src, self.root, shortcuts=False, verify=False)

    def test_uninstall_removes_the_folder_only_if_it_is_ours(self):
        src = self.make_source()
        inst.install(src, self.root, shortcuts=False)
        inst.uninstall(self.root)
        self.assertFalse(os.path.exists(self.root))
        other = os.path.join(self.tmp, "someone-elses-folder")
        os.makedirs(other)
        with open(os.path.join(other, "precious.txt"), "w") as fh:
            fh.write("keep")
        inst.uninstall(other)
        self.assertTrue(os.path.isfile(os.path.join(other, "precious.txt")))

    def test_a_failed_shortcut_does_not_fail_the_installation(self):
        src = self.make_source()
        with mock.patch.object(inst, "create_shortcuts", side_effect=inst.InstallError("PowerShell is restricted")):
            done = inst.install(src, self.root, shortcuts=True)
        self.assertIn("restricted", done["shortcut_problem"])
        self.assertEqual(done["shortcuts"], [])
        self.assertEqual(la.current_version(self.root), make_release.read_version())   # still installed
        # ...and the user is told how to open it anyway.
        with mock.patch.object(inst, "install", return_value=done), mock.patch.object(inst.launch_app, "show_message"):
            with mock.patch("builtins.print") as printed:
                code = inst.main(["--root", self.root, "--quiet"])
        self.assertEqual(code, 0)
        text = " ".join(str(c.args[0]) for c in printed.call_args_list)
        self.assertIn("Permit_Dashboard.pyw", text)
        self.assertIn("could not be created", text)

    def test_shortcut_target_prefers_the_python_launcher_so_upgrades_do_not_break_it(self):
        with mock.patch.object(inst.shutil, "which", return_value="C:\\Windows\\pyw.exe"):
            target, args = inst.shortcut_target(self.root)
        self.assertEqual(target, "C:\\Windows\\pyw.exe")
        self.assertEqual(args[0], "-3")
        self.assertTrue(args[1].endswith("Permit_Dashboard.pyw"))


# ---------------------------------------------------------------------------
# The deployment package and the documented test procedure
# ---------------------------------------------------------------------------

class DeploymentTests(Base):

    def setUp(self):
        super().setUp()
        self.share = os.path.join(self.tmp, "Plan Review Dashboard - Test")   # spaces and a hyphen, like the real one
        os.makedirs(self.share)

    def test_publish_with_installer_writes_the_share_layout(self):
        version, _target = publish_release.publish(self.share, with_installer=True,
                                                   update_source="F:\\Common\\Plan Review Dashboard - Test")
        self.assertEqual(sorted(os.listdir(self.share)), sorted(["latest.txt", version, "Install"]))
        installer = os.path.join(self.share, "Install")
        for name in ("Install_Dashboard.bat", "Uninstall_Dashboard.bat", "install_dashboard.py",
                     "Permit_Dashboard.pyw", "PermitDashboard.ico", "serve_dashboard.py", la.MANIFEST_NAME):
            self.assertTrue(os.path.isfile(os.path.join(installer, name)), name)
        with open(os.path.join(installer, "launcher_settings.ini"), "rb") as fh:
            ini = fh.read()
        self.assertIn(b"update_source = F:\\Common\\Plan Review Dashboard - Test\r\n", ini)
        # The path lives ONLY in the installer; a version folder stays location-free,
        # so the same version can be copied to the production folder unchanged.
        with open(os.path.join(self.share, version, "launcher_settings.ini"), "rb") as fh:
            self.assertNotIn(b"Common", fh.read())
        self.assertEqual(inst.template_update_source(os.path.join(installer, "launcher_settings.ini")),
                         "F:\\Common\\Plan Review Dashboard - Test")

    def test_a_test_version_is_a_labelled_copy_and_never_touches_the_checkout(self):
        real = make_release.read_version()
        version, target = publish_release.publish(self.share, test_version="9.9.1", make_live=False)
        self.assertEqual(version, "9.9.1")
        self.assertTrue(la.is_valid_version_dir(target, "9.9.1"))
        self.assertFalse(os.path.exists(os.path.join(self.share, "latest.txt")), "latest.txt must not move")
        self.assertEqual(make_release.read_version(), real)
        with self.assertRaises(SystemExit):
            publish_release.build("not-a-version")

    def test_installing_from_the_share_follows_the_share(self):
        version, _t = publish_release.publish(self.share, with_installer=True, update_source=self.share)
        done = inst.install(os.path.join(self.share, "Install"), self.root, shortcuts=False)
        self.assertEqual(done["version"], version)
        self.assertTrue(done["launch_ok"], done["launch_detail"])
        self.assertIn(version, done["updates"])
        self.assertIn(self.share, done["updates"])
        self.assertEqual(la.read_settings(self.root, os.path.join(self.root, "versions", version))["update_source"],
                         self.share)

    def test_installing_from_a_new_package_repoints_the_computer(self):
        # How testers move from the test folder to production.
        version, _t = publish_release.publish(self.share, with_installer=True, update_source="X:\\test")
        package = os.path.join(self.share, "Install")
        inst.install(package, self.root, shortcuts=False, verify=False)
        settings = os.path.join(self.root, la.SETTINGS_NAME)
        self.assertIn("X:\\test", read_file(settings))
        publish_release.write_installer(self.share, *publish_release.build()[1:], "Y:\\production")
        inst.install(package, self.root, shortcuts=False, verify=False)
        self.assertIn("Y:\\production", read_file(settings))
        self.assertNotIn("X:\\test", read_file(settings))
        # A package that names no folder leaves an existing choice alone.
        blank = os.path.join(self.tmp, "blank")
        write_release(blank, version)
        for name in inst.STAGING_FILES:
            write_file(os.path.join(blank, name), read_file(os.path.join(package, name), "rb"), "wb")
        inst.install(blank, self.root, shortcuts=False, verify=False)
        self.assertIn("Y:\\production", read_file(settings))

    def test_the_installer_never_freezes_release_defaults_on_a_computer(self):
        # 5.64: copying the whole launcher_settings.ini into settings.ini froze
        # that release's data-source defaults, so a later default never arrived.
        version, _t = publish_release.publish(self.share, with_installer=True, update_source="X:\\prod")
        package = os.path.join(self.share, "Install")
        os.makedirs(self.root, exist_ok=True)
        with open(os.path.join(self.root, la.SETTINGS_NAME), "w") as fh:
            fh.write("[launcher]\nupdate_source = X:\\old\nhistoric_source = report\n")
        inst.install(package, self.root, shortcuts=False, verify=False)
        text = read_file(os.path.join(self.root, la.SETTINGS_NAME))
        self.assertIn("update_source = X:\\prod", text)
        self.assertNotIn("X:\\old", text)
        self.assertIn("historic_source = report", text)          # this computer's own choice stays
        self.assertNotIn("active_workflow_source", text)         # the release's default is not copied
        self.assertNotIn("window_size", text)

    def test_installer_says_plainly_when_the_update_folder_cannot_be_read(self):
        self.install_local("5.1")
        with open(os.path.join(self.root, la.SETTINGS_NAME), "w") as fh:
            fh.write("[launcher]\nupdate_source = %s\n" % os.path.join(self.tmp, "no such folder"))
        text = inst.update_status(self.root, "5.1")
        self.assertIn("WARNING", text)
        self.assertIn("no such folder", text)
        with open(os.path.join(self.root, la.SETTINGS_NAME), "w") as fh:
            fh.write("[launcher]\nupdate_source =\n")
        self.assertIn("OFF", inst.update_status(self.root, "5.1"))

    def test_the_shortcut_command_is_test_run_by_the_installer(self):
        self.install_local("5.1")
        shutil_copy = __import__("shutil").copyfile
        shutil_copy(os.path.join(ROOT, "Permit_Dashboard.pyw"), os.path.join(self.root, "Permit_Dashboard.pyw"))
        self.assertEqual(inst.verify_launch(self.root), (True, "exit code 0"))
        with mock.patch.object(inst, "shortcut_target", return_value=(sys.executable, ["-c", "import sys; sys.exit(7)"])):
            self.assertEqual(inst.verify_launch(self.root), (False, "exit code 7"))
        with mock.patch.object(inst, "shortcut_target", return_value=(os.path.join(self.tmp, "no-such.exe"), [])):
            ok, detail = inst.verify_launch(self.root)
        self.assertFalse(ok)
        self.assertIn("FileNotFoundError", detail)

    def test_bootstrap_check_flag_starts_nothing_and_reports(self):
        self.install_local("5.1")
        script = os.path.join(self.root, "Permit_Dashboard.pyw")
        __import__("shutil").copyfile(os.path.join(ROOT, "Permit_Dashboard.pyw"), script)
        run = lambda env=None: subprocess.run([sys.executable, script, "--check"], timeout=60,  # noqa: E731
                                              env=dict(os.environ, **(env or {})), capture_output=True)
        self.assertEqual(run().returncode, 0)
        self.assertEqual(run({"PERMIT_DASH_PORT": "abc"}).returncode, 1)         # a bad setting is caught here
        empty = os.path.join(self.tmp, "empty-root")
        os.makedirs(empty)
        __import__("shutil").copyfile(script, os.path.join(empty, "Permit_Dashboard.pyw"))
        # Nothing installed: fails at once and silently. (On Windows this once showed a
        # modal dialog that nobody could click, so the installer hung until its timeout.)
        started = time.monotonic()
        self.assertEqual(subprocess.run([sys.executable, os.path.join(empty, "Permit_Dashboard.pyw"), "--check"],
                                        timeout=20, capture_output=True).returncode, 1)
        self.assertLess(time.monotonic() - started, 15)

    def test_the_bootstrap_shows_a_dialog_normally_but_never_while_checking(self):
        import ctypes
        boot = load_bootstrap()
        fake = mock.MagicMock()
        with mock.patch.object(ctypes, "windll", fake, create=True):
            with mock.patch.object(sys, "argv", ["Permit_Dashboard.pyw", "--check"]):
                self.assertEqual(boot.fail("the files are missing"), 1)
            fake.user32.MessageBoxW.assert_not_called()
            with mock.patch.object(sys, "argv", ["Permit_Dashboard.pyw"]):
                self.assertEqual(boot.fail("the files are missing"), 1)
            fake.user32.MessageBoxW.assert_called_once()                  # a double-click still tells the user

    def test_package_layout_and_instructions(self):
        out = os.path.join(self.tmp, "package")
        shown = "F:\\Common\\Kyle\\Plan Review Dashboard - Test"
        version, test_version, folder = stage_deployment.stage(shown, out)
        self.assertEqual(test_version, version + ".1")
        self.assertEqual(sorted(os.listdir(folder)), ["1_COPY_TO_SHARE", "2_OPTIONAL_UPDATE_TEST",
                                                      "README_START_HERE.txt", "TESTER_CHECKLIST.txt"])
        self.assertEqual(sorted(os.listdir(os.path.join(folder, "1_COPY_TO_SHARE"))),
                         sorted(["Install", "latest.txt", version]))
        self.assertEqual(os.listdir(os.path.join(folder, "2_OPTIONAL_UPDATE_TEST")), [test_version])
        for name in stage_deployment.TEMPLATES:
            with open(os.path.join(folder, name), "rb") as fh:
                data = fh.read()
            text = data.decode("utf-8")
            self.assertNotRegex(text, r"\{[A-Z_]+\}", name + " has an unfilled placeholder")
            self.assertIn(shown, text)
            self.assertIn(version, text)
            self.assertEqual(data.count(b"\n"), data.count(b"\r\n"), name + " should be CRLF for Notepad")
        zip_path = stage_deployment.zip_folder(folder)
        with zipfile.ZipFile(zip_path) as archive:
            names = archive.namelist()
            self.assertIsNone(archive.testzip())
        base = os.path.basename(folder)
        for expected in ("README_START_HERE.txt", "1_COPY_TO_SHARE/latest.txt",
                         "1_COPY_TO_SHARE/Install/Install_Dashboard.bat",
                         "2_OPTIONAL_UPDATE_TEST/%s/serve_dashboard.py" % test_version):
            self.assertIn("%s/%s" % (base, expected), names)

    def test_update_source_must_be_a_plain_path(self):
        for bad in ("", "  ", '"F:\\x"', "F:\\x\nINJECTED = 1"):
            with self.assertRaises(SystemExit, msg=repr(bad)):
                stage_deployment.check_source(bad)

    def test_the_documented_test_procedure_works_start_to_finish(self):
        # Exactly what README_START_HERE.txt tells the administrator and testers to do.
        out = os.path.join(self.tmp, "package")
        version, test_version, folder = stage_deployment.stage(self.share, out)
        shutil = __import__("shutil")
        # Part 1: copy the CONTENTS of 1_COPY_TO_SHARE onto the share.
        for name in os.listdir(os.path.join(folder, "1_COPY_TO_SHARE")):
            src = os.path.join(folder, "1_COPY_TO_SHARE", name)
            (shutil.copytree if os.path.isdir(src) else shutil.copyfile)(src, os.path.join(self.share, name))
        # Part 2: a tester double-clicks Install_Dashboard.bat on the share.
        done = inst.install(os.path.join(self.share, "Install"), self.root, shortcuts=False)
        self.assertEqual((done["version"], done["launch_ok"]), (version, True))
        self.assertIn("publishes version " + version, done["updates"])
        settings = lambda: la.read_settings(self.root, os.path.join(self.root, "versions", la.current_version(self.root)))  # noqa: E731
        self.assertIsNone(la.check_for_update(self.root, settings(), version))       # nothing to do yet
        # Part 4 step 1: copy the test version next to it. Nothing changes for anyone.
        shutil.copytree(os.path.join(folder, "2_OPTIONAL_UPDATE_TEST", test_version),
                        os.path.join(self.share, test_version))
        self.assertIsNone(la.check_for_update(self.root, settings(), version))
        # Step 2: edit latest.txt. Step 3: open the shortcut -> it updates.
        with open(os.path.join(self.share, "latest.txt"), "w") as fh:
            fh.write(test_version + "\n")
        self.assertEqual(la.check_for_update(self.root, settings(), version), test_version)
        self.assertEqual(la.current_version(self.root), test_version)
        # Step 4: roll back by editing latest.txt again.
        with open(os.path.join(self.share, "latest.txt"), "w") as fh:
            fh.write(version + "\n")
        self.assertEqual(la.check_for_update(self.root, settings(), test_version), version)
        self.assertEqual(la.current_version(self.root), version)
        # Part 5: the same package moves to production by changing ONE line.
        production = os.path.join(self.tmp, "Plan Review Dashboard")
        shutil.copytree(self.share, production)
        ini = os.path.join(production, "Install", "launcher_settings.ini")
        text = read_file(ini, newline="").replace(self.share, production)
        write_file(ini, text, newline="")
        inst.install(os.path.join(production, "Install"), self.root, shortcuts=False)
        self.assertEqual(settings()["update_source"], production)


class NoConsoleTests(unittest.TestCase):
    """pythonw starts the app with no standard streams at all (they are None).
    launch_app gives them somewhere harmless to write before anything else."""

    # Runs in its own process: the streams are gone BEFORE launch_app is
    # imported, and the dialog fails, so show_message must fall back to them.
    # No real dialog can open. os.write reports through the pipe itself.
    CHILD = """
import os, sys, traceback
sys.path.insert(0, sys.argv[1])
sys.stdout = sys.stderr = None
try:
    import launch_app
    def no_dialog(*_args):
        raise OSError("no dialog")
    class Fake: pass
    Fake.windll = Fake.user32 = Fake
    Fake.MessageBoxW = no_dialog
    launch_app.ctypes = Fake
    sys.platform = "win32"
    launch_app.show_message("Synthetic message")
    sys.stdout.write("a stray write\\n")    # print() is silent when stdout is None
except BaseException:
    os.write(1, traceback.format_exc().encode())
    os._exit(1)
os.write(1, b"fine")
os._exit(0)
"""

    def start(self, folder):
        return subprocess.run([sys.executable, "-B", "-c", self.CHILD, folder], cwd=folder,
                              capture_output=True, text=True, timeout=60)

    def test_the_app_starts_and_reports_with_no_standard_streams(self):
        done = self.start(ROOT)
        self.assertEqual((done.returncode, done.stdout), (0, "fine"))

    def test_without_either_stand_in_stream_it_fails(self):
        # A copy of the modules that leaves out one stream, then both.
        loop = 'for _stream in ("stdout", "stderr"):'
        self.assertEqual(read_file(os.path.join(ROOT, "launch_app.py"), encoding="utf-8").count(loop), 1,
                         "launch_app.py's stand-in loop reads differently now; update `loop` in this test to match it")
        for left_out, streams, failed_in in (("stdout", '("stderr",)', "sys.stdout.write"),
                                             ("stderr", '("stdout",)', "sys.stderr.write"),
                                             ("both", "()", "sys.stderr.write")):
            with self.subTest(left_out=left_out), tempfile.TemporaryDirectory() as folder:
                for name in os.listdir(ROOT):
                    if name.endswith(".py"):
                        text = read_file(os.path.join(ROOT, name), encoding="utf-8")
                        if name == "launch_app.py":
                            text = text.replace(loop, "for _stream in %s:" % streams)
                        write_file(os.path.join(folder, name), text, encoding="utf-8")
                done = self.start(folder)
                self.assertEqual(done.returncode, 1, done.stdout)
                self.assertIn("'NoneType' object has no attribute 'write'", done.stdout)
                self.assertIn(failed_in, done.stdout)


    # The shortcut's own file, as pythonw starts it: its code runs before
    # launch_app gives the streams a stand-in, so it may not write at all.
    SHORTCUT = """
import os, runpy, sys, traceback
script = sys.argv[1]
sys.argv = [script, "--check"]
sys.stdout = sys.stderr = None
try:
    runpy.run_path(script, run_name="__main__")
    code = "it never ended"
except SystemExit as end:
    code = end.code
except BaseException:
    code = traceback.format_exc()
os.write(1, str(code).encode())
os._exit(0)
"""

    def test_the_shortcut_file_starts_with_no_standard_streams(self):
        source = read_file(os.path.join(ROOT, "Permit_Dashboard.pyw"), encoding="utf-8")
        stray = 'sys.stderr.write("a stray write")\n'
        hand_over = "        import launch_app\n"
        self.assertEqual(source.count(hand_over), 1, "the shortcut hands over differently now; update this test to match it")
        version = la.sd.VERSION
        with tempfile.TemporaryDirectory() as root:
            program = os.path.join(root, "versions", version)
            os.makedirs(program)
            for name in os.listdir(ROOT):
                if name.endswith(".py") or name == "Permit_Review_Dashboard.html":
                    shutil.copyfile(os.path.join(ROOT, name), os.path.join(program, name))
            write_file(os.path.join(root, "current.txt"), version + "\n", encoding="utf-8")
            script = os.path.join(root, "Permit_Dashboard.pyw")
            for title, text, fine in (
                    ("as it ships", source, True),
                    ("a write at the top", source.replace("\nimport sys\n", "\nimport sys\n" + stray, 1), False),
                    ("a write before launch_app", source.replace(hand_over, "        " + stray + hand_over), False)):
                with self.subTest(title):
                    self.assertEqual(text == source, fine)
                    write_file(script, text, encoding="utf-8")
                    done = subprocess.run([sys.executable, "-B", "-c", self.SHORTCUT, script], cwd=root,
                                          capture_output=True, text=True, timeout=60)
                    self.assertEqual(done.stdout == "0", fine, done.stdout + done.stderr)


@unittest.skipUnless(sys.platform == "win32", "a real .lnk can only be made and read on Windows")
class WindowsShortcutTests(Base):

    def read_back(self, path):
        script = ("$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:PD_LNK);"
                  "[Console]::Out.WriteLine($s.TargetPath);[Console]::Out.WriteLine($s.Arguments);"
                  "[Console]::Out.WriteLine($s.IconLocation);[Console]::Out.WriteLine($s.WorkingDirectory)")
        out = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                             env=dict(os.environ, PD_LNK=path), capture_output=True, text=True, timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        return out.stdout.splitlines()

    def test_creates_a_working_shortcut_and_removes_it(self):
        desktop = os.path.join(self.tmp, "Desktop")
        created = inst.create_shortcuts(self.root, dirs=(desktop,))
        self.assertEqual(len(created), 1)
        lnk = created[0]
        self.assertTrue(os.path.isfile(lnk), lnk)
        target, arguments, icon, workdir = self.read_back(lnk)
        self.assertRegex(os.path.basename(target).lower(), r"^pythonw?\.exe$|^pyw\.exe$|^pythonw\.exe$")
        self.assertIn("Permit_Dashboard.pyw", arguments)
        self.assertTrue(icon.lower().startswith(os.path.join(self.root, "PermitDashboard.ico").lower()))
        self.assertEqual(os.path.normcase(workdir), os.path.normcase(self.root))
        removed = inst.remove_shortcuts(dirs=(desktop,))
        self.assertEqual(len(removed), 1)
        self.assertFalse(os.path.exists(lnk))

    def test_a_path_with_quotes_and_spaces_survives(self):
        weird = os.path.join(self.tmp, "A folder with 'quotes' & spaces")
        os.makedirs(weird)
        created = inst.create_shortcuts(weird, dirs=(os.path.join(self.tmp, "D"),))
        self.assertIn("Permit_Dashboard.pyw", self.read_back(created[0])[1])



class ActiveReleaseSafetyTests(Base):
    def test_active_release_is_retained_until_all_leases_close(self):
        for version in ('5.33', '5.34', '5.35'):
            self.install_local(version)
        page = os.path.join(self.root, 'versions', '5.33', 'Permit_Review_Dashboard.html')
        with la.FileLease(self.root, 'version-5.33'):
            with la.FileLease(self.root, 'version-5.33'):
                la.prune_versions(self.root)
                self.assertTrue(os.path.isfile(page))
            la.prune_versions(self.root)
            self.assertTrue(os.path.isfile(page))
        la.prune_versions(self.root)
        self.assertFalse(os.path.exists(page))

    def test_cleanup_never_deletes_an_unleased_legacy_release(self):
        for version in ('5.31', '5.34', '5.35'):
            self.install_local(version)
        la.prune_versions(self.root)
        self.assertTrue(os.path.isfile(os.path.join(self.root, 'versions', '5.31', 'Permit_Review_Dashboard.html')))

    def test_healthy_code_is_never_replaced_in_place(self):
        self.install_local('5.33')
        source = os.path.join(self.tmp, 'src-5.33')
        installed = os.path.join(self.root, 'versions', '5.33', 'Permit_Review_Dashboard.html')
        original = read_file(installed, encoding="utf-8")
        with open(os.path.join(source, 'Permit_Review_Dashboard.html'), 'w') as fh:
            fh.write('changed code without a version bump')
        with la.FileLease(self.root, 'version-5.33'):
            with self.assertRaises(ValueError):
                la.install_version(source, self.root, '5.33')
        self.assertEqual(read_file(installed, encoding="utf-8"), original)

    def test_bootstrap_skips_damaged_current_release(self):
        self.install_local('5.33')
        self.install_local('5.34')
        os.unlink(os.path.join(self.root, 'versions', '5.34', 'Permit_Review_Dashboard.html'))
        boot = load_bootstrap()
        with mock.patch.object(boot, 'ROOT', self.root):
            self.assertEqual(os.path.basename(boot.pick_version_dir()), '5.33')

if __name__ == "__main__":
    unittest.main()
