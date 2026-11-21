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

## Next

1. **Show the report server's real reason when a report fails.** Today the
   header says "(HTTP 500)"; finding "rsProcessingAborted" took a manual test
   in Edge. The PowerShell fetch would read the error page's text on failure
   only (the success path untouched), and the dashboard would show its first
   meaningful line. This touches the fetch, which cannot run outside Windows,
   so it ships with a test that runs on the Windows CI runner against a local
   server returning a 500 page. Size: M.
2. **Historic metrics per task.** The metrics panel credits a permit with both
   tasks open to the reviewer of the more urgent one; the reviewer filter
   already counts both. Make the panel match. Size: S.
3. **"New version waiting" notice.** Opening the shortcut while an older copy
   is still running opens a window onto the old version, with no sign that
   an update is waiting. The launcher can compare versions and say "Close
   all dashboard windows to finish updating to X". Size: M.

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
  for long messages, the live Historic report (`docs/RELEASE_ACCEPTANCE.md`).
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
