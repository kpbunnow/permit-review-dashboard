"""Issued Permits and inspections decision cases (DV3; development only).

Writes synthetic fixtures the decision audit reads:

  tests/fixtures/issued_cases.json          every case: the Accela table rows
                                            it puts in the database and what
                                            staff must see, written by hand
                                            from the documented rules
                                            (ISSUED_SQL, ISSUED_INSPECTIONS_SQL
                                            and INSPECTIONS_SQL comments in
                                            report_scripts.py, CONFIG.ISSUED in
                                            10-config.js, the queue rules in
                                            59a-issued.js' comments), never
                                            derived from the code under test:
                                            listed or not, the issued date,
                                            the Issued Permits views it is in,
                                            where its inspections stand, the
                                            latest completed inspection, the
                                            scheduled dates and, for some,
                                            the Full Details history in order
  tests/fixtures/issued_cases_answer.xml    the answer the real ISSUED_SQL
                                            returns for the cases
  tests/fixtures/issued_inspections_cases_answer.xml
                                            the answer ISSUED_INSPECTIONS_SQL
                                            returns for them
  tests/fixtures/inspections_cases_answers.json
                                            the one-permit answers
                                            INSPECTIONS_SQL returns, each
                                            scoped by the server as it serves
                                            /db/inspections.xml?record=...

The clock is fixed: Wednesday 18 March 2099, 9:00. The queues count
calendar days and calendar months back from it:
  90 days back 2098-12-18, 45 days back 2099-02-01, 30 days back 2099-02-16,
  21 months back 2097-06-18, 24 months 2097-03-18, 28 months 2096-11-18,
  the list window starts 7,305 days (240 months) back, 2079-03-18.

  python tools/make_issued_cases.py           rewrite the fixtures
  python tools/make_issued_cases.py --check   exit 1 if any is out of date

tests/test_issued_cases.py (SQL, probes, server) and
tests/js/issued-cases.test.js (reader, merge, queues, cards, history) read
them. Synthetic values only: 2099 record numbers, example.com.
"""

import argparse
import datetime
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import decision_cases as dc  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_emulate  # noqa: E402

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "issued_cases.json")
ANSWER_PATH = os.path.join(ROOT, "tests", "fixtures", "issued_cases_answer.xml")
SUMMARY_PATH = os.path.join(ROOT, "tests", "fixtures", "issued_inspections_cases_answer.xml")
HISTORY_PATH = os.path.join(ROOT, "tests", "fixtures", "inspections_cases_answers.json")
NOW = "2099-03-18 09:00:00"
TODAY = datetime.date(2099, 3, 18)
KEY = dc.KEY
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_APPL_STATUS_DATE, B1_PER_GROUP, "
                "B1_PER_TYPE, B1_PER_SUB_TYPE, B1_PER_CATEGORY",
    "GPROCESS": KEY + ", SD_PRO_DES, SD_APP_DES, G6_STAT_DD, SD_CHK_LV1, SD_CHK_LV2, SD_STP_NUM",
    "BPERMIT_DETAIL": KEY + ", BALANCE, B1_ASGN_STAFF, B1_CLOSED_DATE",
    "BWORKDES": KEY + ", B1_WORK_DESC",
    "G3STAFFS": "SERV_PROV_CODE, USER_NAME, GA_USER_ID, GA_FNAME, GA_LNAME, REC_STATUS",
    "G6ACTION": KEY + ", G6_ACT_NUM, G6_ACT_TYP, G6_ACT_DD, G6_COMPL_DD, G6_STATUS, INSP_RESULT_TYPE, "
                "REC_STATUS, GA_FNAME, GA_LNAME",
    "BACTIVITY_COMMENT": KEY + ", G6_ACT_NUM, COMMENT_TYPE, TEXT, CLOBTEXT, REC_STATUS",
}
NUMERIC = {"BALANCE", "SD_STP_NUM", "G6_ACT_NUM"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}
# Every view of the Issued Permits tab: the list and its six queues.
VIEWS = ["issued", "needinsp", "nextinsp", "failinsp", "expiring", "renewal", "expired"]
RESULT_COMMENT = "Inspection Result Comment"


def connect():
    return sql_emulate.connect(TABLES, NUMERIC)


def ago(days, time=""):
    """The date `days` calendar days before the clock (an input, not an
    expectation)."""
    d = (TODAY - datetime.timedelta(days=days)).isoformat()
    return d + (" " + time if time else "")


