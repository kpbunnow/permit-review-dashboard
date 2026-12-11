# Workstation follow-up review — 2026-12-09

Review date is UTC; the guided workstation reports are from December 8 in
America/Chicago. Reviewed baseline: v6.04 main
`92c17638624efaeae48d50aa681d9811262cf5fe`, after the Q1–Q6 review and LM
filter correction. Existing work was preserved in isolated review copies.
Current main and expected PR heads/trees are checked before delivery; no city
SQL, SSRS or Accela service was contacted in automated verification.

[ROADMAP](../ROADMAP.md) owns current item status. The consolidated
[guided-pass record](ACCEPTANCE_V6_03_2026-12-08.md) owns reported workstation
outcomes. This document records defects, software corrections and test evidence,
not new city-source acceptance.

## Findings and corrections

### 1. Issuance population admitted unrelated record families and completed stages

**Evidence:** the shared query allowed a no-review basis to bypass the existing
Building/Zoning type restriction. Active issuance did not require explicit
unfinished status, and the page manufactured active/unfinished flags. The
workstation showed nonbuilding temporary records in both queues; valid BLD
examples in ordinary Issuance appeared correct.

**Correction, v6.05:** require Permitting/Building or Permitting/Zoning metadata
and an explicitly active, unfinished Permit Issuance task in the shared query.
Return actual RecordGroup/RecordType/Active/Complete fields and validate them
in the page; arbitrary public-number prefixes do not grant membership. Schema 3
requires those fields. Old issuance exports missing them are refused with
current-export guidance. Keep no-review basis and fee/hold/prerequisite rules.
Do not infer “already issued” or readiness from an unfamiliar status string.

**Evidence:** portable population-predicate execution, parser/identity/view
regressions and Chromium counterexamples exclude nonbuilding/unknown metadata
and completed/inactive stages while preserving accepted Building/Zoning cases.
Real PERTEM/PTRM metadata and a valid BLD no-review example still need comparison.

### 2. Assignments repeated record enrichment for workflow rows

**Evidence:** the existing query repeated address/parent lookups per task;
workstation execution exceeded its 90-second process budget. The count probe
and query also needed aligned filters, and missing completion could become N.

**Correction, v6.06:** stage distinct permit facts/addresses and selected process
parents before projecting task rows. Share the record/task predicate with the
probe, preserve NULL/blank completion as unknown, retain active not-explicitly-
complete work, and leave ambiguous parent names unknown. Tasks schema 2 records
these semantics. Only own temporary tables are written/dropped.

**Evidence:** synthetic population and staging/identity tests, disconnected
Windows PowerShell checks and full CI. SQL/process timeouts remain unchanged.
This is a query-shape correction, **not proof that the city's timeout is
resolved**. Actual execution plans, waits, indexes, population and elapsed time
must be checked locally with the DBA.

### 3. Approved tasks lacked a usable displayed owner

**Evidence:** Site Plan's explicit AssignedTo can be blank after approval;
fixed Building/Zoning review details only named the action actor. Staff
explicitly authorized using the approval actor when no assignee is reported.

**Correction, v6.07:** one configured approval-only fallback policy feeds cards,
filters, details and personal-work normalization, visibly labelled “from
approval”. Explicit assignees win; actors are not borrowed from other/reopened
instances. Missing actors stay unreported. Completion, activity, assigned dates
and readiness remain independent. Signature 3 rebaselines old observations
without fabricated changes, retaining notes, first-seen dates and acknowledgments.

**Final consistency correction, v6.09:** additional active instances in Full
details use their own labelled approval fallback. Site Plan data checks use
that same owner while preserving completion warnings; they previously read raw
AssignedTo and could contradict the normalized card. Synthetic tests cover
both inconsistencies and input immutability. Staff personal/team checks remain
deferred, independent of the automated compatibility checks.

### 4. Support details could stay loading and misidentify source/state

**Evidence:** lazy source completion refreshed the badge/model but did not
refresh support after committing the last-success state. Automatic transport
was described as report server even when returned metadata said database;
aggregate ready could hide a failed requested source.

**Correction, v6.08:** update support after the committed model/timestamp;
derive provenance from returned metadata and distinguish partial availability,
lazy loading and unopened sources. A request with no successful source evidence
is unestablished, not presumed SSRS. This does not create a source watermark or
change freshness/eligibility rules. A Chromium scenario opens support, holds a
lazy source loading, then verifies ready/database without toggling the disclosure.

