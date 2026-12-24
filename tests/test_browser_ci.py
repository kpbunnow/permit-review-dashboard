"""CI runs every browser scenario area (6.55): the areas in
tools/browser_smoke.cjs, the files in tools/smoke/ and the CI groups agree.
And CI stops only runs a newer push to the same pull request made obsolete."""
import no_city; no_city.on()  # no test may reach a city server
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as fh:
        return fh.read()


class BrowserAreaTests(unittest.TestCase):

    def areas(self):
        found = re.search(r"const AREAS = \[([^\]]*)\];", _read("tools", "browser_smoke.cjs"))
        self.assertTrue(found)
        return re.findall(r'"([a-z]+)"', found.group(1))

    def test_every_area_file_is_listed(self):
        files = sorted(f[:-4] for f in os.listdir(os.path.join(ROOT, "tools", "smoke"))
                       if f.endswith(".cjs") and f != "common.cjs")
        self.assertEqual(sorted(self.areas()), files)

    def test_ci_runs_each_area_exactly_once(self):
        groups = re.findall(r"^\s+- areas: ([a-z ]+)$", _read(".github", "workflows", "ci.yml"), re.M)
        self.assertGreater(len(groups), 1)
        listed = [a for g in groups for a in g.split()]
        self.assertEqual(sorted(listed), sorted(self.areas()))

    def test_the_combined_result_keeps_its_name(self):
        ci = _read(".github", "workflows", "ci.yml")
        self.assertIn("    name: Browser regressions\n    if: always()\n    needs: [browser, browser-edge]", ci)
        self.assertIn('test "${{ needs.browser.result }}" = "success" && '
                      'test "${{ needs.browser-edge.result }}" = "success"', ci)

    def test_edge_on_windows_runs_every_area(self):
        # 6.57: staff use Edge on Windows; every scenario runs there too.
        ci = _read(".github", "workflows", "ci.yml")
        job = ci[ci.index("  browser-edge:"):ci.index("  browser-all:")]
        self.assertIn("runs-on: windows-latest", job)
        self.assertIn("SMOKE_CHANNEL: msedge", job)
        self.assertIn("run: node tools/browser_smoke.cjs --parallel\n", job)
        self.assertNotIn("SMOKE_ONLY", job)

    def test_audits_run_once_with_the_short_browser_group(self):
        ci = _read(".github", "workflows", "ci.yml")
        job = ci[ci.index("  browser:"):ci.index("  browser-edge:")]
        self.assertEqual(job.count("audits: true"), 1)
        self.assertIn("- areas: screen work\n            audits: true", job)
        for command in ("npm audit --prefix tools/browser --audit-level=low",
                        "node tools/history_payload_audit.cjs", "python tools/history_payload_audit.py",
                        "node --expose-gc tools/history_stream_audit.cjs"):
            self.assertIn("if: matrix.audits\n        run: " + command, job)

    def test_staff_artifact_waits_for_windows_edge_and_the_browser_aggregate(self):
        ci = _read(".github", "workflows", "ci.yml")
        job = ci[ci.index("  release-zip:"):]
        self.assertIn("needs: [test, browser-all]", job)


def concurrency(ci):
    """The workflow's own concurrency settings, {} without any. A job's would
    be indented, and are not read here."""
    if len(re.findall(r"""(?m)^[ \t]*(?:concurrency|"concurrency"|'concurrency')[ \t]*:""", ci)) != 1:
        return {}
    block = re.search(r"(?m)^concurrency:\n((?:  .*\n)+)", ci)
    return dict(line.strip().split(": ", 1) for line in block.group(1).splitlines()) if block else {}


def lint_step(ci):
    """The two commands of the lint step, or None when it is not one plain step
    that runs and can fail its job: a condition on it or on its job, a shell set
    for the step, the job or the workflow, continue-on-error, or anything but
    the two commands themselves, which could hide their result."""
    steps = [s for s in re.split(r"(?m)^(?=      - )", ci) if s.startswith("      - name: Lint (pyflakes)\n")]
    if len(steps) != 1 or "continue-on-error" in ci or re.search(r"""(?m)^[ {]*["']?defaults["']?[ \t]*:""", ci):
        return None
    # The whole job the step is in: no condition of its own may skip it.
    job = [j for j in re.split(r"(?m)^(?=  [\w\"'-]+[ \t]*:)", ci) if "      - name: Lint (pyflakes)\n" in j]
    if len(job) != 1 or re.search(r"""(?m)^    ["']?if["']?[ \t]*:""", job[0]):
        return None
    lines = [line for line in steps[0].splitlines() if line.strip() and not line.strip().startswith("#")]
    keys = [line.strip().split(":")[0] for line in lines[1:] if re.match(r"        \S", line)]
    commands = [line.strip() for line in lines[2:]]
    plain = (r"python -m pip install --require-hashes --only-binary=:all: -r tools/requirements-dev\.txt",
             r"python -m pyflakes [\w. ]+ tests tools")
    return commands if (keys == ["run"] and lines[1] == "        run: |" and len(commands) == 2 and
                        all(re.fullmatch(p, c) for p, c in zip(plain, commands))) else None


