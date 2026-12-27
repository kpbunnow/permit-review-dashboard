"""City-PC trial of the building plan approval match (SL2 to SL3, TRIAL-96).

A developer tool: no release contains it, the dashboard never calls it and it
changes nothing. It answers, on a city PC, what synthetic data cannot:

    python tools/site_approvals.py fields --live     do the location fields exist as expected?
    python tools/site_approvals.py counts --live     how many records match, and why (counts only)
    python tools/site_approvals.py compare --live    does the narrower query give the same results, and how fast?
    python tools/site_approvals.py lookup --live     one Site Plan record as the query reads it, on this screen only
    python tools/site_approvals.py pilot  --live     the files for the blind trial, kept on this PC
    python tools/site_approvals.py score FOLDER      the trial's result (counts only)
    python tools/site_approvals.py replay FOLDER --live   what today's rules say of the pairs judged so far (counts only)

DRAFT_SQL IS NOT VERIFIED and is not a registered source. The other live
commands run `fields` first and stop when a table or column is missing. Only
after the trial does the query become a registered source, reviewed as one.

`fields`, `counts`, `compare`, `score` and `replay` print metadata, counts and pair numbers: never a record
number, an address or a parcel. `lookup` and `pilot` do hold them, for the
person at this PC: do not send those on. Docs: docs/SITE_PLAN_APPROVAL_TRIAL.md.
Standard library only.
"""

import argparse
import collections
import csv
import datetime
import hashlib
import json
import ntpath
import os
import re
import sys
import time
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "tools")]

import location_match as lm  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_discovery as discovery  # noqa: E402

sd = discovery.sd

KEY = ("SERV_PROV_CODE", "B1_PER_ID1", "B1_PER_ID2", "B1_PER_ID3")
# Without one of these there is no trial. All but XPARADDR's and the address
# range's end are read by queries that ship today.
REQUIRED = {
    "B1PERMIT": KEY + ("B1_ALT_ID", "B1_APPL_STATUS", "B1_FILE_DD", "REC_STATUS"),
    "GPROCESS": KEY + ("SD_PRO_DES", "SD_APP_DES", "SD_CHK_LV1", "SD_CHK_LV2", "G6_STAT_DD"),
    "B3ADDRES": KEY + ("REC_STATUS", "L1_ADDRESS_NBR", "B1_HSE_NBR_START", "B1_HSE_FRAC_NBR_START", "B1_STR_DIR",
                       "B1_STR_NAME", "B1_STR_SUFFIX", "B1_STR_SUFFIX_DIR", "B1_UNIT_TYPE", "B1_UNIT_START",
                       "B1_SITUS_CITY", "B1_SITUS_STATE", "B1_SITUS_ZIP"),
    "XPARADDR": ("SOURCE_SEQ_NBR", "L1_ADDRESS_NBR", "L1_PARCEL_NBR", "REC_STATUS"),
}
# Used when present. B3PARCEL (the parcels entered on a record) is the usual
# Accela name, ASSUMED here: `fields` says whether Madison has it.
OPTIONAL = {"range_end": ("B3ADDRES", ("B1_HSE_NBR_END",)),
            "record_parcel": ("B3PARCEL", KEY + ("B1_PARCEL_NBR", "REC_STATUS")),
            "work": ("BWORKDES", KEY + ("B1_WORK_DESC",))}      # the description; only `replay` reads it
# The first day a permit can have been opened and still be a candidate (D-89): the
# list holds Site Plan records of one year. One day more, for a read over midnight.
OLDEST = "DATEADD(day, -%d, CAST(GETDATE() AS date))" % (366 + lm.OPENED_WITHIN_DAYS + 1)
PARCEL_SOURCE = 155             # XPARADDR.SOURCE_SEQ_NBR, as the Historic query joins it; meaning unconfirmed
MAX_ROWS = 400000
MAX_BYTES = 96 * 1024 * 1024
TIMEOUT = 300
# Every column with its type. SQL Server makes a column int when the first branches
# of a UNION hold a bare NULL there, and then refuses the text of a later branch.
TYPES = dict({c: "varchar(100)" for c in ("Kind", "K1", "K2", "K3", "K4", "RecordID", "Status")}, OnDate="varchar(10)",
             Task="varchar(100)", Active="varchar(10)", Complete="varchar(10)", Parcel="varchar(100)",
             HouseNo="varchar(20)", HouseEnd="varchar(20)", Fraction="varchar(20)", Dir="varchar(20)", Street="varchar(200)",
             Suffix="varchar(50)", SuffixDir="varchar(20)", UnitType="varchar(50)", Unit="varchar(50)",
             City="varchar(100)", State="varchar(50)", Zip="varchar(20)", Work="varchar(200)")
COLUMNS = tuple(TYPES)
COMPLETE = {"sites": "complete", "permits": "complete"}


class TrialError(Exception):
    """Something the person at the PC can act on; never upstream text."""


# ---------------------------------------------------------------------------
# The draft query: one result, one row per fact
# ---------------------------------------------------------------------------

def _select(kind, frm, **columns):
    """One branch of the result: every column, a typed NULL where it has none."""
    names = {"Kind": "'%s'" % kind, **columns}
    return "SELECT " + ", ".join("%s AS %s" % (names.get(c) or "CAST(NULL AS %s)" % TYPES[c], c) for c in COLUMNS) + "\n" + frm


def _keys(alias):
    return {"K%d" % (i + 1): "%s.%s" % (alias, k) for i, k in enumerate(KEY)}


def _same(a, b):
    return " AND ".join("%s.%s = %s.%s" % (a, k, b, k) for k in KEY)


