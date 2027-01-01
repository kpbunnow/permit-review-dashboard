# Checking version 8.04 on a City computer

For the maintainer. Follow the parts in order. Parts 1 to 4 take about two hours; part 5 runs beside a normal workday; part 6 needs a second staff member for half an hour.

**Status: not started.** Development checks passed with made-up permits. That does not count as City acceptance. Nothing below is done until you write a result.

**Write for each step:** Pass, Fail, Not Tested, or No Suitable Case. Add a short note.

**Keep private:** do not write permit numbers, names, addresses or emails here or in GitHub. Write "4 of 5 right" and what kind of thing was wrong.

Computer: ____________  Date: ____________  Version before: ____________  Checked by: ____________

## Stop right away if you see one of these

Stop, do not publish, and report it:

- A permit marked ready that Accela says is not ready.
- A contact, balance or staff name that belongs to another permit.
- An email draft with the wrong address.
- A link that opens a different record.
- A permit that should be on a list and is on none.
- Saved filters, notes or settings that are gone.
- The dashboard does not start, or going back to the old version does not work.

## 1. Check the database queries

This only reads data. Unzip `SQL_Verification_v8.04.zip` into a new, empty folder outside the installed dashboard. Open PowerShell in that folder.

1. Run this. Replace the permit number with one that has at least 10 completed inspections. It can run for some minutes.

```powershell
python tools/sql_dev.py audit --live --param inspections:record=BLDNRC-YYYY-NNNNN --output sql_audit.json | Out-Null
```

2. Show the result:

```powershell
$d = Get-Content sql_audit.json -Raw -Encoding UTF8 | ConvertFrom-Json; "ok: $($d.ok)  $($d.problem)"; $d.queries | ForEach-Object { [pscustomobject]@{ query = $_.report; state = $_.state; rows = $_.run.rows; seconds = [math]::Round($_.run.total_ms / 1000); problems = ($_.problems -join '; ') } } | Format-Table -Wrap; "left out: $($d.states.skipped -join ', ')"
```

| State | Meaning | Write |
|---|---|---|
| verified | It ran, and its columns are the expected ones | Pass |
| failed | It ran wrong, or its columns are not the expected ones | Fail |
| missing required parameters | It did not run: the permit number was missing | Not Tested; run again with one |
| named after "left out" | It was not asked for | Not Tested |

**Pass:** `ok: True`, all 17 queries say verified, and nothing is left out. `inspections` has 10 rows or more. No other list you use every day has 0 rows.

**If not:** stop. You can safely send the table, or `sql_audit.json`. They hold query names, counts, times and column names, no permit data. Do not send pictures of query results.

Verified: ____ of 17  Failed: ____  Not run: ____  Slowest query and seconds: ____________  Result: ________

## 2. Install it on one computer

1. In the dashboard you have now, open **More**, **Report A Problem** and read the version. Write it at the top of this page.
2. Open **Building Code Review**, then **My Work & Team** in the header. Choose your name and select **Export Personal Backup**. Keep the file on this computer. It holds your own notes.
3. Close every dashboard window. Press Windows+R, type `%LOCALAPPDATA%` and select OK. Copy the `PermitDashboard` folder there to a safe place on this computer. This keeps the old version, settings and saved filters.
4. Unzip `PermitDashboard_TEST_UPDATE_8.04.zip` and follow its `README`. It uses the **test** update folder, so nobody else gets it.
5. In the test update folder, run `Install\Install_Dashboard.bat` once. From now on this computer takes its versions from the test folder. Without this step it stays on the staff version.
6. Open the dashboard from its shortcut.

| Check | Expected | Result | Notes |
|---|---|---|---|
| It starts | No error and no black window | | |
| Version | 8.04 | | |
| Saved filters, theme and default view | As before | | |
| My Work & Team | Your name, notes, watched records and follow-ups are there | | |
| Other staff | Their dashboard is unchanged | | |

**Going back on this computer:** in the test update folder, change the one line of `latest.txt` to the old version, save, close every dashboard window and open it again. The old version's folder must still be in that update folder. If that fails, close the dashboard and put back the folder you copied in step 3.

Try it once now, then go forward to 8.04 again. Result: ________

## 3. Compare each part with Accela

Select **Refresh Data** first and wait for it. Take the first records of each list and open their numbers in Accela.