class Case(dc.Case):
    """One permit. issued: the Issued task's date (YYYY-MM-DD) or None."""

    def __init__(self, n, cid, title, issued, group="Permitting", rtype="Building", status="Issued", rec="A",
                 closed=None, agency=dc.AGENCY, staff=None, done="Y", task_status="Issued", id3=None, balance=0):
        super().__init__(COLUMNS, n, cid, title, "BLDRES-2099-%05d" % n, "99ISD", agency)
        if id3:
            self.ids = (agency, "99ISD", "00000", id3)
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_APPL_STATUS=status,
                 B1_APPL_STATUS_DATE=issued or "2099-01-04", B1_PER_GROUP=group, B1_PER_TYPE=rtype,
                 B1_PER_SUB_TYPE="Residential", B1_PER_CATEGORY="Alteration")
        self.add("BPERMIT_DETAIL", BALANCE=balance, B1_ASGN_STAFF=staff, B1_CLOSED_DATE=closed)
        self.add("BWORKDES", B1_WORK_DESC="Synthetic case " + cid)
        self.step = 0
        if issued:
            self.issue(issued, done, task_status)
        self.num = 0

    def issue(self, day, done="Y", status="Issued"):
        self.step += 1
        self.add("GPROCESS", SD_PRO_DES="Permit Issuance", SD_APP_DES=status, G6_STAT_DD=day, SD_CHK_LV1="N",
                 SD_CHK_LV2=done, SD_STP_NUM=self.step)
        return self

    def insp(self, num=None, typ="Framing", sched=None, done=None, status="Approved", result="APPROVED", rec="A",
             comment=None, clob=None, comment_type=RESULT_COMMENT, comment_rec="A"):
        """One G6ACTION row. done: the result (Inspection) date, or None while
        not resulted; result: INSP_RESULT_TYPE (None while not resulted)."""
        self.num = num if num is not None else self.num + 1
        self.add("G6ACTION", G6_ACT_NUM=self.num, G6_ACT_TYP=typ, G6_ACT_DD=sched or done, G6_COMPL_DD=done,
                 G6_STATUS=status, INSP_RESULT_TYPE=result, REC_STATUS=rec, GA_FNAME="Sam", GA_LNAME="Test")
        if comment is not None or clob is not None:
            self.add("BACTIVITY_COMMENT", G6_ACT_NUM=self.num, COMMENT_TYPE=comment_type, TEXT=comment,
                     CLOBTEXT=clob, REC_STATUS=comment_rec)
        return self

    def scheduled(self, day, typ="Final"):
        return self.insp(typ=typ, sched=day, done=None, status="Scheduled", result=None)

    def expects(self, views=(), issued=None, state="none", done=0, pending=0, nxt=None, last=None, staff=None,
                failed=None, history=None, comments=None, age=None, balance=None, upcoming="", latest="",
                undated=None, says=None, why=None, card=None):
        """By hand. views: every Issued Permits view it is in (empty: not
        listed). state: where its inspections stand (none, scheduled,
        completed). last: [id, type, result, date] of the latest completed
        inspection. failed: for Failed Inspection Needs Follow-Up, "recent"
        (31-90 days) or "long" (more than 90). history: the inspection numbers
        Full Details lists, newest first; comments: {id: text} there. age: the Issued Permits card
        ("month", "quarter", "year" or "older"), where a case gives it.
        balance: the balance the row names, or None.
        nxt: the earliest scheduled date, past or not. upcoming: the earliest
        from today on, latest: the last one, undated: how many have no date
        (each given where it is not simply nxt's own, TRIAL-34-P). says: the
        row's words for what is scheduled. why: the reason the row gives in
        Failed Inspection Needs Follow-Up. card: where the permit counts in the
        other queues when that is not its state (D-67): none or completed
        when everything marked Scheduled is past."""
        views = list(views)
        listed = bool(views)
        if listed and "issued" not in views:
            views = ["issued"] + views
        self.expect = {"listed": listed, "views": views if listed else [], "issued": issued if listed else None,
                       "state": state if listed else None, "done": done, "pending": pending, "next": nxt,
                       "last": last, "staff": staff, "failed": failed, "history": history,
                       "comments": comments or {}}
        self.expect["upcoming"] = nxt if upcoming == "" else upcoming
        self.expect["latest"] = nxt if latest == "" else latest
        self.expect["undated"] = undated if undated is not None else (1 if pending and not nxt else 0)
        if says:
            self.expect["says"] = says
        if why:
            self.expect["why"] = why
        if card:
            self.expect["card"] = card
        if age:
            self.expect["age"] = age
        if balance:
            self.expect["balance"] = balance
        return self


