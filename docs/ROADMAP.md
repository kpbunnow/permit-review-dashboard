# Development roadmap

Updated 2026-12-07 after the independent review of v5.64 (`a42c755`).

**Success:** staff can quickly identify their next action, see the actual owner
and status of parallel work, understand the age and limits of the evidence,
and open the correct record in Accela. New departments should reuse those
behaviors without duplicating data-loading or filtering logic.

This is the authoritative priority list. [The implementation guide](DIRECT_SQL_VIEWS_ROADMAP.md)
defines the database/view contracts and acceptance checklist.
[The independent review](INDEPENDENT_REVIEW_2026-12-07.md) records the reproduced
defects and supporting evidence. Earlier reviews remain historical evidence;
a shipped feature or green CI does not mark the open items below complete.

## Current baseline and scope

- Building, Zoning and Sign share the active-workflow source. Historic has
  its own source. In v5.64 both source settings default to database-first
  `auto`, with SSRS fallback.
- Site Plan still uses report-first `auto`, falling back to SQL only when
  its report is unpublished. Normalizing this policy is planned in A5.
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

## Delivery order and ownership

Every item below starts **Planned / not implemented by this roadmap update**.
A developer owns code, fixtures and tests; the maintainer owns prioritization
and release evidence; staff reviewers validate real workflows; the DBA/IT
owns database access, encryption and source guarantees.

| Order | Phase | Intended result | Dependency |
|---|---|---|---|
| 1 | A: trustworthy current work | No hidden tasks, false ownership or misleading freshness | Start now |
| 2 | B: reusable view foundation | New views follow one tested contract and load economically | Use A's corrected semantics |
| 3 | C: operational queues | Issuance, trade and agency work with clear next actions | B and source-specific acceptance |
| 4 | D: history and metrics | Explain turnaround with agreed, reproducible definitions | Stable task identity and history definitions |
| 5 | E: later audiences | Useful inspection/enforcement views with appropriate access | Staff discovery and data authorization |

Offline development can continue while external checks are pending. Do not
expand a source's general staff rollout until its acceptance evidence is recorded.
Ship focused PRs; do not combine a defect fix, broad refactor and new queue.

## Phase A: make current work trustworthy

### A1 — Fix empty SQL fallback (highest priority)

