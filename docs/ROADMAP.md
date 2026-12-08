# Development roadmap

**Highest long-term priority: prepare a record-centered foundation before
adding new lifecycle views.** [Foundation readiness plan](FOUNDATION_PLAN.md)
(F1–F8). The maintainer has deferred those views; this priority defines
structural readiness, not their implementation.

Updated 2026-12-07 (America/Chicago; 2026-12-08 UTC) after reviewing
v5.75 (`646dc90`), including developments #73–#83 against the previous roadmap.
See [the v5.75 review](CODE_REVIEW_V5_75.md) for reproductions and limits.

**Success:** staff can quickly identify their next action, see the actual owner
and status of parallel work, understand the age and limits of the evidence,
and open the correct record in Accela. Long-term success also means that an
issued permit with no review tasks can be represented, enriched and selected
without duplicating data-loading, filtering, eligibility or detail logic.
New departments and future lifecycle views should reuse that foundation.

This is the authoritative priority list. [The implementation guide](DIRECT_SQL_VIEWS_ROADMAP.md)
defines the database/view contracts and acceptance checklist.
[The independent review](INDEPENDENT_REVIEW_2026-12-07.md) records the reproduced
defects and supporting evidence. Earlier reviews remain historical evidence;
a shipped feature or green CI does not mark the open items below complete.

## Top long-term priority: foundation readiness (F1–F8)

**Decision:** prepare the structure for future record/lifecycle views now in the
development plan; keep the views themselves deferred. The current architecture
is a useful base, but its full lifecycle extensibility has not been proved.
**Status (5.80):** the F1–F8 software contracts are implemented and proven
with synthetic, test-only data; see [FOUNDATION_READINESS](FOUNDATION_READINESS.md)
for the capability matrix, evidence and contributor recipe. Source schemas,
access, freshness and staff rules for the deferred views remain unknown, and
no deferred view is implemented.

[FOUNDATION_PLAN](FOUNDATION_PLAN.md) gives instructions, dependencies,
compatibility requirements and measurable completion gates:

| Item | Foundation objective | Required proof |
|---|---|---|
| F1 | Record identity/lifetime independent of review tasks | A zero-review issued record survives normalization and source changes |
| F2 | Stable typed subjects, relationships and full timestamps | Repeated tasks/attempts remain distinct through reorder/cardinality changes |
| F3 | Versioned source contracts, coverage and independent loading | Validated snapshots declare contribution, scope, freshness and unknowns |
| F4 | Separate lifecycle facts, eligibility and display | Stage presence or missing data never becomes an unsupported ready/expired claim |
| F5 | Deterministic merge, provenance and persistence migrations | Replay/arrival order/partial failure preserve the documented record and notes |
| F6 | Shared selectors and composable record details | Test-only non-review selector/section plugs in without generic-engine changes |
| F7 | Bounded queries/history/rendering with real measurements | Unused sources stay unloaded; complete samples and scope-aware counts are recorded |
| F8 | Capability matrix and contributor recipe | Readiness evidence and future schema/access/rule unknowns are explicit |

**Immediate work:** keep R1–R10 corrections as the current safety/correctness
tasks. Implement them in a way that advances F contracts; link shared PR/test
evidence instead of commissioning a second rewrite. F is the top long-term
track governing structural work, ahead of additional feature scope.

**Deferred examples:** a separate no-plan-review issuance queue, issued permits
needing inspections, previous inspection results and expiration/renewal
monitoring. Do not add their production queries, screens, policy calculations
or empty tabs while doing F work. Existing issuance/Other reviews/history
trials may be corrected and stabilized.

**Foundation acceptance:** prove with synthetic inputs that a record with no
reviews can carry distinct inspection-shaped subjects and authoritative date
evidence, feed a test-only selector/details extension and preserve identity,
coverage and uncertainty through failures. Keep all current view behavior,
local tracking and deployment checks passing. This does not prove future
database access, invent future business rules or enable a new view.
Current real-workstation acceptance remains pending in A6/SA01–SA16.

## Current baseline and scope

- Building, Zoning and Sign share the active-workflow source. Historic and
  Site Plan have their own sources. All three default to database-first
  `auto` with SSRS fallback; Site Plan was normalized in v5.68.
- `/db/tasks.xml` supplies current assignments and Other reviews; issuance
  and review history have their own database-only sources. Issuance/Other
  reviews/history are trials, not accepted production workflow guarantees.
- Direct SQL is fixed release-controlled text in `report_scripts.py`,
  executed through the staff member's Windows sign-in. The browser continues
  to consume report-shaped XML. Historic SQL emits named columns already;
  positional-column risk remains in the SSRS fallback.
