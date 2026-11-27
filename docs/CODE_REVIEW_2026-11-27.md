# Permit Review Dashboard: Code Review (v5.54)

**Date:** 2026-11-27 · **Commit reviewed:** `3f3109e` (main, v5.54)
**Scope:** every runtime file: `serve_dashboard.py`, `launch_app.py`,
`Permit_Dashboard.pyw`, `install_dashboard.py`, all of `src/js/*.js`, and the
release tools (`tools/*.py`).
**Baseline:** Python tests OK (10 skipped, Windows-only), 158/158 JS tests pass,
lint clean, built HTML matches `src/`.

Every finding marked **Verified** was reproduced by running the code (Node
harness or headless Chromium) on synthetic data. Nothing contacted SSRS, SQL
Server or any other city system. Behaviour on a city PC (PowerShell,
Windows-integrated sign-in, Outlook, Accela) could not be checked here.

---

## Summary

| # | Severity | Area | Finding |
|---|---|---|---|
| 1 | Medium | UX / data load | A late report (often Land Use) rebuilds the whole list and wipes what the user had open |
| 2 | Medium | Search | Searching for the status text shown on screen ("Revisions Needed") finds nothing |
| 3 | Medium | Land Use | Closed Land Use records are counted in the cards and metrics but hidden from the list |
| 4 | Medium | Land Use rules | "Plans Not Received" is classed as "Revision Received" |
| 5 | Medium (grows with data) | Performance | The same task lists are recomputed about 18 times per load; with the Work Center open, every search keystroke is about 20× slower |
| 6 | Low | Land Use | An address with no ZIP keeps ", MADISON, WI" |
| 7 | Low | Future change | The "30-day test window" wording is hard-coded in two places |
| 8 | Low | Work Center | Restoring a backup replaces the specific error with a generic one |
| 9 | Low | Consistency | Two timestamps use the PC's time zone; the rest of the app uses Central |
| 10 | Low | Recovery screen | There is no "Open the Land Use report" link |
| 11 | Low | Support info | The support summary says "report server" for Land Use data read from the database |
| 12 | Nit | Server | `--diagnose` help text and `/ping` log filtering |

No security problems were found. Everything rendered goes through `esc()`, and
every `innerHTML` assignment was checked. Accela links are restricted to the
configured host. Mail links go through `mailtoHref()`/`splitEmails()`. The
server stays on loopback and checks the `Host` header. The SQL path never reads
a query from a file and never puts credentials in the connection string.

---

## Findings

### 1. A late report rebuilds the whole list and wipes the user's open state (Medium)

**Where:** `src/js/57-reports.js:91-99` (`paintAvailableReports`),
`src/js/70-rendering.js:27-68` (`renderAll`) and `:432-437` (`renderRecordList`).

**What happens:** each report (main, Historic, Land Use) calls
`paintAvailableReports()` when it arrives. If any snapshot has changed, that
calls `renderAll()`, which replaces `#list.innerHTML` for **every** record, in
every section. Anything the user had open is lost:

- expanded "Show all tasks" rows (the state is kept on the DOM node in `row._expandedTasks`),
- open Contact panels and the email template chosen in them,
- open comment `<details>`,
- keyboard focus inside the list.

**Why it matters now:** while the Land Use report is unpublished, its data
comes from the SQL fallback. That path can take up to
`LAND_USE_FETCH_BUDGET_SECONDS`, which is minutes. A Building Code reviewer can
start working on the main report and then, minutes later, have the list rebuilt
under them for a section they are not even viewing. **Verified:** at today's
data size each rebuild costs about 0.3 s; at 2,000 permits plus 800 Land Use
records it costs 1.4 to 1.9 s per arrival, and a normal load does two of them.

**Fix (pick one):**
1. *(Best)* Rebuild only the rows that belong to the report that just arrived.
   A Land Use arrival touches only `.rec` rows that have `p.has_lu`; render
   those and insert or replace them by `data-record-id`.
2. If a report arrives for a section the user is not viewing, defer the repaint
   until they switch to it.
3. At minimum, save and restore the UI state around `renderAll`: expanded
   tasks, the open contact panel and its record ID, and the focused element.

### 2. Search misses the status text that is on screen (Medium, Verified)

**Where:** `src/js/70-rendering.js:912-918` (`buildSearchBlob`).

