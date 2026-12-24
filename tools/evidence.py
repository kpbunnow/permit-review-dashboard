"""The evidence for one change, in a few lines (TRIAL-75-S; development only).

  python tools/evidence.py pr 338                 what GitHub says about a pull request
      --head SHA        the head you mean; any other is a failure
      --verified SHA    is the pull request's own patch the one V read there?
      --reason "..."    why there are fewer tests or more skips than on main
  python tools/evidence.py main                   the same for main itself, staff zip included
  python tools/evidence.py local                  what GitHub does not run, on the committed HEAD
      --base REF        default origin/main; fetch it first
      --seed N          also the decision replay with the browser (level 4)
  python tools/evidence.py filters                only: is a case filter still set?

Exit code 0 means that everything asked for was found and good. Anything
missing, failed, cancelled, empty, stale, still running, unexpectedly skipped,
unreadable or not recognised gives 1. A merged pull request is compared with
the main it was merged into. A patch that changes a file main has changed since
counts as another patch, and main itself must be green. "Push to green" starts when GitHub created the
run, a second or two after the push.

The test numbers come from the job logs. A step skipped inside a green check
is noticed only when it is one that counts tests.
"""

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = "repos/kpbunnow/permit-review-dashboard"
WORKFLOW = ".github/workflows/ci.yml"

# The checks a merge needs, by name; tests/test_evidence.py compares them with
# the workflow. A list read from the workflow would shrink with it.
PYTHON = ("Python 3.14 on ubuntu-24.04", "Python 3.14 on windows-latest")
CHROMIUM = ("Browser foundation sources filters", "Browser landuse historic inspections",
            "Browser issuance accela", "Browser screen work")
EDGE = "Browser in Edge on Windows"
ZIP = "Build staff zip"
CHECKS = PYTHON + CHROMIUM + (EDGE, "Browser regressions", ZIP)
AREAS = sorted(area for name in CHROMIUM for area in name.split()[1:])


class Unreadable(Exception):
    """An answer that is missing or not what this script knows. Never a pass."""


# ---- GitHub ----------------------------------------------------------------

def gh(path):
    done = subprocess.run(["gh", "api", path], capture_output=True)
    if done.returncode:
        raise Unreadable("GitHub did not answer %s: %s" % (
            path, done.stderr.decode("utf-8", "replace").strip()[:200]))
    return done.stdout.decode("utf-8-sig", "replace")


def ask(api, path):
    try:
        return json.loads(api("%s/%s" % (REPO, path)))
    except ValueError:
        raise Unreadable("the answer to %s is not JSON" % path)


def ask_all(api, path, key):
    """Every page. `gh api --paginate` can stop early without saying so."""
    found, page = [], 1
    while True:
        answer = ask(api, "%s&per_page=100&page=%d" % (path, page))
        found += answer[key]
        if len(found) >= answer["total_count"]:
            return found
        if not answer[key]:
            raise Unreadable("%s: %d of %d received" % (path, len(found), answer["total_count"]))
        page += 1


def newest_run(api, sha, event, branch):
    """The newest CI run for this commit and its jobs, each at its last attempt."""
    runs = [r for r in ask_all(api, "actions/runs?head_sha=" + sha, "workflow_runs")
            if (r["path"], r["event"], r["head_branch"], r["head_sha"]) == (WORKFLOW, event, branch, sha)]
    if not runs:
        raise Unreadable("no CI run for %s" % sha[:7])
    # An older run started again is the latest word on this commit.
    run = max(runs, key=lambda r: (when(r["run_started_at"]), r["id"]))
    jobs = {}
    # A rerun of failed jobs leaves the others at their earlier attempt.
    for job in ask_all(api, "actions/runs/%d/jobs?filter=all" % run["id"], "jobs"):
        if job["head_sha"] != sha:
            raise Unreadable("stale: %s ran on %s" % (job["name"], job["head_sha"][:7]))
        other = jobs.get(job["name"])
        if other and other["run_attempt"] == job["run_attempt"]:
            raise Unreadable("two checks are named %s" % job["name"])
        if not other or other["run_attempt"] < job["run_attempt"]:
            jobs[job["name"]] = job
    return run, jobs, replaced(api, runs, run, jobs)


