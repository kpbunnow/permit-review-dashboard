# Roadmap items: objectives and checks

How each roadmap item was to be built, and how it is accepted. Moved out of the
[roadmap](../ROADMAP.md) on January 1, 2027, word for word. **It says nothing
about status:** most items are built, and the
[status register](../ROADMAP.md#authoritative-status-register) says what each still needs.

## Highest long-term priority: foundation and reusable SQL access

Preserve the accepted F1–F8 and Q1–Q6 baseline. Every new dataset should reuse
fixed query contracts, typed binding, source coverage, independent record
identity and dates, and shared selectors/details. Source-specific permission
and business-rule acceptance remain separate from software tests. Do not
rebuild the foundation or create new connections/report dependencies per view.
Verified correctness regressions take immediate priority; source measurement
and acceptance precede another view expansion.

## Where the project stands

- Use [release status](../swarm/BACKLOG.md#release-status) for build, handoff and staff use. [7.87](../swarm/HISTORY.md#787-needs-professional-and-permits-issued-again) adds a licensed professional check for building permits and recognizes Re-Issue Permit. Verify both on a [city PC](../swarm/BACKLOG.md#city-pc-checks) before rollout.
- **P2 engineering work.** TRIAL-143-S tracks [browser diagnostics](../../README.md#browser-diagnostics). Keep all scenarios and both operating systems. TRIAL-158-P now covers only applicant attribution. See [verification priorities](../swarm/BACKLOG.md#p2-verification-and-reliability) for ownership and completion criteria.

- Staff accepted v5.93 SA01–SA16 on 2026-12-08; Issuance, Other reviews and
  Review history were promoted in v5.94 (Other reviews was removed in 6.26 by
  maintainer decision). Preserve that
  [acceptance record](../RELEASE_ACCEPTANCE.md#v593-staff-acceptance-a6-sa01sa16-accepted).
- The accepted F1–F8 structural baseline remains closed for its scope
  ([readiness record](../FOUNDATION_READINESS.md#readiness-gate-closed-2026-12-08)).
  Q1–Q6 extends it; the latest corrections address new scoped-source defects.
- Existing datasets already use the SQL connection. New datasets require fixed
  queries and verified mappings/permissions, rather than an SSRS report or a
  new connection mechanism. Developer discovery is not a staff SQL editor.
- Expanded no-review issuance (N1/v5.99) still needs SA17 and targeted SA09.
  X1 now has a written maintainer risk decision (December 9); it is not proof
  of encryption. Preserve its scope and revisit it if sensitivity/audience changes.

**Success:** staff can identify the next action and the owner of parallel work,
see how current and complete the evidence is, and open the correct Accela record.
New views reuse source loading, identity, selectors, details and personal tracking.

### Site Plan release check

The [single email editor](https://github.com/kpbunnow/permit-review-dashboard/pull/255) and [one-year Site Plan changes](../../CHANGELOG.md#707) are implemented. Before rollout, follow the [Site Plan acceptance steps](../RELEASE_ACCEPTANCE.md#site-plan-review-707) on a city workstation. Record aggregate timing and compare the cutoff, workflow and saved filters with Accela. Earlier acceptance covers the original window only. Include the [7.18 filter and refresh fixes](../../CHANGELOG.md#718) in the workstation check. For Inspections, verify the [same-day filter and tab return scenarios](../../tools/smoke/inspections.cjs) in Edge alongside live progress. [SQL boundary tests](../../tests/test_land_use_live.py) and [browser scenarios](../../tools/smoke/landuse.cjs) use synthetic data.

## Next actions before January 2027

The swarm takes its next assignment from its [backlog](../swarm/BACKLOG.md#now), and nowhere else.

**Before wider rollout** use the [updated pilot checklist](../DEPLOYMENT_CHECKS_2026-12-14.md), pin the application/model, keep rollback ready and record the second-account, Q-7, live-progress and comparison results. Failed or unavailable cases remain Fail/Blocked. Keep existing defaults; use explicit per-computer switches if a pilot feature needs to be held. Freeze new features during this check. Automated evidence does not promote S1/I1/N1/OP1 or IA acceptance.

**Certificate trial, decision checks and performance**

1. Confirm the three trial rules with the source owner and run the [city comparison](../SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#after-the-probe-run) under both pilot accounts.
2. Keep the trial label until CO1 is accepted. Reproduce discrepancies with synthetic data before changing a decision.
3. Follow the [city check](../DECISION_VERIFICATION.md#city-check) for DV1–DV6. Resolve the listed owner questions with dated evidence. Use the [DV7 replay](https://github.com/kpbunnow/permit-review-dashboard/pull/291) to reproduce differences offline.
4. For IPERF, collect staff workstation open and refresh timings during the pilot. Use the [offline follow-up plan](../ISSUED_STAFF_WORKFLOW_PLAN.md) to test record consistency and improve how staff read inspection results before adding more caching. Phases A (ownership checks across refreshes, 7.37), D (faster search clearing, 7.38; opt-in search across all views, 7.39), B (row reasons and inspection results, 7.35) and C (more working space, 7.36) are done offline; staff should confirm the wording and layout in the pilot.

Keep the maintainability and foundation safeguards in place:
retain the reviewed module boundaries, extend standalone module/failure tests
when behavior changes, and use a synthetic registered-view scenario before
adding another source. Preserve package-import and exact-head CI gates. Avoid
further file splitting based only on line count or complexity scores. Completed,
active and outstanding work have one definition each (`31-work-states.js`,
`arrival_actuals.inspection_*`, 6.91); new code reads them. Fixture
contract and growth tests (`tests/test_source_fixtures.py`,
`tests/js/performance.test.js`) gate a new source. M1 owns
this work; source/business acceptance remains with its existing items below.

**Continue IA from the recorded city run.** Complete the [remaining intake comparisons](../SQL_INTAKE_IA_ROUTE_DAY.md) and [pilot checks](../PLAN_INSPECTION_ARRIVALS.md#10-recommended-next-development-slices). Preserve the active model and current settings during validation. Training and activation remain separate decisions.

**Finish the [Site Plan and Inspections checks](#site-plan-and-inspections-development)** on a staff PC. Measure SP1, compare SP2 and INSP1 with Accela, verify INSP2 under a second account and agree INSP3 thresholds before scoring. Keep the current model active.

1. **Validate Online Permits and the display on a city PC (OP1, UX2).**
   Compare unfiltered BLD queues with Accela, including Historic-only
   records and Building Code, Zoning and Sign/Letter exclusions. Follow the
   [count reconciliation](../reviews/ONLINE_PERMITS_REVIEW_7_03.md#reconcile-intake-counts).
   Verify fees, holds and open tasks before relying on the ready count.
   Check copied statuses in Excel and Outlook without sending. Confirm the
   Permitting default on cold sign-in, desktop and another account. Preserve
   explicit saved choices and the maintainer's recorded v6.49 correction.
2. **Validate latency and recovery through DEV1.** Preview the pinned latest
   revision without installing a staff package. In Inspections, check saved
   filters after an empty read and compare folded Earlier day print with Copy list.
   In Issued permits, confirm that inspection counts return after a full refresh.
   See the [inspection](../../tools/smoke/inspections.cjs) and [issuance](../../tools/smoke/issuance.cjs) scenarios.
   Compare At Permit Issuance and
   Issued loading with the compiled writer, note server/parse/render/filter
   timings, then switch repeatedly between families and queues. Check saved
   staff filters, later-batch search, Show more, complete filtered printing
   and focus. Compare cold/warm reused-worker timings with the prior isolated
   path and verify cancelled/failed reads recover. Follow [the targeted checklist](../NEXT_SESSION.md#latency-correction-spot-checks-647).
3. **Complete I1's current source and rule checks.** Confirm all six queues
   and their exact boundary days at the twenty-year scope; compare contacts,
   Assigned to Staff and completed inspection details with Accela. Distinguish
   missing inspection coverage from zero inspections and age triage from a
   legal expiration decision. Keep prior accepted source evidence.
4. **Finish remaining acceptance separately.** S1 second-account/date authority,
   N1 SA17/targeted SA09, the Historic delta and Windows/Edge handoff retain
   their own pending cases. S2 and DEV1 remain accepted; My work/team staff
   acceptance remains deferred.
5. **Tune the measured remaining bottleneck.** Complete PERF1's narrowed
   Assignments/Refresh measurements and the [DEV3 paired baseline](../SQL_DEVELOPMENT_LOOP.md#capture-the-city-baseline). Compare issued, issued_contacts and issued_inspections with the page timings. If city SQL remains
   slow after the compiled writer, obtain source/query-plan evidence before
   changing fixed queries or indexes. If browser time dominates, profile the
   model/parse and retained filter metadata before another view expansion.

Use additional development capacity for the [compute work plan](../DEVELOPMENT_COMPUTE_PLAN.md):
repeatable synthetic scale/recovery checks and GUI compatibility (DEV2 is done). Keep
live database checks manual on the authorized city workstation.

## Certificate of Occupancy development

### CO2 — Certificate decision and scale audit

**Objective.** Catch a false Ready, an incorrect clean-up action or a missing permit before staff rely on this view. The [original count of 508](../SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#results-city-pc-2026-12-19) predates the payment check. It is not an acceptance target.

**Dependencies.** Use the [CO1 rules](../SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md), [registered source](../SOURCE_MANIFEST.json) and the [no-Git kit](../SQL_DEVELOPMENT_LOOP.md). The maintainer confirmed that one fully paid active invoiced COO1 or (D-102) ZNCOO line is enough. A commercial permit without a Fire Inspection task stays Ready with a manual-check flag if every other requirement passes. Confirm conflicting Fire decisions and reopened certificate tasks with the owner. Keep all ages and the on-demand read.

**Implementation order and compute allocation**

1. **60% on decision accuracy.** Build a seeded synthetic case table with independently specified expected groups, reasons, flags and removals. Extend the [SQL probes](../../tests/test_co_probes.py) and [verdict tests](../../tests/js/certificates.test.js) to consume it. Cover split payments, credits, voids, two linked permits of one trade, ties on Final date, subsequent failure, rescheduling, unrelated records, absent Fire, no task and conflicting IDs. Shuffle rows and add duplicates. Compare by full parent key. Report the first differing stage and seed.
2. **25% on the staff workflow.** Feed the same cases through the XML reader and [browser scenarios](../../tools/smoke/issuance.cjs). Compare row, card, detail, search, copy and print. Test payment, task completion, reopen, malformed evidence, timeout, old copy and recovery with a detail window open and a filter selected.
3. **15% on load and recovery.** Extend [browser timings](../../tools/perf_baseline.cjs) with 5,279 synthetic permits and a 20,000-row case with multiple trades. Use [server limits](../../tools/stress_limits.py) for the 8,192-character and 32 MiB edges. Record five paired cold and warm runs on the same machine, reporting median and p95 for first open, search and refresh, plus heap and element counts. Investigate repeatable slowdowns before changing limits.

**Automated acceptance.** Every valid permit appears once in its expected group. Completed records disappear unless there is an active open task. Uncertain reopenings stay in Waiting. Require zero unexplained differences or false Ready decisions. An over-limit response is rejected whole. Failed refreshes offer no issuance or close instruction. Recovery clears the warning and restores the correct group without clearing filters. Save the seed, revision and aggregate results.

**Evidence.** The [7.31 results](../SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#decision-audit-729-co2) cover 247 synthetic cases including uncertain reopenings and malformed links. The [SQL tests](../../tests/test_co_cases.py), [page tests](../../tests/js/co-cases.test.js) and [browser scenarios](../../tools/smoke/issuance.cjs) check the same cases. The [current cases](../../tools/make_co_cases.py) also cover active-task eligibility and plain trade names. [Page regressions](../../tests/js/certificates.test.js) check missing and contradictory evidence. The [scale timings](../PERFORMANCE.md#certificate-of-occupancy-at-scale-729-co2) are from 7.29. Confirm conflicting Fire tasks, reopening dates and zero-dollar fees with the owner.

**City acceptance.** The source owner runs the full read-only query and counts at the same cutoff on a city PC. Two staff accounts check each group and exceptions against Accela using the [intake checklist](../SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#after-the-probe-run). Record dated totals, reasons for differences, timings and unresolved cases only. A missing sample remains pending. Keep any unexplained false Ready out of wider rollout.

## Decision verification

The plan is [DASHBOARD_DECISION_VERIFICATION_PROMPT.md](../archive/DASHBOARD_DECISION_VERIFICATION_PROMPT.md); the method, inventory, results and city check are in [DECISION_VERIFICATION.md](../DECISION_VERIFICATION.md). Each phase is synthetic and offline, with hand-written expectations, the registered query run through [`tools/sql_emulate.py`](../../tools/sql_emulate.py), the page's own reader and decisions, and browser scenarios. City acceptance stays separate.

- **DV3.** Issued permits and inspections: [SQL, probe and server stage](../../tests/test_issued_cases.py), [page stage](../../tests/js/issued-cases.test.js), browser scenario in the same area. Owner decisions: same-day order, undated results, what counts as Failed, re-issue, permits past 36 months.
- **DV4.** Site Plan Review: [SQL, probe and server stage](../../tests/test_site_plan_cases.py), [page stage](../../tests/js/site-plan-cases.test.js), browser scenario in `tools/smoke/landuse.cjs`. Owner decisions: one unnamed task refuses the answer, Task type spellings, two-parent subprocess, Approved text on an open parent, no age limits.
- **DV5.** Building Code, Zoning, Sign/Letter and Historic: [SQL, probe and server stage](../../tests/test_review_cases.py), [page stage](../../tests/js/review-cases.test.js), browser scenario in `tools/smoke/filters.cjs`. Owner decisions: Approved with Conditions, Ready in Zoning, empty versus NULL status, conflicting rows, unassigned open tasks.
- **DV6.** Inspections: [SQL, probe, server and runtime stage](../../tests/test_arrival_cases.py), [page stage](../../tests/js/arrival-cases.test.js), browser scenario in `tools/smoke/inspections.cjs`. Owner decisions: an inspection added after a cleared order, earlier-day comparisons cover the remaining route, Needs attention without a readable time, results entered the next day. Actual accuracy is for the city check.
- **DV7.** Coverage register [`DECISION_COVERAGE.json`](../DECISION_COVERAGE.json), checked by [`test_decision_coverage.py`](../../tests/test_decision_coverage.py) and [`decision-coverage.test.js`](../../tests/js/decision-coverage.test.js); replay with `python tools/decision_replay.py`. Tabs and line breaks added to every phase's respelled input.
- **DV2.** Online intake: [SQL and probe stage](../../tests/test_intake_cases.py), [page stage](../../tests/js/intake-cases.test.js), browser scenarios in the same area. Owner decisions: same-day Intake tasks, record-status requests, resubmission ageing; OP1 daily-count reconciliation.
- **DV1.** Ready to Issue and no-review issuance: [SQL and probe stage](../../tests/test_issuance_cases.py), [page stage](../../tests/js/issuance-cases.test.js), [browser scenarios](../../tools/smoke/issuance.cjs). Owner decisions: inactive unfinished reviews, balance authority, hold severities, PERTEM recorded as Building, Zoning-type BLD records, two issuance tasks.

## Site Plan and Inspections development

Follow the [status register](../ROADMAP.md#authoritative-status-register) for priority and
ownership. The five merged changes span [SP1](https://github.com/kpbunnow/permit-review-dashboard/pull/271) through [INSP3](https://github.com/kpbunnow/permit-review-dashboard/pull/275).
The [7.28 review](../../CHANGELOG.md#728) adds checks for [uncertain activity](../../tests/js/parse.test.js), [route ties](../../tests/js/arrivals.test.js), [return filters](../../tools/smoke/inspections.cjs) and [paired calibration days](../../tests/test_arrival_calibration.py).
Use synthetic cases for development and record dated, aggregate workstation
evidence for staff acceptance. Leave unavailable cases open.

### SP1 — Site Plan on-demand rendering

**Objective.** Reduce first-open and search times without losing work hidden in
collapsed records. Start with the [7.18 measurements](../PERFORMANCE.md#post-refactor-check-for-718).

**Dependencies.** Reuse M1's task selection and PERF1's list handling. Capture
a baseline before changing the renderer. Keep the one-year query unchanged.

**Implementation.** Keep all tasks in the data model. In
[rendering](../../src/js/70-rendering.js) and [filtering](../../src/js/80-filtering.js),
build only the lead task and visible matches initially. Create the other rows
when expanded. Use stable task keys to restore focus, expansion and scroll
position on refresh. Keep search, totals, copy and print independent of which
rows have been drawn.

**Acceptance criteria.** Run at least five paired before/after trials with
[`perf_baseline.cjs`](../../tools/perf_baseline.cjs) on the same machine using
2,000 records and 25,000 subtasks. Record median and p95 times, heap and page
element count. Require fewer elements and faster median first open and search.
Investigate any repeatable filter or refresh slowdown before release. In the
[Site Plan browser tests](../../tools/smoke/landuse.cjs), find a collapsed child,
clear filters while hidden, expand by keyboard and refresh. Verify the task,
date, age, order, counts, focus, copied rows and printed content against the baseline.

### SP2 — One agency remaining

**Objective.** Help staff see which single review is holding up an open Site
Plan record and who can act on it.

**Dependencies.** Use the [LM readiness assessment](../../src/js/56-land-use.js)
and shared task flags. Verify child coverage in the
[one-year workstation check](../RELEASE_ACCEPTANCE.md#site-plan-review-707) before rollout.

**Implementation.** Add a queue for one unambiguous, active, unfinished LM
Agency Verification parent with exactly one active unfinished direct child.
Require explicit completion of every other direct child. Keep uncertain or
conflicting evidence and inactive unfinished children in **Check LM workflow**.
Show the remaining task, department, assigned staff or unassigned state, age
and completed/total count. Match task, staff and department on that child.
Preserve source warnings and existing readiness rules. Add no deadline.

**Acceptance criteria.** Test one remaining child, two open children in the
same department, no children, missing flags, duplicate parents, closed records
and reopened work. Only the qualifying record appears, once. On refresh,
completing its last child moves it to **Ready to advance** if still eligible.
Reopening it reverses the move. Verify counts, filters, copy and details against
the same task and confirm a sample against Accela.

### INSP1 — Needs attention queue for Inspections

**Objective.** Let staff find unassigned inspections and possible gaps in
result entry without classifying a forecast as a missed visit.

**Dependencies.** Use IA's current-day route and result sources, the shared
completion rules and [progress logic](../../arrival_progress.py). Check retained
and cleared route orders against the [pilot cases](../DEPLOYMENT_CHECKS_2026-12-14.md#inspection-checks).

**Implementation.** Add a **Needs attention** filter to Today's routes. Include
unassigned work and stops with no result when a strictly later positive
route order has a result. Ignore ambiguous orders and same-site ties. Give each stop a reason. Show stale data, incomplete routes, unavailable
results and missing projections separately. Suppress claims that depend on
missing evidence. Keep route order and intersect with existing filters.

**Acceptance criteria.** In [inspection scenarios](../../tools/smoke/inspections.cjs),
verify each reason, duplicate prevention by stop key, a late-entered result,
reassignment and a refresh that removes a flag. An elapsed ETA alone never
flags a stop. A failed result feed cannot imply a clean board. Verify counts,
copy, print and preserved selections on empty and recovered responses.

### INSP2 — Cross-view inspection integration

**Objective.** Move between a permit and its exact inspection today without
losing the staff member's place.

**Dependencies.** Build on [7.19 parent counts](../../CHANGELOG.md#719), IA's
[identity and detail requirements](../PLAN_INSPECTION_ARRIVALS.md#41-cross-view-discovery-and-parent-details)
and the existing shared, date-scoped read. Require verified parent keys at
each entry point.

**Implementation.** Pass agency and all three Accela ID parts to the badge
and detail lookup. Include inspection ID when focusing a stop. Never join by
address or display number. List multiple stops, support route-only parents and
preserve the Accela module preference. Distinguish unchecked, empty, unavailable
and stale sources. Restore filters, scroll and focus on return.

**Acceptance criteria.** Test identical labels on different parents, two labels
on one parent, several stops, missing keys, a route-only permit and a Madison
date change. No cross-record matches or stale next-day badges. Keyboard navigation
lands on the chosen stop and returns to the originating row. Verify one shared
read across views and compare the opened record under a second staff account.

### INSP3 — Prediction accuracy calibration

**Objective.** Determine where arrival estimates run early or late and whether
a model change would improve staff guidance.

**Dependencies.** Follow [IA3](../PLAN_INSPECTION_ARRIVALS.md#5-ia3--prove-three-different-kinds-of-parity-p1)
and the [street-model runbook](../INSPECTION_STREET_MODEL.md). Obtain approved
forecast snapshots, eligible actual arrivals and matching source, model and map
versions. Agree on sample sizes and promotion thresholds before evaluating a candidate.

**Implementation.** Compare the current model and candidate on identical days
excluded from training. Score before any refit. Keep the three-minute
transition as the baseline. Use routed visits in recorded order for the primary
replay. Report all-visit replay separately. Only original snapshots can establish
what staff saw when the forecast was made. Report sample size, exclusions,
coverage, mean, median and 90th-percentile absolute error, signed
bias (predicted minus actual) and window width by trade, time of day and route
position. Flag missing original orders and small samples. Use the
[paired next-stop and interval checks](../../tests/test_arrival_calibration.py)
to compare updates with the morning baseline. Check both tails of the 75%
window and its interval score. Verify [late trips and same-site work](../../tests/test_arrival_street_integration.py)
against staff observations before changing the fitted rules.

**Acceptance criteria.** Reproduce the aggregate report from pinned inputs,
test the bias sign with known early and late arrivals and verify that training
and evaluation days do not overlap. Document a keep, change or insufficient
evidence decision against the agreed thresholds. Model activation requires
separate approval, a second-account check and a successful rollback rehearsal.

## Next development proposals

**PERF2 — measure before more latency changes.** Dropped December 23, 2026: the maintainer finds the speed sufficient ([D-77](../swarm/HISTORY.md)). Kept as a record. Objective: reduce staff waiting
without widening SQL scope or increasing database load. Instructions: use DEV1
and the existing PowerShell timing tool for repeated cold/warm runs, collect
counts/bytes/server/parse/render times and peak worker memory, and distinguish
reuse from fallback. Add safe operational counters before tuning concurrency;
an idle reaper is optional after measurements. (6.69: the counters are in the
connection checks and `--diagnose` as `sql_workers`; read them on a city PC
after a normal morning of Refreshes before choosing any tuning.) Active cancellation, close-during-start
and no-fallback-on-close regressions are implemented in 6.62. Done when measured
before/after results and failure/shutdown regressions support the chosen tuning. No city
query timings are inferred from synthetic startup improvements.

**SUP1 — keep problem reporting usable during failure.** Objective: a slow or
malformed check cannot strand the dialog or imply the wrong source failed.
Instructions: give the client a deadline, validate result/check shapes and
bounded fields, make busy/cached outcomes explicit and report active-provider
health separately from optional fallback health. Preserve preview, manual email
sending, blank-recipient behavior and sanitized automatic fields. Done when
hang, malformed-answer, retry and close/reopen fixtures pass, then the city
Outlook/clipboard path is checked without transmitting case/session details.
Status (6.67): the client deadline (`CONFIG.PROBLEM_CHECKS_TIMEOUT_MS`), shape
validation (`validDiagnostics`), the server's busy/fresh/cached answers with
their age, and per-check roles weighed against what the page loaded
(`problemCheckSummary`) are implemented; the synthetic fixtures
(`tests/test_problem_report.py`, `tests/js/problem-report.test.js`, smoke
"SUP1") pass. The city Outlook/clipboard check remains.

**CONTACT1 — preserve distinct people at shared contact points.** Objective:
consolidate one person's roles without silently combining different people who
share an office email/phone. Instructions: discover and verify stable contact
identifiers/relationships through Q3, agree fallback matching with the
maintainer, then adapt the shared contact model without rewriting record IDs.
Done when same-person Applicant/professional cases consolidate while distinct
shared-office contacts remain separate, with source/GUI checks. The current
accepted heuristic stays unchanged pending that decision.

## PERF1 — scalable Assignments and lists

6.99 keeps all records searchable, prints all matches and builds the next
batch on demand. On 2026-12-18, three alternating synthetic Chromium trials
per version with 5,000 active and 40,000 issued permits (120,000 contacts)
gave a median 13.49 s opening Issued on 6.98 and 7.43 s on 6.99. Each had
40,000 matches and 39,000 undrawn bodies after opening. Use
[scale_audit.cjs](../../tools/scale_audit.cjs) with `SCALE_ISSUED=40000` for
ongoing checks. City response times remain unmeasured by this test.

6.97 keeps full reads and compares a digest of each successful whole report
with the browser’s last parsed server copy. Identical results reuse the parsed
data with fresh metadata. This saves transfer and parsing. SQL execution time is unchanged by the digest.
Do not infer database deltas from dates. Require a reliable change sequence,
deletions, affected child records and full reconciliation before piloting
incremental SQL. Verify against the [repeatable checks](../RELEASE_ACCEPTANCE.md#repeat-for-each-release).

**Objective:** keep the approved four-task assignment enrichment fast and
correct. Other reviews and the all-active-task cleanup population were removed
by the maintainer on December 10; do not recreate a second full source.

**Evidence:** A/E shipped in [#155](https://github.com/kpbunnow/permit-review-dashboard/pull/155);
6.31 corrects provenance during the hold and person-specific history in
[#158](https://github.com/kpbunnow/permit-review-dashboard/pull/158).
Current status and remaining acceptance live in the register.

**Dependencies:** city counts and timings for 6.26 or later. The old
244,165-task / 62.7 MB / 78-second result describes the removed scope. The
[decision](../archive/PERF1_PROPOSAL.md#decision-december-10-2026) approved options A
and E; both shipped in 6.29. Site Plan uses its own opening-date window and has no formal deadlines.

**Instructions:** retain every eligible Plan, Zoning, Landmark and Local
Historic Review assignment, independent of age. Compare source and count probe,
current owners and repeated instances; measure query/serialization, transfer,
parse, render and refresh separately. Use the corrected scale driver: earlier
refresh timings could include a five-second test timeout. Validate A's bounded
hold, recovery and displayed timestamps; E's synthetic tests cover person
switches and acknowledgment scope, while its staff acceptance stays deferred.
Do not revert to the superseded hold instruction. Avoid per-row queries, truncation or
longer timeouts as substitutes for correct scope and efficient access.

**Done when:** the city confirms narrowed counts/current owners and acceptable
timings, search/count/print coverage remains exact and existing regressions
pass. Set future budgets from observed volume. Current status lives in the register.

## S1 — first real issued-permit summary

**Objective:** reuse authoritative issued identity/status/date facts independently
of review tasks. The fixed source, probe, record adapter and trial view are
implemented. The latest completed Permit Issuance task status of Issued supplies
the date; the proposed FIRST_ISSUED_DATE field proved obsolete on real data.

**Dependencies:** existing reviewed foundation and the recorded scope: live
Accela, Permitting/Building or Zoning, last 7,306 days including today, not closed (no closed date and, since 7.86, a record status other than Closed),
excluding void. The window expanded to 730 days in 6.38, to 1,097 in 6.43, to 2,193 in 7.80, to 3,654 in 7.81 and to 7,306 (twenty years) in 7.85;
6.39 optimized the candidate query. Preserve those later authorized scopes
and the written X1 decision; the latter does not prove encryption.

**Instructions:** use DEV1 for delta tests, not a repeat of completed intake.
Retest v6.17's exclusive tomorrow bound and record-count/details/metrics/loading
behavior. Verify another intended account and obtain DBA confirmation that the
chosen completed-task date is authoritative; record correction/reissue meanings
as they are established. Keep real examples local and preserve review membership,
source IDs, saved preferences and personal keys. Fixed 90-day scope stays explicit;
a future date filter must be typed, bounded and separately validated.

**Done when:** current delta checks, second-account/date-authority evidence and
explicit maintainer promotion are recorded. The earlier own-account source
acceptance remains valid for its documented scope; it does not finish these
remaining trial gates. Later issued-data scope was separately authorized;
I1 records its outstanding validation, without claiming legal expiration rules.

## I1 — issued-data and queue validation

**Objective:** make the authorized issued contacts, Assigned to Staff,
completed inspection details and six queues dependable at the twenty-year scale.
Keep one authoritative current status in the register above.

**Dependencies:** S1's fixed issued population, Q1–Q6 contracts and DEV1.
Reuse the [approved mapping plan](../PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md).
Do not add an SSRS report, a separate connection or a staff SQL editor.

**Instructions:** use a pinned no-Git preview and fixed-source live checks on
an authorized workstation. Compare safe local examples with Accela for contact
roles, the record's Assigned to Staff, inspection ID/type, completion date,
inspector, result and full comments. Check multiple same-day results (timestamp
order, not ID order), absent fields and no completed inspections. Completion
uses recorded result type: retain Failed/No Access even when Accela's disposition
says Insp Cancelled; exclude unresulted cancelled and Rescheduled entries.
Confirm the six rules: no completed inspection after >90 days issued; latest
completion >45 days ago (scheduled work stays visible); Failed, Not Ready, No Access or Not Approved >30 days ago
with no pending inspection; 21–24 calendar months since issued, inclusive;
renewal/final inspection strictly over 24 through 28 months; and close-out
strictly over 28 months, until the permit leaves the list (D-80). Every boundary day belongs to one age queue. Age is triage,
not proof of legal expiration. Test exact boundaries and pending/stale/failed
inspection-summary loads; an unavailable summary must not become zero history.

Record first load, Refresh, render and filter p95 with counts and revision,
including contacts and inspection-summary companions. The latest synthetic
37,000-issued run reduced view opening from 12.3 to 7.4 seconds and queue
switches from 0.9–1.4 to 0.7–1.1 seconds on the same cloud runner; these are
browser/mock timings, not city SQL results or a staff SLA. 6.47 retains all
records' filter evidence and builds detailed bodies only when needed. Verify
counts, search, print, keyboard access and source failure behavior before
promotion. Do not add city indexes or change permissions automatically. Keep
returned evidence to counts/timing/rule outcomes, without real rows, names,
credentials or deep links.

**Done when:** dated staff/source-owner evidence confirms those mappings,
queue boundaries, empty/failure semantics and workable page timing; defects
are corrected with synthetic regressions; and the maintainer explicitly
accepts this scope. S1's second-account/date gates remain separate.

## Parallel and later work

**N1:** follow [SA17](../STAFF_ACCEPTANCE_V5_75.md#sa17--no-review-issuance-trial-595)
and targeted SA09. Use at least five varied examples across both no-review
classes and the retained Building/Zoning record families. Exclude the reported
nonbuilding PERTEM/PTRM cases and completed/inactive issuance stages. Old
issuance exports lacking schema-3 type/stage metadata must be re-exported. Ready to issue still requires the accepted
live/fresh fee, balance, hold and prerequisite evidence. If task/status/type
semantics differ, change the fixed shared population with regression tests,
then re-check the affected items before promotion.

**Maintenance:** preserve the accepted release and apply urgent fixes before
new features. Track the [v6.03 workstation findings](../reviews/ACCEPTANCE_V6_03_2026-12-08.md)
separately from S1. The guided pass is complete, with the LM filter passed;
latest population/ownership/support changes still require city retests.
Assignments has a query-shape correction, not a verified timeout resolution.
Accela navigation has corrected browser-policy recovery and desktop handoff
handling and an accessible per-profile module control in 6.48. The maintainer's
ordinary Edge Workflow sequence passed with Permitting; desktop/cold-session/
other-account acceptance remains open. Use the [focused test](../NEXT_SESSION.md#accela-navigation-after-workflow) before
claiming Windows/Edge acceptance. All personal work/team acceptance is explicitly deferred. X2 resumes after wording approval. X1
has a written risk decision; revisit it on a scope/sensitivity change, without
claiming the connection is encrypted.

**Later, after a separate request and source intake:** additional inspection
requirements, scheduling/attempt/history features, authoritative expiration/
extension rules and new E1/E2 audiences. Existing authorized completed-result
details and the six age/inspection queues are covered by I1, not deferred.
Each needs its own authoritative fields, relationships, access, freshness and
rules. Empty results do not prove no inspection is required. Elapsed time since
issuance does not prove expiration. Any further Site Plan expansion and shared messaging
remain separate maintainer decisions. Optimize large lists after measurement;
keep search/count/print semantics honest.

