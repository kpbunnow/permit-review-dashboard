# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). As of December 27, 2026, `main` at 7.63.

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

**Next: the maintainer's review of Site Plan Review with staff**, in the week of December 28, 2026
([sheet, with the city counts of December 27](../SITE_PLAN_STAFF_REVIEW.md)). Its answers come before any other change to what
Site Plan counts as ready, waiting or listed. Accela links no Site Plan record to a building permit, so building plans are found by location (TRIAL-96-G, in 7.59). Every permit
number shown is a link (D-87).

7.58 is with staff since December 26, 2026. **7.60** was packaged on December 27 and works on
the maintainer's PC; whether it is published has not been said. 7.61 (the order of rows of
the same age), 7.62 (Online Permits' columns) and 7.63 (the outside review of 7.62) are on `main`, not packaged. The next package: when the maintainer asks.

## Then

Every row is **proposed**. The order is the maintainer's of December 23, 2026
([priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md), which also holds the full text of FD1, QC1 and SL1 to SL3): take
the first that nothing blocks. FD1, SL2 and SL3 are done; no speed work (D-77). Site Plan rule changes wait for the review with staff.

### P2, verification and reliability

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-125-L | L / P | A realistic mix of Site Plan records (the states in the [staff sheet](../SITE_PLAN_STAFF_REVIEW.md)) in its cases. Benefit: the row no longer says something misleading unnoticed | the staff's answers; same pull request as the rule changes | The mix is in the cases and each row's words are checked |
| TRIAL-122-P | P / S | The warning that the work list is full can be cleared by another source saved in the same pass (`64-work-storage.js`, `observeWork` in `65-work-center.js`; V on 7.60) | none | The warning stays until the list fits |
| TRIAL-123-L | L / P | When Site Plan falls back to the report server, no building plan notice can appear, and staff are not told | none | A case with the fallback says so |
| TRIAL-124-P | P / G | Data notes give one sum for "no status" and "not in a review list"; at 700 px wide the page scrolls sideways | none | Two counts; no sideways scroll |
| TRIAL-126-L | L / P | Should a Site Plan record with no open task to show be under **All records** too, not only in Check LM workflow (D-44)? Benefit: staff who search or scroll the main list miss none | the staff's answers | The answer is recorded and, if yes, applied |
| TRIAL-127-I | I | Inspections: a group that has no stop left after a filter still shows its heading; Actual arrival is filled for a cancelled stop. Benefit: no empty headings and no arrival that did not happen | none | Cases for both |
| TRIAL-128-G | G / P | One Intake row without a filing date refuses the whole Online Permits intake answer (never seen in the real data). Benefit: one bad row cannot empty three queues | none | The row is skipped and counted, as in Site Plan; a changed layout is still refused |
| TRIAL-129-P | P / G | Dates in the future or missing are shown as any other; the staff list under Filters mixes the names of every view in the section. Benefit: a typing error in Accela is seen, and names are faster to find | none | Cases for both; screenshots |
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |

## Waiting for the maintainer

- **To look over, when there is time**: what was decided on the night of December 22 (D-59, #343, #344, #347, #348) and the list in [HISTORY](HISTORY.md). All of it has been with staff since 7.58 or is in 7.60.
- **Site Plan**: the answers from the review with staff.

## City PC checks

Checks asked for before 7.52 to 7.58 went out and never reported are no longer listed: those
versions have been in use. That does not say they passed. These still answer something:

- To go back from 7.58 or 7.60: put the version before it in `latest.txt` (7.52 before 7.58).
- 7.60: `site_places` passed on December 27, 2026 (20,150 rows, 17 seconds). Not reported: `compare-site-plan`, and `check issuance`, `check intake` and `check certificates`, each `--live` (the rollout sheet's list).
- The two date gaps: `python tools/date_exceptions.py --live` (#394), all of its output.
- A real permit at Permit Issuance with Zoning Not Required and no Plan Review: how does the city's report write a review that does not exist (#355)?
- Failed Inspection Needs Follow-up compared with Accela (#356).
- How often Accela clears a stop's route order when a result is entered (D-08, D-10, D-11).
- Which Historic landmark codes are in use (D-47).
- 7.50: when **Additional Info Required** is saved again on a record, does Accela give the record status a new date? The new age in Needs Information depends on it (D-26).
