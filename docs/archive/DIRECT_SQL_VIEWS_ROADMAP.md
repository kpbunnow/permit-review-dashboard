# Direct SQL views: implementation and acceptance guide

**Current data-access priority:** use the reviewed Q1–Q6 foundation for
S1, the maintainer-selected issued-permit summary. Start with
[SQL_FIRST_DATASET_CHECKLIST](../SQL_FIRST_DATASET_CHECKLIST.md), the
[design criteria](../SQL_DATA_ACCESS_PLAN.md), the
[copyable build prompt](prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md) and
[source intake template](../SQL_SOURCE_INTAKE_TEMPLATE.md). ROADMAP owns priorities
and status; this guide supplies retained source/view requirements and historical
phase details, not another backlog or acceptance register.

The accepted baseline includes SQL-first sources, independent loading, schema
checks, bounded history and no-review issuance. Original v5.93 SA01–SA16 is
accepted. N1's expanded source scope needs SA17/targeted SA09, and the X1
certificate question remains separate. New issued-summary fields/access and
future inspection/expiration mappings remain unverified; existing source access does not establish them.

## Start here

1. Reuse the reviewed Q1–Q6 software and accepted
   [F1–F8](FOUNDATION_PLAN.md) behavior. Complete S1 intake before its
   production mapping; preserve immediate regression fixes.
2. Separate dataset contracts and parameterized access from view selection.
   A new source is not required to match an old report's population or fields.
3. Keep existing endpoints/fallbacks compatible; SQL-only sources need no
   SSRS report, publication or arbitrary runtime SQL interface.
4. Prove software with synthetic executors first; use verified source intake
   and targeted city-PC acceptance before a later product source is enabled.

## Record-centered extension contract

The permit record is the root entity even when it has no active review task.
Each view must enforce its own selector; the union only chooses rows to build.
A shared track is not proof a record belongs to every view using that track.
Adapters supply record facts, typed subjects/events and provenance; selectors
decide view membership. Existing review views keep their own eligibility.
Do not force future inspection results, issued records or expiration evidence
into fabricated review tasks to satisfy the current track metadata.

