# Inspection arrivals: remaining development plan

*Revised 2026-12-12 after reviewing dashboard main
`564078caddc9887eb6e37190d4e3e91156146162` (v6.67), PRs #198–#207 and the
arrival correctness follow-up. This document contains remaining work only.
[ROADMAP.md](ROADMAP.md) item IA owns implementation status; the
[review](reviews/INSPECTION_ARRIVALS_REVIEW_2026-12-12.md) records delivered work,
findings and tests. The [archived design](archive/INSPECTION_ARRIVALS_DESIGN_2026-12-12.md)
preserves all stable decisions and requirements without asking developers to
rebuild them.*

The next useful deliverable is a **verified, complete route-day SQL source and
an internal route-order board without times**. The existing synthetic engine,
model distribution, derived API and board are the foundation to reuse. Do not
guess route fields or enable production predictions merely because those parts
pass CI. No new live-source or staff acceptance evidence was supplied here.

## 1. Development boundaries

Keep decisions D-1–D-15: one dependency-free Python production engine in the
loopback dashboard; the model lab remains the reference/calibration/export
project. Compute the whole inspector-day route before filters; one inspection
is one stop, with its own composite key and a separate composite parent key.
Retain completed route members in calculation. Projections are route-based and
**do not account for actual progress**. Weekly maintainer calibration is the
initial cadence; the 21-day warning is not a maintenance schedule.

Use existing F/Q direct-SQL infrastructure, Windows integrated sign-in and fixed
read-only queries. Continue the no-Git DEV1 kit workflow. Never transmit the
model/geocode pack to the page. Keep synthetic fixtures clearly labelled and
production route access gated until source verification. Preserve existing
source acceptance, Permitting link preferences, personal tracking and the Site
Plan test window. My work & team staff acceptance remains deferred.

No route editing/optimization, progress-aware ETA, late flags, notifications,
shared tracking, public output, tomorrow/history UI, automatic calibration,
runtime geocoding or field/mobile rollout is added by this plan. Old scheduled
outputs and the current model writer continue unchanged through the trial.

## 2. IA0 — establish source facts first (P0)

**Objective:** identify the actual route-sheet population, assigned inspector,
ordering and record identities before writing live SQL.

**Dependencies:** source/report owner, a city workstation with DEV1 and approved
read access. [SQL_INTAKE_IA_ROUTE_DAY.md](SQL_INTAKE_IA_ROUTE_DAY.md) is the sole
place to record Q-1–Q-13 answers and dated source evidence; do not duplicate an
answer register here.

**Instructions:**

1. Obtain the exact existing route-spreadsheet query/definition (Q-1). Use the
   catalog-only discovery instructions in the intake to locate candidates;
   catalog matches alone do not verify business meaning.
2. Verify route order and tie order (Q-2), assigned inspector ID/name versus
   result author (Q-3), scheduled day and scheduled/resulted/cancelled/rescheduled
   membership (Q-4). Existing completed-inspection rules are useful evidence,
   not proof of route membership. Do not adopt `any nonblank result = done`
   as a production rule without verification.
3. Compare type/category and address normalization, including blank/NaN-like
   text, units, directionals, Unicode and geocode hits (Q-5/Q-6).
4. Verify agency + CAP tuple + inspection number on 20 stops (Q-7), including
   two visits/types on one permit. Measure four weeks of maximum/median route
   size, duplicates, unordered/unassigned work and missing inputs (Q-9).
5. Record extraction cutoff, mid-day changes, historical mutability and whether
   original model/code/input snapshots exist (Q-8). Begin prospective capture
   early; do not wait until the trial to discover that history is unreplayable.

**Completion criteria:** Q-1–Q-7/Q-9 have dated source-owner evidence, approved
membership/completeness rules and verified field mappings; bounds are measured.
Q-8 can continue alongside IA1, but blocks meaningful historical comparison.
Store real rows only in approved local evidence folders; commit a redacted
summary, query/contract identity and synthetic fixtures.

