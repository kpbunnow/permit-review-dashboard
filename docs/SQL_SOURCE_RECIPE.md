# Adding a SQL data source (roadmap Q1–Q6)

How to add a dataset that the dashboard reads straight from the database,
with no SSRS report. This is the contributor recipe that Q1–Q6 call for. The
worked examples are the test-only synthetic views in
`tests/synthetic_sql_views.py` (`sqlsyn_issued`, a parameterized list, and
`sqlsyn_events`, a per-permit detail paged by sequence). They name no real
table, and nothing in them ships.

The approach is registration, not new plumbing: generic routing, caches,
answer checks, parameter handling, paging and provenance headers already
exist. A new source adds facts. It must not add `if (id === ...)` branches.

## Who owns each fact

| Fact | Owner (the one place it is written) | Mirrored to / checked by |
|---|---|---|
| Query text | `report_scripts.py` (a fixed constant; never read from a file) | `tests/test_report_scripts.py` |
| Execution and XML shape: timeout, namespace, report Name, tablix, column prefix, NULL handling, linked server, staff advice | `_SQL_REPORTS` in `serve_dashboard.py` | answer root and namespace check (`_database_answer_problem`) |
| Contract: role, load, grain, scope, row key (`required`), optional columns, schema, freshness, parameters, paging, payload budget, probe, acceptance, deprecation | `DATABASE_VIEWS` (shipped) or `register_database_view` (tests); checked against `SOURCE_CONTRACT` | `source_contract_problems` at import; `docs/SOURCE_MANIFEST.json` |
| Facts both sides need: path, schema, grain, scope, keys, parameters, bound names, paging, namespace | generated into `docs/SOURCE_MANIFEST.json` by `python tools/source_manifest.py` | `tests/test_source_contracts.py` (manifest current); `tests/js/source-manifest.test.js` (page agrees) |
| Live check on a city PC | `DB_PROBES` in `report_scripts.py` (one number, no rows) | `--diagnose --database` |
| How the page parses, merges and labels it | the page's `REPORT_SOURCES` descriptor (`src/js/57-reports.js`) or an on-demand loader | `tests/js/source-contracts.test.js` |
| Meaning accepted by staff | the acceptance item named in `acceptance` | `docs/RELEASE_ACCEPTANCE.md` |

## Fast iteration without staff packaging

Use the [no-Git developer kit](SQL_DEVELOPMENT_LOOP.md) to fetch a pinned
candidate, preflight and validate one source, return a counts/hash report and
preview on a separate loopback port. Do not rebuild/install the staff app for
each query-only edit. This does not replace schema/role verification or turn
the production endpoint into a configurable SQL runner.

## Steps

The whole path for a new view, of which this is the data part, is
[ADDING_A_VIEW.md](ADDING_A_VIEW.md) (7.12). After the steps below,
`serve_dashboard.source_definition(id)` prints the source's single definition,
and `tests/js/source-manifest.test.js` checks the page's descriptor against it
(`sourceAgreement`: schema, key, time limit, size limit, load policy, root).

1. **Intake.** Fill in `docs/SQL_SOURCE_INTAKE_TEMPLATE.md` with the DBA or the
   source owner. Discovery runs on an authorized city PC with
   `tools/sql_discovery.py` (roadmap Q3); real rows never enter the
   repository.
2. **Query** (`report_scripts.py`). Use SELECT only, plus the query's own `#temp`
   tables. Return the columns the page reads, with the row key on every row.
   - **Write the SQL the server runs** (6.28, DEV2). A linked-server query is
     `NAME = remote_batch(r"""...""")` and its count probe is
     `remote_count(CANDIDATE_FROM_SQL)`: quotes, comments and apostrophes are
     written normally and the doubling for `N'...'` is generated. Never write
     `DECLARE @q` or `EXEC ('...')` by hand (a test refuses it). Share one
     plain `..._CANDIDATE_FROM_SQL` predicate between the query (spliced in
     with `.replace("/* NAME */", ...)`) and its probe.
   - **Preflight:** `python tools/sql_dev.py check <view>` checks the quoting,
     JOIN/APPLY order, unreplaced `/* NAME */` placeholders and the full result
     SELECT: every column named, none repeated, and every contract column
     (`required` and `columns`) present. It is not a SQL Server compiler;
     schema errors still surface only on a live run, as below.
   - **Order:** if the view is paged, sort by the paging keys and return at
     most `limit + 1` rows. The extra row only proves that a next page exists;
     the server removes it. The request's logical `limit` stays the displayed
     page size; `ViewRequest.bound()` binds **limit + 1** to SQL. Write
     `TOP (@p_limit)` / remote `TOP (?)`, without adding one again in SQL or
     in a fixture executor. The maximum overflow row must fit `max_rows`.
     Ordering keys must be immutable, unique and non-null. These are live
     keyset pages, not a transaction snapshot; changes between pages can
     change coverage. Do not advertise an exact stable total.
   - **Request values:** bind them; never paste them into the query text.
     - A local query uses `@p_<name>`.
     - A linked-server query keeps `?` markers in its remote text and ends
       with `EXEC (@q, @p_a, @p_b, ...) AT ERDBPROD;`: write
       `remote_batch(sql, params=("@p_a", "@p_b"))`. Pass one argument per
       marker, in marker order. A value used twice is passed twice.
   - **Text search:** a `text` value is literal. Compare it with `CHARINDEX`,
     not as a `LIKE` pattern.
   - **Sort order:** declare an `enum` parameter whose values select fixed
     `ORDER BY` branches in the query. A request never names a column.
