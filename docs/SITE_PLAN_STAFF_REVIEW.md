# Site Plan Review: preparing the review with staff

For the maintainer's review with staff in the week of December 28, 2026. Do the two steps
before the meeting; the questions are for the meeting itself. Write no record numbers, names or
addresses on this sheet.

## Before the meeting

1. **Run [Site_Plan_counts.sql](sql/Site_Plan_counts.sql)** in SSMS on `AccelaReporting` (read-only,
   counts only) and send back the whole result. It answers what staff should not have to remember: every
   open task and its status, how long tasks sit, older records that the dashboard leaves out, and how many
   Site Plan records Accela already links to a building permit.
2. **Pick five to eight records** that staff know well: one ready to advance, one with one agency left,
   one waiting on the applicant, one on hold, one with a building permit, and one of each record type in use
   (LNDUSE, LNDMAP, LNDMAC, LNDSPR). Have Accela open beside the dashboard.

## In the meeting

Let one person do their normal morning's work and watch, before asking anything. Then:

| # | Question | What the dashboard does now | Suggestion |
|---|---|---|---|
| 1 | Is each status on the right card? | A guess from the usual wording: "revision", "resubmit" and "on hold" are Revisions Needed; "received" is Needs Review; "approved" and "complete" are done; **any unknown status counts as with the City** | Go through part 1 of the counts, status by status |
| 2 | Whose turn is it when a task is on hold? | Waiting on the applicant | Ask; it may be the City's |
| 3 | Which records are missing or not wanted? | Four record types, opened in the past year, not Closed. **Older open records are left out** | Decide from parts 3 and 4 of the counts |
| 4 | What should be on top each morning? | All records, by age; the ready ones have a green notice | Start on what a person can act on: ready, then their own open tasks |
| 5 | Is there a target number of days? | Age is shown without a limit or colour | Give a limit per task, or keep none |
| 6 | Is the task on the row the right one? | One task per record; the others are in Full details | Check with the five records |
| 7 | Do "ready to advance" and "one agency left" match Accela? | Ready only when Accela marks every agency task complete | Check one record of each; note any flag that staff find wrong |
| 8 | What does "the corresponding building permit" mean to staff? | Nothing is shown yet | See below |
| 9 | Which emails do they write over and over? | Only a blank email | Bring the wording of the two or three most common |
| 10 | What do they still open Accela or a spreadsheet for? | | The best source of the next improvement |

## The corresponding building permit

There are two ways to find it, and staff should say which one they trust:

- **Linked in Accela:** a related record. Exact and simple to show, but only where someone made the link.
  Parts 5 and 6 of the counts say how often that is.
- **Same location:** by parcel and address. Finds permits nobody linked, but can name the wrong project. It is
  built and waits for the [city trial](SITE_PLAN_APPROVAL_TRIAL.md).

Suggestion: if the counts show that links are common, show linked permits first, each opening in Accela, and add the
location match later, marked as possible.

## After the meeting

Send back the answers by number, in a few words each. Changes to what counts as ready, waiting or late are made only
from those answers.
