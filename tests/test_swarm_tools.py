"""tools/merge_ready.py and tools/rehearse_update.py (D-91): what they must refuse.
Invented commits and releases; nothing contacts GitHub."""
import no_city; no_city.on()  # no test may reach a city server
import os
import sys
import tempfile
import unittest
import zipfile
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import make_release  # noqa: E402
import merge_ready  # noqa: E402
import rehearse_update  # noqa: E402

HEAD, OLD = "a" * 40, "b" * 40


def comment(text, when=1, who="OWNER", edited=0):
    at = "2099-01-01T00:00:%02dZ"
    return {"body": text, "created_at": at % when, "updated_at": at % (edited or when), "author_association": who}


def said(result, head=HEAD, **more):
    return comment("Independent review at `%s`: %s\r\n\r\nNo HOLD remains." % (head[:7], result), **more)


class MergeReady(unittest.TestCase):
    def attempt(self, comments, checks=None, proof=0, merged=True, reviews=(), on_lines=(), late=()):
        if checks is None:
            checks = [("Python", "completed"), (merge_ready.LAST_CHECK, "completed")]
        done, lines = [], []

        def ask(path):
            if "check-runs" in path:
                return {"check_runs": [{"name": n, "status": s} for n, s in checks]}
            if not path.endswith("page=1"):
                return []
            return list({"pulls/7/reviews": reviews, "pulls/7/comments": on_lines,
                         "issues/7/comments": comments}[path.split("?")[0]])

        def merge(number, head):
            done.append((number, head))
            return merged, "answer"

        def prove(args):
            comments.extend(late)
            return proof

        code = merge_ready.run(7, HEAD, 1, ask, prove, merge=merge, sleep=lambda s: None, say=lines.append)
        return code, done, " ".join(lines)

    def test_a_recorded_pass_merges_that_head(self):
        for text in (said("PASS"), said("**PASS**"), comment("Independent review at `%s`: PASS\n\nLevel 3." % HEAD)):
            code, done, _ = self.attempt([text])
            self.assertEqual((code, done), (0, [(7, HEAD)]), text)

    def test_nothing_else_does(self):
        cases = {
            "no review": [],
            "another commit": [said("PASS", head=OLD)],
            "a hold": [said("HOLD")],
            "a decision": [said("NEEDS DECISION")],
            "a hold after a pass": [said("HOLD", when=2), said("PASS", when=1)],
            "a stranger": [said("PASS", who="NONE")],
            "a quoted stranger": [comment("> " + said("PASS")["body"] + "\n\nThanks, looking.")],
            "an old pass quoted after a hold": [said("PASS"), said("HOLD", when=2),
                                                comment("> " + said("PASS")["body"], when=3)],
            "a pass with a condition": [said("PASS, once the fault is fixed")],
            "two at one second": [said("PASS"), comment("wait")],
            "an example": [comment("```\n" + said("PASS")["body"] + "\n```")],
            "a pass taken back": [said("PASS"), comment("PASS withdrawn: a case fails.", when=2)],
            "a pass no longer meant": [said("PASS withdrawn")],
            "a hold as a heading": [said("PASS"), comment("## Review: HOLD", when=2)],
            "a hold in a list": [said("PASS"), comment("Found:\n- HOLD - wrong count", when=2)],
            "an older comment edited to a hold": [comment("HOLD", when=1, edited=3), said("PASS", when=2)],
            "a pass that was edited": [said("PASS", edited=4)],
            "a loose word": [comment("I think %s can PASS" % HEAD[:7])],
        }
        for name, comments in cases.items():
            code, done, lines = self.attempt(comments)
            self.assertEqual((code, done), (1, []), name)
            self.assertIn("HELD", lines, name)

    def test_any_later_word_blocks(self):
        for words in ("__HOLD__", "## Hold", "hold: wrong count", "I withdraw the PASS", "FAIL", "Thanks!"):
            self.assertEqual(self.attempt([said("PASS"), comment(words, when=2)])[:2], (1, []), words)
        # A stranger cannot block it either.
        self.assertEqual(self.attempt([said("PASS"), comment("HOLD", when=2, who="NONE")])[0], 0)

    def test_a_word_elsewhere_or_later_blocks_too(self):
        def sent(when, who="OWNER"):
            return {"body": "", "submitted_at": when and "2099-01-01T00:00:%02dZ" % when, "author_association": who}
        for more in ({"reviews": [sent(2)]}, {"reviews": [sent(None)]}, {"on_lines": [comment("Hold", when=2)]},
                     {"late": [comment("Hold", when=2)]}):
            self.assertEqual(self.attempt([said("PASS")], **more)[:2], (1, []), more)
        for more in ({"reviews": [sent(1)]}, {"reviews": [sent(3, who="NONE")]}):
            self.assertEqual(self.attempt([said("PASS", when=2)], **more)[0], 0, more)

    def test_a_pass_after_a_hold(self):
        self.assertEqual(self.attempt([said("PASS", when=2), said("HOLD", when=1)])[0], 0)

    def test_checks_and_evidence_must_be_there(self):
        for checks in ([], [("Python", "completed")], [("Python", "in_progress"), (merge_ready.LAST_CHECK, "completed")]):
            self.assertEqual(self.attempt([said("PASS")], checks=checks)[:2], (1, []), checks)
        self.assertEqual(self.attempt([said("PASS")], proof=1)[:2], (1, []))

    def test_a_refused_merge_is_reported(self):
        code, _, lines = self.attempt([said("PASS")], merged=False)
        self.assertEqual(code, 1)
        self.assertIn("refused", lines)

    def test_later_comment_pages_are_read(self):
        pages = {1: [comment("x")] * 100, 2: [said("PASS", when=2)]}
        got = merge_ready.pages(lambda path: pages[int(path.rsplit("=", 1)[1])], "issues/7/comments")
        self.assertEqual(merge_ready.review(got, HEAD), "PASS")


