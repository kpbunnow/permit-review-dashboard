# S1 intake: issued-permit summary

Filled from [the intake template](SQL_SOURCE_INTAKE_TEMPLATE.md) during the
[SQL verification session](archive/SQL_VERIFICATION_SESSION.md) on 2026-12-09
(release 6.09, developer kit `SQL_Verification_v6.09.zip`). Catalog metadata
and sanitized decisions only; no permit rows, names or raw errors. Facts not
yet confirmed by the DBA/source owner stay **Unknown**. This is a worksheet,
now includes dated source acceptance evidence below; current status belongs
to [ROADMAP](ROADMAP.md).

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

## Answers (item 5b, 2026-12-09, relayed by the maintainer)

1. `FIRST_ISSUED_DATE` **is the issued date.** It should always be filled for
   an issued permit; a blank is a data error (report it, never guess a date).
   Reissue behaviour is unknown and treated as a fringe case. Stored in US
   Central time (Madison), matching the dashboard's business-day logic.
2. `B1_CLOSED_DATE` is the close-out date for finaled, expired or withdrawn
   records alike; any of those closes the permit. Open = no closed date
   (since 7.86 also a record status other than Closed, D-124; since 8.04 other
   than Withdrawn and Revoked too, D-141).
3. **Live `ERDBPROD`** (maintainer decision, 2026-12-09), as the other live sources.
4. Staff accounts are believed able to read `BPERMIT_DETAIL` rows. Unverified:
   item 6's `validate --live` and a second intended account will prove it.
5. A filtered query on `FIRST_ISSUED_DATE` is acceptable in cost. Index:
   Unknown; item 6 measures the real query time.
6. X1: **risk accepted in writing** by the maintainer, 2026-12-09: the city internal network is treated as trusted and this data as low-sensitivity, so the current connection (no `Encrypt=True`) stays. Revisit if more sensitive data is added. The `sqlelam` to `ERDBPROD` hop is covered by the same decision.
7. Assignments: keep all 244,135 active tasks. Old, still-open workflows are
   real records needing clean-up in Accela, and the list is the way to find
   them. Not a query change; the load time/size remains a performance item.

### Source (question 3): decided, ERDBPROD

The dashboard connects to `sqlelam` / `AccelaReporting` with Windows sign-in.
Some queries read that database's own tables (the reporting copy: Active
workflow, Land Use); others run `EXEC ... AT ERDBPROD` (live Accela:
Assignments, Issuance, Historic, History). Deciding facts:
`BPERMIT_DETAIL` present in the reporting copy (`search BPERMIT_DETAIL --live`
without `--linked`), the copy's refresh schedule, and the DBA's preference on
production load. Default if those are not established: `ERDBPROD`, as the
other live sources, so a permit issued today appears today.

### X1 (question 6): decided, option D

Options: (A) a trusted certificate on `sqlelam` plus `Encrypt=True` in the
dashboard's connection (recommended); (B) the server forces encryption, no
dashboard change; (C) `TrustServerCertificate=True` (encrypted but
unverified; not allowed by the roadmap); (D) record a dated acceptance of the
current unencrypted internal-network connection. The `sqlelam` to `ERDBPROD`
hop is configured separately on the linked server.

## Item 6: built in 6.10 (trial)

`report_scripts.ISSUED_SQL` (fixed, read-only, `EXEC (@q) AT ERDBPROD`),
`DATABASE_VIEWS["issued"]` (records, loads with Building Code Review, bounded
at 20,000 rows / 16 MB, refused in full above that), probe `db_issued_live`
(same population), page view **Issued permits (trial)** (record track `isd`,
selector `issued`, Full details section `issued`). Cards: issued in the last
7 days, 8–30 days, 31–90 days (calendar days). Synthetic tests only:
`tests/test_issued_source.py`, `tests/js/issued.test.js`, a browser scenario.

### Item 6, step 1 results (2026-12-09, city PC, 6.10)

- `db_issued_live` passed with **0**. Counts-only checks (no row data):
  571,476 active Building/Zoning permits; `FIRST_ISSUED_DATE` filled on
  237,946, but **newest 2010-02-02, oldest 1990-03-05**: the field came over
  at conversion and current Accela does not write it. `B1_CLOSED_DATE` empty
  on 98,218 (behaves as described).
- Permit Issuance task statuses set in the last 90 days: **Issued, completed
  (done = Y): 6,723**, newest today; Void 137, Closed 115, Withdrawn 18,
  Re-Issue Permit 3, a few single stray rows. Record status set in the last
  90 days: Issued 5,439 (5,424 not closed), Permit Issued 107.
