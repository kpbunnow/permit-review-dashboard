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
    """A day of March 2099, or another date written out."""
    if isinstance(day, str):
        return day + (" " + time if time else "")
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

    def intake(self, day=2, rec="A"):
        self.add("GPROCESS_HISTORY", REC_STATUS=rec, SD_PRO_DES="Intake", SD_APP_DD=march(day))
        return self

    def address(self, district=None, landmark=None, primary="Y", rec="A", n=1):
        """One address and its two ADDRESS attributes (HISTORIC_SQL reads
        the district and the landmark designation from them)."""
        nbr = self.n * 10 + n
        self.add("B3ADDRES", L1_ADDRESS_NBR=nbr, B1_ADDRESS_NBR=nbr, B1_PRIMARY_ADDR_FLG=primary, REC_STATUS="A")
        self.add("XPARADDR", L1_ADDRESS_NBR=nbr, SOURCE_SEQ_NBR=155, REC_STATUS=rec, L1_PARCEL_NBR="P%d" % nbr)
        for name, value in (("LOCAL HISTORIC DISTRICT", district), ("LANDMARK", landmark)):
            if value is not None:
                self.add("L3APO_ATTRIBUTE", L1_APO_NBR=str(nbr), SOURCE_SEQ_NBR=155, L1_APO_TYPE="ADDRESS",
                         L1_ATTRIBUTE_NAME=name, L1_ATTRIBUTE_VALUE=value)
        return self

    def expects(self, views=(), plan=None, zon=None, land=None, hld=None, plan_rev=None, zon_rev=None,
                land_rev=None, others=(), tasks=(), historic=False, main=True, lead=None, ages=None, waits=None,
                groups=None, context=None, hld_rev=None):
        """By hand. views: the review views that list the record. plan, zon,
        land, hld: [category, sub-status] of that review on the record (None:
        not on it). *_rev: [name, how the row labels it] ('Assigned to' or
        'Last action by'). others: other open instances' assignees on the
        record's Building Code or Zoning review. tasks: the
        'Task/AssignedTo' rows TASKS_SQL returns. historic: HISTORIC_SQL
        lists it. main: the active-workflow answer lists it.
        hld_rev: as land_rev. Checked only where a case gives them (absent: not checked):
        lead: the Historic review that decides the row ('land' or 'hld').
        ages: {review: [business days, colour]}, counted by hand (AGES).
        waits: {track: what a finished review still waits on}.
        groups: the Historic district and landmark groups, in order.
        context: [[review, status]] kept for Full details only."""
        self.expect = {"views": sorted(views), "plan": plan, "zon": zon, "land": land, "hld": hld,
                       "plan_rev": plan_rev, "zon_rev": zon_rev, "land_rev": land_rev, "others": sorted(others),
                       "tasks": sorted(tasks), "historic": historic, "main": main}
        for name, value in (("lead", lead), ("ages", ages), ("waits", waits), ("groups", groups), ("context", context),
                            ("hld_rev", hld_rev)):
            if value is not None:
                self.expect[name] = value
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
                 tasks=[LANDMARK + "/Alex Sample", ZONING + "/Lee Placeholder"], historic=True,
                 waits={"plan": [UNDER], "hist": ["Zoning: Under Review"]}))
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
                 tasks=[LOCAL + "/Alex Sample", PLAN + "/Sam Test"], historic=True,
                 waits={"hist": ["Building: Revisions Needed"]}))
    return c + age_cases() + more_cases() + historic_cases()


# Business days from a date to the clock (Wednesday 18 March 2099), counted by
# hand on a calendar: weekends and the City's closed days left out. In the
# span those are Thanksgiving and the day after (27 and 28 November), 24, 25
# and 31 December, 1 January and Martin Luther King Day (19 January).
AGES = {"2099-03-13": 3, "2099-03-12": 4, "2099-03-11": 5, "2099-03-05": 9, "2099-03-04": 10, "2099-03-02": 12,
        "2099-02-26": 14, "2099-02-25": 15, "2099-02-05": 29, "2099-02-04": 30, "2099-01-14": 44, "2099-01-13": 45,
        "2098-12-18": 59, "2098-12-17": 60, "2098-09-23": 119, "2098-09-22": 120}


