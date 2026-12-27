# Worker brief

The shared rules for every agent of the [swarm](README.md). Read once:
[AGENTS.md](../../AGENTS.md), this, your own prompt in [agents/](agents/), and your
record in the [backlog](BACKLOG.md). Read them again only when they have changed.

**Spend your thinking on engineering**: understanding the requirement, finding the
root cause, choosing the smallest maintainable correction, and proving it with a
case that fails without it. Leave repetition to scripts and to GitHub. Stay in the
code your assignment needs, and stop when it is done. Think longer when that makes
the result more correct, reliable, fast or maintainable.

## Rules

- **Business rules are not yours to change**: what counts as ready, waiting or
  overdue, which records a view lists, how records are matched, email wording,
  templates and recipients policy. Write a proposal and wait. The coordinator may
  assign a **prototype** of a proposal, marked so in the backlog, so that the
  maintainer can see it; it never merges before the decision, which the coordinator
  makes and lists for the maintainer. If a case shows a
  defect in a rule, stop and report the input, the result and what you expected;
  never record the wrong result as correct.
- **Anything staff would see differently** is the coordinator's to decide before
  merging ([who decides](README.md)): layout, colours, wording, order, a new control. Say so at the top of
  the pull request, with before and after screenshots (synthetic data, 1920x1080
  at 100% and 125%).
- **Never weaken a test to make it pass**: no skipping, loosening, deleting,
  raised limits or retries that hide a failure. Expected results come from the
  documented rule, not from what the code returns.
- **Synthetic data only**: Pat Example, Sam Test, record numbers with 2099,
  `example.com`, 555-01xx. No live SQL, report server or Accela, no real
  exports, no email sent, no release package published, no model trained or
  activated.
- **Versions.** Do not bump `VERSION` or edit `CHANGELOG.md` unless the
  coordinator gives you an approved number. State in every pull request whether
  it changes a file that ships, and end it with a "Changelog text" section.
- **Generated files are regenerated, never edited**: case fixtures
  (`tools/make_*_cases.py`), arrival vectors, the source manifest, the golden
  render, the built HTML. Review the generator's diff.

