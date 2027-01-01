# Release acceptance

`main` is the default and release branch (verified in repository metadata). The legacy `claude/nifty-cerf-lidff2` branch remains for existing links/checkouts and receives push checks. New development and release artifacts use main. Do not ship a feature-branch or untested checkout to staff.

## Automated release gate

Every pull request runs Python 3.14 on Windows and Ubuntu, JavaScript unit and
golden tests, source/build consistency, syntax and lint, and the Chromium
synthetic-report suite. Pushes to either supported branch also run checks.
Only a successful push to main produces the staff deployment artifact, after
both the unit matrix and browser job succeed. The packaging test verifies the
archive contains exactly the release files (program, installer and launcher),
has no developer tooling, lists the update files in `RELEASE_FILES.txt`, and
preserves Windows line endings. Windows CI also creates a real desktop
shortcut and reads it back through the Windows shortcut API.

The connected GitHub integration could not inspect branch protection
(`Resource not accessible by integration`). GitHub also reports that rulesets
for this private repository require a plan upgrade. This work does not claim
to enable repository-enforced protection. Check all PR jobs and the current
head before merging; the implementation PRs followed this process.

## Repeat for each release

Record the date, version, commit, account role, test environment and result
(pass, fail, blocked or no suitable case). Keep case details on the city
workstation. Use a fresh copy of this list for each candidate.

### Automated checks

- [ ] Verify the tested commit matches the PR and the base is current. Check
  both OS jobs and all browser groups including Edge. Check the source
  manifest, rebuilt page, manual, developer kit and release archive.
- [ ] Run the synthetic list checks in [performance.test.js](../tests/js/performance.test.js),
  [issuance.cjs](../tools/smoke/issuance.cjs) and [sources.cjs](../tools/smoke/sources.cjs).
  Check delayed replies, file replacement, failed requests, identical reports
  and opened batches. Print and Copy list must include all matching rows.

### City pilot before distribution

- [ ] With an authorized account, follow the [SQL audit steps](SQL_DEVELOPMENT_LOOP.md).
  Keep the baseline locally. Compare three slowest SQL and end-to-end times
  against Support details. Ask the DBA for plans only for repeatable SQL delays.
- [ ] Use **Refresh one source** on a long list with search and filters on.
  Confirm time, source, row count, badge and changed records. Open another
  batch, then check the record in view, keyboard focus, comments and contact
  selections after a refresh. Confirm failure and recovery using synthetic
  files or a test environment. Never issue from incomplete information.
- [ ] Check each Online Permits queue against Accela. Include a BLD permit
  with Historic only, a non-BLD record and permits also under Building Code,
  Zoning and Sign/Letter. Check counts and the exclusion rules after refresh.
- [ ] Clear the optional permit number and turn off names in **Report a problem**.
  Reopen it. Confirm the preview and copied text match without sending a draft.
- [ ] Repeat role-sensitive checks with a second authorized account. Record
  unresolved items, a rollback version and the release decision. Keep pending
  city and DBA checks separate from CI. My work & team acceptance stays deferred.

## City Windows acceptance before distributing a release

These steps require an authorized staff account and city network/VPN. Automated
tests mock upstream requests and cannot establish real integration behavior.
Record the release version, date, tester and result below for each deployment.
Use [ACCEPTANCE_RECORD_TEMPLATE.md](ACCEPTANCE_RECORD_TEMPLATE.md) to record
each integration separately. Run the release's `--diagnose` command and retain
its privacy-safe output locally with that record; do not commit staff reports.

1. Download the main push's staff deployment artifact and extract it into a
   fresh user-writable directory. Keep the files together.
2. With Python 3.14+ installed, double-click Start_Dashboard.bat. Confirm the
   local page opens, displays the expected server version, and requires no
   administrator rights or firewall changes. Close/reopen to check startup
   and the already-running guidance.
3. On the city network/VPN, load the report using the staff member's normal
   Windows account. Compare representative permit IDs, track statuses,
   reviewer assignments and counts with the active workflow report. Include
   two same-day status updates if that data is available.
4. Check Building, Zoning, Sign and Historic views; categories and subcategories;
   reviewer filters; search; save/reopen; refresh preservation; and a metrics
   drill-down. Inactive-only permits should be excluded, with an exclusion
   count. Metrics include all active permits in the selected review type.
5. Temporarily disconnect the city network/VPN and refresh. Last-good data
   should remain with a stale notice. Reconnect and retry. Also load a manually
   downloaded report XML, confirming the file-source label and recovery.
6. Use keyboard Tab/Shift+Tab/Enter/Space and Escape through filters, contact
   panels, copy actions, metrics and recovery. Confirm focus returns to its
   trigger. Check at the staff member's usual zoom and in light/dark themes.
