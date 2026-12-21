# Inspection arrivals: remaining development plan

*Revised 2026-12-16 through v6.90. This is the
remaining-work plan. [ROADMAP.md](ROADMAP.md), item IA, owns current status.
The [December 13 review](reviews/ARRIVAL_REVIEW_2026-12-13.md) records corrections;
[the intake](SQL_INTAKE_IA_ROUTE_DAY.md) owns dated source evidence and Q-1–Q-13.
The [archived design](archive/INSPECTION_ARRIVALS_DESIGN_2026-12-12.md) preserves
stable requirement and decision IDs, subject to the later decisions below.*

The live route source and release settings already exist. Do not rebuild them.
The next work is to run the [city deployment checks](DEPLOYMENT_CHECKS_2026-12-14.md),
verify remaining real-source cases and validate the fitted/refit model before
broader staff use. The first city run and street-001 activation on December 13
are recorded; do not repeat that implementation work or erase its evidence. Version
6.76 implements the strict street-model/map pack and staff engine, with three
minutes per transition. [Training, export, activation and rollback instructions](INSPECTION_STREET_MODEL.md)
are implemented; they still need city acceptance. **Training does not activate
a model. Existing activated packs remain in use until explicitly replaced.**

## 1. Development boundaries

Preserve the dependency-free Python/PowerShell runtime, loopback-only server,
fixed read-only SQL, existing F/Q infrastructure and no-Git DEV1 workflow.
Keep personal tracking, the approved one-year Site Plan window, no new formal
Site Plan deadlines and explicit Permitting link preferences. My work & team
staff acceptance remains deferred. No live city services are used in CI.

Apply the maintainer's December 13–14 decisions.

- Release settings enable live routes and times by default. `arrival_routes = off`
  disables the source; `arrival_times = off` hides projections and keeps entered results.
  Shipping enabled is not staff acceptance. Do not revert this decision because
  the original design proposed a route-only first release.
- Read the full current-day Building route population live. Orders are set that
  morning; the daily reporting copy cannot represent that morning's plan.
  Sort numeric route order, then lowest inspection number. Same-site ties need
  no note; different-site ties keep their times with a visible warning.
- Retain completed inspections on the board. If Accela cleared the order,
  omit that stop from the planned route and comparison. Reliable entered
  times can still guide live progress. Never reconstruct or save route order
  outside Accela. Display filters leave the calculation unchanged.
- Recorded times approximate arrival, not start/finish or driving. Use the
  approved street-class speeds for drive calculation; never fit those speeds
  from recorded gaps. No fleet GPS is available.
- Approve checked days explicitly. Stop eligibility keeps added/diverted visits,
  excludes the agreed entry-time problems and combines same-minute visits at
  one address or within 500 feet. Training follows the recorded day, not route
  order. Added visits advance the route but are reported separately from the
  primary routed-visit error metrics.
- Initially keep weekly maintainer calibration, one production writer and old
  scheduled outputs. No automatic publishing, retirement, optimization, public
  output, notifications or shared tracking is authorized here. Entered-result
  progress, local accuracy history and the earlier-day comparison were later
  authorized in 6.78/6.79; preserve their tested scope and staff acceptance gates.

## 2. IA0 — establish source facts first (P0)

**Objective:** close remaining meaning and identity checks without discarding
already recorded city evidence.

**Dependencies:** source owner and city workstation. Use the intake as the
question/evidence register; this plan is not a second status table.

**Instructions:**

1. Complete Q-7's roughly 20-stop Accela comparison: full CAP identity, assigned
   inspector ID/name, order, address, type, repeated types and repeated permits.
   Include completed stops and a different-site tie. Existing counts and query
   success do not complete this GUI/business comparison.
2. Close the remaining Q-3 display-name/assignment verification, Q-5 vocabulary
   edge cases and Q-6 address mismatches. Four-week text/coordinate measurements
   are recorded, but unresolved differences must remain visible.
3. Finish Q-8 snapshot/extraction and late-result evidence, plus Q-9's missing
   median and completeness measures. Preserve the measured four-week maximum
   of 27 stops per inspector-day and 95% coordinate coverage as scoped evidence,
   not promises about every future day.
4. Record new results as dated, redacted summaries. Keep real rows, staff
   identities, model/map files and credentials outside the repository.

**Completion criteria:** outstanding Q-3–Q-7/Q-9 scope is explicitly resolved by
its owner; Q-8 historical limits are recorded. Preserve the successful route and
actuals query checks already in the intake. Q-10/Q-11 still need model/accounts
checks; Q-12/Q-13 still block retirement.

