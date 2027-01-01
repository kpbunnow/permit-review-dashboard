# Development roadmap

[Permanent swarm and queue review](reviews/SWARM_AND_QUEUE_REVIEW_7_64.md) covers the 7.64 corrections and proposed next checks.

[Maintenance review](reviews/MAINTENANCE_7_82.md) covers PRs #423–442, scale testing and proposed engineering priorities.

[7.83 plan](prompts/BUILD_PLAN_7_83.md) covers the merged contact and navigation changes. Extend the cross-view tests and shared presentation helpers when decisions change. The [7.81 city measurements](swarm/HISTORY.md#781-ten-years-days-since-the-status-and-refresh-data-at-hand) cover the former ten-year queries. The current window is twenty years with the [7.86 closed-record exclusion](../CHANGELOG.md#786). Measure the current sources before raising limits.

Current runtime **[v7.97](../CHANGELOG.md#797)**. The maintainer accepted email development through [Template Studio](https://github.com/kpbunnow/permit-review-dashboard/pull/250) and owns future wording. This handoff is separate from the [Outlook release checks](RELEASE_ACCEPTANCE.md#contact-email-700). The [changes since 6.81](https://github.com/kpbunnow/permit-review-dashboard/compare/5ddd1ef5b0c82f1a00c2ff92318c62b2610aa70c...f081e3c99834203bbf41ac75724c6fc456c3b978) include direct route reads, result notes, Sign/Letter and the AM/PM group. The [maintainability review](reviews/MAINTAINABILITY_REVIEW_2026-12-12.md) covers refactoring PRs #191/#192, extension search, active-worker shutdown and release guardrails. The [earlier December 12 review](reviews/CODE_REVIEW_2026-12-12.md) covers #177–#190 and the intake/worker corrections. What each release changed is in the [changelog](../CHANGELOG.md).

The permanent development swarm keeps its own tasks, measures and the questions it raises in the [swarm backlog](swarm/BACKLOG.md) until they are decided; a decision that changes the product plan is then recorded here.

This document owns each open item's current status: what is being done now, what is next and what waits on someone. Linked plans give objectives and instructions; dated reviews (in [reviews/](reviews/)) give evidence. Finished items, the dated preamble and the closed-items table moved to [the roadmap history](archive/ROADMAP_HISTORY.md) on December 11, 2026 (6.53); their regression tests must keep passing.

## Working guides

- [No-Git SQL development loop](SQL_DEVELOPMENT_LOOP.md) and [next session, one item at a time](NEXT_SESSION.md)
- [Phase objectives and architecture](SQL_DATA_ACCESS_PLAN.md), [source registration recipe](SQL_SOURCE_RECIPE.md), [source intake template](SQL_SOURCE_INTAKE_TEMPLATE.md), [first-dataset acceptance criteria](SQL_FIRST_DATASET_CHECKLIST.md)
- [Foundation readiness and the view recipe](FOUNDATION_READINESS.md), [issued-data plan](PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md), [S1 intake](SQL_INTAKE_S1_ISSUED_SUMMARY.md), [release acceptance](RELEASE_ACCEPTANCE.md)
- [Inspections section plan (arrival projection)](PLAN_INSPECTION_ARRIVALS.md)
- Dated code reviews and acceptance records: [docs/reviews](reviews/). Finished plans and this roadmap's history: [docs/archive](archive/).

## Foundation program

The maintainer's program of January 1, 2027, FND-01 to FND-07. [Status](swarm/BACKLOG.md#foundation-program-january-1-2027), [what was done](swarm/HISTORY.md#foundation-program-january-1-2027).

## Permit Intelligence Engine and Action Center

The maintainer's directive of December 30, 2026; [plan, rule catalog and coverage](plans/PERMIT_INTELLIGENCE_ENGINE.md). It comes before the rest of the queue. Site Plan rules stay as they are until the staff's answers.

| Item | Status |
|---|---|
| PI1 facts, PI2 rules | done: Online Permits in 7.89, every other list in 7.90 |
| PI3 exceptions | done where the data supports them (7.89, 7.90); [coverage](plans/PERMIT_INTELLIGENCE_ENGINE.md#exceptions-what-the-data-supports) |
| PI4 Action Center | done (7.89, 7.90) |
| PI5 Full Details, PI7 related permits | done (7.90) |
| PI6 what changed, PI10 daily briefing | done (7.91) |
| PI8 verification, PI9 speed | done with synthetic data (7.91); the [checks on a City computer](acceptance/PERMIT_INTELLIGENCE_ACCEPTANCE.md) are not started |
| Reliability review R1 to R10: ownership, identity and old data, coverage, windows, comparison, counts, evidence, labels, accessibility, tests | done with synthetic data (7.92) |
| The maintainer's five answers: zoning-only issuance, certificates, professionals, overdue applicants, the last check | done with synthetic data (7.93); the personal last check on every computer is built (7.94, corrected in 7.95 and 7.96) and waits for a folder (TRIAL-175-C) |

The Changed card and the Daily Briefing stay on trial, and the dashboard still opens where it did, until the City computer checks are signed.

## Highest long-term priority: foundation and reusable SQL access

Preserve the accepted F1–F8 and Q1–Q6 baseline. Every new dataset should reuse
fixed query contracts, typed binding, source coverage, independent record
identity and dates, and shared selectors/details. Source-specific permission
and business-rule acceptance remain separate from software tests. Do not
rebuild the foundation or create new connections/report dependencies per view.
Verified correctness regressions take immediate priority; source measurement
and acceptance precede another view expansion.

## Where the project stands

- Use [release status](swarm/BACKLOG.md#release-status) for build, handoff and staff use. [7.87](swarm/HISTORY.md#787-needs-professional-and-permits-issued-again) adds a licensed professional check for building permits and recognizes Re-Issue Permit. Verify both on a [city PC](swarm/BACKLOG.md#city-pc-checks) before rollout.
- **P2 engineering work.** TRIAL-143-S tracks [browser diagnostics](../README.md#browser-diagnostics). Keep all scenarios and both operating systems. TRIAL-158-P now covers only applicant attribution. See [verification priorities](swarm/BACKLOG.md#p2-verification-and-reliability) for ownership and completion criteria.

- Staff accepted v5.93 SA01–SA16 on 2026-12-08; Issuance, Other reviews and
  Review history were promoted in v5.94 (Other reviews was removed in 6.26 by
  maintainer decision). Preserve that
  [acceptance record](RELEASE_ACCEPTANCE.md#v593-staff-acceptance-a6-sa01sa16-accepted).
- The accepted F1–F8 structural baseline remains closed for its scope
  ([readiness record](FOUNDATION_READINESS.md#readiness-gate-closed-2026-12-08)).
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

The [single email editor](https://github.com/kpbunnow/permit-review-dashboard/pull/255) and [one-year Site Plan changes](../CHANGELOG.md#707) are implemented. Before rollout, follow the [Site Plan acceptance steps](RELEASE_ACCEPTANCE.md#site-plan-review-707) on a city workstation. Record aggregate timing and compare the cutoff, workflow and saved filters with Accela. Earlier acceptance covers the original window only. Include the [7.18 filter and refresh fixes](../CHANGELOG.md#718) in the workstation check. For Inspections, verify the [same-day filter and tab return scenarios](../tools/smoke/inspections.cjs) in Edge alongside live progress. [SQL boundary tests](../tests/test_land_use_live.py) and [browser scenarios](../tools/smoke/landuse.cjs) use synthetic data.

## Standing rules (apply to all work)

1. **Correctness first.** Preserve R1–R10, dependency, identity, observation,
   rollback, per-view and maximum-history regressions. Reproduce failures with
   synthetic inputs and add meaningful coverage before release.
2. **Accepted behavior stays the baseline.** Source queries, rules, history
   definitions or Site Plan scope changes require targeted staff/DBA re-checks
   recorded in RELEASE_ACCEPTANCE. New data families get separate acceptance.
3. **Scope boundaries.** S1 owns the issued-permit population. The maintainer
   subsequently authorized issued contacts, completed inspections and six
   inspection/age queues (#161/#164/#166/#167/#171–#174); I1 owns their remaining source
   and GUI acceptance. Do not revert these under older deferral wording.
   Inspection requirements, new history/scheduling features, legal expiration
   or extensions still need their own request and verified mappings. N1
   remains its own trial; do not add empty placeholder tabs.
4. **Existing decisions stay.** Personal tracking stays on each computer;
   shared messaging is on hold. Keep the approved one-year Site Plan
   record-open-date window, existing warnings and no formal new deadlines.
   That window does not define S1's scope. All My work & team workstation
   acceptance is deferred at the maintainer's request. Explicit assignees win;
   only the existing narrow approved-task rule may supply missing ownership
   from an approval actor. Other actors may be displayed without becoming
   owners. The maintainer removed the visible “from approval” label in 6.32.
   Ambiguous assignee and actor names cannot disambiguate each other (6.41).
   Lifecycle/readiness flags remain independent.
5. **Architecture stays.** Standard-library runtime, PowerShell 5.1,
   Python 3.14 minimum, single built HTML, loopback/Host checks, read-only
   business data, fixed release-controlled SQL and Windows integrated sign-in.
   Preserve view/source IDs, links, saved preferences and note keys.
6. **Evidence stays separate.** Automated checks use mocks/synthetic data only.
   Do not contact city SQL/SSRS/Accela during automation or commit real rows,
   staff information, credentials or raw upstream errors. Metadata visibility
   is not proof of row-read permission or business meaning.

## Authoritative status register

This is the only current status for these IDs. Q rows describe the reviewed
software slice; real-source acceptance belongs to S1 or a later source item.

| ID | Item | Priority / status | Remaining objective and evidence | Dependencies / owner |
|---|---|---|---|---|
| OP1 | Online Permits | P1 / v7.04 implemented, city checks pending | [Review cases](reviews/ONLINE_PERMITS_REVIEW_7_03.md) covered by [issuance](../tests/js/issuance.test.js), [intake](../tests/js/intake.test.js) and [browser checks](../tools/smoke/issuance.cjs). Check queue exclusions, issuance decisions, copied reasons and recovery. Reconcile pre-exclusion daily counts with queue counts. Confirm Intake 3/5 and Needs Information 7/10 business-day warnings. | Clerical staff and DBA. N1 covers no-review acceptance. |
| DONE | Finished items: S2, DEV1, Q1–Q6, A1 | Accepted or implemented; see [the history](archive/ROADMAP_HISTORY.md#finished-register-rows) | Q1–Q6 stay the foundation every new source reuses; do not rebuild them. | — |
| HIST1 | Unfinished Historic work list | Corrected 6.40; targeted city recheck pending | Exclude approval-only Historic permits while retaining mixed unfinished reviews and completed details. Shared selector covers list, filters, counts and Metrics; source SQL remains unchanged. [Review](reviews/CODE_REVIEW_2026-12-10_HISTORIC.md) | Maintainer: approved-only and mixed-review examples |
| S1 | Issued-permit summary | Trial; maintainer source acceptance recorded on 6.13, 2026-12-09 | 5,421 permits validated and compared with Accela. v6.17 fixes future-date scope and record-view presentation. Retest that delta; confirm DBA date authority and second intended account before promotion. [Dated evidence](SQL_INTAKE_S1_ISSUED_SUMMARY.md) | Q1–Q6; maintainer/DBA; #130–#134, #139 |
| I1 | Authorized issued contacts, inspections and queue validation | Implemented 6.33–6.46; corrected 6.41–6.42/6.47/6.93; current city delta acceptance pending | Validate current twenty-year scope (7.85), six queue boundaries, contacts/staff/inspection mappings, restored filters, full print and compiled-writer timing through DEV1. 6.43 city execution measured 36,821 issued/summary rows and 70,137 contacts in 82.078/27.350/80.185 s before the compiled writer; this is timing/execution evidence, not full GUI or transport acceptance. [Instructions](#i1--issued-data-and-queue-validation), [review](reviews/CODE_REVIEW_2026-12-11_LATENCY.md) | S1 population; source owner/staff; #161/#164/#166/#167/#171–#174 |
| PERF1 | Scalable Assignments and list rendering | **Implemented 6.26/6.29; targeted refresh and row retention 6.97, Issued list improvements 6.99, city counts/refresh check pending; personal/team staff acceptance deferred** | Maintainer removed the Other reviews view rather than keep the full 244,165-task list (62.7 MB, 78 s server). 6.26 reads only Plan, Zoning, Landmark and Local Historic Review tasks; synthetic first load at today's size 1.6 s (was 11.7 s). 6.29 implements A (bounded refresh hold) and E (selected-person tracking); 6.31 keeps displayed provenance coherent and scopes history/acknowledgments by person. C is satisfied by the narrower query. [Proposal and decision](PERF1_PROPOSAL.md) | City count of the narrowed Assignments query. No further speed work ([D-77](swarm/HISTORY.md), December 23, 2026) |
| DEV2 | SQL authoring and actionable diagnostics | **Implemented 6.28; developer preflight/attribution corrected in the 5 a.m. review; city diagnostic confirmation pending** | Linked queries and probes are authored as plain SQL (`remote_batch`/`remote_count`, byte-identical output; hand-written remote blocks refused by a test); `sql_dev check` validates the full result SELECT against the view contract and unreplaced placeholders; a failed live run reports SQL error number, actual query and batch line, with an authored line only when unambiguous, never the driver message. Parameterized linked scopes keep `?` markers and bind order. [Objectives](archive/ROADMAP_HISTORY.md#dev2--sql-authoring-and-diagnostics) | DEV1; SQL Server's own compile check is DEV3's `audit --live` (city PC); a SQL Server in CI remains optional |
| DEV3 | Query health audit and baselines | **Implemented 6.91, corrected in [6.93](https://github.com/kpbunnow/permit-review-dashboard/pull/240), [phase rankings and comparisons](https://github.com/kpbunnow/permit-review-dashboard/pull/241) and [paired capture](SQL_DEVELOPMENT_LOOP.md#capture-the-city-baseline) implemented. City baseline pending** | `sql_dev audit` checks every registered query at once; offline in CI (`tests/test_sql_audit.py`): structure, contract columns, declared row key, aliases that clash without case (error 1011, the 6.85 failure) and qualifiers naming no table. `--live` on a city PC: SQL Server compiles each query without running it (`SET NOEXEC ON`), then one profiled run reports connect, query, row-reading, transfer and check times separately, rows, bytes, each column's SQL type, rows repeating the key and companion coverage (`covers`). `--write-baseline`/`--baseline` keep and compare columns, types, rows and times: a removed column or changed type with no query change is a problem; slower or far fewer rows a warning. The manifest lists every query's result columns and key. [Guide](SQL_DEVELOPMENT_LOOP.md#audit-every-query-at-once-689) | Use the [timing and DBA checklist](SQL_DEVELOPMENT_LOOP.md#measure-and-prioritize-slow-reads) in the current kit. Save a baseline, compare top three SQL and total times, and verify excluded reads. See [audit tests](../tests/test_sql_audit.py) |
| N1 | No-review issuance | P1 / trial; population retest and SA17 pending | v6.05 uses authoritative Permitting/Building or Permitting/Zoning metadata and explicitly active, unfinished Permit Issuance; no-review basis remains absent Plan/Zoning tasks or all Not Required. Schema 3 adds required type/stage fields; old exports without them are refused. Preserve reason/fee/hold/open-task evidence. [Retest](NEXT_SESSION.md#focused-correction-retest) | Staff/DBA; #125; no valid BLD no-review example accepted in this pass |
| X1 | SQL transport encryption | Written risk acceptance, 2026-12-09; revisit trigger remains | Maintainer accepted current internal-network connection and linked hop for the current low-sensitivity scope. No encryption/certificate guarantee is claimed. Revisit new sensitive data/audiences; trusted certificates remain preferred. [Decision](SQL_INTAKE_S1_ISSUED_SUMMARY.md#x1-question-6-decided-option-d) | Maintainer decision; DBA/IT for future transport changes |
| EM1 | Template eligibility and fee fields | Complete (7.00) | Match the selected queue and workflow, use the Intake balance and block unresolved fields. | [Model tests](../tests/js/dashboard.test.js) |
| EM2 | Wording and link library | Complete (7.00) | Keep approved wording separate from selection and delivery. X2 owns new wording. | [Authoring guide](ARCHITECTURE.md#contact-email) |
| EM3 | Formatted and plain text | Complete (7.00) | Render named public links and a plain alternative from the same draft. | [Message tests](../tests/test_email_drafts.py) |
| EM4 | Outlook draft handoff | Complete (7.00) | Use the local Windows handler, explicit download or plain fallback. Test after EM3. | [City pilot](RELEASE_ACCEPTANCE.md#contact-email-700) |
| EM5 | Preview, recipients and local signature | Complete (7.00) | Check To, Cc, Bcc, edits, privacy and refresh handling with EM4. | [Browser tests](../tools/smoke/historic.cjs) and [refresh](../tools/smoke/sources.cjs) |
| X2 | Future email wording | Handed to maintainer | Use [Template Studio](EMAIL_TEMPLATE_STUDIO.md) to create, review and export changes as needed. Keep disabled messages unavailable until approved. | Maintainer |
| M1 | Maintenance and refactoring | [Refactoring plan (7.07)](reviews/REFACTORING_PLAN_7_07.md): R1 done: registration fix in 7.08 and the [performance baseline](PERFORMANCE.md#refactoring-baseline-708-plan-r1) (`tools/perf_baseline.cjs`); R2 done in 7.09 (shared default/selected task and Site Plan readiness, `36-record-facts.js`); R3 done in 7.10 (row clock from the record by identity, five state groups in `60-state.js`); R4 done in 7.11 (redraw step timings, remembered day counts, per-snapshot view membership and search text; a refresh matches a fresh load); R5 done in 7.12 (one server definition per source, `source_definition`; page expectations checked against it, `sourceAgreement`; view settings declared by aspect, `VIEW_FIELDS`; a synthetic view registered, shown and removed, [ADDING_A_VIEW.md](ADDING_A_VIEW.md)); R6 done in 7.13–7.15 (registration `source_registry.py`, source fallback `source_fallback.py`, diagnostic reporting `diagnostics.py`, each with its own tests); R7 done in 7.16 ([release verification](PERFORMANCE.md#release-verification-715--716-plan-r7): faster refreshes and redraws, first issued search +0.3 s; every limit holds at its edge, and an over-limit notice now names the limit; no visible difference from 7.07 in 8 situations; [workstation checks outstanding](RELEASE_ACCEPTANCE.md#release-candidate-716-plan-r7)). Plan complete. P0 corrections and 6.97 maintenance implemented, city checks pending | Common queue dependencies and Online Permits scope, separate inspection controls, [problem reports](https://github.com/kpbunnow/permit-review-dashboard/pull/242) with preview and redaction fixes. [Release checklist](RELEASE_ACCEPTANCE.md#repeat-for-each-release). #191/#192 introduce shared parsers/track attributes and isolated worker/cache modules. 6.62 restores search for new fixed-field tracks, cancels active pooled queries on close, checks transitive package imports and gates staff artifacts on Windows Edge. Preserve earlier worker deadlines, intake clocks and live-only observations. [Refactor review](reviews/MAINTAINABILITY_REVIEW_2026-12-12.md). The maintainer confirmed the v6.49 desktop Permitting correction on 2026-12-11; restart/cold-session/other-account and upgrade-retry checks remain separate. Missing ready/hold/prerequisite cases remain blocked. [Review](reviews/CODE_REVIEW_2026-12-12.md), [acceptance](RELEASE_ACCEPTANCE.md#2026-12-11-accela-module-own-account) | Developer/staff/DBA; no live source or GUI pass inferred from mocks |
| PERF2 | Reusable-worker measurement and lifecycle | P1 / reuse implemented 6.56, recovery corrected 6.59; safe counters 6.69; further tuning dropped ([D-77](swarm/HISTORY.md)) | Active-shutdown/startup-race coverage is implemented in 6.62. 6.69 adds count-only reuse/start/failure/timeout/idle-end/fallback counters to the connection checks and `--diagnose` (`sql_worker_stats`). Measure cold/warm source timing and memory through DEV1, expose safe reuse/fallback counts, then consider idle reaping. Current 15-minute expiry is checked at next checkout, not by a timer. [Objectives](#next-development-proposals) | PERF1/DEV1; city measurements before changing concurrency or payload budgets |
| SUP1 | Actionable problem reports | Implemented 6.57; privacy copy corrected 6.60; resilience/source-awareness implemented 6.67 (hang, malformed, busy, retry and close/reopen fixtures pass) | Remaining: the city Outlook/clipboard path and a source-specific check on a city PC. Keep drafts manual and previewed. [Objectives](#next-development-proposals) | Maintainer-approved recipient; city Outlook/clipboard and source-specific acceptance |
| COPY1 | Copy list | Implemented 6.58; city Excel/Outlook acceptance pending | Verify columns, Unicode, long/capped filtered lists and formula-like values on the staff applications. Text/HTML are escaped and formula prefixes protected; contacts are excluded. Intake copy clocks share the corrected source-owned date. | Maintainer; no automatic distribution |
| CONTACT1 | Stable contact identity | P2 / proposed; source mapping and matching decision needed | The accepted email/phone heuristic can collapse different names at a shared office contact point. Prefer verified source contact IDs and explicit roles; preserve distinct people and retain legitimate Applicant/professional role consolidation. Do not change the approved heuristic until mappings/rules are confirmed. | Source owner/maintainer; synthetic shared-office and same-person fixtures |
| UX2 | Intake clean-up focus | Implemented 7.04, display acceptance pending | [Left at Intake](manual/manual.md#online-permits) groups and filters by record status. Verify saved choices, unassigned work, keyboard focus, sort order and copied rows on a 24-inch monitor at 100% and 125%. | OP1 population check and staff display check |
| UX1 | Compact display clarity | P2 / suggested, preserve approved layout | Keep the one-line default; consider a small provenance/urgency cue, clear age units and keyboard-accessible full text. New record/subject views must use their own meaningful metrics and applicability rules. | Staff feedback; 24-inch, zoom and keyboard checks; no formal Site Plan deadline change |
| IA | Inspection routes, models, progress and comparison | **Implemented through 7.40, first city training run/street-001 activation recorded 2026-12-13; current staff delta acceptance pending** | Preserve live route/actuals evidence and the first city run (27 weekdays, 37.3 vs 46.0 min replay error, 17 min early bias). Verify direct G6ACTION reads after [cleared route orders](SQL_INTAKE_IA_ROUTE_DAY.md). In 6.89 finished stops cannot receive new forecasts or borrow another inspection's projection. 6.90 defers layout for offscreen inspectors in both views. 6.93 keeps saved choices through an empty start, includes folded rows in print and [limits comparison work](../tests/test_work_states.py) to relevant records. Check [late-day projections](INSPECTION_STREET_MODEL.md#what-changes-in-740) before and after the planned finish, including a stop with fallback travel. Verify refresh position, keyboard navigation and printing on a pilot workstation. See [progress](../tests/test_arrival_progress.py), [matching](../tests/test_arrival_review.py) and [board tests](../tools/smoke/inspections.cjs). Existing model schemas 1/2 and three-minute transitions remain supported; installing the app activates nothing. Next: [deployment checks](DEPLOYMENT_CHECKS_2026-12-14.md), Q-7, second account, query-load and actual comparison/promotion evidence; then composite-parent/lifecycle work and SA18. [Final review](reviews/FINAL_DEPLOYMENT_REVIEW_2026-12-13.md), [remaining plan](PLAN_INSPECTION_ARRIVALS.md) | Maintainer/source owner: city run, current model and matching checks; staff: second account/SA18; developer: preserve F/Q foundation |
| SP1 | [Site Plan on-demand rendering](#sp1--site-plan-on-demand-rendering) | P1 / **implemented in 7.20**; staff PC timing pending ([results](PERFORMANCE.md#site-plan-on-demand-rendering-720-sp1)) | Reduce page size and speed up first open and search while keeping all tasks searchable. | M1, PERF1 / developer |
| SP2 | [One agency remaining](#sp2--one-agency-remaining) | P1 / **implemented in 7.21**; one-year child coverage and an Accela sample check pending ([acceptance](RELEASE_ACCEPTANCE.md#site-plan-review-707)) | Identify the last unfinished LM review and its owner. | LM workflow evidence / developer and Site Plan staff |
| INSP1 | [Needs attention queue for Inspections](#insp1--needs-attention-queue-for-inspections) | P1 / **implemented in 7.22**; check retained and cleared route orders on a city PC | Surface unassigned stops and gaps in result entry. | IA progress and route evidence / developer and inspection staff |
| INSP2 | [Cross-view inspection integration](#insp2--cross-view-inspection-integration) | P2 / **implemented in 7.23**; second staff account and pilot workstation check pending | Open the exact inspection from a permit and return to the same row. | IA parent identity / developer and pilot staff |
| INSP3 | [Prediction accuracy calibration](#insp3--prediction-accuracy-calibration) | P2 / **tool implemented in 7.24, extended in 7.40** ([runbook](INSPECTION_STREET_MODEL.md#calibrate-before-changing-the-model-724-insp3)); thresholds to agree, city-PC run and decision pending | Measure error and bias on held-out days before changing the model. | IA3 and original forecasts / maintainer and source owner |
| CO1 | Certificate of Occupancy tab | P1 / **trial implemented in [7.26](https://github.com/kpbunnow/permit-review-dashboard/pull/278), corrected in [7.27](https://github.com/kpbunnow/permit-review-dashboard/pull/279)**; 7.41 adds contacts, Days from the task start and Final inspectors ([city check](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#contacts-task-start-and-inspectors-741) pending). Aggregate probes confirmed on 2026-12-19. [7.46](../CHANGELOG.md#746) checks task evidence, ties and date sources. Full SQL Server query and staff comparisons pending. | Include all ages of issued BLDNRC and BLDNCC until task completion. Invoiced COO1 permits split into Ready and Waiting. An active, unfinished task without an invoice is clean-up (7.42: a task not yet active no longer counts). [Rules and workstation checks](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#after-the-probe-run) | Maintainer, DBA and clerical staff |
| CO2 | [Certificate decision and scale audit](#co2--certificate-decision-and-scale-audit) | P1 / **synthetic audit done (7.31)**. City acceptance and three owner decisions pending | Verify every stage from related records and payments to staff decisions and recovery. | CO1, M1, Q1–Q6 and source owner |
| DV1 | [Ready to Issue and no-review decisions](DECISION_VERIFICATION.md#dv1--ready-to-issue-and-no-review-issuance) | P1 / **synthetic verification done**; city check and six owner decisions pending | Hand-written cases and a five-step refresh sequence run through the registered `ISSUANCE_SQL`, its three probes, the server's answer checks, the page and the browser. No product defect found. | OP1, N1, CO2 method / maintainer, DBA, clerical staff |
| DV2 | [Online intake queues](DECISION_VERIFICATION.md#dv2--online-intake) | P1 / **synthetic verification done**; city check and three owner decisions pending | Hand-written cases on a fixed clock and a submission-to-issuance sequence run through `INTAKE_SQL`, its four probes, the server's checks, the page (queue, age, warning, views, contacts, daily counts) and the browser. No product defect; the daily counts' Building Code difference is pinned for OP1. | DV1, OP1 / maintainer and clerical staff |
| DV3 | [Issued permits and inspections](DECISION_VERIFICATION.md#dv3--issued-permits-and-inspections) | P1 / **synthetic verification done**; city check and five owner decisions pending | Hand-written cases on a fixed clock run through `ISSUED_SQL`, `ISSUED_INSPECTIONS_SQL`, `INSPECTIONS_SQL`, six probes, the server's checks and row budget, the page (views, cards, summary, latest inspection, history) and the browser. Case H03 covers the 7.32 correction for results within the same second. | DV1 / maintainer and inspection staff |
| DV4 | [Site Plan Review](DECISION_VERIFICATION.md#dv4--site-plan-review) | P1 / **synthetic verification done**; city check and five owner decisions pending | Hand-written cases and filter checks on a fixed clock run through `LAND_USE_LIVE_SQL`, its probe, the server's checks, the page (list, tasks, LM verdict, remaining agency, ages, filters) and the browser. No product defect found. | DV1 / maintainer and planning staff |
| DV5 | [Building Code, Zoning, Sign/Letter, Historic](DECISION_VERIFICATION.md#dv5--building-code-zoning-signletter-and-historic) | P1 / **synthetic verification done**; city check and five owner decisions pending | Hand-written cases on a fixed clock run through `ACTIVE_WORKFLOW_SQL`, `TASKS_SQL`, `HISTORIC_SQL`, the probes, the server's checks, the page (views, categories, current assignment, record and task counts) and the browser. No product defect found. | DV1 / maintainer and review staff |
| DV6 | [Inspections](DECISION_VERIFICATION.md#dv6--inspections) | P2 / **synthetic verification done**; accuracy and four owner decisions pending the city check | Hand-written parents on a fixed clock and hand-written model run through `ROUTE_DAY_SQL`, `INSPECTION_ACTUALS_SQL`, the probes, the server's checks and arrival runtime, the page (board, Needs attention, Copy list, earlier day) and the browser; lab reference vectors through the route query. No product defect found; no model trained or activated. | DV1 / developer |
| DV7 | [Coverage register and CI summary](DECISION_VERIFICATION.md#dv7--coverage-register-and-ci-summary) | P1 / **done** | `docs/DECISION_COVERAGE.json` maps every phase, view, served source, stage, input variation and recovery case to named tests; `tools/decision_replay.py` replays everything, a phase, a view or one case and seed; CI adds the summary; a new view or source without a phase fails. | DV1–DV6 / developer |
| IPERF | [Issued Permits performance](PERFORMANCE.md#issued-permits-performance-733-iperf) | P1 / **done offline (7.33)**. Staff PC timing pending | Open −36%, Next Inspection queue −46%, search −35%, refresh one −44%, refresh all −50% on 50,000 synthetic permits (10 paired runs each); 0 parity differences; three single-run control p95 values over 5% investigated as noise. | DV3 / developer |
| E1 | Additional inspection audience | Later / deferred | Discover a new audience and its authorization after a separate request; current staff inspection details/queues are I1. | Maintainer |
| E2 | Enforcement audience | Later / deferred | Discover needs and enforce access at the query boundary after a separate request. | Maintainer |

## Next actions

For the next swarm assignments, see the [ranked follow-up after 7.54](reviews/SWARM_NEXT_2026-12-24.md).

See the [proposed swarm priorities after 7.52](reviews/SWARM_PRIORITIES_2026-12-23.md) for the Online Permits retest, remaining trial order, Full details, missing-data checks and Site Plan location evidence. Keep the coordinator's pause and all approval gates.

**Before wider rollout** use the [updated pilot checklist](DEPLOYMENT_CHECKS_2026-12-14.md), pin the application/model, keep rollback ready and record the second-account, Q-7, live-progress and comparison results. Failed or unavailable cases remain Fail/Blocked. Keep existing defaults; use explicit per-computer switches if a pilot feature needs to be held. Freeze new features during this check. Automated evidence does not promote S1/I1/N1/OP1 or IA acceptance.

**Certificate trial, decision checks and performance**

1. Confirm the three trial rules with the source owner and run the [city comparison](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#after-the-probe-run) under both pilot accounts.
2. Keep the trial label until CO1 is accepted. Reproduce discrepancies with synthetic data before changing a decision.
3. Follow the [city check](DECISION_VERIFICATION.md#city-check) for DV1–DV6. Resolve the listed owner questions with dated evidence. Use the [DV7 replay](https://github.com/kpbunnow/permit-review-dashboard/pull/291) to reproduce differences offline.
4. For IPERF, collect staff workstation open and refresh timings during the pilot. Use the [offline follow-up plan](ISSUED_STAFF_WORKFLOW_PLAN.md) to test record consistency and improve how staff read inspection results before adding more caching. Phases A (ownership checks across refreshes, 7.37), D (faster search clearing, 7.38; opt-in search across all views, 7.39), B (row reasons and inspection results, 7.35) and C (more working space, 7.36) are done offline; staff should confirm the wording and layout in the pilot.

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

**Continue IA from the recorded city run.** Complete the [remaining intake comparisons](SQL_INTAKE_IA_ROUTE_DAY.md) and [pilot checks](PLAN_INSPECTION_ARRIVALS.md#10-recommended-next-development-slices). Preserve the active model and current settings during validation. Training and activation remain separate decisions.

**Finish the [Site Plan and Inspections checks](#site-plan-and-inspections-development)** on a staff PC. Measure SP1, compare SP2 and INSP1 with Accela, verify INSP2 under a second account and agree INSP3 thresholds before scoring. Keep the current model active.

1. **Validate Online Permits and the display on a city PC (OP1, UX2).**
   Compare unfiltered BLD queues with Accela, including Historic-only
   records and Building Code, Zoning and Sign/Letter exclusions. Follow the
   [count reconciliation](reviews/ONLINE_PERMITS_REVIEW_7_03.md#reconcile-intake-counts).
   Verify fees, holds and open tasks before relying on the ready count.
   Check copied statuses in Excel and Outlook without sending. Confirm the
   Permitting default on cold sign-in, desktop and another account. Preserve
   explicit saved choices and the maintainer's recorded v6.49 correction.
2. **Validate latency and recovery through DEV1.** Preview the pinned latest
   revision without installing a staff package. In Inspections, check saved
   filters after an empty read and compare folded Earlier day print with Copy list.
   In Issued permits, confirm that inspection counts return after a full refresh.
   See the [inspection](../tools/smoke/inspections.cjs) and [issuance](../tools/smoke/issuance.cjs) scenarios.
   Compare At Permit Issuance and
   Issued loading with the compiled writer, note server/parse/render/filter
   timings, then switch repeatedly between families and queues. Check saved
   staff filters, later-batch search, Show more, complete filtered printing
   and focus. Compare cold/warm reused-worker timings with the prior isolated
   path and verify cancelled/failed reads recover. Follow [the targeted checklist](NEXT_SESSION.md#latency-correction-spot-checks-647).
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
   Assignments/Refresh measurements and the [DEV3 paired baseline](SQL_DEVELOPMENT_LOOP.md#capture-the-city-baseline). Compare issued, issued_contacts and issued_inspections with the page timings. If city SQL remains
   slow after the compiled writer, obtain source/query-plan evidence before
   changing fixed queries or indexes. If browser time dominates, profile the
   model/parse and retained filter metadata before another view expansion.

Use additional development capacity for the [compute work plan](DEVELOPMENT_COMPUTE_PLAN.md):
repeatable synthetic scale/recovery checks and GUI compatibility (DEV2 is done). Keep
live database checks manual on the authorized city workstation.

## Certificate of Occupancy development

### CO2 — Certificate decision and scale audit

**Objective.** Catch a false Ready, an incorrect clean-up action or a missing permit before staff rely on this view. The [original count of 508](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#results-city-pc-2026-12-19) predates the payment check. It is not an acceptance target.

**Dependencies.** Use the [CO1 rules](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md), [registered source](SOURCE_MANIFEST.json) and the [no-Git kit](SQL_DEVELOPMENT_LOOP.md). The maintainer confirmed that one fully paid active invoiced COO1 or (D-102) ZNCOO line is enough. A commercial permit without a Fire Inspection task stays Ready with a manual-check flag if every other requirement passes. Confirm conflicting Fire decisions and reopened certificate tasks with the owner. Keep all ages and the on-demand read.

**Implementation order and compute allocation**

1. **60% on decision accuracy.** Build a seeded synthetic case table with independently specified expected groups, reasons, flags and removals. Extend the [SQL probes](../tests/test_co_probes.py) and [verdict tests](../tests/js/certificates.test.js) to consume it. Cover split payments, credits, voids, two linked permits of one trade, ties on Final date, subsequent failure, rescheduling, unrelated records, absent Fire, no task and conflicting IDs. Shuffle rows and add duplicates. Compare by full parent key. Report the first differing stage and seed.
2. **25% on the staff workflow.** Feed the same cases through the XML reader and [browser scenarios](../tools/smoke/issuance.cjs). Compare row, card, detail, search, copy and print. Test payment, task completion, reopen, malformed evidence, timeout, old copy and recovery with a detail window open and a filter selected.
3. **15% on load and recovery.** Extend [browser timings](../tools/perf_baseline.cjs) with 5,279 synthetic permits and a 20,000-row case with multiple trades. Use [server limits](../tools/stress_limits.py) for the 8,192-character and 32 MiB edges. Record five paired cold and warm runs on the same machine, reporting median and p95 for first open, search and refresh, plus heap and element counts. Investigate repeatable slowdowns before changing limits.

**Automated acceptance.** Every valid permit appears once in its expected group. Completed records disappear unless there is an active open task. Uncertain reopenings stay in Waiting. Require zero unexplained differences or false Ready decisions. An over-limit response is rejected whole. Failed refreshes offer no issuance or close instruction. Recovery clears the warning and restores the correct group without clearing filters. Save the seed, revision and aggregate results.

**Evidence.** The [7.31 results](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#decision-audit-729-co2) cover 247 synthetic cases including uncertain reopenings and malformed links. The [SQL tests](../tests/test_co_cases.py), [page tests](../tests/js/co-cases.test.js) and [browser scenarios](../tools/smoke/issuance.cjs) check the same cases. The [current cases](../tools/make_co_cases.py) also cover active-task eligibility and plain trade names. [Page regressions](../tests/js/certificates.test.js) check missing and contradictory evidence. The [scale timings](PERFORMANCE.md#certificate-of-occupancy-at-scale-729-co2) are from 7.29. Confirm conflicting Fire tasks, reopening dates and zero-dollar fees with the owner.

**City acceptance.** The source owner runs the full read-only query and counts at the same cutoff on a city PC. Two staff accounts check each group and exceptions against Accela using the [intake checklist](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#after-the-probe-run). Record dated totals, reasons for differences, timings and unresolved cases only. A missing sample remains pending. Keep any unexplained false Ready out of wider rollout.

## Decision verification

The plan is [DASHBOARD_DECISION_VERIFICATION_PROMPT.md](DASHBOARD_DECISION_VERIFICATION_PROMPT.md); the method, inventory, results and city check are in [DECISION_VERIFICATION.md](DECISION_VERIFICATION.md). Each phase is synthetic and offline, with hand-written expectations, the registered query run through [`tools/sql_emulate.py`](../tools/sql_emulate.py), the page's own reader and decisions, and browser scenarios. City acceptance stays separate.

- **DV3.** Issued permits and inspections: [SQL, probe and server stage](../tests/test_issued_cases.py), [page stage](../tests/js/issued-cases.test.js), browser scenario in the same area. Owner decisions: same-day order, undated results, what counts as Failed, re-issue, permits past 36 months.
- **DV4.** Site Plan Review: [SQL, probe and server stage](../tests/test_site_plan_cases.py), [page stage](../tests/js/site-plan-cases.test.js), browser scenario in `tools/smoke/landuse.cjs`. Owner decisions: one unnamed task refuses the answer, Task type spellings, two-parent subprocess, Approved text on an open parent, no age limits.
- **DV5.** Building Code, Zoning, Sign/Letter and Historic: [SQL, probe and server stage](../tests/test_review_cases.py), [page stage](../tests/js/review-cases.test.js), browser scenario in `tools/smoke/filters.cjs`. Owner decisions: Approved with Conditions, Ready in Zoning, empty versus NULL status, conflicting rows, unassigned open tasks.
- **DV6.** Inspections: [SQL, probe, server and runtime stage](../tests/test_arrival_cases.py), [page stage](../tests/js/arrival-cases.test.js), browser scenario in `tools/smoke/inspections.cjs`. Owner decisions: an inspection added after a cleared order, earlier-day comparisons cover the remaining route, Needs attention without a readable time, results entered the next day. Actual accuracy is for the city check.
- **DV7.** Coverage register [`DECISION_COVERAGE.json`](DECISION_COVERAGE.json), checked by [`test_decision_coverage.py`](../tests/test_decision_coverage.py) and [`decision-coverage.test.js`](../tests/js/decision-coverage.test.js); replay with `python tools/decision_replay.py`. Tabs and line breaks added to every phase's respelled input.
- **DV2.** Online intake: [SQL and probe stage](../tests/test_intake_cases.py), [page stage](../tests/js/intake-cases.test.js), browser scenarios in the same area. Owner decisions: same-day Intake tasks, record-status requests, resubmission ageing; OP1 daily-count reconciliation.
- **DV1.** Ready to Issue and no-review issuance: [SQL and probe stage](../tests/test_issuance_cases.py), [page stage](../tests/js/issuance-cases.test.js), [browser scenarios](../tools/smoke/issuance.cjs). Owner decisions: inactive unfinished reviews, balance authority, hold severities, PERTEM recorded as Building, Zoning-type BLD records, two issuance tasks.

## Site Plan and Inspections development

Follow the [status register](#authoritative-status-register) for priority and
ownership. The five merged changes span [SP1](https://github.com/kpbunnow/permit-review-dashboard/pull/271) through [INSP3](https://github.com/kpbunnow/permit-review-dashboard/pull/275).
The [7.28 review](../CHANGELOG.md#728) adds checks for [uncertain activity](../tests/js/parse.test.js), [route ties](../tests/js/arrivals.test.js), [return filters](../tools/smoke/inspections.cjs) and [paired calibration days](../tests/test_arrival_calibration.py).
Use synthetic cases for development and record dated, aggregate workstation
evidence for staff acceptance. Leave unavailable cases open.

### SP1 — Site Plan on-demand rendering

**Objective.** Reduce first-open and search times without losing work hidden in
collapsed records. Start with the [7.18 measurements](PERFORMANCE.md#post-refactor-check-for-718).

**Dependencies.** Reuse M1's task selection and PERF1's list handling. Capture
a baseline before changing the renderer. Keep the one-year query unchanged.

**Implementation.** Keep all tasks in the data model. In
[rendering](../src/js/70-rendering.js) and [filtering](../src/js/80-filtering.js),
build only the lead task and visible matches initially. Create the other rows
when expanded. Use stable task keys to restore focus, expansion and scroll
position on refresh. Keep search, totals, copy and print independent of which
rows have been drawn.

**Acceptance criteria.** Run at least five paired before/after trials with
[`perf_baseline.cjs`](../tools/perf_baseline.cjs) on the same machine using
2,000 records and 25,000 subtasks. Record median and p95 times, heap and page
element count. Require fewer elements and faster median first open and search.
Investigate any repeatable filter or refresh slowdown before release. In the
[Site Plan browser tests](../tools/smoke/landuse.cjs), find a collapsed child,
clear filters while hidden, expand by keyboard and refresh. Verify the task,
date, age, order, counts, focus, copied rows and printed content against the baseline.

### SP2 — One agency remaining

**Objective.** Help staff see which single review is holding up an open Site
Plan record and who can act on it.

**Dependencies.** Use the [LM readiness assessment](../src/js/56-land-use.js)
and shared task flags. Verify child coverage in the
[one-year workstation check](RELEASE_ACCEPTANCE.md#site-plan-review-707) before rollout.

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
completion rules and [progress logic](../arrival_progress.py). Check retained
and cleared route orders against the [pilot cases](DEPLOYMENT_CHECKS_2026-12-14.md#inspection-checks).

**Implementation.** Add a **Needs attention** filter to Today's routes. Include
unassigned work and stops with no result when a strictly later positive
route order has a result. Ignore ambiguous orders and same-site ties. Give each stop a reason. Show stale data, incomplete routes, unavailable
results and missing projections separately. Suppress claims that depend on
missing evidence. Keep route order and intersect with existing filters.

**Acceptance criteria.** In [inspection scenarios](../tools/smoke/inspections.cjs),
verify each reason, duplicate prevention by stop key, a late-entered result,
reassignment and a refresh that removes a flag. An elapsed ETA alone never
flags a stop. A failed result feed cannot imply a clean board. Verify counts,
copy, print and preserved selections on empty and recovered responses.

### INSP2 — Cross-view inspection integration

**Objective.** Move between a permit and its exact inspection today without
losing the staff member's place.

**Dependencies.** Build on [7.19 parent counts](../CHANGELOG.md#719), IA's
[identity and detail requirements](PLAN_INSPECTION_ARRIVALS.md#41-cross-view-discovery-and-parent-details)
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

**Dependencies.** Follow [IA3](PLAN_INSPECTION_ARRIVALS.md#5-ia3--prove-three-different-kinds-of-parity-p1)
and the [street-model runbook](INSPECTION_STREET_MODEL.md). Obtain approved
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
[paired next-stop and interval checks](../tests/test_arrival_calibration.py)
to compare updates with the morning baseline. Check both tails of the 75%
window and its interval score. Verify [late trips and same-site work](../tests/test_arrival_street_integration.py)
against staff observations before changing the fitted rules.

**Acceptance criteria.** Reproduce the aggregate report from pinned inputs,
test the bias sign with known early and late arrivals and verify that training
and evaluation days do not overlap. Document a keep, change or insufficient
evidence decision against the agreed thresholds. Model activation requires
separate approval, a second-account check and a successful rollback rehearsal.

## Next development proposals

**PERF2 — measure before more latency changes.** Dropped December 23, 2026: the maintainer finds the speed sufficient ([D-77](swarm/HISTORY.md)). Kept as a record. Objective: reduce staff waiting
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
[scale_audit.cjs](../tools/scale_audit.cjs) with `SCALE_ISSUED=40000` for
ongoing checks. City response times remain unmeasured by this test.

6.97 keeps full reads and compares a digest of each successful whole report
with the browser’s last parsed server copy. Identical results reuse the parsed
data with fresh metadata. This saves transfer and parsing. SQL execution time is unchanged by the digest.
Do not infer database deltas from dates. Require a reliable change sequence,
deletions, affected child records and full reconciliation before piloting
incremental SQL. Verify against the [repeatable checks](RELEASE_ACCEPTANCE.md#repeat-for-each-release).

**Objective:** keep the approved four-task assignment enrichment fast and
correct. Other reviews and the all-active-task cleanup population were removed
by the maintainer on December 10; do not recreate a second full source.

**Evidence:** A/E shipped in [#155](https://github.com/kpbunnow/permit-review-dashboard/pull/155);
6.31 corrects provenance during the hold and person-specific history in
[#158](https://github.com/kpbunnow/permit-review-dashboard/pull/158).
Current status and remaining acceptance live in the register.

**Dependencies:** city counts and timings for 6.26 or later. The old
244,165-task / 62.7 MB / 78-second result describes the removed scope. The
[decision](PERF1_PROPOSAL.md#decision-december-10-2026) approved options A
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
Reuse the [approved mapping plan](PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md).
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

**N1:** follow [SA17](STAFF_ACCEPTANCE_V5_75.md#sa17--no-review-issuance-trial-595)
and targeted SA09. Use at least five varied examples across both no-review
classes and the retained Building/Zoning record families. Exclude the reported
nonbuilding PERTEM/PTRM cases and completed/inactive issuance stages. Old
issuance exports lacking schema-3 type/stage metadata must be re-exported. Ready to issue still requires the accepted
live/fresh fee, balance, hold and prerequisite evidence. If task/status/type
semantics differ, change the fixed shared population with regression tests,
then re-check the affected items before promotion.

**Maintenance:** preserve the accepted release and apply urgent fixes before
new features. Track the [v6.03 workstation findings](reviews/ACCEPTANCE_V6_03_2026-12-08.md)
separately from S1. The guided pass is complete, with the LM filter passed;
latest population/ownership/support changes still require city retests.
Assignments has a query-shape correction, not a verified timeout resolution.
Accela navigation has corrected browser-policy recovery and desktop handoff
handling and an accessible per-profile module control in 6.48. The maintainer's
ordinary Edge Workflow sequence passed with Permitting; desktop/cold-session/
other-account acceptance remains open. Use the [focused test](NEXT_SESSION.md#accela-navigation-after-workflow) before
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

## External inputs and owners

| Owner | Input | Unblocks |
|---|---|---|
| Maintainer/staff | Post-install spot checks; narrowed Assignments and Refresh timing/counts; S1 delta/second-account checks | PERF1 close-out and S1 trial promotion; S2 is accepted |
| DBA/source owner | Confirm chosen issued-task date; intended-role access; Assignments query plans/indexes | S1 remaining authority gate; PERF1; future datasets |
| DBA/IT | Future trusted transport/least-privilege changes if scope changes | X1 revisit; current written risk acceptance stands |
| Staff/DBA | SA17 and targeted SA09 for expanded no-review types | N1 promotion |
| Maintainer | Template wording; deferred feature requests; deployment/share permissions | X2, future features and distribution |
| SSRS owners (optional) | Existing fallback publication/column stability | Fallbacks only; S1 needs no report |

## How to deliver an item

1. Read AGENTS and the current register. Reproduce defects synthetically;
   preserve concurrent repository work and check current main.
2. Submit focused PRs with meaningful regression coverage, build/lint/tests
   and relevant browser checks; keep committed HTML current and bump runtime
   VERSION/CHANGELOG for runtime changes.
3. State Windows/city-PC limits, with separate dated real-source acceptance.
   Never mark permissions, SQL semantics or business rules accepted from mocks.
4. Recheck expected PR head and current base; merge only after all required
   checks pass. Record PR/test evidence here or in the dated review.
