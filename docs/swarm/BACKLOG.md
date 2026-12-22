# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Finished work, answered decisions and measures are in [HISTORY](HISTORY.md); product
status is in [ROADMAP](../ROADMAP.md). As of December 22, 2026, `main` at 7.49
(`7f15320`), with no other open pull request.

States: **proposed**, **ready** (may start when a writer slot is free), **active**
(files are being changed), **measuring** (changes no files), **review** (finished, with
its reviewers and V), **held**, **blocked**, **decision** (waits for the maintainer),
**merged**, **dropped**. The [limits](COORDINATOR.md#standing-limits) say how many.

## Now

| Task | Owner / reviewer | Level | State | Reservation |
|---|---|---|---|---|
| TRIAL-76-C, the [directive](PERFORMANCE_DIRECTIVE.md) in these rules | coordinator / G | 1 | review, then decision | `docs/swarm/`, `AGENTS.md` |
| TRIAL-73-P, no needless redraw | P / G | 4 | ready, first | `57-reports.js`, `59b-issued-contacts.js`, `59j-certificate-contacts.js`, contact tests, `tools/smoke/issuance.cjs` |
| TRIAL-23-V, independent check of 7.48 | V | 4 | ready, with TRIAL-73-P | none |
| TRIAL-75-S, one evidence script | S / G | 2 | ready, second | a new tool and its test, `tools/check-dashboard.sh` |

### TRIAL-73-P · returning to a view redraws it for nothing
- Issued permits and Certificate of Occupancy share permits; both answer "unchanged"; 7.48 redraws everything once, 1.8 to 2.6 s at 50,000 permits, and perhaps stops an email being written. Measured by P ([result](HISTORY.md#merged))
- Rule kept: whenever a shared permit's contacts differ in any way, the page redraws, and an open draft is stopped, not corrected
- Done when: 15 written cases, each in both directions, count the redraws and compare the exact panel, To, Cc and Bcc; the time is measured again; Ships, so it needs a version

### TRIAL-23-V · independent check of 7.48
- No V of the swarm has read 7.48 as merged, nor its last commit (`8abfe07`, unchanged answers). Done together with V's check of TRIAL-73-P, which changes the same code
- Done when: the hold on #319 is cleared or confirmed, and V reports on `main` as merged, with recipients swapped on purpose and caught at each stage. Any recipient from another permit blocks every release

### TRIAL-75-S · one command for the evidence
- Replaces reading GitHub by hand and by several agents
- Done when: given a pull request it prints, in a few lines, head, base, each named check, attempt, times and test counts, whether `main` is contained, and whether the pull request's own patch is the one V saw; it fails for anything missing, failed, cancelled, empty, stale or unexpectedly skipped, each shown by a test. It also runs what GitHub does not (the [list](COORDINATOR.md#how-much-checking)), and checks this backlog's cells, identifiers and links (was TRIAL-63-S)

### Small ones, taken with other work in the same files
- TRIAL-66-P: a failure of an earlier request that arrives after a newer success must leave the new data current. The page does this; no test on `main` fails without it (confirmed by V)
- TRIAL-67-P: the replay must run the scenario "DV8: after a refresh in either view"; the coverage text says 687 cases, not 674, seven reads, not six (DV6), and DV8's "Not covered" names only TRIAL-66-P
- TRIAL-60-S: the Windows half of the timing work. #337 prints the 25 slowest Python tests and Edge times per area; decide on ten runs whether two Windows test groups are worth it

## Then

Every row is **proposed**. The coordinator takes the most valuable one next, not the first.

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-29-G | G / I | D-04 and D-05: readable times and no leftover header line in Inspections | none | Contrast at least 4.5:1 in both themes; screenshots; version |
| TRIAL-30-G | G / P | D-03: no zero while loading, and one notice | none | A slow, a failed and an empty report each read correctly; a true zero still shows 0; screenshots; version |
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
| TRIAL-72-I | I / G | After a refresh, focus on a stop's Details button moves to its number (`59h-arrival-controls.js`) | none | A scenario fails on 7.49 and passes; ships, so needs a version |
| TRIAL-74-G | G / P | Each DV8 contact case shown on screen in Certificate of Occupancy; three faults are caught only in the data today | TRIAL-73-P | Fails with addresses swapped in that view |
| TRIAL-56-S | S / G | PowerShell once stalled for 40.8 s, against a median of 1.4 s in 30 Windows runs (`test_query_parameters`, `PowerShellBindingSelfTest`, "did not finish within 40 seconds") | seen again | The cause reported before any change; no limit raised |
| TRIAL-62-S | S / G | What GitHub enforces on `main`: today nothing | the maintainer's interest | The settings that would close the gap written down; the maintainer alone changes them |

## Waiting for the maintainer

- **City acceptance of 7.48 and 7.49** and their installation: the maintainer's, not inferred from any check here.
- **GitHub does not protect `main`.** Nothing there stops a merge with failing checks (TRIAL-62-S).
- The wording in TRIAL-55-L, and #329's limit under TRIAL-45-P, when that work starts.

## City PC checks

- Site Plan counts (#311): run `python serve_dashboard.py --diagnose --database`. `db_site_plan` and `db_site_plan_live` should be close; the first jumps once.
- How often Accela clears a stop's route order when a result is entered (D-08, D-10, D-11).
- Which Historic landmark codes are in use (D-47).
- The 7.46 certificate checks listed in the [review](../reviews/SWARM_REVIEW_7_46.md).
- 7.49: copy some text, select a permit number in the desktop app; Accela opens and the text still pastes.
