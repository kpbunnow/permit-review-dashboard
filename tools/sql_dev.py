"""No-Git SQL development kit: prepare a pinned candidate, check, or preview.

Only prepare contacts GitHub. Check is offline unless --live is explicit.
Candidates are isolated from the installed app; query text is never supplied
by a request/file/CLI argument. The worker uses the candidate's fixed registry.
"""

import argparse
import ast
import base64
import hashlib
import importlib
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
REPO = "kpbunnow/permit-review-dashboard"
FILES = ("serve_dashboard.py", "report_scripts.py", "report_powershell.py", "source_requests.py", "sql_workers.py", "report_cache.py", "arrival_calibration.py", "diagnostics.py", "source_fallback.py", "source_registry.py", "site_plan_approvals.py", "location_match.py", "email_drafts.py", "project_email_links.py",
         "arrival_engine.py", "arrival_model.py", "arrival_service.py", "arrival_actuals.py", "arrival_admin.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_progress.py", "arrival_accuracy.py", "arrival_review.py", "tools/sql_discovery.py", "tools/data_contracts.py", "Permit_Review_Dashboard.html")
SHA = re.compile(r"[0-9a-f]{40}\Z")
MAX_FILE = 2 * 1024 * 1024


class DevError(Exception):
    """Only sanitized, actionable messages may escape to the report."""