class RehearseUpdate(unittest.TestCase):
    def packages(self, folder, broken=False, unreadable=False):
        """This tree as an invented 1.01 and 1.02."""
        out = []
        for version in ("1.01", "1.02"):
            with mock.patch.object(make_release, "read_version", return_value=version):
                _, program, staging, manifest = make_release.collect_release()
            server = program["serve_dashboard.py"].decode("utf-8")
            real = 'VERSION = "%s"' % make_release.read_version()
            self.assertEqual(server.count(real), 1)
            program["serve_dashboard.py"] = server.replace(real, 'VERSION = "%s"' % version).encode("utf-8")
            if unreadable and version == "1.02":
                program["arrival_calibration.py"] += b"import no_such_module\n"
            files = {**program, **staging, **make_release.lists(program, staging, manifest)}
            if broken and version == "1.02":
                files["report_cache.py"] += b"# changed after the list was made\n"
            out.append(os.path.join(folder, version + ".zip"))
            with zipfile.ZipFile(out[-1], "w") as package:
                for name, body in files.items():
                    package.writestr("PermitDashboard/" + name, body)
        return out

    def rehearse(self, **more):
        lines = []
        with tempfile.TemporaryDirectory() as folder:
            return rehearse_update.rehearse(*self.packages(folder, **more), say=lines.append), lines

    def test_two_whole_releases_pass(self):
        code, lines = self.rehearse()
        self.assertEqual((code, lines[-1]), (0, "PASSED"), lines)
        self.assertIn("ok   a damaged 1.02 is refused", lines)
        self.assertIn("ok   back to 1.01", lines)

    def test_a_release_that_does_not_match_its_list_fails(self):
        code, lines = self.rehearse(broken=True)
        self.assertEqual(code, 1)
        self.assertTrue(any(x.startswith("FAIL 1.02 is whole") for x in lines), lines)
        self.assertTrue(any(x.startswith("FAIL 1.01 to 1.02") for x in lines), lines)

    def test_a_program_that_cannot_load_fails(self):
        code, lines = self.rehearse(unreadable=True)
        self.assertEqual(code, 1)
        self.assertTrue(any(x.startswith("FAIL 1.02 starts") for x in lines), lines)

    def test_a_release_against_itself_proves_nothing(self):
        with tempfile.TemporaryDirectory() as folder:
            first = self.packages(folder)[0]
            self.assertEqual(rehearse_update.rehearse(first, first, say=lambda line: None), 1)


if __name__ == "__main__":
    unittest.main()
