"""Source contracts, request parameters and page cursors for the database views.

Split out of serve_dashboard.py in 6.54 so the server file stays readable;
serve_dashboard.py re-exports every name here, so callers and tests still use
serve_dashboard.<name>. This module never imports serve_dashboard (it runs as
__main__, and a second import would make a second copy of its state): the
registries it checks are handed over with use_registries().
Standard library only, like the server.
"""

import base64
import binascii
import datetime
import hashlib
import hmac
import json
import re
import secrets
import unicodedata
import urllib.parse

# The registries the checks below read. serve_dashboard.py owns them
# (DATABASE_VIEWS and _SQL_REPORTS) and hands the same dict objects over with
# use_registries() as it loads, so views added later by
# register_database_view, and test changes made in place, are seen here too.
# A report names its query (and timeout) as a serve_dashboard setting, so the
# server's own namespace is handed over too: the query is looked up when it is
# checked, as the server does when it runs it (tests replace it there).
_views = {}
_reports = {}
_server_names = {}


def use_registries(views, reports, server_names):
    global _views, _reports, _server_names
    _views, _reports, _server_names = views, reports, server_names


class SSRSError(Exception):
    """An error fetching any data source (the name is historical), carrying the
    HTTP status to return to the browser."""

    def __init__(self, http_code, message, sql_number=None, sql_line=None):
        super().__init__(message)
        self.http_code = http_code
        self.message = message
        # Roadmap DEV2 (6.28): SQL Server's error number and the line in the
        # batch, when the database said so. Numbers only; the developer kit
        # reports them, staff messages do not.
        self.sql_number = sql_number
        self.sql_line = sql_line


# -- Source contracts (roadmap Q1, 6.00) -------------------------------------
# One place says what every database view's registration must hold, so a new
# dataset is added by registering a query, a contract and the page's
# descriptor, and nothing generic needs a branch for its id. Each fact has
# ONE owner (docs/SQL_SOURCE_RECIPE.md): the query in report_scripts.py, its
# execution and XML shape in _SQL_REPORTS, its contract here, the page's
# parsing in its REPORT_SOURCES descriptor. Facts both sides need (schema,
# grain, scope, keys, parameters, URL, namespace) are generated into
# docs/SOURCE_MANIFEST.json (tools/source_manifest.py) and checked against the
# page by tests on both sides, so they cannot drift.
#   role        records    - the source adds records to a list
#               enrichment - adds facts to records other sources list
#               history    - events about records, loaded on demand
#               detail     - one record's (or one scope's) facts, per request
#   load        with section / on demand / per record
#   params      declared request parameters (roadmap Q2; QUERY_PARAMETER_TYPES)
#   paging      None, or {"keys": (row attributes in order), "cursor": name,
#               "limit": name}: keyset paging over a stable order (Q5)
#   payload     row / byte / value budget; required for parameterized views
#   probe       the DB_PROBES entry --diagnose --database checks it with
#               (None only for a test-only view)
#   acceptance  the staff acceptance item covering its meaning, or "none yet"
#   deprecated  None, or what replaces it
SOURCE_ROLES = ("records", "enrichment", "history", "detail")
SOURCE_LOADS = ("with section", "on demand", "per record")
SOURCE_FRESHNESS = ("live", "daily copy", "unknown")
SOURCE_CONTRACT = {
    # field: (required, check, what it must be)
    "report": (True, lambda v: v in _reports, "an _SQL_REPORTS id"),
    "freshness": (True, lambda v: v in SOURCE_FRESHNESS, "one of %s" % ", ".join(SOURCE_FRESHNESS)),
    "need_rows": (True, lambda v: isinstance(v, bool), "True or False"),
    "schema": (True, lambda v: isinstance(v, int) and not isinstance(v, bool) and v >= 1, "a whole number from 1"),
    "role": (True, lambda v: v in SOURCE_ROLES, "one of %s" % ", ".join(SOURCE_ROLES)),
    "load": (True, lambda v: v in SOURCE_LOADS, "one of %s" % ", ".join(SOURCE_LOADS)),
    "required": (True, lambda v: isinstance(v, tuple) and bool(v) and all(_is_column(c) for c in v),
                 "a non-empty tuple of column names (the row key)"),
    "grain": (True, lambda v: isinstance(v, str) and bool(v.strip()), "a sentence: what one row is"),
    "scope": (True, lambda v: isinstance(v, str) and bool(v.strip()), "a sentence: what an answer covers"),
    "probe": (True, lambda v: v is None or (isinstance(v, str) and v.startswith("db_")), "a DB_PROBES name"),
    "acceptance": (True, lambda v: isinstance(v, str) and bool(v.strip()), "an acceptance item, or \"none yet\""),
    "columns": (False, lambda v: isinstance(v, tuple) and all(_is_column(c) for c in v), "a tuple of column names"),
    "params": (False, lambda v: isinstance(v, tuple), "a tuple of parameter definitions"),
    "paging": (False, lambda v: v is None or isinstance(v, dict), "None or a paging definition"),
    "payload": (False, lambda v: isinstance(v, dict) and set(v) <= {"max_rows", "max_bytes", "max_value_chars"}
                and all(isinstance(n, int) and not isinstance(n, bool) and n > 0 for n in v.values()), "a row/byte/value budget"),
    "bounds": (False, lambda v: isinstance(v, dict), "the query's own hard bounds"),
    "deprecated": (False, lambda v: v is None or isinstance(v, str), "None or what replaces it"),
    "test_only": (False, lambda v: v is True, "True (registered by a test, never shipped)"),
    # 6.70: a view the server itself reads (the Inspections routes feed the
    # derived /arrival_predictions.json); the page never asks for it.
    "reader": (False, lambda v: v == "server", "\"server\" (read by the server, not the page)"),
    # 6.89: a companion's coverage of the records view it fills in: which
    # view, and whether EVERY record there must have a row here. The
    # developer kit's audit --live counts records it misses or adds.
    "covers": (False, lambda v: isinstance(v, dict) and set(v) == {"view", "every"} and isinstance(v["view"], str)
               and isinstance(v["every"], bool), "{\"view\": a view id, \"every\": True or False}"),
}


