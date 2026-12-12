# Inspection-arrivals development review — December 12, 2026

## Scope and assessment

Reviewed current main `564078caddc9887eb6e37190d4e3e91156146162` (v6.67),
PRs [#198](https://github.com/kpbunnow/permit-review-dashboard/pull/198)–[#207](https://github.com/kpbunnow/permit-review-dashboard/pull/207),
and the arrival plan against actual code, synthetic fixtures and package lists.
This is a code/automated review, not city-source or staff acceptance.

The implementation is a useful foundation: the pure stdlib engine matches the
model lab's 24 reference-vector cases; the strict pack reader/distribution,
local derived endpoints, diagnostics and developer-only route board are built.
These runtime modules have shipped since 6.65. The board is gated to synthetic
routes because the actual route source is still `UnverifiedRouteSource`.

The previous plan incorrectly said nothing was implemented and the roadmap said
those modules did not ship. Repeating the entire engine/build specification as
a task list would direct effort away from the actual gaps. The active
[plan](../PLAN_INSPECTION_ARRIVALS.md) now contains remaining work only; the
[archived design](../archive/INSPECTION_ARRIVALS_DESIGN_2026-12-12.md) retains all
requirement IDs and algorithm/reference detail. Only ROADMAP item IA owns
current implementation status.

## Verified corrections (6.68)

Fix and planning PR: [#208](https://github.com/kpbunnow/permit-review-dashboard/pull/208).

| Finding | Consequence and correction | Regression evidence |
|---|---|---|
| Encoded-response cache omitted read freshness and model origin/failure category | Unchanged rows/model could retain an old read timestamp or hide a share outage/recovery. Include response-affecting provenance in cache identity. | `RuntimeTests.test_unchanged_routes_refresh_provenance_and_model_fallback` |
| Snapshot hash ignored row order while tied route orders used it | Reordered identical rows could calculate differently behind the same route hash. Canonicalize input by full composite inspection identity before both board and engine; flag ties as before. Reject key-separator ambiguity. | `RouteBoardTests.test_tied_route_predictions_are_independent_of_source_row_order`; all 24 reference cases unchanged |
| Status assumed a non-null calibration date; regex dates allowed impossible values | An allowed null date raised TypeError/HTTP 500; invalid days/times could pass pack validation. Report unknown age safely and validate actual calendar values, including validation-summary dates. | `StatusTests.test_unknown_calibration_date_is_reported_without_crashing`, `test_impossible_calendar_values_are_not_accepted`; `PackReaderTests` summary checks |
| Two separately atomic cache files could lose the previous last-good model | A failure between pack and metadata replacement invalidated both the old and new saved pair. Commit exact bytes + integrity metadata in one bounded atomic bundle; read older paired caches and migrate after a good share read. | Interrupted replacement, corruption, legacy migration and share-fallback tests in `tests/test_arrival_model_source.py` |
| Page accepted unknown engine contracts and mismatched stop ownership | Plausible projections could be attached to the wrong parent, inspector or route position. Check engine/input contracts, full model hash identity, composite stop key, ownership/placement and bounded flags. Unknown Madison day cannot certify today; future read timestamps cannot certify freshness. Calibration age comes from the model that produced the times, avoiding a race with the separate status request. | `tests/js/arrivals.test.js` compatibility, ownership and trust regressions |
| Arrivals fetch had no deadline | One unanswered request kept the shared loader and Refresh stuck indefinitely. Bound headers/body to two minutes, abort when available, retain an earlier read with an explicit failure notice and allow retry/recovery. | Browser scenario “Inspections: an unanswered refresh times out, retains the prior read and can recover” |

The old interrupted-save test claimed the previous copy remained usable while
asserting that it was lost; it now verifies recovery of the actual old bytes.
The encoded-cache test now pins provenance to avoid a wall-clock second-boundary
flake. Model-lab-generated vectors and expected numeric outputs were not edited.

## Automated evidence

- Baseline: Python 3.14.10, 609 tests passed (18 platform skips); 473 JavaScript
  tests passed.
- Corrected tree: 614 Python tests passed (18 platform skips), 475 JavaScript
  tests passed; inline JavaScript parses and the built HTML is current.
- Full Chromium loopback suite: **142 scenarios passed**, including six
  inspection scenarios, cross-view behavior, workflow-link handoff, failure
  states and the new unanswered-refresh recovery scenario.
- Pyflakes, source manifest consistency, all 68 changed-document local
  links/anchors, packaging/import tests, release ZIP generation and whitespace
  checks passed locally.
- Windows/Ubuntu and browser CI must pass on the exact PR head before merge;
  the PR/check links are the authoritative CI evidence.

All automatic data was synthetic; no live city SQL, SSRS or Accela was contacted.
No staff installation or production task/model change was performed.

## Remaining gaps and recommended continuation

1. **IA0 is the first dependency.** The route-order/inspector/population mappings
   are not verified. Existing completed-inspection SQL is not a route source.
   Use the no-Git DEV1 worksheet to obtain Q-1–Q-7/Q-9 evidence, then implement
   the fixed complete route-day source/count probe and adapter.
2. **Add a real route-only release gate.** Currently a usable model automatically
   enables projections; a page section flag is not a projection release policy.
   The first live pilot must be able to show routes without times even when a
   model is configured.
3. **Finish composite-parent integration.** Cross-view lookup, actual badges,
   Full details, opt-out/on-demand states and route-only record discovery are
   not connected. The pure `arrivalBadge` helper still matches public record
   number; do not wire it to production without agency/CAP-tuple identity.
4. **Finish lifecycle and operational proof.** Contract consistency checks,
   overnight/visibility/model-change browser cases, recoverable model-share
   worker lifecycle, measured maximum route/pack load and two-account checks
   remain. One bounded daemon thread prevents unbounded share-read threads but
   cannot recover from a permanently hung read without server restart.
5. **Keep three proofs distinct.** Synthetic engine parity exists. Four-week
   same-input replay, live SQL/spreadsheet source parity and historical old-output
   parity need their own snapshot-bound evidence; a historical date alone does
   not reconstruct the original model/input state.
6. **Pilot and handover remain external.** SA18, the ten-business-day trial,
   weekly primary/backup calibration, promotion/retention policy, output recipient
   inventory and rollback rehearsal have not been accepted by these tests.

These are sequenced in the remaining-work plan rather than appended as another
status register. No new architectural rewrite or additional production view is
needed to make the next integration useful.
