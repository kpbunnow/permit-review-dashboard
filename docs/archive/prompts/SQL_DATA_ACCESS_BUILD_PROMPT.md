# Build prompt: first real SQL dataset after Q1–Q6

Current scope and status belong to [ROADMAP](../../ROADMAP.md). This replaces the
superseded instruction to rebuild Q1–Q6. The next dataset selected by the
maintainer is **S1: issued-permit summary**. Copy the prompt below into its
implementation task; verify current main and the available real source facts.

---

You are developing `kpbunnow/permit-review-dashboard`.

## Objective

Use the reviewed Q1–Q6 infrastructure to integrate the first real
issued-permit summary, independent of the old report populations. Complete
verified source intake before authoring a production query or assigning field
meanings. Do not rewrite the shared foundation or add an SSRS report.

The reviewed baseline is v6.03, with defects corrected in PRs #118/#119.
Resolve current main and inspect local work first; preserve concurrent changes.
Read AGENTS.md, docs/ROADMAP.md, docs/reviews/CODE_REVIEW_2026-12-09_SQL_FOUNDATION.md,
docs/SQL_FIRST_DATASET_CHECKLIST.md, docs/SQL_SOURCE_RECIPE.md,
docs/SQL_SOURCE_INTAKE_TEMPLATE.md, docs/SQL_DATA_ACCESS_PLAN.md,
docs/FOUNDATION_READINESS.md, docs/DIRECT_SQL_VIEWS_ROADMAP.md,
docs/RELEASE_ACCEPTANCE.md and the relevant staff acceptance instructions.

## Phase 1: establish real source facts

Follow the itemized SQL_FIRST_DATASET_CHECKLIST. On an authorized city
workstation, use the development-only fixed metadata discovery tool through
the existing configured connection/linked route. Do not contact city SQL,
SSRS or Accela from automated checks. Never request credentials or commit
real rows, staff information, raw driver errors or private account details.

Find or ask the source owner for:

- authoritative issued date/status, their timezone/NULL/correction/reissuance
  meanings and live versus reporting-copy update guarantees;
- verified agency/internal/public identity, stable keys, joins/cardinality,
  address mapping and intended account permissions;
- the maintainer's initial population: open issued versus also closed,
  included types/agency, void/withdrawn treatment and issued-date window;
- real volumes, acceptable query plan/time and transport/certificate decision.

Start with a narrow summary: identity, type, status, issued date and address
where available. An active Permit Issuance task means ready-stage work, not
proof of issuance. No plan review does not imply issued. Unknown evidence
stays unknown. If facts cannot be verified, finish independent synthetic
work and clearly identify the blocked production mapping; do not invent it.

## Phase 2: register the fixed source and adapter

Use report_scripts.py fixed SELECT text, _SQL_REPORTS, DATABASE_VIEWS,
DB_PROBES, the generated SOURCE_MANIFEST and the page descriptor. Bind explicit
typed parameters through the existing PowerShell 5.1 SqlClient/linked path.
No query text, connection target, table, column or sort expression may come
from a request or editable runtime file.

Declare role `records`, lazy loading, one-row grain, keys, scope, schema,
required/optional fields, parameters and complete row/UTF-8 byte/UTF-16
value/time/cache budgets. Choose real budgets from measured data. Prefer a
bounded complete summary first. Do not return page one as a complete workload.
If paging is necessary, use stable unique non-null keys, the automatic SQL
overflow binding (logical limit becomes limit + 1), authenticated session
cursors and honest partial/unknown-total semantics. Do not promise a database
snapshot the source does not provide.

Use the shared record identity/alias merge, lifecycle facts, record track,
selector and detail extension. A zero-review issued record must survive
without a fabricated review task and without joining existing review lists.
Preserve personal note keys, links and existing source/view IDs. Add drift
tests for the actual parameterized URL, required keys, schema, scope and budgets.

## Phase 3: prove behavior and compatibility

Use synthetic fixtures and mocked SQL only in automation. Cover duplicate
joins, zero-review records, status/type exclusions, date boundaries,
NULL/corrected dates, key conflicts, empty/unavailable/partial data,
oversized answers, schema compatibility, late/failing requests, notes and
normal list/filter/count/detail behavior. Two consumers must be able to share
a source without sharing inappropriate membership. Scoped detail sources,
if needed, must retain scope/schema and bounded page keys, qualify mixed
file/live provenance and recover from rejected cursors.

Run all AGENTS build/Python/JavaScript/lint requirements, manifest checks and
relevant Chromium scenarios. Keep maximum-history regressions passing.
Rebuild and commit the single HTML; bump runtime VERSION/CHANGELOG. Make
focused PRs, recheck current main/expected PR head, and merge only after all
required checks succeed. Do not publish to a staff share as part of this task.

## Phase 4: verify the real dataset before trial/promotion

On the authorized city workstation, validate the registered query with the
intended accounts, compare distinct counts for the identical scope against an
independent query, inspect the plan/time with the DBA and compare varied
records with Accela using SQL_FIRST_DATASET_CHECKLIST. Record sanitized dated
outcomes in a new source-specific acceptance item. Tests prove software, not
city permissions, authoritative semantics or business acceptance.

Only enable a trial after real-source checks pass; promote after dated staff
acceptance and maintainer agreement. Update ROADMAP once per stable item with
links to PR/test evidence, remaining source facts and acceptance status. Keep
objectives/instructions/dependencies/completion criteria organized; consolidate
superseded instructions rather than appending another competing status.

## Preserve scope and architecture

Keep standard-library runtime, Python 3.14 minimum, PowerShell 5.1/ASCII,
Windows integrated sign-in, no-console launch/update, loopback/Host checks,
read-only business data and one built HTML. Preserve accepted v5.93
SA01–SA16/F1–F8 and R1–R10 regressions. N1's expanded trial/SA17 and X1 DBA
encryption decision remain separate; do not infer their completion.

Keep personal tracking, the approved Site Plan one-year record-open window and
existing warnings/no formal new Site Plan deadlines. S1 declares its own scope.
Do not implement production inspection requirements/scheduling/results/history,
expiration policies, shared messaging or placeholder tabs. Those need separate
requests and verified source intake.

Deliver findings/fixes, PRs/check evidence, the actual source contract and
roadmap changes. State precisely what still needs the maintainer, staff or DBA.
