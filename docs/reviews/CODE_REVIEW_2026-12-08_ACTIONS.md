# Next-actions implementation review — December 8, 2026

Scope: complete the prior ROADMAP next actions 1–4 and reinforce R1, R2 and
R7. Review/test work uses synthetic input and mocks only. No live city SQL,
SSRS or Accela endpoint was contacted. Staff/DBA acceptance remains pending.
The current status for every stable ID lives only in
[ROADMAP](../ROADMAP.md#authoritative-status-register).

## Revision and delivery evidence

Starting main was `de7ab756ef6947fa80cf9adc33ee02c1854efb8b` (v5.90).
Existing work was preserved in isolated checkouts. Each PR was based on the
preceding merged main, and every remote blob was compared with the reviewed
checkout before publication. Main and expected PR heads were rechecked before
merging. No city deployment/shared update folder was changed.

| PR | Focus | Reviewed head | CI evidence |
|---|---|---|---|
| [#103](https://github.com/kpbunnow/permit-review-dashboard/pull/103) / v5.91 | Required dependencies, coverage and readiness timestamp gate | `4f602ecc7076b6d0b2feddd83c33df732ce3ae56` | [Windows/Ubuntu/browser](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48072429577) |
| [#104](https://github.com/kpbunnow/permit-review-dashboard/pull/104) / v5.92 | Versioned observations, personal aliases, R1/R2/R7 corrections | `37a5e3d9767abc2659b9edbe78f60e0b913305d7` | [Windows/Ubuntu/browser](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48077160419) |
| [#105](https://github.com/kpbunnow/permit-review-dashboard/pull/105) / v5.93 | Total history payload controls and maximum-shape audits | `8c59dc6f9fd83714e87b306a8b449bdb2b6d125f` | [Windows/Ubuntu/browser and maximum audits](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48079938414) |

## Verified issues and resulting behavior

| Issue | Reproduction / previous behavior | Correction / regression evidence |
|---|---|---|
| Required dependency declarations were not enforced (F3) | A synthetic root with shared/transitive required sources loaded without its prerequisites; failed/unsupported prerequisites did not qualify decisions | Topological per-root load plan, unknown/cycle isolation, shared in-flight requests, dependency-aware coverage/eligibility; optional enrichment stays optional. `dependencies.test.js` and browser failure/recovery |
| Readiness depended on an invalid/changed evidence time or required-source metadata (R1) | Invalid/future fetch times and metadata-only prerequisite failure/expiry could bypass the intended current-evidence gate | Explicit valid-time checks and source-context/dependency coverage participate in the decision. Existing clock/file/schema/fee/identity cases remain |
| My work used stage presence as a ready handoff (R1) | `p.ready` indicates Permit Issuance stage presence, including a permit with NEW fees; My work could still offer a ready handoff | `workHandoffs` and `workNext` use the qualified issuance verdict; issuance-only records follow the same policy. Native-browser fee-change/failed-refresh case |
| Saved empty Other reviews queue could fail on first paint (R2) | Reopen saved Other reviews with a valid empty tasks report and every unrelated source failed: first-paint error handling inspected the default view's source | Use the saved opening view's own source before first paint. Empty task queue renders and filters independently; unit/browser case plus existing outage/recovery tests |
| Observations lacked normalized version/revision semantics (F5) | A format change could resemble departed/new work; a same-time main snapshot could suppress an assignment-only task-source update | Versioned envelope/contracts, canonical upgrade baseline and actual field-source revision/provenance. Legacy/current/unsupported/rollback and assignment-only tests |
| Partial task keys could infer stable activity (R7) | Only part of a Site Plan workflow key was reported; observations could treat it as a verified instance | Require complete verified instance keys for inferred transitions; preserve one/two/one identity and first-seen dates only for unambiguous matches; disputed/ambiguous/missing keys remain qualified |
| Alias-associated notes and concurrency could disagree after reload | Display-number aliases hid an existing personal entry; semantically identical entries with different JSON property order caused a false concurrent-edit conflict | Unique alias lookup keeps the physical personal key, forms retain that key through save/clear/draft, and canonical comparison preserves real conflict protection. Browser reload/edit and unit cases |
| History had no total row/byte bound (F7) | Existing 15k-instance × 100-status limits allowed a theoretical 1.5m rows; the 90k regression sample did not prove that maximum | Total 100k rows / 32 MiB XML / 8,192 UTF-16 units per value. SQL returns one overflow row; serializer, server and browser reject the whole answer, keep last-good history and offer recovery. Actual maximum native-browser/server audits now run in CI |

A further fragmentation audit reproduced retained-promise growth: a 1 MB body
split into one million chunks retained 101 MiB heap. A single reader pump
reduced that to 9 MiB. `tools/history_stream_audit.cjs` now checks the actual
chunk workload against a 64 MiB retained-heap budget in CI; UTF-8 decoder tests
also cross the 64 KiB coalescing boundary.

The Windows serializer self-test initially exposed `DataTableReader.GetChars`
expecting a character array rather than the SQL reader's string behavior.
The fixed small self-test table uses `GetString().Length`; the real SQL reader
keeps its pre-materialization `GetChars` length check. Inherited
`REPORT_SQL_SELFTEST` is removed for normal requests. No CI test opens SQL.

## Observation migration and compatibility

Personal notes/follow-ups/acknowledgments/backups remain version 1 and retain
their stored record keys. Observed-history envelope version 2 includes a
per-source observation contract (v1, identity/signature v2, source schema) and
actual field-source provenance/revisions. Known upgrades rebaseline without
false new/gone activity. Unsupported/damaged history is preserved while personal
notes remain usable. A frozen v5.90 writer fixture proves that release refuses
the newer separate history envelope rather than overwriting it; arbitrary older
releases are not certified. See
[storage/rollback instructions](../FOUNDATION_READINESS.md#observation-storage-and-rollback).

Unambiguous normalized aliases may preserve observation association. Conflicting
verified keys and ambiguous/missing task identities never silently move personal
notes or establish a lifecycle change. Verified-key partitioning/cross-agency
joins still require approved mapping semantics under SA07/F1.

## Validation and performance

| Phase | Python | JavaScript | Browser / additional checks |
|---|---|---|---|
| v5.91 | 288 tests, 13 platform skips locally | 301 pass | 88 scenarios |
| v5.92 | 288 tests, 13 platform skips locally | 315 pass | 91 scenarios |
| v5.93 | 295 tests, 14 platform skips locally | 320 pass | 91 scenarios, two native maximum-history shapes, stream cancellation, row rejection and retention/retry; Python maximum-memory and million-fragment heap audits |

Inline syntax, Pyflakes and generated-HTML checks pass. Windows CI runs the
PowerShell 5.1 synthetic serializer checks; Linux skips those platform tests.
The browser tooling audit is part of CI. No runtime dependency was added.

Maximum history inputs contain 100,000 rows and 33,553,408 UTF-8 bytes:
15,000 instances with 6–7 statuses, and 1,000 instances with 100 statuses.
Native Chromium parse was 1.65–1.78 seconds and both-track calculations
0.49–0.60 seconds. Sampled JS heap was 42–105 MiB; summed browser high-water
RSS was 1,229–1,246 MiB. The server validates/decodes exactly 33,554,432 bytes
at 172 MiB peak Python RSS. These fit documented engineering audit budgets;
they are not Windows working-set or city-PC acceptance. A 100,001-row response
is refused. The former 1.5m short-row stream is cancelled after about 525k
generated rows, before building the full text or DOM.

The corrected ordinary-list benchmark completed exactly 20 filter passes at
each size, with expected record/readiness coverage and no page errors:

| Records | Last render (ms) | Sync filter p95 (ms) | Search latency p95 (ms) | DOM nodes |
|---:|---:|---:|---:|---:|
| 1,000 | 366 | 11 | 201 | 42,992 |
| 5,000 | 1,708 | 51 | 347 | 213,145 |
| 10,000 | 3,045 | 89 | 498 | 425,492 |

The 1k render/filter budgets pass on this container. Large-list rendering and
DOM cost remain visible around 10k; no production-volume or SQL-time claim
follows. Repeated container runs vary with allocated CPU. Detailed machine,
limits and reproduction commands: [PERFORMANCE](../PERFORMANCE.md).

## Assessment against the roadmap

The requested software next actions are implemented with linked evidence.
F3 now enforces its dependency declarations; F5 has explicit observation
upgrade/rollback and source-aware persistence; F7 has hard total payload limits
and actual maximum proof. R1/R2/R7 have additional reproduced fixes and browser
coverage. These changes strengthen the shared foundation without adding any
deferred lifecycle view.

Remaining gates are explicit:

- **A6/SA01–SA16:** both accounts, real Accela comparisons, multi-day behavior,
  issuance rules, history definitions, source access/encryption and PC timings
  remain pending until dated staff/DBA records exist.
- **F1/F5:** verified-key collision partitioning and future key-first/cross-agency
  mappings require approved source semantics; keep ambiguous identities and
  personal keys intact until then.
- **F7/D2:** confirm real history volumes/useful scope and Windows process memory.
  If ordinary history exceeds the cap, agree a scope or bounded-detail design;
  never silently truncate metrics or raise caps to hide a warning.

Retain personal tracking, the approved 30-day Site Plan record-open-date test
window, existing warnings and no new formal Site Plan deadlines. Messaging and
no-plan-review issuance/inspection/history/expiration views remain deferred.
The roadmap consolidates current objectives, dependencies and acceptance;
historical reviews remain evidence, not competing instructions.
