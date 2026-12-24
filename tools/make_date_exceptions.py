"""Made-up copies of the two open date exceptions (TRIAL-99; development only).

    python tools/make_date_exceptions.py           rewrite tests/fixtures/date_exceptions.json
    python tools/make_date_exceptions.py --check   exit 1 if it is out of date

Written by hand from #365 and #366: the table rows, and the counts that
tools/date_exceptions.py must give for them. The file holds the answers the real
queries return, for tests/js/date-exceptions.test.js, which holds what the
dashboard shows TODAY. Nothing here decides what it should show: that waits for
the counts. Synthetic values only.
"""

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "tools")]

import co_sqlite  # noqa: E402
import date_exceptions as de  # noqa: E402
import decision_cases as dc  # noqa: E402
import make_co_cases as co  # noqa: E402
import make_issued_cases as issued  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_emulate  # noqa: E402

PATH = os.path.join(ROOT, "tests", "fixtures", "date_exceptions.json")
A = "APPROVED"
HISTORY = dc.KEY + ", SD_PRO_DES, SD_APP_DES, SD_APP_DD"
CO_TASK = "Certificate of Occupancy"
FAILED = {"done": None, "status": "Failed", "result": "DENIED"}


def inspection_cases():
    """Issued 200 days before the fixed clock (18 March 2099)."""
    ago = issued.ago

    def case(n, cid, title, **kw):
        return issued.Case(n, cid, title, ago(200), **kw)
    return [
        case(1, "D1", "approved 10 days ago, then a failure with no date").insp(done=ago(10)).insp(sched=ago(3), **FAILED),
        case(2, "D2", "a failure with no date, then approved 10 days ago").insp(sched=ago(30), **FAILED).insp(done=ago(10)),
        case(3, "D3", "failed 40 days ago, and a failure with no date").insp(done=ago(40), status="Failed", result="DENIED").insp(sched=ago(3), **FAILED),
        case(4, "D4", "only a failure with no date").insp(sched=ago(3), **FAILED),
        case(5, "D5", "approved 10 days ago, and an approval with no date").insp(done=ago(10)).insp(sched=ago(3), done=None, result=A),
        case(6, "D6", "approved 10 days ago; the undated failure was deleted, and one rescheduled").insp(done=ago(10))
        .insp(sched=ago(3), rec="I", **FAILED).insp(sched=ago(2), done=None, status="Rescheduled", result="DENIED"),
        case(7, "D7", "as D1, but the permit is closed", closed=ago(1)).insp(done=ago(10)).insp(sched=ago(3), **FAILED),
        case(8, "D8", "approved 10 days ago, then Not Ready with no date").insp(done=ago(10)).insp(sched=ago(3), done=None, status="Not Ready", result="DENIED"),
        case(10, "D10", "approved 10 days ago, then Not Approved with no date").insp(done=ago(10)).insp(sched=ago(3), done=None, status="Not Approved", result="DENIED"),
        case(9, "D9", "a result 10 days ago whose status is empty, then a failure with no date").insp(done=ago(10), status=None).insp(sched=ago(3), **FAILED),
    ]


