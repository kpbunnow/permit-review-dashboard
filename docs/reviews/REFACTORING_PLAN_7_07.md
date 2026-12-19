# Refactoring plan (reviewed at 7.07)

Proposed maintenance work, tracked under roadmap **M1**. The phase labels
R1–R7 are local to this plan; they are not roadmap IDs.

## Recommendation

1. Fix SQL view registration and measure performance first.
2. Then give the record list, filters, detail panel, copied lists and work
   center one shared answer to two questions: which task matters, and which
   date, status and staff member belong to it.

The shared workflow rules, SQL workers, caches and request validation stay
as they are.

## Priorities

| Rank | Improvement | Main benefit | Effort | Phase |
|---|---|---|---|---|
| 1 | Centralize record and task calculations | Consistent answers across views | Medium | R2 |
| 2 | Simplify SQL source registration | Easier, safer addition of datasets | Medium | R1, R5 |
| 3 | Separate data processing from rendering | Less repeated work during refresh | High | R4 |
| 4 | Separate application state from display state | Preserve selections and record context | Medium | R3 |
| 5 | Standardize view definitions | Fewer special cases for new views | Medium | R5 |
| 6 | Centralize date and age selection | Consistent dates, sorting and warnings | Medium | R2 |
| 7 | Expand performance regression testing | Detect slowdowns earlier | Low | R1, R7 |
| 8 | Simplify the Python server | Easier troubleshooting and testing | Medium | R6 |

## R1: fix registration and set a baseline

