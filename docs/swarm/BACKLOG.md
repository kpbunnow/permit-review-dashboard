# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). As of December 23, 2026, `main` at 7.51
(`4fd0bb8`).

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

| Task | Owner / reviewer | Level | State | Reservation |
|---|---|---|---|---|
| TRIAL-85-P, the same remark on a removed person in every view | P / G | 4 | ready, paused by the maintainer; `claude/lane-p-5` | the contact files and `57-reports.js` |
| TRIAL-55-L, a record whose only open task is set aside | S / G | 4 | ready, paused by the maintainer; `claude/lane-s-4` | `75-drawer.js`, `36-record-facts.js`, `56-land-use.js`, `landuse.cjs` |

### TRIAL-85-P

After a first opening whose list failed and was retried alone, a person removed in Accela carries "cannot be confirmed" in that view, but not in the other view or in Building Code, until a full refresh (V, 7.51).

- No task dependencies.
- Done when the same remark stands wherever the person is offered, no remark is added where the contacts are current, and no recipient of another permit appears in any event order; version.

### TRIAL-55-L

D-68. Only for a record listed without a task to show. Under Reviews: "No review in progress. <task> is still open in Accela, marked <status>." The age's hover text: "(the open task is marked <status>)", the days unchanged. The totals stay.

- No task dependencies.
- Done when both sentences name the record's real task and status, every other record reads as before, and the wording for several open tasks is proposed to the maintainer; screenshots; version.

### Small ones, taken with other work in the same files
- TRIAL-60-S: the Windows half of the timing work. #337 prints the 25 slowest Python tests and Edge times per area; decide on ten runs whether two Windows test groups are worth it

## Then

