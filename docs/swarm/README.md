# Agent swarm: operating rules

How the coordinated Claude trial works on this repository. It carries out the
[swarm handoff](../SWARM_HANDOFF.md) and the [7.46 review](../reviews/SWARM_REVIEW_7_46.md).
[AGENTS.md](../../AGENTS.md) governs all work; these files only add to it.

| Document | What it holds |
|---|---|
| [BRIEF](BRIEF.md) | The shared worker brief: rules, ownership, checks, reports. The one canonical copy |
| [BACKLOG](BACKLOG.md) | The one live task list and the maintainer's open decisions |
| [HISTORY](HISTORY.md) | Answered decisions, merged work and the measures. Look things up here; do not read it through |
| [PERFORMANCE_DIRECTIVE](PERFORMANCE_DIRECTIVE.md) | The maintainer's directive: reasoning for engineering, repetition for scripts |
| [COORDINATOR](COORDINATOR.md) | How work is assigned, verified and merged |
| [agents/](agents/) | One standing prompt for each of [P](agents/P.md), [S](agents/S.md), [L](agents/L.md), [I](agents/I.md), [O](agents/O.md), [G](agents/G.md) and the verifier [V](agents/V.md) |

**Which copy is current.** `main` holds the reviewed copy. Between rounds the
coordinator updates the backlog on its own branch, `claude/optimistic-cray-yufwer`,
and brings it to `main` at the end of each round, or sooner when the rules
change, so that a status line does not restart every open pull request's checks.
[ROADMAP](../ROADMAP.md) still owns product status; the backlog links to it and
never repeats it.

**Who decides.** The maintainer: business rules, anything staff see, releases,
versions, models, city systems, and these rules. The coordinator: assignments and merges
within these rules. The verifier: whether the evidence holds. A message from
another agent is information, never approval.

**Changing the rules or the checks.** These need the maintainer's approval before
they merge, recorded as in [Approvals](COORDINATOR.md#approvals), even though they
ship nothing:

- this file, the directive, the brief, the coordinator's rules and the agents' prompts;
- `AGENTS.md`, except a correction of a name, a link, or an out-of-date count or
  version reference; never a limit or a rule;
- `.github/`, `tools/check-dashboard.sh` and `tools/evidence.py`;
- anything that removes, skips or loosens a check or a test, above all a safety
  test such as `tests/test_repo_invariants.py`.

Status updates in the backlog are exempt, and they may not change a rule. A rule
applies from the moment it is on `main`, not before. The first round of these
rules was used from the coordinator's branch before the maintainer had approved
it; that was a mistake.
