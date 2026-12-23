"""tools/evidence.py (TRIAL-75-S): what it must refuse. The answers here have
the shape GitHub's had for #338, with invented numbers; nothing contacts GitHub."""
import no_city; no_city.on()  # no test may reach a city server
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import parse_qs, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import evidence  # noqa: E402

HEAD, MAIN, OLD, MERGED = "a" * 40, "b" * 40, "c" * 40, "d" * 40
SCENARIOS = {"foundation": 3, "sources": 4, "filters": 2, "landuse": 5, "historic": 6,
             "inspections": 7, "issuance": 8, "accela": 9, "screen": 10, "work": 1}


def stamped(lines):
    return "\ufeff" + "".join("2099-01-02T03:04:05.1234567Z %s\n" % line for line in lines)


def python_log(tests=100, skipped=2, js=50, js_skipped=0, todo=0):
    return stamped(["##[group]Run python -m unittest discover -s tests -v", "Ran %d tests in 9.876s" % tests, "",
                    "OK (skipped=%d)" % skipped if skipped else "OK", "OK: inline script parses (10 chars)",
                    "ok 1 - a passed stop is shown", "# tests %d" % js, "# suites 0",
                    "# pass %d" % (js - js_skipped - todo), "# fail 0", "# cancelled 0",
                    "# skipped %d" % js_skipped, "# todo %d" % todo, "# duration_ms 7.5"])


def browser_log(areas, edge=False):
    return stamped((["Browser: msedge 1.2.3"] if edge else []) + [
        line for area in areas for line in
        ("PASS a scenario of " + area, "AREA %s %d passed in 1234 ms" % (area, SCENARIOS[area]))])


class GitHub:
    """Answers `gh api` from memory. Change `runs`, `jobs`, `logs`, `pull` or
    `compare` to stage a case."""

    def __init__(self):
        self.pull = {"head": {"sha": HEAD, "ref": "claude/lane-x"}, "base": {"ref": "main"},
                     "state": "open", "draft": False,
                     "merged_at": None, "merge_commit_sha": MERGED}
        self.commits = {name: {"sha": sha, "parents": [{"sha": MAIN}]} for name, sha in
                        (("main", MAIN), (HEAD[:7], HEAD), (OLD[:7], OLD), (MERGED, MERGED))}
        self.compare = {sha: {"merge_base_commit": {"sha": MAIN}, "behind_by": 0} for sha in (HEAD, OLD)}
        self.runs, self.jobs, self.logs, self.asked = {}, {}, {}, []
        self.add_run(1, MAIN, "push", "main")
        self.add_run(2, HEAD, "pull_request", "claude/lane-x")

    def add_run(self, number, sha, event, branch):
        self.runs.setdefault(sha, []).append({
            "id": number, "path": ".github/workflows/ci.yml", "event": event, "head_branch": branch, "head_sha": sha,
            "status": "completed", "conclusion": "success", "created_at": "2099-01-02T03:00:00Z",
            "run_started_at": "2099-01-02T03:00:0%dZ" % number})
        self.jobs[number] = []
        for at, name in enumerate(evidence.CHECKS):
            self.jobs[number].append({
                "id": number * 100 + at, "name": name, "run_attempt": 1, "head_sha": sha, "status": "completed",
                "conclusion": "skipped" if name == evidence.ZIP and event != "push" else "success",
                "started_at": "2099-01-02T03:00:10Z", "completed_at": "2099-01-02T03:05:11Z"})
            if name in evidence.PYTHON:
                log = python_log()
            elif name == evidence.EDGE:
                log = browser_log(SCENARIOS, edge=True)
            else:
                log = browser_log(name.split()[1:] if name in evidence.CHROMIUM else [])
            self.logs[number * 100 + at] = log

    def job(self, name, run=2):
        return next(job for job in self.jobs[run] if job["name"] == name)

    def set_log(self, name, log, run=2):
        self.logs[self.job(name, run)["id"]] = log

    def __call__(self, path):
        self.asked.append(path)
        url = urlsplit(path[len(evidence.REPO) + 1:])
        query, parts = parse_qs(url.query), url.path.split("/")
        if parts[0] == "pulls":
            answer = self.pull
        elif parts[0] == "commits":
            answer = self.commits[parts[1]]
        elif parts[0] == "compare":
            answer = self.compare[url.path.split("...")[1]]
        elif parts[1] == "jobs":
            return self.logs[int(parts[2])]
        else:
            key, rows = (("jobs", self.jobs[int(parts[2])]) if len(parts) > 2
                         else ("workflow_runs", self.runs.get(query["head_sha"][0], [])))
            size, page = int(query["per_page"][0]), int(query["page"][0])
            answer = {"total_count": len(rows), key: rows[(page - 1) * size:page * size]}
        return json.dumps(answer)


