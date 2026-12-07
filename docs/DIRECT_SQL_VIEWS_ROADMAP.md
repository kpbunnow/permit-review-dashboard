# Roadmap: new views from direct database queries

Written 2026-12-07, after the direct-SQL migration (5.61 to 5.64). It answers one question: how should views beyond Building Code, Zoning, Sign, Historic and Site Plan be developed, now that the dashboard can read the database itself?

## Where things stand

- **One connection does it all.** The dashboard reads SQLELAM with the user's own Windows sign-in, through PowerShell's SqlClient, and turns the rows into report-shaped XML that the page already knows how to read.
- **Three queries run this way today**, all fixed text in `report_scripts.py` and SELECT-only:
  - Active workflow (`ACTIVE_WORKFLOW_SQL`)
  - Historic (`HISTORIC_SQL`, live through the `ERDBPROD` linked server)
  - Site Plan (`LAND_USE_SQL`)
- **No new report needs SSRS.** A view can come straight from a query, so new work no longer waits for someone to publish a report.

What's available, from the SQLELAM reference pack (`SQLELAM_Accela_BI_Schema_Reference.md`):

| Source | Grain | Use for |
|---|---|---|
| `BI_PERMIT_WORKFLOW` | One row per task, active **and** completed | Any review queue: fire, engineering, plumbing, electrical, HVAC, utilities, Permit Issuance |
| `BI_PERMIT_WORKFLOW_HISTORY` | Many rows per task | Turnaround times, resubmittal counts, issuance dates |
| `BI_PERMIT_INSPECTION` | One row per inspection | Inspection scheduling and results |
| `BI_PERMIT_RECORD` | One row per permit | Record facts: type, valuation, parcel, owner |
| `BI_PERMIT_FEE` / `_PAYMENT_HISTORY` | Per fee line / per payment | Balances and fees due before issuance |
| `BI_PERMIT_PROFESSIONAL` | One row per licensed professional | Contractor details, license expiry |
| `BI_ENF_*` (record, workflow, inspection, history) | As the permit views | Code enforcement cases |
| `PL_*` | Per Land Use record or task | Already used by Site Plan |
| `BCHCKBOX`, `L3APO_ATTRIBUTE` (base tables) | Per custom field / per address attribute | Custom fields and address attributes (Landmark, district, zoning) |

**Freshness:**
- The `AccelaReporting` base tables are a **daily copy**.
- `BI_PERMIT_ACTIVE_WORKFLOW` was measured **live**.
- Whether each other BI view is live or daily is **unknown** and must be measured before a view relies on it (step 0.2).
- Live data is always reachable through `ERDBPROD`.

## Stage 0: groundwork (do once, before the first new view)

### 0.1 One table for database reports (code)

Today each database report is wired by hand in five places:
- a query constant
- an `_SQL_REPORTS` entry
- a source setting
- a cache and fetch function
- a page `REPORT_SOURCES` descriptor

Views that have **no SSRS report at all** need less: no source setting and no fallback.

**Change:**
- Add a `DATABASE_VIEWS` table in `serve_dashboard.py`. Each entry gives the query constant, the timeout, the XML shape (namespace, name, attribute prefix, NULL handling) and the endpoint path (`/db/<name>.xml`).
- `REPORT_ENDPOINTS`, the caches and the `--diagnose --database` probes are generated from it.
- On the page, a matching `REPORT_SOURCES` descriptor with a parser and a merge adapter, as "ADDING A REPORT" in `55-historic.js` already describes.

**Done when:** adding a database-only view means a query in `report_scripts.py`, one table entry, one page descriptor, a fixture and tests, with nothing copied by hand.

### 0.2 Measure each source before using it (no code)

For each view a new feature will read, run in SSMS:
- `SELECT COUNT(*)`
- the newest change date, compared with live (`EXEC ... AT ERDBPROD`), to classify the source as live or daily
- a timing of the actual query, at a busy time

Record the results in this file. A view that reads a daily source must say so on its badge (step 0.3).

### 0.3 Say how current each source is (code)

Add a `freshness` field to each descriptor: `live`, or `daily copy`. The badge tooltip then shows it, for example "Inspections: loaded 9:58, from the daily copy (yesterday's data)", so nobody mistakes yesterday's state for now.

### 0.4 Agree access once (people)

- **Read access:** confirm with the DBA that staff accounts may read the BI views used.
- **Linked server:** confirm that using `ERDBPROD` is acceptable, or ask for views on SQLELAM instead. That question is already open for Historic.
- **One database role:** ask for a role that grants exactly what the dashboard reads, so new staff get all views at once instead of view by view.

## Stage 1: queues from the workflow view (high value, low risk)

Site Plan already does what these views need: one row per task, held on the record as a list (`p.lu_tasks`), read through `taskList` / `categorize` in `REVIEW_TRACKS`. Every queue below follows that pattern with a different task filter on `BI_PERMIT_WORKFLOW` (`TASK_IS_ACTIVE = 'Y'`, Gotcha 15).

