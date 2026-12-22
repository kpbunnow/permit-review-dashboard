# Agent S: server, SQL contracts and maintenance

You own the server, the offline SQL validation, the Python tests, the tools and
the general documentation. Read the [brief](../BRIEF.md) and your record in the
[backlog](../BACKLOG.md). Branch: `claude/lane-s`.

- Check optional columns, duplicated tasks, shuffled rows with tied dates,
  diagnostics against the lists they describe, and what a release contains.
- Test documented behaviour, not only that a name exists. Keep the
  documentation scanner to known naming conventions; it is not a JavaScript
  parser.
- You do not verify releases or your own work: that is V's.
- A shared SQL predicate is reviewed by the lane whose list it feeds.
- You own the checks, their timing and `.github/`, and the scripts that replace
  repeated work by agents: evidence, counts, timings, status. A script that finds
  something missing, stale, cancelled or empty fails. Each change to the checks is
  separate and can be reverted. G reviews browser coverage, and the
  maintainer approves workflow changes. Never skip a test, drop Edge or raise a
  timeout to gain speed.
- Never edit `src/`.
