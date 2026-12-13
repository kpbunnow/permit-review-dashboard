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
FILES = ("serve_dashboard.py", "report_scripts.py", "report_powershell.py", "source_requests.py", "sql_workers.py", "report_cache.py",
         "arrival_engine.py", "arrival_model.py", "arrival_service.py", "arrival_actuals.py", "arrival_admin.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_progress.py", "arrival_accuracy.py", "arrival_review.py", "tools/sql_discovery.py", "Permit_Review_Dashboard.html")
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
    return sorted(set(errors))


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


def write_report(path, result):
    target = Path(path)
    if target.suffix.lower() != ".json":
        raise DevError("Choose a .json report filename")
    if target.exists():
        try:
            previous = json.loads(target.read_text(encoding="utf-8"))
            if not isinstance(previous, dict) or previous.get("format") != "permit-sql-dev-report-v1":
                raise ValueError()
        except (ValueError, UnicodeError):
            raise DevError("Output already contains another file; choose a different report filename") from None
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as out:
        json.dump(result, out, indent=2); out.write("\n")
        temp = out.name
    os.replace(temp, target)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv and argv[0] == "_worker":
        try:
            result = worker(Path(argv[1]), argv[2], json.loads(sys.stdin.read()))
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
