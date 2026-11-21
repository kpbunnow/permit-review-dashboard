# Installing and running the Permit Review Dashboard

Each person runs their own copy on their own computer. There is no shared
server, nothing to host, and nothing to ask IT for.

When you start the dashboard, a small Python program listens on your machine
at `http://localhost:8765/` and your browser talks to it. That program fetches
the report from SSRS using **your** Windows account, so you see exactly the
data your account can already see. Nothing is published to the network: the
server accepts connections from your computer only, which is why it needs no
firewall rule and no administrator rights.

> **If you have read an older version of this guide**, it described a shared
> always-on server at `http://PERMITDASH/` on port 80. That was never built.
> The server binds `127.0.0.1:8765` and is reachable from your machine only.
> See "What this does not do" at the end for what shared hosting would require.

---

## Before you begin

You need:

- **Windows 10 or 11** with PowerShell (every supported Windows has it).
- **Python 3.14 or newer**, installed with **"Add Python to PATH"** ticked on
  the first screen of the installer. This is the step people miss; without it
  the launcher cannot find Python.
- **The city network, or VPN.** The report server is internal.
- **An account that can read the report.** If you can open the report in the
  report portal, you're fine.

You do **not** need administrator rights, a firewall change, or any `pip`
install. The server uses only what ships with Python.

---

## The easy way: install the desktop app (recommended)

1. Unzip the release you were given, anywhere (your Downloads folder is fine).
2. Double-click **`Install_Dashboard.bat`** once. It takes a few seconds and
   ends with a message. It adds a **Permit Review Dashboard** shortcut to your
   desktop and Start menu. (You can pin it to your taskbar like any app.)
3. From then on, just double-click that shortcut.

What you get:

- **It looks like any other desktop program.** The dashboard opens in its own
  window (no browser tabs or address bar) and there is **no black command
  window**. Closing the window closes the program completely.
