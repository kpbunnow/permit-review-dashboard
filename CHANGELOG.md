# Changelog

Version numbers match `VERSION` in `serve_dashboard.py` (visible at
`http://localhost:8765/version`).

## 5.3

- Server: when it refuses a connection because it is busy, it now reads and
  discards the request before closing, so Windows no longer resets the
  connection and the browser reliably sees the "server is busy" message.
- Documented minimum Python is now 3.14 (README, INSTALL_SERVICE, AGENTS);
  CI tests 3.14 on Windows and Ubuntu 24.04.

## Unreleased

Repository and tooling only; no change to what staff run.

- Moved to Git/GitHub. Added `AGENTS.md` (Codex/agent instructions),
  `README.md`, `docs/ARCHITECTURE.md`, `docs/GITHUB_AND_CODEX_SETUP.md`,
  `docs/BACKLOG.md`.
- Added tests: Python `unittest` suite for the server (fetch parsing, cache,
  routing, concurrency cap, loopback binding) and cross-file invariants
  (SSRS URL sync, offline-only, CRLF batch files); Node tests for the
  dashboard's pure functions via a headless harness.
- Added GitHub Actions CI (Windows + Ubuntu; originally Python 3.9 and 3.12, now 3.14) and a
  release-zip artifact.
- `.bat` files converted to CRLF line endings and pinned by `.gitattributes`.
- Archived the v2 static-generator manual under `docs/archive/`.

## 5.2

Baseline imported into the repository. Local server on `127.0.0.1:8765`
proxying the SSRS XML render via PowerShell; single-file dashboard with
manual XML-drop fallback.