3. **Execution** (`_SQL_REPORTS`): add an entry with the query and timeout
   constant names, `ns` / `name` / `tablix`, and `linked` if the query runs
   through a linked server. Also give the label and advice shown to staff,
   and (6.89) its `key`: the result columns that identify one row of its
   grain, the same as the page descriptor's `contract.keys`. A companion's
   contract adds `covers` (the view it fills in, and whether every record
   there must have a row). `tests/test_sql_audit.py` and
   `python tools/sql_dev.py audit` check it; regenerate the manifest.
   A query read live through ERDBPROD whose answer is named like its own
   report is one `_live_report(...)` call; `_live_only(subject)` writes the
   usual staff advice.
4. **Contract** (one `DATABASE_VIEWS` entry; tests use
   `register_database_view`). Every field is checked by `SOURCE_CONTRACT`:
   - `role`: `records` (adds records to a list), `enrichment`, `history` or
     `detail` (one record or one scope).
   - `load`: `with section`, `on demand` or `per record`.
   - `grain` and `scope`: sentences saying what one row is and what an answer
     covers. Say what an empty answer can and cannot mean.
   - `required` (the row key) and `columns` (optional columns).
   - `need_rows`: is an empty answer an error?
   - `schema` and `freshness`.
   - `params`: each parameter has a `name`, a `type` (`record`, `text`,
     `enum`, `date`, `int` or `cursor`), whether it is `required`, and its
     `default`, `max_len`, `values` and `min` / `max`.
     - A missing optional parameter takes its default, or binds SQL NULL when
       there is none.
     - An empty value is refused.
     - Dates are calendar dates (`YYYY-MM-DD`) with no time zone.
   - `paging`: `{"keys": (...), "cursor": name, "limit": name}`. These are
     keyset positions that the server issues and binds to the list they came
     from. Cursor positions are authenticated with a process-local secret;
     restarting the server invalidates old cursors. Reload the first page,
     rather than persisting cursors across sessions. Generated positions must
     fit 512 characters; use compact keys.
   - `payload`: all three positive integer fields `max_rows`, `max_bytes`
     (UTF-8 XML, including scope/schema/cursor metadata), `max_value_chars`
     (UTF-16 units). Required for parameterized views; booleans are invalid.
     Parameter text sizes also count UTF-16 units, matching SqlClient/JavaScript.
   - `probe`, `acceptance` and `deprecated`.

   An incomplete contract stops the server at start and fails the tests.
5. **Probe** (`DB_PROBES`): add a count-only check named in `probe`.
6. **Values and manifest:** give every column a kind in
   `tools/data_contracts.py` (the audit names one that has none), then run
   `python tools/source_manifest.py` and commit
   `docs/SOURCE_MANIFEST.json`.
7. **Page:** add a `REPORT_SOURCES` descriptor with the URL, matcher, parser,
   merge adapter and a contract whose schema, grain and scope equal the
   manifest's.
   - For a `records` source, follow the F6 recipe in
     `docs/FOUNDATION_READINESS.md`: a `kind: "record"` track and a selector.
     Never invent review tasks.
   - For a `detail` source, declare a `DETAIL_SECTIONS` entry with `source`
     and `params(p)`. Register its `SCOPED_SOURCES` descriptor too: mirror
     `maxRows`, `maxBytes`, `maxValueChars`, `required` keys, schema and params.
     Where rows repeat a requested identifier, declare `scopeColumns`, e.g.
     `{record: "RecordID"}`, so the row itself must match the echoed scope.
     It loads lazily, scoped to that record (Q4/Q5), and
     never merges into the list.