def ask(github, *args, run_git=None):
    said = []
    code = evidence.main(list(args) or ["pr", "9"], api=github, run_git=run_git, say=said.append)
    return code, "\n".join(said)


class PullRequestTests(unittest.TestCase):

    def setUp(self):
        self.github = GitHub()

    def refused(self, expected, *args):
        code, said = ask(self.github, *args)
        self.assertEqual(code, 1, said)
        self.assertRegex(said, "FAIL .*" + expected)
        return said

    def test_a_good_pull_request_passes_and_says_what_was_found(self):
        code, said = ask(self.github, "pr", "9", "--head", HEAD[:7])
        self.assertEqual(code, 0, said)
        for part in (HEAD, "main bbbbbbb (contained)", "attempt 1  5m01s", "push to green 5m11s",
                     r"Python tests, windows +100 \(2 skipped\), main 100 \(2 skipped\)",
                     r"JavaScript tests, ubuntu +50 \(0 skipped\)", r"Browser scenarios, Chromium +55 ",
                     r"Browser scenarios, Edge +55 ", "not compared"):
            self.assertRegex(said, part if "\\" in part or "+" in part else re.escape(part))
        for name in evidence.CHECKS:
            self.assertIn(name, said)

    def test_a_merged_one_is_compared_with_the_main_it_was_merged_into(self):
        self.github.pull.update(merged_at="2099-01-02T04:00:00Z", state="closed")
        self.github.commits["main"] = {"sha": MERGED, "parents": []}
        self.assertEqual(ask(self.github)[0], 0)

    def test_every_check_must_be_there(self):
        for name in evidence.CHECKS:
            with self.subTest(name):
                self.github = GitHub()
                self.github.jobs[2].remove(self.github.job(name))
                self.refused("missing: " + name)

    def test_every_check_must_have_succeeded(self):
        for name in evidence.CHECKS:
            for conclusion in ("failure", "cancelled", "skipped", "timed_out", "neutral", None):
                if (name, conclusion) == (evidence.ZIP, "skipped"):
                    continue
                with self.subTest(name, conclusion=conclusion):
                    self.github = GitHub()
                    self.github.job(name)["conclusion"] = conclusion
                    self.refused("%s: %s" % (name, conclusion))

    def test_an_unknown_check_that_failed_counts_too(self):
        self.github.jobs[2].append(dict(self.github.job(evidence.EDGE), name="New check", conclusion="failure"))
        self.refused("New check: failure")

    def test_a_running_check_or_run_is_not_a_pass(self):
        self.github.job(evidence.EDGE).update(status="in_progress", conclusion=None, completed_at=None)
        self.refused("Edge on Windows: running")
        self.github = GitHub()
        self.github.runs[HEAD][0].update(status="queued", conclusion=None)
        self.assertNotIn("push to green", self.refused("the run as a whole: running"))

    def test_the_cancelled_run_of_an_earlier_head_fails_for_both_reasons(self):
        # As fe6e684, the head of #338 before its last push.
        self.github.add_run(3, OLD, "pull_request", "claude/lane-x")
        self.github.runs[OLD][0]["conclusion"] = "cancelled"
        self.github.job(evidence.EDGE, 3)["conclusion"] = "cancelled"
        said = self.refused("Edge on Windows: cancelled", "pr", "9", "--head", OLD[:7])
        self.assertIn("FAIL wrong head", said)
        self.assertRegex(said, "scenarios, Edge +unknown")

    def test_a_sum_with_a_part_missing_is_not_shown(self):
        self.github.job("Browser screen work")["conclusion"] = "failure"
        self.assertRegex(self.refused("screen work: failure"), "scenarios, Chromium +unknown, main 55")

    def test_a_wrong_head_fails_though_its_checks_are_green(self):
        self.github.add_run(3, OLD, "pull_request", "claude/lane-x")
        said = self.refused("wrong head", "pr", "9", "--head", OLD[:7])
        self.assertIn("FAILED: 1", said)

    def test_no_run_or_only_another_kind_of_run_fails(self):
        for change in ({"event": "push"}, {"path": ".github/workflows/other.yml"},
                       {"head_branch": "claude/lane-y"}, {"head_sha": OLD}):
            with self.subTest(change):
                self.github = GitHub()
                self.github.runs[HEAD][0].update(change)
                self.refused("no CI run for aaaaaaa")
        self.github.runs[HEAD] = []
        self.refused("no CI run for aaaaaaa")

    def test_a_newer_run_or_attempt_replaces_a_green_one(self):
        self.github.add_run(3, HEAD, "pull_request", "claude/lane-x")
        self.github.job(evidence.EDGE, 3)["conclusion"] = "failure"
        self.refused("Edge on Windows: failure")
        self.github = GitHub()
        again = dict(self.github.job(evidence.EDGE), id=999, run_attempt=2, conclusion="failure")
        self.github.jobs[2].insert(0, again)
        self.refused("Edge on Windows: failure")

    def test_an_older_run_started_again_later_is_the_one_that_counts(self):
        self.github.add_run(3, HEAD, "pull_request", "claude/lane-x")
        self.github.runs[HEAD][0].update(run_started_at="2099-01-02T05:00:00Z", run_attempt=2)
        self.github.job(evidence.EDGE)["conclusion"] = "failure"
        self.refused("Edge on Windows: failure")

    def test_a_failure_that_a_rerun_replaced_is_named(self):
        # A pass, but one to record as flaky: another run on this head...
        self.assertNotIn("also on this head", ask(self.github)[1])
        self.github.add_run(3, HEAD, "pull_request", "claude/lane-x")
        self.github.runs[HEAD][1]["conclusion"] = "failure"
        self.github.job(evidence.EDGE, 3)["conclusion"] = "failure"
        self.github.runs[HEAD][0]["run_started_at"] = "2099-01-02T05:00:00Z"
        code, said = ask(self.github)
        self.assertEqual(code, 0, said)
        self.assertIn("also on this head: run 3: failure", said)
        self.assertIn("also on this head: run 3, Browser in Edge on Windows, attempt 1: failure", said)
        # ...or an earlier attempt of the same run, on main too.
        for mode, run in ((["pr", "9"], 2), (["main"], 1)):
            self.github = GitHub()
            job = self.github.job(evidence.EDGE, run)
            self.github.jobs[run].append(dict(job, run_attempt=2))
            job["conclusion"] = "failure"
            code, said = ask(self.github, *mode)
            self.assertEqual(code, 0, said)
            self.assertIn("also on this head: run %d, Browser in Edge on Windows, attempt 1: failure" % run, said)
        # Beside a pull request, main's own replaced failures are named as main's.
        self.github = GitHub()
        self.assertNotIn("also on main", ask(self.github)[1])
        job = self.github.job(evidence.EDGE, 1)
        self.github.jobs[1].append(dict(job, run_attempt=2))
        job["conclusion"] = "failure"
        code, said = ask(self.github)
        self.assertEqual(code, 0, said)
        self.assertIn("also on main: run 1, Browser in Edge on Windows, attempt 1: failure", said)
        self.assertNotIn("also on this head", said)

    def test_a_draft_or_an_abandoned_pull_request_fails(self):
        self.github.pull["draft"] = True
        self.refused("it is a draft")
        self.github.pull.update(draft=False, state="closed")
        self.refused("it was closed without being merged")

    def test_a_rerun_that_passed_is_read_with_its_own_log(self):
        first = self.github.job(evidence.EDGE)
        self.github.jobs[2].append(dict(first, id=999, run_attempt=2))
        self.github.logs[999] = self.github.logs[first["id"]]
        first["conclusion"], self.github.logs[first["id"]] = "failure", ""
        code, said = ask(self.github)
        self.assertEqual(code, 0, said)
        self.assertRegex(said, "Edge on Windows +attempt 2")

    def test_stale_or_ambiguous_jobs_fail(self):
        self.github.job(evidence.EDGE)["head_sha"] = OLD
        self.refused("stale: Browser in Edge on Windows ran on ccccccc")
        self.github = GitHub()
        self.github.jobs[2].append(dict(self.github.job(evidence.EDGE)))
        self.refused("two checks are named")

    def test_main_must_be_contained_and_be_the_base(self):
        self.github.compare[HEAD]["behind_by"] = 3
        self.refused("main is not contained: 3 commits")
        self.github = GitHub()
        self.github.pull["base"]["ref"] = "claude/lane-y"
        self.refused("its base is claude/lane-y")

    def test_a_push_while_it_runs_fails(self):
        class Moving(GitHub):
            def __call__(self, path):
                answer = super().__call__(path)
                if path.endswith("/logs"):
                    self.pull["head"]["sha"] = OLD
                return answer
        self.github = Moving()
        self.refused("moved while this ran")

    def test_fewer_tests_or_more_skips_than_main_need_a_reason(self):
        every = browser_log(SCENARIOS, edge=True)
        cases = [(evidence.PYTHON[0], python_log(tests=99), "Python tests, ubuntu: 99, main has 100"),
                 (evidence.PYTHON[1], python_log(skipped=3), "Python tests, windows: 3 skipped, main skips 2"),
                 (evidence.PYTHON[0], python_log(js=49), "JavaScript tests, ubuntu: 49, main has 50"),
                 (evidence.PYTHON[1], python_log(js_skipped=1), "JavaScript tests, windows: 1 skipped"),
                 (evidence.PYTHON[1], python_log(todo=1), "JavaScript tests, windows: 1 skipped"),
                 (evidence.EDGE, every.replace("AREA work 1 ", "AREA work 0 "), "work: none ran"),
                 (evidence.EDGE, every.replace("AREA accela 9", "AREA accela 8"),
                  "Browser scenarios, Edge: accela: 8, main has 9"),
                 (evidence.CHROMIUM[2], browser_log(["issuance", "accela"]).replace("AREA accela 9", "AREA accela 8"),
                  "Browser scenarios, Chromium: accela: 8, main has 9")]
        for name, log, expected in cases:
            with self.subTest(expected):
                self.github = GitHub()
                self.github.set_log(name, log)
                self.refused(expected)
                self.refused(expected, "pr", "9", "--reason", " ")
                code, said = ask(self.github, "pr", "9", "--reason", "two merged into one")
                self.assertEqual(code, 1 if "none ran" in expected else 0, said)
                self.assertIn(expected, said)
                if code == 0:
                    self.assertRegex(said.splitlines()[-1],
                                     "^PASSED, with fewer tests allowed: two merged into one: .*" + expected)

    def test_a_loss_in_one_area_is_not_hidden_by_a_gain_in_another(self):
        for name, log in ((evidence.EDGE, browser_log(SCENARIOS, True)),
                          (evidence.CHROMIUM[2], browser_log(["issuance", "accela"]))):
            self.github = GitHub()
            self.github.set_log(name, log.replace("AREA accela 9", "AREA accela 8")
                                .replace("AREA issuance 8", "AREA issuance 9"))
            self.assertRegex(self.refused("accela: 8, main has 9"), "FAILED: 1")

    def test_a_reason_that_was_not_needed_changes_nothing(self):
        self.assertRegex(ask(self.github, "pr", "9", "--reason", "x")[1], "\nPASSED$")

    def test_a_reason_excuses_nothing_else(self):
        self.github.job(evidence.EDGE)["conclusion"] = "failure"
        self.refused("Edge on Windows: failure", "pr", "9", "--reason", "it was slow")

    def test_more_tests_than_main_pass(self):
        self.github.set_log(evidence.PYTHON[0], python_log(tests=101, skipped=0))
        self.assertEqual(ask(self.github)[0], 0)

    def test_skip_reason_cannot_excuse_a_suite_that_executed_nothing(self):
        for log, expected in ((python_log(skipped=100), "Python tests: none executed"),
                              (python_log(skipped=101), "Python tests: none executed"),
                              (python_log(js_skipped=50), "JavaScript tests: none executed"),
                              (python_log(js_skipped=42, todo=8), "JavaScript tests: none executed")):
            with self.subTest(log=log):
                self.github.set_log(evidence.PYTHON[1], log)
                self.refused(expected, "pr", "9", "--reason", "synthetic skip change")

    def test_empty_or_unknown_logs_fail(self):
        name, good = evidence.PYTHON[1], python_log()
        cases = [("", "Python tests: found 0 times"), (python_log(tests=0), "Python tests: none ran"),
                 (python_log(js=0), "JavaScript tests: none ran"),       # `node --test` itself exits 0 then
                 (good.replace("Ran 100 tests", "Ran many tests"), "Python tests: found 0 times"),
                 (good + good, "found 2 times"),
                 (good.replace("OK (skipped=2)", "FAILED (failures=1)"), "Python OK line: found 0 times"),
                 (good.replace("OK (skipped=2)", "OK (expected failures=1)"), "Python OK line: found 0 times"),
                 (good.replace("# fail 0", "# fail 1"), "do not add up"),
                 (good.replace("# cancelled 0", "# cancelled 1"), "do not add up"),
                 (good.replace("# pass 50", "# pass 49"), "do not add up"),
                 (good.replace("# todo 0", ""), "JavaScript todo: found 0 times")]
        for log, expected in cases:
            with self.subTest(expected):
                self.github.set_log(name, log)
                self.refused("windows-latest: .*" + expected)

    def test_browser_logs_name_every_area_once_and_edge_says_so(self):
        some = [area for area in SCENARIOS if area != "work"]
        for name, log, expected in (
                (evidence.EDGE, browser_log(some, True), "browser areas"),
                (evidence.EDGE, browser_log(SCENARIOS), "nothing says that Edge ran"),
                (evidence.CHROMIUM[3], browser_log(["screen"]), "browser areas"),
                (evidence.CHROMIUM[3], browser_log(["screen", "work", "work"]), "browser areas"),
                (evidence.CHROMIUM[3], "", "browser areas")):
            with self.subTest(name, expected=expected):
                self.github = GitHub()
                self.github.set_log(name, log)
                self.refused(expected)

    def test_main_itself_must_be_green(self):
        self.github.job(evidence.ZIP, 1)["conclusion"] = "failure"
        self.github.runs[MAIN][0]["conclusion"] = "failure"
        self.assertIn("main's own checks: failure", self.refused("main: Build staff zip: failure"))
        self.github = GitHub()
        self.github.job(evidence.ZIP, 1).update(status="in_progress", conclusion=None)
        self.github.runs[MAIN][0].update(status="in_progress", conclusion=None)
        self.assertIn("main's own checks: running", self.refused("main: Build staff zip: running"))

    def test_main_without_numbers_cannot_be_compared(self):
        self.github.set_log(evidence.EDGE, "", run=1)
        self.refused("main: Browser in Edge on Windows: browser areas")
        self.github = GitHub()
        self.github.runs[MAIN] = []
        self.refused("main: no CI run for bbbbbbb")

    def test_unreadable_answers_fail(self):
        def broken(answer):
            def api(path):
                if "/jobs?" in path:
                    return answer
                return GitHub()(path)
            return api
        for answer, expected in (("", "not JSON"), ("<html>", "not JSON"), ("[]", "not recognised"),
                                 ("null", "not recognised"), ("{}", "not recognised"),
                                 ('{"total_count": 9, "jobs": []}', "0 of 9 received"),
                                 ('{"total_count": 1, "jobs": [{}]}', "not recognised")):
            with self.subTest(answer):
                code, said = ask(broken(answer))
                self.assertEqual(code, 1, said)
                self.assertRegex(said, "FAIL .*" + expected)

        def refused(path):
            raise evidence.Unreadable("GitHub did not answer")
        self.assertEqual(ask(refused)[0], 1)

    def test_a_failure_on_the_second_page_is_seen(self):
        extra = [dict(self.github.job(evidence.EDGE), name="Extra %d" % n) for n in range(100)]
        extra[-1]["conclusion"] = "failure"
        self.github.jobs[2] += extra
        self.refused("Extra 99: failure")

    def test_the_checks_are_those_of_the_workflow(self):
        with open(os.path.join(ROOT, ".github", "workflows", "ci.yml"), encoding="utf-8") as handle:
            ci = handle.read()
        names = re.findall(r"^    name: (.+)$", ci, re.M)
        systems = re.search(r"^ +os: \[(.+)\]$", ci, re.M)[1].split(", ")
        versions = re.findall(r'"([\d.]+)"', re.search(r"^ +python: \[(.+)\]$", ci, re.M)[1])
        groups = re.findall(r"^ +- areas: (.+)$", ci, re.M)
        made = []
        for name in names:
            if "matrix.os" in name:
                made += ["Python %s on %s" % (v, s) for v in versions for s in systems]
            elif "matrix.areas" in name:
                made += ["Browser " + group for group in groups]
            else:
                made.append(name)
        self.assertEqual(sorted(made), sorted(evidence.CHECKS))


