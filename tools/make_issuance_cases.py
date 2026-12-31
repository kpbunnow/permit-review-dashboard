"""Ready to Issue and no-review issuance decision cases (DV1,; development only).

Writes two synthetic fixtures the decision audit reads:

  tests/fixtures/issuance_cases.json        every case: the Accela table rows
                                            it puts in the database, and what
                                            staff must see (how many query
                                            rows, which views list it, the
                                            decision, the blockers, the
                                            next action and the no-review
                                            basis), written by hand from the
                                            documented rules (ISSUANCE_SQL's
                                            comment in report_scripts.py and
                                            docs/DECISION_VERIFICATION.md),
                                            never derived from the code under
                                            test; and a refresh sequence
                                            (balance due, payment, a new
                                            hold, its release, completion)
                                            with one answer per step
  tests/fixtures/issuance_cases_answer.xml  the issuance answer the real
                                            ISSUANCE_SQL text returns for the
                                            cases (run on SQLite by
                                            tools/sql_emulate.py), in the
                                            server's XML shape

  python tools/make_issuance_cases.py           rewrite both fixtures
  python tools/make_issuance_cases.py --check   exit 1 if either is out of date

tests/test_issuance_cases.py (the SQL, probe and server stages) and
tests/js/issuance-cases.test.js (the reader, merge, decision, view, count,
details and copy stages) read them; tools/smoke/issuance.cjs replays the
refresh sequence in a browser. Synthetic values only: 2099 record numbers,
no addresses, the names Pat Example and Sam Test.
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

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "issuance_cases.json")
ANSWER_PATH = os.path.join(ROOT, "tests", "fixtures", "issuance_cases_answer.xml")
AGENCY = dc.AGENCY
NOW = "2099-03-18 09:00:00"
KEY = dc.KEY
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_PER_GROUP, B1_PER_TYPE, B1_PER_CATEGORY, "
                "B1_FILE_DD",
    "XAPP2REF": "SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, B1_MASTER_ID1, B1_MASTER_ID2, B1_MASTER_ID3, "
                "REC_STATUS",
    "GPROCESS_HISTORY": KEY + ", SD_PRO_DES, SD_APP_DD, REC_STATUS",
    "B3CONTACT": KEY + ", B1_CONTACT_NBR, B1_FLAG, B1_CONTACT_TYPE, B1_FNAME, B1_LNAME, B1_BUSINESS_NAME, B1_PHONE1, "
                 "B1_EMAIL, REC_STATUS, B1_END_DATE",
    "B3CONTRA": KEY + ", B1_LICENSE_TYPE, B1_CAE_FNAME, B1_CAE_LNAME, B1_BUS_NAME, B1_PHONE1, B1_EMAIL, "
                "REC_STATUS, B1_PRINT_FLAG",
    "GPROCESS": KEY + ", RELATION_SEQ_ID, SD_STP_NUM, SD_PRO_DES, SD_APP_DES, G6_STAT_DD, SD_CHK_LV1, SD_CHK_LV2, "
                "ASGN_FNAME, ASGN_MNAME, ASGN_LNAME, G6_ASGN_DD, GA_FNAME, GA_MNAME, GA_LNAME, "
                "ASGN_AGENCY_CODE, ASGN_BUREAU_CODE, ASGN_DIVISION_CODE, ASGN_SECTION_CODE, ASGN_GROUP_CODE, "
                "ASGN_OFFICE_CODE, SD_COMMENT",
    "F4FEEITEM": KEY + ", REC_STATUS, GF_ITEM_STATUS_FLAG, GF_FEE",
    "B6CONDIT": KEY + ", REC_STATUS, B1_CON_STATUS, B1_CON_IMPACT_CODE",
    "BPERMIT_DETAIL": KEY + ", BALANCE, TOTAL_FEE, TOTAL_PAY",
    "BWORKDES": KEY + ", B1_WORK_DESC",
    "G3DPTTYP": "SERV_PROV_CODE, R3_AGENCY_CODE, R3_BUREAU_CODE, R3_DIVISION_CODE, R3_SECTION_CODE, "
                "R3_GROUP_CODE, R3_OFFICE_CODE, R3_DEPTNAME",
}
NUMERIC = {"RELATION_SEQ_ID", "SD_STP_NUM", "GF_FEE", "BALANCE", "TOTAL_FEE", "TOTAL_PAY"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}
DEPT = ("MADISON", "BLD", "INSP", "PLANS", "REV", "GRP", "OFF", "Synthetic Plans Desk")

READY, BALANCE, VERIFY, WAITS, NOBODY = "Ready To Issue", "Balance Due", "Needs Verification", "Waiting On Building Permit", "Needs Professional"


def connect():
    db = sql_emulate.connect(TABLES, NUMERIC)
    sql_emulate.insert(db, "G3DPTTYP", list(DEPT))
    return db


class Case(dc.Case):
    """One permit and every table row the query reads about it."""

    def __init__(self, n, cid, title, prefix="BLDRES", group="Permitting", ptype="Building", status="In Process",
                 rec="A", agency=AGENCY, category=None):
        super().__init__(COLUMNS, n, cid, title, "%s-2099-%05d" % (prefix, n), "99ISS", agency)
        self.step = 0
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_APPL_STATUS=status, B1_PER_GROUP=group,
                 B1_PER_TYPE=ptype, B1_PER_CATEGORY=category)
        self.add("BWORKDES", B1_WORK_DESC="Synthetic case " + cid)
        self.professional()          # every permit has one, unless its case is about that (D-125)

    def professional(self, rec="A", again=False, **values):
        """The record's licensed professionals: one, or with again=True one more."""
        if not again:
            self.rows["B3CONTRA"] = []
        self.add("B3CONTRA", **dict(dict(REC_STATUS=rec, B1_LICENSE_TYPE="Contractor", B1_BUS_NAME="Example Co"), **values))
        return self

    def nobody(self):
        self.rows["B3CONTRA"] = []
        return self

    def task(self, name, status=None, active="N", done="Y", process=1, step=None, date="2099-01-05",
             staff="Pat Example"):
        self.step = step or self.step + 1
        self.add("GPROCESS", RELATION_SEQ_ID=process, SD_STP_NUM=self.step, SD_PRO_DES=name, SD_APP_DES=status,
                 G6_STAT_DD=date, SD_CHK_LV1=active, SD_CHK_LV2=done,
                 ASGN_FNAME=staff.split()[0], ASGN_LNAME=staff.split()[1], G6_ASGN_DD="2099-01-02",
                 GA_FNAME="Sam", GA_LNAME="Test", **dict(zip(
                     ("ASGN_AGENCY_CODE", "ASGN_BUREAU_CODE", "ASGN_DIVISION_CODE", "ASGN_SECTION_CODE",
                      "ASGN_GROUP_CODE", "ASGN_OFFICE_CODE"), DEPT[1:7])))
        return self

    def issuance(self, active="Y", done="N", name="Permit Issuance", **kw):
        return self.task(name, "In Progress" if active == "Y" else "Issued", active, done, **kw)

    def reviews(self, plan="Approved", zoning="Approved"):
        if plan is not None:
            self.task("Plan Review", plan)
        if zoning is not None:
            self.task("Zoning Review", zoning)
        return self

    def detail(self, balance=0, fee=250, paid=None, again=False):
        """The permit's balance row; again=True adds a second, disagreeing one."""
        if not again:
            self.rows["BPERMIT_DETAIL"] = []
        self.add("BPERMIT_DETAIL", BALANCE=balance, TOTAL_FEE=fee, TOTAL_PAY=fee - balance if paid is None else paid)
        return self

    def contact(self):
        self.add("B3CONTACT", B1_CONTACT_NBR=1, B1_CONTACT_TYPE="Applicant", REC_STATUS="A", B1_FNAME="Pat", B1_LNAME="Example")
        return self

    def fee(self, flag="INVOICED", amount=125, rec="A"):
        self.add("F4FEEITEM", REC_STATUS=rec, GF_ITEM_STATUS_FLAG=flag, GF_FEE=amount)
        return self

    def condition(self, impact="Hold", status="Applied", rec="A"):
        self.add("B6CONDIT", REC_STATUS=rec, B1_CON_STATUS=status, B1_CON_IMPACT_CODE=impact)
        return self

    def linked(self, number, status="Under Review", issuance=(None, "N", "N"), prefix="BLDNRC", category="New Construction",
               rec="A", link="A", child=True, ptype="Building", again=False, group="Permitting"):
        """Another permit linked to this one in Accela. issuance: its Permit
        Issuance task (status, active, complete), or None for no such task.
        child: this permit is the related record and the other its parent;
        False: the link was entered the other way round."""
        alt, key = "%s-2099-%05d" % (prefix, number), ("99BLD", "00000", "%05d" % number)
        me, other = tuple(self.ids[1:]), key
        ends = me + other if child else other + me
        for _ in range(2 if again else 1):
            self.rows.setdefault("XAPP2REF", []).append([AGENCY] + list(ends) + [link])
        self.rows["B1PERMIT"].append(self.other("B1PERMIT", key, B1_ALT_ID=alt, REC_STATUS=rec, B1_APPL_STATUS=status,
                                                B1_PER_GROUP=group, B1_PER_TYPE=ptype, B1_PER_CATEGORY=category))
        if issuance:
            self.rows["GPROCESS"].append(self.other("GPROCESS", key, RELATION_SEQ_ID=1, SD_STP_NUM=9, SD_PRO_DES="Permit Issuance",
                                                    SD_APP_DES=issuance[0], SD_CHK_LV1=issuance[1], SD_CHK_LV2=issuance[2]))
        return self

    @staticmethod
    def other(table, key, **values):
        row = dict(zip(KEY.split(", "), (AGENCY,) + key), **values)
        return [row.get(c) for c in COLUMNS[table]]

    def expects(self, decision=READY, blockers=(), views=("issue",), rows=1, basis="", other="", step=None):
        """What staff must see, by hand. rows: how many query rows (0: not
        listed). views: the views that list the permit. blockers: the reason
        labels, in the page's order. other: the open-prerequisite names."""
        if not rows:
            decision, views = None, ()
        action = ""
        if len(blockers) == 1:
            action = ACTIONS.get(blockers[0], "")
        elif blockers:
            action = "Check all blockers"
        if step is not None:
            action = step
        self.expect = {"rows": rows, "views": sorted(views), "decision": decision, "blockers": list(blockers),
                       "basis": basis, "other": other, "action": action}
        return self


