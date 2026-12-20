"""Online intake decision cases (DV2; development only).

Writes two synthetic fixtures the decision audit reads:

  tests/fixtures/intake_cases.json        every case: the Accela table rows it
                                          puts in the database and what staff
                                          must see (listed or not, the queue,
                                          the status shown, the age in
                                          business days and its warning
                                          level), written by hand from the
                                          documented rules (INTAKE_SQL's
                                          comment in report_scripts.py and
                                          CONFIG.INTAKE), never derived from
                                          the code under test; and one
                                          permit's sequence (submission,
                                          missing information, resubmission,
                                          issuance) with the intake and
                                          issuance answers of each step
  tests/fixtures/intake_cases_answer.xml  the intake answer the real
                                          INTAKE_SQL returns for the cases
                                          (tools/sql_emulate.py), in the
                                          server's XML shape

The clock is fixed: Wednesday 18 March 2099, 9:00 (a month with no city
holiday), so business-day ages are counted by hand.

  python tools/make_intake_cases.py           rewrite both fixtures
  python tools/make_intake_cases.py --check   exit 1 if either is out of date

tests/test_intake_cases.py (SQL, probes, server) and
tests/js/intake-cases.test.js (reader, queue, age, views, counts) read them.
Synthetic values only: 2099 record numbers, example.com, 555-01xx.
"""

import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import decision_cases as dc  # noqa: E402
import make_issuance_cases as iss  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_emulate  # noqa: E402

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "intake_cases.json")
ANSWER_PATH = os.path.join(ROOT, "tests", "fixtures", "intake_cases_answer.xml")
NOW = "2099-03-18 09:00:00"
TODAY = NOW[:10]
KEY = dc.KEY
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_FILE_DD, B1_APPL_STATUS, B1_APPL_STATUS_DATE, B1_PER_GROUP, "
                "B1_PER_TYPE, B1_PER_SUB_TYPE, B1_PER_CATEGORY",
    "GPROCESS": KEY + ", SD_PRO_DES, SD_APP_DES, G6_STAT_DD, SD_COMMENT, SD_CHK_LV1, SD_CHK_LV2, SD_STP_NUM, "
                "ASGN_FNAME, ASGN_MNAME, ASGN_LNAME, G6_ASGN_DD",
    "BPERMIT_DETAIL": KEY + ", BALANCE",
    "BWORKDES": KEY + ", B1_WORK_DESC",
    "B3CONTACT": KEY + ", B1_CONTACT_NBR, B1_CONTACT_TYPE, B1_FNAME, B1_LNAME, B1_BUSINESS_NAME, B1_PHONE1, "
                 "B1_EMAIL, REC_STATUS, B1_END_DATE",
    "B3CONTRA": KEY + ", B1_LICENSE_TYPE, B1_CAE_FNAME, B1_CAE_LNAME, B1_BUS_NAME, B1_PHONE1, B1_EMAIL, "
                "REC_STATUS, B1_PRINT_FLAG",
    "BCHCKBOX": KEY + ", B1_CHECKBOX_DESC, B1_CHECKLIST_COMMENT, REC_STATUS",
}
NUMERIC = {"BALANCE", "SD_STP_NUM", "B1_CONTACT_NBR"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}
ONLINE = "Online Submittal"
INFO = "Add'l Info Req'd"
# The three Online Permits intake queues (view ids) and the age levels.
QUEUE_VIEW = {"intake": "intake", "needinfo": "needinfo", "other": "intakeother"}


def connect():
    return sql_emulate.connect(TABLES, NUMERIC)


def march(day):
    return "2099-03-%02d" % day


