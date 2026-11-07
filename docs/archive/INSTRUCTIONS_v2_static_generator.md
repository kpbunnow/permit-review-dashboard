> **ARCHIVED — DOES NOT DESCRIBE THE CURRENT CODE.**
>
> This is the operating manual for **v2**, a Python *static generator*
> (`generate_report.py`, `refresh.bat`, the `permit_dashboard/` package,
> CSV export from `elamprdreport`). That code is **not in this repository**.
>
> The current system (v5.x) is a **local server + single-file dashboard**:
> `serve_dashboard.py` proxies the SSRS **XML** render from
> `entreports.cityofmadison.com`, and `Permit_Review_Dashboard.html` parses
> it in the browser. See `README.md`, `INSTALL_SERVICE.md` and
> `docs/ARCHITECTURE.md`.
>
> Kept for history: several v5 behaviours (status categories, the
> "Not Required" suppression rule, contact de-duplication, Permit Issuance
> override, `PHONE_DIAL_PREFIX`) were ported from v2, and the JavaScript
> comments still say "ported from permit_dashboard/config.py".
>
> **Coding agents: do not follow the commands below.** `generate_report.py`,
> `refresh.bat` and `permit_dashboard/` do not exist here.

---

# Operating Instructions

Complete instructions for installing, deploying, using, developing,
and maintaining the Permit Review Dashboard project.

This document is organised into nine parts. Read **Part 1** before
anything else; jump to the part you need afterward.

