# Development review: December 8, 2026

Date: 2026-12-08, America/Chicago. Repository: kpbunnow/permit-review-dashboard.
Reviewed current main `f8241707b0ef7ea6456808cc0301a0b4c91a6ca0` (v5.80),
including #86–#90, against the v5.75 review, roadmap, foundation plan,
implementation guide and staff acceptance checklist. Changes in this review
produce corrective releases v5.81–5.83; the runtime PRs below carry exact heads,
checks and merge evidence. All three runtime PRs merged after Windows/Ubuntu
and browser CI passed on the expected heads. Existing work was preserved in separate
audit directories; main was fetched again before each merge.

## Assessment

The v5.76–5.80 work substantially addresses R1–R10 and adds useful foundation
contracts. Existing baseline tests passed, but new synthetic cases exposed
remaining issuance, history and evidence-contract defects. Those cases are
fixed in focused PRs below. No deferred lifecycle view or production query was
added. No live SQL, SSRS or Accela service was contacted.

The foundation is a useful starting point, not fully integrated lifecycle
infrastructure. The roadmap now assigns remaining F1/F3/F4/F5/F6/F7 development
explicitly, with F1–F8 still the highest long-term priority. Existing operational
trials stay trials. Staff/DBA acceptance remains pending as confirmed by the
maintainer; synthetic tests and Windows CI do not satisfy SA01–SA16.

## Verified defects and corrective evidence

