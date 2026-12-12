# Inspections section: projected inspector arrival times (plan)

*Written 2026-12-12. Status: **plan only, nothing built.** This file holds
the objectives, design, requirements and acceptance criteria. Current status
belongs in [ROADMAP.md](ROADMAP.md) (item IA).*

This plan moves the inspector arrival projection into the dashboard. Today it
is a separate program, run once a day; it moves into the dashboard
and is calculated live.

The day's routes are read straight from Accela, in the order each inspector set.
Arrival times and windows are projected inside the dashboard with the existing,
calibrated model. Building Inspection staff see the result in one place.

How to use this document:

- Requirements carry IDs (`R-…`), decisions `D-…`, open questions `Q-…`,
  risks `K-…` and phases `IA0`–`IA6`.
- The traceability table (section 21) links each requirement to its phase
  and its proof.
- Anything not yet verified against the real system is marked
  **UNVERIFIED** and is assigned to the Phase 0 checklist (section 6).
  Nothing marked UNVERIFIED may be built as if it were known.

Repositories:

- **Dashboard:** `kpbunnow/permit-review-dashboard`.
- **Model lab:** `kpbunnow/inspector-arrival-prediction`, also called "the
  projection repository". It is the current arrival projection program. It
  becomes the back-office model lab (section 12).

---

## 1. Summary

| | Today | After this plan |
|---|---|---|
| Where staff look | An emailed HTML schedule, once a day | The dashboard's new **Inspections** section, plus arrival windows on the permits staff already open |
| Route input | An Excel sheet generated from Accela, emailed, picked up from Gmail between 9:15 and 9:45 | Read live from Accela through the dashboard's fixed, SELECT-only database query, with the user's Windows sign-in |
| When it is calculated | Once, by a scheduled job on a shared machine | In the dashboard page, every time the route is read |
| Calculation | Python `Predictor` (pandas/numpy) | A JavaScript port of the same algorithm. Proven identical to the Python predictor, minute for minute, before any staff use (section 9) |
| Model upkeep | A weekly scheduled calibration job | Recalibrated by hand by the maintainer in the model lab. Published as a versioned **model pack** to the shared update folder |
| Inspector shown as | `BIxxx` code | The inspector's name |
| Audience | Distribution list (and the public schedule) | Building Inspection staff only: front counter and supervisors. Inspectors later (section 20) |
| Email, Power BI CSV, comparison workbook | Produced daily | **Retired** at switch-off (D-3) |
| Route Optimizer | In test only | **Out of scope** (D-4) |

The rule that shapes everything (D-2): **exactly one engine produces the
arrival times staff see.** That engine is the dashboard's. The Python predictor
remains only as the reference that proves the port correct.

---

## 2. Decisions already made

Made by the maintainer on 2026-12-12 unless noted.

| ID | Decision |
|---|---|
| D-1 | The arrival projection is rebuilt inside the dashboard. The two programs are **not** merged; the dashboard takes over the function. |
| D-2 | One engine only. The dashboard computes every arrival time staff see. No other program publishes arrival times once the switch-off (IA6) is done. |
| D-3 | The emailed schedule, the Power BI CSV and the daily comparison workbook are not carried forward. They are retired at switch-off. They can be rebuilt later if a need appears (section 20). |
| D-4 | The Route Optimizer (in test only) is out of scope. Route order is what each inspector sets in Accela. |
| D-5 | Audience: all Building Inspection staff, internal only (front counter, inspectors, supervisors). Never public. The first release targets front counter and supervisors. Inspectors do not use the dashboard yet. Field use (Windows laptops on VPN) may come later. |
| D-6 | Inspector names are shown, not `BIxxx` codes. |
| D-7 | The route is read directly from Accela. The Excel route sheet and its email are no longer inputs. |
| D-8 | Simplicity first. Version 1 projects the current route with the existing model. Re-anchoring to actual progress, late flags, inspector views and automatic recalibration are added only when a need is shown (section 20). |
| D-9 | The projection repository's planned cutover (its gates A–D) is **not** carried out. The old production scripts keep running unchanged until the dashboard has passed its trial (IA5). Then their scheduled tasks are turned off (IA6). The projection repository becomes the model lab (section 12). |

---

## 3. Scope

### In scope (version 1)

1. A live **route-day source**: today's scheduled inspections, per inspector,
   in the inspector's Accela order, read from Accela through ERDBPROD.
2. A **model pack**: the calibrated model in a fixed, versioned, data-minimal
   JSON format. It is exported by the model lab, published to the shared
   update folder, read and checked by the dashboard server, and kept as a local
   last-good copy.
3. A **JavaScript projection engine** that reproduces the Python `Predictor`
   exactly, including every guard and fallback.
4. An **Inspections section** in the dashboard with one view, today's routes.
   - A board grouped by inspector, in route order, with projected arrival,
     earliest and latest time, a low-confidence badge and stop status.
   - Search, filters, sort and print.
5. An **arrival badge** on permits that have a stop today, in the existing
   views, plus a "Today's inspection" item in Full details.
6. Freshness and trust labels: when the route was read, the model version and
   its calibration date, and plain warnings for each degraded state
   (section 10.6).
7. A `--diagnose` check for the route source and the model pack (counts and
   facts only).
8. Model-lab tooling: the pack exporter, the parity test vectors, the trial
   comparison tool and the recalibration runbook (section 12).
9. A trial period against the old emailed schedule (IA5), then switch-off of
   the old scheduled tasks (IA6).

### Out of scope (version 1)

Each item can be planned separately later (section 20).

- The Route Optimizer, or any editing of route order in the dashboard.
- Re-anchoring projections to the actual progress of the day.
- "Running late" alerts, notifications and email.
- Views for inspectors, and any phone or tablet layout beyond the dashboard's
  existing responsive rules.
- Days other than today: no tomorrow view, no history browser.
- Automatic or scheduled recalibration; on-demand geocoding of new addresses.
- An accuracy and coverage panel in Metrics.
- Power BI, CSV export of projections and the comparison workbook.
- Any public output.

---

## 4. Users and what they need

| ID | User | Need | Version 1 answer |
|---|---|---|---|
| U-1 | Front counter | "When will the inspector be at my site today?" asked by phone or at the counter, by permit number or address | Search by permit or address. The permit's row and Full details show "Inspection today: projected 10:40 AM (10:05–11:55)", the inspector's name and the stop's position |
| U-2 | Front counter | "Who is inspecting my site today?" | Inspector name on the stop |
| U-3 | Supervisor | "What does each inspector's day look like?" | A board: one group per inspector with stop count, first and last projected times, a low-confidence flag, and stops in route order |
| U-4 | Supervisor | "Is anyone's route not set yet, or odd?" | Clear states: route not ordered yet, duplicate order numbers, unknown inspector (model averages used), stops with no usable address |
| U-5 | Anyone | "How current is this?" | Route read time ("live"), model version and calibration date, and a stale-model warning |
| U-6 (later) | Inspectors | Their own route on a field laptop | Not in version 1 (D-5) |

### User stories with acceptance criteria

- **US-1.** As front counter, I type a permit number and see whether it has an
  inspection today and its projected window.
  - **Accepted when:**
    - the permit's row shows the badge;
    - Full details shows the stop;
    - the board scrolls to and highlights the stop;
    - a permit with no stop today shows nothing new;
    - a permit with two stops today shows both.
- **US-2.** As front counter, I type an address and find the stop.
  - **Accepted when:** search matches the stop's address as the dashboard
    already matches addresses (`ADDR_LINE` behaviour), case-insensitive.
- **US-3.** As supervisor, I see every inspector's route for today in route
  order, with names.
  - **Accepted when:**
    - every scheduled, non-cancelled stop appears exactly once, under its
      inspector, ordered by Accela route order;
    - the group header shows the name, stop count and first to last projected
      time.
- **US-4.** As anyone, I am never shown a projected time that the model cannot
  stand behind, without a warning.
  - **Accepted when:** every degraded state in section 10.6 shows its message,
    and no stop shows a time silently computed from fallbacks the user is not
    told about.
- **US-5.** As anyone, I can print the board.
  - **Accepted when:** printing shows every listed stop and the active filters,
    with no page navigation chrome.

---

## 5. The current system (as is): facts this plan relies on

Facts read from the projection repository at commit `b395e3e` (2026-11-28).
Section 9 restates each one exactly where the port depends on it.

1. **Input.** The route sheet has these columns:
   - `Inspector_ID`, `Route_Order`, `Permit_Number`, `Site_Address`,
     `Inspection_Type`, `Inspection_Category`, `T_ID1`, `T_ID2`, `T_ID3`.
   - Columns are auto-detected by keyword.
   - The CAP IDs are read as text so their zero padding survives.

   Rows are dropped when:
   - the inspector ID does not start with `BI` (after upper-casing);
   - the route order cannot be read as a number;
   - the site is blank;
   - the inspection type is blank.

   A fractional route order is truncated toward zero, with a warning.
