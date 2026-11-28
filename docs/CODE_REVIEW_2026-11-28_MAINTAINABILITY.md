# Permit Review Dashboard: Full Bug Check and Maintainability Index (v5.54)

**Date:** 2026-11-28 · **Commit reviewed:** `3f3109e` (main, v5.54), the same
code as the 2026-11-27 review.
**Scope:** every runtime and tooling source file: 22 JavaScript partials in
`src/js/`, `serve_dashboard.py`, `launch_app.py`, `install_dashboard.py`,
`Permit_Dashboard.pyw`, and `tools/*.py`. This pass read the files the first
review had only skimmed: `57-reports`, `75-drawer`, `90-metrics`, the second
half of `A0-event-wiring`, `B0-theme`, `C0-status-overlay`, the rest of
`D0-init`, `56-land-use`, and the email templates in `10-config`.
**Method:** I read every file line by line. Each suspected bug was reproduced
in the Node test harness or in headless Chromium with synthetic data. No city
system was contacted.

This document supersedes the summary table in `CODE_REVIEW_2026-11-27.md`.
That file still holds the full write-ups for findings 1 to 12.

---

## Part 1: Bugs

### All findings (old and new)

| # | Severity | Status | Where | Finding |
|---|---|---|---|---|
| 1 | Medium | Verified | `57-reports.js:91`, `70-rendering.js:437` | A late report rebuilds the whole list and wipes expanded tasks, open contact panels and template choices |
| 2 | Medium | Verified | `70-rendering.js:912` | Search does not find the status text shown on screen ("Revisions Needed") |
| 3 | Medium | Verified | `35-review-tasks.js:70`, `70-rendering.js:398` | Closed Land Use records are counted in the cards, metrics and header but hidden from the list |
| 4 | Medium | Verified | `10-config.js:178` | "Plans Not Received" is classed as "Revision Received" |
| 5 | Medium (grows with data) | Verified | several | Task lists are recomputed about 18× per load; with the Work Center open, every keystroke is about 20× slower |
| **13** | **Medium** | **Verified** | `D0-init.js:254-276`, `57-reports.js:111-128` | **A failed file drop during a load throws away the report that loaded successfully and leaves the app stuck** |
| **14** | **Low** | **Verified** | `75-drawer.js:92`, `A0-event-wiring.js:169` | **The drawer's "Copy address" button turns into the address after one click** |
| **15** | **Low** | **Verified** | `90-metrics.js:247-276` | **Metrics "jump to permit" does nothing under the My queue, Unassigned or Land Use task-type filters** |
| **16** | **Low** | Code-read | `C0-status-overlay.js:137-155` | **Help text points users to a "black Command Prompt window" the desktop app does not have** |
| 6 | Low | Verified | `56-land-use.js:29` | An address with no ZIP keeps ", MADISON, WI" |
| 7 | Low | Code-read | `65-work-center.js:242`, `66-work-tools.js:40` | "30-day test window" text is hard-coded |
| 8 | Low | Code-read | `66-work-tools.js:83-89` | Backup restore replaces the specific error with a generic one |
| 9 | Low | Code-read | `65-work-center.js:174`, `66-work-tools.js:41` | Two timestamps use the PC's time zone, not Central |
| 10 | Low | Code-read | `template.html:26-28` | No "Open the Land Use report" link on the recovery screen |
| 11 | Low | Code-read | `D0-init.js:229` | The support summary says "report server" for Land Use data read from the database |
| **17** | Nit | Code-read | `56-land-use.js:157` | `"LM Agency Verification"` is hard-coded and case-sensitive; everywhere else uses `CONFIG.LAND_USE.AGENCY_PARENT_TASK` and `collapse()` |
| **18** | Nit | Code-read | `10-config.js` (`historic_instructions.subjectFn`) | An empty address gives the subject `"ID -  - Historic or Landmark…"` |
| **19** | Nit | Code-read | `A0-event-wiring.js:324-334` | `asciiFold` deletes accented letters ("Müller" becomes "Mller") instead of transliterating them |
| **20** | Nit | Code-read | `10-config.js:12`, `serve_dashboard.py:272` | The browser's Land Use timeout (310 s) is only 10 s longer than the server's worst-case budget (300 s) |
| **21** | Nit | Code-read | `B0-theme.js:18-19` | A saved theme value is used without checking it is "light" or "dark" |
| 12 | Nit | Code-read | `serve_dashboard.py:1367`, `:1073` | The `--diagnose` help text and the `/ping` log filter |