def _bare(expression):
    """A number as the matcher looks it up: no separators, no leading zeros. The
    zeros become spaces, LTRIM takes the leading ones, the rest become zeros again."""
    for mark in "- ./_#":
        expression = "REPLACE(%s, '%s', '')" % (expression, mark)
    return "CAST(UPPER(REPLACE(LTRIM(REPLACE(%s, '0', ' ')), ' ', '0')) AS varchar(100))" % expression


def _narrow_sql(options):
    """#n: the permits of #p that can change a result. A permit is near when it has
    a parcel or a house number (any street: spelling is the matcher's work) of a
    Site Plan record. Also kept: every permit on a parcel of a near one or of a Site Plan record, because the
    streets it stands on say whether that parcel is a filler. An address range covers
    numbers that are not written: a permit with one is always near, and one on a Site
    Plan record keeps every permit. A permit opened too long ago to be a candidate is
    near nothing; it stays only for what it says of a parcel."""
    def keys(alias):
        return ", ".join("%s.K%d" % (alias, n) for n in (1, 2, 3, 4))
    facts = []
    for side, table in (("site", "#s"), ("permit", "#p")):
        def fact(what, place, frm):
            facts.append("SELECT '%s' AS Side, %s, '%s' AS What, %s AS Place\n%s" % (
                side, ", ".join("%s AS %s" % (v, n) for n, v in _keys("t").items()), what, place, frm))
        addresses = "FROM %s AS t JOIN dbo.B3ADDRES AS y ON %s" % (table, _same("y", "t"))
        start, end = "CONVERT(varchar(20), y.B1_HSE_NBR_START)", "CONVERT(varchar(20), y.B1_HSE_NBR_END)"
        fact("number", _bare(start), addresses + " WHERE y.REC_STATUS = 'A'")
        if "range_end" in options:
            fact("range", "'any'", addresses + " WHERE y.REC_STATUS = 'A' AND ISNULL(%s, '') <> '' AND %s <> ISNULL(%s, '')" % (end, end, start))
        fact("parcel", _bare("CONVERT(varchar(100), x.L1_PARCEL_NBR)"), addresses +
             " JOIN dbo.XPARADDR AS x ON x.L1_ADDRESS_NBR = y.L1_ADDRESS_NBR AND x.SOURCE_SEQ_NBR = %d" % PARCEL_SOURCE +
             " WHERE y.REC_STATUS = 'A' AND x.REC_STATUS = 'A'")
        if "record_parcel" in options:
            fact("parcel", _bare("CONVERT(varchar(100), r.B1_PARCEL_NBR)"),
                 "FROM %s AS t JOIN dbo.B3PARCEL AS r ON %s WHERE r.REC_STATUS = 'A'" % (table, _same("r", "t")))
    permit = "\nWHERE b.Side = 'permit'"
    recent = ("\n  AND EXISTS (SELECT 1 FROM #p AS t WHERE " + " AND ".join("t.%s = b.K%d" % (c, n) for n, c in enumerate(KEY, 1)) +
              "\n    AND (t.B1_FILE_DD IS NULL OR t.B1_FILE_DD >= " + OLDEST + "))")
    # UNION, not OR: each branch is one plain join for SQL Server to plan.
    return (
        "SELECT DISTINCT " + keys("w") + ", w.Side, w.What, w.Place\nINTO #v\nFROM (" + "\nUNION ALL\n".join(facts) +
        ") AS w\nWHERE w.Place <> '';\n\n"
        "SELECT " + keys("w") + "\nINTO #near\nFROM ("
        "SELECT " + keys("b") + "\nFROM #v AS b JOIN #v AS a ON a.What = b.What AND a.Place = b.Place" + permit + " AND a.Side = 'site'" + recent +
        "\nUNION\nSELECT " + keys("b") + "\nFROM #v AS b" + permit + " AND b.What = 'range'" + recent +
        "\nUNION\nSELECT " + keys("b") + "\nFROM #v AS b" + permit + recent +
        "\n  AND EXISTS (SELECT 1 FROM #v AS a WHERE a.Side = 'site' AND a.What = 'range')) AS w;\n\n"
        "SELECT w.Place\nINTO #q\nFROM (SELECT a.Place\nFROM #v AS a\nWHERE a.Side = 'site' AND a.What = 'parcel'"
        "\nUNION\nSELECT b.Place\nFROM #v AS b JOIN #near AS m ON " +
        " AND ".join("b.K%d = m.K%d" % (n, n) for n in (1, 2, 3, 4)) + permit + " AND b.What = 'parcel') AS w;\n\n"
        "SELECT " + keys("w") + "\nINTO #keep\nFROM ("
        "SELECT " + keys("m") + "\nFROM #near AS m"
        "\nUNION\nSELECT " + keys("b") + "\nFROM #v AS b JOIN #q AS q ON q.Place = b.Place" + permit + " AND b.What = 'parcel') AS w;\n\n"
        "SELECT " + ", ".join("t." + c for c in KEY + ("B1_ALT_ID", "B1_APPL_STATUS", "B1_FILE_DD")) +
        "\nINTO #n\nFROM #p AS t JOIN #keep AS w ON " +
        " AND ".join("w.K%d = t.%s" % (n, c) for n, c in enumerate(KEY, 1)) + ";\n\n")


