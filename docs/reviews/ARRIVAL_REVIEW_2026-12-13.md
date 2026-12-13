# Dashboard developments and PR #217 — December 13, 2026

## Scope and conclusion

Reviewed GitHub main `865fdff284c6b5c8037b30ee2018fd1c8e8c2802` (v6.74),
merged PRs #210–#216 and open [PR #217](https://github.com/kpbunnow/permit-review-dashboard/pull/217)
at `f22c783e1b567cbf41aeb7ab9bf2d761a34ace63` before applying corrections to
that PR. The new work adds worker counters, live routes, coordinate distances,
completed actuals, approval tooling, street routing and offline training.

The structure reuses fixed read-only data sources and keeps the staff runtime
standard-library only. The street trainer remains separate from the compatible
reference pack serving staff. The maintainer's default-on settings and newer
source evidence supersede the earlier synthetic-only/route-only plan; they are
preserved. No live city SQL, SSRS, Accela or real map/data was contacted or copied
by this review. Existing and concurrent work is preserved.

## Verified fixes

| Finding | Correction | Synthetic regression |
|---|---|---|
| Approval digest covered only inspection ID, recorded clock/date and inspector. A changed type, cancellation, scheduled date, parent or coordinates could change training while the day stayed usable. | Versioned structured input digest covers full identity, eligibility and model inputs; ResultType stays excluded as agreed. Legacy entries stay readable but require explicit reapproval. | Changed-field cases and legacy reapproval in `test_arrival_review_regressions.py` |
| Continuity validation reused the 400-day per-command limiter on the entire history. It blocked adding the 401st day. Concurrent commands could also overwrite one another's read/modify/write state or share a partial `.new`. | Validate adjacent history dates independently of the command limit. OS-backed single-writer CLI guard, unique flushed temporary files, atomic replace and cleanup. Bound/strict approval JSON without boolean schema aliases or duplicate keys. | 401-day history, nested writer refusal and interrupted-save recovery |
| Same-minute/site deduplication selected the first SQL row, so a reversed but identically approved answer could learn a different type. Missing inspectors could be combined into a fake diagnostic route. | One deterministic composite-identity/numeric-inspection visit selector shared by training and drive review; unknown owners form no route. | Reversed rows and unassigned results |
| Snapping a stop exactly to a junction on a one-way edge forced that entire edge before another legal exit, or forced a detour to enter the destination. Boolean map schema also passed as version 1. | Permit zero-distance junction access without permitting backward travel along a one-way street; require integer schema. | Two 1,000-foot junction paths, one-way tests and boolean schema refusal |
| Training priced drive slowdown at the previous site's arrival, before the learned visit time. A noon-boundary drive could be learned partly as site time. | Infer departure from the next recorded arrival using the fixed written factors. Refuse zero/multiple-solution boundary gaps and count them. Rejected gaps also stay out of the fallback-drive median. Speeds/factors remain untrained and unchanged. | Known departure/arrival example and ambiguous boundary case |
| Empty approved days consumed holdout slots, sometimes leaving no actual test visits. Empty prediction input produced a fictitious first stop. Invalid holdout could trigger needless live reads. | Hold out days with usable BI visits, report empty days, return no predictions for no stops and reject invalid holdout before reading. | Empty-day holdout, empty prediction and reader-not-called cases |
| Unprojectable published-pack routes silently disappeared from both score columns. Added visits also counted against primary errors despite the documented maintainer rule. | Show all-visit candidate error and missing paired coverage; primary paired routed metrics exclude added visits while full route calculation retains them. No eligible first-stop evidence is “not scored”; no common routed score is a non-success result. Label actual-order replay explicitly. | Unsupported pack, routed-only error and absent first-stop evidence |
| A problem report from Inspections named the prior hidden review view. Manual and planning registers still claimed routes were unavailable or all source facts accepted. | Use the active layout section for report context; explain the live board in staff instructions. Reconcile intake evidence and roadmap; rewrite the plan as remaining work with current maintainer decisions. | Browser scenario “Inspections: problem reports name the visible section rather than its hidden permit view”; document links/manual checks |

The original vector cases and expected model-lab numbers were not edited.
The reference staff prediction engine is unchanged by these corrections.
Existing console-wording expectations were updated to reflect explicit
usable-drive and reapproval messages rather than inaccurate success labels.

## Operational effect

- Existing `approved_days.json` files are not rewritten automatically. Older
  five-field entries cannot establish that the newly checked inputs were
  reviewed. Back up, review and explicitly reapprove those days once under
  v6.75. The file format, exclusions and historical entries remain readable.
- Shared-folder approval locking uses Windows byte-range or POSIX file locks.
  Crash/close releases the OS lock; no stale-lock deletion is needed. Windows
  and Ubuntu tests exercise local files. Actual city share/account behavior
  still needs the maintainer's check.
- `train` publishes nothing. It cannot make the new street-model object a
  compatible staff pack. New engine/map contracts and promotion/rollback are
  remaining work, with source/map/settings/approval provenance captured first.
- Held-out results replay recorded visit order. They do not establish what a
  morning forecast predicted from a different route sheet or prove real accuracy
  from synthetic cases. Street slowdowns/allowance remain starting values for
  their stated maintainer review.

## Validation evidence

Baseline: Python 3.14.10, 696 tests (18 platform skips), 477 JavaScript tests.
The new synthetic regression file reproduced failures before the fixes.
Final local checks: **712 Python tests** (18 platform skips), **477 JavaScript
tests**, and **147 full loopback browser scenarios** passed. Pyflakes, built
HTML, source manifest, release/manual builds, all 67 affected local links/anchors
and ZIP byte verification passed. PR #217 links the required exact-head
Windows/Ubuntu/Edge/Chromium CI results.
No staff installation, live source check, model publication or SA18 acceptance
is performed by this automated review.

## Next best development point

1. Close Q-7 and the intake's explicitly outstanding name/address/vocabulary/
   workload/snapshot checks; preserve the dated query/count evidence already
   supplied by the maintainer.
2. Reapprove the older input digests, run the corrected trainer on the city
   workstation and record eligible-day and paired/routed coverage with errors.
   Rehearse shared-folder writer exclusion and failed-save recovery there.
3. Define strict street-model/map identity, reproducible manifests and approved
   promotion thresholds before building publishing. Keep compatible last-good
   fallback and mixed-version rollback as release gates.
4. Finish composite-parent cross-view lookup/badges/details and lifecycle tests;
   then pilot, snapshot-bound SA18 trial and controlled weekly handover.

The [remaining plan](../PLAN_INSPECTION_ARRIVALS.md) supplies objectives and exit
criteria; [ROADMAP IA](../ROADMAP.md#authoritative-status-register) remains the
single current status register.