def replaced(api, runs, run, jobs):
    """Failures on this commit that a later run or attempt replaced. They do
    not count, but must be recorded as flaky."""
    out = ["run %d: %s" % (r["id"], result(r)) for r in runs if r is not run and result(r) != "success"]
    counted = {(job["id"], job["run_attempt"]) for job in jobs.values()}
    for r in runs:
        out += ["run %d, %s, attempt %d: %s" % (r["id"], job["name"], job["run_attempt"], result(job))
                for job in ask_all(api, "actions/runs/%d/jobs?filter=all" % r["id"], "jobs")
                if (job["id"], job["run_attempt"]) not in counted and result(job) not in ("success", "skipped")]
    return out


def result(thing):
    return thing["conclusion"] if thing["status"] == "completed" else "running"


def check_problems(run, jobs, on_main):
    out = ["missing: " + name for name in CHECKS if name not in jobs]
    for name, job in jobs.items():
        allowed = ("success", "skipped") if name == ZIP and not on_main else ("success",)
        if result(job) not in allowed:
            out.append("%s: %s" % (name, result(job)))
    if result(run) != "success":
        out.append("the run as a whole: %s" % result(run))
    return out


def when(text):
    return dt.datetime.fromisoformat(text)


def took(start, end):
    seconds = int((when(end) - when(start)).total_seconds())
    return "%dm%02ds" % divmod(seconds, 60)


def check_lines(run, jobs, others):
    for name in sorted(jobs, key=lambda n: CHECKS.index(n) if n in CHECKS else len(CHECKS)):
        job = jobs[name]
        ran = job["status"] == "completed" and job["conclusion"] != "skipped"
        yield "  %-10s %-38s attempt %d  %s" % (
            result(job), name, job["run_attempt"], took(job["started_at"], job["completed_at"]) if ran else "-")
    ends = [j["completed_at"] for j in jobs.values() if j["conclusion"] == "success"]
    if ends and result(run) == "success":
        end = max(ends, key=when)
        yield "  push to green %s (%s to %s UTC)" % (
            took(run["created_at"], end), run["created_at"][11:19], end[11:19])
    for other in others:
        yield "  also on this head: %s" % other


# ---- Test numbers, from the job logs ----------------------------------------

def one(pattern, lines, what):
    found = [m for m in (re.fullmatch(pattern, line) for line in lines) if m]
    if len(found) != 1:
        raise Unreadable("%s: found %d times, not once" % (what, len(found)))
    return found[0]


def above_zero(number, what):
    if int(number) < 1:
        raise Unreadable("%s: none ran" % what)
    return int(number)


def log_numbers(name, log):
    """{what: (ran, skipped)} from one job's log."""
    lines = [re.sub(r"^\S+Z ", "", line) for line in log.lstrip("\ufeff").splitlines()]
    if name in PYTHON:
        system = name.split()[-1].split("-")[0]
        ran = one(r"Ran (\d+) tests? in .*", lines, "Python tests")[1]
        skipped = one(r"OK(?: \(skipped=(\d+)\))?", lines, "Python OK line")[1]
        js = {key: int(one(r"# %s (\d+)" % key, lines, "JavaScript " + key)[1])
              for key in ("tests", "pass", "fail", "cancelled", "skipped", "todo")}
        # A failing "todo" test does not fail the run, so it counts as skipped.
        js_skipped = js["skipped"] + js["todo"]
        if js["fail"] or js["cancelled"] or js["pass"] + js_skipped != js["tests"]:
            raise Unreadable("JavaScript numbers do not add up: %s" % js)
        # Discovered tests include skips and TODOs. A reason can explain a
        # change in counts, but cannot substitute for a single executed test.
        total = above_zero(ran, "Python tests")
        omitted = int(skipped or 0)
        if omitted >= total:
            raise Unreadable("Python tests: none executed or invalid skip count")
        above_zero(js["tests"], "JavaScript tests")
        if not js["pass"]:
            raise Unreadable("JavaScript tests: none executed")
        return {"Python tests, " + system: (total, omitted),
                "JavaScript tests, " + system: (js["tests"], js_skipped)}
    engine = "Edge" if name == EDGE else "Chromium"
    areas = [re.fullmatch(r"AREA ([a-z]+) (\d+) passed in \d+ ms", line) for line in lines]
    areas = [(m[1], above_zero(m[2], "browser area " + m[1])) for m in areas if m]
    expected = AREAS if name == EDGE else sorted(name.split()[1:])
    if sorted(area for area, _ in areas) != expected:
        raise Unreadable("browser areas %s, expected %s" % (sorted(a for a, _ in areas), expected))
    if name == EDGE and not any(line.startswith("Browser: msedge ") for line in lines):
        raise Unreadable("nothing says that Edge ran")
    return {"Browser scenarios, %s: %s" % (engine, area): (ran, 0) for area, ran in areas}


