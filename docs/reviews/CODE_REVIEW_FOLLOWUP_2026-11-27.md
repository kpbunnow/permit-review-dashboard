# Follow-up to the supplied v5.54 code review (5.56)

The supplied review examined commit 3f3109e. Its findings were checked against
v5.55, which had already added personal-storage protection, work task/quality
caches, shared readiness use, offscreen layout deferral, and an offline
500/2000/10000-record benchmark. No city systems or real exports were used.

| Finding | Resolution / scope |
|---|---|
| 1. Late reports reset open state | Save/restore expanded tasks, open comments, contacts, recipients/templates, row focus and scroll around list rebuilds. A delayed supplemental-source browser test exercises this while staff are using another section. Full-list rebuilds remain; targeted row patching is a future structural optimization. |
| 2. Displayed status not searchable | Index display aliases and active-task blank-field placeholders alongside raw values. Golden changes are limited to data-search attributes. |
| 3. Closed Land Use count mismatch | The Land Use track suppresses closed records. Shared task selectors, category/metric/roster/task-option consumers and header membership agree. Raw presence remains available for data-health classification rather than mislabeling a closed record as missing status columns. |
| 4. Negative received wording | Negative received/resubmitted wording is checked before positive received and treated as applicant waiting. Existing Not Approved interpretation is unchanged pending staff validation of provisional rules. |
| 5. Repeated task computation | v5.55 handled work-panel search overhead/readiness/work caches. tasksFor now shares normalized track tasks across other production selectors and render helpers, with exact snapshot/day guards. The benchmark also reports normalization call counts. Work groups/sort and full row generation are still potential further improvements; no constant-time or universal speedup is claimed. |
| 6. Address without ZIP | City/state suffix normalization accepts absent ZIP while preserving street/unit text. |
| 7. Repeated window wording | CONFIG.LAND_USE.WINDOW_NOTE controls both work freshness and copied coordination text. Clearing it removes the qualifier. It does not change SQL; the current 30-day window remains. Update it when approved query/report coverage changes. |
| 8. Restore hides reason | JSON parse failures use a generic parse message; validated-schema failures retain their specific reason. Superseded file and size protections remain. |
| 9. Mixed time zones | First-observed, change observation and copied report timestamps explicitly use America/Chicago with CT suffix. Tests cover summer/winter offsets. |
| 10. Missing recovery link | Add the Land Use report link, labeled that it may be unpublished. No URL fetch is made during tests. |
| 11. Incorrect support source | Per-report support lines distinguish database, report server and downloaded file. Diagnostic output retains its existing privacy boundaries. |
| 12. Diagnostic/logging nits | Help reflects the configured sequential Land Use fetch budget; ping requests with query strings are quiet while real requests remain logged. |

## Validation

Run the required repository suite and offline browser scenarios. New tests
cover displayed search wording, closed Land Use membership/roster/categories,
negative status wording, addresses without ZIP, cache identity/day expiry,
Central timestamps and logging. A real delayed-source test preserves contact
selection/template state, expanded tasks/comments and keyboard focus. Existing
render snapshots change only for intentional search metadata additions.

The permanent benchmark remains synthetic and asserts complete record and LM
readiness coverage. Its timings are directional Linux measurements rather than
Windows staff-machine guarantees. See RELIABILITY_REVIEW_2026-11-27.md.

The review's further suggestions (targeted row updates, a broad readability
refactor, third-party accessibility tooling and local real-status audits) are
separate projects. This follow-up addresses the confirmed findings without
claiming those projects or live Windows/Accela validation are complete.
