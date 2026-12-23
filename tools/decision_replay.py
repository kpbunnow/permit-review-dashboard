"""Replay the decision verification suites (DV7; development only).

One command for the whole suite, one phase, one view or one case, with the
fixed seeds the suites use and any extra seed. It reads the coverage
register docs/DECISION_COVERAGE.json and runs, for each phase, in order:

  1. tools/make_<area>_cases.py --check   (the fixtures are current)
  2. python -m unittest discover -s tests -p test_<area>_cases.py   (SQL, probe, server stages)
  3. node --test tests/js/<area>-cases.test.js   (page stages)
     then each extra suite the phase names in "suites", whole (a case id
     selects from the phase's own case fixture only)
  4. with --browser, that phase's browser scenarios (needs the development
     Playwright; see the README)

It stops at the first stage that fails and prints the phase, the stage, the
case and seed it was given, and the command that replays it.

Exit code 0 is not enough for "ok": each stage says which tests ran, and
every skip is printed with its reason. A test the register counts (a
reference under the phase's stages or perturbations) that is skipped or not
reported fails the replay. A reference is the start of a test's name and
stands for one test; the few that stand for more say how many under
"stands_for", so the loss of one of them fails too. The one exception is a test the register lists
under "runs_only_on" for another system: its stage then says NOT RUN when
nothing it counts ran, the last lines repeat it, and the exit code stays 0,
because a named GitHub check runs it.

  python tools/decision_replay.py                       every phase
  python tools/decision_replay.py --phase DV3           one phase
  python tools/decision_replay.py --view needinsp       the phase covering a view
  python tools/decision_replay.py --phase DV1 --case R22 --seed 7
  python tools/decision_replay.py --summary             the coverage summary only
  python tools/decision_replay.py --dry-run             print the commands, run nothing

--summary also appends the summary to $GITHUB_STEP_SUMMARY when it is set
(the CI job's summary page). Synthetic fixtures only; nothing here contacts
a database, a report server, Accela or a mail service.
"""

import argparse
import json
import os
import re
import subprocess
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REGISTER = os.path.join(ROOT, "docs", "DECISION_COVERAGE.json")
REPORT = "REPLAY-REPORT "


def load_register(path=REGISTER):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def files_of(phase):
    """The generator, Python test, page test and case fixture of a phase."""
    area = phase["area"]
    return {
        "generator": "tools/make_%s_cases.py" % area,
        "python": "tests/test_%s_cases.py" % area,
        "js": "tests/js/%s-cases.test.js" % area.replace("_", "-"),
        "fixture": "tests/fixtures/%s_cases.json" % area,
    }


def references(phase):
    """Every test the phase counts, once: its stages and its perturbations."""
    return list(dict.fromkeys(ref for group in ("stages", "perturbations")
                              for refs in phase[group].values() for ref in refs))


def browser_references(phase):
    return [ref for ref in references(phase) if ref.startswith("tools/smoke/")]


def smoke_areas(phase):
    """The browser area files that hold this phase's scenarios."""
    out = []
    for ref in browser_references(phase):
        area = os.path.basename(ref.split("::")[0]).rsplit(".", 1)[0]
        if area not in out:
            out.append(area)
    return out


def scenario_titles(phase):
    """The register gives the distinctive start of each scenario title."""
    return [ref.split("::", 1)[1] for ref in browser_references(phase)]


def smoke_pattern(phase):
    return "^(%s)" % "|".join(re.escape(t).replace(r"\ ", " ") for t in scenario_titles(phase))


def missing_scenarios(phase, output, stands_for=None):
    """The scenario references that did not pass as often as they stand for."""
    passed = {line[5:] for line in output.splitlines() if line.startswith("PASS ")}
    out = []
    for ref in browser_references(phase):
        title = ref.split("::", 1)[1]
        problem = miscounted(ref, sum(1 for t in passed if t.startswith(title)), stands_for)
        if problem:
            out.append(title + problem)
    return out


def miscounted(ref, found, stands_for=None):
    """"" when `found` tests answer the reference, else what is wrong."""
    want = (stands_for or {}).get(ref, 1)
    if found == want:
        return ""
    if found < want:
        return " (%d of %d)" % (found, want)
    return " (%d tests; the register counts %d: make the reference longer, or say so under stands_for)" % (found, want)


