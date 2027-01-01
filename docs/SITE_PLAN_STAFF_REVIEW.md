# Site Plan Review: preparing the review with staff

For the maintainer's review with staff on January 5, 2027. The
[counts](sql/Site_Plan_counts.sql) were run on December 27; they count open tasks, and a record normally has one of
each. The same day the view of 7.60 was rehearsed with ten
made-up records in the states those counts show. Write no record numbers, names or addresses on this sheet.

## What Accela holds, and what the dashboard says of it

349 records are listed (opened in the past year), with 1,390 open tasks.

- **"Ready to Review" may say too much.** LM Agency Verification is open with that status 149 times, and
  the row shows it, unassigned, even when every agency is waiting on the applicant (324 agency and other tasks
  say "Add'l Info Req'd"). The record is found under **Waiting on Applicant** and **Revisions Needed**, but its
  row in the full list looks like work for the City.
- **"LM ready" does not look at the Traffic Engineering steps.** Electrical Review and Signing and Marking are
  still open 142 times each, although Traffic Engineering Review itself is open only 41 times. So on about 100
  records (an estimate from those counts) the steps seem to stay open after their parent, and a record can say **LM ready** with both open.
- **Issuance is open 135 times**, blank and unassigned, and counts as "In Line For Initial Review" although
  their reviews are over. So does Plan Resubmittal, 22 times.
- **There are two agency rounds:** LM Agency Verification (157 open) and LM Agency Review (20 open). LM ready and
  One agency remaining cover only the first; the second shows no progress on its row.
- **501 open tasks have no status date**, so their age counts from the day the record was opened.
- **1,529 older records are still open and not listed.** Most (1,154) are approved or granted; 98 are in agency
  or plan review and 152 in final review.

## Before the meeting

Run the [meeting counts](sql/Site_Plan_meeting_counts.sql) a day before: they give today's number for questions 1 to 5, 7 and 8, by record where a record is what counts.

1. Use a PC with the newest package (**7.60 or later**; best 8.02). To tell: choose **Waiting on Applicant** in Site Plan. If "Add'l Info Req'd"
   work is listed there, it is.
2. Open Site Plan a minute early, until no yellow notice says that the building plans are still loading.
3. Write down the counts of LM ready, One agency remaining, Check LM workflow, Building plan approved here and
   Building plan not checked.
4. Pick six records staff know: one **LM ready**, one with one agency left, one waiting on the applicant, one at
   Issuance, one in final review (LM Agency Review) and one with **Plan approved here**. Have Accela open beside them.

## In the meeting

First let one person do their normal morning's work and watch, for ten minutes, without helping. Note where they
stop, and when they go to Accela. Then ask.

### Must be answered

| # | Question | Suggestion |
|---|---|---|
| 1 | Every agency that is left waits for the applicant. What should the row say: "Ready to Review" as today, or "Waiting on applicant", with how many agencies? | Waiting on applicant, when nobody at the City has open work |
| 2 | Are **Electrical Review** and **Signing and Marking** really worked, or does Accela leave them open? May a record be advanced while they are open? | If they are left over, hide them from the open work. If not, LM ready must wait for them |
| 3 | A record at **Issuance**: is anything left to do, and by whom? If not, should it be in the list at all? | Its own card, not "In Line"; or out of the list |
| 4 | Is **LM Agency Review** advanced the same way, when every agency is done? | Then give it the same ready notice and count |
| 5 | Whose turn is it at each of these: **Plan Resubmittal** (blank), **Waiting for Fees**, **Calculate Fees**, **Reject-Redraft**, **Reset and Notify Reviewers**, and a task that says **Approved** or **Completed** but is still open? | Applicant: resubmittal, waiting for fees, redraft. City: the others |
| 6 | Which **older records** do they still work on? | List those in agency, plan or final review whatever their age; leave approved ones out |
| 7 | A record with **no open task to show** (all marked Withdrawn or Not Required): should it be under **All records** too, or only under Check LM workflow as today? | All records too, so that nobody misses one |

### If there is time

| # | Question | Suggestion |
|---|---|---|
| 8 | What should be on top each morning? Is there a **target number of days**, and from which date when a task has no status date? | Ready first; from the day it was assigned |
| 9 | Work goes to agencies, not people. Do they want to open on **their department**, remembered on their PC? | Yes |
| 10 | **Plan approved here:** is the notice right on the record you picked, and what do they do next when they see it? | Keep it, or say what is missing |
| 11 | Is **LNDCSM** (certified survey maps) missing? | Ask |
| 12 | Which **emails** do they write over and over? | Bring the wording of the two or three most common; today there is only a blank email |
| 13 | What do they still open Accela or a spreadsheet for? | The best source of the next improvement |

## Information to bring back

- The answers by number, in a few words each, and who may decide when two agencies differ.
- For the six records: does the dashboard agree with Accela, yes or no, and if no, in which words.
- The four counts from before the meeting.
- The three places where the person you watched stopped or went to Accela.
- The wording of the common emails, without names.

Changes to what counts as ready, waiting or late are made only from these answers. Questions 1 and 2, and agencies never
activated, were decided by the maintainer on January 1, 2027 (D-138 to D-140, 8.03): staff only confirm them.

Counts of January 1, 2027, for the other questions:

- **3, Issuance:** of 133 open tasks, all blank, 127 are on Approved records and 6 on Final Approval Granted. Of the
  tasks reached on records opened in 2022 to 2025, 744 were finished and 658 are still open.
- **4, LM Agency Review:** 1,519 agencies of finished rounds were never activated either, so the rule of D-140 would fit.
- **6, older records:** 65 that are in agency, plan or final review, or wait for information or a redraft, have a date in the last 12 months.
- **7, no open task to show:** none of the 346 listed records is in that state.
