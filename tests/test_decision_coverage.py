"""DV7: the decision coverage register stays true (docs/DECISION_COVERAGE.json).

Every database view and report the server serves is covered by a phase or
listed as not covered with a reason; every phase has its generator, tests
and replay variables; every file::test reference names a test that exists;
and the replay command refuses what it cannot check. The page's views are
checked against the register by tests/js/decision-coverage.test.js.
"""

import no_city; no_city.on()  # no test may reach a city server
import copy
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from contextlib import redirect_stdout

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import decision_replay as dr  # noqa: E402
import evidence  # noqa: E402
import serve_dashboard as sd  # noqa: E402

REG = dr.load_register()
REQUIRED_STAGES = ("sql", "server", "page", "browser")


def _read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as fh:
        return fh.read()


def reference_exists(ref):
    """True when file::test names a test in that file."""
    rel, _, name = ref.partition("::")
    if not name or not os.path.exists(os.path.join(ROOT, rel)):
        return False
    text = _read(rel)
    if rel.endswith(".py"):
        return re.search(r"def %s\(" % re.escape(name), text) is not None
    return re.search(r"""\b(?:test|scenario)\(\s*['"]%s""" % re.escape(name), text) is not None


def all_references():
    for p in REG["phases"]:
        for group in ("stages", "perturbations"):
            for kind, refs in p[group].items():
                for ref in refs:
                    yield "%s %s %s" % (p["id"], group, kind), ref
    for section in ("recovery", "performance"):
        for kind, refs in REG[section].items():
            if isinstance(refs, list):
                for ref in refs:
                    yield "%s %s" % (section, kind), ref


class CoverageRegister(unittest.TestCase):
    def test_every_reference_names_a_test_that_exists(self):
        missing = [where + ": " + ref for where, ref in all_references() if not reference_exists(ref)]
        self.assertEqual(missing, [])

    def test_the_check_fails_on_a_reference_to_no_test(self):
        # One changed fact: a renamed or deleted test is caught, then restored.
        good = "tests/test_review_cases.py::test_every_case_matches_by_full_key"
        self.assertTrue(reference_exists(good))
        self.assertFalse(reference_exists(good + "_renamed"))
        self.assertFalse(reference_exists("tests/js/review-cases.test.js::DV9: no such test"))

    def test_every_served_source_is_covered_or_explained(self):
        served = set(sd.DATABASE_VIEWS) | {"report:" + n for n in ("ssrs", "historic", "landuse")}
        self.assertEqual(len(sd.REPORT_ENDPOINTS), 3, "a new report needs a register entry")
        covered = [s for p in REG["phases"] for s in p["sources"]]
        explained = set(REG["not_covered"]["sources"])
        self.assertEqual(sorted(served - set(covered) - explained), [],
                         "a registered source has no decision phase and no reason in not_covered")
        self.assertEqual(sorted((set(covered) | explained) - served), [], "the register names a source the server does not serve")
        self.assertEqual(sorted(set(covered) & explained), [])
        self.assertTrue(all(REG["not_covered"]["sources"].values()), "every exclusion needs a reason")

    def test_every_phase_has_its_files_replay_variables_and_required_stages(self):
        ids = [p["id"] for p in REG["phases"]]
        self.assertEqual(len(ids), len(set(ids)))
        for p in REG["phases"]:
            f = dr.files_of(p)
            for rel in f.values():
                self.assertTrue(os.path.exists(os.path.join(ROOT, rel)), p["id"] + ": " + rel)
            js = _read(f["js"])
            for var in (p["env"] + "_CASE", p["env"] + "_CASE_SEED"):
                self.assertIn("process.env." + var, js, p["id"] + " replay variable " + var)
            for rel in p.get("suites", []):
                self.assertTrue(os.path.exists(os.path.join(ROOT, rel)), p["id"] + ": " + rel)
            for stage in REQUIRED_STAGES:
                self.assertTrue(p["stages"].get(stage), "%s has no %s stage" % (p["id"], stage))
            self.assertEqual(sorted(set(p["stages"]) - set(REG["stages"])), [], p["id"])
            self.assertEqual(sorted(set(p["perturbations"]) - set(REG["perturbations"])), [], p["id"])
            self.assertGreater(dr.case_count(p), 0, p["id"])

    def test_every_case_suite_belongs_to_a_phase(self):
        registered = {dr.files_of(p)["js"] for p in REG["phases"]}
        suites = {"tests/js/" + n for n in os.listdir(os.path.join(ROOT, "tests", "js")) if n.endswith("-cases.test.js")}
        self.assertEqual(sorted(suites - registered), [])
        generators = {dr.files_of(p)["generator"] for p in REG["phases"]}
        made = {"tools/" + n for n in os.listdir(os.path.join(ROOT, "tools")) if re.match(r"make_\w+_cases\.py$", n)}
        self.assertEqual(sorted(made - generators), [])

    def test_the_document_counts_the_cases_there_are(self):
        # TRIAL-14: the numbers in DECISION_VERIFICATION.md went stale unseen.
        text = _read("docs/DECISION_VERIFICATION.md")
        counts = {p["id"]: dr.case_count(p) for p in REG["phases"]}
        said = {}
        for section in re.split(r"(?m)^## ", text)[1:]:
            number = re.search(r"^\*\*Cases\.\*\* (\d+) hand-written ", section, re.M)
            if number:
                said[re.match(r"\w+", section).group()] = int(number.group(1))
        self.assertGreaterEqual(len(said), 7)
        self.assertEqual(said, {phase: counts[phase] for phase in said})
        self.assertRegex(re.sub(r"\s+", " ", text), r"main case lists of the eight suites hold %d cases, including %d certificate cases"
                         % (sum(counts.values()), counts["CO2"]))

    def test_every_recovery_kind_is_covered(self):
        for kind in ("cold_load", "partial", "malformed", "timeout", "stale", "out_of_order", "recovery", "limits"):
            self.assertTrue(REG["recovery"].get(kind), kind)


