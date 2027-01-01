# Architecture

## Foundation

Records, selectors and lifecycle facts (F1–F8, [plan](archive/FOUNDATION_PLAN.md)) and fixed
query contracts, typed binding and scoped caches (Q1–Q6, [plan](SQL_DATA_ACCESS_PLAN.md)) are in
use by every view. The [roadmap](ROADMAP.md) owns status.

Current data access uses a loopback Python server, PowerShell SqlClient and
Windows sign-in. Existing `/ssrs.xml`, `/historic.xml` and `/landuse.xml`
paths are database-first in auto mode with their supported SSRS fallback;
`/db/tasks.xml`, `/db/issuance.xml` and `/db/history.xml` are database-only.
XML is a transport format that SQL results can generate directly. A new
dataset does not need an SSRS report or an invented review task.

Q1–Q6 extends that path with declared parameters bound through the actual
execution hops, metadata discovery, per-request cache/snapshot identity and
source-specific budgets/coverage. A source may feed several views, and a
view may combine several sources. Dataset population and permit lifetime
must remain independent of whether active Plan Review rows exist. New tables,
keys, date authority, access and freshness require verified source intake.

## History in one paragraph

v2 was a Python static generator: a batch file downloaded a CSV from SSRS,
Python rendered a self-contained HTML snapshot, and an optional Windows
protocol handler let a button in the page re-run the batch file. Refreshing
meant regenerating a file and reloading the browser. v5 inverts that: the
browser fetches and parses the data itself, through a tiny local proxy, so
"Refresh" is a button that just works. The domain logic (status categories,
track suppression, contact de-duplication, Permit Issuance override) was
ported from Python to JavaScript; comments in the script still reference
the old module names. The v2 manual is in `docs/archive/`.

## Components

The diagram below shows the SSRS report/fallback branch. Direct SQL uses the
same local-server boundary with PowerShell SqlClient and fixed queries; it does
not require a newly published SSRS report.

```
┌──────────────────── staff member's PC (Windows) ─────────────────────┐
│                                                                       │
│  Browser                                                              │
│   │  GET /           ─────►  serve_dashboard.py  ── reads ──► Permit_Review_Dashboard.html
│   │  GET /ssrs.xml   ─────►     (127.0.0.1:8765)                      │
│   │                              │                                    │
│   │                              │ subprocess: powershell.exe         │
│   │                              ▼   Invoke-WebRequest                │
│   │                         -UseDefaultCredentials ───────────────────┼──► entreports (SSRS)
│   │                                                                   │      rs:Format=XML
│   │  manual fallback: user downloads XML, drops file on page          │
│   └───────────────────────────────────────────────────────────────────┤
└───────────────────────────────────────────────────────────────────────┘
```

### serve_dashboard.py

Serves the dashboard at `/` (and `/Permit_Review_Dashboard.html`), the three
configured report paths `/ssrs.xml`, `/historic.xml`, `/landuse.xml`, the
registered database-only `/db/<id>.xml` paths (see `DATABASE_VIEWS`, including
issued, contacts, inspections and intake), plus `/health`, `/version` and `/ping`. Unregistered paths are 404; it
deliberately does not inherit directory serving, so source and logs are
never exposed.

Why PowerShell: SSRS uses Windows-integrated auth (NTLM/Kerberos), which
Python's `urllib` cannot negotiate without third-party packages. PowerShell
ships with Windows and authenticates as the current user. The URL is passed
by environment variable rather than interpolated into the script, and the
response comes back base64-encoded (`OK:<b64>` / `ERR:<code>:<msg>`) to
avoid text-encoding corruption. The SQL text itself is in
`report_scripts.py` and the PowerShell in `report_powershell.py` (fixed text,
shipped with each release; never read from a file at run time), so this
module holds only the server logic. Since 6.54 the database views' source
contracts, typed request parameters and page cursors are in
`source_requests.py`; it never imports the server (which runs as `__main__`),
and is handed the registries it checks with `use_registries()`. Since 6.61
the PowerShells kept running for database queries (the worker pool) are in
`sql_workers.py`; the server decides when to use them and when to fall back; the short cache
in front of each report (below) is `report_cache.py`.

