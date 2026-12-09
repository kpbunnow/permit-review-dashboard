# Next workstation session

Resume one item at a time. Start with **item 1** and report Pass, Fail or
Blocked, tested version and a short description. Keep record numbers, staff
names, screenshots, deep-link keys and raw database errors local.
This is a queue, not a record of completed acceptance.

## Focused correction retest

1. **Install the reviewed v6.09 package and confirm the version.** Close the
   old app, extract the staff zip and run `Install_Dashboard.bat` to update the
   existing installation. Open the existing desktop shortcut. Do not uninstall,
   delete `data/browser-profile`, switch to an unrelated browser profile or
   copy over running installed files. The installer retains personal data and
   an existing update-source choice when the package setting is blank.
   Report only that the header/support server version is 6.09.
2. **Assignments refresh.** Refresh Building Code Review, wait for each source
   to finish and inspect Other reviews. Pass: Assignments reaches ready and
   a sampled open task's current assignee/status agrees with Accela. Record
   only its duration/counts and outcome. If HTTP 504 persists, retain working
   views and bring the fixed query's plan, waits and population to the DBA;
   do not increase the timeout or treat the failure as a permissions diagnosis.
3. **Both issuance populations.** Check regular Issuance and No-review issuance.
   Nonbuilding PERTEM/PTRM records must not appear. Compare varied valid BLD
   permits, including a no-review example. A current active, unfinished Permit
   Issuance task is required. Verify the source's authoritative type metadata,
   not only its public-number prefix. Existing Building/Zoning type scope is
   retained; if the database classifies an unwanted record within that scope,
   get its actual hierarchy from the source owner before refining the query.
   No-review permits may have no Plan/Zoning tasks, or only explicitly Not
   Required reviews. Already-completed/inactive issuance must not qualify.
4. **Issuance evidence.** Recheck $0/all fees invoiced/no holds/no unfinished
   prerequisite before ready. Check balance due and uninvoiced fee exclusions.
   Seek a blocking hold and an unfinished prerequisite case; report Blocked if
   unavailable. Run the remaining [SA17/targeted SA09](STAFF_ACCEPTANCE_V5_75.md)
   population tests before promoting the no-review trial.
5. **Approval owners.** Compare an approved Site Plan subtask and completed
   Building/Zoning approvals in issuance Full details with Accela. If there
   is no reported assignee but an approval actor, show that person with
   “from approval”. Explicit assignees win. An unapproved/reopened task must
   not use a previous actor as owner. Missing actors stay unreported.
6. **Source/support consistency.** Open Support details before loading Site
   Plan, then switch sections and let the load finish. Pass: its line changes
   from loading to ready/database without closing the disclosure. Aggregate
   state reports partial when a requested source fails; unopened sources are
   not failures. Failed sources with no successful answer do not claim SSRS
   provenance. Unknown source age stays qualified.
7. **LM readiness, only with a suitable case.** Active LM parent + at least
   one child + every reported child explicitly complete should show ready to
   advance. A reopened/missing-completion child must prevent it. If no case
   exists, keep Blocked. The v6.04 parent/staff filter already passed; recheck
   only if this release changes its behavior.

## Separate SQL-source verification

After the focused retests, use the **separate developer SQL verification kit**
or a current developer checkout. Follow
[SQL_VERIFICATION_SESSION](SQL_VERIFICATION_SESSION.md), beginning at its
first item. The staff installer intentionally does not contain developer tools.
S1's issued-permit summary remains the highest long-term priority. No new
production view or city-source acceptance is implied by preparing this kit.

## Deferred or externally blocked

- **Accela navigation (#124):** still unresolved. The existing copy-number
  action supports searching in Accela manually. Do not assume an opened page
  is the selected record; compare its number before acting. The supplied
  classic-route example is not stored. The configured Enforcement module is
  intentional account compatibility, not evidence it should be changed to
  Building. A source owner/Accela administrator must confirm a supported
  session/navigation route; the city session cannot be reproduced offline.
- **All My work & team acceptance:** deferred as requested. Keep local personal
  data and note keys intact; no shared messaging service added.
- **X1 encryption/second intended account/source meanings:** need dated DBA or
  workstation evidence. Original acceptance does not establish these facts
  for new datasets.

Record new results with [ACCEPTANCE_RECORD_TEMPLATE](ACCEPTANCE_RECORD_TEMPLATE.md)
and update the roadmap's existing status, not a duplicate acceptance summary.