def case_ids(phase):
    path = os.path.join(ROOT, files_of(phase)["fixture"])
    with open(path, encoding="utf-8") as fh:
        return [c["id"] for c in json.load(fh).get("cases", [])]


def case_count(phase):
    return len(case_ids(phase))


def choose(register, phase_id=None, view=None):
    phases = register["phases"]
    if phase_id:
        phases = [p for p in phases if p["id"].lower() == phase_id.lower()]
        if not phases:
            raise SystemExit("Unknown phase %s; choose from %s"
                             % (phase_id, ", ".join(p["id"] for p in register["phases"])))
    if view:
        phases = [p for p in phases if view in p["views"]]
        if not phases:
            known = sorted(v for p in register["phases"] for v in p["views"])
            raise SystemExit("No phase covers view %s; covered views: %s" % (view, ", ".join(known)))
    return phases


def steps(phase, case=None, seed=None, browser=False, python=None):
    """[(stage, argv, extra environment)] for one phase."""
    py = python or sys.executable
    f = files_of(phase)
    env = {}
    if case:
        env[phase["env"] + "_CASE"] = case
    if seed is not None:
        env[phase["env"] + "_CASE_SEED"] = str(seed)
    out = [
        ("fixtures", [py, f["generator"], "--check"], {}),
        ("sql, probe and server", [py, "-m", "unittest", "discover", "-s", "tests", "-p",
                                   os.path.basename(f["python"])], dict(env)),
        ("page", ["node", "--test", f["js"]], env),
    ]
    # Suites beside the <area>-cases pair. No case filter: their ids are not
    # in the case fixture, and a filter they ignore would only mislead.
    extra = dict((k, v) for k, v in env.items() if k.endswith("_SEED"))
    for rel in phase.get("suites", []):
        if rel.endswith(".py"):
            cmd = [py, "-m", "unittest", "discover", "-s", "tests", "-p", os.path.basename(rel)]
        else:
            cmd = ["node", "--test", rel]
        out.append((os.path.basename(rel), cmd, dict(extra)))
    if browser:
        out.append(("browser", ["node", "tools/browser_smoke.cjs"] + smoke_areas(phase),
                    {"SMOKE_ONLY": smoke_pattern(phase)}))
    return out


def unreplayed(phase):
    """The tests the phase counts that none of its steps runs."""
    run = {arg.replace("\\", "/").split("/")[-1] for _stage, cmd, _env in steps(phase) for arg in cmd}
    titles = scenario_titles(phase)
    return [ref for ref in references(phase) if not (
        ref.split("::", 1)[1] in titles if ref.startswith("tools/smoke/")
        else os.path.basename(ref.split("::")[0]) in run)]


# ---- What a stage really ran -------------------------------------------------

class _Report(unittest.TextTestResult):
    """Which tests ran and which were skipped, by id."""

    def __init__(self, *args, **kw):
        super().__init__(*args, **kw)
        self.ran, self.skips = set(), []

    def addSuccess(self, test):
        super().addSuccess(test)
        self.ran.add(test.id())

    def addSubTest(self, test, subtest, err):
        super().addSubTest(test, subtest, err)
        self.ran.add(test.id())

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        self.skips.append([getattr(test, "test_case", test).id(), reason])


def run_python_tests(pattern):
    """python -m unittest discover -s tests -p <pattern>, and one line that
    says what ran (its text output does not say it reliably)."""
    sys.path[0] = ROOT
    suite = unittest.defaultTestLoader.discover(os.path.join(ROOT, "tests"), pattern)
    result = unittest.TextTestRunner(resultclass=_Report).run(suite)
    sys.stdout.write("\n%s%s\n" % (REPORT, json.dumps({"ran": sorted(result.ran), "skipped": result.skips})))
    return 0 if result.wasSuccessful() else 1


def reporting(cmd):
    """The command that runs a stage so that it also says what ran."""
    if cmd[1:3] == ["-m", "unittest"]:
        return [cmd[0], "tools/decision_replay.py", "--python-tests", cmd[-1]]
    if cmd[:2] == ["node", "--test"]:
        return ["node", "--test", "--test-reporter=tap"] + cmd[2:]
    return cmd


