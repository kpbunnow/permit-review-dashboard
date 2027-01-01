# Plan: Issued permits contacts and inspection history (built in 6.33)

Status: **built in 6.33 (trial), 2026-12-10; city acceptance pending.** The
contacts are `ISSUED_CONTACTS_SQL` / `DATABASE_VIEWS["issued_contacts"]` /
`59b-issued-contacts.js`; the inspections are `INSPECTIONS_SQL` /
`DATABASE_VIEWS["inspections"]` / `59c-inspections.js` and the
`DETAIL_SECTIONS` "inspections" entry. Acceptance on a city PC: `sql_dev
check issued_contacts --live`, `sql_dev check inspections --live --param
record=BLDNRC-2025-11725` (10 rows expected), and a spot-check of contacts
against Accela. The design record below is unchanged.
The maintainer asked for two additions to the Issued permits (trial) view:

1. The Contacts button is empty; it should list the permit professional the
   same way the other views do.
2. Full details should list the permit's completed inspections: date,
   inspector, inspection status (result) and result comment. Example permit
   to check against Accela: BLDNRC-2025-11725.

## 1. Contacts: why they are empty

Every other view gets contacts from its own query.

- **Building Code, Zoning, Sign and Issuance:** contacts come from the active
  workflow report (`BI_PERMIT_ACTIVE_WORKFLOW`):
  - `Prof_Business_Name / Prof_Phone1 / Prof_Email` go to `p.contacts`;
  - `ASI_CONTACT_PERSON / ASI_TELEPHONE_NUMBER / ASI_EMAIL` go to `p.designers`.

  Both are read by `mergeRow` in `30-permit-model.js`.
- **Historic:** `HISTORIC_SQL` reads the licensed professional from
  `B3CONTRA` (primary first) and the application contact from `BCHCKBOX`
  ("Contact Person", "Telephone Number", "Email"). They come back as
  `Contractor*` and `Designer*` columns.
- **Site Plan:** contacts come from `B3CONTACT` (Applicant and Responsible
  Party).

`ISSUED_SQL` (`report_scripts.py`) returns no contact columns at all. An
issued permit has finished its active workflow, so it is no longer in the
active workflow report either. That leaves nothing to fill the panel, which is
why it is blank. This is a gap in the 6.10 trial, not a display bug.

**Fix (small, low risk):**

1. Add the two contact lookups Historic already uses to `ISSUED_SQL`, as
   `OUTER APPLY (SELECT TOP 1 ...)` per permit:
   - `B3CONTRA`, primary (`B1_PRINT_FLAG = 'Y'`) first, then by name, returned
     as `ContractorName / ContractorPhone / ContractorEmail`;
   - `BCHCKBOX`, the three custom fields, returned as
     `DesignerName / DesignerPhone / DesignerEmail`.
2. Add those columns as optional in the `issued` view registration
   (`serve_dashboard.DATABASE_VIEWS`) and in the page source contract. Then
   regenerate `docs/SOURCE_MANIFEST.json`.
3. `mergeIssuedRows` (`59a-issued.js`) calls `addContact(p.contacts, ...)` and
   `addContact(p.designers, ...)` with `fmtPhone`, exactly like `mergeRow`.
   The panel, email templates and search need no change.
4. Tests:
   - parse and merge with a synthetic fixture row that has contacts and one
     that has none;
   - the SQL text test (fixed text, SELECT-only, no quote marks in comments
     inside `remote_batch`);
   - the source contract and manifest tests;
   - a browser check that the Issued view's Contact button lists the
     professional.
5. City-PC check:
   - time `ISSUED_SQL` with the extra lookups (it was about 5,400 rows on
     December 9; two keyed lookups per permit should add little, but measure
     it);
   - compare 3–5 permits' contacts with Accela.

**Question to confirm:** do staff want both the contractor and the
application contact (as Historic shows), or the contractor only?

## 2. Inspections in Full details

### How it fits the existing design

The scoped-source foundation built for exactly this (roadmap Q4/Q5) is
already in the product, but nothing uses it yet:

