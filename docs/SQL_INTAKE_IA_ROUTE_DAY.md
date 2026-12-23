# IA0 intake: inspection route day (`route_day`)

Filled from [the intake template](SQL_SOURCE_INTAKE_TEMPLATE.md) for phase IA0
of the [Inspections plan](PLAN_INSPECTION_ARRIVALS.md#2-ia0--establish-source-facts-first-p0).
**Updated 2026-12-13:** source/query and counts evidence below has been
recorded from a city workstation. The question table distinguishes that scoped
evidence from remaining field, GUI and account checks. No automated review
contacted city services or completed staff acceptance.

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
| Q-2 | The route-order column: its type, what unset, zero and negative mean, how reordering works, and whether completed stops keep their order | **Revised 2026-12-14**. Positive numeric ranks set the order. A blank `G6ACTION.G6_REC_TYP` can also mean the order was cleared on result entry. See the 6.85 evidence below. | |
| Q-3 | The assigned inspector ID/name versus result author | ID mapping checked on one inspector-day (2026-12-13); display names/20-stop comparison pending | Source findings below; Q-7 |
| Q-4 | Scheduled/resulted/cancelled population and later changes | Route-sheet population and sample status counts established 2026-12-13; late-change/snapshot limits remain Q-8 | Source findings below |
| Q-5 | Raw type/category and normalization | Text identical for 2,362 paired stops; vocabulary/edge spelling checks remain | Four-week comparison below |
| Q-6 | Display address and distance inputs | Address format compared; 48 unmatched cases remain. Coordinates present for 95% | Text/coordinate measurements below |
| Q-7 | CAP tuple and permit aliases; whether G6_ACT_NUM is unique only within a record; repeated types and multiple visits (20 stops) | Partly known (below) | |
| Q-8 | When the spreadsheet is extracted, how routes are finalized, known mid-day changes; per-day model/code snapshots or their absence | Partly answered 2026-12-13 (orders set the same morning; below) | |
| Q-9 | Route sizes, duplicates, incomplete inputs and visit grouping | Four-week counts measured: 171 inspector-days, 1–27 stops, no repeated ID; median/completeness checks remain. Same-minute/site grouping approved | Measurements below; plan |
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
repeated across stops and grouped by inspection type. **Correction
(2026-12-14):** this intake said `G6ACTION` has no route-order column; it has
one. The maintainer's copy of the `V_INSPECTION` definition shows
`ROUTE_ORDER = NULLIF(G6ACTION.G6_REC_TYP,'')`: the order is stored in a
column whose name does not say so, and the search here looked only for
order-like names. Its scheduled/estimated time columns were all empty that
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
4 inspectors, and 62 without an order (excluded by the sheet). Some results in that sample retained an order.
The December 14 check below found that this does not hold for every day. A Cancelled row had no order. No Rescheduled rows appear in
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

These earlier findings alone did not establish routes. The newer route-sheet
query, counts and comparisons above now supply scoped evidence; remaining
Q-3/Q-7 checks are still explicit.

## Schema and meaning

The registered `route_day` contract and fixed `ROUTE_DAY_SQL` are the current
software authority. Preserve composite identity even though no repeated
inspection ID appeared in the measured window. The 20-stop parent/assignment
comparison is still pending.

| Field | Current mapped source / meaning | Remaining check |
|---|---|---|
| Agency / AccelaID1–3 | MADISON and `B1PERMIT.B1_PER_ID1..3` (6.85; `V_INSPECTION.T_ID1..3` before, the same columns) | Q-7 parent comparison |
| InspectionId / RecordID | Inspection number / public record number | Do not assume globally unique inspection numbers |
| ScheduledDate / RouteOrder | `G6ACTION.G6_ACT_DD` and `G6ACTION.G6_REC_TYP` (6.85; what `V_INSPECTION`'s `DATE_SCHEDULED` / `ROUTE_ORDER` read); numeric relative order. Cleared when a result is saved (below) | Same-day changes; different-site ties |
| InspectorId | `G6ACTION.GA_USERID` (the inspection record's own inspector, as its name `GA_FNAME`/`GA_LNAME`; 6.83, and only that from 6.85, which is what `V_INSPECTION.INSPECTOR_USERID` read) | Q-3/Q-7 intended assignee |
| InspectorFirst/Last | Joined G6ACTION name fields | Verify names against the assigned user |
| Address | `ROUTE_ADDRESS_SQL`, primary address first, sheet format | 48 unmatched text cases |
| InspectionType / InspectionCategory | Inspection type / **record** category | Edge spelling/normalization checks |
| Status / ResultType | `G6ACTION.G6_STATUS` / `INSP_RESULT_TYPE` (the result type blank while Scheduled, as the view gave it) | Keep full routed population; no added status filter |
| X / Y | Nullable primary-address grid coordinates in feet | 95% observed coverage is not universal |

Raw route fields have named budgets and required identity/date checks. X/Y are
used on the server and are not transmitted in the derived page envelope.
Blank projection inputs retain the stop; incomplete modeled routes receive no
times. Duplicate composite identities fail the full answer.

## Coordinates and actual times (2026-12-13, counts only)

Over the same four weeks of routed stops (2,362), read live through ERDBPROD:

| Field | Filled | Note |
|---|---|---|
| `B3ADDRES.B1_X_COORD` / `B1_Y_COORD` (primary address first) | 2,243 (95%) | X 771k–859k, Y 456k–516k: a city grid in US feet (Dane County's coordinate system; about 17 × 11 miles). Used from 6.71 for leg distances. |
| `G6ACTION.LATITUDE_COORDINATE` / `LONGITUDE_COORDINATE` | 0 | Not used. |
| `G6ACTION.G6_COMPL_DD` + `G6_COMPL_T2`/`T1` | 2,332 (98.7%) | The actual inspection date and time. `T2` holds the time and `T1` AM/PM, as the "Inspection Data - Actual Results" report (the model's actuals source, AccelaReporting base tables `B1PERMIT`/`G6ACTION`) combines them. Entered after the visit, often the next morning: suited to calibration, not to same-day re-projection. |
| `G6_START_TIME` / `G6_END_TIME` | 0 | Not used. |

The actuals report filters: `REC_STATUS = 'A'` on both tables, status not Rescheduled or Scheduled, `B1_PER_GROUP = 'Permitting'`, types Building and Zoning, by completion date.

**Actuals query, verified on a city PC (2026-12-13):** `INSPECTION_ACTUALS_SQL` (6.72, view `inspection_actuals`), `sql_dev check inspection_actuals --live --param date=2026-12-11`: ok, 96 rows, 20 columns, no problems, 5.6 s, `query_sha256` `61d545a1…`. The recorded time marks roughly when the inspector was at the site (give or take a few minutes, maintainer); it is never read as a drive or a start/finish stamp. **6.84:** the query adds `ResultComment` (the inspection's result note, `BACTIVITY_COMMENT` type "Inspection Result Comment", TOP 1 per inspection, trimmed to 300 characters) for Today's routes' Notes column; 21 columns, not yet checked again on a city PC.

## Query and request contract (built in 6.70, IA1)

- **Fixed query:** `ROUTE_DAY_SQL` in `report_scripts.py` through `remote_batch`/ERDBPROD. SELECT-only, with one typed bound date (`@p_date`). From 6.70 to 6.84 it read `V_INSPECTION` joined to `V_RECORD`, `RECORD_TYPE_TYPE = 'Building'`, `ROUTE_ORDER IS NOT NULL`, the scheduled date on that day: the route sheet's population (Q-1). The address is `ROUTE_ADDRESS_SQL`: the sheet's format, primary address first (Q-6 measurements above).
- **6.85: read from `G6ACTION` directly** (joined to `B1PERMIT`), with the view's own rules: both rows `REC_STATUS = 'A'`, `G6_STATUS <> 'Rescheduled'`, `B1_PER_TYPE = 'Building'`, `G6_ACT_DD` on the day, route order `G6_REC_TYP`, record category `B1_PER_CATEGORY` (as the completed-inspections query and the model's training read it). Two reasons, both from the view's definition: `V_INSPECTION` LEFT JOINs `BACTIVITY_COMMENT` twice (request and result comments) without keeping one row each, so an inspection with two such comments came back twice, and `arrival_service.check_rows` refuses a day in which one inspection appears twice; and it is slower than the table it wraps. The completed-inspections query (`INSPECTION_ACTUALS_SQL`) reads the route order and scheduled day from the same `G6ACTION` row too, instead of joining the view.
- **6.85: a result clears the route order.** On 2026-12-14 (maintainer's SSMS check, counts and patterns only) every resulted Building inspection scheduled that day had a blank `G6_REC_TYP`, last updated (`REC_FUL_NAM` / `REC_DATE`) by its own inspector at its result time, while every Scheduled one still had its order, all saved together that morning. So the query also returns a day's inspections whose status is no longer Scheduled, that have a result type, and that have no route order (`arrival_service.order_cleared`). They stay on the board, first in their inspector's list, without a stop number or a projected time, in the order their results were entered; the planned stops count from 1 (D-10) and, since D-08 (2026-12-22), show only times that follow an entered result. No copy of the route order is kept outside Accela (maintainer: "straight out of Accela or not at all"). The cause is being raised with Accela (seen on Android; not yet tested from the web or iOS).
- **7.54: cancelled and rescheduled inspections stay on the day** (D-39). The query no longer leaves out `G6_STATUS = 'Rescheduled'`, and also returns a status containing "Cancel" that has neither a route order nor a result type. The table, joins, date predicate, `TOP (2001)` and one row per inspection are unchanged. An inspection with no status stays out, as before. `arrival_actuals.inspection_called_off` decides by the status, never the disposition. Not yet run on a city PC: how many rows this adds to a day is unknown, and so is whether a cancelled inspection keeps its scheduled date.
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
2. 6.85: run the kit's `route_day` check again (the query changed) and compare a day's count with SSMS: the stops with a route order plus the resulted ones without.
3. Q-7: on a workday morning after routes are set, compare about 20 stops on the Inspections board with Accela's Inspections screen (inspector, order, address, type).

## Discovery steps (DEV1, manual, on the authorized city workstation)

Follow [SQL_DEVELOPMENT_LOOP.md](SQL_DEVELOPMENT_LOOP.md). These read catalog metadata only and return names and types, never rows:

```powershell
python tools/sql_discovery.py columns dbo G6ACTION --live --linked
python tools/sql_discovery.py keys dbo G6ACTION --live --linked
python tools/sql_discovery.py refs dbo G6ACTION --live --linked
python tools/sql_discovery.py search ORDER --live --linked
python tools/sql_discovery.py search SEQ --live --linked
```

Use the catalog commands for unresolved mappings only; do not rebuild verified
source infrastructure. Compare the remaining Q-7 stops with Accela and record
Q-3/Q-5/Q-6/Q-9 deltas. Preserve the dated aggregate measurements above; do not
mark their unmeasured parts complete.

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
| Actual SQL query execution / plan / permission checks | Pass 2026-12-13: route 83 rows / 6.9 s after X/Y update; actuals 96 rows / 5.6 s; scoped execution only | `sql_dev.py check route_day --live` |
| Intended account and source freshness verification | Unknown | |
| Representative Accela comparisons and business rules | Unknown | |
| Feature enabled / trial / accepted decision | Routes and times ship on from 6.70 by maintainer request; SA18 pending | `launcher_settings.ini`; plan |
