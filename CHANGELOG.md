# Changelog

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
