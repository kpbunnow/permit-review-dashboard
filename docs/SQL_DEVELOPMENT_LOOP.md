# SQL development without Git or staff deployment

Extract the developer SQL kit **once** to a separate writable folder, outside
the installed dashboard. Keep Python 3.14+ and Windows PowerShell 5.1. Existing
Windows sign-in supplies database access. No Git, SQL credentials in files,
installer, administrator rights or new service is required.

The staff program keeps fixed release-controlled queries and its normal update
process. This kit tests the same repository code in an isolated candidate.
It does not expose a SQL editor or accept arbitrary SQL/table/connection text.
All commands below are manual actions on the authorized city workstation.
Automated checks use synthetic fixtures and mocked GitHub/SQL only.

## The small-change loop

1. **Prepare a revision.** Run from the extracted kit's folder:

   ```powershell
   python tools/sql_dev.py prepare --ref main
   ```

   While a fix is being reviewed, use the branch or full commit ID supplied
   with that fix instead of `main`. The kit resolves it to one immutable commit
   and downloads the fixed candidate files in `tools/sql_dev.py` (the server,
   its local modules, the discovery tool and the built dashboard). It verifies download
   blob hashes and syntax, then switches its candidate pointer atomically.
   Preparation contacts GitHub, never SQL. A failed download keeps the previous
   candidate. Preparation never replaces the kit's own `tools/sql_dev.py`; its
   report says `"kit_tool": "outdated"` when that tool differs from the prepared
   revision. Then download a fresh kit (or copy its `tools/sql_dev.py` over this
   one) before checking or previewing. GitHub access/rate limits may require retrying or downloading a
   fresh kit into a new folder and checking its bundled code; this does not
   bypass city network rules.

2. **Preflight without SQL:**

   ```powershell
   python tools/sql_dev.py check issued
   python tools/sql_dev.py check land_use_live
   ```

   The report identifies the commit, runtime version, query SHA-256, schema and
   structural problems. It catches the malformed remote-string and JOIN-after-
   WHERE errors encountered during S1, an unreplaced `/* NAME */` splice, and
   (6.28) problems in the full result SELECT: an unnamed or repeated column,
   or a column the view contract requires that the query no longer returns.
   Quoted comment markers stay literal; set-operation output names come from
   the first SELECT. `result_columns` says how many columns the result has.
   These structural checks cover the authored patterns, not every T-SQL
   grammar form. They are not a SQL Server
   compiler, permission check or proof that database columns exist. A registered
   SQL report without a DATABASE_VIEWS contract is explicitly labelled shape
   only; do not treat it as verified key/row mapping.

3. **Execute only the source under development, when ready:**

   ```powershell
   python tools/sql_dev.py check issued --live --output issued-check.json
   python tools/sql_dev.py check land_use_live --live --output site-plan-check.json
   ```

   This starts a fresh process against that candidate's fixed query, not the
   installed staff server or its caches. It returns counts, bytes, timing and
   contract/error categories, never permit rows, names, raw driver messages or
   credentials. When SQL Server rejects the query, `answer.sql_error` gives
   its error `number`, the `batch_line` it reported, the `query` constant and
   the `source_line` in `report_scripts.py` that line came from (6.28): for
   example number 207 (invalid column name) at a given line. Look the number
   up locally; the message itself is never included. `--output` writes UTF-8 JSON directly, avoiding Windows
   PowerShell redirection encoding. It overwrites only this tool's own report
   format, never an unrelated existing file. Request parameters use the source's declared typed contract:
   `--param name=value`; values are not included in the report. Query shape,
   access, data meanings, counts and staff acceptance remain distinct checks.

4. **For Site Plan mapping parity, compare both fixed sources:**

   ```powershell
   python tools/sql_dev.py compare-site-plan --live --against copy --output site-plan-compare.json
   ```

   `copy` executes both query texts against the reporting copy, reducing changes
   during the day as a confounder. `--against live` compares the copy with live
   Accela and includes freshness differences. Both execute real queries only
   because `--live` is explicit. Complete workflow keys and the correct report
   shape are required. Contact additions, spacing and task order remain
   qualified in the counts-only result. The two queries are sequential reads,
   not a transactional snapshot.