def draft_sql(options=(), narrow=False):
    """The fixed query for the optional fields this database has.

    Both sides are returned whole, not as matched pairs: every active address
    and parcel, every Plan Review task, and every building plan permit in the
    city, near a Site Plan or not. The matcher needs them: a parcel that stands
    on several streets, and a permit without a place, show only in the whole
    list, and a street or parcel filter here would lose what it can still find
    under another spelling. narrow leaves out the permits that cannot change a
    result (_narrow_sql); `compare` checks that on the city's data."""
    options = frozenset(options)
    if not options <= set(OPTIONAL):
        raise ValueError("unknown option")
    record = ", ".join("A." + k for k in KEY + ("B1_ALT_ID", "B1_APPL_STATUS", "B1_FILE_DD"))
    house_end = "CONVERT(varchar(20), y.B1_HSE_NBR_END)" if "range_end" in options else None
    address = dict(_keys("t"), HouseNo="CONVERT(varchar(20), y.B1_HSE_NBR_START)", HouseEnd=house_end,
                   Fraction="y.B1_HSE_FRAC_NBR_START", Dir="y.B1_STR_DIR", Street="y.B1_STR_NAME",
                   Suffix="y.B1_STR_SUFFIX", SuffixDir="y.B1_STR_SUFFIX_DIR", UnitType="y.B1_UNIT_TYPE",
                   Unit="y.B1_UNIT_START", City="y.B1_SITUS_CITY", State="y.B1_SITUS_STATE", Zip="y.B1_SITUS_ZIP")
    branches, permits = [], "#n" if narrow else "#p"
    for kind, table in (("site", "#s"), ("permit", permits)):
        addresses = "FROM %s AS t JOIN dbo.B3ADDRES AS y ON %s" % (table, _same("y", "t"))
        branches += [
            _select(kind, "FROM %s AS t" % table, **_keys("t"), RecordID="t.B1_ALT_ID", Status="t.B1_APPL_STATUS",
                    OnDate="CONVERT(varchar(10), t.B1_FILE_DD, 23)"),
            _select(kind + "_address", addresses + " WHERE y.REC_STATUS = 'A'", **address),
            _select(kind + "_parcel_by_address", addresses +
                    " JOIN dbo.XPARADDR AS x ON x.L1_ADDRESS_NBR = y.L1_ADDRESS_NBR AND x.SOURCE_SEQ_NBR = %d" % PARCEL_SOURCE +
                    " WHERE y.REC_STATUS = 'A' AND x.REC_STATUS = 'A'", **_keys("t"), Parcel="CONVERT(varchar(100), x.L1_PARCEL_NBR)")]
        if "record_parcel" in options:
            branches.append(_select(kind + "_parcel_on_record", "FROM %s AS t JOIN dbo.B3PARCEL AS r ON %s WHERE r.REC_STATUS = 'A'"
                                    % (table, _same("r", "t")), **_keys("t"), Parcel="CONVERT(varchar(100), r.B1_PARCEL_NBR)"))
        if "work" in options:                            # only of permits that can be candidates
            branches.append(_select(kind + "_work", "FROM %s AS t JOIN dbo.BWORKDES AS d ON %s%s" % (
                table, _same("d", "t"), " WHERE t.B1_FILE_DD >= " + OLDEST if kind == "permit" else ""),
                **_keys("t"), Work="CONVERT(varchar(200), d.B1_WORK_DESC)"))
    branches.append(_select(
        "permit_review", "FROM " + permits + " AS t JOIN dbo.GPROCESS AS G ON " + _same("G", "t") + " WHERE G.SD_PRO_DES = 'Plan Review'",
        **_keys("t"), Task="G.SD_PRO_DES", Status="G.SD_APP_DES", Active="G.SD_CHK_LV1", Complete="G.SD_CHK_LV2",
        OnDate="CONVERT(varchar(10), G.G6_STAT_DD, 23)"))
    return rs.remote_batch(
        "\nSET NOCOUNT ON;\n\n"
        "SELECT DISTINCT " + record + "\nINTO #s\n" + rs.LAND_USE_LIVE_CANDIDATE_FROM_SQL + ";\n\n"
        "SELECT " + record + "\nINTO #p\nFROM dbo.B1PERMIT AS A\n"
        "WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'\n  AND (" +
        " OR ".join("A.B1_ALT_ID LIKE '%s%%'" % t for t in lm.BUILDING_PLAN_TYPES) + ");\n\n" +
        (_narrow_sql(options) if narrow else "") +
        "\nUNION ALL\n".join(branches) + ";\n\n" +
        "".join("DROP TABLE #%s;\n" % t for t in ("s", "p") + (("v", "near", "q", "keep", "n") if narrow else ())))


# ---------------------------------------------------------------------------
# From the answer's rows to the two lists location_match reads
# ---------------------------------------------------------------------------

_FLAG = {"Y": True, "N": False}
_PARTS = {"number": "HouseNo", "number_end": "HouseEnd", "fraction": "Fraction", "direction": "Dir", "street": "Street",
          "suffix": "Suffix", "suffix_direction": "SuffixDir", "unit_type": "UnitType", "unit": "Unit",
          "city": "City", "state": "State", "zip": "Zip"}
_KINDS = {"site", "site_address", "site_parcel_by_address", "site_parcel_on_record", "permit", "permit_address",
          "permit_parcel_by_address", "permit_parcel_on_record", "permit_review", "site_work", "permit_work"}
PARCELS = {"both": ("by_address", "on_record"), "address": ("by_address",), "record": ("on_record",)}


def _day(text):
    try:
        return datetime.date.fromisoformat((text or "").strip()[:10])
    except ValueError:
        return None


