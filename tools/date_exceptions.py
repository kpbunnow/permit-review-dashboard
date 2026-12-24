"""Do the two open date exceptions happen in Accela? Counts only (TRIAL-99).

    python tools/date_exceptions.py                    the counts as text for SSMS; reads nothing
    python tools/date_exceptions.py --live             run them on a city PC and say what each means

A developer tool: no release contains it and it changes nothing. It prints
counts and status names, never a permit. Each answer comes with its next step,
so that nothing is built for a case that does not exist:

  A failure without a date beside a dated result. The dated one decides, so a
  dated approval can hide a failure (#365).
  A certificate task reopened in place. Accela keeps one row for it, so the page
  cannot see that it was completed before and may count from an old step (#366).

The made-up copies of both cases, and what the dashboard shows for them today,
are in tools/make_date_exceptions.py. Standard library only.
"""

import argparse
import json
import os
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "tools")]

import report_scripts as rs  # noqa: E402
import sql_discovery as discovery  # noqa: E402

sd = discovery.sd

_DONE = ("FROM dbo.G6ACTION AS I WHERE " + rs._co_same("I", "A") + " AND I.REC_STATUS = 'A' "
         "AND ISNULL(I.INSP_RESULT_TYPE,'') <> '' AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled'")
_UNDATED_FAILURE = "EXISTS (SELECT 1 " + _DONE + " AND I.G6_COMPL_DD IS NULL AND I.G6_STATUS = 'Failed')"
# The result that decides today, as ISSUED_INSPECTIONS_SQL orders them.
_DECIDES = "(SELECT TOP 1 I.%s " + _DONE + " AND I.G6_COMPL_DD IS NOT NULL ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC)"
_HIDDEN = _UNDATED_FAILURE + " AND " + _DECIDES % "G6_STATUS" + " <> 'Failed'"
_CO = "SD_PRO_DES = 'Certificate of Occupancy'"
_OPEN = ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " + rs._co_same("G", "A") + " AND G." + _CO +
         " AND G.SD_CHK_LV1 = 'Y' AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y') AND NOT " + rs._CO_TASK_DONE)


def _permits(condition):
    return rs.remote_batch("\nSELECT 'permits' AS Name, CONVERT(varchar(20), COUNT_BIG(*)) AS N " + rs.ISSUED_CANDIDATE_FROM_SQL +
                           " AND " + condition + ";\n")


COUNTS = {
    # Issued permits whose completed inspections all lack a date: listed since 7.54.
    "only_undated": _permits("EXISTS (SELECT 1 " + _DONE + ") AND NOT EXISTS (SELECT 1 " + _DONE + " AND I.G6_COMPL_DD IS NOT NULL)"),
    # A failure without a date beside a dated result of any kind.
    "undated_failure_beside_a_date": _permits(_UNDATED_FAILURE + " AND EXISTS (SELECT 1 " + _DONE + " AND I.G6_COMPL_DD IS NOT NULL)"),
    # ... where the dated result that decides is no failure: the failure is hidden.
    "undated_failure_hidden": _permits(_HIDDEN),
    # ... and the hidden failure has the higher inspection number, so it was probably requested later.
    "undated_failure_hidden_and_numbered_later": _permits(
        _HIDDEN + " AND EXISTS (SELECT 1 " + _DONE + " AND I.G6_COMPL_DD IS NULL AND I.G6_STATUS = 'Failed' AND I.G6_ACT_NUM > " +
        _DECIDES.replace("I.", "J.").replace(" AS I ", " AS J ") % "G6_ACT_NUM" + ")"),
    # The statuses that completed certificate tasks have now ...
    "completing_statuses": rs.remote_batch(
        "\nSELECT ISNULL(NULLIF(G.SD_APP_DES,''),'(blank)') AS Name, CONVERT(varchar(20), COUNT_BIG(*)) AS N FROM dbo.B1PERMIT AS A "
        "JOIN dbo.GPROCESS AS G ON " + rs._co_same("G", "A") + " AND G." + _CO + " AND G.SD_CHK_LV2 = 'Y' "
        "WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A' AND (A.B1_ALT_ID LIKE 'BLDNRC%' OR A.B1_ALT_ID LIKE 'BLDNCC%') "
        "GROUP BY ISNULL(NULLIF(G.SD_APP_DES,''),'(blank)');\n"),
    # ... and those in the history of tasks that are open, with no completed row beside them.
    "history_of_open_tasks": rs.remote_batch(
        "\nSELECT ISNULL(NULLIF(H.SD_APP_DES,''),'(blank)') AS Name, CONVERT(varchar(20), COUNT_BIG(DISTINCT L.B1_ALT_ID)) AS N FROM ("
        "SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID " + rs.CO_LIST_FROM_SQL + " AND " + _OPEN +
        ") AS L JOIN dbo.GPROCESS_HISTORY AS H ON " + rs._co_same("H", "L") + " AND H." + _CO + " "
        "GROUP BY ISNULL(NULLIF(H.SD_APP_DES,''),'(blank)');\n"),
}


