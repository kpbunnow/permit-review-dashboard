# Scheduled 5 a.m. review — December 10, 2026

Reviewed pinned main **360f0a2f186372d50ab00d626677c681d7d21c92** (6.30)
against the previous reviewed main **c1025bd8ba87fa7ce60d02a4c6389f4310f93fa1**
(6.27). All 198 tracked files matched GitHub before edits; earlier workspaces
were preserved in a separate review copy. Scope:

- [#154](https://github.com/kpbunnow/permit-review-dashboard/pull/154): DEV2
  plain-SQL authoring, projection preflight and numeric diagnostics.
- [#155](https://github.com/kpbunnow/permit-review-dashboard/pull/155): PERF1
  refresh batching and selected-person observations.
- [#156](https://github.com/kpbunnow/permit-review-dashboard/pull/156): cleanup
  and shared helpers; [#157](https://github.com/kpbunnow/permit-review-dashboard/pull/157): roadmap.

The recorded direction in #155 implements A/E immediately and supersedes the
earlier hold. Preserve that decision; it does not establish city acceptance.

## Verified PERF1 corrections (6.31)

1. **Displayed rows received the new source timestamp before replacement
   rows were painted (medium).** Hold Historic, complete a fresh main answer,
   then inspect the visible model. The before-fix browser assertion received
   the new main timestamp instead of the displayed snapshot's prior time.
   Preserve the old provenance, marked refreshing, until a paint. The bounded
   hold, immediate readiness invalidation, partial failures and recovery remain.
2. **Changes displayed another person's retained events under the selected
   person's heading (medium).** A fixture with Alice, Bob and an older unscoped
   event showed all three under Alice. Tag new events and their IDs by person;
   scope the list, unread counts and acknowledgments consistently. Switching
   names or selecting no name never reattributes history. Older unscoped
   events/acknowledgments remain stored with an explanatory note, and personal
   notes/follow-ups remain unchanged. The old failed-refresh smoke expectation
   deliberately changes: Sam's new baseline has no Alex event in its list.
3. **History restoration dropped the observation ordering timestamp (low).**
   Preserve `observed` when reading saved sources so same-load baseline merges
   retain their intended ordering. Synthetic round-trip/merge coverage added.

Implementation: [#158](https://github.com/kpbunnow/permit-review-dashboard/pull/158).
Browser scenarios cover the held source, both person choices, no name, scoped
unread/acknowledgment behavior and retained legacy history. Existing refresh
and storage-conflict recovery remain covered. My work & team staff acceptance
is still deferred; this is software verification only.

## Verified DEV2 developer-tool corrections

1. **Quoted comment markers corrupt preflight (medium).**
   `SELECT '-- text' AS RecordID FROM t` was read as an unnamed column because
   comments were stripped before string literals. A quoted `/* NAME */` was
   also mistaken for an unreplaced splice. Scan literals/comments together,
   and recognize splice placeholders only in actual comments.
2. **Set-operation aliases could pass a missing contract column (medium).**
   `SELECT a AS WrongName UNION ALL SELECT b AS RecordID FROM t` was treated
   as returning RecordID. SQL Server names the result from the first SELECT.
   Use that projection for UNION/INTERSECT/EXCEPT; cover both valid and missing
   contract cases. This remains structural validation, not a T-SQL compiler.
3. **Ambiguous lines were falsely precise (low).** Repeated authored SQL lines
   were mapped to the first match after a query declaration, potentially even
   in a later query. Restrict matches to the AST assignment where possible and
   return null when multiple candidates remain. Preserve the actual query and
   authoritative batch line rather than guessing a source location.
4. **Site Plan comparison errors could name the wrong query (low).** A mocked
   failure of the copy query was reported as LAND_USE_LIVE_SQL. Preserve which
   fixed query actually failed through sanitized discovery/worker diagnostics.
   Only registered query names are accepted; raw driver text remains excluded.

All four new Python regressions failed on 6.30 and pass after correction. The
tool update is developer-only; it does not alter staff runtime or executable
SQL. Preparation never updates its own `tools/sql_dev.py`: a kit reporting
outdated must receive the current tool or be extracted fresh before these
corrections apply. This does not require reinstalling the staff application.

## Validation and practical limits

- Baseline: 419 Python checks (15 local platform skips), 372 JavaScript tests,
  110 browser scenarios; build/manifest/syntax/pyflakes passed.
- Corrections: 423 Python checks (15 local platform skips), 374 JavaScript
  tests, 112 browser scenarios and 83 affected/incoming documentation links;
  all 16 remote-SQL tests pass. Exact-head Windows/Ubuntu/browser CI is required
  before merging each correction; the PR checks provide final run evidence.
- All eight registered executable query strings and all count probes are
  byte-identical to 6.27. DEV2 intentionally changed authored predicate
  fragments to plain text; compare the executable query, not that source text.
- Automated checks used mocks, synthetic fixtures and loopback only. No city
  SQL/SSRS/Accela contacted; no report rows, staff data or credentials committed.
  Local Python is 3.12; supported-runtime CI uses Python 3.14 on both platforms.
- Structural preflight does not compile all SQL grammar, verify city columns,
  establish row-read permission or validate business meanings. A real error's
  SQL number/batch line still requires city confirmation; do not manufacture
  production failures to obtain it. Native SQL Server fixture CI remains optional.

## Roadmap assessment and remaining work

DEV2, A/E and the 6.30 cleanup are implemented and retained. Consolidate stale
instructions in ROADMAP, NEXT_SESSION, PERF1_PROPOSAL and the compute plan:
the old A/E hold is historical, not another current status. Keep accepted
DEV1 offline/GitHub/live results and S2 source/view acceptance intact.

Next actions: use the current developer kit for remaining ordinary preview and
refresh checks; collect narrowed Assignments counts/timings; complete the S1
delta, intended second-account and DBA date-authority gates when available.
N1 remains a separate trial; Edge handoff and unavailable ready/hold cases keep
their prior limits. Accela navigation stays unresolved/skipped. All personal/team
staff checks remain deferred. X1 remains written risk acceptance, not proof of
encryption. Do not add deferred inspection/history/expiration views or restore
the removed Other reviews population as part of this review.
