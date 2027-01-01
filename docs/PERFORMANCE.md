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

## Issued Permits performance (7.33, IPERF)

The [Issued Permits performance prompt](archive/ISSUED_PERFORMANCE_PROMPT.md) asked for at least 20% less time (aim 40%) to open, filter, search and refresh the 50,000-permit `issued` workload, with no change to what staff see and no control workload more than 5% slower.

**How it was run:** `tools/perf_baseline.cjs` with the same benchmark for both builds. Base is 7.32 (main at 64a983e), candidate is 7.33. Each workload ran base 5, candidate 5, candidate 5, base 5 (fresh browser for each set), and the table pools the 10 runs of each build. Site Plan was also run alternating one run at a time (10 each), and its card filter was clicked 280 times per build, alternating builds, to separate a real change from machine drift. Machine: 4-core Xeon 2.1 GHz, 17 GB, Linux, Chromium 158 headless, 1600×900. Raw runs, the counting run and the alternating runs are in [perf/iperf_7_33.json](perf/iperf_7_33.json).

**What every run proves before its time counts:** the full ordered list (ids and order) against expectations computed outside the page, each queue's total, permits with no inspection summary, contact and inspection companion counts, a deep search match, a search with no match, clearing, "Example Inspector 7", the Staff filter (exactly 2,000 permits), and, since 7.33, that the rows in the page are exactly the drawn rows. `BASELINE_MUTATE=1` changes one synthetic fact and the run must fail. These checks run outside the timed interval. "First row" is the time until the first matching row is drawn and visible.

| Step (ms) | 7.32 median (p95) | 7.33 median (p95) | Change (median) |
|---|---:|---:|---:|
| Open Issued (target) | 7,259 (8,003) | 4,672 (4,932) | **−35.6%** |
| Next Inspection queue (target) | 986 (1,103) | 536 (620) | **−45.6%** |
| Search (target) | 1,076 (1,358) | 704 (861) | **−34.6%** |
| Refresh `issuedInspections` (target) | 5,022 (5,175) | 2,817 (2,996) | **−43.9%** |
| Refresh all (target) | 8,486 (10,384) | 4,224 (4,589) | **−50.2%** |
| Switch view | 764 (882) | 568 (628) | −25.6% |
| Clear search | 700 (822) | 414 (566) | −40.9% |
| First row after open | 7,096 (7,820) | 4,640 (4,903) | −34.6% |
| First row after refresh all | 8,346 (10,209) | 4,194 (4,553) | −49.7% |

All five targets met, three of them beyond 40%. Other medians, 7.32 → 7.33: JavaScript heap after the run 179 → 186 MB (+3.9%), whole renderer 518 → 444 MB (−14.5%), elements in the page 80,788 → 31,788, last full render 1,910 → 1,726 ms.

From one counting run per build (`BASELINE_MUTATIONS=1`, a MutationObserver; never used for timing):