## Delivery and verification evidence

| Change | Focused PR / checked head | Required CI |
|---|---|---|
| v6.05 issuance scope/stage | [#125](https://github.com/kpbunnow/permit-review-dashboard/pull/125), `2fecf8a34dc6b4e86540a2a9cd97edeb1b1b752f` | [48222979272](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48222979272) |
| v6.06 Assignments staging | [#126](https://github.com/kpbunnow/permit-review-dashboard/pull/126), `24889fb0b27125a0ef1106e685d9c9a9d36efebc` | [48295667522](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48295667522) |
| v6.07 approval ownership | [#127](https://github.com/kpbunnow/permit-review-dashboard/pull/127), `0e844fa389c47761c0279df2591bcd03be3c0971` | [48297290101](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48297290101) |
| v6.08 committed support metadata | [#128](https://github.com/kpbunnow/permit-review-dashboard/pull/128), `7c7832129a52bcf06f04bc87af7b8a9f68c6fa42` | [48298459780](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/48298459780) |

#128's parent was refreshed onto the merged #127 with identical reviewed file
content; its earlier head's successful checks were not reused as the merge gate.
The final v6.09 consistency/kit/handoff PR must likewise pass its own expected-
head checks before merge. Its PR/checks are the delivery evidence for this file.

Final verification comprises Python tests (361, 15 local platform skips),
JavaScript tests (368), committed HTML build check, source manifest, inline
syntax, pyflakes and 104 synthetic Chromium scenarios. Required CI also checks
Windows/Ubuntu Python 3.14, disconnected PowerShell binding/serialization,
locked browser dependencies and maximum-history payload/server/fragmented-stream
budgets. An initial new-browser fixture had an invalid synthetic record-number
shape; the fixture was corrected and the affected approval/readiness scenarios
rerun. Support recovery retains the established “failed at parse” wording.

The developer kit has a standalone extraction regression: all payload hashes
match, its synthetic catalog command works without a full checkout, and it
contains no dashboard installer. Staff release lists remain unchanged; the
SQL tool is still absent from the staff package. Build both packages with:

```bash
python tools/make_release.py
python tools/make_sql_verification_bundle.py
```

Verify archive integrity and that packaged runtime files match the tested
checkout before handoff. Neither builder runs a live query or publishes to a
staff share. Existing loopback/Host, stdlib, fixed-query/read-only business-data,
single-HTML, Site Plan window, source IDs and personal data boundaries remain.

## Remaining external verification

- **Assignments:** actual corrected SQL execution, performance and count/sample
  parity; no promise that all city plan/wait causes were removed.
- **Issuance:** both queues' real type/stage scope, a valid no-review BLD case,
  SA17/targeted SA09 and blocked hold/prerequisite cases.
- **LM readiness:** no suitable positive case was available; keep Blocked.
- **Accela navigation (#124):** home/previous/blank behavior remains unresolved.
  Existing classic portlets share session context; the route/module/authentication
  handshake cannot be verified offline. Preserve the intentionally compatible
  module setting; do not replace it with an unverified route or claim that a
  fresh tab fixes the session. Copy-number/manual search is the interim recovery.
  Further navigation testing was skipped by the user.
- **Approved owners/support:** targeted real-source retests on the final build.
  All My work & team staff acceptance remains deferred as requested.
- **S1/X1:** new issued fields, scope, intended/second-role access, actual linked
  query behavior, query cost/freshness and trusted transport need separate dated
  workstation/DBA evidence. Existing source access is not universal table access.

## Roadmap assessment and next session

Q1–Q6 software remains implemented; S1 is the highest long-term priority.
Immediate correctness retests precede new view work. Consolidated the guided
pass instead of appending contradictory results, removed obsolete pending LM
retest instructions, updated current schema/ownership instructions, and corrected
the old staff-checklist blanket “all pending” header while preserving historical
accepted scope and stable IDs/anchors. No production issued/inspection/history/
expiration view is added.

[NEXT_SESSION](../NEXT_SESSION.md) begins with the final version check and targeted
correction retests. [SQL_VERIFICATION_SESSION](../archive/SQL_VERIFICATION_SESSION.md) then
starts the separate developer process with an offline kit check, known-source
validation, fixed metadata discovery, source-owner meanings and scope choices.
Every step states its objective, expected evidence and stopping condition.