New in this pass: **13 to 21** (bold). No security issue was found. As in the
first review, every `innerHTML` write was checked for escaping, along with the
Accela host guard, the mailto builder, loopback binding and the SQL path.

### New findings in detail

#### 13. A failed file drop during a load throws away the successful report (Medium, Verified)

**Where:** `D0-init.js:254-276` (`handleFiles`), `57-reports.js:111-128`
(`loadReports`), and `D0-init.js:471-489` (`loadData`).

**Cause:** every load takes a number from the shared `_loadSeq` counter.
Dropping or choosing a file bumps the counter, so any server fetch still
running is treated as superseded. Its result is silently ignored, and its
`provider.loading = true` is never cleared. Only `commitFileReports` resets
`loading`, and it runs only when the file is valid. When the file is bad,
nothing resets it.

**Reproduction (headless Chromium):** the main report is answered after 3 s;
a sign-in HTML page is dropped as a file at 0.3 s. Result 4.5 s later: the
error overlay says "Could not read the report data", 0 rows are shown,
`REPORT_SOURCES.main.loading === true` and `snapshot === null`. A good report
arrived and was thrown away.

**Variant:** a *valid* file for only one report (say, Historic) also discards
the in-flight server fetch of the other reports. They show "Unavailable" with
no reason.

**User impact:** staff often drop a file because the first load is slow.
Doing that with the wrong file leaves them on an error screen even though the
server succeeded, and the badges stay on "Loading…" until they click Refresh.

**Fix:** give each provider its own sequence number (for example
`provider.seq`). A file load bumps only the providers it actually replaces,
and only once the file has parsed. In `handleFiles`'s `.catch`, leave the
server providers alone. Add a browser smoke scenario for "bad file during a
slow load".

#### 14. The drawer's "Copy address" button turns into the address (Low, Verified)

**Where:** `75-drawer.js:92` gives the drawer button `class="addr"` and
`data-copy="<address>"`. `recordClick` (`A0-event-wiring.js:158-170`) treats
every `.addr` as the row's address button and calls
`flashCopied(copyBtn, esc(copyText))`. That stores the *address* as the label
to restore.

**Reproduction:** open Full details, click "Copy address", wait 1.2 s. The
button reads `"100 EXAMPLE ST"` instead of "Copy address".

**Fix:** call `flashCopied(copyBtn)` with no second argument (it then saves
the current `innerHTML`). That is also correct for the row button. Or give the
drawer button its own class.

#### 15. "Jump to permit" from Metrics can silently do nothing (Low, Verified)

**Where:** `90-metrics.js:259-265` (`jumpToRecord`). The Metrics drill-down
lists every reviewer's permits, but the jump clears only search, status,
sub-status, reviewer and group filters. It does not reset **Queue**
(My queue, Unassigned, Overdue, Applicant, Ready) or the **Land Use task
type**. If either one hides the record, the function returns at line 270
without any feedback.

**Reproduction:** with Queue = My queue for "Reviewer A", jumping to a
Reviewer B permit leaves it hidden, and focus does not move.

**Fix:** use `removeFilter(null)` (it resets everything, including the queue
and task type). If the record is still hidden, for example a closed Land Use
record (see finding 3), show a short message instead of doing nothing.

#### 16. The help text describes the old console launcher (Low)

