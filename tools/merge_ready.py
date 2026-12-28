"""Merge one pull request once everything it needs is there (development only).

    python tools/merge_ready.py 417 <full commit> [--minutes 60]
    python tools/merge_ready.py 417 <full commit> --reviews

The coordinator's last step (docs/swarm/COORDINATOR.md, "Before a merge"),
whoever wrote the change. It waits for GitHub's checks on that exact commit,
then merges only if

  - the newest review line for that commit on the pull request says PASS,
  - `tools/evidence.py pr` exits 0 for it, and
  - read again right before the merge, the pull request is open, its head and `main`
    are the same, every check passed, no line thread is open and the PASS still stands.

The wait ends as soon as one of these can no longer come true. After the merge it asks
GitHub whether the commit is on `main`. Exit codes: 0 merged and seen on `main`; 1 not
merged; 2 not known: look at the pull request, and do not run it again before that.

The result counts only as the whole first line of a comment, just so:

    Independent review at `<commit, 7 to 40 digits>`: PASS

and only while that comment is the last thing the maintainer's account said on the pull
request: in the conversation, in a review or on a line of the change. Any later one
blocks the merge whatever it says, so no wording of a hold can be missed. A later edit of
a comment blocks too; V then records its PASS anew. GitHub shows no edit of a review
already sent, so the PASS must name each one of the maintainer's account that has text, on
a line of its own below the first, as `--reviews` prints it: its number and the checksum
of its text. A text changed since then no longer matches.
A comment is a record, not proof: every agent posts from the maintainer's account.
"""

import argparse
import hashlib
import json
import re
import subprocess
import sys
import time

import evidence

PASSED = re.compile(r"Independent review at `([0-9a-f]{7,40})`: (?:PASS|\*\*PASS\*\*)\.?")
HELD = re.compile(r"Independent review at `([0-9a-f]{7,40})`: \**(?:HOLD|NEEDS DECISION)\b")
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
    lines = (last["body"] or "").splitlines() or [""]
    found = PASSED.fullmatch(lines[0].rstrip())
    if not found or not head.startswith(found[1]):
        held = HELD.match(lines[0])
        return ("a hold" if held and head.startswith(held[1]) else "not the last word on the pull request")
    if last["updated_at"] != last["created_at"]:
        return "edited; record it anew"
    named = {line.strip() for line in lines[1:]}
    for one in said:
        if one.get("submitted_at") and (one["body"] or "").strip() and review_line(one) not in named:
            return "without the present text of review %s (see --reviews)" % one["id"]
    return "PASS"


def review_line(one):
    return "Review %s read: `%s`" % (one["id"], hashlib.sha256(one["body"].encode("utf-8")).hexdigest())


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


def failed(runs):
    """The checks that ended without passing. The staff zip is built only on `main`."""
    return ["%s: %s" % (r["name"], r["conclusion"]) for r in runs if r["status"] == "completed"
            and r["conclusion"] not in (("success", "skipped") if r["name"] == evidence.ZIP else ("success",))]


def target(ask, number, head):
    """(`main`, why this head can no longer be merged or "")"""
    pull = ask("pulls/%d" % number)
    why = ("already merged" if pull["merged"] else "closed" if pull["state"] != "open" else
           "a draft" if pull["draft"] else
           "at another head, %s" % pull["head"]["sha"][:7] if pull["head"]["sha"] != head else
           "not based on main" if pull["base"]["ref"] != "main" else "")
    return ask("commits/main")["sha"], why and "the pull request is " + why


def checks(ask, head):
    """Each check once, the newest: a pull request closed and opened again has older runs."""
    newest = {}
    for one in ask("commits/%s/check-runs?per_page=100" % head)["check_runs"]:
        if one["name"] not in newest or one["id"] > newest[one["name"]]["id"]:
            newest[one["name"]] = one
    return list(newest.values())


def not_ready(ask, number, head, base):
    """Everything at once, right before the merge: why not, or "". What was said is read last."""
    main, why = target(ask, number, head)
    if why or main != base:
        return why or "main moved to %s" % main[:7]
    runs = checks(ask, head)
    names = [r["name"] for r in runs]
    missing = [name for name in evidence.CHECKS if name != evidence.ZIP and name not in names]
    bad = failed(runs) or ["%s: missing" % name for name in missing]
    if bad or not finished(runs):
        return "the checks do not pass: " + ("; ".join(bad) or "one is running again")
    # Only an answer that says so clearly counts as resolved.
    threads = ask("pulls/%d/ccr/review_threads" % number)
    if not isinstance(threads, list):
        return "the line threads could not be read"
    if any(not (t.get("isResolved") is True or t.get("is_resolved") is True or t.get("resolved") is True)
           for t in threads):
        return "a line thread is not resolved"
    result = review(words(ask, number), head)
    return "" if result == "PASS" else "the review of %s is %s" % (head[:7], result)


