# AGENTS.md

Instructions for AI coding agents (OpenAI Codex, Claude Code, Copilot, etc.)
working in this repository. Humans: see `README.md`.

## What this is

A permit-review dashboard for City of Madison Building Inspection staff.
Two runtime pieces, both deliberately dependency-free:

- `serve_dashboard.py` — a stdlib-only Python HTTP server bound to
  `127.0.0.1:8765`. Serves the dashboard HTML and proxies `/ssrs.xml` to the
  SSRS report, fetching it via PowerShell `Invoke-WebRequest
  -UseDefaultCredentials` (Windows-integrated auth, which `urllib` can't do).
- `Permit_Review_Dashboard.html` — a single self-contained file (~4,300
  lines): CSS in one `<style>`, all logic in one `<script>` IIFE. Parses the
  SSRS XML in the browser and renders everything client-side.

Staff run their own copy on their own Windows PC via `Start_Dashboard.bat`.
There is no shared server and no build step.

`docs/archive/INSTRUCTIONS_v2_static_generator.md` describes an older,
different design (`generate_report.py`, `refresh.bat`, `permit_dashboard/`
package, CSV). **None of that code exists here. Do not follow it.**

## Commands

Run all of these before finishing any task. All must pass.

```bash
python -m unittest discover -s tests -v          # Python: server + repo invariants
node tools/check_inline_js.js                    # JS syntax check of the inline script
node --test tests/js/dashboard.test.js           # JS unit tests (Node built-in runner)
python -m pyflakes serve_dashboard.py tests tools   # lint (pip install pyflakes)
```

Build the staff deployment zip (not needed for normal tasks):

```bash
python tools/make_release.py                     # -> dist/PermitDashboard_v<VERSION>.zip
```

There is no `package.json` and no `requirements.txt` on purpose.

## What you can and cannot verify in a sandbox

Your environment is almost certainly Linux with no Windows, no PowerShell,
no city network and no SSRS access. Therefore:

- Do **not** try to run `Start_Dashboard.bat`, `Run_Service.bat`, or hit the
  real SSRS URL. Tests mock `subprocess.run` / `fetch_ssrs_xml`.
- You *can* start the server locally (`python serve_dashboard.py --no-browser`)
  and request `/`, `/health`, `/version`. `/ssrs.xml` will fail without
  PowerShell — that's expected.
- Changes to the SSRS fetch, the `.bat` files, Outlook mail links, Accela
  deep links, or clipboard behaviour **cannot be fully verified by you**.
  Say so explicitly in the PR description under "How it was tested on
  Windows" so a human checks it on a city machine.

## Hard rules

1. **Standard library only.** No pip packages at runtime. No CDN `<script>`
   or stylesheet links in the HTML — it must work offline. (Enforced by
   `tests/test_repo_invariants.py`.) Dev-only tools (pyflakes, Node's built-in
   test runner) are fine.
2. **`BIND_HOST` stays `127.0.0.1`.** `/ssrs.xml` has no authentication and
   returns data fetched with the logged-in user's credentials. Exposing it to
   the network hands that user's report access to anyone who can reach the
   port. Shared hosting is a design project (see the end of
   `INSTALL_SERVICE.md`), never a config change. (Enforced by a test.)
3. **`SSRS_URL` in `serve_dashboard.py` must equal `REPORT_XML_URL` in the
   HTML.** Change both or neither. (Enforced by a test.)
4. **Keep the dashboard a single HTML file.** The server serves exactly that
   one file and re-reads it per request so staff can deploy by copying one
   file. Do not split it into separate CSS/JS files or add a build step
   unless the task explicitly asks for that architectural change.
5. **The HTML must keep exactly one inline `<script>` ending in `})();`.**
   `tests/js/harness.js` depends on that to load functions headlessly. If you
   rename or delete a function listed in `EXPORTS` in the harness, update it.
6. **No user-facing admin requirements.** Nothing may need administrator
   rights, a firewall rule, a port below 1024, or a registry change.
7. **Never commit report data.** No real SSRS XML/CSV exports, contractor
   names, phone numbers or emails. Use synthetic fixtures in
   `tests/fixtures/` with obviously fake values (`example.com`, `555-01xx`).
8. **Windows line endings for `.bat`/`.ps1`.** `.gitattributes` handles it;
   if you create a batch file, make sure it ends up CRLF (a test checks).
9. **Python 3.14 is the minimum.** Staff run 3.14 or newer; do not add
   code that needs a newer version than that. CI runs 3.14 on Windows and
   Ubuntu.

## Code style

**Python** (`serve_dashboard.py`): match existing style — module-level
config constants at the top with explanatory comments, `%`-formatting,
`log = logging.getLogger("permit_dashboard")`. Error messages shown to staff
must say what to *do*, not just what failed (see `_hint_for_code`).

**JavaScript** (inside the HTML): match existing style — `var`, `function`
declarations, no ES modules, no classes, no arrow functions, no
`let`/`const` (the existing ~3,300 lines use none of these; stay consistent). Section banners look like
`// ====` lines; keep new code in the right section. All user-configurable
values live in the `CONFIG` object near the top of the script. Escape
everything rendered into HTML with `esc()`; build `mailto:` links only via
`mailtoHref()` / `splitEmails()` (they block header injection).

**Comments**: this codebase explains *why* in comments, often citing the
real incident that motivated a rule (e.g. Accela module permissions, Outlook
mailto quirks, Madison's Saturday-holiday rule). Preserve those comments when
editing nearby code; they are the institutional memory.

## Where things are in the HTML

Use `grep -n "^function NAME"` — function names are unique. Rough map:

| Area | Find it by |
|---|---|
| All configuration | `var CONFIG = {` |
| Status → category mapping | `var STATUS_TO_CATEGORY` / `STATUS_INACTIVE` |
| Business-day / holiday logic | `function cityHolidays`, `daysBetween` |
| XML → permit model | `parseReportXml`, `ingestDetailsElements`, `mergeRow` |
| Accela links | `accelaLinkFor`, `CONFIG.ACCELA` |
| Email (mailto / Outlook web) | `buildComposeUrl`, `sendSelectedEmails`, `CONFIG.EMAIL_*` |
| Rendering | `renderAll`, `renderOneRecord`, `renderContactPanel` |
| Filters / saved filters | `apply`, `currentFilterSnapshot`, `applySavedFilters` |
| Metrics panel | `collectMetrics`, `renderMetrics`, `renderDrill` |
| Boot / data loading | `init`, `loadData`, `wireFileLoading` |

Input column names the code reads from the SSRS `<Details>` elements:
`RECORD_ID`, `ADDR_LINE`, `DESCRIPTION`, `Intake_STATUS_DATE`, `BALANCE_DUE`,
`ACTIVE_WORKFLOW`, `PlanReview_*` and `ZoningReview_*` (`_STATUS`,
`_ACTION_BY_NAME_FML`, `_STATUS_DATE`, `_COMMENTS`), `Prof_Business_Name`,
`Prof_Phone1`, `Prof_Email`, `ASI_CONTACT_PERSON`, `ASI_TELEPHONE_NUMBER`,
`ASI_EMAIL`, plus Accela ID fields listed in `CONFIG.ACCELA.ID*_FIELDS`.

## Versioning and changelog

- `VERSION` in `serve_dashboard.py` is the single version number (shown at
  `/version` and in the console banner). Bump it for any change staff will
  receive; update `CHANGELOG.md` in the same commit.
- The HTML has no separate version string.

## Pull requests

- One focused change per PR. Fill in `.github/pull_request_template.md`.
- If you changed behaviour on purpose, update the characterization test that
  locked the old behaviour and explain why in the PR.
- New pure logic in the HTML should get a test in
  `tests/js/dashboard.test.js` (add the function to `EXPORTS` in the harness).
- Do not reformat unrelated code. The HTML is large; whitespace-only diffs
  make review impossible.

## Good first tasks

See `docs/BACKLOG.md`.
