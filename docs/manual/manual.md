# Permit Review Dashboard: Staff User Manual

This manual is for Building Inspection staff who already know the permit
review process and Accela, but are new to the Permit Review Dashboard. It
explains what each part of the screen does and how to use it in a normal day.

Every picture in this manual uses made-up sample data (sample addresses such
as "100 SAMPLE ST", fake contractors at example.com and 555 phone numbers).
Your screen shows real permits, but it looks and works the same way.

> **Tip:** Type a word in the **Search the manual** box at the top left to find
> every section that mentions it, for example *email*, *overdue* or *Historic*.
> Press **/** on your keyboard to jump to the search box.

## Getting started

### What the dashboard is

The dashboard is a read-only work list built from Accela data. It gathers the
permits that are waiting on someone (a reviewer, the applicant, the counter)
and shows them in one place, sorted and colour-coded by how long they have
waited, so you can see at a glance what needs attention.

- It **never changes anything in Accela.** To act on a permit, you open it in
  Accela from the dashboard and do the work there as usual.
- It runs on **your own computer**. Nobody else sees your filters, notes or
  settings.
- It reads the same data Accela reports use, with your own Windows sign-in.
  You need to be on the city network or VPN.

### Opening the dashboard

1. Double-click the **Permit Review Dashboard** shortcut on your desktop (or
   find it in the Start menu). You can pin it to the taskbar like any program.
2. The dashboard opens in its own window. After a few seconds the permit list
   appears.
3. To close the dashboard, close its window. That stops the program completely.

If someone gave you the dashboard for the first time, they will have run
**Install_Dashboard.bat** once to create the shortcut. You do not need
administrator rights for any of this.

### Updates happen by themselves

Each time you open the shortcut, the dashboard checks the shared update folder.
If a new version is there, it installs it in a few seconds and then opens. If
the folder cannot be reached (for example you are off the network) it simply
opens the version you already have. You never need to download or copy files.

> **Note:** If a message says an update arrived while a dashboard window was
> already open, close every dashboard window and open the shortcut again.

### When the data was loaded

Under the title, the header says when the data was loaded and how many permits
it holds, for example *Loaded December 10, 2026 at 9:20 AM CT · 34 permits*.
The data does not change by itself while the window is open: click
**Refresh data** to get the latest. See [Refreshing data](#refreshing-data-and-report-status).

## The screen at a glance

![The main screen with numbered callouts](images/overview.png "The main screen. The numbers match the list below.")

1. **Section switch.** *Building Code Review* (Building Code, Zoning, Sign,
   Historic, Online Permits and Issued permits) or *Site Plan Review*.
2. **Header buttons.** Refresh data, My work & team, Metrics, Save my filters
   and Display settings.
3. **View tabs.** Which list you are looking at. The selected tab is filled in.
4. **Search box.** Finds permits by number, address, description, reviewer or
   contact as you type.
5. **Status cards.** How many permits are at each stage. Click a card to show
   only those permits.
6. **Count and Copy list.** How many permits match your filters, and a link to
   copy the list for Excel or an email.
7. **Permit rows.** One row per permit, with the most recent stage date at the top.

The rest of this manual walks through each of these parts.

## Header buttons

![The header buttons](images/header.png "The buttons across the top of the dashboard.")

1. **Refresh data** reloads every report from Accela. Your filters and search
   stay as they are. See [Refreshing data](#refreshing-data-and-report-status).
2. **My work & team** opens your personal work list, recent changes, team
   workload and data checks. See [My work & team](#my-work-team).
3. **Metrics** opens counts for the current view: who is working on what, what
   is overdue and the review history. See [Metrics](#metrics).
4. **Save my filters** remembers the view and filters you have set, so the
   dashboard opens on them next time. See [Save my filters](#save-my-filters).
5. **Display settings** (the slider icon) switches between Compact and
   Comfortable rows and between the light and dark theme. See
   [Display settings](#display-settings).

## Sections and views

The dashboard has two **sections**, switched with the buttons at the top left:
**Building Code Review** and **Site Plan Review**. Each section has its own
**view tabs** below the header.

![The view tabs, Queue, search, Filters and Reset](images/filterbar.png "The filter bar: view tabs (1), Queue (2), search (3), Filters (4), Reset (5) and the status cards (6).")

| View | What it lists |
|---|---|
| Building Code | Permits with a Building Code (Plan) Review task in progress or waiting. |
| Zoning | Permits with a Zoning Review task, except sign permits. |
| Sign | Sign permits (ZON records). Signs are zoning reviews, so this view reads the Zoning Review task. |
| Historic | Permits with Landmarks / Historic Preservation review work, from the Historic report. |
| Online Permits | Online submittals from Intake to issuance: Intake, Needs Information, Ready To Issue and more. |
| Issued permits | Permits issued in the last three years and not yet closed, grouped into inspection and expiration queues. |
| Site Plan | (Site Plan Review section) Land use records and their open workflow tasks. |

The status cards change with the view, because each kind of work has its own
stages. The next sections describe each view.

### Building Code and Zoning

These two views list the same kind of permit from two sides: Building Code
shows the Plan Review task and Zoning shows the Zoning Review task. Each
permit's status cards are:

| Card | Meaning |
|---|---|
| In Line For Initial Review | Submitted, not yet picked up by a reviewer. |
| Needs Review | With a reviewer now: assigned, or revisions received and awaiting re-review. |
| Revisions Needed | Revisions requested; waiting on the applicant to send them back. |
| Approved – Zoning Review Due (Building Code) / Approved – Building Review Due (Zoning) | This review is approved; the permit is held by the other review or by payment. |
| At Permit Issuance | Both reviews are done and the permit is at Permit Issuance (Building Code view only). |

A permit listed in Building Code at Permit Issuance is worked from its
**At Permit Issuance** card there, so Online Permits leaves it out.

### Sign

![The Sign view](images/sign-view.png "The Sign view lists sign permits, which are zoning reviews.")

Sign permits are zoning reviews, so the Sign view uses the same stages as
Zoning. Sign permits are not counted twice: they appear under Sign, not Zoning.

### Historic

![The Historic view](images/view-historic.png "The Historic view, with its own report and district filter.")

The Historic view reads a separate report of Landmarks / Historic Preservation
review work. It lists unfinished Historic work only. Open **Filters** to narrow
the list by **District or landmark** (for example Mansion Hill, Third Lake
Ridge, Landmark, Adjacent to Landmark). The Historic view also has its own email
template, *Historic or Landmark Application Instructions*.

### Online Permits

![The Online Permits view at Ready To Issue](images/view-online-permits.png "Online Permits opens on Ready To Issue. The chips across the top switch between its queues.")

Online Permits is the counter's tab for online submittals, from Intake to
issuance. The chips under the view tabs switch between its queues, and each chip
shows how many records it holds:

| Chip | What it lists |
|---|---|
| Intake | Records with status *Online Submittal* at an open Intake task: new submissions to accept, or to ask for more information. |
| Needs Information | Records at Intake waiting on the applicant (Intake status *Add'l Info Req'd* or *Application Incomplete*, or record status *Additional Info Required*). |
| Ready To Issue | Permits at an active Permit Issuance task. |
| No review needed (trial) | Permits at Permit Issuance with no Plan or Zoning Review task, or with those tasks marked Not Required. |
| Left at Intake | Records that have moved on (In Process, Issued, Withdrawn...) but whose Intake task is still open. Close the task in Accela. |

![The Intake queue](images/view-online-intake.png "The Intake queue of Online Permits.")

In **Ready To Issue** the status cards sort the permits by what is still in the
way:

| Card | Meaning |
|---|---|
| Needs verification | At Permit Issuance, but something looks unpaid, not invoiced, held, still open or not reported. The row lists what. |
| Balance due | At Permit Issuance with a balance due and nothing else in the way. |
| Permit Ready To Issue | Balance $0, every fee invoiced, no holds and no other open tasks in current data. |

> **Important:** *Permit Ready To Issue* is based on the latest data the
> dashboard has. Always confirm in Accela before issuing a permit.

Queues marked *(trial)* are still being checked against Accela by staff. Tell
your support contact if one lists something it should not.

### Issued permits

![The Issued permits view](images/view-issued.png "Issued permits, with its six queues as cards.")

Issued permits lists permits issued in the last 1,097 days (three years) that
are not closed. It loads only when you open the tab, so the first open can take
a few seconds. The six cards across the top are its queues; click one to list
only those permits:

| Queue | What it lists |
|---|---|
| Needs Inspection | Issued more than 90 days ago with no completed inspection. |
| Needs Next Inspection | The last completed inspection was more than 45 days ago. |
| Failed Inspection Needs Follow-up | The last inspection failed more than 30 days ago and nothing has been scheduled since. |
| About To Expire | Issued 21 to 24 months ago. |
| Need Renewal Or Final Inspection | Issued more than 24 and up to 28 months ago. |
| Expired Close Permit | Issued more than 28 and up to 36 months ago. |

Each row shows a short inspection summary under the description (for example
*Last inspection 11/10/2026 (Failed, Rough Electrical)* or *Next scheduled
12/12/2026*). **Full details** for an issued permit leads with its completed
inspections and contacts.

### Site Plan Review

![The Site Plan view](images/view-site-plan.png "Site Plan Review lists land use records and their open tasks.")

Switch the section to **Site Plan Review** to see land use records (LNDUSE,
LNDMAP, LNDMAC and LNDSPR) and their open workflow tasks. Each row names the
open task under the staff name (for example *Planning Review* or *Zoning
Review*).

- **Open task type** narrows the list to records with an open task of one type.
- The **Queue** list adds **LM ready to advance**, for records whose Landmarks
  verification is ready to move on.
- Its cards: *In Line For Initial Review* (not started and not assigned),
  *Needs Review* (with City staff), *Revisions Needed* (waiting on the
  applicant) and *Has completed tasks*.
- Site Plan shows how long a task has waited, but has no formal deadline, so
  rows are not coloured as overdue.

## Reading a permit row

![The parts of a permit row](images/row-anatomy.png "One permit row. The numbers match the list below.")

1. **Permit number.** Click it to open the record in Accela (in your normal
   browser) and copy the number to the clipboard at the same time.
2. **Address.** Click it to copy the address.
3. **Contact (n).** Opens the contact panel: contractor, designer and other
   contacts, with phone numbers, email addresses and email templates. The
   number is how many contacts the record has.
4. **Full details.** Opens a window with everything the dashboard knows about
   the permit.
5. **Status.** The review status as Accela reports it (for example
   *Application In Line*, *Revision Received*, *Approved*), plus extra pills
   such as *Permit Issuance* when the permit has reached issuance, and the
   **balance due** in yellow (for example *$125.50*) when money is owed.
6. **Date and Days.** The date the current stage started and how many
   business days it has waited.

The **Description** column is the work description from Accela, and **Staff**
is the reviewer the task is assigned to (a dash means nobody is reported). A
grey line under a row adds a short note, such as the latest comment, a hold, or
an inspection summary.

### Copying the permit number

![Copy Permit Number](images/permit-link-menu.png "Hover over a permit number to see Copy Permit Number.")

Hover over a permit number to see **Copy Permit Number**, which copies the
number without opening Accela. The button briefly says *Copied!* to confirm.

### Age colours: how long a permit has waited

![Rows coloured by age](images/age-colors.png "A plain row, two yellow (warning) rows and two red (overdue) rows.")

**Days** counts business days: weekends and City holidays are left out. When
a permit has waited longer than expected for its stage, its row is marked:

- **Yellow** (a yellow stripe at the left and a yellow number): past the
  warning time.
- **Red**: past the overdue time. These are what the **Overdue** queue lists.

The limits depend on whose turn it is:

| Stage | Yellow after | Red after |
|---|---|---|
| In Line For Initial Review | 15 business days | 30 business days |
| Needs Review (with a reviewer) | 5 business days | 10 business days |
| Revisions Needed (waiting on the applicant) | 30 business days | 45 business days |
| Permit Ready To Issue | 60 business days | 120 business days |
| Approved, awaiting the other review | never | never |
| Anything else | 15 business days | 30 business days |

An approved review is never flagged, because the permit is waiting on someone
else and the finished work should not look late.

> **Note:** The dashboard re-counts the days at midnight, even if you leave the
> window open overnight.

## Finding the permits you need

### Status cards

![A status card selected](images/status-card-selected.png "Clicking Revisions Needed shows only permits waiting on the applicant.")

Each card shows how many permits in the current view are at that stage. Click a
card to show only those permits; click it again to show everything. You can
select more than one card at a time. Hover over a card to see what it means.

### The Queue list

The **Queue** list picks a ready-made subset of the current view:

| Queue | What it shows |
|---|---|
| All permits | Everything in the view. |
| My review queue | Tasks assigned to you. Choose your reviewer name in the box that appears. |
| Unassigned | Tasks with no reviewer reported. |
| Overdue | Tasks whose age is red. |
| Waiting on Applicant | Tasks where it is the applicant's turn (revisions requested, information needed). |
| LM ready to advance | (Site Plan only) Records whose Landmarks verification is ready to move on. |

In Online Permits and Issued permits the queues are the chips or cards at the
top instead of this list.

### Search

![Searching for garage](images/search.png "Typing in the search box filters the list as you type.")

Type in the search box to filter the list as you type. It matches the permit
number, address, description, reviewer and contact names. You can type part of
a permit number (for example *01202*) or part of a street name. Clear the box to
show everything again.

The search box is not saved with your filters; it is for quick lookups.

### Filters

![Filters open, with a reviewer selected](images/filters-open.png "Filters opened, showing only Casey Codes' permits. The active filter appears as a chip under the cards.")

Click **Filters** to show more choices for the current view:

- **Reviewer**: click one or more names to show only their permits.
- **District or landmark** (Historic view) or **Department** (Site Plan).

The **Filters** button shows how many filters are on. Each active filter also
appears as a chip under the cards (for example *Reviewer: Casey Codes ×*):
click the × on a chip to remove that one filter, or **Clear filters** to remove
them all.

### Reset

**Reset** returns to the Building Code view with every filter, card and search
cleared. Your saved filters are not changed.

### The count line

Above the list, the count line says how many permits match, for example
*3 of 18 permits shown*. If nothing matches, the list says so and offers a way
to reset the filters.

## The contact panel and email templates

![The contact panel](images/contact-panel.png "The contact panel: contacts, email checkboxes and the Email templates list.")

Click **Contact (n)** on a row to open the contact panel. It lists the record's
contractor, designer and other contacts with their business name, phone number
and email address.

### Sending an email from a template

1. In the contact panel, tick the email addresses to send to.
2. Open **Email templates ▾** and choose a template.
3. Click **Generate Template**. A new email opens in Outlook, addressed to the
   people you ticked, with the subject and the message filled in from the
   permit (address, permit number, balance and so on).
4. Read the draft, change anything you need, and send it from Outlook as usual.

If the message is too long for Windows to pass to Outlook directly, the
dashboard copies it to the clipboard first and tells you: click in the body of
the new email and press **Ctrl+V** to paste it.

The templates offered depend on the view:

| Template | Where it is offered |
|---|---|
| In Line For Review | Building Code, Zoning, Sign and the Online Permits intake queues. The office's approved acceptance email. |
| Additional Information Needed | Building Code, Zoning and Sign (shown greyed out until its wording is written). |
| Plans Approved | Building Code, Zoning and Sign (shown greyed out until its wording is written). |
| Issue Permit Reminder | Building Code, Zoning and Sign. |
| Historic or Landmark Application Instructions | Historic. |
| Blank email | Site Plan and the Online Permits intake queues: an empty email to the ticked contacts. |

> **Note:** The dashboard does not send anything itself and does not record
> that an email was sent. Keep your usual record in Accela.

## Full details

![The Full details window](images/full-details.png "Full details: actions at the top, the reviews table and the contacts.")

Click **Full details** on any row to open a window with everything the
dashboard knows about the permit:

- **Open in Accela**, **Copy Permit Number** and **Copy address** at the top.
- Key facts such as the intake (filed) date and balance.
- The **Reviews** table: one line per review task, with its status, who it is
  assigned to, the department, the status date, its age and the latest
  comment.
- **Contacts and email**, the same as the contact panel.
- For issued permits, the completed **Inspections** come first.

Close the window with its close button or the **Esc** key; the list stays
where you left it.

## Copy list

![The Copy list link](images/copy-list.png "Copy list copies every row that matches your filters.")

**Copy list** copies every permit that matches your current filters and search
as a table. Paste it into Excel (each column lands in its own column) or into an
Outlook email (it pastes as a table). A short message such as *Copied 18
permits* confirms it.

Typical uses: send a reviewer their overdue list, or paste the *Balance due*
permits into a spreadsheet.

## Save my filters

![Save my filters](images/save-filters.png "After saving, the button reads Filters saved.")

Set the dashboard up the way you usually work (a view, status cards, reviewers),
then click **Save my filters**. The button changes to **Filters saved**. Next
time you open the dashboard it starts on that view with those filters.

- If you change the filters later, the button reads **Update saved**; click it
  to save the new choice.
- The search box is never saved.
- Saved filters are stored on your computer only and never affect anyone else.
- **Reset** clears the screen but keeps what you saved.

## My work & team

**My work & team** in the header opens a workspace that covers every loaded
report at once (Building Code, Zoning, Historic, Site Plan, Online Permits),
regardless of the filters on the main list. Choose **Your name** first; the
dashboard remembers it.

![My work & team](images/my-work.png "My work & team with a name chosen and the Needs my action queue open.")

The yellow box at the top says which reports are loaded and when. Counts only
cover reports that have loaded; a report that is "Not loaded yet" is not
counted.

### My work

The buttons under **My work** are queues of your tasks:

| Queue | What it lists |
|---|---|
| Data checks | Records with missing or puzzling data to verify (see below). |
| Needs my action | Tasks assigned to you that are your turn. |
| Approaching / past warning | Your tasks that are yellow or red. |
| Ready for handoff | Records ready for the next step (Landmarks verification, permit issuance). |
| Other open reviews | Other people's open reviews on your records or watched records. |
| Waiting on applicant | Your tasks where it is the applicant's turn. |
| Follow-ups | Records you set a follow-up date on. |
| Watchlist | Records you are watching. |
| All reported work | Every task the reports show for you. |

Each record in a queue has **Copy coordination summary** (a plain summary of
the record's reviews to paste into an email or Teams message) and **Open full
details / Accela**. Use **Record display** to switch between *Reading cards*
and *Compact rows*, and **Search work** to find a record, address, task or
person.

### Personal tracking: watch, follow-up, notes

On any record in My work you can:

- **Watch** it, so it stays in your Watchlist.
- Set a **follow-up date**. Follow-ups through today are counted in the
  *personal follow-ups due* button.
- Write a **personal note**.
- Mark **My work in progress**.

Click **Save** on the form to keep these. They are **private to you and to this
computer**: coworkers cannot see them and they do not change Accela.

> **Important:** Personal tracking is stored in this computer's browser
> storage. It is not backed up and does not follow you to another computer.
> Keep official notes in Accela. Use **Export personal backup** now and then
> to save a copy, and **Restore personal backup** to bring it back.

### Changes

**Changes** lists what changed between one refresh and the next: new
assignments, new statuses, new tasks and handoffs. The first refresh on a
computer only sets the starting point. A task that disappears is shown as
*no longer reported*, which is not the same as completed. Click
**Acknowledge** on an entry (or acknowledge all) once you have seen it.

### Team workload

![Team workload](images/team-workload.png "Team workload: open tasks by staff member and task type.")

**Team workload** groups all open tasks by staff member and task type: how many
records, how many tasks are actionable, waiting or past warning, and the oldest
stage age in business days. Click any count to see exactly those tasks. These
are counts of tasks, not a measure of anyone's productivity.

### Data checks

**Data checks** lists records where the data looks incomplete, so someone can
verify it in Accela:

- **Reviewer / assignment**: actionable work with no reviewer reported.
- **Missing dates**: an open task has no status date, so its age cannot be
  counted.
- **Status**: a missing or unrecognised task status.
- **Completion flags**: Site Plan task flags that disagree with the status.

A data check is a request to look, not proof of a problem. The dashboard never
corrects data itself.

## Metrics

![The Metrics panel](images/metrics.png "Metrics for the Building Code view.")

**Metrics** shows numbers for the current view, counting every active permit in
it (even ones hidden by your search or filters):

- The tiles across the top: *Needs review*, *Unassigned*, *Overdue*,
  *Revisions needed*, *Building review done* and *Ready to issue*.
- **Who is working on what**: each reviewer's counts. Click a number to see
  those permits.
- **What is still holding** permits whose review here is complete (for
  example their Zoning status).
- **Review history**: decisions and waiting times over recent months, loaded
  the first time you open Metrics. The text under it explains how each figure
  is counted.

Click **Metrics** again (or press **Esc**) to close it.

## Display settings

![Display settings](images/display-menu.png "The Display settings menu.")

Click the slider icon at the right of the header:

- **Compact** fits more rows on the screen; **Comfortable** gives each row more
  room.
- The **sun / moon** button switches between the light and dark theme.

![The dark theme](images/dark-theme.png "The dashboard in the dark theme.")

Your choices are remembered on this computer. You can also use your normal
browser zoom (**Ctrl +** and **Ctrl −**) to make everything larger or smaller.

## Refreshing data and report status

The dashboard reads several reports: the active workflow (Building Code,
Zoning, Sign), Historic, Site Plan, Issuance, Online intake, Issued permits and
the current assignments. Click **Refresh data** to reload them; your filters
and search stay as they are.

When every report loaded normally, there is nothing extra on the screen. If a
report has a problem, a badge appears above the list:

![Report status badges](images/source-unavailable.png "Two reports could not be loaded. The rest of the dashboard still works.")

| Badge | Meaning | What to do |
|---|---|---|
| Unavailable | That report could not be loaded at all. Views that need it are empty or incomplete. | Click **Refresh data**. Check your network or VPN. |
| Not refreshed recently / stale | The last refresh failed, so you are seeing an older copy. | Click **Refresh data** to retry. |
| Downloaded copy | You loaded a saved XML file. It does not update by itself. | Refresh when the report server is reachable. |

Hover over a badge to see exactly when that report was loaded and which views
use it. One report failing does not stop the others: everything that did load
keeps working.

## When the dashboard cannot load

![The could not download screen](images/load-failure.png "If the main report cannot be loaded, the dashboard explains why and offers ways forward.")

If the main report cannot be loaded (for example you are off the network), the
dashboard shows a recovery screen:

1. Check that you are on the city network or VPN, then click **Try automatic
   fetch again**.
2. **Why is this failing?** explains the error in plain words.
3. If you need the data right now, download the report yourself: click
   **Open the permit report** (and the Historic or Site Plan report if needed),
   save the XML file, then drop it on the box or click **choose a file**.
4. **Report a problem** sends the details to your support contact (see
   below).
5. **Clear saved preferences** resets your saved filters and settings if they
   seem to be causing trouble.

If a refresh fails after the dashboard has already loaded once, the last good
data stays on screen with a notice, so you can keep working.

## Report a problem and Support details

### Support details

At the very bottom of the page, **Support details** shows the dashboard
version, when each report loaded and how many rows it had. It contains no
permit or contact information.

![Support details](images/support-details.png "Support details at the bottom of the page.")

### Report a problem

![Report a problem](images/report-problem.png "Report a problem: describe what happened, then create the email.")

1. Open **Support details** and click **Report a problem** (it is also on the
   recovery screen).
2. Describe what happened and what you were doing. Leave out permit numbers,
   names and contact details.
3. Optionally click **Run connection checks** to add a quick check of each
   report connection (see [About the connection checks](#about-the-connection-checks)).
4. Click **Create email**. An email to your support contact opens in Outlook
   with your description and the technical details (see
   [Who receives the report](#who-receives-the-report)). Check it and send it.
   (Or click **Copy text** to paste it somewhere else.)

The automatic details leave out permit records and file paths.

### About the connection checks

The checks usually finish in under a minute. What the messages mean:

- **Checks finished: everything checked works** (or *something the
  dashboard needs failed*): the result is added to the report.
- **works; a backup source is unavailable**: your computer reads that report
  from the database and keeps the report server only as a backup. The backup
  is down, but you don't need it right now. It is still mentioned in the report.
- **Earlier result, from a run 4 minutes ago**: the checks ran recently, so
  that result is reused instead of running them again.
- **The checks are already running for another window**: wait a minute and
  click **Run connection checks** again.
- **The checks are taking too long**: after 3 minutes the dashboard stops
  waiting. The checks carry on in the background; click the button again in a
  few minutes to get their result.

You can always send the report without the checks.

### Who receives the report

The recipient of every report is your office's dashboard support contact, set once for
everyone. You never choose or type the address yourself unless it is missing.

- Above the preview, the **To:** line shows where the email will go, for
  example *To: dashboard-support@example.com*. The same address is filled in
  when the Outlook draft opens.
- If the line instead says *No support address is set on this computer*, the
  draft opens with an empty **To** box. Type your support contact's address
  into it before sending. If you don't know who that is, ask your supervisor.
- You can add other people (for example your supervisor) in Outlook before
  sending, like any email.
- Nothing is sent until you click **Send** in Outlook. Closing the draft
  without sending sends nothing.

> **Note:** The address is part of the dashboard's settings, which the person
> who publishes dashboard updates looks after (the `support_email` setting in
> `launcher_settings.ini`). If the address is wrong or missing for everyone,
> tell them rather than changing your own copy; the next update would bring the
> office setting back.

## Frequently asked questions

### I changed something in Accela. Why doesn't the dashboard show it?

The dashboard shows data as of the last load. Click **Refresh data**. Some
reports are copies that are updated on a schedule, so a very recent change can
take a little while to appear.

### Clicking Refresh twice quickly gave me the same data.

The dashboard keeps each answer for about 20 seconds so repeated clicks don't
overload the report server. Wait a moment and refresh again.

### A permit I expected is missing.

Check, in order: the **view tab** (Sign permits are under Sign, not Zoning);
the **status cards** (a selected card hides the others); the **Queue** list;
active **filter chips**; and the **search box**. Click **Reset** to clear
everything. Inactive permits and finished reviews are not listed.

### Why does my reviewer name appear twice, or spelled differently?

The dashboard joins different spellings of one person into a single display
name. If it gets one wrong, tell your support contact; the display names can be
set for everyone.

### My notes and follow-ups are gone.

Personal tracking lives in this computer's browser storage. A different
computer, a cleared browser, or a reinstall can lose it. Use **Restore personal
backup** with your last exported backup.

### Can a coworker see my notes or saved filters?

No. Everything you save (filters, theme, notes, watch list) stays on your own
computer.

### Does the dashboard change anything in Accela?

No. It only reads. Every action (assigning, approving, issuing, closing tasks)
is done in Accela.

### The dashboard window did not open, or a message appeared at start-up.

Read the message; it says what to do. If another copy is already running, close
it first. If nothing happens at all, contact your support contact and mention
the file `launcher_error.log` in `%LOCALAPPDATA%\PermitDashboard\logs`.

## Glossary

| Term | Meaning |
|---|---|
| Section | Building Code Review or Site Plan Review, switched at the top left. |
| View | One tab of a section, such as Zoning or Online Permits. |
| Queue | A ready-made subset of a view, from the Queue list or the queue chips and cards. |
| Status card | A box showing how many permits are at one stage; click to filter. |
| Business days | Weekdays that are not City holidays. Ages are counted in business days. |
| Warning (yellow) / Overdue (red) | The row has waited longer than expected for its stage. |
| Report | One of the Accela data sources the dashboard reads (active workflow, Historic, Site Plan and so on). |
| Badge | A notice above the list that a report is unavailable, old or a downloaded copy. |
| Full details | The window with everything known about one permit. |
| Copy list | Copies the matching rows as a table. |
| Personal tracking | Your private watch list, follow-ups and notes, kept on this computer. |
| Trial | A queue still being checked against Accela by staff. |
