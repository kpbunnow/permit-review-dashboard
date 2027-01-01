# Permit Review Dashboard: Staff User Manual

Use this guide to find work, check a permit and choose your next step.
It assumes you know the permit process and Accela.

Open the manual's HTML file in Edge. It works without a network connection.
The dashboard still needs the City network or VPN to load current data.
Pictures use made-up records. Your counts, dates and version may differ.

> **Tip:** Use **Search the manual** to find a topic. Press **/** to reach
> the search box and **Esc** to clear it. Links take you to related sections.
> Use **Alt+Left Arrow** to go back. Choose **Contents** to return to the menu.
> Use **Print or save PDF** to print the full guide, even while a search is on.
> The [Index](#index) at the end lists every topic from A to Z.

## Getting started

### What the dashboard is

The dashboard is a read-only list of work from Accela. It helps you see what
needs review, what is waiting on an applicant and what needs follow-up.

- **Do the official work in Accela.** The dashboard cannot assign, approve,
  issue or close a permit. It does not send email by itself.
- **Check the load time.** A list is only as current as its last successful
  load. Confirm the record in Accela before acting.
- **Your saved choices stay here.** Filters, notes and settings are stored in
  this dashboard profile on this computer. They are not shared with the team.

A **profile** is the set of saved choices used by this app or browser.
Opening the dashboard in another browser can use a different set.

### Opening and closing the dashboard

1. Double-click **Permit Review Dashboard** on your desktop or in the Start menu.
2. Wait for the list and count to appear. Large lists can take longer to load.
   Let a load finish before trying Refresh again.
3. Close the dashboard window when you finish.

Your support contact handles first-time setup. You do not need administrator
rights. If the window does not open, see [Start-up help](#the-dashboard-window-did-not-open).

### Updates

The shortcut checks for an update when it opens, if your office has set up
shared updates. If that folder is not available, the installed copy still opens.
If a message says an update arrived while a window was open, close all dashboard
windows and open the shortcut again.

### When the data was loaded

Look beside the section switch (Building Code Review, Site Plan Review)
for the last load time and record count. A review list
does not update from Accela by itself while you work. Click **Refresh Data**
after a change in Accela. When you scroll down and the button at the top is out
of sight, the same button is in the bottom right corner of the window. It says **Some Data Was Not Refreshed** when a refresh failed: scroll up to read which. See [Data freshness](#refreshing-data-and-report-status).

## A simple daily routine

To start with what needs doing across the lists, open the
[Action Center](#action-center). To work through one list:

1. **Refresh Data** and check for a warning above the list.
2. Pick your [section and view](#sections-and-views). To find your reviews,
   choose **My Review Queue** and your name. See [Queues](#the-queue-list).
3. Use a [status card, search or filter](#finding-the-permits-you-need) to narrow
   the work. Check yellow and red ages, where the view uses them.
4. Open [Full Details](#full-details) to check tasks, contacts and other work on
   the same record. Open the permit in Accela to act.
5. Use a [contact email](#sending-an-email-from-a-template) or [Copy List](#copy-list)
   if you need to share information. Check the draft before sending it.
6. Refresh after making a change. [Save your filters](#save-my-filters) if this
   is how you want the dashboard to open next time.

For counter work, start with [Online Permits](#online-permits).
For inspection follow-up, start with [Issued Permits](#issued-permits).
For land use work, use [Site Plan Review](#site-plan-review).

## The screen at a glance

![The main screen with numbered callouts](images/overview.png "The numbers match the list below.")

1. **Section switch:** Action Center, Building Code Review, Site Plan Review, or Inspections when enabled.
2. **Header and list controls** include My Work & Team, Metrics, More, Save My Filters and Refresh Data.
3. **View tabs:** the kind of work you want to see.
4. **Search:** find a record by number, address, description, staff or contact.
   Tick **All Views** beside it to look in every view at once.
5. **Status cards:** counts by stage. Select a card to narrow the list.
6. **Count and Copy List:** the matching records and a way to copy them.
7. **Permit rows:** the work list. Select an age to reverse the age order.

## Header buttons

![The header buttons](images/header.png "The numbers match the buttons below.")

1. **Refresh Data:** reload the data needed by your views. Keep your search
   and filters. Find it beside the count or in the header in Inspections. A floating button appears if it scrolls away.
   See [Refresh](#refreshing-data-and-report-status).
2. **My Work & Team:** optional personal tracking and task summaries.
   See [My Work & Team](#my-work-and-team).
3. **Metrics:** counts and history for the current view.
   See [Metrics](#metrics).
4. **Save My Filters:** keep your view and filters for next time.
   See [Saved filters](#save-my-filters).
5. **More** holds [Report A Problem](#report-a-problem), **Manual** and
   [Display settings](#display-settings). Press Escape to close it.

## Sections and views

Use the section buttons at the top left. The [Action Center](#action-center)
shows the next action for the records of several lists. Building Code Review contains
several view tabs. Site Plan Review has its own task list and filters.
Inspections has a route board and appears when its source is enabled.

![View tabs and filters](images/filterbar.png "View tabs (1), Queue (2), search (3), Filters (4), Reset (5) and status cards (6).")

| View | Start here for |
|---|---|
| Building Code | Building Code / Plan Review tasks and permits worked from that list. |
| Zoning | Zoning Review tasks, except sign permits and zoning letters. |
| Sign/Letter | Sign permits and zoning letters, which use the Zoning Review task. |
| Historic | Unfinished Landmarks / Historic Preservation reviews. |
| Online Permits | Intake and issuance work. Use its queue chips to choose a list. |
| Issued Permits | Inspection and age-based follow-up on permits issued in the last twenty years and not closed. |
| Certificate of Occupancy | Issued new residential and commercial permits waiting for their certificate. |
| Site Plan | Land use records and workflow tasks in the Site Plan Review section. |

### Action Center

The **Action Center** answers three questions: what needs staff, what can move
now, and what waits for somebody else. It reads the same lists as the rest of
the dashboard and never decides anything different from them. It does not change
Accela. It covers every list. [Issued Permits](#issued-permits) takes longer to
load, so it is added when you select **Load Issued Permits**.

![The Action Center](images/action-center.png "The cards count records. Each row gives the next action and the reason.")

- **Assigned To Me** shows records assigned to the name you choose. That name
  belongs to the Action Center; the one of [My Work & Team](#my-work-and-team) is
  marked in the list of names and is not changed. **All Work** shows
  everyone's, or one person's under **Staff**. **My Department** can be used only
  when Accela names a department for your work. When the assignment is not
  known, **Staff** says **Not Reported**, with the last person who acted in its
  hover text. **Check In Accela** means that the reports disagree. **Not
  Available** means that the list does not name anyone, as in Issued Permits. Certificates Of
  Occupancy belong to **Clerical Staff**; choose that name to see them. Confirm the responsible person in Accela. To see these records,
  choose **Assignment Not Reported** under **Staff**.
- The cards count records: **Needs Attention**, **Ready** and **Waiting**. Select a
  card for its records and, beside it, for the kinds of action in it. A card
  **Cannot Be Checked** appears when the data is too old to rely on.
- Each row gives the **next action** in bold and the reason under it. "Also" names
  the other things that are open on the same record.
- **Priority** is High when the record can move or is past a limit the dashboard
  already uses. An applicant past that limit is High too: **Follow up with the
  applicant**. Normal is work staff can do now. Low waits for somebody else.
  The card says what a record needs; the priority says how soon to look at it.
- **Days** counts from the date its own list uses, such as intake, the last status
  or the issue date. Hover the number, or open **Full Details**, to see which.
- **Full Details** opens the record here. **Record Progress** shows what is met (✓),
  still needed (!) or cannot be confirmed (?), and when its reports were loaded. The link beside it opens the list the
  record is in. When you come back, your choices are still there.
- A yellow line names each list that is **not included**, or whose data is
  missing or old, and says why. Check it before you rely on a zero.
- A record can match more than one filter under a card, for example **Now Ready**
  and **Balance No Longer Due**. Each card counts a record once.
- **Check record identity** means that two reports disagree on which Accela
  record a number is. Nothing else is advised for it, and no message can be sent.
- **Changed** lists what is different since your last check: now ready, can move
  again, review approved, balance no longer due, assigned, newly held, new in a
  list, no longer assigned, or no longer listed. When you have read them, select
  **Mark All … Matching Records As Seen**. It marks the records your choices
  show. A refresh or a restart does not do that for you. After
  90 days it starts again. **Undo** takes back your last marking in this window
  only. If another window has newer data, choose **Refresh Data** first. If a record
  changed in another window while you marked, it stays, and the page says so.
  **Compared With** can also show what changed since the load before.
- A list is compared only when its data is current. The page names the lists it
  did not compare. If a list is empty, much shorter or much longer than before,
  has mostly other records, or came another way, check it. Then
  **Count These Lists From Now** starts it again. It is there only with **My Last
  Check**, and counts only the lists named as "not compared until counted from now". [Issued Permits](#issued-permits) is never compared. "No longer
  listed" means only that: Accela has the reason.
- The **Daily Briefing** line gives the few numbers worth a look now. Select a
  number to see its records. It also says how many lists were not compared. **Choose** picks the numbers you want. **Hide Until
  Tomorrow** puts it away for the day.
- These choices and the comparison stay on this computer. If your office has set
  up a shared folder for it, your last check follows you to any computer where you
  sign in. Nobody else's marks change yours. The comparison keeps record numbers,
  codes for the statuses and a short code for each staff member, but no names, addresses,
  contacts, comments or amounts. Two people with the same last name and first
  initial have the same code: a change from one to the other is not shown as
  assigned. The page names such a pair under **Changed** only while both have work
  in the lists.
- **Copy List** copies every record shown, and **Print** prints them.
- Tick **Open The Dashboard Here** to start here each time, on this computer.

"Ready" means that the data shows nothing in the way. Confirm in Accela before
you issue a permit.

### Inspection routes

The **Inspections** section shows today's routed Building inspections. Routes
are entered by inspectors in the morning; before then a route can be empty.
This board is separate from the [Issued Permits](#issued-permits) follow-up lists.

- Each inspector's stops show the permit, site address, inspection type,
  category (Building, Plumbing, Electric or HVAC), projected arrival, then
  what the inspector entered in Accela as results come in during the day:
  **Actual Arrival** (the result time entered), **Status** (Scheduled until a
  result is entered) and **Notes** (the inspector's result comments, up to 300
  characters). A cancellation or reschedule time is never an arrival.
  Copy List flags earlier data if a refresh fails or the routes are old.
- Use the bar at the top (inspector, category, status, sort and
  **Hide Completed**) to choose what you see. These choices do not change the
  full route calculation.
- The **search** box at the right of the bar works as it does for permits: each
  word you type must appear somewhere in the inspection (permit, address,
  inspector, type, category, status or notes), and the words are marked where they
  appear. The same search also applies to **Earlier Day's Results**.
- Select an inspector heading to fold or open the group. **Collapse All** and
  **Expand All** (below the bar) fold or open every group at once, in both
  Today's Routes and Earlier Day's Results; groups that appear after a refresh
  follow the same choice. **Copy List** and **Print** use the matching
  inspections, one row per inspection, folded or not.
- A refresh keeps your place: the inspection at the top of your screen stays
  where it was, even inside a long inspector list. If a refresh removes the
  last stop for a selected inspector, category or status, the filter stays on
  for that day. Look for **(no stops)**. Clear the filter to see other work.
- Tick **Needs Attention** to list only the inspections that may need a
  follow-up, still in route order and within the other choices. The number
  beside it counts the whole day. Each listed stop says why:
  - **Not assigned to an inspector**: unfinished work on no inspector's route.
  - **No result entered, though a later stop on this route has one**: the
    inspector has moved on, so the result was probably not entered yet.

  A projected time that has passed never puts a stop on this list: a time is
  an estimate, not a missed visit. Above the list, the board says what it could
  not check. If today's entered results could not be read, it lists unassigned
  inspections only and says so; an empty list then does not mean nothing needs
  attention. When Accela cleared the route order of finished stops, one line says
  how many: without their place on the route, an earlier stop still waiting for a
  result may be missing from this list. It also says when the route data is old, when a route is missing
  information and when routes have no projected times. **Copy List** and
  **Print** include the reason for each stop.
- **Save My Choices** remembers the inspectors, category, status, sort and
  **Hide Completed** on this computer. Choices apply when inspections load.
  Until then, the save button is off. When it reads **Choices Saved**, select it
  to forget them. Tick **Open The Dashboard Here** to open on Inspections
  instead of the permit lists. Both are optional and affect only you.
- Use **Refresh Inspections** below the bar or **Refresh Data** after a change.
  The board also checks about every ten minutes while the page is visible.
  If it misses a check while hidden, it checks when you return.
- **[Full Details](#full-details)** beside a stop's permit number opens that
  permit's window, found by its full Accela record ID. A permit
  that no list on this computer has opens a short window with **Open in
  Accela**, the copy buttons and today's inspections.
- **Projected Arrival** is an estimate. It appears when times are enabled and
  a model is available. **Actual Arrival** shows the time entered in Accela.
  It stays blank for cancelled or rescheduled inspections.
  You can still see results when projections are off. If results fail to load,
  select **Refresh Inspections** and check Accela before relying on the list.
- A result marks the stop complete: its projected time changes from bold to
  regular type, beside any entered time. A reliable result time also updates
  estimates for later stops. A
  stop before it with no result of its own says **No result yet**: probably
  done, not entered. Results are often entered late, so check freshness and
  incomplete-route notices before answering a caller. Tied orders at different
  sites may swap.
- Accela may clear an inspection's route order when its result is saved. Those
  inspections stay on the board, at the top of their inspector's list in the
  order their results were entered, marked **Resulted; route order cleared in
  Accela**, with no stop number or projected time. The other stops count from 1.
  On such a route, a time that does not follow an entered result may be wrong, so
  the stop says **No projected time: Accela cleared the route order of other stops
  on this route** instead. No stop left on the route has a time when a
  cleared stop's entered time cannot be read, because nothing says when it was visited.
- A **cancelled** or **rescheduled** inspection stays on its day's board. It says
  **Cancelled** or **Rescheduled** where its projected arrival would be, and has
  no time. The times of the stops after it leave out its work and the drive to
  it. A cancelled one that still has its route order keeps its place; the
  others are at the end of their inspector's list. The counts include them and say how
  many there are. They are not completed, so **Hide Completed** keeps them, and they
  are never in **Needs Attention**. An inspection moved to another day shows on both days:
  as Rescheduled on the old day, and with its own time on the new one. No Access, Not Ready
  and Failed are results, not cancellations.
- **Earlier Day's Results** uses the current model and the route order still
  in Accela. It cannot recreate a cleared order or tell you exactly what staff
  saw that morning. A stop whose time a cleared order made wrong says **No
  projection** with that reason and is left out of the averages. You see summary cards, one row per inspector by name
  with an **All Inspectors** total, then each
  inspector's inspections: permit, site address, inspection type, category
  (Building, Plumbing, Electric or HVAC), projected arrival, actual arrival
  (when the result was entered), difference, the inspection status as Accela
  records it, and last whether it was within the window ("No projection" when
  the stop was not projected). A row more than 300 minutes from its projection
  is red. An entered time that looks like an AM/PM slip (before 6:00 AM or
  from 7:00 PM, for example 2:15 AM for an afternoon visit) is listed first,
  in its own highlighted **AM/PM** group with the inspector's name, and not
  again under the inspector; check and correct those times in Accela. A
  result entered in the same minute as one at another site is still
  compared, and says so under its time. In **Projected, No Result Entered**, a
  stop whose status is no longer Scheduled is highlighted. A cancelled or
  rescheduled inspection has no projection and is never compared or averaged. It is
  under **Cancelled Or Rescheduled**, which has its own card on a day with any; one
  with a completion date in Accela is with the entered results. Inspector names come
  from the inspection result itself. It opens on the previous working day (weekends and city holidays
  skipped); choose another with **Day**. Summary cards cover the full day;
  Inspector and Show narrow the inspection rows, and the **more than 45 min
  outside**, **entered, not compared**, **projected, no result** and **cancelled or
  rescheduled** cards
  are filters too (press again to show everything). **Copy List** copies the
  rows shown, in the same order (AM/PM rows first). A type-change match must be on the same
  permit and be clear. Work on another permit or an ambiguous match stays
  unpaired.

New releases enable routes and times by default. Your support contact can turn
either off. Check Accela before giving a time to a caller. The street model
allows three minutes between visits. Consecutive inspections at one address
share an arrival time and each inspection has its own row.

### Building Code and Zoning

Building Code reads the Plan Review task. Zoning reads the Zoning Review task.
The cards show who needs to act next:

| Card | Meaning |
|---|---|
| In Line For Initial Review | Waiting for initial review. |
| Needs Review | Assigned work or revisions ready for another review. |
| Revisions Needed | Waiting on the applicant. |
| Approved – Zoning Review Due / Approved – Building Review Due | This review is done; another review or payment may still be needed. |
| At Permit Issuance | The permit is at issuance. This card appears in Building Code and Sign/Letter, not Zoning. |

A permit at issuance shows the same status here as in Online Permits, in place
of its finished review: **Ready To Issue**, **Balance Due** with the amount,
**Waiting On Building Permit**, **Needs Professional** or **Needs Verification**. Point at **Needs Verification** to read what to check, or
open Full Details. Beside Balance Due, a review that is still open is named. Until the issuance data is loaded it says only **At Permit
Issuance**, or the balance due.

Two of the cards split further. Select **Needs Review** or **At Permit Issuance**
and a **Show** row opens under the cards with the choices of that card. Select
one to see only those permits; select it again to see the whole card.

![The Show row](images/needs-review-chips.png "Needs Review is selected, so the Show row (1) has its two choices.")

**Assigned For Initial Review** (picked up, not yet reviewed) and **Revision
Received** (revisions back and waiting) are the two parts of **Needs Review**.
The others are parts of **At Permit Issuance** in Building Code:

| Show | Meaning |
|---|---|
| Ready To Issue | No balance, every fee invoiced, a licensed professional listed, no hold and nothing else open. Confirm in Accela before issuing. |
| Balance Due | Only a balance is in the way. The row shows the amount, and **Additional Info Requested** when the applicant was asked for that too. |
| Needs Verification | A fee not invoiced, a hold or lock, another open task, a record status to check, or missing information. Point at the status to read which. |
| Waiting On Building Permit | Linked in Accela to a building permit that is not issued. Shown only while there is one. |
| Needs Professional | No licensed professional is listed on the record in Accela. Shown only while there is one. |

These come from the live issuance data. Until it has loaded they show "…". If it
is missing, only the balance is known, and the other permits are under **Needs
Verification**. If it is out of date, all of them are.

Permits worked from Building Code's **At Permit Issuance** card are left out of
Online Permits' **At Permit Issuance** queue. If you cannot find one there, check
Building Code.

At Permit Issuance, a review marked Not Required does not list a permit here:

- **Every review is Not Required, or the permit has none:** look in Online Permits, under
  **At Permit Issuance**. If the issuance data has not
  loaded, or that tab says **Queue unverified**, the permit stays in Building
  Code or Zoning until it can be listed there.
- **One review is Not Required:** look in the other review's view. If the other
  is Withdrawn or Closed, the permit is in both.

See [Missing permits](#a-permit-i-expected-is-missing).

### Sign/Letter

![The Sign/Letter view](images/sign-view.png "At Permit Issuance is selected, and Balance Due in its Show row (1).")

Sign permits and zoning letters appear under Sign/Letter, not Zoning. The
review stages are similar, without a card for a building review. **Review Done**
shows only while a permit is approved and not at issuance yet. Full Details says
whether a record is a sign permit or a zoning letter.

When the Zoning Review is done and the permit moves to the **Issuance** task in
Accela, it is under **At Permit Issuance**. Select that card, then Ready To Issue, Balance Due
or Needs Verification in the **Show** row; they mean the same as in
[Building Code](#building-code-and-zoning).

A permit whose record status in Accela is Closed, Withdrawn, Expired or Void is
not at issuance, also when its Issuance task was left open. **Additional Info
Requested** is under Needs Verification, or Balance Due when money is owed too:
check whether the applicant has answered. Once the permit is issued it leaves
the dashboard: sign permits have no inspections, so they are not in Issued
Permits.

These permits come from the live issuance data. If it has not loaded or is out
of date, a notice says that sign permits at issuance may be missing. A permit whose
Zoning Review is still open stays on its review card.

A zoning letter (record numbers starting `ZONZL`) is listed while its
**Zoning Review** task is open, and leaves the list when that task is
finished. Its row comes from the live task list, so it shows the address,
description, Zoning Review status, current assignee and comments, but no
contacts or balance. **Earliest task date** means the first assignment or
status date on the open review. If the Assignments report is missing or out of
date, check Accela before you assume there are no letters.

### Historic

![The Historic view](images/view-historic.png "Historic has its own data and district filter.")

Historic lists unfinished Historic work. A permit with only approved Historic
tasks is left out. A permit with unfinished work can still show completed tasks
in [Full Details](#full-details).

Open **Filters** to choose **District Or Landmark**. For example, choose
Mansion Hill or Adjacent to Landmark. On a record in line, the contact panel
offers the *Historic or Landmark Application Instructions* email template.

### Online Permits

![Online Permits at the issuance stage](images/view-online-permits.png "Choose a queue in the Queue row, above the cards.")

Online Permits brings intake and issuance work into one tab. Its queues have
different entry rules. A record does not need a Plan Review task to appear here.
Every queue lists building permits (BLD) only, and never a permit that the
Building Code, Zoning or Sign/Letter view lists: those are worked from that
view. A Historic permit still appears here when it qualifies.

Choose a queue below the tabs. To find work without a staff name, choose
**Unassigned** in the **Queue** list (**Unassigned In This Queue** in the other
queues); use **Filters** → **Staff** to see one person's work. Click a number
under **Days** to reverse the age order, as in the review views. **Intake** and
**Needs Information** start with the oldest; the other queues start with the newest. An order you
choose stays in every view until you reopen the dashboard.
In every view, records of the same age are listed by date in the order you chose, then by
record number. A weekend or a holiday adds no days, so records filed on either side of one can show the same age.
The columns are the same as in the review views. Point at a date to see when the
count starts; **Full Details** gives the next step.

If **Queue unverified** appears, select **Refresh Active Workflow**. Without
a current workflow report, the dashboard cannot tell which records belong
in other views. Check Accela if the problem continues.

| Queue chip | What it lists |
|---|---|
| Intake | Building records at an open Intake task: online submittals, and electrical, plumbing and HVAC permits made with a building permit that they are linked to. |
| Needs Information | Building records at Intake waiting on the applicant. The task says Add'l Info Req'd or Application Incomplete, or the record says Additional Info Required. |
| At Permit Issuance | All permits at this stage, including those that needed no review and those with blockers. |
| Intake Task Still Open (after **Clean-Up**) | Other records with an open Intake task, including trade permits not linked to a building permit in Accela. Check each in Accela and close its Intake task only if the permit has moved on. **Intake is its only open task** on a row means it probably has not. |

![The Intake queue](images/view-online-intake.png "Intake lists submissions that need an initial response, and trade permits with their building permit.")

In **Intake**, select a card to see one group:

| Card | Meaning |
|---|---|
| Waiting On Building Permit | A trade permit whose linked building permit has not been issued. The row names that permit; select its number to open it in Accela. |
| New Submissions | An online submittal to accept, or to ask for more. |
| Building Permit Issued | A trade permit whose building permit has been issued. Its own intake can go on. |

A record that also waits on the applicant is in **Needs Information**.

In **Intake Task Still Open**, records sort by age, like every other queue; records
of the same age are ordered by record status first. To focus on one or more
statuses, select **Filters** → **Record Status**. A missing status appears
as **Status unknown**. The line under a record gives its Intake status, if it
has one. Days in the Online Permits queues are business days.

In **At Permit Issuance**, the date is the status
date. A row counted from another date names it. If there is no usable status date, the count
starts at Intake, then falls back to **Filed**. **No date** means none was
available. This is not a deadline. For a permit that the active workflow report
does not list, **Contact** can include the applicant and the primary licensed
professional.

In **At Permit Issuance**, select a card to narrow the
list. **Needs Information** and **Intake Task Still Open** have no cards: all
their records are in one group.

| Card | Meaning |
|---|---|
| Waiting On Building Permit | An electrical, plumbing or HVAC permit linked in Accela to a building permit that is not issued yet. The row names the building permit; select its number to open it. Do not issue the trade permit first. |
| Needs Professional | No licensed professional is listed on the record in Accela, so the permit cannot be issued to anyone yet. Add one in Accela, then select **Refresh Data**. A balance is shown beside the status. |
| Needs Verification | Fees, holds, open tasks or missing data need a check. Point at the status, or open Full Details, for the reason. |
| Balance Due | Money is due and no other blocker is reported. A row that also says **Additional Info Requested** waits for more than the payment. |
| Ready To Issue | Current data reports a zero balance, invoiced fees, no holds, no other open tasks, a licensed professional on the record, no linked building permit still waiting to be issued and no Plan or Zoning review left unfinished (two that were never started do not count). |

**Full Details** shows the original workflow status. The list and
[Copy List](#copy-list) use the dashboard's decision. A copied **Needs
verification** status includes the reason without private comments.

> **Important** — Confirm fees, holds and workflow in Accela before issuing.
> Report any records that do not belong in one of these queues.

For intake warnings, see [Age colours](#age-colours-how-long-a-permit-has-waited).
For applicant messages, see [Email templates](#sending-an-email-from-a-template).

### Issued Permits

![The Issued Permits view](images/view-issued.png "The Queue row leads to six follow-up queues.")

This view covers permits issued in the last twenty years and not closed. A permit
is closed when Accela has a closed date for it or its record status is Closed.
Withdrawn and Revoked permits are not listed either; Expired ones are.
It loads when you open it, which can take a few minutes. A queue may have its
own status cards after you select it. The same permit can meet more than one
queue rule.

| Queue | What it lists |
|---|---|
| Needs Inspection | Issued more than 90 calendar days ago with no completed inspection. |
| Needs Next Inspection | The last completed inspection was more than 45 calendar days ago, or has no date in Accela. It stays listed even if a new inspection is scheduled; check the row. A failed one with no date and nothing scheduled is in Failed Inspection Needs Follow-Up instead. |
| Failed Inspection Needs Follow-Up | The last result was Failed, Not Ready, No Access or Not Approved more than 30 calendar days ago, or has no date in Accela, and no inspection is scheduled for today or later. One with no date reported counts as scheduled; an old one still marked Scheduled does not. |
| About To Expire | Issued 21 through 24 months ago. |
| Need Renewal Or Final Inspection | Issued more than 24 and up to 28 months ago. |
| Expired Close Permit | Issued more than 28 months ago, until the permit leaves the list (closed, or issued more than twenty years ago). |

These are follow-up lists based on the issue date. They do not prove that a
permit is legally expired or may be closed. Check the record and office rules.
The columns read **Issued** (the issue date) and **Days**, the calendar days
since then, not business days.

Under each permit, one line shows the latest inspection result in words, with
its type and date, then the next scheduled inspection. *Scheduled 03/02/2026,
no result* means that the day has passed and Accela still shows the inspection
as Scheduled, without a result. Such a permit counts on the card for nothing
scheduled, unless another inspection is scheduled for today or later or has no
date. A failed result is
amber; the green style is used only for a passed result. The status pill
**Inspections** is a workflow stage, not a result, so it has no colour. When
the inspection summary has not loaded or does not list the permit, the line
reads **Inspections not reported**. That does not mean that nothing is
scheduled.

*Date not reported* means that Accela has a result with no inspection date. The
dashboard counts no days from it. Check the record in Accela.

In a queue, the line starts with a short reason in bold, such as *Failed 34
days ago · No inspection scheduled since*. The age queues state only how long
ago the permit was issued.
Open [Full Details](#full-details) for the latest and next inspections, the
completed count, how current the summary is, and contacts.

### Certificate of Occupancy

This view lists issued new residential (BLDNRC) and new commercial
(BLDNCC) permits from the day they are issued until their Certificate of
Occupancy task is completed. It loads when you open it. Every listed permit
is shown, however old.

| Group | What it means |
|---|---|
| Ready To Issue | At least one active invoiced certificate fee is fully paid: COO1, or ZNCOO for a zoning change of use. Either one is enough. The building permit's most recent Final inspection and that of every linked electrical, HVAC and plumbing permit is Approved, CO Approved Open or CO Approved Closed. If a commercial permit has a Fire Inspection task, it needs approval. |
| Waiting | The row explains what to check. A payment or approval may be missing. If the data is old or a refresh failed, refresh again before you act. |
| Clean-Up | Something to finish in Accela; the row says which. **Issued, No CoO Required, Closed or Void:** nothing is left open and staff set the certificate task to this status, but the task was never completed. Complete it. **No certificate fee**, or one that is not invoiced, voided or credited: the task is active (open) without an invoiced COO1 or ZNCOO fee. Close the task or correct the fee. A task still waiting under **Up Next** in Accela is not open, so its permit is not listed until one of these fees is invoiced or the task becomes active. |

**The status of the certificate task.** When staff set a status on the
Certificate of Occupancy task in Accela, such as In Process, a permit under
Ready To Issue shows that status in place of Ready To Issue. A Waiting permit
still says how much is open; point at its status, or open Full Details, for the
status of the task. The **Staff** column names who set it. The comment they
entered is on the line under the row, and in Full Details with its date. A
permit at In Process or Partial CoO Issued is still on the Ready To
Issue card when its fee is paid and its Finals are approved, so read the comment
before you issue. At Issued, No CoO Required, Closed or Void it is under Clean-Up.

Select **Ready To Issue** and the **Show** row splits it by that status. **No
Status Yet** has the permits nobody has set one on. **Task Not Active** has those
whose certificate task is not active in Accela and has no status.

Some things are flagged for you to check by hand. The row names them (a
long comment can fold them behind **more**), and Full Details lists them under **Check By Hand**:

- **Task Not Active.** Check the certificate task in Accela before issuing.
- **No electrical (HVAC, plumbing) permit linked.** No related record of
  that trade is linked to the permit. A record of the type "New Electrical"
  or plain "Electrical" (and the same for HVAC and Plumbing) counts. The work
  may not need one, or the link may be missing. The permit can still be Ready
  to issue.
- **A trade permit is Void, Withdrawn or Expired.** It can never get its
  Final, so the permit stays Waiting until the records are sorted out.
- **No Fire Inspection task** (commercial permits only). Check whether one
  is needed before issuing. This flag alone still allows Ready To Issue.

- **Another Fire Inspection task is not approved** (commercial permits only).
  One approved task is enough, so this flag alone still allows Ready To Issue.

A permit with no issue date stays Waiting with
**Verify the issue date**.

In **Full Details**, select a trade permit's number to open it in Accela.
Search by a linked permit number to find its building permit. If a link
cannot be read or two sources disagree on the record, check Accela.

**Several certificate fees.** One fully paid active invoiced line meets the payment
rule even if another line is unpaid. Partial payments on separate lines
do not add up to one paid line. A negative line is a credit and never
counts as the fee or as a payment.

**Reopened certificate task.** If you see **Certificate task was reopened**,
check the reason in Accela. If the dates or task details are unclear, the
permit stays in **Waiting**. Check which task came last in Accela before
you issue a certificate or close a task.

Full Details shows the inspections as one table in sign-off order:
**Building** (the permit's own Final), **Electric**, **Plumbing**, **HVAC**
and, when the permit has a Fire Inspection task, **Fire**. Each row gives the
record, its status, the latest result and its date, and the inspector. Fire
is a workflow task of the building permit, so its row shows that number. A
trade with no linked permit says so. Related records that are not trade
permits, such as an Early Start permit, are below the table: open
**Other Related Records, Not Counted**.

**Date** and **Days** follow the status on the row. Where the row shows the
certificate task's own status, such as **In Process**, the date is
the day that status was set and **Days** counts calendar days since then. On every
other row (Waiting, no certificate fee, no status yet) they count from the day the
Certificate of Occupancy task became active. Point at the date to see which
date it is. When Accela does not record
the day the task became active, the dashboard uses the date the workflow step before the
certificate task was completed (Accela makes the task active then), and Full
details adds "estimated from the latest completed earlier workflow step"
beside **Task Active Since**, under **Certificate Facts**. Only when neither is known do both use the issue date, and
Full Details says so.

A certificate task that was completed before, and has neither a start date nor a dated status
to count from, shows no date and **—** for the days, and its row says **Task start date not reported**
(search for these words to find them all). An earlier step would give the date of its first
run. Full Details says "Not reported; the task was completed before, so no days
are counted". These permits come last when you sort by days. The
dashboard cannot yet recognise a task that was reopened in place, without a
completed one left in Accela: it still shows the estimate.

Full Details also shows the permit's contacts (licensed professionals,
record contacts and the application contact), so **Contact** and the email
templates work in this view.

The dashboard does not issue the certificate. Confirm in Accela before you
issue it.

### Site Plan Review

![The Site Plan view](images/view-site-plan.png "Site Plan shows land use records and their workflow tasks.")

Site Plan covers LNDUSE, LNDMAP, LNDMAC and LNDSPR records. The database
includes open records **from the same date last year through today**. Older
open records can be missing. Check the date range beside the section switch. A file
or report server may cover a shorter period. If the dashboard rejects a
file, check the update time. You may still see the earlier copy. Confirm
the subtasks in Accela before advancing a record.

To find open work by task and staff:

1. Choose an **Open Task Type**, or leave **Any Task Type** selected.
2. Open **Filters** and choose **Assigned Staff (Open Tasks)**. You can also
   choose a department.
3. Check the rows. Task Type, staff and department must match the **same open
   task**. A person's completed task does not match an open-work filter.
4. Choosing **LM Agency Verification** also includes its open subtasks. For
   example, a staff member's open Fire Review subtask can match that parent filter.

Use **Full Details** to check other tasks on the record. The date, age and
**Copy List** follow the task shown on the row. A past action alone does
not mean that person owns the task. If a saved filter has no open tasks
after a refresh, clear that filter to see other work.

The cards count records with matching tasks. One record can be in more than
one card. **Has Completed Tasks** does not mean the whole record is complete.
Site Plan shows age but has no formal deadline or overdue colours.

### LM Ready To Advance

This alert appears when **LM Agency Verification is active and unfinished**,
at least one agency was activated, and **every activated agency is explicitly
marked complete**. Accela lists about 20 agencies on every record. Those it never
activated, with no status, comment or person who acted on them, are not counted; **Full Details** says how many. Approved-looking text alone is not enough. An agency marked
Not Required or Withdrawn counts only when Accela marks its task complete.

**Full Details** also says **All agencies complete since** and a date: the
latest status date among the agency subtasks. Pointing at **LM ready** on the
row shows the same. If one subtask has no date, no date is shown and the
subtask is named. A later change to a finished subtask in Accela can move the
date.

The LM count shows how many activated agencies are complete. Choose
**Check LM Workflow** in Queue to find records with missing or conflicting
details or an unfinished subtask that is inactive but shows a status, a comment or a person who acted on it. Open **Full Details** for the reason.
The queue also lists records with these flags:

| Flag on the row | What it means |
|---|---|
| LM finished, still active | Accela marks LM Agency Verification complete, but it is still an active task. Check whether it needs to be advanced. |
| LM agency open, parent not active | An agency subtask is open, but LM Agency Verification is not active. It may have been reopened after the parent finished. |
| LM agency open, parent finished | An agency subtask is open, but LM Agency Verification is already marked complete. |
| Incomplete: task without a name | Accela reports a task without a name on this record, so what is shown is incomplete. Check the record in Accela. The yellow notice beside the count says how many records have one. |

An agency marked Not Required or Withdrawn that Accela still has open is
flagged too, and **Full Details** gives its status. If every open task on a
record is marked that way, the record has no task to show: it is listed only in
**Check LM Workflow**, with no staff or status, and its age counts from the day
the record was opened. A staff, department, task type or card filter hides it.

After Site Plan data loads, a ready count can appear on its section button,
even when you are in another section. In Site Plan, use **Show Ready Records**
or choose **LM Ready To Advance** from Queue. **Show Ready Records** clears
other list filters so a ready record is not hidden.

An asterisk or “ready in the loaded copy” means the data may be old.
Refresh and verify the current workflow in Accela before advancing it.

### Waiting On Applicant

A record in LM Agency Verification says **Waiting On Applicant** when every open
agency waits for the applicant and nobody at the City has other open work on it.
It is counted under **Revisions Needed**. **Full Details** keeps the status Accela
gives the task. As soon as an agency or another task is with the City again, the
record shows that work.

**Electrical Review** and **Signing and Marking** are part of Traffic Engineering
Review. Accela often leaves them open, so they are not listed as work of their own
unless one names a person or nothing else is open. **Full Details** names them.

### One Agency Remaining

Choose **One Agency Remaining** in Queue to find records where every activated LM
Agency Verification subtask but one is explicitly complete, and that one is
active and unfinished. The row shows that subtask, who has it (or
**Unassigned**), its date and age. The LM count reads, for example,
**LM 2/3 complete · 1 left**; its hover text and **Full Details** name the
remaining subtask and its department. Staff and department filters match that
same subtask.

A record with missing or conflicting details, or an inactive unfinished
subtask that shows a status, a comment or a person who acted on it, is never listed here; it stays in **Check LM Workflow**. When the
last subtask is completed, the record moves to **LM Ready To Advance** on the
next refresh. There is no deadline for this queue.
No alert does not prove that no record is ready; check the load state and
date range. See [Data freshness](#refreshing-data-and-report-status).

### Building Plan Approved Here

**Plan approved here** on a Site Plan row means that a building permit at the
same address or parcel has an approved Building Code plan review. The number
opens that permit in Accela; **+1** means that there is one more. Choose
**Building Plan Approved Here** in Queue to list these records.

The same place is not always the same project. **Full Details** shows this
record's description above each permit's, so compare them, and says for each
permit what to confirm. Permits approved before the Site Plan was opened, and
less certain ones such as a permit on the same parcel with another address,
are folded below; select the line to open it. When nothing better was found,
they are shown first, with a sentence that says so.

A **+** after the queue's number, such as *12+*, means at least that many:
some records could not be checked. Choose **Building Plan Not Checked** in
Queue to list them. **Full Details** gives the reason for each, for example
no usable address or parcel. Look for a building permit in Accela yourself.

Only BLDNRC and BLDNCC permits are looked for, and only those opened within a
year of the Site Plan. A permit entered under another address and parcel is
not found, so no notice does not prove that no plan is approved. The
information is read at most every ten minutes.

## Reading a permit row

![Parts of a permit row](images/row-anatomy.png "The numbers match the parts below.")

1. **Permit number:** open the record in Accela, in your normal browser.
2. **Address:** copy the address.
3. **Contact (n):** show contacts, phone numbers, email addresses and templates.
4. **Full Details:** open more record facts and tasks.
5. **Status:** the reported review status, with issuance or balance labels
   where they apply.
6. **Date and Days:** when the shown stage began and its age. Select **Days** or the age
   to reverse the sort order.

**Description** is the work description. **Staff** is the reported person for
that work. “Unassigned,” “Not reported” or a dash means the source has
not named an assignee. Some completed tasks use the status actor as a fallback;
labels such as **last action by** explain where a name came from.

A grey line can show a comment, hold or inspection summary. Check
[Full Details](#full-details) before treating a short row as the whole record.

A permit number opens its record wherever it is shown, for example in **My Work
& Team**, in **All Views**, and for the trade permits of a certificate. In **Full
details**, a number typed in a comment or description is a link when that
record is loaded. In **Metrics**, a number goes to its row in the list.

### Copying the permit number

Selecting a permit number only opens Accela. What you copied before stays on
the clipboard. To copy the number, open [Full Details](#full-details) and
select **Copy Permit Number** (**Copy Record Number** in Site Plan and Intake). *Copied!* confirms it. You can also drag across
the number, starting in the empty space beside it, and press **Ctrl+C**.
**Earlier Day's Results** in Inspections has no Full Details: drag across the
number there, or use **Copy List**.

If Accela opens blank or opens the wrong record, use
[Accela link help](#accela-opens-blank-or-shows-the-wrong-record).

### Status colours

A colour means the same in every view. The words always say it too.

| Colour | Meaning |
|---|---|
| Green | Ready or done, or an inspection that passed |
| Amber | Waiting for the applicant, or money is due |
| Amber outline | Needs Verification: check something first |
| Red | An inspection that failed, or an age that is overdue |
| Violet | In progress with the City |
| Grey | A tag or a workflow stage, not a result |

### Age colours: how long a permit has waited

![Rows coloured by age](images/age-colors.png "Yellow means due soon; red means overdue for the dashboard's warning rule.")

Review ages count business days: weekends and City holidays are left out.
Yellow with a line under it means **Due Soon**; red in a box means
**Overdue**. These are work-list warnings,
not legal deadlines. Hover over an age for the rule used on that row.

| Stage | Yellow at | Red at |
|---|---|---|
| In Line For Initial Review | 15 business days | 30 business days |
| Needs Review | 5 business days | 10 business days |
| Revisions Needed | 30 business days | 45 business days |
| At Permit Issuance (not in Online Permits) | 60 business days | 120 business days |
| Online Intake | 3 business days | 5 business days |
| Online Needs Information | 7 business days | 10 business days |

Intake uses the filed date until a task status and date are available.
Needs Information counts from the newest request for information, on the
Intake task or on the record. The row shows the status that made it, and
Full Details names it under **Waiting Since**. If you ask again, give the
status its new date in Accela and the age starts again. If no request has a
date, the row labels the filed date instead.
In Online Permits, **At Permit Issuance** shows ages
without colours. Trade permits waiting in Intake, Intake Task Still Open, finished reviews, Site Plan, Issued Permits and
Certificate of Occupancy have no overdue colour rule either. Other review stages use 15/30 business days
unless noted on the row.
Issued Permits use calendar age and separate [queue rules](#issued-permits).

Days are counted again at midnight or when you return to the page.
That changes the age, not the data: use **Refresh Data** to read Accela again.

## Finding the permits you need

### Status cards

![A selected status card](images/status-card-selected.png "Select Revisions Needed to show work waiting on the applicant.")

Select a card to narrow the list. Select it again to remove that choice.
You can select several cards to show records in **any** of those stages.
Other filters still apply. A record with several tasks can count in more than
one card; adding the card counts may not equal the record total.

### The Queue list

| Queue | Use it to find |
|---|---|
| All Permits | All records in the current view. Other filters still apply. Called **All Records** in Site Plan and **All At Permit Issuance** in Online Permits. |
| My Review Queue | In review views, the open work assigned to the name you choose that waits for the City. In Online Permits, everything in the open queue assigned to that name. A number **Not Reported** beside the filter counts permits whose assignment is missing or in doubt; choose **All Permits** to see them. |
| Unassigned | Open work with no assignee reported. Not offered in Issued Permits or Certificate Of Occupancy. |
| Overdue | Work with a red age warning. Not offered in Online Permits, Issued Permits, Certificate of Occupancy or Site Plan Review. |
| Waiting On Applicant | Work waiting for the applicant's response. Not offered in Issued Permits or Certificate Of Occupancy. In Online Permits, open **Needs Information**. |
| LM Ready To Advance | Site Plan records on which every activated agency is complete. |
| One Agency Remaining | Site Plan records with exactly one LM verification subtask still open. |
| Building Plan Approved Here | Site Plan records with a building plan approved at their address or parcel. |
| Building Plan Not Checked | Open Site Plan records whose location could not be compared with the building permits, or not fully. |

Online Permits and Issued Permits show queue buttons with counts. In Issued Permits use these buttons to switch queues. Certificate Of Occupancy has no Queue list. The available
choices depend on the view. See [Online Permits](#online-permits),
[Issued Permits](#issued-permits) or [LM readiness](#lm-ready-to-advance).

### Search
Press **Ctrl+K** to select the search text, including in Inspections.
![Searching for garage](images/search.png "Search narrows the current view as you type.")

Type part of a permit number, street name, description, reviewer or contact
name. Search only covers data loaded for the current view. It does not search
all of Accela. Clear the box to remove the search; other filters stay on.
Search text is not saved with your filters.

### Search all views

![All Views search for garage](images/search-all.png "The All Views panel lists each matching record and the views that show it.")

To find where a permit, address or contact appears anywhere in the dashboard,
type in the search box and tick **All Views**. A panel above the list shows
every loaded record that has all your words, and **Found In** lists each view
that shows it. Select a view's button to open that view on that record. The
open view's list is not changed by the box.

The panel only searches data already loaded. It names the views it did not
search and why. **Load And Search Them** loads those views; this can take a
while for large views such as Issued Permits. Up to 100 records are listed;
add words to narrow the search. **All Views** is off each time the dashboard
opens, is not saved with your filters, and **Reset** turns it off.

### Filters

![Filters with a reviewer chosen](images/filters-open.png "The chip below the cards shows the active reviewer filter.")

Open **Filters** to choose one or more reviewers. Historic also has **District
Or Landmark**. Site Plan has **Assigned Staff (Open Tasks)** and **Department**;
see its [task-matching rules](#site-plan-review).

The button shows a filter count. Active choices appear as chips below the
cards. Select **×** on a chip to remove that choice. **Clear Filters** clears
the current filters and search without leaving the view.

### Reset

**Reset** clears your search, **All Views**, queue, filters and age sort.
You stay in the current view. Your saved filters stay on file.
When nothing matches, a **Reset Filters** button stands where the list would be.
Inspections and My Work & Team have it too: there it clears that page's own
search and choices. The day, the work queue, your name and saved choices stay.
See [Saved filters](#save-my-filters) to remove a saved starting view.

### The count line and longer lists

The count line shows matches, such as *3 of 18 permits shown*. Long lists may
show a first batch for speed. Use **Show More** or **Show All** below the list.
[Copy List](#copy-list) and printing include all matching records, not just
that first batch. In Site Plan, Copy List also has a column for the LM Workflow
and one for the permits of **Building Plan Approved Here**; *Not checked* there
means the record could not be compared, with the reason. Check Accela for these records and
for any copied results marked out of date. When a report has not
arrived, could not be refreshed or is old, the copied list starts with a line that says so. A dash in the building plan queue
means the count is unavailable. If the list is empty, check filters and load warnings before
concluding there is no work.

**Not in a review list:** *12 not in a review list* beside the count means that
the loaded reports hold 12 permits with no review to list, for example because
their reviews are finished or not required. Another view, such as Issued
permits, may list them. *1 row skipped* means that a report row had no permit
number, and *2 with no review status* that the report does not say whether those
permits are under review. For either, the note turns yellow, because work may be
missing from the lists. Select the note for the first five permit numbers of
each kind. In Site Plan Review, *2 with no open task: see Check LM Workflow*
counts records that have no task to show here; that queue lists them.

**Incomplete information:** a yellow note beside the count names any data this
view reads that is still loading, failed, out of date or limited, and what it
is used for. For example, in Issued Permits: *Issued Permit Inspections could
not be loaded*. The view tab is marked too. The list you see is then missing
something: select **Refresh Data**, and check Accela before relying on a
count. If inspection summaries are missing, the note tells you how many.
When the view's own report failed, a red notice above the list says so instead,
once, together with any other report that failed at the same time.

![A view still loading](images/still-loading.png "The Historic report is still loading, so its numbers show … and the yellow note says why.")

While a report is loading, this note is the only notice, and it shows how long
a slow report has taken. Numbers on the page tell you whether to trust a zero:

| Shown | Meaning |
|---|---|
| **…** | The report is still loading. The number appears when it arrives. |
| **–** or *Count not available* | There may be some, but the page cannot tell: the report failed, its last refresh failed, or part of it is missing. Select **Refresh Data**. |
| **0** | The report has loaded and there are none. |

During a refresh, the earlier list and its numbers stay until the new data
arrives. If the refresh fails, the earlier list usually stays with its numbers.
A zero becomes **–**, because something may have come in since. Two safeguards
go further. A permit no longer counts as ready to issue: it says **Needs
verification**, and the **Ready To Issue** card shows **–**. If **Active
Workflow** fails, the Online Permits queues say **Queue unverified** and list
nothing until it loads. A queue button always shows the same number as its
list. A missing summary does not mean a permit has had zero inspections.

![A refresh that failed](images/refresh-failed.png "The refresh failed: here the earlier list and its numbers stay, and a zero shows – instead.")

## The contact panel and email templates

![The contact panel](images/contact-panel.png "Choose recipients and a template in the contact panel.")

Select **Contact (n)** on a row to see the reported contacts. Check Accela
if you need a contact not shown here.

A permit at issuance can show its applicant and primary professional (see
[Online Permits](#online-permits)). Once **Issued Permits** or **Certificate of
Occupancy** has read newer contacts for the permit, those are shown instead, in
every view.

In **Issued Permits** and **Certificate of Occupancy**, one person with several
roles is listed once, with every role. When the contacts of a permit are not
known, its button says **Contact** without a number. The panel and Full Details
then say why: the contacts are still loading, could not be loaded or refreshed,
or cannot be confirmed. A person listed under *cannot be confirmed* may have been
removed in Accela: check before writing to them. They also say what to do: select **Refresh Data**, or
open the view that reads these contacts and refresh there. *No contact on
file* means that nobody was on file when the contacts and the list were last read.
The two reads can be a few minutes apart. A permit that joined or
left the list in between can still show it.

### Sending an email from a template

1. Check the permit number and address. Select a box or email address to
   include that person. If there is only one usable address and contacts are
   current, it may already be checked. Check unusable addresses in Accela.
2. Review the open **Email Templates** list. The dashboard may suggest a
   message based on the queue and permit facts. Change it as needed. Check
   the recipient summary and message above **Create Email**.
3. Select **Create Email**. The draft opens in Outlook, with everybody you
   checked in **To**. In a browser it is downloaded as **Permit-draft.eml**:
   open it in Outlook, and delete the file when done.
4. In Outlook, check the sender, the recipients, the fees and the wording. Move
   people to Cc or Bcc there, and add your signature. People in To and Cc can
   see each other's addresses.
5. Fill in the highlighted parts in brackets, such as **[ADDRESS]**. The
   dashboard says so under the button when there are any. For **[ENTER LAST
   INSPECTION NOTES]**, read the comment in Full Details and leave out private
   details.

If the contacts of the record have changed since you opened them, the dashboard
says so and opens no draft. Open **Contact** again and check the addresses.

| Template | When to use it |
|---|---|
| Issue Permit Reminder | **Building Code**, on the card *At Permit Issuance*. It says the application is approved: check the balance and any open task first. Not offered if a loaded report shows the permit was issued, or if the record status is Rejected, Additional Info Requested or another that needs checking. |
| Permit Balance Due | **Online Permits**, At Permit Issuance, on the card *Balance Due*. Check the amount against Accela. |
| Sign Permit Balance Due | **Sign/Letter**, At Permit Issuance, under *Balance Due*. Check the amount against Accela. |
| Historic or Landmark Application Instructions | **Historic**, on the card *In Line For Initial Review*. |
| Inspection Reminder | **Issued Permits**, Needs Inspection, on the card *Not Scheduled*. |
| Failed Inspection Follow-Up Reminder | **Issued Permits**, Failed Inspection Needs Follow-Up. |
| Inspection Follow-Up Reminder | **Issued Permits**, Needs Next Inspection. |
| Expiration Reminder | **Issued Permits**, About To Expire. If no inspection was completed, remove the lines about the last one. |
| Blank Email | Every view. Write the text yourself. |

A template is offered only on the records its card or queue lists. **Blank
Email** is chosen when you open the contacts, so choose the template you need.
Two are already chosen: the instructions on a **Historic** record in line, and
Issue Permit Reminder in **Building Code** on a permit confirmed ready to issue
or with a balance due.

The dashboard does not track whether a draft was sent. Keep the official
record in Accela. For a blank draft or no response, see [Email help](#an-email-draft-is-blank-or-does-not-open).

## Full Details

![The Full Details window](images/full-details.png "Review tasks and contacts without losing your place in the list.")

Select **Full Details** on a row. The window can include:

- **Open In Accela**, **Copy Permit Number** and **Copy Address**, beside the
  permit number.
- A first line that says where the record stands: its status and any balance,
  who it is assigned to (with **since** and the assignment date, when Accela has
  one; the age does not count from it), and its age with the date it counts from.
  It also says
  the **Next Step**, the same one as in the [Action Center](#action-center), or **Waiting On** when the applicant or
  another review has to act first. When two reports give different balances, or
  different filing dates, both are shown with the name of the report. Read “last
  action by” labels as reported history. Site Plan shows **Agencies Remaining** here, with
  the names and statuses when one is set aside or inactive; an issued permit shows its
  latest and next inspection, and a certificate what to **Check By Hand**.
- The **Latest Comment**, then **Other Open Work**: each other open review with
  status, assigned person, department, date, age and comment. Site Plan lists
  the remaining agencies first. A task whose completion is not reported stays
  here and says so. An issued permit, certificate or intake that still has
  Permit Issuance open says it under **Open Work: Permit Issuance**.
- **Record Progress**: what is done (a check mark), what is open now (a dot) and what
  comes next (a circle), with the dates the reports give. At Permit Issuance and
  for a certificate it lists what is met and, with an exclamation mark, what is
  still needed. A question mark means that it cannot be confirmed here. Accela has
  the full history.
- **Related Records**, when there are any. **Linked in Accela** is a fact. A Site
  Plan at the same parcel or address is **not linked in Accela**: it can be
  another project, so confirm it there.
- **Contacts And Email**, as in the [contact panel](#the-contact-panel-and-email-templates).
  A yellow note above it means some of the data is old or did not load.
- Completed **Inspections** for an issued permit. Check result, date, type,
  inspector and comments. Some detail data loads when you open it.
- Lines you can open with a click or **Enter**: **Completed Reviews** (only
  reviews reported as finished), the facts of an issued permit or certificate,
  and **Workflow Values From Accela** (each task's own status, and whether Accela has it as active and
  complete). They stay open when the data refreshes.
- **Today's Inspections**, when the Inspections section is available: every
  inspection on today's routes for this permit, with inspector, stop, type,
  projected arrival and status. A permit is matched by its full Accela record
  ID, never by the permit number or address, so a permit that shares a number
  with another record never shows the other record's inspections. The section
  says when inspections have not been checked yet, could not be read, are not
  read for today yet, or are old. **Show On Today's Routes** opens the board on
  that exact inspection. If your Inspections filters would hide it, they are
  cleared and the board says so. **Back to** *permit* returns you to the same
  list, filters and row, and puts your Inspections filters back.

A load error or missing value does not prove that a task, contact or inspection
does not exist. Check Accela if needed. Close with the close button or **Esc**;
your list stays where you left it.

## Copy List

![The Copy List link](images/copy-list.png "After Copy List, the link confirms how many rows were copied.")

Select **Copy List**, then paste into Excel or an email. It includes every
record that matches your filters and search, including later batches.
For a waiting certificate, the Status column lists the open items. The task comment stays in the dashboard.
In the pasted table, select a record number to open it in Accela, as in the
dashboard. A program that pastes plain text only shows the numbers without links.
A message such as *Copied 18 permits* confirms the copy. It does not send it.

To print the work list, use **Ctrl+P**. Check the preview before printing or
saving a PDF. For the full record, open [Full Details](#full-details) instead.

## Save My Filters

![Saved filters](images/save-filters.png "Filters Saved confirms your starting view is stored.")

Choose your usual view, cards and reviewers, then select **Save My Filters**.
Next time, the dashboard opens with those choices in this profile.

- **Update Saved** means you changed a choice; select it to save the change.
- Search text is not saved. **Reset** clears the screen, not the saved view.
- To stop using a saved view, open **Support Details** and select
  **Clear Saved View**. Your personal notes are not removed.
- Your desktop dashboard and ordinary Edge may use different profiles.
- Inspections has its own **Save My Choices** and **Open The Dashboard Here**;
  see [Inspection routes](#inspection-routes).

## My Work And Team

This optional workspace shows review tasks and personal reminders. **Staff
acceptance of these tools is still deferred.** Follow your office's guidance;
Accela remains the official record. This is not a shared team chat or a list
of every issued permit and intake record.

![My Work & Team](images/my-work.png "Choose Your Name before using personal task queues.")

Select **My Work & Team** in the header, then choose **Your Name**. Check the
source summary: counts cover loaded review data only. “Not loaded yet” means
those data are missing from the counts. Main-list filters do not narrow this
workspace.

### My Work

| Queue | What it lists |
|---|---|
| Data Checks | Records with data to verify in Accela. |
| Needs My Action | Open tasks assigned to you that need your action. |
| Approaching / Past Warning | Your tasks at a warning age. |
| Ready For Handoff | Reported work ready for the next step. |
| Other Open Reviews | Other staff's open reviews on your or watched records. |
| Waiting On Applicant | Your tasks waiting for an applicant. |
| Follow-Ups / Watchlist | Records with your follow-up date or watch flag. |
| All Reported Work | All tasks reported for your chosen name. |

Use **Search Work** to find a task or person. **Record Display** changes between
reading cards and compact rows. **Reported as yours** means that the report
behind your task is not current: refresh the data, or check Accela, before you
act. **No open review tasks are reported** means that nobody has a review to do;
the record's own next step follows when there is one. **Copy Coordination Summary** copies text you
can paste into an email; it does not notify a coworker. **Full Details** opens
the same window as in the permit lists.

### Personal tracking: watch, follow-up, notes

Use **Watch**, a follow-up date, a personal note or **My Work In Progress** on
a record. Select **Save** to keep your changes. These do not change Accela or
another staff member's view.

> **Important:** These items stay in this dashboard profile on this computer.
> Anyone using the same profile may see them. Keep official notes in Accela.
> Use **Export Personal Backup**
> to save a copy and **Restore Personal Backup** to recover it. Clearing browser
> data or changing profiles can make your notes unavailable. With two dashboard
> windows open, **Reload Saved Tracking** picks up what the other one saved.

### Changes

Changes compares successful loads. The first load sets a starting point.
**Acknowledge** means you have read an entry; it does not finish a task in
Accela. “No longer reported” does not prove completion. Check Accela.

### Team Workload

![Team Workload](images/team-workload.png "Task counts by staff and task type, from loaded data.")

Select a count to see the tasks behind it. Counts reflect the loaded data,
not staff productivity or a live record of what someone is doing right now.

### Data Checks

Its check types are **Reviewer / Assignment** (missing staff), **Missing
Dates**, **Unrecognized / Missing Status** and **Workflow Completion Flags**
(Site Plan flags that disagree with the status). These are prompts to check
Accela, not proof that its data are wrong.

## Metrics

![The Metrics panel](images/metrics.png "Metrics for the current view.")

Select **Metrics** for counts across the current view, including records hidden
by your main-list search or filters. The contents depend on the view:

- Review counts, overdue work and counts by reviewer. Select a count to see
  the records behind it.
- Other work still holding a permit after this review is complete.
- **Review History**, which loads when needed. Read the notes under each
  figure for what it counts.
- Intake history counts all open Intake records before the dashboard removes
  records in other review views. Totals can be higher than the queue counts.
  This computer saves the history. Missing days mean no count was saved.

Select **Metrics** again to close it. When a count's list is open, **Esc**
closes that list. For a list matching your
filters, use [Copy List](#copy-list).

## Display settings

![Display settings](images/display-menu.png "Change row spacing or theme.")

Open **More** at the right of the header. **Compact** fits more rows.
**Comfortable** gives each row more space. The sun/moon button changes theme.
These choices stay in this profile.

![The dark theme](images/dark-theme.png "The same work list in the dark theme.")

### Keyboard shortcuts

| Key | In the dashboard |
|---|---|
| Tab / Shift+Tab | Move forward/back through controls and links. |
| Enter or Space | Use the focused button. |
| Esc | Close an open menu or detail window. |
| Ctrl+plus / Ctrl+minus | Make the display larger/smaller where browser zoom is supported. |
| Ctrl+P | Open print preview. |

For this manual, **/** reaches search, **Esc** clears search, **Alt+Left Arrow**
returns to the last section, and **Contents** opens the menu. Select a picture
to enlarge it; use **Close picture** or **Esc** to close it.