| Part | Look at | What should agree | Result | Notes |
|---|---|---|---|---|
| Building Code | 5 | Status, reviewer, status date; the days | | |
| Zoning | 5 | The same | | |
| Sign/Letter | 3 signs, 2 letters | The same; a Zoning Letter is listed here | | |
| Historic | 5 | Each historic review and its person | | |
| Online Permits, Intake | 5 | Still at Intake; same person and filing date | | |
| At Permit Issuance, Ready To Issue | 10 | Issuance is active; balance $0; no hold; a licensed professional; no other open task | | |
| Permits with no review, at issuance | 3 | Accela has no plan or zoning review to do | | |
| Needs Professional | 3 | No licensed professional in Accela. A sign permit is not listed here | | |
| Reissued permits | 2 | The newest issue date is used | | |
| Issued Permits | 5 | Issue date, balance and contacts | | |
| Issued Permits, fewer records (**new**) | The count, in the version before and in 8.04 on the same day: ____ and ____ | About 206 fewer than in 8.02 or any other version since 7.86. Against 7.58 the list grows, because it now goes back twenty years. No Withdrawn or Revoked permit is listed; Expired ones are | | |
| Inspection queues | 5 from each | Last result, next date; the expiry date where it is shown | | |
| Certificate Of Occupancy, Ready To Issue | 5 | Fee, Fire and every Final inspection | | |
| Site Plan | 5 | Open tasks, people and dates | | |
| LM Ready To Advance (**new rule**) | All, or 10 | Every agency that was asked is complete. The others were never activated: no status, comment or person. **One that Accela still has open is a failure: stop** | | |
| LM Agency Verification, not ready | 3 | The agencies the page names are still open | | |
| Waiting On Applicant (**new**) | 5, found with that Status under Revisions Needed | Every open agency waits for the applicant, and nobody at the City has other open work | | |
| Traffic Engineering's two steps (**new**) | 3 | Electrical Review and Signing And Marking are not listed as work of their own, unless a person is assigned or it is the only open task | | |
| Building Plan Approved Here | 3 | The permit is at that location. The page never says that it belongs to the Site Plan | | |
| Inspections, today | One inspector's route | Same stops in the same order. Times are estimates | | |
| Contact | 10 | Name, phone and email belong to that very permit | | |
| Email templates | 5 drafts | Right address, permit number and amounts. Close each draft without sending | | |
| Accela links | 10, from several lists | Each opens that exact record | | |
| Full Details | 5 | Same facts as the row; Next Step makes sense | | |
| Copy List | 1 list, pasted in Excel | Every listed permit, and working links | | |
| Search, All Views, Save My Filters | 3 searches | It finds the permit; a saved filter is there after a restart | | |
| A missing permit | 5 you know are open | Each is on the list where you expect it | | |

Fee rules to keep in mind: a certificate fee that was assessed but not invoiced, or voided, is under Clean-Up. It is not Ready.

## 4. Action Center and My Work

Steps A1 to A14 of the [Action Center checks](PERMIT_INTELLIGENCE_ACCEPTANCE.md) cover the right records, who has the work, the next action, several reviews at once, Changed, Mark As Seen, the Daily Briefing and missing data. Write their results on that page. Then check these, which are new since 8.01:

| Check | How | Expected | Result | Notes |
|---|---|---|---|---|
| Applicant is late | Find a permit past its limit while waiting for the applicant | Next step: follow up with the applicant | | |
| Your advice | Open Building Code Review, then My Work & Team. Choose your name and open **Full Details** of 3 of your records. Open **Reported Team Reviews** | Your next action names a review that Accela gives to you | | |
| One report is old | Find a permit with an open Historic and an open Zoning review. Choose the Historic reviewer as the name. Disconnect from the network, use **Refresh One Source**, Historic, and open the permit in My Work & Team. Then choose the Zoning reviewer | For the first it says Reported as yours, and Refresh Data, or check Accela. For the second the advice stays | | |
| It comes back | Connect and refresh Historic again | The advice is back | | |
| No open review | Open a Site Plan record that says No Open Review, then **Reported Team Reviews** | It says that no open review is reported, and what to check. It never asks you to review open tasks | | |

**Optional, can wait:** the rest of My Work & Team (personal notes, Changes, Team Workload), and step A15, one last check on every computer. A15 needs the shared folder, which is off in 8.04.

