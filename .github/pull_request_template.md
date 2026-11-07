## What changed and why

<!-- One or two sentences. Link the issue if there is one. -->

## Checklist

- [ ] If `src/` changed, `python tools/build_dashboard.py` was run and the rebuilt `Permit_Review_Dashboard.html` is committed
- [ ] `python -m unittest discover -s tests` passes
- [ ] `node tools/check_inline_js.js` and `node --test tests/js/dashboard.test.js tests/js/parse.test.js` pass
- [ ] If `SSRS_URL` changed, `REPORT_XML_URL` in the HTML changed to match (a test enforces this)
- [ ] If `serve_dashboard.py` changed, `VERSION` was bumped and `CHANGELOG.md` updated
- [ ] No real report data (XML/CSV exports, contractor contact details) committed
- [ ] `BIND_HOST` is still `127.0.0.1` (or this PR includes the auth design described in INSTALL_SERVICE.md)
- [ ] Still standard-library only: no pip packages, no CDN scripts

## How it was tested on Windows

<!-- Tests in CI mock PowerShell. Anything touching the SSRS fetch, the
     .bat files, or Outlook/Accela links needs a manual check on a city
     machine. Say what you checked, or "not applicable". -->
