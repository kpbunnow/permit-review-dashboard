# Direct SQL data foundation: analysis and implementation plan

Prepared from main v5.99 (`a08739dc361a0a9a00e2f4ab3dac26af34b32daa`).
The maintainer made this the **highest development priority**: make new SQL
datasets reusable by future dashboard views without creating an SSRS report.
Current progress/status belongs only to [ROADMAP](ROADMAP.md#authoritative-status-register).
This document supplies objectives, instructions, dependencies and completion
criteria. [The build prompt](archive/prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md) is the
implementation handoff; [the source intake template](SQL_SOURCE_INTAKE_TEMPLATE.md)
records the real source facts needed later.

The phase objectives below are retained design/completion criteria, not a
second current-status register. Q1–Q6 was implemented in v6.00–6.01 and reviewed
with corrections in v6.02–6.03; see the
[review](reviews/CODE_REVIEW_2026-12-09_SQL_FOUNDATION.md) for the exact tested slice and
limits. The next real dataset selected by the maintainer is S1, issued-permit
summary; follow its [operator checklist](SQL_FIRST_DATASET_CHECKLIST.md).
Synthetic proof does not establish new city source access or field meanings.

## Goal and scope

A maintainer should be able to identify new information in SQL Server,
document its schema and meaning, author a fixed read-only query, register its
contract, validate it, and connect its records/subjects to one or more views.
Existing report definitions must not determine which datasets can be queried.
One source can support several views, and one view can combine several sources.

The foundation scope covers shared infrastructure and synthetic proof. The
maintainer subsequently selected issued-permit summary for first real-source
intake/integration (S1); it depends on verified mappings and acceptance.
Production inspection/expiration queries, policies and screens remain deferred.
Additional views follow their own source discovery and request. Existing
no-review issuance is already implemented; its expanded v5.99 population still has its focused SA17 gate.

## Original v5.99 baseline and design gaps

| Area | Available in v5.99 | Work this initiative adds |
|---|---|---|
| SQL execution | Fixed `report_scripts.py` queries; Python local server uses PowerShell 5.1 SqlClient and Windows integrated authentication, including linked-server execution | Typed parameters with binding demonstrated through every execution hop; no browser-supplied SQL |
| Source registration | `_SQL_REPORTS`, `DATABASE_VIEWS`, endpoint/cache registration, `DB_PROBES`; browser `REPORT_SOURCES` with drift tests | A complete authoring contract and consistent registration recipe, with one owner for each fact and enforced server/client/probe agreement |
| Requests and snapshots | Current fixed endpoints largely represent one unparameterized scope; server caches by view and browser providers retain a source snapshot | Canonical logical request identity; different scopes/records/pages cannot share the wrong cache, error or last-good copy |
| Freshness and compatibility | Schema checks, source coverage, required-dependency loading, observation migrations, view minimum `reportSchema` | Scope-aware coverage and version compatibility for new parameterized datasets, including unsupported and incomplete results |
| Record/view model | F1–F8 contracts, verified current-key behavior, typed synthetic subjects, selectors/details; no-review issuance uses a shared source/track and its own selector | A repeatable non-review source-adapter path using the existing contracts; a normal-path proof across actual request, cache, adapter and view boundaries |
| Costs | Lazy sources/history, single-flight work, fixed history budgets and synthetic performance audits | Per-dataset row/byte/value/time/cache-cardinality budgets; explicit paging/search/count/export semantics when required |
| Discovery | Existing queries document known report/workflow tables | A developer-only metadata/query-validation workflow and source data dictionary for information never used by the old reports |

The earlier F1–F8 software/readiness acceptance stays closed for its stated
scope. Q1–Q6 are new extensions. Access to workflow tables does not prove access
to inspection tables; current-key acceptance does not verify a new key family.

## Intended structure

```mermaid
flowchart LR
    SQL[SQL Server data] --> Q[Registered fixed queries + bound parameters]
    Q --> S[Validated scoped source snapshots]
    S --> A[Adapters: permit records + typed subjects]
    A --> R[Pure selectors + evidence rules]
    R --> V[Views and shared details]
    D[Developer metadata discovery + data dictionary] --> Q
```

The browser requests a source ID and declared parameters. The server owns query
selection, validation, limits and execution; its PowerShell bridge executes
the registered query under the existing Windows sign-in. XML can remain the
transport and be generated directly from SQL. Existing SSRS/file compatibility
paths remain supported; new SQL-only sources need no RDL or report publication.

Examples below are **future dataset shapes**, not discovered tables or endpoints:

| Source shape | Purpose | Intended loading |
|---|---|---|
| Issued-permit summary | Identity, permit type, issuance/status facts, authoritative dates | When the consuming view opens, for an explicit bounded scope |
| Inspection work | Actual scheduled/assigned inspection work, current state and ownership | For the selected scope; requirements must be a separate verified fact if needed |
| Inspection history | Distinct attempts/results, dates, inspectors, amendments/comments | On demand for the selected permit, with stable ordering and explicit coverage |

Never infer a required inspection from an empty results list. Required work,
scheduled work, attempts and completed results are different facts. Expiration
needs an authoritative date/rule; issuance plus elapsed days is not one.

## Non-negotiable compatibility and access boundaries

- Retain the stdlib runtime, PowerShell 5.1 compatibility, Python 3.14 minimum,
  one built HTML file, loopback host checks and Windows integrated authentication.
- Query definitions are trusted release code. Staff do not get an arbitrary SQL
  console, editable shared query files, arbitrary server/database/table selectors
  or a new network service. Browser filtering is not an authorization boundary.
- Keep access within the configured connection and intended database permissions.
  Existing own temporary tables are compatible with business-data read-only
  behavior; no writes to city records or schemas are introduced.
- Preserve source/view IDs, links, saved filters, personal notes/backups and
  observation contracts. New identities/contracts require explicit migration.
- Preserve the approved one-year Site Plan record-open-date window, existing
  warnings and no new formal Site Plan deadlines. A new dataset declares its
  own scope; do not copy the Site Plan window into unrelated lifecycle sources.
- Keep original SA01–SA16 acceptance recorded. N1/SA17 and X1 remain their
  existing separate gates; resolve X1 with DBA evidence, without weakening
  certificate checks or silently changing the connection policy.
- Automated work uses mocks/synthetic fixtures only. Real discovery and query
  execution belong to an authorized city workstation or a separately authorized
  environment. No report rows, staff details or credentials enter fixtures/logs.

## Implementation phases

### Q1 — Source/query contracts and registration

**Objective:** adding a new dataset has a single documented path independent of
the old reports, and does not copy an endpoint, loader or business rule.

**Dependencies:** accepted v5.99 source/identity contracts; no new database access.

**Instructions:**
- Inventory existing server and browser registrations and identify ownership of
  each fact. Extend them incrementally; do not rewrite accepted sources at once.
  Use one authoritative definition per responsibility with generation or drift
  invariants for mirrored server/browser metadata, rather than competing catalogs.
- Declare stable source ID/query reference, schema and minimum client/view
  version, transport, row grain, key/agency fields, nullable columns and normal
  empty behavior. Identify record contribution versus enrichment/history.
- Declare parameter types/requiredness/defaults/ranges, scope, source class,
  source-as-of meaning, required/optional dependencies, limits and load policy.
  Include deprecation, diagnostics and source-change acceptance requirements.
- Preserve existing endpoints and schemas unless a behavior/meaning change
  requires an explicit version change. Database-only sources have no report
  URL/publication requirement.

**Done when:** a developer adds a test-only dataset by registering a query,
adapter/descriptor and fixture; generic routing/loading code needs no new
source-ID branch. Existing sources, query counts, namespace checks and fallback
rules pass. The contributor recipe identifies every registration/invariant.

### Q2 — Typed parameters through the real execution path

**Objective:** scoped requests can select records, dates and other permitted
criteria without allowing request values to become executable SQL.

**Dependencies:** Q1 defines parameter contracts; coordinate request identity with Q5.

**Instructions:**
- Design a backward-compatible extension of registered `/db/<id>.xml` requests.
  Route/query examples are illustrative until this contract is implemented.
  Accept only declared parameter names; reject unknown or duplicate arguments,
  invalid types/dates, excessive lengths/lists and out-of-range limits before
  starting PowerShell. Specify missing versus NULL and date/timezone behavior.
- Normalize values once. Treat record keys, agency scope, dates, integer limits,
  enums and literal search text explicitly. Sorting uses registered variants;
  request values cannot supply SQL identifiers, fragments or connection targets.
- Pass a bounded structured parameter payload across the Python/PowerShell
  boundary without shell interpolation or value logging. Use explicit SqlClient
  parameter types/lengths, not SQL concatenation or escaping as a substitute.
- Redact parameter values from HTTP access logs, support summaries, raw driver
  errors and cache-key diagnostics as well as subprocess logging. Local query
  strings can contain permit/staff identifiers; return actionable error
  categories without echoing those values.
- Verify binding at the actual configured execution topology, including the
  linked-server/remote-query hop. Binding an outer local command while
  concatenating values into inner remote SQL fails this requirement. Choose a
  supported remote binding mechanism; do not guess APIs or add an unsafe fallback.
- Preserve no-console execution, timeout/error behavior and unparameterized
  existing queries. No new runtime driver dependency is assumed.

**Done when:** normal HTTP requests exercise validation through execution
payload construction. Injection-shaped strings, Unicode/quotes, date boundaries,
NULL/missing values and invalid arguments have deterministic tests. Windows
PowerShell self-tests inspect real parameter objects without opening SQL.
Remote text stays fixed and values stay bound at each hop; actual remote
execution/access remains a recorded city-PC integration check.

### Q3 — Developer discovery and query validation

**Objective:** find and document datasets that were never in SSRS reports
without introducing a query editor into the staff application.

**Dependencies:** Q1 contracts; Q2 binding for metadata filters. A metadata
fixture and intake documentation can be developed before live access exists.

**Instructions:**
- Provide a development-only CLI/workflow using fixed allowlisted metadata
  SELECTs against supported catalog views (for example `sys` or
  `INFORMATION_SCHEMA`). Scope discovery to configured sources/selected objects;
  bind filters and state that metadata visibility may be limited by permissions.
- Record table/column/type/nullability/key/relationship metadata, expected grain,
  join cardinality, freshness and evidence meaning with the intake template.
  Leave inspection table names and mappings unknown until actually verified.
- Provide query validation for registered release queries: shape/schema checks,
  bounded counts/limited authorized samples and separate execution timing.
  Automatic checks use synthetic executors; live actions are explicit local
  developer actions, never startup probes against every city table.
- Keep selected schema facts/data-dictionary mappings separate from real rows.
  Default output contains metadata, counts and timing only; do not place real
  samples in the repo or dump catalogs into staff support output. Sanitized
  errors omit host/login/credential/path/response details. Exclude dev tooling
  from staff deployment artifacts.

**Done when:** a developer can repeat discover → intake → query authoring →
validation using fixtures, with a clear local city-PC procedure for real facts.
Selected schema metadata can be recorded safely; no production feature is
enabled and no live source discovery is falsely marked complete.

### Q4 — Normalize new records/subjects for shared views

**Objective:** issued permits and one-to-many subjects can feed multiple views
without being restricted to the population or layout of active review reports.

**Dependencies:** Q1/Q2; real adapters later require Q3's verified source intake.

**Instructions:**
- Reuse `32-records.js`, typed subjects, source membership, selectors and shared
  detail sections. An issued record survives with zero Plan/Zoning tasks and
  is not automatically added to existing review lists.
- Keep permit identity separate from public number and subject identity. Use
  verified agency/internal keys and explicit parent/attempt/result relationships.
  Preserve current mappings; do not invent unknown inspection IDs, silently
  partition records or introduce speculative cross-agency migrations.
- Retain full ordering timestamps, timezone/null semantics and separate current
  assignment, last actor and result author. Distinct attempts survive duplicate
  joins, replay, reordered arrival and one/two/one changes.
- Distinguish facts, eligibility and display. A source leaving its query scope
  is not global closure/deletion; no results does not establish no requirement.
  Missing parents/fields remain qualified until verified evidence arrives.
- Prove two test-only views reuse a dataset with independent membership, plus a
  lazy per-permit detail source. Reuse view metadata and `kind: "record"` where
  appropriate; never fabricate review tasks for non-review facts.

**Done when:** test-only issued records and inspection-shaped subjects traverse
the normal adapters/selectors/details path, including source failure and
arrival-order cases. Accepted lists/counts/links/notes remain unchanged, and no
inspection/expiration product query, rule or tab has been enabled.

### Q5 — Scoped caching, coverage and bounded access

**Objective:** parameterized datasets remain accurate, independent and affordable.

**Dependencies:** Q1/Q2; Q4 integration for the frontend proof.

**Instructions:**
- Key work by source/schema plus canonical typed parameters, scope, ordering,
  page/cursor and applicable execution context. Existing server caches and
  single browser snapshots keyed only by source cannot safely mix new scopes.
- Share in-flight work for identical requests; isolate different record/filter
  requests, generation tokens, errors, last-good copies and cancellation. A
  failed record B request must never display cached record A history. A detail
  snapshot must not replace a full list or delete unrelated source membership.
- Bound cache entry count/bytes as well as each response's rows/bytes/value
  size, query/subprocess wait and lifetime. Keep summary/view loading separate
  from selected-record history. No unused source loads during startup.
- Define stable ordering and keyset/cursor behavior if paging is needed.
  Bind cursor validity to the source/query/filter contract and a real snapshot
  guarantee where available. Detect invalid/changed scope; do not advertise
  stable cross-page totals without a guarantee the source can actually supply.
- Search/filter must cover the intended dataset. Counts distinguish matches,
  loaded rows, total/unknown totals and exclusions. Print/export covers full
  requested scope through bounded retrieval or clearly declares its limited
  scope; searching only a loaded page cannot appear to search all records.
- Keep fetched-at, source-as-of/watermark and live/copy class separate. Attach
  completeness and coverage to each logical request. Old/unversioned/partial
  answers and failures never silently become full-scope or current claims.
- Carry verified request scope/bounds in response metadata. Preserve that scope
  in exportable XML or mark it unknown when headers are lost. A downloaded
  record A copy cannot populate record B's detail cache; filenames do not prove
  source identity, scope or freshness.
- Reuse instrumentation; label total fetch versus SQL, serialization, transfer,
  parse and render costs accurately. Per-source budgets need fixture evidence
  and later real-volume confirmation; do not copy the review-history cap blindly.

**Done when:** normal-path tests cover identical/different scopes, parameter
normalization, cache eviction, late responses, concurrent details, failure/retry,
pagination changes and honest search/count/print behavior. Synthetic maximum
budgets pass and accepted lists keep full scope.

### Q6 — End-to-end proof and contributor handoff

**Objective:** demonstrate the process is repeatable before another product view
depends on it, and leave clear instructions for real-source integration.

**Dependencies:** Q1–Q5 software contracts; real source facts remain a separate gate.

**Instructions:**
- Register test-only issued-summary, inspection-work and per-permit history
  shapes with synthetic SQL/metadata executors. Exercise actual HTTP validation,
  parameter payloads, scoped caching/XML, browser adapters, shared selectors,
  details and source-quality UI. Do not stop at helper-only tests.
- Include a zero-review issued record; multiple attempts/results and concurrent
  owners; unknown requirements/dates; empty versus unavailable/partial sources;
  schema upgrade/rollback; scoped late-response isolation; two views sharing
  one source; and cross-record personal-note preservation.
- Run all AGENTS checks and relevant Chromium regressions. Add parameter-binding
  self-tests for Windows and bounded synthetic load/memory tests where behavior
  changes. Preserve existing history/fragmentation and R1–R10 regressions.
- Publish the data dictionary/intake example, source registration recipe,
  compatibility decisions, measured budgets, PR/test evidence and a future
  city-PC acceptance checklist. Maintain a matrix of software capability,
  schema facts, real access/freshness, business rules and feature enablement.
- For future source rollout: verify its actual query/access/keys, source age,
  workload and representative Accela comparisons before promotion. Baseline
  v5.93 acceptance remains accepted; new data families have new evidence.

**Done when:** a developer can add the next dataset through the documented
registration/adapter process with no generic view-ID branches, duplicate loader
or invented report dependency. All normal-path fixtures and required checks
pass, existing behavior survives, and unverified real-source inputs are clearly
listed. This completes the software foundation, not a future inspection feature.

## Delivery order and proof boundaries

| Step | Deliverable | Can proceed without city metadata? |
|---|---|---|
| 1 | Q1 contracts/inventory and intake template | Yes |
| 2 | Q2 binding plus initial request-key contract | Yes, with synthetic/Windows self-tests |
| 3 | Q3 metadata workflow and dictionary fixture | Yes for tooling; real discovery remains external |
| 4 | Q4 adapters and Q5 scope/caching/budget integration | Yes, using explicit test-only contracts |
| 5 | Q6 end-to-end proof and contributor handoff | Yes for software; no real-source access claim |
| Next | S1 issued-permit summary (maintainer selected) | Requires verified source facts, population and acceptance scope |

Use focused PRs and update ROADMAP evidence once per item; do not claim finished
work by appending conflicting summaries. Urgent verified defects/security issues
remain immediate maintenance; N1 acceptance and X1 DBA work can continue in
parallel with S1. Use ROADMAP for present priorities, not this historical delivery order.

## Information needed for actual future datasets

The shared software review can proceed independently. S1 and later real source
integrations need a completed intake and source-specific acceptance:

- Readable schema/table/view names, column types and parent/subject/event keys.
- Issued/closed/void population and the intended permit types/audiences.
- Source update schedule/watermark, authority for dates, timezones and NULL meaning.
- Inspection requirements versus scheduling/attempts/results, assignment and
  result definitions; historical corrections and event ordering.
- Representative volumes, normal staff filters/searches, useful scope and
  intended account access/SQL transport guarantees.

Ask only for facts that cannot be established from available schema/source
documentation. Do not ask for credentials or commit real examples. Missing
inputs block the dependent production adapter/rule, not independent Q work.
