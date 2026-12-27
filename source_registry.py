"""Registering database views and describing every data source.

Refactoring plan R6 (7.13): moved out of serve_dashboard.py unchanged, so the
server keeps start-up, shutdown and HTTP handling. Standard library only;
ships beside the server in every release (tools/make_release.py).

Every function takes the server module (serve_dashboard) as its first
argument and reads the registries and settings from it at call time:
DATABASE_VIEWS, _SQL_REPORTS, DATABASE_VIEW_PATHS, the view caches, and the
query text and timeout each _SQL_REPORTS entry names. A test that replaces a
setting on the server (mock.patch.object(sd, ...)) therefore still changes
what happens here, and tests/test_source_registry.py runs these functions
against a small stand-in for the server.

Database view registration (roadmap Q1, 6.00): every view, shipped or added
by a test, is installed the same way. Its contract is checked, then it gets
its /db/<id>.xml path and a single-flight cache whose wait covers the query
and its PowerShell start-up. A shipped view with an incomplete contract stops
the server at start (and fails the tests) rather than serving half a view.
"""

import math


# The PowerShell start-up and connection margin added to a query's own
# timeout, and the wait of a request queued behind one already fetching.
POWERSHELL_MARGIN_SECONDS = 30
QUEUED_WAIT_SECONDS = 5


def _setting(server, name):
    """A server setting named by a string (an _SQL_REPORTS "sql" or
    "timeout"), or None when the name is not a string or names nothing."""
    return getattr(server, name, None) if isinstance(name, str) else None


def query_timeout(server, report_id):
    """The query's own limit in seconds, from the setting its report names."""
    return getattr(server, server._SQL_REPORTS[report_id]["timeout"])


def answer_budget_seconds(server, report_id):
    """How long one database view answer may take: the query's own limit,
    its PowerShell margin, and the wait for a request that arrives while
    another is fetching."""
    return query_timeout(server, report_id) + POWERSHELL_MARGIN_SECONDS + QUEUED_WAIT_SECONDS


def view_path(server, view_id):
    return server.DATABASE_VIEW_PREFIX + view_id + ".xml"


def new_view_cache(server, view_id, request=None):
    """A single-flight cache for one view (or one scoped request of it)."""
    spec = server.DATABASE_VIEWS[view_id]
    return server._SSRSCache(server.CACHE_TTL_SECONDS, server.ERROR_CACHE_TTL_SECONDS,
                             answer_budget_seconds(server, spec["report"]),
                             func=(lambda: server._fetch_database_view(view_id, request)))


def report_reference_problems(server, spec):
    """The names a view's report gives for its query and deadline must exist
    before anything is published. A missing timeout setting used to raise
    KeyError while the cache was built, after the view's path was already
    registered, so a corrected retry in the same process was refused as a
    duplicate (maintenance plan R1)."""
    report = server._SQL_REPORTS.get(spec.get("report"))
    if not isinstance(report, dict):
        return ["report %r is not a registered SQL report" % (spec.get("report"),)]
    problems = []
    sql = _setting(server, report.get("sql"))
    if not isinstance(sql, str) or not sql.strip():
        problems.append("sql %r does not name fixed query text" % (report.get("sql"),))
    timeout = _setting(server, report.get("timeout"))
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) or timeout <= 0 or (isinstance(timeout, float) and not math.isfinite(timeout)):
        problems.append("timeout %r does not name a positive number of seconds" % (report.get("timeout"),))
    return problems


def install(server, view_id):
    """Check one DATABASE_VIEWS entry, then publish its path and cache.
    Raise ValueError when its contract or references are incomplete."""
    spec = server.DATABASE_VIEWS[view_id]
    problems = server.source_contract_problems(view_id, spec) or report_reference_problems(server, spec)
    if problems:
        raise ValueError("Database view %s is not registered correctly: %s" % (view_id, "; ".join(problems)))
    # Build everything first, then publish: a failure here leaves no path
    # without a cache.
    cache = server._new_view_cache(view_id)
    server.DATABASE_VIEW_PATHS[view_path(server, view_id)] = view_id
    server._database_view_caches[view_id] = cache


def register(server, view_id, spec, sql_report=None):
    """Register one more database view (a test-only or future dataset) through
    the same checks, path, cache and request handling as the shipped ones.
    `sql_report` adds its _SQL_REPORTS entry (named by spec["report"]).
    Returns a function that removes it again. Raise ValueError when the
    contract is incomplete; nothing is left registered then."""
    views, reports = server.DATABASE_VIEWS, server._SQL_REPORTS
    paths, caches = server.DATABASE_VIEW_PATHS, server._database_view_caches
    report_id = spec.get("report")
    if not isinstance(report_id, str) or not report_id.strip():
        raise ValueError("Database view %s requires a report id" % view_id)
    if view_id in views or (sql_report is not None and report_id in reports):
        raise ValueError("Database view %s (or its report) is already registered" % view_id)
    path = view_path(server, view_id)
    if path in paths or view_id in caches:
        raise ValueError("Database view %s is already registered" % view_id)
    if sql_report is not None:
        reports[report_id] = sql_report
    views[view_id] = spec
    try:
        server._install_database_view(view_id)
    except BaseException:
        # Remove only what this attempt added (checked absent above), so a
        # corrected retry works without restarting.
        views.pop(view_id, None)
        paths.pop(path, None)
        caches.pop(view_id, None)
        if sql_report is not None:
            reports.pop(report_id, None)
        raise

    # The same spec can be installed again. Only this installation owns
    # this cache, so a delayed or repeated cleanup cannot evict its successor.
    installed_cache = caches[view_id]

    def unregister():
        if caches.get(view_id) is not installed_cache:
            return
        views.pop(view_id, None)
        paths.pop(path, None)
        caches.pop(view_id, None)
        server._scoped_caches.drop_view(view_id)
        if sql_report is not None:
            reports.pop(report_id, None)
    return unregister


