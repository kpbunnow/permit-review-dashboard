# Staff acceptance checklist: v5.75 developments

Prepared 2026-12-07; follow-up instructions updated 2026-12-09.
Workstation reports are dated in America/Chicago.
Stable checklist filename/SA IDs retained; record the actual tested version (v5.93 or later for the new gates).
**Status:** v5.93 SA01–SA16 were accepted on 2026-12-08 for their recorded
scope. See [RELEASE_ACCEPTANCE](RELEASE_ACCEPTANCE.md). Later changes need
targeted retests; N1 SA17/targeted SA09 and X1 remain separate. All current
My work & team staff checks are deferred. [ROADMAP](ROADMAP.md) owns status.

Use this checklist after the related [roadmap corrections](ROADMAP.md) are
available. It covers the v5.65–5.75 developments and their follow-up release;
record the version actually tested. Issuance, Other reviews and history were
promoted in v5.94 for their accepted scope; the no-review queue remains a trial.
A test that finds a known v5.75 defect
confirms the finding; it does not pass acceptance.

## How to run and record the pilot

**People:** maintainer/test coordinator; two staff members using their own
Windows accounts; a reviewer familiar with Historic/Site Plan; issuance/fee
staff; and DBA/IT for the database checks. One person may cover several roles.

**Prepare:**
- [ ] Select a representative city PC and a second authorized staff account.
- [ ] Record app version, browser version, display resolution/scaling, date,
      time zone and whether the PC is on the city network or VPN.
- [ ] Use existing real examples spanning the cases below. Keep their actual
      record numbers and screenshots only in the approved internal test record;
      use Case A, Case B, etc. in repository evidence.
- [ ] Keep a known working version and the documented per-computer source
      rollback available to the coordinator.
- [ ] Use read-only observation. Do not reassign tasks, advance workflow, apply
      holds, alter fees or change live records merely to create test cases.
      Observe legitimate work or use an approved test environment.
- [ ] Run normal tests over several working days, including a busy period.
      Do not stress the database with repeated artificial refreshes.

For every item below, record **Pass / Fail / Blocked / Not applicable**,
version/date, anonymous case reference, expected versus actual result, and
follow-up owner. “No suitable example” means Blocked, not Pass.
Not applicable needs a reason; it cannot waive a core readiness/access check.

## SA01 — Application/version and ordinary startup

**Who:** both staff accounts. **Related:** A6.

1. Open the installed shortcut and record the displayed Server version.
2. Confirm the expected release opens without an admin prompt or console flash.
3. Open an existing record from the list; compare its number/address with Accela.
4. Close and reopen normally; check the saved view and filters return.

**Pass:** the intended release is running, links select the correct record,
and the normal staff launch/update path works. Record startup problems with
the displayed error and version; do not copy raw logs containing internal data.

## SA02 — Read every actual source under both accounts

**Who:** coordinator and each staff account separately. **Related:** A3/A6/B1.

1. Open Building Code, Zoning, Sign and Historic.
2. Open Issuance (trial) and Other reviews (trial).
3. Open Site Plan, then My work/Team workload.
4. Open Metrics for Building Code and Zoning to request review history.
5. Inspect source badges and Support details for each source after loading.

Source checklist for **each** account:
- [ ] Active workflow (`/ssrs.xml`)
- [ ] Historic (`/historic.xml`)
- [ ] Site Plan (`/landuse.xml`)
- [ ] Assignments/Other reviews (`/db/tasks.xml`)
- [ ] Issuance (`/db/issuance.xml`)
- [ ] History (`/db/history.xml`)

**Pass:** actual queries load within the intended scope. A diagnostic count
alone does not prove the full query's permissions. If a source is denied,
record it as Blocked/Fail for that role and ask the coordinator/DBA; do not
use another person's credentials. A fallback source must be identified.

## SA03 — Source fallback and rollback

**Who:** coordinator, with staff observing. **Related:** A1/A5/R8.

1. On one pilot PC, close the app and preserve the existing per-computer
   `%LOCALAPPDATA%\PermitDashboard\settings.ini`.
2. Following DESKTOP_APP.md, test `report` and then the normal `auto` setting
   for `active_workflow_source`, `historic_source` and `land_use_source`,
   one source at a time. Do not edit shared releases or another user's settings.
3. Reopen, verify the actual source and compare the same cases.
4. Restore the original settings exactly and reopen.

Site Plan's SSRS report may be unpublished; record that report-only limitation
rather than expecting a successful report. The SQL path must still work on auto.

