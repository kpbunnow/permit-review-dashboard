# Developer guide

Start here to change the dashboard. One page; the details are in the documents it links.

## First five minutes

```bash
python tools/doctor.py        # is this copy ready? Each FAIL names the command to run
python serve_dashboard.py --no-browser
```

Python 3.14 and Node 22. The browser tests also need Playwright ([setup](../README.md#browser-regression-tests-developers-only)).
Nothing here reaches the city network, and no real permit data ever enters the repository.

## How it is assembled

`src/template.html`, `src/styles.css` and `src/js/*.js`, in the order of their names, become the one file
`Permit_Review_Dashboard.html` (`python tools/build_dashboard.py`; never edit the result). `serve_dashboard.py` serves it on
this computer only and fetches the data. A release is that file, the Python modules and the launcher
(`VERSION_FILES` in `tools/make_release.py`). [Architecture](ARCHITECTURE.md) has the why;
[AGENTS.md](../AGENTS.md#where-things-are-in-the-html) has the map of every area.

## Where a change belongs

| You want to change | It belongs in | Never in |
|---|---|---|
| What a source returns | its `SELECT` in `report_scripts.py`, its contract in `serve_dashboard.py`, its values in `tools/data_contracts.py` | the page |
| What counts as ready, waiting, completed or overdue | the track's own module (`src/js/5*.js`), `31-work-states.js` or `36-record-facts.js`, once | a row, a window or an email |
| What the next step is | the rules in `83a-intelligence-rules.js` | the drawing code |
| Which records a view lists, its cards and columns | its `REVIEW_TYPES` entry (`15-review-types.js`) | an `if` on the view's id |
| How a fact looks | `70-rendering.js`, `75-drawer.js`, `styles.css`, by the [presentation standard](PRESENTATION_STANDARD.md) | the module that decides it |
| The words of an email | the [Template Studio](EMAIL_TEMPLATE_STUDIO.md) | the script |

Business rules come from the maintainer. The decisions taken are in [HISTORY](swarm/HISTORY.md); look there before changing one.

## Common work

- **A new view or source:** [ADDING_A_VIEW](ADDING_A_VIEW.md), then the [source recipe](SQL_SOURCE_RECIPE.md). Registering a view
  is enough for it to be compared on every surface; [the coverage matrix](VIEW_COVERAGE.md) shows what is still missing.
- **Shared parts to reuse:** `esc`, `fmtDate`, `statusPillHtml`, `taskOwner`, `recordClock`, `permitNumberHtml`, `issuanceMoney`,
  `listCopyTable`. `tools/safeguards.py` reports a second copy of a function.
- **Synthetic data:** `tests/fixtures/*_cases.json` are decisions written by hand; `tools/make_*_cases.py` writes their answers.
  Never edit a generated file. `tests/js/view-worlds.js` builds every view from them.

## Checking a change

| You changed | Run while working |
|---|---|
| Anything in `src/` | `python tools/build_dashboard.py`, then `node --test` with the test file of that area |
| A decision | the cases of that area: [DECISION_VERIFICATION](DECISION_VERIFICATION.md) |
| A query | `python tools/sql_dev.py audit`, `python -m unittest tests.test_data_contracts` |
| What staff see or click | `node tools/browser_smoke.cjs` with the area's name |
| Loading or drawing | [PERFORMANCE](PERFORMANCE.md) |
| A tool or document | `python tools/doctor.py` |

GitHub runs everything on the final commit; repeating all of it locally adds nothing. The full list is in
[AGENTS.md](../AGENTS.md#commands).

## When something fails

- **Read the first failure only**, then run that one test. `SMOKE_ONLY=<part of a name>` runs one browser scenario.
- **A golden or coverage file differs:** the change shows on screen or in a document. If that was meant, regenerate and read the difference.
- **It passes here and fails on GitHub:** Windows and Edge run there too. Look for a path, a time zone or a wait on a clock.
- **Staff report a problem:** the **Report a problem** email carries the version, the sources and the last steps. Repeat it with
  synthetic records, find the decision it breaks, add the case, then correct the code.
- **Two versions behave differently:** `node tools/compare_releases.cjs OLD.html NEW.html`.

## Preparing a release

A merge is not a release. Only the maintainer asks for a staff package, and only reports from staff computers say that one is
in use: [release status](swarm/BACKLOG.md#release-status). The steps are in [the coordinator's rules](swarm/COORDINATOR.md) and
[DESKTOP_APP](DESKTOP_APP.md).