| View | Query | Notes |
|---|---|---|
| **Ready to issue** | Active `Permit Issuance` tasks with the reviews' final statuses | The question staff ask most. Show balance due (`BI_PERMIT_FEE.AMOUNT_DUE#`), since fees often hold issuance. |
| **Trade reviews** (Plumbing, Electrical, HVAC) | Active tasks named per trade | One view with a trade filter is better than three views. Confirm the exact task names first. |
| **Other agency reviews** (Fire, Engineering, Traffic, Utilities) | Active tasks by name or assigned department | Matches the "assigned department" grouping Site Plan already has. |

**Per view:**
1. Get the task names from a real export (`SELECT DISTINCT TASK FROM BI_PERMIT_WORKFLOW WHERE TASK_IS_ACTIVE = 'Y'`).
2. Write the status rules (`STATUS_RULES`, as `CONFIG.LAND_USE`).
3. Write the query, using one `REVIEW_TRACKS` entry and one `REVIEW_TYPES` entry (AGENTS.md "Adding a view").
4. Add a synthetic fixture, parse and render tests, and a browser scenario.

**Done when:**
- The view's list matches what Accela shows for the same tasks on one working day.
- `--diagnose --database` reports its count.

## Stage 2: turnaround and history (reporting value)

Built on `BI_PERMIT_WORKFLOW_HISTORY` (many rows per task; use `ROW_NUMBER()` for the first and last status). It adds to the Metrics panel rather than adding a list:

| Measure | How |
|---|---|
| Days from intake to each review's first decision | First status after intake, per task |
| Resubmittal rounds per permit | Count of returns to "Additional Info Required" |
| Days from approval to issuance | Uses the history as the issuance date (Gotcha 7) |
| Throughput per reviewer per week | Completed tasks by `ACTION_BY` |

**Design notes:**
- These are aggregates. The query should return one row per permit per measure, not the raw history, to keep the payload small.
- Business days still come from the page's `daysBetween` (city holidays), so return dates, not day counts.
- Fetch them only when the Metrics panel opens, not on every refresh.

**Done when:** the measures agree with a hand count on ten permits.

## Stage 3: inspections (new audience)

`BI_PERMIT_INSPECTION`, one row per inspection:
- **What it shows:** scheduled today and this week, results, failed inspections waiting on reinspection, and permits with no inspection long after issuance.
- **Who it's for:** inspectors, a different audience from plan reviewers. It probably becomes a third section in the header switch (`SECTIONS`), as Site Plan did.
- **Start small:** check with the inspection supervisor what they would use daily.

## Stage 4: code enforcement (separate data, same pattern)

`BI_ENF_RECORD`, `BI_ENF_WORKFLOW` and `BI_ENF_INSPECTION` mirror the permit views:
- **Cases:** open cases by stage, ages, upcoming hearing dates (`TSI_*` in `BI_ENF_WORKFLOW_HISTORY`).
- **Its own section.** Enforcement data is more sensitive (complainants, prosecutions; Gotcha 11 on PII), so it needs its own section, and confirmation of who may see it before anything is built.

## Rules every new view follows

These are the rules the migration already follows, and AGENTS.md enforces most of them:

1. **Fixed SQL in `report_scripts.py`, SELECT-only.** Never read a query from a file or the shared drive. The only object a query may create is its own temporary table, dropped at the end. Tests check this.
2. **The user's own Windows sign-in.** No stored credentials, no service account. Someone without access gets a clear "ask for read access" message.
3. **Report-shaped XML.** The server writes rows in the shape the page parses, so parsers stay pure and testable with synthetic fixtures (`tests/fixtures/`, never real exports).
4. **Grain first.** Know the view's rows-per-record before writing the merge. Several BI views fan out (fees, professionals, history). Aggregate in SQL or hold a list on the record (`lu_tasks`). Never let duplicates inflate counts.
5. **Cheap at refresh time.** Every query must finish in seconds at busy times. Large history queries load on demand, not with every refresh. Measure before shipping (0.2).
6. **Freshness is visible.** Badges say "database" and, after 0.3, whether it's live or a daily copy.
7. **Off until verified.** A new view ships hidden or labelled as a trial until one working day of its lists has been checked against Accela.

## Suggested order

| Order | Work | Why first |
|---|---|---|
| 1 | Stage 0.1 (table-driven database views) and 0.2 (measure sources) | Every later view gets cheaper, and the live-versus-daily question is answered once |
| 2 | Ready to issue | Highest daily value; reuses Building Code data plus fees |
| 3 | Trade and agency review queues | Same pattern as Site Plan; little new code per view |
| 4 | Turnaround metrics | Answers "how long do reviews take?" without a new list |
| 5 | Inspections section | New audience; needs their input first |
| 6 | Enforcement section | Separate data and sensitivity; needs approval first |

## Not planned

- **Writing to Accela.** The dashboard stays read-only. Status changes happen in Accela.
- **A shared server.** Every computer still reads with its own sign-in (AGENTS.md Hard rule 2).
- **Reading query text from anywhere but the release.**
