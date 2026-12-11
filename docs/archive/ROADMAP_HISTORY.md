# Roadmap history

Moved from [ROADMAP](../ROADMAP.md) on December 11, 2026 (6.53) so the roadmap holds only open work. Nothing here is current status; the roadmap's register is. Kept verbatim as the record of what was accepted and why.

## Preamble as of 6.52

The [Accela navigation review](../reviews/ACCELA_NAVIGATION_REVIEW_2026-12-11.md)
records a successful own-account correction: after Workflow, Enforcement links
returned HTTP 400; changing only to Permitting opened the intended record, and
A → Workflow → B → A then passed in ordinary Edge. v6.48 exposes the existing
per-profile choice in Support details for every view and both list/detail
record links, and corrects browser-policy/handoff fallbacks. Desktop/cold-session/other-account checks remain separate; the
shared default is retained for historical permission compatibility.

The v6.47 [latency review](../reviews/CODE_REVIEW_2026-12-11_LATENCY.md)
covers #171–#174 and corrects reviewer-filter, print and capped-navigation
regressions. Detailed issued-row content is built when drawn, source finishes
are batched briefly, and filtering reuses snapshot evidence. The earlier
[Historic review](../reviews/CODE_REVIEW_2026-12-10_HISTORIC.md) records 6.40–6.42.