**Where:** `C0-status-overlay.js:153-155`: *"The black Command Prompt window
that started the dashboard also logs what went wrong."* The desktop app runs
under `pythonw`, which has no console (AGENTS.md rule 10). Its log is in
`logs/permit_dashboard.log` (or `PERMIT_DASH_LOG_DIR`, `serve_dashboard.py:1162`).
**Fix:** point to the log file, or to the `--diagnose` report.

#### 17 to 21. Nits

- **17:** `56-land-use.js:157` builds the label with
  `parent === "LM Agency Verification"`. Use
  `collapse(parent) === collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK)` so that
  renaming the task in config also updates the labels.
- **18:** the Historic template subject: write
  `p.record_id + (p.address ? " - " + p.address : "") + " - …"`.
- **19:** in `asciiFold`, run `.normalize("NFD").replace(/[̀-ͯ]/g, "")`
  before the final strip, so "José" becomes "Jose" rather than "Jos".
  Descriptions and addresses can contain accented letters.
- **20:** set `LAND_USE_REPORT_TIMEOUT_MS` from the server budget with a wider
  margin (for example 330 s), or have `/version` report the budget, so a slow
  database fallback is not cut off by the browser first.
- **21:** in `setupTheme`, ignore any saved value other than `"light"` or `"dark"`.

### Findings 1 to 12

These are unchanged. See `CODE_REVIEW_2026-11-27.md` for the reproduction and
fix of each.

---

## Part 2: Maintainability Index

### How it was measured

- **Formula:** the Visual Studio (normalized 0 to 100) Maintainability Index,
  computed **per function**:
  `MI = max(0, (171 − 5.2·ln(Halstead Volume) − 0.23·Cyclomatic − 16.2·ln(SLOC)) × 100 / 171)`.
  Microsoft's bands: **20 to 100 green** (maintainable), **10 to 19 yellow**,
  **0 to 9 red**.
- **Tools** (dev-only, installed in a scratch area, not added to the repo):
  `radon 6` for Python, `typhonjs-escomplex 0.1` for JavaScript, and `jscpd 4`
  for duplication.
- **Why per function:** whole-file MI punishes size more than complexity.
  `serve_dashboard.py` scores **0** as a single 1,467-line file, yet its 44
  functions average **58**. Radon's own file-level score, which includes a
  comment bonus, is also reported below for reference.
- **Known blind spot:** MI counts lines, so cramming code onto fewer lines
  *raises* it. Modules `65` to `67` have 3 statements per line and lines up to
  1,083 characters, so their MI looks better than they read. The scorecard in
  Part 3 corrects for this.

### Headline numbers

| | Python | JavaScript | Whole program |
|---|---|---|---|
| Functions measured | 134 | 296 (named) | 430 |
| Function SLOC | 1,820 | 4,825 | 6,645 |
| **SLOC-weighted mean MI** | **59.5** | **48.9** | **51.8** |
| Median MI | 72.4 | 62.0 | — |
| Functions green (≥ 20) | 134 (100%) | 296 (100%) | **100%** |
| Functions 20 to 39 (green, weakest) | 3 | 19 | 22 (5%) |
| Functions yellow or red (< 20) | 0 | 0 | **0** |
| Mean cyclomatic complexity | 4.51 | 5.09 | — |
| Functions with CC > 10 / CC > 20 | 13 / 3 | 36 / 6 | 49 / 9 |
| Comment lines ÷ code lines | 28% | 29% | 29% |
| Duplicated code (jscpd, ≥ 50 tokens) | — | — | **0.3%** (3 clones, 25 lines) |

**Index score: 51.8 / 100 (Visual Studio scale): green, "maintainable."**
No function falls into Microsoft's yellow or red bands.

### By file: JavaScript (`src/js`)

`Fn MI` is the SLOC-weighted mean over the file's named functions. `Min` is
its weakest function. `Cmt%` is comment lines as a share of non-blank lines.
`Max line` is the longest line in characters.

