# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). As of December 24, 2026, `main` at 7.56
(`261e3cb`).

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

One package for staff before Monday, December 28 (D-72). Until then finished items go to
`main` one by one. Staff do not get 7.53 (V: hold; repairs in #362, merged).

| Task | Owner / reviewer | Level | State | Reservation |
|---|---|---|---|---|
| TRIAL-117-P, Ready To Issue: a Plan or Zoning Review never finished and not marked active gives Needs verification, with its name | S / one reviewer, V | 4 | active | `59-issuance.js` and its tests |
| TRIAL-118-L, Site Plan Review: one task without a name no longer refuses the whole answer; that record is marked incomplete | S / one reviewer, V | 4 | ready | `56-land-use.js`, the server's answer check, tests |
| TRIAL-119-P, Issued permits: Not Ready and No Access count as failed inspections; past 36 months stays in Expired Close Permit until it leaves the list | S / one reviewer, V | 4 | ready | `59a-issued.js`, `59d-issued-inspections.js`, `10-config.js`, tests |

The maintainer's rules of December 24 (D-80), together as the next version. The offline parts
of D-78 are done (#393 to #395); what is left of them is on the city's side, below.

### TRIAL-117-P

- No task dependencies.
- Done when row, chips, Copy list, Full details and Ready for handoff agree, and D-60 to D-65 still hold.

### TRIAL-118-L

- No task dependencies.
- Done when the page says that the answer is incomplete, the record is never shown as ready to advance, and a changed layout is still refused.

### TRIAL-119-P

- No task dependencies.
- Done when both results lead to follow-up under their own name, a called-off inspection does not, and no permit past 36 months is without a queue while it is listed.

## Then

Every row is **proposed**. The order is the maintainer's of December 23, 2026
([priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md), which also holds the full text of FD1, QC1 and SL1 to SL3): take
the groups from the top (first FD1, then SL2 and SL3: D-76; no speed work: D-77), and within one the first that nothing blocks.

### P0, evidence

Finished with #371 and #374.

### P0, field decisions

TRIAL-101-I finished with #392 and TRIAL-99-P with #394. Its counts decide whether anything is changed.

### P1, what staff use daily

Finished with #388.

### P1, Site Plan Review

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-96-G (SL3) | G / L, P | The Building Code approval filter and the notice in Site Plan Review | the city PC checks, the query, 30 pairs judged by staff | As SL3 in the review; look approved; version |

### P2, verification and reliability

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |

### P3, with nearby work

Finished with #392 and #397.

## Waiting for the maintainer

- **City acceptance of 7.48 to 7.53** and their installation: the maintainer's, not inferred from any check here.
- **Look at what was decided for you on the night of December 22** (D-59): the Inspections pictures in #343; "Still loading" and "Could not copy" in #344; "–" for a number that could not be loaded, also for a zero after a failed refresh (#347); the messages about contacts that were not loaded (#348).

## City PC checks

- 7.54: `python tools/sql_dev.py compare-site-plan --live --against copy` on 7.52 and on 7.54 (#373). Any new difference blocks the release; no difference does not prove the repair, because 6.18 showed none either.
- Site Plan location alerts: the [city trial](../SITE_PLAN_APPROVAL_TRIAL.md) (#393), six steps. TRIAL-96-G waits for it. Not needed for a release.
- The two date gaps: `python tools/date_exceptions.py --live` (#394), all of its output.
- 7.54, on one PC with a **test** update folder (steps in #384): a normal update from 7.53 without a flash; a page cut short in the folder is refused; an installed file damaged by hand is repaired at the next start.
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