5. **Report the small result.** Return the JSON report and Pass/Fail/Blocked,
   plus a short sanitized comparison finding. The commit/query hash identifies
   the exact code, so we can fix and push a small change; repeat steps 1–3.
   Keep real rows, screenshots with identifiers and private metadata local.

## Count the open date exceptions (TRIAL-99)

```powershell
python tools/date_exceptions.py --live
```

Eight read-only counts. Each is named as it starts and is ended after 330 seconds at
most, usually far sooner. The output is counts and status names, never a permit, so all
of it can be sent back. Under them it says what each
number means:

| Question | Zero | More than zero |
|---|---|---|
| Is a failed inspection without a date hidden by a dated result? | Drop it | A line that asks staff to verify the order in Accela; first decide the queue |
| Is a certificate task reopened in place? | Drop it, but only when the history is shown to record completions and holds no unexplained status, also after a start date that Accela itself gives; otherwise "Not proven" and what to look up | Look up one permit for each status named; only a task that really was completed and opened again leads to a change |

Without `--live` it prints the same eight queries for SSMS (paste all of it) and reads nothing. Made-up
copies of both cases, with what the dashboard shows for them today, are in
`tools/make_date_exceptions.py` and `tests/js/date-exceptions.test.js`.

## Audit every query at once (6.89)

`audit` runs the checks above over **every** registered query in one report,
so a change to a shared fragment cannot quietly break a query nobody was
looking at. Offline it needs no database; CI runs the same checks
(`tests/test_sql_audit.py`), so a broken query fails the build:

```powershell
python tools/sql_dev.py audit --output audit.json
```

Besides the structural and contract checks, each query declares its row key
(`key` in `_SQL_REPORTS`), and the audit finds two tables in one FROM clause
exposing the same name (aliases compare without case: `A` and `a` clash, SQL
Server error 1011, the 6.85 Today's routes failure) and a column qualifier
that names no table or alias. `docs/SOURCE_MANIFEST.json` lists every query's
result columns and key, so a query whose output changes shows up in review.

On an authorized city PC, `--live` asks SQL Server itself:

```powershell
python tools/sql_dev.py audit --live --write-baseline baseline.json --output first.json
python tools/sql_dev.py audit --live --baseline baseline.json --output repeat.json
```

For each query, in order:

1. **Compile without running** (`compile`): the query is sent with
   `SET NOEXEC ON` inside its remote text, so SQL Server checks syntax, names
   and aliases and reads no rows. A failure gives the SQL error number and
   batch line only. `NOEXEC OFF` ends it, because the linked server's session
   is reused. A query that does not compile is not run.
2. **Run once, profiled** (`run`): separate numbers for `connect_ms` (sign-in),
   `query_ms` (SQL Server until the first rows are ready, including any staging
   tables), `read_ms` (reading every row and writing the answer), `transfer_ms`
   (PowerShell start, encoding and the hand-over), `check_ms` (the server's own
   answer checks) and `total_ms`; `rows` and `bytes`; and `columns`, each
   column's name and SQL type as SQL Server reports it.
3. **Row keys** (`duplicate_rows`): rows repeating an earlier row's key are a
   problem (the grain is wrong or a join multiplies rows). Rows lacking
   a required key field are counted as a warning. Blank optional contact
   details still take part in the comparison. A contact without a phone
   still counts toward permit coverage.
4. **Coverage** (`coverage`): a companion view (`covers` in its contract)
   against the view it fills in, from the same run: permits it lists that the
   issued summary does not (`extra`), and, where every permit must have a row
   (the inspection summary), permits with none (`missing`). The queries run
   one after another, so a permit issued between them can differ by one.

`--write-baseline` keeps each query's columns and types, rows and times (no
rows, names or values). `--baseline` compares a later run with it:

- a column removed, added or of a different type **with no change to the
  query** is a problem: Accela's tables changed underneath the dashboard;
  when the query itself changed since the baseline, the same differences are
  warnings to review, and the baseline should be written again after review;
- a query taking more than twice its baseline time and over 5 seconds more is
  a warning (`SLOWER_FACTOR`, `SLOWER_MIN_MS`);
- an unparameterized query returning under half its baseline rows is a
  warning.

Parameterized views run with today's date; `inspections` needs a permit:
`--param inspections:record=<a permit number>` (values are never in the
report). `--only issued` (repeatable) audits a single report or view.
Use the **latest developer kit** for these checks. Preparing a newer dashboard
alone leaves the kit's audit tool unchanged. Check each query's `run` and
`warnings`. A missing permit parameter skips the record-specific query.
An unknown selection, repeated parameter or invalid value stops the audit
before any SQL runs. A live audit with no attempted queries fails.

Check for `baseline_written: true` after requesting a baseline. A failed run,
missing profile or narrower selection that would drop existing queries
leaves the old file alone. Use a separate filename for a smaller selection.
Keep the baseline beside the kit on the city PC. Never commit it.

### What the answer says about each dataset (FND-04)

`states` in the report puts every registered query in one place, beside the
`version` and `commit` that were checked. Only `verified` is a live success:

| State | Meaning |
|---|---|
| `verified` | Compiled and run on SQL Server in this run, with no problem |
| `failed` | At least one problem; see the query's `problems` |
| `missing required parameters` | Not run: it needs a `--param` |
| `requires a city workstation` | Passed the offline checks only |
| `skipped` | Left out by `--only` |
| `not applicable` | Worked out by the server from another answer; it has no query |

`tools/data_contracts.py` says what kind of value each column holds and, for a
fixed list such as `FeeState`, which values the program knows. A live audit
counts the rows that hold anything else (`unexpected_values`: column and count,
never the value). That is a warning, because staff can add a status in Accela
at any time; `tests/js/data-contracts.test.js` proves that the page never takes
an unknown value for ready, paid or complete. The SQL types themselves are only
known after `--write-baseline` on a city PC.

## Capture the city baseline

Use the **6.99 or newer SQL verification kit** outside the installed dashboard.
Keep previous runs in place. Use a new folder for each version. No Git,
staff update or database credentials file is needed.

1. On the authorized Windows PC, extract the entire kit to a short, writable
   local path. Use the city network and your normal Windows account. Allow
   time for two passes over the registry. Avoid other heavy activity.
2. Double-click `City_SQL_Baseline.bat`. Choose **Y** only in the agreed
   test window. Each pass compiles and profiles each eligible read in sequence.
   Both use the same verified candidate. Do not update the kit mid-run.
3. Open the new `.sql-dev/timing-…` folder named in the window. In
   `TIMINGS.json`, check `paired`, `scope`, `excluded` and the individual query
   states. The default measures 13 queries. It skips `inspections`, which
   needs one permit. Both issued companions are included.
4. A successful pair keeps the first profile as `baseline.json` for future
   `audit --baseline` comparisons. Keep that file and both detailed audits
   local. Review **TIMINGS.json** before sharing only that summary. It has
   counts, phase timings, query hashes, ranks, version and timestamps.
5. If `paired` is false, check failures and warnings in the local audit.
   A failed pair cannot replace a previous baseline. An incomplete first
   pass stops before the repeat. Changed inputs or a date change require
   a fresh run. Do not combine different revisions, roles or workloads.

Optional commands from the extracted folder:

```powershell
python tools/city_baseline.py
python tools/city_baseline.py --live --issued-only
python tools/city_baseline.py --live --include-record
```

The first command checks the registry offline. The second measures just
`issued`, `issued_contacts` and `issued_inspections`. Use it to isolate an
Issued Permits slowdown or when an unrelated query blocks the full run.
The third measures all 14 with a local permit entered at the hidden prompt.
Use a valid issued permit you may access. Do not include it in shared notes.

