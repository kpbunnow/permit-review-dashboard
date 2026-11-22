# Dependency and security review

Reviewed 2026-11-22 against main v5.44. This review covers dependency inventory,
public advisories, CI supply-chain controls and the application's trust
boundaries. It is not a penetration test or an inventory of staff PCs.

## Staff runtime

The staff ZIP contains the program, self-contained HTML, Windows launchers,
installer, icon, settings and file manifest. It contains no npm packages,
third-party Python packages, remote fonts/scripts or developer tooling.
Python standard-library imports and browser-native APIs supply the runtime.
Packaging tests enforce the exact release inventory.

| Component | Requirement / maintenance | Where managed |
|---|---|---|
| Python | 3.14 minimum; use the latest patched 3.14 release. On this review date, 3.14.10 is the latest verified 3.14 release and includes security fixes. Do not treat 3.14.0 as adequately patched merely because the app starts. | Staff computer / city IT; not bundled or upgraded by this repository |
| Edge or fallback browser | Keep the managed browser current. The desktop app uses installed Edge, otherwise the registered browser. | Staff computer / city IT |
| Windows PowerShell 5.1 and .NET | Required for the existing integrated-authentication fetch and launchers. Apply supported Windows/.NET updates; do not replace these scripts with PowerShell 7 without compatibility testing. | Staff computer / city IT |
| Windows | Keep the workstation on an IT-supported, patched Windows installation. | City IT |
| SSRS, Accela and Outlook | External city services/applications, not libraries bundled with the dashboard. Their updates and authentication policies are managed separately. | City service owners / city IT |

Official Python release/security notes:
[Python 3.14.10](https://www.python.org/downloads/release/python-31410/).
The repository cannot establish which patch levels are installed on staff PCs.
Use the program's local diagnostics and IT inventory for that verification.

## Development and CI

| Component | Before review | Reviewed update |
|---|---|---|
| Playwright / playwright-core | 1.62.1, no committed transitive lockfile | 1.65.1, private development manifest and integrity lockfile in `tools/browser`; `npm ci --ignore-scripts` |
| Pyflakes | Floating latest install | 4.1.0, exact version plus official wheel/source SHA-256 hashes in `tools/requirements-dev.txt`; binary-only hash-checked installation |
| actions/checkout | v4 mutable major tag | v7.0.1, full commit SHA |
| actions/setup-python | v5 mutable major tag | v7.1.0, full commit SHA |
| actions/setup-node | v4 mutable major tag | v7.1.0, full commit SHA |
| actions/upload-artifact | v4 mutable major tag | v7.0.2, full commit SHA |
| Node test runtime | 22 | Keep supported Node 22 with latest-patch resolution; plan migration before its April 2027 end of support |

The v7 Actions use their own Node 24 action runtime; that is separate from
Node 22 used to run this repository's JavaScript checks. GitHub-hosted runners
supply the required runner support. Python CI still validates the supported
3.14 series and resolves its latest patch. Node 22 is development-only and is
not installed by or included in the staff application.

Actions are pinned to commit SHAs resolved from the official release tags;
version comments retain their human-readable release names. Checkout does not
persist credentials, the workflow token remains contents-read-only, npm's
automatic cache is disabled, and job timeouts bound runaway jobs. Pull requests
run under `pull_request`, not privileged `pull_request_target`. Weekly
Dependabot proposals cover Actions, npm and pip; they still require review and
passing checks. Dependabot execution/alerts depend on repository settings.

Playwright downloads its matching browser explicitly after the locked package
installation. Its browser/OS development dependencies live only on disposable
CI runners. Staff do not need Node, npm, Playwright, Chromium test downloads,
pip packages or Pyflakes.

Official release sources: [Playwright 1.65.1](https://github.com/microsoft/playwright/releases/tag/v1.65.1),
[Pyflakes 4.1.0](https://pypi.org/project/pyflakes/4.1.0/),
[checkout](https://github.com/actions/checkout/releases/tag/v7.0.1),
[setup-python](https://github.com/actions/setup-python/releases/tag/v7.1.0),
[setup-node](https://github.com/actions/setup-node/releases/tag/v7.1.0),
[upload-artifact](https://github.com/actions/upload-artifact/releases/tag/v7.0.2),
[Node support schedule](https://github.com/nodejs/Release#release-schedule).

## Advisory results and practical risks

- `npm audit --prefix tools/browser` returned zero known vulnerabilities for
  the two-package locked development graph on the review date. CI repeats the
  check, including low-severity advisories, before browser tests.
- OSV exact-version queries returned no advisories for Pyflakes 4.1.0,
  Playwright/playwright-core 1.62.1, and Playwright/playwright-core 1.65.1.
  The old Playwright update was maintenance/browser freshness, not evidence
  that a known vulnerability in 1.62.1 had been exploited.
- These are point-in-time public advisory results, not proof that components
  have no undiscovered vulnerabilities. Bundled dependencies inside Actions,
  the installed Python/browser/OS and external city services require their
  own ongoing upstream maintenance.
- **The update share is executable-code trust.** Anyone who can modify its
  releases can change code executed by staff. Staff need read access only;
  restrict publish/write access to trusted administrators, as already required
  in `docs/DESKTOP_APP.md`. The current updater verifies filenames, version and
  completeness and installs atomically, but does not cryptographically
  authenticate a release. Immutable CI pins do not authenticate that share.
  A signed-release design would add protection against a compromised share,
  but requires a managed signing key and trusted verification-key rollout.
- Installed program folders are user-writable by design and run without
  administrator rights. They are not a boundary against malware already
  executing as that same user.
- Keep the server loopback-only with its Host allowlist. It proxies reports
  using the staff member's Windows credentials; do not expose the port to a
  network or add permissive CORS. HTTPS upstream certificate checks remain
  enabled; no certificate-verification bypass was found in the reviewed fetch.

## Repeatable checks

```bash
python -m pip install --require-hashes --only-binary=:all: -r tools/requirements-dev.txt
npm ci --prefix tools/browser --ignore-scripts
npm audit --prefix tools/browser --audit-level=low
tools/browser/node_modules/.bin/playwright install chromium
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
```

Run all normal `AGENTS.md` checks and packaging tests as well. Tests use
synthetic reports and must not contact real SSRS/city endpoints. Review a
Dependency update PR's lockfile/integrity changes and upstream release notes
before merging. The GitHub Actions artifact job verifies the tested main
commit can still build the staff ZIP without developer dependencies.
