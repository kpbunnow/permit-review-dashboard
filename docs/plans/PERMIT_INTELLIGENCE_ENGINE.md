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
9. Kept on the computer: the name chosen for My Work, the choices of the section, and what the
   comparison needs: record numbers, status and rule names, whether a balance is due, a count of agency
   reviews and a short code for each person. No name of an applicant, address, contact, comment or amount.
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
| `PI-INT-FOLLOWUP` | The applicant's information is overdue | Staff Action, High | At Intake with more information asked of the applicant, past the existing Overdue limit | intake, main | EX04 |
| `PI-INT-BUILDING` | Intake waits for a building permit | Waiting For Another Permit, Low | A trade permit at Intake linked in Accela to a building permit that is not issued | intake, main |  |
| `PI-INT-OPEN` | Intake task still open | Verification Required, Low | The Intake task is open and the record is no longer an online submittal | intake, main | EX10 |
| `PI-INT-PAYMENT` | Balance due at Intake | Waiting For Payment, Low | At Intake with a balance above $0 | intake, main |  |
| `PI-INT-IDENTITY` | Conflicting record identity at Intake | Verification Required, Normal | The reports disagree on the Accela key of a record at Intake | intake, main | EX10 |
| `PI-INT-SOURCE` | Intake: data is not current | Source Unavailable, Low | Something can be said of a record in Intake only from a report that is missing, old, downloaded or could not be refreshed | intake |  |
| `PI-BLD-IDENTITY` | Building Code: conflicting record identity | Verification Required, Normal | The reports disagree on the Accela key of a record in Building Code | main | EX10 |
| `PI-BLD-SOURCE` | Building Code: data is not current | Source Unavailable, Low | Something can be said of a record in Building Code only from a report that is missing, old, downloaded or could not be refreshed | main |  |
| `PI-BLD-REVIEW` | Building Code Review to do | Staff Action, Normal | An open Building Code Review that waits for the City, assigned or with no reported assignment | main |  |
| `PI-BLD-UNASSIGNED` | Building Code Review without a reviewer | Staff Action, Normal | An open Building Code Review that waits for the City and is reported as assigned to nobody | main | EX03 |
| `PI-BLD-LIMIT` | Building Code Review near or past its limit | Near Or Past Its Limit, High | A Building Code Review as old as, or older than, its existing Due Soon or Overdue limit | main | EX04 |
| `PI-BLD-APPLICANT` | Building Code Review waits for the applicant | Applicant Action, Low | A Building Code Review with revisions or information asked of the applicant | main |  |
| `PI-BLD-FOLLOWUP` | Building Code Review: the applicant is overdue | Staff Action, High | A Building Code Review with revisions or information asked of the applicant, past the existing Overdue limit | main | EX04 |
| `PI-BLD-OTHER` | Building Code Review done, another review open | Waiting For Another Review, Low | The Building Code Review is approved and another reported review is not | main |  |
| `PI-BLD-NEXT` | Reviews done, not at Permit Issuance | Verification Required, Normal | Every reported Building Code and Zoning review is approved, and no loaded report has the permit at Permit Issuance | main, tasks, issuance | EX01 |
| `PI-BLD-WAIT` | Reviews done, next step not known | Source Unavailable, Low | Every reported Building Code and Zoning review is approved, and the issuance data is missing or not current | main, issuance |  |
| `PI-BLD-ISSUANCE` | At Permit Issuance, not checked | Verification Required, Low | The active workflow report has the permit at Permit Issuance and the issuance data does not list it | main, issuance |  |
| `PI-BLD-STATUS` | Building Code Review with an unknown status | Verification Required, Low | A Building Code Review with a status the dashboard does not know | main | EX10 |
| `PI-ZON-IDENTITY` | Zoning: conflicting record identity | Verification Required, Normal | The reports disagree on the Accela key of a record in Zoning | main | EX10 |
| `PI-ZON-SOURCE` | Zoning: data is not current | Source Unavailable, Low | Something can be said of a record in Zoning only from a report that is missing, old, downloaded or could not be refreshed | main |  |
| `PI-ZON-REVIEW` | Zoning Review to do | Staff Action, Normal | An open Zoning Review that waits for the City, assigned or with no reported assignment | main |  |
| `PI-ZON-UNASSIGNED` | Zoning Review without a reviewer | Staff Action, Normal | An open Zoning Review that waits for the City and is reported as assigned to nobody | main | EX03 |
| `PI-ZON-LIMIT` | Zoning Review near or past its limit | Near Or Past Its Limit, High | A Zoning Review as old as, or older than, its existing Due Soon or Overdue limit | main | EX04 |
| `PI-ZON-APPLICANT` | Zoning Review waits for the applicant | Applicant Action, Low | A Zoning Review with revisions or information asked of the applicant | main |  |
| `PI-ZON-FOLLOWUP` | Zoning Review: the applicant is overdue | Staff Action, High | A Zoning Review with revisions or information asked of the applicant, past the existing Overdue limit | main | EX04 |
| `PI-ZON-OTHER` | Zoning Review done, another review open | Waiting For Another Review, Low | The Zoning Review is approved and another reported review is not | main |  |
| `PI-ZON-NEXT` | Reviews done, not at Permit Issuance | Verification Required, Normal | Every reported Building Code and Zoning review is approved, and no loaded report has the permit at Permit Issuance | main, tasks, issuance | EX01 |
| `PI-ZON-WAIT` | Reviews done, next step not known | Source Unavailable, Low | Every reported Building Code and Zoning review is approved, and the issuance data is missing or not current | main, issuance |  |
| `PI-ZON-ISSUANCE` | At Permit Issuance, not checked | Verification Required, Low | The active workflow report has the permit at Permit Issuance and the issuance data does not list it | main, issuance |  |
| `PI-ZON-STATUS` | Zoning Review with an unknown status | Verification Required, Low | A Zoning Review with a status the dashboard does not know | main | EX10 |
| `PI-HIS-IDENTITY` | Historic: conflicting record identity | Verification Required, Normal | The reports disagree on the Accela key of a record in Historic | historic | EX10 |
| `PI-HIS-SOURCE` | Historic: data is not current | Source Unavailable, Low | Something can be said of a record in Historic only from a report that is missing, old, downloaded or could not be refreshed | historic |  |
| `PI-HIS-REVIEW` | Historic review to do | Staff Action, Normal | An open Historic review that waits for the City, assigned or with no reported assignment | historic |  |
| `PI-HIS-UNASSIGNED` | Historic review without a reviewer | Staff Action, Normal | An open Historic review that waits for the City and is reported as assigned to nobody | historic | EX03 |
| `PI-HIS-LIMIT` | Historic review near or past its limit | Near Or Past Its Limit, High | A Historic review as old as, or older than, its existing Due Soon or Overdue limit | historic | EX04 |
| `PI-HIS-APPLICANT` | Historic review waits for the applicant | Applicant Action, Low | A Historic review with revisions or information asked of the applicant | historic |  |
| `PI-HIS-FOLLOWUP` | Historic review: the applicant is overdue | Staff Action, High | A Historic review with revisions or information asked of the applicant, past the existing Overdue limit | historic | EX04 |
| `PI-HIS-STATUS` | Historic review with an unknown status | Verification Required, Low | A Historic review with a status the dashboard does not know | historic | EX10 |
| `PI-SPR-IDENTITY` | Site Plan: conflicting record identity | Verification Required, Normal | The reports disagree on the Accela key of a record in Site Plan | landuse | EX10 |
| `PI-SPR-OLD` | Site Plan: data is not current | Source Unavailable, Low | Something can be said of a record in Site Plan only from a report that is missing, old, downloaded or could not be refreshed | landuse |  |
| `PI-SPR-REVIEW` | Site Plan task to do | Staff Action, Normal | An open Site Plan task that waits for the City, assigned or with no reported assignment | landuse |  |
| `PI-SPR-UNASSIGNED` | Site Plan task without a reviewer | Staff Action, Normal | An open Site Plan task that waits for the City and is reported as assigned to nobody | landuse | EX03 |
| `PI-SPR-APPLICANT` | Site Plan task waits for the applicant | Applicant Action, Low | A Site Plan task with revisions or information asked of the applicant | landuse |  |
| `PI-SPR-STATUS` | Site Plan task with an unknown status | Verification Required, Low | A Site Plan task with a status the dashboard does not know | landuse | EX10 |
| `PI-SPR-ADVANCE` | LM Agency Verification ready to advance | Ready To Advance, High | The LM Agency Verification task is active and every agency review activated under it is explicitly complete, in live data | landuse | EX05 |
| `PI-SPR-SOURCE` | LM complete in a copy that is not live | Source Unavailable, Low | Every agency review is complete in a Site Plan copy that is not live | landuse |  |
| `PI-SPR-CHECK` | LM workflow to check | Verification Required, Normal | The LM workflow of the record is incomplete or contradicts itself (Check LM Workflow) | landuse | EX10 |
| `PI-SPR-AGENCIES` | LM Agency Verification waits for agencies | Waiting For Another Review, Low | The LM Agency Verification task is active, and an agency or another task of the record waits for the City | landuse |  |
| `PI-SPR-LOCATION` | Building plan approved at this location | Verification Required, Low | A Site Plan record with work left, at a location where a building plan is approved | landuse, siteApprovals | EX06 |
| `PI-ISD-NEEDINSP` | Needs Inspection | Staff Action, Low | Issued more than 90 days ago with no completed inspection No inspection is scheduled | issued, issuedInspections |  |
| `PI-ISD-NEXTINSP` | Needs Next Inspection | Staff Action, Low | The last completed inspection was more than 45 days ago, or its date is not reported No inspection is scheduled | issued, issuedInspections |  |
| `PI-ISD-FAILINSP` | Failed Inspection Needs Follow-Up | Staff Action, Normal | The last inspection failed (Failed, Not Ready, No Access or Not Approved) more than 30 days ago, or its date is not reported, and no inspection is scheduled for today or later | issued, issuedInspections |  |
| `PI-ISD-EXPIRING` | About To Expire | Near Or Past Its Limit, Normal | Issued 21 to 24 months ago | issued |  |
| `PI-ISD-RENEWAL` | Need Renewal Or Final Inspection | Near Or Past Its Limit, Normal | Issued more than 24 and up to 28 months ago | issued |  |
| `PI-ISD-EXPIRED` | Expired Close Permit | Staff Action, Low | Issued more than 28 months ago and still on the list | issued |  |
| `PI-ISD-IDENTITY` | Issued Permits: conflicting record identity | Verification Required, Normal | The reports disagree on the Accela key of a record in Issued Permits | issued | EX10 |
| `PI-ISD-SOURCE` | Issued Permits: data is not current | Source Unavailable, Low | Something can be said of a record in Issued Permits only from a report that is missing, old, downloaded or could not be refreshed | issued |  |
| `PI-CO-READY` | Certificate ready to issue | Ready To Advance, High | The certificate fee is paid, the building Final and every linked trade Final are approved, and Fire is approved where the permit has it, in current data | certificates | EX12 |
| `PI-CO-SOURCE` | Certificate data is not current | Source Unavailable, Low | A certificate permit while the certificate data is old or could not be refreshed | certificates |  |
| `PI-CO-VERIFY` | Certificate information to verify | Verification Required, Normal | A certificate permit with missing or conflicting information that somebody must check | certificates | EX10 |
| `PI-CO-FEE` | Certificate waits only for its fee | Waiting For Payment, Low | Only the certificate fee is still open | certificates |  |
| `PI-CO-WAITING` | Certificate waits for other work | Waiting For Another Review, Low | An inspection, Fire or a linked trade permit is still open | certificates |  |
| `PI-CO-CLEANUP` | Certificate task to clean up | Verification Required, Low | The certificate task is open with no invoiced fee, or with a status that says nothing is left to issue | certificates |  |
| `PI-CO-IDENTITY` | Certificate Of Occupancy: conflicting record identity | Verification Required, Normal | The reports disagree on the Accela key of a record in Certificate Of Occupancy | certificates | EX10 |