def _is_column(name):
    return isinstance(name, str) and re.match(r"^[A-Za-z][A-Za-z0-9_]{0,63}$", name) is not None


def source_contract_problems(view_id, spec):
    """Everything wrong with one database view's registration, as sentences
    (an empty list when it is complete). Parameter, paging and binding rules
    are checked too (query_parameter_problems)."""
    problems = []
    if not isinstance(view_id, str) or not re.match(r"^[a-z][a-z0-9_]{0,40}$", view_id):
        problems.append("the view id must be lower-case letters, digits and _")
    for field, (needed, check, what) in SOURCE_CONTRACT.items():
        if field not in spec:
            if needed:
                problems.append("%s is missing (%s)" % (field, what))
            continue
        try:
            ok = check(spec[field])
        except Exception:  # pylint: disable=broad-except
            ok = False
        if not ok:
            problems.append("%s must be %s" % (field, what))
    for field in spec:
        if field not in SOURCE_CONTRACT:
            problems.append("%s is not a contract field" % field)
    if spec.get("probe") is None and not spec.get("test_only"):
        problems.append("probe is required: --diagnose --database must be able to check this view")
    if not problems:
        problems.extend(query_parameter_problems(view_id, spec))
    return problems


# -- Typed, bound request parameters (roadmap Q2, 6.00) ----------------------
# A view may declare parameters; the page then asks for /db/<id>.xml?name=value.
# Only declared names are accepted, each once; every value is checked and
# normalized HERE, before PowerShell starts, and reaches SQL Server only as a
# typed SqlClient parameter (@p_<name>, explicit SqlDbType and length). Values
# never become SQL text: on a linked server the remote text keeps "?" markers
# and EXEC (@q, @p_a, @p_b) AT <server> passes the bound values on, which is
# SQL Server's own parameter route through a linked server (the remote hop is
# bound too; concatenating values into @q would fail binding_problems). Names,
# types and limits are release code, so a request can choose WHICH declared
# value, never which column, table, server or sort expression: a sort order is
# an "enum" naming one of the query's own fixed variants.
#   type      record  a permit/record number: letters, digits and "-", upper-cased
#             text    literal text (search): NFC, trimmed, no control characters.
#                     The query must compare it literally (CHARINDEX), not as a
#                     LIKE pattern, so "%" and "_" are just characters.
#             enum    one of "values"
#             date    a calendar date YYYY-MM-DD (no time and no time zone: a
#                     city business date), between "min" and "max"
#             int     a whole number between "min" and "max"
#             cursor  a page position the server itself issued (paging)
#   required  a missing required parameter is refused. A missing optional one
#             takes "default", or binds SQL NULL when there is none. An EMPTY
#             value (name=) is refused: a request cannot ask for NULL.
#   max_len   longest text / record value (characters after normalizing)
QUERY_PARAMETER_TYPES = {
    "record": "NVarChar", "text": "NVarChar", "enum": "NVarChar",
    "date": "Date", "int": "Int", "cursor": None,
}
QUERY_PARAMETER_FIELDS = {"name", "type", "required", "default", "max_len", "values", "min", "max"}
QUERY_STRING_MAX_CHARS = 1024
QUERY_PARAMETERS_MAX = 12
CURSOR_MAX_CHARS = 512
_PARAM_NAME = re.compile(r"^[a-z][a-z0-9_]{0,30}$")
_RECORD_VALUE = re.compile(r"^[A-Z0-9][A-Z0-9-]*$")
_DATE_VALUE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_INT_VALUE = re.compile(r"^-?\d{1,9}$")
_CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f]")


