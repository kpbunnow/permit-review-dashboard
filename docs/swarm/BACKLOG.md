# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). As of December 23, 2026, `main` at 7.54
(`86efa4a`).

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

One package for staff before Monday, December 28 (D-72). Until then finished items go to
`main` one by one. Staff do not get 7.53 (V: hold; repairs in #362, merged).

| Task | Owner / reviewer | Level | State | Reservation |
|---|---|---|---|---|
| TRIAL-105-C, the fourth batch of 7.54 (#377, #378, #379, #381, and the maintainer's #382) | coordinator / one reviewer each | 4 | review | what those change |
| TRIAL-95-L (SL2), location matching, developers only (#380, in the maintainer's #383) | L / S, O | 3 | review | `tools/location_match.py`, the SL1 worksheet |
| TRIAL-104-S, the updater refuses a release with a damaged file (`claude/lane-s-15`) | S / P | 4 | active | `launch_app.py`, `tools/make_release.py`, `tools/publish_release.py` |

### TRIAL-105-C

Holds TRIAL-91-G (FD1), 81-O, 80-P, 103-P, 88-S, 51-S, 82-S and 14-S.

- No task dependencies.
- Done when V passes the combined head, all checks are green, and the records name each part.

### TRIAL-95-L

SL2 in the priorities, second in the maintainer's order (D-76).

- Depends on: TRIAL-94-S (merged).
- Done when no false high-confidence match is found on synthetic data. Real pairs wait for the city PC checks below; staff judge at least 30 before anything is shown.

### TRIAL-104-S

From V on #377: an update accepted a cut-off page file.

- No task dependencies.
- Done when a release with a missing, cut-off or changed file is refused with a clear message, the old version keeps running, and older releases still update.

## Then

Every row is **proposed**. The order is the maintainer's of December 23, 2026
([priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md), which also holds the full text of FD1, QC1 and SL1 to SL3): take
the groups from the top (first FD1, then SL2 and SL3: D-76; no speed work: D-77), and within one the first that nothing blocks.

### P0, evidence

Finished with #371 and #374.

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
| TRIAL-102-G | G / P | The assignment date is read for issuance, Intake and Site Plan tasks but never shown (P, tracing the fields for QC1) | none | "since <date>" beside the assignee in Full details; pictures; version |
| TRIAL-16-G | G / P | Do the queue buttons also run number and name together for screen readers? | none | Shown in the accessibility tree; fixed if so; ships, so needs a version |
| TRIAL-86-G | G / P | An age's hover text says "Permit Ready To Issue"; the card is "At Permit Issuance" (`80-filtering.js`) (P, 7.51) | with other work in that file | Hover text and card agree; version |
| TRIAL-83-O | O / G | V's low findings on #344: "Still loading" when Issued permits failed and only its inspection summary still loads; the balance button's name for screen readers is only the amount; a press while a copy button shrinks after its message does nothing; two planted faults no scenario caught (`listStillLoading` without its row check, `legacyCopy` without its focus guard) | none | Each reproduced, then fixed or stated as a limit; both faults caught; visible parts shown to the maintainer; version |

### P1, Site Plan Review

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-96-G (SL3) | G / L, P | The Building Code approval filter and the notice in Site Plan Review | TRIAL-95-L, the city PC checks, 30 pairs judged by staff | As SL3 in the review; look approved; version |

### P2, verification and reliability

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-41-S | S / G | The low findings on the names test (G and V, #315); first the continued name that can fall back to an unrelated one | none | Each finding reproduced, then caught or stated as a limit |
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |

### P3, with nearby work

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-71-P | P / G | The comment on `listsWithoutTask` does not say that the function itself must decide whether a record is open; the "filters" row of `docs/ADDING_A_VIEW.md` names neither it nor `hideOverdue` | none | Both say so |
| TRIAL-44-S | S / G | The comment in `launch_app.py` that any `print()` would crash without a console is inaccurate: `print()` does nothing then, a direct write fails | the next release that changes `launch_app.py` | Comment corrected; no behaviour change |

## Waiting for the maintainer

- **City acceptance of 7.48 to 7.53** and their installation: the maintainer's, not inferred from any check here.
- **Look at what was decided for you on the night of December 22** (D-59): the Inspections pictures in #343; "Still loading" and "Could not copy" in #344; "–" for a number that could not be loaded, also for a zero after a failed refresh (#347); the messages about contacts that were not loaded (#348).

## City PC checks

- 7.54: `python tools/sql_dev.py compare-site-plan --live --against copy` on 7.52 and on 7.54 (#373). Any new difference blocks the release; no difference does not prove the repair, because 6.18 showed none either.
- Site Plan location alerts: seven metadata commands and five records to look up, in the [worksheet](../SQL_INTAKE_SL1_BUILDING_APPROVAL_AT_SITE.md) (#372). Not needed for 7.54.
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