**Status:** done. The registration fix shipped in 7.08. The performance
baseline was recorded on 2026-12-19 with `tools/perf_baseline.cjs`. The
results are in
[PERFORMANCE.md](../PERFORMANCE.md#refactoring-baseline-708-plan-r1), and
every run is in [perf/baseline_7_08.json](../perf/baseline_7_08.json).

**The bug.** Registering a synthetic view whose timeout setting did not
exist raised a `KeyError` while its cache was built. The view, its report
and its URL path stayed registered, with no cache. A corrected retry in the
same process was then refused as a duplicate. No shipped view had a bad
setting.

**The 7.08 fix (`register_database_view`):**
- It checks the query and timeout names before publishing anything.
- It builds the cache before publishing the path.
- On any failure it removes only what that attempt added.

**Tests** are in `tests/test_source_contracts.py`.

**Baseline:** the four R7 workloads were measured with 5 cold runs each.
The record holds the median, the p95, the heap and the page size for each
step.

## R2: share record, task and aging rules

R2 depends on R1. **Done in 7.09:** `src/js/36-record-facts.js` holds the
default task, the filter-selected task (one choice per record and snapshot,
`STATE.lineTasks`), one Site Plan readiness answer per snapshot
(`landReadinessFor`) and the live-source test (`landSourceCurrent`); tests in
`tests/js/record-facts.test.js` and the Historic smoke scenario "7.09".
Tasks, assignments and blockers were already cached per snapshot by
`tasksFor`.

- Calculate these once per data snapshot and reuse them everywhere:
  - record identity
  - task status
  - where the assignment comes from
  - completion
  - readiness
  - blockers
- Keep the default task separate from the task the current filters select.
  The owner, status, date and age shown come from the selected task.
- Reuse the Site Plan readiness calculation in the list, details, work
  center and quality checks.
- Keep source freshness separate, so an aging snapshot can lose its live
  designation without a reload.

Keep these date choices exactly as they are:

| Work | Date |
|---|---|
| Initial review | Intake date |
| Active review | Workflow status date, with the existing fallback |
| Site Plan | Matching task status date, or the record opening date |
| Issued permit | Issuance date |
| Completed inspection | Inspection completion date |
| Online application | Intake or workflow date, as its queue defines |

**Done when:**
- A filtered subtask shows the same owner, status, date and age in the row,
  the details and the copied list.
- Reopening one child task removes LM readiness everywhere.
- Missing or conflicting evidence never creates a ready alert.

## R3: separate application state from the page

R3 depends on R2. **Done in 7.10:**
- `recordClock` (`src/js/36-record-facts.js`) gives a row's age, date, stage
  and sort age from the record and its selected task. The age badge, date,
  warning colour, sort and Copy list read it by record identity. The 7.09
  clock read the row's data attributes, and the sort read `_sortDays` off
  the element.
- Each row's filter and age state is calculated once per snapshot
  (`recordFacts`). Sort ages are kept by record id (`STATE.rowAges`).
- The five groups are declared in `src/js/60-state.js`.
- `tests/js/app-state.test.js` holds the record clock to the 7.09 clock for
  every fixture record in every view. It also fails if a page element is
  given any property except a display memo.
- The Site Plan smoke scenario "7.10" checks the three conditions below.

- Move business values, such as the Site Plan `_landLine`, off HTML
  elements.
- Filtering and Copy list read the same selection, by stable record
  identity.

The state falls into five groups:

| Group | What it holds |
|---|---|
| Source | Snapshots, timestamps, errors, freshness |
| Record | Merged permits, task identities, derived facts, where each value came from |
| View | Section, queue, filters, search, sort order |
| Personal | Notes, follow-ups, acknowledgments, preferences |
| Display | Scroll position, open details, focus, visible batches |

**Done when:**
- A refresh or a view switch keeps every choice that is still valid.
- A saved Site Plan filter with no matches stays empty.
- A removed record never leaves another record's details on screen.

## R4: reduce repeated work during refresh

R4 depends on R2 and R3.

A refresh runs these steps in order:
1. Read and validate source data.
2. Merge records and resolve identities.
3. Calculate the shared facts.
4. Select the view and its matching tasks.
5. Draw the visible rows.

The work:
- Time merge, calculation, filtering and rendering separately. Start with
  the most expensive step.
- Reuse calculations whose inputs have not changed.
- Recalculate the related records when identity, staff names, companion
  reports, dates or freshness change.
- Keep a full rebuild for uncertain cases. Compare the incremental result
  with the full rebuild on the same fixtures.

**Done when** both paths agree on:
- counts and ordering
- task ownership and readiness
- copied rows and print output

Keep an optimization only if it shows a repeatable improvement over the R1
baseline.

**Status: done in 7.11.**
- Results and the one trade-off (the first search builds the search text) are in
  [PERFORMANCE.md](../PERFORMANCE.md#refresh-reuse-711-plan-r4).
- Equivalence is checked by `tests/js/refresh-reuse.test.js` and the browser
  scenario "7.11".
- Not done, because they don't pay for their risk:
  - Reusing row HTML between refreshes: comparing rows costs about as much as
    drawing them.
  - Merging only the changed source: identity and companions cross sources.

## R5: standardize SQL sources and views

R5 depends on R1–R4.

- Each source gets one definition that covers its:
  - fixed query
  - required and optional fields, and keys
  - timeout and refresh policy
  - dependencies
  - validation and diagnostic checks
- The build checks the browser's expectations of each source against the
  server's contract.
- Each view declares its:
  - record eligibility and required sources
  - displayed fields, filters and categories
  - sort order and warnings
  - email templates
- Prove the process with a synthetic view. Document the minimum steps to add
  a view.

**Done when** a developer can register, display, test and remove a
synthetic view without special cases in unrelated views or the HTTP handler.

**Status: done in 7.12.**
- One server definition per source: `source_definition` /
  `source_definition_problems` in `serve_dashboard.py`, written into
  `docs/SOURCE_MANIFEST.json` (answer budget and queries per source).
- The page's expectations (`pageSourceExpectations`) are checked against it
  by `sourceAgreement` in `tests/js/source-manifest.test.js`, in CI.
- View settings are declared by aspect (`VIEW_FIELDS`, `viewDeclaration`,
  `viewDeclarationProblems`). Five checks on view ids moved into settings,
  and email scopes into `TEMPLATE_SCOPES`. A scan fails on any new check of a
  view id outside `15-review-types.js`.
- Proof: `tests/js/synthetic-view.test.js` registers, displays, tests and
  removes the synthetic view. Every shipped view is unchanged with it loaded.
  The one leak it found (a list track drawing blocks on records it did not
  own) is fixed in `reviewTasks`.
- Minimum steps: [ADDING_A_VIEW.md](../ADDING_A_VIEW.md). Track-level wording
  that still names a track is listed there; a new track needs none of it.

## R6: simplify the Python server

R6 depends on R5.

The server keeps startup, shutdown and HTTP handling. Move these out in
small, separately tested changes:
- registration
- source fallback decisions
- diagnostic reporting

The changes must:
- keep every endpoint, setting, error message, worker deadline and cache
  behaviour;
- test timeouts, failed sources, fallback order, recovery, cancellation and
  shutdown on their own;
- check that every new runtime module ships in every package.

**Done when:**
- The packaged application passes the same behaviour tests.
- Each extracted part has its own tests.
- No new runtime dependency is needed.

**Status: done in 7.13–7.15**, one extraction per release:

| Release | Module | What moved | Its own tests |
|---|---|---|---|
| 7.13 | `source_registry.py` | Registering, installing and removing database views; each source's one definition (R5) | `tests/test_source_registry.py` |
| 7.14 | `source_fallback.py` | The database-then-report-server rule, the combined two-source error, Site Plan live then daily copy, the database answer checks and budgets | `tests/test_source_fallback.py` |
| 7.15 | `diagnostics.py` | What `--diagnose` and the page's connection checks say: database check wording, report recognition, check order, page roles, the Inspections summary | `tests/test_diagnostics_report.py` |

- `source_registry.py` and `diagnostics.py` take the server module and read
  its registries, settings and probes at call time. `source_fallback.py` is
  pure: it is given the fetch functions. So every existing test that replaces
  something on the server still works unchanged, and each module is tested
  against a stand-in server.
- The server keeps start-up, shutdown, HTTP handling and the parts that start
  programs or open connections (PowerShell fetches and probes, the loopback
  probe), so the no-console rule still has one place to check. It keeps every
  old name as a thin wrapper.
- Timeouts, cancellation and shutdown were already tested on their own
  (`tests/test_sql_workers.py`: a query that takes too long ends its process;
  closing cancels an active query; a shutdown never runs a fallback query).
  Fallback order, failed sources and recovery are now tested on their own in
  `tests/test_source_fallback.py`.
- Each new module is in `VERSION_FILES` and the release tests, so every
  package and update carries it. No new runtime dependency.
- `serve_dashboard.py` went from 3,312 lines to about 2,900.

## R7: verify performance and release readiness

R7 depends on R1–R6.

Repeat the R1 measurements on the same machine, browser and fixtures. These
synthetic stress sizes are not measured city volumes:

| Dataset | Volume |
|---|---|
| Active workflow | 2,000 records |
| Issued permits | 50,000 records |
| Inspection results | 100,000 rows |
| Site Plan | 2,000 records |
| Site Plan subtasks | 25,000 tasks |

- Test each dataset alone, and together where source limits allow. Test
  limit handling separately.
- Measure cold load, repeat refresh, single-source refresh, search,
  filtering, view switching and memory. Report the median and the 95th
  percentile.
- Compare what staff see before and after the refactoring. Include records
  that are empty, stale, failed, partly loaded, duplicated and reopened.
- Follow the release checks in `AGENTS.md`.
- Require passing Windows, Ubuntu and browser checks on the exact pull
  request revision.
- Record separately:
  - city SQL performance
  - second-account checks
  - staff acceptance

**Done when:**
- The release candidate passes the automated checks.
- Performance changes are documented.
- Any workstation checks still outstanding are named before deployment.

## Constraints

- Keep:
  - the dependency-free Python and PowerShell runtime
  - the single built HTML file
  - the loopback-only server
  - fixed, read-only SQL
- Keep the installation process, personal tracking, Accela profile
  preferences and default Permitting links.
- Keep the one-year Site Plan window and its warning rules. Site Plan gets no
  new deadline.
- Automated checks use synthetic fixtures and mocks only.
- No new production views or framework migrations in this maintenance
  release.

**Status: done in 7.16.** Results in
[PERFORMANCE.md](../PERFORMANCE.md#release-verification-715--716-plan-r7); the
release record and the outstanding workstation checks in
[RELEASE_ACCEPTANCE.md](../RELEASE_ACCEPTANCE.md#release-candidate-716-plan-r7).

- **Measurements:** the R1 workloads were run again on the same machine type,
  browser and data, alternating 7.08 and 7.15, 5 cold runs each, with median
  and p95. Refreshes are 7–13% faster and full redraws 8–22% faster. Opening
  Site Plan is 14–18% faster. The first search of 50,000 issued permits is
  0.3 s slower (+42–44%), and Issued permits hold 28 MB more memory: the R4
  search text, now built when first needed and kept in memory. Raw runs:
  `docs/perf/r7_7_15.json`.
- **Limits:** `tools/stress_limits.py` checks the same answers with the
  server's own answer check and budgets, then checks each budget at its edge
  (18 of 18 as expected). In the browser, an over-limit answer is refused
  whole, and a later over-limit refresh keeps the earlier copy. This check
  found that the page showed only "HTTP 413" with "Retry"; fixed in 7.16.
- **What staff see:** `tools/compare_releases.cjs` read every section and
  view of 7.07 and 7.15 in 8 situations (normal, empty, stale, failed, failed
  refresh, partly loaded, duplicated, reopened): 0 differences in 136
  readings. A copy with one label changed showed 184, so the tool does detect
  changes.
- **Outstanding:** city SQL performance, second-account checks and staff
  acceptance, plus confirming the update and connection checks on a city
  computer, are named in the release record. None is claimed here.