class ParameterError(Exception):
    """A request's parameters were refused. The message names the parameter,
    never its value (values can be permit numbers or staff names)."""


def _param_defs(spec):
    """The view's declared parameters (a paged view declares its position
    parameters among them)."""
    return tuple(spec.get("params", ()))


def _bounded_int(value):
    """A real int (not a bool, which Python counts as one)."""
    return isinstance(value, int) and not isinstance(value, bool)


def _length_problem(d):
    if not (isinstance(d.get("max_len"), int) and 1 <= d["max_len"] <= 200):
        return "needs max_len (1-200)"
    return None


def _enum_problem(d):
    values = d.get("values")
    if not (isinstance(values, tuple) and values
            and all(isinstance(v, str) and v and _utf16_length(v) <= 60 for v in values)):
        return "needs a tuple of values"
    return None


def _int_problem(d):
    if not (_bounded_int(d.get("min")) and _bounded_int(d.get("max")) and d["min"] <= d["max"]):
        return "needs min and max"
    return None


def _date_problem(d):
    try:
        low = datetime.date.fromisoformat(d.get("min", "1900-01-01"))
        high = datetime.date.fromisoformat(d.get("max", "2100-12-31"))
        if low > high:
            raise ValueError("reversed dates")
    except (ValueError, TypeError):
        return "needs real, ordered date bounds"
    return None


def _cursor_problem(d):
    if d.get("required") or "default" in d:
        return "(a page position) cannot be required or have a default"
    return None


# The bounds each parameter type must declare. Each check returns the end of
# the problem sentence ("parameter <name> ...") or None. The cursor check runs
# after the default check, as it always has, so problem lists keep their order.
_TYPE_BOUND_CHECKS = {
    "record": _length_problem, "text": _length_problem,
    "enum": _enum_problem, "int": _int_problem, "date": _date_problem,
}