The maintainer-authorized current scope includes the three-year (1,097-day)
issued list, six inspection/age queues, queue-specific cards, Ready To Issue
excluding Building Code-view records, view-specific reviewer names, the
compiled/fallback XML writers, 150-second issued-source limits, dropped-fetch
retry and in-flight heartbeat handling. Preserve those decisions (#171–#174).
Earlier evidence remains in the [5 a.m. review](../reviews/CODE_REVIEW_2026-12-10_5AM.md),
[preceding review](../reviews/CODE_REVIEW_2026-12-10_RECENT_PRS.md) and
[December 9 review](../reviews/CODE_REVIEW_2026-12-09_RECENT_AND_DEV_LOOP.md).

The [S1 intake](../SQL_INTAKE_S1_ISSUED_SUMMARY.md) preserves the December 9
v6.13 own-account source acceptance and second-account/DBA limits. The
[release record](../RELEASE_ACCEPTANCE.md#2026-12-09-dev1-city-run-s2-acceptance-and-v619v620)
preserves S2 acceptance and the developer-loop findings. The
[authorized issued-data plan](../PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md) supplies
mapping decisions for the later scope. Use [Next session](../NEXT_SESSION.md)
for targeted checks through the no-Git kit; completed intake is not repeated.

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

- [No-Git SQL development loop](../SQL_DEVELOPMENT_LOOP.md)
- [Next session, one item at a time](../NEXT_SESSION.md)
- [Phase objectives and architecture](../SQL_DATA_ACCESS_PLAN.md)
- [Source registration recipe](../SQL_SOURCE_RECIPE.md)
- [Source intake template](../SQL_SOURCE_INTAKE_TEMPLATE.md)
- [First-dataset acceptance criteria](../SQL_FIRST_DATASET_CHECKLIST.md)

## DEV1 — no-Git developer loop

**Objective:** remove installer/version-packaging work from each small query
iteration while testing the same fixed query/bridge used by the program.

**Dependencies:** existing authorized Windows SQL route; developer kit outside
the installed app. Repository downloads need GitHub access; a fresh kit in a
new folder is the fallback if city policy blocks it. No Git is required.

**Instructions:** follow [SQL_DEVELOPMENT_LOOP](../SQL_DEVELOPMENT_LOOP.md).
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

## DEV2 — SQL authoring and diagnostics

**Objective:** catch projection/wrapper mistakes before a city run and make a
failed run useful without disclosing data or driver text.

**Evidence:** [#154](https://github.com/kpbunnow/permit-review-dashboard/pull/154)
implemented the wrapper and preflight. The [5 a.m. review](../reviews/CODE_REVIEW_2026-12-10_5AM.md)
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

## Finished register rows

| ID | Item | Priority / status | Remaining objective and evidence | Dependencies / owner |
|---|---|---|---|---|
| S2 | Site Plan Review read live (ERDBPROD) | **Accepted 2026-12-09 (v6.18)** | Live vs daily copy on the city PC: 479 = 479 rows, 0 column mismatches, 0 task-order changes; only spacing blanks, contact capitals and added contacts differ, all by design. Maintainer confirmed the view shows the information correctly. Falls back to the daily copy, then the report. [Evidence](../RELEASE_ACCEPTANCE.md#2026-12-09-dev1-city-run-s2-acceptance-and-v619v620) | — |
| DEV1 | No-Git SQL development loop | **Accepted 2026-12-10** (offline, prepare and live check 2026-12-09; maintainer accepted the preview checks 2026-12-10) | Prepare a pinned revision, offline preflight, run one fixed source with explicit --live, return counts/timing/hash JSON; optional separate loopback preview. No staff installation between query iterations. The first preview run found the full-load render failure fixed in 6.19. [Instructions](../SQL_DEVELOPMENT_LOOP.md) | Existing Windows SQL route; GitHub access on city PC (works); no new credentials |
| Q1 | Source/query contracts and registration | Implemented 6.00; reviewed/corrected 6.02–6.03 | Checked `SOURCE_CONTRACT`, registry and generated manifest; complete parameterized budgets enforced. Existing manifest/client checks pass. New sources add their own drift tests. [Criteria](../SQL_DATA_ACCESS_PLAN.md#q1--sourcequery-contracts-and-registration) | Source author; evidence: `test_source_contracts.py`, `source-manifest.test.js` |
| Q2 | Typed, bound parameter execution | Implemented 6.00; reviewed/corrected 6.02 | HTTP validation, UTF-16 sizes, explicit SqlParameter types, authenticated scoped cursors and private error categories tested. S1 linked execution passed under the maintainer account; other intended roles and future-source execution remain separate acceptance. [Criteria](../SQL_DATA_ACCESS_PLAN.md#q2--typed-parameters-through-the-real-execution-path) | Q1; `test_query_parameters.py`, `test_q_review_regressions.py`; Windows disconnected binding CI |
| Q3 | Developer discovery/query validation | Implemented; reviewed/corrected 6.02–6.03 | Fixed metadata queries, fixture dictionary and bounded validation work. Export validation preserves scope/schema; file/metadata errors are sanitized. S1 discovery and row execution are recorded in its intake; each new source needs its own dictionary/role evidence. [Criteria](../SQL_DATA_ACCESS_PLAN.md#q3--developer-discovery-and-query-validation) | Q1/Q2; `test_sql_discovery.py`; source owner/DBA for real facts |
| Q4 | Records/subjects and shared adapters | Implemented 6.01; reviewed | Zero-review issued fixtures feed two independent views; per-record events stay out of list membership. S1 has its production record adapter; future subjects still need verified identity/date/relationship mappings. [Criteria](../SQL_DATA_ACCESS_PLAN.md#q4--normalize-new-recordssubjects-for-shared-views) | Q1/Q2; `scoped-sources.test.js`, foundation regressions |
| Q5 | Scoped caches, coverage and budgets | Implemented 6.00–6.01; corrected 6.02–6.03 | Correct SQL overflow binding, bounded failure/single-flight caches, bounded browser page retention, versioned file checks, import race isolation and partial coverage tested. Live mutable pages have no snapshot guarantee. [Criteria](../SQL_DATA_ACCESS_PLAN.md#q5--scoped-caching-coverage-and-bounded-access) | Q1/Q2/Q4; scoped Python/JS regressions and Q6 browser scenarios |
| Q6 | End-to-end proof and handoff | Implemented 6.01; reviewed slice expanded 6.03 | Actual loopback handler → synthetic executor → XML → shared views/details passes, including cache pressure and import race. This proves the issued-list/events slice; it does not prove future inspection work, real owners/relationships or city access. [Criteria](../SQL_DATA_ACCESS_PLAN.md#q6--end-to-end-proof-and-contributor-handoff) | Q1–Q5; `sql_foundation_demo.py`, three Q6 browser scenarios, recipe/intake example |
| A1 | Code audit (dead code, repeated code) | **Done in 6.30** | Removed test-only/unused helpers (`mergeHistoricResult`, `workSave`, per-source `set_*_source`, `fetch_database_view`, two aliases); shared `attributeRow`, `trapTab`, `scopedUrl` and `ADDRESS_LINE_SQL` (all query text hash-identical). Kept on purpose: documented foundation extension points used only by tests, fetch-budget constants, the Site Plan copy query's own address block. Repeat after each large feature. | None |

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
[FOUNDATION_PLAN](FOUNDATION_PLAN.md), [FOUNDATION_READINESS](../FOUNDATION_READINESS.md),
[DIRECT_SQL_VIEWS_ROADMAP](../DIRECT_SQL_VIEWS_ROADMAP.md), [PERFORMANCE](../PERFORMANCE.md),
[STAFF_ACCEPTANCE_V5_75](../STAFF_ACCEPTANCE_V5_75.md) and the dated reviews (historical evidence).