def hand_cases():
    c = []
    add = c.append
    A = "APPROVED"
    # --- Who the list holds (ISSUED_SQL): issued in the 7,305 days to today,
    # not closed, Building or Zoning, not void, the task completed as Issued.
    add(Case(1, "L01", "issued today, no inspections", ago(0)).expects(["issued"], ago(0)))
    add(Case(2, "L02", "issued today with a time of day", ago(0, "08:15:00"))
        .expects(["issued"], ago(0)))
    add(Case(3, "L03", "first day of the window, 240 months back: Expired Close Permit", "2079-03-18")
        .insp(done=ago(10)).expects(["expired"], "2079-03-18", "completed", 1, last=[1, "Framing", "Approved", ago(10)]))
    add(Case(4, "L04", "the day before the window", "2079-03-17").expects())
    add(Case(5, "L05", "issued tomorrow (a future-dated task)", "2099-03-19").expects())
    add(Case(6, "L06", "closed (finaled)", ago(5), closed=ago(1)).expects())
    add(Case(7, "L07", "void record status", ago(5), status="VOID").expects())
    add(Case(8, "L08", "Issued task not completed", ago(5), done="N").expects())
    add(Case(9, "L09", "Permit Issuance completed as something else", ago(5), task_status="Approved").expects())
    add(Case(10, "L10", "a Planning record", ago(5), group="Planning").expects())
    add(Case(11, "L11", "a Zoning permit", ago(5), rtype="Zoning").expects(["issued"], ago(5)))
    add(Case(12, "L12", "another agency", ago(5), agency="OTHERTOWN").expects())
    add(Case(13, "L13", "inactive record", ago(5), rec="I").expects())
    add(Case(14, "L14", "never issued", None).expects())
    add(Case(15, "L15", "re-issued: the first issue is before the window, the latest wins", "2079-01-05")
        .issue(ago(20)).expects(["issued"], ago(20)))
    add(Case(16, "L16", "re-issued inside the window: the latest date wins (so not About To Expire)",
             "2097-05-01").issue(ago(20)).expects(["issued"], ago(20)))
    add(Case(17, "L17", "record status moved on (Finaled) but not closed", ago(5), status="Finaled")
        .expects(["issued"], ago(5)))
    add(Case(18, "L18", "assigned staff by user name", ago(5), staff="PEXAMPLE").expects(["issued"], ago(5),
                                                                                        staff="Pat Example"))
    add(Case(19, "L19", "assigned staff with no staff record: the id is shown", ago(5), staff="NOSUCH")
        .expects(["issued"], ago(5), staff="NOSUCH"))
    add(Case(20, "L20", "assigned staff by staff id, user name preferred", ago(5), staff="LPLACE")
        .expects(["issued"], ago(5), staff="Lee Placeholder"))

    # 7.86 (D-124): closed is a closed date or the record status Closed.
    add(Case(211, "C21", "status Closed without a closed date, never inspected", ago(6000), status="Closed").expects())
    add(Case(212, "C22", "status Closed without a closed date, in capitals with spaces, once inspected", ago(200),
             status=" CLOSED ").insp(done=ago(100)).expects())
    add(Case(213, "C23", "withdrawn without a closed date: over (8.04, D-141)", ago(5), status="Withdrawn").expects())
    add(Case(217, "C27", "revoked without a closed date, in other case with spaces, once inspected", ago(200), status=" revoked ")
        .insp(done=ago(100)).expects())
    add(Case(218, "C28", "expired without a closed date: stays, to be renewed or closed", ago(5), status="Expired")
        .expects(["issued"], ago(5)))
    add(Case(214, "C24", "no record status and no closed date", ago(5), status=None).expects(["issued"], ago(5)))

    # 7.87 (D-126): a permit issued again has its one Permit Issuance task completed as Re-Issue Permit.
    add(Case(215, "C25", "issued again: the task says Re-Issue Permit", ago(20), task_status="Re-Issue Permit").expects(["issued"], ago(20)))
    add(Case(216, "C26", "Re-Issue Permit set, not completed", ago(20), task_status="Re-Issue Permit", done="N").expects())

    # --- Needs Inspection: issued more than 90 days ago, nothing completed.
    add(Case(21, "Q01", "issued exactly 90 days ago, no inspections", ago(90)).expects(["issued"], ago(90)))
    add(Case(22, "Q02", "issued 91 days ago, no inspections", ago(91)).expects(["needinsp"], ago(91)))
    add(Case(23, "Q03", "issued 120 days ago, one scheduled", ago(120)).scheduled("2099-03-25")
        .expects(["needinsp"], ago(120), "scheduled", 0, 1, "2099-03-25"))
    add(Case(24, "Q04", "issued 120 days ago, one cancelled (no result): counts nowhere", ago(120))
        .insp(sched=ago(60), done=None, status="Cancelled", result=None)
        .expects(["needinsp"], ago(120)))
    add(Case(25, "Q05", "issued 120 days ago, one rescheduled with a result type: not completed", ago(120))
        .insp(done=ago(60), status="Rescheduled", result=A).expects(["needinsp"], ago(120)))
    add(Case(26, "Q06", "issued 120 days ago, a failed inspection on an inactive row", ago(120))
        .insp(done=ago(60), status="Failed", result="DENIED", rec="I").expects(["needinsp"], ago(120)))

    # --- Needs Next Inspection: the last completed one more than 45 days ago.
    add(Case(27, "Q07", "approved exactly 45 days ago", ago(200)).insp(done=ago(45))
        .expects(["issued"], ago(200), "completed", 1, last=[1, "Framing", "Approved", ago(45)]))
    add(Case(28, "Q08", "approved 46 days ago", ago(200)).insp(done=ago(46))
        .expects(["nextinsp"], ago(200), "completed", 1, last=[1, "Framing", "Approved", ago(46)]))
    add(Case(29, "Q09", "approved 60 days ago, next one scheduled: still listed", ago(200)).insp(done=ago(60))
        .scheduled("2099-03-20").expects(["nextinsp"], ago(200), "scheduled", 1, 1, "2099-03-20",
                                         [1, "Framing", "Approved", ago(60)]))
    add(Case(30, "Q10", "two scheduled: the next date is the earlier", ago(200)).insp(done=ago(60))
        .scheduled("2099-03-25").scheduled("2099-03-20")
        .expects(["nextinsp"], ago(200), "scheduled", 1, 2, "2099-03-20", [1, "Framing", "Approved", ago(60)],
                 latest="2099-03-25"))

    # --- Failed Inspection Needs Follow-Up: the last one failed more than 30
    # days ago and nothing is scheduled.
    add(Case(31, "Q11", "failed exactly 30 days ago", ago(200)).insp(done=ago(30), status="Failed", result="DENIED")
        .expects(["issued"], ago(200), "completed", 1, last=[1, "Framing", "Failed", ago(30)]))
    add(Case(32, "Q12", "failed 31 days ago", ago(200)).insp(done=ago(31), status="Failed", result="DENIED")
        .expects(["failinsp"], ago(200), "completed", 1, last=[1, "Framing", "Failed", ago(31)], failed="recent"))
    add(Case(33, "Q13", "failed 31 days ago, a new one scheduled", ago(200))
        .insp(done=ago(31), status="Failed", result="DENIED").scheduled("2099-03-23")
        .expects(["issued"], ago(200), "scheduled", 1, 1, "2099-03-23", [1, "Framing", "Failed", ago(31)]))
    add(Case(34, "Q14", "failed then approved: the approval is the last", ago(200))
        .insp(done=ago(100), status="Failed", result="DENIED").insp(done=ago(50))
        .expects(["nextinsp"], ago(200), "completed", 2, last=[2, "Framing", "Approved", ago(50)]))
    add(Case(35, "Q15", "approved then failed 91 days ago: both queues", ago(200))
        .insp(done=ago(100)).insp(done=ago(91), status="Failed", result="DENIED")
        .expects(["nextinsp", "failinsp"], ago(200), "completed", 2, last=[2, "Framing", "Failed", ago(91)],
                 failed="long"))
    add(Case(36, "Q16", "result text in other case", ago(200)).insp(done=ago(40), status="FAILED", result="DENIED")
        .expects(["failinsp"], ago(200), "completed", 1, last=[1, "Framing", "FAILED", ago(40)], failed="recent"))
    add(Case(37, "Q17", "Not Ready counts as failed (December 24, 2026), under its own name", ago(200))
        .insp(done=ago(40), status="Not Ready", result="DENIED")
        .expects(["failinsp"], ago(200), "completed", 1, last=[1, "Framing", "Not Ready", ago(40)], failed="recent",
                 why="Not Ready 40 days ago \u00b7 No inspection scheduled since"))
    add(Case(38, "Q18", "same day: inspection 10 approved after 9 failed (numbers, not text)", ago(200))
        .insp(num=9, done=ago(40), status="Failed", result="DENIED").insp(num=10, typ="Final", done=ago(40))
        .expects(["issued"], ago(200), "completed", 2, last=[10, "Final", "Approved", ago(40)], history=[10, 9]))
    add(Case(39, "Q19", "same day: inspection 10 failed after 9 approved", ago(200))
        .insp(num=9, done=ago(40)).insp(num=10, typ="Final", done=ago(40), status="Failed", result="DENIED")
        .expects(["failinsp"], ago(200), "completed", 2, last=[10, "Final", "Failed", ago(40)], failed="recent",
                 history=[10, 9]))
    add(Case(40, "Q20", "same day with times: the later time wins over the higher number", ago(200))
        .insp(num=12, done=ago(40, "08:00:00"), status="Failed", result="DENIED")
        .insp(num=11, typ="Final", done=ago(40, "15:30:00"))
        .expects(["issued"], ago(200), "completed", 2, last=[11, "Final", "Approved", ago(40, "15:30:00")],
                 history=[11, 12]))

    # --- Linked trades, the same address and another agency: a parent reads
    # only its own inspections (the full key).
    trade = Case(41, "Q21", "a linked trade permit (not issued) has an approved inspection", None, id3="00041")
    trade.insp(done=ago(5))
    add(trade.expects())
    add(Case(42, "Q22", "its parent: issued 120 days ago, nothing of its own", ago(120)).expects(["needinsp"], ago(120)))
    add(Case(43, "Q23", "same street address, one permit inspected", ago(120)).insp(done=ago(10))
        .expects(["issued"], ago(120), "completed", 1, last=[1, "Framing", "Approved", ago(10)]))
    add(Case(44, "Q24", "same street address, the other not", ago(120)).expects(["needinsp"], ago(120)))
    stray = Case(45, "Q25", "another agency's inspection on the same record ids", None, agency="OTHERTOWN",
                 id3="00046")
    stray.insp(done=ago(5))
    add(stray.expects())
    add(Case(46, "Q26", "the permit those ids belong to here: nothing completed", ago(120))
        .expects(["needinsp"], ago(120)))

    # --- About To Expire (21-24 months back, both ends), Need Renewal Or
    # Final Inspection (more than 24, up to 28), Expired Close Permit (more
    # than 28, no upper end). Each has a recent approval so only its month queue
    # applies.
    for n, cid, day, views, title in (
            (47, "M01", "2097-06-19", [], "one day short of 21 months"),
            (48, "M02", "2097-06-18", ["expiring"], "exactly 21 months"),
            (49, "M03", "2097-03-18", ["expiring"], "exactly 24 months"),
            (50, "M04", "2097-03-17", ["renewal"], "a day past 24 months"),
            (51, "M05", "2096-11-18", ["renewal"], "exactly 28 months"),
            (52, "M06", "2096-11-17", ["expired"], "a day past 28 months"),
            (53, "M07", "2096-03-18", ["expired"], "exactly 36 months")):
        add(Case(n, cid, title, day).insp(done=ago(10))
            .expects(views or ["issued"], day, "completed", 1, last=[1, "Framing", "Approved", ago(10)]))
    add(Case(57, "M09", "past 24 months, never inspected: renewal and Needs Inspection", "2097-01-10")
        .expects(["renewal", "needinsp"], "2097-01-10"))
    add(Case(58, "M10", "past 28 months, only a scheduled inspection", "2096-06-01").scheduled("2099-03-19")
        .expects(["expired", "needinsp"], "2096-06-01", "scheduled", 0, 1, "2099-03-19"))
    add(Case(54, "M08", "21 months, never inspected: About To Expire and Needs Inspection", "2097-05-01")
        .expects(["expiring", "needinsp"], "2097-05-01"))

    # --- The history in Full Details (INSPECTIONS_SQL) and the summary's
    # latest inspection: the same inspection, of the same parent.
    h = Case(55, "H01", "a full history: order, exclusions and comments", ago(300))
    h.insp(num=101, typ="Footing", done=ago(250), comment="Footing ok.")
    h.insp(num=102, typ="Framing", done=ago(200), status="Failed", result="DENIED", comment="",
           clob="Long result comment kept in the large text column.")
    h.insp(num=103, typ="Framing", done=ago(150), comment="Request text only.", comment_type="Inspection Request Comment")
    h.insp(num=104, typ="Insulation", done=ago(100), comment="Withdrawn comment.", comment_rec="I")
    h.insp(num=105, typ="Final", sched=ago(80), done=None, status="Cancelled", result=None)
    h.insp(num=106, typ="Final", done=ago(70), status="Rescheduled", result=A)
    h.insp(num=107, typ="Final", done=ago(60), rec="I")
    h.insp(num=108, typ="Final", done=ago(50), status="Partial Approval", result=A, comment="Partial: see notes.")
    h.scheduled("2099-03-30")
    add(h.expects(["nextinsp"], ago(300), "scheduled", 5, 1, "2099-03-30",
                  [108, "Final", "Partial Approval", ago(50)], history=[108, 104, 103, 102, 101],
                  comments={"108": "Partial: see notes.", "102": "Long result comment kept in the large text column.",
                            "101": "Footing ok."}))
    h2 = Case(56, "H02", "an undated result is listed last", ago(300))
    h2.insp(num=201, done=ago(100)).insp(num=202, done=None, status="Approved", result=A, sched=ago(90))
    add(h2.expects(["nextinsp"], ago(300), "completed", 2, last=[201, "Framing", "Approved", ago(100)],
                   history=[201, 202]))
    h3 = Case(59, "H03", "within one millisecond the later approval wins over a higher number", ago(300))
    h3.insp(num=302, done=ago(60, "10:00:00.2341000"), status="Failed", result="DENIED", comment="Earlier failure.")
    h3.insp(num=301, done=ago(60, "10:00:00.2342000"), typ="Final", comment="Later approval.")
    add(h3.expects(["nextinsp"], ago(300), "completed", 2,
                   last=[301, "Final", "Approved", ago(60, "10:00:00.2342000")],
                   history=[301, 302], comments={"301": "Later approval.", "302": "Earlier failure."}))
    return c + survey_cases()