def job_numbers(api, jobs, name):
    """One check's numbers, or why it has none ("" when it did not pass, which
    check_problems has said)."""
    try:
        if name not in jobs or result(jobs[name]) != "success":
            return ""
        return log_numbers(name, api("%s/actions/jobs/%d/logs" % (REPO, jobs[name]["id"])))
    except Unreadable as err:
        return str(err)


def test_numbers(api, jobs):
    """({what: (ran, skipped)}, problems). Chromium with a group missing is left out."""
    names = PYTHON + CHROMIUM + (EDGE,)
    with ThreadPoolExecutor(len(names)) as pool:
        answers = dict(zip(names, pool.map(lambda name: job_numbers(api, jobs, name), names)))
    problems = ["%s: %s" % (name, found) for name, found in answers.items() if found and isinstance(found, str)]
    total = {}
    for name, found in answers.items():
        if isinstance(found, str) or (name in CHROMIUM and any(isinstance(answers[n], str) for n in CHROMIUM)):
            continue
        total.update(found)
    return total, problems


def summed(numbers):
    """The browser areas of one browser together."""
    out = {}
    for what, (ran, skipped) in numbers.items():
        before = out.get(what.split(":")[0], (0, 0))
        out[what.split(":")[0]] = (before[0] + ran, before[1] + skipped)
    return out


def fewer(numbers, mains):
    out = []
    for what, (ran, skipped) in mains.items():
        mine = numbers.get(what)
        if mine and mine[0] < ran:
            out.append("%s: %d, main has %d" % (what, mine[0], ran))
        if mine and mine[1] > skipped:
            out.append("%s: %d skipped, main skips %d" % (what, mine[1], skipped))
    return out


# ---- The pull request's own patch ---------------------------------------------

def git(*args, root=ROOT):
    done = subprocess.run(["git", *args], cwd=root, capture_output=True)
    if done.returncode:
        raise Unreadable("git %s: %s" % (args[0], done.stderr.decode("utf-8", "replace").strip()[:200]))
    return done.stdout


def own_patch(run_git, base, head):
    """The changes from base to head, byte for byte, with blanks, line numbers
    and file hashes: without those, the same line added to another function
    would look the same (V, #339)."""
    patch = run_git("diff", "--binary", "--full-index", "--no-renames", "--no-ext-diff",
                    "--no-textconv", "--no-color", base, head)
    if not patch.strip():
        raise Unreadable("%s changes nothing of its own" % head[:7])
    return patch


def same_patch(run_git, base, head, verified_base, verified):
    run_git("fetch", "--quiet", "--no-write-fetch-head", "origin", base, head, verified_base, verified)
    return own_patch(run_git, base, head) == own_patch(run_git, verified_base, verified)


# ---- The two answers from GitHub ------------------------------------------------