TAP = re.compile(r"\s*(?:not )?ok \d+ - (.*?)(?: # (SKIP|TODO)\b ?(.*))?$")


def what_ran(cmd, output):
    """({test name}, [[test name, reason]]) of a test stage, or None when the
    output does not say, or no test ran. A node test marked TODO can fail
    unnoticed, so it counts as skipped. For a file without a test, node reports
    the file itself as one: that is no test."""
    if cmd[0] == "node":
        ran, skips = set(), []
        for m in filter(None, map(TAP.match, output.splitlines())):
            name = re.sub(r"\\([\\#])", r"\1", m.group(1))
            if name.replace("\\", "/").split("/")[-1] == os.path.basename(cmd[-1]):
                continue
            if m.group(2):
                skips.append([name, m.group(3) or m.group(2).lower()])
            else:
                ran.add(name)
        return (ran, skips) if ran or skips else None
    lines = [line for line in output.splitlines() if line.startswith(REPORT)]
    if not lines:
        return None
    report = json.loads(lines[-1][len(REPORT):])
    return set(report["ran"]), report["skipped"]


def judge(phase, cmd, output, runs_only_on, stands_for=None, platform=sys.platform):
    """(word, lines, failed) for a test stage that exited 0."""
    found = what_ran(cmd, output)
    if found is None:
        return "NOT RUN", ["the stage does not say which tests ran, or it has none"], True
    ran, skips = found
    skipped = {name for name, _reason in skips}
    python = cmd[0] != "node"
    file = os.path.basename(cmd[-1])
    counted = [ref for ref in references(phase) if os.path.basename(ref.split("::")[0]) == file]
    lines = ["skipped: %s: %s" % (name, reason) for name, reason in skips]
    done, failed = 0, False
    for ref in counted:
        title = ref.split("::", 1)[1]

        def named(names):
            return [n for n in names if (n.split(".")[-1] == title if python else n.startswith(title))]
        if named(skipped):
            only = runs_only_on.get(ref)
            if only and only["system"] != platform:
                lines.append("counted, and expected not to run on %s: %s. It runs on %s, in GitHub's check \"%s\"."
                             % (platform, title, only["system"], only["check"]))
            else:
                failed = True
                lines.append("counted, but skipped: %s" % title)
        elif not miscounted(ref, len(named(ran)), stands_for):
            done += 1
        else:
            failed = True
            lines.append("counted, but not reported by the stage: %s%s"
                         % (title, miscounted(ref, len(named(ran)), stands_for)))
    nothing = not (ran - skipped) or (counted and not done)
    if nothing and not counted:
        failed = True
    count = "%d of the %d tests it counts ran" % (done, len(counted))
    return "%s (%s)" % ("NOT RUN" if nothing else "ok", count), lines, failed


def command_text(argv, env):
    """The shell command a person types to replay one stage."""
    shown = ["python" if a == sys.executable else a for a in argv]
    prefix = " ".join("%s=%s" % (k, _quote(v)) for k, v in sorted(env.items()))
    return (prefix + " " if prefix else "") + " ".join(_quote(a) for a in shown)


def _quote(text):
    return "'%s'" % text if any(c in text for c in " |()^$*") else text