def survey_cases():
    """Rules the first cases left out (the decision coverage survey)."""
    c = []
    add = c.append
    A = "APPROVED"
    # --- The list and its age cards: 30, 90 and 365 calendar days, each the
    # last day of its card.
    add(Case(60, "L21", "record status spelled VOIDED", ago(5), status="VOIDED").expects())
    add(Case(61, "L22", "no record status", ago(5), status=None).expects(["issued"], ago(5), age="month"))
    add(Case(62, "L23", "two staff records for one user name: the active one is shown", ago(5), staff="TWICE")
        .expects(["issued"], ago(5), staff="Alex Sample"))
    for n, cid, days, card in ((63, "A01", 30, "month"), (64, "A02", 31, "quarter"), (65, "A03", 90, "quarter"),
                               (66, "A04", 91, "year"), (67, "A05", 365, "year"), (68, "A06", 366, "older")):
        add(Case(n, cid, "issued %d days ago, inspected 10 days ago" % days, ago(days)).insp(done=ago(10))
            .expects(["issued"], ago(days), "completed", 1, last=[1, "Framing", "Approved", ago(10)], age=card))
    # --- A balance left on an issued permit is named on its row; a credit,
    # zero or missing balance is not.
    add(Case(69, "B01", "balance due", ago(5), balance=1234.5).expects(["issued"], ago(5), balance="$1,234.50"))
    add(Case(70, "B02", "credit balance", ago(5), balance=-25).expects(["issued"], ago(5)))
    add(Case(71, "B03", "no balance reported", ago(5), balance=None).expects(["issued"], ago(5)))
    # --- The inspection queues.
    add(Case(72, "Q27", "failed 31 days ago, the new one was cancelled: nothing is scheduled", ago(200))
        .insp(done=ago(31), status="Failed", result="DENIED")
        .insp(sched=ago(5), done=None, status="Cancelled", result=None)
        .expects(["failinsp"], ago(200), "completed", 1, last=[1, "Framing", "Failed", ago(31)], failed="recent"))
    add(Case(73, "Q28", "failed exactly 90 days ago: still the 31 to 90 day card", ago(200))
        .insp(done=ago(90), status="Failed", result="DENIED")
        .expects(["nextinsp", "failinsp"], ago(200), "completed", 1, last=[1, "Framing", "Failed", ago(90)],
                 failed="recent"))
    add(Case(74, "Q29", "scheduled with no date reported: scheduled, without a date", ago(120)).scheduled(None)
        .expects(["needinsp"], ago(120), "scheduled", 0, 1))
    add(Case(75, "Q30", "failed, then a later partial approval: the approval is the last", ago(200))
        .insp(done=ago(60), status="Failed", result="DENIED").insp(done=ago(40), status="Partial Approval", result=A)
        .expects(["issued"], ago(200), "completed", 2, last=[2, "Framing", "Partial Approval", ago(40)]))
    # --- What counts as failed (December 24, 2026): Failed, Not Ready, No
    # Access and Not Approved by name; never another denied result, a cancelled or a rescheduled one.
    def denied(n, cid, title, status, views, failed=None, days=31, why=None, result="DENIED"):
        x = Case(n, cid, title, ago(200)).insp(done=ago(days), status=status, result=result)
        return x.expects(views, ago(200), "completed", 1, last=[1, "Framing", status, ago(days)], failed=failed, why=why)
    add(denied(190, "R01", "No Access 31 days ago", "No Access", ["failinsp"], "recent",
               why="No Access 31 days ago \u00b7 No inspection scheduled since"))
    add(denied(191, "R02", "No Access exactly 30 days ago", "No Access", ["issued"], days=30))
    add(denied(192, "R03", "NOT READY in capitals, 91 days ago: also Needs Next Inspection", "NOT READY", ["nextinsp", "failinsp"], "long", days=91,
               why="Not Ready 91 days ago \u00b7 No inspection scheduled since"))
    add(denied(193, "R04", "Not Approved 31 days ago: failed, whatever word it holds", "Not Approved", ["failinsp"], "recent",
               why="Not Approved 31 days ago \u00b7 No inspection scheduled since"))
    add(denied(194, "R05", "Permit Expired is denied, but not one of the four", "Permit Expired", ["issued"]))
    add(Case(195, "R06", "No Access, and a new one scheduled", ago(200)).insp(done=ago(31), status="No Access", result="DENIED")
        .scheduled("2099-03-25").expects(["issued"], ago(200), "scheduled", 1, 1, "2099-03-25", last=[1, "Framing", "No Access", ago(31)]))
    add(denied(197, "R08", "Approved 31 days ago is no failure", "Approved", ["issued"], result=A))
    add(Case(198, "R09", "Not Approved with no date", ago(200)).insp(sched=ago(60), done=None, status="Not Approved", result="DENIED")
        .expects(["failinsp"], ago(200), "completed", 1, last=[1, "Framing", "Not Approved", None], failed="undated",
                 why="Not Approved, date not reported \u00b7 Nothing scheduled"))
    add(Case(196, "R07", "approved, then a cancelled and a rescheduled one: neither is a result", ago(200)).insp(done=ago(31))
        .insp(sched=ago(20), done=None, status="Cancelled", result=None).insp(done=ago(10), status="Rescheduled", result="DENIED")
        .expects(["issued"], ago(200), "completed", 1, last=[1, "Framing", "Approved", ago(31)]))
    # --- Queues that overlap: a month queue and an inspection queue.
    add(Case(76, "M11", "exactly 24 months, last inspected 46 days ago: About To Expire and Needs Next Inspection",
             "2097-03-18").insp(done=ago(46))
        .expects(["expiring", "nextinsp"], "2097-03-18", "completed", 1, last=[1, "Framing", "Approved", ago(46)]))
    add(Case(77, "M12", "past 28 months, failed 31 days ago: Expired Close Permit and Failed Inspection", "2096-11-17")
        .insp(done=ago(31), status="Failed", result="DENIED")
        .expects(["expired", "failinsp"], "2096-11-17", "completed", 1, last=[1, "Framing", "Failed", ago(31)],
                 failed="recent"))
    # --- A result comment whose own status is blank is still shown.
    h = Case(78, "H04", "a result comment with no record status", ago(300))
    h.insp(num=401, done=ago(60), comment="Comment with no status.", comment_rec=None)
    add(h.expects(["nextinsp"], ago(300), "completed", 1, last=[401, "Framing", "Approved", ago(60)], history=[401],
                  comments={"401": "Comment with no status."}))
    return c + schedule_cases() + undated_cases()


