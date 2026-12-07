# Code review: direct-SQL migration (5.61 to 5.64)

Date: 2026-12-07. Scope:
- **Line by line:** everything changed since the last full review (5.60, `bb76309`): `serve_dashboard.py`, `report_scripts.py`, `launch_app.py`, `install_dashboard.py`, `launcher_settings.ini`, `src/js/10-config.js`, `50-xml-ingest.js`, `55-historic.js`, `57-reports.js`, and the new tests.
- **Targeted pass over the unchanged code** (5,700-line page, server, launcher): every place the page inserts HTML (`innerHTML`), leftover debugging code, date parsing, and the installer/launcher settings path.

The earlier reviews (2026-11-27 and 2026-11-28) cover the unchanged code line by line.

## Follow-up correction (2026-12-07)

The [independent review](INDEPENDENT_REVIEW_2026-12-07.md) reproduced an empty
SQL response using the serializer's actual `Details_Collection` wrapper.
Finding 2 below is **reopened**: v5.64's substring check also matches that
wrapper and does not invoke fallback. [Roadmap item A1](ROADMAP.md#a1--fix-empty-sql-fallback-highest-priority)
tracks the remaining fix. The roadmap also tracks Historic task presence,
assignment evidence, freshness and source-policy gaps; this document is the
original migration review, not the current completion checklist.

## Summary

| # | Severity | Where | Finding | Status |
|---|---|---|---|---|
| 1 | **High** | `install_dashboard.py` `install()` | The installer copied the release's whole `launcher_settings.ini` into the computer's `settings.ini`, freezing that release's defaults | Fixed in 5.64 |
| 2 | Medium | `serve_dashboard.py` `_from_source` | `auto` used an empty database answer instead of falling back | Reopened: actual empty serializer shape bypasses the v5.64 check; roadmap A1 |
| 3 | Low | `launch_app.py` `apply_data_sources` | `PERMIT_DASH_*_SOURCE` was overridden by `settings.ini` in the desktop app | Fixed in 5.64 |
| 4 | Low | `serve_dashboard.py` `_SQL_REPORTS` | A refused Historic read said "the AccelaReporting database"; it reads live Accela data | Fixed in 5.64 |
| 5 | Low | `tools/browser_smoke.cjs` | The stalled-Historic scenario shortened the wrong timeout after Historic got its own | Fixed in 5.63 (found by CI) |
| 6 | Low | `--diagnose --database` | The Site Plan count covered the whole table; capitalisation was lost | Fixed in 5.62 (found on a real PC) |
| 7 | Open | `auto` design | A database answer the **page** rejects does not fall back to the report server | Documented; see below |
| 8 | Open | Recovery help | The recovery text lists report-server causes only | Documented |
| 9 | Nit | `launch_app.read_settings` | The docstring didn't name `historic_source` | Fixed in this commit |

No new escaping problems were found. Every `innerHTML` site that carries report text (badges, banners, filter chips, metrics, the contact panel, the drawer, the task-type and reviewer lists) passes it through `esc()`, and there are no `console.log` or `debugger` statements.

## 1. The installer froze release defaults on each computer (High, fixed)

**Code:**
```python
elif template_update_source(template):
    shutil.copyfile(template, settings)
```

**Effect:**
- Installing from an update package (its `Install` folder names an update folder) copied the whole `launcher_settings.ini`, data-source keys included, into `%LOCALAPPDATA%\PermitDashboard\settings.ini`.
- `read_settings` lets `settings.ini` beat the release's own file, so those values then won out over every later release.
- A computer installed from the 5.63 package would have stayed on `report` for good, and the 5.64 switch to `auto` would never have reached it. The same would happen to any future change of default.

**Fix:**
- `write_settings` now writes only `update_source` and keeps any other keys already in the file (a person's own choice).
- The "no settings yet" branch writes the same minimal file.
- Test: `test_the_installer_never_freezes_release_defaults_on_a_computer`.

**Action for computers already installed from the 5.63 package:**
- Open `%LOCALAPPDATA%\PermitDashboard\settings.ini` and delete the `active_workflow_source` and `historic_source` lines, unless that computer chose them on purpose.
- Only installs made with 5.63's `Install_Dashboard.bat` are affected. Ordinary updates never touch `settings.ini`.

## 2. `auto` used an empty database answer (reopened; roadmap A1)

If the view or query broke so that it returned no rows, `auto` passed the empty answer to the page. Every Building Code, Zoning and Sign list would then show nothing, with a "database" badge, instead of falling back.

**Attempted fix in v5.64:** `_from_source(..., need_rows=True)` looks for the
substring `<Details`. However, `<Details_Collection />` also matches it, so
the actual zero-row serializer output is still accepted. Replace this with
actual-row detection and test the wrapper shape. `database` must still return
exactly what the database said.

Historic is left as it was, because an empty Historic list is possible. Test: `test_auto_treats_an_empty_database_answer_as_a_failure`.

## 3 and 4. Precedence and wording (Low, fixed)

- **Precedence:** `PERMIT_DASH_ACTIVE_SOURCE` / `PERMIT_DASH_HISTORIC_SOURCE` were applied at import, then overwritten by `apply_data_sources` from `settings.ini`. Since 5.64 sets `auto` in the shipped file, the environment variable could never pick `report` in the desktop app. Now the environment variable wins, as `PERMIT_DASH_UPDATE_SOURCE` already does.
- **Wording:** the 403 message for Historic now says "live Accela data for the Historic view".

## 7. Open: the page can reject a database answer that `auto` accepted

`auto` falls back when the server-side read fails or (for Active workflow) returns no rows. It cannot fall back when the page refuses the XML, for example when the Historic layout check fails. That case shows the usual "could not be loaded" banner with Retry and "Load downloaded XML".

**Risk is low:**
- The XML shape is checked by the Windows CI self-test for both reports.
- The columns come from fixed queries that the tests compare with `CONFIG.HISTORIC.NAMED_COLUMNS` and the Active workflow column list.

**If it happens:** set the report to `report` for one computer, or for everyone in `launcher_settings.ini`.

**Possible later fix:** run the same layout checks on the server before accepting a database answer. That would duplicate page logic in Python, so it isn't worth doing unless the problem is ever seen.

## 8. Open: recovery help assumes the report server

The recovery dialog's "Common causes" (VPN, report access, moved report) are report-server causes. On `auto` a database failure falls back silently, so staff only see an error when the report server also fails, and the text is still right. On `database` (set by hand) a database error shows its own "Database: ..." message with what to do, but the help text below it doesn't mention the database. It's cosmetic; worth a line if anyone runs on `database` for long.

## What was checked and found sound

| Area | What was checked |
|---|---|
| SQL is fixed text, SELECT-only | `ACTIVE_WORKFLOW_SQL`, `HISTORIC_SQL` and `DB_PROBES` are in `report_scripts.py`, which imports only `re` and reads no files. Tests reject write statements. `HISTORIC_SQL` creates and drops only its own `#rp`. |
| Credentials | Every connection uses `Integrated Security=SSPI`. No password appears anywhere, and tests assert it. |
| No console windows | Every new PowerShell call passes `creationflags=_NO_WINDOW` (rule 10). |
| Privacy of `--diagnose` | Probes return one number each; Python keeps only lines matching `name=<number>` or `name=!<code>`; no server names or error text appear (tested). |
| XML shape | NULLs are omitted as SSRS does, there's no `Det_` prefix for Active workflow and Historic, and `DashboardSource="database"` is on the root. Checked by real Windows PowerShell in CI for all three reports. |
| Timeouts | Browser deadlines (270 s) cover database plus report on `auto` (240 s) with a 30 s margin, enforced by tests. |
| Environment size | `HISTORIC_SQL` as base64 is about 14,300 characters, under Windows' 32,767 per variable (tested under 30,000). |
| Tests never reach a real database | Endpoint tests mock `fetch_ssrs_xml`/`fetch_historic_xml` or build report-only caches. Database runners are tested with `subprocess.run` mocked; the real-PowerShell tests use self-test mode. |
| Rollback | One computer: a `settings.ini` line. Everyone: `launcher_settings.ini` in the next release. |

## Not verifiable here

- Real database reads through the dashboard: both views loading on a city PC, and matching the report server.
- Linked-server use by an account other than the maintainer's.
- How long the Active workflow view and the Historic batch take at busy times. Measured once by hand at about 1 s for Historic; the Active workflow view isn't timed yet.
