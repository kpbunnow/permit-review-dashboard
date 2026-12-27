"""Building plans approved where a Site Plan record is (SL3, TRIAL-96-G).

The server reads PLACES_SQL (the site_places database view: every address,
parcel and Plan Review of the listed Site Plan records and of the building
plan permits near them), lets location_match.py compare the two sides, and
gives the page only the answer: which approved permits to show beside which
record (answer(), served at /site_approvals.xml). The page never sees the raw
places, and no rule of the match is written twice.

"A building plan is approved at this location" is all it says. The city's 32
judged pairs (D-89, D-90) were all at the same place, but not always the same project, so
staff get both descriptions to compare. docs/SITE_PLAN_APPROVAL_TRIAL.md.

tools/site_approvals.py, the city-PC trial, uses the same query and reading.
Pure apart from the fixed query text. Standard library only; ships beside the
server.
"""

import datetime
from xml.sax.saxutils import quoteattr

import location_match as lm
import report_scripts as rs

KEY = ("SERV_PROV_CODE", "B1_PER_ID1", "B1_PER_ID2", "B1_PER_ID3")
# Used when present. B3PARCEL (the parcels entered on a record) is the usual
# Accela name, ASSUMED here: `fields` says whether Madison has it.
OPTIONAL = {"range_end": ("B3ADDRES", ("B1_HSE_NBR_END",)),
            "record_parcel": ("B3PARCEL", KEY + ("B1_PARCEL_NBR", "REC_STATUS")),
            "work": ("BWORKDES", KEY + ("B1_WORK_DESC",))}      # the description, so that staff can compare the two projects
# The first day a permit can have been opened and still be a candidate (D-89): the
# list holds Site Plan records of one year. One day more, for a read over midnight.
OLDEST = "DATEADD(day, -%d, CAST(GETDATE() AS date))" % (366 + lm.OPENED_WITHIN_DAYS + 1)
PARCEL_SOURCE = 155             # XPARADDR.SOURCE_SEQ_NBR, as the Historic query joins it; meaning unconfirmed
# Every column with its type. SQL Server makes a column int when the first branches
# of a UNION hold a bare NULL there, and then refuses the text of a later branch.
TYPES = dict({c: "varchar(100)" for c in ("Kind", "K1", "K2", "K3", "K4", "RecordID", "Status")}, OnDate="varchar(10)",
             Task="varchar(100)", Active="varchar(10)", Complete="varchar(10)", Parcel="varchar(100)",
             HouseNo="varchar(20)", HouseEnd="varchar(20)", Fraction="varchar(20)", Dir="varchar(20)", Street="varchar(200)",
             Suffix="varchar(50)", SuffixDir="varchar(20)", UnitType="varchar(50)", Unit="varchar(50)",
             City="varchar(100)", State="varchar(50)", Zip="varchar(20)", Work="varchar(500)")
COLUMNS = tuple(TYPES)
COMPLETE = {"sites": "complete", "permits": "complete"}


class PlacesError(Exception):
    """Why an answer must not be used, in words; never upstream text."""


# ---------------------------------------------------------------------------
# The query: one result, one row per fact
# ---------------------------------------------------------------------------

def _select(kind, frm, **columns):
    """One branch of the result: every column, a typed NULL where it has none."""
    names = {"Kind": "'%s'" % kind, **columns}
    # An address entered twice, or two addresses on one parcel, is one fact.
    return "SELECT DISTINCT " + ", ".join("%s AS %s" % (names.get(c) or "CAST(NULL AS %s)" % TYPES[c], c) for c in COLUMNS) + "\n" + frm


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


def places_sql(options=(), narrow=False):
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
                **_keys("t"), Work="CONVERT(varchar(500), d.B1_WORK_DESC)"))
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
            raise PlacesError("The answer holds a row of an unknown kind; use the kit this tool came with.")
        key = tuple((row.get("K%d" % n) or "").strip() for n in (1, 2, 3, 4))
        if not all(key):
            raise PlacesError("The answer holds a row without its full record key.")
        if kind in lists:
            record = {"key": key, "number": row.get("RecordID"), "status": row.get("Status"), "parcels": [], "addresses": [],
                      "filed": _day(row.get("OnDate"))}
            if kind == "permit":
                record["reviews"] = []
            if key in lists[kind]:
                raise PlacesError("The answer names one record twice; the grain of the query is wrong.")
            lists[kind][key] = record
        else:
            parts.append((kind, key, row))
    for kind, key, row in parts:
        side, _, what = kind.partition("_")
        record = lists[side].get(key)
        if record is None:
            raise PlacesError("The answer holds facts of a record that it does not list; it is not whole.")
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
            raise PlacesError("Stopped: the answer holds no %s, so no count would mean anything. This account may not see them, "
                             "or their name differs here. Send this message back." % what)