- **Server:** a registered database view with `role: "detail"` and
  `load: "per record"`, one typed `record` parameter, a fixed query run
  through `EXEC (...) AT ERDBPROD` with the value bound (never pasted into the
  text), its own bounded cache, and row, byte and value budgets
  (`docs/SQL_SOURCE_RECIPE.md`, "Data read only from the database").
- **Page:** a `SCOPED_SOURCES` entry plus a `DETAIL_SECTIONS` entry with
  `source` and `params(p)`. It loads **only when Full details opens for that
  permit**, caches the answer for 5 minutes, and shows:
  - coverage ("All N rows" or "Showing the first N");
  - the fetch time;
  - errors with **Try again**.

  Its rows never enter the list, counts or filters.
- **Test-only proof:** `tests/fixtures/sql_foundation_profile.js`
  (`sqlsyn_events`) already runs an inspection-shaped per-permit section end
  to end in `tools/browser_smoke.cjs`. The real source follows that pattern.

So inspections add **no cost to start-up or Refresh**: one small query per
permit, only when someone opens its details.

### The query (candidate tables, all to be verified)

Accela's standard schema keeps inspections in `G6ACTION`, one row per
inspection on a record, keyed by `SERV_PROV_CODE + B1_PER_ID1-3 + G6_ACT_NUM`.
Expected columns (each one still **unverified here**):

| Need | Expected column | Check |
|---|---|---|
| Inspection id | `G6_ACT_NUM` | unique per record |
| Inspection type | `G6_ACT_TYP` | the name staff see in Accela |
| Status / result | `G6_STATUS` | values: Approved, Failed, Partial, Cancelled, Scheduled, ... |
| Completed date | `G6_COMPL_DD` | empty until resulted; time-of-day, US Central |
| Scheduled date | `G6_ACT_DD` | only to tell scheduled apart from done |
| Inspector | `GA_FNAME`, `GA_LNAME` (or `GA_USERID` to a user table) | the resulting inspector, not the scheduler |
| Active row | `REC_STATUS = 'A'` | deleted rows excluded |
| Result comment | `BACTIVITY_COMMENT.TEXT` by `G6_ACT_NUM`, `COMMENT_TYPE = 'Inspection Result Comment'` | or a comment column on `G6ACTION` itself; long text, maybe several per inspection |

The daily reporting copy also lists `BI_PERMIT_INSPECTION`
(`docs/archive/DIRECT_SQL_VIEWS_ROADMAP.md`). It is simpler but a day behind. Prefer
the live tables if the columns are readable; the copy is a fallback for
comparison.

Draft shape, to be finalized only after discovery:

```sql
SELECT I.G6_ACT_NUM AS InspectionId, I.G6_ACT_TYP AS InspectionType,
       I.G6_STATUS AS Result, I.G6_COMPL_DD AS CompletedDate,
       LTRIM(RTRIM(ISNULL(I.GA_FNAME,'') + ' ' + ISNULL(I.GA_LNAME,''))) AS Inspector,
       rc.TEXT AS ResultComment
FROM dbo.B1PERMIT AS A
JOIN dbo.G6ACTION AS I ON <record key match> AND I.REC_STATUS = 'A'
OUTER APPLY (SELECT TOP 1 c.TEXT FROM dbo.BACTIVITY_COMMENT AS c
             WHERE <same record and G6_ACT_NUM> AND c.COMMENT_TYPE = 'Inspection Result Comment'
             ORDER BY <latest first>) AS rc
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.B1_ALT_ID = ?      -- bound record number
  AND I.G6_COMPL_DD IS NOT NULL                              -- completed only
ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC
```

### Display

A new "Inspections" section in Full details, after Reviews:

| Date | Inspection | Inspector | Result | Result comment |
|---|---|---|---|---|

- Newest first.
- The result is shown as a pill:
  - green for a pass or approval;
  - amber for a fail or partial;
  - plain for anything else.

  These tones are a display mapping only.
- Long comments show their start and open in place (the reviews table already
  does this).
- With no rows, the section says "No completed inspections reported for this
  permit". It never says that no inspection is required (recipe rule:
  required, scheduled, attempted and completed are different facts).