def github_json(path):
    request = urllib.request.Request("https://api.github.com/repos/" + REPO + "/" + path,
                                     headers={"Accept": "application/vnd.github+json", "User-Agent": "permit-dashboard-sql-dev"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if urllib.parse.urlsplit(response.geturl()).hostname != "api.github.com":
                raise DevError("GitHub response used an unexpected host")
            data = response.read(3 * MAX_FILE + 1)
        if len(data) > 3 * MAX_FILE:
            raise DevError("GitHub response exceeded the developer kit limit")
        return json.loads(data)
    except urllib.error.HTTPError as exc:
        raise DevError("GitHub request failed (%d); check revision/access or retry after the rate limit" % exc.code) from None
    except (OSError, ValueError):
        raise DevError("GitHub is unavailable or returned an invalid answer; current candidate was kept") from None


def verify(folder):
    try:
        manifest = json.loads((folder / "CONTENTS.json").read_text(encoding="utf-8"))
        for name in FILES:
            data = (folder / name).read_bytes()
            if len(data) > MAX_FILE or hashlib.sha256(data).hexdigest() != manifest["files"][name]:
                raise DevError("Candidate file changed; prepare a clean reviewed revision before testing")
    except (OSError, ValueError, KeyError, TypeError):
        raise DevError("Candidate is incomplete; prepare a reviewed revision again") from None
    return manifest


def kit_tool_status(commit, tool=None):
    """Whether this kit's own tools/sql_dev.py matches the prepared revision.

    prepare downloads the pinned candidate files, never this tool: replacing
    the running tool from a download is not done. On the city PC (2026-12-09)
    a fix to this tool (the preview port, #141) did not reach an extracted kit
    until a new kit was sent, with no sign anything was out of date. Compare
    git blob IDs and say what to do; never fail prepare over it."""
    try:
        answer = github_json("contents/tools/sql_dev.py?ref=" + commit)
        data = Path(tool or __file__).read_bytes()
        mine = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
        remote = answer.get("sha", "")
        if not SHA.fullmatch(remote):
            return {"kit_tool": "unknown"}
    except (DevError, OSError, AttributeError):
        return {"kit_tool": "unknown"}
    if remote == mine:
        return {"kit_tool": "current"}
    return {"kit_tool": "outdated",
            "kit_tool_note": "This kit's tools/sql_dev.py differs from the prepared revision. "
                             "Download a fresh developer kit (or copy its tools/sql_dev.py over this one) "
                             "before check or serve."}


def prepare(ref="main", root=ROOT):
    if (root / "current.txt").exists() or (root / "versions").exists():
        raise DevError("Extract the developer kit outside the installed dashboard")
    if not re.fullmatch(r"[A-Za-z0-9_./-]{1,180}", ref) or ".." in ref:
        raise DevError("Use a repository branch, tag or full commit ID")
    commit = github_json("commits/" + urllib.parse.quote(ref, safe="")).get("sha", "")
    if not SHA.fullmatch(commit):
        raise DevError("GitHub did not resolve a full commit ID")
    cache = root / ".sql-dev"
    cache.mkdir(exist_ok=True)
    target = cache / commit
    if target.is_symlink():
        raise DevError("Candidate folder must not be a link")
    if not target.exists():
        with tempfile.TemporaryDirectory(prefix="staging-", dir=cache) as temp:
            staged = Path(temp)
            hashes = {}
            for name in FILES:
                answer = github_json("contents/" + name + "?ref=" + commit)
                encoded = answer
                # GitHub Contents omits base64 above 1 MB; use the pinned blob
                # ID for a growing single-file dashboard, within our own cap.
                if answer.get("encoding") == "none" and SHA.fullmatch(answer.get("sha", "")):
                    encoded = github_json("git/blobs/" + answer["sha"])
                try:
                    if answer.get("path") != name or encoded.get("encoding") != "base64":
                        raise ValueError()
                    data = base64.b64decode("".join(encoded["content"].split()), validate=True)
                    blob = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
                    if len(data) > MAX_FILE or blob != answer["sha"] or blob != encoded["sha"]:
                        raise ValueError()
                    if name.endswith(".py"):
                        compile(data, name, "exec")  # Syntax only: no import or SQL execution.
                except (ValueError, KeyError, TypeError, SyntaxError):
                    raise DevError("Candidate failed download hash or Python syntax checks; current candidate was kept") from None
                dest = staged / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
                hashes[name] = hashlib.sha256(data).hexdigest()
            (staged / "CONTENTS.json").write_text(json.dumps({"commit": commit, "files": hashes}), encoding="utf-8")
            os.replace(staged, target)
            # TemporaryDirectory's exit sees a missing staging path and leaves target alone.
    if verify(target).get("commit") != commit:
        raise DevError("Candidate revision metadata changed; prepare a clean candidate")
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=cache, delete=False) as out:
        json.dump({"commit": commit}, out)
        pointer = out.name
    os.replace(pointer, cache / "current.json")
    result = {"ok": True, "commit": commit, "files": len(FILES), "sql_executed": False}
    result.update(kit_tool_status(commit))
    return result


def current(root=ROOT):
    pointer = root / ".sql-dev" / "current.json"
    if not pointer.exists():
        # The freshly extracted kit itself is also a usable, hashed candidate.
        if (root / "CONTENTS.json").is_file():
            verify(root)
        return root, "bundled"
    try:
        commit = json.loads(pointer.read_text(encoding="utf-8"))["commit"]
        if not isinstance(commit, str) or not SHA.fullmatch(commit):
            raise ValueError()
        folder = root / ".sql-dev" / commit
        if folder.is_symlink():
            raise ValueError()
        manifest = verify(folder)
        if manifest.get("commit") != commit:
            raise ValueError()
    except (OSError, ValueError, KeyError, TypeError):
        raise DevError("Current candidate is invalid; prepare a reviewed revision again") from None
    return folder, commit


def remote_body(sql):
    """(text SQL Server runs, quoting ok). A linked-server batch
    (DECLARE @q ... = N'...'; EXEC (@q) AT <link>) is unquoted to the text the
    remote server runs; any other query is returned as it is."""
    match = re.search(r"DECLARE\s+@q\b[^=]*=\s*N'", sql, re.I)
    if not match:
        return sql, True
    i, chars = match.end(), []
    while i < len(sql):
        if sql[i:i + 2] == "''":
            chars.append("'"); i += 2
        elif sql[i] == "'":
            break
        else:
            chars.append(sql[i]); i += 1
    ok = i < len(sql) and re.fullmatch(r"\s*;\s*EXEC\s*\(@q[^;]*\)(?:\s+AT\s+\w+)?\s*;?\s*", sql[i + 1:], re.I)
    return "".join(chars), bool(ok)


_SQL_TRIVIA = re.compile(r"'(?:''|[^'])*'|--[^\n]*|/\*.*?\*/", re.S)


def _blank(text):
    """Comments removed and string literals emptied, so keywords and
    brackets are only the query's own."""
    # Scan comments and literals together: -- or /* inside a quoted value
    # is text, not a comment that can swallow the rest of a result SELECT.
    return _SQL_TRIVIA.sub(lambda m: "''" if m.group(0).startswith("'") else " ", text)


def sql_problems(sql):
    """Structural checks, not a SQL Server compiler or proof of schema access."""
    errors = []
    text, ok = remote_body(sql)
    if not ok:
        errors.append("remote batch quote/EXEC structure is invalid")
    if any(re.fullmatch(r"/\*\s*[A-Z][A-Z_]+\s*\*/", m.group(0)) for m in _SQL_TRIVIA.finditer(text)):
        errors.append("a /* NAME */ splice placeholder was not replaced")
    closed = [False]
    for token in re.findall(r"\(|\)|;|[A-Za-z_]+", _blank(text)):
        upper = token.upper()
        if token == "(":
            closed.append(False)
        elif token == ")" and len(closed) > 1:
            closed.pop()
        elif upper == "SELECT" or token == ";":
            closed[-1] = False
        elif upper in ("WHERE", "GROUP", "ORDER", "HAVING"):
            closed[-1] = True
        elif upper in ("JOIN", "APPLY") and closed[-1]:
            errors.append("JOIN/APPLY follows WHERE or a later clause")
    errors.extend(alias_problems(_blank(text)))
    return sorted(set(errors))


# ---- Table names and aliases (6.89) -----------------------------------------
# What SQL Server checks when it compiles a query, read from its text: two
# tables in one FROM clause exposing the same name (aliases compare without
# case, so "A" and "a" clash: error 1011, the 6.85 Today's routes failure on
# the city PC), and a column qualifier naming no table or alias at all. A
# structural reading, not the compiler; audit --live asks SQL Server itself.

_TOKEN = re.compile(r"\[[^\]]*\]|#{1,2}\w+|@{1,2}\w+|[A-Za-z_][\w$]*|\d+(?:\.\d+)?|\.|\(|\)|,|;|\S")
_RESERVED = frozenset("""SELECT FROM WHERE JOIN INNER LEFT RIGHT FULL OUTER CROSS APPLY ON AS AND OR NOT
GROUP BY ORDER HAVING UNION ALL INTERSECT EXCEPT WITH INTO TOP DISTINCT CASE WHEN THEN ELSE END IS NULL
IN EXISTS OPTION PIVOT UNPIVOT DECLARE SET EXEC EXECUTE OVER PARTITION VALUES BETWEEN LIKE TABLESAMPLE
NOLOCK READUNCOMMITTED HOLDLOCK""".split())
_CLAUSE_END = frozenset("WHERE GROUP ORDER HAVING UNION INTERSECT EXCEPT SELECT OPTION ON".split())


def _name(tok):
    return tok[1:-1] if tok.startswith("[") else tok


def _ident(tok):
    return bool(tok) and (tok.startswith("[") or tok.startswith("#") or re.match(r"[A-Za-z_]", tok) is not None)


def table_scopes(text):
    """(scopes, exposed, qualifiers): for every FROM clause, the table names and
    aliases it exposes; every exposed name; every column qualifier used."""
    toks = _TOKEN.findall(text)
    scopes, exposed, quals, object_parts = [], set(), [], set()
    stack = [{"names": [], "from": False, "kind": None}]
    expect = False
    i = 0
    n = len(toks)

    def alias_after(j):
        if j < n and toks[j].upper() == "AS":
            j += 1
            return (_name(toks[j]), j + 1) if j < n and _ident(toks[j]) else (None, j)
        if j < n and _ident(toks[j]) and toks[j].upper() not in _RESERVED and not toks[j].startswith("#"):
            return _name(toks[j]), j + 1
        return None, j

    def register(name):
        frame = stack[-1]
        frame["names"].append(name)
        exposed.add(name.upper())

    while i < n:
        tok = toks[i]
        up = tok.upper()
        frame = stack[-1]
        if tok == "(":
            stack.append({"names": [], "from": False, "kind": "table" if expect else None})
            expect = False
            i += 1
            continue
        if tok == ")":
            done = stack.pop() if len(stack) > 1 else stack[0]
            if done["names"]:
                scopes.append(done["names"])
            i += 1
            if done["kind"] == "table":
                alias, i = alias_after(i)
                if alias:
                    register(alias)
            continue
        if up == "WITH" and i + 2 < n and _ident(toks[i + 1]) and toks[i + 2].upper() == "AS":
            exposed.add(_name(toks[i + 1]).upper())
        if up == "SELECT" or tok == ";":
            if frame["names"]:
                scopes.append(frame["names"])
            frame["names"], frame["from"] = [], False
            expect = False
        elif up in ("FROM", "JOIN", "APPLY"):
            frame["from"] = True
            expect = True
        elif tok == "," and frame["from"]:
            expect = True
        elif up in _CLAUSE_END:
            frame["from"] = False
            expect = False
        elif expect and _ident(tok):
            parts, j = [_name(tok)], i + 1
            while j + 1 < n and toks[j] == "." and _ident(toks[j + 1]):
                parts.append(_name(toks[j + 1]))
                j += 2
            for k in range(i, j):
                object_parts.add(k)
            expect = False
            if j < n and toks[j] == "(":
                # A table-valued function: its alias follows the arguments.
                stack.append({"names": [], "from": False, "kind": "table"})
                i = j + 1
                continue
            alias, j = alias_after(j)
            register(alias or parts[-1])
            i = j
            continue
        i += 1
    if stack[0]["names"]:
        scopes.append(stack[0]["names"])
    for k in range(n - 2):
        if k in object_parts or toks[k + 1] != "." or not _ident(toks[k]) or not _ident(toks[k + 2]):
            continue
        if k > 0 and toks[k - 1] == ".":
            continue
        if k + 3 < n and toks[k + 3] == "(":
            continue
        quals.append(_name(toks[k]))
    return scopes, exposed, quals


def alias_problems(text):
    scopes, exposed, quals = table_scopes(text)
    problems = set()
    for names in scopes:
        seen = {}
        for name in names:
            key = name.upper()
            if key in seen:
                problems.add("table alias %s is used twice in one FROM clause (SQL Server compares aliases without case: error 1011)" % name)
            seen[key] = name
    for q in quals:
        if q.upper() not in exposed and not q.startswith("@"):
            problems.add("column qualifier %s names no table or alias in the query" % q)
    return sorted(problems)


def _depth0(text, sep):
    """Split text at `sep` outside brackets."""
    depth, start, out = 0, 0, []
    for i, ch in enumerate(text):
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == sep and depth == 0:
            out.append(text[start:i]); start = i + 1
    out.append(text[start:])
    return out


def _depth0_word(text, word, start=0):
    depth = 0
    for m in re.finditer(r"\(|\)|\b" + word + r"\b", text, re.I):
        if m.group(0) == "(":
            depth += 1
        elif m.group(0) == ")":
            depth -= 1
        elif depth == 0 and m.start() >= start:
            return m.start()
    return -1


def projection(sql):
    """The column names of the query's result set: the last top-level SELECT
    that is not SELECT ... INTO (staging tables are not the answer). None for
    an unnamed expression or *; None overall when there is no result SELECT.
    Roadmap DEV2 (6.28): preflight checks the full SELECT, not its count."""
    columns = None
    for statement in _depth0(_blank(remote_body(sql)[0]), ";"):
        statement = statement.strip()
        if not re.match(r"(WITH|SELECT)\b", statement, re.I):
            continue
        start = _depth0_word(statement, "SELECT")
        if start < 0:
            continue
        # SQL Server names a UNION/INTERSECT/EXCEPT result from its first
        # SELECT. A later branch's aliases cannot satisfy a missing contract.
        ends = [_depth0_word(statement, word, start) for word in ("FROM", "UNION", "INTERSECT", "EXCEPT")]
        end = min((pos for pos in ends if pos >= 0), default=-1)
        head = statement[start + 6:end if end >= 0 else len(statement)]
        if _depth0_word(head, "INTO") >= 0:
            continue
        head = re.sub(r"^\s*(DISTINCT\s+)?(TOP\s*\(?\s*\d+\s*\)?\s*)?", "", head, flags=re.I)
        columns = []
        for item in _depth0(head, ","):
            m = (re.search(r"\bAS\s+\[?(\w+)\]?\s*$", item.strip(), re.I)
                 or re.search(r"(?:^|\.)\[?([A-Za-z_]\w*)\]?\s*$", item.strip()))
            columns.append(m.group(1) if m else None)
    return columns


def projection_problems(sql, needed=()):
    """What the result set lacks: no result SELECT, unnamed or repeated
    columns, or a column the view contract requires."""
    columns = projection(sql)
    if columns is None:
        return ["no result SELECT found"]
    problems = []
    if None in columns:
        problems.append("a result column has no name (add AS <name>)")
    named = [c for c in columns if c]
    problems.extend("result column %s appears more than once" % c for c in sorted({c for c in named if named.count(c) > 1}))
    problems.extend("result lacks contract column %s" % c for c in needed if c not in named)
    return problems


def source_line(folder, query_name, batch_line):
    """The line of report_scripts.py that SQL Server's batch line came from,
    or None when it cannot be told apart. Queries are authored as the text
    the server runs (remote_batch), so a batch line is an authored line."""
    try:
        sd = sys.modules["serve_dashboard"]
        lines = remote_body(getattr(sd, query_name))[0].split("\n")
        target = lines[batch_line - 1].strip() if 0 < batch_line <= len(lines) else ""
        source = (Path(folder) / "report_scripts.py").read_text(encoding="utf-8").split("\n")
    except (KeyError, AttributeError, TypeError, OSError, UnicodeError):
        return None
    if not target:
        return None
    hits = [i + 1 for i, line in enumerate(source) if line.strip() == target]
    if len(hits) > 1:
        # Limit matches to the actual assignment, not every later query in
        # the file. Repeated lines within it remain ambiguous: keep the
        # authoritative batch line and return no guessed source line.
        try:
            assignment = next((n for n in ast.parse("\n".join(source)).body
                               if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == query_name for t in n.targets)), None)
            within = [h for h in hits if assignment and assignment.lineno <= h <= assignment.end_lineno]
            if within:
                hits = within
        except (SyntaxError, ValueError):
            return None
    return hits[0] if len(hits) == 1 else None


