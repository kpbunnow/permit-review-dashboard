# Next workstation session

Use the no-Git developer kit. **No staff installation is needed to start.**
[ROADMAP](https://github.com/kpbunnow/permit-review-dashboard/blob/main/docs/ROADMAP.md) owns status; the [S1 intake](SQL_INTAKE_S1_ISSUED_SUMMARY.md)
preserves the maintainer's completed source acceptance and written X1 decision.
Report one item at a time: version/commit, Pass/Fail/Blocked and safe findings.

## Accela navigation after Workflow

Issue [#124](https://github.com/kpbunnow/permit-review-dashboard/issues/124)
remains open. See the [dated investigation](https://github.com/kpbunnow/permit-review-dashboard/blob/main/docs/ACCELA_NAVIGATION_REVIEW_2026-12-11.md).
The maintainer reported ordinary Edge A → B → A working, then B going blank
once A was used to navigate from Summary to Workflow and update status.
The installed version for that observation was not supplied; it is not 6.48
acceptance. Do not repeat changes to actual case status solely to test links.

Test one step at a time, using the same affected session:

The mode-only comparison is complete: `mode=tabSummary` also stayed blank
on 2026-12-11. Closing only the earlier Workflow tab also left B blank.
Console showed the record-summary GET returning HTTP 400 Bad Request, alongside
unload-policy warnings. Do not repeat those comparisons, change the default
route or disable browser protections on that basis. The supplied Workflow
source identified native module `Permitting` and record-space focus activation.
Changing only module from Enforcement to Permitting then opened the intended
record in the same affected session. Opening the ordinary Edge dashboard with
`?module=Permitting` then passed **A → Workflow → B → A**, reported 2026-12-11.
This accepts that account's existing override, not the new 6.48 desktop control.

1. In the **6.48 desktop app**, open Support details. Select Permitting under
   Accela link module, then Apply and reload. Confirm Support details says
   `Accela default link module: Permitting`. This remembers the choice in
   this app's private profile; ordinary Edge's setting does not carry over.
   Use default restores the old setting if that account is denied.
2. Open A, visit Workflow during normal authorized work, then open B and A
   again from Ready To Issue. Compare displayed permit numbers. Do not change
   real status just to test. Verify a correct record after a tab closes too.
   The 6.48 desktop checks are **pending**; the existing ordinary Edge sequence
   is already passed. A launch acknowledgement is not a rendered-record pass.
3. Close/reopen the dashboard and confirm the module persists. Separately
   verify a cold sign-in and another intended account before proposing a
   shared default change. Do not grant rights or disable browser protections.
   Only safe outcome categories and version/commit need to be returned.

Record version/commit, entry path, pass/fail and safe error categories only.
Do not send full URLs, keys, cookies, HAR exports or record content. Avoid
navigation away from unsaved work. The shared default and classic route remain
unchanged; the maintainer's
confirmed per-profile Permitting setting is the current working configuration.
Copy-number/manual Accela search remains recovery if a different account fails.

## Done on 2026-12-09

Kit offline check, `prepare` from GitHub, the live Issued check (5,437 rows) and
the live Site Plan comparison (479 = 479, no mismatches) passed, and S2 was
accepted. The first preview found a render failure with the full Assignments
load, fixed in 6.19. [Evidence](https://github.com/kpbunnow/permit-review-dashboard/blob/main/docs/RELEASE_ACCEPTANCE.md#2026-12-09-dev1-city-run-s2-acceptance-and-v619v620)

## Accepted on 2026-12-10

The maintainer accepted the DEV1 preview checks below; they stay as the
spot-check list after installing a new staff package.

## 1. Preview the latest main

Use the current developer kit. Preparation reports whether its own
`tools/sql_dev.py` is outdated; replace that tool or extract a fresh kit before
using the corrected preflight/diagnostics. This is separate from installing
staff software. Stop any running preview with Ctrl+C, then:

```powershell
python tools/sql_dev.py prepare --ref main
python tools/sql_dev.py serve --live --port 8876
```

Open http://127.0.0.1:8876/ and wait for every source, including Assignments.
Pass: no "Could not display the report"; Support details shows the new
version and "Error location: none".

## 2. Issued view and Full details in the preview

Select Issued permits (trial), Save my filters, reopen the tab: it opens on
Issued without requesting Assignments. Counts are in permits; Metrics shows
record figures. Full details opens the window directly, led by Inspections
(6.36); issued views omit the Reviews/team tables. Check Assigned to Staff,
type, balance and source. An unreported staff assignment stays blank.

## 3. The 6.21–6.29 screen in the preview

All on the city's real data, one item at a time:

- **Quiet chips (6.21):** while every source is live and current there are no
  source chips; a failed or old source still shows its chip.
- **Display button (6.21):** Compact/Comfortable and light/dark are behind
  the one Display settings button; Load XML and the version are in Support
  details.
- **Issuance Queue (6.21):** "No review needed (trial)" is a Queue choice
  under Issuance, not its own tab.
- **One line at 1200 px (6.23):** in a 1200–1280 px window (or a laptop at
  125 % scaling) each record stays on one line with column headings; real
  addresses and statuses fit (long addresses may wrap to two lines).
- **Balance beside status (6.23):** on a wide window, from about 1366 px.
- **Capitals and permit colour (6.23/6.32):** addresses in capitals; copying
  one pastes it as reported; every permit number is the same colour. The
  maintainer removed the external-link arrow in 6.32.
- **Other reviews removed (6.26):** the tab is gone; Building Code, Zoning,
  Sign and Historic still show who has each review now (Assignments chip or
  Support details shows it loaded).
- **Assignments size (6.26):** run the kit's `db_tasks_live` probe (counts
  only) and note the row count and time; it should be a small fraction of
  the 244,165 rows of December 9.
- **Start-up and Refresh time (6.26):** note how long the first load and
  Refresh data take.
- **Refresh (6.29):** press Refresh data. The list stays as it was with the
  note "Refreshing… the list updates once every report has answered", then
  redraws once; the note goes away.
- **Refresh provenance (6.31):** while another source is still pending, a
  held list keeps its prior source load time. The new time appears with the
  replacement rows. If the 20-second hold expires, available data is shown.
- **Queue transitions (6.27):** under Issuance choose No review needed,
  then My work and your reviewer. Reopen No review needed: it shows that
  queue's saved staff/status filters, with no hidden My work restriction.
  Return through the Issuance tab: its My work queue is remembered. Refresh
  and save/reopen keep the selected view and counts consistent.
- **Keyboard (6.27):** focus Display settings, Enter to open, Escape
  immediately to close; focus stays on the button. Repeat from a control inside.

<a id="focused-correction-retest"></a>

## Latency correction spot checks (6.47)

Use the pinned no-Git preview above; check one item at a time and report
version/commit, Pass/Fail/Blocked and safe timing/count outcomes.

1. Open Ready To Issue and Issued permits. Wait for their sources, then note
   server, parse, render and filter p95 from Support details. Compare the
   compiled-writer revision against the previous timing; automatic fallback
   may be used where city policy disallows Add-Type. The three-year source
   population was measured before compilation at 36,821 issued/summary and
   70,137 contact rows; no new city writer timing is recorded by this review.
2. Select a staff name in Issued, switch to Building Code, then return. The
   same staff filter must still apply on the first pass. Repeat in reverse.
3. With over 1,000 matches, search for a permit in a later batch. Its full row
   and details must appear. Clear search, Show more, and confirm full counts
   and queue totals. Metrics navigation must reveal a capped review record.
4. Print a filtered list containing over 1,000 matches. Preview must include
   every matching row and exclude filtered-out records. Cancel/finish print:
   the screen returns to its previous batch, preserving prior opened controls.
   Printing a very large list deliberately builds all matched bodies for paper.
5. Refresh from Building Code after visiting Issued. The issued queries
   should remain deferred until reopening their view. If an inspection-summary
   refresh fails, its dependent counters must show unknown, not a cached current
   number. Record any recurring dropped connection from the local logs; do
   not infer that automated checks established the city root cause.

## Historic correction spot checks (6.40)

1. Open Historic with filters cleared. A permit with all Historic/Landmark reviews approved should be absent, including one waiting at Permit Issuance.
2. A permit with one approved Historic review and another unfinished Historic review should remain. Full details must retain the approved review.
3. Compare status counts, reviewer filters and Metrics with the visible work. Refresh and save/reopen the Historic view. Blank active or unfamiliar statuses must remain visible for investigation.

These are targeted membership checks, not a repeat of completed source acceptance.

## Issued-data delta checks (6.33–6.47)

Use the existing no-Git preview commands above, pinned to the revision being
tested. Report one case at a time with version/commit and Pass/Fail/Blocked.
Keep actual records and names on the city workstation.

1. Compare an issued permit's contact roles and Assigned to Staff with Accela.
   Check missing fields and two staff sharing a first name; the last actor
   must not determine an ambiguous assignee.
2. Open Full details for a permit with completed inspections. Compare type,
   completion date, inspector, result and full comment. If two results share
   a date, the latest timestamp should be first even when its ID is lower.
3. Check Needs Inspection (>90 days issued, none completed), Needs Next
   Inspection (>45 days since latest completed, including scheduled work),
   Failed Inspection Needs Follow-up (Failed >30 days, none pending) and
   About To Expire (21–24 calendar months inclusive), renewal/final inspection
   (>24 through 28 months) and close-out (>28 through 36 months). Check boundary examples;
   record No suitable case where needed. Age alone is not legal expiration.
4. Note issued/contacts/inspection-summary load times, page render and filter
   p95 at the three-year population. The pre-compiled-writer 6.43 city SQL
   checks measured 82.078/80.185/27.350 seconds; page behavior and field/rule
   acceptance remain separate.
   Confirm the inspection-summary Support line identifies the database and
   that unavailable summary data is not presented as zero inspections.

These checks belong to I1 in [ROADMAP](ROADMAP.md#i1--issued-data-and-queue-validation).
S1's second-account/date authority and the Windows/Edge handoff stay separate.

## Package and install after targeted checks

After the applicable preview and correction checks pass, build the latest
staff package and install it from the update folder as usual. DEV1 is accepted;
there is no need to reinstall between query/view preview iterations. This does
not mark S1/I1's separate trial gates complete.

## Remaining acceptance and development

- S1 remains a trial: another intended staff account and DBA confirmation of
  the completed Issued task date remain unverified. Its own-account v6.13
  source acceptance is recorded; do not repeat the obsolete date-field search.
- The December 10 decision removed Other reviews and narrowed Assignments to
  the four review tasks. Re-measure that scope; retain every eligible task
  regardless of age. A/E shipped in 6.29 at the later maintainer direction;
  6.31 corrects them. The earlier hold and keep-all task instructions are
  superseded. Record narrowed counts and refresh timing without adding load.
- N1 SA17/targeted SA09 and prior ready/hold/prerequisite missing cases retain
  their separate outcomes. Old issuance exports missing schema-3 type/stage
  fields require re-export. Apply the narrow approval-owner rule; the visible label was removed in 6.32.
- Accela's 6.48 recovery corrections need the [post-Workflow check](#accela-navigation-after-workflow).
  #124 remains open for desktop/cold-session/other-account checks; the maintainer's
  ordinary Edge Workflow sequence passed with the Permitting override.
  All My work & team staff checks remain deferred.
  When resumed, verify person-only Changes, unread counts and acknowledgments,
  including switching names, no selected name, handoffs, older retained history
  and same-load reloads. These are covered synthetically, not accepted on a city PC.
- X1 is a written risk acceptance, not pending proof of encryption. Revisit it
  if more sensitive data/audiences are added; do not silently claim encryption.

Package a staff version once the developer query/view loop and required CI
pass, then record targeted staff acceptance. Do not commit or send real permit
rows, staff names, credentials, raw driver errors or full Accela deep links.