Every row is **proposed**. The coordinator takes the most valuable one next, not the first.

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-31-G | G / P, I | D-06 and D-07: one empty layout with Reset filters; one Full details button; sentence case | none | Every view compared; manual text and pictures updated; screenshots; version |
| TRIAL-38-S | S / L | D-20: workflow order in `LAND_USE_SQL` | a free writer slot | Case O03 shows the same task live and from the copy; SQL audit and manifest pass; version; city-PC run before release |
| TRIAL-39-P | P / O | D-22: a completed inspection with no date | none | Cases for failed, passed, scheduled and dated ones; every other permit's queues unchanged; manual; screenshots; version |
| TRIAL-42-P | P / S | D-30: no estimated start for a reopened certificate task | none | The November example written first; tasks never completed before keep their estimate; how such rows sort and what Copy list shows is stated; screenshots; version; city-PC run if the query changes |
| TRIAL-40-I | I / P | D-11: the cleared-order line, with Needs attention ticked; designed | none | Shown only when an order was cleared, with the right count; screenshots; version |
| TRIAL-52-I (cases on `claude/lane-i-cancelled`) | I / P, S | D-39: a cancelled or rescheduled inspection stays on the day's board, says so, and has no projected time. The route query leaves out Rescheduled ones, and cancelled ones with no result and no order, so it must return them. No Access, Not Ready and the like are results, not cancellations | D-50 answered: skip | Both boards, counts, Copy list and print; status rule, never the disposition; source contract and manifest; screenshots; version; city-PC run of the query |
| TRIAL-53-P | P / O | Certificate cases that nothing covers (O, reviewing #328): a later Final with the lower number, for the permit and for a linked trade permit, which decides Ready to issue; Fire by date and its tie-breaks; the latest, not the earliest, Permit Issuance; the task's status-text tie-break. Tests only | none | Each fault put into the query on purpose fails a case |
| TRIAL-86-G | G / P | An age's hover text says "Permit Ready To Issue"; the card is "At Permit Issuance" (`80-filtering.js`) (P, 7.51) | with other work in that file | Hover text and card agree; version |
| TRIAL-88-S | S / P | Quadratic work planted in the main report failed the growth check in only 4 of 8 runs (V, 7.51): real paths have too much linear work beside it at the sizes tested | none | The same fault fails every one of 20 runs, quiet and busy; no false failure in 20; total time of the tests about the same |
| TRIAL-46-G | G / P | A wide table in a section below the contacts cannot be reached by keyboard to scroll it (P, reviewing #310; by reading only, older than 7.47) | none | Reproduced first; then reachable in both Tab directions, with focus still kept in the window; version |
| TRIAL-44-S | S / G | The comment in `launch_app.py` that any `print()` would crash without a console is inaccurate: `print()` does nothing then, a direct write fails | the next release that changes `launch_app.py` | Comment corrected; no behaviour change |
| TRIAL-41-S | S / G | The low findings on the names test (G and V, #315); first the continued name that can fall back to an unrelated one | none | Each finding reproduced, then caught or stated as a limit |
| TRIAL-14-S | S / P | Stale case counts; add `HISTORY_TRACKS` and function names to the policies list in ADDING_A_VIEW | none | The documentation name check covers the named functions |
| TRIAL-16-G | G / P | Do the queue buttons also run number and name together for screen readers? | none | Shown in the accessibility tree; fixed if so; ships, so needs a version |
| TRIAL-17-P | P / O | A Zoning letter in both the task list and the issuance answer would be listed nowhere (`58-tasks.js`) | none | Confirmed or refuted with a synthetic case; no rule change |
| TRIAL-51-S | S / G | V's gaps on #321: the no-console test does not run `Permit_Dashboard.pyw`, whose code comes before the guard; the CI lint step could be switched off without a test failing | none | A write added before `import launch_app` fails a test; so does `continue-on-error` or `if: false` on the lint step |
| TRIAL-25-S | S / G | Make `tools/check-dashboard.sh` faster without losing a failure | none | Every injected failure still gives a non-zero exit; same counts; timing tests alone |
| TRIAL-26-O | O / P | DV1 covers the views the Online Permits scope suite checks, but does not count it: with the Zoning exclusion removed, `--phase DV1` still passes (found reviewing #312) | none | The same fault fails the DV1 replay |
| TRIAL-27-S | S / P | The decision replay hides skips: DV3's one counted test in `test_active_workflow_database.py` runs only on Windows, so elsewhere the stage says ok without running it. Print each stage's skips and reasons, and have the guard test read `perturbations` too (found reviewing #312; V found it too) | TRIAL-14-S | A skipped counted test is named in the output; an uncounted perturbation suite fails the guard. A browser scenario the register names, but the replay would never run, also fails |
| TRIAL-68-O | O / P | Some browser scenarios wait for Refresh after opening a view, which that never disables: the first DV8 contact scenario, D-13, DV2 and "Queue list" | none | They wait for the answers themselves; the first DV8 scenario also answers the inspection summary |
| TRIAL-71-P | P / G | The comment on `listsWithoutTask` does not say that the function itself must decide whether a record is open; the "filters" row of `docs/ADDING_A_VIEW.md` names neither it nor `hideOverdue` | none | Both say so |
| TRIAL-74-G | G / P | Each DV8 contact case shown on screen in Certificate of Occupancy; three faults are caught only in the data today | none | Fails with addresses swapped in that view |
| TRIAL-80-P | P / G | A review view does not wait for a Refresh's one redraw (`57-reports.js`): with Issued permits' contacts slow, Refresh in Building Code draws the list twice and hides "Refreshing" early. No wrong data (G, #345) | none | One redraw in that sequence; the contact cases of #345 unchanged; ships, so needs a version |
| TRIAL-81-O | O / P | Rows of the same age can swap places after a refresh or a change of view (V, #342; older than 7.50) | none | A stated tie-break, the same after every redraw; the maintainer sees the rule first |
| TRIAL-82-S | S / G | `tools/evidence.py pr` does not say which of `main`'s failures a pull request replaces (V, #339) | none | It names them |
| TRIAL-83-O | O / G | V's low findings on #344: "Still loading" when Issued permits failed and only its inspection summary still loads; the balance button's name for screen readers is only the amount; a press while a copy button shrinks after its message does nothing; two planted faults no scenario caught (`listStillLoading` without its row check, `legacyCopy` without its focus guard) | none | Each reproduced, then fixed or stated as a limit; both faults caught; visible parts shown to the maintainer; version |
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |

## Waiting for the maintainer

- **City acceptance of 7.48 to 7.52** and their installation: the maintainer's, not inferred from any check here.
- **Look at what was decided for you on the night of December 22** (D-59): the Inspections pictures in #343; "Still loading" and "Could not copy" in #344; "–" for a number that could not be loaded, also for a zero after a failed refresh (#347); the messages about contacts that were not loaded (#348).

## City PC checks

- 7.52: `python tools/sql_dev.py check issued_inspections --live` (commands in #356), then compare Failed Inspection Needs Follow-up with Accela. Before staff get the version.
- 7.52: a real permit at Permit Issuance with Zoning Not Required and no Plan Review: how does the city's report write a review that does not exist (#355)?
- Site Plan counts (#311): run `python serve_dashboard.py --diagnose --database`. `db_site_plan` and `db_site_plan_live` should be close; the first jumps once.
- How often Accela clears a stop's route order when a result is entered (D-08, D-10, D-11).
- Which Historic landmark codes are in use (D-47).
- The 7.46 certificate checks listed in the [review](../reviews/SWARM_REVIEW_7_46.md).
- 7.49: copy some text, select a permit number in the desktop app; Accela opens and the text still pastes.
- 7.50: when **Additional Info Required** is saved again on a record, does Accela give the record status a new date? The new age in Needs Information depends on it (D-26).
- 7.50: **Copy list**, **Copy Permit Number** and an address in the desktop app, then paste; also with a dialog open.