- Budget: about 300 rows, 4,000 characters per comment, paged with
  "Show more" if a permit exceeds it. Set the real numbers from discovery.

### Build steps (once the source is verified)

1. **Discovery on the city PC** (below): table and column names, keys, and
   where result comments live.
2. **Intake:** fill in `docs/SQL_SOURCE_INTAKE_TEMPLATE.md` for "Inspection
   history".
3. **Server:**
   - `INSPECTIONS_SQL` in `report_scripts.py` (fixed text, `remote_batch`);
   - an `_SQL_REPORTS` entry and a `DATABASE_VIEWS` entry (`role: detail`,
     `record` param, budgets);
   - a `db_inspections` count probe for `--diagnose`;
   - tests in `test_database_views.py` and `test_query_parameters.py`.
4. **Page:**
   - a `SCOPED_SOURCES.inspections` entry and an `inspections`
     `DETAIL_SECTIONS` entry;
   - `inspectionsHtml` (pure) in a new `59b-inspections.js`;
   - a synthetic fixture;
   - `tests/js` coverage and a browser scenario (load, empty, error/retry,
     long comment).
5. **Developer loop:** `sql_dev check`, then a live run for
   BLDNRC-2025-11725. Compare its rows with Accela's Inspections tab (count,
   dates, inspectors, results, comments).
6. **Staff acceptance**, then ship.

### Decisions to confirm with the maintainer

1. **Which permits:** Issued view only, or Full details in every view? The
   section is per-permit, so it costs nothing until opened. Recommended:
   all Building and Zoning permits.
2. **"Completed":** answered by data (round 2b). Every resulted inspection,
   passes and fails, has a non-blank `RESULT_TYPE`. Scheduled and truly
   cancelled rows have none and are left out. Failed inspections stay in,
   even though Accela files them under "Insp Cancelled".
3. **Inspection type column:** recommended. Without it, "Approved" does not
   say which inspection passed.
4. **Several result comments on one inspection:** show the latest, or all?

## Maintainer decisions (2026-12-10)

1. **Inspections show in the Issued permits view only.** The Full details
   section applies only to records on the issued track (`has_isd`).
2. **Completed only.** Show inspections with a result; leave scheduled and
   cancelled ones out. Round 2b turned this into the `RESULT_TYPE` rule, so
   failed inspections stay.
3. **Include the inspection type column.**
4. **Show every result comment on an inspection, not just the latest.**
   Answered by round 3c: Madison keeps exactly one result comment per
   inspection, so the section shows it in full.
   `V_INSPECTION.COMMENTS_RESULT` holds one value per inspection, so round 3
   must check where several comments live (`BACTIVITY_COMMENT` /
   `G6COMMNT`) and how often an inspection has more than one.
5. **Issued contacts: all contacts on the permit.** That means every licensed
   professional (`B3CONTRA`, primary first), every active record contact
   (`B3CONTACT`, by type), and the application contact (`BCHCKBOX`). A permit
   can hold several, so they cannot be columns on the one-row-per-permit list
   without repeating permits. Proposed shape: a companion list source
   (`issued_contacts`), one row per contact, using the same candidate scope as
   `ISSUED_SQL`. It loads with the Issued view and is merged through
   `addContact` into `p.contacts` / `p.designers`, labelled by contact type.
6. **Leave out inspections with the status "Rescheduled"**, with an explicit
   `STATUS <> 'Rescheduled'` alongside the result rule. That status did not
   appear in the last year's counts; round 3 checks all time.

## Discovery results

### Round 1 (2026-12-10, ERDBPROD, metadata only)

- **`dbo.G6ACTION`** is readable on the live route.
  - Primary key: `SERV_PROV_CODE + B1_PER_ID1-3 + G6_ACT_NUM`.
  - `G6_ACT_NUM` (bigint) is also unique per agency.
  - So one row is one inspection, and the record join cannot repeat a row.
