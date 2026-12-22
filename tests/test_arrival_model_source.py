"""Reading the model pack from the share, and the last-good copy (IA2b groundwork).

Plan R-MP-2..R-MP-5, R-MP-9 and R-SV-2. Everything here uses temporary
folders and the synthetic fixture pack; no share, no real pack.
"""

import no_city; no_city.on()  # no test may reach a city server
import hashlib
import json
import os
import shutil
import tempfile
import threading
import unittest
from unittest import mock

import arrival_model

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIXTURES = os.path.join(ROOT, "tests", "fixtures", "arrival")


def fixture_bytes(name="pack_main.json"):
    with open(os.path.join(FIXTURES, name), "rb") as f:
        return f.read()


def published_name(data):
    return "arrival_model_v10_20261212_%s.json" % hashlib.sha256(data).hexdigest()[:12]


def publish(folder, data, name=None, pointer=True, sidecar=None):
    """Lay out a share the way the model lab's publish step does."""
    name = name or published_name(data)
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, name), "wb") as f:
        f.write(data)
    with open(os.path.join(folder, name + ".sha256"), "w", encoding="ascii", newline="\n") as f:
        f.write(sidecar if sidecar is not None else "%s  %s\n" % (hashlib.sha256(data).hexdigest(), name))
    if pointer:
        with open(os.path.join(folder, arrival_model.POINTER_NAME), "w", encoding="ascii") as f:
            f.write(name + "\n")
    return name


def changed_pack(change):
    pack = json.loads(fixture_bytes().decode("utf-8"))
    change(pack)
    return json.dumps(pack, sort_keys=True, allow_nan=False).encode("utf-8")


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class SourceTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.share = os.path.join(self.tmp, "share", "arrival_model")
        self.local = os.path.join(self.tmp, "local", "arrival_model")
        self.clock = Clock()

    def source(self, **kw):
        kw.setdefault("clock", self.clock)
        return arrival_model.PackSource(self.share, self.local, **kw)


class PointerTests(unittest.TestCase):
    def test_pointer_names_exactly_one_pack_basename(self):
        good = b"arrival_model_v10_20261212_0123456789ab.json\r\n"
        self.assertEqual(arrival_model.read_pointer(good), "arrival_model_v10_20261212_0123456789ab.json")
        for bad in (b"", b"../arrival_model_v10_20261212_0123456789ab.json",
                    b"C:\\\\arrival_model_v10_20261212_0123456789ab.json",
                    b"\\\\\\\\server\\\\arrival_model_v10_20261212_0123456789ab.json",
                    b"sub/arrival_model_v10_20261212_0123456789ab.json",
                    b"arrival_model_v10_20261212_0123456789ab.json\narrival_model_v11_20261212_0123456789ab.json",
                    b"model.json", b"arrival_model_v10_20261212_0123456789AB.json",
                    b"\xff\xfe", b"x" * 400):
            with self.assertRaises(arrival_model.PackError) as ctx:
                arrival_model.read_pointer(bad)
            self.assertEqual(ctx.exception.category, "pointer")


