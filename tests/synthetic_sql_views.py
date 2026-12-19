"""Synthetic, test-only database views (roadmap Q1/Q2/Q6). Nothing here is
shipped, nothing names a real table, and every value is obviously fake.

register(sd) adds two views through serve_dashboard.register_database_view,
the same call a real dataset would use, and patches subprocess.run with an
executor that reads the SAME environment PowerShell would (the query text, the
bound parameters and the XML shape) and answers from fixed synthetic rows. So
a request goes through the real handler, parameter checks, binding payload,
cache, answer checks, paging and provenance headers; only the database is
pretend.

    sqlsyn_issued   one row per synthetic issued permit (records; a list)
    sqlsyn_events   one row per synthetic inspection-like event on ONE permit
                    (detail; parameterized by record, paged by Seq)
"""

import base64
import contextlib
import json
import subprocess
from unittest import mock
from xml.sax.saxutils import quoteattr

NS = "DashboardSyntheticFoundation"

ISSUED_SQL = """DECLARE @q nvarchar(max) = N'SELECT RecordID, IssuedDate, Kind FROM dbo.SYNTHETIC_ISSUED
WHERE IssuedDate >= ? AND (? IS NULL OR Kind = ?) ORDER BY RecordID';
EXEC (@q, @p_since, @p_kind, @p_kind) AT ERDBPROD;"""

EVENTS_SQL = """DECLARE @q nvarchar(max) = N'SELECT TOP (?) RecordID, Seq, EventType, EventDate, Result
FROM dbo.SYNTHETIC_EVENTS WHERE RecordID = ? AND (? IS NULL OR Seq > ?) ORDER BY Seq';
EXEC (@q, @p_limit, @p_record, @p_after_1, @p_after_1) AT ERDBPROD;"""

ISSUED_REPORT = {
    "sql": "SYNTH_ISSUED_SQL", "timeout": "SYNTH_TIMEOUT", "linked": "ERDBPROD",
    "ns": NS, "name": "SyntheticIssued", "tablix": "Rows", "prefix": "", "omit_null": True,
    "label": "synthetic issued", "query_name": "SYNTH_ISSUED_SQL", "key": ("RecordID",),
    "why": "Synthetic test view.",
}
EVENTS_REPORT = dict(ISSUED_REPORT, sql="SYNTH_EVENTS_SQL", query_name="SYNTH_EVENTS_SQL",
                     name="SyntheticEvents", label="synthetic events", key=("RecordID", "Seq"))

BUDGET = {"max_rows": 500, "max_bytes": 256 * 1024, "max_value_chars": 400}

ISSUED_VIEW = {
    "report": "sqlsyn_issued", "freshness": "live", "need_rows": False, "schema": 1,
    "role": "records", "load": "on demand", "probe": None, "test_only": True,
    "acceptance": "none yet",
    "required": ("RecordID", "IssuedDate"), "columns": ("Kind",),
    "grain": "one row per synthetic issued permit",
    "scope": "synthetic permits issued on or after the requested date",
    "params": (
        {"name": "since", "type": "date", "required": True, "min": "2020-01-01", "max": "2030-12-31"},
        {"name": "kind", "type": "enum", "values": ("BLD", "ZON")},
    ),
    "payload": BUDGET,
}
EVENTS_VIEW = {
    "report": "sqlsyn_events", "freshness": "live", "need_rows": False, "schema": 1,
    "role": "detail", "load": "per record", "probe": None, "test_only": True,
    "acceptance": "none yet",
    "required": ("RecordID", "Seq", "EventType"), "columns": ("EventDate", "Result"),
    "grain": "one row per synthetic event on one permit",
    "scope": "every synthetic event on the requested permit, in sequence order",
    "params": (
        {"name": "limit", "type": "int", "min": 1, "max": 50, "default": 3},
        {"name": "record", "type": "record", "required": True, "max_len": 30},
        {"name": "after", "type": "cursor"},
    ),
    "paging": {"keys": ("Seq",), "cursor": "after", "limit": "limit"},
    "payload": BUDGET,
}

# Asking for this permit's events fails (a failure must stay in its own slot).
FAILING_RECORDS = ("ZON-2099-00003",)

