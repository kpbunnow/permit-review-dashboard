# Permit Review Dashboard

A searchable, filterable view of every permit in active plan review for
City of Madison Building Inspection, built from the SSRS
`Permit_Active_Workflow` report, with a Historic view built from the
`ActiveLandmarkHistoricReviewPermits` report.

Each staff member runs their own copy on their own Windows PC. A small
Python program listens on `http://localhost:8765/`, fetches the report with
that person's Windows credentials, and serves a single-file dashboard to
their browser. No admin rights, no firewall rule, no pip installs, no
shared server.

```
Browser ──► http://localhost:8765/          Permit_Review_Dashboard.html
Browser ──► http://localhost:8765/ssrs.xml      ──► serve_dashboard.py ──► PowerShell ──► SSRS (XML)
Browser ──► http://localhost:8765/historic.xml  ──► (same, the Historic report)
Browser ──► http://localhost:8765/landuse.xml   ──► (same, the Land Use report)
```

## For staff: install and use

Staff install once with `Install_Dashboard.bat` from the update folder and
then open the dashboard from its desktop shortcut, like any other program;
it updates itself. See **[docs/DESKTOP_APP.md](docs/DESKTOP_APP.md)** (for
whoever publishes releases) and **[INSTALL_SERVICE.md](INSTALL_SERVICE.md)**
(the older console launcher, `Start_Dashboard.bat`, which still works).

## User manual

A searchable staff manual with screenshots (written for staff who know the
review process but are new to the dashboard) is built from
`docs/manual/manual.md`: `python tools/build_manual.py` writes one
self-contained file, `dist/Permit_Dashboard_User_Manual.html`, to share or
print. The screenshots use synthetic data only; retake them after a visible
change with `node tools/manual/capture.cjs` (Playwright, developers only).
The manual includes search, related-topic links, Previous/Next navigation,
keyboard picture controls and full-guide printing. See
[manual upkeep and coverage](docs/manual/MAINTAINING.md) before changing it.

## Daily work

Open **My work & team** for queues across all reports, teammate status, personal
follow-ups and notes, observed changes, handoffs and workload. See
[the staff guide](docs/DAILY_WORK.md) for usage, personal-storage limits and report coverage.

## For developers

Start with the [developer guide](docs/DEVELOPER_GUIDE.md); `python tools/doctor.py` says whether your copy is ready.

Requirements: Python 3.14+. Node 22+ for the JavaScript tests only.

```bash
git clone <this repo>
cd permit-review-dashboard

python tools/build_dashboard.py               # rebuild the HTML after editing src/
python -m unittest discover -s tests -v       # server + invariants
node tools/check_inline_js.js                 # JS syntax
node --test                                   # JS tests (finds tests/js/*.test.js)
```

**Edit `src/`, not the HTML.** `Permit_Review_Dashboard.html` is assembled
from `src/` by `tools/build_dashboard.py` and committed, so staff still
receive and deploy one file. A test (and CI) fails if the two disagree.

Run the server locally (works on any OS; the SSRS fetch needs Windows +
PowerShell + the city network):

```bash
python serve_dashboard.py --no-browser
# then open http://localhost:8765/
```

Without SSRS access, use the dashboard's built-in fallback: drop a
downloaded report XML file onto the page.

Build the zip you hand to staff:

```bash
python tools/make_release.py     # -> dist/PermitDashboard_v<VERSION>.zip
```

CI builds the same zip only after a push to `main` passes both the unit
matrix and browser checks (Actions → that main run → Artifacts). See
[release acceptance](docs/RELEASE_ACCEPTANCE.md) before distributing it.

## Repository layout

| Path | What it is |
|---|---|
| `serve_dashboard.py` | Local server + SSRS proxy. Config constants at the top. |
| `report_scripts.py` | The fixed text the server runs: its SQL queries, the database probes and the error-page reason parser. Ships with every release. |
| `report_powershell.py` | The PowerShell scripts the server runs (report fetch, SQL query, database probes); fixed text, re-exported by `report_scripts.py`. Ships with every release. |
| `source_requests.py` | Database views' source contracts, typed request parameters and page cursors; re-exported by `serve_dashboard.py`. Ships with every release. |
| `sql_workers.py` | The PowerShells kept running for the database queries (6.56); the server owns the pool. Ships with every release. |
| `report_cache.py` | The short cache in front of each report and database view (single flight, error cache); the server says how each is fetched. Ships with every release. |
| `source_registry.py` | Registering database views and the one definition of each data source (7.13, refactoring plan R6); reads the server's registries through the server module it is given. Ships with every release. |
| `source_fallback.py` | Whether a report comes from the database or the report server, and the checks a database answer must pass (7.14, plan R6); the server passes in the fetch functions. Ships with every release. |
| `diagnostics.py` | What the `--diagnose` report and the page's connection checks say about each report, database check and the Inspections section (7.15, plan R6); the probes that start PowerShell or call the local port stay in the server. Ships with every release. |
| `arrival_engine.py`, `arrival_model.py`, `arrival_service.py` | Inspections section (plan `docs/PLAN_INSPECTION_ARRIVALS.md`): the standard-library arrival-time engine, proven against the model lab's reference predictor by `tests/fixtures/arrival/`, and the strict model-pack reader, which also reads the share pointer with a time limit and keeps a last-good copy, and the derived answer builder (routes, positions and times for one Madison day). They ship with the server since 6.65 (`/arrival_status.json`, `/arrival_predictions.json`); live in the desktop app since 6.70 over the `route_day` view. |
| `src/` | Dashboard source: `template.html` (page shell), `styles.css`, and `js/*.js` partials, one per section of the script, joined in filename order. `CONFIG` is `js/10-config.js`. |
| `Permit_Review_Dashboard.html` | **Built** from `src/` and committed; the one file staff run. Do not edit by hand. |
| `Install_Dashboard.bat`, `install_dashboard.py` | Staff run once: installs the desktop app for the current user and creates the desktop and Start-menu shortcut. |
| `Permit_Dashboard.pyw`, `launch_app.py` | The desktop app: what the shortcut runs (no console window), the window, auto-update from a shared folder, quit-on-close. See `docs/DESKTOP_APP.md`. |
| `tools/publish_release.py` | Publishes a release to the shared update folder (and rolls back). |
| `Start_Dashboard.bat` / `.ps1` | What staff double-click. The `.bat` runs the `.ps1` (which finds Python, checks the files and starts the server) for that one process, so no PowerShell policy change is needed on most machines. |
| `Run_Service.bat` / `.ps1` | What Task Scheduler runs (no browser, logs to file). Same wrapper pattern. |
| `INSTALL_SERVICE.md` | Staff install and troubleshooting guide. Ships in the release zip. |
| `AGENTS.md` | Instructions for AI coding agents (Codex etc.). Also a good dev primer. |
| `docs/ARCHITECTURE.md` | How it fits together and why. |
| `docs/GITHUB_AND_CODEX_SETUP.md` | Migration steps: GitHub repo, CI, Codex. |
| `docs/README.md` | Index of every other document. |
| `docs/ROADMAP.md` | What is planned, and where each kind of status is kept. |
| `docs/archive/` | Finished plans and superseded documents. Nothing there is an instruction. |
| `tests/` | Python `unittest` suite and Node tests for the inline JS. |
| `tools/` | Dashboard builder, JS syntax checker, release zip builder. |

