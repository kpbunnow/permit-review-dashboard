# Permanent swarm and staff workflow review for 7.64

Scope covers [7.60 through 7.63](https://github.com/kpbunnow/permit-review-dashboard/compare/c512addb62496a6655d4569f2465ecb6c03d9b4c...73ffbf29bba78a60f82371c878b2c6fc8653160b). The [changes for staff](../../CHANGELOG.md#764) are separate from the proposals below. The coordinator should obtain maintainer approval before changing the rules or merge tools.

## What the review found

- **Inspections.** A cancelled or rescheduled stop could show the time a result was entered as an actual arrival. Two synthetic cancellations on today's route reproduced it. Keep the source time for audit, suppress the visit time on the board, in earlier results and in copied lists. Compare saved status choices without case differences, restore the available spelling after Back, retain failed refresh warnings on copy and hide empty Unassigned headings. See [today](../../tests/js/arrivals.test.js), [earlier days](../../tests/js/arrival-days.test.js) and [browser cases](../../tools/smoke/inspections.cjs). No prediction parameters changed.
- **Site Plan.** An unavailable comparison could look like zero building approvals. A copied list could lose a stale warning. Distinguish unknown coverage, partial coverage and a verified zero. Retain per-record uncertainty and keep the LM workflow decision separate. See [Site Plan browser cases](../../tools/smoke/landuse.cjs). Retain the one-year window and existing matching rules.
- **Personal history.** A successful save for one report could clear a capacity warning for another. Keep each affected report visible until it fits again. See [history cases](../../tests/js/observe-work.test.js).

## Keep the swarm small

Use one author per independent change and one independent V on the final revision. Keep specialist lanes available on demand. The coordinator owns sequencing and evidence, GitHub runs the suites, and V spends reasoning on failure modes and cross-view behavior. Assign a temporary continuity check to V for display changes. A permanent additional reviewer would duplicate work without addressing the observed gaps.

| Merged PR | Changed files | Open to merge, minutes (rounded) | Edge job seconds |
|---|---:|---:|---:|
| [416](https://github.com/kpbunnow/permit-review-dashboard/pull/416) | 11 | 9 | 471 |
| [417](https://github.com/kpbunnow/permit-review-dashboard/pull/417) | 13 | 19 | 504 |
| [418](https://github.com/kpbunnow/permit-review-dashboard/pull/418) | 10 | 10 | 406 |
| [419](https://github.com/kpbunnow/permit-review-dashboard/pull/419) | 16 | 7 | 357 |
| [420](https://github.com/kpbunnow/permit-review-dashboard/pull/420) | 51 | 35 | 373 |

All eight required jobs passed on each final head. Edge was the longest job, median 6m 46s. These times include overlapping work and do not isolate reviewer delay. No token totals were available. Three holds on #417 caught problems including withdrawn or quoted approvals and missed review channels. #420 still missed differences between display, saved state and copied output. Keep independent review and improve what it checks.

## Proposed rules in priority order

1. **Coordinator and tooling owner, before the next automation change.** “Stop waiting when the PR closes or its head changes. Recheck the base, head, outstanding holds and evidence before merging. Verify GitHub reports a merge and confirm the merge commit is on main.” In [merge_ready.py](../../tools/merge_ready.py) check the live revision on each polling cycle, account for edits to older reviews or require a fresh top-level HOLD comment, and parse the merge response. Cover replaced heads, closure, edited holds, a false merged result and concurrent main advancement with mocks. No stale approval may merge a new head. Keep the strict PASS format and independent identity check by the coordinator.
2. **V, for each affected workflow.** “Trace one synthetic record through filter, details, Back, refresh and Copy list. Compare status, dates, completeness and counts. Include a missing or failed source.” Authors supply the smallest failing case and a regression. V checks the remaining risk on the exact head and records one short result. Reuse CI evidence for unchanged suites. A correct screen with a contradictory export fails.
3. **Coordinator, next ten merged PRs.** “Record changed paths, time waiting for CI, time waiting for V, repeated runs, actionable holds and escaped defects.” Use timestamps and short evidence links. Record actual usage only when available. Reassess staffing if independent review routinely queues after checks. Investigate Edge by scenario duration before changing concurrency. Keep every required gate.

## Next staff improvements

1. **L with P, After staff answers, TRIAL-125-L and TRIAL-126-L.** Build a mixed fixture using the [staff sheet](../SITE_PLAN_STAFF_REVIEW.md). Include missing keys, same parcel with different projects, a reopened review, completed children, a missing child and a failed refresh. Ask staff to try it before changing labels. Prototype a separate “Building plan not checked” filter with a unique record count and a reason in Full details. A location match remains advisory. The earlier sample found 14 same projects among 17 positive location matches in 32 judged pairs. Never use location to authorize advancement.
2. **I with a data reviewer.** Freeze a prediction snapshot before each visit. Compare predicted and actual arrivals on later, held-out days with verified visit times. Report sample size, missing times, median and 90th percentile absolute error, mean absolute error, window coverage and width by stop order and route group. Count cancellations and reschedules separately. Reject improvements that rely on later information or wider windows. Require city evidence and approval before tuning the live model.
3. **Staff acceptance.** In desktop Edge compare a cancellation and a completed visit today and on an earlier day. Check Back and paste into a spreadsheet. In Site Plan compare a checked match, a checked zero and an unavailable comparison. Verify stale and failed states survive copy. Record only counts and pass/fail. Synthetic tests cannot establish source completeness, travel accuracy or clipboard behavior under city policy.

## Copy-ready Claude assignment

> Coordinator, check for staff answers on the Site Plan sheet first. Hold TRIAL-125-L and TRIAL-126-L until answers arrive. Once available, record the All records decision and include the fixture with the rule changes. Give L the synthetic mixed Site Plan fixture and P the independent comparison of record counts, LM readiness and building approval coverage. Give I a separate offline, held-out arrival evaluation only if its files are independent. Preserve production rules and thresholds. V should trace one record through filter, details, Back, refresh and copy, including a failed source, on the final head. Reuse GitHub results. Reserve reasoning for decisions, defects and solving problems. Return the smallest failing cases, evidence links, staff questions and proposed changes. Obtain approval for rule, automation, model and visible changes. Do not deploy or access live services.