7. On a synthetic record or authorized test permit, verify Accela navigation,
   clipboard copying and Outlook draft composition without sending mail.
   Confirm the expected record/recipient is selected. These external
   application behaviors are not established by the Linux browser suite.
8. If Task Scheduler is used, verify its existing Run_Service.bat setup and
   log rotation. Use Support details to record version, load step and counts.
9. **Desktop app** (see [DESKTOP_APP.md](DESKTOP_APP.md)). On a clean user
   profile, double-click Install_Dashboard.bat. Confirm: it needs no
   administrator rights; a "Permit Review Dashboard" shortcut appears on the
   desktop (check a OneDrive-redirected desktop too) and in the Start menu;
   double-clicking it opens the dashboard in its own window with **no black
   command window at any point, including during Refresh**; the window has
   no tabs or address bar and shows the icon; saved filters and theme persist
   after closing and reopening; closing the window ends the program (no
   python process left in Task Manager); clicking the shortcut twice opens a
   second window on the same program, and closing both ends it.
10. **Updates.** (`tools/stage_deployment.py` builds the package and a ready
    `TESTER_CHECKLIST.txt` covering this and step 9.) With the update folder set, publish a newer test version
    (`tools/publish_release.py`), open the shortcut, and confirm the displayed
    server version changes without any manual copying. Disconnect from the
    share and confirm the previous version still opens. Publish an older
    version (`--rollback`) and confirm computers return to it. Confirm a
    computer without Edge falls back to the default browser. Record whether
    the city's script/application policy allowed the shortcut's launcher
    (`pyw.exe`) to run.

| Version | Date | Tester | Windows/SSRS | Accela/Outlook/clipboard | Result |
|---|---|---|---|---|---|
| 5.14 | Pending city-machine acceptance | — | Not manually verified | Not manually verified | Automated checks only |

## Current development release acceptance (5.37)

Before distribution, also verify:

- Load Building/Zoning/Sign while Historic is slow/unavailable, and load Historic while the main source fails. Check each view's source time and stale/error notice. Load downloaded main and Historic XML together and separately.
- Compare both Historic tasks, missing-date age fallback, secondary-task category counts and completed-review blockers against the report. Have the report owner verify the named-column mapping before switching export layouts.
- Save different queues for Building, Zoning, Sign and Historic; switch and reopen. Select the reviewer name explicitly for My review queue, and check Unassigned/Overdue/Waiting on Applicant. Reviewer/category criteria must match the same task.
- Leave the window overnight or return the next working day. Ages should advance while report load timestamps stay unchanged. Open contact controls, generate a draft without sending, then change department and verify the offered template scope.
- Rerun the current installer once to update the stable bootstrap. With two windows open, perform an update/cleanup and confirm the active release remains intact. Verify a damaged current version falls back to a complete version. Close pre-5.33 windows before manually deleting legacy releases.

| Version | Date | Tester | Windows/SSRS | Accela/Outlook/clipboard | Result |
|---|---|---|---|---|---|
| 5.37 | Pending city-machine acceptance | — | Not manually verified | Not manually verified | Automated checks only |

## Display release acceptance (5.38-5.42)

Before distribution, also verify on a city machine, in the desktop app window:

- Switch Compact / Comfortable; close and reopen the app and confirm the
  choice is kept. Read a few rows aloud against the report: urgency words
  ("Overdue · N business days"), "Since intake / Since status" dates and the
  age chip's tooltip limit should match the business-day rules in use.
- Open Filters, pick a reviewer and a district, remove one chip, then use
  Clear filters (department kept) and Reset (back to the first view). Save
  filters per department and reopen.
- With the VPN off, refresh: the report badges should show "Refresh failed",
  the Building Code view a banner with the report server's reason, and the
  Historic button a warning mark only when Historic itself failed. Use the
  banner's "Load downloaded XML..." and "Recovery help". Leave the app open
  for more than four hours and confirm "Not refreshed recently".
