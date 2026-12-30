# SQL intake: Certificate of Occupancy (CO1)

Working document for the trial **Certificate of Occupancy** tab. It follows
the [intake template](SQL_SOURCE_INTAKE_TEMPLATE.md). Rules marked
**Decided** come from the maintainer (December 19, 2026). Facts marked
**Unknown** were what the counts-only probes in 7.25 were meant to settle on a
city PC. The maintainer ran them in SSMS on December 19, 2026; the
[results](#results-city-pc-2026-12-19) are recorded below, and every assumed
table and column exists. The list and page shipped as a trial in 7.26. Full-query acceptance is pending.

Real record numbers, addresses and names stay out of this document. The
maintainer's Accela screenshots were used to work out the rules and are not
kept in the repository.

## Request and ownership

- **Source ID:** `certificates`. The tab is named
  **Certificate of Occupancy** (Decided).
- **Staff question:** which issued building permits need a certificate of
  occupancy, and which of those are ready to issue now? Today staff check by
  hand, and the maintainer describes that as not a good process.
- **Audience:** the staff who issue certificates. It will become a clerical
  responsibility. Agency MADISON.
- **Owner:** the maintainer decides the rules. The source owner/DBA confirms
  the tables.
- **Reuse:** issued status, fee lines, workflow tasks and Final inspections
  are read the way the Issuance, Issued permits and inspection queries already
  read them. Related records are new: no current query reads them.

## Rules (Decided)

| Rule | Decision |
|---|---|
| Record types | Building permits whose number starts **BLDNRC** (residential) or **BLDNCC** (commercial). No other permit has a certificate of occupancy. |
| Needs a certificate | The permit has a **COO1** ("First Certificate of Occupancy") or a **ZNCOO** ("Certificate of Occupancy for Zoning Change of Use or Occupancy") fee line, **invoiced and paid**. Either one is enough (D-102, December 28, 2026). A voided line never counts. No other fee code matters. The city runs below are older: they counted COO1 only. |
| Listed | From the day the permit is **issued** (Permit Issuance completed as Issued, or since 7.87 as Re-Issue Permit, D-126). |
| Removed | A completed certificate task removes the permit unless another task is active and appears open. An inactive row cannot reopen a permit. |
| Reopened (trial) | A task marked active and explicitly unfinished must have a status date later than **every** completion on the same parent. Flag **Certificate task was reopened** for a manual check. If order is unclear, including an older active task, tied or missing dates or a missing completion flag, keep the permit in Waiting even if it has no fee. |
| Old permits | **Every** listed permit is shown, however long ago it was issued (Decided after the run: 889 were issued more than three years ago, and staff will clean them up by hand). |
| No Fire Inspection task | A BLDNCC permit with no Fire Inspection task stays **Ready to issue** if all other requirements pass. Show the **No Fire Inspection task** flag for a manual check. |
| Task open, no fee | Issued BLDNRC/BLDNCC permits with the Certificate of Occupancy task active and unfinished but no invoiced fee of either code go in their **own clean-up group** (Decided after the run: 3,921). The maintainer handles them in Accela. |
| Paid | **One fully paid active invoiced line of either code is enough**, even if another is unpaid. Sum payments from `X4PAYMENT_FEEITEM` for each line separately. If no invoiced line is fully covered, the invoiced permit stays Waiting. A **negative** invoiced line is a credit: it never counts as the fee or as paid (7.30). A zero line is a waived fee and needs no payment. A line with no amount is never paid. |
| Trade permits | The permit's **related records** in Accela: electrical, HVAC and plumbing permits (for example BLDNRE/BLDNRH/BLDNRP under BLDNRC, BLDNCE/BLDNCH/BLDNCP under BLDNCC). Staff link them when the records are made, and the maintainer considers the links generally reliable. |
| Not a trade permit | Any other related record, such as an Early Start permit (BLDCES). It is shown in Full details but never decides readiness. |
| Finished | The most recent **Final** inspection (the same inspection type on every permit) has the result **Approved**, **CO Approved Open** or **CO Approved Closed**. If there is more than one Final, the most recent one decides. |
| Building permit | Needs its own finished Final as well. |
| Fire | On **BLDNCC** permits with a **Fire Inspection** task, an approval is required. An unreadable task flag keeps the permit Waiting. Residential permits never need Fire approval. One Approved task is enough, whatever the dates (D-83, December 24, 2026); another that is not Approved is only a flag. |
| Ties | Read from the query and held by cases W01 to W15: the latest Final by completed date, then the higher number, also when an earlier Final has the higher number. Fire: an Approved task first, then the latest status date, then status, last name and first name. Issued twice: the later issue date. |
| Missing trade | If a permit has no linked electrical, HVAC or plumbing permit, the row says so, for example "No plumbing permit linked". Staff check it by hand when they issue. |
| Closed-out trade | A linked trade permit that is voided, withdrawn or expired is **flagged** for a manual check, never ignored. It cannot be finished, so the permit stays Waiting. |

### Groups and flags

- **Ready to issue:** the fee is invoiced and paid, the building permit's own
  Final is finished, every linked trade permit's Final is finished and, on
  BLDNCC, Fire Inspection is Approved or the task is absent and flagged.
- **Waiting:** everything else with a COO1 or ZNCOO fee invoiced. The row names
  what is still open, for example "Electric: latest Final Failed" or "Fire
  Inspection not approved".
- **Clean-up: task open, no certificate fee:** issued BLDNRC/BLDNCC permits whose
  Certificate of Occupancy task is open (active and not completed; 7.42) with
  no invoiced line of either code. A task Accela has added but not made active yet
  ("Up Next" while inspections are in progress) is not open. The row
  says which: no such line, one assessed but not invoiced, or one voided or
  credited.
- **Flags:** a missing trade, a closed-out trade, no Fire Inspection task on
  BLDNCC, or a fee that is invoiced but not paid. Flags appear in either group. A permit with no trade linked is
  never called ready silently: it is Ready with the flag shown.

### Trial display

The row gives a decision and reasons or manual checks. Full details lists
the building Final, fee, task, commercial Fire evidence and related permits.
Use the linked trade number to search for its parent. See the
[staff guide](manual/manual.md#certificate-of-occupancy).

## Schema and meaning

| Fact | Assumed mapping | Status |
|---|---|---|
| Source | Live Accela through the ERDBPROD linked server, as every live query | Same route as existing queries |
| Issued | `GPROCESS` task Permit Issuance, `SD_APP_DES` Issued or Re-Issue Permit (D-126), `SD_CHK_LV2` Y (as `ISSUED_CANDIDATE_FROM_SQL`) | Verified for the issued list |
| Certificate task | `GPROCESS` task named **Certificate of Occupancy**; completed = `SD_CHK_LV2` Y | Name seen in Accela; completion flag as other tasks |
| Fire task | `GPROCESS` task **Fire Inspection**, status `SD_APP_DES` Approved | Verified 2026-12-19: 1,045 BLDNCC candidates have the task, 789 Approved |
| Fee line | `F4FEEITEM`: `GF_COD` = COO1 or (7.69) ZNCOO, `GF_ITEM_STATUS_FLAG` INVOICED, `REC_STATUS` A | Verified 2026-12-19: columns exist; 1,369 permits with a COO1 line, 1,358 invoiced |
| Paid | Payments on the line (`X4PAYMENT_FEEITEM.FEE_ALLOCATION` by `FEEITEM_SEQ_NBR`) at least the fee | Verified 2026-12-19 and chosen: 1,353 of 1,358 paid (the permit-balance test found 1,347, since other fees can be owed) |
| Related records | `XAPP2REF`: parent in `B1_MASTER_ID1..3`, related record in `B1_PER_ID1..3`, `REC_STATUS` A | Verified 2026-12-19: columns exist; 40,178 links under BLDNRC/BLDNCC permits. The parent is the master side: 3,978 links have one of these permits as the related record instead, which the tab does not follow |
| Trade of a related record | `B1PERMIT.B1_PER_CATEGORY`: New Electrical, New HVAC, New Plumbing (seen in Accela's record type); 7.45: also Electrical, HVAC and Plumbing, which staff treat the same | Verified 2026-12-19: 2,383 trade links on candidates; 417 other related records (Early Start and the like), which never decide readiness |
| Final inspection | `G6ACTION`: `G6_ACT_TYP` Final, result in `G6_STATUS`, resulted = `INSP_RESULT_TYPE` set and not Rescheduled, latest by completed date then number (as the issued inspection summary) | Type and results Decided; mapping as existing queries |
| Closed-out statuses | `B1_APPL_STATUS` Void, Voided, Withdrawn or Expired | Found 60 linked trade permits, 2026-12-19; other wordings are not ruled out |
| Final inspection results | Final, Approved / CO Approved Open / CO Approved Closed | Verified 2026-12-19: 835 of 963 building permits with a resulted Final are approved; 1,309 linked trade permits approved, 162 another result |
| Certificate task start (7.41, `CoTaskStart`) | `GPROCESS.SD_TRACK_START_DATE` on the active, open Certificate of Occupancy task (Accela's date a task became active) | **Not verified.** Read so that a database without the column answers no date (the query does not fail). Try the earlier step before falling back to issue |
| Task status, date, person, comment (7.78, `CoTaskStatus`, `CoTaskStatusDate`, `CoTaskBy`, `CoTaskComment`) | The same task row: `SD_APP_DES`, `G6_STAT_DD`, `GA_FNAME` + `GA_LNAME`, `SD_COMMENT` | Counted by the maintainer 2026-12-29 on 184 active, unfinished tasks: 110 have no status, 39 No CoO Required, 23 Issued, 4 In Process, 3 Closed, 2 Partial CoO Issued, 2 Void, 1 other. All 74 with a status have a person; 10 have a comment, at most 40 characters. The status decides nothing (D-111) |
| Task start fallback (7.43, `CoTaskStartFrom` P) | Latest `GPROCESS.G6_STAT_DD` of a completed task (`SD_CHK_LV2 = 'Y'`) whose `SD_STP_NUM` is lower than the active certificate task's | **Not verified.** Assumes step numbers follow the workflow order; check with `db_co_task_start_previous` |
| Fire Inspection status, date, inspector (7.43, `FireStatus`, `FireDate`, `FireInspector`) | Latest `GPROCESS` Fire Inspection task: `SD_APP_DES`, `G6_STAT_DD`, `GA_FNAME` + `GA_LNAME` | Same action-by columns the Assignments query reads; not yet compared with Accela for this tab |
| Final inspector (7.41, `FinalInspector`, sixth Links field) | `G6ACTION.GA_FNAME` + `GA_LNAME` on the same latest resulted Final | Same columns the Inspections routes read; not yet compared with Accela for this tab |
| Contacts (7.41, `certificate_contacts`) | The Issued permits contacts query (`B3CONTRA`, `B3CONTACT`, application contact) on the certificate list | Same rules as the verified Issued contacts |

## Counts-only probes (7.25)

Run on a city PC:

```bash
python serve_dashboard.py --diagnose --database
```

The 28 checks named `db_co_*` come last. Each returns a single number and
nothing else, with no names, addresses or record numbers. "Candidates" are
issued BLDNRC/BLDNCC permits with the Certificate of Occupancy task not
completed and a COO1 or ZNCOO fee invoiced; these are the permits the tab would list.
A check that says a table "was not found under the name the dashboard
expected" is itself an answer: send it as it is.

| Check | Counts | Settles |
|---|---|---|
| `db_co_relations_live` | related-record links under BLDNRC/BLDNCC permits, using only the table and its key columns | whether `XAPP2REF` is the table |
| `db_co_relations_reverse` | links with a BLDNRC/BLDNCC permit as the related record | the direction of the link |
| `db_co_issued_open` | issued BLDNRC/BLDNCC permits with the certificate task not completed | the population before the fee |
| `db_co_fee_any`, `db_co_fee_new`, `db_co_fee_other` | those with a COO1 or ZNCOO line at all, one not yet invoiced, one neither new nor invoiced (voided, credited) | the fee code and its statuses |
| `db_co_candidates_live` | candidates | the list size |
| `db_co_fee_paid`, `db_co_balance_zero` | candidates with a COO1 or ZNCOO line fully paid; candidates owing nothing on the permit | which "paid" test to use |
| `db_co_commercial` | candidates that are BLDNCC | the split |
| `db_co_task_active`, `db_co_no_task`, `db_co_task_no_fee` | certificate task active now; no certificate task at all; a task but no invoiced line of either code | whether fee and task always agree |
| `db_co_older` | candidates issued more than 3 years ago | whether old records need a cut-off or clean-up |
| `db_co_linked_electrical`, `_hvac`, `_plumbing`, `db_co_no_trade` | candidates with each trade linked; with none | how often a trade is missing |
| `db_co_trade_links`, `db_co_other_links` | linked trade permits; other related records | whether other categories occur |
| `db_co_trade_closed_out` | linked trade permits voided, withdrawn or expired | the closed-out wording |
| `db_co_trade_final_approved`, `db_co_trade_final_other` | linked trade permits whose latest Final is finished, or another result | the Final type and results |
| `db_co_building_final`, `db_co_building_final_approved` | candidates with a resulted Final; with a finished one | the same, on the building permit |
| `db_co_fire_task`, `db_co_fire_approved` | BLDNCC candidates with a Fire Inspection task; with it Approved | the Fire wording |
| `db_co_ready` | from 7.27, paid candidates with approved Finals, no closed-out trade and Fire approval if the commercial task exists | compare with Ready before local data-quality checks |

### What to send back

The `db_co_*` lines of the result (counts only). Also say whether, for a few
permits you know, the Accela Related Records tab agrees with what you would
expect. Do not send record numbers.

Things to look for:

- If `db_co_relations_live` fails, the related-records table has another
  name. The DBA can say which table holds Accela's related records.
- If `db_co_fee_any` is 0, the fee code is in another column.
- If `db_co_building_final` is 0 while `db_co_candidates_live` is not, the
  Final type or result is stored differently.
- If `db_co_fee_paid` fails and `db_co_balance_zero` passes, the permit balance
  is the paid test.
- A large `db_co_other_links` means more related-record categories than
  electrical, HVAC, plumbing and Early Start; their names are then needed.

## Results (city PC, 2026-12-19)

Run by the maintainer in SSMS (the same checks as 7.25's `db_co_*`). Part 1
listed every assumed column of `XAPP2REF`, `X4PAYMENT_FEEITEM` and
`F4FEEITEM`; Parts 2 to 4 ran without error.

| Check | Count | Reading |
|---|---|---|
| `db_co_issued_open` | 5,279 | Issued BLDNRC/BLDNCC with the certificate task not completed |
| `db_co_fee_any` | 1,369 | With an active COO1 line (about 1 in 4: the fee, not the task, marks the need) |
| `db_co_fee_new` | 10 | COO1 assessed, not invoiced |
| `db_co_fee_other` | 14 | COO1 voided or credited |
| `db_co_candidates_live` | 1,358 | The list (COO1 invoiced) |
| `db_co_fee_paid` | 1,353 | COO1 line fully paid |
| `db_co_balance_zero` | 1,347 | Nothing owed on the permit |
| `db_co_commercial` | 1,112 | BLDNCC (82%) |
| `db_co_task_active` | 771 | Certificate task active now |
| `db_co_no_task` | 0 | Every candidate has the task |
| `db_co_task_no_fee` | 3,921 | Historical count before the active-task requirement. Recount for 7.42 and later |
| `db_co_older` | 889 | Issued more than three years ago (all listed) |
| `db_co_building_final` | 963 | Building permit has a resulted Final (395 have none) |
| `db_co_building_final_approved` | 835 | Its latest Final approved |
| `db_co_fire_task` | 1,045 | BLDNCC with a Fire Inspection task (67 without: flagged) |
| `db_co_fire_approved` | 789 | Fire Inspection Approved |
| `db_co_relations_live` | 40,178 | Related-record links under BLDNRC/BLDNCC (any status) |
| `db_co_relations_reverse` | 3,978 | These permits as the related record (not followed) |
| `db_co_linked_electrical` | 689 | Candidates with an electrical permit linked (51%) |
| `db_co_linked_hvac` | 891 | With HVAC (66%) |
| `db_co_linked_plumbing` | 745 | With plumbing (55%) |
| `db_co_no_trade` | 318 | With no trade permit (23%: flagged) |
| `db_co_trade_links` | 2,383 | Linked trade permits |
| `db_co_other_links` | 417 | Other related records |
| `db_co_trade_closed_out` | 60 | Linked trade permits voided, withdrawn or expired (flagged) |
| `db_co_trade_final_approved` | 1,309 | Latest Final approved |
| `db_co_trade_final_other` | 162 | Latest Final another result (912 have none yet) |
| `db_co_ready` | 508 | Historical 7.25 count before payment and closed-out checks, requiring a commercial Fire approval. Do not use as a Ready target. |

## After the probe run

1. Done (2026-12-19): counts recorded, mapping confirmed, paid test and
   old-permit, Fire and clean-up decisions made.
2. Done (7.26): the tab. One live query (`CO_SQL`, `/db/certificates.xml`)
   returns one row per listed permit, with its fee state and paid flag, the
   Certificate of Occupancy and Fire Inspection task states, its own latest
   Final, and its related records in one `Links` column (number, category,
   status, latest Final and date). The rules are applied on the page
   (`certificateVerdict` in `src/js/59i-certificates.js`), so they are tested
   in one place. Its population is `CO_LIST_FROM_SQL` (an invoiced COO1 or ZNCOO fee
   or the task open), counted by `db_certificates_live`; on the city run that
   was about 1,358 + 3,921 permits. 7.42: the 3,921 counted any certificate
   task row, including tasks not active yet, which staff then saw as
   clean-up (3,166 on 2026-12-21). Only an active, unfinished task counts
   now, so expect `db_certificates_live` and the clean-up group to fall.
3. In 7.27 the readiness count shares payment and Fire tests with the list.
   At least one active invoiced COO1 or ZNCOO line must be covered by its own allocations.
   Test mixed paid and unpaid lines.
   A missing commercial Fire task flags a manual check. An unreadable Fire
   flag, broken trade link or closed-out trade keeps an invoiced permit Waiting.
4. Pending: run `--diagnose --database` on a city PC (`db_certificates_live`),
   open the tab under both pilot accounts, compare unfiltered totals and
   `db_co_ready` at the same time, and reconcile discrepancies against Accela.
   Check residential and commercial, several fees, reopened tasks, absent and pending Fire,
   older permits, later failed Finals, missing and voided trades, clean-up
   and removal after completion. Record only the version, date, aggregate
   counts, timings, pass/fail and unavailable cases. `FOR XML PATH` and `OUTER APPLY` in the full query have only
   been checked as text here.
5. Done (7.29, CO2 audit): see below.

## Decision audit (7.29, CO2)

Synthetic only; no city system was contacted. `tools/make_co_cases.py`
writes the current cases (hand-written examples and combinations from seed 20261220)
to `tests/fixtures/co_cases.json`, each with its Accela rows and its expected
listing, group, reason, open items and flags, specified apart from the code.
The cases cover split payments, credits, voids, two linked permits of one
trade, ties on Final date, a later failure, rescheduling, unrelated records,
absent Fire, no task, conflicting IDs and a reopened task.

- **SQL:** `tools/co_sqlite.py` runs the registered queries in SQLite with
  SQL Server's comparison rules (case-insensitive, trailing spaces ignored).
  `tests/test_co_cases.py` loads the cases in order and shuffled with
  repeated rows (seeds 1 to 5, or `CO_CASE_SEED`), and checks the list, each
  row's facts and the readiness count against the expectations by full
  parent key. The 7.31 checks include uncertain reopenings, missing dates,
  spacing in trade categories, statuses and Final results, and reserved
  separators in related records. Compare membership as well as counts.
- **Page:** `tests/js/co-cases.test.js` reads the same answer, shuffled and
  with repeats, through the reader, merge and verdict, and names the first
  stage that differs (reader, group, card, reason, open items, flags) and
  the seed.
- **Staff workflow:** two browser scenarios in `tools/smoke/issuance.cjs`
  compare rows, cards, Full details, search, Copy list and print, then pay a
  fee, complete and reopen a task, and send a wrong answer, a timeout and a
  26-hour-old copy with Full details open and a filter and search selected.
- **Result (7.31):** 247 cases, 238 listed permits (34 Ready, 139 Waiting,
  65 Clean-up) and 9 not listed. Every listed permit appears once in its
  expected group. The count and the page agree on every case, with no false
  Ready.

The audit found and fixed three faults:

1. Two Fire Inspection tasks, one Approved and one not, gave Ready. The
   query returned `FireApproved="C"` and the page held the permit, until the
   maintainer decided that the approved one counts (D-83): now a flag.
2. A permit with no issue date refused the whole list (the date was a
   required column). It is now optional; that permit says "Verify the issue
   date".
3. A list where no permit had a task status would also have been refused
   (an optional column must appear once); `CoTaskStatus` is now `''` instead
   of NULL. Repeated related-record entries are now shown once.

New counts-only probes for the owner questions:

| Probe | Counts |
|---|---|
| `db_co_fire_conflict` | Listed commercial permits with an Approved and a not-approved Fire Inspection task (flagged since D-83, not held) |
| `db_co_task_reopened` | Active, explicitly open task dated after every completion (flagged) |
| `db_co_task_uncertain` | Active and completed tasks without a confirmed reopening (Waiting) |
| `db_co_task_stale` | Issued permits with a completed task and an open task that is not active (7.30: not listed) |
| `db_co_fee_zoning` | Listed for the ZNCOO fee: it is invoiced and no COO1 line is (7.69, D-102) |
| `db_co_fee_negative` | Listed permits with a negative invoiced COO1 or ZNCOO line (7.30: a credit; never the fee, never paid) |
| `db_co_many_links` | Listed permits with more than 100 live related records (near the 16,384-character limit on `Links`, which refuses the whole list) |

**Review fixes (7.30).** A review of the 7.29 audit raised four more:

1. **Negative fees.** A negative invoiced fee line had no payments, and its
   payment sum of 0 was at least its amount, so it counted as paid. Beside an
   unpaid line it could make the permit Ready. Only a line of zero or more
   now counts (cases F18 to F22).
2. **Reopened tasks.** Active and completed tasks on one permit are listed again. The 7.31 ordering rule above separates confirmed and uncertain cases (R12–R20).
3. **Count and page.** The audit compares the full set of Ready keys with `db_co_ready`.
4. **Empty columns.** The server refused an answer when an optional column
   was NULL on every row. It now accepts it, because the database writer
   lists its columns on the root element (`DashboardColumns`) and the check
   reads that list. A column the query does not return is still refused.

**Owner questions (open):**

- **Reopened certificate tasks.** Confirm that `G6_STAT_DD` establishes
  the sequence in Accela. Compare later, uncertain and inactive cases
  using the three task counts above. Include missing dates and ties.
- **Zero invoiced fee.** A zero fee line is treated as waived (Ready if the
  rest passes). Confirm this with the owner.

Load and limits are in [PERFORMANCE.md](PERFORMANCE.md#certificate-of-occupancy-at-scale-729-co2).

## Contacts, task start and inspectors (7.41)

Staff asked for three changes: contacts in the tab, Days counted from when
the Certificate of Occupancy task became active, and the inspector of each
trade's Final in Full details.

- **Why the tab had no contacts.** `CO_SQL` returned none, and the Issued
  permits contacts only reach permits that list names (issued in the last
  7,306 days and not closed). The companion `certificate_contacts`
  (`CO_CONTACTS_SQL`) runs the same contacts query on the certificate list.
- **Days active (7.46).** Read the active task's track start first. For
  equal status dates, prefer the latest known start, then the higher step
  and status text. Keep the status, step and date on the same task.
  If the start is missing, use the latest completion date at a lower step.
  This is an estimate. A parallel step can make it inaccurate.
  Without either date, use the permit issue date.
- **Reopened, no start (D-30).** When a completed certificate task is on the
  permit (`CoTaskReopened` Y or U), use neither the estimate nor the issue date:
  show no date and no days, and say that the start is not reported. Example: the
  inspections finished on November 2, the certificate was issued on November 30
  and the task reopened on December 14. On December 20 the estimate said 48 days.
  A task reopened on its own row leaves no completed task, so it reads N and
  keeps the estimate; only `GPROCESS_HISTORY` could tell.
- **Sign-offs.** Verify a pending Fire status and a missing Fire task on
  separate commercial permits. Missing Fire still allows Ready with a manual
  check when all other conditions pass. Inconsistent evidence requires review.
  A clean-up instruction requires a confirmed active task.

**City check.** Run `--diagnose --database` and record aggregate counts only.

| Check | What it tells us |
|---|---|
| `db_certificate_contacts_live` | Contacts found on the listed permits |
| `db_co_task_active` | Permits with an active certificate task |
| `db_co_task_start_column` | Whether the track start column exists |
| `db_co_task_start` | Permits whose selected active task has a start date |
| `db_co_task_start_previous` | Permits with a completed step before an active task |

The last two counts can overlap. Compare two available examples per date
source against Accela, including a reopened task if available. Check the
date, age, status and sign-offs together. Similar counts alone cannot prove
that a lower step triggered activation. Record mismatches and missing samples
without including permit or staff details.