def adapt(rows, parcels="both"):
    """(sites, permits) from the answer's rows. Everything is held by
    the full key: a display number never joins two rows. Any row that belongs
    to no listed record means that the answer is not whole, and raises."""
    lists = {"site": {}, "permit": {}}
    parts = []
    for row in rows:
        kind = row.get("Kind")
        if kind not in _KINDS:
            raise TrialError("The answer holds a row of an unknown kind; use the kit this tool came with.")
        key = tuple((row.get("K%d" % n) or "").strip() for n in (1, 2, 3, 4))
        if not all(key):
            raise TrialError("The answer holds a row without its full record key.")
        if kind in lists:
            record = {"key": key, "number": row.get("RecordID"), "status": row.get("Status"), "parcels": [], "addresses": [],
                      "filed": _day(row.get("OnDate"))}
            if kind == "permit":
                record["reviews"] = []
            if key in lists[kind]:
                raise TrialError("The answer names one record twice; the grain of the query is wrong.")
            lists[kind][key] = record
        else:
            parts.append((kind, key, row))
    for kind, key, row in parts:
        side, _, what = kind.partition("_")
        record = lists[side].get(key)
        if record is None:
            raise TrialError("The answer holds facts of a record that it does not list; it is not whole.")
        if what == "address":
            record["addresses"].append({part: row.get(column) for part, column in _PARTS.items()})
        elif what == "work":
            record["work"] = (record.get("work", "") + " " + (row.get("Work") or "")).strip()
        elif what == "review":
            record["reviews"].append({"task": row.get("Task"), "status": row.get("Status"), "date": _day(row.get("OnDate")),
                                      "active": _FLAG.get((row.get("Active") or "").strip().upper()),
                                      "complete": _FLAG.get((row.get("Complete") or "").strip().upper())})
        elif what[len("parcel_"):] in PARCELS[parcels]:
            record["parcels"].append(row.get("Parcel"))
    return list(lists["site"].values()), list(lists["permit"].values())


def whole(sites, permits):
    """A list that is empty is a failed read, not a city without permits: it would
    look like "nothing found" for every record."""
    for found, what in ((sites, "Site Plan records"), (permits, "building plan permits (%s)" % ", ".join(lm.BUILDING_PLAN_TYPES)),
                        (any(p["reviews"] for p in permits), "Plan Review tasks")):
        if not found:
            raise TrialError("Stopped: the answer holds no %s, so no count would mean anything. This account may not see them, "
                             "or their name differs here. Send this message back." % what)


def shape(value):
    """How a value is written, not what it is: 0709-12 is 9999-99."""
    return re.sub(r"[a-z]", "a", re.sub(r"[A-Z]", "A", re.sub(r"[0-9]", "9", str(value or "").strip())))


def summary(rows):
    """Counts only, for each way of reading parcels."""
    sites, permits = adapt(rows)
    whole(sites, permits)
    kinds = collections.Counter(row["Kind"] for row in rows)
    shapes = {side: collections.Counter(shape(row.get("Parcel")) for row in rows if row["Kind"].startswith(side + "_parcel"))
              for side in ("site", "permit")}
    out = {"site_plan_records": len(sites), "building_plan_permits": len(permits),
           "rows_by_kind": dict(sorted(kinds.items())),
           "site_plan_places": dict(collections.Counter(
               "parcel and address" if s["parcels"] and s["addresses"] else "parcel only" if s["parcels"]
               else "address only" if s["addresses"] else "neither" for s in sites)),
           "site_plan_filing_date_missing": sum(1 for s in sites if s["filed"] is None),
           "parcel_forms": {side: dict(found.most_common(12)) for side, found in shapes.items()},
           "most_plan_reviews_on_one_permit": max((len(p["reviews"]) for p in permits), default=0),
           "permit_statuses": dict(collections.Counter(" ".join((p["status"] or "").split()) or "(blank)" for p in permits).most_common(40)),
           "plan_review_statuses": dict(collections.Counter(
               " ".join((r["status"] or "").split()) or "(blank)" for p in permits for r in p["reviews"]).most_common(40)),
           "address_ranges": sum(1 for row in rows if (row.get("HouseEnd") or "").strip() not in ("", (row.get("HouseNo") or "").strip())),
           "match": {}}
    for how in PARCELS:
        found = matched(rows, how)
        out["match"][how] = {
            "results": dict(collections.Counter(r["result"] for r in found["results"])),
            "reasons": dict(collections.Counter(reason for r in found["results"] for reason in r["reasons"]).most_common()),
            "with_older_approvals": sum(1 for r in found["results"] if r["older"]),
            "most_candidates_of_one_record": max((len(r["candidates"]) for r in found["results"]), default=0),
            "approved_permits_without_location": found["approved_permits_without_location"],
            "records_where_none_found_is_not_clean": sum(1 for r in found["results"] if r.get("approved_permits_not_compared")),
            "pairs_compared": found["pairs_compared"]}
    return out


def _said(result):
    """What staff would read of one result. The number of permits that could not be
    compared is left out: it counts permits anywhere in the city, and the narrower
    list does not hold them. So nothing shown from that list may call "none found"
    a clean answer."""
    def of(c):
        return (c["key"], c["number"], c["status"], c["approved_on"], c["conditions"], c["timing"], c["location"], tuple(c["reasons"]))
    return (result["number"], result["result"], tuple(r for r in result["reasons"] if r != "permits_not_compared"),
            tuple(map(of, result["candidates"])), tuple(map(of, result["older"])))


def compared(wide, narrow):
    """Counts only: do the narrower answer's rows give the same results?"""
    out = {"same": True}
    for how in PARCELS:
        a, b = ({r["key"]: _said(r) for r in matched(rows, how)["results"]} for rows in (wide, narrow))
        found = {"records": len(a), "different": sum(1 for k in a if k in b and a[k] != b[k]),
                 "only_in_one": len(set(a) ^ set(b))}
        out[how] = found
        out["same"] = out["same"] and bool(a) and not found["different"] and not found["only_in_one"]
    return out