class ShareTests(SourceTestCase):
    def test_a_good_share_is_used_and_saved_as_last_good(self):
        data = fixture_bytes()
        name = publish(self.share, data)
        state = self.source().current()
        self.assertEqual(state["origin"], "share")
        self.assertIsNone(state["category"])
        self.assertEqual(state["name"], name)
        self.assertEqual(state["identity"]["sha256"], hashlib.sha256(data).hexdigest())
        saved = arrival_model.load_last_good(self.local)
        self.assertEqual(saved[0], name)
        self.assertEqual(saved[2], data)

    def test_missing_share_without_last_good_has_no_pack(self):
        state = self.source().current()
        self.assertIsNone(state["pack"])
        self.assertIsNone(state["origin"])
        self.assertEqual(state["category"], "unreachable")

    def test_not_configured_still_uses_last_good(self):
        data = fixture_bytes()
        publish(self.share, data)
        self.source().current()
        state = arrival_model.PackSource("", self.local, clock=self.clock).current()
        self.assertEqual((state["origin"], state["category"]), ("last_good", "not_configured"))

    def check_falls_back(self, category, damage):
        good = fixture_bytes()
        publish(self.share, good)
        self.source().current()            # saves last good
        damage()
        state = self.source().current()
        self.assertEqual(state["origin"], "last_good")
        self.assertEqual(state["category"], category)
        self.assertEqual(state["data"], good)
        # The bad share never replaced the saved copy.
        self.assertEqual(arrival_model.load_last_good(self.local)[2], good)

    def test_unreachable_share_falls_back(self):
        self.check_falls_back("unreachable", lambda: shutil.rmtree(self.share))

    def test_bad_pointer_falls_back(self):
        def damage():
            with open(os.path.join(self.share, "current.txt"), "w") as f:
                f.write("../../etc/passwd\n")
        self.check_falls_back("pointer", damage)

    def test_wrong_checksum_falls_back(self):
        def damage():
            data = changed_pack(lambda p: p.update(model_version="v11"))
            publish(self.share, data, sidecar="%s  %s\n" % ("0" * 64, published_name(data)))
        self.check_falls_back("checksum", damage)

    def test_incompatible_pack_falls_back(self):
        self.check_falls_back("incompatible", lambda: publish(
            self.share, changed_pack(lambda p: p.update(engine_contract="arrival-engine-v2"))))

    def test_invalid_pack_falls_back(self):
        self.check_falls_back("invalid", lambda: publish(
            self.share, changed_pack(lambda p: p["globals"].update(gTm="12"))))

    def test_oversized_pack_falls_back_without_reading_it_all(self):
        def damage():
            publish(self.share, b" " * (arrival_model.arrival_street_model.MAX_BYTES + 10))
        self.check_falls_back("too_large", damage)

    def test_a_newer_good_pack_replaces_last_good(self):
        publish(self.share, fixture_bytes())
        self.source().current()
        newer = changed_pack(lambda p: p.update(model_version="v11"))
        name = publish(self.share, newer)
        state = self.source().current()
        self.assertEqual((state["origin"], state["name"]), ("share", name))
        self.assertEqual(arrival_model.load_last_good(self.local)[2], newer)

    def test_legacy_cache_is_read_and_migrated_after_a_good_share_read(self):
        data = fixture_bytes()
        name = publish(self.share, data)
        os.makedirs(self.local)
        sidecar = "%s  %s\n" % (hashlib.sha256(data).hexdigest(), name)
        with open(os.path.join(self.local, arrival_model.LAST_GOOD_PACK), "wb") as f:
            f.write(data)
        with open(os.path.join(self.local, arrival_model.LAST_GOOD_META), "w") as f:
            json.dump({"name": name, "sha256": hashlib.sha256(data).hexdigest(), "sidecar": sidecar}, f)
        self.assertEqual(arrival_model.load_last_good(self.local)[2], data)
        self.source().current()
        self.assertTrue(os.path.isfile(os.path.join(self.local, arrival_model.LAST_GOOD_BUNDLE)))
        os.remove(os.path.join(self.local, arrival_model.LAST_GOOD_META))
        self.assertEqual(arrival_model.load_last_good(self.local)[2], data)

    def test_damaged_last_good_is_not_used(self):
        publish(self.share, fixture_bytes())
        self.source().current()
        with open(os.path.join(self.local, arrival_model.LAST_GOOD_BUNDLE), "r+b") as f:
            f.write(b"X")
        self.assertIsNone(arrival_model.load_last_good(self.local))
        shutil.rmtree(self.share)
        state = self.source().current()
        self.assertIsNone(state["pack"])
        self.assertEqual(state["category"], "unreachable")

    def test_unwritable_last_good_still_serves_the_share(self):
        publish(self.share, fixture_bytes())
        os.makedirs(os.path.dirname(self.local), exist_ok=True)
        with open(self.local, "w") as f:      # a file where the folder should be
            f.write("x")
        state = self.source().current()
        self.assertEqual((state["origin"], state["category"]), ("share", "last_good_unwritable"))

    def test_interrupted_save_leaves_the_old_copy_usable(self):
        publish(self.share, fixture_bytes())
        self.source().current()
        newer = changed_pack(lambda p: p.update(model_version="v11"))
        calls = []

        def fail_on_replace(src, dest):
            calls.append(dest)
            raise OSError("disk full")
        with mock.patch.object(arrival_model.os, "replace", side_effect=fail_on_replace):
            with self.assertRaises(OSError):
                arrival_model.save_last_good(self.local, published_name(newer), newer,
                                             "%s  %s\n" % (hashlib.sha256(newer).hexdigest(), published_name(newer)))
        # A failed commit of the single bundle leaves the old pack and
        # provenance together, usable on restart without the share.
        self.assertEqual(arrival_model.load_last_good(self.local)[2], fixture_bytes())
        self.assertEqual(len(calls), 1)
        self.assertEqual([n for n in os.listdir(self.local) if n.endswith(".tmp")], [])