1. [Before you start: what this is and what you need](#part-1)
2. [Installation: one-time setup on a Windows machine](#part-2)
3. [Daily use: refreshing the dashboard](#part-3)
4. [Using the dashboard in your browser](#part-4)
5. [Scheduling automatic refreshes](#part-5)
6. [Development workflow: editing the code](#part-6)
7. [Deploying changes to other machines](#part-7)
8. [Troubleshooting: when something goes wrong](#part-8)
9. [Reference: file inventory and configuration](#part-9)

---

<a id="part-1"></a>
## Part 1 — Before you start

### What this project is

A small Python program that reads a CSV export of the SSRS
`Permit_Active_Workflow` report and produces a single self-contained
HTML dashboard. The dashboard is searchable, filterable, sortable,
printable, and runs entirely offline — no server, no internet, no
installed packages required to view it.

### What you'll need on each computer that runs it

- **Windows 10 or 11** (the included `refresh.bat` assumes Windows;
  the Python code itself runs on any OS).
- **Python 3.9 or newer**, installed with "Add Python to PATH" ticked.
- **Network access** to the SSRS server (`elamprdreport`). For city
  employees this means being on the city network or connected to VPN.
- **A Windows account** with read access to the
  `/Prod/Madison/Building Permits/Permit_Active_Workflow` SSRS report.
- **A folder on your machine** (or a network share you have write
  access to) where the dashboard will live and be regenerated.

### What you don't need

- Admin rights — the install touches only your user profile.
- A web server or any kind of hosting infrastructure.
- Internet access while *using* the dashboard (you only need it during
  the data refresh step, and even then it's intranet, not Internet).
- Pip packages — the project uses only the Python standard library.

### What's in this folder

After unzipping the bundle, you should see:

```
project/
├── README.md                       Overview and quick start
├── INSTRUCTIONS.md                 This file
├── generate_report.py              The Python entry point
├── refresh.bat                     Windows: fetch SSRS + rebuild
├── permit_dashboard/               The code lives here
│   ├── __init__.py
│   ├── __main__.py
│   ├── config.py                   All locked decisions
│   ├── helpers.py
│   ├── ingest.py
│   ├── model.py
│   ├── render.py
│   └── templates/
│       ├── dashboard.html
│       ├── dashboard.css
│       └── dashboard.js
├── samples/
│   └── Active_Plan_Reviews.csv     Sample data for offline testing
├── tests/
│   ├── test_helpers.py
│   └── test_model.py
└── docs/
    └── ARCHITECTURE.md             Module map and design notes
```

After your first successful refresh, two more files appear next to
`generate_report.py`:

- `Active_Plan_Reviews.csv` — the latest SSRS export
- `Permit_Review_Status.html` — the generated dashboard

---

<a id="part-2"></a>
## Part 2 — Installation (one-time setup)

Follow these steps in order. Each step takes a few minutes.

### Step 1 — Install Python

1. Open <https://www.python.org/downloads/> in your browser.
2. Click the big yellow "Download Python 3.x" button.
3. Open the installer that downloads.
4. **On the first installer screen, tick the box that says "Add Python
   to PATH" before clicking Install Now.** This is the most commonly
   missed step. If you skip it, none of the scripts in this project
   will be able to find Python.
5. Click Install Now and let it finish.

**Verify Python is installed correctly:**

1. Press `Win+R`, type `cmd`, press Enter. A black Command Prompt
   window appears.
2. Type `python --version` and press Enter.
3. You should see something like `Python 3.12.4`.

If you see `'python' is not recognized as an internal or external
command`, Python was installed but is not on PATH. Reinstall and tick
the "Add Python to PATH" box this time, or add it to PATH manually
(Settings → System → About → Advanced system settings → Environment
Variables → Path → Edit → New → paste Python's install folder).

### Step 2 — Choose a location for the dashboard

The whole project needs to live in one folder. Pick a location based
on who needs to use it:

- **Just you**: somewhere under `Documents`, e.g.
  `C:\Users\YourName\Documents\PermitDashboard\`
- **A small team**: a shared network drive, e.g.
  `F:\Common\Kyle\Plan Review Dashboard\`

Avoid folders with apostrophes or other special characters in the path
if you can; they sometimes confuse Windows scripts.

### Step 3 — Copy the project files

1. Unzip the `PermitDashboard_v2.zip` bundle into the folder you chose.
2. After unzipping, the folder should contain `generate_report.py`,
   `refresh.bat`, the `permit_dashboard/` subfolder, and so on.

**Important:** `refresh.bat` must live in the same folder as
`generate_report.py` and the `permit_dashboard/` subfolder. Don't
separate them.

### Step 4 — Verify SSRS access from your browser

Before running anything, confirm your Windows account can reach the
SSRS report. Open this URL in any browser:

```
http://elamprdreport/ReportServer?/Prod/Madison/Building+Permits/Permit_Active_Workflow&rs:Format=CSV&rs:Command=Render
```

You should be prompted to download a CSV file (or the CSV may stream
directly into the page — that's also fine; just close the tab).

If you get:

- **A login prompt** → enter your Windows credentials. If it accepts
  them, you're good.
- **A 401, 403, or "Access denied" page** → your account doesn't have
  permission to this report. Contact whoever administers SSRS and ask
  for read access to `/Prod/Madison/Building Permits/Permit_Active_Workflow`.
- **A 404 or "Item not found"** → the report path has changed. Get the
  new path from your SSRS admin; you'll edit `refresh.bat` later
  (Part 9).
- **A timeout or "page can't be reached"** → you're not on the city
  network or VPN. Connect and try again.

Do not proceed until this URL successfully delivers a CSV. Everything
downstream depends on it working.

### Step 5 — Do a first test run

In the folder where you copied the files, double-click `refresh.bat`.
A Command Prompt window should pop up. You should see three steps:

```
[1/3] Fetching report from SSRS . . .
      Saved Active_Plan_Reviews.csv (NNNNN bytes)
[2/3] Building dashboard . . .
      ...summary printed here...
[3/3] Opening dashboard . . .

 Done.
```

The dashboard should open automatically in your default browser. If it
does, you're installed and ready. Close the Command Prompt window.

If anything went wrong, the script will pause with an error message —
read it, then check Part 8 of this document for the matching
troubleshooting entry.

### Step 6 — Register the in-dashboard Refresh button (optional)

The dashboard has a `↻ Refresh data` button in its header. To make
that button actually trigger `refresh.bat`, you need to register a
small Windows protocol handler. This is a one-time setup step.

1. Open Command Prompt **in the project folder**. The easy way: open
   File Explorer, navigate to the folder, click in the address bar at
   the top of the window, type `cmd`, and press Enter. A Command
   Prompt appears with the working directory already set correctly.

2. In that Command Prompt, type:

   ```
   refresh.bat /register
   ```

3. The script will print what it's about to do and ask you to press a
   key to continue. Press any key.

4. It writes a small entry into your Windows registry under
   `HKEY_CURRENT_USER\Software\Classes\permitdash`. This goes into
   your user profile only — no admin rights needed, no system-wide
   change.

5. The script verifies the registration succeeded and prints
   `Registered successfully and verified.`

If you ever want to remove the registration:

```
refresh.bat /unregister
```

Skip this step if you'd rather just double-click `refresh.bat` from
File Explorer each time. The dashboard still works without the
registration; the in-dashboard refresh button just won't do anything.

---

<a id="part-3"></a>
## Part 3 — Daily use

You have three ways to refresh the dashboard. Pick whichever fits your
workflow.

### Method A — Double-click `refresh.bat`

The simplest path. In File Explorer, double-click `refresh.bat`. A
Command Prompt opens, runs the three steps, and the dashboard opens
in your browser when finished.

Close the Command Prompt window when it says `Done.`

### Method B — Click the in-dashboard Refresh button

If you already have the dashboard open in your browser and the
protocol handler is registered (Part 2, Step 6), click the
**↻ Refresh data** button in the header.

The first time you click it, Windows may ask
*"Allow this site to open the permitdash link?"* — click Yes (and
optionally tick "Always allow" to stop the prompt appearing).

A Command Prompt window pops up running `refresh.bat`. While it's
working, the dashboard shows a toast at the bottom: *"Refresh started.
Downloading new data and rebuilding the dashboard. When it finishes,
reload this page to see the new data."*

When the Command Prompt window closes (or the bat finishes), click
**Reload now** in the toast (or press F5). The new data appears.

**Why the manual reload?** The browser holds the old HTML in memory.
It doesn't know the file on disk changed until you tell it to re-read.
This is a security boundary built into web browsers — the dashboard
isn't allowed to auto-refresh itself after an external program
rewrites a local file.

### Method C — Run from Command Prompt

If you want to see exactly what's happening (useful for diagnosing
problems), open Command Prompt in the project folder and type:

```
refresh.bat
```

The window stays open after the script finishes, so you can read all
the output. Or if you want to skip the SSRS download (because you
already have a fresh `Active_Plan_Reviews.csv`):

```
python generate_report.py
```

This just rebuilds the HTML from whatever CSV is already in the folder.

---

<a id="part-4"></a>
## Part 4 — Using the dashboard in your browser

Once `Permit_Review_Status.html` opens, here's what's available.

### Header

- **Title and timestamp** — when this snapshot was generated.
- **↻ Refresh data** — triggers a fresh SSRS pull (Part 3 Method B).
- **Theme toggle (☀️/🌙)** — switches between light and dark themes.
  Your preference is remembered.

### Sidebar (left side)

- **Search box** — matches across permit number, address, description,
  reviewer name, status, comments, contractor name, contractor phone
  (both formatted and digit-only), contractor email, designer name,
  designer phone, and designer email. Matches highlight in amber.
- **Sort: Days Old ▲/▼** — flips between newest-first (default) and
  oldest-first by days since intake.
- **Review Type** — pick one: Building Code Review, Zoning Review,
  Sign Review. This is the *primary* filter; everything else filters
  within whatever it selects.
- **Status / Category** — narrow by stage: In Line For Initial Review,
  Review Ongoing, Permit Ready To Issue, Other.
- **Reviewer** — narrow by who's assigned. Clicking a reviewer's name
  expands sub-status options if they have multiple kinds of work
  (Under Review, Revision Received, Revisions Needed, Approved).
  Reviewers whose only tracks are Not Required / Withdrawn / Closed
  are excluded from this list automatically.

### Summary cards (top of main area)

Display-only counts per category. They update live as you change
filters to show how many permits match your current view in each
status bucket.

### Permit records

Each record shows:

- **Permit number** (click to copy)
- **Address** (click to copy)
- **Description**
- **Badges** — `SIGN` for sign permits, `Permit Issuance` for
  ready-to-issue permits
- **Balance Due pill** (click to copy, only shown when amount > 0)
- **Contact bubble** — click to expand. Lists contractor and designer
  contacts separately. Each contact shows name, phone (click to copy
  dial-ready number), and email (with a checkbox).
- **Intake date** and **Days Old**
- **Show details** button — expands the per-track review information
  (reviewer, status, intake date, status date, comments).

### Contact actions

Inside an expanded contact bubble:

- **Click a phone number** to copy the dial-ready string (e.g.
  `96082228490`) to your clipboard. Paste into your softphone to dial.
- **Click an email address** to open a new email to just that person.
- **Tick checkboxes** next to one or more email addresses, then click
  **Email selected contacts** to open a new email with all selected
  addresses in the To: line (semicolon-separated for Outlook).

---

<a id="part-5"></a>
## Part 5 — Scheduling automatic refreshes

If you'd like the dashboard pre-built each morning before you arrive,
use Windows Task Scheduler.

### Setup

1. Press `Win+R`, type `taskschd.msc`, press Enter. Task Scheduler
   opens.
2. In the right-hand Actions pane, click **Create Basic Task...**
3. **Name**: `Refresh Permit Dashboard`. Click Next.
4. **Trigger**: Daily. Click Next.
5. **Start**: pick the time you want, e.g. 6:30 AM. Click Next.
6. **Action**: Start a program. Click Next.
7. **Program/script**: click Browse, navigate to your project folder,
   select `refresh.bat`, click Open.
8. **Start in (optional)**: paste the full path to the project folder.
   This is important — without it, the script may not find
   `generate_report.py`.
9. Click Next, review the summary, tick **"Open the Properties dialog
   for this task when I click Finish"**, click Finish.

In the Properties dialog that opens:

- Under **General**, optionally tick "Run whether user is logged on
  or not" if you want it to run even when you're not signed in. (This
  requires Windows to save your password, or use a service account.)
- Under **Settings**, tick "Run task as soon as possible after a
  scheduled start is missed" so a weekend reboot doesn't make Monday's
  refresh skip.
- Click OK.

### Verifying it works

Right-click the task in the Task Scheduler library and click **Run**.
Watch the project folder — `Active_Plan_Reviews.csv` and
`Permit_Review_Status.html` should update with the current timestamp
within a few seconds.

### If you schedule it for unattended runs

The task needs an account that has both:

- **Network access** to `elamprdreport`, and
- **Read permission** on the SSRS report.

If you set "Run whether user is logged on or not," Windows asks for
credentials. Use your own account or a service account with those
permissions. The scheduled refresh will save the new files to disk,
but the dashboard won't auto-open in any browser (there's no logged-in
user); you'll see the fresh data when you walk in and open the HTML
file manually.

---

<a id="part-6"></a>
## Part 6 — Development workflow

If you're maintaining or extending the code rather than just using it,
this section covers the workflow.

### Setting up a development copy

```cmd
git clone <your-repo>
cd permit-dashboard
```

Or if you're working from the zip:

```cmd
unzip PermitDashboard_v2.zip
cd project
```

The included `samples/Active_Plan_Reviews.csv` lets you develop and
test without needing live SSRS access.

### Running the test suite

```cmd
python -m unittest discover -s tests
```

You should see `Ran 39 tests in 0.005s` and `OK`. The tests cover:

- String normalisation (`clean`, `collapse`, BOM stripping)
- CSV header alias matching
- Date parsing (multiple formats, garbage rejection)
- Phone formatting (10-digit, 11-digit with country, extensions)
- Sign-permit detection
- Status categorisation including the "Not Required" suppression rule
- Multi-row permit aggregation (address, description, intake date)
- Contact de-duplication (contractor and designer separately)
- NULL string handling
- Balance Due preservation
- Permit Issuance → ready flag detection
- Track suppression when status is Not Required

Add new tests in `tests/` as you add features. Files named `test_*.py`
are auto-discovered. Test classes inherit from `unittest.TestCase`.

### Linting

```cmd
python -m pyflakes permit_dashboard/ tests/ generate_report.py
```

Should produce no output. If pyflakes isn't installed:

```cmd
pip install pyflakes
```

### Running the dashboard against sample data

```cmd
python generate_report.py samples/
```

This produces `samples/Permit_Review_Status.html`. Open it in a
browser to verify visually.

### Verifying byte-identical output after refactoring

If you refactor any rendering code, confirm the output didn't change:

```cmd
:: 1. Save the current "reference" output
python generate_report.py samples/
copy samples\Permit_Review_Status.html reference.html

:: 2. Make your changes

:: 3. Re-run and compare
python generate_report.py samples/
fc /b reference.html samples\Permit_Review_Status.html
```

The two files should differ only on the "Generated <timestamp> CT"
line in the header. If they differ anywhere else, something
unintended changed.

### Common changes and where to make them

| Change                          | File                                        |
|---------------------------------|---------------------------------------------|
| Add a new CSV header spelling   | `permit_dashboard/config.py` → COLUMN_ALIASES |
| Add a new status value          | `permit_dashboard/config.py` → STATUS_TO_CATEGORY |
| Change the dial-out prefix      | `permit_dashboard/config.py` → PHONE_DIAL_PREFIX |
| Change age-warning thresholds   | `permit_dashboard/config.py` → AGE_WARN_DAYS / AGE_ALERT_DAYS |
| Change colours, fonts, layout   | `permit_dashboard/templates/dashboard.css`  |
| Change search/filter behaviour  | `permit_dashboard/templates/dashboard.js`   |
| Change HTML structure of cards  | `permit_dashboard/render.py` → `_render_one_record()` |
| Add a new data source           | `permit_dashboard/ingest.py`                |

See `docs/ARCHITECTURE.md` for the full module breakdown and design
rationale.

### Editing templates

The CSS and JS in `permit_dashboard/templates/` are plain files —
edit them with any editor, no escaping needed. When `render.py`
generates the dashboard, it loads these files, substitutes the two
threshold values into the JS (`{warn_days}`, `{alert_days}`), and
inlines them into the HTML output.

**Important:** templates are loaded *once* at Python process start.
If you edit a template, restart Python to see the change.

If you're using `python -m permit_dashboard` or
`python generate_report.py`, each invocation is a fresh process, so
your edits will take effect on the next run.

---

<a id="part-7"></a>
## Part 7 — Deploying changes to other machines

When you make a code change and want to roll it out:

### Option 1 — Replace the whole folder

Easiest. Zip your updated project folder and copy it to each user's
machine, replacing their existing folder. Then:

- If `refresh.bat` is registered as the protocol handler, the
  registration still points at the right path — nothing to redo.
- If the project moved to a new path, each user needs to re-run
  `refresh.bat /unregister` (from the old location, if still
  available) and then `refresh.bat /register` (from the new location).

### Option 2 — Replace specific files

If you only changed a few files (say, one template), copy just those
files to each user's project folder. No re-registration needed.

### Option 3 — Deploy to a network share

The cleanest path for multi-user environments. Put the project on a
shared network drive that everyone has read access to:

```
F:\Common\PermitDashboard\
├── refresh.bat
├── generate_report.py
├── permit_dashboard\
└── ...
```

Each user opens File Explorer to `F:\Common\PermitDashboard\` and runs
`refresh.bat` from there. The CSV download and HTML build happen on
the share, so everyone sees the same dashboard. Each user still needs
to:

1. Have Python installed on their machine.
2. Run `refresh.bat /register` once from the share to wire up their
   personal `permitdash:` protocol handler (the registration is
   per-user even when the bat lives on a share).

The downside of a shared location is that only one user can refresh
at a time (Windows will refuse to overwrite a file another user has
open). The `_safe_write` fallback in `__main__.py` handles this
gracefully — when overwrite fails, it saves a timestamped copy and
warns clearly.

### Updating after a config-only change

If you only changed `config.py` (added a new column alias, adjusted
age thresholds, etc.), users don't need to re-register. Just replace
that one file and the next refresh picks it up.

---

<a id="part-8"></a>
## Part 8 — Troubleshooting

Match the symptom on the left to the section below.

### "ERROR: Python is not installed or not on PATH"

Python is either not installed, or was installed without "Add Python
to PATH" ticked. Reinstall (Part 2, Step 1) with that box ticked. To
confirm: open a fresh Command Prompt and type `python --version`.

### "ERROR: Could not fetch the report from SSRS"

The SSRS download failed. Likely causes in priority order:

1. **Off-network or VPN disconnected.** Reconnect to the city network
   and try again. Confirm by opening the SSRS URL (Part 2, Step 4) in
   your browser.

2. **Account doesn't have access to the report.** Open the SSRS URL
   in your browser. If you get a 401 or 403 there, your account
   doesn't have permission. Contact your SSRS administrator.

3. **The report path has changed.** SSRS admin moved or renamed the
   report. Open `refresh.bat` in Notepad and edit the `REPORT_URL=`
   line to point at the new path. The format is:

   ```
   http://<server>/ReportServer?<full path>&rs:Format=CSV&rs:Command=Render
   ```

   Spaces in the path get URL-encoded as `+` (or `%20`). Apostrophes
   become `%27`. Forward slashes stay as-is.

4. **The SSRS server is down.** Try the URL in your browser. If it
   times out there too, the server itself is unreachable. Wait or
   contact IT.

### "ERROR: ... downloaded but is only N bytes"

The download appeared to succeed but returned a tiny file. SSRS
sometimes returns an HTML error page with a 200 OK status — the
script catches this. Open the CSV in Notepad to see the actual error:

```cmd
notepad Active_Plan_Reviews.csv
```

The most common cause is a missing required report parameter. SSRS
will say so in the error message. You may need to add parameters to
the URL, e.g. `&StartDate=2024-01-01`.

### "ERROR: Permission denied: Permit_Review_Status.html"

The dashboard file already exists and is currently open in a browser,
or another user/process has it locked.

The new `_safe_write` logic should handle this automatically by
writing a timestamped sibling file (`Permit_Review_Status_20260524_103045.html`)
and warning you. If you see the warning, close the browser tab
showing the dashboard and run the refresh again — it'll overwrite the
main file cleanly.

If you're seeing the hard "Permission denied" error rather than the
soft warning, you have an older version of the code. Pull the latest.

### "Refresh data" button does nothing

Either the protocol handler isn't registered, or the registration
broke. Diagnose:

```cmd
reg query "HKCU\Software\Classes\permitdash" /s
```

- If it says "unable to find the specified registry key": registration
  was never run. From a Command Prompt in the project folder, run
  `refresh.bat /register`.
- If it returns keys but the command path is wrong: registration was
  done from a different folder than where the bat now lives.
  Re-register from the current location.
- If it returns keys and the path looks right: the browser may be
  silently blocking custom protocols. Test by typing
  `permitdash:refresh` directly into your browser's address bar. If
  the bat launches, the registration is fine and the issue is
  browser-side. If nothing happens, your browser has custom-protocol
  launches disabled (often a corporate-managed-browser policy);
  contact IT.

### Dashboard opens but data looks wrong

The CSV column names may have changed in SSRS. Open
`Active_Plan_Reviews.csv` in a text editor, look at the header row,
and compare to the `COLUMN_ALIASES` block at the top of
`permit_dashboard/config.py`. Add any new spellings to the
appropriate canonical name's list. No other code changes needed —
the program will automatically pick them up on the next run.

### Nothing happens when I double-click `refresh.bat`

Three possibilities:

1. **The window flashes and closes too fast to see.** Open Command
   Prompt manually, `cd` to the project folder, and run `refresh.bat`
   from there. The window stays open and you can read any error.

2. **The `.bat` extension isn't associated with `cmd.exe`.** Right-click
   `refresh.bat` → Open with → Choose another app → Windows Command
   Processor (or `cmd.exe`) → tick "Always use this app" → OK.

3. **Antivirus or Group Policy is blocking it.** Right-click
   `refresh.bat` → Properties → if you see "Unblock" near the bottom
   of the General tab, tick it and click OK. If that doesn't help,
   your IT department's policy may be blocking `.bat` execution
   entirely — contact them.

### Console window shows lots of "The system cannot find the path specified"

Older version of `refresh.bat`. Update to the latest from the bundle.

### `python generate_report.py` works but the dashboard is empty

The CSV file is present but contains no rows the program could read.
Possible reasons:

- No `RECORD_ID` column in the CSV. The program prints "Skipping
  <filename> — no RECORD ID column found." Verify the export contains
  this column.
- All rows have a blank `RECORD_ID`. The program prints "(N rows
  skipped — no Record ID)". Something is wrong with the SSRS export
  itself.

### Tests fail after pulling new code

Run the tests:

```cmd
python -m unittest discover -s tests -v
```

The failing test name will tell you what changed. Most likely:

- A new status was added to `STATUS_TO_CATEGORY` but
  `test_helpers.py` still asserts an old mapping.
- A new column alias was added but a test references the old one.

Update the affected test to match the new expected behaviour, or
revert the change if it was unintentional.

### The dashboard's "Days Old" colours look wrong

The default thresholds are `AGE_WARN_DAYS = 30` (yellow) and
`AGE_ALERT_DAYS = 60` (red). Both are in `permit_dashboard/config.py`.
Change either value and re-run the generator.

### The phone-copy button copies the wrong digits

Check `PHONE_DIAL_PREFIX` in `permit_dashboard/config.py`. The
currently-shipped value is `"9"` (one prefix digit followed by the
10-digit number, e.g. `96082228490`). Common alternatives:

- `""` — no prefix, bare 10 digits. The softphone applies its own
  dialing rules.
- `"8"` — long-distance access code on some systems.
- `"91"` — outside-line + long-distance on some systems.

Change the value, save, run the generator again. No browser cache
refresh needed — the new HTML has the new value baked in.

---

<a id="part-9"></a>
## Part 9 — Reference

### Complete file inventory

```
project/
│
├── README.md
│       Short overview and quick-start commands.
│
├── INSTRUCTIONS.md
│       This file. Complete operating manual.
│
├── generate_report.py
│       Thin 4-line shim that calls
│       permit_dashboard.__main__.main(). Exists for
│       backward compatibility with refresh.bat.
│
├── refresh.bat
│       Windows entry point. Three modes:
│         refresh.bat                — fetch + build + open
│         refresh.bat /register      — install protocol handler
│         refresh.bat /unregister    — remove protocol handler
│
├── permit_dashboard/                The Python package.
│   │
│   ├── __init__.py
│   │       Package marker. Exposes load_permits and
│   │       render_html as the public API.
│   │
│   ├── __main__.py
│   │       Runnable via 'python -m permit_dashboard'.
│   │       Contains main(), _safe_write(), _print_summary().
│   │
│   ├── config.py
│   │       Every locked decision. Edit values here, never
│   │       in other modules.
│   │
│   ├── helpers.py
│   │       Pure functions: clean, collapse, esc,
│   │       build_header_map, parse_date, fmt_phone,
│   │       phone_digits, is_sign_permit, categorize_status.
│   │
│   ├── model.py
│   │       The Permit class — one instance per RECORD_ID,
│   │       with merge_row() to consolidate multi-row data.
│   │
│   ├── ingest.py
│   │       discover_csv_files() and load_permits() —
│   │       the only place that does CSV I/O.
│   │
│   ├── render.py
│   │       HTML composition. Loads templates from
│   │       templates/, builds reviewer roster, renders
│   │       per-record HTML, substitutes placeholders.
│   │
│   └── templates/
│       │
│       ├── dashboard.html
│       │       The page shell. Placeholders: {gen_time},
│       │       {cards}, {status_opts}, {reviewer_opts},
│       │       {rows}, plus __CSS__ and __JS__ markers.
│       │
│       ├── dashboard.css
│       │       Full stylesheet. ~21 KB. No placeholders.
│       │       Edit freely.
│       │
│       └── dashboard.js
│           Full client-side script. ~21 KB. Placeholders:
│           {warn_days}, {alert_days}.
│
├── samples/
│   └── Active_Plan_Reviews.csv
│           Sample SSRS export for offline development.
│
├── tests/
│   ├── test_helpers.py
│   │       Unit tests for the pure helpers.
│   └── test_model.py
│           Unit tests for the Permit class.
│
└── docs/
    └── ARCHITECTURE.md
            Module dependency graph, data flow, extension
            points, and design rationale.
```

### Configuration reference

All values in `permit_dashboard/config.py`.

| Setting                  | Default | What it does                          |
|--------------------------|---------|----------------------------------------|
| `OUTPUT_FILENAME`        | `"Permit_Review_Status.html"` | Generated HTML filename |
| `EXPECTED_CSV_COUNT`     | `1`     | Warn if fewer CSVs are found           |
| `AGE_WARN_DAYS`          | `30`    | Yellow age chip threshold (days)       |
| `AGE_ALERT_DAYS`         | `60`    | Red age chip threshold (days)          |
| `PHONE_DIAL_PREFIX`      | `"9"`   | Prefix for copy-to-clipboard phone numbers |
| `READY_OVERRIDES_TRACKS` | `True`  | "Permit Issuance" replaces other categories |
| `PERMIT_ISSUANCE_PHRASE` | `"permit issuance"` | Trigger phrase for ready flag |

### Adding a new column alias

Open `permit_dashboard/config.py`. Find `COLUMN_ALIASES`. Locate the
canonical name (e.g. `"phone"`). Add the new spelling to its list.
Save and run the generator. Done.

```python
# Before
"phone":      ["phone", "phone number", "telephone", "prof_phone1"],

# After (added "Phone_Primary")
"phone":      ["phone", "phone number", "telephone", "prof_phone1",
               "phone_primary"],
```

Spelling matching is case-insensitive, BOM-stripped, and
whitespace-collapsed, so don't worry about exact case.

### Adding a new status value

Open `permit_dashboard/config.py`. Find `STATUS_TO_CATEGORY`. Add an
entry with the new status text (lowercase) as the key and a tuple of
`(category, sub_status)` as the value.

```python
# Adding a new status "In Progress" that maps to Review Ongoing / Under Review
STATUS_TO_CATEGORY = {
    "assigned for review":        (CAT_ONGOING, SUB_UNDER),
    "in progress":                (CAT_ONGOING, SUB_UNDER),  # NEW
    "revision received":          (CAT_ONGOING, SUB_REV_RECEIVED),
    # ...
}
```

To make a new status *suppress* a track entirely (like "Not Required"
already does), add it to `STATUS_INACTIVE` instead:

```python
STATUS_INACTIVE = {"not required", "withdrawn", "closed", "cancelled"}
```

### Changing the SSRS report URL

Open `refresh.bat` in Notepad. Near the top, find the line:

```batch
set "REPORT_URL=http://elamprdreport/ReportServer?/Prod/Madison/Building+Permits/Permit_Active_Workflow&rs:Format=CSV&rs:Command=Render"
```

Edit the URL. The format is:

```
http://<server>/ReportServer?<path>&rs:Format=CSV&rs:Command=Render
```

Where `<path>` starts with `/` and uses `+` (or `%20`) for spaces.
Save and run.

### Public Python API

If you want to use the project from another Python script:

```python
from permit_dashboard import load_permits, render_html

permits, per_file_rows, skipped = load_permits("path/to/csv/folder")
html_text = render_html(permits, per_file_rows, skipped)

with open("dashboard.html", "w", encoding="utf-8") as f:
    f.write(html_text)
```

`permits` is a `dict[record_id, Permit]` in insertion order.
`per_file_rows` is `dict[filename, row_count]`. `skipped` is the
count of rows that had a blank `RECORD_ID`.

### What gets generated vs. what's required

| File                          | Required? | Generated? | Safe to delete? |
|-------------------------------|-----------|------------|-----------------|
| `generate_report.py`          | Yes       | No         | No              |
| `refresh.bat`                 | Windows   | No         | No              |
| `permit_dashboard/`           | Yes       | No         | No              |
| `Active_Plan_Reviews.csv`     | At runtime| Yes (downloaded) | Yes (re-downloaded next refresh) |
| `Permit_Review_Status.html`   | At runtime| Yes        | Yes (re-built next refresh) |
| `Permit_Review_Status_*.html` | No        | Yes (fallback) | Yes (timestamped backups) |
| `Permit_Review_Status.html.tmp` | No      | Yes (during write) | Yes (orphan after crash) |
| `__pycache__/`                | No        | Yes (Python) | Yes (rebuilt automatically) |
| `samples/`                    | For dev   | No         | Yes for prod use |
| `tests/`                      | For dev   | No         | Yes for prod use |
| `docs/`                       | For dev   | No         | Yes for prod use |
| `README.md`, `INSTRUCTIONS.md`| No        | No         | Yes (just docs) |

For a minimum production deployment, you need: `generate_report.py`,
`refresh.bat`, and the `permit_dashboard/` folder. Everything else is
optional.

---

End of operating instructions. For architecture and design rationale,
see `docs/ARCHITECTURE.md`. For a high-level overview, see `README.md`.