class Case(dc.Case):
    def __init__(self, n, cid, title, status=ONLINE, filed=18, prefix="BLDRES", rec="A", agency=dc.AGENCY,
                 status_date=None, filed_text=None):
        super().__init__(COLUMNS, n, cid, title, "%s-2099-%05d" % (prefix, n), "99ITK", agency)
        self.step = 0
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_FILE_DD=filed_text or march(filed),
                 B1_APPL_STATUS=status, B1_APPL_STATUS_DATE=status_date or march(filed), B1_PER_GROUP="Permitting",
                 B1_PER_TYPE="Building", B1_PER_SUB_TYPE="Residential", B1_PER_CATEGORY="Alteration")
        self.add("BWORKDES", B1_WORK_DESC="Synthetic case " + cid)

    def intake(self, status=None, day=18, active="Y", done="N", step=None, comment=None, assigned=False):
        self.step = step or self.step + 1
        names = dict(ASGN_FNAME="Pat", ASGN_LNAME="Example", G6_ASGN_DD=march(day)) if assigned else {}
        self.add("GPROCESS", SD_PRO_DES="Intake", SD_APP_DES=status, G6_STAT_DD=march(day), SD_COMMENT=comment,
                 SD_CHK_LV1=active, SD_CHK_LV2=done, SD_STP_NUM=self.step, **names)
        return self

    def task(self, name, status=None, active="N", done="Y"):
        self.step += 1
        self.add("GPROCESS", SD_PRO_DES=name, SD_APP_DES=status, G6_STAT_DD=march(18), SD_CHK_LV1=active,
                 SD_CHK_LV2=done, SD_STP_NUM=self.step)
        return self

    def contacts(self, ended=None):
        self.add("B3CONTACT", B1_CONTACT_NBR=1, B1_CONTACT_TYPE="Applicant", B1_FNAME="Pat", B1_LNAME="Example",
                 B1_PHONE1="608-555-0101", B1_EMAIL="pat@example.com", REC_STATUS="A", B1_END_DATE=ended)
        self.add("B3CONTRA", B1_LICENSE_TYPE="Contractor", B1_CAE_FNAME="Sam", B1_CAE_LNAME="Test",
                 B1_BUS_NAME="Example Builders", B1_PHONE1="608-555-0102", B1_EMAIL="sam@example.com",
                 REC_STATUS="A", B1_PRINT_FLAG="Y")
        self.add("BCHCKBOX", B1_CHECKBOX_DESC="Contact Person", B1_CHECKLIST_COMMENT="Lee Placeholder", REC_STATUS="A")
        self.add("BCHCKBOX", B1_CHECKBOX_DESC="Email", B1_CHECKLIST_COMMENT="lee@example.com", REC_STATUS="A")
        return self

    def expects(self, queue=None, shown="", days=None, level="ok", contacts=0, comments=""):
        """By hand. queue: intake / needinfo / other (None: not listed).
        shown: the status the row shows. days: business days on the clock.
        level: ok, warn, alert or done (never flagged)."""
        self.expect = {"listed": queue is not None, "queue": queue, "views": [QUEUE_VIEW[queue]] if queue else [],
                       "shown": shown, "days": days, "level": level if queue else None,
                       "contacts": contacts, "comments": comments}
        return self


def hand_cases():
    c = []
    add = c.append
    # Intake: an online submittal not yet accepted; age from filing, 3 warns, 5 alerts.
    add(Case(1, "I01", "filed today").intake().expects("intake", days=0))
    add(Case(2, "I02", "filed 2 business days ago", filed=16).intake(day=16).expects("intake", days=2))
    add(Case(3, "I03", "filed 3 business days ago: warn", filed=13).intake(day=13).expects("intake", days=3, level="warn"))
    add(Case(4, "I04", "filed 4 business days ago: warn", filed=12).intake(day=12).expects("intake", days=4, level="warn"))
    add(Case(5, "I05", "filed 5 business days ago: alert", filed=11).intake(day=11).expects("intake", days=5,
                                                                                            level="alert"))
    add(Case(6, "I06", "filed on a Saturday: the weekend is not counted", filed=14).intake(day=14)
        .expects("intake", days=3, level="warn"))
    add(Case(7, "I07", "filed with a time of day", filed_text="2099-03-13T16:45:00").intake(day=13)
        .expects("intake", days=3, level="warn"))
    add(Case(8, "I08", "record status in other case", status="online submittal").intake().expects("intake", days=0))
    add(Case(9, "I09", "assigned to a clerk: still Intake").intake(assigned=True).expects("intake", days=0))
    add(Case(10, "I10", "balance due is shown, not a queue", filed=17).intake(day=17).expects(
        "intake", days=1, comments="Balance due $25.00"))
    c[-1].add("BPERMIT_DETAIL", BALANCE=25)
    add(Case(11, "I11", "contacts come with the row").intake().contacts().expects("intake", days=0, contacts=3))
    add(Case(12, "I12", "an applicant whose contact ended yesterday is left out").intake().contacts(march(17))
        .expects("intake", days=0, contacts=2))
    add(Case(13, "I13", "an applicant whose contact ends today stays").intake().contacts(TODAY)
        .expects("intake", days=0, contacts=3))
    # Needs Information: waiting on the applicant; age from the status date, 7 warns, 10 alerts.
    add(Case(20, "N01", "additional information requested 6 business days ago", filed=2).intake(INFO, day=10)
        .expects("needinfo", INFO, days=6))
    add(Case(21, "N02", "requested 7 business days ago: warn", filed=2).intake(INFO, day=9)
        .expects("needinfo", INFO, days=7, level="warn"))
    add(Case(22, "N03", "requested 10 business days ago: alert", filed=2).intake(INFO, day=4)
        .expects("needinfo", INFO, days=10, level="alert"))
    add(Case(23, "N04", "application incomplete", filed=2).intake("Application Incomplete", day=17)
        .expects("needinfo", "Application Incomplete", days=1))
    add(Case(24, "N05", "the record status asks for more, the task is blank", status="Additional Info Required",
             filed=2, status_date=march(16)).intake(day=2)
        .expects("needinfo", "Additional Info Required", days=2, comments=""))
    add(Case(25, "N06", "the task status in other case", filed=2).intake("add'l info req'd", day=17)
        .expects("needinfo", "add'l info req'd", days=1))
    # Left at Intake: the record moved on with Intake still open; never flagged.
    add(Case(30, "O01", "in process with Intake open", status="In Process", filed=2).intake(day=2)
        .expects("other", days=12, level="done", comments="Record status In Process"))
    add(Case(31, "O02", "issued with Intake open", status="Issued", filed=2).intake(day=2)
        .expects("other", days=12, level="done", comments="Record status Issued"))
    add(Case(32, "O03", "no record status", status=None, filed=2).intake(day=2).expects("other", days=12, level="done"))
    # Not listed.
    add(Case(40, "X01", "Intake completed").intake("Package Submitted", active="N", done="Y").expects())
    add(Case(41, "X02", "Intake not active").intake(active="N", done="N").expects())
    add(Case(42, "X03", "Intake active with no completion flag").intake(done=None).expects("intake", days=0))
    add(Case(43, "X04", "a ZON record", prefix="ZONREG").intake().expects())
    add(Case(44, "X05", "record inactive", rec="I").intake().expects())
    add(Case(45, "X06", "another agency", agency="OTHERTOWN").intake().expects())
    add(Case(46, "X07", "a PERTEM record", prefix="PERTEM").intake().expects())
    add(Case(47, "X08", "no Intake task at all").task("Plan Review", "In Review", "Y", "N").expects())
    add(Case(48, "X09", "Intake task named in other case").task("intake ", None, "Y", "N").expects("intake", days=0))
    # Two open Intake tasks: the latest by status date, then by step.
    add(Case(50, "T01", "an older request for information, a newer blank task", filed=2).intake(INFO, day=2)
        .intake(None, day=17).expects("intake", days=12, level="alert"))
    add(Case(51, "T02", "an older blank task, a newer request", filed=2).intake(None, day=2).intake(INFO, day=17)
        .expects("needinfo", INFO, days=1))
    add(Case(52, "T03", "two on one day: the later step", filed=2).intake(None, day=17, step=1)
        .intake(INFO, day=17, step=2).expects("needinfo", INFO, days=1))
    return c


