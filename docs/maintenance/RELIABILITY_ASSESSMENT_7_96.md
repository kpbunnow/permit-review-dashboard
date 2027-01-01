# Reliability assessment of 7.96

January 1, 2027. Development tools, tests and documentation only: no file that ships was
changed, and 7.96 (`f79cc50`) is as approved. Everything here used synthetic data on a Linux
computer; no city system was contacted.

## Summary

- **No defect was found that affects the release of 7.96.** One small defect is confirmed (RA-01, P3).
- A long workday in one window, with every kind of report failure, ends with the same lists, cards and
  counts as a dashboard just opened. Memory settles; nothing accumulates.
- Updates from 7.58, 7.86, 7.94 and 7.95 to 7.96, the way back and a second update keep a person's choices, notes and follow-ups.
- 31 deliberate mistakes in the business rules: 28 were noticed, 3 were not. Tests now cover those three.
- What only a city PC can show is listed at the end.

## What existed already

| Area | State | What was done |
|---|---|---|
| Speed, load limits, one-time sizes (`perf_baseline`, `stress_limits`, `scale_audit`) | Covered | Nothing |
| A long session, memory and recovery over time | **Missing** | `tools/endurance.cjs`, `tools/endurance_server.py` |
| Query contracts, columns, row keys, field tracing, decision cases run through the real SQL | Covered | Inspection only |
| One permit read the same on every surface | Partly | One test over every decision case |
| Update, repair, rollback, damaged or interrupted copies (`test_desktop_app`, `test_update_folder`) | Covered | Nothing |
| File rehearsal between two packages (`rehearse_update`) | Partly | Also checks the person's own files |
| A person's choices in the browser across versions | **Missing** | `tools/rehearse_profiles.cjs` |
| Deliberate mistakes | Partly: inside single suites | `tools/mutation_check.cjs` |
| Live query results, Windows, Outlook, the network share | City PC only | Listed below |

## Confirmed defect

**RA-01 (P3): "N rows skipped" can be the previous list's number.** The notice beside the count adds up
the skipped rows of the reports of the open list. It is worked out when a report arrives or the section
changes, not when the list changes inside a section. So after Issued Permits, going back to Building Code still
shows Issued Permits' number until the next refresh. *Effect:* a wrong number in that notice, or none where
there is one. No permit, count, card or status is wrong. *Reproduce:* `node tools/endurance.cjs --cycles 8 --seed 1` with the page of 7.96 (`--html`).
*Cause:* `80-filtering.js` line 683 compares `sectionOf(rt)`. *Proposed correction, not made:* compare `rt`. With that
one change in a copy, the run passes. *Approved by the maintainer on January 1, 2027, for the next version* (D-137).

## Long sessions (M1)

Each cycle changes or breaks the reports, moves the clock 25 minutes, refreshes and uses every section. Every
fourth cycle, the window is compared, view by view, with one just opened.

| Run | Cycles | Result |
|---|---|---|
| Three runs, different seeds | 132 | No difference beyond RA-01, no page error, no growth |
| One window, 25 minutes of real time | 308 (22 of each of the 14 kinds of report answer) | Memory and recovery only, see below |
| Server, 75 seconds, 2,000 requests, 115 failed workers or time-outs | 50 rounds | Settles at 82 to 97 MB, 2 PowerShells kept, no thread, file or process left; all 17 reads after the faults answered |

Over the 25 minutes: memory after clean-up 7.4 MB at the start, 9.3 after 36 cycles and 10.5 after 280 (13 to 14 right after a
1,500-permit list, which goes again); 165 listeners, 1 timer and no open request at every reading; storage 16 KB (88 KB with
change history); refresh 176 ms in the first half and 177 in the second. About two page nodes a cycle are added, too
few to matter. That run started before its tool could set RA-01 apart, and it kept only the first 40 of its differences (all RA-01), so
its comparison is not counted; the three runs are. The page holds one copy of a longer list (3.5 MB for 1,500 permits) until it is used
again with other data; an earlier setting of the tool took that for growth (ledger E2) and now keeps it away from a reading.

*Thresholds* (in the tools): growth is reported when later readings are higher than earlier ones in most pairs, and by more than 2 MB,
500 nodes, 50 listeners, 3 timers or 20 KB; server 5 MB, 3 threads, 5 files. *The tools do find faults:* a planted memory leak, a
planted server leak and an older answer kept in place of a newer one were each reported.

