# Foundation readiness plan

Priority adopted 2026-12-07, America/Chicago (2026-12-08 UTC).
Reviewed 2026-12-08 through v5.94. Staff acceptance of 5.93 passed and the
readiness gate is closed ([record](../FOUNDATION_READINESS.md#readiness-gate-closed-2026-12-08));
requested next actions 1–4 are evidenced in [the action review](../reviews/CODE_REVIEW_2026-12-08_ACTIONS.md).
[ROADMAP's status register](../ROADMAP.md#authoritative-status-register) owns the
current status for F1–F8. [FOUNDATION_READINESS](../FOUNDATION_READINESS.md) records
tested contracts and remaining integration. The target below remains binding;
helper tests alone do not complete every item. No deferred feature or new
source access is certified.

## Current priority and scope of this baseline

F1–F8 is the accepted earlier foundation baseline. The maintainer's new highest
data-access priority uses the reviewed [Q1–Q6 foundation](../SQL_DATA_ACCESS_PLAN.md)
for S1, the first real issued-permit summary ([checklist](../SQL_FIRST_DATASET_CHECKLIST.md)).
Its [build prompt](../prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md) reuses source
authoring, typed binding, metadata discovery, scoped caches and synthetic proof
for data independent of former reports. Do not rebuild the accepted foundation
or treat its tests as verification of new real source fields/access.
ROADMAP owns current status; this document retains F1–F8 targets/compatibility.

## Objective and scope

Make the dashboard easy to extend across a permit's lifecycle while preserving
the existing review experience and deployment. A permit without review tasks
must be representable independently of those tasks. Future queues should be
projections of verified record data, not additional copies of query, merge,
filter and detail logic.

This remains the structural baseline for future lifecycle work. Q1–Q6
extends it; S1 now exercises the highest-priority reusable data-access path
with a real source intake, before more complex feature scope. Newly verified
[R1–R10 regressions](../ROADMAP.md) remain immediate work and provide part of this foundation. Link shared implementation evidence to
both items rather than doing the same refactor twice.

No-review issuance is now implemented in v5.99 with its separate SA17 gate.
The maintainer is **not requesting these additional production views now**:
- issued permits needing inspections or reinspection;
- prior inspection results/history;
- permits approaching expiration or needing extension/renewal attention.

Use those examples as test shapes and design constraints only. Preserve the
accepted issuance/history features and current no-review trial (Other reviews
was removed by the December 10 maintainer decision),
but do not add new screens, production queries, disabled menu placeholders or business rules for
the deferred views. This plan also does not introduce shared tracking, messaging,
Accela writes, a new backend service or a framework rewrite.

## Target structure

The server continues running fixed, allowlisted SQL with the staff member's
Windows sign-in. XML remains a supported transport; deployment stays one built
HTML file and a standard-library local server.

```mermaid
flowchart LR
  Q["Fixed SQL / supported report"] --> S["Versioned source snapshot + coverage"]
  S --> A["Source adapter and validation"]
  A --> R["Shared permit records + typed collections"]
  R --> P["Pure selectors and evidence rules"]
  P --> V["Existing review views"]
  P --> D["Shared record details"]
  P --> T["Test-only future lifecycle examples"]
```

This is a target, not a claim that the existing record/track model already
provides every capability below. Existing review metadata remains useful;
non-review subjects must not need invented review tasks to fit that metadata.

## Implementation work

The v5.80–5.93 contracts and integration provide the starting point. Complete remaining
integration in small reviewable changes, preserving existing behavior and
personal tracking. Work on current defects can satisfy part of an F criterion;
link its evidence once in the roadmap register rather than claiming a second
implementation. See the readiness matrix for demonstrated versus target scope.

### F1 — Establish a record identity and lifetime independent of review tasks

**Objective:** keep one consistent permit record across sources and lifecycle stages.

**Instructions:**
- Evolve `30-permit-model.js` and source merges around record facts: identity,
  public number, type, address and evidence. Review presence is an attached
  fact, not the definition of whether the record exists.
- Prefer verified agency/internal Accela keys. Define explicit aliases and
  limited fallback rules for older exports that lack them. Do not merge records
  from different agencies merely because display numbers match.
- Keep source membership separate from record existence. Leaving an active-
  review query does not prove issuance, closure, expiration or deletion.
- Preserve existing eligibility: retaining a non-review record in the shared
  model must not automatically add it to the Building review list.

**Done when:** synthetic records with zero reviews and issued/closed/unknown
lifecycle evidence can be retained, linked and selected by record identity;
joining another source produces one record; missing sources and review removal
do not invent a lifecycle transition. Existing note/link identities migrate
without loss.

**Related:** R2/R7/R8; no new permit-record production query is required to prove this.

### F2 — Standardize typed subjects, relationships and timestamps

**Objective:** repeated tasks and future one-to-many data stay distinct.

**Instructions:**
- Define a small collection/adapter contract for record-associated subjects,
  with source ID, stable subject ID, kind, parent relationship and evidence.
  Keep review-specific fields in the review adapter.
- Support separate task instances and events. Future inspection attempts,
  results and authoritative date evidence must be attachable without forcing
  them into REVIEW_TRACKS.
- Preserve full timestamps for ordering; derive display/age dates separately.
  Define deterministic ties and missing-key limitations.
- Keep assignment, action-by and event actor separate; use verified stable
  staff identifiers where available.

**Done when:** duplicate join rows collapse while legitimate same-name tasks/
attempts survive; input order and one/two/one cardinality changes do not alter
identity; same-day times order correctly; parent/child references are explicit.
Test-only inspection/date-shaped subjects can attach without changing the
existing review selector.

**Related:** R3/R4/R6/R7/R10. Do not design a large unused inspection schema;
prove the minimal extensibility contract with synthetic inputs.

### F3 — Complete source contracts, coverage and independent loading

**Objective:** every source declares what it supplies and what it cannot establish.

**Instructions:**
- Extend the existing `DATABASE_VIEWS` / `_SQL_REPORTS` and browser
  `REPORT_SOURCES` contracts; preserve endpoint/view IDs. Record schema version,
  row grain, keys, nullable fields, record contribution versus enrichment,
  dependencies and diagnostics.
- Validate root/namespace and each row's key before caching. Keep fixed queries;
  if future bounded detail queries need parameters, use allowlisted typed
  parameters and database binding, never browser-supplied SQL.
- Declare population and completeness: record types, active/issued/history
  scope, date window, limits, paging and whether results are complete for the
  request. An active-review source cannot prove that an inspection is absent
  or that a review was never required.
- Distinguish not requested, unsupported, empty, unavailable, partial and stale
  results. Fetch time, source-as-of and verified freshness classification are
  separate; missing evidence remains unknown.
- Declare required/optional dependencies and source load policy. The v5.91
  loader resolves transitive `contract.depends`, validates missing IDs/cycles,
  reuses in-flight requests and gates dependent decisions on required coverage.
  `enriches` stays optional. Add graph/failure tests for new dependencies; a source
  that contributes records renders independently of unrelated failures.

**Done when:** one synthetic data family needs an adapter/descriptor/fixture
and invariants, not a copied endpoint/cache/loader; query allowlists and root/
row checks reject invalid inputs; tasks-only data works; coverage warnings
survive lazy loading, bounded results and failures.

**Related:** R1/R2/R8/R9; retain the approved Site Plan 30-day scope.

### F4 — Separate lifecycle facts from eligibility and presentation

**Objective:** a status word or missing task cannot become an unsupported business claim.

**Instructions:**
- Keep facts such as “issuance task active,” “issued date reported,” or
  “expiration date supplied” separate from decisions such as ready, inspection
  required, overdue or expiring.
- Centralize current eligibility calculations as pure functions over explicit
  evidence and source state. Return reasons and unknown evidence alongside
  the category, and invalidate derived state when its inputs/time change.
- Use domain-specific rules rather than reusing review-category enums for
  every future subject. Keep rules/version and their source/owner documented.
- Define extension points for later policies, not the deferred policies
  themselves. Absence from an active-review report cannot establish no-review
  exemption. The approved 5.99 no-task case instead uses an explicit complete-
  workflow SQL check plus active Permit Issuance;
  absent inspection results cannot prove a required inspection is outstanding;
  expiration cannot be invented from elapsed days after issuance.

**Done when:** current issuance wording agrees across views/details, stale or
unknown evidence qualifies the result, explicit completion wins over display
text, and an unimplemented policy returns unsupported/unknown. Contract tests
prove record facts can exist without computing a future eligibility rule.

**Related:** R1/R3/R4/R6. Future rules and dates need staff/DBA confirmation when requested.

### F5 — Make merging, source authority and persistence predictable

**Objective:** combining data never creates a contradictory or unstable record.

**Instructions:**
- Adapt each snapshot into normalized records/subjects before shared selectors
  run. Keep snapshots immutable and define field authority/conflict handling
  explicitly; arbitrary source arrival order is not an authority rule.
- Retain provenance for facts used in decisions. Do not combine old completion
  with new financial evidence and silently call the result current.
- Make merges idempotent with deterministic duplicate selection and explicit
  membership removal. Source absence or a bounded query's omission is not a
  global deletion/tombstone.
- Version normalized contracts and persistent observation keys. Preserve
  record-scoped notes, follow-ups, acknowledgments, saved view IDs and backups;
  migrate legacy keys only when a match is unambiguous.
- Use the v5.92 observation envelope/contract migration rules in
  [FOUNDATION_READINESS](../FOUNDATION_READINESS.md#observation-storage-and-rollback).
  Actual field-source revisions and provenance belong to decision observations;
  changing the contract must not create false new/gone events. Unsupported
  history is preserved; personal notes/backups retain their v1 contract.
- Bound in-memory retention independently of personal tracking; do not turn
  the browser into an unbounded agency-wide warehouse.

**Done when:** replay, changed arrival order, duplicate rows, partial refresh,
schema upgrades and rollback produce the documented equivalent state or an
explicit conflict. Notes and history association survive key migrations;
unresolvable identity remains qualified rather than silently reassigned.

**Related:** R1/R7/R8; reuse existing storage conflict protection.

### F6 — Decouple view selection and shared record details from reviews

**Objective:** adding a future record-oriented view does not copy the program.

**Instructions:**
- Keep source adapters, pure selectors, filter state and DOM rendering separate.
  Extend existing metadata rather than adding scattered view-ID branches.
- Let a view declare its record/subject selector, source dependencies, filter
  capabilities and count meaning. Do not require every view to have a review track.
- Keep one shared record-details composer with registered sections and lazy
  data dependencies. Show the relevant current sections; test a synthetic
  extension without adding inspection/expiration tabs to the product.
- Reuse navigation, links, keyboard/focus, comfortable/compact layout and
  coverage notices. Current lists and saved preferences must keep working.

**Done when:** a test-only record-oriented selector and detail section can
consume a zero-review record without modifying generic filter/loader/details
code; existing review counts and task drill-down remain correct. Empty/
unsupported sections are not shipped as misleading product placeholders.

**Related:** B1/B2 and current 24-inch display acceptance.

### F7 — Bound query, history and rendering costs

**Objective:** more future sources do not make every startup or refresh expensive.

**Instructions:**
- Load sources by declared need; load record details/history on demand; retain
  per-source single-flight/error caches. Never fetch the entire inspection
  history or every issued permit merely to prepare the foundation.
- Define bounded data access, ordering and completeness/count behavior before
  introducing paging/aggregation. Never hide late search matches or pretend
  a limited payload is the full agency workload.
- Separate server fetch, serialization, transfer, parse, merge, synchronous
  filter and user-visible rendering timings. Correct benchmark sampling.
- Preserve the v5.93 history total row/byte/value guards and maximum-shape
  audits in [PERFORMANCE](../PERFORMANCE.md#current-review-history-load-budgets-v593-f7).
  Over-budget answers are rejected in full with last-good retention, not
  silently shortened into misleading metrics. Real scope/Windows working-set
  acceptance remains SA10/SA14/SA15.
- Reuse 1k/5k/10k synthetic workloads; adopt incremental rendering only when
  measurements justify it. Preserve full-scope counts/search/print or label
  their explicitly bounded scope.

**Done when:** unused sources do not load, related requests share work,
measurements have actual completed samples, and documented budgets/limitations
are met on the agreed machine. New source registration does not multiply
startup queries. Production timings remain a separate acceptance exercise.

**Related:** R6/R9, D2; no database stress testing or automatic frequent polling.

### F8 — Publish capability evidence and extension instructions

**Objective:** “foundation ready” has a reproducible meaning without claiming
future data access or features have been delivered.

**Instructions:**
- Maintain a capability matrix distinguishing contract demonstrated, schema/
  fields discovered, access/freshness verified, staff rules accepted and
  feature enabled. Mark future sources unknown/deferred until evidence exists.
- Provide a short contributor recipe for adapter, descriptors, selectors,
  detail sections, synthetic fixtures, validation and migration.
- Record PRs, contract-test evidence, performance results and compatibility
  checks against the existing app. Map current A6/SA acceptance to the changed
  behavior; do not replace live acceptance with mocks.
- List future DBA/source questions (inspection identity/results/requirements,
  expiration/renewal authority, no-review exemptions) without running or
  publishing new queries now.

**Done when:** a maintainer can repeat the foundation proof below and identify
the exact remaining data/rule questions for any deferred view. Existing staff
acceptance is recorded honestly; future data access is not implied by a
successful test fixture or by access to a different table.

## Delivery order and completion gates

| Step | Work | Dependency/evidence |
|---|---|---|
| 1 | Immediate R1–R10 corrections with focused foundation improvements | Preserve original A1/A2 regressions; share evidence with F items |
| 2 | F1/F2 minimal identity and subject contracts, using existing adapters | No new views/production data families |
| 3 | F3/F4 source/evidence rules and F5 merge/migration behavior | Stable identities and corrected lifecycle/source behavior |
| 4 | F6 shared selectors/details and F7 cost controls | Contracts and deterministic merges |
| 5 | F8 repeatable proof, contributor recipe and readiness record | Evidence for F1–F7 and current acceptance limitations |

**Software-foundation proof:** a synthetic issued record with zero reviews can
be retained and opened by identity; two inspection-shaped attempts and a
date/extension-shaped fact attach without collisions; a record-oriented
selector/detail extension works in tests; unrelated source failure, stale
evidence, unknown fields, pagination scope and replay do not invent completion,
readiness or expiration. Test one/two/one subject changes and same-day timestamps.
The proof adds no new product view, policy, live query or global deadline.

**Compatibility gate:** required unit/build/lint/browser checks pass; existing
view IDs, counts, links, layouts and local tracking survive. Record code PRs
and results before marking F items implemented. Source access, source-as-of
and ordinary city-PC behavior remain separately verified.

**Future feature gate:** a later request for a particular view starts its
source/policy discovery and development. Operational rollout then requires
verified schema/access/freshness, agreed staff rules and source-specific
acceptance. Passing the software-foundation proof alone does not start or
enable the deferred views.

## Ready versus not yet demonstrated

The current capability matrix and integration gaps are maintained in
[FOUNDATION_READINESS](../FOUNDATION_READINESS.md). The authoritative item status
and dependencies are in [ROADMAP](../ROADMAP.md#authoritative-status-register).
Use those records instead of superseded planning snapshots. Current adapters
retain whole-key provenance, eligibility accepts explicit context, view profiles
have per-view membership and history has explicit bounds. Implemented software
proof now includes F3 required dependency loading/coverage, F5 observation
contract migrations/provenance and F7 maximum row/byte/memory audits (#103–#105).
The current-key baseline is accepted. New key-first/cross-agency work still
requires a verified source contract; Q1–Q6 adds the reusable authoring and
parameterized-access process without inventing those mappings. A future
adapter must prove its own dependencies, migration and budget; tested profiles
do not enable future product views.
SA01–SA16 acceptance of v5.93 remains recorded. N1/SA17 and X1 retain their
separate gates; future sources require their own intake and acceptance.

Do not introduce an ORM, generic plugin platform or a new database merely to
satisfy this plan. Evolve the working source/selector design in small steps,
prove the contracts with existing behavior and synthetic future-shaped data,
and document unknowns instead of building speculative features.
