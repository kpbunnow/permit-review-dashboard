# The desktop app (administrator guide)

Staff install the dashboard once and open it from a desktop shortcut. It runs
in its own window with no command window, quits when the window closes, and
keeps itself up to date from a folder you publish releases to. Everything is
per user: no administrator rights, no shared server, nothing changes on the
network.

For what staff do, see `INSTALL_SERVICE.md`. This page is for whoever
publishes releases and supports the installs.

## Building the package for a folder (test, then production)

```
python tools/stage_deployment.py --update-source "F:\Common\Kyle\Plan Review Dashboard - Test"
```

builds `dist/PermitDashboard_Deployment_v<version>.zip`. The path is the
folder **as staff computers see it**. Inside: `README_START_HERE.txt` (copy,
install, test, update, move to production), `TESTER_CHECKLIST.txt`,
`1_COPY_TO_SHARE\` (copy its *contents* into that folder: `latest.txt`, the
version folder and `Install\`) and `2_OPTIONAL_UPDATE_TEST\` (a labelled
`<version>.1` copy that proves update and rollback work). Run the same command
with the production path to build the production package; the version folders
are identical, only `Install\launcher_settings.ini` differs, so promoting an
approved test is "copy the folder, change that one line".

**Moving testers to production.** Running `Install_Dashboard.bat` from a package
whose `launcher_settings.ini` names an update folder re-points that computer to
it (and replaces the test copy). A package that names no folder leaves a
computer's existing choice alone. Do not simply rename the test folder:
computers installed from it keep looking for the old name.

**Who may write to the update folder.** Every computer runs the program that
is in it, so anyone who can write there can change what runs on all of them.
Give staff **read** access only and keep **write** access to administrators.

## One-time setup: the update folder

Pick a folder every staff computer can read, usually a shared network folder
(for example `\\fileserver\apps\PermitDashboard`). Staff need read access;
only you need write access.

Tell the app where it is, in **one** of these ways:

1. **Before you distribute** (recommended): unzip the release, open
   `launcher_settings.ini`, set `update_source = \\fileserver\apps\PermitDashboard`,
   and give staff that folder. The installer copies the setting to each
   computer.
2. When installing on one computer: `Install_Dashboard.bat --update-source "\\fileserver\apps\PermitDashboard"`.
3. For one computer afterwards: edit `%LOCALAPPDATA%\PermitDashboard\settings.ini`
   (a `[launcher]` section with `update_source = ...`).

Leave it blank and updates are off: staff keep the version they installed.

## Reading the data straight from the database (5.62 onward)

Each computer chooses, per report, whether the dashboard reads it from the
report server or straight from the database with the person's own Windows
sign-in (the default, `auto`, tries the database first). In `%LOCALAPPDATA%\PermitDashboard\settings.ini`:

```ini
[launcher]
active_workflow_source = database
historic_source = database
land_use_source = database
```

| Value | Meaning |
|---|---|
| `report` | Only the report server (as before 5.62) |
| `database` | Only the database; the report server is not used |
| `auto` | The database first; the report server if the database fails (the default since 5.64) |

- `active_workflow_source`: Building Code Review (Building Code, Zoning,
  Sign). It reads the same view the report reads, so the same permits appear.
- `historic_source`: the Historic view. It reads live Accela data through the
  reporting database's link to it, so the account must be allowed to use that
  link.
- `land_use_source` (5.68): Site Plan Review. Its report is not published
  yet, so `report` shows nothing until it is. Before 5.68, `auto` here meant
  the report first and the database only while the report was missing; it now
  follows the same database-first rule as the other two.
- When `auto` tries both and both fail, the error names each one's answer
  ("Database: ...", "Report server: ..."), and Recovery help says what to try.

The report's badge says "database" when the data came from there. A
misspelt value is ignored (the log says so) and that report stays on the
report server. Close and reopen the dashboard after changing the file. To
check access first, run `python serve_dashboard.py --diagnose --database`
from the version folder: it reads one number from each source and shows
nothing else.

The release's `launcher_settings.ini` sets all three to `auto` (5.64; Site Plan 5.68), so every
computer tries the database first. To put one computer back on the report
server, set the key to `report` in its `settings.ini`; to put everyone back,
set it to `report` in the release's `launcher_settings.ini` and publish.

### One last check on every computer (7.94)

The Action Center remembers on each computer what a person last marked as seen.
With a shared folder, that last check follows the person to any computer.
Without one, nothing changes. To turn it on:

1. Ask City IT for a **new** folder, for example
   `\\fileserver\apps\PermitDashboardLastCheck`. Staff need to read, create,
   change and delete files there. Best: each person can open only the files they
   made (Windows: **CREATOR OWNER**). It must be outside the update folder, which
   staff must only read. The app refuses a folder inside it, or one whose path
   holds it, and looks again each time it uses the folder (7.95). Check it yourself
   all the same: a share can hide where it lies.
2. Name it when the package is built:
   `python tools/make_update_package.py --target production --last-check-folder PATH`,
   or for one computer in its own `settings.ini` as `last_check_folder = PATH`.
3. Mark a record as seen on one computer, open the Action Center on another with
   the same Windows sign-in, and see that it is not listed.

There is one small file for each person. Its name is a code made from the Windows
sign-in, but Windows shows who made a file. The code can be guessed by somebody
who knows the name, and a code for a person or a status can be worked out from a
list of them, so the file is not secret: use the folder's rights to protect it.

The server writes and reads nothing but this form (7.95); any other save is
refused whole, and a file that does not have it counts as empty:

| Field | Holds |
|---|---|
| list | its short name, such as `plan`; when its reports were loaded and when it was last marked; codes for where the data came from and which rules read it |
| record number | letters, a year and a number, such as `BLDNRC-2099-00001`; one of another form stays on that computer |
| state, up to six | rule names, status codes, staff codes (first initials and a code of the last name), how many agency reviews are complete, and `d` or `z`: a balance is due or not |

No sentence, address, contact, comment, description or amount fits this form, and
no message or log line repeats what was refused. The server cannot tell a short
word from a code; the page sends codes only.

If the folder cannot be reached, or now lies in an update folder, each computer
uses its own copy, says so, asks again after a minute, and joins the two later.
Two computers that started from different points keep both: a record shows what
changed since either one. So when it is turned on, or a file was deleted, some
records may show again. If the only computers a person used are gone too, the
check starts new. A computer with an older version leaves the lists of a newer
one alone.

### Where problem reports go (6.57)

**Report a problem** (in Support details, and on the error screen) opens an
email draft that holds what the person typed, where they were in the
dashboard, the Support details lines, where recent page errors happened and,
if they ask for it, the connection checks of `--diagnose` (without the
database counts). Automatic fields omit permit records, names, file names and
paths. Your description is included as entered; review it before sharing.
The person sees the whole text first, and they send the draft themselves.
Set the address once, in the release's `launcher_settings.ini`:

```ini
[launcher]
support_email = maintainer@example.com
```

The repository is public, so it keeps `support_email` blank. Put the real
address into a package when you build it instead:
`python tools/make_update_package.py --target production --support-email ADDRESS`
writes it into both the release's and the installer's `launcher_settings.ini`
in that zip only.

Use one plain address. Anything else is ignored and the log says so. Left
blank, the draft opens with no recipient. A computer's own `settings.ini`
can set a different one, and `PERMIT_DASH_SUPPORT_EMAIL` sets it for the
console launchers.

## Publishing a release (after the first install)

**When you copy releases by hand** (the usual case: whoever builds the release
cannot write to the update folder), build a package per update folder:

```
python tools/make_update_package.py --target production --since 5.24
python tools/make_update_package.py --target test --since 5.24
```

Each zip holds the version folder, `Install\` (with the folder's path preset)
and a README, and deliberately **no** `latest.txt`. Copy its contents in, then
double-click `Install\Check_Update_Folder.bat`: it checks every version
folder the way staff computers will use it and must list the new version as
"Ready". Only then change `latest.txt`, and run the check once more ("OK:
latest.txt names ..."). The check catches the mistake that stalled 5.19 (a
release copied without its `RELEASE_FILES.txt`, so every computer silently
kept the old version), and a file that was cut short or changed on the way. `--target` names are in `TARGETS` in the tool;
`--update-source PATH --name NAME` builds for any other folder.

**When you can write to the update folder** from a checkout of `main` (after CI is green and the release is accepted; see
`RELEASE_ACCEPTANCE.md`):

```
python tools/publish_release.py "\\fileserver\apps\PermitDashboard"
```

It writes `<folder>\<version>\` (the program files, `RELEASE_FILES.txt` and `RELEASE_CHECKS.txt`)
**first**, and switches `<folder>\latest.txt` to that version **last**, in one
atomic rename. A computer that looks mid-publish still sees the previous
version. Older version folders stay, which is what makes rollback instant.

Use a **new version number** whenever program files or packaged settings change.
The publisher refuses to overwrite a version. You can publish with `--no-latest`
and repeat the same command without that flag to activate an identical build.
Keep one publisher at a time. For rollback, keep the complete original folder
and manifest. The tool checks the files before switching the pointer.

Each time a staff member opens the shortcut, the app reads `latest.txt`. If it
names a different version than the installed one, it copies that version into
the user's own `versions\<number>` folder, then restarts on it. It does this
in a few seconds and shows nothing. If the folder can't be reached within
5 seconds (you're off the network, the share is down) it just opens the
installed version.

**A damaged copy is refused.** `RELEASE_CHECKS.txt` holds the size and SHA-256 of
every file. The updater and the installer check their copies against it before
anything is switched. When one does not match:

- An update keeps the installed version, writes the reason in the log and tries
  again at the next start, so a release that is still being copied is taken once
  it is complete.
- The installer says which file it is and changes nothing.
- `launcher_settings.ini` may be edited. It is refused only when it cannot be read
  as settings or its last line, `; end of settings`, is missing: add the line, or
  copy the file again. A setting that is removed has its built-in default:
  updates off, a 1366x900 window, the database first, no address for problem
  reports, and for the two `arrival_` choices **off**, not the shipped `live` and `on`.
- A release without the list, made before there was one, installs as before.
- An updater from before the list still takes a damaged release. When it starts,
  it notices the damage. A whole copy in the update folder replaces it at once.
  Without one, the version used before runs again and the next start tries again.
  With no other version either, the person is told to run the installer.
- One click repairs at most once. If files are missing again right after that (an
  antivirus program can remove them), the version used before runs. It also goes
  back at most once: if that version is damaged too, the person is told.
- A second click while a repair is running can say once that the dashboard is
  already open, or that another version is. Open it again after the repair.
- `launcher_settings.ini` or a computer's `settings.ini` that cannot be read as
  settings is left out, with a line in the log; the other one still counts. Without
  its own `settings.ini` a computer usually has no update folder, so each start says so.
  `Install_Dashboard.bat` writes a new one with the update folder; other choices made
  there are lost, and the old file stays beside it as `settings.ini.unreadable`.
- Only a damaged `launch_app.py` can keep it from noticing. Then the person sees an
  error message, and `Install_Dashboard.bat` repairs it.
- A file that is there but cannot be read, for example while it is being scanned,
  is not treated as damaged: an installed version runs, and an update waits.

New installs (`Install_Dashboard.bat` from the zip) always work too; updates
are only for computers already installed.

## Rolling back

```
python tools/publish_release.py "\\fileserver\apps\PermitDashboard" --rollback 5.15
```

This points `latest.txt` at an already-published version. Everyone moves to it
the next time they open the app. (The rule is "run the published version",
not "run the newest", which is why a rollback works.) The bad version's folder
can stay or be deleted afterwards.

7.53 and earlier do not open on a computer whose `settings.ini` was saved as "UTF-8 with
BOM": before such a rollback, save it in Notepad as "UTF-8". The installer writes no BOM.

## What is installed where

```
%LOCALAPPDATA%\PermitDashboard\
    Permit_Dashboard.pyw      what the shortcut runs; never changes on update
    PermitDashboard.ico       the icon
    current.txt               the version in use
    settings.ini              this computer's settings
    versions\5.16\ ...        one folder per release (the current one and one fallback)
    data\browser-profile\     the app window's own settings (saved filters, theme)
    logs\                     permit_dashboard.log, launcher_error.log
