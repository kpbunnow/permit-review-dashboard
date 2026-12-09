# S1 intake: issued-permit summary

Filled from [the intake template](SQL_SOURCE_INTAKE_TEMPLATE.md) during the
[SQL verification session](SQL_VERIFICATION_SESSION.md) on 2026-12-09
(release 6.09, developer kit `SQL_Verification_v6.09.zip`). Catalog metadata
and sanitized decisions only; no permit rows, names or raw errors. Facts not
yet confirmed by the DBA/source owner stay **Unknown**. This is a worksheet,
not an acceptance record.

## Session results (items 1–4)

| Item | Result | Sanitized evidence |
|---|---|---|
| 1 Kit, no SQL | Pass | Python 3.14.4; tool commands listed; fixture search returned synthetic tables |
| 2 Existing route (`validate tasks --live`) | Pass, with finding | Staff-developer account (elevated window, own account). 244,135 rows, 64.2 MB, 68.4 s, required columns present. Finding below |
| 3 Catalog search via ERDBPROD | Pass | `dbo.B1PERMIT`, `dbo.B1PERMIT_DEL` visible |
| 4a `dbo.B1PERMIT` dictionary | Pass | No issued-date column. PK `SERV_PROV_CODE, B1_PER_ID1..3` (FK to `dbo.RSERVICE`) |
| 4b Related tables | Pass | 19 permit tables visible; candidates `dbo.BPERMIT_DETAIL`, `dbo.VW_PERMIT` |
| 4c `dbo.BPERMIT_DETAIL` dictionary | Pass | PK equals B1PERMIT's PK, each column FK to `dbo.B1PERMIT`: at most one row per permit |

Catalog visibility is not proof of row-read permission (item 5b).

**Item 2 finding (Assignments population).** 244,135 "active" task rows is far
larger than the open review workload; it likely includes long-abandoned
workflows on records still `REC_STATUS = 'A'`. 64 MB and 68 s are close to the
60-second `TASKS_SQL_TIMEOUT` and plausibly explain the slow/HTTP 504
Assignments loads. Do not raise the timeout; ask the DBA what bounds the active
population (item 5b) before changing `TASKS_CANDIDATE_FROM_SQL`.

## Maintainer decisions (item 5a, 2026-12-09)

The maintainer accepted the recommended scope:

1. **Population:** issued and not yet closed (`FIRST_ISSUED_DATE` present,
   `B1_CLOSED_DATE` empty), pending 5b confirmation of both meanings.
2. **Record types:** Permitting/Building and Permitting/Zoning only, from
   `B1_PER_GROUP` / `B1_PER_TYPE` (never the public-number prefix).
3. **Date window:** issued in the last 90 days by default; a typed date-range
   request parameter may change it within a bounded maximum.
4. **Exclusions:** `B1_APPL_STATUS` VOID/VOIDED, as the existing views.
5. **Columns:** permit number, address, type, description, issued date,
   current status, balance.

## Schema and meaning

| Fact | Verified mapping / Unknown | Evidence date and safe reference |
|---|---|---|
| Source database role/class (live, copy, unknown) | Live Accela through `ERDBPROD` assumed by existing queries; DBA to confirm for S1 | Item 3, 2026-12-09 |
| Table/view/schema names and join path | `dbo.B1PERMIT` ⋈ `dbo.BPERMIT_DETAIL` on `SERV_PROV_CODE, B1_PER_ID1..3` | Items 4a/4c |
| One row represents | One permit (BPERMIT_DETAIL PK) | Item 4c |
| Permit agency/internal key and public number | Internal key `B1_PER_ID1..3` (+ `SERV_PROV_CODE`); public number `B1_ALT_ID` as existing queries | Items 4a; existing queries |
| Join cardinality / duplicate handling | ≤ 1 detail row per permit (PK + FK) | Item 4c |
| Authoritative record type/status/issued date | Candidates: `B1_PER_GROUP/TYPE`, `B1_APPL_STATUS`, `BPERMIT_DETAIL.FIRST_ISSUED_DATE`, `B1_CLOSED_DATE`. Meanings Unknown | Item 4c; 5b pending |
| Date/timezone/NULL/correction semantics | Unknown (all columns nullable datetime) | 5b pending |
| Source schedule and verified watermark | Unknown (live source assumed) | 5b pending |
| Intended-role access and remote identity guarantees | Unknown | 5b pending |
| Encryption/certificate guarantee (X1) | Unknown | 5b pending |

| Column / semantic field | SQL type and length | Nullable? | Meaning / authority | Key or relationship | Sensitive? |
|---|---|---|---|---|---|
| `BPERMIT_DETAIL.FIRST_ISSUED_DATE` | datetime | Yes | Unknown (issued-date candidate) | — | No |
| `BPERMIT_DETAIL.B1_CLOSED_DATE` | datetime | Yes | Unknown (closed candidate) | — | No |
| `BPERMIT_DETAIL.APP_STATUS` / `APP_STATUS_DATE` | varchar(70) / datetime | Yes | Unknown | — | No |
| `BPERMIT_DETAIL.DISPOSITION` / `DISPOSITION_DATE` | varchar(30) / datetime | Yes | Unknown | — | No |
| `BPERMIT_DETAIL.BALANCE` | numeric(15,2) | Yes | Unknown (compare with existing balance source) | — | No |
| `B1PERMIT.B1_APPL_STATUS` / `B1_APPL_STATUS_DATE` | varchar(30) / datetime | Yes | Unknown | — | No |
| `B1PERMIT.B1_PER_GROUP` / `B1_PER_TYPE` | varchar(30) | No | Record-type hierarchy (used by existing queries) | — | No |

## Questions for the DBA/source owner (item 5b)

1. Is `BPERMIT_DETAIL.FIRST_ISSUED_DATE` the authoritative issued date? Can it
   be NULL for an issued permit, change on correction/reissue, and in what
   time zone is it stored?
2. What does `B1_CLOSED_DATE` mean (finaled, expired, withdrawn)?
3. Is live `ERDBPROD` the intended source, or the reporting copy?
4. Can intended staff accounts read `BPERMIT_DETAIL` rows (not only metadata)?
5. Is a predicate on `FIRST_ISSUED_DATE` acceptable in cost; is it indexed?
6. X1 trusted-certificate decision status.
7. Assignments (item 2): should abandoned workflows on active records be
   excluded from the 244,135 "active" tasks, and by which rule?

Item 6 (build and source acceptance) waits on answers to 1–5.
