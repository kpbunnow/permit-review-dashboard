# Backlog

Found while packaging v5.2 for GitHub. Roughly ordered: quick doc fixes
first, then behaviour questions that need a human decision, then larger work.
Each is sized to be a single Codex task / PR.

## Documentation and comment drift

1. ~~**Missing files referenced in code comments.**~~ Done in v5.4. (Original description follows.) The HTML refers to
   `MAINTAINER_GUIDE.md` (Accela permissions) and `Accela_Link_Test.html`
   (diagnosing per-user Accela module access). Neither is in the project.
   Either add them to the repo or rewrite the comments to stand alone.

2. ~~**Contradictory Accela comment.**~~ Done in v5.4. (Original description follows.) The top of `CONFIG.ACCELA` says V360 is
   "the DEFAULT, and the one that works for staff generally", but `MODE` is
   `"classic"` and the comment directly above it explains that V360 can't be
   deep-linked. Rewrite the top comment to match.

3. ~~**Duplicated comment**~~ Done in v5.4. (Original description follows.) in `CONFIG`: the "Age chip thresholds, in BUSINESS
   days…" paragraph appears twice in a row above `AGE_THRESHOLDS`. Keep the
   second (more complete) one.

4. ~~**Stale v2 references.**~~ Done in v5.4. (Original description follows.) Comments say "ported from
   permit_dashboard/config.py" and "direct port of permit_dashboard/model.py".
   That code isn't in this repo. Reword to "originally ported from the v2
   Python generator (see docs/archive/)".

## Resolved behavior

5. ~~**Inactive-only permits counted as In Line.**~~ Resolved in 5.11:
   inactive-only permits are excluded from active lists, summary counts and
   metrics, including Sign Review. The data-health note reports their count.
   Tests cover the model rule and browser behavior.

6. ~~**Python 3.9 is past end-of-life.**~~ Done: staff run 3.14 or newer, so
   the documented minimum and the CI matrix are now 3.14.

## Bug hunt 2026-11-08: decisions

Fixed in 5.15: balance parsing, phone extensions and unusable numbers, the health-line label for permits without status columns, 320px/phone layout, unbroken addresses, and a safe speed-up for filtering. Not changed, on purpose:

- **Negative balances are hidden.** The pill is a balance DUE; a credit shown there would also feed the email templates' "balance" wording. If staff want credits visible, that needs its own design (a separate "credit" pill, not a negative amount in the due slot).
- **Email validator is not tightened to reject `?`, `&`, `=`.** Those are legal in the local part of a real address, and `mailtoHref` percent-encodes every address, which is what makes an injected `?bcc=...` inert (a unit test pins it). Rejecting them would drop real addresses to defend against something already neutralised. Unusable addresses are already shown struck through with a tooltip.
- **An unparseable intake date still shows the report's raw text** (`Intake: 2026-13-45T00:00:00`). That is deliberate: it lets a human see the bad value in the data, and a date the page cannot parse but a person can read ("March 5, 2026") stays visible. The age correctly shows nothing.
- **10,000-row reports** are still slow to re-lay-out (about a second per 3,000 rows when many rows become visible again). Real fix: show the first N rows with "show more", or virtualise the list. That changes how staff use the page, so it needs a decision; the realistic report size is the deciding fact.

## Refactoring left deliberately alone

Measured in 5.7: of 124 dashboard functions, four exceed 100 lines.
`renderOneRecord` and `renderMetrics` were split because they build strings
and could be proven unchanged by tests in Node. The other long ones are
mostly DOM wiring, which Node cannot see, so changing them without a browser
test would be guesswork:

- `wireRecordHandlers` (`A0-event-wiring.js`, ~140 lines): delegated click
  handlers for the record list.
- `init` (`D0-init.js`, ~100 lines): startup wiring.
- `updateHeaderDates`, `apply` (`80-filtering.js`, ~75-80 lines each).

Browser coverage (#9) is now in place. Further function splitting is optional;
keep it separate from behavior changes and retain the coverage.

## Improvements

7. ~~**Show the version in the dashboard.**~~ Done in v5.4. (Original description follows.) The page has no version string;
   staff have to visit `/version`. Have `init()` fetch `/version` and show it
   in the header or help panel (fail silently when opened as a file).

8. ~~**XML fixture test.**~~ Done: `tests/fixtures/sample_report.xml`,
   `tests/js/parse.test.js`, and a DOMParser stand-in in the harness.
   (Original description follows.) Add a small synthetic SSRS XML file under
   `tests/fixtures/` (fake addresses, `example.com` emails, `555-01xx`
   phones) and test the full `parseReportXml` → `permitCategories` path,
   including its error messages (empty, HTML login page, malformed XML, no
   `<Details>`). Node has no `DOMParser`, so either add a minimal shim in
   `tests/js/harness.js` that handles SSRS's flat `<Details attr=…/>`
   structure, or add an optional browser test (below).

9. ~~**Browser smoke test.**~~ Done: development-only Playwright checks
   loading, review types, filters, saved preferences, refresh, search,
   metrics, file fallback, load races, stale recovery, empty/schema cases,
   render rollback, keyboard access and support-summary privacy in CI.
   See README and `tools/browser_smoke.cjs`.

10. **Extract the pure logic for direct testing (larger).** The source is
    now split under `src/js/` (built into one file); this item is about
    replacing the harness's "append an export line" trick. If the test
    harness's "append an export line" trick ever becomes limiting, a cleaner
    seam is to expose a frozen `window.__permitDashInternals` object only
    when a `?test` flag is present. Keep the single-file deployment.

11. **Launcher handoff follow-up.** v6.18 stops reopening an older server
    on each shortcut retry, so it no longer resets that server's idle clock.
    Same-version reuse and the 600-second idle grace are retained. City Edge
    handoff/restart acceptance remains pending. Shorter idle limits need
    minimized/background-timer evidence before tuning. Original finding: Found testing 6.03 over 5.93, 2026-12-09: staff saw "The
    dashboard is already open, running version 5.93 ... Version 6.03 has been
    installed" again and again after closing every window. Cause: when Edge
    hands the window to an Edge that is already running, the launcher cannot
    watch the window, so the old server waits for the page heartbeat to go
    quiet for `HANDOFF_IDLE_SECONDS` (600 s) before stopping. And in
    `run_app` (`launch_app.py`), a second shortcut click opens a window onto
    the running server *before* showing the message, so that window pings
    the old server and restarts its 10-minute clock: the update can never
    take over while the user keeps retrying. Fix:
    - When `running_version` differs from `sd.VERSION`, show the message
      without opening a window onto the old copy, and say how long to wait.
    - Shorten the hand-off idle limit (keep it long enough for a minimised
      window whose timers the browser slows).
    - Update `test_an_older_copy_still_running_is_explained_after_the_window_opens`
      in `tests/test_desktop_app.py`, which locks in "window, then message".
    - Can only be fully verified on a city Windows machine with Edge.
    Workaround until then: close every window and wait 11 minutes without
    clicking the shortcut, or end `pythonw.exe` in Task Manager. If it still
    returns, check for a `Start_Dashboard.bat` console or a Task Scheduler job
    running `Run_Service.bat`.
