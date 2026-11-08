# Release acceptance

`main` is the release branch. The current default branch
`claude/nifty-cerf-lidff2` is supported for existing links/checkouts and receives
the same push checks. Keep it synchronized through a checked pull request
from main. Do not ship a feature-branch or untested checkout to staff.

## Automated release gate

Every pull request runs Python 3.14 on Windows and Ubuntu, JavaScript unit and
golden tests, source/build consistency, syntax and lint, and the Chromium
synthetic-report suite. Pushes to either supported branch also run checks.
Only a successful push to main produces the staff deployment artifact, after
both the unit matrix and browser job succeed. The packaging test verifies the
archive contains exactly the seven runtime files, has no developer tooling,
and preserves Windows line endings.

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
   fresh user-writable directory. Keep the seven files together.
2. With Python 3.14+ installed, double-click Start_Dashboard.bat. Confirm the
   local page opens, displays the expected server version, and requires no
   administrator rights or firewall changes. Close/reopen to check startup
   and the already-running guidance.
3. On the city network/VPN, load the report using the staff member's normal
   Windows account. Compare representative permit IDs, track statuses,
   reviewer assignments and counts with the active workflow report. Include
   two same-day status updates if that data is available.
4. Check Building, Zoning and Sign views; categories and subcategories;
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

| Version | Date | Tester | Windows/SSRS | Accela/Outlook/clipboard | Result |
|---|---|---|---|---|---|
| 5.14 | Pending city-machine acceptance | — | Not manually verified | Not manually verified | Automated checks only |

## Making main the default branch

The connected GitHub tools expose repository reads and PR/commit writes, but
no repository-settings update capability. The default remains the synchronized
`claude/nifty-cerf-lidff2` branch; CI continues to cover it and main.

A repository administrator can complete the setting change at GitHub:
Settings → General → Default branch → switch to `main` → confirm the change.
Keep the existing branch while existing links/checkouts are in use. Changing
the default does not move existing local checkouts; use `git switch main` for
those. Confirm a fresh clone selects main and that main CI/artifacts remain
green. No new credentials are needed in this application.

## Rollback

Retain the previously accepted ZIP. Stop the local server, replace its runtime
files with that ZIP, and restart; confirm the displayed server version. No
report data or schema migration is involved. Clear the saved view through
Support details if a stored preference interferes with an older release.
