# Next workstation session

Use the no-Git developer kit. **No staff installation is needed to start.**
[ROADMAP](https://github.com/kpbunnow/permit-review-dashboard/blob/main/docs/ROADMAP.md) owns status; the [S1 intake](SQL_INTAKE_S1_ISSUED_SUMMARY.md)
preserves the maintainer's completed source acceptance and written X1 decision.
Report one item at a time: version/commit, Pass/Fail/Blocked and safe findings.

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

## Historic correction spot checks (6.40)

1. Open Historic with filters cleared. A permit with all Historic/Landmark reviews approved should be absent, including one waiting at Permit Issuance.
2. A permit with one approved Historic review and another unfinished Historic review should remain. Full details must retain the approved review.
3. Compare status counts, reviewer filters and Metrics with the visible work. Refresh and save/reopen the Historic view. Blank active or unfamiliar statuses must remain visible for investigation.

These are targeted membership checks, not a repeat of completed source acceptance.

## Issued-data delta checks (6.33–6.42)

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
   About To Expire (21–24 calendar months inclusive). Check boundary examples;
   record No suitable case where needed. Age alone is not legal expiration.
4. Note issued/contacts/inspection-summary load times, page render and filter
   p95 at the two-year population. The 6.39 city SQL checks already measured
   62.2/58/20.8 seconds; page behavior and field/rule acceptance are separate.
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
- Accela's desktop default-browser handoff shipped in 6.35. Recheck real
  Windows/Edge sign-in and distinct-record navigation; #124 remains unaccepted
  until that passes. Copy-number/manual search is the interim recovery.
  All My work & team staff checks remain deferred.
  When resumed, verify person-only Changes, unread counts and acknowledgments,
  including switching names, no selected name, handoffs, older retained history
  and same-load reloads. These are covered synthetically, not accepted on a city PC.
- X1 is a written risk acceptance, not pending proof of encryption. Revisit it
  if more sensitive data/audiences are added; do not silently claim encryption.

Package a staff version once the developer query/view loop and required CI
pass, then record targeted staff acceptance. Do not commit or send real permit
rows, staff names, credentials, raw driver errors or full Accela deep links.
