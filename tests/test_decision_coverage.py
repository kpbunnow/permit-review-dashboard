"""DV7: the decision coverage register stays true (docs/DECISION_COVERAGE.json).

Every database view and report the server serves is covered by a phase or
listed as not covered with a reason; every phase has its generator, tests
and replay variables; every file::test reference names a test that exists;
and the replay command refuses what it cannot check. The page's views are
checked against the register by tests/js/decision-coverage.test.js.
"""

import no_city; no_city.on()  # no test may reach a city server
import io
import os
import re
import sys
import unittest
from unittest import mock
from contextlib import redirect_stdout

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import decision_replay as dr  # noqa: E402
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

    def test_every_recovery_kind_is_covered(self):
        for kind in ("cold_load", "partial", "malformed", "timeout", "stale", "out_of_order", "recovery", "limits"):
            self.assertTrue(REG["recovery"].get(kind), kind)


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
        with mock.patch.object(dr.subprocess, "run") as run:
            run.return_value = mock.Mock(returncode=0, stdout=lines[0] + "\nPASS DV10: unrelated", stderr="")
            rc, text = self.run_main("--phase", "DV1", "--browser")
            self.assertEqual(rc, 1)
            self.assertIn(titles[1], text)
            self.assertIn("First failing stage: browser", text)
            run.return_value.stdout = "\n".join(lines)
            self.assertEqual(self.run_main("--phase", "DV1", "--browser")[0], 0)

    def test_external_case_filters_cannot_silently_narrow_a_replay(self):
        with mock.patch.dict(os.environ, {"SITE_PLAN_CASE": "OLD", "SITE_PLAN_CASE_SEED": "42"}), \
                mock.patch.object(dr.subprocess, "run", return_value=mock.Mock(returncode=0)) as run:
            self.run_main("--phase", "DV4")
            for call in run.call_args_list:
                self.assertNotIn("SITE_PLAN_CASE", call.kwargs["env"])
                self.assertNotIn("SITE_PLAN_CASE_SEED", call.kwargs["env"])
            run.reset_mock()
            self.run_main("--phase", "DV4", "--case", "P12", "--seed", "8")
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
        skipped = []
        for p in REG["phases"]:
            run = " ".join(" ".join(cmd) for _stage, cmd, _env in dr.steps(p))
            for stage, refs in p["stages"].items():
                for rel in sorted({ref.split("::")[0] for ref in refs}):
                    if stage != "browser" and os.path.basename(rel) not in run:
                        skipped.append("%s %s: %s" % (p["id"], stage, rel))
        self.assertEqual(skipped, [])

    def test_an_extra_suite_that_fails_fails_the_replay(self):
        def run(cmd, **_kw):
            return mock.Mock(returncode=int("test_arrival_days.py" in cmd), stdout="", stderr="")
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
        import tempfile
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