- Open Full details on several permits (5.45: a large window over the dimmed
  dashboard; check it closes with Escape, the close button and a click on the
  dimmed edge, and that the dashboard behind cannot be clicked): from it, open Accela (it must
  reuse the one Accela window), paste the copied permit number, and generate
  an email draft without sending it. Check [contact email](#contact-email-700)
  and confirm Escape returns to the appropriate control.
- Narrow the app window below 900px and below 640px (or use 200% zoom):
  no sideways scrolling, Full details fills the window, and the filter bar
  does not cover the list. Repeat once in dark theme.

| Version | Date | Tester | Windows/SSRS | Accela/Outlook/clipboard | Result |
|---|---|---|---|---|---|
| 5.42 | Pending city-machine acceptance | — | Not manually verified | Not manually verified | Automated checks only |

## Release candidate 7.16 (plan R7)

This is the release-readiness record for the end of [the refactoring plan](reviews/REFACTORING_PLAN_7_07.md) (7.08–7.16). All of it was done with synthetic data and mocks. No city system was contacted.

### Automated (done)

| Check | Result |
|---|---|
| Windows, Ubuntu and every browser group, Edge included, on the exact pull request revision | Required before merge. The R7 pull request was merged only after all of them passed on its head revision. |
| Local run of the checks in `AGENTS.md`: build and `--check`, Python tests, inline script check, `node --test`, pyflakes, source manifest, envelope fixture and manual `--check` | Pass |
| Browser suite (`node tools/browser_smoke.cjs`), including the new over-limit scenario | Pass |
| Speed and memory at the plan's sizes, 7.08 against 7.15, median and p95 | [Documented](PERFORMANCE.md#release-verification-715--716-plan-r7). Refreshes and redraws are faster. The first search of 50,000 issued permits is +0.3 s, with +28 MB of memory. |
| Load limits at their edges (`tools/stress_limits.py`) | 18 of 18 as expected. The plan's sizes use 50–56% of the row budgets and 28–43% of the byte budgets. |
| What staff see, 7.07 against 7.15 (`tools/compare_releases.cjs`), in 8 situations: normal, empty, stale, failed, failed refresh, partly loaded, duplicated, reopened | 0 differences in 136 screen readings |
| R6 modules in every package (`source_registry.py`, `source_fallback.py`, `diagnostics.py`) | In `VERSION_FILES`, checked by `tests/test_release.py` |

Found and fixed in 7.16: an over-limit database answer showed only "HTTP 413" and "Retry". It now names the load limit and says to ask the maintainer.

### Outstanding before deployment (city workstation)

None of these can be done in the development container. Record each one separately, with date, version and pass, fail or blocked, and no record details or staff names.

1. **City SQL performance.**
   - Run `--diagnose --database` and the [SQL audit steps](SQL_DEVELOPMENT_LOOP.md) on 7.16.
   - Compare the three slowest SQL and end-to-end times with the last recorded baseline and with Support details.
   - R6 moved code but changed no query or time limit, so a change in SQL time points to the database, not the release.
2. **The update arrives whole.**
   - After updating from the previous release, confirm `versions/7.16/` holds `source_registry.py`, `source_fallback.py` and `diagnostics.py`.
   - Confirm the dashboard starts from the desktop shortcut with no console window.
3. **Connection checks read the same.**
   - Run `--diagnose` (and **Report a problem**'s connection checks) on 7.15 and 7.16 on the same computer.
   - The checks, their order and their wording should match. Only timings and the version should differ.
4. **Over-limit notice.** If a source is ever refused as over its limit, confirm the notice names the limit, and that any earlier copy stays on screen with its age.
5. **Large lists on a staff PC.**
   - Open Issued permits and Site Plan Review with today's full data.
   - Note the open, first search and refresh times from Support details (redraw step timings).
   - Compare them with the container's relative changes. A first search of Issued permits a little slower than later ones is expected.
6. **Second-account checks.** Repeat the role-sensitive checks in [Repeat for each release](#repeat-for-each-release) with a second authorized account.
7. **Staff acceptance.**
   - Staff use 7.16 for a normal working day in Building Code Review, Online Permits, Issued permits and Site Plan Review.
   - Report anything that reads or behaves differently from 7.07.
   - The automated comparison found no difference, so any report is a finding to investigate.

Rollback: 7.15 and 7.07 are both known-good earlier versions (see [Rollback](#rollback)).

## Site Plan Review (7.07)

**Pending city verification.** The previous 30-day results still apply to that scope. Use a city workstation with read access and compare against Accela without changing a record.

1. Open Site Plan and confirm the database source and load time. Check an open record older than 30 days, one on the anniversary if available, and one just outside it. Both SQL paths include the anniversary through today. Closed records stay out. Where available, repeat on the daily copy. An XML or report-server load should warn about unverified coverage.
2. Record first load and refresh time, row and record totals, skipped rows and any timeout. Have the DBA review the wider read if latency or load rises. A report owner must confirm the published report's range and child coverage separately.
3. Select LM Agency Verification with an assigned reviewer and department. Check the displayed task, date, age and copied list against the same open subtask. Save and refresh. A missing selection must still narrow the list until cleared. On a record with different parent and child dates, hide it with a search. Clear the task, staff and department filters, then clear the search. Check the date, age and copied list against the task now shown.
4. Compare progress, **Check LM workflow** and a ready example against every direct child. Confirm that an inactive unfinished child with a status, a comment or a person who acted on it blocks advancement, and that one never activated (none of these) is not counted (8.03, D-140). If no example exists, leave that check pending. Verify personal notes stay with the same record across refreshes.
5. **One agency remaining (7.21, SP2).** Choose it in Queue. For a sample record, compare in Accela that every other direct child of LM Agency Verification is complete, and that the one shown is active and unfinished, with the same staff and department. Complete or reopen nothing for the test; watch a record move to **LM ready to advance** on a later refresh when its last child is finished in normal work. A record with missing flags or an inactive unfinished child must be in **Check LM workflow** instead.
6. Record date, version, source, aggregate timings and pass, fail or unavailable by step. Do not paste record details or staff names.

## Site Plan Review acceptance (5.46; named Land Use Review until 5.60)

- In Report Builder, run "Land Use Active Workflow Tasks", export it as XML,
  and load that file with "Load XML reports". Switch to Land Use Review and
  compare a few records with the report: each record once, every task listed
  with its assigned person, department, status and date; the record's open
  date, address and contacts (Applicant, Responsible party).
- Check the status cards against what staff would expect for each status
  (the rules are provisional): In Line (not started, unassigned), Needs
  Review, Revisions Needed (waiting on the applicant), Complete.
- Department and reviewer filters, My review queue (Assigned To), Unassigned
  and Waiting on Applicant; Save my filters, close and reopen (it reopens in
  Land Use Review); Reset stays in Land Use Review.
- Open in Accela from a land use record (does it open in the default module,
  or does it need its own?), copy the record number, generate a blank email
  without sending it.
- Building Code Review is unchanged: its views, reviewer list, data notes and
  report badges do not include land use records or the Land Use report.
- Before the report is published (5.48): on an account that can read
  AccelaReporting in SSMS, Land Use Review loads by itself and its badge reads
  "... · database"; on an account that cannot, the banner says so and an
  exported XML file still loads. Confirm no console window flashes on Refresh.
- Once the report is published: Refresh data loads it without a file (the
  badge no longer says "database"), and `--diagnose` reports `ssrs_land_use`
  as passing.

| Version | Date | Tester | Windows/SSRS | Accela/Outlook/clipboard | Result |
|---|---|---|---|---|---|
| 5.46 | Pending city-machine acceptance | — | Not manually verified | Not manually verified | Automated checks only |

## Rollback

For desktop-app installs, point everyone back at an accepted version with
`python tools/publish_release.py <update folder> --rollback <version>`;
computers switch the next time the app opens. For console-mode copies:
retain the previously accepted ZIP. Stop the local server, replace its runtime
files with that ZIP, and restart; confirm the displayed server version. No
report data or schema migration is involved. Clear the saved view through
Support details if a stored preference interferes with an older release.

## Final display sweep (5.43)

Automated synthetic browser checks cover resizing an open drawer between wide and phone modes, actual review-block overflow at 900/1024px, recovery focus after a resize, fallback clipboard focus, selecting a different permit after scrolling its details, and reading/urgency text contrast in both themes. Review the quieter urgency surfaces and selected status cards at the staff member's usual density and zoom.

Before staff distribution, repeat the existing city acceptance steps, including clipboard, Accela and Outlook actions; mocked browser checks do not establish those external integrations. Also open a drawer, resize the window in both directions, and confirm keyboard focus and background scrolling behave correctly.

## Land Use fixes and display acceptance (5.49)

Verify representative incomplete, approved and negative statuses against the workflow; check two same-day updates in either input order. While the report is unpublished, confirm the report-to-database fallback can finish within its source-specific allowance without delaying other views. Automated tests use mocks and synthetic XML; live SQL permissions/response times still require city acceptance.

Check that multi-task category counts overlap as explained, primary/matching tasks remain visible, Show all is keyboard accessible, and searches reveal long comments. Every task and full comment must remain available in Full details. Check its wider review cards at desktop, tablet and phone widths.

## Open-task filters and agency readiness (5.50)

Using authorized test records, check task-only, assigned-staff-only and combined filters. Selecting Traffic Engineering and a staff member must match that person's active unfinished Traffic Engineering task, rather than another task on the same record. A prior actor must not become the current assignee on an unapproved/reopened task. See the v6.07 approval-only exception below. Check saved filters before/after refresh, reopen and section switching.

Verify a parent with two explicit completed children qualifies, while missing flags, missing children, an inactive/completed parent, a reopened child and an inactive unfinished child do not. Compare the section count, row indicator, Full details and ready queue. Use a downloaded/stale copy to confirm the qualification and verify current Accela workflow before advancing manually. No write/advance action is added by this dashboard. Ensure the published SSRS dataset includes all direct agency subtasks; its coverage must match the SQL fallback. The existing record-date window still limits which records are loaded.

## Live sources and new views (5.65-5.74; roadmap A6)

None of this was run against city systems during development. Record each
check, the date, the computer, and which Windows account, in a copy of the
[acceptance template](ACCEPTANCE_RECORD_TEMPLATE.md). Use a second staff
account for every step marked **(2nd account)**. Compare record and task
numbers, owners and statuses, not only counts.

1. **Probes.** In the installed version's folder, run
   `python serve_dashboard.py --diagnose --database` (as in
   [DESKTOP_APP](DESKTOP_APP.md)). Expect a number for every probe:
   `db_active_workflow`, `db_copy_age_hours`, `db_site_plan`,
   `db_site_plan_repeats` (information), `db_historic_live`, `db_tasks_live`,
   `db_issuance_live`, `db_issuance_fees_new`, `db_history_live`. A `!403` means the account
   needs access; note which. **(2nd account)**
2. **Every query, not only probes.** With the dashboard running, open each
   in the browser and confirm rows come back: `/ssrs.xml`, `/historic.xml`,
   `/landuse.xml`, `/db/tasks.xml`, `/db/issuance.xml`, `/db/history.xml`. **(2nd account)**
3. **Current assignment (A3).** Pick three Building and two Zoning permits,
   one recently reassigned. The row's "Assigned to" must match Accela's
   current assignee; Full details' "Last action by" the last person who
   acted. If a row says "Last action by" where Accela has an assignee, the
   task name differs: compare with `CONFIG.TASKS.TRACK_TASKS`.
4. **Historic flags (A2).** A permit with an active Landmark task beside an
   approved Local Historic task shows the active one only, and Full details
   lists the other as "Other Historic review".
5. **Site Plan task keys (B2).** If `db_site_plan_repeats` is above 0, open
   one such record: each repeated task appears once per workflow instance.
6. **Issuance (C1, trial).** For five permits at Permit Issuance, including
   one with fees assessed but not yet invoiced and one known ready: the
   view's category and reasons match Accela (balance, NEW fee items, holds,
   other open tasks). Confirm with the fee team that `NEW` means "assessed,
   not invoiced"; if not, the trial must not be used to issue.
7. **Other reviews (C2/C3, trial).** The task-type list contains only real
   review tasks; any administrative task name goes into
   `CONFIG.TASKS.NOT_OTHER`. Department and owner match Accela for five tasks.
8. **Loading (B2).** Opening the dashboard in Building Code Review makes no
   Site Plan request (the support details say "Site Plan: not loaded yet");
   opening Site Plan or My work loads it once.
9. **Freshness and timing (A4, D2).** Badges say "Updated <time> · live data"
   for live sources. Copy the support details' "Timing" lines at a quiet and
   a busy time; the server figure for each source is the one the 5 s SQL
   budget applies to. Record them in [PERFORMANCE](PERFORMANCE.md).
10. **Review history (D1, trial).** For three Building permits with a known
    history (one with two Additional Info Required cycles, one reopened after
    approval), compare Accela's workflow history with the panel's numbers by
    hand. If a resubmission is missing, add its status name to
    `CONFIG.HISTORY.RESUBMISSIONS`. Confirm the definitions with staff before
    the numbers are used.
11. **Several working days.** Repeat 3, 6 and 7 on two more days, including a
    busy period, and record any discrepancy and its explanation.

The DBA/IT items in roadmap A6 (least-privilege access, linked-server identity
mapping, source schedules, SQL transport encryption) are separate sign-offs.

## v5.75 follow-up acceptance (R1–R10)

Added after the review dated 2026-12-07 America/Chicago (2026-12-08 UTC).
These are **pending checks**, not completed results. See
[CODE_REVIEW_V5_75](reviews/CODE_REVIEW_V5_75.md) and [ROADMAP](ROADMAP.md).
Run regressions with synthetic data first; perform real workflow comparisons
on city PCs only after the related code corrections are available.

| Check | Expected result / evidence |
|---|---|
| R1: issuance data expires or refresh fails | List/cards/details/workload all qualify readiness; an old/failed/unknown-source copy never retains an unconditional Ready to issue claim. Valid refresh restores the correct category. |
| R2: only task data succeeds | Other reviews renders its own records; failed views retain scoped recovery; counts disclose missing sources. |
| R3: approved unfinished and unknown flags | Actual open/unknown/completed classifications agree in list, staff/type/department filters, My work and team counts. |
| R4: no active Historic task, inactive unfinished companion | Approved issuance context remains visible; inactive unfinished context is excluded from current workload. |
| R5: history parse error and failed refresh with old data | No stuck loading or uncaught rejection; stale notice and retry remain available; recovery succeeds without restarting. |
| R6: history transitions/scope | Approval without a resubmission event and withdrawal do not remain open waits; reopenings, future events, old companion tasks and tied events follow agreed definitions. |
| R7: one/two/one same-name Site Plan tasks | The unchanged instance keeps its observation association without false departure/new-task events. |
| R8: invalid root and incomplete row keys | Rejected before success caching; correct empty and optional-NULL responses remain usable. |
| R9: benchmark | Exactly 20 intended completed filter samples at each size; runtime/filter/search scopes and machine details reported. |
| R10: same-day assignments | Full timestamp ordering selects the intended instance regardless of source row order; concurrent ownership policy is explicit. |

Before promoting trials, record staff decisions about required reviews and
exemptions, NEW/missing fee statuses, hold severities, next-owner requirements,
the history start point and resubmission/terminal statuses. Confirm stable
staff/workflow/event identifiers and source watermark meanings with the DBA.
Use the acceptance-record template; retain sanitized evidence and the relevant
PR/release reference. The maintainer confirmed that real-workstation acceptance
still needs to be completed. Use the itemized
[staff acceptance checklist](STAFF_ACCEPTANCE_V5_75.md), SA01–SA16, for roles,
numbered steps, expected results and a copyable Pass/Fail/Blocked record.

## v5.93 staff acceptance (A6, SA01–SA16): accepted

Recorded 2026-12-08 (America/Chicago). The maintainer reported that user
testing of release 5.93 against the [staff acceptance checklist](STAFF_ACCEPTANCE_V5_75.md)
was **accepted**. The detailed per-check records (tester, accounts, records
compared) stay with the maintainer and are not committed, because they
contain staff identifiers and real permit data.

Decisions taken on that result:

- The Issuance, Other reviews and Review history trials were promoted to
  normal features in 5.94. Their rules and definitions are unchanged from
  the tested release.
- SA15 did **not** confirm the SQL server certificate, so the connection does
  not request transport encryption. That stays open as roadmap item X1.
- No other code change was required by the testing.

A later release that changes a source query, a readiness rule or the history
definitions needs its own acceptance record before it is distributed.



## v5.98–v5.99 recent PR corrections and no-review scope

Reviewed December 8, 2026. The recorded SA01–SA16 acceptance of v5.93 remains
valid for that baseline. v5.98 fixes inline concurrent-owner visibility,
source-provenance wording and the synthetic benchmark (#112).

For v5.99 the maintainer explicitly confirmed that the no-review population
includes both no Plan/Zoning Review tasks and every reported task Not Required,
and that these permits use active Permit Issuance. The expanded fixed SQL
returns the reason separately and shares its population with diagnostics.
No financial/readiness rule or live database data was changed during automated
checks; no city service was contacted.

**New-scope acceptance remains pending:** SA17 and targeted SA09 comparisons for
the expanded types/population must pass on the checked release before promotion.
Verify query execution/access and plans on SQL Server, counts and examples in
Accela, and both inclusion reasons. SQLite synthetic predicate tests establish
semantics/parity, not T-SQL execution or real source completeness. The existing
X1 trusted-certificate/encryption question remains open; this release does not
change the connection policy. See [the recent review](reviews/CODE_REVIEW_2026-12-08_RECENT_PRS.md).

## v6.05 issuance population correction: targeted acceptance pending

The v6.03–v6.04 workstation pass found non-building temporary records in both
issuance queues. The maintainer confirmed that they are outside the intended
building-permit queue. v6.05 restores the already-mapped Permitting/Building and
Permitting/Zoning source population for reviewed and no-review workflows alike;
there is no prefix-based type guess. No-review evidence does not broaden it.
The stage must be explicitly active and unfinished. Source schema 3 adds
RecordGroup, RecordType, Active and Complete, checked before browser admission.
Older issuance XML without these fields is refused with current-export guidance;
other source/file formats are unchanged. Older dashboard pages refuse the newer
server schema instead of silently using the changed population.

Synthetic predicate, probe-parity, parser and browser checks do not establish
live T-SQL performance or staff acceptance. Recheck known included BLD and
accepted Zoning cases, excluded temporary/non-building types, no-review bases,
stage completion, distinct counts and financial/hold behavior on the city PC.
The prior financial examples passed on v6.04; population/stage changes need the
targeted comparison again. N1/SA17 and X1 remain separate open gates.

## v6.06 Assignments query staging: city timing/population retest pending

The v6.04 workstation source timed out at the 90-second process budget.
v6.06 materializes selected permit facts/addresses once per distinct record
and parent names once per selected process, before projecting workflow rows.
It excludes explicitly completed tasks from current assignment work, preserves
missing completion flags as unknown, and uses one predicate for the query and
its count-only diagnostic. Schema 2 marks that semantic clarification.

The 60-second SQL and 90-second process limits are unchanged. Synthetic checks
prove predicate behavior and staging structure, not the actual city query plan,
blocking, indexes or response time. Compare known active/open and unknown-flag
cases, assignment actors, distinct process/step counts, the diagnostic count,
Other reviews and timing on the city PC. If it still times out, have the DBA
capture its plan/waits and determine the next change; do not call the timeout
resolved from a Linux/CI pass or raise the limit without evidence. My work &
team staff testing remains deferred by the maintainer.

## v6.07 approval ownership: targeted staff retest pending

Staff authorized using the status-updating person as owner of approved tasks
when no assignee is reported. This supersedes the older blanket prohibition
on actor inference only for configured approval statuses. Explicit assignees
win. Cards and details disclose “from approval”; reopened tasks never inherit
this owner. Approval actors are not assignment dates and do not establish
completion, activity, fees, holds or readiness. Retest Site Plan approved
subtasks and Building/Zoning approvals in issuance Full details against Accela.
The personal observation signature advances to 3 and rebaselines old history
without fabricated changes; personal note keys and history envelope stay stable.
Personal work/team staff acceptance is still deferred.

## v6.08 guided-pass handoff: corrected-source retests pending

The [December 8 guided pass](reviews/ACCEPTANCE_V6_03_2026-12-08.md) is finished.
v6.04 LM parent/open-subtask filtering passed. Missing ready-to-advance, hold
and unfinished-prerequisite examples remain blocked. All My work & team staff
checks are deferred. Accela navigation remains unresolved (#124), not passed
from a constructed URL or mocked browser. No additional account or S1 source
acceptance was established.

v6.08 refreshes Support details after committed lazy-source loads and qualifies
partial availability and actual source provenance. Retest it along with the
v6.05–v6.07 population, Assignments and approval-owner changes using
[NEXT_SESSION](NEXT_SESSION.md). Separate S1 verification begins with
[SQL_VERIFICATION_SESSION](archive/SQL_VERIFICATION_SESSION.md); the developer kit is
not included in the staff installer. Original accepted scope remains historical
evidence. N1 and X1 retain their separate gates in ROADMAP.

## v6.09 approval consistency and handoff

Additional active instances in Full details apply their own approval-actor
fallback with the same visible provenance; reopened instances never borrow the
primary task's actor. Site Plan data checks use the approved owner while still
reporting unfinished/unknown completion. Existing staff My work & team testing
remains deferred. Retest all targeted corrections on v6.09 using NEXT_SESSION;
the observation signature remains 3 and no new source/query scope is introduced.
The developer-only SQL kit is built separately from the staff release.

## 2026-12-09 S1 source evidence and v6.17 delta

[S1 intake/results](SQL_INTAKE_S1_ISSUED_SUMMARY.md) records maintainer
own-account acceptance on v6.13: 5,421 permits validated, displayed and compared
with Accela. A second intended staff account was not checked; DBA confirmation
of the replacement completed-task issued date remains outstanding. Trial status
is retained. X1 now has the maintainer's written risk decision for the current
internal-network/low-sensitivity scope; encryption is not claimed.

v6.17 (#139) excludes future issuance from the 90-day query/probe and corrects
record count/details/metrics/source-loading semantics. S2 live Site Plan
acceptance and the new developer kit's city GitHub/SQL/preview test remain
pending. [NEXT_SESSION](NEXT_SESSION.md) starts the no-Git kit offline; it does
not require a staff deployment. All My work & team checks remain deferred;
prior blocked examples and Accela navigation are not turned into passes.

## 2026-12-09 DEV1 city run, S2 acceptance, and v6.19/v6.20

Maintainer, city workstation, counts only (no rows, names or permit numbers
recorded). Staff app updated to v6.18 from the production update folder.

| Item | Result | Evidence |
|---|---|---|
| DEV1 kit offline check | **Pass** | v6.18 kit extracted outside the installed app; `check issued`: ok, `sql_executed: false`, query hash matches the developer build |
| DEV1 prepare from GitHub | **Pass** | City network reached GitHub; `prepare --ref main` pinned commit 60aebf8 (4 files); offline check passes on it |
| DEV1 live Issued check | **Pass** | `check issued --live`: 5,437 rows, 2.1 MB, 56 s, contract ok, no missing/unexpected columns (v6.13 acceptance: 5,421) |
| S2 live Site Plan mapping | **Pass** | `compare-site-plan --live --against copy`: 479 = 479 rows, 30 = 30 records, 0 only-in-one, 0 duplicates, no column mismatches, 0 task-order changes; spacing-only differences are the copy's single-space blank names (417 action-by, 373 assigned); 234 contact values differ in capitals only (live keeps Accela's capitals, maintainer decision); 1,179 contact values added (live shows applicant/responsible party for every record, by design); both queries under 4 s |
| S2 view on v6.18 | **Accepted** | Maintainer: Site Plan Review pulls the information correctly in the installed app |
| DEV1 preview | **Pass after fix** | 6.18 kit passed `--port` to the server (fixed in #141; `prepare` does not update the kit's own tool, so a new kit was needed). Preview then served on 8876 from the pinned commit with live sources |
| Full-load render | **Fail on 6.18, fixed in 6.19** | With every source loaded (Assignments 244,165 rows, 62.7 MB, 78 s server time, 4.4 s parse) the page showed "Could not display the report" / "Invalid string length": the list was built as one string past the browser's limit. 6.19 (#142) inserts it in 2,000-record chunks; reproduced and fixed with synthetic data. City retest pending |

v6.20 (#143, staff request): Full details opens the details window directly;
the window lists reviews in one table. City check pending.

Still open: preview checks of the Issued view on 6.19+ (saved Issued startup,
record counts, details, metrics); 6.19/6.20 city retest; S1 second-account and
DBA date confirmation; `--diagnose --database` `db_site_plan_live` was not rerun
in this session (the live comparison exercised the same query).


## 2026-12-11 Accela module own account

The maintainer confirmed that selecting Permitting in Support details and
applying/reloading the **v6.49 desktop dashboard** corrected record opening.
The earlier ordinary Edge A → Workflow → B → A sequence passed with the same
module override. These are dated own-account workstation results, independent
of synthetic tests and the later 6.51 shared-default change.

Restart persistence, cold sign-in and another intended account remain pending;
no full-view or multi-account acceptance is inferred from the brief confirmation.
No case identifiers, staff data or session contents are retained.


## 2026-12-13 final deployment review — 6.81, automated evidence only

Reviewed main 6.80 and PRs #219–#222, preserving accepted earlier source and
staff results. Version 6.81 corrects live same-site anchors, local accuracy
eligibility/history recovery, independent read channels and the earlier-day
comparison's matching and response checks. Model schemas 1/2, three-minute
transitions, fixed SQL and explicit source/profile choices are preserved.

On December 13 the maintainer confirmed that the new live-progress and earlier-day comparison views are **not yet tested on a city workstation**. The maintainer also confirmed that type-change fallback must require the same Accela parent record. This is **not a new city-workstation acceptance record**. The already recorded
first street-001 city training/activation remains evidence for that run, not
proof of a later fitted model, live-progress behavior or historical comparison.
Use the [dated deployment checklist](DEPLOYMENT_CHECKS_2026-12-14.md) and record
Pass/Fail/Blocked, particularly for the second intended account, Q-7, current
query load, same-site progress, exact/type-change/unpaired matching and rollback.
My work & team testing remains deferred. No live city service was contacted or
staff/model deployment performed during automated review.

## Contact email (7.00)

**Pending on city computers.** A manually created sample opened as an editable
HTML message in Classic Outlook. The dashboard handoff, other mail clients and
recipient handling still need checks. Use test records and authorized test
addresses. Do not send. Discard test messages and delete downloaded files.

1. From Contact and Full details, compare the suggested template with the work
   stage. Check new Intake with a positive balance, zero and missing amounts.
   Confirm Needs Information, Left at Intake and Issued permits start blank.
2. Open Historic with a long description. Select Create Email: the Outlook draft
   opens at once (7.75), without a window in between. Confirm the last line and
   link labels reach Outlook without pasting. Check the sender, that the draft is
   editable, and that a signature can be added there.
3. Tick two addresses: both are in To, once each. Choose a template with a missing
   field: the part in brackets is highlighted, and the dashboard says to fill it in.
4. Repeat with another profile and each supported Outlook version. Check
   download, read-only or missing handler recovery, and the To-only plain
   fallback. Record any unsupported combination before enabling wider use.
5. Check that desktop temporary files disappear after 15 minutes or the next
   app start after expiry. The folder is
   `%LOCALAPPDATA%\PermitReviewDashboard\EmailDrafts`. Never share the files.
   Record only date, build, client type and pass/fail by step.
