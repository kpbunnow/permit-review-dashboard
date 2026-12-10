# Development roadmap

Current runtime: **v6.41** (6.28 DEV2 tooling, 6.29 PERF1 A/E, 6.30 cleanup; 6.31 corrects held-refresh provenance and selected-person history; 6.32 display, Staff and Metrics fixes; 6.33 Issued permits contacts and inspections (trial, city acceptance pending) and the Staff filter fix; 6.34 one name per person across Staff, filters, My work and Metrics, docs/STAFF_NAMES.md; 6.35 Accela links from the desktop window open in the default browser; 6.36 Issued permits Staff from Assigned to Staff and Full details led by Inspections; 6.37 counts-only sizing probes for a 1/2/5-year issued list; 6.38 a two-year issued list with Needs Inspection, Needs Next Inspection, Failed Inspection Needs Follow-up and About To Expire queues, 120-second limits; 6.39 the issued search starts from the date, the inspection summary is its own companion query, and database checks report their time). City results from 2026-12-09 (DEV1 run, S2
acceptance, the full-load render failure fixed in 6.19) are in
[RELEASE_ACCEPTANCE](RELEASE_ACCEPTANCE.md#2026-12-09-dev1-city-run-s2-acceptance-and-v619v620). The latest [5 a.m. review](CODE_REVIEW_2026-12-10_5AM.md)
covers #154–#157 and their corrections. The preceding review covers #142–#153:
[findings and evidence](CODE_REVIEW_2026-12-10_RECENT_PRS.md). The
[earlier review](CODE_REVIEW_2026-12-09_RECENT_AND_DEV_LOOP.md) covers #130–#141 and #66/#67.
The [S1 intake](SQL_INTAKE_S1_ISSUED_SUMMARY.md) records the maintainer's
December 9 source acceptance on v6.13 and the explicit second-account/DBA limits.
The [earlier workstation pass](ACCEPTANCE_V6_03_2026-12-08.md) and
[foundation review](CODE_REVIEW_2026-12-09_SQL_FOUNDATION.md) remain historical
evidence for their scopes. [Next session](NEXT_SESSION.md) starts the new
no-Git developer workflow; it does not repeat already completed S1 intake.

This document owns each stable item's current status. Linked plans supply
objectives and instructions; dated reviews supply evidence. The register keeps
Q1–Q6 visible as implemented capabilities so future work does not rebuild them.
Historical accepted items remain under [Closed items](#closed-items-reference-only).

## Highest priority: reusable SQL development and scalable access

Preserve F1–F8 and Q1–Q6 as the long-term foundation. The immediate priority
was DEV1; the maintainer accepted its preview checks on 2026-12-10, so the
staff package is released from that hold. DEV2 shipped in 6.28 and is corrected by the
current developer-tool review; PERF1 A/E shipped in 6.29 and is corrected in 6.31.
Prioritize verified regressions before extensions. PERF1 still needs city
counts/timings and a refresh check; personal/team staff acceptance remains deferred.
The December 10 decision supersedes the earlier keep-all task requirement. New views reuse
verified facts, shared contracts, selectors and details rather than another
SSRS report or bespoke connection.

S1 now has a real issued-permit summary and maintainer source acceptance; its
trial still needs second-account access and DBA confirmation of date authority.
S2 (live Site Plan) is accepted (2026-12-09). Do not rebuild these as if they
were unstarted.

- [No-Git SQL development loop](SQL_DEVELOPMENT_LOOP.md)
- [Next session, one item at a time](NEXT_SESSION.md)
- [Phase objectives and architecture](SQL_DATA_ACCESS_PLAN.md)
- [Source registration recipe](SQL_SOURCE_RECIPE.md)
- [Source intake template](SQL_SOURCE_INTAKE_TEMPLATE.md)
- [First-dataset acceptance criteria](SQL_FIRST_DATASET_CHECKLIST.md)

## Where the project stands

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

## Standing rules (apply to all work)

1. **Correctness first.** Preserve R1–R10, dependency, identity, observation,
   rollback, per-view and maximum-history regressions. Reproduce failures with
   synthetic inputs and add meaningful coverage before release.
2. **Accepted behavior stays the baseline.** Source queries, rules, history
   definitions or Site Plan scope changes require targeted staff/DBA re-checks
   recorded in RELEASE_ACCEPTANCE. New data families get separate acceptance.
3. **Scope boundaries.** S1 covers issued-permit summary discovery and its
   first integration. Production inspection requirements/scheduling/results,
   inspection history, expiration rules and empty placeholder tabs remain
   deferred until separately requested and mapped. N1 remains its own trial.
4. **Existing decisions stay.** Personal tracking stays on each computer;
   shared messaging is on hold. Keep the approved 30-day Site Plan
   record-open-date window, existing warnings and no formal new deadlines.
   That window does not define S1's scope. All My work & team workstation
   acceptance is deferred at the maintainer's request. Approved tasks may use
   their approval actor only when no assignee is reported, visibly labelled
   “from approval”; explicit assignees win, reopened/unapproved tasks do not
   inherit actors, and lifecycle/readiness flags remain independent.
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
| HIST1 | Unfinished Historic work list | Corrected 6.40; targeted city recheck pending | Exclude approval-only Historic permits while retaining mixed unfinished reviews and completed details. Shared selector covers list, filters, counts and Metrics; source SQL remains unchanged. [Review](CODE_REVIEW_2026-12-10_HISTORIC.md) | Maintainer: approved-only and mixed-review examples |
| S1 | Issued-permit summary | Trial; maintainer source acceptance recorded on 6.13, 2026-12-09 | 5,421 permits validated and compared with Accela. v6.17 fixes future-date scope and record-view presentation. Retest that delta; confirm DBA date authority and second intended account before promotion. [Dated evidence](SQL_INTAKE_S1_ISSUED_SUMMARY.md) | Q1–Q6; maintainer/DBA; #130–#134, #139 |
| S2 | Site Plan Review read live (ERDBPROD) | **Accepted 2026-12-09 (v6.18)** | Live vs daily copy on the city PC: 479 = 479 rows, 0 column mismatches, 0 task-order changes; only spacing blanks, contact capitals and added contacts differ, all by design. Maintainer confirmed the view shows the information correctly. Falls back to the daily copy, then the report. [Evidence](RELEASE_ACCEPTANCE.md#2026-12-09-dev1-city-run-s2-acceptance-and-v619v620) | — |
| DEV1 | No-Git SQL development loop | **Accepted 2026-12-10** (offline, prepare and live check 2026-12-09; maintainer accepted the preview checks 2026-12-10) | Prepare a pinned revision, offline preflight, run one fixed source with explicit --live, return counts/timing/hash JSON; optional separate loopback preview. No staff installation between query iterations. The first preview run found the full-load render failure fixed in 6.19. [Instructions](SQL_DEVELOPMENT_LOOP.md) | Existing Windows SQL route; GitHub access on city PC (works); no new credentials |
| PERF1 | Scalable Assignments and list rendering | **Implemented 6.26/6.29; corrected 6.31; city counts/refresh check pending; personal/team staff acceptance deferred** | Maintainer removed the Other reviews view rather than keep the full 244,165-task list (62.7 MB, 78 s server). 6.26 reads only Plan, Zoning, Landmark and Local Historic Review tasks; synthetic first load at today's size 1.6 s (was 11.7 s). 6.29 implements A (bounded refresh hold) and E (selected-person tracking); 6.31 keeps displayed provenance coherent and scopes history/acknowledgments by person. C is satisfied by the narrower query. [Proposal and decision](PERF1_PROPOSAL.md) | City count and timing of the narrowed Assignments query and a 6.29 Refresh |
| DEV2 | SQL authoring and actionable diagnostics | **Implemented 6.28; developer preflight/attribution corrected in the 5 a.m. review; city diagnostic confirmation pending** | Linked queries and probes are authored as plain SQL (`remote_batch`/`remote_count`, byte-identical output; hand-written remote blocks refused by a test); `sql_dev check` validates the full result SELECT against the view contract and unreplaced placeholders; a failed live run reports SQL error number, actual query and batch line, with an authored line only when unambiguous, never the driver message. Parameterized linked scopes keep `?` markers and bind order. [Objectives](#dev2--sql-authoring-and-diagnostics) | DEV1; a SQL Server compiler in CI remains optional future work |
| Q1 | Source/query contracts and registration | Implemented 6.00; reviewed/corrected 6.02–6.03 | Checked `SOURCE_CONTRACT`, registry and generated manifest; complete parameterized budgets enforced. Existing manifest/client checks pass. New sources add their own drift tests. [Criteria](SQL_DATA_ACCESS_PLAN.md#q1--sourcequery-contracts-and-registration) | Source author; evidence: `test_source_contracts.py`, `source-manifest.test.js` |
| Q2 | Typed, bound parameter execution | Implemented 6.00; reviewed/corrected 6.02 | HTTP validation, UTF-16 sizes, explicit SqlParameter types, authenticated scoped cursors and private error categories tested. S1 linked execution passed under the maintainer account; other intended roles and future-source execution remain separate acceptance. [Criteria](SQL_DATA_ACCESS_PLAN.md#q2--typed-parameters-through-the-real-execution-path) | Q1; `test_query_parameters.py`, `test_q_review_regressions.py`; Windows disconnected binding CI |
| Q3 | Developer discovery/query validation | Implemented; reviewed/corrected 6.02–6.03 | Fixed metadata queries, fixture dictionary and bounded validation work. Export validation preserves scope/schema; file/metadata errors are sanitized. S1 discovery and row execution are recorded in its intake; each new source needs its own dictionary/role evidence. [Criteria](SQL_DATA_ACCESS_PLAN.md#q3--developer-discovery-and-query-validation) | Q1/Q2; `test_sql_discovery.py`; source owner/DBA for real facts |
| Q4 | Records/subjects and shared adapters | Implemented 6.01; reviewed | Zero-review issued fixtures feed two independent views; per-record events stay out of list membership. S1 has its production record adapter; future subjects still need verified identity/date/relationship mappings. [Criteria](SQL_DATA_ACCESS_PLAN.md#q4--normalize-new-recordssubjects-for-shared-views) | Q1/Q2; `scoped-sources.test.js`, foundation regressions |
| Q5 | Scoped caches, coverage and budgets | Implemented 6.00–6.01; corrected 6.02–6.03 | Correct SQL overflow binding, bounded failure/single-flight caches, bounded browser page retention, versioned file checks, import race isolation and partial coverage tested. Live mutable pages have no snapshot guarantee. [Criteria](SQL_DATA_ACCESS_PLAN.md#q5--scoped-caching-coverage-and-bounded-access) | Q1/Q2/Q4; scoped Python/JS regressions and Q6 browser scenarios |
| Q6 | End-to-end proof and handoff | Implemented 6.01; reviewed slice expanded 6.03 | Actual loopback handler → synthetic executor → XML → shared views/details passes, including cache pressure and import race. This proves the issued-list/events slice; it does not prove future inspection work, real owners/relationships or city access. [Criteria](SQL_DATA_ACCESS_PLAN.md#q6--end-to-end-proof-and-contributor-handoff) | Q1–Q5; `sql_foundation_demo.py`, three Q6 browser scenarios, recipe/intake example |
| N1 | No-review issuance | P1 / trial; population retest and SA17 pending | v6.05 uses authoritative Permitting/Building or Permitting/Zoning metadata and explicitly active, unfinished Permit Issuance; no-review basis remains absent Plan/Zoning tasks or all Not Required. Schema 3 adds required type/stage fields; old exports without them are refused. Preserve reason/fee/hold/open-task evidence. [Retest](NEXT_SESSION.md#focused-correction-retest) | Staff/DBA; #125; no valid BLD no-review example accepted in this pass |
| X1 | SQL transport encryption | Written risk acceptance, 2026-12-09; revisit trigger remains | Maintainer accepted current internal-network connection and linked hop for the current low-sensitivity scope. No encryption/certificate guarantee is claimed. Revisit new sensitive data/audiences; trusted certificates remain preferred. [Decision](SQL_INTAKE_S1_ISSUED_SUMMARY.md#x1-question-6-decided-option-d) | Maintainer decision; DBA/IT for future transport changes |
| X2 | Two disabled email templates | P2 / waiting on wording | Approve wording, enable templates and verify Outlook drafts on a city PC. | Maintainer |
| M1 | Maintenance | P0 immediate / corrections implemented; focused city retests pending | v6.04 LM parent filter passed. #125 corrects issuance scope/stage; #126 stages Assignments facts without increasing timeouts; #127 adds labelled approval ownership; #128 refreshes support metadata; v6.09 extends the same ownership rule to additional instances and data checks. v6.18 prevents retries from reopening the old app during upgrade; Windows Edge retest remains. 6.31 corrects held-refresh provenance and personal history ([review](CODE_REVIEW_2026-12-10_5AM.md), [#158](https://github.com/kpbunnow/permit-review-dashboard/pull/158)); narrowed Assignments city timing/population still unverified; Accela navigation #124 unresolved and skipped; ready/hold/prerequisite examples remain blocked. [Evidence](CODE_REVIEW_2026-12-09_WORKSTATION.md), [next-session queue](NEXT_SESSION.md) | Developer/staff/DBA; no source or GUI pass inferred from mocks |
| A1 | Code audit (dead code, repeated code) | **Done in 6.30** | Removed test-only/unused helpers (`mergeHistoricResult`, `workSave`, per-source `set_*_source`, `fetch_database_view`, two aliases); shared `attributeRow`, `trapTab`, `scopedUrl` and `ADDRESS_LINE_SQL` (all query text hash-identical). Kept on purpose: documented foundation extension points used only by tests, fetch-budget constants, the Site Plan copy query's own address block. Repeat after each large feature. | None |
| UX1 | Compact display clarity | P2 / suggested, preserve approved layout | Keep the one-line default; consider a small provenance/urgency cue, clear age units and keyboard-accessible full text. New record/subject views must use their own meaningful metrics and applicability rules. | Staff feedback; 24-inch, zoom and keyboard checks; no formal Site Plan deadline change |
| E1 | Inspection audience | Later / deferred | Discover audience needs and authorization after a separate request. | Maintainer |
| E2 | Enforcement audience | Later / deferred | Discover needs and enforce access at the query boundary after a separate request. | Maintainer |

## Next actions

1. **Install the latest staff package.** DEV1 was accepted on 2026-12-10, so
   the update package is no longer held; spot-check the latest changes listed
   in [Next session](NEXT_SESSION.md) after installing.
2. **Complete the remaining S1 trial gates.** Second-account access and DBA
   date confirmation when available. S2 is accepted.
3. **Re-measure PERF1 on the city PC.** Count the narrowed Assignments rows
   and time it; options A and E shipped in 6.29, so also time a Refresh ([decision](PERF1_PROPOSAL.md#decision-december-10-2026)).
4. **Reuse and harden DEV2 through source intake** (`remote_batch`, corrected
   projection preflight, numbered SQL errors). Its structural checks do not
   compile T-SQL or establish real column access. Keep optional synthetic SQL
   Server compilation as future tooling, not a new production view. Inspection,
   inspection-history and expiration views remain separate future requests;
   do not add placeholder tabs or invent field meanings now.

Use additional development capacity for the [compute work plan](DEVELOPMENT_COMPUTE_PLAN.md):
repeatable synthetic scale/recovery checks and GUI compatibility (DEV2 is done). Keep
live database checks manual on the authorized city workstation.

## DEV1 — no-Git developer loop

**Objective:** remove installer/version-packaging work from each small query
iteration while testing the same fixed query/bridge used by the program.

**Dependencies:** existing authorized Windows SQL route; developer kit outside
the installed app. Repository downloads need GitHub access; a fresh kit in a
new folder is the fallback if city policy blocks it. No Git is required.

**Instructions:** follow [SQL_DEVELOPMENT_LOOP](SQL_DEVELOPMENT_LOOP.md).
Preparation downloads four files pinned to one commit, checks hashes/syntax,
and switches only the developer candidate. Check is offline unless --live is
explicit. Each query runs in a fresh process and reports commit/query hash,
counts, size/timing and contract/error categories. Preview uses a separate
loopback port/origin and refuses a busy/staff port. Package only after source,
view and CI validation. The staff runtime accepts no arbitrary query input.

**Done when:** extraction/offline/failure/hash tests and CI pass, then the city
PC demonstrates a small source change through prepare/check/feedback without
staff installation. Offline, GitHub preparation and live checks passed on
December 9; the remaining preview checks are in NEXT_SESSION. Do not repeat
those accepted steps as though access were unverified.

## PERF1 — scalable Assignments and lists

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
and E; both shipped in 6.29. No new Site Plan deadline or date cutoff.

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

## DEV2 — SQL authoring and diagnostics

**Objective:** catch projection/wrapper mistakes before a city run and make a
failed run useful without disclosing data or driver text.

**Evidence:** [#154](https://github.com/kpbunnow/permit-review-dashboard/pull/154)
implemented the wrapper and preflight. The [5 a.m. review](CODE_REVIEW_2026-12-10_5AM.md)
corrects literal/set-operation parsing and error attribution. Ambiguous authored
lines return null; query plus batch line remain available. Current status and
real-source limits live in the register.

**Dependencies:** DEV1 and the fixed-source/typed-binding contracts.

**Instructions:** reuse the tested wrapper generator for ordinary SQL source
constants so authors do not manually double every quote/comment. Preserve
parameter markers and bind order, validate the full SELECT rather than only
its count probe, and report numeric SQL error number/batch line with revision
and query hash. Do not expose arbitrary SQL/files/connection text in the staff
server. Consider a synthetic SQL Server test schema for true T-SQL compilation
when CI infrastructure is available; structural preflight is not that compiler.

**Done when:** the previously encountered comment-quote and JOIN-order cases,
parameterized scopes, error privacy and representative full projections are
covered; new-source iterations require only DEV1's small developer loop and
actual schema errors remain explicit until checked on the city source.

## S1 — first real issued-permit summary

**Objective:** reuse authoritative issued identity/status/date facts independently
of review tasks. The fixed source, probe, record adapter and trial view are
implemented. The latest completed Permit Issuance task status of Issued supplies
the date; the proposed FIRST_ISSUED_DATE field proved obsolete on real data.

**Dependencies:** existing reviewed foundation and the recorded scope: live
Accela, Permitting/Building or Zoning, last 90 days including today, not closed,
excluding void. Preserve the written X1 decision; it does not prove encryption.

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
remaining trial gates or authorize inspection/expiration rules.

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
new features. Track the [v6.03 workstation findings](ACCEPTANCE_V6_03_2026-12-08.md)
separately from S1. The guided pass is complete, with the LM filter passed;
latest population/ownership/support changes still require city retests.
Assignments has a query-shape correction, not a verified timeout resolution.
Accela navigation remains unresolved; all personal work/team acceptance is
explicitly deferred. X2 resumes after wording approval. X1
has a written risk decision; revisit it on a scope/sensitivity change, without
claiming the connection is encrypted.

**Later, after a separate request and source intake:** inspection requirements,
scheduling/attempt/results/history, expiration/extensions and E1/E2 audiences.
Each needs its own authoritative fields, relationships, access, freshness and
rules. Empty results do not prove no inspection is required. Elapsed time since
issuance does not prove expiration. Wider Site Plan scope and shared messaging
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

<a name="a1--fix-empty-sql-fallback-highest-priority"></a>

## Closed items (reference only)

All verified in CI and accepted in staff testing of 5.93 (A6, 2026-12-08)
unless noted. Their regression tests must keep passing.

| ID | Closed by |
|---|---|
| A6 staff and DBA acceptance pilot (SA01–SA16) | Accepted 2026-12-08; SA15 encryption left as X1 |
| C1 issuance | #80, #89, #91, #99, #103, #104; promoted from trial in 5.94 |
| C2/C3 Other reviews (trades and agencies) | #81, #88; promoted from trial in 5.94 |
| D1/R6 review-history metrics | #83, #86, #93, #98, #100, #105; definitions accepted, promoted in 5.94 |
| D2/F7 performance and bounded history | #82, #90, #98, #100, #105; accepted at SA14 |
| A3 current assignment | #78, #87; accepted at SA04 |
| A4 source freshness | #75, #89, #91; current "fetched at" wording accepted at SA11 |
| F1/F5 identity and merging | #95, #99, #104; current keys accepted at SA07, verified-key partitioning not needed |
| F8 foundation readiness record | Gate closed 2026-12-08 |
| R1 issuance readiness recompute | #89, #91, #99, #103, #104 |
| R2 independent Other reviews | #88, #103, #104 |
| R3 task lifecycle rules | #88 |
| R4 inactive Historic companions | #88 |
| R5 recoverable history errors | #86 |
| R7 stable Site Plan task keys | #87, #104 |
| R8 source/row validation before caching | #87, #92 |
| R9 benchmark completed passes | #90 |
| R10 full assignment timestamps | #87 |
| A1 empty SQL fallback | #73 |
| A2 every active Historic task | #74, #88 |
| A5 source policy and recovery | #76, #87, #92 |
| B1 database-view registry | #77, #87, #92 |
| B2 task identity and economical loading | #79, #87, #88, #99, #103, #104 |
| F2 typed subjects and timestamps | v5.80, #92 |
| F3 versioned source contracts and dependencies | #96, #100, #101, #103 |
| F4 facts vs. eligibility | #96, #99 |
| F6 shared selectors and details | #97, #101 (test-only profile; no product view) |

PR numbers refer to this repository. Background documents:
[FOUNDATION_PLAN](FOUNDATION_PLAN.md), [FOUNDATION_READINESS](FOUNDATION_READINESS.md),
[DIRECT_SQL_VIEWS_ROADMAP](DIRECT_SQL_VIEWS_ROADMAP.md), [PERFORMANCE](PERFORMANCE.md),
[STAFF_ACCEPTANCE_V5_75](STAFF_ACCEPTANCE_V5_75.md) and the dated reviews (historical evidence).
