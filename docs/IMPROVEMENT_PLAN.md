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
| Branch/CI/release maintenance | Both main and the current default branch receive push checks. Only main push runs produce staff artifacts after all tests pass. Packaging tests prohibit developer files in the ZIP and verify Windows line endings. Default-branch synchronization uses a checked PR. |
| Windows acceptance and rollback | [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md) supplies the repeatable procedure and records the remaining city-machine verification explicitly. |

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
after its checks pass. Main remains the release branch; the existing default
branch is supported rather than changing repository settings through an
unavailable administration capability.

Optional structural rewrites and replacing the unit harness were deliberately
not needed: the plan called for correctness, recovery, coverage and usability
before speculative refactoring. Browser tooling remains outside the staff ZIP.

## Windows support diagnostics (5.14)

The follow-up diagnostic command checks the installed runtime, dashboard file,
local health/version and authenticated report access. Output is an allowlisted
JSON report with optional new-file-only saving. The City acceptance template
records each integration separately; live checks remain NOT RUN until a staff
tester performs them. Default-branch administration is not exposed by the
connected tools, so the settings change is documented in RELEASE_ACCEPTANCE.md.
