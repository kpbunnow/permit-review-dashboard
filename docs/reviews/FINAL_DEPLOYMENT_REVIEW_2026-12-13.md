# Final deployment review — December 13, 2026

## Scope and assessment

Reviewed GitHub main `dc43666ba147b92e3b01236a65abdc848ce7e1f2` (6.80),
including PRs #219–#222 since the reviewed 6.76 street integration. No open PR
existed at review start. An isolated worktree preserved prior/concurrent work.

The new fitted/refit models, entered-result progress, personal forecast history
and earlier-day comparison reuse the existing fixed read-only sources. The
release/runtime boundaries remain sound. The verified issues below warranted
correction before staff rollout; no speculative rewrite or new view was added.

Version 6.81 is the technical correction release. Merge is gated on the exact
head's Windows, Ubuntu, Chromium and Edge checks. Real city acceptance and
forecast accuracy remain separate. Use the [deployment checklist](../DEPLOYMENT_CHECKS_2026-12-14.md)
before general staff use of the new inspection features.

## Verified findings and fixes

| Finding | Correction and evidence |
|---|---|
| Live progress added another site duration and transition for an unentered inspection at the anchor's same address. It also used inspection count rather than visit count for uncertainty. | Reuse the anchored visit, preserving separate inspection rows and the pending state. The synthetic 9:50 anchor no longer becomes a 10:13 second arrival at that site. Shared visit grouping sets the confidence band. |
| A first response for an already-resulted stop could become a forecast; same-minute responses counted as earlier. A later missing-result read erased the eligible latest revision, and minute ties chose an older revision. | Skip already-resulted entries, require strictly earlier observations, retain the first and sixteen bounded distinct revisions and choose the latest eligible observation. Midday model changes are marked as mixed rather than attributed to one pack. |
| Two calendar days froze Friday's score on Sunday, before Monday's delayed entries. Damaged nested history or invalid calendar filenames could break accuracy. | Finalize only after the minimum age and the following city working day. Recheck older score caches once under the corrected policy. Validate bounded records/updates/scores and ignore damaged days; retain compatible old first/last files. |
| A route read crossing midnight could save yesterday's response with the new day's minute zero, making a late response appear to precede all results. | Take one recording timestamp and require its Madison date to match the answer. Synthetic midnight-crossing coverage reproduces the previous failure. |
| Accuracy could read ten days while holding the same lock as today's board; historical comparison also blocked it. | Separate serialized accuracy/review channels with nonblocking busy responses and a short shared model-cache lock. Stop starting accuracy queries after its budget; individual SQL deadlines and worker limits remain unchanged. Blocked mock reads prove today's board can finish independently. Cached answers can retry failed local history persistence. |
| Same-address fallback could attribute another permit's result to a planned task, choose among ambiguous tasks/results by SQL order, or let an unusable result steal a candidate. | Exact inspection identity still wins. Conservative fallback requires the same inspector, full Accela parent and site, genuinely different types and a unique candidate on both sides. Other work stays unpaired. The maintainer explicitly confirmed the same-parent requirement on December 13. |
| Inspectors with projected stops but no entered results disappeared from summaries and filters. Rounded outside-window distances missed a 45.2-minute flag or displayed zero minutes outside. | Include owners from both sets. Use the actual threshold for flags and upward rounding for displayed outside distance. |
| The browser accepted another day's comparison, mismatched/duplicate identities, incompatible model metadata and inconsistent counts. It reused the route limit for the larger completed-result population. | Check requested/calendar dates, identity/model contracts, ownership and row-derived summaries. Keep 2,000 route and 3,000 completed-result limits independent. Prototype-safe grouping and browser refusal/recovery cases cover malformed answers. |
| Accuracy called any first load Morning; a passed stop could be advertised as a future arrival. Pending historical reads did not identify old values clearly. | First loaded / Latest before result wording; pending-result badges without a new arrival claim; clear refresh/busy notices and full-day summary/filter scope. |

Regression coverage is in `tests/test_final_deployment_review.py`, the arrival
JavaScript tests and `tools/smoke/inspections.cjs`. Server-generated synthetic
progress/comparison fixtures were regenerated; reference-engine vectors and
expected model-lab numeric results were not edited.

## Preserved behavior

- Model schemas 1/2, the activated pack and its fitted day rules, street speeds,
  three-minute transitions, fixed queries and source permissions are unchanged.
  Installing 6.81 does not retrain or activate a model.
- Standard-library Python/PowerShell runtime, single built HTML, loopback/Host
  checks, personal tracking, source/profile choices and versioned updates stay
  intact. Site Plan keeps its 30-day window and no new formal deadlines.
- No city SQL, SSRS or Accela was contacted. No real rows, maps, staff details,
  credentials or session data were committed. Staff/model deployment was not
  performed. My work & team staff acceptance remains deferred.

## Validation and deployment decision

Baseline: Python 3.14 — 767 tests with 18 platform skips; JavaScript — 485 tests.
Final local results: 792 Python tests passed (18 platform skips), 488 JavaScript tests passed, and all 152 Chromium browser scenarios passed. The new regressions reproduced failures before correction. Required
final checks and their exact-head CI links are recorded in the release PR:
full Python/JavaScript/browser suites, pyflakes, built HTML, source manifest,
manual/release/developer-kit packaging, local links and package-byte checks.

No unresolved verified code defect from this pass is knowingly left for staff.
This is not a claim that upstream data, account access or forecast performance
has been accepted. The existing city street-001 run (27 weekdays, 37.3 vs 46.0
minutes replay error, 17 minutes early bias) is retained as evidence for that
run, not a later refit or a live forecast guarantee.

On December 13 the maintainer confirmed that the new live-progress and earlier-day comparison views have not yet been tested on a city workstation. Before broader staff use, confirm the new delta on a city pilot: second-account
source access, Q-7 route parity, preserved past route orders, same-site live
progress, conservative matching, actual query load, current model/hash and
rollback. Missing suitable cases stay Blocked. Existing S1/I1/N1/OP1 acceptance
limits remain their own items in [ROADMAP](../ROADMAP.md#authoritative-status-register).
Keep the release/model pinned during this check; defer new features until the
pilot results are recorded.
