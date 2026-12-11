# Independent review: Plan Review Dashboard, 2026-12-07

Reviewed repository: kpbunnow/permit-review-dashboard.
Revision: a42c755f1661a9ef33b1425d8a24de189a50477c (v5.64, main).
GitHub main was checked again at the end of source verification and still pointed to this revision.

## Scope and outcome

Reviewed the direct SQL queries, PowerShell serialization, source selection and fallback, server protection and caching, browser ingestion and task interpretation, personal tracking, filtering and rendering, installer/update integration, automated checks, and both development roadmaps. The new database transport fits the existing dependency-free deployment well. The main concerns are correctness of the work shown and what staff can infer from it.

The findings below distinguish reproduced defects from configuration questions and expansion recommendations. No application code was changed or pushed. This document is in a separate audit copy; the earlier checkout was preserved.

## Findings to address before expanding the queues

### 1. High: an empty SQL result bypasses the intended fallback

References:
- serve_dashboard.py:773–800, especially line 786
- report_scripts.py:454–474
- tests/test_active_workflow_database.py:87–99
- docs/reviews/CODE_REVIEW_2026-12-07.md, finding 2

The check `b"<Details" in data` matches `<Details_Collection>` as well as an actual `<Details>` row. The SQL serializer always writes the collection wrapper, even when the reader has zero rows.

Reproduced with the serializer's empty shape:

```xml
<Report xmlns="Permit_Active_Workflow" DashboardSource="database">
  <Tablix1><Details_Collection /></Tablix1>
</Report>
```

Calling `_from_source("auto", ..., need_rows=True)` returned those empty bytes and called the report fallback zero times. The browser recognizes this as a valid empty export. Consequently Building Code, Zoning and Sign can all display an empty list with a successful source badge.

The existing regression test uses `<Tablix1/>`, which omits the wrapper and misses the defect. The repository's existing review marks this fixed, but the fix is incomplete.

Recommendation: count actual namespace-aware Details elements, or return a trusted row count from serialization and validate it before accepting the response. Test the exact empty serializer shape. Preserve legitimate empty Historic queues and the explicit database-only setting's documented behavior.

### 2. High: an active Historic task can be hidden by another task's populated fields

References:
- src/js/55-historic.js:64–94
- report_scripts.py:189–226 and 271–279

Historic task presence is inferred from reviewer, status or comments. The active-task list is considered only if neither Historic task has populated fields.

Reproduced through the actual parse and merge pipeline with named SQL columns:

```xml
<Details RecordID="BLD-2026-0001"
         Tasks="Landmark Review, Permit Issuance"
         HistoricStatus="Approved"
         HistoricReviewer="Example Reviewer" />
```

Result: `has_land=false`, `has_hld=true`; the visible task list contains only Local Historic Review. The active Landmark task with blank fields disappears. This affects queue membership, status priority, details and workload counts.

This is an older display heuristic that conflicts with the richer population returned by the new SQL query. The query can return an active blank review alongside an approved companion review.

Recommendation: return explicit presence, active and completion fields for each Historic task and use them to build tasks. Show a real active blank task as not started. Keep completed companion tasks as context without allowing historical state to impersonate current work. Preserve positional SSRS compatibility in its own adapter.

Regression cases: blank Landmark plus populated Historic; the reverse; both blank and active; one inactive; approved awaiting issuance; reopened tasks.

### 3. Medium: action-by is still treated as current ownership outside Site Plan

References:
- report_scripts.py:148–152 and 193–195
- src/js/30-permit-model.js:192–205
- src/js/65-work-center.js:257–269
- src/js/66-work-tools.js:21–34

Building/Zoning use ACTION_BY columns; Historic constructs a name from GA_* action-by fields. These become task reviewer names and drive “Your next action” and staff workload filtering. They do not establish the current assignee.

A synthetic row with status “Assigned for Review” and action-by “Previous Actor” produces “Your next action: review Building Code Review” for Previous Actor. A reassigned task can therefore be attributed to its earlier actor. Site Plan already distinguishes AssignedTo from ActionBy correctly.

This is a confirmed attribution limitation, not proof that any particular live staff assignment is wrong.

Recommendation: expose stable assigned-user identifiers, assigned names/departments, assignment dates and action-by separately. Use current assignment for My work and open workload. Use action-by for completed-work history. When assignment is unavailable, say “Current assignment not reported” instead of inferring it.

### 4. Medium: “Current” and copy-age diagnostics overstate freshness

References:
- src/js/57-reports.js:123–127, 178–185 and 229–235
- report_scripts.py:521–523
- serve_dashboard.py:719–725
- docs/DIRECT_SQL_VIEWS_ROADMAP.md:54–65