- **It keeps itself up to date.** Each time you open it, it checks the
  location your team publishes new versions to. If there is a new version it
  installs it first (a few seconds), then opens. If that location can't be
  reached (you're off the network, say), it opens the version you already
  have. You never need to download or copy anything again.
- **Your own settings stay put.** Saved filters and the theme are remembered
  between sessions.

Everything is installed in your own user folder
(`%LOCALAPPDATA%\PermitDashboard`); no administrator rights are needed.

If you open the shortcut while the dashboard is already running, it just opens
another window onto the same program.

To remove it, run `Install_Dashboard.bat --uninstall` (or delete the shortcut
and that folder). Your team's administrator guide is in the project's
`docs/DESKTOP_APP.md`.

If the shortcut does nothing, or shows a message, see "If something goes
wrong" below.

---

## The other way: console mode (no installation)

The steps below start the dashboard in a visible black window, without
installing anything. They are also the fallback if the desktop app can't be
installed on your computer.

## Step 1 — Put the files in a folder

Create a folder, e.g. `C:\PermitDashboard\`, and copy in:

- `serve_dashboard.py`
- `Permit_Review_Dashboard.html`
- `Start_Dashboard.bat` and `Start_Dashboard.ps1`
- `Run_Service.bat` and `Run_Service.ps1` (only needed for Step 4)

These must stay together in one folder. (The `.bat` files are the things you
double-click; each just starts the `.ps1` next to it, which does the work.
Copy the whole folder rather than individual files.) The server reads the HTML file
from its own directory, so splitting them up breaks it.

---

## Step 2 — Start it

Double-click **`Start_Dashboard.bat`**.

A black Command Prompt window opens and prints:

```
==============================================================
 Permit Review Dashboard   v5.2
==============================================================

   Your dashboard:  http://localhost:8765/

 A browser tab should open automatically.
 If it doesn't, copy the address above into your browser.

 LEAVE THIS WINDOW OPEN while you use the dashboard.
 Closing it (or pressing Ctrl+C) shuts the dashboard down.

==============================================================
```

Your browser opens on the dashboard and it loads permit data.

**That window is the dashboard.** Leave it open while you work; closing it
stops the server and the page stops refreshing. Minimise it if it's in the way.

To stop: close the window, or press Ctrl+C in it.

---

## Step 3 — Check it works

- The permit list fills in within a few seconds of the page opening.
- **Refresh data** in the header pulls fresh data without reloading the page.
- `http://localhost:8765/health` returns `ok`.
- `http://localhost:8765/version` returns the running version.

If data doesn't load, the dashboard says why on screen and offers a manual
fallback: a link that downloads the report XML yourself, and a drop zone to
load that file into the page. That path works even when the server cannot
reach SSRS at all. Troubleshooting is at the end of this guide.

---

## Step 4 — Start it automatically (optional)

If you'd rather not double-click anything each morning, have Task Scheduler
start it for you. This still serves your machine only — it just saves the
double-click.

1. Start menu → type `Task Scheduler` → open it.
2. Right side → **Create Task...** (the full dialog, not "Basic Task").
3. **General** tab:
   - Name: `Permit Review Dashboard`
   - Leave **Run only when user is logged on** selected. The dashboard is for
     you, at your desk; there is no reason for it to run while you're away,
     and running it logged-off means storing a password.
   - Do **not** tick "Run with highest privileges" — port 8765 needs no
     elevation, and the server should not run with more rights than it needs.
4. **Triggers** tab → **New...** → Begin the task: **At log on**, for your
   account. Optionally delay 30 seconds so the network is up first.
5. **Actions** tab → **New...** → Start a program:
   - Program/script: `C:\PermitDashboard\Run_Service.bat`
   - **Start in (optional)**: `C:\PermitDashboard` — set this, or the script
     may not find the HTML file.
6. **Conditions** tab: untick **Start the task only if the computer is on AC
   power** if this is a laptop.
7. **Settings** tab:
   - Tick **If the task fails, restart every** `1 minute`, up to `3` times.
   - Untick **Stop the task if it runs longer than** — it's meant to keep
     running.
   - **If the task is already running:** Do not start a new instance.
8. OK.

`Run_Service.bat` passes `--service`, which means no browser pop-up and all
output to the log file rather than a console window. Open
`http://localhost:8765/` yourself whenever you want it — consider bookmarking
it.

To check it started: right-click the task → **Run**, then open
`http://localhost:8765/health`. It should say `ok`.

---

## Day-to-day

- **Your address:** `http://localhost:8765/` — the same on everyone's machine,
  because everyone is talking to their own copy.
- **Fresh data:** click **Refresh data**. The server keeps a copy for about 20
  seconds so repeated clicks don't hammer SSRS, so a second click within a few
  seconds may return the same data. That is not a fault.
- **Updating the dashboard page:** drop a new `Permit_Review_Dashboard.html`
  into the folder. No restart needed — the server re-reads it on every page
  load, so a browser refresh is enough.
- **Updating the server or the report URL:** replace `serve_dashboard.py`, then
  stop and restart the dashboard.
- **Logs:** `logs\permit_dashboard.log`, rotated at 2 MB, five kept.

---

## Configuration

Both live near the top of `serve_dashboard.py`:

| Setting | Default | Change it when |
|---|---|---|
| `SSRS_URL` | the `Permit_Active_Workflow` XML render URL | the report is moved or renamed |
| `PORT` | `8765` | something else on the machine already uses 8765 |

**If you change `SSRS_URL`, change `REPORT_XML_URL` in
`Permit_Review_Dashboard.html` to match.** The server uses its copy for the
automatic fetch; the dashboard uses its own for the manual-download fallback
link. They are meant to be the same address.

To change the port without editing any file, set the `PERMIT_DASH_PORT`
environment variable before starting — the address becomes
`http://localhost:<that port>/`. Any number from 1024 to 65535 works. Do not
use a port below 1024: those need administrator rights, which is exactly what
this design avoids.

---

## Troubleshooting

**"Python was not found on this computer."**
Python isn't installed, or was installed without "Add Python to PATH". Open a
new Command Prompt and type `python --version`. If that fails, reinstall Python
with the PATH box ticked.

**"Missing file: Permit_Review_Dashboard.html" (or `Start_Dashboard.ps1`, or `serve_dashboard.py`).**
That file isn't in the same folder as `Start_Dashboard.bat`. Copy the whole
folder again rather than individual files.

**"...cannot be loaded because running scripts is disabled on this system"**
(or "...is not digitally signed").
Your computer's policy only allows signed PowerShell scripts, and
`Start_Dashboard.bat` could not run `Start_Dashboard.ps1`. Nothing is wrong
with the dashboard; ask IT to allow it (for example by signing the two `.ps1`
files, or by allowing them to run from this folder). Until then, start the
server directly instead: open Command Prompt in the dashboard folder and type
`py serve_dashboard.py` (or `python serve_dashboard.py`), and leave that
window open. This skips the launcher and uses no PowerShell script.

**"Could not bind to port 8765."**
Usually the dashboard is already running on this machine — look for another
Command Prompt window, or just open `http://localhost:8765/`. If something else
holds the port, set `PERMIT_DASH_PORT` to a different number.

**The page loads but data doesn't (HTTP 401).**
Windows authentication wasn't accepted. Confirm you can open the report in the
report portal with this account. If you can, the report server may not be
treated as a trusted intranet site for your account — that's a browser/Windows
setting your IT can fix.

**HTTP 403.** Your account can't read that report. Ask the report
administrator for access.

**HTTP 404.** The report was moved or renamed. Update `SSRS_URL` in
`serve_dashboard.py` and `REPORT_XML_URL` in the HTML.

**"Could not reach the SSRS server" / a timeout.**
Off the network or off VPN, or the report server is down. Try the report portal
in a browser: if that fails too, it isn't the dashboard.

**"The dashboard is already fetching the report."**
A previous fetch is still running and slow. Wait a moment and click Refresh
again. Repeated occurrences mean SSRS is responding very slowly.

**"The dashboard server is busy."**
More requests arrived at once than the server accepts. Close spare dashboard
tabs and reload.

**Nothing works and you need the data now.**
Use the manual path the error screen offers: open the report link, save the XML,
drop it on the page. It bypasses the server completely.

**Desktop app: the shortcut does nothing, or a message appears.**
The message says what to do. Common ones:
- *"port 8765 is in use by another program"* - the dashboard (or another
  program) is already using it. Close the other copy, or ask your support
  contact to set `PERMIT_DASH_PORT` to a different number.
- *"The dashboard window did not open"* - Microsoft Edge (or Chrome) could not
  start. The program uses Edge, which comes with Windows; if neither is
  installed it opens your default browser instead.
- Nothing at all - open `%LOCALAPPDATA%\PermitDashboard\logs`. The file
  `launcher_error.log` there (if present) says what happened; send it to
  your support contact.

**Desktop app: I want to go back to the console version.** Use
`Start_Dashboard.bat` from the folder you unzipped; the two don't interfere.

---

## What this does not do

**It does not publish the dashboard to other people.** The server binds
`127.0.0.1`, so `http://<your-machine-name>:8765/` will not work from a
colleague's desk, and adding a firewall rule will not change that. Your
colleagues run their own copy; that is the design.

For the same reason the server only answers requests addressed to
`localhost` (or `127.0.0.1`). A request that arrives under any other name gets
a "403" message. That is deliberate: it stops a web page you happen to visit
from reading the report through your browser. Always use
`http://localhost:8765/` (or the port you set).

**There is no shared always-on deployment.** If one is ever wanted, changing
`BIND_HOST` is not sufficient and should not be done on its own. The proxy
endpoint `/ssrs.xml` has no authentication and no authorization: it returns
report data to whoever asks, fetched with the credentials of the account the
server runs under. On loopback that is safe, because the only caller is the
person already logged in. Exposed to the network, it would hand that account's
report access to anyone who could reach the port. Shared hosting needs, at
minimum, caller authentication, a check that the caller is entitled to the
report, and a decision about whose credentials the fetch uses — a piece of work
in its own right, not a configuration change.


## Data freshness, recovery and support

The page identifies when data was last loaded and whether it came from the
report server or a downloaded file. Refresh keeps your current filters. If a
refresh fails, the last successful data stays visible with a stale-data notice;
use Refresh data to retry, or expand Load error and recovery to load a file.
An empty active-workflow report is a valid result. Unknown statuses appear in
Other, while inactive-only permits are excluded with their count shown.

Metrics describe all active permits in the selected review type, including
those hidden by search/status/reviewer filters. Empty search results offer a
Reset filters action. Support details shows the version, load step and counts
without permit/contact information; it also offers Clear saved view. In a
recovery dialog, Tab stays inside, and Escape returns to the last successful
view when one exists. Contact and metric panels support Escape as well.

## Windows diagnostic command (5.14+)

Leave the dashboard running. Open a terminal in the extracted release folder:

```text
python serve_dashboard.py --diagnose --diagnostics-output support.json
```

This checks the Python requirement, Windows, dashboard file, PowerShell 5.1+,
local server health/version, and authenticated access to both configured SSRS
reports: the main report (check `ssrs`) and, since 5.27, the Historic report
(check `ssrs_historic`; only the Historic view depends on it). Run it as the
normal staff account on the City network or VPN. Each SSRS step uses the same
Windows credentials and fetch as the dashboard, can take up to 150 seconds, and
checks report-root recognition rather than full data correctness. A report the
server reaches but cannot run (HTTP 500, as the Historic report did in November
2026) is reported as a problem for the report's owner. It does not contact Accela or Outlook or send any messages.

The JSON report includes check results, versions and fixed guidance. It excludes
permit data, response bodies, credentials, account/device names, machine paths,
connection addresses and raw errors. Nothing is uploaded. The optional output
file is created only if that filename does not already exist; choose a new
filename for another run. Omitting `--diagnostics-output` prints to the terminal
only. Add `--skip-ssrs` for an offline/local check; both SSRS checks are then marked skipped.
Running from another folder also works when you provide the script's path.

Exit status: 0 = every check passed; 1 = a check failed; 2 = checks incomplete
or the optional report file could not be saved (the printed report explains
check results). Start the dashboard and rerun if local-health checks fail.
Restart it from the current release folder if its version does not match.
A passing diagnostic does not replace the release acceptance checks.

## Report availability and downloaded XML (5.35+)

Each view shows the source and full successful-load date for its report. Building, Zoning and Sign can be used while Historic is loading; Historic can be used when the main report fails. Failed refreshes retain that report's previous copy with a stale notice. Choose Load XML reports to load a downloaded main or Historic report, or select both files together. Their XML metadata determines the report type, not the filename. File data is explicitly labelled and lasts only for the open window.