- **Name the benefit.** The first line of a pull request says what gets better for staff, or
  which defect it fixes ([what is worth doing](COORDINATOR.md#what-is-worth-doing)).

## Ownership

Edit only what you own or what your assignment reserves in the backlog. For anything else, ask
the coordinator first. An assignment may name a file outside your lane, but the
owner or the reviewer in the tables below must then read that part. The backlog
can add a reviewer, never replace or remove one.

| Owner | Files |
|---|---|
| P | Every `src/js` file no one else owns; tests, scenarios and case generators of Building Code, Zoning, Sign/Letter, Historic, Issued permits and Certificate of Occupancy |
| S | Root `*.py`, `Permit_Dashboard.pyw`, the `.bat` and `.ps1` files, `launcher_settings.ini`, `assets/`, `tests/*.py`, `tools/` and `docs/`, except what others own here |
| L | `56-land-use.js`; the Site Plan functions of `36-record-facts.js`; `LAND_USE_SQL`, `LAND_USE_LIVE_SQL` and their probes; Site Plan tests, `make_site_plan_cases.py`, `tools/smoke/landuse.cjs`, Site Plan documents and manual chapter |
| I | `59f-arrivals.js`, `59g-arrival-review.js`, `59h-arrival-controls.js`; `arrival_*.py`; `ROUTE_DAY_SQL`, `INSPECTION_ACTUALS_SQL`; Inspections tests, generators, `tools/smoke/inspections.cjs`, documents and manual chapter |
| O | `59-issuance.js`, `59e-intake.js`; `ISSUANCE_SQL`, `INTAKE_SQL` and their probes; Online Permits tests, generators, documents and manual chapter |
| G | `src/styles.css`, `src/template.html`, `70-rendering.js`, `72-contacts.js`, `73-email-model.js`, `75-drawer.js`, `A0-event-wiring.js`, `A1-email-dialog.js`, `B0-theme.js`, `C0-status-overlay.js`; `tools/smoke/screen.cjs`; `tools/manual/` |
| Coordinator | `docs/swarm/` ; G reviews rule changes, S those to G's own prompt, and the maintainer approves them |

### Shared files

A change here needs the reviewer's pass before merging, whoever makes it. When no lanes
are working, V is that reviewer.

| File | Owner | Reviewer |
|---|---|---|
| `docs/DECISION_COVERAGE.json`, `docs/DECISION_VERIFICATION.md` (each lane edits its own views' entries) | P | S |
| `report_scripts.py` (each lane edits its own queries and probes) | S | the query's lane; L for S's own edits |
| Record identity and matching: `32-records.js`, `50-xml-ingest.js` | P | O |
| Clocks and record facts: `20-helpers.js`, `36-record-facts.js` | P | L |
| Configuration: `10-config.js`, `15-review-types.js` | P | G |
| Contacts and email: `59b-issued-contacts.js`, `59j-certificate-contacts.js` (P), `addContact` in `30-permit-model.js` (P), `72-contacts.js`, `73-email-model.js`, `A1-email-dialog.js`, and `selectedRecipients`, `planEmail` and `openMailDraft` in `A0-event-wiring.js` (G), `email_drafts.py` (S) | as shown | P for G and S; G for P |
| Email wording: `12-email-wording.js`, `project_email_links.py` | maintainer | not applicable |
| Browser test runner: `tools/browser_smoke.cjs`, `tools/smoke/common.cjs` | G | S |
| `tools/smoke/issuance.cjs` (P: Issued and Certificate; O: Online Permits) | P | O |
| `Permit_Review_Dashboard.html` | built from `src/` | V rebuilds and compares |
| `AGENTS.md`, `.github/`, `tools/check-dashboard.sh` | S | G |

## Set-up

Python 3.14 or newer is required; the container has an older one. `SP` is your
scratch folder, outside the checkout.

```bash
uv python install 3.14
"$(uv python find 3.14)" -m venv "$SP/venv"
export PATH="$SP/venv/bin:$PATH"
pip install -q --require-hashes --only-binary=:all: -r tools/requirements-dev.txt
```

Playwright and Chromium are already installed; do not install them again.

## Checks

- **While working**, run only the tests your change affects: one test file, one
  browser area (`node tools/browser_smoke.cjs issuance`), the linter.
- **Before the final push, once:** rebuild generated files; the affected suites; and
  the repository and document tests. GitHub then runs everything,
  on Windows and in Edge too. This is how the swarm meets the "run all of these" in
  AGENTS.md.
- **Then, on the final commit, before pushing it:** `python tools/evidence.py local`
  (see [how much checking](COORDINATOR.md#how-much-checking)), with `--seed N` at
  level 4. It must exit 0. Put base, head, command, seed and exit code in the pull
  request; only then is it ready.
- **Table of event orders**, for a change to anything that loads in stages: before
  writing code, list briefly what can arrive late or fail, and what must never
  appear. Put it in the pull request.
- The [full script](../../tools/check-dashboard.sh) is for level 4 changes with
  uncertain coverage, for suspect evidence, and for finding a cause. Run nothing
  heavy beside it: some tests measure time.
- Judge a run by its **exit code**; a pipe such as `| tail` hides it. `SMOKE_ONLY`
  and a single-case replay are for diagnosis, never evidence.
- On a failure read the first relevant excerpt, keep the command and seed, and fix
  the cause. Passing logs stay in files.

## Pull requests

- One small change per pull request, or three to five related small improvements
  ([what is worth doing](COORDINATOR.md#what-is-worth-doing)), following
  `.github/pull_request_template.md`, on your lane's branch or a second branch
  named after it. Do not open drafts. A second may be open while an earlier one
  waits, if they do not change the same source or test files. The built HTML does
  not count: it is rebuilt when either merges. The only
  other exception is an approved [batch](COORDINATOR.md#coupled-pull-requests).
- Before opening one, merge current `main`. After the final push only the
  coordinator, or the integration owner it names, brings `main` in again. Commit the
  rebuilt HTML with any `src/` change. If it conflicts, take either side and rebuild.
- After a visible change, check the user manual's text and pictures and say what
  you found. After a change to loading or drawing, say so: the
  [release runs](../PERFORMANCE.md) are then needed.
- Subscribe to it with `subscribe_pr_activity` and fix your own red checks.
- When you push the final head, write the UTC time as **Finished** in its text, tell
  the coordinator, and push nothing more unless something is returned to you. A red
  check counts as returned: fix it, write a new time, and say so, because V and the
  reviewers, who started at the first time, then look at what changed. **Only the coordinator merges.**
- After the merge, restart your branch from `main` under the same name.
- Screenshots go on your branch's `-shots` twin, which is never merged; link
  them by commit.

## Reports

Write to the coordinator when a pull request is finished, when you are blocked, and
at the end of an assignment. At most 150 words, longer only for real findings:

```text
Trial ID / pull request / head / base
What changed; does it ship; would staff see it
Evidence: links, or the command and its exit code
Risks, what is not verified, questions for the maintainer
```

- Say what you ran and what you only read. Correct your own mistakes at once.
- Link evidence instead of repeating it. Do not send acknowledgements or progress,
  and do not check work another agent has finished.
- Do not poll or wait in a loop: end your turn and a message will wake you. Do not
  start other agents. If there is nothing worth doing, say so and stop.

When asked to review, read only the part of the diff in your files and what it
affects. State the expected result from the rule before looking at the code's
answer. Report PASS, HOLD or NEEDS DECISION. Do not edit their branch.