class MainTests(unittest.TestCase):

    def test_main_needs_its_staff_zip(self):
        github = GitHub()
        code, said = ask(github, "main")
        self.assertEqual(code, 0, said)
        github.job(evidence.ZIP, 1)["conclusion"] = "skipped"
        code, said = ask(github, "main")
        self.assertEqual(code, 1)
        self.assertIn("FAIL Build staff zip: skipped", said)

    def test_main_needs_its_numbers(self):
        github = GitHub()
        github.set_log(evidence.EDGE, "", run=1)
        self.assertEqual(ask(github, "main")[0], 1)


class Repository:
    """A small real repository in a temporary folder."""

    def __init__(self, case):
        folder = tempfile.TemporaryDirectory()
        case.addCleanup(folder.cleanup)
        self.root = folder.name
        self.git("init", "-q", "-b", "main")

    def git(self, *args):
        return evidence.git("-c", "user.name=Pat Example", "-c", "user.email=pat@example.com",
                            "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", *args, root=self.root)

    def commit(self, **files):
        for name, content in files.items():
            with open(os.path.join(self.root, name), "wb") as handle:
                handle.write(content)
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", "x")
        return self.git("rev-parse", "HEAD").decode().strip()

    def __call__(self, *args):
        return b"" if args[0] == "fetch" else self.git(*args)


