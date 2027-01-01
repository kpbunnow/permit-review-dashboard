# Swarm history

Answered decisions, merged work and measures, moved out of the [backlog](BACKLOG.md) so
that it stays short. Look things up here; it is not needed to start an assignment.

## Measures

An **escaped defect** is one found after its merge. An **integration conflict**
is a textual conflict, or a clean merge whose combined tests fail. A **flaky
test** gives different results on the same commit. **Turnaround** runs from the
pull request's opening to its merge; from round 2, from the ready report.

| Round | Merged | Escaped defects | Integration conflicts | Flaky tests | Turnaround, median (range) |
|---|---|---|---|---|---|
| 1 (baseline) | 7 | 2: #311 changed shipped files under the published number 7.45; the trial check script returned success after failures | 1: #312 with #309, merged cleanly but failed; caught before merging | 2: `test_work_states` under load; a Windows Edge comparison across UTC midnight (fixed in #317) | 10.4 min (7.7 to 12.9) |
| 2 (so far) | 5 | 1: a former contact stays offered after a refresh (D-48), from 7.41, before the trial | 0 | 0 | 6.1 h (2.3 to 10.6), from opening, because the times of the ready reports were not kept; it includes an overnight stop at the usage limit and waits for V |
| 3 | 10, with #330 | 0 known; V has not checked 7.48 | 1: #324 with #325, in `15-review-types.js` | 2, both on #329 before its merge: its new browser scenario read the page too early (fixed); a 40-second Windows limit (TRIAL-60-S) | #328: 23 min; the others merged as one batch |
| 4 | 5 (#331 to #335), two of them verified by V | 1 found: seven Python tests started a real database connection attempt, older than the trial (TRIAL-69-S) | 1: #332 with #335, in `test_browser_ci.py` | 0 new | #332: 7 min to green, V 10 min; #331: 9 and 23 |
| 5 | 9 (#338 to #346; #346 is 7.50 and combines #340 to #345), all verified by V | 1, older than the trial: a late contact answer was not shown (from 7.07); corrected in 7.50 | 0 | 0 on a final head | #338: 18 min; #339: 15 min; the six in 7.50 waited for each other, 4.1 to 5.2 h, 2 h 20 min of it at the usage limit |

### Before the second directive

Tokens, read from the sessions' own counters on December 22, 2026, 22:45 UTC, from the
start of the trial; 26 of the swarm's pull requests had merged (#306 to #315, #319 to
#329, #331 to #335). Whether the coordinator's count includes the agents it started is
not known.

| | Read again from context | Newly written | Output |
|---|---|---|---|
| Six workers | 664.9 million | 15.6 million | 1.43 million |
| Coordinator | 180.1 million | 9.3 million | 0.70 million |
| For each merged pull request | 32.5 million | 0.96 million | 0.08 million |

Reading the conversation again is by far the largest number, and it grows with the
length of a session: the workers' stood at 235,000 (S), 540,000 (G), 603,000 (L),
715,000 (P), 739,000 (I) and 779,000 (O) tokens. Hence new sessions for new assignments.

| V run | Time | Tokens reported | Full suites V repeated |
|---|---|---|---|
| #331, documents | 23 min | 179,938 | 1, and the replay |
| #332, workflow | 10 min | 126,846 | 1, and the replay |

GitHub: median 480 s, 95th percentile 714 s (28 runs, below). After #337 there is one
run on a pull request, 323 s, and one on `main`, 371 s: **pending**.

### After the second directive, so far

Seven pull requests by workers, #339 to #345, one new session for each assignment. **No
gain is claimed**: ten comparable pull requests do not exist yet, two of these seven
came from one session, and the coordinator's own tokens are not counted here.

| Session | Read again from context | Output |
|---|---|---|
| #339 | 9.2 million | 66,000 |
| #341 | 14.3 million | 63,000 |
| #340 and #342 | 16.6 million | 62,000 |
| #343 | 4.1 million | 22,000 |
| #344 | 17.7 million | 74,000 |
| #345 | 14.4 million | 80,000 |

For each of the seven that is 10.9 million read again; the workers' figure before was
25.6 million (664.9 million for 26).

| V run | Time | Tokens reported | Result |
|---|---|---|---|
| #338 | 10 min, then under 1 | 181,983 and 102,778 | held, then passed |
| #339 | 2.5 min, 2, under 1 | 130,432, 126,916, 98,423 | held, then passed |
| #340 | 6 min | 180,949 | passed |
| #341 | 21 min | 233,131 | passed; found the late contact answer |
| #342 | 8 min | 155,869 | passed |
| #343 | 3 min | 166,700 | passed |
| #344 | 16 min | 211,672 | passed |
| #345 | 36 min | 242,929 | **held: release blocker** that GitHub, the author's 16,500 random runs and the reviewer had passed |
| #346, 7.50 | 46 min | 261,524 | passed; cleared the hold on #345 |
| #347 | 10 min | 261,443 | **held**: a count that could not arrive, and a hidden button |
| #348 | 27 min | 245,087 | **held**: "No contact on file" could still be untrue; recipients right |
| #349 (7.51) at `c3af3fe` | 43 min | 283,022 | **held**; cleared #347 and #348, found a list asked for later counted as the contacts' own |
| #349 at `efd78e1` | about 63 min | 321,220 | cleared that; **decision**: a removed person offered without a remark |
| #349 at `eb5ef94` | 23 min | 209,226 | pass; one low finding accepted (TRIAL-85-P); merged as `0067ba1` |
| #355 at `809d8c7` | 29 min | 232,450 | pass; one low finding stated as a limit |
| #357 at `c609147` | 27 min | 277,285 | pass; two low, on wording |
| #358 (7.53) at `0ed9daf`, after its merge | 13 min | 245,791 | hold; one medium-high and three medium, to repair in #362 |

GitHub on #346: 5 min 14 s from push to green.

### Check times before the changes

The last 30 finished pull request runs, December 22, 2026, 07:40 to 13:54 UTC (S):
28 passed, 2 failed, none cancelled or repeated. Seconds, median / 95th percentile;
run times are of successful jobs.

| Job | Waiting for a machine | Running |
|---|---|---|
| Python on Windows | 2 / 206 | 464 / 511 |
| Edge on Windows | 2 / 255 | 400 / 448 |
| Chromium: issuance, Accela | 2 / 201 | 168 / 181 |
| Python on Ubuntu | 2 / 249 | 147 / 191 |
| Chromium: foundation, sources, filters | 2 / 274 | 145 / 161 |
| Chromium: Land Use, Historic, Inspections | 2 / 193 | 94 / 109 |
| Chromium: screen, work | 2 / 251 | 88 / 101 |
| Whole run (28 passed) | | 480 / 714 |

The two Windows jobs set the pace. Most of these runs are older than #328, which
shortened one Windows test, so they are not all a fair "before" for later changes.
When authors finished was not recorded then.

## Answered decisions

| ID | Question | Answer |
|---|---|---|
| D-01 | "Do you approve 310 as version 7.47, provided V finds no visible change and recommends merging?" | December 21, 2026 (Central), in the coordinator session: "version 7.47 is ok" |
| D-02 to D-09 | The coordinator's recommendations, below | December 21, 2026 (Central), in the coordinator session: "Approve D-02 to D-09 as you recommend" |
| D-13 | When should ages in Ready To Issue turn yellow or red? A: no colours, ages still show, nothing flagged until limits are agreed | December 21, 2026 (Central), in the coordinator session: "D-13 A, D-21 A" |
| D-21 | Should an old inspection still marked Scheduled keep a failed permit off the follow-up list? A: no; only one scheduled for today or later counts, or one with no date | the same |
| D-23 | Earlier day's results: show "No projection" with the reason when cleared orders make the time wrong, and leave that stop out of the averages. A: yes | December 21, 2026 (Central), in the coordinator session: "approve A for both D-23 and D-24" |
| D-24 | When a stop is marked passed, the next stop's time still counts the travel and work of the passed stops in between. A: yes (11:01 in the example) | the same |
| D-10 | B for now: keep numbering the remaining stops from 1; look again after the city-PC check | December 21, 2026 (Central), in the coordinator session: "Approve all" |
| D-11 | A: one line with the number of stops whose order was cleared | the same |
| D-12 | A: a late result with its order cleared stays as it is now | the same |
| D-14 | A: a resubmitted permit moves to Open Intake, unless information was requested again after the resubmission. **Superseded by D-26** | the same |
| D-15 | A: Open Intake and Needs Information start with the oldest; staff can still change the order | the same |
| D-16 | A: add the filing date after a resubmission; in Left at Intake show the Intake status in place of the repeated record status; ages and colours unchanged | the same |
| D-17 | B: an agency marked Not Required or Withdrawn is finished only when Accela marks the task complete, as now | the same |
| D-18 | A: flag a parent that is finished but still active, and an agency reopened after the parent finished | the same |
| D-19 | A: add "All agencies complete since" with the date, and name the actual status | the same |
| D-20 | A: workflow order in the daily copy too; city-PC run before release | the same |
| D-22 | A: a permit whose only completed inspection has no date is listed with "Date not reported": in Failed Inspection Needs Follow-up if it failed with nothing scheduled, otherwise in Needs Next Inspection | the same |
| Fixture | `tests/fixtures/arrival/derived_progress.json` alone may be regenerated for TRIAL-32-I with `tools/make_arrival_envelope_fixture.py`, never by hand; the reference vectors and packs stay untouched | the same |
| D-25 | A: records flagged under D-18 are also listed in the Check LM workflow queue and its count | December 21, 2026 (Central), in the coordinator session: "A" |
| D-27 | A: a request dated the same day as the resubmission, or a missing date, goes to Open Intake; asked again later, the age counts from the new request | December 21, 2026 (Central), in the coordinator session: "D-27 A, D-28 B, D-29 A, will check Accela for D-26" |
| D-28 | B: no "In Line For Review" email on these permits while Accela still says Additional Info Required. **Superseded by D-26** | the same |
| D-29 | A: hide the "Overdue" choice in Ready To Issue | the same |
| D-26 | There is no resubmitted status. The record keeps saying Additional Info Required, and a new date on it means that what was received is not sufficient. So D-14's move to Open Intake and D-28 have nothing to act on; the permit stays in Needs Information and its age counts from the newest request (D-27) | December 21, 2026 (Central), in the coordinator session: "For D26, the record will still say additional info required. Staff will simply update it with the new date, representing that what was received is insufficient." |
| D-30 | C: a reopened certificate task with no start date shows no estimate and says the start date is not reported | December 21, 2026 (Central), in the coordinator session: "approve C for D-30 and A for D-31" |
| D-31 | A: the same person with a different phone in two sources stays as two entries, as now | the same |
| D-32 | A: a permit at Permit Issuance with Plan Review and Zoning Review both Not Required is listed in No review needed and Ready To Issue, not in Building Code or Zoning | December 21, 2026 (Central), in the coordinator session: "A" |
| D-33 | A: at Permit Issuance with only one review task reported, Not Required: the same as D-32 | December 21, 2026 (Central), in the coordinator session: "approve A for both D-33 and D-34" |
| D-34 | A: at Permit Issuance with one review Not Required and the other approved: listed only in the approved review's view | the same |
| D-35 | A: when the contacts could not be loaded, say so; "No contact on file" only when there really are none | December 21, 2026 (Central), in the coordinator session: "A for D-35 and D-36" |
| D-36 | A: one person who is both Contractor and Applicant shows both roles in Issued permits and Certificate of Occupancy | the same |
| D-37 | A: at Permit Issuance with one review Not Required and the other still open: listed only in the open review's view | December 21, 2026 (Central), in the coordinator session: "A for D-37" |
| D-38 | A finished stop whose order was cleared and whose time cannot be read: show a time for the next stop? | December 22, 2026 (Central), in the coordinator session: "No time, with the reason" |
| D-39 | Should a cancelled inspection with no route order also withhold the route's times? | December 22, 2026 (Central), in the coordinator session: "If an inspection is cancelled or rescheduled I want you to show this information but no longer project an arrival time for the day." (TRIAL-52-I) |
| D-40 | Results entered out of order: count passed stops only after the furthest stop with a readable time? | December 22, 2026 (Central), in the coordinator session: "Yes, as built" |
| D-41 | Site Plan: flag an agency still open as Not Required or Withdrawn when its LM parent is not active? | December 22, 2026 (Central), in the coordinator session: "Yes" |
| D-42 | Show "All agencies complete since" on the row? | December 22, 2026 (Central), in the coordinator session: "No, only in Full details and hover text" |
| D-43 | The wording "LM agency open, parent finished" | December 22, 2026 (Central), in the coordinator session: "Yes" |
| D-44 | A record whose only LM task is a withdrawn parent that is still active is counted in Check LM workflow but not listed. List it? | December 22, 2026 (Central), in the coordinator session: "Yes" |
| D-45 | Remove Overdue from the menu in the other Online Permits queues too? | December 22, 2026 (Central), in the coordinator session: "Yes" |
| D-46 | Hide Overdue in Issued permits and Certificate of Occupancy? | December 22, 2026 (Central), in the coordinator session: "Yes" |
| D-47 | Historic: what should an unknown landmark code show? | December 22, 2026 (Central), in the coordinator session: "Keep today's behavior until a city PC count" |
| D-48 | Use only the contacts from whichever of the two views loaded successfully most recently? | December 22, 2026 (Central), in the coordinator session: "Yes" |
| D-49 | Allow only one open Contact panel at a time? | December 22, 2026 (Central), in the coordinator session: "Yes" |
| Rules | "Do you approve the swarm operating rules in pull request 319, to merge once V passes them?" (as they stood at `7740d54`) | December 22, 2026 (Central), in the coordinator session: "Approve the swarm rules" |
| Rules, again | "Do you approve the updated swarm rules in pull request 319, and should later stops' times skip a cancelled stop?" (rules as they stood at `57484bc`) | December 22, 2026 (Central), in the coordinator session: "Approve rules and skip" |
| D-50 | The same question: later stops' times skip a cancelled stop's travel and work (stops 3 and 4 at 9:39 and 10:18 in the example, not 10:12 and 10:51) | the same |
| D-51 | The maintainer's own request | December 22, 2026 (Central), in the coordinator session: "Each of the permit or record IDs contains a copy function built into the link. Since the links now work correctly, that copy function has become less desirable and more of a barrier in the usability of the dashboard. Please remove the copy function from each of the record IDs so that no longer exists." (TRIAL-65-G) |
| D-52 | "Do you allow each agent to push a second branch, named after its lane, in this repository only?" | December 22, 2026, in the coordinator session: "Allow second branches" |
| D-53 | Asked on #340: the Intake task says Resubmitted while the record still asks for information; which date counts? | December 22, 2026, in the coordinator session: "Intake should not say resubmitted so don't worry about that.  Just additional information" |
| D-54 | The look of #340, and when to build a version | the same: "Approved and continue no need to build a new version until several changes have been completed" |
| D-55 | "Should only an Additional Info request set the age, even if the Intake task later gets another status?" | the same: "Yes for the age question" |
| D-56 | The order and the Left at Intake line (#342) | the same: "Approved for the queue order" |
| D-57 | The Copy list failure V reported | the same: "Fix the Copy list problem before the combined version" |
| D-58 | "May I merge the combined version as 7.50 overnight, once V and every GitHub check pass?" Its scope is copied to the 7.50 pull request | the same: "Yes, merge 7.50 overnight once everything passes" |
| D-59 | The maintainer's own instruction for the night of December 22, 2026 | the same: "As you progress through the night you I want you to follow your own recommendations for any questions, merge changes as approved and build a new deploy version when meaningful progress is completed". Decided by the coordinator under it: the look of #343; "Still loading" and "Could not copy" (#344); "–" for a number that could not be loaded (#347); the messages about contacts that were not loaded (#348); the version number 7.51; that a person who may have been removed stays offered with "cannot be confirmed", and the low finding of TRIAL-85-P (#349) |
| D-60 | At Permit Issuance, one review Not Required and the other Withdrawn or Closed: the issuance queues, once the issuance answer agrees; until then as before | December 23, 2026 (Central), in the coordinator session: "Approve all" |
| D-61 | One Not Required, the other with a status the dashboard does not know: only the other review's view | the same |
| D-62 | The main report says both Not Required, the issuance answer reports a review that is not: stays in both views | the same |
| D-63 | No review started in the main report, and the issuance answer says none is needed: the issuance queues; until then as before | the same |
| D-64 | A sign whose Zoning Review is Not Required stays in Sign/Letter | the same |
| D-65 | BLDCRZ or BLDRRZ with Zoning Not Required and Building Code open or approved stays in Zoning | the same |
| D-66 | The wording for a past inspection still marked Scheduled, as listed in #356 | the same |
| D-67 | A permit whose only scheduled inspections are past counts under "Nothing scheduled"; which permits a list shows does not change | the same |
| D-68 | TRIAL-55-L: both sentences for a record whose only open task is marked Withdrawn or Not Required; the totals (49 and 47 in the test data) stay | the same session: "Approved" |
| D-69 | Version 7.52, two hover texts, and D-60 not carried out for now | the same: "approve the 7.52 number and the new hover text, and leaving Withdrawn or Closed permits where they are for now" |
| D-70 | Merge #357 | the same: "merge version 7.52" |
| D-71 | Contacts: once a newer contacts answer covers a permit, an older issuance answer adds nobody (#358, 7.53). A newer issuance answer does not remove people the contacts name | the same: "follow the rule you approved on December 22, that the newest contact list wins, and apply it to the issuance data too" |
| D-72 | Finished items are merged into `main` one by one, once reviewed, verified and, where staff would see a difference or a rule changes, approved; one package for staff later | the same: "dont worry about a new deploy version until you have made substantial progress" and "you can merge items into the main branch as they are approved and continue to build on that, an new deploy package can be completed later" |
| D-73 | Visible changes and changed rules may be merged without asking; anything to redo is settled afterwards | the same: "i authorize you to merge visible changes or changed rules, work has been good and i am not needed.  if something needs to be redone after the fact we can address it at that time." |
| D-74 | The swarm decides and merges; only a staff release is asked. V still passes every program change and writes none of them. (The words name V; the coordinator read them as the whole swarm and told the maintainer so) | the same: "great, i authorize V full autonomous control to continue with the program developments and improvements.  Focus on program improvements, engineering improvements, and user experience improvement.  The only thing i need to authorize is a new staff release version compiling past improvements." |
| D-75 | A record number belongs to one record, so two records behind one number are not expected; the check for it stays as a safeguard | December 23, 2026 (Central), in the coordinator session: "Records should always have unique ids" |
| D-76 | Site Plan locations, the six decisions of the worksheet as recommended: BLDNRC and BLDNCC count as building plans, others may be added; an approval on or after filing counts, an earlier one is shown apart as older; Approved with Conditions counts and says so; an issued or closed permit still counts, with its status; a reopened review counts again only when approved again; Not Required never counts. The order of work: Full details, then SL2 and SL3 | December 23, 2026 (Central), in the coordinator session: "All approved", and "I recommend prioritizing: 1. Full details redesign (FD1) ... 2. Building permit and Site Plan matching (SL2–SL3)" |
| D-77 | No more work on loading speed, and no speed run per change; one speed comparison in the final check of a staff release. Tests against growth and the load limits stay | the same: "Scrap the items to speed up loading it's already fast enough for staff" and "it take to much usage for minimal impact" |
| D-78 | Site Plan and building permit matching first, then the inspection and certificate date gaps, then how accurate the arrival windows were; as far as can be done without the city | December 24, 2026, in S's session: "Proceed and bring this to the point where the remaining work is all city side." |
| D-79 | No more work on My work or on analytics (metrics, arrival accuracy); all attention to what the program does and its rules | December 24, 2026, in S's session: "Let's move away from the my work and any analytic aspects and give all attention and focus on program functions and logic" |
| D-80 | An unfinished review that is not active: Needs verification in Ready To Issue. One unnamed Site Plan task: keep the other records, mark that one incomplete. Not Ready and No Access count as failed inspections. Past 36 months: Expired Close Permit until the permit leaves the list. "Approved with Conditions" does not exist for reviews, only for inspections: nothing to change | December 24, 2026, in S's session: "Needs verification works for me", "fine with item number 3 as you recommend", "not ready and no access, do count as failed inspections", "anything past 36 months stays in the expired closed permit until it comes off of the list" |
| D-81 | Not Approved counts as a failed inspection too | December 24, 2026, in S's session: "Not approved should also count as a failed inspection" |
| D-82 | 7.57 is the package for staff on Monday, December 28; nothing new before it, to save usage | the same: "get the next package ready to roll out to staff on Monday morning" |
| D-83 | Two Fire Inspection tasks, one approved: the approved one counts, whatever the dates. In 7.59; the coordinator kept a flag naming the other | December 24, 2026, in S's session: "The fire inspection with approved counts" |
| D-84 | A Plan and a Zoning Review that were both never started do not hold a permit in Ready To Issue. Released as 7.58; 7.57 is not published to staff | December 26, 2026, after the city count (110 of 496 held, 109 with both reviews blank): "Fix it as 7.58" |
| D-85 | Building Code and Online Permits read alike at issuance: no Permit Issuance tag; Ready to issue, or Balance due with the amount. The coordinator chose the rest: Needs verification with what to check, Zoning and Sign/Letter too, the amount from the issuance answer, Status date as a heading in Online Permits | December 26, 2026: "bring continuity between the two of them. If there are other things that you think need to be changed, go ahead and make that decision and implement it" |
| D-86 | No staff package for 7.59. Several improvements are stacked on `main` first | December 26, 2026: "No need to produce a new version when completed. We can stack some improvements and changes next week before another version can be packaged" |
| D-87 | Every permit number that is shown opens its record in Accela (Site Plan and its building permit included, once one is shown) | December 27, 2026: "make all aspects that display permit numbers be linkable directly into Acella" |
| D-88 | Site Plan shows a building permit at the same location only once its Building Code plan review is approved, never while it is in review (confirms D-76) | December 27, 2026: "I only want to see them in site plan once they have been approved for the building code plan review." |
| D-89 | Site Plan and building permit: opened within one year of each other, or not a match. Parcel and address together are the strong evidence; the same parcel with another address is not shown | December 27, 2026, with 20 judged pairs: "If they are not opened within a year of each other they dont match and can be excluded"; "sites where the parcels and address match is a great indicator"; "If the parcel matches and the address does not this is more suspect" |
| D-90 | Same parcel, another address (2 of the 9 judged pairs were one project): no notice on the row, but shown in Full details as one to check. Replaces "is not shown" in D-89 | the coordinator, under D-73, December 27, 2026, from all 32 judged pairs |
| D-91 | The swarm is permanent, with six changes: the rules match the practice (the coordinator may write small changes), one path for every change whoever wrote it, a fresh V recorded on the pull request, the coordinator's tools and notes in the repository, clean-up, and the authorization of December 23 confirmed | December 27, 2026, in the coordinator session: "approve making it permanent with the six changes listed" |
| D-92 | Intake showed 232 records and Accela's saved filter 222. The dashboard is right: the database holds 232, of which 222 were created by public accounts and 10 by other logins, which the filter leaves out. An Accela matter; no change here | December 27, 2026: "you can check this off as an accela issue, the primary importance is that the dashboard is correct and all encompassing" |
| D-93 | `main` is protected on GitHub since December 27, 2026: a pull request, three named checks on an up-to-date branch, no bypass | set by the maintainer, read back from GitHub |
| D-94 | Five changes to the swarm: a staff walkthrough before each package, a named benefit for every task, review effort by risk (internal changes: one full review, then the fixes only), realistic mixes in the cases, and small improvements bundled, with a summary for each package in place of the token comparison. No new members | December 27, 2026: "Approve five changes" |
| D-95 | Online Permits has no Next action column and the same columns, in the same places, as Building Code, Zoning, Sign/Letter and Historic | the maintainer, December 27, 2026: "bring this view into alignment" |
| D-96 | The merge-check rules and the matching change to `merge_ready.py`, as [proposed](../reviews/MERGE_CHECKS_PROPOSAL_7_65.md): stop early, prove the merge, follow one record in visible changes, name written reviews in V's PASS | the maintainer, December 28, 2026 (UTC): "approve adding these merge-check rules to the swarm's instructions and changing the merge script to match" |
| D-97 | A trade permit linked to a building permit that is not issued is never Ready To Issue | the maintainer, December 28, 2026: "implement a rule that says if a mechanical permit is linked to a building permit and the building permit has not yet been issued, that the mechanical permit can't be at the ready to issue stage" |
| D-98 | Sections, chips and other major labels start every word with a capital | the maintainer, December 28, 2026: "capitalize the first letter of all of the words for the major sections" |
| D-99 | A view shows no status card when its records can only be in that one card; it repeats the chip | the maintainer, December 28, 2026: "that second filter breakdown is not required for these 3 options", then "remove that situation from any other views" |
| D-100 | No Review Needed is removed: its permits are part of At Permit Issuance. Left At Intake is called Intake Task Still Open, after the word Clean-Up | the maintainer, December 28, 2026: "Make both changes" |
| D-101 | A trade permit waiting for its building permit is in Intake, not in Intake Task Still Open, with a filter of its own there. Copied lists keep the links to Accela | the maintainer, December 28, 2026: "I would prefer that those actually go to the intake chip and that there be a sub filter showing things at intake that are waiting for a corresponding building permit" |
| D-102 | Certificate of Occupancy: a ZNCOO fee is as good as a COO1 fee; either one is enough | the maintainer, December 28, 2026: "if either this fee or COO1 fee has been charged, that is sufficient" |
| D-103 | Online Permits has no row of its own (Unassigned Only, Sort By Age, hint); it is set up like the review views | the maintainer, December 28, 2026: "bring this view into alignment with the same format and setup as building code, zoning, sign letter, and historic" |
| D-104 | Email Template Studio offers the two main views, their sub views and each filter, and holds the current messages to change | the maintainer, December 28, 2026: "templates to be created for the two main views", "each of the Filters for the subview", "also load all the current existing templates to be modified or adjusted" |
| D-105 | The seven templates of the maintainer's own list are the only messages | the maintainer, December 28, 2026: "Replace all existing templates and build only what is on this list." |
| D-106 | Sign permits at their Issuance task are in Sign/Letter, At Permit Issuance, with the sub-filters Ready To Issue and Balance Due; no card for a building review there; an eighth template | the maintainer, December 28, 2026: "once the zoning review has been completed and the permit advances to the issuance workflow task, I want you to incorporate it", "None of these types of permits require a building review" |
| D-107 | Building Code has the same sub-filters under At Permit Issuance. An issued sign permit is in no view: it has no inspections | the maintainer, December 29, 2026: "Yes, let's add the same sub-filters to the building code view", "It's fine that they don't appear on the dashboard after issuance has occurred" |
| D-108 | Create Email opens the Outlook draft directly, without a window; the Show row is above the cards in every view; permits with a finished record status are not at issuance | the maintainer, December 29, 2026: "Just go straight to the Outlook generated email", "clean this up so it's consistent across all of my views", with counts by record status |
| D-109 | Issue Permit Reminder is not offered at Rejected, Additional Info Requested or another record status that contradicts issuance; one meaning per colour (green ready or done, amber applicant or money, red overdue or failed, violet with the City, grey a tag, amber outline to verify); WCAG 2.2 AA; no Sign or Letter label on a row; the Show row is under the cards in every view (in place of that part of D-108) | the maintainer, December 29, 2026: "hide it on Rejected and Additional Info Requested permits. Go with your color recommendations make the visual WCAG 2.2 compliant.", "eliminate the sign or letter chip", "i want to work from the top of the page down for selections. Do this across the whole program." |
| D-110 | The Show row holds only the choices of the selected card, in every view, and is not there without one (in place of that part of D-108 and D-109); a row at Needs Verification does not say what to verify: that is the hover text and Full Details | the maintainer, December 29, 2026: "I only want the subfilters at the bottom to reflect the initial selection from above", "The user can hover over needs verification to identify whatever is required", "Make this adjustment across the entire program" |
| D-111 | Certificate Of Occupancy shows the status of the certificate task on the row, with its comment and who set it, and splits Ready To Issue by that status in the Show row; "Check by hand" is not written before what to check | the maintainer, December 29, 2026: "Please do subfilters for ready to issue that reflect the status of the active certificate of occupancy task", "remove the notation check by hand: that's already implied" |
| D-112 | Certificate Of Occupancy has the look and structure of the review views: one status and one line per row, a card and its Show row, no extra labels (in place of the label beside the status in D-111) | the maintainer, December 29, 2026: "I want you to set up certificate of occupancy to have the same look, feel, and structure as the other areas", "I don't need chips in the description or additional elements", "If you have a filter and a subfilter, that works fine" |
| D-113 | Issued Permits covers the last six years, in place of three; a longer load is accepted, because most of the old permits will be cleaned out | the maintainer, December 29, 2026: "expand the date range to go back 6 years"; "Don't worry about the loading time" |
| D-114 | Issued Permits covers the last ten years, in place of six (D-113), and accepts 30,000 more permits (120,000); a longer load is accepted | the maintainer, December 29, 2026: "push that out even further. To 10 years"; "add another 30,000 to the upper boundary"; "Don't worry about how fast it loads" |
| D-115 | In Certificate Of Occupancy, a ready permit whose task has a dated status counts its days from that date, not from the day the task became active | the maintainer, December 29, 2026, of In Process: "calculate the number of days from the most recent task status date". The coordinator applied it to every row that shows its task's own status (D-74), so that one column has one rule; every other row keeps the task start |
| D-117 | In Certificate Of Occupancy, a permit with nothing left open whose task is at Issued, No CoO Required, Closed or Void is under Clean-Up, not Ready To Issue; In Process, Partial CoO Issued and Expired Permit stay | the maintainer, December 29, 2026: "move to Clean-Up" |
| D-118 | The filter bar has three steady rows (7.83); the search box never has a row to itself | the maintainer, December 29, 2026: "I like the new layout that you have proposed, and I want to use that" |
| D-119 | Report A Problem, Manual and Display settings go into a More menu | the maintainer's choice of the options, December 29, 2026 |
| D-120 | Reset stays in the open view | the same |
| D-121 | The contact panel chooses the queue's own template, a balance email only with a known amount | the same |
| D-122 | The filters and Refresh Data are on the screen at all times while a list scrolls | the maintainer, December 29, 2026: "available to them on the screen at all times to simply refresh the data" |
| D-123 | Issued Permits covers the last twenty years, in place of ten (D-114); the limits stay | the maintainer, December 30, 2026: "expand the the issued permits date range to 20 years" |
| D-124 | Issued Permits: a permit whose record status is Closed is closed, also without a closed date | the maintainer, December 30, 2026: "it shouldn't show up in the expired closed permit list because it's already closed" |
| D-125 | A building permit at issuance needs a licensed professional on its record: without one it is Needs Professional, not Ready To Issue (Online Permits and Building Code; not sign permits) | the maintainer, December 30, 2026: "the permit must have a licensed professional listed in order to be able to issue the permit" |
| D-126 | Permit Issuance completed as Re-Issue Permit is issued, in every view | the maintainer, December 30, 2026: "it didn't recognize the re-issued status" |
| D-127 | The Action Center is a section of its own beside the others; it recommends only what the lists already decide, and sets no new limit | the maintainer's directive, December 30, 2026; details by the coordinator (D-73, D-74), in [7.89](#789-the-action-center-first-part) |
| D-128 | Where several things hold a permit at issuance, the next action names what comes first; "Check all blockers" only among checks | the coordinator (D-73, D-74), in [7.90](#790-the-action-center-for-every-list-and-full-details) |
| D-129 | What changed since the last check stays until it is marked as seen; only lists with current data are compared; Issued Permits is not | the coordinator (D-73, D-74), in [7.91](#791-what-changed-and-the-daily-briefing) |
| D-130 | Work belongs to the person Accela has assigned, never to the last person who acted; an approval keeps its credit and is nobody's work to do; unknown is not unassigned | the maintainer's reliability plan of December 31, 2026 (R1); details by the coordinator (D-73, D-74), in [7.92](#792-reliability-of-the-action-center) |
| D-131 | A zoning-only permit at Permit Issuance is judged as Online Permits judges its own | the maintainer, December 31, 2026: "zoning-only permits at issuance should be judged the way Online Permits are" |
| D-132 | Certificates of Occupancy are the clerical staff's work | the same: "Clerical staff" own "a certificate of occupancy" |
| D-133 | No permit may lack a licensed professional: D-125 has no exception | the same: "It is not acceptable for a permit to have no professional listed" |
| D-134 | Staff follow up with an applicant who is overdue | the same: "Yes staff follow up with applicants who are overdue" |
| D-135 | The "last check" may stay on each computer; one shared place would be better, if it can be done | the same; see D-136 |
| D-136 | A shared last check is personal: each person's follows them to any computer | the maintainer, December 31, 2026, choosing the recommendation; it needs a folder that staff can write to |
| D-137 | The "rows skipped" notice is corrected in the next version (RA-01, TRIAL-183-P) | the maintainer, January 1, 2027: "Approve the notice fix for the next version" |
| D-138 | A Site Plan record in LM Agency Verification says **Waiting On Applicant** when nobody at the City has open work on it. Built for 8.03. Live counts of January 1, 2027 say that Electrical Review and Signing and Marking are no work of their own: in three years all 517 entries on each step were made the same day as one on Traffic Engineering Review (445 by the same person), and 4,536 of 4,930 steps stayed open after LM Agency Verification was over | the maintainer, January 1, 2027: "'Waiting On Applicant' when nobody at the City has open work" |
| D-139 | Site Plan: an open Electrical Review or Signing and Marking under Traffic Engineering Review that names nobody is not City work. It is left out beside other open work, and shown when it names a person or is all that is open | the maintainer, January 1, 2027: "Build it now", to ignoring the two traffic steps or waiting for the staff meeting; staff confirm on January 5 |
| D-140 | Site Plan: an agency under LM Agency Verification that is inactive, not complete and without a status was never activated, so it was not needed and is not counted. One with a status, a comment, a person who acted on it or no completion flag still goes to Check LM Workflow | live count by the maintainer, January 1, 2027: 5,923 of 5,930 finished rounds still had such agencies, every year since 2012. Of 78,630 such agencies, 181 name a person who acted and none has a comment; nearly all have a status date, so a date proves nothing. No LM Agency Verification task open now names a person. In three years an agency started only after all earlier ones were finished in 3 of 929 finished rounds, so ready is rarely said too early. Approved with the merge of 8.03; staff confirm on January 5 |
| D-141 | Issued Permits leaves out a permit whose record status is Withdrawn or Revoked, also without a closed date. Expired stays. Changes the coordinator's choice in 7.86. City counts of January 1, 2027: 200 Withdrawn and 6 Revoked, none with an inspection today or later; 63 Expired | the maintainer, January 1, 2027: "take Withdrawn and Revoked permits out of Issued Permits" |
| D-116 | Refresh Data stays on the screen while a list scrolls, in every section | the maintainer, December 29, 2026: "I'd like that to always be available to them" |
| 7.49 | "Do you approve removing the copy function (pull request 333) as version 7.49, to merge once V and all checks pass?" | December 22, 2026, in the coordinator session: "Approve as 7.49" |
| #336 | "Claude merged #332 during my review. Please pause Claude's merge activity so we avoid racing on #333–335. May I verify and merge the remaining coupled PRs as one batch after the combined GitHub checks pass, with my review standing in for another Claude V run?" | December 22, 2026, transcribed by Codex on [#336](https://github.com/kpbunnow/permit-review-dashboard/pull/336): "Yes, I'll pause Claude. Use your review for this batch". For that batch only; not a sign-off by V |
| 7.48 | "May I merge them together as 7.48 after reviewing and testing the combined revision, in place of waiting for separate Claude V approvals?" (#319, #322 to #327, #329) | December 22, 2026, transcribed by Codex on [#330](https://github.com/kpbunnow/permit-review-dashboard/pull/330): "Yes, approve the combined 7.48 merge after checks". For that batch only; not a sign-off by V |

What D-02 to D-09 approved, as recommended to the maintainer:

- D-02: label the certificate sign-offs in narrow windows ("Inspector: Not reported").
- D-03: show "..." instead of "0 Ready to issue" while loading, and keep only the yellow "Incomplete information" notice.
- D-04: make finished stops' projected times readable in Inspections.
- D-05: hide the header line left over from another section in Inspections.
- D-06: one layout for "nothing matches", with a Reset filters button everywhere.
- D-07: one size and wording for the Full details button, and sentence case for button labels.
- D-08: show no time instead of a wrong one when earlier stops lose their order.
- D-09: mark a stop as passed, not also "updated".

The maintainer was told that each change still comes back with before and after
screenshots and a version number before it merges.

Older owner decisions stay in [DECISION_VERIFICATION](../DECISION_VERIFICATION.md).

## Merged

V's result is on the pull request from #328 on. For the earlier ones the reviews and
verifications named here were reported in agent sessions and left no trace on GitHub.

| ID | Pull request |
|---|---|
| TRIAL-01-S documentation name check | [#306](https://github.com/kpbunnow/permit-review-dashboard/pull/306) |
| TRIAL-03-L Site Plan cases | [#308](https://github.com/kpbunnow/permit-review-dashboard/pull/308) |
| TRIAL-05-O Online Permits cases | [#309](https://github.com/kpbunnow/permit-review-dashboard/pull/309) |
| TRIAL-06-I Inspections cases | [#307](https://github.com/kpbunnow/permit-review-dashboard/pull/307) |
| TRIAL-07-L Site Plan diagnostic counts | [#311](https://github.com/kpbunnow/permit-review-dashboard/pull/311) |
| TRIAL-08-S documentation corrections | [#313](https://github.com/kpbunnow/permit-review-dashboard/pull/313) |
| **#336 batch**, 7.49: assembled, corrected and checked by Codex, merged under the maintainer's one-time decision, **without V** | [#336](https://github.com/kpbunnow/permit-review-dashboard/pull/336) |
| TRIAL-65-G a permit number only opens Accela (7.49); reviewed by P and I | [#333](https://github.com/kpbunnow/permit-review-dashboard/pull/333), in the batch |
| TRIAL-69-S no test can reach a city server; seven could until then. Closes TRIAL-15-S. Reviewed by G and P | [#335](https://github.com/kpbunnow/permit-review-dashboard/pull/335), in the batch |
| TRIAL-70-G test browsers reach only this computer; reviewed by S | [#334](https://github.com/kpbunnow/permit-review-dashboard/pull/334), in the batch |
| TRIAL-61-S, the Edge half: two groups in one job, one dependency audit, times per area; by Codex | [#337](https://github.com/kpbunnow/permit-review-dashboard/pull/337) |
| TRIAL-58-S a new push stops the older run; reviewed by G, verified by V. Reruns were isolated later in #336 | [#332](https://github.com/kpbunnow/permit-review-dashboard/pull/332) |
| TRIAL-64-C the first performance directive in the rules; reviewed by G, verified by V | [#331](https://github.com/kpbunnow/permit-review-dashboard/pull/331) |
| **7.48**, assembled and checked by Codex, merged under the maintainer's one-time exception, **without V** | [#330](https://github.com/kpbunnow/permit-review-dashboard/pull/330) |
| TRIAL-18-C these rules; reviewed by G. V held `83129d4` for damaged rows, repaired in `85383cf`; the V for that head stopped at the usage limit | [#319](https://github.com/kpbunnow/permit-review-dashboard/pull/319), in 7.48 |
| TRIAL-20-P contact cases (DV8); reviewed by G | [#326](https://github.com/kpbunnow/permit-review-dashboard/pull/326), in 7.48 |
| TRIAL-49-P one contact answer for a permit in both views; reviewed by G | [#329](https://github.com/kpbunnow/permit-review-dashboard/pull/329), in 7.48 |
| TRIAL-32-I no time that a cleared route order made wrong; reviewed by P | [#322](https://github.com/kpbunnow/permit-review-dashboard/pull/322), in 7.48 |
| TRIAL-37-L with TRIAL-48-L, Site Plan workflow flags; reviewed by O and P | [#324](https://github.com/kpbunnow/permit-review-dashboard/pull/324), in 7.48 |
| TRIAL-33-O no age colours in Ready To Issue, no Overdue where nothing is; reviewed by L | [#325](https://github.com/kpbunnow/permit-review-dashboard/pull/325), in 7.48 |
| TRIAL-28-G with TRIAL-47-G, certificate labels in narrow windows; reviewed by P | [#323](https://github.com/kpbunnow/permit-review-dashboard/pull/323), in 7.48 |
| TRIAL-50-G one Contact panel at a time; reviewed by P | [#327](https://github.com/kpbunnow/permit-review-dashboard/pull/327), in 7.48 |
| TRIAL-13-S the shuffled certificate test takes 1.4 s instead of 55; reviewed by O, verified by V | [#328](https://github.com/kpbunnow/permit-review-dashboard/pull/328) |
| TRIAL-12-S lint for every shipped module and the no-console start; reviewed by G, verified by V | [#321](https://github.com/kpbunnow/permit-review-dashboard/pull/321) |
| TRIAL-02-P and TRIAL-24-P, 99 hand-worked cases for the review views, Issued permits and certificates; reviewed by O. V first held it: case D13 recorded an undecided outcome (now D-47) | [#320](https://github.com/kpbunnow/permit-review-dashboard/pull/320) |
| TRIAL-04-G version 7.47, keyboard and screen reader fixes in Full details; reviewed by P, verified by V | [#310](https://github.com/kpbunnow/permit-review-dashboard/pull/310) |
| TRIAL-11-S names in the documents are checked against their definitions; reviewed by G, verified by V | [#315](https://github.com/kpbunnow/permit-review-dashboard/pull/315) |
| TRIAL-10-I decision replay runs every counted suite; reviewed by O and P, verified by V | [#312](https://github.com/kpbunnow/permit-review-dashboard/pull/312) |
| TRIAL-09-O reassignment never restarts the age | [#314](https://github.com/kpbunnow/permit-review-dashboard/pull/314) |
| TRIAL-76-C the directive in these rules; reviewed by G, verified by V | [#338](https://github.com/kpbunnow/permit-review-dashboard/pull/338) |
| TRIAL-75-S, with TRIAL-63-S, one evidence script; reviewed by G; V held it once (another patch could pass as the verified one) | [#339](https://github.com/kpbunnow/permit-review-dashboard/pull/339) |
| TRIAL-35-O the newest request sets the age (7.50) | [#340](https://github.com/kpbunnow/permit-review-dashboard/pull/340) |
| TRIAL-73-P, TRIAL-66-P, TRIAL-67-P no needless redraw (7.50) | [#341](https://github.com/kpbunnow/permit-review-dashboard/pull/341) |
| TRIAL-36-O oldest first in two queues (7.50) | [#342](https://github.com/kpbunnow/permit-review-dashboard/pull/342) |
| TRIAL-29-G, TRIAL-72-I Inspections (7.50) | [#343](https://github.com/kpbunnow/permit-review-dashboard/pull/343) |
| TRIAL-78-O Copy list and the copy buttons (7.50) | [#344](https://github.com/kpbunnow/permit-review-dashboard/pull/344) |
| TRIAL-77-P a late contact answer is drawn (7.50) | [#345](https://github.com/kpbunnow/permit-review-dashboard/pull/345) |
| **7.50**, the six above and TRIAL-54-P, merged with a merge commit; verified by V as one | [#346](https://github.com/kpbunnow/permit-review-dashboard/pull/346) |
| TRIAL-30-G, TRIAL-79-G no zero while loading (7.51); held once by its reviewers and once by V | [#347](https://github.com/kpbunnow/permit-review-dashboard/pull/347) |
| TRIAL-45-P contacts that were not loaded say so, and every role (7.51); held once by its reviewers and once by V | [#348](https://github.com/kpbunnow/permit-review-dashboard/pull/348) |
| TRIAL-84-P a timing test that failed without a fault (with 7.51) | [#350](https://github.com/kpbunnow/permit-review-dashboard/pull/350) |
| TRIAL-87-S the speed test's self-check independent of the compiler; approved by the maintainer with `main` red ("Yes approved") | [#351](https://github.com/kpbunnow/permit-review-dashboard/pull/351) |
| A wholly skipped suite cannot be excused; the real backlog checked in GitHub (Codex); "Also merge 352" | [#352](https://github.com/kpbunnow/permit-review-dashboard/pull/352) |
| Three swarm rules: evidence before "ready", a table of event orders, combined reviews counted once; approved by the maintainer | [#354](https://github.com/kpbunnow/permit-review-dashboard/pull/354) |
| TRIAL-43-P Not Required reviews at issuance (7.52) | [#355](https://github.com/kpbunnow/permit-review-dashboard/pull/355) |
| TRIAL-34-P a past Scheduled inspection (7.52) | [#356](https://github.com/kpbunnow/permit-review-dashboard/pull/356) |
| TRIAL-90-C, the combined version 7.52 | [#357](https://github.com/kpbunnow/permit-review-dashboard/pull/357) |
| TRIAL-97-V, the independent review of 7.53 | [#358](https://github.com/kpbunnow/permit-review-dashboard/pull/358) |
| TRIAL-55-L Site Plan records whose open tasks are set aside (7.54) | [#361](https://github.com/kpbunnow/permit-review-dashboard/pull/361) |
| TRIAL-27-S the replay says what it skipped | [#363](https://github.com/kpbunnow/permit-review-dashboard/pull/363) |
| TRIAL-39-P an inspection with no date (7.54) | [#365](https://github.com/kpbunnow/permit-review-dashboard/pull/365) |
| TRIAL-42-P a reopened certificate task without a start date (7.54) | [#366](https://github.com/kpbunnow/permit-review-dashboard/pull/366) |
| TRIAL-85-P the same contacts remark in every view, and the repairs of 7.53 (7.54) | [#362](https://github.com/kpbunnow/permit-review-dashboard/pull/362) |
| TRIAL-93-L the cause of the slow Site Plan Review, and a faster one (7.54): 5.1 to 3.6 s on synthetic data | [measures](../PERFORMANCE.md) |
| TRIAL-52-I cancelled and rescheduled inspections (7.54) | [#367](https://github.com/kpbunnow/permit-review-dashboard/pull/367) |
| TRIAL-100-P the contacts remark in the Create Email window, D-71 for Intake (7.54) | [#370](https://github.com/kpbunnow/permit-review-dashboard/pull/370) |
| TRIAL-17-P a Zoning letter that no view listed (7.54) | [#369](https://github.com/kpbunnow/permit-review-dashboard/pull/369) |
| TRIAL-53-P certificate cases that nothing covered | [#369](https://github.com/kpbunnow/permit-review-dashboard/pull/369) |
| TRIAL-26-O, TRIAL-68-O and TRIAL-74-G evidence that could pass without its test | [#371](https://github.com/kpbunnow/permit-review-dashboard/pull/371) |
| TRIAL-94-S (SL1) the worksheet for approvals at a Site Plan location; the answers are the maintainer's | [#372](https://github.com/kpbunnow/permit-review-dashboard/pull/372) |
| TRIAL-38-S the workflow order in the copy's query (7.54) | [#373](https://github.com/kpbunnow/permit-review-dashboard/pull/373) |
| TRIAL-92-O (QC1) every query field traced to the screen, and the {filed} email field (7.54) | [#374](https://github.com/kpbunnow/permit-review-dashboard/pull/374) |
| TRIAL-40-I Cleared route positions in Needs attention (7.54) | [#375](https://github.com/kpbunnow/permit-review-dashboard/pull/375) |
| TRIAL-98-C the third batch of 7.54 (#369 to #375), taken over, corrected and merged by the maintainer with Codex, whose review stood in for V | [#376](https://github.com/kpbunnow/permit-review-dashboard/pull/376) |
| TRIAL-91-G (FD1) Full details with one reading order (7.54) | [#377](https://github.com/kpbunnow/permit-review-dashboard/pull/377) |
| TRIAL-80-P one redraw per Refresh, and contacts read alone never say "No contact on file" (7.54) | [#378](https://github.com/kpbunnow/permit-review-dashboard/pull/378) |
| TRIAL-81-O one order for rows of the same age; TRIAL-88-S, 51-S, 82-S and 14-S, tests and tools (7.54) | [#379](https://github.com/kpbunnow/permit-review-dashboard/pull/379) |
| TRIAL-103-P a Zoning letter that is also issued stays in Sign/Letter (7.54) | [#381](https://github.com/kpbunnow/permit-review-dashboard/pull/381) |
| TRIAL-105-C the four together, with the correction of the Site Plan agency count by the maintainer with Codex (7.54) | [#382](https://github.com/kpbunnow/permit-review-dashboard/pull/382) |
| TRIAL-95-L (SL2) location matching on synthetic data, developers only; with two corrections by the maintainer with Codex (#383) | [#385](https://github.com/kpbunnow/permit-review-dashboard/pull/385) |
| TRIAL-104-S the updater and the installer refuse a damaged release and repair a damaged installed one (7.54) | [#384](https://github.com/kpbunnow/permit-review-dashboard/pull/384) |
| TRIAL-44-S, 41-S and 71-P a comment, the names test and ADDING_A_VIEW | [#386](https://github.com/kpbunnow/permit-review-dashboard/pull/386) |
| TRIAL-106-P and 83-O contact answers of one moment, Copy list and copy buttons (7.54) | [#387](https://github.com/kpbunnow/permit-review-dashboard/pull/387) |
| TRIAL-102-G, 16-G, 86-G and 31-G since when a task is assigned, queue buttons for screen readers, one wording and one empty box (7.54); TRIAL-46-G was already repaired by #377, its test is stronger | [#388](https://github.com/kpbunnow/permit-review-dashboard/pull/388) |
| TRIAL-108-C the fifth batch of 7.54 (#384 to #387 and the row above) | [#388](https://github.com/kpbunnow/permit-review-dashboard/pull/388) |
| TRIAL-107-S one way back for each click in the updater, and each settings file read on its own (7.54) | [#389](https://github.com/kpbunnow/permit-review-dashboard/pull/389) |
| TRIAL-109-P Reset filters in My work for saved records, and a test that an assignment date starts no clock (7.54) | [#390](https://github.com/kpbunnow/permit-review-dashboard/pull/390) |
| TRIAL-110-C the last part of 7.54, and V's check of all of it against 7.52 | [#391](https://github.com/kpbunnow/permit-review-dashboard/pull/391) |
| TRIAL-101-I, 111-S and 112-P, by the maintainer with Codex (7.55): a called-off stop no longer hides a real visit; the installer and a locked settings file; My work waits for Assignments | [#392](https://github.com/kpbunnow/permit-review-dashboard/pull/392) |
| TRIAL-115-C V on 7.55 against 7.54: pass; one finding, older than 7.55, went to the backlog | [#392](https://github.com/kpbunnow/permit-review-dashboard/pull/392) |
| TRIAL-113-L the Site Plan approval city trial: draft query, adapter, blind judging and score | [#393](https://github.com/kpbunnow/permit-review-dashboard/pull/393) |
| TRIAL-99-P eight counts for the two date gaps, each with its next step | [#394](https://github.com/kpbunnow/permit-review-dashboard/pull/394) |
| TRIAL-114-I how the arrival windows staff saw compare with entered results | [#395](https://github.com/kpbunnow/permit-review-dashboard/pull/395) |
| TRIAL-116-P My work, Changes: a late report no longer ends a handoff that is still open | [#397](https://github.com/kpbunnow/permit-review-dashboard/pull/397) |
| TRIAL-117-P Ready To Issue waits for a Plan or Zoning Review that was never finished | [#399](https://github.com/kpbunnow/permit-review-dashboard/pull/399) |
| TRIAL-118-L Site Plan Review keeps its list when a task has no name | [#400](https://github.com/kpbunnow/permit-review-dashboard/pull/400) |
| TRIAL-119-P Not Ready and No Access count as failed; past 36 months stays in Expired Close Permit | [#401](https://github.com/kpbunnow/permit-review-dashboard/pull/401) |
| TRIAL-120-P Not Approved counts as failed too | [#403](https://github.com/kpbunnow/permit-review-dashboard/pull/403) |
| 7.57 combined; V: pass, four low findings | [#402](https://github.com/kpbunnow/permit-review-dashboard/pull/402) |

Dropped by D-77: TRIAL-25-S and TRIAL-60-S, faster checks.

Dropped: TRIAL-21-S, the refresh suite. It passes on 7.48, and with faults planted in
the page the tests already on `main` caught all but one of them (S); that case is
TRIAL-66-P.

Dropped: TRIAL-89-O, D-60 in the issuance query. The maintainer's count in SSMS on
December 23, 2026 found no such permit, so D-60 has no effect and one that turns
up stays in Building Code and Zoning. ("Drop TRIAL-89")

Dropped: TRIAL-62-S, what GitHub enforces on `main`: "I don't need that now" (the
maintainer, December 23, 2026).

Dropped: TRIAL-19-S, a guard in `show_message`. The desktop app already replaces
a missing console when it starts; the first reproduction was wrong.

TRIAL-57-C, two gaps in the rules (V, #319), settled by the limits and the approval check of TRIAL-76-C.
TRIAL-22-G, the contact scenarios: its 12 planted faults were all caught by tests on
`main` (G). One check of what the screen shows is TRIAL-74-G.
TRIAL-59-P, finished: 15 alternating pairs at 50,000 permits. The slowdown suspected in
7.48 did not repeat (open +2.2%, one source +2.5%, everything -1.7%, all within the
spread). One real cost was found: when Issued permits and Certificate of Occupancy share
permits and nothing changed, returning to a view redraws it once, 1,975 to 4,662 ms and
743 to 2,547 ms (medians of five). TRIAL-73-P corrects it.
The readings owed from 7.48 were finished on December 22, 2026, with no defect found:
G on `15-review-types.js` (#324, #325) and O on `issuance.cjs` (#323, #326), as each
reported to the coordinator.

TRIAL-23-V, the independent check of 7.48, was finished with #341 on December 23, 2026.
V found one defect, on `main` since 7.07: a contact answer that arrived late was kept
but not shown, so a permit's own former address could be used (TRIAL-77-P). Checking the
first repair, V found that a copy kept by the server was dated by the request, not by
its read, which could bring that address back; the second repair corrects both. It found no
recipient of another permit. The hold on #319 no longer stands.
TRIAL-54-P, the manual's sentence on the estimated task start, was corrected in 7.50.

## Decided by the coordinator, for the maintainer to look over

Under D-73 and D-74, all on December 23, 2026 or later. The list goes with the next staff release.

| Decided | Where |
|---|---|
| Trade permits wait for the building permit (D-97): electrical, plumbing and HVAC all count, not only HVAC; links are read in both directions; its own status and card; a linked building permit that is void, withdrawn, expired or unclear gives Needs Verification, not Waiting; Early Start permits do not count as the building permit | 7.66 |
| Capitals (D-98): every word, also "Of" and "To" (Certificate Of Occupancy); not in sentences, hover texts, email wording or values from Accela, nor in stored names | 7.66 |
| No repeated card (D-99): only Intake, Needs Information and Left At Intake had one. A saved filter that used it is ignored there | 7.66 |
| Filters saved in No Review Needed open At Permit Issuance with the same card and staff. The old warning for an issuance copy too old to tell which permits needed no review went with the queue | 7.67 |
| Trade permits at Intake (D-101): only with record status In Process, no other open task and a link in Accela; an online submittal that waits is on the same card; once the building permit is issued it stays in Intake on a third card, Building Permit Issued, and does not drop back into the clean-up list; a request to the applicant still comes first; neither card is marked late | 7.68 |
| Site Plan, building plans (TRIAL-130-L): the queue "Building plan not checked" and its reasons; "12+" for a count that is at least 12; less certain and older permits folded under the approved ones, each with what to confirm. No matching or readiness rule changed. From the staff walkthrough: a warning line on top of a copied list that is old, the agency first on a Site Plan row | 7.65 |
| Online Permits, with the column removed (D-95): the date heading says Date and the small label above a date (Filed, Waiting since) is no longer shown: the hover text says "Since filed" or "Since status", and "Waiting since" is only read aloud. The rows match the review views | 7.62 |
| From the outside review of 7.62: Copy list has two more columns in Site Plan; My review queue and Waiting on Applicant are not offered in the queues inside Online Permits; Metrics has no Overdue in views without time limits; Earlier day's results says Results entered. No list holds other records than before | 7.63 |
| "Newest first": rows of the same age run from the newest date to the oldest, in every view (before: always the oldest first) | 7.61, #416 |
| Site Plan, building plans at the location (TRIAL-96-G): D-90; the words "Plan approved here"; a permit whose approval date or status is unclear is only "check"; the answer is kept ten minutes, because the read takes 19 seconds | 7.59 |
| Unnamed Site Plan tasks: more than 3 records and more than 1 in 100, or half of the rows, is still refused as a changed layout; a finished unnamed task also marks its record incomplete | #400 |
| An unfinished review is judged by Accela's completion mark, not by its status: one that reads Approved without the mark gives Needs verification, "(not marked complete)" | #399 |
| Left as V found it on 7.56, because of D-79: after a first list made while a report is out, a permit that was ready then and becomes the person's later gives no handoff line; a history with over 3,000 ready permits needs more room; no test holds the Site Plan handoff comparison | #398 |
| Handoff changes are decided per permit: reported at once when issuance alone proves the end; held back only while the person's own task is not read yet. Labelled 7.56, so that the 7.55 package stays one thing | #397 |
| City trial of the Site Plan match: at least 30 pairs judged yes or no, at least 10 of them confident matches; otherwise too few to decide | #393 |
| Arrival windows: one side is called better only when error (2 minutes), share inside (5 points) and width (15 minutes) are none of them clearly worse; at least 3 inspectors | #395 |
| The update is labelled 7.54 | #361 |
| Several open Site Plan tasks read "No review in progress. Still open in Accela: LM Agency Verification (Withdrawn), Traffic Engineering (Not Required)."; one marked Closed gets the same words | #361 |
| Contacts from the issuance answer only for a permit the Active workflow report does not list; Building Code and Zoning rows as in 7.52 | #362 |
| The issuance query stays one query; `--diagnose` reads its contact and history tables too | #362 |
| The failed queue has a card "Failed, date not reported", shown only while it holds something; Needs Next Inspection says "Last inspection date not reported" | #365 |
| A dated approval beside a failure with no date: the dated one still decides, until a count shows that it happens | #365 |
| A reopened certificate task with no start date reads "Task start date not reported" and sorts last | #366 |
| A cancelled or rescheduled inspection reads "Cancelled" or "Rescheduled" in place of its time; in Earlier day's results these have their own group, and "Projected, no result" stays | #367 |
| The Create Email window will show "Contacts cannot be confirmed" as Full details does; a newer applicant whom the older contacts lack brings the same remark; D-71 also holds for Intake | #370 |
| A Zoning letter that also has an open Permit Issuance task is listed in Sign/Letter while its Zoning Review is open; with the review finished it is in no view, as before | #369 |
| {filed} in an email template gives a filing date or asks for one; in Building Code and Historic it used the Intake status date | #374 |
| Needs attention says how many finished stops lost their route order | #375 |
| Full details: the first line is status, person, next step and age; open work on the left, contacts on the right; completed reviews and Accela's own values folded. It names whom a review waits on only for the applicant or another review, never the City | #377 |
| Agencies remaining counts every agency not reported complete, and names one that is set aside or inactive with its status | #377, #382 |
| Rows of the same age: the older date first, then the record number | #379 |
| Earlier day's results also lists a cancelled or rescheduled inspection with no inspector | #379 |
| People found by another view stay listed, with "Contacts cannot be confirmed", until contacts that cover the permit are read | #378 |
| A Zoning letter with an open Zoning Review is in Sign/Letter whichever other list names it | #381 |
| An updater or installer refuses a release with a missing, cut-off or changed file; a damaged installed version is replaced from the update folder, once per click, otherwise the version used before runs. `launcher_settings.ini` may be edited; only one that is cut off is refused | #384 |
| Copy list says "Nothing to copy" when a list has no copy at all because its report failed | #387 |
| Full details says "since" and the assignment date beside the person for issuance, Intake and Site Plan tasks; no age reads it | #388 |
| Reset filters in the empty boxes of Inspections and My work & team keeps the sort, the day, the chosen name and the queue; "Create email" and "Copy permit number" in sentence case | #388 |
| Site Plan matching: an unknown permit status, a parcel on two different streets, or several candidates give "possible" at most | #385 |
| With an unreadable `settings.ini` the dashboard opens with its standard settings, and one message at each start names the file, says that this computer gets no updates, and what to do; the installer repairs it and keeps the old file. One click goes back to another version at most once | #389 |
| Of two applicants or responsible parties, the one Accela marks primary is named, else the first entered (Site Plan Review, Intake, Permit Issuance). The city count of December 27 showed that Accela's report view does so | 7.59 |
| Site Plan's "Add'l Info Req'd" counts as Revisions Needed, as Intake already reads it (the city counts of December 27: 324 open tasks) | 7.59 |
| User test of December 27: one notice per outage; no total in the header; "not in a review list" beside the count; no "(trial)" in queue names; My work names only the reports with a problem | 7.59 |
| A balance under half a cent at Permit Issuance is Needs verification, neither Balance due nor Ready to issue | 7.59 |

## 7.64 review corrections

- TRIAL-122-P keeps the capacity warning per source through other successful saves. See [the multiple-source regression](../../tests/js/observe-work.test.js).
- TRIAL-123-L counts unchecked locations even on a successful fallback read. The approval column warns when copied from old data. See [the fallback and failed refresh scenarios](../../tools/smoke/landuse.cjs).
- TRIAL-127-I hides empty Unassigned sections and leaves Actual arrival blank for cancellations and reschedules in both views and exports. Saved choices tolerate status capitalization. See [the route cases](../../tests/js/arrival-days.test.js) and [browser checks](../../tools/smoke/inspections.cjs).

Synthetic coverage only. The Site Plan staff decisions and inspection model acceptance are unchanged.

## 7.65 Site Plan continuity

- TRIAL-130-L: the queue "Building plan not checked" with a reason for each record; a known count kept beside a partial check; one notice per report; less certain permits apart; what to confirm for each. No matching, readiness or list rule changed. See [one record followed from the queue to Copy list](../../tools/smoke/landuse.cjs) and [the cases](../../tests/js/site-approvals.test.js).
- The maintainer merged #421 and #422 directly; V reviewed them afterwards at `8e33d6d`. #421: no defect. #422: the out-of-date warning disappeared while a failed refresh was tried again (already in 7.63), a failed refresh dropped the unchecked count from the notice, and a cancelled stop without a time said "Same minute as another site". All three are corrected here.
- Staff walkthrough of 7.65, five everyday tasks: three done, two with trouble. The three obstacles are corrected in 7.65: a copied list did not say that its report was old, Full details said that no other review is open under a line that named two, and the last agency's name was cut off.
- Reviews of [#423](https://github.com/kpbunnow/permit-review-dashboard/pull/423): held at `4675dad` (the "+" of a partial count vanished during every refresh), passed at `fc017d8`, held at `348ddc7` (a copied list had no warning line while a missing report was tried again), passed at `3ff50e0`. V used about 628,000 tokens on the four, 212,000 on #421 and #422, and the walkthrough 200,000.
- TRIAL-132-C: [where ten merged pull requests spent their time](../reviews/MERGE_CHECKS_PROPOSAL_7_65.md#ten-merged-pull-requests). GitHub's checks are the wait, last of all Edge; V was never waited for; no new agent.
- TRIAL-131-C (D-96): `merge_ready.py` stops waiting when a result can no longer come true, reads everything again right before the merge, and counts a merge only when the commit is on `main`; [the cases](../../tests/test_swarm_tools.py). No file that ships changed.

## 7.66 Trade permits, capitals and repeated cards

- TRIAL-134-G (D-97): `XAPP2REF` links read with the issuance queue; [31 hand-written cases](../../tools/make_issuance_cases.py) hold the query and the page to one answer. Not verified on city data: the two counts `db_issuance_building_waits` and `db_issuance_building_other` of `--diagnose --database` say how many permits wait, and whether a trade category is missing.
- TRIAL-135-P (D-98, D-99): labels only; [a test](../../tests/js/review-types.test.js) refuses a view with one card. The comparison of Full Details with its earlier words ignores capitals.
- Review of [#426](https://github.com/kpbunnow/permit-review-dashboard/pull/426): held at `209e6eb`. Metrics counted a waiting permit under "Ready to issue", and Full Details said "Ready for the applicant" beside "Issue the building permit first" (both words are older than 7.66). Metrics now names the stage, At Permit Issuance, and Full Details says the other only when the permit is Ready To Issue. Held at `76e7720`: that name was wrong in Online Permits, where Metrics counts only the ready ones; it says Ready To Issue there again. The comparison with 7.65 also found that a banner naming No-Review Issuance no longer named a problem of the Issuance report; corrected. Held at `0971831`: the use counts kept on a computer were split by the new capitals ("Full details 40; Full Details 3"); they go on under the earlier name.
- Staff walkthrough of 7.66, five everyday tasks: three done, two with trouble. The obstacles are older choices, now TRIAL-136-P; the labels it found are corrected.
- Staff package 7.66, built from `a68ebc4` at the maintainer's request (December 28, 2026): since 7.58, 8 versions. [#426](https://github.com/kpbunnow/permit-review-dashboard/pull/426) took four reviews, about 960,000 tokens of V, and a walkthrough of 209,000; three holds, each a real defect. Browser scenarios 299 (298), JavaScript tests 963 (954), Python 1,402 (1,402). Not published by the swarm; the new query waits for its first run on a city PC.

## 7.67 One issuance queue

- TRIAL-137-P (D-100): the queue `noreview` is gone from the views, the template studio and the hand-written cases; the fact itself (`iss_no_review`) stays, because it decides whether Building Code or Online Permits lists a permit. `RETIRED_VIEWS` carries saved filters over.
- Review of [#427](https://github.com/kpbunnow/permit-review-dashboard/pull/427): held at `e54d6c0`. Choices saved in the queue were lost when another view had been saved after it; they move to At Permit Issuance now.

## 7.68 Trade permits in Intake, and links in copied lists

- TRIAL-138-G (D-101): `INTAKE_SQL` reads the linked building permits with the statement the issuance query uses (one definition; that query's text is unchanged). [15 hand-written cases](../../tools/make_intake_cases.py). Not verified on city data: `db_intake_building_waits` and `db_intake_building_none` of `--diagnose --database` say how many moved and how many have no link.
- TRIAL-139-P: the record number of a copied table is a link; its plain-text form is unchanged.
- Staff walkthrough of 7.68, five everyday tasks: three done, two with trouble. Corrected before the package: Intake Task Still Open told staff to close the Intake task of records that have not moved on. The other two obstacles are TRIAL-141-P.
- Staff package 7.68, asked for by the maintainer (December 28, 2026), in place of 7.66: since 7.58, 10 versions.

## 7.69 Either certificate fee

- TRIAL-142-G (D-102): the fee check reads both codes, line by line and by the same rules as before: invoiced, active and fully paid by its own payments. Cases Z01 to Z09. Not verified on city data: `db_co_fee_zoning` of `--diagnose --database` counts the permits listed for ZNCOO alone.

## 7.70 Online Permits set up like the review views

- TRIAL-145-P (D-103): the row is removed. Its two controls exist in every view (the Queue choice, a click on the Days number). Kept as decided before: Intake and Needs Information start with the oldest (#342).
- TRIAL-144-P: the wording left by the review of 7.69 names both fee codes.

## 7.71 Email templates by view and filter

- TRIAL-147-P (D-104): the Studio's views, filters and messages are written from the dashboard by `tools/make_email_places.cjs`. A template with a filter asks the list's own tests, so both agree; the browser scenario compares every filter with the list. An exported message with an id starting `dash_` replaces the built-in one.
- Not offered as filters: staff, department, district and task type (their values change with the data), My Review Queue, and the cards for missing data.

## 7.72 The maintainer's email templates

- TRIAL-149-P (D-105): seven templates, as exported; the built-in messages and their code are removed. Two links that no template uses are left out.
- Decided by the coordinator, for the maintainer to look over: Blank Email stays in every view, so a record without a template can still be written to. Historic instructions and Issue Permit Reminder stay chosen beforehand on the records where they were (for the reminder, only with current evidence of ready to issue or balance due); staff choose the others.
- Staff package 7.72, asked for by the maintainer as "7.71 package" (December 28, 2026), in place of 7.68. The number is new because 7.71 was already merged with other templates.
- Staff walkthrough of 7.72, five everyday tasks: all done, four with some trouble. Corrected before the package: "Review Done" on the days of a permit waiting at Intake, and the manual on which template is chosen beforehand. The Days heading that does nothing is TRIAL-150-P.

## 7.73 Sign permits at issuance

- TRIAL-151-P (D-106): the live issuance answer now reads the task Issuance of Zoning records and their Zoning Review; Sign/Letter lists them from it. Cases G01 to G13. Not verified on city data: `db_issuance_signs` of `--diagnose --database` counts them, and `python tools/sql_dev.py check issuance --live` compiles the query.
- Decided by the coordinator, for the maintainer to look over: a third sub-filter, Needs Verification, so that every permit of the card is under one of them; the new template is offered under Balance Due only, not on a permit with nothing to pay (its filter was "ready to issue or balance due"); a permit whose Zoning Review is open beside Issuance stays with its reviewer; a zoning letter at Issuance is listed too.
- Staff walkthrough of 7.73, five everyday tasks in Sign/Letter: all done, one with some trouble. Corrected before the package: All Views says when sign permits at issuance could not be searched, and the notice that they may be missing no longer starts with a check mark. The rest is TRIAL-152-P.

## 7.74 The same sub-filters in Building Code

- #434 (7.73) was merged with the maintainer's approval of five FAIL lines about `main` itself: a browser test counted "22 months ago" wrongly on December 29. Its correction was part of the same pull request.
- TRIAL-153-P (D-107): `issuanceSubs` on Building Code. Decided by the coordinator, for the maintainer to look over: Waiting On Building Permit shows only while a permit waits; a balance without issuance evidence is under Balance Due, as its row says, but no message about it is offered.
- Staff package 7.74, asked for by the maintainer (December 28, 2026), in place of 7.73, which was not packaged.

## 7.75 Straight to Outlook, one Show row, finished permits left out

- TRIAL-154-P (D-108). City counts from the maintainer: of 527 records at the task Issuance in Sign/Letter, 445 are Closed, Withdrawn or Permit Expired; 82 are in progress. On December 29 the count was 60, all filed 2024 to 2026: the 22 filed 2013 to 2018 are no longer in the queue.
- Decided by the coordinator, for the maintainer to look over: gone with the window are the choice of To, Cc, Bcc or Exclude, the saved signature and Insert Reviewed Notes (Outlook does the first two; the notes have a highlighted place). Left out are the statuses Void, Voided, Closed, Withdrawn, Expired and Permit Expired. Nothing is said about In Process, Reviews in Process, Pending Payment, Open, Online Submittal, Assigned For Review or a blank status. Additional Info Requested waits on the applicant: with a balance it is under Balance Due, else under Needs Verification. Any other status (Issued, Rejected) is under Needs Verification with its name.
- A choice in the Show row selects its card. Before, the choices showed only once the card was selected.
- Four reviews: three on HOLD (a line break in a description stopped every draft; a record status was not named on the row; a second Show row in Online Permits emptied the list), then PASS, with one correction after it.
- Merged as #436. Staff package 7.75, asked for by the maintainer (December 29, 2026), in place of 7.74, which was not published. Staff walkthrough, six tasks: all done, two with some trouble; nothing that stops the release. The rest is TRIAL-155-P.

## 7.76 One name for each kind of row

- TRIAL-156-P: from the visual review the maintainer sent on December 29, 2026.
- Decided by the coordinator, for the maintainer to look over: a row that opens another list is named Queue and its open choice is filled; the six queues of Issued Permits are that row, no longer large cards (6.46); My Review Queue, Unassigned and Waiting On Applicant are gone from Issued Permits and Certificate Of Occupancy (a filter saved with one opens All); the heading says Days, its meaning is the hover text; district names are grey.
- D-109 on the same branch. Accessibility was measured with the axe checker, not a dependency of the repository, on every view, Full Details, contacts and panels in both themes: 59 findings before, none after. The browser scenario "WCAG 2.2" keeps text, control edges and target sizes; it does not test reading with a screen reader.
- Not taken over: Full Details does not move from row to row (it has a fixed column; seen again in the pictures). Phones wait: staff use PCs.
- V held the first version: the Needs Verification outline was on the waiting rows of Certificate Of Occupancy, not on its clean-up rows. Fixed, with a test. Staff walkthrough, six tasks: nothing that stops the release; its obstacles are in TRIAL-155-P.
- GitHub held it once: in Edge the scenario IWF-A compared one row more as drawn on the clean load. The program was right; the scenario read off-screen rows as empty (`innerText` with `content-visibility`), so it compared about ten of its fifty rows. It now draws and compares all fifty.
- The maintainer first wanted this on `main` without a staff package, then asked for one (December 29, 2026: "when you are done with these changes you can package a deploy version"). Merged as #437 and packaged. On the maintainer's PC both the database and the report server refused it for a time that morning, then it worked without a change; the cause was not established, and the program files that read data are those of 7.75.

## 7.77 The Show row follows the card

- D-110. Asked for with a staff package, in place of 7.76, which was not published.
- Decided by the coordinator: with two such cards selected the row has the choices of both; letting a choice go leaves the card selected; the amount due stays beside Needs Verification, now in Online Permits too; Copy List still names what to verify.
- V held the first version for two texts that still sent staff to the row for the reason. Merged as #438. Staff package 7.77. Staff walkthrough, seven tasks: all done, one with some trouble; nothing that stops the release. The rest is in TRIAL-155-P.

## 7.78 The certificate task's status and comment

- D-111, with counts from the city database before building.
- Decided by the coordinator: a status decides no card, though the city has active tasks at Issued, No CoO Required, Closed and Void (how many of those permits are Ready To Issue was not counted): whether they are ready is a rule for the maintainer; the person who set a status is the last to act, not an assignee: the Staff column and its filter have them, as in the review views, My Work and Metrics do not; Copy List leaves out the comment, because it is free text that can go into an email.
- V held the first version: Copy List lost a withdrawn trade permit on a Waiting row, and one text was wrong. GitHub then failed on the scenario that lists the choices of every view, which did not know the certificate ones: the coordinator had not run that part again after an earlier failure in it.
- Merged as #439. No staff package: 7.79 followed the same day.

## 7.79 Certificate Of Occupancy looks like the review views

- D-112. Decided by the coordinator: a ready permit's status is its task's own, violet unless it is Ready To Issue; what is open comes before the comment, and the comment before what to check, so that a long comment never folds away what is open (it can fold what to check behind "more"; Full Details lists it); the hover text has the task's status on a Waiting row.
- Open with the maintainer: whether ready permits at Issued, No CoO Required, Closed or Void belong on Clean-Up.
- Merged as #440. The certificate query was run on a city PC on December 29, 2026: 515 permits, every column. No staff package: 7.80 followed the same day.

## 7.80 Issued Permits goes back six years

- D-113. Only the window and the time limits changed; the row limits have room by the city's own counts (36,855 over three years, 41,460 over five).
- V held the first version: two Full Details records still expected three years. Merged as #441. Staff package 7.80, asked for by the maintainer. Staff walkthrough, five tasks: all done, three with some trouble; nothing that stops the release. The rest is in TRIAL-158-P.

## 7.81 Ten years, days since the status, and Refresh Data at hand

- D-114 to D-117. Decided by the coordinator: the column is **Date** and its hover names the date (it said Task Active over an issue date, part of TRIAL-158-P); Refresh Data is one labelled button at the bottom right, shown while the header's own is off the screen. A copy in the filter bar was tried first: at 1920 pixels it pushed All Views over the search box.
- V passed the first version with one thing to fix, now fixed: a refresh that fails while the reader is far down says so on the pinned button.
- Merged as #442. The ten-year queries ran on a city PC (7.81 kit): 50,834 permits in 26 s (21 MB), 91,485 contacts in 36 s (18 MB), 50,834 inspection summaries in 10 s (8 MB); every column, no problems. Issuance: 328 permits in 7 s; intake: 498 in 8 s. The diagnose report stopped at one slow count (TRIAL-160-P); the page does not use it. The four counts it missed, run in SSMS in 5 seconds together: 29 at Intake Task Still Open, 101 trade permits at Intake waiting for a building permit, 1 with no link, 21 listed only for the ZNCOO fee. Certificate contacts: 1,163 in 4 s, no problems. Step 1 of the rollout sheet is done. The maintainer tried 7.81 on a city PC: it works. Not yet reported as published. Staff package 7.81, asked for by the maintainer. Staff walkthrough, five tasks: all done, two with some trouble; nothing that stops the release, one item to the backlog (TRIAL-159-P). The rehearsal from 7.58 passed.

## 7.82 Email and certificate corrections

- [PR #443](https://github.com/kpbunnow/permit-review-dashboard/pull/443) merged the reminder eligibility and issue-date fixes. For TRIAL-158-P, Full Details now flags an inactive certificate task and Copy List names the open work. The scale audit distinguishes the logical count from the rendered rows. See [cases and measurements](../reviews/MAINTENANCE_7_82.md#corrections).
- Applicant attribution remains open in the backlog. The 7.84 package included these corrections.

## 7.83 One steady header and filter bar, and an email in two clicks

- D-118 to D-122, from the maintainer's own plan, refined into the [build plan](../archive/prompts/BUILD_PLAN_7_83.md). The maintainer and Codex started [#444](https://github.com/kpbunnow/permit-review-dashboard/pull/444), closed without merging. [#445](https://github.com/kpbunnow/permit-review-dashboard/pull/445) carried the reviewed changes to main. Takes in TRIAL-159-P and TRIAL-160-P, and parts of 124, 136, 146, 150 and 155.
- Corrected by the coordinator before merging: Reset also cleared the reviewer chosen for My Review Queue; closing Report A Problem lost the keyboard focus; at 700 pixels the page scrolled sideways; the count and the Days heading were out of line; a contact panel without any address said "Choose an address."
- The build had stopped nine GitHub checks: eight browser scenarios and the inventory of Full Details still followed the old header, the old contact panel and the old queue list. Each was changed to the new, decided behaviour, none was loosened; the address in Full Details is a tick now, not a mail link, and is still compared.
- V held the first version: the page ticked an address by itself although the reports disagreed about which record it was (the plan had forgotten that case); a printout had lost the count and the date; choices were cut off at 1366 pixels. All three have a test now. Also fixed: Tab in the bar moved the list, and More stayed open over Refresh Data.
- Merged as #445. No staff package: the staff walkthrough stopped it, see 7.84.
- Pressing the chip of the open queue goes back to the tab's own queue, also with Unassigned chosen; Unassigned is let go in the Queue list, under All Permits.

## 7.84 My Review Queue in Online Permits

- The walkthrough of 7.83, seven tasks: six done, one not. My Review Queue in Online Permits said "0 permits" to a person with ten at issuance, because it kept the review views' rule (work that waits for the City). Older than 7.83 at issuance, but 7.83 put the choice beside the open queue.
- Decided by the coordinator: in Online Permits it lists everything assigned to that name in the open queue, as **Unassigned** there lists everything without a name. The rest of the walkthrough is in TRIAL-163-P.
- Merged as #446. Staff package 7.84 handed to the maintainer on December 30, 2026: 7.58 to 7.84 and back rehearsed; against 7.81 the same lists, counts and rows in 17 views and eight situations, only the load time reads differently.
- D-94: staff benefit: nobody reads an empty queue as "nothing to do".

## 7.85 Twenty years of Issued Permits

- D-123. Only the window changed. Room by the city's own counts for ten years (50,834 permits and 91,485 contacts, in 26 and 36 seconds): the limits are 120,000 and 300,000. The maintainer has since closed about 10,000 old permits. The twenty-year queries have not run on a city PC yet.
- Merged as #447. Staff package 7.85, asked for by the maintainer, handed over on December 30, 2026: 7.58 to 7.85 and back rehearsed; no difference from 7.84 in 17 views and eight situations on the same made-up data.
- D-94: staff benefit: old open permits issued in the last twenty years can be found and closed.

## 7.86 Closed permits leave Issued Permits

- D-124. The maintainer found it in 7.85 on the first day: the list asked only for a closed date. City counts the same day, of 61,134 listed permits: 13,819 at Closed, all issued more than ten years ago and all with the Closed task completed, so 47,315 stay (46,589 at Issued). It is one rule in one place, so the list, its contacts, its inspections and the counts agree.
- Decided by the coordinator: only Closed. Withdrawn (201), Expired (63) and Revoked (6) stay, as do 14 at Issued whose Closed task is completed: Accela contradicts itself there, and hiding them would hide the error.
- Merged as #448. Staff package 7.86 handed to the maintainer on December 30, 2026, in place of 7.85, which was not published: 7.58 to 7.86 and back rehearsed; the page itself is the same as in 7.85.
- The maintainer reported that the 7.86 checks are fine (no figures given). Publishing to staff is not reported.
- D-94: staff benefit: nobody opens a permit that needs nothing.

## 7.98 The next step in Full Details

- [#463](https://github.com/kpbunnow/permit-review-dashboard/pull/463) merged at `d668606`, as the maintainer asked on January 1, 2027: "Merge 462 and 463 once the checks pass". [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53168896634). No staff package: 7.96 stays the approved production release.
- FND-03, TRIAL-186-P. Full Details of the Issued Permits queues and of Site Plan records says the Action Center's step; "Unassigned" replaces "Not Yet Assigned"; an empty list without a filter says so.
- The maintainer's request of January 1, 2027: the Fire row of the certificate sign-offs names the building permit its task is recorded on, with its status. How a certificate is judged did not change.
- Found by the independent review and corrected before the merge: a search for "unassigned" would have listed nearly every issued permit; an empty list from an old copy said that there is nothing now; a Site Plan record listed without a task had no step.
- D-94: staff benefit: the same record says the same next step wherever staff read it.

## Architecture consolidation (January 1, 2027)

The maintainer's program of January 1, 2027: [#464](https://github.com/kpbunnow/permit-review-dashboard/pull/464) (7.99), [#465](https://github.com/kpbunnow/permit-review-dashboard/pull/465) (8.00) and [#466](https://github.com/kpbunnow/permit-review-dashboard/pull/466) (8.01, the documents and the clean-up). The maintainer asked on January 1, 2027 to merge them once the checks pass; that also approves the rule [Before something new is added](COORDINATOR.md#before-something-new-is-added). No staff package.

- #464 merged at `d535379`, #465 at `378caff`, as the maintainer asked: "Merge 464, 465 and 466 once the checks pass". Completed: ARCH-01 to ARCH-06.
- **ARCH-01** An empty list from an old copy says so in every view and every Site Plan queue. Dates that do not exist are refused by the column contracts. The coverage matrix calls a test that is only named no proof; the comparison of contacts had never compared anything, and does now.
- **ARCH-02, ARCH-03** [who decides what about a record](../ARCHITECTURE.md#who-decides-what-about-a-record). The next step had four places in Full Details; it has one, `recordDecision`, which the Action Center's findings answer. Reproduced before: 69 issued permits without their step when opened from their list or another one, and advice on old data. Tests of a track id in `src/js`: 91, now 75.
- **ARCH-04** One home for each status: the roadmap went from 598 to 152 lines; the plans it held are [word for word here](../plans/ROADMAP_ITEMS.md). Six finished plans and the used prompts are in [archive](../archive/).
- **ARCH-05** [three levels of checking](../DEVELOPER_GUIDE.md#three-levels). The quick check takes 2.5 s instead of 10.0: it ran the tests of its own document checker each time. The complete check still takes 3 min 32 s; its two suites are nearly all of it.
- Found by V before the merge: the clean-up had removed `.arr-incomplete`, the amber warning on an inspector's day without times, whose name the page puts together from parts; Site Plan queues still said "none" from an old copy when the view was empty; a Site Plan record without a task lost its step when opened from another section; My Work's sentence still told a person to review while the data was in doubt.

**ARCH-06, what was looked at.** Every function and variable of the page, every class, id and colour of the style sheet, every function and constant of the server and the tools, every fixture.

| Decision | What |
|---|---|
| Removed: no reader, no saved data, no document, no test | `ACTION_SORTS`, `ARRIVAL_REVIEW_HEAD`, `ARRIVAL_REVIEW_TILE_FILTERS`, `VISIT` in `make_field_trace.py`, the style `#emContext` |
| Made one | the intake and certificate word lists: `wordListed` |
| Kept for compatibility | the server's second names of moved functions (`_report_not_published`, `_both_sources_failed`, ...), held by tests |
| Kept for recovery | report-server fallback, opening a report file, saved-settings migration, tracking and last-check recovery, plain email fallback, browser fallbacks: none was touched |
| Kept: the page does not call them, tests and tools do | the 18 functions in [SAFEGUARDS.json](../SAFEGUARDS.json): registration checks, the record foundation F1 to F8 |
| For the maintainer | none |

**ARCH-07 (8.02)**, the maintainer's correction of January 1, 2027, and the end of the program. `workNext` asked no report whether it was current, and Full Details left its sentence out only when the open view's own step was in doubt: with a current Zoning and an old Historic report a person was still told to review Landmark Review, and the fold Reported Team Reviews always said it. `workAdvice` asks each task's own reports now (`taskSourcesLost`, which reads the Action Center's `intelSourceState`). Found by V before the merge, older than this change: a Zoning Letter was judged by Active Workflow, which never lists it (`recordSource`). The 17 situations of the directive are in `tests/js/personal-work.test.js`. #466 merged at `518ef33`. Pull request: [#467](https://github.com/kpbunnow/permit-review-dashboard/pull/467).

**ARCH-08 (8.02)**, the last correction of the cycle, from the maintainer's final release directive of January 1, 2027. The general sentence "Review the reported open tasks and coordinate with the assigned staff" was also said where no task was open: Site Plan records listed for their LM workflow (first seen on LNDUSE-2099-00043 and 00045), finished reviews, and every issued, intake and certificate record. It is now said only of open tasks. Otherwise: "No open review tasks are reported.", the reports that are not current, and the record's own step from the Action Center's findings. No rule was added.

**Development freeze**, declared by the maintainer in the same directive, from this release candidate on. Work is limited to confirmed release-blocking defects, findings of the City computer checks, deployment and installation problems, and explicit requests of the maintainer. The next cycle starts from real staff use.

## 8.04 The release candidate after the first answers

- 8.03 ([#469](https://github.com/kpbunnow/permit-review-dashboard/pull/469), `b11f7cf`, D-138 to D-140) and 8.04 ([#470](https://github.com/kpbunnow/permit-review-dashboard/pull/470), `e11ad3f`, D-141) merged on January 1, 2027, each as the maintainer asked, after an independent review and every check. [GitHub's run of `main`](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53217972641) passed and built the ZIP; its program files are the same.
- Packages from that commit, handed over the same day as asked: production (SHA-256 `7cc28adf22b28eecb86fdda0ae00ced7414f78ce88d459bb5d5f5968035faffe`), test (`ab1c33c07e4e3f444fe300b990c8a19ad4b790f5839d40ce0bed2a288f962735`), SQL kit (`1b2743cc600da184b1dcb234eeec3b6bb312828e4236a181a2d530c7121715e6`). Shared last checks are off.
- Rehearsed with made-up files: 7.58 and 8.02 to 8.04, a damaged copy refused, back, and forward again.
- Not done: everything on a City computer ([checklist](../acceptance/RELEASE_CANDIDATE_ACCEPTANCE.md)), and publishing. Staff confirm D-138 to D-140 on January 5, 2027.

## 8.02 The release candidate

- [#467](https://github.com/kpbunnow/permit-review-dashboard/pull/467) merged at `53e1b08` on January 1, 2027, as the maintainer asked: "merge 467 and build the 8.02 package once the checks pass". [GitHub's run of `main`](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53200468623) passed and built the ZIP; its program files are the same.
- Packages from that commit, handed to the maintainer on January 1, 2027: production (SHA-256 `cf8d8f630415094553edfe2e5cc0dfae3160fb0ba9088f9c5c9c0a28d21c30db`), test (`ddac189edc084d4bc1864403eb63f67ed751b95a97a6da5bc79f36618506b666`), SQL kit (`5f0ab77e581257c9c3c1793052a77094950eec08979b4126fa0d2d88a4f89f0b`). Shared last checks are off.
- Rehearsed with made-up files: 7.58 and 7.96 to 8.02, a damaged copy refused, back, and forward again. V's release review from 7.96 found no fault in the program; its two corrections were steps of the checklist.
- Not done: everything on a City computer ([checklist](../acceptance/RELEASE_CANDIDATE_ACCEPTANCE.md)), and publishing.

## 7.99 Empty lists from old copies

- [#464](https://github.com/kpbunnow/permit-review-dashboard/pull/464) merged at `d535379`. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53181175653). ARCH-01 above. No staff package: 7.96 stays the approved production release.

## Foundation program (January 1, 2027)

The maintainer's program of January 1, 2027, merged in [#462](https://github.com/kpbunnow/permit-review-dashboard/pull/462) at `91f9c08`; the merge also approves the drift rule in [COORDINATOR](COORDINATOR.md#how-much-checking). No staff package, no version: nothing here ships except FND-03, which has its own pull request.

- **FND-01, tools that said more than they knew** ([correction](../maintenance/RELIABILITY_ASSESSMENT_7_96.md#correction-january-1-2027-fnd-01)). The release comparison took any amount for a version number, so it could not see a changed balance. The endurance run passed with too few readings. The mutation check counted errors as detections and named test files that do not exist. Each has synthetic tests. Repeated: 7.96 against 7.97 differ only in the notice of D-137; 31 of 31 mistakes detected.
- **FND-02** [what is proven for each view](../VIEW_COVERAGE.md): 17 views and 2 sections, 28 capabilities. Row, card, copy, Full Details, Action Center, the state kept for Changed, links and emails are compared for every record. It found the two missing steps of FND-03.
- **FND-04** every column of the 17 queries has a kind of value. Values outside it never make a record look ready, paid or complete. The live audit tells verified from failed, skipped, without a parameter and only read offline.
- **FND-05** `python tools/doctor.py`. **FND-06** [developer guide](../DEVELOPER_GUIDE.md), the six milestones of the [release status](BACKLOG.md#release-status), links to sections checked. **FND-07** `python tools/safeguards.py` and [what it accepts](../SAFEGUARDS.json).
- No defect was found that changes the approved production release 7.96.

## 7.97 Rows skipped

- [#461](https://github.com/kpbunnow/permit-review-dashboard/pull/461) merged at `7e06eca`. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53089255916/job/164399712931).
- D-137, TRIAL-183-P: RA-01 of the [reliability assessment](../maintenance/RELIABILITY_ASSESSMENT_7_96.md), older than 7.96. The skipped rows are added up again when the list changes, not only when the section does. The scenario fails on the page of 7.96, and the endurance run, which left this difference out until now, passes without that.
- No staff package. 7.96 stays the approved production release until the maintainer asks for another.
- D-94: staff benefit: a warning about rows that could not be listed belongs to the list it stands beside.

## 7.96 Counting lists from now

- [#459](https://github.com/kpbunnow/permit-review-dashboard/pull/459) merged at `f79cc50`. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53066512466/job/164327666773).
- The production package (SHA-256 `221380ae081b126fec89267b0cf94a6afd6c9690460ecb7cddd1b0a44b4758d7`) was handed to the maintainer on December 31, 2026, with the maintainer's authorization. Sharing of the last check is off. Publishing is not reported.

The maintainer's directive of December 31, 2026: V795-01 and V795-02, both with sharing off, too. Reproduced on 08edfac in the browser and with the page's functions before the change. No feature, no staff package.

| Finding | On 7.95 | Now |
|---|---|---|
| V795-01, lists started that were not named | confirmed: the names came from the comparison chosen, the lists from the last check; a payment not seen was lost | one calculation for both; the button is only under My Last Check; lists that can be started are named apart |
| V795-02, a start that waited changed its target | confirmed: it worked out its lists when it ran | it runs only if the load, the last check and the lists are those that were drawn; else it changes nothing and says so |

- The same fault next to them, corrected: Mark All could take a list that was named as not compared when it was selected and could be compared when it ran; Undo could take back another marking than the one shown; a start took away the Undo of marks in other lists, and could replace a later load of another window. A double click no longer runs twice.
- Found by V, older than 7.95: the browser passes its lock to the next window some milliseconds before what the last window saved, so a mark or a start chosen in two windows at once could be made on an old copy and take away an Undo without a word. Each turn is numbered now, and a window waits until it can read the last one (`visitArrived`).
- Found by V, only with sharing on, in 7.95 too: an answer of the file that came after another window had taken a mark back put the mark on again until the next refresh. Such an answer is not used now; the window asks again.
- Known limits: a window closed within milliseconds of saving, and a 7.95 window still open beside a 7.96 one, have no number to wait for.
- Decided by the coordinator: any change of the last check, also in another list, refuses a start that waits. Selecting it again is one click; a wrong start cannot be taken back.
- Known limit, too: no room in the browser's storage for the new numbers.
- Not tested: a real Windows share (A15).
- [#459](https://github.com/kpbunnow/permit-review-dashboard/pull/459) merged at `f79cc50` after three holds by the reviewer. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53066512466/job/164327666773).

## 7.95 Corrections after an independent review of 7.94

The maintainer's directive of December 31, 2026: V794-01 to V794-06. Each was reproduced on 14f4fe8 before the change. No other feature, no staff package. Closes TRIAL-177-P.

| Finding | On 7.94 | Now |
|---|---|---|
| V794-01, joining two computers | confirmed: one order lost "Balance no longer due" beside a later hold, because the join chose one of two starting states | a record keeps the states of both; no clock and no order decides |
| V794-02, Mark As Seen beside another window's Undo | confirmed, with sharing off too: a record nobody saw was marked | a mark covers the states that were drawn; what changed since stays and is counted |
| V794-03, free text in the shared file | confirmed: the server took any text as a state | one form for reading and writing, held by the page and the server to the same list of every state the decision cases make |
| V794-04, folder checked once | confirmed: a folder that became an update folder was still written | looked at on every use |
| V794-05, two people with one code | true as described; accepted before in R8. No approved query has a stable staff id. The warning needs both to have work in the lists | nothing changed; the manual says when the pair is named; TRIAL-180-P |
| V794-06, two versions open | confirmed: an older window could clear what a newer one kept | the new version has its own copy in the browser, and later ones know which copy is newer |

- Found by the wider tests while correcting: Undo was refused once another computer's copy had been joined; a save whose answer was lost was taken for another computer's; "no longer listed" was lost beside a state not known; a mark made beside a new computer's first load showed again (the browser scenario).
- V held the first version, twice right: a mark also covered what the page could not know at that moment (a balance or a person not reported), so a payment reported later was lost, on 7.94 too; and a file written by a clock more than a day ahead was thrown away. Both fixed, with a second random test of single loads and marks whose judge knows only what the page said. V held the second version for two defects of that repair: Mark All could make a list look "much shorter" than its copy when permits had moved to another list, and a record new in a list with its identity in doubt could not be marked. The random test then found that a window from before an update could write its Undo into the list the new version had started. A clock now counts as wrong from ten minutes ahead, not a day.
- The random test compares what the page would show, not the stored bytes: three computers with two windows each, payment, hold, person, agency reviews and listing changing independently, with lost, late and refused saves, deleted files, cleared browsers, clocks apart and versions mixed. 800 histories in each run; 300,000 once on the final rules.
- Decided by the coordinator: the comparison starts again once for everybody, because the old copies hold words and one state only. A record whose number has an unusual form is compared on its computer and not shared. After six different starting points a record shows as New.
- Two copies that are together longer than 8,000 records were joined and then dropped at the next start; each computer now keeps its own.
- [#458](https://github.com/kpbunnow/permit-review-dashboard/pull/458) merged at `08edfac` after three holds by the reviewer. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53050110983/job/164273974892).
- Accepted: records may show again after a join, a deleted file or an update. That is the rule for every doubt.
- The merge check held it once: the test of a path that comes to mean another folder was skipped on Windows. It now uses a junction there and runs.
- Not tested: a real Windows share with two computers and two accounts (A15 of the [checklist](../acceptance/PERMIT_INTELLIGENCE_ACCEPTANCE.md)).

## 7.94 One last check on every computer

TRIAL-175-C, D-136. Off until a folder is named, so nothing changes for staff before that.

- The server's part is in `serve_dashboard.py`: a new program file would change the lint command in the CI configuration, which needs the maintainer.
- Found while testing: a save that met another one just ending failed instead of trying again; the join kept the older load time of the two.
- V held the first version: a new computer's first load could become the check and hide changes that nobody had marked (first use, a deleted file, an update of one computer, a name learned on both). Joined anew by where a copy came from. V held the second, too: records whose state was not known for a while, two versions of the dashboard on one computer, and a check of "the older one" that relied on the computers' clocks. And the third: data that could not tell two values apart, or was older than the copy it judged, and an old window clearing what an updated one had noted. And the fourth: a whole list that waited for one record, a copy from before 7.94 that did not say how new it was, and, with the folder off too, a mark that left a record with two assignments showing. Now only the record that is in question waits. And the fifth: a file that called itself older after one record was settled, and a file or note damaged by hand that stopped the sharing without a word. 1,500 random histories of three computers with two windows each keep the rule in every test run (180,000 once), with unknown states and names, lost answers, deleted files, cleared browsers and computers updated at different times.
- Not tested: a real Windows share with two computers and two accounts.
- [#457](https://github.com/kpbunnow/permit-review-dashboard/pull/457) merged at `14f4fe8` after a sixth review. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/53031160242/job/164211112859).

## 7.93 The maintainer's five answers

TRIAL-173-P, D-131 to D-135.

- D-131. "Zoning-only" is a permit the Building Code view does not list, so one whose Plan Review is Not Required counts. The Zoning view keeps no At Permit Issuance card (6.45, staff), and Online Permits still leaves out a permit with a Zoning Review (6.96). How many there are is not known; the pilot will show it.
- D-132. One name for the group, never a person. The Staff column of the list itself still names who set the task's status (7.78).
- D-133. Nothing to change: 7.87 does it. Sign permits stay outside, as decided in D-125.
- D-134. Only past the existing Overdue limit (45 business days for revisions, 10 for information at intake); near it, it still waits. Balances have no limit. The change of card by the calendar alone is no event under Changed.
- D-135. Not built. Staff can only read the shared folder, so that nobody can alter an update; a shared last check needs a second folder they can write to, and a decision on whose marks it holds.
- Merged with pull request #456 (5c102bb). The run on `main` failed once: a runner could not reach packages.microsoft.com to install the browser, so no scenario of that group ran (TRIAL-179-S). The rerun passed, before 7.94 was merged.

## 7.92 Reliability of the Action Center

R1 to R10 of the maintainer's reliability plan of December 31, 2026: TRIAL-170-P, TRIAL-171-P.

- D-130. Checked in the code before the change, all found true: the last actor stood in for an unknown assignee in My Work, Unassigned, the reviewer table and the comparison; a doubted record identity stopped advice only in Online Permits; old issuance data still gave its second reasons; a failed companion report was not named; an all-clear was said over missing lists; an older window could move the last check back; 19 records to none read as 19 finished; only a record's first change was counted; Undo put back every list.
- Conflict kept as it was: staff asked in 6.32 that the lists' Staff column show the last person who acted when nobody is assigned, and say so. It does still. Only ownership (queues, counts, My Work) changed.
- Decided by the coordinator: the words Not Reported, Check In Accela and Not Available in the narrow Staff column, with the reason in the hover text; a sudden change of a list is a question to the person, not a percentage rule that decides; the 14 days and 10 records are safeguards, not limits on work.
- The independent review held it twice: twelve findings, each fixed with a test. Three would have misled: "Nothing is late" over a downloaded or empty report, and over late work that waits for an applicant (it now has its own number); and a record in doubt that read as new once it was clear.
- R7: the reasons were already in Record Progress (7.90); added is where they come from and when they were loaded. No date of the data itself is claimed: no report gives one. The list is one click away in the row, so Full Details has no second link to it.
- R8: "Assigned To Me"; the Changed card keeps its short label, with "Since my last check" on hover, because the long one would not leave room at 1366. No stable staff identifier is in the queries, so the short code stays, two people it cannot tell apart are named, and nothing more is stored.
- R9: the contrast failure was a colour still changing when the test looked; the test now ends every change of colour first. Days and priority say what they mean on hover.
- Left to the maintainer: whether zoning-only permits at issuance should be judged as Online Permits are, who owns a certificate, when a missing professional is right, whether staff call an applicant who is late, and whether keeping the comparison on the computer is accepted.
- Found by the browser checks on GitHub, after the review had passed: without Assignments, My Review Queue and Unassigned are empty by the new rule, and the page only said that nothing matches. It now says for how many permits the person is not reported, also when the list is not empty. The review after that found one more: My Work & Team said "No longer yours" of a permit only because two reports disagreed about its record. The coordinator had run the Action Center scenarios alone after changing a rule that every list uses; such a change needs the whole browser suite. Two scenarios took the last person who acted as the reviewer; their data now names the assignee. A third counted approvals and records in doubt as a person's queue; it now checks that they are left out.
- Not a defect found in production: issuance data that turns from a daily copy to live made false "now ready" changes in a forced test. Its source is live only; it is now held off all the same.
- [#455](https://github.com/kpbunnow/permit-review-dashboard/pull/455) merged at `5f41d63`, after three holds by the reviewer and one failed browser check, all fixed. No staff package; none was asked for.

## 7.91 What changed, and the daily briefing

- [#454](https://github.com/kpbunnow/permit-review-dashboard/pull/454) merged at `1f9bab0`. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/52995815512/job/164093690689).
Round 5 of the [Permit Intelligence Engine](../plans/PERMIT_INTELLIGENCE_ENGINE.md): TRIAL-166-P (PI6, PI10).

- D-129, decided by the coordinator: a change stays until the person marks it as seen; a refresh never does. A list is compared only while every report its rules read is current and came the same way as before, and not when it lost more than half its records: those are said, and the copies stay. Kept for at most 90 days, at most 8,000 records a list. Issued Permits is left out: it is long, loaded on request, and its permits leave by date. A record that left every list says only that. A time limit that passes is no change; the briefing counts it.
- "Paid" is said only when the report first gave a balance and now gives none due, never because a balance is missing. In My Work only the lists where the work is, or was, that person's count. The first independent review held this version: eight findings, each fixed with a test.
- What is kept on the computer: record numbers, rule names, the dashboard's status words, whether a balance is due, a count of agency reviews, and for a person the first initial with a code of the last name, so that another spelling is no new assignment.
- TRIAL-168-S, flaky, fixed here: main's run 52982935938 (7.89) failed in Edge at "DV8: returning to Certificate of Occupancy", case 9-other step 1: two redraws, one expected. A list that cannot be read and changed people are two reasons to draw, and the two answers came apart on a slow machine. The test now accepts one or two there and exactly one or none everywhere else; `tests/js/contact-returns.test.js` still holds the exact number.
- PI8, PI9: messages, cards, the copied table and print are held to the recommendation; the [measurements](../PERFORMANCE.md#788-against-791) and the [workstation checklist](../acceptance/PERMIT_INTELLIGENCE_ACCEPTANCE.md).
- D-94: staff benefit: the day starts with what is new, without reading the lists again.

## 7.90 The Action Center for every list, and Full Details

- [#453](https://github.com/kpbunnow/permit-review-dashboard/pull/453) merged at `c9da9c5`. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/52990448037/job/164076110951). The first review held it: four findings, each fixed with a test.
Rounds 3 and 4 of the [Permit Intelligence Engine](../plans/PERMIT_INTELLIGENCE_ENGINE.md): TRIAL-164-P (PI3, PI4), TRIAL-165-G (PI5, PI7).

- D-128, decided by the coordinator: where several things hold a permit at issuance, the next action names the one that comes first by the existing rules (D-97, D-125) in place of "Check all blockers"; that phrase stays where only checks are open. The card, the status and the reasons do not change. The test that compares the window with the Action Center found the two disagreeing.
- Decided by the coordinator: Record Progress says only what a loaded report says. A missing date is named as missing, a review Accela still has open is not done, and the line under it says that Accela has the full history. Six kinds of relationship by evidence; only an Accela link is called linked. The Site Plan side keeps its words of 7.59.
- D-94: staff benefit: one place for all work, and the reason beside the advice.

## 7.89 The Action Center, first part

Rounds 1 and 2 of the [Permit Intelligence Engine](../plans/PERMIT_INTELLIGENCE_ENGINE.md) (PI1, PI2, PI4 for Online Permits; first PI3, PI8 and PI9).

- D-127, decided by the coordinator, each easy to turn round: the section stands first in the switch but the dashboard still opens where it did; Issued Permits loads there only when asked; a record is one row with one main action, and the further findings are said after "Also"; a payment, an applicant's answer and a linked permit still to be issued are Low (somebody else moves next); a building permit just issued, a missing professional and anything to check are Normal; ready and past a limit are High. Data that cannot be relied on gives one advice only: refresh, or check Accela.
- D-94: staff benefit: one list across the queues of Online Permits, with the next action and the reason, two clicks from the record.

## 7.88 Intake filters and All Views

- [#451](https://github.com/kpbunnow/permit-review-dashboard/pull/451), December 31, 2026. Under D-73 and D-74, keep the chosen reviewers when switching Intake queues, including an empty result (TRIAL-162-P). Show the All Views suggestion only while the option is off (TRIAL-163-P). No eligibility change.
- [#450](https://github.com/kpbunnow/permit-review-dashboard/pull/450) added browser progress, timeout and replay diagnostics and reconciled release records. It changed no shipping files.
- Synthetic regression coverage in `tools/smoke/filters.cjs`. Staff handoff and deployment are separate.

## 7.87 Needs Professional, and permits issued again

- [#449](https://github.com/kpbunnow/permit-review-dashboard/pull/449) merged at `717ad63`. [GitHub built the ZIP](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/52843517242/job/163587238789). The PR records that the new queries still need a city PC. Handoff and publication are unconfirmed.

- D-125. `ISSUANCE_SQL` returns how many licensed professionals (`B3CONTRA`, current rows, any license type) a record has. Decided by the coordinator: a building permit still to be issued comes first, a check comes before both, and a balance alone stays Balance Due. No message is proposed for these permits; a message can be made for the new card in the Studio. A homeowner's own permit has no professional and is held as well: the maintainer's rule makes no exception. `--diagnose --database` counts them (`db_issuance_no_professional`).
- D-126. "Issued" was the only status read as issued, in seven places; it is one definition now, with Re-Issue Permit. Issued Permits and Certificate Of Occupancy left such permits out as well, which nobody had noticed: three were set in 90 days in the count of December 9.
- D-94: staff benefit: nobody calls an applicant in for a permit that cannot be issued, and no trade permit is held by a building permit that is out.
