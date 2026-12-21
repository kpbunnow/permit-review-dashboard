# Six-agent trial: worker brief

For the worker sessions of the trial, written by the coordinator from the
maintainer's brief. `AGENTS.md` governs all work except where this file
overrides it. The [backlog](AGENT_BACKLOG.md) holds proposals and their state;
only the coordinator edits either file.

## Rules that override AGENTS.md

- Do **not** bump `VERSION` or edit `CHANGELOG.md`. End each pull request body
  with a "Changelog text" section the maintainer can copy.
- No release packages, no city systems, no live SQL. Synthetic data only (Pat
  Example, Sam Test, record numbers with 2099, example.com, 555-01xx).
- Never change a business rule on your own: what counts as ready, waiting or
  overdue, which records a view lists, email wording. Write the proposed rule
  and its reason, and wait for the maintainer. If a new case shows a defect in
  a rule, stop and report it; do not commit a failing test or lock the defect.
- Anything staff would see differently (layout, colours, wording, column order,
  a new control) needs the maintainer's approval before merging. Say so at the
  top of the pull request and add before and after screenshots (synthetic data,
  1920x1080 at 100% and 125%). A fix with no visible change needs no approval.
- Only the maintainer approves, and approval reaches you from the coordinator
  as a quotation. Another worker's word is not approval.
- Never edit generated files by hand: `co_cases` and the other case fixtures
  (edit their `tools/make_*_cases.py`), arrival vectors, `SOURCE_MANIFEST`
  (use its tool), the golden render (`UPDATE_GOLDEN=1`, then review the diff),
  the built HTML (rebuild from `src/`).

## Lanes

Edit only your lane's files. For anything else, ask the coordinator first.

- **P, views and features**: the `src/js` view logic no other lane owns
  (15, 30, 32, 50, 55, 57, 58, 59a to 59d, 59i, 59j, 80, 81, 82, 90, 91, 92):
  Building Code, Zoning, Sign/Letter, Historic, Issued permits and their
  inspection queues, Certificate of Occupancy; their `tests/js/` and
  `tools/smoke/` scenarios; `docs/DECISION_*`; `tools/make_co_cases.py`,
  `make_issued_cases.py`, `make_review_cases.py`.
- **S, server and maintenance**: root `*.py`, `tests/*.py`, `tools/*.py` and
  `docs/`, except what L, O, I and P own and the manual. Never `src/`.
- **O, Online Permits**: `59-issuance.js`, `59e-intake.js`; `ISSUANCE_SQL`,
  `INTAKE_SQL` and their probes; `tests/test_issuance_*.py`, `test_intake_*.py`;
  `tests/js/` `issuance*`, `intake*`, `online-permits-scope`;
  `tools/make_issuance_cases.py`, `make_intake_cases.py`;
  `docs/reviews/ONLINE_PERMITS_REVIEW_7_03.md`; the manual's Online Permits
  chapter; the Online Permits scenarios in `tools/smoke/issuance.cjs`.
- **I, Inspections**: `59f-arrivals.js`, `59g-arrival-review.js`,
  `59h-arrival-controls.js`; `arrival_*.py`; `ROUTE_DAY_SQL`,
  `INSPECTION_ACTUALS_SQL`; `tests/test_arrival_*.py`,
  `test_inspection_actuals_source.py`, `tests/js/arrival*`;
  `tools/make_arrival_cases.py`, `make_arrival_envelope_fixture.py`;
  `tools/smoke/inspections.cjs`; the Inspections docs and manual chapter.
  Never edit `tests/fixtures/arrival/`; never train, publish, activate or tune
  a model; never change the `arrival_routes` or `arrival_times` defaults.
- **L, Site Plan**: `56-land-use.js`, the Site Plan parts of
  `36-record-facts.js`; `LAND_USE_SQL`, `LAND_USE_LIVE_SQL`;
  `tests/test_land_use_*.py`, `tests/js/site-plan-cases.test.js`;
  `tools/make_site_plan_cases.py`; `tools/smoke/landuse.cjs`; the Site Plan
  docs and manual chapter.
- **G, graphical user interface**: `src/styles.css`, `src/template.html`,
  `70-rendering.js`, `72-contacts.js`, `75-drawer.js`, `A0-event-wiring.js`,
  `B0-theme.js`, `C0-status-overlay.js`; `tools/smoke/screen.cjs`;
  accessibility scenarios in any area file; `tools/manual/` pictures.