Protections against a slow or failing SSRS:

- **20-second success cache** — repeated Refresh clicks share one fetch.
- **Single-flight** — concurrent requests wait for the in-progress fetch
  instead of each spawning PowerShell.
- **5-second error cache** — an outage doesn't become a PowerShell process
  storm. Errors are cached as `(code, message)` and re-raised as fresh
  exceptions so tracebacks don't accumulate.
- **Bounded wait** (30 s) for requests queued behind a fetch.
- **PowerShells kept running for database queries (6.56).** `_SqlWorkerPool`
  keeps up to `SQL_WORKERS_KEPT` (2) PowerShells running the worker script
  (`PS_SQL_WORKER_SCRIPT`, the one-query script in a read loop). Each query's
  `REPORT_*` settings are sent as one line with a random end marker. The row
  writer is compiled once per process. A query that finds none idle starts
  one. On a wrong answer or a closed process the query is retried with
  `subprocess.run` as before. On a timeout the PowerShell is ended and a 504
  is returned. Only the real server and the desktop app call
  `start_sql_workers()`, so tests that mock `subprocess.run` see every query.
- **Worker shutdown (6.62).** The pool owns active as well as idle workers.
  Closing it cancels active queries, rejects later checkouts and retires a
  process whose startup overlaps closure. Cancellation returns a retryable
  503 without launching a fallback query. Normal query failures retain the
  one-shot fallback; query timeouts are not retried. Idle expiry remains
  lazy at checkout; this adds no timer or concurrency change.
- **Concurrency cap** (24) — beyond it, immediate 503 instead of unbounded
  threads.

The HTML is re-read from disk on every request: deploying a dashboard
change is "copy one file, refresh the browser."

### Permit_Review_Dashboard.html

Staff receive one self-contained file, but it is **built** from `src/` by
`python tools/build_dashboard.py` (standard library only) and the result is
committed:

```
src/template.html   page shell with @@STYLES@@ / @@SCRIPT@@ marker lines
src/styles.css      all CSS
src/js/             00-prologue  10-config  15-review-types  20-helpers
                    30-permit-model  35-review-tasks  40-accela
                    50-xml-ingest  55-historic  56-land-use  57-reports
                    58-tasks  59-issuance
                    60-state  62-record-ui  64-work-storage  65-work-center
                    66-work-tools  67-work-quality  68-work-render
                    70-rendering  71-saved-filters  72-contacts  75-drawer
                    80-filtering  90-metrics  91-history  A0-event-wiring  B0-theme
                    C0-status-overlay  D0-init  ZZ-epilogue
```

The JS files are *partials*, not modules: they are concatenated in filename
order, byte for byte, inside one IIFE, so they share one scope exactly as
the old single file did (no behaviour change, no bundler, no runtime
dependency). `00-prologue.js` opens the IIFE and `ZZ-epilogue.js` closes
it. Add a new section by adding a file with a prefix that sorts where you
want it. The built file is committed because the server serves it directly
and staff deploy by copying it; `tests/test_repo_invariants.py` and CI fail
if it is out of date.

### Refactoring boundaries and verification