| Finding | Reproduction on v5.80 | Correction and regression evidence |
|---|---|---|
| R1: issuance-only verdict disagreement | Parse a ready issuance row absent from the main workflow source: the trial row is ready, shared eligibility says not eligible, and Full details omits the verdict because `p.ready` is false | [#91, v5.81](https://github.com/kpbunnow/permit-review-dashboard/pull/91): reported issuance task supplies stage evidence; shared verdict is shown in details. `tests/js/issuance.test.js` and the issuance browser scenario cover ready and verification-only source-only records |
| R1/F4: supplied evaluation time ignored | Evaluate a fixed issuance snapshot at a supplied current and expired time; the result instead depends on the actual machine clock | #91 threads `now` through verdict/category/freshness; explicit as-of and expiry assertions |
| F4: missing lifecycle evidence becomes positive | Supply issued/closed with undefined, null, empty string, 0 or string `false`; all were treated as positive. Contradictory issued flags also selected issued | [#92, v5.82](https://github.com/kpbunnow/permit-review-dashboard/pull/92): require literal booleans, retain contradiction as conflict; `tests/js/foundation.test.js` |
| F2/F5: nested subject merge depends on row order | Two same-ID subjects differ only at `evidence.nested.result`; the shallow JSON replacer drops that difference, so first row wins | #92 uses recursive canonical signatures; reversed input and replay produce the same retained subject |
| F2/F5: retained evidence aliases source input | Attach a fact/subject, then mutate the source object's values, nested evidence and Date; the merged record changes too | #92 owns recursive copies; mutation tests preserve original evidence and timestamp |
| F2: key collisions and collection exceptions | `['a/b','c']` and `['a','b/c']` share an ID; a `constructor` kind resolves an inherited property; invalid Date throws during duplicate tie resolution | #92 escapes each key component, uses owned dictionary entries and treats invalid timestamps as undated; targeted regressions |
| R8: document identity can bypass namespace | Keep a matching report Name but change namespace, or keep namespace with a wrong Name; a correct root with Details in another namespace also passes server checks | #92 requires both fixed serializer identity fields and rejects foreign-namespace Details before caching. `tests/test_database_views.py` rejects all four malformed shapes and retains valid/empty/nullable/fallback tests. Existing serializer mocks now include the actual Name attribute |
| R6: resubmission after approval/withdrawal omitted | Approved → Revision Received → Approved yields no re-review interval; Assigned → Withdrawn → Revision Received remains ended with no open re-review | [#93, v5.83](https://github.com/kpbunnow/permit-review-dashboard/pull/93): every reported resubmission starts re-review and clears terminal state. Applicant wait/cycle still requires an info request. `tests/js/history.test.js` adds hand-counted transitions and corrects the existing reopened fixture expectation |

These failures were reproduced before each fix. The focused regressions add
nine JavaScript cases and one parameterized Python case; existing expectations
were updated only where the new behavior or accurate serializer shape requires it.

## R1–R10 reassessment

| Item | Evidence after review | Remaining scope |
|---|---|---|
| R1 | #89 plus #91; expiry/failure/file/source quality and source-only UI covered | Operational issuance policy is C1/SA09 |
| R2 | #88; task-only list and filters render independently in browser | Staff task coverage SA08 |
| R3 | #88; explicit unfinished/unknown/completed/inactive selectors agree | Staff flag/status semantics SA08 |
| R4 | #88; inactive companion stays context; original blank-active cases retained | Historic parity SA05 |
| R5 | #86; wrong XML, failed refresh, last-good notice and retry browser checks | Ordinary history access/recovery SA02/SA10 |
| R6 | #86 plus #93; transitions, as-of, deterministic ordering and qualifying task scope tested | Definitions/event keys/ten real comparisons; hard history payload bounds F7 |
| R7 | #87; one/two/one keys, reorder, replay and migration coverage | Real TID4/TID5 semantics SA07 |
| R8 | #87 plus #92; root/namespace/name, every key, empty/NULL, fallback and descriptor drift checks | Complete versioned contract declarations F3; actual permissions A6 |
| R9 | #90 corrected driver; repeated at all three standard sizes with exactly 20 passes | Busy-time city-PC and isolated server-stage timings D2/A6 |
| R10 | #87; full timestamps, true ties, missing dates and concurrent instances tested | Real staff/instance mapping SA04 |

This is dated assessment evidence. [ROADMAP](../ROADMAP.md#authoritative-status-register)
contains each item's authoritative current status.

## Foundation gaps and instructions

1. **F1/F5 production identity and authority:** `sameRecord`, `mergeRecordFacts`
   and `recordIndex` are helper contracts; existing adapters still join by
   public number. Integrate verified agency/internal keys, aliases and conflict
   handling through actual merge/lookup paths. Define field authority and
   provenance explicitly. Prove reordered/partial snapshots and note migration,
   keeping ambiguous aliases unassigned.
2. **F3/F4 explicit source contracts and context:** grain/scope metadata is
   present, but full schema versioning, nullable fields, dependency/limit
   declarations and source-as-of are not. Issuance accepts an evaluation time
   after #91 but still reads global report state. Pass source context explicitly
   and test unknown/stale/partial/current independently of the DOM.
3. **F6 full-path extensibility proof:** `renderAll` still hardcodes
   `selectRecords("review", STATE.records)`; filtering uses `inReviewType` and
   review-required DOM attributes. The foundation test calls a different
   selector/drawer directly. Add a test-only profile through ordinary loading,
   counts, filtering, rendering, focus and details; no product route, future
   query or disabled tab is needed for this foundation task.
4. **F7 bounded history and rendering:** history limits qualifying task instances
   by recent activity but returns their earlier statuses; that is not a hard
   row/byte bound. Define completeness and aggregate/detail boundaries with
   synthetic stress fixtures. Preserve full-scope search/counts and on-demand
   requests. Use measured large-list costs before choosing incremental rendering.
5. **F8 honest gates:** keep contract proof, discovered schema, verified access,
   accepted staff rules and enabled features separate. The updated
   [readiness record](../FOUNDATION_READINESS.md) and contributor recipe identify
   current integration limitations instead of claiming all F criteria complete.

## Validation and performance

All checks use mocks/synthetic fixtures. Baseline v5.80: 282 Python tests
(13 platform skips), 252 JavaScript tests and the full browser suite passed.
Final combined v5.83 code: **283 Python tests (13 Windows-only skips),
261 JavaScript tests and 81 Chromium scenarios passed**, plus generated HTML
consistency, inline syntax and Pyflakes. CI runs Python 3.14 on Windows and
Ubuntu, browser regressions and the locked browser dependency audit per PR.
Local Python was 3.12; Windows/3.14 CI is separate evidence on each PR head.

| PR | Verified head | Passing CI run |
|---|---|---|
| #91 | `a4280ae` | [48032802154](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48032802154) |
| #92 | `4e7de31` | [48033525942](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48033525942) |
| #93 | `6575840` | [48034159283](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48034159283) |

Each run passed Windows/Ubuntu tests, lint, build consistency, inline syntax,
JavaScript tests and browser/dependency-audit checks. The staff-ZIP job runs
on main pushes, not on pull requests.

Commands:

```bash
python tools/build_dashboard.py
python tools/build_dashboard.py --check
python -m unittest discover -s tests -v
node --test
node tools/check_inline_js.js
python -m pyflakes serve_dashboard.py report_scripts.py launch_app.py install_dashboard.py Permit_Dashboard.pyw tests tools
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
NODE_PATH=tools/browser/node_modules node tools/performance_audit.cjs
```

Browser requests were intercepted; local tests used loopback/mock servers.
No runtime dependencies or endpoint/security boundaries changed.
The benchmark also intercepted every request. Reference machine: 3 logical
CPUs, AMD EPYC 9V74, 10 GB reported RAM, Linux, Node 24.22.1, Chromium 156.0.8078.79,
1536 × 864 viewport. Chromium version is recorded in the performance note.

| Records | Completed filter passes | Last full render ms | Sync filter p95 ms | Search latency p95 ms | DOM nodes |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 20 | 283 | 12 | 183 | 42,992 |
| 5,000 | 20 | 1,415 | 48 | 281 | 213,145 |
| 10,000 | 20 | 2,488 | 98 | 516 | 425,492 |

All record/readiness counts matched; zero page errors. The 1k render/filter
values meet the proposed 2,000/200 ms budgets on this container. This is not a
city-PC or database benchmark, nor a 10k performance guarantee. The server
fetch header combines process/query/serialization rather than isolating SQL.

## Planning and acceptance changes

ROADMAP now has one status register, a consistent heading hierarchy and
objective/instruction/completion criteria, explicit dependencies, preserved
stable IDs and concise next actions. Superseded status paragraphs and duplicated
historical instructions were consolidated. FOUNDATION_PLAN, FOUNDATION_READINESS
and the implementation guide share that status authority. SA09 adds source-only
verdict comparison; SA10 adds approval/withdrawal resubmission cases. Links and
anchors are validated, including the historical A1 incoming anchor.

Staff/DBA acceptance is still pending, including two-account actual-query access,
Accela parity, fee/hold/prerequisite rules, history definitions, key semantics,
source freshness/watermarks, SQL encryption and multi-day/display/performance
checks. Record dated sanitized results using
[SA01–SA16](../STAFF_ACCEPTANCE_V5_75.md); do not commit real exports or identifiers.
Personal tracking, the approved 30-day Site Plan window and existing warning
thresholds remain. No new formal Site Plan deadlines, shared messaging,
no-plan-review issuance, inspection/history or expiration views were added.
