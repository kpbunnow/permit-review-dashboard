"""Merge one pull request once everything it needs is there (development only).

    python tools/merge_ready.py 417 <full commit> [--minutes 60]

The coordinator's last step (docs/swarm/COORDINATOR.md, "Before a merge"),
whoever wrote the change. It waits for GitHub's checks on that exact commit,
then merges only if

  - the newest review line for that commit on the pull request says PASS, and
  - `tools/evidence.py pr` exits 0 for it.

A PASS counts only as the first line of a comment nobody edited, just so:

    Independent review at `<commit, 7 to 40 digits>`: PASS

Anything that reads like a hold counts wherever it stands: after the last PASS no
comment, new or edited, may say HOLD, NEEDS DECISION or "withdrawn" outside a
quotation. When in doubt it does not merge, and V records a new PASS.
A comment is a record, not proof: every agent posts from the maintainer's account.
"""

import argparse
import re
import subprocess
import sys
import time

import evidence

PASSED = re.compile(r"Independent review at `([0-9a-f]{7,40})`: (?:PASS|\*\*PASS\*\*)(?=$|[.,;])")
HELD = re.compile(r"\b(HOLD|NEEDS DECISION|(?i:withdrawn))\b")
LAST_CHECK = "Browser regressions"      # GitHub starts it last; without it the list is not whole


def review(comments, head):
    """"PASS" when this commit has one and nothing after it holds, "HOLD" when
    something does, "" when there is none. The repository is public, so only the
    maintainer's account counts."""
    passed = held = ""
    for comment in comments:
        if comment["author_association"] != "OWNER":
            continue
        lines = (comment["body"] or "").splitlines() or [""]
        if any(HELD.search(line) for line in lines if not line.lstrip().startswith(">")):
            held = max(held, comment["updated_at"])
            continue
        found = PASSED.match(lines[0])
        if found and head.startswith(found[1]) and comment["updated_at"] == comment["created_at"]:
            passed = max(passed, comment["created_at"])
    return "PASS" if passed > held else "HOLD" if held else ""


def pages(ask, path):
    out, page = [], 1
    while True:
        got = ask("%s?per_page=100&page=%d" % (path, page))
        out += got
        if len(got) < 100:
            return out
        page += 1


def finished(runs):
    """Every check has ended, the summary of the browser jobs included."""
    return any(r["name"] == LAST_CHECK for r in runs) and all(r["status"] == "completed" for r in runs)


def merge(number, head):
    done = subprocess.run(["gh", "api", "-X", "PUT", "%s/pulls/%d/merge" % (evidence.REPO, number),
                           "-f", "sha=" + head, "-f", "merge_method=merge"], capture_output=True, text=True)
    return done.returncode == 0, (done.stdout or done.stderr).strip()[:300]


def run(number, head, minutes, ask, prove, merge=merge, sleep=time.sleep, say=print):
    for turn in range(minutes * 2 + 1):
        if finished(ask("commits/%s/check-runs?per_page=100" % head)["check_runs"]):
            break
        if turn < minutes * 2:
            sleep(30)
    else:
        say("HELD: GitHub's checks did not finish in %d minutes" % minutes)
        return 1
    result = review(pages(ask, "issues/%d/comments" % number), head)
    if result != "PASS":
        say("HELD: the review of %s is %s" % (head[:7], result or "not recorded on the pull request"))
        return 1
    if prove(["pr", str(number), "--head", head]) != 0:
        say("HELD: the evidence does not pass")
        return 1
    ok, answer = merge(number, head)
    say(("MERGED: " if ok else "HELD: GitHub refused the merge: ") + answer)
    return 0 if ok else 1


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("number", type=int)
    parser.add_argument("head")
    parser.add_argument("--minutes", type=int, default=60)
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[0-9a-f]{40}", args.head):
        parser.error("give the full commit, 40 hexadecimal digits")
    try:
        return run(args.number, args.head, args.minutes, lambda path: evidence.ask(evidence.gh, path), evidence.main)
    except evidence.Unreadable as exc:
        print("HELD: %s" % exc)
        return 1


if __name__ == "__main__":
    sys.exit(main())
