"""Merge one pull request once everything it needs is there (development only).

    python tools/merge_ready.py 417 <full commit> [--minutes 60]

The coordinator's last step (docs/swarm/COORDINATOR.md, "Before a merge"),
whoever wrote the change. It waits for GitHub's checks on that exact commit,
then merges only if

  - the newest review line for that commit on the pull request says PASS, and
  - `tools/evidence.py pr` exits 0 for it.

The result counts only as the whole first line of a comment, just so:

    Independent review at `<commit, 7 to 40 digits>`: PASS

and only while that comment is the last thing the maintainer's account said on the pull
request: in the conversation, in a review or on a line of the change. Any later one
blocks the merge whatever it says, so no wording of a hold can be missed. A later edit of
a comment blocks too; one of a review already sent does not, because GitHub gives only
the time it was sent. V then records its PASS anew.
A comment is a record, not proof: every agent posts from the maintainer's account.
"""

import argparse
import re
import subprocess
import sys
import time

import evidence

PASSED = re.compile(r"Independent review at `([0-9a-f]{7,40})`: (?:PASS|\*\*PASS\*\*)\.?")
LAST_CHECK = "Browser regressions"      # GitHub starts it last; without it the list is not whole


def review(comments, head):
    """"PASS" when the last word on the pull request is one for this commit, else why
    not. The repository is public, so only the maintainer's account counts."""
    said = [c for c in comments if c["author_association"] == "OWNER"]
    if not said:
        return "not recorded on the pull request"
    last = max(said, key=lambda c: c["updated_at"])
    if sum(c["updated_at"] == last["updated_at"] for c in said) > 1:
        return "unclear: two comments at the same second"
    found = PASSED.fullmatch(((last["body"] or "").splitlines() or [""])[0].rstrip())
    if not found or not head.startswith(found[1]):
        return "not the last word on the pull request"
    return "PASS" if last["updated_at"] == last["created_at"] else "edited; record it anew"


def pages(ask, path):
    out, page = [], 1
    while True:
        got = ask("%s?per_page=100&page=%d" % (path, page))
        out += got
        if len(got) < 100:
            return out
        page += 1


def words(ask, number):
    """Everything said on the pull request, wherever GitHub keeps it. A review has only
    the time it was sent, and none while it is unsent: that one counts as the newest."""
    said = pages(ask, "issues/%d/comments" % number) + pages(ask, "pulls/%d/comments" % number)
    for one in pages(ask, "pulls/%d/reviews" % number):
        at = one.get("submitted_at") or "9999"
        said.append({**one, "created_at": at, "updated_at": at})
    return said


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
    for proven in (False, True):        # read again: a hold may arrive while the evidence is read
        result = review(words(ask, number), head)
        if result != "PASS":
            say("HELD: the review of %s is %s" % (head[:7], result))
            return 1
        if not proven and prove(["pr", str(number), "--head", head]) != 0:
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