| Step | Page changes 7.32 → 7.33 | Style time (ms) 7.32 → 7.33 | Requests |
|---|---:|---:|---|
| Open Issued | 316,476 → 20,473 | 314 → 20 | 3 and 3 (`issued`, `issued_contacts`, `issued_inspections`) |
| Next Inspection queue | 76,840 → 18,116 | 226 → 16 | 0 |
| Search | 60,394 → 12,553 | 235 → 20 | 0 |
| Refresh `issuedInspections` | 316,331 → 29,127 | 354 → 20 | 1 each (7.32's run also caught the 20-second `/ping` heartbeat) |
| Refresh all | 316,763 → 29,543 | 348 → 22 | 7 and 7 |

Reading the answers (same run): `issued` 562 → 248 ms, `issued_contacts` 1,311 → 444 ms, `issued_inspections` 312 → 142 ms. Render phases: staff names 178 → 85 ms, rows 574 → 461 ms, filter 932 → 812 ms; facts unchanged (263 → 274 ms).

### What changed

1. **Unchanged work is reused on a companion refresh.** Contacts: when the contacts answer is the same rows, each permit gets copies of its kept contacts instead of a row-by-row merge, and the rows are put in order with a stable bucket sort instead of a full sort. Staff names: parsed and resolved names are remembered (at most 5,000 of each, reset when the staff list changes). The Issued view's regrouped tasks are kept for one view and dropped on a new snapshot or a view without regrouping. Row shells are kept when their 52-bit fingerprint matches. A source's start/finish notice no longer reruns the filter when nothing it reads changed (`reusedFilterResult`).
2. **Matches come from the data, not the page.** Search compares the pre-split words with each record's search text (`textHasWords`). A hidden row keeps whatever "capped" mark it had, which removed a second style pass over every hidden row (about 200 ms). Sorting by age breaks ties by list order without reading the page.
3. **Bounded rendering.** A placeholder list of `CONFIG.LIST_PARK_ROWS` (5,000) or more keeps only its drawn rows (at most `LIST_PAGE_ROWS`, 1,000, plus Show more) in the page. The rest are kept by the page script in list order and added when drawn (`syncParkedRows`). Every reader goes through `listRows` / `listRowFor`, so search, every filter, the count, sort, Show more, Show all, Copy list, printing (all rows), Full details from any row, the problem report and My work reach every permit. What is in the page is real rows with their headings and labels, so screen readers and the browser's Find work on the drawn rows as before. In the benchmark workloads only the Issued list (50,000) and Certificate of Occupancy (5,279) are long enough to use it. A row beyond the drawn batch was already hidden in 7.32, so Find never reached it there either.
4. **Faster reading.** A plain database answer is read by a direct scanner (`scanSourceRows`), which falls back to the browser's XML parser for anything it does not recognise (entities it does not know, CDATA, comments, processing instructions, attributes in another form). `tests/js/xml-scan.test.js` checks the two give the same rows for every case in `tests/fixtures/xml_scan_cases.cjs`.

Nothing was truncated. No validation, row budget or decision rule changed. Every cache is bounded or tied to one snapshot.

### Controls (10 runs each build, same protocol)

| Workload | Median change, every step | p95 above +5% |
|---|---|---|
| Building Code (main) | −9.1% to +1.6% | none |
| Certificate of Occupancy | −19.7% to −3.3% | `cold_load` +5.8% and `render_ms` +14.0%: each one slow run (348 and 382 ms) among ten |
| Site Plan | −8.4% to +13.2% (sets); alternating: −6.2% to +3.4% | alternating: filter p95 +6.8% (5 ms) |
| Combined | −15.6% to +3.9% | Site Plan filter +7.1% (median −8.1%) |

Retained heap: main 15 → 15 MB, Site Plan 85 → 85, certificates 22 → 23 (+4.5%, under 1 MB), combined 344 → 334.

The Site Plan sets disagreed with each other (the last base set was faster on every step, including steps 7.33 does not touch), so the filter was measured again by alternating builds click by click. Three rounds of 80 to 120 clicks per build gave identical medians (161–164 ms wall, 27–29 ms script). The p95 differed by 0, +16 and +16 ms. Style, layout, script and heap per click were the same. Nothing 7.33 changed runs differently in Site Plan: it is not long enough for parked rows, and the extra filter work is one short JSON key. These are read as machine noise, not a regression, but by the letter of the 5% rule three single-run p95 values were over.

### Parity

- `node tools/compare_releases.cjs` (7.32 against 7.33): 0 differences in 8 situations, every view.
- `python tools/decision_replay.py --seed 27 --browser`: every phase passed (DV1–DV6, CO2).
- `python tools/stress_limits.py`: every limit accepted at its edge and refused one over.
- Full browser smoke (202 scenarios) passed, including the new scenario that searches, sorts, shows more, copies, prints, refreshes and opens Full details from a parked row.
- New tests: `tests/js/issued-performance.test.js` (each reused result equals a fresh one, including invalidation) and `tests/js/xml-scan.test.js`.

### Acceptance gaps

- Staff PCs were not measured. Record the Issued open and refresh times from Support details on a city workstation during the pilot.
- p95 on 10 runs is close to the slowest run. A noisy machine can push a control's p95 over 5% with one slow run, as above.

### Rollback

7.33 changes only the page and the benchmark tools. To go back, point everyone back at 7.32: `python tools/publish_release.py FOLDER --rollback 7.32` (see [DESKTOP_APP.md](DESKTOP_APP.md); 7.32 stays in its version folder, so this is instant). Saved filters, My work and notes are unaffected, because no stored identity or setting changed. To keep 7.33 but turn parked rows off, raise `CONFIG.LIST_PARK_ROWS` above the longest list and rebuild.

### Independent check of 7.33

The [performance change](https://github.com/kpbunnow/permit-review-dashboard/pull/293)
was checked against 7.32 using the 7.33 benchmark in base, candidate, candidate,
base order on Linux (three CPUs, Chromium 156, 1600 × 900). Each run used
50,000 synthetic permits. The two-run medians below are a spot check. Keep
the ten-run results above as the main evidence. Staff timing remains open.

| Step | 7.32 ms | 7.33 ms | Reduction |
|---|---:|---:|---:|
| Open | 7,223.5 | 5,503 | 23.8% |
| Next Inspection | 1,178 | 670.5 | 43.1% |
| Search | 1,131.5 | 838 | 25.9% |
| Refresh summaries | 5,604.5 | 3,409.5 | 39.2% |
| Refresh all | 9,099.5 | 5,457.5 | 40.0% |

The earlier benchmark labeled external HTML with the checkout's version.
For these pairs the HTML came from commits `64a983e` and `61d0e5e`.
From 7.34 use `BASELINE_VERSION=7.32 BASELINE_HTML=old.html` to label a saved
build. Without a label it reports `external`. The first-row timer waits
for a new filter pass and fails if the expected row is missing at settlement.
Use the same harness on both builds for future comparisons.

### The next bottleneck

- **Open:** building 50,000 placeholder rows (about 370 ms), reading the three answers (about 830 ms) and garbage collection. Parking rows that were never drawn without creating them would remove most of the first.
- **Refresh:** combining the reports (about 600 ms), per-record facts (about 470 ms, not reused across snapshots), rows (about 460 ms) and the filter (about 810 ms). Reusing a permit's facts when none of its inputs changed is the largest remaining saving.

## Issued search (7.38, IWF-D)

Plan: `docs/ISSUED_STAFF_WORKFLOW_PLAN.md`, phase D. Workload: `node tools/perf_baseline.cjs issued` (50,000 permits, 150,000 contacts), 1600 × 900, headless Chromium, 4 CPUs. Five runs per build in alternating order (7.36/7.37 page, then 7.38, repeated), `BASELINE_RUNS=1`, `BASELINE_HTML` and `BASELINE_VERSION` for each. Every run passed the benchmark's checks: ordered lists, counts, first drawn row, deep and empty searches, the exact staff filter, queue totals and (since 7.37) every permit's own contacts and inspection summary.

### Where a search pass spends its time

Profiled with timing wrappers on each step (the wrappers add cost; read the shares, not the totals). A pass starts 120 ms after the last keystroke, which is the input delay.

| Step | First search after opening | Later search or clear |
|---|---:|---:|
| Building every permit's search text (once per snapshot) | about 130 ms | none |
| The row loop: view membership, the view's tasks, queue and staff filters | about 150 ms | about 150 ms |
| Testing the words | about 40 ms | about 40 ms |
| Drawing newly matching rows (`capRows`) and moving rows in and out of the page | 100 to 200 ms | 30 to 60 ms |
| Highlighting | 40 to 90 ms | 10 to 30 ms |
| Style and layout | about 50 ms | about 50 ms |

The row loop's membership and filter answers do not depend on the search words.

### The change

`termFreeRows` (`80-filtering.js`) keeps, per record, its view membership, its view's tasks and the queue, staff and group filters on them. It reuses them while every other input to the pass is the same object or value: the view, queue, staff, cards, groups, task type, snapshot, tasks, rows, membership index, day and Online Permits scope. The words are still tested on every row. A refresh makes a new snapshot, so nothing carries across refreshes.

### Results (median of 5, ms; the maximum in brackets)

| Step | 7.36 | 7.38 | Change |
|---|---:|---:|---:|
| Search "Example Inspector 7" | 722 (947) | 685 (753) | −5% |
| Clear the search | 472 (632) | 378 (452) | **−20%** |
| Open Issued permits | 4,748 (5,430) | 4,787 (5,137) | +1% |
| Filter (Needs Next Inspection) | 594 (855) | 606 (727) | +2% |
| Back to all | 638 (899) | 654 (671) | +3% |
| Refresh one source | 2,939 (3,612) | 2,880 (3,076) | −2% |
| Refresh all | 4,875 (5,018) | 4,458 (4,720) | −9% |
| Heap at the end (MB) | 186 | 192 | +3% |
| Renderer memory at the end (MB) | 443 | 453 | +2% |

No step got slower by more than 5%. Script time for a clear fell from 226 to 152 ms. No step asked for a source it did not ask for before.

The target was a 15% faster median search. It is met for clearing (and for later passes while typing), not for the first search after opening. That search is dominated by work this change does not skip: building the search text once, drawing about 1,000 newly matching rows and highlighting them. Building the search text while the page is idle after opening would move about 130 ms out of the first search. That is a separate change, and it needs its own check that opening and filtering stay as fast.

### Correctness checks

- The benchmark's checks above, on all 10 runs.
- Browser scenario "IWF-D" (`tools/smoke/issuance.cjs`): fast replacement and clearing, deep and empty searches, a staff filter and a queue changed mid-search, and a refresh adding permits. Every list must equal the rules worked out from the inputs, and typing fetches nothing. If the reuse ignores a changed filter, the scenario fails at "search and staff".

### Rollback

Revert the 7.38 pull request. `termFreeRows` is the only runtime change.

## All views search (7.39)

The opt-in **All views** panel costs nothing while its box is off: `renderSearchAll` returns at once. With it on, 50,000 synthetic Issued permits, the Issued view open, medians of three runs (scratch measurement, not part of `perf_baseline.cjs`):

| Search | Box off | Box on | Added |
|---|---:|---:|---:|
| A word no record has | 330 ms | 341 ms | about 10 ms |
| A word every record has ("2025", 50,020 records) | 452 ms | 623 ms | about 170 ms |

The added time is working out each matching record's views (about 30 membership tests per record). Records the words exclude are skipped by the search text first. Only 100 are listed, but all are counted, so the total is honest. Staff narrow a broad search by adding words.

## Opening Site Plan Review (TRIAL-93-L)

Two causes were found with the browser's CPU profile:

- **Reading the answer.** `DOMParser` and copying its attributes took about half of the time to open Site Plan Review alone. The shared scanner (`scanSourceRows`, 7.33) now reads the plain answer the server writes. `DOMParser` still reads everything else, with every check as before.
- **Change tracking.** `observeWork` walked every loaded permit once for each report. It now walks them once for all reports, and not at all while no name is chosen in My work and nothing is remembered.

**How it was run:** 2,000 records with 25,000 subtasks; "combined" adds 2,000 active permits and 50,000 Issued permits, opened first. Old and new builds alternated, each run in a fresh browser, timed from the click on Site Plan Review until the list was drawn.

| Workload (runs of each build) | Before, median (slowest), ms | After, median (slowest), ms | Median change |
|---|---:|---:|---:|
| Alone, no name chosen (7) | 1,994 (2,303) | 1,274 (1,482) | −36% |
| Alone, a name chosen (7) | 2,032 (2,271) | 1,437 (1,617) | −29% |
| Combined, no name chosen (8) | 5,124 (6,819) | 3,597 (3,998) | −30% |
| Combined, a name chosen (8) | 5,810 (6,212) | 4,596 (4,873) | −21% |

Where the time went, combined with no name chosen (medians, ms):

| Step | Before | After |
|---|---:|---:|
| Waiting for the answer | 257 | 236 |
| Reading the answer | 1,068 | 319 |
| Merging all reports | 997 | 1,007 |
| Rows | 313 | 294 |
| Filter and sort | 361 | 340 |

The scanner alone gave −18% combined, under the 20% target; the two changes together pass it.

**Limits:**

- Synthetic data on one 4-core Linux machine in headless Chromium, while other programs ran. It was not measured on a city PC, in Edge or with a real answer.
- The combined workload is shorter than the `combined` one of `tools/perf_baseline.cjs`, which also searches and refreshes first, so the times are not comparable with the tables above.
- A report fetched from the report server or loaded from a file can hold a prefixed attribute. `DOMParser` then reads it, so it opens no faster.
- Drawing and the merge of unrelated Issued permits were left as they are.

**Same results:** every run of both builds gave the same counts, order, readiness, view membership, records, tasks and row HTML. The tests are `tests/js/land-use-scan.test.js`, `tests/js/observe-work.test.js` and the TRIAL-93-L scenario in `tools/smoke/landuse.cjs`.

## Permit Intelligence Engine: 7.88 against 7.89

December 31, 2026, development container (4-core Xeon 2.1 GHz), `node tools/perf_baseline.cjs main`,
five runs each, one after the other; milliseconds, median and p95. The Action Center is closed, as on a
normal start.

| Step | 7.88 | 7.89 |
|---|---|---|
| First load | 1,322 / 1,448 | 1,360 / 1,395 |
| Change of view | 297 / 317 | 296 / 314 |
| Search | 279 / 293 | 283 / 341 |
| Refresh all | 610 / 714 | 592 / 607 |
| Browser memory, MB | 213 | 212 |

The differences are inside the spread of the runs. The findings are worked out only when the section is open;
their growth with the number of permits is held by `tests/js/performance.test.js`.

### 7.88 against 7.90

The same day, container and command, for `main` (2,000 permits, 4,000 tasks) and `issued` (47,000 issued
permits); five runs each; milliseconds, median and p95. The Action Center is closed.

| Step | 7.88 | 7.90 |
|---|---|---|
| First load | 1,321 / 1,360 | 1,351 / 1,383 |
| Change of view | 289 / 300 | 304 / 332 |
| Search | 279 / 292 | 292 / 309 |
| Refresh all | 563 / 608 | 607 / 655 |
| Memory, MB | 212 | 213 |
| Issued Permits: open | 4,367 / 4,676 | 4,344 / 4,624 |
| Issued Permits: search | 576 / 625 | 570 / 633 |
| Issued Permits: refresh all | 3,857 / 4,297 | 3,793 / 3,949 |
| Issued Permits: memory, MB | 500 | 500 |

The first load is 2% longer in the median, inside the spread of the runs and under the plan's 5%. Refresh all
is 8% longer on `main` and 2% shorter on `issued`; the runs of one build differ by more than that.
With the Action Center open and Issued Permits loaded, the findings of 13,000 permits take 241 ms (p95 287)
and of 47,000 931 ms (p95 1,203): in step with the number of permits.

### The comparison with the last check (7.91)

Ready, compared and kept in one step, twenty runs, only while the Action Center is open: 1,500 permits
10 ms (p95 14 ms) and 246 KB on the computer; 6,000 permits 43 ms (p95 52 ms) and 980 KB. Issued Permits is
not part of it. It asks for no data of its own.

### 7.88 against 7.91

7.88 is the last version before the engine. Five rounds of three runs, the two builds in turn, so that a busy
moment meets both; milliseconds, median and p95 of fifteen. The Action Center is closed.

| Step | 7.88 | 7.91 | Median |
|---|---|---|---|
| First load, 2,000 permits | 1,434 / 1,649 | 1,443 / 1,622 | +0.6% |
| Change of view | 315 / 369 | 324 / 372 | +2.9% |
| Search | 307 / 336 | 306 / 344 | -0.3% |
| Filter | 183 / 230 | 179 / 212 | -2.2% |
| Refresh one report | 654 / 821 | 662 / 729 | +1.2% |
| Refresh all | 624 / 727 | 614 / 811 | -1.6% |
| First load, 20 permits | 292 / 355 | 308 / 358 | +5.5% |
| Site Plan, 2,000 records: open | 1,897 / 2,078 | 1,877 / 2,188 | -1.1% |
| Site Plan: refresh its report | 1,307 / 1,567 | 1,390 / 1,629 | +6.4% |

The target of 5% on the first load is met with a normal day's data. With almost no data it is missed: about
16 ms, the larger program itself. An earlier run, all of 7.88 and then all of 7.91 while other work ran on the
same machine, gave larger differences in both directions (Site Plan open +45%, which did not repeat).
Memory in that run: 211 to 214 MB (main), 497 to 506 MB (47,000 issued permits), 657 to 648 MB (everything).
Page elements +47; requests unchanged.

### 7.91 against 7.92

The same method: five rounds of three runs, the builds in turn; milliseconds, median and p95 of fifteen.
2,000 permits, the Action Center closed. The release comparison found no difference in any other view, in eight situations.

| Step | 7.91 | 7.92 | Median |
|---|---|---|---|
| First load | 1,329 / 1,455 | 1,336 / 1,428 | +0.5% |
| Change of view | 298 / 349 | 294 / 365 | -1.3% |
| Search | 292 / 357 | 291 / 326 | -0.3% |
| Refresh one report | 633 / 688 | 622 / 731 | -1.7% |
| Refresh all | 588 / 659 | 588 / 672 | 0% |
| Memory, MB | 212 | 213 | +0.5% |

Requests are the same. The comparison with the last check takes as long as in 7.91 (1,500 permits 9 ms, 246 KB; 6,000 permits 45 ms, 980 KB).