<a id="3-ia1--connect-the-verified-source-and-release-route-order-only-p1"></a>
## 3. IA1 — validate the live route source and controls (P1)

**Objective:** verify the shipped source and settings end to end; no new source
connection or report is needed.

**Dependencies:** targeted IA0 comparisons. R-RD-1–R-RD-8 and R-SV-1/R-SV-4
still apply, with the newer source/tie/default decisions in section 1.

**Instructions:**

- On two days and at least three inspectors, compare complete stop membership,
  assignment and order with Accela. Verify the pre-route empty state, resulted
  stops, missing coordinates, duplicated orders and incomplete inputs.
- Test both settings independently: routes off; routes live/times off; routes
  live/times on with and without a compatible model. Blank standalone/test
  settings remain off. A model publication must not override `times = off`.
- Check header/board refresh, failed refresh retaining labelled earlier data,
  diagnostics source/query identity, timeouts and approved maximum payloads.
  No page/filter may choose arbitrary SQL or project a truncated route.
- Verify actuals source meaning separately: its completed-day population is
  not the live route population. The 96-row query execution check is scoped
  evidence, not a claim that the day's results were all entered then.

**Completion criteria:** dated source/setting/recovery results, with unresolved
cases named. Default-on release behavior is preserved; acceptance is not inferred
from it or from synthetic tests.

### Maintainer training: next real-workstation run

**Objective:** assess the corrected offline trainer without changing staff times.
**Dependencies:** checked actuals, a local/shared model folder, a compatible
published reference pack for paired comparison and the approved street map.

1. Back up `approved_days.json`. Run `status --recheck`. The corrected v2 input
   digest covers eligibility, identity, type, site and coordinates as well as
   clocks/inspector. Earlier five-field entries remain readable but need
   explicit reapproval, even if their old clock fields did not change.
2. Review affected days with `review DAY`, correct errors in Accela, then use
   `approve --from … --through …`. The next working day must be over unless
   `--recent` is used after confirming every result is entered. The 400-day
   limit is per command, not a lifetime history limit. Only one approval update
   may run at a time; never edit the JSON to bypass a changed-input warning.
3. Check `streets` and `drives DAY`. The approved class speeds, one-way rules,
   coordinate grid and immutable map must match this run. Recorded gaps are a
   reasonableness check, never data for fitting street speeds.
4. Run `train --holdout N`. It holds out the most recent approved days with
   usable BI visits; empty/weekend-only data cannot consume the test set.
   Check days refused, usable visits, gaps excluded and comparison coverage.
5. Distinguish the all-visit candidate summary from the primary paired routed
   metrics. Added visits remain in the route calculation but not the primary
   errors. Unprojectable reference routes are counted, not silently hidden;
   no common routed comparison is a non-success result. Missing first-stop
   evidence reads “not scored,” not zero error.
6. This is a held-out **replay of recorded visit order**. It does not measure
   what staff saw that morning from a different planned route. Define actual
   acceptance thresholds before deciding that the model is better.

The trainer learns first-visit and site-time tables, keeping the agreed floors,
spread rules and low-confidence behavior. It subtracts a written street drive
timed at inferred departure; ambiguous slowdown-boundary gaps are excluded.
Per-inspector offsets and the lab's daily-load term are not silently
reintroduced. Current compatible reference vectors stay unchanged.

