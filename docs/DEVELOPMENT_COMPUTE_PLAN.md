# Use additional development capacity

ROADMAP owns priorities and status. This work plan describes useful execution
and evidence; it does not approve deferred production views or city access.
The [December 10 review](reviews/CODE_REVIEW_2026-12-10_RECENT_PRS.md) found queue-state,
keyboard and benchmark errors despite passing PR checks, so broaden scenarios
and validate measurements before investing in more interface features.

## 1. Repeatable synthetic scale and recovery (PERF1)

**Objective:** find failures before staff encounter larger datasets.

**Instructions:** on a development computer, run the existing browser and
performance tools against synthetic fixtures only. Install the integrity-locked
development tools as described in README. Run each size separately, with no
other benchmark competing for CPU; use three repeats and retain individual
results plus the median. Capture code commit, machine, browser and viewport.

```bash
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
NODE_PATH=tools/browser/node_modules SCALE_RECORDS=1000 node tools/scale_audit.cjs
NODE_PATH=tools/browser/node_modules SCALE_RECORDS=5000 node tools/scale_audit.cjs
NODE_PATH=tools/browser/node_modules SCALE_RECORDS=10000 node tools/scale_audit.cjs
NODE_PATH=tools/browser/node_modules SCALE_RECORDS=1000 SCALE_INTAKE=5000 node tools/scale_audit.cjs
NODE_PATH=tools/browser/node_modules SCALE_RECORDS=1000 SCALE_ISSUED=40000 node tools/scale_audit.cjs
NODE_PATH=tools/browser/node_modules node tools/history_payload_audit.cjs
python tools/history_payload_audit.py
NODE_PATH=tools/browser/node_modules node --expose-gc tools/history_stream_audit.cjs
```

`SCALE_INTAKE` (6.55) loads the Online Permits intake list at that size and
fails the run unless the Intake, Needs Information and Left at Intake chips and
lists hold exactly the synthetic split, and unless a failed intake refresh keeps
every listed record and marks the list as not refreshed. First result
(development container, December 12, 2026; synthetic, not city timing): 5,000
records (2.8 MB) opened in 0.9 s, each queue in 0.4-0.7 s, search 0.3 s,
Refresh 1.4 s, a failed refresh kept all 1,666 listed records, no page errors.
Today's live population was 1,416 (December 11).

Use the 6.27 scale driver, which requires a new task answer before accepting a
refresh measurement. Check expected record/task counts, full-data search and
filter reset, print coverage, refresh races, stale recovery, schema changes and
memory after repeated cycles. Add targeted synthetic regressions for verified
failures. Do not raise caps or silently truncate to make a test pass.

**Completion evidence:** repeatable counts, no page errors, timings/memory and
clear limits at each size. Synthetic performance cannot certify SQL speed or
Windows/Edge behavior. PERF1 A/E shipped in 6.29 at the maintainer's later
direction; the 6.31 corrections preserve that decision. City counts/refresh
timings remain pending, and personal/team staff acceptance remains deferred.

## 2. SQL authoring and full-projection validation (DEV2)

**Objective:** catch bad quotes, JOIN order and projection errors before city tests.

**Instructions:** reuse the implemented DEV2 ordinary SQL constants, wrapper
generator and corrected preflight/diagnostics; do not rebuild them. Preserve
typed binding/order, source/probe parity, source IDs, budgets, loopback and
read-only business access. Exercise quotes in comments/literals, NULLs,
Unicode, parameters and representative full projections; a count-only probe
does not prove selected columns. Follow the source recipe and implement safe
numeric SQL error/line diagnostics without returning raw driver messages.

**Completion evidence:** regression fixtures for prior failures and CI. A
synthetic SQL Server compilation job could follow if suitable infrastructure
is available; SQLite predicate tests and structural checks are not T-SQL
compilation or real-schema validation. Keep credentials and city networking
out of public CI. No new connection service or arbitrary SQL editor is needed.

## 3. Display, keyboard and state compatibility (UX1/M1)

**Objective:** preserve the approved quiet, one-line display as views grow.

**Instructions:** exercise 1920×1080, 1536×864 (125% effective width), 1280-wide,
and phone widths, both densities/themes and 200% zoom. Include long addresses,
multi-task records, NULL owners, approval provenance and record-only views.
Test keyboard opening/closing, focus after refresh, saved filters across queue
transitions, and data-quality/recovery notices. Extend the existing browser
driver rather than adding another runtime framework.

**Completion evidence:** readable values, no clipped actions/sideways page,
correct keyboard focus and counts, meaningful age units and stable saved
state. Preserve staff's chosen display; propose visual redesign separately.

## 4. If a spare authorized city workstation is available

Use a separate developer-kit folder and preview port, not a staff deployment.
Follow [NEXT_SESSION](NEXT_SESSION.md) one item at a time. Record narrowed
Assignments count, payload and quiet/busy timing; compare representative current
owners and repeated instances in Accela. Test the intended second account only
when authorized, and obtain DBA confirmation of the issued-date field.

Keep real rows/private metadata local. Return counts/timing/commit/query hashes
from the fixed developer checks; never schedule repeated production polling
merely because a computer is idle. S2's accepted source comparison need not be
repeated from scratch. All My work & team staff acceptance stays deferred.

**Completion evidence:** dated targeted outcomes and remaining blockers recorded
separately from synthetic checks. Package staff software once the candidate is
verified. Future inspections/history/expiration still need their own intake.
