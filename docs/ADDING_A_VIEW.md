# Adding a view: the minimum steps

Refactoring plan R5 (7.12). A view and its data are each declared once. The
shared code reads those declarations; it never tests a view's id. The checks
below fail if a declaration is incomplete, or if the page and the server
disagree about a source.

The worked example is the test-only synthetic view: section `sqf`, views
`sqi` and `sqib`, track `sqi`, records source `sqlissued` and per-record
source `sqlsyn_events`.
- Page side: `tests/fixtures/sql_foundation_profile.js`.
- Server side: `tests/synthetic_sql_views.py`.
- Proof: `tests/js/synthetic-view.test.js` registers, displays, tests and
  removes it. Every shipped view's members, rows and record HTML are the same
  with and without it.

## 1. The data (skip if the view reads a source that already exists)

On the server, one definition per source. Follow
[SQL_SOURCE_RECIPE.md](SQL_SOURCE_RECIPE.md) for the details.
1. A fixed `SELECT` in `report_scripts.py`.
2. An `_SQL_REPORTS` row with its `key`, timeout and namespace (for a live
   ERDBPROD query, one `_live_report(...)` call).
3. One `DATABASE_VIEWS` entry with its contract: grain, required and optional
   fields, parameters, paging, bounds and load policy.
4. A `db_*` probe in `DB_PROBES`.

The server joins all of this into one definition. To print it, run
`serve_dashboard.source_definition(id)`. It contains:
- the query, key and fields
- the answer budget (query timeout + 35 s)
- dependencies, the probe, and the acceptance status

`source_definition_problems(id)` lists anything that disagrees with itself,
and `tests/test_source_contracts.py` fails on any problem. Then regenerate
`docs/SOURCE_MANIFEST.json` with `python tools/source_manifest.py`.

On the page, add one `REPORT_SOURCES` descriptor (`57-reports.js`; a scoped
source goes in `SCOPED_SOURCES`). It holds:
- the url, `timeoutMs` and `maxBytes`
- the root matcher, the parser and the merge
- its `contract` (keys, schema, nullable fields, dependencies)

`tests/js/source-manifest.test.js` holds every page expectation to the
server's definition through `sourceAgreement`. It fails if:
- the schema or the key differs;
- the page gives up before the server's answer budget, or accepts fewer bytes
  than the server may send;
- the load policies differ (`sourceLoadPolicy`: with section, on demand,
  follows its parent, or per record);
- the matcher refuses the query's own root, or accepts another source's root.

It also fails if a server source the page should read has no page reader.

## 2. The track (skip if the view reuses one, as Sign reuses Zoning)

Add a `REVIEW_TRACKS` entry (`15-review-types.js`; the fields are listed
above it). A track whose tasks are a list on the record gives:
- `taskList(p)`
- `categorize(t)`
- `present`, the flag its merge sets on every record it owns

A list track owns only records that carry its `present` flag (7.12). Two
tracks can then read the same facts without drawing blocks on each other's
records. A track that lists things that are not reviews sets
`kind: "record"`; never invent review tasks to represent them.

## 3. The view

Add one `REVIEW_TYPES` entry. Every field belongs to one aspect in
`VIEW_FIELDS`:

| Aspect | Fields (examples) |
|---|---|
| identity | `id` (never rename a shipped one), `label`, `section` |
| eligibility | `track`, `selector`, `requires`, `excludes`, `recordPrefixes`, `recordOpen` |
| sources | `report`, `loadOnOpen`, `countsNeed`, `loadedText` |
| fields | `noun`, `startLabel`, `statusDateLabel`, `approvedLabel`, `detailLead`, `detailSkip` |
| filters | `groupFilter`, `taskTypeFilter`, `readyQueue`, `keepSavedChoices`, `keepGroupsWhileWaiting`, `hideOverdue`, `listsWithoutTask` (it must itself refuse a closed record: `recordOpen` is not asked) |
| categories | `categoryNames`, `categoryBlurbs`, `hideCategories`, `regroup` |
| sort | `sortGroup` (default: by age) |
| warnings | from the track's `ageThresholds` / `ageDefault` |
| email | `templateScope`, a `TEMPLATE_SCOPES` entry (`73-email-model.js`) |
| queue | `queueOf`, `queueLabel`, `queueMain`, `queueSelfLabel` |

`viewDeclarationProblems(view)` refuses:
- an unknown field, or one of the wrong type;
- a missing label, track, section, requires, excludes or approvedLabel;
- a name that points nowhere (track, section, report, selector, email scope,
  queue parent, `countsNeed`).