*Not shown:* the page's clock is moved, so this is no eight-hour baseline; the built-in Edge window, Windows
sleep and real PowerShell memory need a city PC. A longer soak was not run: the readings had been level for 20 minutes.

## Data (M2)

Inspection of the 17 registered queries found no new defect. The offline audit already holds each one to its columns,
row key and contract. A repeated row, a lost or exchanged column, a wrong date and a swapped permit are each caught by an existing test.

| Query | One row per | Required + optional columns | Row limit | Checked live |
|---|---|---|---|---|
| active_workflow, historic | Record | Report layout | None: whole list | In use |
| land_use, land_use_live | Record and task | Report layout | None: whole list | In use |
| tasks | Record and workflow step | 4 | None: whole list | Accepted |
| issuance | Record and workflow step | 6 + 6 | None: whole list | Changed in 7.87: **pending** |
| issued | Record | 4 + 11 | 120,000 | Changed in 7.87: **pending** |
| issued_contacts, certificate_contacts | Record and contact | 3 + 5 | 300,000 and 100,000 | Changed in 7.87: **pending** |
| issued_inspections | Record | 3 + 8 | 120,000 | Changed in 7.87: **pending** |
| intake | Record | 3 + 31 | 20,000 | Changed in 7.87: **pending** |
| certificates | Record | 2 + 28 | 20,000 | Changed in 7.87: **pending** |
| inspections | Inspection of one record | 3 + 5 | 500 | Comparison pending |
| route_day, inspection_actuals | Inspection of one day | 7 + 11, 7 + 16 | 2,000 and 3,000 | Comparison pending |
| history | Record, step and change | 7 | 100,000 | Accepted |
| site_places | Place of one record | 5 + 20 | 100,000 | Passed December 27 |

An answer over its limit is refused with a message, never cut. The new test compares the row, the copied row
and the Action Center for every review, Site Plan, issued and certificate case: same list, person, date and age.
Metrics, My Work & Team and the briefing were not added to it; each has tests of its own. No new city diagnostic was
written: `sql_dev.py check NAME --live` and `--diagnose --database` already answer these questions. No speed claim is made.

## Updates and rollbacks (M4)

| From | To 7.96 | Back | Again | Old and new window together |
|---|---|---|---|---|
| 7.58, 7.86, 7.94, 7.95 | Kept | Kept | Kept | Kept |

Each old page is the one in this repository (7.58 and 7.86 were compared with the packages staff got), and its
own controls made the choices: theme, density, Accela module, saved cards, reviewer, Inspections choices, a tracked permit
with note and follow-up, an acknowledged change and the Action Center's name. The files beside the versions (`settings.ini`, browser profile,
arrival history) stay as they were. A damaged copy is refused.

*Changes on purpose:* the last check before 7.95 is not read by 7.95 and later (approved; it stays stored, so 7.94 still
has it after going back); the email signature is not used since 7.72; what My Work & Team compared last moves on with each load.
*Known:* a 7.95 window left open beside 7.96 does not take turns when saving the last check. Close old windows after the update.

## Tests (M5)

`tools/mutation_check.cjs` made 31 mistakes one at a time in copies: issuance 9, intake 2, reviews 2, certificates 7, issued 1,
email 4, change tracking 4, SQL 2. Not noticed, each now tested: a `+` in an email address sent unencoded; the page ticking an address
while two reports disagree about the record; a permit that moved to another list called gone. None was a defect in the page.
One timing check (`test_work_states`) failed once on a busy computer with nothing wrong; it now measures again when a reading looks slow, and still fails on a slow rule.

## Structure (M3)

1,418 page functions. Complexity is concentrated, not spread. Nothing needs rewriting. Counts are decision points, by script.

| ID | Where | Evidence | Risk | Suggested, and when | Effort | Protected by |
|---|---|---|---|---|---|---|
| MR-1 | `59g parseArrivalReview`, `59f parseArrivalEnvelope` | 121 and 83 | Low: strict readers, one check after another | Leave | None | Arrival fixtures |
| MR-2 | `65 observeWork` | 77, and it reads and saves | Medium: hard to change safely | Separate reading from saving, when next changed | 1 day | `work` tests and scenarios |
| MR-3 | `59b contactState` | 71 | Medium: decides whose contacts are shown | A table of cases first, when next changed | 1 day | DV8 cases |
| MR-4 | `85-action-changes.js` | 1,007 lines; most findings of 7.94 to 7.96 | Medium | No new feature there before sharing is tried on city PCs | None | `last-check`, `action-changes` |
| MR-5 | `serve_dashboard.py`, `report_scripts.py` | 3,211 and 2,621 lines | Low: split by section, well tested | Leave | None | 1,423 Python tests |
| MR-6 | 9 functions only tests call, such as `findRecord`, `scopedImport` | Static search | Very low | Remove in a later cleanup | 1 hour | Unit tests |

