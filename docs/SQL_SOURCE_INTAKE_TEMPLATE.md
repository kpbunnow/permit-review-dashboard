# SQL source intake and data dictionary template

Use one intake per proposed dataset. Companion to
[the SQL data-access plan](SQL_DATA_ACCESS_PLAN.md). This is a development
worksheet, not a new runtime configuration or completed acceptance record.
Use **Unknown** until a fact is verified. Record schema metadata and sanitized
decisions; keep real permit/staff examples in the approved local location.

## Request and ownership

- Working source ID / schema version:
- Staff question and proposed view(s):
- Intended audience / permitted agency and record-type scope:
- Source owner / maintainer / validation roles (no private contact details):
- Scope authorization / relevant roadmap item:
- Existing source that could be reused; reason a new dataset is needed:

## Schema and meaning

| Fact | Verified mapping / Unknown | Evidence date and safe reference |
|---|---|---|
| Source database role/class (live, copy, unknown) | Unknown | |
| Table/view/schema names and join path | Unknown | |
| One row represents | Unknown | |
| Permit agency/internal key and public number | Unknown | |
| Subject key, attempt/result/event key and parent | Unknown | |
| Join cardinality / duplicate handling | Unknown | |
| Authoritative record type/status/issued date | Unknown | |
| Required work versus scheduled work/results | Unknown | |
| Current assignee versus actor/result author | Unknown | |
| Date/timezone/NULL/correction semantics | Unknown | |
| Source schedule and verified watermark | Unknown | |
| Intended-role access and remote identity guarantees | Unknown | |
| Encryption/certificate guarantee (X1 where applicable) | Unknown | |

| Column / semantic field | SQL type and length | Nullable? | Meaning / authority | Key or relationship | Sensitive? |
|---|---|---|---|---|---|
| ExampleField (synthetic) | ExampleType | Unknown | Unknown | Unknown | Unknown |

Do not infer missing requirements from missing completed inspections, or a
lifecycle transition from absence in a report. State what the source proves.

## Query and request contract

- Fixed query reference (release code), configured execution path:
- Required columns / schema checks / legitimate empty behavior:
- Parameter names, explicit types/lengths, required/default/NULL rules:
- Allowed enum/sort variants and literal search semantics:
- Population: issued/active/closed/void, record types, agency and date range:
- Record contribution, enrichment or history; required/optional dependencies:
- Stable ordering, keyset/cursor and snapshot-consistency guarantee:
- Completeness, omissions/exclusions and unknown totals:
- Limits: rows, UTF-8 bytes, value size, time, page and cache cardinality/bytes:
- Cache key / TTL / scope invalidation / error and last-good behavior:
- Source/view minimum versions and legacy compatibility/migration:
- No SSRS publication required; fallback compatibility only if relevant:

## Software proof versus real-source acceptance

| Evidence category | Result / Unknown | Safe reference |
|---|---|---|
| Metadata fixture / dictionary complete | Unknown | |
| Parameter validation and actual binding tests | Unknown | |
| Scoped cache/late-response/coverage tests | Unknown | |
| Adapter identity, lifecycle and subject tests | Unknown | |
| Shared-view/detail/notes browser tests | Unknown | |
| Synthetic maximum load/memory budget | Unknown | |
| Actual SQL query execution / plan / permission checks | Unknown | |
| Intended account and source freshness verification | Unknown | |
| Representative Accela comparisons and business rules | Unknown | |
| Feature enabled / trial / accepted decision | Unknown | |

For real checks record tested version/date, role, sample count and sanitized
Pass/Fail/Blocked outcome using [ACCEPTANCE_RECORD_TEMPLATE](ACCEPTANCE_RECORD_TEMPLATE.md).
Real rows, usernames, credentials, host paths and raw upstream errors do not
belong in the repository or staff support output.