## Exceptions: what the data supports

"Unsupported" rules are not in the program. An absent task or record proves nothing, so none of them guesses.

| Exception | Coverage | How, or what is missing |
|---|---|---|
| EX01 reviews complete, issuance not advanced | supported | `PI-BLD-NEXT`, `PI-ZON-NEXT`: every reported review is approved and the current issuance data does not have the permit. At Permit Issuance the `PI-ISS` rules decide |
| EX02 payment received, rest satisfied | supported now as a state | `PI-ISS-READY`. The moment of the payment is not in the data; the Changed card says "Balance no longer due" since the last check |
| EX03 active review without a reviewer | supported | `PI-BLD-UNASSIGNED`, `PI-ZON-UNASSIGNED`, `PI-HIS-UNASSIGNED`, `PI-SPR-UNASSIGNED` |
| EX04 existing warning limit reached | supported | `PI-INT-LIMIT`, `PI-BLD-LIMIT`, `PI-ZON-LIMIT`, `PI-HIS-LIMIT`. Site Plan has no limits, so it has no such rule |
| EX05 all agency subtasks complete | supported | `PI-SPR-ADVANCE`, from `landReadinessFor`, unchanged, and only in live data; rule changes wait for the staff's answers |
| EX06 building approval at a Site Plan location | supported | `PI-SPR-LOCATION`: the 7.59 match, marked inferred, only something to compare |
| EX07 licensed professional missing | supported | `PI-ISS-PROFESSIONAL` |
| EX08 linked building permit now issued | supported | `PI-INT-CONTINUE`; at issuance the permit becomes ready |
| EX09 blocked before, actionable now | supported | the Changed card: "Now ready" and "Can move again", against the last check. Only while its reports are current |
| EX10 conflicting workflow information | supported | the `-IDENTITY` rule of every list, `PI-ISS-CONFLICT`, `PI-ISS-VERIFY`, `PI-INT-OPEN`, `PI-INT-IDENTITY`, `PI-SPR-CHECK`, `PI-CO-VERIFY`, and the `-STATUS` rules |
| EX11 required contact missing | maintainer decision | No rule says which contact a permit must have, and an absent contact is not proof that nobody is on file |
| EX12 certificate prerequisites satisfied | supported | `PI-CO-READY`, from `certificateVerdict`; the checks by hand are said in the reason |
| EX13 active work disappears unexpectedly | maintainer decision | A record leaves a report for many ordinary reasons (issued, closed, outside the days). PI6 shows "no longer listed", never "lost" |
| EX14 several active tasks, unclear next step | supported in part | At issuance other open tasks make `PI-ISS-VERIFY`; several possible LM parents make `PI-SPR-CHECK`. Two open reviews are normal work: each has its own recommendation |
| EX15 unchanged beyond a limit | supported where a limit exists | the same limits as EX04; any other limit is the maintainer's decision |

