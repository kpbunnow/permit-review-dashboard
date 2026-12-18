# Online Permits review for v7.03

Reviewed [main at #251](https://github.com/kpbunnow/permit-review-dashboard/commit/cd543645904a6f9c1c79fa7f2c4ebb1153597992).
The [roadmap](../ROADMAP.md#authoritative-status-register) tracks OP1, N1 and UX2.
These are findings and proposed tests. No change to queue rules or deployment
is included. The review used synthetic XML, a mock clipboard and Chromium at
1536 × 820 and 1920 × 1000. It did not query city systems or send email.

**For staff using this version** select the **Permit Ready To Issue** status
card within **Ready To Issue**. Check each permit's fees, holds, open tasks
and record number in Accela. If Active workflow is unavailable, refresh it
before working this list. A copied status alone cannot establish readiness.

## Correctness first

### 1. A blocked permit can copy as Ready

In the [first issuance scenario](../../tools/smoke/issuance.cjs), three
permits have workflow status Ready. One is clear, one has an $80 uninvoiced
fee and one owes $40. The queue says **3 Ready To Issue**. The three status
cards correctly count one each. The ready card selects only the clear permit.
The second row gives the fee reason below a **Ready** badge. **Copy list**
produces Ready, Ready, Balance due and drops the reason. Someone working
from Excel loses the warning.

[Status formatting](../../src/js/35-review-tasks.js) substitutes only Balance
due on the [issuance track](../../src/js/15-review-types.js).
[Copy list](../../src/js/81-list-copy.js) reuses that text.
Call the queue **At Permit Issuance** and reserve **Ready to issue** for
the evidence decision. Show the original workflow status in Full details.
Keep clear rows compact. Copy the decision with a short blocker category,
without private comments or contact data. Preserve saved IDs and make it
clear that No review needed is a subset of issuance.

**Pass when** both issuance queues, the status cards, details, filters,
print and copied HTML and text agree for clear, balance, fee, hold,
outstanding work, missing fields, expired data and a failed refresh.
Include a clear permit with a blank workflow status.

### 2. A failed Active workflow load bypasses queue exclusions

Start on saved view `issue` without retained data. Return HTTP 503 for
`/ssrs.xml` and live synthetic Intake and Issuance responses. All five queue
counts show an ellipsis and the page warns about Active workflow. Rows,
a positive ready card and Copy list remain available. Intake still offers
In Line For Review. In a control run with matching Building Code records,
one issuance and one intake record correctly disappear.

[Queue counts](../../src/js/80-filtering.js) wait for the companion source.
[Membership](../../src/js/15-review-types.js) treats absent exclusion flags
as clear. Issuance evidence alone cannot determine where staff should work
a permit. This is a scope problem even when its fee evidence is correct.

**Pass when** a cold failure or an incomplete companion leaves affected
queues unverified with a direct retry. Suppress actionable totals, exports
and status-specific drafts until scope is known. Keep unrelated views
usable. Test delayed load, failure, retained data and recovery with
Building Code, Zoning, Sign/Letter and Historic-only overlaps. A valid
empty report must remain distinct from a missing report.

### 3. Conflicting evidence can depend on row order

Starting from the [ready fixture](../../tests/js/issuance.test.js), repeat
the same permit, process and step with one applied hold. Passing both rows
through [the issuance parser and merge](../../src/js/59-issuance.js) gives
Ready to issue with the clear row first and Needs verification in reverse.
With different step IDs both task categories survive, while
`issuanceVerdict` reads only the first task. A negative hold count or zero
new fees with a positive new-fee amount also passes as ready. These are
synthetic contract failures. Their frequency in city data is unknown.

**Pass when** identical joins collapse, disagreement produces one
Needs verification verdict in either order, and all consumers share it.
Validate whole, nonnegative counts and contradictory amounts or task names.
Preserve the existing identity and no-review agreement checks.

### 4. Left at Intake can say New submission

Open the withdrawn record in the [Intake fixture](../../tests/fixtures/intake_report.xml).
A blank task status triggers the shared New submission fallback. The record
status is visible in the comment, but the copied row says New submission.
Needs Information also uses green completion styling for Application Incomplete.

**Pass when** New submission applies only to the Intake queue. In clean-up,
lead with the record status, for example **Withdrawn · Intake still open**.
Use **Status unknown** when missing. Preserve the underlying task status and
do not add overdue warnings for clean-up. Use a distinct waiting label and
neutral or amber styling for applicant action.

## Reconcile intake counts

[Daily counts](../../src/js/59e-intake.js) count all intake records.
The [SQL diagnostics](../../report_scripts.py) also precede cross-view
exclusions. With the five-record fixture the stored counts were 1, 3, 1.
Adding a Building Code match for the new submission changed the visible
queues to 0, 3, 1 while history remained 1, 3, 1. The historical December
11 total of 1,416 is not a target for a later refresh.

1. Clear list filters. Compare fresh sources from the same observation
   period. Check duplicate keys, skipped rows, identity conflicts and
   refresh timing before interpreting a difference.
2. For each intake bucket, reconcile distinct source records with the
   unfiltered visible count plus unique records excluded by Building Code,
   Zoning or Sign/Letter. Count overlaps once. Historic alone stays eligible.
   Explain any residual separately. Keep issuance out of this sum.
3. Label existing history **All open Intake records before exclusions**.
   If staff want the visible workload trend, start a separate series after
   both sources are current. Keep prior measurements intact.

## Checks for staff and the DBA

- Confirm which tasks block issuance. The [SQL](../../report_scripts.py)
  tests active status for other tasks and excludes any name containing
  `Inspect` or `Clos`. Check active but completed tasks and real task names
  against Accela. Verify the NEW fee and Applied Hold or Lock rules. Change
  the exclusions only with agreed examples.
- Verify how missing completion flags and multiple open Intake tasks should
  work. The query treats a missing completion flag as unfinished. Both
  Intake queries choose by status date and step. Confirm a stable process
  key for ties and show ambiguity when assignments or statuses conflict.
- Check both no-review paths with real BLD examples. Include a held permit,
  one with fees and a Historic-only record. Verify contacts and assignments
  on combined records and on permits present only in Issuance. Use the
  [release checklist](../RELEASE_ACCEPTANCE.md) and record aggregate
  outcomes only. No workstation or DBA acceptance is inferred here.

## Staff display after the corrections

Keep the compact rows, searchable list and Full details. Replace generic
Date and Days with the actual clock, such as **Filed** or **Waiting since**,
and name the fallback when the status date is missing. Add shortcuts for
**Unassigned** and **Oldest first**. Group Left at Intake by record status
and show filtered versus total counts. Make the next action visible in one
line, such as **Check uninvoiced fee · $80**, **Waiting on applicant** or
**Verify in Accela**. Update the [staff manual](../manual/manual.md#online-permits)
and screenshots with the eventual label changes.