- SQL migration defaults shipped before multi-day parity and second-account
  acceptance were complete. Those checks remain open in A6.
- Personal notes/follow-ups stay local to each computer. Shared messaging is
  on hold. The dashboard remains read-only; workflow changes happen in Accela.
- Retain the **30-day Site Plan record-open-date test window**, existing review
  warnings and **no new formal Site Plan deadlines**. Widening coverage later
  needs an explicit scope decision and coordinated SQL/report/UI changes.
- Preserve single-file HTML delivery, standard-library runtime, loopback-only
  serving, existing view IDs and saved preferences. No framework rewrite is planned.

## Assessment against the implemented roadmap

The review verified v5.75 against all 131 remote files. Local checks passed:
275 Python tests (13 Windows-only skips), 222 JavaScript tests, 78 Chromium
scenarios, build consistency, syntax and lint. Main's Windows/Ubuntu CI and
staff-ZIP build also passed. Additional edge-case reproductions found R1–R10;
passing existing checks therefore does not make the whole plan complete.

| Item | Current assessment | Next evidence/action |
|---|---|---|
| A1 | Original defect fixed and regression-verified | Preserve exact serializer-shape test; A6 ordinary source load |
| A2 | Blank-active fix verified; lifecycle partial | R4; actual Historic parity |
| A3 | Assignment separation implemented; selection/coverage partial | R10; A6 task names/identity/concurrent-instance checks |
| A4 | Labels/diagnostic wording implemented; consumers partial | R1; verified source guarantees/watermark |
| A5 | Source policy implemented; schema validation partial | R8; per-source rollback |
| A6 | External results not recorded | Staff and DBA/IT acceptance record |
| B1 | Working registry; contract/invariants partial | R8 and registry/probe/browser drift checks |
| B2 | Lazy loading implemented; independence/identity partial | R2/R7; verify workflow keys |
| C1 | Issuance trial implemented; R1 corrected in 5.79; definitions pending | required-review/fee/hold validation |
| C2/C3 | Combined Other reviews trial implemented; R2/R3 corrected in 5.78 | validate real department/task coverage |
| D1 | History trial implemented; R5/R6 corrected in 5.76 | staff definitions and actual records |
| D2 | Measurements implemented; R9 sampling corrected (5.80) | accepted machine and busy-time source timings |
| F1–F8 | Contracts implemented and proven with synthetic data (5.80) | FOUNDATION_READINESS; deferred-view sources/rules unknown; no new views |
| E1/E2 | Deferred discovery | Later request plus intended users/access/rules; F foundation first |

## Next: v5.75 correctness follow-up

All R items are **Open**. They are ordered before additional feature scope.
Each should be a focused PR with its ID, reproduction, relevant regression and
completion evidence. Detailed evidence is in [the review](CODE_REVIEW_V5_75.md).

### R1 — Recompute issuance readiness when evidence changes (high)

**Status:** implemented in 5.79: `issuanceEvidence` (current + live freshness), `issuanceVerdict` shared by Building/Zoning/Sign rows, cards, filters and Full details (stage shown as "At Permit Issuance"), and a full redraw whenever `issuanceEvidenceKey` changes (clock timer, refresh start/failure/success, file). Tests: clock advance, failed refresh, unknown freshness and recovery, un-invoiced fees in other views; browser scenario on the rendered UI with a clock advance.

**Objective:** old, failed, downloaded or unverified-source evidence cannot retain
an unconditional Ready to issue classification.

**Instructions:** fix time/metadata-dependent caching in `59-issuance.js`,
`35-review-tasks.js` and the report/render pipeline. Invalidate or recompute on
expiry, refresh start/failure/success and source changes. Separate legacy
`p.ready` (issuance stage present) from verified readiness, so older Building/
Zoning/detail labels do not contradict the issuance evidence. Update list, cards,
filters, details and workload consistently. Require the agreed source-quality
policy as well as a recent fetch.

**Done when:** a same-day clock advance past the freshness limit, a metadata-only
failed refresh and an unknown-source response all produce a qualified needs-
verification state, then recover correctly after valid fresh evidence. Test the
rendered UI, not only a direct call to `issuanceCategory`. A record with
un-invoiced fees must not say Ready to issue in older views/details while the
issuance trial correctly says Needs verification.

### R2 — Render Other reviews independently (high)

**Status:** implemented in 5.78: sources contribute records unless `records: false`; the first paint needs a permit or the open view's own loaded report, so a task-only Other reviews list renders and filters while failed views keep their badges and file recovery; browser scenario with every other source failed.