# TRIAL-34-P (D-21, the maintainer, December 21, 2026): an old inspection
# still marked Scheduled does not keep a failed permit off the follow-up list;
# only one scheduled for today or later counts, or one with no date. Today is
# the city's date, 2099-03-18. Each line, by hand from that rule:
#   id, what is marked Scheduled, the dates, cancelled dates, does it count,
#   earliest, from today on, last, how many undated, the row's words.
SCHEDULES = (
    ("A", "yesterday", ["2099-03-17"], [], False,
     "2099-03-17", None, "2099-03-17", 0, "Scheduled 03/17/2099, no result"),
    ("B", "today", ["2099-03-18"], [], True,
     "2099-03-18", "2099-03-18", "2099-03-18", 0, "Next scheduled 03/18/2099"),
    ("C", "today at 8:00, an hour ago", ["2099-03-18 08:00:00"], [], True,
     "2099-03-18", "2099-03-18", "2099-03-18", 0, "Next scheduled 03/18/2099"),
    ("D", "tomorrow", ["2099-03-19"], [], True,
     "2099-03-19", "2099-03-19", "2099-03-19", 0, "Next scheduled 03/19/2099"),
    ("E", "no date", [None], [], True, None, None, None, 1, "Scheduled, no date reported"),
    ("F", "a past one and a later one", ["2099-03-02", "2099-03-25"], [], True,
     "2099-03-02", "2099-03-25", "2099-03-25", 0,
     "Next scheduled 03/25/2099 \u00b7 Scheduled 03/02/2099, no result"),
    ("G", "a past one and two later ones: the next is the earlier", ["2099-03-27", "2099-03-02", "2099-03-20"], [],
     True, "2099-03-02", "2099-03-20", "2099-03-27", 0,
     "Next scheduled 03/20/2099 \u00b7 Scheduled 03/02/2099, no result"),
    ("H", "a past one and one for today", ["2099-03-17", "2099-03-18"], [], True,
     "2099-03-17", "2099-03-18", "2099-03-18", 0,
     "Next scheduled 03/18/2099 \u00b7 Scheduled 03/17/2099, no result"),
    ("I", "a past one and one with no date", ["2099-03-02", None], [], True,
     "2099-03-02", None, "2099-03-02", 1,
     "Scheduled, no date reported \u00b7 Scheduled 03/02/2099, no result"),
    ("J", "three past ones", ["2099-03-10", "2099-03-02", "2099-03-17 23:59:00"], [], False,
     "2099-03-02", None, "2099-03-17", 0, "Scheduled 03/02/2099, no result"),
    ("K", "only cancelled ones, past, later and undated", [], ["2099-03-02", "2099-03-25", None], False,
     None, None, None, 0, "Nothing scheduled"),
    ("L", "a past one, the later one cancelled", ["2099-03-02"], ["2099-03-25"], False,
     "2099-03-02", None, "2099-03-02", 0, "Scheduled 03/02/2099, no result"),
    ("M", "the past one cancelled, a later one", ["2099-03-25"], ["2099-03-02"], True,
     "2099-03-25", "2099-03-25", "2099-03-25", 0, "Next scheduled 03/25/2099"),
)


