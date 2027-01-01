# Decision verification

Automated checks that each view puts the right permit in the right queue, for
the right reason, as often as intended. They also check that the list,
Full details, the counts and copied text say the same thing. The plan is
[DASHBOARD_DECISION_VERIFICATION_PROMPT.md](archive/DASHBOARD_DECISION_VERIFICATION_PROMPT.md).
Status per phase is in the [roadmap](ROADMAP.md#authoritative-status-register) (rows DV1–DV7).

Everything here runs on synthetic data, mocks and loopback only. Nothing
contacts city SQL Server, SSRS, Accela or email. A passing check shows what
the registered query text and the page decide on synthetic tables. It does
not show that SQL Server compiles the query, or what Madison's tables hold.
That is the [city check](#city-check) at the end of this page.

## How a phase is built

The Certificate of Occupancy audit (CO2, 7.29) set the pattern. Each phase
reuses it:

1. **Hand-written cases.** A generator in `tools/` writes the synthetic
   Accela rows for each case and what staff must see. The expectations are
   written from the documented rules, never from the code under test, a
   diagnostic count or a captured screen. Record numbers use 2099. Names are
   Pat Example and Sam Test.
   Shared pieces (identity, loading, the answer's XML shape, writing the
   fixtures) are in [`tools/decision_cases.py`](../tools/decision_cases.py).
2. **The registered query.** [`tools/sql_emulate.py`](../tools/sql_emulate.py)
   translates the exact query text the server ships into SQLite. It handles
   batches, temporary tables, `CROSS APPLY`/`OUTER APPLY`, `STUFF` lists,
   `ISNULL`, `TOP 1`, `CONVERT` and string `+`. Any other construct is
   refused with an error rather than read some other way. Tables use
   SQL Server's case- and trailing-space-insensitive comparison. A query that
   reads `GETDATE()` is given the case's fixed clock.
3. **The server contract.** The answer goes through the server's own answer
   checks (`_database_answer_problem`) and the probes count the same
   population.
4. **The page.** The same answer goes through the page's reader, merge,
   decision, view membership, details and counts (`tests/js/*-cases.test.js`).
5. **The browser.** Rows, cards, Full details, copy and refresh sequences run
   in Chromium (`tools/smoke/<area>.cjs`).

Every comparison uses the full parent key: agency and the three Accela IDs.
A failure names the first stage that differs, the case, the seed and how to
replay it. Each phase has a test that changes one synthetic fact without
changing the expectation and checks that the failure is reported.

## Replay

From a clean checkout, with Python 3.14 and Node, one command (DV7) replays
everything, one phase, the phase covering a view, or one case with one more
seed:

```bash
python tools/decision_replay.py
```

```bash
python tools/decision_replay.py --view needinsp --case Q18 --seed 7
```

It stops at the first failing stage and prints the phase, stage, case, seed
and the command that replays that stage; `--dry-run` prints the commands,
`--browser` adds the phase's browser scenarios and `--summary` prints the
coverage summary. The steps it runs, by hand:

```bash
python tools/make_issuance_cases.py --check
```

```bash
python -m unittest tests.test_issuance_cases -v
```

```bash
node --test tests/js/issuance-cases.test.js
```

The same three steps for every phase (`make_<area>_cases.py`, `test_<area>_cases.py`, `<area>-cases.test.js`): `issuance` (DV1), `intake` (DV2), `issued` (DV3) and `site_plan` (DV4; the page test is `site-plan-cases.test.js`), `review` (DV5) and `arrival` (DV6).

One case and one extra seed:

```bash
ISSUANCE_CASE=R22 ISSUANCE_CASE_SEED=7 node --test tests/js/issuance-cases.test.js
```

The browser scenarios for one phase (needs the development Playwright, see
the README):

```bash
SMOKE_ONLY='DV1' node tools/browser_smoke.cjs issuance
```

## Inventory

Every shipped view, its queues and its decision panels. A view's settings are
in `REVIEW_TYPES` (`src/js/15-review-types.js`). Its source is in
`REPORT_SOURCES` (`src/js/57-reports.js`) and `docs/SOURCE_MANIFEST.json`.
"Phase" is the DV item that verifies it; "Gap" is what is not verified yet.

| View (id) | Source and key | Eligibility | Decisions and blockers | Freshness | Rule reference | Tests | Phase / gap |
|---|---|---|---|---|---|---|---|
| Ready To Issue (`issue`), Online Permits | `issuance` (`ISSUANCE_SQL`), one row per active Permit Issuance task; record by RecordID, parent by AccelaID1–3 | Permitting/Building or Zoning, record active and not over (void, closed, withdrawn or expired, D-108), Permit Issuance active and unfinished; BLD records only; never a Building Code or Zoning permit | Ready to issue / Balance due / Waiting On Building Permit / Needs Professional / Needs verification. Blockers: no licensed professional (D-125), a linked building permit not issued, unclear or closed out (D-97), Collect balance, Credit balance, Missing balance, Uninvoiced fee, Missing fee data, Hold or lock, Missing hold data, Open prerequisite, Missing task data, Additional info requested or another record status that contradicts issuance (D-108), Inconsistent data, Conflicting evidence, Record identity, Refresh required | Live only; a file copy, an old, failed or future read withdraws Ready | `ISSUANCE_SQL` comment in `report_scripts.py`; [Online Permits review](reviews/ONLINE_PERMITS_REVIEW_7_03.md) | `issuance-cases`, `issuance.test.js`, `online-permits-scope`, smoke `issuance` | **DV1 done** |
| Intake, Needs Information, Intake Task Still Open (`intake`, `needinfo`, `intakeother`) | `intake` (`INTAKE_SQL`), one row per BLD record; the latest open Intake task | BLD records at an active, unfinished Intake task; split by `intakeItemQueue` | queue; status shown; age warnings 3/5 (Intake, from filing) and 7/10 (Needs Information, from the newest request) business days; Intake Task Still Open never flagged; daily counts | live; only a current live read is a daily count | `INTAKE_SQL` comment, `CONFIG.INTAKE`, OP1 | `intake-cases`, `intake.test.js`, smoke `issuance` | **DV2 done** |
| Issued permits and six queues (`issued`, `needinsp`, `nextinsp`, `failinsp`, `expiring`, `renewal`, `expired`) | `issued`, `issuedInspections`, `issuedContacts` | issued in the last 7,306 days and not closed; queue rules in `59a-issued.js` | queue membership; latest inspection type, result, date and notes | live | `docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md`, I1 | `issued-cases`, `issued.test.js`, `test_issued_source.py`, smoke `issuance` | **DV3 done** |
| Certificate of Occupancy (`co`) | `certificates` (`CO_SQL`), one row per permit | issued BLDNRC/BLDNCC until the certificate task is completed | Ready to issue / Waiting / Clean-up, open items and manual flags | live only | [CO intake](SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md) | `co-cases`, `test_co_cases.py`, smoke `issuance` | done in CO2 (7.29–7.31) |
| Site Plan Review (`lu`) and One agency remaining | `landuse` (`LAND_USE_LIVE_SQL`), one row per task | land use records with an open task in the one-year window | task status categories; Ready to advance; LM agency remaining | live, then daily copy, then report | `CONFIG.LAND_USE`, SP2 | `site-plan-cases`, `dashboard.test.js`, smoke `landuse` | **DV4 done** |
| Building Code (`plan`), Zoning (`zon`), Sign/Letter (`sign`) | `main` report and `tasks` (Assignments); Sign/Letter also `issuance` (D-106), and Building Code for the choices under At Permit Issuance (D-107) | records with a Plan or Zoning Review track; Sign/Letter by record type, and ZON records at Issuance | In line, Needs review, Revisions needed, Approved awaiting other, Ready | report, tasks live | `STATUS_TO_CATEGORY`, `REVIEW_TRACKS` | `review-cases`, `dashboard.test.js`, `render.test.js`, `tasks.test.js`, smoke `filters` | **DV5 done** |
| Historic (`hist`) | `historic` report or SQL | unfinished Historic reviews (HIST1) | Historic task groups | report or live | HIST1 | `review-cases`, `historic-flags.test.js`, smoke `historic` | **DV5 done** |
| Inspections (layout section) | `arrivalPredictions` (derived), `route_day`, `inspection_actuals` | today's routed Building inspections | stop order, projected time, trust state, Needs attention | live, America/Chicago date | `docs/PLAN_INSPECTION_ARRIVALS.md` | `arrivals.test.js`, `test_arrival_*.py`, smoke `inspections` | **DV6 done** |
| Readiness in other views | issuance evidence (`issuanceVerdict`) | a permit at Permit Issuance shown in another view | Ready to issue only with current issuance evidence | live | R1 | `issuance.test.js`, smoke R1 | DV1 (verdict), DV5 (other views) |
| My work & team, Metrics | the views above | personal tracking; counts | counts and handoffs | per source | PERF1, D1 | `work-center.test.js`, `history.test.js` | staff acceptance deferred; DV5 counts |

## DV1 · Ready to Issue and no-review issuance

**Cases.** 170 hand-written cases in
[`tools/make_issuance_cases.py`](../tools/make_issuance_cases.py)
(fixtures `tests/fixtures/issuance_cases.json` and
`issuance_cases_answer.xml`; never edit them by hand). They cover:

- active, completed, unreached, reopened and doubly-flagged Permit Issuance;
  two active issuance tasks; one task row repeated;
- absent reviews, explicit Not Required (any case and spacing), mixed and
  blank review statuses, statuses that only begin with Not Required;
- approval, a review still active, other prerequisites, inspection and
  closing tasks (not prerequisites);
- balance due, partial payment, credit, no balance row, two disagreeing
  balance rows;
- invoiced, uninvoiced ($0 and not), inactive and absent fee lines;
- applied, released, inactive and notice conditions; holds and locks;
- void and inactive records, other agencies, other record groups, PERTEM and
  PTRM, a PERTEM recorded as Building, ZON records, a Zoning-type BLD record;
- two permits for one project, neighbours with and without reviews, and two
  permits under one record number;
- one, two, removed, unnamed and no licensed professional, alone and beside
  every other blocker; a sign permit without one (D-125);
- a building permit issued again, completed or not (D-126).

There is also a seven-step refresh sequence for one permit: no licensed
professional (with and without a balance), balance due, payment, a new hold, its release, completion.

**Ages.** `tests/js/issuance-ages.test.js` puts each decision at 13 ages, on
both sides of every limit the review views use. Ages show and are never
coloured or overdue in At Permit Issuance (D-13). Building
Code and Zoning keep their colours. Ready To Issue does not offer the Overdue
queue, and a saved one opens as All (D-29). The same holds in Issued permits
and Certificate of Occupancy, where no stage can be overdue at any age (D-46).

**Stages verified.**

| Stage | Check | Where |
|---|---|---|
| SQL | Rows per case (exact multiplicity), parent, no-review basis, open-task names; five shuffled loads | `tests/test_issuance_cases.py` |
| Probes | `db_issuance_live` and `db_issuance_no_review` count the same parent keys; `db_issuance_fees_new` the same fee lines; `db_issuance_people` reads the contact, professional and Intake history tables the query needs | same |
| Server | The answer passes the server's answer checks for the `issuance` view | same |
| Reader and merge | Every row read; repeated rows and respelled flags (`y`, `n `, `PERMITTING `, ` permit issuance`) give the same permits; a malformed answer is refused whole | `tests/js/issuance-cases.test.js` |
| Decision | Decision, blockers in order, next action, no-review basis; one permit per record | same |
| Views | Exact list of every view that lists the permit (all 18 views asked) | same |
| Details | `issuanceVerdict` and its text match the row | same |
| Counts | Records per view and per decision; two tasks count once | same |
| Freshness | Old, failed, daily-copy, future and file evidence never shows Ready; an absent permit is not a failed source | same |
| Swap | Two permits swap outcomes; totals stay the same | same |
| Browser | Rows, cards, no-review queue, Full details and Copy list for every case; the refresh sequence with a failed refresh, a filter kept and Full details | `tools/smoke/issuance.cjs` (DV1) |

**Result.** Every stage agrees with every hand-written case on every seed. No
product defect was found. One change one fact at a time (a hold on R01, a
Plan Review added to N01, R01's issuance task finished) is reported at the
right stage and case.

**Not verified offline.** SQL Server compiling and planning the batch;
Madison's real columns and values (especially `GF_ITEM_STATUS_FLAG`,
`B1_CON_STATUS` and `B1_CON_IMPACT_CODE`); the street address line; the
transport and PowerShell writer on Windows (covered by the existing Windows
CI job, not by these cases).

**Owner decisions (current behaviour is kept until decided).**

1. **Decided December 24, 2026.** A Plan or Zoning Review that never finished
   makes the permit Needs verification although it is not active, and is named
   "(not marked complete)" (N06, V01 to V16). Its completion flag decides, as in Full
   details (`taskFinished`). A review that is Not Required, Withdrawn or Closed
   does not count (D-60 to D-65). Other tasks still count only while active.
   `db_issuance_unfinished_review` counts these permits in the city, and
   `db_issuance_approved_unmarked` those that only lack the flag on an Approved
   review. **Decided December 26, 2026 (7.58):** a Plan and a Zoning Review that
   were both never started (no status, not active, not complete) hold nothing
   (Y01 to Y10); one started, or only one of the two present (N06), still
   does. `db_issuance_never_started` counts them: 109 of 496 that day.
2. The balance is the payment authority. TotalFee and TotalPaid are shown but
   not compared. A zero balance with less paid than assessed stays Ready.
3. Only applied Lock and Hold conditions block. Notice and other severities
   do not (R13).
4. A PERTEM recorded as Permitting/Building is listed by the query and counted
   by `db_issuance_live`, but no Online Permits queue shows it (S07; SA17).
5. A Zoning-type permit with a BLD record number is in Ready To Issue (S10).
   A ZON record is in Sign/Letter, At Permit Issuance (S09, G01–G13; D-106).
6. Two active Permit Issuance tasks on one permit show as one row and count
   once (T05, N13).

## DV2 · Online intake

**Cases.** 72 hand-written cases in
[`tools/make_intake_cases.py`](../tools/make_intake_cases.py) on a fixed
clock, Wednesday 18 March 2099 (a month with no city holiday, so ages are
counted by hand). They cover:

- Intake ages at 0, 2, 3, 4 and 5 business days, a Saturday filing, a filing
  with a time of day, other spellings, an assigned clerk, a balance due and
  contacts (including an applicant whose contact ended the day before, and
  one ending today);
- Needs Information at 6, 7 and 10 business days, Application Incomplete, a
  request made only on the record status, and other spellings;
- the newest request (D-26, R01–R15): the record's request after, on and before
  the day of the task's, either or both without a date, a newer status that is
  not a request, and a date after today;
- Intake Task Still Open (In Process, Issued, no record status), never flagged;
- trade permits and the building permits they are linked to (D-101, B01–B15):
  waiting, issued since, several, closed out or unclear, linked from either
  side or not at all, with another task open, and asked for information;
- not listed: completed or inactive Intake, ZON and PERTEM records, inactive
  records, other agencies, no Intake task; and listed with no completion flag
  or an Intake task named in other case;
- two open Intake tasks: older request and newer blank, older blank and newer
  request, and two on one day (the later step); the assignee is the one on the
  task that is read;
- queue boundaries: a request on a record that moved on is Needs Information;
  a task status that is not a request, or a record status that only begins with
  Online Submittal, does not make a record that moved on a new submission.

There is also one permit's sequence: online submission, a request for
information, resubmission, then accepted and at Permit Issuance. Each step
has its intake and issuance answers.

**Holidays.** 21 more cases, each on its own clock, put the warnings across a
City closure: Thanksgiving week, Christmas to New Year (into the next year),
MLK Day, Memorial Day, Juneteenth, Labor Day, and 4 July on a Saturday, which
closes nothing. They check the day before, and the day of, the Intake 3/5 and
Needs Information 7/10 limits. A test counts plain weekdays separately to
confirm that every case but the Saturday one spans a closure.

**Refreshes.** Four permits go through five refreshes of one running page. One
only changes assignee (nobody, Pat Example, Sam Test, nobody), which never
restarts its age. One moves from Intake to Intake Task Still Open to Needs Information
and out. One is asked, resubmits, is asked again, then reaches Permit Issuance,
where it is reassigned. One never changes. Queues, chips, ages, the Staff
column and **Unassigned only** are checked at each step.

**Exclusions.** `tests/js/online-permits-scope.test.js` offers one permit per
Online Permits queue with each kind of owner: Building Code, Zoning, both, an
approved review, and reviews that are both Not Required (which no review view
lists, so the permit stays; at Permit Issuance, see the next table). It repeats this across refreshes and offers a sign
and a Zoning letter to the queues.

**Not Required reviews at Permit Issuance.** The maintainer chose the views
(December 21, 2026: D-32, D-33, D-34 and D-37 in the
[history](swarm/HISTORY.md); December 23, 2026: D-60 to D-65). A permit is never
left without a view, so three rows depend on whether the queues can list it.

| Reviews in the main report, permit at Permit Issuance | Queues can list it | Queues cannot |
|---|---|---|
| Both Not Required (D-32) | At Permit Issuance | Building Code, Zoning |
| Only one review, Not Required (D-33) | At Permit Issuance | that review's view; when the other is blank, not absent, the blank one's view (see below) |
| One Not Required, the other approved (D-34) | the approved review's view | the same |
| One Not Required, the other open or not started (D-37) | the open review's view | the same |
| One Not Required, the other with a status the dashboard does not know (D-61) | the other review's view | the same |
| No review started, and the issuance answer says there is none (D-63) | At Permit Issuance | the views of its reviews |
| One Not Required, the other Withdrawn or Closed (D-60) | Building Code, Zoning: see below | the same |
| Both Not Required, but the issuance answer reports a review that is not (D-62) | Building Code, Zoning | the same |
| A sign whose Zoning Review is Not Required (D-64) | Sign/Letter | the same |
| BLDCRZ or BLDRRZ, Zoning Not Required, Building Code open or approved (D-65) | Zoning | the same |
| Any other | the views of its reviews, as before | the same |
| Only in the issuance answer | At Permit Issuance | nowhere to list it: the queue says why |

The queues can list a BLD permit that an issuance answer lists as needing no
review, whether that answer is current, being refreshed, old, or kept after a
failed refresh (it then says Needs verification). They cannot while issuance
loads for the first time, has failed with no copy, or does not list the permit,
or while the main report is old or failed (**Queue unverified**). The report
server writes the same blank for a review not started and one the permit does
not have. The issuance answer, which reads every task, tells them apart;
without it, a blank is a review not started (D-37), so a permit with Zoning Not
Required and Building Code blank is in Building Code only. An open task on the
live list always counts as an open review, even where the main report still
says Not Required.

| Order of events, both reviews Not Required | Staff see | Never |
|---|---|---|
| Main arrives, issuance late | Building Code and Zoning, then the queues | both at once |
| Issuance arrives, main late | the queue is unverified, then the permit in it | a review view after the queues list it |
| Issuance fails, retry works | Building Code and Zoning, then the queues | nowhere |
| Issuance refresh fails | still in the queues, Needs verification | Ready to issue |
| Main refresh fails | the queue is unverified; Building Code and Zoning until main is back | nowhere |
| Issued, main not caught up | Building Code and Zoning until main drops it | the queues |
| A review is required again | that review's view | the queues |
| A review is required again but not started; the issuance copy was read before that and Assignments is unavailable (a limit) | the queues until any of them answers: Needs verification if the issuance refresh failed, otherwise as that copy says, which can be Ready to issue | nowhere |

The last row is a known limit: the issuance copy, by minutes the older one, still
says that no review is needed. Trusting the blank status instead would move permits out of the
queues at every failed refresh.

D-60 sends a permit with a Withdrawn or Closed review to the queues once the
issuance answer agrees that no review is needed. It never does: `ISSUANCE_SQL`
says so only for no Plan or Zoning Review task, or every one Not Required
(`tests/test_issuance_population.py`). So the page has no rule for it and the
permit stays; moving it needs a change to that query.
`tests/js/online-permits-scope.test.js` holds every row (TRIAL-43).

**Stages verified.** SQL rows, the Intake task read and its contacts by full
key, with five shuffled loads (`tests/test_intake_cases.py`).
`db_intake_live` lists the same parents. The three queue probes count the
same queues the page draws. The server's answer checks pass. The translation
of `CROSS APPLY (SELECT TOP 1 …)` drops a row with no match.

On the page (`tests/js/intake-cases.test.js`): queue, status shown,
business-day age, warning level, all 18 views and contacts. It runs on six
seeds with shuffled, repeated and respelled rows. Daily counts equal the
queues, and failed, file, daily-copy, future, old and loading reads add no
count. It also covers a paired swap, one changed fact reported, refusal of
malformed answers, and the sequence through to Ready To Issue. In the
browser (DV2 in `tools/smoke/issuance.cjs`), on the same fixed clock: every
chip count, every row's age badge and day count, the daily counts stored,
and the sequence across refreshes.

**Result.** Every stage agrees with every case. No product defect was found.

**Explained difference.** The daily counts include records another view owns.
A Building Code permit still at Intake is counted, but the Online Permits
queues leave it out (6.95). The test pins the difference to exactly those
records. The OP1 reconciliation stays with the owner.

**Owner decisions.**

1. Two open Intake tasks with the same status date: the later workflow step
   decides (T03). SQL and the page agree.
2. A request made only on the record status (Additional Info Required, task
   blank) is Needs Information, aged from the record status date (N05).
3. Any status other than the two request statuses returns an online
   submittal to Intake, aged from that status date, not from filing
   (sequence step 3, "Resubmitted").
4. A status on the Intake task that is not a request does not move the age
   while the record status still says Additional Info Required (N09). The
   maintainer, December 22, 2026: "Intake should not say resubmitted so don't
   worry about that.  Just additional information". The same holds for
   every other task status, such as Assigned for Review (R12): asked whether only
   an Additional Info request sets the age, the maintainer answered "Yes for the
   age question" (December 22, 2026; D-55).
5. The record keeps saying Additional Info Required, and a new date on it means
   that what was received was not sufficient. The age counts from the newest
   request, on the task or the record (maintainer, December 21, 2026; D-26).

## DV3 · Issued permits and inspections

**Cases.** 159 hand-written cases in
[`tools/make_issued_cases.py`](../tools/make_issued_cases.py) on the same
fixed clock (Wednesday 18 March 2099). The queues count calendar days and
months back from it: 90 days is 2098-12-18, 45 days 2099-02-01, 30 days
2099-02-16; 21 months 2097-06-18, 24 months 2097-03-18, 28 months
2096-11-18, 36 months 2096-03-18; the list window starts 7,305 days (240 months) back,
2079-03-18. They cover:

- the list: issued today (with and without a time), the first day of the
  window (listed, Expired Close Permit) and the day before it, a future-dated Issued
  task, closed (by its date, or by the record status alone), withdrawn or revoked
  (8.04, D-141; an expired one stays), void, an Issued task not completed or completed as something
  else, Planning and Zoning records, another agency, an inactive record,
  never issued, re-issued (the latest date wins, also when the first issue
  is before the window), a record status that moved on, and the record's
  Assigned to Staff (by user name, by staff id with the user name preferred,
  and an id with no staff record);
- Needs Inspection at 90 and 91 days, with only a scheduled, a cancelled, a
  rescheduled or an inactive inspection;
- Needs Next Inspection at 45 and 46 days, with one or two scheduled (the
  next date is the earliest);
- Failed Inspection Needs Follow-up at 30 and 31 days, with a new one
  scheduled, failed then approved, approved then failed 91 days ago (in two
  queues), a result in other case, Not Ready, No Access and Not Approved (failed too) beside other denied results, and three
  same-day pairs: higher inspection number wins, as a number (10 after 9),
  in both directions, and a later time wins over a higher number;
- the same record ids under another agency, a linked trade permit with its
  own inspection, and two permits at one street address: each parent reads
  only its own inspections;
- About To Expire, Need Renewal Or Final Inspection and Expired Close Permit
  on both sides of 21, 24 and 28 months, and past 36, and never-inspected and
  scheduled-only permits in two queues;
- one permit's Full details history: completed results only (cancelled,
  rescheduled, inactive and scheduled left out), newest first, the result
  comment from either text column, and request or withdrawn comments not
  shown; and an undated result listed last;
- added by the coverage survey: the VOIDED spelling, no record status, two
  staff records for one user name, the four age cards at 30, 31, 90, 91, 365
  and 366 days, a balance due, credit or missing balance, a cancelled
  inspection after a failure, a failure exactly 90 days ago, a scheduled
  inspection with no date, and permits in a month queue and an inspection
  queue at once;
- 13 cases of a completed inspection with no date (D-22, U1 to U13);
- the 39 schedule cases (TRIAL-34-P) in the table below, and 12 for the cards of
  the three month queues.

**An old inspection still marked Scheduled (D-21).** Only one scheduled for
today or later, or one with no date, keeps a failed permit out of Failed
Inspection Needs Follow-up. Today is March 18, 2099. Each schedule is a case
after a failed (40 days ago), a passed (60 days ago) and no inspection. The
passed ones are always in Needs Next Inspection and the others always in Needs
Inspection: those rules do not read the schedule.

| Case | Marked Scheduled | Failed one listed | The row says |
|---|---|---|---|
| SA | yesterday | yes | Scheduled 03/17/2099, no result |
| SB, SC | today, also at an hour already past | no | Next scheduled 03/18/2099 |
| SD | tomorrow | no | Next scheduled 03/19/2099 |
| SE | no date | no | Scheduled, no date reported |
| SF | March 2 and 25 | no | Next scheduled 03/25/2099 · Scheduled 03/02/2099, no result |
| SG | March 2, 20 and 27 | no | Next scheduled 03/20/2099 · Scheduled 03/02/2099, no result |
| SH | yesterday and today | no | Next scheduled 03/18/2099 · Scheduled 03/17/2099, no result |
| SI | March 2 and one with no date | no | Scheduled, no date reported · Scheduled 03/02/2099, no result |
| SJ | March 2, 10 and 17 | yes | Scheduled 03/02/2099, no result |
| SK | none; three cancelled | yes | Nothing scheduled |
| SL | March 2; March 25 cancelled | yes | Scheduled 03/02/2099, no result |
| SM | March 25; March 2 cancelled | no | Next scheduled 03/25/2099 |

*The cards (D-67).* In the other queues the same answer decides the card. When
everything marked Scheduled is past, the permit counts under "Nothing scheduled"
(Needs Next Inspection), "Not scheduled" (Needs Inspection), or "Inspected,
nothing scheduled" and "Never inspected" (the month queues). Which permits a
queue lists does not change. When an older server's answer names only the past
one of several ("Others not reported"), the permit stays on the scheduled card:
Accela marks several as Scheduled, and "nothing scheduled" is not known.

*Whose today.* The page decides with its own date, the computer's (US Central
on a city PC, never UTC), like every other queue. The query's "from today on"
date (the database server's date) is only a candidate: the last scheduled date
and the count without a date do not depend on any clock. So an answer kept past
midnight still gives the right queue. When the "from today on" date has passed
and a date the answer does not give may come first, the row says "Next scheduled
by" the last one. One limit: if the computer's date is behind the database
server's, "Next scheduled" can skip an appointment between the two dates. Who is
in the queue is still right.

| Event | What staff see | Never |
|---|---|---|
| The list came, the summary not yet, or it failed | Not in the queue; "Inspections not reported" and the notice above the list | "Nothing scheduled", "no result" |
| The summary came late, or after midnight | The queue and words of the page's own day | A past date called next |
| A refresh failed and the old summary stays | The same, with the summary's age | The old day's answer |
| A retry brings a new appointment | The permit leaves the queue; its date is named | |
| An older server's answer (no count without a date), several scheduled, the earliest past | Listed: "Others not reported", "Check Accela for a later inspection" | A permit hidden without a word |

**Stages verified.** `tests/test_issued_cases.py` runs the registered
`ISSUED_SQL`, `ISSUED_INSPECTIONS_SQL` and `INSPECTIONS_SQL` (one permit,
bound parameter) and checks, by full key, who is listed, the issued date and
staff, each permit's completed and scheduled counts, next date and latest
completed inspection. The latest inspection must be the first row of that
permit's own history, with the same type, result and date. Five shuffled
loads give the same answers. `db_issued_live` and `db_issued_old_form` list
the same parents; `db_issued_inspections_live`, `db_inspections_live`,
`db_issued_assigned` and `db_issued_assigned_named` count what the cases
say. All three answers pass the server's checks. A history of 501 results
(`TOP (501)`) is refused with 413, and 500 is accepted, so a long history is
never cut short.

On the page (`tests/js/issued-cases.test.js`), for six seeds with shuffled,
repeated and respelled rows: membership in all views, the card each queue
files the permit under, where its inspections stand, the counts, next date,
latest inspection and row comment. The history check reads each permit's
scoped answer, in shuffled order: the rows are its own, newest first,
starting with the summary's latest, with the expected comments. The test
also covers:

- the summary not loaded: no inspection queue guesses, and the month queues
  show "Inspections not loaded";
- a partial summary: two permits missing are counted and left out of the
  inspection queues, and a row for a permit the list does not hold is
  skipped and never adds one;
- a paired swap of the Q18/Q19 same-day results;
- one changed fact reported, then restored;
- month-end clamping (31 March: 21 months back is 30 June);
- refusal of foreign, malformed and duplicate answers, and of a history for
  another permit or with no stated request.

In the browser (DV3 in `tools/smoke/issuance.cjs`), on the fixed clock:
every queue chip count, the exact permits each queue lists and the Full
details rows and comments for H01 and H03.

**Result.** H03 exposed a mismatch between the inspection summary and Full
details. The database writers dropped fractions of a second. This could put
an earlier inspection first and leave the latest email notes blank. In 7.32
both XML writers keep up to seven fractional digits for `InspectionDate`.
The page compares all seven before using the full numeric inspection ID to
break a tie. The [Windows test](../tests/test_active_workflow_database.py)
uses an in-memory table. H03 checks result order, row-specific comments and
the note selected for email. Confirm same-second results on a city PC if
a suitable pair exists.

**Owner decisions.**

1. Same-day results: a later time wins; at the same time, the higher
   inspection number wins (Q18–Q20). SQL, the summary and Full details
   agree.
2. A result recorded with no Inspection Date is completed and counted, and
   listed last (H02). When no completed inspection has a date, the one with the
   highest number is the latest, and the permit is listed with "Date not
   reported" (D-22): in Failed Inspection Needs Follow-up when it failed and
   nothing is scheduled (for today or later, or with no date: D-21), otherwise
   in Needs Next Inspection, never in both. A dated result still decides when
   there is one (U13).
3. **Decided December 24, 2026.** The results Failed, Not Ready, No Access
   and Not Approved
   (any case) count as a failed inspection, and the row gives the inspector's
   own result (Q17, R01 to R09, U8). Other denied results do not: Permit
   Expired, Incorrect Installation, Additional Stop. A
   cancelled or rescheduled inspection is no result: Accela's status says so,
   whatever disposition it is filed under.
4. Re-issue: the latest Issued date decides the list and every month queue
   (L15, L16).
5. **Decided December 24, 2026.** A permit past 36 months stays in Expired
   Close Permit until the list's own window lets it go (L03). The window did
   not change.

## DV4 · Site Plan Review

**Cases.** 86 hand-written cases and 24 filter checks in
[`tools/make_site_plan_cases.py`](../tools/make_site_plan_cases.py) on the
same fixed clock (Wednesday 18 March 2099). The window is records opened
from 18 March 2098, a year back to the day. They cover:

- the list: opened today, exactly a year ago (listed) and a year and a day
  ago (not), opened tomorrow, each land use prefix (LNDUSE, LNDMAP, LNDMAC,
  LNDSPR) and another one, a building permit, a closed record (also Closed in
  other case with a trailing space), an inactive record, another agency,
  only finished or inactive tasks, one active task beside an inactive
  finished one, and an active, complete task awaiting advance;
- LM Agency Verification: every subtask complete (ready), one agency left,
  two left, an inactive unfinished subtask with a status (check, and not shown as work),
  an agency never activated (not counted: P31 to P33, D-140),
  no subtasks reported, a subtask with no completion flag, a finished parent
  (its subtasks not read), two open parents, a reopened subtask, Approved
  text without the completion flag (not complete), a subprocess naming two
  parents, a subtask with no name, a closed record with everything complete
  (not listed), and a parent whose status says Approved while still open;
- Waiting On Applicant (V01 to V07, D-138): every open agency waits for the
  applicant, with no other open City task, in any order; not when one agency
  reviews, another task is open, or an inactive agency has a status;
- Traffic Engineering's two steps (T01 to T05, D-139): left out beside other
  open work, shown when one names a person, is all that is open or is not
  under that review;
- filters: two people on two tasks and a finished task's assignee (F01),
  department alone, staff and department on the same task or on different
  tasks, Task type (LM Agency Verification includes its open subtasks), and
  the Ready to advance, One agency remaining and Check LM workflow queues;
- ages: a task with no status counts from the record's opening, one with a
  status from its status date;
- task orders (O01 to O03): subtasks stored and numbered before their parent,
  tasks stored out of order (the workflow number decides, as a number), and a
  later task opened while an earlier one is still open;
- every task finished (E01, E02): not listed; with the LM parent still active
  and complete, listed and flagged "LM finished, still active", never ready;
- reopened tasks (R01 to R10; P09 is one reopened in place): the LM parent or
  a subtask reopened as a second row beside its finished one, one task
  reopened after every task finished, one or two agencies open with no active
  parent (flagged), an agency open under a parent marked complete (flagged),
  a finished parent beside its reopened row (no flag), and an open agency
  marked Not Required or Withdrawn (flagged when no parent is active);
- an open parent marked Withdrawn as the only task (P21): listed in Check LM
  workflow only, with no task to show;
- agencies marked Not Required or Withdrawn (P15 to P18): finished only when
  Accela marks the task complete, and the reason names the status;
- the date every agency was complete (P01, P17, P19, C01): the latest agency
  status date, or no date when one agency has none;
- duplicate rows (D01 to D03): a repeated join row counts each task once, a
  subprocess stored twice under one parent, and two steps with the same name
  (two tasks);
- the live query and the daily copy disagreeing (C01 to C05): the last agency
  finished today, a subtask reopened today, a record closed, opened, or moved
  to its next tasks today.

**Stages verified.** `tests/test_site_plan_cases.py` runs the registered
`LAND_USE_LIVE_SQL` and checks, per case, which task rows it returns. Five
shuffled loads give the same answer; keys are unique; one changed fact (P04's
parent made inactive, W02's date a day earlier) is reported, then restored.
`db_site_plan_live` counts what the cases say, and `db_site_plan` (the daily
copy) counts the same tasks: equal on the same data, case by case. The answer passes
the server's checks; the answer with as many unnamed tasks as named ones (P30) is refused by the server and the page alike.

`LAND_USE_SQL`, the daily copy read when the live query fails, runs on the
same cases with its view rows built by the mapping documented above
`LAND_USE_LIVE_SQL`. Where nothing changed since yesterday it gives the same
rows and values, except contacts for the record types `PL_LNDUSE` leaves out;
in C01 to C05 it gives yesterday's. It lists tasks in workflow order, as the live
query does (D-20), so a record shows the same task and age from either. Three cases are left out because nothing documents what the
views hold there: an inactive record (W12), another agency (W13) and a
subprocess naming two parents (P11).

On the page (`tests/js/site-plan-cases.test.js`), for six seeds with
shuffled, repeated and respelled rows (completion flags in other case, the
parent's name in capitals with a trailing space): membership, the tasks
shown, the LM verdict (ready, one remaining, in progress, check), done and
total subtasks, the remaining agency, each task's age, and that no age is
flagged (Site Plan has no age limits yet). The 24 filter checks run through
`filteredTasks`. The test also covers:

- the LM counts: records, one per verdict, never a check counted as ready;
- one changed fact (a P01 subtask reopened) reported, then restored;
- a paired swap of P02 and P03;
- a task without a name marking its own record incomplete, and how many refuse the answer;
- a respelled parent name becoming its own Task type choice;
- refusal of an answer from another report;
- the tasks in the answer's order;
- the daily copy's answer: its own rows and verdicts, the same task keys as
  the live answer, and never called current.

In the browser (DV4 in `tools/smoke/landuse.cjs`), on the fixed clock: the
records listed, the records each of Ready to advance, One agency remaining
and Check LM workflow lists, the One agency remaining count, and F01's staff
and department filters set with the real controls: Pat with Traffic
Engineering lists nothing, Sam with Traffic Engineering lists the Traffic
subtask, and Lee, who only finished a task, is not offered.

**Result.** Every stage agrees with every case. No product defect was found.

**Decided (January 1, 2027).** Agencies never activated in Accela are not
counted (D-140), Traffic Engineering's two steps are no work of their own
(D-139), and a record on which only the applicant has something to do says
Waiting On Applicant (D-138).

**Decided (December 21, 2026).** An agency marked Not Required or Withdrawn is
finished only when Accela marks it complete (D-17). A parent that is finished
but still active, and an agency open without an active parent, are flagged
(D-18) and listed and counted in Check LM workflow (D-25). A ready record's
Full details and hover text say "All agencies complete since" with the date
(D-19), not its row (D-42). An open agency marked Not Required or Withdrawn
with no active parent is flagged too (D-41). A record that queue counts with no
task to show is listed there and nowhere else (D-44). When its open tasks are
all marked Withdrawn, Not Required or Closed, Full details and the age's hover
text name them and their status (D-68; `landUseNoTaskWords`, P21 to P24, P27 and
R08). When an unfinished task lacks a flag, the general words stay (P25, P26).
The queries leave out a
parent that is no longer active, so the page says "parent finished" only when
the parent's row is there and marked complete.

**Owner decisions.**

1. **Decided December 24, 2026.** A task without a name no longer refuses the
   whole Site Plan answer. Its record stays, says **Incomplete: task without a
   name**, is listed in Check LM workflow, and is never ready to advance or
   "one agency remaining" (P12, P28, P29). The flag beside the count says how
   many records. More than 3 such records and more than 1 in 100, or as many
   such rows as named ones, is still refused as a changed layout, by the page and the
   server alike (P30, `tests/fixtures/land_use_unnamed.json`, which also says
   what reads as blank). A finished task without a name counts too: it may be
   one of the agencies. Copy list carries the mark, and All views finds a
   record with no other task.
2. Task type choices use Accela's exact spelling: a name spelled two ways
   is two choices. LM readiness compares names ignoring case and spaces, so
   the verdict is the same either way.
3. A subprocess whose rows name two parents reports no subtasks, so the
   record shows Check LM workflow (P11).
4. A parent whose status text says Approved but is still open can be ready
   to advance when every subtask is complete (P14).
5. Site Plan has no age limits: ages are shown and never flagged.

Not covered: what the daily copy's views really hold (their rows here follow the
documented mapping) and the report server fallback.

## DV5 · Building Code, Zoning, Sign/Letter and Historic

**Cases.** 111 hand-written cases in
[`tools/make_review_cases.py`](../tools/make_review_cases.py) on the same
fixed clock. Each puts rows in the tables three registered queries read:
`ACTIVE_WORKFLOW_SQL` (the daily copy's active-workflow view, passed
through), `TASKS_SQL` (the live current assignment) and `HISTORIC_SQL`.
They cover:

- every status category: not started, assigned, Revision Received (a
  resubmission), the four statuses that wait on the applicant, approved
  with the other review still open, both approved at Permit Issuance, Not
  Required, Withdrawn and Closed (no review), an unknown status, Approved
  with Conditions, and status text in other case with extra spaces;
- distinct view scope: a ZON sign permit (Sign/Letter only, its Building
  Code columns ignored), and BLDCRZ and BLDRRZ permits (no Building Code
  review);
- conflicting rows for one permit: the newer status date wins in either
  order, a dated row beats an undated one, and on the same date the fuller
  row wins;
- current assignment: reassigned, two open instances (the later assignment
  time is current, the other is listed), an open task with nobody assigned,
  a finished task left out, completed Building Code work that an open Zoning
  or Landmark task does not bring back, and inactive, void and other-agency
  records left out of the live list;
- Zoning Letters, which only the live list names: one open Zoning Review
  (listed), finished (not), only a Plan Review open (not), and two open
  (the newer status sets the review);
- Historic: Landmark open, both reviews open (one record, two tasks),
  approved at Permit Issuance (in the answer, not review work), approved
  without Permit Issuance (not in the answer), a newer open instance beside
  an older approval, another agency, an inactive or Planning record, an
  incomplete application, and a permit with both Building Code and Historic
  reviews;
- added by the coverage survey: every age limit one business day either side
  (one across a City holiday), what an age counts from, what a finished
  review still waits on, the live list's ties (status time, then process number as a number), missing
  completion flags, an approved task nobody is assigned to, the VOIDED
  spelling, which of two open Historic reviews decides the row, a finished
  or never-reached Historic review kept as context, approval at Permit
  Issuance by its latest instance, and the district and landmark groups.

**Stages verified.** `tests/test_review_cases.py` runs the three queries.
By full parent key, it checks the main answer's permits, each task row the
live list returns, and the permits Historic lists, with no row on another
record and no repeated task key. Five shuffled loads give the same answers,
and one changed fact in each query is reported with its case. `db_tasks_live`
counts the live list's rows. All three answers pass the server's checks.

On the page (`tests/js/review-cases.test.js`), the answers go through the
readers and the page's combine (main snapshot, then Historic, then the live
list). This runs for six seeds, with shuffled and repeated rows, respelled
status text and flags in other case. For each case it checks:

- the views that list it;
- its Accela ids;
- each review's category and sub-status;
- the current assignee and how the row labels them ("Assigned to" or "Last
  action by");
- where a case gives them, each review's age and colour, what a finished
  review waits on, the Historic review that decides the row, the groups and
  the context kept for Full details;
- the other open instances.

The test also covers:

- each view's record count and task count, kept apart (T02 is one record
  with two tasks);
- that reading and counting write nothing to personal tracking;
- one changed fact per source reported, then restored;
- a paired swap of two permits' statuses;
- that the live list adds only Zoning Letters;
- the Queue choices (mine, unassigned, applicant, overdue) and the name in
  the Staff column;
- the report server's Historic layout, which has no workflow flags;
- refusal of foreign and malformed answers.

In the browser (DV5 in `tools/smoke/filters.cjs`), on the fixed clock, each
of the four views lists exactly its records. A reassigned review names its
current assignee, a review with no live task names its last actor as such,
and the Needs Review card leaves out completed Building Code work.

**Result.** Every stage agrees with every case. No product defect was found.
`db_historic_live` counts 9 where Historic lists 6. The probe is an access
check: it counts every open Landmark and Local Historic Review task in the
agency, whatever the record (inactive, Planning, incomplete) and twice on a
record with both reviews. This is an explained difference; the test pins
both numbers.

**Owner decisions.**

1. Approved with Conditions is not a recognised review status: it shows
   on the Other card, though it names the approver as the assignee (S14).
2. A permit at Permit Issuance shows Permit Ready To Issue on both
   reviews, whatever their status text (S09), and stays listed in Zoning,
   which has no card for it.
3. A review not yet started must reach the page as an empty status, not
   NULL: a NULL status with no reviewer or comment means the permit has no
   such review. The city check should confirm which the daily copy's view
   sends (S01).
4. A row with a status date beats a newer-looking row without one; on the
   same date the fuller row wins (H02, H03).
5. An open task assigned to nobody says so; it never names the last actor
   as the owner (A03).

Not covered: which permits the daily copy's BI_PERMIT_ACTIVE_WORKFLOW view
lists (the city's own view), the SSRS reports' own queries, review history (`HISTORY_SQL`) and the Metrics panel's
drawing.

## DV6 · Inspections

**Cases.** 46 hand-written parents in
[`tools/make_arrival_cases.py`](../tools/make_arrival_cases.py), on a fixed
clock (2099-03-18, 10:30 Central) with a hand-written schema-1 street model
(`dv6-hand`: first-visit and site-time levels, a 3-minute transition, the
midday and late-afternoon slowdowns, a 10-minute fallback) and three sites
on one synthetic 20 mph street, one far site and one address with no
coordinates. Each case puts rows in the tables `ROUTE_DAY_SQL` and
`INSPECTION_ACTUALS_SQL` read. They cover:

- route order on one inspector's day, fractional and tied orders, and
  several inspections at one address (one visit, the lowest inspection
  number represents it);
- street routing, the far site, the address with no coordinates (fallback
  drive), and an unknown first-visit or site-time level;
- compression of a long day to the end-of-day point;
- orders Accela cleared after a result (6.85), results entered in the
  morning (progress anchors on the latest kept visit), a result entered
  the next day, a resulted stop with an unreadable time, and a stop with no
  inspector;
- a rescheduled inspection, last on its list without a time (D-39);
- exclusions: other day, other agency, inactive, Planning and
  void records, and non-Building types;
- the earlier day: matched within and outside the window, cleared orders,
  unentered stops, and one address used by two different parents.

**Stages verified.** `tests/test_arrival_cases.py` runs both queries
through the emulator (the address is translated, not dropped), the
server's view reader and answer checks, `arrival_service`'s runtime with
the pack and a fixed clock, and the two probes. By full parent key it
checks every stop's position, projected time, flag and reason, today's
counts, progress and the earlier day's review summary and unentered list;
a result never crosses to another parent at the same address. Five
shuffled loads give the same answers. One changed fact (an entered time, a
result set back to Scheduled) is reported on the stops it moves. The Madison
day boundary is checked at 04:59Z and 05:00Z, and the next day is refused.
More than 250 lab reference stops go through the route query and server and
match the lab's times. No model is written, published or activated.

On the page (`tests/js/arrival-cases.test.js`) the server's answers go
through `parseArrivalEnvelope`, `arrivalTrust`, `arrivalBoard` and the Copy
list: each stop's row, group order, projection notes, Needs attention, the
counts (no storage writes), shuffled stops, one changed fact, a paired swap
of two stops' times, crossed parents refused, another day's and malformed
answers refused, and the earlier day's rows. In the browser (DV6 in
`tools/smoke/inspections.cjs`) the board, Needs attention and the earlier
day agree with the cases.

**Repeated reads.** Eight more reads (`day_reads` in the same tool, fixture
`arrival_cases_days.json`) go through one runtime in order, as a page left
open makes them, and are checked by `tests/test_arrival_days.py` and
`tests/js/arrival-days.test.js`:

- Monday 9 March 2099, the day after daylight time starts, at 8:00 AM,
  10:30 AM and 1:00 PM: a first result, an inspector whose only stop is
  rescheduled (still listed, without a time), results entered in the opposite order to the plan
  (order cleared, and order kept), and a stop added after the morning. The
  earlier day opens on Friday, in standard time.
- Thursday 24 December 2099 (offices closed, no stops), Monday 28 and
  Tuesday 29: the earlier day skips the closure and the weekend, and
  Wednesday's results entered on Monday move nothing on Monday's route and
  are marked as another day's.
- Both clock-change weekends minute by minute: the day, its default earlier
  day and the minute a time was shown. A shown time is scored only when it
  was shown before the result.

- Wednesday 15 April 2099 (`ORD1`): ten routes and the day before, for the
  decisions below: orders cleared with readable, unreadable and unread
  results, finished stops whose time cannot be read, and a latest result
  whose place on the route is unknown.
- Wednesday 13 May 2099 (`OFF1`): nine routes, two unassigned inspections and
  the day before, for D-39 and D-50: cancelled and rescheduled stops with and
  without a route order, with an entered time or none, alone on a route, and beside
  No Access and Failed, which are results.

**Decided by the maintainer (22 December 2026).**

- D-08, D-23: on a route with a cleared order, a time that does not follow an
  entered result is not shown, on either board, and is not compared. A
  finished stop keeps its time unless a cleared stop was entered before it, in
  the same minute at another address, or that day at a time that cannot be
  used. One minute at one address is one visit when no numbered stop elsewhere
  comes before the finished one. A stop with no result stays listed.
- D-09: a finished stop marks the earlier ones without a result as passed,
  even when its own time cannot be read.
- D-24: the stops ahead still count the work and travel of the stops in
  between: the numbered stops after the furthest one whose result has a
  readable time, whether passed or finished at an unreadable time. When the
  latest result's own order was cleared, its place on the route is unknown;
  the same stops are counted.
- D-10: the stops left on a route count from 1, for now.

- D-38: when a cleared stop's entered time cannot be read, no stop left on that
  route shows a time, even after another result: nothing says when it was
  visited. The same stop with its order kept has a place and is counted (D-24).
- D-40: a stop passed before the furthest readable result is not counted again
  (10:26 in the case, not 11:05).

- D-39: a cancelled or rescheduled inspection, by its status only, stays on the
  day's board, says so and has no projected arrival. A cancelled one with its
  order keeps its number; the others come last without one. It is no
  entered result: it marks no stop as passed, removes no other time, is
  never compared on the earlier day (listed under Cancelled or rescheduled,
  never as projected), and is never scored or trained on. The route and the
  entered results are two reads; either one saying so is enough.
- D-50: the stops after it skip its work and the travel to it (9:39 and 10:18
  in the case, not 10:12 and 10:51). The engine is not given the stop.

**Result.** Every stage agrees with every case. No product defect was
found by the 46 parents above; what the repeated-read review found was
reported to the maintainer. The emulator learned `DECLARE @d date = ?`, the address apply,
`LEN`, `N'...'` and two casts; SQLite keeps no decimal scale (the same
number).

**Owner decisions.**

1. A new inspection scheduled on a permit after its result cleared the
   order is listed as a cleared stop, so the review never treats it as the
   planned stop's replacement: the planned stop stays unentered and the new
   one shows No projection. A changed type matches only for results not on
   the route answer. The city check should find how Accela records a type
   changed on site.
2. On an earlier day, resulted stops have lost their order, so comparisons
   cover only the remaining route (as the page says).
3. Needs attention and the passed mark (D-09) count any finished stop, even
   one with an unreadable time; only a readable time anchors.
4. A result entered on the next day is never that day's anchor.

Not covered: actual accuracy. That needs authorized entered times on city
data (`arrival_admin.py calibrate`, the accuracy history); no accuracy is
claimed here. Also not covered: the street map built from OpenStreetMap,
schema-2 packs and model training.

## DV7 · Coverage register and CI summary

**Register.** [`DECISION_COVERAGE.json`](DECISION_COVERAGE.json) lists each
phase (DV1–DV6, DV8 and the certificate audit CO2): its views, the sources it
reads, and for each stage (SQL, probe, server, runtime, page, counts,
browser) and each input variation (shuffled, repeated, respelled, tabs and
line breaks, absent values, malformed answers, ties, a paired swap, one
changed fact, a sequence) the tests that check it, as `file::test`. It also
lists the tests for cold load, partial sources, malformed answers, timeouts,
stale copies, out-of-order replies, recovery and limits, and the growth
checks. Sources and stages no phase covers are listed with a reason.

**Checks.** `tests/test_decision_coverage.py` fails when a reference names
no test, a served database view or report has no phase and no reason, a
phase lacks its generator, tests, replay variables or a SQL, server, page or
browser stage, or a case suite or generator is not in the register.
`tests/js/decision-coverage.test.js` fails when a view in `REVIEW_TYPES` or
a layout section has no phase. Both show the failure on one changed fact.
Every phase's page test takes `<AREA>_CASE` and `<AREA>_CASE_SEED`; DV6 and
CO2 gained them here. The respelled values in DV1–DV5 are now padded with a
space, a tab, a line break or CRLF; changing that padding to a visible
character fails every phase, so the variation is really read.

**Targeted replay.** In 7.32 an explicit case selects its checks, including
the refused Site Plan answer P30. Shared controls, probes and browser
scenarios can still exercise the whole phase. Replay clears inherited case
and seed filters, runs whole any extra suite a phase names in `suites` (DV6's
repeated reads), passes the extra seed (0–4294967295) to both SQL and page
suites, and requires a pass for each registered browser scenario when
`--browser` is set.

**What really ran.** Each test stage prints how many of the tests it counts
ran, and every skip with its reason. A counted test (named under the phase's
stages or perturbations) that is skipped or not reported fails the replay, and
so does a stage that does not say what ran. One counted test runs only on
Windows: `test_inspection_writers_keep_fractions_with_the_same_whole_second_format`
(DV3) uses the real PowerShell writers. The register lists it under
`runs_only_on`. On Linux or macOS its stage reads **NOT RUN**, the last lines
repeat that, and the exit code stays 0; `tools/evidence.py local` shows the line
too. GitHub's "Python 3.14 on windows-latest" runs it with every pull request.
On Windows a skip of it fails the replay. With `--case`, tests about the whole
set return at once and still count as run; the replay says so.

**CI.** The suites run in the existing unit and browser jobs. The Ubuntu
job adds the summary by phase, view and stage to its summary page
(`python tools/decision_replay.py --summary`). Wall-clock timings stay
informational: the growth tests in `tests/js/performance.test.js` and
`tests/test_work_states.py` are the CI limits, and `tools/perf_baseline.cjs`,
`tools/stress_limits.py` and `tools/compare_releases.cjs` are run before a
release (`docs/PERFORMANCE.md`).

**Result.** The register accounts for every view and served source. The
main case lists of the eight suites hold 972 cases, including 308 certificate
cases; the sequences, holidays, filter checks and repeated reads are extra.

Not covered: Review history in Metrics (`HISTORY_SQL`) has no hand-written
decision cases (no list or queue decision reads it), the SSRS reports themselves, SQL Server compile and plan on
Madison's tables, actual arrival accuracy, and My work & team (acceptance
deferred).

