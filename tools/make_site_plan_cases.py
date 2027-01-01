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
  tests/fixtures/site_plan_cases_copy.xml    what LAND_USE_SQL (the daily copy,
                                             read when the live query fails)
                                             returns for the same cases

The clock is fixed: Wednesday 18 March 2099, 9:00 (a month with no city
holiday). The window is records opened from the same day a year back
(2098-03-18) through today.

  python tools/make_site_plan_cases.py           rewrite the fixtures
  python tools/make_site_plan_cases.py --check   exit 1 if one is out of date

tests/test_site_plan_cases.py (SQL, probe, server) and
tests/js/site-plan-cases.test.js (reader, tasks, readiness, filters, ages)
read them. Synthetic values only: 2099 record numbers, example.com.
"""

import argparse
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import decision_cases as dc  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_emulate  # noqa: E402

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "site_plan_cases.json")
ANSWER_PATH = os.path.join(ROOT, "tests", "fixtures", "site_plan_cases_answer.xml")
COPY_PATH = os.path.join(ROOT, "tests", "fixtures", "site_plan_cases_copy.xml")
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
    "B3CONTACT": KEY + ", B1_CONTACT_NBR, B1_FLAG, B1_CONTACT_TYPE, B1_FNAME, B1_LNAME, B1_BUSINESS_NAME, B1_EMAIL, REC_STATUS",
}
NUMERIC = {"RELATION_SEQ_ID", "SD_STP_NUM", "SD_PRO_ORD", "B1_CONTACT_NBR"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}
LM = "LM Agency Verification"
INCOMPLETE = "Incomplete: task without a name"
NOT_WHOLE = "A task has no name in Accela, so what is shown here is incomplete."
# Departments by their six organisation codes (G3DPTTYP).
DEPTS = {"Planning Division": "PLN", "Traffic Engineering": "TRF", "Fire Prevention": "FIR", "Zoning Office": "ZON"}
# People and their departments. Lee never holds an open task (FT04 and the
# browser scenario check that Lee is not offered as open-task staff).
STAFF = {"Pat Example": "Planning Division", "Sam Test": "Traffic Engineering", "Lee Placeholder": "Zoning Office",
         "Alex Sample": "Fire Prevention"}


# The daily copy's reporting views LAND_USE_SQL reads. copy_rows() fills them
# from the same case rows by the mapping documented above LAND_USE_LIVE_SQL
# (checked on the city PC: 479 task rows, no mismatch). A view column named
# X# is X_NO here: the emulator keeps "#" for temporary tables.
COPY_TABLES = {
    "PL_LAND_WORKFLOW": "RECORD_ID, AGENCY_ID, T_ID1, T_ID2, T_ID3, T_ID4, T_ID5, RECORD_TYPE, RECORD_STATUS, "
                        "RECORD_OPEN_DATE, PARENT_TASK_NO, TASK, STATUS, TASK_IS_ACTIVE, TASK_IS_COMPLETE, "
                        "ACTION_BY_NAME_FML_NO, ACTION_BY_DEPT, ASSIGNED_NAME_FML_NO, ASSIGNED_DEPT, DATE_ASSIGNED, "
                        "DATE_STATUS, COMMENTS, STEPORDER",
    "PL_LNDUSE": "RECORD_RecordID, CONTACT_RespParty_FirstName, CONTACT_RespParty_LastName, CONTACT_RespParty_OrgName, "
                 "CONTACT_RespParty_Email, CONTACT_Applicant_FirstName, CONTACT_Applicant_LastName, "
                 "CONTACT_Applicant_OrgName, CONTACT_Applicant_Email",
    "BWORKDES": TABLES["BWORKDES"],
}
# Cases the copy is not asked about: nothing documents what its views do there.
NOT_IN_COPY = {
    "W12": "whether PL_LAND_WORKFLOW holds inactive records",
    "W13": "whether PL_LAND_WORKFLOW holds another agency's records (LAND_USE_SQL has no agency filter)",
    "P11": "what PARENT_TASK# says when a subprocess names two parents",
}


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
        self.copy = None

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

    def lm(self, active="Y", done="N", status="In Review", proc=2, order=None):
        """The LM Agency Verification parent task and its subprocess."""
        self.task(LM, active, done, status, order=order)
        if proc not in self.groups:
            self.groups.add(proc)
            self.group(proc)
        return self

    def sub(self, name, active="N", done="Y", status="Approved", who=None, day=16, proc=2, order=None):
        return self.task(name, active, done, status, proc, who, day, order)

    def expects(self, rows=(), shown=None, lm=None, total=0, completed=0, remaining=None, ages=None, refused=False,
                order=None, repeats=0, tag=None, says=None, never=(), bare=False, none=None, unnamed=0,
                row=None, waiting=False):
        """By hand. rows: the task labels the query returns (empty: not
        listed). shown: the tasks the record shows (default: every row).
        lm: the LM Agency Verification verdict (ready, one, check, progress,
        or None with no open parent); total/completed: its subtasks;
        remaining: the one agency left. ages: {label: business days}.
        refused: the page refuses the whole answer that holds this record
        (it gets its own answer, kept out of the shared one). order: the
        tasks in the order the query returns them, where the case is about
        it. repeats: rows the query returns again with the same task key,
        which the page reads as one task. tag: the words the row's LM tag
        shows; says: sentences Full Details shows; never: words neither may
        show. bare: the record has no task to show, so it is listed in Check
        LM Workflow only (D-44). none: [what Full Details says under Reviews,
        what the age's hover text says in brackets] for such a record (D-68).
        unnamed: rows the query returns without a task name.
        row: the status the record's row reads. waiting: nobody at the City
        has open work on it (D-138)."""
        rows = list(rows)
        self.expect = {"listed": bool(rows), "rows": sorted(rows),
                       "shown": sorted(rows if shown is None else shown), "lm": lm, "total": total,
                       "completed": completed, "remaining": remaining, "ages": ages or {}, "refused": refused,
                       "order": order, "repeats": repeats, "tag": tag, "says": says or [], "never": list(never), "bare": bare}
        if none:
            self.expect["none"] = none
        if unnamed:
            self.expect["unnamed"] = unnamed
        if row:
            self.expect["row"] = row
        if waiting:
            self.expect["waiting"] = True
        return self

    def yesterday(self, before=None):
        """What the daily copy still holds, a day behind the live tables:
        the same record as it was (a Case with its own expects()), or None
        for a record the copy has not received yet."""
        self.copy = before.data() if before else {"rows": {t: [] for t in TABLES}, "expect": {"listed": False}}
        return self

    def data(self):
        out = super().data()
        if self.copy:
            out["copy"] = {"rows": self.copy["rows"], "expect": self.copy["expect"]}
        return out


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
    add(Case(16, "W16", "active and complete (awaiting advance): listed, Review Done")
        .task(PR, active="Y", done="Y", status="Approved").expects([PR]))

    # --- LM Agency Verification readiness (the parent active and unfinished, at least one
    # reported subtask, every subtask explicitly complete).
    te, fp, ze = "Traffic Engineering", "Fire Prevention", "Zoning Office"
    add(Case(21, "P01", "every subtask complete: ready").lm().sub(te).sub(fp).sub(ze, active="Y")
        .expects([LM, lm_child(te), lm_child(fp), lm_child(ze)], lm="ready", total=3, completed=3,
                 tag="LM ready in loaded copy",
                 says=["All agencies complete since 03/16/2099."]))
    add(Case(22, "P02", "one agency left, assigned").lm().sub(fp).sub(te, active="Y", done="N", status="In Review",
                                                                      who="Sam Test", day=11)
        .expects([LM, lm_child(fp), lm_child(te)], lm="one", total=2, completed=1, remaining=te,
                 ages={lm_child(te): 5}))
    add(Case(23, "P03", "two agencies left").lm().sub(fp).sub(te, active="Y", done="N", status="In Review")
        .sub(ze, active="Y", done="N", status="In Review")
        .expects([LM, lm_child(fp), lm_child(te), lm_child(ze)], lm="progress", total=3, completed=1))
    add(Case(24, "P04", "an inactive unfinished subtask: check, and not shown as work").lm().sub(fp)
        .sub(te, active="N", done="N", status="In Review")
        .expects([LM, lm_child(fp), lm_child(te)], shown=[LM, lm_child(fp)], lm="check", total=2, completed=1))
    # D-140: an agency that is inactive with no status was never activated, so never needed.
    add(Case(54, "P31", "an agency never activated beside a finished one: not counted, ready").lm().sub(fp)
        .sub(te, active="N", done="N", status=None)
        .expects([LM, lm_child(fp), lm_child(te)], shown=[LM, lm_child(fp)], lm="ready", total=1, completed=1,
                 tag="LM ready in loaded copy", says=["1 agency never activated in Accela is not counted."],
                 never=["Check LM Workflow"]))
    add(Case(55, "P32", "two agencies never activated, one left").lm().sub(fp).sub(te, active="Y", done="N", status="In Review")
        .sub(ze, active="N", done="N", status=None).sub("Parks Division", active="N", done="N", status=None)
        .expects([LM, lm_child(fp), lm_child(te), lm_child(ze), lm_child("Parks Division")],
                 shown=[LM, lm_child(fp), lm_child(te)], lm="one", total=2, completed=1, remaining=te, row="In Review",
                 says=["2 agencies never activated in Accela are not counted."]))
    add(Case(56, "P33", "no agency activated yet: to check, never ready").lm().sub(te, active="N", done="N", status=None)
        .expects([LM, lm_child(te)], shown=[LM], lm="check", says=["No agency has been activated."], never=["LM ready"]))

    # --- D-138: Waiting On Applicant, when nobody at the City has open work.
    info, asked = "Add'l Info Req'd", dict(active="Y", done="N", status="Add'l Info Req'd")
    wait = dict(waiting=True, row="Waiting On Applicant", says=["Every open agency waits for the applicant."])
    add(Case(57, "V01", "the one agency left waits for the applicant").lm(status="Ready to Review").sub(fp).sub(te, **asked)
        .sub(ze, active="N", done="N", status=None)
        .expects([LM, lm_child(fp), lm_child(te), lm_child(ze)], shown=[LM, lm_child(fp), lm_child(te)], lm="one",
                 total=2, completed=1, remaining=te, **wait))
    add(Case(58, "V02", "both open agencies wait for the applicant").lm(status="Ready to Review").sub(te, **asked).sub(ze, **asked)
        .expects([LM, lm_child(te), lm_child(ze)], lm="progress", total=2, **wait))
    add(Case(59, "V03", "one open agency waits, the other reviews").lm(status="Ready to Review").sub(te, **asked)
        .sub(ze, active="Y", done="N", status="In Review")
        .expects([LM, lm_child(te), lm_child(ze)], lm="progress", total=2))
    add(Case(60, "V04", "every open agency waits, but another task is open with the City").lm(status="Ready to Review")
        .sub(te, **asked).task("Issuance", status=None)
        .expects([LM, lm_child(te), "Issuance"], lm="one", total=1, remaining=te, row="Ready to Review"))
    add(Case(63, "V05", "a review outside the round waits for the applicant too").lm(status="Ready to Review")
        .sub(te, **asked).task(PR, status=info)
        .expects([LM, lm_child(te), PR], lm="one", total=1, remaining=te, **wait))
    add(Case(64, "V06", "the agencies come before their parent in the workflow: the parent still speaks").sub(te, **asked)
        .sub(ze, **asked).lm(status="Ready to Review")
        .expects([LM, lm_child(te), lm_child(ze)], lm="progress", total=2, **wait))
    add(Case(65, "V07", "an inactive agency with a status: to check, not waiting").lm(status="Ready to Review")
        .sub(te, **asked).sub(ze, active="N", done="N", status="In Review")
        .expects([LM, lm_child(te), lm_child(ze)], shown=[LM, lm_child(te)], lm="check", total=2, row="Ready to Review"))

    # --- D-139: Traffic Engineering's two steps, left open and assigned to nobody.
    # They hang under that review, not under the round, so their label is their name.
    traffic = "Traffic Engineering Review"
    inside = LM + ">" + traffic
    es, sm = "Electrical Review", "Signing and Marking"

    def steps(case, **kw):
        return case.task(es, status=None, proc=3, day=None, **kw).task(sm, status=None, proc=3, day=None).group(3, inside)
    add(steps(Case(67, "T01", "the two steps are left open beside an agency waiting for the applicant")
              .lm(status="Ready to Review").sub(traffic, **asked))
        .expects([LM, lm_child(traffic), es, sm], shown=[LM, lm_child(traffic)], lm="one", total=1,
                 remaining=traffic, **wait))
    add(steps(Case(68, "T02", "one step names a person: it is City work, the other is not").lm(status="Ready to Review")
              .sub(traffic, **asked), who="Sam Test")
        .expects([LM, lm_child(traffic), es, sm], shown=[LM, lm_child(traffic), es], lm="one", total=1,
                 remaining=traffic))
    add(steps(Case(69, "T03", "only the steps are open: shown, so the record stays listed")
              .lm(active="N", done="Y", status="Approved").sub(traffic))
        .expects([es, sm]))
    add(steps(Case(70, "T04", "the round is finished and the steps left open: ready").lm().sub(traffic))
        .expects([LM, lm_child(traffic), es, sm], shown=[LM, lm_child(traffic)], lm="ready", total=1, completed=1))
    add(Case(84, "T05", "a task of the same name outside Traffic Engineering's review is work").task(PR).task(es, status=None)
        .expects([PR, es]))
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
    add(Case(32, "P12", "a subtask with no name, everything else complete: incomplete, never ready").lm().sub(fp)
        .sub(None, active="Y", done="Y").expects([LM, lm_child(fp)], lm="check", total=1, completed=1, unnamed=1,
                                                 tag=INCOMPLETE, says=[NOT_WHOLE, "This record is incomplete",
                                                                       "1 of 1 reported subtasks explicitly complete."],
                                                 never=["ready to advance", "Check LM Workflow"]))
    # TRIAL-118 (maintainer, December 24, 2026): the other records stay.
    add(Case(47, "P28", "one agency left and a subtask with no name: not one remaining").lm().sub(fp)
        .sub(te, active="Y", done="N", status="In Review", who="Sam Test").sub(None, active="N", done="Y")
        .expects([LM, lm_child(fp), lm_child(te)], lm="check", total=2, completed=1, unnamed=1, tag=INCOMPLETE,
                 says=[NOT_WHOLE], never=["One Agency Remaining"]))
    add(Case(48, "P29", "no LM task, and one task with no name").task(PR).task("Zoning Review").task(None)
        .expects([PR, "Zoning Review"], lm="check", unnamed=1, tag=INCOMPLETE, says=[NOT_WHOLE], never=["LM"]))
    add(Case(49, "P30", "as many tasks without a name as with one: a changed layout, refused whole").task(PR).task(None)
        .expects([PR], lm="check", unnamed=1, refused=True))
    add(Case(33, "P13", "the record closed with everything complete: not listed", status="Closed").lm().sub(fp)
        .expects())
    add(Case(34, "P14", "the parent status says Approved but it is still open: ready").lm(status="Approved").sub(fp)
        .expects([LM, lm_child(fp)], lm="ready", total=1, completed=1))

    # D-17: an agency marked Not Required or Withdrawn is finished only when
    # Accela marks its task complete. D-19: the reason names the real status.
    add(Case(40, "P15", "an agency marked Not Required, inactive and not complete: not finished").lm().sub(fp)
        .sub(te, active="N", done="N", status="Not Required")
        .expects([LM, lm_child(fp), lm_child(te)], shown=[LM, lm_child(fp)], lm="check", total=2, completed=1,
                 tag="Check LM Workflow", says=['Inactive unfinished subtasks: Traffic Engineering (status "Not Required").']))
    add(Case(35, "P16", "an agency marked Withdrawn, active and not complete: not finished").lm().sub(fp)
        .sub(te, active="Y", done="N", status="Withdrawn")
        .expects([LM, lm_child(fp), lm_child(te)], shown=[LM, lm_child(fp)], lm="check", total=2, completed=1,
                 tag="Check LM Workflow", says=['Traffic Engineering is still open with status "Withdrawn".'],
                 never=["Check activity"]))
    add(Case(36, "P17", "an agency marked Not Required and complete: finished, ready").lm().sub(fp)
        .sub(te, status="Not Required", day=12)
        .expects([LM, lm_child(fp), lm_child(te)], lm="ready", total=2, completed=2,
                 says=["All agencies complete since 03/16/2099."]))
    add(Case(37, "P18", "the Traffic example: active, not complete, status Not Required").lm().sub(fp)
        .sub(te, active="Y", done="N", status="Not Required", who="Sam Test")
        .expects([LM, lm_child(fp), lm_child(te)], shown=[LM, lm_child(fp)], lm="check", total=2, completed=1,
                 tag="Check LM Workflow", says=['Traffic Engineering is still open with status "Not Required".'],
                 never=["Check activity"]))
    # D-19: no date is claimed when one agency has none.
    add(Case(38, "P19", "every agency complete, one with no status date: ready, no date shown").lm().sub(fp)
        .sub(te, day=None)
        .expects([LM, lm_child(fp), lm_child(te)], lm="ready", total=2, completed=2, tag="LM ready in loaded copy",
                 says=["All agencies complete; status date not reported for Traffic Engineering."],
                 never=["complete since"]))
    add(Case(39, "P20", "an unfinished subtask with no activity flag: the reason still asks for its activity")
        .lm().sub(fp).sub(te, active=None, done="N", status="In Review")
        .expects([LM, lm_child(fp), lm_child(te)], lm="check", total=2, completed=1, tag="Check LM Workflow",
                 says=["Check activity for Traffic Engineering."]))

    # D-44: counted and listed, though a Withdrawn task is not shown as work.
    add(Case(44, "P21", "only an open parent marked Withdrawn: listed in Check LM Workflow, with no task to show")
        .lm(status="Withdrawn")
        .expects([LM], shown=[], lm="check", bare=True, tag="Check LM Workflow",
                 says=['LM Agency Verification is still open with status "Withdrawn".', "No subtasks reported."],
                 never=["flags are missing", "LM ready"],
                 none=["No review in progress. LM Agency Verification is still open in Accela, marked Withdrawn.",
                       "the open task is marked Withdrawn"]))
    # D-68: what those records say in place of "no open tasks". Several
    # tasks are always listed each with its own status, and Closed reads like
    # Withdrawn and Not Required (both decided on #361). A flag Accela does not
    # give proves nothing, so the general words stay.
    add(Case(96, "P22", "an open parent and its open agency, both marked Withdrawn")
        .lm(status="Withdrawn").sub(te, active="Y", done="N", status="Withdrawn")
        .expects([LM, lm_child(te)], shown=[], lm="check", total=1, completed=0, bare=True, tag="Check LM Workflow",
                 none=["No review in progress. Still open in Accela: LM Agency Verification (Withdrawn), "
                       "Traffic Engineering (Withdrawn).", "the open tasks are marked Withdrawn"]))
    add(Case(97, "P23", "an open parent marked Withdrawn, its open agencies Not Required and Withdrawn")
        .lm(status="Withdrawn").sub(te, active="Y", done="N", status="Not Required")
        .sub(fp, active="Y", done="N", status="Withdrawn")
        .expects([LM, lm_child(te), lm_child(fp)], shown=[], lm="check", total=2, completed=0, bare=True,
                 tag="Check LM Workflow",
                 none=["No review in progress. Still open in Accela: LM Agency Verification (Withdrawn), "
                       "Traffic Engineering (Not Required), Fire Prevention (Withdrawn).",
                       "the open tasks are marked Withdrawn or Not Required"]))
    add(Case(98, "P24", "an open parent marked Closed: the same sentences")
        .lm(status="Closed")
        .expects([LM], shown=[], lm="check", bare=True, tag="Check LM Workflow",
                 none=["No review in progress. LM Agency Verification is still open in Accela, marked Closed.",
                       "the open task is marked Closed"]))
    general = ["No open review tasks.", "no review action recorded yet"]
    add(Case(43, "P25", "an open parent marked Withdrawn beside a Closed task with no completion flag")
        .lm(status="Withdrawn").task("Planning Review", active="Y", done=None, status="Closed")
        .expects([LM, "Planning Review"], shown=[], lm="check", bare=True, tag="Check LM Workflow", none=general))
    add(Case(45, "P26", "an open parent marked Withdrawn, its Withdrawn agency with no activity flag")
        .lm(status="Withdrawn").sub(te, active=None, done="N", status="Withdrawn")
        .expects([LM, lm_child(te)], shown=[], lm="check", total=1, completed=0, bare=True, tag="Check LM Workflow",
                 none=general))
    add(Case(46, "P27", "two open tasks marked Withdrawn, one in capitals: one status in the hover text")
        .lm(status="Withdrawn").sub(te, active="Y", done="N", status="WITHDRAWN")
        .expects([LM, lm_child(te)], shown=[], lm="check", total=1, completed=0, bare=True, tag="Check LM Workflow",
                 none=["No review in progress. Still open in Accela: LM Agency Verification (Withdrawn), "
                       "Traffic Engineering (WITHDRAWN).", "the open tasks are marked Withdrawn"]))

    # --- Unusual task orders. The verdict reads flags and parents, never the
    # order; the list is in workflow order (SD_PRO_ORD, a number).
    fr = "Final Review"
    add(Case(51, "O01", "subtasks stored and numbered before their parent: ready").sub(te).sub(fp).lm()
        .expects([LM, lm_child(te), lm_child(fp)], lm="ready", total=2, completed=2,
                 order=[lm_child(te), lm_child(fp), LM]))
    add(Case(52, "O02", "stored out of order: the workflow number decides, as a number (4, 10, 30)")
        .task(fr, order=30).task(PR, order=4).task("Zoning Review", order=10)
        .expects([PR, "Zoning Review", fr], order=[PR, "Zoning Review", fr]))
    add(Case(53, "O03", "a later task opened while an earlier one and an agency are still open: all are work")
        .task(PR, who="Pat Example", order=1).task(fr, who="Alex Sample", order=90)
        .lm(order=5).sub(fp, order=6).sub(te, active="Y", done="N", status="In Review", who="Sam Test", order=7)
        .expects([PR, LM, lm_child(fp), lm_child(te), fr], lm="one", total=2, completed=1, remaining=te,
                 order=[PR, LM, lm_child(fp), lm_child(te), fr]))

    # --- Every task finished.
    add(Case(61, "E01", "every task finished, the LM parent and its subtasks too: not listed")
        .task(PR, active="N", done="Y", status="Approved").lm(active="N", done="Y", status="Approved").sub(te).sub(fp)
        .expects())
    add(Case(62, "E02", "every task finished, the LM parent still active: flagged, listed in Check LM Workflow "
                        "(D-18, D-25), never ready")
        .task(PR, active="N", done="Y", status="Approved").lm(active="Y", done="Y", status="Approved").sub(te).sub(fp)
        .expects([LM, lm_child(te), lm_child(fp)], lm="check", total=2, completed=2, tag="LM finished, still active",
                 says=["LM Agency Verification finished but still active",
                       "Accela marks LM Agency Verification complete, but it is still an active task. "
                       "2 of 2 reported subtasks explicitly complete. Check whether it needs to be advanced in Accela."],
                 never=["LM ready", "ready to advance"]))

    # --- Reopened tasks (P09 is a subtask reopened in place).
    add(Case(71, "R01", "the LM parent reopened as a second row, its finished row kept: one open parent, ready")
        .lm(active="N", done="Y", status="Approved").sub(te).sub(fp).lm(status="Reopened")
        .expects([LM, lm_child(te), lm_child(fp)], lm="ready", total=2, completed=2))
    add(Case(72, "R02", "a subtask reopened as a second row, its finished row kept: that agency is left")
        .lm().sub(fp).sub(te).sub(te, active="Y", done="N", status="Reopened", who="Sam Test", day=17)
        .expects([LM, lm_child(fp), lm_child(te), lm_child(te)], lm="one", total=3, completed=2, remaining=te))
    add(Case(73, "R03", "every task finished, then one reopened: listed again, for that task only")
        .task(PR, status="Reopened", who="Pat Example", day=17).lm(active="N", done="Y", status="Approved").sub(te).sub(fp)
        .expects([PR], ages={PR: 1}))
    add(Case(74, "R04", "a subtask reopened after its parent finished: work, flagged and in Check LM Workflow (D-18, D-25). "
                        "The finished parent is not in the answer, so the page says only that it is not active")
        .lm(active="N", done="Y", status="Approved").sub(fp)
        .sub(te, active="Y", done="N", status="Reopened", who="Sam Test", day=17)
        .expects([lm_child(te)], lm="check", total=1, completed=0, ages={lm_child(te): 1},
                 tag="LM agency open, parent not active",
                 says=["LM agency open without an active parent",
                       "Traffic Engineering (Traffic Engineering), assigned to Sam Test, is open, but LM Agency "
                       "Verification is not an active task. It may have been reopened after LM Agency Verification "
                       "finished. Check the workflow in Accela."],
                 never=["parent finished", "LM ready", "1 left"]))
    add(Case(75, "R05", "two agencies open with no active parent: both named")
        .lm(active="N", done="Y", status="Approved").sub(te, active="Y", done="N", status="Reopened", who="Sam Test")
        .sub(fp, active="Y", done="N", status="Reopened")
        .expects([lm_child(te), lm_child(fp)], lm="check", total=2, completed=0, tag="LM agency open, parent not active",
                 says=["Traffic Engineering (Traffic Engineering), assigned to Sam Test", "Fire Prevention, not assigned",
                       "are open, but LM Agency Verification is not an active task."]))
    add(Case(76, "R06", "an agency open under a parent that is complete but still active: the answer proves it finished")
        .lm(active="Y", done="Y", status="Approved").sub(fp).sub(te, active="Y", done="N", status="Reopened", who="Sam Test")
        .expects([LM, lm_child(fp), lm_child(te)], lm="check", total=2, completed=1,
                 tag="LM agency open, parent finished",
                 says=["LM agency open after its parent finished",
                       "Traffic Engineering (Traffic Engineering), assigned to Sam Test, is open, but LM Agency "
                       "Verification is already marked complete. Check the workflow in Accela."],
                 never=["still an active task", "1 left"]))
    add(Case(77, "R07", "a finished parent still active beside its reopened row: the open parent decides, no flag")
        .lm(active="Y", done="Y", status="Approved").sub(te).sub(fp).lm(status="Reopened")
        .expects([LM, LM, lm_child(te), lm_child(fp)], lm="ready", total=2, completed=2,
                 tag="LM ready in loaded copy", never=["still active"]))

    # D-41: an agency Accela still has open, marked Not Required or Withdrawn,
    # with no active parent, is flagged too, with its status.
    add(Case(78, "R08", "an open agency marked Not Required, no active parent: flagged, with no task to show")
        .lm(active="N", done="Y", status="Approved").sub(fp)
        .sub(te, active="Y", done="N", status="Not Required", who="Sam Test")
        .expects([lm_child(te)], shown=[], lm="check", total=1, completed=0, bare=True,
                 tag="LM agency open, parent not active",
                 says=["Traffic Engineering (Traffic Engineering), assigned to Sam Test, is open, but LM Agency "
                       "Verification is not an active task.", 'Traffic Engineering is still open with status "Not Required".'],
                 none=["No review in progress. Traffic Engineering is still open in Accela, marked Not Required.",
                       "the open task is marked Not Required"]))
    add(Case(79, "R09", "an open agency marked Withdrawn beside another task: flagged, the other task shown")
        .task(PR).lm(active="N", done="Y", status="Approved").sub(te, active="Y", done="N", status="Withdrawn")
        .expects([PR, lm_child(te)], shown=[PR], lm="check", total=1, completed=0,
                 tag="LM agency open, parent not active",
                 says=["Traffic Engineering, not assigned, is open", 'Traffic Engineering is still open with status "Withdrawn".']))
    add(Case(80, "R10", "an open agency marked Not Required under a finished parent that is still active: the parent's flag")
        .lm(active="Y", done="Y", status="Approved").sub(fp).sub(te, active="Y", done="N", status="Not Required")
        .expects([LM, lm_child(fp), lm_child(te)], shown=[LM, lm_child(fp)], lm="check", total=2, completed=1,
                 tag="LM finished, still active", says=['Traffic Engineering is still open with status "Not Required".']))

    # --- Duplicate rows: the same task key again is one task; another key
    # is another task, even with the same name.
    d01 = Case(81, "D01", "the work description stored twice: every row comes twice, each task counts once").lm().sub(te).sub(fp)
    d01.add("BWORKDES", B1_WORK_DESC="Synthetic case D01")
    add(d01.expects([LM, lm_child(te), lm_child(fp)], lm="ready", total=2, completed=2, repeats=3))
    add(Case(82, "D02", "the subprocess stored twice with the same parent: one parent, no repeated subtask")
        .lm().group().sub(fp).sub(te, active="Y", done="N", status="In Review", who="Sam Test")
        .expects([LM, lm_child(fp), lm_child(te)], lm="one", total=2, completed=1, remaining=te))
    add(Case(83, "D03", "two open tasks with the same name in different steps: two tasks")
        .task(PR, who="Pat Example", day=13).task(PR, who="Alex Sample", day=11)
        .expects([PR, PR]))

    # --- The live query and the daily copy disagreeing: the copy is a day
    # behind, and each answer follows its own rows.
    def lm_two(n, cid, title, **last):
        return Case(n, cid, title).lm().sub(fp).sub(te, **last)
    left = dict(active="Y", done="N", status="In Review", who="Sam Test")
    names = [LM, lm_child(fp), lm_child(te)]
    title = "the last agency finished today: ready live, one left in the copy"
    add(lm_two(91, "C01", title, day=18).expects(names, lm="ready", total=2, completed=2,
                                                 says=["All agencies complete since 03/18/2099."])
        .yesterday(lm_two(91, "C01", title, **left).expects(names, lm="one", total=2, completed=1, remaining=te)))
    title = "a subtask reopened today: one left live, still ready in the copy"
    add(lm_two(92, "C02", title, **dict(left, status="Reopened", day=18))
        .expects(names, lm="one", total=2, completed=1, remaining=te)
        .yesterday(lm_two(92, "C02", title).expects(names, lm="ready", total=2, completed=2)))
    title = "closed today: gone live, still listed in the copy"
    add(Case(93, "C03", title, status="Closed").task(PR).expects()
        .yesterday(Case(93, "C03", title).task(PR).expects([PR])))
    add(Case(94, "C04", "opened today: listed live, not in the copy yet", opened=march(18)).task(PR, day=18)
        .expects([PR]).yesterday())
    title = "a task started today: two live, one in the copy"
    add(Case(95, "C05", title).task(PR, active="N", done="Y", status="Approved").task("Zoning Review", day=18)
        .task(fr, day=18).expects(["Zoning Review", fr])
        .yesterday(Case(95, "C05", title).task(PR).task("Zoning Review", active="N", done="N", status=None)
                   .task(fr, active="N", done="N", status=None).expects([PR])))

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
    taskType: the Task Type list; revs: staff; groups: departments; preset:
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
        ("FT10", "P03", "two left: not in One Agency Remaining", {"preset": "lmone"}, []),
        ("FT11", "P01", "ready: not in One Agency Remaining", {"preset": "lmone"}, []),
        ("FT12", "P03", "two left: not ready", {"preset": "ready"}, []),
        ("FT13", "P04", "check lists the record's tasks", {"preset": "lmcheck"},
         [LM, lm_child("Fire Prevention")]),
        ("FT14", "P01", "ready: not in Check LM Workflow", {"preset": "lmcheck"}, []),
        ("FT15", "P04", "the set-aside subtask's type matches no open task",
         {"taskType": "Traffic Engineering"}, []),
        ("FT16", "R02", "one agency remaining lists the reopened row, not the finished one", {"preset": "lmone"}, [te]),
        ("FT17", "R04", "LM Agency Verification finds its open subtask after the parent finished", {"taskType": LM}, [te]),
        ("FT18", "E02", "a finished parent awaiting advance is no open task", {"taskType": LM}, []),
        ("FT19", "D01", "ready lists the parent once", {"preset": "ready"}, [LM]),
        ("FT20", "D03", "one of two tasks with the same name, by its own staff", {"revs": ["Alex Sample"]},
         ["Planning Review"]),
        ("FT21", "R04", "the open agency without an active parent is in Check LM Workflow", {"preset": "lmcheck"}, [te]),
        ("FT22", "E02", "the finished parent still active is in Check LM Workflow", {"preset": "lmcheck"},
         [LM, te, lm_child("Fire Prevention")]),
        ("FT23", "R04", "and not in One Agency Remaining", {"preset": "lmone"}, []),
        ("FT24", "E02", "and not ready", {"preset": "ready"}, []),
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


def copy_case(c):
    """A case as the daily copy holds it: yesterday's rows and what the copy's
    answer must say, or today's when the case gives no yesterday."""
    return dict(c, **c["copy"]) if "copy" in c else c


def in_copy(cases):
    return [copy_case(c) for c in cases if c["id"] not in NOT_IN_COPY]


def copy_rows(case):
    """The case's rows as PL_LAND_WORKFLOW and PL_LNDUSE hold them, by the
    mapping documented above LAND_USE_LIVE_SQL: {table: [row dicts]}."""
    t = {name: [dict(zip(COLUMNS[name], r)) for r in case["rows"][name]] for name in TABLES}
    depts = {code: name for name, code in DEPTS.items()}

    def person(g, prefix):
        return " ".join(x for x in (g[prefix + "_FNAME"], g[prefix + "_MNAME"], g[prefix + "_LNAME"]) if x)
    tasks, contacts = [], []
    for b in t["B1PERMIT"]:
        for g in t["GPROCESS"]:
            parents = {x["PARENTTASKNAME"] for x in t["GPROCESS_GROUP"] if x["RELATION_SEQ_ID"] == g["RELATION_SEQ_ID"]}
            tasks.append({
                "RECORD_ID": b["B1_ALT_ID"], "AGENCY_ID": b["SERV_PROV_CODE"], "T_ID1": b["B1_PER_ID1"],
                "T_ID2": b["B1_PER_ID2"], "T_ID3": b["B1_PER_ID3"], "T_ID4": g["RELATION_SEQ_ID"],
                "T_ID5": g["SD_STP_NUM"], "RECORD_TYPE": b["B1_APP_TYPE_ALIAS"], "RECORD_STATUS": b["B1_APPL_STATUS"],
                "RECORD_OPEN_DATE": b["B1_FILE_DD"], "PARENT_TASK_NO": min(parents) if parents else None,
                "TASK": g["SD_PRO_DES"], "STATUS": g["SD_APP_DES"], "TASK_IS_ACTIVE": g["SD_CHK_LV1"],
                "TASK_IS_COMPLETE": g["SD_CHK_LV2"], "ACTION_BY_NAME_FML_NO": person(g, "GA"),
                "ACTION_BY_DEPT": depts.get(g["SD_AGENCY_CODE"]), "ASSIGNED_NAME_FML_NO": person(g, "ASGN"),
                "ASSIGNED_DEPT": depts.get(g["ASGN_AGENCY_CODE"]), "DATE_ASSIGNED": g["G6_ASGN_DD"],
                "DATE_STATUS": g["G6_STAT_DD"], "COMMENTS": g["SD_COMMENT"],
                # 15 digits: more than an int holds, so it is read AS bigint.
                "STEPORDER": "1%014d" % g["SD_PRO_ORD"]})
        # PL_LNDUSE covers only some record types (here, LNDUSE).
        for x in t["B3CONTACT"] if b["B1_ALT_ID"].startswith("LNDUSE") else []:
            contacts.append({"RECORD_RecordID": b["B1_ALT_ID"], "CONTACT_Applicant_FirstName": x["B1_FNAME"],
                             "CONTACT_Applicant_LastName": x["B1_LNAME"], "CONTACT_Applicant_OrgName": x["B1_BUSINESS_NAME"],
                             "CONTACT_Applicant_Email": x["B1_EMAIL"]})
    return {"PL_LAND_WORKFLOW": tasks, "PL_LNDUSE": contacts, "BWORKDES": t["BWORKDES"]}


def emulated(text):
    """The view columns named X# as copy_rows() names them."""
    return re.sub(r"\[(\w+)#\]", r"\1_NO", text)


def copy_sql():
    """LAND_USE_SQL with the spellings the emulator does not read changed: the
    view columns named X#, TRY_CAST(... AS bigint) (SQLite's integers are as wide) and the
    line break after the first SELECT."""
    sql = emulated(rs.LAND_USE_SQL).replace("SELECT\n", "SELECT ", 1)
    order = "TRY_CAST(wf.STEPORDER AS bigint)"
    if sql.count(order) != 1:
        raise ValueError("LAND_USE_SQL no longer orders by " + order)
    return sql.replace(order, "CAST(wf.STEPORDER AS INTEGER)")


def copy_query(cases, sql):
    """The rows a query on the daily copy returns for cases (from in_copy)."""
    db = sql_emulate.connect(COPY_TABLES)
    try:
        for c in cases:
            for table, rows in copy_rows(c).items():
                for row in rows:
                    sql_emulate.insert(db, table, [row.get(col) for col in COPY_TABLES[table].split(", ")])
        return sql_emulate.rows(db, sql, NOW, local=True)
    finally:
        db.close()


def copy_answer_rows(cases):
    """What LAND_USE_SQL returns."""
    return copy_query(cases, copy_sql())


def copy_count(cases):
    """What the db_site_plan probe returns."""
    return list(copy_query(cases, emulated(dict(rs.DB_PROBES)["db_site_plan"]))[0].values())[0]


def copy_answer_xml(rows):
    return dc.server_answer("land_use", rows,
                            "DV4 Site Plan cases: the answer LAND_USE_SQL returns (tools/make_site_plan_cases.py).",
                            ("RecordOpenDate", "DateAssigned", "DateStatus"))


def build():
    cases = [c.data() for c in hand_cases()]
    note = ("DV4 decision cases (tools/make_site_plan_cases.py). Expectations written by hand from the "
            "documented rules on a fixed clock, Wednesday 18 March 2099 9:00. Synthetic values only.")
    for c in cases:
        if c["expect"]["refused"]:
            c["answer"] = answer_xml(answer_rows([c]))
    shared = [c for c in cases if not c["expect"]["refused"]]
    return dc.dump(note, [("cases", cases), ("filters", filters())]), answer_xml(answer_rows(shared)), \
        copy_answer_xml(copy_answer_rows(in_copy(shared)))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if a fixture is out of date")
    args = ap.parse_args(argv)
    cases, answer, copy = build()
    return dc.write_or_check([(CASES_PATH, cases), (ANSWER_PATH, answer), (COPY_PATH, copy)], args.check,
                             "tools/make_site_plan_cases.py")


if __name__ == "__main__":
    sys.exit(main())
