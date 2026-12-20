"""Which source answers a report, and whether a database answer may be used.

Refactoring plan R6 (7.14): moved out of serve_dashboard.py unchanged.
Standard library only; ships beside the server in every release
(tools/make_release.py). Nothing here starts a program or reads a setting:
the server passes in the functions that fetch (looked up by name at call
time, so tests can replace them on the server) and the source setting, and
tests/test_source_fallback.py checks every order and failure on its own.

The rule behind every source setting (roadmap A5):
  "database"  the database only; whatever it says is the answer.
  "auto"      the database, then the report server once if the database
              fails or its answer breaks the source's contract.
  otherwise   the report server only.
Site Plan's database step is itself two tries (6.14): live Accela data, then
the daily copy.
"""
import io
import logging
import xml.etree.ElementTree as ET

import source_requests

SSRSError = source_requests.SSRSError

log = logging.getLogger("permit_dashboard")


def report_not_published(exc):
    """Did the report server say the report does not exist (as opposed to
    failing to run it)? SSRS answers rsItemNotFound with HTTP 500 or 404."""
    return exc.http_code == 404 or "rsItemNotFound" in (exc.message or "")


def tag_namespace(tag):
    """The namespace of an ElementTree tag ("{ns}name"), or ""."""
    return tag[1:].split("}", 1)[0] if tag.startswith("{") else ""


def hold_row_to_budget(el, rows, budget, label, limit_hint):
    """Refuse the whole answer (413) once a row is past the view's row budget
    or carries a value longer than its value budget (UTF-16 units, as the
    browser and SqlClient count them). limit_hint(label) is what it says."""
    if budget.get("max_rows") and rows > budget["max_rows"]:
        raise SSRSError(413, limit_hint(label))
    limit = budget.get("max_value_chars")
    if limit and any(len(v) > limit or (not v.isascii() and len(v.encode("utf-16-le")) > 2 * limit)
                     for v in el.attrib.values()):
        raise SSRSError(413, limit_hint(label))


def report_rows(data, required, budget, label, limit_hint):
    """What report-shaped XML holds: (rows, names, root, bad_rows, foreign_rows). rows counts
    <Details> elements by name in any namespace; names is every attribute name
    seen on them, plus any the root declares in DashboardColumns (7.30; the
    database writer lists every column there, NULL or not); root is (namespace, local name, Name attribute) of the
    document element; bad_rows counts rows missing any `required` attribute or
    carrying it empty; foreign_rows counts Details outside the root namespace.
    None when it is not XML at all.

    A substring test is not enough: the database serializer always writes a
    <Details_Collection> wrapper, even around zero rows, and "<Details" matches
    it (independent review 2026-12-07, finding 1; roadmap A1)."""
    budget = budget or {}
    if budget.get("max_bytes") and len(data) > budget["max_bytes"]:
        raise SSRSError(413, limit_hint(label))
    rows = bad = foreign = 0
    names = set()
    root = None
    columns_declared = None
    try:
        for event, el in ET.iterparse(io.BytesIO(data), events=("start", "end")):
            if event == "start":
                if root is None:
                    root = (tag_namespace(el.tag), el.tag.rsplit("}", 1)[-1], el.get("Name", ""))
                    declared = el.get("DashboardColumns")
                    if declared is not None:
                        columns_declared = set(declared.split())
                continue
            if el.tag.rsplit("}", 1)[-1] != "Details":
                continue
            rows += 1
            hold_row_to_budget(el, rows, budget, label, limit_hint)
            if tag_namespace(el.tag) != root[0]:
                foreign += 1
            names.update(el.attrib)
            if any(not (el.get(k) or "").strip() for k in required):
                bad += 1
            el.clear()
    except ET.ParseError:
        return None
    if columns_declared is not None:
        # 7.30: the writer's own column list (DashboardColumns) is the
        # schema, so a column NULL on every row is still present.
        names |= columns_declared
    return rows, names, root, bad, foreign


def answer_problem(data, need_rows, required, report, columns, budget, limit_hint):
    """Why a database answer must not be used, or "" when it is fine.
    A small schema contract only (roadmap R8): is it XML, is it this view's
    own document (report: the _SQL_REPORTS entry whose namespace and Name the
    root must carry, or None), does it hold rows when the source is never
    legitimately empty, does EVERY row carry its key (`required`, non-empty),
    and is each optional column present: on at least one row, or (7.30) in
    the column list the database writer puts on the root, so a column that is
    legitimately NULL on every row no longer refuses the answer. Business
    rules stay in the page; NULL optional values are legitimate."""
    seen = report_rows(data, required, budget, report["label"] if report else None, limit_hint)
    if seen is None:
        return "was not readable XML"
    rows, names, root, bad, foreign = seen
    if report is not None:
        if root is None or root[1] != "Report" or (root[0] != report["ns"] or root[2] != report["name"]):
            return "was not the %s document (wrong root or namespace)" % report["label"]
    if foreign:
        return "had rows outside the report namespace"
    if need_rows and not rows:
        return "had no rows"
    if rows and required and not set(required) <= names:
        return "was missing %s" % ", ".join(sorted(set(required) - names))
    if bad:
        return "had %d row%s without %s" % (bad, "" if bad == 1 else "s", ", ".join(required))
    if rows and columns and not set(columns) <= names:
        return "was missing %s" % ", ".join(sorted(set(columns) - names))
    return ""


def from_source(source, from_database, from_report, label, problem):
    """The answer under one source setting (see the module docstring).
    problem(data) says why a database answer breaks the source's contract
    ("" when it is fine); on "auto" that counts as a failure and the report
    server is tried once. "database" returns whatever the database said; the
    page reports it."""
    if source == "database":
        return from_database()
    if source != "auto":
        return from_report()
    try:
        data = from_database()
        why = problem(data)
        if not why:
            return data
        log.warning("%s from the database %s; using the report server", label, why)
        db_failure = SSRSError(502, "The answer from the database %s." % why)
    except SSRSError as exc:
        log.warning("%s from the database failed (%s); using the report server",
                    label, exc.http_code)
        db_failure = exc
    try:
        return from_report()
    except SSRSError as exc:
        raise both_sources_failed(label, db_failure, exc)


def both_sources_failed(label, db_failure, report_failure):
    """One error naming both tries, so recovery help can say which source
    failed and why (roadmap A5). An unpublished report (Site Plan) is not the
    interesting failure: the database's code and advice come first then."""
    lead = db_failure if report_not_published(report_failure) else report_failure
    message = ("%s could not be loaded from the database or from the report server.\n\n"
               "Database: %s\n\nReport server: %s"
               % (label, db_failure.message.strip(), report_failure.message.strip()))
    return SSRSError(lead.http_code, message)


def live_then_copy(live, copy, problem):
    """Site Plan rows from the database (6.14): live Accela data first, then
    the daily copy if the live query fails or its answer breaks the source
    contract (problem(data), "" when fine). Return (answer, freshness):
    "live" for the live answer, "unknown" for the copy. The copy's failure is
    raised (its error says what to do); the live one is only logged."""
    try:
        data = live()
        why = problem(data)
        if not why:
            return data, "live"
        log.warning("Site Plan from live Accela data %s; using the daily copy", why)
    except SSRSError as exc:
        log.warning("Site Plan from live Accela data failed (%s); using the daily copy", exc.http_code)
    return copy(), "unknown"