class PatchTests(unittest.TestCase):

    def setUp(self):
        self.repo = Repository(self)
        self.lines = [b"line %d\n" % n for n in range(60)]
        self.base = self.repo.commit(page=b"".join(self.lines), picture=b"\0one")
        self.seen = self.change(b"new\n")

    def change(self, text, start=None, picture=b"\0two"):
        self.repo.git("checkout", "-q", "--detach", start or self.base)
        with open(os.path.join(self.repo.root, "page"), "rb") as handle:
            page = handle.read()
        return self.repo.commit(page=page.replace(b"line 40\n", text), picture=picture)

    def same(self, base, head):
        return evidence.same_patch(self.repo, base, head, self.base, self.seen)

    def test_the_patch_survives_main_moving_in_other_files_but_no_change_of_its_own(self):
        self.repo.git("checkout", "-q", "main")
        main = self.repo.commit(other=b"x\n")
        self.assertTrue(self.same(main, self.change(b"new\n", main)))
        for start in (self.base, main):
            for what, args in (("text", (b"newer\n",)), ("blanks", (b"new \n",)), ("line end", (b"new\r\n",)),
                               ("binary", (b"new\n", start, b"\0six"))):
                with self.subTest(what, start=start):
                    self.assertFalse(self.same(start, self.change(args[0], start, *args[2:])))

    def test_main_moving_in_the_same_file_needs_v_again(self):
        self.repo.git("checkout", "-q", "main")
        main = self.repo.commit(page=b"".join([b"added\n"] + self.lines))
        self.assertFalse(self.same(main, self.change(b"new\n", main)))

    def test_the_same_line_in_another_function_is_another_patch(self):
        # V's hold on #339: main had moved, in another file only.
        body = b"    a = 1\n    b = 2\n    c = 3\n    d = 4\n    return a\n\n\n"
        issue, email = b"def issue():\n", b"def email():\n"
        start = self.repo.commit(m=issue + body + email + body)
        changed = body.replace(b"    d", b"    SKIP = 1\n    d")
        seen = self.repo.commit(m=issue + changed + email + body)
        self.repo.git("checkout", "-q", "--detach", start)
        main = self.repo.commit(other=b"main moved\n")
        head = self.repo.commit(m=issue + body + email + changed)
        self.assertFalse(evidence.same_patch(self.repo, main, head, start, seen))

    def test_the_same_lines_added_in_another_place_are_another_patch(self):
        start = self.repo.commit(page=b"a\nb\nc\nd\n" * 20)
        self.repo.commit(page=b"a\nb\nc\nd\n" * 5 + b"new\n" + b"a\nb\nc\nd\n" * 15)
        first = self.repo.git("rev-parse", "HEAD").decode().strip()
        self.repo.git("checkout", "-q", "--detach", start)
        second = self.repo.commit(page=b"a\nb\nc\nd\n" * 15 + b"new\n" + b"a\nb\nc\nd\n" * 5)
        self.assertFalse(evidence.same_patch(self.repo, start, first, start, second))

    def test_a_commit_with_nothing_of_its_own_fails(self):
        with self.assertRaisesRegex(evidence.Unreadable, "changes nothing"):
            self.same(self.base, self.base)

    def test_the_answer_reaches_the_exit_code(self):
        for changed in (False, True):
            github = GitHub()

            def run_git(*args):
                return b"" if args[0] == "fetch" else b"+other\n" if changed and args[-1] == OLD else b"+one\n"
            code, said = ask(github, "pr", "9", "--verified", OLD[:7], run_git=run_git)
            self.assertEqual(code, int(changed), said)
            self.assertIn("DIFFERS from" if changed else "own patch equals", said)


