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
   and downloads only `serve_dashboard.py`, `report_scripts.py`, the discovery
   tool and the built dashboard HTML from this repository. It verifies download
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
