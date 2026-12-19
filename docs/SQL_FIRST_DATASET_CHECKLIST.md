# First real SQL dataset: issued-permit summary (S1)

The maintainer selected **issued-permit summary** as the first dataset after
the Q1–Q6 review. This is an itemized operator/build checklist, not an acceptance
record. Current status belongs to [ROADMAP](ROADMAP.md#authoritative-status-register).
Use the [source recipe](SQL_SOURCE_RECIPE.md) and copy the
[intake template](SQL_SOURCE_INTAKE_TEMPLATE.md) for verified mappings.

## 1. Confirm the first view's question and scope

**Owner:** maintainer and staff. **Output:** an agreed population and field list.

- [ ] Decide whether to list only currently open issued permits, or also closed
  issued permits. Specify included record types, agency, void/cancelled and
  withdrawn treatment. Do not assume an open application is an issued permit.
- [ ] Choose the initial issued-date range and whether staff need a date filter.
  The Site Plan one-year SQL window does not apply to this dataset.
- [ ] Agree the smallest useful columns: public number, verified internal key,
  type, current status, authoritative issued date, address if available.
  Identify fields that may legitimately be missing.
- [ ] State what the view proves: a permit was issued. It does not establish
  required inspections, an inspection schedule or expiration.
- [ ] Record what an empty result means for this exact population/date range.

**Pass:** staff can describe who belongs in the list and its date boundaries.
Unresolved choices block the dependent production query, not synthetic testing.

## 2. Verify the existing connection on a city workstation

**Owner:** authorized developer/DBA. **Output:** sanitized access/diagnostic results.

- [ ] Use a developer checkout of current main on Windows with Python 3.14+
  and Windows PowerShell 5.1. Developer tools are deliberately absent from the
  normal staff deployment zip. Use the city network/VPN and existing Windows
  sign-in; do not add credentials or run as administrator.
- [ ] Check the configured connection in `serve_dashboard.py`:
  `LAND_USE_SQL_SERVER`, `LAND_USE_SQL_DATABASE` and
  `_land_use_connection_string()`. The existing route connects to the reporting
  database; live queries use the registered linked-server route. Do not change
  connection targets to troubleshoot missing tables without DBA guidance.
- [ ] Run the existing database diagnostics locally:

  ```powershell
  python serve_dashboard.py --diagnose --database
  ```

  This intentionally contacts configured city sources and may check SSRS too;
  run it on the authorized workstation, never in automated tests. It confirms
  existing probes only, not permission for every future table.
- [ ] Confirm which route owns the issued data: `--linked` discovers through
  the existing live linked route; omitting it checks the configured local
  reporting catalog. Do not treat a reporting copy as live data.
- [ ] Check intended-role row access and remote identity with the DBA, including
  a second staff account. A working maintainer account is insufficient.
- [ ] Record X1's trusted-certificate/encryption decision separately. Current
  connection policy is unchanged; do not add `TrustServerCertificate=True`
  or claim transport encryption was verified by the software tests.

**Pass:** the intended connection route/roles are documented and can read the
required objects. Keep dates/version/role categories and Pass/Fail/Blocked;
omit credentials, login names, machine names and raw driver errors.

## 3. Discover metadata and verify field meanings

**Owner:** developer plus source owner/DBA. **Output:** completed intake/dictionary.

These commands are **manual city-workstation actions**, not commands to run in
CI or this automated review. They execute fixed metadata SELECTs only.

```powershell
python tools/sql_discovery.py search B1PERMIT --live --linked
python tools/sql_discovery.py search PERMIT --live --linked
```

`B1PERMIT` is a starting point from existing queries, not a confirmed issued-date
mapping. Take the actual schema/table names from the results or the DBA.
Replace `VERIFIED_SCHEMA` and `VERIFIED_TABLE` below; do not send those placeholders.

```powershell
python tools/sql_discovery.py columns VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
python tools/sql_discovery.py keys VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
python tools/sql_discovery.py refs VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
python tools/sql_discovery.py dictionary VERIFIED_SCHEMA VERIFIED_TABLE --live --linked
```

- [ ] Repeat for the objects that actually hold issuance/status/address facts.
  Metadata visibility is permission-dependent; an absent result does not prove
  an absent table. Seeing columns does not prove permission to read rows.
- [ ] Verify the authoritative issued-date field and its meaning: issuance,
  application, workflow completion, payment and printing dates differ. Confirm
  timezone, NULL, corrections and reissuance behavior with the source owner.
- [ ] Verify which current status proves/qualifies issuance and the handling of
  closed/void records. Never infer issued from an active Permit Issuance task:
  that is the earlier readiness stage.
- [ ] Verify the agency/internal composite key, public-number uniqueness,
  address relationship and one-row-per-permit join cardinality. Catalog foreign
  keys are evidence to review, not a complete join/business-meaning definition.
- [ ] Establish live versus copy, update frequency and any actual watermark.
  A fetch time does not prove a replication watermark.
- [ ] Keep real examples and raw metadata in an approved local location. Commit
  only necessary sanitized mappings/decisions; every unverified meaning stays
  **Unknown**. Do not send real permit rows or credentials to complete this task.

**Pass:** authoritative fields, key/join path, NULL meanings, route and freshness
are verified. No inspection table or date/status mapping has been guessed.

## 4. Build and validate the registered source

**Owner:** developer. **Output:** reviewed query, adapter, probe, fixtures and PR.

- [ ] Write a fixed SELECT query in `report_scripts.py`. Return one row per
  permit and only required summary fields. Bind date/filter values with explicit
  types. Keep linked text fixed and pass values through `EXEC (...) AT`.
- [ ] Register `_SQL_REPORTS`, `DATABASE_VIEWS` (role `records`, lazy loading,
  grain/keys/scope/schema/params/budgets) and a count-only `DB_PROBES` check.
  No arbitrary SQL input, new report or SSRS publication is needed.
- [ ] Measure representative row counts/bytes/timing and query plan with the DBA.
  Choose row/UTF-8 byte/UTF-16 value/time/cache limits from that evidence. Avoid
  a wide unbounded all-history query or a diagnostic that scans every table.
- [ ] Prefer an explicit bounded complete summary for the first integration.
  Refuse over-budget results clearly. If paging is necessary, use unique stable
  keys and label loaded/unknown totals; search/count/print cannot silently cover
  only page one. Logical page limit binds SQL limit + 1 automatically.
- [ ] Add a source adapter using the shared identity/alias/fact merge path.
  Missing required issued evidence remains unknown. Add a record track/selector
  and shared details; preserve review memberships, links, note keys and saved IDs.
- [ ] Generate `docs/SOURCE_MANIFEST.json`; add source-specific server/client
  drift tests, including the parameterized URL, keys, schema, scope and budgets.
- [ ] Cover synthetic zero-review issued records, date boundaries, duplicate
  joins, missing fields, conflicting keys, excluded statuses/types, empty and
  failed answers, over-budget loads, legacy schema, two views sharing a source,
  personal tracking and concurrent/late loads as applicable.
- [ ] Run every AGENTS check and the relevant normal-path browser scenarios.
  Rebuild and commit the HTML; bump runtime VERSION/CHANGELOG. Use a focused PR
  and merge only after required checks pass on the expected head.

**Pass:** software evidence supports the declared source contract. That still
is not real-source acceptance or authorization to promote a staff feature.

## 5. Run real-source validation and staff acceptance

**Owner:** authorized developer/DBA and staff. **Output:** dated acceptance record.

After the real source has a registered ID (replace `REGISTERED_SOURCE_ID`):

```powershell
python tools/sql_discovery.py validate REGISTERED_SOURCE_ID --live --param since=YYYY-MM-DD
```

Use the actual declared parameter names/date range; `since` is illustrative,
not a required production contract. For an exported scoped answer:

```powershell
python tools/sql_discovery.py validate REGISTERED_SOURCE_ID --answer LOCAL_XML_FILE --param since=YYYY-MM-DD
```

- [ ] Preserve XML `DashboardScope` and `DashboardSchema`. A file name proves
  neither; the validator refuses a different/missing scope or unsupported schema.
- [ ] Compare total distinct permits and included/excluded scope boundaries
  with an independent DBA query for the identical range. Compare at least ten
  varied examples with Accela: reviewed/no-review, permit types, date boundaries,
  NULL/changed issued dates and open/closed/void cases where applicable.
- [ ] Verify no duplicate permits from address/status joins and no invented
  issued facts. Record mismatches and their resolution before trial use.
- [ ] Repeat access checks under a second intended staff role; verify links,
  loading/refresh/failure behavior, scope labels and reading/scrolling on the
  normal 24-inch workstation. Test date filters if implemented.
- [ ] Record query cost and freshness from real volumes. Live keyset pages are
  not a stable snapshot unless the source provides one; qualify any changes.
- [ ] Complete [ACCEPTANCE_RECORD_TEMPLATE](ACCEPTANCE_RECORD_TEMPLATE.md) with
  tested version/date, role categories, sample/count results, issues and
  Pass/Fail/Blocked. Keep real examples local. Add a source-specific acceptance
  item to RELEASE_ACCEPTANCE; do not reuse the original SA01–SA16 approval.
- [ ] Enable a staff trial only after the source checks pass. Promote it only
  after the maintainer accepts its meaning and the dated result is recorded.

**Pass:** S1's definition of done in ROADMAP is met. Original acceptance remains
accepted; N1/SA17 and X1 retain their separate status.