- **Columns confirmed:**
  - type: `G6_ACT_TYP` (and `G6_ACT_DES`);
  - result: `G6_STATUS`, `G6_STATUS_DD` and `INSP_RESULT_TYPE`;
  - dates: completed `G6_COMPL_DD`, activity/scheduled `G6_ACT_DD`;
  - category: `G6_DOC_DES`, probably Accela's "Insp Completed / Scheduled / Cancelled";
  - inspector: `GA_FNAME`, `GA_MNAME`, `GA_LNAME`, `GA_USERID`;
  - other: `G6_REQUIRED`, `RESCHEDULE_FROM_SEQ`, `REC_STATUS`.
- **No comment column on `G6ACTION`.** Result comments must come from
  `BACTIVITY_COMMENT` or `G6COMMNT`, both present; columns not yet read.
- **Other objects present:** `V_INSPECTION` and `V_INSPECTION_1ST_LAST`
  (views); `RINSPTYP` (inspection types); `R3INSP_STAT_TYP` (statuses);
  `RINSP_RESULT_GROUP`.
- **Contacts:** `B3CONTRA` and `BCHCKBOX` already run live in `HISTORIC_SQL`,
  so the Issued contacts fix needs no further discovery.

### Round 2a (2026-12-10): `dbo.V_INSPECTION` on ERDBPROD

Accela's standard inspection view is readable on the live route. It carries
every field the section needs, so the comment tables need no reverse
engineering:

- **Record:** `RECORD_ID` (public number), `T_ID1-3` (internal key),
  `RECORD_MODULE`, `RECORD_TYPE`, `RECORD_STATUS`.
- **Inspection:** `INSPECTION_ID` (bigint; expected to equal
  `G6ACTION.G6_ACT_NUM`), `INSPECTION_TYPE`.
- **Dates:** `DATE_INSPECTION`, `DATE_SCHEDULED`, `DATE_REQUEST`, plus
  `TIME_INSPECTION`, `TIME_SCHEDULED`.
- **Outcome:** `STATUS`, `RESULT_`, `RESULT_TYPE`, `DISPOSITION_STATUS`.
- **Inspector:** `INSPECTOR_NAME_FML#` (full name), `INSPECTOR_NAME_F/M/L`,
  `INSPECTOR_USERID`, `INSPECTOR_DEPT`.
- **Comments:** `COMMENTS_RESULT` and `COMMENTS_SCHEDULE`, varchar(4000) each.
- **Do not select:** columns ending in `#` other than the name, such as
  `NEXT_INSP_*#`, `PRIOR_INSP_*#` and `DATE_INSP_OR_SCHE#`. They are probably
  computed per row and would slow the query. Bracket the names that end in `#`.

**Proposed source:** `V_INSPECTION`, filtered by `RECORD_ID = ?` (bound),
selecting only the columns above. Still to confirm:

1. Speed through the view for one permit (it may join many tables).
2. Which column means "completed". Counts by `DISPOSITION_STATUS` / `STATUS` /
   `RESULT_TYPE` against `DATE_INSPECTION`.
3. That the example permit's rows match its Accela Inspections tab.
4. Whether `COMMENTS_RESULT` holds the full result comment (compare its
   length with Accela for a long one).

### Round 2b (2026-12-10): counts on ERDBPROD

**Speed.** One permit through `V_INSPECTION` takes 0.1 s. The year-wide
grouping took 1.7 s, and per-permit sizing over all of `G6ACTION` took 1.3 s.
The view is fast enough for a lookup when Full details opens.

**Example permit BLDNRC-2025-11725:**

| Source | Rows | With inspection or completed date | With result comment |
|---|---|---|---|
| `V_INSPECTION` | 12 (12 distinct ids) | 10 | 10 (longest 94 characters) |
| `G6ACTION`, `REC_STATUS = 'A'` | 14 | 10 | n/a |

- The completed inspections agree: 10 and 10.
- The view leaves out 2 rows that have no completed date (likely pending
  requests). That does not affect a completed-only list.
- **Confirmed by the maintainer (2026-12-10):** Accela's Inspections tab for
  this permit shows 10 resulted inspections, matching the 10 found by both
  sources.

**Status values on Building and Zoning permits over the last 365 days**
(the key finding):