## Whose work, which record, how old (7.92)

One answer for each, used by every list and the Action Center:

| Question | Answer | Where |
|---|---|---|
| Who has it | assigned, unassigned, unknown, conflicting, approved by, no such field; old data keeps the name and asks to verify it. The last person who acted is never the owner | `taskOwner`, `intelOwner` |
| Which record | while the reports disagree: only "Check record identity", in every list; the record stays | `intelIdentityGate` |
| How old | advice whose own report (`needs`) is not current is not given; one notice to refresh in its place; other advice stays | `intelSourceGate`, `intelRulesNow` |
| What is missing | every report a list's advice or assignment is read from | `actionCoverage` |

### When to raise a comparison version

`VISIT_RULES` when what is kept, or how it is compared, changes: every list starts again. A rule's own
`version` when only that rule means something else: only the lists that use it. A changed source contract
does it by itself. Staff are told once that it started again.

Raise `VISIT_ORDER` with each of these (a test fails until you do). A page of an older version, still open
or rolled back to, then knows which copy is newer: it never clears or changes it, and says that a newer
version keeps the last check. Only Count These Lists From Now replaces it.

### What each button may change (7.96)

Mark As Seen, Undo and Count These Lists From Now act on what the page had drawn when they were selected
(`ACT.shown`), and on nothing else. They may wait for another window; if the load, the last check or the lists
that can be started are others by then, they change nothing and say so. A second click waits for the first to
be drawn. Lists are counted from now only under My Last Check, where they are named by the same calculation
(`visitRestarts`) that the button uses. A window that gets the lock first waits until it can read what the
last one saved (`visitArrived`), which comes some milliseconds later than the lock. A list without current data can never be started.

