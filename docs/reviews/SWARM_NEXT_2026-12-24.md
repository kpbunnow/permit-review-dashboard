# What to build after 7.54

Reviewed through [#391](https://github.com/kpbunnow/permit-review-dashboard/pull/391).
This is a proposed order for the coordinator. Keep assignments in the
[live backlog](../swarm/BACKLOG.md). The 7.54 verification pass covers the
candidate through #391. City acceptance and authorization to distribute remain separate.

## First, protect current work

- **P0 · Coordinator and V.** Close TRIAL-110-C against #391 once its recorded
  review and main checks are reconciled. Keep the city checks open. Review the
  7.55 fixes for TRIAL-101-I, TRIAL-111-S and TRIAL-112-P together before
  scheduling more work on those files. Test a real visit and a cancellation
  at different sites at 9:50, an update with a locked settings file, two
  successive repairs and both refresh orders. Do not activate a model or deploy.
- **P0 · P with O · TRIAL-99-P.** Get the three aggregate counts from the
  [city checklist](../swarm/BACKLOG.md#city-pc-checks) for #365 and #366.
  For each nonzero case, reproduce it offline before changing any decision.
  A dated pass plus an undated failure needs a visible verification reason
  when their order is unknown. A task reopened in place must not inherit
  an earlier start. Check queue, count, details, copy and email together.
  Record zero counts and defer that branch of work if no cases exist.

## Highest benefit for new functionality

**P1 · L with O · Prepare SL3 while city evidence is pending.** A Site Plan
reviewer should see that a building plan was approved at the same location
and know which record to verify. This can replace repeated manual searches.
The [worksheet](../SQL_INTAKE_SL1_BUILDING_APPROVAL_AT_SITE.md) and
[matcher](../../tools/location_match.py) already exist. Do not rewrite them.

1. **Start offline now.** Build a synthetic adapter test for the proposed SQL
   result. Preserve each side's full key, all addresses, parcels, filing date
   and current workflow evidence. A list of matching pairs alone loses sites
   with zero results and can hide competing projects. Include the source
   coverage, unmatched sites and counts of records that could not be compared.
   Never join by the display number alone.
2. **City gate.** Run the seven metadata checks and five hand lookups in
   the worksheet locally. Confirm parcel formats, review keys, filing date,
   reopened reviews and status vocabulary. Keep identifying data on site.
   Only then write one fixed read-only companion query for Site Plan.
   Prove the adapter produces the same results as the synthetic reference,
   including nonprimary addresses, cancelled permits, shared campuses,
   duplicate rows, changed units and a partial or failed read.
3. **Blind pilot.** Staff classify at least 30 varied pairs before seeing the
   matcher's label. Include known missed matches and nearby unrelated records.
   Keep aggregate counts of correct matches, false positives, misses, possible
   matches and unverified records. Any false confident match blocks promotion.
4. **G with L and P · TRIAL-96-G.** Only after the pilot, add an independent
   Building plan filter with Same location, Possible match and Unable to verify.
   Count Site Plan records once. Show permit links, approval dates, conditions
   and match reasons in Full details. Keep older approvals separate. Combine
   with task and staff filters and preserve the one-year window. An alert must
   never advance LM, change issuance eligibility or imply an Accela relationship.

## Next independent work

**P1 · I with P · Check the reliability of arrival windows.** Use existing
saved predictions made before the result. Start with synthetic days, then
ask the city for aggregate results from authorized days. Compare plan and progress windows on the same stops using their recorded
basis. The first saved forecast can already be a progress update. Exclude
mixed-model days from model comparisons. Report sample size, median absolute error,
share inside the window, median width and withheld projections by trade and
route position only where recorded. Existing histories lack trade, position
and stops with no projection. Use a separate prospective sample for those
breakdowns and the withheld count. Exclude cancelled visits and separate delayed result entry
from observed arrival where possible. A result timestamp alone cannot prove
arrival accuracy. Recommend a model change only on independent days with a
measurable gain and no hidden widening of windows or loss of coverage.

**P2 · S with G · TRIAL-56-S.** Investigate the PowerShell stall only if it
recurs. Keep its timeout. Under D-77 skip general loading-speed work. Keep
the release comparison and regression checks.

## Dispatch

Assign L the offline SL3 adapter tests and I the arrival-window evaluation.
Give P the date exceptions when counts arrive and a writer slot opens.
Use independent verification for changed decisions, let CI run the repeated
checks, and keep real data and staff identities out of fixtures and PRs.