ACTIONS = {"Collect balance": "Check payment", "Credit balance": "Check credit balance",
           "Uninvoiced fee": "Check uninvoiced fee", "Hold or lock": "Check hold or lock",
           "Open prerequisite": "Check open tasks", "No licensed professional": "Add the licensed professional", "Conflicting evidence": "Compare issuance rows",
           "Record identity": "Check record identity", "Additional info requested": "Check record status: Additional Info Requested",
           "Record status Issued": "Check record status: Issued", "Record status Rejected": "Check record status: Rejected", "Refresh required": "Refresh Data, or check Accela"}
# A label with no action of its own (Missing balance, Missing fee data) gives
# no single next action: the page shows the text and nothing to press.


def base(n, cid, title, **kw):
    """Ready by every rule: active Permit Issuance, both reviews approved and
    complete, balance 0, every fee invoiced, no hold, nothing else open."""
    return Case(n, cid, title, **kw).reviews().issuance().detail().fee().fee()


def hand_cases():
    c = []
    add = c.append
    # Ready, and the permit-level evidence each rule reads.
    add(base(1, "R01", "every rule met").expects())
    add(base(2, "R02", "balance due").detail(125.5).expects(BALANCE, ["Collect balance"]))
    add(base(3, "R03", "partial payment: some paid, balance remains").detail(200, 300, 100).expects(BALANCE, ["Collect balance"]))
    add(base(4, "R04", "credit balance").detail(-40).expects(VERIFY, ["Credit balance"]))
    x = base(5, "R05", "no balance reported (no BPERMIT_DETAIL row)")
    x.rows["BPERMIT_DETAIL"] = []
    add(x.expects(VERIFY, ["Missing balance"]))
    add(base(6, "R06", "one fee assessed, not invoiced").fee("NEW", 75).expects(VERIFY, ["Uninvoiced fee"]))
    add(base(7, "R07", "a $0 fee assessed, not invoiced").fee("NEW", 0).expects(VERIFY, ["Uninvoiced fee"]))
    x = base(8, "R08", "no fee lines at all, balance 0")
    x.rows["F4FEEITEM"] = []
    add(x.expects())
    add(base(9, "R09", "an inactive NEW fee line is not a fee").fee("NEW", 50, rec="I").expects())
    add(base(10, "R10", "a hold applied").condition("Hold").expects(VERIFY, ["Hold or lock"]))
    add(base(11, "R11", "a lock applied").condition("Lock").expects(VERIFY, ["Hold or lock"]))
    add(base(12, "R12", "a hold released (Met)").condition("Hold", "Met").expects())
    add(base(13, "R13", "a notice is not a hold").condition("Notice").expects())
    add(base(14, "R14", "an inactive hold").condition("Hold", rec="I").expects())
    add(base(15, "R15", "two holds and a lock").condition("Hold").condition("Hold").condition("Lock")
        .expects(VERIFY, ["Hold or lock"]))
    add(base(16, "R16", "another review still active").task("Fire Review", "In Review", "Y", "N")
        .expects(VERIFY, ["Open prerequisite"], other="Fire Review"))
    add(base(17, "R17", "an active inspection task is not a prerequisite")
        .task("Building Inspection", "Pending", "Y", "N").expects())
    add(base(18, "R18", "an active closing task is not a prerequisite").task("Record Closing", None, "Y", "N").expects())
    add(base(19, "R19", "two open prerequisites, listed by name").task("Water Utility Review", None, "Y", "N")
        .task("Fire Review", None, "Y", "N")
        .expects(VERIFY, ["Open prerequisite"], other="Fire Review, Water Utility Review"))
    add(Case(20, "R20", "Plan Review still active").task("Plan Review", "In Review", "Y", "N")
        .task("Zoning Review", "Approved").issuance().detail().fee()
        .expects(VERIFY, ["Open prerequisite"], other="Plan Review"))
    add(base(21, "R21", "balance due and an uninvoiced fee").detail(10).fee("NEW", 10)
        .expects(VERIFY, ["Collect balance", "Uninvoiced fee"]))
    add(base(22, "R22", "everything at once").detail(10).fee("NEW", 10).condition("Lock")
        .task("Fire Review", None, "Y", "N")
        .expects(VERIFY, ["Collect balance", "Uninvoiced fee", "Hold or lock", "Open prerequisite"],
                 other="Fire Review"))
    x = base(23, "R23", "two balance rows that disagree")
    add(x.detail(0).detail(90, again=True).expects(VERIFY, ["Conflicting evidence"], rows=2))
    # The Permit Issuance task itself.
    add(Case(30, "T01", "Permit Issuance completed").reviews().issuance("N", "Y").detail().fee().expects(rows=0))
    add(Case(31, "T02", "Permit Issuance not yet reached").reviews().issuance("N", "N").detail().fee()
        .expects(rows=0))
    add(Case(32, "T03", "Permit Issuance active and also marked complete").reviews().issuance("Y", "Y")
        .detail().fee().expects(rows=0))
    add(Case(33, "T04", "Permit Issuance reopened: an old completed row and the active one").reviews()
        .issuance("N", "Y").issuance().detail().fee().expects())
    add(Case(34, "T05", "two active Permit Issuance tasks (two processes): one permit")
        .reviews().issuance(process=1).issuance(process=2, step=1).detail().fee().expects(rows=2))
    x = Case(35, "T06", "the same task row twice (a repeated child row): one permit").reviews().issuance()
    x.rows["GPROCESS"].append(list(x.rows["GPROCESS"][-1]))
    add(x.detail().fee().expects(rows=2))
    add(Case(36, "T07", "task name and flags in other case and spacing").reviews()
        .task("permit issuance ", "In Progress", "y", "n").detail().fee().expects())
    add(Case(37, "T08", "no workflow task at Permit Issuance at all").reviews().detail().fee().expects(rows=0))
    # Record scope.
    add(base(40, "S01", "application void", status="VOID").expects(rows=0))
    add(base(41, "S02", "application voided", status="Voided").expects(rows=0))
    add(base(42, "S03", "application status not reported", status=None).expects())
    add(base(43, "S04", "record inactive", rec="I").expects(rows=0))
    add(base(44, "S05", "PERTEM: a temporary permit is not building work", prefix="PERTEM", ptype="Temporary")
        .expects(rows=0))
    add(base(45, "S06", "PTRM: a right-of-way permit is not building work", prefix="PTRM", ptype="Right of Way")
        .expects(rows=0))
    add(base(46, "S07", "PERTEM recorded as Building: listed by the query, in no building queue",
             prefix="PERTEM").expects(views=()))
    add(base(47, "S08", "another record group", group="Licenses").expects(rows=0))
    add(base(48, "S09", "a Zoning permit (ZON record): listed, not an Online Permits record", prefix="ZONREG",
             ptype="Zoning").expects(views=("sign",)))
    add(base(49, "S10", "a Zoning-type BLD record", ptype="Zoning").expects())
    add(base(50, "S11", "another agency", agency="OTHERTOWN").expects(rows=0))
    add(base(51, "S12", "group and type in other case and spacing", group="permitting ", ptype="BUILDING")
        .expects())
    # No review: absent reviews and explicit Not Required.
    add(Case(60, "N01", "no Plan or Zoning Review task").task("Application Acceptance", "Accepted").issuance()
        .detail().fee().expects(basis="no_tasks"))
    add(Case(61, "N02", "both reviews Not Required").reviews("Not Required", "Not Required").issuance().detail()
        .fee().expects(basis="not_required"))
    add(Case(62, "N03", "Not Required in other case and with spaces").reviews(" not required ", "NOT REQUIRED")
        .issuance().detail().fee().expects(basis="not_required"))
    add(Case(63, "N04", "one review Not Required, the other approved").reviews("Not Required", "Approved")
        .issuance().detail().fee().expects())
    add(Case(64, "N05", "only a Zoning Review, Not Required").reviews(None, "Not Required").issuance().detail()
        .fee().expects(basis="not_required"))
    add(Case(65, "N06", "a review with no status: not no-review").reviews(None, None)
        .task("Plan Review", None, "N", "N").issuance().detail().fee()
        .expects(VERIFY, ["Open prerequisite"], other="Plan Review (not marked complete)"))
    add(Case(66, "N07", "a status that only starts with Not Required").reviews("Not Required - Exempt", None)
        .issuance().detail().fee().expects())
    add(Case(67, "N08", "review task names in other case count as reviews").task("plan review", "Approved")
        .issuance().detail().fee().expects())
    add(Case(68, "N09", "no-review still needs the balance paid").task("Application Acceptance", "Accepted")
        .issuance().detail(60).fee().expects(BALANCE, ["Collect balance"],
                                             basis="no_tasks"))
    add(Case(69, "N10", "no-review still blocked by a hold").reviews("Not Required", "Not Required").issuance()
        .detail().fee().condition("Lock").expects(VERIFY, ["Hold or lock"],
                                                   basis="not_required"))
    add(Case(70, "N11", "no-review still blocked by an uninvoiced fee").issuance().detail().fee("NEW", 30)
        .expects(VERIFY, ["Uninvoiced fee"], basis="no_tasks"))
    add(Case(71, "N12", "no-review with an open prerequisite").issuance().detail().fee()
        .task("Fire Review", None, "Y", "N")
        .expects(VERIFY, ["Open prerequisite"], basis="no_tasks", other="Fire Review"))
    add(Case(72, "N13", "no-review with two Permit Issuance tasks: still no-review")
        .reviews("Not Required", "Not Required").issuance(process=1).issuance(process=2, step=1).detail().fee()
        .expects(basis="not_required", rows=2))
    # Neighbours: unrelated records never lend each other evidence.
    add(base(80, "U01", "first of two permits for one project: ready").expects())
    add(base(81, "U02", "second of two permits for one project: on hold").condition("Hold")
        .expects(VERIFY, ["Hold or lock"]))
    add(Case(82, "U03", "no review tasks of its own, next to a permit in review")
        .issuance().detail().fee().expects(basis="no_tasks"))
    add(Case(83, "U04", "in review, next to a no-review permit").task("Plan Review", "In Review", "Y", "N")
        .issuance().detail().fee().expects(VERIFY, ["Open prerequisite"], other="Plan Review"))
    # A review that never finished though it is not active (maintainer, December 24, 2026).
    def left(n, cid, title, task="Zoning Review", status=None, active="N", done="N"):
        x = Case(n, cid, title).task("Plan Review" if task != "Plan Review" else "Zoning Review", "Approved")
        return x.task(task, status, active, done).issuance().detail().fee()
    names = "%s (not marked complete)"
    add(left(100, "V01", "Zoning Review never started").expects(VERIFY, ["Open prerequisite"], other=names % "Zoning Review"))
    add(left(101, "V02", "Plan Review never started", "Plan Review").expects(VERIFY, ["Open prerequisite"], other=names % "Plan Review"))
    add(left(102, "V03", "Plan Review left in review, no longer active", "Plan Review", "In Review")
        .expects(VERIFY, ["Open prerequisite"], other=names % "Plan Review"))
    add(left(103, "V04", "flags not reported at all", active=None, done=None).expects(VERIFY, ["Open prerequisite"], other=names % "Zoning Review"))
    add(left(104, "V05", "Not Required, though not marked complete", status=" not required ").expects())
    add(left(105, "V06", "Approved, but not marked complete: the flag decides", status="Approved")
        .expects(VERIFY, ["Open prerequisite"], other=names % "Zoning Review"))
    add(left(106, "V07", "a finished review with no status", done="Y").expects())
    add(left(107, "V08", "one review active, the other never started").task("Fire Review", None, "Y", "N")
        .expects(VERIFY, ["Open prerequisite"], other="Fire Review, Zoning Review (not marked complete)"))
    add(base(108, "V09", "another task that never started is not a review").task("Water Utility Review", None, "N", "N").expects())
    add(left(109, "V10", "balance due and an unfinished review").detail(20)
        .expects(VERIFY, ["Collect balance", "Open prerequisite"], other=names % "Zoning Review"))
    add(base(110, "V11", "approved, and a second row of the same review never finished").task("Plan Review", None, "N", "N", process=2)
        .expects(VERIFY, ["Open prerequisite"], other=names % "Plan Review"))
    add(left(111, "V12", "Withdrawn, not marked complete", status="Withdrawn").expects())
    add(left(112, "V13", "Closed, not marked complete", status="CLOSED").expects())
    add(left(113, "V14", "completion not reported", done=None).expects(VERIFY, ["Open prerequisite"], other=names % "Zoning Review"))
    # One order for two runs of a review, so two Permit Issuance rows never disagree on it.
    x = Case(114, "V15", "one run of Plan Review active, another not marked complete, two issuance tasks")
    x.task("Plan Review", "In Review", "N", "N", process=2).task("Plan Review", "In Review", "Y", "N", process=1)
    add(x.issuance().issuance(process=2).detail().fee()
        .expects(VERIFY, ["Open prerequisite"], rows=2, other="Plan Review, Plan Review (not marked complete)"))
    add(left(115, "V16", "Approved in other case and spacing, not marked complete", "Plan Review", " APPROVED ")
        .expects(VERIFY, ["Open prerequisite"], other=names % "Plan Review"))
    # Both reviews never started: nobody needed them, so they hold nothing
    # (maintainer, December 26, 2026). One started, or only one there, still does.
    def pair(n, cid, title, plan, zoning):
        x = Case(n, cid, title)
        for name, (status, active, done) in (("Plan Review", plan), ("Zoning Review", zoning)):
            x.task(name, status, active, done)
        return x.issuance().detail().fee()
    blank = (None, "N", "N")
    add(pair(120, "Y01", "both reviews never started", blank, blank).expects())
    add(pair(121, "Y02", "both never started: one status empty, one of spaces", ("", "N", "N"), ("  ", "N", "N")).expects())
    add(pair(122, "Y03", "both never started, flags not reported", (None, None, None), (None, None, None)).expects())
    add(pair(123, "Y04", "one never started, the other left at Additional Info", ("Additional Info Required", "N", "N"), blank)
        .expects(VERIFY, ["Open prerequisite"],
                 other="Plan Review (not marked complete), Zoning Review (not marked complete)"))
    add(pair(124, "Y05", "one Not Required, the other never started", ("Not Required", "N", "N"), blank)
        .expects(VERIFY, ["Open prerequisite"], other=names % "Zoning Review"))
    add(pair(125, "Y06", "one complete without a status, the other never started", (None, "N", "Y"), blank)
        .expects(VERIFY, ["Open prerequisite"], other=names % "Zoning Review"))
    add(pair(126, "Y07", "one active without a status, the other never started", (None, "Y", "N"), blank)
        .expects(VERIFY, ["Open prerequisite"], other="Plan Review, Zoning Review (not marked complete)"))
    add(pair(127, "Y08", "both never started, another task open", blank, blank).task("Fire Review", None, "Y", "N")
        .expects(VERIFY, ["Open prerequisite"], other="Fire Review"))
    add(pair(128, "Y09", "both never started, balance due", blank, blank).detail(20).expects(BALANCE, ["Collect balance"]))
    add(pair(129, "Y10", "both never started, and a second run of one left in review", blank, blank)
        .task("Plan Review", "In Review", "N", "N", process=2)
        .expects(VERIFY, ["Open prerequisite"], other="Plan Review (not marked complete), Plan Review (not marked complete), "
                 "Zoning Review (not marked complete)"))
    # D-97 (maintainer, December 28, 2026): a trade permit linked to a building
    # permit that is not issued is never ready.
    def trade(n, cid, title, prefix="BLDNRH", category="New HVAC"):
        return base(n, cid, title, prefix=prefix, category=category)
    first, look = "Issue the building permit first", "Check building permit"
    def waits(x, number, extra=(), **kw):
        return x.expects(WAITS, list(extra) + ["Building permit BLDNRC-2099-%05d not issued" % number],
                         step=None if extra else first, **kw)
    done = ("Issued", "N", "Y")
    add(waits(trade(140, "B01", "HVAC permit, its building permit in review").linked(900), 900))
    add(waits(trade(141, "B02", "electrical permit, its building permit in review", "BLDNRE", "New Electrical").linked(901), 901))
    add(waits(trade(142, "B03", "plumbing permit, its building permit in review", "BLDNRP", "New Plumbing").linked(902), 902))
    add(trade(143, "B04", "the building permit is issued").linked(903, "Issued", done).expects())
    add(trade(144, "B05", "no linked permit").expects())
    add(waits(trade(145, "B06", "the link entered from the building permit's side").linked(904, child=False), 904))
    add(waits(trade(146, "B07", "the link entered twice").linked(905, again=True), 905))
    add(trade(147, "B08", "a link removed in Accela").linked(906, link="I").expects())
    add(trade(148, "B09", "the linked building permit's record is inactive").linked(907, rec="I").expects())
    add(trade(149, "B10", "linked to another trade permit only").linked(908, prefix="BLDNRE", category="New Electrical").expects())
    add(trade(150, "B11", "linked to an Early Start permit only").linked(909, prefix="BLDCES", category="Early Start").expects())
    add(trade(151, "B12", "linked to a zoning permit only").linked(910, prefix="ZONSGN", category="Sign", ptype="Zoning").expects())
    add(waits(trade(152, "B13", "one building permit issued, another not").linked(911, "Issued", done).linked(912), 912))
    add(trade(153, "B14", "two building permits, neither issued").linked(914, "In Process").linked(913)
        .expects(WAITS, ["Building permit BLDNRC-2099-00913 and BLDNRC-2099-00914 not issued"], step=first))
    add(trade(154, "B15", "its only building permit was withdrawn before issuance").linked(915, "Withdrawn")
        .expects(VERIFY, ["Building permit BLDNRC-2099-00915 closed out"], step=look))
    add(trade(155, "B16", "a withdrawn building permit replaced by an issued one").linked(916, "Withdrawn")
        .linked(917, "Issued", done).expects())
    add(waits(trade(156, "B17", "a void building permit replaced by one in review").linked(918, "Void").linked(919), 919))
    add(trade(157, "B18", "a building permit with no Permit Issuance task").linked(920, "Unknown Stage", None)
        .expects(VERIFY, ["Building permit BLDNRC-2099-00920 unclear"], step=look))
    add(trade(158, "B19", "a building permit whose Permit Issuance ended another way").linked(921, "Closed", ("Closed", "N", "Y"))
        .expects(VERIFY, ["Building permit BLDNRC-2099-00921 unclear"], step=look))
    add(trade(159, "B20", "issued, then expired").linked(922, "Expired", done).expects())
    add(waits(trade(160, "B21", "balance due and the building permit not issued").detail(75).linked(923), 923, ["Collect balance"]))
    add(trade(161, "B22", "a hold, and the building permit not issued").condition("Hold").linked(924)
        .expects(VERIFY, ["Hold or lock", "Building permit BLDNRC-2099-00924 not issued"]))
    add(trade(162, "B23", "in review and unclear building permits").linked(925).linked(926, "Unknown Stage", None)
        .expects(VERIFY, ["Building permit BLDNRC-2099-00925 not issued", "Building permit BLDNRC-2099-00926 unclear"]))
    add(base(163, "B24", "not a trade permit, linked to a building permit in review", category="New Construction").linked(927).expects())
    add(waits(trade(164, "B25", "a trade series without a category", category=None).linked(928), 928))
    add(waits(trade(165, "B26", "a trade category in another series", "BLDXXX", "Mechanical").linked(929), 929))
    add(waits(Case(166, "B27", "no review needed, but its building permit is in review", prefix="BLDNRH", category="HVAC")
              .issuance().detail().fee().linked(930), 930, basis="no_tasks"))
    add(waits(trade(167, "B28", "a commercial building permit", "BLDNCH").linked(931, status="", prefix="BLDNRC"), 931))
    add(waits(trade(168, "B29", "two Permit Issuance tasks").issuance(process=2).linked(932), 932, rows=2))
    # The building permit is itself at Permit Issuance: it is ready, the trade permit waits for it.
    add(base(169, "B30", "a building permit at Permit Issuance", prefix="BLDNRC", category="New Construction").expects())
    x = trade(170, "B31", "the trade permit of B30").linked(169)
    x.rows["B1PERMIT"].pop()
    x.rows["GPROCESS"].pop()
    x.rows["XAPP2REF"][0][4:7] = ["99ISS", "00000", "00169"]
    add(waits(x, 169))
    # Sign permits (D-106, 7.73): their issuance task is named Issuance. They
    # are in Sign/Letter, At Permit Issuance, never in Online Permits.
    def sign(n, cid, title, zoning=("Approved", "N", "Y"), name="Issuance", prefix="ZONSGN", ptype="Zoning", active="Y", done="N",
             status="In Process"):
        x = Case(n, cid, title, prefix=prefix, ptype=ptype, category="Sign", status=status)
        if zoning:
            x.task("Zoning Review", *zoning)
        return x.issuance(active, done, name=name).detail().fee()
    mine = ("sign",)
    add(sign(180, "G01", "a sign permit at Issuance, review approved and paid").expects(views=mine))
    add(sign(181, "G02", "a sign permit with a balance due").detail(25).expects(BALANCE, ["Collect balance"], views=mine))
    add(sign(182, "G03", "a sign permit with a fee not invoiced").fee("NEW", 40).expects(VERIFY, ["Uninvoiced fee"], views=mine))
    add(sign(183, "G04", "a sign permit with a hold").condition("Hold").expects(VERIFY, ["Hold or lock"], views=mine))
    add(sign(184, "G05", "its Zoning Review approved, not marked complete", ("Approved", "N", "N"))
        .expects(VERIFY, ["Open prerequisite"], views=mine, other="Zoning Review (not marked complete)"))
    add(sign(185, "G06", "its Issuance is done: no longer waiting", active="N", done="Y").expects(rows=0))
    add(sign(186, "G07", "a sign permit whose task is named Permit Issuance", name="Permit Issuance").expects(views=mine))
    add(sign(187, "G08", "no Zoning Review at all, no other queue lists it", None).expects(views=mine, basis="no_tasks"))
    add(sign(188, "G09", "Zoning Review Not Required, no other queue lists it", ("Not Required", "N", "Y"))
        .expects(views=mine, basis="not_required"))
    add(sign(189, "G10", "a Zoning Letter at Issuance", prefix="ZONZL").expects(views=mine))
    add(sign(190, "G11", "a building permit's task named only Issuance is not Permit Issuance", prefix="BLDRES", ptype="Building").expects(rows=0))
    add(base(191, "G12", "a building permit with another active task named Issuance").task("Issuance", "In Progress", "Y", "N")
        .expects(VERIFY, ["Open prerequisite"], other="Issuance"))
    add(sign(192, "G13", "Issuance and Permit Issuance both active").issuance(process=2).expects(rows=2, views=mine))
    # The record's own status (D-108, 7.75), from the city's lists of December 28.
    asked = "Additional info requested"
    for n, status in enumerate(("Closed", "Withdrawn", "Permit Expired", "Expired", " CLOSED ")):
        add(base(200 + n, "K%02d" % (n + 1), "the record is over: " + status.strip(), status=status).expects(rows=0))
    add(sign(205, "K06", "a sign permit closed in Accela, its Issuance task left active", status="Closed").expects(rows=0))
    for n, status in enumerate(("Reviews in Process", "Pending Payment", "Open", "Online Submittal", "ASSIGNED FOR REVIEW", "", None)):
        add(base(206 + n, "K%02d" % (n + 7), "a record on its way: %s" % (status or "no status"), status=status).expects())
    add(base(213, "K14", "the record says Issued, its issuance task is open", status="Issued").expects(VERIFY, ["Record status Issued"]))
    add(base(214, "K15", "the record says Rejected", status="Rejected").expects(VERIFY, ["Record status Rejected"]))
    add(sign(215, "K16", "the applicant was asked for something, nothing owed", status="Additional Info Requested")
        .expects(VERIFY, [asked], views=mine))
    add(sign(216, "K17", "asked for something, and a balance due", status="Additional Info Requested").detail(25)
        .expects(BALANCE, ["Collect balance", asked], views=mine))
    add(sign(217, "K18", "asked for something, a balance due and a hold", status="Additional Info Requested").detail(25).condition("Hold")
        .expects(VERIFY, ["Collect balance", "Hold or lock", asked], views=mine))
    add(base(218, "K19", "asked for something, and a credit balance", status="Additional Info Requested").detail(-5)
        .expects(VERIFY, ["Credit balance", asked]))
    # A building permit issued again is issued (D-126): its task is completed as Re-Issue Permit.
    add(trade(171, "B32", "the building permit was issued again").linked(935, "Issued", ("Re-Issue Permit", "N", "Y")).expects())
    add(waits(trade(172, "B33", "Re-Issue Permit set, not completed: not issued yet").linked(936, "In Process", ("Re-Issue Permit", "N", "N")), 936))
    # A licensed professional (D-125, December 30, 2026): a building permit is
    # issued to one, so without one it is not ready. Sign permits are not held.
    none = "No licensed professional"
    add(base(220, "P01", "no licensed professional, all else in order").nobody().expects(NOBODY, [none]))
    add(base(221, "P02", "its only professional was removed in Accela").professional("I").expects(NOBODY, [none]))
    add(base(222, "P03", "one removed, another added").professional("I").professional(again=True).expects())
    add(base(223, "P04", "a professional whose row status is not reported").professional(None).expects())
    add(base(224, "P05", "a professional listed without a name").professional(B1_BUS_NAME=None).expects())
    add(base(225, "P06", "two professionals").professional(again=True, B1_LICENSE_TYPE="Architect").expects())
    add(base(226, "P07", "no professional, and a balance due").nobody().detail(40).expects(NOBODY, ["Collect balance", none]))
    add(base(227, "P08", "no professional, and a hold").nobody().condition("Hold").expects(VERIFY, ["Hold or lock", none]))
    add(base(228, "P09", "no professional, and an open review").nobody().task("Fire Review", None, "Y", "N")
        .expects(VERIFY, ["Open prerequisite", none], other="Fire Review"))
    add(waits(trade(229, "P10", "a trade permit without one, its building permit in review").nobody().linked(933), 933, [none]))
    add(trade(230, "P11", "a trade permit without one, its building permit issued").nobody().linked(934, "Issued", done).expects(NOBODY, [none]))
    add(Case(231, "P12", "no review needed, and no professional").nobody().issuance().detail().fee().expects(NOBODY, [none], basis="no_tasks"))
    add(sign(232, "P13", "a sign permit without one is not held for it").nobody().expects(views=mine))
    add(sign(233, "P14", "a sign permit without one, balance due").nobody().detail(25).expects(BALANCE, ["Collect balance"], views=mine))
    add(base(234, "P15", "asked for something, a balance due and no professional", status="Additional Info Requested").nobody().detail(25)
        .expects(NOBODY, ["Collect balance", none, asked]))
    add(base(235, "P16", "only an applicant is named, no professional").nobody().contact().expects(NOBODY, [none]))
    x = base(236, "P17", "two issuance tasks, no professional").nobody().issuance(process=2)
    add(x.expects(NOBODY, [none], rows=2))
    # Two permits under one record number (an identity conflict): the query
    # keeps both by full key; the page holds the merged record.
    a = base(84, "U05", "one record number, first Accela key").expects(VERIFY, ["Record identity"])
    b = base(85, "U06", "one record number, second Accela key")
    b.alt = a.alt
    b.rows["B1PERMIT"][0][4] = a.alt
    add(a)
    add(b.expects(VERIFY, ["Record identity"]))
    return c


