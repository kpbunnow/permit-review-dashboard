# Build prompt: reusable direct SQL data foundation

Copy the prompt below into the implementation task. Status and priority are
authoritative in [ROADMAP](../ROADMAP.md); detailed criteria are in
[SQL_DATA_ACCESS_PLAN](../SQL_DATA_ACCESS_PLAN.md). This prompt authorizes work
when invoked as a new build task; its preparation does not implement the plan.

---

You are developing `kpbunnow/permit-review-dashboard`.

## Objective and scope

Implement roadmap Q1–Q6, the highest planned development priority: a reusable
direct-SQL data foundation that lets future views consume data never used in
the old SSRS reports. The normal path must be:

**Discover schema → document source → author fixed SQL → register contract →
validate/bind parameters → fetch a scoped dataset → normalize records/subjects
→ reuse selectors/details → verify and release.**

The code baseline when this prompt was prepared was main v5.99 at
`a08739dc361a0a9a00e2f4ab3dac26af34b32daa`. Resolve current main first, review
newer developments, inspect local work and preserve it. Do not assume that
saved checkouts or this baseline are current.

Read `AGENTS.md`, `docs/ROADMAP.md`, `docs/SQL_DATA_ACCESS_PLAN.md`,
`docs/SQL_SOURCE_INTAKE_TEMPLATE.md`, `docs/FOUNDATION_PLAN.md`,
`docs/FOUNDATION_READINESS.md`, `docs/DIRECT_SQL_VIEWS_ROADMAP.md`,
`docs/ARCHITECTURE.md`, `docs/RELEASE_ACCEPTANCE.md`, the latest review and
the staff acceptance checklist. Use existing contracts and implementation;
do not commission another F1–F8 rewrite.

This task covers shared infrastructure and test-only issued/inspection-shaped
proof. Do not implement or enable production issued-permit, inspection,
inspection-history or expiration views/queries/rules/tabs. Real schema/access
facts remain unknown until verified. Existing no-review issuance stays in
scope for compatibility, with its separate SA17/targeted SA09 acceptance gate.

## Preserve the working program

- Keep the Python stdlib runtime, Python 3.14 minimum, Windows PowerShell 5.1
  SqlClient bridge, Windows integrated auth, loopback-only binding/Host checks,
  no-console launch/update behavior and one committed built HTML file.
- Keep trusted SQL in release code. The browser supplies only registered IDs
  and declared values, never SQL, arbitrary identifiers/targets or query files.
  No staff SQL console, new shared service, runtime package/CDN or framework.
- Preserve accepted review/issuance/history behavior, source/view IDs, lazy
  loading/query counts, links, filters, current key semantics, notes/backups
  and explicit observation migrations.
- Preserve the 30-day Site Plan record-open-date window, existing warnings,
  no new formal Site Plan deadlines and personal-only tracking. Messaging and
  other deferred audiences stay on hold.
- SA01–SA16 acceptance of v5.93 remains recorded. Do not claim that this
  certifies new sources. N1/SA17 and X1 encryption/certificate work stay separate;
  do not weaken security or invent certificate/access guarantees.
- Automated checks must not call city SQL, SSRS or Accela. Use mocks and
  synthetic fixtures only. Never commit real data, staff details or credentials.

## Delivery phases

### Q1: complete the registered-source contract

Inventory `report_scripts.py`, `_SQL_REPORTS`, `DATABASE_VIEWS`, endpoints,
cache/probe registration and browser `REPORT_SOURCES`. Define one owner for
each contract fact, with generation or drift tests for mirrored metadata.
Extend incrementally. Specify source/schema IDs, query reference, transport,
grain, keys, nullable fields, empty behavior, contribution/enrichment, required
versus optional dependencies, parameter definitions, scope, freshness/source-
as-of, limits, load policy, minimum versions, diagnostics and acceptance.
Adding a synthetic source must not require a generic source-ID branch.

### Q2: implement actual typed, bound requests

Support declared record/date/enum/search/limit requests on registered routes
without breaking existing calls. Reject unknown/duplicate/malformed/oversized
arguments before SQL execution. Distinguish missing/NULL, normalize once and
make timezone/sort/search semantics explicit. Sort identifiers are trusted
registered variants, not raw request fragments.

Pass bounded structured values from Python into PowerShell and bind explicit
SqlClient types/lengths. Prove values never become executable SQL, including
the actual linked-server/remote-query hop; outer binding plus concatenated
inner SQL is unacceptable. Select a supported binding mechanism and test the
real payload/parameter objects. Do not substitute escaping, AddWithValue type
guessing, ad-hoc query builders or an unverified remote API. Preserve existing
authentication, no-console subprocess behavior and timeout/error handling.
Redact parameter values from HTTP access logs/query strings, support output,
driver-error messages and cache-key diagnostics; no private values are echoed.

### Q3: add a developer-only discovery/validation workflow