## Configuration

For Windows support checks, run `python serve_dashboard.py --diagnose` while
the local dashboard is running. Add `--diagnostics-output support.json` to
create a new privacy-safe report file, `--database` to also check direct
database access (counts only), or `--skip-ssrs` to omit upstream access.
The report also carries an information-only `arrivals` block (the Inspections
route source and model state; never a folder or file name), which never changes
its result.
See INSTALL_SERVICE.md and the [acceptance record template](docs/ACCEPTANCE_RECORD_TEMPLATE.md).

Server (`serve_dashboard.py`): `SSRS_URL`, `PORT` (or the `PERMIT_DASH_PORT`
env var), cache and concurrency limits. Dashboard (`CONFIG` in the HTML):
report URL for the manual fallback, Accela link mode/module, email mode,
age thresholds, reviewer display names, dial prefix, permit-prefix rules.

`SSRS_URL` and the HTML's `REPORT_XML_URL` must match — a test fails if
they don't.

## Visibility

This repository should be **private**. It contains internal hostnames,
staff first names (reviewer aliases), and links into City systems. It
contains no credentials and no report data, and `.gitignore` blocks
`*.xml` / `*.csv` so exports aren't committed by accident.

## Browser regression tests (developers only)

The runtime remains dependency-free. The CI browser job installs Playwright
from the integrity-locked developer manifest in `tools/browser`, never into the staff release:

```bash
npm ci --prefix tools/browser --ignore-scripts
tools/browser/node_modules/.bin/playwright install chromium
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
```

On PowerShell set `$env:NODE_PATH = "$PWD/tools/browser/node_modules"` before
running `node tools/browser_smoke.cjs`. The scenarios are grouped by area in
`tools/smoke/` (sources, filters, screen, work, issuance, foundation, historic,
landuse, accela, inspections); name areas to run just those, for example
`node tools/browser_smoke.cjs historic landuse`.

### Browser diagnostics

For the full two-process run used by the Windows Edge job, use
`node tools/browser_smoke.cjs --parallel` with no area or scenario filters. Each
process uses its own offline browser and loopback ports. The job requires a
positive scenario count for every area exactly once. The serial command remains
the default locally.

Each worker reports the area, scenario and elapsed milliseconds. A WAIT line every
30 seconds identifies the active step. After 180 seconds without a new step,
the supervisor stops that worker and fails the run. The other worker finishes
independently. Look for the last START or WAIT for that worker. A startup or
cleanup timeout points to browser or server setup or teardown. Reproduce with
the same channel and area, then narrow the run with `SMOKE_ONLY`. For example,
`SMOKE_ONLY='returning after midnight' node tools/browser_smoke.cjs sources`
runs a single local check. Clear the filter before verifying full coverage.
Run `node --test tests/js/parallel-browser.test.js` to exercise a synthetic stall.

On Linux with a preinstalled Chromium,
set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable path. Tests serve
the committed HTML on an ephemeral loopback port and intercept every report
request with synthetic data; they never call SSRS or city applications. Every tool
starts its browser through `tools/offline_browser.cjs`, which refuses every address
but this computer; a scenario that asks for another one fails and names it.

## Dependency maintenance and security

See [the dependency/security review](docs/DEPENDENCIES_AND_SECURITY.md) for the runtime inventory, verified package versions, update-source trust boundary and staff-machine patch requirements. Install the development linter with `python -m pip install --require-hashes --only-binary=:all: -r tools/requirements-dev.txt`. Browser dependencies are checked with `npm audit --prefix tools/browser`. Dependabot proposes weekly updates for Actions, browser packages and lint requirements; merge only after review and CI.

Street-based inspection predictions (6.76): see the [model training and activation runbook](docs/INSPECTION_STREET_MODEL.md). New street packs include the map and a three-minute transition policy; existing reference packs retain their original engine until explicitly replaced.