The row shows `statusDisplay(status)` ("Revisions Needed", "Assigned For
Initial Review"), but the search index holds only the raw Accela status
("Additional Info Required", "Assigned for Review"). The placeholder texts
"Waiting To Be Assigned" and "Application In Line" are not indexed either.

**Reproduction:** a permit whose Plan Review status is "Additional Info
Required" displays "Revisions Needed". Typing `revisions needed` hides it.
(`renderOneRecord` output: the display contains "Revisions Needed"; `data-search`
does not.)

**Fix:** in `buildSearchBlob`, also push `statusDisplay(p.plan_status)` and
`statusDisplay(p.zon_status)` (and the Historic and Landmark statuses). Push the
empty-reviewer and empty-status placeholder text when those fields are blank.
Add a `parse.test.js` or `dashboard.test.js` case for this.

### 3. Closed Land Use records are counted but not listed (Medium, Verified)

**Where:** the list filter excludes them, in `src/js/80-filtering.js:109`
(`rt !== "lu" || landUseRecordOpen(permit)`), and so does the Work Center
(`65-work-center.js:64`). These places do not:

- `countCategories` → `permitCategories` (`70-rendering.js:398`, `30-permit-model.js:225`): the summary cards
- `collectMetrics` → `permitInReviewType` (`90-metrics.js`, `35-review-tasks.js:70`): the Metrics panel
- `updateLoadedMeta` → `permitInSection` (`70-rendering.js:76-92`): the "· N records" header count
- `buildReviewerRoster`, `buildGroupOptions` and the task-type options: filter choices that lead to empty results

**Reproduction:** a record with `RecordStatus="Closed"` and one active task
gives `reviewTasks(p,"lu").length === 1`, `permitInReviewType(p,"lu") === true`
and `permitCategories(p) === ["Needs Review"]`, but `workTasks(p).length === 0`,
and the row is hidden.

**Fix:** apply the rule in one place. Have the `lu` track's `suppress(p)` (in
`REVIEW_TRACKS`) return `!landUseRecordOpen(p)`, so `reviewTasks` returns
nothing for closed records. Every consumer then agrees, and the three separate
checks can go.

### 4. Land Use rule: "Plans Not Received" becomes "Revision Received" (Medium, Verified; provisional rules)

**Where:** `src/js/10-config.js:178`, `{ match: /received|resubmitted/, cat: "needs", sub: "received" }`.

The first rule matches any status containing "received", including negative
wording. `landUseCategory({status:"Plans Not Received"})` returns
`["Needs Review","Revision Received"]`. The task is then reported as back with
the City when it is really waiting on the applicant.

**Fix:** move the negative-wording rule above it and add `received` to the
negative list: `\bnot (approved|accepted|verified|recommended|received|complete[d]?)\b`.
Or anchor the first rule as `/^(revision )?(received|resubmitted)\b/`. Also
check "Not Approved" (currently "Needs Review") against how staff actually use
it, because it often means the applicant has to revise. These rules are already
flagged PROVISIONAL. Finding 4 is one of the cases to confirm against a real
export.

### 5. Performance: repeated recomputation (Medium, grows with data; Verified)

`renderAll` already builds a per-record cache of every task
(`STATE.tasks`, `70-rendering.js:36-41`), but almost nothing reads it. On a
synthetic 2,000-permit, 800-Land-Use-record load (headless Chromium):

| Measurement | Value |
|---|---|
| `reviewTasks()` calls during one load (2 renders) | **207,600** (≈ 11,200 needed per render, so about 18× redundant) |
| `renderAll` per report arrival | 1.4 to 1.9 s |
| `apply()` with the Work Center closed | 20 to 30 ms |
| `apply()` with the Work Center **open** | 400 to 450 ms (33,600 `reviewTasks` and 5,600 `landUseReadiness` calls each time) |
| One search keystroke, Work Center open | ≈ 430 ms (closed: ≈ 80 to 100 ms) |
| DOM elements | ≈ 132,000 |

At today's size (≈ 480 permits, ≈ 150 Land Use records) everything stays under
60 ms. That is fine now, but the cost grows faster than the data. Removing the
30-day Land Use limit is the change most likely to make the app feel slow.

Where the time goes:
- `renderOneRecord` calls `reviewTasks` for every track 4 to 6 times
  (`renderReviewBlocks`, `multiple`, `longComments`, `extraTrackAttrs`,
  `buildSearchBlob`). `countCategories`, `buildReviewerRoster`,
  `buildGroupOptions` and `healthCounts` (3 passes) each recompute them again.
- `apply()` calls `renderWorkCenter()` on **every** call, including each
  debounced search keystroke in the main list (`80-filtering.js:75`). When the
  panel is open, that rebuilds the name picker, all bucket counts
  (`workMatches` for every bucket, including `quality`, which runs
  `workQualityIssues` per record), and the body.