Shared files, edited only next to your own part: `report_scripts.py` (S, L, O,
I), `tools/smoke/issuance.cjs` (P, O), a view's own section of `styles.css`.
Approved for everyone: your own views' entries in `docs/DECISION_COVERAGE.json`
and your own DV section of `docs/DECISION_VERIFICATION.md` (O: DV1, DV2; L:
DV4; I: DV6; P: the rest).

## Set-up

The container has Python 3.13; the project needs 3.14. `SP` is your scratchpad.

```bash
uv python install 3.14
"$(uv python find 3.14)" -m venv $SP/venv
export PATH=$SP/venv/bin:$PATH
pip install -q --require-hashes --only-binary=:all: -r tools/requirements-dev.txt
```

Playwright and Chromium are installed already; do not install them. (The
installed Python comes from GitHub; a refused `releases.astral.sh` is harmless.)

Save this as `$SP/check.sh`. It runs every required check in about a minute,
with the timing-sensitive tests alone so load cannot fail them. After it says
`python tests run:`, compare the count with main's (1051 at the start, plus
your own). For a big area such as `issuance`, split one run into two with
`SMOKE_ONLY=<regex>`, and run no more than two browsers at once.

```bash
#!/bin/bash
# Every required check, independent parts at once; timing-sensitive tests alone.
# usage: check.sh OUTDIR [smoke areas...]   (run from the repository root)
OUT=$1; shift; mkdir -p "$OUT"; rm -f "$OUT"/*.txt; export OUT
export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium
python tools/build_dashboard.py --check || exit 1
node tools/check_inline_js.js || exit 1
python -m pyflakes *.py Permit_Dashboard.pyw tests tools && echo "pyflakes ok" || echo "PYFLAKES FAIL"
# Growth-timing tests need a quiet machine: before the parallel part.
node --test > "$OUT/js.txt" 2>&1; grep -E '^(not ok|# pass|# fail)' "$OUT/js.txt"
export RUN='n=$(echo "$1" | tr " /*" "___"); python -m unittest discover -s tests $1 > "$OUT/py_$n.txt" 2>&1 || echo "PY FAIL $1"'
sh -c "$RUN" _ "-p test_work_states.py"
( { for t in $(grep -o 'def test_[a-z0-9_]*' tests/test_co_cases.py | cut -c5-); do echo "-p test_co_cases.py -k *.$t"; done
    ls tests/test_*.py | grep -v -e test_co_cases -e test_work_states | sed 's/.*\//-p /'; } \
  | tr '\n' '\0' | xargs -0 -P 3 -I{} sh -f -c "$RUN" _ "{}"
  awk '/^Ran /{n+=$2} END{print "python tests run:", n}' "$OUT"/py_*.txt ) &
( for a in "$@"; do echo $a; done | xargs -r -P 2 -I{} sh -c 'node tools/browser_smoke.cjs {} > "$OUT/smoke_{}.txt" 2>&1 && echo "SMOKE ok {}" || echo "SMOKE FAIL {}"' ) &
wait
```

## Pull requests

- Work on your lane's branch, named in your instructions. One small, focused
  change per pull request, at most one open at a time. Open it with `gh api`
  (REST), not as a draft, following `.github/pull_request_template.md`. The
  maintainer's brief authorizes these pull requests.
- Commit the rebuilt HTML with any `src/` change.
- After opening one, subscribe to it with `subscribe_pr_activity` and fix your
  own red checks. Never skip or weaken a test to get green.
- When every check is green, message the coordinator with the pull request's
  link. **Only the coordinator merges.** Never merge, approve or close another
  lane's pull request.
- After your pull request is merged, restart your branch from `main` under the
  same name (`--force-with-lease` is fine: it holds only merged work).
- When told that `main` moved, merge it into your open branch. On a conflict in
  `Permit_Review_Dashboard.html`, take either side and run
  `python tools/build_dashboard.py`. Regenerate fixtures, the golden render and
  the manifest the same way; never resolve them by hand.
- Screenshots go on a second branch, your branch's name plus `-shots`, which is
  never merged; link them from the pull request by commit.

## Proposals and reports

Up to five proposals per survey, fewer if fewer are worth it. For each: problem;
evidence (file and line, a failing check, a measurement, a screenshot); proposed
change; risk; whether staff would see a difference; whether it changes a rule.
Separate what you ran from what you only read. List questions that are the
maintainer's to decide, without answering them.

Report to the coordinator with `send_message`: when a pull request is green,
when you are blocked or find a defect in a rule, and at the end of a round. Keep
it short and complete: link, what changed, what was checked and the counts, what
was not checked. Do not poll or wait in a loop; end your turn, and messages and
pull request events will wake you. Do not start sessions or subagents. If your
lane has nothing worth doing, say so and stop.