class LocalTests(unittest.TestCase):

    def setUp(self):
        self.repo = Repository(self)
        for folder in ("docs", os.path.join("docs", "swarm")):
            os.mkdir(os.path.join(self.repo.root, folder))
        for name in (("DECISION_COVERAGE.json",), ("swarm", "BACKLOG.md"), ("swarm", "HISTORY.md")):
            text = {"DECISION_COVERAGE.json": '{"phases": [{"env": "DV1"}]}', "BACKLOG.md": BACKLOG,
                    "HISTORY.md": HISTORY}[name[-1]]
            with open(os.path.join(self.repo.root, "docs", *name), "w", encoding="utf-8") as handle:
                handle.write(text)
        self.base = self.repo.commit()
        self.repo.commit(page=b"fine\n")
        self.ran, self.exits, self.meanwhile = [], {}, lambda: None

    def local(self, base=None, environ=None, seed=None):
        def run(command, **options):
            self.ran.append(command)
            if command[0] == "git":
                return subprocess.run(command, **options)
            self.meanwhile()
            return subprocess.CompletedProcess(command, self.exits.get(command[1], 0), b"")
        return evidence.local_evidence(base or self.base, seed, self.repo.root, environ or {}, run, lambda line: None)

    def test_a_clean_commit_passes(self):
        self.assertEqual(self.local(), [])
        self.assertEqual([c[1:] for c in self.ran[1:]], [["tools/city_baseline.py"]])

    def test_the_replay_runs_with_its_seed_and_can_fail(self):
        self.exits["tools/decision_replay.py"] = 1
        self.assertRegex(" ".join(self.local(seed=7)), "--seed 7 --browser: exit 1")

    def test_a_passing_replay_still_names_what_did_not_run(self):
        said = []

        def run(command, **options):
            if command[0] == "git":
                return subprocess.run(command, **options)
            return subprocess.CompletedProcess(command, 0, b"DV3 x ... NOT RUN (0 of 1)\nNOT RUN on this system: DV3 x\n")
        self.assertEqual(evidence.local_evidence(self.base, 7, self.repo.root, {}, run, said.append), [])
        self.assertIn("    NOT RUN on this system: DV3 x", said)

    def test_each_failure_is_reported(self):
        self.exits["tools/city_baseline.py"] = 3
        self.assertRegex(" ".join(self.local()), "city_baseline.py: exit 3")
        self.exits.clear()
        self.assertRegex(" ".join(self.local(environ={"DV1_CASE": "R1"})), "clear DV1_CASE")
        self.assertRegex(" ".join(self.local(environ={"SMOKE_ONLY": "x"})), "clear SMOKE_ONLY")
        self.assertRegex(" ".join(self.local(base="HEAD")), "adds nothing")
        with open(os.path.join(self.repo.root, "page"), "ab") as handle:
            handle.write(b"more\n")
        self.assertRegex(" ".join(self.local()), "uncommitted")
        self.repo.commit(page=b"blank at the end \n")
        self.repo.commit(other=b"later\n")          # not only the last commit is read
        self.assertRegex(" ".join(self.local()), "git diff --check .*: exit")

    def test_a_fault_in_the_backlog_or_a_new_commit_meanwhile_fails(self):
        with open(os.path.join(self.repo.root, "docs", "swarm", "BACKLOG.md"), "a", encoding="utf-8") as handle:
            handle.write("- TRIAL-98-S is nowhere\n")
        self.repo.commit()
        self.assertRegex(" ".join(self.local()), "TRIAL-98-S is not a known task")
        self.meanwhile = lambda: self.repo.commit(page=b"moved\n")
        self.assertRegex(" ".join(self.local()), "HEAD moved")

    def test_a_head_without_the_base_fails(self):
        self.repo.git("checkout", "-q", "--detach", self.base)
        other = self.repo.commit(other=b"main moved\n")
        self.repo.git("checkout", "-q", "main")
        self.assertRegex(" ".join(self.local(base=other)), "does not contain it")