| Disposition | Result type | Status (count) |
|---|---|---|
| Insp Completed | APPROVED | Approved 27,645; Partial Approval 2,197; Approved with Conditions 2,017; CO Approved Closed 452; Approved Partial 371; Correctly Installed 240; Completed 133; CO Approved Open 91 |
| **Insp Cancelled** | **DENIED** | Failed 2,996; Not Approved 1,060; No Access 705; Not Ready 395; Permit Expired 12; Incorrect Installation 6; Additional Stop 1 |
| Insp Cancelled | (blank) | Cancelled 591 (76 dated); Scheduled 1 |
| Insp Scheduled | (blank) | Scheduled 833 (24 dated) |

- **`DISPOSITION_STATUS` cannot define "completed".** Accela files every
  failed result under "Insp Cancelled". Filtering on disposition would hide
  every failed, not-approved, no-access and not-ready inspection.
- **Every row with a result type has an inspection date** (N =
  WithInspectionDate for all APPROVED and DENIED rows). Rows with a blank
  result type are the real scheduled and cancelled ones.
- **Rule: a completed inspection is a row with a non-blank `RESULT_TYPE`.**
  This keeps every pass and fail, and drops scheduled and truly cancelled
  rows. A result type added later will show, not be silently hidden.
- **Pill tone, display only:** `RESULT_TYPE` APPROVED is green, DENIED is
  amber, anything else is plain. The status text is shown exactly as Accela
  reports it.
- **Result comments:** almost every resulted row has one. "Correctly
  Installed" has comments on only 109 of 240, so the empty case must show as
  "—".

**Sizing.** 709,961 records have inspections, on average 3.5. The largest has
315, and 217 records have more than 100. A single answer of up to 500 rows
covers every record today, so no paging is needed. If a permit ever exceeds
500, the section says it shows the first 500 newest (partial coverage, never
"All"). Comments are at most 4,000 characters each. Budget: 500 rows, 2 MB,
4,000 characters per value.

### Draft query (not in the product; for `sql_dev check` once built)

```sql
SELECT v.RECORD_ID AS RecordID, v.INSPECTION_ID AS InspectionId,
       v.INSPECTION_TYPE AS InspectionType, v.DATE_INSPECTION AS InspectionDate,
       v.[INSPECTOR_NAME_FML#] AS Inspector, v.STATUS AS Result,
       v.RESULT_TYPE AS ResultType, v.COMMENTS_RESULT AS ResultComment
FROM dbo.V_INSPECTION AS v
WHERE v.AGENCY_ID = 'MADISON' AND v.RECORD_ID = ?          -- bound record number
  AND ISNULL(v.RESULT_TYPE, '') <> ''                      -- resulted: passes and fails
ORDER BY v.DATE_INSPECTION DESC, v.INSPECTION_ID DESC
```

Run through `remote_batch` with `EXEC (...) AT ERDBPROD`. The record number
is a typed `record` parameter, never pasted into the text. `DATE_INSPECTION`
is US Central local time, as other Accela dates are; confirm against Accela
for the example permit.

### Round 3a (2026-12-10): `dbo.B3CONTACT` columns on ERDBPROD

- **Key:** record key + `B1_CONTACT_NBR` (bigint).
- **Type:** `B1_CONTACT_TYPE` (varchar 255, not null), `B1_CONTACT_TYPE_FLAG`,
  `B1_RELATION`, `B1_TITLE`.
- **Name:** `B1_FNAME`, `B1_MNAME`, `B1_LNAME`, `B1_FULL_NAME`,
  `B1_BUSINESS_NAME`, `B1_TRADE_NAME`.
- **Reach:** `B1_PHONE1`, `B1_PHONE2`, `B1_PHONE3`, `B1_EMAIL` (varchar 80).
- **Validity:** `REC_STATUS`, `B1_START_DATE`, `B1_END_DATE`.

**Privacy rule for the build.** The table also holds sensitive personal
fields: `B1_SOCIAL_SECURITY_NUMBER`, `B1_BIRTH_DATE`, `B1_RACE`, `B1_GENDER`,
`B1_DRIVER_LICENSE_NBR`, `B1_PASSPORT_NBR`, `B1_STATE_ID_NBR`,
`B1_DECEASED_DATE` and the `B1_BIRTH_*` columns.

