"""Developer-only SQL discovery and query validation (roadmap Q3). Never
shipped to staff (tests/test_sql_discovery.py checks the release lists).

    python tools/sql_discovery.py search  TEXT           [--fixture F | --live] [--linked]
    python tools/sql_discovery.py columns SCHEMA TABLE   [--fixture F | --live] [--linked]
    python tools/sql_discovery.py keys    SCHEMA TABLE   [--fixture F | --live] [--linked]
    python tools/sql_discovery.py refs    SCHEMA TABLE   [--fixture F | --live] [--linked]
    python tools/sql_discovery.py dictionary SCHEMA TABLE [--fixture F | --live] [--linked]
    python tools/sql_discovery.py validate VIEW_ID (--answer FILE | --live) [--param name=value ...]
    python tools/sql_discovery.py compare-site-plan --live [--against copy|live]

Discovery runs FIXED catalog queries (INFORMATION_SCHEMA only) with the
filters bound as typed parameters, through the same PowerShell bridge and
Windows sign-in as the dashboard. --linked runs them on ERDBPROD through
EXEC (@q, ...) AT, the route the live queries take. A catalog only shows what
the account may see: a missing table can mean "no permission", and seeing a
table does not prove the account may read its rows.

Output is metadata, counts and timing only: never rows, never raw driver
messages, host names, logins or paths (a failure is reported as a category).
`dictionary` prints a data-dictionary section for
docs/SQL_SOURCE_INTAKE_TEMPLATE.md with every meaning left "Unknown": record
what a column MEANS only after it is verified with the source owner.

`validate` checks a registered view: an exported answer file offline
(--answer), or one live run on an authorized city PC (--live), reporting rows,
bytes, time, missing optional columns and whether a next page exists.

`compare-site-plan` (6.14) runs the Site Plan daily-copy query
(LAND_USE_SQL) and the live query (LAND_USE_LIVE_SQL) and prints counts only:
rows on each side, rows only on one side, mismatches per column, contacts the
live query adds and records whose task order changed. --against copy (the
default) runs the live query's text on the daily copy itself, so both sides
read one snapshot and any mismatch is a mapping defect; --against live runs it
on ERDBPROD as the dashboard does (differences then include a day of work).

Automated tests use --fixture (tests/fixtures/sql_metadata.json, synthetic).
--live is an explicit, local developer action; nothing here runs at startup.
Standard library only.
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import serve_dashboard as sd  # noqa: E402

LINKED_SERVER = "ERDBPROD"
SEARCH_LIMIT = 200

# Fixed catalog queries. Filters are @p_ parameters, bound with explicit types.
METADATA_SQL = {
    "search": (
        "SELECT TOP (200) t.TABLE_SCHEMA AS SchemaName, t.TABLE_NAME AS TableName, "
        "t.TABLE_TYPE AS TableType FROM INFORMATION_SCHEMA.TABLES AS t "
        "WHERE CHARINDEX(@p_text, t.TABLE_NAME) > 0 ORDER BY t.TABLE_SCHEMA, t.TABLE_NAME"),
    "columns": (
        "SELECT c.COLUMN_NAME AS ColumnName, c.ORDINAL_POSITION AS Ordinal, c.DATA_TYPE AS DataType, "
        "c.CHARACTER_MAXIMUM_LENGTH AS MaxLength, c.NUMERIC_PRECISION AS NumericPrecision, "
        "c.NUMERIC_SCALE AS NumericScale, c.IS_NULLABLE AS IsNullable "
        "FROM INFORMATION_SCHEMA.COLUMNS AS c WHERE c.TABLE_SCHEMA = @p_schema AND c.TABLE_NAME = @p_table "
        "ORDER BY c.ORDINAL_POSITION"),
    "keys": (
        "SELECT tc.CONSTRAINT_NAME AS KeyName, tc.CONSTRAINT_TYPE AS KeyType, k.COLUMN_NAME AS ColumnName, "
        "k.ORDINAL_POSITION AS Ordinal FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS AS tc "
        "JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE AS k ON k.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA "
        "AND k.CONSTRAINT_NAME = tc.CONSTRAINT_NAME "
        "WHERE tc.TABLE_SCHEMA = @p_schema AND tc.TABLE_NAME = @p_table "
        "AND tc.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE') ORDER BY tc.CONSTRAINT_NAME, k.ORDINAL_POSITION"),
    "refs": (
        "SELECT rc.CONSTRAINT_NAME AS KeyName, k.COLUMN_NAME AS ColumnName, u.TABLE_SCHEMA AS ToSchema, "
        "u.TABLE_NAME AS ToTable, u.COLUMN_NAME AS ToColumn, k.ORDINAL_POSITION AS Ordinal "
        "FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS AS rc "
        "JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE AS k ON k.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA "
        "AND k.CONSTRAINT_NAME = rc.CONSTRAINT_NAME "
        "JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE AS u ON u.CONSTRAINT_SCHEMA = rc.UNIQUE_CONSTRAINT_SCHEMA "
        "AND u.CONSTRAINT_NAME = rc.UNIQUE_CONSTRAINT_NAME AND u.ORDINAL_POSITION = k.ORDINAL_POSITION "
        "WHERE k.TABLE_SCHEMA = @p_schema AND k.TABLE_NAME = @p_table "
        "ORDER BY rc.CONSTRAINT_NAME, k.ORDINAL_POSITION"),
}
METADATA_PARAMS = {
    "search": ({"name": "text", "type": "text", "required": True, "max_len": 128},),
    "columns": ({"name": "schema", "type": "text", "required": True, "max_len": 128},
                {"name": "table", "type": "text", "required": True, "max_len": 128}),
}
METADATA_PARAMS["keys"] = METADATA_PARAMS["refs"] = METADATA_PARAMS["columns"]


def linked_sql(sql, server=LINKED_SERVER):
    """The same fixed query, run on the linked server: @p_ names become ?
    markers in the remote text and are passed, in marker order, by EXEC AT."""
    args = re.findall(r"@p_\w+", sql)
    remote = re.sub(r"@p_\w+", "?", sql).replace("'", "''")
    return "DECLARE @q nvarchar(max) = N'%s';\nEXEC (@q%s) AT %s;" % (
        remote, "".join(", " + a for a in args), server)


def query_for(kind, linked=False):
    sql = METADATA_SQL[kind]
    return linked_sql(sql) if linked else sql


class DiscoveryError(Exception):
    """A sanitized failure: a category, never upstream text. `place` holds
    SQL Server's error number and batch line when it reported them (DEV2)."""

    def __init__(self, message, place=None):
        super().__init__(message)
        self.place = place or {}


