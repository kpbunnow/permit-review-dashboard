# Recent PR review and no-review issuance scope — December 8, 2026

Reviewed main `fd3fb4823224af5a20e950b601690c72a48dd9fe` (v5.97), covering
[#107](https://github.com/kpbunnow/permit-review-dashboard/pull/107) through
[#111](https://github.com/kpbunnow/permit-review-dashboard/pull/111). The current
remote ref and all 153 source files were verified before editing; previous
checkouts and existing work were preserved. No city SQL, SSRS or Accela
service was contacted. All data in automated checks is synthetic.

## Acceptance and scope decisions

The maintainer's completed v5.93 user acceptance is recorded in
[RELEASE_ACCEPTANCE](../RELEASE_ACCEPTANCE.md#v593-staff-acceptance-a6-sa01sa16-accepted).
The accepted Issuance/Other reviews/history features stay accepted. The current
no-review population is a later change and retains its own SA17 check.

During this review the maintainer confirmed:

- Include both workflows with no Plan/Zoning Review tasks and those whose
  reported tasks are all Not Required.
- These permits use an active Permit Issuance task.

The new scope uses those explicit decisions. It does not infer no-review from
an absent row in the active-review report or define a new issuance signal.
Current workflow evidence also does not prove that no review ever occurred
historically; any lifetime-history requirement needs its own agreed definition.

## Reproduced findings and fixes

| Finding | Reproduction / impact | Correction and evidence |
|---|---|---|
| Inline details hid concurrent review owners (#111) | Two active Plan Review instances with different assignees: the new inline table showed only the latest one, while the full window retained both | [#112](https://github.com/kpbunnow/permit-review-dashboard/pull/112), v5.98: retain secondary current owners/dates with escaping. `card-line.test.js` and browser regression |
| No-review explanation falsely claimed live data (#109) | Load a downloaded issuance XML or retain it after a failed refresh; the extra Reviews section still said live Accela data | #112: explanation follows actual current/file/stale source metadata. Unit/browser live → failed → file cases |
| Performance audit no longer opened details (#111) | `AUDIT_SIZES=1000` timed out waiting for `.drawer-btn`, which no longer exists until inline Full details opens | #112: follow Full details → Open in window. 1k/5k/10k audit again completes exactly 20 passes per size |
| No-review population omitted absent-task workflows (#109) | Its EXISTS predicate required at least one Not Required review row, excluding the now-confirmed zero-task class | v5.99: fixed SQL separately reports `no_tasks` and `not_required`; unknown/blank/required or Approved review statuses do not qualify |
| Diagnostics and query populations diverged (#109) | The main query admitted new record types; live/fee probes still restricted Building/Zoning, and the no-review probe omitted the query's void exclusion | All three probes share `ISSUANCE_CANDIDATE_FROM_SQL` with the actual queue. Distinct-permit counts avoid duplicate issuance rows; fee items use EXISTS. Executed synthetic predicate/probe-parity tests |
| Duplicate row disagreement could manufacture no-review | Y/blank or contradictory reasons on the same record qualified through an OR regardless of conflict | Every source row must agree before the record qualifies; both input orders and duplicate-instance rows tested |
| Archived A1 roadmap link broke during consolidation (#107) | The earlier review still linked to the removed A1 heading | Restore its compatibility anchor at the closed-item reference section; validate incoming links as well as edited documents |

## Implementation assessment

PR #109 chose a useful extension point: one issuance source, one shared
readiness rule and a separate record selector/view. Keep that design. The
expanded information is retrieved directly through the existing fixed,
allowlisted `ISSUANCE_SQL` and `/db/issuance.xml`, using Windows integrated
authentication. A separate SSRS report, duplicate financial query or fabricated
Plan Review task is unnecessary.

v5.99 adds `NoReviewReason` (`no_tasks` / `not_required`) and issuance schema 2.
Older pages reject the new schema instead of calling absent tasks Not Required.
Current pages retain legacy copies with an explicit full-coverage notice for
the no-review view. Inline details reuse the same registered explanation as
the full window. New source contracts can declare their view's minimum report
schema through `reportSchema`; loaded reference rows remain available.

No-review membership and readiness stay separate. A permit can be in the
no-review view while still owing fees, carrying NEW/un-invoiced fees, a hold,
another open task, unknown evidence or stale source data. The Ready to issue
card isolates the fully cleared/current records. Issuing still happens in Accela.

## Validation

Baseline v5.97: 296 Python tests (14 local platform skips), 327 JavaScript tests,
build/syntax/Pyflakes checks passed. Green baseline tests did not cover the
three reproduced display/tool regressions.

v5.98: 296 Python tests, 329 JavaScript tests and 96 synthetic browser scenarios
pass. [CI](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48174144730)
passed on Windows, Ubuntu and Chromium before #112 merged. Syntax, lint,
single-file build consistency and maximum history/memory audits passed.

Repaired ordinary-list benchmark (Linux development container, Chromium
156.0.8078.79, AMD EPYC 9V74, 10 GB reported host memory, 1536 × 864 viewport):

| Records | Last render (ms) | Synchronous filter p95 (ms) | Search latency p95 (ms) | DOM nodes |
|---:|---:|---:|---:|---:|
| 1,000 | 351 | 15 | 196 | 39,026 |
| 5,000 | 1,318 | 49 | 300 | 193,182 |
| 10,000 | 2,814 | 85 | 467 | 385,526 |

Exactly 20 completed filter samples per size, expected record/readiness totals
and no page errors. This is a single container run, not city-PC SQL performance.

v5.99 local validation: 301 Python tests (14 platform skips), 332 JavaScript
tests and 97 browser scenarios pass, along with build/syntax/Pyflakes checks.
69 affected links/incoming anchors and six unique open roadmap IDs were checked.
Coverage includes:

- `test_issuance_population.py`: executes the production CASE/population and
  all three diagnostics on synthetic SQLite fixtures, substituting only the
  unsupported CROSS APPLY syntax. No tasks versus explicit exemptions, unknown/
  required/reviewed statuses, active-stage/module/void exclusions, agency/full
  keys, concurrent issuance rows and fee counts are covered. This verifies
  semantics/parity, not T-SQL execution or query plans.
- `issuance.test.js`: distinct reasons, unchanged fee/hold/prerequisite/current-
  evidence gates, contradictory rows, schema minima and older-page refusal.
- Browser: both classes, Ready/Balance/Needs verification separation, inline
  explanations, membership removal after refresh and legacy coverage notices.
- Required Python/JavaScript/build/syntax/Pyflakes checks and the existing
  history payload/fragmentation audits remain release gates.

## Remaining checks and recommendations

1. **Run targeted SA17/SA09 on the new population.** Confirm real record types,
   both inclusion reasons, intended account access, actual SQL execution and
   Accela counts/examples before promoting the view. Original SA01–SA16
   acceptance is preserved; synthetic checks do not certify new source scope.
2. **Complete X1 with DBA/IT.** Confirm trusted SQL transport encryption before
   changing the connection policy. This remains the known security follow-up.
3. **Keep source reasons visible.** A workflow with no review tasks and one
   explicitly marked Not Required are different evidence, even when both
   belong in the same daily work queue.
4. **Use real volumes to prioritize later performance work.** The new cards are
   compact, but 10k still creates roughly 386k DOM nodes and a multi-second
   render. Consider incremental rendering only when staff measurements justify
   it, preserving full-scope search/counts/print.

The roadmap tracks current open work; inspection/history/expiration views,
shared messaging, the 30-day Site Plan window and deadlines retain their
existing scope decisions.
