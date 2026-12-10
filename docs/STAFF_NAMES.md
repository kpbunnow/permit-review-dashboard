# Staff names: one name per person (6.34)

## The problem (staff report on 6.33, 2026-12-10)

One person showed up as several reviewer pills ("Katie", "Katie Mooney",
"Katherine Mooney"). The Staff column could show one spelling while the
filter offered another ("Jordan" on a row, "Jordan Poole" in the filter), so
choosing a name did not find every row that showed that person.

## Why: Accela has no single spelling of a person

The dashboard reads people from several sources, and each one writes them
differently. None of them gives a staff ID the page could key on.

| Source | Field | What it holds |
|---|---|---|
| Active workflow report | `PlanReview_ACTION_BY_NAME_FML`, `ZoningReview_…` | the first name and middle initial only: "Jordan", "Christina M" |
| Live task list (`TASKS_SQL`) | `AssignedTo` (ASGN_F/M/LNAME), `ActionBy` (GA_F/M/LNAME) | full names typed onto each task, sometimes with a middle initial, sometimes a nickname |
| Historic (`HISTORIC_SQL`) | GA_F/M/LNAME | full names |
| Site Plan, issuance | AssignedTo / ActionBy | as their reports give them |
| Review history (Metrics) | ActionBy | full names |

Before 6.34 each spelling was a separate person. `REVIEWER_ALIASES`
("Christina M" → "Chrissy") renamed the report's partial names only, which
added another spelling, and 6.33 merged a first name into a full name in the
filter list only, not in the Staff column.

## The fix: `src/js/33-staff-names.js`

`combineStaffNames` runs once per load, on the combined records, before
anything reads a name. It collects every spelling, decides which spellings
are one person, and rewrites each name field to that person's single display
name. The Staff column, Full details, the reviewer filter, queues, My work,
Metrics (including review history) and search all read the rewritten fields,
so a name on screen is always a name that filters. The rules are deliberately
conservative, because merging two different people is worse than leaving one
extra pill:

1. **Full names** are one person when the last names match, the first names
   are compatible (equal; one is the start of the other with at least 3
   letters, such as Steve/Steven; or a common nickname, such as
   Katie/Katherine or Mike/Michael) and any middle initials agree. A spelling
   joins a person only if it is compatible with every spelling already there,
   so "Chris X" can never link "Christina X" to "Christopher X".
2. **A partial name** (first name, or first name and initial) becomes the one
   person it fits.
3. **When several people fit** ("Katie" could be Katie J Bannon or Katie
   Mooney), the same task settles it. The report's last actor and the live
   list's last actor on the same task are the same action. If at least three
   quarters of that evidence points to one person, the partial name means that
   person everywhere. Otherwise it stays as written, because two people may
   really share it, and it is resolved only on tasks whose own evidence names
   the person.
4. **The display name** is the full spelling Accela uses most often (on a
   tie, the longer, then alphabetical). `CONFIG.STAFF_DISPLAY_NAMES` can set
   it instead, using any of the person's spellings as the key:
   `{"Katherine Mooney": "Katie Mooney"}`.

A saved filter, a saved "my name" (My review queue) or a My work choice saved
under an older spelling selects the same person.

## Follow-up: key people by Accela user ID

Name matching is a best effort. The lasting fix is a user ID on each task, if
Accela's tables carry one (`G6ACTION` has `GA_USERID` for inspectors). Run
this metadata-only discovery from the developer kit on a city PC. It prints
column names and types, never rows:

```powershell
python tools/sql_discovery.py columns dbo GPROCESS --live --linked
python tools/sql_discovery.py search STAFF --live --linked
python tools/sql_discovery.py search USER --live --linked
```

If `GPROCESS` has user IDs for the assignee and the actor, `TASKS_SQL` can
return them, and the page can group by ID. The rules above would then apply
only to the active workflow report's partial names.

## Assignment and action roles (6.41 correction)

An assignee and the last actor on a task may be different people. An ambiguous first name must never be resolved using the other role as a hint. The report actor and live-task actor may provide same-action evidence; assignment/actor pairs may not. Synthetic regressions cover workflow, Site Plan and Issuance roles in both directions.