- The contacts query must name its columns explicitly, never `c.*`.
- It selects only type, name, business name, phone and email.
- A test must refuse any of those sensitive column names in `report_scripts.py`.
- An ended contact (`B1_END_DATE` in the past) is left out, alongside
  `REC_STATUS = 'A'`. Round 3 counts will show whether end dates are used.

### Round 3b (2026-12-10): inspection comment tables on ERDBPROD

- **`dbo.G6COMMNT`**
  - Key: record key + `G6_ACT_NUM` + `G6_COMMENT_SEQ_NBR` (int).
  - Type: `G6_COM_TYP` (varchar 30, not null).
  - Text: `G6_COMMENT` (varchar(max), so no 4,000-character limit).
  - Also: `REC_DATE`, `REC_FUL_NAM`, `REC_STATUS`.
  - The sequence number allows **several comments per inspection**. This is
    the likely source for "show every result comment", in sequence order.
- **`dbo.BACTIVITY_COMMENT`**
  - Key: record key + `COMMENT_TYPE` (varchar 30) + `G6_ACT_NUM`.
  - Text: `TEXT` (varchar 4000), `CLOBTEXT` (varchar(max)), `SYNOPSIS`
    (varchar 250).
  - Also: `REC_DATE`, `REC_STATUS`.
  - No sequence column, so probably one comment per type per inspection.
    Likely what `V_INSPECTION.COMMENTS_RESULT` (varchar 4000) reads; long text
    would then be in `CLOBTEXT`.

Round 3c counts will show:
- the comment type names in each table;
- how often an inspection has more than one result comment;
- whether text exceeds 4,000 characters;
- which table holds the example permit's 10 result comments.

### Round 3c (2026-12-10): comment counts on ERDBPROD

Resulted Building and Zoning inspections over the last 365 days:

- **`G6COMMNT`: no rows at all.** Madison does not use it for these
  inspections.
- **`BACTIVITY_COMMENT`:**
  - "Inspection Result Comment": 38,363 comments on 38,363 inspections.
  - "Inspection Request Comment": 38,363 on 38,363. This is the scheduling
    note, which is not requested.
  - The key (record, `COMMENT_TYPE`, `G6_ACT_NUM`) allows **one result
    comment per inspection**, and the data has exactly one.
  - "Show all result comments" therefore means showing that one comment, in
    full.
  - Longest result comment: 1,885 characters. `CLOBTEXT` holds the same text
    (same maximum) on 37,912 rows, so read `TEXT` and fall back to `CLOBTEXT`.
- **Example permit:** 11 result comments on 11 inspections, against 10
  resulted inspections. One comment belongs to an inspection without a result,
  which the list leaves out.
- **Timing:** 0.1–0.4 s for the year-wide counts. A one-permit query is
  instant.

**Source choice: base tables, not `V_INSPECTION`.**
- Use `G6ACTION` with `BACTIVITY_COMMENT`, the same route as every other live
  query.
- The view's internal joins are unknown, and its comment column is capped at
  4,000 characters.
- Inspector name comes from `GA_FNAME` / `GA_MNAME` / `GA_LNAME`.

### Final draft query (replaces the V_INSPECTION draft above)

```sql
SELECT A.B1_ALT_ID AS RecordID, I.G6_ACT_NUM AS InspectionId,
       I.G6_ACT_TYP AS InspectionType, I.G6_COMPL_DD AS InspectionDate,
       LTRIM(RTRIM(ISNULL(I.GA_FNAME,'') + ' ' + ISNULL(I.GA_LNAME,''))) AS Inspector,
       I.G6_STATUS AS Result, I.INSP_RESULT_TYPE AS ResultType,
       COALESCE(NULLIF(rc.TEXT,''), rc.CLOBTEXT) AS ResultComment
FROM dbo.B1PERMIT AS A
JOIN dbo.G6ACTION AS I
  ON I.SERV_PROV_CODE = A.SERV_PROV_CODE AND I.B1_PER_ID1 = A.B1_PER_ID1
 AND I.B1_PER_ID2 = A.B1_PER_ID2 AND I.B1_PER_ID3 = A.B1_PER_ID3 AND I.REC_STATUS = 'A'
LEFT JOIN dbo.BACTIVITY_COMMENT AS rc
  ON rc.SERV_PROV_CODE = I.SERV_PROV_CODE AND rc.B1_PER_ID1 = I.B1_PER_ID1
 AND rc.B1_PER_ID2 = I.B1_PER_ID2 AND rc.B1_PER_ID3 = I.B1_PER_ID3
 AND rc.G6_ACT_NUM = I.G6_ACT_NUM AND rc.COMMENT_TYPE = 'Inspection Result Comment'
 AND ISNULL(rc.REC_STATUS,'A') = 'A'
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.B1_ALT_ID = ?        -- bound record number
  AND ISNULL(I.INSP_RESULT_TYPE,'') <> ''                    -- resulted: passes and fails
  AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled'                -- maintainer decision 6
ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC
```