| File | Code lines | Cmt% | Fns | Fn MI | Min | Fns < 40 | Max line | Notes |
|---|---|---|---|---|---|---|---|---|
| 10-config | 272 | 51 | 2 | 77.5 | 74.0 | 0 | 338 | Mostly data; excellent comments |
| 15-review-types | 107 | 43 | 9 | 64.7 | 57.3 | 0 | 110 | |
| 20-helpers | 243 | 27 | 30 | 58.2 | 46.9 | 0 | 109 | `workflowTime` CC 17 |
| 30-permit-model | 163 | 23 | 14 | 50.0 | 33.6 | 1 | 102 | `mergeRow` CC 20 |
| 35-review-tasks | 126 | 9 | 11 | 59.2 | 49.5 | 0 | 117 | |
| 40-accela | 101 | 36 | 8 | 54.7 | 48.4 | 0 | 98 | |
| 50-xml-ingest | 94 | 22 | 5 | 51.7 | 47.1 | 0 | 138 | |
| 55-historic | 223 | 29 | 17 | 51.5 | 35.8 | 1 | 110 | `mergeHistoricRow` |
| 56-land-use | 205 | 20 | 16 | 50.5 | 35.6 | 1 | 155 | `mergeLandUseRow` CC 19 |
| 57-reports | 240 | 13 | 16 | 52.3 | 37.4 | 1 | 158 | `reportFreshness` CC 31 (highest in program) |
| 60-state | 6 | 33 | 0 | — | — | 0 | 79 | |
| 65-work-center | 287 | **3** | 21 | 53.9 | 38.3 | 1 | **1,083** | 3.0 statements per line; 34 lines > 160 chars |
| 66-work-tools | 101 | **4** | 11 | 57.7 | 48.4 | 0 | **566** | 2.9 statements per line; 19 long lines |
| 67-work-quality | 51 | **6** | 5 | 53.7 | 47.8 | 0 | **736** | 3.0 statements per line; one callback CC 29 |
| 70-rendering | 693 | 21 | 41 | 48.7 | 35.0 | 4 | 191 | Largest file; `renderTrackBlock` CC 26 |
| 75-drawer | 166 | 21 | 12 | 49.1 | 38.2 | 1 | 182 | `drawerTaskHtml` CC 22 |
| 80-filtering | 375 | 18 | 19 | **43.1** | **23.7** | 1 | 159 | `apply()` CC 29, 146 lines (lowest MI in program) |
| 90-metrics | 340 | 19 | 15 | 44.0 | 33.2 | 3 | 109 | `metricsHtml`, `fitTrackColumns` |
| A0-event-wiring | 369 | 20 | 13 | **39.8** | 25.8 | 3 | 142 | `recordClick` CC 30, 122 lines |
| B0-theme | 40 | 15 | 4 | 58.3 | 52.6 | 0 | 202 | |
| C0-status-overlay | 136 | 9 | 6 | 46.8 | 38.7 | 1 | 242 | `showStatusError` CC 17 |
| D0-init | 397 | 18 | 21 | 44.1 | 27.6 | 1 | 232 | `init()` 163 lines |

### By file: Python

