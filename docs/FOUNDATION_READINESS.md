# Foundation readiness record (F8)

What "foundation ready" means for this dashboard, the evidence for it, how to
repeat the proof, and what is still unknown. Companion to
[FOUNDATION_PLAN.md](archive/FOUNDATION_PLAN.md) (the plan) and
[ROADMAP.md](ROADMAP.md) (R1–R10 corrections).

Updated 2026-12-08 through v5.94: staff acceptance of 5.93 passed and the
foundation readiness gate is **closed** (see [Readiness gate](#readiness-gate-closed-2026-12-08)).
Current item status is authoritative only in [ROADMAP](ROADMAP.md#authoritative-status-register).
**No-review issuance** remains N1's separate trial. Issued-summary own-account
source acceptance and authorized completed-inspection details/six age queues
are tracked by S1/I1 in ROADMAP. Additional scheduling/history requirements,
authoritative expiration rules and new audiences remain deferred until requested.
A passing fixture does not establish source access or business-rule acceptance.

## New highest-priority data-access initiative

The earlier readiness gate stays closed for its accepted scope. The
[Q1–Q6 review](reviews/CODE_REVIEW_2026-12-09_SQL_FOUNDATION.md) assesses the new
source/query contracts, typed binding, discovery, scoped caches and full-path
synthetic proof, corrected through v6.03. Use the reviewed software for S1,
the maintainer-selected issued-permit summary, following the
[first-dataset checklist](SQL_FIRST_DATASET_CHECKLIST.md),
[separate manual SQL session](archive/SQL_VERIFICATION_SESSION.md) and
[build prompt](prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md). Current item status
lives only in ROADMAP. Software proof does not verify new table permissions,
authoritative issued fields or production inspection relationships.

## Capability matrix

This matrix preserves the closed F8 gate’s earlier scope; it is historical
foundation evidence, not the status of later shipped views. S1/I1 and OP1 in
ROADMAP own current issued/inspection/intake implementation and acceptance.

Columns: **contract** = the stated helper/adapter capability has synthetic evidence
(unless marked partial); it does not imply full pipeline integration; **schema** = fields discovered in the real source; **access**
= read access and freshness verified on a city PC; **rules** = staff agreed the
business rule; **enabled** = shipped to staff as a feature.

| Capability | Contract | Schema | Access | Rules | Enabled |
|---|---|---|---|---|---|
| Active Plan/Zoning/Sign review lists | current software tested | mapped | accepted (A6, 5.93) | accepted | yes |
| Historic, Site Plan review lists | current software tested | mapped | accepted (A6, 5.93) | accepted (Site Plan 30-day window kept) | yes |
| Live task list (current assignment; Other reviews removed in 6.26) | yes (R2/R3/R7/R8/R10) | yes | accepted (A6, 5.93) | accepted | yes (5.94) |
| Issuance: ready = stage + $0 + all fees invoiced + no holds | yes (R1, F4 rule `issuance`) | yes | accepted (A6, 5.93) | accepted | yes (5.94) |
| Review history metrics (D1) | yes (R5/R6), bounded (F7) | yes | accepted (A6, 5.93) | definitions accepted | yes (5.94) |
| Record without a review (identity, membership, lifecycle facts) | production aliases, whole-key provenance/conflict guards and owned evidence (v5.88); future key-first/cross-agency path conditional | unknown | unknown | n/a | no |
| Inspection-shaped subjects (attempts, results, parents) | yes (F2, test-only) | unknown | unknown | unknown | **deferred** |
| Expiration / extension dates | fact contract only (F2/F4) | unknown | unknown | unknown | **deferred** |
| No-review issuance (5.99 expanded trial): active Permit Issuance + no Plan/Zoning tasks or all Not Required | yes; shared source/selector/rule, distinct basis, schema 3 type/stage checks and coverage warnings | `NoReview` / `NoReviewReason`; types/access still need SA17 | SA17 pending for expanded scope | Both classes and active stage confirmed; real semantics/examples pending SA17 | yes (trial) |
| Inspection-required / expiring eligibility | rule ids answer "unsupported" (F4) | unknown | unknown | unknown | **deferred** |
| Record-oriented list and extra Full details section | proven through the normal page path with a test-only profile (F6, 5.86) | n/a | n/a | n/a | no |
| Reusable SQL authoring/request path (Q1–Q6) | reviewed contracts, typed binding, bounded scoped answers/caches and loopback-to-browser issued-list/events proof | new source facts unknown | existing sources accepted; new linked queries/roles need verification | source-specific | infrastructure only; synthetic profile not shipped |
| S1 issued-permit summary | test-only zero-review issued list/shared-view slice proven | authoritative issued/status/address mappings pending | new query/access/freshness pending | population/date range pending | no production summary view |

## Implemented evidence and remaining integration

| Item | Implemented contract | Evidence (full criteria remain in FOUNDATION_PLAN) |
|---|---|---|
| F1 identity and lifetime | `32-records.js`: `recordIdentity`, `sameRecord`, `mergeRecordFacts`, `recordIndex`/`findRecord`, membership (`markSource`, set by `combineReports`), `recordHome`/`recordListed`, `recordFact`/`recordLifecycle` | `tests/js/foundation.test.js` F1 tests: zero-review issued record retained and found by key or number, joined with the active report into one record, absent sources and removed reviews invent nothing, same number with different verified keys kept apart |
| F2 typed subjects and timestamps | `attachSubject`, `subjectsOf`, `childSubjects`, `subjectId`; R7 (stable Site Plan keys), R10 (full timestamps) | F2 tests: two attempts + a result + a date fact; 09:00 before 14:00; duplicates collapse; reversed order, replay and one/two/one keep identity |
| F3 source contracts and coverage | `REPORT_SOURCES[..].contract` (grain, keys, home, scope, complete); `sourceCoverage`; `DATABASE_VIEWS` grain/scope; R8 root and per-row checks; R2 independent loading; #103 transitive required-dependency load/coverage with shared requests and graph validation | `dependencies.test.js` and browser failure/recovery; F3 tests (page) and `FoundationContractTests` (server): every source declares its contract; not requested / unavailable / stale / empty / partial / current kept apart; page and server scopes agree |
| F4 facts vs eligibility | `ELIGIBILITY_RULES`, `eligibility`; R1 `issuanceEvidence`/`issuanceVerdict`; R3/R4 lifecycle rules | F4 tests: unimplemented rules answer "unsupported"; stage without evidence is "unknown" with its reason; conflicting closure reports are a conflict; R1 tests and browser scenario |
| F5 predictable merging and persistence | membership per combine (snapshots never marked); number aliases, field provenance and identity conflicts in `combineReports` (5.84); `attachSubject` order-independent; R7 `migrateWorkKeys` (only unambiguous moves); R8 validation before caching; #104 versioned observations, actual field-source revisions, alias-safe notes and rollback preservation | `observation-contracts.test.js` and frozen legacy-writer fixture; F1/F2 tests above; `tests/js/identity.test.js` (alias join, note key kept, key conflict recorded with no deep link, provenance, arrival-order/replay/partial-refresh equivalence); R7/R8 tests; storage conflict tests |
| F6 selectors and shared details | `RECORD_SELECTORS` (`review` drives the lists), `selectRecords`, `DETAIL_SECTIONS` + `detailSectionsHtml` in `drawerHtml`; `STATE.records` keeps every merged record | F6 test: a test-only selector and detail section consume a zero-review record; review lists and drawer unchanged (golden tests and browser regressions) |
| F7 bounded costs | Lazy loading; history caps/complete-period semantics; #105 total 100k rows / 32 MiB XML / 8,192-unit values with SQL/serializer/server/browser rejection and last-good recovery | `history-payload.test.js`, `test_history_payload.py`, native Chromium `tools/history_payload_audit.cjs`, server `tools/history_payload_audit.py`, million-fragment `tools/history_stream_audit.cjs` and [measured budgets](PERFORMANCE.md#current-review-history-load-budgets-v593-f7); prior 90k fixture is a regression sample, not the maximum proof |
| F8 this record | this file, contributor recipe below | — |

Pull requests: [#86](https://github.com/kpbunnow/permit-review-dashboard/pull/86),
[#87](https://github.com/kpbunnow/permit-review-dashboard/pull/87),
[#88](https://github.com/kpbunnow/permit-review-dashboard/pull/88),
[#89](https://github.com/kpbunnow/permit-review-dashboard/pull/89),
[#90](https://github.com/kpbunnow/permit-review-dashboard/pull/90).
December 8 corrections: [#91](https://github.com/kpbunnow/permit-review-dashboard/pull/91)
(source-only issuance and evaluation time),
[#92](https://github.com/kpbunnow/permit-review-dashboard/pull/92)
(owned nested evidence, lifecycle booleans/conflicts, safe IDs/dates and XML identity),
[#93](https://github.com/kpbunnow/permit-review-dashboard/pull/93)
(resubmissions after terminal/final statuses). See the
[dated review](reviews/CODE_REVIEW_2026-12-08.md) for test results.

## Repeating the proof

```bash
python tools/build_dashboard.py
node --test tests/js/foundation.test.js
python -m unittest discover -s tests -p test_database_views.py -v
node --test
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
NODE_PATH=tools/browser/node_modules node tools/performance_audit.cjs
NODE_PATH=tools/browser/node_modules node tools/history_payload_audit.cjs
python tools/history_payload_audit.py  # Linux/macOS; Windows serializer self-test is in unittest
```

The foundation tests must pass with the product's `DETAIL_SECTIONS` empty and
no product source declaring `home: null`. The browser smoke and golden render
tests show existing views, counts, links, layout and local tracking unchanged.

## Contributor recipe: adding a record-oriented data family later

Only when a maintainer asks for the view (the feature gate in the plan), after
the relevant F integration criteria are demonstrated. This is the target recipe,
not a claim that registering a selector alone completes the current pipeline.

1. **Discover first.** Agree the source table/report, its keys, freshness and
   staff rule with the DBA and staff. Record them in the matrix above.
2. **Query.** A fixed `SELECT` in `report_scripts.py`, an `_SQL_REPORTS` entry
   and one `DATABASE_VIEWS` line with `required`, `grain` and `scope`
   (`tests/test_database_views.py`). Never a query from the page or a file.
3. **Adapter.** A parser and a merge function in a new `src/js/5x-*.js`:
   use the F1 alias merge path and offer internal keys atomically through
   `offerRecordIdentity` (never assemble individual ID parts with `takeFirst`).
   Use a verified contract before adding key-first/cross-agency joins. Add reported facts with
   `recordFact` (lifecycle) and `attachSubject` (one-to-many: give each
   subject a `subjectId` from its keys, a parent where it has one, the full
   timestamp in `at`, and actors kept apart). Do not create review tasks.
4. **Descriptor.** A `REPORT_SOURCES` entry with `contract` (grain, keys,
   `home` — `null` unless its records belong on an existing review list —
   scope, complete, schema, nullable fields, `depends` and optional `enriches`).
   Required dependencies resolve transitively and failed/unsupported coverage gates
   decisions; optional enrichment does not load merely because it is declared.
   Membership is marked for you by `combineReports`.
5. **Rule.** An `ELIGIBILITY_RULES` entry returning state, reasons and unknown
   evidence, with version and owner. Missing rows stay unknown.
6. **View.** Copy the shape of `tests/fixtures/lifecycle_profile.js` (the
   test-only F6 proof): a `REVIEW_TRACKS` entry with `kind: "record"` whose
   `taskList` turns the record's subjects into items, a `RECORD_SELECTORS`
   entry, a `REVIEW_TYPES` entry naming that `selector`, its `report` and its
   section, and a `DETAIL_SECTIONS` entry if Full details needs one. Loading
   (by section), search, status cards, counts ("N records"), the drawer,
   keyboard focus and saved filters then work through the shared path. Each
   view's selector constrains its membership independently, even with a shared
   track. Selectors run once over the full rendered snapshot; cached membership
   is reused by rows, section counts and metrics.
   To group several views under one tab, see "Queues: several views in one
   tab" below.
7. **Tests.** Synthetic fixture under `tests/fixtures/`, contract tests like
   `foundation.test.js`, a browser scenario, and a benchmark run if the
   source can list many records.
8. **Migration.** Keep view IDs and record-scoped personal keys. Observation
   identity/signature/schema changes require the versioned rules below and
   upgrade/unsupported/rollback fixtures. Migrate only unambiguous matches;
   partial or disputed keys cannot infer activity transitions.

### Queues: several views in one tab

A tab can hold several views that staff switch between with chips above the
list. Each is still an ordinary `REVIEW_TYPES` entry with its own id (saved
filters store it), selector, cards and source. These fields join them:

| Field | On | Effect | Worked example |
|---|---|---|---|
| `queueOf: "<parent id>"` | each queue | Hides the view's own button; lists it in the parent tab's Queue choice (`view:<id>`) and as a chip (`syncQueueChips`); the parent tab stays highlighted | Issued permits' six queues; Online Permits' Intake, Needs Information, Left at Intake, No review needed |
| `queueLabel` | each queue | The chip and Queue-list name (default `label`) | `"Needs Information"` |
| `why` | each queue | The chip's hover text | Intake: "Record status Online Submittal, at an open Intake task" |
| `queueCards: true` | parent | The chips replace the parent's own status cards (drawn like cards) | Issued permits (6.46) |
| `queueSelfLabel` | parent | The parent is itself a chip, under this name, after the main ones | Online Permits shows "Ready To Issue" (6.51) |
| `queueMain: true` | a queue | Drawn among the main chips; queues without it follow under "More" | Intake and Needs Information |
| `countsNeed: "<source>"` | a queue, or a `queueSelfLabel` parent | Its chip shows "…" until that source has loaded, never a misleading 0. On the parent it is a second source its own chip waits for; its queues should then `alsoLoads` it | Issued queues that read the inspection summary; Ready To Issue reads `main` (6.55) |
| `alsoLoads: [...]` | any view | Extra reports fetched with the view, for chip counts (`reportsInSection`) | Online Permits loads `intake`; the intake queues load `issuance` |
| `loadOnOpen: true` | any view | Its report is fetched only while one of its views is open | Issued permits; the intake queues |
| `metricsExtra: fn` | a record view | More HTML for its Metrics panel | The intake queues' daily counts (6.53) |
| `templateScope` | any view | Which `EMAIL_TEMPLATES` (by `scope`) it offers; add a `TEMPLATE_SCOPE_APPLIES` test for the records it fits | `"intake"` (6.53) |

Split one population into queues with selectors that partition it (each
record in exactly one: `intakeQueue` in `59e-intake.js`, with a test that the
counts add up), not with branches on the view id. Age limits belong to the
track (`ageThresholds`, keyed by category and optional sub-status), so a
queue with no deadline gives its records a sub-status with a
`warn: null, alert: null` rule (Left at Intake, `INTAKE_LEFT_SUB`).

### Dates owned by a record track

A joined record can have several dates with different meanings. When a
record-only track owns its starting date, declare `REVIEW_TRACKS.startDate(p, task)`
and return that source's parsed date (or null). Shared task ages, header dates
and Copy list use the resulting start attributes; null remains unknown rather
than borrowing a review source's intake date. The intake track is the worked
example in 6.60. Test a record joined to a review with a different intake date
and a missing own date. Issued tracks retain their calendar-age policy, and
this hook does not create new deadlines.

## Remaining integration proof

- **F1/F5:** production adapters and the shared fact merge now retain whole
  source-reported internal keys and per-component provenance. Compatible
  complete evidence supersedes partial evidence as a tuple; unrelated partial
  pieces never manufacture a verified link. Conflicts block issuance and LM
  readiness. Aliases preserve distinct main, Site Plan, issuance and task-only
  work; the first printed personal-note key remains. Snapshots own their
  retained evidence. Conflicting rows still share a qualified by-number
  display container; verified-key partitioning and ambiguous personal-key
  migration are not proved by this guard. Confirm mapping semantics in SA07.
  Future key-first/cross-agency joins remain conditional on
  a verified source contract; do not silently migrate ambiguous personal keys.
- **F2/F5:** #104 versions observed-history envelopes and normalized identity/
  signature contracts. Actual field-source revisions include fetch time,
  source-as-of, schema and coverage; assignment-only changes are observed.
  Known upgrades rebaseline without fake activity. Unsupported formats stay
  intact and personal notes remain readable/editable. New source/key contracts
  still need their own explicit upgrade/rollback tests.
- **F3/F4:** #103 enforces required dependencies transitively, validates unknown
  IDs/cycles, shares in-flight requests and qualifies dependent decisions after
  failures. Optional enrichment stays optional; current query counts do not
  increase. #104 uses qualified readiness in My work handoffs. Current source
  descriptors have no required dependencies; synthetic graphs prove the loader,
  not future source access. Watermarks remain unverified.
- **F6:** v5.86 proves a record profile through normal loading, filtering,
  counts, details, focus and saved state. v5.90 closes the shared-track gap:
  each view enforces its own selector, evaluated once over the complete record
  universe and cached per snapshot. Unit/browser tests register two distinct
  test-only views. No-review issuance provides a production selector and detail extension
  on the existing Issuance source/track. Q1–Q6 adds a scoped SQL proof; S1
  begins with real issued-summary intake, while inspection/expiration views
  remain deferred.
  Required-dependency behavior is now covered by #103 F3 tests; a future
  profile must still register and test its own declared dependencies.
- **F7:** #105 replaces the old 1.5m-row theoretical exposure with a total
  100,000-row / 32 MiB / 8,192-unit budget. Exact maximum-shape native-browser
  tests and Python memory audits run in CI; oversized answers are rejected
  before cache replacement or interpretation. Existing bounded-period and
  incomplete-instance exclusions remain. Actual scope/volumes, Windows process
  working sets and city-PC performance remain SA10/SA14/SA15. Ordinary lists/
  search/counts/print remain full scope.
- **F8/A6:** documentation/tests establish only stated software scope. City-PC
  and DBA acceptance of 5.93 passed (2026-12-08), except that SQL transport
  encryption was not confirmed (ROADMAP X1). Future source schema,
  access, watermarks and policy remain unknown; no agency-wide store is added.

Corrections/development: [#99](https://github.com/kpbunnow/permit-review-dashboard/pull/99),
[#100](https://github.com/kpbunnow/permit-review-dashboard/pull/100), [#101](https://github.com/kpbunnow/permit-review-dashboard/pull/101).
See the [follow-up review](reviews/CODE_REVIEW_2026-12-08_FOLLOWUP.md) for reproductions,
exact heads and validation. Next-actions work: [#103](https://github.com/kpbunnow/permit-review-dashboard/pull/103),
[#104](https://github.com/kpbunnow/permit-review-dashboard/pull/104),
[#105](https://github.com/kpbunnow/permit-review-dashboard/pull/105), with
[dated evidence](reviews/CODE_REVIEW_2026-12-08_ACTIONS.md). ROADMAP owns each item's current status.

## Observation storage and rollback

Personal notes, follow-ups, acknowledgments and backups remain version 1 with
their original physical record keys. Unambiguous display aliases can read/edit
the same note without moving it; ambiguous/disputed matches remain unresolved.
Do not rename notes by hand to make a match.

Observed-history storage is envelope version 2. Each source snapshot carries
observation contract version 1, identity/signature versions (current 2), its
source schema and actual field-source provenance/revision. Known legacy history
upgrades rebaseline equivalent work without new/gone events and retain matching
first-seen times and acknowledgments. Missing/partial/conflicting task keys do
not establish inferred lifecycle transitions. A damaged or future unsupported
history format is preserved and explained; editing personal notes still works.

Before a controlled upgrade/rollback, export the personal backup and record the
release version. That backup covers personal tracking, not a promise to restore
inferred history. v5.90's history writer refuses the newer separate envelope
instead of overwriting it (frozen compatibility fixture); v5.92+ can resume it.
Older releases must be assessed separately. Do not delete storage to force an
upgrade or claim rollback activity continuity without a compatible format.
The test fixture simulates rollback; city-PC installation/rollback remains SA03.

## Questions for the DBA and staff (not asked or queried yet)

- Inspections: which table holds inspection requests, attempts and results;
  their stable keys; how a reinspection links to its attempt; who is the
  inspector of record; whether required inspections are listed anywhere.
- Expiration: which date is authoritative (permit expiration, extension,
  renewal), who can change it, and whether it is reported or calculated.
- No-review issuance (answered by the maintainer, December 2026, now SA17):
  both workflows with no Plan/Zoning tasks and workflows with all such
  tasks Not Required qualify at active Permit Issuance. The fixed complete-
  workflow query, not absence from another report, supplies that evidence.
  Fee/hold/freshness checks are reused. Schema 2 and a distinct reason support
  new/legacy copies; SA17 still confirms real types, access and examples.
- Issued permits: which status or date marks issuance, and whether closed or
  withdrawn records stay readable.
- Freshness: for each, live database or a daily copy.

## Readiness gate (closed 2026-12-08)

The foundation readiness gate in [FOUNDATION_PLAN](archive/FOUNDATION_PLAN.md) is
closed:

- the software-foundation proof (F1–F7) passes in CI with synthetic data and
  the test-only record-view profile;
- the compatibility gate holds: existing view IDs, counts, links, layouts and
  local tracking survive, and staff acceptance of 5.93 (A6, SA01–SA16) passed;
- this record lists what is still unknown for each deferred view (the
  capability matrix rows marked **deferred** and the DBA/staff questions above).

Closing the gate does **not** start or enable any deferred view and does not
show that their sources exist or may be read. Each one still begins with
discovery when it is requested (ROADMAP, "Later, only on request"). Verified-key
partitioning and cross-agency joins (F1/F5) were not needed: the current keys
passed acceptance (SA07). A future source that brings a new key family must
declare its own identity contract and migration.

