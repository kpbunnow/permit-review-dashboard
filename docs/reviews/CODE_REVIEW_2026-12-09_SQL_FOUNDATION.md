# Q1–Q6 SQL foundation review — 2026-12-09 UTC

Reviewed current main `8102582736a1937cc0d04985d801f262bb1d0bda` (v6.01),
including PRs [#115](https://github.com/kpbunnow/permit-review-dashboard/pull/115),
[#116](https://github.com/kpbunnow/permit-review-dashboard/pull/116) and
[#117](https://github.com/kpbunnow/permit-review-dashboard/pull/117), against
[the phase criteria](../SQL_DATA_ACCESS_PLAN.md). Existing local work was preserved.
This is dated review evidence; [ROADMAP](../ROADMAP.md#authoritative-status-register)
is the only current status register.

## Assessment

The design is suitable for starting a verified real-source integration: fixed
queries, checked registrations, typed parameters, a developer metadata tool,
shared record/subject adapters and scoped lazy loading all exist. It needs no
new report, runtime dependency or network service to access another dataset
within the configured permissions. Existing SQL access does not prove access
to every table or establish authoritative issued/inspection field meanings.

The initial synthetic proof masked a real SQL pagination defect and missed
several cache/file/race boundaries. Corrections are in
[#118](https://github.com/kpbunnow/permit-review-dashboard/pull/118) (v6.02,
head `decfec6ac77a6b1728a9ec01ce51b366175aec78`) and
[#119](https://github.com/kpbunnow/permit-review-dashboard/pull/119) (v6.03,
head `0b30c21586dbc95bec8dbb24a4d5d0469258c64d`). These issues principally affect
the new parameterized/scoped extension path, which has no product scoped source
yet. Existing accepted source rules/populations are preserved.

## Verified defects and corrections

| Finding | Impact / reproduction | Correction and evidence |
|---|---|---|
| SQL displayed limit was bound without an overflow row | High for new paged sources: a real `TOP (?)` returned three rows, so the first page appeared complete. The synthetic executor incorrectly added an extra row itself. Making the executor honor SQL TOP reproduced a three-of-seven failure. | Bind logical limit + 1 only at the execution boundary; fixture honors actual bound limit. Existing full-page walk and Q6 browser retrieve all seven rows. |
| Offline validator changed a file's scope | High for validation: adding scope again broke an already-scoped export; an unscoped answer could be assigned the requested record, yielding a false validation success. | Validate the file as supplied. Matching export passes; foreign/unscoped files fail. Schema is also required for parameterized exports. `test_q_review_regressions.py`, `test_sql_discovery.py`. |
| Scoped server caches grew on failures or evicted active work | Medium: repeated failed unique scopes bypassed trimming; pressure could evict active single-flight entries and duplicate the same query. One oversized retained copy exceeded the byte cap. | Trim in finally; pin active work, reject new scopes when all slots are busy, evict oversized retained copies. Concurrent/failed-scope/byte-budget regressions pass. |
| Parameter/payload declarations disagreed at boundaries | Medium: partial/boolean payload budgets passed; Python text length counted code points while SqlClient/JavaScript sizes count UTF-16 units. | Require all three positive integer budgets for parameterized views, validate bounds/required declarations and normalize text sizes consistently. Emoji/overflow tests pass. |
| Cursor full key position was editable or too large to reuse | Medium: scope hashing alone did not authenticate key values; a generated token could exceed its own 512-character input cap. | HMAC authenticates scope and full keys; oversized tokens fail before being offered. Process-local secrets invalidate old positions after restart; browser retry reloads page one. |
| Browser chains retained evicted row objects | High for larger detail datasets: the LRU map's byte limit did not account for chains holding all old page entries; chain metadata also grew across records. | Chains retain bounded keys only. Expired/evicted sequences require retry; Show more stops before its own page budget is exceeded. Unit and native-browser cache-pressure cases retain honest partial coverage. |
| Imported scoped answers skipped schema/payload checks | Medium: unsupported file schemas, large UTF-8 copies, excess rows/values, missing keys or rows for a foreign declared scope could enter the cache. | Exact XML schema plus byte/row/page/value/key checks for files and network answers; optional declared scope-column agreement. Source registrations require budgets/keys. Synthetic DOM/Chromium and unit tests pass. |
| A late fetch replaced an explicitly imported answer | Medium: a user-loaded file could silently be overwritten by the request that was already running. Mixed file/live pages inherited the last page's live label. | Import supersedes the pending result without losing in-flight accounting. Coverage uses every loaded page, preserves the copy warning and oldest known fetch time. JS and actual loopback browser race tests pass. |
| Private driver/exception details could escape | Medium: replacing exact bound text did not remove transformed values, host/login details or unexpected scoped exception tracebacks. | Parameterized failures return actionable categories; unexpected scoped logs retain exception type only. Private-value/log and driver-error regressions pass. Legacy unparameterized behavior was not broadly changed. |
| Pagination had no continuation/restart guard | Medium: repeating cursors could append duplicate pages; a cursor refused after restart retried the same position indefinitely. | Detect repeated continuation; stop with an error; restart the sequence on retry after a 400 cursor refusal. Rows already shown remain qualified. Tests cover cycle and restart. |
| Developer validation/file failures were brittle | Medium for the new operator workflow: unsupported export schema could pass, large files were read wholly, unreadable files or malformed metadata could raise raw exceptions. | Bounded file reads, schema/scope checks and safe unreadable/malformed metadata categories. Development-only; not added to staff runtime/release. |

## Validation evidence

All local checks used synthetic fixtures/mocked upstreams. No city SQL, SSRS
or Accela was contacted and no real data/credentials were committed.

| Check | Result on v6.03 |
|---|---|
| `python -m unittest discover -s tests -v` | 357 tests pass; 15 Windows/platform skips on this Linux environment |
| `node --test` | 357 tests pass |
| `node tools/check_inline_js.js` | Pass |
| Required Pyflakes scope in AGENTS | Pass |
| `python tools/build_dashboard.py --check` | Pass; generated HTML committed |
| `python tools/source_manifest.py --check` | Pass; no new production source enabled |
| `node tools/browser_smoke.cjs` | 100 synthetic scenarios pass in Chromium, including three Q6 scenarios against the actual Python handler/synthetic executor |
| Windows/Ubuntu/browser CI | Required on exact PR heads before merge; includes disconnected PowerShell SqlParameter construction and existing maximum-history/native-browser/server/fragmented-stream audits |

PR #118's [CI run](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48205824390)
passed before merge to `312acb31b8f986330064306e53454ffa899c6f7b`.
PR #119's [CI run](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48207509554)
passed on its expected head before merge to
`0dea296af333278ac324576aa6b72ebcae57915e`. Windows, Ubuntu and browser jobs
passed, including the existing history payload/memory checks. No local or CI
pass establishes city-workstation acceptance.

## Roadmap comparison and remaining limits

- **Q1–Q3:** registrations, binding and developer tooling are implemented;
  current/synthetic contracts are reviewed and the listed boundary defects are
  corrected. Real linked execution for each new query and intended-role access
  remain explicit integration checks. Discovery metadata needs source-owner
  interpretation; a column name is not a business definition.
- **Q4–Q6:** the actual backend-to-browser slice proves zero-review issued
  records, independent shared-view membership and lazy paged event subjects.
  Existing F1–F8 tests cover broader identity/subjects/notes/rollback contracts.
  The simple sequence-keyed event fixture does not establish real inspection
  ownership, parent/attempt/result relationships, required-work semantics or
  every future-family normal-path scenario. Those need source-specific proof.
- **Paging:** authenticated keyset positions are not a transaction snapshot.
  Concurrent database changes can affect rows across pages. Document the real
  source guarantee, ordering/unique keys and unknown totals. Tokens are local
  to a server session; restarting requires a fresh first page.
- **Budgets:** automated limits are enforced for the tested contracts. Real
  row counts, process working sets, query plans and workstation performance
  need measurement before a new dataset is enabled. A small synthetic event
  source does not certify an arbitrarily large future workload.
- **Acceptance:** v5.93 SA01–SA16/F1–F8 remains accepted. N1's expanded v5.99
  population still needs SA17/targeted SA09. X1 still needs a DBA trusted-cert
  decision. New real-source checks are separate and not marked complete here.

## Next real dataset

The maintainer selected **issued-permit summary**. S1 now leads the roadmap;
[SQL_FIRST_DATASET_CHECKLIST](../SQL_FIRST_DATASET_CHECKLIST.md) supplies itemized
instructions, while the [build prompt](../archive/prompts/SQL_DATA_ACCESS_BUILD_PROMPT.md)
reuses the implemented foundation. The old instruction to implement Q1–Q6
again was removed from current guidance.

Before its production query/view, verify the authoritative issued timestamp
and status, identity/join path, open/closed/void/type population, date range,
source freshness, intended-role permissions and real query budget. The
smallest useful integration adds identity, type, status, issued date and address;
inspection requirements/history and expiration remain separately deferred.
