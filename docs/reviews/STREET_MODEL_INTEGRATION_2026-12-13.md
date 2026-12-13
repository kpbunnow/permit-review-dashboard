# Street travel in staff arrival predictions — December 13, 2026

## Authorized change

The maintainer requested street-network calculation as the primary travel
method in the arrival model and a **three-minute transition**. Version 6.76
implements this on top of v6.75 / merged PR #217 (`3fb6a6b58eed365f5272acdf0904614a9a5875a2`).
Existing and concurrent work, fixed read-only SQL, loopback boundaries,
personal tracking, Site Plan limits and explicit profile preferences are
preserved. This work uses only synthetic maps, rows and local endpoints.

## Implementation and compatibility

- A distinct `arrival-street-engine-v1` / `arrival-street-input-v1` contract
  keeps learned site time separate from calculated street travel. The
  reference engine's numeric vectors are unchanged. Legacy packs retain their
  original combined-transit calculation; they are not reinterpreted.
- The staff service chooses the engine from the checked pack. Street packs
  embed the complete map, its hash, written speed/transition settings, learned
  tables, exact training/holdout days, per-day input fingerprints, fixed-query,
  approval and code hashes and a directional replay summary.
- `train --export VERSION` writes immutable checksummed artifacts using the
  exact scored tables, under the single-writer guard. It leaves the active
  pointer untouched. Explicit `activate NAME` validates before atomic pointer
  replacement. It can also restore a compatible prior reference or street pack.
- The map/model/settings are one cache identity and one atomic last-good
  bundle. An unavailable path uses an identified typical calculated drive,
  including one transition. Maps and coordinates are not sent to the page.
- Consecutive inspections at one address remain separate rows but share one
  visit/arrival, avoiding duplicated site work and transitions. Known inspector
  home-category mappings are preserved from the compatible published model.
- Bounded per-map snap/path caches reuse free-flow routes while applying the
  departure slowdown afresh. Structural pack validation avoids rebuilding the
  full routing index; a usable model constructs it once per content identity.
- Single-file HTML, dependency-free runtime, developer-kit imports and full
  versioned release packaging include the new adapter. The board and support
  report distinguish road-network and estimated fallback legs.

## Validation

Local final verification: Python 3.14, **726 tests** (18 platform skips),
**478 JavaScript tests**, and **148 loopback Chromium scenarios** passed.
Pyflakes, inline syntax, built HTML/source manifest, staff/manual/developer-kit
builds, package-byte checks and affected local links/anchors were checked.

Synthetic regressions cover three-minute arithmetic without double counting,
real service dispatch, same-site visits, missing/off-map fallback, strict
map/settings/input identity, held-out table preservation, export without
activation, checksum/path refusal, interrupted pointer replacement, legacy
rollback, map/model last-good recovery, times off and cache slowdown isolation.
The staff board's new engine contract and fallback notices have JavaScript and
browser coverage. Required exact-head Windows/Ubuntu/Edge/Chromium evidence is
linked in the 6.76 pull request; city access is not inferred from CI.

## Remaining city work

Follow the [workstation runbook](../INSPECTION_STREET_MODEL.md): update the pilot
client, review/reapprove older input digests as needed, retrain with 6.76, inspect
coverage/errors and explicitly activate the export. No live pack was trained,
activated or deployed by this automated work.

Q-7, representative route/snapping/turn-access comparisons, map/build/route
cost on real hardware, slowdown validation, promotion thresholds, two-account
share recovery and SA18 remain pending. The first arrival is learned rather
than a calculated journey from an unknown depot. The established end-of-day
compression rule remains and can make overloaded late-day routes optimistic;
changing that rule requires a separate explicit behavior decision.

[ROADMAP IA](../ROADMAP.md#authoritative-status-register) owns current status;
the [remaining development plan](../PLAN_INSPECTION_ARRIVALS.md) retains the
cross-view, lifecycle, source and acceptance objectives.
