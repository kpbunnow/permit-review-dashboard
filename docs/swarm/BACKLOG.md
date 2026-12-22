# Swarm backlog

The one live task list of the [swarm](README.md). Only the coordinator edits it.
Product status stays in [ROADMAP](../ROADMAP.md). As of December 22, 2026,
`main` at 7.46 (`f3f109b`).

States: **proposed**, **ready** (may start when a writer slot is free),
**active** (holds a slot), **verifying**, **decision** (waits for the
maintainer), **merged**, **dropped**. At most three are active.

Each record: identifier, owner / reviewer, scope, dependencies, and what counts
as done. Every candidate also needs a verifier (V) and green required checks on
the exact head, so that is not repeated below.

## Now

### TRIAL-10-I · the decision replay runs every counted suite · active
- Owner I / reviewers O, P · [#312](https://github.com/kpbunnow/permit-review-dashboard/pull/312) · ships nothing
- Scope: `tools/decision_replay.py`, `docs/DECISION_COVERAGE.json`, the day-read cases
- Depends on: nothing. First in the merge order
- Done when: DV1 to DV6 and CO2 replay on the combined tree; the extra suites of DV2, DV3 and DV6 run, and a failure in one fails the command

### TRIAL-11-S · tighten the documentation name check · ready, second
- Owner S / reviewer G · [#315](https://github.com/kpbunnow/permit-review-dashboard/pull/315) · ships nothing
- Scope: `tests/test_docs_names.py`
- Depends on: TRIAL-10-I merged
- Done when: valid names pass, renamed and missing ones fail with document, line and name, and false matches are shown not to pass; checked against the current documents

### TRIAL-04-G · keyboard and screen reader fixes in Full details · ready, third
- Owner G / reviewer P · [#310](https://github.com/kpbunnow/permit-review-dashboard/pull/310) · **ships; needs a new version and decision D-01**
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
| TRIAL-02-P | P / O | Decision coverage survey: 97 more cases for the review views, Issued and Certificate, pushed on `claude/lane-p` (`52df798`, based on 7.45) | TRIAL-10-I | Regenerated on 7.46, every correction of #317 kept, each new case shown to fail when its rule is broken |
| TRIAL-12-S | S / G | CI lint covers every shipped module; the no-console start of the desktop app is tested | TRIAL-11-S | Removing a module or the guard fails a test; nothing else in the workflow changes |
| TRIAL-13-S | S / P | Index in the SQLite emulator: the shuffled certificate test takes about a second instead of 47 | TRIAL-12-S | Same rows in the same order for every seed; lost ordering and duplicates still caught |
| TRIAL-14-S | S / P | Stale case counts; add `HISTORY_TRACKS` and function names to the policies list in ADDING_A_VIEW | TRIAL-02-P | The documentation name check covers the named functions |
| TRIAL-15-S | S / G | Why single diagnostics tests take 15 to 18 seconds on Windows | none | Cause reported before any change |
| TRIAL-16-G | G / P | Do the queue buttons also run number and name together for screen readers? | TRIAL-04-G | Shown in the accessibility tree; fixed if so; ships, so needs a version |
| TRIAL-17-P | P / O | A Zoning letter in both the task list and the issuance answer would be listed nowhere (`58-tasks.js`) | TRIAL-02-P | Confirmed or refuted with a synthetic case; no rule change |
| TRIAL-24-P | P / S | A tie between two open certificate tasks: does a case fail when `CO_SQL` loses that `ORDER BY`? | TRIAL-02-P | The fault is caught |
| TRIAL-25-S | S / G | Make `tools/check-dashboard.sh` faster without losing a failure | TRIAL-13-S | Every injected failure still gives a non-zero exit; same counts; timing tests alone |

## Waiting for the maintainer

| ID | From | Question | What staff would notice |
|---|---|---|---|
| D-01 | G | Approve #310 and its version number? | Tab reaches the contacts and Create Email; screen readers read the tables and cards properly |
| D-02 | G | In a window under about 1,230 px, label the stacked certificate sign-offs ("Inspector: Not reported")? [Before](https://github.com/kpbunnow/permit-review-dashboard/blob/20999493be916beeabfc41dff7c52755b141276c/g1/co-details-half-width-before.png), [after](https://github.com/kpbunnow/permit-review-dashboard/blob/20999493be916beeabfc41dff7c52755b141276c/g1/co-details-half-width-after.png) | Labels |
| D-03 | G | While a report loads, show "..." instead of "0 Ready to issue", and keep one of the four loading messages. Which one? | No false zero |
| D-04 | G | Inspections: readable colour for finished stops' projected times (contrast is 2.88 to 4.28; the minimum is 4.5) | Darker text |
| D-05 | G | Inspections: hide the header line left over from the previous section | One line less |
| D-06 | G | One layout for "nothing matches", with Reset filters in Inspections too | Consistent empty lists |
| D-07 | G | One size and wording for the Full details button; sentence case or title case for buttons? | Button size and labels |
| D-08 | I | After earlier stops lose their route order and no result time can be read, the remaining stops are projected from the start of the day. Show no time instead? | A reason in place of a wrong time |
| D-09 | I | A stop can be both "updated" and "No result entered" when a later result has an unreadable time. Should that result mark it passed? | One status instead of two |
| D-10 | I | After a cleared order, keep a stop's original number or count from 1? The documents disagree | Stop numbers |
| D-11 | I | Say above Needs attention how many stops lost their order, since gaps cannot be seen then? | One line |
| D-12 | I | Is it enough that a result entered on a later day, with its order cleared, only appears in the cleared count of its scheduled day? | None yet |
| D-13 | O | Permits awaiting issuance turn red at the plan-review age limits, though that view declares none. Which limits? | Colours in Ready To Issue |
| D-14 | O | Task Resubmitted but record status still Additional Info Required: stay in Needs Information? | Which queue |
| D-15 | O | Open Intake and Needs Information oldest first? | Order |
| D-16 | O | Show the filing date after a resubmission, and the Intake status in Left at Intake? | More on the row |
| D-17 | L | Does an agency marked Not Required or Withdrawn count as finished? | Ready or not |
| D-18 | L | Flag a finished parent that is still active, or an agency reopened after the parent finished? | A new flag |
| D-19 | L | Show since when all agencies are complete, and name the status instead of "Check activity for Traffic"? | More on the row |
| D-20 | L | Make the daily copy sort tasks in workflow order, as the live query does? Needs a city-PC run | The task shown while the live query is down |
| D-21 | P | Failed Inspection Needs Follow-up: does an old inspection still marked Scheduled in the past keep a permit out? The 6.38 changelog and the manual disagree | Which queue |
| D-22 | P | A permit whose only completed inspection has no date is in none of the inspection queues. Where should it go? | Which queue |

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
| 2 | 0 | | | | |
| 3 | 0 | | | | |
