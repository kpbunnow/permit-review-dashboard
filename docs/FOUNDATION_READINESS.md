# Foundation readiness record (F8)

What "foundation ready" means for this dashboard, the evidence for it, how to
repeat the proof, and what is still unknown. Companion to
[FOUNDATION_PLAN.md](FOUNDATION_PLAN.md) (the plan) and
[ROADMAP.md](ROADMAP.md) (R1–R10 corrections).

Recorded with 5.80 (December 2026). **No deferred view is implemented or
enabled**: no-review issuance, issued permits needing inspection, inspection
history and expiration remain deferred. A passing test fixture is not
evidence that a source exists, that staff may read it, or that a rule is agreed.

## Capability matrix

Columns: **contract** = the software contract exists and is proven with
synthetic data; **schema** = fields discovered in the real source; **access**
= read access and freshness verified on a city PC; **rules** = staff agreed the
business rule; **enabled** = shipped to staff as a feature.

| Capability | Contract | Schema | Access | Rules | Enabled |
|---|---|---|---|---|---|
| Active Plan/Zoning/Sign review lists | yes | yes | yes | yes | yes |
| Historic, Site Plan review lists | yes | yes | yes (A6 pending for SQL path) | Site Plan status rules provisional | yes |
| Live task list (current assignment, Other reviews trial) | yes (R2/R3/R7/R8/R10) | yes | A6 pending | trial | yes (trial) |
| Issuance (trial): ready = stage + $0 + all fees invoiced + no holds | yes (R1, F4 rule `issuance`) | yes | A6 pending | trial, to confirm | yes (trial) |
| Review history metrics (D1) | yes (R5/R6) | yes | A6 pending | definitions proposed | yes (trial) |
| Record without a review (identity, membership, lifecycle facts) | yes (F1, test-only source) | unknown | unknown | n/a | no |
| Inspection-shaped subjects (attempts, results, parents) | yes (F2, test-only) | unknown | unknown | unknown | **deferred** |
| Expiration / extension dates | fact contract only (F2/F4) | unknown | unknown | unknown | **deferred** |
| No-review issuance eligibility | rule id answers "unsupported" (F4) | unknown | unknown | unknown | **deferred** |
| Inspection-required / expiring eligibility | rule ids answer "unsupported" (F4) | unknown | unknown | unknown | **deferred** |
| Record-oriented list and extra Full details section | yes (F6, test-only registration) | n/a | n/a | n/a | no |

## What each F item delivered

| Item | Where | Evidence |
|---|---|---|
| F1 identity and lifetime | `32-records.js`: `recordIdentity`, `sameRecord`, `mergeRecordFacts`, `recordIndex`/`findRecord`, membership (`markSource`, set by `combineReports`), `recordHome`/`recordListed`, `recordFact`/`recordLifecycle` | `tests/js/foundation.test.js` F1 tests: zero-review issued record retained and found by key or number, joined with the active report into one record, absent sources and removed reviews invent nothing, same number with different verified keys kept apart |
| F2 typed subjects and timestamps | `attachSubject`, `subjectsOf`, `childSubjects`, `subjectId`; R7 (stable Site Plan keys), R10 (full timestamps) | F2 tests: two attempts + a result + a date fact; 09:00 before 14:00; duplicates collapse; reversed order, replay and one/two/one keep identity |
| F3 source contracts and coverage | `REPORT_SOURCES[..].contract` (grain, keys, home, scope, complete); `sourceCoverage`; `DATABASE_VIEWS` grain/scope; R8 root and per-row checks; R2 independent loading | F3 tests (page) and `FoundationContractTests` (server): every source declares its contract; not requested / unavailable / stale / empty / partial / current kept apart; page and server scopes agree |
| F4 facts vs eligibility | `ELIGIBILITY_RULES`, `eligibility`; R1 `issuanceEvidence`/`issuanceVerdict`; R3/R4 lifecycle rules | F4 tests: unimplemented rules answer "unsupported"; stage without evidence is "unknown" with its reason; conflicting closure reports are a conflict; R1 tests and browser scenario |
| F5 predictable merging and persistence | membership per combine (snapshots never marked); `attachSubject` order-independent; R7 `migrateWorkKeys` (only unambiguous moves); R8 validation before caching | F1/F2 tests above; R7/R8 tests; existing storage conflict tests |
| F6 selectors and shared details | `RECORD_SELECTORS` (`review` drives the lists), `selectRecords`, `DETAIL_SECTIONS` + `detailSectionsHtml` in `drawerHtml`; `STATE.records` keeps every merged record | F6 test: a test-only selector and detail section consume a zero-review record; review lists and drawer unchanged (golden tests, 81 browser scenarios) |
| F7 bounded costs | sources load by view/section (B2); history on demand (D1/R5); R9 benchmark | F7 test (a registered source is not fetched unless declared); `docs/PERFORMANCE.md` standard baseline with exactly 20 completed passes |
| F8 this record | this file, contributor recipe below | — |