## Refreshing data and report status

Most data comes straight from the database. Some views can use a report-server
backup or a downloaded file. The app may call these sources “reports.”
A load time is when the dashboard read the data, not when someone last changed
the record in Accela.

Select **Refresh Data** to update the data needed by your views. Your search
and filters stay on. Large or separate views load when you open them. For
example, Issued Permits refreshes while open, or loads again when you return
to it after a refresh elsewhere.

To check one report, select **Refresh One Source** beside the status
badges. Choose the report. You can keep reading while it loads. After a
few seconds, the page shows how long the wait has been. A report may
also need to load a missing report it relies on. Check the other badges
before acting. Use **Refresh Data** to update the reports for your current work.
If you opened an XML file, refreshing its source replaces it with server
data when the request succeeds.

![Report status badges](images/source-unavailable.png "Historic and Issuance show Unavailable. The other views still work.")

| Message | Meaning and next step |
|---|---|
| Loading / Refreshing | Wait for the request to finish. Avoid repeated clicks. Numbers not known yet show **…**. |
| Unavailable | No usable data from that source. Check the network/VPN, then retry. |
| Refresh failed | The latest refresh failed, so you see the earlier copy. Retry and confirm urgent work in Accela. |
| Not refreshed recently | The data loaded more than 4 hours ago (for example, the window stayed open overnight). Select **Refresh Data**. |
| Downloaded file | A saved file, not a live read. Its age may be unknown. |
| Source age unknown | The app cannot confirm freshness. Check the source and Accela. |

