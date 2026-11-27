# Daily work and team coordination (5.51)

Open **My work & team** in the header and choose your name. The workspace spans
all loaded reports, independently of the department filters below it. Sign
and Zoning share a task and are not counted twice. Your name and whether this
workspace is open are remembered in this browser.

## Phase 1: daily visibility

- Needs my action counts actionable tasks separately from records.
- Approaching / past warning uses existing stage warning rules, not statutory
  deadlines. Land Use has no new deadline or warning thresholds.
- Other open reviews shows work on your records (or watched records) owned by
  someone else, including unassigned work. Parallel reviews are not assumed
  to block one another.
- Waiting on applicant separates applicant revision time from staff action.
- Expand a record for a compact team table; open full details for all report
  facts and the existing Accela action. With your name selected, full details
  includes your next-action summary and the team table.

Reviewer fields in older reports can represent the reported reviewer rather
than a confirmed current assignment. The table labels this explicitly; it
never claims a person has started working based only on a report assignment.

## Phase 2: staying current

Watch a record, set a personal follow-up date, write a personal note, or mark
**My work in progress**. Save the form. These markers do not update Accela,
and coworkers cannot see them. Follow-ups sort by date; dates through today
are marked due. Watched records and follow-ups remain visible if the record
leaves the loaded reports. Acknowledgments are personal too.

Changes compares consecutive successful server snapshots for each source.
The first successful snapshot establishes a baseline. Later assignments,
statuses, status dates, workflow flags, new tasks and handoffs generate
observations. Failures and downloaded files do not advance the baseline.
Disappearing tasks are **no longer reported**, not confirmed complete.
The list is an observation history, not a workflow audit trail; it retains
the most recent 500 events. Acknowledge one or all when reviewed.

Tracking is stored in browser localStorage under this app's origin, not in
an account or shared folder. It is not encrypted, synchronized or backed up.
Another browser, a different server port, clearing browser data, or another
computer may not have it. Keep official records and essential notes in Accela.
There are limits of 2,000 personal records, 2,000 characters per note and
20,000 task observations per source snapshot. Storage failures show a warning
rather than claiming the changes were saved. A focused form is left intact
during background refreshes so typing is not discarded. Unsaved drafts survive
list refreshes and queue changes in the current window; they are not saved
until you submit the form, and do not survive closing or reloading the page.

## Phase 3: coordination

Ready for handoff includes strictly qualified LM verification and reported
permit issuance. It shows the evidence, reported next owner where available,
and first observed readiness on this computer. It does not infer unreported
handoff rules or advance a workflow. Clear your name to inspect all handoffs.

Team workload groups open tasks by reported staff/reviewer and task type,
showing distinct records, actionable tasks, waiting tasks, existing warnings
and oldest stage age in business days. It is independent of personal queues
and department list filters. Counts are not productivity measures. The age
is derived from reported stage/status dates (or the existing intake fallback),
not a measure of hours worked.

## Coverage and freshness

The workspace names the freshness state of every report, including missing,
failed and downloaded sources. All facts and counts are limited to those
reports; full details retain per-source notices. **Land Use remains limited
to the 30-day record-open-date test window**, as requested. First observed
means first seen by this computer, not the actual workflow transition time.
Always verify the current workflow before advancing in Accela.

## Acceptance checks

Use synthetic reports for automated checks: select a name; compare task and
record counts; confirm Sign/Zoning are not doubled; save a watch/note/follow-up
and reload; inspect a teammate's task and full details; change assignment then
refresh; acknowledge; fail a source and confirm no removals; remove a task and
confirm the qualified disappearance text; check phone and dark theme layouts.
Live city-machine verification of report semantics remains required before
staff deployment. This release adds no shared writes, workflow writes, new
runtime dependencies or service accounts.

## Navigation and portability (5.52)

My work, Changes and Team workload are separate keyboard-accessible tabs.
Use Reading cards for notes/team context or Compact rows to scan records.
Your display choice is remembered. Workload record/action/waiting/warning
counts open the exact matching tasks, clearing the work search; clear the
drill-down to return to all reported work. Change entries open the record
when it is still loaded. Closing details restores work-list focus/position.

The due shortcut includes reminders through today, even for tracked records
outside the reports. Combined counts are explicitly qualified when any source
is unavailable, refreshing, stale or downloaded. The Land Use test window is
unchanged. Copy coordination summary includes loaded report status, reported
reviewers, open tasks and handoff evidence, but excludes personal notes,
reminders, work-in-progress flags and observation acknowledgments. Copying
does not send anything to another person.