Use fixed metadata SELECT templates with bound filters and a metadata fixture.
Discover selected schema/column/type/nullability/key/relationship information
through an authorized local procedure; no generic runtime SQL editor or staff
endpoint. Complete the intake/data dictionary before a real adapter is enabled.

Validate registered queries with shape checks and bounded counts/samples when
separately authorized locally. Synthetic executors cover automated tests.
Metadata visibility does not prove table access. Default output is metadata,
counts/timing and sanitized failure categories; exclude real rows/private
identifiers and raw errors from repo/support output. Development tools must
not enter the staff release archive.

### Q4: integrate new data through records and subjects

Use existing identity/provenance/membership, typed subjects, pure rules,
selectors and detail extensions. Prove a zero-review issued record can carry
distinct inspection-shaped attempts/results/parents with full timestamps and
separate assignment/action/result actors. Do not invent review tasks or new
inspection key mappings. Maintain deterministic duplicate/replay/arrival-order
behavior and qualify unknown requirements, dates, conflicts and missing parents.

Register two test-only views sharing a source with independent membership and
a per-permit lazy detail source. No production feature registration or empty tab.

### Q5: isolate scope, costs and coverage

Refactor request/cache/snapshot identity as needed: source-only caches and one
snapshot per provider cannot mix different parameter scopes safely. Use a
canonical source/schema/typed-parameter/scope/order/page/context key. Share
identical in-flight work, isolate other keys, and bound entries/bytes/TTL.

Test A/B record and filter races: failed B must not show A's history, late A
must not paint into B, and details cannot replace a whole list or imply global
deletion. Keep source coverage, last-good/error state and tokens scoped.

Define per-source row/byte/value/time budgets and stable keyset/cursor semantics
when paging is required. Do not invent source snapshot/watermark guarantees.
Search/filter/count/print must cover the intended dataset or visibly state
their limits; a loaded page is not the whole workload. Distinguish fetched-at,
source-as-of, live/copy, partial/unavailable/empty and unknown totals. Retain
lazy summaries/details and accurate, separated performance measurements.
Carry scope/bounds in response metadata and preserve them for exported copies
or mark them unknown. File names do not verify scope; imported record A history
must not enter record B's cache when HTTP headers are absent.

### Q6: demonstrate the full path and publish the contributor recipe

Use test-only issued-summary, inspection-work and per-permit history contracts.
Exercise the actual HTTP → validation → bound payload → scoped cache/XML →
browser adapter → shared selectors/details path with synthetic executors.
Helper-only proof is insufficient.

Cover zero reviews, repeated/concurrent subjects, unknown requirements/dates,
reorder/replay, partial/failure/retry, parameter injection/invalid values,
scope/cache eviction, cursor changes, late responses, source/schema upgrade and
rollback, and preservation of personal notes. Keep all existing regressions.
Add meaningful Windows parameter-object self-tests and browser/budget checks.

Document the source authoring recipe, dictionary/intake example, compatibility
decisions, per-source budgets, measured results and future city-PC checklist.
Separate software proof from real schema/access/freshness, staff rules and
feature enablement. Update ROADMAP once per stable Q ID with PR/test evidence.

## Questions and external inputs

No live source information is needed to build the shared software and synthetic
proof. Do not guess actual inspection tables, IDs, authoritative dates, required
inspection rules, record types, update schedules or permissions. Use the intake
template for verified facts. Ask concise targeted questions only for missing
decisions that block a dependent step; continue independent Q work. Credentials
and real report exports are not requested.

Real future queries need intended-role access, full key/join semantics, useful
scope/volumes, update/watermark guarantees and representative Accela comparisons.
Record those checks separately before enabling/promoting the source/view.

## Verification and delivery

Complete Q1–Q6 in focused phases/PRs; do not stop after drafting architecture or
adding unused abstractions. Keep the normal program usable after every phase.
For each code phase follow AGENTS, bump VERSION/CHANGELOG where staff-facing,
rebuild HTML for source changes and update release file lists if runtime files
are added. Use the project development lock files/tooling.

Run:

```bash
python tools/build_dashboard.py
python tools/build_dashboard.py --check
python -m unittest discover -s tests -v
node tools/check_inline_js.js
node --test
python -m pyflakes serve_dashboard.py report_scripts.py launch_app.py install_dashboard.py Permit_Dashboard.pyw tests tools
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
```

Run relevant existing maximum-history/fragmentation audits and changed-source
budget/parameter tests. Repeat/broaden checks when changes or failures justify
it. Validate documentation links, stable IDs and compatibility anchors.

If the session authorizes publication/merging, push focused PRs and merge only
after required Windows/Ubuntu/browser checks pass on the expected head. Recheck
main/PR head and preserve concurrent work; no city deployment or live-source
acceptance is implied by merging. Report implementation, tests, PRs, limitations
and remaining source-specific inputs. The software gate is complete only when
the end-to-end Q6 proof and accepted-program compatibility gates pass.
