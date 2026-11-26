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