def inspect_source(sd, view, report=None):
    if view in sd.DATABASE_VIEWS:
        spec = sd.DATABASE_VIEWS[view]
        validation = "database view contract"
    elif view in sd._SQL_REPORTS:
        spec = {"report": view, "schema": None}
        validation = "XML report shape only; use source comparison for row/key mapping"
    else:
        raise DevError("Choose a registered database view or SQL report")
    default = sd._SQL_REPORTS[spec["report"]]
    report = report or spec["report"]
    source = sd._SQL_REPORTS.get(report)
    if not source or any(source.get(k) != default.get(k) for k in ("ns", "name", "prefix", "tablix")):
        raise DevError("Report override must be registered and match this view's answer contract")
    if spec.get("params") and report != spec["report"]:
        raise DevError("Parameterized views must use their registered execution route")
    sql = getattr(sd, source["sql"])
    problems = sql_problems(sql)
    # A view contract names the columns its page reads; a shape-only report
    # is still checked for a named, unrepeated result.
    needed = tuple(spec.get("required", ())) + tuple(spec.get("columns", ()))
    problems.extend(projection_problems(sql, needed))
    if sd.BIND_HOST != "127.0.0.1":
        problems.append("candidate server is not loopback-only")
    return {"ok": not problems, "version": sd.VERSION, "view": view, "report": report,
            "query_sha256": hashlib.sha256(sql.encode("utf-8")).hexdigest(),
            "schema": spec["schema"], "validation": validation, "result_columns": len(projection(sql) or ()),
            "problems": problems, "sql_executed": False}