def schedule_cases():
    """Every schedule above after a failed, a passed and no last inspection.
    Only the failed ones' follow-up queue depends on the schedule: a permit
    passed 60 days ago needs its next inspection, and one never inspected 120
    days after issue needs one, whatever is scheduled (the staff definitions)."""
    out = []
    for i, (key, what, dates, cancelled, counts, first, upcoming, latest, undated, says) in enumerate(SCHEDULES):
        for j, last in enumerate(("failed", "passed", "absent")):
            case = Case(100 + 3 * i + j, "S" + key + str(j + 1), "last %s, scheduled: %s" % (last, what),
                        ago(120 if last == "absent" else 200))
            if last == "failed":
                case.insp(done=ago(40), status="Failed", result="DENIED")
            elif last == "passed":
                case.insp(done=ago(60))
            for day in dates:
                case.scheduled(day)
            for day in cancelled:
                case.insp(typ="Final", sched=day, done=None, status="Cancelled", result=None)
            follow = last == "failed" and not counts
            out.append(case.expects(
                {"failed": ["failinsp"] if follow else ["issued"], "passed": ["nextinsp"], "absent": ["needinsp"]}[last],
                ago(120 if last == "absent" else 200),
                "scheduled" if dates else "none" if last == "absent" else "completed",
                0 if last == "absent" else 1, len(dates), first,
                {"failed": [1, "Framing", "Failed", ago(40)], "passed": [1, "Framing", "Approved", ago(60)],
                 "absent": None}[last],
                failed="recent" if follow else None, upcoming=upcoming, latest=latest, undated=undated, says=says,
                card=None if counts or not dates else "none" if last == "absent" else "completed",
                why=None if not follow else "Failed 40 days ago \u00b7 No upcoming inspection" if dates
                else "Failed 40 days ago \u00b7 No inspection scheduled since"))
    # D-67 on the month queues' cards: a past one does not count as scheduled.
    past, both = "Scheduled 03/02/2099, no result", "Next scheduled 03/25/2099 \u00b7 Scheduled 03/02/2099, no result"
    n = 140
    for view, issued in (("expiring", "2097-05-01"), ("renewal", "2097-01-10"), ("expired", "2096-06-01")):
        for inspected in (True, False):
            for later in (False, True):
                case = Case(n, "C%d" % (n - 139), "%s, %s, scheduled: %s" % (
                    view, "inspected 10 days ago" if inspected else "never inspected",
                    "a past one and a later one" if later else "only a past one"), issued)
                if inspected:
                    case.insp(done=ago(10))
                case.scheduled("2099-03-02")
                if later:
                    case.scheduled("2099-03-25")
                out.append(case.expects(
                    [view] if inspected else [view, "needinsp"], issued, "scheduled", int(inspected), 1 + later,
                    "2099-03-02", [1, "Framing", "Approved", ago(10)] if inspected else None,
                    upcoming="2099-03-25" if later else None, latest="2099-03-25" if later else "2099-03-02",
                    says=both if later else past,
                    card=None if later else "completed" if inspected else "none"))
                n += 1
    return out


