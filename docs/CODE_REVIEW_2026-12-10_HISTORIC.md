# Recent developments and Historic review — 2026-12-10

## Scope and baseline

Reviewed current main **03f07f3fe781be375cda710fbd648515e699293f (6.39)** against the last documented 6.31 review: PRs #160–#167. The source snapshot was verified against all 208 tracked Git blobs. Existing work was preserved. New issued contacts, inspection details, inspection queues and the 730-day issued window are maintainer-authorized developments and remain in place.

## Historic finding and correction

Historic SQL deliberately includes approved Historic/Landmark reviews awaiting Permit Issuance. That older membership policy predates the separate Issuance queue, explaining the reported approved permits without a new Historic SQL regression.

Version **6.40** gives Historic an unfinished-work selector. All-done Historic records leave this view; a remaining unfinished Historic review keeps the permit. Blank active and unknown statuses remain visible. The selector is shared by list membership, counts, filters, saved views and Metrics. Completed facts remain in the model and Full details, and source SQL is unchanged. The approved status card still counts approved tasks on mixed-review records.

The synthetic Historic fixture now has seven visible records rather than eight: its approval-only record is excluded, and its mixed approved/resubmit record stays. Regression cases cover both semantic flags and legacy report layouts, stale active approval flags, unknown statuses and completed details retained in Issuance. Browser characterization was updated for the intended membership change.

## Validation and remaining acceptance

Automated validation uses only mocks, synthetic fixtures and loopback services. No city SQL, SSRS or Accela was contacted. CI on the exact PR head must pass on Windows, Ubuntu and Chromium before merge. See the PR for final check evidence.

The maintainer should check one real approval-only permit and one mixed Historic case using [Next session](NEXT_SESSION.md#historic-correction-spot-checks-640). This targeted rule change does not invalidate earlier accepted source checks or establish new city acceptance. DEV1 and S2 acceptance remain recorded; S1 second-account/date-authority, N1, Edge handoff and deferred personal/team checks retain their existing limits.
