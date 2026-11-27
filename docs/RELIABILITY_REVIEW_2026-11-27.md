# Reliability and performance review — 2026-11-27 (5.55)

Scope: offline development tests using generated/synthetic records only. No
city SQL, SSRS, Accela, mail or shared communication service was contacted.
The live Land Use 30-day window was retained.

## Findings and corrections

1. A stale window could overwrite another window's personal tracking. Saves
   now merge independent record edits against a baseline; competing edits or
   deletion/edit conflicts on the same record are refused with a visible
   warning. Form-specific baselines protect edits even after a background
   merge has refreshed the in-memory baseline. Web Locks serialize production
   writes across supported browser windows. Without Web Locks, optimistic
   merge checks still apply, but use one editing window because the browser
   cannot guarantee atomic cross-window saves on that origin.
2. Observation snapshots shared the same storage item with personal notes.
   They now use an optional history item. A quota/history failure still allows
   personal tracking to save, with a warning that history/acknowledgments are
   only in this window. If personal storage fails, no success is claimed.
3. Unsupported/corrupt personal storage could be replaced by a background
   save. Unsupported versions and damaged records now block overwriting.
   Existing version-1 inline history migrates on the next successful save;
   personal backups remain version 1. Rollback retains personal records, but
   older versions do not read the separate history item.
4. Change observation ran before rendering completed. It now runs only after
   the combined report successfully renders. A rejected render does not
   advance history. Existing partial-source and file-loading rules remain.
5. Task projections, LM readiness and quality checks were recomputed many
   times per render. Immutable per-report task/quality caches are invalidated
   by new report objects; age-sensitive task entries also expire each day.
   Searching the department list no longer redraws the unrelated work panel.
6. Large reports forced layout/paint of distant rows. At 1,000+ records,
   supported browsers defer offscreen row layout using content-visibility.
   Every record remains in the DOM/model, filters, counts, search and metrics;
   print is not deferred. This is not pagination or a guarantee of instant
   10,000-record loading.
7. Work-panel redraws could lose keyboard focus after acknowledgments and
   other actions. Focus now returns to the corresponding control or the work
   heading if the original control disappears. Keyboard tabs/arrows, detail
   return focus and a 960×480 viewport approximating 200% Full HD zoom are
   covered by offline browser checks. Real screen-reader/Windows DPI testing
   remains part of the staff pilot.

## Reproducible performance test

Install the locked development browser tools as described in README. Run:

```sh
NODE_PATH=tools/browser/node_modules node tools/performance_audit.cjs
```

On Linux with a system Chromium, set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.
AUDIT_SIZES optionally selects counts, e.g. `500,2000,10000`. All requests are
intercepted on an artificial audit.test origin. Results are JSON lines.

Each size contains approximately two-thirds Building records and one-third
Land Use records, with three agency children per LM parent. Land Use open
dates deliberately precede 2026; the benchmark asserts every generated
record loads and exactly floor(N/3) LM parents qualify for readiness. It
measures initial load, a broad search, full-detail open/close and work/team
navigation. The DOM count is also reported so remaining growth is visible.

Indicative single-run Linux Chromium measurements (milliseconds):

| Records | Load before / after | Search before / after | Detail before / after | Work/team before / after |
|---|---:|---:|---:|---:|
| 500 | 1426 / 1642 | 242 / 238 | 223 / 217 | 392 / 179 |
| 2,000 | 4979 / 2233 | 584 / 273 | 611 / 263 | 1141 / 213 |
| 10,000 | 21198 / 9316 | 1596 / 771 | 3354 / 1102 | 6846 / 838 |

These runs are directional, not statistical or staff-machine guarantees.
Small-case variation increased load time; the material benefit appears at
larger sizes. The 10,000-record case still creates roughly 427,000 DOM nodes
and takes several seconds to load. True incremental rendering would require
moving remaining DOM-based metrics/filter dependencies into model selectors;
that is a separate architectural project if real report sizes justify it.

## Broader Land Use coverage preparation

The synthetic suite confirms older records, multiple task types, completed
children and reopened tasks can be ingested without a frontend date cutoff.
Seeded permutations cover reordered duplicates and latest same-day workflow
timestamps. This validates the frontend, not the live database query cost.

Before authorizing wider live coverage, the report/database owner should:

- Compare the existing query with a read-only candidate without the 30-day
  predicate on an approved test system; collect row counts, execution plan,
  logical reads and elapsed time. Review suitable indexes using the actual
  plan and database-owner guidance, rather than guessing schema changes.
- Confirm account permissions, report timeout budgets and full direct-child
  coverage for active LM parents, including inactive unfinished children.
- Reconcile sampled assignments/status/flags with Accela and check closed
  record handling. Evaluate unknown statuses using the Data checks queue.
- Change SQL fallback and published report coverage together after approval,
  update all 30-day UI/help qualifications, repeat measured load tests and
  record city-machine acceptance. Never remove the window merely to benchmark.

## Staff pilot handoff

Use STAFF_PILOT.md. The pilot is prepared, not run: staff/city-machine access
is required. Add two-window independent/conflicting edits, history warnings,
keyboard focus after acknowledgment, 200% zoom and realistic report load times
to the results sheet. Do not deliberately fill staff storage or disrupt their
network; quota, corrupt-data and outage cases are tested with mocks.

If optional history already occupies the origin-wide quota, a quota-limited
personal save removes that replaceable history and retries the personal record
write. In-window history is retained and its persistence warning is shown.
If the personal retry also fails, restoration of the previous optional history
is attempted; no personal-save confirmation is issued.
