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
