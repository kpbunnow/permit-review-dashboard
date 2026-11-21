# Release acceptance

`main` is the default and release branch (verified in repository metadata). The legacy `claude/nifty-cerf-lidff2` branch remains for existing links/checkouts and receives push checks. New development and release artifacts use main. Do not ship a feature-branch or untested checkout to staff.

## Automated release gate

Every pull request runs Python 3.14 on Windows and Ubuntu, JavaScript unit and
golden tests, source/build consistency, syntax and lint, and the Chromium
synthetic-report suite. Pushes to either supported branch also run checks.
Only a successful push to main produces the staff deployment artifact, after
both the unit matrix and browser job succeed. The packaging test verifies the
archive contains exactly the release files (program, installer and launcher),
has no developer tooling, lists the update files in `RELEASE_FILES.txt`, and
preserves Windows line endings. Windows CI also creates a real desktop
shortcut and reads it back through the Windows shortcut API.

The connected GitHub integration could not inspect branch protection
(`Resource not accessible by integration`). GitHub also reports that rulesets
for this private repository require a plan upgrade. This work does not claim
to enable repository-enforced protection. Check all PR jobs and the current
head before merging; the implementation PRs followed this process.

## City Windows acceptance before distributing a release

These steps require an authorized staff account and city network/VPN. Automated
tests mock upstream requests and cannot establish real integration behavior.
Record the release version, date, tester and result below for each deployment.
Use [ACCEPTANCE_RECORD_TEMPLATE.md](ACCEPTANCE_RECORD_TEMPLATE.md) to record
each integration separately. Run the release's `--diagnose` command and retain
its privacy-safe output locally with that record; do not commit staff reports.

1. Download the main push's staff deployment artifact and extract it into a
   fresh user-writable directory. Keep the files together.
2. With Python 3.14+ installed, double-click Start_Dashboard.bat. Confirm the
   local page opens, displays the expected server version, and requires no
   administrator rights or firewall changes. Close/reopen to check startup
   and the already-running guidance.
3. On the city network/VPN, load the report using the staff member's normal
   Windows account. Compare representative permit IDs, track statuses,
   reviewer assignments and counts with the active workflow report. Include
   two same-day status updates if that data is available.
4. Check Building, Zoning, Sign and Historic views; categories and subcategories;
   reviewer filters; search; save/reopen; refresh preservation; and a metrics
   drill-down. Inactive-only permits should be excluded, with an exclusion
   count. Metrics include all active permits in the selected review type.
5. Temporarily disconnect the city network/VPN and refresh. Last-good data
   should remain with a stale notice. Reconnect and retry. Also load a manually
   downloaded report XML, confirming the file-source label and recovery.
6. Use keyboard Tab/Shift+Tab/Enter/Space and Escape through filters, contact
   panels, copy actions, metrics and recovery. Confirm focus returns to its
   trigger. Check at the staff member's usual zoom and in light/dark themes.
7. On a synthetic record or authorized test permit, verify Accela navigation,
   clipboard copying and Outlook draft composition without sending mail.
   Confirm the expected record/recipient is selected. These external
   application behaviors are not established by the Linux browser suite.
8. If Task Scheduler is used, verify its existing Run_Service.bat setup and
   log rotation. Use Support details to record version, load step and counts.
9. **Desktop app** (see [DESKTOP_APP.md](DESKTOP_APP.md)). On a clean user
   profile, double-click Install_Dashboard.bat. Confirm: it needs no
   administrator rights; a "Permit Review Dashboard" shortcut appears on the
   desktop (check a OneDrive-redirected desktop too) and in the Start menu;
   double-clicking it opens the dashboard in its own window with **no black
   command window at any point, including during Refresh**; the window has
   no tabs or address bar and shows the icon; saved filters and theme persist
   after closing and reopening; closing the window ends the program (no
   python process left in Task Manager); clicking the shortcut twice opens a
   second window on the same program, and closing both ends it.
10. **Updates.** (`tools/stage_deployment.py` builds the package and a ready
    `TESTER_CHECKLIST.txt` covering this and step 9.) With the update folder set, publish a newer test version
    (`tools/publish_release.py`), open the shortcut, and confirm the displayed
    server version changes without any manual copying. Disconnect from the
    share and confirm the previous version still opens. Publish an older
    version (`--rollback`) and confirm computers return to it. Confirm a
    computer without Edge falls back to the default browser. Record whether
    the city's script/application policy allowed the shortcut's launcher
    (`pyw.exe`) to run.

| Version | Date | Tester | Windows/SSRS | Accela/Outlook/clipboard | Result |
|---|---|---|---|---|---|
| 5.14 | Pending city-machine acceptance | — | Not manually verified | Not manually verified | Automated checks only |

## Current development release acceptance (5.37)

Before distribution, also verify:

- Load Building/Zoning/Sign while Historic is slow/unavailable, and load Historic while the main source fails. Check each view's source time and stale/error notice. Load downloaded main and Historic XML together and separately.
- Compare both Historic tasks, missing-date age fallback, secondary-task category counts and completed-review blockers against the report. Have the report owner verify the named-column mapping before switching export layouts.
- Save different queues for Building, Zoning, Sign and Historic; switch and reopen. Select the reviewer name explicitly for My review queue, and check Unassigned/Overdue/Waiting on Applicant. Reviewer/category criteria must match the same task.
- Leave the window overnight or return the next working day. Ages should advance while report load timestamps stay unchanged. Open contact controls, generate a draft without sending, then change department and verify the offered template scope.
- Rerun the current installer once to update the stable bootstrap. With two windows open, perform an update/cleanup and confirm the active release remains intact. Verify a damaged current version falls back to a complete version. Close pre-5.33 windows before manually deleting legacy releases.

| Version | Date | Tester | Windows/SSRS | Accela/Outlook/clipboard | Result |
|---|---|---|---|---|---|
| 5.37 | Pending city-machine acceptance | — | Not manually verified | Not manually verified | Automated checks only |

## Rollback

For desktop-app installs, point everyone back at an accepted version with
`python tools/publish_release.py <update folder> --rollback <version>`;
computers switch the next time the app opens. For console-mode copies:
retain the previously accepted ZIP. Stop the local server, replace its runtime
files with that ZIP, and restart; confirm the displayed server version. No
report data or schema migration is involved. Clear the saved view through
Support details if a stored preference interferes with an older release.
