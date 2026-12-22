# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Product status stays in [ROADMAP](../ROADMAP.md). As of December 22, 2026,
`main` at 7.47 (`37036bd`).

States: **proposed**, **ready** (may start when a writer slot is free),
**active** (files are being changed now; holds a slot), **review** (a pull request
or finished work waits for its reviewer), **verifying** (waits for or is with V),
**blocked** (waits for the task named), **decision** (waits for the maintainer),
**merged**, **dropped**. At most three are active; the coordinator's own documents
do not count, because it writes no product code.

Each record: identifier, owner / reviewer, scope, dependencies, and what counts
as done. Every candidate also needs a verifier (V) and green required checks on
the exact head, so that is not repeated below.

**Pause (maintainer, December 22, 2026):** "Finish what the agents are working on
and the pause giving V the chance to keep working and get the proposals merged.
Wait to build a new version until v is caught up." Open work is finished; nothing
else starts, and no version number is added, until V has worked through the list
below.

## Now: the queue for V

Heads are those last reported; V is given the exact one.

| Order | Pull request | State | Head | Ships |
|---|---|---|---|---|
| 1 | [#319](https://github.com/kpbunnow/permit-review-dashboard/pull/319) TRIAL-18-C, these rules; reviewed by G, approved | verifying (V held `83129d4`: damaged backlog rows) | this branch | no |
| 2 | [#326](https://github.com/kpbunnow/permit-review-dashboard/pull/326) TRIAL-20-P, contact cases; reviewed by G; S reads the coverage register, O `issuance.cjs` | verifying, after main is merged in | `8f623de` | no |
| 3 | TRIAL-22-G and TRIAL-21-S, contact transitions | blocked by #326 | not opened | no |
| 4 | [#329](https://github.com/kpbunnow/permit-review-dashboard/pull/329) TRIAL-49-P, former contact | reviewed by G; blocked by #326, then pointed at `main` | `d274050` | yes |
| 5 | [#327](https://github.com/kpbunnow/permit-review-dashboard/pull/327) TRIAL-50-G, one Contact panel; reviewed by P | verifying | `bc6397f` | yes |
| 6 | [#323](https://github.com/kpbunnow/permit-review-dashboard/pull/323) TRIAL-28-G with 47-G, certificate labels; reviewed by P; O reads `issuance.cjs` | verifying | `48ad83a` | yes |
| 7 | [#322](https://github.com/kpbunnow/permit-review-dashboard/pull/322) TRIAL-32-I, wrong projected times; reviewed by P; S reads the coverage register | verifying | `04af464` | yes |
| 8 | [#324](https://github.com/kpbunnow/permit-review-dashboard/pull/324) TRIAL-37-L with 48-L, Site Plan flags; reviewed by O and P; G reads `15-review-types.js` | verifying; conflicts with #325 in `15-review-types.js` | `16a110f` | yes |
| 9 | [#325](https://github.com/kpbunnow/permit-review-dashboard/pull/325) TRIAL-33-O, Ready To Issue ages and Overdue; reviewed by L; G reads `15-review-types.js`, S the coverage register | verifying | `0a3dc05` | yes |

Test counts and skips are in each pull request. The coordinator adds V's result
there when it reports.

### TRIAL-18-C · operating rules, prompts and this backlog · verifying
- Owner coordinator / reviewer V · `docs/swarm/`, links in `AGENTS.md`, `docs/README.md` and `docs/ROADMAP.md`; reviewed by G, who held it for two of eleven findings; all are fixed · ships nothing
- Done when: merged, every worker reads it from `main`, links and names check

## Next: contact ownership and email recipients

Objective: after any refresh, staff can tell which contacts and which draft
recipients belong to the permit in front of them. Matching rules and templates
stay as they are; an ambiguity goes to the maintainer. **Any recipient from
another permit blocks every release until fixed.** The coverage register lists
`issued_contacts` and `certificate_contacts` as not covered; this closes that.

### TRIAL-20-P · expected contacts, written independently · verifying
- Owner P / reviewer G · [#326](https://github.com/kpbunnow/permit-review-dashboard/pull/326) · tests and fixtures only
- Depends on: TRIAL-02-P merged (same files)
- Scope: new contact cases for `59b-issued-contacts.js` and `59j-certificate-contacts.js`; `docs/DECISION_COVERAGE.json`
- Done when: two permits present in both views, each with its own contacts, plus one shared person in different roles and a duplicate; expected identity, roles and exact To, Cc and Bcc written by hand, not taken from the merge code; every permit compared as a whole, never by count

### TRIAL-49-P · a former contact stays offered after a refresh · blocked by TRIAL-20-P
- Owner P / reviewer G · `59b-issued-contacts.js`, `59j-certificate-contacts.js` · ships, rule approved (D-48); pictures and version still need approval
- Depends on: TRIAL-20-P for its case format
- Done when: changed, replaced, removed, failed and late answers, in both views and both reading orders, give the exact expected panel and To, Cc and Bcc; the cases fail on 7.47; every other DV8 case is unchanged

### TRIAL-21-S · refresh transitions · blocked by TRIAL-20-P
- Owner S / reviewer P · tests and tools only
- Depends on: the case format of TRIAL-20-P
- Scope: a changed email, a delayed old answer, a failed companion, recovery, removal; each in both arrival orders
- Done when: no cross-permit data, no late overwrite, no duplicate recipient; the recovered state equals a clean load of the final data. `src/` tests needed for this are written with P's agreement

### TRIAL-22-G · what staff see and what the draft holds · blocked by TRIAL-20-P
- Owner G / reviewer P · browser scenarios
- Depends on: the case format of TRIAL-20-P
- Scope: the same transitions in the list, Full details, copied details and the unsent draft, with delivery and clipboard captured
- Done when: missing or old contacts stay marked as such; the draft's recipients follow the selected permit, including when a dialog is open during a refresh; nothing is sent

### TRIAL-50-G · one Contact panel at a time · verifying
- Owner G / reviewer P · [#327](https://github.com/kpbunnow/permit-review-dashboard/pull/327) · ships; approved (D-49), a version is still needed
- Done when: opening a row's panel closes any other, by mouse and keyboard, in both orders; ticks, focus and a refresh under an open panel behave as before

### TRIAL-23-V · swapped recipients · blocked by the three tasks it depends on
- Verifier V · disposable checkout only
- Depends on: TRIAL-20-P, TRIAL-21-S, TRIAL-22-G
- Done when: recipients swapped on purpose are caught at each stage, the fault is removed, and a clean rerun passes

## Then

Nothing here starts during the pause. A row with a pull request has its state in
the queue above; every other row is **proposed**.

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-28-G | G / P | D-02: labels on the stacked certificate sign-offs, together with TRIAL-47-G; [#323](https://github.com/kpbunnow/permit-review-dashboard/pull/323), reviewed by P | V, approval and version | Screenshots in a narrow window; identical at 1920x1080, 100% and 125%; version |
| TRIAL-29-G | G / I | D-04 and D-05: readable times and no leftover header line in Inspections | TRIAL-22-G | Contrast at least 4.5:1 in both themes; screenshots; version |
| TRIAL-30-G | G / P | D-03: no zero while loading, and one notice | TRIAL-22-G | A slow, a failed and an empty report each read correctly; a true zero still shows 0; screenshots; version |
| TRIAL-31-G | G / P, I | D-06 and D-07: one empty layout with Reset filters; one Full details button; sentence case | TRIAL-30-G | Every view compared; manual text and pictures updated; screenshots; version |
| TRIAL-32-I | I / P | D-08 and D-09: no projected time where cleared orders would restart the day, with the reason; a passed stop is not also updated | [#322](https://github.com/kpbunnow/permit-review-dashboard/pull/322), reviewed by P; V, approval and version | D-23: the same rule in Earlier day's results, where a stop with no result stays listed without a time; D-24: the next time counts the passed stops in between. Expected results written first, both defects reproduced then gone, model and its vectors unchanged; screenshots; version |
| TRIAL-33-O | O / L | D-13: no age colours in Ready To Issue and No-review issuance. The `iss` track declares none, but has no `ageThresholds`, so the review limits apply (`thresholdsFor`, `80-filtering.js`) | [#325](https://github.com/kpbunnow/permit-review-dashboard/pull/325); review by L, V, approval and version | Every group at every age shows its days and no colour; other views' colours unchanged; overdue counts, filters and the manual agree; screenshots; version |
| TRIAL-34-P | P / S | D-21: a past Scheduled inspection does not keep a failed permit out. `ISSUED_INSPECTIONS_SQL` returns only the earliest pending date, so a later one can be hidden: it must also report the next one from today on. The row says the old one has no result, not "Next scheduled" | TRIAL-20-P | Cases for yesterday, today, tomorrow, no date, and a past one with a later one; the other queues' membership unchanged; source manifest regenerated; screenshots; version; city-PC run of the query |
| TRIAL-35-O | O / P | D-26 and D-27: in Needs Information the age counts from the newest request. Today `intakeItemFromRow` ignores a newer record status date when the Intake task has a status of its own | TRIAL-33-O | Cases for the record date before, on and after the task date, and either missing; the row says which request it counts from; queue membership unchanged; screenshots; version |
| TRIAL-36-O | O / P | D-15 and D-16: oldest first in the two queues; filing date and Intake status on the row | TRIAL-33-O | Other views' order unchanged, saved filters and a chosen order kept; Copy list and search agree; screenshots; version |
| TRIAL-37-L | L / O, P | D-18, D-19 and D-41 to D-44: two workflow flags, the completion date and the actual status | [#324](https://github.com/kpbunnow/permit-review-dashboard/pull/324), reviewed by O; V, approval and version | R04, E02 and the Traffic example written first; flagged records in the Check LM workflow queue and its count (D-25); D-17 pinned by a case; no new "LM ready"; `STATUS_RULES` unchanged; screenshots; version |
| TRIAL-38-S | S / L | D-20: workflow order in `LAND_USE_SQL` | a free writer slot | Case O03 shows the same task live and from the copy; SQL audit and manifest pass; version; city-PC run before release |
| TRIAL-39-P | P / O | D-22: a completed inspection with no date | TRIAL-34-P | Cases for failed, passed, scheduled and dated ones; every other permit's queues unchanged; manual; screenshots; version |
| TRIAL-42-P | P / S | D-30: no estimated start for a reopened certificate task | TRIAL-20-P | The November example written first; tasks never completed before keep their estimate; how such rows sort and what Copy list shows is stated; screenshots; version; city-PC run if the query changes |
| TRIAL-43-P | P / O, G | D-32, D-33, D-34 and D-37: permits at issuance whose every review is Not Required go to the issuance queues; one Not Required beside one approved or open, only that other review's view (`readyOverride`, `35-review-tasks.js`) | TRIAL-02-P | Cases for both, one and neither review Not Required, with the permit in the main report, the issuance answer, both, and with issuance unavailable: no permit disappears from every view; O corrects the DV2 text and scope test; counts, chips and saved filters agree; screenshots; version |
| TRIAL-45-P | P / S, G | D-35 and D-36: contacts not loaded say so, also when only the list could not be read (#329's limit); both roles for one person | TRIAL-20-P | Loading, failed, old and truly empty contacts each read correctly in the row panel and Full details; every issued and certificate contact list compared with 7.47: only roles added, no recipient added, lost or moved between To, Cc and Bcc; large list timing unchanged; screenshots; version |
| TRIAL-40-I | I / P | D-11: the cleared-order line, with Needs attention ticked; designed | TRIAL-32-I | Shown only when an order was cleared, with the right count; screenshots; version |
| TRIAL-47-G | G / P | V's findings on 7.47: in a small window a screen reader could scroll the title and Close out of sight in certificate Full details, because the hidden captions are positioned against the window (likely `position:relative` on `.rd-wrap`); no test protects the style rules that keep the change invisible | with TRIAL-28-G | The shift reproduced at 1000x900, then gone at V's nine sizes; Building Code and Zoning too; pixels identical at 1920x1080; removing either style rule fails a test; version |
| TRIAL-52-I (cases on `claude/lane-i-cancelled`) | I / P, S | D-39: a cancelled or rescheduled inspection stays on the day's board, says so, and has no projected time. The route query leaves out Rescheduled ones, and cancelled ones with no result and no order, so it must return them. No Access, Not Ready and the like are results, not cancellations | TRIAL-32-I; D-50 answered: skip | Both boards, counts, Copy list and print; status rule, never the disposition; source contract and manifest; screenshots; version; city-PC run of the query |
| TRIAL-53-P | P / O | Certificate cases that nothing covers (O, reviewing #328): a later Final with the lower number, for the permit and for a linked trade permit, which decides Ready to issue; Fire by date and its tie-breaks; the latest, not the earliest, Permit Issuance; the task's status-text tie-break. Tests only | the pause ends | Each fault put into the query on purpose fails a case |
| TRIAL-54-P | P / G | The manual's Certificate of Occupancy chapter still quotes "when the workflow step before it finished"; since 7.46 Full details says "estimated from the latest completed earlier workflow step" (G) | the next version | Text matches the screen; version |
| TRIAL-55-L | L / G | On the two kinds of record with no task to show (O, reviewing #324): the age's hover text says no action was recorded, though the task has a status; Full details says both "still open" and "No open review tasks"; the total is 49 in Check LM workflow and 47 under All. Asked with the version of #324 | the pause ends; the maintainer's answer | Wording approved; screenshots; version |
| TRIAL-56-S | S / G | A Windows test that failed once: `test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds" at `8ff98f2`, passed on the next head | the pause ends | The cause reported before any change; the limit is not raised without a measured reason |
| TRIAL-57-C | coordinator / G | Two rule gaps (V, #319): the handoff allows one open pull request per writer while the brief allows a second, and the difference is not stated; V is not told to look for a visible or rule change the author did not declare | the maintainer's approval | One rule, stated in both places; V's prompt covers it |
| TRIAL-46-G | G / P | A wide table in a section below the contacts cannot be reached by keyboard to scroll it (P, reviewing #310; by reading only, older than 7.47) | TRIAL-04-G | Reproduced first; then reachable in both Tab directions, with focus still kept in the window; version |
| TRIAL-44-S | S / G | The comment in `launch_app.py` that any `print()` would crash without a console is inaccurate: `print()` does nothing then, a direct write fails | the next release that changes `launch_app.py` | Comment corrected; no behaviour change |
| TRIAL-41-S | S / G | The low findings on the names test (G and V, #315); first the continued name that can fall back to an unrelated one | the pause ends | Each finding reproduced, then caught or stated as a limit |
| TRIAL-14-S | S / P | Stale case counts; add `HISTORY_TRACKS` and function names to the policies list in ADDING_A_VIEW | TRIAL-02-P | The documentation name check covers the named functions |
| TRIAL-15-S | S / G | Why single diagnostics tests take 15 to 18 seconds on Windows | none | Cause reported before any change |
| TRIAL-16-G | G / P | Do the queue buttons also run number and name together for screen readers? | TRIAL-04-G | Shown in the accessibility tree; fixed if so; ships, so needs a version |
| TRIAL-17-P | P / O | A Zoning letter in both the task list and the issuance answer would be listed nowhere (`58-tasks.js`) | TRIAL-02-P | Confirmed or refuted with a synthetic case; no rule change |
| TRIAL-51-S | S / G | V's gaps on #321: the no-console test does not run `Permit_Dashboard.pyw`, whose code comes before the guard; the CI lint step could be switched off without a test failing | the pause ends | A write added before `import launch_app` fails a test; so does `continue-on-error` or `if: false` on the lint step |
| TRIAL-25-S | S / G | Make `tools/check-dashboard.sh` faster without losing a failure | the pause ends | Every injected failure still gives a non-zero exit; same counts; timing tests alone |
| TRIAL-26-O | O / P | DV1 covers the views the Online Permits scope suite checks, but does not count it: with the Zoning exclusion removed, `--phase DV1` still passes (found reviewing #312) | TRIAL-02-P | The same fault fails the DV1 replay |
| TRIAL-27-S | S / P | The decision replay hides skips: DV3's one counted test in `test_active_workflow_database.py` runs only on Windows, so elsewhere the stage says ok without running it. Print each stage's skips and reasons, and have the guard test read `perturbations` too (found reviewing #312; V found it too) | TRIAL-14-S | A skipped counted test is named in the output; an uncounted perturbation suite fails the guard |

## Waiting for the maintainer

Version numbers with final pictures for #322 to #325, #327 and #329, once V has
caught up.

Answered:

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

## City PC checks

- Site Plan counts (#311): run `python serve_dashboard.py --diagnose --database`. `db_site_plan` and `db_site_plan_live` should be close; the first jumps once.
- How often Accela clears a stop's route order when a result is entered (D-08, D-10, D-11).
- Which Historic landmark codes are in use (D-47).
- The 7.46 certificate checks listed in the [review](../reviews/SWARM_REVIEW_7_46.md).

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
| TRIAL-13-S the shuffled certificate test takes 1.4 s instead of 55; reviewed by O, verified by V | [#328](https://github.com/kpbunnow/permit-review-dashboard/pull/328) |
| TRIAL-12-S lint for every shipped module and the no-console start; reviewed by G, verified by V | [#321](https://github.com/kpbunnow/permit-review-dashboard/pull/321) |
| TRIAL-02-P and TRIAL-24-P, 99 hand-worked cases for the review views, Issued permits and certificates; reviewed by O. V first held it: case D13 recorded an undecided outcome (now D-47) | [#320](https://github.com/kpbunnow/permit-review-dashboard/pull/320) |
| TRIAL-04-G version 7.47, keyboard and screen reader fixes in Full details; reviewed by P, verified by V | [#310](https://github.com/kpbunnow/permit-review-dashboard/pull/310) |
| TRIAL-11-S names in the documents are checked against their definitions; reviewed by G, verified by V | [#315](https://github.com/kpbunnow/permit-review-dashboard/pull/315) |
| TRIAL-10-I decision replay runs every counted suite; reviewed by O and P, verified by V | [#312](https://github.com/kpbunnow/permit-review-dashboard/pull/312) |
| TRIAL-09-O reassignment never restarts the age | [#314](https://github.com/kpbunnow/permit-review-dashboard/pull/314) |

Dropped: TRIAL-19-S, a guard in `show_message`. The desktop app already replaces
a missing console when it starts; the first reproduction was wrong.

## Measures

An **escaped defect** is one found after its merge. An **integration conflict**
is a textual conflict, or a clean merge whose combined tests fail. A **flaky
test** gives different results on the same commit. **Turnaround** runs from the
pull request's opening to its merge; from round 2, from the ready report.

| Round | Merged | Escaped defects | Integration conflicts | Flaky tests | Turnaround, median (range) |
|---|---|---|---|---|---|
| 1 (baseline) | 7 | 2: #311 changed shipped files under the published number 7.45; the trial check script returned success after failures | 1: #312 with #309, merged cleanly but failed; caught before merging | 2: `test_work_states` under load; a Windows Edge comparison across UTC midnight (fixed in #317) | 10.4 min (7.7 to 12.9) |
| 2 (so far) | 5 | 1: a former contact stays offered after a refresh (D-48), from 7.41, before the trial | 0 | 0 | 6.1 h (2.3 to 10.6), from opening, because the times of the ready reports were not kept; it includes an overnight stop at the usage limit and waits for V |
| 3 (so far) | 1 | 0 | 0 | 2, both on #329 before its merge: its new browser scenario read the page too early (fixed); a 40-second Windows limit (TRIAL-56-S) | 23 min |