def age_cases():
    """The age limits (CONFIG.AGE_THRESHOLDS), one day either side of each:
    In Line 15 and 30, Needs Review 5 and 10, Revisions Needed 30 and 45, At
    Permit Issuance 60 and 120, any other status 15 and 30; a finished review
    is never flagged. Two reviews on one permit are aged apart."""
    c = []
    pat, lee = "Pat Example", "Lee Placeholder"

    def pair(n, cid, title, status, days, colours, cat, workflow="Plan Review", views=("plan", "zon")):
        c.append(Case(n, cid, title)
                 .main(plan=status, plan_by=pat, plan_day=days[0], zon=status, zon_by=lee, zon_day=days[1],
                       workflow=workflow)
                 .expects(views, plan=cat, zon=cat, ages={"plan": [AGES[days[0]], colours[0]],
                                                          "zon": [AGES[days[1]], colours[1]]}))

    pair(44, "G01", "Needs Review at 4 and 5 business days", "Revision Received", ("2099-03-12", "2099-03-11"),
         ("green", "yellow"), [NEEDS, RECEIVED])
    pair(45, "G02", "Needs Review at 9 and 10 business days", "Revision Received", ("2099-03-05", "2099-03-04"),
         ("yellow", "red"), [NEEDS, RECEIVED])
    for n, cid, day, colour in ((46, "G03", "2099-02-26", "green"), (47, "G04", "2099-02-25", "yellow"),
                                (48, "G05", "2099-02-05", "yellow"), (49, "G06", "2099-02-04", "red")):
        c.append(Case(n, cid, "In Line at %d business days since intake" % AGES[day]).main(plan="", intake=day)
                 .expects(["plan"], plan=[IN_LINE, ""], ages={"plan": [AGES[day], colour]}))
    pair(50, "G07", "Revisions Needed at 29 and 30 business days", "Additional Info Required",
         ("2099-02-05", "2099-02-04"), ("green", "yellow"), [REVISIONS, NEEDED])
    pair(51, "G08", "Revisions Needed at 44 and 45 business days, across a City holiday", "Resubmit",
         ("2099-01-14", "2099-01-13"), ("yellow", "red"), [REVISIONS, NEEDED])
    pair(52, "G09", "At Permit Issuance for 59 and 60 business days", "Approved", ("2098-12-18", "2098-12-17"),
         ("green", "yellow"), [READY, "Readiness not verified"], workflow="Permit Issuance")
    pair(53, "G10", "At Permit Issuance for 119 and 120 business days", "Approved", ("2098-09-23", "2098-09-22"),
         ("yellow", "red"), [READY, "Readiness not verified"], workflow="Permit Issuance")
    pair(54, "G11", "an unrecognised status at 14 and 15 business days", "On Hold", ("2099-02-26", "2099-02-25"),
         ("green", "yellow"), [OTHER, ""])
    pair(55, "G12", "an unrecognised status at 29 and 30 business days", "On Hold", ("2099-02-05", "2099-02-04"),
         ("yellow", "red"), [OTHER, ""])
    c.append(Case(56, "G13", "a finished review is never flagged; it waits on the other review")
             .main(plan="Approved", plan_by=pat, plan_day="2098-09-22", zon="Additional Info Required", zon_by=lee,
                   zon_day=13)
             .expects(["plan", "zon"], plan=[DONE, APPROVED], zon=[REVISIONS, NEEDED],
                      ages={"plan": [120, "green"], "zon": [3, "green"]}, waits={"plan": [NEEDED]}))
    c.append(Case(57, "G14", "assigned yesterday, filed 10 business days ago: assignment does not restart the age")
             .main(plan="Assigned for Review", plan_by=pat, plan_day=17, intake=4)
             .expects(["plan"], plan=[NEEDS, UNDER], ages={"plan": [10, "red"]}))
    c.append(Case(58, "G15", "a status with no date is aged from intake")
             .main(plan="Revision Received", plan_by=pat, intake=5)
             .expects(["plan"], plan=[NEEDS, RECEIVED], ages={"plan": [9, "yellow"]}))
    return c


