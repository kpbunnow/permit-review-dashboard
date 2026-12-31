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


T = "2099-01-05T15:00:00.000Z"
with open(os.path.join(ROOT, "tests", "fixtures", "last_check_states.json"), encoding="utf-8") as _fh:
    FORM = json.load(_fh)             # made by tests/js/intelligence-lists.test.js


def one(state="BLD-REVIEW~4vt5gt~p.1a2b3c~~d", record="BLDNRC-2099-00001", **change):
    return dict({"view": "plan", "at": T + "," + T, "via": "1a2b3c,4d5e6f", "rules": "3.1a2b3c", "by": 1, "seen": T, "n": {record: state}}, **change)


def folder_link(target, link):
    """Another name for a folder; on Windows a junction, which needs no special right."""
    if os.name == "nt":
        import _winapi
        _winapi.CreateJunction(target, link)
    else:
        os.symlink(target, link)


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
            self.assertEqual(self.save("", one("?"))[0], 200)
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
        code, first = self.save("", one("BLD-REVIEW~a~-~~"))
        self.assertEqual(code, 200)
        self.assertEqual(sd.last_check_answer()[1], {"state": "ok", "rev": first["rev"], "id": first["id"], "lists": [one("BLD-REVIEW~a~-~~")]})
        self.assertEqual(self.save("", one("BLD-REVIEW~b~-~~")), (409, {"state": "changed"}))
        self.assertEqual(self.save(first["rev"], one("BLD-REVIEW~b~-~~"))[1]["id"], first["id"], "the same file")
        self.assertEqual(self.save(first["rev"], one("BLD-REVIEW~c~-~~")), (409, {"state": "changed"}))
        self.assertEqual(sd.last_check_answer()[1]["lists"], [one("BLD-REVIEW~b~-~~")])
        os.remove(sd.last_check_file())
        self.assertNotEqual(self.save("", one())[1]["id"], first["id"], "another file")
        self.assertEqual(len(os.listdir(self.folder)), 1, "no lock or half-written copy stays")

    def test_of_many_saves_at_once_one_is_kept(self):
        path, results = sd.last_check_file(), []
        go = threading.Barrier(8)

        def save(i):
            go.wait()
            results.append(sd._last_check_write(path, "", [one("BLD-REVIEW~~-~%d~" % i)]))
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

    def test_every_list_the_page_makes_is_kept_as_it_is(self):
        self.assertGreater(len(FORM["states"]), 100)
        lists = [dict(o, n={"BLDNRC-2099-%05d" % i: state for i, state in enumerate(FORM["states"] + FORM["statesToo"])}) for o in FORM["lists"]]
        lists[0]["n"].update({r: "?" for r in FORM["records"] + FORM["recordsToo"]})
        code, answer = self.save("", *lists)
        self.assertEqual(code, 200)
        self.assertEqual(sd.last_check_answer()[1], dict(answer, lists=lists))

    def test_nothing_else_is_kept_written_or_logged(self):
        said = "Owner Pat Example, 12 Example Street, said call 608-555-0100 about $250"
        bad = [one(s) for s in FORM["refusedStates"] + [said, "BLD-REVIEW~~-~~|" + said, "BLD-REVIEW~~%s~~" % said, "x" * 5000, 5, None, True, ["?"], {"s": "?"}, "\ud800"]]
        bad += [one(record=r) for r in FORM["refusedRecords"] + [said]]
        bad += [{k: v for k, v in one().items() if k != gone} for gone in one()]
        bad += [one(**{k: v}) for k in ("view", "at", "via", "rules", "seen") for v in (said, "", 5, None, True, [T], one()[k] + "\n", one()[k] + ",", "a" * 9000)]
        bad += [one(at="2099-13-05T15:00:00.000Z"), one(seen="2099-02-30T15:00:00.000Z"), one(at=",".join([T] * 21)), one(seen="2099-01-05"), one(view="Plan"),
                one(by=-1), one(by=10000), one(by="1"), one(by=True), one(by=1.0), one(by=None), one(n=[]), one(n=None), one(note=said), one(last=T), one(text=""),
                "text", said, None, 5, [one()]]
        for value in bad:
            self.assertEqual(self.save("", value), (400, {"state": "refused"}), repr(value)[:200])
            self.assertEqual(self.save("", one(), value)[0], 400, "beside a good one")
        for body in (b"", b"[", b"null", b"[]", b"{}", b'{"rev": "x", "lists": []}', b'{"rev": 1, "lists": []}', b'{"rev": null, "lists": []}',
                     b'{"rev": "", "lists": {}}', b'{"rev": "", "lists": [], "file": "x"}', b'{"rev": "", "lists": [], "note": "' + said.encode() + b'"}', b"\xff", b"[" * 100000):
            self.assertEqual(sd.last_check_answer(body)[0], 400, body[:40])
        self.assertEqual(os.listdir(self.folder), [])
        with self.assertNoLogs("permit_dashboard"):
            self.save("", one(said))
        # Neither does a file that holds such a thing hand it to a page.
        path = sd.last_check_file()
        for value in bad:
            with open(path, "w", encoding="ascii") as fh:
                json.dump({"v": 2, "id": "0" * 32, "lists": [value]}, fh)
            self.assertEqual(sd.last_check_answer()[1]["lists"], [], repr(value)[:200])
            self.assertEqual(sd.last_check_answer()[1]["id"], "", "a page takes nothing from it as its own")

    def test_a_refused_save_leaves_the_good_copy(self):
        rev = self.save("", one())[1]["rev"]
        self.assertEqual(self.save(rev, one("Owner said no"))[0], 400)
        self.assertEqual(sd.last_check_answer()[1]["lists"], [one()])

    def test_a_damaged_or_older_file_starts_again_and_a_newer_one_is_left(self):
        path = sd.last_check_file()
        old = {"view": "plan", "at": T, "via": "database/live/live", "rules": "2.1a2b3c", "seen": T, "last": T, "n": {"BLDNRC-2099-00001": "BLD-REVIEW~Needs Review~a1~~"}}
        good = {"v": 2, "id": "0" * 32, "lists": [one()]}
        for raw in (b"", b"not json", b"[]", b'"text"', b'{"v": 2, "lists": [{"view": "plan"}]}', json.dumps({"v": 1, "id": "0" * 32, "lists": [old]}).encode(),
                    json.dumps(dict(good, v=1)).encode(), json.dumps(dict(good, v="2")).encode(), json.dumps(dict(good, v=True)).encode(),
                    json.dumps(dict(good, id="x")).encode(), json.dumps(dict(good, note="x")).encode(), json.dumps(good).encode()[:-9]):
            with open(path, "wb") as fh:
                fh.write(raw)
            code, got = sd.last_check_answer()
            self.assertEqual((code, got["lists"], got["id"]), (200, [], ""), raw)
        self.assertEqual(self.save(got["rev"], one())[0], 200)
        for version in (3, 99, 2.5):
            raw = json.dumps({"v": version, "id": "0" * 32, "lists": [], "more": "x"}).encode()
            with open(path, "wb") as fh:
                fh.write(raw)
            for ask in (sd.last_check_answer, lambda: self.save("", one()), lambda: self.save(sd.hashlib.sha256(raw).hexdigest(), one())):
                sd._last_check_away[0] = None
                with self.assertLogs("permit_dashboard", "WARNING"):
                    self.assertEqual(ask()[0], 503)
            with open(path, "rb") as fh:
                self.assertEqual(fh.read(), raw)
        self.assertEqual(os.listdir(self.folder), [os.path.basename(path)])

    def test_the_folder_is_looked_at_every_time(self):
        """V794-04: a folder that was fine once can lie in an update folder later."""
        base, marker = os.path.dirname(self.folder), os.path.join(os.path.dirname(self.folder), "latest.txt")
        rev = self.save("", one())[1]["rev"]

        def good():
            sd._last_check_away[0] = None
            self.assertEqual(sd.last_check_answer()[0], 200)
            self.assertEqual(self.save("", one())[0], 409, "asked, and the file is there")

        def away(kept=True):
            before = {n: open(os.path.join(self.folder, n), "rb").read() for n in os.listdir(self.folder)} if kept else None
            for ask in (sd.last_check_answer, lambda: self.save(rev, one("?"))):
                sd._last_check_away[0] = None
                with self.assertLogs("permit_dashboard", "WARNING") as logged:
                    self.assertEqual(ask(), (503, {"state": "away"}))
                for word in (base, "ptest", "PTEST", os.path.basename(sd.last_check_file())):
                    self.assertNotIn(word, "".join(logged.output))
            if before is not None:
                self.assertEqual({n: open(os.path.join(self.folder, n), "rb").read() for n in os.listdir(self.folder)}, before)
        good()
        for where in (marker, os.path.join(self.folder, "latest.txt")):     # a folder above, or this one, became an update folder
            open(where, "w").close()
            away()
            os.remove(where)
            good()
        os.rename(self.folder, self.folder + "2")     # gone, and back
        away(False)
        os.rename(self.folder + "2", self.folder)
        good()
        with mock.patch.object(sd.os.path, "isdir", side_effect=PermissionError("no")):
            away()
        good()
        sd.set_last_check_folder("")
        self.assertEqual(sd.last_check_answer(), (200, {"state": "off"}))
        self.assertEqual(sd.last_check_file(), "")

    def test_the_same_path_can_come_to_mean_an_update_folder(self):
        base = os.path.dirname(self.folder)
        updates, link, other = os.path.join(base, "updates"), os.path.join(base, "drive"), os.path.join(base, "alias")
        os.makedirs(os.path.join(updates, "in", "it"))
        folder_link(self.folder, link)
        folder_link(updates, other)
        for source in (updates, other):               # the settings may name either
            self.assertTrue(sd.set_last_check_folder(link, source))
            self.assertEqual(self.save("", one())[0] in (200, 409), True)
            for place in (updates, os.path.join(updates, "in", "it"), base):      # it, a folder in it, one that holds it
                os.remove(link)
                folder_link(place, link)
                sd._last_check_away[0] = None
                with self.assertLogs("permit_dashboard", "WARNING"):
                    self.assertEqual(self.save("", one())[0], 503)
            self.assertEqual(os.listdir(os.path.join(updates, "in", "it")), [])
            os.remove(link)
            folder_link(self.folder, link)
            sd._last_check_away[0] = None
            self.assertEqual(sd.last_check_answer()[0], 200, "right again")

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
