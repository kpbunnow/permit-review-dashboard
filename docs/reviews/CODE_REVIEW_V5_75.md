# Development review: v5.75

Review date: 2026-12-07, America/Chicago (2026-12-08 UTC).
Repository: kpbunnow/permit-review-dashboard.
Reviewed main: `646dc904b16cb31aa1b4d32bf9ee66d2e1767fe6`, v5.75.
Comparison base: `ec5f3251e2eaca1fcfd4cc94c60b68951d1f0fd4`, the roadmap update.

## Assessment

Eleven merged developments (#73–#83, v5.65–5.75) implement substantial portions
of A–D. The original empty-result fallback defect is fixed, and the blank
active Historic task case is fixed. Current assignment is now separate from
action-by; source labels, database-first Site Plan, the database registry,
section loading, issuance/other-review trials and on-demand history are present.

The roadmap is **substantially implemented, but not fully complete**.
The new edge cases below require correction. The maintainer confirmed that
real-workstation acceptance still needs to be completed; the new views/history
remain trials. The itemized [staff acceptance checklist](../STAFF_ACCEPTANCE_V5_75.md)
provides roles, steps, expected results and a result template for that work.
A count of passing tests or ten synthetic hand-counted histories is not
acceptance against ten real Accela records.

Scope: all changed runtime sources and tests, queries and source contracts,
cache/freshness interaction, browser merge/loading, task assignment and flags,
history state and errors, performance instrumentation, packaging/CI evidence,
and roadmap/release documentation. Existing deployment boundaries were retained.
This review and roadmap update change documentation only; the defects below
remain open until their implementation PRs are recorded.

## Prioritized findings

| ID | Priority | Finding | Roadmap impact |
|---|---|---|---|
| R1 | High | Issuance claims survive stale evidence and conflict across old/new views | A4, C1 |
| R2 | High | Valid Other reviews cannot render when the task list is the only successful source | B2, C2/C3 |
| R3 | Medium | Other reviews mixes status text and unknown completion into inconsistent open-work rules | C2/C3 |
| R4 | Medium | Inactive unfinished Historic context becomes current work when neither Historic task is active | A2 |
| R5 | Medium | History parse failures wedge loading; failed refreshes with old rows hide the error/retry | D1 |
| R6 | Medium | History terminal/reopening transitions and window/scope handling need correction | D1 |
| R7 | Medium | Site Plan task identity changes when same-name task cardinality changes | B2 |
| R8 | Medium | Server schema checks accept unrelated empty XML and keys split across rows | A5, B1 |
| R9 | Medium | The benchmark does not measure the claimed 20 completed search/filter passes | D2 |
| R10 | Medium | Day-only assignment ordering chooses an earlier same-day assignee | A3 |

### R1 — Issuance readiness is cached beyond its evidence

References: `src/js/59-issuance.js:123`, `src/js/35-review-tasks.js:65`,
`src/js/70-rendering.js:38`, `src/js/57-reports.js:133`,
`src/js/D0-init.js:556`.

Issuance category depends on the clock and report metadata, but normalized
tasks are cached by record snapshot and day. Metadata-only updates do not
invalidate that cache. The minute timer refreshes the source notice/work
panel without rebuilding the main list/category cache.

Reproduced in Chromium: load a ready permit at 09:00 CT-equivalent test time,
advance five hours within the same day, and execute the freshness timer.
The page reports old data but the cached issuance subcategory remains
`Ready to issue`. A domain reproduction of a failed metadata-only refresh
returns cached `Ready to issue` while fresh calculation returns
`Needs verification`.

A separate reproduction with `freshness: "unknown"` and a recent successful
fetch also returns Ready to issue: `issuanceDataCurrent` only checks recent
load state, not the source classification.

A further reproduction found a cross-view conflict: the same permit with two
un-invoiced fees is Needs verification in Issuance, but its older Building
category is Permit Ready To Issue and Full details says Ready to issue.
Legacy `p.ready` means the issuance stage is present, not that its fees/holds/
prerequisites are clear. Separate stage presence from evidence-based readiness
and make the wording consistent across the application.

Fix direction: make readiness invalidation depend on evidence state/time,
including failures, source changes and expiry. Refresh rows, cards, filters,
details and workload together. Preserve old evidence visibly without retaining
an unconditional readiness claim. Define the acceptable evidence-age/source
policy explicitly rather than inventing a permit deadline.

### R2 — The task list is still classified as supplement-only

References: `src/js/57-reports.js:145` and `src/js/58-tasks.js:72`.

`mergeTaskRows` now creates permits for Other reviews, but
`paintAvailableReports` requires a successful snapshot from a source without
`section`. The task provider has `section: "bcr"` and is excluded.

Reproduced in Chromium with every list source unavailable and one valid Fire
Review in the task source: `combineReports()` contains one record; zero rows
are displayed. The domain path reports “No report data is available.”

Fix direction: distinguish contributes-records from section/assignment metadata.
Allow Other reviews to display its own source independently, with source-scoped
errors for failed views and file recovery still available where needed.
Do not turn a valid empty task queue into a success for an unrelated failed view.

### R3 — Other reviews does not consistently honor completion evidence

References: `src/js/58-tasks.js:107`, `src/js/58-tasks.js:122`,
`src/js/65-work-center.js:222`, `src/js/80-filtering.js:131`.

Two reproduced cases:
- Active=Y, Complete=N, Status=Approved becomes “Approved – Awaiting Other
  Review” and `workOpen=false`, although the task is explicitly unfinished.
  It disappears from actionable workload and its completed category is hidden
  among the Other reviews status cards.
- Missing Complete is accepted by `complete !== true`, mapped to
  complete=false/completionKnown=false, and counted as open by My work.
  Selecting a staff/task-type filter rejects it through `landUseTaskOpen`.
  The same task therefore appears or disappears based on which consumer is used.

Fix direction: use one explicit lifecycle/evidence contract across the list,
filters, cards, data checks and work panel. An approved unfinished task can
still need advancement. Unknown completion should appear as unknown/needs
verification, without being asserted as explicitly open or completed.

### R4 — Inactive Historic context can become actionable work

References: `src/js/55-historic.js:101` and
`report_scripts.py:189` (Historic population and task reduction).

When neither Historic task is active, `histTasksFromFlags` enables every
reported task. The SQL population permits this for approved reviews awaiting
Permit Issuance, and can include an unfinished inactive companion.

Reproduced: LandmarkActive=N, LandmarkComplete=N, LandmarkStatus=Assigned for
Review; HistoricActive=N, HistoricComplete=Y, HistoricStatus=Approved;
Tasks=Permit Issuance. The inactive Landmark task is shown as Needs Review and
can enter current workload instead of remaining context.

Fix direction: retain flags in normalized tasks; keep approved-awaiting-issuance
context visible while excluding inactive unfinished companions from open work.
Preserve the original blank-active regression coverage and SSRS compatibility.

### R5 — History loading/recovery differs from the report pipeline

References: `src/js/91-history.js:245` and `src/js/91-history.js:270`.

The rejection callback in `.then(success, failure)` handles a fetch rejection,
but not a parser exception thrown inside success. The final success callback
does not run, so HISTORY.loading remains a rejected promise and HISTORY.error
remains null. All subsequent attempts stop at the loading guard.

Reproduced in Chromium with HTTP 200 and `<Wrong/>`: loading remains true,
error state remains false, and an uncaught page error is emitted.

Separately, when a network refresh fails after rows were loaded, the error/retry
UI is rendered only when there are no rows. Existing rows hide that error, and
the HISTORY.error guard prevents a later automatic retry in the same session.

Fix direction: catch the full fetch/parse chain, clear loading on every outcome,
retain the last good rows with an explicit stale/error notice and working retry,
and keep failures isolated from ordinary workload metrics.

### R6 — History state transitions can report work that is already closed

References: `src/js/91-history.js:115` and `report_scripts.py:617`.

Reproduced synthetic sequences:
- Assigned → Additional Info Required → Approved: one approval **and one
  applicant still waiting**.
- Assigned → Additional Info Required → Revision Received → Withdrawn:
  **one re-review still open**.
- Assigned → Approved → Additional Info Required: **zero reopenings**,
  although the printed definition says any other status after approval/denial.

Pending applicant/re-review state must terminate or become explicitly
unmeasurable when later terminal evidence closes it. Never invent a resubmission
date to fill a missing event. A non-decision first status followed by Withdrawn
can likewise be misclassified as an undecided task still running.

Additional code gaps:
- `inWindow` has a lower bound only, so future-dated events count.
- SQL selects qualifying records into #hp, then returns both task tracks'
  histories for each record, including tasks that did not qualify themselves.
  That can bring old unrelated task state into current open counts.
- It returns raw status histories, not bounded per-measure aggregates as the
  roadmap requested. Ties in both status time and REC_DATE have no stable
  unique-event tie-breaker. Confirm event identity/columns with the DBA.

Fix direction: explicit terminal/decision/resubmission states, a complete
time-window policy, task-instance scope and deterministic event ordering.
Agree the definitions with staff before promoting the trial; retain end dates
and applicant-wait boundaries needed for business-day calculations. Confirm
time-to-first-decision origin (intake versus task start), since the trial uses
the task's first status rather than the original intake-based measure.

### R7 — Site Plan keys depend on how many same-name tasks are present

Reference: `src/js/56-land-use.js:201`.

Reproduced with an unchanged task instance 1/2:
- alone: key `Fire Review`;
- another same-name instance appears: key `Fire Review #1/2`;
- the other instance disappears: key `Fire Review`.

Row-order stability tests pass, but the same live task changes its history key
across these ordinary cardinality changes. Change observation can record a
false departure/new task and lose association with prior observations.
Personal notes are record-scoped and were not shown to be lost by this case.

Fix direction: verified instance identity independent of label/count, with an
explicit migration from legacy observation keys. Missing keys cannot establish
a guaranteed instance match. TID4/TID5 meanings still require A6 verification.

### R8 — Server-side schema validation is a union, not a row/root contract

References: `serve_dashboard.py:895` and `serve_dashboard.py:914`.

Reproduced with `_run_sql_report` mocked: `_fetch_database_view("tasks")`
accepts both `<Wrong/>` and this schema-invalid answer:

```xml
<Report>
  <Details RecordID="a"/>
  <Details ProcessId="1" StepId="2" Task="Fire Review"/>
</Report>
```

The union of attribute names passes, although no row has a usable complete key.
The unrelated empty XML passes because zero rows are allowed. Browser checks
can subsequently reject an answer already treated as a successful server/cache
result; auto fallback still does not cover those cases.

Fix direction: descriptor-specific root/name/namespace and per-row required
key validation. Preserve legitimate empty exports and nullable optional fields;
do not require a non-null reviewer/comment on every row or duplicate business
rules in Python.

### R9 — Benchmark p95 sampling is not synchronized to filtering

References: `tools/performance_audit.cjs:44` and
`src/js/80-filtering.js:281`.

The benchmark fills the search field 20 times without waiting for the
120 ms debounce, then samples the last 20 PERF.filter entries. Those entries
can contain earlier startup/view passes rather than the intended search sample.

Reproduced in Chromium: 20 rapid fills caused **one** completed filter pass.
The earlier filter-p95 table cannot certify the stated 20-search workload.

An audit-only corrected driver cleared the sample and waited for each pass.
At 1k/5k/10k it collected exactly 20 completed passes with no page errors.
Results and machine details are in [PERFORMANCE](../PERFORMANCE.md). This did not
modify the committed benchmark or application.

Fix direction: synchronize the benchmark to completed passes, assert sample
count and report synchronous filtering separately from debounce/paint/search
latency. Re-record the standard baseline before treating D2 as complete.

### R10 — Assignment ordering discards the time of day

References: `src/js/58-tasks.js:52` and `src/js/58-tasks.js:134`.

The task adapter parses AssignedDate with the day-only display parser.
`liveTaskFor` then sorts those dates to implement its documented most-recent
assignment rule. Two assignments on the same day become the same midnight.

Reproduced with two active Plan Review instances assigned at 09:00 and 14:00:
the earlier row is selected as current owner. Both stored dates equal
`2026-12-07T00:00:00.000Z` in the test, and reversing the input can change
which owner is selected.

Fix direction: preserve full validated workflow time for ordering, use stable
ties and define multiple-instance coverage. Keep display dates day-only if
desired. This is separate from the broader staff-ID/name mapping gap.

## Remaining development and acceptance gaps

- **A3:** assignment sourcing is implemented, but staff identity is still based
  on names, and live task selection uses one most-recently-assigned instance
  for each fixed review. Verify task names, duplicate-name staff and concurrent
  workflow instances; obtain stable user IDs where available.
- **C1:** the query aggregates fee/hold lines before joins, which prevents
  multiplication. However, absence of another active task is not a verified
  required-review roster. Confirm inactive/unfinished requirements, exemptions,
  hold severities, missing fee statuses and the meaning of fee status NEW.
  Current owner is displayed but not a readiness prerequisite; decide whether
  missing ownership requires verification. Keep the feature a trial.
- **C2/C3:** a combined Other reviews view is a reasonable reuse of shared
  filters, but it currently exposes every non-excluded active task. Staff must
  validate trade/agency coverage and administrative exclusions.
- **B1:** the registry works, but queries, browser descriptors and DB probes
  remain separately maintained. Add invariant checks to prevent drift while
  completing R8; a larger framework is unnecessary.
- **D2:** server timings still combine query, process startup and serialization;
  browser payload size uses string length rather than actual UTF-8 byte count.
  Keep labels accurate and collect real busy-time timings before diagnosing SQL.
- **A6:** second-account actual-query checks, multi-day Accela parity, linked-server
  mapping, source watermarks and SQL encryption/certificates remain unrecorded.
  The code still does not explicitly request SQL encryption. No live exposure
  was established by this review; IT must verify enforcement.
- **E:** inspections/enforcement remain deliberately deferred.

No new SQL-injection path or unsafe new HTML insertion was found in the changed
modules. Query text remains fixed and endpoints allowlisted. New history HTML
escapes actor/status text. These observations do not certify live permissions,
server encryption or a complete external security assessment.

## Verification and limits

All 131 remote blobs for the reviewed SHA were matched against the audit copy,
normalizing Git/working-copy Windows script line endings. Generated HTML matches src/.

- Python: 275 tests; all executed tests passed, 13 Windows-only skips.
- JavaScript: 222 tests passed.
- Chromium: 78 existing browser scenarios passed.
- Pyflakes, inline-script syntax and generated-build consistency passed.
- Additional isolated domain/browser reproductions established R1–R10 as above.
- Corrected audit-only benchmark: 1k/5k/10k, 20 completed filter samples each,
  full synthetic record/readiness coverage and zero page errors.
- GitHub main CI run 47958383315: Windows/Ubuntu Python 3.14, browser
  regressions and staff-ZIP build all succeeded.

All new reproduction and benchmark requests were mocked/intercepted; no city
SQL, SSRS or Accela endpoint was contacted. No staff-machine acceptance or
production timing was performed. The updated roadmap records implemented code,
open defects and external acceptance separately rather than declaring the full
plan complete.