def _definition_problems(d, names):
    """Problems with one parameter definition. Adds its name to names (to
    catch a name declared twice) once the name itself is acceptable."""
    if not isinstance(d, dict) or not set(d) <= QUERY_PARAMETER_FIELDS:
        return ["a parameter definition has unknown fields"]
    problems = []
    name, kind = d.get("name"), d.get("type")
    if "required" in d and not isinstance(d["required"], bool):
        problems.append("parameter required must be True or False")
    if not isinstance(name, str) or not _PARAM_NAME.match(name):
        return problems + ["parameter names must be lower-case letters, digits and _"]
    if name in names:
        problems.append("parameter %s is declared twice" % name)
    names.append(name)
    if kind not in QUERY_PARAMETER_TYPES:
        return problems + ["parameter %s has an unknown type" % name]
    check = _TYPE_BOUND_CHECKS.get(kind)
    problem = check(d) if check else None
    if problem:
        problems.append("parameter %s %s" % (name, problem))
    if "default" in d and d["default"] is not None:
        try:
            _normalize_param(d, str(d["default"]))
        except ParameterError:
            problems.append("parameter %s has an invalid default" % name)
    if kind == "cursor" and _cursor_problem(d):
        problems.append("parameter %s %s" % (name, _cursor_problem(d)))
    return problems


def _paging_problems(spec, params):
    """Problems with a view's paging: its keys, its one cursor and its limit."""
    paging = spec.get("paging")
    cursors = [d["name"] for d in params if isinstance(d, dict) and d.get("type") == "cursor"]
    if paging is None:
        return ["a cursor parameter needs a paging definition"] if cursors else []
    problems = []
    keys, cursor, limit = paging.get("keys"), paging.get("cursor"), paging.get("limit")
    if set(paging) != {"keys", "cursor", "limit"} or not (isinstance(keys, tuple) and keys
                                                            and all(k in spec.get("required", ()) for k in keys)):
        problems.append("paging needs keys (part of the row key), cursor and limit")
    if cursors != [cursor]:
        problems.append("paging's cursor must be the view's one cursor parameter")
    if not any(isinstance(d, dict) and d.get("name") == limit and d.get("type") == "int" for d in params):
        problems.append("paging's limit must be a declared int parameter")
    return problems


def query_parameter_problems(view_id, spec):
    """Problems with a view's declared parameters, paging and query binding."""
    problems = []
    params = _param_defs(spec)
    names = []
    for d in params:
        problems.extend(_definition_problems(d, names))
    if len(names) > QUERY_PARAMETERS_MAX:
        problems.append("a view may declare at most %d parameters" % QUERY_PARAMETERS_MAX)
    problems.extend(_paging_problems(spec, params))
    if params and set(spec.get("payload") or {}) != {"max_rows", "max_bytes", "max_value_chars"}:
        problems.append("a parameterized view needs a complete payload budget (max_rows, max_bytes, max_value_chars)")
    paging = spec.get("paging")
    if paging and not problems:
        page_limit = next(d for d in params if d["name"] == paging["limit"])
        if page_limit["min"] < 1 or page_limit["max"] + 1 > spec["payload"]["max_rows"]:
            problems.append("paging needs positive limits and room for its overflow row in max_rows")
    if not problems and params and spec.get("report") in _reports:
        report = _reports[spec["report"]]
        sql = _server_names.get(report["sql"])
        if isinstance(sql, str):
            problems.extend(binding_problems(sql, bound_parameter_names(spec), report.get("linked")))
    return problems


def bound_parameter_names(spec):
    """The SQL parameter names a view's query receives, in order: @p_<name>
    for each parameter, and @p_after_1..n (the keyset) for a cursor."""
    out = []
    paging = spec.get("paging") or {}
    for d in _param_defs(spec):
        if d["type"] == "cursor":
            out.extend("@p_after_%d" % (i + 1) for i in range(len(paging.get("keys", ()))))
        else:
            out.append("@p_" + d["name"])
    return out


_REMOTE_EXEC = re.compile(r"EXEC\s*\(\s*@q\s*((?:,\s*@p_\w+\s*)*)\)\s*AT\s+(\w+)\s*;\s*$", re.I)
_REMOTE_TEXT = re.compile(r"DECLARE\s+@q\s+nvarchar\(max\)\s*=\s*N'((?:[^']|'')*)'\s*;", re.I | re.S)