**Objective:** working task data stays usable when main/Historic/issuance fail.

**Instructions:** separate source record contribution from its `section`
metadata in `57-reports.js`. The task source now creates Other reviews records;
do not treat it as assignment-only. Keep error/recovery UI scoped to the
affected view.

**Done when:** a task-only valid Fire Review renders and filters with all other
sources failed; a valid empty queue is explained accurately; failed main data
still has recovery; cached/source outage scenarios preserve focus and coverage.

### R3 — Apply explicit task lifecycle rules in Other reviews

**Status:** implemented in 5.78: `othTaskOpen` / track `taskOpen` / `trackTaskOpen` used by filters and `workOpen`; approved-unfinished is ours ("Approved, not yet advanced"); unknown completion is listed as "Completion not reported" and agreed open by every consumer; tests for approved-unfinished, unknown, completed and inactive.

**Objective:** lists, filters, work queues and counts agree about what is open.

**Instructions:** fix `58-tasks.js` / shared task/work selectors so Approved
with Active=Y/Complete=N remains actionable if advancement is outstanding.
Treat missing completion as unknown evidence rather than manufacturing false.
Add an explicit verification/data-check path where evidence is insufficient.

**Done when:** approved unfinished, completed, inactive and unknown-flag cases
agree across status cards, same-task staff/type/department filters, My work,
team workload and details. Existing genuine completed context remains separate.

### R4 — Keep inactive Historic companions out of current work

**Status:** implemented in 5.78 in `histTasksFromFlags`: with none active, an explicitly unfinished inactive task beside a finished one is context; with nothing finished, both still show. Original blank-active/both-active and SSRS tests pass. Actual Historic parity remains A6.

**Objective:** approved-awaiting-issuance context does not revive inactive work.

**Instructions:** retain task flags through Historic normalization and shared
selectors; when neither Historic task is active, do not mark an inactive
unfinished companion as current Needs Review merely because it has data.

**Done when:** an inactive unfinished Landmark companion beside an inactive
approved Historic review stays context, with no current work/count attribution.
Keep the original blank-active/both-active and positional-SSRS tests passing.

### R5 — Make history errors recoverable and visible

**Status:** implemented in 5.76: whole fetch/parse chain caught, loading always cleared, last good copy kept with a visible refresh-failed notice and Try again, on-demand Refresh; browser scenario with HTTP-200 wrong XML and a failed refresh over old rows.

**Objective:** parse or refresh failures cannot wedge Metrics or hide stale history.

**Instructions:** catch fetch and parser failures in `91-history.js`; always
clear loading; retain old rows with an explicit stale/error notice and working
retry. Use the established report error/last-good-copy semantics.

**Done when:** HTTP-200 malformed/wrong XML produces a recoverable error and no
uncaught rejection; a failed refresh with old rows shows its failure; subsequent
retry succeeds without reloading the application.

### R6 — Correct history transitions, window and scope

**Status:** code implemented in 5.76: explicit terminal/decision/resubmission transitions (`CONFIG.HISTORY.TERMINAL`), unmeasured closures without invented dates, reopen-to-decision, an as-of upper bound (future-dated statuses ignored and counted), SQL scoped to qualifying task instances with a deterministic tie-break; the three reproduced cases plus withdrawal, future, tie and out-of-window cases have tests. **Still open:** staff confirmation of definitions and intake-versus-task-start origin, the DBA-confirmed event key, and ten real-record comparisons (A6) before the trial is promoted. The payload is bounded by qualifying instances rather than server-side aggregates.

**Objective:** completed/withdrawn tasks are not counted as still waiting, and
the printed definitions match the computed metrics.

**Instructions:** define terminal, decision, applicant-wait and re-review
transitions; handle approval without a resubmission event without inventing
dates; count reopenings that transition directly to another decision status.
Enforce an as-of upper bound. Scope SQL by qualifying task instance rather than
pulling unrelated historical tasks from qualifying records; agree stable event
tie-breakers and bound/aggregate the payload. Confirm intake-versus-task-start
origin and status definitions with staff.

**Done when:** the three reproduced terminal/reopening cases, future dates,
old companion tasks, tied events, missing events and reopen cycles have explicit
expected results. Synthetic fixtures and ten varied real-record comparisons
agree with published definitions before the trial is promoted.

### R7 — Keep Site Plan task keys stable as tasks appear/disappear

