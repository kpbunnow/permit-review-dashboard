# Original S1 SQL-source verification worksheet

S1 items 1–6 now have [dated intake/results](../SQL_INTAKE_S1_ISSUED_SUMMARY.md).
For the current no-Git loop use [NEXT_SESSION](../NEXT_SESSION.md) and
[SQL_DEVELOPMENT_LOOP](../SQL_DEVELOPMENT_LOOP.md); do not restart completed intake.
The procedure below is retained as the original acceptance worksheet.

This is a manual city-workstation session, separate from dashboard GUI
acceptance. **Nothing in this document has been run against city services by
this review.** Execute one item, report its sanitized outcome, then continue.
Full criteria: [first-dataset checklist](../SQL_FIRST_DATASET_CHECKLIST.md).
Use the [intake template](../SQL_SOURCE_INTAKE_TEMPLATE.md) for verified facts.
Some reference-document links require the full repository checkout; the small
verification kit contains only the selected worksheets and discovery tool.

## 1. Confirm the developer kit, with no SQL call

**Objective:** prove the correct developer tool can run before checking access.
Extract `SQL_Verification_v6.09.zip` into a separate local folder, not the
installed dashboard or its data directory. Or use current reviewed main in a
local developer checkout. In that folder open a normal PowerShell window:

```powershell
python --version
python tools/sql_discovery.py --help
python tools/sql_discovery.py search SYNTHETIC --fixture tests/fixtures/sql_metadata.json
```

**Pass:** Python is 3.14+; the tool lists search/columns/keys/refs/dictionary/
validate; fixture search returns synthetic table metadata. This step does not
contact SQL, grant access or verify issued fields. Report version and Pass/Fail
only. No administrator rights or credentials in files are needed.

## 2. Recheck the existing source route intentionally

**Objective:** establish that the corrected known-source query executes through
existing Windows integrated credentials. On the city network/VPN and only
under an authorized account, choose to run:

```powershell
python tools/sql_discovery.py validate tasks --live
```

**Pass:** validation succeeds with counts, bytes and timing within the existing
budget. Compare its population with the dashboard separately. This executes the
existing registered Assignments query; it does not verify new-table access,
remote identity, every task's meaning or X1 encryption. A timeout or no-permission
category is a failure to investigate, not a reason to change connection targets.

The existing `python serve_dashboard.py --diagnose --database` is optional
with the installed app running. It may contact configured SSRS as well as SQL.
`--skip-ssrs` also skips database probes; it is not a SQL-only diagnostic.
Do not run either live command in automated checks.

## 3. Find the issued-record metadata

**Objective:** discover actual schemas without guessing issued-date columns.
With the DBA's confirmation that the existing linked route owns the data:

```powershell
python tools/sql_discovery.py search B1PERMIT --live --linked
```

**Pass:** report that matching schema/table metadata is visible, or the safe
failure category. `B1PERMIT` is known from existing queries, not a confirmed
issued-date mapping. Empty metadata can mean insufficient catalog visibility.
Omit `--linked` only when the DBA confirms the local reporting catalog is the
intended source; do not confuse a reporting copy with live Accela data.

## 4. Inspect one confirmed object at a time

**Objective:** verify field types, keys and relationships. Use schema and table
names actually returned by item 3 or supplied by the source owner; replace the
placeholders before executing:

```powershell
python tools/sql_discovery.py columns VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
python tools/sql_discovery.py keys VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
python tools/sql_discovery.py refs VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
python tools/sql_discovery.py dictionary VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
```

**Pass:** an approved local intake records types/nullability and verified
key/join candidates. Meanings stay **Unknown** until the source owner confirms
agency, public/internal key, record type, authoritative issued date/status,
address relationship, corrections/reissuance, timezone and freshness.
Catalog visibility is not row-read permission. No catalog foreign key is not
proof that no relationship exists. No permit rows are printed by this tool.

## 5. Resolve the first-view scope

**Objective:** agree the production question before writing its fixed query.
The maintainer must choose open-issued only versus also closed records,
record families and excluded void/cancelled statuses, issued-date range and
minimum useful columns. The DBA/source owner must confirm field meaning,
row permissions under intended roles/remote identity, one row per permit,
join cardinality, query cost and the X1 trusted-certificate decision.

**Pass:** sanitized dated decisions fill the intake; unresolved fields remain
Unknown. An active Permit Issuance task proves a readiness stage, not issuance.
The Site Plan 30-day test window does not apply to S1. Do not add inspection,
expiration or new lifecycle policies as a shortcut.

## 6. Build, then conduct separate source acceptance

Only after verified mappings/scope, implement the fixed bounded query, count
probe, typed parameters, source contract/manifest and shared record adapter.
Follow [SQL_SOURCE_RECIPE](../SQL_SOURCE_RECIPE.md); use synthetic fixtures and
required CI before merge. Start with a narrow complete summary or explicitly
qualified partial coverage, never page-one counts presented as all workload.

Then run the registered source's `validate --live` manually and compare the
same scope's independent distinct counts, joins and at least ten varied cases
with Accela under intended accounts. Include zero-review permits, boundary
dates, corrected/NULL dates and relevant excluded statuses/types. Record real
query cost/freshness and second-account access. Staff trial/promotion needs a
dated source-specific acceptance record; Q1–Q6 software proof is not that record.

**Report format:** item number, date, tested version, role category (no names),
Pass/Fail/Blocked, counts/time where relevant, and a short sanitized finding.
Keep real examples, metadata needing restricted handling, names, credentials,
local paths and raw errors in the approved local location. Existing acceptance,
N1 trial and X1 remain separate gates.