def worker(folder, view, settings):
    # A fresh process avoids Python's imported-module cache mixing revisions.
    sys.path[:0] = [str(folder / "tools"), str(folder)]
    tool = importlib.import_module("sql_discovery")
    sd = tool.sd
    if Path(sd.__file__).resolve().parent != folder.resolve():
        raise DevError("Candidate imports did not resolve to the selected revision")
    result = inspect_source(sd, view, settings.get("report"))
    params = settings.get("params", [])
    try:
        if any("=" not in value for value in params):
            raise ValueError()
        if view in sd.DATABASE_VIEWS:
            sd.parse_view_request(view, urllib.parse.urlencode([tuple(value.split("=", 1)) for value in params]))
        elif params:
            raise ValueError()
    except (sd.ParameterError, ValueError):
        raise DevError("Request parameters do not match the registered source contract") from None
    if result["ok"] and settings.get("live"):
        started = time.monotonic()
        try:
            if settings.get("compare"):
                answer = tool.run_compare_site_plan(settings["against"])
            elif view not in sd.DATABASE_VIEWS:
                data = sd._run_sql_report(result["report"])
                problem = sd._database_answer_problem(data, False, (), result["report"])
                seen = sd._report_rows(data)
                answer = {"ok": not problem, "bytes": len(data), "rows": seen[0] if seen else 0,
                          "ms": int((time.monotonic() - started) * 1000), "required_keys_checked": False}
                if problem:
                    answer["problem"] = problem
            elif result["report"] != sd.DATABASE_VIEWS[view]["report"]:
                if settings.get("params"):
                    raise DevError("Report override does not accept request parameters")
                data = sd._run_sql_report(result["report"])
                answer = tool.answer_report(view, data)
            else:
                answer = tool.validate(view, live=True, params=settings.get("params", []))
        except tool.DiscoveryError as exc:
            safe = set(tool._CATEGORY.values()) | {"query failed", "invalid Site Plan answer",
                "Site Plan answer has missing workflow keys or task",
                "Site Plan comparison requires complete workflow keys and task"}
            problem = str(exc) if str(exc) in safe else "comparison query/answer failed; inspect the source locally"
            answer = dict({"ok": False, "problem": problem}, **exc.place)
        except sd.SSRSError as exc:
            answer = dict({"ok": False, "problem": tool._category(exc)}, **tool.sql_place(exc))
        place = answer.get("sql_error")
        if place and place.get("batch_line"):
            query = place.get("query")
            if query not in {s["sql"] for s in sd._SQL_REPORTS.values()}:
                query = sd._SQL_REPORTS[result["report"]]["sql"]
            place.update(query=query, source_line=source_line(folder, query, place["batch_line"]))
        result.update({"answer": answer, "ok": answer["ok"], "sql_executed": True})
    return result


def check(view, live=False, params=(), report=None, root=ROOT, compare=None):
    folder, commit = current(root)
    options = json.dumps({"live": live, "params": list(params), "report": report, "compare": compare is not None, "against": compare})
    try:
        done = subprocess.run([sys.executable, str(Path(__file__).resolve()), "_worker", str(folder), view],
                              input=options, text=True, capture_output=True, timeout=600, check=False)
        result = json.loads(done.stdout)
    except subprocess.TimeoutExpired:
        raise DevError("Developer check timed out; candidate and installed dashboard were kept") from None
    except (OSError, ValueError):
        raise DevError("Candidate check failed; prepare a compatible reviewed revision") from None
    result["commit"] = commit
    return result


# ---- audit (6.89): every registered query, offline or live -----------------
# One report over all of _SQL_REPORTS, so a developer (or CI, offline) sees
# every query at once instead of one view at a time:
#   offline  the structural checks above, the result columns against the
#            view contract and the query's row key (_SQL_REPORTS "key").
#   --live   on an authorized city PC: SQL Server compiles each query without
#            running it (SET NOEXEC ON: syntax, names and aliases are checked,
#            no rows are read), then runs it once with REPORT_SQL_PROFILE, so
#            the report holds, as separate numbers, the sign-in, query,
#            row-reading, transfer and answer-check times; the rows; each
#            column's SQL type; rows that repeat the row key; and, for a
#            companion (DATABASE_VIEWS "covers"), permits it misses or adds.
#   --write-baseline FILE keeps those columns, types, rows and times;
#   --baseline FILE compares a later run with them: a removed column or a
#            changed type with no change to the query is a problem; a slower
#            query (SLOWER_FACTOR and SLOWER_MIN_MS) or far fewer rows is a
#            warning. A baseline holds metadata, counts and times, never rows.
SLOWER_FACTOR = 2.0
SLOWER_MIN_MS = 5000
ROWS_DROP = 0.5
BASELINE_FORMAT = "permit-sql-baseline-v1"
_PROFILE_COMMENT = re.compile(rb"<!--DashboardProfile read_ms=(\d{1,12}) rows=(\d{1,12})-->\s*\Z")


