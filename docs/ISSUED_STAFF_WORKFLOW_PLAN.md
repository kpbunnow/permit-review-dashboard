# Staff workflow plan for Issued Permits

**Goal** — Staff can tell why a permit needs attention, which inspection matters, whether another is scheduled and how current the evidence is. They can follow the same permit through a refresh without losing their place or acting on another record.

**Priority** — Start with A to prove the data belongs to the correct permit. B and C improve how staff read and navigate the results. Only start D after parity is established. Run E on each change.

## Why these changes

[PR #293](https://github.com/kpbunnow/permit-review-dashboard/pull/293) met the five browser performance goals in two environments. Even so, search still took about 0.84 seconds in the independent 50,000-permit check. The benchmark checks totals for contacts and summaries. A swap between two records can preserve those totals. Prove ownership before trying more cache reuse.

In a synthetic 1536 × 780 browser, the first Issued row started about 403 pixels down. Only three full records were visible. Reset wrapped onto a line by itself. One permit had a green “Inspections” status while its latest inspection had failed. Both facts could be correct. The presentation made them easy to confuse.

## Implementation

Work in `kpbunnow/permit-review-dashboard`. Implement the following in order. Read AGENTS.md, docs/ROADMAP.md, docs/PERFORMANCE.md, DV3 in docs/DECISION_VERIFICATION.md and the current staff manual. Resolve GitHub main and open PRs first. Use the latest main in a clean branch. Preserve other work. Reuse existing functions, fixtures, scenarios and styles. Keep a short checkpoint after each phase with branch, SHA, tests, open risks and next task.

### A. Verify ownership across refreshes

Start with tools/perf_baseline.cjs, tools/scale_audit.cjs, src/js/57-reports.js, 59a-issued.js, 59b-issued-contacts.js, 59d-issued-inspections.js and tests/js/issued-performance.test.js.

1. Derive expected contacts, application contact, assigned staff, latest result and scheduled date **by permit** from synthetic inputs. Today the large benchmark checks their totals. Keep those checks and add membership checks outside the measured interval. Use a fixed date and unique synthetic markers. Compare normalized values after approved deduplication.
2. Make two neighboring permits share an address and a display name, with different IDs, emails and inspection notes. Swap their companion data without changing any counts. Demonstrate the new test fails for the intended reason. Restore the correct data. Exercise a permit missing one companion, a removed permit and a newly added permit. Test delayed, failed and recovered sources and a reply arriving after a newer refresh.
3. Cross the 4,999 / 5,000 / 5,001 row boundary both ways. Target records around rows 1,000 and 1,001 and one at the end. Expand details, choose a contact, filter, sort, refresh one source, refresh all, print and return. Compare warm state with a clean load of the same final data. Exercise representative transitions in Chromium and Edge. Keep most combinations in fast unit tests.
4. Assert the row, drawer, contact selection, generated draft model, Accela link and copied list each retain the intended identity. Mock external actions. When a record disappears, never transfer its selection to the row that takes its place. Treat an unreported inspection as unknown. Reproduce a confirmed product bug with a failing test before fixing it.

**Done when** a deliberate equal-count swap fails, restoration passes, and the refreshed and clean views agree on ordered IDs, counts and values. Report any unverified client behavior separately.

**Checkpoint A (7.37)** — Done offline; no product change was needed. `tools/issued_ownership.cjs` builds the three Issued answers with markers unique to each permit (emails, phones, Accela key, staff, inspection id and type) and two twins with the same address and names. It works out each permit's facts from the inputs and lists differences by permit and field.
- `tests/js/issued-ownership.test.js`: an equal-count swap of the twins' companion rows keeps every total and fails, naming only the twins; restored rows pass. It also covers a missing companion (unknown, never "nothing scheduled"), removed and added permits, a warm re-merge sequence equal to a clean merge, and the row, Full details, contact panel, email fields, Accela link and Copy list row of each twin.
- `tools/perf_baseline.cjs`: the 50,000-permit run now checks every permit's facts outside the timed interval. `BASELINE_MUTATE=swap` exchanges two permits' contact rows and fails on them alone.
- Browser scenario "IWF-A" (`tools/smoke/issuance.cjs`, Chromium and Edge in CI): 4,999 → 5,001 → 5,000 → 4,999 → 5,000 rows with the twins at rows 1,000 and 1,001. It opens Full details, ticks a contact and drafts an email (mocked), removes a permit while its window is open, delays the contacts answer, fails it and recovers it. It also filters, sorts, prints and copies the list, then compares the warm page with a clean load. Deliberately swapping the twins' contacts makes it fail at the first load.
- Not covered: a reply arriving after a *newer* refresh. The page runs one load at a time, so the controls cannot start a newer refresh while one is still waiting. The generic case is covered by "late replies cannot end a newer refresh" in `tools/smoke/sources.cjs`. Staff workstation behaviour is unverified.

### B. Explain the decision in each Issued row

Use the existing selectors and inspection facts in src/js/59a-issued.js, 59c-inspections.js and 59d-issued-inspections.js. Inspect the list renderer in 70-rendering.js, the drawer in 75-drawer.js and the current CSS. Cover All permits and all six Issued queues. Start with the Failed Inspection Needs Follow-up and Needs Next Inspection queues.

- Distinguish permit status from inspection outcome. Keep the real status, use a neutral style for workflow stages, and put the actual result in words next to its date and type. Reuse the established result mapping. Do not use green to imply a pass when the status simply says “Inspections.”
- Replace ambiguous Date and Days labels with the actual clock, such as “Issued” and “Days since issue”, where those fields use the issue date. Keep the current sort and queue definitions. Add a compact reason in the selected queue, such as “Failed 34 days ago · No inspection scheduled” or “Last completed 51 days ago · Next scheduled Dec 23”. Show a scheduled inspection even when the permit still belongs in Needs Next Inspection.
- Separate unknown, zero completed, scheduled with no date, failed and unavailable data. Never infer “None scheduled” from missing evidence. Keep source-age warnings visible. Treat age-based expiration queues as review prompts. Do not claim a legal expiration or advise closure from age alone.
- Use a shared presentation function for list and details. Reuse date and status helpers. Keep search text, copied facts, drafts, metrics and decision predicates stable. Avoid extra queries, a second threshold table or a large block of new text on every row. Do not add a new page or preview dialog.

**Done when** staff can identify the result and next scheduled work without opening details. Test thresholds at 30/31, 45/46 and 90/91 calendar days, month ends, scheduled and unscheduled failures, H03 fractional timestamps, missing summaries and mixed freshness. Pin unchanged IDs, queue membership and counts. Include before/after screenshots using synthetic records.

**Checkpoint B (7.35)** — Done offline. The row's inspection line, queue reasons, neutral stage pill, headings and Full details all read one model, `issuedInspectionFacts`. The comment text, search, Copy list, drafts and queue rules are unchanged. `tests/js/issued-workflow.test.js` pins the thresholds, month ends, H03 timestamps, unknown and unavailable summaries, and reason-equals-membership over 1,221 days. The browser scenario "7.35 (IWF-B)" is in `tools/smoke/issuance.cjs`. Staff acceptance is still open.

### C. Give staff more working space

Use the same fixtures and clock as tools/manual/capture.cjs. Reproduce the existing geometry before editing. Test at 1920 × 980, 1536 × 780 and 1280 × 660 CSS pixels. Also test zoom, both densities, light and dark themes and keyboard-only navigation.

- Keep search, Filters and Reset together. Remove the isolated Reset line and redundant whitespace. Try CSS layout and spacing changes first. Preserve active filters, source warnings, trial labels and easy access to Refresh, Copy list and Full details.
- Target at least four complete Issued rows at 1536 × 780 using the same default fixture and density, up from three. At 1280 × 660 aim for two complete Online Permits rows, up from one. Do not reduce body font size or cut off essential text. Allow long content to wrap.
- Add a Playwright check for visible, unobscured records and focus after applying or clearing filters. Check for horizontal page overflow, sticky controls hiding the selected record, and keyboard focus returning after the drawer closes. Check Building Code, Site Plan, Certificate of Occupancy and Inspections for layout regressions.

**Done when** screenshots and measurements demonstrate the improvement with no lost controls, clipped warnings or inaccessible rows. Update affected manual images and text.

**Checkpoint C (7.36)** — Done offline, CSS first, with one script change: the sticky bar's height becomes `scroll-padding-top` (`syncStickyOffset`, `D0-init.js`). Measured with the manual's fixtures and clock, first complete row top and complete rows (before → after):

| Window | Issued permits | Online Permits (At Permit Issuance) | Site Plan |
|---|---|---|---|
| 1920 × 980 | 358 px, 5 → 302 px, 6 | 425 px, 5 → 370 px, 6 | 344 px, 8 → 294 px, 9 |
| 1536 × 780 | 403 px, 3 → 346 px, **4** | 469 px, 3 → 415 px, 4 | 389 px, 5 → 338 px, 6 |
| 1280 × 660 | 403 px, 2 → 346 px, 2 | 469 px, 1 → 415 px, **2** | 389 px, 3 → 338 px, 3 |
| 1229 × 624 (125% zoom) | 504 px, 1 → 402 px, 2 | 515 px, 1 → 415 px, 2 | 435 px, 2 → 338 px, 3 |

No size got worse, from 390 px phones to 1920 px, and no page scrolls sideways. The browser scenarios "7.36 (IWF-C)" in `tools/smoke/screen.cjs` and `inspections.cjs` check the following at three sizes, both densities and both themes:

- controls stay together;
- records are visible and not covered;
- focus after search, Reset, Filters and Full details;
- Building Code, Issued, Site Plan, Certificate of Occupancy and Inspections.

The Shift+Tab check found the covered-record fault fixed here. Staff acceptance is still open.

### D. Optional search improvement

Profile typing, clearing and switching queues on 50,000 permits. Separate input delay, row matching, highlighting, style and layout. Trace the path through 36-record-facts.js, 80-filtering.js and 90-metrics.js. Make **one** narrow change if the profile supports it. Favor skipping unchanged work. Avoid a cross-refresh cache redesign in this phase.

Use the same benchmark for both builds, at least five runs each in alternating order, identical viewport, clock and hardware. Use BASELINE_HTML and BASELINE_VERSION for the previous page. Verify ordered results, counts, first visible record, deep and empty searches, rapid replacement, clearing, exact staff filtering and unchanged source requests. A word search for “Example Inspector 7” can match the digit in other fields. It is different from the exact staff filter.

**Done when** median search time falls at least 15% with no repeatable regression over 5% in open, filter, refresh, p95 or retained heap. Keep timing outside CI. If the gain is inconclusive, keep useful tests and report the bottleneck. Drop the speculative change.

**Checkpoint D, search speed (7.38)**: done offline; see `docs/PERFORMANCE.md` ("Issued search, 7.38"). The profile showed a third of each pass going on view membership and queue and staff filters that do not depend on the words. `termFreeRows` reuses them while only the words change. Medians of five alternating runs:
- clear: 472 → 378 ms (−20%);
- first search: 722 → 685 ms (−5%);
- no other step slower by more than 5%.

The 15% target is met for clearing and later typing, not for the first search after opening. That search is bound by building the search text once, and by drawing and highlighting about 1,000 newly matching rows. The browser scenario "IWF-D" checks the lists through fast typing, staff and queue changes and a refresh.

**Search across all views (7.39)**: an opt-in **All views** box beside the search, added at the maintainer's request. It lists every loaded record with all the words and the views that show it, each a button that opens that view on that record. It is off on every load, never saved, cleared by Reset, and loads nothing until **Load and search them** is selected; it names every view it did not search, and why. It reads each view's own membership test with no other filter, over the records (not the drawn rows, which belong to one family of views). The browser scenario "all views search" checks that each listed view shows the record and each unlisted one does not. Staff should confirm in the pilot that it answers "where is this permit?".

### E. Verify and hand off

- Use synthetic fixtures, mocked actions and loopback only. No live SQL, SSRS, Accela, mail delivery, city records, credentials or deployment. Preserve the dependency-free runtime, single built HTML, read-only queries, personal tracking, one-year Site Plan window and explicit Accela preferences. Keep staff and DBA acceptance separate.
- Follow all AGENTS.md commands. Rebuild the HTML, run Python 3.14, Node, inline JS, pyflakes, manifest, manual and packaging checks. Run `python tools/decision_replay.py --seed 34 --browser`, relevant browser smoke tests, `python tools/stress_limits.py` and `node tools/compare_releases.cjs OLD.html Permit_Review_Dashboard.html`. Review every screen difference. Do not update expected results simply to turn a test green.
- Keep focused PRs. Update the version, changelog, roadmap and manual as appropriate. Recheck main and the exact PR head. Merge only with passing Windows, Ubuntu, Edge and browser checks on that head.
- Return a short report with tested revisions, PR links, measured before/after results, remaining risks, rollback and a three-step city workstation check. Do not mark staff acceptance complete from synthetic testing.
