# IA0 intake: inspection route day (`route_day`)

Filled from [the intake template](SQL_SOURCE_INTAKE_TEMPLATE.md) for phase IA0
of the [Inspections plan](PLAN_INSPECTION_ARRIVALS.md#2-ia0--establish-source-facts-first-p0).
**Nothing below is verified for this source yet.** Facts carried over from
earlier, separately verified work are marked with where they came from. Every
row marked **Unknown** blocks the live query (IA1). Do not fill them in from a
screenshot, a column name or the synthetic fixtures. Record catalog metadata,
counts, query hashes and sanitized source-owner decisions here. Real rows,
inspector names, addresses and exported report definitions stay in the
approved local location. Current status belongs to [ROADMAP](ROADMAP.md),
item IA.

## Request and ownership

- **Working source ID / schema version:** `route_day`, schema 1 (draft contract in plan 7.3).
- **Staff question and proposed view(s):** "Which inspector visits this permit today, at which point in the route, and roughly when?" This feeds the Inspections section (`insp`, view `arrivals`), its cross-view badges and the Full details section.
- **Intended audience:** internal Building Inspection staff. Front counter and supervisors come first; inspectors in the field come later. Agency MADISON. Record scope: every inspection on the route day, whatever its parent record type.
- **Roles:**
  - The maintainer owns the intake.
  - The Accela/report owner answers Q-1 to Q-4 and Q-7.
  - A supervisor answers Q-8 and Q-9.
  - The DBA answers the population, load and permission questions.
- **Scope authorization:** ROADMAP item IA. User decisions D-1 to D-15 are in the plan.
- **Why a new dataset is needed:**
  - `ISSUED_INSPECTIONS_SQL` summarizes inspections per issued permit, inside the issued-summary window.
  - `INSPECTIONS_SQL` lists completed inspections on one permit.
  - Neither gives a whole day's routes across every record with their route order, so neither can be reused as is.

## IA0 questions

| ID | Question / evidence required | Status | Safe reference |
|---|---|---|---|
| Q-1 | The exact query or definition behind today's route spreadsheet, including its population and how it orders ties | **Answered 2026-12-13** (below) | Maintainer read the SSRS dataset query; the report file stays local |
| Q-2 | The route-order column: its type, what unset, zero and negative mean, how reordering works, and whether completed stops keep their order | **Answered 2026-12-13**: `V_INSPECTION.ROUTE_ORDER` (varchar, whole positive numbers, relative rank; unset = not on a route; resulted stops keep it; ties below) | |
| Q-3 | The assigned inspector's user ID and name fields, as distinct from the person who records the result | Unknown | |
| Q-4 | The scheduled date, assignment, and the scheduled/resulted/cancelled/rescheduled rules (status AND result type); whether past rows change later | Partly known (below) | |
| Q-5 | How raw type and category text compare with archived spreadsheets, including blank, NaN-like, Unicode and unknown spellings | Unknown | |
| Q-6 | Address formatting compared with the model's address keys: units, directionals, geocode hit rate | Unknown | |
| Q-7 | CAP tuple and permit aliases; whether G6_ACT_NUM is unique only within a record; repeated types and multiple visits (20 stops) | Partly known (below) | |
| Q-8 | When the spreadsheet is extracted, how routes are finalized, known mid-day changes; per-day model/code snapshots or their absence | Partly answered 2026-12-13 (orders set the same morning; below) | |
| Q-9 | Median and maximum inspections per inspector-day, duplicate joins, incomplete or unassigned rows over four weeks; what counts as a stop versus several inspections in one visit | Unknown | |
| Q-10 | Model-share access and last-good behaviour from two staff accounts | Unknown (IA2b) | |
| Q-11 | Active inspector IDs compared with the model vocabulary; departed and new IDs, aliases | Unknown (IA2b) | |
| Q-12 | Which staff groups use the email and Power BI outputs; retirement agreement | Unknown (IA6) | |
| Q-13 | Any public or contractor recipients and the approved end-of-service notice | Unknown (IA6) | |

**IA0 exit** (remaining plan section 2): Q-1 to Q-7 and Q-9 answered, with composite identities and the row-completeness policy agreed and the source fields verified.

## Route sheet source (Q-1, answered 2026-12-13)

The maintainer read the dataset query of the SSRS report "Inspection Route
Sheet For Projection" (converted from an Accela ad hoc report). The report file
is not committed. What it does:

- **Tables:** `dbo.BI_PERMIT_INSPECTION` joined to `dbo.BI_PERMIT_RECORD` on
  `RECORD_ID`, in the `AccelaReporting` database: the once-a-day copy (see
  `report_scripts.py`). So the sheet shows route orders as of the last copy,
  not reorders made since.
- **Population:** `RECORD_TYPE_TYPE = 'Building'` (a report parameter, default
  Building); `DATE_SCHEDULED` on the chosen day(s); `ROUTE_ORDER IS NOT NULL`.
  **No status filter**: a stop is on the sheet while it has a route order.
- **Columns:** `INSPECTOR_USERID`, `ROUTE_ORDER`, `RECORD_ID` (the public
  permit number), `ADDR_LINE` (the record's address), `INSPECTION_TYPE`, and
  `RECORD_TYPE_CATEGORY`, printed as "Inspection Category" but **the record's
  category, not the inspection's** (Q-5).
- **Ordering:** `INSPECTOR_USERID`, then `ROUTE_ORDER` ascending. `ROUTE_ORDER`
  is text, so the sheet sorts "100" before "20"; the engine (like the model
  lab loader) reads orders as numbers and re-sorts. No further tie-break.

Live equivalents found on ERDBPROD (catalog metadata, 2026-12-13):
`dbo.V_INSPECTION.ROUTE_ORDER` (varchar) and `INSPECTOR_USERID`.
`G6ACTION.INSP_SEQ_NBR` is **not** the route order: on one inspector-day it
repeated across stops and grouped by inspection type. `G6ACTION` has no
route-order column; its scheduled/estimated time columns were all empty that
day. On that inspector-day, the Accela Inspections screen's 15 stops were
exactly the inspector's `G6_STATUS = 'Scheduled'` rows; a Rescheduled and a
Cancelled row were not shown. `GA_USERID` is the inspector selected on that
screen; two inspectors share a last name, so routes are keyed by user ID only.
The Accela screen shows orders in steps of 10 (10, 20, 30, ...).

### Live versus daily copy, one past day (2026-12-11, counts only)

The report's filters (Building, that scheduled day) counted by status and by
whether `ROUTE_ORDER` is set gave **identical** results live
(`V_INSPECTION` + `V_RECORD` on ERDBPROD) and in the `AccelaReporting` copy
(`BI_PERMIT_INSPECTION` + `BI_PERMIT_RECORD`): 83 rows with an order (32
Scheduled, 41 Approved, the rest Failed/No Access/Not Approved/partial) across
4 inspectors, and 62 without an order (excluded by the sheet). Resulted stops
keep their order. A Cancelled row had no order. No Rescheduled rows appear in
`V_INSPECTION` (a Rescheduled `G6ACTION` row that day was absent). Same-day
behaviour (reorders after the nightly copy) is still Q-8.

### Four weeks of route orders (2026-11-13 to 2026-12-11, live, counts only)

Building records with a `ROUTE_ORDER`: 2,362 stops, 12 inspectors, 171
inspector-days (1 to 27 stops, mean 13.8). Every order is a whole number
(`TRY_CAST` to int never failed); none is zero or negative; none lacks an
inspector; no inspection ID repeats. 373 orders are not multiples of 10;
lowest 1, highest 900. Orders above 300 run smoothly in steps of 10 to 50
(320 to 900, mostly multiples of 20, each used by 1 to 3 inspectors): long
or widely spaced numbering, not a placeholder. **Q-2 answer:** the order is a
relative rank; only the numeric sort matters, gaps mean nothing. **39 of 171
inspector-days contain a repeated order** (tie), so the tie rule (R-RD-7) needs
a decision. What the ties are (same window, counts only; site = house number,
direction, street name and suffix of the record's primary `B3ADDRES` address,
unit ignored): 70 tied groups, 145 stops, largest group 4; 30 groups share a
permit, **54 share a site** (several inspections in one visit, no travel), **16
are at different sites** (the order between them is genuinely unknown); no tied
stop lacks an address. `V_RECORD` has no `ADDR_LINE`; the live address comes
from `B3ADDRES` (as `ADDRESS_LINE_SQL`), joined through `V_INSPECTION.T_ID1..3`.

### When routes are set (Q-8, maintainer, 2026-12-13)

Inspectors set their route order **the morning of the inspection day**. The
`AccelaReporting` copy is refreshed once a day, so on the day itself it has no
orders for that day: **the dashboard must read live** (ERDBPROD). Before an
inspector sets the order, that inspector has no route to project; the page
must say so rather than show nothing. Archived sheets built from the copy can
only show a day's orders from the following day on, so the model learned from
end-of-day orders; mid-day live orders may still change (record later
reorders through `AUDIT_MOD_DATE` if needed).

### Tie rule (R-RD-7, maintainer decision 2026-12-13)

Within one inspector-day, stops are ordered by `ROUTE_ORDER` as a number, then
by inspection ID (lowest first), so tied stops keep the same order on every
refresh. Ties at the same site need no note. Tied stops at different sites keep
their projected times and show a short note that another stop has the same
route order and their times may swap (the engine's `duplicate_order` flag
limited to different-site ties). Routes with ties are not withheld.

### Live text versus the route sheet (Q-5, Q-6; same four weeks, counts only)

Every one of the 2,362 sheet stops was found live by inspection ID, and the
inspection type and record category text are **identical for all 2,362**. The
address differs in format: the sheet's `ADDR_LINE` writes the unit number
between the street direction and the street name, without "#" or unit type
(number, fraction, direction, unit, street name, suffix, suffix direction),
where `ADDRESS_LINE_SQL` writes ", #unit" at the end (2,201 identical, 161
not). Built in the sheet's order from `B3ADDRES`, 2,313 match exactly with the
dashboard's primary-address-first rule and 2,314 with lowest address number
first; 48 match neither. Mismatched addresses only lose the model's geocoded
distance for that leg (house-number fallback). Sample pairs were inspected by
the maintainer and are not recorded.

## What earlier verified work already says

From the December 2026 discovery for `INSPECTIONS_SQL` and `ISSUED_INSPECTIONS_SQL` (6.33; [plan](PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md), comments in `report_scripts.py`):

- `dbo.G6ACTION` holds one row per inspection. Its key is the record (`SERV_PROV_CODE`, `B1_PER_ID1..3`) plus `G6_ACT_NUM`. Whether `G6_ACT_NUM` is unique beyond one record is still Q-7.
- **Completed** means a result was recorded: `INSP_RESULT_TYPE` is APPROVED or DENIED. Never infer it from the disposition: Accela files Failed, No Access, Not Ready and others under "Insp Cancelled" with result type DENIED.
- **Pending** in the issued summary means `G6_STATUS = 'Scheduled'` with no result type. Rescheduled rows are excluded; cancelled rows (no result) are left out of the completed list.
- `G6_ACT_DD` is the scheduled date and `G6_COMPL_DD` the inspection (result) date.
- `G6ACTION` carries `GA_FNAME` / `GA_LNAME`. **Whose name this is (assigned inspector or result author) is unverified for routes (Q-3).**

None of this establishes route order, the assigned inspector's ID, the address the spreadsheet prints, or the spreadsheet's population.

## Schema and meaning

| Fact | Verified mapping / Unknown | Evidence date and safe reference |
|---|---|---|
| Source database role/class | Live Accela through `ERDBPROD`, as the existing inspection queries | Existing queries; DBA to confirm for this population |
| Table/view/schema names and join path | Candidate: `dbo.G6ACTION` joined to `dbo.B1PERMIT` on the CAP tuple; address source Unknown (Q-6) | |
| One row represents | One inspection (candidate); "stop" versus several inspections in one visit is Q-9 | 6.33 discovery |
| Permit agency/internal key and public number | `SERV_PROV_CODE`, `B1_PER_ID1..3`; public number `B1_ALT_ID` (alias only) | Existing queries |
| Subject key, attempt/result/event key and parent | Candidate `G6_ACT_NUM` within the record (Q-7); parent = CAP tuple | 6.33 discovery |
| Join cardinality / duplicate handling | Unknown (Q-9); duplicate composite keys fail the source (plan 7.2) | |
| Required work versus scheduled work/results | Scheduled/completed rules partly known (above); route membership Unknown (Q-4) | |
| Current assignee versus actor/result author | Unknown (Q-3) | |
| Route order | Unknown (Q-2) | |
| Date/timezone/NULL/correction semantics | Unknown; operational date is America/Chicago (plan 7.5) | |
| Source schedule and verified watermark | Live source assumed; no watermark (fetch time is not one) | |
| Intended-role access and remote identity guarantees | Unknown | |
| Encryption/certificate guarantee (X1 where applicable) | Record the source's applicable decision (R-SP-6); not inferred | |

Draft columns (plan 7.2). All are **unverified** until the rows above are filled in:

| Column / semantic field | SQL type and length | Nullable? | Meaning / authority | Key or relationship | Sensitive? |
|---|---|---|---|---|---|
| Agency | Unknown | No | Fixed MADISON | Key part | No |
| InspectionId | Unknown | No | Inspection number | Key part (Q-7) | No |
| RecordID | Unknown | No | Public permit number | Alias of the CAP tuple | No |
| AccelaID1/2/3 | Unknown | No | CAP tuple as text, zero padding kept | Key part | No |
| ScheduledDate | Unknown | No | Must equal the bound date | Scope | No |
| InspectorId | Unknown | Yes (unassigned) | Assigned inspector user ID (Q-3) | Model lookup | Internal staff ID |
| InspectorFirst/Last | Unknown | Yes | Display name (Q-3) | Display only | Internal staff name |
| RouteOrder | Unknown | Yes | Inspector-set order (Q-2) | Calculation order | No |
| Address | Unknown | Yes | Display and model-input address (Q-6) | Distance lookup | Case data |
| InspectionType / InspectionCategory | Unknown | Yes | Raw text (Q-5) | Normalization | No |
| Status / ResultType | Unknown | Yes | Raw status and result (Q-4) | Membership, display | No |

Do not infer lateness, arrival or completion from a projected time. Do not infer that an inspection is missing because a permit has no row.

## Normalization notes for Q-5 and Q-6

The engine reproduces the model lab's loader on the spreadsheet text it receives (`arrival_engine.py`). Two differences between the spreadsheet path and a SQL path need checking against archived spreadsheets:

- **Blank-like text.** The old path reads the sheet with pandas, which turns cells such as `N/A`, `NA`, `NULL`, `None`, `#N/A` and `nan` into blanks before the loader sees them. SQL returns that text as written. The engine treats only blank and `nan` (any case) as unusable, as the loader does after pandas. If real types or addresses use the other spellings, record the decision here before IA1 maps them.
- **Spreadsheet formatting.** Excel may have reformatted route orders and IDs, for example `2.0` for `2`. The engine reads orders as the loader does (`float`, then truncation). Record the raw SQL type of the order column.

## Coordinates and actual times (2026-12-13, counts only)

Over the same four weeks of routed stops (2,362), read live through ERDBPROD:

| Field | Filled | Note |
|---|---|---|
| `B3ADDRES.B1_X_COORD` / `B1_Y_COORD` (primary address first) | 2,243 (95%) | X 771k–859k, Y 456k–516k: a city grid in US feet (Dane County's coordinate system; about 17 × 11 miles). Used from 6.71 for leg distances. |
| `G6ACTION.LATITUDE_COORDINATE` / `LONGITUDE_COORDINATE` | 0 | Not used. |
| `G6ACTION.G6_COMPL_DD` + `G6_COMPL_T2`/`T1` | 2,332 (98.7%) | The actual inspection date and time. `T2` holds the time and `T1` AM/PM, as the "Inspection Data - Actual Results" report (the model's actuals source, AccelaReporting base tables `B1PERMIT`/`G6ACTION`) combines them. Entered after the visit, often the next morning: suited to calibration, not to same-day re-projection. |
| `G6_START_TIME` / `G6_END_TIME` | 0 | Not used. |

The actuals report filters: `REC_STATUS = 'A'` on both tables, status not Rescheduled or Scheduled, `B1_PER_GROUP = 'Permitting'`, types Building and Zoning, by completion date.

**Actuals query, verified on a city PC (2026-12-13):** `INSPECTION_ACTUALS_SQL` (6.72, view `inspection_actuals`), `sql_dev check inspection_actuals --live --param date=2026-12-11`: ok, 96 rows, 20 columns, no problems, 5.6 s, `query_sha256` `61d545a1…`. The recorded time marks roughly when the inspector was at the site (give or take a few minutes, maintainer); it is never read as a drive or a start/finish stamp.

## Query and request contract (built in 6.70, IA1)

- **Fixed query:** `ROUTE_DAY_SQL` in `report_scripts.py` through `remote_batch`/ERDBPROD. SELECT-only, with one typed bound date (`@p_date`). It reads `V_INSPECTION` joined to `V_RECORD`, `RECORD_TYPE_TYPE = 'Building'`, `ROUTE_ORDER IS NOT NULL`, the scheduled date on that day: the route sheet's population (Q-1). The address is `ROUTE_ADDRESS_SQL`: the sheet's format, primary address first (Q-6 measurements above).
- **Registration:**
  - `DATABASE_VIEWS["route_day"]` with `"reader": "server"` (only the server's arrival service reads it; the page has no URL for it) and `_SQL_REPORTS` entry `DashboardRouteDay` / `RouteDay`, with `omit_null=False`.
  - Probe: `db_route_day_live`, counts only, today's population.
  - `docs/SOURCE_MANIFEST.json` regenerated.
- **Required / nullable:** only structural identity and `ScheduledDate` are required. The projection inputs are nullable columns. A complete empty answer is valid.
- **Population:** the complete route population for one date, independent of review presence and the issued-summary window (R-RD-1).
- **Stable ordering:** InspectorId, then numeric RouteOrder, then inspection number (the tie rule above, R-RD-7).
- **Limits (initial):** 2,000 rows, 2 MiB and 400-character values, with a 60 s timeout (four weeks held at most a few hundred stops a day). An over-budget answer fails whole and is never truncated (R-RD-8).
- **Cache:** date-scoped identity with the existing typed binding and scope-aware cache.
- **Times:** `arrival_times` ships `on` (maintainer's request); times appear once a model pack is published. `off` keeps route order only.
- **Switch:** `arrival_routes = live` in `launcher_settings.ini` (or `PERMIT_DASH_ARRIVAL_ROUTES=live`) The release ships `live` (the maintainer's choice, 2026-12-13); a computer can set `off` in its own `settings.ini`.

### Still to verify on a city PC

1. Done 2026-12-13: `python tools/sql_dev.py check route_day --live --param date=2026-12-11` answered `ok` on a city PC. It returned 83 rows (the same as the SSMS count of routed stops for that day), all 16 columns and no contract problems, in about 19 s. The query SHA-256 starts `5504357d19063d35`, matching 6.70. That is inside the 60 s timeout. The first read of a day is slow, and later reads come from the cache. If mornings run close to the timeout, measure again before raising it. Re-checked 2026-12-13 after the 6.71 coordinate change (6.72 kit): `ok`, 83 rows, all 18 columns (X and Y added), no problems, 6.9 s, query SHA-256 `3fff01c080d7d9bc`.
2. Q-7: on a workday morning after routes are set, compare about 20 stops on the Inspections board with Accela's Inspections screen (inspector, order, address, type).

## Discovery steps (DEV1, manual, on the authorized city workstation)

Follow [SQL_DEVELOPMENT_LOOP.md](SQL_DEVELOPMENT_LOOP.md). These read catalog metadata only and return names and types, never rows:

```powershell
python tools/sql_discovery.py columns dbo G6ACTION --live --linked
python tools/sql_discovery.py keys dbo G6ACTION --live --linked
python tools/sql_discovery.py refs dbo G6ACTION --live --linked
python tools/sql_discovery.py search ORDER --live --linked
python tools/sql_discovery.py search SEQ --live --linked
```

Record the candidate route-order, assigned-inspector-ID and address columns here as candidates. Then confirm their meanings with the Accela owner (Q-2, Q-3, Q-6) before any query uses them. Compare 20 stops against Accela and the day's spreadsheet (Q-7). Counts for Q-9 need a reviewed counts-only probe query added to the kit; no such query exists yet.

## Software proof versus real-source acceptance

| Evidence category | Result / Unknown | Safe reference |
|---|---|---|
| Metadata fixture / dictionary complete | Unknown | |
| Parameter validation and actual binding tests | Pass (synthetic, 6.70) | `tests/test_route_day_source.py` |
| Scoped cache/late-response/coverage tests | Unknown (IA1/IA2b) | |
| Adapter identity, lifecycle and subject tests | Unknown (IA1) | |
| Shared-view/detail/notes browser tests | Unknown (IA1) | |
| Synthetic maximum load/memory budget | Engine: 300 synthetic stops in about 5 ms (Linux CI box), IA2a | `tests/test_arrival_engine.py` |
| Engine parity with the reference Predictor (synthetic) | Pass: 24 cases, minutes within 1e-9, text exact (IA2a) | `tests/fixtures/arrival/` |
| Actual SQL query execution / plan / permission checks | Pass 2026-12-13: city PC, one past day, 83 rows, about 19 s | `sql_dev.py check route_day --live` |
| Intended account and source freshness verification | Unknown | |
| Representative Accela comparisons and business rules | Unknown | |
| Feature enabled / trial / accepted decision | Not enabled; SA18 pending | |