class _Request:
    """The bound values for one catalog query (the ViewRequest interface
    _run_sql_report uses: bound() and redact())."""

    def __init__(self, kind, values):
        defs = METADATA_PARAMS[kind]
        self.values = []
        for d in defs:
            try:
                self.values.append((d["name"], sd._normalize_param(d, values[d["name"]])))
            except sd.ParameterError as exc:
                raise DiscoveryError("refused: %s" % exc)

    def bound(self):
        return [{"n": "@p_" + name, "t": "NVarChar", "s": 128, "v": value} for name, value in self.values]

    def redact(self, text):
        return text


_CATEGORY = {403: "no permission (or the object is not visible to this account)",
             504: "timed out", 502: "could not reach the server", 413: "answer over the safe limit"}


def _category(exc):
    return _CATEGORY.get(getattr(exc, "http_code", 0), "query failed")


def sql_place(exc):
    """{"sql_error": {"number", "batch_line"}} from a failed database run
    (roadmap DEV2, 6.28), or {} when SQL Server gave no number. Numbers only:
    never the message, which can name hosts, logins or values."""
    number = getattr(exc, "sql_number", None)
    if number is None:
        return {}
    return {"sql_error": {"number": number, "batch_line": getattr(exc, "sql_line", None)}}


def run_live(kind, values, linked=False):
    """Rows (list of dicts) from one fixed catalog query through the real
    bridge. Raise DiscoveryError with a category only."""
    request = _Request(kind, values)
    sql = query_for(kind, linked)
    problems = sd.binding_problems(sql, [b["n"] for b in request.bound()], LINKED_SERVER if linked else None)
    if problems:                                   # a defect in this file, not a user error
        raise DiscoveryError("internal: %s" % "; ".join(problems))
    report = {"sql": "SQL_DISCOVERY_SQL", "timeout": "SQL_DISCOVERY_TIMEOUT", "ns": "DashboardDiscovery",
              "name": "DashboardDiscovery", "tablix": "Rows", "prefix": "", "omit_null": True,
              "label": "discovery", "query_name": "tools/sql_discovery.py", "why": "", "where": "the catalog"}
    sd._SQL_REPORTS["sql_discovery"] = report
    sd.SQL_DISCOVERY_SQL = sql
    sd.SQL_DISCOVERY_TIMEOUT = 60
    try:
        data = sd._run_sql_report("sql_discovery", request=request,
                                  budget={"max_rows": 5000, "max_bytes": 4 * 1024 * 1024, "max_value_chars": 512})
    except sd.SSRSError as exc:
        raise DiscoveryError(_category(exc), sql_place(exc))
    finally:
        sd._SQL_REPORTS.pop("sql_discovery", None)
    import xml.etree.ElementTree as ET  # pylint: disable=import-outside-toplevel
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        raise DiscoveryError("invalid metadata answer") from None
    if root.tag != "{DashboardDiscovery}Report" or root.get("Name") != "DashboardDiscovery":
        raise DiscoveryError("invalid metadata answer")
    return [dict(el.attrib) for el in root.iter("{DashboardDiscovery}Details")]


