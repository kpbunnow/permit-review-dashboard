# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Product status stays in [ROADMAP](../ROADMAP.md). As of December 22, 2026,
`main` at 7.48 (`fd963d6`).

States: **proposed**, **ready** (may start when a writer slot is free),
**active** (files are being changed now; holds a slot), **review** (a pull request
or finished work waits for its reviewer), **verifying** (waits for or is with V),
**blocked** (waits for the task named), **decision** (waits for the maintainer),
**merged**, **dropped**. **measuring** changes no files. How many may be
active is in the [limits](COORDINATOR.md#standing-limits); the coordinator's own documents
do not hold a writer slot, because it writes no product code.

Each record: identifier, owner / reviewer, scope, dependencies, and what counts
as done. An active one also has its reservation. Every candidate also needs a verifier (V) and green required checks on
the exact head, so that is not repeated below.

## The maintainer's instruction

December 22, 2026 (Central), in the coordinator session, about the
[performance directive](PERFORMANCE_DIRECTIVE.md): "I am directing you to implement
the Swarm Performance Directive recorded in the body of merged GitHub PR #330. [...]
Treat this as an implementation directive, not a list of optional recommendations."
It names four phases: "Submit the operating-rules PR first"; "Begin with two active
writers. Stop new assignments when two candidates await verification. Reserve shared
files before assigning development. Establish the integrated verification procedure
for related PRs"; "Implement the CI improvements specified in the directive [...] Do
not remove tests, weaken verification, or bypass required checks"; and "Investigate
the potential Issued Permits performance regression". On authority: "Proceed through
all phases, implementing the directive completely. Continue independent work while
awaiting required decisions. [...] Require successful checks on the exact revision
before authorized merges. Do not deploy to staff computers, contact live city systems,
or introduce new runtime dependencies. The 7.48 combined merge exception was a one-time
authorization." On results: "Do not claim improvements that have not been demonstrated."

This replaces the pause of the same morning. Work on new product features stays paused
until the round below is done, except TRIAL-65-G, which the maintainer asked for.

## Now

| Task | Owner / reviewer | State | Reservation |
|---|---|---|---|
| TRIAL-64-C, the directive in these rules, and this backlog | coordinator / G | review; S reads the handoff note and G's prompt | `docs/swarm/`, `docs/SWARM_HANDOFF.md` |
| TRIAL-58-S, cancel obsolete pull request runs | S / G | review, [#332](https://github.com/kpbunnow/permit-review-dashboard/pull/332) | `.github/workflows/ci.yml`, `tests/test_browser_ci.py` |
| TRIAL-59-P, is Issued permits slower in 7.48? | P / S | measuring | none |
| TRIAL-22-G against 7.48 | G / P | being compared, after TRIAL-65-G | none |
| TRIAL-66-P, an old failure after a newer success | P / S | proposed, after TRIAL-59-P | `tests/js/contact-cases.test.js` |
| TRIAL-67-P, the coverage register after 7.48 | P / S | proposed, first of P's writing | `docs/DECISION_COVERAGE.json`, `docs/DECISION_VERIFICATION.md` |
| TRIAL-65-G, no copying from a permit number | G / P, I | active | `70-rendering.js` (the permit link), `75-drawer.js` (link title), `A0-event-wiring.js` (permit link handlers), `styles.css` (`.pid-menu`, `.pid-wrap`), `59h-arrival-controls.js` (focus and click), `C6-problem-context.js`, comments in `40-accela.js`; browser areas screen, issuance, accela, inspections; `golden_render.json`; the manual and `tools/manual/` |
| TRIAL-23-V, independent check of 7.48 | V | ready, after TRIAL-64-C and TRIAL-58-S | none |

Waiting for V: none yet.

**Held and never cleared:** V held #319 at `83129d4` for damaged backlog rows. They
were repaired in `85383cf`, but the V for that head stopped at the usage limit, and
#319 then merged with 7.48. TRIAL-23-V settles it.

**Readings owed from 7.48**, asked for before the merge and not recorded as done: G on
`15-review-types.js` (#324, #325); O on
`issuance.cjs` (#323, #326).

### TRIAL-58-S · cancel obsolete runs (directive 4.1)
- Done when: of two quick pushes to one pull request only the older run stops; another pull request's run finishes; run links recorded. After the merge the coordinator watches two `main` runs finish, then closes it

### TRIAL-60-S · where Windows and Edge spend their time (directive 4.2)
- Owner S / reviewer G · after TRIAL-58-S · `ci.yml`, the slow Python tests it finds; includes TRIAL-56-S and TRIAL-15-S
- Done when: ten profiled runs with queue time, per-test and per-area times; cold PowerShell start measured apart from the script; for TRIAL-56-S and TRIAL-15-S the cause is reported before any change; no limit raised

### TRIAL-61-S · two Edge groups and two Windows test groups (directive 4.3)
- Owner S / reviewer G · after TRIAL-60-S, and only if it shows spare capacity · `ci.yml`, `tools/browser_smoke.cjs`, `tests/test_browser_ci.py`
- Done when: every test and area runs exactly once, and an omission, a duplicate, an empty group or a failed child fails the job; job names unchanged; reverted if it is flaky or raises queue time
- Each of TRIAL-58-S, 60-S and 61-S is judged on ten comparable pull requests before and ten after: median and 95th percentile from finished to last required green, retries, coverage, billed minutes, and ready-to-merge time apart. Until then it is pending

### TRIAL-62-S · the gate itself (directive 4.4)
- Owner S / reviewer G · after TRIAL-61-S is decided; the reading of today's settings may come earlier
- Done when: it is shown what GitHub enforces on `main` today, a disposable branch shows whether a failed and a cancelled check block merging, and the settings that would close the gap are written down for the maintainer, who alone changes them

### TRIAL-63-S · check this backlog automatically (directive 2)
- Owner S / reviewer G · after TRIAL-58-S · a new Python test
- Done when: a row with a missing cell, a duplicated or unknown task identifier, a dependency on a task that does not exist and a broken anchor each fail a test

### TRIAL-59-P · Issued permits in 7.47 and 7.48 (directive 5)
- Owner P, repeated by S · reports only; a correction becomes its own task, verified by V
- Done when: five alternating pairs on an idle machine, for overlapping and for disjoint contact lists, with recipients checked in every run

### TRIAL-66-P · an old failure must not spoil a newer answer
- Owner P / reviewer S · tests only · the one case TRIAL-21-S had and the 7.48 tests lack; the page behaves correctly today
- Done when: a failure of an earlier request that arrives after a newer success leaves the new data current, and removing that guard fails the test

### TRIAL-67-P · the coverage register after 7.48
- Owner P / reviewer S · found by S reading `main`; documents only
- Done when: the replay with `--browser` runs the scenario "DV8: after a refresh in either view", which proves D-48 on screen and today runs only in CI; the text says 687 cases, not 674, and seven reads, not six (DV6); DV8's "Not covered" names only the late failure (TRIAL-66-P)

### TRIAL-22-G · what staff see and what the draft holds
- Owner G / reviewer P · browser scenarios on `claude/lane-g-contacts`
- Done when: compared with the contact scenarios in 7.48; opened if it catches something they do not, otherwise closed with the reason. It covers the list, Full details, copied details and the unsent draft, also with a dialog open during a refresh

### TRIAL-65-G · no copying from a permit number (D-51)
- Owner G / reviewers P and I · ships: pictures and a version need approval
- Scope: clicking a permit number only opens Accela and leaves the clipboard alone, in every list, Inspections and Full details; the hover and keyboard menu with "Copy Permit Number" is gone, also for a number without a link. Copy address, phone and balance, Copy list and the Accela failure notice stay. The separate button at the top of Full details stays unless the maintainer says otherwise
- Done when: a clipboard filled beforehand is unchanged after click, middle-click, Ctrl+click and Enter in every view, in the desktop window and a browser tab; Accela still opens the right record once; one Tab stop fewer per row, with focus and Escape right; the manual's text and pictures agree

### TRIAL-23-V · independent check of 7.48
- Verifier V · disposable checkout only. 7.48 merged under a one-time exception, without V; its last commit (`8abfe07`, unchanged answers) was not reviewed by an agent of the trial
- Done when: the hold on #319 is cleared or confirmed, and V reports on `main` as merged, with recipients swapped on purpose and caught at each stage. Any recipient from another permit blocks every release

## Then

Every row is **proposed**. None starts before the round above is done.

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-29-G | G / I | D-04 and D-05: readable times and no leftover header line in Inspections | TRIAL-22-G | Contrast at least 4.5:1 in both themes; screenshots; version |
| TRIAL-30-G | G / P | D-03: no zero while loading, and one notice | TRIAL-22-G | A slow, a failed and an empty report each read correctly; a true zero still shows 0; screenshots; version |
| TRIAL-31-G | G / P, I | D-06 and D-07: one empty layout with Reset filters; one Full details button; sentence case | TRIAL-30-G | Every view compared; manual text and pictures updated; screenshots; version |
| TRIAL-34-P | P / S | D-21: a past Scheduled inspection does not keep a failed permit out. `ISSUED_INSPECTIONS_SQL` returns only the earliest pending date, so a later one can be hidden: it must also report the next one from today on. The row says the old one has no result, not "Next scheduled" | none | Cases for yesterday, today, tomorrow, no date, and a past one with a later one; the other queues' membership unchanged; source manifest regenerated; screenshots; version; city-PC run of the query |
| TRIAL-35-O | O / P | D-26 and D-27: in Needs Information the age counts from the newest request. Today `intakeItemFromRow` ignores a newer record status date when the Intake task has a status of its own | none | Cases for the record date before, on and after the task date, and either missing; the row says which request it counts from; queue membership unchanged; screenshots; version |
| TRIAL-36-O | O / P | D-15 and D-16: oldest first in the two queues; filing date and Intake status on the row | none | Other views' order unchanged, saved filters and a chosen order kept; Copy list and search agree; screenshots; version |
| TRIAL-38-S | S / L | D-20: workflow order in `LAND_USE_SQL` | a free writer slot | Case O03 shows the same task live and from the copy; SQL audit and manifest pass; version; city-PC run before release |
| TRIAL-39-P | P / O | D-22: a completed inspection with no date | TRIAL-34-P | Cases for failed, passed, scheduled and dated ones; every other permit's queues unchanged; manual; screenshots; version |
| TRIAL-42-P | P / S | D-30: no estimated start for a reopened certificate task | none | The November example written first; tasks never completed before keep their estimate; how such rows sort and what Copy list shows is stated; screenshots; version; city-PC run if the query changes |
| TRIAL-43-P | P / O, G | D-32, D-33, D-34 and D-37: permits at issuance whose every review is Not Required go to the issuance queues; one Not Required beside one approved or open, only that other review's view (`readyOverride`, `35-review-tasks.js`) | none | Cases for both, one and neither review Not Required, with the permit in the main report, the issuance answer, both, and with issuance unavailable: no permit disappears from every view; O corrects the DV2 text and scope test; counts, chips and saved filters agree; screenshots; version |
| TRIAL-45-P | P / S, G | D-35 and D-36: contacts not loaded say so, also when only the list could not be read (#329's limit); both roles for one person | none | Loading, failed, old and truly empty contacts each read correctly in the row panel and Full details; every issued and certificate contact list compared with 7.47: only roles added, no recipient added, lost or moved between To, Cc and Bcc; large list timing unchanged; screenshots; version |
| TRIAL-40-I | I / P | D-11: the cleared-order line, with Needs attention ticked; designed | none | Shown only when an order was cleared, with the right count; screenshots; version |
| TRIAL-52-I (cases on `claude/lane-i-cancelled`) | I / P, S | D-39: a cancelled or rescheduled inspection stays on the day's board, says so, and has no projected time. The route query leaves out Rescheduled ones, and cancelled ones with no result and no order, so it must return them. No Access, Not Ready and the like are results, not cancellations | D-50 answered: skip | Both boards, counts, Copy list and print; status rule, never the disposition; source contract and manifest; screenshots; version; city-PC run of the query |
| TRIAL-53-P | P / O | Certificate cases that nothing covers (O, reviewing #328): a later Final with the lower number, for the permit and for a linked trade permit, which decides Ready to issue; Fire by date and its tie-breaks; the latest, not the earliest, Permit Issuance; the task's status-text tie-break. Tests only | none | Each fault put into the query on purpose fails a case |
| TRIAL-54-P | P / G | The manual's Certificate of Occupancy chapter still quotes "when the workflow step before it finished"; since 7.46 Full details says "estimated from the latest completed earlier workflow step" (G) | the next version | Text matches the screen; version |
| TRIAL-55-L | L / G | On the two kinds of record with no task to show (O, reviewing #324): the age's hover text says no action was recorded, though the task has a status; Full details says both "still open" and "No open review tasks"; the total is 49 in Check LM workflow and 47 under All. Asked with the version of #324 | the maintainer's answer | Wording approved; screenshots; version |
| TRIAL-57-C | coordinator / G | Two rule gaps (V, #319): the handoff allows one open pull request per writer while the brief allows a second, and the difference is not stated; V is not told to look for a visible or rule change the author did not declare | the maintainer's approval | One rule, stated in both places; V's prompt covers it |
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

## Waiting for the maintainer

- **City acceptance of 7.48** and its installation: the maintainer's, not inferred from any check here.
- **GitHub does not protect `main`.** Nothing there stops a merge with failing checks. The settings are the maintainer's; TRIAL-62-S writes them down.
- The wording in TRIAL-55-L, and #329's limit under TRIAL-45-P, when that work starts.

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
| D-51 | The maintainer's own request | December 22, 2026 (Central), in the coordinator session: "Each of the permit or record IDs contains a copy function built into the link. Since the links now work correctly, that copy function has become less desirable and more of a barrier in the usability of the dashboard. Please remove the copy function from each of the record IDs so that no longer exists." (TRIAL-65-G) |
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

Dropped: TRIAL-21-S, the refresh suite. It passes on 7.48, and with faults planted in
the page the tests already on `main` caught all but one of them (S); that case is
TRIAL-66-P.

Dropped: TRIAL-19-S, a guard in `show_message`. The desktop app already replaces
a missing console when it starts; the first reproduction was wrong.

## Check times before the changes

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
| 4, under the directive | 0 | | | | pending; the parts are recorded apart |
