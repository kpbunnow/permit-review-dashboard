# Foundation readiness record (F8)

What "foundation ready" means for this dashboard, the evidence for it, how to
repeat the proof, and what is still unknown. Companion to
[FOUNDATION_PLAN.md](FOUNDATION_PLAN.md) (the plan) and
[ROADMAP.md](ROADMAP.md) (R1–R10 corrections).

Updated 2026-12-08 against v5.80 and corrective releases v5.81–5.83.
Current item status is authoritative only in [ROADMAP](ROADMAP.md#authoritative-status-register).
**No deferred view is implemented or
enabled**: no-review issuance, issued permits needing inspection, inspection
history and expiration remain deferred. A passing test fixture is not
evidence that a source exists, that staff may read it, or that a rule is agreed.

## Capability matrix

Columns: **contract** = the stated helper/adapter capability has synthetic evidence
(unless marked partial); it does not imply full pipeline integration; **schema** = fields discovered in the real source; **access**
= read access and freshness verified on a city PC; **rules** = staff agreed the
business rule; **enabled** = shipped to staff as a feature.

| Capability | Contract | Schema | Access | Rules | Enabled |
|---|---|---|---|---|---|
| Active Plan/Zoning/Sign review lists | current software tested | mapped | A6 pending for SQL migration | existing rules; parity pending | yes |
| Historic, Site Plan review lists | current software tested | mapped | A6 pending | Site Plan status rules provisional | yes |
| Live task list (current assignment, Other reviews trial) | yes (R2/R3/R7/R8/R10) | yes | A6 pending | trial | yes (trial) |
| Issuance (trial): ready = stage + $0 + all fees invoiced + no holds | yes (R1, F4 rule `issuance`) | yes | A6 pending | trial, to confirm | yes (trial) |
| Review history metrics (D1) | yes (R5/R6) | yes | A6 pending | definitions proposed | yes (trial) |
| Record without a review (identity, membership, lifecycle facts) | helper proof; production joins use aliases, provenance and identity conflicts (5.84) | unknown | unknown | n/a | no |
| Inspection-shaped subjects (attempts, results, parents) | yes (F2, test-only) | unknown | unknown | unknown | **deferred** |
| Expiration / extension dates | fact contract only (F2/F4) | unknown | unknown | unknown | **deferred** |
| No-review issuance eligibility | rule id answers "unsupported" (F4) | unknown | unknown | unknown | **deferred** |
| Inspection-required / expiring eligibility | rule ids answer "unsupported" (F4) | unknown | unknown | unknown | **deferred** |
| Record-oriented list and extra Full details section | proven through the normal page path with a test-only profile (F6, 5.86) | n/a | n/a | n/a | no |

## Implemented evidence and remaining integration

| Item | Implemented contract | Evidence (full criteria remain in FOUNDATION_PLAN) |
|---|---|---|
| F1 identity and lifetime | `32-records.js`: `recordIdentity`, `sameRecord`, `mergeRecordFacts`, `recordIndex`/`findRecord`, membership (`markSource`, set by `combineReports`), `recordHome`/`recordListed`, `recordFact`/`recordLifecycle` | `tests/js/foundation.test.js` F1 tests: zero-review issued record retained and found by key or number, joined with the active report into one record, absent sources and removed reviews invent nothing, same number with different verified keys kept apart |
| F2 typed subjects and timestamps | `attachSubject`, `subjectsOf`, `childSubjects`, `subjectId`; R7 (stable Site Plan keys), R10 (full timestamps) | F2 tests: two attempts + a result + a date fact; 09:00 before 14:00; duplicates collapse; reversed order, replay and one/two/one keep identity |
| F3 source contracts and coverage | `REPORT_SOURCES[..].contract` (grain, keys, home, scope, complete); `sourceCoverage`; `DATABASE_VIEWS` grain/scope; R8 root and per-row checks; R2 independent loading | F3 tests (page) and `FoundationContractTests` (server): every source declares its contract; not requested / unavailable / stale / empty / partial / current kept apart; page and server scopes agree |
| F4 facts vs eligibility | `ELIGIBILITY_RULES`, `eligibility`; R1 `issuanceEvidence`/`issuanceVerdict`; R3/R4 lifecycle rules | F4 tests: unimplemented rules answer "unsupported"; stage without evidence is "unknown" with its reason; conflicting closure reports are a conflict; R1 tests and browser scenario |
| F5 predictable merging and persistence | membership per combine (snapshots never marked); number aliases, field provenance and identity conflicts in `combineReports` (5.84); `attachSubject` order-independent; R7 `migrateWorkKeys` (only unambiguous moves); R8 validation before caching | F1/F2 tests above; `tests/js/identity.test.js` (alias join, note key kept, key conflict recorded with no deep link, provenance, arrival-order/replay/partial-refresh equivalence); R7/R8 tests; storage conflict tests |
| F6 selectors and shared details | `RECORD_SELECTORS` (`review` drives the lists), `selectRecords`, `DETAIL_SECTIONS` + `detailSectionsHtml` in `drawerHtml`; `STATE.records` keeps every merged record | F6 test: a test-only selector and detail section consume a zero-review record; review lists and drawer unchanged (golden tests, 81 browser scenarios) |
| F7 bounded costs | sources load by view/section (B2); history on demand (D1/R5); R9 benchmark; history hard bounds and completeness (5.87: `HISTORY_SQL` caps, `Bounded`/`Truncated` flags, `historyScope`) | F7 test (a registered source is not fetched unless declared); `docs/PERFORMANCE.md` standard baseline with exactly 20 completed passes; `history.test.js` F7 tests (truncated instance left out and counted, bounded payload narrowed to its complete days, a bound before the window keeps the period) and the stress test at the cap (15,000 tasks, 90,000 rows); `HistoryQueryTests.test_the_payload_is_bounded_and_says_so`; browser scenario "F7: a bounded history payload ..." |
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
[dated review](CODE_REVIEW_2026-12-08.md) for test results.

## Repeating the proof

```bash
python tools/build_dashboard.py
node --test tests/js/foundation.test.js
python -m unittest discover -s tests -p test_database_views.py -v
node --test
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
NODE_PATH=tools/browser/node_modules node tools/performance_audit.cjs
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
   create or find records through the F1 identity/alias policy (currently still
   to be integrated; `makePermit` alone is not an identity guard), add what rows report with
   `recordFact` (lifecycle) and `attachSubject` (one-to-many: give each
   subject a `subjectId` from its keys, a parent where it has one, the full
   timestamp in `at`, and actors kept apart). Do not create review tasks.
4. **Descriptor.** A `REPORT_SOURCES` entry with `contract` (grain, keys,
   `home` — `null` unless its records belong on an existing review list —
   scope, complete). Membership is marked for you by `combineReports`.
5. **Rule.** An `ELIGIBILITY_RULES` entry returning state, reasons and unknown
   evidence, with version and owner. Missing rows stay unknown.
6. **View.** Copy the shape of `tests/fixtures/lifecycle_profile.js` (the
   test-only F6 proof): a `REVIEW_TRACKS` entry with `kind: "record"` whose
   `taskList` turns the record's subjects into items, a `RECORD_SELECTORS`
   entry, a `REVIEW_TYPES` entry naming that `selector`, its `report` and its
   section, and a `DETAIL_SECTIONS` entry if Full details needs one. Loading
   (by section), search, status cards, counts ("N records"), the drawer,
   keyboard focus and saved filters then work without other code changes.
7. **Tests.** Synthetic fixture under `tests/fixtures/`, contract tests like
   `foundation.test.js`, a browser scenario, and a benchmark run if the
   source can list many records.
8. **Migration.** If a local tracking key changes, migrate only unambiguous
   matches (as `migrateWorkKeys` does) and keep view ids.

## Remaining integration proof

- **F1/F5 (5.84):** `combineReports` now joins every adapter's rows through
  number aliases (`recordNumberKey`: case and spacing only), attributes each
  field to the source that supplied it (`p.provenance`; authority is the fixed
  `REPORT_SOURCES` order, not arrival order) and records a later source's
  different Accela key as an identity conflict (`identityConflict`): the record
  is then unverified, gets no deep link from the disputed key and Full details
  says so, while its rows stay listed. Notes keep their key (the first source's
  printed number). Still open: Accela-key-first joins between sources (today's
  sources share one agency and all print the number), and cross-agency data.
- **F2/F5:** #92 gives retained facts/subjects owned copies and recursive stable
  ties. Production source adapters still use their established task structures;
  use the subject contract as those adapters evolve, without inventing future
  inspection schemas. Tie selection is deterministic, not a claim of authority.
- **F3 (5.85):** every source's contract now has a schema version (sent by
  the server as `X-Dashboard-Schema`; a newer format than the page knows is
  refused with what to do, coverage "unsupported"), nullable fields,
  dependencies/enrichment, and bounds (window, limit, paging; the Site Plan
  30-day window is declared). Source-as-of is a separate field read from
  `X-Dashboard-Source-As-Of`; no release sends it because no watermark is
  confirmed, and a fetch time is never reported as one. Still open: paging or
  limits for any source (none is bounded today besides the Site Plan window).
- **F4 (5.85):** `eligibility(rule, p, ctx)` and the issuance verdict read only
  an explicit `sourceContext(now, reports)`; the result names its as-of time
  and each source's coverage. Screen code passes nothing and gets the page's
  current state. Inherited names are not rules. Unsupported future rules
  remain unsupported.
- **F6 (5.86):** views declare a `selector` and tracks may be `kind:
  "record"`; `renderAll` lists the union of the views' selections
  (`viewRecords`). The test-only lifecycle profile is injected into a copy of
  the page by `tools/browser_smoke.cjs` ("F6: a test-only record view ...") and
  proven through the ordinary path: its source loads only when its section
  opens, a zero-review record is listed and counted ("1 record"), search and
  the empty state work, Full details shows its registered section, Escape
  returns focus, Building Code Review keeps its five permits, and a saved
  view reopens after reload. `tests/js/view-profile.test.js` checks the same
  dispatch headlessly and that the product registers no such profile. Not
  done: a product view (deferred) and record-kind items in My work/metrics
  beyond what list tracks already get.
- **F7:** lazy loading and R9 measurement work. Since 5.87 the history
  query has a hard bound: at most 15,000 task instances (most recently active
  first, deterministic tie-break) and 100 statuses per instance, so at most
  1.5 million rows. A cut is never silent. `Bounded` makes the panel narrow
  its period to the days held completely and say so. `Truncated` instances
  are left out of the figures and counted. The synthetic stress fixture at
  the cap (90,000 rows, 15.5 MB of XML) parses in about 0.4 s and measures
  both tracks in about 1.8 s in the development container (see
  `docs/PERFORMANCE.md`). Not done: the
  caps are not confirmed against real volumes (DBA, A6); the SQL is checked
  as text only, never run against a database here; the server streams no
  pages and aggregates nothing; open-task counts in a narrowed period cover
  only tasks with a status since its start. At 10k synthetic records DOM/render
  costs remain material.
- **F8/A6:** documentation and tests prove only their stated software scope.
  Every city-PC/DBA acceptance check remains pending. `STATE.records` contains
  only loaded snapshots; there is no agency-wide store or future source access.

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
