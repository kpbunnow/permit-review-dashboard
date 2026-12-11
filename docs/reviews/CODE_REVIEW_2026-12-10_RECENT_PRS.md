# Recent PR review — December 10, 2026

Reviewed current main **f1f46adab0fa87339e0186febf50e605e20554af**, runtime
6.26, against the last reviewed main **60aebf849016ad62b85e63a777ba20c9764da109**.
All 195 tracked files matched the pinned remote tree before edits. Existing
workspaces were preserved; this review uses a separate copy. PRs
[#142](https://github.com/kpbunnow/permit-review-dashboard/pull/142) through
[#152](https://github.com/kpbunnow/permit-review-dashboard/pull/152) all had
successful head CI runs. Passing CI did not cover the transitions below.

## Verified defects corrected in 6.27

1. **Hidden My work queue after returning to No review needed (medium).**
   Open No review needed, select My work, choose a person, then reopen No
   review needed. With two synthetic eligible permits assigned to different
   people, only one appeared although the dropdown displayed No review needed.
   `onQueueChange` changed the control before `switchReviewType` captured the
   old view, saving the destination queue into the outgoing view. Remember the
   last applied queue; normalize older child-view snapshots to All while
   retaining staff/status filters. Browser regression verifies both directions,
   counts, parent queue memory, refresh and saved reload. The before-fix
   assertion failed **1 !== 2**; the corrected scenario passes.
2. **Display settings Escape fails from its opening button (low).** Keyboard
   Enter opens the menu but leaves focus on its button; the key listener was
   attached only inside the menu. Handle Escape on their common wrapper and
   return focus to the button. Before-fix browser assertion confirmed the
   menu remained visible. Full-suite verification also reproduced a theme-icon
   click closing the menu and losing focus: the theme handler replaces that
   SVG before the document outside-click handler checks containment. Use the
   stable event path to recognize its original ancestors. Trigger, replaced
   icon, control and genuine outside-click cases are covered.
3. **Scale benchmark can add a false five-second refresh delay (medium,
   development tooling).** A fast refresh may finish before the driver starts
   waiting for the disabled button, causing a five-second timeout that is
   caught and counted as program time. Require a newly committed Assignments
   answer and a completed refresh; assert exactly one new answer. At 1,000
   synthetic records on the same container, before/after measured 6,408/1,612
   ms. This fixes the measurement; it is not a claimed runtime speedup. Earlier
   published refresh figures are qualified in PERFORMANCE.
4. **Conflicting current planning instructions (documentation).** Roadmap and
   NEXT_SESSION still required all 244,135 active tasks after the explicit
   December 10 removal/narrowing decision, and DEV1's completion paragraph
   still described accepted GitHub/SQL checks as pending. Consolidate current
   instructions, preserve historical evidence and pending preview/S1 gates.

## Scope and assessment

- The narrowed query and count probe share the same four-task predicate;
  synthetic scope tests retain active tasks with unknown completion and
  exclude explicitly completed/inactive tasks. No date cutoff was added.
- Assignment enrichment no longer creates orphan permits; existing
  case-insensitive record membership/identity tests remain. Repeated active
  instances, approval provenance, fees/holds and strict LM readiness remain
  independent of the removed Other reviews view.
- Staff-approved 6.21–6.25 layouts and 6.26 removal are preserved. This review
  makes no further query/business-rule change and adds no production view.
- DEV1's offline/GitHub/live checks and S2 acceptance recorded December 9
  remain valid. S1 is still a trial pending its stated delta/second-account/
  date-authority gates. Narrowed Assignments timings, preview/Edge checks,
  N1 and unavailable ready/hold cases remain targeted acceptance work.
- X1 is written risk acceptance, not verified encryption. Accela navigation
  remains skipped/unresolved. All My work & team staff acceptance is deferred.

## Validation and limits

Local Python: 407 checks, 15 platform skips; JavaScript: 370 tests.
Build/manifest/syntax/pyflakes and 99 affected/incoming document links pass.
The expanded browser suite is run for the correction. Exact-head Windows/Ubuntu/browser
CI must pass before merge. Automation uses mocks/synthetic fixtures and local
loopback; no city SQL, SSRS or Accela services are contacted. Local Python is
3.12; CI's supported runtime is 3.14 on both platforms. City Windows/Edge and
business meanings cannot be established by these local tests.

Baseline synthetic 5,000-record/10,000-task run had no page errors, about
189,000 DOM nodes, 92 MB reported heap after load and 137 MB after later
operations; render about 1.9 seconds. It overlapped other tests, so its
9.6-second load is a stress observation, not a release-to-release comparison.
The old refresh figure is invalidated by finding 3. Use isolated repeated
measurements before selecting another performance intervention.

## Best use of additional development capacity

Follow [the compute work plan](../DEVELOPMENT_COMPUTE_PLAN.md). Prioritize
repeatable scale/recovery/maximum-history proof, DEV2's fixed-query wrapper
and projection validation, and GUI/state compatibility. Use the no-Git kit for
short manual city feedback; do not add deployment work to every query change.
Avoid rebuilding accepted foundations, restoring the removed full task list,
or starting deferred production views without source intake.