def pull_target(api, number):
    pull = ask(api, "pulls/%d" % number)
    state = "merged" if pull["merged_at"] else "draft" if pull["draft"] else pull["state"]
    if state == "merged":
        main = ask(api, "commits/" + pull["merge_commit_sha"])["parents"][0]["sha"]
    else:
        main = ask(api, "commits/main")["sha"]
    return pull["head"]["sha"], pull["head"]["ref"], pull["base"]["ref"], main, state


def pull_evidence(api, run_git, number, head=None, verified=None, reason=None, say=print):
    """(problems, what --reason allowed)"""
    problems, allowed = [], ""
    target = actual, branch, base_name, main, state = pull_target(api, number)
    sha = actual
    if head and not actual.startswith(head):
        sha = ask(api, "commits/" + head)["sha"]
        problems.append("wrong head: asked for %s, the pull request is at %s" % (sha[:7], actual[:7]))
    if state not in ("open", "merged"):
        problems.append("it is a draft" if state == "draft" else "it was closed without being merged")
    if base_name != "main":
        problems.append("its base is %s, not main" % base_name)
    compared = ask(api, "compare/%s...%s?per_page=1" % (main, sha))
    base, contained = compared["merge_base_commit"]["sha"], compared["behind_by"] == 0
    if not contained:
        problems.append("main is not contained: %d commits behind %s" % (compared["behind_by"], main[:7]))
    say("Pull request %d  head %s  main %s (%s)" % (
        number, sha, main[:7], "contained" if contained else "NOT contained"))

    numbers = {}
    try:
        run, jobs, others = newest_run(api, sha, "pull_request", branch)
        problems += check_problems(run, jobs, on_main=False)
        for line in check_lines(run, jobs, others):
            say(line)
        numbers, unread = test_numbers(api, jobs)
        problems += unread
    except Unreadable as err:
        problems.append(str(err))
    try:
        main_run, main_jobs, main_others = newest_run(api, main, "push", "main")
        mains, unread = test_numbers(api, main_jobs)
        say("  main's own checks: %s" % result(main_run))
        for other in main_others:
            say("  also on main: %s" % other)
        problems += ["main: " + what for what in check_problems(main_run, main_jobs, on_main=True) + unread]
    except Unreadable as err:
        mains = {}
        problems.append("main: %s" % err)
    shown, mains_shown = summed(numbers), summed(mains)
    for what in sorted(set(shown) | set(mains_shown)):
        say("  %-28s %s, main %s" % (what, count(shown.get(what)), count(mains_shown.get(what))))
    lost = fewer(numbers, mains)
    if lost and (reason or "").strip():
        allowed = "%s: %s" % (reason.strip(), "; ".join(lost))
    else:
        problems += lost

    if verified:
        seen = ask(api, "commits/" + verified)["sha"]
        seen_base = ask(api, "compare/%s...%s?per_page=1" % (main, seen))["merge_base_commit"]["sha"]
        same = same_patch(run_git, base, sha, seen_base, seen)
        say("  own patch %s the one verified at %s" % ("equals" if same else "DIFFERS from", seen[:7]))
        if not same:
            problems.append("the patch is not the one verified at %s" % seen[:7])
    else:
        say("  own patch not compared (no --verified)")
    if pull_target(api, number) != target:
        problems.append("the pull request or main moved while this ran; run it again")
    return problems, allowed


def main_evidence(api, say=print):
    sha = ask(api, "commits/main")["sha"]
    say("main %s" % sha)
    run, jobs, others = newest_run(api, sha, "push", "main")
    for line in check_lines(run, jobs, others):
        say(line)
    numbers, unread = test_numbers(api, jobs)
    for what, pair in sorted(summed(numbers).items()):
        say("  %-28s %s" % (what, count(pair)))
    return check_problems(run, jobs, on_main=True) + unread


def count(pair):
    return "%d (%d skipped)" % pair if pair else "unknown"


# ---- What GitHub does not run ------------------------------------------------------

def set_filters(environ, root=ROOT):
    """Case filters a decision replay can leave in the environment. The names
    come from the register, so that new phases are covered too."""
    with open(os.path.join(root, "docs", "DECISION_COVERAGE.json"), encoding="utf-8") as handle:
        phases = json.load(handle)["phases"]
    return [name for name in ["SMOKE_ONLY"] + [p["env"] + "_CASE" for p in phases] if environ.get(name)]


