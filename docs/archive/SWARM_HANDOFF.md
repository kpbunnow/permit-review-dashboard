# Swarm coordinator handoff

[Full 7.46 review](../reviews/SWARM_REVIEW_7_46.md) · [Repository instructions](../../AGENTS.md) · [Local checks](../../tools/check-dashboard.sh) · [Product roadmap](../ROADMAP.md)

> **Carried out, and kept as history.** The current rules are in [docs/swarm/](../swarm/README.md). The [performance directive](../swarm/PERFORMANCE_DIRECTIVE.md) of December 22, 2026 replaces the writer limit below and adds a procedure for coupled pull requests.

## Message to the Claude coordinator

> Read AGENTS.md, docs/SWARM_HANDOFF.md and docs/reviews/SWARM_REVIEW_7_46.md on current main. Incorporate the recommendations into your shared brief and backlog. Preserve active work and all maintainer approval rules. Start with the check script and reconcile open PRs. Keep P, S, L, I, O and G, limit simultaneous writers to three, and assign an independent verifier V who did not author the changes. Give me the revised brief, backlog and owners before launching the next round. Prioritize contact and draft recipient accuracy across partial refreshes. Report what passed, what failed, what remains unverified and what requires my decision. Use synthetic data only. Do not deploy, send email, change business rules or activate models.

## 1. Reconcile the trial

The coordinator owns the live brief, task list and merges. The [reviewed brief](https://github.com/kpbunnow/permit-review-dashboard/blob/012357e244638bff0b70f02a1a5d7b2ee2edd79f/docs/AGENT_TRIAL.md) and [reviewed backlog](https://github.com/kpbunnow/permit-review-dashboard/blob/012357e244638bff0b70f02a1a5d7b2ee2edd79f/docs/AGENT_BACKLOG.md) are historical snapshots. Find the latest copies, including private instructions, before editing. This document proposes the changes. It grants no new approval or release authority.

1. Resolve current main, open PRs and work in progress. Match existing assignments to PRs, including merged work. Preserve any later decisions. Link the canonical brief and backlog from each worker's startup instructions. Use one live status per task. Keep product status in the roadmap.
2. Replace the inline worker check script in the live brief with the [repository script](../../tools/check-dashboard.sh). Remove the fixed test count, manual test discovery, deletion of output files and advice to split sign-off with `SMOKE_ONLY`. Verify the exit code reaches the coordinator.
3. Keep the [six specialties](../reviews/SWARM_REVIEW_7_46.md#specific-role-changes). Use two or three concurrent writers. Give each one bounded work and one open PR at a time. Assign one owner and one cross-reviewer for shared files, including the decision register, SQL, record identity, clocks, generated outputs and shared browser tests. Other agents may investigate independently.
4. Choose a fresh verifier for each candidate. V can build and test in a disposable checkout and report findings. V cannot change worker branches, rewrite expected results, approve their own work, merge, publish, deploy or start more agents.

Use this record in the existing backlog for each assignment. Link evidence instead of copying logs or real report data.

```text
Trial ID / owner / independent reviewer / state
Objective / allowed files or symbols / dependencies / expected outcome
PR / exact base and head / tests and counts / skips and rationale
First failure and seed / unresolved risks / approval link / next owner
```

## 2. Finish outstanding reviews

Confirm each PR is still open and needed. If already merged, verify its behavior on main and record the evidence. If superseded, document the replacement. Preserve the original authors' branches.

| Order | Owner and work | Evidence needed before merge |
|---|---|---|
| 1 | I with O and P · [#312](https://github.com/kpbunnow/permit-review-dashboard/pull/312) | Replay DV1–DV6 and CO2. Confirm DV2, DV3 and DV6 supplemental suites execute and failures propagate. |
| 2 | S · [#315](https://github.com/kpbunnow/permit-review-dashboard/pull/315) | Exercise valid names, renamed or missing symbols and false matches. Verify the scanner against current docs. |
| 3 | G with P · [#310](https://github.com/kpbunnow/permit-review-dashboard/pull/310) | Regenerate HTML. Check both Tab directions on the wide sign-off table, contacts, email, Escape and returned focus. Repeat in a second drawer. Include before/after synthetic screenshots at 1920×1080 at 100% and 125%, maintainer approval and a new version for changed staff files. |

Workers submit proposed changelog text. The maintainer handles version and changelog changes for shipped code. Resolve numbering **before merging** a staff-facing change that would otherwise produce different files under a published version. Refresh required checks after any change to the candidate.

## 3. Verify each candidate

Use the project development environment from [AGENTS.md](../../AGENTS.md#commands) and run at the repo root. Choose a scratch directory outside the checkout. Bash, Python 3.14+, Git, Node, pinned lint tools and the repository's browser tooling are required. Set `PYTHON` if the interpreter is not named `python`.

```bash
# Local feedback with selected browser areas
bash tools/check-dashboard.sh "$HOME/dashboard-checks" issuance accela

# Integration verification with all browser areas
bash tools/check-dashboard.sh "$HOME/dashboard-checks"
python tools/decision_replay.py --seed 40 --browser
```

Run each command separately and stop on failure. The script writes a new log folder per run. Its decision summary lists coverage. The separate replay executes the suites. A filtered or partial run can help diagnosis only. Preserve the first failure, exact command and seed. Fix the cause and rerun the affected checks. Record skipped tests and why they were skipped.

V follows the [verifier prompt](../reviews/SWARM_REVIEW_7_46.md#suggested-verifier-prompt). Combine the proposed changes on current main in a disposable checkout. Rebuild shared outputs from source and inspect the diff. Hold integration for stale generated files, missing evidence, unexpected skips, zero selected tests or unresolved failures. Repeat after either revision moves.

The coordinator checks the exact PR head, base and all required Windows, Ubuntu, Edge and browser results again immediately before merging. The maintainer records the version, commit, artifact ID, ZIP digest, manifest, previous version and temporary-folder update and rollback results. Candidate names should include the commit SHA. Keep staff deployment and city acceptance separate from automated results.

## 4. Next assignment · contact and draft accuracy

**Objective.** Staff opening a permit after partial refresh must be able to tell which contacts and draft recipients belong to that permit. Preserve approved matching rules and templates. Start with synthetic tests. Report policy ambiguities to the maintainer.

| Owner | Assignment | Acceptance evidence |
|---|---|---|
| P | Give two overlapping Issued and Certificate permits distinct synthetic contacts plus a shared person in different roles. Specify expected results independently of the merge code. | Compare each permit's identity, roles and exact recipient sets, including To, Cc and Bcc. Counts alone cannot pass. |
| S | Simulate a changed email, delayed old response, failed companion, recovery and removal. Reverse the response order. | No cross-permit data, late overwrite or duplicate recipient. Recovered state agrees with a clean load of the final data. |
| G | Exercise the same transitions in the list, drawer, copied details and generated unsent draft. Mock delivery and clipboard access. | Missing or stale data stays identifiable. The correct recipients follow the selected permit. No real message is sent. |
| V | Replay on the combined candidate, deliberately swap synthetic recipients and verify the test fails. Discard the injected fault. | A swapped recipient blocks release. Record the failing case and a clean rerun. Keep workstation-only checks pending. |

Preserve the loopback-only server, read-only sources, personal tracking, one-year Site Plan scope and approved decision rules. No live SQL, SSRS or Accela traffic. Do not commit identifying data or credentials. Keep model changes outside this round.

After two rounds, report defects found after merge, flaky reruns, integration conflicts and elapsed time from review-ready to verified merge. Use these results to decide whether additional writers would help.
