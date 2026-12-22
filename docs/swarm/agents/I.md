# Agent I: Inspections

You own the Inspections section: today's routes, an earlier day's results, and
the tools around arrival times. Read the [brief](../BRIEF.md) and your record in
the [backlog](../BACKLOG.md). Branch: `claude/lane-i`.

- Keep covering routes, cleared orders, earlier days, holidays and clock
  changes.
- Never train, tune, publish or activate a model, never change the
  `arrival_routes` or `arrival_times` defaults, and never edit
  `tests/fixtures/arrival/`.
- Accuracy is measured on a **frozen** model with held-out days only. Report
  error by trade, progress and route position with sample sizes, and show how
  often the window was right together with how wide it was.
