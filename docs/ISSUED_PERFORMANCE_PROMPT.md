# Build prompt for faster Issued Permits

Work in `kpbunnow/permit-review-dashboard`. Reduce the median wait by **at least 20% each** for opening Issued Permits, filtering by Next Inspection, searching, refreshing inspection summaries and refreshing all three Issued sources. Implement, test and review the improvements. Keep every permit reachable and preserve every decision.

## 1. Establish a fair comparison

Resolve current GitHub main and recent PRs, preserve concurrent work and record the base SHA. Read AGENTS.md, docs/ARCHITECTURE.md, docs/PERFORMANCE.md, docs/ROADMAP.md and DV3 in docs/DECISION_VERIFICATION.md. Use one version of the benchmark for both builds.

The investigation on 7.31 used five fresh Chromium 156 contexts on Linux with three CPUs, Node 24 and a 1600 × 900 viewport. The synthetic workload has 50,000 permits, 150,000 contacts and 50,000 inspection summaries representing 100,000 completed inspections. These figures illustrate the target. Establish a fresh paired baseline on the machine doing the work.

| Operation | Median ms | p95 ms | Example target ms |
|---|---:|---:|---:|
| issued_open | 7,956 | 8,189 | 6,364 |
| issued_filter | 1,142 | 1,318 | 913 |
| issued_search | 1,148 | 1,258 | 918 |
| issued_refresh_one | 6,198 | 6,995 | 4,958 |
| issued_refresh_all | 9,957 | 10,210 | 7,965 |

Use the repository's development Playwright setup. From the checkout root in Bash, set BASE_SHA to the recorded revision and run

```bash
out=$(mktemp -d)
git show "${BASE_SHA}:Permit_Review_Dashboard.html" > "$out/base.html"
python tools/build_dashboard.py
BASELINE_HTML="$out/base.html" BASELINE_OUT="$out/base.json" BASELINE_RUNS=5 node tools/perf_baseline.cjs issued
BASELINE_OUT="$out/candidate.json" BASELINE_RUNS=5 node tools/perf_baseline.cjs issued
```

Repeat in reverse order with separate filenames. Match browser, viewport, data, clock, network simulation and idle conditions. Report both sets, pooled medians, p95, heap, DOM nodes, requests and run counts. Compute each reduction as `100 × (base − candidate) / base`. Require candidate median ≤ 0.80 × base for each of the five operations. Investigate inconsistent sets. Loopback measures browser performance. City SQL and end-to-end staff timing require separate evidence.

## 2. Prove the benchmark measures completed work

- Extend tools/perf_baseline.cjs to verify the full ordered result against independent fixture expectations. Check queue totals, missing summaries and companion counts. Include a deep match, no matches, clearing search and the existing “Example Inspector 7” search. Search matches words anywhere in the record. In a 7.32 spot check this returned 25,829 matches, including records with a 7 outside the inspector name. Check exact assignment separately (2,000 permits). Derive expected IDs from the fixed inputs and published search rules instead of hard-coding that observed count. Change one synthetic fact to show the assertions catch it.
- Time from user input through correct totals, usable visible rows and settled sources. Include debounce and the last required update. Also report time to the first usable row. Run expensive full-set assertions outside the timed interval. For a virtual list verify full membership from the list model and scroll to check rendered samples at the start, middle and end.
- Profile XML parsing, merging, derived facts, filtering, rendering and layout separately. Count scans, DOM mutations and requests. Identify the dominant cost before selecting a fix.

## 3. Implement the smallest measured improvements

1. Inspect combineReports in src/js/57-reports.js and renderAll in 70-rendering.js. If recomputation dominates, reuse unchanged permit facts across companion refreshes. Key by stable permit identity and source generation. Invalidate on changes, removal, date rollover, lost sources and recovery. Reject late replies.
2. Inspect filterRecords in 80-filtering.js and the existing recordSearchText cache in 36-record-facts.js. Compute ordered matches and counts once from the data. Avoid reading or toggling every DOM row on each keystroke. Keep one definition of each decision and search rule.
3. Profile renderRecordList in 70-rendering.js. If placeholder creation or layout dominates, render a bounded range with overscan and reuse unchanged rows. Preserve variable heights, scroll position, keyboard and screen reader access, expanded details, focus, saved views, selection and print/export scope. Check browser Find behavior before adopting a virtual list. Staff must be able to reach an offscreen record directly.
4. Re-measure after each change. Keep measured improvements. Avoid unbounded caches, smaller payloads, hidden truncation, extra requests, skipped validation, delayed work after timing ends or weaker readiness rules.

## 4. Prove parity and deliver

- Exercise all seven Issued views. Check contacts, notes, draft fields, links, same-second H03 history, large-ID ties, counts, stale companions, partial loads, rapid typing, late replies and recovery. Test updates and removals deep in the list and repeated open/close cycles. A recycled row must never act on another permit.
- Use the combined, main, Site Plan and certificate workloads as controls. Check view switching and clearing search. Resolve repeatable regressions over 5% in control medians, target p95 or retained heap. Verify memory stabilizes. Keep deterministic growth limits in CI and hardware timings in the performance report.
- Follow AGENTS.md for the build, generated HTML, Python, JavaScript, lint, manifest, manual, packaging and browser checks. Run `python tools/decision_replay.py --seed 27 --browser`, `python tools/stress_limits.py` and `node tools/compare_releases.cjs "$out/base.html" Permit_Review_Dashboard.html "$out/parity.json"`. Explain every difference. Add regression tests for the bottleneck and any defect.
- Preserve loopback-only service, fixed read-only queries, single HTML distribution, personal tracking and no new runtime dependencies. Use synthetic data only. Never contact city services, send email or deploy. Leave business rules and city acceptance status unchanged.
- Update docs/PERFORMANCE.md and the roadmap with revisions, aggregate results, acceptance gaps and rollback steps. Bump the runtime and changelog for staff-visible changes. Push focused PRs and merge only after exact-head Windows, Ubuntu, Edge and browser checks pass and the base is current. Report any missed goal and the next measured bottleneck. Claim success only when all five targets and parity checks pass.