For the staff experience, separately open Issued Permits and save its
aggregate Support details timings. Compare a first open with Refresh data.
An unchanged response may reuse the browser copy. The SQL audit always
performs the reads and does not measure the browser or a warm dashboard cache.
Record workstation role and time window locally. These measurements alone
do not establish permissions for a second account.

## Measure and prioritize slow reads

Use a separate, current kit on an authorized city PC. Run the two audit
commands above against one pinned revision during an agreed test window.
The first saves the baseline. The second measures a repeat. Use distinct
output names, such as `first.json` and `repeat.json`. For comparable samples,
keep the same user, inputs and day. Supply the same local inspection record
when permitted. Do not include the parameter value in shared notes.

1. Check `ok`, `baseline_written` on the first run, `performance.profiled`
   and `performance.excluded`. Check failed and timed-out reads first.
   A skipped or failed query has no comparable successful duration.
2. Compare `performance.slowest_sql` (top three by ExecuteReader time)
   with `performance.slowest_total` (end to end through validation).
   `largest_phase` shows where to start. Positive `change_ms` means slower
   than the same query's baseline. Older baselines lack some phases.
   A large read time can include server work, network transfer and XML
   writing. Transfer is residual client time including PowerShell startup.
   Do not treat these as SQL CPU time or add compile time to the staff read.
3. For each repeat offender give the DBA its query name, hash, version,
   rows, bytes and timings. Ask the DBA to compare existing plans, logical
   reads, waits, estimate errors, spills and linked-server work under the
   same inputs. Keep plans, parameters and real rows on the city network.
   Recheck keys, coverage and counts after any tuning before accepting it.
4. In the preview open **Support details**. Compare server time, browser
   waiting and parsing, render and filter p95. Browser waiting includes
   server time. Record the first and repeat values separately alongside
   the audit. Do not add overlapping durations.

| Query and hash | First / repeat SQL ms | Total ms | Rows / bytes | Dominant phase | DBA finding and retest |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |

### Incremental read decision

The issued list is a rolling population. A closure, deletion, changed task,
contact or inspection can affect a permit without changing its issue date.
The current sources expose no verified change sequence covering all of these.
Keep full reads. Before using SQL deltas require a consistent snapshot and
cursor, removed keys, joined-table changes, window exits, a reset after
cursor expiry and reconciliation against full reads. Test reopens, late
edits and closures as well as additions. A fetch timestamp cannot serve
as that cursor. No new database permissions or schema changes are needed
for the audit.

## Preview view changes without installation

After preflight and source validation:

```powershell
python tools/sql_dev.py serve --live --port 8876
```

Open `http://127.0.0.1:8876/` manually. The candidate server stays loopback-only,
uses its own folder and a different browser origin from the staff app on 8765.
It can run while the installed app is open. Its browser preferences/tracking
are separate; do not copy staff profiles or personal notes into the test origin.
Normal dashboard source loads occur when the preview is used. Stop it with
Ctrl+C before preparing a different revision. Do not modify immutable candidate
files; supply the next reviewed branch/commit through prepare.

On the first preview, choose the view being tested and Save my filters. Later
previews on the same development port restore that view; Issued-only startup
avoids unrelated task queries. Already-requested sources retain their refresh
lifecycle within that running session.

The preview is a developer tool, not a deployed version or a shared staff site.
The desktop shortcut and installed versions are untouched. A query-only change
needs no installer or HTML build; a UI source change needs the ordinary HTML
build committed to its branch, but still no staff package during development.

## Promote after validation

Once the selected query and view are correct, run required automated checks,
merge the expected head after CI clears, record targeted real-source acceptance,
and package the staff release once. SQL Server/DBA review still owns plans,
indexes, authoritative fields, role access and a least-privilege read account.
A new account is an IT/DBA decision, not a credential embedded by this kit.

**First use:** extract the kit and run `python tools/sql_dev.py check issued`.
It must report `sql_executed: false`. Then prepare the supplied revision and
run one explicit live check. No full deployment is needed between those tests.