Export personal backup downloads a plain JSON file containing saved tracking
and your selected name. It excludes report snapshots/history and unsaved drafts.
Store backups only in an approved location. Restore validates the entire file
before offering a review. By default existing records win on conflicts;
select replacement explicitly to overwrite those records. New records merge
in, existing unrelated records remain. Storage failures retain current tracking
and report that restore failed. Unsaved in-window drafts remain separate and
can override the visible form until saved; reload only after saving needed
drafts. Backups are manual, not synchronized or encrypted by the dashboard.

For live validation use [STAFF_PILOT.md](STAFF_PILOT.md). Its status remains
prepared until staff run and record actual city-machine sessions.


## Assignment and data checks (5.53)

In **My work & team → My work → Data checks**, review evidence gaps across
all loaded staff and review types, regardless of your selected name. The queue
button counts records; the queue separately counts individual checks. Search
record/address, task, staff or evidence text, or choose a check type. Open the
record to verify source facts and use the existing Accela action.

- Reviewer / assignment: actionable work has no reported reviewer. Older
  report reviewer fields may not expose current assignments; verify rather
  than assuming nobody is assigned. A Land Use previous actor never counts
  as an assignee. Applicant-waiting and completed work do not generate this
  assignment check.
- Missing dates: an open task lacks the status date used for its stage clock,
  or the required intake/open-date clock cannot start. Initial intake-based
  tasks need no separate status date. A missing intake clock is counted once
  per record. Missing/unparseable values are evidence gaps, not proof of lateness.
- Status: missing or unrecognized open-task status needs source/mapping review.
  Common Land Use work statuses are explicitly recognized alongside its
  provisional regex rules; this check does not reclassify tasks.
- Completion flags: Land Use activity/completion fields are missing/invalid,
  or explicit completion differs from status wording. An approved unfinished
  task can legitimately await advancement; the check requests verification.
  Active plus complete alone is not treated as a contradiction. Missing LM
  child completion is checked even for inactive readiness-only evidence.

Every finding includes source freshness and a suggested verification step.
Closed Land Use records and normal finished/inactive historical work are
excluded. Sign/Zoning tasks are counted once. Checks are calculated from
loaded reports; unavailable reports and rows the report omits cannot be
assessed. The Land Use 30-day test window remains. There is no source write,
automatic correction, dismissal or shared notification.


## Office monitor display (5.54)

The desktop layout targets a common 24-inch Full HD (1920 × 1080) monitor.
At desktop widths, header controls, filters and records align within a centered
1680 CSS-pixel reading workspace. Text and the chosen Compact/Comfortable
mode retain their sizes; extra width does not stretch explanations across
the entire monitor. Header/filter spacing leaves more room for records.
Full details keeps two wider review columns where space permits, stacking
when scaled or resized below the available reading width.

Automated checks cover 1920 × 1080 and reduced CSS viewports of 1920 × 960,
1536 × 744 and 1280 × 650, approximating browser chrome and 125%/150% scaling
or zoom on Full HD. These are viewport layout checks rather than a physical
Windows DPI measurement. Browser zoom and Windows display scaling remain
staff choices; no automatic zoom or smaller font is forced. Staff should
verify comfort on their actual monitor using the city-machine pilot.

## Reliability and concurrent windows (5.55)

Saving now finishes asynchronously. Wait for the saved confirmation before
closing/reloading when keeping a note or restore is important. On supported
origins, Web Locks serialize saves. Different-record changes merge; competing
changes to the same record are refused rather than silently replacing them.
A storage-change notice lets you know another window has updated tracking.
Use **Reload saved tracking** to review the latest data while retaining your
in-window draft, then explicitly save the version you intend to keep.
On browsers/origins without Web Locks, use one editing window; optimistic
checks cannot guarantee atomic simultaneous writes by themselves.

Personal records and optional observation history now have separate storage
items. If history cannot save, personal records can still be saved and the
warning states that history/acknowledgments are only in this window. Corrupt
or unsupported personal formats are preserved rather than overwritten.
Backups remain portable version-1 personal-only JSON files. Staff installation
updates retain tracking when the browser/profile and local server origin stay
the same; clearing browser data or changing origin still requires a backup.
See RELIABILITY_REVIEW_2026-11-27.md for measured performance and coverage limits.

Close older-version dashboard windows before using this release; older code
does not participate in the new save lock/merge protocol. When upgrading, use
the same browser profile/origin, export important personal tracking first,
and verify saved records after the new version opens.

If optional history already occupies the origin-wide quota, a quota-limited
personal save removes that replaceable history and retries the personal record
write. In-window history is retained and its persistence warning is shown.
If the personal retry also fails, restoration of the previous optional history
is attempted; no personal-save confirmation is issued.