| File | SLOC | Comment lines | Radon file MI (with comment bonus) | Fn MI (weighted) | Weakest function (MI, CC, SLOC) |
|---|---|---|---|---|---|
| serve_dashboard.py | 993 | 308 | 18.0 (B) | 57.9 | `main` 36.5, CC 20, 98 · `_run_powershell_sql` 43.7 · `collect_diagnostics` 48.3, CC 22 |
| launch_app.py | 421 | 136 | 31.1 (A) | 63.9 | `run_app` 49.0 |
| install_dashboard.py | 264 | 58 | 43.9 (A) | 58.5 | `main` 47.7 |
| Permit_Dashboard.pyw | 66 | 15 | — | 63.4 | `main` 56.7 |
| tools/build_dashboard.py | 43 | 17 | 78.7 (A) | 68.7 | `main` 61.4 |
| tools/make_icon.py | 236 | 43 | 33.4 (A) | 47.8 | `read_png` 35.8, CC 27 · `cut_out_background` 39.0, CC 22 |
| tools/make_release.py | 71 | 22 | 71.8 (A) | 73.5 | `main` 64.2 |
| tools/make_update_package.py | 103 | 21 | 60.5 (A) | 56.4 | `build` 48.7 |
| tools/publish_release.py | 96 | 30 | 64.2 (A) | 66.4 | `main` 56.4 |
| tools/stage_deployment.py | 67 | 17 | 66.3 (A) | 70.3 | `main` 63.5 |

`serve_dashboard.py` is the only file below radon's A band. That comes from
its size (it is the server, the PowerShell bridge, the SQL fallback and
`--diagnose` in one module), not from any single tangled function.

### The 12 weakest functions (refactoring candidates)

| Rank | Function | MI | CC | Lines | Why it scores low |
|---|---|---|---|---|---|
| 1 | `apply` (80-filtering:45) | 23.7 | 29 | 146 | Runs filtering, counts, the empty-state text and the view-switch side effects together |
| 2 | `recordClick` (A0:109) | 25.8 | 30 | 122 | One click handler for 10 kinds of button |
| 3 | `init` (D0:45) | 27.6 | 5 | 163 | Long but simple: event wiring |
| 4 | `metricsHtml` (90:72) | 33.2 | 11 | 89 | HTML string building |
| 5 | `mergeRow` (30:142) | 33.6 | 20 | 71 | Per-column ingest |
| 6 | `sendSelectedEmails` (A0:406) | 34.0 | 15 | 82 | Selection, template choice and launch |
| 7 | `recordFilterState` (70:457) | 35.0 | 23 | 62 | Per-track special cases |
| 8 | `mergeLandUseRow` (56:134) | 35.6 | 19 | 53 | |
| 9 | `read_png` (make_icon.py) | 35.8 | 27 | 58 | A PNG decoder (dev tool only) |
| 10 | `mergeHistoricRow` (55:44) | 35.8 | 16 | 57 | |
| 11 | `main` (serve_dashboard.py) | 36.5 | 20 | 98 | Argument handling and modes |
| 12 | `renderTrackBlock` (70:713) | 36.5 | 26 | 52 | 13 parameters |

The anonymous callbacks the table omits are worth noting too. The
`workQualityIssues` per-task callback (67) has CC 29, and the per-row callback
inside `apply` (80) has CC 25.

---

## Part 3: Maintainability scorecard (composite)

MI measures code-level complexity only. This scorecard adds the other things
that decide how easy the program is to change safely. The weights and
sub-scores are my judgment, based on the measurements above.

| Dimension | Weight | Score | Evidence |
|---|---|---|---|
| Code-level MI | 25% | 85 | All 430 functions green; weighted mean 51.8; median 62 (JS) and 72 (Python) |
| Complexity distribution | 15% | 75 | Mean CC about 5; 49 functions over 10; 9 over 20 (max 31) |
| Duplication | 10% | 98 | 0.3% duplicated lines |
| Comments and documentation | 10% | 85 | 29% comment ratio, "why" comments citing real incidents, AGENTS.md, README, deployment docs. **But `65` to `67` have 3 to 6%** |
| Tests and verification | 15% | 92 | 200 Python tests, 158 JS tests, golden render tests, about 60 browser smoke scenarios, Windows and Ubuntu CI, invariant tests that enforce the architecture rules |
| Modularity and coupling | 10% | 60 | 22 partials share one scope: 285 top-level functions, 72 top-level variables (24 of them mutable `_private` state), UI state kept on DOM nodes, and record-inclusion rules duplicated across modules (finding 3) |
| Readability and consistency | 10% | 70 | ES5 style is enforced by tests and the rest of the codebase is consistent. `65` to `67` average 3 statements per line with lines up to 1,083 characters |
| File size hotspots | 5% | 75 | `70-rendering.js` (941 lines), `serve_dashboard.py` (1,467 lines) |
| **Weighted total** | 100% | **81 / 100** | **Grade: B+ (good)** |

