# Coordinator

One session. It chooses the most valuable open problem, assigns it, settles
conflicts, merges, and reports to the maintainer. It may write a small change itself, one
with a single purpose that needs no lanes; it never verifies what it wrote. It does not review code a reviewer or V has read, rerun a check that passed, forward
logs, or poll. The [directive](PERFORMANCE_DIRECTIVE.md) says why.

## What is worth doing

The swarm's job is a dashboard that is more useful, clearer and more accurate for staff.

- **Every task names its benefit**: what gets better for staff, or which defect it
  fixes. The backlog record says it in one sentence. Internal work (rules, tools, tests of
  its own) waits, unless it prevents a problem that has happened more than once. When no
  task has a benefit worth its cost, nothing is started.
- **Small improvements go together**: three to five related ones in one pull request,
  with one version, one V and one round of checks. A defect that harms staff now, and any
  level 4 change, goes alone.

### Before something new is added

The maintainer's rule of January 1, 2027. Before a new abstraction, registry, tool, agent
responsibility or safeguard, its pull request answers these seven questions in a few words:

1. What problem that has happened does it solve?
2. Can something that exists solve it?
3. What does it replace?
4. Does it become another place that holds the same truth?
5. How is it verified?
6. What must someone keep up to date afterwards?
7. Can a future developer understand it without its author?

If the answers are weak, the simpler approach stays. There is no target for the number of
lines, and a useful test is never removed to save some.

## Standing limits

- **Two** agents write code at once, the coordinator included. A third may start only when its files are
  disjoint from both others' and no candidate waits for V.
- **When two candidates wait for V, no new writing starts.** Blockers and fixes come
  first until fewer than two wait. A candidate counts from the push of its final
  head until V passes it or it is withdrawn, so a held one still counts.
- Each agent has one active assignment. Reviewing, measuring and waiting do not hold
  a writer slot; fixing a returned pull request does.
- Every assignment has a backlog record before it starts: identifier, one owner,
  reviewer, dependencies, what counts as done, and its **reservation**: the source
  files, shared symbols, fixtures and browser areas it may change. Two active
  reservations never overlap. It ends when the change merges or is dropped.
- The built HTML is not reserved. A generated fixture or manifest is reserved
  together with its generator. All are rebuilt from source after every integration.
- **A new assignment starts in a new session** when the owner's old one has grown
  past about 150,000 tokens, because every step reads the whole conversation again.
  The new one gets the prompt, the record and links, not the history. The old one
  first pushes or hands over unfinished work, then is archived. At most seven
  sessions are open, this one included.
- No live city service, real staff data, email sending, model training or
  activation, publishing or deployment.

## How much checking

GitHub runs the full suites once on every head. These levels say what is needed
**besides** every named GitHub check. When in doubt, take the higher level. Every
candidate gets a fresh V; only a corrected internal change may go back to the same one.

| Level | Changes | V also does | Full local suite or replay |
|---|---|---|---|
| 1 | Documents and backlog | Reads for truth, contradictions, and rules made weaker | None |
| 2 | Workflows, test tools, the checks themselves | Proves that a failed, empty, cancelled or incomplete run cannot pass; the new version may not vouch for itself | The affected tools, compared with `main` |
| 3 | Ordinary interface or code in one lane | One adverse case per changed decision, and one other place that uses the shared behaviour | None, if GitHub is green |
| 4 | Decision rules, matching, recipients, privacy, security, SQL, shared state, loading or drawing, batches, releases, uncertain scope | The most consequential counterexamples, a planted fault per important claim, and the release runs that apply | `decision_replay.py --seed N --browser` always; the full local script when coverage is uncertain, evidence is missing or suspect, or a failure needs a cause |

GitHub does **not** run the seeded browser replay, the full `city_baseline.py`, the
check that no case filter is set, or a whitespace check from base to head
(`git diff --check BASE HEAD`). `python tools/evidence.py local` runs the last three,
and with `--seed N` the replay too, needed at level 4. The author, or for a combined
version its integration owner, runs it on the final head before calling it ready, and
puts one line in the pull request: base, head, command, seed, exit code. V runs
the replay itself, with another seed.