def summary(register):
    """A compact synthetic summary by phase, view, stage and perturbation."""
    stages, kinds = register["stages"], register["perturbations"]
    lines = ["## Decision verification coverage", "",
             "| Phase | Views | Cases | %s | %s |" % (" | ".join(stages), "perturbations"),
             "|---|---|---|%s---|" % ("---|" * len(stages))]
    for p in register["phases"]:
        cells = ["%d" % len(p["stages"][s]) if p["stages"].get(s) else "-" for s in stages]
        kinds_done = [k for k in kinds if p["perturbations"].get(k)]
        lines.append("| %s %s | %s | %d | %s | %d of %d |" % (
            p["id"], p["title"], ", ".join(p["views"]), case_count(p),
            " | ".join(cells), len(kinds_done), len(kinds)))
    rec = register["recovery"]
    lines += ["", "Recovery: " + ", ".join("%s %d" % (k, len(v)) for k, v in rec.items()),
              "Not covered: " + "; ".join(sorted(register["not_covered"]["sources"])
                                          + [t.rstrip(".") for t in register["not_covered"]["stages"]]) + ".",
              "", "Numbers are tests per stage (file::test references in docs/DECISION_COVERAGE.json)."]
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--phase", help="one phase, e.g. DV3")
    ap.add_argument("--view", help="the phase that covers this view id, e.g. needinsp")
    ap.add_argument("--case", help="one case id (needs one phase)")
    ap.add_argument("--seed", type=int, help="one more seed for SQL and page shuffles")
    ap.add_argument("--browser", action="store_true", help="also run the browser scenarios")
    ap.add_argument("--summary", action="store_true", help="print the coverage summary only")
    ap.add_argument("--dry-run", action="store_true", help="print the commands, run nothing")
    ap.add_argument("--python-tests", metavar="PATTERN", help=argparse.SUPPRESS)   # one stage, from reporting()
    args = ap.parse_args(argv)
    if args.python_tests:
        return run_python_tests(args.python_tests)
    register = load_register()
    if args.summary:
        text = summary(register)
        sys.stdout.write(text)
        target = os.environ.get("GITHUB_STEP_SUMMARY")
        if target:
            with open(target, "a", encoding="utf-8") as fh:
                fh.write(text)
        return 0
    phases = choose(register, args.phase, args.view)
    if args.seed is not None and not 0 <= args.seed <= 4294967295:
        ap.error("--seed must be between 0 and 4294967295")
    if args.case and len(phases) != 1:
        raise SystemExit("--case needs one phase: add --phase or --view")
    if args.case and args.case not in case_ids(phases[0]):
        # A filter that matches nothing would pass without checking anything.
        raise SystemExit("%s has no case %s" % (phases[0]["id"], args.case))
    not_run = []
    if args.case and not args.dry_run:
        sys.stdout.write("One case: tests about the whole set return at once and still count as run.\n")
    for phase in phases:
        for stage, cmd, env in steps(phase, args.case, args.seed, args.browser):
            shown = command_text(cmd, env)
            if args.dry_run:
                sys.stdout.write("%s %s: %s\n" % (phase["id"], stage, shown))
                continue
            sys.stdout.write("%s %s ... " % (phase["id"], stage))
            sys.stdout.flush()
            full_env = dict(os.environ)
            # A previous hand replay must never narrow a full run.
            for suffix in ("_CASE", "_CASE_SEED"):
                full_env.pop(phase["env"] + suffix, None)
            full_env.update(env)
            done = subprocess.run(reporting(cmd), cwd=ROOT, env=full_env, capture_output=True, text=True,
                                  encoding="utf-8", errors="replace")
            missing = missing_scenarios(phase, done.stdout, register.get("stands_for")) if stage == "browser" else []
            word, lines, unproven = "ok", [], False
            if not done.returncode and reporting(cmd) != cmd:
                word, lines, unproven = judge(phase, cmd, done.stdout, register.get("runs_only_on", {}),
                                               register.get("stands_for"))
            detail = "".join("    %s\n" % line for line in lines)
            if done.returncode or missing or unproven:
                if missing:
                    sys.stdout.write("Missing browser passes: %s\n" % ", ".join(missing))
                if unproven:
                    sys.stdout.write("%s: FAILED\n%s\n" % (word, detail))
                else:
                    sys.stdout.write("FAILED\n\n%s%s\n" % (done.stdout[-4000:], done.stderr[-4000:]))
                sys.stdout.write("First failing stage: %s, phase %s (%s), case %s, seed %s\nReplay: %s\n"
                                 % (stage, phase["id"], phase["title"], args.case or "all",
                                    "fixed" if args.seed is None else args.seed, shown))
                return 1
            sys.stdout.write("%s\n%s" % (word, detail))
            if word.startswith("NOT RUN"):
                not_run.append("%s %s" % (phase["id"], stage))
    for name in not_run:
        sys.stdout.write("NOT RUN on this system: %s\n" % name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