**Pass:** settings are honored, failures give usable guidance, and restoring
the original configuration restores ordinary behavior. Coordinator supplies
synthetic regression evidence for empty SQL, wrong XML and timeout fallback;
do not break a production service to force these cases.

## SA04 — Current assignee versus previous actor

**Who:** Building/Zoning/Historic staff. **Related:** A3/R10.

1. Choose at least three Building and two Zoning records, including an already
   reassigned task and an unassigned/assignment-not-reported case.
2. In Accela, identify the current task assignee, department, assignment date
   and last actor. Compare each separately with Full details.
3. Filter the dashboard for the current assignee. Open My work and Team workload.
4. On the reassigned case, verify open work belongs to B while the prior action
   remains attributed to A. Do not reassign a live task just for the test.
5. Include Historic, multiple active review instances and duplicate staff names
   where examples exist; ask the coordinator to verify identity mapping.
6. Coordinator tests two assignments on the same day at different times;
   full timestamp ordering must choose the intended latest instance regardless
   of row order. Staff compare an existing equivalent case if available.

**Pass:** current ownership and historical action are distinct everywhere.
Missing assignment stays explicit. Record mismatched task names/identity as
unresolved coverage. v6.07's staff-approved exception: for a currently approved
status with no reported assignee, use that task's approval actor and show
“from approval”. Explicit assignees win; reopened/unapproved tasks do not inherit
a previous actor, and no assignment date/completion is inferred. Retest approved
Site Plan and Building/Zoning examples separately. My work & team staff testing
is deferred by the maintainer (2026-12-08); do not mark it accepted from software tests.

## SA05 — Historic task presence and inactive context

**Who:** Historic reviewer. **Related:** A2/R4; run after R4 correction.

Find existing examples covering:
- [ ] Blank active Landmark beside populated/approved Local Historic.
- [ ] The reverse.
- [ ] Both tasks active and blank.
- [ ] One active task beside an inactive completed companion.
- [ ] Permit Issuance active, both Historic tasks inactive, one approved and
      the other inactive/unfinished.

For each, compare Accela's active/complete flags, list, status cards, staff
filters, Full details and Team workload.

**Pass:** every active task appears; inactive context does not become current
Needs Review or a staff workload item. Approved-awaiting-issuance context
remains understandable. A missing case remains Blocked.

## SA06 — Site Plan scope, filters and LM readiness

**Who:** Site Plan reviewer. **Related:** A4/A6/B2.

1. Use records opened within the approved one-year SQL window. An older open
   record being absent is expected under this limit; record coverage separately.
2. Test task type alone, assigned staff alone and both together. Include a
   record whose two different tasks match each filter separately.
3. Verify the combined filters match the **same explicitly open task**.
   Completed tasks/previous actors must not masquerade as current assignments.
4. Inspect LM Agency Verification on existing ready and not-ready cases.
5. Check an active unfinished parent, at least one reported child, all reported
   children explicitly complete; then cases with an unfinished/inactive child
   or missing evidence. Compare the reported child set with Accela.
6. Check the alert, section count and Full details, including active filters.

**Pass:** readiness follows explicit flags and the reported scope; missing
evidence does not prove completion. Source age/limits and Accela verification
are clear. Do not complete or reopen real subtasks merely to test the alert.
No new formal Site Plan deadline is being accepted here.

## SA07 — Repeated task identity and observations

**Who:** Site Plan reviewer and coordinator. **Related:** B2/R7.

1. Ask the coordinator to locate an existing repeated task-name example; the
   repeat-count diagnostic can help the coordinator locate the class of case.
2. Verify separate workflow instances appear separately, while duplicated join
   data does not multiply a single instance.
3. Compare observations across normal refreshes and legitimate workflow changes.
4. Coordinator records synthetic one-task → two-same-name-tasks → one-task
   evidence plus row-reordering, partial/missing-key and legacy-key migration tests.
5. Before an ordinary update, export the personal backup. After updating/reloading,
   verify existing notes/follow-ups/acknowledgments still belong to the same record
   and can be edited. Alias display changes must not create duplicate notes.