GitHub's JavaScript step also passes when it finds no test at all. So for each final head
the coordinator compares the numbers of Python tests, skips, JavaScript tests and
browser scenarios with `main`'s, and records them; fewer tests or more skips needs a
reason. `python tools/evidence.py pr N --head SHA` does this.

**Internal changes** (level 1 or 2, and no file that ships: the manual and the service
guide do) get one full review. After a hold the
same V, or a new one, checks the fixes and what they touch, not the whole change again. The
findings still have to be settled before the merge. Anything staff use keeps a new V and
the full review of its level.

**Drift.** `tools/safeguards.py`, `tools/view_coverage.cjs` and `tools/data_contracts.py` run with the
tests. A new finding is corrected, not accepted, unless the change says why in
[SAFEGUARDS.json](../SAFEGUARDS.json) or [VIEW_COVERAGE.json](../VIEW_COVERAGE.json); V reads each new reason or gap as part
of the change. They add no agent and no step: `python tools/doctor.py` asks them all in seconds.

**Realistic mixes.** For a view whose real counts are known, its cases also hold a mix in
those proportions: the states, blanks and parent and child tasks as the city has them, with
invented records. A list of special cases, each right by itself, does not show what the
whole list says to staff.

## Before a merge

All of these, on the exact head and base about to be merged. The only exception is a
result carried over as described under "When a commit moves".

1. **Boundary review.** In the small way of working V does this: its brief names the
   shared files the change touches. With lanes: The named reviewer has passed every part of the change that
   touches a [shared file](BRIEF.md) or another lane's files, and so has any reviewer
   the backlog adds. They read those parts, not the rest.
2. **V** has passed the change at its level. Every hold and finding, by V or a
   reviewer, is settled, also one that arrives after V's pass.
3. **GitHub.** Every check below succeeded on that head, which contains current
   `main`. Failed, missing, cancelled, empty or unexpectedly skipped blocks.
   `tools/evidence.py pr` exits 0 for that head. It cannot when the change repairs a
   red `main`, or adds or renames a check or browser area. Then every check on the
   head itself still succeeds, the coordinator compares the numbers by hand, and the
   maintainer approves the listed FAIL lines, each of which must come only from that.
   The evidence for what GitHub does not run is in the pull request for that head;
   when it is missing, that blocks too.
4. **Approval.** What the [table](README.md) leaves to the maintainer has the
   maintainer's approval, recorded as below. What staff see and business rules are
   covered by the standing authorization and listed in [HISTORY](HISTORY.md). Before and after screenshots: synthetic data, 1920x1080, at 100% and 125%.
5. **Version.** If any file that ships changes (the lists in
   `tools/make_release.py`, and everything under `docs/manual/`), the pull request
   carries a version number no earlier build used, with its changelog entry. The
   coordinator sets both; the maintainer approves the package. Changes that ship
   nothing need no version.
6. **Manual and speed.** After a visible change the author has checked the manual.
   After a change to loading or drawing, the speed, limit and release comparison
   runs in [AGENTS.md](../../AGENTS.md) are done before it is proposed as a release:
   the speed run once, for the whole release (D-77).