def run_fixture(kind, values, fixture):
    """The same answers from a metadata fixture (synthetic), for tests."""
    with open(fixture, encoding="utf-8") as fh:
        catalog = json.load(fh)["tables"]
    request = _Request(kind, values)
    v = dict(request.values)
    if kind == "search":
        return [{"SchemaName": t["schema"], "TableName": t["table"], "TableType": t["type"]}
                for t in sorted(catalog, key=lambda t: (t["schema"], t["table"]))
                if v["text"] in t["table"]][:SEARCH_LIMIT]
    table = next((t for t in catalog if t["schema"] == v["schema"] and t["table"] == v["table"]), None)
    if table is None:
        return []
    if kind == "columns":
        out = []
        for i, c in enumerate(table["columns"], 1):
            row = {"ColumnName": c["name"], "Ordinal": str(i), "DataType": c["type"],
                   "IsNullable": "YES" if c["nullable"] else "NO"}
            for src, dst in (("length", "MaxLength"), ("precision", "NumericPrecision"), ("scale", "NumericScale")):
                if c.get(src) is not None:
                    row[dst] = str(c[src])
            out.append(row)
        return out
    if kind == "keys":
        return [{"KeyName": k["name"], "KeyType": k["type"], "ColumnName": col, "Ordinal": str(i)}
                for k in table["keys"] for i, col in enumerate(k["columns"], 1)]
    return [{"KeyName": r["name"], "ColumnName": col, "ToSchema": r["to_schema"], "ToTable": r["to_table"],
             "ToColumn": r["to_columns"][i - 1], "Ordinal": str(i)}
            for r in table["references"] for i, col in enumerate(r["columns"], 1)]


def _sql_type(c):
    t = c.get("DataType", "?")
    n = c.get("MaxLength")
    if n == "-1":
        return "%s(max)" % t
    if n:
        return "%s(%s)" % (t, n)
    if t in ("decimal", "numeric") and c.get("NumericPrecision"):
        return "%s(%s,%s)" % (t, c["NumericPrecision"], c.get("NumericScale", "0"))
    return t


def dictionary_markdown(schema, table, columns, keys, refs):
    """The intake's column table for one object, meanings left Unknown."""
    key_cols = {}
    for k in keys:
        key_cols.setdefault(k["ColumnName"], []).append("%s (%s)" % (k["KeyName"], k["KeyType"].lower()))
    for r in refs:
        key_cols.setdefault(r["ColumnName"], []).append("-> %s.%s.%s" % (r["ToSchema"], r["ToTable"], r["ToColumn"]))
    lines = [
        "### %s.%s" % (schema, table), "",
        "Catalog metadata from tools/sql_discovery.py. Meanings are Unknown until "
        "verified with the source owner; catalog visibility does not prove read access.", "",
        "| Column / semantic field | SQL type and length | Nullable? | Meaning / authority | Key or relationship | Sensitive? |",
        "|---|---|---|---|---|---|",
    ]
    for c in columns:
        lines.append("| %s | %s | %s | Unknown | %s | Unknown |" % (
            c["ColumnName"], _sql_type(c), "Yes" if c.get("IsNullable") == "YES" else "No",
            "; ".join(key_cols.get(c["ColumnName"], [])) or "Unknown"))
    if not columns:
        lines.append("| (not visible: no such object, or no permission to see it) | | | | | |")
    return "\n".join(lines) + "\n"


