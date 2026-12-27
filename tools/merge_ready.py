"""Merge one pull request once everything it needs is there (development only).

    python tools/merge_ready.py 417 <full commit> [--minutes 60]

The coordinator's last step (docs/swarm/COORDINATOR.md, "Before a merge"),
whoever wrote the change. It waits for GitHub's checks on that exact commit,
then merges only if

  - the newest review line for that commit on the pull request says PASS, and
  - `tools/evidence.py pr` exits 0 for it.

The review line, in a comment of its own or with more text around it:

    Independent review at `<commit, 7 to 40 digits>`: PASS

HOLD in its place blocks until a later line for the same commit says PASS. A
comment is a record, not proof: every agent posts from the maintainer's account.
"""

import argparse
import re
import subprocess
import sys
import time

import evidence

REVIEW = re.compile(r"(?mi)^[ >*]*independent review at `?([0-9a-f]{7,40})`?:?[ *]*(PASS|HOLD|NEEDS DECISION)\b")
LAST_CHECK = "Browser regressions"      # GitHub starts it last; without it the list is not whole


def review(comments, head):
    """The newest recorded result for this commit, or "" when there is none.
    The repository is public, so only the maintainer's account counts."""
    found = [m for c in sorted(comments, key=lambda c: c["created_at"]) for m in REVIEW.finditer(c["body"] or "")
             if c["author_association"] == "OWNER" and head.startswith(m[1].lower())]
    return found[-1][2].upper() if found else ""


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
