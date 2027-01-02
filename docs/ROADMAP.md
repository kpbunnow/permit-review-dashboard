# Development roadmap

What is planned and why. Each fact has one home:

| Question | Where |
|---|---|
| Which version is approved, merged, built or in use | [release status](swarm/BACKLOG.md#release-status) |
| What is being worked on, and what waits for the maintainer | [swarm backlog](swarm/BACKLOG.md#now) |
| What each release changed | [changelog](../CHANGELOG.md) |
| Where each product item stands | the [register](#authoritative-status-register) below |
| How an item was to be built, and how it is accepted | [item plans](plans/ROADMAP_ITEMS.md), [release acceptance](RELEASE_ACCEPTANCE.md) |
| Decisions taken | [HISTORY](swarm/HISTORY.md) |
| Everything else | the [documentation index](README.md) |

## Next actions

**Development freeze** since January 1, 2027, for the release candidate, now 8.04 ([what may still be done](swarm/HISTORY.md#architecture-consolidation-january-1-2027)). ARCH-01 to ARCH-08 are completed.

1. **The [checks of 8.04 on a City computer](acceptance/RELEASE_CANDIDATE_ACCEPTANCE.md)**: every query, each list
   against Accela, the [Action Center](acceptance/PERMIT_INTELLIGENCE_ACCEPTANCE.md), a workday, and a second person. Everything marked "city check pending" in the register waits for it.
2. **Site Plan answers from staff** (January 5, 2027). No Site Plan rule changes before them.
3. **Staff use 8.04**, after the maintainer signs those checks and publishes it. Nothing else is started without a request.

New views and sources wait until the City computer session is recorded. A verified defect comes before all of this.

## Permit Intelligence Engine and Action Center

The maintainer's directive of December 30, 2026; [plan, rule catalog and coverage](plans/PERMIT_INTELLIGENCE_ENGINE.md). Site Plan rules stay as they are until the staff's answers.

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
7. **Before wider rollout** use the [updated pilot checklist](DEPLOYMENT_CHECKS_2026-12-14.md),
   pin the application/model, keep rollback ready and record the second-account, Q-7,
   live-progress and comparison results. Failed or unavailable cases remain
   Fail/Blocked. Keep existing defaults; use explicit per-computer switches if a pilot
   feature needs to be held. Freeze new features during this check. Automated evidence
   does not promote S1/I1/N1/OP1 or IA acceptance.

## Authoritative status register

This is the only current status for these IDs. Q rows describe the reviewed
software slice; real-source acceptance belongs to S1 or a later source item.

| ID | Item | Priority / status | Remaining objective and evidence | Dependencies / owner |
|---|---|---|---|---|
| OP1 | Online Permits | P1 / v7.04 implemented, city checks pending | [Review cases](reviews/ONLINE_PERMITS_REVIEW_7_03.md) covered by [issuance](../tests/js/issuance.test.js), [intake](../tests/js/intake.test.js) and [browser checks](../tools/smoke/issuance.cjs). Check queue exclusions, issuance decisions, copied reasons and recovery. Reconcile pre-exclusion daily counts with queue counts. Confirm Intake 3/5 and Needs Information 7/10 business-day warnings. | Clerical staff and DBA. N1 covers no-review acceptance. |
| DONE | Finished items: S2, DEV1, Q1–Q6, A1 | Accepted or implemented; see [the history](archive/ROADMAP_HISTORY.md#finished-register-rows) | Q1–Q6 stay the foundation every new source reuses; do not rebuild them. | — |
| HIST1 | Unfinished Historic work list | Corrected 6.40; targeted city recheck pending | Exclude approval-only Historic permits while retaining mixed unfinished reviews and completed details. Shared selector covers list, filters, counts and Metrics; source SQL remains unchanged. [Review](reviews/CODE_REVIEW_2026-12-10_HISTORIC.md) | Maintainer: approved-only and mixed-review examples |
| S1 | Issued-permit summary | Trial; maintainer source acceptance recorded on 6.13, 2026-12-09 | 5,421 permits validated and compared with Accela. v6.17 fixes future-date scope and record-view presentation. Retest that delta; confirm DBA date authority and second intended account before promotion. [Dated evidence](SQL_INTAKE_S1_ISSUED_SUMMARY.md) | Q1–Q6; maintainer/DBA; #130–#134, #139 |
| I1 | Authorized issued contacts, inspections and queue validation | Implemented 6.33–6.46; corrected 6.41–6.42/6.47/6.93; current city delta acceptance pending | Validate current twenty-year scope (7.85), six queue boundaries, contacts/staff/inspection mappings, restored filters, full print and compiled-writer timing through DEV1. 6.43 city execution measured 36,821 issued/summary rows and 70,137 contacts in 82.078/27.350/80.185 s before the compiled writer; this is timing/execution evidence, not full GUI or transport acceptance. [Instructions](plans/ROADMAP_ITEMS.md#i1--issued-data-and-queue-validation), [review](reviews/CODE_REVIEW_2026-12-11_LATENCY.md) | S1 population; source owner/staff; #161/#164/#166/#167/#171–#174 |
| PERF1 | Scalable Assignments and list rendering | **Implemented 6.26/6.29; targeted refresh and row retention 6.97, Issued list improvements 6.99, city counts/refresh check pending; personal/team staff acceptance deferred** | Maintainer removed the Other reviews view rather than keep the full 244,165-task list (62.7 MB, 78 s server). 6.26 reads only Plan, Zoning, Landmark and Local Historic Review tasks; synthetic first load at today's size 1.6 s (was 11.7 s). 6.29 implements A (bounded refresh hold) and E (selected-person tracking); 6.31 keeps displayed provenance coherent and scopes history/acknowledgments by person. C is satisfied by the narrower query. [Proposal and decision](archive/PERF1_PROPOSAL.md) | City count of the narrowed Assignments query. No further speed work ([D-77](swarm/HISTORY.md), December 23, 2026) |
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
| PERF2 | Reusable-worker measurement and lifecycle | P1 / reuse implemented 6.56, recovery corrected 6.59; safe counters 6.69; further tuning dropped ([D-77](swarm/HISTORY.md)) | Active-shutdown/startup-race coverage is implemented in 6.62. 6.69 adds count-only reuse/start/failure/timeout/idle-end/fallback counters to the connection checks and `--diagnose` (`sql_worker_stats`). Measure cold/warm source timing and memory through DEV1, expose safe reuse/fallback counts, then consider idle reaping. Current 15-minute expiry is checked at next checkout, not by a timer. [Objectives](plans/ROADMAP_ITEMS.md#next-development-proposals) | PERF1/DEV1; city measurements before changing concurrency or payload budgets |
| SUP1 | Actionable problem reports | Implemented 6.57; privacy copy corrected 6.60; resilience/source-awareness implemented 6.67 (hang, malformed, busy, retry and close/reopen fixtures pass) | Remaining: the city Outlook/clipboard path and a source-specific check on a city PC. Keep drafts manual and previewed. [Objectives](plans/ROADMAP_ITEMS.md#next-development-proposals) | Maintainer-approved recipient; city Outlook/clipboard and source-specific acceptance |
| COPY1 | Copy list | Implemented 6.58; city Excel/Outlook acceptance pending | Verify columns, Unicode, long/capped filtered lists and formula-like values on the staff applications. Text/HTML are escaped and formula prefixes protected; contacts are excluded. Intake copy clocks share the corrected source-owned date. | Maintainer; no automatic distribution |
| CONTACT1 | Stable contact identity | P2 / proposed; source mapping and matching decision needed | The accepted email/phone heuristic can collapse different names at a shared office contact point. Prefer verified source contact IDs and explicit roles; preserve distinct people and retain legitimate Applicant/professional role consolidation. Do not change the approved heuristic until mappings/rules are confirmed. | Source owner/maintainer; synthetic shared-office and same-person fixtures |
| UX2 | Intake clean-up focus | Implemented 7.04, display acceptance pending | [Left at Intake](manual/manual.md#online-permits) groups and filters by record status. Verify saved choices, unassigned work, keyboard focus, sort order and copied rows on a 24-inch monitor at 100% and 125%. | OP1 population check and staff display check |
| UX1 | Compact display clarity | P2 / suggested, preserve approved layout | Keep the one-line default; consider a small provenance/urgency cue, clear age units and keyboard-accessible full text. New record/subject views must use their own meaningful metrics and applicability rules. | Staff feedback; 24-inch, zoom and keyboard checks; no formal Site Plan deadline change |
| IA | Inspection routes, models, progress and comparison | **Implemented through 7.40, first city training run/street-001 activation recorded 2026-12-13; current staff delta acceptance pending** | Preserve live route/actuals evidence and the first city run (27 weekdays, 37.3 vs 46.0 min replay error, 17 min early bias). Verify direct G6ACTION reads after [cleared route orders](SQL_INTAKE_IA_ROUTE_DAY.md). In 6.89 finished stops cannot receive new forecasts or borrow another inspection's projection. 6.90 defers layout for offscreen inspectors in both views. 6.93 keeps saved choices through an empty start, includes folded rows in print and [limits comparison work](../tests/test_work_states.py) to relevant records. Check [late-day projections](INSPECTION_STREET_MODEL.md#what-changes-in-740) before and after the planned finish, including a stop with fallback travel. Verify refresh position, keyboard navigation and printing on a pilot workstation. See [progress](../tests/test_arrival_progress.py), [matching](../tests/test_arrival_review.py) and [board tests](../tools/smoke/inspections.cjs). Existing model schemas 1/2 and three-minute transitions remain supported; installing the app activates nothing. Next: [deployment checks](DEPLOYMENT_CHECKS_2026-12-14.md), Q-7, second account, query-load and actual comparison/promotion evidence; then composite-parent/lifecycle work and SA18. [Final review](reviews/FINAL_DEPLOYMENT_REVIEW_2026-12-13.md), [remaining plan](PLAN_INSPECTION_ARRIVALS.md) | Maintainer/source owner: city run, current model and matching checks; staff: second account/SA18; developer: preserve F/Q foundation |
| SP1 | [Site Plan on-demand rendering](plans/ROADMAP_ITEMS.md#sp1--site-plan-on-demand-rendering) | P1 / **implemented in 7.20**; staff PC timing pending ([results](PERFORMANCE.md#site-plan-on-demand-rendering-720-sp1)) | Reduce page size and speed up first open and search while keeping all tasks searchable. | M1, PERF1 / developer |
| SP2 | [One agency remaining](plans/ROADMAP_ITEMS.md#sp2--one-agency-remaining) | P1 / **implemented in 7.21**; one-year child coverage and an Accela sample check pending ([acceptance](RELEASE_ACCEPTANCE.md#site-plan-review-707)) | Identify the last unfinished LM review and its owner. | LM workflow evidence / developer and Site Plan staff |
| INSP1 | [Needs attention queue for Inspections](plans/ROADMAP_ITEMS.md#insp1--needs-attention-queue-for-inspections) | P1 / **implemented in 7.22**; check retained and cleared route orders on a city PC | Surface unassigned stops and gaps in result entry. | IA progress and route evidence / developer and inspection staff |
| INSP2 | [Cross-view inspection integration](plans/ROADMAP_ITEMS.md#insp2--cross-view-inspection-integration) | P2 / **implemented in 7.23**; second staff account and pilot workstation check pending | Open the exact inspection from a permit and return to the same row. | IA parent identity / developer and pilot staff |
| INSP3 | [Prediction accuracy calibration](plans/ROADMAP_ITEMS.md#insp3--prediction-accuracy-calibration) | P2 / **tool implemented in 7.24, extended in 7.40** ([runbook](INSPECTION_STREET_MODEL.md#calibrate-before-changing-the-model-724-insp3)); thresholds to agree, city-PC run and decision pending | Measure error and bias on held-out days before changing the model. | IA3 and original forecasts / maintainer and source owner |
| CO1 | Certificate of Occupancy tab | P1 / **trial implemented in [7.26](https://github.com/kpbunnow/permit-review-dashboard/pull/278), corrected in [7.27](https://github.com/kpbunnow/permit-review-dashboard/pull/279)**; 7.41 adds contacts, Days from the task start and Final inspectors ([city check](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#contacts-task-start-and-inspectors-741) pending). Aggregate probes confirmed on 2026-12-19. [7.46](../CHANGELOG.md#746) checks task evidence, ties and date sources. Full SQL Server query and staff comparisons pending. | Include all ages of issued BLDNRC and BLDNCC until task completion. Invoiced COO1 permits split into Ready and Waiting. An active, unfinished task without an invoice is clean-up (7.42: a task not yet active no longer counts). [Rules and workstation checks](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md#after-the-probe-run) | Maintainer, DBA and clerical staff |
| CO2 | [Certificate decision and scale audit](plans/ROADMAP_ITEMS.md#co2--certificate-decision-and-scale-audit) | P1 / **synthetic audit done (7.31)**. City acceptance and three owner decisions pending | Verify every stage from related records and payments to staff decisions and recovery. | CO1, M1, Q1–Q6 and source owner |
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