## 3. IA1 — connect the verified source and release route order only (P1)

**Objective:** show every included inspection exactly once in the correct
inspector-day route, independently of plan-review or issued-summary coverage.

**Dependencies:** IA0 exit; reuse the current server/page foundation.
Requirements R-RD-1–R-RD-8, R-UI-1/R-UI-2/R-UI-9 and R-SV-1/R-SV-4 remain the
source-integration contract.

**Status (6.70):** steps 1–3 and the route source half of step 5 are built:
`ROUTE_DAY_SQL`, `DATABASE_VIEWS["route_day"]` (read by the server only),
`db_route_day_live`, `LiveRouteSource` and the per-computer `arrival_routes`
setting (shipped `live`, the maintainer's choice). The tie rule is the one in the intake (numeric order,
then inspection number; a note only for different addresses). Step 4's gate
is `arrival_times` (route order only when off); at the maintainer's request
(2026-12-13) the release ships routes and times on, so times appear as soon
as a model pack is published. Step 5's diagnostics line reports the route
source, the latest read's outcome, stop count and age, how the projected
legs measured distance, and the times switch. Still open: the Q-7
comparison listed in the intake, and the distance findings below.

**Distance and geocoding (reviewed 2026-12-13).** The dashboard never calls
a geocoder or a map service. A leg's distance band comes from the model
pack's `geocodes` table (Census-geocoded `[lat, lon]` per canonical address
key, about 85,000 Madison addresses in the model lab's cache, exported by
`ia-export-dashboard-model`): straight-line (haversine) miles, near under
0.5, mid to 2.0, far beyond. The band only picks which historical
travel-time bucket applies; there is no road distance or traffic. When
either address is missing from the table the reference fallback applies:
the difference in house numbers (even on different streets), else "far".
This matches the model lab exactly (parity vectors); changing it is a
model-lab change. Known gaps, to measure with the connection checks'
leg counts once a pack is published:

- `address_key` strips a unit only directly after the house number. The
  live (and route sheet) format puts a unit after the direction
  (`415 N 2 LAKE ST`), and fractions (`415 1/2 LAKE ST`) stay, so those keys
  are unlikely to be in the table and fall back to house numbers.
- New addresses (new construction) are missing until the model lab's cache
  is extended (`geocode.py prepare/process`, Census batch) and a pack is
  re-exported; the dashboard has no live lookup.
- The house-number fallback can call two stops on different streets "near".
  A same-street-only rule would need retraining with the same rule.