Source notices may be hidden when all needed data loaded normally.
Hover over a badge or open [Support Details](#support-details) for load times.
One failed source does not stop all other views. A number that needs a missing
source shows **–** instead of zero. That is not proof of no work.

## When the dashboard cannot load

![The recovery screen](images/load-failure.png "The app explains a failed load and offers recovery choices.")

1. Check the City network or VPN. Select **Try Automatic Fetch Again**, or
   **Refresh Data** if the list is visible.
2. Open **Why is this failing?** for the stated cause.
3. If other views loaded, use them while the failed source is checked.
4. Use [Report A Problem](#report-a-problem) if you still cannot load the data.

If you need a saved report, open **Support Details → Load XML Reports**, or use
the recovery screen's report link. Save the report as XML, then choose or drop
that file as directed. This fallback covers supported reports only; it cannot
supply every database-only view. A downloaded file is not current live data.

**Clear Saved Preferences** clears your saved view and list filters. It does
not repair a database connection or erase personal notes. If a refresh fails
after a good load, the earlier data can stay on screen with a warning.

## Report A Problem and Support Details

### Support Details

Open **Support Details** at the bottom of the page. It shows the app version,
source states, load times and timing information. It also contains **Load XML
reports**, **Accela Link Module** and **Clear Saved View**.

![Support Details](images/support-details.png "Use load states and version details when asking for help.")

For a blank Accela window, see [Accela link help](#accela-opens-blank-or-shows-the-wrong-record).
For stored filters, see [Save My Filters](#save-my-filters).

### Report A Problem

![Report A Problem](images/report-problem.png "Choose the kind of report, answer the questions, review the draft, then create an email.")

Use it for problems and for ideas. If something would make your work easier
(a view, a filter, a column, a total, an email), choose **An idea or a request
for something new** and say what it is for.

1. Open **More** and select **Report A Problem**, or use the recovery screen. Close
   **Full Details** first; the permit you last opened there is filled in for you.
2. Choose **What kind of report is this?** The questions below change to
   match: what you were trying to do, what you expected, and what happened
   (for an idea: what would help, and how you do it today).
3. Choose how often it happens and how much it affects your work. Copy any
   message on the screen word for word.
4. Check **Permit or record number**. Clear it if the problem is not about
   one permit. Leave **Include my search text and the staff names I filtered
   by** ticked unless you would rather not send them.
5. Read **What Will Be Sent**. **Create Email** opens a draft; **Copy Text**
   copies it. To add a picture, press **Windows+Shift+S**, drag over the area,
   then paste it into the email with **Ctrl+V**.
6. Check the recipient and send the draft yourself.

The report adds, on its own: where you were, what you had chosen (search,
cards, queue, filters, the count shown; on Inspections the day, inspectors and
display choices), what you clicked in the last few minutes (the names of the
buttons and lists, never what is in a permit row), any notes about incomplete
information, how each report loaded or failed, how this computer runs the
dashboard, the dashboard program's recent warnings, and counts of which views
and buttons are used on this computer. It never includes contact details,
addresses from the list or file paths. Leave contact details and sign-in
information out of your own answers. See [Who receives it](#who-receives-the-report).

If a report the open view needs could not be loaded, the connection checks
start on their own; you can keep writing while they run.

### About the connection checks

Checks can take up to three minutes. Their results are added to the draft.

| Result | What to do |
|---|---|
| Everything checked works | Add what you saw; a working connection does not prove every record is correct. |
| Something the dashboard needs failed | Include the result for support. |
| A backup source is unavailable | Current database data may still be usable; the notice concerns a backup. |
| Earlier result, from a run … ago | A recent check is being reused and labelled with its age. |
| Already running for another window | Wait, then try the button again. |
| Taking too long | The app stops waiting after three minutes. Checks keep running; try again later for the result. |

The checks also add information lines (for example about the Inspections
section and the database query processes). They help support and never change
the result.

### Who receives the report

The **To:** line shows your office's support address. If it is missing, the
draft has a blank recipient; ask your supervisor which address to use.
If the address is wrong, tell the person who manages dashboard updates.
You can add your supervisor in Outlook. Nothing is sent until you select Send.
See [Email help](#an-email-draft-is-blank-or-does-not-open) if no draft opens.

## Frequently asked questions

### I changed something in Accela. Why doesn't it show?

Select [Refresh Data](#refreshing-data-and-report-status). Check the affected
source's load time. Some backup reports update on a schedule. If the record
still differs, report the view and source state to support.

### Clicking Refresh quickly gave me the same data.

The server can reuse a recent answer for about 20 seconds. Wait briefly, then
refresh again. Your current filters may also hide the record you expect.

### A permit I expected is missing.

Check the view, queue, selected cards, filters and search. Use
[Reset](#reset) to clear them. Then check source warnings and coverage:
Site Plan covers one year by opening date in the database; Issued Permits covers twenty years by issue date;
Historic leaves out finished-only work. Online Permits leaves out permits
worked from Building Code, Zoning and Sign/Letter. A permit at issuance whose
reviews are all Not Required, or that has none, is in Online Permits. Search is not a search of all Accela records.

### Accela opens blank or shows the wrong record.

1. Save any work in Accela before closing its tabs.
2. In the dashboard, open **Support Details → Accela Link Module**.
3. **Permitting** is the default for these permits. Keep another module if
   your support contact has confirmed it for your account.
4. Select **Apply And Reload**. Test one record, open its Workflow, then try
   a second record and the first again.
5. Check the permit number in Accela before acting. If the issue remains,
   [report the problem](#report-a-problem) and say whether it followed a
   Workflow visit. Do not send browser cookies or page source.

The setting is saved in this dashboard profile and does not change Accela
permissions. An ordinary Edge window can have a different setting.

### An email draft is blank or does not open.

Check Outlook and Downloads before trying again. When this computer cannot open
the formatted draft, the dashboard opens a plain one instead, with full web
addresses. Use **Ctrl+V** only when the dashboard says the message is copied,
and check that the last line is there. If a draft opens read-only, ask support
to check which app opens email files. The dashboard never sends mail.

### Why is a staff name missing or spelled differently?

A missing name means the source did not report one. “Last Action By” names
are not always the current assignee. The app also joins known name variants.
If a display name is wrong, tell support; verify ownership in Accela.

### My notes or saved filters are gone.

Check that you are in the same browser and dashboard profile on the same
computer. If browser data was cleared, use your exported backup to
[restore personal tracking](#personal-tracking-watch-follow-up-notes).
Saved filters can be set again with [Save My Filters](#save-my-filters).

### Can a coworker see my personal notes?

The app does not share them. They stay in this profile on this computer;
someone using the same profile may see them. Use Accela for official notes.

### The dashboard window did not open.

Read any start-up message and follow its steps. Close an earlier dashboard
window if asked, then open the shortcut again. If it still fails, tell support
what the message said and whether you are on the City network or VPN.

## Glossary

| Term | Meaning |
|---|---|
| Section | Action Center, Building Code Review or Site Plan Review, chosen at the top left. |
| View | A tab, such as Zoning or Online Permits. |
| Queue | A list chosen by a work rule, such as Needs Inspection. |
| Status card | A count by stage that also filters the list. |
| Business days | Weekdays, excluding City holidays. |
| Calendar days | Every day, including weekends and holidays. |
| Source / report | One set of data the app reads from the database, a report server or a supported saved file. |
| Load time | When the app read the data, not when a record last changed. |
| Badge | A small label for a source state or record fact. |
| Assignee / status actor | The person assigned the work / the person who last changed a status. They may differ. |
| Full Details | More facts, tasks and contacts for one record. |
| Personal tracking | Local watch flags, follow-ups and notes; not shared with the team. |
| Profile | The saved choices for this app or browser on this computer. |
| Trial | A feature whose real data or staff use is still being checked. |

## Index

Every topic in this manual, A to Z. Select a topic to go to it.

**A**

- [Accela change not shown](#i-changed-something-in-accela-why-doesn-t-it-show)
- [Accela, blank page or wrong record](#accela-opens-blank-or-shows-the-wrong-record)
- [Accela, link module](#support-details)
- [Accela, opening a record](#reading-a-permit-row)
- [Acknowledge (Changes)](#changes)
- [Age colours (yellow and red)](#age-colours-how-long-a-permit-has-waited)
- [At Permit Issuance](#building-code-and-zoning)

**B**

- [Backup of personal tracking](#personal-tracking-watch-follow-up-notes)
- [Badges (report status)](#refreshing-data-and-report-status)
- [Building Code view](#building-code-and-zoning)
- [Building Plan Approved Here](#building-plan-approved-here)
- [Business days](#age-colours-how-long-a-permit-has-waited)

**C**

- [Changes](#changes)
- [Clear Saved View](#support-details)
- [Closing the dashboard](#opening-and-closing-the-dashboard)
- [Connection checks](#about-the-connection-checks)
- [Contact panel](#the-contact-panel-and-email-templates)
- [Copy List](#copy-list)
- [Copy Permit Number](#copying-the-permit-number)
- [Count line](#the-count-line-and-longer-lists)

**D**

- [Daily routine](#a-simple-daily-routine)
- [Dark theme](#display-settings)
- [Data Checks](#data-checks)
- [Display settings](#display-settings)
- [District Or Landmark filter](#historic)

**E**

- [Email draft blank or not opening](#an-email-draft-is-blank-or-does-not-open)
- [Email templates](#sending-an-email-from-a-template)
- [Error screen](#when-the-dashboard-cannot-load)

**F**

- [Filter bar](#finding-the-permits-you-need)
- [Filters](#filters)
- [Follow-Ups](#personal-tracking-watch-follow-up-notes)
- [Frequently asked questions](#frequently-asked-questions)
- [Full Details](#full-details)

**G**

- [Getting started](#getting-started)
- [Glossary](#glossary)

**H**

- [Header buttons](#header-buttons)
- [Historic view](#historic)

**I**

- [Issued Permits view](#issued-permits)

**K**

- [Keyboard shortcuts](#keyboard-shortcuts)

**L**

- [LM Ready To Advance](#lm-ready-to-advance)
- [Load XML Reports](#support-details)
- [Loaded time](#when-the-data-was-loaded)

**M**

- [Manual button](#header-buttons)
- [Metrics](#metrics)
- [Missing permit](#a-permit-i-expected-is-missing)
- [My Review Queue](#the-queue-list)
- [My Work And Team](#my-work-and-team)
- [My Work queues](#my-work)

**N**

- [Needs Attention (inspections)](#inspection-routes)
- [Needs Review breakdown](#building-code-and-zoning)
- [Notes and saved filters lost](#my-notes-or-saved-filters-are-gone)

**O**

- [One Agency Remaining](#one-agency-remaining)
- [Online Permits view](#online-permits)
- [Opening the dashboard](#opening-and-closing-the-dashboard)
- [Overdue](#age-colours-how-long-a-permit-has-waited)

**P**

- [Personal notes, privacy](#can-a-coworker-see-my-personal-notes)
- [Problems, reporting and support](#report-a-problem-and-support-details)

**Q**

- [Queue list](#the-queue-list)

**R**

- [Ready To Issue](#online-permits)
- [Refresh Data](#refreshing-data-and-report-status)
- [Refresh gave the same data](#clicking-refresh-quickly-gave-me-the-same-data)
- [Report A Problem](#report-a-problem)
- [Reset](#reset)
- [Review History](#metrics)

**S**

- [Save My Filters](#save-my-filters)
- [Screen at a glance](#the-screen-at-a-glance)
- [Search](#search)
- [Sections and views](#sections-and-views)
- [Show More / Show All](#the-count-line-and-longer-lists)
- [Sign/Letter view](#sign-letter)
- [Site Plan Review](#site-plan-review)
- [Staff names](#why-is-a-staff-name-missing-or-spelled-differently)
- [Start-up problems](#the-dashboard-window-did-not-open)
- [Status cards](#status-cards)
- [Support contact](#who-receives-the-report)
- [Support Details](#support-details)

**T**

- [Team Workload](#team-workload)
- [Today's Inspections (Full Details)](#full-details)

**U**

- [Updates](#updates)

**W**

- [Watchlist](#personal-tracking-watch-follow-up-notes)
- [What the dashboard is](#what-the-dashboard-is)

**Z**

- [Zoning view](#building-code-and-zoning)