The page's successful-load timestamp is the browser's current time. The badge then says “Current,” irrespective of the underlying source's snapshot age. A daily copy, an unclassified view and live data receive the same freshness classification.

Separately, db_copy_age_hours measures MAX(GPROCESS.REC_DATE), yet the successful diagnostic says the copy “was last updated” that many hours ago. The latest business-row timestamp does not establish the last successful copy time: a quiet period can make a healthy copy look old, and recent row activity cannot certify a complete successful copy.

Recommendation: distinguish fetched-at, source-as-of and source classification (live, daily copy, unknown). Obtain a DBA-provided successful-load watermark where possible. If unavailable, report the measurement as “latest recorded workflow activity” and keep copy freshness unknown. Do not promise “yesterday's data” without a verified watermark.

Readiness alerts should include the age/source of their evidence and invite verification in Accela when needed.

### 5. Medium: “auto” has different meanings between sections

References:
- serve_dashboard.py:759–770 versus 773–807
- serve_dashboard.py:191–193
- launch_app.py:653–665

Building and Historic auto mode tries SQL first and falls back to SSRS. Site Plan auto mode tries SSRS first and uses SQL only for an unpublished-report error. Site Plan is also absent from the per-computer SOURCE_SETTINGS table.

This is deliberate older behavior, but it is an operational inconsistency after the migration. Publishing a working Site Plan report changes its source automatically. An SSRS processing error or timeout can block Site Plan without trying an otherwise healthy database query.

Recommendation: choose and document one policy per source in the proposed registry. If database-first is the intended direction, migrate Site Plan explicitly and provide the same supported configuration/rollback mechanism. Keep its approved 30-day test window.

### 6. Low: migration documentation still contains obsolete instructions

References:
- docs/ROADMAP.md:73–100
- docs/ARCHITECTURE.md, runtime/server description
- AGENTS.md, project overview
- docs/reviews/CODE_REVIEW_2026-12-07.md, finding 2

The older roadmap still requires SSRS publication for new views, describes named Historic columns as a future dashboard change, and calls the positional export the largest remaining stability risk. The new SQL Historic path already emits named columns; positional risk applies to the SSRS fallback.

The architecture overview describes fewer paths and an SSRS-only flow. The empty-result review also claims a fix that the reproduction above disproves.

Update these together with the source-policy changes. When widening Site Plan is eventually approved, update both the shipped SQL predicate and the visible WINDOW_NOTE; changing only the published report does not change the SQL path.

## Security and live-environment questions

The reviewed code keeps fixed queries, integrated Windows authentication, loopback binding and Host checks. It does not accept arbitrary SQL from the browser or read query text from a shared file. Runtime dependencies remain standard-library/browser-native. The Historic batch creates only its temporary table rather than changing business data.

One new configuration gap deserves explicit attention: serve_dashboard.py:507–510 does not request SQL transport encryption. System.Data.SqlClient does not enable it by default through this connection string. The SQL Server may enforce encryption; that cannot be established from the repository. Ask the DBA to verify the session's encrypt_option and the certificate/hostname configuration. Prefer Encrypt=True with certificate validation after compatibility is confirmed; do not solve a certificate problem by disabling verification.

Confirm linked-server mappings enforce the intended staff access. Authenticating to SQLELAM as the user does not by itself prove which identity ERDBPROD uses. Favor DBA-owned, least-privilege dashboard views to centralize the approved business rules.

The Historic diagnostic probes GPROCESS, while the actual Historic query reads several additional tables. Passing the probe is useful connectivity evidence, but it does not prove permission to execute the complete query. The second-account acceptance check must load every real dashboard source.

Server-side validation of required XML fields before accepting an auto result would also close the already documented gap where browser-rejected SQL output does not trigger fallback. Keep it a small schema contract rather than duplicating all browser business logic.

## Recommended development order

### Phase A: stabilize current data and staff interpretation

1. Fix findings 1 and 2 with exact-shape regressions.
2. Separate current assignment from action-by, starting with the daily work queues.
3. Add fetched-at/source-as-of/unknown freshness and correct the diagnostic wording.
4. Settle Site Plan's source policy and make recovery help source-aware.
5. Complete the migration's outstanding real-machine acceptance: multiple staff identities, several working days, busy-time performance and linked-server agreement. Compare record/task keys and statuses, not counts alone. Keep an explicit report rollback.

This should precede a larger all-staff expansion.

### Phase B: create the minimum reusable database-view contract

