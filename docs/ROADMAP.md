# Roadmap

What is planned for the dashboard and why, after the full review of
2026-11-21 (v5.24). Each item is sized to one pull request. Staff receive
each release through the update folder (`docs/DESKTOP_APP.md`).

**Direction:** more views will be added after Building Code, Zoning, Sign and
Historic. Work that makes a new view cheap and safe comes first; see "Adding
a view" in `AGENTS.md`.

## Done (2026-11-21)

| Item | Version |
|---|---|
| Full code review: long-email copy could paste old text; short Historic reports refused over one odd row; "N of M" counted other views' permits; reports fetched one after the other | 5.24 |
| Keep the last good Historic data when only the Historic refresh fails | 5.25 |
| `Install\Check_Update_Folder.bat` (catches the 5.19 mistake) and `tools/make_update_package.py` | 5.26 |
| `--diagnose` checks the Historic report; server-side report failures named | 5.27 |
| One table defines the views (`REVIEW_TYPES`); Historic code in its own file; server report table (`REPORT_ENDPOINTS`) | 5.28 |
| The report server's own reason shown when a report fails (tested with the real fetch script on the Windows CI runner) | 5.29 |
| Historic metrics count each task under its own reviewer | 5.30 |
| "New version waiting" message when an older copy is still running | 5.31 |

## Done (2026-11-22): display improvements

| Item | Version |
|---|---|
| Row hierarchy, urgency in words and icons (not colour alone), clock start shown, Compact / Comfortable density | 5.38 |
| One-row filter bar; reviewer and district in a Filters area with a count; removable active-filter chips; Clear filters keeps the department | 5.39 |
| Freshness badge per report; one banner scoped to the selected view's report with Refresh, file recovery and help; fixes a hidden main-report failure and duplicate Historic notices | 5.40 |
| Permit detail drawer: non-modal beside the list on wide screens, modal on narrow ones; keyboard and focus; Accela, copy and email from the drawer | 5.41 |
| Phones, tablets, touch targets, filter bar height, contrast fixes | 5.42 |
| Data notes collapsed to a one-line summary; badges, notes and count on one line | 5.44 |
| Full details as a large window over the dimmed dashboard (reviews side by side); row expanders, Clock line and copy-menu note removed | 5.45 |
| Land Use Review: a second section (header switch) built on the Land Use Active Workflow Tasks report | 5.46 |
| Description on the number/address line; Full details title line | 5.47 |
| Land Use read straight from the database while its report is not published | 5.48 |
| Direct-SQL migration, Phase 1: `--diagnose --database` access and freshness check | 5.61 |
| Phase 2: Building Code Review read straight from the database, per computer (`active_workflow_source`) | 5.62 |
| Phase 3: Historic read straight from live Accela data, per computer (`historic_source`) | 5.63 |

### Direct-SQL migration: what is left

Phase 4, the database as the default for everyone with `auto` (the report
server remains the fallback), shipped in 5.64 at the maintainer's request on
2026-12-07, before these checks were done. Still to do, and the way back if
one fails (set the key to `report` in `launcher_settings.ini` and publish):

1. Confirm over a few working days that the Building Code, Zoning, Sign and
   Historic lists match the report server's.
2. Have another staff account pass `--diagnose --database` (access is per
   person; anyone without it falls back to the report server, a little
   slower).
3. Get the database administrator's agreement to the Historic view's use of
   the linked server, or a published view for it (which would replace
   `HISTORIC_SQL` with a plain `SELECT`).

### New views from direct database queries

See `docs/DIRECT_SQL_VIEWS_ROADMAP.md`: groundwork (one table for database
views, measuring each source's freshness), then queues from the workflow
view (ready to issue, trade and agency reviews), turnaround metrics,
inspections and code enforcement. The 2026-12-07 review of the migration
is `docs/CODE_REVIEW_2026-12-07.md`.

## Next

Nothing is scheduled. Everything planned on 2026-11-21 is done (table
above). New work starts from a request: a new view (below), the items that
need someone else, or the optional item.

## When a new view is requested

Follow "Adding a view" in `AGENTS.md`:

- A view built on an existing review (as Sign reuses Zoning) is one entry in
  `REVIEW_TYPES` plus a browser scenario.
- A view with its own review data needs a track (`REVIEW_TRACKS`, model,
  rendering) and usually a report (`REPORT_ENDPOINTS`, a fetch, a parser, a
  merge, a `--diagnose` check); `55-historic.js` is the worked example.
- Ask the report's owner for a report with **named** columns (see below)
  before building: it removes the column-position risk from the start.

## Needs someone else

- **Land Use Review, before staff use it:** publish "Land Use Active Workflow
  Tasks" at `/Prod/Local/Building Inspection/Permits/` on entreports (or tell
  the maintainer its address; `LAND_USE_URL` and `LAND_USE_XML_URL` change
  together); check the provisional status-to-category rules
  (`CONFIG.LAND_USE.STATUS_RULES`) against a real export; agree time limits
  per task if warnings are wanted; supply land use email wording; widen the
  report's 30-day open-date limit once tested (the dashboard needs no change
  for that).

- **Named columns in the Historic report.** The report sends `cell0` to
  `cell24`, so the dashboard reads columns by position and must refuse the
  report if they move. If the report's owner sets a data name on each
  column (for example `RecordID`, `HistoricStatus`), the dashboard can read
  them by name. This is the largest remaining stability risk. The dashboard
  change is small once the report changes.
- **Wording for the two disabled email templates** ("Additional Information
  Needed", "Plans Approved").
- **City-machine checks** still outstanding: the Edge app window and close
  behaviour, no console flash, Accela links, the Outlook draft and paste flow
  for long messages, the live Historic report, and the display checks for
  5.38-5.42 (drawer actions, freshness banner with a real outage, narrow
  window) (`docs/RELEASE_ACCEPTANCE.md`).
- **Repository settings:** automatically delete merged branches; branch
  protection on `main`.

## Optional (only when nothing above is pending)

- **Faster drawing for very large reports.** At about 480 permits it is not
  needed; at several thousand, drawing the first rows and adding the rest on
  demand would be.

## Deliberately not planned

- **Replacing the JavaScript test harness** (BACKLOG #10). It works; no staff
  benefit.
- **A build step or framework.** The single-file, standard-library design is
  what lets staff deploy by copying one folder.

## Daily coordination phases (5.51)

Implemented daily visibility, personal tracking and change observations, and team handoff/workload visibility. See [DAILY_WORK.md](DAILY_WORK.md). Shared writes were explicitly excluded by the user for this release; team facts continue to come from reports. Existing warning thresholds and the Land Use 30-day test window are retained.