def binding_problems(sql, names, linked=None):
    """Static proof that a parameterized query binds its values and never
    builds SQL from them. Local query: each @p_ name is used and never joined
    to text with "+". Linked server: the remote text (DECLARE @q ... = N'...')
    uses only "?" markers, one per argument, and is run by
    EXEC (@q, @p_..., ...) AT <linked> passing every declared parameter (first
    uses in declared order)."""
    problems = []
    if re.search(r"\+\s*@p_|@p_\w+\s*\+", sql):
        problems.append("a parameter is joined to SQL text with +; bind it instead")
    if re.search(r"sp_executesql|EXEC\s*\(\s*@(?!q\b)|EXECUTE\s*\(", sql, re.I):
        problems.append("only the fixed EXEC (@q, ...) AT form may run dynamic SQL")
    if not linked:
        for name in names:
            if not re.search(re.escape(name) + r"\b", sql):
                problems.append("%s is declared but the query never uses it" % name)
        if re.search(r"\bAT\s+\w+\s*;", sql) or "?" in sql:
            problems.append("a local query uses @p_ names, not ? markers or a linked server")
        return problems
    text = _REMOTE_TEXT.search(sql)
    run = _REMOTE_EXEC.search(sql.strip())
    if not text or not run:
        return problems + ["a linked-server query must DECLARE @q nvarchar(max) = N'...' and end with EXEC (@q, ...) AT %s;" % linked]
    if run.group(2).upper() != linked.upper():
        problems.append("the query runs AT %s, not the registered %s" % (run.group(2), linked))
    # One argument per ? marker, in marker order. A value used twice remotely
    # (x IS NULL OR col = x) is passed twice; every declared name is passed,
    # nothing else is, and first uses follow the declared order.
    args = re.findall(r"@p_\w+", run.group(1))
    first = list(dict.fromkeys(args))
    if first != list(names):
        problems.append("EXEC AT must pass %s (first uses in that order)" % (", ".join(names) or "no parameters"))
    remote = text.group(1)
    if "@p_" in remote:
        problems.append("the remote text names @p_ parameters; use ? markers")
    if remote.count("?") != len(args):
        problems.append("the remote text has %d ? markers for %d arguments" % (remote.count("?"), len(args)))
    return problems


def _utf16_length(value):
    """SqlClient/browser string units, including supplementary characters."""
    try:
        return len(value.encode("utf-16-le")) // 2
    except UnicodeEncodeError:
        raise ParameterError("text contains an invalid Unicode character")


def _normal_record(d, raw):
    v = raw.strip().upper()
    if not v or len(v) > d["max_len"] or not _RECORD_VALUE.match(v):
        raise ParameterError("%s is not a permit or record number" % d["name"])
    return v


def _normal_text(d, raw):
    v = unicodedata.normalize("NFC", raw).strip()
    if not v or _CONTROL_CHARS.search(v):
        raise ParameterError("%s is empty or holds control characters" % d["name"])
    if _utf16_length(v) > d["max_len"]:
        raise ParameterError("%s is longer than %d characters" % (d["name"], d["max_len"]))
    return v


def _normal_enum(d, raw):
    if raw not in d["values"]:
        raise ParameterError("%s is not one of its allowed values" % d["name"])
    return raw


def _normal_date(d, raw):
    name = d["name"]
    if not _DATE_VALUE.match(raw):
        raise ParameterError("%s is not a date (YYYY-MM-DD)" % name)
    try:
        day = datetime.date.fromisoformat(raw)
    except ValueError:
        raise ParameterError("%s is not a real calendar date" % name)
    low = datetime.date.fromisoformat(d.get("min", "1900-01-01"))
    high = datetime.date.fromisoformat(d.get("max", "2100-12-31"))
    if not low <= day <= high:
        raise ParameterError("%s is outside its allowed dates" % name)
    return day.isoformat()


