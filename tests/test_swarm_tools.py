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
import evidence  # noqa: E402
import merge_ready  # noqa: E402
import rehearse_update  # noqa: E402

HEAD, OLD = "a" * 40, "b" * 40


def comment(text, when=1, who="OWNER", edited=0):
    at = "2099-01-01T00:00:%02dZ"
    return {"body": text, "created_at": at % when, "updated_at": at % (edited or when), "author_association": who}


def said(result, head=HEAD, **more):
    return comment("Independent review at `%s`: %s\r\n\r\nNo HOLD remains." % (head[:7], result), **more)


MAIN, NEWER, COMMIT = "c" * 40, "d" * 40, "e" * 40


def check(name, conclusion="success", number=1):
    """No conclusion: it still runs."""
    return {"id": number, "name": name, "status": "completed" if conclusion else "in_progress", "conclusion": conclusion}


def all_checks(**other):
    """Every check of a pull request, `Python...=` replaced by the first letters given."""
    return [check(n, next((v for k, v in other.items() if n.startswith(k)), "skipped" if n == evidence.ZIP else "success"))
            for n in evidence.CHECKS]


class GitHub:
    """An invented GitHub. `events` change it: after so many waits (a number), while the
    evidence is read ("proof") or as the merge is asked for ("merge")."""
    def __init__(self, comments, checks=None, reviews=(), on_lines=(), threads=(), events=None, answer=(COMMIT, "answer")):
        self.pull = {"state": "open", "draft": False, "merged": False, "merge_commit_sha": None,
                     "head": {"sha": HEAD}, "base": {"ref": "main"}}
        self.main, self.contains, self.answer = MAIN, {HEAD, MAIN}, answer
        self.comments, self.checks = list(comments), all_checks() if checks is None else checks
        self.reviews, self.on_lines, self.threads = list(reviews), list(on_lines), list(threads)
        self.events, self.waits, self.asked, self.merges, self.proofs = events or {}, 0, [], [], 0

    def happen(self, at):
        self.events.get(at, lambda g: None)(self)

    def ask(self, path):
        self.asked.append(path)
        if path.startswith("compare/"):
            first, second = path[8:].split("?")[0].split("...")
            ok = first in self.contains if second == "main" else first == MAIN
            return {"behind_by": 0 if ok else 1}
        if "check-runs" in path:
            return {"check_runs": self.checks}
        if path in ("pulls/7", "commits/main"):
            return self.pull if path == "pulls/7" else {"sha": self.main}
        if path.endswith("review_threads"):
            return self.threads
        return list({"pulls/7/reviews": self.reviews, "pulls/7/comments": self.on_lines,
                     "issues/7/comments": self.comments}[path.split("?")[0]]) if path.endswith("page=1") else []

    def prove(self, args):
        self.proofs += 1
        self.happen("proof")
        return self.proof

    def merge(self, number, head):
        self.merges.append((number, head))
        if self.answer[0]:
            self.pull.update(merged=True, state="closed", merge_commit_sha=self.answer[0])
            self.main = self.answer[0]
            self.contains.add(self.answer[0])
        self.happen("merge")
        return self.answer

    def sleep(self, seconds):
        self.waits += 1
        self.happen(self.waits)


