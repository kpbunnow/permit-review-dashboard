# Maintainability review — December 12, 2026

## Scope and assessment

Reviewed main **c66ad5f9805c82547c7117e876d49b20c336c844** (v6.61),
[PR #191](https://github.com/kpbunnow/permit-review-dashboard/pull/191)
and [PR #192](https://github.com/kpbunnow/permit-review-dashboard/pull/192),
against the earlier reviewed v6.60 main **34d30d0216589d65823162d2f73e0a380be2c7c5**.
[ROADMAP](../ROADMAP.md) alone owns current item status; this is dated evidence.

The refactoring gives useful responsibility boundaries: typed request validation,
worker processes and single-flight caching are separate from HTTP/provider
policy. Shared database parsing retains each source's row/scope checks; shared
track attributes and named history steps reduce repeated work. These are a
sounder base for further views. Complexity scores describe function structure;
they do not prove that behavior or extension contracts were preserved.

The first full baseline run passed 503 Python tests (18 platform skips), 449
JavaScript tests and 134 browser scenarios, yet a new fixed-field track exposed
a search regression. Testing the extension path is necessary alongside existing
production fixtures.

## Findings and corrections in v6.62

| ID | Priority | Verified behavior and correction |
|---|---|---|
| MR1 | P1 / refactor regression | `fixedFieldTrack()` treated every `tasks` descriptor as already indexed by the legacy Plan/Zoning/Historic record fields. A registered synthetic review's label and displayed actor disappeared from search. Keep the legacy indexing exemption explicit (`searchInRecord`); other tracks index task values by default. Remove the now-unused storage-shape helper. Existing production search and golden output remain unchanged. |
| MR2 | P2 / existing lifecycle gap | Pool close stopped idle workers only; a synthetic active query remained alive until its deadline, and a closed pool could start another worker. Track active workers, retire a process whose startup overlaps closure, reject later checkouts and serialize repeated stop calls. Shutdown cancellation is distinct from failure: return 503 with reopen/retry advice without launching a fallback. Warmup keeps its captured pool, so clearing the global during shutdown cannot redirect warmup to a new one-shot process. Ordinary worker failures retain fallback and timeouts remain single attempts. |
| MR3 | P2 / release gate gap | Main's staff ZIP job depended on Linux browser groups but not Windows Edge/the complete aggregate. Depend on `test` and `browser-all`, so a failed or cancelled required group blocks the staff artifact. The same exact-head checks remain required before merging. |
| MR4 | Maintainability guardrail | Add a test discovering static local Python imports in each listed runtime file and checking their presence in staff, developer-kit and prepared-candidate distributions. This catches future transitive module omissions without maintaining another hard-coded module list. Existing ZIP readback/hash/offline-preview checks remain. |
| MR5 | Documentation drift | Correct refactor version references, the unsupported browser-area example, stale kit file-count/S2 wording and architecture descriptions that predated the authorized issued/inspection/intake features. Label the original F8 matrix as historical evidence rather than presenting it as current product status. Stable IDs, accepted evidence and pending external checks remain. |

MR1 and the MR2 active-query scenario failed before correction; MR3's new gate
assertion also failed against the original workflow. MR2 includes deterministic
close-during-start, warmup/shutdown and no-fallback tests. The changed closed-pool contract is
intentional: it refuses further work instead of starting a child after shutdown.

## Verification and limits

- Fixed text comparison against v6.60: **24 SQL constants and all 25 probes
  identical**. SQL business rules, permissions, scope, payload budgets and query
  timeouts were not changed.
- All **16 golden row/metrics outputs** match the v6.60 outputs after sorting
  each tag's attributes. The v6.61 attribute-order refresh did not change their
  text or structure. No golden file was refreshed for these corrections.
- The extracted history calculation matches v6.60 across **1,500 deterministic
  synthetic status sequences**, supplementing existing bounded-history tests.
- Final local verification: **509 Python tests** (18 platform skips), **449
  JavaScript tests** and **135 browser scenarios** pass. Build/syntax,
  pyflakes, source manifest, Markdown links and whitespace checks pass.
  Both v6.62 ZIPs pass readback/integrity checks; the developer manifest hashes
  match. Offline issued preflight passes its 15-column schema with
  `sql_executed: false`. Exact-head Windows/Ubuntu/Edge CI evidence is linked
  from the correction pull request. No city acceptance is inferred.
- Synthetic worker tests verify ownership, cancellation and retirement; city
  cold/warm timings, security-software effects, pythonw behavior and live query
  cancellation remain workstation checks. One-shot PowerShells retain their
  existing subprocess timeout lifecycle; lazy idle expiry adds no background
  reaper.
- No live SQL, SSRS or Accela services were contacted. No real records, staff
  information, credentials or session contents were used. Nothing was installed
  or deployed to staff systems.

## Recommended next steps

1. **Strengthen contracts before another broad split.** Keep the current module
   responsibilities and test worker/cache behavior directly as those modules
   change. Add a synthetic registered-view case whenever extension metadata
   changes; storage representation must not silently decide search, identity,
   dates or eligibility. Preserve all accepted observation and local-note keys.
2. **Measure remaining complexity at the boundaries.** Profile browser parsing,
   model recombination and retained filter metadata at representative synthetic
   sizes. Use DEV1 for city cold/warm source timings before changing SQL,
   concurrency or budgets (PERF2). Do not infer database speed from smaller
   Python functions.
3. **Finish the failure-reporting contract (SUP1).** Bounded client checks,
   schema validation, explicit busy/cached states and active-provider health
   make maintenance easier when a staff workstation fails. Preserve manual
   previewed drafts and sanitized automatic fields.
4. **Make release impact visible.** A future source-bound release checklist can
   map changed modules/views to targeted manual rechecks and carry dated
   acceptance forward. It should reuse the manifest/developer kit and keep
   software verification separate from OP1, I1, S1/N1 and Outlook acceptance.

F1–F8/Q1–Q6 remain the highest long-term priority. My work & team staff acceptance
stays deferred; the approved Site Plan window, no new formal deadlines,
Permitting link default and explicit profile preferences are preserved. Further
contact matching changes require verified identifiers and a maintainer decision.