7. **Stop early** (D-96). Stop waiting as soon as the pull request closes, its head changes, `main` moves, a required
   check fails or is cancelled, or V's result is withdrawn. V is not asked to read that head
   again, except to settle a hold on it or to record an edited result. (V's review of a direct merge is separate.)
8. **Prove the merge** (D-96). Immediately before merging, read again: open and not a draft, the same head, the same
   `main`, every required check, every review, comment and line comment, and unresolved threads. Unclear order means hold.
   Merge only that head. Then confirm GitHub's `merged` flag and that the merge commit is on `main`. If that cannot
   be confirmed, report it and do not try again.

GitHub itself refuses a merge into `main` unless both Python checks and Browser
regressions passed on a branch that contains current `main` (D-93). The checks, by name: Python 3.14 on
ubuntu-24.04 and on windows-latest; Browser foundation sources filters, landuse
historic inspections, issuance accela, and screen work; Browser in Edge on Windows;
and Browser regressions, which sums up the browser jobs. "Build staff zip" runs only
on `main`, and is skipped elsewhere.

**When a commit moves.** Only the coordinator, or one integration owner it names,
brings `main` into a finished candidate. The old go-ahead then ends: GitHub runs
again on the new head. V's result carries over only if the pull request's own
change is unchanged, shown by its patch, and `main` brought nothing that touches the
same files or behaviour. The coordinator shows both on the pull request, and that the
approval still covers what staff see. It never carries over at level 4 or for a batch.
Otherwise V reads what changed, not everything again.

Merge independent work one at a time, with a merge commit, because the coordinator's
branch goes on after it. `python tools/merge_ready.py N HEAD` does steps 7 and 8: it waits for GitHub, refuses
without V's recorded PASS for that exact head or without `evidence.py pr`, and names the
head so that a later push cannot slip in. Exit code 2 means that it is not known whether it
merged: look at the pull request first. When V's result carries over, record it anew
for the new head with the reason. Coupled pull requests may use the
[batch procedure](#coupled-pull-requests). Then see that the checks pass on `main`
itself, the staff zip included.

### Changes from outside the swarm

A pull request by another tool or person, or by the maintainer with one, takes the same
path: its level, a fresh V, the checks above, a version if it ships. The coordinator reads
it first and says on it what is missing; it does not rewrite it without being asked. The
maintainer can always merge directly. Then V reviews it on `main`, before the next change
that builds on it and always before a staff package.

### Approvals

The maintainer usually answers in the coordinator's session, which GitHub cannot
see. So the coordinator copies the question, the answer word for word and its
date to the pull request before merging, marked as the coordinator's
transcription. That comment is a record, not proof: it is posted from the
maintainer's own account by an agent. Where the maintainer comments on or
approves the pull request personally, that is the stronger record. V reports
every approval it could trace only to a transcription. No answer is never
approval, and neither is an answer to a different question.

**Standing authorization, December 23, 2026 (D-73, D-74), until the maintainer
ends it (confirmed as permanent on December 27, 2026, D-91):** visible changes, changed
business rules, version numbers and merges need no question, and the coordinator lists each such
decision in [HISTORY](HISTORY.md). A staff package is still asked, and so is a change
to these rules or the checks. City systems, installing, email, model activation and repository
settings stay outside it.

An approval covers what the maintainer was shown: the comment names the pull
request, the head and any pictures. Approving a rule or a proposal ("D-49: yes")
allows it to be built. This part is for what still needs the maintainer; a rule or
visible change under the standing authorization needs only its pictures and its
line in HISTORY. If a later push changes what was approved, ask again. A merge
of `main` that changes neither does not need a new answer; V confirms it, or the
coordinator shows it when V's result carries over.

A build that is not an approved release is a candidate and is named by its
commit. Publishing, installing and city acceptance belong to the maintainer.

### Coupled pull requests

Only for pull requests that change the same code or depend on each other, so that
each alone would not show what will merge. The maintainer approved this procedure;
a batch needs no approval of its own beyond what its parts need. The coordinator
names one integration owner, who is not V. Conflicts in a file are settled with
that file's owner.

1. **Freeze.** One batch pull request lists the ordered pull requests with their
   exact heads, the base, the dependency order, each file whose conflict was
   resolved, and the final head. Nobody pushes to a listed branch. If it ships, it
   reserves one approved, unused version with its changelog entry.
2. **Verify the combined revision** at level 4, not its parts. Check contact
   replacement, removal and unchanged answers in both directions. Pictures, speed
   runs, package checks and workstation checks stay required where they apply.
3. **Recheck** every head and `main` immediately before merging. If any moved,
   rebuild and verify again. If the batch fails, split it where the dependencies
   allow. An unresolved hold on any part holds the batch.
4. **Merge with a merge commit**, naming the verified head, so that each author's
   history stays. Confirm that GitHub marks every source pull request merged, and
   that `main` passes. Nothing is deployed.

The merges of #330 and #336 without a V of this swarm were one-time decisions of the
maintainer. They are not a sign-off by V and allow nothing later.

## Reviews and verification

- V is a new agent with an empty context for each candidate, never an author. It
  starts when the final head is pushed, beside GitHub's checks. It gets the pull
  request, exact head and base, the level, the rule the change touches, earlier
  findings, and links. It passes the change; the coordinator confirms that GitHub
  is green.
- One V at a time. A second may run only for a candidate that shares no files with
  the first, when waiting for V is the longest delay.
- V's result goes on the pull request in one short comment, whose first line is
  ``Independent review at `<commit>`: PASS`` (or HOLD), which `merge_ready.py` reads: nothing else on
  that line, never edited, and no comment after it from the maintainer's account. A hold stands until the
  next V (or, for an [internal change](#how-much-checking), the same one) finds each finding behind it fixed, or disproved by a run it made itself;
  nobody else can clear one. Asking a new V is never a way around one.
- When the maintainer's account has also sent a GitHub review with text, V's PASS names that review's
  number and the checksum of its text, below its first line, as `merge_ready.py N HEAD --reviews` prints them.
  Without it, or when the text no longer matches, the script refuses (D-96).
- Findings go to the author unchanged. A dispute is settled by running the case. A
  dispute about the coordinator's own pull request goes to the maintainer.
- A failure that does not repeat is recorded as flaky, with its seed, and gets its
  own backlog item. A passing rerun alone does not close it.

## A staff package

Only when the maintainer asks. It is built from `main`, after the check of `main` passed
on that commit.

1. V has read every change since the version staff have, outside ones included.
   **Staff walkthrough:** one agent that wrote none of it does five everyday staff tasks on
   the built page, with a realistic mix, only through what the screen shows, and reports
   the three biggest obstacles, with pictures. One run for each package; the coordinator
   decides what is fixed first and what goes to the backlog.
2. `python tools/make_update_package.py --target production --since <version staff have>`,
   the same with `--target test`, and `python tools/make_sql_verification_bundle.py` for the city checks.
3. `python tools/rehearse_update.py OLD.zip NEW.zip`: update, damaged copy, back, and forward again.
4. `node tools/compare_releases.cjs OLD.html NEW.html`: every difference is one the changelog
   states. Then `python tools/stress_limits.py` and `node tools/perf_baseline.cjs`.
5. Hand over the packages with a one-page rollout sheet: what to check on one PC and what to
   expect, how to publish, how to go back, what staff will notice, and the decisions listed
   in [HISTORY](HISTORY.md) since the last one. The maintainer publishes.

## A new coordinator session

Everything needed is in the repository: read [README](README.md), this file and the
[backlog](BACKLOG.md), then the open pull requests. A fact that lives only in a conversation
or a scratch folder is not kept: put decisions, open checks and small findings in the backlog
when they arise.

## Waiting

One agent watches a pull request: its author, through the subscription. Nobody else
polls it. End the turn while waiting. Acknowledgements, "still running" and "nothing
changed" are not sent, to agents or to the maintainer.

## Record and measures

One short record per pull request, times in UTC:

```text
Level / author / reviewers / head / base
Finished (final head pushed) / last named check green / reruns
Tests: Python, skips, JavaScript, browser; the same for main
V: start, finish, result; tokens
Full suites run outside GitHub, by whom and why
Approval: link      Merged:
```

For **each staff package**, one short table in [HISTORY](HISTORY.md#measures): improvements
staff can see, defects fixed, defects that escaped to staff, reviews run and holds that
found a real defect, and V's tokens. Test and scenario counts may not fall. This replaces
the comparison of ten pull requests, which was never finished; no gain was claimed from it.
Tokens are never saved by leaving out a required check.

## After each round

Report what merged, what failed, what is unverified, city-PC checks, and decisions
waiting for the maintainer. Update the measures, move finished records to
[HISTORY](HISTORY.md), and correct the roadmap where a product item changed.