8. **Fixtures and tests:**
   - Synthetic XML under `tests/fixtures/` (obviously fake values).
   - A parse test.
   - A Python test through the real handler with subprocess faked. Copy
     `tests/synthetic_sql_views.py`.
   - A browser scenario in `tools/browser_smoke.cjs` if the page shows it.
9. **City PC:** run `python serve_dashboard.py --diagnose --database` for the
   probe, then `python tools/sql_discovery.py validate --live <id>`. This
   reports counts, bytes, timing and missing columns, never rows. Record the
   result for the acceptance item.

## Discovery and validation on a city PC (roadmap Q3)

`tools/sql_discovery.py` is a development tool. It is never shipped, and
staff never see it. It runs fixed `INFORMATION_SCHEMA` queries with your
Windows sign-in through the dashboard's own PowerShell bridge. Its filters
are bound as typed parameters. Add `--linked` to run on ERDBPROD.

```bash
python tools/sql_discovery.py search INSPECT --live --linked
```

```bash
python tools/sql_discovery.py dictionary dbo SOME_TABLE --live --linked > my-intake-notes.md
```

```bash
python tools/sql_discovery.py validate tasks --live
```

```bash
python tools/sql_discovery.py validate some_view --live --param record=BLD-2026-00001
```

What its output does and does not tell you:

- **Rows:** the output is metadata, counts, bytes and timing only. It never
  prints rows.
- **Failures:** a failure is reported as a category ("no permission",
  "timed out", ...). It never shows the driver's message, a login, a host or
  a path.
- **What a catalog shows:** a catalog lists only what your account may see.
  A missing table may only mean no permission. Seeing a table does not prove
  you may read its rows.
- **The dictionary:** every meaning starts as **Unknown**. Fill it in only
  after the source owner verifies it, in the intake template. Keep any real
  examples in the approved local location, never in the repository.
- **Tests:** they use `--fixture tests/fixtures/sql_metadata.json`
  (synthetic). `validate --answer FILE` checks an exported answer against its
  view's contract without a database. A scoped export must retain its own
  `DashboardScope` and `DashboardSchema`; validation never labels an unscoped
  file with the requested scope. Files exceeding the budget are refused before
  full loading. Missing/incompatible schema is refused.

## What the server guarantees for every registered view

- **Paths:** only registered ids have a path. Any other `/db/` path is 404,
  and the page can never name a query.
- **Parameters:**
  - Each one is checked before PowerShell starts: unknown, duplicate, empty,
    malformed, too long, wrong type, out of range, or a forged or foreign
    cursor gets 400.
  - The refusal names the parameter, never its value.
  - A view without parameters refuses any query string.
- **Binding:** each value reaches SQL Server as a typed `SqlParameter`
  (explicit `SqlDbType` and length; `Add-DashboardParams` in
  `PS_SQL_SCRIPT`). On a linked server, `EXEC (...) AT` carries the bound
  values. `binding_problems` refuses a query that joins `@p_` values to SQL
  text, uses other dynamic SQL, or passes the wrong markers or arguments.
- **Privacy:** request values never reach the log (the query string is
  logged as `?[parameters]`). Parameterized driver/exception failures are reduced to actionable
  categories; neither raw driver messages nor private values are logged.
- **Caching:**
  - Every distinct request (its canonical scope, defaults included) has its
    own single-flight cache.
  - The same scope shares one query and one copy.
  - Scoped caches are bounded by entries and by bytes, including failure
    paths. An active query cannot be evicted and duplicated; new scopes get
    a retryable 503 when every slot is busy. A single oversized answer is
    served uncached rather than retained over budget.
    Per-answer budgets and active-request limits bound working copies too.
- **Scoped answers:** each answer carries `DashboardScope` and the
  `X-Dashboard-Scope` header, plus `DashboardSchema` in XML so file copies
  retain their format version. A paged answer also carries
  `DashboardNextCursor` and `X-Dashboard-Next-Cursor`.
- **Answer checks:** every answer is checked for its own root, namespace,
  row key and payload budget before it is cached.

## On the page: scoped requests (roadmap Q4/Q5)

`src/js/92-scoped-sources.js` is the page's side of a parameterized view.