def stage_run(cmd, skip=(), drop=(), only_skips=False):
    """What a stage that runs `cmd` answers: every test the register counts in
    that file, some of them skipped or left out. For subprocess.run."""
    file = os.path.basename(cmd[-1])
    titles = sorted({ref.split("::", 1)[1] for p in REG["phases"] for ref in dr.references(p)
                     if os.path.basename(ref.split("::")[0]) == file} - set(drop))
    more = {ref.split("::", 1)[1]: n for ref, n in REG["stands_for"].items() if ref.split("::")[0].endswith(file)}
    titles = [t if n == 0 else "%s %d" % (t, n) for t in titles for n in range(more.get(t, 1))]
    skipped = [t for t in titles if only_skips or t in skip]
    ran = [t for t in titles if t not in skipped]
    if cmd[0] == "node" and cmd[1] == "--test":
        rows = ["ok 1 - %s and more" % t.replace("#", "\\#") for t in ran]
        rows += ["ok 2 - %s and more # SKIP planted" % t.replace("#", "\\#") for t in skipped]
        return mock.Mock(returncode=0, stdout="\n".join(rows), stderr="")
    report = {"ran": ["m.C." + t for t in ran], "skipped": [["m.C." + t, "planted"] for t in skipped]}
    return mock.Mock(returncode=0, stdout="noise\n%s%s\n" % (dr.REPORT, json.dumps(report)), stderr="")


WINDOWS_ONLY = "test_inspection_writers_keep_fractions_with_the_same_whole_second_format"