- `workTasks()` (`65-work-center.js:60`) calls `reviewTasks` directly. In
  `observeWork` it is called twice per record per report (`:124`, `:128`).
  `workHandoffs` calls `landUseReadiness(p)` three times (`:79-80`), even
  though `STATE.landReadiness` already holds the result.
- The Work Center sort comparator recomputes `taskColour` for every task on
  every comparison (`:231-237`).

**Fix:**
1. Add `function tasksFor(p, track){ var c = STATE.tasks && STATE.tasks.get(p.record_id); return c ? c[track] : reviewTasks(p, track); }`
   and use it everywhere outside `renderAll`'s own cache build. Do the same with
   `STATE.landReadiness` in `workHandoffs` and `workQualityIssues`. This is a
   pure refactor, so the golden tests should not change; if they do, that is
   the bug.
2. Call `renderWorkCenter()` from `apply()` only when the work-center inputs
   have changed. A simpler version: only when `!opts || !opts.textOnly`.
3. Cache `workGroups()` and the per-bucket counts per render (STATE generation
   counter) instead of per call.
4. Later: render only the rows on or near the screen (or a "Show 200 more"
   button) once the Land Use window is widened. Today every row is built even
   when filtered out.

### 6. Land Use address with no ZIP keeps city and state (Low, Verified)

**Where:** `src/js/56-land-use.js:29-34` (`luStreet`). Both regexes require a
5-digit ZIP. The SQL fallback builds the address as `..., MADISON, WI ` when the
ZIP is null, so `luStreet("123 MAIN ST, MADISON, WI ")` returns
`"123 MAIN ST, MADISON, WI"`.

**Fix:** make the ZIP optional, as `(?:\s*\d{5}(?:-\d{4})?)?\s*$`, in both
regexes, and add the case to `parse.test.js`.

### 7. The "30-day test window" text is hard-coded (Low; it will go stale)

**Where:** `src/js/65-work-center.js:242` and `src/js/66-work-tools.js:40`
(the text in the coordination summary that staff paste into email).

When the 30-day limit is removed (you have said this is coming), these strings
will be wrong. **Fix:** add something like
`CONFIG.LAND_USE.WINDOW_NOTE = "30-day record-open-date test window"`, show it
only when it is set, and keep it next to `LAND_USE_SQL` / the report definition
so that one change updates both.

### 8. Backup restore hides the real reason it failed (Low)

**Where:** `src/js/66-work-tools.js:83-89`. `validateWorkBackup` throws
specific messages ("Backup exceeds the personal record limit"), but the
`.catch` always shows "Invalid backup. No personal tracking changed."
**Fix:** show `err.message` when it came from `validateWorkBackup`. Keep the
generic text for a `JSON.parse` failure.

### 9. Mixed time zones (Low)

**Where:** `workFirstSeen` (`65-work-center.js:174`) and the coordination
summary (`66-work-tools.js:41`) use plain `toLocaleString()`. The header and
freshness badges use `timeZone: "America/Chicago"`. On city PCs these match.
On a laptop set to another zone, the pasted summary would disagree with the
header. **Fix:** use the same Central formatter for both.

### 10. The recovery screen has no Land Use report link (Low)

**Where:** `src/template.html:26-28` and `src/js/D0-init.js:244-246`. There are
links to the main and Historic reports but not to `CONFIG.LAND_USE_XML_URL`.
(While the report is unpublished the link would 404. Add it when the report is
published, or label it.)

### 11. The support summary misreports the Land Use source (Low)

**Where:** `src/js/D0-init.js:229-230`. The text says "source report server"
even when `meta.via === "database"`. Support staff reading the summary would
look in the wrong place. **Fix:** add `(meta.via === "database" ? "database" : ...)`.

### 12. Server nits (Nit)

- `serve_dashboard.py:1367`: the `--diagnose` help says SSRS can take up to 150 s. The Land Use automatic path can take SSRS plus SQL (`LAND_USE_FETCH_BUDGET_SECONDS`, line 272).
- `serve_dashboard.py:1073`: the log filter suppresses `/ping` only when it is an exact match, so `/ping?x` is still logged. This is harmless.

### Checked and fine (no change needed)

The business-day and holiday maths (Madison's Saturday rule, de-duplicated
year-boundary observances) are correct. `buildDate` rejects impossible dates.
Choosing a track row by `adoptTrack` rank does not depend on row order. The
Historic layout guard is sound. Saved-filter validation is sound. The
popup-blocked fallback for Accela works. The backup import guards against a
superseded file, an oversized file and a malformed one. The desktop app's
staged installs, `FileLease`, `_NO_WINDOW` and the no-console rules are all
respected. The server's single-flight caches, `Host` checks and error hints are
sound.

