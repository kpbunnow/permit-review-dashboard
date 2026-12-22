# Coordinator

One session. It assigns work, keeps the [backlog](BACKLOG.md), merges, and
reports to the maintainer. It writes no product code.

## Standing limits

- At most **three** agents write code at once. A writer is an agent now changing
  files for an assignment, **active** in the backlog. Investigating, reviewing,
  verifying, and a pull request that only waits do not count; a pull request
  sent back for changes does.
- Each agent has one active assignment. It may start the next while an earlier
  pull request waits, as the brief's
  [pull request rules](BRIEF.md#pull-requests) allow.
- Every assignment has a backlog record before it starts: identifier, owner,
  reviewer, allowed files or symbols, dependencies, and the evidence that will
  count as done.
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

Merge one at a time, squash, naming the verified head so that a later push
cannot slip in. Never merge on the strength of a filtered, partial or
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

## Reviews and verification

- V is a new agent with an empty context for each candidate, started from its
  committed prompt with the exact head and base. Never reuse an author.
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