def matched(rows, parcels="both"):
    sites, permits = adapt(rows, parcels)
    return lm.match(sites, permits, COMPLETE)


# ---------------------------------------------------------------------------
# The city PC
# ---------------------------------------------------------------------------

def field_report(ask):
    """What `ask(table)` (a set of column names) says about the tables."""
    seen = {table: ask(table) for table in sorted(set(REQUIRED) | {t for t, _c in OPTIONAL.values()})}
    missing = {t: sorted(set(columns) - seen[t]) for t, columns in REQUIRED.items() if set(columns) - seen[t]}
    options = sorted(o for o, (t, columns) in OPTIONAL.items() if set(columns) <= seen[t])
    return {"ok": not missing, "missing": missing, "options": options,
            "optional_not_found": sorted(set(OPTIONAL) - set(options)),
            "columns_seen": {t: len(columns) for t, columns in seen.items()}}


def ask_with(run):
    return lambda table: {r["ColumnName"] for r in run("columns", {"schema": "dbo", "table": table})}


def live_fields():
    report = field_report(ask_with(lambda kind, values: discovery.run_live(kind, values, linked=True)))
    report["tables_named_like_parcel"] = sorted({r["TableName"] for text in ("PARCEL", "XPAR")
                                                 for r in discovery.run_live("search", {"text": text}, linked=True)})
    return report


def read_live(options, narrow=False):
    """(rows, milliseconds). Raises when the answer is refused, over a limit or
    not in the expected form: a partial answer is never used."""
    spec = {"sql": "SITE_APPROVALS_SQL", "timeout": "SITE_APPROVALS_TIMEOUT", "ns": "DashboardSiteApprovals",
            "name": "DashboardSiteApprovals", "tablix": "Rows", "prefix": "", "omit_null": True, "label": "approval trial",
            "query_name": "tools/site_approvals.py", "why": "", "where": "the permit tables"}
    sd._SQL_REPORTS["site_approvals"] = spec
    sd.SITE_APPROVALS_SQL, sd.SITE_APPROVALS_TIMEOUT = draft_sql(options, narrow), TIMEOUT
    started = time.monotonic()
    try:
        data = sd._run_sql_report("site_approvals", budget={"max_rows": MAX_ROWS, "max_bytes": MAX_BYTES, "max_value_chars": 512})
    except sd.SSRSError as exc:
        place = discovery.sql_place(exc).get("sql_error")
        raise TrialError("The query failed: %s%s." % (discovery._category(exc), " (SQL error %s, line %s)" % (
            place["number"], place["batch_line"]) if place else "")) from None
    finally:
        sd._SQL_REPORTS.pop("site_approvals", None)
    return parse(data), int((time.monotonic() - started) * 1000)


def parse(data):
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        raise TrialError("The answer could not be read.") from None
    ns = "{DashboardSiteApprovals}"
    if root.tag != ns + "Report" or root.get("Name") != "DashboardSiteApprovals":
        raise TrialError("The answer is not this tool's.")
    return [dict(el.attrib) for el in root.iter(ns + "Details")]


def _parcels(record):
    return "; ".join(sorted({str(p) for p in record["parcels"] if p})) or "none"


def _addresses(record):
    return ("; ".join(sorted({" ".join(str(a[p]).strip() for p in lm.PARTS if a[p] and str(a[p]).strip())
                                           for a in record["addresses"]})) or "none")


# ---------------------------------------------------------------------------
# The blind trial
# ---------------------------------------------------------------------------

PAIRS, LABELS, NAMED = "PAIRS_TO_JUDGE.csv", "DO_NOT_OPEN_UNTIL_JUDGED.csv", "FOR_THE_SCORE_ONLY.csv"
ANSWERS = ("yes", "no", "cannot tell")
# What makes a result (decided with the review of #393): only yes and no count.
MIN_JUDGED, MIN_CONFIDENT = 30, 10
# How many pairs of each kind; the rest of a short kind goes unfilled and is said.
# More confident pairs than needed: some will be "cannot tell".
SAMPLE = (("same_location", 16), ("possible", 12), ("no_alert", 6), ("older", 4), ("near_by_street", 6), ("near_by_parcel", 6))
NEAR = ("near_by_street", "near_by_parcel")
FIELDS = ("Pair", "Site Plan record", "Building permit", "Same place? (yes / no / cannot tell)",
          "Same project? (yes / no / cannot tell)", "Note")


def _blocks(record):
    """A record's parcels without the last three digits: ASSUMED to be the lot, so
    that neighbouring lots, and one lot written two ways, look alike."""
    numbers = {lm._text(p) for p in record["parcels"]}
    return {lm._bare(n)[:-3] for n in numbers if n and not lm._placeholder(n)} - {""}


def _streets(record):
    return {lm._text(a["street"]) for a in record["addresses"]} - {""}


