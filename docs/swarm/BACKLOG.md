# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). See [release status](#release-status) for confirmed milestones.

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

**Next: the maintainer's review of Site Plan Review with staff**, on January 5, 2027
([sheet, with the city counts of December 27](../SITE_PLAN_STAFF_REVIEW.md)). Its answers come before any other change to what
Site Plan counts as ready, waiting or listed. Accela links no Site Plan record to a building permit, so building plans are found by location (TRIAL-96-G, in 7.59). Every permit
number shown is a link (D-87).

### Release status

| Milestone | Latest evidence |
|---|---|
| Latest development revision | 7.97 on `main` at `7e06eca`, January 1, 2027. The [Foundation program](#foundation-program-january-1-2027) is in open pull requests, not on `main` |
| Merged and built by CI | [7.97](HISTORY.md#797-rows-skipped) |
| Staff package built | 7.96, from `f79cc50`, on December 31, 2026. 7.97 has none |
| Package handed to maintainer | [7.96](HISTORY.md#796-counting-lists-from-now) on December 31, 2026, the approved production release. Its checks and publishing are not reported |
| Publishing confirmed | 7.58 on December 26, 2026, by the maintainer. No later publication confirmed |
| Staff use confirmed | 7.58, the version published. The maintainer has tried 7.60 and 7.81 on a PC; that is neither publishing nor staff acceptance |

This table is the one place for it: other documents link here. A merge, a build or a package says nothing about the rows below it.
The coordinator updates each row only on evidence of that step. Record the date, version and source in history. Keep city checks below until reported.

### Foundation program (January 1, 2027)

The maintainer's program FND-01 to FND-07: what the next years of development stand on. Two pull requests, left open for the maintainer
([what was done](HISTORY.md#foundation-program-january-1-2027)).

| ID | Owner / reviewer | What and benefit | Depends on | Accepted when |
|---|---|---|---|---|
| TRIAL-185-S | S / V | FND-01, 02, 04, 05, 06 and 07. Checks that cannot pass without checking, what is proven for each view, data contracts, one health command, one set of documents, drift checks. Benefit: a mistake is found before staff see it | the maintainer's approval, also of the rule in [COORDINATOR](COORDINATOR.md#how-much-checking) | merged |
| TRIAL-186-P | P / V | FND-03. Full Details says the next step for Issued Permits and Site Plan, one word for nobody assigned, and why a list is empty. Benefit: staff read the same step wherever they look | the pull request above; the maintainer's look at the pictures | merged with a version |

### The two priorities of December 27, 2026

Site Plan first ([TRIAL-130-L](HISTORY.md#765-site-plan-continuity)), then the merge checks. Inspection improvements, model work and training wait (the maintainer).

| ID | Owner / reviewer | What and benefit | Depends on | Accepted when |
|---|---|---|---|---|
| TRIAL-133-L | maintainer, then L / P | A new sample of Site Plan and permit pairs, judged without seeing the match. Benefit: the first test of the rules on pairs they were not made from | a city PC; [steps](../SITE_PLAN_APPROVAL_TRIAL.md#a-new-independent-sample) | Wrong, missed and uncertain matches by kind of evidence, counts only; no rule changes before |

### Permit Intelligence Engine and Action Center (December 30, 2026)

The maintainer's directive; [plan](../plans/PERMIT_INTELLIGENCE_ENGINE.md). First in the queue.

| ID | Owner / reviewer | What and benefit | Depends on | Accepted when |
|---|---|---|---|---|
| TRIAL-169-S | maintainer and one more staff member | The [checks on a City computer](../acceptance/PERMIT_INTELLIGENCE_ACCEPTANCE.md). Benefit: the advice is known to be right for real permits | a staff package | the page is filled in and signed |
| TRIAL-172-P | P / V | In Historic, a permit with two reviews where the assignment of one is not reported: a new assignee of the other is not listed under Changed (`85-action-changes.js`, the staff part of a mark is one value per rule) | 7.92 | With one of two assignments unknown, a change of the known one is listed once |
| TRIAL-174-P | P / V | My Work & Team does not list a task as newly reported when it is first assigned to the person as a doubt about its record ends (`workObservedTask`) | 7.92 | It is listed once; a doubt that starts and ends without a change of person still lists nothing |
| TRIAL-176-P | P / V | A permit the issuance data already has at Permit Issuance while the active workflow report does not: Building Code and Zoning advise nothing for it (`83a-intelligence-rules.js`, rules NEXT and ISSUANCE) | 7.93 | It gets the issuance advice, or a notice to refresh |
| TRIAL-182-P | P / V | A list near 8,000 records whose last check, with records that left, passes that number starts again at the next start; the page says so, and its unmarked changes are lost (`visitClean`). Lists compared now have hundreds | 7.95; a list of several thousand | It keeps its changes, or is said to be too long before anything is lost |
| TRIAL-184-V | maintainer | Add the on-request reliability audit to V's instructions? Proposed text in the same assessment (M7) | the maintainer's decision | Answered |
| TRIAL-181-P | P / V | Last check: the note after an Undo or a mark can name the wrong reason when another window identified or moved the record meanwhile (`85-action-changes.js`); it hides no change | 7.95 | The note gives the reason |
| TRIAL-180-P | P / V | Two people with the same first initial and last name have one code: a change from one to the other is not under Changed, and the page names the pair only while both have work in the lists (`staffAlike`, `84-action-center.js`). No approved query returns a stable staff id (V794-05) | 7.95; a source with a stable id, or the maintainer's word to keep more about a person | Such a change is shown, or the warning no longer depends on the first person still having work |
| TRIAL-178-P | P / V | With old intake data, Full Details names an action for an overdue applicant where the Action Center asks for a refresh | 7.93 | Both say the same |
| TRIAL-179-S | S / V | GitHub's run on `main` failed when a runner could not reach packages.microsoft.com to install the browser (run 53022052111, no seed) | a second such failure | A failed install is named as one; a change of the workflow needs the maintainer |
| TRIAL-175-C | maintainer and City IT | The [folder for the last check](../DESKTOP_APP.md#one-last-check-on-every-computer-794) (D-136; built in 7.94, off) | a folder staff can write to, beside the update folder: chosen by the maintainer on January 1, 2027, and given only when a package is built | On two City computers one person sees the same Changed list; a second person's marks do not touch it |
## Then

Every row is **proposed**. The order is the maintainer's of December 23, 2026
([priorities](../reviews/SWARM_PRIORITIES_2026-12-23.md), which also holds the full text of FD1, QC1 and SL1 to SL3): take
the first that nothing blocks. FD1, SL2 and SL3 are done; no speed work (D-77). Site Plan rule changes wait for the review with staff.

### P2, verification and reliability

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-125-L | L / P | A realistic mix of Site Plan records (the states in the [staff sheet](../SITE_PLAN_STAFF_REVIEW.md)) in its cases. Benefit: the row no longer says something misleading unnoticed | the staff's answers; same pull request as the rule changes | The mix is in the cases and each row's words are checked |
| TRIAL-124-P | P / G | Data notes give one sum for "no status" and "not in a review list" | none | Two counts |
| TRIAL-126-L | L / P | Should a Site Plan record with no open task to show be under **All records** too, not only in Check LM workflow (D-44)? Benefit: staff who search or scroll the main list miss none | the staff's answers | The answer is recorded and, if yes, applied |
| TRIAL-128-G | G / P | One Intake row without a filing date refuses the whole Online Permits intake answer (never seen in the real data). Benefit: one bad row cannot empty three queues | none | The row is skipped and counted, as in Site Plan; a changed layout is still refused |
| TRIAL-129-P | P / G | Dates in the future or missing are shown as any other; the staff list under Filters mixes the names of every view in the section. Benefit: a typing error in Accela is seen, and names are faster to find | none | Cases for both; screenshots |
| TRIAL-136-P | P / G | From the staff walkthrough of 7.66: the queue cards of Issued Permits do not follow the search, those of Online Permits do. Benefit: staff read one count | none | one rule for both; screenshots |
| TRIAL-140-P | P | Metrics of Needs Information shows a tile with 0 for every card of Intake, such as "0 Waiting On Building Permit" (V, 7.68; the empty tiles are older). Benefit: no count that looks like another list's | none | a view shows only the tiles its records can have |
| TRIAL-141-P | P | From the staff walkthrough of 7.68: **All Views** says "No loaded record in any view" while some views are not loaded; Online Permits opens on At Permit Issuance, whose card Waiting On Building Permit has the same name as the one in Intake with more permits. Benefit: nobody concludes that a permit does not exist, or that one card is all of them | none | the message first says that not every view is loaded; the two cards tell their stages apart |
| TRIAL-143-S | S / V | Review the [worker diagnostics](../../README.md#browser-diagnostics) for the Edge stall in run 52315871792. Benefit: identify a stuck scenario before the job expires | synthetic [hang tests](../../tests/js/parallel-browser.test.js) and independent review | Named timeout, stopped worker, live area results and all existing CI checks. After ten green runs compare worker durations, median, tail and reruns before changing the split |
| TRIAL-146-P | P | From the review of 7.70 (the focus after reversing Days is fixed in 7.83): at At Permit Issuance (and Building Code) a staff filter with **Unassigned** shows 0 records, where the other Online Permits queues clear the staff filter; the caution of Intake Task Still Open is not in its hover text while that queue is open; `docs/DECISION_VERIFICATION.md` still says "Unassigned only". Benefit: Unassigned never shows an empty list by surprise | none | one rule for staff and Unassigned |
| TRIAL-148-P | P | From the review of 7.71, the Studio only: restoring a dashboard message also resets the address of a link that the maintainer's own templates share; at the limit of 200 templates or 100 links, **Load checked** closes without saying why nothing was loaded | none | A shared link keeps the changed address or the dialog says it will change; a refused load says why |
| TRIAL-150-P | P | From the review of 7.72: a Studio library saved by 7.71 keeps the old dashboard messages as ordinary entries. Benefit: no message twice in the Studio | none | An old library loads without them |
| TRIAL-152-P | P | From the walkthrough of 7.73: "1322 Example Avenue" finds nothing, "1322 example ave" does; Copy List gives "Open prerequisite" without the name of the task, and no amount; a sign permit at issuance names its reviewer as staff, as Building Code does, not the person who has the Issuance task. At 700 px the date and the days overlap. A sign or Building Code permit whose Zoning Review ended as Revisions Needed or Denied, with Issuance active, counts as ready (review of 7.73): is that possible in Accela? From the review of 7.74: with old issuance data the choice reads "0 Ready To Issue", not a dash, and the manual says that all permits are then under Needs Verification, which leaves out one that the old answer lacks and that owes money. Benefit: a caller's address is found as it is said | none; the staff name is for the maintainer | street words match their short forms; the blocker is named; no overlap at 700 px |
| TRIAL-155-P | P | From the walkthrough of 7.75: two choices in the Show row list both in the review views, the second replaces the first in Online Permits; a permit that owes money and has another problem is not under Balance Due. From that of 7.77: Clear Filters does not forget saved filters, which return at the next start; under Needs Verification a permit without issuance data says At Permit Issuance. From the refused start of 7.76: the message says the Windows account cannot read the data, also when the refusal passes by itself. Benefit: no search for a missing permit | none; the wording and which permits Balance Due lists are for the maintainer | one rule for two choices |
| TRIAL-158-P | P / G | Determine why an applicant present at issuance may appear only as a contractor or designer in certificate contacts. Benefit: staff can identify the intended recipient | [7.82 corrections](HISTORY.md#782-email-and-certificate-corrections) and synthetic records in both sources | Compare distinct and shared addresses in both load orders across Contact, Full Details and draft recipients. Record source precedence and the expected roles before changing matching rules |
| TRIAL-162-P | P | Remaining after [#451](https://github.com/kpbunnow/permit-review-dashboard/pull/451) — at 1366 pixels My Review Queue in Building Code can put the cards on a second line. Benefit: more room for records | none | one line if it fits |
| TRIAL-163-P | P | Remaining after [#451](https://github.com/kpbunnow/permit-review-dashboard/pull/451) — the queue buttons and the Queue list of Online Permits have the same name; a printout names no tab, filter or column; the theme has only a sun icon; after a failed refresh the certificate card Clean-Up is gone and Waiting counts every permit; many statuses under Ready To Issue take a second line; Issue Permit Reminder greets "Applicant," without a name. Benefit: fewer questions about the page itself | none | screenshots |
| TRIAL-157-P | P | From the visual review of December 29, 2026, what 7.76 leaves: queue counts do not follow the search, card counts do; the three sizes of small text; words of Accela that say the same in Needs Information; money with cents only when there are any; phones (the first record is far down, strips are cut without a sign). Benefit: staff learn a number once | none | screenshots |
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |

## Waiting for the maintainer

- **To look over, when there is time**: what was decided on the night of December 22 (D-59, #343, #344, #347, #348) and the list in [HISTORY](HISTORY.md). All of it has been with staff since 7.58 or is in 7.60.
- **Site Plan**: the answers from the review with staff.

## City PC checks

- 7.96, pending: one session, [the sheet](../acceptance/CITY_PC_SESSION_7_96.md) (steps N-1, N-2, N-4 and N-5 of the reliability assessment).
- 7.89 to 7.91, pending: the [Action Center checks](../acceptance/PERMIT_INTELLIGENCE_ACCEPTANCE.md), once a staff package has them.
- 7.87, pending. Compare a building permit without a professional, one with a professional, a sign permit and a trade waiting for its building permit. Check the card, balance and blockers against Accela. For a reissued permit verify the later issue date in Issued Permits and Certificate Of Occupancy and the trade dependency. Record counts and discrepancies only.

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
