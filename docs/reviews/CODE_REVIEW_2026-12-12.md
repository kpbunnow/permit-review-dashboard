# New-development review — 2026-12-12

Reviewed #177–#188, starting at `519489ce92a459716bb80131d9f710e396a81588`
and incorporating concurrent #187/#188 through
`4b1df03f48a319dcc07446b483d23b8badfdebca`. Their problem-report and Copy list
features are preserved. The backend corrections merged as
[#189](https://github.com/kpbunnow/permit-review-dashboard/pull/189), v6.59.
The frontend corrections are v6.60. Current status belongs to
[ROADMAP](../ROADMAP.md); finding IDs below are local to this review.

## Verified findings and corrections

| Finding | Priority | Reproduction and resulting correction |
|---|---|---|
| WR1: input pipe outside query deadline | P1 | A synthetic child that stops reading blocks `stdin.write` before the original timeout begins. Input and output now run under the same deadline; stopping kills the child before closing pipes, so a blocked QUIT write cannot strand shutdown. |
| WR2: malformed framed worker output reused | P1 | Junk, corrupt base64 and invalid error envelopes with a valid marker produced an HTTP 500 and left the worker reusable. Validate the envelope before returning the worker to the pool, retire bad workers and use the established one-process fallback. Real query timeouts remain single attempts; valid SQL errors and valid bytes retain their handling. |
| IT1: daily history claims a new observation on rebuild | P1 | `mergeIntakeRows` recorded today's counts while combining downloaded, failed or old snapshots and when an unrelated source rebuilt the model. Observation now follows a successful render, requires successful current live-server coverage and uses the actual fetch day. Empty live queues record zero; files/failed/refreshing/old/unknown answers do not become live samples. A panel already open updates after a new sample. |
| IT2: stored trend values treated as HTML/counts | P2 | A malformed local trend array with markup in a count was interpolated into the Metrics summary. Accept only finite, nonnegative safe-integer triples before retaining or rendering samples. Invalid samples are omitted, not converted into false zero observations. Valid prior samples remain. This is defensive handling of local stored data, not a demonstrated remote exploit. |
| IT3: intake clock borrows another source's date | P1 | Joining a new intake record to a review with a different `intake_date` changed the intake age and header date. An optional track-owned `startDate(p, task)` policy keeps filed dates independent. Shared task ages, header clocks and Copy list use it; a missing own date stays unknown. Existing warning thresholds and other tracks' policies are unchanged. |
| UX/R1: report privacy wording exceeds its guarantee | P2 | The description is intentionally included verbatim, so a statement that the whole report contains no case data is inaccurate. The dialog, generated footer and guide now distinguish sanitized automatic fields from the description and ask for review before sharing. Nothing is sent automatically. |
| DOC1: outdated acceptance and relocated-link guidance | P2 | NEXT_SESSION still requested the basic v6.48 desktop check and linked to a moved review. Record the maintainer's confirmed v6.49 desktop correction, retain unproven restart/cold/account checks and fix the canonical link. Link tests now also validate this repository's `blob/main` Markdown targets locally. |

The blocked-input and malformed-answer regressions failed before the backend
correction. Intake unit regressions also failed before correcting stored-count
validation and the joined-record clock. Browser regressions cover downloaded
and failed copies, a successful live sample, corrupt stored metrics, an already
open panel refreshing, and the displayed filed date after joining a review.

## Planning assessment

The foundation is supporting new record views: Online Permits uses the shared
source contract, record track, selectors, details and queue metadata. The new
date hook closes a real gap exposed by joining datasets with different date
meanings; the [view recipe](../FOUNDATION_READINESS.md#dates-owned-by-a-record-track)
documents it for later views. Preserve F1–F8/Q1–Q6 as the highest long-term
priority without rebuilding accepted infrastructure.

The source's shared intake population and per-queue count clauses, typed
contracts, release-file additions and the split browser harness were reviewed.
No SQL business query, source scope, read permission or timeout was changed.
Intake population/status meanings, issued-date authority, other intended
accounts and staff application behavior remain separate city acceptance.

The existing source coverage and privacy boundaries are retained: single built
HTML, standard-library runtime, loopback/Host protection, fixed read-only SQL,
personal tracking, the approved Site Plan window and no new Site Plan deadlines.
My work & team staff acceptance remains deferred.

Valid trend history from earlier releases is kept, but those releases did not
retain observation provenance. Historical samples cannot be retroactively
certified as live. New gating prevents old/downloaded/rebuilt rows from becoming a new live-day
sample. The simple daily series still has no per-sample timestamps or cross-tab
ordering contract; a versioned observation envelope is a future foundation
improvement if it is used as an audit/history feature.

## Next improvements, in order

1. **PERF2: measure worker reuse and lifecycle on the city PC.** Capture cold/warm
   source latency, XML size, parse/render cost, reuse/fallback counts and memory
   before changing concurrency or budgets. Current idle expiry is lazy (checked
   at next checkout); a timed reaper and active-shutdown tests are useful next
   steps if memory measurements support them.
2. **SUP1: make diagnostics bounded and source-aware.** The new problem dialog
   needs a client deadline, strict response-shape checks, explicit busy/cached
   outcomes and clear separation of active database health from optional SSRS
   fallback health. Retain a preview, manual email and sanitized automatic fields.
3. **UX2: focus Left at Intake clean-up.** After OP1's status validation, offer
   record-status facets and truthful loaded/filtered counts. Keep the accepted
   whole population, keyboard focus, existing compact layout and matching Copy
   list output; do not add automatic Accela edits or new deadline rules.

4. **CONTACT1: use stable contact identities.** The accepted email/phone
   heuristic can merge different names at a shared office contact point.
   Discover source contact IDs and agree fallback matching before changing
   that approved behavior; consolidate a person's roles without losing a
   distinct applicant or professional.

Objectives, dependencies and completion criteria are in the single
[roadmap register and proposals](../plans/ROADMAP_ITEMS.md#next-development-proposals).
COPY1's real Excel/Outlook checks and X2's approved email wording remain useful
external work; neither is completed by synthetic browser tests.

## Verification and limits

Tests use fake worker processes, synthetic records, loopback services and
intercepted browser pages. No city SQL, SSRS or Accela service was contacted,
and no real rows, staff information, page source or session identifiers are
stored. Required build, Python, JavaScript, lint, source-manifest, link and
browser evidence is recorded in the correction PRs. Native Windows PowerShell
and Edge CI remain required at the exact merged head; they do not establish
city SQL mappings, latency, cold authentication or Outlook acceptance.


Local final checks: **501 Python tests** (18 platform skips), **448 JavaScript
tests**, **134 browser scenarios**, rebuilt-HTML/syntax, pyflakes, source-manifest
and affected link/anchor checks passed. Native Windows/Edge results belong to
the exact-head CI runs linked from the correction PRs.

The synthetic scale run used 1,000 review records plus **10,000 intake records**
(5.6 MB): exact queues **3,334 / 3,333 / 3,333**, no page errors, and 3,333
clean-up rows retained through a failed refresh. Online Permits opened in
1.133 s; queue changes took 0.503–1.063 s; intake Metrics 0.216 s; successful
refresh 2.371 s. Browser heap was about 125 MB with intake open and 19 MB after
returning to review work. These are one sandbox run, not a city SQL measurement,
a before/after comparison or a staff SLA.
