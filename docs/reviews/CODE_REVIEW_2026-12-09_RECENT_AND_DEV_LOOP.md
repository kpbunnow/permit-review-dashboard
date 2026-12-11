# Recent PR review and faster SQL development — December 9, 2026

Reviewed current main `afe0d27320f9e216cc5a296722b710c082e9aeb7` (v6.16),
covering #130–#138 since the last reviewed v6.09 revision. Preserved existing
work and reconstructed all 190 tracked files against that revision before
editing. Read AGENTS, roadmap, S1 intake/results, prior findings and acceptance
handoffs. Current status belongs only to [ROADMAP](../ROADMAP.md).

New dated evidence changes the earlier assessment: S1 is implemented and the
maintainer accepted its own-account source test on v6.13 (5,421 permits), with
second-account access and DBA confirmation of date authority still pending.
X1 has written maintainer risk acceptance for the current scope; encryption
has not been established. S2's live mapping has city evidence, while its full
source/view acceptance remains pending. These are not reset to unstarted work.

## Verified issues and fixes

| Issue / reproduction | Correction | Validation / remaining limit |
|---|---|---|
| S1 query had only a lower issued-date bound; a future completed Issued date qualified as within the last 90 days | v6.17 #139 adds an exclusive tomorrow bound to the shared source/probe predicate | Executed actual portable population predicate/probe on synthetic current/future records; accepted event mapping and valid population unchanged |
| Issued view described overlapping task counts, showed an inapplicable assignee, used review-work metrics and started unrelated Assignments when selected as the initial view | v6.17 #139 uses distinct-record guidance, applicability-aware details, record metrics and standalone initial record-source loading | JS and Chromium tests cover saved Issued startup with zero Assignments/main requests, accurate header/counts, details and no review-history fetch. Sources already requested earlier still refresh; full Assignments scope is retained |
| Site Plan comparison treated two wrong empty XML roots as success, accepted missing workflow keys, and misclassified whitespace-only empty contact names as changed | v6.17 #139 verifies report shape/keys, refuses invalid comparisons and counts blank-contact additions correctly | Synthetic wrong/keyless/empty/added-contact counterexamples; output remains counts only. Existing intended spacing/case/order handling retained |
| compare-site-plan ran real queries without an explicit live flag | v6.17 #139 requires --live | No-flag regression proves no query invocation; new instructions consistently include the flag |
| Launcher retries reopened the old app before explaining an installed version mismatch, resetting that app's heartbeat/handoff timer indefinitely | v6.18 explains the mismatch without opening another old-version window; same-version reuse is unchanged | Synthetic loopback server + mocked-window regression; 600-second idle grace retained, not guessed shorter. City Edge handoff still needs a targeted retest |
| Issued Full details hardcoded live provenance for downloaded/retained answers | v6.18 uses the shared freshness formatter, qualifying file, stale, unknown and live states | Synthetic state/render coverage; no new watermark claim |
| Site Plan freshness matched a mutable global answer by byte equality, so a separate equal-byte response could borrow a newer live marker | v6.18 matches the actual answer object, consistent with cache fetch timestamps | Equal-but-distinct synthetic answer regression verifies the earlier response does not inherit live provenance; unknown is retained conservatively |

S1's open cosmetic observations are updated in its intake instead of left as
contradictory pending instructions. Source comments now distinguish tested trial
mapping from still-unconfirmed DBA authority. No new production inspection,
inspection-history or expiration view was added. Personal tracking, stable IDs,
read-only business data, loopback/Host protection and the approved Site Plan
30-day record-open window remain. All My work & team staff acceptance is deferred.

## Open dependency PRs #66 and #67

Both were stale and unmergeable against current main; their changes were small
and suitable after rebasing and testing. Preserved current application files,
rebased only their dependency changes with expected-head checks, and merged
only after required Windows/Ubuntu/browser CI passed.