**Status:** implemented in 5.77: keyed tasks are always `label #instance` (independent of cardinality), unkeyed ones are marked `keyVerified: false`, and `migrateWorkKeys` moves legacy label-keyed observations once, only when unambiguous; one/two/one, reorder and duplicate-row tests. TID4/TID5 meaning still to verify (A6).

**Objective:** an unchanged task never becomes a false departure/new task.

**Instructions:** use verified instance keys independent of label cardinality,
with an explicit migration for legacy observed-history keys. Do not claim
guaranteed identity where source keys are missing; verify TID4/TID5 in A6.

**Done when:** one task → two same-name instances → one task keeps the original
instance's key/observation association; row reordering and duplicate join rows
also pass. Record-scoped personal notes remain intact.

### R8 — Validate source identity and each row before caching

**Status:** implemented in 5.77: `_database_answer_problem` checks root/namespace (or Name), per-row non-empty keys and optional-column presence before caching, for database views and the database leg of every auto source (falls back once); registry/probe/page invariants in `tests/test_database_views.py`.

**Objective:** a successful server response satisfies its declared source contract.

**Instructions:** extend descriptors/checks in `serve_dashboard.py` to validate
root/report/namespace, per-row required nonempty keys and optional nullable
fields. A union of columns across unrelated rows is insufficient. Keep business
category rules in the browser and report fallback bounded.

**Done when:** unrelated empty XML, split-key rows and wrong namespaces are
rejected before caching; correct empty queues and valid optional NULLs pass.
Auto sources fall back once when invalid; database-only sources fail clearly.
Add registry/probe/browser schema invariants.

### R9 — Measure completed filter passes in the benchmark

**Status:** implemented after 5.79 (development tool only): the driver clears the sample, waits for each debounced pass and its paint, fails unless exactly 20 passes completed, and reports sync filter p95, search latency p95, Site Plan lazy load and UTF-8 payloads separately; baseline re-recorded in `docs/PERFORMANCE.md` with machine and Chromium version.

**Objective:** p95 corresponds to the stated repeatable workload.

**Instructions:** clear the sample, wait for each debounced filter completion,
assert sample count, then record p95. Separate synchronous filter, debounce/
paint/search latency, full-source load and render measurements. Keep payload
and server-stage labels accurate.

**Done when:** the committed driver records exactly 20 intended completed passes
at 1k/5k/10k with full coverage and no page errors, and the standard baseline is
re-recorded with machine/browser details. City-PC SQL/source timings remain A6.

### R10 — Preserve full timestamps when selecting the current assignee

**Status:** implemented in 5.77: `assignedAt`/`statusAt` full times, `liveTasksFor`/`compareLiveTasks` with a deterministic instance tie-break, concurrent instances kept and shown ("Also active"); 09:00/14:00, true-tie and missing-date tests in both row orders. Staff identity/instance mapping remains A6/SA04.

**Objective:** the documented most-recent assignment rule is deterministic.

**Instructions:** preserve the validated full AssignedDate timestamp in
`58-tasks.js` instead of sorting day-only display dates. Use a stable tie-breaker
for true timestamp ties and retain a clear policy for multiple active fixed-
review instances; do not silently drop concurrent ownership from the model.

**Done when:** two same-name active reviews assigned at 09:00 and 14:00 on the
same date select the intended latest instance regardless of SQL row order.
True ties, missing dates and concurrent-instance coverage have explicit tests;
staff identity/instance mapping remains part of A6/SA04.

## Delivery order and ownership

Status below distinguishes **implemented code**, **open corrections** and
**external acceptance pending**. This documentation update fixes no runtime
behavior. Original A1 is verified fixed; follow R1–R10 before expanding the trials.
A developer owns code, fixtures and tests; the maintainer owns prioritization
and release evidence; staff reviewers validate real workflows; the DBA/IT
owns database access, encryption and source guarantees.

| Order | Phase | Intended result | Dependency |
|---|---|---|---|
| Top long-term | F1–F8: lifecycle-capable foundation | Record-centered extension without duplicated engines | FOUNDATION_PLAN; related R fixes first |
| 1 | A: trustworthy current work | Preserve verified fixes; finish reopened lifecycle/freshness/schema work | R1–R10 and A6 below |
| 2 | B: reusable view foundation | New views follow one tested contract and load economically | Use A's corrected semantics |
| 3 | C: operational queues | Issuance, trade and agency work with clear next actions | B and source-specific acceptance |
| 4 | D: history and metrics | Explain turnaround with agreed, reproducible definitions | Stable task identity and history definitions |
| 5 | E: later audiences | Useful inspection/enforcement views with appropriate access | Staff discovery and data authorization |

