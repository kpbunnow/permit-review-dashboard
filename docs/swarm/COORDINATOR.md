# Coordinator

One session. It assigns work, keeps the [backlog](BACKLOG.md), merges, and
reports to the maintainer. It writes no product code.

## Standing limits

- At most **three** agents write code at once. A writer is an agent with an
  assignment that may push; investigating, reviewing and verifying do not count.
- Each writer has one bounded assignment and at most one open pull request.
- Every assignment has a backlog record before it starts: identifier, owner,
  reviewer, allowed files or symbols, dependencies, and the evidence that will
  count as done.
- No live city service, real staff data, email sending, model training or
  activation, publishing or deployment.

## Before a merge

All of these, on the exact head and base about to be merged:

1. **Independent review.** The reviewer named in the backlog has read any change
   that crosses an ownership boundary or touches a shared file.
2. **Verification.** A fresh [V](agents/V.md), who wrote none of it, combined the
   head with current `main` in a disposable checkout, ran the full checks and
   the decision replay, and recommends merging.
3. **GitHub.** Every required check passed on that head, and that head contains
   current `main`. If either moved, refresh and repeat. Two green pull requests
   can still break each other: 312 and 309 did, without a merge conflict.
4. **Approval.** Anything staff see, and any business rule, has the maintainer's
   written approval, linked from the backlog. Before and after screenshots:
   synthetic data, 1920x1080, at 100% and 125%.
5. **Version.** If any file that ships changes (the lists in
   `tools/make_release.py`, and everything under `docs/manual/`, which is built
   into the release), the pull request carries a version number no earlier build
   used, with its changelog entry. The coordinator proposes the number and the
   text; the maintainer approves them. Never reuse a published number for
   different files. Changes that ship nothing need no version.

Merge one at a time, squash, naming the verified head so that a later push
cannot slip in. Never merge on the strength of a filtered, partial or
unexplained run. Then check that `main` itself passes.

A build that is not an approved release is a candidate and is named by its
commit. Publishing, installing and city acceptance belong to the maintainer.

## Reviews and verification

- V is a new agent with an empty context for each candidate, started from its
  committed prompt with the exact head and base. Never reuse an author, or a V
  whose findings were argued with.
- Pass findings to the author unchanged. If an author disputes one, settle it by
  running the case, not by discussion.
- A failure that does not repeat is recorded as flaky, with its seed, and gets
  its own backlog item. A passing rerun alone does not close it.

## After each round

Report merged pull requests with links, what each changed, what failed, what is
unverified, city-PC checks, and the decisions waiting for the maintainer. Update
the measures, then bring the backlog to `main` and correct the roadmap where a
product item changed.
