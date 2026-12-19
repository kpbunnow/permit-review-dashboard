# Staff deployment checks — December 14, 2026

Updated December 16 for **6.89**. Keep the original 6.81 evidence in
[recorded acceptance](RELEASE_ACCEPTANCE.md).
Passing automated tests does not establish city access, source meaning or
real prediction accuracy. Record Pass, Fail or Blocked for each applicable
item. Keep real cases and staff details in your approved internal location.

## Before staff start

1. **Pin the release and model.** Use the 6.89 staff ZIP under test. Check its
   version in Support details after restarting. Write down the active model
   version and short hash; keep them stable during the check. Do not combine
   the rollout with an unreviewed model activation or new feature.
2. **Keep rollback ready.** Retain the prior complete application release,
   its update pointer and the current model pointer/pack/checksum. Preserve
   each user's settings, saved filters and personal tracking. Model rollback
   uses the checked basename with `arrival_admin.py activate`; see the
   [model runbook](INSPECTION_STREET_MODEL.md#roll-back). Application updates
   continue to use whole version folders; never edit installed files in place.
3. **Check a pilot computer first.** Run the normal desktop shortcut without
   administrator rights. Confirm 6.89, the intended theme/density, and the
   expected saved view. Refresh. The manual and error/recovery controls should
   be available. Automated tests cover missing/slow services; do not change
   city permissions or interrupt Accela work to simulate a failure.

## Core dashboard checks

| Item | What to do | Pass evidence |
|---|---|---|
| Intended staff account | Repeat a normal refresh under a second intended account. Open each used source/view once, including lazy-loaded Site Plan and Issued permits. | Sources return expected rows; unavailable sources are named rather than presented as zero work. A check on the maintainer's account alone is partial evidence. |
| Active work and Historic | Compare a few active tasks, an approved-only Historic record and a mixed Historic record with Accela. | Counts, task/owner and unfinished membership agree. Approved-only Historic work is absent; unfinished companion work stays visible. |
| Sign/Letter | Compare one sign and one open zoning letter with Accela. Open Full details for each. | A letter from Assignments has the Letter badge and the earliest task date. A missing source is flagged. |
| Issuance | Compare a known ready record and fee/hold/prerequisite examples if available. Check both regular and no-review queues. | Only the accepted Building/Zoning population and active unfinished Permit Issuance are admitted. Temporary/non-building records stay out; financial reasons agree with Accela. A missing suitable case is Blocked. N1/SA17 remains a separate acceptance gate. |
| Issued and intake | Check the used issued queues and Online Permits counts, dates, contact details and staff names against known cases. | Source completeness and queue boundaries agree; triage ages are not treated as legal expiration decisions. Preserve S1/I1/OP1's separate remaining checks. |
| Site Plan | Select LM Agency Verification and staff with an open child task. Check the one-year scope and a ready-to-advance example if available. | The open subtask matches the staff filter. Readiness requires an active parent and explicit completion of every reported child. No suitable ready case means Blocked, not Pass. |
| Accela links | In the desktop app, open A, visit Workflow without changing a status for this test, then open B and A again. Repeat after cold sign-in under the other account. | Every link opens its intended record. Permitting remains the default; an explicit confirmed profile choice still wins. No blank tab or previous-case reuse. |
| Basic staff actions | Check search, staff/status filters, Full details, saved filters, Copy list, Print and an approved email draft. | Choices and counts stay consistent; the copied/printed rows match the filter. Outlook drafts are checked manually and sent only by staff. My work & team acceptance remains deferred. |

## Inspection checks

| Item | What to do | Pass evidence |
|---|---|---|
| Route/source parity (Q-7) | Compare about 20 stops across at least three inspectors with Accela: membership, order, permit identity, type, category, assigned inspector and address. Include completed and tied-order stops. | The full route agrees before display filters. Same-site inspections remain separate rows with one arrival; different-site order ties remain qualified. Missing cases stay Blocked. |
| Model and travel | Confirm the same intended model/hash on pilot clients. Check representative short, downtown, highway and lake-crossing routes. | Street-network travel is primary, with one three-minute transition between visits. Investigate unexpected fallback counts in connection checks. Entered-result gaps include site work and cannot independently establish drive accuracy. |
| Live progress | Check a new result against Accela. Select its visible status, search and use Copy list. Check later stops and another inspection at that site. | The same result appears in all three places. A reliable time updates later visits. Completed work never gets a new estimate. |
| Cleared order | Run the [route intake checks](SQL_INTAKE_IA_ROUTE_DAY.md) with the direct query. Compare an inspection before and after normal result entry. Record the client platform. | A cleared order leaves the result visible without a position or projected time. The earlier day flags the gap. Confirm the next stop still has the right order. |
| Earlier day's results | Include a retained route, a cleared order, a same-permit type change, a different permit at the same site and an ambiguous pair. Check the AM/PM group if available. | An exact match wins even without a projection. Only an unmatched result with a unique different type on the same inspector, permit and site can use the fallback. AM/PM slips appear once. The calculation uses the current model. |
| Refresh and load | Refresh several times, switch days and return to Today with search active. Record query, parse and render times and worker counts. | Filters stay in sync. Slow history reads leave Today usable. If entered results fail, a warning appears even with times off. Verify the extra query load with the source owner. |

Entered time is when a result was entered, not a GPS arrival or an inspection's
start/finish. Projections are estimates, not appointments. The first city
street-001 training run is recorded as 37.3 minutes average replay error versus
46.0 for the reference model, with 17 minutes early bias. Those figures do not
accept a later fitted/refit pack or prove accuracy of tomorrow's live forecasts.
Do not promote a new model based only on synthetic replay or an unqualified
headline score; inspect coverage, bias and the stated validation scope.

## If a check fails

- Keep the tested prior version/model available and record the failure with
  Support details. Share only sanitized counts and error wording in GitHub.
- If inspection times are unsuitable, set `arrival_times = off` in the
  approved per-computer settings: routes remain, without projected times.
  If the inspection source itself is unsuitable or its load is excessive,
  `arrival_routes = off` hides that section. These are explicit operator
  choices; the shipped default-on settings are unchanged.
- Do not clear saved tracking, widen permissions, raise timeouts or alter
  readiness/fee rules to make a check pass. Continue staff pilot/retest for
  the affected feature. Existing accepted core behavior stays its own scope.

## Record the decision

Use a short internal record per check:

```text
Date/time (CT):
Application version / pinned revision:
Model version / short hash:
Check name:
Account role: maintainer / second intended staff account
Result: Pass / Fail / Blocked
Expected vs observed (sanitized):
Remaining action / owner:
```

No new city-workstation acceptance is established by this automated review.
Pending second-account, Q-7, source/business-rule and SA18 cases remain pending
unless the maintainer supplies a dated result. The [roadmap](ROADMAP.md) owns
their current status; My work & team testing remains deferred.