Keep HTTP policy and provider selection in `serve_dashboard.py`, typed
requests/contracts in `source_requests.py`, child lifecycle in
`sql_workers.py`, and single-flight caching in `report_cache.py`. The last
two do not import the server. Database view registration and the one
definition of each source are `source_registry.py` (7.13, plan R6): each
function takes the server module and reads its registries and settings at
call time, so a setting a test replaces on the server is the one used.
The database-or-report-server rule and the database answer checks are
`source_fallback.py` (7.14): pure functions given the fetch functions and
the source setting; it does not import the server. The `--diagnose`
report's wording and assembly are `diagnostics.py` (7.15), given the server
module; the probes that start PowerShell or call the local port stay in the
server, so the no-console rule has one place to check. The Inspections section's engine, model-pack
reader and derived answer are `arrival_engine.py`, `arrival_model.py` and
`arrival_service.py` (none imports the server; the route source is a
placeholder until the IA0 intake). SQL and PowerShell remain fixed release text.
The shared `parseSourceRows` handles database envelopes while each adapter
keeps its row validation and population rule. Track storage shape (`tasks`
versus `taskList`) does not determine whether its values are searchable.

Extract helpers at these responsibilities rather than splitting solely to
hit a complexity score. Preserve observable outputs with source fixtures,
golden render comparisons, typed-request and failure/recovery checks. A
packaging regression discovers local Python imports and checks they ship
in the staff release, SQL kit and prepared candidate. Main's staff artifact
depends on the Python jobs and the complete browser aggregate, including
Windows Edge. Automated fixtures do not establish city permissions or
Outlook/clipboard acceptance.

One IIFE. Data flow:

```
fetch /ssrs.xml  (or FileReader for a dropped file)
  → parseReportXml       validate: empty? HTML login page? bad XML? no <Details>?
  → ingestDetailsElements  one row object per <Details> element's attributes
  → mergeRow             many rows per RECORD_ID → one permit object
  → permitCategories     plan track + zoning track → category list
  → renderAll            cards, filters, record list, metrics
```

Key domain rules (all in `CONFIG` or near the top of the script):

- **Two review tracks** per permit: Building Code (plan) and Zoning. Record
  prefixes `ZON`, `BLDCRZ`, `BLDRRZ` have no plan track.
- **Status → category**: `STATUS_TO_CATEGORY`. "Not Required", "Withdrawn",
  "Closed" suppress a track entirely. Unknown statuses → "Other".
- **Permit Issuance** in `ACTIVE_WORKFLOW` marks the workflow stage. On a `ZON`
  record the task is `Issuance`; the active workflow report drops it, so
  Sign/Letter lists it from the live issuance answer (D-106).
  Readiness comes from `issuanceCategory`. Check permit-wide evidence before
  collapsing duplicate task joins. A conflict blocks every step. The row,
  details and clipboard use `taskStatusText` for the decision. Export only
  controlled blocker labels. Keep raw workflow status in details.
- **Online Permits** requires current Active workflow coverage for its
  exclusions. Recompute `STATE.onlineBlocked` per snapshot and on coverage
  transitions. A valid empty workflow and an unavailable one are different.
  Preserve the queue IDs for saved views. Daily Intake history counts all
  open Intake records before those exclusions.
- **Age** is business days: weekends and City of Madison holidays excluded,
  using Madison's observance rule (Sunday → Monday; Saturday → no closure,
  unlike the federal rule). Thresholds differ per stage.
- **Accela links** default to the classic portlet because V360 routes are
  not deep-linkable; module choice is constrained by per-user Accela
  permissions (documented at length in `CONFIG.ACCELA`).
