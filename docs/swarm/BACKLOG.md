# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Product status stays in [ROADMAP](../ROADMAP.md). As of December 22, 2026,
`main` at 7.46 (`f37d6b0`).

States: **proposed**, **ready** (may start when a writer slot is free),
**active** (holds a slot), **verifying**, **decision** (waits for the
maintainer), **merged**, **dropped**. At most three are active.

Each record: identifier, owner / reviewer, scope, dependencies, and what counts
as done. Every candidate also needs a verifier (V) and green required checks on
the exact head, so that is not repeated below.

## Now

### TRIAL-11-S · tighten the documentation name check · active
- Owner S / reviewer G · [#315](https://github.com/kpbunnow/permit-review-dashboard/pull/315) · ships nothing
- Scope: `tests/test_docs_names.py`
- Depends on: nothing now; next in the merge order
- Done when: valid names pass, renamed and missing ones fail with document, line and name, and false matches are shown not to pass; checked against the current documents

### TRIAL-04-G · keyboard and screen reader fixes in Full details · active, after TRIAL-11-S
- Owner G / reviewer P · [#310](https://github.com/kpbunnow/permit-review-dashboard/pull/310) · **ships as 7.47**, approved (D-01)
- Scope: `75-drawer.js` (`trapTab`), `70-rendering.js`, captions in `59i-certificates.js`, `styles.css`, one scenario
- Depends on: TRIAL-11-S merged; the 7.46 certificate changes of #317 preserved
- Done when: HTML rebuilt; both Tab directions on the wide sign-off table; contacts, Create Email, Escape and returned focus; the same in a second window; before and after screenshots at 100% and 125%; maintainer approval; new version

### TRIAL-18-C · operating rules, prompts and this backlog · active (coordinator)
- Owner coordinator / reviewer V · `docs/swarm/`, links in `AGENTS.md` and `docs/README.md` · ships nothing
- Done when: merged, every worker reads it from `main`, links and names check

## Next: contact ownership and email recipients

Objective: after any refresh, staff can tell which contacts and which draft
recipients belong to the permit in front of them. Matching rules and templates
stay as they are; an ambiguity goes to the maintainer. **Any recipient from
another permit blocks every release until fixed.** The coverage register lists
`issued_contacts` and `certificate_contacts` as not covered; this closes that.

### TRIAL-20-P · expected contacts, written independently · ready
- Owner P / reviewer G · tests and fixtures only
- Depends on: TRIAL-02-P merged (same files)
- Scope: new contact cases for `59b-issued-contacts.js` and `59j-certificate-contacts.js`; `docs/DECISION_COVERAGE.json`
- Done when: two permits present in both views, each with its own contacts, plus one shared person in different roles and a duplicate; expected identity, roles and exact To, Cc and Bcc written by hand, not taken from the merge code; every permit compared as a whole, never by count

### TRIAL-21-S · refresh transitions · ready
- Owner S / reviewer P · tests and tools only
- Depends on: the case format of TRIAL-20-P
- Scope: a changed email, a delayed old answer, a failed companion, recovery, removal; each in both arrival orders
- Done when: no cross-permit data, no late overwrite, no duplicate recipient; the recovered state equals a clean load of the final data. `src/` tests needed for this are written with P's agreement

### TRIAL-22-G · what staff see and what the draft holds · ready
- Owner G / reviewer P · browser scenarios
- Depends on: TRIAL-04-G merged; the case format of TRIAL-20-P
- Scope: the same transitions in the list, Full details, copied details and the unsent draft, with delivery and clipboard captured
- Done when: missing or old contacts stay marked as such; the draft's recipients follow the selected permit, including when a dialog is open during a refresh; nothing is sent

### TRIAL-23-V · swapped recipients · ready
- Verifier V · disposable checkout only
- Depends on: TRIAL-20-P, TRIAL-21-S, TRIAL-22-G
- Done when: recipients swapped on purpose are caught at each stage, the fault is removed, and a clean rerun passes

## Then

| ID | Owner / reviewer | What | Depends on | Done when |
|---|---|---|---|---|
| TRIAL-02-P | P / O | Decision coverage survey: 97 more cases for the review views, Issued and Certificate, pushed on `claude/lane-p` (`52df798`, based on 7.45); **active** | nothing now | Regenerated on 7.46, every correction of #317 kept, each new case shown to fail when its rule is broken |
| TRIAL-28-G | G / P | D-02: labels on the stacked certificate sign-offs | TRIAL-04-G | Screenshots in a narrow window; identical at 1920x1080, 100% and 125%; version |
| TRIAL-29-G | G / I | D-04 and D-05: readable times and no leftover header line in Inspections | TRIAL-22-G | Contrast at least 4.5:1 in both themes; screenshots; version |
| TRIAL-30-G | G / P | D-03: no zero while loading, and one notice | TRIAL-22-G | A slow, a failed and an empty report each read correctly; a true zero still shows 0; screenshots; version |
| TRIAL-31-G | G / P, I | D-06 and D-07: one empty layout with Reset filters; one Full details button; sentence case | TRIAL-30-G | Every view compared; manual text and pictures updated; screenshots; version |
| TRIAL-32-I | I / P | D-08 and D-09: no projected time where cleared orders would restart the day, with the reason; a passed stop is not also updated | a free writer slot | D-08 on today's board only until D-23 is answered; D-09 needs D-24. Expected results written first, both defects reproduced then gone, model and its vectors unchanged; screenshots; version |
| TRIAL-33-O | O / P | D-13: no age colours in Ready To Issue and No-review issuance. The `iss` track declares none, but has no `ageThresholds`, so the review limits apply (`thresholdsFor`, `80-filtering.js`) | a free writer slot | Every group at every age shows its days and no colour; other views' colours unchanged; overdue counts, filters and the manual agree; screenshots; version |
| TRIAL-34-P | P / S | D-21: a past Scheduled inspection does not keep a failed permit out. `ISSUED_INSPECTIONS_SQL` returns only the earliest pending date, so a later one can be hidden: it must also report the next one from today on. The row says the old one has no result, not "Next scheduled" | TRIAL-20-P | Cases for yesterday, today, tomorrow, no date, and a past one with a later one; the other queues' membership unchanged; source manifest regenerated; screenshots; version; city-PC run of the query |
| TRIAL-12-S | S / G | CI lint covers every shipped module; the no-console start of the desktop app is tested | TRIAL-11-S | Removing a module or the guard fails a test; nothing else in the workflow changes |
| TRIAL-13-S | S / P | Index in the SQLite emulator: the shuffled certificate test takes about a second instead of 47 | TRIAL-12-S | Same rows in the same order for every seed; lost ordering and duplicates still caught |
| TRIAL-14-S | S / P | Stale case counts; add `HISTORY_TRACKS` and function names to the policies list in ADDING_A_VIEW | TRIAL-02-P | The documentation name check covers the named functions |
| TRIAL-15-S | S / G | Why single diagnostics tests take 15 to 18 seconds on Windows | none | Cause reported before any change |
| TRIAL-16-G | G / P | Do the queue buttons also run number and name together for screen readers? | TRIAL-04-G | Shown in the accessibility tree; fixed if so; ships, so needs a version |
| TRIAL-17-P | P / O | A Zoning letter in both the task list and the issuance answer would be listed nowhere (`58-tasks.js`) | TRIAL-02-P | Confirmed or refuted with a synthetic case; no rule change |
| TRIAL-24-P | P / S | A tie between two open certificate tasks: does a case fail when `CO_SQL` loses that `ORDER BY`? | TRIAL-02-P | The fault is caught |
| TRIAL-25-S | S / G | Make `tools/check-dashboard.sh` faster without losing a failure | TRIAL-13-S | Every injected failure still gives a non-zero exit; same counts; timing tests alone |
| TRIAL-26-O | O / P | DV1 covers the views the Online Permits scope suite checks, but does not count it: with the Zoning exclusion removed, `--phase DV1` still passes (found reviewing #312) | TRIAL-02-P | The same fault fails the DV1 replay |
| TRIAL-27-S | S / P | The decision replay hides skips: DV3's one counted test in `test_active_workflow_database.py` runs only on Windows, so elsewhere the stage says ok without running it. Print each stage's skips and reasons, and have the guard test read `perturbations` too (found reviewing #312; V found it too) | TRIAL-14-S | A skipped counted test is named in the output; an uncounted perturbation suite fails the guard |

## Waiting for the maintainer

| ID | From | Question | What staff would notice |
|---|---|---|---|
| D-10 | I | After a cleared order, keep a stop's original number or count from 1? The documents disagree | Stop numbers |
| D-11 | I | Say above Needs attention how many stops lost their order, since gaps cannot be seen then? | One line |
| D-12 | I | Is it enough that a result entered on a later day, with its order cleared, only appears in the cleared count of its scheduled day? | None yet |
| D-14 | O | Task Resubmitted but record status still Additional Info Required: stay in Needs Information? | Which queue |
| D-15 | O | Open Intake and Needs Information oldest first? | Order |
| D-16 | O | Show the filing date after a resubmission, and the Intake status in Left at Intake? | More on the row |
| D-17 | L | Does an agency marked Not Required or Withdrawn count as finished? | Ready or not |
| D-18 | L | Flag a finished parent that is still active, or an agency reopened after the parent finished? | A new flag |
| D-19 | L | Show since when all agencies are complete, and name the status instead of "Check activity for Traffic"? | More on the row |
| D-20 | L | Make the daily copy sort tasks in workflow order, as the live query does? Needs a city-PC run | The task shown while the live query is down |
| D-22 | P | A permit whose only completed inspection has no date is in none of the inspection queues. Where should it go? | Which queue |
| D-23 | I | Earlier day's results: when cleared orders make a projection start the day over, show "No projection" with the reason and leave the stop out of the averages? Example: the same stop is 8 minutes off with its orders kept, 80 with them cleared | Fewer false misses, fewer comparisons |
| D-24 | I | After D-09 marks a stop as passed, should the next stop's time still count the travel and work of the passed stops in between? Example: 11:01 counting them, 9:10 not counting them, 10:22 today | The next stop's time |

Answered:

| ID | Question | Answer |
|---|---|---|
| D-01 | "Do you approve 310 as version 7.47, provided V finds no visible change and recommends merging?" | December 21, 2026 (Central), in the coordinator session: "version 7.47 is ok" |
| D-02 to D-09 | The coordinator's recommendations, below | December 21, 2026 (Central), in the coordinator session: "Approve D-02 to D-09 as you recommend" |
| D-13 | When should ages in Ready To Issue turn yellow or red? A: no colours, ages still show, nothing flagged until limits are agreed | December 21, 2026 (Central), in the coordinator session: "D-13 A, D-21 A" |
| D-21 | Should an old inspection still marked Scheduled keep a failed permit off the follow-up list? A: no; only one scheduled for today or later counts, or one with no date | the same |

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
- The 7.46 certificate checks listed in the [review](../reviews/SWARM_REVIEW_7_46.md).

## Merged

| ID | Pull request |
|---|---|
| TRIAL-01-S documentation name check | [#306](https://github.com/kpbunnow/permit-review-dashboard/pull/306) |
| TRIAL-03-L Site Plan cases | [#308](https://github.com/kpbunnow/permit-review-dashboard/pull/308) |
| TRIAL-05-O Online Permits cases | [#309](https://github.com/kpbunnow/permit-review-dashboard/pull/309) |
| TRIAL-06-I Inspections cases | [#307](https://github.com/kpbunnow/permit-review-dashboard/pull/307) |
| TRIAL-07-L Site Plan diagnostic counts | [#311](https://github.com/kpbunnow/permit-review-dashboard/pull/311) |
| TRIAL-08-S documentation corrections | [#313](https://github.com/kpbunnow/permit-review-dashboard/pull/313) |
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
| 2 | 1 | | | | |
| 3 | 0 | | | | |
