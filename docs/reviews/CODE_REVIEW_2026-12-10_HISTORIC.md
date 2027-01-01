# Recent developments and Historic review — 2026-12-10

## Scope and baseline

Reviewed current main **03f07f3fe781be375cda710fbd648515e699293f (6.39)** against the last documented 6.31 review: PRs #160–#167. The source snapshot was verified against all 208 tracked Git blobs. Existing work was preserved. New issued contacts, inspection details, inspection queues and the 730-day issued window are maintainer-authorized developments and remain in place.

## Historic finding and correction

Historic SQL deliberately includes approved Historic/Landmark reviews awaiting Permit Issuance. That older membership policy predates the separate Issuance queue, explaining the reported approved permits without a new Historic SQL regression.

Version **6.40** gives Historic an unfinished-work selector. All-done Historic records leave this view; a remaining unfinished Historic review keeps the permit. Blank active and unknown statuses remain visible. The selector is shared by list membership, counts, filters, saved views and Metrics. Completed facts remain in the model and Full details, and source SQL is unchanged. The approved status card still counts approved tasks on mixed-review records.

The synthetic Historic fixture now has seven visible records rather than eight: its approval-only record is excluded, and its mixed approved/resubmit record stays. Regression cases cover both semantic flags and legacy report layouts, stale active approval flags, unknown statuses and completed details retained in Issuance. Browser characterization was updated for the intended membership change.

## Other reproduced regressions in recent PRs

- **Staff roles (6.34):** with two possible full names, an ambiguous assignee
  was resolved using the task's last actor as a hint, and vice versa. These
  roles can be different people. **6.41** resolves roles independently while
  retaining full/unique names and valid actor-to-actor source evidence.
  Regressions cover workflow, Site Plan and Issuance, both directions,
  untouched snapshots and the browser's Staff filters.
- **Inspection order (6.33):** Full details discarded time before sorting,
  so an older same-day result with a higher inspection ID could appear first,
  disagreeing with the SQL summary's newest result. **6.42** preserves full
  timestamps, honors explicit offsets, and uses IDs only for timestamp ties.
  US Central date regressions include DST repetition and invalid/missing dates;
  the browser fixture gives the newer same-day result a lower ID.
- **Inspection-summary provenance (6.39):** its parser discarded the root's
  database source marker, causing Support details to fall back to report-server
  attribution. **6.42** preserves it for populated and empty answers. Legacy
  unmarked answers remain unknown rather than being called database responses.

## Validation and remaining acceptance

All defects above were reproduced before correction. Automated validation uses
only mocks, synthetic fixtures and loopback services; no city SQL, SSRS or
Accela was contacted. Final local coverage: **451 Python tests (15 platform
skips), 405 JavaScript tests and 120 browser scenarios**. Build freshness,
inline syntax, pyflakes, generated source-manifest and affected Markdown
file/anchor checks pass. Python is 3.12 locally; required CI uses supported
3.14 on Windows and Ubuntu, plus Chromium and history stress checks.

- [Historic PR #168](https://github.com/kpbunnow/permit-review-dashboard/pull/168)
  passed all required exact-head checks in
  [CI run 48653627242](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48653627242)
  and merged as ac100ee92144c7da1c3a7402a0b3cd6b3bb3928f.
- [Staff-role PR #169](https://github.com/kpbunnow/permit-review-dashboard/pull/169)
  passed exact-head Windows, Ubuntu and browser checks in
  [CI run 48655059678](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48655059678)
  and merged as 7ab614a2119d3218dc6c9baafa3024caec22f3fc.
- The inspection correction PR carries its own required exact-head checks;
  no city acceptance is inferred from those tests.

The maintainer should check one real approval-only permit and one mixed
Historic case using [Next session](../NEXT_SESSION.md#historic-correction-spot-checks-640).
Approved tasks may still be present as context on a permit whose other Historic
review is unfinished. The [issued-data checks](../plans/ROADMAP_ITEMS.md#i1--issued-data-and-queue-validation)
validate the authorized newer inspection/contacts/queue scope without repeating
completed source intake. The 6.39 city SQL measurements (28,755 issued and summary
rows, 54,839 contacts; 62.2/20.8/58 seconds) prove that recorded run, not every
field or GUI rule. Page timing and source-map acceptance still need staff evidence.

DEV1 and S2 acceptance remain recorded. S1 second-account/date authority, N1,
Windows/Edge handoff and deferred personal/team checks retain their documented
limits. Follow-up staff identity work should use stable Accela staff IDs once
mapped and verified; ambiguous names remain conservative until then.

## Synthetic issued-list scale result

`SCALE_RECORDS=1000 SCALE_ISSUED=28755 node tools/scale_audit.cjs` completed
without page errors on the cloud Linux runner (three exposed CPUs, Chromium,
Node 24). The fixture supplied 28,755 issued permits and three fake contacts
each, not city data. Opening issued took 3.9 seconds; switching its queues
took 1.8–2.6 seconds. The broader run's Refresh took 10.9 seconds and its
end-of-run JS heap sample was 504 MB, not a measured peak or a leak diagnosis.
These are synthetic wall-clock operation timings, not SQL timings or a city
SLA. Confirm page timing on the city PC, then profile bounded row rendering
or pagination while preserving whole-population counts/search/print semantics.
This is a development priority, not an unverified claim of a production crash.