def filter_problems(environ=os.environ, root=ROOT):
    return ["clear %s: a filtered run is for diagnosis only" % name for name in set_filters(environ, root)]


def local_evidence(base="origin/main", seed=None, root=ROOT, environ=os.environ, run=subprocess.run, say=print):
    head = git("rev-parse", "HEAD", root=root).decode().strip()
    start = git("rev-parse", base + "^{commit}", root=root).decode().strip()
    say("HEAD %s  base %s" % (head, start[:7]))
    problems = filter_problems(environ, root)
    if git("status", "--porcelain", root=root).strip():
        problems.append("there are uncommitted changes; this evidence is for a commit")
    if start == head or git("merge-base", start, head, root=root).decode().strip() != start:
        problems.append("HEAD adds nothing to %s, or does not contain it" % base)
    commands = [["git", "diff", "--check", start, head],
                [sys.executable, "tools/city_baseline.py"]]
    if seed is None:
        say("  not run: the decision replay (level 4 needs --seed N)")
    else:
        commands.append([sys.executable, "tools/decision_replay.py", "--seed", str(seed), "--browser"])
    for command in commands:
        done = run(command, cwd=root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        shown = " ".join(["python" if part == sys.executable else part for part in command])
        say("  exit %d  %s" % (done.returncode, shown))
        if done.returncode:
            say(done.stdout.decode("utf-8", "replace")[-3000:])
            problems.append("%s: exit %d" % (shown, done.returncode))
        else:
            # A replay that passes can still name stages this system cannot run.
            for line in done.stdout.decode("utf-8", "replace").splitlines():
                if line.startswith("NOT RUN"):
                    say("    " + line)
    faults = backlog_problems(root)
    say("  backlog: %s" % ("%d faults" % len(faults) if faults else "sound"))
    if git("rev-parse", "HEAD", root=root).decode().strip() != head:
        problems.append("HEAD moved while this ran; run it again")
    return problems + faults


# ---- The backlog ----------------------------------------------------------------------

TASK = re.compile(r"TRIAL-[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*")
LINK = re.compile(r"\]\(([^)\s]+)\)")


def cells(line):
    return [cell.strip() for cell in re.split(r"(?<!\\)\|", line.strip())[1:-1]]


def tables(lines):
    """Each table as [(line number, text)]. As on GitHub, one lasts until a
    blank line or a heading, so a row that lost its first bar is still in it."""
    table = []
    for number, line in enumerate(lines + [""], 1):
        if line.startswith("|") or (table and line.strip() and not line.startswith("#")):
            table.append((number, line))
        elif table:
            yield table
            table = []


def anchors(text):
    """The names GitHub gives a document's headings."""
    found = {}
    for title in re.findall(r"(?m)^#{1,6} +(.+?) *#*$", re.sub(r"(?ms)^```.*?^```", "", text)):
        title = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", title)
        slug = re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-")
        found[slug] = found.get(slug, -1) + 1
    return {slug + ("-%d" % n if n else "") for slug, last in found.items() for n in range(last + 1)}


def backlog_problems(root=ROOT):
    folder = os.path.join(root, "docs", "swarm")
    with open(os.path.join(folder, "BACKLOG.md"), encoding="utf-8") as handle:
        text = handle.read()
    with open(os.path.join(folder, "HISTORY.md"), encoding="utf-8") as handle:
        history = handle.read()
    lines, problems = text.splitlines(), []

    def fault(number, what):
        problems.append("BACKLOG.md line %d: %s" % (number, what))

    listed, depends = [], []          # (line number, identifier)
    for table in tables(lines):
        head = cells(table[0][1])
        if len(table) < 3 or not re.fullmatch(r"\|(\s*:?-+:?\s*\|)+", table[1][1].strip()):
            fault(table[0][0], "a table needs a heading, a dashed line and a row")
            continue
        for number, line in table:
            row = cells(line)
            whole = line.startswith("|") and line.rstrip().endswith("|")
            if not whole or len(row) != len(head) or not all(row):
                fault(number, "a cell is missing, or there is one too many")
            elif number > table[1][0] and head[0] in ("Task", "ID"):
                name = TASK.match(row[0])
                if name:
                    listed.append((number, name[0]))
                else:
                    fault(number, "no task identifier in the first cell")
                if "Depends on" in head:
                    depends += [(number, task) for task in TASK.findall(row[head.index("Depends on")])]
    if not listed:
        problems.append("BACKLOG.md lists no task")
    for number, line in enumerate(lines, 1):
        name = re.match(r"- (%s):" % TASK.pattern, line)
        if name:
            listed.append((number, name[1]))

    finished = {task for line in history.splitlines() if line.startswith("|")
                for task in TASK.findall(line.split("|")[1])}
    seen, titled = set(), set()
    for number, task in listed:
        # The number identifies a task; the letter is only its lane.
        key = task.split("-")[1]
        if key in seen or key in {done.split("-")[1] for done in finished}:
            fault(number, "%s is listed twice, here or as finished in HISTORY.md" % task)
        seen.add(key)
    names = {task for _, task in listed}
    known = names | set(TASK.findall(history)) | set(re.findall(r"\(was (%s)\)" % TASK.pattern, text))
    for number, line in enumerate(lines, 1):
        title = re.match(r"#+ (%s)" % TASK.pattern, line)
        if title and (title[1] in titled or title[1] not in names):
            fault(number, "a second record of %s, or a record of a task no table lists" % title[1])
        if title:
            titled.add(title[1])
        for task in set(TASK.findall(line)) - known:
            fault(number, ("it depends on %s, which does not exist" if (number, task) in depends
                           else "%s is not a known task") % task)
        for target in LINK.findall(line):
            if re.match(r"[a-z][a-z0-9+.-]*:", target):
                continue
            name, _, anchor = target.partition("#")
            path = os.path.join(folder, name) if name else os.path.join(folder, "BACKLOG.md")
            if not os.path.exists(path):
                fault(number, "%s does not exist" % target)
            elif anchor and name.endswith((".md", "")):
                with open(path, encoding="utf-8") as handle:
                    if anchor not in anchors(handle.read()):
                        fault(number, "no heading for %s" % target)
    return problems


# ---- Command line -------------------------------------------------------------------------

def main(argv=None, api=gh, run_git=git, say=print):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    modes = parser.add_subparsers(dest="mode", required=True)
    pull = modes.add_parser("pr")
    pull.add_argument("number", type=int)
    pull.add_argument("--head")
    pull.add_argument("--verified")
    pull.add_argument("--reason")
    modes.add_parser("main")
    local = modes.add_parser("local")
    local.add_argument("--base", default="origin/main")
    local.add_argument("--seed", type=int)
    modes.add_parser("filters")
    args = parser.parse_args(argv)
    for value in (getattr(args, "head", None), getattr(args, "verified", None)):
        if value is not None and not re.fullmatch(r"[0-9a-f]{7,40}", value):
            parser.error("give a commit as 7 to 40 hexadecimal digits, not %r" % value)
    allowed = ""
    try:
        if args.mode == "pr":
            problems, allowed = pull_evidence(api, run_git, args.number, args.head, args.verified, args.reason, say)
        elif args.mode == "main":
            problems = main_evidence(api, say)
        elif args.mode == "local":
            problems = local_evidence(args.base, args.seed, say=say)
        else:
            problems = filter_problems()
    except Unreadable as err:
        problems = [str(err)]
    except (KeyError, IndexError, TypeError, ValueError) as err:
        problems = ["an answer was not recognised: %s %s" % (type(err).__name__, err)]
    for problem in problems:
        say("FAIL %s" % problem)
    say("FAILED: %d" % len(problems) if problems
        else "PASSED, with fewer tests allowed: " + allowed if allowed else "PASSED")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