6. Coordinator supplies legacy/current/unsupported-history and controlled rollback
   fixtures from #104; a format upgrade must not label unchanged tasks new/gone.
   Unsupported history must remain intact while personal notes stay usable.
   Use the [storage/rollback guidance](FOUNDATION_READINESS.md#observation-storage-and-rollback);
   staff must not edit localStorage or manufacture live task/key changes.

**Pass:** the unchanged instance is not reported as having departed/reappeared.
Record-scoped personal notes remain intact. DBA confirms TID4/TID5 semantics;
a positive repeat count alone does not establish what those fields mean.

## SA08 — Other reviews coverage and lifecycle

**Who:** trade and agency representatives. **Related:** C2/C3/R2/R3.

1. Select at least five real tasks spanning trade and agency work.
2. Compare task type, current staff, department, raw status and activity/
   completion flags with Accela.
3. Test type/staff/department filters together and drill into each count.
4. Include an Approved but explicitly unfinished task and an unknown-flag
   case where available. Compare list, cards, My work and Team workload.
5. Identify administrative tasks that should be excluded and real review
   tasks that are missing; give the coordinator a sanitized task-name list.
6. Coordinator supplies controlled task-only source/outage evidence for R2,
   including reopening a saved Other reviews view with a valid empty task queue
   and unrelated reports unavailable. Include later recovery and a failed
   refresh with a last-good task copy; ordinary staff do not disable city services.

**Pass:** all consumers agree about current open versus unknown work, exact
count drill-down works, and a working task source survives other source failures.

## SA09 — Issuance evidence and readiness

**Who:** issuance/fee staff and coordinator. **Related:** C1/R1.

Choose at least five records covering a known ready case, positive balance,
assessed but un-invoiced fees, a hold/lock and another outstanding review.
Add missing/unknown evidence and inactive-but-required unfinished work where
available.

For each case:
1. Confirm that Permit Issuance is actually active.
2. Compare balance, assessed/invoiced fee evidence, holds and other review tasks.
3. Confirm required reviews/exemptions, including inactive requirements; absence
   of another active task alone is not proof every requirement is satisfied.
4. Compare category/reasons/current owner and evidence time with Accela, and
   compare older Building/Zoning/Full details labels with the issuance view.
   The same held/un-invoiced record must not acquire a contradictory Ready
   to issue claim in another view.
5. Have fee staff explicitly confirm what NEW and missing fee statuses mean;
   agree hold severities and whether an unknown next owner needs verification.
6. Include an issuance-only record absent from the main active-workflow list:
   its issuance row and Full details must give the same verdict/reason.
   Coordinator supplies synthetic conflicting/partial-key cases: disputed
   identity cannot say ready, and unrelated partial key fields cannot create
   an internal-key deep link. Do not manufacture conflicts on live records.
7. Compare My work handoffs and next-action text as well as list/cards/details:
   a stage-only or un-invoiced permit must not say ready, including issuance-only
   records. Coordinator records R1 explicit-as-of/expiry/failure/file/unknown-
   provenance and required-source metadata regressions.
   Staff can observe expiry during an ordinary long session; do not change
   the Windows clock to manufacture it.

**Pass:** Ready to issue is supported by the agreed complete evidence policy.
Every incomplete/unknown/stale case has a verification reason. No task is
advanced or permit issued as an acceptance-test action. Until rules and R1
are accepted, the trial is not an issuance authority.

## SA10 — Review history definitions and ten real examples

**Who:** supervisor/review staff and coordinator. **Related:** D1/R5/R6.

1. Agree and record the start point: intake versus task start; decision,
   resubmission and terminal statuses; reopened-cycle rules; applicant-wait
   exclusions; actor attribution; period and business-day calendar.
2. Select ten varied real task histories, including two resubmissions, a
   reopening, a withdrawal, approval without a recorded resubmission and an
   interval starting before the period. Include an existing resubmission after
   withdrawal and after approval if available: reported resubmission starts
   re-review, while a missing info request must not invent an applicant wait
   or completed wait/resubmission cycle.
3. Count decisions and interval business days by hand under those definitions;
   compare Building and Zoning separately in Metrics.
4. Confirm approved/withdrawn work is not still labeled as an open wait;
   future events and unrelated old task histories are not counted.
5. Coordinator supplies deterministic tied-event/window/scope tests and
   parse-error/failed-refresh/retry evidence. Old history must show a stale
   notice when refresh fails. Include capped history with no complete day:
   explain the limitation without reversed dates or an empty-history claim.
   Older open work must not appear outside the stated narrowed period.
   Coordinator supplies unsupported-schema and blank-status ranking evidence;
   staff do not change production schemas or cap values to force these cases.
6. Coordinator supplies #105 whole-answer row/byte/value rejection and last-good
   recovery evidence. If an ordinary real load exceeds the limit, record the
   visible warning and ask the maintainer/DBA to assess useful scope; never
   clear the warning by increasing caps or interpreting a partial answer.
   Confirm visible exclusions/complete-period wording is useful to staff.

**Pass:** the agreed calculations match ten real examples, uncertainty/exclusions
are visible and retry works. The ten existing synthetic unit-test examples
do not substitute for these comparisons.

## SA11 — Freshness and partial coverage

**Who:** both staff accounts. **Related:** A4/B2/R1/R5.

1. Compare fetched time with the source badge. Site Plan may correctly say
   source age unknown; a fresh fetch must not invent a source-as-of time.
2. Open another section and My work; verify previously unrequested sources
   load and combined counts disclose pending/failed/limited coverage.
3. In a coordinator-controlled failure/file scenario, verify retained copies
   are labeled and readiness/ownership claims are qualified appropriately.
4. Check source time and stale behavior in a long normal session and after
   returning to an idle window.

**Pass:** staff can distinguish fetched-at, verified underlying freshness,
loaded files and incomplete combined workload.

## SA12 — Personal tracking and everyday coordination

**Who:** staff, each using their own computer/profile.

1. Add a temporary personal note, watch item and follow-up; reload and reopen.
2. Observe a legitimate report change, inspect/acknowledge the change and
   confirm colleagues' reported task status remains separate from personal notes.
3. Test two local windows: different-record edits survive; same-record conflicts
   preserve the draft and explain recovery.
4. If testing backup/restore, use the reviewed import flow and retain a backup;
   remove only the temporary acceptance entries afterward.

**Pass:** personal tracking persists without implying shared notes or workflow
writes. Staff can find their work and parallel owners without reading every record.

## SA13 — 24-inch display, keyboard and comfortable reading

**Who:** representative staff and coordinator.

1. Record actual resolution/scaling; use the normal 24-inch Full HD arrangement.
2. Check normal and maximized windows, long comments, multiple tasks, filters
   and Full details in both themes and preferred density.
3. Navigate filters, rows, details and recovery by keyboard; focus stays visible
   and returns to a useful control.
4. Coordinator covers 100/125/150% scaling and 200% equivalent zoom with controlled
   checks; staff need not change managed Windows settings without IT guidance.

**Pass:** no clipped primary controls, unexpected page-wide horizontal scrolling,
overlapping text or unusable focus. Record the exact scale/window and a sanitized
description of any problem.

## SA14 — Quiet/busy performance evidence

**Who:** staff record observations; coordinator interprets the sample.

1. During normal refreshes across the pilot days, collect Support details'
   Timing lines at quiet and busy periods for every source used.
2. Record counts/payload size, server fetch duration, parse, render/filter and
   perceived search/detail responsiveness separately.
3. Record sample count and machine/browser. A few observations are not p95;
   the coordinator must use an agreed completed sample before claiming p95.
4. Do not label total server fetch as isolated SQL time; it includes startup
   and serialization. Do not intentionally load-test city services.
5. Coordinator/IT records Windows Python, PowerShell and browser process working
   sets during an ordinary history load, plus rows/bytes and UI responsiveness.
   Compare [current history budgets](PERFORMANCE.md#current-review-history-load-budgets-v593-f7);
   Linux synthetic RSS/heap results do not establish Windows acceptance.

**Pass:** representative timings and limitations are recorded against the
proposed budgets. Coordinator separately completes corrected 1k/5k/10k synthetic
benchmark sampling (R9). Synthetic speed does not certify production SQL speed.

## SA15 — DBA/IT verification

**Who:** DBA/IT, coordinated by the maintainer.

- [ ] Confirm both intended roles may execute every complete query, not just
      its COUNT probe; access is least-privilege for the approved fields.
- [ ] Confirm the actual remote identity and permissions used by ERDBPROD.
- [ ] Verify encryption/certificate behavior of the dashboard's connection,
      including any remote hop; do not infer it from an unrelated SSMS session.
- [ ] Confirm source schedules, verified watermarks and what source-as-of
      means; leave unknown when no guarantee exists.
- [ ] Confirm workflow instance keys, staff identity fields and deterministic
      history event keys/ordering.
- [ ] Check busy-time query plans/load through the normal support process.
- [ ] Confirm the real history population fits the 100,000-row / 32 MiB answer
      budget and that the existing 180-day/15k-instance/100-status scope is useful.
      If it does not fit, agree a scope/detail-access design before a cap change;
      the dashboard rejects oversize answers in full. No test-only row cap should
      be silently treated as agency-wide completeness.

**Pass:** dated sanitized findings identify verified guarantees and remaining
limitations. No credentials, raw connection details or real report exports
belong in repository acceptance evidence.

## SA16 — Multi-day closeout and release decision

**Who:** coordinator with staff representatives and DBA/IT.

1. Repeat representative assignments, Site Plan/Other reviews and issuance
   comparisons on two additional working days, including a busy period.
2. Reconcile all discrepancies against Accela and the agreed source scope.
3. Link defect-fix PRs/releases, completed automated regressions, staff
   comparisons and DBA/IT findings in the acceptance record.
4. Leave Fail/Blocked checks open with an owner; do not silently mark them done.
5. Promote each trial only after its required evidence is complete and the
   rollback path is understood.

Inspections/enforcement discovery is outside this acceptance release.

## SA17 — No-review issuance trial (5.95)

**Who:** issuance/fee staff, coordinator and DBA. **Related:** roadmap N1.

Test the expanded population on **5.99 or later**. The maintainer confirmed
both inclusion classes and the active Permit Issuance gate on December 8.
SA01–SA16 acceptance of 5.93 remains recorded; this is the changed-scope check.

1. DBA/coordinator: on a city PC, run `--diagnose --database`; compare
   `db_issuance_live`, `db_issuance_no_review` and `db_issuance_fees_new` with the
   corresponding full `/db/issuance.xml` query and Accela. The first two count
   distinct permits; concurrent issuance tasks must not inflate those counts.
   Fee items count once. Use each intended account through normal operation.
2. Staff/DBA: confirm record types and the exact Not Required spelling. Include
   both workflows with **no** Plan/Zoning Review tasks and workflows whose
   reported reviews are **all Not Required**. Blank/unknown/required or Approved
   reviews must not qualify as no-review. Compare full workflow data rather
   than inferring exemption from an empty active-review report.
3. Choose at least five real permits across both classes and newly included
   record types: a cleared permit, positive balance, NEW/un-invoiced fee,
   hold/lock, and another outstanding task or missing evidence. Check the
   active Permit Issuance task and the same category/reasons as Issuance.
   Select Ready to issue: only fully cleared/current records should remain.
4. Include reviewed Building/Zoning permits, voided records, a different module
   and inactive/completed/no-issuance tasks as exclusions. Include the reported
   nonbuilding PERTEM/PTRM cases; public prefix alone does not prove type. A reviewed Building/Zoning
   permit stays in ordinary Issuance when it still has active issuance work;
   expanding no-review must not drop its existing membership.
5. Inline Full details and Open in window must distinguish no tasks from
   explicit Not Required evidence. A retained failed-refresh or downloaded
   copy must not claim live/current data. Test normal recovery without editing
   SQL or disabling city services; the coordinator supplies controlled cases.
6. Confirm new exports use issuance schema 3 with RecordGroup/RecordType and
   Active/Complete. Old files missing these fields must be refused with current
   export guidance; they cannot safely establish the corrected population.
   A source with unverified full no-review coverage must retain its notice,
   even for an empty queue. Save the no-review
   view, reopen and refresh; a permit that no longer qualifies must leave it.
7. Confirm the current workflow is sufficient for the operational queue. If
   staff needs proof a permit was never reviewed historically, record the
   additional history definition; current GPROCESS absence alone does not
   establish a lifetime history claim.

**Pass:** expected population, exclusions, counts and ready filters match
Accela across both classes and intended accounts, with useful evidence labels.
Record a dated sanitized result in RELEASE_ACCEPTANCE. The trial stays a trial
until this passes and the maintainer promotes it. No permit is issued or task
advanced as part of testing.

## Copyable result entry

```markdown
### SA__ — <check name>
- Result: Pending / Pass / Fail / Blocked / Not applicable
- Tested release:
- Date/time/time zone:
- Role: Staff A / Staff B / Reviewer / Fee team / Coordinator / DBA-IT
- Machine/browser/display (non-identifying summary):
- Internal case reference: <anonymous alias; actual details stay in approved location>
- Steps/cases completed:
- Expected:
- Actual:
- Sample count / timing scope, if applicable:
- Sanitized evidence reference:
- Linked correction PR/release:
- Outstanding issue and follow-up owner:
- Retest result/date:
```

Use [ACCEPTANCE_RECORD_TEMPLATE](ACCEPTANCE_RECORD_TEMPLATE.md) for the broader
per-integration record and [RELEASE_ACCEPTANCE](RELEASE_ACCEPTANCE.md) for
release prerequisites. This checklist supplies instructions, not completed sign-offs.