# -- validate ----------------------------------------------------------------

def answer_report(view_id, data, request=None, elapsed_ms=None):
    """What an answer holds and whether it meets its view's contract:
    counts, bytes, timing and missing columns only (never rows)."""
    spec = sd.DATABASE_VIEWS[view_id]
    out = {"view": view_id, "bytes": len(data)}
    if elapsed_ms is not None:
        out["ms"] = elapsed_ms
    try:
        problem = sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"],
                                              spec.get("columns", ()), spec.get("payload"))
        seen = sd._report_rows(data, spec["required"])
    except sd.SSRSError as exc:
        out.update(ok=False, problem=_category(exc), **sql_place(exc))
        return out
    if seen is not None:
        rows, names, _root, _bad, _foreign = seen
        out["rows"] = rows
        out["missing_optional_columns"] = sorted(set(spec.get("columns", ())) - names) if rows else []
        out["unexpected_columns"] = len(names - set(spec["required"]) - set(spec.get("columns", ())))
    if spec.get("params"):
        import xml.etree.ElementTree as ET
        try:
            root = ET.fromstring(data)
            scope = root.get("DashboardScope")
            if root.get("DashboardSchema") != str(spec["schema"]):
                problem = problem or "unsupported or missing answer schema"
        except ET.ParseError:
            scope = None
        if request is not None and scope != request.scope:
            problem = problem or "does not carry the requested scope"
        out["next_page"] = sd.answer_next_cursor(data) is not None
    out["ok"] = not problem
    if problem:
        out["problem"] = problem
    return out


def validate(view_id, answer=None, live=False, params=()):
    if view_id not in sd.DATABASE_VIEWS:
        raise DiscoveryError("not a registered view: %s" % view_id)
    if any("=" not in p for p in params):
        raise DiscoveryError("--param takes name=value")
    query = urllib.parse.urlencode([tuple(p.split("=", 1)) for p in params])
    try:
        request = sd.parse_view_request(view_id, query)
    except sd.ParameterError as exc:
        raise DiscoveryError("refused: %s" % exc)
    if answer:
        limit = (sd.DATABASE_VIEWS[view_id].get("payload") or {}).get("max_bytes", 32 * 1024 * 1024)
        try:
            with open(answer, "rb") as fh:
                data = fh.read(limit + 1)
        except OSError:
            raise DiscoveryError("answer file could not be read; check the local file and try again") from None
        if len(data) > limit:
            return {"view": view_id, "ok": False, "problem": "answer over the safe limit"}
        # An imported copy must prove its own scope. Never relabel or page
        # an arbitrary file under the request supplied by the developer.
        return answer_report(view_id, data, request)
    if not live:
        raise DiscoveryError("choose --answer FILE or --live")
    started = time.monotonic()
    try:
        data = sd._fetch_database_view(view_id, request if sd.DATABASE_VIEWS[view_id].get("params") else None)
    except sd.SSRSError as exc:
        return dict({"view": view_id, "ok": False, "problem": _category(exc),
                     "ms": int((time.monotonic() - started) * 1000)}, **sql_place(exc))
    return answer_report(view_id, data, request, int((time.monotonic() - started) * 1000))


# ---- compare-site-plan (6.14) ----------------------------------------------
SITE_PLAN_KEY = ("Det_RecordId", "Det_TID4", "Det_TID5")
SITE_PLAN_CONTACTS = ("Det_RespPartyName", "Det_RespPartyOrg", "Det_RespPartyEmail",
                      "Det_ApplicantName", "Det_ApplicantOrg", "Det_ApplicantEmail")
_LIVE_TAIL = "EXEC (@q) AT %s;" % LINKED_SERVER


def site_plan_rows(data):
    """The Details rows of one Site Plan answer, as dicts."""
    import xml.etree.ElementTree as ET  # pylint: disable=import-outside-toplevel
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        raise DiscoveryError("invalid Site Plan answer") from None
    report = sd._SQL_REPORTS["land_use"]
    allowed_ns = (report["ns"],)
    namespace = root.tag[1:].split("}", 1)[0] if root.tag.startswith("{") else ""
    if root.tag.rsplit("}", 1)[-1] != "Report" or (namespace not in allowed_ns and root.get("Name") != report["name"]):
        raise DiscoveryError("invalid Site Plan answer")
    rows = [dict(el.attrib) for el in root.iter() if el.tag.rsplit("}", 1)[-1] == "Details"]
    if any(not all(str(r.get(c, "")).strip() for c in SITE_PLAN_KEY + ("Det_Task",)) for r in rows):
        raise DiscoveryError("Site Plan answer has missing workflow keys or task")
    return rows