def more_cases():
    """Building Code, Zoning, Sign/Letter and assignment rules the first
    cases left out (the decision coverage survey)."""
    c = []
    add = c.append
    A, L = "Assigned to", "Last action by"
    pat, sam, lee = "Pat Example", "Sam Test", "Lee Placeholder"
    add(Case(59, "S16", "both reviews Not Required and at Permit Issuance: still listed there")
        .main(plan="Not Required", plan_by=pat, plan_day=5, zon="Not Required", zon_by=lee, zon_day=5,
              workflow="Permit Issuance")
        .expects(["plan", "zon"], plan=[READY, "Readiness not verified"], zon=[READY, "Readiness not verified"]))
    add(Case(60, "S17", "both approved, not yet at Permit Issuance: neither waits on a review")
        .main(plan="Approved", plan_by=pat, plan_day=11, zon="Approved", zon_by=lee, zon_day=12)
        .expects(["plan", "zon"], plan=[DONE, APPROVED], zon=[DONE, APPROVED], plan_rev=[pat, A], zon_rev=[lee, A],
                 waits={"plan": [], "zon": []}))
    add(Case(61, "S18", "Zoning approved, Building Code not started: Zoning waits on it")
        .main(plan="", zon="Approved", zon_by=lee, zon_day=12)
        .expects(["plan", "zon"], plan=[IN_LINE, ""], zon=[DONE, APPROVED], waits={"zon": [IN_LINE]}))
    add(Case(62, "H04", "two rows, Permit Issuance active on one of them: at Permit Issuance")
        .main(plan="Approved", plan_by=pat, plan_day=11, workflow="Permit Issuance")
        .main(plan="Approved", plan_by=pat, plan_day=11, workflow="Plan Review")
        .expects(["plan"], plan=[READY, "Readiness not verified"]))
    add(Case(111, "H05", "same date: the fuller row wins whatever its status text")
        .main(plan="Revision Received", plan_day=8)
        .main(plan="Assigned for Review", plan_by=pat, plan_day=8, comments="First set.")
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=[pat, L]))

    # --- The live task list.
    add(Case(63, "A09", "a VOIDED record's tasks are not in the live list", status="VOIDED")
        .main(plan="Assigned for Review", plan_by=pat, plan_day=10).task(PLAN, who=sam, day=10)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=[pat, L]))
    for n, cid, flag in ((64, "A10", None), (65, "A11", "")):
        add(Case(n, cid, "an active task with %s completion flag is current work" % ("no" if flag is None else "a blank"))
            .main(plan="Assigned for Review", plan_by=pat, plan_day=10).task(PLAN, who=sam, done=flag, day=10)
            .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=[sam, A], tasks=[PLAN + "/" + sam]))
    add(Case(66, "A12", "an approved task still open with nobody assigned: with the person who approved it")
        .main(plan="Approved", plan_by=pat, plan_day=10).task(PLAN, status="Approved", by=pat, day=10)
        .expects(["plan"], plan=[DONE, APPROVED], plan_rev=[pat, A], tasks=[PLAN + "/"]))
    add(Case(67, "A13", "an approved task still open and assigned: its assignee, not the approver")
        .main(plan="Approved", plan_by=pat, plan_day=10).task(PLAN, status="Approved", who=sam, by=pat, day=10)
        .expects(["plan"], plan=[DONE, APPROVED], plan_rev=[sam, A], tasks=[PLAN + "/" + sam]))
    add(Case(68, "A14", "a second open instance, approved and unassigned, names its approver")
        .main(plan="Assigned for Review", plan_by=pat, plan_day=10)
        .task(PLAN, who=sam, day=10).task(PLAN, status="Approved", by=pat, day=11, proc=2)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=[sam, A], others=[pat],
                 tasks=[PLAN + "/", PLAN + "/" + sam]))
    add(Case(69, "A15", "same assignment time: the later status time is current")
        .main(plan="Assigned for Review", plan_by=pat, plan_day=10)
        .task(PLAN, who=sam, assigned=march(9), day=12).task(PLAN, who=pat, assigned=march(9), day=11, proc=2)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=[sam, A], others=[pat],
                 tasks=[PLAN + "/" + pat, PLAN + "/" + sam]))
    add(Case(70, "A16", "same times: the higher process number is current, 10 after 9 (numbers, not text)")
        .main(plan="Assigned for Review", plan_by=pat, plan_day=10)
        .task(PLAN, who=sam, day=10, proc=10).task(PLAN, who=pat, day=10, proc=9)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=[sam, A], others=[pat],
                 tasks=[PLAN + "/" + pat, PLAN + "/" + sam]))
    add(Case(71, "A17", "an assigned instance is current over a newer one with no assignment")
        .main(plan="Assigned for Review", plan_by=pat, plan_day=10)
        .task(PLAN, who=sam, day=5).task(PLAN, by=pat, day=12, proc=2)
        .expects(["plan"], plan=[NEEDS, UNDER], plan_rev=[sam, A], others=[""],
                 tasks=[PLAN + "/", PLAN + "/" + sam]))

    # --- Zoning Letters: aged from the earliest assignment or status date.
    add(Case(72, "Z05", "a Zoning Letter assigned before its status date: aged from the assignment", prefix="ZONZL",
             ptype="Zoning")
        .task(ZONING, who=lee, assigned=march(4), day=11)
        .expects(["sign"], zon=[NEEDS, UNDER], zon_rev=[lee, A], tasks=[ZONING + "/" + lee], main=False,
                 ages={"zon": [10, "red"]}))
    add(Case(73, "Z06", "a Zoning Letter with a status date before its assignment: aged from the status", prefix="ZONZL",
             ptype="Zoning")
        .task(ZONING, who=lee, assigned=march(13), day=11)
        .expects(["sign"], zon=[NEEDS, UNDER], zon_rev=[lee, A], tasks=[ZONING + "/" + lee], main=False,
                 ages={"zon": [5, "yellow"]}))
    for n, cid, how in ((74, "Z07", dict(status="VOID")), (75, "Z08", dict(rec="I"))):
        add(Case(n, cid, "a Zoning Letter on %s record: not listed" % ("a void" if "status" in how else "an inactive"),
                 prefix="ZONZL", ptype="Zoning", **how)
            .task(ZONING, who=lee, day=11).expects([], main=False))
    return c


