"""City-PC trial of the building plan approval match (SL2 to SL3, TRIAL-96).

A developer tool: no release contains it, the dashboard never calls it and it
changes nothing. It answers, on a city PC, what synthetic data cannot:

    python tools/site_approvals.py fields --live     do the location fields exist as expected?
    python tools/site_approvals.py counts --live     how many records match, and why (counts only)
    python tools/site_approvals.py lookup --live     one Site Plan record as the query reads it, on this screen only
    python tools/site_approvals.py pilot  --live     two files for the blind trial, kept on this PC
    python tools/site_approvals.py score FOLDER      the trial's result (counts only)

DRAFT_SQL IS NOT VERIFIED and is not a registered source. The other live
commands run `fields` first and stop when a table or column is missing. Only
after the trial does the query become a registered source, reviewed as one.

`fields`, `counts` and `score` print metadata and counts: never a record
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
            "record_parcel": ("B3PARCEL", KEY + ("B1_PARCEL_NBR", "REC_STATUS"))}
PARCEL_SOURCE = 155             # XPARADDR.SOURCE_SEQ_NBR, as the Historic query joins it; meaning unconfirmed
MAX_ROWS = 400000
MAX_BYTES = 96 * 1024 * 1024
TIMEOUT = 300
COLUMNS = ("Kind", "K1", "K2", "K3", "K4", "RecordID", "Status", "OnDate", "Task", "Active", "Complete", "Parcel",
           "HouseNo", "HouseEnd", "Fraction", "Dir", "Street", "Suffix", "SuffixDir", "UnitType", "Unit",
           "City", "State", "Zip")


class TrialError(Exception):
    """Something the person at the PC can act on; never upstream text."""


# ---------------------------------------------------------------------------
# The draft query: one result, one row per fact
# ---------------------------------------------------------------------------

def _select(kind, frm, **columns):
    """One branch of the result: every column, NULL where it has none."""
    names = {"Kind": "'%s'" % kind, **columns}
    return "SELECT " + ", ".join("%s AS %s" % (names.get(c, "NULL"), c) for c in COLUMNS) + "\n" + frm


def _keys(alias):
    return {"K%d" % (i + 1): "%s.%s" % (alias, k) for i, k in enumerate(KEY)}


def _same(a, b):
    return " AND ".join("%s.%s = %s.%s" % (a, k, b, k) for k in KEY)


def draft_sql(options=()):
    """The fixed query for the optional fields this database has.

    Both sides are returned whole, not as matched pairs: every active address
    and parcel, every Plan Review task, and every building plan permit in the
    city, near a Site Plan or not. The matcher needs them: a parcel that stands
    on several streets, and a permit without a place, show only in the whole
    list, and a street or parcel filter here would lose what it can still find
    under another spelling. A narrower query for daily use has to give the same
    results as this one first."""
    options = frozenset(options)
    if not options <= set(OPTIONAL):
        raise ValueError("unknown option")
    record = ", ".join("A." + k for k in KEY + ("B1_ALT_ID", "B1_APPL_STATUS", "B1_FILE_DD"))
    house_end = "CONVERT(varchar(20), y.B1_HSE_NBR_END)" if "range_end" in options else "NULL"
    address = dict(_keys("t"), HouseNo="CONVERT(varchar(20), y.B1_HSE_NBR_START)", HouseEnd=house_end,
                   Fraction="y.B1_HSE_FRAC_NBR_START", Dir="y.B1_STR_DIR", Street="y.B1_STR_NAME",
                   Suffix="y.B1_STR_SUFFIX", SuffixDir="y.B1_STR_SUFFIX_DIR", UnitType="y.B1_UNIT_TYPE",
                   Unit="y.B1_UNIT_START", City="y.B1_SITUS_CITY", State="y.B1_SITUS_STATE", Zip="y.B1_SITUS_ZIP")
    branches = []
    for kind, table in (("site", "#s"), ("permit", "#p")):
        addresses = "FROM %s AS t JOIN dbo.B3ADDRES AS y ON %s" % (table, _same("y", "t"))
        branches += [
            _select(kind, "FROM %s AS t" % table, **_keys("t"), RecordID="t.B1_ALT_ID", Status="t.B1_APPL_STATUS",
                    OnDate="CONVERT(varchar(10), t.B1_FILE_DD, 23)"),
            _select(kind + "_address", addresses + " WHERE y.REC_STATUS = 'A'", **address),
            _select(kind + "_parcel_by_address", addresses +
                    " JOIN dbo.XPARADDR AS x ON x.L1_ADDRESS_NBR = y.L1_ADDRESS_NBR AND x.SOURCE_SEQ_NBR = %d" % PARCEL_SOURCE +
                    " WHERE y.REC_STATUS = 'A' AND x.REC_STATUS = 'A'", **_keys("t"), Parcel="x.L1_PARCEL_NBR")]
        if "record_parcel" in options:
            branches.append(_select(kind + "_parcel_on_record", "FROM %s AS t JOIN dbo.B3PARCEL AS r ON %s WHERE r.REC_STATUS = 'A'"
                                    % (table, _same("r", "t")), **_keys("t"), Parcel="r.B1_PARCEL_NBR"))
    branches.append(_select(
        "permit_review", "FROM #p AS t JOIN dbo.GPROCESS AS G ON " + _same("G", "t") + " WHERE G.SD_PRO_DES = 'Plan Review'",
        **_keys("t"), Task="G.SD_PRO_DES", Status="G.SD_APP_DES", Active="G.SD_CHK_LV1", Complete="G.SD_CHK_LV2",
        OnDate="CONVERT(varchar(10), G.G6_STAT_DD, 23)"))
    return rs.remote_batch(
        "\nSET NOCOUNT ON;\n\n"
        "SELECT DISTINCT " + record + "\nINTO #s\n" + rs.LAND_USE_LIVE_CANDIDATE_FROM_SQL + ";\n\n"
        "SELECT " + record + "\nINTO #p\nFROM dbo.B1PERMIT AS A\n"
        "WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'\n  AND (" +
        " OR ".join("A.B1_ALT_ID LIKE '%s%%'" % t for t in lm.BUILDING_PLAN_TYPES) + ");\n\n" +
        "\nUNION ALL\n".join(branches) + ";\n\nDROP TABLE #s;\nDROP TABLE #p;\n")


# ---------------------------------------------------------------------------
# From the answer's rows to the two lists location_match reads
# ---------------------------------------------------------------------------

_FLAG = {"Y": True, "N": False}
_PARTS = {"number": "HouseNo", "number_end": "HouseEnd", "fraction": "Fraction", "direction": "Dir", "street": "Street",
          "suffix": "Suffix", "suffix_direction": "SuffixDir", "unit_type": "UnitType", "unit": "Unit",
          "city": "City", "state": "State", "zip": "Zip"}
_KINDS = {"site", "site_address", "site_parcel_by_address", "site_parcel_on_record", "permit", "permit_address",
          "permit_parcel_by_address", "permit_parcel_on_record", "permit_review"}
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
            record = {"key": key, "number": row.get("RecordID"), "status": row.get("Status"), "parcels": [], "addresses": []}
            record.update({"filed": _day(row.get("OnDate"))} if kind == "site" else {"reviews": []})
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
        elif what == "review":
            record["reviews"].append({"task": row.get("Task"), "status": row.get("Status"), "date": _day(row.get("OnDate")),
                                      "active": _FLAG.get((row.get("Active") or "").strip().upper()),
                                      "complete": _FLAG.get((row.get("Complete") or "").strip().upper())})
        elif what[len("parcel_"):] in PARCELS[parcels]:
            record["parcels"].append(row.get("Parcel"))
    return list(lists["site"].values()), list(lists["permit"].values())


def shape(value):
    """How a value is written, not what it is: 0709-12 is 9999-99."""
    return re.sub(r"[a-z]", "a", re.sub(r"[A-Z]", "A", re.sub(r"[0-9]", "9", str(value or "").strip())))


def summary(rows):
    """Counts only, for each way of reading parcels."""
    sites, permits = adapt(rows)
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


def matched(rows, parcels="both"):
    sites, permits = adapt(rows, parcels)
    return lm.match(sites, permits, {"sites": "complete", "permits": "complete"})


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


def read_live(options):
    """(rows, milliseconds). Raises when the answer is refused, over a limit or
    not in the expected form: a partial answer is never used."""
    spec = {"sql": "SITE_APPROVALS_SQL", "timeout": "SITE_APPROVALS_TIMEOUT", "ns": "DashboardSiteApprovals",
            "name": "DashboardSiteApprovals", "tablix": "Rows", "prefix": "", "omit_null": True, "label": "approval trial",
            "query_name": "tools/site_approvals.py", "why": "", "where": "the permit tables"}
    sd._SQL_REPORTS["site_approvals"] = spec
    sd.SITE_APPROVALS_SQL, sd.SITE_APPROVALS_TIMEOUT = draft_sql(options), TIMEOUT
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


def _place(record):
    return {"parcels": "; ".join(sorted({str(p) for p in record["parcels"] if p})),
            "addresses": "; ".join(sorted({" ".join(str(a[p]).strip() for p in lm.PARTS if a[p] and str(a[p]).strip())
                                           for a in record["addresses"]}))}


# ---------------------------------------------------------------------------
# The blind trial
# ---------------------------------------------------------------------------

PAIRS, LABELS = "PAIRS_TO_JUDGE.csv", "DO_NOT_OPEN_UNTIL_JUDGED.csv"
ANSWERS = ("yes", "no", "cannot tell")
# How many pairs of each kind; the rest of a short kind goes unfilled and is said.
SAMPLE = (("same_location", 12), ("possible", 12), ("no_alert", 6), ("older", 4), ("near_not_named", 10))
FIELDS = ("Pair", "Site Plan record", "Building permit", "Same place? (yes / no / cannot tell)",
          "Same project? (yes / no / cannot tell)", "Note")


def sample(rows, parcels="both"):
    """[(kind, site number, permit number, site key, permit key)]: a fixed,
    varied choice (by a hash of both keys, never the first rows). A kind names
    what the matcher says of the PAIR: `same_location` only when the record's
    result is that too. near_not_named: same street or parcel, but not named."""
    sites, permits = adapt(rows, parcels)
    by_key = {p["key"]: p for p in permits}
    streets = collections.defaultdict(set)
    for p in permits:
        for a in p["addresses"]:
            if (a["street"] or "").strip():
                streets[a["street"].strip().upper()].add(p["key"])
    numbers = {s["key"]: s for s in sites}
    pools = collections.defaultdict(list)
    for r in lm.match(sites, permits, {"sites": "complete", "permits": "complete"})["results"]:
        named = set()
        for c in r["candidates"]:
            named.add(c["key"])
            kind = "possible" if c["location"] == lm.SAME and r["result"] != lm.SAME else c["location"]
            pools[kind].append((r["key"], c["key"]))
        for c in r["older"]:
            named.add(c["key"])
            pools["older"].append((r["key"], c["key"]))
        near = {k for a in numbers[r["key"]]["addresses"] for k in streets.get((a["street"] or "").strip().upper(), ())}
        # One neighbour of each record is enough to choose from.
        rest = sorted(near - named, key=lambda k: _order(r["key"], k))[:1]
        pools["near_not_named"] += [(r["key"], k) for k in rest]
    out = []
    for kind, wanted in SAMPLE:
        used = set()                                     # one pair of a record first, for variety
        ordered = sorted(pools[kind], key=lambda pair: _order(*pair))
        first = [p for p in ordered if not (p[0] in used or used.add(p[0]))]
        chosen = (first + [p for p in ordered if p not in set(first)])[:wanted]
        out += [(kind, numbers[s]["number"], by_key[p]["number"], s, p) for s, p in chosen]
    return sorted(out, key=lambda item: _order(item[4], item[3]))      # the kinds mixed


def _order(*keys):
    return hashlib.sha256(repr(keys).encode("utf-8")).hexdigest()


def write_pilot(folder, chosen):
    if os.path.isdir(folder) and os.listdir(folder):
        raise TrialError("That folder is not empty. Choose a new one, so that no earlier answers are overwritten.")
    here = os.path.abspath(folder)
    while True:
        if os.path.isdir(os.path.join(here, ".git")):
            raise TrialError("Choose a folder outside a Git checkout: the files hold real record numbers.")
        here, last = os.path.dirname(here), here
        if here == last:
            break
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, PAIRS), "w", encoding="utf-8-sig", newline="") as fh:
        out = csv.writer(fh)
        out.writerow(FIELDS)
        for n, item in enumerate(chosen, 1):
            out.writerow([n, item[1], item[2], "", "", ""])
    with open(os.path.join(folder, LABELS), "w", encoding="utf-8-sig", newline="") as fh:
        out = csv.writer(fh)
        out.writerow(("Pair", "Site Plan record", "Building permit", "Matcher"))
        for n, item in enumerate(chosen, 1):
            out.writerow([n, item[1], item[2], item[0]])
    return dict(collections.Counter(item[0] for item in chosen))


def _table(path):
    try:
        with open(path, encoding="utf-8-sig", newline="") as fh:
            text = fh.read()
    except UnicodeDecodeError:                            # Excel saved it as ANSI
        with open(path, encoding="cp1252", newline="") as fh:
            text = fh.read()
    except OSError:
        raise TrialError("%s cannot be read. Close it in Excel and try again." % os.path.basename(path)) from None
    lines = text.splitlines()
    return list(csv.reader(lines, delimiter=";" if lines and lines[0].count(";") > lines[0].count(",") else ","))[1:]


def score(folder):
    """Counts only. A row added by hand without a pair number is a match staff
    already knew: whether the matcher named it cannot be seen here, so it must
    say so in Note ("named" or "missed", after the labels are opened)."""
    labels = {row[0]: row for row in _table(os.path.join(folder, LABELS)) if row}
    kinds, problems, known = collections.defaultdict(collections.Counter), [], collections.Counter()
    projects, seen = collections.Counter(), set()
    for n, row in enumerate(_table(os.path.join(folder, PAIRS)), 2):
        row = [cell.strip() for cell in row] + [""] * (6 - len(row))
        if not any(row):
            continue
        place, project = " ".join(row[3].lower().split()), " ".join(row[4].lower().split())
        if not row[0]:
            note = row[5].lower()
            if place != "yes" or note not in ("named", "missed"):
                problems.append("line %d: a known match needs yes in Same place, and named or missed in Note" % n)
            else:
                known[note] += 1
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
    if len(seen) + len([p for p in problems if "agree" in p]) < len(labels):
        problems.append("%d pairs are missing from the file" % (len(labels) - len(seen)))
    judged = sum(c for k in kinds.values() for a, c in k.items() if a != "not judged")
    wrong = kinds["same_location"]["no"]
    unsure = kinds["same_location"]["cannot tell"] + kinds["same_location"]["not judged"]
    missed = kinds["near_not_named"]["yes"] + kinds["no_alert"]["yes"] + known["missed"]
    if problems or judged < 30 or not kinds["same_location"]["yes"] + wrong:
        verdict = "not finished"
    elif wrong:
        verdict = "blocked: a confident match was wrong"
    elif unsure:
        verdict = "not finished: every confident match needs yes or no"
    else:
        verdict = "no wrong confident match in this sample"
    return {"verdict": verdict, "judged": judged, "wrong_confident": wrong, "missed": missed,
            "by_kind": {k: dict(v) for k, v in sorted(kinds.items())}, "known_matches": dict(known),
            "confident_and_same_project": dict(projects), "problems": problems}


# ---------------------------------------------------------------------------

def main(argv=None, out=print, ask=input):
    parser = argparse.ArgumentParser(description="City-PC trial of the building plan approval match.")
    parser.add_argument("command", choices=("fields", "counts", "lookup", "pilot", "score"))
    parser.add_argument("folder", nargs="?", help="pilot: a new folder to write; score: that folder")
    parser.add_argument("--live", action="store_true", help="read the city's database with your Windows sign-in")
    parser.add_argument("--parcels", choices=sorted(PARCELS), default="both", help="which parcels to compare (pilot)")
    args = parser.parse_args(argv)
    try:
        if args.command == "score":
            if not args.folder:
                raise TrialError("Name the folder that pilot wrote.")
            result = score(args.folder)
            out(json.dumps(result, indent=2))
            return 0 if not result["problems"] else 1
        if args.command == "pilot" and not args.folder:
            raise TrialError("Name a new folder for the two files.")
        if not args.live:
            raise TrialError("Nothing was run. Add --live on an authorized city PC.")
        fields = live_fields()
        if args.command == "fields" or not fields["ok"]:
            out(json.dumps(fields, indent=2))
            if not fields["ok"]:
                out("Stopped: the fields above are missing, or this account may not see them. Nothing else was read.")
            return 0 if fields["ok"] else 1
        rows, ms = read_live(fields["options"])
        if args.command == "counts":
            out(json.dumps(dict(summary(rows), options=fields["options"], milliseconds=ms), indent=2))
        elif args.command == "pilot":
            made = write_pilot(args.folder, sample(rows, args.parcels))
            out(json.dumps({"written": made, "wanted": dict(SAMPLE), "parcels": args.parcels}, indent=2))
            out("Judge %s first. Open %s only afterwards. Both hold real record numbers: keep them on this PC." % (PAIRS, LABELS))
        else:
            sites, _permits = adapt(rows)
            wanted = ask("Site Plan record number: ").strip().upper()
            found = [s for s in sites if (s["number"] or "").strip().upper() == wanted]
            if not found:
                out("Not in the list, which holds records opened in the last year that are not closed.")
            for s in found:
                place = _place(s)
                out("Parcels:   %s\nAddresses: %s\nFiled:     %s" % (place["parcels"] or "none", place["addresses"] or "none", s["filed"]))
        return 0
    except (TrialError, discovery.DiscoveryError) as exc:
        out(str(exc))
        return 1


if __name__ == "__main__":
    sys.exit(main())
