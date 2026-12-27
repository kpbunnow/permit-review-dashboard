# Swarm directive: reserve reasoning for engineering

The maintainer's words, December 22, 2026 (Central), in the coordinator session,
with the order to put the [directive in #337](https://github.com/kpbunnow/permit-review-dashboard/pull/337)
into effect. The [coordinator's rules](COORDINATOR.md), the [brief](BRIEF.md) and
the prompts carry it out. [AGENTS.md](../../AGENTS.md) governs above it; where an
existing safety rule is stricter, the stricter one applies.

> RESERVE CLAUDE'S REASONING CAPACITY FOR ENGINEERING DECISIONS, IDENTIFYING
> DEFECTS AND SOLVING PROBLEMS.
>
> Automate repetitive verification, testing, counting, timing, status monitoring
> and evidence collection wherever possible.

- **Coordinator:** "shall avoid performing duplicate code reviews, repeating
  successful automated checks or continuously polling GitHub."
- **Authors:** "Run targeted tests during development. Avoid unnecessary
  investigation of unrelated program areas."
- **GitHub:** "GitHub Actions is the primary automated testing engine. [...] Use
  successful automated results on the exact candidate as verification evidence.
  Preserve all existing testing coverage and required checks."
- **V:** "primary responsibility is discovering defects that automated testing may
  miss [...] shall avoid routinely repeating comprehensive automated testing
  already completed successfully on the same revision. Begin independent review
  while GitHub checks are running. Preserve additional verification for high-risk
  changes, uncertain coverage, shared business logic and releases."
- **Everyone:** "Do not repeatedly read unchanged documents. Do not routinely
  reproduce successful test logs. Do not repeatedly investigate resolved findings.
  Do not duplicate another agent's completed assignment. Do not continuously poll
  external services. Keep routine verification reports under 150 words. Reference
  existing evidence instead of recreating it. Use deterministic scripts for
  repetitive operations. Stop working when the assigned objective is satisfied."
- **But:** "Allocate additional reasoning when it can materially improve
  correctness, reliability, performance or maintainability."
- **Targets, over ten comparable pull requests:** 30% fewer Claude tokens, 50% less
  median V time, 25% less GitHub verification time, "zero reduction in required
  testing coverage". "Do not claim improvements without supporting evidence."
- **Primary measure:** "Make engineering productivity per token a primary swarm
  performance measurement alongside development quality."

The last two were changed on December 27, 2026 (D-94): one short summary for each staff
package replaces the comparison over ten pull requests.

If a false green or a loss of coverage appears, the previous procedure returns at
once.

**Earlier directive.** The [first performance directive](https://github.com/kpbunnow/permit-review-dashboard/blob/9260dd1d67c90864a64015577335876fdaba28c9/docs/swarm/PERFORMANCE_DIRECTIVE.md)
(#330) set the two-writer limit, the reservations and the batch procedure, which
stay in the coordinator's rules. Its request that S repeat P's speed comparison is
replaced: the correction's own measurement settles it. What it left open is in the
[backlog](BACKLOG.md).