- **Registration:** a source is registered in `SCOPED_SOURCES` with its url,
  namespace, report name, schema, the server's parameters (mirrored), its
  cursor parameter, `pageLimit` parameter for a paged source, `required` row keys and positive `maxBytes`, `maxRows`
  and `maxValueChars`. Add `scopeColumns` when rows carry a scoped identifier;
  mirror these facts in source-specific server/client drift tests.
- **Canonical request:** the page builds the same canonical request the
  server does: declared order, defaults included, the same normalizing and
  encoding. It refuses any answer whose `DashboardScope` is not exactly that
  request.
- **Cache:** each distinct request has its own cache entry. Identical
  requests share one fetch. The page cache is bounded to 40 answers, 8 MB in
  total, with a 5-minute lifetime (`SCOPED_CACHE`). Detail chains retain keys,
  not hidden references to evicted row objects, and chain metadata is bounded.
  Show more stops before exceeding a chain's page budget; a sequence with an
  evicted/expired page requires explicit retry from page one. A repeated next
  cursor is an error. Retry restarts at page one when the server refuses an
  old cursor (for example after restarting). Limits are reported as partial coverage, never All.
- **Errors and late answers:** an error or a late answer stays in its own
  request's slot. A failed record B request never shows record A's rows.
  Importing a file supersedes an older in-flight fetch for that same scope.
- **Downloaded answers:** a downloaded answer can fill only the request
  named in its own `DashboardScope`. One without a scope is refused, and a
  file name proves nothing. File and network answers must carry the exact
  supported XML schema and fit byte/row/value/key checks. Mixed file/server
  pages remain qualified as including a downloaded copy.
- **Detail sections:** a `DETAIL_SECTIONS` entry with `source` and
  `params(p)` loads lazily when Full details opens, inline or in the window.
  - It draws `html(p, view)` with every row loaded so far.
  - The page adds honest coverage: "All N rows", or "Showing the first N;
    more exist (total not known)" with **Show more**.
  - It also adds the fetch time and live/copy class, and an error with
    **Try again**.
  - Its rows never merge into the list, its counts or its membership. Build
    typed subjects on a holder object, not on the record (see the profile's
    `eventSubjects`).
- **List sources:** a list source with parameters (`role: "records"`) uses
  one explicit, declared scope (its URL) and refuses an answer of any other
  scope. It says what it covers in `contract.scope` and `bounds`.
  - Search, filters and counts cover exactly that loaded list.
  - A paged or partial list must not be presented as the whole workload.

## Proof and handoff (roadmap Q6)

- **Software proof:** the synthetic views `sqlsyn_issued` and
  `sqlsyn_events` go through the whole path:
  - the HTTP request and its parameter checks;
  - the bound payload and the scoped server cache;
  - the scoped XML answer;
  - the page adapter, two views sharing one source, and the lazy, paged
    per-permit details.

  This runs in `tools/browser_smoke.cjs` ("Q6: SQL foundation end to end")
  against the real handler, started by `tools/sql_foundation_demo.py`. The
  Windows CI job binds parameters in real Windows PowerShell 5.1. A filled-in
  intake example is `docs/SQL_SOURCE_INTAKE_EXAMPLE.md`.
- **Budgets declared for the synthetic views:**
  - Server: 500 rows, 256 KB and 400 characters per value, per answer.
    Scoped server caches are bounded to 64 requests and 64 MB.
  - Page: 40 answers and 8 MB.
  - A real source sets its own budgets from measured volumes. Do not copy the
    review-history cap.
- **Still to check on a city PC before any real source is enabled:**
  1. The source intake is completed with the source owner. Meanings, keys,
     grain, freshness and access are verified.
  2. `tools/sql_discovery.py` runs locally: dictionary, then
     `validate --live` for counts, bytes and timing.
  3. A parameterized query runs through `EXEC (...) AT ERDBPROD` with the
     intended account, and gives the same rows as Accela for a sample of
     permits.
  4. The query plan and timing are reviewed with the DBA. Budgets are set
     from real volumes.
  5. Staff acceptance of the view's meaning is recorded with
     `ACCEPTANCE_RECORD_TEMPLATE.md`. Only then is a view registered in the
     product.

## Never

- **Query text:** never read a query, server, database, table, column or sort
  expression from a request, a file or settings.
- **Credentials:** never put credentials in a connection string.
- **Report data:** never commit report data or `.rdl` files.
- **Shipping:** never ship a `test_only` view (the manifest and a test refuse
  one).
- **Inspections:** never infer a required inspection from an empty result.
  Required, scheduled, attempted and completed are different facts.