**6.71: Accela coordinates.** The route query now returns each stop's
`B3ADDRES` X/Y (95% of four weeks' stops), and a leg between two stops that
both have them is measured on that grid. The gaps above now apply only to the
remaining 5%. The transit tables were learned from Census-geocoded distances;
both describe the same places, so bands should agree, but the calibration
below retrains on Accela's coordinates so learning and projection use one
source.

**Next: calibration inside the dashboard (maintainer's decision,
2026-12-13).** The model lab's learning side moves into this repository as
maintainer tools; staff computers keep reading one published pack, so every
computer shows the same times. In order:

1. A fixed actuals query: the "Inspection Data - Actual Results" report's
   rules (intake, "Coordinates and actual times"), joined to the route order
   and X/Y the route query uses. **Built in 6.72** as the server-read view
   `inspection_actuals` (`INSPECTION_ACTUALS_SQL`, live through ERDBPROD,
   one completed day per request, probe `db_inspection_actuals_live`);
   city-PC check pending.
   **Only checked days are used (maintainer's rule, 2026-12-13).** The
   maintainer reviews each day's results (AM/PM slips, wrong result dates)
   and corrects them in Accela before the day may train the model. So:
   **Built in 6.73:** `arrival_actuals.py` (time reading, review rules,
   fingerprints, the approvals file `approved_days.json`) and the
   maintainer commands `arrival_admin.py review | approve | exclude |
   include | status [--recheck]`.
   - nothing is used until the maintainer approves it: a "checked through"
     date moved forward after each review, plus any single days to leave
     out, kept in a small approvals file beside the published pack and
     written only by an explicit maintainer command;
   - approving a day records a fingerprint of that day's results (count and
     a hash of inspection, date and time). If Accela's rows for the day
     change afterwards (a later correction, a re-result, a date moved), the
     trainer refuses the day and says it needs approving again, so what
     trains the model is exactly what was checked;
   - the dashboard can list each day's suspect entries to support the
     review: times outside working hours or likely AM/PM slips, a completed
     date different from the scheduled date, impossible gaps, duplicate
     times;
   - the published pack records the approved range and fingerprints it was
     trained on.
   - **Even on an approved day, training leaves out stops whose time is
     probably the entry time (maintainer's choice B, 2026-12-13;
     `arrival_actuals.training_stops`):** an unreadable or AM/PM-slipped
     time, a recorded date different from the scheduled date (the
     approval of 2026-11-03 to 12-11 showed whole Sundays of results, 44 on
     11-15, dated the day they were typed in), another site recorded by the
     same inspector at the same minute more than 500 feet away (end-of-day
     batches), or a cancelled status.
   - **A stop without a route order is kept (maintainer, 2026-12-13).**
     Inspectors are diverted and add inspections during the day; the route
     sheet is the plan when they leave, and the recorded results are how the
     day went, so the two often differ. Training follows the recorded day:
     an added visit took real time between the routed ones. The review does
     not flag a recorded order different from the route order. When scoring
     projections, a day's added stops explain some of the error and are
     reported beside it, not counted against the model.
   - Two stops recorded at the same minute at one address or within 500 feet
     (Accela coordinates) are one visit and are not flagged (maintainer,
     2026-12-13). The 12-11 review list matched the maintainer's own check.
   - Results are often entered on the next working day (a Friday's on the
     Monday; maintainer, 2026-12-13): 2026-12-11 had 96 results when read on
     12-13 against 140-200 on a full weekday. A day may be approved only once
     its next working day is over (`--recent` overrides when every result is
     in); a day approved early is refused by its fingerprint until approved
     again.
2. Port model building and per-inspector calibration (`build_model`,
   `ia-feedback`) with tests that reproduce the model lab's output on
   synthetic history, then retrain on Accela coordinates.
   **Built in 6.75 (training and scoring; no publishing yet):**
   `arrival_train.py` and `arrival_admin.py train`. Because drive time is
   calculated, the lab's transit tables (inspector x previous type x
   distance band) are replaced by site-time tables: the gap between two
   recorded visits minus the calculated drive, by inspector and the type
   at the site left (SL1 inspector x type, min 5; SL2 inspector, min 3;
   SL3 type, min 5). The first-visit tables (FL1-FL3) and their minimum
   counts, the robust spread (2.5 scaled MADs), the spread shrinkage
   (k = 8), the 8:00 AM floor, the 3:15 PM compression, the variance
   dampening (0.7) and the low-confidence widening carry over unchanged.
   Gaps over 120 minutes (lunch, meetings) and gaps shorter than the
   drive by over 15 minutes are left out. The window is fitted so three
   in four training visits fall inside (the lab's z 1.15). The lab's
   per-inspector offsets, drift and daily-load term are not carried over:
   the inspector-level tables already personalize, and the load term's
   extrapolation on short routes (below) does not arise. `train` holds out
   the most recent approved days and scores the new model and the
   published pack on the same visits, each projecting the recorded order.
   Next: once the scores favour it, a new engine contract that projects
   with the street map, a pack schema for it, and a `publish` command.
3. One command (later a scheduled job) that reads history, calibrates,
   validates walk-forward accuracy and publishes the pack to `arrival_model`.
4. Daily accuracy (projected versus actual) in Metrics.
   Known model behaviour to fix while porting (found 2026-12-13 with the
   2026-10-07 calibration; the engine reproduces the reference exactly):
   the daily-load term (`load_coef × (stops − load_ref)`) extrapolates on
   routes far shorter than the inspector's typical day (`load_ref` 12–20).
   On a 5-stop route it pushed the first stops over an hour later and the
   never-earlier rule then flattened every stop to one time. Bound the
   term to the range it was learned on, and test short routes.
5. Freeze the reference vectors as regression tests and retire the model lab.

**Drive time is calculated, never learned from actual times (maintainer,
2026-12-13).** An inspector's recorded time marks roughly when they were at
the site, give or take a few minutes; it is not a start or finish stamp. So
the gap between two recorded times cannot be read as a drive. Instead:

- **Drive minutes come from the street network** (OpenStreetMap streets,
  refreshed by a maintainer tool and kept beside the model pack): the
  shortest driving route between the two stops' Accela coordinates, each
  stop placed on its own street, one-way streets respected, at expected
  speeds per road class adjusted for time of day, plus a fixed allowance
  per trip for leaving and parking. Starting speeds approved by the
  maintainer (2026-12-13): residential 20 mph, collectors 25, arterials 30,
  the Beltline and highways 45-55, slower around noon and 3:30-5:30 PM.
  City vehicles have no GPS tracking, so there are no measured drives to
  check them against. The speeds and allowances are written,
  reviewable settings, not values fitted to the recorded times.
- **Recorded times are used only for what they are good for:** roughly
  when the inspector reached each site. They train the first-stop time,
  the time spent at a site by inspection type and inspector (the gap
  between two recorded times minus the calculated drive, which absorbs the
  few-minute uncertainty), and the per-inspector corrections; and they
  score accuracy.
- Measured driving times (city vehicle GPS, or test drives) would be the
  only acceptable way to adjust the expected speeds.

**Street map (6.74).** `tools/make_street_map.py` (maintainer only, dev
packages pyarrow and pyproj in a throwaway environment) reads OpenStreetMap's
drivable roads through Overture Maps (release 2026-11-18.0 for the first
map) around Madison, splits them at every junction, turns one-way
restrictions into directed streets, keeps the largest part every junction
can reach and leave, and writes `street_map.json` on Accela's grid
(EPSG:7599 feet). The file is OpenStreetMap data (ODbL, "(c) OpenStreetMap
contributors"): it is never committed here and goes in the share's
`arrival_model` folder. The first map: about 15,000 junctions, 21,800
streets (6,700 one-way), 2,000 road miles, 1.1 MB. `arrival_streets.py`
reads it strictly and calculates a drive: each stop placed on the nearest
street (1,500 ft at most), the quickest route obeying one-way streets at
the class speed (residential, unclassified and living streets 20 mph;
tertiary 25; primary and secondary 30; ramps 30; trunk 45; motorway 55),
or the posted limit when it is lower; times 1.15 from 11:30 AM to 1:00 PM
and 1.25 from 3:30 to 5:30 PM; plus 2 minutes per trip. The class mapping
follows the approved speeds; the two factors and the allowance are starting
values awaiting the maintainer's review. Lakes need no special handling:
the streets go around them. `arrival_admin.py streets` checks the map and
`drives DAY` lists each inspector's calculated drives beside the recorded
gaps, a check of the speeds (many gaps shorter than the drive would mean
they are too slow), never a way of fitting them.

**Instructions:**

1. Implement fixed, date-bound `ROUTE_DAY_SQL` in `report_scripts.py` using the
   verified mappings. Register the raw source in `_SQL_REPORTS`,
   `DATABASE_VIEWS`, `SOURCE_CONTRACT` and the generated source manifest. Add
   `db_route_day_live`, a count-only probe of exactly the same population.
2. Implement the adapter replacing `UnverifiedRouteSource`. Reuse scoped
   request validation, SQL worker deadlines, query hashing, bounded cache and
   single-flight behavior. Read a complete date scope, never a selected
   inspector/filter subset; no per-stop query, pagination or silent truncation.
3. Finalize the draft columns/budgets against actual values. Preserve agency,
   CAP tuple, inspection ID and raw display text; reject missing or colliding
   structural identities. Ensure board/engine/cache use the same verified tie
   rule. The current synthetic tie rule is composite identity; change it only
   when the source evidence establishes a different rule.
4. Separate route availability from projection availability. Add an explicit
   route-only release policy: **a configured model must not turn on times during
   IA1**. Currently the derived service projects whenever it has a usable pack;
   `CONFIG.ARRIVALS.ENABLED` controls section availability, not this safety gate.
5. Register the section when a verified route source is available, while keeping
   the placeholder hidden and fixture mode developer-only. Add the operational
   route-source status to diagnostics without paths or record contents.
6. Test complete-empty versus source failure, oversize/missing identity, missing
   projection inputs, duplicate/fractional order, unassigned stops, changed
   source rows, concurrent readers and late/out-of-date answers. Retain the full
   route when a known inspector's route is incomplete; emit no times for it.

**Completion criteria:** automated gates pass; city counts and complete stop sets,
assigned identities and order match Accela for at least three inspectors across
two days. Supervisors understand incomplete, unassigned, empty and failed states.
The gated pilot shows route order without projections even with a model present.

## 4. IA2b — finish integration and model operations (P1)

**Objective:** connect the existing calculation to verified routes and make it
useful across staff workflows, without rebuilding IA2a.

**Dependencies:** IA1/source proof for live work; Q-10/Q-11 for model rollout.
Synthetic UI, compatibility and tooling work may proceed before IA0 completes.

### 4.1 Cross-view discovery and parent details

Requirements R-UI-12/R-UI-13 and D-12 remain unfinished end-to-end. The current
`arrivalBadge` helper is not a shipped badge or a safe composite parent join.

- Add a typed inspection subject/record adapter using agency + full CAP tuple.
  Public permit number is display/search text, not the join key. Test identical
  numbers across identities, multiple stops and parents absent from loaded
  permit lists. Counts must use composite parent identity too.
- Add “Today's inspections” Full details and a shared all-view lookup/search
  which can find route-only permits. A badge focuses the exact stop; use shared
  Accela link/copy helpers and explicit module preferences everywhere.
- Provide a per-profile background-discovery opt-out and on-demand check. Show
  “not checked”, “unavailable”, “stale” and “checked, none” distinctly. Do not
  infer “no inspection” from a missing badge or a failed request.
- Keep one shared date-scoped read and one freshness policy for board, lookup,
  badges and details. Refresh/new-day changes must update all consumers.

### 4.2 Trust, lifecycle and accessibility completion

- Finish the derived contract checks for source provenance, stop/count totals,
  prediction numeric/text agreement and nested field budgets. Bind UI accuracy
  wording to full-fidelity evidence for the exact model; do not display a
  generic accuracy claim from an unrelated calibration summary.
- Add browser regressions for overnight/DST changeover, sleep/resume, an old
  day's late response, failed refresh with a retained snapshot, model promotion,
  last-good/recovery and new inspector IDs. Unit date tests alone do not prove
  those event paths. Preserve route filters, focus, folding and scroll.
- Verify keyboard/screen-reader navigation, full filtered printing, Copy list,
  high contrast, standard 24-inch/1920×1080 display and 125%/150% scaling at
  measured maximum route size. No rendered row cap may omit printed stops.
- Keep raw fetch time, calculation time, route/model/query/engine identities
  distinguishable. Unknown/future calibration age needs a warning; unknown
  Madison date cannot certify today's predictions.

### 4.3 Shared model, concurrency and recovery

- Test immutable publication, pointer/checksum/schema validation, compatible
  fallback, corruption, rollback and old/new dashboard versions from **two
  intended staff accounts** (Q-10). Compare active inspector IDs and aliases
  with model vocabulary (Q-11); do not silently remap people or result authors.
- Harden/rehearse the share reader lifecycle: it currently bounds a hung read
  to one daemon thread and a caller deadline, but cannot cancel/restart that
  thread. Decide and test a recoverable bounded worker strategy before rollout;
  no accumulated processes, orphan handles or whole-dashboard stalls.
- Measure simultaneous status/prediction reads and background SQL load across
  staff computers. The runtime currently serializes source/model work; do not
  increase concurrency without evidence or discard the existing SQL limits.
- Rehearse last-good persistence failures, unavailable local storage and model
  rollback end to end. Finish the staff-facing enable/disable and recovery
  runbook; no install-time path or credential leaks in diagnostics.

**Completion criteria:** all-view discovery/details and controls satisfy the
above regressions; two accounts read a real compatible pack; route, query,
engine and normalization identities are recorded; performance and recovery are
measured on city PCs. Staff times remain gated until the comparison/pilot gates.

## 5. IA3 — prove three different kinds of parity (P1)

**Objective:** establish what matches, with reproducible inputs and honest limits.
Requirements R-PV-1–R-PV-3 and R-ML-1–R-ML-4 remain the evidence contract.

**Dependencies:** IA2b integration and Q-8; isolated tooling can start earlier.

1. **Engine parity:** extend the existing 24 synthetic reference cases where new
   verified inputs expose gaps. Then replay four weeks of archived route sheets
   through the real model-lab Predictor and dashboard engine using the same pack.
   Compare minute outputs within 1e-9 and displayed text exactly; never edit
   expected vectors to bless a difference.
2. **Source parity:** compare SQL and spreadsheet stop membership, inspector,
   order, raw/normalized type/category and address keys at a matching snapshot.
   Report missing/extra/changed keys separately from engine differences.
3. **Historical production parity:** compare old output only when original
   inputs, code, model/calibration, geocodes and extraction timing are known.
   New SQL over an old date and a newer pack is a replay, not proof of equality.

Build a local DEV1-friendly capture/comparison command and manifest binding date,
cutoff, row hash, query hash, engine/normalization contracts, full model hash and
reference commit. Keep real evidence outside the repository. Aggregate/redacted
reports must retain missing snapshots and unexplained differences visibly.

**Completion criteria:** zero unexplained engine differences, reconciled source
differences, explicit historical limits and working prospective capture before
the trial begins. Define local evidence retention/access and model promotion
thresholds (bias, MAE, coverage, window width) before IA5.

## 6. IA4 — small staff pilot (P2)

**Objective:** front counter and supervisors can find work and interpret its
limits while old schedules continue.

**Dependencies:** IA3; supervisor availability. Resolve Q-14 group order and
Q-16 completed-stop presentation; preserve D-10 calculation membership. Validate
Q-15 discovery opt-out and Q-17 weekly upkeep defaults in practice.

**Instructions:** pilot the three staff tasks: find by permit/address from any
view; identify the correct inspector and inspection; distinguish complete,
incomplete, unassigned, unavailable, stale and route-based projected information.
Include route-only permits and two inspections on one record. Record dated
feedback, fixes and sign-off; preserve current model/route evidence.

**Completion criteria:** participants complete those tasks without interpreting
past times as actual arrivals or missed appointments. Owner agrees pilot scope,
accuracy wording and model promotion thresholds. Field/mobile/public acceptance
is separate.

## 7. IA5 — snapshot-bound trial and SA18 (P2)

**Objective:** accept the actual integration, beyond synthetic checks.

**Dependencies:** IA4; prospective manifests and old production identities.

Run ten consecutive eligible city business days after the old export, using
matched snapshots and two accounts. Keep failed days; explain each difference.
Material source/engine/normalization changes restart the counted run. Model-only
changes retain distinct manifests and require parity for each pack.

Record SA18 with [ACCEPTANCE_RECORD_TEMPLATE.md](ACCEPTANCE_RECORD_TEMPLATE.md)
in [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md):

1. Full stop membership/inspector/order checks for two days and three inspectors,
   including completed/no-access, unordered and repeated-parent cases.
2. Ten-business-day comparisons with zero unexplained differences and explicit
   limits on unavailable historical evidence.
3. Cross-view search, route-only discovery, composite parent details, filters,
   counts, full print and all 20 sampled Accela links work for intended accounts.
4. Distinct not-checked/empty/failed/incomplete/stale/model-fallback states;
   route-based meaning understood; refresh, midnight, DST and sleep tested.
5. Two-account share access, weekly primary/backup upkeep, compatible rollback,
   thresholds and evidence-retention/access policy rehearsed and approved.

**Completion criteria:** dated acceptance names the tested app/model/source
versions and scope. CI does not complete any of these city/source-owner checks.

## 8. IA6 — model handover and controlled output retirement (P2)

**Objective:** make the dashboard the agreed internal reference without losing
an operational fallback.

**Dependencies:** IA5/SA18, Q-12/Q-13 recipient inventory and owner go/no-go.

- Name primary/backup maintainers. Weekly: obtain uncovered actuals; snapshot;
  run isolated feedback/validation; compare metrics to thresholds; export,
  publish and confirm version/hash/calibration date on two accounts. Define
  missed-week escalation and new-inspector/type/address maintenance.
- Until handover the old weekly task remains the only live model writer. Back
  up coherent model/buffer/geocode/config data and task definitions. Test resync
  dry-run; disable old writer before the maintainer workflow becomes sole writer.
- Disable, do not delete, agreed email/Power BI/comparison jobs. The maintainer
  approves/delivers recipient notices; this review sends none.
- Rehearse app/feature rollback and atomic compatible-pack rollback. Re-enable
  old jobs with a coherent data restore in a measured target under five minutes;
  keep failed-release evidence. Change no installed staff files in place.

**Completion criteria:** retirement agreement, task backups, first weekly run,
backup-operator rehearsal and rollback evidence are recorded. Keep old outputs
until this gate; no planning or synthetic PR authorizes their retirement.

## 9. Initial budgets to verify

| Scope | Target and remaining measurement |
|---|---|
| Raw source | Draft 2,000 stops / 2 MiB / 400-unit field values; measure Q-9 and finalize SQL transport semantics |
| Query | Typical ≤10 s, initial SQL timeout 60 s plus worker overhead; measure cold/warm and multi-PC load |
| Model | 8 MiB and existing nested limits; verify real-pack sizes and shared-folder timing |
| Derived answer | 4 MiB / 2,000 stops; finish nested/provenance/count consistency checks |
| Compute/render | ≤50 ms calculation and ≤200 ms render at 300 stops on a staff PC; test the measured maximum too |
| Refresh | 10-minute background interval with jitter/backoff, bounded waits and one shared in-flight read; prove city concurrency |

## 10. Recommended next development slices

1. **Source facts first:** complete Q-1/Q-2/Q-3/Q-4/Q-7 through the existing
   no-Git kit, then remaining IA0 comparisons and workload measurement. Return a
   redacted mapping/decision sheet, not a staff deployment for each experiment.
2. **While source answers are gathered:** finish composite-parent discovery,
   an explicit route-only/projection release gate, profile opt-out and lifecycle
   browser tests using synthetic fixtures. Preserve the current engine/vector
   baseline; avoid another architecture rewrite.
3. **First live slice:** fixed full-day source + count probe + adapter, route-only
   pilot and two-day source acceptance. Then real-pack integration and local
   snapshot comparison tooling.
4. **After proof:** pilot, ten-day SA18 trial, weekly handover and approved
   retirement. No new production views are needed to complete this sequence.