The proposed DATABASE_VIEWS registry is a useful next step. Include endpoint, query, parser/schema version, record/task grain, stable task keys, timeout and total fallback budget, cache policy, source/fallback policy, freshness metadata and load policy.

Retain the existing three endpoint URLs for compatibility. Keep SQL fixed and release-controlled. Add one database-only view through the registry to demonstrate the pattern before generalizing further.

Every new task should distinguish:
- record and task identity, including repeated workflow instances;
- assigned person/department from last actor;
- explicit active and complete flags from status text;
- assignment, status and intake dates;
- source, fetched-at and source-as-of.

Site Plan currently deduplicates by parent/task label and uses positional local IDs. Before reusing this for other departments, verify the meaning of the existing TID4/TID5 query fields and use a stable workflow-instance key. Repeated task names or cycles must not be collapsed accidentally.

### Phase C: build the most useful operational queues

Recommended order:

1. Issuance review: show “At Permit Issuance” separately from “Ready to issue.” Active issuance alone does not prove every prerequisite is clear. Show required reviews, incomplete/unknown evidence, balance, holds, current owner and source time. Aggregate fees/payments before joining so task rows and balances do not multiply.
2. Trade reviews: one view with Plumbing/Electrical/HVAC filters and the same assignment/status behavior.
3. Agency reviews: Fire/Engineering/Traffic/Utilities, grouped by actual assigned department and task. Reuse the existing team and daily-work surfaces rather than adding a second work-management system.

For each, require active and explicitly unfinished tasks for open workload, and keep completed context clearly separate. Unknown evidence must remain unknown. Do not introduce new formal Site Plan deadlines without agreement.

### Phase D: add history with agreed definitions

The roadmap's history direction is sound, but define “first decision” as an actual decision status, not the first workflow event after intake. Count real resubmission cycles rather than every repeated Additional Info Required row. Handle reopened reviews, duplicate history, applicant waiting periods and staff reassignment.

Return small aggregates or date boundaries; load them when Metrics opens. Use action-by for completed decisions, with the scope explained. Compare ten varied records including reopenings and applicant waits before publishing metrics.

Inspections and enforcement should remain later phases with the intended staff involved. Enforcement requires authorization in the database/query access path and minimum necessary fields; a separate UI section alone does not enforce access.

## Performance and viewing experience

Current improvements already cover full-HD office layouts, comfortable/compact density, keyboard interaction, wider details, task disclosure and preservation of refresh state. Avoid a wholesale redesign while changing data semantics.

The next useful improvements are:
- A consistent source line per view: “Updated 9:58 · source as of 9:52 · live,” or “Daily copy · as-of unknown.”
- A short reason and next owner for actionable readiness: “All 6 reported agency reviews complete · assigned to …”.
- The same filters and status language across new departments, with task/record counts explicitly distinguished.
- Load only the sources needed for the active view, daily-work scope or an opened Metrics panel as the source count grows. Today loadReports fetches all providers; multiplying views should not multiply every startup query.
- Preserve separate source error boundaries and last-good snapshots.
- Measure SQL duration, serialization time, row count, payload bytes, browser parsing and rendering separately. Collect aggregate timings without report content or staff identifiers.
- Benchmark 1,000/5,000/10,000-record fixtures before choosing pagination or incremental rendering. Preserve search across the full data set, complete counts, keyboard focus and printing. Avoid rendering all hidden detail bodies just to support more views.
- Retain single-flight caching; the existing 20-second cache is per computer, not shared across staff. Check total query load during a multi-user pilot before shortening refresh intervals.

## Verification

The audit copy was verified against all 120 remote blob hashes for the reviewed commit, normalizing Windows script line endings for Git comparison. The generated HTML matches src/.

Local checks:
- Python unittest: 242 tests discovered, 13 Windows-only skips, all executed tests passed.
- Node tests: 181 passed.
- Synthetic Chromium browser suite: 70 PASS scenarios, process exited successfully.
- Built HTML consistency, inline JavaScript parsing and Pyflakes: passed.

Additional isolated reproductions confirmed the empty-result fallback failure, hidden active Landmark task and action-by ownership behavior. They used synthetic XML and mocked upstreams.

GitHub CI for the reviewed SHA was also green. Inspected run 47937394082: Python 3.14 on Windows and Ubuntu plus browser regressions passed. Its staff-ZIP job was skipped; this review does not represent that job as a successful release build.

No live city SQL, SSRS, Accela, Windows desktop/Outlook integration or production performance was tested. Those remain real-machine acceptance items. Green CI establishes regression coverage, not live data parity or absence of the defects reproduced here.