# The registered query (report id site_places): the narrower list, with the
# descriptions. The city's `compare` of December 27, 2026: the same results as
# the whole list on all 347 records, 19,110 rows instead of 171,588, in 19 s.
PLACES_SQL = places_sql(("range_end", "record_parcel", "work"), narrow=True)


# ---------------------------------------------------------------------------
# What the page is told
# ---------------------------------------------------------------------------

NAMESPACE = "DashboardSiteApprovals"
# One row per permit to show beside a record; a record with none of its own has
# one row that says so, because a record that is in no row was never compared.
APPROVED, CHECK, OLDER, NONE, UNABLE = "approved", "check", "older", "none", "unable"
FIELDS = ("RecordID", "SiteID1", "SiteID2", "SiteID3", "Result", "Reason", "PermitID", "PermitID1", "PermitID2", "PermitID3",
          "PermitStatus", "PermitOpened", "ApprovedOn", "Conditions", "Place", "Work")
ANSWER_KEY = ("RecordID", "SiteID1", "SiteID2", "SiteID3", "Result", "PermitID", "PermitID1", "PermitID2", "PermitID3")
# Doubts about the permit itself, not the place: whether its approval stands is
# then not sure, so staff are told to check instead of that it is approved.
UNSURE = frozenset(("review_state_unclear", "reviews_disagree", "opened_unknown", "rows_disagree", "permit_type_unknown",
                    "permit_status_unclear", "permit_status_not_recognised", "date_unknown"))
OTHER_ADDRESS = "same_parcel_other_address"


def _shown(c):
    """(result, reason) of one candidate, or None when it says nothing to staff:
    an explicitly different unit or parcel."""
    reasons = set(c["reasons"])
    if c["location"] == lm.NO_ALERT and OTHER_ADDRESS not in reasons:
        return None
    if reasons & UNSURE:
        return CHECK, "permit_unclear"
    # D-90: 2 of the 9 judged pairs of this kind were one project. Not enough
    # for an alert, too many to leave out of Full details.
    return (CHECK, "other_address") if OTHER_ADDRESS in reasons else (APPROVED, "")


def answer(rows):
    """The page's rows (dicts of FIELDS) from the site_places rows. Raises
    PlacesError when they are not one whole answer."""
    sites, permits = adapt(rows)
    whole(sites, permits)
    by_site, by_permit = ({r["key"]: r for r in side} for side in (sites, permits))
    out = []
    for result in lm.match(sites, permits, COMPLETE)["results"]:
        number = " ".join((by_site[result["key"]]["number"] or "").split())
        if not number:
            continue                                     # the page knows records by their number
        base = dict({"RecordID": number}, **{"SiteID%d" % n: result["key"][n] for n in (1, 2, 3)})
        shown = [(c, _shown(c)) for c in result["candidates"]]
        shown += [(c, (OLDER, "")) for c in result["older"] if c["location"] != lm.NO_ALERT]
        mine = []
        for c, what in shown:
            permit = by_permit[c["key"]]
            if what is None or not c["number"]:
                continue
            mine.append(dict(base, Result=what[0], Reason=what[1], PermitID=c["number"], PermitStatus=c["status"] or "",
                             PermitOpened=_iso(c["opened"]), ApprovedOn=_iso(c["approved_on"]), Conditions="Y" if c["conditions"] else "",
                             Place=lm.evidence([by_site[result["key"]]], [permit]), Work=" ".join((permit.get("work") or "").split()),
                             **{"PermitID%d" % n: c["key"][n] for n in (1, 2, 3)}))
        if result["result"] == lm.UNABLE:
            mine.append(dict(base, Result=UNABLE, Reason=" ".join(result["reasons"])))
        out += mine or [dict(base, Result=NONE)]
    return out


def _iso(day):
    return day.isoformat() if day else ""


def answer_xml(rows):
    """answer() in the plain form every database answer has (parseSourceRows)."""
    body = "\n".join("<Details %s/>" % " ".join("%s=%s" % (f, quoteattr(row[f])) for f in FIELDS if row.get(f)) for row in answer(rows))
    return ('<?xml version="1.0" encoding="utf-8"?>\n<Report xmlns="%s" Name="%s" DashboardSource="database"><Approvals>'
            '<Details_Collection>\n%s\n</Details_Collection></Approvals></Report>' % (NAMESPACE, NAMESPACE, body)).encode("utf-8")