def undated_cases():
    """D-22 (the maintainer): a permit whose completed inspections have no date
    is listed, with "Date not reported": in Failed Inspection Needs Follow-Up
    when the latest one failed and nothing is scheduled (D-21: for today or
    later, or with no date), otherwise in Needs Next Inspection. Never both,
    and never a count of days. Among undated ones the latest is the highest
    number, as in Full Details. A dated one still decides."""
    out = []
    A = "APPROVED"
    failed, passed = ("Failed", "DENIED"), ("Approved", A)
    nothing, past = "Failed, date not reported \u00b7 Nothing scheduled", "Failed, date not reported \u00b7 No upcoming inspection"
    rows = (
        # id, title, issued, undated results in order, scheduled dates, the
        # queues, the state, the follow-up reason, the card when not the state
        ("U1", "one failure with no date, nothing scheduled", ago(200), [failed], [], ["failinsp"], nothing, None),
        ("U2", "one failure with no date, only a past one scheduled", ago(200), [failed], ["2099-03-17"], ["failinsp"], past, "completed"),
        ("U3", "one failure with no date, one scheduled today", ago(200), [failed], ["2099-03-18"], ["nextinsp"], None, None),
        ("U4", "one failure with no date, one scheduled with no date", ago(200), [failed], [None], ["nextinsp"], None, None),
        ("U5", "one approval with no date, nothing scheduled", ago(200), [passed], [], ["nextinsp"], None, None),
        ("U6", "one approval with no date, one scheduled later", ago(200), [passed], ["2099-03-25"], ["nextinsp"], None, None),
        ("U7", "one approval with no date, only a past one scheduled", ago(200), [passed], ["2099-03-17"], ["nextinsp"], None, "completed"),
        ("U8", "Not Ready with no date: a failure too", ago(200), [("Not Ready", "DENIED")], [], ["failinsp"],
         "Not Ready, date not reported \u00b7 Nothing scheduled", None),
        ("U9", "an approval then a failure, both with no date: the higher number is the latest", ago(200), [passed, failed], [], ["failinsp"], nothing, None),
        ("U10", "a failure then an approval, both with no date", ago(200), [failed, passed], [], ["nextinsp"], None, None),
        ("U11", "issued 5 days ago, one approval with no date", ago(5), [passed], [], ["nextinsp"], None, None),
        ("U12", "21 months, one failure with no date: also About To Expire", "2097-05-01", [failed], [], ["failinsp", "expiring"], nothing, None),
    )
    for i, (cid, title, issued, results, dates, views, why, card) in enumerate(rows):
        case = Case(160 + i, cid, title, issued)
        for status, result in results:
            case.insp(sched=ago(60), done=None, status=status, result=result)
        for day in dates:
            case.scheduled(day)
        first = dates[0] if dates else None
        says = None if first != "2099-03-17" else "Scheduled 03/17/2099, no result"
        out.append(case.expects(views, issued, "scheduled" if dates else "completed", len(results), len(dates), first,
                                [len(results), "Framing", results[-1][0], None],
                                upcoming=None if says else first, says=says, why=why, card=card,
                                failed="undated" if "failinsp" in views else None,
                                history=list(range(len(results), 0, -1))))
    # A dated result beside an undated one decides, as before.
    both = Case(172, "U13", "failed 31 days ago, and an approval with no date", ago(200))
    both.insp(done=ago(31), status="Failed", result="DENIED").insp(sched=ago(60), done=None, status="Approved", result=A)
    out.append(both.expects(["failinsp"], ago(200), "completed", 2, last=[1, "Framing", "Failed", ago(31)],
                            failed="recent", history=[1, 2]))
    return out