def merge(number, head):
    """(the merge commit, "") or (None when GitHub refused, "" when that is not known; its answer)"""
    done = subprocess.run(["gh", "api", "-X", "PUT", "%s/pulls/%d/merge" % (evidence.REPO, number),
                           "-f", "sha=" + head, "-f", "merge_method=merge"], capture_output=True, encoding="utf-8", errors="replace")
    said = (done.stderr if done.returncode else done.stdout or "").strip()[:300]
    if done.returncode:
        return (None if re.search(r"HTTP 4\d\d", done.stderr or "") else ""), said
    try:
        answer = json.loads(done.stdout)
        return (answer["sha"] if answer["merged"] is True and answer["sha"] else ""), said
    except (ValueError, KeyError, TypeError):
        return "", said


def on_main(ask, number, commit):
    """GitHub says merged, by this commit, and `main` contains it (a later commit is fine)."""
    pull = ask("pulls/%d" % number)
    return (pull["merged"] is True and pull["merge_commit_sha"] == commit
            and ask("compare/%s...main?per_page=1" % commit)["behind_by"] == 0)


def still_open(ask, number):
    """An error is no proof that nothing merged: only an open pull request is."""
    try:
        pull = ask("pulls/%d" % number)
        return pull["merged"] is False and pull["state"] == "open"
    except (evidence.Unreadable, KeyError, TypeError):
        return False


def seen_on_main(ask, number, commit, sleep):
    for turn in range(4):               # GitHub's answers can lag a few seconds
        if turn:
            sleep(5)
        try:
            if on_main(ask, number, commit):
                return True
        except (evidence.Unreadable, KeyError, TypeError):
            pass
    return False


def wait(ask, number, head, minutes, sleep):
    """(`main` as it was, why it ended early or "")"""
    base, why = target(ask, number, head)
    if not why and ask("compare/%s...%s?per_page=1" % (base, head))["behind_by"]:
        why = "main is not contained: bring it in first"
    passed = False
    for turn in range(minutes * 2 + 1):
        if turn:
            sleep(30)
            main, why = target(ask, number, head)
            why = why or main != base and "main moved to %s" % main[:7]
        if why:
            return base, why
        runs = checks(ask, head)
        if failed(runs):
            return base, "a check did not pass: " + "; ".join(failed(runs))
        result = review(words(ask, number), head)
        if result == "a hold" or passed and result != "PASS":
            return base, "the review of %s is %s" % (head[:7], result)
        passed = result == "PASS"
        if finished(runs):
            return base, ""
    return base, "GitHub's checks did not finish in %d minutes" % minutes


def run(number, head, minutes, ask, prove, merge=merge, sleep=time.sleep, say=print):
    base, why = wait(ask, number, head, minutes, sleep)
    why = why or not_ready(ask, number, head, base)     # cheap, so before the evidence
    if not why and prove(["pr", str(number), "--head", head]) != 0:
        why = "the evidence does not pass"
    why = why or not_ready(ask, number, head, base)     # again: a hold may arrive while it is read
    if why:
        say("HELD: " + why)
        return 1
    commit, answer = merge(number, head)
    if commit is None and still_open(ask, number):
        say("HELD: GitHub refused the merge: " + answer)
        return 1
    if not commit or not seen_on_main(ask, number, commit, sleep):
        say("NOT KNOWN whether it merged; look at the pull request and do not repeat this: " + answer)
        return 2
    say("MERGED and on main: " + commit)
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("number", type=int)
    parser.add_argument("head")
    parser.add_argument("--minutes", type=int, default=60)
    parser.add_argument("--reviews", action="store_true", help="print the lines a PASS must carry, and stop")
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[0-9a-f]{40}", args.head):
        parser.error("give the full commit, 40 hexadecimal digits")

    def ask(path):
        return evidence.ask(evidence.gh, path)
    try:
        if args.reviews:
            for one in words(ask, args.number):
                if one["author_association"] == "OWNER" and one.get("submitted_at") and (one["body"] or "").strip():
                    print(review_line(one))
            return 0
        return run(args.number, args.head, args.minutes, ask, evidence.main)
    except (evidence.Unreadable, KeyError, TypeError) as exc:   # nothing after the merge raises these
        print("HELD: an answer could not be read: %s" % exc)
        return 1


if __name__ == "__main__":
    sys.exit(main())