def mismatch_kind(copy, live):
    """What kind of difference two values have, never the values: whether
    they differ only in letter case or spacing (SQL Server comparisons ignore
    both, so a check run there cannot see them), and the copy's letter case."""
    squash = " ".join(copy.split()), " ".join(live.split())
    if squash[0] == squash[1]:
        return "spacing only"          # the daily copy writes a lone space for no name
    if copy == "":
        return "copy blank"
    if live == "":
        return "live blank"
    if copy.lower() == live.lower() or squash[0].lower() == squash[1].lower():
        style = ("copy upper" if copy.isupper() else "copy lower" if copy.islower()
                 else "copy title" if squash[0] == squash[0].title() else "copy mixed")
        live_style = ("live upper" if live.isupper() else "live lower" if live.islower()
                      else "live title" if squash[1] == squash[1].title() else "live mixed")
        return "case%s only, %s, %s" % ("" if squash[0].lower() == squash[1].lower() and copy.lower() == live.lower()
                                         else " and spacing", style, live_style)
    words = sorted(squash[0].lower().split()), sorted(squash[1].lower().split())
    if words[0] == words[1]:
        return "same words, other order"
    if set(words[0]) < set(words[1]):
        return "live has extra words"
    if set(words[1]) < set(words[0]):
        return "copy has extra words"
    return "other"


def compare_site_plan(copy_rows, live_rows):
    """Counts only: never a value, record number or name."""
    def keyed(rows):
        out, dup = {}, 0
        for r in rows:
            k = tuple(r.get(c, "") for c in SITE_PLAN_KEY)
            dup += k in out
            out[k] = r
        return out, dup
    if any(not all(str(r.get(c, "")).strip() for c in SITE_PLAN_KEY + ("Det_Task",)) for r in copy_rows + live_rows):
        raise DiscoveryError("Site Plan comparison requires complete workflow keys and task")
    copy, copy_dup = keyed(copy_rows)
    live, live_dup = keyed(live_rows)
    both = [k for k in copy if k in live]
    columns = sorted(set().union(*[r.keys() for r in copy_rows + live_rows]) - set(SITE_PLAN_KEY)) \
        if copy_rows or live_rows else []
    mismatches, added, changed, kinds, spacing, case_only = {}, 0, 0, {}, {}, 0
    for k in both:
        a, b = copy[k], live[k]
        for c in columns:
            x, y = a.get(c, ""), b.get(c, "")
            if x == y:
                continue
            # The page trims every value, so spacing alone is no difference
            # (counted, never a failure). SQL Server comparisons ignore
            # trailing spaces, which hid this from the first mapping check.
            if " ".join(x.split()) == " ".join(y.split()):
                spacing[c] = spacing.get(c, 0) + 1
                continue
            if c in SITE_PLAN_CONTACTS:
                if not x.strip():
                    added += 1
                    continue
                if x.lower() == y.lower():
                    case_only += 1     # Accela's own capitals, kept on purpose (6.15)
                else:
                    changed += 1
            else:
                mismatches[c] = mismatches.get(c, 0) + 1
            kind = mismatch_kind(x, y)
            kinds.setdefault(c, {})[kind] = kinds.setdefault(c, {}).get(kind, 0) + 1

    def order(rows):
        seq = {}
        for r in rows:
            seq.setdefault(r.get("Det_RecordId", ""), []).append(tuple(r.get(c, "") for c in SITE_PLAN_KEY))
        return seq
    co, lo = order(copy_rows), order(live_rows)
    reordered = sum(1 for rid in co if rid in lo and sorted(co[rid]) == sorted(lo[rid]) and co[rid] != lo[rid])
    return {
        "copy_rows": len(copy_rows), "live_rows": len(live_rows),
        "copy_records": len(co), "live_records": len(lo),
        "duplicate_keys": copy_dup + live_dup,
        "only_in_copy": len(copy) - len(both), "only_in_live": len(live) - len(both),
        "matched_rows": len(both),
        "column_mismatches": mismatches,
        "mismatch_kinds": kinds,
        "contact_values_added": added, "contact_values_changed": changed,
        "contact_values_case_only": case_only, "spacing_only": spacing,
        "records_with_new_task_order": reordered,
        "ok": not mismatches and not changed and len(copy) == len(both) == len(live) and not copy_dup + live_dup,
    }


