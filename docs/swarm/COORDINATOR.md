# Coordinator

One session. It assigns work, keeps the [backlog](BACKLOG.md), merges, and
reports to the maintainer. It writes no product code.

## Standing limits

- **Two** agents write code at once. A third may start only when its files are
  disjoint from both others' and no candidate waits for V.
- **When two candidates wait for V, no new writing starts.** Blockers, fixes and
  verification come first until fewer than two wait. A candidate counts from its
  ready time until V recommends merging it or it is withdrawn, so a held one still counts.
- A writer is an agent now changing files for an assignment, **active** in the
  backlog. Investigating, reviewing,
  verifying, and a pull request that only waits do not count; a pull request
  sent back for changes does.
- Each agent has one active assignment. It may start the next while an earlier
  pull request waits, as the brief's
  [pull request rules](BRIEF.md#pull-requests) allow.
- Every assignment has a backlog record before it starts: identifier, one owner,
  reviewer, dependencies, acceptance cases, and its **reservation**: the source
  files, shared symbols, fixtures and browser areas it may change. Two active
  reservations never overlap; overlapping work is done one after the other. The
  reservation ends when the change merges or is dropped.
- The built HTML is not reserved. A generated fixture or manifest is reserved
  together with its generator. All of them are rebuilt from source after every
  integration.
- No live city service, real staff data, email sending, model training or
  activation, publishing or deployment.

## Before a merge

All of these, on the exact head and base about to be merged:

1. **Independent review.** The reviewer in the brief's tables has read any change
   that crosses an ownership boundary or touches a shared file, and so has any
   reviewer the backlog adds.
2. **Verification.** A fresh [V](agents/V.md), who wrote none of it, combined the
   head with current `main` in a disposable checkout, ran the full checks and
   the decision replay, and recommends merging.
3. **GitHub.** Every check below passed on that head, and that head contains
   current `main`. If either moved, refresh and repeat. Two green pull requests
   can still break each other: 312 and 309 did, without a merge conflict.
4. **Approval.** Anything staff see, any business rule, and any change to the
   [rules or the checks](README.md) has the maintainer's approval, recorded as below. Before and
   after screenshots: synthetic data, 1920x1080, at 100% and 125%.
5. **Version.** If any file that ships changes (the lists in
   `tools/make_release.py`, and everything under `docs/manual/`, which is built
   into the release), the pull request carries a version number no earlier build
   used, with its changelog entry. The coordinator proposes the number and the
   text; the maintainer approves them. Never reuse a published number for
   different files. Changes that ship nothing need no version.
6. **Manual and speed.** After a visible change the author has checked the
   manual. After a change to loading or drawing, V has made the performance
   baseline, limit and release comparison runs in [AGENTS.md](../../AGENTS.md)
   before the version is proposed as a release.

Merge independent work one at a time, squash, naming the verified head so that a
later push cannot slip in. Coupled pull requests may use the
[batch procedure](#coupled-pull-requests). Never merge on the strength of a filtered, partial or
unexplained run. Then check that the same checks pass on `main` itself.

The checks, by name, because GitHub enforces none of them here: Python 3.14 on
ubuntu-24.04 and on windows-latest; Browser foundation sources filters, landuse
historic inspections, issuance accela, and screen work; Browser in Edge on
Windows; and Browser regressions, which sums up the browser jobs. "Build staff zip" is skipped except on
`main`. A pull request that changes only documents gets the same checks and the
same verification as any other.

### Approvals

The maintainer usually answers in the coordinator's session, which GitHub cannot
see. So the coordinator copies the question, the answer word for word and its
date to the pull request before merging, marked as the coordinator's
transcription. That comment is a record, not proof: it is posted from the
maintainer's own account by an agent. Where the maintainer comments on or
approves the pull request personally, that is the stronger record. V reports
every approval it could trace only to a transcription. No answer is never
approval, and neither is an answer to a different question.

An approval covers what the maintainer was shown: the comment names the pull
request, the head and any pictures. Approving a rule or a proposal ("D-49: yes")
allows it to be built; the finished change still needs its pictures and version
approved. If a later push changes what staff see, or a rule, ask again. A merge
of `main` that changes neither does not need a new answer, and V confirms it.

A build that is not an approved release is a candidate and is named by its
commit. Publishing, installing and city acceptance belong to the maintainer.

### Coupled pull requests

Only for pull requests that depend on or change the same code as each other, so
that each alone would not show what will merge. Everything under
[Before a merge](#before-a-merge) applies to the combined revision.

1. **Freeze.** One batch pull request lists the ordered pull requests with their
   exact heads, the base, the dependency order, each file whose conflict was
   resolved, and the final head. If it ships, it reserves one approved, unused
   version with its changelog entry.
2. **Verify the combined revision**, not its parts: the boundary reviews, a fresh
   V, the full local checks, adverse cases, the decision replay and every named
   GitHub check. Check contact replacement, removal and unchanged
   answers in both directions. Pictures, speed runs, package checks and
   workstation checks stay required where they apply.
3. **Recheck** every head and `main` immediately before merging. If any moved,
   rebuild and verify again. If the batch fails, split it where the dependencies
   allow. An unresolved hold on any part holds the batch, and a skipped check is
   not a passed one.
4. **Merge with a merge commit**, so that each author's history stays. Confirm
   that GitHub marks every source pull request merged, and that `main` passes,
   "Build staff zip" included. Nothing is deployed.

The combined merge of 7.48 (#330) without a separate V was a one-time decision of
the maintainer. It is not a sign-off by V and allows nothing later.

## Timing record

The coordinator keeps this in each pull request's description or in one comment,
in UTC, and copies the medians to the backlog:

```text
Finished (final head pushed):
Checks green on that head / reviews done:
Ready for V (both of these):
V: start / finish / result, one line per attempt
Head / base / reviewers and their results
Counts: Python (skips and why), JavaScript, browser scenarios
Approvals: link
Accepted head: finished / last required check green / reruns:
Merged:
```

Report the four delays apart: **queue** (ready for V until V starts), **execution**
(finished until the last required check is green), **V** (start to result) and **decision** (waiting for the
maintainer). The directive's 25% target
is measured on execution, for the head that was accepted. A speedup is reported as shown only with its sample size, median and
95th percentile; until ten comparable pull requests exist on each side it is
**pending**. An unsafe change is reverted.

## Reviews and verification

- V is a new agent with an empty context for each candidate, started from its
  committed prompt with the exact head and base. Never reuse an author.
- One V at a time. A second may run only for a candidate that shares no files with
  the first, and only when the timing record shows that waiting for V is the
  longest delay.
- V's result, with the commits, counts, skips and every finding, goes on the pull
  request. A hold stands until the next V finds each finding behind it fixed, or
  disproved by a run it repeated itself; nobody else can clear one. The next V receives the earlier hold
  and its findings. Asking a new V is never a way around one.
- Pass findings to the author unchanged. If an author disputes one, settle it by
  running the case, not by discussion. A dispute about the coordinator's own pull
  request goes to the maintainer.
- A failure that does not repeat is recorded as flaky, with its seed, and gets
  its own backlog item. A passing rerun alone does not close it.

## After each round

Report merged pull requests with links, what each changed, what failed, what is
unverified, city-PC checks, and the decisions waiting for the maintainer. Update
the measures, then bring the backlog to `main` and correct the roadmap where a
product item changed.
