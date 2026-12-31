"""7.94 (D-136): each person's last check in a folder of the office. Nothing
but record numbers and short codes may get in, two computers never undo each
other's save, and a folder that is off or away changes nothing."""
import no_city; no_city.on()  # no test may reach a city server
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import launch_app as la  # noqa: E402
import serve_dashboard as sd  # noqa: E402


def one(state="BLD-REVIEW~Needs Review~a1~~", **change):
    return dict({"view": "plan", "at": "2099-01-05T15:00:00.000Z,2099-01-05T15:00:01.000Z", "via": "database/live/live,//",
                 "rules": "2.1a2b3c", "seen": "2099-01-05T15:00:00.000Z", "last": "2099-01-05T15:00:00.000Z", "n": {"BLDNRC-2099-00001": state}}, **change)


class LastCheck(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = os.path.join(tmp.name, "last")
        os.mkdir(self.folder)
        self.addCleanup(sd.set_last_check_folder, "")
        env = mock.patch.dict(os.environ, {"USERNAME": "ptest", "USERDOMAIN": "EXAMPLE"})
        env.start()
        self.addCleanup(env.stop)
        self.assertTrue(sd.set_last_check_folder(self.folder))

    def save(self, rev, *lists):
        return sd.last_check_answer(json.dumps({"rev": rev, "lists": list(lists)}).encode())

    def test_off_until_a_folder_is_named(self):
        with tempfile.TemporaryDirectory() as root:
            self.assertEqual(la.read_settings(root, ROOT)["last_check_folder"], "")
        sd.set_last_check_folder("")
        self.assertEqual(sd.last_check_answer(), (200, {"state": "off"}))
        self.assertEqual(self.save("", one()), (200, {"state": "off"}))
        self.assertEqual(os.listdir(self.folder), [])

    def test_never_the_update_folder(self):
        base = os.path.dirname(self.folder)
        for folder, source in ((base, base), (self.folder, base), (base, self.folder), ("relative", "")):
            self.assertFalse(sd.set_last_check_folder(folder, source), folder)
            self.assertEqual(sd.LAST_CHECK_FOLDER, "")
        self.assertTrue(sd.set_last_check_folder(self.folder, self.folder + "2"))
        # Under another name the paths say nothing; the update folder's own file does.
        with open(os.path.join(base, "latest.txt"), "w", encoding="utf-8") as fh:
            fh.write("7.94")
        for _ in range(2):
            with self.assertLogs("permit_dashboard", "WARNING"):
                self.assertEqual(self.save("", one())[0], 503)
            sd._last_check_away[0] = None
        self.assertEqual(os.listdir(self.folder), [])
        os.remove(os.path.join(base, "latest.txt"))
        with self.assertLogs("permit_dashboard", "WARNING") as logged:
            la.apply_data_sources({"last_check_folder": self.folder, "update_source": base})
        self.assertNotIn(base, "".join(logged.output))
        self.assertEqual(sd.LAST_CHECK_FOLDER, "")

    def test_a_file_for_each_person_that_names_nobody(self):
        self.assertEqual(self.save("", one())[0], 200)
        with mock.patch.dict(os.environ, {"USERNAME": "stest"}):
            self.assertEqual(sd.last_check_answer(), (200, {"state": "ok", "rev": "", "id": "", "lists": []}))
            self.assertEqual(self.save("", one("other"))[0], 200)
        with mock.patch.dict(os.environ, {"USERNAME": "PTest", "USERDOMAIN": "example"}):     # Windows does not tell them apart
            self.assertEqual(sd.last_check_answer()[1]["lists"], [one()])
        names = os.listdir(self.folder)
        self.assertEqual(len(names), 2)
        for name in names:
            self.assertRegex(name, r"^[0-9a-f]{32}\.json$")
        # The service answers for everybody, and nobody signed in is nobody.
        with mock.patch.object(sd, "RUNNING_AS", "service"):
            self.assertEqual(sd.last_check_answer()[1], {"state": "off"})
        with mock.patch.dict(os.environ, {"USERNAME": ""}):
            self.assertEqual(sd.last_check_answer()[1], {"state": "off"})

    def test_a_save_from_an_older_copy_is_refused(self):
        code, first = self.save("", one("a"))
        self.assertEqual(code, 200)
        self.assertEqual(sd.last_check_answer()[1], {"state": "ok", "rev": first["rev"], "id": first["id"], "lists": [one("a")]})
        self.assertEqual(self.save("", one("b")), (409, {"state": "changed"}))
        self.assertEqual(self.save(first["rev"], one("b"))[1]["id"], first["id"], "the same file")
        self.assertEqual(self.save(first["rev"], one("c")), (409, {"state": "changed"}))
        self.assertEqual(sd.last_check_answer()[1]["lists"], [one("b")])
        os.remove(sd.last_check_file())
        self.assertNotEqual(self.save("", one())[1]["id"], first["id"], "another file")
        self.assertEqual(len(os.listdir(self.folder)), 1, "no lock or half-written copy stays")

    def test_of_many_saves_at_once_one_is_kept(self):
        path, results = sd.last_check_file(), []
        go = threading.Barrier(8)

        def save(i):
            go.wait()
            results.append(sd._last_check_write(path, "", [one("s%d" % i)]))
        threads = [threading.Thread(target=save, args=(i,)) for i in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len(results), 8, "a refused save is an answer, not an error")
        kept = [r for r in results if r]
        self.assertEqual(len(kept), 1)
        self.assertEqual(sd.last_check_answer()[1]["rev"], kept[0][0])
        self.assertEqual(len(os.listdir(self.folder)), 1)

    def test_a_lock_left_behind_is_given_up_after_a_while(self):
        lock = sd.last_check_file() + ".lock"
        open(lock, "w").close()
        self.assertEqual(self.save("", one())[0], 409)
        self.assertTrue(os.path.exists(lock))
        old = os.stat(lock).st_mtime - 2 * sd.LAST_CHECK_LOCK_SECONDS
        os.utime(lock, (old, old))
        self.assertEqual(self.save("", one())[0], 409)
        left, new = sd.last_check_file() + ".A.tmp", sd.last_check_file() + ".B.tmp"
        for name in (left, new, os.path.join(self.folder, "other.tmp")):
            open(name, "w").close()
        for name in (left, os.path.join(self.folder, "other.tmp")):
            os.utime(name, (old - 7200, old - 7200))
        self.assertEqual(self.save("", one())[0], 200)
        self.assertEqual([os.path.exists(left), os.path.exists(new), len(os.listdir(self.folder))], [False, True, 3])

    def test_only_record_numbers_and_codes_are_kept(self):
        bad = [one(note="x"), one(view="../x"), one(view="Plan1"), one(at="yesterday"), one(rules="a b"), one(n=[]),
               one("person@example.com"), one("a\nb"), one("x" * 601), one(5), one(n={"": "a"}), one(n={"x" * 61: "a"}),
               {k: v for k, v in one().items() if k != "seen"}, "text", None]
        for value in bad:
            self.assertEqual(self.save("", value), (400, {"state": "refused"}), value)
        for body in (b"", b"[", b"null", b"[]", b"{}", b'{"rev": "x", "lists": []}', b'{"rev": 1, "lists": []}',
                     b'{"rev": "", "lists": {}}', b'{"rev": "", "lists": [], "file": "x"}', b"\xff", b"[" * 100000):
            self.assertEqual(sd.last_check_answer(body)[0], 400, body[:40])
        self.assertEqual(os.listdir(self.folder), [])

    def test_a_damaged_file_starts_again_and_a_newer_one_is_left(self):
        path = sd.last_check_file()
        for raw in (b"", b"not json", b"[]", b'{"v": 1, "lists": [{"view": "plan"}]}',
                    json.dumps({"v": 1, "id": "0" * 32, "lists": [one(last="-")]}).encode()):
            with open(path, "wb") as fh:
                fh.write(raw)
            code, got = sd.last_check_answer()
            self.assertEqual((code, got["lists"]), (200, []), raw)
        self.assertEqual(self.save(got["rev"], one())[0], 200)
        with open(path, "wb") as fh:
            fh.write(b'{"v": 2, "lists": []}')
        with self.assertLogs("permit_dashboard", "WARNING"):
            self.assertEqual(sd.last_check_answer()[0], 503)
        with open(path, "rb") as fh:
            self.assertEqual(fh.read(), b'{"v": 2, "lists": []}')

    def test_a_folder_that_is_away_is_not_asked_again_at_once(self):
        os.rmdir(self.folder)
        with self.assertLogs("permit_dashboard", "WARNING") as logged:
            self.assertEqual(sd.last_check_answer(), (503, {"state": "away"}))
        self.assertNotIn(self.folder, "".join(logged.output))
        os.mkdir(self.folder)
        with mock.patch("builtins.open", side_effect=AssertionError("asked")):
            self.assertEqual(sd.last_check_answer(), (503, {"state": "away"}))
        sd._last_check_away[0] -= sd.LAST_CHECK_WAIT_SECONDS
        self.assertEqual(sd.last_check_answer()[0], 200)

    def test_only_the_dashboard_page_may_read_or_save(self):
        server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        port = server.server_address[1]

        def ask(method, headers, body=None, path="/last_check.json"):
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            conn.request(method, path, body, {k: v for k, v in headers.items() if v is not None})
            answer = conn.getresponse()
            data = answer.read()
            conn.close()
            return answer.status, data
        good = {"X-Permit-Dashboard": "last-check", "Origin": "http://127.0.0.1:%d" % port, "Content-Type": "application/json"}
        body = json.dumps({"rev": "", "lists": [one()]})
        for change in ({"Origin": None}, {"Origin": "null"}, {"Origin": "http://localhost:9999"}, {"Content-Type": "text/plain"},
                       {"X-Permit-Dashboard": None}, {"X-Permit-Dashboard": "open"}, {"Host": "evil.example"}):
            self.assertEqual(ask("POST", dict(good, **change), body)[0], 403, change)
        self.assertEqual(ask("GET", {})[0], 403)
        self.assertEqual(ask("GET", good, path="/last_check.json?file=x")[0], 404)
        with mock.patch.object(sd, "LAST_CHECK_MAX_BYTES", 10):
            self.assertEqual(ask("POST", good, body)[0], 413)
        self.assertEqual(os.listdir(self.folder), [])
        self.assertEqual(ask("POST", good, body)[0], 200)
        self.assertEqual(json.loads(ask("GET", good)[1])["lists"], [one()])


if __name__ == "__main__":
    unittest.main()
