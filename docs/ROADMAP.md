# Development roadmap

Refreshed 2026-12-08 (America/Chicago) against main at v5.93. This is the
authoritative list of **open** work, ordered from the current state forward.
Finished items are not repeated here. Their one-line record is under
[Closed items](#closed-items-reference-only) and their history is in the
[CHANGELOG](../CHANGELOG.md) and the dated reviews in `docs/`.

## Where the project stands

The software work planned in the previous roadmap is done and verified in CI:

- **Correctness fixes R1–R10** are verified with synthetic data in unit and
  browser tests.
- **Foundation contracts F1–F8** are in place: record identity independent of
  reviews, typed subjects, versioned source contracts and dependencies,
  explicit evaluation context, versioned observations, per-view selectors and
  a bounded review history.
- **Phase A–D software** is in place: SQL fallback, Historic task presence,
  assignment vs. action-by, source policy, the database-view registry,
  economical loading, and the issuance, Other reviews and review-history trials.

What has **not** happened is the real-world check. No item has been accepted on
an ordinary city PC, with two staff accounts, against Accela, with the DBA. So
the project's critical path is no longer code; it is the staff acceptance pilot
(A6, checks SA01–SA16). Most remaining development waits on what that pilot
finds.

**Success** stays as before. Staff can quickly see their next action, the
real owner and status of parallel work, how old and how complete the evidence
is, and open the right record in Accela. Future lifecycle views should reuse
the foundation rather than copy loading, filtering, eligibility or detail logic.

## Standing rules (apply to all work below)

1. **Correctness first.** Fix any newly reproduced regression before other
   work. Keep every R1–R10, dependency, observation/rollback, alias,
   per-view and maximum-history test. A new source or persisted format must
   bring its own failure and migration tests.
2. **Trials stay trials.** Issuance, Other reviews and Review history are
   labeled trials until their acceptance checks pass. CI never closes an
   acceptance item.
3. **Deferred views stay deferred.** No production queries, screens, policy
   calculations or empty tabs for: a no-plan-review issuance queue, issued
   permits needing inspections, inspection results/history, or
   expiration/renewal monitoring. Foundation proofs stay test-only.
4. **Scope limits stay.** Keep the 30-day Site Plan record-open-date window and
   no new formal Site Plan deadlines. Personal notes stay on each computer;
   shared messaging is on hold. The dashboard remains read-only.
5. **Architecture stays.** Single-file HTML, standard-library runtime,
   loopback-only serving, fixed release-controlled SQL, existing view IDs and
   saved preferences. No framework rewrite.

## Authoritative status register

Open items only. **Blocked** means waiting on an external input named in the
last column. Closed items are listed at the end.

| ID | Item | Priority / status | Remaining work | Waiting on |
|---|---|---|---|---|
| A6 | Staff and DBA acceptance pilot | **P0 / not started** | Run SA01–SA16 on city PCs with two staff accounts and the DBA/IT; record dated Pass/Fail/Blocked results | Maintainer to schedule; staff, DBA/IT time |
| A3 | Current assignment coverage | P1 / blocked | Confirm staff identifiers, task-name matching and concurrent owners match Accela | SA04 |
| A4 | Source freshness guarantees | P1 / blocked | Confirm each source's real load schedule/watermark; then show a verified "data as of" | SA11, SA15 |
| C1 | Issuance trial | P1 / trial, blocked | Agree required reviews, NEW-fee, hold and next-owner rules; then promote or adjust | SA09 |
| C2 / C3 | Other reviews trial (trades and agencies) | P1 / trial, blocked | Confirm actual task names, completion and assigned departments | SA08 |
| D1 / R6 | Review-history metrics trial | P1 / trial, blocked | Agree definitions, start point and event key; compare ten real records by hand | SA10 |
| D2 / F7 | Real-machine performance | P1 / blocked | Quiet/busy timings, Windows memory and real history volumes against the documented budgets | SA14, SA15 |
| F1 / F5 | Key mapping and cross-agency identity | P1 / blocked | Document verified agency, internal-key, alias and collision rules; then design verified-key partitioning and its migration | SA07 |
| F8 | Foundation readiness record | P1 / ongoing | Keep FOUNDATION_READINESS current as items above close; the readiness gate stays open until F1/F5 are settled | F1/F5 |
| X1 | SQL transport encryption | P1 / blocked | If the DBA confirms server certificates, request encryption in the connection string and test it on a city PC | SA15 |
| X2 | Disabled email templates | P2 / blocked | Enable the two disabled templates once their wording is approved | Maintainer wording |
| E1 | Inspection audience | Later / deferred | Discovery only, after an explicit request | Later request, F gate |
| E2 | Enforcement audience | Later / deferred | Discovery only, after an explicit request; authorization at the query boundary | Later request, F gate |

## Plan from here

### Step 1 — Run the acceptance pilot (A6) — now

This is the one step that unblocks almost everything else. Use
[STAFF_ACCEPTANCE_V5_75](STAFF_ACCEPTANCE_V5_75.md) with the current release
(record its actual version) and the [result template](ACCEPTANCE_RECORD_TEMPLATE.md).
Record dated, sanitized results in [RELEASE_ACCEPTANCE](RELEASE_ACCEPTANCE.md).
Never commit real exports, contacts or staff identifiers.

Suggested order, because later checks depend on earlier ones:

| Order | Checks | What they unblock |
|---|---|---|
| 1 | SA01 startup/version, SA02 every source under both accounts, SA15 DBA/IT (least privilege, linked-server identity, encryption, load schedules) | Everything else; X1; A4 |
| 2 | SA03 fallback and rollback rehearsal | Safe continued use of database-first sources |
| 3 | SA04 assignee vs. previous actor, SA05 Historic, SA06 Site Plan, SA07 repeated task identity | A3, F1/F5 |
| 4 | SA08 Other reviews, SA09 issuance, SA10 history with ten real records | C1, C2/C3, D1/R6 |
| 5 | SA11 freshness, SA12 personal tracking, SA13 display/keyboard, SA14 quiet/busy performance | A4, D2/F7 |
| 6 | SA16 multi-day closeout and release decision | Promoting or retiring the trials |

**Developer role during the pilot:** fix every Fail that is a software defect,
with a synthetic regression test, as a normal focused PR (Standing rule 1).
A Blocked check gets an owner and a date, not a workaround.

**Done when:** every SA check has a dated result and an owner; each Fail is
fixed or explained.

### Step 2 — Act on the pilot's answers

Each item starts only when its check has a result. Each is one focused PR.

- **A3 (after SA04):** correct any mismatch between dashboard owners and
  Accela. If a source cannot report current assignment, keep "Current
  assignment not reported"; never substitute a previous actor.
- **A4 / X1 (after SA11/SA15):** where the DBA confirms a real load watermark,
  show it as "data as of"; otherwise keep "fetched at" wording. If certificates
  are confirmed, request encryption and verify it on a city PC.
- **F1/F5 (after SA07):** write down approved key-mapping examples (agency,
  internal keys, number aliases, collisions) and a safe migration spec. Only
  then implement verified-key partitioning. Disputed keys stay qualified and
  personal-note keys stay unchanged. Cross-agency joins need their own verified
  source contract.
- **C1 (after SA09):** encode the agreed prerequisite, fee, hold and
  next-owner rules. Unknown, unfinished, held or stale cases keep a
  verification reason. Missing tasks never imply an exemption.
- **C2/C3 (after SA08):** adjust task names, completion rules and department
  mapping to what staff confirmed. Cards, lists and workload must drill into
  the same open tasks.
- **D1/R6 (after SA10):** align the computed definitions with the agreed ones
  until the ten hand-checked records match. Definitions and exclusions stay
  printed in the panel.
- **D2/F7 (after SA14):** compare city-PC timings with the proposed budgets
  (source SQL p95 ≤ 5 s; 1,000-record first render ≤ 2 s; 1,000-record filter
  p95 ≤ 200 ms) and the history caps (100,000 rows / 32 MiB). If normal history
  exceeds the cap, agree a narrower useful scope before changing code. Add
  incremental rendering or paging only if measurements require it. Lists,
  search, counts and print must keep their full scope.

**Done when:** each item's change is merged, released and re-checked by the
SA check that blocked it.

### Step 3 — Release decision and trial promotion

After SA16, the maintainer decides for each trial (issuance, Other reviews,
review history) whether to promote it, keep it as a trial, or retire it.
Promotion removes the "trial" label and the item moves to Closed. A trial
that fails acceptance and cannot be fixed is removed, not left half-working.

**Done when:** the decision and its evidence are recorded in RELEASE_ACCEPTANCE
and the CHANGELOG.

### Step 4 — Foundation gate (F8)

When F1/F5 are settled and Steps 1–3 are recorded, update
[FOUNDATION_READINESS](FOUNDATION_READINESS.md) so a maintainer can repeat the
foundation proof and see the exact remaining data and rule questions for each
deferred view. That closes the foundation readiness gate. Closing the gate does
not start or enable any deferred view.

### Step 5 — Later, only on explicit request

None of these is scheduled. Each starts with discovery, not code:

- **Lifecycle views** (no-review issuance, issued permits needing inspections,
  inspection history, expiration/renewal): agree the daily need, source tables
  and keys, and the rules with staff and the DBA. Then build each view as a
  `kind: "record"` track and selector, following the
  [readiness recipe](FOUNDATION_READINESS.md) and the
  [new-view checklist](DIRECT_SQL_VIEWS_ROADMAP.md#new-view-definition-of-done).
  Each ships as a trial with its own acceptance check.
- **E1 inspection / E2 enforcement audiences:** discovery of needs and
  authorization; access is enforced at the database/query boundary, never by
  hiding a button.
- **Wider Site Plan scope:** needs an explicit scope decision. Then change
  `LAND_USE_SQL`, any SSRS equivalent and `CONFIG.LAND_USE.WINDOW_NOTE` together.
- **Shared messaging:** on hold. Restarting it needs a new decision.

## External inputs and owners

| Owner | Input needed | Unblocks |
|---|---|---|
| Maintainer | Schedule the pilot; decide trial promotion; approve wording for the two disabled email templates; update-share publishing permissions; branch protection and merged-branch cleanup | A6, Step 3, X2 |
| Staff (two accounts) | SA01–SA14, SA16 results; task/status meanings; issuance prerequisites; trade/agency coverage; history definitions | A3, C1, C2/C3, D1 |
| DBA / IT | SA15: least-privilege access, linked-server identity, load schedules/watermarks, SQL transport encryption and certificates; real history volumes | A4, X1, D2/F7, F1/F5 |
| SSRS owners (optional) | Fallback report publication; stable named Historic columns (positional columns remain a fallback risk) | SSRS fallback only; new database-only views need no SSRS report |

## How to deliver an item

1. Read `AGENTS.md`. Confirm the item is open here and its blocking check has a
   result. Reproduce a defect with synthetic input before fixing it.
2. One focused PR per item; cite its ID; say what staff will see.
3. Run the required Python/JavaScript/build/lint checks and add a browser
   scenario for DOM or filter changes. Keep the built HTML in sync. Bump
   VERSION and CHANGELOG for staff-facing changes (not for roadmap-only edits).
4. State what could not be checked off a city PC in "How it was tested on
   Windows".
5. Move an item to Closed only with its merged PR, release and acceptance
   evidence. If an input is still pending, say so; do not quietly change the
   requirement.

## Closed items (reference only)

Software-verified and no longer on the plan. Their regression tests must keep
passing (Standing rule 1). Where acceptance is still outstanding it is tracked
by the open item named in the last column, not here.

| ID | Closed by | Acceptance tracked under |
|---|---|---|
| R1 issuance readiness recompute | #89, #91, #99, #103, #104 | C1 / SA09 |
| R2 independent Other reviews | #88, #103, #104 | C2/C3 / SA02, SA08 |
| R3 task lifecycle rules | #88 | C2/C3 / SA08 |
| R4 inactive Historic companions | #88 | A6 / SA05 |
| R5 recoverable history errors | #86 | D1 / SA10 |
| R7 stable Site Plan task keys | #87, #104 | F1/F5 / SA07 |
| R8 source/row validation before caching | #87, #92 | A6 |
| R9 benchmark completed passes | #90 | D2 / SA14 |
| R10 full assignment timestamps | #87 | A3 / SA04 |
| A1 empty SQL fallback | #73 | A6 / SA03 |
| A2 every active Historic task | #74, #88 | A6 / SA05 |
| A5 source policy and recovery | #76, #87, #92 | A6 / SA02, SA03 |
| B1 database-view registry | #77, #87, #92 | A6 |
| B2 task identity and economical loading | #79, #87, #88, #99, #103, #104 | F1/F5 / SA07 |
| F2 typed subjects and timestamps | v5.80, #92 | F1/F5 / SA07 |
| F3 versioned source contracts and dependencies | #96, #100, #101, #103 | A4 / SA11, SA15 |
| F4 facts vs. eligibility | #96, #99 | C1 / SA09 |
| F6 shared selectors and details | #97, #101 | — (test-only profile; no product view) |
| F7 bounded history (software) | #98, #100, #105 | D2/F7 / SA14, SA15 |

Background documents: [FOUNDATION_PLAN](FOUNDATION_PLAN.md) (foundation
objectives), [FOUNDATION_READINESS](FOUNDATION_READINESS.md) (capability matrix
and recipe), [DIRECT_SQL_VIEWS_ROADMAP](DIRECT_SQL_VIEWS_ROADMAP.md) (view
contracts), [PERFORMANCE](PERFORMANCE.md) (measurements and budgets),
[action review](CODE_REVIEW_2026-12-08_ACTIONS.md) and earlier dated reviews
(historical evidence).
