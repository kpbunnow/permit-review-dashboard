# Improvement plan implementation

The 2026-11-08 review covered v5.7, commit
`0bae59e53fad10bfaef1e3780fba8f797ae54102`. The resulting implementation keeps
the staff runtime dependency-free, offline-capable, single-file and loopback-only.
No real reports or credentials were used in development or committed.

| Plan item | Implementation |
|---|---|
| Same-day workflow ordering | [PR 7](https://github.com/kpbunnow/permit-review-dashboard/pull/7), v5.8: rank by validated workflow timestamps separately from calendar-day ages; both tracks, row order, offsets and DST covered. |
| Invalid saved preferences | [PR 8](https://github.com/kpbunnow/permit-review-dashboard/pull/8), v5.9: allowlist review types, normalize arrays, discard invalid storage; browser recovery verified. |
| Ready-category consistency | [PR 9](https://github.com/kpbunnow/permit-review-dashboard/pull/9), v5.10: remove the partially implemented override flag; Permit Issuance consistently takes precedence. |
| Browser regression coverage | [PR 10](https://github.com/kpbunnow/permit-review-dashboard/pull/10): isolated development-only Playwright job, synthetic report interception and release dependency. Subsequent PRs expand it to twelve scenarios. |
| Data trust and recovery | [PR 11](https://github.com/kpbunnow/permit-review-dashboard/pull/11), v5.11: keep last-good data on failure, restore after render errors, separate failure stages, identify empty/wrong-schema reports, show source/load time and quality counts. |
| Inactive-only records | PR 11: consistently exclude them from active lists and metrics, including signs; show their count; update the old characterization and backlog. |
| Empty results and metrics scope | [PR 12](https://github.com/kpbunnow/permit-review-dashboard/pull/12), v5.12: visible guidance and reset; explicitly explain that metrics ignore list filters. |
| Keyboard and support | PR 12: modal focus containment/return, contact and drill-down Escape/focus behavior, panel associations, copy-control semantics, privacy-safe support summaries and explicit saved-view clearing. |
| Branch/CI/release maintenance | Main is the default and release branch. The legacy branch still receives push checks for existing checkouts. Only main push runs produce staff artifacts after all tests pass. Packaging tests prohibit developer files in the ZIP and verify Windows line endings. Default-branch synchronization uses a checked PR. |
| Windows acceptance and rollback | [RELEASE_ACCEPTANCE.md](../RELEASE_ACCEPTANCE.md) supplies the repeatable procedure and records the remaining city-machine verification explicitly. |

## Verification

The completed suite includes 69 JavaScript tests, 72 Python tests (five
Windows/PowerShell-dependent tests skip in this Linux environment), twelve
Chromium scenarios, syntax/lint/build checks and a seven-file staff ZIP check.
CI validates Python 3.14 on Windows and Ubuntu and Node 22. Local development
used Python 3.12 and Node 24; target-platform CI results are the release gate.
Golden output changes were reviewed to contain only intentional accessibility
roles, identifiers and focusability changes; metrics HTML remains unchanged.

The browser suite covers initial loading; plan/zoning/sign types; search and
highlighting; categories/subcategories/reviewers; saved views and invalid
preferences; refresh preservation; metrics jumps; file fallback and competing
loads; stale-data recovery; empty/schema cases; inactive signs; render rollback;
empty-state reset; keyboard access; and support-summary privacy.

## Practical limits

Windows-integrated SSRS authentication, live report variation, city launchers,
Accela session navigation, Outlook composition and clipboard behavior still
need the documented city-machine acceptance before staff distribution. This
work does not claim to have exercised them or to install the release on staff
PCs. No city report endpoint was contacted.

GitHub branch-protection metadata was inaccessible to the integration, and
GitHub reported a plan restriction on private-repository rulesets. No protection
settings were changed or bypassed. Follow-up recovery verification in v5.13 covers visible focus after refresh/file
recovery and help that matches the failing load step.

Every implementation PR is merged only
after its checks pass. Main is now the default and release branch, verified through repository metadata. The legacy branch remains supported for existing checkouts.

Optional structural rewrites and replacing the unit harness were deliberately
not needed: the plan called for correctness, recovery, coverage and usability
before speculative refactoring. Browser tooling remains outside the staff ZIP.

## Windows support diagnostics (5.14)

The follow-up diagnostic command checks the installed runtime, dashboard file,
local health/version and authenticated report access. Output is an allowlisted
JSON report with optional new-file-only saving. The City acceptance template
records each integration separately; live checks remain NOT RUN until a staff
tester performs them. Default-branch administration was not exposed by the connected tools; the repository now reports main as its default branch.

## November 21 review — completed development phases

| Gap | Delivered |
|---|---|
| Historic input trust and superseded-load race | v5.32, [PR 36](https://github.com/kpbunnow/permit-review-dashboard/pull/36): named-column adapter, positional bounds/date checks, main-description precedence, generation checks before source-cache updates. |
| Active-release deletion and damaged bootstrap choice | v5.33, [PR 37](https://github.com/kpbunnow/permit-review-dashboard/pull/37): shared OS version leases, exclusive update/prune leases, immutable healthy releases, unique staging and healthy fallback selection. |
| Multi-task age, blocker and future-view inconsistencies | v5.34, [PR 38](https://github.com/kpbunnow/permit-review-dashboard/pull/38): shared task selectors, intake fallback, all unfinished blockers, metadata-driven rendering/metrics and per-track policy overrides. |
| Reports blocking one another; incomplete manual recovery | v5.35, [PR 39](https://github.com/kpbunnow/permit-review-dashboard/pull/39): independent snapshots/deadlines/progressive display, source-specific freshness/errors and main/Historic XML detection with multi-file recovery. |
| Department workflow and stale overnight ages | v5.36, [PR 40](https://github.com/kpbunnow/permit-review-dashboard/pull/40): separate saved/current filters per view, explicit local reviewer identity, shared queue presets, same-task filter matching, midnight/visibility age recalculation. |
| Rendering/filter overhead and future-track search | v5.37: deferred contacts/templates, cached task projections, narrower filter passes, incremental highlights and metadata-based extra-track/comment search. |

The updated automated suite has 178 Python tests (nine platform-dependent skips locally), 121 JavaScript tests and 33 synthetic Chromium scenarios, plus build/syntax/lint and release packaging checks. CI runs Python 3.14 on Windows and Ubuntu and Node 22. No city endpoints were contacted.

The same Chromium/Linux synthetic benchmark measured 480 permits at 177–217 ms render / 3 ms filter versus the original 329–387 ms / 11–13 ms; 2,000 permits at 525–952 ms / 9–10 ms versus 859–910 ms / 58–60 ms. DOM elements fell from about 28,000/116,000 to 20,838/86,198 before contact panels open. Timings vary by hardware; broad search still walks matching text and measured 33/132–164 ms. Use `tools/benchmark_dashboard.cjs` for reproducible comparisons before considering virtualization.

### Remaining integration and rollout work

- The report owner must export stable named Historic columns to remove dependence on positional text fields. The adapter is ready; structural/date checks cannot detect every text-to-text positional swap. No server-owned SSRS definition was modified here.
- Rerun the current desktop installer once on existing PCs to deliver the stable-bootstrap validation change. Older, unleased releases are intentionally retained; close their windows before manually removing them.
- City-machine acceptance remains required for actual integrated authentication, representative live reports, Accela, Outlook, clipboard and desktop update/rollback behavior. Automated Windows CI verifies the local locking/launcher behavior; it does not establish city integration. Record results in RELEASE_ACCEPTANCE.md and the acceptance template before staff rollout.
- Additional business-specific views can now declare track tasks/policies and a view entry; a genuinely new report also needs an adapter/endpoint. Future department definitions and template wording require their actual workflow rules, rather than placeholder views.