`viewDeclaration(view)` prints the whole declaration by aspect, including the
sources it reads and the warnings it inherits.

If the view needs behaviour no field gives, add a field to `VIEW_FIELDS`. Do
not test `rt === "<id>"` in another file. `tests/js/review-types.test.js`
scans `src/js` and fails on such a test. The view's own module is the only
allowed exception: Site Plan's banner in `56-land-use.js`.

## 4. Test it

1. `node --test tests/js/review-types.test.js` checks every declaration.
2. Write a parse test for the source with synthetic fixture data only (never
   a real export).
3. Add a browser scenario in its area file under `tools/smoke/`.
4. Add the view's synthetic answer to `tests/js/view-worlds.js` and run
   `tools/view_coverage.cjs` (Node, with --write). It names what is still missing: `docs/VIEW_COVERAGE.json` takes the evidence, or the reason why the view does
   not have a capability. Nothing else outside the declaration changes.
5. Run the full command list in `AGENTS.md`.

### What is checked without writing a test

Registering the view is enough for these (FND-02); [VIEW_COVERAGE.md](VIEW_COVERAGE.md)
shows the result for every view.

- **Every surface says the same.** `tools/view_coverage.cjs` compares, for every
  record the view lists: the row, its status card, the copied row, Full Details,
  the Action Center, the state kept for Changed and the Daily Briefing, the Accela
  link, and the messages offered with the values in them. A person, status, step,
  age or limit that differs is reported with its view and record. It compares; it
  never decides. What is *right* is in the hand-written decision cases.
- **Every state of the data.** The three FND-02 scenarios in
  `tools/smoke/foundation.cjs` open each view while its report is loading, failed, old, empty or
  partly here, and after it recovers. They then search, copy, save, reset and use
  the keyboard in it.

The records compared are those of the decision cases, so these situations are in
them (`tests/fixtures/*_cases.json`): a missing date (review G15, intake R06, issued
Q29, Site Plan P19), sources that disagree (issuance R23), more than one open task or
person (review S09, Site Plan P08), completed tasks (Site Plan W16),
a reopened record (Site Plan P09), a reissued or reopened permit (issuance B32,
issued L15, certificates R12), several fee lines (issuance R21, certificates F04),
no professional (issuance P01), no usable contact (contacts K10 and K13). Answers
that are partial or old are in the scenarios and in `issued-cases.test.js` (DV3). Every two records share one address.

## 5. Remove it

Delete:
- the `REVIEW_TYPES` entry, and the track if no other view uses it;
- the `REPORT_SOURCES` descriptor;
- for a database source, its `DATABASE_VIEWS` entry, `_SQL_REPORTS` row,
  query and probe.

Then regenerate the manifest. A saved filter that named the view opens the
first view (Building Code; `reviewTypeDef`).

## Track policies not yet declared

Some track-level wording and rules still check a track id in shared code:
- `35-review-tasks.js`: the intake status text (`taskStatusText`), the Staff
  name for Site Plan and issuance tasks (`taskStaff`), and the unassigned
  queue's rule for issuance (`taskMatchesQueue`);
- `36-record-facts.js`: Site Plan's clock reads its default task
  (`clockTask`);
- `65-work-center.js`: closed Site Plan records are left out
  (`calculateWorkTasks`), and an LM verification's owner is its Site Plan
  parent task's;
- `70-rendering.js`: the issuance and intake next step in Full details (`onlineAction`),
  "Unassigned" on issuance, intake and Site Plan rows (`trackRowHtml`), the
  stage and balance left off issuance, intake and certificate rows, the
  intake status colour (`statusPillHtml`), the issuance and intake words a
  search finds (`buildSearchBlob`), and the Building Code date styling
  (`trackOpenTag`);
- `75-drawer.js`: the "whose turn" wording and the issuance workflow status
  (`reviewsTableHtml`), the issuance start date (`drawerHtml`), and Site Plan's
  workflow flags (`reviewFlagsHtml`);
- `80-filtering.js`: "All records" on Site Plan (`syncFilterControls`);
- `81-list-copy.js`: the status notes for issuance, intake and certificates
  (`listCopyRow`);
- `91-history.js`: only the tracks in `HISTORY_TRACKS` have a review history.

A new track needs none of these: the synthetic track uses none. Move one into
a `REVIEW_TRACKS` field when a second track needs the same behaviour.
