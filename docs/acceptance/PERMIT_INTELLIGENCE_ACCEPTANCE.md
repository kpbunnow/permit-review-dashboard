# Action Center: checks on a City computer

For the maintainer and one more staff member. Allow about an hour. These checks
compare the dashboard with Accela, which no automated test can do.

**Status: not started.** The automated tests below have passed with made-up
permits. They do not count as staff acceptance.

| | Automated, done in development | On a City computer, still to do |
|---|---|---|
| Data | Made-up permits | Real permits in Accela |
| Shows | The rules give the expected answer | The answer is right for real work |
| Recorded in | GitHub checks of each change | This page |

Do not write permit numbers, names or addresses on this page or in GitHub. Write
"3 of 10 right" and what kind of problem you saw. Keep the numbers in your own notes.

**Computer and version** (More, Report A Problem shows it): ______________  **Date:** __________  **Checked by:** 1 / 2

## Before you start

1. Open the dashboard and select **Refresh Data**. Wait until it is done.
2. Open the **Action Center** and select **All Work**.
3. Have Accela open beside it.

## Checks

For each one, write Pass, Fail or Not Checked, and what you saw.

### A1. Recommendations are right
1. Select **Needs Attention**. Take the first 10 permits.
2. Open each number in Accela and look at its workflow, fees and conditions.
3. Compare with the next action and the reason in the row.

Expected: you would do the same thing next, for the same reason.
Result: ______  Findings: ______________________________

### A2. Ready means ready
1. Select **Ready**. Check at least 10 permits, from as many lists as there are.
2. In Accela, look for a balance, a hold or lock, a missing licensed professional, another open task, and a building permit that is not issued.

Expected: none of these is there. **One wrong Ready is a failure: stop and report it.**
Result: ______  Findings: ______________________________

### A3. More than one problem
1. Select **Waiting** and find 3 permits with an "Also" line.
2. Open **Full Details**.

Expected: every problem is named, and Accela shows each of them. Fixing one does not make the permit Ready.
Result: ______  Findings: ______________________________

### A4. Unusual workflows
1. Under **Needs Attention**, select **Verification Required**. Check 5 permits.

Expected: Accela shows something unclear, such as reviews that are done while the permit has not reached issuance. The page asks you to check; it does not claim an error.
Result: ______  Findings: ______________________________

### A5. The right permit
1. Pick 5 rows. Compare number, address and description with Accela.
2. Open the linked permits listed in Full Details of 3 of them.

Expected: every link opens that exact permit, and nothing comes from another permit.
Result: ______  Findings: ______________________________

### A6. Site Plans near a building permit
1. Choose the list **Site Plan** and find "Building plan approved at this location" (3 or more).
2. Open Full Details and read **Related Records**.

Expected: it says the match is by location only. It never says that the building permit belongs to the Site Plan.
Result: ______  Findings: ______________________________

### A7. Missing data
1. Disconnect from the City network. Select **Refresh Data**.
2. Look at the Action Center, then connect and refresh again.

Expected: the page names what it could not load, above the Daily Briefing, and never says that nothing is late while a list is missing. Nothing is Ready from old data, and no permit is said to be paid, done or changed because of it. After the second refresh all is back.
Result: ______  Findings: ______________________________

### A8. What changed
1. Select **Changed**, then **Mark As Seen**.
2. Later the same day, after somebody has worked in Accela, select **Refresh Data**.
3. Check 5 changes in Accela. Close the dashboard, open it again, and look again.
4. Open the dashboard in a second window. Mark one record in each window, then select **Undo** in one.
5. If a list is named as "not compared until counted from now": note the names, choose **The Load Before** (the button must go), go back to **My Last Check** and select it. Only the named lists start again. Tick here if none was named: ____
6. Mark one record in the first window. Select **Undo** there, then at once **Mark All** in the second.

Expected: each change is real. The list is still there after a restart, until you mark it as seen. Undo brings back only the record marked in that window. In step 6 no record disappears that the second window did not show when you selected Mark All.
Result: ______  Findings: ______________________________

### A9. Daily Briefing
1. Select each number in the line.
2. Select **Choose** and take one away. Then select **Hide Until Tomorrow**. Open the dashboard the next day.

Expected: each number equals the records it opens. Your choice is kept, and the line is back the next day.
Result: ______  Findings: ______________________________

### A10. Your own work, and a second person
1. Select **Assigned To Me** and choose your name.
2. A second staff member does the same on their own computer and account.
3. Compare **Assigned To Me** with your task list in Accela. Then choose **All Work** and, under **Staff**, **Assignment Not Reported** and **Unassigned**. Check 5 of each in Accela.
4. Choose **Clerical Staff** as the name: it lists the certificates.
5. In the Action Center choose **Zoning** under List. Compare 5 permits at Permit Issuance with Accela. Note how many there are: ____

Expected: each sees their own work, and nothing that Accela assigns to somebody else. Unassigned permits have nobody in Accela. Marking changes as seen on one computer changes nothing on the other.
Result, person 1: ______  Result, person 2: ______  Findings: ______________________________

### A11. Full Details and back
1. Scroll down the list. Open **Full Details** of a row and close it.
2. Open the list named in a row, then the Action Center again.

Expected: you come back to the same row, with the same choices.
Result: ______  Findings: ______________________________

### A12. Speed
1. Open the dashboard three times. Note the seconds until the first list shows: ____ ____ ____
2. In the Action Center select **Load Issued Permits**. Note the seconds: ____

Expected: opening feels no slower than before. Issued Permits takes some seconds; the rest stays usable.
Result: ______  Findings: ______________________________

### A13. Time to the next step
1. Take 5 permits. Time how long it takes to know what to do next, first in the usual list, then with 5 others in the Action Center.

Expected: at least 30% less time. Seconds, usual: ____  Action Center: ____
Result: ______  Findings: ______________________________

### A14. Keyboard, zoom and dark theme
1. Use only Tab, Enter and Escape to pick a card, open Full Details and close it.
2. Zoom to 200%. Then try the dark theme.

Expected: you always see where you are, everything can be reached, and all text is readable.
Result: ______  Findings: ______________________________

### A15. One last check on every computer (only with the shared folder)
Needs the folder from City IT ([setup](../DESKTOP_APP.md#one-last-check-on-every-computer-794)). Synthetic tests stand in for none of this.

1. City IT confirms the folder's rights and that it is outside the update folder.
2. One person, two computers, the same sign-in. Mark one record on the first, open the Action Center on the second, then **Refresh Data**.
3. The other way round, and **Undo** on one.
4. A second person marks another record on one of the two computers.
5. Disconnect one computer from the network, mark a record, and connect it again.
6. Look at a file in the folder with Notepad.

Expected: a mark is gone on both computers of one person and for nobody else. Without the network the page says that the folder cannot be reached and goes on working; both have both marks afterwards. The file holds record numbers and codes only. A record may show again; no change disappears that nobody marked.
Result: ______  Findings: ______________________________

## Outcome

Accepted / Accepted with the findings above / Not accepted: ______________  **Signed:** __________  **Date:** __________

The acceptance of My Work & Team is separate and still open.