- Decision (6.11): the issued date is the latest status date of the Permit
  Issuance task completed as "Issued" (since 7.87 also "Re-Issue Permit", D-126). Unlike the record status date it does
  not move when the record status later changes. Same filters otherwise:
  **5,419 permits, issued 2026-09-11 to 2026-12-09.** To confirm with the
  DBA: this replaces their FIRST_ISSUED_DATE answer (question 1).
- `db_history_live` failed: "Invalid column name 'G6_STAT_DD'". The live
  `GPROCESS_HISTORY` has no `G6_STAT_DD`; its status date is `SD_APP_DD`
  (datetime, confirmed from INFORMATION_SCHEMA). `HISTORY_SQL` and its probe
  read `SD_APP_DD` from 6.11; the Metrics review history had never loaded live.
  The same table also lacks `GA_FNAME` / `GA_LNAME`; who recorded a status is
  `G6_ISS_FNAME` / `G6_ISS_LNAME` (`REC_FUL_NAM` is the saving login). All
  twelve columns the history query reads were confirmed present.

### Item 6, steps 1–2 on 6.11 (2026-12-09)

- Step 1 passed: `db_issued_live` 5,419 (equal to the hand-run rule),
  `db_history_live` 35,488.
- Step 2: `validate history --live` ok (16,435 rows, 3,063,086 bytes,
  21,509 ms, 2 extra columns: ActionBy and Bounded). Counts-only check:
  **33,445 task instances**, 35,490 statuses, 0 blank statuses in 180 days, so
  the 15,000-instance cap was reached. Maintainer: raise it to 40,000 (6.12).
- `validate issued --live` failed: "Incorrect syntax near the keyword
  'LEFT'" / "'ORDER'". The 6.10 query pasted the candidate FROM ... WHERE
  directly before its LEFT JOIN / OUTER APPLY. 6.12 wraps the candidates in a
  derived table; `tests/test_issued_source.py` now checks every fixed query
  and probe for a JOIN or APPLY after WHERE.

### Item 6, step 2 on 6.12 (2026-12-09)

- `validate history --live` ok: 35,885 rows, 6,268,471 bytes, 38,220 ms,
  1 extra column (ActionBy). The 40,000 cap holds the full 180 days.
- `validate issued --live` failed again after 3.5 s: the 6.12 explanatory
  comment quoted an error message (with quote marks) inside the N'...' remote
  batch, ending the string early. Removed in 6.13; a test now requires every
  quote inside a remote batch to be doubled.

### Item 6: accepted (2026-12-09, maintainer)

The maintainer recorded item 6 as accepted on 6.13. Evidence, city PC, the
maintainer's own Windows account:

| Step | Result |
|---|---|
| 1. `--diagnose --database` (6.11) | `db_issued_live` 5,419; `db_history_live` 35,488 |
| 2. `validate issued --live` (6.13) | ok: 5,421 rows, 2,100,641 bytes, 10,034 ms, no missing or extra columns |
| 3. Dashboard view (6.13) | 5,421 of 5,421 shown; cards 472 + 1,111 + 3,838 = 5,421; Full details shows issued date, status, type and balance |
| 4. Accela comparison | Maintainer: ok (listed and excluded cases matched) |
| 5. Second staff account | **Not run.** The maintainer accepted without it; intended-role access for other staff remains unconfirmed (SA15 still lists it). Run it before promoting the view beyond trial. |

Also accepted along the way: `validate history --live` on 6.12, ok over the
full 180 days (35,885 rows, 6,268,471 bytes, 38,220 ms).

Source facts established: the issued date is the latest status date of the
Permit Issuance task completed as "Issued" (`BPERMIT_DETAIL.FIRST_ISSUED_DATE`
is not written since 2010; tell the DBA, whose answer named it). Still to
confirm with the DBA: that this task date is the authoritative issued date.

### Cleanup observations and resolution

Observed on 6.13. v6.17 (#139) fixes items 1–3 and 5. Item 4 is
improved for Issued-only startup: it requests only that record source;
previously requested sources keep their refresh lifecycle. The whole task
population remains approved, with further scaling tracked as PERF1. Targeted
GUI/source-delta retest is still needed; this does not mark it passed.

Original observations:
1. The count note says a permit can appear in multiple statuses; in this view
   each permit appears once.
2. The in-card "All reviews" table shows Assigned to "Not Yet Assigned" for an
   issued permit; the column means nothing for a record view.
3. Metrics treats the view as a review queue (0 needs review, 5,421 "review
   done", "what is still holding these").
4. Assignments (the 244,000-row task list) loads in this view and showed
   Unavailable once, which also marks Other reviews with a warning (held
   item: slow Assignments load; maintainer decides before changing it).
5. `DATABASE_VIEWS["issued"]["acceptance"]` still says "source acceptance
   pending"; update it with the next release.
