# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). As of December 29, 2026, `main` at 7.76.

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

**Next: the maintainer's review of Site Plan Review with staff**, on January 5, 2027
([sheet, with the city counts of December 27](../SITE_PLAN_STAFF_REVIEW.md)). Its answers come before any other change to what
Site Plan counts as ready, waiting or listed. Accela links no Site Plan record to a building permit, so building plans are found by location (TRIAL-96-G, in 7.59). Every permit
number shown is a link (D-87).

7.58 is with staff since December 26, 2026. **7.60** was packaged on December 27 and works on
the maintainer's PC; whether it is published has not been said. **7.65** was packaged on December 28 and handed to the
maintainer, with everything since 7.58 ([changelog](../../CHANGELOG.md#765)); **7.66** follows it the same day and replaces it: it adds the building permit rule (D-97), which 7.65 does not have. 7.66 runs on the maintainer's PC, with 17 permits of one queue waiting for a building permit (screenshot, December 28); the two counts and publishing are open. **7.68** replaces it: its package was handed to the maintainer on December 28, 2026. **7.73** replaces it, with 7.69 to 7.72 in it, once its package is made.

### The two priorities of December 27, 2026

Site Plan first ([TRIAL-130-L](HISTORY.md#765-site-plan-continuity)), then the merge checks. Inspection improvements, model work and training wait (the maintainer).

| ID | Owner / reviewer | What and benefit | Depends on | Accepted when |
|---|---|---|---|---|
| TRIAL-133-L | maintainer, then L / P | A new sample of Site Plan and permit pairs, judged without seeing the match. Benefit: the first test of the rules on pairs they were not made from | a city PC; [steps](../SITE_PLAN_APPROVAL_TRIAL.md#a-new-independent-sample) | Wrong, missed and uncertain matches by kind of evidence, counts only; no rule changes before |

## Then

Every row is **proposed**. The order is the maintainer's of December 23, 2026
([priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md), which also holds the full text of FD1, QC1 and SL1 to SL3): take
the first that nothing blocks. FD1, SL2 and SL3 are done; no speed work (D-77). Site Plan rule changes wait for the review with staff.

### P2, verification and reliability

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-125-L | L / P | A realistic mix of Site Plan records (the states in the [staff sheet](../SITE_PLAN_STAFF_REVIEW.md)) in its cases. Benefit: the row no longer says something misleading unnoticed | the staff's answers; same pull request as the rule changes | The mix is in the cases and each row's words are checked |
| TRIAL-124-P | P / G | Data notes give one sum for "no status" and "not in a review list"; at 700 px wide the page scrolls sideways | none | Two counts; no sideways scroll |
| TRIAL-126-L | L / P | Should a Site Plan record with no open task to show be under **All records** too, not only in Check LM workflow (D-44)? Benefit: staff who search or scroll the main list miss none | the staff's answers | The answer is recorded and, if yes, applied |
| TRIAL-128-G | G / P | One Intake row without a filing date refuses the whole Online Permits intake answer (never seen in the real data). Benefit: one bad row cannot empty three queues | none | The row is skipped and counted, as in Site Plan; a changed layout is still refused |
| TRIAL-129-P | P / G | Dates in the future or missing are shown as any other; the staff list under Filters mixes the names of every view in the section. Benefit: a typing error in Accela is seen, and names are faster to find | none | Cases for both; screenshots |
| TRIAL-136-P | P / G | From the staff walkthrough of 7.66: Reset in Online Permits jumps to Building Code; the queue cards of Issued Permits do not follow the search, those of Online Permits do. Benefit: staff stay where they work and read one count | none | Reset keeps the tab, or the maintainer keeps today's rule; screenshots |
| TRIAL-140-P | P | Metrics of Needs Information shows a tile with 0 for every card of Intake, such as "0 Waiting On Building Permit" (V, 7.68; the empty tiles are older). Benefit: no count that looks like another list's | none | a view shows only the tiles its records can have |
| TRIAL-141-P | P | From the staff walkthrough of 7.68: **All Views** says "No loaded record in any view" while some views are not loaded; Online Permits opens on At Permit Issuance, whose card Waiting On Building Permit has the same name as the one in Intake with more permits. Benefit: nobody concludes that a permit does not exist, or that one card is all of them | none | the message first says that not every view is loaded; the two cards tell their stages apart |
| TRIAL-143-S | S | The Edge job on `main` at `1245d6a` hung until its 25-minute limit (run 52315871792, attempt 1); attempt 2 passed, and so did the same files on #429. The second group of browser areas never reported, and the log cannot say which scenario hung. Benefit: a hang names itself and does not hold a merge for 25 minutes | none | a scenario that exceeds a limit fails by name; the areas report as they finish |
| TRIAL-146-P | P | From the review of 7.70: reversing Days by keyboard loses the focus, in every view, so a second Enter does nothing; at At Permit Issuance (and Building Code) a staff filter with **Unassigned** shows 0 records, where the other Online Permits queues clear the staff filter; the caution of Intake Task Still Open is not in its hover text while that queue is open; `docs/DECISION_VERIFICATION.md` still says "Unassigned only". Benefit: the order can be reversed twice by keyboard, and Unassigned never shows an empty list by surprise | none | Enter twice on a Days number restores the order; one rule for staff and Unassigned |
| TRIAL-148-P | P | From the review of 7.71, the Studio only: restoring a dashboard message also resets the address of a link that the maintainer's own templates share; at the limit of 200 templates or 100 links, **Load checked** closes without saying why nothing was loaded | none | A shared link keeps the changed address or the dialog says it will change; a refused load says why |
| TRIAL-150-P | P | From the walkthrough of 7.72: the **Days** heading does nothing; only a row's day number reverses the order, and only its hover text says so. With TRIAL-146-P (the focus). From its review: a Studio library saved by 7.71 keeps the old dashboard messages as ordinary entries. Benefit: staff find how to turn the order round | none | The heading reverses the order, by mouse and keyboard |
| TRIAL-152-P | P | From the walkthrough of 7.73: "1322 Example Avenue" finds nothing, "1322 example ave" does; Copy List gives "Open prerequisite" without the name of the task, and no amount; a sign permit at issuance names its reviewer as staff, as Building Code does, not the person who has the Issuance task. At 700 px the date and the days overlap. A sign or Building Code permit whose Zoning Review ended as Revisions Needed or Denied, with Issuance active, counts as ready (review of 7.73): is that possible in Accela? From the review of 7.74: with old issuance data the choice reads "0 Ready To Issue", not a dash, and the manual says that all permits are then under Needs Verification, which leaves out one that the old answer lacks and that owes money. Benefit: a caller's address is found as it is said | none; the staff name is for the maintainer | street words match their short forms; the blocker is named; no overlap at 700 px |
| TRIAL-155-P | P | From the walkthrough of 7.75: Blank Email is chosen first and the templates are folded, so Create Email easily makes an empty draft; two choices in the Show row list both in the review views, the second replaces the first in Online Permits; a permit that owes money and has another problem is not under Balance Due. From that of 7.77: Clear Filters does not forget saved filters, which return at the next start; under Needs Verification a permit without issuance data says At Permit Issuance. From the refused start of 7.76: the message says the Windows account cannot read the data, also when the refusal passes by itself. Benefit: no empty draft, no search for a missing permit | none; the wording and which permits Balance Due lists are for the maintainer | the chosen template is named beside Create Email; one rule for two choices |
| TRIAL-158-P | P / G | From the walkthrough of 7.80: in Certificate Of Occupancy Full Details says "Nothing flagged" for a permit whose task is not active; Copy List says "Waiting: 1 open" without what is open; the contact panel names a Contractor and a Designer where the issuance answer also had an applicant (check first: made-up data). From its review: `tools/scale_audit.cjs` counts the rows in the page, so it fails above `LIST_PARK_ROWS`. (The date under **Task Active** was settled in 7.81.) Benefit: nothing on screen reads as checked when it is not | none | cases for a task that is not active; screenshots |
| TRIAL-159-P | P / G | From the walkthrough of 7.81: when a refresh of Certificate Of Occupancy fails with Ready To Issue selected, the list empties, the page goes to the top and says "No permits match this view and your filters" under a banner that says the loaded copy is shown; a retry does not bring the place back (the same in 7.80). Benefit: staff do not read a failed refresh as "nothing is ready" | none | the empty list says why it is empty and what to press; the place comes back after a retry; screenshots |
| TRIAL-160-P | P | Diagnose on a city PC (7.81): the count of Intake Task Still Open did not answer in 120 seconds, and its timeout closed the connection, so 46 later checks failed without being asked. Written on the branch, not merged: reconnect after a timeout, and that count and `db_intake_building_none` as a total less the counts that answer. Benefit: a true diagnose report | none | goes into the next version with its number; the four counts answered live on December 29 (5 seconds together); live: a full `--diagnose --database` on a city PC; the reconnect itself only runs on Windows |
| TRIAL-161-P | P / G | **Next: 7.83, header, filters and contact email**, as in the [build plan](../prompts/BUILD_PLAN_7_83.md); takes in TRIAL-159-P and TRIAL-160-P, and parts of 136, 146, 150 and 155. Benefit: about 120 pixels more list with filters on, a list that does not jump, and an email in two clicks | built by the maintainer with Codex, then the [path for changes from outside](COORDINATOR.md#changes-from-outside-the-swarm) | the plan's checks, a fresh V |
| TRIAL-157-P | P | From the visual review of December 29, 2026, what 7.76 leaves: queue counts do not follow the search, card counts do; the three sizes of small text; words of Accela that say the same in Needs Information; money with cents only when there are any; phones (the first record is far down, strips are cut without a sign). Benefit: staff learn a number once | none | screenshots |
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |

## Waiting for the maintainer

- **To look over, when there is time**: what was decided on the night of December 22 (D-59, #343, #344, #347, #348) and the list in [HISTORY](HISTORY.md). All of it has been with staff since 7.58 or is in 7.60.
- **Site Plan**: the answers from the review with staff.

## City PC checks

- 7.66: `python tools/sql_dev.py check issuance --live`, and the two building permit counts of `--diagnose --database`.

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
