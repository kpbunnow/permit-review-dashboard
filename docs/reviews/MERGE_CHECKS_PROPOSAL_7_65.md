# Merge checks: proposal and measurements (7.65)

Approved by the maintainer on December 28, 2026 (D-96) and applied (TRIAL-131-C). "Today" below means before that.
GitHub's checks are as they were. The measurements (TRIAL-132-C) changed no file.

## What is wrong today

Read from `tools/merge_ready.py` at `8e33d6d`:

| Today | Consequence |
|---|---|
| While it waits (up to 60 minutes) it looks only at the checks of the commit it was given | A closed pull request, a new head or a moved `main` is noticed only at the end |
| A failed or cancelled check does not end the wait | It waits for the other jobs, then refuses |
| Head, base and checks are read by `evidence.py`, then only the review is read again | `main` or the head can move in between. GitHub refuses a changed head (`sha=`) and, by the ruleset, a branch behind `main`; the script itself proves neither |
| An edit of a review already sent cannot be seen: GitHub's REST answer has no time for it | A PASS edited to a hold inside a *review* would be missed. Comments and line comments are covered |
| Unresolved line threads are not read | An open question on a line blocks only while it is the last word |
| A merge counts as done when the command succeeds | GitHub's `merged` flag and the commit on `main` are not checked |

`tools/evidence.py` needs no change: it already refuses missing, cancelled and failed checks, another head and a moved `main`.

## Proposed rule text

In [COORDINATOR.md](../swarm/COORDINATOR.md), "Before a merge", as new steps 7 and 8:

> 7. **Stop early.** Stop waiting as soon as the pull request closes, its head changes, `main` moves, a required
>    check fails or is cancelled, or V's result is withdrawn. V is not asked to read that head
>    again, except to settle a hold on it or to record an edited result. (V's review of a direct merge is separate.)
> 8. **Prove the merge.** Immediately before merging, read again: open and not a draft, the same head, the same
>    `main`, every required check, every review, comment and line comment, and unresolved threads. Unclear order means hold.
>    Merge only that head. Then confirm GitHub's `merged` flag and that the merge commit is on `main`. If that cannot
>    be confirmed, report it and do not try again.

In [V.md](../swarm/agents/V.md), "What to do", added to step 3:

> For a visible change, first write down what staff should see. Then follow one synthetic record through filter,
> Full details, Back, refresh and Copy list, with one source failing on the way, and compare status, dates,
> completeness and counts.

Results are recorded as comments, as now. **When the maintainer's account has also sent a GitHub review with text**,
V's PASS names that review's number and the checksum of its text. Without it, or when the text no longer matches,
the script refuses: a later edit of a review cannot be seen in any other way. Only V clears a hold, as now.

Unchanged: levels, approvals, who reviews, independence of V, the roster, GitHub's required checks and the ruleset.

## Implementation

One pull request, level 2, no file that ships. Only `tools/merge_ready.py`, `tests/test_swarm_tools.py` and the texts above.

1. `target(ask, number, head)`: one reading of state, draft, head and `main`; any difference is a reason to stop. Asked on every turn of the wait.
2. The wait ends on the first failed or cancelled required check.
3. `ready()` holds all conditions. It runs once before the evidence and once immediately before the merge.
4. `merge()` reads the answer: only `merged: true` with a commit counts.
5. `proven()` reads the pull request and asks whether `main` contains that commit. A later commit on `main` is fine.
   Exit code 2 means "merged or not is unknown": look, do not repeat.

## Mocked acceptance cases

No network; the time is mocked. Each fails on today's script or is already covered.

| # | Case | Must happen | Today |
|---|---|---|---|
| 1 | PASS for an older head | Refused | covered |
| 2 | PASS quoted, withdrawn or edited | Refused | covered |
| 3 | An older HOLD edited after the PASS; a review whose text is not the one V's PASS names | Refused | covered for comments; new for reviews |
| 4 | Two last words in one second | Refused | covered |
| 5 | Head replaced while checks run | Stops on that turn; no evidence run | new |
| 6 | `main` moves while checks run | Stops on that turn | new |
| 7 | `main` moves after the evidence, before the merge | Refused, no merge call | new |
| 8 | Closed, merged elsewhere or made a draft while waiting | Stops on that turn | new |
| 9 | A required check missing at the end of the wait | Refused | covered |
| 10 | A required check cancelled or failed while others run | Stops on that turn | new |
| 11 | HOLD arrives while the evidence is read | Refused | covered |
| 12 | Unresolved line thread | Refused | new |
| 13 | GitHub answers `merged: false`, or without a commit | Exit 2, no second try | new |
| 14 | Merged, then another commit on `main` | Success | succeeds, without proof |
| 15 | Merged flag true, but the commit is not on `main` | Exit 2 | new |

## Ten merged pull requests

From GitHub's own times (#413 to #422, December 27, 2026). Overlapping jobs are joined, so "checks" is time on the
clock and "job minutes" is the sum. Minutes.

| Pull request | Open | Heads | Checks | Job minutes | V's PASS before checks ended | Checks ended to merge |
|---|---|---|---|---|---|---|
| [#413](https://github.com/kpbunnow/permit-review-dashboard/pull/413) | 10.5 | 2 | 9.7 | 42.6 | no record here | 0.3 |
| [#414](https://github.com/kpbunnow/permit-review-dashboard/pull/414) | 22.9 | 3 | 21.7 | 79.3 | no record here | 0.7 |
| [#415](https://github.com/kpbunnow/permit-review-dashboard/pull/415) | 21.6 | 2 | 9.6 | 41.5 | no record here | 11.9 |
| [#416](https://github.com/kpbunnow/permit-review-dashboard/pull/416) | 8.6 | 1 | 7.9 | 28.7 | 5.6 | 0.3 |
| [#417](https://github.com/kpbunnow/permit-review-dashboard/pull/417) | 18.6 | 4 | 17.6 | 82.2 | 7.4 | 0.5 |
| [#418](https://github.com/kpbunnow/permit-review-dashboard/pull/418) | 9.8 | 2 | 9.0 | 39.7 | 7.2 | 0.4 |
| [#419](https://github.com/kpbunnow/permit-review-dashboard/pull/419) | 6.7 | 1 | 6.1 | 24.9 | 3.0 | 0.5 |
| [#420](https://github.com/kpbunnow/permit-review-dashboard/pull/420) | 35.3 | 3 | 20.0 | 81.8 | 5.6 | 0.2 |
| [#421](https://github.com/kpbunnow/permit-review-dashboard/pull/421) | 72.5 | 2 | 13.0 | 53.5 | not reviewed | 0.6 |
| [#422](https://github.com/kpbunnow/permit-review-dashboard/pull/422) | 45.0 | 3 | 14.7 | 70.8 | not reviewed | 29.7 |

- **Waiting for V: none.** In all five with a recorded PASS, V finished 3 to 7 minutes before GitHub did.
- **Checks are the wait.** On every one the last long job was "Browser in Edge on Windows" (6.0 to 8.4 minutes).
- **Repeats: none on the same head.** 13 of the 23 heads were replaced by a newer one. That is where job minutes go.
- **Ownership:** #415 and #422 stood ready for 12 and 30 minutes before they were merged; #421 was open 72 minutes with 13 minutes of checks.
- **Holds:** three recorded, all on #417, each about a different fault. Holds given before a pull request was opened are not on GitHub.
- **Escaped defects** (found after the merge, none had reached staff): #414 two (a match by number alone and a link to
  a conflicting key, corrected by #415); #420 one and #422 two (corrected in 7.65).
- Tokens per change are not on GitHub and are not estimated here.

**Slowest Edge areas** (GitHub's job log): Online Permits and issued permits 289 s of about 740 s, then sources 117,
filters 73, screen 67 and Accela 60. GitHub shows no time for each scenario, so these are from this repository's own
browser area run in Chromium on Linux, first 55 scenarios of 78: 5,000-row issued permits with failing companions 53 s,
a long issued list 25 s, hidden choices in every view 15 s, certificates after payment and reopening 11 s.
The first two take about 78 s together. Running that area as its own Edge job would shorten the wait most; it changes GitHub's
checks, so it is a separate decision and is not proposed here.

**Recommendation:** no new agent. V is not the delay, and the two defects of #422 came from a merge without V, not from
too few reviewers. Keep Windows, Ubuntu, Edge and every browser area.
