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

## Behaviour to confirm (needs a human decision)

5. **Permit whose only review track is inactive shows as "In Line For
   Initial Review".** E.g. a permit whose plan review is "Withdrawn" and has
   no zoning track. `permitCategories` falls back to In Line when no track
   yields a category. Is that intended, or should such permits be hidden or
   shown as "Other"? A characterization test locks current behaviour
   (`tests/js/dashboard.test.js`); change both together.

6. ~~**Python 3.9 is past end-of-life.**~~ Done: staff run 3.14 or newer, so
   the documented minimum and the CI matrix are now 3.14.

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

Do #9 (browser smoke test) first; then splitting these is safe to do.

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

9. **Browser smoke test (optional, dev-only dependency).** A Playwright test
    in CI that serves the page, intercepts `/ssrs.xml` with the fixture, and
    asserts the record count, a filter, and search highlighting. This would
    be the first non-stdlib dependency, so keep it dev-only and decide
    deliberately.

10. **Extract the pure logic for direct testing (larger).** The source is
    now split under `src/js/` (built into one file); this item is about
    replacing the harness's "append an export line" trick. If the test
    harness's "append an export line" trick ever becomes limiting, a cleaner
    seam is to expose a frozen `window.__permitDashInternals` object only
    when a `?test` flag is present. Keep the single-file deployment.