### What a mark covers (7.95)

What the page showed when the button was selected, state by state. A record that another window changed
since then stays and is counted in a line above the list; the time of the last check then does not move.
When a new load arrived in between, nothing is marked. What the load did not know
(a balance, a person, which record it is) was not on the page: what was known before goes on counting, so
a payment reported later still shows. Undo takes back only this window's last marking.

A list whose reports are all current is still not compared when it emptied (10 records or more), halved
(20 or more), doubled (to 40 or more), or has mostly other records within 14 days (20 or more). These
are questions to the person, never events: Count These Lists From Now answers them.

### One last check on every computer

Personal (D-136, December 31, 2026): it follows the person, and nobody's mark hides a change from somebody else. Built in 7.94 and off until City IT provides a folder ([setup](../DESKTOP_APP.md#one-last-check-on-every-computer-794)).

- Only `ack` travels; the load before stays on each computer. The kept fields are those of the copy on the computer, checked by the server on every read and save.
- The page names no file and no folder. The server makes the file name from the Windows sign-in; the service, which runs for everybody, has it off.
- A save names the copy it started from and is refused if the file has changed. The page then joins the two record by record. With the copy both started from, a mark, or one taken back, counts for the state it was made on, and a state the other side added stays. Without one, the record keeps the states of both, because a new computer's first load is no check. It then shows what changed since either. No clock and no order decides between two states (7.95: until then one state was chosen, and what had changed since the other could be lost). A save whose answer never came is remembered, so the page does not take its own save for another computer's.
- Times count only for how old a copy is: after 90 days a list starts again. A time more than ten minutes ahead of this computer's clock counts as now; one **Refresh Data** may then be needed.
- A list of more than 8,000 records is not compared. Copies that are longer than that together are not joined: each computer keeps its own.
- Known limit: a change marked on one computer (paid, or no longer listed), taken back in Accela and made again before the computers join: the second time is taken for the first, because the record is just as it was when it was marked.
- Six states of a record are kept. With more, it shows as New until it is marked.
- A state that was not known never stands against one that is. The rule for every doubt: a record may show again, and none is hidden that was not marked.
- The [form of the file](../DESKTOP_APP.md#one-last-check-on-every-computer-794) is one pattern in the page (`VISIT_STATE`, `VISIT_RECORD`) and one in the server (`LAST_CHECK_STATE`, `LAST_CHECK_RECORD`). `tests/fixtures/last_check_states.json`, made from every decision case, holds both to it.
- Lists of a computer with another version are kept in the file and not compared.

## Rounds and acceptance

| Round | Contains | Accepted when |
|---|---|---|
| 1 and 2 | PI1, PI2, first PI8 and PI9, the Action Center for Online Permits | every hand-written case of issuance and intake gives its recommendation; no false Ready; counts equal rows |
| 3 | rules of the other lists | the same for their cases; a location match never says more than "check" |
| 4 | PI4 complete, PI5, PI7 | every fact Full Details had is still there; recommendation and evidence agree with the Action Center |
| 5 | PI6, PI10 | a failed or partial refresh never makes a change; no personal data is stored |
| 6 | PI8, PI9, documents | an independent review tries to break it; [measurements](../PERFORMANCE.md) against 7.88 |

## Limits

- Tested with synthetic data. Nothing here has been checked against Accela; the steps on a City computer are in [the acceptance checklist](../acceptance/PERMIT_INTELLIGENCE_ACCEPTANCE.md).
- The recommendation is as good as the list's decision. What a list cannot see (a hold outside the
  record, a phone call) the engine cannot see either.
- Department filters work only where Accela names one.