class RecheckTests(SourceTestCase):
    def counting_reader(self, results):
        calls = []

        def reader(folder):
            calls.append(folder)
            return results(len(calls))
        return reader, calls

    def test_share_is_read_at_most_once_per_interval(self):
        data = fixture_bytes()
        name = publish(self.share, data)
        reader, calls = self.counting_reader(lambda n: arrival_model.read_share(self.share))
        src = self.source(reader=reader)
        src.current()
        src.current()
        self.clock.now += arrival_model.RECHECK_SECONDS - 1
        src.current()
        self.assertEqual(len(calls), 1)
        self.clock.now += 2
        src.current()
        self.assertEqual(len(calls), 2)
        src.current(refresh=True)
        self.assertEqual(len(calls), 3)
        self.assertEqual(src.current()["name"], name)

    def test_a_hung_share_costs_one_thread_and_serves_last_good(self):
        data = fixture_bytes()
        publish(self.share, data)
        self.source().current()                    # last good saved
        release = threading.Event()
        started = []

        def hung(folder):
            started.append(folder)
            release.wait(5)
            return arrival_model.read_share(folder)
        src = self.source(reader=hung, deadline=0.05)
        first = src.current()
        self.assertEqual((first["origin"], first["category"]), ("last_good", "timeout"))
        for _ in range(5):
            again = src.current(refresh=True)
            self.assertEqual(again["category"], "timeout")
        self.assertEqual(len(started), 1)          # single flight: no thread per request
        release.set()
        src._worker.join(2)
        done = src.current()
        self.assertEqual((done["origin"], done["category"]), ("share", None))

    def test_concurrent_callers_share_one_read(self):
        publish(self.share, fixture_bytes())
        gate = threading.Event()
        reader, calls = self.counting_reader(lambda n: (gate.wait(2), arrival_model.read_share(self.share))[1])
        src = self.source(reader=reader, deadline=2)
        results = []
        threads = [threading.Thread(target=lambda: results.append(src.current())) for _ in range(6)]
        for t in threads:
            t.start()
        gate.set()
        for t in threads:
            t.join(3)
        self.assertEqual(len(calls), 1)
        self.assertEqual({r["origin"] for r in results}, {"share"})

    def test_an_unexpected_reader_failure_is_a_category_not_a_crash(self):
        def broken(folder):
            raise RuntimeError("secret path \\\\server\\share")
        state = self.source(reader=broken).current()
        self.assertEqual(state["category"], "invalid")
        self.assertIsNone(state["pack"])


class StatusTests(SourceTestCase):
    def test_unknown_calibration_date_is_reported_without_crashing(self):
        data = changed_pack(lambda p: p["provenance"].update(calibrated_through=None))
        publish(self.share, data)
        status = self.source().status("2026-12-12")
        self.assertTrue(status["available"])
        self.assertIsNone(status["stale"])
        self.assertIsNone(status["calibration_age_days"])

    def test_impossible_calendar_values_are_not_accepted(self):
        for key, value in (("calibrated_through", "2026-02-31"),
                           ("drift_target_date", "2026-13-01"),
                           ("exported_at", "2026-12-12T99:00:00Z")):
            with self.subTest(key=key), self.assertRaises(arrival_model.PackError):
                data = changed_pack(lambda p: p["provenance"].update({key: value}))
                arrival_model.parse_pack_bytes(data)

    def test_status_is_safe_and_reports_identity_and_staleness(self):
        data = fixture_bytes()
        publish(self.share, data)
        src = self.source()
        fresh = src.status("2026-12-12")
        self.assertTrue(fresh["available"])
        self.assertEqual(fresh["origin"], "share")
        self.assertEqual(fresh["model"]["short_hash"], hashlib.sha256(data).hexdigest()[:12])
        self.assertEqual(fresh["calibration_age_days"], 12)
        self.assertFalse(fresh["stale"])
        self.assertTrue(src.status("2026-12-22")["stale"])     # 22 days > 21
        self.assertFalse(src.status("2026-12-21")["stale"])    # 21 days is not over
        text = json.dumps(fresh)
        for secret in (self.tmp, "share", "arrival_model_v10", "geocodes", "BIZAA"):
            self.assertNotIn(secret, text.replace('"origin": "share"', ""))
        self.assertEqual(set(fresh["supported"]), {"engine_contracts", "normalization_contracts"})

    def test_status_without_a_pack(self):
        out = self.source().status("2026-12-12")
        self.assertFalse(out["available"])
        self.assertEqual(out["category"], "unreachable")
        self.assertIsNone(out["model"])
        self.assertIsNone(out["stale"])


if __name__ == "__main__":
    unittest.main()