ISSUED_ROWS = [
    {"RecordID": "BLD-2099-00001", "IssuedDate": "2026-11-02", "Kind": "BLD"},
    {"RecordID": "BLD-2099-00002", "IssuedDate": "2026-11-20", "Kind": "BLD"},
    {"RecordID": "ZON-2099-00003", "IssuedDate": "2026-12-01", "Kind": "ZON"},
    {"RecordID": "BLD-2099-00004", "IssuedDate": "2026-12-03"},
]
EVENT_ROWS = {
    "BLD-2099-00001": [{"RecordID": "BLD-2099-00001", "Seq": "%03d" % n, "EventType": "Example Check %d" % n,
                        "EventDate": "2026-11-%02dT09:00:00" % (2 + n), "Result": "Passed" if n % 2 else "Partial"}
                       for n in range(1, 8)],
    "BLD-2099-00002": [{"RecordID": "BLD-2099-00002", "Seq": "001", "EventType": "Example Check 1"}],
}


def _xml(report, rows):
    body = "".join("<Details %s />" % " ".join("%s=%s" % (k, quoteattr(v)) for k, v in row.items())
                   for row in rows)
    return ('<?xml version="1.0" encoding="utf-8"?><Report xmlns="%s" Name="%s" DashboardSource="database">'
            '<%s><Details_Collection>%s</Details_Collection></%s></Report>'
            % (report["ns"], report["name"], report["tablix"], body, report["tablix"])).encode("utf-8")


class Executor:
    """Stands in for powershell.exe: answers from the synthetic rows using
    exactly what _run_sql_report put in the environment."""

    def __init__(self):
        self.calls = []
        self.fail_with = None           # e.g. "ERR:500:Conversion failed for 'BLD-2099-00001'"

    def __call__(self, cmd, capture_output=True, timeout=None, env=None, creationflags=0):
        sql = base64.b64decode(env["REPORT_SQL_B64"]).decode("utf-8")
        raw = env.get("REPORT_SQL_PARAMS_B64")
        params = json.loads(base64.b64decode(raw)) if raw else []
        self.calls.append({"sql": sql, "params": params, "name": env["REPORT_XML_NAME"]})
        if self.fail_with:
            return subprocess.CompletedProcess(cmd, 0, self.fail_with.encode("utf-8"), b"")
        values = {p["n"]: p["v"] for p in params}
        if env["REPORT_XML_NAME"] not in (ISSUED_REPORT["name"], EVENTS_REPORT["name"]):
            # Any other (shipped) view: a valid, empty answer of its own shape.
            other = {"ns": env["REPORT_XML_NS"], "name": env["REPORT_XML_NAME"], "tablix": env["REPORT_XML_TABLIX"]}
            return subprocess.CompletedProcess(cmd, 0, b"OK:" + base64.b64encode(_xml(other, [])), b"")
        if values.get("@p_record") in FAILING_RECORDS:
            return subprocess.CompletedProcess(cmd, 0, b"ERR:500:Synthetic failure for this permit", b"")
        if env["REPORT_XML_NAME"] == ISSUED_REPORT["name"]:
            rows = [r for r in ISSUED_ROWS if r["IssuedDate"] >= values["@p_since"]
                    and (values["@p_kind"] is None or r.get("Kind") == values["@p_kind"])]
            report = ISSUED_REPORT
        else:
            after = values["@p_after_1"]
            rows = [r for r in EVENT_ROWS.get(values["@p_record"], []) if after is None or r["Seq"] > after]
            # Match the query's literal TOP (?) value. Adding a row here
            # would hide a missing overflow probe in the real SQL binding.
            rows = rows[:int(values["@p_limit"])]
            report = EVENTS_REPORT
        data = _xml(report, rows)
        return subprocess.CompletedProcess(cmd, 0, b"OK:" + base64.b64encode(data), b"")


@contextlib.contextmanager
def register(sd, executor=None, fake_database=True):
    """Register both synthetic views and (unless fake_database is False, for
    the Windows PowerShell self-test) fake the database for the block."""
    executor = executor or Executor()
    run = executor if fake_database else sd.subprocess.run
    with mock.patch.object(sd, "SYNTH_ISSUED_SQL", ISSUED_SQL, create=True), \
         mock.patch.object(sd, "SYNTH_EVENTS_SQL", EVENTS_SQL, create=True), \
         mock.patch.object(sd, "SYNTH_TIMEOUT", 10, create=True), \
         mock.patch.object(sd.subprocess, "run", run):
        undo = [sd.register_database_view("sqlsyn_issued", dict(ISSUED_VIEW), dict(ISSUED_REPORT))]
        try:
            undo.append(sd.register_database_view("sqlsyn_events", dict(EVENTS_VIEW), dict(EVENTS_REPORT)))
            yield executor
        finally:
            for step in reversed(undo):
                step()