2. **Normalization.**
   - The inspection type goes through `TYPE_MAP` (upper-case lookup),
     otherwise `str.title()`.
   - The category comes from the sheet's category column through
     `CAT_CONSOLIDATION` when present. Otherwise it is derived from the type
     and inspector (`derive_cat`).
   - Addresses are upper-cased. The geocode lookup key is `address_key`
     (section 9.5).
3. **Order.** Stops are grouped by inspector, then sorted by `route_order`
   with Python's stable sort, so equal orders keep sheet order. A warning
   reports duplicate, zero or negative orders.
4. **Model.** The model is `model_core.json`, model `v10`, calibration
   `split_v3` (schema 3). It contains:
   - lookup tables `TL1`–`TL4` and `FL1`–`FL3`, as lists of records;
   - globals `gTm`, `gTs`, `gFm`, `gFs` and `confidence_z`;
   - a per-inspector `calibration` block;
   - a sibling `geocode_cache.json`, keyed by `address_key` text, holding
     `[lat, lon]`.

   The model file also carries `feedback_residuals` (actual addresses and
   arrival times) and `feedback_stats`. The predictor does not use them.
5. **Known inspectors.** There are twelve (`INSP_CAT`), in three categories:
   Building, Electric and Plumbing. An unknown inspector is projected with
   global averages and produces a warning.
6. **Output.** For each stop, the output has:
   - the projected, earliest and latest time as `h:mm AM` text;
   - a `low_confidence` flag (routes of 1 to 5 stops);
   - the permit, which links to Accela only when all three CAP IDs are
     present.
7. **Operating window.**
   - First stop: floored at 8:00 AM (`START_MIN = 480`).
   - Last stop: at most 3:15 PM (`END_MAX = 915`), enforced by compression.
   - Earliest: floored at 8:00 AM (`EARLIEST_FLOOR = 480`).
   - Latest: capped at 4:15 PM (`LATEST_CAP = 975`).
8. **Learning loop.** Actuals come from the SSRS report "Inspection Data -
   Actual Results" (`/Prod/Local/Building Inspection/Permits/...`, Windows
   integrated authentication). They are merged into `residuals.json`, and
   calibration is refitted from the whole buffer (`ia-feedback`).
   Walk-forward validation (`ia-validate`) is the accuracy evidence. The live
   data folder is on `\\FPS2\DATA2\Common\Kyle\Projected Route\InspectionAutomation`.
9. **Production.** Production runs the old flat scripts and is untouched by
   the projection repository. Its daily task polls Gmail, projects, emails
   and writes the Power BI CSV. Its actuals and calibration jobs run under a
   service account.

Facts from the dashboard (v6.64):

- **Runtime.** Each staff PC runs its own dashboard. The server is stdlib
  Python on `127.0.0.1` only; the page is one built HTML file.
- **Data.** Everything is read with the user's Windows sign-in. Database
  views are fixed, registered, SELECT-only queries (`DATABASE_VIEWS`,
  `_SQL_REPORTS`, `DB_PROBES`; recipe: [SQL_SOURCE_RECIPE.md](SQL_SOURCE_RECIPE.md)).
- **Inspections already read.** The dashboard already reads Accela
  inspections (`dbo.G6ACTION`) live through ERDBPROD:
  - `ISSUED_INSPECTIONS_SQL`: counts, next scheduled date and latest result
    per issued permit;
  - `INSPECTIONS_SQL`: completed inspections on one permit, with the
    inspector's first and last name (`GA_FNAME`, `GA_LNAME`).
- **Record identity.** Records are identified by Accela ID
  (`B1_PER_ID1/2/3`, read as `T_ID1`... through `CONFIG.ACCELA.ID*_FIELDS`)
  and record number (`B1_ALT_ID`).
- **Install and update.** The desktop app installs into
  `%LOCALAPPDATA%\PermitDashboard\`. It updates from a shared folder
  (`update_source` in `launcher_settings.ini`) into `versions/<number>/` and
  switches `current.txt`.

---

## 6. Phase 0: facts to verify on a city PC before building (IA0)

Each item must be answered and recorded in the IA0 intake (a filled-in
[SQL_SOURCE_INTAKE_TEMPLATE.md](SQL_SOURCE_INTAKE_TEMPLATE.md) named
`docs/SQL_INTAKE_IA_ROUTE_DAY.md`) before IA1 starts. Real rows never enter
the repository. Record meanings, counts and column names only.

| ID | Question | How to answer | Blocks |
|---|---|---|---|
| Q-1 | Which Accela report, ad hoc report or screen produces the Excel route sheet, and what is its exact query or definition? | Ask the report owner or Accela administrator. Export the report definition, or record the ad hoc report's fields and filters. Keep `.rdl` files out of the repository. | IA1 |
| Q-2 | Which Accela table and column hold the **route order** each inspector sets? Its type? Value when not yet set? Does it change when an inspector reorders during the day? | `tools/sql_discovery.py dictionary` on `G6ACTION` (and any table Q-1 names), checked against one inspector reordering a test route | IA1 |
| Q-3 | Which column holds the inspector's Accela **user ID** (the `BIxxx` value), and which hold the first and last name? | Dictionary plus the Q-1 definition | IA1 |
| Q-4 | Which rows make "today's route": scheduled date column, status values (Scheduled, Rescheduled, Cancelled, resulted)? Is a stop resulted today still on the sheet? | Q-1 definition; counts by status for a recent day | IA1 |
| Q-5 | Do the inspection **type** values in the database exactly equal the sheet's `Inspection_Type` before normalization? Same for category. | Compare distinct values over four weeks: database against archived route sheets. Counts only. | IA1, IA3 |
| Q-6 | Does the database **address** equal the sheet's `Site_Address`, character for character, after `address_key`? (The dashboard's `ADDRESS_LINE_SQL` appends `, #unit`, which `address_key` does not strip; the sheet's format is UNVERIFIED.) | Compare `address_key(db)` with `address_key(sheet)` over four weeks. Report the match rate and which pattern differs. | IA1, IA3 |
| Q-7 | Are `T_ID1/2/3` exactly `B1_PER_ID1/2/3` of the inspected record? Is the permit number `B1_ALT_ID`? | Spot-check 20 stops against Accela | IA1 |
| Q-8 | When during the morning are routes final? At what time is the Excel sheet generated today? | Ask supervisors; read the old system's logs (`route_download_dir` file times). | IA2 (states), IA5 (trial timing) |
| Q-9 | How many stops per day (median, maximum) and per inspector (maximum)? | Counts over four weeks | IA1 (budgets) |
| Q-10 | Can every staff PC read `<update_source>\arrival_model\`? | Check from two staff accounts | IA2 |
| Q-11 | Does the inspector list equal the twelve in `INSP_CAT`? Any new, departed or renamed inspector IDs? | Distinct user IDs over eight weeks against `INSP_CAT` | IA2, operations |
| Q-12 | Who in the department relies on the emailed schedule or the Power BI table today, and has agreed to their retirement? | Maintainer asks; record names of the groups (not people) in the IA6 record | IA6 |
| Q-13 | Does a contractor or member of the public receive the schedule today (the HTML calls itself "public")? If yes, who tells them it ends? | Maintainer | IA6 |

**Exit criterion for IA0.** Q-1 to Q-7 and Q-9 answered and recorded, and
the meaning of every route field in section 7.2 verified with its source
owner. Q-8 and Q-10 to Q-13 may be answered during IA1–IA5 but block the
phase listed.

---

## 7. Route-day data source (IA1)

### 7.1 Requirements

- **R-RD-1.** A database view `route_day` returns one row per inspection
  scheduled for the requested date that the route definition (Q-1) includes,
  with the fields in 7.2.
- **R-RD-2.** The query is fixed text in `report_scripts.py` (`ROUTE_DAY_SQL`).
  - It is a copy of the verified route definition (Q-1), SELECT only.
  - It runs through `remote_batch` on ERDBPROD.
  - It has one bound `date` parameter. It never names a column from a request.
- **R-RD-3.** The view's contract is registered in `DATABASE_VIEWS` as below
  and validated by `SOURCE_CONTRACT`. `docs/SOURCE_MANIFEST.json` is
  regenerated.
- **R-RD-4.** A count-only probe `db_route_day_live` counts today's rows
  (`--diagnose --database`).
- **R-RD-5.** No contact or personal fields beyond the inspector's first and
  last name. A test refuses `c.*`-style selects and personal columns, as
  `tests/test_issued_contacts.py` does.
- **R-RD-6.** An empty answer is valid: a weekend, a holiday, or before routes
  are entered. The page explains it; it is never an error.
- **R-RD-7.** Rows are ordered by inspector user ID, then route order, then a
  stable tie-break. The tie-break is the inspection's own ID (`G6_ACT_NUM`),
  unless Q-1 shows the sheet uses another order.

### 7.2 Fields

Logical names are the XML column names the page reads. "Sheet column" is
today's Excel column, used for the trial comparison.

| Column | Meaning | Required | Sheet column | Accela source |
|---|---|---|---|---|
| `InspectionId` | The inspection's own ID; the row key | yes | none | `G6ACTION.G6_ACT_NUM` (already read by `INSPECTIONS_SQL`) |
| `RecordID` | Permit number | yes | `Permit_Number` | `B1PERMIT.B1_ALT_ID` (Q-7) |
| `AccelaID1`, `AccelaID2`, `AccelaID3` | Accela record ID, kept as text with zero padding | yes | `T_ID1`, `T_ID2`, `T_ID3` | `B1_PER_ID1/2/3` (Q-7) |
| `InspectorId` | The `BIxxx` user ID the model is keyed on | yes | `Inspector_ID` | **UNVERIFIED** (Q-3) |
| `InspectorFirst`, `InspectorLast` | Name shown to staff | no | none | `GA_FNAME`, `GA_LNAME` (Q-3) |
| `RouteOrder` | The order the inspector set | no (null means not ordered yet) | `Route_Order` | **UNVERIFIED** (Q-2) |
| `Address` | Site address as the model's address key expects | yes | `Site_Address` | **UNVERIFIED** format (Q-6) |
| `InspectionType` | Raw type text, before normalization | yes | `Inspection_Type` | `G6_ACT_TYP` (Q-5) |
| `InspectionCategory` | Raw category text, if the route definition has one | no | `Inspection_Category` | **UNVERIFIED** (Q-1, Q-5) |
| `ScheduledDate` | The date the inspection is scheduled for | yes | none (implicit) | `G6_ACT_DD` (Q-4) |
| `Status` | Inspection status text | yes | none | `G6_STATUS` (Q-4) |
| `ResultType` | Result type when resulted | no | none | `INSP_RESULT_TYPE` |

The route definition from Q-1 replaces this table where they disagree. Any
change to this table is recorded in the IA0 intake.

### 7.3 Draft registration (to finalize after IA0)

```python
# serve_dashboard.py — DATABASE_VIEWS (draft; budgets from Q-9)
"route_day": {"report": "route_day", "freshness": "live", "need_rows": False, "schema": 1,
              "role": "records", "load": "with section", "probe": "db_route_day_live",
              "acceptance": "none yet (IA trial: SA18 pending)",
              "required": ("InspectionId", "RecordID", "AccelaID1", "AccelaID2", "AccelaID3",
                           "InspectorId", "Address", "InspectionType", "ScheduledDate", "Status"),
              "columns": ("InspectorFirst", "InspectorLast", "RouteOrder",
                          "InspectionCategory", "ResultType"),
              "grain": "one row per inspection scheduled for the requested date",
              "scope": "inspections on the requested date that the inspection route includes, "
                       "whatever their status; says nothing about other dates or unscheduled inspections",
              "params": ({"name": "date", "type": "date", "required": True},),
              "payload": ROUTE_DAY_PAYLOAD_BUDGET},