*Exercise, a new view:* settings are declared in one place, and existing tests name each missing piece (`docs/ADDING_A_VIEW.md`). The cost is
in the decision cases and the live check, not in the code. No configuration value is unused.

## Housekeeping (M6)

All links between current documents work. The workflow's GitHub permissions are read-only and its actions are pinned. No dependency was changed.

## Proposed role (M7), for the maintainer's decision

No new agent. Add to V, on request only: *"Reliability audit. Before a staff package that changes loading, saving or updating, run
`endurance.cjs`, `endurance_server.py`, `rehearse_profiles.cjs` and `mutation_check.cjs` once on the candidate. Report only reproduced differences."*
The swarm's instructions were not changed.

## Use of computing

Model use is not visible to the swarm, so no figure is given. One agent did the work, with one independent check; no specialist was started,
because scripts answered the questions. Test runs are in [ledger.json](ledger.json). The full suites ran in GitHub Actions: once on the first revision, which failed one Windows timing test, and once on the final one.

## Next, in order of value

| ID | P | Objective | Evidence | How | Needs | Effort | Done when |
|---|---|---|---|---|---|---|---|
| N-1 | 1 | The seven queries of 7.87 confirmed live | Never run on a city PC | `sql_dev.py check NAME --live` | City PC | 30 min | Seven "ok" |
| N-2 | 2 | Windows acceptance of 7.96 | Synthetic runs cannot show it | The rollout sheet | City PC | 1 hour | Sheet filled in |
| N-3 | 3 | RA-01 corrected | Above | One line and a scenario | Approved (D-137) | 1 hour | The endurance run passes |
| N-4 | 3 | The remaining queries compared with Accela | Table above, "comparison pending" | Spot checks by staff | City PC | 2 hours | Recorded in RELEASE_ACCEPTANCE |
| N-5 | 3 | One real workday measured | No eight-hour baseline | Note the memory of the window and server at 8, 12 and 4 | City PC | 10 min | Level after noon |

## Correction, January 1, 2027 (FND-01)

Three of the tools above could say more than they knew. They are corrected, each with tests (`tests/js/maintenance-tools.test.js`):

- `compare_releases.cjs` read every number with two decimals as a version, so a balance of $25.00 and one of $0.00 looked the same.
  **Its comparisons before this date could not see a changed amount.** Repeated with the corrected tool, 7.96 and 7.97 differ only in
  the "rows skipped" notice of RA-01, in 8 situations and 18 screens. Earlier pairs were not repeated.
- `endurance.cjs` said PASSED when it had too few readings to judge growth (fewer than 32 cycles). The long runs above had enough.
  Repeated on 7.97 with the corrected tool: 36 cycles, no problem, no growth.
- `mutation_check.cjs` passed over test files that do not exist and counted a test that could not run as a detection. Repeated after the
  correction: 31 mistakes, 31 detected by a test that ran and failed.

## Only on a city PC

Memory of the Edge window and of real PowerShells over a day; sleep and wake; an update while a window is open and files are
locked by Windows; a person without rights to the update folder; Outlook drafts; Accela links; the network share (A1 to A15).

## Running the tools

`NODE_PATH` as in the README. None of them ships, and none runs in GitHub Actions.

```bash
node tools/endurance.cjs --seed 1                      # 36 cycles, 3 minutes; --minutes 25 for a soak; --functional for a short run
python tools/endurance_server.py --seconds 75          # Linux
node tools/rehearse_profiles.cjs 7.58=8f14ac9 7.86=fead40d 7.94=14f4fe8 7.95=08edfac
python tools/rehearse_update.py OLD.zip NEW.zip
node tools/mutation_check.cjs                          # 2 minutes
```

A weekly run of the first two in GitHub Actions is possible; it needs the maintainer's approval.
