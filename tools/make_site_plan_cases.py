"""Site Plan decision cases (DV4; development only).

Writes synthetic fixtures the decision audit reads:

  tests/fixtures/site_plan_cases.json        every case: the Accela table rows
                                             it puts in the database and what
                                             staff must see, written by hand
                                             from the documented rules
                                             (LAND_USE_LIVE_SQL's comment in
                                             report_scripts.py, the readiness
                                             and filter comments in
                                             56-land-use.js and 80-filtering.js,
                                             SP2), never derived from the code
                                             under test: listed or not, the
                                             task rows the query returns, the
                                             tasks the record shows, the LM
                                             Agency Verification verdict and
                                             some ages; and the task, staff,
                                             department and LM queue filters,
                                             each with the tasks it must match
  tests/fixtures/site_plan_cases_answer.xml  the answer the real
                                             LAND_USE_LIVE_SQL returns for the
                                             cases, in the server's XML shape

The clock is fixed: Wednesday 18 March 2099, 9:00 (a month with no city
holiday). The window is records opened from the same day a year back
(2098-03-18) through today.

  python tools/make_site_plan_cases.py           rewrite both fixtures
  python tools/make_site_plan_cases.py --check   exit 1 if either is out of date

tests/test_site_plan_cases.py (SQL, probe, server) and
tests/js/site-plan-cases.test.js (reader, tasks, readiness, filters, ages)
read them. Synthetic values only: 2099 record numbers, example.com.
"""

import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import decision_cases as dc  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_emulate  # noqa: E402

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "site_plan_cases.json")
ANSWER_PATH = os.path.join(ROOT, "tests", "fixtures", "site_plan_cases_answer.xml")
NOW = "2099-03-18 09:00:00"
KEY = dc.KEY
ORG = ["AGENCY_CODE", "BUREAU_CODE", "DIVISION_CODE", "SECTION_CODE", "GROUP_CODE", "OFFICE_CODE"]
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_FILE_DD, B1_APP_TYPE_ALIAS",
    "GPROCESS": KEY + ", RELATION_SEQ_ID, SD_STP_NUM, SD_PRO_ORD, SD_PRO_DES, SD_APP_DES, SD_CHK_LV1, SD_CHK_LV2, "
                "G6_STAT_DD, G6_ASGN_DD, SD_COMMENT, ASGN_FNAME, ASGN_MNAME, ASGN_LNAME, GA_FNAME, GA_MNAME, GA_LNAME, " +
                ", ".join("ASGN_" + c for c in ORG) + ", " + ", ".join("SD_" + c for c in ORG),
    "GPROCESS_GROUP": KEY + ", RELATION_SEQ_ID, PARENTTASKNAME",
    "G3DPTTYP": "SERV_PROV_CODE, " + ", ".join("R3_" + c for c in ORG) + ", R3_DEPTNAME",
    "BWORKDES": KEY + ", B1_WORK_DESC",
    "B3CONTACT": KEY + ", B1_CONTACT_NBR, B1_CONTACT_TYPE, B1_FNAME, B1_LNAME, B1_BUSINESS_NAME, B1_EMAIL, REC_STATUS",
}
NUMERIC = {"RELATION_SEQ_ID", "SD_STP_NUM", "SD_PRO_ORD", "B1_CONTACT_NBR"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}
LM = "LM Agency Verification"
# Departments by their six organisation codes (G3DPTTYP).
DEPTS = {"Planning Division": "PLN", "Traffic Engineering": "TRF", "Fire Prevention": "FIR", "Zoning Office": "ZON"}
# People and their departments.
STAFF = {"Pat Example": "Planning Division", "Sam Test": "Traffic Engineering", "Lee Placeholder": "Zoning Office",
         "Alex Sample": "Fire Prevention"}


def connect():
    return sql_emulate.connect(TABLES, NUMERIC)


def march(day):
    return "2099-03-%02d" % day


def lm_child(name):
    """How the page names a subtask of LM Agency Verification."""
    return LM + " \u203a " + name