def compile_variant(sql):
    """The query as SQL Server compiles it without running it. Linked-server
    batches get SET NOEXEC inside the remote text, on its first line so batch
    line numbers stay the authored ones; NOEXEC OFF ends it, because the
    linked server's session is reused."""
    match = re.search(r"DECLARE\s+@q\b[^=]*=\s*N'", sql, re.I)
    if not match:
        return "SET NOEXEC ON; " + sql + "\nSET NOEXEC OFF;\n"
    body, ok = remote_body(sql)
    if not ok:
        raise DevError("remote batch quote/EXEC structure is invalid")
    quoted = body.replace("'", "''")
    tail = sql[match.end() + len(quoted):]
    if sql[match.end():match.end() + len(quoted)] != quoted:
        raise DevError("remote batch quote/EXEC structure is invalid")
    inner = ("SET NOEXEC ON; " + body + "\nSET NOEXEC OFF;").replace("'", "''")
    return sql[:match.end()] + inner + tail


def answer_profile(data):
    """What REPORT_SQL_PROFILE added to an answer: each column's SQL type
    and the sign-in, query and row-reading times. None when absent."""
    import xml.etree.ElementTree as ET  # pylint: disable=import-outside-toplevel
    tail = _PROFILE_COMMENT.search(data[-200:])
    match = re.search(rb"<Report\b[^>]*>", data[:65536])
    if not tail or not match:
        return None
    try:
        root = ET.fromstring(match.group(0).rstrip(b">").rstrip(b"/") + b"/>")
    except ET.ParseError:
        return None
    columns = []
    for item in (root.get("DashboardProfileColumns") or "").split("|"):
        if ":" in item:
            name, kind = item.rsplit(":", 1)
            columns.append({"name": name, "type": kind})
    try:
        return {"columns": columns, "connect_ms": int(root.get("DashboardProfileOpenMs")),
                "query_ms": int(root.get("DashboardProfileExecMs")),
                "read_ms": int(tail.group(1)), "rows": int(tail.group(2))}
    except (TypeError, ValueError):
        return None


def key_census(data, key, prefix="", optional=()):
    """(rows, rows repeating an earlier row's key, rows missing part of it,
    the set of first key column values). Counts only leave this function."""
    import io as _io  # pylint: disable=import-outside-toplevel
    import xml.etree.ElementTree as ET  # pylint: disable=import-outside-toplevel
    seen, firsts = set(), set()
    # Nullable contact details distinguish rows, but a missing phone or
    # business does not remove a contact from key or coverage checks.
    required = [i for i, name in enumerate(key) if name not in optional]
    rows = repeated = missing = 0
    for _event, el in ET.iterparse(_io.BytesIO(data), events=("end",)):
        if el.tag.rsplit("}", 1)[-1] != "Details":
            continue
        rows += 1
        values = tuple((el.get(prefix + k) or "").strip() for k in key)
        el.clear()
        if values[0]:
            firsts.add(values[0])
        if any(not values[i] for i in required):
            missing += 1
            continue
        if values in seen:
            repeated += 1
        seen.add(values)
    return rows, repeated, missing, firsts


def report_views(sd):
    """{report id: the shipped view that reads it, or None}."""
    out = {report: None for report in sd._SQL_REPORTS}
    for view_id, spec in sd.DATABASE_VIEWS.items():
        if not spec.get("test_only") and out.get(spec["report"]) is None:
            out[spec["report"]] = view_id
    return out


def data_contracts():
    """tools/data_contracts.py of the revision under test; None in an older one."""
    try:
        return importlib.import_module("data_contracts")
    except ImportError:
        return None


def offline_audit(sd, report, view=None):
    """One query's offline checks (no SQL Server)."""
    source = sd._SQL_REPORTS[report]
    sql = getattr(sd, source["sql"])
    spec = sd.DATABASE_VIEWS.get(view) or {}
    needed = tuple(spec.get("required", ())) + tuple(spec.get("columns", ()))
    problems = sql_problems(sql) + projection_problems(sql, needed)
    columns = projection(sql) or []
    key = tuple(source.get("key") or ())
    if not key:
        problems.append("the query declares no row key (_SQL_REPORTS key)")
    problems.extend("row key column %s is not in the result" % k for k in key if k not in columns)
    covers = spec.get("covers")
    if covers and covers.get("view") not in sd.DATABASE_VIEWS:
        problems.append("covers names an unregistered view")
    contracts = data_contracts()
    if contracts:
        problems.extend(contracts.problems(report, columns))
    return {"report": report, "view": view, "query": source["query_name"],
            "query_sha256": hashlib.sha256(sql.encode("utf-8")).hexdigest(),
            "result_columns": columns, "key": list(key), "problems": problems, "warnings": []}


def _audit_request(sd, view, values):
    """The typed request a parameterized view is audited with, or a reason
    to skip it. Dates default to today; a record must be given."""
    spec = sd.DATABASE_VIEWS.get(view) or {}
    if not spec.get("params"):
        return None, None
    explicit = bool(values)
    for definition in spec["params"]:
        if definition["name"] not in values and definition.get("type") == "date":
            values[definition["name"]] = time.strftime("%Y-%m-%d")
    try:
        return sd.parse_view_request(view, urllib.parse.urlencode(sorted(values.items()))), None
    except sd.ParameterError:
        if explicit:
            raise DevError("Invalid --param for %s; check its name and value" % view) from None
        return None, "needs --param %s:<name>=<value> for its required parameters" % view


