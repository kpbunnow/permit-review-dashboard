# Development roadmap

Refreshed 2026-12-08 (America/Chicago) at v5.99. This is the authoritative
list of **open** work. Finished items are not repeated here; their one-line
record is under [Closed items](#closed-items-reference-only) and their history
is in the [CHANGELOG](../CHANGELOG.md),
[RELEASE_ACCEPTANCE](RELEASE_ACCEPTANCE.md) and the dated reviews in `docs/`.

## Where the project stands

The planned development is complete and accepted:

- **Staff acceptance passed.** User testing of 5.93 against SA01–SA16 was
  accepted on 2026-12-08 ([record](RELEASE_ACCEPTANCE.md#v593-staff-acceptance-a6-sa01sa16-accepted)).
- **The trials are now features (5.94).** Issuance, Other reviews and Review
  history keep the rules and definitions that were tested.
- **The foundation readiness gate is closed.** Record identity, typed
  subjects, versioned source contracts, explicit evaluation context,
  observations, per-view selectors and bounded history are all proven
  ([record](FOUNDATION_READINESS.md#readiness-gate-closed-2026-12-08)).

Development has moved to the next level: the first deferred lifecycle view,
**no-review issuance (N1)**, was requested by the maintainer and shipped as a
trial in 5.95. It needs its own staff check (SA17). Also open: one security
item waiting on the DBA, one wording item waiting on the maintainer, and
ongoing maintenance. Other lifecycle views start only when requested.

**Success** stays as before. Staff can quickly see their next action, the
real owner and status of parallel work, how old and how complete the evidence
is, and open the right record in Accela. Future views reuse the foundation
rather than copy loading, filtering, eligibility or detail logic.

## Standing rules (apply to all work)

1. **Correctness first.** Fix any newly reproduced regression before other
   work. Keep every R1–R10, dependency, observation/rollback, alias,
   per-view and maximum-history test. A new source or persisted format must
   bring its own failure and migration tests.
2. **Accepted behavior is the baseline.** A change to a source query, a
   readiness rule, the history definitions or the Site Plan window needs a
   staff/DBA re-check of the affected SA items before release, recorded in
   RELEASE_ACCEPTANCE.
3. **Deferred views stay deferred until requested.** No production queries,
   screens, policy calculations or empty tabs for: issued permits needing
   inspections, inspection results/history, or expiration/renewal monitoring.
   (No-review issuance was requested and is N1.)
4. **Scope limits stay.** Keep the 30-day Site Plan record-open-date window and
   no new formal Site Plan deadlines. Personal notes stay on each computer;
   shared messaging is on hold. The dashboard remains read-only.
5. **Architecture stays.** Single-file HTML, standard-library runtime,
   loopback-only serving, fixed release-controlled SQL, existing view IDs and
   saved preferences. No framework rewrite.

## Authoritative status register

Open items only.

| ID | Item | Priority / status | Remaining work | Waiting on |
|---|---|---|---|---|
| N1 | No-review issuance view | P1 / trial (5.99 expanded scope) | Active Permit Issuance with no Plan/Zoning tasks OR every reported review Not Required; source reason/schema 2, shared SQL/diagnostic population and regression evidence in [recent review](CODE_REVIEW_2026-12-08_RECENT_PRS.md). Run SA17 and targeted SA09 for the added types; original SA01–SA16 acceptance stands | Staff, DBA (SA17) |
| X1 | SQL transport encryption | P1 / blocked | The DBA confirms the SQL server presents a trusted certificate. Then add `Encrypt=True` to the connection string, test it on a city PC (every source still loads, `--diagnose --database` passes), and record it | DBA/IT (SA15 did not confirm the certificate) |
| X2 | Two disabled email templates | P2 / blocked | Enable them once their wording is approved; check the Outlook draft on a city PC | Maintainer wording |
| M1 | Maintenance | Ongoing | Regressions and staff-reported problems (Standing rule 1); Python and Windows updates within the 3.14 minimum; keep FOUNDATION_READINESS current when a source or contract changes | — |
| E1 | Inspection audience | Later / deferred | Discovery only, after an explicit request | Maintainer request |
| E2 | Enforcement audience | Later / deferred | Discovery only, after an explicit request; authorization at the query boundary | Maintainer request |

## Plan from here

### Now — the no-review issuance trial (N1)

- Distribute the checked 5.99 build and run [SA17](STAFF_ACCEPTANCE_V5_75.md#sa17--no-review-issuance-trial-595)
  plus targeted SA09 fee/hold/prerequisite comparisons for the added population.
- **Objective:** find no-plan-review permits that have reached issuance without
  manufacturing review tasks or bypassing the accepted readiness checks.
- **Confirmed scope:** the maintainer requested both explicit Not Required
  reviews and workflows with no Plan/Zoning Review tasks, and confirmed both
  use an active Permit Issuance task. Both groups are queried directly from
  SQL across Permitting record types. Unknown, blank or required review
  statuses do not establish the no-review classification.
- **Implementation:** the existing issuance source/track and `noreview` selector
  are reused. `NoReviewReason` distinguishes `no_tasks` and `not_required`.
  Schema 2 prevents older pages from misreading the expanded flag; older or
  unversioned copies show incomplete-coverage guidance. SQL and all three
  issuance diagnostics share `ISSUANCE_CANDIDATE_FROM_SQL`, so record types,
  agency/record keys and void exclusions agree. Diagnostic permit counts
  deduplicate concurrent issuance tasks; fee items are counted once.
- **Staff use:** open No-review issuance and select the **Ready to issue** card
  for the fully cleared queue. Balance due and Needs verification remain
  separate, with the same balance/invoicing/hold/open-task/freshness checks as
  Issuance. Inline and window details show why the permit was included and
  whether the evidence is live, downloaded or not current.
- **If SA17 finds different task/status/type semantics:** adjust only the fixed
  `ISSUANCE_REVIEW_BASIS_SQL` / shared population with regression fixtures;
  recheck SA17/SA09. Do not treat absence from the active-review report as proof
  of exemption or invent readiness for a workflow without Permit Issuance.
- **Done when:** real source/type/count comparisons and at least five varied
  permit examples pass SA17, the added rules pass targeted SA09, and the
  maintainer promotes the view. Synthetic tests do not close this gate.

### Now — keep the accepted release healthy

- 5.94 (trial labels removed from 5.93's tested behavior) is the accepted baseline.
- Recent PR fixes: [#112](https://github.com/kpbunnow/permit-review-dashboard/pull/112)
  restores parallel owners, qualifies no-review source wording and repairs the
  inline-details benchmark. See the [recent review](CODE_REVIEW_2026-12-08_RECENT_PRS.md).
- Handle staff reports as M1: reproduce with synthetic data, fix with a
  regression test, release, and re-check the affected SA item if the fix
  touches a query or rule (Standing rule 2).
- **X1** when the DBA answers. If the certificate cannot be trusted, record
  that decision and the accepted risk in RELEASE_ACCEPTANCE and close X1
  without a code change.
- **X2** when the wording arrives.

### Later — only on explicit request

None of these is scheduled. Each starts with discovery, not code:

- **Further lifecycle views** (issued permits needing inspections,
  inspection history, expiration/renewal); N1 is the worked example:
  1. Agree the daily need, source tables, keys and rules with staff and the
     DBA, using the open questions in FOUNDATION_READINESS.
  2. Build the view as a `kind: "record"` track and selector, following the
     [readiness recipe](FOUNDATION_READINESS.md) and the
     [new-view checklist](DIRECT_SQL_VIEWS_ROADMAP.md#new-view-definition-of-done).
     A source with a new key family declares its own identity contract and
     migration (F1/F5).
  3. Ship it as a trial with its own acceptance check.
- **E1 inspection / E2 enforcement audiences:** discovery of needs and
  authorization. Access is enforced at the database/query boundary, never by
  hiding a button.
- **Wider Site Plan scope:** needs an explicit scope decision. Then change
  `LAND_USE_SQL`, any SSRS equivalent and `CONFIG.LAND_USE.WINDOW_NOTE` together.
- **Larger lists:** add incremental rendering or paging only if staff report
  slowness and measurements confirm it (see [PERFORMANCE](PERFORMANCE.md)).
  Lists, search, counts and print must keep their full scope.
- **Shared messaging:** on hold. Restarting it needs a new decision.

## External inputs and owners

| Owner | Input needed | Unblocks |
|---|---|---|
| DBA / IT | Whether the SQL server certificate can be trusted for encrypted connections | X1 |
| Staff / DBA | SA17 for the no-review issuance trial | N1 |
| Maintainer | Promote N1 after SA17; wording for the two disabled email templates; any request for a deferred view or audience; update-share publishing permissions; branch protection and merged-branch cleanup | X2, Later items |
| SSRS owners (optional) | Fallback report publication; stable named Historic columns (positional columns remain a fallback risk) | SSRS fallback only; database-only views need no SSRS report |

## How to deliver an item

1. Read `AGENTS.md`. Confirm the item is open here and not waiting on an input.
   Reproduce a defect with synthetic input before fixing it.
2. One focused PR per item; cite its ID; say what staff will see.
3. Run the required Python/JavaScript/build/lint checks and add a browser
   scenario for DOM or filter changes. Keep the built HTML in sync. Bump
   VERSION and CHANGELOG for staff-facing changes (not for roadmap-only edits).
4. State what could not be checked off a city PC in "How it was tested on
   Windows", and arrange the re-check Standing rule 2 requires.
5. Move an item to Closed only with its merged PR, release and, where needed,
   acceptance evidence.

<a name="a1--fix-empty-sql-fallback-highest-priority"></a>

## Closed items (reference only)

All verified in CI and accepted in staff testing of 5.93 (A6, 2026-12-08)
unless noted. Their regression tests must keep passing.

| ID | Closed by |
|---|---|
| A6 staff and DBA acceptance pilot (SA01–SA16) | Accepted 2026-12-08; SA15 encryption left as X1 |
| C1 issuance | #80, #89, #91, #99, #103, #104; promoted from trial in 5.94 |
| C2/C3 Other reviews (trades and agencies) | #81, #88; promoted from trial in 5.94 |
| D1/R6 review-history metrics | #83, #86, #93, #98, #100, #105; definitions accepted, promoted in 5.94 |
| D2/F7 performance and bounded history | #82, #90, #98, #100, #105; accepted at SA14 |
| A3 current assignment | #78, #87; accepted at SA04 |
| A4 source freshness | #75, #89, #91; current "fetched at" wording accepted at SA11 |
| F1/F5 identity and merging | #95, #99, #104; current keys accepted at SA07, verified-key partitioning not needed |
| F8 foundation readiness record | Gate closed 2026-12-08 |
| R1 issuance readiness recompute | #89, #91, #99, #103, #104 |
| R2 independent Other reviews | #88, #103, #104 |
| R3 task lifecycle rules | #88 |
| R4 inactive Historic companions | #88 |
| R5 recoverable history errors | #86 |
| R7 stable Site Plan task keys | #87, #104 |
| R8 source/row validation before caching | #87, #92 |
| R9 benchmark completed passes | #90 |
| R10 full assignment timestamps | #87 |
| A1 empty SQL fallback | #73 |
| A2 every active Historic task | #74, #88 |
| A5 source policy and recovery | #76, #87, #92 |
| B1 database-view registry | #77, #87, #92 |
| B2 task identity and economical loading | #79, #87, #88, #99, #103, #104 |
| F2 typed subjects and timestamps | v5.80, #92 |
| F3 versioned source contracts and dependencies | #96, #100, #101, #103 |
| F4 facts vs. eligibility | #96, #99 |
| F6 shared selectors and details | #97, #101 (test-only profile; no product view) |

PR numbers refer to this repository. Background documents:
[FOUNDATION_PLAN](FOUNDATION_PLAN.md), [FOUNDATION_READINESS](FOUNDATION_READINESS.md),
[DIRECT_SQL_VIEWS_ROADMAP](DIRECT_SQL_VIEWS_ROADMAP.md), [PERFORMANCE](PERFORMANCE.md),
[STAFF_ACCEPTANCE_V5_75](STAFF_ACCEPTANCE_V5_75.md) and the dated reviews (historical evidence).
