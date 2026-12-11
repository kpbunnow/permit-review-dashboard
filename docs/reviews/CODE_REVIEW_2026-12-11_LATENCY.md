# Issuance and issued-view latency review — 2026-12-11

## Reviewed revision and scope

Reviewed current main **bb1b2bb28d010ff6bf8bbfb95d0bbbe12962cb67 (6.46)**,
PRs #171–#174, against the previous reviewed 6.42 revision
79db028e13b8afdac4e2ea1f79cef33d8af28d0e. Used an isolated clean clone;
existing workspaces remain intact. The latest three-year population, six
queues, labels, Ready To Issue exclusion, source budgets/timeouts and
maintainer-approved ownership/display decisions are preserved.

The compiled/fallback XML writer uses the same output/budget rules and has
Windows parity tests. The 6.43 recorded city run (36,821 issued/summary rows,
70,137 contacts; 82.078/27.350/80.185 seconds) predates the compiled writer.
It does not establish current writer timing or prove the root cause of the
reported city dropped connections. The new retry, request logging and
in-flight heartbeat code remains; no city service was contacted in this review.

## Verified corrections in 6.47

1. **Saved staff filters widened on a family switch.** Reviewer pills were
   tagged only from the currently constructed row family. On return to Issued,
   `readFilters` could reject its saved staff selection before the other family
   was built. Tags now use the complete loaded model and shared membership
   rules. Each view still offers only staff with applicable work there.
2. **Print truncated matches at the screen cap.** The unqualified
   `rec-capped { display:none }` also applied on paper. Print now builds all
   matching bodies, excludes filtered records, hides pagination controls and
   restores the screen limit. Bodies constructed only for paper are released;
   previously opened controls remain. Native print and print-media events
   are idempotent.
3. **Navigation could target a capped, invisible record.** Metrics jumps and
   focus restoration draw through the target batch before focusing it.
4. **Inspection-dependent counts could retain a cached value after failure.**
   Queue-count invalidation now includes the source success state, so unchanged
   row/load timestamps cannot conceal a failed summary refresh.

5. **Age sorting retained the previous drawn batch.** The order changed but
   the old first 1,000 stayed uncapped. Sorting now recalculates the drawn
   batch and builds its rows. Saved search highlighting runs after new bodies
   have been materialized.

6. **Issued age tooltips used business-day wording for calendar-day counts.**
   Wording now follows the track's calendar policy. Recent issued records also
   inherited review warning limits despite their declared unlimited age policy;
   an explicit empty issued threshold list honors that existing no-deadline
   policy. Review and Site Plan warning policies are retained.

## Latency improvements

- Issued views retain lightweight filter/search/sort attributes for every
  record, but build detailed task/contact/detail controls only for drawn rows.
  Search and Show more materialize later batches; counts, Metrics and selector
  totals continue to cover the full population. Review rows use the existing
  full renderer, and issued bodies use that same renderer when needed.
- Queue filtering avoids regrouping records outside its membership. It avoids
  redundant visibility writes, reuses selector totals and caches header counts
  for the immutable snapshot/day. Reviewer availability is computed from model
  candidates rather than rescanning every constructed body at each family switch.
- While a record view is open, source finishes within a 40 ms batch share a paint. A slow companion does not
  hold up the parent list. Load promises await the paint; stale sequences are
  skipped and render failures propagate to the existing recovery path.

### Synthetic measurements

The same `tools/scale_audit.cjs` workload used 1,000 fake review permits,
37,000 fake issued permits and three fake contacts each on this cloud Linux
runner. These are representative wall-clock browser operations, not SQL times,
city timings, peak memory measurements or a staff SLA. Scheduling/GC varies.

| Operation | 6.46 baseline | 6.47 run |
|---|---:|---:|
| Open issued list and companions | 12.317 s | 7.435 s |
| Needs Inspection | 1.417 s | 0.997 s |
| Needs Next Inspection | 1.433 s | 1.060 s |
| Failed follow-up | 1.185 s | 0.732 s |
| About To Expire | 0.915 s | 0.681 s |
| Renewal/final inspection | 0.916 s | 0.748 s |
| Expired/close-out | 0.984 s | 0.766 s |
| Return to all issued | 1.383 s | 0.899 s |

Both runs completed without page errors. Phase profiling separately reduced
returning to an already loaded issued family from about 5.7 to 2.7 seconds.
The browser still holds the full records and lightweight filter metadata.
Further model/parse work should follow city measurements; do not truncate
counts/search coverage or add SQL indexes based on synthetic browser numbers.

## Verification and handoff

Meaningful regressions cover saved staff selection across families, full and
filtered printing over 1,000 rows, print-memory restoration, search in an
unopened batch, Show more, age sorting, saved search highlights, capped
Metrics navigation, failed-source counters,
source-paint coalescing, stale batches and render-error propagation. Existing
source races, GUI widths, fallback, readiness and foundation checks must pass.

Baseline: 456 Python tests (16 local platform skips), 407 JavaScript tests.
Final local coverage: 456 Python tests (16 local platform skips), 411
JavaScript tests and 125 synthetic browser scenarios. Required build freshness, inline
syntax, pyflakes, manifest, Python and full browser checks run on the changes;
exact-head Windows/Ubuntu/browser CI must clear before merge. Local Python
is 3.12; supported 3.14 and native PowerShell writer paths are verified by CI.
The pull request records final check evidence. SQL and payload contracts are
unchanged; no live city SQL, SSRS or Accela calls, credentials or real data
were used or committed.

Use the [latency checklist](../NEXT_SESSION.md#latency-correction-spot-checks-647)
through the accepted no-Git preview loop. Prioritize city compiled-writer and
browser timing, then six queue boundaries, exact source mappings, printing,
filters and connection recovery. [ROADMAP](../ROADMAP.md) alone owns current
status. DEV1/S2 remain accepted; S1, I1, N1, Historic and Windows/Edge retain
separate external acceptance limits. My work/team staff acceptance remains
deferred, personal tracking stays local, and Site Plan keeps its approved
30-day window with no new formal deadlines.