def audit_selection(sd, only, params):
    """Validate the entire selection before any connection or default-date read."""
    views = report_views(sd)
    if set(only) - views.keys() - set(views.values()):
        raise DevError("Unknown --only selection; use a registered report or view id")
    selected = {r: v for r, v in views.items() if not only or r in only or v in only}
    given = {v: {} for v in selected.values() if v}
    for param in params:
        target, equal, value = param.partition("=")
        view, _, name = target.partition(":")
        if (not equal or not value or view not in given or name in given[view]
                or not any(p["name"] == name for p in sd.DATABASE_VIEWS[view].get("params", ()))):
            raise DevError("Use --param VIEW:name=value once per parameter of a selected view")
        given[view][name] = value
    return [(r, v, _audit_request(sd, v, given.get(v, {}))) for r, v in sorted(selected.items())]


def live_audit(sd, tool, entry, request, skip):
    """Compile, then one profiled run; fills `entry` (from offline_audit)."""
    report, view = entry["report"], entry["view"]
    source = sd._SQL_REPORTS[report]
    spec = sd.DATABASE_VIEWS.get(view) or {}
    if skip:
        entry["warnings"].append("not run live: " + skip)
        return None
    budget = spec.get("payload") if spec.get("params") else None
    original = getattr(sd, source["sql"])
    started = time.monotonic()
    try:
        setattr(sd, source["sql"], compile_variant(original))
        sd._run_sql_report(report, request=request, budget=budget)
        entry["compile"] = {"ok": True, "ms": int((time.monotonic() - started) * 1000)}
    except sd.SSRSError as exc:
        entry["compile"] = dict({"ok": False, "problem": tool._category(exc)}, **tool.sql_place(exc))
        entry["problems"].append("SQL Server did not compile the query")
        return None
    finally:
        setattr(sd, source["sql"], original)
    started = time.monotonic()
    try:
        data = sd._run_sql_report(report, request=request, budget=budget, profile=True)
    except sd.SSRSError as exc:
        entry["run"] = dict({"ok": False, "problem": tool._category(exc)}, **tool.sql_place(exc))
        entry["problems"].append("the query failed when run")
        return None
    wall = int((time.monotonic() - started) * 1000)
    checked = time.monotonic()
    if spec:
        problem = sd._database_answer_problem(data, spec["need_rows"], spec["required"], report,
                                              spec.get("columns", ()), spec.get("payload"))
    else:
        problem = sd._database_answer_problem(data, False, (), report)
    if problem:
        entry["run"] = {"ok": False}
        entry["problems"].append("the answer was refused: " + problem)
        return None
    rows, repeated, missing, firsts = key_census(data, entry["key"], source["prefix"], spec.get("columns", ()))
    check_ms = int((time.monotonic() - checked) * 1000)
    profile = answer_profile(data) or {}
    sql_ms = sum(profile.get(k, 0) for k in ("connect_ms", "query_ms", "read_ms"))
    entry["run"] = {"ok": True, "rows": rows, "bytes": len(data),
                    "connect_ms": profile.get("connect_ms"), "query_ms": profile.get("query_ms"),
                    "read_ms": profile.get("read_ms"),
                    "transfer_ms": max(wall - sql_ms, 0) if profile else None,
                    "check_ms": check_ms, "total_ms": wall + check_ms,
                    "duplicate_rows": repeated, "rows_missing_key": missing}
    entry["columns"] = profile.get("columns", [])
    if profile and (profile["rows"] != rows or not profile["columns"] or
                    any(entry["run"][k] < 0 for k in PROFILE_PHASES)):
        entry["problems"].append("the query profile was incomplete or did not match the answer")
    if not profile:
        entry["warnings"].append("the answer carried no profile (an older candidate script?)")
    if repeated:
        entry["problems"].append("%d row(s) repeat the row key %s" % (repeated, "+".join(entry["key"])))
    if missing:
        entry["warnings"].append("%d row(s) lack part of the row key" % missing)
    # Column names and counts only. A warning: staff can add a value in Accela
    # at any time, and the page treats what it does not know as not ready.
    contracts = data_contracts()
    if contracts:
        entry["unexpected_values"] = contracts.unexpected(data, report, source["prefix"])
        entry["warnings"].extend("%s holds a value its contract does not know, in %d row(s)" % (c, n)
                                 for c, n in entry["unexpected_values"].items())
    return firsts


def coverage_audit(sd, entries, firsts):
    """Companions against the view they cover, from the same live run."""
    out = []
    by_view = {e["view"]: e for e in entries if e["view"]}
    for view, spec in sorted(sd.DATABASE_VIEWS.items()):
        covers = spec.get("covers")
        if not covers or view not in firsts or covers["view"] not in firsts:
            continue
        child, parent = firsts[view], firsts[covers["view"]]
        item = {"view": view, "covers": covers["view"], "every": covers["every"],
                "extra": len(child - parent), "missing": len(parent - child) if covers["every"] else None}
        out.append(item)
        entry = by_view[view]
        if item["extra"]:
            entry["problems"].append("%d permit(s) are not in %s" % (item["extra"], covers["view"]))
        if item["missing"]:
            entry["problems"].append("%d %s permit(s) have no row" % (item["missing"], covers["view"]))
    return out


PROFILE_PHASES = ("connect_ms", "query_ms", "read_ms", "transfer_ms", "check_ms")


def performance_summary(entries):
    """Rank independently by time to first result and end-to-end duration.
    Only fixed query identifiers and aggregate measurements leave the kit."""
    ranked, excluded = [], []
    for entry in entries:
        run = entry.get("run", {})
        if (not run.get("ok") or entry["problems"]
                or not all(type(run.get(k)) is int and run[k] >= 0 for k in PROFILE_PHASES)):
            excluded.append(entry["report"])
            continue
        facts = {k: run[k] for k in PROFILE_PHASES + ("total_ms", "rows", "bytes")}
        facts.update(report=entry["report"], query=entry["query"], query_sha256=entry["query_sha256"],
                     largest_phase=max(PROFILE_PHASES, key=run.get))
        base = entry.get("baseline")
        if base and base["same_query"]:
            facts["change_ms"] = base["change_ms"]
        ranked.append(facts)

    def top(field):
        return sorted(ranked, key=lambda x: (-x[field], x["report"]))[:3]

    return {"profiled": len(ranked), "excluded": sorted(excluded),
            "slowest_sql": top("query_ms"), "slowest_total": top("total_ms")}