class Case(dc.Case):
    def __init__(self, n, cid, title, prefix="LNDUSE", opened=None, status="In Review", rec="A", agency=dc.AGENCY):
        super().__init__(COLUMNS, n, cid, title, "%s-2099-%05d" % (prefix, n), "99LND", agency)
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_APPL_STATUS=status,
                 B1_FILE_DD=opened or march(2), B1_APP_TYPE_ALIAS="Site Plan Review")
        self.add("BWORKDES", B1_WORK_DESC="Synthetic case " + cid)
        self.add("B3CONTACT", B1_CONTACT_NBR=1, B1_CONTACT_TYPE="Applicant", B1_FNAME="Pat", B1_LNAME="Example",
                 B1_BUSINESS_NAME="Example Builders", B1_EMAIL="pat@example.com", REC_STATUS="A")
        self.step, self.groups = 0, set()

    def task(self, name, active="Y", done="N", status="In Review", proc=1, who=None, day=16, order=None):
        """One GPROCESS row. who: the assigned person (their department is the
        assigned department); proc: the workflow process (2 is the LM Agency
        Verification subprocess, given its parent by group())."""
        self.step += 1
        names = {}
        if who:
            first, last = who.split(" ")
            code = DEPTS[STAFF[who]]
            names = dict(ASGN_FNAME=first, ASGN_LNAME=last, GA_FNAME=first, GA_LNAME=last,
                         **{"ASGN_" + c: code for c in ORG}, **{"SD_" + c: code for c in ORG})
        self.add("GPROCESS", RELATION_SEQ_ID=proc, SD_STP_NUM=self.step, SD_PRO_ORD=order or self.step,
                 SD_PRO_DES=name, SD_APP_DES=status, SD_CHK_LV1=active, SD_CHK_LV2=done,
                 G6_STAT_DD=march(day) if day else None, G6_ASGN_DD=march(day) if who and day else None, **names)
        return self

    def group(self, proc=2, parent=LM):
        self.add("GPROCESS_GROUP", RELATION_SEQ_ID=proc, PARENTTASKNAME=parent)
        return self

    def lm(self, active="Y", done="N", status="In Review", proc=2):
        """The LM Agency Verification parent task and its subprocess."""
        self.task(LM, active, done, status)
        if proc not in self.groups:
            self.groups.add(proc)
            self.group(proc)
        return self

    def sub(self, name, active="N", done="Y", status="Approved", who=None, day=16, proc=2):
        return self.task(name, active, done, status, proc, who, day)

    def expects(self, rows=(), shown=None, lm=None, total=0, completed=0, remaining=None, ages=None, refused=False):
        """By hand. rows: the task labels the query returns (empty: not
        listed). shown: the tasks the record shows (default: every row).
        lm: the LM Agency Verification verdict (ready, one, check, progress,
        or None with no open parent); total/completed: its subtasks;
        remaining: the one agency left. ages: {label: business days}.
        refused: the page refuses the whole answer that holds this record
        (it gets its own answer, kept out of the shared one)."""
        rows = list(rows)
        self.expect = {"listed": bool(rows), "rows": sorted(rows),
                       "shown": sorted(rows if shown is None else shown), "lm": lm, "total": total,
                       "completed": completed, "remaining": remaining, "ages": ages or {}, "refused": refused}
        return self