```

An update never edits files in place. Each release is copied whole into its
own folder and only then becomes current, so a failed or interrupted update
leaves the working version untouched. Older versions beyond the current one
and one fallback are removed.

The desktop and Start-menu shortcut runs `pyw.exe -3 Permit_Dashboard.pyw`
(the Python launcher, which finds the newest Python 3, so upgrading Python
does not break it; if `pyw` is missing it uses `pythonw.exe`). `pythonw` has no
console, which is why there is no command window.

## How the window and shutdown work

The launcher runs the dashboard server inside its own process (not as a
hidden child), opens Microsoft Edge in app mode (Chrome if Edge is missing,
the default browser if neither is installed) with a private profile folder,
and waits for that window to close, then stops the server and exits. Because
the server lives in the launcher, killing the launcher (or logging off) always
takes the server with it; nothing is left running.

Accela links (6.35): the private profile is separate from the browser where
staff use Accela, and from it Issued and Issuance record links showed a blank
page. The window is opened at `/?window=app`, and there a permit number asks
the server (`POST /open-accela`) to open the record in the user's default
browser, one new tab per record. The server opens only a checked Accela
record link, and only for a request carrying the dashboard's own header; if
it refuses, the page opens the link in a window as before.

Two edge cases are handled with a heartbeat. The open page sends a tiny
request to `/ping` every 20 seconds. If the browser hands the window to a copy
of itself that was already running (so its process ends at once), or the
default browser was used, the launcher watches the heartbeat instead: it
quits after 10 minutes without one, or tells the user if the window never
appeared. The heartbeat carries no report data and is not logged.

Opening the shortcut while the dashboard is already running opens another
window onto the same program; the first launcher keeps the server alive until
the windows have closed. If the running copy is a different version from the
one the shortcut just installed (an update arrived while a window was open),
a message after the window opens says to close every dashboard window and
open the shortcut again to switch (5.31).

## Support

- A message dialog explains most problems in plain words (port in use, window
  did not open, broken installation).
- `%LOCALAPPDATA%\PermitDashboard\logs\launcher_error.log` appears only if the
  launcher itself failed unexpectedly. `permit_dashboard.log` records starts,
  updates (`Updated 5.15 -> 5.16 from ...`) and failed update attempts.
- Computers not updating? Double-click `Install\Check_Update_Folder.bat` in
  the update folder. It says whether `latest.txt` names a complete release.
- To reinstall or repair: run `Install_Dashboard.bat` again from any release
  folder. To remove: `Install_Dashboard.bat --uninstall`.
- To check the privacy-safe environment diagnostics, console mode still works:
  `python serve_dashboard.py --diagnose` from `versions\<number>`.

## Policy notes for IT

- Nothing needs administrator rights, a firewall rule or a registry change.
  The server still binds `127.0.0.1` and answers only `localhost` host names.
- The shortcut's target is `pyw.exe` or `pythonw.exe` (python.org Python), the
  same interpreter staff already needed. If application-control policy
  blocks it, the console launchers (`Start_Dashboard.bat`) have the same
  Python dependency but a different launch path; say which one is blocked.
- The installer creates the shortcut with Windows' own shortcut API from an
  inline PowerShell command (no `.ps1` file is run). Where PowerShell is
  restricted so that this fails, the installer still copies everything and
  reports that the shortcut could not be created.

## Active-release safety (5.33)

New launchers hold an OS-released version lease while running. Cleanup skips locked versions and never removes another installer's staging folder. Releases older than 5.33 remain installed because their code did not hold leases; remove them manually only after closing all old windows. Identical reinstalls are idempotent and update-source changes still update machine settings, but changed code needs a new release number. The stable bootstrap now validates all three essential files; rerun the current installer once to install this bootstrap improvement on existing PCs.
