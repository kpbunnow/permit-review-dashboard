# Development review: December 8 follow-up

Date: 2026-12-08, America/Chicago. Reviewed current main
`e3b2621197048d53710b43864410d0f179ec4a6d` (v5.87), four commits after the
previous review's main `468cb613ca8ccb02801da3460e8530c7c503e445`.
All 142 repository files matched the requested revision before testing;
existing work was preserved in separate directories. This review compares
[#95](https://github.com/kpbunnow/permit-review-dashboard/pull/95),
[#96](https://github.com/kpbunnow/permit-review-dashboard/pull/96),
[#97](https://github.com/kpbunnow/permit-review-dashboard/pull/97) and
[#98](https://github.com/kpbunnow/permit-review-dashboard/pull/98) against the
roadmap/foundation criteria. [The prior review](CODE_REVIEW_2026-12-08.md)
remains historical evidence, not the current status list.

## Assessment

The four PRs deliver substantial foundation work: production alias/provenance
handling, versioned source contracts and explicit evaluation context,
normal-path record profiles, and bounded history. Existing tests pass.
Additional boundary cases below exposed workload loss, unsupported identity
claims and incomplete selector/coverage behavior. Corrective releases
v5.88–v5.90 address them and continue the F1/F5/F6 integration.

No deferred product view or new data source was built. The added lifecycle
profiles exist only in tests. Fixed-query, read-only, loopback-only serving,
stdlib runtime and built single-file HTML remain. No live SQL, SSRS or Accela
service was contacted. Staff/DBA acceptance remains pending.

## Findings, fixes and regressions

| Area | Reproduced failure on v5.87 | Result and evidence |
|---|---|---|
| F1/F5 atomic identity | A partial main key plus complementary issuance components becomes a verified internal key even though no row reported that whole key | [#99, v5.88](https://github.com/kpbunnow/permit-review-dashboard/pull/99): adapters and shared fact merge retain whole source-reported tuples. Complete compatible evidence replaces partial evidence as a unit, with provenance. Partial pieces never manufacture a deep link. `tests/js/identity.test.js` |
| F1/F4 readiness | A main/issuance key dispute disables the internal-key link but still returns eligible/Ready to issue; conflicting Site Plan keys could also support LM readiness | #99: disputes prevent readiness across issuance eligibility, rows, filters/details and Site Plan readiness. Existing rows stay visible with verification context. Identity unit tests and disputed-key browser scenario |
| F5 alias collections | Main alias rows overwrite the first record; issuance/Site Plan arrays reset for each raw spelling; task-only aliases create separate extras that later overwrite each other | #99: alias grouping preserves the first printed record/personal-note key and every distinct task instance. Tests cover main review tracks, repeated issuance tasks, Site Plan parent/child tasks and parallel Other reviews work |
| F7 complete-period open counts | A bounded period starts after the oldest kept task's last status, but that older task's open wait still contributes to the figures | [#100, v5.89](https://github.com/kpbunnow/permit-review-dashboard/pull/100): open intervals need a status in the narrowed period, matching the displayed scope. `tests/js/history.test.js` |
| F7 no complete period | A cap reached today makes the start date tomorrow; all-truncated/future-dated bounded data can claim whole-period coverage or falsely say no history exists | #100: preserve an ordered requested date range, explain that no complete period can be established, and withhold misleading figures. Unit cases and no-complete-day browser scenario |
| F3 history schema | The regular loader rejects a newer format, but history bypasses that check and accepts it | #100: on-demand history checks its declared schema before parsing, retains the last-good copy, and supports update/retry guidance. Mocked loader unit test, page/server version invariant and browser recovery test |
| F7 SQL ranking population | Ranking uses recent blank status events that disappear from the returned history, so the browser can infer a false completeness cutoff from older returned events | #100: apply the same nonempty-status predicate to cap ranking and returned rows. `HistoryQueryTests.test_cap_ranking_and_payload_use_the_same_nonempty_status_population` fails before the fix. This is SQL contract/semantic evidence, not live execution |
| F3 Site Plan scope | Source metadata says the 30-day window applies to closed tasks even though SQL applies record-open-date filtering to the whole population | #101 corrects the declaration without widening SQL coverage; existing source-contract tests preserve the approved window |
| F6 per-view membership | `viewRecords` selects a union, but views sharing a track accept every row in that union regardless of their individual selectors | [#101](https://github.com/kpbunnow/permit-review-dashboard/pull/101), v5.90: cache each selector once over the full rendered record universe, enforce membership separately in rows/domain metrics/section counts and preserve existing review flags. Two-profile unit/browser proof and an aggregate-selector caching test |

All new regressions reproduced the prior behavior before their corresponding
fix. The unchanged product-view golden output remains covered by the existing
render suite. The final shared fact-merge path uses the same identity policy
as current production adapters; it is not a second incompatible contract.

## Validation and merge evidence

Baseline v5.87: 286 Python tests (13 local platform skips), 280 JavaScript
tests and 83 browser scenarios passed. Final combined v5.90 code: **288 Python
tests (13 local Windows-only skips), 294 JavaScript tests and 87 Chromium
scenarios passed**, plus build consistency, inline syntax and Pyflakes.
Local Python is 3.12; CI separately exercises required Python 3.14 on Windows
and Ubuntu, browser regressions and the locked browser dependency audit.

| PR | Expected tested head | CI evidence |
|---|---|---|
| [#99](https://github.com/kpbunnow/permit-review-dashboard/pull/99) | `d6d5992` | [48063723112](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48063723112) |
| [#100](https://github.com/kpbunnow/permit-review-dashboard/pull/100) | `39a517c` | [48065165851](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48065165851) |
| [#101](https://github.com/kpbunnow/permit-review-dashboard/pull/101) | `56e0477` | [48066554872](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48066554872) |

Each runtime PR merges only after its exact head passes Windows/Ubuntu/browser
checks. Before each merge, recheck main and the PR head; use the expected-head
merge guard. Prepared trees must retain all preceding fixes. The history tree
was rebuilt from merged main and verified against all 142 tested files before
its commit; the final PR tree is likewise compared with tested files.

Commands (all reports mocked/intercepted):

```bash
python tools/build_dashboard.py
python tools/build_dashboard.py --check
python -m unittest discover -s tests -v
node --test
node tools/check_inline_js.js
python -m pyflakes serve_dashboard.py report_scripts.py launch_app.py install_dashboard.py Permit_Dashboard.pyw tests tools
NODE_PATH=tools/browser/node_modules node tools/browser_smoke.cjs
NODE_PATH=tools/browser/node_modules node tools/performance_audit.cjs
```

The unchanged staff runtime gains no package dependency. Windows/city launch,
DB permissions, integrated authentication and real-record correctness remain
SA acceptance; automated green results do not certify them.

## Performance and bounded-history limits

Corrected benchmark: exactly 20 completed filter passes at each size, full
record/readiness coverage, zero page errors. Reference environment: 3 logical
CPUs, AMD EPYC 9V74, 10 GB reported RAM, Linux, Node 24.22.1, Chromium
156.0.8078.79, viewport 1536 × 864. All requests intercepted.

| Records | Completed passes | Last full render ms | Synchronous filter p95 ms | Search latency p95 ms | DOM nodes |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 20 | 327 | 11 | 183 | 42,992 |
| 5,000 | 20 | 1,324 | 49 | 281 | 213,145 |
| 10,000 | 20 | 2,395 | 112 | 600 | 425,492 |

The 1k container case meets proposed render/filter budgets. Large DOM/render
costs remain material, and these numbers are not city-PC or SQL timings.
The history cap allows **1.5 million rows**; its current 15k-task stress test
has six events each, only **90k rows**. That test does not prove maximum
payload bytes, browser/server memory or worst-case responsiveness. F7 remains
partial until a total payload budget and representative worst-case synthetic
proof exist. Do not widen queries or stress live systems to obtain that proof.

## Roadmap assessment and next development

The authoritative [roadmap register](../ROADMAP.md#authoritative-status-register)
credits #95–#98 and the follow-up fixes while removing stale instructions to
rebuild features already delivered. Foundation F1–F8 remains the top long-term
track. Objectives and acceptance criteria stay in the foundation plan;
implementation and external acceptance are separate.

The next independent work is **F3 required dependency enforcement**: descriptors
declare `depends`/`enriches`, but loader closure and failed-dependency coverage
are not implemented. Prove transitive/shared/unknown/cyclic dependencies with
test-only sources, preserve single-flight requests and optional enrichment,
and leave current section query counts unchanged. Follow with F5 normalized
observation versions/upgrade/rollback proof and F7 total payload budgets.
Key-first/cross-agency extensions need a verified source contract first.

Current trials remain trials. SA09/SA10 now include conflicting identities,
partial keys, no-complete-period history and schema/ranking evidence. Two staff
accounts, actual-query access, Accela parity, fee/hold/prerequisite rules,
history definitions/event identity, real cap volumes, source freshness,
encryption, workstation display/performance and multi-day closeout all remain
pending in [SA01–SA16](../STAFF_ACCEPTANCE_V5_75.md).

Personal tracking, the approved 30-day Site Plan window and existing warnings
remain; no new formal Site Plan deadlines, shared messaging, no-plan-review
issuance, inspection/history or expiration product views were added.
