# Development roadmap

Current runtime: **v6.09** (workstation-correction retests pending).
The guided v6.03–v6.04 pass is [recorded](ACCEPTANCE_V6_03_2026-12-08.md);
the confirmed LM parent/subtask filter passed on v6.04. Corrections and exact
PR/test evidence are in the [overnight review](CODE_REVIEW_2026-12-09_WORKSTATION.md).
Foundation review baseline: **v6.03**, following the Q1–Q6 implementation in PRs
[#115](https://github.com/kpbunnow/permit-review-dashboard/pull/115),
[#116](https://github.com/kpbunnow/permit-review-dashboard/pull/116) and
[#117](https://github.com/kpbunnow/permit-review-dashboard/pull/117), with
[review findings](CODE_REVIEW_2026-12-09_SQL_FOUNDATION.md) and corrections in
[#118](https://github.com/kpbunnow/permit-review-dashboard/pull/118) and
[#119](https://github.com/kpbunnow/permit-review-dashboard/pull/119).

This document owns each stable item's current status. Linked plans supply
objectives and instructions; dated reviews supply evidence. The register keeps
Q1–Q6 visible as implemented capabilities so future work does not rebuild them.
Historical accepted items remain under [Closed items](#closed-items-reference-only).

## Highest priority: reusable direct SQL data access

The long-term priority remains a repeatable route from verified database facts
to bounded sources and shared views, independent of SSRS reports. **The next
step is S1: issued-permit summary**, selected by the maintainer after this review.
Use it to validate the real authoring/access process before adding more complex
inspection datasets. Fix any reproduced correctness/security issue immediately.

Q1–Q6 now has working code and an end-to-end synthetic proof. Its implemented
slice supports a scoped issued-record list, two shared views and lazy paged
per-record events. It does **not** prove access to new city tables, their date
and status meanings, production volumes or stable cross-page snapshots.

- [Phase objectives and architecture](SQL_DATA_ACCESS_PLAN.md)
- [Contributor registration recipe](SQL_SOURCE_RECIPE.md)
- [First real dataset: operator checklist](SQL_FIRST_DATASET_CHECKLIST.md)
- [Next session: one item at a time](NEXT_SESSION.md)
- [Separate SQL verification session and developer kit](SQL_VERIFICATION_SESSION.md)
- [Copyable next build prompt](prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md)
- [Source intake/data dictionary template](SQL_SOURCE_INTAKE_TEMPLATE.md)

## Where the project stands

- Staff accepted v5.93 SA01–SA16 on 2026-12-08; Issuance, Other reviews and
  Review history were promoted in v5.94. Preserve that
  [acceptance record](RELEASE_ACCEPTANCE.md#v593-staff-acceptance-a6-sa01sa16-accepted).
- The accepted F1–F8 structural baseline remains closed for its scope
  ([readiness record](FOUNDATION_READINESS.md#readiness-gate-closed-2026-12-08)).
  Q1–Q6 extends it; the latest corrections address new scoped-source defects.
- Existing datasets already use the SQL connection. New datasets require fixed
  queries and verified mappings/permissions, rather than an SSRS report or a
  new connection mechanism. Developer discovery is not a staff SQL editor.
- Expanded no-review issuance (N1/v5.99) still needs SA17 and targeted SA09.
  Trusted SQL transport encryption (X1) still needs DBA evidence. Neither is
  closed by synthetic checks or the original v5.93 acceptance.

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
| S1 | First real dataset: issued-permit summary | **P0 / trial; item 6 source acceptance recorded by the maintainer 2026-12-09 on 6.13 ([S1 intake](SQL_INTAKE_S1_ISSUED_SUMMARY.md): 5,421 permits matched end to end and in Accela; second-staff-account check not run; DBA to confirm the Permit Issuance task date; cosmetic follow-ups listed there)** | Verify authoritative issued date/status, population, keys, joins, freshness and intended-role access; then register a bounded records source and a trial view through the shared path. [Instructions and acceptance](SQL_FIRST_DATASET_CHECKLIST.md) | Q1–Q6 reviewed software; maintainer/staff/DBA source facts |
| S2 | Site Plan Review read live (ERDBPROD) | **Implemented 6.14; acceptance pending** | Mapping to base tables verified on the city PC (0 mismatches over 479 rows against the daily copy). Remaining: `--diagnose --database` (`db_site_plan_live`), `tools/sql_discovery.py compare-site-plan` (expect only contact additions and task-order changes), the view showing live data, Accela spot checks including an LM Agency Verification record. Falls back to the daily copy, then the report. | Maintainer on a city PC; ERDBPROD link access |
| Q1 | Source/query contracts and registration | Implemented 6.00; reviewed/corrected 6.02–6.03 | Checked `SOURCE_CONTRACT`, registry and generated manifest; complete parameterized budgets enforced. Existing manifest/client checks pass. New sources add their own drift tests. [Criteria](SQL_DATA_ACCESS_PLAN.md#q1--sourcequery-contracts-and-registration) | Source author; evidence: `test_source_contracts.py`, `source-manifest.test.js` |
| Q2 | Typed, bound parameter execution | Implemented 6.00; reviewed/corrected 6.02 | HTTP validation, UTF-16 sizes, explicit SqlParameter types, authenticated scoped cursors and private error categories tested. Actual new-source linked execution/intended account remains S1 acceptance. [Criteria](SQL_DATA_ACCESS_PLAN.md#q2--typed-parameters-through-the-real-execution-path) | Q1; `test_query_parameters.py`, `test_q_review_regressions.py`; Windows disconnected binding CI |
| Q3 | Developer discovery/query validation | Implemented; reviewed/corrected 6.02–6.03 | Fixed metadata queries, fixture dictionary and bounded validation work. Export validation preserves scope/schema; file/metadata errors are sanitized. Real discovery not yet recorded. [Criteria](SQL_DATA_ACCESS_PLAN.md#q3--developer-discovery-and-query-validation) | Q1/Q2; `test_sql_discovery.py`; source owner/DBA for real facts |
| Q4 | Records/subjects and shared adapters | Implemented 6.01; reviewed | Zero-review issued fixtures feed two independent views; per-record events stay out of list membership. Real adapters still need verified identity/date/subject mappings. [Criteria](SQL_DATA_ACCESS_PLAN.md#q4--normalize-new-recordssubjects-for-shared-views) | Q1/Q2; `scoped-sources.test.js`, foundation regressions |
| Q5 | Scoped caches, coverage and budgets | Implemented 6.00–6.01; corrected 6.02–6.03 | Correct SQL overflow binding, bounded failure/single-flight caches, bounded browser page retention, versioned file checks, import race isolation and partial coverage tested. Live mutable pages have no snapshot guarantee. [Criteria](SQL_DATA_ACCESS_PLAN.md#q5--scoped-caching-coverage-and-bounded-access) | Q1/Q2/Q4; scoped Python/JS regressions and Q6 browser scenarios |
| Q6 | End-to-end proof and handoff | Implemented 6.01; reviewed slice expanded 6.03 | Actual loopback handler → synthetic executor → XML → shared views/details passes, including cache pressure and import race. This proves the issued-list/events slice; it does not prove future inspection work, real owners/relationships or city access. [Criteria](SQL_DATA_ACCESS_PLAN.md#q6--end-to-end-proof-and-contributor-handoff) | Q1–Q5; `sql_foundation_demo.py`, three Q6 browser scenarios, recipe/intake example |
| N1 | No-review issuance | P1 / trial; population retest and SA17 pending | v6.05 uses authoritative Permitting/Building or Permitting/Zoning metadata and explicitly active, unfinished Permit Issuance; no-review basis remains absent Plan/Zoning tasks or all Not Required. Schema 3 adds required type/stage fields; old exports without them are refused. Preserve reason/fee/hold/open-task evidence. [Retest](NEXT_SESSION.md#focused-correction-retest) | Staff/DBA; #125; no valid BLD no-review example accepted in this pass |
| X1 | SQL transport encryption | **Risk accepted in writing by the maintainer 2026-12-09** (internal network trusted, data low-sensitivity; revisit if more sensitive data is added). Original plan kept for reference: | Confirm a trusted server certificate, then add `Encrypt=True`, check every source/diagnostics on a city PC and record the result. Do not bypass certificate validation. | DBA/IT; SA15 did not establish this |
| X2 | Two disabled email templates | P2 / waiting on wording | Approve wording, enable templates and verify Outlook drafts on a city PC. | Maintainer |
| M1 | Maintenance | P0 immediate / corrections implemented; focused city retests pending | v6.04 LM parent filter passed. #125 corrects issuance scope/stage; #126 stages Assignments facts without increasing timeouts; #127 adds labelled approval ownership; #128 refreshes support metadata; v6.09 extends the same ownership rule to additional instances and data checks. Actual Assignments timing/population still unverified; Accela navigation #124 unresolved and skipped; ready/hold/prerequisite examples remain blocked. [Evidence](CODE_REVIEW_2026-12-09_WORKSTATION.md), [next-session queue](NEXT_SESSION.md) | Developer/staff/DBA; no source or GUI pass inferred from mocks |
| E1 | Inspection audience | Later / deferred | Discover audience needs and authorization after a separate request. | Maintainer |
| E2 | Enforcement audience | Later / deferred | Discover needs and enforce access at the query boundary after a separate request. | Maintainer |

## Next actions

1. **Retest immediate corrections on v6.09.** Follow
   [NEXT_SESSION](NEXT_SESSION.md) one item at a time: version, Assignments,
   both issuance populations/evidence, approval owners and support metadata.
   Keep absent cases Blocked and My work & team Deferred. If Assignments still
   times out, obtain its actual query plan/waits before further optimization.
2. **Start S1's separate real-source verification.** Use the
   [SQL session](SQL_VERIFICATION_SESSION.md) and developer kit, beginning with
   the offline tool check. Then manually validate the existing route and obtain
   source-owner/DBA metadata, intended-role access and an agreed issued scope.
3. **Build S1 from verified facts, then accept it.** Register its bounded query,
   probe and shared adapter through Q1–Q6. Run synthetic/CI checks, then record
   dated real counts, boundary examples, query costs and second-account results
   before enabling/promoting a staff trial. No inspection/expiration view yet.
4. **Complete separate gates as evidence becomes available.** N1 SA17/targeted
   SA09 and X1 certificate/encryption need their own results. Accela's supported
   session/navigation route needs administrator/workstation verification;
   existing manual copy-and-search is the recovery path while unresolved.

## S1 — first real issued-permit summary

**Objective:** bring issued records into the dashboard independently of active
review reports, with authoritative identity/status/date facts reusable by later
inspection sources. This is the first real use of the new authoring workflow.

**Dependencies:** reviewed Q1–Q6 code; source owner/DBA mappings and read access;
maintainer agreement on population/date scope. X1's transport decision must be
explicitly recorded for the rollout; do not silently accept or weaken it.

**Instructions:**
- Follow [SQL_FIRST_DATASET_CHECKLIST](SQL_FIRST_DATASET_CHECKLIST.md) and the
  [build prompt](prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md). Reuse the configured
  execution route and Windows credentials; no new report/RDL/service is needed.
- Confirm whether the initial population is open issued permits only or also
  closed permits, included types and void/cancelled handling, the date window
  and which timestamp/status actually proves issuance. An active Permit
  Issuance task is N1's readiness gate, not proof that a permit was issued.
- Start with a narrow summary: verified identity/public number, type, status,
  authoritative issued date and address where available. Optional unknowns
  stay unknown; required missing facts cannot invent an issued lifecycle fact.
- Declare one row per permit and a verified key/join path. Prove joins do not
  multiply permits or assemble identity from unrelated rows. Keep local notes
  and links intact and do not add issued-only records to review lists.
- Make loading lazy by section. Search, counts and print cover the declared
  full list, or visibly identify partial coverage; never label the first SQL
  page as the entire issued workload. Budget/query failures remain explicit.
- Use the shared `kind: "record"` track/selector/details extension. Do not
  add inspection or expiration policies to this summary.

**Done when:** real mappings/access, scope and query costs are recorded; the
fixed source/probe/adapter/manifest/browser tests pass; varied examples and
scope-boundary counts agree with Accela under intended accounts; empty,
missing, unavailable and partial results remain distinct; targeted acceptance
is dated and the maintainer explicitly promotes the trial. Software tests
alone complete neither the source intake nor acceptance.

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
explicitly deferred. X2 resumes after wording approval. Record the X1 DBA decision;
if encryption cannot be enabled, only an explicit documented risk decision
can resolve that item without a code change.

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
| Maintainer/staff | S1's initial population, date window and useful fields; source-specific Accela comparisons | S1 query/view meaning and acceptance |
| DBA/source owner | Authoritative issued fields, keys/joins, update guarantees, metadata/row permissions and query plan | S1 real source; future datasets need their own verification |
| DBA/IT | Trusted certificate/encryption decision | X1 and rollout record |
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