STAFF = [("MADISON", "TWICE", "U5", "Old", "Record", "I"),
         ("MADISON", "TWICE", "U6", "Alex", "Sample", "A"),
         ("MADISON", "PEXAMPLE", "U1", "Pat", "Example", "A"),
         ("MADISON", "OTHER", "LPLACE", "Wrong", "Match", "A"),
         ("MADISON", "LPLACE", "U3", "Lee", "Placeholder", "A"),
         ("OTHERTOWN", "NOSUCH", "U4", "Not", "Here", "A")]


def load(db, cases, seed=0):
    dc.load(db, cases, seed)
    for row in STAFF:
        sql_emulate.insert(db, "G3STAFFS", list(row))


def _run(cases, sql, seed=0, params=(), now=NOW):
    db = connect()
    try:
        load(db, cases, seed)
        return sql_emulate.rows(db, sql, now, params)
    finally:
        db.close()


def answer_rows(cases, seed=0):
    return _run(cases, rs.ISSUED_SQL, seed)


def summary_rows(cases, seed=0, now=NOW):
    return _run(cases, rs.ISSUED_INSPECTIONS_SQL, seed, now=now)


def history_rows(cases, record, seed=0):
    return _run(cases, rs.INSPECTIONS_SQL, seed, (record,))


def answer_xml(rows):
    return dc.answer_xml(rows, "DashboardIssuedPermits", "Issued",
                         "DV3 issued-permit cases: the answer ISSUED_SQL returns (tools/make_issued_cases.py).",
                         ("IssuedDate", "StatusDate"))


def summary_xml(rows):
    return dc.answer_xml(rows, "DashboardIssuedInspections", "Inspections",
                         "DV3 issued-permit cases: the answer ISSUED_INSPECTIONS_SQL returns "
                         "(tools/make_issued_cases.py).", ("NextInspectionDate", "UpcomingInspectionDate",
                                                           "LatestScheduledDate", "LastInspectionDate"))


def history_xml(rows, record):
    """One permit's INSPECTIONS_SQL answer, marked by the server's own
    _scope_answer as /db/inspections.xml?record=... serves it."""
    data = dc.answer_xml(rows, "DashboardInspections", "Inspections",
                         "DV3 inspections of one permit (tools/make_issued_cases.py).",
                         ("InspectionDate",)).encode("utf-8")
    request = sd.parse_view_request("inspections", "record=" + record)
    return sd._scope_answer(data, request).decode("utf-8")


def build():
    cases = [c.data() for c in hand_cases()]
    note = ("DV3 decision cases (tools/make_issued_cases.py). Expectations written by hand from the "
            "documented rules on a fixed clock, Wednesday 18 March 2099 9:00. Synthetic values only.")
    histories = {c["record"]: history_xml(history_rows(cases, c["record"]), c["record"])
                 for c in cases if c["expect"]["listed"]}
    return (dc.dump(note, [("cases", cases)]), answer_xml(answer_rows(cases)), summary_xml(summary_rows(cases)),
            json.dumps(histories, indent=0, sort_keys=True) + "\n")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if a fixture is out of date")
    args = ap.parse_args(argv)
    texts = build()
    return dc.write_or_check(list(zip((CASES_PATH, ANSWER_PATH, SUMMARY_PATH, HISTORY_PATH), texts)), args.check,
                             "tools/make_issued_cases.py")


if __name__ == "__main__":
    sys.exit(main())
