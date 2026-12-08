# Performance measurements (roadmap D2)

What the dashboard spends its time on, how to measure it, and the first
recorded results. Durations, sizes and counts only: no report contents, record
numbers or staff names are recorded anywhere.

## Where the numbers come from

| Stage | Measured by | Where it shows |
|---|---|---|
| Source fetch on the server (query or report run, PowerShell, XML serialization) | `_SSRSCache` around each real fetch (5.74) | `X-Dashboard-Fetch-Ms` response header; the server log line "Fetched N bytes in M ms" |
| Waiting for the answer in the page (server time + transfer + queueing) | `loadReports` (`PERF.sources[id].waitMs`) | Support details, "Timing <report>" |
| Parse (XML to rows) | `loadReports` (`parseMs`), with payload KB and row count | Support details |
| Render (building every row) | `presentLoadedData` (`PERF.renderMs`) | Support details, "Timing page" |
| Filter pass (search, chips, filters) | `apply` (`PERF.filters`, last 50 passes, p95) | Support details, "Timing page" |

On a staff PC: open **Support details** (the header's help area) after a
load and a few searches, and copy the "Timing" lines. They are safe to share.

## Proposed budgets (to confirm in the pilot)

From the roadmap, for the agreed test machine: typical source SQL p95 at or
below 5 s; 1,000-record initial render at or below 2 s; 1,000-record filter
p95 at or below 200 ms. These are software budgets, not permit deadlines.

## Synthetic benchmark

```bash
NODE_PATH=tools/browser/node_modules node tools/performance_audit.cjs
```

`AUDIT_SIZES=1000,5000,10000` by default. Every request is answered with
synthetic data (two thirds Building Code permits, one third Site Plan records
with four tasks each), and the line for 1,000 records says "within" or "over"
for each budget. It never fails on a budget; the machine line comes first.

### Results, 2026-12-08 (5.74, development container)

Machine: 4-core Intel Xeon 2.1 GHz, 17 GB, Linux, headless Chromium,
viewport 1536 x 864. Not a city PC: treat it as a relative baseline.

| Records | Load to ready (ms) | Parse main / Site Plan (ms) | Payload main / Site Plan (KB) | Render (ms) | Filter p95 (ms) | Search (ms) | DOM nodes |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 598 | 15 / 13 | 145 / 203 | 215 | 123 | 216 | 43,155 |
| 5,000 | 884 | 63 / 59 | 728 / 1,020 | 1,032 | 377 | 472 | 213,809 |
| 10,000 | 1,852 | 112 / 117 | 1,457 / 2,042 | 2,857 | 94 | 849 | 427,155 |

1,000 records: render **within** (215 ms of 2,000), filter p95 **within**
(123 ms of 200).

### What it shows

- **Rendering is the bottleneck at scale**, not parsing: parse stays near
  1/25 of render time, and render grows with the number of rows (about
  43 DOM nodes per record). The 10,000-record case renders in 2.9 s.
- Filtering is well inside budget at 1,000. The 5,000 and 10,000 p95 values
  differ more than size explains (377 vs 94 ms): from 1,000 records the list
  switches to its large-report mode (`CONFIG.WORK.LARGE_REPORT`), and the
  sample of 20 passes is small. Re-measure on the test PC before acting.
- The source side is not measured here (no city database in development).
  Record `X-Dashboard-Fetch-Ms` for each source on a city PC at a busy time
  (A6); the 5 s budget applies to that number.

### Scoped limitation

Today's queues are around 1,000 records, inside every budget. Above about
5,000 records the first render exceeds 1 s and 10,000 exceeds the 2 s budget
that applies to 1,000. Incremental rendering or pagination is **not** added
until a real queue approaches that size, because both must keep full-dataset
search and counts, printing and keyboard focus (roadmap D2). Re-run the
benchmark when a view is added that could list far more records.

## v5.75 review correction: filter sampling

Reviewed 2026-12-07 America/Chicago (2026-12-08 UTC), commit `646dc90`.
[Review R9](CODE_REVIEW_V5_75.md#r9--benchmark-p95-sampling-is-not-synchronized-to-filtering)
found that the committed benchmark fills the search field 20 times without
waiting for the 120 ms debounce. A Chromium reproduction produced **one**
completed filter pass, so its last-20 array can include earlier startup/view
passes. The original table above is retained as historical output; its filter
p95 column does **not** validate the claimed 20-search workload. The rendering
measurements were not invalidated by this debounce finding.

An audit-only driver cleared the sample and waited for each pass to complete,
then asserted 20 completed samples. Application code and the committed
benchmark were unchanged. All requests were synthetic/intercepted, full
record/readiness coverage was checked, and there were no page errors.

Reference machine: 3 logical CPUs, AMD EPYC 9V74, 10 GB reported memory,
Linux, Node 24.22.1, installed headless Chromium, viewport 1536 x 864.
This differs from the first measurement machine; do not infer a version-to-
version speedup from these numbers.

| Records | Completed filter samples | Last full render (ms) | Synchronous filter p95 (ms) | Scripted search elapsed (ms) | DOM nodes |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 20 | 326 | 11 | 223 | 43,155 |
| 5,000 | 20 | 1,172 | 51 | 497 | 213,809 |
| 10,000 | 20 | 2,712 | 116 | 887 | 427,155 |

The 1,000-record synchronous render/filter values are within the proposed
2,000/200 ms budgets on this machine. Filter function time excludes debounce
and later browser painting; scripted search elapsed includes debounce,
automation and user-visible work. The existing 1,000-record budget is not a
5,000/10,000-record guarantee. Rendering still grows materially at scale.

**R9 closed** (driver corrected after 5.79; standard baseline below). These
D2/A6 gaps remain:
- server timing combines SQL/report work, process startup and serialization;
  it is not an isolated SQL execution measurement;
- busy-time source timings and acceptable performance on an agreed city PC
  remain unrecorded. These synthetic results establish no production timings.

## Standard baseline (R9 driver, after 5.79)

`tools/performance_audit.cjs` now clears the page's filter sample, waits for
each debounced pass to complete and paint, and fails unless exactly 20
intended passes completed (`filterSamples` and `filterPasses` both 20). It
reports separately: the first section's load to ready, the Site Plan section's
lazy load (`sitePlanLoadMs`), the last full render, the synchronous filter p95
(`PERF.filters`, filter function only) and the end-to-end search latency p95
(fill to the next painted frame: debounce + filter + paint + automation).
Payload sizes are UTF-8 bytes of the synthetic bodies.

Machine: 4 logical CPUs, Intel Xeon 2.3 GHz, 17 GB, Linux, Node 22.23.5,
headless Chromium 158.0.8127.88, viewport 1536 x 864. Synthetic data, no page
errors, full record and readiness coverage checked at every size. Not a city
PC: a relative baseline only.

| Records | Filter passes | Load to ready (ms) | Site Plan lazy load (ms) | Render (ms) | Sync filter p95 (ms) | Search latency p95 (ms) | Payload main / Site Plan (KB) | DOM nodes |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 20 | 631 | 506 | 204 | 16 | 199 | 145 / 203 | 42,992 |
| 5,000 | 20 | 780 | 1,364 | 912 | 50 | 300 | 728 / 1,020 | 213,145 |
| 10,000 | 20 | 1,892 | 3,539 | 2,336 | 100 | 561 | 1,457 / 2,042 | 425,492 |

1,000 records: render **within** (204 of 2,000 ms), sync filter p95
**within** (16 of 200 ms). Search latency includes the 120 ms debounce, so
about 80 ms of the 1,000-record figure is filtering and painting. Rendering
still grows with size; the scoped limitation above stands. City-PC source
timings remain A6.


## December 8 corrective-release verification (v5.83)

The committed R9 driver was rerun after the issuance, evidence-contract and
history fixes. See [the dated review](CODE_REVIEW_2026-12-08.md#validation-and-performance)
for results: 20 completed samples at each of 1k/5k/10k, correct record/readiness
coverage and no page errors. Machine: 3 logical CPUs, AMD EPYC 9V74, 10 GB,
Linux, Node 24.22.1, Chromium 156.0.8078.79, viewport 1536 × 864. At 1k,
last full render was 283 ms and synchronous filter p95 12 ms; at 10k, render
was 2,488 ms with 425,492 DOM nodes. Treat this as container evidence only;
city-PC timing and isolated SQL/process/serialization measurement remain open.

## Review-history bounds (v5.87, roadmap F7)

The history query (`report_scripts.HISTORY_SQL`) now returns at most 15,000
task instances and 100 statuses per instance. The synthetic stress fixture in
`tests/js/history.test.js` ("F7 stress") exercises the
instance cap (not the theoretical row/byte maximum): 15,000 instances, 6 statuses each, so 90,000 rows. Measured in
the development container (Node, `F7_REPORT=1 node --test tests/js/history.test.js`):

| Step | Result |
|---|---|
| XML size | 15.5 MB |
| `parseHistoryXml` | about 435 ms |
| `historyMetrics` for both tracks | about 1,770 ms (the panel measures one track at a time, so about half) |

This runs only when Metrics opens, never at start-up. The test budgets are
deliberately generous (20 s each) so a shared CI runner does not fail
spuriously; they catch an order-of-magnitude regression, not small drift.
Server fetch and transfer time at this size are not measured here (no
database); they belong to the city-PC timings (D2/A6).


## December 8 follow-up verification (v5.90)

[Follow-up review](CODE_REVIEW_2026-12-08_FOLLOWUP.md#performance-and-bounded-history-limits)
records the current 1k/5k/10k synthetic run: exactly 20 completed passes each,
correct coverage and no page errors. At 1k, last render was 327 ms and sync
filter p95 11 ms; at 10k, render 2,395 ms and filter p95 112 ms, with 425,492
DOM nodes. Per-view selector membership is cached once per full snapshot.

The history stress fixture reaches 15k task instances but exercises 90k rows
(six statuses each), not the 1.5m-row theoretical cap. Maximum total bytes,
process/browser memory and responsiveness still need F7 budget/proof. Existing
container results cannot certify those limits or city-PC/SQL performance.