Pull requests: R5/R6 kpbunnow/permit-review-dashboard#86, R7/R8/R10
kpbunnow/permit-review-dashboard#87, R2/R3/R4
kpbunnow/permit-review-dashboard#88, R1 kpbunnow/permit-review-dashboard#89,
F1–F8 and R9 in the 5.80 pull request.

## Repeating the proof

```bash
python tools/build_dashboard.py
node --test tests/js/foundation.test.js
python -m unittest tests.test_database_views -v
node --test
NODE_PATH=$(npm root -g) node tools/browser_smoke.cjs
NODE_PATH=$(npm root -g) node tools/performance_audit.cjs
```

The foundation tests must pass with the product's `DETAIL_SECTIONS` empty and
no product source declaring `home: null`. The browser smoke and golden render
tests show existing views, counts, links, layout and local tracking unchanged.

## Contributor recipe: adding a record-oriented data family later

Only when a maintainer asks for the view (the feature gate in the plan).

1. **Discover first.** Agree the source table/report, its keys, freshness and
   staff rule with the DBA and staff. Record them in the matrix above.
2. **Query.** A fixed `SELECT` in `report_scripts.py`, an `_SQL_REPORTS` entry
   and one `DATABASE_VIEWS` line with `required`, `grain` and `scope`
   (`tests/test_database_views.py`). Never a query from the page or a file.
3. **Adapter.** A parser and a merge function in a new `src/js/5x-*.js`:
   create or find records with `makePermit`, add what the rows report with
   `recordFact` (lifecycle) and `attachSubject` (one-to-many: give each
   subject a `subjectId` from its keys, a parent where it has one, the full
   timestamp in `at`, and actors kept apart). Do not create review tasks.
4. **Descriptor.** A `REPORT_SOURCES` entry with `contract` (grain, keys,
   `home` — `null` unless its records belong on an existing review list —
   scope, complete). Membership is marked for you by `combineReports`.
5. **Rule.** An `ELIGIBILITY_RULES` entry returning state, reasons and unknown
   evidence, with version and owner. Missing rows stay unknown.
6. **View.** A `RECORD_SELECTORS` entry and, if Full details needs it, a
   `DETAIL_SECTIONS` entry; then the view in `REVIEW_TYPES`/`SECTIONS`.
7. **Tests.** Synthetic fixture under `tests/fixtures/`, contract tests like
   `foundation.test.js`, a browser scenario, and a benchmark run if the
   source can list many records.
8. **Migration.** If a local tracking key changes, migrate only unambiguous
   matches (as `migrateWorkKeys` does) and keep view ids.

## Known limitations (honest scope)

- Today's sources still join records by public number within one agency;
  `mergeRecordFacts` is the contract for future sources that carry Accela keys.
- `STATE.records` holds every merged record of the loaded sources only; there
  is no agency-wide store, and none should be added.
- Field authority between sources remains "first source keeps a field"
  (`takeFirst`); future adapters get conflicts reported by `mergeRecordFacts`.
- Production timings and source freshness on a city PC remain A6/SA work.

## Questions for the DBA and staff (not asked or queried yet)

- Inspections: which table holds inspection requests, attempts and results;
  their stable keys; how a reinspection links to its attempt; who is the
  inspector of record; whether required inspections are listed anywhere.
- Expiration: which date is authoritative (permit expiration, extension,
  renewal), who can change it, and whether it is reported or calculated.
- No-review issuance: how a permit that never needed plan review is
  identified (a record type, a workflow without review tasks, a flag), and
  which fees/holds rules apply.
- Issued permits: which status or date marks issuance, and whether closed or
  withdrawn records stay readable.
- Freshness: for each, live database or a daily copy.