| PR | Assessment / delivered change | Checked head / CI |
|---|---|---|
| [#66](https://github.com/kpbunnow/permit-review-dashboard/pull/66) | setup-node 7.1.0 → 7.2.0. Official release tag resolves to pinned `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`; contains maintenance/security dependency updates. CI tooling only; staff runtime unchanged | `bb19b62eb7fb83a76952631239f45ebd8cbc1ac7`; [48373160951](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48373160951) |
| [#67](https://github.com/kpbunnow/permit-review-dashboard/pull/67) | Playwright 1.65.1 → 1.65.2 security maintenance patch. Package/lock integrity preserved; local locked installation and npm audit report zero vulnerabilities. Development browser tooling only | `b1a0ce03912b996e03e1bbbc87675ec645e59bab`; [48373562335](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48373562335) |
| [#139](https://github.com/kpbunnow/permit-review-dashboard/pull/139) | v6.17 date-window, record-view and comparison corrections above; includes the merged dependency updates | `11c9038f18a55e74acaa1e4cb418721b4584b18e`; [48375376273](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48375376273) |

Dependency updates introduce no staff runtime dependencies. The development
kit remains standard-library Python. Do not interpret a clean development
package audit as proof of SQL transport encryption or intended-role access.

## Faster SQL iteration without Git

The maintainer confirmed Git is unavailable on the city workstation. Implemented
[SQL_DEVELOPMENT_LOOP](../SQL_DEVELOPMENT_LOOP.md) and `tools/sql_dev.py`:

1. Extract the developer kit once, outside the installed app.
2. Prepare a branch/commit: resolve one immutable revision and download four
   source files from this repository, checking blob hashes and Python syntax.
   GitHub is contacted here, not SQL; failed preparation keeps the old candidate.
3. Preflight offline in a fresh process. Report runtime version, commit, query
   SHA-256, schema and structural errors. This catches the actual S1 remote-
   string and clause-order errors; it is not a SQL Server compiler.
4. Run one fixed registered query with explicit --live. Report counts, bytes,
   timing and sanitized contract/error categories; parameters are not echoed.
   Legacy SQL-report checks are explicitly shape only, not invented key proof.
5. Save UTF-8 JSON directly with --output, avoiding PowerShell redirection
   encoding. Existing unrelated files cannot be overwritten as reports.
6. For GUI work, use the same candidate on a separate loopback port/origin.
   Staff port and busy development ports are refused; no stale server reuse.
   The installed app, desktop shortcut, user profile and staff package are not
   updated. Stop the preview before preparing another revision.
7. Repeat on the small branch until validated, then package/promote the staff
   release once, after its normal CI and targeted acceptance.

The fixed SQL lives in committed Python source, not caller-provided SQL/files or
a new HTTP SQL editor. Preview uses the existing loopback-only server. Source
scopes, parameter types, permissions and query budgets are unchanged. Candidate
caches/logs are ignored by Git and excluded from the staff archive. Hashes check
revision consistency/corruption, not code-signing authority.

**Actual client check:** downloaded the four files for checked commit
`11c9038f18a55e74acaa1e4cb418721b4584b18e` from public GitHub and completed
its offline issued-query preflight. No city service was contacted. The city
workstation's GitHub access, SQL execution through the new helper and real GUI
preview still need the itemized acceptance in NEXT_SESSION. If city network
policy blocks GitHub, a fresh developer kit in a new folder can check its bundled
code; do not bypass the policy or add credentials to files.

## Validation and handoff

- Baseline v6.16: 386 Python checks (15 local platform skips), 372 JS tests.
- v6.17 corrections: 390 Python checks (15 local skips), 373 JS tests,
  106 synthetic Chromium scenarios; build, manifest, syntax and pyflakes pass.
- v6.18/kit: 404 Python checks (15 local skips), 374 JS tests and the same
  106 synthetic Chromium scenarios; required build/manifest/syntax/lint checks.
- Developer regressions cover immutable pinning, download failure preserving
  current state, hash corruption, path/installed-root refusal, isolated worker
  imports, no-SQL preflight, safe errors/parameters, explicit preview opt-in,
  busy-port refusal and report-file preservation. Extracted archive tests run
  its offline command without a checkout. A final extracted-preview check
  caught the helper passing --port to a server that accepts only the existing
  PERMIT_DASH_PORT environment setting. The developer-only follow-up corrects
  the child environment without changing the parent/staff configuration and
  adds an actual extracted-helper/server health/version/HTML regression. It
  never runs page JavaScript or data endpoints. No runtime release-list change.
- Required Windows/Ubuntu/browser CI also audits locked tooling and the
  existing maximum-history/browser/server/fragmented-stream budgets. The PR
  introducing this document must pass those checks on its exact head before
  merge; its PR/checks provide this final delivery evidence.

Build with `python tools/make_release.py` and
`python tools/make_sql_verification_bundle.py`; verify archive integrity,
manifest hashes and packaged runtime bytes against the reviewed tree. No staff
share or live city connection is published by these builders.

## Best next development

**First:** validate DEV1 on the city PC, finish S2 checks and the remaining S1
trial gates without restarting completed intake. The existing live database
route works; new tables still need their own verified fields/keys/roles.

**Next engineering priority:** PERF1. The maintainer explicitly retained all
244,135 active workflow tasks (about 64 MB / 68 seconds). Separate bounded
current-assignment enrichment from lazy access to the full cleanup workload,
with measured plans/indexes, stable paging, honest counts/search/print coverage
and staged rendering. Do not discard old active workflows or merely increase
the timeout to make the screen seem faster.

**Then:** DEV2. Author ordinary SQL constants with generated remote quoting,
test full projections and add safe numeric SQL error/line diagnostics. Consider
a disposable synthetic SQL Server schema for real T-SQL compilation when CI
infrastructure permits; count probes and structural regex checks cannot prove
column existence, SQL Server plans or native grammar comprehensively.

**Display:** preserve the approved compact layout. Consider a small visible cue
for inferred/last-action ownership and urgency, explicit age units and keyboard-
accessible full text where descriptions truncate. Future record/subject views
need their own applicability/count/metrics rules, not review labels everywhere.
Introduce inspection/history/expiration views only after their own source intake
and authorization; do not infer requirements or expiration from missing rows or
elapsed days. Current item objectives, dependencies and completion criteria are
consolidated under DEV1/PERF1/DEV2/UX1 in ROADMAP.