def _normal_int(d, raw):
    name = d["name"]
    if not _INT_VALUE.match(raw):
        raise ParameterError("%s is not a whole number" % name)
    n = int(raw)
    if not d["min"] <= n <= d["max"]:
        raise ParameterError("%s is outside %d-%d" % (name, d["min"], d["max"]))
    return str(n)


def _normal_cursor(d, raw):
    if len(raw) > CURSOR_MAX_CHARS or not re.match(r"^[A-Za-z0-9_-]+$", raw):
        raise ParameterError("%s is not a page position this dashboard issued" % d["name"])
    return raw


_NORMALIZERS = {
    "record": _normal_record, "text": _normal_text, "enum": _normal_enum,
    "date": _normal_date, "int": _normal_int, "cursor": _normal_cursor,
}


def _normalize_param(d, raw):
    """One value, checked and normalized for its declared type (a string, or
    raise ParameterError). Never echoes the value."""
    if raw == "":
        raise ParameterError("%s has no value" % d["name"])
    normal = _NORMALIZERS.get(d["type"])
    if normal is None:
        raise ParameterError("%s has an unknown type" % d["name"])
    return normal(d, raw)


class ViewRequest:
    """One validated request for a database view: its canonical scope (the
    normalized values in declared order, defaults included) and what is bound.
    Two requests with the same scope are the same request (shared cache and
    single flight); any difference is a different request (roadmap Q5)."""

    def __init__(self, view_id, values, keyset=None):
        self.view_id = view_id
        self.values = tuple(values)            # ((name, value-or-None), ...) declared order
        self.keyset = tuple(keyset or ())      # a cursor's decoded key values

    @property
    def scope(self):
        """The canonical query string (values included): the answer's
        DashboardScope, and what the page compares with its own request."""
        return urllib.parse.urlencode([(n, v) for n, v in self.values if v is not None],
                                      quote_via=urllib.parse.quote, safe="")

    @property
    def key(self):
        spec = _views[self.view_id]
        return (self.view_id, spec["schema"], self.values)

    def list_scope(self):
        """The scope without the page position: what a cursor is bound to."""
        spec = _views[self.view_id]
        cursor = (spec.get("paging") or {}).get("cursor")
        return urllib.parse.urlencode([(n, v) for n, v in self.values if v is not None and n != cursor],
                                      quote_via=urllib.parse.quote, safe="")

    def bound(self):
        """[{"n": "@p_x", "t": SqlDbType, "s": size, "v": value-or-None}], in
        the order bound_parameter_names gives: what PowerShell binds."""
        spec = _views[self.view_id]
        defs = {d["name"]: d for d in _param_defs(spec)}
        out = []
        for name, value in self.values:
            d = defs[name]
            if d["type"] == "cursor":
                keys = (spec.get("paging") or {}).get("keys", ())
                keyset = self.keyset or (None,) * len(keys)
                for i, k in enumerate(keyset):
                    out.append({"n": "@p_after_%d" % (i + 1), "t": "NVarChar", "s": 400, "v": k})
                continue
            kind = d["type"]
            size = d.get("max_len") or (max(_utf16_length(v) for v in d["values"]) if kind == "enum" else 0)
            if value is not None and name == (spec.get("paging") or {}).get("limit"):
                # SQL TOP receives the displayed limit PLUS one overflow row.
                # Canonical scope and displayed page size remain unchanged.
                value = str(int(value) + 1)
            out.append({"n": "@p_" + name, "t": QUERY_PARAMETER_TYPES[kind], "s": size, "v": value})
        return out

    def redact(self, text):
        """`text` with every bound value replaced by [value]: driver messages
        can quote a value ("Conversion failed when converting ... 'X'")."""
        for _name, value in sorted(self.values, key=lambda nv: -len(nv[1] or "")):
            if value and len(value) >= 2:
                text = text.replace(value, "[value]")
        for value in self.keyset:
            if value and len(value) >= 2:
                text = text.replace(value, "[value]")
        return text


_CURSOR_SECRET = secrets.token_bytes(32)