# -- One definition per source (refactoring plan R5, 7.12) ------------------
# Everything the release says about one data source, gathered from the
# registries into one answer: its fixed query (or, for a report endpoint, the
# queries "auto" tries), the fields and key every row must carry, what may be
# missing, how long it may take, when the page loads it, what it fills in,
# its answer limits and the --diagnose check that covers it.
# docs/SOURCE_MANIFEST.json is these definitions written out, and the page's
# REPORT_SOURCES descriptors are checked against them
# (tests/js/source-manifest.test.js), so the two sides cannot drift.

def query_definition(server, report_id):
    report = server._SQL_REPORTS[report_id]
    return {"id": report_id, "query": report["query_name"], "linked": report.get("linked"),
            "namespace": report["ns"], "name": report["name"], "key": tuple(report.get("key", ())),
            "timeout_s": query_timeout(server, report_id)}


def definition(server, source):
    """One source's definition: a DATABASE_VIEWS id, or a REPORT_ENDPOINTS or
    DERIVED_ANSWERS path. Raise KeyError for anything else."""
    if source in server.REPORT_ENDPOINTS:
        return {"kind": "report", "path": source, "schema": server.REPORT_SCHEMA[source],
                "freshness": server.REPORT_PROVENANCE[source][1], "load": "with section",
                "queries": tuple(query_definition(server, q) for q in server.REPORT_QUERIES[source]),
                "report_server_timeout_s": server.SSRS_TIMEOUT,
                "answer_budget_s": server.REPORT_FETCH_BUDGETS[source]}
    if source in server.DERIVED_ANSWERS:
        d = server.DERIVED_ANSWERS[source]
        view = definition(server, d["from"])
        return {"kind": "derived answer", "path": source, "from": d["from"], "schema": d["schema"], "freshness": view["freshness"],
                "load": d["load"], "grain": d["grain"], "scope": d["scope"], "namespace": d["namespace"], "name": d["namespace"],
                "query": view["queries"][0]["query"], "key": tuple(d["key"]), "fields": tuple(d["fields"]),
                "answer_budget_s": view["answer_budget_s"]}
    spec = server.DATABASE_VIEWS[source]
    query = query_definition(server, spec["report"])
    return {"kind": "database view", "id": source, "path": view_path(server, source),
            "schema": spec["schema"], "freshness": spec["freshness"], "role": spec["role"],
            "load": spec["load"], "reader": spec.get("reader", "page"),
            "grain": spec["grain"], "scope": spec["scope"],
            "queries": (query,), "key": query["key"], "required": tuple(spec["required"]),
            "optional": tuple(spec.get("columns", ())), "need_rows": spec["need_rows"],
            "params": tuple(spec.get("params", ())), "paging": spec.get("paging"),
            "payload": spec.get("payload"), "bounds": spec.get("bounds"), "covers": spec.get("covers"),
            "answer_budget_s": answer_budget_seconds(server, spec["report"]),
            "probe": spec["probe"], "acceptance": spec["acceptance"], "deprecated": spec.get("deprecated")}


def definition_problems(server, source):
    """What is inconsistent in one source's definition, as sentences."""
    d = definition(server, source)
    problems = []
    probes = [p[0] if isinstance(p, tuple) else p for p in server.DB_PROBES]
    for q in d["queries"]:
        if not q["key"]:
            problems.append("query %s declares no row key" % q["id"])
    if d["kind"] == "database view":
        if d["probe"] is not None and d["probe"] not in probes:
            problems.append("probe %s is not a --diagnose --database check" % d["probe"])
        if not set(d["key"]) & set(d["required"]):
            problems.append("its row key %s shares nothing with the fields every row must carry" % (d["key"],))
        if set(d["required"]) & set(d["optional"]):
            problems.append("a field cannot be both required and optional")
        if d["covers"] and d["covers"]["view"] not in server.DATABASE_VIEWS:
            problems.append("it covers %s, which is not a database view" % d["covers"]["view"])
    else:
        keys = set(q["key"] for q in d["queries"])
        names = set((q["namespace"], q["name"]) for q in d["queries"])
        if len(keys) > 1 or len(names) > 1:
            problems.append("its queries disagree on the row key or answer format")
    return problems