### What would raise the score

| Change | Dimension it lifts | Estimated effect |
|---|---|---|
| Reformat and comment `65` to `67-work-*.js` (pure formatting, guarded by golden tests) | Readability, comments | +3 to +4 |
| Split `apply()` into filter, count and view-switch steps; split `recordClick` into a lookup table of small handlers | Complexity, MI | +2 |
| One `recordCounts(p)` / `tasksFor(p, track)` used everywhere (fixes findings 3 and 5) | Coupling | +2 |
| Move the PowerShell and SQL bridge and `--diagnose` out of `serve_dashboard.py` into a module that ships with it (must be added to `VERSION_FILES`) | File size, MI | +1 |
| Keep UI state (expanded tasks, open panel) in `STATE`, not on DOM nodes (fixes finding 1) | Coupling | +1 |

With these done, the composite would be about **89 to 90 (A−)**. None of them
needs new runtime dependencies or a build step, so they stay within AGENTS.md.

---

## Reproducing the numbers

The scripts are in the session scratchpad and are not part of the repo. They
use dev-only packages that must not be added to the runtime:

```bash
pip install radon        # in a throwaway venv
radon mi -s serve_dashboard.py launch_app.py install_dashboard.py tools/*.py
radon cc -s -n C serve_dashboard.py launch_app.py install_dashboard.py tools/*.py
npx jscpd@4.0.5 --min-tokens 50 src/js serve_dashboard.py launch_app.py install_dashboard.py tools/*.py
```

The JavaScript per-function MI used `typhonjs-escomplex@0.1.0` on each
`src/js` partial and the formula above. If you want this tracked over time, I
can add it as a dev-only report under `tools/`.

---

## Part 5: The remaining steps (v5.59)

Behaviour is again unchanged: the golden render output is identical; 179 JS tests, all Python tests (plus 4 new ones) and 70/70 browser scenarios pass; the `.ico` rebuilds byte-for-byte; and the refactored icon functions give identical output on the real artwork and on a synthetic image.

### What was done

1. **Largest dashboard files split by responsibility.** The build concatenates partials, so this needed no tooling change.
   - `65-work-center.js` (954 lines) is now the model, at 413 lines, plus a new `68-work-render.js` that draws the panel and wires it.
   - `70-rendering.js` (950 lines) is now the rows, at 634 lines, plus a new `71-saved-filters.js` and `72-contacts.js`.
   - Each new file opens with a banner saying what it owns. AGENTS.md and docs/ARCHITECTURE.md list them.
2. **Server split.**
   - **What moved:** the fixed text the server runs (`LAND_USE_SQL`, both PowerShell scripts) and the error-page reason parser moved into a new `report_scripts.py`. `serve_dashboard.py` went from 1,490 lines to 1,174.
   - **How it ships:** the new file is in `VERSION_FILES`, so every install and update copies it.
   - **Why tests and installs are unaffected:** the server keeps the same names (`sd.LAND_USE_SQL`, `sd._PS_SQL_SCRIPT`, `sd.report_server_reason`), so no test's mocks had to change. It deliberately was not added to the launcher's `REQUIRED_FILES`, because that check also applies to versions already installed, and would make v5.58 and older look invalid (breaking rollback).
   - **Damaged installs:** if the file is ever missing, `launch_app.py` now shows a "run Install_Dashboard.bat again" dialog instead of failing silently under `pythonw`.
   - **New tests:** `tests/test_report_scripts.py` checks that the module holds only fixed text (imports only `re`; no `open`, `exec` or `eval`) and that the server runs exactly that text, and it exercises the damaged-copy dialog.
