# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). As of December 23, 2026, `main` at 7.53
(`32b17c3`).

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

One package for staff before Monday, December 28 (D-72). Until then finished items go to
`main` one by one. Staff do not get 7.53 (V: hold; repairs in #362).

| Task | Owner / reviewer | Level | State | Reservation |
|---|---|---|---|---|
| TRIAL-92-O (QC1), checks from the SQL answer to the screen | P / S, O | 4 | active, `claude/lane-p-7` | tests; the email date fields |
| TRIAL-38-S, workflow order in `LAND_USE_SQL` (D-20) | S / L | 4 | active, `claude/lane-s-12` | `LAND_USE_SQL` |
| TRIAL-91-G (FD1), Full details with one reading order | G / P, O, L | 4 | active | `75-drawer.js`, the detail sections, styles |
| TRIAL-98-C, the third batch of 7.54 (#369 to #372, then TRIAL-91-G) | coordinator / one reviewer each | 4 | review | what those change |

### TRIAL-92-O

QC1 in the [priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md): checks that catch a date or a contact lost between the SQL answer and the screen, found by staff in 7.52.

- No task dependencies.
- Done when each projection dropped, contacts swapped, or a due date used as a start fails the right test. It also repairs {filed}, which gave a Zoning letter's earliest task date.

### TRIAL-38-S

D-20: the copy of the Land Use report's query returns the workflow order too.

- No task dependencies.
- Done when case O03 shows the same task live and from the copy; SQL audit and manifest pass; version; city-PC run before release.

### TRIAL-91-G

FD1 in the priorities.

- No task dependencies.
- Done when every fact, link, warning and recipient of the old window is in the new one, by a permanent test; pictures; manual; version.

### Small ones, taken with other work in the same files
- TRIAL-60-S: the Windows half of the timing work. #337 prints the 25 slowest Python tests and Edge times per area; decide on ten runs whether two Windows test groups are worth it

## Then

Every row is **proposed**. The order is the maintainer's of December 23, 2026
([priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md), which also holds the full text of FD1, QC1 and SL1 to SL3): take
the groups from the top, and within one the first that nothing blocks.

### P0, evidence

Finished with #371; TRIAL-92-O is under Now.

### P0, field decisions

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-101-I | I / P | A time entered for a cancelled inspection in the same minute as a real result elsewhere keeps later stops from following the real one (#367). Rare; it only delays the update | none | Decided with a hand-worked case; training still leaves cancelled ones out |
| TRIAL-99-P | P / O | Two date gaps that need a count on a city PC first (counts in #365 and #366): a dated approval beside a failure with no date, which no queue shows; a certificate task reopened in place, which looks like a new one and keeps its estimate | the counts | Built only if Accela holds such records |

### P1, what staff use daily

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-31-G | G / P, I | D-06 and D-07: one empty layout with Reset filters; one Full details button; sentence case | none | Every view compared; manual text and pictures updated; screenshots; version |
| TRIAL-46-G | G / P | A wide table in a section below the contacts cannot be reached by keyboard to scroll it (P, reviewing #310; by reading only, older than 7.47) | none | Reproduced first; then reachable in both Tab directions, with focus still kept in the window; version |
| TRIAL-102-G | G / P | The assignment date is read for issuance, Intake and Site Plan tasks but never shown (P, tracing the fields for QC1) | TRIAL-91-G | "since <date>" beside the assignee in Full details; pictures; version |
| TRIAL-16-G | G / P | Do the queue buttons also run number and name together for screen readers? | none | Shown in the accessibility tree; fixed if so; ships, so needs a version |
| TRIAL-86-G | G / P | An age's hover text says "Permit Ready To Issue"; the card is "At Permit Issuance" (`80-filtering.js`) (P, 7.51) | with other work in that file | Hover text and card agree; version |
| TRIAL-83-O | O / G | V's low findings on #344: "Still loading" when Issued permits failed and only its inspection summary still loads; the balance button's name for screen readers is only the amount; a press while a copy button shrinks after its message does nothing; two planted faults no scenario caught (`listStillLoading` without its row check, `legacyCopy` without its focus guard) | none | Each reproduced, then fixed or stated as a limit; both faults caught; visible parts shown to the maintainer; version |

### P1, Site Plan Review

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-95-L (SL2) | L / S, O | Location matching tested without showing staff anything | TRIAL-94-S | As SL2 in the review: no false high-confidence match; staff judge at least 30 pairs |
| TRIAL-96-G (SL3) | G / L, P | The Building Code approval filter and the notice in Site Plan Review | TRIAL-95-L, TRIAL-91-G | As SL3 in the review; look approved; version |

### P1, quality and continuity

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-81-O | O / P | Rows of the same age can swap places after a refresh or a change of view (V, #342; older than 7.50) | none | A stated tie-break, the same after every redraw; the maintainer sees the rule first |
| TRIAL-80-P | P / G | A review view does not wait for a Refresh's one redraw (`57-reports.js`): with Issued permits' contacts slow, Refresh in Building Code draws the list twice and hides "Refreshing" early. No wrong data (G, #345) | none | One redraw in that sequence; the contact cases of #345 unchanged; ships, so needs a version |
| TRIAL-40-I | I / P | D-11: the cleared-order line, with Needs attention ticked; designed | none | Shown only when an order was cleared, with the right count; screenshots; version |

### P2, verification and reliability

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-88-S | S / P | Quadratic work planted in the main report failed the growth check in only 4 of 8 runs (V, 7.51): real paths have too much linear work beside it at the sizes tested | none | The same fault fails every one of 20 runs, quiet and busy; no false failure in 20; total time of the tests about the same |
| TRIAL-41-S | S / G | The low findings on the names test (G and V, #315); first the continued name that can fall back to an unrelated one | none | Each finding reproduced, then caught or stated as a limit |
| TRIAL-51-S | S / G | V's gaps on #321: the no-console test does not run `Permit_Dashboard.pyw`, whose code comes before the guard; the CI lint step could be switched off without a test failing | none | A write added before `import launch_app` fails a test; so does `continue-on-error` or `if: false` on the lint step |
| TRIAL-82-S | S / G | `tools/evidence.py pr` does not say which of `main`'s failures a pull request replaces (V, #339) | none | It names them |
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |

### P3, with nearby work

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-25-S | S / G | Make `tools/check-dashboard.sh` faster without losing a failure | none | Every injected failure still gives a non-zero exit; same counts; timing tests alone |
| TRIAL-14-S | S / P | Stale case counts; add `HISTORY_TRACKS` and function names to the policies list in ADDING_A_VIEW | none | The documentation name check covers the named functions |
| TRIAL-71-P | P / G | The comment on `listsWithoutTask` does not say that the function itself must decide whether a record is open; the "filters" row of `docs/ADDING_A_VIEW.md` names neither it nor `hideOverdue` | none | Both say so |
| TRIAL-44-S | S / G | The comment in `launch_app.py` that any `print()` would crash without a console is inaccurate: `print()` does nothing then, a direct write fails | the next release that changes `launch_app.py` | Comment corrected; no behaviour change |

## Waiting for the maintainer

- **City acceptance of 7.48 to 7.53** and their installation: the maintainer's, not inferred from any check here.
- **Look at what was decided for you on the night of December 22** (D-59): the Inspections pictures in #343; "Still loading" and "Could not copy" in #344; "–" for a number that could not be loaded, also for a zero after a failed refresh (#347); the messages about contacts that were not loaded (#348).

## City PC checks

- Site Plan location alerts: six decisions, seven metadata commands and five records to look up, in the [worksheet](../SQL_INTAKE_SL1_BUILDING_APPROVAL_AT_SITE.md) (#372). Not needed for 7.54.
- 7.54: the day's route query live (command in #367): how many rows cancelled and rescheduled inspections add, and whether a cancelled one keeps its scheduled date. Before staff get the version.
- 7.54: three counts for SSMS, counts only: inspections without a date (#365, two counts) and certificate tasks reopened in place (#366).
- 7.53: the issuance query live, with its time and the access to workflow history and both contact tables, compared with 7.52 at the same moment: the same tasks, balances, fees, holds and decisions ("First handoff" in the [priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md)). Before staff get the version.
- 7.52: `python tools/sql_dev.py check issued_inspections --live` (commands in #356), then compare Failed Inspection Needs Follow-up with Accela. Before staff get the version.
- 7.52: a real permit at Permit Issuance with Zoning Not Required and no Plan Review: how does the city's report write a review that does not exist (#355)?
- Site Plan counts (#311): run `python serve_dashboard.py --diagnose --database`. `db_site_plan` and `db_site_plan_live` should be close; the first jumps once.
- How often Accela clears a stop's route order when a result is entered (D-08, D-10, D-11).
- Which Historic landmark codes are in use (D-47).
- The 7.46 certificate checks listed in the [review](../reviews/SWARM_REVIEW_7_46.md).
- 7.49: copy some text, select a permit number in the desktop app; Accela opens and the text still pastes.
- 7.50: when **Additional Info Required** is saved again on a record, does Accela give the record status a new date? The new age in Needs Information depends on it (D-26).
- 7.50: **Copy list**, **Copy Permit Number** and an address in the desktop app, then paste; also with a dialog open.