```

- **Budget.** `ROUTE_DAY_PAYLOAD_BUDGET` is set from Q-9. Starting point
  until measured: `{"max_rows": 2000, "max_bytes": 2 * 1024 * 1024,
  "max_value_chars": 400}`. That is about four times a heavy day of roughly
  300 stops. Do not copy another view's budget.
- **Execution entry.** The `_SQL_REPORTS` entry follows `issued_inspections`:
  - `ns` / `name` = `DashboardRouteDay`, `tablix` = `RouteDay`, `linked` =
    `ERDBPROD`;
  - label "inspection routes";
  - advice text that says what to ask the database administrator for, and
    that the rest of the dashboard keeps working.
- **Timeout.** `ROUTE_DAY_SQL_TIMEOUT` starts at 60 seconds and is adjusted
  from measured timing.

### 7.4 Which stops are projected (version 1 rule)

| Stop state (from `Status` / `ResultType`, mapping verified in Q-4) | Listed | Counted in the route for projection |
|---|---|---|
| Scheduled, not resulted | yes | yes |
| Resulted today (approved, failed, partial, ...) | yes, marked "done" | yes |
| Cancelled | no | no |
| Rescheduled to another date | no | no |
| No route order yet | yes, in a separate "Not ordered yet" list under the inspector | no |

Why resulted stops still count:
- The model was trained on whole days.
- A stop's workload band comes from the day's total stops.
- Removing finished stops mid-day would change the band and move every
  window for no real reason.

**D-10 (proposed, to confirm in IA2):** this rule, with the consequence that
windows move only when the route itself changes. That means stops added,
cancelled or reordered.

### 7.5 Date

- The page sends today's local date (US Central), the same day the rest of
  the dashboard uses (`STATE.today`).
- Server and SQL treat it as a calendar date with no time zone. That is the
  existing `date` parameter type.
- Version 1 requests only today. A request for another date is valid at the
  server, which helps the trial tool. The page never offers one.

---

## 8. Model pack (IA2)

### 8.1 Requirements

- **R-MP-1.** The model pack is one JSON file in the exact format below. The
  model lab exports it from `model_core.json` and `geocode_cache.json`. It
  contains everything the engine needs and nothing more.
- **R-MP-2.** It is published, not committed. The real pack never enters the
  dashboard repository (Hard rule 7).
  - The model lab writes it to `<update_source>\arrival_model\` as
    `arrival_model_<model_version>_<yyyymmdd>.json`, with a
    `<same name>.sha256` sidecar.
  - It then switches a `current.txt` pointer, written atomically, as releases
    do.
- **R-MP-3.** The dashboard server reads the pack only from that location.
  - The location is a new setting, `arrival_model_source` in
    `launcher_settings.ini`. Default: `<update_source>\arrival_model`.
  - On each read the server checks:
    - the pointer;
    - the size limit;
    - the sha256 against the sidecar;
    - the JSON format, `format`, `schema`, required keys and value types.

    Any failure means "not usable", with a reason category (never a path or
    content).
- **R-MP-4.** Last-good copy. After a successful check, the server copies the
  pack to `%LOCALAPPDATA%\PermitDashboard\data\arrival_model_last_good.json`
  (outside `versions/`, never an installed file).
  - If the shared folder cannot be read, the server serves the last-good copy
    and says so.
  - A pack that fails its checks never replaces the last-good copy.
- **R-MP-5.** The server serves the pack to the page at `/arrival_model.json`
  with headers `X-Dashboard-Model-Version`, `X-Dashboard-Model-Calibrated`
  and `X-Dashboard-Model-Origin` (`shared` or `last-good`).
  - This is the second file the server serves besides the HTML. AGENTS.md
    Hard rule 4 is amended in the same pull request to name it.
  - The server serves data only. It never serves code from the shared
    folder.
- **R-MP-6.** The page checks the same format and schema again, and refuses a
  pack it does not support with a staff-facing message (section 10.6).
- **R-MP-7.** Size limit: 8 MB. That is about eight times the expected size
  (13,000+ geocode keys at about 40 bytes each, plus tables under 80 KB). The
  exporter refuses to write a larger pack.

### 8.2 Format (schema 1)

```json
{
  "format": "DashboardArrivalModel",
  "schema": 1,
  "model_version": "v10",
  "calibration_type": "split_v3",
  "calibration_schema_version": 3,
  "base_fingerprint": "6bc62d4458740c90",
  "exported_at": "2026-12-12T15:04:05-06:00",
  "calibrated_through": "2026-10-07",
  "drift_target_date": "2026-10-11",
  "exporter": {"repo": "inspector-arrival-prediction", "commit": "<full sha>", "tool_version": "1"},
  "constants": {
    "START_MIN": 480, "END_MAX": 915, "EARLIEST_FLOOR": 480, "LATEST_CAP": 975,
    "LOAD_DECAY_RANKS": 4, "MIN_TRANSIT_STD": 5.0, "MIN_FIRST_STD": 15.0,
    "VARIANCE_DAMPEN": 0.7, "CONFIDENCE_Z": 1.15, "BUCKET_STD_SHRINK_K": 8.0,
    "LOW_CONFIDENCE_BANDS": ["1-5"], "LOW_CONFIDENCE_WIDEN": 1.5,
    "GEO_NEAR_MILES": 0.5, "GEO_MID_MILES": 2.0, "STREET_NEAR": 200, "STREET_MID": 1000,
    "EARTH_RADIUS_MILES": 3959, "Z_TARGET_COVERAGE": 0.80
  },
  "vocabulary": {
    "INSP_CAT": {"BIAOL": "Building"},
    "TYPE_MAP": {"FINAL": "Final"},
    "CAT_CONSOLIDATION": {"Building": "Building"}
  },
  "globals": {"gTm": 27.80, "gTs": 24.30, "gFm": 617.71, "gFs": 98.10, "confidence_z": 1.15},
  "tables": {
    "TL1": [{"Inspector_ID": "BIAOL", "PT": "Final", "DB": "far", "mean": 35.31, "std": 16.02, "count": 48}],
    "TL2": [], "TL3": [], "TL4": [], "FL1": [], "FL2": [], "FL3": []
  },
  "calibration": {
    "BIAOL": {"first_stop_offset": 21.2, "drift_offset": -3.0, "per_transit_alpha": -0.1573,
              "per_transit_offset": 0.0, "load_coef": -4.508, "load_ref": 19.96,
              "var_dampen": 0.516, "z_early": 2.16, "z_late": 3.13}
  },
  "accuracy": {"oos_mae_min": 40.1, "real_coverage": 0.811, "validated_through": "2026-10-07"},
  "geocode": {"1 E DAYTON ST": [43.0, -89.0]}
}
```

Values above are illustrative, except the constants, which are today's
values. Rules for the format:

- **Tables** keep each record's key columns and `mean`, `std` and `count`, in
  the **original order**, because lookup takes the first match. Columns not
  used by the predictor (`std_raw`, `trim_dropped`) are dropped.
- **Calibration** keeps only the fields `_cal_params` reads (section 9.4).
  Diagnostics (`icc`, `sigma_*`, `*_days`, `z_source`, ...) are dropped.
- **Not exported:** `feedback_residuals` and `feedback_stats`, which hold real
  addresses and arrival times. The exporter refuses a pack containing any
  other top-level key.
- **Constants and vocabulary** are copied from the model lab's `core/domain.py`
  and `core/tuning.py` at export time. The engine reads them from the pack, so
  dashboard and model lab cannot drift. The engine hard-codes none of them.
- **Geocode** keys are `address_key` text; values are `[lat, lon]` numbers
  within the Madison bounding box (the exporter checks).
- **`calibrated_through`** is the last date in the residual buffer that the
  calibration was fitted on (`drift_ref_date` in the calibration records,
  the same for every inspector). If records disagree, the exporter refuses
  the pack. `drift_target_date` is copied for reference.
- **`accuracy`** is the latest `ia-validate` walk-forward result, shown to
  staff only as "about 8 in 10 arrivals fall inside the window". If it is
  absent, the sentence is not shown.

### 8.3 Freshness rules

- **R-MP-8.** The page shows "Model v10, calibrated through <calibrated_through>".
- **R-MP-9.** If `calibrated_through` is more than `CONFIG.ARRIVALS.MODEL_STALE_DAYS`
  days old (default 21), the board shows a warning (section 10.6). Projections
  still show.

  Reason: the pooled drift correction goes stale. The model lab's runbook
  names "all inspectors off in the same direction" as that symptom.

---

## 9. Projection engine (IA2)

### 9.1 Requirements

- **R-EN-1.** A new partial `src/js/59f-arrivals.js` holds the engine as pure
  functions, ES5 only, with no DOM access.
  - Functions: `arrivalAddressKey`, `arrivalDistanceBand`, `arrivalStopBand`,
    `arrivalLookup`, `arrivalTransit`, `arrivalFirst`, `arrivalCalParams`,
    `arrivalPredictRoute`, `arrivalFormatMinutes`, `arrivalNormType`,
    `arrivalDeriveCategory`, `arrivalPrepareRoute`.
  - Each is added to `EXPORTS` in `tests/js/harness.js`.
- **R-EN-2.** For every input, the engine's output equals the Python
  `Predictor.predict_route` output of the model lab commit named in the pack:
  - projected, earliest and latest text, exactly;
  - the low-confidence flag, exactly;
  - the underlying minutes within `1e-9`.
- **R-EN-3.** Route preparation (`arrivalPrepareRoute`) reproduces
  `load_route_sheet` and `_project_routes` (section 9.3) for database rows.
- **R-EN-4.** The engine never throws on data.
  - An unprojectable stop is returned with a reason: no route order, no
    address, no type, or an inspector ID not starting with `BI`.
  - It is listed under "Could not project" with that reason.

### 9.2 Inputs and outputs

- **Input:** the model pack (8.2), plus a list of route rows (7.2) for one
  date.
- **Output:** for each inspector:

  ```js
  { inspector, name, stops: [ { inspectionId, recordId, ids:[id1,id2,id3],
    address, type, category, routeOrder, rank, status,
    predMin, predSd, earliestMin, latestMin,
    projected, earliest, latest, lowConfidence,
    fallbacks: { inspectorUnknown, firstLevel, transitLevel, distance: "geo"|"street"|"none" } } ],
    unordered: [...], unprojectable: [...], warnings: [...] }
  ```

  `fallbacks` records which lookup level answered and whether the distance
  band came from coordinates or street numbers. It is used for the trust
  labels (10.6) and the trial (IA5), and is shown in Full details as plain
  words.

### 9.3 Route preparation (port of `load_route_sheet` and `_project_routes`)

Applied in this order, per row:

1. `insp = upper(trim(InspectorId))`. If empty or not starting with `BI`:
   unprojectable ("not an inspector route").
2. If `insp` is not in `vocabulary.INSP_CAT`: still projected, flagged
   `inspectorUnknown`, warning "model averages used for <name>".
3. `RouteOrder`:
   - null or blank means **unordered**, listed but not projected.
   - Otherwise parse as a decimal number. If unparseable: unprojectable.
   - Keep `route = trunc(value)` (toward zero, as Python `int()`). Warn when
     fractional.
4. `site = upper(trim(Address))`. If empty or `"NAN"`: unprojectable.
5. Type:
   - If blank: unprojectable.
   - Otherwise `norm_type`: `TYPE_MAP[upper(trim(t))]` if present, else
     Python `str.title()` of the trimmed text. `title()` capitalizes the first
     letter after any non-letter and lower-cases the rest; the port
     reproduces this, including letters after digits and apostrophes.
6. Category:
   - If `InspectionCategory` is present and not blank:
     `CAT_CONSOLIDATION[trim(cat)]`, else `"Building"`.
   - Otherwise `derive_cat(insp, type)`:
     - lower-cased type `hvac` or `new hvac`, or containing `gas`: HVAC;
     - `sewer` or `new plumbing`: Plumbing;
     - `new electrical`: Electric;
     - otherwise `INSP_CAT[insp]` or `"Building"`;
     - then consolidated.
7. **Stops in the route.** Only statuses counted for projection (7.4).
8. **Group and sort.** Group by `insp`. Sort each group by `route` with a
   **stable** sort; ties keep the answer's order, which R-RD-7 fixes.
   Inspectors are processed in sorted order (display order is a separate
   choice, 10.3).
9. **Warnings per inspector:** duplicate route order ("stop sequence is
   ambiguous"), zero or negative order, single-stop route.

### 9.4 Algorithm (port of `Predictor`)

All constants come from `pack.constants`. Minutes are minutes after
midnight, as floating point.

**Calibration** for the route's inspector, taken from the **first stop's**
inspector, as in Python. Missing fields take these defaults:

| Field | Default |
|---|---|
| `first_offset` (`first_stop_offset`) | 0 |
| `drift_offset` | 0 |
| `transit_alpha` (`per_transit_alpha`) | 0 |
| `transit_offset` (`per_transit_offset`) | 0 |
| `var_dampen` | `VARIANCE_DAMPEN` |
| `load_coef` | 0 |
| `load_ref` | 0 |
| `z_early` | `globals.confidence_z` |
| `z_late` | `globals.confidence_z` |

`globals.confidence_z` itself defaults to `CONFIDENCE_Z` when absent.

**Lookup** `arrivalLookup(table, filters)`:
1. Start with every record. For each filter key that **appears in the table's
   columns**, keep records whose value equals the filter value (strict
   equality on strings).
   - A filter key absent from the table's columns is ignored.
   - An empty table has no columns, so every filter is ignored and the table
     yields nothing.
   - The table's columns are the union of keys over its records, as pandas
     builds them.
2. If any record remains, return the **first** as
   `(Number(mean), Number(std), count)`, where `count` is `parseInt(count)`
   when the table has a `count` column, else 1.
3. If none remains, return nothing.

**Std shrinkage**
`shrink(childStd, childN, parentStd)`:
- If `parentStd` is null or `<= 0`, return `childStd`.
- Otherwise `w = childN / (childN + BUCKET_STD_SHRINK_K)`, and return
  `w*childStd + (1-w)*parentStd`.

**Distance band** `dband(a, b)`:
1. Look up `geocode[address_key(a)]` and `geocode[address_key(b)]`.
2. If both are present:
   - `d = haversine` with R = `EARTH_RADIUS_MILES`, using the exact formula in
     9.5;
   - `d <= GEO_NEAR_MILES` gives near, `d <= GEO_MID_MILES` gives mid, else
     far.
3. Otherwise use street numbers: the leading digits of the raw text by
   `^(\d+)` after trim.
   - If either is missing: far.
   - Else `diff = |n1-n2|`: `<= STREET_NEAR` near, `<= STREET_MID` mid, else
     far.

**Workload band** `sband(n)`:
- If `n` cannot be read as a number, use 10.
- Otherwise `int(float(n))`.
- Then `<=5` gives `1-5`, `<=8` `6-8`, `<=11` `9-11`, `<=14` `12-14`,
  `<=17` `15-17`, else `18+`.

**First stop** `first(insp, n)`, with `sb = sband(n)`:
1. Walk the levels in this order:
   - FL1 `{Inspector_ID: insp, SB: sb}`
   - FL2 `{Inspector_ID: insp}`
   - FL3 `{SB: sb}`
2. On the first hit, take `(mean, std, count)`. The parent std is the std of
   the first later level that hits, else `gFs`.
3. Return `mean` and `max(shrink(std, count, parentStd), MIN_FIRST_STD)`.
   The first-stop mean is **not** clipped at 0.
4. If no level hits, return `gFm` and `max(gFs, MIN_FIRST_STD)`.

**Transit** `transit(insp, prevType, fromSite, toSite)`, with
`db = dband(fromSite, toSite)`:
1. Walk the levels in this order:
   - TL1 `{Inspector_ID, PT: prevType, DB: db}`
   - TL2 `{Inspector_ID, DB}`
   - TL3 `{PT, DB}`
   - TL4 `{Inspector_ID}`
2. On the first hit, take `(mean, std, count)`. The parent std is the std of
   the first later hit, else `gTs`.
3. Return `max(mean, 0)` and `max(shrink(...), MIN_TRANSIT_STD)`.
4. If no level hits, return `max(gTm, 0)` and `max(gTs, MIN_TRANSIT_STD)`.

**Route** (for stops sorted as 9.3):
1. Setup:
   - `scale = 1 + transit_alpha`; `n = stops.length`; `sb = sband(n)`.
   - `low = sb in LOW_CONFIDENCE_BANDS`; `widen = low ? LOW_CONFIDENCE_WIDEN : 1`.
2. First stop:
   - `(m0raw, s0raw) = first(stop1.inspector, n)`.
   - `mean0 = max(m0raw + first_offset + drift_offset, START_MIN)`; the floor
     is applied **after** both offsets.
   - `sd0 = s0raw * widen`.
   - `cumVar = sd0^2`.
3. For rank r = 2..n:
   - `(tm, tsd) = transit(stop_r.inspector, prev.type, prev.site, stop_r.site)`;
     `prev.type` is the normalized type.
   - `mean_r = mean_{r-1} + tm*scale + transit_offset`.
   - `cumVar += ((tsd*widen)*scale)^2 * var_dampen`.
   - `sd_r = sqrt(cumVar)`.
4. Load adjustment: if `load_coef != 0`, for every stop add
   `load_coef * (n - load_ref) * max(0, 1 - (rank-1)/LOAD_DECAY_RANKS)`.
5. Invariants, in route order:
   - `mean = max(mean, START_MIN)`;
   - if `mean < prevMean`, set `mean = prevMean`.
6. END_MAX compression: if the last mean is greater than `END_MAX`:
   - with `f0` the first mean: if `f0 >= END_MAX`, every mean becomes
     `END_MAX` and the sds are unchanged;
   - else `span = last - f0`; if `span > 0`, then `k = (END_MAX - f0)/span`,
     and every `mean = f0 + (mean - f0)*k` and `sd *= k`.
7. Window:
   - `earliest = max(mean - sd*z_early, EARLIEST_FLOOR)`;
   - `latest = min(mean + sd*z_late, LATEST_CAP)`.
8. Text: `formatMinutes(m)`. First round `m` with **Python's `round()`, half
   to even**, then clamp it to 0–1439. A missing or NaN value formats as "-". `h = floor(m/60)`, `mm = m % 60`,
   `AM` if `h < 12`, the 12-hour clock with 0 shown as 12, and `mm` padded to
   2 digits, giving "10:05 AM".

### 9.5 Exact-match notes for the port (each needs a test)

| # | Python behaviour | Port requirement |
|---|---|---|
| E-1 | `round()` rounds .5 to the even integer | `roundHalfEven`; JS `Math.round` is wrong for x.5 |
| E-2 | `sorted` is stable | Use a stable sort (index tie-break), never rely on `Array.prototype.sort` stability in old engines |
| E-3 | `int(float(x))` truncates toward zero | `x < 0 ? Math.ceil(x) : Math.floor(x)` |
| E-4 | `str.title()` | A port that matches for letters after digits, apostrophes and hyphens (test vectors: `"o'neil"` → `"O'Neil"`, `"2nd floor"` → `"2Nd Floor"`) |
| E-5 | `address_key` regexes (comma after house number, leading unit number, leading unit letter that is not N/S/E/W) | Same regexes in ES5, with tests copied from the model lab's address tests |
| E-6 | Haversine: `2*R*asin(sqrt(sin²(dlat/2)+cos(lat1)cos(lat2)sin²(dlon/2)))` in radians | Same operation order |
| E-7 | First-match lookup in table order; ignore filter keys absent from the table's columns | As specified in 9.4; test with an empty table and a table lacking a key column |
| E-8 | `count` cast with `int()` | `parseInt`; a table with no `count` column means 1 |
| E-9 | `max(mean, 0)` on transit, not on first stop | As specified |
| E-10 | Load adjustment only when `load_coef` is truthy | `if (load_coef !== 0)` |
| E-11 | Calibration from the first stop's inspector | As specified |
| E-12 | `min_to_str` rounds first, then clamps: `max(0, min(1439, round(m)))`; None or NaN gives "-" | Same order and the same "-" |
| E-13 | Floating-point operation order | Same order of additions and multiplications as Python; no algebraic rearrangement |

### 9.6 Parity proof

- **R-PV-1. Committed vectors.**
  - The model lab generates synthetic vectors with the real Python predictor
    (section 12.3).
  - They are committed to the dashboard as
    `tests/fixtures/arrival/vectors_v1.json`, with a synthetic model pack
    `tests/fixtures/arrival/model_pack_synthetic.json`.
  - `tests/js/arrivals.test.js` requires exact equality (R-EN-2).
- **R-PV-2. Vector coverage.** The vectors cover at least:
  - every workload band, including 1-stop and 25-stop routes;
  - END_MAX compression, including first stop at or after END_MAX;
  - a negative transit offset that triggers the monotonic guard;
  - load adjustment on and off;
  - an unknown inspector;
  - every lookup level and the global fallback;
  - geocoded, street-number and no-number distance;
  - an x.5 rounding tie;
  - duplicate route orders;
  - a fractional order;
  - types needing `TYPE_MAP` and needing `title()`;
  - category present, absent and unrecognised;
  - an empty table;
  - a calibration record with missing fields.
- **R-PV-3. Real-model parity, run locally, never committed.** In IA3 the
  maintainer runs the comparison tool (12.4) with the **real** pack on four or
  more weeks of archived route sheets. Required result: zero differences.

---

## 10. Dashboard integration (IA2–IA4)

### 10.1 Section and view

- **R-UI-1.** A new section in `SECTIONS`: `{ id: "insp", label: "Inspections" }`.
- **R-UI-2.** One view in `REVIEW_TYPES`:
  - id `arrivals`, label "Today's routes", noun "stops";
  - `report: "route_day"`, `loadOnOpen: true`;
  - a new field `layout: "routes"` that selects the route board renderer.
  - **Ids are permanent once shipped**, because saved filters store them.
  - No `if (rt === "arrivals")` branches anywhere. Every difference is a
    declared field of the view or its source, as for the other views
    (AGENTS.md "Adding a view").
- **R-UI-3. Data model.** The route source is a `records` source.
  - Each permit with a stop today is a record. Its stops are a task list
    (`p.arrival_stops`), the pattern Site Plan uses (`taskList`).
  - The board iterates stops grouped by inspector; the other views see the
    same stops through the record.
  - Each stop is attached as a typed subject (`attachSubject`, F-series).
  - Review tasks are never invented (AGENTS.md).
- **R-UI-4. Join to permits.** By record identity (`AccelaID1/2/3`), through
  `offerRecordIdentity`, never by permit number alone.
- **R-UI-5. Track metadata.** A `kind: "record"` track `arr` in
  `REVIEW_TRACKS`, with its selector `arrivals` in `RECORD_SELECTORS`.

### 10.2 Route board (`layout: "routes"`)

- **R-UI-6.** One group per inspector. Its header shows:
  - the inspector name (10.5);
  - stop count, and "first projected 9:05 AM, last 2:50 PM";
  - "Low confidence (short route)" when the route is 1–5 stops;
  - warnings for duplicate orders and model averages.
- **R-UI-7.** One row per stop. It shows:
  - route position ("Stop 3 of 14");
  - address;
  - permit number, linked to Accela through `accelaLinkFor`;
  - inspection type and category;
  - projected time, and the window as earliest–latest;
  - the low-confidence badge (text and symbol, never colour alone);
  - status: "Scheduled", "Done: <result>" or a not-ordered marker;
  - the existing contact bubble for the permit;
  - **Details**, which opens Full details.
- **R-UI-8.** Under each inspector, a collapsed "Not ordered yet (N)" list and
  a "Could not project (N)" list with the reason per stop.
- **R-UI-9. Controls.** These reuse the existing filter bar, chips and saved
  filters:
  - search (address, permit, inspector name, type);
  - inspector filter (multi-select);
  - category filter;
  - status filter (scheduled or done);
  - sort: route order (default), projected time, address by street name (as
    the old schedule's `_street_sort_key`).
- **R-UI-10. Print.** Every listed stop, grouped, with the active filters in
  the heading and the freshness line, and no controls (existing print rules).
- **R-UI-11. Layout.**
  - Accessibility at least equal to the old schedule (WCAG 2.1 AA):
    - real buttons for controls, labelled;
    - status messages in a live region;
    - focus visible;
    - every badge has text.
  - Phone and narrow-window layout follow the existing responsive rules.
    There is no separate mobile design (out of scope).

### 10.3 Order of inspector groups

Order by category (Building, Electric, Plumbing, HVAC), then by inspector
display name. Saved per user with the other saved filters. **Q-14:**
supervisors confirm this order in IA4.

### 10.4 Arrival on permits in other views

- **R-UI-12.** In every view, a permit with a stop today shows a compact badge:
  "Inspection today ~10:40 AM". The badge's accessible text gives the window
  and the inspector.
  - For two or more stops, it shows the earliest one and "+1 more".
  - Clicking the badge opens the Inspections section focused on the stop.
- **R-UI-13.** Full details gets a "Today's inspection" section
  (`DETAIL_SECTIONS`). It shows each of the permit's stops today with:
  - inspector, position, projected time and window;
  - the trust notes in plain words, such as "distance estimated from street
    numbers" or "model averages used: inspector not in the model".
- **R-UI-14.** The route source loads with the Inspections section
  (`loadOnOpen`). Other views show badges only once it has loaded. It is
  loaded at start only if `CONFIG.ARRIVALS.LOAD_AT_START` is true (default
  false, Q-15).
  - Reason: the same reasoning as 6.46 for issued permits. A view must not
    wait on a source it does not need.

### 10.5 Names

- **R-UI-15.** The inspector name comes from `InspectorFirst` and
  `InspectorLast` through `staffName` / `combineStaffNames`, so one person has
  one display name everywhere (see [STAFF_NAMES.md](STAFF_NAMES.md)).
  - If both are blank, the board shows the user ID with "(name not in
    Accela)".
  - `CONFIG.STAFF_DISPLAY_NAMES` can override the name, as for other staff.

### 10.6 States and staff-facing messages

Each state is a test (section 15). Wording follows the dashboard's rule:
**say what to do**.

| State | Where | Message |
|---|---|---|
| Route source loading | Board | "Reading today's routes from Accela…" |
| No inspections today (empty answer) | Board | "No inspections are scheduled for today. On a weekend or city holiday this is expected; otherwise routes may not be entered yet — check again later or use Refresh." |
| Stops exist but none ordered yet | Board | "Today's inspections are scheduled but no route order is set yet. Inspectors set their order in Accela; projected times appear once they do." |
| Some stops not ordered | Inspector group | "N stops are not in this route yet (no route order in Accela). They are listed below and not projected." |
| Route source failed | Board banner | The server's advice for `route_day` plus "Retry". Badges in other views are hidden, never shown stale without a note. |
| Model pack missing or failed checks | Board banner | "Projected times are unavailable: the arrival model could not be read. The routes are shown without times. Tell the dashboard maintainer (Report a problem)." |
| Model pack from last-good copy | Freshness line | "Model v10 (calibrated through 2026-10-07) — using the copy saved on this PC because the shared folder could not be read." |
| Model stale (R-MP-9) | Board banner | "The arrival model was last calibrated on 2026-10-07, more than 21 days ago. Times may run consistently early or late until it is recalibrated. Tell the dashboard maintainer." |
| Unknown inspector | Inspector group | "<Name> is not in the arrival model yet; times use department averages and are less reliable." |
| Low confidence (1–5 stops) | Inspector group and each stop | "Low confidence: short routes vary widely from day to day." |
| Distance from street numbers | Full details trust notes | "Some travel times are estimated from street numbers because an address is not in the model's address list." |
| Duplicate route order | Inspector group | "Two or more stops share a route number in Accela, so their order here may differ from the inspector's." |
| Could not project | List | Reason per stop: "no route number", "no address", "no inspection type", "not an inspector route". |

### 10.7 Freshness line

The line reads, for example: "Routes read 10:02 AM · live · Model v10,
calibrated through 2026-10-07 · about 8 in 10 arrivals fall inside the
window". It uses the existing freshness machinery (`sourceAsOf`, freshness
class).

### 10.8 Refresh

- **R-UI-16.** The route reloads with the dashboard's Refresh button, and
  automatically every `CONFIG.ARRIVALS.REFRESH_MINUTES` (default 10) while the
  Inspections section is open and the window is visible.
  - Projections are recomputed after every reload. Recomputation is
    synchronous and takes under 50 ms for 300 stops (section 18).
- **R-UI-17.** When a reload changes an inspector's route (stops added or
  removed, or order changed), the group shows "Route changed at 10:12 AM;
  times recalculated" until the next reload.
- **R-UI-18.** At midnight, the existing day-change refresh (`startDayRefresh`)
  requests the new date.

### 10.9 Configuration (`CONFIG.ARRIVALS` in `10-config.js`)

| Key | Default | Meaning |
|---|---|---|
| `REFRESH_MINUTES` | 10 | Automatic reload interval while visible |
| `MODEL_STALE_DAYS` | 21 | Days after `calibrated_through` before the stale warning |
| `LOAD_AT_START` | false | Load routes at start for badges in every view (Q-15) |
| `GROUP_ORDER` | `["Building","Electric","Plumbing","HVAC"]` | Inspector group order (Q-14) |
| `SHOW_ACCURACY_SENTENCE` | true | Show the walk-forward coverage sentence when the pack has it |

---

## 11. Server, settings, diagnostics and release (IA1–IA2)

- **R-SV-1.** `ROUTE_DAY_SQL`, `ROUTE_DAY_SQL_TIMEOUT` and the
  `_SQL_REPORTS` / `DATABASE_VIEWS` / `DB_PROBES` entries (section 7).
- **R-SV-2.** Model pack:
  - `arrival_model_source` setting;
  - the `/arrival_model.json` endpoint with its checks and the last-good copy;
  - a single-flight in-memory cache keyed by the pack's sha256, re-checked
    when `current.txt` or the file's modification time changes, and at most
    every 60 seconds.
- **R-SV-3. `--diagnose`.**
  - **Model pack:** present, schema supported, version, calibration date,
    and origin (shared or last-good).
  - **`--diagnose --database`:** `db_route_day_live` gives today's count.
  - Reports never show paths, rows or user names (existing rule).
- **R-SV-4.** "Report a problem" and Support details add:
  - the model version and origin;
  - the route source state;
  - counts: stops, unordered, unprojectable, unknown inspectors.
  - Counts only.
- **R-SV-5. Release files.** If the engine is in the built HTML, no new
  runtime Python file is needed.
  - Any new Python module the server needs (for example
    `arrival_model.py`, the pack checks) is added to `VERSION_FILES`
    (`tools/make_release.py`) and `tests/test_release.py`.
  - No model data is ever in a release package.
- **R-SV-6.** AGENTS.md is updated in the same pull request as each change:
  - the file map row for the Inspections section;
  - Hard rule 4 names the model endpoint;
  - the "Adding a view" notes for `layout`.
- **R-SV-7. Logging.** Log the model version, origin, sha256 prefix and
  check failure category. Never log route rows, addresses or names.

---

## 12. Model lab: changes to the projection repository

The projection repository stops being a production program. Its daily job is
never cut over (D-9); it becomes the back-office model lab.

### 12.1 Decision record

- **R-ML-1.** Update its `ROADMAP.md`, `README.md` and
  `docs/remaining-development-prompt.md`:
  - gates A–D and the cutover are cancelled (D-9);
  - the old production keeps running until dashboard IA6;
  - the package's role is model building, calibration, validation, pack
    export and parity tooling;
  - the Route Optimizer is in test only, frozen.

### 12.2 Pack exporter

- **R-ML-2.** A new command `ia-export-dashboard-model`
  (`reporting/dashboard_pack.py`). It reads `model_core.json` and the sibling
  `geocode_cache.json` from `INSPECTION_HOME`, and writes the pack (8.2) plus
  its sha256.
  - It refuses:
    - a model whose `calibration_type` or schema it does not know;
    - extra top-level keys;
    - geocodes outside the bounding box;
    - a pack over 8 MB.
  - With `--publish DIR` it copies the pack and sidecar into
    `DIR\arrival_model\` and atomically rewrites `current.txt`.
  - It prints a summary (version, calibration date, counts) and never prints
    rows.

### 12.3 Vector generator

- **R-ML-3.** `tools/export_dashboard_vectors.py` builds the synthetic pack
  and the vectors (R-PV-2):
  - from `tools/make_synthetic_route.py` and `tools/make_synthetic_actuals.py`;
  - with `ia-build-model` and a synthetic calibration;
  - by running the real `Predictor` (and `load_route_sheet` semantics for
    route preparation).

  Output is deterministic (sorted keys, fixed float formatting `repr`). It is
  copied into the dashboard's `tests/fixtures/arrival/`.

### 12.4 Comparison tool for the trial

- **R-ML-4.** `ia-dashboard-compare` reads **local files only**:
  - the day's route sheet that the old system saved (`route_download_dir`);
  - the dashboard's `route_day` answer, saved from `/db/route_day.xml?date=...`
    by the maintainer on a city PC;
  - the dashboard's computed projection (saved with a developer action, 13.2);
  - the old production HTML schedule;
  - the real pack.

  It reports, by stop identity (permit + type + inspector + order):
  - **Source parity:** the stop sets of sheet and database are equal, with
    equal order, address key, normalized type and category per stop.
  - **Engine parity:** the Python predictor over the dashboard's route equals
    the dashboard's projection (R-EN-2).
  - **End-to-end:** the dashboard's projection equals the old HTML's
    projected, earliest, latest and low-confidence values.

  Exit code: 0 all equal, 1 differences, 2 a file could not be read. The
  report lists differing stops by masked identity. The full listing is
  written to a local file only.

### 12.5 Recalibration runbook

- **R-ML-5.** Written in the model lab's `docs/operations.md`.
  - **Who and when:** the maintainer, every two weeks, and whenever the board
    shows the stale warning.
  - **Steps:**
    1. Download the "Inspection Data - Actual Results" export for the
       uncovered dates (a browser on a city PC, or `ia-actuals --no-send
       --actuals` input).
    2. Run `ia-feedback --actuals FILE` in the live data folder.
    3. Run `ia-validate` and record its walk-forward coverage and MAE.
    4. Run `ia-export-dashboard-model --publish <update_source>`.
    5. Open the dashboard and confirm the new version and calibration date on
       the freshness line.
  - **Rollback:** point `current.txt` back to the previous pack (kept in the
    folder).
- **R-ML-6. Learning-loop handover at IA6.** Until IA6 the old weekly
  calibration job keeps running and is the only writer of the live model.
  At IA6:
  1. Back up the live data folder.
  2. Stop the old calibration task.
  3. From then on, the maintainer's runs of the new package's `ia-feedback`
     are the only writer.

  The new package's calibration already reproduces the old one byte for byte
  on the reference buffer (its verification record). That evidence is
  re-checked once on the live buffer with `ia-resync --dry-run` before the
  first new-package run.
- **R-ML-7. New inspector or new inspection type.**
  - Until the model is rebuilt, the board shows "model averages used"
    (10.6), and the stop is still projected.
  - The runbook adds:
    - `INSP_CAT` (domain), then `ia-build-model` with recent actuals, then
      `ia-feedback`, then export;
    - for a new type: `TYPE_MAP` if its spelling needs mapping, then a
      rebuild.
- **R-ML-8. New addresses.**
  - Distances for addresses not yet geocoded fall back to street numbers
    (10.6 trust note).
  - The runbook's existing `ia-geocode prepare/process` step, run monthly,
    adds them; the next export carries them.

---

## 13. Developer tooling in the dashboard repository

### 13.1 Fixtures

`tests/fixtures/arrival/`:
- `route_day_synthetic.xml`: an answer with every state in 7.4 and 10.6,
  fake addresses, and permit numbers `SYN-...`;
- `model_pack_synthetic.json`;
- `vectors_v1.json`.

All values are obviously fake (Hard rule 7).

### 13.2 Developer projection export

A hidden developer action, reachable from Support details with the existing
developer setting, saves the page's computed projection for the current date
as JSON: the engine's output, the pack sha256 and the route answer's scope.
`ia-dashboard-compare` reads it. It is never shown to staff by default.

### 13.3 Browser scenarios

A new area file `tools/smoke/inspections.cjs`, added to `AREAS`, covers:
- the board;
- search from another view;
- the badge and Full details;
- each state in 10.6;
- print;
- refresh with a changed route;
- the last-good model;
- stale model;
- a failed source.

---

## 14. Security and privacy

- **R-SP-1.** Hard rule 2 holds: nothing listens beyond `127.0.0.1`. No new
  credential, port, administrator right or scheduled task.
- **R-SP-2.** The route query is SELECT only, fixed text, with a bound date
  (Q2 binding). Request values are never logged.
- **R-SP-3.** The pack contains no actual arrival times and no residuals. It
  does contain inspector IDs and calibration numbers (staff data, internal),
  and addresses with coordinates.
  - It is internal and stored on the department share.
  - It is never published publicly or committed to the dashboard repository.
- **R-SP-4.** Inspector names are shown to internal staff (D-6). Inspector
  data appears only in the dashboard and Support summaries (counts).
- **R-SP-5.** The server serves the pack as data. The page never evaluates
  its content as code. Strings from the pack and the route are rendered only
  through `esc()`.
- **R-SP-6.** A tampered or corrupt pack fails its sha256 or schema check and
  is refused (R-MP-3). The sidecar protects integrity against accidents, not
  against an attacker with write access to the share. Write access to
  `arrival_model\` stays limited to the maintainer, as for releases
  (documented in `docs/DEPENDENCIES_AND_SECURITY.md`).

---

## 15. Testing (each phase's pull requests)

Each pull request runs every command in AGENTS.md "Commands", plus the
following.

| Layer | Tests |
|---|---|
| Python | Contract and manifest for `route_day`. The handler with mocked subprocess: date parameter accepted and refused, empty answer, budget. `ROUTE_DAY_SQL` is SELECT only, fixed and binds one date. Probe present. Personal columns refused. Pack checks: pointer, sha256, schema, size, extra keys, last-good write and fallback, never replaced by a failed pack. Endpoint headers. `--diagnose` lines. No paths or rows in logs. |
| JS unit (`tests/js/arrivals.test.js`) | Every engine function. E-1 to E-13. Every R-PV-2 vector, exact. Route preparation states. Fallback reporting. |
| JS parse | `route_day` parser and its merge into records, identity join, two stops on one permit |
| Render goldens | The board, a group with warnings, the badge, the Full details section (`UPDATE_GOLDEN` only for intended changes) |
| Browser smoke | `tools/smoke/inspections.cjs` (13.3), in Chromium and in Edge on Windows CI |
| City PC (cannot be done in CI) | Probe count. `tools/sql_discovery.py validate --live route_day --param date=<today>`. Share readability from two staff accounts (Q-10). Accela links open the right record for 20 stops (Q-7). |

---

## 16. Phases, entry and exit criteria

Each phase is one or more focused pull requests, each with its own version
bump and changelog entry when staff receive it.

| Phase | Content | Entry | Exit (all required) |
|---|---|---|---|
| **IA0** Facts | Section 6 checklist; `docs/SQL_INTAKE_IA_ROUTE_DAY.md` | This plan accepted | Q-1–Q-7, Q-9 answered and recorded; route fields verified with the source owner |
| **IA1** Route source | `ROUTE_DAY_SQL` and registration, probe and diagnose. Inspections section with the board showing routes **without times**: names, order, status, unordered and unprojectable lists, search and filters. | IA0 exit | Tests green. City PC: probe and `validate --live`. Board matches Accela for 3 inspectors on 2 days (stop set and order). Supervisor walk-through of the board. |
| **IA2** Engine and model | Model lab: exporter and vectors (12.2, 12.3). Dashboard: model pack setting, endpoint, checks, last-good; the engine; times on the board, badges and Full details; every state in 10.6. | IA1 exit; Q-10 answered | Tests green including every vector, exact. Real pack published to the share and read on two staff PCs. |
| **IA3** Offline parity | `ia-dashboard-compare` (12.4). Run over ≥ 4 weeks of archived route sheets with the real pack (R-PV-3), including short, heavy, holiday-adjacent and unknown-inspector days. | IA2 exit | Engine parity: zero differences. Source parity: every difference explained and either fixed in `ROUTE_DAY_SQL` or accepted in writing (for example an inspection added after the sheet was generated). |
| **IA4** Staff pilot | Front counter and supervisors use the section alongside the email. Collect feedback (Q-14, Q-15). | IA3 exit | Pilot feedback recorded; any change requested is made or recorded as later work. |
| **IA5** Trial | 10 consecutive business days. Each morning after the old email arrives, the maintainer saves the dashboard's route answer and projection and runs `ia-dashboard-compare` against that day's sheet and HTML. | IA4 exit | End-to-end parity on every day, or each difference traced to a route change after the sheet was generated (shown by source parity). No unexplained difference. SA18 accepted (17.1). |
| **IA6** Switch-off | Retire the old daily schedule, Power BI and actuals-email tasks. Learning-loop handover (R-ML-6). | IA5 exit; Q-12, Q-13 answered | Old tasks disabled (not deleted) and their definitions exported. Data folder backed up. First maintainer recalibration published and shown on the board. Notice sent to the distribution list. |

### 16.1 Rollback

- **IA1–IA5:** the old system is untouched and keeps running, so rolling back
  the dashboard is a normal dashboard rollback (switch `current.txt` to the
  previous version).
- **IA6:** re-enable the old scheduled tasks from their exported definitions
  (target under five minutes; rehearse once before IA6). The model folder is
  unchanged by the dashboard, so the old tasks resume on the data they left.
  This holds unless a new-package recalibration has run since. Then restore
  the IA6 backup of the data folder first.

---

## 17. Acceptance

### 17.1 SA18: Inspections section and projected arrivals

Recorded with [ACCEPTANCE_RECORD_TEMPLATE.md](ACCEPTANCE_RECORD_TEMPLATE.md)
in [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md).

1. The board lists every scheduled, non-cancelled inspection for today under
   the right inspector, by name, in the inspector's Accela order. Checked
   against Accela for every inspector on two days.
2. Projected times and windows equal the old emailed schedule on every IA5
   day, or each difference is explained by source parity.
3. A front-counter user finds a permit's stop from its number and from its
   address in another view, within the badge and Full details.
4. Each state in 10.6 that occurs in the trial shows its message. The others
   are shown in the browser scenarios.
5. Accela links open the right record (20 stops).
6. The model's version and calibration date are visible, and the
   recalibration runbook has been run once by the maintainer end to end.

### 17.2 What CI and this sandbox cannot prove

Recorded in every pull request's "How it was tested on Windows":

- the real route query and its field meanings;
- share access from staff accounts;
- Accela links;
- parity on real routes;
- staff understanding of the board.

---

## 18. Performance budgets

| Item | Budget | Basis |
|---|---|---|
| Route answer | ≤ 2 MB, ≤ 2,000 rows (until Q-9 measures) | About 300 stops on a heavy day |
| Route query time | ≤ 10 s typical; timeout 60 s | Comparable to `INSPECTIONS_SQL`; measured in IA1 |
| Model pack | ≤ 8 MB; read once per session and when its sha256 changes | 13,000+ geocode keys |
| Projection compute | ≤ 50 ms for 300 stops on a staff PC | About 300 × 4 lookup levels over tables under 120 rows |
| Board render | ≤ 200 ms for 300 stops | Existing list render budgets (`docs/PERFORMANCE.md`) |
| Database load | One route query per open board per `REFRESH_MINUTES` per PC; the server's existing single-flight cache merges concurrent requests on one PC | Small answer; review with the DBA in IA1 |

---

## 19. Risks

| ID | Risk | Effect | Mitigation |
|---|---|---|---|
| K-1 | Database type, category or address text differs from the sheet's | Stops silently use coarser lookups; times differ from today's schedule | Q-5, Q-6; source parity in IA3/IA5; the fallback reporting in the trust notes; the dashboard adopts the sheet's verified definition (Q-1) |
| K-2 | Route order is not stored where the sheet reads it, or is set late | No projection until set; confusion | Q-2, Q-8; the "not ordered yet" states |
| K-3 | Port differs from Python in an edge case | Wrong times staff trust | R-EN-2 exact equality; E-1 to E-13; vectors; 4-week real parity |
| K-4 | Model goes stale after the weekly job stops | Systematic early or late bias | Stale warning (R-MP-9); runbook cadence; calibration date always visible |
| K-5 | Share unreadable | No times | Last-good copy (R-MP-4) with a clear label |
| K-6 | Window movement during the day confuses callers | Front counter gives conflicting times | D-10 rule; "route changed" note (R-UI-17); wording that a time is a projection |
| K-7 | Learning-loop handover corrupts the live buffer | Bad calibration | Backup; `ia-resync --dry-run`; single writer; rollback in 16.1 |
| K-8 | A stakeholder still depends on the email or Power BI | Lost service at IA6 | Q-12, Q-13 before IA6; tasks disabled, not deleted |
| K-9 | Accuracy claims outlive their evidence | Over-trust | The pack's `accuracy` comes from the latest `ia-validate`; sentence hidden when absent |
| K-10 | Two engines diverge in future | Disagreeing numbers | D-2; any change to the Python predictor requires regenerated vectors and a dashboard release before its pack is published; the pack names its exporter commit, and the page refuses a pack whose `calibration_type`/`schema` it does not support |

---

## 20. Later (not version 1; each needs its own plan)

- Re-anchoring to actual progress during the day. Needs a live arrival or
  start time in Accela (UNVERIFIED), a conditional calibration validated
  walk-forward in the model lab, and labels for a current estimate against the
  morning projection.
- "Running late" flags and supervisor alerts.
- Inspectors' "my route" view, on field laptops on VPN.
- Tomorrow's routes as they are being set.
- An accuracy and coverage panel in Metrics from the actuals.
- Automatic scheduled recalibration and pack publishing.
- On-demand geocoding of new addresses (an internet service; needs a separate
  security decision).
- The Route Optimizer, integrated or as a companion.
- A projection export for Power BI, if a need appears.

---

## 21. Traceability

| Requirement | Phase | Proof |
|---|---|---|
| R-RD-1 to R-RD-7 | IA1 | Python contract and handler tests; probe; city-PC validate; IA1 exit check |
| R-MP-1 to R-MP-9 | IA2 | Python pack-check tests; JS pack tests; browser last-good and stale scenarios; IA2 exit check |
| R-EN-1 to R-EN-4 | IA2 | `tests/js/arrivals.test.js`; vectors |
| R-PV-1 to R-PV-3 | IA2 (vectors), IA3 (real) | Vectors exact; `ia-dashboard-compare` over 4 weeks |
| R-UI-1 to R-UI-18 | IA1 (routes), IA2 (times), IA4 (pilot) | Render goldens; browser `inspections` area; pilot record |
| R-SV-1 to R-SV-7 | IA1, IA2 | Python tests; diagnose tests; release test |
| R-ML-1 to R-ML-8 | IA2 (exporter, vectors), IA3 (compare), IA6 (handover) | Model-lab tests; runbook rehearsal |
| R-SP-1 to R-SP-6 | All | Existing invariant tests plus pack and route privacy tests |
| SA18 | IA5 | Acceptance record |

---

## 22. Open questions

| ID | Question | Owner | Needed by |
|---|---|---|---|
| Q-1 to Q-13 | Section 6 | Maintainer with the Accela or report owner | As listed |
| Q-14 | Order of inspector groups | Supervisors | IA4 |
| Q-15 | Load routes at start so badges show in every view (`LOAD_AT_START`) | Front counter | IA4 |
| Q-16 | Should done stops stay on the board all day (D-10), or move to a collapsed "Done" list? | Supervisors | IA4 |
| Q-17 | Recalibration cadence (two weeks proposed) | Maintainer | IA6 |

---

## Appendix A. Glossary

| Term | Meaning |
|---|---|
| Route day | One inspector's ordered inspections for one date |
| Stop | One scheduled inspection on a route |
| Projected arrival | The model's mean arrival time for a stop |
| Window | Earliest to latest projected arrival, about 80% coverage by design |
| Workload band | Route size group: 1-5, 6-8, 9-11, 12-14, 15-17, 18+ stops |
| Low confidence | A route of 1–5 stops: windows widened 1.5 times and flagged |
| Model pack | The exported model, calibration, constants, vocabulary and geocodes the dashboard reads |
| Model lab | The projection repository in its new back-office role |
| Calibration | Per-inspector corrections fitted from actuals (split_v3) |
| Drift | The pooled seasonal correction; goes stale without recalibration |
| Parity | Exact equality of the dashboard's output with the Python predictor's |

## Appendix B. Files this plan adds or changes

**Dashboard (planned):**
- `report_scripts.py`: `ROUTE_DAY_SQL` and probe.
- `serve_dashboard.py`: view, execution entry, pack endpoint, diagnose.
- Possibly a new `arrival_model.py`, plus release lists.
- `launcher_settings.ini`: `arrival_model_source`.
- `src/js/10-config.js` (`CONFIG.ARRIVALS`), `15-review-types.js` (section,
  view, track).
- New `59f-arrivals.js` (engine, parser, merge) and a board renderer partial.
- `75-drawer.js` (detail section), `C5-problem-report.js` (summary),
  `src/styles.css`, `src/template.html`.
- Tests:
  - Python: new `tests/test_route_day_source.py` and
    `tests/test_arrival_model.py`;
  - JS: `tests/js/arrivals.test.js`;
  - fixtures under `tests/fixtures/arrival/`;
  - browser smoke: `tools/smoke/inspections.cjs`.
- Docs: `docs/SQL_INTAKE_IA_ROUTE_DAY.md`, AGENTS.md, ROADMAP.md,
  RELEASE_ACCEPTANCE.md, CHANGELOG.md.

**Model lab (planned):**
- `reporting/dashboard_pack.py` and the `ia-export-dashboard-model` command.
- `ia-dashboard-compare`.
- `tools/export_dashboard_vectors.py`.
- `docs/operations.md` (runbook), ROADMAP.md, README.md.