3. **The last long or complex functions split:**
   - Work Center wiring: the `WORK_ACTIONS` table plus `saveWorkPersonal`, `clearWorkPersonal` and the import/export handlers.
   - `workLoad` and `workCommit`.
   - `recordFilterState`, through `readyAwareFilter`.
   - The Land Use data checks, through `checkMissingFlags`.
   - The icon tool's PNG decoder and background cut-out.
   - Unit tests were added for the extracted pure helpers.
4. **Comments in the My work & team code.** Comments in files 62–68 now explain the storage merge and its base, queue rules, change tracking, drafts, restores and data checks. The comment ratio rose from 3–10% per file to 10–22%, 13% across those files; JavaScript overall is 21.8%.

### Updated numbers

| Measure | v5.54 | v5.58 | v5.59 |
|---|---|---|---|
| Functions measured | 430 | 498 | 521 |
| **SLOC-weighted mean MI** | **51.8** | **52.8** | **53.8** |
| Python / JavaScript weighted mean | 59.5 / 48.9 | 60.9 / 50.4 | 61.9 / 51.4 |
| Functions MI ≥ 40 | 95% | 96% | 97% |
| Weakest runtime JS function | 23.7 | 34.1 | 35.6 (`mergeLandUseRow`) |
| Weakest Python function | 35.8 | 35.8 | 43.7 (`_run_powershell_sql`) |
| Functions with CC > 20 | 9 | 4 | **0** |
| Mean CC (Python / JS) | 4.51 / 5.09 | 4.30 / 4.70 | 4.16 / 4.59 |
| Duplicated code | 0.3% | 0.21% | 0.18% |
| Largest dashboard partial | 941 | 954 | 648 |
| `serve_dashboard.py` lines / radon file MI | 1,467 / 18.0 (B) | 1,490 / 19.7 (A) | 1,174 / 23.3 (A) |

### Updated scorecard

| Dimension | Weight | v5.54 | v5.58 | v5.59 | Evidence |
|---|---|---|---|---|---|
| Code-level MI | 25% | 85 | 88 | 90 | Mean 53.8; 97% of functions at 40 or above; none below 35 |
| Complexity distribution | 15% | 75 | 82 | 90 | No function above CC 20; mean CC about 4.4 |
| Duplication | 10% | 98 | 98 | 98 | 0.18% |
| Comments and documentation | 10% | 85 | 88 | 92 | 21.8% overall; every file has an ownership banner; docs updated |
| Tests and verification | 15% | 92 | 93 | 95 | 179 JS and 205 Python tests, 70 browser scenarios, Windows CI, a damaged-install test |
| Modularity and coupling | 10% | 60 | 66 | 72 | Server logic separated from the text it runs; partials split by responsibility. **Still one shared JS scope** |
| Readability and consistency | 10% | 70 | 82 | 86 | Consistent style; small named handlers instead of long anonymous ones |
| File size hotspots | 5% | 75 | 72 | 85 | No partial over 650 lines; server down by 300 lines |
| **Weighted total** | | **81** | **85** | **89 (A−)** | |

### Why 89 and not 90

Every step planned in Part 4 is done, and the score is **89**. The one dimension still well behind is **modularity and coupling (72)**. All 29 JavaScript partials share a single scope, with 364 top-level functions and 82 top-level variables (24 of them mutable `_private` state), and any partial can call or change any other. That is a deliberate constraint of AGENTS.md (one inline script, no modules, no bundler), so lifting this score means a design change, not more refactoring.

The option that stays within the rules would wrap each area (Work Center, reports, filters) in a single namespace object with an explicit public surface. It would touch nearly every file and the test harness's `EXPORTS`. I don't recommend it just to gain one point: the risk to a working staff tool outweighs the benefit, and the current structure is well covered by tests. If you want it anyway, it should be a planned change of its own, tested on a city PC.