class MergeReady(unittest.TestCase):
    def attempt(self, comments, proof=0, late=(), **more):
        if late:
            more["events"] = {"proof": lambda g: g.comments.extend(late)}
        g, lines = GitHub(comments, **more), []
        g.proof = proof
        self.github = g
        code = merge_ready.run(7, HEAD, 1, g.ask, g.prove, merge=g.merge, sleep=g.sleep, say=lines.append)
        return code, g.merges, " ".join(lines)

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
            return {"id": 5, "body": "", "submitted_at": when and "2099-01-01T00:00:%02dZ" % when, "author_association": who}
        for more in ({"reviews": [sent(2)]}, {"reviews": [sent(None)]}, {"on_lines": [comment("Hold", when=2)]},
                     {"late": [comment("Hold", when=2)]}):
            self.assertEqual(self.attempt([said("PASS")], **more)[:2], (1, []), more)
        for more in ({"reviews": [sent(1)]}, {"reviews": [sent(3, who="NONE")]}):
            self.assertEqual(self.attempt([said("PASS", when=2)], **more)[0], 0, more)

    def test_a_pass_after_a_hold(self):
        self.assertEqual(self.attempt([said("PASS", when=2), said("HOLD", when=1)])[0], 0)

    def test_checks_and_evidence_must_be_there(self):
        for checks in ([], all_checks()[:3], all_checks(Python=None), all_checks()[1:], all_checks(Browser=None)):
            self.assertEqual(self.attempt([said("PASS")], checks=checks)[:2], (1, []), checks)
        self.assertEqual(self.attempt([said("PASS")], proof=1)[:2], (1, []))

    def stops(self, said_why, change, at=1, checks=None, **more):
        """The wait has begun; `change` happens: refused on that turn, no evidence read, no merge."""
        code, merges, lines = self.attempt([said("PASS")], events={at: change},
                                           checks=all_checks(Browser=None) if checks is None else checks, **more)
        self.assertEqual((code, merges, self.github.waits, self.github.proofs), (1, [], at, 0), lines)
        self.assertIn(said_why, lines)

    def test_the_wait_stops_when_it_can_no_longer_succeed(self):
        self.stops("another head", lambda g: g.pull.update(head={"sha": OLD}))
        self.stops("main moved", lambda g: setattr(g, "main", NEWER))
        self.stops("closed", lambda g: g.pull.update(state="closed"))
        self.stops("already merged", lambda g: g.pull.update(state="closed", merged=True))
        self.stops("a draft", lambda g: g.pull.update(draft=True))
        for bad in ("failure", "cancelled", "timed_out", "skipped"):
            self.stops("Python 3.14 on ubuntu-24.04: " + bad,
                       lambda g, bad=bad: setattr(g, "checks", [check("Python 3.14 on ubuntu-24.04", bad), check(evidence.EDGE, None)]))
        self.stops("a hold", lambda g: g.comments.append(said("HOLD", when=2)))
        self.stops("not the last word", lambda g: g.comments.append(comment("I withdraw it", when=2)))
        # A hold that is already there ends it before the first wait.
        self.assertEqual(self.attempt([said("HOLD")], checks=all_checks(Browser=None))[0], 1)
        self.assertEqual(self.github.waits, 0)
        # A PASS that has not been given yet is no reason to stop.
        late = {1: lambda g: (g.comments.append(said("PASS")), setattr(g, "checks", all_checks()))}
        self.assertEqual(self.attempt([], checks=all_checks(Browser=None), events=late)[0], 0)

    def test_a_branch_behind_main_is_refused_at_once(self):
        g = GitHub([said("PASS")])
        g.main = NEWER
        lines = []
        self.assertEqual(merge_ready.run(7, HEAD, 1, g.ask, g.prove, merge=g.merge, sleep=g.sleep, say=lines.append), 1)
        self.assertIn("main is not contained", lines[0])
        self.assertEqual((g.waits, g.merges), (0, []))

    def test_everything_is_read_again_right_before_the_merge(self):
        """Each of these happens while the evidence is read, which itself passes."""
        cases = {
            "main moved": lambda g: setattr(g, "main", NEWER),
            "another head": lambda g: g.pull.update(head={"sha": OLD}),
            "closed": lambda g: g.pull.update(state="closed"),
            "already merged": lambda g: g.pull.update(merged=True),
            "cancelled": lambda g: setattr(g, "checks", all_checks(Python="cancelled")),
            "running again": lambda g: setattr(g, "checks", all_checks(Python=None)),
            "missing": lambda g: setattr(g, "checks", all_checks()[1:]),
            "a hold": lambda g: g.comments.append(said("HOLD", when=2)),
            "thread": lambda g: g.threads.append({"id": 1, "isResolved": False}),
        }
        for why, change in cases.items():
            code, merges, lines = self.attempt([said("PASS")], events={"proof": change})
            self.assertEqual((code, merges, self.github.proofs), (1, [], 1), why)
            self.assertIn(why, lines)

    def test_only_the_newest_run_of_a_check_counts(self):
        old = check("Python 3.14 on ubuntu-24.04", "cancelled", number=0)
        self.assertEqual(self.attempt([said("PASS")], checks=all_checks() + [old])[0], 0)
        self.assertEqual(self.attempt([said("PASS")], checks=[old] + all_checks())[0], 0)
        self.assertEqual(self.attempt([said("PASS")], checks=all_checks() + [dict(old, id=2)])[0], 1)

    def test_an_open_line_thread_blocks(self):
        g = GitHub([said("PASS")])
        g.ask = lambda path, ask=g.ask: {} if path.endswith("review_threads") else ask(path)
        self.assertIn("could not be read", merge_ready.not_ready(g.ask, 7, HEAD, MAIN))
        for threads, code in (([{"isResolved": True}], 0), ([{"isResolved": False}], 1), ([{"id": 3}], 1),
                              ([{"isResolved": True}, {"isResolved": None}], 1)):
            self.assertEqual(self.attempt([said("PASS")], threads=threads)[0], code, threads)

    def test_a_review_with_text_counts_only_as_the_pass_names_it(self):
        def sent(text):
            return {"id": 5, "body": text, "submitted_at": "2099-01-01T00:00:01Z", "author_association": "OWNER"}
        named = said("PASS", when=2)
        named["body"] += "\r\n\r\n" + merge_ready.review_line(sent("Looks right."))
        self.assertEqual(self.attempt([named], reviews=[sent("Looks right.")])[0], 0)
        for comments, text in (([said("PASS", when=2)], "Looks right."), ([named], "HOLD: wrong count")):
            code, merges, lines = self.attempt(comments, reviews=[sent(text)])
            self.assertEqual((code, merges), (1, []))
            self.assertIn("review 5", lines)
        # Edited to a hold while the evidence is read.
        self.assertEqual(self.attempt([named], reviews=[sent("Looks right.")],
                                      events={"proof": lambda g: g.reviews[0].update(body="HOLD")})[:2], (1, []))

    def test_a_merge_counts_only_when_it_is_seen_on_main(self):
        code, merges, lines = self.attempt([said("PASS")], answer=(None, "HTTP 409"))
        self.assertEqual((code, len(merges)), (1, 1))
        self.assertIn("refused", lines)
        cases = {
            "an error, though it merged": {"answer": (None, "HTTP 408"),
                                           "events": {"merge": lambda g: g.pull.update(merged=True, state="closed")}},
            "an error, and no answer after it": {"answer": (None, "HTTP 408"), "events": {"merge": lambda g: g.pull.clear()}},
            "merged: false, or no commit": {"answer": ("", "merged: false")},
            "the flag is not set": {"events": {"merge": lambda g: g.pull.update(merged=False)}},
            "another commit": {"events": {"merge": lambda g: g.pull.update(merge_commit_sha=OLD)}},
            "not on main": {"events": {"merge": lambda g: g.contains.discard(COMMIT)}},
            "no answer": {"events": {"merge": lambda g: g.pull.clear()}},
        }
        for name, more in cases.items():
            code, merges, lines = self.attempt([said("PASS")], **more)
            self.assertEqual((code, len(merges)), (2, 1), name)      # never tried twice
            self.assertIn("NOT KNOWN", lines, name)
        # Another commit on main right after it, and an answer that lags: still merged.
        self.assertEqual(self.attempt([said("PASS")], events={"merge": lambda g: setattr(g, "main", NEWER)})[0], 0)
        self.assertEqual(self.attempt([said("PASS")], events={"merge": lambda g: g.pull.update(merged=False),
                                                              1: lambda g: g.pull.update(merged=True)})[0], 0)

    def test_what_githubs_answer_to_the_merge_means(self):
        for code, out, err, want in ((0, '{"sha": "%s", "merged": true}' % COMMIT, "", COMMIT),
                                     (0, '{"sha": "%s", "merged": false}' % COMMIT, "", ""), (0, '{"merged": true}', "", ""),
                                     (0, "", "", ""), (0, "[]", "", ""), (1, "", "gh: Head branch was modified (HTTP 409)", None),
                                     (1, "", "gh: Bad gateway (HTTP 502)", ""), (1, "", "connection reset", "")):
            done = mock.Mock(returncode=code, stdout=out, stderr=err)
            with mock.patch.object(merge_ready.subprocess, "run", return_value=done) as asked:
                self.assertEqual(merge_ready.merge(7, HEAD)[0], want, (out, err))
            self.assertIn("sha=" + HEAD, asked.call_args[0][0])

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