**Status:** code done in 5.65 ([#73](https://github.com/kpbunnow/permit-review-dashboard/pull/73)); real-PC check of the normal database load pending (A6).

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

**Status:** code done in 5.66; real-PC comparison of Historic task lists pending (A6).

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

**Status:** code done in 5.70: page reads `/db/tasks.xml` (`58-tasks.js`, `REPORT_SOURCES.tasks`, `taskAssignment`); Plan/Zoning/Historic show the live assignee, keep action-by as "Last action by", and say "Current assignment not reported" when the task list is unavailable or blank. Confirm the task names (`CONFIG.TASKS.TRACK_TASKS`) against real data on a city PC (A6).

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

**Status:** code done in 5.67: server sends `X-Dashboard-Fetched-At` / `X-Dashboard-Freshness` (`REPORT_PROVENANCE`); badges say "Updated … · live data / source age unknown"; diagnostic wording corrected. `sourceAsOf` stays null everywhere until the DBA supplies a load watermark (A6).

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

**Status:** code done in 5.68 (`land_use_source`, database-first `auto`, one combined two-source error, source-aware recovery help). Real-PC rehearsal of the per-source rollback pending (A6).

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

**Status:** external. The checklist for 5.65-5.74 is in [release acceptance](RELEASE_ACCEPTANCE.md#live-sources-and-new-views-565-574-roadmap-a6); results pending from staff, the maintainer and the DBA/IT.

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

**Phase A exit:** A1–A5 checks pass and A6 is recorded for the affected sources.
A3 may expose “assignment not reported” where data access is still pending;
that is an honest limited state, not completed assignment coverage.

## Phase B: make additional views inexpensive and consistent

### B1 — Introduce the database-view registry

**Status:** server registry in 5.69 (`DATABASE_VIEWS`, `/db/<id>.xml`, first view `tasks` = live `TASKS_SQL`, `db_tasks_live` probe). Page descriptor and first consumer follow with A3.

**Objective:** adding a database-only source requires a fixed query, one server
descriptor, one browser descriptor/adapter, and its fixtures/tests.

**Instructions:** use the contract in the implementation guide. Generate
endpoint/cache/diagnostic wiring from descriptors while keeping shipped URLs
and source-setting behavior compatible. Keep distinct source failures isolated.
Prove the pattern with the first C1 trial; avoid a speculative framework.

**Done when:** one new source needs no copied request handler or cache plumbing;
existing source tests pass, and unknown source/query names are rejected.

### B2 — Add stable task identity and economical loading

**Status:** code done in 5.71: per-section loading (`sourcesNeeded`, `ensureSources`; My work loads all; shared in-flight requests; "not loaded yet" state), Site Plan task keys (`landUseTaskKeys`, TID4/TID5 only separate tasks), `db_site_plan_repeats` probe. Still to confirm on a city PC: what TID4/TID5 hold (A6). Metrics stays section-scoped and needs no extra source until D1.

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

## Phase C: build useful operational queues

| Item | Objective and instructions | Completion evidence |
|---|---|---|
| C1: Issuance review (**trial in 5.72**: `Issuance (trial)` view, live `ISSUANCE_SQL`, ready = $0 + no NEW fee items + no holds + no other open tasks + current data; probes `db_issuance_live` / `db_issuance_fees_new`; staff acceptance pending) | Distinguish **At Permit Issuance** from **Ready to issue**. Show required reviews, incomplete/unknown evidence, balance, holds, current owner and source time. Aggregate fee/payment lines before joining tasks. | Unfinished/unknown requirements, holds or stale/unverified evidence cannot produce an unconditional ready claim. Issuance membership, totals and next-owner details match staff checks. |
| C2: Trade reviews (**trial in 5.73**, combined with C3 as `Other reviews (trial)`: every other active task from the live task list, task-type / department / staff filters on the same task; staff acceptance of task names pending) | One Plumbing/Electrical/HVAC view with a trade filter. Verify exact task names, completion flags and current assignment. Reuse shared task/status/filter components. | Counts drill into the exact open tasks; combined task-type/staff filters match the same task; completed context is separate. |
| C3: Agency reviews (**trial in 5.73**, see C2: grouped by assigned department; parallel owners appear as separate tasks) | Fire/Engineering/Traffic/Utilities queues grouped by actual assigned department and task. Extend existing daily-work/team surfaces. | Staff can identify their action and parallel owners without opening each record. Unknown owners and missing sources remain explicit. |

For each C item: use the [new-view checklist](DIRECT_SQL_VIEWS_ROADMAP.md#new-view-definition-of-done),
ship as a trial until source-specific acceptance is recorded, and retain
Accela as the place to change workflow. Do not build another personal-tracking
or messaging system as part of these queues.

## Phase D: explain turnaround and improve scale

### D1 — Agree history definitions, then implement metrics

**Status:** implemented as a trial in 5.75 on the definitions proposed in December 2026 (decision = change to Approved, Approved with Conditions, Additional Info Required or Denied; resubmission cycle = Additional Info Required then the next new submission; applicant wait = business days between them; attribution = who made the decision). `HISTORY_SQL` / `/db/history.xml`, `91-history.js`, ten hand-checked records in `tests/js/history.test.js`; definitions printed in the panel. Still to confirm: the definitions with staff, and on a city PC the history column names and resubmission status names (A6).

Define actual decision statuses, resubmission cycles, reopened reviews,
applicant waiting time and reviewer attribution before writing aggregates.
The first event after intake is not necessarily a decision; repeated
Additional Info Required rows do not necessarily mean separate resubmissions.

Return small aggregates/date boundaries and load only when Metrics opens.
Use the existing city-business-day calculation with explicit interval endpoints.
**Done when:** ten varied records, including reopened and applicant-wait cases,
match a hand-checked calculation; definitions and exclusions are visible.

### D2 — Measure performance and refine the display

**Status:** instrumentation and benchmark in 5.74 (`X-Dashboard-Fetch-Ms`, page `PERF`, support-details timing lines, `tools/performance_audit.cjs` at 1k/5k/10k); first results in [PERFORMANCE](PERFORMANCE.md): 1,000 records within both budgets, render is the bottleneck at scale (scoped limitation recorded). Source SQL timings need a city PC (A6).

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

## Phase E: later audiences

- **E1, inspections:** first agree daily needs with inspection staff. Pilot
  today/this-week scheduling, results and reinspections using the same contracts.
  Do not infer a missed obligation from elapsed time alone.
- **E2, enforcement:** first agree authorized roles and minimum necessary
  fields. Enforce access at the database/query boundary; a separate section or
  hidden button is not authorization. Pilot only after those checks.

These are discovery/deferred items, not dependencies for completing A–D.

## Common delivery and completion rules

1. Read `AGENTS.md`; take the next unblocked item and reproduce the behavior
   with synthetic input before fixing a defect. Confirm current code: this
   roadmap describes v5.64 and may outlive later fixes.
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
  settings correction and environment precedence. A1 remains open: the
  empty-result fix in that release did not cover the serializer's collection wrapper.