def trial(rows, parcels="both"):
    """(chosen, named). chosen: [(kind, site number, permit number, site key,
    permit key)], a fixed, varied choice (by a hash of both keys, never the first
    rows). A kind names what the matcher says of the PAIR: `same_location` only when
    the record's result is that too. near_*: a permit on the same street, or on the
    same or a neighbouring parcel, that the matcher could have named (approved, not
    ended) and did not. named: what score needs to look up a match staff knew."""
    sites, permits = adapt(rows, parcels)
    whole(sites, permits)
    by_key = {p["key"]: p for p in permits}
    could = [p for p in permits if lm._permit(p["key"], [p], None)]
    # The parcels of both readings: a neighbour that this reading does not see.
    every = adapt(rows) if parcels != "both" else (sites, permits)
    blocks = {r["key"]: _blocks(r) for side in every for r in side}
    at_street, at_block = collections.defaultdict(set), collections.defaultdict(set)
    for p in could:
        for street in _streets(p):
            at_street[street].add(p["key"])
        for block in blocks[p["key"]]:
            at_block[block].add(p["key"])
    numbers = {s["key"]: s for s in sites}
    pools = collections.defaultdict(list)
    for r in lm.match(sites, permits, COMPLETE)["results"]:
        named = set()
        for c in r["candidates"]:
            named.add(c["key"])
            kind = "possible" if c["location"] == lm.SAME and r["result"] != lm.SAME else c["location"]
            pools[kind].append((r["key"], c["key"]))
        for c in r["older"]:
            named.add(c["key"])
            pools["older"].append((r["key"], c["key"]))
        for kind, index, places in (("near_by_parcel", at_block, blocks[r["key"]]), ("near_by_street", at_street, _streets(numbers[r["key"]]))):
            near = {k for place in places for k in index.get(place, ())} - named
            if near:                                     # one neighbour of each kind is enough to choose from
                named.add(min(near, key=lambda k: _order(r["key"], k)))
                pools[kind].append((r["key"], min(near, key=lambda k: _order(r["key"], k))))
    chosen = []
    for kind, wanted in SAMPLE:
        used = set()                                     # one pair of a record first, for variety
        ordered = sorted(pools[kind], key=lambda pair: _order(*pair))
        first = [p for p in ordered if not (p[0] in used or used.add(p[0]))]
        chosen += [(kind, numbers[s]["number"], by_key[p]["number"], s, p)
                   for s, p in (first + [p for p in ordered if p not in set(first)])[:wanted]]
    named = [(s["number"], "", "read") for s in sites] + [("", p["number"], "read") for p in could] + [
        (numbers[s]["number"], by_key[p]["number"], kind) for kind, pairs in sorted(pools.items()) if kind not in NEAR for s, p in pairs]
    return sorted(chosen, key=lambda item: _order(item[4], item[3])), named      # the kinds mixed


def _order(*keys):
    return hashlib.sha256(repr(keys).encode("utf-8")).hexdigest()


