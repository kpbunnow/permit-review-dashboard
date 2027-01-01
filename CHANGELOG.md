# Changelog

## 8.04

- **Issued Permits leaves out Withdrawn and Revoked permits**, also when Accela has no closed date for them. That is about 206 permits, and none of them has an inspection to come. Expired permits stay, because they may still need to be renewed or closed. The queues, contacts and inspection details of Issued Permits follow the same list. No other list changes. In the Action Center, what changed since your last check starts again once for Issued Permits and its queues.

## 8.03

Site Plan Review only.

- **Waiting On Applicant.** A record in LM Agency Verification now says Waiting On Applicant when every open agency waits for the applicant and nobody at the City has other open work on it. It is counted under Revisions Needed. Before, it said Ready To Review and looked like work for the City. Accela's own status stays in Full Details.
- **LM Ready To Advance counts only agencies that were asked.** Accela lists about 20 agencies on every record. Those it never activated, with no status, are no longer counted, so a record can be ready, or have one agency remaining, when the others are done. Full Details says how many are left out. An inactive agency that has a status, a comment or a person who acted on it is still listed in Check LM Workflow.
- **Electrical Review and Signing And Marking** are part of Traffic Engineering's own review. Left open with nobody assigned, they are no longer listed or counted as work of their own; Full Details names them. With a person assigned, or as a record's only open task, they are shown as before.
- The last check of the Site Plan list in the Action Center starts again once.

## 8.02

- **My Work no longer tells you to act on old information.** When the report behind your own task is old, failed to refresh, is incomplete or was opened from a file, the sentence for you now reads Reported as yours, with Refresh Data, or check Accela, and names the report. Before, it could still say Your next action. This is in My Work & Team (cards and compact rows) and in Full Details, also under Reported Team Reviews.
- Each task is judged by its own reports: an old Historic report does not take away your Zoning work, and the other way around. A Zoning Letter is judged by Assignments, the only list that has it, also in its Next Step and in the Action Center; before, it was judged by Active Workflow, which never lists it. The Action Center also notices at once when only Assignments fails to refresh or grows old.
- **Ready for LM verification** from an old Site Plan copy stays listed as reported and says to refresh first, also in Copy Coordination Summary. Two records under one number say Check record identity there too.
- **A record with no open review says so.** Under Reported Team Reviews and in My Work & Team it now says No open review tasks are reported, with the record's own next step, such as Check the LM workflow in Accela. Before, it asked you to review the reported open tasks when there were none.
- No list, count, status, date, assignment or rule changed.

## 8.01

- Nothing staff see changes. Unused code is removed, and one test of a listed word serves Online Permits and Certificates of Occupancy.

## 8.00

- **Full Details and the Action Center now always give the same next step.** An issued permit that needs inspection work shows its next step wherever you open it: My Work, Inspections, Issued Permits or another list. Before, Full Details showed it only from that permit's own queue.
- **Old data is not advised on.** When a report is old, was opened from a file or could not be refreshed, Next Step in Full Details says Refresh Data, or check Accela, as the Action Center already did. What the loaded copy says stays below it. Before, it could still say Confirm in Accela before issuing.
- A person that is not reported reads Not Reported in Full Details, as in the Action Center.
- **Two records under one number:** Next Step says Check record identity and why, on certificates and issued permits too.
- No list, count, status, date or rule changed.

## 7.99

- **An empty list from an old copy says so.** When the copy of a report is old or incomplete, an empty list now says that some permits may be missing, also when nothing else is loaded and after you choose a filter or a Site Plan queue. Before, it could say that there are none. Contacts that did not load never cause this.
- No list, count, status, date or rule changed.

## 7.98

- **Full Details says the next step** for a permit in one of the Issued Permits queues, such as Follow up: no inspection yet, and for a Site Plan record, such as Wait for the agencies or Check the LM workflow in Accela. They are the words of the Action Center. A Site Plan task beside LM Agency Verification also shows who it is assigned to.
- **Unassigned** is now the one wording for work that nobody has. The hover text and Full Details said Not Yet Assigned. A search for the old words still finds it.
- **Certificate Of Occupancy.** In Full Details the Fire row of the sign-offs shows the permit number where the fire inspection is recorded: the building permit itself, as a workflow task.
- A list that is empty without any filter says so, and no longer asks you to reset the filters.
- No list, count, status, date or rule changed.

## 7.97

- **Rows skipped.** The number of skipped rows beside the count is now always that of the open list. Before, after changing lists in one section, such as from Issued Permits to Building Code, it could stay at the number of the list before, or be missing, until the next refresh. No permit, count or status was wrong.

## 7.96

- **Count These Lists From Now counts only the lists it names.** Under Changed, the page now names apart the lists that can be counted from now and those that are not compared for another reason. The button is there only with My Last Check. Before, it could also start a list that was not named while The Load Before was chosen, and a payment not yet seen was lost.
- If new data arrives, or another window or computer changes the last check, while you wait for it, nothing is started again and the page asks you to look again. Undo and Mark As Seen work the same way.

## 7.95

- **Mark As Seen marks only what you see.** If another window of the dashboard took a mark back a moment before, that record now stays listed, and the page says so. If new data arrives while you mark, nothing is marked and you are asked to look again. A balance or a person that was not reported when you marked still shows when it is known.
- **Undo** also works after your last check was joined with that of another computer.
- **One last check on every computer** (still off until the office names a folder). When two computers started from different points, a record shows what changed since either one. Before, a payment could be lost beside a later hold. The shared file accepts only record numbers and codes in a fixed form, and the folder is checked each time it is used.
- After an update an older window can no longer clear what a newer one keeps. The comparison under Changed starts again once with this version, and the page says so.

## 7.94