def run_compare_site_plan(against="copy"):
    """Run both Site Plan queries on this PC and compare them (counts only)."""
    live_sql = sd.LAND_USE_LIVE_SQL
    if not live_sql.rstrip().endswith(_LIVE_TAIL):
        raise DiscoveryError("internal: LAND_USE_LIVE_SQL does not end with %s" % _LIVE_TAIL)
    saved = sd.LAND_USE_LIVE_SQL
    started = time.monotonic()
    query = "LAND_USE_SQL"
    try:
        copy_data = sd._run_sql_report("land_use")
        copy_ms = int((time.monotonic() - started) * 1000)
        if against == "copy":
            sd.LAND_USE_LIVE_SQL = live_sql.rstrip()[:-len(_LIVE_TAIL)] + "EXEC (@q);"
        started = time.monotonic()
        query = "LAND_USE_LIVE_SQL"
        live_data = sd._run_sql_report("land_use_live")
        live_ms = int((time.monotonic() - started) * 1000)
    except sd.SSRSError as exc:
        place = sql_place(exc)
        if "sql_error" in place:
            place["sql_error"]["query"] = query
        raise DiscoveryError(_category(exc), place)
    finally:
        sd.LAND_USE_LIVE_SQL = saved
    result = compare_site_plan(site_plan_rows(copy_data), site_plan_rows(live_data))
    result.update({"against": against, "copy_ms": copy_ms, "live_ms": live_ms})
    return result


def main(argv=None, out=None):
    out = out or sys.stdout
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, args in (("search", ("text",)), ("columns", ("schema", "table")), ("keys", ("schema", "table")),
                       ("refs", ("schema", "table")), ("dictionary", ("schema", "table"))):
        p = sub.add_parser(name)
        for a in args:
            p.add_argument(a)
        src = p.add_mutually_exclusive_group(required=True)
        src.add_argument("--fixture", help="synthetic metadata JSON (tests)")
        src.add_argument("--live", action="store_true", help="run the fixed catalog query (city PC)")
        p.add_argument("--linked", action="store_true", help="run it on %s (EXEC ... AT)" % LINKED_SERVER)
    v = sub.add_parser("validate")
    v.add_argument("view")
    src = v.add_mutually_exclusive_group(required=True)
    src.add_argument("--answer", help="an exported answer file")
    src.add_argument("--live", action="store_true")
    v.add_argument("--param", action="append", default=[], help="name=value (repeatable)")
    c = sub.add_parser("compare-site-plan")
    c.add_argument("--live", action="store_true", required=True,
                   help="explicitly execute both fixed queries on the authorized city workstation")
    c.add_argument("--against", choices=("copy", "live"), default="copy",
                   help="copy: live query text on the daily copy (exact); live: on %s" % LINKED_SERVER)
    ns = ap.parse_args(argv)

    def fetch(kind, **values):
        if getattr(ns, "fixture", None):
            return run_fixture(kind, values, ns.fixture)
        return run_live(kind, values, ns.linked)

    try:
        if ns.cmd == "compare-site-plan":
            result = run_compare_site_plan(ns.against)
        elif ns.cmd == "validate":
            result = validate(ns.view, ns.answer, ns.live, ns.param)
        elif ns.cmd == "search":
            result = fetch("search", text=ns.text)
        elif ns.cmd == "dictionary":
            cols = fetch("columns", schema=ns.schema, table=ns.table)
            keys = fetch("keys", schema=ns.schema, table=ns.table)
            refs = fetch("refs", schema=ns.schema, table=ns.table)
            out.write(dictionary_markdown(ns.schema, ns.table, cols, keys, refs))
            return 0
        else:
            result = fetch(ns.cmd, schema=ns.schema, table=ns.table)
    except DiscoveryError as exc:
        out.write("sql_discovery: %s\n" % exc)
        return 2
    out.write(json.dumps(result, indent=2, sort_keys=True) + "\n")
    return 0 if not isinstance(result, dict) or result.get("ok", True) else 1


if __name__ == "__main__":
    sys.exit(main())
