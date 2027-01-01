# PERF1 proposal: the full Assignments list (December 10, 2026)

**Decided the same day; see [Decision](#decision-december-10-2026) at the end.**
The proposal below is kept as written. Each option needed the
maintainer's choice first (roadmap [PERF1](../plans/ROADMAP_ITEMS.md#perf1--scalable-assignments-and-lists)).
The earlier keep-all ground rule below is historical and was superseded by
the December 10 decision. Within the newly approved four-task scope, preserve
all eligible assignments, with no age cutoff or silent truncation.

## What was measured

**City (2026-12-09, maintainer's run):** 244,165 open tasks, a 62.7 MB answer,
78 s on the server (query, PowerShell, XML), 4.4 s to parse in the page.

**Synthetic, full size (`tools/scale_audit.cjs`, 6.24; details in
[PERFORMANCE.md](../PERFORMANCE.md#full-size-assignments-audit-december-10-2026-623--624)):**
244,000 tasks over 100,000 records, leaving 44,012 records listed. On the
development container:

| Step | Time | Note |
|---|---:|---|
| Parse the Assignments answer | 4.2 s | matches the city's 4.4 s |
| Draw every row | 4.7 s | 1.14 million page elements, about 26 per row |
| First load, all reports | 11.7 s | plus the server's 78 s at the city |
| Switch to Other reviews | 5.7 s | browser layout of 44,012 shown rows |
| Search / clear in Other reviews | 2.4 / 3.4 s | the dashboard's own filtering is about 0.15 s |
| Open My work & team (first time) | 12.0 s | loads remaining reports, then redraws |
| **Refresh data** | **37.9 s** | **about four full redraws** (below) |

Two findings beyond raw size:

1. **Refresh redraws the list once per report.** Each report that comes back
   repaints every row (`paintAvailableReports` → `presentLoadedData`). On the
   first load the small reports arrive while the list is still small. On a
   refresh, the 44,000-row list is already there, so the main report, Historic
   and Issued each redraw it before Assignments returns and draws it again.
2. **Change tracking is off at full size.** Above 20,000 tasks
   (`CONFIG.WORK.MAX_SNAPSHOT_TASKS`) My work stops updating "what changed"
   and says so ("Report exceeds personal history capacity…"). At 244,000 tasks
   it never updates.

## Options

Each option is independent. The "staff would notice" column is why none of
them was done without asking.

| | Option | Expected effect | Staff would notice | Size and risk |
|---|---|---|---|---|
| A | **One redraw per refresh.** While Assignments is on screen and still being refreshed, keep the fast reports' new data until it returns, then draw once. A "Refreshing…" note shows meanwhile. | Refresh about 38 s → about 12 s (synthetic). At the city, the page stays usable during the 78 s wait instead of freezing three times. | Fresh main/Historic data appears together with Assignments, up to about 80 s later at the city, instead of first. | Small; touches the load sequence (well covered by smoke tests). |
| B | **Draw rows in stages.** Draw the first few hundred rows of the open view, then the rest as the list is scrolled. Counts stay exact ("44,012 records"); search and filters work on the data, not the drawn rows. | First draw about 4.7 s → under 0.5 s; view switch and search under a second. | Rows below the fold appear as you scroll. Print needs a "Print all N rows" step. Ctrl+F only finds drawn rows. | Large: filters, counts and search now read the drawn rows' attributes and must move to the data model. Golden, smoke and print tests change. |
| C | **Split Assignments in two.** At start, a small fixed query returns current assignees only for records already listed (Building Code, Zoning, Historic). The full list loads when Other reviews or My work's cleanup lists are opened, with an honest "Loading all 244,000 tasks…" state. | Building Code and Zoning no longer wait on 78 s / 63 MB at start. | Other reviews and My work's full lists take their time when first opened, not at start. | Medium. A new fixed query (DBA review, probes, contract) and a change to the scope of what loads first: **needs your approval** (query scope is held). |
| D | **Show the last answer first.** The server keeps the last Assignments answer and returns it at launch marked "as of HH:MM", then refreshes it in the background. | First screen in seconds instead of after 78 s. | Data shows its age until the refresh lands. | Medium; the freshness labels already exist. Needs a decision on how old is acceptable to show. |
| E | **Bounded change tracking.** Track changes only for the signed-in person's tasks and their tracked records, not all 244,000. | "What changed" works again at full size. | My work's change list covers your work only (today it is off). | Small to medium; storage format migration with tests. |
| F | **DBA review of the Assignments query.** Plan, waits and indexes for the 78 s. | Unknown until measured; often the largest single gain. | Nothing. | Needs the DBA; no code until there is evidence. |

## Recommendation

1. **A now**, if a "Refreshing…" note and slightly later fresh data are
   acceptable. It is the cheapest large gain, and Refresh is what staff use
   all day.
2. **F in parallel**: ask the DBA, since the server's 78 s dwarfs everything in
   the page.
3. **C next**: it changes the start-up experience most, but it is a query
   scope change and needs your go-ahead and a DBA check.
4. **E** with or after C, since both scope tasks to a person.
5. **B last**, only if 1–4 leave the page too slow. It is the most work and
   the most behaviour change.

D is optional and overlaps with C.

## Questions for the maintainer

- A: is it acceptable that fresh main/Historic data waits for Assignments
  during a refresh, with a visible "Refreshing…" note?
- C: may the first load use a smaller fixed query (current assignees for
  listed records), with the full task list loading when its views open?
- D: if used, how old may a shown answer be before it is marked or refused?
- E: should change tracking cover only the signed-in person's work?

## Decision (December 10, 2026)

- **A (one redraw per refresh, with a "Refreshing…" note) and E (change
  tracking only for the signed-in person): approved.**
- **The Other reviews view is removed (6.26).** The maintainer judged its
  usefulness not worth the load. Assignments now reads only Plan Review,
  Zoning Review, Landmark Review and Local Historic Review, the tasks whose
  current assignee the other views show. This satisfies C without a second
  query, and the "keep every active task" ground rule above no longer
  applies.
- **Earlier hold (superseded by the implementation direction below).** With the task list down to
  two or so tasks per listed permit, the synthetic audit at today's size
  (1,000 permits) loads in 1.6 s and refreshes in 5.2 s, and change tracking
  works again (it stops above 20,000 tasks). If Refresh or My work is still
  slow on the city PC, A and E are implemented as approved, each in its own
  release. Numbers: [PERFORMANCE.md](../PERFORMANCE.md#after-626-main-report-scale-december-10-2026).
- **A and E implemented in 6.29** at the maintainer's direction (December 10,
  "pick up the development work … then PERF1"), without waiting for the city
  re-measure. Synthetic refresh probe (each report delayed 0.3–1.2 s): one
  redraw instead of three; 1,000 permits 1.74 s with 273 ms of redraw (was
  1.65 s / 666 ms); 5,000 permits 3.3 s / 1.34 s (was 5.3 s / 3.3 s). The city
  re-measure is still wanted to confirm the Assignments query time.
- B (staged drawing) and D (cached answers) are not needed at this size.
- F (DBA review of the query) is optional now.