def baseline_of(result):
    return {"format": BASELINE_FORMAT, "version": result.get("version"), "commit": result.get("commit"),
            "taken": time.strftime("%Y-%m-%d"),
            "queries": {e["report"]: {"query_sha256": e["query_sha256"], "columns": e.get("columns", []),
                                      "rows": e["run"]["rows"],
                                      **{k: e["run"].get(k) for k in PROFILE_PHASES + ("total_ms",)},
                                      "parameterized": bool((result.get("parameterized") or {}).get(e["report"]))}
                        for e in result["queries"] if e.get("run", {}).get("ok")}}


def compare_baseline(entry, base):
    """Fill entry["baseline"] and its problems/warnings from one baseline query."""
    if not base:
        entry["warnings"].append("not in the baseline")
        return
    same_query = base.get("query_sha256") == entry["query_sha256"]
    now = {c["name"]: c["type"] for c in entry.get("columns", [])}
    then = {c["name"]: c["type"] for c in base.get("columns", [])}
    changes = (["column %s was removed" % c for c in sorted(set(then) - set(now))]
               + ["column %s was added" % c for c in sorted(set(now) - set(then))]
               + ["column %s changed type from %s to %s" % (c, then[c], now[c])
                  for c in sorted(set(now) & set(then)) if now[c] != then[c]])
    if now and changes:
        if same_query:
            entry["problems"].extend(c + " with no change to the query" for c in changes)
        else:
            entry["warnings"].extend(c + " (the query changed since the baseline)" for c in changes)
    run = entry["run"]
    before, after = base.get("total_ms") or 0, run["total_ms"]
    if before and after > max(before * SLOWER_FACTOR, before + SLOWER_MIN_MS):
        entry["warnings"].append("slower than the baseline: %d ms, was %d ms" % (after, before))
    if not base.get("parameterized") and base.get("rows") and run["rows"] < base["rows"] * ROWS_DROP:
        entry["warnings"].append("far fewer rows than the baseline: %d, was %d" % (run["rows"], base["rows"]))
    changes_ms = {k: run[k] - base[k] for k in PROFILE_PHASES + ("total_ms",)
                  if type(run.get(k)) is int and type(base.get(k)) is int}
    entry["baseline"] = {"same_query": same_query, "rows": base.get("rows"), "total_ms": before,
                         "change_ms": changes_ms}


# What the audit can say about a dataset. Only STATES[0] is a live success: a
# query that was not run, or only read offline, is never counted as one.
STATES = ("verified", "failed", "missing required parameters", "requires a city workstation", "skipped", "not applicable")


def audit_states(sd, entries, live):
    """{state: [ids]}: every registered query and derived answer, once."""
    out = {state: [] for state in STATES}
    for entry in entries:
        entry["state"] = ("failed" if entry["problems"] else "verified" if entry.get("run", {}).get("ok")
                          else "missing required parameters" if live else "requires a city workstation")
        out[entry["state"]].append(entry["report"])
    out["skipped"] = sorted(set(sd._SQL_REPORTS) - {e["report"] for e in entries})     # left out by --only
    # Worked out by the server from another answer: no query of its own.
    out["not applicable"] = sorted(getattr(sd, "DERIVED_ANSWERS", ()))
    return out


def audit(sd, tool=None, live=False, params=(), baseline=None, only=()):
    """The audit report (a dict); see the section comment."""
    entries, firsts = [], {}
    for report, view, (request, skip) in audit_selection(sd, only, params):
        entry = offline_audit(sd, report, view)
        entries.append(entry)
        if live and not entry["problems"]:
            seen = live_audit(sd, tool, entry, request, skip)
            if seen is not None and view:
                firsts[view] = seen
    attempted = any("compile" in entry for entry in entries)
    result = {"command": "audit", "version": sd.VERSION, "sql_executed": attempted, "queries": entries}
    if live:
        result["coverage"] = coverage_audit(sd, entries, firsts)
        queries = (baseline or {}).get("queries")
        if baseline is not None:
            for entry in entries:
                if entry.get("run", {}).get("ok"):
                    compare_baseline(entry, (queries or {}).get(entry["report"]))
        result["performance"] = performance_summary(entries)
    result["states"] = audit_states(sd, entries, live)
    result["ok"] = bool(entries) and not any(e["problems"] for e in entries)
    if live and not attempted and result["ok"]:
        result.update(ok=False, problem="No query could run. Check the required parameters in the warnings.")
    result["parameterized"] = {e["report"]: bool((sd.DATABASE_VIEWS.get(e["view"]) or {}).get("params")) for e in entries}
    return result


def audit_worker(folder, settings):
    sys.path[:0] = [str(folder / "tools"), str(folder)]
    tool = importlib.import_module("sql_discovery")
    sd = tool.sd
    if Path(sd.__file__).resolve().parent != folder.resolve():
        raise DevError("Candidate imports did not resolve to the selected revision")
    if sd.BIND_HOST != "127.0.0.1":
        raise DevError("candidate server is not loopback-only")
    return audit(sd, tool, settings.get("live"), settings.get("params", []), settings.get("baseline"),
                 settings.get("only", []))


def valid_baseline_query(query):
    if not isinstance(query, dict) or not isinstance(query.get("query_sha256"), str):
        return False
    columns = query.get("columns")
    return (isinstance(columns, list) and bool(columns)
            and all(isinstance(c, dict) and all(isinstance(c.get(k), str) and c[k] for k in ("name", "type"))
                    for c in columns)
            and all(type(query.get(k)) is int and query[k] >= 0 for k in ("rows", "query_ms", "read_ms", "total_ms")))


