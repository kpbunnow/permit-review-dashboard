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
[Review R9](reviews/CODE_REVIEW_V5_75.md#r9--benchmark-p95-sampling-is-not-synchronized-to-filtering)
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
history fixes. See [the dated review](reviews/CODE_REVIEW_2026-12-08.md#validation-and-performance)
for results: 20 completed samples at each of 1k/5k/10k, correct record/readiness
coverage and no page errors. Machine: 3 logical CPUs, AMD EPYC 9V74, 10 GB,
Linux, Node 24.22.1, Chromium 156.0.8078.79, viewport 1536 × 864. At 1k,
last full render was 283 ms and synchronous filter p95 12 ms; at 10k, render
was 2,488 ms with 425,492 DOM nodes. Treat this as container evidence only;
city-PC timing and isolated SQL/process/serialization measurement remain open.

## Review-history bounds (v5.87, roadmap F7)

Historical v5.87 baseline (superseded by the v5.93 total budget below):
the history query (`report_scripts.HISTORY_SQL`) returned at most 15,000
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

[Follow-up review](reviews/CODE_REVIEW_2026-12-08_FOLLOWUP.md#performance-and-bounded-history-limits)
records the current 1k/5k/10k synthetic run: exactly 20 completed passes each,
correct coverage and no page errors. At 1k, last render was 327 ms and sync
filter p95 11 ms; at 10k, render 2,395 ms and filter p95 112 ms, with 425,492
DOM nodes. Per-view selector membership is cached once per full snapshot.

That review identified the missing total payload proof: its 90k-row fixture
did not establish the old 1.5m-row theoretical maximum. The v5.93 controls and
measurements below replace that software gap; city-PC/SQL acceptance remains open.


## Current review-history load budgets (v5.93, F7)

Only on-demand review history is bounded by these controls. Ordinary review
lists, search, counts and print keep their full loaded scope. No production
inspection/expiration query or view is introduced.

| Layer | Limit / behavior |
|---|---|
| Query | Existing 15,000 task instances and 100 statuses/instance; final `TOP (100001)` detects overflow beyond 100,000 total rows |
| PowerShell SQL reader | Reject row 100,001; preflight string length before materializing it; reject values over 8,192 UTF-16 units and XML over 33,554,432 UTF-8 bytes; cancel query and return HTTP 413 guidance |
| Python | Check encoded size before base64 allocation; decoded byte, row and value validation before cache replacement |
| Browser | Cancel an oversized response stream before DOM parsing (also checks Content-Length); parser rejects row/value overflow |
| Completeness | Oversized answers are rejected in full, never truncated into apparently complete metrics. Earlier successful history stays visible with error/age/retry guidance. Existing Bounded/Truncated flags still narrow the complete period and exclude incomplete instances |

The byte cap is the entire serialized XML, including markup and escaped values.
Values use UTF-16 units consistently with SqlClient and browser strings; the
Python guard accounts for supplementary characters. Fixed 64 KiB decode chunks
bound decoded-part overhead even for many tiny network fragments. A single
pump avoids retaining a pending promise per fragment. The separate million-
fragment audit measured 9 MiB retained heap for a 1 MB body (previous recursive
reader: 101 MiB), against a 64 MiB threshold in a fresh Node process. Row/byte caps are
hard controls; memory figures below are engineering acceptance budgets for the
synthetic audits, not operating-system resource quotas.

Repeat with synthetic input only:

```bash
NODE_PATH=tools/browser/node_modules node tools/history_payload_audit.cjs
python tools/history_payload_audit.py  # Linux/macOS resource API
node --expose-gc tools/history_stream_audit.cjs
```

CI runs these audits in its Linux browser job. Windows CI separately exercises
row/byte/value overflow through the PowerShell 5.1 serializer's built-in
DataTable self-test; no SQL connection is opened. Both body-stream failures and
successful retries retain/recover the last-good history copy in native Chromium.

### Maximum-payload results, December 8, 2026

Development Linux container, Chromium 156.0.8078.79, Node 24.22.1, 2 available
CPUs, 9,968 MiB host memory, viewport 1536 × 864. These are single-run
measurements, not p95 or city-PC acceptance.

| Shape | Rows | XML bytes | Native XML parse | Both track calculations | Sampled JS heap | Browser process high-water sum |
|---|---:|---:|---:|---:|---:|---:|
| 15,000 instances, 6–7 statuses | 100,000 | 33,553,408 | 1,782 ms | 604 ms | 105 MiB | 1,246 MiB |
| 1,000 instances, 100 statuses | 100,000 | 33,553,408 | 1,650 ms | 491 ms | 42 MiB | 1,229 MiB |

Both shapes validate actual instance totals. Audit thresholds are 256 MiB
sampled JS heap and 1,536 MiB summed browser process high-water RSS. The latter
is conservative: shared pages can count more than once; it is not isolated
renderer memory. A separate server audit validates exactly 100,000 rows and
33,554,432 bytes, including base64 decode, at 172 MiB peak Python RSS against
a 256 MiB audit budget. The 100,001-row answer is refused. A generated stream
representing the former 1.5m-row theoretical result is cancelled after about
525,000 generated short rows, before a full string or XML document is built.

**Remaining acceptance:** SA10/SA14/SA15 must confirm real volumes, useful history
scope, city-PC responsiveness and Windows PowerShell/process working sets.
Do not increase caps or silently discard data to clear an alert. Ask the DBA
and maintainer to agree a smaller scope or a separately designed bounded-detail
contract if legitimate production history exceeds this budget. SQL execution
and serialization time were not measured against city services.


## Ordinary-list compatibility run after observation integration (v5.93)

The corrected `tools/performance_audit.cjs` completed exactly 20 filter passes
per size on December 8 with no page errors and expected record/readiness totals.
Linux/Chromium 156.0.8078.79, AMD EPYC 9V74 container, 10 GB reported memory;
CPU allocation varies (Node reported three host CPUs). Viewport 1536 × 864.

| Records | Last render (ms) | Sync filter p95 (ms) | Search latency p95 (ms) | DOM nodes |
|---:|---:|---:|---:|---:|
| 1,000 | 366 | 11 | 201 | 42,992 |
| 5,000 | 1,708 | 51 | 347 | 213,145 |
| 10,000 | 3,045 | 89 | 498 | 425,492 |

The 1k render/filter budgets pass on this container. The 10k DOM/render cost
remains material; city-PC volumes/timings determine whether incremental rendering
is the next performance task. This run does not isolate SQL or certify Windows.


## Full-size Assignments audit (December 10, 2026; 6.23 → 6.24)

*Historical: 6.26 removed the Other reviews view and the full task list this
section measured. The audit tool now generates the main report instead; see
the next section.*

`tools/scale_audit.cjs` loads the city's full Assignments size with
synthetic data and times every operation that touches the whole list:

```bash
NODE_PATH=tools/browser/node_modules node tools/scale_audit.cjs
```

The defaults are 100,000 records and 244,000 open tasks (a 59 MB answer,
the size measured on 2026-12-09), which leaves 44,012 records listed.
`SCALE_RECORDS` / `SCALE_TASKS` give a quicker run and `SCALE_PDF=1` adds
printing to a PDF. A local test server answers every request, and nothing
real is used. Being slow is reported, never a failure; a page error or
crash fails the run.

Machine: 4-core Intel Xeon 2.1 GHz, 17 GB, Linux, headless Chromium,
1600 × 900. Not a city PC: treat these as relative numbers.

| Operation | 6.23 (ms) | 6.24 (ms) | Where the time goes |
|---|---:|---:|---|
| First load (all reports) | 10,996 | 11,739 | Assignments parse 4.1–4.2 s, render 4.5–4.7 s (1.14 million page elements) |
| Switch to Other reviews (44,012 rows shown) | 6,934 | 5,696 | 6.24 drops the unused column measuring; the rest is browser layout |
| Back to Building Code | 4,429 | 3,272 | as above |
| Search in Other reviews | 3,230 | 2,406 | the dashboard's own filtering is about 150 ms; the rest is debounce and layout |
| Clear the search | 3,178 | 3,432 | as above |
| Metrics | 1,799 | 1,983 | |
| My work & team (first open) | 11,737 | 12,029 | opening it loads the not-yet-loaded reports (Issued here), and new records repaint the list (about 3 s at 40 % size) |
| Print layout | 838 | 921 | prints the shown rows only (Building Code: 0.3 MB PDF) |
| Refresh data | 36,628 | 37,869 | **each arriving report repaints the whole list**: about four full redraws instead of one (see PERF1 proposal) |

Memory after load: 269 MB (6.23), 239 MB (6.24). Saved browser data: 8 KB.
Change tracking stops above `CONFIG.WORK.MAX_SNAPSHOT_TASKS` (20,000 tasks)
and My work says so. At the full Assignments size it is therefore never
updated (see PERF1 proposal).

6.22 had already removed the 29 s per-record column search from the view
switch (35.0 s → 6.7 s). Since the 6.15 one-line grid shares its columns
across rows, the measured widths themselves were no longer read by anything,
and 6.24 removes them.

## After 6.26: main-report scale (December 10, 2026)

**Refresh measurement correction (6.27):** the earlier scale driver waited
for the button to become disabled *after* clicking. A fast refresh could
already be complete, causing a caught five-second timeout included in the
reported result. Historical refresh figures here and above may include that
delay and must not decide PERF1 A. The corrected driver waits for a new
Assignments answer plus completion and asserts exactly one new task answer.
On a 3-CPU AMD EPYC 9V74 / 10 GB Linux container, Node 24.22.1 and Chromium,
1,000-record runs measured 6,408 ms before and 1,612 ms after the driver fix.
This is corrected timing, not a runtime speedup or city SQL measurement.
Use isolated three-repeat runs per size for future comparisons.

6.26 removed the Other reviews view and limited Assignments to Plan Review,
Zoning Review, Landmark Review and Local Historic Review, so the size that
matters is now the main report's. `tools/scale_audit.cjs` generates a main
report of `SCALE_RECORDS` permits (default 5,000) with an open Plan Review
and Zoning Review task each, and times the same operations (the view switch
is now Building Code → Zoning). Same machine as above.

| Operation (ms) | 1,000 permits (today) | 5,000 | 20,000 |
|---|---:|---:|---:|
| First load (all reports) | 1,563 | 3,397 | 22,987 |
| Switch to Zoning | 265 | 972 | 3,808 |
| Search | 232 | 434 | 2,135 |
| Clear the search | 199 | 454 | 1,632 |
| Back to Building Code | 167 | 680 | 3,332 |
| Metrics | 149 | 466 | 1,432 |
| My work & team (first open) | 607 | 2,536 | 10,306 |
| Print layout | 669 | 4,058 | 45,740 |
| Refresh data | 5,245 | 8,201 | 26,872 |
| Memory after load | 37 MB | 97 MB | 199 MB |
| Assignments answer | 0.5 MB | 2.4 MB | 9.7 MB |

At today's size every operation is well under the old full-list numbers
(first load 11.7 s, Refresh 37.9 s). Change tracking works up to 10,000
permits (20,000 tasks, `CONFIG.WORK.MAX_SNAPSHOT_TASKS`); at 20,000 permits it
stops and My work says so. 6.29 shipped PERF1 options A and E (below).

## 6.29: one redraw per Refresh; person-only change tracking

A synthetic refresh probe on the same machine, with each report answering
after 0.3–1.2 s, counted list redraws and timed the Refresh:

| Refresh | Redraws | Total | Time spent redrawing |
|---|---:|---:|---:|
| 1,000 permits, 6.28 | 3 | 1.65 s | 666 ms |
| 1,000 permits, 6.29 | 1 | 1.74 s | 273 ms |
| 5,000 permits, 6.28 | 3 | 5.3 s | 3.3 s |
| 5,000 permits, 6.29 | 1 | 3.3 s | 1.34 s |

At 1,000 permits the total is about the same because the slowest report sets
it; the page is busy for less of it. With E, My work's saved change history
holds only the chosen person's tasks instead of every task (about 1 MB per
1,000 permits before, 4.2 MB at 5,000).

## Refactoring baseline (7.08, plan R1)

This is the starting point for [the refactoring plan](reviews/REFACTORING_PLAN_7_07.md). R7 repeats this run on the same machine, browser and data, and compares the results.

Run it with:

```bash
BASELINE_OUT=baseline.json NODE_PATH=$(npm root -g) node tools/perf_baseline.cjs
```

- **What it runs:** every workload by default, or name some: `main`, `issued`, `siteplan`, `combined`.
- **Runs:** `BASELINE_RUNS` sets the number (default 5). Each run starts in a fresh browser, so every load is cold.
- **Older builds:** `BASELINE_HTML` measures another built page.
- **Raw results:** every run of this baseline is in [perf/baseline_7_08.json](perf/baseline_7_08.json).
- **Timing:** each step waits for the page's own signals, never a fixed delay: a finished filter pass, a new answer from the source, the Refresh button enabled again.
- **Fails on bad data, not slowness:** a wrong row count, a page error or a crash fails the run.

### Machine and data

**Machine:** Intel(R) Xeon(R) Processor @ 2.10GHz, 4 cores, 17 GB, Linux, Chromium 158.0.8127.88 headless, viewport 1600x900, Node v22.23.5. This is a development container, not a city PC, so treat the numbers as relative. Run on 2026-12-19, 5 runs per workload.

All data is synthetic. In the workloads that don't test it, Active workflow is a small stand-in of 20 permits.

| Workload | Data | Answer sizes (MB) |
|---|---|---|
| main | 2,000 permits, 4,000 Assignments tasks | 1 + 1 |
| issued | 50,000 permits; 50,000 inspection summaries totalling 100,000 completed inspections; 150,000 contacts | 14.3 + 9.1 + 29.0 |
| siteplan | 2,000 records, each with an active LM Agency Verification parent, plus 25,000 subtasks | 25.7 |
| combined | all of the above in one page | 80.1 |

The page has no list of individual inspection results. The database adds them up into one summary row per issued permit. So the plan's 100,000 inspection results arrive here as the total the summaries count.

### Results (ms, median and p95)

p95 is nearest rank, so with 5 runs it is the slowest run.

| Step | Median | p95 |
|---|---:|---:|
| **main** | | |
| Cold load to ready | 1,509 | 1,533 |
| Building Code → Zoning | 258 | 274 |
| Search | 270 | 319 |
| Clear search | 267 | 301 |
| Category filter | 169 | 184 |
| Refresh Assignments only | 743 | 893 |
| Refresh all | 730 | 811 |
| **issued** | | |
| Open Issued permits (load all 3 answers) | 7,847 | 9,144 |
| Queue: Needs Next Inspection | 998 | 1,132 |
| Back to all issued | 814 | 1,123 |
| Search | 866 | 1,061 |
| Clear search | 754 | 761 |
| Refresh inspection summary only | 5,241 | 5,605 |
| Refresh all | 9,489 | 10,840 |
| **siteplan** | | |
| Open Site Plan Review (load) | 3,242 | 4,112 |
| Search | 663 | 850 |
| Clear search | 539 | 603 |
| Category filter | 332 | 362 |
| Refresh Site Plan only | 3,718 | 3,916 |
| **combined** | | |
| Cold load | 1,639 | 1,704 |
| Open Issued permits | 7,029 | 7,312 |
| Refresh all (Issued) | 8,914 | 10,411 |
| Open Site Plan Review | 7,041 | 7,689 |
| Refresh Site Plan only | 6,009 | 6,521 |

### Memory, render and page size (median)

| Workload | Heap after load (MB) | Heap at end (MB) | Last full render (ms) | DOM nodes |
|---|---:|---:|---:|---:|
| main | 12 | 14 | 342 | 76,223 |
| issued | 3 | 146 | 2,637 | 80,778 |
| siteplan | 3 | 84 | 1,214 | 342,784 |
| combined | 12 | 335 | 2,245 | 417,428 |

The heap is measured after a forced garbage collection, using the browser's own heap count. Parse medians in ms:
- main: main 50, tasks 39
- issued: issuedContacts 1308, issued 596, issuedInspections 378
- siteplan: landuse 1347
- combined: issuedContacts 1221, landuse 1197, issued 608, issuedInspections 392, main 72, tasks 43

### What it shows (starting points for R4, not conclusions)

- **Site Plan slows down when Issued permits are loaded.**
  - Opening Site Plan Review takes 3.2 s on its own but 7.0 s in `combined`. Refreshing Site Plan takes 3.7 s on its own but 6.0 s.
  - Its own data is the same in both runs. The difference is the 50,000 issued permits already in the page.
  - So a Site Plan refresh probably still walks every loaded record.
  - This matches the plan's description of `renderAll` rebuilding task collections across all loaded records.
- **The issued answers are large.**
  - Contacts are the largest answer (29 MB) and take the longest to parse (1.2–1.3 s).
  - Refreshing all three issued answers takes about 9 s. The inspection summary alone takes about 5 s.
- **Site Plan builds a lot of page.** 2,000 records with 25,000 subtasks make about 343,000 DOM nodes, about 171 per record. Active workflow uses about 38 per permit. Each search or filter of Site Plan works through all of them.
- **Active workflow at 2,000 permits is fast.** Every step after the load finishes in under 0.9 s.
- **What these numbers don't cover:**
  - The server and SQL side. Answers come instantly from a local test server.
  - Staff PCs. City SQL timings and staff PC timings are recorded separately (plan R7).

## Refresh reuse (7.11, plan R4)

[Plan R4](reviews/REFACTORING_PLAN_7_07.md#r4-reduce-repeated-work-during-refresh) asked for timing by step, reuse of unchanged work, and proof that a refresh ends where a fresh load would.

### Where a refresh spent its time

Profiling the 7.10 page (Chrome profiler, the baseline data) showed:

- **Parsing:** about 40% of a Site Plan open.
  - The browser's XML parser takes about 700 ms and `parseLandUseXmlContent` about 660 ms.
  - Parsing runs only for an answer that changed; an unchanged answer is already reused, by the server's 204 and by `_paintedSnapshots`.
- **Redraw (`renderAll`):**
  - 1.1 s of a Site Plan open and 2.6 s of an Issued inspection-summary refresh.
  - Placeholder rows took 550 ms, and the filter pass about 1 s, a quarter of it asking every view whether each record belongs to it.
  - Business-day counting (`holidaysBetween`) took 150–250 ms.

### What changed

- **Timing by step:** `renderAll` now times each step: names, facts, controls, rows, filter, restore.
  - They show in Support details ("Timing render steps") and in the perf tool's `render_phases`.
- **Day counts:** `daysBetween` remembers each answer, keyed by the two calendar days and the counting mode.
  - The holidays are fixed rules, so a remembered count can never be wrong. This is the only reuse that lasts across refreshes.
  - The memo holds at most 50,000 answers and empties when full.
- **View membership:** worked out once per snapshot from the views' own selections (`viewMembershipIndex`), instead of asking every view about every record.
- **Search text:**
  - Built once per snapshot, and only when a search is typed (`recordSearchText`). It is no longer written into every row as `data-search`.
  - Everything else is still rebuilt for every new snapshot, so a change in identity, staff names, companion reports, dates or freshness is always reflected.

### Results (ms, median of 3 runs; 7.10 and 7.11 alternated twice on the same machine)

| Step | 7.10 | 7.11 | Change |
|---|---:|---:|---:|
| main: last full redraw | 349 / 387 | 330 / 300 | −14% |
| main: refresh Assignments only | 705 / 786 | 762 / 704 | −2% |
| issued: last full redraw | 2,360 / 2,598 | 2,257 / 2,011 | −14% |
| issued: Needs Next Inspection queue | 1,048 / 1,001 | 924 / 900 | −11% |
| issued: refresh inspection summary only | 5,206 / 5,311 | 5,275 / 4,679 | −5% |
| issued: first search after opening | 750 / 790 | 1,093 / 979 | +35% |
| siteplan: last full redraw | 1,028 / 990 | 846 / 873 | −15% |
| siteplan: refresh Site Plan only | 3,411 / 3,336 | 3,397 / 3,284 | −1% |

Heap, row counts and page size are unchanged. The other steps moved by less than the noise between rounds.

**The first search is slower.** Its search text used to be built during the redraw; now the first search builds it.
- An extra round tried building the text during the redraw while still keeping it out of the page.
  - First search: back to 790–900 ms.
  - Redraw: lost most of its gain.
  - Heap: 24 MB more.
  - Opening Issued plus the first search: no faster in total (8.3 s against 8.2 s lazily).
- So the text is built lazily:
  - A refresh with no search typed skips the work.
  - A refresh with a search typed does what 7.10 did, without writing the text into the page.

### Proof that reuse changes nothing

- `tests/js/refresh-reuse.test.js`:
  - Remembered day counts equal the full count for two years of dates, in both counting modes, around weekends and holidays.
  - The membership index equals asking each view about each record, over the main, Historic, Site Plan, Issued and intake fixtures.
  - The kept search text equals a fresh build for every record.
- The browser scenario "7.11" (`tools/smoke/sources.cjs`):
  - It loads every report, changes the main report and Site Plan, and refreshes.
  - It then compares the page with a fresh load of the same reports, in Building Code, Zoning, Sign/Letter, Historic and Site Plan.
  - It compares the count line, the queue chips, each row's text (staff, age, readiness) in order, the Copy list and the printed list.

## Release verification (7.15 → 7.16, plan R7)

R7 of [the refactoring plan](reviews/REFACTORING_PLAN_7_07.md) repeats the R1 baseline above on the same machine type, kernel, browser and synthetic data. It also compares what staff see, and checks every load limit at its edge. The only change to the page in 7.16 is the wording of an over-limit notice (see Limits below), so the 7.15 timings stand for 7.16.

### How it was run

- **Same as R1:** Intel(R) Xeon(R) Processor @ 2.10GHz, 4 cores, 17 GB, Linux 6.18.44, Chromium 158.0.8127.88 headless, 1600x900. Data and sizes are the table in [Machine and data](#machine-and-data).
- **Builds:** 7.08 (the R1 build) and 7.15, alternated workload by workload on the same day, 5 runs each, every run in a fresh browser. Running 7.08 again today matters: the container's speed drifts from day to day, so the fair comparison is 7.08 today against 7.15 today, not against the R1 numbers.
- **Raw results:** every run of both builds is in [perf/r7_7_15.json](perf/r7_7_15.json).
- **Command:** `BASELINE_HTML=old.html BASELINE_OUT=old.json NODE_PATH=$(npm root -g) node tools/perf_baseline.cjs main` for each build and workload.

### Results (ms; median, with p95 in brackets)

p95 is nearest rank, so with 5 runs it is the slowest run. A change under about 10% is within the run-to-run spread on this machine.

| Step | 7.08 | 7.15 | Change |
|---|---:|---:|---:|
| **main** (2,000 permits) | | | |
| Cold load to ready | 1,505 (1,730) | 1,475 (1,516) | −2% |
| Building Code → Zoning | 256 (292) | 279 (334) | +9% |
| Search | 269 (284) | 288 (298) | +7% |
| Clear search | 267 (282) | 286 (312) | +7% |
| Category filter | 177 (186) | 184 (201) | +4% |
| Refresh Assignments only | 722 (808) | 675 (759) | −7% |
| Refresh all | 723 (788) | 672 (830) | −7% |
| **issued** (50,000 permits) | | | |
| Open Issued permits | 6,954 (7,774) | 6,878 (7,211) | −1% |
| Queue: Needs Next Inspection | 1,013 (1,029) | 864 (981) | −15% |
| Back to all issued | 700 (867) | 733 (767) | +5% |
| Search | 730 (881) | 1,052 (1,116) | **+44%** |
| Clear search | 686 (888) | 646 (751) | −6% |
| Refresh inspection summary only | 4,887 (5,553) | 4,275 (4,666) | −13% |
| Refresh all | 8,710 (9,255) | 7,840 (8,636) | −10% |
| **siteplan** (2,000 records, 25,000 subtasks) | | | |
| Open Site Plan Review | 3,111 (3,527) | 2,682 (3,173) | −14% |
| Search | 576 (643) | 589 (733) | +2% |
| Clear search | 498 (530) | 481 (557) | −3% |
| Category filter | 314 (380) | 283 (350) | −10% |
| Refresh Site Plan only | 3,253 (3,476) | 3,301 (3,942) | +1% |
| **combined** (all of the above) | | | |
| Cold load | 1,660 (1,761) | 1,447 (1,702) | −13% |
| Open Issued permits | 7,161 (7,409) | 6,537 (6,577) | −9% |
| Issued search | 771 (847) | 1,092 (1,380) | **+42%** |
| Issued refresh, inspection summary only | 4,938 (5,366) | 4,433 (4,631) | −10% |
| Issued refresh all | 8,824 (9,515) | 8,031 (8,525) | −9% |
| Open Site Plan Review | 6,931 (7,275) | 5,685 (6,207) | −18% |
| Site Plan search | 699 (741) | 753 (771) | +8% |
| Refresh Site Plan only | 6,493 (8,032) | 6,039 (6,411) | −7% |

### Memory, render and page size (median)

| Workload | Heap at end, 7.08 → 7.15 (MB) | Last full render, 7.08 → 7.15 (ms) | DOM nodes (both) |
|---|---:|---:|---:|
| main | 14 → 15 | 345 → 289 (−16%) | 76,223 |
| issued | 146 → 174 (**+19%**) | 2,253 → 1,755 (−22%) | 80,778 |
| siteplan | 84 → 85 | 1,049 → 916 (−13%) | 342,784 |
| combined | 335 → 340 | 2,099 → 1,922 (−8%) | 417,428 |

Parse times are unchanged within the spread. For example, issued contacts took 1,240 → 1,157 ms and Site Plan took 1,210 → 1,250 ms. The page draws exactly the same number of DOM nodes in both builds.

### What changed, and why

- **Faster:**
  - Refreshes are 7–13% faster, and full redraws 8–22% faster, at every size. This is the R4 reuse: day counts, view membership and record facts are worked out once per refresh.
  - Opening Site Plan is 14–18% faster.
  - Site Plan still slows down when 50,000 issued permits are loaded (2.7 s alone against 5.7 s combined). The gap is smaller than in 7.08 (3.1 s against 6.9 s).
- **Slower: the first search of 50,000 issued permits (+0.3 s).**
  - Since 7.11 the search text is built once per refresh, when it is first needed, and kept in memory instead of being copied into every row of the page. So the first search after a load or refresh pays for building it.
  - This is the known R4 trade-off. It is the only step that got noticeably slower, and it stays near one second at the plan's 50,000 issued permits.
  - On the 2,000-permit lists the difference is within the spread.
- **More memory with Issued permits (+28 MB at 50,000 permits).** This is probably the same search text, now held in memory instead of in the page, plus the per-refresh view membership index. The combined page grew by only 5 MB (335 → 340 MB). These memos hold one entry per record number (`recordFacts` in `36-record-facts.js`; the membership index is per snapshot in `60-state.js`). So they are bounded by the number of records and replaced, not added to, at a refresh. Memory over many refreshes in a row was not measured.
- **Not measured here:** the server and SQL side (answers come instantly from a local test server) and staff PCs. Both are named as workstation checks in [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md#release-candidate-716-plan-r7).

### Limits

`python tools/stress_limits.py [DIR]` takes the same synthetic answers (`node tools/perf_baseline.cjs --dump DIR` writes them) and checks each one with the server's own answer check and the view's own payload budget. It then builds the largest answer that fits each budget and the smallest that does not, one row, byte or character over. No database or PowerShell is used.

The browser generators leave out contract columns the page does not read, and leave optional columns off rows that have nothing to say. A real database answer has every column on every row, so the tool adds the missing ones with synthetic values before checking, and lists which.

| Answer | Rows | MB | Share of row budget | Share of byte budget | Result |
|---|---:|---:|---:|---:|---|
| Assignments (`tasks`) | 4,000 | 1.0 | no budget | no budget | accepted |
| Issued permits | 50,000 | 18.7 | 56% | 28% | accepted |
| Issued permit contacts | 150,000 | 29.0 | 50% | 43% | accepted |
| Issued permit inspections | 50,000 | 11.7 | 56% | 35% | accepted |
| Active workflow (report) | 2,000 | 1.0 | no budget | no budget | accepted |
| Site Plan (report) | 27,000 | 25.7 | no budget | no budget | accepted |

At every edge, all 18 cases behaved as expected:
- **Accepted:** an answer exactly at the row budget, at the byte budget, or with one value exactly at the character budget.
- **Refused whole with a 413:** one row, byte or character over. The 413 names the source.
- **Budgets checked:** Issued permits (90,000 rows, 64 MiB, 8,192 characters), contacts (300,000 rows, 64 MiB, 4,000 characters) and inspections (90,000 rows, 32 MiB, 400 characters).

**What staff see** is checked in the browser by the scenario "an over-limit answer is refused whole; a refresh keeps the earlier copy and says so" (`tools/smoke/issuance.cjs`):
- **First load over the limit:** no list. The notice names the limit and says to ask the maintainer.
- **A later over-limit refresh:** the earlier copy stays with its age, its badge says the refresh failed, and the Incomplete information flag says so.
- **Bug found by this check, fixed in 7.16:** the page showed the limit wording only for sources with a byte cap set on the page, and none has one. Every database source therefore showed "HTTP 413" and "Retry", and retrying cannot help.

### What staff see, before and after

`NODE_PATH=$(npm root -g) node tools/compare_releases.cjs OLD.html NEW.html [OUT.json]` loads two built pages against the same local synthetic answers, with the same clock and headers.

**What it reads:** it opens every section and view (17 screens: the four review views, Online Permits and its three queues, No-review issuance, Issued permits and its six queues, and Site Plan Review). On each screen it reads the status and warning lines, the source badges, the Incomplete information flag, the count line, the queue chips and cards, and the text of every listed row, in order.

**Scenarios:**
- normal
- empty sources
- stale answers (old fetch time, daily copy)
- failed sources
- a failed refresh that keeps the earlier copy
- partly loaded (Assignments, contacts and inspections failing)
- duplicated rows
- a refresh that reopens a finished review and a finished LM subtask

**Result, 7.07 (before the refactoring) against 7.15:** 0 differences in 136 screen readings across all 8 scenarios. No page errors in either build.

**Checking the checker:** it was run against a copy of 7.15 with one button label changed. It reported 184 differences in all 8 scenarios, so an empty result means the screens really match. Use `COMPARE_KEEP=1` to save the readings and confirm each screen was read.

**Changes this tool does not show:** the deliberate changes in 7.09 and 7.10 appear only with a filter that picks a permit's second open task, or inside an open Full details window. The browser scenarios for those releases cover them.

### Post-refactor check for 7.18

The release comparison against 7.16 found **zero differences and no page errors** across 136 readings (17 screens in each of eight scenarios). The [Site Plan](../tools/smoke/landuse.cjs) and [Inspections](../tools/smoke/inspections.cjs) browser tests cover the interactions outside that comparison, including hidden records, tab changes and empty refreshes.

The Site Plan test used 2,000 synthetic records with 25,000 subtasks in headless Chromium 156 at 1600 × 900 on Linux. Times are medians of two runs per build. The candidate used the updated page under the 7.17 server version before the final inspection count check and version change. These results describe local rendering with fixtures. They cannot establish city SQL latency or a speed improvement.

| Site Plan action | 7.16 | Candidate |
|---|---:|---:|
| First open | 3,618 ms | 3,611 ms |
| Search | 758 ms | 820 ms |
| Filter | 392 ms | 341 ms |
| Refresh with one record changed | 3,707 ms | 3,604 ms |
| Page nodes at end | 342,784 | 342,784 |

Profile the first open and search next. Measure how much time goes to building hidden task rows. Test creating those rows only when expanded, with the full task data still available for filters, totals, copy and print.

## Site Plan on-demand rendering (7.20, SP1)

Follows the [7.18 check](#post-refactor-check-for-718), which pointed at the hidden task blocks built for every Site Plan record. A Site Plan row now draws only its lead task (the task on its line). Any other task's block is drawn the first time a filter or search shows it (`ensureTaskBlocks`, `80-filtering.js`), or when an open comment is restored after a refresh. Once drawn it stays, folded when not shown. The track setting is `drawTasks: "lead"` (`15-review-types.js`). Every task stays in the record, so search, filters, counts, Copy list, print and Full details read the same data as before.

**How it was run:** the `siteplan` workload of `tools/perf_baseline.cjs` (2,000 records, 25,000 subtasks, 25.7 MB). The 7.19 build and the candidate were alternated one run at a time, five pairs, each run in a fresh browser. Machine as in [R1](#machine-and-data). All runs passed their row-count checks. Raw runs are in [perf/sp1_7_20.json](perf/sp1_7_20.json).

| Step (ms unless noted) | 7.19, median (p95) | 7.20, median (p95) | Change |
|---|---:|---:|---:|
| Open Site Plan Review | 2,815 (3,179) | 2,465 (2,576) | −12% |
| Search | 625 (671) | 411 (427) | −34% |
| Clear search | 491 (565) | 283 (312) | −42% |
| Category filter | 283 (354) | 182 (210) | −36% |
| Refresh Site Plan only | 3,090 (3,140) | 2,500 (2,565) | −19% |
| Last full render | 801 (854) | 434 (442) | −46% |
| Page elements at end | 342,784 | 67,784 | −80% |
| Heap at end (MB) | 85 | 85 | 0% |

**What it shows:**
- Fewer elements, and a faster median for first open and search, as the roadmap requires. No step got slower, so there was no filter or refresh slowdown to investigate.
- The heap is unchanged because the task data was always in memory; only the page elements went away.

**Same results for staff:** the browser scenario "SP1 (7.20): rows draw only the lead task…" (`tools/smoke/landuse.cjs`) was run against both builds, with only the drawn-block counts left out for 7.19. It checks a child found by a typed search, its date and open comment, keyboard focus through a refresh, Copy list, print, clearing back to the lead and a never-drawn task still filtering. Both builds gave the same results. The existing scenarios cover hiding a selected child and clearing its filter while hidden.

**Not measured here:** staff PCs. Record the open and search times from Support details on a city workstation before calling SP1 accepted.

## Certificate of Occupancy at scale (7.29, CO2)

**How it was run:** the `certificates` and `certificates20k` workloads of `tools/perf_baseline.cjs`. The rows are copies of the CO2 decision cases' answer (`tests/fixtures/co_cases_answer.xml`), each with its own record and related-record numbers, so every group, flag and odd value is included. `certificates` has 5,279 permits (the CO1 city population, 3.0 MB). `certificates20k` has 20,000 permits, the view's row budget, each with three to six related trade permits (13.3 MB). Each of the five runs starts in a fresh browser and times the tab cold (first open), then the same steps again in that page (warm), so each run gives one cold and warm pair. Machine as in [R1](#machine-and-data). Every run passed its row-count checks. Raw runs are in [perf/co2_7_29.json](perf/co2_7_29.json).

| Step (ms unless noted) | 5,279 cold | 5,279 warm | 20,000 cold | 20,000 warm |
|---|---:|---:|---:|---:|
| Open the tab | 705 (734) | 312 (326) | 2,163 (2,244) | 599 (622) |
| Search | 241 (257) | 230 (245) | 482 (496) | 448 (497) |
| Clear search | 234 (238) | 231 (242) | 407 (422) | 378 (419) |
| Group filter | 179 (195) | 214 (241) | 347 (365) | 330 (340) |
| Refresh the tab | 724 (792) | 646 (693) | 2,090 (2,252) | 2,272 (2,288) |

Median, with p95 in brackets. Other medians: reading the answer took 98 ms (5,279) and 421 ms (20,000). The last full render took 236 ms and 726 ms. The heap at the end was 21 MB and 72 MB. The page had 35,650 and 50,134 elements.

**What it shows:**
- Four times the permits take about three times as long. No step grew faster than the rows, and the cold and warm runs repeated within about 10%, so there was no slowdown to investigate and no limit changed.
- A warm open reuses the answer the page already holds. A refresh reads and draws everything again, so it costs about as much as a cold open.

**Limits** (`python tools/stress_limits.py`, synthetic): 5,279 permits used 26% of the row budget and 9% of the byte budget. At each edge, 20,000 rows, a value of 8,192 characters, a `Links` value of 8,192 characters made of related-permit entries, and 33,554,432 bytes (32 MiB) were accepted. One row, character or byte more was refused whole (413). `db_co_many_links` counts permits with more than 100 related records. That is about 5,900 characters, so the count gives warning before the `Links` limit.

**Not measured here:** staff PCs. Record the open and refresh times from Support details on a city workstation during CO2 city acceptance.