class LintStepTests(unittest.TestCase):
    """TRIAL-51: the lint step runs, and a fault it finds fails the job."""

    def test_the_lint_step_runs_and_can_fail(self):
        self.assertIsNotNone(lint_step(_read(".github", "workflows", "ci.yml")))

    def test_a_step_that_is_switched_off_is_seen(self):
        ci = _read(".github", "workflows", "ci.yml")
        name = "      - name: Lint (pyflakes)\n"
        self.assertEqual(ci.count(name), 1)
        for change in ("        if: false\n", "        continue-on-error: true\n", "        shell: bash {0}\n"):
            self.assertIsNone(lint_step(ci.replace(name, name + change)), change)
        self.assertIsNone(lint_step(ci.replace("    steps:\n", "    continue-on-error: true\n    steps:\n", 1)))
        self.assertIsNone(lint_step(ci.replace(name, "")))

    def test_a_job_or_workflow_that_hides_the_result_is_seen(self):
        ci = _read(".github", "workflows", "ci.yml")
        shell = "defaults:\n%s  run:\n%s    shell: bash {0}\n"
        install = "-r tools/requirements-dev.txt\n          python -m pyflakes"
        for old, new in (("  test:\n", "  test:\n    if: false\n"),
                         ("  test:\n", "  test:\n    " + shell % ("    ", "    ")),
                         ("\njobs:\n", "\n" + shell % ("", "") + "jobs:\n"),
                         (install, install.replace("\n", " && exit 0\n")),
                         (install, install.replace("\n", "\n          exit 0\n")),
                         (" tests tools\n\n      - name: Inline", " tests tools || true\n\n      - name: Inline")):
            self.assertEqual(ci.count(old), 1, old)
            self.assertIsNone(lint_step(ci.replace(old, new)), new)
        # `if` after the steps belongs to the job too.
        self.assertEqual(ci.count("\n  browser:\n"), 1)
        self.assertIsNone(lint_step(ci.replace("\n  browser:\n", "    if: false\n\n  browser:\n")))


class ObsoleteRunTests(unittest.TestCase):
    """A new push to a pull request stops that pull request's older run. No
    other run is ever stopped: a push to main has a group of its own."""

    def test_only_an_older_run_of_the_same_pull_request_is_cancelled(self):
        ci = _read(".github", "workflows", "ci.yml")
        self.assertEqual(concurrency(ci), {
            "group": "dashboard-ci-${{ github.run_attempt == '1' && github.event.pull_request.number || github.run_id }}",
            "cancel-in-progress": "${{ github.event_name == 'pull_request' && github.run_attempt == '1' }}"})

    def test_duplicate_job_groups_and_unisolated_retries_fail(self):
        ci = _read(".github", "workflows", "ci.yml")
        for key in ("concurrency:", "concurrency :", '"concurrency":', "'concurrency' :"):
            self.assertFalse(concurrency(ci + "    " + key + " shared\n"), key)
        old = ci.replace("github.run_attempt == '1' && ", "")
        self.assertNotEqual(concurrency(ci), concurrency(old))

    def test_a_group_that_could_stop_main_is_not_accepted(self):
        ci = _read(".github", "workflows", "ci.yml")
        for old, new in (("|| github.run_id", "|| github.ref"), ("${{ github.event_name == 'pull_request' && github.run_attempt == '1' }}", "true"),
                         ("\nconcurrency:\n", "\n# concurrency:\n")):
            self.assertEqual(ci.count(old), 1, old)
            self.assertNotEqual(concurrency(ci.replace(old, new)), concurrency(ci), new)


if __name__ == "__main__":
    unittest.main()