A reference is the start of a test's name and stands for one test. The few
that stand for more say how many under `stands_for`, so the loss of one of them
fails the replay. A JavaScript file without a test fails too.

## DV8 · Contacts of Issued permits and Certificate of Occupancy

**Cases.** 20 hand-written permits in
[`tools/make_contact_cases.py`](../tools/make_contact_cases.py), on the same
fixed clock, read by the four real queries (`ISSUED_SQL`,
`ISSUED_CONTACTS_SQL`, `CO_SQL`, `CO_CONTACTS_SQL`). Every address and phone
number names its permit, so another permit's contact is recognised wherever it
appears. They cover two permits in both views with the same people's names, a
person shared by two permits in different roles, one person in two roles on
one permit, the same person under a shorter name, a repeated row, one name with two addresses, one person with two phone
numbers (two entries, one recipient: D-31), two addresses in one
field, values that are not addresses, ended and inactive contacts, a permit
only one list names, nobody on file, the order of the entries, a closed
permit, and another agency's record with the same ids.

Each case states the whole Contact panel (every entry, in order) and one
email with its exact To, Cc and Bcc. Sequences of refreshes state the
whole page after each step: a first read that fails, a changed address with a
failed refresh, a permit that leaves and returns, two permits that swap
positions, and a permit that leaves one view. Thirteen more read only one view's
sources, as Refresh does (D-48): an address or role changed, a contact removed
in either view, a contacts read or a list read that fails, an older answer
that arrives late, is handed back by the server or comes from a downloaded
file, a permit that leaves the refreshed list, and one that joins
it while its contacts cannot be read (also as the first permit in both).

