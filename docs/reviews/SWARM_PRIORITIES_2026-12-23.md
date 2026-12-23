# Swarm priorities after 7.52

December 23, 2026 · Proposed work order for the coordinator

Read alongside [the live backlog](../swarm/BACKLOG.md) and [the coordinator snapshot at 29339f9](https://github.com/kpbunnow/permit-review-dashboard/blob/29339f9/docs/swarm/BACKLOG.md). The backlog owns assignments and holds. This review proposes the order and new items. It grants no release, staffing or policy approvals.

## First handoff

1. Review [#358](https://github.com/kpbunnow/permit-review-dashboard/pull/358) once, before resuming the two paused assignments. Base 7.52 already contains #355 and #356 via #357. Do not redo them. Keep TRIAL-89-O and TRIAL-62-S dropped. Keep Withdrawn and Closed routing unchanged.
2. Compare the issuance query with the current version on an authorized workstation. Use the [SQL development loop](../SQL_DEVELOPMENT_LOOP.md) for the issuance check. Verify elapsed time, access to history and both contact tables, and equal task counts, balances, fees, holds and decisions at a common snapshot. Check a professional with zero regular contacts, an applicant with no professional, both, older schema 3 XML, several professionals and two permits at one address. Verify status, latest Intake, filing-only and entirely missing dates. An issuance due date is never evidence of a start. Check both issuance queues, age sort, Contact and Full details. Keep data on the workstation and record aggregate outcomes only.
3. Reconcile #358 with the reservations on 57-reports.js, 36-record-facts.js and 75-drawer.js. Keep the maintainer's pause. On release, give each owner a fresh base. Only the coordinator edits the backlog. Do not let two branches rebuild the same distribution for a batch without one integration owner. Keep all current approval and verification requirements.

## Priority order

Within a row, work left to right unless a dependency blocks it. IDs without a new specification below keep their existing owners, dependencies and completion tests. P0 protects decisions and contacts. P1 improves daily work. P2 is preventive work and P3 can wait for nearby edits.

| Order | Work | Outcome |
|---|---|---|
| P0 first pair | TRIAL-85-P and TRIAL-55-L | Preserve contact uncertainty across views. Preserve D-68 wording for a set-aside task, with unchanged ages and totals. Check both with #358. |
| P0 evidence | TRIAL-27-S, TRIAL-26-O, TRIAL-68-O, TRIAL-74-G | Surface skipped verification, include online scope, wait for actual source completion and catch wrong recipients on screen. |
| P0 field decisions | TRIAL-52-I, TRIAL-39-P, TRIAL-53-P, TRIAL-42-P, TRIAL-17-P | Stop projecting canceled visits, handle undated inspection results, verify Final ordering and reopened certificates, test the missing zoning-letter hypothesis. Reuse existing cases first. |
| P1 staff experience | FD1, TRIAL-31-G, TRIAL-46-G, TRIAL-16-G, TRIAL-86-G, TRIAL-83-O | One coherent details view with consistent entry points, keyboard access, labels and failure messages. |
| P1 Site Plan | TRIAL-38-S, SL1, SL2, SL3 | Reconcile workflow order, then measure location matches in shadow mode. Only SL3 changes staff screens. |
| P1 quality and continuity | QC1, TRIAL-81-O, TRIAL-80-P, TRIAL-40-I | Catch lost fields, keep tied rows stable, avoid repeat paints and explain cleared route order. |
| P2 verification and reliability | TRIAL-88-S, TRIAL-41-S, TRIAL-51-S, TRIAL-82-S, TRIAL-56-S, TRIAL-60-S | Challenge real parser growth, names, launch paths and evidence. Collect Windows timings before changing CI. |
| P3 opportunistic | TRIAL-25-S, TRIAL-14-S, TRIAL-71-P, TRIAL-44-S | Speed local checks only with failure parity. Update references and comments alongside related changes. |

## New assignments

### FD1 — Full details with one reading order

**G leads, P and I review.** Start after TRIAL-55-L. Prototype before changing production. Coordinate the related display items above, keeping their own tests. Reuse the existing drawer, detailLead, track registry, review table and contact controls in src/js/75-drawer.js and 72-contacts.js. Avoid a second renderer.

The synthetic balance-due case repeats the reason in the facts, status and latest comment. The raw workflow can say Ready while payment is outstanding. Put the decision and next step first. Keep raw workflow clearly labeled under the selected task. Never suppress a real comment or warning.

| Region | Example with synthetic data |
|---|---|
| Sticky identity | BLD-TEST-01 · 100 Example St · Open in Accela · Copy · Close |
| Decision | **Balance due $40** · Check payment · 14 business days since filing |
| Main column | Current task, assignment, blockers, latest comment, then open work on this record |
| Side column | People and roles, source warnings, selected recipients, Create Email. Expand templates on demand. |
| Below | Completed work and secondary facts with counts, expanded on request. Keep required safety evidence visible. |

For Site Plan show remaining agencies first. For Issued permits retain the inspections lead. For certificates keep manual Fire checks visible. On narrow displays stack the same reading order. Preserve the original row, filters and scroll on close. On refresh keep expanded sections and valid selections only for the same record. Never carry recipients to the next permit.

**Accept when** screenshots at 1920×1080 and 1536×864 in both themes show status, next action and owner without opening a second panel. Test keyboard focus, Escape, accessible table scrolling, long comments, no contacts, stale data and multiple roles. Compare five representative records with the current drawer. Require the same facts, links, warnings, recipients and decisions. Measure time for staff to find the blocker and correct contact before and after. Target 20% faster with zero wrong answers. Update the manual only after sign-off.

### QC1 — Detect missing information before staff report it

**O leads, S and P review.** Start after #358. Add synthetic checks for an issuance-only permit, a permit on two reports, a removed professional, an older export and an identity collision. A browser fixture should pass the actual emulated SQL answer through parsing, refresh, sorting, row, details and email choices. Include a status-less balance due record. Check the age basis and professional email against an independent expected result.

**Accept when** independently dropping each date or professional projection, swapping contacts, or changing a due date into a start causes the appropriate test to fail. Genuine absence must stay unknown. No golden update without a reason. Propose optional local counts by date basis and contact availability, without any names, IDs or addresses. A missing contact alone never changes readiness.

### SL1 — Verify approval and location sources

**S leads, L and P review.** Depends on confirmed location fields and an authorized city comparison. Begin with the existing one-year active Site Plan scope. The visible Building Code queue can lose a record after approval. The 180-day history report is bounded. Neither can establish that no approval exists. The current Site Plan query projects a display address and full key but no parcel identifier.

Design a separate fixed, read-only companion query, loaded with Site Plan only. Verify the available parcel identifier, active association, address components and key joins against the city schema before coding SQL. Use agency and all three internal IDs on each side. Retain all active parcels and site addresses, never the owner's or professional's mailing address. Narrow the search to active Site Plan locations first. Avoid one query per row. Return only pair keys, public permit number, evidence, current approval status and date, street and unit for comparison. No contact fields.

Confirm which permit types count as building plans. Require an explicit completed Building Code Plan Review approval in the latest applicable cycle. Exclude Not Required, zoning-only approvals, superseded approvals, canceled or void permits and reopened or ambiguous reviews from positive matches. Propose approvals since Site Plan filing for the default alert, with earlier approvals as separate context only if approved. Decide how to treat issued or closed permits and projects where building approval predates filing. Never silently use permit issuance as proof.

**Accept when** the source owner confirms the field mapping and timing policy, an independent sample covers post-approval permits absent from the current queue, and the SQL contract, synthetic fixtures, manifest, limits, stale and failure behavior and city timings are documented. Unverified rules block staff alerts.

### SL2 — Test location evidence without creating relationships

**L leads, S and O review.** Depends on SL1. Index by canonical parcel and normalized civic address. Preserve leading zeroes, street numbers, fractions, directions, locality, suffixes and units. Normalize only documented equivalents. Never use substring, street-only, fuzzy or proximity matches. Deduplicate by full Site Plan and building permit key pair. Evaluate conflicting evidence before positive rules.

| Evidence | Proposed display |
|---|---|
| Same parcel and exact compatible site address including unit where applicable, one plausible project | Approved review at this location |
| Parcel only, exact address with missing parcel, missing unit on one side, campus, parcel split, multiple plausible projects | Possible match · verify |
| Explicit different units, conflicting known parcels or unrelated addresses | No positive alert. Keep conflicts for diagnosis. |
| Missing location, stale, failed, partial or capped source | Unable to verify. Never count as no approval. |
| Current complete lookup with usable evidence and no candidates | No matching approval found |

**Accept when** independent fixtures cover repeated addresses, multiple buildings on a parcel, multi-parcel projects, shared units, differing directionals, same site across years, reordered answers, reopened tasks and contradictory evidence. Require zero false positive high-confidence alerts in the synthetic set. Have staff adjudicate at least 30 varied candidate pairs plus known missed cases on the workstation. Report precision, misses, ambiguity and coverage separately. Any false positive blocks promotion of that rule. Retain only aggregate results.

### SL3 — Site Plan filter and in-record notice

**G leads, L and P review.** Depends on approved SL2 results and FD1 layout. Add a separate **Building Code approval** filter with All, Approved at location, Possible matches, No match found and Unable to verify. Count unique Site Plan records. Show each candidate and reason in details, even if a stronger candidate sets the filter group. A partial lookup stays unverified. Show a quiet badge on the row and the permit link, date, basis and freshness in details. Example wording is “Building Code review approved on this parcel. Verify the project.” Prefer “Same parcel and address” when both agree.

**Accept when** combining the filter with task, staff, department and LM readiness gives the expected records and counts. Reverse refresh order, errors and withdrawn approvals must remove unsupported positive badges. Do not merge records, infer parentage, change LM readiness, send email, assign tasks or advance workflows. This is location evidence for staff, never a project clearance.

## Copy-ready coordinator prompt

```text
Read AGENTS.md and the current coordinator branch before assigning work. Follow the December 23 swarm priorities review. Preserve every live pause, existing owner, decision and acceptance gate. Check PR #358 first and do not rebuild its fix. Reconcile shared files against the final merged base. When released, start TRIAL-85-P and TRIAL-55-L in their reserved lanes. Keep two writers at most and one integration owner. Use scripts for counters, GitHub for required suites and an independent V for high-risk behavior. Reserve Claude reasoning for engineering decisions, identifying defects and solving problems.

Add FD1, QC1 and SL1–SL3 to the coordinator backlog as proposals with their dependencies. Start FD1 with synthetic before and after examples. Start SL1 with a schema and decision worksheet. Do not guess parcel mappings or release an alert without approval. Report the candidate head, affected decisions, failing example, verification evidence, remaining city checks and the next blocked decision. Never send email, deploy or access live city systems as part of automated work.
```