HISTORY = "# History\n\n| Task | PR |\n|---|---|\n| TRIAL-01-S names | #1 |\n\nDropped: TRIAL-02-P.\n"
BACKLOG = """# Backlog

## Now

| Task | Owner | State |
|---|---|---|
| TRIAL-10-S, a script | S | ready |

### TRIAL-10-S · one: command
- Replaces reading; see [history](HISTORY.md#history) and [below](#then) (was TRIAL-09-S)
- TRIAL-11-P: a small one, after TRIAL-02-P and TRIAL-09-S. [Web](https://example.com/#x)

## Then

| ID | What | Depends on |
|---|---|---|
| TRIAL-12-G | a \\| b, [command](#trial-10-s--one-command) | TRIAL-10-S |
| TRIAL-13-G | c | none |
"""


class BacklogTests(unittest.TestCase):

    def faults(self, text, history=HISTORY):
        with tempfile.TemporaryDirectory() as root:
            os.makedirs(os.path.join(root, "docs", "swarm"))
            for name, content in (("BACKLOG.md", text), ("HISTORY.md", history)):
                with open(os.path.join(root, "docs", "swarm", name), "w", encoding="utf-8") as handle:
                    handle.write(content)
            return evidence.backlog_problems(root)

    def test_repository_backlog_passes(self):
        self.assertEqual(evidence.backlog_problems(), [])

    def test_a_sound_backlog_passes(self):
        self.assertEqual(self.faults(BACKLOG), [])

    def test_each_fault_is_found(self):
        cases = [("| TRIAL-13-G | c | none |", "| TRIAL-13-G | none |", "a cell is missing"),
                 ("| TRIAL-13-G | c | none |", "| TRIAL-13-G |  | none |", "a cell is missing"),
                 ("| TRIAL-13-G | c | none |", "| TRIAL-13-G | c | d | none |", "one too many"),
                 ("| TRIAL-13-G | c | none |", "TRIAL-13-G | c | none |", "a cell is missing"),
                 ("| TRIAL-13-G | c | none |", "| TRIAL-13-G | c | none", "a cell is missing"),
                 ("| TRIAL-13-G | c | none |", "| TRIAL-13-G | c | none | more", "one too many"),
                 ("|---|---|---|\n| TRIAL-12", "| TRIAL-12", "dashed line"),
                 ("| TRIAL-13-G |", "| a task |", "no task identifier"),
                 ("| TRIAL-13-G |", "| TRIAL-12-G |", "TRIAL-12-G is listed twice"),
                 ("| TRIAL-13-G |", "| TRIAL-12-P |", "TRIAL-12-P is listed twice"),
                 ("| TRIAL-13-G |", "| TRIAL-11-P |", "TRIAL-11-P is listed twice"),
                 ("| TRIAL-13-G |", "| TRIAL-01-S |", "or as finished"),
                 ("after TRIAL-02-P", "after TRIAL-99-P", "TRIAL-99-P is not a known task"),
                 ("### TRIAL-10-S", "### TRIAL-09-S", "a record of a task no table lists"),
                 ("## Then", "### TRIAL-10-S again\n\n## Then", "a second record"),
                 ("| c | none |", "| c | TRIAL-77-S |", "depends on TRIAL-77-S, which does not exist"),
                 ("(#then)", "(#than)", "no heading for #than"),
                 ("#history)", "#historic)", "no heading for HISTORY.md#historic"),
                 ("(HISTORY.md", "(HISTORIES.md", "HISTORIES.md#history does not exist")]
        for old, new, expected in cases:
            with self.subTest(expected, new=new):
                self.assertEqual(BACKLOG.count(old), 1)
                self.assertRegex("\n".join(self.faults(BACKLOG.replace(old, new))), expected)
        self.assertRegex(" ".join(self.faults("")), "lists no task")

    def test_anchors_are_named_as_on_github(self):
        self.assertEqual(evidence.anchors("# One `x_y` [two](a.md)!\n## Same\n## Same\n```\n# no\n```\n"),
                         {"one-x_y-two", "same", "same-1"})


class CommandTests(unittest.TestCase):

    def test_filters_answer_by_exit_code(self):
        # As tools/check-dashboard.sh calls it.
        clean = {k: v for k, v in os.environ.items() if k != "SMOKE_ONLY" and not k.endswith("_CASE")}
        for extra, code in (({}, 0), ({"SMOKE_ONLY": "x"}, 1), ({"ISSUED_CASE": "x"}, 1)):
            done = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "evidence.py"), "filters"],
                                  env=dict(clean, **extra), capture_output=True)
            self.assertEqual(done.returncode, code, done.stdout + done.stderr)


if __name__ == "__main__":
    unittest.main()