def sequence():
    """One permit through five refreshes: the decision after each."""
    steps = []

    def at(title, hold=None, balance=120, done=False, expect=None, pro=True):
        x = Case(90, "Q%d" % (len(steps) + 1), title).reviews().issuance("N" if done else "Y", "Y" if done else "N")
        x.detail(balance).fee()
        if hold:
            x.condition("Hold", hold)
        if not pro:
            x.nobody()
        x.expects(*expect) if expect else x.expects(rows=0)
        steps.append(x.data())

    at("balance due, no licensed professional", pro=False, expect=(NOBODY, ["Collect balance", "No licensed professional"]))
    at("paid, still none", balance=0, pro=False, expect=(NOBODY, ["No licensed professional"]))
    at("balance due", expect=(BALANCE, ["Collect balance"]))
    at("paid", balance=0, expect=(READY, []))
    at("a new hold", balance=0, hold="Applied", expect=(VERIFY, ["Hold or lock"]))
    at("the hold released", balance=0, hold="Met", expect=(READY, []))
    at("Permit Issuance completed", balance=0, hold="Met", done=True)
    return steps


load = dc.load


def answer_rows(cases, seed=0):
    db = connect()
    try:
        load(db, cases, seed)
        return sql_emulate.rows(db, rs.ISSUANCE_SQL, NOW)
    finally:
        db.close()


def answer_xml(rows):
    return dc.answer_xml(rows, "DashboardPermitIssuance", "Issuance",
                         "Synthetic issuance decision cases (tools/make_issuance_cases.py).")


def build():
    cases = [c.data() for c in hand_cases()]
    steps = sequence()
    for s in steps:
        s["answer"] = answer_xml(answer_rows([s]))
    note = ("Synthetic DV1 issuance decision cases (tools/make_issuance_cases.py). Expected results are "
            "written by hand from the documented rules.")
    return dc.dump(note, [("cases", cases), ("sequence", steps)]), answer_xml(answer_rows(cases))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="fail if the fixtures are out of date")
    args = ap.parse_args(argv)
    return dc.write_or_check(list(zip((CASES_PATH, ANSWER_PATH), build())), args.check,
                             "tools/make_issuance_cases.py")


if __name__ == "__main__":
    sys.exit(main())
