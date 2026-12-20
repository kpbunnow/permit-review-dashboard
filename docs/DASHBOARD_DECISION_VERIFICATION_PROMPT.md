# Build automated decision verification across the Permit Review Dashboard

Work in [kpbunnow/permit-review-dashboard](https://github.com/kpbunnow/permit-review-dashboard). Implement this plan in focused, independently testable phases. Start with Ready to Issue. Continue through the other shipped views, preserving concurrent work. Produce working tests, fix reproducible defects and document remaining uncertainty.

## Success for staff

A permit appears in the right queue, for the right reason, exactly as often as intended. Staff see the same decision in the list, details, counts and exported text. Missing evidence, a failed refresh or an unrelated record cannot create a false permission to act. A failing test tells the developer which decision changed and where.

## Begin with evidence

1. Resolve current GitHub main and open PRs. Read `AGENTS.md`, `docs/ROADMAP.md`, `docs/ADDING_A_VIEW.md`, the source manifest, relevant SQL intake documents, staff manual and latest acceptance evidence. Respect newer maintainer decisions. Preserve registered IDs, saved filters, personal tracking, source boundaries and existing business rules.
2. Inventory every shipped view, subqueue and decision-bearing panel using `src/js/15-review-types.js`, `src/js/57-reports.js` and the inspection modules. For each, record the source, record or task key, eligibility rule, decision labels, blocking reasons, manual checks, freshness policy, supporting rule reference and current tests. Identify decisions needing owner input. Map every entry to a test or a specific documented gap.
3. Study the Certificate of Occupancy audit in `tools/make_co_cases.py`, `tools/co_sqlite.py`, `tests/test_co_cases.py`, `tests/js/co-cases.test.js` and `tools/smoke/issuance.cjs`. Retain all its coverage. Reuse the workflow with small shared helpers for identity, replay and reporting. Keep each area's rules and fixtures separate.

## DV1 · P1 · Ready to Issue and no-review issuance

Build one complete path first. Specify expected outcomes by hand from approved rules before running production code. For each case include a stable synthetic ID, cutoff time, source rows, full parent and child keys, expected presence, queue membership, blockers, warnings, counts and changes after refresh. Use synthetic 2099 records. Never derive expectations from the production classifier, a diagnostic count or a captured screen.

- Exercise active Permit Issuance, completed and reopened tasks, absent reviews, explicit Not Required, approval, pending review, holds, missing evidence, partial payment, credits, uninvoiced fees and conflicting rows. Keep non-building PERTEM and PTRM records out of building queues. Distinguish an absent task from a failed source. Keep certificate fee rules specific to certificates.
- Include two different permits at one address, a repeated child row and a permit present in several eligible queues. Test a sequence from balance due through payment, a new hold, hold release and task completion. Verify removal, selection, details and counters after each refresh.
- Compare the actual registered read-only query and probes over synthetic tables where practical. Translate only supported SQL syntax and fail explicitly on unsupported constructs. Exercise the real server contract, XML reader, merge, selectors and browser output on the same cases. For a stage that cannot run offline, name the missing check and test the adjacent boundary. A mocked result cannot establish SQL Server behavior.
- Require exact key sets and multiplicities, reasons, flags and visible actions. Demonstrate a failing test by changing one synthetic fact without changing the expected outcome. Restore it and show a passing run. Keep a regression for each verified defect.

## DV2–DV6 · Extend after DV1

Each phase uses the DV1 comparison and recovery checks. They can proceed independently after DV1. Preserve valid overlap between queues and distinguish record counts from task counts.

| ID | Priority and scope | Required cases and completion criteria |
|---|---|---|
| DV2 | P1 · Online intake | Follow a record from submission through missing information, resubmission and issuance. Test residual intake, saved filters and stale or delayed sources. Verify the intended queue membership and daily counts at each step. |
| DV3 | P1 · Issued Permits and inspections | Cover each shipped issued-permit subqueue, date boundaries, no inspections, scheduled, canceled, rescheduled, failed and later approved results. Check history order, ties, paging, incomplete history and linked trades. Verify latest type, result, date and notes belong to the same inspection and parent. |
| DV4 | P1 · Site Plan | Preserve the one-year window and aging guidance. Test both window edges, parent and subtask continuity, task and staff filters, and department matches on the same open task. LM Agency Verification includes open subtasks. Require an active parent, at least one reported subtask and explicit completion of every subtask for Ready to advance. Check reopenings and missing evidence. |
| DV5 | P1 · Building Code, Zoning, Sign/Letter and Historic | Cover shared tracks, distinct view scope, reassignment, approval, resubmission, inactive rows and conflicting history. Prove completed work leaves the intended active queue and unrelated open tasks cannot bring it back. Check workload counts without changing personal tracking. |
| DV6 | P2 · Inspection arrivals and daily comparisons | Pin Central time and the test model. Replay route order, changed stops, street routing and fallback, transition settings, late results, missing inputs, day boundaries and same-address different-parent cases. Verify predictions and progress against independent reference vectors. Keep prior-day matching on the same parent. Report actual accuracy separately using only authorized evidence. Never train, publish or activate a model during this audit. |

## DV7 · P1 · Make regressions visible in CI

Start with DV1 and expand with each phase. Finish when every inventoried area, including certificates, has a coverage entry.

- Use fixed seeds, a fixed clock and a replay command for one case, one view or the full suite. Shuffle and duplicate input rows. Vary case, extra spaces, tabs, line breaks, NULL values, malformed links and ties. Add a paired test where two records swap outcomes while totals stay equal.
- Exercise cold load, partial availability, malformed responses, timeouts, stale snapshots, out-of-order replies, recovery and source limits. Check the page while filters and details are open. Verify rows, cards, search, details, copy, print and draft eligibility wherever supported. Never send a message.
- Fail on any unexpected actionable result, lost record, duplicate, wrong parent, unexplained count, missing warning or changed reason. Report the first differing stage, view, case, key, seed, expected result, actual result and replay command. Keep a compact synthetic summary by view and stage. Require coverage for new registered views. Avoid whole-page snapshots as the sole assertion.
- Reuse existing growth tests and browser timing tools. Measure small, typical and high-volume scenarios with the same inputs before and after changes. Record load, merge, first render, filter p95, refresh and memory where measurable. Use existing budgets and stable growth checks in CI. Keep noisy wall-clock timings informational until a measured baseline justifies a limit.

## Delivery and boundaries

Use only synthetic fixtures, mocks and loopback. Do not contact city SQL, SSRS, Accela or email services. Keep the runtime dependency-free, with a single generated HTML file, fixed read-only queries and a loopback-only server. No deployment, new production views, invented deadlines, relaxed eligibility, model changes or staff data. Preserve My work & team acceptance deferral.

For every phase run the repository build, generated-file checks, Python 3.14 tests, JavaScript tests, lint, manifest, relevant browser scenarios, package and documentation checks. Include a clean-checkout replay command and test it. Keep pull requests focused. Follow repository instructions and current authorization. Recheck base and head before merging and require successful Windows, Ubuntu and browser checks on that exact head.

Update the roadmap once per stable ID with dependencies, test evidence, PR links and remaining owner decisions. Report verified fixes, uncovered stages, test counts, skipped checks and the next highest-risk gap. Keep workstation and DBA acceptance separate. Give the city tester a short checklist for an authorized read at one cutoff, two staff accounts, matching records in Accela and aggregate-only results. Leave untested cases pending.