- **Contact email** uses the [draft path](#contact-email) below. Report a
  problem and the plain fallback retain the per-profile
  `?email=owa|mailto|reset` choice.

Per-user state (theme, saved filters, email mode, Accela module)
lives in `localStorage`, always wrapped in `try/catch`.

### Who decides what about a record

Each question has one answer, worked out in one place (ARCH-02, 8.00). A row,
Full Details, Copy list, Search, the Action Center, Changed and the Daily
Briefing ask for it; none of them works it out again.

| Question | Asked of | In |
|---|---|---|
| Which view lists it | `inReviewType`, `searchAllViewsFor`, `RECORD_SELECTORS` | 15, 82, 32 |
| Which of its tasks is meant | `defaultTask`, `selectedTask` | 36 |
| Is a task finished, active, outstanding | `taskCompleted`, `taskActive`, `taskOutstanding` | 31 |
| Its status, in words | `taskStatusText` | 35 |
| Who is responsible; who acted last | `taskOwner` (with its state) | 35 |
| The name in the Staff column | `taskStaff`, then `noStaffText` | 35, 70 |
| What to do next, and why | `recordDecision`, over the rules in `83` and `83a` | 83 |
| What holds up issuance (balance, holds, professional, building permit) | `issuanceVerdict`, `issuanceReasons` | 59 |
| What holds up a certificate | `certificateVerdict` | 59i |
| Which other reviews it waits on | `blockingReviews` | 35 |
| Is a Site Plan record ready to advance | `landReadinessFor` | 36 |
| What its age counts from | `recordClock` | 36 |
| Is its report current and whole | `reportFreshness`, `viewCompleteness` | 57 |
| Who can be emailed, and with which message | `contactRowsInOrder`, `emailChoices` | 59b, 73 |

Differences that are meant:
- The Staff column can name the last person who acted; `taskOwner` never calls
  that person responsible. Tracks with `assigneeOnly` show assignees only.
- One record can ask different things in different views. The open view answers
  first. Where it asks nothing, the other views that list the record do.
- The Issued Permits list has no recommendation of its own; its six queues do.
- My work's sentence about the chosen person (`workNext`) says which open tasks are
  theirs, beside the next step. It advises a task only while that task's own
  reports are current (`taskSourcesLost`: the one that lists it and the one that names
  its assignee), whatever view is open; else it names the task and what to check
  (ARCH-07). A Zoning Letter has only the list of assignments (`recordSource`, which
  the rules read too). Where nothing is open it says so, with the record's own step
  from `recordFindings` (ARCH-08). Two records under one number leave only their identity to check.
- "Waiting On" (the applicant, another review) is shown in place of a next
  step, unless the applicant is overdue or the data is in doubt.

`tests/js/view-coverage.test.js` opens every synthetic record from every view,
with current data, old data and two records under one number, and holds Full
Details to the Action Center.

## Contact email

Use [Email Template Studio](EMAIL_TEMPLATE_STUDIO.md) for every message staff can choose
(7.72). Only reviewed project exports go into the build. Studio custom links
are validated together with the templates. The build embeds those links in the
HTML and generates `project_email_links.py` for the server. Both outputs must
match the same reviewed source. The steps below cover
new public links and new scopes.

The desktop app opens an editable message through the Windows file association.
The browser offers a download. Staff check the draft and send from their own mail
program. There is no mailbox access or send operation.

1. Merge a reviewed export into [email_templates.json](../src/email_templates.json).
   [12-email-wording.js](../src/js/12-email-wording.js) holds only the online payment
   paragraph. Add a public link the dashboard owns to
   `LINKS` in [email_drafts.py](../email_drafts.py) and put its key alone on a
   line in braces. Rebuild the dashboard to embed the same names and destinations.
2. Set `templateScope` in [15-review-types.js](../src/js/15-review-types.js) and
   register a Blank Email for a new scope in
   [73-email-model.js](../src/js/73-email-model.js). Blank Email is chosen first,
   except on the records of `SUGGESTED_TEMPLATES`.
   Use the Intake item's own balance. Never substitute internal task notes.
3. The contact panel and Full details both go straight to the draft
   (7.75, D-108; [A1-email-dialog.js](../src/js/A1-email-dialog.js)). Everybody
   ticked is in To; a ticked address that the record no longer has stops it. Missing
   fields stay in brackets, highlighted. When the app answers that it cannot open the
   file (409 or 503), the plain draft opens instead; after an unclear answer, nothing
   is opened twice.
4. Same-origin `POST /email-draft` accepts only bounded JSON and a custom action
   header. Python validates headers, escapes text and builds UTF-8 plain and HTML
   alternatives with `X-Unsent: 1`. Only the Windows desktop app may open the
   generated file. It uses a random filename in the user's local app data folder
   and attempts removal after 15 minutes. The next desktop start or draft retries
   expired files. Staff manage any copies they choose to download.

Check the [workstation scenarios](RELEASE_ACCEPTANCE.md#contact-email-700)
before rollout.

## Desktop app

Staff normally open the dashboard from a desktop shortcut rather than a
console window. `Install_Dashboard.bat` installs per user and creates the
shortcut; the shortcut runs `Permit_Dashboard.pyw` under `pythonw` (no console),
which hands over to `launch_app.py` in the current `versions/<number>/` folder.
That launcher checks an optional shared update folder, runs the server in its
own process, opens an Edge (or Chrome) app window with a private profile, waits
for the window to close, and stops the server. Releases are copied whole into
their own folders, so an update cannot leave a half-replaced install and a
rollback is one file (`latest.txt`) on the share. Full detail, the layout on
disk and the support notes are in [DESKTOP_APP.md](DESKTOP_APP.md). The
console launchers (`Start_Dashboard.*`, `Run_Service.*`) are unchanged and
still supported.

## Security model

The proxy has no authentication. That is safe only because it binds to
loopback, so the only possible caller is the person already logged into
the machine, fetching data with their own credentials. Binding to any other
interface would let anyone who can reach the port read the report as that
user. Tests enforce `BIND_HOST == "127.0.0.1"`.

Loopback alone does not stop **DNS rebinding**: a web page the user is
visiting can point its own hostname at 127.0.0.1 and have the browser fetch
`/ssrs.xml` "same-origin", with the report data readable by that page. Such
a request carries the attacker's hostname in its `Host` header, so the
handler answers only `localhost`, `127.0.0.1` and `[::1]`
(`LOCAL_HOSTNAMES`, `host_is_local`) and returns 403 for anything else. See the end of
`INSTALL_SERVICE.md` for what shared hosting would actually require.

## Testing approach

- `tests/test_server.py` — PowerShell output parsing, cache semantics,
  routing, 404s, concurrency cap. `subprocess.run` is mocked, so it runs
  anywhere.
- `tests/test_repo_invariants.py` — rules that span files: URL sync,
  offline (no external scripts), CRLF batch files, built HTML matches `src/`,
  and the var/function-only JS style.
- `tests/js/` — `harness.js` loads the inline script of the *built* HTML
  into a Node `vm` sandbox, appending one line that exports internal
  functions. `init()` never runs (`document.readyState` is stubbed as
  `"loading"`), so no DOM is needed. The shipped file is never modified.
  `dashboard.test.js` covers the pure functions (and an email-link length
  guard); `render.test.js` pins the exact HTML of a permit row and of the
  metrics panel against `tests/fixtures/golden_render.json` (the safety net
  for reorganising rendering code; see AGENTS.md for refreshing it);
  `dates.test.js` covers day counting across DST and times of day
  with the time zone pinned to US Central; `parse.test.js` runs
  `tests/fixtures/sample_report.xml` (synthetic) through
  `parseReportXml` -> `permitCategories` and the empty / HTML-page /
  malformed-XML / no-rows error cases. Node has no `DOMParser`, so the
  harness ships a small stand-in that understands SSRS's flat
  `<Details attr="..."/>` rows (not general XML).

Not covered by automated tests: rendering/DOM behaviour, the real SSRS
fetch, `.bat` files, Outlook and Accela integration. Those need a manual
check on a city Windows machine.

### Final workflow stage

Permit Issuance always takes priority over underlying review categories in summaries, filters and metrics. The former `READY_OVERRIDES_TRACKS` option was removed in 5.10 because its false value only affected summary counting. Staff using the default retain the same behavior.

### Data trust and recovery (5.11)

A successful render commits an in-memory last-good report. Failed refreshes retain it with a stale-data notice; a rendering exception attempts to restore its model and DOM. No report data is persisted. The header shows load time (not an asserted upstream generation time), source, skipped rows, unknown statuses and inactive-only exclusions. A report-specific XML namespace identifies an empty SSRS export; other empty XML is rejected. Inactive-only records are excluded from every active review type, including signs, and from summary/metrics counts. Their total remains visible as a data-quality note.

### Review types (5.28)

The views across the top are defined by one table, `REVIEW_TYPES` in `src/js/15-review-types.js`, with the review tracks they read in `REVIEW_TRACKS`. A view entry gives its button label, its track, the row flags that admit a permit (`requires` / `excludes`, tested by the single `inReviewType` used by both the list and the metrics panel), its "approved" wording, email-template scope, whether it shows the district/landmark group filter, and the extra report it depends on. The buttons are built from the table, so filtering, layout, ages, metrics and saved-filter validation contain no per-view branches. A view that reuses a track is one table entry; a new track or report follows the checklists at the top of `15-review-types.js` and `55-historic.js`. The server routes report endpoints through `REPORT_ENDPOINTS`. `tests/js/review-types.test.js` checks the table's completeness and that its membership rules equal the hand-written rules they replaced, for every combination of row flags.

### Historic view (5.19)

A fourth Review Type, Historic, reads a second SSRS report ("ActiveLandmarkHistoricReviewPermits"; its XML name is accepted in the old spaced spelling too) through its own endpoint, `/historic.xml`, with its own cache in `serve_dashboard.py`, so one report's failure or slowness never affects the other. The browser requests both reports at once; the main report is required and the Historic one optional: its `REPORT_SOURCES` descriptor loads it independently and `combineReports` records the outcome on `data.historic`, and a failure leaves the other three views working while the header line and the Historic tab say why. Rows are merged by permit number: a permit in both reports gets a third track (`has_hist`, `hist_*`, rank key `_hist_rank` so duplicate rows pick one snapshot as for the other tracks); a permit only in the Historic report becomes a permit of its own that only the Historic view shows. The Historic track is independent of "Permit Issuance" (`p.ready`). That report names its columns by position, so `CONFIG.HISTORIC.COLUMNS` is the single place that knows the layout and `historicLayoutProblem` refuses data whose key columns no longer look right. The report carries two tasks side by side (Landmark Review `cell11-14`, Local Historic Review `cell15-18`); each shows when it has data (`has_land` / `has_hld`), and `histPrimary` picks the one that needs attention most to judge the permit by. Historic offers the preservation instructions through the [email editor](#contact-email). Each permit's district and landmark designation become group bubbles and a filter (`CONFIG.HISTORIC.GROUPS`, `histGroupsFor`, `data-hist-groups`; the row of pills is `#histGroupList`, shown on the Historic view only). The report carries no "task became active" date, so age counts from intake until the task has a status date.

### Keyboard access and support (5.12)

The recovery overlay is a labelled dialog. Background controls are inert while open; Tab stays inside, and Escape returns to the previous control when a last-good report is available. Contact panels and metrics drill-downs support Escape and restore their trigger focus. Metrics explicitly include all active permits for the selected review type, regardless of list filters. Support details expose version, load state, timestamps and counts only, never report values, filenames or connection details. No diagnostic uploads occur.

## Shared tasks (5.34)

`35-review-tasks.js` projects configured fields into review tasks (track, task ID, reviewer, category, date, age and comments). Metrics read those objects rather than HTML. `REVIEW_TRACKS` declares each task's field prefix and presence flag, with optional statusCategories, ageThresholds and stageOwner policies. Additional tracks render and emit filter/age attributes automatically; their report adapter supplies the fields. Existing plan/zon/hist helpers remain compatibility adapters. Headline metrics count permits once; reviewer metrics count individual tasks. Missing dates consistently fall back to intake, and completed tasks are excluded from blocking-review explanations.

## Independent reports (5.35)

`57-reports.js` defines provider URL, label, parser, root matching and merge adapter. Each provider retains its own immutable input snapshot, source, successful timestamp, error and loading state. Generation checks guard every state commit. Each settlement renders available sources immediately; one source can fail while another remains usable. Merge adapters receive a fresh permit map, with main fields authoritative. Browser fetches have a deadline. File imports identify the source by XML metadata, accept one file per source in an atomic selection, and supersede older network generations. No report data is persisted.

### Department queues and daily ages (5.36)

Each view has its own explicit saved-filter snapshot. Switching views restores the current session snapshot or that view's saved snapshot. The legacy storage key remains the last saved startup view; existing snapshots normalize to the All permits preset. Search remains temporary. Reviewer identity for My review queue is explicitly selected and stored locally. Category, reviewer and queue predicates match the same task, including secondary Historic tasks; counts count each permit once per matching category. Metrics continue to cover the full selected view. A local-midnight timer and visibility check recalculate ages from the retained snapshot without fetching or changing source freshness.

### Rendering and search (5.37)

The snapshot/day projection caches task lists for filtering. Changing list filters does not repeat view layout, age sorting, width measurement or unfiltered metrics. Contact panels retain their labelled region and trigger immediately, but create contact/template controls on first opening. Search indexes contact data before opening and registered task fields/comments independently of the DOM. Unchanged visible-row highlights are reused; opening a panel or restoring copied text forces the appropriate highlight refresh. Golden rows deliberately replace eager panel content with its empty region; metrics golden output is unchanged.

### Display (5.38-5.41)

Rows lead with permit number and address; the age chip states urgency in words and icon, with the clock's start date beside it (`ageUrgency`, `thresholdText`). Density (Compact/Comfortable) is a `data-density` attribute on `<html>` driving CSS variables, stored per browser. The filter bar keeps department, queue, search, Filters and Reset on one row; reviewer and district filters sit in the Filters area; every active filter is a removable chip (`renderActiveFilters`, `removeFilter`). Each report has a freshness badge and, for the selected view's report, one banner when it needs attention (`reportFreshness` in `57-reports.js`; times in Central). A card shows only the selected view's task, as one line: status pill (`statusPillHtml`, toned by `stageOwner`), person and department, with the task name only where `namesTasks` asks for it (5.97). Full details opens the full window directly (6.20; 5.97 opened a table in the card first, with an "Open in window" button). The window (`75-drawer.js`, internally still "drawer") lists every review in one table, this view's first (`reviewsTableHtml`). It is built on open from the permit model as a large modal window over the dimmed, inert dashboard (5.45; the 5.41 side panel was replaced at staff request): the reviews table with contacts on the right, stacked below 900px; its buttons reuse the row handlers through `recordClick`, which finds the permit by the nearest `data-record-id`. New views inherit all of this from `REVIEW_TYPES` / `REVIEW_TRACKS` / `REPORT_SOURCES`.

### Sections and Land Use Review (5.46)

`SECTIONS` (15-review-types.js) lists the switch in the header: Building Code Review (Building Code, Zoning, Sign, Historic) and Site Plan Review (named Land Use Review until 5.60; internally still `lu`). Each `REVIEW_TYPES` entry names its `section`; `syncSectionUi` shows the selected view's section and only its view buttons (none for a one-view section), the section switch opens the view last used there, and Reset returns to the section's first view. Report badges, warnings, data notes, the header count and the reviewer list are scoped to the section (`reportsInSection`, `permitInSection`, `syncSectionPills`). Land Use reads the "Land Use Active Workflow Tasks" report through `/landuse.xml` (its own cache and `--diagnose` check). `56-land-use.js` turns its one-row-per-task export into one permit per record with `p.lu_tasks`; the `lu` track reads that list (`taskList`, `categorize`, `present` in `REVIEW_TRACKS`) so rows, the age chip, filters, queues, metrics, Full details and email work unchanged. Its group filter is per task (`taskGroup`: the assigned department), matched on the same task as the reviewer, queue and status filters. The track has no time limits yet (`ageDefault` null: ages shown, never flagged), no "ready to issue" stage (`pickup: false`, `hideCategories`), a blank email template (`scope: "lu"`), and shows Accela's own status wording. Both SQL paths and diagnostics use the server's calendar anniversary through today by opening date. File and report-server coverage is unverified.

Run the optional synthetic benchmark with the same development Playwright setup as browser checks: `node tools/benchmark_dashboard.cjs [path-to-older-dashboard.html]`. It reports timings without flaky performance assertions and intercepts every browser request. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` when using a system Chromium.

### Drawer layout transitions (5.43)

The drawer synchronizes modality, backdrop, background scroll locking, inertness and focus whenever the viewport crosses its breakpoint. Recovery returning to a newly modal drawer targets its title rather than inert background controls. Review grids use the list's inline-size container in addition to viewport fallbacks, because the desktop drawer can narrow the list while leaving the viewport wide. Newly selected permits start at the top; fallback clipboard operations restore the active control without moving the page.

### Land Use correctness and compact task projections (5.49)

Land Use deduplication orders by validated full workflow timestamps; day-only dates remain the age/display clock. Negative/incomplete statuses precede bounded completion patterns. The Land Use client allowance is 310 seconds, covering two sequential process budgets of 150 seconds plus local overhead; its single-flight waiter covers both stages. Other sources retain their existing deadline. A cross-language budget test prevents drift.

Status cards count records with at least one matching task, so their counts may overlap and a completion card does not imply the whole record is complete. Multi-task rows show a primary task or the tasks matching queue/reviewer/category/department/search criteria. Show all restores context without changing the model or totals. Long comments use native details and automatically open for matching text searches; full details always contain every task and comment. Full-detail review cards are limited to two columns, dropping to one when their container is narrow.

### Land Use task/staff filters and LM readiness (5.50)

Open task type and assigned staff combine on the same task, together with department, queue and status criteria. Open means explicit IsActive=Y and IsComplete=N; closed records do not match. With no task/staff restriction the existing reported-task context, including completed reviews, remains available. Filters survive refresh, section switching and reopening; a pending report retains saved staff choices until its roster arrives. Last ActionBy/ActionByDept are historical facts, never assignment fallbacks.

Readiness is a read-only assessment of reported rows: an LM Agency Verification parent explicitly active and unfinished, at least one direct subtask that Accela activated (one that is explicitly inactive and not complete, with no status, comment or person who acted on it, never was, D-140), and every reported subtask explicitly IsComplete=Y. Zero children, missing flags, reopened/unfinished children, inactive/completed parents and closed records do not qualify. Status wording such as Approved is not proof of workflow completion. Record/detail indicators, a section-level count and a ready queue expose the result without advancing workflow. The banner remains discoverable when current filters hide ready records; Show ready records deliberately clears other filters. Downloaded, stale, refreshing or old source data is labelled as a loaded-copy assessment.

The SQL fallback returns inactive unfinished children under an active LM parent as readiness evidence; one with a status, a comment, a person who acted or a missing completion flag blocks readiness, one with none of these was never activated and is not counted (D-140), and both are excluded from current-workload task projections. Full details explain those pending children. The published SSRS report must return the same complete set of direct LM subtasks, not just active/completed ones. Missing/omitted upstream rows cannot be inferred by the browser, so indicators always say reported subtasks and require workflow verification. Only a current live database snapshot gets the live readiness banner. Conflicting latest task flags, ambiguous parents and inactive unfinished children warrant workflow checks. A malformed task row rejects the refresh so it cannot silently raise readiness.