def sequence():
    """One permit: submission, missing information, resubmission, issuance."""
    steps = []

    def at(title, build, queue, shown="", days=None, level="ok", issue=None):
        x = Case(90, "Q%d" % (len(steps) + 1), title, filed=11)
        build(x)
        x.expects(queue, shown, days, level)
        d = x.data()
        rows = answer_rows([d])
        d["answer"] = answer_xml(rows)
        # The same permit (same record number and Accela key) at Permit Issuance.
        i = iss.Case(90, x.id, title)
        i.ids, i.alt = x.ids, x.alt
        i.rows = {t: [] for t in iss.COLUMNS}
        i.add("B1PERMIT", B1_ALT_ID=x.alt, REC_STATUS="A", B1_APPL_STATUS="Ready", B1_PER_GROUP="Permitting",
              B1_PER_TYPE="Building")
        if issue:
            i.reviews().issuance().detail().fee()
        d["issuance_answer"] = iss.answer_xml(iss.answer_rows([i.data()]))
        d["expect"]["views"] = d["expect"]["views"] + (["issue"] if issue else [])
        d["expect"]["issue"] = issue
        steps.append(d)

    at("submitted online", lambda x: x.intake(day=11), "intake", days=5, level="alert")
    at("additional information requested", lambda x: x.intake(INFO, day=16), "needinfo", INFO, days=2)
    at("resubmitted", lambda x: x.intake("Resubmitted", day=17), "intake", "Resubmitted", days=1)
    at("accepted and at Permit Issuance", lambda x: x.intake("Package Submitted", 17, "N", "Y"), None,
       issue="Ready to issue")
    return steps


def answer_rows(cases, seed=0):
    db = connect()
    try:
        dc.load(db, cases, seed)
        return sql_emulate.rows(db, rs.INTAKE_SQL, NOW)
    finally:
        db.close()


def answer_xml(rows):
    return dc.answer_xml(rows, "DashboardOnlineIntake", "Intake",
                         "Synthetic online intake decision cases (tools/make_intake_cases.py).")


def build():
    cases = [c.data() for c in hand_cases()]
    note = ("Synthetic DV2 online intake decision cases (tools/make_intake_cases.py). Expected results are "
            "written by hand from the documented rules; the clock is %s." % NOW)
    return dc.dump(note, [("cases", cases), ("sequence", sequence())]), answer_xml(answer_rows(cases))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="fail if the fixtures are out of date")
    args = ap.parse_args(argv)
    return dc.write_or_check(list(zip((CASES_PATH, ANSWER_PATH), build())), args.check, "tools/make_intake_cases.py")


if __name__ == "__main__":
    sys.exit(main())