def hand_cases():
    c = []
    add = c.append
    PR = "Planning Review"
    # --- The window and population (LAND_USE_LIVE_SQL).
    add(Case(1, "W01", "opened today", opened=march(18)).task(PR, who="Pat Example", day=18)
        .expects([PR], ages={PR: 0}))
    add(Case(2, "W02", "opened exactly one year ago", opened="2098-03-18").task(PR).expects([PR]))
    add(Case(3, "W03", "opened a year and a day ago", opened="2098-03-17").task(PR).expects())
    add(Case(4, "W04", "opened tomorrow", opened="2099-03-19").task(PR).expects())
    add(Case(5, "W05", "LNDMAP record", prefix="LNDMAP").task(PR).expects([PR]))
    add(Case(6, "W06", "LNDMAC record", prefix="LNDMAC").task(PR).expects([PR]))
    add(Case(7, "W07", "LNDSPR record", prefix="LNDSPR").task(PR).expects([PR]))
    add(Case(8, "W08", "another land use prefix", prefix="LNDOTH").task(PR).expects())
    add(Case(9, "W09", "a building permit", prefix="BLDRES").task(PR).expects())
    add(Case(10, "W10", "closed record", status="Closed").task(PR).expects())
    add(Case(11, "W11", "record status closed in other case, with a trailing space: still Closed", status="closed ").task(PR).expects())
    add(Case(12, "W12", "inactive record", rec="I").task(PR).expects())
    add(Case(13, "W13", "another agency", agency="OTHERTOWN").task(PR).expects())
    add(Case(14, "W14", "only finished or inactive tasks").task(PR, active="N", done="Y", status="Approved")
        .task("Zoning Review", active="N", done="N", status=None).expects())
    add(Case(15, "W15", "one active task beside an inactive finished one")
        .task("Zoning Review", active="N", done="Y", status="Approved").task(PR).expects([PR]))
    add(Case(16, "W16", "active and complete (awaiting advance): listed, Review done")
        .task(PR, active="Y", done="Y", status="Approved").expects([PR]))

    # --- LM Agency Verification readiness (the parent active, at least one
    # reported subtask, every subtask explicitly complete).
    te, fp, ze = "Traffic Engineering", "Fire Prevention", "Zoning Office"
    add(Case(21, "P01", "every subtask complete: ready").lm().sub(te).sub(fp).sub(ze, active="Y")
        .expects([LM, lm_child(te), lm_child(fp), lm_child(ze)], lm="ready", total=3, completed=3))
    add(Case(22, "P02", "one agency left, assigned").lm().sub(fp).sub(te, active="Y", done="N", status="In Review",
                                                                      who="Sam Test", day=11)
        .expects([LM, lm_child(fp), lm_child(te)], lm="one", total=2, completed=1, remaining=te,
                 ages={lm_child(te): 5}))
    add(Case(23, "P03", "two agencies left").lm().sub(fp).sub(te, active="Y", done="N", status="In Review")
        .sub(ze, active="Y", done="N", status="In Review")
        .expects([LM, lm_child(fp), lm_child(te), lm_child(ze)], lm="progress", total=3, completed=1))
    add(Case(24, "P04", "an inactive unfinished subtask: check, and not shown as work").lm().sub(fp)
        .sub(te, active="N", done="N", status=None)
        .expects([LM, lm_child(fp), lm_child(te)], shown=[LM, lm_child(fp)], lm="check", total=2, completed=1))
    add(Case(25, "P05", "no subtasks reported").lm().expects([LM], lm="check"))
    add(Case(26, "P06", "a subtask with no completion flag").lm().sub(fp).sub(te, active="Y", done=None)
        .expects([LM, lm_child(fp), lm_child(te)], lm="check", total=2, completed=1))
    add(Case(27, "P07", "the parent finished: its subtasks are not read").task(PR)
        .lm(active="N", done="Y", status="Approved").sub(fp).sub(te)
        .expects([PR]))
    add(Case(28, "P08", "two open parents").lm().lm(proc=2).sub(fp)
        .expects([LM, LM, lm_child(fp)], lm="check", total=1, completed=1))
    add(Case(29, "P09", "a reopened subtask: active again and not complete").lm().sub(fp)
        .sub(te, active="Y", done="N", status="Reopened", who="Sam Test")
        .expects([LM, lm_child(fp), lm_child(te)], lm="one", total=2, completed=1, remaining=te))
    add(Case(30, "P10", "Approved text without the completion flag is not complete").lm().sub(fp)
        .sub(te, active="Y", done="N", status="Approved", who="Sam Test")
        .expects([LM, lm_child(fp), lm_child(te)], lm="one", total=2, completed=1, remaining=te))
    p11 = Case(31, "P11", "the subprocess names two parents: no subtask is reported").lm()
    p11.sub(fp).sub(te, active="Y", done="N", status="In Review").group(2, "Other Parent")
    add(p11.expects([LM, te], lm="check"))
    add(Case(32, "P12", "a subtask with no name: the page refuses the whole answer (7.07)").lm().sub(fp)
        .sub(None, active="Y", done="Y").expects([LM, lm_child(fp)], lm="check", total=1, completed=1, refused=True))
    add(Case(33, "P13", "the record closed with everything complete: not listed", status="Closed").lm().sub(fp)
        .expects())
    add(Case(34, "P14", "the parent status says Approved but it is still open: ready").lm(status="Approved").sub(fp)
        .expects([LM, lm_child(fp)], lm="ready", total=1, completed=1))

    # --- Staff, department and task filters on the same open task.
    f = Case(41, "F01", "two people on two tasks, and a finished task's assignee")
    f.task(PR, who="Pat Example", day=13).lm().sub(te, active="Y", done="N", status="In Review", who="Sam Test", day=11)
    f.task("Zoning Review", active="Y", done="Y", status="Approved", who="Lee Placeholder")
    add(f.expects([PR, LM, lm_child(te), "Zoning Review"], lm="one", total=1, completed=0, remaining=te,
                  ages={PR: 3, lm_child(te): 5}))
    # Ages: a task with no status counts from the day the record was opened.
    add(Case(42, "A01", "ages: no status counts from opening, a status from its date", opened=march(4))
        .task(PR, status=None, who="Pat Example", day=16).task("Fire Review", who="Alex Sample", day=9)
        .expects([PR, "Fire Review"], ages={PR: 10, "Fire Review": 7}))
    return c