def read_baseline(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        if not isinstance(data, dict) or data.get("format") != BASELINE_FORMAT or not isinstance(data.get("queries"), dict):
            raise ValueError()
        if not data["queries"] or not all(map(valid_baseline_query, data["queries"].values())):
            raise ValueError()
        return data
    except (OSError, ValueError, UnicodeError):
        raise DevError("The baseline file could not be read; choose a file written by audit --write-baseline") from None


def run_audit(live=False, params=(), baseline=None, only=(), root=ROOT):
    folder, commit = current(root)
    options = json.dumps({"live": live, "params": list(params), "only": list(only),
                          "baseline": read_baseline(baseline) if baseline else None})
    try:
        done = subprocess.run([sys.executable, str(Path(__file__).resolve()), "_audit", str(folder)],
                              input=options, text=True, capture_output=True, timeout=3600, check=False)
        result = json.loads(done.stdout)
    except subprocess.TimeoutExpired:
        raise DevError("Developer audit timed out; candidate and installed dashboard were kept") from None
    except (OSError, ValueError):
        raise DevError("Candidate audit failed; prepare a compatible reviewed revision") from None
    result["commit"] = commit
    return result


def write_report(path, result, kind="permit-sql-dev-report-v1"):
    target = Path(path)
    if target.suffix.lower() != ".json":
        raise DevError("Choose a .json report filename")
    if target.exists():
        try:
            previous = json.loads(target.read_text(encoding="utf-8"))
            if not isinstance(previous, dict) or previous.get("format") != kind:
                raise ValueError()
        except (ValueError, UnicodeError):
            raise DevError("Output already contains another file; choose a different report filename") from None
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as out:
        json.dump(result, out, indent=2); out.write("\n")
        temp = out.name
    os.replace(temp, target)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv and argv[0] in ("_worker", "_audit"):
        try:
            settings = json.loads(sys.stdin.read())
            if argv[0] == "_audit":
                result = audit_worker(Path(argv[1]), settings)
            else:
                result = worker(Path(argv[1]), argv[2], settings)
        except DevError as exc:
            result = {"ok": False, "problem": str(exc)}
        except Exception:  # Do not put source rows, paths, errors or settings in a report.
            result = {"ok": False, "problem": "candidate preflight/execution failed; inspect the source locally"}
        print(json.dumps(result, indent=2))
        return 0 if result["ok"] else 1
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="command", required=True)
    prep = sub.add_parser("prepare"); prep.add_argument("--ref", default="main")
    probe = sub.add_parser("check"); probe.add_argument("view")
    probe.add_argument("--live", action="store_true"); probe.add_argument("--report")
    probe.add_argument("--param", action="append", default=[])
    probe.add_argument("--output", help="write a UTF-8 JSON report directly (avoids PowerShell redirect encoding)")
    review = sub.add_parser("audit", help="check every registered query (offline, or --live on a city PC)")
    review.add_argument("--live", action="store_true")
    review.add_argument("--param", action="append", default=[], help="VIEW:name=value for a parameterized view")
    review.add_argument("--only", action="append", default=[], help="a report or view id (repeatable)")
    review.add_argument("--baseline", help="compare with a file written by --write-baseline")
    review.add_argument("--write-baseline", help="keep this run's columns, types, rows and times (needs --live)")
    review.add_argument("--output")
    compare = sub.add_parser("compare-site-plan")
    compare.add_argument("--live", action="store_true", required=True)
    compare.add_argument("--against", choices=("copy", "live"), default="copy")
    compare.add_argument("--output")
    serve = sub.add_parser("serve"); serve.add_argument("--live", action="store_true", required=True)
    serve.add_argument("--port", type=int, default=8876)
    ns = ap.parse_args(argv)
    try:
        if ns.command == "prepare":
            result = prepare(ns.ref)
        elif ns.command == "check":
            result = check(ns.view, ns.live, ns.param, ns.report)
        elif ns.command == "audit":
            if (ns.baseline or ns.write_baseline) and not ns.live:
                raise DevError("A baseline needs --live: it is about how the queries run on SQL Server")
            result = run_audit(ns.live, ns.param, ns.baseline, ns.only)
            if ns.write_baseline:
                result["baseline_written"] = False
                if result["ok"]:
                    baseline = baseline_of(result)
                    queries = baseline["queries"]
                    if not queries or not all(map(valid_baseline_query, queries.values())):
                        result.update(ok=False, problem="No complete query profiles. The baseline was kept.")
                    elif Path(ns.write_baseline).exists() and read_baseline(ns.write_baseline)["queries"].keys() - queries.keys():
                        result.update(ok=False, problem="Some baseline queries were skipped. Use a separate baseline file.")
                    else:
                        write_report(ns.write_baseline, baseline, BASELINE_FORMAT)
                        result["baseline_written"] = True
        elif ns.command == "compare-site-plan":
            result = check("land_use_live", live=True, compare=ns.against)
        else:
            if not 1024 <= ns.port <= 65535 or ns.port == 8765:
                raise DevError("Choose a development port from 1024 to 65535 other than the staff port 8765")
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
                listener.settimeout(0.5)
                if listener.connect_ex(("127.0.0.1", ns.port)) == 0:
                    raise DevError("Development port is busy; stop the earlier preview or choose another port")
            result = check("issued")
            if not result["ok"]:
                raise DevError("Candidate must pass offline preflight before its preview starts")
            folder, _commit = current()
            print("Development preview: http://127.0.0.1:%d/ (commit %s; stop with Ctrl+C)" % (ns.port, result["commit"]), flush=True)
            env = os.environ.copy()
            env["PERMIT_DASH_PORT"] = str(ns.port)
            return subprocess.call([sys.executable, str(folder / "serve_dashboard.py"), "--no-browser"], cwd=folder, env=env)
        result["format"] = "permit-sql-dev-report-v1"
        if getattr(ns, "output", None):
            write_report(ns.output, result)
        print(json.dumps(result, indent=2))
        return 0 if result["ok"] else 1
    except KeyboardInterrupt:
        return 130
    except (DevError, OSError) as exc:
        print(json.dumps({"ok": False, "problem": str(exc) if isinstance(exc, DevError) else "Local developer files could not be accessed"}))
        return 2


if __name__ == "__main__":
    sys.exit(main())
