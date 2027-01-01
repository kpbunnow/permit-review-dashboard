# Moving to GitHub and Codex

One-time steps to get this project into a GitHub repository, with CI
running, and connected to OpenAI Codex so you can hand it tasks.

## 0. Before you start

- **Check policy.** Confirm with City IT that putting this code in a GitHub
  repository (and giving an AI agent access to it) is allowed. The code has
  no credentials or report data, but it does contain internal hostnames and
  staff first names. If the City has a GitHub organization, use it rather
  than a personal account.
- Install **Git for Windows**: <https://git-scm.com/download/win>.
- Optional but easiest: install the **GitHub CLI** (`gh`) and run
  `gh auth login` once.

## 1. Put the code on GitHub

**Done.** The project was imported into this repository as a single initial
commit; nothing further is needed. To work on it locally:

```bash
git clone https://github.com/<owner>/permit-review-dashboard.git
cd permit-review-dashboard
```

`.gitignore` blocks `*.xml` / `*.csv` so a real report export can't be
committed by accident; keep it that way.

## 2. Check CI

On GitHub open **Actions**. The `CI` workflow runs the Python tests on
Windows and Ubuntu (Python 3.14), checks that the built dashboard HTML
matches `src/`, runs pyflakes, the JS syntax check and the JS tests. A separate
Chromium job exercises synthetic reports. Only a successful push to main
builds the staff zip after both jobs pass. The current default branch also
receives push checks; see RELEASE_ACCEPTANCE.md for branch policy.

## 3. Protect `main` (recommended)

Settings → Branches → add a rule (or ruleset) for `main`:

- Require a pull request before merging.
- Require status checks to pass: select both `Python 3.14 on …` jobs and
  `Browser regressions` (availability depends on the GitHub account plan).

This is what makes it safe to let an agent open PRs: nothing reaches
`main` without passing tests and your review.

## 4. Connect Codex

In Codex (web), connect your GitHub account and grant access to this
repository only. Create an environment for it. Exact menus change over
time; check OpenAI's Codex documentation if these names don't match.

Environment settings that matter:

- **Setup script:**
  ```bash
  python -m pip install --require-hashes --only-binary=:all: -r tools/requirements-dev.txt
  ```
  Python 3 and Node are normally present in the default image. Nothing
  else is needed for unit checks — the runtime is standard-library only.
  For browser checks, install isolated development-only Playwright and
  Chromium as documented in README; allow official package/browser downloads.
- **Internet access for the agent:** not needed. Leave it off.
- **Secrets / environment variables:** none. Do not add Windows or SSRS
  credentials; the sandbox can't reach the city network anyway.

Codex reads `AGENTS.md` at the repository root automatically. That file
tells it the test commands, the hard rules (stdlib only, loopback only,
single HTML file, URL sync, no report data), and what it cannot verify
from a Linux sandbox.

If you use the **Codex CLI** locally on a city machine instead, it reads
the same `AGENTS.md`. Locally it *can* run `Start_Dashboard.bat` and reach
SSRS, so be deliberate about what you approve it to run.

## 5. Giving Codex tasks

Good tasks are specific and testable. Examples:

> Add "Cancelled" as an inactive status that suppresses a review track,
> the same as "Withdrawn". Add a JS test.

> The report now sends contractor phone as `Prof_Phone_Primary` instead of
> `Prof_Phone1`. Accept either spelling. Add a test.

> Add a browser regression for an untested workflow in docs/swarm/BACKLOG.md.

Review every PR. For anything touching the SSRS fetch, `.bat` files,
Outlook links, Accela links or clipboard behaviour, pull the branch onto a
city machine and try it before merging — CI mocks those parts.

## 6. Shipping a change to staff

1. Merge the PR (with `VERSION` bumped in `serve_dashboard.py` and a
   `CHANGELOG.md` entry).
2. Download the `staff-deployment-zip` artifact from that commit's CI run,
   or run `python tools/make_release.py` locally.
3. Distribute as before. HTML-only changes take effect on the next browser
   refresh; `serve_dashboard.py` changes need the black window restarted.
4. Follow docs/RELEASE_ACCEPTANCE.md on a city Windows machine and record
   the result before distribution.

Optionally tag releases (`git tag v<VERSION> && git push --tags`) so you can
always rebuild exactly what staff have.
