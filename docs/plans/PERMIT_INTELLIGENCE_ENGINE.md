# Permit Intelligence Engine and Action Center

The maintainer's directive of December 30, 2026: the dashboard should say what needs attention today,
what changed, what can move now and what holds the rest. This plan owns the design, the rule
catalog and the coverage of the exceptions. **Status** of PI1 to PI10 is in the
[roadmap](../ROADMAP.md#permit-intelligence-engine-and-action-center) and the
[swarm backlog](../swarm/BACKLOG.md), and nowhere else.

## Design

| Part | File | What it does |
|---|---|---|
| Facts (PI1) | `src/js/83-intelligence.js`, `PERMIT_FACTS`, `permitFact` | One value of one record with its source, the record's key, how current it is and its state: known, not reported, unavailable, stale or conflict. Read from the record already in memory when somebody needs it; nothing is copied or stored |
| Rules (PI2, PI3) | the same file, `INTEL_RULES` | Each rule turns one existing decision into a recommendation: action, reason, evidence, priority, list |
| Findings | `recordFindings`, `snapshotFindings` | A record's findings in one fixed order; the first is the recommendation, the rest stay visible |
| Action Center (PI4) | `src/js/84-action-center.js` | The section: whose work, cards, list, what is not included |
| Checks (PI8) | `tests/js/intelligence.test.js`, `tools/action_center_smoke.cjs` | Every hand-written decision case, stale and missing data, deliberate mistakes, counts, the browser |

### Decisions

1. **The engine decides nothing itself.** Each rule asks the function that already decides for the list
   (`issuanceDecision`, `intakeCategory`, `certificateVerdict`, `landReadinessFor`, ...). If the list
   says Needs Verification, the engine cannot say Ready. The hand-written cases of DV1 and DV2 are
   the expected results of the engine too.
2. **A rule reads only records its list shows.** The finding opens that list, so the record is there.
3. **Unknown is a state, not a value.** A blank balance is "not reported", never $0. Old, failed or
   downloaded issuance data gives one finding only: refresh, or check Accela.
4. **The list's own status leads**, then priority, kind, age and rule id. The same data always gives the
   same order.
5. **Only existing limits.** An age makes a finding urgent only where the dashboard already has a
   limit for it. Issuance has none (D-13).
6. **Counts are records.** A record with three findings is one row and counts once.
7. **Nothing is worked out until the section is opened**, and once for each load after that. No query is
   made for a single record. Issued Permits, whose queries are long, loads only when somebody asks.
8. **Missing data is named.** The section says which lists are not included and why, and an empty list
   never reads as "nothing to do" while one is missing.
9. Kept on the computer: whose work, and whether the dashboard opens here. No permit data.
10. Department: Accela names one only for some tasks, so **My Department** is off when the person's
    own work has none.

### Priorities

High: ready to move, or past an existing limit. Normal: staff can do something now. Low: waiting for
somebody else, or cannot be checked. No new deadline comes from this.

## Rule catalog

Made from the registry; a test fails when a rule is missing here.

| Rule | Recommends | Kind, priority | When | Sources | Exception |
|---|---|---|---|---|---|
| `PI-ISS-READY` | Ready to issue | Ready To Advance, High | At Permit Issuance with balance $0, every fee invoiced, no holds, no other open task, a licensed professional and no linked building permit waiting, in current data | issuance, main | EX02 |
| `PI-ISS-SOURCE` | Issuance data is not current | Source Unavailable, Low | At Permit Issuance while the issuance data is old, downloaded, incomplete or could not be refreshed | issuance, main |  |
| `PI-ISS-CONFLICT` | Conflicting issuance information | Verification Required, Normal | Issuance rows of one permit disagree, or the reports disagree on the record's Accela key | issuance, main | EX10 |
| `PI-ISS-VERIFY` | Check before issuing | Verification Required, Normal | At Permit Issuance with a fee, hold, open task, record status or missing value that somebody must check | issuance, main | EX10 |
| `PI-ISS-BUILDING` | Waiting on a building permit | Waiting For Another Permit, Low | A trade permit at Permit Issuance linked in Accela to a building permit that is not issued | issuance, main |  |
| `PI-ISS-PROFESSIONAL` | Needs a licensed professional | Missing Information, Normal | A building permit at Permit Issuance with no licensed professional on the record | issuance, main | EX07 |
| `PI-ISS-PAYMENT` | Balance due | Waiting For Payment, Low | At Permit Issuance with a balance above $0 | issuance, main |  |
| `PI-INT-REVIEW` | Review a new application | Staff Action, Normal | An online submittal at Intake with nothing asked of the applicant | intake, main |  |
| `PI-INT-CONTINUE` | Building permit issued: continue the intake | Staff Action, Normal | A trade permit still at Intake whose linked building permit is now issued | intake, main | EX08 |
| `PI-INT-LIMIT` | Intake near or past its limit | Near Or Past Its Limit, High | At Intake for as long as, or longer than, the existing Due Soon or Overdue limit | intake, main | EX04 |
| `PI-INT-INFO` | Waiting for the applicant's information | Applicant Action, Low | At Intake with more information asked of the applicant | intake, main |  |
| `PI-INT-BUILDING` | Intake waits for a building permit | Waiting For Another Permit, Low | A trade permit at Intake linked in Accela to a building permit that is not issued | intake, main |  |
| `PI-INT-OPEN` | Intake task still open | Verification Required, Low | The Intake task is open and the record is no longer an online submittal | intake, main | EX10 |
| `PI-INT-PAYMENT` | Balance due at Intake | Waiting For Payment, Low | At Intake with a balance above $0 | intake, main |  |
| `PI-INT-IDENTITY` | Conflicting record identity at Intake | Verification Required, Normal | The reports disagree on the Accela key of a record at Intake | intake, main | EX10 |

## Exceptions: what the data supports

"Unsupported" rules are not in the program. An absent task or record proves nothing, so none of them guesses.

| Exception | Coverage | How, or what is missing |
|---|---|---|
| EX01 reviews complete, issuance not advanced | supported now, round 3 | The Building Code list keeps such permits under At Permit Issuance with the evidence |
| EX02 payment received, rest satisfied | supported now as a state | `PI-ISS-READY`. The moment of the payment is not in the data; that it changed since the last visit comes with PI6 |
| EX03 active review without a reviewer | supported now, round 3 | the review lists |
| EX04 existing warning limit reached | supported now | `PI-INT-LIMIT`; the review lists in round 3 |
| EX05 all agency subtasks complete | supported now, round 3 | `landReadinessFor`, unchanged; rule changes wait for the staff's answers |
| EX06 building approval at a Site Plan location | supported now, round 3 | the 7.59 match, only as "check" |
| EX07 licensed professional missing | supported now | `PI-ISS-PROFESSIONAL` |
| EX08 linked building permit now issued | supported now | `PI-INT-CONTINUE`; at issuance the permit becomes ready |
| EX09 blocked before, actionable now | round 5 | needs the earlier snapshot of PI6 |
| EX10 conflicting workflow information | supported now | `PI-ISS-CONFLICT`, `PI-ISS-VERIFY`, `PI-INT-OPEN`, `PI-INT-IDENTITY` |
| EX11 required contact missing | maintainer decision | No rule says which contact a permit must have, and an absent contact is not proof that nobody is on file |
| EX12 certificate prerequisites satisfied | supported now, round 3 | `certificateVerdict`, with its manual checks |
| EX13 active work disappears unexpectedly | maintainer decision | A record leaves a report for many ordinary reasons (issued, closed, outside the days). PI6 shows "no longer listed", never "lost" |
| EX14 several active tasks, unclear next step | supported now, round 3 | the open work of a record beside its recommendation |
| EX15 unchanged beyond a limit | supported where a limit exists | the same limits as EX04; any other limit is the maintainer's decision |

## Rounds and acceptance

| Round | Contains | Accepted when |
|---|---|---|
| 1 and 2 | PI1, PI2, first PI8 and PI9, the Action Center for Online Permits | every hand-written case of issuance and intake gives its recommendation; no false Ready; counts equal rows |
| 3 | rules of the other lists | the same for their cases; a location match never says more than "check" |
| 4 | PI4 complete, PI5, PI7 | every fact Full Details had is still there; recommendation and evidence agree with the Action Center |
| 5 | PI6, PI10 | a failed or partial refresh never makes a change; no personal data is stored |
| 6 | PI8, PI9, documents | an independent review tries to break it; [measurements](../PERFORMANCE.md) against 7.88 |

## Limits

- Tested with synthetic data. Nothing here has been checked against Accela; the workstation steps come in round 6.
- The recommendation is as good as the list's decision. What a list cannot see (a hold outside the
  record, a phone call) the engine cannot see either.
- Department filters work only where Accela names one.