def filters():
    """By hand: the tasks of one record each filter keeps (filteredTasks).
    taskType: the Task type list; revs: staff; groups: departments; preset:
    the queue (ready, lmone, lmcheck)."""
    te = lm_child("Traffic Engineering")
    rows = [
        ("FT01", "F01", "staff: Pat's open task", {"revs": ["Pat Example"]}, ["Planning Review"]),
        ("FT02", "F01", "staff and department on different tasks: nothing",
         {"revs": ["Pat Example"], "groups": ["Traffic Engineering"]}, []),
        ("FT03", "F01", "staff and department on the same task",
         {"revs": ["Sam Test"], "groups": ["Traffic Engineering"]}, [te]),
        ("FT04", "F01", "a finished task's assignee is history", {"revs": ["Lee Placeholder"]}, []),
        ("FT05", "F01", "LM Agency Verification includes its open subtasks", {"taskType": LM}, [LM, te]),
        ("FT06", "F01", "another task type", {"taskType": "Planning Review"}, ["Planning Review"]),
        ("FT07", "F01", "department alone", {"groups": ["Planning Division"]}, ["Planning Review"]),
        ("FT08", "P02", "one agency remaining lists only that subtask", {"preset": "lmone"},
         [te]),
        ("FT09", "P01", "ready lists the parent", {"preset": "ready"}, [LM]),
        ("FT10", "P03", "two left: not in One agency remaining", {"preset": "lmone"}, []),
        ("FT11", "P01", "ready: not in One agency remaining", {"preset": "lmone"}, []),
        ("FT12", "P03", "two left: not ready", {"preset": "ready"}, []),
        ("FT13", "P04", "check lists the record's tasks", {"preset": "lmcheck"},
         [LM, lm_child("Fire Prevention")]),
        ("FT14", "P01", "ready: not in Check LM workflow", {"preset": "lmcheck"}, []),
        ("FT15", "P04", "the set-aside subtask's type matches no open task",
         {"taskType": "Traffic Engineering"}, []),
    ]
    return [{"id": i, "case": c, "title": t, "filter": f, "tasks": sorted(m)} for i, c, t, f, m in rows]


def load(db, cases, seed=0):
    dc.load(db, cases, seed)
    for name, code in DEPTS.items():
        sql_emulate.insert(db, "G3DPTTYP", [dc.AGENCY] + [code] * 6 + [name])


def answer_rows(cases, seed=0):
    db = connect()
    try:
        load(db, cases, seed)
        return sql_emulate.rows(db, rs.LAND_USE_LIVE_SQL, NOW)
    finally:
        db.close()


def answer_xml(rows):
    return dc.server_answer("land_use_live", rows,
                            "DV4 Site Plan cases: the answer LAND_USE_LIVE_SQL returns (tools/make_site_plan_cases.py).",
                            ("RecordOpenDate", "DateAssigned", "DateStatus"))


def build():
    cases = [c.data() for c in hand_cases()]
    note = ("DV4 decision cases (tools/make_site_plan_cases.py). Expectations written by hand from the "
            "documented rules on a fixed clock, Wednesday 18 March 2099 9:00. Synthetic values only.")
    for c in cases:
        if c["expect"]["refused"]:
            c["answer"] = answer_xml(answer_rows([c]))
    shared = [c for c in cases if not c["expect"]["refused"]]
    return dc.dump(note, [("cases", cases), ("filters", filters())]), answer_xml(answer_rows(shared))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if a fixture is out of date")
    args = ap.parse_args(argv)
    cases, answer = build()
    return dc.write_or_check([(CASES_PATH, cases), (ANSWER_PATH, answer)], args.check, "tools/make_site_plan_cases.py")


if __name__ == "__main__":
    sys.exit(main())
