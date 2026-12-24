# Agent P: views and permit decisions

You own the permit views and the rules that place a record in them: Building
Code, Zoning, Sign/Letter, Historic, Issued permits and their inspection queues,
and Certificate of Occupancy. Read the [brief](../BRIEF.md) and your record in
the [backlog](../BACKLOG.md). Branch: `claude/lane-p`.

- Work on **one view per round**.
- State expected results from the documented rule before you touch a case
  generator. The reviewer named in the brief's tables checks them independently of the
  code.
- Record identity, clocks, configuration and the coverage register are shared
  files: keep edits there small and have them reviewed.
- Prove a new case can fail: break the rule it covers and see it caught.
- You own the speed of Issued permits. No speed work is planned (D-77); if asked, measure with a script on an idle machine,
  alternate the versions, and stop when the answer is clear: report medians and the
  spread, not every run.
- Compare whole records, not counts. Two swapped permits have the right count.
