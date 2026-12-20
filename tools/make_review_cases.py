"""Building Code, Zoning, Sign/Letter and Historic decision cases (DV5;
development only).

Writes synthetic fixtures the decision audit reads:

  tests/fixtures/review_cases.json              every case: the table rows it
                                                puts in the database and what
                                                staff must see, written by hand
                                                from the documented rules
                                                (STATUS_TO_CATEGORY and the
                                                comments in 10-config.js,
                                                15-review-types.js, 30-permit-
                                                model.js, 55-historic.js and
                                                58-tasks.js; the query
                                                comments in report_scripts.py),
                                                never derived from the code
                                                under test
  tests/fixtures/review_cases_main.xml          the answer ACTIVE_WORKFLOW_SQL
                                                returns (the daily copy's
                                                active-workflow view)
  tests/fixtures/review_cases_tasks.xml         the answer TASKS_SQL returns
                                                (the live current assignment)
  tests/fixtures/review_cases_historic.xml      the answer HISTORIC_SQL returns

The clock is fixed: Wednesday 18 March 2099, 9:00 (a month with no city
holiday).

  python tools/make_review_cases.py           rewrite the fixtures
  python tools/make_review_cases.py --check   exit 1 if any is out of date

tests/test_review_cases.py (SQL, probes, server) and
tests/js/review-cases.test.js (reader, merge, views, categories, assignment,
counts) read them. Synthetic values only: 2099 record numbers, example.com.

The daily copy's view (BI_PERMIT_ACTIVE_WORKFLOW) is the city's own: its
rows here are what that view would hold for each case, and the query that
reads it only passes them through. Which permits that view lists is not
verified here (see docs/DECISION_VERIFICATION.md).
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

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "review_cases.json")
MAIN_PATH = os.path.join(ROOT, "tests", "fixtures", "review_cases_main.xml")
TASKS_PATH = os.path.join(ROOT, "tests", "fixtures", "review_cases_tasks.xml")
HISTORIC_PATH = os.path.join(ROOT, "tests", "fixtures", "review_cases_historic.xml")
NOW = "2099-03-18 09:00:00"
KEY = dc.KEY
ORG = ["AGENCY_CODE", "BUREAU_CODE", "DIVISION_CODE", "SECTION_CODE", "GROUP_CODE", "OFFICE_CODE"]
MAIN_COLUMNS = ("RECORD_ID, T_ID1, T_ID2, T_ID3, ADDR_LINE, DESCRIPTION, ASI_CONTACT_PERSON, ASI_TELEPHONE_NUMBER, "
                "ASI_EMAIL, BALANCE_DUE, ACTIVE_WORKFLOW, Intake_STATUS_DATE, PlanReview_ACTION_BY_NAME_FML, "
                "PlanReview_STATUS, PlanReview_COMMENTS, PlanReview_STATUS_DATE, ZoningReview_ACTION_BY_NAME_FML, "
                "ZoningReview_STATUS, ZoningReview_COMMENTS, ZoningReview_STATUS_DATE, Prof_Business_Name, "
                "Prof_Phone1, Prof_Email")
TABLES = {
    "BI_PERMIT_ACTIVE_WORKFLOW": MAIN_COLUMNS,
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_PER_GROUP, B1_PER_TYPE, B1_APPL_STATUS, B1_APPL_CLASS",
    "GPROCESS": KEY + ", RELATION_SEQ_ID, SD_STP_NUM, SD_PRO_DES, SD_APP_DES, SD_CHK_LV1, SD_CHK_LV2, G6_STAT_DD, "
                "B1_DUE_DD, G6_ASGN_DD, SD_COMMENT, ASGN_FNAME, ASGN_MNAME, ASGN_LNAME, GA_FNAME, GA_MNAME, GA_LNAME, " +
                ", ".join("ASGN_" + c for c in ORG) + ", " + ", ".join("SD_" + c for c in ORG),
    "GPROCESS_GROUP": KEY + ", RELATION_SEQ_ID, PARENTTASKNAME",
    "GPROCESS_HISTORY": KEY + ", REC_STATUS, SD_PRO_DES, SD_APP_DD",
    "G3DPTTYP": "SERV_PROV_CODE, " + ", ".join("R3_" + c for c in ORG) + ", R3_DEPTNAME",
    "BWORKDES": KEY + ", B1_WORK_DESC",
    "BPERMIT_DETAIL": KEY + ", BALANCE",
    "B3ADDRES": KEY + ", L1_ADDRESS_NBR, B1_ADDRESS_NBR, B1_PRIMARY_ADDR_FLG, REC_STATUS",
    "B3CONTRA": KEY + ", B1_BUS_NAME, B1_PHONE1, B1_EMAIL, B1_PRINT_FLAG",
    "BCHCKBOX": KEY + ", REC_STATUS, B1_CHECKBOX_DESC, B1_CHECKLIST_COMMENT",
    "XPARADDR": "L1_ADDRESS_NBR, SOURCE_SEQ_NBR, REC_STATUS, L1_PARCEL_NBR",
    "L3APO_ATTRIBUTE": "L1_APO_NBR, SOURCE_SEQ_NBR, L1_APO_TYPE, L1_ATTRIBUTE_NAME, L1_ATTRIBUTE_VALUE",
}
NUMERIC = {"RELATION_SEQ_ID", "SD_STP_NUM", "BALANCE", "L1_ADDRESS_NBR", "B1_ADDRESS_NBR", "SOURCE_SEQ_NBR"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}
DEPTS = {"Building Inspection": "BLD", "Zoning Office": "ZON", "Historic Preservation": "HIS"}
STAFF = {"Pat Example": "Building Inspection", "Sam Test": "Building Inspection", "Lee Placeholder": "Zoning Office",
         "Alex Sample": "Historic Preservation"}
# The four review tasks TASKS_SQL reads, and the views (REVIEW_TYPES ids).
PLAN, ZONING, LANDMARK, LOCAL = "Plan Review", "Zoning Review", "Landmark Review", "Local Historic Review"
VIEWS = ["plan", "zon", "sign", "hist"]
# Category names (10-config.js).
IN_LINE, NEEDS, REVISIONS = "In Line For Initial Review", "Needs Review", "Revisions Needed"
DONE, READY, OTHER = "Approved \u2013 Awaiting Other Review", "Permit Ready To Issue", "Other"
UNDER, RECEIVED, NEEDED, APPROVED = "Under Review", "Revision Received", "Revisions Needed", "Approved"
STAFF_DATES = ("StatusDate", "DueDate", "AssignedDate")
MAIN_DATES = ("Intake_STATUS_DATE", "PlanReview_STATUS_DATE", "ZoningReview_STATUS_DATE")
HISTORIC_DATES = ("IntakeDate", "LandmarkStatusDate", "HistoricStatusDate")


def connect():
    return sql_emulate.connect(TABLES, NUMERIC)


def march(day, time=None):
    return "2099-03-%02d" % day + (" " + time if time else "")


class Case(dc.Case):
    def __init__(self, n, cid, title, prefix="BLDNRC", rec="A", status="In Review", group="Permitting",
                 ptype="Building", agency=dc.AGENCY, aclass="COMPLETE"):
        super().__init__(COLUMNS, n, cid, title, "%s-2099-%05d" % (prefix, n), "99REV", agency)
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_PER_GROUP=group, B1_PER_TYPE=ptype,
                 B1_APPL_STATUS=status, B1_APPL_CLASS=aclass)
        self.add("BWORKDES", B1_WORK_DESC="Synthetic case " + cid)
        self.add("BPERMIT_DETAIL", BALANCE=0)
        self.step = 0

    def main(self, plan=None, zon=None, plan_by=None, zon_by=None, plan_day=None, zon_day=None,
             workflow="Plan Review", intake=2, comments=None):
        """One row of the daily copy's active-workflow view. plan/zon: the
        review's status text ('' for a task not yet started; None: the
        permit has no such review, the columns are NULL)."""
        row = dict(RECORD_ID=self.alt, T_ID1=self.ids[1], T_ID2=self.ids[2], T_ID3=self.ids[3],
                   DESCRIPTION="Synthetic case " + self.id, ACTIVE_WORKFLOW=workflow,
                   Intake_STATUS_DATE=march(intake), BALANCE_DUE="0",
                   ASI_CONTACT_PERSON="Pat Example", ASI_TELEPHONE_NUMBER="608-555-0100",
                   ASI_EMAIL="pat@example.com")
        if plan is not None:
            row.update(PlanReview_STATUS=plan, PlanReview_ACTION_BY_NAME_FML=plan_by,
                       PlanReview_STATUS_DATE=march(plan_day) if plan_day else None,
                       PlanReview_COMMENTS=comments)
        if zon is not None:
            row.update(ZoningReview_STATUS=zon, ZoningReview_ACTION_BY_NAME_FML=zon_by,
                       ZoningReview_STATUS_DATE=march(zon_day) if zon_day else None)
        self.add("BI_PERMIT_ACTIVE_WORKFLOW", **row)
        return self

    def task(self, name, status="Assigned for Review", active="Y", done="N", who=None, assigned=None, day=10,
             by=None, proc=1):
        """One GPROCESS row (a workflow task instance). who: the assignee;
        assigned: the assignment time (default the status day); by: the
        last person who acted."""
        self.step += 1
        names = {}
        if who:
            first, last = who.split(" ")
            code = DEPTS[STAFF[who]]
            names.update(ASGN_FNAME=first, ASGN_LNAME=last, **{"ASGN_" + c: code for c in ORG})
        if by:
            first, last = by.split(" ")
            code = DEPTS[STAFF[by]]
            names.update(GA_FNAME=first, GA_LNAME=last, **{"SD_" + c: code for c in ORG})
        self.add("GPROCESS", RELATION_SEQ_ID=proc, SD_STP_NUM=self.step, SD_PRO_DES=name, SD_APP_DES=status,
                 SD_CHK_LV1=active, SD_CHK_LV2=done, G6_STAT_DD=march(day) if day else None,
                 G6_ASGN_DD=(assigned or march(day)) if who else None, **names)
        return self

    def intake(self, day=2):
        self.add("GPROCESS_HISTORY", REC_STATUS="A", SD_PRO_DES="Intake", SD_APP_DD=march(day))
        return self

    def expects(self, views=(), plan=None, zon=None, land=None, hld=None, plan_rev=None, zon_rev=None,
                land_rev=None, others=(), tasks=(), historic=False, main=True):
        """By hand. views: the review views that list the record. plan, zon,
        land, hld: [category, sub-status] of that review on the record (None:
        not on it). *_rev: [name, how the row labels it] ('Assigned to' or
        'Last action by'). others: other open instances' assignees on the
        record's Building Code or Zoning review. tasks: the
        'Task/AssignedTo' rows TASKS_SQL returns. historic: HISTORIC_SQL
        lists it. main: the active-workflow answer lists it."""
        self.expect = {"views": sorted(views), "plan": plan, "zon": zon, "land": land, "hld": hld,
                       "plan_rev": plan_rev, "zon_rev": zon_rev, "land_rev": land_rev, "others": sorted(others),
                       "tasks": sorted(tasks), "historic": historic, "main": main}
        return self


def hand_cases():
    c = []
    add = c.append
    A, L = "Assigned to", "Last action by"

    # --- Building Code and Zoning: status categories (the main report).
    add(Case(1, "S01", "neither review started: both In Line")
        .main(plan="", zon="")
        .expects(["plan", "zon"], plan=[IN_LINE, ""], zon=[IN_LINE, ""], plan_rev=["", A], zon_rev=["", A]))
    add(Case(2, "S02", "Building Code assigned for review; no Zoning review")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["Pat Example", L]))
    add(Case(3, "S03", "resubmission: Revision Received is back with the reviewer")
        .main(plan="Revision Received", plan_by="Pat Example", plan_day=12)
        .expects(["plan"], plan=[NEEDS, RECEIVED], plan_rev=["Pat Example", L]))
    for n, cid, status in [(4, "S04", "Additional Info Required"), (5, "S05", "Additional Info Requested"),
                           (6, "S06", "Resubmit"), (7, "S07", "Failure to Resubmit")]:
        add(Case(n, cid, "%s waits on the applicant" % status)
            .main(plan=status, plan_by="Pat Example", plan_day=9)
            .expects(["plan"], plan=[REVISIONS, NEEDED], plan_rev=["Pat Example", L]))
    add(Case(8, "S08", "Building Code approved, Zoning still assigned: approval held by the other review")
        .main(plan="Approved", plan_by="Pat Example", plan_day=11, zon="Assigned for Review", zon_by="Lee Placeholder",
              zon_day=12)
        .expects(["plan", "zon"], plan=[DONE, APPROVED], zon=[NEEDS, UNDER], plan_rev=["Pat Example", A],
                 zon_rev=["Lee Placeholder", L]))
    add(Case(9, "S09", "both approved and at Permit Issuance: Ready, whatever each status says")
        .main(plan="Approved", plan_by="Pat Example", plan_day=11, zon="Approved", zon_by="Lee Placeholder",
              zon_day=12, workflow="Permit Issuance")
        .expects(["plan", "zon"], plan=[READY, "Readiness not verified"], zon=[READY, "Readiness not verified"],
                 plan_rev=["Pat Example", A], zon_rev=["Lee Placeholder", A]))
    for n, cid, status in [(10, "S10", "Not Required"), (11, "S11", "Withdrawn"), (12, "S12", "Closed")]:
        add(Case(n, cid, "Building Code %s: no Building Code review; Zoning still listed" % status)
            .main(plan=status, plan_by="Pat Example", plan_day=5, zon="Assigned for Review", zon_by="Lee Placeholder",
                  zon_day=8)
            .expects(["zon"], zon=[NEEDS, UNDER], zon_rev=["Lee Placeholder", L]))
    add(Case(13, "S13", "an unrecognised status is Other")
        .main(plan="On Hold", plan_by="Pat Example", plan_day=6)
        .expects(["plan"], plan=[OTHER, ""], plan_rev=["Pat Example", L]))
    add(Case(14, "S14", "Approved with Conditions is not a recognised review status: Other")
        .main(plan="Approved with Conditions", plan_by="Pat Example", plan_day=6)
        .expects(["plan"], plan=[OTHER, ""], plan_rev=["Pat Example", A]))
    add(Case(15, "S15", "status in other case with extra spaces reads the same")
        .main(plan="  assigned   FOR review ", plan_by="Pat Example", plan_day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["Pat Example", L]))

    # --- Distinct view scope.
    add(Case(16, "V01", "a ZON sign permit: Sign/Letter only, its Building Code columns ignored", prefix="ZONSGN",
             ptype="Zoning")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=4, zon="Assigned for Review",
              zon_by="Lee Placeholder", zon_day=9)
        .expects(["sign"], zon=[NEEDS, UNDER], zon_rev=["Lee Placeholder", L]))
    add(Case(17, "V02", "a BLDCRZ permit has no Building Code review: Zoning only", prefix="BLDCRZ")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=4, zon="Revision Received",
              zon_by="Lee Placeholder", zon_day=9)
        .expects(["zon"], zon=[NEEDS, RECEIVED], zon_rev=["Lee Placeholder", L]))
    add(Case(18, "V03", "a BLDRRZ permit has no Building Code review either", prefix="BLDRRZ")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=4, zon="Resubmit",
              zon_by="Lee Placeholder", zon_day=9)
        .expects(["zon"], zon=[REVISIONS, NEEDED], zon_rev=["Lee Placeholder", L]))

    # --- Conflicting history: one permit, several rows.
    add(Case(19, "H01", "two rows: the newer status date wins, whatever the row order")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=3)
        .main(plan="Approved", plan_by="Sam Test", plan_day=14)
        .expects(["plan"], plan=[DONE, APPROVED], plan_rev=["Sam Test", A]))
    add(Case(20, "H02", "a row with a status date beats a newer-looking row without one")
        .main(plan="Additional Info Required", plan_by="Pat Example", plan_day=8)
        .main(plan="Assigned for Review", plan_by="Sam Test")
        .expects(["plan"], plan=[REVISIONS, NEEDED], plan_rev=["Pat Example", L]))
    add(Case(21, "H03", "same date: the fuller row wins (status, reviewer and comments)")
        .main(plan="Assigned for Review", plan_day=8)
        .main(plan="Revision Received", plan_by="Pat Example", plan_day=8, comments="Second set received.")
        .expects(["plan"], plan=[NEEDS, RECEIVED], plan_rev=["Pat Example", L]))

    # --- Current assignment from the live task list.
    add(Case(22, "A01", "reassigned: the live list names the current assignee, not the last actor")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10)
        .task(PLAN, who="Sam Test", by="Pat Example", day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["Sam Test", A], tasks=[PLAN + "/Sam Test"]))
    add(Case(23, "A02", "two open instances: the later assignment time is current, the other is listed")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10)
        .task(PLAN, who="Pat Example", assigned=march(10, "08:00:00"), day=10)
        .task(PLAN, who="Sam Test", assigned=march(10, "14:00:00"), day=10, proc=2)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["Sam Test", A], others=["Pat Example"],
                 tasks=[PLAN + "/Pat Example", PLAN + "/Sam Test"]))
    add(Case(24, "A03", "an open task nobody is assigned to: assigned to nobody, not the last actor")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10)
        .task(PLAN, by="Pat Example", day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["", A], tasks=[PLAN + "/"]))
    add(Case(25, "A04", "a finished task is not in the live list: Zoning keeps its last actor")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10, zon="Revision Received",
              zon_by="Lee Placeholder", zon_day=11)
        .task(PLAN, who="Pat Example", day=10)
        .task(ZONING, status="Approved", active="N", done="Y", who="Lee Placeholder", day=6)
        .expects(["plan", "zon"], plan=[NEEDS, UNDER], zon=[NEEDS, RECEIVED], plan_rev=["Pat Example", A],
                 zon_rev=["Lee Placeholder", L], tasks=[PLAN + "/Pat Example"]))
    add(Case(26, "A05", "completed Building Code stays done: an open Zoning or Landmark task does not bring it back")
        .main(plan="Approved", plan_by="Pat Example", plan_day=9, zon="Assigned for Review", zon_by="Lee Placeholder",
              zon_day=12)
        .task(PLAN, status="Approved", active="N", done="Y", who="Pat Example", day=9)
        .task(ZONING, who="Lee Placeholder", day=12)
        .task(LANDMARK, who="Alex Sample", day=12)
        .intake()
        .expects(["plan", "zon", "hist"], plan=[DONE, APPROVED], zon=[NEEDS, UNDER], land=[NEEDS, UNDER],
                 plan_rev=["Pat Example", A], zon_rev=["Lee Placeholder", A], land_rev=["Alex Sample", A],
                 tasks=[LANDMARK + "/Alex Sample", ZONING + "/Lee Placeholder"], historic=True))
    add(Case(27, "A06", "an inactive record's tasks are not in the live list", rec="I")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10)
        .task(PLAN, who="Sam Test", day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["Pat Example", L]))
    add(Case(28, "A07", "a void record's tasks are not in the live list", status="VOID")
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10)
        .task(PLAN, who="Sam Test", day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["Pat Example", L]))
    add(Case(29, "A08", "another agency's task with the same record number is not this permit's", agency="OTHERTOWN")
        .task(PLAN, who="Sam Test", day=10)
        .expects([], main=False))

    # --- Sign/Letter: Zoning Letters come from the live list alone.
    add(Case(30, "Z01", "a Zoning Letter with an open Zoning Review: listed from the task list", prefix="ZONZL",
             ptype="Zoning")
        .task(ZONING, status="Assigned for Review", who="Lee Placeholder", by="Lee Placeholder", day=11)
        .expects(["sign"], zon=[NEEDS, UNDER], zon_rev=["Lee Placeholder", A], tasks=[ZONING + "/Lee Placeholder"],
                 main=False))
    add(Case(31, "Z02", "a Zoning Letter whose Zoning Review is finished: not listed", prefix="ZONZL", ptype="Zoning")
        .task(ZONING, status="Approved", active="N", done="Y", who="Lee Placeholder", day=11)
        .expects([], main=False))
    add(Case(32, "Z03", "a Zoning Letter with only a Plan Review open: not listed", prefix="ZONZL", ptype="Zoning")
        .task(PLAN, who="Pat Example", day=11)
        .expects([], tasks=[PLAN + "/Pat Example"], main=False))
    add(Case(33, "Z04", "a Zoning Letter with two open Zoning Reviews: the newer status sets the review",
             prefix="ZONZL", ptype="Zoning")
        .task(ZONING, status="Assigned for Review", who="Lee Placeholder", by="Lee Placeholder", day=4)
        .task(ZONING, status="Additional Info Required", who="Lee Placeholder", by="Lee Placeholder", day=13, proc=2)
        .expects(["sign"], zon=[REVISIONS, NEEDED], zon_rev=["Lee Placeholder", A],
                 tasks=[ZONING + "/Lee Placeholder", ZONING + "/Lee Placeholder"], main=False))

    # --- Historic (HISTORIC_SQL).
    add(Case(34, "T01", "Landmark Review open: Historic lists it")
        .task(LANDMARK, who="Alex Sample", by="Alex Sample", day=9).intake()
        .expects(["hist"], land=[NEEDS, UNDER], land_rev=["Alex Sample", A], tasks=[LANDMARK + "/Alex Sample"],
                 historic=True, main=False))
    add(Case(35, "T02", "both Historic reviews open: one record, two tasks")
        .task(LANDMARK, who="Alex Sample", by="Alex Sample", day=9)
        .task(LOCAL, status="Revision Received", who="Alex Sample", by="Alex Sample", day=12).intake()
        .expects(["hist"], land=[NEEDS, UNDER], hld=[NEEDS, RECEIVED], land_rev=["Alex Sample", A],
                 tasks=[LANDMARK + "/Alex Sample", LOCAL + "/Alex Sample"], historic=True, main=False))
    add(Case(36, "T03", "Landmark approved and at Permit Issuance: in the Historic answer, not Historic review work")
        .task(LANDMARK, status="Approved", active="N", done="Y", by="Alex Sample", day=9)
        .task("Permit Issuance", status="In Review", day=10).intake()
        .expects([], land=[DONE, APPROVED], historic=True, main=False))
    add(Case(37, "T04", "Landmark approved, no Permit Issuance: not in the Historic answer")
        .task(LANDMARK, status="Approved", active="N", done="Y", by="Alex Sample", day=9).intake()
        .expects([], main=False))
    add(Case(38, "T05", "a newer open Landmark instance beside an older approved one: the open one decides")
        .task(LANDMARK, status="Approved", active="N", done="Y", by="Alex Sample", day=14)
        .task(LANDMARK, status="Revision Received", who="Alex Sample", by="Alex Sample", day=12, proc=2).intake()
        .expects(["hist"], land=[NEEDS, RECEIVED], land_rev=["Alex Sample", A], tasks=[LANDMARK + "/Alex Sample"],
                 historic=True, main=False))
    add(Case(39, "T06", "Historic for another agency: not listed", agency="OTHERTOWN")
        .task(LANDMARK, who="Alex Sample", day=9)
        .expects([], main=False))
    add(Case(40, "T07", "Historic on an inactive record: not listed", rec="I")
        .task(LANDMARK, who="Alex Sample", day=9)
        .expects([], main=False))
    add(Case(41, "T08", "Historic on a Planning record: not listed", group="Planning")
        .task(LANDMARK, who="Alex Sample", day=9)
        .expects([], main=False))
    add(Case(42, "T09", "an incomplete application (class not COMPLETE): not listed", aclass="INCOMPLETE")
        .task(LANDMARK, who="Alex Sample", day=9)
        .main(plan="Assigned for Review", plan_by="Pat Example", plan_day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=["Pat Example", L]))
    add(Case(43, "T10", "Building Code and Historic on one permit: each view reads its own review")
        .main(plan="Additional Info Required", plan_by="Pat Example", plan_day=7)
        .task(PLAN, status="Additional Info Required", who="Sam Test", day=7)
        .task(LOCAL, who="Alex Sample", by="Alex Sample", day=13).intake()
        .expects(["hist", "plan"], plan=[REVISIONS, NEEDED], hld=[NEEDS, UNDER], plan_rev=["Sam Test", A],
                 tasks=[LOCAL + "/Alex Sample", PLAN + "/Sam Test"], historic=True))
    return c


def staff_depts():
    rows = []
    for name, code in sorted(DEPTS.items(), key=lambda x: x[1]):
        rows.append(["MADISON"] + [code] * len(ORG) + [name])
    return rows


def load(db, cases, seed=0):
    dc.load(db, cases, seed)
    for row in staff_depts():
        sql_emulate.insert(db, "G3DPTTYP", row)


def _run(cases, sql, seed=0, local=False):
    db = connect()
    try:
        load(db, cases, seed)
        return sql_emulate.rows(db, sql, NOW, local=local)
    finally:
        db.close()


def main_rows(cases, seed=0):
    return _run(cases, rs.ACTIVE_WORKFLOW_SQL, seed, local=True)


def task_rows(cases, seed=0):
    return _run(cases, rs.TASKS_SQL, seed)


def historic_rows(cases, seed=0):
    return _run(cases, rs.HISTORIC_SQL, seed)


def build():
    cases = [c.data() for c in hand_cases()]
    note = ("DV5 review-view cases (tools/make_review_cases.py). Expectations written by hand from the documented "
            "rules on a fixed clock, Wednesday 18 March 2099 9:00. Synthetic values only.")
    comment = "DV5 review cases: the answer %s returns (tools/make_review_cases.py)."
    return (dc.dump(note, [("cases", cases)]),
            dc.server_answer("active_workflow", main_rows(cases), comment % "ACTIVE_WORKFLOW_SQL", MAIN_DATES),
            dc.server_answer("tasks", task_rows(cases), comment % "TASKS_SQL", STAFF_DATES),
            dc.server_answer("historic", historic_rows(cases), comment % "HISTORIC_SQL", HISTORIC_DATES))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if a fixture is out of date")
    args = ap.parse_args(argv)
    texts = build()
    return dc.write_or_check(list(zip((CASES_PATH, MAIN_PATH, TASKS_PATH, HISTORIC_PATH), texts)), args.check,
                             "tools/make_review_cases.py")


if __name__ == "__main__":
    sys.exit(main())