6.77 (maintainer decision, 2026-12-13, after the first city run projected
17 minutes early): two global day rules are fitted on the training days and
printed by `train`: extra minutes per visit (whole minutes, -10 to +30) and
the end-of-day compression point (3:15-4:15 PM, replacing the lab's fixed
3:15 PM). Both minimize average error on route-sheet visits replayed in recorded order;
`train` reports that view first. This is separate from measuring the actual
planned order or forecasts delivered to staff. `--refit` exports a model
refitted on every approved day after scoring. The morning rules for schema-1 packs still apply.
For [7.40 live projections](INSPECTION_STREET_MODEL.md#what-changes-in-740),
verify late-day remaining trips and windows on both street pack versions.
Compare matched next stops with and without progress, then check original
snapshots separately. Per-inspector extra time remains a possible later refinement.

**Completion criteria:** a dated run summary names eligible/held-out days,
refused days, paired coverage, routed/all-visit scope, errors and limitations.
No new model is published by this command.

### Street-map checks still required

The map builder remains developer-only; pyarrow/pyproj are not staff runtime
requirements. Real ODbL map data stays outside Git and carries its attribution.

- Verify sampled routes/one-way junctions, split/merged geometry and coordinate
  snapping on city data. Review the 1,500-foot snap distance, ignored posted
  limits below the current 15 mph floor, restricted/partial access and turn-rule
  limitations before treating approximate drive times as operationally proven.
- The class speeds are approved. The noon/late-afternoon factors still need maintainer review. The
  maintainer selected a three-minute per-trip transition for 6.76; confirm it
  against representative trips. No inference
  from recorded arrival gaps can approve different driving speeds.
- Record map source/release, CRS, full content hash, builder version and drive
  settings for reproducibility. Test missing/off-map routes and ambiguous
  slowdown boundaries. Measure build/read/route cost on staff hardware.

## 4. IA2b — finish integration and model operations (P1)

**Objective:** complete cross-view staff integration and validate street-model
activation without bypassing source/accuracy proof.

**Dependencies:** IA1 results and Q-10/Q-11 for real accounts/model access.

### 4.1 Cross-view discovery and parent details

- Connect typed inspection subjects using agency plus full CAP tuple. Public
  permit numbers are for display and search. [7.19](../CHANGELOG.md#719)
  uses the full parent key for route and day counts. The `arrivalBadge`
  helper skips ambiguous display numbers. Before exposing it, require the
  calling view to supply the full parent key too. Cover duplicate labels
  on different parents and different labels on one parent.
- Wire actual badges, Today's inspections Full details, exact-stop focus and
  lookup for route-only permits absent from review/issued lists. Reuse shared
  Accela links and explicit module preferences.
- Finish profile opt-out/on-demand UX and consistent not-checked, empty,
  unavailable and stale states. The computer source setting exists; it is not
  a per-profile UI control. One shared date-scoped read feeds all consumers.

### 4.2 Trust, lifecycle and accessibility completion

- Finish nested/provenance/count consistency checks and prediction numeric/text
  agreement. Bind accuracy wording to the exact validated model and scope.
- Add full event-path tests for midnight/DST, sleep/resume, previous-day late
  answers, model promotion/fallback and restored source settings. Unit dates
  and synthetic refresh checks do not establish real-workstation behavior.
- Repeat the [6.90 browser scenario](../tools/smoke/inspections.cjs) on a
  pilot workstation with a long day and normal office scaling. Tab to a permit
  several inspectors down, refresh and confirm the same link stays in view.
  Check screen reader navigation and compare the first and last filtered
  permits in Copy list and Print, including a folded inspector. Record the
  route count and slowest redraw. Keep projection meaning distinct from
  work-list reminders.

### 4.3 Shared model, concurrency and recovery

- Exercise the implemented 6.76 strict street-model contract, embedded map
  identity, schema checks and compatibility/rollback on city clients. A raw
  v6.75 trained object remains incompatible; retrain/export with 6.76.
- Capture source/query/approval fingerprints, training/holdout boundaries,
  map hash, speed/settings identity, code/normalization versions and score
  coverage. Recheck approval provenance before any future promotion.
- Agree real promotion thresholds, then rehearse `train --export` and explicit
  `activate` using the [runbook](INSPECTION_STREET_MODEL.md). Single-writer,
  checksum, atomic pointer/map/model last-good and legacy rollback checks are
  implemented. Verify real share/client behavior; ordinary training stays dry.
- Test two intended accounts, share permissions and Q-11 inspector aliases.
  Rehearse interrupted approval saves, concurrent commands and unavailable
  storage on a real shared folder. Synthetic OS-lock tests are not SMB acceptance.
- Finish a recoverable model-share worker strategy: the current bounded daemon
  prevents accumulated threads but cannot cancel a permanently hung share read.
  Measure simultaneous model/SQL reads before changing concurrency limits.

**Completion criteria:** joined staff flows, real two-account recovery evidence,
strict compatible distribution and an approved promotion/rollback runbook. No
staff acceptance is implied by automated pack/engine tests.

## 5. IA3 — prove three different kinds of parity (P1)

**Objective:** distinguish engine, source and historical production evidence.
**Dependencies:** source/adapter proof, replay tooling and Q-8 snapshot limits.

1. Keep the 24 model-lab reference vectors pinned for the current staff engine.
   For the new street trainer/engine, add independently generated reference
   cases, including boundaries, absent inputs and held-out coverage.
2. Compare SQL/spreadsheet membership, inspector, numeric order, text and
   coordinates at a matching snapshot. Reconcile source differences separately
   from arithmetic differences.
3. Four-week engine replay needs the same inputs, model/map/settings/code.
   Historical production equality additionally needs the old actual output and
   its original extraction snapshot. An old date alone is not time travel.
4. Record dates, model versions and aggregate coverage in the approved test
   log. Keep actual-order replay, forecast accuracy and in-sample window
   fitting separate. Mark missing original inputs as unavailable.

**Completion criteria:** zero unexplained same-input engine differences,
reconciled source differences and explicit absent-history limits. Promotion
thresholds for bias, MAE, coverage and width must be approved before IA5.

## 6. IA4 — small staff pilot (P2)

**Objective:** staff can find the correct inspection and explain the limits.
**Dependencies:** IA3 and supervisors. Q-14/Q-16 are presentation preferences;
Q-15 discovery and Q-17 weekly-upkeep defaults need real-workstation validation.

Test permit/address lookup from any view, route-only parents, multiple stops,
correct inspector and clear incomplete/unassigned/failed/stale states. Confirm
that past projected times are not read as actual arrivals or missed appointments.
Keep old outputs and record dated feedback and fixes.

**Completion criteria:** task-based pilot feedback with the tested model/source
scope. Field/mobile/public use remains separate.

## 7. IA5 — snapshot-bound trial and SA18 (P2)

**Objective:** accept the real integration beyond automated checks.
**Dependencies:** IA4, prospective manifests and approved thresholds.

Run ten consecutive eligible city business days at matching extraction scopes,
with two accounts. Preserve failed days and explain differences. Material source,
engine or normalization changes restart the counted run; model/map changes keep
separate manifests and require their own parity evidence.

Record SA18 using [ACCEPTANCE_RECORD_TEMPLATE.md](ACCEPTANCE_RECORD_TEMPLATE.md)
in [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md): complete membership/identity
checks, matched trial evidence, joined staff tasks, all failure/recovery states,
20 sampled Accela links, two-account model access, weekly upkeep and rollback.

**Completion criteria:** dated acceptance names app/source/model/map versions,
coverage and remaining limits. CI and default-on settings do not complete it.

## 8. IA6 — model handover and controlled output retirement (P2)

**Objective:** complete agreed internal handover with an operational fallback.
**Dependencies:** IA5/SA18, Q-12/Q-13 recipients and owner go/no-go.

Name primary/backup operators. Weekly: obtain uncovered actuals, back up,
review/approve, train/validate, review thresholds, export/publish and confirm on
two accounts. Define missed-week escalation and new inspector/type/address work.
Keep the old job the only production writer until handover; rehearse a coherent
model/buffer/geocode/map/config restore. Disable, do not delete, agreed tasks.
The maintainer approves and sends any recipient notices. This review sends none.

**Completion criteria:** retirement agreement, backups, first weekly run and
backup-operator/rollback rehearsal. Target restoration under five minutes,
measured on the real workstation; preserve failed-release evidence.

## 9. Initial budgets to verify

| Scope | Current bound / remaining measurement |
|---|---|
| Route/derived | 2,000 stops; raw 2 MiB, derived 4 MiB; validate nested/transport units at maximum size |
| Actuals | 3,000 rows per completed day; retain row/answer checks and typed date binding |
| Query | Initial 60 s timeout plus existing overhead; retain dated city timings and measure cold/warm multi-PC load |
| Model/map | 8 MiB pack / 16 MiB map; test true sizes, spatial-index/routing cost and shared-folder recovery |
| Approvals | 4 MiB; up to 400 days per command, history can grow beyond that; test shared-folder single-writer behavior |
| Compute/render | Targets 50/200 ms at 300 stops on city hardware; synthetic timing is not that measurement |
| Refresh | 10 minutes with bounded waits, jitter/backoff and shared in-flight reads; measure city SQL load |

## 10. Recommended next development slices

1. Run the Q-7 board/Accela comparison and close the explicitly outstanding
   field/address/snapshot checks in the intake.
2. Done 2026-12-13: older digests reapproved, trainer run on 27 weekdays,
   street-001 activated (37.3 vs 46.0 min average error; 17 min early). 6.77
   fits the day rules that bias suggested: retrain with `--refit`, compare on
   the board table and record the result. Confirm street parameters. Compare forecasts only where original
   evidence exists. The staff accuracy panel was removed in 6.84. Local
   forecast history does not store route orders. Test live progress and the
   earlier-day comparison with both retained and cleared orders using the
   [pilot checklist](DEPLOYMENT_CHECKS_2026-12-14.md).
3. Once results support promotion, rehearse the implemented street-model
   export/activation/rollback on city clients and record the accepted limits. Finish
   composite-parent discovery/details and source lifecycle tests in parallel.
4. Complete staff pilot, SA18 trial and weekly handover before retiring old jobs.