- **Your last check on any computer.** What you mark as seen under Changed in the Action Center can follow you to another computer. It is off until the office names a shared folder for it (`last_check_folder` in the settings, [setup](docs/DESKTOP_APP.md#one-last-check-on-every-computer-794)). Until then each computer keeps its own, as before.
- Each person has their own: nobody's mark hides a change from somebody else. If the folder cannot be reached, the page says so and uses the copy on the computer.

## 7.93

- **Zoning-only permits at issuance.** A permit at Permit Issuance that is listed in Zoning and not in Building Code is now checked in the Action Center as Online Permits checks it: Ready To Issue, Balance Due, Needs Professional, Waiting On Building Permit or what to verify. Zoning still has no At Permit Issuance card.
- **Overdue applicants.** When revisions or information asked of an applicant are past the Overdue limit, the Action Center puts the permit under Needs Attention with Follow up with the applicant. Full Details says the same. Before the limit it still waits for the applicant. The limits did not change.
- **Certificates belong to the clerical staff.** The Action Center shows Clerical Staff for every certificate, in place of Not Available. Choose Clerical Staff as the name under Assigned To Me to see them together.
- **Online Permits.** An empty My Review Queue also counts permits whose record is in doubt.
- The comparison under Changed starts again once for the review lists and the intake lists of Online Permits, because their checks changed.

## 7.92

- **Action Center: who has the work.** Your own work, Unassigned and My Review Queue now follow the assignment in Accela only. Before, the last person who acted could be shown as the reviewer when no assignment was reported. If the data does not say who has a review, it reads Not Reported and is listed under Staff, Assignment Not Reported. The reviewer table in Metrics counts it as Unassigned / not reported. When My Review Queue or Unassigned is chosen, the filter above the list says for how many permits the assignment is not reported, and an empty list says why.
- **Records in doubt.** If two reports disagree about which Accela record a number is, every list now says Check record identity and nothing else for it. The record stays in the list.
- **Old data.** A report that is old or failed no longer gives a second reason beside the notice to refresh. Work from the other reports stays.
- **Missing data is named first.** The notice stands above the Daily Briefing and also names a report that only adds to a list, such as Assignments. Cards do not show 0 while a list is loading. "Nothing is late" is said only when every list is there.
- **Changed.** Marks made in two windows no longer undo each other. A list that is suddenly empty, much longer, or full of other records is not compared until you say so. A permit that became ready and was paid is counted under both. A review whose assignment was removed shows as No Longer Assigned. Your last check starts again once with this version.
- **Clearer words.** My Work in the Action Center is now Assigned To Me, so it is not mistaken for My Work & Team. Hover a number of days to see what it counts from. Record Progress in Full Details says which reports it comes from, when they were loaded, and which are not current. Work that waits for somebody else and is near or past a limit has its own number in the Daily Briefing.

## 7.91

- **What changed.** The Action Center has a Changed card: what became ready, can move again, was approved, paid, assigned, newly held, is new in a list or left one since your last check. A change stays there until you select Mark As Seen, also after a refresh or a restart, for up to 90 days. You can also compare with the load before. If a report fails or is old, its list is not compared, and the page says so. Issued Permits is not compared.
- **Daily Briefing.** One line on top of the Action Center with the numbers worth a look: near or past a limit, ready, to check, and what changed. Each opens its records. Choose which numbers you want, or hide it until tomorrow.
- **On this computer only.** The comparison keeps record numbers, status words and a short code for each person. It keeps no full names, addresses, contacts, comments or amounts.

## 7.90

- **Action Center: every list.** It now covers Building Code, Zoning, Sign/Letter, Historic, Site Plan and Certificate Of Occupancy as well as Online Permits. Issued Permits is added with Load Issued Permits, because it takes longer to load. Work past its limit comes first. Site Plan readiness is unchanged.
- **Full Details.** The first line now also gives the next step for work that is ours. Record Progress shows what is done, what is open and what comes next, with the reasons at Permit Issuance and for a certificate. Related Records lists the building permits linked in Accela and, on a building permit, the Site Plan records at the same location, marked as not linked.
- **One next step everywhere.** A permit with several things in the way names what comes first: the building permit, then the professional. Before, Full Details said Check All Blockers. The status and the full list of reasons are as they were.

## 7.89

- **Action Center (new section).** One list of what to do next: what needs staff, what is ready, and what waits for somebody else. Each record shows its next action, the reason, the staff member and its age, and opens in Full Details or in its own list. Choose My Work or All Work. It starts with Online Permits; the other lists follow. It uses the rules the lists already have and says which data is missing or old.
- **Your opening page is unchanged.** Tick Open The Dashboard Here in the Action Center if you want to start there.

## 7.88

- **Online Permits.** When you change the Intake queue, your reviewer choices stay selected. If no records match, clear the reviewer filter to see the whole queue.
- **Search.** When a search has no matches, the page stops suggesting All Views as soon as you select it.

## 7.87

- **Needs Professional.** A building permit at issuance with no licensed professional on its Accela record is no longer Ready To Issue. It has its own card in Online Permits, At Permit Issuance, and its own choice under At Permit Issuance in Building Code. A balance still shows beside the status. Once the professional is in Accela, Refresh Data moves the permit on. A permit that also waits for its building permit, or needs a check, stays there and names both. Sign permits are not held for this.
- **A permit issued again counts as issued.** When Permit Issuance in Accela is completed as Re-Issue Permit, trade permits linked to that building permit no longer read Needs Verification, and the permit itself is listed in Issued Permits and Certificate Of Occupancy, from the day it was issued again.

## 7.86

- **Issued Permits leaves out every closed permit.** A permit is now closed when its record status is Closed, also when Accela has no closed date for it. About 13,800 permits issued more than ten years ago were like that, and counted in the queues although nothing is left to do. A permit at Withdrawn, Expired or Revoked without a closed date stays listed, so that it can be closed in Accela.

## 7.85

- **Issued Permits goes back twenty years** (7,306 days by issue date; it was ten years, 3,654 days), so the old open permits can be cleaned up. The queue rules, the limits (120,000 permits, 300,000 contacts) and the time limits are unchanged. Certificate Of Occupancy is not affected: it lists permits of any age.

## 7.84

- **Online Permits.** My Review Queue lists every permit of the open queue that is assigned to you, also one that is ready, owes money or waits for the applicant. Before, it said 0 permits to a person who had some. The review views keep their rule: work that waits for the City.
- **Printing.** The load time is black on paper; it was too pale to read.

## 7.83

- **A steadier filter bar.** The view tabs and search are on one line, the queue and cards on the next, and your choices, the count, Copy List, Save My Filters and Refresh Data on the third. The bar keeps its height when you pick a card, so the list no longer jumps, and more permits fit on the screen.
- **Refresh Data is always in the same place.** The bar stays at the top while you scroll, and the button with it. In Inspections it is in the header; in a very small window the floating button still appears.
- **More.** Report A Problem, Manual and the display settings are in the More menu at the top right.
- **Reset keeps you where you are.** It clears the search, queue, cards, filters and the order of Days, and stays in the open view. Before, it went back to Building Code.
- **Days** is a button now: select it to reverse the order. **Ctrl+K** goes to the search box.
- **Contact.** The panel names its permit. If there is one usable address and the reports agree and are current, it is already ticked; a click on an address ticks it. The queue's own email is already chosen when the permit's facts support it: a balance email only when the amount is known, an inspection reminder only when no inspection is scheduled. A line above Create Email says which message goes to how many people and what is left to fill in. Your own choices always stay.
- **Online Permits.** My Review Queue and Waiting On Applicant now narrow the open queue instead of leaving it. Copy List includes the balance of a permit at Needs Verification, as its row does.
- **Certificate Of Occupancy.** When a refresh fails with Ready To Issue selected, the empty list says why, and a successful retry brings your place back.
- **Diagnose report.** A count that takes too long no longer stops the checks after it.

## 7.82

- **Create Email.** A permit already listed in Issued Permits or dated as issued in Certificate Of Occupancy no longer offers the Issue Permit Reminder. Certificate templates use the permit issue date from Certificate Facts even when Issued Permits has not loaded.
- **Certificate Of Occupancy.** Full Details includes Task Not Active under Check By Hand when the ready row carries that warning. Copy List names the open items on a waiting permit and leaves out the task comment. The checks for issuing a certificate are unchanged.

## 7.81

- **Refresh Data is always within reach.** Scroll down and the button appears in the bottom right corner of the window, in every view, Site Plan Review and Inspections. It does what the one at the top does, and you keep your place in the list. At the top of the page there is only the one in the header.
- **Issued Permits goes back ten years** (3,654 days by issue date; it was six years, 2,193 days). Up to 120,000 permits are accepted, 30,000 more than before, and each of its three queries may take 360 seconds instead of 240. Certificate Of Occupancy is not affected: it lists permits of any age.
- **Certificate Of Occupancy counts days from the status.** Where the row shows the certificate task's own status, such as In Process, the date is the day that status was set, and Days counts from it. Every other row still counts from the day the task became active. The column is called **Date**, as in the review views; point at a date to see which one it is. Copy List and Full Details use the same date.
- **Permits that need no certificate leave Ready To Issue.** When nothing else is open and staff set the certificate task to Issued, No CoO Required, Closed or Void, the permit is on the **Clean-Up** card: complete the task in Accela and it leaves the list. In Process, Partial CoO Issued and Expired Permit stay on Ready To Issue. The card is now called Clean-Up, because it also holds the permits with an open task and no certificate fee, as before; each row says which.

## 7.80

- **Issued Permits goes back six years** (2,193 days by issue date; it was three years, 1,097 days), so that old permits can be cleaned up. The added permits were issued more than three years ago, so they are on the Expired Close Permit list, and on Needs Inspection, Needs Next Inspection or Failed Inspection Needs Follow-Up when their inspections meet those rules.
- **The view has more time to load.** Each of its three queries may take 240 seconds instead of 150, and the page waits as long. From the city's counts of December 2026 (36,855 permits over three years, 41,460 over five), about 44,000 permits are expected; up to 90,000 are accepted.
- Certificate Of Occupancy is not affected: it lists permits of any age.

## 7.79

- **Certificate Of Occupancy looks like the review views.** A row has one status and one line under it. The grey label that 7.78 added is gone: a permit on the Ready To Issue card shows the status staff left its certificate task at, such as In Process, and Ready To Issue when there is none. The comment and what to check are on one line. Point at the status for its date and who set it, also on a Waiting permit. A ready permit whose certificate task is not active says Task Not Active on that line and in Copy List.
- **Green is only for Ready To Issue itself;** another status is violet, as in Building Code.
- Nothing changed about which card a permit is on, or about the choices in the Show row.

## 7.78

All in **Certificate Of Occupancy**:

- **The status of the certificate task is on the row,** as a grey label beside Ready To Issue or Waiting: In Process, Partial CoO Issued and the others that Accela has. The dashboard did not show it before, except inside Full Details. It does not change which card a permit is on.
- **The comment entered with that status is on the line under the row,** and in Full Details with its date and who entered it. You can search for it. Copy List has the status, not the comment.
- **The Staff column names the person who set the status,** and you can filter by that name. The column was always empty.
- **Ready To Issue splits by that status.** Select the card and the Show row has No Status Yet and each status that a ready permit has now. Task Not Active is for permits whose fee is paid and whose Finals are approved, while the certificate task is not active in Accela and has no status.
- **"Check by hand:" is gone from the rows.** They say only what to check, such as No electrical permit linked. Copy List names it too.

## 7.77

- **The Show row holds only what the card you selected splits into.** With **At Permit Issuance** selected it offers Ready To Issue, Balance Due and Needs Verification (and Waiting On Building Permit while a permit is); with **Needs Review** selected, Assigned For Initial Review and Revision Received. With no card selected, or one that does not split, there is no Show row. This is so in every view.
- **Letting go of a choice in the Show row leaves its card selected.** Click the card to let that go too.
- **A row at Needs Verification says only that,** with the amount due if there is one. Point at the status to read what to verify, or open Full Details. This is so in Online Permits too, where it was a line under the row. Copy List still names it.

## 7.76

- **A row that opens another list is called Queue; a row that narrows the list is called Show.** In Online Permits the row of queues was also called Show. In Issued Permits the six queues were large cards without a name; they are the same row now, in the same place, before and after you open one. The open queue is filled in, like the open tab.
- **The Queue list offers only what the view has.** My Review Queue, Unassigned and Waiting On Applicant are gone from Issued Permits and Certificate Of Occupancy, whose permits have no reviewer. Certificate Of Occupancy had no other choice, so it has no Queue list.
- **Issued | Days and Task Active | Days** are the headings in those two views. "Issued Days Since Issue" read as one. What the days count is in the hover text.
- **The Show row is under the cards in every view,** so you choose from the top of the page down: the view, then a queue or a card, then what the card splits into.
- **One meaning for each colour, in every view.** Green is ready or done. Amber is waiting for the applicant or for money. Red is overdue or a failed inspection, which was amber. Violet is work with the City. Grey is neither. **Needs Verification** has an amber outline, and so have the clean-up rows of Certificate Of Occupancy: something for you to check.
- **Easier to see (WCAG 2.2, level AA).** Buttons, cards, lists and the search box have a clearer edge in the light and the dark theme. An overdue age is in a box and one due soon has a line under it, so neither depends on its colour. The checkboxes beside email addresses are larger.
- **Issue Permit Reminder is not offered on a permit at Rejected or Additional Info Requested,** or at another record status that says it is not on its way to being issued. It says that the application is reviewed and approved.
- **The Sign and Letter labels are gone from the rows of Sign/Letter.** Full Details still says which it is.
- **The filter shown under the cards has the name you chose:** Assigned For Initial Review, not Under Review.
- **District and landmark names in Historic are grey,** so that the status is the coloured label on the row.
- **Issued Date Unreadable shows at once.** This card of Issued Permits stayed hidden when you came from Needs Information or Intake Task Still Open.
- **Dates and words:** Inspections writes dates as 12/14/2026, like the other views, and its button Read Again is now Refresh Results. The time beside Review History in Metrics has AM or PM. Full Details says Copy Record Number in Site Plan and Intake. The search box has the same lettering as the rest of the page.

## 7.75

- **Create Email opens the Outlook draft directly.** The window in between is gone. Everybody you checked is in **To**; move people to Cc or Bcc, and add your signature, in Outlook. Parts the dashboard cannot fill in are highlighted in brackets, and a line under the button says when there are any. If the contacts of the record changed since you opened them, no draft is made and the dashboard says so.
- **The Show row is above the cards in every view.** In Building Code, Zoning and Sign/Letter it was below them, and only after a card was selected. It is always there now. A choice selects its card, and letting it go lets go of the card.
- **Finished permits are no longer At Permit Issuance.** A permit whose record status in Accela is Closed, Withdrawn, Expired or Void is left out, also when its Issuance task was never closed. In Sign/Letter these were most of the list, nearly all from 2010 to 2012. A finished permit that the Active Workflow report still lists stays in Building Code, under Needs Verification, or Balance Due while money is owed.
- **Additional Info Requested and other unexpected record statuses, such as Rejected, are no longer called Ready To Issue.** The row names the status, under **Needs Verification**. Additional Info Requested with money owed is under **Balance Due**, and the row says both. With more than one thing to verify the row says "Check all blockers", as before: Full Details lists them.

## 7.74

- **Building Code has the same sub-filters under At Permit Issuance** as Sign/Letter: select the card, then **Ready To Issue**, **Balance Due** or **Needs Verification**. A fourth, **Waiting On Building Permit**, shows only while a permit is waiting for one. They show "…" until the issuance data has loaded, and never a zero without it.
- **Each permit is under the sub-filter its row names,** in both views. A permit whose row says Balance Due is under Balance Due also when the issuance data is missing.

## 7.73

- **Sign/Letter: sign permits at issuance are here now.** In Accela their task is called **Issuance**, not Permit Issuance, so they left the dashboard once their Zoning Review was done. They are now on the card **At Permit Issuance**, read live from Accela. A permit whose Zoning Review is still open stays on its review card.
- **Sub-filters under At Permit Issuance** in Sign/Letter: select the card, then **Ready To Issue**, **Balance Due** or **Needs Verification** (a fee not invoiced, a hold or lock, another open task, or missing information; the row says which). They work like the two under Needs Review, and are kept with saved filters.
- **Approved – Building Review Due is gone from Sign/Letter.** These records have no building review. A permit that is approved and not at issuance yet is under **Review Done**, a card that shows only while a permit is in it.
- **If the issuance data has not loaded or is out of date,** Sign/Letter says that sign permits at issuance may be missing, instead of showing a zero.
- **New email template: Sign Permit Balance Due,** in Sign/Letter on the permits under Balance Due. The Online Permits template Balance Due is now called **Permit Balance Due**.

## 7.72

- **New email templates.** The list under **Email Templates** is now:
  - **Building Code**, At Permit Issuance: Issue Permit Reminder.
  - **Online Permits**, Balance Due: Balance Due.
  - **Historic**, In Line For Initial Review: Historic or Landmark Application Instructions.
  - **Issued Permits**: Inspection Reminder (not yet inspected or scheduled), Failed Inspection Follow-Up Reminder, Inspection Follow-Up Reminder and Expiration Reminder.
- **Removed:** In Line For Review, Additional Information Needed, Plans Approved and Need Inspection - Follow-up.
- **Blank Email** is in every view, and is chosen first where no template is. Historic has it too.
- **Online Permits, Intake:** pointing at the days of a permit on Waiting On Building Permit or Building Permit Issued no longer says "Review Done", in green. Those permits have no time limit, and nothing was reviewed.

## 7.71

- **Email templates can follow a filter.** A template can be offered in one view, in one queue, or only on the records one status card or Queue choice lists, for example Balance Due at Permit Issuance. Staff see no change until a new template is added.
- **Email Template Studio** (for the person who writes the templates): choose the main view, the sub view and the filter. The messages the dashboard has now are in the list, ready to change. A changed one takes the place of the original in a later release.

## 7.70

- **Online Permits looks like the review views.** The row with Unassigned Only, Sort By Age and a hint is gone. Unassigned work is in the **Queue** list, and clicking a number under **Days** reverses the age order, as in Building Code, Zoning, Sign/Letter and Historic. The order each queue starts in is the same as before. The caution for Intake Task Still Open is the hover text of its button.
- **Unassigned In This Queue can be left from the Queue list.** Choosing the open queue again now shows all of its records; before, it kept showing only the unassigned ones.

## 7.69

- **Certificate Of Occupancy: the ZNCOO fee counts too.** A permit charged the fee for a zoning change of use or occupancy (ZNCOO) is treated like one charged COO1: either fee, invoiced and paid, is enough. Before, such a permit was in the clean-up group as "No COO1 fee", or was not listed. The clean-up group is called **Clean-Up: Task Open, No Certificate Fee**, and the rows say "certificate fee" in place of "COO1 fee".

## 7.68

- **Copy List keeps the links.** Paste a copied list into Excel, Outlook or Word and each record number opens its record in Accela, as it does in the dashboard. This includes both Inspections views.
- **Online Permits, Intake: trade permits waiting for a building permit are here now.** An electrical, plumbing or HVAC permit that was made with its building permit was listed under Intake Task Still Open, although it never left Intake. It is in **Intake** now when its only open task is Intake and it is linked to a building permit in Accela.
- **Intake has three cards** to show one group at a time: **New Submissions**, **Waiting On Building Permit** and **Building Permit Issued** (the building permit has been issued, so the trade permit's intake can go on). The row names the building permit, with its status and a link. A permit that is waiting is never marked late.
- **Intake Task Still Open** keeps the other records, and trade permits not linked to a building permit in Accela. It no longer says that every record in it has moved on: a row whose status is In Process and that has nothing else open says **Intake is its only open task**, so check it before closing that task.

## 7.67

- **Online Permits: No Review Needed is gone.** It listed part of At Permit Issuance a second time. Every one of its permits is still in **At Permit Issuance**, and Full Details still says when a permit needed no review. If you saved filters in it, the dashboard now opens At Permit Issuance with the same choices.
- **Online Permits: "Left At Intake" is now "Intake Task Still Open"**, and the word before it is **Clean-Up** instead of More. The line above the list says what to do.

## 7.66

- **Online Permits: a trade permit waits for its building permit.** An electrical, plumbing or HVAC permit linked in Accela to a building permit that has not been issued is no longer Ready To Issue. It has its own status and card, **Waiting On Building Permit**, and the row names the building permit with a link to Accela. The same answer shows in every view, Full Details and Copy List. When a linked building permit is void, withdrawn or expired, or its state cannot be read, the trade permit says Needs Verification.
- **Metrics and Full Details.** In the review views, Metrics counts permits "At Permit Issuance", no longer "ready to issue": some of them are still blocked. Full Details says "Ready for the applicant" only when the permit is Ready To Issue.
- **Online Permits: no repeated card.** Intake, Needs Information and Left At Intake no longer show a status card under their chips: every record was in that one card, so it said the same as the chip. Every other view was checked; none has a card that repeats its chip.
- **Capital letters.** Sections, tabs, queues, chips, cards, column headings, buttons and other labels now start every word with a capital letter, for example Issued Permits, No Review Needed and Certificate Of Occupancy. Sentences, hover texts, email wording and values from Accela are unchanged.

## 7.65

- **Site Plan Review: Building plan not checked.** A new Queue choice lists the open records whose location could not be compared with the building permits, with their number. Full details and Copy list say why for each one: for example, no usable address or parcel, or no complete Accela key. One yellow notice now covers everything about that report, and names this queue unless the report itself could not be refreshed.
- **Site Plan Review: counts.** When some records were not checked, "Building plan approved here (12+)" means at least 12. A 0 is shown only when every open record was checked.
- **Site Plan Review: Full details.** Each building permit says what to confirm before you take it for the same project. Less certain permits, and approvals older than the Site Plan, are folded under the approved ones, or shown first when nothing better was found.
- **Copy list keeps the out-of-date warning.** When a report has not arrived, could not be refreshed, is old or is a downloaded copy, the copied list starts with a line that says so, in every view. In Site Plan the LM workflow column says "LM ready in loaded copy", as the row does, and names the last agency.
- **Site Plan Review: the agency's name comes first** on its line, so that it is no longer cut off: "Fire Review (LM Agency Verification)".
- **Online Permits: Full details** no longer says "No other open review is reported" under a line that names open reviews.
- **Out-of-date building plans stay marked during a retry.** While a failed refresh was being tried again, Full details and Copy list showed the earlier answer without its warning.
- **Inspections, Earlier day's results.** A cancelled stop without a time no longer says "Same minute as another site".

## 7.64

- **Inspections.** Cancelled and rescheduled stops no longer show result times as actual arrivals. Filters hide empty Unassigned headings. Changes in status capitalization no longer break saved choices or the Back button. Copy list marks old route data and failed refreshes.
- **Site Plan Review.** A warning counts open records whose locations could not be checked for building approvals. The queue no longer reports zero as if all locations were checked. Copy list keeps a warning when the building plan data may be out of date.
- **My work.** A successful save for another report no longer clears a personal history capacity warning. The warning names the affected report.

## 7.63

- **Site Plan Review: search and Copy list.** The search finds what the row says: "Plan approved here", the building permit's number, the LM progress and "Unassigned". Copy list has two more columns, LM workflow and Building plan approved here, and says Unassigned as the row does. "Not checked" means the record could not be compared.
- **Site Plan Review: clearer notes.** Records with no open task to show are no longer counted as excluded when Check LM workflow lists them: the note beside the count points to that queue. Full details says when a record could not be checked for building plans, instead of asking you to refresh later.
- **Metrics.** Views without time limits, such as Site Plan, no longer show an Overdue count: 0 there read as "all on time".
- **Inspections.** The Status filter has one choice for a status Accela writes in two ways ("CANCELLED" and "Cancelled"), and it finds both. In Earlier day's results, the count that includes cancelled and failed inspections is called Results entered, no longer Completed inspections.
- **Online Permits.** The queues inside it no longer offer My review queue and Waiting on Applicant, which left the queue for At Permit Issuance without saying so. The first choice is called All at Permit Issuance.
- **Wording.** An empty list and an age's hover text speak of the view you are in. A finished Site Plan task no longer says that it waits on payment.

## 7.62

- **Online Permits has the same columns as the review views.** The **Next action** column is gone, so every fact sits in the same place as in Building Code, Zoning, Sign/Letter and Historic. A blocked permit still gives its reason under the row, and **Full details** still gives the next step. The date column is headed Date and no longer has a small label such as Filed above it: point at the date to see what it counts from.

## 7.61

- **Newest first.** Records with the same number of days now run from the newest date to the oldest. Before, the older date came first: on December 27, permits filed on December 23 stood above those of December 24, because the holiday gave both 0 days. Oldest first is unchanged.

## 7.60

- **Accela links.** A related permit number stays plain text if its Accela key conflicts with a loaded record in Site Plan or Certificate of Occupancy.
- **Site Plan Review.** A building plan approval now needs the full Accela key from the Site Plan record. A matching display number alone cannot trigger the alert. An incomplete key or missing approval date in the approval feed triggers a report warning.
- **My work, Changes.** If carrying tasks forward during a partial refresh would exceed the history limit, the dashboard keeps the previous list and warns you.

## 7.59

- **Site Plan Review: building plans approved at the same location.** A record says "Plan approved here", with the permit number that opens in Accela, when a new-construction or alteration permit (BLDNRC, BLDNCC) at its address or parcel has an approved Building Code plan review. Only approved ones are announced, and only when both were opened within a year of each other. The Queue choice **Building plan approved here** lists these records. Full details shows both descriptions together, because the same place is not always the same project; it also names a permit on the same parcel with another address, marked to check. The list does not wait for this information. It is read again at most every ten minutes.
- **Certificate of Occupancy.** One approved Fire Inspection task is enough, also when the permit has another that is not approved. Before, such a permit stayed Waiting. The row now says "Another Fire Inspection task is not approved", and Full details shows the approved one.
- **Site Plan Review.** Full details of a record whose only open task has no name in Accela no longer says that there are no open tasks; its status reads Incomplete.
- **Site Plan Review.** A task with the status "Add'l Info Req'd" counts as Revisions Needed (waiting on the applicant). Before, only "Additional Info" written in full did, so these tasks were counted as Needs Review.
- **Contacts.** Where a record has two applicants or two responsible parties, Site Plan Review, Intake and Permit Issuance name the one Accela marks as primary (in Site Plan Review, as Accela's own report does). Before, they named the one entered first.
- **Permit numbers.** A permit number opens its record in Accela wherever one is shown: the trade permits and other related records in a certificate's Full details, the title of Full details, My work & team and its data checks, Search all views and the email window. In Full details, a number that staff typed in a description or a comment is a link too when that record is loaded. A related permit without Accela's own key stays plain text.
- **Fewer notices.** When reports cannot be loaded or refreshed, one notice says so and names every report that failed. Before, a banner, a yellow note and a badge for each report said the same.
- **Counts.** The header no longer shows a total beside the load time; it counted the whole section in one view and only the view in another. Beside the list's own count, "not in a review list" says how many permits in the loaded reports have no review to list, and opens the notes that name them.
- **Balances.** A balance under half a cent no longer shows as $0.00 or as Balance due. At Permit Issuance such a permit reads Needs verification: "Balance under $0.01; check the fees".
- **Online Permits.** The queue names no longer say "(trial)".
- **My work & team.** The notice about missing data names only the reports with a problem; the state of every report opens beneath it.
- **Keyboard.** The focus ring appears at once on Contact, Reset and similar buttons, no longer a third of a second late.

## 7.58

- **Ready To Issue.** A permit whose Plan Review and Zoning Review were both never started is no longer held for them. One started review, or one that is missing beside a blank one, still gives Needs verification. 7.57 held all of them; it was never published to staff.
- **Building Code, Zoning and Sign/Letter.** A permit at issuance shows the status Online Permits gives it, in place of "Approved" and the Permit Issuance tag: Ready to issue, Balance due with the amount, or Needs verification with what to check. Copy list says the same. The amount is the one the status was decided on, so a paid permit no longer shows an old balance. A review that is still open is named beside the status.
- **Online Permits.** Balance due shows its amount beside the status. The column heading says Status date, so rows are shorter; a row counted from another date still names it.

## 7.57

- **Ready To Issue.** A permit whose Plan or Zoning Review was never finished is listed as Needs verification, also when that review is not active in Accela. The row names the review. Reviews marked Not Required, Withdrawn or Closed do not count.
- **Site Plan Review.** A task without a name in Accela no longer keeps the whole list from loading. Only its record is marked Incomplete, listed in Check LM workflow, and never shown as ready to advance.
- **Issued permits.** The results Not Ready, No Access and Not Approved count as failed inspections. A permit whose last inspection had one of them, more than 30 days ago and with nothing scheduled, is listed in Failed Inspection Needs Follow-up under that result. A permit issued more than 36 months ago stays in Expired Close Permit until it leaves the list.

## 7.56

- **My work, Changes.** A permit ready for issuance is no longer listed as "No longer reported" while the other reports are still loading, or when one of them failed. One that really ended is listed at once.

## 7.55

- **Inspection arrivals.** A cancelled or rescheduled stop at another address no longer hides a real visit recorded in the same minute, including when scoring earlier forecasts.
- **My work.** Review changes wait for Assignments, so a refresh no longer says work left and returned while the reports were loading.
- **Installation.** A temporary settings lock no longer clears the update folder. Each unreadable settings file has its own backup.

## 7.54

- **Site Plan Review says what is still open.** A record in Check LM workflow whose open task is marked Withdrawn, Not Required or Closed said "No open review tasks". Full details and the age's hover text now name each such task and its status. Ages, totals and lists are unchanged.
- **An inspection with no date no longer hides a permit.** When none of a permit's completed inspections has a date in Accela, it is now listed in Failed Inspection Needs Follow-up if the last one failed and nothing is scheduled, otherwise in Needs Next Inspection. The row says "date not reported", and no days are counted from it.
- **Certificate of Occupancy: no false age for a reopened task.** When a certificate task was completed before and Accela gives no start date for the new run, the list shows no date and no days and says "Task start date not reported". Before, it counted from the step before the first run. Which permits are listed, and which are ready, does not change.
- **Contacts.** When a person may have been removed in Accela and the dashboard cannot tell, every view that lists the person now says that the contacts cannot be confirmed, or why they could not be read.
- **Online Permits.** For a permit at issuance that the active workflow report does not list, Contact shows the applicant and the primary professional. Once Issued permits or Certificate of Occupancy has read newer contacts, those are shown instead. The age no longer changes when the Intake queue loads.
- **Site Plan Review opens faster**, most noticeably after Issued permits has been opened. In a test with 2,000 made-up records, 25,000 subtasks and 50,000 issued permits, the median fell from 5.1 to 3.6 seconds. Nothing shown changes.
- **Inspections:** a cancelled or rescheduled inspection now stays on its day's board. It says Cancelled or Rescheduled and has no projected time, and the times of the stops after it no longer count its work or the drive to it. The counts say how many there are. Earlier day's results lists them in their own group, Cancelled or rescheduled.
- **Create Email** now shows, above the recipients, the same note about the contacts as Full details: for example that they cannot be confirmed, or are still loading. The note is not part of the message.
- **Contacts.** When Permit Issuance names a newer applicant than the contacts on file, both are listed and the page says that the contacts cannot be confirmed. Newer contacts of Issued permits or Certificate of Occupancy now also replace the people of an older Intake answer.
- **Sign/Letter:** a Zoning letter with an open Zoning Review is listed also when it has an open Permit Issuance task. It could be missing from every view.
- **Site Plan Review:** when the dashboard has to use the daily copy, each record lists its tasks in workflow order, so it shows the same task and age as live data. Before, they came in order of name.
- **Email templates.** The filed date field now gives only a filing date. When no report gives one, it asks for it, instead of using another date of the permit.
- **Inspection arrivals.** Needs attention now counts completed stops that lost their route position. Earlier stops still waiting for results may be missing from the list.
- **Full details** opens on where the record stands: its status, who has it, what comes next where that is known, and its age with the date it counts from. Below are the latest comment and the other open work, with the contacts beside them. Completed reviews and the values as Accela reports them are folded; one click opens them. The buttons and the address are in the window's top line. No fact, link, warning or contact was removed.
- **Full details, Site Plan.** Agencies remaining counts every agency under LM Agency Verification not reported complete, and names any that is set aside or inactive with its status. The table below it lists the open ones.
- **Contacts.** When only the contacts were read again, a permit that may have left the list no longer says "No contact on file". It says that its contacts cannot be confirmed until list and contacts are read together, and people already found stay listed.
- **Refresh** no longer redraws the Building Code list twice, or hides its note early, while contacts are still loading.
- **Sign/Letter:** a Zoning letter with an open Zoning Review stays listed when Issued permits or another list names it too.
- **Rows of the same age** keep one order: the older date first, then the record number.
- **Inspections, Earlier day's results:** a cancelled or rescheduled inspection with no inspector is listed too.
- **Full details** says since when the assigned person has a task, for Permit Issuance, Intake and Site Plan tasks. No age counts from it.
- **Nothing matches:** Inspections and My work & team now show the same message box as the permit lists, with **Reset filters** where there is something to clear, also when a search hides saved changes or tracked records before a report is loaded.
- **One wording.** Every button that opens the details window says **Full details**, and an age's hover text uses the name on its status card. Screen readers hear the number and name of a queue button apart, and "Balance" before the amount.
- **Copy list** says "Nothing to copy", not "Still loading", when the list itself could not be loaded and no earlier copy is kept, and "Copied 1 permit" for a single one. A copy button pressed just as its message ends now copies.
- **Contacts:** an applicant read at the same moment as an older, empty contact answer is marked "Other contacts cannot be confirmed".
- **Issued permits:** searching for "date not reported" also finds a permit whose last inspection has neither a date nor a result.
- **Updates.** A release that was cut short or changed while it was copied is refused, and the dashboard keeps the version it has. A damaged version on a PC is copied again from the update folder at the next start; if that cannot be done, the version used before opens. When a computer's settings file cannot be read, the dashboard opens and says at each start how to correct it; running the installer again repairs it. The installer says which file is damaged.

## 7.53

- **Online Permits** now reads the applicant, primary licensed professional, latest Intake date and filing date at Permit Issuance. When there is no usable status or Intake date, the age starts at filing and says Filed. This does not change readiness or create a deadline.

## 7.52

- **A review marked Not Required no longer lists a permit in its view.** At Permit Issuance, when every review is Not Required, or the permit has no review, it is in Online Permits, under At Permit Issuance and No review needed. When one review is Not Required, the permit is only in the other review's view, unless that one is Withdrawn or Closed. If the issuance data is not available, it stays in Building Code or Zoning. The checks for Ready to issue have not changed.
- **Failed Inspection Needs Follow-up no longer misses permits with an old inspection still marked Scheduled.** Only an inspection scheduled for today or later, or one with no date, now keeps a failed permit off the list. A past one reads "Scheduled 03/17/2026, no result" instead of "Next scheduled". The other Issued Permits queues list the same permits as before, and their cards count a permit with only past inspections as having nothing scheduled.

## 7.51

- **Contacts that are not known say so.** In Issued Permits and Certificate of Occupancy, "No contact on file" now appears only when the contacts were read and have nobody for the permit. While contacts are loading, or when they or their list could not be read, the row keeps its Contact button, and the panel and Full details say what is missing and what to do.
- **Every role is shown.** A person who is, for example, both Contractor and Applicant is listed once with both roles.
- While a report is loading, numbers that are not known yet show "…" instead of 0: status cards, queue buttons, the count line, the header total, Metrics and the Site Plan queue choices. If the report fails they show "–" or "Count not available"; after a failed refresh the earlier numbers stay and a zero becomes "–". As before, no permit counts as ready to issue after a failed refresh, and Online Permits says "Queue unverified" when Active workflow fails. A real zero still shows 0, and a refresh keeps the earlier numbers.
- While a report is loading, only the yellow "Incomplete information" note says so. It also says how long a slow report has taken. After a failure, the red message with its buttons still appears.
- A queue button always shows the same number as its list, also after a failed refresh. An Issued Permits queue whose inspection summary failed names the missing report instead of suggesting Reset filters.
- **Copy list** in Inspections says "Still loading" while the inspections are being read.

## 7.50

- **A changed contact is shown as soon as it arrives.** In Issued Permits and Certificate of Occupancy, contacts that were slow to load while you refreshed the other view could arrive without being shown. The former address then stayed on screen, and Create Email offered it, until the list was next redrawn. A slow answer read before a change could also bring the former address back. The newest contacts now appear at once and stay, and the contacts badge no longer stays on "Refreshing...". An email you are writing is still stopped if its recipients changed.
- **Issued Permits** and **Certificate of Occupancy** come back sooner. Returning to one of them no longer redraws the whole list when no contact changed, and an email you are writing at that moment can still be sent.
- **Needs Information** (Online Permits): a permit's age now counts from the newest request for information. When staff ask again and give the record's **Additional Info Required** a new date, the age, its colour and **Overdue** start again from that date. The row shows the status that made the newest request and names the other one below it. **Full details** says **Waiting since**, with the date and where it comes from. No permit changes queue.
- **Intake** and **Needs Information** now start with the oldest first. Other lists still start with the newest. An order you choose stays in every view until you reload.
- **Left at Intake** shows the Intake status under the record, if it has one, instead of repeating the record status.
- **Copy list** says "Still loading" when you select it before the list has arrived, instead of "Nothing to copy". The buttons that copy a permit number, address, balance or phone say "Could not copy" when nothing was copied. If the browser blocks the clipboard while a dialog is open, the dashboard copies the text another way; before, it could say "Copied" when nothing was.
- **Inspections**: a finished stop's projected time is easier to read, in regular type instead of faded; later stops keep their bold times. The header no longer shows when the permit reports were loaded and how many permits they hold. After a refresh, keyboard focus on a stop's Details button stays on it.
- Maintainers: `intakeRequest` in `59e-intake.js` (decision cases R01 to R15 and N09); view setting `oldestFirst` and `ageDirection` in `80-filtering.js`; `sharedContactsDiffer` in `59b-issued-contacts.js` (D-48; cases in `tests/fixtures/contact_returns.cjs`); `scheduleReportPaint` in `57-reports.js` draws an earlier load's stored answer unless a later Refresh is holding its one redraw; `X-Dashboard-Read-Started` (`report_cache.py`) says when the read of an answer started, and `answerReadAt` compares contact answers by it; `listStillLoading` in `81-list-copy.js`; `legacyCopy` and `copyFromButton` in `A0-event-wiring.js` (`syncCopy` and `flashCopied` are gone).

## 7.49

- **Permit numbers**: selecting a permit number now only opens it in Accela. It no longer replaces what you copied, and the "Copy Permit Number" menu under the number is gone, in every list and in Inspections. To copy a number, use **Copy Permit Number** at the top of Full details. **Earlier day's results** in Inspections has no Full details: drag across the number there, or use **Copy list**.
- Maintainers: `openPermitLink` in `A0-event-wiring.js` never writes to the clipboard. Five browser scenarios check this in all 18 permit lists, both Inspections boards and Full details, in the desktop window and in a browser tab.

## 7.48

- Issued Permits and Certificate of Occupancy now use the most recent contact answer for a shared permit, including removals. A refresh can change the email recipient even when each source confirms its own saved copy. Only one Contact panel stays open.
- Certificate details keep their labels on narrow screens. Site Plan flags and Ready To Issue ages and Overdue filters now follow the rules for their own views.
- Inspection Arrivals corrects projected times. Treat arrival windows as estimates.

## 7.47

Nothing changes on screen. For staff who use the keyboard or a screen reader:

- **Full details**: Tab and Shift+Tab now pass a table that is wider than the window and reach the contacts and **Create Email**. Before, Tab jumped back to Close.
- **Certificate of Occupancy**, Full details: screen readers now read a name for each table, the column headings in a narrow window too, and the related record as the heading of its row.
- The status cards above the list are read as "1 Waiting" instead of "1Waiting", in every view.
- Maintainers: `trapTab` in `75-drawer.js` leaves Tab to the browser when focus is on something it does not list. Two browser scenarios walk Full details in both directions, in Certificate of Occupancy and in Building Code and Historic; both fail on 7.46.

## 7.46

- **Certificate of Occupancy** requires a confirmed active task before suggesting clean-up. Conflicting Fire evidence stays in Waiting. Staff can see the reported Fire status and can distinguish an unreadable list of links from a missing trade.
- Days active identifies the date used. A single task supplies the start, status and step. Tied status dates prefer the latest reported start. The date of an earlier completed step is an estimate.
- Includes the Site Plan diagnostic correction from [#311](https://github.com/kpbunnow/permit-review-dashboard/pull/311). Use a fresh version for updates even if an earlier build was labelled 7.45.

## 7.45

- **Certificate of Occupancy**: a related record whose type is plain **Electrical**, **Plumbing** or **HVAC** now counts as that trade's permit, the same as **New Electrical**, **New Plumbing** or **New HVAC**. Before, such a permit was flagged "No electrical permit linked" and its record was listed under Other related records. Its Final now decides readiness like any other trade permit. The trade counts in `--diagnose --database` (`db_co_linked_*`, `db_co_no_trade`, `db_co_trade_*`) count both names.
- Maintainers: `CONFIG.CO.TRADES[].categories` and `report_scripts.CO_TRADES` list every name of a trade; decision cases T27 and T28.

## 7.44

- **Inspections**: a middle-click on a permit number in Today's routes or Earlier day's results now opens Accela through the dashboard's own handoff (and copies the number), as it already did in every other list. Before, the desktop window let the browser open it on its own.
- Maintainers: a refactoring pass with no other change in behaviour.
  - Page: `mergeRecordItemRows` and `permitFor` (one merge for Issued permits, Online Permits intake and Certificate of Occupancy); `drawerActionsHtml`, `recordContactKey`, `useRecordContactLabels`, `loadMoreReports`, `permitNumberClick`, `permitLinkAuxClick`, `setStatusRecovery`, `issuanceCategoryNames`; `reportJob` (one report's fetch, out of `loadReports`); `arrivalReviewTilesHtml`, `arrivalReviewSummaryHtml`, `arrivalReviewUnenteredRowHtml` (out of `arrivalReviewHtml`). `intakeDayKey` is gone (`dateKey`), as are three unused style rules.
  - Server: `_live_report` / `_live_only` build the 13 live ERDBPROD entries of `_SQL_REPORTS` (value for value the same registry); `answer_details_rows` (one reader for database answer rows); `ArrivalRuntime._usable_model`; `arrival_review.compare` is split into `_inspector_names`, `_match_results`, `_scored` and `_projection`. Unused aliases and parameters removed.

## 7.43

- **Certificate of Occupancy**, Full details: the inspections are one table, in sign-off order: **Building** (the permit's own Final), **Electric**, **Plumbing**, **HVAC**, and **Fire** for a permit with a Fire Inspection task. Each row shows the record, its status, the latest result and date, and the inspector. The Fire row shows the Fire Inspection task's status, date and the inspector who set it. The separate Fire Inspection and Building Final lines are gone. Related records that are not trade permits (such as an Early Start) are listed below the table under **Other related records (not counted)**.
- **Days active** in this tab now counts from when the Certificate of Occupancy task became active, also when Accela does not report that date (Madison's database did not). It then uses the date the workflow step before the certificate task was completed, since Accela makes the task active at that moment, and Full details says "when the workflow step before it finished". Only if neither is known does it count from the issue date.
- Maintainers: `CO_SQL` (schema 3) adds `CoTaskStartFrom` (T track start, P the latest completed task at a lower `SD_STP_NUM`), and `FireStatus`, `FireDate` and `FireInspector` (GPROCESS action-by names on the latest Fire Inspection task). The step order is not yet confirmed on Madison's data: new `--diagnose --database` check `db_co_task_start_previous` (compare with `db_co_task_active`). New decision cases S01 to S04.

## 7.42

- **Left at Intake** (Online Permits) now sorts by **Days**, oldest or newest first, like every other queue. Before, it sorted by record status first (Closed, then Expired, then In Process, and so on) and by age only within each status, and nothing on the screen showed where one status ended. So the Days column looked out of order. Records of the same age are still ordered by record status, and **Filters** → **Record status** still shows one status. The hint under the queue now says "Sorted by age".
- **Certificate of Occupancy**: a permit whose Certificate of Occupancy task is not active yet (Accela shows it under **Up Next** while inspections are in progress) no longer appears under **Clean-up: task open, no COO1 fee**. Only an active task that is not completed counts as open. Expect the Clean-up count to drop sharply. A permit with an invoiced COO1 fee is listed as before.
- Maintainers: `CO_LIST_FROM_SQL` admits a permit without an invoiced fee only through `_CO_TASK_ACTIVE_OPEN` (was: any certificate task row). New decision cases F24 and F25; the probe test's synthetic permits 6 and 7 leave the list.
- Maintainers: a view's `sortGroup` now only breaks ties in age (`sortByAge`, `80-filtering.js`). The browser scenario "Records left at Intake follow the Days column" fails on 7.41.

## 7.41

- **Certificate of Occupancy** now shows each permit's contacts. Full details lists the licensed professionals, record contacts and application contact, and **Contact** and the email templates work. Before, the tab read no contacts at all, so every permit said "No contact on file".
- **Days active** now counts from the day the Certificate of Occupancy task became active, not from the issue date; the list heading says **Task active**. If Accela does not report when the task became active, the count falls back to the issue date and Full details says so.
- Full details names the inspector who resulted the building Final, and adds a **Final inspector** column for each electrical, HVAC and plumbing permit.
- Maintainers: the contacts are a companion source, `certificate_contacts` (`CO_CONTACTS_SQL`: the Issued permits contacts query, `record_contacts_sql`, on the certificate list; page `59j-certificate-contacts.js`). `CO_SQL` (schema 2) adds `CoTaskStart` (GPROCESS `SD_TRACK_START_DATE`, read so that a database without the column returns no date rather than failing) and `FinalInspector`; each Links entry gains a sixth field, the inspector. New `--diagnose --database` checks: `db_certificate_contacts_live`, `db_co_task_start_column` and `db_co_task_start`. The task start column is not yet confirmed for Madison: see [the intake](docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md).

## 7.40

- **Inspections** keeps the full trip, site time and uncertainty after an entered result, even near the planned finish. Updated windows can extend beyond 4:15 PM. The morning plan still uses the published model's day limits.
- Accuracy history now uses the last eligible update when several arrive in the same minute. Saved scores are recalculated on the next accuracy check.
- Future street models learn one visit for consecutive tasks at one address and use the morning route size for the first stop when available. The [calibration report](docs/INSPECTION_STREET_MODEL.md#calibrate-before-changing-the-model-724-insp3) compares morning and updated estimates for the same next stops and measures window misses. No model was published.

## 7.39

- New **All views** box beside the search. Tick it to see every loaded record that has all your search words, in any view, with a button for each view that lists it. A button opens that view on that record. It is off each time the dashboard opens, is never saved with your filters, and **Reset** turns it off. The ordinary search is unchanged.
- The panel names any view it could not search: not loaded yet, still loading, could not be loaded, or (Online Permits) unverified. **Load and search them** loads those views' reports; nothing is loaded until you select it.
- Maintainers: `src/js/82-search-all.js`. It reads the same search text and the same view membership as each view's own list, with no other filter, and reads the records rather than the drawn rows (the page draws one family of views at a time). `tests/js/search-all.test.js` and the browser scenario "all views search" (filters area) check that each listed view really shows the record and an unlisted one does not.

## 7.38

- Clearing a search on a long Issued Permits list is about 20% faster (472 → 378 ms on 50,000 synthetic permits). A first search is about 5% faster. Typing more words is faster too. Search results, counts, order and highlights are unchanged.
- Maintainers: while only the search words change, the filter keeps each row's view membership and queue and staff answers (`termFreeRows`, `80-filtering.js`). Any other filter, view, refresh or day change works them out again. Measurements are in `docs/PERFORMANCE.md` ("Issued search, 7.38").

## 7.37

- Nothing changes on screen. This release adds checks that every contact, staff name and inspection result on an Issued permit belongs to that permit. The checks cover refreshes, the 5,000-permit limit for rows kept outside the page, and companion answers that are slow, fail or recover.
- Maintainers: `tools/issued_ownership.cjs` builds synthetic answers with values unique to each permit. `tests/js/issued-ownership.test.js`, the scale benchmark (`BASELINE_MUTATE=swap` must fail) and the browser scenario "IWF-A" compare what each permit shows with what it should show.

## 7.36

- More permits fit on the screen. On a 1536 × 780 window, four complete Issued Permits rows now show (three before). On 1280 × 660, two Online Permits rows show (one before). Text sizes are unchanged.
- The load time now sits beside the section switch, and the header buttons share the title's line.
- Search, **Filters** and **Reset** stay together and wrap as one group. **Reset** is no longer alone on the right.
- A permit you reach with the keyboard, for example with Shift+Tab, now scrolls out from under the filter bar. Before, it could be hidden behind the bar.
- The manual's pictures show the new layout.

## 7.35

- Issued Permits rows now show the latest inspection result in words, with its type and date, and the next scheduled inspection. When the summary is missing, the row says **Inspections not reported**. It never says that nothing is scheduled.
- Each Issued queue now gives a short reason on its own rows. For example: "Failed 34 days ago · No inspection scheduled since". The age queues state only the permit's age. They make no claim about expiry or closure.
- The workflow stage "Inspections" now uses a neutral style. Green no longer implies that an inspection passed.
- The Issued column headings now read **Issued** and **Days since issue**.
- Full details lists the latest inspection, the next one, the completed count and how current the inspection summary is. It also says why the summary is missing.
- Queue membership, counts, sorting, search, Copy list and email drafts are unchanged.

## 7.34

- Search highlights stay visible when you select Show more after printing a filtered list.
- Large blocks of trailing spaces no longer slow report loading. The browser checks ambiguous XML before the dashboard uses any rows.

## 7.33

- Issued Permits opens, filters, searches and refreshes faster on large lists. A list of 5,000 permits or more keeps only the rows you can see in the page; search, sorting, Show more, Copy list, printing and Full details still reach every permit.
- A refresh reuses the work it already did for permits whose details did not change, and changes in loading status no longer redo the filter.
- Maintainers: the timings, the method and how to roll back to 7.32 are in `docs/PERFORMANCE.md` ("Issued Permits performance").

## 7.32

- Full details keeps the latest inspection first when two results arrive within one second. The summary and email notes use the same inspection.
- Decision verification now checks the selected Site Plan refusal, carries the extra seed through the SQL tests and requires every registered browser scenario to pass.

## 7.31

- Certificate of Occupancy holds a permit in Waiting if the open task may predate a completed task. Check the order in Accela before issuing a certificate or closing a task. A confirmed later open task still carries a manual check.
- The Ready count and trade diagnostics now handle extra spaces, tabs and line breaks in trade categories, statuses and Final results. A related record with an unreadable separator blocks Ready.
- The certificate audit covers 247 synthetic cases. City verification remains open.

## 7.30

- Certificate of Occupancy no longer counts a negative (credit) COO1 fee line as paid. Before, such a line beside an unpaid one could show the permit as Ready.
- A completed Certificate of Occupancy task that is reopened (active again) now lists the permit again, flagged **Certificate task was reopened**. An old task row that is not active does not bring it back.
- An optional column that is empty on every row no longer stops a database list from loading. The database answer now names its columns, and the check reads that list.
- Maintainers: `db_co_ready` now counts exactly the permits the tab calls Ready: it skips a permit with no issue date and reads trade categories with extra spaces. New counts: `db_co_task_stale` and `db_co_fee_negative`. `db_co_task_reopened` now counts reopened tasks that are listed.

## 7.29

- Certificate of Occupancy no longer shows a commercial permit as Ready when one Fire Inspection task is Approved and another is not. It stays Waiting with "Fire Inspection tasks disagree: verify in Accela".
- A permit with no issue date no longer stops the whole tab loading. That permit stays Waiting with "Verify the issue date". Related records listed twice are shown once.
- Maintainers: `--diagnose --database` adds three counts for the owner's open questions: conflicting Fire tasks (`db_co_fire_conflict`), reopened certificate tasks (`db_co_task_reopened`) and permits with more than 100 related records (`db_co_many_links`). The decision audit (228 synthetic cases through the query, the page and the browser) and the timings for 5,279 and 20,000 permits are in `docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md` and `docs/PERFORMANCE.md`.

## 7.28

- Certificate of Occupancy keeps manual warnings when you copy the list. The certificate row no longer borrows the permit issuance badge or balance from another view.

- Site Plan sends unfinished subtasks with unclear activity to Check LM workflow. Inspections now uses distinct positive route orders to find gaps and restores same-day filters even when a selected option has no stops.
- Prediction calibration counts days with paired routes, checks the published street model for training overlap and handles exact threshold ties. It fingerprints the files it reads and requires a new output filename. No model or travel settings changed.

## 7.27

- Certificate of Occupancy now holds stale or conflicting evidence for review, rejects duplicate records and explains incomplete related records. Search by linked permit number. The readiness count now checks payment and closed-out trades and follows the same missing Fire rule as the trial.

## 7.26

- Building Code Review has a new tab, **Certificate of Occupancy** (a trial). It lists issued new residential (BLDNRC) and new commercial (BLDNCC) permits from the day they are issued until their Certificate of Occupancy task is completed, however old. It loads when the tab is opened, read live from Accela.
- **Ready to issue**: the COO1 fee is invoiced and paid (the fee line's own payments; a voided line never counts), and the building permit's most recent Final inspection and that of every linked electrical, HVAC and plumbing permit is Approved, CO Approved Open or CO Approved Closed. On commercial permits the Fire Inspection task must also be Approved. **Waiting** names what is still open. A third group, **Clean-up: task open, no COO1 fee**, lists permits whose task is open without an invoiced COO1 fee.
- Flagged to check by hand, never ignored: a trade with no linked permit, a linked trade permit that is Void, Withdrawn or Expired (the permit stays Waiting), and a commercial permit with no Fire Inspection task. **Full details** lists every related record with its status and latest Final; records that are not trade permits, such as Early Start, are shown but not counted.
- Maintainers: `--diagnose --database` counts the tab's list (`db_certificates_live`). The full query (`CO_SQL`) has not run on SQL Server yet; check it on a city PC before staff rely on the tab.

## 7.25

- Maintainers: `--diagnose --database` has 28 new counts-only checks (`db_co_*`) for the planned **Certificate of Occupancy** tab. They count issued BLDNRC and BLDNCC permits with the COO1 fee, their linked electrical, HVAC and plumbing permits, Final inspection results, the Fire Inspection task and the fee's paid state, so one city-PC run confirms the tables before the tab is built. Each returns one number, never record numbers or names. Nothing staff see changes. The rules and what to send back are in `docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md`.

## 7.24

- Maintainers: `arrival_admin.py calibrate` reports where arrival estimates run early or late, and whether a candidate model would do better, before anything is exported or activated. It compares the published model with a candidate trained only on earlier approved days, both scored on the same held-out days before any refit, with the three-minute transition as the baseline.
- The report gives the mean, median and 90th-percentile error, the signed bias (predicted minus actual) and the window width, overall and by trade, time of day and route position. Routed visits in recorded order are the primary replay, and every visit is reported separately. It counts exclusions and coverage, flags missing route orders and small samples, and decides keep, change or insufficient evidence against thresholds to be agreed.
- `--out` writes the report as JSON (counts, errors and input hashes, no record numbers), and `--expect` checks that it reproduces from the same inputs. Nothing staff see changes.

## 7.23

- **Full details** has a **Today's inspections** section when the Inspections section is available. It lists every inspection on today's routes for the permit, matched by agency and the three Accela record ID parts, never by the permit number or address. It says separately when inspections have not been checked yet, could not be read, are not read for today yet (after midnight in Madison), or are old.
- **Show on Today's routes** opens the board on that exact inspection, keyed by its inspection number, and moves keyboard focus to it. Filters that would hide it are cleared, and the board says so. **Back to** *permit* returns to the same view, filters, scroll position and row, and puts the Inspections filters back.
- Each stop on Today's routes has a **Details** button. It opens the permit's Full details, found by Accela identity, or, for a permit that no loaded list has, a short window with Open in Accela, the copy buttons and today's inspections. The inspection badge text is matched the same way. All of these read the board's one shared read.

## 7.22

- **Today's routes** has a new **Needs attention** box. Ticked, it lists only unassigned inspections and stops with no result entered while a later stop on the same route has one. The list keeps route order and the other filters, and each stop says why it is listed. The number beside the box counts the whole day. A projected time that has passed never lists a stop.
- The list says what it could not check: entered results that could not be read (then only unassigned inspections are listed, and an empty list is not called clean), old route data, routes missing information and routes with no projected times. Copy list and Print include each stop's reason. The local server now says whether it read today's entered results, even when times are off.

## 7.21

- Site Plan Review has a new queue, **One agency remaining**. It lists open records whose LM Agency Verification is active, where every subtask but one is explicitly complete and that one is active and unfinished. The row shows that subtask, who has it (or **Unassigned**), its date and age, and the LM count reads, for example, "LM 2/3 complete · 1 left". The count's hover text and **Full details** name the remaining subtask and its department. Staff and department filters, Copy list and Full details all follow that subtask.
- Records with missing or conflicting workflow details, duplicate parents or an inactive unfinished subtask are never listed; they stay in **Check LM workflow**. When the last subtask is completed, the record moves to **LM ready to advance** on the next refresh, and back if a subtask reopens. There is no deadline.

## 7.20

- Site Plan Review opens, searches and filters faster. Each record's row now draws only the task on its line; another task is drawn the first time a filter or search shows it. Every task is still searched, filtered, counted, copied, printed and listed in **Full details** exactly as before. With 2,000 synthetic records and 25,000 subtasks, the page holds 80% fewer elements, opening is 12% faster, search 34% faster and a refresh 19% faster.

## 7.19

- The **Today's routes** board counts each permit by its agency and three Accela ID parts, both for the day and for each inspector. A repeated permit number can no longer merge two different records in the totals. Multiple stops on the same record still count as separate inspections.

## 7.18

- Clearing task filters while a search hides a record now restores the displayed task's date and age when the record returns.
- Site Plan rejects XML with conflicting task fields or unreadable detail rows. A missing subtask could make LM Agency Verification look ready too early. Check the source notice before acting on an earlier copy.
- Inspections resumes automatic updates after a hidden tab misses a refresh. If an inspector, category or status drops out of the day's data, the selected filter stays marked **(no stops)** until cleared or the option returns.
- Inspections checks route and stop totals before replacing the board so that a partial response cannot silently remove a whole route or unassigned stop.

## 7.17

- Database view cleanup now leaves a replacement registration intact even if the original cleanup runs twice. Registration rejects blank report identifiers and non-finite timeouts before creating the view cache.

## 7.16

- When a database source is larger than the dashboard's safe load limit, its notice now says so and says to ask the maintainer to review the limit. Before, the Issued permits, Online Permits and other database sources showed only "HTTP 413" with advice to retry, which cannot help. As before, the over-limit answer is not used and any earlier copy stays on screen with its age.
- Release verification (refactoring plan R7): speed and memory at the plan's sizes were measured against 7.08, what staff see in every view was compared with 7.07 (before the refactoring) in eight situations, and every load limit was checked at its edge. The results and the checks still to do on a city computer are in the developer documents. No other change to what staff see.

## 7.15

- Maintenance (refactoring plan R6, last step): what the connection checks (`--diagnose` and **Report a problem**) say about each report, the database and the Inspections section moved into their own program file, `diagnostics.py`, which ships with every release. The checks, their order and their wording are unchanged. The server itself now keeps only start-up, shutdown and answering requests. No change to what staff see.

## 7.14

- Maintenance (refactoring plan R6, second step): the rule that decides whether a report comes from the database or the report server, and the checks a database answer must pass before it is used, moved into their own program file, `source_fallback.py`, which ships with every release. The order of tries, the messages and the time limits are unchanged. No change to what staff see.

## 7.13

- Maintenance (refactoring plan R6, first step): registering the database sources and describing each one moved out of the server into its own program file, `source_registry.py`, which ships with every release. No change to what staff see.

## 7.12

- Maintenance (refactoring plan R5): every data source now has one definition on the server (its query, key, fields, time limit, load policy and checks), and the page's expectations of each source are checked against it before a release. Every view declares its settings in one place; no other part of the page checks a view by name. A test-only view is added, shown and removed without changing any other view. No change to what staff see.

## 7.11

- Maintenance (refactoring plan R4): a refresh does less repeated work. Day counts for ages are remembered between refreshes, each record's view membership and search text are worked out once per refresh, and the search text is no longer copied into every row of the page. Support details show how long each redraw step took. No change to what staff see: a refresh with one changed report now ends exactly as a fresh load of the same data would, in every view, the Copy list and print.

## 7.10

- If a refresh removes the record whose **Full details** are open, the window says "This record is no longer in the report." for Site Plan records, matching its title. Before, it said "permit".
- Maintenance (refactoring plan R3): a row's age, date, warning colour and sort order now come from the record and the task the filters picked, found by record number, not from values stored on the page. Refreshes and switches between views and sections keep every choice that still applies. A Site Plan choice with no open tasks left stays and matches nothing. No other change to what staff see.

## 7.09

- When a filter matches a permit's second open task (for example the Local Historic review rather than the Landmark one), the row's date, age, sort order and warning colour now come from that task, as the copied list and **Full details** do. Full details marks the task with **Shown in the list**.
- Site Plan readiness is worked out once per refresh and the list, Full details, My work and the data checks read the same answer, so reopening one LM subtask removes the ready mark everywhere at once. Missing or conflicting subtask evidence never counts as ready. (Refactoring plan R2.)

## 7.08

- Maintenance (refactoring plan R1): adding a database view now checks its query and timeout settings before anything is registered. A failed attempt leaves nothing behind, so a corrected retry works without restarting. No change to the shipped views or to what staff see.

## 7.07

- **Site Plan Review** covers open records from the past calendar year by opening date in both SQL paths. Report-server and downloaded copies show a coverage warning. No new deadlines.
- **LM Agency Verification** shows completed subtask counts and a **Check LM workflow** queue for incomplete or conflicting evidence. Only an active, unfinished parent with all reported subtasks explicitly complete qualifies. Check any loaded copy against Accela.
- **Open work** keeps saved staff and department choices even when no tasks match. Dates, age, sorting and Copy list follow the displayed task. A previous action alone does not assign open work.
- [City checks for the expanded window](docs/RELEASE_ACCEPTANCE.md#site-plan-review-707) remain pending.

## 7.06

- **Create Email** opens a single, wider editor. Edit recipients, subject, message and signature together. Check the formatted draft in Outlook before sending. The separate Template Studio keeps its sample preview.

## 7.05

- [Template Studio](docs/EMAIL_TEMPLATE_STUDIO.md#last-completed-inspection) groups the last inspection date, type, status / result and notes. Notes are for the message only. Staff review the matching result comment before inserting it.
- The inspection summary adds an optional inspection ID. Only drafts that request notes use the existing one-permit inspection lookup. Missing or mismatched notes require staff input.

## 7.04

- Online Permits separates **At Permit Issuance** from **Ready to issue**. Rows, details and copied lists use the same decision. Conflicting issuance evidence and invalid counts require verification.
- If Active workflow cannot verify queue membership, Online Permits pauses the list and offers a retry. Other views remain available.
- See the next action and age basis, choose unassigned items, sort by age and filter Left at Intake by record status. Intake history explains why its totals can differ from queue counts.

## 7.03

- **Needs Next Inspection** offers a new optional Create Email choice, **Need Inspection - Follow-up**. It gives the last inspection date, how to call the office to schedule, and links to the online portal and the inspection scheduling video. The view's usual default is unchanged.

## 7.02

- Email Template Studio can name, save and reuse public HTTPS links. Exports include only links used in selected messages. The dashboard and Outlook share the reviewed destinations.
- Every template offers the same field list. Staff fill missing record details before opening an email. Payment paragraphs require a positive balance.

## 7.01

- The offline Email Template Studio lets the maintainer prepare and check wording for individual views. Reviewed additions become optional choices at build time. This release keeps all existing defaults and includes no new staff wording.
- Drafts with an unfinished `[REQUEST]` field require staff to fill it in first.

## 7.00

- **Create Email** opens a preview with editable wording, To, Cc, Bcc, public links and an optional local signature. Open an unsent formatted draft from the Windows desktop app or download an email file. Plain text remains available. Always review and send in Outlook.
- Issued permits and requests for missing information no longer suggest a review acceptance. Intake uses its own balance. Unresolved fields block a draft.

## 6.99

- **Issued Permits** opens faster on large lists. It reads XML attributes with less overhead and builds fewer hidden fields. Reports that finish together share a list update. A slow connection still lets the available data appear.
- The separate **SQL verification kit** can measure a first and repeat run, rank queries and save a timing summary. It runs on demand on an authorized city PC.

## 6.98

- **Online Permits shows who the Intake task is assigned to** (maintainer's request). The Intake, Needs Information and Left at Intake rows read "Intake: <name>" with the person Accela assigns the Intake task to, and **Filters → Staff** lists those names. Before, every intake row showed nobody, even when Accela had someone assigned. A record nobody is assigned to still shows a dash. These rows are still not counted as anyone's review work in My work.

## 6.97

- **Refresh one source** updates one report while you keep reading. Slow reports show how long they have been loading. An unchanged report can reuse its in-memory copy after the server checks it.
- **Keep your place** when records move during a refresh. The list keeps opened batches, and Full details keeps the same contact choices and keyboard focus when possible.
- **Report a problem** keeps a cleared permit field empty, follows the latest permit when the field is untouched and uses the preview for the draft or copied text. Server warnings omit upstream error text and handle Windows paths with spaces.

## 6.96

**Online Permits** also leaves out permits worked in Zoning or Sign/Letter (maintainer's request). No queue lists a permit that the Zoning or Sign/Letter view lists, as 6.95 already did for Building Code. Historic permits still appear, for example in Ready To Issue, when they qualify.

## 6.95

**Online Permits** lists only the permits its clerks work (maintainer's request):

- **Building permits only.** Every queue (Intake, Needs Information, Ready To Issue, No review needed and Left at Intake) lists BLD records only. Zoning sign permits at issuance no longer appear in Ready To Issue or No review needed.
- **Never a Building Code permit.** No queue lists a permit that the Building Code view lists. Ready To Issue already left them out. Now the other queues do too: for example, a record with a Building Code review that still has an open Intake task no longer appears in Left at Intake.
- **The chip counts follow the same rules as the lists.** A count now waits (**…**) until the main report has loaded, because that report tells which permits are in Building Code.

## 6.94

**Report a problem** now collects what is needed to fix a problem without a follow-up call (maintainer's request), and is also the place to suggest new features:

- **Guided questions.** Choose the kind of report (an error, wrong or missing information, slow, hard to use, an idea or request, something else). The questions change to match: what you were trying to do, what you expected, what happened (for an idea: what would help and how you do it today). It also asks how often it happens, how much it affects your work and which permit it happened on. The permit last opened in **Full details** is filled in, and can be cleared. The error screen opens it as an error report.
- **Where you were and what you had chosen.** The report adds the search, cards, queue, staff, groups, task type and the count shown. On Inspections it adds the day, inspectors, category, status, sort and folded groups. Search text and staff names are included only while **Include my search text and the staff names I filtered by** is ticked.
- **What you just did.** The last 25 actions, with times: the buttons and lists used (by their names, never what is in a permit row), view changes, reports that failed and page errors.
- **More of the dashboard's own state.** It adds the incomplete-information notes for the view, how each failed report failed (stage and HTTP code), local time beside UTC, whether it runs in the desktop app, how long the page and server have run, the data source settings, theme, density and saved filters. It also adds the dashboard program's last 20 warnings, with paths, addresses, quoted values and user and computer names removed before they are kept.
- **Counts of use on this computer** (which views are opened and which buttons are used most, counts only), so reports and ideas show where staff spend their time.
- **The connection checks start on their own** when a report the open view needs has failed.
- A screenshot tip (Windows+Shift+S, then paste into the email), and a **What will be sent** preview that can be folded.
- Support details says "local server (backend not stated)" instead of "not established" for an answer that does not name its source. The browser line also recognises Chromium builds without their brand name.

## 6.93

- **Online Permits** warns about missing data behind queue counts and loads Intake when reopening a saved No review needed queue. Counts waiting for data show **…**. An empty list also warns when its data gets old.
- **Issued permits** flags how many listed permits lack an inspection summary, even when the query succeeded. A repeated summary is refused. Missing results stay unknown.
- **Earlier day** checks changed inspection types within the same inspector, parent record and site. This speeds up comparisons while keeping the same matching rules.
- **Inspections** prints all matching earlier-day results even when groups are folded. Saved filters wait for inspections to load. A notice explains when the browser cannot save a change.

The developer kit now checks audit options before running queries. It includes contacts with blank optional fields in duplicate and coverage checks, isolates unreadable answers and protects saved baselines after failed or narrower runs.

## 6.92

Staff experience (maintainer's request):

- **Incomplete information is flagged.** A yellow note beside the count says when the open view may be missing something, and what: its own data, or anything it reads alongside (for example the inspection summary or contacts in Issued permits, or the Assignments list in Sign/Letter). It covers data that is still loading, failed, could not be refreshed, is more than four hours old or is limited, and the note's tooltip says what that data is used for. A view tab is now also marked when such data failed, not only when the view's own data did. The note goes away once everything has loaded.
- **Inspections keeps your place on refresh**, now to the inspection at the top of the screen, even inside one long inspector list where a result above it was entered (6.90 kept only the group in place).
- **Collapse all / Expand all** in Today's routes and Earlier day's results fold or open every inspector group at once; groups a later read adds follow the choice. Earlier day's results' groups now fold by their heading, as Today's routes' do.
- **Optional personal defaults for Inspections**, on this computer only: **Save my choices** remembers the inspectors, category, status, sort and Hide completed; **Open the dashboard here** opens on Inspections instead of the permit lists. (The permit lists' **Save my filters** already keeps each view's filters and the view to open on.)

## 6.91

Maintenance release: nothing staff see changes. The dashboard's rules for completed, active and outstanding work now come from one place, and inspection results are read once per refresh instead of twice; screens and counts are the same as 6.90.

- **Developer kit: every query checked at once** (`tools/sql_dev.py audit`; developers only, nothing staff see changes). Offline, and in CI, every registered query is checked for structure, its contract columns, a declared row key, table aliases that clash without regard to case (the error 1011 that broke Today's routes in 6.85) and column qualifiers that name no table. On a city PC, `audit --live` asks SQL Server to compile each query without running it, then runs it once and reports the sign-in, query, row-reading, transfer and check times separately, the rows, each column's SQL type, rows that repeat the row key and companion permits missing or extra. `--write-baseline` / `--baseline` record and compare columns, types, rows and times: a column removed or a type changed with no change to the query is reported as a problem, a much slower query or far fewer rows as a warning. Every query's result columns and key are now listed in `docs/SOURCE_MANIFEST.json`, and tests hold the page's row keys and columns to them. The database script adds the timings and types only when the kit asks (`REPORT_SQL_PROFILE`); staff answers are unchanged.
- **Shared definitions of completed, active and outstanding work.** An inspection's states (completed, outstanding, resulted, cancelled) are defined once in `arrival_actuals.py`, and a workflow task's states (completed, active, outstanding, set aside) and inspection outcomes once in the new page partial `src/js/31-work-states.js`. Site Plan, Issuance, Assignments, Historic, the issued queues and Today's routes read them instead of keeping their own copies; tests hold the fixed SQL to the same definitions, and fail if a file keeps its own copy. Each entered inspection is now read once per answer instead of twice (`entered_results`, today's later stops). The answers are unchanged (the render goldens did not move).
- **Performance regression tests**: report parsing, categories, the issued queues and the inspection reads are checked to grow in step with the rows (four times the rows must stay well under eight times the time; a quadratic control proves the check would notice).
- **Source contract tests before more views**: every synthetic database fixture must pass the server's own answer checks, use only columns its query returns and repeat no row key (`tests/test_source_fixtures.py`). It found the issued-contacts row key was not unique (every person contact sorts as 3); the key now names every identifying column. The issued and intake fixtures gained the columns their contracts list.

## 6.90

- Today's routes and Earlier day's results defer layout of offscreen inspector groups. The board reserves space based on the filtered rows and keeps your place on refresh. Search, Copy list and Print still include matching inspections beyond the screen. Printed routes also keep rows together across page breaks.

## 6.89

- Today's routes uses the displayed status for filters, search and Copy list. Failed results reads are visible even with projected times off. A completed inspection no longer gets a new forecast when its result time is missing or unreliable.
- Earlier days flag cleared route orders. An inspection without a projection cannot take another stop's time on the same permit. Search and inspector choices stay in sync across views and dates.
- Sign/Letter can show letters when only Assignments loads and warns when that list is missing or stale. Full details identifies zoning letters and labels the task date used when there is no intake date.

- **Earlier day's results: AM/PM slips stand out** (maintainer's request). Every entered time that looks like an AM/PM slip (before 6:00 AM or from 7:00 PM) is listed in its own **AM/PM** group, first, with an Inspector column, and the whole row is highlighted. It is no longer repeated in its inspector's table; the inspector totals are unchanged. Copy list puts these rows first too.

## 6.88

Fixes from a review of recent changes:

- **Zoning Letters with more than one open Zoning Review task** (for example a second review cycle) showed the status of whichever task the list returned first. They now show the most recent one, as permits from the report do, and are aged from the earliest of their tasks.
- **Manual** is hidden when the dashboard is opened straight from its file (with no server there is no manual to open), instead of leading to a missing page.
- The server answers a `HEAD` request for the manual the way it answers `GET`.

## 6.87

**Zoning Letters and the user manual** (maintainer's requests):

- **Sign is now Sign/Letter.** Zoning Letters (record numbers starting `ZONZL`) are listed there beside sign permits, badged **Letter**. They are not in the active workflow report (its view lists none of them), so the dashboard builds each one from its open **Zoning Review** task in the live task list: address, description, Zoning Review status, last action, current assignee and comments. They have no contacts or balance on the page, and a letter leaves the list when its Zoning Review task is finished. The view's id stays `sign`, so saved filters keep working. No query changed.
- **Manual** button in the header, beside Report a problem: opens the staff user manual in its own window. The manual is now built into every release (it matches the installed version and needs no network or shared drive).

## 6.86

- **Fix: Today's routes failed to load in 6.85** ("Today's inspection routes could not be read"). The new route query named the permit table `A` and the address lookup `a`; SQL Server treats those as the same name (error 1011). The address lookup is now `ad`, as in the completed-inspections query, and a test now refuses two table names that differ only in case. **Rerun the SQL kit's `route_day` check on a city computer before deploying.**

## 6.85

**Today's routes read straight from Accela's inspection table** (maintainer's request):

- **Resulted inspections stay on the board.** Accela clears an inspection's route order when its result is saved (on December 14 every resulted inspection had lost its order, at the moment the result was entered), so they used to drop off Today's routes and the Actual arrival, Status and Notes columns stayed mostly empty. They now stay at the top of their inspector's list, in the order their results were entered, marked **Resulted; route order cleared in Accela**, with no stop number or projected time. The other stops keep their numbers and their projected times. Nothing is stored outside Accela.
- **Routes come from `G6ACTION` itself**, not the `V_INSPECTION` view, with the same rules. The view's route order is `G6ACTION.G6_REC_TYP`; the view joins request and result comments without keeping one of each, so an inspection with two such comments could appear twice and stop the whole day's routes from loading. The completed-inspections query reads the route order and scheduled day from the same row instead of the view. **Both queries changed: rerun the SQL verification kit on a city computer before deploying.**
- The intake notes are corrected: `G6ACTION` does have a route-order column (`G6_REC_TYP`).

## 6.84

**Today's routes: what the inspector entered** (maintainer's request):

- **Three new columns** after Projected arrival: **Actual arrival** (the result time the inspector entered in Accela), **Status** (the entered result, else the route's status, Scheduled until then) and **Notes** (the inspector's result comments). They fill in through the day as results are entered; the projected time stays beside them, dimmed, for comparison. Copy list adds Actual Arrival, Status and Notes (its own explanations are now "Projection Note"), and the search reads the notes.
- **Notes come from the completed-inspections query**, which now also returns each inspection's result comment (the same "Inspection Result Comment" rows an issued permit's Full details shows; one per inspection, trimmed to 300 characters). **The query changed: rerun the SQL verification kit on a city computer before deploying.** Notes are shown on the page only: they are not part of approvals and not kept in the accuracy history.
- Entered results are now read whenever today's routes are, not only when a projection model is published, so the new columns work without projected times.
- **Tighter columns.** Each column is only as wide as its contents, with Notes taking the rest of the row; the column names stay aligned with every row.
- **How close were the projected times?** is removed from the bottom of Today's routes: the actual arrival beside each projection replaces it. (This computer still keeps its shown times; Earlier day's results compares any past day.)

## 6.83

**Inspections and the header** (maintainer's requests):

- **Report a problem is in the header**, beside Refresh data and the display settings, in every section. It was inside Support details at the foot of the page.
- **Earlier day's results compares a result entered in the same minute as one at another site.** It used to be left out as "Same minute as an inspection at another site"; it is now compared with its projection like any other and notes "Same minute as another site" under its time. Training on approved days still leaves such stops out, since their entered time is probably not the arrival.
- **Projected, no result entered** highlights a stop whose status is no longer Scheduled.
- **Inspectors come from the inspection itself.** Earlier days take each result's inspector code and name from that completed inspection (the completed-inspections query now returns its `GA_FNAME` / `GA_LNAME`, staff names only). Today's routes take the code from the same inspection record as the name (`GA_USERID`, the column the results and the model's training use), with the route view's code only when that record has none. **Both queries changed: rerun the SQL verification kit on a city computer before deploying.**
- **Today's routes, new columns** under each inspector: Permit, Site address, Inspection type, Category, and Projected arrival last, with column names over each list. Category is one of Building, Plumbing, Electric or HVAC (as in Earlier day's results); the Category filter and Copy list use the same four.
- **Inspections search works like the permit lists'**: each word must appear somewhere in the inspection (permit, address, inspector, type, category or status, in any order), the words are marked where they appear, and the one search box applies to both Today's routes and Earlier day's results. It used to match only one exact phrase in the permit, address, inspector or type, on today's routes only.
- **The Inspections section looks like Building Code Review**: one white bar across the top with the Today's routes / Earlier day's results switch and that view's choices (same buttons, lists and search box), then the freshness line with Refresh inspections, Copy list and Print, then the lists at full width.
- **Less technical text.** The box above Earlier day's results (the model name, its hash, "calculated again from the route sheet") is gone; what the columns mean is in their tooltips. Today's box no longer lists the model, its calibration day or how travel is measured; it keeps the notices that change how far a time can be trusted.

## 6.82

**Earlier day's results, reorganized** (the approved layout):

- **Names only.** Inspector headings, the summary table, the Inspector list and the "Projected, no result" list show the inspector's name, not the Accela code (the code appears only when no name came with that day's routes). Inspectors are listed by name.
- **A missing name fixed.** When an inspector's stops spelled the name differently (for example one stop with the surname only), the route had no name at all. The route now takes the full first-and-last name, then the most common spelling, so the name always shows.
- **New column order** in each inspector's table: Permit, Site address, Inspection type (still noting "Was …" when the type was changed on site), Category (only Building, Plumbing, Electric or HVAC), Projected arrival (with its window), Actual arrival (when the result was entered), Difference, Inspection status (exactly as Accela records it), and last Within / outside ("Within", "Outside by N min", the reason an entered time could not be used, or "No projection").
- Inspections with no projection now sit in their inspector's own table; the separate "Entered, no projection" list is only for results entered with no inspector.
- A row more than 300 minutes from its projection (either way) is highlighted in red.
- The summary table ends with an **All inspectors** total row.
- The **more than 45 min outside**, **entered, not compared** and **projected, no result** cards are now filters (the same as **Show**; press again to show everything). **Show** gained **Projected, no result**. The summary always covers the full day.
- **Copy list** follows the new order with the inspector's name first, and includes the projected stops with no result when they are shown.

## 6.81

Final deployment review of 6.77–6.80:

- Live progress reuses the entered visit for another inspection at that same address, without inventing a new drive/site duration. Low-confidence windows use the full route's visit count. The three-minute transition policy and model schemas 1/2 remain compatible.
- Accuracy excludes already-resulted and same-minute-or-later responses; bounded distinct forecast revisions retain the latest eligible forecast through delayed result reads. Damaged local history is ignored safely. Scores wait until at least two calendar days and after the following city working day; older cached scores are recomputed once under the corrected policy. First loaded is no longer labelled Morning.
- Accuracy and historical comparison reads have separate bounded channels, so slow past-day queries cannot hold today's board lock. Duplicate requests return actionable busy messages. Accuracy stops starting further queries after its read budget.
- Earlier-day type-change fallback requires the same inspector, Accela parent and site, different types and an unambiguous match on both sides. Unusable results cannot steal a candidate. Zero-result inspectors stay in summaries/filters. Outside-window distances round upward and flags use the actual boundary.
- The page rejects wrong-day comparisons, duplicate/incomplete identities, unsupported models and inconsistent summaries. Completed-result and route budgets stay separate. Retry/refresh messages identify what is still being read.
- [Deployment checks](docs/DEPLOYMENT_CHECKS_2026-12-14.md) separate automated evidence from pending city acceptance. No live SQL/SSRS/Accela, staff deployment, model activation or source/query change was performed during the review.

## 6.80

- **Earlier day's results skips city holidays.** The view now opens on the previous working day, skipping weekends and City of Madison holidays (the Monday after Christmas 2026 opens on Wednesday the 23rd; the Monday after Thanksgiving on the Wednesday before). The server uses the same holiday rules as the page's business-day counts, including Ho-Chunk Day, Christmas Eve and New Year's Eve, a Sunday holiday observed on Monday and a Saturday holiday closing no weekday. A test holds the two copies of the rules to the same answer for 2020-2045.
- The maintainer's `approve` command waits for a day's next *working* day the same way (the Wednesday before Thanksgiving can be approved from the Tuesday after, since its late results are entered on Monday, unless `--recent` is given).
- **Report a problem** now says whether today's Inspections read also read the entered results ("results read" or "results unavailable").
- Upkeep: the earlier-day view and training now share one rule for which entered times are usable, so a stop is never given different reasons in the two places; an unused Inspections setting and an outdated settings comment were removed; the "Projected, no result entered" filter was simplified (no change on screen); **Copy list** in the earlier-day view now says it copies the completed inspections shown.

## 6.79

**Earlier day's results**: the emailed morning comparison spreadsheet, now in the dashboard. In the Inspections section, switch from **Today's routes** to **Earlier day's results**:

- It opens on the previous weekday (Friday on a Monday); pick any day in the last 62 days with **Day**.
- The day's route sheet is projected again with the model in use now (the view names it), so every computer shows the same numbers whether or not anyone had the board open that morning. Each completed inspection that day is matched to its projected stop: the same inspection first, then, when the type was changed on site, the projected stop of the same inspector at the same site (marked "Was Final" and so on).
- Summary cards: completed inspections, matched, share within the window, outside the window, average difference (entered minus projected; positive means later), average miss, more than 45 minutes outside, entered but not compared, and projected with no result. Then one row per inspector, then each inspector's inspections: entered time, projected time and window, difference, Within or Outside by N minutes (red past 45), address, permit link, type and result.
- Below them, **Entered, no projection** (not on a projected route, or a route without times) and **Projected, no result entered**. An entered time that cannot be used (no AM/PM, an AM/PM slip, entered on another day, cancelled) is listed with the reason and left out of the figures.
- **Show** narrows the list to outside the window, more than 45 minutes outside, or no projection; **Inspector** to one person. **Copy list** copies the shown inspections in the spreadsheet's columns for Excel; **Print** prints the view.
- New `/arrival_review.json` (loopback only). It reads the existing route and completed-inspection queries for the chosen day: no new query and no new permission.

## 6.78

The Inspections board now follows the day, and keeps score:

- **Live progress.** Each read of the board (every ten minutes, or **Refresh inspections**) also reads today's entered results, through the same checked completed-inspections query the trainer uses. A stop with a result shows **Done** and the time the result was entered. The stops after an inspector's latest entered result are projected again from that result (its learned site time, then the calculated drive), instead of from the morning's guess. A route stop before that result with none of its own says **No result yet** (probably done, not yet entered) and keeps its morning time. The inspector's heading says how many results are entered and which one the later stops follow.
- Nothing moves because the clock moved: a route whose results are entered late keeps its morning projection rather than inventing a delay. Results that look wrong (no AM/PM, dated off their scheduled day, cancelled, two distant sites in one minute) are ignored, as in training.
- Only street-model packs (6.76 onward) project from a result; the older reference engine keeps the morning projection. If the results cannot be read, the board says so and keeps the morning projection.
- **How close were the projected times?** A new panel under the board compares the times this computer showed with the entered times for the last ten days kept: for each inspection, the first time shown ("Morning") and the last one shown before its result was entered ("Latest"). Only times shown before the result count. The figures are the average miss, the share within 15 minutes, the share inside the window, and whether the times were usually early or late.
- Each person's computer keeps these in its own `arrival_history` folder beside the model's saved copy (outside the release folders, so updates keep them): inspection keys, inspector codes and minutes only, no addresses, permits or names. Days older than 120 are deleted. A day's score is final, and kept, two days later, because results are often entered late.
- New `/arrival_accuracy.json` (loopback only, like the other Inspections answers). No new query and no new database permission.

## 6.77

**Nothing changes on screen until the maintainer exports and activates a new model.** Training corrects the early projections seen in the first city run (6.76 street model, 2026-12-13: 17 minutes early on average over ten held-out days):

- Two day rules are now fitted on the training days instead of fixed: extra minutes per visit that the site-time tables and drive leave unexplained (lunch, meetings, visits without coordinates and inspections added during the day, which the morning board cannot know about), and the end-of-day compression point, which was fixed at 3:15 PM although recorded days often run to 3:30-3:45 PM (now one of 3:15, 3:30, 3:45, 4:00 or 4:15 PM). Both are chosen for the lowest average error on route-sheet visits, as the morning board projects them; `train` prints the fitted values.
- `train` prints a second score table first: **as the morning board projects** (route-sheet visits only, added inspections unknown), beside the existing replay of every recorded visit. Compare models on the board table.
- `train --export VERSION --refit` scores on the held-out days as before, then refits on every approved day (the held-out ones included) and exports that model, so staff get the most recent weeks. The pack records "holdout-then-refit"; its scores describe the scored fit.
- Training runs much faster: the street-route cache now holds a whole training run (it held 2,048 trips and never reused one).
- 6.76 street packs (schema 1) keep loading and projecting exactly as before. Update every client to 6.77 before activating a 6.77 export: 6.76 refuses it and keeps its last good model.

## 6.76

- Integrates the street-network model into staff arrival predictions through a distinct, checked engine contract. Travel uses the quickest mapped route first, calculated at the written speeds and departure-time factors, with **three minutes per transition**. Missing/off-map legs use an explicit estimated-drive fallback.
- Consecutive inspections at one address remain separate rows but share one arrival/visit, without duplicated travel or transitions.
- `train --export VERSION` writes immutable, checksummed model/map/settings packs using the exact held-out-scored tables. `activate NAME` checks and atomically switches the model pointer; the same command can roll back. Ordinary `train` remains read-only.
- Map, settings and model share one content identity, deadline and atomic per-user last-good copy. Legacy reference packs keep their original calculations for compatibility/rollback. Old site tables trained with a different transition policy cannot be silently reused.
- The board and support diagnostics identify street-network travel and fallback coverage. No live traffic, city acceptance or accuracy guarantee is implied. See [city-workstation instructions](docs/INSPECTION_STREET_MODEL.md).

## 6.75

**Nothing changes on screen.** The maintainer can train the arrival model on approved days and see how it would have done:

- `python arrival_admin.py train --folder <arrival_model folder>` reads every approved day that still matches its approval, and trains a model that splits the time between two recorded visits into the drive calculated over the streets (6.74) and the time at the site, learned by inspector and inspection type. The first visit's time is learned by inspector and how many visits the day has, as before;
- it holds out the 10 most recent approved days with usable BI visits (`--holdout N` to change), trains on the rest, and prints how far its projections fall from the recorded times on those days beside the published model's: average and median error, the share within 15 and 30 minutes, the share inside the projection window, any lean early or late, and the first visit's error;
- it publishes nothing: staff keep the published model until the maintainer decides to switch.

Review corrections before the 6.75 merge:

- Approvals now bind the full inspection/parent identity, site, coordinates,
  eligibility and training fields. Earlier five-field approval entries are kept,
  but need explicit review/reapproval once before training. ResultType remains
  excluded as agreed. Approval history can grow past 400 days; that limit is per
  command. Updates use one writer and atomic, flushed replacement files.
- Same-minute visits select a stable inspection regardless of SQL row order.
  Street routing at a one-way junction permits the other legal exits/entries.
  Training calculates the written slowdown at inferred departure; ambiguous
  boundary gaps are counted and excluded, not learned as site time.
- Empty days do not consume holdout slots. The primary paired error report
  excludes added/unrouted visits as agreed, while keeping them in the full
  route calculation and reporting their count. All-visit candidate error and
  unprojectable published-pack coverage remain visible. This is recorded-order
  replay, not evidence of live route-sheet forecast accuracy. Empty predictions
  and invalid holdout requests are handled without fictitious stops or SQL reads.
- Report a problem names the visible Inspections section. Staff instructions,
  intake evidence, roadmap and remaining development plan reflect the live
  route release and the separate, unpublished street-model trainer.

## 6.74

**Nothing changes on screen.** Drive times for the arrival model can now be calculated over Madison's streets:

- a street map built from OpenStreetMap (`street_map.json`, kept in the arrival model folder, never in this repository) holds the drivable streets around Madison with their one-way rules; the lakes need no special handling because the streets go around them;
- a drive between two stops is the quickest street route at the approved speeds (residential 20 mph, collectors 25, arterials 30, highways 45 and the Beltline 55, or a lower posted limit), slower around noon and from 3:30 to 5:30 PM, plus 2 minutes per trip. Recorded inspection times are never used to set these speeds;
- `python arrival_admin.py streets --folder <arrival_model folder>` checks the map, and `drives --folder <folder> <day>` lists each inspector's calculated drives beside the recorded gaps (changes nothing). Nothing else uses the drives yet: model training comes next.

## 6.73

**Nothing changes on screen.** The maintainer can now review and approve the days of completed inspections the arrival model may learn from (only checked days ever train it):

- `python arrival_admin.py review 2026-12-11` lists that day's entries to check: likely AM/PM slips, times before 7:00 AM or after 5:30 PM, unreadable times, a result dated off its scheduled day, two sites at the same minute (two stops within 500 feet, or at one address, count as one visit), long gaps and cancelled statuses. A recorded order different from the route order is not flagged: inspectors are diverted and add inspections during the day; It changes nothing;
- `approve --folder <arrival_model folder> --from <first day> --through <last day>` records each checked day with a fingerprint of its inspections, times and inspectors; later approvals continue from the last checked day. A day can be approved only once its next working day is over, because results are often entered then (a Friday's on Monday); `--recent` overrides that when every result is already in. A day changed in Accela after approval is refused for training until approved again (`status --recheck` lists them). `exclude` / `include` leave single days out or back in;
- even on an approved day, training leaves out a stop whose recorded time is probably when the result was entered rather than when the inspector was there (maintainer's choice): an unreadable or AM/PM-slipped time, a recorded date different from the scheduled date, another site recorded by the same inspector at the same minute more than 500 feet away, or a cancelled status. Stops added during the day (no route order) are kept: they are real visits; `review` and `approve` say how many stops each day keeps;
- the approvals are kept in `approved_days.json` beside the published model: dates, counts and fingerprints only.

## 6.72

**Nothing changes on screen.** First step of moving the arrival model's calibration into the dashboard:

- a fixed, read-only query reads one day's completed inspections live from Accela (the "Inspection Data - Actual Results" report's population: Building and Zoning records, neither Rescheduled nor Scheduled), with the completed time as entered, the scheduled day and route order, and the same address and coordinates the route query uses. The server reads it; the page never does. Nothing uses it yet: model training (only on days the maintainer has checked) comes next;
- `--diagnose --database` gains a count of yesterday's completed inspections (counts only).

## 6.71

**Projected travel between stops uses Accela's own address coordinates.** No geocoding list is needed for the Inspections times:

- the live route query also reads each stop's address coordinates (`B3ADDRES.B1_X_COORD` / `B1_Y_COORD`, a city grid in feet). Over four weeks, 2,243 of 2,362 routed stops (95%) had them;
- when both stops of a travel leg have coordinates, the distance (near / mid / far) is measured from them, with the same mile limits as before. Otherwise the old path applies: the model pack's geocodes, then the house-number difference;
- the connection checks' distance counts gain "by Accela coordinates";
- the coordinates stay on the server; the page never receives them.

## 6.70

**The Inspections section appears, with today's routes read live from Accela and projected times once a model is published** (roadmap IA1; everything on by default at the maintainer's request: expect some rough edges):

- a fixed, read-only query reads one day's Building inspections that have a route order, live from Accela through ERDBPROD (the same population as the "Inspection Route Sheet For Projection" report, verified on a city PC in the IA0 intake). The server reads it; the page never names it;
- it is on by default: the release's `launcher_settings.ini` says `arrival_routes = live`. A computer that should not show the section sets `arrival_routes = off` in its own `settings.ini`. The 20-stop comparison with Accela (intake Q-7) is still to be done;
- stops sharing an order number are sorted by inspection number; two stops at the same address share an order without a note, and two at different addresses keep their times with the note "Same order as another stop; times may swap";
- **projected times are on by default:** a new setting, `arrival_times`, ships `on`. Times appear once a model pack is published to the `arrival_model` folder (inside `update_source`, or `arrival_model_source`); until then the section shows route order only. Set `arrival_times = off` to keep route order only even when a model is published (the model is still read and checked, so the connection checks say whether it would be usable);
- the connection checks' Inspections line now says, in plain words, where routes come from (live from Accela, off, or a test file), how the latest route read went (ok with its stop count, or the failure code) and how many minutes ago, how today's projected travel legs measured distance (geocoded, by house number, or unknown), and whether times are on;
- `--diagnose --database` gains a count of inspections on today's routes (counts only).

## 6.69

**Nothing changes on screen.** The connection checks in "Report a problem" (and `--diagnose`) gain one information line about the PowerShells kept running for database queries (roadmap PERF2: measure reuse before tuning it):

- how many were started, how often a query reused a waiting one, how many queries they answered, failed or timed out, how many were ended after sitting unused, and how many queries fell back to a PowerShell of their own; plus how many are waiting and busy now;
- counts only, since the dashboard started: never a query, a setting, a message or a time. The page keeps them only when every field is a whole number, and they never change the checks' result.

## 6.68

Inspection-arrivals correctness review (the live route source remains unverified;
the board is still developer-only with synthetic routes).

- Refreshed route reads and model fallback/recovery update their provenance even
  when the route and model hashes are unchanged. Duplicate route orders use a
  stable composite-identity tie-break before board rendering and calculation.
- A model with unknown calibration date no longer breaks status. Impossible
  calendar dates/times are refused. A single atomic last-good bundle preserves
  the prior model on an interrupted save; older paired caches remain readable.
- The page rejects incompatible engine/input contracts, mismatched stop/parent
  identities and wrong inspector/position placement. Unknown Madison date and
  future read timestamps cannot certify current predictions; calibration warnings
  refer to the model that actually produced the displayed times.
- An unanswered arrivals request has a two-minute deadline, so Refresh and
  automatic retries can recover while keeping an earlier read labelled honestly.
- The inspection-arrivals plan now contains remaining work only. The original
  design/requirement IDs are archived; the roadmap distinguishes packaged
  synthetic groundwork from live source integration and staff acceptance.

Staff manual follow-up (standalone guide; no dashboard runtime change): shorter
instructions, daily task links, corrected view/refresh/age guidance and new
Accela/email help. Generated manuals now have Previous/Next/Contents navigation,
full-guide printing and keyboard picture controls. Search-hidden body links and
printing after a no-match search are corrected.

## 6.67

**Report a problem stays usable when something is broken** (roadmap SUP1).

- **The connection checks no longer hang the dialog.** The page stops waiting after 3 minutes and says so; the checks keep running on this computer, and trying again a few minutes later picks up their result. Closing the dialog during a check lets it go, so a late answer never changes a report opened afterwards.
- **One run at a time, said plainly.** While a check is running (for example from another dashboard window), the button answers at once that it is already running instead of waiting behind it. A result from the last 5 minutes is reused and labelled with its age ("Earlier result, from a run 4 minutes ago").
- **Only answers of the expected shape are used.** Anything else is reported as "could not run (unexpected answer)", never printed as checks.
- **A report-server check is weighed against this computer's source setting.** Each check names its role: *primary* (the dashboard reads it), *backup* (used only if the database fails, source `auto`) or *unused* (source `database`). A failed backup is noted as "not needed now" while the page loaded that report from the database, and an unused one is never a fault; the summary line says what this means for the page. The `--diagnose` result itself is unchanged.
- The preview, the manual email step, the blank-recipient behaviour and the privacy of the automatic fields are unchanged.

## 6.66

More Inspections groundwork. **Nothing changes on screen for staff**: the Inspections section still appears only with a developer's synthetic route file, never with the shipped placeholder route source.

- **Diagnostics name the Inspections state.** `--diagnose` and the connection checks in "Report a problem" add one information line: which route source runs (`not_verified` until the route query is verified) and whether a projection model is usable, with its version, short hash, calibration date and whether it came from the shared folder or this computer's saved copy. Never a folder, file name or error text, and it never changes the checks' result.
- **Inspections board (developers):** each inspector's group folds from its heading (a real button; a refresh keeps it folded and keeps focus), a read that ends with a different result is announced once to screen readers, and **Copy list** copies the shown inspections (one row per inspection, not per permit) as a table for Excel or an email, with projected times only where the board shows them.
- The page section itself (6.65 follow-up, no version of its own): a layout section with its own board, shared reads every 10 minutes with bounded retry, the Madison-midnight changeover, change notices, filters, sort and print.

## 6.65

Groundwork for the Inspections section (projected inspector arrival times, `docs/PLAN_INSPECTION_ARRIVALS.md`). **Nothing changes on screen**: the section appears only once its route data comes from a verified database query, which waits on the route-day intake (`docs/SQL_INTAKE_IA_ROUTE_DAY.md`).

- **New program files** `arrival_engine.py`, `arrival_model.py` and `arrival_service.py` ship with the server. The engine reproduces the model lab's arrival predictor exactly on synthetic test routes.
- **Two new local answers.** `/arrival_status.json` (whether a model is available, its version, short hash, calibration date and where it came from) and `/arrival_predictions.json` (today's routes and projected times). The route source is a **placeholder** that answers "not verified yet", so the page shows nothing.
- **New setting `arrival_model_source`** in `launcher_settings.ini`: where the arrival model is published. Blank uses the `arrival_model` folder inside `update_source`. Each computer keeps a checked last-good copy in `%LOCALAPPDATA%\PermitDashboard\arrival_model`, used when the folder cannot be reached; a damaged or incompatible model is never used.
- **Developers only:** `PERMIT_DASH_ARRIVAL_FIXTURE` points the server at a synthetic route file for testing; the page labels such data as synthetic.

## 6.64

From a line-by-line reading of the larger files (the server and every page partial, the stylesheet and the page shell).

- **Data checks no longer flag Issued, Online Permits or Issuance records.** The "status not recognized" check was written for the reviews with fixed task fields (Building Code, Zoning, Historic) and was also run on records whose tasks carry their own status rules, so it reported problems that were not there.
- **My work and Team workload count reviews, not records.** An issued permit or an Online Permits record is not a review task, and it no longer appears as one.
- **A too-large answer names its own source.** When any source exceeded its safe load limit, the server and the page both said the *review history* was too large. Each now names the source that was (for example "The Issued permits data").
- **Ages say "days" where a view counts calendar days.** The Metrics drill-down and the age shown on a row said "business days" for views that count calendar days.
- **The server's start-up log names all three sources' settings** (it left out Site Plan).
- **Wording.** The Refresh button no longer says "SSRS" (the dashboard reads the database first), the loading and help text say the same, and the Site Plan report link no longer says it may be unpublished.
- **Housekeeping, no visible change.** The Site Plan view's two special cases are declared in its view entry instead of tested by id; one constant for the tracks review history covers; one cache-key helper for scoped requests; unused variables, parameters and a dead "last source" value removed; the stylesheet's My work rules merged and formatted like the rest (computed styles checked identical); misplaced or outdated comments moved or corrected throughout.

## 6.63

From a full consistency review of the code, configuration and documentation.

- **An older Python gets a clear message.** Python 3.14 has always been the minimum, but only `--diagnose` checked it. The desktop app and the installer now check before doing anything and say which Python the computer has and what to install, instead of failing later with a cryptic error or (under pythonw) silently. `MIN_PYTHON` is the one definition; a test keeps the launcher's copy and `Install_Dashboard.bat` in step.
- **Pull request checklist matches the current rules.** It names all three URL pairs, the source manifest, the lint step and the browser scenarios, and says that `BIND_HOST` never changes.
- **Housekeeping.** Duplicate test-harness export names removed; contributor line counts updated.

## 6.62

- **Future review tracks stay searchable.** The 6.61 refactor treated every fixed-field track as already indexed by the legacy record fields. New tracks again index their task label, displayed person, raw status and department by default. Existing views keep their search output.
- **Closing the worker pool cancels active queries.** Idle and active workers are retired, concurrent process startup is handled, and cancellation cannot launch a fallback query. Ordinary failures and timeout handling keep their established behavior; idle expiry and concurrency are unchanged.
- **Refactor guardrails.** Packaging tests discover missing local Python imports across staff and developer distributions. Staff ZIP creation waits for the complete browser aggregate, including Windows Edge. Architecture, contributor and developer-kit instructions reflect the current modules and accepted scope.

## 6.61

Nothing staff see changes. This release reorganizes the program so it is easier to maintain.

- **Two new program files ship beside the server.** `sql_workers.py` holds the PowerShells kept running for database queries (6.56). `report_cache.py` holds the short cache in front of each report. Both used to be in `serve_dashboard.py`. Installs and updates copy them like the other program files, and the server re-exports every moved name.
- **One way to start PowerShell.** The report fetch, the database queries and the database checks used to repeat the same start-up and failure handling. All three now go through one function, so each failure gives the same advice, and a new test checks that every program the app starts runs without a window.
- **Shorter, simpler functions.** The checks on a database view's parameters, the reading of a request's values and page position, the reading of a database answer, the connection checks and the server start-up are split into small named steps. Their behaviour and every message are unchanged.
- **One reader for every database answer (page).** The seven database sources (task list, issuance, issued permits and their contacts and inspection summary, intake, review history) each repeated the same ten steps to read an answer; they now share `parseSourceRows` and keep only their own row checks. Error messages are unchanged.
- **Plan, Zoning and Historic use the same row attributes code as every other track.** Each declares its values in `REVIEW_TRACKS` (`rowValues`), and one function writes every track's attributes. The attributes on each row are the same as before, in a different order.
- **Small shared helpers.** One `flashLabel` for every "Copied!" button message, one `openMailDraft` for the copy-then-open email flow (templates and Report a problem), and the coverage and review-history calculations split into named steps.
- **Developers:** the browser tests share one mail and clipboard stand-in (`captureMail` in `tools/smoke/common.cjs`); the active Building/Zoning permit condition three queries repeat is one fragment (`BUILDING_PERMIT_SCOPE_SQL`), and the text of every query is byte-for-byte unchanged; AGENTS.md's file map no longer carries version history.

## 6.60

- **Intake uses its own filed date.** A record also present in a review source no longer borrows that source's intake date for its intake age, date label, warnings or copied list. A missing filed date remains unknown. Other tracks keep their existing date policies.
- **Daily intake history records live observations.** Downloaded files, failed/old/refreshing answers and unrelated model rebuilds cannot create a fresh daily sample. Counts belong to the successful fetch day; Metrics updates after a new sample, including while already open. Invalid stored dates/count shapes are ignored, and nonnumeric count text cannot become HTML. Valid existing count history is retained, though earlier releases did not record its provenance.
- **Problem-report privacy wording is accurate.** Automatic diagnostics omit permit records and paths; the description is included as entered, with a reminder to review it before sharing. Nothing is sent automatically.
- **Planning and acceptance records are current.** The confirmed v6.49 desktop module correction is recorded separately from remaining cold-sign-in/other-account checks, and the relocated review link works in the no-Git kit.

## 6.59

- **A stuck database worker cannot bypass its query deadline through stdin.** Input and output pipes now run under the same timeout. Stopping a worker kills it before closing pipes, so shutdown cannot block while trying to write QUIT to a child that stopped reading.
- **Malformed worker answers use the fallback.** A response marker alone no longer makes an answer reusable: invalid envelopes and corrupt base64 retire that worker and retry through the existing one-process path. Valid SQL errors retain their original handling, and timed-out queries are not retried.

## 6.58

- **Copy list.** A **Copy list** link beside the permit count copies every permit the list matches as a table. That includes the rows not drawn yet behind **Show more**, in the order shown. Each permit has its number, address, description, staff, status, date and days, the same as on screen. It pastes into Excel as columns and into an Outlook message as a table. Contact names, phone numbers and emails are never included. A value Excel would treat as a formula (starting with = + - or @) is pasted as text.

## 6.57

- **Report a problem.** A new button in Support details, also on the error screen, opens a short form: what happened, and a **Run connection checks** button (the `--diagnose` checks without the database counts, usually under a minute). **Create email** opens a draft to the dashboard maintainer. The draft holds what was typed, the section and view, the browser and window size, the Support details lines, where any recent page errors happened, and the check results. It holds no permit records, names, file names or paths. The whole text is shown before the draft is made, and nothing is sent automatically. **Copy text** copies it instead. The address is `support_email` in `launcher_settings.ini`, set once before publishing; left blank, the draft opens with no recipient.
- **Developers:** CI runs every browser scenario in Microsoft Edge on Windows as well as Chromium on Linux (`SMOKE_CHANNEL=msedge`).

## 6.56

- **Database answers arrive sooner.** Each database query used to start a new copy of PowerShell and compile the row writer before it could run, on every Refresh and for every list. The dashboard now keeps up to two PowerShells running while it is open. Each one compiles the writer once and then answers query after query. The first is started as the dashboard opens, so the first list does not wait for it either. Queries that run at the same time still get their own PowerShell. One that answers wrongly is ended and the query is retried the old way, so a Refresh never fails because of this. Before reuse, a worker unused for 15 minutes is discarded; idle workers are also ended on shutdown. On a GitHub test computer this saves about a third of a second per query; on city PCs, where security software makes PowerShell slower to start, it should save more.
- **Developers:** `tools/powershell_timing.py` (Windows) times a PowerShell start, one query in its own process (with and without compiling) and one query sent to a running PowerShell. CI prints it on the Windows job.

## 6.55

- **The Ready To Issue count is right when the dashboard opens on an intake queue.** Ready To Issue leaves out permits listed under Building Code (6.45), and only the main report says which permits those are. A saved view that opened straight on Intake, Needs Information or Left at Intake never loaded that report, so the Ready To Issue chip counted Building Code permits too. The intake queues now load the main report as well, and the Ready To Issue chip shows "…" until it has arrived.
- **`--diagnose --database` counts each Online Permits queue.** Three new checks count Intake, Needs Information and Left at Intake with the same rules as the chips, so one run can be compared with the dashboard and with Accela. Together they equal the existing total (`db_intake_live`).
- **Developers:** CI runs the browser tests in four parallel groups; a final check named "Browser regressions" passes only when all four do. `tools/scale_audit.cjs` gains `SCALE_INTAKE=<records>`, which times the Online Permits tab at that size and fails unless the chip counts are exact and a failed refresh keeps the list.

## 6.54

Nothing staff see changes; this release reorganizes the program files so they are easier to maintain.

- **Two new program files ship beside the server.** `source_requests.py` holds the database views' source contracts, typed request parameters and page cursors, which were about 470 lines of `serve_dashboard.py`. `report_powershell.py` holds the three PowerShell scripts (report fetch, SQL query, database probes), which were about 400 lines of `report_scripts.py`. Both are fixed text, never read from the shared folder at run time, and are copied by installs and updates like the other program files. `serve_dashboard.py` and `report_scripts.py` re-export every moved name, so nothing that uses them changes.
- **Browser tests by area (developers).** The 129 browser scenarios move from one 3,160-line file into nine area files under `tools/smoke/` (sources, filters, screen, work, issuance, foundation, historic, landuse, accela). `node tools/browser_smoke.cjs` still runs them all; `node tools/browser_smoke.cjs historic` runs one area.

## 6.53

- **Age warnings in the Online Permits intake queues.** Ages are business days. **Intake** turns yellow at 3 and red at 5; **Needs Information** turns yellow at 7 and red at 10 (two weeks). **Left at Intake** is a clean-up list and is never flagged. The limits are in `CONFIG.INTAKE.AGE_LIMITS`.
- **Emails from the intake queues.** The office's approved **In Line For Review** email (the acceptance message) and a **Blank email** are offered for intake records. A Needs Information email waits for approved wording.
- **Daily counts in Metrics.** Each time the intake list loads, this computer notes that day's Intake, Needs Information and Left at Intake counts (kept 120 days, never shared or sent). The Metrics panel of the intake queues shows the last two weeks, newest first, and how much each count has changed since the first day noted, so the Left at Intake clean-up can be seen going down.

## 6.52

- **Search matches every word, in any order.** The search box looked for exactly what was typed, letters together, so "service ele" found nothing even though many BLDELE permits say "service". Each word typed (separated by spaces) is now looked for on its own, anywhere in the record (permit number, address, description, people, statuses, contacts), and a record is listed when it has all of them. Each word is highlighted where it appears.

## 6.51

- **Ready To Issue is now Online Permits.** The tab the clerical staff work, from Intake to issuance, has three main choices as chips above the list, each with its count: **Intake** (record status Online Submittal at an open Intake task), **Needs Information** (waiting on the applicant: Intake status Add'l Info Req'd or Application Incomplete, or record status Additional Info Required) and **Ready To Issue** (the permits at Permit Issuance, as before). Under **More**: No review needed (trial) and **Left at Intake**, the records whose status has moved on (In Process, Issued, Withdrawn, ...) with the Intake task still open, to close in Accela. Saved filters keep working: the tab's id is unchanged, and a saved Online intake view opens Intake.
- **The Online Permits tab loads the intake list** (one database query) so its chips have counts; Building Code and the other tabs still never load it.
- **One contact entry per person.** An online submittal often names the same person as its Applicant and as its licensed professional, so the Contact panel listed them twice ("... (Applicant)" and "... (GENERAL)"). Contacts with the same email (or, with no email, the same name) and the same phone are now one entry naming both types: "... (Applicant, GENERAL)". This applies to every view's contact list.
- **Historic shows one line per permit.** The task names ("Landmark Review", "Local Historic Review") and the second task line under a permit with both are gone from the list, and so is the balance due (staff request). The line shows the task that decides the permit's status and age. Full details still lists every task and the balance.
- **Accela links open in Permitting by default** (maintainer request; it was Enforcement). Someone who already picked a module in Support details keeps it; anyone whose account cannot open Permitting records can pick Enforcement or Licenses there.

## 6.50

- **Online intake queue (trial).** A new choice in the Ready To Issue tab's Queue list, for the clerical staff who handle both intake and issuance. It lists every BLD record (building, plumbing, electrical, HVAC) whose Intake workflow task is open in Accela, read live and loaded only while the queue is open. Two groups: **New submissions**, and **Additional information** (Intake status Add'l Info Req'd or Application Incomplete, or record status Additional Info Required). Nothing is excluded by record status or age (maintainer decision, December 11, 2026). Records that moved on without Intake being closed (Issued, Withdrawn, In Process, ...) are listed with their record status on the row, so staff can close them in Accela. Ages are business days, from the date filed until a status is set. The applicant, primary professional and application contact come with each row for the Contact button and email. Full details shows the intake facts. A new `--diagnose --database` check (`db_intake_live`) counts the records.
- **Each record view builds only its own rows.** Opening Online intake never builds the Issued permits rows, and the reverse.

## 6.49

- **Accela module names are matched whatever the case.** A module set as `?module=permitting` (lowercase) was saved and used exactly as typed. Every record link then carried `module=permitting`, and the Support details choice listed it twice ("Permitting" and "permitting"). A known module (Permitting, Enforcement, Licenses, or one in `MODULE_BY_PREFIX`) is now stored and linked in its proper spelling, and an earlier lowercase choice is corrected on the next load. An unknown name is kept as typed.

## 6.48

- **Choose a confirmed Accela module in Support details.** The maintainer's default Enforcement links returned HTTP 400 after using Workflow; changing only to Permitting restored the correct record and passed A → Workflow → B → A. The existing remembered override is now available inside the desktop profile through an Apply and reload control, and applies to record links across every view and Full details. Other profiles keep their default, and Use default restores it. This changes link context, not account permissions.
- **Accela tab reuse fails safely.** After an external record tab navigates internally, the browser can refuse further navigation from the dashboard. Retrying its old window name could fail again or leave a blank tab. The dashboard now bypasses that name and requests a fresh isolated tab for subsequent links. It keeps the external page separated from the local dashboard.
- **Uncertain desktop browser handoffs are visible.** HTTP/network failures no longer silently reopen Accela in the app's private browser profile. A recovery notice offers a copyable record link; repeated pending clicks share one request, and older failures cannot overwrite a newer attempt. Modifier/middle clicks in the app use the same handoff.
- **Support details distinguish a launch request from a loaded Accela page.** They contain only channel, outcome category and time. Record URL format, module, SQL and launcher defaults are unchanged. Own-account ordinary-Edge Workflow navigation passed with the Permitting override; the new desktop control, cold sign-in and other accounts still need targeted city checks.

## 6.47

- **Build only visible row details.** Issued views retain every record's filter, search and sort evidence, while building task/contact/detail controls for the drawn batch. Show more, search, queue changes and printing build the needed rows. Print includes every matching permit and restores the screen limit and memory afterwards.
- **Saved reviewer filters survive a switch between Issued and review views.** Reviewer availability now comes from the whole loaded model, rather than the currently constructed row family.
- **Nearby source answers paint together in issued views.** A 40 ms batch combines near-simultaneous completions without waiting for a slow companion; superseded loads cannot repaint over a newer refresh.
- **Less work per filter.** Queue regrouping skips records outside that queue, unchanged visibility is retained, queue totals reuse the selector snapshot, and header counts are cached for that snapshot/day. A failed inspection summary invalidates its queue-count state.
- **Sorting refreshes the drawn batch.** Reversing age order now draws the new first batch. Search highlights also apply to rows built after a view change.
- **Issued age tooltips use calendar days.** Their wording agrees with the calendar-day count, and the issued track honors its existing no-deadline policy instead of inheriting review warnings. Review policies are retained.
- **Metrics jumps reach later batches.** A requested capped row is drawn before scrolling and focusing it. Source SQL, readiness rules and timeouts are unchanged.

## 6.46

Issued permits shows its six queues as its cards, the dashboard is faster with the issued list loaded, and lost connections are retried and logged (staff requests).

- **Queues in place of the age cards.** The main Issued permits view no longer shows "Issued in the last 30 days", "Issued 31–90 days ago", "Issued 91 days to a year ago" and "Issued over a year ago". The six queues (Needs Inspection, Needs Next Inspection, Failed Inspection Needs Follow-up, About To Expire, Need Renewal Or Final Inspection, Expired Close Permit) now stand in their place as full-size cards with their counts; clicking one opens that queue. Inside a queue its own status cards stay, with the queues as a chip row above them to move between queues or back. "Issued date unreadable" still shows when a permit's issued date cannot be read (a data error to correct in Accela). A saved filter that ticked an age card no longer hides permits with nothing on screen to say why: a card the view hides never filters.
- **Faster with the three-year Issued permits list loaded** (staff report: slow, mainly in Ready To Issue and Issued permits). Measured on a test machine with 37,000 synthetic issued permits:
  - **Issued rows only in the Issued views.** The 37,000 issued permits were built as hidden rows on every view, so after Issued permits had been opened once, every view was slow (about 4 s to switch views). Their rows are now built only while an Issued permits view is open. Switching between Building Code, Zoning, Ready To Issue and the others, and searching there, went from 3–4 s to about 0.3 s; leaving Issued permits takes one rebuild of about 2 s.
  - **My work & team no longer loads the issued list.** It follows review tasks, which issued permits do not have, but it fetched all three issued queries and redrew every row (about 25 s; now under 0.5 s). This also meant three long database reads ran on opening My work, at the same time as the other reports.
  - **Refresh leaves the issued list alone unless an Issued permits view is open**; opening one again reloads it. A Refresh in Building Code after a visit to Issued permits went from about 20 s to about 3 s, and no longer re-runs three long queries.
  - **At most 1,000 matching rows are drawn at once.** A "Show more" bar below the list draws the next 1,000 (or all). Counts, cards, filters and search still cover every permit. Switching between the Issued permits queues went from 3–5 s to 1.1–1.5 s; searching there from about 6 s to under 2 s.
  - Filter controls are looked up in the filter bar, not the whole page, and per-view work skips rows it has already done.
- **Ready To Issue rows are quieter.** A ready permit no longer repeats "Balance $0.00, every fee invoiced, no holds and no other open tasks. Confirm in Accela before issuing." on its row; the Permit Ready To Issue card's tooltip still says what was checked. Rows held for a reason still say why.
- **"Failed to fetch".** This is the browser's message when the server closes the connection without any answer. Ready To Issue, Assignments, Issued permits and its contacts and inspection summary showed it on one computer while the other reports loaded. Three changes:
  - **Logged.** In the desktop app, the server has no console, so an unexpected failure while answering a request disappeared without a trace. It now goes to the log (its type and the place in the code, never request content), as does a browser that stops reading a large answer.
  - **Retried once.** The page now asks again after 3 seconds when a connection is closed with no answer. If the second try fails too, it says what to do (retry; if it repeats, reopen the dashboard and send support the newest log file) instead of "Failed to fetch".
  - **The window is not taken for closed while reports load.** The browser holds only six connections to the server. While several long database reads run, the page's every-20-seconds "still open" signal can queue behind them. A request still being answered now counts as that signal, so the desktop app cannot stop the server under a window that is waiting on its reports.

## 6.45

Filters that fit the view, and Ready To Issue without Building Code permits (staff request).

- **Reviewer names follow the view.** The Reviewer list (and "my name") now offers only the people who have a task in the selected view. A name that would list nothing there is not shown; before, it was any name from the whole Building Code Review section. The names are read from the rows with the filter's own rules, so a name offered is a name that matches. A name ticked in another view does not filter this one.
- **Zoning** no longer shows the **At Permit Issuance** card.
- **Historic** no longer shows the **Has approved tasks** or **Permit Ready To Issue** cards.
- **Ready To Issue leaves out every permit Building Code lists** (including those on its At Permit Issuance card), so a permit is worked in one place. Ready To Issue now holds the permits at Permit Issuance with no Building Code review listed (Zoning-only, Sign and the like). The No review needed queue is unchanged.

## 6.44

**Issued permits loads faster and waits longer**, and its queues show as chips (staff request after the three-year list timed out in the app).

- **Rows are written by compiled code.** The time the database answers took grew with the size of the answer (about 0.1 ms per value), which pointed to the step that turns each row into the page's XML. That step was a PowerShell loop; it now runs as a small C# routine that Windows PowerShell compiles when the query starts (nothing to install, no administrator rights). Where a computer does not allow compiling, the old loop still runs, with two fixes: column names and types are read once, and the size limit is checked every 256 rows instead of after every row. Both write the same bytes (a Windows test compares them). Every list read from the database benefits, the issued list, its contacts and its inspection summary most.
- **Up to 150 seconds** for the issued list, its contacts and its inspection summary (was 120). The page now waits 200 seconds, longer than the server's 150 plus its 30-second margin, so the server, not the page, says what went wrong.
- **Queue chips.** Issued permits and each of its queues show the six queues as chips above the status cards, each with how many loaded permits it holds. Clicking one opens that queue; clicking the open one returns to all issued permits. Queues chosen by their inspections show "…" until the inspection summary has loaded, never a misleading 0. The Queue list still works.
- **Names.** "Issued permits (trial)" is now **Issued permits**, and the **Issuance** view is now **Ready To Issue** (its id is unchanged, so saved filters still open it).
- **No warning sign on the section and view buttons.** A source problem is shown once, in the source badges and the notice under them; the button's tooltip still says what is wrong.

## 6.43

Issued permits: three years of permits, and two more queues (staff request).

- **Three years.** Issued permits now lists Building and Zoning permits issued in the last 1,097 days and not closed (was 730). That is three years plus a day, so the day exactly 36 months back is always included, even when a leap day falls in between. The "Issued over a year ago" card now runs to three years.
- **Two new queues** in the Issued permits tab's Queue list, each its own view (saved filters keep them):
  - **Need Renewal Or Final Inspection**: issued more than 24 and up to 28 calendar months ago.
  - **Expired Close Permit**: issued more than 28 and up to 36 calendar months ago.
  Each boundary day belongs to one queue only: a permit issued exactly 24 months ago stays in About To Expire, and one issued exactly 28 months ago is in Need Renewal Or Final Inspection. The month limits are in `CONFIG.ISSUED.QUEUES`.
- **Each queue has its own status cards**, like the review views' (In Line, Needs Review, ...), in place of the issued-age cards. Clicking a card filters to it, as elsewhere.
  - Needs Inspection: **Not scheduled** / **Inspection scheduled**.
  - Needs Next Inspection: **Nothing scheduled** / **Next inspection scheduled**.
  - Failed Inspection Needs Follow-up: **Failed 31–90 days ago** / **Failed over 90 days ago**.
  - About To Expire, Need Renewal Or Final Inspection and Expired Close Permit: **Never inspected** / **Inspected, nothing scheduled** / **Inspection scheduled**.
  - Before the inspection summary arrives, a permit sits under **Inspections not loaded**, never a guess. The Issued permits list itself keeps its age cards. A view's own grouping is the `regroup` entry in `REVIEW_TYPES` (`viewTasks`).
- **Room for about half again as many permits.** The answer limits rise to 90,000 permits (list and inspection summary) and 300,000 contacts. A larger answer is still refused, never cut short. At two years the queries took 62, 21 and 58 seconds; measured on a city PC before release at three years: the list (36,821 permits) in 82 seconds, the inspection summary in 27 and the contacts (70,137) in 80, all inside the 120-second limit.

## 6.42

- **Inspection details keep same-day results in the correct order.** Newest-first sorting now preserves the completion timestamp instead of dropping the time and falling back to the inspection ID. Explicit offsets are respected, missing dates sort last, and IDs break true timestamp ties. The displayed date remains unchanged.
- **Inspection-summary support details identify the database source.** The companion parser now retains its source marker, including empty answers, so a database response is not labelled as coming from the report server.

## 6.41

- **Assignment and action names stay independent.** When two staff share a first name, the last actor on a task no longer determines which person its ambiguous assignee means, or vice versa. Full and uniquely matched names still normalize, and matching actor fields across sources still provide same-action evidence. This preserves assignment filters, ownership and My work handoffs.

## 6.40

- **Historic lists unfinished Historic work.** A permit whose Landmark and Local Historic reviews are all approved or otherwise done no longer appears in Historic merely because it is awaiting Permit Issuance. A permit with another unfinished Historic review stays, including blank active and unknown statuses. Approved review facts remain available in Full details and the Issuance view. Historic counts, filters, saved views and Metrics use the same membership rule.

## 6.39

**The two-year Issued permits list no longer times out** (6.38 ran past the 120-second limit on a city PC). What you see is unchanged.

- **Finding issued permits starts from the date.** The query now reads only the Permit Issuance tasks completed as Issued in the last two years, then joins them to their permits. Before, it worked out the latest Issued date of every Building and Zoning permit Accela has ever issued, and only then applied the window. The permits and dates are the same (a test runs both versions on the same synthetic data and compares them). The contacts query uses the same search, so it is faster too.
- **Inspections are read in one pass, beside the list.** The inspection summary the four queues use (counts, the latest completed inspection, the next scheduled date) is now its own query, loaded with the view like the contacts. It reads the inspection table once for all listed permits, instead of twice per permit inside the list's query. The list shows as soon as it arrives. The queues and the "Last inspection" notes fill in when the summary arrives, and until then no queue guesses.
- Measured on a city PC before release: the list (28,755 permits) in 62 seconds, the inspection summary in 21 and the contacts (54,839) in 58, all inside the 120-second limit.
- **`--diagnose --database` says how long each check took** ("Took 48.2 seconds."), so a slow query can be found. New checks: `db_issued_inspections_live` (issued permits with a completed inspection) and `db_issued_old_form`, the same permits counted the 6.38 way. Its time beside `db_issued_live`'s shows what the new search saves; it will be removed once that is confirmed.

## 6.38

Issued permits: two years of permits, and four inspection and expiry queues (staff request).

- **Two years.** Issued permits now lists Building and Zoning permits issued in the last 730 days and not closed (was 90). The status cards split them by calendar days since issued: the last 30 days, 31–90 days, 91 days to a year, and over a year.
- **Four queues** in the Issued permits tab's Queue list, each its own view (saved filters keep them):
  - **Needs Inspection**: issued more than 90 days ago with no completed inspection.
  - **Needs Next Inspection**: the last completed inspection was more than 45 days ago. A permit with an inspection already scheduled still shows, and its row says when.
  - **Failed Inspection Needs Follow-up**: the last inspection's result is Failed, it was completed more than 30 days ago, and nothing has been scheduled since (a newer scheduled inspection would be the last one, and it has not failed).
  - **About To Expire**: issued 21 to 24 calendar months ago.
  The thresholds are in `CONFIG.ISSUED.QUEUES`. "Completed" means what Full details lists: an inspection with a recorded result (Approved, Failed, No Access and the like), not cancelled or rescheduled.
- **Each row says where its inspections stand** ("Last inspection Oct 24, 2026 (Approved, Framing)", "No completed inspections", "Next scheduled …"), and Full details' Issued section adds the counts. The query reads them with each permit: counts and dates, the latest completed inspection's type and result, and the earliest still-scheduled date (`ISSUED_SQL`, answer format 2). An older copy without them says it cannot confirm the queues.
- **Up to 120 seconds.** The issued list, its contacts and each `--diagnose --database` check may now run for 120 seconds (was 60); the page waits 150. The answer limits rise to 60,000 permits and 200,000 contacts; a larger answer is still refused, never cut short.

## 6.37

- **Sizing a longer Issued permits list.** New `--diagnose --database` checks, counts only: `db_issued_one_year`, `db_issued_two_years` and `db_issued_five_years` count the permits the Issued permits view would list over 1, 2 and 5 years (the same rule: Building or Zoning, issued, not closed, not void). The list itself still shows 90 days; these numbers decide whether a longer list is practical.

## 6.36

Issued permits: the Staff column names the assigned person, and Full details leads with inspections (staff request).

- **Staff on issued permits.** The Staff column was blank in Issued permits. It now shows the record's own "Assigned to Staff" from Accela (`BPERMIT_DETAIL.B1_ASGN_STAFF`, the person shown in Accela's record list, often the inspector), as a name from the staff table (`G3STAFFS`, first and last name only). When no name is found, the Accela user ID shows instead; nobody assigned shows a dash. The name goes through the 6.34 name matching, so the Staff filter and search find it like any other.
- **Full details for an issued permit** now has Inspections at the top, beside Contacts and email, and the Issued facts at the bottom. The Reviews table and the "Next action and team" block (with its "Reported team reviews" table) are left out in this view; other views are unchanged.
- **Days on an issued permit** is now calendar days since it was issued (weekends and holidays count), not business days. Today's permits show 0.
- New `--diagnose --database` checks (counts only): `db_issued_assigned`, how many issued permits have an Assigned to Staff, and `db_issued_assigned_named`, how many of those find a name.

## 6.35

**Accela links from the dashboard window open in your normal browser.** In the desktop app, clicking a permit number in Issued permits or Issuance opened a blank Accela page, while the same link pasted into everyday Edge opened the record. The dashboard window uses its own private browser profile, separate from the one where staff use Accela.

- In the desktop app's window, a permit number (and Full details' "Open in Accela") now opens the record in your default browser, the same as pasting the link yourself. Each record opens in a new tab there, instead of reusing one Accela tab.
- The local server opens only a checked Accela record link on the Accela host, and only when the dashboard page itself asks (`/open-accela`). If that fails (for example an older copy still running), the link opens in a window as before.
- In an ordinary browser tab (`Start_Dashboard.bat`), links work as before.

## 6.34

**One name per person, everywhere.** After 6.33, one person could still show as several reviewer pills ("Katie", "Katie Mooney", "Katherine Mooney"), and the Staff column could show a different spelling from the filter ("Jordan" on the row, "Jordan Poole" in the filter). Accela has no single spelling of a person. The active workflow report gives the first name and middle initial only ("Jordan", "Christina M"). The live task list types full names onto each task, with or without a middle initial, sometimes by nickname. 6.33 merged names only inside the filter list.

- The dashboard now decides once per load which spellings are the same person, and rewrites every name to one display name before anything reads it. The Staff column, Full details, the reviewer filter, queues, My work, Metrics (including review history) and search all agree, so a name on screen is always a name that filters.
- **Same person:** the same last name with a compatible first name (equal, a shortened form such as Steve/Steven, or a common nickname such as Katie/Katherine or Mike/Michael) and no conflicting middle initial. A first name alone, from the report, becomes the one person it fits. When several people fit ("Katie" Bannon or "Katie" Mooney), the same task's live record decides. Two different people are never merged on a guess: a name that cannot be settled stays as written.
- **Display name:** the full spelling Accela uses most often. `CONFIG.STAFF_DISPLAY_NAMES` can choose another, for example `"Katherine Mooney": "Katie Mooney"`. The old `REVIEWER_ALIASES` ("Christina M" → "Chrissy", "Kyle P" → "Kyle", and others) renamed the report's spellings only, which added yet another spelling, so it is replaced. Those people now show under their full names.
- Saved filters, the saved "my name" and My work's chosen name, saved under an older spelling, select the same person. How it works and the follow-up (keying people by Accela user ID) are in `docs/STAFF_NAMES.md`.

## 6.33

Issued permits get contacts and inspections (trial, built from docs/PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md), and the Staff filter finds the person the Staff column shows.

- **Contacts on issued permits.** The Issued permits view had no Contact button: its summary carries no contacts, and an issued permit is no longer in the active workflow report. A new live query (`ISSUED_CONTACTS_SQL`, loaded with the view) lists every contact: licensed professionals (the primary one first), active record contacts such as Applicant and Owner, and the application contact. Each shows its type ("Example Builders · Pat Example (Contractor)"); the same person listed twice is shown once. Only the type, name, business, phone and email are read; a test refuses the identity and birth-date columns those tables also hold.
- **Inspections in Full details.** On an issued permit, Full details now has an Inspections table: date (Accela's Inspection Date), inspection type, inspector, result and result comment, newest first. Only completed inspections (a result was recorded) are listed; cancelled and rescheduled ones are left out. Approved results show green, denied ones (Failed, No Access, Not Ready and the like) amber. It is asked for one permit at a time, only when Full details opens, and a failure says so in that section with Try again.
- **Staff filter fixed.** Choosing a person in the reviewer filter found nothing when the Staff column showed them as the last actor on an unassigned review (6.32), or when Accela held the assignee's first name only ("Terry") while showing the full name elsewhere ("Terry Smith"). The filter and its list of names now use the name the Staff column shows, and a first name that matches exactly one full name is folded into it. Queues, My work and Metrics still count by the assignee.
- New `--diagnose --database` checks: `db_issued_contacts_live` and `db_inspections_live` (counts only).

## 6.32

Staff requests from the 6.30 install, plus display and Metrics fixes found by reviewing every view at 1600 px, 1200 px and phone width, in light and dark.

- **Staff shows who last acted when nobody is assigned.** A review with no assignee showed a dash in Staff (BLDNCP-2026-28169, where a reviewer had set "Assigned for Initial Review"). It now shows the last person who acted on the task; the hover text says "Last action by … — not yet assigned". In Full details, "Assigned to" leads with that name, marked "Last action; not yet assigned since …", and the team table shows "Name (last action)". Queues, the Unassigned filter and Metrics still count the review as unassigned.
- **"(from approval)" removed** from Full details and the team table; the approver's name shows alone.
- **Balance beside its status:** the amount now follows the status chip ("Balance due $355"), before the "Permit Issuance" badge, so it no longer drops to a second line.
- **No link arrow after permit numbers.** Staff know the number opens the case in Accela.
- **Full record numbers no longer run into the address.** A 17-character Accela number (`BLDRPR-2026-90008`) with its arrow overlapped the address in the old 9.6em record column. Without the arrow the column is 10.8em, which fits the full number with room to spare.
- **District and landmark tags stay in their column.** On narrower windows a long district name ran over the Staff column in the Historic view. A tag now shortens with "…" and shows its full name on hover.
- **Metrics lists unassigned work.** "Who is working on what" has an "Unassigned / not reported" row, after the named reviewers. Its numbers open the list of those permits like anyone else's.
- **Clearer Metrics heading:** "Building review complete on 9 permits: what is still holding them" (was "…what is still holding these 9").
- **Phone header:** the warning sign on the section button follows the last word instead of dropping onto a line of its own.
- **Details window:** the status pill on the highlighted row is outlined so it does not vanish into the highlight.

## 6.31

- **Developer kit follow-up:** quoted comment markers no longer hide result columns or create false placeholders; set operations validate their first SELECT's output names. Ambiguous authored lines are left unspecified, and Site Plan comparison failures name the query that actually failed. Refresh the kit's own tool when preparation reports it outdated. Staff runtime/query text is unchanged by this tooling correction.
- Held refreshes keep the displayed snapshot's timestamps and provenance until the replacement rows are painted. A completed source no longer labels old visible rows as newly loaded while another source is pending.
- Personal change entries, unread counts and acknowledgments follow the selected person. New entries record their owner and use distinct IDs across people; earlier unscoped history and acknowledgments remain stored and are not attributed to a guessed person.
- Restoring observation history preserves the timestamp used to order same-load person changes. Personal notes and follow-ups are unchanged.

## 6.30

Code audit: dead code removed and repeated code shared. Nothing staff see changes, every query the city runs is byte-for-byte the same text, and the rendered list is identical (golden tests unchanged).

- **Removed code nothing used:** the Historic-only `mergeHistoricResult` (the shared report loader replaced it; its test now checks the same promises through `combineReports`), the `workSave` alias, the server's `set_active_workflow_source` / `set_historic_source` / `set_land_use_source` and `fetch_database_view` wrappers (tests call `set_data_source` and `fetch_database_view_with_cache`), and two unused aliases (`ACTIVE_WORKFLOW_SOURCES`, `_REASON_MAX_CHARS`).
- **Shared instead of repeated:** one `attributeRow` reads a report row in the main, Historic, task, issuance and issued parsers; one `trapTab` keeps Tab inside the details window and the status window; `scopedFetch` builds its address with `scopedUrl`; the four live queries take the street-address expression from one `ADDRESS_LINE_SQL` fragment (query text checked unchanged by hash).

## 6.29

Refresh and My work at larger sizes (roadmap PERF1, options A and E, approved by the maintainer).

- **Refresh redraws the list once.** A Refresh used to redraw the whole list each time one of the four reports answered (three or four full redraws). Now the list stays as it was, with the note "Refreshing… the list updates once every report has answered.", and is redrawn once at the end. If a report is still out after 20 seconds, what has arrived is shown anyway. The first load still shows each report as it arrives. In the synthetic 5,000-permit check a Refresh took 3.3 s instead of 5.3 s.
- **What's changed follows only your tasks.** My work's change tracking now follows only the person chosen at the top of My work: their tasks, and the handoffs on records they have a task on or watch. A task reassigned away from them reads "No longer yours: … — <new holder>". With no name chosen, nothing is tracked. Choosing a name starts a fresh baseline without alerts, as a first load does. This keeps the browser's saved history small (it held about 1 MB per 1,000 permits for every task in every report).

## 6.28

Developer tooling for writing and checking queries (roadmap DEV2). Nothing staff see changes, and every query the city runs is byte-for-byte the same text as in 6.26.

- **Queries are written as the SQL the server runs.** The live (ERDBPROD) queries and their count checks used to be hand-written inside a quoted block with every quote mark doubled; one missed quote in a comment broke the Issued query in 6.12. Now `remote_batch()` and `remote_count()` in `report_scripts.py` generate that quoting, and a test refuses hand-written remote blocks.
- **The developer check reads the whole query, not just its count.** `tools/sql_dev.py check` now also finds the query's result columns and reports one that has no name, appears twice, or is required by the view but missing, plus any `/* NAME */` placeholder left unreplaced.
- **A failed developer run says where it failed.** When SQL Server rejects a query, the developer report gives the SQL error number, the line in the query and the matching line in `report_scripts.py`, never the error message itself. The staff program's own messages are unchanged.

## 6.27

- **No hidden queue after switching.** Leaving No review needed for My work no longer stores My work as that view's next queue. The parent Issuance queue is remembered correctly, and older saved child queues are normalized while retaining status/staff selections.
- **Display settings closes with Escape immediately after keyboard opening**, as well as from its controls, and focus returns to its button. Replacing the clicked theme icon no longer mistakenly closes the menu as an outside click.
- **Scale audit refresh timing** waits for a new Assignments answer and completed refresh. The old driver could miss the brief disabled button and add an artificial five-second timeout; its earlier refresh figures are qualified in PERFORMANCE.md.
- Roadmap and next-session instructions consolidate the December 10 decision to remove Other reviews and narrow Assignments. Extra-compute priorities focus on synthetic scale/recovery/compatibility evidence and SQL authoring, with separate city acceptance.

## 6.26

Maintainer decision (December 10): the Other reviews view is removed, because loading every active task for it cost more than it gave.

- **The Other reviews tab is gone.** A saved filter that opened it now opens Building Code.
- **Assignments reads only Plan Review, Zoning Review, Landmark Review and Local Historic Review.** These are the tasks whose current assignee the Building Code, Zoning, Sign and Historic views show; that is unchanged. Until 6.25 the query read every active task except inspections and closing (244,165 tasks, 63 MB and 78 s on the server on December 9). The task list no longer adds permits that no report lists.
- **Start-up is much faster.** In the synthetic audit at about today's size (1,000 permits) the first load takes 1.6 s, where the full task list took 11.7 s. See docs/PERFORMANCE.md.
- My work & team now covers Plan, Zoning, Historic and Site Plan tasks only.
- `tools/scale_audit.cjs` (developer check) now generates the main report and its Plan/Zoning tasks at a chosen size.

## 6.25

- **Full details on a phone labels each review's facts.** On a narrow screen the reviews table stacks and its column headings are hidden, so a review showed a bare dash, a date and a number. Each now says what it is ("Assigned to:", "Department:", "Status date:", "Age:", "Latest comment:"). The wide table is unchanged.
- **Cleanup:** an unused task lookup and two unused styles removed. No change on screen.

## 6.24

- **Faster view switching at the full Assignments size**: switching to Other reviews 6.9 → 5.7 s and back 4.4 → 3.3 s in the 44,000-record synthetic audit, with about 30 MB less memory. The task columns were still being measured on every switch, but nothing has read those widths since the one-line rows (6.15) shared one grid. The measuring is removed; the screen is unchanged.
- **New developer check, `tools/scale_audit.cjs`**: loads a synthetic task list at the city's full size and times loading, view switches, search, Metrics, My work, print and Refresh data (results in docs/PERFORMANCE.md). Not part of the staff package.

## 6.23

Alignment and styling (staff review, eight changes chosen item by item). No data or behaviour changes.

- **One line per record down to a 1200 px window** (it used to stack below about 1300 px). The record, address, staff, status, date and days columns are narrower at that size and grow back when there is room; the description takes what is left. Narrower windows still stack.
- **The balance sits beside the status** on the same line instead of under it (in a narrow window it wraps inside the status column).
- **Addresses in capitals** in the list, Full details, My work & team and Metrics. Copying an address still copies it as reported.
- **The task's name, where it is not the view's first task, sits under the person** in the Staff column as small grey text, instead of a line of its own under the description.
- **The Metrics intro paragraph is read to screen readers only.**
- **Headings in sentence case**: Metrics, Full details and the contact panel ("Who is working on what", "Reviews", "Contacts and email", "Contractor") are bold and a little larger instead of small spaced capitals. Metrics says "Building review done".
- **A real gap before the ⚠** on a view or section tab whose source needs attention.
- **Every permit number is the same colour**; the ones that open Accela have a small ↗ after them.

## 6.22

- **Fix: switching views took about 35 seconds at the full Assignments load** (found by a synthetic scale audit: 44,000 records from 244,000 tasks, switching to Other reviews). Lining up the task columns searched inside each record separately; it now reads the whole list once and measures each distinct text once. The same switch takes about 7 seconds, most of it the browser laying out 44,000 rows (roadmap PERF1). Smaller lists were never affected noticeably.

## 6.21

A simpler screen (staff review of every display, ten changes chosen item by item). No data is removed; it moves to Full details or Support details, or into hover text and what screen readers say.

- **Rows show only the view's main task.** The "2 tasks · 1 open · 1 complete · primary task shown" line, the "Show all tasks" button and the "Most urgent" tag are gone; Full details lists every task. Filters and search still show the tasks they matched.
- **Source chips show only when a source needs attention** (failed, unavailable, old, loading, a downloaded file, or an answer not read live, such as the copy or report fallback). While everything is live and current, the header's "Loaded" time says it.
- **Data notes moved into Support details.** A short warning stays above the list only when report rows could not be listed (rows without a permit number, or permits without a review status).
- **Explanations removed from the screen**: "Counts show permits with matching tasks…", "Task type and assigned staff must match…", "Includes open subtasks for…", and "This view's review is marked" with its "this view" tag. Screen readers still read them.
- **Day counts are numbers only** ("196", not "196 days"; Full details "196", not "Overdue · 196 business days"). The colour shows the state; the words and limit are in the hover text and read aloud.
- **No-review issuance is a Queue choice in Issuance** ("No review needed (trial)") instead of its own tab. It is still its own view underneath, so saved filters and tracking keep working.
- **Header**: "Load XML reports" and the server version moved to Support details; Compact/Comfortable and the light/dark theme are behind one Display settings button.
- **Issuance**: a permit held only by a balance says "Balance due" instead of a yellow "Ready".
- **My work & team**: the explanation paragraphs are gone (the coverage note appears only when a report is not current).
- **No "Contact (0)" button** when a record has no contacts.

## 6.20

- **Full details opens the details window directly** (staff request). It used to open a table of every review inside the card first, with a second "Open in window" button; that second click is gone and so is the in-card panel.
- **The window lists the reviews in that table**, one row per task, this view's first and marked: Review, Status (with who it waits on and, for Site Plan, the task's active/complete flags), Assigned to (with since when, "from approval", other active instances and the last person to act), Department, Status date, Age (with its limit in the hover text) and the full Latest comment. It replaces the separate card for each review. Contacts and email stay on the right; permit facts and actions stay on top.
- Developer kit: `prepare` reports `"kit_tool": "outdated"` when the kit's own `tools/sql_dev.py` differs from the prepared revision (it is never replaced by a download), so a tool fix like the preview port (#141) is not silently missed.

## 6.19

- **Fix: the dashboard could fail to draw once the full Assignments load arrived** ("Could not display the report", with "Invalid string length" under Load error and recovery). Found on the city PC in the developer preview with every source loaded (244,165 Assignments tasks). The page built the whole list as one piece of text, and at that size it passed the browser's limit of about 536 million characters, so it kept the previous screen. The list is now added 2,000 records at a time. Reproduced with synthetic data past the limit; fixed on the same data.
- **Support details name where a page error happened** ("Error location": the error type and the functions it passed through; no message text or data), so a failure can be traced from a screenshot.
- The developer preview no longer says a browser tab will open automatically (it opens none).

## Developer kit follow-up (runtime remains 6.18)

- Pass preview ports through the server's existing PERMIT_DASH_PORT environment setting instead of an unsupported command-line option. Verify the actual extracted helper/server on its requested loopback port, without querying data routes.

## 6.18

- When an older installed version is still running, explain the handoff without reopening an old-version window and resetting its heartbeat timer. Same-version reuse remains unchanged; normal idle grace is retained.
- Site Plan provenance matches the actual fetched answer object; identical bytes from a different fetch cannot borrow its live marker.
- Issued details now reuse source freshness metadata for live, downloaded and retained answers instead of hardcoding live data.
- Add the developer-only no-Git query/preview loop and update the roadmap/acceptance handoff around completed S1 work, S2 checks and full-workload performance.

## 6.17

- Exclude future issuance dates from the declared last-90-days summary and its probe. Preserve the accepted issuance event mapping and scope.
- Record-oriented views show distinct-record count guidance, applicability-aware details and record metrics, and can open without loading unrelated review/assignment sources.
- Site Plan comparison requires explicit --live, refuses wrong answer roots/missing workflow keys and recognizes whitespace-only missing contacts as legitimate live additions. Output remains counts only.
- Record the maintainer's S1 source acceptance while retaining the trial, second-account and DBA date-confirmation limits.
- Developer-only no-Git kit: fetch a pinned source revision, preflight/test one query and preview on a separate loopback port without staff packaging. Staff release lists remain unchanged.

## 6.16

- **Historic district tags sit on the line**, right after the address and before the description (staff request). The same place holds the other small tags (Sign, LM ready to advance).
- **Site Plan live data checked:** on the city PC the live query names the same staff as the daily copy on every task (62 action-by and 106 assigned names over 479 tasks, none missing). The apparent name differences came from the developer compare tool: the daily copy writes a lone space where a task has nobody, which SQL Server and the page both treat as empty. `compare-site-plan` now counts spacing-only and contact-capitals-only differences separately (`spacing_only`, `contact_values_case_only`) instead of failing on them.

## 6.15

- **One line per record**, in every view (the layout staff approved from the mockup): record, address, description, staff, Contact, Full details, status, date, days. Every row uses the same columns, with a small header above the list, so staff, statuses, dates and day counts line up down the page. The description takes the space left and wraps to a second line (cut off after two; the full text is in Full details).
- **Staff shows the name only.** "Last action by", "(from approval)" and the department are no longer on the line; they are in the hover text and read aloud by screen readers. Nobody reported shows a dash.
- **Date shows the date only** ("Since intake" / "Since status" is in its hover text). **Days shows the count only**, in green when the review is done and amber or red when it is getting late; the words ("Overdue", "Review done") stay in the hover text and spoken label.
- **Calmer styling:** one text size; bold only for the record number and address; Contact and Full details are matching outlined buttons; the status is one soft tag in normal capitals (no dot). A permit with no review task shows its stage (Permit Issuance) and balance in the status column; otherwise they sit under the status.
- **Comments** sit on a quiet line under the row with no label, just what was written; long ones show their start and open in place.
- **Several tasks on one record** (Site Plan, Historic): the most urgent task is on the line, its name under the description; the others are short lines underneath in the same columns, with their own date and days.
- Narrower windows put the staff, buttons, status, date and days on a line under the description; phones get two columns. Compact density and both themes keep the layout.

## 6.14

- **Site Plan Review reads live Accela data**, like the other views. It first runs a new query (`LAND_USE_LIVE_SQL`) through the reporting database's link to live Accela (ERDBPROD), and shows "live data". If that link is refused or fails, it uses the daily copy as before (a day behind), then the report server. Every column was mapped to Accela's own tables and checked on the city PC against the daily copy: 0 mismatches over 479 task rows (December 9). Same population: LNDUSE / LNDMAP / LNDMAC / LNDSPR records opened in the last 30 days, not closed, active tasks plus the children of an active LM Agency Verification.
- Two deliberate differences from the daily copy: the applicant and responsible party now show for every Site Plan record (the daily copy only had them for some), and each record's tasks are listed in workflow order (the daily copy's step order was too large to read, so tasks were sorted by name).
- `--diagnose --database` counts the live Site Plan tasks (`db_site_plan_live`). New developer check `python tools/sql_discovery.py compare-site-plan` runs both queries and prints counts only (rows, mismatches per column, contacts added); it is in the SQL verification kit.
- The page waits up to 7 minutes for Site Plan data (was 5.5) to cover the extra try.

## 6.13

- **Issued permits (trial) loads (second fix).** 6.12's query carried an explanatory comment with quote marks in it, inside the text sent to the live server, which cut the query short and caused another syntax error. Removed; a new test checks that no fixed query can contain such a quote again.
- Review history on 6.12 passed on the city PC over the full 180 days (35,885 rows, 6.3 MB, 38 seconds).

## 6.12

- **Issued permits (trial) loads.** The full query had a syntax error (its joins came after the filter), so the view could not load on 6.10 or 6.11 even though `--diagnose` counted the right permits. Fixed. A new test checks every fixed query for this mistake.
- **Review history covers the full 180 days.** It kept at most 15,000 review tasks, but the live data holds about 33,500 in 180 days, so Metrics only covered the latest two to three months (and said so). The limit is now 40,000; the 100,000-row and 32 MB safety limits are unchanged. Expect the history to take longer to load (about 21 seconds before; check the new time).

## 6.11

- **Issued permits (trial) now lists permits.** 6.10 read Accela's first-issued date, which the city PC check showed has not been written since 2010, so the view was empty. The issued date is now the date the Permit Issuance task was completed as "Issued" (about 5,400 permits in the last 90 days on December 9). Same population otherwise: Building and Zoning, not void, not closed.
- **Review history (Metrics) fixed:** the live history query asked for a status-date column Accela's workflow history table does not have ("Invalid column name"), so it never loaded live. It now reads that table's status date (`SD_APP_DD`) and its action-by names (`G6_ISS_FNAME` / `G6_ISS_LNAME`; it has no `GA_FNAME` / `GA_LNAME`). `--diagnose --database` checks it again.

## 6.10

- New trial view, **Issued permits** (Building Code Review): Building and Zoning permits issued in the last 90 days and not yet closed, read live from Accela (roadmap S1). The issued date is Accela's first-issued date; closed means finaled, expired or withdrawn. The cards split the list by how recently each permit was issued (last 7 days, 8–30 days, 31–90 days); Full details shows the issued date, current status, type and balance. Source decisions and DBA answers: `docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md`.
- The issued list loads only when its view is opened (no extra live query on other refreshes), and stays current on refresh once opened. It is bounded (20,000 permits, 16 MB); an answer over that is refused in full rather than cut short. `--diagnose --database` counts the same population.
- SQL transport encryption (X1): the maintainer accepted the current unencrypted internal-network connection in writing on 2026-12-09 (internal network trusted, data low-sensitivity). Revisit if more sensitive data is added.

## 6.09

- Apply the labelled approval-owner fallback to additional active instances in Full details. Keep Site Plan data checks consistent with that owner while still flagging unadvanced/unknown completion.
- Consolidate the guided workstation results and correction retests. Add a separate developer-only SQL verification kit and one-item-at-a-time S1 handoff; no live services are contacted by its build or offline checks.

## 6.08

- Support details refresh after each committed lazy-source load. They distinguish database, report-server, downloaded and unestablished provenance, and report partial availability when a requested source fails. Unopened sections remain unrequested rather than failed.

## 6.07

- Approved tasks with no reported assignee use their approval actor, as requested by staff. Cards, Full details, filters and personal work use the same owner and show “from approval”. A reported assignee wins; reopened/unapproved tasks and missing actors remain unchanged. Readiness and lifecycle flags are independent.
- Observation signature 3 rebaselines older observations without false change notifications; notes, acknowledgments and first-seen dates survive. Staff My work & team acceptance remains deferred.

## 6.06

- The Assignments query stages distinct permit facts and process-parent data once, avoiding repeated address and parent lookups per task. Explicitly completed tasks are excluded from current work, while missing completion flags remain unknown. The count-only diagnostic shares the actual query predicate.
- Assignments schema 2 documents the flag semantics. Timeout limits are unchanged; the city-workstation query plan, timing and population still require a targeted retest.

## 6.05

- Issuance and No-review issuance now use the verified Permitting/Building and Permitting/Zoning population consistently. A no-review flag no longer admits unrelated record types such as temporary permits.
- Issuance requires an explicitly active, unfinished stage and carries authoritative record type/group and workflow flags. The browser checks the same fields before admitting records. Schema 3 requires a current issuance export; older copies without those fields are refused with update guidance.

## 6.04

- Site Plan's LM Agency Verification task filter includes its active, unfinished subtasks. Staff, department and queue filters match the same parent or child task; unrelated, completed, inactive and completion-unknown subtasks do not qualify.
- The task dropdown counts records in that parent group once, including records with only a reported open child. Filter help explains the group behavior; saved task selections remain compatible. Ready-to-advance completion rules are unchanged.

## 6.03

- Scoped detail pages retain keys rather than hidden copies of evicted rows. Cache and pagination limits stop safely, expired sequences require a fresh load, and repeating cursors cannot duplicate pages indefinitely. A rejected cursor can retry from page one after a server restart.
- Developer answer validation also checks exported schema, bounds file reads and reports unreadable/malformed metadata safely.
- Scoped files and server answers must carry the supported XML schema and stay within byte, row and value budgets. A file loaded during a request stays authoritative; mixed file/live pages retain their copy warning.

## 6.02

- Paged SQL requests bind one overflow row beyond the displayed limit; the synthetic executor now honors the actual TOP value, so tests cannot hide first-page truncation.
- Offline source validation preserves and verifies exported scope instead of relabeling files. Scoped cache errors and oversized copies are bounded, and active requests retain single flight under pressure.
- Parameter contracts require complete row/byte/value budgets and consistent UTF-16 string limits. Page cursors authenticate their full position and reject unsupported key sizes before offering a broken next page. Scoped response metadata carries its schema; unexpected scoped failures do not log private values.

## 6.01

- Groundwork for new datasets on the page (roadmap Q4–Q6). Nothing staff see changes.
- The dashboard can ask the database for one permit's details, or one date range, and keep each answer apart. Identical requests share one load. A failed or late answer for one permit can never show another permit's data. Answers are kept for a few minutes, within a size limit.
- Full details can include a section that loads only when opened, page by page, and says honestly whether everything is shown ("All 7 rows" or "more exist"). It has a retry when a load fails.
- Proven end to end with synthetic data through the real server, including on Windows PowerShell 5.1. The recipe for a real dataset and the city-PC checks it still needs are in `docs/SQL_SOURCE_RECIPE.md`.

## 6.00

- Groundwork for reading new datasets straight from the database (roadmap Q1 and Q2). Nothing staff see changes; the views and their data are the same.
- Every database view now declares a complete, checked contract: what it contributes, when it loads, what one row is, what an answer covers, its row key, its live check and its acceptance item. An incomplete registration stops the dashboard at start instead of half-working. `docs/SOURCE_MANIFEST.json` records these facts, and tests keep the page and the server in agreement.
- Database views can take typed request values, such as a permit number, a date or a page position. Each value is checked before anything runs and reaches the database only as a typed parameter, never as part of the query text. Refusals name the parameter, never its value. Permit numbers and other values are kept out of the log and out of error details.
- A database view without parameters now refuses a request that adds any.
- How to add a source: `docs/SQL_SOURCE_RECIPE.md`.

## 5.99

- No-review issuance includes active Permit Issuance records with no Plan/Zoning Review tasks, alongside records whose reported reviews are all Not Required. The source reports the inclusion reason separately, without changing fee/hold/freshness checks.
- The SQL queue and diagnostics share one fixed population, including non-Building record types and void exclusions. Permit counts deduplicate concurrent issuance rows and fee diagnostics count each item once.
- Issuance schema 2 protects older pages from interpreting the new reason incorrectly. Older/unversioned copies show a coverage notice; inline details show the same inclusion explanation as the full window. Conflicting evidence does not qualify for the no-review view.

## 5.98

- Inline Full details retains all reported concurrent review owners and assignment dates rather than hiding the secondary owners added by the live task list.
- No-review issuance details qualify downloaded, unavailable and stale source evidence instead of always claiming live Accela data.
- The synthetic performance audit follows the new inline Full details → Open in window flow, restoring completed 1k/5k/10k measurements.

## 5.97

- Simpler permit cards (staff choice "E"). Each card shows one line for the selected view's task: its status as a coloured pill (amber when it is with the applicant, green when done or ready, purple when it is with the City), then the person and their department. The repeated "Assigned to:" and "Status:" words, the task name (the view button already says it) and the status date (the age on the right counts from it) are gone. Historic names its two tasks only on a permit showing both; Site Plan and Other reviews keep their task names, which are the tasks themselves. A task the report cannot confirm an owner for still says "Last action by".
- "Waiting To Be Assigned" now reads **Not Yet Assigned**. Searching for either wording finds unassigned work.
- **Full details** now opens inside the card: an "All reviews on this permit" table with every review's status, assignee, department, status date and latest comment, this view's review first and marked. Its **Open in window** button opens the full details window as before (contacts, permit facts, email templates). An open panel stays open through a refresh, and follows a change of view.

## 5.96

- Fixed: with a large list (1,000 permits or more), the Contact panel was cut off at the bottom of its permit's card, hiding the lower contacts and the email templates. It now shows in full, above the cards below it.

## 5.95

- New view **No-review issuance (trial)** under Building Code Review: permits at Permit Issuance whose Plan Review and Zoning Review tasks are all "Not Required". It uses the same Ready to issue rule, reasons and evidence as Issuance, and these permits stay in Issuance too, so nothing disappears from anyone's list. Full details says "No plan review needed" for them.
- The issuance queue now also includes such permits when their record type is not Building or Zoning (they were not in the dashboard before). Every other permit follows the same rule as before.
- `--diagnose --database` counts these permits (`db_issuance_no_review`) so they can be compared with Accela. To be confirmed in staff testing (SA17) before the trial label is removed.

## 5.94

- Staff acceptance testing of 5.93 (SA01–SA16) passed. The three trials are now normal features: the **Issuance** and **Other reviews** buttons lose "(trial)", a permit that meets every condition says "Ready to issue" (no longer "trial check"), and Review history in Metrics no longer asks you to confirm its definitions with a supervisor. The rules, definitions and figures are exactly the ones that were tested; nothing else changes.

## 5.93

- Review history has a total budget of 100,000 rows, 32 MiB of UTF-8 XML and 8,192 characters per value. The fixed SQL returns at most one extra row for overflow detection; streaming SQL serialization, server validation and browser stream/parser guards reject an oversized answer before it can be cached or interpreted as complete.
- Fragmented history streams use bounded decode parts and a single pump; a million-fragment synthetic memory audit prevents promise-retention growth.
- Oversized history preserves the last-good copy with clear recovery guidance. Regular list queries/search/counts/print remain full scope. UTF-8 transfer sizes are measured in bytes; no new data sources or runtime dependencies were added.

## 5.92

- A saved Other reviews view can open a valid empty task-only queue while all unrelated reports fail; first-paint recovery uses the saved opening view (R2).

- Notes remain editable after reload regardless of JSON property order; unambiguous display aliases save under the original personal key without moving ambiguous or disputed notes.

- Observed work changes use a versioned, source-aware contract separate from personal notes/backups. Known upgrades rebaseline without false new/gone alerts; unsupported formats are preserved. Snapshot provenance includes actual field-source fetch time, source-as-of, schema and coverage. Assignment-only refreshes can now update observations.
- Unambiguous observation aliases and stable Site Plan workflow keys preserve first-seen dates; ambiguous, disputed or missing-key tasks never imply lifecycle changes. Notes and backups retain their original record keys; rollback safeguards preserve newer history.
- My work handoffs and next-action text now use verified issuance evidence, including issuance-only permits; stage presence alone cannot claim readiness (R1).

## 5.91

- Required report dependencies resolve transitively with unknown-ID/cycle validation, isolated errors and shared in-flight requests. Optional enrichment remains optional and current section query counts are unchanged. Source coverage, workload notices and eligibility qualify failed or unsupported dependencies; loaded rows remain available.
- Issuance readiness requires a valid fetch timestamp and current required-source coverage, including metadata-only expiry/failure transitions. R1/R2 independence and recovery regressions remain covered.

## 5.90

- Source coverage metadata accurately states that the approved Site Plan 30-day record-open-date test window applies to the returned record population. Query coverage is unchanged.

- Foundation view selectors now constrain each view, its counts and metrics, rather than only choosing the union of rows to render. Two test-only views sharing one track stay separate. Selectors run once per rendered snapshot over the full record set; filtering reuses cached membership. Existing review views keep their membership rules and output.

## 5.89

- History cap ranking excludes blank statuses, matching the returned event population; hidden blank events can no longer establish a misleading completeness boundary.

- Bounded history now counts open intervals only inside its stated complete period. When no complete day is available, the panel explains the limitation rather than showing inverted dates, whole-period coverage or a misleading empty-history claim. Future-dated bounded answers cannot establish a complete period.
- The on-demand history loader now checks the registered schema version before parsing, preserves its last good copy on an unsupported format and offers retry/update guidance like the other sources.

## 5.88

- Record identity evidence is retained as whole source-reported keys with provenance; partial components from different rows can no longer manufacture a verified Accela link. Compatible complete evidence supersedes a partial key, and contradictory keys prevent Ready to issue across lists, shared eligibility and details.
- Number aliases within a source retain the first printed record/note key and all distinct review/task instances. Case variations no longer reset Site Plan/issuance collections or drop parallel Other reviews tasks.

## 5.87

- Foundation F7: the review history behind Metrics now has fixed limits, so a very busy period cannot make the query or the page grow without end: at most 15,000 review tasks (the most recently active) and 100 statuses per task. A limit is never applied silently. If more tasks exist, the panel says so and starts its figures on the first day it holds completely. A task with more than 100 statuses is left out of the figures and counted ("check it in Accela"). With today's volumes neither limit is expected to be reached; the numbers are to be confirmed with the DBA. The Metrics panel looks the same when no limit is reached.

## 5.86

- Foundation F6: each view now says which records it can list, and a track can hold items that are not reviews. The lists show what the views pick, so a later record-oriented view (for example issued permits) would need only its own entries, not changes to loading, filters, counts or Full details. This is proven with a test-only view injected into a copy of the page in the browser tests; staff see no change and no new view.

## 5.85

- Foundation F3: every report now declares the version of its answer format, and the server sends it with each answer. If the dashboard page is older than the answer (it would misread it), the report is refused with "close and reopen the dashboard" instead of showing wrong data. Each report also declares which fields may be empty, what it adds to other reports, and its limits (for example the Site Plan 30-day window). A report's own load time is kept separate from when it was fetched; none is reported yet, because no source's load time has been confirmed.
- Foundation F4: readiness rules are worked out from an explicit time and set of report states, so the same permit, time and reports always give the same answer, and each answer says which reports it relied on and how current they were. Nothing changes on screen.

## 5.84

- Foundation F1/F5: records from different reports are joined the same way every time. A record number printed in a different case or with extra spaces by one report now joins the same permit instead of making a second row; the permit keeps the number as the active workflow report prints it, so personal notes stay attached. Each field remembers which report supplied it, and the first report in the fixed order keeps it whatever order the reports arrived in.
- If two reports disagree on a permit's Accela key, the dashboard no longer quietly keeps one: Full details says "Sources disagree on this record's Accela key" and names the reports, and no direct Accela link is built from the disputed key (open the record by its number). The permit stays on every list it was on.

## 5.83

- A reported resubmission now starts re-review even when no prior information request is recorded, including after approval or withdrawal. Reactivated work is counted as open; applicant waits and resubmission cycles still require their own evidence.

## 5.82

- Foundation evidence now requires explicit boolean lifecycle flags and reports conflicting issued flags. Facts and subjects own independent copies of nested evidence and dates; nested tie resolution is deterministic in either arrival order. Composite subject keys escape separators, unusual kind names are safe, and invalid dates remain undated.
- Database answers must carry both the registered namespace and report name, and each Details row must belong to that namespace. Invalid documents are rejected before caching rather than silently becoming an empty browser result.

## 5.81

- Issuance-only records now give the same readiness verdict in the issuance list, shared eligibility rule and Full details, even when the main active-workflow source does not list them. A missing main-report stage flag no longer makes an otherwise reported issuance task ineligible.
- Eligibility honors its supplied evaluation time, including evidence expiry, instead of silently using the computer's current clock. Downloaded, stale and unverified evidence still cannot establish readiness.

## 5.80

- Foundation readiness F1–F8 (docs/archive/FOUNDATION_PLAN.md): the structure future lifecycle views will need, with no visible change for staff and no new view, query or rule. A record now has an identity that prefers Accela's internal key over the printed number, knows which loaded sources listed it (being absent from a source proves nothing), and can carry lifecycle facts and one-to-many subjects (for example attempts and their results) in a fixed order whatever order the rows arrive in. Each report declares what a row is and what its answer covers, and the server's database views say the same. Decisions such as "ready to issue" go through named rules that give their reasons; any rule not agreed with staff answers "unsupported". Lists and Full details read registered selectors and sections. All of it is proven with synthetic, test-only data (`tests/js/foundation.test.js`); `docs/FOUNDATION_READINESS.md` records the capability matrix, the evidence, how to repeat the proof, a contributor recipe and the open questions for the DBA and staff.
- Roadmap R9 (development tool): the performance benchmark now waits for each of its 20 filter passes and fails unless exactly 20 completed; synchronous filter time, search latency, the Site Plan lazy load and UTF-8 payload sizes are reported separately. The baseline in `docs/PERFORMANCE.md` was re-recorded with the machine and Chromium version.

## 5.79

- Roadmap R1: "Ready to issue" is evidence, not a stage. A permit whose active workflow is Permit Issuance is now shown in Building Code, Zoning and Sign as "At Permit Issuance" with the same verdict the Issuance (trial) view gives it: Ready to issue, Needs verification (for example a fee assessed but not invoiced), Balance due, or "Readiness not verified" when the issuance queue has no current row for it. Full details says the same sentence. No view says Ready to issue while the Issuance view says otherwise.
- The verdict needs a live, current issuance answer (`X-Dashboard-Freshness: live`, loaded within `CONFIG.REPORT_OLD_AFTER_MINUTES`). When the evidence changes (the clock passes the age limit with nothing reloaded, a refresh fails, a file is loaded, or a fresh live answer arrives) every row, card, filter and detail is recomputed, so a cached "Ready to issue" cannot outlive its evidence; a refresh in progress keeps the last good verdict. Accepted source classes are `CONFIG.ISSUANCE.READY_FRESHNESS`.

## 5.78

- Roadmap R2: the Other reviews view works on its own. When the active workflow, Historic, Site Plan and issuance reports all fail but the live task list loads, Other reviews lists its tasks and its filters work; Building Code (and each other failed view) keeps its own "unavailable" badge with Retry and file recovery. If nothing loaded has a permit to show and the open view's own report failed, the recovery screen appears as before.
- Roadmap R3: one rule for what an Other reviews task is. A task explicitly unfinished (Complete=N) is current work everywhere (list, status cards, staff/type/department filters, My work and team workload), even when its status says Approved: it shows as "Needs Review: Approved, not yet advanced", since it still has to be moved on in Accela. A task whose completion Accela does not report is listed as "Needs Review: Completion not reported" so someone verifies it; it is no longer counted by My work but dropped by the staff filter. Completed and inactive tasks are not listed.
- Roadmap R4: Historic: when neither Historic task is active, an inactive task that is explicitly unfinished beside an approved one is context (Full details), not current Needs Review work or anyone's workload. With no finished task to show, both are still shown, so no permit disappears.

## 5.77

- Roadmap R10: when a review has two active instances, the current assignee is the most recent assignment by full date AND time (it used to compare days only, so a 9:00 assignment could win over a 14:00 one the same day). True ties are decided the same way every time (status time, then the higher workflow instance). The other active instance is no longer dropped: Full details lists it under "Also active".
- Roadmap R7: a Site Plan task with workflow keys (TID4/TID5) keeps the same identity whether or not another task with the same name is present, so My work no longer reports a task as gone and new when a same-named task appears or disappears. Change history saved by 5.71-5.76 under the task's name moves to the new key once, only when that is unambiguous. Tasks without workflow keys are told apart within one load but are not claimed to be the same task across loads.
- Roadmap R8: an answer from the database must now be that source's own document (the right root and namespace) and EVERY row must carry its full key, before it is cached. An unrelated or empty document, or a key split across rows, is refused; on "auto" the report server is tried once, and database-only views say clearly that the answer was not used. Optional columns may be empty (NULL) but must exist. Tests now keep the registry, the `--diagnose` probes and the page's URLs, namespaces and keys in agreement.

## 5.76

- Roadmap R5: Review history can no longer get stuck. An answer that is not the review history (for example an error page sent as XML) now shows "could not be loaded" with Try again, instead of leaving the panel loading for the rest of the session. A failed refresh keeps the copy loaded earlier but says "The latest refresh failed ... Showing the copy loaded earlier" with Try again; a new Refresh button beside the time fetches it again on demand. After a failure the panel tries again by itself only after the usual 10 minutes.
- Roadmap R6: corrected history transitions. A wait for the applicant closed by a decision or a withdrawal with no resubmission recorded is counted as "closed without a resubmission" (no end date is made up), not as still waiting; a re-review ended by Withdrawn/Void is not still open; Approved followed by Additional Info Required (or any different status) counts as reopened, as the printed definition says; a task withdrawn before any decision "ended without a decision" rather than "not decided yet". Terminal statuses are listed in `CONFIG.HISTORY.TERMINAL`. Statuses dated after today are ignored and counted in the definitions.
- `HISTORY_SQL` now returns only the task instances that had a status in the window (not every Plan/Zoning task on those permits), with a fixed tie-break (status date, recorded time, status text). Still to confirm with staff: the definitions, and whether time to first decision should start at intake rather than the task's first status.

## 5.75

- Roadmap D1, trial: the Metrics panel for Building Code and Zoning now has a **Review history** section, read live from Accela's workflow history (`/db/history.xml`, `HISTORY_SQL`) only when Metrics is opened, and reused for 10 minutes. For the last 180 days it shows, in city business days: the median time from a review task's first status to its first decision, the median applicant wait (Additional Info Required to the next resubmission) with how many are still waiting, the median re-review time (resubmission to the next decision), the number of resubmission cycles, reviews reopened after Approved or Denied, and each person's decisions (by who made them, not who holds the task today).
- The definitions are the ones proposed in December 2026 and are printed in the panel ("How these are counted"); they stay a trial until staff confirm them. A decision is a change to Approved, Approved with Conditions, Additional Info Required or Denied (the same status saved twice in a row counts once); a task whose first status is already a decision is left out of time to first decision; anything still open is counted as open, never as a duration.
- If the history cannot be read, the panel says so with a Try again button; the rest of Metrics is unaffected. Other views say history covers Building Code and Zoning reviews only. `--diagnose --database` adds `db_history_live` (review statuses in the last 180 days).

## 5.74

- Roadmap D2: the dashboard measures where a load spends its time, without recording any report contents. The server times each real fetch (query or report, PowerShell and serialization) and sends it as `X-Dashboard-Fetch-Ms` (and logs "Fetched N bytes in M ms"); the page records, per report, the wait, parse time, size and row count, plus the last render time and the 95th-percentile filter time. All of it appears as "Timing" lines in the support details, safe to copy into a support request.
- `tools/performance_audit.cjs` now benchmarks 1,000 / 5,000 / 10,000 synthetic records with the page's own timings and reports each against the proposed budgets; first results and what they show are in `docs/PERFORMANCE.md` (rendering, not parsing, is the cost at scale; 1,000 records are well within budget).
- Roadmap A6: `docs/RELEASE_ACCEPTANCE.md` has the real-PC checklist for the live sources and new views of 5.65-5.74.

## 5.73

- Roadmap C2/C3, trial: a new **Other reviews (trial)** view in Building Code Review lists every other open review task on Building and Zoning permits (trade reviews such as Plumbing, Electrical and HVAC, agency reviews such as Fire, Engineering, Traffic and Utilities, and any task with a name nobody listed), from the live task list. Tasks the other views already show (Plan, Zoning, Landmark, Local Historic Review and Permit Issuance) are left out, and so is anything not explicitly active and unfinished.
- Each task shows who it is assigned to now and their department. Filter by task type (the choice Site Plan has), by department (Filters) and by assigned staff; all three must match the same open task, so a plumbing reviewer does not match a permit's Fire review. A permit whose only open review is, say, Fire is listed here even if no other view has it. The tasks appear in My work and team workload too.
- Statuses use the same words as the other views; a status nobody has mapped yet stays "Other" rather than being guessed. No time limits are set, so ages are shown but never flagged.

## 5.72

- Roadmap C1, trial: a new **Issuance (trial)** view in Building Code Review lists every permit whose active Accela task is Permit Issuance, read live (`/db/issuance.xml`, `ISSUANCE_SQL`). "Ready to issue" now needs all of: a reported balance of exactly $0, no fee still assessed but not invoiced (so a $0 balance with un-invoiced fees is not ready), no applied hold or lock, no other open review task, and current data. Otherwise the permit is under "Balance due" (only money owed) or "Needs verification", and the row says why ("2 fees assessed but not invoiced ($1,500.00)", "Balance not reported", "Still open: Fire Review", ...). Nothing unreported is read as zero, and a downloaded or out-of-date copy never says ready. Issue in Accela as always.
- The fee rule relies on Accela marking un-invoiced fee items `NEW`; that is not yet confirmed. `--diagnose --database` adds `db_issuance_live` (permits at Permit Issuance) and `db_issuance_fees_new` (their fee items marked NEW) to compare with Accela.
- Without access to the live data the view shows an "Issuance" badge saying it is unavailable; the other views are unaffected.

## 5.71

- Roadmap B2: the dashboard fetches a report only when a section that uses it is open. Building Code Review no longer waits on, or queries, the Site Plan source at start-up, and Site Plan staff no longer load Building Code's three sources. Opening the other section, or My work (whose team and change counts combine every section), fetches what it needs; switching back and forth while a report is loading shares the one request; Refresh data refreshes every report already shown. The page opens with the saved view's reports. A report not asked for yet shows as "not loaded yet" in the support details, is not a failure, and My work says its counts are incomplete until everything has loaded. Consequence: the Site Plan "N ready" count on the section switch appears once Site Plan (or My work) has been opened in that window.
- Site Plan tasks keep their own identity: two tasks with the same name on one record are kept apart by their workflow keys when the source reports them (TID4/TID5), instead of collapsing into one, and each keeps its own personal notes and change history whatever order the report lists them in. A duplicate join row (same keys) is still one task, and a task whose name is unique keeps the identity it had before, so nothing saved changes.
- `--diagnose --database` adds `db_site_plan_repeats`: how many Site Plan task names repeat on one record with different workflow keys (information only, never a failure).

## 5.70

- Roadmap A3: Building Code, Zoning, Sign and Historic now show who **has** each open review task, read live from Accela's workflow (the 5.69 task list), instead of the last person who acted on it. Rows say "Assigned to: <name>"; Full details adds the assigned date and department and keeps "Last action by" for the decision history. After a reassignment from A to B, My work, the reviewer filter and team workload count the task for B; A's earlier decision stays attributed to A.
- If the task list cannot be read, or Accela reports no assignee for an open task, the dashboard does not guess: rows say "Last action by: <name>", Full details says "Current assignment not reported", team workload lists the task under "Unassigned / not reported", and My work tells you when you acted last on an open task whose assignment is not reported. You can still choose your name in My work from the people who acted last.
- The task list has its own "Assignments" badge in Building Code Review. Its failure never blocks the lists: when the main report fails, the file fallback is still offered, and row totals in the support details count only the lists.

## 5.69

- Roadmap B1, server side (nothing staff see changes yet): views read only from the database now have one registry, `DATABASE_VIEWS` in `serve_dashboard.py`. Each entry gets its `/db/<id>.xml` endpoint, its own cache (one fetch at a time, errors remembered briefly), its freshness header and an answer check from the registry. Only registered ids are served, and an answer that breaks the check is an error, not data.
- The first entry is the live workflow-task list (`/db/tasks.xml`, `TASKS_SQL`). It reads every active task on Building and Zoning permits (inspection and closing stages left out) from live Accela data, through the same link Historic uses. Each task comes with its own identity, its current assignee, assigned date and department (separately from the last person who acted), its active/complete flags, status and dates. The next releases use it for "who has this task now" (A3) and the other reviews on each permit.
- `--diagnose --database` checks it too (`db_tasks_live`: the number of active tasks it would list).

## 5.68

- Roadmap A5: Site Plan Review follows the same source rule as Building Code Review and Historic. On `auto` (the default) it reads the database first and the report server only if that fails or answers unusably. Before, `auto` meant the report first and the database only while the report was unpublished, so publishing the report would have switched Site Plan's source by itself, and a report-server error never tried a working database. A computer can choose with `land_use_source` in its `settings.ini` (`report`, `database`, `auto`) or `PERMIT_DASH_LAND_USE_SOURCE`, like the other two. The 30-day test window is unchanged.
- When both the database and the report server fail, the error now names each one's answer ("Database: …", "Report server: …"). For Site Plan, whose report is not published, the database's reason and code come first. Recovery help for a report that could not be fetched now says that it is read from the database first and the report server second, and suggests asking for read access when the account was refused, instead of always suggesting the network or VPN.

## 5.67

- Roadmap A4: report badges no longer say "Current" just because a refresh worked. They say when the data was fetched and what kind of source it is: "Updated 9:58 AM · live data" for the active workflow and Historic (both read live Accela data), and "source age unknown" for Site Plan, whose tables are probably a daily copy but have no confirmed load time. The time is when the server actually fetched the data (it can serve a copy up to 20 seconds old), sent by the server with the answer. A downloaded file says it does not know when the report was run. The support summary lists each report's freshness.
- `--diagnose --database`: the copy-age check now says what it measures, "the newest workflow activity in the daily copy was recorded about N hours ago", instead of claiming the copy itself was updated then.

## 5.66

- Roadmap A2: the Historic view no longer hides an active review task whose fields are still blank. With the database source, the query now reports each Landmark / Local Historic task's own workflow flags (active, complete), and the page shows every **active** task, blank or not (blank = not started). Before, a task was shown only if it had a reviewer, status or comments, so a new Landmark Review beside an approved Local Historic Review disappeared from the list, the status cards, the reviewer filter and the workload counts.
- An approved (inactive) review beside an active one is no longer counted as current work or under its reviewer; Full details lists it as "Other Historic review". Permits waiting on Permit Issuance with approved reviews show as before. The report-server fallback, which has no flags, keeps the older rule.

## 5.65

- Roadmap A1: on `auto`, an empty database answer for Building Code Review now really falls back to the report server. The 5.64 check looked for the text `<Details`, which the database's empty answer also contains (its `<Details_Collection>` wrapper), so an empty Building Code, Zoning and Sign list could still show with a "database" badge. The server now counts the actual rows. It also falls back, once, when the database answer is not readable XML or its rows lack the record-number column the page needs (Historic too). An empty Historic queue is still accepted, and `database` still means the database only.

## 5.64

- Direct-SQL migration Phase 4: Building Code Review and the Historic view now read straight from the database by default (`auto`), and fall back to the report server by themselves if the database cannot be read (for example, an account without access). Each report's badge says "database" when it was used. A computer can go back to the report server with `active_workflow_source = report` / `historic_source = report` in its `settings.ini`.
- The installer now writes only the update folder into a computer's `settings.ini`. It used to copy the release's whole `launcher_settings.ini` there, which froze that release's defaults on the computer (a `settings.ini` value beats the release's own), so a later change of default, such as this one, would never have reached it. Choices already made in `settings.ini` are kept.
- On `auto`, an empty answer from the database for Building Code Review now counts as a failure and the report server is used. `PERMIT_DASH_ACTIVE_SOURCE` / `PERMIT_DASH_HISTORIC_SOURCE` now win over `settings.ini` in the desktop app too, as `PERMIT_DASH_UPDATE_SOURCE` does. A refused Historic database read names live Accela data rather than the reporting database.

## 5.63

- The Historic view can read live Accela data straight from the database instead of through the report server: direct-SQL migration Phase 3. Off unless a computer chooses it, with `historic_source` in `%LOCALAPPDATA%\PermitDashboard\settings.ini` (`report`, the default; `database`; or `auto`). It lists the same permits the Historic reviewers agreed on: Landmark Review or Local Historic Review active, or Permit Issuance active with one of those reviews approved. It also fills in the Landmark designation and district. It reads through the reporting database's link to Accela, so the person's account must be allowed to use that link; the Historic badge says "database" when it was used.

## 5.62

- Building Code Review can read its data (the active workflow report) straight from the database instead of through the report server: direct-SQL migration Phase 2. Off unless a computer chooses it, with `active_workflow_source` in `%LOCALAPPDATA%\PermitDashboard\settings.ini` (`report`, the default; `database`; or `auto`, the database first and the report server if that fails). The query is the report's own (a plain read of the same view), so the same permits appear; the Active workflow badge says "database" when it was used. Needs the person's own read access to that database.
- `--diagnose --database`: the Site Plan check now counts what the Site Plan list shows (its four record types, not closed, opened in the last 30 days) instead of every active task in the table, and the messages keep "Site Plan", "Accela" and "Historic" capitalised.

## 5.61

- New support check for the planned move from report-server reports to reading the databases directly (Phase 1; nothing staff see changes): `python serve_dashboard.py --diagnose --database` also checks, with the signed-in user's Windows account, that it can read the active workflow view, the Site Plan tables and live Accela data for Historic, and how old the daily copy of Accela is (more than 96 hours fails). Each check reports only pass/fail and a count; no rows, server names or error text. Off unless `--database` is given; `--skip-ssrs` skips it too. The four read-only queries are fixed text in `report_scripts.py`.

## 5.60

- Rename the Land Use Review section to **Site Plan Review**: the header switch, its view, report badge and banners, the age-limit note, data checks, the Work Center notes and the server's database and diagnostic messages now say Site Plan. The SSRS report keeps its name ("Land Use Active Workflow Tasks"); the recovery link names it. Saved filters and personal tracking are unaffected (the internal id stays `lu`).

## 5.59

- Maintainability only; no intended change in behaviour. The fixed text the server runs (the Land Use SQL, both PowerShell scripts) and the error-page reason parser move from `serve_dashboard.py` into a new `report_scripts.py`, which ships with every release. If that file is ever missing, the desktop app shows a "reinstall" dialog instead of failing silently.
- The two largest dashboard partials are split by responsibility: `68-work-render.js` (drawing the My work & team panel, out of `65-work-center.js`), and `71-saved-filters.js` and `72-contacts.js` (out of `70-rendering.js`). The last long or complex functions are split too: the work-center wiring, its storage read/write, `recordFilterState`, the Land Use data checks and the icon tool's PNG decoding. Work-center comments now explain the storage merge, queues, change tracking and restores.

## 5.58

- Maintainability only; no intended change in behaviour. The work-center modules (62, 64 to 67) are reformatted to one statement per line, and every function in them now carries a comment saying why it exists. The largest functions are split into named steps: the filter pass (`apply`), record clicks (`recordClick`, now a table of small handlers), report freshness text, start-up wiring (`init`), track rows, the Full details task panel, the Metrics panel, email sending, Data checks and the server's `main` and `--diagnose`. The Plan/Zoning column ingest and the task status wording are now shared helpers instead of duplicates. Golden render output and all browser scenarios are unchanged.

## 5.57

- A downloaded file now replaces only the reports it contains. A file that fails to read (for example a saved sign-in page) no longer discards a report that was still arriving from the server, and no longer leaves the report badges stuck on loading.
- Metrics "jump to permit" also clears the queue preset and Land Use task type, so the record it names is always shown. The Full details "Copy address" button keeps its label after copying.
- Email text drops accents instead of whole letters ("José" becomes "Jose"). The Historic instructions subject has no stray separator when the address is blank. LM Agency Verification subtask labels follow the configured parent task name.
- Recovery help points to the dashboard log file instead of a console window the desktop app does not have. The browser waits 30 seconds beyond the server's Land Use budget. Unknown saved theme values are ignored.

## 5.56

- Preserve expanded tasks/comments, open contacts, selected recipients/templates and list keyboard focus when late reports rebuild the list. Reuse the shared normalized task cache outside its construction.
- Search displayed status wording and missing-field placeholders. Exclude closed Land Use records consistently from workload categories, metrics, header membership and filter options.
- Treat negative received/resubmitted wording as applicant waiting; normalize city/state suffixes without ZIPs; centralize the unchanged Land Use window note and Central operational timestamps.
- Preserve specific backup validation errors, add a labeled Land Use report recovery link, identify database-backed data in support details, and clarify diagnostic timeouts/ping logging.

## 5.55

- Protect personal tracking with serialized, conflict-aware cross-window saves, form baselines and draft-preserving reload; refuse overwriting corrupt/unsupported personal storage.
- Separate optional observation history from personal records so history quota failures do not prevent notes from saving; retain version-1 backup compatibility.
- Advance observations only after successful rendering; cache immutable task/quality projections and defer offscreen layout for large reports while preserving all records in counts/search/print.
- Preserve keyboard focus across work-panel redraws; add cross-window, 200% equivalent zoom, seeded task-reordering tests and a reproducible offline 500/2000/10000-record benchmark. Document measured limits and broader-coverage acceptance steps while retaining the 30-day Land Use window.

## 5.54

- Optimize desktop reading for Full HD office monitors with an aligned, centered 1680px workspace and less vertical header/filter padding while preserving readable text and user-selected density.
- Bound long work explanations and detail comments to comfortable reading widths; verify native Full HD and reduced CSS workspaces representing display scaling, browser chrome and zoom. Narrow-window/mobile and print rules remain independent.

## 5.53

- Add a cross-staff Data checks queue under My work & team for missing reviewers on actionable tasks, missing usable clock dates, unrecognized/missing statuses, and Land Use flag/status evidence gaps.
- Explain each check, its reported task/reviewer/source freshness, and what to verify in Accela; filter by check type or search and open the affected record directly. Checks do not change assignments, completion, readiness or workload rules.

## 5.52

- Make workload counts open exact matching tasks and change entries open their records. Preserve work-list position and focus on returning from details.
- Add reviewed personal backup export/import with validation, conflict protection and explicit replacement; report history and personal drafts are excluded.
- Surface due follow-ups, combined-source coverage warnings and record coordination summaries that exclude private notes.
- Separate My work, Changes and Team workload with accessible tabs; add remembered compact rows alongside reading cards. Add a live staff pilot script and results template.

## 5.51

- Add My work & team across loaded reports: personal action/warning/waiting queues, compact team summaries and next-action guidance without inventing dependency blockers.
- Add browser-local watchlists, follow-up dates, personal notes and work-in-progress markers; retain tracked records that leave reports and surface storage failures.
- Compare successful server snapshots per source, with personal change acknowledgments; failures and downloaded files cannot imply completion.
- Add evidence-based handoff queues with first-observed readiness and staff/task-type workload tables. Retain existing warning rules and the Land Use 30-day test window. See docs/DAILY_WORK.md for coverage and storage limits.

## 5.50

- Add a saved Land Use open-task-type filter that combines with assigned staff, department and status on the same explicitly active, unfinished task. Retain historical actors separately instead of treating them as assignees.
- Keep saved staff selections while their report is still loading. Explicit unfinished flags override approved-looking text; include inactive unfinished LM children as readiness evidence without counting them as active workload.
- Flag LM Agency Verification readiness only when its parent is explicitly active/unfinished, at least one subtask is reported, and every reported subtask is explicitly complete. Add record/detail badges, a section count and a ready-record queue; cached/file/stale data is qualified as a loaded copy. No workflow is advanced automatically.

## 5.49

- Keep incomplete/negative Land Use statuses out of completion categories and order duplicate tasks by full workflow timestamps, retaining day-based ages.
- Give Land Use a source-specific deadline and single-flight wait covering both bounded SSRS and SQL process budgets; normal report deadlines stay unchanged.
- Explain overlapping status-card counts and label partial approvals/completions as tasks.
- Compact multi-task records to primary/filter-matching tasks, with accessible expansion, open/complete totals and matching-task emphasis. Long comments expand on demand and open automatically for matching searches. Full details retain every task and complete comment.
- Use at most two wider review cards per row in full details, stacking based on available reading width.

## Development dependency audit — 2026-11-22

- Update GitHub Actions to current reviewed releases pinned by immutable commit SHA; avoid persisting checkout credentials and bound job durations.
- Update development-only Playwright to 1.65.1 with an integrity lockfile, script-free installation and npm audit; pin Pyflakes 4.1.0 with verified hashes.
- Add weekly Dependabot update proposals and document runtime patching and trusted update-folder permissions. Staff runtime/version is unchanged.

## 5.48

- **Land Use Review works before its report is published.** While the
  report server says "Land Use Active Workflow Tasks" cannot be found, the
  dashboard runs the report's own query against its database (AccelaReporting
  on sqlelam) with your Windows sign-in, the same way the report's built-in
  connection and SSMS do. Nothing is installed. The Land Use badge then reads
  "Current · <time> · database". Once the report is published, the dashboard
  uses it automatically.
- This only works for people whose own Windows account can read that
  database. Anyone else sees why ("your Windows account cannot read the Land
  Use data ...") and can still load an exported XML file.
- The query is built into the dashboard (`LAND_USE_SQL` in
  `serve_dashboard.py`), not read from the .rdl on the shared drive, so
  editing that file cannot change what every computer runs. If the report's
  query changes, the dashboard needs an update. `LAND_USE_SOURCE` chooses
  "auto" (the default), "report" or "database".
- `--diagnose` passes the Land Use check when the database answers while the
  report is not published.

## 5.47

- **More room on every row:** the description now sits on the same line as
  the permit (or record) number and address, wrapping beside them when it is
  long, instead of taking a line of its own. On a phone they still stack.
- **Full details** shows the number, address and description together on its
  title line, for building permits and land use records alike.
- Full details no longer adds "(With the City)" after a review's stage.

## 5.46

**Land Use Review**, a second section of the dashboard.

- **A switch in the header: Building Code Review | Land Use Review.**
  Building Code Review is the dashboard as it was (Building Code, Zoning,
  Sign, Historic). Land Use Review is new and has its own list, filters,
  status cards, metrics, saved filters and report status. The dashboard
  opens where your saved filters say, and Reset stays in the section you are
  in.
- **Built on the "Land Use Active Workflow Tasks" report** (LNDUSE, LNDMAP,
  LNDMAC, LNDSPR records). Each record is one row with its open tasks listed
  beneath it: the task (LM Agency Verification subtasks named under it), who
  it is assigned to and their department, Accela's status, the status date
  and comments. The task that most needs attention decides the record's
  status card and age, and is marked "Most urgent".
- **Same rules as the rest of the dashboard:** queues (My review queue by
  Assigned To, Unassigned, Waiting on Applicant), a Department filter and a
  reviewer filter that must match the same task, search, Full details,
  contacts (Applicant and Responsible party), Open in Accela, business-day
  ages counted from the status date (or the open date until a task has
  one). No time limits yet: ages are shown, never flagged as due soon or
  overdue. "Generate Template" offers a blank email for now.
- **Until the report is published** in the Permits folder, Land Use Review
  says the report is unavailable (Building Code Review is not affected) and
  can be tested by loading an XML export of the report with "Load XML
  reports". The report's address is `LAND_USE_URL` / `LAND_USE_XML_URL`.
- Building Code Review now shows only its own reviewers, report badges, data
  notes and permit count; `--diagnose` checks the Land Use report too
  (`ssrs_land_use`).

## 5.45

- **Full details opens as a large window over the dashboard.** The
  dashboard behind is dimmed and set aside (it cannot be clicked or
  scrolled) until you close the window with the close button, Escape or a
  click on the dimmed edge. The window uses nearly the full width of the
  screen and is as tall as the permit needs: a band across the top with the
  address, description, Open in Accela / Copy buttons and the permit's
  facts; the reviews side by side as cards; contacts and email on the
  right. On a narrow window it fills the screen and stacks.
- Removed the "Zoning Details" / "Building Details" expanders on each row;
  Full details shows every review at once.
- Removed the "Clock" line from Full details. The age badge ("Overdue ·
  24 business days") stays, and its tooltip still gives the limit.
- Removed the note under "Copy Permit Number" in the permit number's menu.
- Fixed: opening Full details for another permit could keep the previous
  permit's scroll position instead of starting at the top.

## 5.44

- **More permits above the fold.** The data-quality notes (rows skipped,
  unrecognized statuses, permits not shown in any view, with their permit
  numbers) are now one summary line, "Data notes: 1 row skipped ·
  1 unrecognized status · 1 not shown in any view", with **Details** to open
  the full list. Whether it is open is remembered in this browser.
- The report badges, the data notes and "N of M permits shown" now share
  one line above the list. The first permit starts about 90px higher on a
  desktop screen (401px to 307px at 1440 x 900; 521px to 436px at
  1024 x 768) and about 40px higher on a phone.

## 5.43

- Fix drawer mode, backdrop, background scroll locking and keyboard focus when resizing across the phone breakpoint, including recovery dialogs.
- Stack review fields according to actual list width, so opening the drawer cannot leave measured columns overflowing at tablet widths.
- Start newly selected permit details at the top, and restore focus after the fallback clipboard operation.
- Preserve a high-contrast white keyboard focus ring on navy header controls and remove the duplicate search focus halo.
- Soften warning surfaces while preserving labelled urgency badges; clarify selected status cards with a tinted fill and use consistent monochrome header icons and tabular numerals.

## 5.42

Display, part 5: phones, tablets, touch and contrast.

- **The filter bar never takes over the window.** It stays at the top while
  you scroll only where there is room, and then never more than about half
  the window high (with many reviewers it scrolls inside itself). On
  phones and short windows it scrolls away with the page.
- **Smaller header on phones** (about 175px instead of 230px), with Filters
  and Reset side by side under the search box, and the status cards in one
  row that scrolls sideways.
- **Touch-sized controls.** On touch screens and narrow windows every
  button is at least 36px tall (header, view and status buttons, Contact,
  Full details, age, balance, chips, banner and drawer buttons).
- **Contrast.** Status cards that are not selected (every card, until you
  pick one) were drawn at half opacity, about 2.6:1 contrast; they now use
  muted colours at 4.5:1 or better with a dashed outline, and a selected
  card has an accent outline. In dark mode, text on the selected view
  button was white on light purple (2.5:1); it is now dark.
- Changing department while a permit's Full details panel is open puts
  that department's review first in the panel.
- On a wide screen, Escape closes the Full details panel even when focus
  is in the list or filters (unless it just closed a contact panel or menu).
- The plain buttons in the page body (Reset filters, Clear saved view,
  Open recovery) are styled like the others.
- Wording: "1 permit with an unrecognized status", "1 inactive-only permit",
  "1 row skipped".
- Checked with no sideways page scrolling at 320, 390, 600, 820, 1024 and
  1440 pixels wide (filters open, drawer open, metrics open).

## 5.41

Display, part 4: a detail drawer for each permit.

- **Full details** on every row opens everything about that permit in one
  panel: every open review in every department (the selected view's
  first), each with its stage and whose turn it is, status, reviewer,
  status date, an "Overdue · 24 business days" style age, which date
  starts its clock and the limit that applies, and comments; the permit's
  intake date, balance, districts; Open in Accela, Copy Permit Number,
  Copy address; and the contacts with the email templates for the
  selected view, exactly as in the row's Contact panel.
- **On a wide screen** the panel sits beside the list, which makes room for
  it, so nothing is covered and the list stays usable: another row's Full
  details switches the panel to that permit. **On a narrow screen** (under
  900 pixels) it covers the page; the rest of the page is set aside until
  it closes.
- **Keyboard:** Enter on Full details opens it with focus on its title;
  Escape or the close button closes it and returns focus to the button
  that opened it. On a narrow screen Tab stays inside the panel.
- The panel is built only when opened and is rebuilt if the data refreshes
  while it is open.
- Fixed: a row whose right-hand chips needed most of the width (several
  district badges in a narrow window) could squeeze the address to one
  letter per line; the chips now wrap instead.

## 5.40

Display, part 3: how fresh each report is.

- **A status badge for each report** above the list: "Active workflow ·
  Current · 8:41 AM", "Historic · Refreshing...", "Refresh failed · showing
  8:41 AM", "Unavailable", "Downloaded file" or "Loaded 5 hours ago" (a
  window left open, configurable as `REPORT_OLD_AFTER_MINUTES`). Icons and
  words, not colour alone; the badge's tooltip names the views that use
  that report. The report the selected view reads is outlined.
- **A banner only where it matters.** When the selected view's report is
  still loading, failed, is a downloaded copy or has not been refreshed
  recently, one banner says so, with **Refresh data**, **Load downloaded
  XML...**, **Recovery help** and the error details. A Historic outage no
  longer puts the Building Code, Zoning and Sign views under a warning; the
  Historic button shows a warning mark instead.
- Fixed: when the main report failed but Historic loaded, the page said
  "Last successful load ... Source: report server" with no sign of the main
  failure. Each report now shows its own state.
- Fixed: a Historic failure was reported twice in different words (on the
  health line and on the Historic tab); it is now said once.
- The health line now only describes the data ("1 row skipped: missing
  permit number", unrecognized statuses). Load times are on the badges, in
  Central time like the header.

## 5.39

Display, part 2: a simpler filter bar.

- **One line of everyday controls.** Department (Building Code, Zoning,
  Sign, Historic), Queue, search, a **Filters** button and **Reset** sit on
  one row. Reviewer and (in Historic) District or landmark move into the
  area the Filters button opens; while it is closed, the button shows how
  many of those filters are on ("Filters 1").
- **Active filters as removable chips.** Below the status cards, every
  filter in effect (search, queue, status, Needs Review stage, reviewer,
  district) is listed as a chip; click a chip to remove just that filter.
  **Clear filters** removes them all but keeps the department you are in;
  **Reset** also returns to the first view, as before.
- Saved filters ("Save my filters"), queue presets, per-department filters
  and Refresh data work as before.

## 5.38

Display, part 1: rows, urgency and density.

- **Clearer rows.** The permit number and address lead each row in larger
  type; the description has its own line beneath them and wraps in full. The
  review the selected view is about carries an accent edge; the other
  department's review (behind its "Details" expander) reads quieter. When a
  permit has two open Historic tasks, the one that decides its status, age
  and queue is marked "Most urgent".
- **Urgency in words, not only colour.** The age chip reads "Overdue · 24
  business days", "Due soon · ...", "Review done · ..." (stages that never
  become overdue) or "No start date", with an icon. Beside it, "Since intake
  03/02/2026" or "Since status 03/10/2026" says which date starts the clock;
  the chip's tooltip and screen-reader label give the limit that applies
  ("Limit for Needs Review: due soon at 5, overdue at 10 business days").
  Business-day counting, thresholds and ownership rules are unchanged.
- **Compact / Comfortable display**, a switch in the header, remembered in
  this browser. Compact shows more permits; Comfortable has larger text and
  more room. Both work in light and dark themes.
- Fixed: review columns were measured at a fixed 13px and only from each
  permit's first task, so long review names and a second Historic task's
  heading could wrap onto two lines.

## 5.37

- Create contact and email-template controls only when a contact panel is first opened; keep search available for all contact details.
- Update failure/loading metadata without replacing working rows or open contact panels when report data is unchanged.
- Cache normalized task projections per snapshot/day and reuse unchanged search highlights across list filter changes.
- Include registered future review tracks and review comments in search.
- Retain downloaded-file source labels when daily ages recalculate.

## 5.36

- Keep a separate saved filter set for each review view, with current-session selections restored when switching departments.
- Add shared My review queue, Unassigned, Overdue and Waiting on Applicant presets. Reviewer identity is explicitly selected and stored only in this browser.
- Match reviewer, queue and category on the same task; secondary Historic tasks now contribute to category counts and filtering.
- Refresh ages at midnight and when returning to an older tab, without requesting reports or changing their load times.
- Reuse layout, sorting, column measurements and metrics when only list filters change.

## 5.35

- Load and display each report independently; main-report failures no longer block Historic, and slow Historic requests no longer delay Building/Zoning/Sign.
- Keep generation-checked snapshots, timestamps, source and errors per report; merge from clean main copies to prevent cross-source cache mutation. Requests have a client deadline.
- Accept downloaded main and Historic XML files separately or together, and display view-specific report freshness plus privacy-safe per-source support status.


## 5.34

- Add shared review-task selectors with per-track status, deadline and ownership policies; calculate metrics directly from permit/task data rather than rendered HTML.
- Use the same missing-date intake fallback for task and permit ages. Overdue/unassigned permit totals account for every active task; reviewer workload counts each task.
- Identify all unfinished blocking reviews and exclude reviews that are already approved.


## 5.33

- Hold OS-released shared leases for active desktop releases; serialize installation and cleanup, and never prune active versions or another worker's staging folder. Pre-5.33 releases are retained because their launchers did not hold leases.
- Healthy installed releases are immutable (reinstalling identical code is safe); per-machine update-source changes remain supported.
- Use unique atomic current-pointer files and staging directories. Validate essential bootstrap files and declared version before selecting a release, allowing a healthy fallback when the selected release is damaged. New bootstrap checks reach existing installs when their installer is rerun.


## 5.32

- Reject extra positional Historic columns and misplaced task dates; support named Historic columns for the report owner's migration. Text-to-text swaps in positional exports remain impossible to prove safe without named columns or schema metadata.
- Keep superseded network responses from changing the Historic fallback cache.
- Keep the main report authoritative for descriptions when both reports contain a permit.


## 5.31

- **"A new version is waiting" is now said out loud.** If the shortcut is
  opened while an older copy of the dashboard is still running (typically: an
  update was installed while a window was open), the new window still opens
  onto the running copy so work is not interrupted, and a message then
  explains: "The dashboard is already open, running version 5.29. Version
  5.31 has been installed. To switch to it, close every Permit Review
  Dashboard window, then open the shortcut again." Before, the old version
  simply opened with no sign that an update was waiting.

## 5.30

- **Historic metrics count each task under its own reviewer.** When a permit
  has both a Landmark Review and a Local Historic Review open, the Metrics
  panel's "who is working on what" table now counts each task under its own
  reviewer, with that task's stage, age colour and comment (and clicking a
  count lists it). Before, the permit counted only under the reviewer of the
  more urgent task, although the reviewer filter already found it under both.
  The totals at the top still count each permit once.

## 5.29

- **When a report fails, the dashboard shows the report server's own
  reason**, not just "HTTP 500". The report server explains a failure in the
  error page it sends back (for example "An error has occurred during report
  processing. (rsProcessingAborted) Query execution failed for dataset
  'ActiveReviewPermits'. (rsErrorExecutingCommand)"); the fetch now passes that
  on. The Historic line under the header reads "The Historic report could not
  be loaded (HTTP 500: An error has occurred ...)", the main report's error
  screen starts with it, and the log records it. In November 2026 learning
  that reason took a manual test in Edge. Only the error page's text is kept
  (an error page holds no report data), capped at 400 characters; the
  `--diagnose` output still uses its fixed wording.

## 5.28

Groundwork for more views. Nothing changes on screen.

- **The views are now defined by one table** (`REVIEW_TYPES` in
  `src/js/15-review-types.js`). The view buttons are built from it, and the
  filters, record layout, ages, metrics panel, email-template choice and saved
  filters all read it instead of each repeating its own Building / Zoning /
  Sign / Historic checks. A view that reuses an existing review is one table
  entry; one with its own report follows a checklist. Verified unchanged: every
  test, the recorded record and metrics output, all browser scenarios, and a
  check that the table's rules match the old ones for every combination.
- The Historic code is gathered into its own file (`55-historic.js`), and the
  server's report endpoints are a table (`REPORT_ENDPOINTS`).

## 5.27

- **`--diagnose` checks the Historic report too** (new check
  `ssrs_historic`), with the same privacy rules: no report data, addresses or
  raw errors in the output. A report the server reaches but cannot run (HTTP
  500, what the Historic report did in November 2026) now gets its own
  message pointing to the report's owner, for either report.

## 5.26

For whoever publishes releases.

- **`Install\Check_Update_Folder.bat`** checks an update folder the way staff
  computers use it, and says in plain words what is wrong: no `latest.txt`, a
  version that is not there, a release copied without `RELEASE_FILES.txt` or
  with files missing (what stalled the 5.19 update), or a renamed folder. It
  also lists every other version as "Ready" or "Not ready", so a release can
  be checked BEFORE `latest.txt` is switched to it, and shows which versions a
  rollback can use. It only reads.
- **`tools/make_update_package.py`** builds the zip for an update folder
  (`--target production` / `--target test`, or `--update-source PATH`), with
  the release, the Install folder and a README listing what is new
  (`--since 5.24`). It never contains `latest.txt`.

## 5.25

- **A failed Historic refresh keeps the last good Historic data.** If the
  Historic report worked earlier in the session and a later Refresh cannot
  get it, the Historic view keeps showing the earlier copy instead of
  emptying, and the line under the header says so ("The Historic report could
  not be refreshed (HTTP 500); the Historic view is showing the copy loaded at
  10:45 AM"). The main report already behaved this way. Nothing is saved to
  disk; the copy lasts as long as the window.

## 5.24

Fixes from a full code review.

- **A long email no longer risks pasting the wrong text.** For a message too
  long for an Outlook link, the draft (with its "paste the message here"
  note) now opens only after the copy has really succeeded. Before, it opened
  as soon as the copy was requested, so if the browser then refused the copy,
  Ctrl+V pasted whatever had been copied earlier, into an email to an
  applicant. If the copy fails, the full message is tried as a link instead,
  with an explanation.
- **A short Historic report is no longer refused over one odd row.** The
  layout check is meant to tolerate one odd row in ten, but under 20 rows a
  single unusual permit number rejected the whole report.
- **"N of M permits shown" counts the permits in the view you are on.** It
  counted every permit loaded, so Historic-only permits inflated the
  Building, Zoning and Sign counts (and the reverse on the Historic tab).
- **Refresh is faster:** the main and Historic reports are now requested at
  the same time instead of one after the other.

## 5.23

- **Historic email template: "Historic or Landmark Application Instructions".**
  It is the only template the Historic view offers (the other views keep
  theirs and never show it). It uses the Preservation Planning team's wording
  and fills in the permit number, address and description; the four links
  (Certificate of Approval, Secretary of the Interior's Standards, Historic
  District Standards, Illustrated Design Standards) and the Preservation
  contact details are in `CONFIG.HISTORIC`. Pick it under "Email templates" in
  a record's Contact panel, as for the others.
- **Long messages are sent by copy-and-paste.** This message is about 2,450
  characters as a link, past the roughly 2,000 that Outlook will take (a
  longer link is refused silently, the window never opens). So when a message
  is too long, "Generate Template" copies the full text, opens the draft with
  the recipients and subject already filled in and a one-line note, and the
  button says "Message copied - paste it into the draft (Ctrl+V)". Click in
  the message area and press Ctrl+V. Shorter templates work exactly as
  before. (`CONFIG.EMAIL_MAX_LINK`, `planEmail`.)
- **District 0 is removed.** A district of 0 now means "none": no "District
  0" bubble and no filter pill. (Districts 1-5 are unchanged; a number above 5
  still shows as "District N".)

## 5.22

- **The Historic view shows both review tasks.** The report carries two
  separate tasks, Landmark Review and Local Historic Review, each with its own
  reviewer, status, comments and date. A task is shown when it has data; if
  both do, both are shown, one under the other, labelled and edged in
  different colours (blue for Landmark, green for Local Historic). Until
  either has data, one "not started" block stands for the permit: the Local
  Historic task if the report lists it as open, otherwise the Landmark task.
  (Before this the dashboard read only the Local Historic columns and ignored
  the Landmark ones.)
- **When both tasks are open, the permit is judged by the one that needs
  attention most** for the status cards, the age colour and the Metrics panel:
  Needs Review, then In Line, then Revisions Needed, then Approved. A task
  that is Not Required never counts.
- **The reviewer filter finds a permit by either task's reviewer.**

## 5.21

- **The Historic report has moved.** It is now
  `Prod/Local/Building Inspection/Permits/ActiveLandmarkHistoricReviewPermits`
  (`HISTORIC_URL` and `HISTORIC_XML_URL`, changed together). The report names
  itself differently in its XML now, so the dashboard accepts both the new
  name and the old one.
- **The district column is now a number.** 1 = Mansion Hill, 2 = Third Lake
  Ridge, 3 = University Heights, 4 = Marquette Bungalows, 5 = First
  Settlement (`CONFIG.HISTORIC.DISTRICT_CODES`). The bubbles and the group
  filter read it. A number not in that list shows as "District N" (with its
  own bubble and filter pill) instead of disappearing, and the older text
  form of the district still works.

## 5.20

Historic view refinements.

- **District and landmark bubbles.** Each Historic record shows its group(s)
  as bubbles in the header: Marquette Bungalows, Third Lake Ridge, First
  Settlement, Mansion Hill, University Heights, Landmark, Adjacent to
  Landmark. A permit can have a district and a landmark designation, so it can
  show two. The bubbles appear on the Historic view only.
- **Filter by those seven groups.** A row of pills under the Historic tab
  selects one or more groups (a permit matches if it is in any selected
  group). The selection is part of "Save my filters" and cleared by Reset.
  A district the report names that is not one of the seven still gets its own
  bubble and pill instead of disappearing. (The groups are
  `CONFIG.HISTORIC.GROUPS`.)
- **The "Task" line is gone** from the Historic record (and the district line
  that sat beside it; the bubbles replace both). The open task and district are
  still searchable.

## 5.19

- **New Historic view**, alongside Building Code, Zoning and Sign (the word
  "Review" is dropped from all four labels). It lists permits that have an
  active Landmark or Local Historic review task, and works like the other
  three: status cards, reviewer filter, age colouring, search, saved filters
  and the Metrics panel. Each row shows which task is open, the historic
  district and any landmark designation.
- **Second report.** The Historic view reads the report "Active Landmark
  Historic Review Permits" through a new local endpoint (`/historic.xml`),
  fetched with the same Windows login as the main report. A permit in both
  reports gets a Historic review alongside its other reviews; a permit only
  in the Historic report appears under Historic only.
- **If the Historic report cannot be loaded, the rest still works.** The other
  three views load normally; the header line and the Historic tab say why
  ("The Historic report could not be loaded (HTTP 404) ..."). Loading a
  downloaded file does not include Historic data (the header line says so).
- **The Historic report is read by column position** (it names its columns
  `cell0`, `cell1`, ...). The dashboard checks that the permit-number,
  intake-date and status columns still hold what it expects, and refuses the
  report with a clear message instead of showing wrong data if it was edited.
  The column table is `CONFIG.HISTORIC`.
- Historic statuses use the existing categories: no status yet = In Line For
  Initial Review, Assigned for Review = Needs Review, Resubmit = Revisions
  Needed, Approved = Approved (kept in the list), Not Required = excluded as
  inactive. Age counts from the intake date until the historic task has a
  status date (the report carries no "task became active" date).
- The data-health line counts Historic permits correctly (a Historic-only
  permit is not "no review status").
- `HISTORIC_URL` in `serve_dashboard.py` must equal `HISTORIC_XML_URL` in the
  dashboard source (enforced by a test, like the main report).

## 5.18

- **The data-health line now names the permits it excludes**, e.g.
  "1 inactive-only permits excluded from active views (BLDRES-3)" (first five,
  then "+N more"), for inactive-only, no-status and unrecognised-status
  permits. Before, staff had to hunt through the report for the one permit.
- **A new, separate reason: "zoning-type permits with only an open Building
  Code review".** ZON / BLDCRZ / BLDRRZ permits never have a Building Code
  review by design, so a permit whose only open review is that one is hidden.
  It used to be counted as "inactive-only", which was wrong: its review was
  still in line, so filtering the report for Withdrawn/Closed/Not Required
  found nothing. (Likely the cause of a report of "1 inactive-only permit"
  that still looked in line for review.)

## 5.17

Deployment readiness for the desktop app.

- **Installing from a new package re-points a computer.** The installer used to
  keep whatever update folder a computer already had, so testers installed from
  a test folder could never be moved to production. A package whose
  `launcher_settings.ini` names an update folder now sets it (a package that
  names none leaves the existing choice alone; `--update-source` still wins).
- **The installer test-starts the shortcut's exact command** (`--check`:
  loads the installed program, opens nothing) and says so if it would not
  start on this computer, instead of the user finding out by double-clicking.
  It also reads the update folder and says which version it publishes, or
  warns if the folder cannot be read.
- The installer's test start (`--check`) never shows a dialog: when nothing is
  installed it fails silently and at once. (Found by Windows CI, where the
  "files not found" dialog waited for a click nobody could make. A normal
  double-click still shows it.)
- `Install_Dashboard.bat` uses `pushd` so it also works from a `\\server\share`
  path; new `Uninstall_Dashboard.bat`.
- **`tools/stage_deployment.py`** builds the complete deployment package for a
  given update folder (share layout, installer with the path preset, a
  labelled update-test copy, step-by-step instructions and a tester checklist).
  `tools/publish_release.py` gained `--with-installer`, `--update-source`,
  `--test-version` and `--no-latest`. The update folder path lives only in the
  installer, never inside a version folder.
- Tests run the documented test procedure itself (copy to the share, install,
  publish the test version, edit `latest.txt`, update, roll back, move to
  production).

## 5.16

- **Desktop app.** Staff run `Install_Dashboard.bat` once; it installs the
  program in their own folder (no administrator rights) and adds a
  "Permit Review Dashboard" shortcut to the desktop and Start menu. The
  shortcut opens the dashboard in its own Edge app window (no tabs or address
  bar, with an icon), with **no command window**, and closing the window quits
  the program completely.
- **Always the latest version.** If an update folder is configured
  (`launcher_settings.ini` / `settings.ini`), each launch reads its
  `latest.txt` and installs the version it names before opening (a few
  seconds; if the folder can't be reached it opens the installed version).
  `tools/publish_release.py` publishes a release (version folder first,
  `latest.txt` last, so a computer never sees a half-published release) and
  `--rollback` points everyone back at an older one. Each release lives in its
  own `versions/<number>/` folder, so an update never edits files in place.
- Server: the PowerShell report fetch no longer opens a console window when
  there is no console (it would have flashed on every Refresh); new `/ping`
  heartbeat from the page (used only as a fallback for noticing the window
  closed; carries no data, not logged); logs can be moved with
  `PERMIT_DASH_LOG_DIR`; the server is built by `create_server()`.
- Server, Windows: a second copy can no longer start on a port that is
  already in use. The server asked for `SO_REUSEADDR`, which on Windows (unlike
  Linux) lets another program share a listening port, so starting the
  dashboard twice - from `Start_Dashboard.bat` or a second shortcut click -
  ran two servers on one port instead of reporting "already running". Found
  because a launcher test took 10 minutes on the Windows CI runner while
  passing; the flag is no longer set on Windows, and a test pins it.
- Page: an icon (also used by the app window and taskbar) and the heartbeat.
  The icon is the supplied blueprint-with-magnifier artwork
  (`assets/app-icon.png`, background removed so it sits cleanly on any
  wallpaper); `tools/make_icon.py` builds `PermitDashboard.ico` and the
  favicon from it with the standard library only.
- The console launchers (`Start_Dashboard.*`, `Run_Service.*`) are unchanged.
- Tests: the update, rollback, bad-release, window and quit life cycle, the
  single-instance case and the heartbeat fallback run on every OS with a
  stand-in browser; Windows CI creates a real shortcut and reads it back.
  Docs: `docs/DESKTOP_APP.md`, acceptance checks, `INSTALL_SERVICE.md`.

## 5.15

Fixes from the 2026-11-08 bug hunt. Each finding was reproduced before it was changed; two were declined (see docs/BACKLOG.md).

- A balance that is not a plain number no longer shows a wrong amount. `1e6` showed `$16` (the `e` was stripped and the digits glued together) and `abc123` showed `$123`. Scientific notation now reads as the number it is (`$1,000,000`); anything else shows no balance. Commas, spaces and a leading `$` are still accepted.
- A phone extension is no longer part of the dial string: `+1 (608) 555-0101 x123` copied a 14-digit number. The number is dialled without the extension, which the button's tooltip names. A value that cannot be a phone number (fewer than 7 or more than 15 digits, e.g. `javascript:...` or `12345`) is shown as plain text instead of a button that copies junk.
- The data-health line no longer calls a permit "inactive-only" when its report row simply had no review status columns. Those are now reported separately ("permits with no review status in the report"). (The normal report writes `NULL` for a missing status, which still counts as a review not yet started.)
- Phone layout: the header buttons wrap on screens under 580px instead of forcing the page ~560px wide, the metrics tables scroll inside their panel instead of widening the page, an unbroken address wraps instead of running off the page, and at 320px the three review-type options are no longer cut off. Layouts at 600px and wider are unchanged (checked pixel for pixel on the sample data).
- Large reports: a filter change is about twice as fast (200 rows 40 to 20 ms, 1,000 rows 121 to 64 ms, 3,000 rows 510 to 237 ms). Column widths are measured once per review type and reused until new data arrives, and rows are only re-attached when their order actually changed. Very large reports (thousands of rows) are still limited by how many rows the browser lays out; that needs pagination, which is a product decision.
- Tests: balance, phone and health-count unit tests; a phone-button render rule; four new browser scenarios (320px layout, unbroken address, health line, row order and column re-measure on new data). One golden snapshot changed on purpose: a junk phone value is now plain text.

## 5.14

- Add `--diagnose` for Python/Windows/PowerShell, dashboard-file, local-health/version and authenticated SSRS checks. Reports contain only versions, allowlisted results and fixed guidance; no report values, connection details or raw exceptions.
- Add optional new-file-only JSON output and an explicit SSRS skip mode. Diagnostics do not start the server/browser or initialize log files. Invalid port guidance no longer echoes the environment value.
- Add a per-integration City Windows acceptance-record template and document the GitHub default-branch setting that is unavailable through the connected tools.

## 5.13

- Keep keyboard focus on a visible control after refresh and successful file recovery; do not steal focus from users who moved elsewhere while loading.
- Match recovery help to the failed step (download, XML content, local file or display); add browser regressions for focus and parse-specific support.

## 5.12

- Add explicit empty-result/reset guidance and explain metrics scope.
- Add support summaries containing version, load step and counts without report values, filenames or connection details. Saved views can be cleared explicitly.
- Improve recovery-dialog focus containment, Escape/return behavior, contact panel focus and control associations, and metrics drill-down focus restoration. Remove inappropriate menu roles from the copy action.
- Add keyboard, empty-state and support-privacy browser regressions; refresh intentional contact markup snapshots.

## 5.11

- Keep the last successful data visible on failed refresh, with an explicit stale-data notice and recovery actions. Restore the previous view after a rendering error.
- Distinguish download, XML, file-read and display failures; recognize correctly identified empty reports and reject incorrect report schemas.
- Show source, successful load time, skipped rows, unknown statuses and inactive-only exclusions. Exclude inactive-only sign records from lists and metrics as well.
- Extend browser regressions for recovery, schema checks, inactive signs and rendering rollback.

## Development and release checks

- Check pushes to both supported branches; build staff artifacts only from successful main pushes. Verify the ZIP contains only runtime files and correct Windows line endings. Document Windows acceptance and rollback.
- Add isolated Chromium regressions for loading, filters, saved preferences, refresh, search, metrics, file fallback and competing loads. CI artifacts wait for browser and unit checks.

## 5.10

- Remove the partially implemented READY_OVERRIDES_TRACKS option. Permit Issuance consistently supersedes underlying review categories in summaries, filters and metrics.

## 5.9

- Validate saved filter preferences and discard invalid storage so a successful report can always load.

## 5.8

- Preserve workflow timestamps when selecting duplicate report rows; calendar ages still ignore time of day.

Version numbers match `VERSION` in `serve_dashboard.py` (visible at
`http://localhost:8765/version`).

## 5.7

- Internal restructuring of the two longest rendering functions, with no
  change to what is shown: `renderOneRecord` (164 lines) is now a short
  composer over `recordFilterState`, `recordAgeState`, `renderPermitIdLink`,
  `renderContactBubble` and `recordDataAttrs`; `renderMetrics` is a thin DOM
  wrapper over the pure `metricsHtml(m, track)`. The output was checked
  identical to 5.6 on 6,000 random permits and 3,000 random metrics objects
  (and the check was shown to fail when defects are planted).
- Fixed: a row whose intake date the page cannot parse falls back to the
  report's raw text; that text was HTML-escaped twice, so an ampersand (or
  `<`, quote) showed as a literal `&amp;` in the row header. Rare (needs a
  malformed date), but now escaped once.
- Tests: `tests/js/render.test.js` pins the exact HTML for 12 permits and 4
  metrics cases in `tests/fixtures/golden_render.json` (refresh intentionally
  with `UPDATE_GOLDEN=1 node --test tests/js/render.test.js`), plus readable
  rules for the new helpers.

## 5.6

- Launchers converted to PowerShell. `Start_Dashboard.ps1` and
  `Run_Service.ps1` now do the work (check the files, find a Python that
  actually runs, start the server). `Start_Dashboard.bat` and
  `Run_Service.bat` remain as the double-click / Task Scheduler entry points
  and just run the matching `.ps1` for that one process with
  `-ExecutionPolicy Bypass`, so staff see the same window, messages and
  "press any key" on errors. Task Scheduler still points at
  `Run_Service.bat`. The Python server and the dashboard are unchanged.
- The Python check now also rejects the Microsoft Store "python" shortcut
  (which exists even when Python is not installed) instead of failing later.
- A machine whose policy blocks PowerShell scripts shows PowerShell's own
  message and keeps the window open; `INSTALL_SERVICE.md` says what to do.
- Tests: `tests/test_launchers.py` (static checks, plus runs the scripts in
  Windows PowerShell 5.1 and `pwsh` in CI).

## 5.5

Audit release: hardening and consistency; no change to what staff see on a
normal day.

- **Security:** the server now answers only requests addressed to
  `localhost`, `127.0.0.1` or `[::1]` (the Host header). Binding to
  127.0.0.1 already kept other computers out, but a web page open in the
  user's browser could use "DNS rebinding" to make the browser read
  `/ssrs.xml` as if it were that page's own site. Requests under any other
  name now get a 403. Use `http://localhost:8765/`, as the guide always said.
- A mistyped `PERMIT_DASH_PORT` (text, or a port below 1024) now stops with a
  message that says what to do, instead of a Python traceback.
- The "server busy" 503 reply computes its Content-Length from its text
  rather than a hard-coded 60 that would break on the first wording change.
- Day counting (`daysBetween` and helpers) now compares calendar dates and
  ignores time of day. In the normal business-day mode nothing changes
  (the page already used midnight). It fixes the calendar-day fallback
  (`COUNT_BUSINESS_DAYS: false`), which was one day short across a daylight
  saving change, and which returned negative ages for future dates (now 0).
- Developer tooling: new tests for the Host check and port setting; DST and
  time-of-day tests pinned to US Central (`tests/js/dates.test.js`); an
  email-link length guard; a test enforcing the var/function-only JS style
  from AGENTS.md. CI uses Node 22 and plain `node --test`. Removed the
  one-time `scripts/publish_to_github.ps1` (the repository exists) and
  refreshed the docs that still described the old layout.

## 5.4

- Dashboard: the header now shows the running server version ("Server v5.4")
  under the timestamp, so staff can quote it when reporting a problem. It is
  hidden when the page is opened as a file or the server does not answer.
- Comments only (no behaviour change): removed references to files that were
  never in the project, rewrote the contradictory Accela V360/classic
  comment, removed a duplicated age-threshold comment, and reworded stale
  references to the v2 generator.

## 5.3

- Server: when it refuses a connection because it is busy, it now reads and
  discards the request before closing, so Windows no longer resets the
  connection and the browser reliably sees the "server is busy" message.
- Documented minimum Python is now 3.14 (README, INSTALL_SERVICE, AGENTS);
  CI tests 3.14 on Windows and Ubuntu 24.04.

## Unreleased

Repository and tooling only; no change to what staff run.

- Dashboard source split into `src/` (page shell, CSS, 15 JS partials) and
  assembled by `tools/build_dashboard.py`. The built
  `Permit_Review_Dashboard.html` is committed and is byte-for-byte the same
  file as before the split. CI and a test fail if it is out of date;
  `make_release.py` refuses to zip a stale build.
- Added `tests/fixtures/sample_report.xml` (synthetic) and
  `tests/js/parse.test.js`: end-to-end ingest tests including error cases,
  with a small DOMParser stand-in in the harness.

- Moved to Git/GitHub. Added `AGENTS.md` (Codex/agent instructions),
  `README.md`, `docs/ARCHITECTURE.md`, `docs/GITHUB_AND_CODEX_SETUP.md`,
  `docs/BACKLOG.md`.
- Added tests: Python `unittest` suite for the server (fetch parsing, cache,
  routing, concurrency cap, loopback binding) and cross-file invariants
  (SSRS URL sync, offline-only, CRLF batch files); Node tests for the
  dashboard's pure functions via a headless harness.
- Added GitHub Actions CI (Windows + Ubuntu; originally Python 3.9 and 3.12, now 3.14) and a
  release-zip artifact.
- `.bat` files converted to CRLF line endings and pinned by `.gitattributes`.
- Archived the v2 static-generator manual under `docs/archive/`.

## 5.2

Baseline imported into the repository. Local server on `127.0.0.1:8765`
proxying the SSRS XML render via PowerShell; single-file dashboard with
manual XML-drop fallback.