def _cursor_digest(view_id, list_scope):
    spec = _views[view_id]
    raw = "%s|%d|%s" % (view_id, spec["schema"], list_scope)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]


def make_cursor(request, keyset):
    """The page position after the row whose key values are `keyset`, bound to
    this request's list scope: a position from another list, filter or format
    version is refused rather than silently skipping or repeating rows."""
    body = {"s": _cursor_digest(request.view_id, request.list_scope()), "k": list(keyset)}
    raw = json.dumps(body, separators=(",", ":"), ensure_ascii=True).encode("ascii")
    body["m"] = hmac.new(_CURSOR_SECRET, raw, hashlib.sha256).hexdigest()
    token = base64.urlsafe_b64encode(json.dumps(body, separators=(",", ":")).encode("ascii")).decode("ascii").rstrip("=")
    if len(token) > CURSOR_MAX_CHARS:
        raise SSRSError(502, "The paging key exceeds the supported cursor size. Ask the maintainer to review this source's paging keys.")
    return token


def _given_values(defs, query):
    """The request's name=value pairs as a dict, refusing unknown and repeated
    names (before any value is looked at)."""
    if len(query) > QUERY_STRING_MAX_CHARS:
        raise ParameterError("the request is too long")
    try:
        pairs = urllib.parse.parse_qsl(query, keep_blank_values=True, strict_parsing=bool(query),
                                       encoding="utf-8", errors="strict",
                                       max_num_fields=len(defs) + 1)
    except (ValueError, UnicodeDecodeError):
        raise ParameterError("the request's parameters could not be read")
    by_name = {d["name"]: d for d in defs}
    given = {}
    for name, raw in pairs:
        if name not in by_name:
            raise ParameterError("this view has no parameter called %s" % (name if _PARAM_NAME.match(name) else "that"))
        if name in given:
            raise ParameterError("%s was given more than once" % name)
        given[name] = raw
    return given


def _cursor_keyset(view_id, spec, request, cursor_raw):
    """The key values a page position carries, once it is proven to be one
    this server issued for this same list (its digest and signature)."""
    keys = spec["paging"]["keys"]
    try:
        padded = cursor_raw + "=" * (-len(cursor_raw) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("ascii"))
    except (ValueError, UnicodeDecodeError, binascii.Error):
        raise ParameterError("%s is not a page position this dashboard issued" % spec["paging"]["cursor"])
    if (not isinstance(data, dict) or data.get("s") != _cursor_digest(view_id, request.list_scope())
            or not isinstance(data.get("k"), list) or len(data["k"]) != len(keys)
            or not all(isinstance(k, str) and 0 < len(k) <= 400 for k in data["k"])):
        raise ParameterError("the page position belongs to a different list or version; start again from the first page")
    raw = json.dumps({"s": data["s"], "k": data["k"]}, separators=(",", ":"), ensure_ascii=True).encode("ascii")
    expected = hmac.new(_CURSOR_SECRET, raw, hashlib.sha256).hexdigest()
    if not isinstance(data.get("m"), str) or not hmac.compare_digest(data["m"], expected):
        raise ParameterError("the page position is invalid or belongs to an earlier session; start again from the first page")
    return data["k"]


def parse_view_request(view_id, query):
    """Validate a request's query string for a registered view and return its
    ViewRequest, or raise ParameterError (before anything runs)."""
    spec = _views[view_id]
    defs = _param_defs(spec)
    given = _given_values(defs, query)
    values = []
    cursor_raw = None
    for d in defs:
        name = d["name"]
        if name in given:
            value = _normalize_param(d, given[name])
            if d["type"] == "cursor":
                cursor_raw = value
        elif d.get("required"):
            raise ParameterError("%s is required" % name)
        else:
            value = None if d.get("default") is None else _normalize_param(d, str(d["default"]))
        values.append((name, value))
    request = ViewRequest(view_id, values)
    if cursor_raw is not None:
        request = ViewRequest(view_id, values, _cursor_keyset(view_id, spec, request, cursor_raw))
    return request