- The `LEFT JOIN` cannot repeat an inspection, because the comment table's key
  allows one row per type.
- **Date (maintainer, 2026-12-10):** the section shows Accela's
  "Inspection Date" field.
  - Accela's inspection screen keeps it apart from "Scheduled Date"; in the
    example both read 10/22/2026, with the inspection time 1:57 PM.
  - Accela's Inspection Date and Time map to `G6_COMPL_DD` plus
    `G6_COMPL_T1` / `G6_COMPL_T2`. Scheduled Date is `G6_ACT_DD`; status date is
    `G6_STATUS_DD`.
  - The section shows the date only (`fmtDate`), with no time.
  - Confirm in the build's live run with a counts-only check, for example the
    example permit's resulted inspections whose `G6_COMPL_DD` falls on the
    dates Accela shows.

### Round 3d (2026-12-10): `dbo.B3CONTRA` columns on ERDBPROD

- **Key:** record key + `B1_LICENSE_NBR` + `B1_LICENSE_TYPE` (not null) +
  `B1_SER_DES`.
- **Name:** `B1_BUS_NAME`, `B1_BUS_NAME2`, contact person `B1_CAE_FNAME`,
  `B1_CAE_MNAME`, `B1_CAE_LNAME`.
- **Reach:** `B1_PHONE1`, `B1_PHONE2`, `PHONE3`, `B1_EMAIL` (varchar 70).
- **Primary flag:** `B1_PRINT_FLAG`, as `HISTORIC_SQL` uses it.
- **Validity:** `REC_STATUS`, license expiry `B1_LIC_EXPIR_DD`, hold
  `B1_HOLD_CODE`.

**Privacy rule (extends round 3a).** Never select:
- `B1_SOCIAL_SECURITY_NBR`
- `B1_FEDERAL_EMPLOYER_ID_NBR`
- `B1_EIN_SS`
- `B1_BIRTH_DATE`
- `B1_GENDER`
- `B1_WC_POLICY_NO`

The same test refuses these names in `report_scripts.py`.

### Round 2 (requested)

1. The columns of `BACTIVITY_COMMENT`, `G6COMMNT` and `V_INSPECTION`.
2. A counts-only check: status, category and result-type values over the last
   year on Building and Zoning permits, and inspection counts per permit
   (sets the budget).

## Discovery commands (city PC, developer kit, metadata only)

Run these from the extracted developer kit folder. They print table and column
names, types and keys only, never rows. `--linked` runs on ERDBPROD, the route
the live views use.

```powershell
python tools/sql_discovery.py search G6 --live --linked
python tools/sql_discovery.py search INSP --live --linked
python tools/sql_discovery.py search COMMENT --live --linked
python tools/sql_discovery.py columns dbo G6ACTION --live --linked
python tools/sql_discovery.py keys dbo G6ACTION --live --linked
python tools/sql_discovery.py columns dbo BACTIVITY_COMMENT --live --linked
python tools/sql_discovery.py columns dbo B3CONTRA --live --linked
python tools/sql_discovery.py columns dbo BI_PERMIT_INSPECTION --live
```

A table that is not listed can mean the account may not see it, not that it
does not exist. Paste the output back; it holds no report data.

## Ready-to-build summary (2026-12-10)