Offline development can continue while external checks are pending. Do not
expand a source's general staff rollout until its acceptance evidence is recorded.
Ship focused PRs; do not combine a defect fix, broad refactor and new queue.

## Phase A: make current work trustworthy

### A1 — Fix empty SQL fallback (highest priority)

**Status:** Implemented and regression-verified in v5.65 ([#73](https://github.com/kpbunnow/permit-review-dashboard/pull/73)); the exact empty collection now falls back. No new A1 defect found. Ordinary city-PC source acceptance remains part of A6.

**Objective:** an unexpectedly empty active-workflow query must not silently
erase Building, Zoning and Sign work.

**Instructions:** replace the substring check in `serve_dashboard._from_source`
with actual row detection or a trusted serialized row count. Use the exact
`<Details_Collection />` shape produced by `report_scripts.PS_SQL_SCRIPT`
in `tests/test_active_workflow_database.py`.

**Done when:** SQL rows are accepted; zero-row active-workflow `auto` invokes
SSRS; database-only remains database-only; legitimate empty Historic data
remains valid. Existing last-good-data/error behavior still passes.

### A2 — Preserve every active Historic task (highest priority)

**Status:** Original blank-active case implemented and verified in v5.66 ([#74](https://github.com/kpbunnow/permit-review-dashboard/pull/74)). **Partially complete:** R4 reopens inactive-companion/workload handling; real task-list parity remains A6.

**Objective:** an active blank Landmark or Local Historic task remains visible
when its companion review has populated fields.

**Instructions:** update `HISTORIC_SQL`, its named-column adapter and
`mergeHistoricRow` in `src/js/55-historic.js` to carry explicit task presence,
activity and completion evidence. Keep positional SSRS compatibility separate.
Do not infer absence from blank reviewer/status/comments.

**Done when:** both blank/populated permutations, both active/blank, inactive
companions, approved-awaiting-issuance and reopened tasks have correct rows,
status cards, reviewer filters, detail blocks and team workload counts.

### A3 — Separate current assignment from action-by

**Status:** Current-assignee/action-by separation implemented in v5.70 ([#78](https://github.com/kpbunnow/permit-review-dashboard/pull/78)); assignment fallback is explicit. Coverage remains conditional on live task-name matching and A6. R10 corrects same-day assignment selection. Stable staff IDs and concurrent fixed-review coverage remain development gaps.

**Objective:** My work and team workload describe current responsibility.

**Instructions:** add verified assigned-user IDs/names/departments and assignment
dates to Building/Zoning/Historic source adapters. Keep action-by separately
for history. Update `30-permit-model.js`, shared task selectors and
`65-work-center.js` / `66-work-tools.js`. If the source does not expose current
assignment, show “Current assignment not reported”; never substitute a previous actor.

**Done when:** after reassignment from staff A to B, open work belongs to B;
the prior decision remains attributed to A. Unknown assignment stays unknown.
Site Plan's existing same-open-task staff/type filtering still passes.

### A4 — Show source freshness honestly

**Status:** Source-class/fetch-time labels and diagnostic wording implemented in v5.67 ([#75](https://github.com/kpbunnow/permit-review-dashboard/pull/75)). No verified source-as-of watermark is available. R1 must make issuance consume freshness consistently; A6 must verify source guarantees.

**Objective:** staff can distinguish a successful refresh from fresh underlying data.

**Instructions:** carry source classification (`live`, `daily copy`, `unknown`),
server fetch time and nullable source-as-of through source metadata into badges,
workload coverage and readiness explanations. Replace the claim that
`MAX(GPROCESS.REC_DATE)` proves copy update time; use a verified load watermark
or label that number as latest recorded workflow activity.

**Done when:** daily/unknown data never acquires a “live/current data” claim
merely by refreshing. Missing watermarks, failed refreshes, files and source
fallbacks keep accurate wording. Time-zone and stale-source tests pass.

### A5 — Normalize source policy and recovery

**Status:** Database-first Site Plan, settings precedence, combined errors and recovery help implemented in v5.68 ([#76](https://github.com/kpbunnow/permit-review-dashboard/pull/76)). **Partially complete:** R8 strengthens the incomplete schema contract; real-PC rollback remains A6.

**Objective:** source choice and fallback are predictable across sections.

**Instructions:** make Site Plan database-first on `auto`, with explicit
per-computer report/database/auto settings and environment precedence matching
the other sources. Document the behavior change. Keep the 30-day scope.
Use a small server-side schema contract to reject unusable SQL responses
before caching them; do not duplicate browser business rules.

**Done when:** success, access denial, timeout, empty-result policy and malformed
schema cases select the documented source; fallback occurs at most once; its
actual source is visible. Desktop and console paths agree. Recovery help names
the failed source and rollback works. Waiting/browser deadlines cover the
chosen fallback budget; duplicate requests do not launch duplicate queries.

### A6 — Complete migration and access acceptance

**Status:** **External acceptance pending, confirmed by the maintainer.** Use the itemized [staff acceptance checklist](STAFF_ACCEPTANCE_V5_75.md) (SA01–SA16) for roles, steps, expected results and a copyable result entry. [Release acceptance](RELEASE_ACCEPTANCE.md) includes the v5.75 regression gates. Record dated, sanitized staff/DBA results before changing this status.

**Objective:** demonstrate correctness and access on ordinary city workstations.

**Instructions:** the maintainer and staff compare record/task IDs, assignments,
statuses and readiness against Accela and the SSRS baseline over several working
days, including a busy period. Use a second staff identity to load **every actual
query**, not only `--diagnose --database` (the Historic probe checks fewer tables).

The DBA/IT confirms least-privilege access, linked-server identity mapping,
source schedules/watermarks, and SQL transport encryption/certificate validation.
The connection string currently does not explicitly request encryption.
Verify session encryption before treating it as established.

**Done when:** discrepancies are resolved or explained; evidence and timings
are recorded in [release acceptance](RELEASE_ACCEPTANCE.md), using
[the acceptance template](ACCEPTANCE_RECORD_TEMPLATE.md); the documented
per-source report rollback is rehearsed. A diagnostic count alone is insufficient.
Do not commit real exports, contacts or staff identifiers.

**Phase A exit:** original A1 coverage stays green; R1/R3/R4/R8 and A1–A5
checks pass, and A6 is recorded for the affected sources.
A3 may expose “assignment not reported” where data access is still pending;
that is an honest limited state, not completed assignment coverage.

## Phase B: make additional views inexpensive and consistent

### B1 — Introduce the database-view registry

**Status:** Registry, endpoints and caches implemented in v5.69 ([#77](https://github.com/kpbunnow/permit-review-dashboard/pull/77)), with tasks, issuance and history consumers now present. **Partially complete:** R8 covers root/per-row schema validation; DB probes/browser descriptors still need drift invariants.

**Objective:** adding a database-only source requires a fixed query, one server
descriptor, one browser descriptor/adapter, and its fixtures/tests.

**Instructions:** use the contract in the implementation guide. Generate
endpoint/cache/diagnostic wiring from descriptors while keeping shipped URLs
and source-setting behavior compatible. Keep distinct source failures isolated.
Prove the pattern with the first C1 trial; avoid a speculative framework.

**Done when:** one new source needs no copied request handler or cache plumbing;
existing source tests pass, and unknown source/query names are rejected.

### B2 — Add stable task identity and economical loading

**Status:** Section-scoped loading and instance-aware Site Plan separation implemented in v5.71 ([#79](https://github.com/kpbunnow/permit-review-dashboard/pull/79)). **Partially complete:** R2 fixes independent Other reviews rendering and R7 fixes cardinality-dependent history keys. TID4/TID5 semantics remain unverified; history loads on demand.

**Objective:** repeated tasks do not collapse, and more views do not multiply
every startup's work.

**Instructions:** verify and map source workflow-instance keys (including the
meaning of Site Plan TID4/TID5 before using them). Separate duplicate join rows
from repeated workflow instances/cycles. Define source loading by selected view,
daily-work scope and opened Metrics panel. Preserve a complete snapshot when a
combined workload view is requested.

**Done when:** duplicate names, reopened cycles and refreshed row order preserve
task identity, notes and change observations. Unused sources are not fetched;
in-flight requests share work; partial source failures are visible and counts
are labeled by coverage.

## Phase C: stabilize existing operational trials

These C items describe already shipped trial work. Stabilize it under the
current corrections/acceptance plan; do not expand into the deferred lifecycle
views until the foundation gate and a later view request establish scope.

| Item | Objective and instructions | Completion evidence |
|---|---|---|
| C1: Issuance review (**trial v5.72, #80**; R1 correction and required-review/fee/hold/ownership policy acceptance pending) | Distinguish **At Permit Issuance** from **Ready to issue**. Show required reviews, incomplete/unknown evidence, balance, holds, current owner and source time. Aggregate fee/payment lines before joining tasks. | Unfinished/unknown requirements, holds or stale/unverified evidence cannot produce an unconditional ready claim. Issuance membership, totals and next-owner details match staff checks. |
| C2: Trade reviews (**trial v5.73, #81**, combined as Other reviews; R2/R3 and staff coverage acceptance pending) | One Plumbing/Electrical/HVAC view with a trade filter. Verify exact task names, completion flags and current assignment. Reuse shared task/status/filter components. | Counts drill into the exact open tasks; combined task-type/staff filters match the same task; completed context is separate. |
| C3: Agency reviews (**trial v5.73, #81**, see C2; R2/R3 and department/task acceptance pending) | Fire/Engineering/Traffic/Utilities queues grouped by actual assigned department and task. Extend existing daily-work/team surfaces. | Staff can identify their action and parallel owners without opening each record. Unknown owners and missing sources remain explicit. |

For each C item: use the [new-view checklist](DIRECT_SQL_VIEWS_ROADMAP.md#new-view-definition-of-done),
ship as a trial until source-specific acceptance is recorded, and retain
Accela as the place to change workflow. Do not build another personal-tracking
or messaging system as part of these queues.

## Phase D: explain turnaround and improve scale

### D1 — Agree history definitions, then implement metrics

**Status:** Trial implemented in v5.75 ([#83](https://github.com/kpbunnow/permit-review-dashboard/pull/83)); **corrections required before relying on its figures** (R5/R6). Ten synthetic hand-counted examples pass, but terminal states, error recovery, window/scope and bounded-history behavior are incomplete. Staff definitions and real-record comparisons remain A6.

Define actual decision statuses, resubmission cycles, reopened reviews,
applicant waiting time and reviewer attribution before writing aggregates.
The first event after intake is not necessarily a decision; repeated
Additional Info Required rows do not necessarily mean separate resubmissions.

Return small aggregates/date boundaries and load only when Metrics opens.
Use the existing city-business-day calculation with explicit interval endpoints.
**Done when:** ten varied records, including reopened and applicant-wait cases,
match a hand-checked calculation; definitions and exclusions are visible.

### D2 — Measure performance and refine the display

**Status:** Instrumentation and initial benchmark implemented in v5.74 ([#82](https://github.com/kpbunnow/permit-review-dashboard/pull/82)); **partially complete**. R9 invalidates the claimed 20-pass filter sample in the committed driver. An audit-only corrected sample is recorded in [PERFORMANCE](PERFORMANCE.md); committed driver correction, stage-label precision and busy-time city-PC timings remain open.

Capture SQL duration, row count, payload size, serialization, parsing, rendering
and filtering separately, without report contents or staff identifiers.
Benchmark 1,000/5,000/10,000-record synthetic sets and busy-time source loads.

Initial engineering targets to validate in the pilot: typical source SQL
p95 at or below 5 seconds, 1,000-record initial client render at or below
2 seconds, and 1,000-record filter p95 at or below 200 ms on the agreed test
machine. These are proposed software performance budgets, not permit deadlines.
Record the machine/browser/sample and adjust transparently from measurements.

Use incremental rendering/pagination only when measured results justify it.
Preserve full-dataset search/counts, printing and keyboard focus.
**Done when:** timing evidence identifies the bottleneck; normal and large cases
meet recorded budgets or have a documented scoped limitation. Keep the 24-inch
Full HD layout comfortable at 100/125/150% scaling and 200% equivalent zoom.

## Phase E: later audiences and lifecycle views (deferred)

- **E1, inspections:** first agree daily needs with inspection staff. Pilot
  today/this-week scheduling, results and reinspections using the same contracts.
  Do not infer a missed obligation from elapsed time alone.
- **E2, enforcement:** first agree authorized roles and minimum necessary
  fields. Enforce access at the database/query boundary; a separate section or
  hidden button is not authorization. Pilot only after those checks.

These remain discovery/deferred items. No new inspection, inspection-history,
no-plan-review issuance or expiration view is requested now. F1–F8 prepares
shared contracts with synthetic examples; a later view request starts actual
source/policy discovery and implementation. Source-specific staff acceptance
is required before operational rollout. Deferred features are not dependencies
for correcting current A–D behavior.

## Common delivery and completion rules

1. Read `AGENTS.md` and `FOUNDATION_PLAN.md`; preserve the F priority and deferred
   feature scope. Take the next unblocked correction/foundation item and reproduce the behavior
   with synthetic input before fixing a defect. Confirm current code: this
   roadmap assesses v5.75 and may outlive later fixes.
2. Keep one focused change per PR, cite its item ID, list intentional behavior
   changes and explain what staff will see.
3. Run required Python/JavaScript/build/lint checks; add a browser scenario for
   changed DOM/filter behavior. Keep generated HTML synchronized. Bump VERSION
   and CHANGELOG for staff-delivered behavior, not roadmap-only edits.
4. Record Windows/city-machine limitations explicitly. Record real acceptance
   separately; offline CI cannot certify database parity or staff permissions.
5. Before marking an item Done, link its merged PR, release and acceptance
   evidence here. If an external dependency is pending, state it and continue
   independent work; do not label it complete or silently change the requirement.

## Staff acceptance instructions

The maintainer confirmed that real-workstation checks have **not** been
completed. [STAFF_ACCEPTANCE_V5_75](STAFF_ACCEPTANCE_V5_75.md) itemizes
SA01–SA16, including account/source coverage, assignments, Historic/Site Plan,
issuance, history, recovery, display, performance, DBA/IT and multi-day closeout.
Run relevant cases after their R corrections; a known v5.75 failure is not a
passed acceptance check. Record Pass/Fail/Blocked with evidence and an owner.

## Remaining external inputs

- DBA/IT: A6 access, transport encryption, remote identity and source-as-of guarantees.
- Staff: task/status validation, issuance prerequisites, trade/agency scope,
  historical metric definitions and real-machine acceptance.
- Maintainer: wording for the two disabled email templates, update-share
  publishing permissions, branch protection and merged-branch cleanup.
- SSRS owners: optional fallback publication and stable named Historic columns.
  New database-only views do **not** require a newly published SSRS report.
- Future Site Plan expansion: update `LAND_USE_SQL`, any SSRS equivalent and
  `CONFIG.LAND_USE.WINDOW_NOTE` together when widening the approved test scope.

## Shipped history (reference)

The tables below retain earlier work; the active plan above supersedes their
old “nothing scheduled” conclusion. Full version history is in [CHANGELOG](../CHANGELOG.md).

### Done (2026-11-21)

| Item | Version |
|---|---|
| Full code review: long-email copy could paste old text; short Historic reports refused over one odd row; "N of M" counted other views' permits; reports fetched one after the other | 5.24 |
| Keep the last good Historic data when only the Historic refresh fails | 5.25 |
| `Install\Check_Update_Folder.bat` (catches the 5.19 mistake) and `tools/make_update_package.py` | 5.26 |
| `--diagnose` checks the Historic report; server-side report failures named | 5.27 |
| One table defines the views (`REVIEW_TYPES`); Historic code in its own file; server report table (`REPORT_ENDPOINTS`) | 5.28 |
| The report server's own reason shown when a report fails (tested with the real fetch script on the Windows CI runner) | 5.29 |
| Historic metrics count each task under its own reviewer | 5.30 |
| "New version waiting" message when an older copy is still running | 5.31 |

### Done (2026-11-22): display improvements

| Item | Version |
|---|---|
| Row hierarchy, urgency in words and icons (not colour alone), clock start shown, Compact / Comfortable density | 5.38 |
| One-row filter bar; reviewer and district in a Filters area with a count; removable active-filter chips; Clear filters keeps the department | 5.39 |
| Freshness badge per report; one banner scoped to the selected view's report with Refresh, file recovery and help; fixes a hidden main-report failure and duplicate Historic notices | 5.40 |
| Permit detail drawer: non-modal beside the list on wide screens, modal on narrow ones; keyboard and focus; Accela, copy and email from the drawer | 5.41 |
| Phones, tablets, touch targets, filter bar height, contrast fixes | 5.42 |
| Data notes collapsed to a one-line summary; badges, notes and count on one line | 5.44 |
| Full details as a large window over the dimmed dashboard (reviews side by side); row expanders, Clock line and copy-menu note removed | 5.45 |
| Land Use Review: a second section (header switch) built on the Land Use Active Workflow Tasks report | 5.46 |
| Description on the number/address line; Full details title line | 5.47 |
| Land Use read straight from the database while its report is not published | 5.48 |
| Direct-SQL migration, Phase 1: `--diagnose --database` access and freshness check | 5.61 |
| Phase 2: Building Code Review read straight from the database, per computer (`active_workflow_source`) | 5.62 |
| Phase 3: Historic read straight from live Accela data, per computer (`historic_source`) | 5.63 |


### Additional shipped baseline

- v5.51: daily visibility, personal tracking, observed changes and team workload;
  see [DAILY_WORK](DAILY_WORK.md).
- v5.64: database-first defaults for active workflow and Historic, installer
  settings correction and environment precedence. Its empty-result attempt
  was incomplete; v5.65 fixed the collection-wrapper case (A1, verified).