def certificate_cases():
    """[(case, history rows of its certificate task)]; the clock is 20 December 2026."""
    def base(n, cid, title):
        c = co.Case(n, cid, title).permit().issued().final("Approved")
        c.trades()
        return c.task("Inspection", "Complete", "N", "Y", "2026-11-02T15:00:00").paid()
    return [
        (base(1, "E1", "issued on 30 November, reopened in place on 14 December").task(CO_TASK, None, "Y", "N", "2026-12-14"),
         [("Issued", "2026-11-30"), (None, "2026-12-14")]),
        (base(2, "E2", "never completed").task(CO_TASK, None, "Y", "N", "2026-12-14"), [("In Review", "2026-12-14")]),
        (base(3, "E3", "reopened as a new row: the page already sees it").task(CO_TASK, "Issued", "N", "Y", "2026-11-30")
         .task(CO_TASK, None, "Y", "N", "2026-12-14"), [("Issued", "2026-11-30")]),
        (base(4, "E4", "as E1, but Accela gives its own start date: right already").task(CO_TASK, None, "Y", "N", "2026-12-14", start="2026-12-14"),
         [("Issued", "2026-11-30")]),
        (base(5, "E5", "completed, and the history does not say so").task(CO_TASK, "Issued", "N", "Y", "2026-11-30"), []),
        (base(6, "E6", "completed without a status").task(CO_TASK, None, "N", "Y", "2026-11-30"), [(None, "2026-11-30")]),
        (base(7, "E7", "as E4, but Accela kept the start date of the first run").task(CO_TASK, None, "Y", "N", "2026-12-14", start="2026-11-02"),
         [("Issued", "2026-11-30")]),
        (base(8, "E8", "its own start date, never completed").task(CO_TASK, None, "Y", "N", "2026-12-14", start="2026-11-02"),
         [("In Review", "2026-11-20")]),
        (base(9, "E9", "as E7, completed on the day it started; the entry has a time").task(CO_TASK, None, "Y", "N", "2026-12-14", start="2026-11-02T15:00:00"),
         [("Issued", "2026-11-02T08:00:00")]),
        (base(10, "E10", "as E7, but the entry has no date").task(CO_TASK, None, "Y", "N", "2026-12-14", start="2026-11-02"), [("Issued", None)]),    ]


# By hand, from the cases above.
EXPECTED = {"only_undated": {"permits": 1}, "undated_failure_beside_a_date": {"permits": 6}, "undated_failure_hidden": {"permits": 5},
            "undated_failure_hidden_and_numbered_later": {"permits": 4},
            "completing_statuses": {"(blank)": 1, "Issued": 2}, "completions_in_history": {"in history": 2, "not in history": 1},
            "history_of_open_tasks": {"(blank)": 1, "In Review": 1, "Issued": 1},
            "history_after_own_start": {"In Review": 1, "Issued": 3}}


def tables():
    """(issued database, certificate database), filled."""
    first = issued.connect()
    issued.load(first, [c.data() for c in inspection_cases()])
    second = sql_emulate.connect(dict(co_sqlite.TABLES, GPROCESS_HISTORY=HISTORY), co_sqlite.NUMERIC)
    found = certificate_cases()
    co.load(second, [c.data() for c, _history in found])
    for c, history in found:
        for status, day in history:
            sql_emulate.insert(second, "GPROCESS_HISTORY", list(c.ids) + [CO_TASK, status, day])
    return first, second


def counted():
    first, second = tables()
    try:
        return {name: {r["Name"]: int(r["N"]) for r in sql_emulate.rows(second if name not in de.ONE_NUMBER else first, sql, issued.NOW)}
                for name, sql in de.COUNTS.items()}
    finally:
        first.close()
        second.close()


def build():
    first, second = tables()
    try:
        answers = {"list": issued.answer_xml(sql_emulate.rows(first, rs.ISSUED_SQL, issued.NOW)),
                   "summary": issued.summary_xml(sql_emulate.rows(first, rs.ISSUED_INSPECTIONS_SQL, issued.NOW)),
                   "certificates": co.answer_xml(co_sqlite.rows(second, rs.CO_SQL))}
    finally:
        first.close()
        second.close()
    records = {c.id: c.alt for c in inspection_cases()}
    records.update({c.id: c.alt for c, _history in certificate_cases()})
    return json.dumps({"note": "Written by tools/make_date_exceptions.py. Synthetic values only.", "records": records, "answers": answers},
                      indent=1, sort_keys=True) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true")
    return dc.write_or_check([(PATH, build())], parser.parse_args(argv).check, "tools/make_date_exceptions.py")


if __name__ == "__main__":
    sys.exit(main())