**Contacts per permit (maintainer):** typically one, sometimes two. About
5,400 issued permits gives roughly 5,000–11,000 short contact rows, so the
companion source is small. Exact timing is measured in the build's live run.
Parts 1–4 of the round 3 counts were not needed, so:
- contact types are not filtered (every active type is listed, labelled);
- "Rescheduled" is excluded explicitly whether or not it occurs.

### 1. Issued permits contacts (all contacts)

- **New database list view `issued_contacts`** (`report_scripts.ISSUED_CONTACTS_SQL`).
  - Same candidate scope as `ISSUED_SQL` (`ISSUED_CANDIDATE_FROM_SQL`).
  - One row per contact, `UNION ALL` of:
    - licensed professionals (`B3CONTRA`, any type; `B1_PRINT_FLAG = 'Y'`
      first): business name, contact person, phone 1, email, license type;
    - record contacts (`B3CONTACT`, `REC_STATUS = 'A'`, not ended): contact
      type, name or business name, phone 1, email;
    - the application contact (`BCHCKBOX`: Contact Person, Telephone Number,
      Email), as `HISTORIC_SQL` reads it.
  - Columns: `RecordID, Kind (professional|contact|application),
    ContactType, Name, Business, Phone, Email, SortOrder`.
  - Explicit columns only. A test refuses the sensitive names listed in rounds
    3a and 3d.
- **Server:**
  - a `DATABASE_VIEWS` entry (`role: records` companion, loads with the Issued
    view);
  - a `db_issued_contacts` count probe;
  - budgets set from the live run.
- **Page:**
  - a `REPORT_SOURCES.issuedContacts` descriptor whose merge only adds
    contacts to permits the issued source listed; it never creates or
    removes a record;
  - `addContact` into `p.contacts` (professionals and record contacts, labelled
    by type) and `p.designers` (application contact);
  - duplicates (same name and email) collapse;
  - the Contact button, contact panel, email templates and search work
    unchanged.

### 2. Inspections in Full details (Issued permits view only)

- **New per-record detail view `inspections`** (`report_scripts.INSPECTIONS_SQL`,
  the final draft query above).
  - Reads `G6ACTION` with `BACTIVITY_COMMENT` ("Inspection Result Comment").
  - Takes a typed `record` parameter.
  - Resulted only (`INSP_RESULT_TYPE` not blank; failures stay in);
    "Rescheduled" excluded.
  - Newest first by Inspection Date (`G6_COMPL_DD`).
  - Budget: 500 rows, 2 MB, 4,000 characters per value (longest seen: 1,885).
- **Server:**
  - a `DATABASE_VIEWS` entry (`role: detail`, `load: per record`);
  - a `db_inspections` probe;
  - parameter and answer tests.
- **Page:**
  - a `SCOPED_SOURCES.inspections` entry;
  - a `DETAIL_SECTIONS` entry "Inspections" that applies only when
    `p.has_isd` and loads when Full details opens;
  - a pure `inspectionsHtml` in a new `59b-inspections.js`.
- **Table:** Date | Inspection | Inspector | Result | Result comment.
  - Result pill: APPROVED green, DENIED amber, anything else plain.
  - The comment is shown in full; a long one opens in place.
  - The empty case reads "No completed inspections reported for this permit".
- **Measured:** 0.1 s per permit. The example permit has 10 resulted
  inspections, matching Accela.

### Tests and checks

- Synthetic fixtures for both sources (`example.com`, `555-01xx`).
- Parse, merge and render unit tests.
- Server view, parameter, budget and privacy tests.
- Browser scenarios:
  - the Issued view's Contact button lists every contact;
  - Full details loads, shows, empties and retries Inspections;
  - other views show no Inspections section.
- `docs/SOURCE_MANIFEST.json` regenerated, `VERSION` bumped, and a CHANGELOG
  entry.
- **City-PC acceptance:**
  1. `sql_dev check` for both views.
  2. A live run of `inspections` for BLDNRC-2025-11725: 10 rows, with dates,
     inspectors and comments matching Accela.
  3. `issued_contacts` row count and timing.
  4. Spot-check 3–5 permits' contacts against Accela.