## 5. Speed and memory in a normal day

Write what you see. There is no pass mark unless one is given. Use a clock.

| What | Seconds |
|---|---|
| Open from the shortcut until the first list shows, three times | ____ ____ ____ |
| The first full **Refresh Data** of the day | ____ |
| **Refresh Data** again, twice | ____ ____ |
| Issued Permits, the first time it opens | ____ |
| A word typed in **Search** | ____ |
| A card or filter selected on the longest list | ____ |
| **Full Details** opens | ____ |

The seconds of each query are in the table of part 1. **Support Details**, at the bottom of the page, has Timing lines; they are safe to send.

**Lost connection:** disconnect from the network, select **Refresh Data**, and read the page. Connect and refresh again. Expected: the page says what did not load, keeps the earlier list and marks it as old; then everything is back. Result: ________

**Memory:** leave the dashboard open and work as always. Run this at about 8, 12 and 4 o'clock:

```powershell
$p = Get-CimInstance Win32_Process; $s = @($p | Where-Object { $_.CommandLine -like '*Permit_Dashboard.pyw*' }); $q = @($p | Where-Object { $_.Name -like 'powershell*' -and $s.ProcessId -contains $_.ParentProcessId }); $w = @($p | Where-Object { $_.Name -eq 'msedge.exe' -and $_.CommandLine -like '*browser-profile*' }); function mb($x) { [math]::Round(($x | Measure-Object WorkingSetSize -Sum).Sum / 1MB) }; "$(Get-Date -Format HH:mm)  server $(mb $s) MB  PowerShell $($q.Count) using $(mb $q) MB  window $(mb $w) MB"
```

8:00 ________________  12:00 ________________  4:00 ________________

**Pass:** the numbers at 4 are close to those at 12, and no more than 2 PowerShells are there while nothing loads. If `server` shows 0, the dashboard was not opened from its shortcut. Result: ________

*The commands of parts 1 and 5 that only show results use Windows and could not be run in development. If one fails, send `sql_audit.json`, or read the memory in Task Manager.*

## 6. A second staff member

On their own computer, with their own sign-in. First do steps 1 to 6 of part 2 there, with `Install_Dashboard.bat` from the test update folder:

| Check | Expected | Result | Notes |
|---|---|---|---|
| The dashboard opens | Same as for you | | |
| **Refresh Data** | Every list loads. A list that says no permission is a Fail | | |
| Saved filters, notes, last check | Their own, and never yours | | |
| 3 Accela links | Each opens the right record | | |
| One email draft | It opens in their Outlook with the right address. Close it without sending | | |
| Their own work | The list matches their tasks in Accela | | |
| Ten minutes of normal work | They find what they need. Note what was hard | | |

## 7. Decide

| | Parts | Pass | Fail | Not Tested | No Suitable Case | Notes |
|---|---|---|---|---|---|---|
| **Needed before a few staff try it** | 1, 2, 3, and A1, A2, A5 and A7 of part 4 | | | | | |
| **Needed before everybody gets it** | the rest of part 4, 5, 6 | | | | | |
| **Can follow later** | My Work & Team in full, A13, A15 | | | | | |

Decision: Try with a few staff / Give to everybody / Not yet: ____________  Signed: ____________  Date: ____________

## 8. Publish, only after the decision

1. Unzip `PermitDashboard_PRODUCTION_UPDATE_8.04.zip` and follow its README. Copy its `8.04` folder into the update folder. Never copy over a version folder that is there, and keep the old one.
2. Replace the `Install` folder with the one from the package.
3. If the old version's `launcher_settings.ini` has an address at `support_email`, put the same one in `8.04\launcher_settings.ini`. Leave `last_check_folder` empty.
4. Run `Install\Check_Update_Folder.bat`. It must list 8.04 as **Ready**.
5. Last, change the one line of `latest.txt` to `8.04` and save. Run the check again.
6. Ask staff to close every dashboard window and open it again.
7. On each computer that used the test package, run `Install\Install_Dashboard.bat` from the **staff** update folder once, so that it gets the next versions with everybody else.

**Going back for everybody:** change `latest.txt` to the old version, save, and ask staff to close and open the dashboard. Settings and notes stay. Leave the 8.04 folder where it is, and report what went wrong.
