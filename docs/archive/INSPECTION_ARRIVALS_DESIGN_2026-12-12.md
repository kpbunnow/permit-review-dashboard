# Archived inspection-arrivals design and requirement IDs

This is the design snapshot before the development review of December 12,
2026. It preserves D-1–D-15, Q-1–Q-17 and every R-… ID for contract and test
traceability. Its implementation statements and proposed file list are
historical, **not current tasks or status**. Use the
[current remaining-work plan](../PLAN_INSPECTION_ARRIVALS.md) and the
[ROADMAP IA register](../ROADMAP.md#authoritative-status-register) for continuing development.

---

# Inspections section: projected inspector arrival times (development plan)

*Written and revised 2026-12-12. **Ready to begin IA0 and isolated synthetic
work; no arrival functionality is implemented or accepted by this document.**
[ROADMAP.md](../ROADMAP.md), item IA, owns the authoritative implementation status.*

This plan brings the arrival projection into the dashboard, with one production
engine and one internal staff reference. The existing projection repository
becomes the model lab. Predictions use the inspector's Accela route order and
the calibrated model; they do not track actual travel or re-anchor to progress.

This revision incorporates the plan/code assessment against dashboard main
`b6bdce7d5989f16088cf112c744c9a9e5af528de` (v6.64) and model-lab main
`b395e3e8b455972523547cd71e0e0453af71acdc`. Repository evidence does not establish
current production parity or real SQL field meanings.

- Requirements keep stable `R-…` IDs, phases IA0–IA6, decisions D-1–D-9 and
  question IDs Q-1–Q-17. Added requirements use new IDs; superseded instructions
  have been consolidated rather than left as competing alternatives.
- D-10–D-15 below are **development defaults selected in this revision** under
  the maintainer's instruction to incorporate the assessment. They are not
  claims that a staff pilot or source-owner acceptance occurred.
- Source facts marked **UNVERIFIED** require the IA0 intake before a live query
  is built. Synthetic contracts, vectors and pure-engine work may proceed in
  parallel; no guessed mapping may reach staff.
- Dashboard: `kpbunnow/permit-review-dashboard`.
- Model lab: `kpbunnow/inspector-arrival-prediction`.

## 1. Summary

| Area | Target |
|---|---|
| Staff reference | New **Inspections** section, cross-view inspection badges and Full details |
| Route input | Fixed, date-bound, read-only SQL through the existing ERDBPROD/Windows sign-in path; no Excel/email dependency |
| Production calculation | A dependency-free Python engine in the existing loopback server; page renders the result |
| Reference calculation | Existing pandas/numpy Predictor in the model lab, used for parity and calibration only |
| Updates | Immutable, versioned model packs on the approved share; validated local last-good copy |
| Population | Today's verified inspection-route population, independent of plan-review presence or the issued-summary window |
| Audience | Internal Building Inspection staff; front counter and supervisors first; field use later |
| Model upkeep | Maintainer-led **weekly** recalibration initially, with backup operator and measured validation |
| Cutover | Old scheduled jobs continue unchanged through the pilot/trial; retire agreed outputs only at IA6 |
| Exclusions | Route Optimizer, public output, writeback, progress-aware ETA, notifications and shared tracking |

This needs no new shared web server, database connection mechanism, database
write permission or dependency-heavy staff installation. It does require a new
stop-based layout, derived-source contract and operational evidence.

## 2. Decisions and revision defaults

| ID | Decision |
|---|---|
| D-1 | Rebuild the arrival function inside the dashboard; do not merge the two whole programs. |
| D-2 | Exactly one production engine generates staff-facing projections. The model-lab Predictor is the reference, not a second publishing engine. |
| D-3 | Retire the daily emailed schedule, Power BI CSV and comparison workbook at IA6 after stakeholder agreement. They are not new dashboard features. |
| D-4 | Route Optimizer remains out of scope. Calculate in Accela's inspector-set order. |
| D-5 | Internal audience only. Front counter and supervisors first; inspector field use later. |
| D-6 | Show inspector names, retaining stable InspectorId for identity and model lookup. |
| D-7 | Read routes directly from SQL; Excel/email are trial evidence only. |
| D-8 | Version 1 is a route-based projection. Re-anchoring, late flags and automatic recalibration require later evidence and scope. |
| D-9 | Do not execute the model lab's old gates A–D production cutover. Existing production remains until dashboard IA6; model lab becomes calibration/validation/export tooling. |
| D-10 | Keep scheduled and completed route members in the full-day calculation. A completed stop may be collapsed visually; a filter never removes it from calculation. |
| D-11 | Use a standard-library Python engine in the local dashboard server. Replace pandas/numpy operations with validated lists/dicts/math and prove parity. No browser calculation engine or staff pandas/numpy dependency. |
| D-12 | Once released/enabled, load today's small route/prediction source independently in the background for all-view discovery. It must not block review/issuance loading. An explicit per-profile opt-out shows “not checked” and offers an on-demand check. |
| D-13 | Retain weekly maintainer recalibration initially. Longer intervals require measured evidence; a 21-day warning is not permission to skip weekly upkeep. |
| D-14 | One displayed row represents one inspection, keyed separately from its parent permit. Compute the full inspector-day route before display filters or sort. |
| D-15 | Proof is snapshot-bound: route, query, engine, normalization and model identities travel together. A date filter is not historical time travel. |

D-11 replaces the original mandatory JavaScript-port design. Native Python
rounding/title behavior reduces cross-language maintenance; it does not remove
the need to prove DataFrame lookup and numeric equivalence. Any later engine
change requires a revised contract and parity evidence, not a second engine.

## 3. Scope

### In scope (version 1)

1. A verified route-day SQL source and count-only probe.
2. A route board that ships first without times (IA1).
3. A strict model-pack exporter/validator and pure server-side prediction engine.
4. A bounded derived prediction API, independent of raw SQL-source validation.
5. Stop-based search, filters, display sorting, print, stable focus and details.
6. Cross-view discovery, badges and “Today's inspection” details, including
   permits absent from active review or the issued-summary population.
7. Explicit unknown/degraded states, freshness, model identity and manual diagnostics.
8. Model-lab vectors, snapshot comparisons, weekly upkeep and rollback runbooks.
9. Prospective pilot and ten-business-day trial before old jobs are disabled.

### Out of scope (version 1)

No route editing, optimization, actual-position tracking, progress-aware ETA,
late flags, notifications, shared staff tracking, public schedule, tomorrow/history
UI, automatic calibration, on-demand geocoding, field-specific mobile design,
Power BI/projection CSV or comparison workbook. Basic responsive and accessible
behavior remains required. New audiences and legal expiration rules keep their
existing separate gates.

## 4. Users and acceptance stories

| ID | User need | Acceptance |
|---|---|---|
| U-1 / US-1 | Find today's inspection by permit | A loaded parent record shows an actionable badge/details; two inspections remain two stops. A cross-view “Check today's inspections” search also finds route-only permits absent from current permit lists. Click focuses the exact stop. A missing badge never silently means “none” when not checked. |
| U-2 | Identify the inspector | Display a normalized name backed by InspectorId; missing name is explicit. |
| U-3 / US-3 | See every inspector's day | Every included inspection appears once under the assigned inspector, in verified route order, with honest stop/permit counts. |
| U-4 | Find incomplete/ambiguous routes | Unordered, unassigned, unprojectable and duplicate-order states are visible, without silently dropping workload. |
| U-5 / US-4 | Understand currentness and reliability | Route date/read age, calculation time, model version/hash/calibration date, degraded state and projection meaning are clear. |
| US-2 | Find by address | Case-insensitive address search; model normalization never overwrites the staff-facing address. |
| US-5 | Print | Print all filtered stops, including rows beyond any rendering cap, group headings, active filters and snapshot provenance. |
| U-6 | Inspector field route | Later; not accepted by version 1 desktop tests. |

Fresh route data does not establish a current ETA. Staff-facing wording must say
“route-based projection; does not account for actual progress.” Do not infer an
actual arrival, lateness or completion from a predicted time in the past.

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
   Walk-forward validation (`ia-validate`) is the accuracy evidence. The live data folder remains local to the existing production installation;
   record its location in the private operations runbook, not in diagnostics.
9. **Production.** Production runs the old flat scripts and is untouched by
   the projection repository. Its daily task polls Gmail, projects, emails
   and writes the Power BI CSV. Its actuals and calibration jobs run under a
   service account.

Facts from the dashboard (v6.64):

- **Runtime.** Each staff PC runs its own dashboard. The server is stdlib
  Python on `127.0.0.1` only; the page is one built HTML file.
- **Data.** Everything is read with the user's Windows sign-in. Database
  views are fixed, registered, SELECT-only queries (`DATABASE_VIEWS`,
  `_SQL_REPORTS`, `DB_PROBES`; recipe: [SQL_SOURCE_RECIPE.md](../SQL_SOURCE_RECIPE.md)).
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

## 6. IA0: verify source facts before live implementation

Create `docs/SQL_INTAKE_IA_ROUTE_DAY.md` using
[SQL_SOURCE_INTAKE_TEMPLATE.md](../SQL_SOURCE_INTAKE_TEMPLATE.md). Record column
names, meanings, counts, query hashes and source-owner conclusions only. Real
rows, names, addresses and exported report definitions remain local.

| ID | Question / evidence required | Owner / blocks |
|---|---|---|
| Q-1 | Obtain the exact query/definition behind the route spreadsheet, including population and tie ordering. Do not infer it from a screenshot. | Report owner / IA1 |
| Q-2 | Verify route-order column, type, unset/zero/negative meanings, reordering behavior and whether completed stops retain their original order. | Accela owner + DEV1 discovery / IA1 |
| Q-3 | Verify assigned inspector user ID and name fields; distinguish assigned inspector from the person recording the result. | Accela owner / IA1 |
| Q-4 | Verify scheduled date, assignment, scheduled/resulted/cancelled/rescheduled rules, and historical mutability. Use status AND result type: a failed/no-access result may carry a cancelled-looking disposition. | Source owner / IA1 |
| Q-5 | Compare raw type/category and normalization against archived spreadsheets. Include blank, NaN-like, Unicode and unknown spellings. | Maintainer / IA1 input mapping |
| Q-6 | Compare model address keys, units/directionals and geocode hit rates with the spreadsheet. Preserve raw display address separately. | Maintainer / IA1 mapping |
| Q-7 | Verify CAP tuple/permit aliases and whether G6_ACT_NUM is unique only within record/agency. Compare 20 stops; verify repeated types and multiple visits. | Source owner / IA1 identity |
| Q-8 | Record spreadsheet extraction cutoff, route-finalization practice and known mid-day changes; obtain per-day model/code snapshots or label their absence. | Supervisor/maintainer / IA3 prospective evidence |
| Q-9 | Measure median/max inspections per day/inspector, duplicate joins and incomplete/unassigned records over four weeks. Confirm what constitutes a stop versus several inspections at one visit. | Source owner / IA1 budgets/population |
| Q-10 | Verify model-share access and last-good behavior from two staff accounts. | Maintainer/IT / IA2 release |
| Q-11 | Compare active inspector IDs with the model vocabulary; confirm departed/new IDs and aliases. | Supervisor/model owner / IA2 |
| Q-12 | Identify staff groups using email/Power BI and obtain retirement agreement. | Maintainer / IA6 |
| Q-13 | Identify any public/contractor recipients and approved end-of-service notice. | Maintainer / IA6 |

**IA0 exit:** Q-1–Q-7 and Q-9 answered, composite identities and row completeness
policy agreed, source fields verified. Q-8/Q-10/Q-11 may run alongside IA1 but
block their listed phases; Q-12/Q-13 block IA6. Do not fabricate answers to close
the gate. The no-Git [DEV1 loop](../SQL_DEVELOPMENT_LOOP.md) is the preferred city-PC
iteration path; start offline, then explicitly run reviewed live checks manually.

**Work that may begin immediately:** synthetic fixtures, pack schema/validator,
reference vector exporter and a pure engine behind a development gate. No city
connection, source-column guess or staff rollout is required for that work.

## 7. Route-day source (IA1)

### 7.1 Requirements

- **R-RD-1.** `route_day` returns the complete verified population for one bound
  date, independent of review presence and the issued-summary date window.
- **R-RD-2.** Fixed `ROUTE_DAY_SQL` in `report_scripts.py`, SELECT-only business
  access through the existing `remote_batch`/ERDBPROD path; one typed bound date.
- **R-RD-3.** Register in DATABASE_VIEWS/_SQL_REPORTS, validate SOURCE_CONTRACT,
  and regenerate SOURCE_MANIFEST. No query/column text supplied by the browser.
- **R-RD-4.** `db_route_day_live` counts the same population; diagnostics are
  count-only and live checks remain explicit city-workstation actions.
- **R-RD-5.** Return named route fields only; no contacts, requester information,
  free-text comments or SELECT *. Inspector ID/name are explicitly in scope.
- **R-RD-6.** A complete empty answer is valid; unavailable, filtered-out,
  incomplete and empty answers are distinct states.
- **R-RD-7.** Stable ordering: InspectorId, verified RouteOrder, full composite
  inspection key as tie-break, unless the spreadsheet definition establishes
  another verified tie-break. Duplicate orders remain flagged.
- **R-RD-8.** Never project a truncated/paginated subset as a whole route. An
  over-budget or structurally invalid answer fails atomically and retains only
  explicitly qualified last-good evidence for the same date.

### 7.2 Fields and incomplete-row policy

| Column | Meaning / validation | Source |
|---|---|---|
| Agency | Agency component, fixed MADISON for this scope | Verified service-provider field |
| InspectionId | Inspection number, not assumed globally unique | G6ACTION.G6_ACT_NUM, Q-7 |
| RecordID | Public permit number; alias, not the inspection key | B1PERMIT.B1_ALT_ID, Q-7 |
| AccelaID1/2/3 | Complete CAP tuple as strings, preserving zero padding | B1_PER_ID1/2/3, Q-7 |
| InspectorId | Assigned inspector user ID; nullable when not assigned | UNVERIFIED, Q-3 |
| InspectorFirst/Last | Display name; nullable | GA_FNAME/GA_LNAME are candidates, Q-3 |
| RouteOrder | Nullable; unset/nonpositive semantics need verification | UNVERIFIED, Q-2 |
| Address | Raw display/model-input address; nullable | UNVERIFIED formatting, Q-6 |
| InspectionType | Raw type, nullable | G6_ACT_TYP, Q-5 |
| InspectionCategory | Raw category, nullable | UNVERIFIED, Q-5 |
| ScheduledDate | Calendar date matching the bound request | G6_ACT_DD candidate, Q-4 |
| Status / ResultType | Raw source status/result; may be blank pending mapping | G6_STATUS / INSP_RESULT_TYPE, Q-4 |

Only structural identity and ScheduledDate are nonblank `required` fields.
Projection inputs (inspector/order/address/type) are declared nullable columns,
not required nonblank values. The current server rejects an entire answer if
any required value is blank, so this distinction is essential.

Missing structural identity or duplicate/conflicting composite keys fails the
source; no synthetic identity is invented. Missing projection inputs keep the
stop visible with a reason. An unassigned stop appears in a separate unassigned
group. For a known inspector, any included member lacking a usable order,
address or type makes that inspector's route **incomplete: no projected times**
until corrected. This conservative version 1 rule avoids inventing workload
bands or skipping a travel leg. An unassigned stop gets no prediction and raises
a board warning that route ownership is incomplete. Route-only presentation
still works, and one incomplete inspector does not block others.

### 7.3 Registration contract

Finalize exact mapped fields after IA0; draft shape:

```python
"route_day": {
    "report": "route_day", "freshness": "live", "need_rows": False,
    "schema": 1, "role": "records", "load": "on demand",
    "probe": "db_route_day_live", "acceptance": "IA trial; SA18 pending",
    "required": ("Agency", "InspectionId", "RecordID", "AccelaID1", "AccelaID2",
                 "AccelaID3", "ScheduledDate"),
    "columns": ("InspectorId", "InspectorFirst", "InspectorLast", "RouteOrder",
                "Address", "InspectionType", "InspectionCategory", "Status", "ResultType"),
    "grain": "one row per agency + CAP tuple + inspection ID",
    "scope": "complete verified route population for one requested date",
    "params": ({"name": "date", "type": "date", "required": True},),
    "payload": ROUTE_DAY_PAYLOAD_BUDGET,
}
```

Raw `/db/route_day.xml?date=YYYY-MM-DD` uses existing typed binding, scope-aware
cache identity and validation. It is the developer source-verification endpoint.
It does not silently add derived columns to the SQL-result contract. Register
namespace/name DashboardRouteDay, tablix RouteDay, linked ERDBPROD and
omit_null=False so nullable column names remain represented. Label errors
“inspection routes” and preserve the rest of the dashboard on failure. Initial
measurement targets are in section 18, not claims of accepted city performance.

### 7.4 Membership, calculation order and identity

- Include scheduled and completed members for the requested day according to
  Q-4. Exclude genuinely cancelled attempts without a result and inspections
  rescheduled away, using the verified source rules.
- Keep completed stops in the calculation even when hidden/collapsed in display.
- `stopKey = subjectId([agency, id1, id2, id3, inspectionId])`; route date belongs
  to snapshot scope. Verify whether a reschedule keeps or replaces InspectionId.
- Same address/type/permit/order does not make two inspection rows one stop.
  Preserve distinct keys and report ambiguous legacy comparison identities.
- Route category is a stop property; mixed-category routes remain one inspector
  group and are not duplicated when category filters change.

### 7.5 Operational date and snapshot

Use **America/Chicago**, including daylight-saving transitions, regardless of
workstation timezone. Do not assume current STATE.today already provides this.
The current day-change handler recalculates retained data; IA must add an actual
new-date request and invalidate yesterday's arrival display.

Use one tested operational-date contract across server and page. Edge's Intl
supports America/Chicago; a bare Windows Python installation does not necessarily
include an IANA zone database. The server must use a tested stdlib-only platform
timezone path (for example Windows' Central Standard Time APIs), rather than add
a tzdata runtime package or silently substitute the workstation timezone. If
the operational date cannot be resolved, report that state and suspend automatic
today claims. Test both platforms with synthetic clocks.

Pin date, request/query/schema identity and route snapshot hash. The server
checks row ScheduledDate against scope. Cache keys, generations and late-answer
checks include date; midnight, sleep/resume and rapid date changes cannot commit
yesterday as today. Historical dates are developer comparison inputs, not an
as-of reconstruction. No tomorrow/history staff UI is added.

## 8. Model pack and distribution (IA2)

### 8.1 Requirements

- **R-MP-1.** One strict, data-only JSON pack exported by the model lab: only
  predictor lookup tables, globals, calibration, constants, vocabulary,
  canonical geocodes, provenance and qualified validation metadata.
- **R-MP-2.** Never commit the real pack. Publish immutable files such as
  `arrival_model_<version>_<date>_<sha-prefix>.json` and SHA-256 sidecar under
  the approved share's arrival_model folder; atomically switch current.txt.
  Refuse an existing name with different bytes; keep prior packs for rollback.
- **R-MP-3.** Server validates pointer containment (one allowed basename, no
  traversal/absolute paths), byte budget, sidecar/hash, strict JSON and full
  nested schema before use. Unknown fields/versions fail closed. Share read
  operations have a bounded deadline; one unavailable share must not consume
  all request threads while waiting indefinitely for UNC I/O.
- **R-MP-4.** Atomically save a validated pack plus integrity/provenance metadata
  outside installed versions as the per-user last-good copy. Revalidate on
  restart. Missing/unreadable/invalid/incompatible shared updates never replace
  it. Serve a compatible validated last-good pack with origin and failure-category
  labels; without one, serve routes without times. Never reuse bad bytes.
- **R-MP-5.** Do not serve the full model/geocode pack to the browser. A bounded
  `/arrival_status.json` returns only availability, compatible contract versions,
  model version/hash, calibration date, origin, validation status and safe error
  categories. Predictions use section 11's derived API.
- **R-MP-6.** Validate engine/model contract compatibility at server and derived
  response schema at page. Unsupported updates retain qualified last-good
  behavior, not plausible-looking numbers from a different algorithm.
- **R-MP-7.** Initial 8 MiB maximum pack size, measured during IA2. Bound table
  rows, key counts and string lengths too. Exporter and reader enforce the same
  budgets; real size/count evidence can revise them before release.
- **R-MP-8.** Show model version, calibration date and a short content hash;
  human version/date alone cannot identify a recalibration.
- **R-MP-9.** Warn when calibration exceeds MODEL_STALE_DAYS (initial 21 days).
  Keep route-based projections qualified as stale; never relabel them fresh.
  Weekly upkeep remains required. Any hard suppression-age policy is a separate
  measured decision before changing this warning-only default.

### 8.2 Schema and compatibility

Schema 1 must declare the following groups; implement a machine-readable schema
and synthetic example in IA2, with no real addresses or inspector identifiers:

| Group | Required contents |
|---|---|
| Identity | format DashboardArrivalModel, schema 1, engine_contract arrival-engine-v1, normalization_contract arrival-input-v1, model_version, calibration_type/schema, base_fingerprint |
| Provenance | Full exporter/reference code commit, exporter version, exact content hash in distribution metadata, exported_at, calibrated_through and drift_target_date |
| Prediction | constants/vocabulary copied from the pinned reference; globals; TL1–TL4/FL1–FL3 records in original order; permitted calibration fields |
| Distance | Canonical address keys and finite in-bounds [lat, lon] values; no online geocoding |
| Optional validation | Method/fidelity, evaluated date range, sample/inspector counts, measured coverage/bias/MAE/window widths, model/reference hashes and validation timestamp |

The dashboard explicitly supports engine/normalization contracts; an exporter
commit is provenance, not proof of compatibility. A change of algorithm,
normalization or constant meaning requires a new contract/version and regenerated
vectors before publishing. Routine coefficient changes need a new content hash,
not necessarily a new engine contract. Mixed staff app versions either accept the
pack explicitly or show compatible last-good/unavailable states.

Allowlisted numeric values must be finite real numbers (reject booleans,
NaN/Infinity and numeric strings). Validate nonnegative standard deviations,
positive shrinkage denominators, bounded integer counts, valid date order,
calibration ranges and coherent time limits. Missing neutral calibration fields
follow the reference defaults; missing lookup columns allowed by reference
semantics remain explicit. Preserve first-match table order; reject conflicting
ambiguous duplicate keys rather than silently reorder them. Use safe dictionaries
for external string keys.

Exclude residuals, actual arrival records and feedback diagnostics. Keep only
fields the engine reads. Export refuses unknown top-level and nested fields.
The exporter takes a coherent locked/read-only snapshot of model and geocodes,
not files being changed by feedback. Last-good read/write and model promotion
are single-flight and tested against concurrent readers and interrupted writes.

### 8.3 Accuracy and freshness

A validation result must be bound to compatible model/engine inputs and identify
its fidelity and sample period. `ia-validate` without explicit actuals can report
later-stop coverage as directional; it is insufficient for the staff accuracy
sentence. Full-fidelity validation supplies matching actual route details and
geocodes. Hide absent, stale, incompatible or insufficient-fidelity claims.

Display the measured historical rate and period, not a hard-coded “8 in 10” from
the target. Do not extend that rate to unknown inspectors or degraded routes.
Parity proves reproduction; prediction quality separately needs coverage, bias,
MAE and useful window-width evidence. Weekly recalibration is the initial
operating cadence: the current pooled drift tuning looks ahead only four days,
so a two-week interval is not assumed acceptable.

## 9. Projection engine (IA2)

### 9.1 Requirements

- **R-EN-1.** `arrival_engine.py` is a pure standard-library module, with no
  DOM, file/network I/O, pandas/numpy or import of the model-lab package.
  Functions cover address normalization, distance/workload bands, table lookup,
  first/transit estimates, calibration, route preparation/prediction and text.
- **R-EN-2.** For supported valid inputs, match the pinned reference Predictor's
  projected/earliest/latest text and confidence flags exactly; numeric minutes
  and deviations within 1e-9. Test on supported Python versions. A discrepancy
  is investigated, never hidden by loosening tolerances without review.
- **R-EN-3.** Reproduce the loader's accepted normalization and stable sorting
  semantics. Distinguish display-only incomplete rows from calculable input.
- **R-EN-4.** Expected input defects return typed unavailable/incomplete reasons;
  invalid packs are refused before calculation. Catch engine failures at the
  service boundary, retain routes without times, and report sanitized categories.
  Do not hide programming failures as successful predictions.
- **R-EN-5.** Calculate the complete inspector-day route exactly once per pinned
  route/model/engine snapshot before display filters/sort. No caller supplies a
  filtered subset as the day's workload.

### 9.2 Inputs and outputs

Input: one validated route snapshot, one validated compatible model pack, date,
query/normalization/engine identities. Output per stop retains the composite key,
parent identity, assigned InspectorId/display name, original route position,
status/result, raw/display address/type and normalized calculation inputs.

Calculable routes return finite predicted minutes, deviations, windows, formatted
times, low-confidence flag and lookup/distance fallback provenance. Incomplete
routes retain members and reasons but return **no numeric prediction**. Unknown
modeled inspector IDs starting with BI may use reference fallback levels when
otherwise complete; label them explicitly. Non-BI IDs are not projected.

Every envelope carries source/date/snapshot/model/engine identities and safe
coverage states. No actual arrival is inferred from a model time.

### 9.3 Route preparation

1. Validate structural keys and date before engine entry. Preserve every included
   inspection in the presentation population.
2. Normalize InspectorId by trim/uppercase; retain assigned ID independently of
   name normalization. Missing/non-BI identity produces a reason, not a dropped row.
3. Parse finite route numbers with reference float/int truncation toward zero.
   Fractional and duplicate orders are flagged. Apply Q-2's verified unset/zero
   semantics; until verified, never assume zero means a valid first stop.
4. Trim/uppercase the calculation address; blank/NAN is unusable. Keep the raw
   display address and canonical lookup key separately.
5. Blank/NaN-like inspection types are unusable as in `_clean_type`; otherwise
   TYPE_MAP lookup then Python str.title().
6. A nonblank, non-NaN-like category uses CAT_CONSOLIDATION (unknown -> Building);
   otherwise derive category from normalized type/inspector exactly as reference.
7. Use section 7.4's complete population, including completed members. For a known
   inspector, incomplete calculation inputs suspend that route's times.
8. Stable sort by verified route order and source tie-break. Flag fractional,
   duplicate, nonpositive and single-stop states. A display sort never changes it.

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
   `(float(mean), float(std), count)`, where `count` is `int(count)`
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

### 9.5 Exact-match notes and edge tests

Retain the original E-1–E-13 proof obligations, with native Python replacing the
JavaScript-specific workaround:

| ID | Required proof |
|---|---|
| E-1 | Native round half-to-even, including boundary ties |
| E-2 | Stable input ordering and verified tie-break |
| E-3 | float-to-int truncation toward zero; invalid/nonfinite orders refused |
| E-4 | Native str.title(), including Unicode, digits, apostrophes and hyphens |
| E-5 | Exact address_key rules, preserving directionals and unit semantics |
| E-6 | Haversine formula and operation order; test near/mid threshold boundaries |
| E-7 | First-match lookup; union-of-column semantics; empty tables and absent filter columns |
| E-8 | Reference count semantics and validated numeric types; no permissive parseInt coercion |
| E-9 | Nonnegative transit mean guard; first-stop mean not prematurely clipped |
| E-10 | Load adjustment only when coefficient is nonzero |
| E-11 | Calibration comes from first stop's inspector |
| E-12 | Round then clamp to 0–1439; reference missing/NaN formatting; invalid packs cannot emit NaN predictions |
| E-13 | Preserve operation order and test replacement of numpy sqrt/DataFrame operations |

The mathematical description above uses language-neutral `Number`/`max` notation;
implementation uses validated native Python values, not JavaScript parsing.

For E-6, preserve the reference formula and operation order: with coordinate
differences in radians, `a = sin(dlat/2)**2 + cos(lat1)*cos(lat2)*sin(dlon/2)**2`,
then `distance = R * 2 * asin(sqrt(a))`. Do not silently change threshold
classification or replace first-match lookup with an unordered map. For rows
missing a table column, reproduce DataFrame missing-cell behavior explicitly;
Python dict.get defaults must not manufacture a match or count.

### 9.6 Parity proof

- **R-PV-1.** Model lab generates committed synthetic model/route/output vectors
  using the actual reference Predictor and loader semantics, with pinned source
  commit, supported interpreter/dependency identity and deterministic hashes.
  Dashboard Python tests consume them; JS tests validate rendering/schema only.
- **R-PV-2.** Cover all workload bands (1/5/6/8/9/11/12/14/15/17/18/25), compression
  including first-at-END_MAX, negative offsets/monotonic guards, load on/off,
  all lookup levels/global fallback, unknown inspectors, all distance paths,
  half-even ties, duplicate/fractional orders, title/type/category normalization,
  empty/missing columns and neutral calibration defaults. Add multiple stops on
  one permit, incomplete route suspension, filters not changing times, and
  malformed/nonfinite pack tests.
- **R-PV-3.** Real-model parity uses identical pinned input/model snapshots on
  both engines, locally only, over at least four weeks of archived route sheets.
  Missing historical model snapshots limit the proof; section 12.4 separates
  replay from historical production equality. Never commit real artifacts.

## 10. Dashboard integration (IA1–IA4)

### 10.1 Section, provider and presentation model

- **R-UI-1.** Section id `insp`, label Inspections.
- **R-UI-2.** View id `arrivals`, noun stops, `layout: "routes"`, independent
  derived provider `arrivalPredictions`. Keep metadata-driven dispatch; do not
  scatter view-ID special cases across generic functions. Ship no empty tab.
- **R-UI-3.** Attach each inspection as a typed subject to its parent record.
  A route can add a record absent from review/issued summaries without inventing
  a review task. Store one canonical stop object per composite inspection key.
- **R-UI-4.** Join complete CAP/agency identity through existing identity and
  conflict rules, not public number alone. Missing/conflicting identity cannot
  create a deep link or guessed join.
- **R-UI-5.** A `kind: "record"` track `arr`/selector provides record membership
  and detail integration. The routes layout projects **stops**, not one permit
  card per stop. Declare separate stop key, parent key and stop selection state.

*Synthetic groundwork (development note, not acceptance):* the routes layout
is built as a section-level panel (`SECTIONS` entry with `layout: "routes"`,
registered at run time by `registerLayoutSection`) so the record list,
filters and saved filters stay untouched underneath. The section is added
only when `/arrival_status.json` reports a route source other than the
`not_verified` placeholder, or `CONFIG.ARRIVALS.ENABLED`. R-UI-3–R-UI-5 (the
`arr` record track, typed subjects, badges and the Today's inspection detail
section) need the verified parent identity from IA0/IA1 and are not built.

### 10.2 Board and controls

- **R-UI-6.** One group per assigned InspectorId, with display name, complete
  route size, filtered/total visible counts, unique permits and qualified first/
  last projected times. Mixed-category inspections remain in that one group.
- **R-UI-7.** Each stop shows original position, address, permit link, type/
  category, projected time/window when available, status/result, trust cue and
  Details. Use existing accelaLinkFor/opening behavior. Contact bubble is
  optional enrichment: never label unloaded contacts as “no contacts”.
- **R-UI-8.** Unordered, incomplete and unassigned lists retain all included
  records with reasons/counts. Completed stops may be collapsed but stay in the
  full calculation. Unknown name falls back to InspectorId with a label.
- **R-UI-9.** Search permit/address/inspector/type; multi-inspector, category and
  status filters; display sort by route order, time or street name. All are
  display-only. Keep route position visible; unknown times sort explicitly.
- **R-UI-10.** Print every matching stop, even beyond render caps; include group
  labels, filters, operational date, route read age and model/engine identity.
  Any Copy list capability must also use filtered stops rather than deduplicated
  parent permits, with existing escaping/formula protections.
- **R-UI-11.** Real labelled controls, visible focus, text for every status and
  restrained live announcements. Test keyboard, screen-reader structure,
  comfortable/compact density, 24-inch 1920x1080 at 100/125% scaling and narrow
  windows. Refresh preserves focus, scroll and expanded/collapsed groups.

Namespaced DOM/control IDs include stop key where repeated parent permits occur.
Pass explicit parent context into shared Details/contact handlers; current .rec
handlers and captureRecordUi assume one row per record and cannot be duplicated
unchanged. Counts explicitly distinguish inspections, inspectors and permits.

### 10.3 Group order

Default GROUP_ORDER Building/Electric/Plumbing/HVAC; classify an inspector group
by verified home category or label it Mixed/Unknown, then display name and stable
ID. Category filtering reads stop category and does not duplicate groups. Save
preferences per profile. Q-14 permits pilot refinements without changing route
calculation order or permanent view IDs.

### 10.4 Cross-view discovery and badges

- **R-UI-12.** Current parent-record badge leads with the next pending ordered
  stop's projection, or “Inspection today: time unavailable”. Include additional
  stops; if all are complete say “Today's inspections completed”. Never lead with
  a completed stop as a future arrival. Click targets the exact stop.
- **R-UI-13.** DETAIL_SECTIONS adds Today's inspection: every stop, assigned
  inspector, original position, status, projection/window and fallback reasons.
  No formal deadline or legal expiration is inferred.
- **R-UI-14.** Once enabled, independently load the bounded derived route source
  after the primary view's initial settlement/paint or a bounded startup delay
  (LOAD_AT_START true). A failed or slow primary source must not prevent that
  request, and arrivals must not block other sources. A header/search action checks today's inspections and finds
  route-only permits; do not add them to unrelated work lists. An opt-out profile
  gets an explicit on-demand check, not an implied no-match.
- **R-UI-15.** Preserve InspectorId for grouping/model lookup. Extend the name
  normalization integration explicitly; combineStaffNames does not automatically
  discover new arrival subjects. Never merge different IDs because names match.
  Completion actor is not silently substituted for assigned inspector.

### 10.5 State contract

| State | Required behavior / staff wording |
|---|---|
| Not checked / opted out | “Today's inspections not checked — Check now.” No absent badge interpreted as no inspection. |
| Loading | Nonblocking “Reading today's inspections…” |
| Current, complete no match | “No inspection for this permit today.” Only after complete current coverage. |
| Complete empty day | Explain no included inspections today; routes may not be entered yet. Do not certify no inspections elsewhere. |
| Unassigned/unordered/incomplete | Keep rows/reasons visible; no times for the affected incomplete inspector route. |
| Source failed | Retry advice; no new predictions. Same-date last-good data, if retained, is labelled unavailable/stale and cannot look current. |
| Model missing/incompatible | Routes remain; “Projected times unavailable — tell the maintainer.” |
| Last-good model | Label saved local copy, version/hash/calibration date and safe failure category. |
| Stale model | Visible warning; weekly upkeep/recovery advice. |
| Unknown modeled inspector | Complete route may use reference fallback levels, explicitly less reliable; no global accuracy promise. |
| Short route | Low-confidence text and symbol; retain reference widening. |
| Distance fallback | Details explain street-number/no-coordinate fallback, without pretending to know travel progress. |
| Duplicate order | Ambiguous sequence warning with deterministic tie-break; supervisor verifies source ordering. |
| Past projection | Label as a route-based projection; never convert it to an actual arrival or a “running late” flag. |

### 10.6 Freshness and refresh

- **R-UI-16.** Refresh today's source with the main Refresh action and every
  REFRESH_MINUTES (initial 10) while visible, including other views displaying
  badges. Share in-flight requests. On resume, refresh immediately when older
  than the interval. Add bounded backoff/jitter to avoid synchronized staff-PC
  retries; no overlapping polling or timer per badge.
- **R-UI-17.** Route-content hash changes produce a concise change notice and
  recomputation. Say “Change observed at …” unless SQL provides a verified true
  change timestamp. Model-only changes are labelled separately.
- **R-UI-18.** At the America/Chicago date boundary, clear yesterday's arrival
  claims, change scope/generation/cache identity and request the new date.
  Late responses cannot commit. Test DST, different workstation zones, sleeping
  overnight and failure of the first new-date fetch.
- **R-UI-19.** Badges and board share one snapshot/freshness policy. A source
  older than the refresh interval is marked stale; after 15 minutes without a
  successful read, hide numeric badge times and require refresh. Board last-good
  times may remain only with an obvious stale/unavailable state and their date.
  Never display yesterday as today. Limits are initial acceptance defaults.

Freshness line: operational route date, server fetched-at, calculation time,
query/source snapshot identity, model version/hash/calibration date and origin.
Fetch time is not an upstream watermark. Only qualified historical accuracy
metadata from section 8.3 can add an accuracy sentence.

### 10.7 Configuration

CONFIG.ARRIVALS declares REFRESH_MINUTES=10, MODEL_STALE_DAYS=21,
LOAD_AT_START=true, BADGE_MAX_AGE_MINUTES=15, GROUP_ORDER and
SHOW_ACCURACY_SENTENCE=true (subject to evidence gating). Explicit profile
preferences remain local. No business data is persisted in localStorage.

## 11. Server, derived API, settings and release

- **R-SV-1.** Raw route_day registration, fixed query/probe/timeout and typed
  date request follow section 7. The derived service reuses that request/cache;
  it never runs user-supplied SQL or bypasses raw-source validation.
- **R-SV-2.** `arrival_model_source` defaults to the approved update source's
  arrival_model folder. `arrival_model.py` owns bounded read/check/last-good
  behavior and a single-flight validated-pack cache; recheck at most once per
  60 seconds, with explicit refresh semantics. Inaccessible network storage must
  have bounded cancellable work, not an abandoned unbounded thread per request.
- **R-SV-3.** Diagnostics add route source status, model compatibility/version/
  hash/calibration date/origin and safe counts. The database probe is explicit
  `--diagnose --database`; normal support diagnostics do not run new live SQL.
- **R-SV-4.** Support details/Report a problem include state/counts and provenance
  only, with existing user-description privacy wording. Never route rows, names,
  addresses, share paths or upstream error bodies.
- **R-SV-5.** Add all new runtime modules to staff release, SQL verification kit,
  pinned candidate download lists, import-closure tests and pyflakes commands.
  No real model pack or residual buffer goes in any program ZIP.
- **R-SV-6.** Update AGENTS/architecture/source recipe/manifest for a derived data
  provider and routes layout. One built HTML remains; bounded JSON endpoints
  are data, not a second static application or executable shared-folder code.
- **R-SV-7.** Safe logs contain version/hash prefixes, counts/durations and
  failure categories only. No route/model content, request values or paths.
- **R-SV-8.** `arrival_service.py` owns `/arrival_predictions.json?date=...`:
  allowlisted route source, existing date normalization, Host/loopback guards,
  bounded answer, deadlines and single-flight. No new listener or credentials.

### 11.1 Derived prediction contract

The page reads one derived source `arrivalPredictions`, distinct from the raw
DATABASE_VIEWS.route_day SQL contract. Its versioned JSON envelope declares:

- format/schema; requested operational date;
- raw-source schema/query hash, fetched-at, freshness/coverage and snapshot hash;
- model/engine/normalization identities, calibration date, origin and safe state;
- stop records keyed by composite identity, route positions and all included
  incomplete members, with nullable predictions and typed reasons;
- calculation time and safe aggregate counts; no complete pack/geocode table.

Register this as an explicit **derived provider** in the source contract/manifest
machinery; do not pretend it is another SQL query or declare phantom browser
sources that trigger duplicate queries. The page's provider has an explicit
successful dependency/coverage summary from the service. Missing upstream/model
coverage can never become a ready/current projection. Status metadata alone
contains no stop data; a compatible route response can show rows without times
when the model fails.

IA1 implements this same envelope in route-only mode, with model state
`not_enabled` and null predictions. IA2b adds validated packs/calculation to that
contract; do not build a disposable raw-only board adapter or expose a broken
projection tab while the engine is unfinished.

Cache predictions by (date, raw schema/query hash, route snapshot hash, pack
hash, engine/normalization contract), never by date/model label alone. Acquire
one coherent route and pack before calculation and publish the envelope atomically.
An older concurrent result cannot replace a newer generation. Date validation
precedes cache access and database execution; errors remain sanitized and actionable.

Raw SQL export remains available for DEV1. A gated developer export captures the
exact derived envelope and associated evidence manifest for parity; staff do not
receive a projection-export feature by default. Automatic tests use synthetic
fixtures only, including all server lifecycle/failure cases.

## 12. Model lab and operational handover

### 12.1 Scope and exporter

- **R-ML-1.** Update model-lab ROADMAP/README/development prompt to cancel only
  the former package cutover (D-9), retain current production until IA6, freeze
  optimizer scope and describe the model-lab role. Do not delete old evidence.
- **R-ML-2.** `ia-export-dashboard-model` exports the strict section 8 pack and
  sidecar from a coherent read-only snapshot, refuses unsupported/nonfinite/
  oversized content, and optionally atomically publishes immutable files plus
  pointer to the approved destination. Print safe identity/counts only.
- **R-ML-3.** A deterministic vector exporter runs the pinned real Predictor/
  loader on synthetic model/routes, with reference interpreter/dependency and
  source hashes. Commit synthetic fixtures only. Dashboard consumes those
  vectors directly; expected values are not hand-edited to match the port.

### 12.2 Three independent comparison proofs

- **R-ML-4.** `ia-dashboard-compare` reads local files only and separates:
  1. **Engine replay:** identical prepared input and exact pack/reference code
     through reference and dashboard engine; zero unexplained differences.
  2. **Source comparison:** raw database snapshot against the spreadsheet at
     its extraction cutoff, including sets, assigned IDs, order/ties, address
     keys, normalized types/categories, statuses and incomplete rows.
  3. **Historical production equality:** old HTML versus candidate only when
     that day's actual production model/code/input identities are available.

A current date-filtered SQL answer is not a historical snapshot. Four-week
archived spreadsheet replay is valid engine evidence; it does not certify old
route order or old production parity with today's model. If historical model/
query snapshots are missing, report that proof unavailable and gather prospective
snapshot-bound evidence for IA5. Never attribute a difference to a later route
change without timestamped snapshots or upstream evidence.

Use composite inspection IDs where present. Old spreadsheets may lack them:
compare multisets of legacy identities, report duplicate/ambiguous matches, and
require manual source reconciliation rather than silently selecting a match.
Exit 0 means all requested proof scopes passed; 1 differences, 2 missing/invalid
artifacts or identities. A weaker proof cannot clear an earlier stronger failure.

Each trial manifest records date, requested scopes, acquisition/export timestamps,
raw and derived artifact hashes, query/schema/snapshot identities, model hash,
reference code/dependency identity, dashboard revision and comparison tool version.
Store full artifacts locally with approved access/retention; publish only safe
counts/hashes and explanations. No real artifacts or hashes permitting access to
private files are uploaded automatically.

### 12.3 Calibration, ownership and rollback

- **R-ML-5.** Weekly initial runbook: primary and backup maintainer obtain actuals
  for uncovered dates; snapshot/backup; run ia-feedback; full-fidelity ia-validate
  with matching actuals/geocodes; review bias, MAE, coverage and width against
  prior pack; export compatible pack; publish; confirm version/hash/date on two
  accounts. Define rejection thresholds before IA5; do not publish an unexplained
  regression just because export succeeds. Record a missed-week escalation.
- **R-ML-6.** Until IA6 the old weekly task remains the only live model writer;
  new-package calibration runs on isolated copies. At IA6 back up model/buffer/
  geocodes/config and task definitions, disable old writer, verify resync dry-run
  against live provenance, then make maintainer runs the sole writer. Rehearse
  rollback restoring the coherent pre-change data set if calibration changed it.
- **R-ML-7.** New inspector/type: explicit fallback notices until domain/type
  mappings and model rebuild/calibration/validation support them. Keep their
  metrics separate from the old population's accuracy statement.
- **R-ML-8.** New addresses use labelled street-number fallback. Approved offline
  monthly geocode preparation/process updates the next pack. No runtime geocoding.

Staff rollout and model promotion are separately reversible. Disable the feature
and restore the previous compatible immutable pack without altering installed
program files; retain the failed release/evidence for diagnosis.

## 13. Developer tooling and fixtures

### 13.1 Required fixtures

`tests/fixtures/arrival/` holds obvious synthetic addresses/IDs, route-day XML,
strict pack schema/example, derived JSON, reference vectors and expected safe
manifests. Include repeated permit/type/address, incomplete/duplicate keys,
unknown/unassigned inspectors, completed/no-access results and all degraded states.

### 13.2 Isolated export and evidence

Developer-only export in Support details saves the exact current derived answer
and manifest locally, clearly marked as containing case/staff data. It must be
explicit, never a silent upload or routine support attachment. Local trials use
the no-Git DEV1 candidate path, separate from staff installs. The prediction export
is not a replacement for saving the exact raw route/model snapshot.

### 13.3 Browser and unit tooling

Add `tools/smoke/inspections.cjs` to AREAS, every Linux CI group map and the full
Edge suite. Python tests own numeric engine/vector parity; JS tests own schema,
merging, badges, filters, stop identity and presentation. Browser cases cover
cross-view/route-only discovery, keyboard/focus, multiple stops per permit, every
state, full print, source/model updates, sleep/midnight/DST, opt-out and failures.

## 14. Security and privacy

- **R-SP-1.** Preserve loopback binding/Host validation, Windows sign-in and no
  admin rights, new listener, credentials or scheduled task on staff PCs.
- **R-SP-2.** Fixed SELECT-only business access and bound dates. Validate before
  cache/query access; no query/column names from requests; no value logging.
- **R-SP-3.** Packs contain internal inspector calibration and address/geocode
  data. Keep them on the approved restricted share/local cache, never public or
  in a code repository. The browser receives only necessary route/prediction
  data, not the whole geocode or calibration dataset.
- **R-SP-4.** Display names are in scope internally. Support diagnostics remain
  counts and safe identities only. Developer exports require an explicit local
  action and approved local retention; nothing sends automatically.
- **R-SP-5.** All endpoints return data, never executable shared-folder content.
  Bound JSON/XML parsing and string fields; escape all HTML. No eval or remote
  scripts, online geocoder or widening of existing data access.
- **R-SP-6.** SHA sidecars detect accidental corruption, not a writer who can
  replace pack and sidecar. Limit share write access to approved maintainers;
  review ACLs in IA2. Existing X1 transport acceptance is not proof for a new
  audience or sensitivity; record the source's applicable decision without
  inferring new encryption or reopening unrelated accepted scope.

## 15. Tests and required checks

Every PR runs AGENTS commands and required exact-head Windows/Ubuntu/browser CI;
merge only after they pass. Staff changes bump VERSION/CHANGELOG; documentation
alone does not. Never use live city SQL/SSRS/Accela in automated tests.

| Layer | Required coverage |
|---|---|
| Source | Contract/manifest/binding, complete empty answer, nullable inputs, structurally invalid/duplicate identity, budgets and raw date scope; probe/query populations agree. |
| Model | Pointer containment, hashes/strict schema/finite values/budgets, incompatible versions, immutable publish, coherent snapshots, bounded UNC failure, atomic last-good/restart/concurrency/rollback. |
| Engine | Pinned vectors/E-1–E-13, boundary workload bands, all fallbacks, numeric/text parity, incomplete route suspension and full-route-before-filter invariant. |
| Derived API | Mock raw source/model and real loopback handler: allowlist/date/Host checks, source failure vs empty, model unavailable with routes, date/hash cache separation, coherent metadata, timeout/single-flight/stale-generation/cancellation/shutdown and safe errors. |
| JS | Strict derived schema/bounds, parent/composite stop identity, multiple inspections, counts, filtering/sort without recomputation, badge choice, no false no-match and no phantom dependency fetch. |
| Render/browser | Board goldens, contact/detail control uniqueness, focus/scroll, search of route-only permit, all trust states, source/model refresh, midnight/DST/resume/races, full filtered print and no interference with existing views. Chromium and Windows Edge. |
| Packaging | New modules in staff ZIP, developer kit and prepared candidate; import closure, hash readback/offline preflight; no real packs or rows. |
| City | DEV1 route probe/contract/counts, field meanings/order, two-account model read, live links and Pythonw behavior; prospective snapshots and staff comprehension. |

Do not refresh numeric expected vectors to accommodate a different engine. A
changed business rule/normalization or tie-break needs a versioned decision and
reference evidence. Existing F/Q, review, observation and personal-note regressions
remain required. Synthetic checks never mark external acceptance complete.

## 16. Phases, dependencies and completion criteria

| Phase | Objective / instructions | Entry | Exit evidence |
|---|---|---|---|
| IA0 | Complete source intake, composite identity, normalization and workload completeness decisions. Use DEV1, not a staff redeployment per query iteration. | This revised plan | Q-1–Q-7/Q-9 and source-owner mappings recorded; budgets and duplicate/incomplete policies verified. |
| IA1 | Raw fixed source/probe plus route board without times; stop-keyed layout and cross-view discovery states. Feature-gated pilot only. | IA0 exit | Automated gates; city count/contract, complete stop sets/order for 3 inspectors on 2 days, incomplete/duplicate cases, supervisor walk-through. |
| IA2a | Pure engine, strict schema/validator, exporter and synthetic reference vectors; no staff rollout or live SQL assumptions. | Revised contracts; may run alongside IA0 | Exact synthetic parity, package/import tests, malformed-pack/input and compatibility tests. |
| IA2b | Derived service, model distribution/last-good, times/badges/details and date-aware polling. | IA1 + IA2a; Q-10/Q-11 | Automated gates; real compatible pack read by two accounts; clock/visibility/failure/refresh behavior and runtime performance measured. |
| IA3 | Four-week offline engine replay and prospective source/evidence tooling. Distinguish historical production equality from replay. | IA2b; Q-8 | Zero unexplained engine differences; snapshot source differences reconciled; missing old evidence explicitly bounded, with prospective capture ready. |
| IA4 | Front counter/supervisor pilot alongside old email; revise presentation preferences without changing calculation population. | IA3 | Dated feedback, route-only discovery and stale/projection meaning understood, Q-14/Q-16 resolved; calibration promotion thresholds and evidence retention agreed. |
| IA5 | Ten consecutive eligible city business days of snapshot-bound trial after the old export; compare exact requested scopes. | IA4; actual production code/model/input identities capturable | No unexplained differences; at least two accounts; full error/recovery cases tested; SA18 accepted. Material source/engine/normalization changes restart the counted run; model-only changes retain separate manifests and require parity. Never erase a failed day. |
| IA6 | Controlled output retirement, sole-writer calibration handover and rehearsed rollback. | IA5 + Q-12/Q-13; owner go/no-go | Jobs disabled not deleted; definitions/coherent data backed up; notices approved/delivered by maintainer; first weekly run validated/published/confirmed; rollback rehearsal recorded. |

IA2 remains the stable engine/model phase; IA2a/IA2b separate independent offline
work from source-dependent integration. A missing IA0 fact blocks live source
implementation, not synthetic development. Completion is recorded by phase in
the authoritative IA status, not inferred from merged PRs alone.

### 16.1 Rollback

IA1–IA5: disable the arrival feature and use normal dashboard rollback; old jobs
remain unchanged. Model rollback atomically repoints to an immutable compatible
pack, invalidates derived caches and refreshes clients. A prior app version must
refuse an incompatible pack or use its validated compatible last-good copy.

Before IA6 rehearse re-enabling exported old task definitions and restoring a
coherent model/buffer/geocode/config backup after any new calibration. Target
under five minutes, measured on the real workstation. Preserve new evidence;
never silently overwrite current production data to make rollback appear clean.
The maintainer performs task changes/notices explicitly; automation sends nothing.

## 17. Acceptance

### 17.1 SA18: arrival section and integration

Record with [ACCEPTANCE_RECORD_TEMPLATE.md](../ACCEPTANCE_RECORD_TEMPLATE.md) in
[RELEASE_ACCEPTANCE.md](../RELEASE_ACCEPTANCE.md). Accept only the tested scope:

1. All included stops for every inspector on two days match Accela, including
   completed/no-access, unordered and repeated-parent records. Assigned identity,
   calculation order and display counts are correct.
2. Ten-business-day trial has matching route/model/code evidence, zero unexplained
   numeric/text differences and explicitly reconciled source differences. A
   date-only historical query does not satisfy this criterion.
3. Front counter finds current and route-only permits by number/address from
   other views; every included stop survives filtering, printing and details.
4. Not-checked/current-empty/unavailable/incomplete/stale/model-fallback states
   are distinguishable. Filters/sorts cannot change predictions. Staff understand
   that route-based projections do not use actual progress.
5. Accela links open the intended record for 20 stops using established module
   preferences; no duplicate controls or wrong-parent detail actions.
6. Model/engine/snapshot identity is visible; two staff accounts read the share;
   weekly upkeep and compatible model rollback have been rehearsed end to end.
7. Midnight, DST, different workstation zone and sleep/resume preserve today's
   scope and truthful badges; stale/failing refreshes do not certify no inspection.
8. Owner approves source meanings, accuracy/promotion thresholds, evidence
   retention, output retirement and backup operator. No field/mobile/public
   acceptance is inferred from this desktop pass.

### 17.2 External limits

CI cannot verify live order/ownership fields, historical production identity,
staff share permissions, real Accela session behavior, actual prediction accuracy
or staff comprehension. Retain genuine pending evidence and unrelated accepted
S1/I1/DEV1/S2 results. My work & team staff acceptance remains deferred.

## 18. Initial performance and load budgets

| Item | Initial target / measurement |
|---|---|
| Raw route | 2,000 rows / 2 MiB / 400-unit values; Q-9 replaces estimates with measured approved bounds. Fail complete answer rather than silently truncate. |
| Raw query | Typical target <=10 s; initial SQL timeout 60 s plus existing execution overhead. Measure cold/warm through DEV1; no promise from synthetic data. |
| Pack | 8 MiB plus nested count/string limits, checked on export/read; cached by hash, share rechecked at most once per 60 s. |
| Derived answer | Initial 4 MiB maximum and same 2,000 stop cap, plus bounded metadata/reason lists; register and test budgets explicitly. |
| Compute | Target <=50 ms for 300 stops on a staff PC with prepared lookup tables; benchmark rather than assume. |
| Render | Target <=200 ms for 300 stops, plus full keyboard/print checks at maximum approved size. |
| Polling | One date-scoped source refresh per server/profile interval, shared in-flight; 10 min visible, bounded jitter/backoff. Measure aggregate staff-PC SQL load with DBA. |
| Model failure | Bounded single read worker/deadline (initial 10 s) with compatible last-good fallback; no unbounded threads or whole-dashboard stall. |

A user Refresh, model update and auto-poll share caches/generations. Projection
cache identity includes hashes; no complete pack is transmitted to each page.
Preserve SQL concurrency and payload safety; changes require measured evidence.

## 19. Risks and mitigations

| ID | Risk / mitigation |
|---|---|
| K-1 | Database text differs from spreadsheet: verified normalization/source snapshots and geocode hit-rate checks. |
| K-2 | Route order is absent/late/changed: explicit incomplete-route policy and truthful observations. |
| K-3 | Engine port differs: pinned vectors, full-fidelity same-input parity and boundary cases. |
| K-4 | Model drift after weekly job retires: weekly primary/backup runbook, dated validation and stale warnings. |
| K-5 | Share failure/corrupt update: bounded reader, validated compatible last-good and routes-without-times state. |
| K-6 | Windows move/confuse callers: route/model change distinction, full-route-before-filter and route-based wording. |
| K-7 | Calibration handover corrupts buffer: sole writer, coherent backups, dry-run and rehearsed restoration. |
| K-8 | Old output still needed: Q-12/Q-13 and owner retirement decision before IA6. |
| K-9 | Accuracy claim outlives evidence: model-bound full-fidelity validation/period/sample and evidence-based display gating. |
| K-10 | Model and engine diverge: explicit engine/normalization compatibility, immutable hash identity and mixed-app-version tests. |
| K-11 | Multiple inspections collapse or open wrong details: composite stop identity and namespaced parent context. |
| K-12 | Yesterday/late/filtered data looks current: date/generation/hash cache separation and overnight/failure tests. |
| K-13 | Trial cannot replay history: prospective manifests; no historical claim from current SQL or a newer pack. |

## 20. Later work (separate scope)

Re-anchoring needs verified live actual-arrival/start fields and conditional
validation. Late alerts, inspector field views, tomorrow/history UI, accuracy
Metrics panel, automated calibration/publication, online geocoding, optimization
and Power BI export each need a separate request and source/acceptance plan.
Weekly manual upkeep is version 1; no ongoing public output is implied.

## 21. Traceability

| Requirements | Phase | Proof |
|---|---|---|
| R-RD-1–R-RD-8 | IA0/IA1 | Source-owner intake; raw contract/probe/budget tests; complete city stop sets/order. |
| R-MP-1–R-MP-9 | IA2a/IA2b | Strict pack/export/compatibility, atomic last-good/failure tests, two-account read. |
| R-EN-1–R-EN-5 / E-1–E-13 | IA2a | Python pure-engine vectors, numeric/text invariants and incomplete-route handling. |
| R-PV-1–R-PV-3 | IA2a/IA3 | Synthetic reference vectors and four-week same-input replay, historical scope limits recorded. |
| R-UI-1–R-UI-19 | IA1/IA2b/IA4 | Stop/parent identity, counts, discovery, refresh, print and browser/pilot evidence. |
| R-SV-1–R-SV-8 | IA1/IA2b | Raw vs derived contracts, date/hash caches, diagnostics, packaging and lifecycle tests. |
| R-ML-1–R-ML-8 | IA2a/IA3/IA6 | Export/vector/three-proof tooling, trial manifests, weekly runbook/rollback. |
| R-SP-1–R-SP-6 | Every phase | Loopback/read-only/privacy invariants, scoped source access and synthetic data. |
| SA18 | IA5 | Dated staff/source acceptance, distinct from automated checks. |

## 22. Remaining facts and pilot preferences

| ID | Status / owner / needed by |
|---|---|
| Q-1–Q-13 | Unverified external facts in section 6; do not mark them complete from this revision. |
| Q-14 | Group order preference: development default in 10.3, supervisors may refine in IA4. |
| Q-15 | Resolved as development default D-12: background discovery on, with explicit profile opt-out/on-demand state. Validate usability in IA4; source loading remains independent. |
| Q-16 | Resolved as calculation default D-10: completed stops remain. Supervisors choose collapsed/open presentation in IA4 without changing calculation. |
| Q-17 | Resolved as development default D-13: weekly initially. Longer cadence requires evidence, maintainer decision and plan update before adoption. |

Before IA5 also record promotion thresholds and local evidence-retention/access
policy. These are explicit phase deliverables, not unresolved reasons to delay
IA0/synthetic development. No new user approval flow is required for routine
implementation within these contracts.

## Appendix A. Glossary

| Term | Meaning |
|---|---|
| Inspection/stop | A verified inspection row; composite identity, not address or parent permit |
| Route day | Complete inspector-day calculation population with original order |
| Projection | Model estimate based on route/model snapshot, not progress-aware ETA |
| Snapshot | Date, source/query/schema/hash and acquisition identity pinned together |
| Model pack | Validated immutable model data and compatibility/provenance, not code |
| Last-good | Previously validated compatible local pack, visibly qualified when used |
| Parity | Same-input output reproduction; separate from actual predictive accuracy |
| Full-fidelity accuracy | Historical validation using matching route details/geocodes with period/sample/model identity |

## Appendix B. Planned files and ownership

**Dashboard:** fixed query/probe in report_scripts.py; raw/derived routing and
contract integration in serve_dashboard.py/source registry; pure arrival_engine.py,
arrival_model.py and arrival_service.py; settings, source manifest and all staff/
SQL-kit/prepared-candidate/lint lists. New page adapter and routes-layout partial,
section/view/track metadata, shared detail/search/focus integration and styles;
rebuild the single committed HTML. Python source/engine/model/service tests,
JS parse/render/identity tests, synthetic fixtures and inspections browser area.
Update AGENTS, architecture/source recipe, IA intake, ROADMAP, acceptance and
CHANGELOG only as appropriate to each implementation PR.

**Model lab:** strict exporter/publish command, pinned synthetic vector generator,
local comparison/manifests, weekly operations/rollback runbooks and coordinated
ROADMAP/README/development-prompt updates. No live production change before IA6.