---

## Evaluation of the program

**Overall: a well-engineered internal tool, unusually disciplined for its size.**

Strengths:
- **Safe by design.** The server listens only on loopback, rejects DNS
  rebinding, uses no runtime dependencies and needs no admin rights. It uses
  Windows sign-in rather than stored credentials, and every rendered value is
  escaped. No security issue was found in this review.
- **The institutional memory is in the code.** The comments explain *why*
  (Accela's permission quirks, Outlook's mailto behaviour, Madison's holiday
  rule), and invariant tests enforce the rules (URL sync, single script,
  ES5 style, CRLF launchers).
- **Strong test base.** There are 158 JS tests, golden render tests, about 60
  browser smoke scenarios, Windows and Linux CI, and a real PowerShell SqlClient
  self-test.
- **Good extension model.** `REVIEW_TYPES`, `REVIEW_TRACKS` and `REPORT_SOURCES`
  made Land Use (a new section, a new report, a task-list track) an additive
  change.
- **Safe deployment.** Versioned installs, `current.txt` switching, test and
  production channels, and a rollback path.

Weaknesses and risks:
- **Rendering does not scale.** The full list is rebuilt for every report
  arrival, cached task lists are not reused, and the Work Center is rebuilt on
  every filter change. This is fine at today's volume and will not be once the
  Land Use window opens up (finding 5).
- **Some state lives on DOM nodes** (`_expandedTasks`, contact panels), so any
  rebuild loses it (finding 1).
- **The rule "should this record count?" is duplicated** across the list, the
  cards, the metrics and the Work Center (finding 3). The track/view tables
  solved this for views; record-level rules need the same single source of
  truth.
- **The newer modules (`65` to `67`) are dense.** They have long one-line
  functions and terse names. They are correct as far as this review found, but
  harder to review and change than the rest of the codebase. They would benefit
  from the same formatting and comments as `20` to `57`.
- **The Land Use status rules are unvalidated** until they are compared with a
  real export (finding 4).

---

## Ways to use spare Claude compute this week (ranked by payoff)

These are independent jobs. Each can be its own PR and its own cloud session.
I can start any of them when you say so.

1. **Fix findings 1 to 4 and 6 to 11** (one small PR each, with tests). About
   half a day of agent time; the low-severity items can be batched.
2. **Performance pass (finding 5).** Add `tasksFor()`, stop calling
   `renderWorkCenter()` per keystroke, and cache the work groups. Check it with
   the golden tests (the output must not change) and the benchmark below.
   Expected result: load about 5 to 10× fewer task computations, and search
   with the Work Center open back to 20 to 30 ms per keystroke at 2,800 records.
3. **Make the benchmark permanent.** Extend `tools/benchmark_dashboard.cjs` with
   Land Use data, the Work Center open, and the late-arriving-report case, and
   record a baseline in `docs/`, so every future PR can show its performance
   effect. (The script I used for this review is in the scratchpad and can be
   moved into `tools/`.)
4. **Targeted row updates.** Re-render only the affected report's rows when a
   report arrives (finding 1, option 1), plus on-screen-only or paged rendering
   for the list. This is the structural fix that gets ready for the full Land
   Use dataset.
5. **Property and fuzz tests for the parsers** (`parseDate`, `workflowTime`,
   `fmtAddress`, `luStreet`, `formatBalance`, `landUseCategory`, the three XML
   parsers) using Node's built-in runner and random synthetic inputs. This is
   cheap to run for a long time and good at finding edge cases like findings 4
   and 6.
6. **Land Use status-rule check.** Once you can export a real report, run it
   through `landUseCategory` locally on your machine (never commit it). I can
   write a script that prints only the distinct status strings and what each
   one maps to, with no names or addresses, for you to approve.
7. **Readability refactor of `65` to `67-work-*.js`.** Break up the one-line
   functions and add the comments explaining why, behind golden tests.
8. **Accessibility audit.** Run axe-core (dev-only, through the locked
   Playwright tooling) over each view and the drawer, and fix any contrast or
   ARIA problems.
9. **A second independent review.** A fresh agent reviews at a high effort level
   with only this file as context, to catch what this pass missed.

Recommended order: **2 → 1 → 3 → 4**. Item 2 is low-risk and makes everything
after it faster to test; item 4 is the most important structural change.
