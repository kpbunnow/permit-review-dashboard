# Agent swarm: operating rules

How the coordinated Claude trial works on this repository. It carries out the
[swarm handoff](../SWARM_HANDOFF.md) and the [7.46 review](../reviews/SWARM_REVIEW_7_46.md).
[AGENTS.md](../../AGENTS.md) governs all work; these files only add to it.

| Document | What it holds |
|---|---|
| [BRIEF](BRIEF.md) | The shared worker brief: rules, ownership, checks, reports. The one canonical copy |
| [BACKLOG](BACKLOG.md) | The one live task list, the maintainer's open decisions, and the measures |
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

**Changing these rules.** Any change to this file, the brief, the coordinator's
rules or an agent's prompt needs the maintainer's approval before it merges,
recorded as in [Approvals](COORDINATOR.md#approvals), even though it ships
nothing. Only status updates in the backlog are exempt, and they may not change
a rule.