def historic_cases():
    """Historic: who is listed, which of two reviews decides the row, what is
    kept as context, its age, and the district and landmark groups."""
    c = []
    add = c.append
    alex, A = "Alex Sample", "Assigned to"

    def both(n, cid, title, land, hld, lead, land_cat, hld_cat, **more):
        add(Case(n, cid, title).task(LANDMARK, status=land, who=alex, by=alex, day=12)
            .task(LOCAL, status=hld, who=alex, by=alex, day=12).intake()
            .expects(["hist"], land=land_cat, hld=hld_cat, lead=lead, historic=True, main=False,
                     tasks=[LANDMARK + "/" + alex, LOCAL + "/" + alex], **more))

    for n, cid, status in ((76, "T11", "VOID"), (77, "T12", "VOIDED")):
        add(Case(n, cid, "Historic on a %s record: not listed" % status, status=status).task(LANDMARK, who=alex, day=9)
            .expects([], main=False))
    add(Case(78, "T13", "Historic on a Zoning permit: listed", ptype="Zoning").task(LANDMARK, who=alex, day=9).intake()
        .expects(["hist"], land=[NEEDS, UNDER], land_rev=[alex, A], lead="land", tasks=[LANDMARK + "/" + alex],
                 historic=True, main=False))
    for n, cid, cls in ((79, "T14", None), (80, "T15", "")):
        add(Case(n, cid, "no application class (%s): listed" % ("absent" if cls is None else "blank"), aclass=cls)
            .task(LOCAL, who=alex, day=9).intake()
            .expects(["hist"], hld=[NEEDS, UNDER], lead="hld", tasks=[LOCAL + "/" + alex], historic=True, main=False))
    add(Case(81, "T16", "at Permit Issuance, a newer approved Landmark beside an open one: the open one decides")
        .task(LANDMARK, status="Approved", active="N", done="Y", by=alex, day=14)
        .task(LANDMARK, status="Revision Received", who=alex, by=alex, day=12, proc=2)
        .task("Permit Issuance", status="In Review", day=14).intake()
        .expects(["hist"], land=[NEEDS, RECEIVED], land_rev=[alex, A], lead="land", tasks=[LANDMARK + "/" + alex],
                 historic=True, main=False))
    add(Case(82, "T17", "Landmark open beside a finished Local Historic at Permit Issuance: the finished one is context")
        .task(LANDMARK, who=alex, by=alex, day=9)
        .task(LOCAL, status="Approved", active="N", done="Y", by=alex, day=6)
        .task("Permit Issuance", status="In Review", day=10).intake()
        .expects(["hist"], land=[NEEDS, UNDER], land_rev=[alex, A], lead="land", tasks=[LANDMARK + "/" + alex],
                 historic=True, main=False, context=[[LOCAL, "Approved"]]))
    add(Case(83, "T18", "at Permit Issuance, Local Historic approved and Landmark never reached: no Historic work")
        .task(LANDMARK, status=None, active="N", done="N", day=None)
        .task(LOCAL, status="Approved", active="N", done="Y", by=alex, day=6)
        .task("Permit Issuance", status="In Review", day=10).intake()
        .expects([], hld=[DONE, APPROVED], historic=True, main=False, context=[[LANDMARK, ""]]))
    add(Case(84, "T19", "an open Local Historic with no status yet: In Line, aged from intake")
        .task(LOCAL, status=None, day=None).intake("2099-02-25")
        .expects(["hist"], hld=[IN_LINE, ""], lead="hld", tasks=[LOCAL + "/"], historic=True, main=False,
                 ages={"hld": [15, "yellow"]}))
    add(Case(85, "T20", "Landmark approved but still active, nothing else open: not Historic work")
        .task(LANDMARK, status="Approved", who=alex, by=alex, day=9).intake()
        .expects([], land=[DONE, APPROVED], tasks=[LANDMARK + "/" + alex], historic=True, main=False))
    add(Case(86, "T21", "an active Landmark marked Not Required: not Historic work")
        .task(LANDMARK, status="Not Required", who=alex, by=alex, day=9).intake()
        .expects([], tasks=[LANDMARK + "/" + alex], historic=True, main=False))
    add(Case(112, "T33", "Local Historic reassigned: the current assignee, not the last actor")
        .task(LOCAL, who="Sam Test", by=alex, day=9).intake()
        .expects(["hist"], hld=[NEEDS, UNDER], hld_rev=["Sam Test", A], lead="hld", tasks=[LOCAL + "/Sam Test"],
                 historic=True, main=False))
    # Which review decides the row when both are open: with a reviewer, then
    # not started, then with the applicant, then unrecognised, then finished;
    # a tie goes to Landmark (55-historic.js).
    info, back, hold = "Additional Info Required", "Revision Received", "On Hold"
    both(87, "T22", "both with a reviewer: Landmark decides", back, "Assigned for Review", "land",
         [NEEDS, RECEIVED], [NEEDS, UNDER], ages={"land": [4, "green"], "hld": [12, "red"]})
    both(88, "T23", "Landmark with the applicant, Local Historic with a reviewer: Local Historic decides", info, back,
         "hld", [REVISIONS, NEEDED], [NEEDS, RECEIVED])
    both(89, "T24", "Landmark with a reviewer, Local Historic not started: Landmark decides", back, None, "land",
         [NEEDS, RECEIVED], [IN_LINE, ""])
    both(90, "T25", "Landmark with the applicant, Local Historic not started: Local Historic decides", info, None,
         "hld", [REVISIONS, NEEDED], [IN_LINE, ""])
    both(91, "T26", "Landmark unrecognised, Local Historic with the applicant: Local Historic decides", hold, info,
         "hld", [OTHER, ""], [REVISIONS, NEEDED])
    both(92, "T27", "Landmark approved but still active, Local Historic unrecognised: Local Historic decides",
         "Approved", hold, "hld", [DONE, APPROVED], [OTHER, ""])
    add(Case(93, "T28", "aged from the latest Intake, a withdrawn Intake entry left out")
        .task(LANDMARK, who=alex, by=alex, day=16).intake("2099-02-05").intake(5).intake(16, rec="I")
        .expects(["hist"], land=[NEEDS, UNDER], land_rev=[alex, A], lead="land", tasks=[LANDMARK + "/" + alex],
                 historic=True, main=False, ages={"land": [9, "yellow"]}))
    # --- At Permit Issuance: only an approved review, by its latest instance.
    add(Case(107, "T29", "at Permit Issuance with Landmark finished as Not Required: not listed")
        .task(LANDMARK, status="Not Required", active="N", done="Y", by=alex, day=9)
        .task("Permit Issuance", status="In Review", day=10).intake().expects([], main=False))
    add(Case(108, "T30", "at Permit Issuance, Landmark open beside a Local Historic finished as Not Required: listed")
        .task(LANDMARK, who=alex, by=alex, day=9)
        .task(LOCAL, status="Not Required", active="N", done="Y", by=alex, day=6)
        .task("Permit Issuance", status="In Review", day=10).intake()
        .expects(["hist"], land=[NEEDS, UNDER], land_rev=[alex, A], lead="land", tasks=[LANDMARK + "/" + alex],
                 historic=True, main=False, context=[[LOCAL, "Not Required"]]))
    add(Case(109, "T31", "Landmark approved and the permit already issued: not listed")
        .task(LANDMARK, status="Approved", active="N", done="Y", by=alex, day=9)
        .task("Permit Issuance", status="Issued", active="N", done="Y", day=10).intake().expects([], main=False))
    add(Case(110, "T32", "at Permit Issuance, Landmark sent back and later approved: the approval counts")
        .task(LANDMARK, status="Additional Info Required", active="N", done="Y", by=alex, day=5)
        .task(LANDMARK, status="Approved", active="N", done="Y", by=alex, day=12, proc=2)
        .task("Permit Issuance", status="In Review", day=13).intake()
        .expects([], land=[DONE, APPROVED], historic=True, main=False))

    # --- District and landmark groups (the address attributes).
    def grouped(n, cid, title, groups, *addresses):
        k = Case(n, cid, title).task(LANDMARK, who=alex, by=alex, day=9).intake()
        for i, a in enumerate(addresses):
            k.address(n=i + 1, **a)
        add(k.expects(["hist"], land=[NEEDS, UNDER], lead="land", tasks=[LANDMARK + "/" + alex], historic=True,
                      main=False, groups=groups))

    for n, cid, code, name in ((94, "D01", "1", "Mansion Hill"), (95, "D02", "2", "Third Lake Ridge"),
                               (96, "D03", "3", "University Heights"), (97, "D04", "4", "Marquette Bungalows"),
                               (98, "D05", "5", "First Settlement")):
        grouped(n, cid, "district %s is %s" % (code, name), [name], dict(district=code))
    grouped(99, "D06", "a district and a landmark: both groups", ["Third Lake Ridge", "Landmark"],
            dict(district="2", landmark="L"))
    grouped(100, "D07", "district 0 is no district; adjacent to a landmark is not a landmark", ["Adjacent to Landmark"],
            dict(district="0", landmark="A"))
    grouped(101, "D08", "a district number the dashboard does not know is shown, not dropped", ["District 7"],
            dict(district="7"))
    grouped(102, "D09", "no district and no landmark: no group", [], dict())
    grouped(103, "D10", "two addresses: the primary one decides", ["University Heights"],
            dict(district="1", landmark="L", primary="N"), dict(district="3"))
    grouped(104, "D11", "attributes of an inactive address link are not read", [], dict(district="1", rec="I"))
    grouped(105, "D12", "a district written as text", ["Third Lake Ridge"],
            dict(district="2 Third Lake Ridge Local Historic District"))
    grouped(106, "D13", "a text district the dashboard does not know, and another designation", ["Example Hill", "N"],
            dict(district="9 Example Hill Local Historic District", landmark="N"))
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