def _write(path, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as fh:
        csv.writer(fh).writerows(rows)


def write_pilot(folder, chosen, named):
    # realpath: on Windows it also shows the share behind a mapped drive letter.
    if any(ntpath.splitdrive(p)[0].startswith(("\\\\", "//")) for p in (folder, os.path.realpath(folder))):
        raise TrialError("Choose a folder on this PC, not on a network drive: the files hold real record numbers.")
    if os.path.isdir(folder) and os.listdir(folder):
        raise TrialError("That folder is not empty. Choose a new one, so that no earlier answers are overwritten.")
    here = os.path.realpath(folder)
    while True:
        if os.path.exists(os.path.join(here, ".git")):              # a file in a worktree
            raise TrialError("Choose a folder outside a Git checkout: the files hold real record numbers.")
        here, last = os.path.dirname(here), here
        if here == last:
            break
    os.makedirs(folder, exist_ok=True)
    _write(os.path.join(folder, PAIRS), [FIELDS] + [(n, item[1], item[2], "", "", "") for n, item in enumerate(chosen, 1)])
    _write(os.path.join(folder, LABELS), [("Pair", "Site Plan record", "Building permit", "Matcher")] +
           [(n, item[1], item[2], item[0]) for n, item in enumerate(chosen, 1)])
    _write(os.path.join(folder, NAMED), [("Site Plan record", "Building permit", "Matcher")] + named)
    return dict(collections.Counter(item[0] for item in chosen))


def _table(path):
    try:
        with open(path, encoding="utf-8-sig", newline="") as fh:
            text = fh.read()
    except UnicodeDecodeError:                            # Excel saved it as ANSI
        with open(path, encoding="cp1252", errors="replace", newline="") as fh:
            text = fh.read()
    except OSError:
        raise TrialError("%s cannot be read. Close it in Excel and try again." % os.path.basename(path)) from None
    lines = text.splitlines()
    return list(csv.reader(lines, delimiter=";" if lines and lines[0].count(";") > lines[0].count(",") else ","))[1:]


def score(folder):
    """Counts only. A row added by hand without a pair number is a match staff
    already knew; what the matcher said of it is looked up by its two numbers."""
    labels = {row[0]: row for row in _table(os.path.join(folder, LABELS)) if row}
    named = {}
    for row in _table(os.path.join(folder, NAMED)):
        named.setdefault(tuple(lm._text(c) for c in row[:2]), row[2])
    listed = {tuple(lm._text(c) for c in row[1:3]) for row in labels.values()}
    kinds, problems, known = collections.defaultdict(collections.Counter), [], collections.Counter()
    projects, seen = collections.Counter(), set()
    for n, row in enumerate(_table(os.path.join(folder, PAIRS)), 2):
        row = [cell.strip() for cell in row] + [""] * (6 - len(row))
        if not any(row):
            continue
        place, project = " ".join(row[3].lower().split()), " ".join(row[4].lower().split())
        if not row[0]:
            pair = tuple(lm._text(c) for c in row[1:3])
            if place != "yes" or not all(pair):
                problems.append("line %d: a known match needs both record numbers, and yes in Same place" % n)
            elif pair in listed or pair in seen:
                problems.append("line %d: this pair is already in the file; remove the line" % n)
            else:
                known[named.get(pair) or ("site_plan_not_read" if (pair[0], "") not in named else
                                          "permit_not_approved_or_not_read" if ("", pair[1]) not in named else "missed")] += 1
                seen.add(pair)
            continue
        label = labels.get(row[0])
        if label is None or row[0] in seen or [c.strip() for c in label[1:3]] != row[1:3]:
            problems.append("line %d: its pair does not agree with the labels; do not change the first three columns" % n)
            continue
        seen.add(row[0])
        if place and place not in ANSWERS or project and project not in ANSWERS:
            problems.append("line %d: answer yes, no or cannot tell" % n)
            continue
        kinds[label[3]][place or "not judged"] += 1
        if label[3] == "same_location" and place == "yes":
            projects[project or "not judged"] += 1
    missing = len(labels) - sum(1 for key in seen if key in labels) - sum(1 for p in problems if "agree" in p)
    if missing > 0:
        problems.append("%d pairs are missing from the file" % missing)
    judged = sum(k["yes"] + k["no"] for k in kinds.values())
    sure = kinds[lm.SAME]
    confident, wrong = sure["yes"] + sure["no"], sure["no"]
    blank = sum(k["not judged"] for k in kinds.values())
    missed = sum(kinds[k]["yes"] for k in NEAR + (lm.NO_ALERT,)) + known["missed"] + known[lm.NO_ALERT]
    if wrong:
        verdict = "blocked: a confident match was wrong"
    elif problems:
        verdict = "not finished"
    elif sum(1 for row in labels.values() if row[3] == lm.SAME) < MIN_CONFIDENT:
        verdict = "too few to decide: the city's data has fewer than %d confident matches" % MIN_CONFIDENT
    elif sure["not judged"] or blank and judged < MIN_JUDGED:
        verdict = "not finished: judge every confident match, and at least %d pairs yes or no" % MIN_JUDGED
    elif confident < MIN_CONFIDENT or judged < MIN_JUDGED:
        verdict = "too few to decide: too many pairs could not be told"
    else:
        verdict = "no wrong confident match in this sample"
    return {"verdict": verdict, "judged_yes_or_no": judged, "confident_judged": confident, "wrong_confident": wrong, "missed": missed,
            "by_kind": {k: dict(v) for k, v in sorted(kinds.items())}, "known_matches": dict(known),
            "confident_and_same_project": dict(projects), "problems": problems}


# ---------------------------------------------------------------------------
# The judged pairs again, under today's rules
# ---------------------------------------------------------------------------

# Words that nearly every description has say nothing about the project.
COMMON_WORDS = frozenset("""about addition alteration alterations approval approved area being build building city construct
construction existing floor from include includes including install into location madison minor more north other permit plan plans
project proposed request review site south space square staff street that this unit west will with within work""".split())


def _words(text):
    return {w for w in re.findall(r"[a-z]{4,}", (text or "").lower())} - COMMON_WORDS


def _apart(a, b):
    if a is None or b is None:
        return "not known"
    days = abs((a - b).days)
    return "within 3 months" if days <= 92 else "within a year" if days <= lm.OPENED_WITHIN_DAYS else "more than a year"


def replay(folder, rows, parcels="both"):
    """Counts and pair numbers only. For each pair judged so far: is it one project,
    what do the two records have in common, and would today's rules show it? The
    rules were not made from the pairs still open. judge_next: those they would show,
    the test for wrong ones. judge_also: hidden though opened within a year, the test
    for lost ones. Only a pair number of the labels file is ever printed."""
    sites, permits = adapt(rows, parcels)
    whole(sites, permits)
    by_number = [collections.defaultdict(list) for _ in range(2)]
    for found, side in zip(by_number, (sites, permits)):
        for record in side:
            found[lm._text(record["number"])].append(record)
    shown = {(r["key"], c["key"]): ("sure" if r["result"] == lm.SAME and c["location"] == lm.SAME else "possible")
             for r in lm.match(sites, permits, COMPLETE)["results"] for c in r["candidates"] if c["location"] != lm.NO_ALERT}
    counts, by = collections.Counter(), collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
    out = {"judged": 0, "same_project_but_not_shown": [], "another_project_but_shown": [], "judge_next": [], "judge_also": [],
           "opened_too_far_apart_to_judge": 0, "not_read": [], "problems": []}
    labels, seen = {row[0]: [c.strip() for c in row[1:3]] for row in _table(os.path.join(folder, LABELS)) if row}, set()
    for n, row in enumerate(_table(os.path.join(folder, PAIRS)), 2):
        row = [cell.strip() for cell in row] + [""] * (6 - len(row))
        if not any(row):
            continue
        name, pair = row[0] or "line %d" % n, tuple(map(lm._text, row[1:3]))
        if row[0] and labels.get(row[0]) != row[1:3]:    # a number in the wrong column must not be printed
            out["problems"].append("line %d: its pair does not agree with the labels; do not change the first three columns" % n)
            continue
        if pair in seen:
            out["problems"].append("line %d: this pair is already in the file; remove the line" % n)
            continue
        seen.add(pair)
        project = " ".join(row[4].lower().split())
        if project and project not in ANSWERS:
            out["problems"].append("line %d: answer yes, no or cannot tell" % n)
            continue
        found = [side.get(lm._text(number), []) for side, number in zip(by_number, row[1:3])]
        if [len(f) for f in found] != [1, 1]:
            out["not_read"].append(name)
            continue
        site, permit = found[0][0], found[1][0]
        now = shown.get((site["key"], permit["key"]))
        if not project:
            if now or _apart(site["filed"], permit["filed"]) != "more than a year":
                out["judge_next" if now else "judge_also"].append(name)
            else:
                out["opened_too_far_apart_to_judge"] += 1
            continue
        out["judged"] += 1
        counts[("shown, " + now if now else "not shown") + ", " + project] += 1
        if project == "yes" and not now or project == "no" and now:
            out["same_project_but_not_shown" if project == "yes" else "another_project_but_shown"].append(name)
        approval = lm._approval([permit]) or {"on": None}
        same = len(_words(site.get("work")) & _words(permit.get("work")))
        for what, value in (
                ("place", lm.evidence([site], [permit])), ("opened", _apart(site["filed"], permit["filed"])),
                ("approved", {"after": "after the Site Plan was opened", "older": "before the Site Plan was opened"}.get(
                    lm._timing(site["filed"], {"approved_on": approval["on"]}), "not known")),
                ("site_plan_type", _type(site)), ("permit_type", _type(permit)),
                ("words_in_common", "no description" if not (site.get("work") and permit.get("work")) else "3 or more" if same > 2 else str(same))):
            by[what][value][project] += 1
    missing = [name for name, pair in labels.items() if tuple(map(lm._text, pair)) not in seen]
    if missing:                                          # also when an open quotation mark swallowed lines
        out["problems"].append("%d pairs are missing from the file or could not be read" % len(missing))
    out["result"] = dict(sorted(counts.items()))
    out["same_project_by"] = {what: {value: dict(c) for value, c in sorted(values.items())} for what, values in by.items()}
    return out


def _type(record):
    kind = lm._text(record["number"]).split("-")[0]
    return kind if kind in lm.BUILDING_PLAN_TYPES + ("LNDUSE", "LNDMAP", "LNDMAC", "LNDSPR") else "another"


# ---------------------------------------------------------------------------

def main(argv=None, out=print, ask=input):
    parser = argparse.ArgumentParser(description="City-PC trial of the building plan approval match.")
    parser.add_argument("command", choices=("fields", "counts", "compare", "lookup", "pilot", "score", "replay"))
    parser.add_argument("folder", nargs="?", help="pilot: a new folder to write; score and replay: that folder")
    parser.add_argument("--live", action="store_true", help="read the city's database with your Windows sign-in")
    parser.add_argument("--parcels", choices=sorted(PARCELS), default="both", help="which parcels to compare (pilot, replay)")
    args = parser.parse_args(argv)
    try:
        if args.command == "score":
            if not args.folder:
                raise TrialError("Name the folder that pilot wrote.")
            result = score(args.folder)
            out(json.dumps(result, indent=2))
            return 0 if not result["problems"] else 1
        if args.command == "pilot" and not args.folder:
            raise TrialError("Name a new folder on this PC for the files.")
        if args.command == "replay":
            if not args.folder:
                raise TrialError("Name the folder that pilot wrote.")
            _table(os.path.join(args.folder, PAIRS))     # open in Excel? Say so before the long read
        if not args.live:
            raise TrialError("Nothing was run. Add --live on an authorized city PC.")
        fields = live_fields()
        if args.command == "fields" or not fields["ok"]:
            out(json.dumps(fields, indent=2))
            if not fields["ok"]:
                out("Stopped: the fields above are missing, or this account may not see them. Nothing else was read.")
            return 0 if fields["ok"] else 1
        # The descriptions make the answer larger, and only replay reads them.
        options = [o for o in fields["options"] if o != "work" or args.command == "replay"]
        rows, ms = read_live(options)
        if args.command == "counts":
            out(json.dumps(dict(summary(rows), options=options, milliseconds=ms), indent=2))
        elif args.command == "compare":
            small, small_ms = read_live(options, narrow=True)
            for answer in (rows, small):
                whole(*adapt(answer))
            started = time.monotonic()
            matched(small)
            result = dict(compared(rows, small), rows={"whole": len(rows), "narrow": len(small)},
                          permits={name: sum(1 for r in found if r["Kind"] == "permit") for name, found in (("whole", rows), ("narrow", small))},
                          milliseconds={"whole": ms, "narrow": small_ms, "match_narrow": int((time.monotonic() - started) * 1000)})
            out(json.dumps(result, indent=2))
            return 0 if result["same"] else 1
        elif args.command == "replay":
            out(json.dumps(replay(args.folder, rows, args.parcels), indent=2))
        elif args.command == "pilot":
            made = write_pilot(args.folder, *trial(rows, args.parcels))
            out(json.dumps({"written": made, "wanted": dict(SAMPLE), "parcels": args.parcels}, indent=2))
            out("Judge %s first. Do not open the other two before that. All hold real record numbers: keep them on this PC." % PAIRS)
        else:
            sites, _permits = adapt(rows, "address")
            whole(sites, _permits)
            entered = {s["key"]: s for s in adapt(rows, "record")[0]}
            wanted = ask("Site Plan record number: ").strip().upper()
            found = [s for s in sites if (s["number"] or "").strip().upper() == wanted]
            if not found:
                out("Not in the list, which holds records opened in the last year that are not closed.")
            for s in found:
                out("Parcels (address): %s\nParcels (record):  %s\nAddresses: %s\nFiled:     %s" % (
                    _parcels(s), _parcels(entered[s["key"]]) if "record_parcel" in fields["options"] else "not available here", _addresses(s), s["filed"]))
        return 0
    except (TrialError, discovery.DiscoveryError) as exc:
        out(str(exc))
        return 1


if __name__ == "__main__":
    sys.exit(main())
