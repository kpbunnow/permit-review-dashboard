## What changed and why

<!-- One or two sentences. Link the issue if there is one. -->

## Checklist

- [ ] If `src/` changed, `python tools/build_dashboard.py` was run and the rebuilt `Permit_Review_Dashboard.html` is committed
- [ ] `python -m unittest discover -s tests` passes (on Python 3.14 or newer)
- [ ] `node tools/check_inline_js.js` and `node --test` pass
- [ ] `python -m pyflakes` (the command in AGENTS.md) reports nothing
- [ ] If DOM or event handling changed, `node tools/browser_smoke.cjs` passes (or the affected areas)
- [ ] If a database source changed, `python tools/source_manifest.py` was run and `docs/SOURCE_MANIFEST.json` is committed
- [ ] If a report URL changed, its pair changed too: `SSRS_URL`/`REPORT_XML_URL`, `HISTORIC_URL`/`HISTORIC_XML_URL`, `LAND_USE_URL`/`LAND_USE_XML_URL` (a test enforces this)
- [ ] If staff will receive the change, `VERSION` was bumped and `CHANGELOG.md` updated
- [ ] A new runtime file is listed in `tools/make_release.py` and `tests/test_release.py`
- [ ] No real report data (XML/CSV exports, contractor contact details) committed
- [ ] `BIND_HOST` is still `127.0.0.1` and `LOCAL_HOSTNAMES` is not widened (shared hosting is a design project; see INSTALL_SERVICE.md)
- [ ] Still standard-library only: no pip packages, no CDN scripts

## How it was tested on Windows

<!-- Tests in CI mock PowerShell. Anything touching the SSRS or database
     fetch, the .bat/.ps1 files, Outlook/Accela links or the clipboard needs a
     manual check on a city machine. Say what you checked, or "not applicable". -->