Source descriptors must distinguish record contribution from enrichment,
subject grain/keys, required versus optional dependencies, population/window
and complete versus bounded results. An empty active-review source establishes
nothing about the existence of an issued permit or a required inspection.
Define field authority and source conflict behavior; arrival order alone
must not decide which lifecycle evidence wins. The loader now resolves required
dependencies transitively, rejects invalid graphs and shares in-flight requests
(#103); optional enrichment remains optional. Observations retain actual
field-source revisions under explicit upgrade/rollback contracts (#104).
Use [FOUNDATION_READINESS](../FOUNDATION_READINESS.md#observation-storage-and-rollback)
and the [current history budget](../PERFORMANCE.md#current-review-history-load-budgets-v593-f7)
when extending a source; do not infer those contracts from older phase notes.

F1–F8 requires a test-only zero-review record plus inspection-/date-shaped
subjects to traverse normalization, merging and a selector/details extension.
No live inspection/expiration query, new screen, business rule or disabled
menu placeholder is part of that foundation proof. Preserve local tracking
through explicit identity/schema migrations and keep current deployment.

## Current behavior versus target behavior

| Source | Implemented software evidence | Acceptance / next contract |
|---|---|---|
| Active workflow | SQL-first auto, actual-row fallback and R8 validation | Accepted v5.93 scope; preserve compatibility under Q1/Q2 |
| Historic | Named flags, blank-active and inactive-context corrections | Accepted v5.93 scope; new source/schema changes need targeted checks |
| Site Plan | One-year SQL scope, stable keyed-task observations and same-task filters | Original scope/keys accepted, [expanded scope pending](../RELEASE_ACCEPTANCE.md#site-plan-review-707) |
| Tasks/Other reviews | Independent rendering, explicit lifecycle, assignment timestamps/ties | Accepted v5.93; preserve parallel owner coverage |
| Issuance / no-review | Accepted readiness rule; expanded no-review source schema 2 in v5.99 | Original rule accepted; added population N1 needs SA17/targeted SA09 |
| History | Accepted definitions, recoverable/versioned load, bounded-period counts and row/byte/value/memory guards | Accepted v5.93 scope; Q5 adds per-new-source request/budget contracts |

The existing endpoints are `/ssrs.xml`, `/historic.xml` and `/landuse.xml`.
Keep them compatible; new database-only endpoints may use `/db/<approved-id>.xml`.
A shared registry must not silently change a source's established behavior.

## B1: server and browser registry contract

Keep fixed queries in `report_scripts.py`. Extend the existing `DATABASE_VIEWS`
table in `serve_dashboard.py`, `_SQL_REPORTS`, `REPORT_ENDPOINTS`
and single-flight caches. New database endpoints/caches/provenance are already
generated; DB probes and browser descriptors use explicit registration,
with drift invariants in `tests/test_database_views.py`. This is registration of trusted code,
not a mechanism for user-supplied SQL or arbitrary query files.

Each server descriptor must define:

| Field / responsibility | Required behavior |
|---|---|
| Stable source ID and endpoint | Allowlisted; never rename shipped IDs or expose arbitrary filesystem paths |
| Query reference | A fixed constant in the release; SELECT-only except its own temporary tables |
| Schema version and row grain | Declare one record, task instance or aggregate per row; identify stable keys |
| XML shape | Namespace, report name, table/attribute prefix, nullable-column handling |
| Required/optional fields | Validate the source contract before caching success; distinguish NULL from missing required schema |
| Empty-result policy | Active workflow suspicious-empty policy differs from a legitimately empty Historic/new queue |
| Source selection | database/report/auto where supported; explicit fallback order and at most one fallback |
| Time budget | Connect, command, subprocess, fallback, cache-wait and browser budgets documented together |
| Cache policy | TTL, single-flight, bounded waits and isolated error/last-good behavior |
| Freshness/provenance | Actual chosen source, source classification, fetch time, nullable source-as-of and watermark meaning |
| Diagnostics | Exercise the actual source contract/permission scope with no report content or raw errors in support output |

Generate endpoint dispatch, cache construction and diagnostic registration from
these descriptors where practical. Do not generate code strings or create a
universal query builder. For new database-only sources, omit meaningless
report URL/settings/fallback branches.

On the browser side, add a `REPORT_SOURCES` descriptor with URL, schema-aware
parser, merge adapter, timeout and load policy. Retain independent snapshots,
generation checks, stale-data handling, saved filters, focus and error boundaries.
Do not mutate a different source's cached snapshot during merge. Internal key
components must be offered as one source-reported tuple via `offerRecordIdentity`;
never assemble a verified key from unrelated partial rows. Alias grouping must
retain every distinct task instance and preserve existing personal keys.

**Proof of completion:** preserve the implemented registry and allowlist,
preserve R8 root/row validation and registry/probe/browser invariants, and
R2 source-independent rendering. Complete F3 versioned declarations. A descriptor's section is not proof
that its source cannot contribute records.

## A2–A3 / B2: task and record contract

Map these concepts to verified source columns; the names below describe a
contract, not an assertion that particular database columns exist.

| Concept | Meaning / rule |
|---|---|
| Record identity | Agency plus Accela internal IDs; public record number for display/link compatibility |
| Task identity | Stable workflow-instance key and any cycle/sequence necessary to distinguish repetitions |
| Task type and parent | Separate machine key/type, display label and parent-instance relationship |
| Assignment | Current assigned user ID, display name, department and assigned date; unknown stays unknown |
| Action-by | Last actor and action time, separate from current assignment |
| Workflow flags | Explicit presence, active and complete states, including unknown/missing evidence |
| Status | Raw status plus source-specific category mapping; approved-looking text alone cannot establish completion |
| Dates | Preserve validated full timestamps for ordering; derive day-only values for displayed ages |
| Context | Comments, contact references and other necessary record details |
| Provenance | Source ID, fetch time, classification and source-as-of attached to the relevant evidence |

Use current assignment for open workload and action-by for completed-history
attribution. Prefer stable user IDs; display names can collide or change.
Unassigned and assignment-not-reported are distinct when the source can tell them apart.

Use task IDs for merging and change tracking. Site Plan currently deduplicates
by parent/task label and creates positional local IDs. Verify what TID4/TID5
mean in the reference schema before adopting them; do not assume their meaning.
Join duplicates of one instance should collapse; two legitimate same-name
instances or review cycles must survive.

Historic needs explicit task-presence/activity/completion evidence so an
active blank task does not vanish beside a completed companion. Normalize its
named SQL and older positional SSRS inputs into the same model through
separate adapters. Missing SQL values must not become proof of absent work.

Open workload requires an active, unfinished task when reliable flags exist.
If flags are unavailable, expose the limitation and define a conservative
source-specific rule. Do not silently turn missing completion evidence into
complete. Completed context can remain visible without counting as open work.

## A4 / A6: freshness, access and source acceptance

The repository records that AccelaReporting base tables are a daily copy and
that BI_PERMIT_ACTIVE_WORKFLOW was measured live. Treat other BI/PL views as
unclassified until verified; joins can combine different freshness levels.
Historic currently reaches live data through ERDBPROD, subject to each account's
permissions and linked-server mapping. Do not promise universal reachability.

For each source, ask the DBA to identify its underlying tables, refresh schedule,
successful-load watermark, permission scope and remote execution identity.
Measure the complete dashboard query during ordinary and busy conditions.
Comparing COUNT or MAX(activity date) with live data is useful evidence, but
cannot prove copy freshness or population equivalence by itself.

Carry these values separately:
- `fetchedAt`: when the server obtained this response; the browser can also
  record when it received it.
- `sourceAsOf`: verified source/snapshot timestamp, or null when unknown.
- `freshnessClass`: live, daily copy, unknown; state the measurement basis.
- `actualSource`: database or SSRS, including fallback; downloaded files remain
  identified as loaded copies with no invented export time.

Display, for example, “Loaded 9:58 CT · daily copy · source as-of unknown.”
Never label a newly fetched unknown/daily source “live” or automatically
describe it as yesterday's data. Keep both component timestamps visible when
mixed-source evidence drives readiness.

Verify SQL session encryption and trusted certificate/hostname configuration
with IT. The current connection string does not explicitly request encryption;
server enforcement must be checked. Prefer validated encryption without a
certificate-verification bypass. Confirm linked-server least-privilege mapping.
A GPROCESS diagnostic succeeding does not establish permission for every table
read by the actual Historic query.

Use [RELEASE_ACCEPTANCE](../RELEASE_ACCEPTANCE.md) and
[the acceptance record template](../ACCEPTANCE_RECORD_TEMPLATE.md) for dated
evidence. Test a second staff identity and compare actual IDs, task instances,
assignment, status, completion and readiness over several working days.
Resolve differences from SSRS against the agreed Accela population; matching
an old report's omission is not the correctness objective. Store only sanitized
findings and counts in Git.

## Source candidates: verify before use

The earlier SQLELAM reference pack supplies candidate names below. It is an
external schema reference, not an executable contract in this repository.
Verify columns, keys, freshness, permissions and actual grain before coding.

| Candidate | Expected use | Particular checks |
|---|---|---|
| BI_PERMIT_WORKFLOW | Issuance, trade and agency tasks | Active/completion/assignment fields, task-instance identity, exact task names |
| BI_PERMIT_WORKFLOW_HISTORY | Decisions and review cycles | Event identity, true decision statuses, duplicate history, reopening/cycle boundaries |
| BI_PERMIT_RECORD | Record facts | Agency/internal IDs and one-row-per-record uniqueness |
| BI_PERMIT_FEE / BI_PERMIT_PAYMENT_HISTORY | Issuance financial evidence | Financial authority, latest balance semantics, pre-aggregation and holds |
| BI_PERMIT_PROFESSIONAL | Contractor context | Multiple professionals, primary selection and inactive records |
| BI_PERMIT_INSPECTION | Scheduling/results | Scheduling changes, cancellations and reinspections |
| BI_ENF_* | Enforcement | Separate authorization and minimum necessary sensitive fields |
| PL_*, BCHCKBOX, L3APO_ATTRIBUTE | Site Plan/custom-field/address context | Freshness, active records, address selection and join fan-out |

Aggregate one-to-many fee/payment/contact/history sources to the required grain
before joining, or retain an explicit list. Adding an unrelated join row must
not change balances, readiness, task counts or reviewer attribution.

## C1: issuance rules before implementation

The first operational queue should answer what prevents issuance.

- **At Permit Issuance:** the explicitly active issuance task is reported.
- **Ready to issue:** all agreed required review/completion evidence is clear,
  financial and other holds are resolved, and evidence is sufficiently current
  under the staff-agreed policy.
- **Needs verification:** a prerequisite, completion flag, owner, balance,
  hold or source freshness cannot be established.

Confirm required reviews and exceptions with staff; do not assume every
department is required on every record. Missing evidence is not clearance.
Show the reason, next owner, evidence time and an Accela action link.
The dashboard never advances workflow or changes fees.

For Site Plan's separate LM alert, retain an active unfinished LM Agency
Verification parent, at least one reported subtask and explicit completion of
every reported subtask. Keep the wording “reported subtasks”; do not claim the
source proves a complete required-agency roster unless that roster is supplied.

## D1: metric definitions

Agree and document:
- first qualifying decision statuses, excluding assignment/intake events;
- actual resubmission cycles rather than repeated identical status rows;
- reopened task handling and deterministic ordering for tied timestamps;
- gross elapsed time versus staff time versus applicant waiting;
- attribution to the actor who performed a decision, not today's assignee;
- excluded/missing evidence and business-day/holiday interval endpoints.

Return bounded aggregates or date boundaries, not raw histories at every
refresh. Fetch history when Metrics opens. Ten varied hand-checked permits,
including reopened and applicant-wait examples, must agree before publication.
Explain coverage; raw counts alone should not imply comparable staff productivity.

## B2 / D2: loading, scale and display objectives

Keep the current comfortable office-monitor layout, density options, keyboard
support and detail width. New views should use the same status language and
filter placement, explicitly distinguishing record counts from task counts.
Show a compact “why this needs attention / next owner / evidence time” line.

Load a source when its selected view, daily-work scope or opened Metrics needs it.
A combined team view must request its full declared scope and identify pending,
missing, stale or limited-window sources. Do not optimize by silently omitting work.

Measure query, PowerShell serialization, payload transfer, XML parsing, merge,
render and filter costs independently. The cache is per workstation, so
evaluate multi-user database load. Do not add automatic frequent polling merely
because SQL is direct. Preserve single-flight and source failure isolation.

Use Phase D2's recorded pilot budgets and 1k/5k/10k fixtures to choose rendering
changes. Pagination/incremental rendering must retain complete search, accurate
counts, print output and keyboard/focus continuity. Test Full HD at
100/125/150% scaling, 200% equivalent zoom, both themes and long task/comments.

## v5.75 follow-up requirements

These are continuing regression requirements. Current implementation evidence
and remaining objectives are in ROADMAP; do not reopen an item solely because
this historical requirement uses imperative language.

These extend the checklist rather than starting a new architecture:

- **R1:** readiness derives from both evidence and its state/time. Its cache
  must invalidate on expiry and metadata-only changes; unknown provenance
  cannot acquire an unconditional live-data readiness claim.
- **R2–R4:** source independence and explicit lifecycle flags must hold for
  every consumer, including Other reviews, inactive Historic context and staff
  filter drill-downs. A status word is not a completion flag.
- **R5–R6:** history must use a recoverable fetch/parse lifecycle with visible
  stale data, explicit terminal states, bounded/task-scoped queries and agreed
  event/interval definitions. Preserve uncertainty when a transition is missing.
- **R7:** instance identity must survive one/two/one same-name cardinality
  changes, not only row-order changes. Migrate observed-history keys explicitly.
- **R8:** validate source root/namespace and each required key on every row;
  a union of attribute names across rows is insufficient.
- **R9:** benchmark completed debounced actions, assert the actual sample count
  and distinguish function time from end-to-end user-visible latency.
- **R10:** preserve full timestamps and deterministic ties when selecting
  assignments; day-only dates belong in display/age calculation, not ordering.

Current trial readiness remains conditional on staff rules: absence of other
active tasks does not itself prove every required review was completed or
exempted. Verify missing fee statuses, NEW status meaning, hold severities,
inactive prerequisites and whether an unreported next owner needs verification.
Current assignment still lacks stable staff IDs; verify name collisions and
multiple active fixed-review instances before claiming complete coverage.

## New-view definition of done

Use this checklist in every new-view PR; mark external checks Pending rather
than implying they passed in CI.

- [ ] State the staff question, target audience, view/track IDs and source scope.
- [ ] Record verified keys, row grain, required/optional fields, assignment and
      completion semantics, freshness, permissions and trial/rollback behavior.
- [ ] Ship a fixed query, server registry entry, browser parser/merge adapter
      and REVIEW_TRACKS/REVIEW_TYPES metadata; keep existing view IDs stable.
- [ ] Add synthetic cases for empty/malformed output, NULLs, missing fields,
      unknown statuses, duplicate join rows, repeated task names, ties,
      reassignment, cancellation, reopening and incomplete/unknown completion.
- [ ] Verify parser-to-render behavior, same-task staff/type filters, exact
      count drill-down, personal tracking continuity and readiness explanations.
- [ ] Exercise SQL failure, permission denial, timeout, fallback, downloaded
      files, stale last-good data and partial source outages with mocks.
- [ ] Run AGENTS.md's Python, JS, build and lint checks; run browser scenarios
      for DOM/filter changes, using synthetic reports only.
- [ ] Record query/payload/render timings and check startup does not fetch
      unrelated new sources.
- [ ] Complete city-machine checks with a second account, record the actual
      query/record/task comparison and staff acceptance, and verify rollback.
- [ ] Update roadmap status with PR, release and sanitized acceptance evidence.

## Boundaries retained

Fixed SQL in the release, staff Windows sign-in, least privilege, loopback-only
serving, standard-library runtime and single built HTML remain requirements.
Do not commit real report data, store credentials or add arbitrary SQL execution.
No Accela writes, shared hosting, shared notes or messaging are included.
Site Plan uses a one-year SQL window without new formal deadlines.
Inspections and enforcement remain later discovery items under Phase E.