class Replay(unittest.TestCase):
    def run_main(self, *argv):
        out = io.StringIO()
        with redirect_stdout(out):
            rc = dr.main(list(argv))
        return rc, out.getvalue()

    def test_a_dry_run_names_every_stage_with_the_case_and_seed(self):
        rc, text = self.run_main("--dry-run", "--view", "needinsp", "--case", "Q18", "--seed", "7", "--browser")
        self.assertEqual(rc, 0)
        self.assertEqual(text.splitlines(), [
            "DV3 fixtures: python tools/make_issued_cases.py --check",
            "DV3 sql, probe and server: ISSUED_CASE=Q18 ISSUED_CASE_SEED=7 python -m unittest discover -s tests -p test_issued_cases.py",
            "DV3 page: ISSUED_CASE=Q18 ISSUED_CASE_SEED=7 node --test tests/js/issued-cases.test.js",
            # An extra suite runs whole: the seed, never the case filter.
            "DV3 test_active_workflow_database.py: ISSUED_CASE_SEED=7 python -m unittest discover -s tests -p test_active_workflow_database.py",
            "DV3 browser: SMOKE_ONLY='^(DV3: every Issued permits queue lists exactly)' node tools/browser_smoke.cjs issuance",
        ])

    def test_a_partial_browser_run_cannot_pass(self):
        phase = dr.choose(REG, "DV1")[0]
        titles = dr.scenario_titles(phase)
        self.assertGreater(len(titles), 1)
        lines = ["PASS " + t + " and further details" for t in titles]
        browser = mock.Mock(returncode=0, stdout=lines[0] + "\nPASS DV10: unrelated", stderr="")

        def run(cmd, **_kw):
            return browser if "tools/browser_smoke.cjs" in cmd else stage_run(cmd)
        with mock.patch.object(dr.subprocess, "run", side_effect=run):
            rc, text = self.run_main("--phase", "DV1", "--browser")
            self.assertEqual(rc, 1)
            self.assertIn(titles[1], text)
            self.assertIn("First failing stage: browser", text)
            browser.stdout = "\n".join(lines)
            self.assertEqual(self.run_main("--phase", "DV1", "--browser")[0], 0)

    def test_external_case_filters_cannot_silently_narrow_a_replay(self):
        with mock.patch.dict(os.environ, {"SITE_PLAN_CASE": "OLD", "SITE_PLAN_CASE_SEED": "42"}), \
                mock.patch.object(dr.subprocess, "run", side_effect=lambda cmd, **_kw: stage_run(cmd)) as run:
            self.assertEqual(self.run_main("--phase", "DV4")[0], 0)
            self.assertEqual(run.call_count, 3)
            for call in run.call_args_list:
                self.assertNotIn("SITE_PLAN_CASE", call.kwargs["env"])
                self.assertNotIn("SITE_PLAN_CASE_SEED", call.kwargs["env"])
            run.reset_mock()
            self.assertEqual(self.run_main("--phase", "DV4", "--case", "P12", "--seed", "8")[0], 0)
            self.assertEqual(run.call_count, 3)
            for call in run.call_args_list[1:]:
                self.assertEqual(call.kwargs["env"]["SITE_PLAN_CASE"], "P12")
                self.assertEqual(call.kwargs["env"]["SITE_PLAN_CASE_SEED"], "8")

    def test_the_full_suite_runs_every_phase(self):
        rc, text = self.run_main("--dry-run")
        self.assertEqual(rc, 0)
        extra = sum(len(p.get("suites", [])) for p in REG["phases"])
        self.assertEqual(len(text.splitlines()), 3 * len(REG["phases"]) + extra)

    def test_a_replay_runs_every_suite_its_stages_count(self):
        # A suite the register counts but the replay skips would let a broken
        # expectation replay as ok (the browser stage runs with --browser).
        # Perturbations count too, browser scenarios among them (DV8 named one
        # that was never run).
        self.assertEqual([(p["id"], dr.unreplayed(p)) for p in REG["phases"] if dr.unreplayed(p)], [])
        dv8 = dr.choose(REG, "DV8")[0]
        self.assertTrue([r for r in dv8["perturbations"]["sequence"] if r.startswith("tools/smoke/")])
        self.assertRegex("DV8: contacts that arrive after a Refresh in the other view and more", dr.smoke_pattern(dv8))

    def test_a_suite_only_the_perturbations_name_fails_the_guard(self):
        planted = copy.deepcopy(dr.choose(REG, "DV1")[0])
        ref = "tests/js/contact-returns.test.js::planted"
        planted["perturbations"]["swap"] = planted["perturbations"].get("swap", []) + [ref]
        self.assertEqual(dr.unreplayed(planted), [ref])
        planted["suites"].append("tests/js/contact-returns.test.js")
        self.assertEqual(dr.unreplayed(planted), [])

    def replay(self, phase, platform="linux", **planted):
        """One phase; planted: for stage_run, only for the file named `file`."""
        file = planted.pop("file", None)

        def run(cmd, **_kw):
            return stage_run(cmd, **(planted if file in (None, os.path.basename(cmd[-1])) else {}))
        judge = dr.judge
        with mock.patch.object(dr.subprocess, "run", side_effect=run), \
                mock.patch.object(dr, "judge", side_effect=lambda *a: judge(*a, platform=platform)):
            return self.run_main("--phase", phase)

    def test_a_skipped_counted_test_fails_and_is_named(self):
        for file, title in (("test_issued_cases.py", "test_every_case_matches_by_full_key"),
                            ("issued-cases.test.js", "DV3: every case shows its hand-written views")):
            rc, text = self.replay("DV3", file=file, skip=[title])
            self.assertEqual(rc, 1, file)
            self.assertIn("counted, but skipped: " + title, text)
            self.assertRegex(text, r"skipped: .*%s.*: planted" % re.escape(title))
            self.assertIn("First failing stage", text)

    def test_a_missing_counted_test_fails_and_is_named(self):
        for file, title in (("test_issued_cases.py", "test_the_issued_probes_count_the_list"),
                            ("issued-cases.test.js", "DV3: swapping the same-day results")):
            rc, text = self.replay("DV3", file=file, drop=[title])
            self.assertEqual(rc, 1, file)
            self.assertIn("counted, but not reported by the stage: " + title, text)

    def test_a_reference_that_stands_for_two_tests_does_not_hide_the_loss_of_one(self):
        ref = "tests/js/contact-returns.test.js::DV8: an earlier request that "
        self.assertEqual(REG["stands_for"][ref], 2)
        self.assertEqual(self.replay("DV8")[0], 0)
        dv8, title = dr.choose(REG, "DV8")[0], ref.split("::", 1)[1]
        cmd = ["node", "--test", "tests/js/contact-returns.test.js"]
        full = stage_run(cmd).stdout.splitlines()
        self.assertEqual(sum(title in line for line in full), 2)
        for lost in (0, 1):
            kept = [line for line in full if title not in line] + [[line for line in full if title in line][1 - lost]]
            _word, lines, failed = dr.judge(dv8, cmd, "\n".join(kept), {}, REG["stands_for"])
            self.assertTrue(failed)
            self.assertIn("counted, but not reported by the stage: %s (1 of 2)" % title, lines)
        # A test added under the same start is counted too, or says so.
        _word, lines, failed = dr.judge(dv8, cmd, "\n".join(full + ["ok 9 - %sis new" % title]), {}, REG["stands_for"])
        self.assertTrue(failed)
        self.assertIn("(3 tests; the register counts 2", "".join(lines))
        # Browser scenarios the same way.
        passed = ["PASS " + t for t in dr.scenario_titles(dv8)]
        self.assertEqual(dr.missing_scenarios(dv8, "\n".join(passed), REG["stands_for"]), ["DV8: returning to  (1 of 2)"])
        passed.append("PASS DV8: returning to the other view")
        self.assertEqual(dr.missing_scenarios(dv8, "\n".join(passed), REG["stands_for"]), [])

    def test_only_a_counted_reference_stands_for_more_than_one_test(self):
        counted = {ref for p in REG["phases"] for ref in dr.references(p)}
        for ref, n in REG["stands_for"].items():
            self.assertIn(ref, counted)
            self.assertGreater(n, 1, ref)

    def test_the_online_permits_scope_is_replayed_with_both_of_its_phases(self):
        # Ready To Issue and No review needed (DV1) leave out what Zoning lists.
        suite = "tests/js/online-permits-scope.test.js"
        for phase in ("DV1", "DV2"):
            p = dr.choose(REG, phase)[0]
            self.assertIn(suite, p["suites"])
            self.assertTrue([r for r in dr.references(p) if r.startswith(suite)])
        zoning = suite + "::Zoning and Sign/Letter permits stay out; Historic permits qualify"
        self.assertIn(zoning, dr.references(dr.choose(REG, "DV1")[0]))

    def test_a_stage_with_only_skips_is_not_ok(self):
        rc, text = self.replay("DV3", file="test_issued_cases.py", only_skips=True)
        self.assertEqual(rc, 1)
        self.assertRegex(text, r"DV3 sql, probe and server \.\.\. NOT RUN \(0 of the \d+ tests it counts ran\): FAILED")
        self.assertNotRegex(text, r"server \.\.\. ok")

    def test_a_stage_that_does_not_say_what_ran_is_not_ok(self):
        with mock.patch.object(dr.subprocess, "run", return_value=mock.Mock(returncode=0, stdout="", stderr="")):
            rc, text = self.run_main("--phase", "DV3")
        self.assertEqual(rc, 1)
        self.assertIn("the stage does not say which tests ran", text)

    def test_the_windows_test_reads_as_not_run_elsewhere_and_must_run_there(self):
        planted = {"file": "test_active_workflow_database.py", "skip": [WINDOWS_ONLY]}
        rc, text = self.replay("DV3", **dict(planted))
        self.assertEqual(rc, 0, text)
        self.assertIn("test_active_workflow_database.py ... NOT RUN (0 of the 1 tests it counts ran)", text)
        self.assertIn("expected not to run on linux", text)
        self.assertIn("GitHub's check \"Python 3.14 on windows-latest\"", text)
        self.assertEqual(text.splitlines()[-1], "NOT RUN on this system: DV3 test_active_workflow_database.py")
        rc, text = self.replay("DV3", platform="win32", **dict(planted))
        self.assertEqual(rc, 1, "on Windows itself the skip is a failure")
        rc, text = self.replay("DV3", platform="win32")
        self.assertEqual((rc, "NOT RUN" in text), (0, False))
        # Left out altogether is never expected, on any system.
        self.assertEqual(self.replay("DV3", file=planted["file"], drop=[WINDOWS_ONLY])[0], 1)

    def test_each_test_for_one_system_is_counted_and_a_named_check_runs_it(self):
        counted = {ref for p in REG["phases"] for ref in dr.references(p)}
        for ref, only in REG["runs_only_on"].items():
            rel, name = ref.split("::")
            self.assertIn(ref, counted)
            self.assertIn(only["check"], evidence.CHECKS)
            self.assertTrue(only["why"])
            self.assertEqual(only["system"], "win32")
            before = _read(rel).split("def %s(" % name)[0]
            self.assertRegex(before[before.rindex("\nclass ") - 300:], r'skipUnless\(sys\.platform == "win32"')

    def test_the_real_runners_say_what_ran(self):
        # Planted suites through the real unittest and node runners.
        with tempfile.TemporaryDirectory() as d:
            for name in ("tools", "tests"):
                os.mkdir(os.path.join(d, name))
            shutil.copy(os.path.join(ROOT, "tools", "decision_replay.py"), os.path.join(d, "tools"))
            with open(os.path.join(d, "tests", "test_planted.py"), "w", encoding="utf-8") as fh:
                fh.write("import unittest\n\n\nclass A(unittest.TestCase):\n    def test_ran(self):\n        print('... ok')\n\n"
                         "    @unittest.skip('no reason today')\n    def test_skipped(self):\n        pass\n\n"
                         "    def test_parts(self):\n        for n in range(2):\n            with self.subTest(n=n):\n"
                         "                if n:\n                    self.skipTest('one part')\n\n\n"
                         "class B(unittest.TestCase):\n    @classmethod\n    def setUpClass(cls):\n"
                         "        raise unittest.SkipTest('whole class')\n\n    def test_never(self):\n        pass\n")
            js = os.path.join(d, "planted.test.js")
            with open(js, "w", encoding="utf-8") as fh:
                fh.write("const test = require('node:test');\ntest('ran # 1', () => {});\n"
                         "test('skipped one', {skip: 'no reason today'}, () => {});\ntest('todo one', {todo: true}, () => {});\n")
            env = {k: v for k, v in os.environ.items() if k != "NODE_TEST_CONTEXT"}

            def run(cmd):
                done = subprocess.run(dr.reporting(cmd), cwd=d, env=env, capture_output=True, text=True, encoding="utf-8")
                self.assertEqual(done.returncode, 0, done.stderr)
                return dr.what_ran(cmd, done.stdout)
            ran, skips = run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_planted.py"])
            self.assertEqual(ran, {"test_planted.A.test_ran", "test_planted.A.test_parts"})
            self.assertEqual(sorted(reason for _name, reason in skips), ["no reason today", "one part", "whole class"])
            self.assertIn(["test_planted.A.test_skipped", "no reason today"], skips)
            ran, skips = run(["node", "--test", js])
            self.assertEqual(ran, {"ran # 1"})
            self.assertEqual(skips, [["skipped one", "no reason today"], ["todo one", "todo"]])
            # A file without a test: node reports the file as one that passed.
            empty = os.path.join(d, "empty.test.js")
            with open(empty, "w", encoding="utf-8") as fh:
                fh.write("'use strict';\n")
            cmd = ["node", "--test", empty]
            self.assertIsNone(run(cmd))
            planted = {"stages": {}, "perturbations": {}}
            word, _lines, failed = dr.judge(planted, cmd, "ok 1 - %s\n" % empty.replace("\\", "\\\\"), {})
            self.assertEqual((word, failed), ("NOT RUN", True))

    def test_an_extra_suite_that_fails_fails_the_replay(self):
        def run(cmd, **_kw):
            return mock.Mock(returncode=1, stdout="", stderr="") if "test_arrival_days.py" in cmd else stage_run(cmd)
        with mock.patch.object(dr.subprocess, "run", side_effect=run):
            rc, text = self.run_main("--phase", "DV6", "--case", "P4", "--seed", "7")
        self.assertEqual(rc, 1)
        self.assertIn("First failing stage: test_arrival_days.py", text)
        self.assertIn("Replay: ARRIVAL_CASE_SEED=7 python -m unittest", text)

    def test_it_refuses_what_it_cannot_check(self):
        for argv in (["--phase", "DV9"], ["--view", "nosuchview"], ["--case", "R22"],
                     ["--phase", "DV1", "--case", "NOPE"]):
            with self.assertRaises(SystemExit, msg=argv):
                self.run_main("--dry-run", *argv)

    def test_the_summary_lists_every_phase_and_writes_the_ci_page(self):
        with tempfile.TemporaryDirectory() as d:
            target = os.path.join(d, "summary.md")
            old = os.environ.get("GITHUB_STEP_SUMMARY")
            os.environ["GITHUB_STEP_SUMMARY"] = target
            try:
                rc, text = self.run_main("--summary")
            finally:
                if old is None:
                    del os.environ["GITHUB_STEP_SUMMARY"]
                else:
                    os.environ["GITHUB_STEP_SUMMARY"] = old
            self.assertEqual(rc, 0)
            with open(target, encoding="utf-8") as fh:
                self.assertEqual(fh.read(), text)
        for p in REG["phases"]:
            self.assertIn("| %s %s |" % (p["id"], p["title"]), text)


if __name__ == "__main__":
    unittest.main()
