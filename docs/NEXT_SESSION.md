# Next workstation session

Use the new no-Git developer kit. **No staff installation is needed to start.**
[ROADMAP](https://github.com/kpbunnow/permit-review-dashboard/blob/main/docs/ROADMAP.md) owns status; the [S1 intake](SQL_INTAKE_S1_ISSUED_SUMMARY.md)
preserves the maintainer's completed source acceptance and written X1 decision.
Report one item at a time: version/commit, Pass/Fail/Blocked and safe findings.

## 1. Offline kit check

Extract SQL_Verification_v6.18.zip into a new development folder outside the
installed app. Open PowerShell there and run:

```powershell
python tools/sql_dev.py check issued
```

Pass: version 6.18, ok true, sql_executed false, a query hash. This proves the
kit works, not SQL access. Return only that outcome before proceeding.

## 2. Prepare and check the latest candidate

```powershell
python tools/sql_dev.py prepare --ref main
python tools/sql_dev.py check issued
python tools/sql_dev.py check issued --live --output issued-check.json
```

A supplied fix branch/full commit can replace main. Preparation contacts only
GitHub, pins four source files and leaves the installed app untouched. The last
command alone executes SQL, with existing Windows sign-in. Return its small JSON
report, not rows or raw errors. Detailed procedure and GitHub-policy fallback:
[SQL_DEVELOPMENT_LOOP](SQL_DEVELOPMENT_LOOP.md).

## 3. Live Site Plan verification

```powershell
python tools/sql_dev.py check land_use_live
python tools/sql_dev.py compare-site-plan --live --against copy --output site-plan-compare.json
```

The first command is structural preflight only; a legacy report check is labelled
XML shape only. The comparison executes both fixed queries on the reporting copy
and checks keyed mapping. Follow with --against live when appropriate; live/copy
freshness differences are expected and are not mapping proof. Confirm the actual
view's live badge and compare an LM parent/child example with Accela. Keep the
approved 30-day record-open window and strict readiness rule.

## 4. Preview the view delta without installation

```powershell
python tools/sql_dev.py serve --live --port 8876
```

Open the printed loopback address manually. Verify Issued-only startup, distinct
count guidance, applicability-aware Full details and record metrics. This test
origin has separate preferences/personal tracking. The staff app remains on
8765. Stop the preview with Ctrl+C before the next preparation; a busy port is
refused rather than reusing an older candidate.

<a id="focused-correction-retest"></a>

## Remaining acceptance and development

- S1 remains a trial: another intended staff account and DBA confirmation of
  the completed Issued task date remain unverified. Its own-account v6.13
  source acceptance is recorded; do not repeat the obsolete date-field search.
- All 244,135 active Assignments tasks must remain available, as the maintainer
  decided. Collect safe query/parse/render timing; PERF1 will improve delivery
  without dropping old workflows or merely increasing the timeout.
- N1 SA17/targeted SA09 and prior ready/hold/prerequisite missing cases retain
  their separate outcomes. Old issuance exports missing schema-3 type/stage
  fields require re-export. Apply the narrow labelled approval-owner rule.
- Accela navigation #124 is unresolved/skipped; copy-number/manual search is
  the interim recovery. All My work & team staff checks remain deferred.
- X1 is a written risk acceptance, not pending proof of encryption. Revisit it
  if more sensitive data/audiences are added; do not silently claim encryption.

Package a staff version once the developer query/view loop and required CI
pass, then record targeted staff acceptance. Do not commit or send real permit
rows, staff names, credentials, raw driver errors or full Accela deep links.
