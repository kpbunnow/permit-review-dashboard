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

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REGISTER = os.path.join(ROOT, "docs", "DECISION_COVERAGE.json")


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


def smoke_areas(phase):
    """The browser area files that hold this phase's scenarios."""
    out = []
    for ref in phase["stages"].get("browser", []):
        area = os.path.basename(ref.split("::")[0]).rsplit(".", 1)[0]
        if area not in out:
            out.append(area)
    return out


def scenario_titles(phase):
    """The register gives the distinctive start of each scenario title."""
    return [ref.split("::", 1)[1] for ref in phase["stages"]["browser"]]


def smoke_pattern(phase):
    return "^(%s)" % "|".join(re.escape(t).replace(r"\ ", " ") for t in scenario_titles(phase))


def missing_scenarios(phase, output):
    passed = [line[5:] for line in output.splitlines() if line.startswith("PASS ")]
    return [t for t in scenario_titles(phase) if not any(title.startswith(t) for title in passed)]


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
    args = ap.parse_args(argv)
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
            done = subprocess.run(cmd, cwd=ROOT, env=full_env, capture_output=True, text=True,
                                  encoding="utf-8", errors="replace")
            missing = missing_scenarios(phase, done.stdout) if stage == "browser" else []
            if done.returncode or missing:
                if missing:
                    sys.stdout.write("Missing browser passes: %s\n" % ", ".join(missing))
                sys.stdout.write("FAILED\n\n%s%s\n" % (done.stdout[-4000:], done.stderr[-4000:]))
                sys.stdout.write("First failing stage: %s, phase %s (%s), case %s, seed %s\nReplay: %s\n"
                                 % (stage, phase["id"], phase["title"], args.case or "all",
                                    "fixed" if args.seed is None else args.seed, shown))
                return 1
            sys.stdout.write("ok\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