def next_steps(found):
    """[(question, answer, next step)] from {count name: {name: number}}."""
    def n(name):
        return found[name].get("permits", 0)
    hidden, later = n("undated_failure_hidden"), n("undated_failure_hidden_and_numbered_later")
    out = [("Issued permits whose completed inspections all lack a date", n("only_undated"),
            "Nothing to build: 7.54 lists them. Expect about this many more permits in the inspection queues."),
           ("Failed inspections without a date, hidden by a dated result", hidden,
            "Drop this part of TRIAL-99: the case does not exist." if not hidden else
            "Build it: these permits need a line that says the order cannot be told and to verify in Accela. "
            "For %d of them the hidden failure has the higher number, so it was probably the later one. "
            "Decide first in which queue they belong." % later)]
    completing = {name.strip().lower() for name in found["completing_statuses"]} - {"(blank)"}
    reopened = {name: count for name, count in found["history_of_open_tasks"].items() if name.strip().lower() in completing}
    blank = found["history_of_open_tasks"].get("(blank)", 0)
    if not completing:
        out.append(("Certificate tasks reopened in place", "unknown",
                    "No completed certificate task has a status, so the history cannot show it. Look at one reopened task in Accela."))
    else:
        most = max(reopened.values(), default=0)
        out.append(("Certificate tasks reopened in place (the most for one completing status)", most,
                    ("Drop this part of TRIAL-99: the case does not exist." if not blank else
                     "Not proven: %d open tasks have a history entry without a status. Look at one in Accela." % blank) if not most else
                    "Build it: the certificate query needs one more fact, an earlier completing status in the task's history (%s). "
                    "Then the page shows no start date for them, as for other reopened tasks." % ", ".join(sorted(reopened))))
    return out


def run_live(name):
    spec = {"sql": "DATE_EXCEPTIONS_SQL", "timeout": "DATE_EXCEPTIONS_TIMEOUT", "ns": "DashboardDateExceptions",
            "name": "DashboardDateExceptions", "tablix": "Rows", "prefix": "", "omit_null": True, "label": "date exceptions",
            "query_name": "tools/date_exceptions.py", "why": "", "where": "the permit tables"}
    sd._SQL_REPORTS["date_exceptions"] = spec
    sd.DATE_EXCEPTIONS_SQL, sd.DATE_EXCEPTIONS_TIMEOUT = COUNTS[name], 300
    try:
        data = sd._run_sql_report("date_exceptions", budget={"max_rows": 500, "max_bytes": 1024 * 1024, "max_value_chars": 256})
    except sd.SSRSError as exc:
        raise discovery.DiscoveryError(discovery._category(exc), discovery.sql_place(exc)) from None
    finally:
        sd._SQL_REPORTS.pop("date_exceptions", None)
    try:
        root = ET.fromstring(data)
        if root.tag != "{DashboardDateExceptions}Report":
            raise ValueError()
        return {el.attrib["Name"]: int(el.attrib["N"]) for el in root.iter("{DashboardDateExceptions}Details")}
    except (ET.ParseError, KeyError, ValueError):
        raise discovery.DiscoveryError("the answer could not be read") from None


def main(argv=None, out=print):
    parser = argparse.ArgumentParser(description="Count the two open date exceptions.")
    parser.add_argument("--live", action="store_true", help="run on a city PC with your Windows sign-in")
    args = parser.parse_args(argv)
    if not args.live:
        for name, sql in COUNTS.items():
            out("-- %s\n%s" % (name, sql.strip()))
        return 0
    found, failed = {}, {}
    for name in COUNTS:
        try:
            found[name] = run_live(name)
        except discovery.DiscoveryError as exc:
            failed[name] = dict({"problem": str(exc)}, **exc.place)
    out(json.dumps({"counts": found, "failed": failed}, indent=2))
    if failed:
        out("Not every count ran, so there is no next step yet. Send this back as it is.")
        return 1
    for question, answer, step in next_steps(found):
        out("\n%s: %s\n  %s" % (question, answer, step))
    return 0


if __name__ == "__main__":
    sys.exit(main())