**One answer per permit (D-48, maintainer, 22 December 2026).** A permit in both views takes these contacts
from the newest answer that covers it. Newest is when its read started: not when
it ended or arrived, and not when it was asked for, because the server hands a
copy up to 20 seconds old, or a read already running, to a later request. The
server says it on a clock that does not step back within one server run (`X-Dashboard-Read-Started`).
A downloaded file, or an answer whose read time is not known, is never newer
than a server answer. An answer covers a permit if it has a
row for it, or if the permit is on that view's list of the same load; a list
that did not arrive counts as it stood then: when the contacts were asked for. A list asked for after
them, by its own Retry or a later load, is not theirs, although a Retry keeps the load's
number. So a permit covered without a row
has no contact. A failed read changes nothing.

An answer without a row covers a permit only if it can say that the permit has nobody: the list was read with
it or later, and the permit was on that list when the answer was first read. (An answer read again beside the same
list covers it as of the read before, if that one could say so.) The contacts query names only permits of its own list,
so an answer read after its list may miss a permit that has left the list. Then the
other view's people stay until an answer that covers the permit arrives, and every view and Create Email
say that the contacts cannot be confirmed (coordinator, 23 December 2026, from V's finding on #362).
A list and contacts asked for together count as read together, though the contacts may start seconds later
(the browser sends six requests at a time). They stay so when the server hands the same two reads out again.

**The people of Permit Issuance and Online intake (D-71, maintainer, 23 December 2026; TRIAL-100).** The issuance answer names a
permit's applicant and primary professional (7.53). They are offered only for a permit the active
workflow report does not list (D-74): one it lists has that report's own people, also from a copy kept after a
failed refresh. Reports that disagree on the record's Accela key offer nobody from issuance or Online intake, and use
none of issuance's dates. All of this is decided once every report is merged, so it does not depend on which came first.
For the others the same rule holds: once a contacts answer read after the issuance answer covers the permit, issuance adds nobody, also when that answer names
nobody. Only an answer whose view lists the permit now counts, and not one read before the permit joined that list and only
handed out again. Contacts without the permit count only if they can say that it has nobody (below). The people of the active
workflow report, Historic and Site Plan are not touched. Online intake follows the same rule with its applicant,
professional and application contact, also for a permit the active workflow report lists. Read in this order, K has:

| Issuance, with Kay | Issued or Certificate contacts | Offered |
|---|---|---|
| read | not read, late or failed | Kay, and what is missing is said |
| read | then read, with Sam (either order of list and contacts) | Sam |
| read | then read, with nobody | nobody: No contact on file |
| read | already read; then only the contacts again, with nobody | Kay, and "Other contacts cannot be confirmed", until both are read |
| read | then read, their list failed | Kay, until the list names the permit; then Sam |
| fails, or is late | already read, newer | Sam |
| read again, newer | kept, with Sam | Sam and Kay; every view says "Contacts cannot be confirmed" (issuance names only two people, so its silence about Sam proves nothing) |
| read again, newer | kept, and they name Kay too, by address or by name, or name nobody | Kay once; nothing is said |
| "unchanged", so newer or older again | "unchanged" | as above, and drawn again only if somebody differs |
| Two permits exchange their people | read after it | each permit the newer people only |

**Create Email** (7.75, D-108; the window of TRIAL-100 is gone) writes to everybody ticked in the panel, which itself says
what is unsure about the contacts. An address that the record no longer has stops the draft.

No report writes into the active workflow report's own contacts: every redraw starts from copies.
The issuance clock without a status date starts at the active workflow report's Intake date, else at
the issuance answer's own, else at the filing date, said as Filed; the Intake answer, whose
queues count from filing, no longer changes it (`tests/js/issuance.test.js`).

**What a panel says (D-35, D-36, maintainer, 21 December 2026).** "No contact on
file" only when the newest answer that covers the permit has nobody for it and
the view's list was read with that answer or later. The contacts query names only
permits on its own list at that moment, so contacts read after the list (again
alone, or beside a copy of the list the server had read before) cannot say it: the permit
may have left the list. Then they cannot be confirmed until the next full read. Contacts that are slow are
asked for once more in the same load; there the answer before may say it, if it was read with the same list,
had nobody either, and no issuance or Online intake answer has named somebody since. A permit that joined the list
while a read of the contacts ran that a later request shared, or up to 20 seconds after it, can still say it. When the
open view's own contacts could not be read after the answer shown for a permit on both
lists, the panel says that they could not be refreshed, whoever is shown. When they were read
after that answer and do not cover the permit, the person of the older answer stays, because
the permit may just have joined, and the panel says that the contacts cannot be confirmed: the
person may also have been removed in Accela. Every view that offers the person says so
(TRIAL-85), also beside a contact of its own, unless the contacts shown are the open view's
own and could not be refreshed: then it says that. A permit that left a list, whose contacts were read while
it was off, and that returned to it can say "No contact on file" until the next full read. Otherwise the row keeps a **Contact** button without a number, and its
panel and Full details say that contacts are still loading, could not be loaded,
are not loaded yet (the list gained the permit after they were read), cannot be
confirmed, or come from an earlier copy or a downloaded file. Refresh data reads
these contacts only in the views of their own list, so in any other view the
words name the view to open; and where such a view has a contact of its own for the
permit, the age of this copy is not mentioned. One person in
several roles is one entry with every role; the application contact gives none.
Each step's `says` is written by hand, and the random sequences check the words
for every permit against the rule written again in the test.

**Orders of a removed person (TRIAL-85).** Kay is on file in one view's older answer; the
other view, just opened, reads that Kay is gone. Both directions; every view is asked.

| What arrives | Offered | Every view says | Never |
|---|---|---|---|
| The list and its contacts, in either order | nobody | No contact on file | Kay |
| The contacts; the list fails | Kay (the permit is on the older view's list only) | nothing | |
| Then the list, retried alone | Kay | cannot be confirmed | Kay without a remark in any view |
| Then the contacts again: running, failed | Kay | still loading; could not be refreshed | |
| Then the contacts again, read | Kay | cannot be confirmed: they were read after the list | Kay without a remark in any view |
| Then both, by Refresh data | nobody | No contact on file | Kay |
| Or a full Refresh in either view | what that read says | nothing, or No contact on file | |
| Or a Refresh of the older view that fails | Kay | there: could not be refreshed; elsewhere: cannot be confirmed | |
| Two permits exchange their people | each the newest answer's | nothing | a person of the other permit's older answer |

**Stages verified.** The contact rows of each permit in both answers, whole,
and the same for shuffled loads; the server's checks; the recipients of the
message `email_drafts.py` writes; the page's readers and combine for six
seeds; and in the browser, in each view from its own answers, the open panel
and the addresses Create Email offers (every case in Certificate of Occupancy);
two addresses exchanged in that view's answer are named on screen. Two permits that exchange one contact are reported although every
count is unchanged, in either view's answer alone.

**Returning to a view (TRIAL-73).** Both answers can say "unchanged" while the
newest becomes the other one. The page is then drawn again only if somebody
shown on a permit of both views would differ: a person, role, name, phone,
address or their order. The cases in
[`contact_returns.cjs`](../tests/fixtures/contact_returns.cjs) run in both
directions, with each step's redraws and people written by hand.
`tests/js/contact-returns.test.js` counts redraws in the page's own loader and
compares every record, whole, with a drawing from the newest answers, also for
600 permits and random sequences of reads. The browser compares the panel and
the exact To, Cc and Bcc of the message. An email being written meanwhile is
sent if nobody changed and stopped if somebody did. An earlier request that fails
or answers after a later one for the same reports changes nothing (TRIAL-66).

**A late answer (TRIAL-77).** A Refresh reads only the open view's reports. A
report of the other view can then still answer for the load before it, and is the
newest copy of that report. It is drawn at once, or with the Refresh's one
redraw if that is still running; before, a permit's former address could stay on
screen and be written to. The page's own Refresh, view switch and file load run through random
sequences, against a server that keeps copies, joins requests and remembers
errors as the real one does, also while the computer's clock is set back, and after each the page must equal D-48, written again in the test.

**Not covered.** Outlook, and Madison's real contact tables.

## City check

Keep this separate from the automated checks. Record aggregate results only:
counts, dates and reasons, never record numbers, names or addresses in the
repository.

1. One authorized read of each phase's query at one cutoff time on a city PC
   (the [no-Git kit](SQL_DEVELOPMENT_LOOP.md)); note the time.
2. The probe counts from `--diagnose --database` at the same cutoff.
3. Two staff accounts open the same view and compare five permits per
   decision with Accela.
4. Write down the totals and any difference with its reason. A case nobody
   could find stays pending; do not count it as passed.
