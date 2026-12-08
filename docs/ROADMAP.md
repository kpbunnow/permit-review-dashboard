# Development roadmap

**Highest long-term priority: prepare a record-centered foundation before
adding new lifecycle views.** [Foundation readiness plan](FOUNDATION_PLAN.md)
(F1–F8). The maintainer has deferred those views; this priority defines
structural readiness, not their implementation.

Updated 2026-12-08 (America/Chicago), follow-up review of main v5.87
(`e3b2621`) and merged developments #95–#98. Corrective/continuing foundation
work: [#99](https://github.com/kpbunnow/permit-review-dashboard/pull/99),
[#100](https://github.com/kpbunnow/permit-review-dashboard/pull/100) and
[#101](https://github.com/kpbunnow/permit-review-dashboard/pull/101). See the [follow-up review](CODE_REVIEW_2026-12-08_FOLLOWUP.md)
for reproductions, exact revisions and test evidence. The
[earlier December 8 review](CODE_REVIEW_2026-12-08.md) remains historical evidence.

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
a shipped feature or green CI does not establish external acceptance.

## Top long-term priority: foundation readiness (F1–F8)

**Decision:** prepare the structure for future record/lifecycle views now in the
development plan; keep the views themselves deferred. The current architecture
is a useful base, but its full lifecycle extensibility has not been proved.
The v5.84–5.87 work integrates production aliases/provenance, versioned source
metadata, explicit evaluation context, test-only record-view dispatch and
bounded history. This follow-up strengthens atomic identity evidence, alias
collection preservation, per-view selector isolation and bounded-history
coverage. Readiness remains scoped: source dependency enforcement, observation
contract migrations, full payload budgets and real-workstation acceptance still
need their stated proof. Future source access and rules remain unknown.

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

**Immediate priority:** fix any newly reproduced correctness regression before
structural work. The follow-up fixes protect identity, workload preservation,
view membership and metric coverage while advancing F1/F3/F4/F5/F6/F7.
Preserve those regressions while advancing F; share evidence across IDs instead
of commissioning a second rewrite. Additional feature scope stays behind F.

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

## Authoritative status register

This table is the single current status for each stable item ID. Sections below
contain objectives, instructions and completion criteria, not competing status
summaries. **Software verified** means synthetic/CI evidence exists; **trial**
means shipped behavior still needs staff rules/acceptance; **partial** names
remaining development. External acceptance is tracked through A6/SA01–SA16.

| ID | Priority / status | Implemented evidence | Remaining objective / dependency |
|---|---|---|---|
| F1 | P1 long-term / partial | [#95](https://github.com/kpbunnow/permit-review-dashboard/pull/95) v5.84 aliases/conflicts; #99 v5.88 whole reported keys, per-source provenance, partial-key protection and alias-safe adapters (`identity.test.js`) | Verified-key collision partition/alias migration needs confirmed mapping semantics SA07; numbers-missing/cross-agency paths need a verified source contract; preserve personal keys |
| F2 | P1 long-term / contract verified | v5.80 typed subjects, full times; #92 nested evidence/key/date regressions | Apply contract when adapters evolve; verify real keys in A6; no inspection adapter now |
| F3 | P1 long-term / partial | [#96](https://github.com/kpbunnow/permit-review-dashboard/pull/96) v5.85 schema/null/dependency/bounds declarations, explicit source-as-of; #100 v5.89 history schema refusal/retry and page/server invariant; #101 accurate Site Plan population/window metadata | Enforce required dependency closure and failed-dependency coverage (declarations alone do not do this); optional enrichment stays optional; watermarks A6/SA11/SA15 |
| F4 | P1 long-term / software verified for current rule | v5.85 explicit sourceContext and as-of/coverage; #99 v5.88 disputes prevent issuance and LM readiness; compatible whole-key evidence retained | C1/SA09 rule acceptance; later policies only on request |
| F5 | P1 long-term / partial | v5.84 fixed source authority; #99 v5.88 owned identity tuples in production/shared fact merges, replay/alias/partial-refresh coverage; existing R7 migration and storage conflict protection | Version normalized observation contracts; preserve notes/history across upgrades/rollback; retain provenance for decision evidence beyond common record fields; F3 |
| F6 | P1 long-term / software verified for tested profiles | [#97](https://github.com/kpbunnow/permit-review-dashboard/pull/97) v5.86 normal-path profile; [#101](https://github.com/kpbunnow/permit-review-dashboard/pull/101) v5.90 per-view selector membership, cached full-universe selection and same-track isolation (unit/browser) | Required source dependency behavior is F3; keep profile test-only; no product record view until later scope/acceptance |
| F7 | P1 long-term / partial | [#98](https://github.com/kpbunnow/permit-review-dashboard/pull/98) v5.87 task/status caps and completeness; #100 v5.89 honest complete-period/open counts and matching SQL ranking population | Caps allow 1.5m rows, but committed stress fixture exercises 90k; establish total payload/memory budget and worst-case proof before promotion; confirm real volumes in DBA/A6; D2 |
| F8 | P1 long-term / evidence maintained | Updated capability matrix, extension recipe and dated review with linked PR/CI evidence | Keep F1–F7 scope and external evidence separate; F readiness gate remains open |
| A1 | P0 preservation / software verified | #73 v5.65 serializer-wrapper/empty fallback regressions | Ordinary source loads/rollback: A6 |
| A2 | P0 preservation / software verified | #74 blank-active Historic; #88 R4 inactive companion | Historic parity: SA05 |
| A3 | P1 / partial | #78 assignment/action separation; #87 R10 concurrent/timestamp support | Verify staff identifiers, task-name matching and concurrent ownership coverage: SA04/F2 |
| A4 | P1 / partial | #75 source labels; #89/#91 readiness freshness | Verified source-as-of/watermarks and source guarantees: F3/SA11/SA15 |
| A5 | P0 preservation / software verified | #76 database-first policy; #87/#92 R8 contracts | Real-PC rollback and permissions: SA02/SA03/SA15 |
| A6 | P0 rollout gate / external acceptance pending | Itemized STAFF_ACCEPTANCE_V5_75 and result template | Maintainer confirms pending; dated two-account, Accela, multi-day and DBA evidence required |
| B1 | P1 / software verified for current registry | #77 fixed endpoints/caches; #87 drift invariants; #92 identity/per-row validation | Richer versioned source contract is F3; access is A6 |
| B2 | P1 / software verified for current behavior | #79 lazy loading; #87 R7 keys; #88 independent rendering; #99 alias-safe repeated task collections | Workflow key semantics SA07; future required dependency loading F3 |
| C1 | P1 / implemented trial | #80 queue; #89/#91 current-evidence verdict; #99 disputed identity cannot be ready | SA09 required-review, NEW-fee, holds and next-owner policy; no operational promotion |
| C2 | P1 / implemented trial | #81 Other reviews; #88 R2/R3 | Exact trade task/status/assignment coverage: SA08; shared with C3 |
| C3 | P1 / implemented trial | #81 Other reviews; #88 R2/R3 | Agency department/task coverage and parallel owners: SA08; shared with C2 |
| D1 | P1 / implemented trial | #83 metrics; #86/#93 transitions; #98 caps; #100 schema recovery and bounded coverage corrections | Agree definitions/start origin/event key and ten real histories SA10; cap/performance proof F7 |
| D2 | P1 / partial | #82 timings; #90 R9 corrected benchmark | Busy-time city-PC timings, agreed machine and large-list cost plan: SA14/F7 |
| E1 | Later / deferred | Inspection-shaped synthetic subjects only | Explicit future request, source/access/rules discovery and F gate |
| E2 | Later / deferred | No enforcement feature enabled | Explicit future request, authorized audience/query boundary and F gate |
| R1 | P0 / software verified | #89/#91 evidence invalidation and source-only verdict; #99 identity-conflict readiness browser case | Preserve expiry/failure/file/schema/identity regressions; C1/A6 operational policy |
| R2 | P0 / software verified | #88 v5.78 task-only rendered/filter browser case | Preserve independent empty/error/last-good behavior |
| R3 | P0 / software verified | #88 v5.78 open-task selectors and workload/filter tests | Staff completion/status mapping: SA08 |
| R4 | P0 / software verified | #88 v5.78 inactive Historic context regressions | Real Historic comparison: SA05 |
| R5 | P0 / software verified | #86 v5.76 parse failure, stale copy, refresh/retry browser tests | Real history access/recovery: SA02/SA10 |
| R6 | P0 / partial | #86/#93 transitions; #98 bounds; #100 matching SQL population, no inverted/unknown complete period and scoped open counts | Staff definitions/event identity and actual examples D1/SA10; maximum payload proof F7 |
| R7 | P0 / software verified | #87 v5.77 one/two/one identity and unambiguous migration tests | Real key semantics: SA07; missing keys stay unverified |
| R8 | P0 / software verified | #87 v5.77; #92 v5.82 both root identity fields and child namespace checks | Preserve schema/NULL/empty/fallback invariants; versioned declarations: F3 |
| R9 | P1 / software verified | #90 v5.80 exactly 20 completed passes; repeat run in December 8 review | Busy-time database performance remains D2/A6 |
| R10 | P0 / software verified | #87 v5.77 full assignment times, ties and Also active | Verified staff/instance mapping: SA04 |

PR numbers above refer to this repository. Detailed linked evidence is in the
[follow-up review](CODE_REVIEW_2026-12-08_FOLLOWUP.md), prior reviews and CHANGELOG.

## Next actions

1. **P0 correctness:** retain the R regressions and new alias/key, per-view and
   capped-history cases. Fix any new reproduced defect before expanding scope.
2. **P1 F3 required dependencies (next independent foundation task):** resolve
   each requested source's transitive required dependencies with cycle/unknown-ID
   validation. Reuse in-flight requests, keep optional enrichment optional and
   expose failed/unsupported required-source coverage to dependent decisions.
   Prove missing, failed, shared and cyclic dependencies with test-only sources;
   existing section loading/query counts must remain unchanged.
3. **P1 F5 contract-aware observations:** define normalized observation versions
   and explicit upgrade/rollback behavior before changing persisted identities.
   Test old/current/unsupported formats, alias ambiguity, local notes/backups
   and observed changes without relabeling an unchanged task as new/gone.
   Expand decision-fact provenance with F3 source context.
4. **P1 F7 payload budget:** exercise the actual worst-case row/byte bound,
   not just 15k tasks with six events each. Specify safe total rows/bytes/memory,
   bounded completeness and visible exclusions before changing caps. Benchmark
   synthetic data only; ordinary list search/counts/print remain full scope.
5. **External, in parallel:** coordinator runs SA01–SA16 with two accounts,
   staff and DBA. Confirm real key semantics, fee/hold rules, history definitions,
   source freshness/encryption, cap volumes and city-PC timings. Record dated
   sanitized Pass/Fail/Blocked results; no source rollout expansion from CI.

F1 key-first/cross-agency extensions remain conditional on a verified future
source contract. F6 product views and all deferred lifecycle queries/screens
remain outside current scope. A developer owns code/tests; the maintainer owns
priorities; staff and DBA/IT own the respective acceptance evidence.

## Correctness objectives and regression criteria (R1–R10)

The original findings remain in [the v5.75 review](CODE_REVIEW_V5_75.md).
The register above supersedes earlier “all R items open” summaries.

### R1 — Recompute issuance readiness when evidence changes (high)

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

**Objective:** working task data stays usable when main/Historic/issuance fail.

**Instructions:** separate source record contribution from its `section`
metadata in `57-reports.js`. The task source now creates Other reviews records;
do not treat it as assignment-only. Keep error/recovery UI scoped to the
affected view.

**Done when:** a task-only valid Fire Review renders and filters with all other
sources failed; a valid empty queue is explained accurately; failed main data
still has recovery; cached/source outage scenarios preserve focus and coverage.

### R3 — Apply explicit task lifecycle rules in Other reviews

**Objective:** lists, filters, work queues and counts agree about what is open.

**Instructions:** fix `58-tasks.js` / shared task/work selectors so Approved
with Active=Y/Complete=N remains actionable if advancement is outstanding.
Treat missing completion as unknown evidence rather than manufacturing false.
Add an explicit verification/data-check path where evidence is insufficient.

**Done when:** approved unfinished, completed, inactive and unknown-flag cases
agree across status cards, same-task staff/type/department filters, My work,
team workload and details. Existing genuine completed context remains separate.

### R4 — Keep inactive Historic companions out of current work

**Objective:** approved-awaiting-issuance context does not revive inactive work.

**Instructions:** retain task flags through Historic normalization and shared
selectors; when neither Historic task is active, do not mark an inactive
unfinished companion as current Needs Review merely because it has data.

**Done when:** an inactive unfinished Landmark companion beside an inactive
approved Historic review stays context, with no current work/count attribution.
Keep the original blank-active/both-active and positional-SSRS tests passing.

### R5 — Make history errors recoverable and visible

**Objective:** parse or refresh failures cannot wedge Metrics or hide stale history.

**Instructions:** catch fetch and parser failures in `91-history.js`; always
clear loading; retain old rows with an explicit stale/error notice and working
retry. Use the established report error/last-good-copy semantics.

**Done when:** HTTP-200 malformed/wrong XML produces a recoverable error and no
uncaught rejection; a failed refresh with old rows shows its failure; subsequent
retry succeeds without reloading the application.

### R6 — Correct history transitions, window and scope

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

**Objective:** an unchanged task never becomes a false departure/new task.

**Instructions:** use verified instance keys independent of label cardinality,
with an explicit migration for legacy observed-history keys. Do not claim
guaranteed identity where source keys are missing; verify TID4/TID5 in A6.

**Done when:** one task → two same-name instances → one task keeps the original
instance's key/observation association; row reordering and duplicate join rows
also pass. Record-scoped personal notes remain intact.

### R8 — Validate source identity and each row before caching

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

**Objective:** p95 corresponds to the stated repeatable workload.

**Instructions:** clear the sample, wait for each debounced filter completion,
assert sample count, then record p95. Separate synchronous filter, debounce/
paint/search latency, full-source load and render measurements. Keep payload
and server-stage labels accurate.

**Done when:** the committed driver records exactly 20 intended completed passes
at 1k/5k/10k with full coverage and no page errors, and the standard baseline is
re-recorded with machine/browser details. City-PC SQL/source timings remain A6.

### R10 — Preserve full timestamps when selecting the current assignee

**Objective:** the documented most-recent assignment rule is deterministic.

**Instructions:** preserve the validated full AssignedDate timestamp in
`58-tasks.js` instead of sorting day-only display dates. Use a stable tie-breaker
for true timestamp ties and retain a clear policy for multiple active fixed-
review instances; do not silently drop concurrent ownership from the model.

**Done when:** two same-name active reviews assigned at 09:00 and 14:00 on the
same date select the intended latest instance regardless of SQL row order.
True ties, missing dates and concurrent-instance coverage have explicit tests;
staff identity/instance mapping remains part of A6/SA04.

## Phase A: make current work trustworthy

### A1 — Fix empty SQL fallback (highest priority)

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

**Objective:** adding a database-only source requires a fixed query, one server
descriptor, one browser descriptor/adapter, and its fixtures/tests.

**Instructions:** use the contract in the implementation guide. Generate
endpoint/cache/diagnostic wiring from descriptors while keeping shipped URLs
and source-setting behavior compatible. Keep distinct source failures isolated.
Prove the pattern with the first C1 trial; avoid a speculative framework.

**Done when:** one new source needs no copied request handler or cache plumbing;
existing source tests pass, and unknown source/query names are rejected.

### B2 — Add stable task identity and economical loading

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

### C1 — Stabilize issuance evidence

**Objective:** distinguish At Permit Issuance from verified Ready to issue.

**Instructions:** preserve aggregated fees/holds, reasons, current owner and
source time. Compare active and inactive required-review obligations with staff;
never invent exemptions from missing tasks.

**Done when:** SA09 confirms membership, totals, prerequisites and next owner;
unknown, unfinished, held or stale cases retain a verification reason.
**Dependencies:** R1/R8, F3/F4 and A6.

### C2 — Validate trade reviews

**Objective:** make Plumbing/Electrical/HVAC work discoverable in Other reviews.

**Instructions:** verify actual task names, explicit completion and assignment.
Reuse the existing same-open-task type/staff/department filters.

**Done when:** cards, lists and workload drill into the same open tasks and
SA08 records actual trade coverage. **Dependencies:** R2/R3/R10, A6; share C3.

### C3 — Validate agency reviews

**Objective:** identify Fire/Engineering/Traffic/Utilities work and parallel owners.

**Instructions:** validate assigned departments and task names with staff;
retain unknown ownership and partial-source notices.

**Done when:** SA08 verifies agency coverage, counts, filters and next actions.
**Dependencies:** C2 shared components, R2/R3/R10 and A6.

For each C item: use the [new-view checklist](DIRECT_SQL_VIEWS_ROADMAP.md#new-view-definition-of-done),
ship as a trial until source-specific acceptance is recorded, and retain
Accela as the place to change workflow. Do not build another personal-tracking
or messaging system as part of these queues.

## Phase D: explain turnaround and improve scale

### D1 — Agree history definitions, then implement metrics

**Objective:** explain turnaround using agreed, reproducible history metrics.

**Instructions:** define actual decision statuses, resubmission cycles, reopened reviews,
applicant waiting time and reviewer attribution before writing aggregates.
The first event after intake is not necessarily a decision; repeated
Additional Info Required rows do not necessarily mean separate resubmissions.

Return small aggregates/date boundaries and load only when Metrics opens.
Use the existing city-business-day calculation with explicit interval endpoints.
**Done when:** ten varied records, including reopened and applicant-wait cases,
match a hand-checked calculation; definitions and exclusions are visible.

### D2 — Measure performance and refine the display

**Objective:** identify measured bottlenecks while preserving comfortable use.

**Instructions:** capture SQL duration, row count, payload size, serialization, parsing, rendering
and filtering separately, without report contents or staff identifiers.
Benchmark 1,000/5,000/10,000-record synthetic sets and busy-time source loads.

Initial engineering targets to validate in the pilot: typical source SQL
p95 at or below 5 seconds, 1,000-record initial client render at or below
2 seconds, and 1,000-record filter p95 at or below 200 ms on the agreed test
machine. These are proposed software performance budgets, not permit deadlines.
Record the machine/browser/sample and adjust transparently from measurements.
The current server header combines query/report, process startup and
serialization; it does not isolate SQL execution time. Do not claim that
measurement certifies the proposed SQL-only budget.

Use incremental rendering/pagination only when measured results justify it.
Preserve full-dataset search/counts, printing and keyboard focus.
**Done when:** timing evidence identifies the bottleneck; normal and large cases
meet recorded budgets or have a documented scoped limitation. Keep the 24-inch
Full HD layout comfortable at 100/125/150% scaling and 200% equivalent zoom.

## Phase E: later audiences and lifecycle views (deferred)

### E1 — Inspection audience discovery when requested

**Objective:** support inspection staff only after a later scoped request.
**Instructions:** agree daily needs, source keys, obligations and rules first;
do not infer a missed obligation from elapsed time alone.
**Done when:** a later approved scope and source-specific acceptance exist.
**Dependencies:** F readiness gate, later request and staff/DBA discovery.

### E2 — Enforcement audience discovery when requested

**Objective:** expose authorized minimum necessary information for a later audience.
**Instructions:** agree roles and enforce access at the database/query boundary;
a section or hidden button is not authorization.
**Done when:** a later scope and query-access/staff acceptance are recorded.
**Dependencies:** F readiness gate, later request and authorization discovery.

These remain discovery/deferred items. No new inspection, inspection-history,
no-plan-review issuance or expiration view is requested now. F1–F8 prepares
shared contracts with synthetic examples; a later view request starts actual
source/policy discovery and implementation. Source-specific staff acceptance
is required before operational rollout. Deferred features are not dependencies
for correcting current A–D behavior.

## Common delivery and completion rules

1. Read `AGENTS.md` and `FOUNDATION_PLAN.md`; preserve the F priority and deferred
   feature scope. Take the next unblocked correction/foundation item and reproduce the behavior
   with synthetic input before fixing a defect. Confirm current main and the latest dated review before applying an older finding.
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
Use the corrected release and record its actual version; reproducing an old defect is not a passed acceptance check. Record Pass/Fail/Blocked with evidence and an owner.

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

[CHANGELOG](../CHANGELOG.md) is the release history. Earlier reviews preserve
historical reproductions; this roadmap's register is current. Display/density,
personal tracking, direct-SQL migration and v5.65–5.80 foundations remain shipped.

### Done (2026-11-21)

Historical release details: CHANGELOG v5.24–5.31.

### Done (2026-11-22): display improvements

Historical release details: CHANGELOG v5.38–5.48 and v5.61–5.63.

### Additional shipped baseline

Daily-work/personal tracking: [DAILY_WORK](DAILY_WORK.md). Later release details
and corrective follow-ups are recorded in CHANGELOG and the status register.
