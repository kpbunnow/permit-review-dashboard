# One session on a city PC: 7.96

**Not used: replaced by [the checks of 8.02](../acceptance/RELEASE_CANDIDATE_ACCEPTANCE.md).**

Steps N-1, N-2, N-4 and N-5 of the reliability assessment, in the order that saves time. Nothing here changes data. About an hour of your time; part 1 runs alone for some minutes. This replaces step 1 of the rollout sheet: one command in place of seven, and it also checks the other ten queries.

## 1. All queries, one command (N-1)

Unzip `SQL_Verification_v7.96.zip` into a new, empty folder outside the installed dashboard. Open PowerShell there.

```powershell
python tools/sql_dev.py audit --live --param inspections:record=BLDNRC-2025-11725 --output sql_audit.json | Out-Null
```

Then show the result:

```powershell
$d = Get-Content sql_audit.json -Raw -Encoding UTF8 | ConvertFrom-Json; "ok: $($d.ok)  $($d.problem)"; $d.queries | ForEach-Object { [pscustomobject]@{ query = $_.report; rows = $_.run.rows; seconds = [math]::Round($_.run.total_ms / 1000); problems = ($_.problems -join '; '); warnings = ($_.warnings -join '; ') } } | Format-Table -Wrap
```

**Good:** `ok: True`, and every query has a number of rows and no problem. `inspections` should have 10 rows or more. Paste the table to me. It holds names of queries, counts and times, no permit data.

**If not:** stop, do not publish, and paste the table, or attach `sql_audit.json`.

## 2. Try 7.96 on one PC, then publish (N-2)

Parts 2 and 3 of `Rollout_sheet_7.96.md`, unchanged. Publish only after part 1 is good.

## 3. Compare with Accela (N-4)

In 7.96, take the first permits of each list and open their numbers in Accela. Write only "4 of 5 right" and what kind of thing was wrong; no permit numbers or names.

| List | Permits | What should agree | Result |
|---|---|---|---|
| Online Permits, Intake | 5 | Still at Intake; same person and filing date | |
| Online Permits, At Permit Issuance | 5 | Permit Issuance is active; same balance; Ready To Issue has a licensed professional | |
| Issued Permits | 5 | Same issue date; same contacts in Contact | |
| Issued Permits, Failed Inspection | 5 | The last result and date in Accela's Inspections | |
| Certificate Of Occupancy, Ready To Issue | 5 | Fee, Fire and Final inspections; same contacts | |
| Inspections, today, one inspector | The whole route | Same stops in the same order | |

**One wrong Ready, or one person's contact on another permit, is a reason to stop and tell me.**

## 4. Memory over one workday (N-5)

Leave the dashboard open and use it as always. Run this at about 8, 12 and 4 o'clock and keep the three lines:

```powershell
$p = Get-CimInstance Win32_Process; $s = @($p | Where-Object { $_.CommandLine -like '*Permit_Dashboard.pyw*' }); $q = @($p | Where-Object { $_.Name -like 'powershell*' -and $s.ProcessId -contains $_.ParentProcessId }); $w = @($p | Where-Object { $_.Name -eq 'msedge.exe' -and $_.CommandLine -like '*browser-profile*' }); function mb($x) { [math]::Round(($x | Measure-Object WorkingSetSize -Sum).Sum / 1MB) }; "$(Get-Date -Format HH:mm)  server $(mb $s) MB  PowerShell $($q.Count) using $(mb $q) MB  window $(mb $w) MB"
```

**Good:** the 4 o'clock numbers are close to those at 12, and never more than 2 PowerShells while nothing loads. A higher number at 12 than at 8 is normal. If `server` shows 0 the dashboard is not running from the desktop shortcut.

## Send me

The table of part 1, pass or fail for part 2, the results of part 3, and the three lines of part 4.

*Tested in development:* the kit opens and its offline check of all 17 queries passes, with this command's settings. The two display commands use Windows only and could not be run in development; if one fails, send `sql_audit.json` instead, or read the memory in Task Manager.
