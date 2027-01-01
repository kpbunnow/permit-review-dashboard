# AGENTS.md

Instructions for AI coding agents (OpenAI Codex, Claude Code, Copilot, etc.)
working in this repository. Humans: see `README.md`.

## What this is

A permit-review dashboard for City of Madison Building Inspection staff.
Two runtime pieces, both deliberately dependency-free:

- `serve_dashboard.py` — a stdlib-only Python HTTP server bound to
  `127.0.0.1:8765`. Serves the dashboard HTML and proxies `/ssrs.xml` to the
  SSRS report, fetching it via PowerShell `Invoke-WebRequest
  -UseDefaultCredentials` (Windows-integrated auth, which `urllib` can't do).
  The fixed text it runs (the SQL and the error-page reason parser) is in
  `report_scripts.py`, the PowerShell scripts in `report_powershell.py`, and
  the database views' source contracts, typed request parameters and page
  cursors in `source_requests.py` (both split out in 6.54; the server and
  `report_scripts.py` re-export their names). `source_registry.py` (7.13) registers database views and builds each source's one definition; `site_plan_approvals.py` (7.59) holds the query for the places of Site Plan records and building plan permits (`site_places`, read by the server only) and turns them, with `location_match.py`, into the derived answer `/site_approvals.xml` (`DERIVED_ANSWERS`: an answer worked out from a view the server reads itself); `source_fallback.py` (7.14) holds the database-then-report-server rule and the database answer checks; `diagnostics.py` (7.15) is what the `--diagnose` report says (its PowerShell and loopback probes stay in the server). `sql_workers.py` owns the
  reusable child processes and `report_cache.py` the single-flight caches.
  All of these modules ship beside the server in every release.
  `arrival_engine.py` (the Inspections arrival-time engine) and
  `arrival_model.py` (its strict model-pack reader, share pointer and
  per-user last-good copy) and `arrival_service.py` (the derived
  `arrivalPredictions` answer, `/arrival_status.json` and
  `/arrival_predictions.json`, and the America/Chicago operational date) are
  the Inspections section of `docs/PLAN_INSPECTION_ARRIVALS.md` (6.65: they
  ship; since 6.70 the release's settings say `arrival_routes = live`, so the
  desktop app reads `LiveRouteSource` over the server-read `route_day`
  database view, `ROUTE_DAY_SQL`; blank (the server alone, tests) or `off`
  keeps the placeholder `UnverifiedRouteSource` and no section;
  `arrival_times`, shipped `on`, lets a published model project times;
  `off` or blank keeps the answer route order only). `arrival_actuals.py` (reading, reviewing and approving completed-inspection days; only approved days train the model) and `arrival_admin.py` (the maintainer's console commands for them) ship from 6.73; `arrival_streets.py` (drive times over the OpenStreetMap street map, `street_map.json` in the model folder, built by the dev-only `tools/make_street_map.py` and never committed) from 6.74; `arrival_street_model.py` (6.76: strict embedded-map packs and the staff engine adapter, activated with `arrival_admin.py activate`) and `arrival_train.py` (training on approved days: learned site time plus calculated drive, scored on held-out days beside the published pack; `arrival_admin.py train`; 6.77: model schema 2 fits two day rules, extra minutes per visit and the end-of-day point, and `--refit` exports a model refitted on every day; schema-1 packs still run unchanged) from 6.75; `arrival_progress.py` (6.78: today's later stops projected from each inspector's latest entered result, read through the `inspection_actuals` view; pure) and `arrival_accuracy.py` (6.78: each computer's shown times, kept per day in its `arrival_history` folder and scored against entered times; `/arrival_accuracy.json`) and `arrival_review.py` (6.79: an earlier day's route sheet projected again with the current model and matched to its entered results; `/arrival_review.json`; pure) and `arrival_calibration.py` (7.24, INSP3: the maintainer's accuracy report, `arrival_admin.py calibrate`: the published model beside a candidate trained on earlier days, scored on held-out days before any refit, by trade, time of day and route position, with a keep/change/insufficient-evidence decision; pure, publishes nothing). The engine is pure, tested against the model lab's reference
  vectors in `tests/fixtures/arrival/`. Never edit those vectors to match the
  engine; regenerate them in the model lab. `PERMIT_DASH_ARRIVAL_FIXTURE`
  (developers only) serves a synthetic route file.
- `Permit_Review_Dashboard.html` — a single self-contained file (~28,500
  lines): CSS in one `<style>`, all logic in one `<script>` IIFE. Parses the
  SSRS XML in the browser and renders everything client-side. **It is built
  from `src/`** (see below); edit the sources, never this file.

Staff run their own copy on their own Windows PC, opened from a desktop
shortcut (the desktop app: `Permit_Dashboard.pyw` / `launch_app.py`, which
updates itself from a shared folder; see `docs/DESKTOP_APP.md`).
`Start_Dashboard.bat` is the older console launcher and still works.
The dashboard has two sections, switched in the header: **Building Code
Review** (views Building Code, Zoning, Sign/Letter (id `sign`), Historic) and **Site Plan
Review** (reads the Land Use report). It reads three SSRS reports: the main active-workflow report, the
Historic report and the Land Use report (proxied at `/ssrs.xml`,
`/historic.xml` and `/landuse.xml`).
There is no shared server, and staff need no build step: they receive the
built HTML. (Developers rebuild it from `src/`; see Hard rule 4.)

`docs/archive/INSTRUCTIONS_v2_static_generator.md` describes an older,
different design (`generate_report.py`, `refresh.bat`, `permit_dashboard/`
package, CSV). **None of that code exists here. Do not follow it.**

## Commands

Run all of these before finishing any task. All must pass. (Agents of the
[swarm](docs/swarm/README.md) run the affected ones while working, and GitHub
Actions runs all of them on the final commit; see its
[levels](docs/swarm/COORDINATOR.md#how-much-checking).)

```bash
python tools/build_dashboard.py                  # rebuild the HTML after ANY change under src/
python -m unittest discover -s tests -v          # Python: server + repo invariants
node tools/check_inline_js.js                    # JS syntax check of the inline script
node --test                                      # JS tests: finds every tests/js/*.test.js (Node built-in runner)
python -m pyflakes serve_dashboard.py source_requests.py sql_workers.py report_cache.py arrival_calibration.py diagnostics.py source_fallback.py source_registry.py site_plan_approvals.py location_match.py email_drafts.py project_email_links.py report_scripts.py report_powershell.py arrival_engine.py arrival_model.py arrival_service.py arrival_actuals.py arrival_admin.py arrival_streets.py arrival_train.py arrival_street_model.py arrival_progress.py arrival_accuracy.py arrival_review.py launch_app.py install_dashboard.py Permit_Dashboard.pyw tests tools   # lint (install tools/requirements-dev.txt with --require-hashes)
```

`python tools/doctor.py` (seconds; `--full`, `--json`) says whether a copy is ready to work in and what to run when it is not; the [developer guide](docs/DEVELOPER_GUIDE.md) says where a change belongs. `tools/safeguards.py` (a second copy of a function, a setting nobody reads, a saved name that was removed, ...) and `tools/view_coverage.cjs` (what is proven for each view) run with the tests: correct a new finding, or write its reason in `docs/SAFEGUARDS.json` / `docs/VIEW_COVERAGE.json`. What staff see follows [the presentation standard](docs/PRESENTATION_STANDARD.md).

`python tools/build_dashboard.py --check` reports whether the built HTML is
current without writing it (CI runs it; a Python test does the same).

Every registered SQL query is checked offline by `tests/test_sql_audit.py`
(the same checks as `python tools/sql_dev.py audit`, 6.89: structure, contract
columns, the `_SQL_REPORTS` row `key`, aliases clashing without case, unknown
qualifiers). A new query needs a `key`, and a kind for each column in `tools/data_contracts.py`; `docs/SOURCE_MANIFEST.json` records
its result columns. Live compile/profile/baseline runs are city-PC only
(`docs/SQL_DEVELOPMENT_LOOP.md`).
Every synthetic database fixture is held to its contract, query columns and
row key by `tests/test_source_fixtures.py`; add a new source's fixture there.
Every column of every registered query is followed from its table cell to where staff read it and the clock it starts (QC1): add a new column or query to `tests/fixtures/field_trace.json` (by hand) and to `worlds()` in `tools/make_field_trace.py`, then run that script; `tests/test_field_trace.py` and `tests/js/field-trace.test.js` name the field that is lost, exchanged or read as another date.
Growth with row count is checked by `tests/js/performance.test.js` and
`tests/test_work_states.py` (four times the rows must stay under eight times
the time); a new whole-dataset pass belongs in one of them.
Each Issued permit's facts (contacts, staff, inspection summary) must be its own after any refresh, not just add up (7.37): `tools/issued_ownership.cjs` builds unique-marker answers and `ownershipDiff`; `tests/js/issued-ownership.test.js`, the benchmark (`BASELINE_MUTATE=swap`) and the "IWF-A" scenario use it.
Before a release that changes loading or drawing (7.16, plan R7; never in CI):
`node tools/perf_baseline.cjs` measures the plan's sizes (`BASELINE_HTML` for an
older build), `python tools/stress_limits.py` checks every load limit at its
edge, and `node tools/compare_releases.cjs OLD.html NEW.html` compares what
staff read in every view in eight situations; results in `docs/PERFORMANCE.md`.

Icon (only if the artwork changes): the source is `assets/app-icon.png`
(512 px, transparent background). `python tools/make_icon.py --import NEW.png`
takes new artwork (it removes a white background), then rewrites
`PermitDashboard.ico`; `python tools/make_icon.py` alone just rebuilds the
`.ico`; `python tools/make_icon.py --favicon` prints the `<link>` line that
belongs in `src/template.html` (then rebuild the HTML). Tests fail if the
artwork, the `.ico` and the page favicon disagree.

Staff user manual (only when its text or a pictured screen changes): edit
`docs/manual/manual.md`; retake pictures with `node tools/manual/capture.cjs
[names]` (synthetic data in `tools/manual/manual_data.cjs`, never real
exports); `python tools/build_manual.py` writes
`dist/Permit_Dashboard_User_Manual.html` (`tests/test_manual.py` checks the
source and pictures). After a visible UI change, check whether a picture or
its description is now wrong.

Build the staff deployment zip (not needed for normal tasks):

```bash
python tools/make_release.py                     # -> dist/PermitDashboard_v<VERSION>.zip
```

There is no runtime `package.json` or `requirements.txt` on purpose.
Browser regressions use development-only Playwright in `tools/browser/` (locked manifest);
see README. Run `node tools/browser_smoke.cjs` after DOM or event changes,
with the documented NODE_PATH and browser installation. Its scenarios are in
`tools/smoke/<area>.cjs` (shared helpers such as `captureMail` in `common.cjs`); `node tools/browser_smoke.cjs historic issuance`
runs only those areas, `SMOKE_ONLY=<regex>` only matching scenario names, `SMOKE_CHANNEL=msedge` in installed Edge (CI runs every area there on Windows, 6.57). A new
scenario goes in its area's file; a new area file is added to `AREAS`. No bundler or npm
build step may be added to the staff runtime.

## What you can and cannot verify in a sandbox

Your environment is almost certainly Linux with no Windows, no PowerShell,
no city network and no SSRS access. Therefore:

- Do **not** try to run `Start_Dashboard.bat`, `Run_Service.bat` (or their
  `.ps1` launchers except with `-SelfTest`), or hit the real SSRS URL. Tests mock `subprocess.run` / `fetch_ssrs_xml`.
- You *can* start the server locally (`python serve_dashboard.py --no-browser`)
  and request `/`, `/health`, `/version`. `/ssrs.xml` will fail without
  PowerShell — that's expected.
- `--diagnose` must never contact real SSRS in agent/CI checks. Test its
  upstream and PowerShell probes with mocks; use `--diagnose --skip-ssrs`
  for an actual local run. Reports must not expose response bodies, raw errors,
  environment values, URLs, filenames/paths, usernames or machine names.
- Changes to the SSRS fetch, the `.bat` files, Outlook mail links, Accela
  deep links, or clipboard behaviour **cannot be fully verified by you**.
  Say so explicitly in the PR description under "How it was tested on
  Windows" so a human checks it on a city machine.

## Hard rules

1. **Standard library only.** No pip packages at runtime. No CDN `<script>`
   or stylesheet links in the HTML — it must work offline. (Enforced by
   `tests/test_repo_invariants.py`.) Dev-only tools (pyflakes, Node's built-in
   test runner) are fine.
2. **`BIND_HOST` stays `127.0.0.1`, and only loopback `Host` names are
   answered** (`LOCAL_HOSTNAMES`; this blocks DNS-rebinding reads of the
   report from a web page). Do not widen either. `/ssrs.xml` has no authentication and
   returns data fetched with the logged-in user's credentials. Exposing it to
   the network hands that user's report access to anyone who can reach the
   port. Shared hosting is a design project (see the end of
   `INSTALL_SERVICE.md`), never a config change. (Enforced by a test.)
3. **`SSRS_URL` in `serve_dashboard.py` must equal `REPORT_XML_URL` in the
   HTML, `HISTORIC_URL` must equal `HISTORIC_XML_URL`, and `LAND_USE_URL`
   must equal `LAND_USE_XML_URL`.** Change both or neither. (Enforced by a test.)
4. **The shipped dashboard is a single HTML file.** The server serves
   exactly that one file and re-reads it per request so staff can deploy by
   copying one file. It is assembled from `src/` by
   `tools/build_dashboard.py` (stdlib only) and the built file is
   **committed**. Never edit `Permit_Review_Dashboard.html` directly; edit
   `src/` and rebuild. Do not add a bundler, npm tooling, or runtime file
   loading; the build is plain concatenation. Do not commit `src/` changes
   without the rebuilt HTML (a test fails if they disagree).
   The one other page it serves is the staff user manual (6.87,
   `/manual.html`): a separate, self-contained document built into each
   release and opened in its own window. The dashboard never loads it.
5. **The built HTML must keep exactly one inline `<script>` ending in `})();`.**
   `tests/js/harness.js` depends on that to load functions headlessly. If you
   rename or delete a function listed in `EXPORTS` in the harness, update it.
6. **No user-facing admin requirements.** Nothing may need administrator
   rights, a firewall rule, a port below 1024, or a registry change.
7. **Never commit report data.** No real SSRS XML/CSV exports, contractor
   names, phone numbers or emails. Use synthetic fixtures in
   `tests/fixtures/` with obviously fake values (`example.com`, `555-01xx`).
8. **Windows line endings for `.bat`/`.ps1`.** `.gitattributes` handles it;
   if you create a batch file, make sure it ends up CRLF (a test checks).
   The `.ps1` launchers must also stay ASCII-only (no BOM) and use only
   Windows PowerShell 5.1 syntax, because that is what city machines have
   (`tests/test_launchers.py` checks both). The `.bat` files are thin
   wrappers; put launcher logic in the `.ps1`.
9. **Python 3.14 is the minimum.** Staff run 3.14 or newer; do not add
   code that needs a newer version than that. CI runs 3.14 on Windows and
   Ubuntu. The minimum is `MIN_PYTHON` in `serve_dashboard.py`, copied in
   `launch_app.py` (checked before the server is imported); the desktop app
   and the installer refuse an older Python with a dialog. Run the tests with
   3.14 locally too: on an older Python the launcher tests see that refusal.
10. **The desktop app never needs a console, and updates never edit in place.**
   Staff open the dashboard from a desktop shortcut that runs
   `Permit_Dashboard.pyw` under `pythonw` (no console at all; see
   `docs/DESKTOP_APP.md`). So on every path that app runs
   (`Permit_Dashboard.pyw`, `launch_app.py`, `serve_dashboard.py`, `source_requests.py`, `sql_workers.py`, `report_cache.py`, `diagnostics.py`, `source_fallback.py`, `source_registry.py`, `site_plan_approvals.py`, `location_match.py`, `arrival_*.py`,
   `report_scripts.py`, `report_powershell.py`):
   `sys.stdout`/`sys.stderr` may be `None`, so do not `print()` or write to
   them unguarded; any failure the user must know about goes through
   `launch_app.show_message` (a dialog); and a child console program (such as
   the PowerShell report fetch) must be started with `creationflags=_NO_WINDOW`
   or Windows flashes a black window each time (a test enforces it). Each
   release is copied whole into `versions/<number>/` and `current.txt` is
   switched to it; never write code that overwrites installed files in place.
   `Permit_Dashboard.pyw` is the one file updates never replace, so keep it tiny
   and stable. The files that make up a release are listed in
   `tools/make_release.py` (`VERSION_FILES` are what installs and updates copy;
   `STAGING_FILES` are the installer and launcher): a new runtime file that is
   not added there will neither ship nor update, and `tests/test_release.py`
   must be updated with it. Each release also carries `RELEASE_CHECKS.txt`
   (sizes and SHA-256, made by `make_release.lists`); `launch_app.release_problem`
   refuses a copy that does not match before `current.txt` is switched.

## Code style

**Python** (`serve_dashboard.py`): match existing style — module-level
config constants at the top with explanatory comments, `%`-formatting,
`log = logging.getLogger("permit_dashboard")`. Error messages shown to staff
must say what to *do*, not just what failed (see `_hint_for_code`).

**JavaScript** (inside the HTML): match existing style — `var`, `function`
declarations, no ES modules, no classes, no arrow functions, no
`let`/`const`/template literals (the existing ~25,900 lines use none of
these; stay consistent; `tests/test_repo_invariants.py` enforces it). Section banners look like
`// ====` lines; keep new code in the right section. All user-configurable
values live in the `CONFIG` object near the top of the script. Escape
everything rendered into HTML with `esc()`; build `mailto:` links only via
`mailtoHref()` / `splitEmails()` (they block header injection).

**Comments**: this codebase explains *why* in comments, often citing the
real incident that motivated a rule (e.g. Accela module permissions, Outlook
mailto quirks, Madison's Saturday-holiday rule). Preserve those comments when
editing nearby code; they are the institutional memory.

## Where things are in the HTML

7.83 control map — `src/template.html` and `src/styles.css` define the three filter rows. `80-filtering.js` positions the Queue list and chips. `A0-event-wiring.js` handles Reset and keyboard actions. Keep one Refresh Data button between the bar and Inspections header. More groups the manual, problem report, density and theme. Check `72-contacts.js` for the open template list and recipient controls.

All JS lives in `src/js/*.js`, concatenated in filename order into ONE
IIFE (they are partials sharing one scope, not modules). CSS is
`src/styles.css`; the page shell is `src/template.html`. Use
`grep -n "^function NAME" src/js/*.js` — function names are unique. Rough map:

| Area | Find it by |
|---|---|
| All configuration | `10-config.js` — `var CONFIG = {` |
| The sections and views (Building Code Review: Building Code, Zoning, Sign, Historic; Site Plan Review) | `15-review-types.js` — `SECTIONS`, `REVIEW_TYPES`, `REVIEW_TRACKS`, `inReviewType`, `syncSectionUi` |
| Status → category mapping | `10-config.js` — `STATUS_TO_CATEGORY` / `STATUS_INACTIVE` |
| Business-day / holiday logic | `20-helpers.js` — `cityHolidays`, `daysBetween`; the server's copy is `arrival_actuals.city_holidays` (6.80; `tests/fixtures/city_holidays.json` holds both to one answer) |
| Permit model, tracks, categories | `30-permit-model.js` — `mergeRow`, `permitCategories` |
| What counts as completed, active, outstanding or set-aside work (tasks, inspections; one definition each) | `31-work-states.js` — `taskCompleted`, `taskFinished` (the only work Full details may fold as completed), `taskActive`, `taskOutstanding`, `taskSetAside`, `inspectionOutcome`, `inspectionSummaryState`; the server's inspection states are `arrival_actuals.inspection_completed` / `_outstanding` / `_resulted` / `_cancelled`; `tests/test_work_states.py`, `tests/js/work-states.test.js` (both fail if a file keeps its own copy) |
| Staff names: one display name per person across every source | `33-staff-names.js` — `combineStaffNames` (run by `renderAll`), `staffName`; `CONFIG.STAFF_DISPLAY_NAMES`; `docs/STAFF_NAMES.md` |
| Default and filter-selected task, one Site Plan readiness answer per snapshot, live-source test (plan R2, 7.09): row, Copy list and Full details read the same task | `36-record-facts.js` — `defaultTask`, `selectedTask`, `noteSelectedTask` (`STATE.lineTasks`, set by `filterRecords`), `clockTask`, `landReadinessFor`, `landReadyCounts`, `landSourceCurrent`; 7.10 (plan R3): `recordClock` (a row's age, date, stage and sort age from the record; `rowClock` finds it by identity), `recordFacts`, `rowAge` (`STATE.rowAges`); 7.11 (plan R4): `recordSearchText` (search text per snapshot, never in the DOM), `viewMembershipIndex` in `32-records.js` (`STATE.viewMembership`), the `daysBetween` memo in `20-helpers.js` (`daysBetweenUncached`), `perfPhases` (`57-reports.js`); `tests/js/refresh-reuse.test.js`; the five state groups are declared in `60-state.js`, and element properties hold display memos only; `tests/js/record-facts.test.js`, `tests/js/app-state.test.js` |
| Record identity, membership, lifecycle facts, subjects, eligibility rules, record selectors, extra detail sections (foundation F1–F6) | `32-records.js` — `recordIdentity`, `recordListed`, `recordFact`, `attachSubject`, `ELIGIBILITY_RULES`, `RECORD_SELECTORS`, `DETAIL_SECTIONS`; source contracts in `REPORT_SOURCES[..].contract`; see `docs/FOUNDATION_READINESS.md` |
| Accela links | `40-accela.js` — `accelaLinkFor`, `CONFIG.ACCELA` |
| XML → permit model; the shared database-answer reader | `50-xml-ingest.js` — `parseReportXml`, `ingestDetailsElements`, `parseSourceRows` (every database source's parser; 7.33: `scanSourceRows` reads a plain answer directly and falls back to DOMParser, `tests/js/xml-scan.test.js`), `reportRootMatches` |
| Historic view and its report | `55-historic.js` — `parseHistoricXml`, `mergeHistoricRow`, `histTrack`, `histGroupsFor` |
| Scoped database requests (one permit's details, one date range), lazy Full details sections fed by them | `92-scoped-sources.js` — `SCOPED_SOURCES`, `scopedQuery`, `scopedFetch`, `scopedImport`, `hydrateScopedSections`; recipe `docs/SQL_SOURCE_RECIPE.md` |
| Review history in Metrics | `91-history.js` — `parseHistoryXml`, `historyMetrics` (pure), `historyHtml` (pure), `historyEnsure`; `HISTORY_SQL`, `CONFIG.HISTORY` |
| At Permit Issuance and its live queue (`NoReview` column; its own queue was removed in 7.67, D-100, `RETIRED_VIEWS`) | `59-issuance.js` — `parseIssuanceXml`, `mergeIssuanceRows`, `issuanceReasons`, `issuanceBuildings` / `issuanceBuildingReasons` (7.66, D-97: a trade permit linked to a building permit not issued waits; `ISSUANCE_BUILDING_STATE_SQL`), `issuanceCategory`; `ISSUANCE_SQL`; 7.73 (D-106): sign permits, whose task is named Issuance, are listed in Sign/Letter from this answer (`listSignAtIssuance`; the view's `adds` and `issuanceSubs`, 7.74 also Building Code, D-107: the sub-filters `ISSUANCE_SUBS` in `70-rendering.js`; 7.75, D-108: they are in the Show row, since 7.76 under the cards, `updateSubChips`, since 7.77 only those of the selected card, and a finished record status is not listed, `ISSUANCE_OVER_SQL`, `issuanceRecordReasons`) |
| Issued-permit summary (S1): permits issued in the last 7,306 days (twenty years since 7.85) and not closed, a `kind: "record"` track `isd`, `issued` selector, and six queue views in the Queue row (`needinsp`, `nextinsp`, `failinsp`, `expiring`, `renewal`, `expired`; `CONFIG.ISSUED.QUEUES`) | `59a-issued.js` — `parseIssuedXml`, `mergeIssuedRows`, `issuedCategory`, `issuedDetailHtml`; 7.35 (IWF-B): `issuedInspectionFacts` (one model for the row and Full details), `issuedRowLineHtml` (the track's `lineHtml`), the queue's `rowReason` (shown by `syncRowReasons`, `80-filtering.js`), `dateHeading`/`daysHeading` (`syncListHeadings`); `ISSUED_SQL`; Full details layout via the view's `detailLead`/`detailSkip`; intake `docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md` |
| Issued permits' inspection summary: a companion source (`issuedInspections`) the four inspection queues read | `59d-issued-inspections.js` — `parseIssuedInspectionsXml`, `mergeIssuedInspectionRows`; `ISSUED_INSPECTIONS_SQL` |
| Issued permits' contacts: a companion source (`companionOf: "issued"`) loaded with the view | `59b-issued-contacts.js` — `parseIssuedContactsXml`, `mergeIssuedContactRows`; `ISSUED_CONTACTS_SQL` (named columns only; personal fields refused by `tests/test_issued_contacts.py`) |
| Completed inspections in an issued permit's Full details: the product's scoped source | `59c-inspections.js` — `INSPECTIONS_SOURCE`, `inspectionsHtml`; `INSPECTIONS_SQL`; `DETAIL_SECTIONS` "inspections" |
| Online Permits intake queues (trial): BLD records at an open Intake task, split by `intakeItemQueue` into `intake` / `needinfo` / `intakeother`, each a queue (`queueOf: "issue"`, `loadOnOpen`, record track `itk`) of the Online Permits tab (id `issue`, its own chip "Ready To Issue" via `queueSelfLabel`, which reads `main` via `countsNeed`). 6.95: every Online Permits queue lists BLD records only (`recordPrefixes: CONFIG.ONLINE_PERMIT_PREFIXES`) and never a Building Code permit (`excludes: ["hasplan"]`), nor (6.96) a Zoning or Sign/Letter one (`"haszon"`; Historic permits stay); lists and chips both check `reviewTypeFlagsMatch`. 6.98: the Staff column is the Intake task's assignee (`AssignedTo`, `AssignedDate` in `INTAKE_SQL`). 7.68 (D-101): a trade permit whose status is In Process with only Intake open and a linked building permit stays in `intake` (`intakeBuilding`, `intakeStays`; the links come from `_linked_buildings_sql`, shared with `ISSUANCE_SQL`), on the cards Waiting On Building Permit and Building Permit Issued. Age limits `CONFIG.INTAKE.AGE_LIMITS`, template scope `intake`, daily counts `metricsExtra`; `--diagnose --database` counts each queue (`db_intake_queue_*`) | `59e-intake.js` — `parseIntakeXml`, `mergeIntakeRows`, `intakeItemQueue`, `intakeCategory`, `intakeTrendHtml`, `intakeDetailHtml`; `INTAKE_SQL`; `CONFIG.INTAKE`; `tests/test_intake_source.py`, `tests/js/intake.test.js` |
| Certificate of Occupancy tab (7.26, trial; roadmap CO1): issued BLDNRC/BLDNCC permits until the Certificate of Occupancy task is completed, view `co` (record track `cof`, selector `co`, `loadOnOpen`), groups Ready to issue / Waiting / Clean-up, flags to check by hand; the rules are applied on the page by `certificateVerdict` from one row per permit (fee, Fire, Final, and the related records in one `Links` column); `CONFIG.CO`; probe `db_certificates_live` | `59i-certificates.js` — `parseCertificatesXml`, `parseCertificateLinks`, `certificateVerdict`, `mergeCertificateRows`, `certificateDetailHtml`; `CO_SQL` / `CO_LIST_FROM_SQL`; `docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md`; `tests/test_certificates_source.py`, `tests/js/certificates.test.js`; 7.29 (CO2) decision cases: `tools/make_co_cases.py` writes `tests/fixtures/co_cases.json` and `co_cases_answer.xml` (`--check`; never edit them by hand), `tools/co_sqlite.py` runs the registered SQL in SQLite, checked by `tests/test_co_cases.py` and `tests/js/co-cases.test.js`; 7.41: Days from the task start (`CoTaskStart`, unverified column, issue date when absent), each Final's inspector (`FinalInspector`, sixth Links field), contacts companion `certificate_contacts` (`CO_CONTACTS_SQL` = `record_contacts_sql(CO_LIST_FROM_SQL)`, page `59j-certificate-contacts.js`, `mergeCertificateContactRows`); 7.43: Full details sign-off table `certificateSignoffHtml` (Building, Electric, Plumbing, HVAC, Fire), task start fallback to the previous completed step (`CoTaskStartFrom`, probe `db_co_task_start_previous`); 7.78 (D-111): the task's own status, date, person and comment (7.79, D-112: a ready permit's row status is the task's own; `setCertificateVerdict`, `certificateStatusTitle`, `certificateNoteHtml`; never decides the card) and the Show row by status (`certificateSubs`, the view's `statusSubs`) |
| Inspections section (live since 6.70: releases ship `arrival_routes = live`): reads the server's derived arrival answer strictly, decides what it may claim, arranges the stop board. A *layout section* (`layout: "routes"`, `registerLayoutSection` in `15-review-types.js`): its own panel `#arrivalsPanel`, no REVIEW_TYPES view; it is added only when the server's route source is not the placeholder (`arrivalsAvailable`): the live `route_day` view, or a developer's `PERMIT_DASH_ARRIVAL_FIXTURE` file (`tools/make_arrival_envelope_fixture.py --routes FILE`). `CONFIG.ARRIVALS.ENABLED` only forces it on | `59f-arrivals.js` — `parseArrivalEnvelope`, `arrivalTrust`, `arrivalBoard`, `arrivalBadge`, `arrivalBoardHtml`, `chicagoDateIso`, `arrivalCopyRows`, `arrivalStopHtml` (6.84: a stop's columns, with what was entered: `entered` from `arrival_service.entered_results`; the 6.78 accuracy panel was removed, `/arrival_accuracy.json` still answers; 6.85: a resulted stop whose route order Accela cleared, `arrival_service.order_cleared`, comes first with no position or time; 7.54: a cancelled or rescheduled stop, `arrivalStopCalledOff`, from the server's flag by `arrival_actuals.inspection_called_off`, says so and has no time), `arrivalFolded` (6.92: whether a group is folded; `"*"` = Collapse all). `59h-arrival-controls.js` owns board state, loading, focus and events including `arrivalsProbe`, `arrivalsLoad`, `renderArrivals` (its Copy list, through `listCopyTable`/`copyTable` in `81-list-copy.js`), and for both views (6.92) `arrivalsFoldAll` (folds or opens every group), `renderInspectionGroups` (a refresh keeps the top stop in place) and `normalizeArrivalPrefs` (optional per-computer defaults `permit-dash-inspections-defaults`: Save my choices, Open the dashboard here); `59g-arrival-review.js` — `parseArrivalReview` (6.79: the Earlier day's results view), `arrivalReviewHtml`, `arrivalReviewCopyRows`, `arrivalsSetMode`, `arrivalReviewAmPm` (rows whose `reason` is `am_pm` form the highlighted "AM/PM" group first); diagnostics `_arrival_diagnostics` in `serve_dashboard.py` (information only); browser area `tools/smoke/inspections.cjs`; fixtures built by `tools/make_arrival_envelope_fixture.py` from `arrival_service.py`; `tests/js/arrivals.test.js` |
| Live workflow-task list (current assignment; 6.87: builds the records no report lists for `CONFIG.TASKS.ADD_RECORD_PREFIXES`, Zoning Letters `ZONZL`, shown in Sign/Letter, view id `sign`) | `58-tasks.js` — `parseTasksXml`, `mergeTaskRows`, `taskAddsRecord`, `recordFromTask`, `taskAssignment`; `TASKS_SQL` |
| Building plans approved at a Site Plan record's location (7.59): the row notice, the Queue choice "Building plan approved here" and the Full details section; a companion of `landuse` that adds no record and changes no task or count. Never say it is the record's own permit (3 of 17 judged pairs were not) | `56a-site-approvals.js` — `parseSiteApprovalsXml`, `mergeSiteApprovalRows`, `siteApprovalTagHtml`, `siteApprovalsHtml`; server `site_plan_approvals.answer`, `location_match.match`; rules in `docs/SQL_INTAKE_SL1_BUILDING_APPROVAL_AT_SITE.md`; `tests/test_site_plan_approvals.py`, `tests/js/site-approvals.test.js` |
| Site Plan Review and its (Land Use) report | `56-land-use.js` — `parseLandUseXml`, `mergeLandUseRows`, `landUseCategory`; `CONFIG.LAND_USE` |
| Contact email | `12-email-wording.js`, `73-email-model.js`, `A1-email-dialog.js` and `email_drafts.py` — see [authoring and delivery](docs/ARCHITECTURE.md#contact-email). Create Email opens the Outlook draft directly, without a window (7.75). Rebuild after link edits. After a change of a view, card or message, build, then run `node tools/make_email_places.cjs` (7.71): it writes them into the Studio. Commit the generated project_email_links.py together with the HTML. Plain fallback and Report a problem share `planEmail` and `openMailDraft` in `A0-event-wiring.js`. |
| Rendering | `70-rendering.js` — `renderAll`, `renderOneRecord` (composes `recordFilterState`, `recordAgeState`, `renderPermitIdLink`, `renderContactBubble`, `recordDataAttrs`), `renderTrackBlock` |
| Contact bubble / panel | `72-contacts.js` — `renderContactBubble`, `hydrateContactPanel`, `renderContactPanel`, `splitEmails`, `mailtoHref` |
| Permit detail drawer | `75-drawer.js` — `drawerHtml` (pure; the window "Full details" opens directly, 6.20): `drawerDecisionHtml` (the first line: status, `decisionNext`, person, age), `drawerWorkHtml` (latest comment, other open work through `reviewsTableHtml`), warnings and contacts beside it, then `drawerFoldHtml` folds (completed reviews, a section marked to fold, `workflowValues`); `openDrawer`, `closeDrawer`; its actions reuse `recordClick` (`A0-event-wiring.js`). What it must say for each kind of record is in `tests/fixtures/details_inventory.json`, checked by `tools/details_inventory.cjs` (in the browser area screen); `tests/fixtures/details_before.json` is what it said before the 7.54 layout, compared fact by fact by `tools/details_compare.cjs` |
| Filters | `80-filtering.js` — `apply` (composes `readFilters`, `filterRecords`, `applyViewChange`); 7.33 (IPERF): a placeholder list of `CONFIG.LIST_PARK_ROWS` or more keeps only its drawn rows in the page (`syncParkedRows`), so read rows through `listRows` / `listRowFor`, never the page; `reusedFilterResult` (a metadata-only pass); 7.38 (IWF-D): `termFreeRows` (each row's membership and queue/staff answers, reused while only the search words change); `tests/js/issued-performance.test.js`, `tools/smoke/issuance.cjs` |
| Incomplete information (6.92): the flag beside the count naming any source the open view reads (own report, companions, required reports, the lists that add to Sign/Letter) that is loading, failed, old, bounded or unreadable | `57-reports.js` — `viewSourceIds`, `viewCompleteness` (pure), `renderViewIncomplete` (`#viewIncomplete`); `tests/js/staff-experience.test.js` |
| Search all views (7.39, opt-in): the **All views** box beside the search (`#qAll`, never saved, cleared by Reset) and its panel `#searchAll`, every loaded record with the words and the views that list it | `82-search-all.js` — `searchAllMatches` (pure), `searchAllViewsFor`, `searchAllScope`, `searchAllHtml` (pure), `renderSearchAll` (run by `applyFilters`), `searchAllOpen`, `searchAllLoad`; reads records through `permitMembershipRow`, not the drawn rows; `CONFIG.SEARCH_ALL_ROWS`; `tests/js/search-all.test.js`, scenario "all views search" in `tools/smoke/filters.cjs` |
| Action Center: what changed since a person's last check; with `last_check_folder` set (7.94, off by default), that check on every computer of the person | `85-action-changes.js` — `visitTake`, `visitMark`, `visitJoin` (pure), `visitShare`; server `last_check_answer`, `set_last_check_folder` (`/last_check.json`); `tests/test_last_check.py`, `tests/js/last-check.test.js`; 7.95: `visitMerge` / `visitStates` (a record can keep more than one starting state), `visitSharable` (what may leave the computer), `tests/fixtures/last_check_states.json` and `visit_rules.json` (raise `VISIT_ORDER` when it fails) |
| Copy list: the matching rows as a table for Excel or an email | `81-list-copy.js` — `listCopyTable` (pure), `listCopyRow`, `copyRowLinked` (7.68: the record number is an Accela link in the pasted table), `copyList`; the row's date and age come from `rowClock` (`80-filtering.js`), shared with the age badge |
| Saved filters | `71-saved-filters.js` — `currentFilterSnapshot`, `applySavedFilters`, `switchReviewType` |
| My work & team panel | `62`–`68`: `64-work-storage.js` (saving), `65-work-center.js` (tasks, queues, change tracking), `66-work-tools.js` (navigation, backups), `67-work-quality.js` (data checks), `68-work-render.js` (drawing and wiring) |
| Metrics panel | `90-metrics.js` — `collectMetrics` (reads the page), `metricsHtml` (pure), `renderMetrics` (DOM wrapper), `renderDrill` |
| Event wiring, theme, status overlay | `A0-event-wiring.js` (`flashLabel`: a button's temporary "Copied!" message), `B0-theme.js`, `C0-status-overlay.js` |
| User manual (the header link `#manualBtn`, 6.87): `tools/make_release.py` builds `Permit_Dashboard_User_Manual.html` into every release (`BUILT_FILES`; not committed), the server serves it at `/manual.html` (`MANUAL_PATH`, the one page besides the dashboard; Hard rule 4) | `src/template.html`; `serve_dashboard._serve_manual`; `tests/test_server.py`, `tests/test_release.py` |
| Report a problem (the header button `#problemBtn`, 6.83): an email draft of the person's answers (6.94: kind `PROBLEM_KINDS`, trying/expected/what, how often, effect, permit), Support details, recent error locations and the connection checks (run on their own when a needed report failed, `problemNeedsChecks`) | `C5-problem-report.js` — `problemReportText` (pure), `openProblemReport`, `runProblemChecks`, `validSupportLog`; 6.94 context in `C6-problem-context.js` — `problemSelections` / `problemSelectionLines` (names and search only with consent), `wireProblemTrail` / `noteProblemAction` (last 25 actions; controls named by id or class, never their text), `problemUsageAdd` (`permit-dash-usage`, counts only); server `/support.json` (`support_info`: app, uptime, sources), `/support_log.json` (`RECENT_PROBLEMS`, scrubbed by `scrub_support_text`; needs the `X-Permit-Dashboard: diagnose` header), `/diagnostics.json`, `set_support_email` (`support_email` in `launcher_settings.ini`) |
| Boot / data loading | `D0-init.js` — `init`, `loadData`, `wireFileLoading`; 7.36: `syncStickyOffset` (the sticky filter bar's height as `scroll-padding-top`, so keyboard focus never lands under it) |
| Desktop app | `launch_app.py` (update, serve, window, quit), `Permit_Dashboard.pyw` (bootstrap), `install_dashboard.py` + `Install_Dashboard.bat` (installer, shortcuts), `tools/publish_release.py` (publish/rollback), `tools/stage_deployment.py` + `docs/deployment/*.txt` (the package handed to an administrator), `launcher_settings.ini` |

Input column names the code reads from the SSRS `<Details>` elements:
`RECORD_ID`, `ADDR_LINE`, `DESCRIPTION`, `Intake_STATUS_DATE`, `BALANCE_DUE`,
`ACTIVE_WORKFLOW`, `PlanReview_*` and `ZoningReview_*` (`_STATUS`,
`_ACTION_BY_NAME_FML`, `_STATUS_DATE`, `_COMMENTS`), `Prof_Business_Name`,
`Prof_Phone1`, `Prof_Email`, `ASI_CONTACT_PERSON`, `ASI_TELEPHONE_NUMBER`,
`ASI_EMAIL`, plus Accela ID fields listed in `CONFIG.ACCELA.ID*_FIELDS`.

The **Historic view** reads a second report ("ActiveLandmarkHistoricReviewPermits",
`/historic.xml`, `HISTORIC_URL`). Its columns are named by position
(`cell0`...) or stable semantic names (`CONFIG.HISTORIC.NAMED_COLUMNS`);
`CONFIG.HISTORIC.COLUMNS` maps positional columns, and
`parseHistoricXml` refuses the report if the layout stops looking right. Its
code is in `55-historic.js`; the generic parts of the `hist` track are in
35/70/80/90; independent source loading is in 57-reports.js. 57a-source-refresh.js handles per-source refresh and slow-load feedback. Keep queue chip evidence in queueCountSources and queueFamilySources (15-review-types.js). Its fixture is `tests/fixtures/historic_report.xml` (synthetic;
never commit a real export).

**Site Plan Review** (called Land Use Review before 5.60; the code still
names it `lu` / `landuse` / `LAND_USE`, and the report keeps its name) reads a
third report ("Land Use Active Workflow Tasks",
`/landuse.xml`, `LAND_USE_URL`): one row per active workflow task on a land
use record (LNDUSE / LNDMAP / LNDMAC / LNDSPR). Its columns are named after
the report's textboxes (`Det_RecordId`, `Det_Task`, ...; the `Det_` prefix is
dropped, so field-named columns read the same). Each record holds its tasks
as a list (`p.lu_tasks`), and the `lu` track reads it through
`taskList` / `categorize` instead of fixed task fields: the pattern for any
report with one row per task. Its status rules (`CONFIG.LAND_USE.STATUS_RULES`)
are provisional until checked against a real export. Its fixture is
`tests/fixtures/land_use_report.xml` (synthetic). Like the other two
sources, on `auto` (the default since 5.68) `serve_dashboard.py` first
runs `LAND_USE_LIVE_SQL` (6.14; Accela's own tables read live through
ERDBPROD, freshness "live"), then `LAND_USE_SQL` (a copy of the report's query, in `report_scripts.py`) against
`LAND_USE_SQL_SERVER` / `LAND_USE_SQL_DATABASE` with the user's Windows
sign-in through PowerShell's SqlClient and returns the same XML shape
(`LAND_USE_SOURCE`, per computer `land_use_source`; the report server is the
fallback; `tests/test_land_use_database.py`). Never make it read a
query from a shared file (`tests/test_report_scripts.py` checks that
`report_scripts.py` only holds fixed text), and never add credentials to the
connection string.

## Adding a view

**Highest data-access priority:** use the reviewed Q1–Q6 infrastructure for
S1, the maintainer-selected issued-permit summary. Read
`docs/SQL_FIRST_DATASET_CHECKLIST.md`, `docs/SQL_SOURCE_RECIPE.md` and the
handoff `docs/prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md`.
`docs/SQL_DATA_ACCESS_PLAN.md` retains phase criteria; `docs/ROADMAP.md` alone
owns current status. Reuse the accepted F1–F8 baseline and existing Q code;
do not rebuild it or assume synthetic tests prove new city source access.
Urgent verified regressions/security issues remain immediate corrections.
Permits without a review are part of At Permit Issuance (their own queue ended with 7.67);
since 5.99 its fixed SQL includes both absent Plan/Zoning tasks and all such
tasks Not Required, with distinct evidence and active Permit Issuance required.
SA17/targeted SA09 for expanded scope remains separate. The issued-summary
first integration needs verified schema/rules/access; production inspection,
inspection-history and expiration views remain deferred until requested.
Use record identity/lifecycle independent of review presence, typed subject
adapters, explicit source coverage/provenance and shared selectors/details.
Do not invent review tasks to represent non-review records. Preserve existing
view IDs and migrate local tracking/observation identities explicitly.
A later user request can establish a new view's implementation scope.

More views are planned. Every view is an entry in `REVIEW_TYPES`
(`src/js/15-review-types.js`); the buttons, filters, record layout, age,
metrics, email-template scope and saved filters all read that table, so do
not add `if (rt === ...)` branches elsewhere.

- **Reuses an existing review track** (as Sign reuses Zoning): add the entry.
- **Lists records that are not reviews** (only when a maintainer asks for such a
  view): a `kind: "record"` track and the view's own `selector`; follow
  `tests/fixtures/lifecycle_profile.js`, the test-only F6 proof, and the recipe
  in `docs/FOUNDATION_READINESS.md`.
- **New review track**: also declare its task fields and policies in `REVIEW_TRACKS`; shared task selectors, rendering, data attributes and metrics use that metadata. Follow the steps
  in the comment at the top of `15-review-types.js` (Historic is the worked
  example).
- **Data from another report**: follow "ADDING A REPORT" at the top of
  `55-historic.js` (server: `REPORT_ENDPOINTS` plus a URL, cache, fetch
  function, URL-sync test and `--diagnose` check; page: a descriptor in `REPORT_SOURCES` with URL, root matcher, parser and merge adapter).
- **Any new database dataset** (6.00 onward): follow `docs/SQL_SOURCE_RECIPE.md`
  (contract fields checked by `SOURCE_CONTRACT`, typed request parameters,
  `docs/SOURCE_MANIFEST.json` regenerated by `python tools/source_manifest.py`).
- **Data read only from the database** (no SSRS report; 5.69 onward): a
  fixed query in `report_scripts.py`, an `_SQL_REPORTS` entry and one
  `DATABASE_VIEWS` line in `serve_dashboard.py` (its `/db/<id>.xml` endpoint,
  cache, answer checks and freshness header come from that), a `db_*` probe
  in `DB_PROBES`, and the page's `REPORT_SOURCES` descriptor. Never let the
  page name a query: only registered ids are served. `tests/test_database_views.py`.
- **Minimum steps, one definition each** (7.12, plan R5):
  `docs/ADDING_A_VIEW.md`. Each server source has one definition
  (`source_definition` / `source_definition_problems` in `serve_dashboard.py`);
  the page's expectations of it are checked by `sourceAgreement`
  (`57-reports.js`, `tests/js/source-manifest.test.js`). A view's settings are
  declared in `VIEW_FIELDS` (by aspect; `viewDeclarationProblems`), email scopes
  in `TEMPLATE_SCOPES` (`73-email-model.js`). Never test a view id outside
  `15-review-types.js` (a test scans for it); add a setting instead. The
  synthetic-view proof is `tests/js/synthetic-view.test.js`.
- Tests: `tests/js/review-types.test.js` checks every entry is complete; add a
  browser scenario in its area file under `tools/smoke/` and synthetic fixture data.
  A new view or database source also needs hand-written decision cases and an
  entry in `docs/DECISION_COVERAGE.json` (or a reason it has none):
  `tests/js/decision-coverage.test.js` and `tests/test_decision_coverage.py`
  fail without one; `python tools/decision_replay.py` replays the suites.
- Never rename a shipped view `id`: saved filters store it.

## Versioning and changelog

- `VERSION` in `serve_dashboard.py` is the single version number (shown at
  `/version` and in the console banner). Bump it for any change staff will
  receive; update `CHANGELOG.md` in the same commit.
- The HTML has no separate version string.

## Pull requests

- One focused change per PR, or three to five related small improvements (D-94). Fill in `.github/pull_request_template.md`.
- If you changed behaviour on purpose, update the characterization test that
  locked the old behaviour and explain why in the PR.
- New pure logic in the dashboard should get a test in
  `tests/js/dashboard.test.js` (add the function to `EXPORTS` in the harness).
  Anything date- or DST-sensitive goes in `tests/js/dates.test.js`, which pins
  the time zone to US Central.
  Parsing/ingest behaviour goes in `tests/js/parse.test.js`, using synthetic
  data under `tests/fixtures/`.
- Changing the HTML a row or the metrics panel produces? The golden tests in
  `tests/js/render.test.js` will fail and show where. If the change is
  intended, refresh with `UPDATE_GOLDEN=1 node --test tests/js/render.test.js`,
  review the diff of `tests/fixtures/golden_render.json`, and commit it with
  the code. If you did NOT mean to change the output (a refactor), the test
  failing is the bug.
- Commit the rebuilt `Permit_Review_Dashboard.html` with your `src/` change.
  Review the `src/` diff; the built file's diff just mirrors it.
- Do not reformat unrelated code. The HTML is large; whitespace-only diffs
  make review impossible.

## Planned work

See `docs/ROADMAP.md` (what is planned and why) and `docs/BACKLOG.md`
(older items and decisions).

Changes are made by the agent swarm: its rules, agent prompts and live task list are in
[docs/swarm/](docs/swarm/README.md), and an agent of the swarm starts there. A change
made with any other tool takes the [same path](docs/swarm/COORDINATOR.md#changes-from-outside-the-swarm): an
independent review and the checks, before it is merged. **Claude's reasoning
is for engineering decisions, finding defects and solving problems; scripts and
GitHub Actions do the repeated checking, counting and timing.** Only the
coordinator sets `VERSION` and edits `CHANGELOG.md`; a staff package needs the maintainer.
