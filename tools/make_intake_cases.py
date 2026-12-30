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
                                          issuance answers of each step; the
                                          same rules across City holidays,
                                          each case on its own clock; and
                                          four permits through five refreshes
                                          (queue moves, assignee changes)
  tests/fixtures/intake_cases_answer.xml  the intake answer the real
                                          INTAKE_SQL returns for the cases
                                          (tools/sql_emulate.py), in the
                                          server's XML shape

The clock is fixed: Wednesday 18 March 2099, 9:00 (a month with no city
holiday), so business-day ages are counted by hand. The holiday cases carry
their own clock ("now"); 2099 has the calendar of 2026 (1 January is a
Thursday), and the days the City is closed are listed above holiday_cases().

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
    "XAPP2REF": KEY + ", B1_MASTER_ID1, B1_MASTER_ID2, B1_MASTER_ID3, REC_STATUS",
    "BPERMIT_DETAIL": KEY + ", BALANCE",
    "BWORKDES": KEY + ", B1_WORK_DESC",
    "B3CONTACT": KEY + ", B1_CONTACT_NBR, B1_FLAG, B1_CONTACT_TYPE, B1_FNAME, B1_LNAME, B1_BUSINESS_NAME, B1_PHONE1, "
                 "B1_EMAIL, REC_STATUS, B1_END_DATE",
    "B3CONTRA": KEY + ", B1_LICENSE_TYPE, B1_CAE_FNAME, B1_CAE_LNAME, B1_BUS_NAME, B1_PHONE1, B1_EMAIL, "
                "REC_STATUS, B1_PRINT_FLAG",
    "BCHCKBOX": KEY + ", B1_CHECKBOX_DESC, B1_CHECKLIST_COMMENT, REC_STATUS",
}
NUMERIC = {"BALANCE", "SD_STP_NUM", "B1_CONTACT_NBR"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}
ONLINE = "Online Submittal"
INFO = "Add'l Info Req'd"
RECORD_INFO = "Additional Info Required"
NO_DATE = "no date"      # a status Accela reports without its date
# The three Online Permits intake queues (view ids) and the age levels.
QUEUE_VIEW = {"intake": "intake", "needinfo": "needinfo", "other": "intakeother"}


def connect():
    return sql_emulate.connect(TABLES, NUMERIC)


def march(day):
    """A day of March 2099, a full date as written, or no date."""
    if day == NO_DATE:
        return None
    return day if isinstance(day, str) else "2099-03-%02d" % day


class Case(dc.Case):
    def __init__(self, n, cid, title, status=ONLINE, filed=18, prefix="BLDRES", rec="A", agency=dc.AGENCY,
                 status_date=None, filed_text=None, category="Alteration"):
        super().__init__(COLUMNS, n, cid, title, "%s-2099-%05d" % (prefix, n), "99ITK", agency)
        self.step = 0
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_FILE_DD=filed_text or march(filed),
                 B1_APPL_STATUS=status, B1_APPL_STATUS_DATE=march(status_date or filed), B1_PER_GROUP="Permitting",
                 B1_PER_TYPE="Building", B1_PER_SUB_TYPE="Residential", B1_PER_CATEGORY=category)
        self.add("BWORKDES", B1_WORK_DESC="Synthetic case " + cid)

    def intake(self, status=None, day=18, active="Y", done="N", step=None, comment=None, staff=None,
               assigned=None):
        """staff: the task's assignee, "First Last" (None: nobody). assigned:
        the day they were given it (None: the status day)."""
        self.step = step or self.step + 1
        names = dict(zip(("ASGN_FNAME", "ASGN_LNAME"), staff.split()), G6_ASGN_DD=march(assigned or day)) if staff else {}
        self.add("GPROCESS", SD_PRO_DES="Intake", SD_APP_DES=status, G6_STAT_DD=march(day), SD_COMMENT=comment,
                 SD_CHK_LV1=active, SD_CHK_LV2=done, SD_STP_NUM=self.step, **names)
        return self

    def task(self, name, status=None, active="N", done="Y"):
        self.step += 1
        self.add("GPROCESS", SD_PRO_DES=name, SD_APP_DES=status, G6_STAT_DD=march(18), SD_CHK_LV1=active,
                 SD_CHK_LV2=done, SD_STP_NUM=self.step)
        return self

    def linked(self, number, status="In Process", issuance=(None, "N", "N"), child=True):
        """A building permit linked to this record in Accela. issuance: its
        Permit Issuance task (status, active, complete), or None for no such
        task. child: this record is the related one; False: the link was
        entered from the other side."""
        key = ("99BLD", "00000", "%05d" % number)
        me = tuple(self.ids[1:])

        def other(table, ids, **values):
            row = dict(zip(KEY.split(", "), (dc.AGENCY,) + tuple(ids)), **values)
            self.rows[table].append([row.get(c) for c in COLUMNS[table]])

        a, b = (me, key) if child else (key, me)
        other("XAPP2REF", a, B1_MASTER_ID1=b[0], B1_MASTER_ID2=b[1], B1_MASTER_ID3=b[2], REC_STATUS="A")
        other("B1PERMIT", key, B1_ALT_ID="BLDNCC-2099-%05d" % number, REC_STATUS="A", B1_APPL_STATUS=status,
              B1_PER_GROUP="Permitting", B1_PER_TYPE="Building", B1_PER_CATEGORY="New Construction")
        if issuance:
            other("GPROCESS", key, SD_PRO_DES="Permit Issuance", SD_APP_DES=issuance[0], SD_CHK_LV1=issuance[1],
                  SD_CHK_LV2=issuance[2], SD_STP_NUM=9)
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

    def expects(self, queue=None, shown="", days=None, level="ok", contacts=0, comments="", staff="",
                task=None, card=None):
        """By hand. queue: intake / needinfo / other (None: not listed).
        shown: the status the row shows. days: business days on the clock.
        level: ok, warn, alert or done (never flagged). staff: the Intake
        task's assignee as the Staff column names it ("": Not Assigned). task:
        the Intake status, when the row shows the record's request instead. card:
        the status card in Intake, where it is not New Submissions."""
        self.expect = {"listed": queue is not None, "queue": queue, "views": [QUEUE_VIEW[queue]] if queue else [],
                       "shown": shown, "days": days, "level": level if queue else None,
                       "contacts": contacts, "comments": comments}
        if staff:
            self.expect["staff"] = staff
        if card:
            self.expect["card"] = card
        if task is not None:
            self.expect["task"] = task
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
    add(Case(9, "I09", "assigned to a clerk: still Intake").intake(staff="Pat Example")
        .expects("intake", days=0, staff="Pat Example"))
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
        .expects("needinfo", "Additional Info Required", days=2, comments="", task=""))
    add(Case(25, "N06", "the task status in other case", filed=2).intake("add'l info req'd", day=17)
        .expects("needinfo", "add'l info req'd", days=1))
    add(Case(26, "N07", "requested 9 business days ago: still warn, the last day before alert", filed=2)
        .intake(INFO, day=5).expects("needinfo", INFO, days=9, level="warn"))
    add(Case(27, "N08", "a request on a record that moved on: waiting on the applicant, not Left At Intake",
             status="In Process", filed=2).intake(INFO, day=17)
        .expects("needinfo", INFO, days=1, comments="Record status In Process"))
    # D-26: the wait counts from a request, and Resubmitted is not one.
    add(Case(28, "N09", "the record status still asks for more after the task says Resubmitted",
             status=RECORD_INFO, filed=2, status_date=march(10)).intake("Resubmitted", day=17)
        .expects("needinfo", RECORD_INFO, days=6, comments="Intake status Resubmitted", task="Resubmitted"))
    # The newest request (D-26, maintainer, December 21, 2026: the record keeps
    # saying Additional Info Required, and a new date on it means that what was
    # received was not sufficient). The age counts from the latest dated
    # request, whichever status it is on; the row shows that status and names
    # the other. The queue never changes.
    asked = "Intake status " + INFO
    still = "Record status " + RECORD_INFO

    def request(n, title, record_date, task_date, *expected, status=RECORD_INFO, task=INFO, filed=2, **more):
        add(Case(59 + n, "R%02d" % n, title, status=status, filed=filed, status_date=record_date)
            .intake(task, day=task_date).expects("needinfo", *expected, task=task if task != expected[0] else None, **more))

    request(1, "asked again on the record, after the task's request", 16, 9, RECORD_INFO, 2, comments=asked)
    request(2, "asked again: an overdue wait starts over", 17, 3, RECORD_INFO, 1, comments=asked)
    request(3, "the task's request is the newer one", 4, 16, INFO, 2, comments=still)
    request(4, "both asked on the same day", 9, 9, INFO, 7, "warn", comments=still)
    request(5, "the same day at different times", "2099-03-09T16:00:00", "2099-03-09T08:00:00", INFO, 7, "warn",
            comments=still)
    request(6, "the record's request has no date", NO_DATE, 9, INFO, 7, "warn", comments=still)
    request(7, "the task's request has no date", 9, NO_DATE, RECORD_INFO, 7, "warn", comments=asked)
    request(8, "neither request has a date: from filing", NO_DATE, NO_DATE, INFO, 10, "alert", filed=4, comments=still)
    request(9, "a newer record status that is not a request", 17, 4, INFO, 10, "alert", status="In Process",
            comments="Record status In Process")
    request(10, "a newer Online Submittal date is not a request", 17, 9, INFO, 7, "warn", status=ONLINE)
    request(11, "a newer task status that is not a request, the record's request undated: from filing", NO_DATE, 17,
            RECORD_INFO, 10, "alert", task="Resubmitted", filed=4, comments="Intake status Resubmitted")
    request(12, "a task only assigned for review does not restart the wait from filing", 16, 17, RECORD_INFO, 2,
            task="Assigned for Review", comments="Intake status Assigned for Review")
    request(13, "asked again after Application Incomplete, 10 business days ago", 4, 2, RECORD_INFO, 10, "alert",
            task="Application Incomplete", comments="Intake status Application Incomplete")
    # A date after today is 0 days old, as everywhere (daysBetween).
    request(14, "the record's request dated after today", 25, 9, RECORD_INFO, 0, comments=asked)
    request(15, "the task's request dated after today", 9, 25, INFO, 0, comments=still)
    # Left At Intake: the record moved on with Intake still open; never flagged.
    # The status shown is already the record's, so the line under the row
    # gives the Intake status, when there is one (D-16). One In Process with
    # nothing else open has not moved on, and says so (7.68).
    only = "Intake is its only open task"
    add(Case(30, "O01", "in process with Intake open", status="In Process", filed=2).intake(day=2)
        .expects("other", days=12, level="none", comments=only))
    add(Case(31, "O02", "issued with Intake open", status="Issued", filed=2).intake(day=2)
        .expects("other", days=12, level="none"))
    add(Case(32, "O03", "no record status", status=None, filed=2).intake(day=2).expects("other", days=12, level="none"))
    add(Case(33, "O04", "moved on with a task status that is not a request", status="In Process", filed=2)
        .intake("Resubmitted", day=4).expects("other", "Resubmitted", days=10, level="none",
                                              comments="Intake status Resubmitted; " + only))
    add(Case(34, "O05", "a record status that only begins with Online Submittal", status="Online Submittal Hold", filed=2)
        .intake(day=2).expects("other", days=12, level="none"))
    # D-101 (maintainer, December 28, 2026): a trade permit made with its
    # building permit is In Process from the start. With only Intake open it
    # waits there for that permit, in Intake and never late; once the building
    # permit is issued its intake can go on, so it stays in Intake.
    waits, built = "Waiting On Building Permit", "Building Permit Issued"
    done = ("Issued", "N", "Y")
    not_yet = "Building permit not issued: BLDNCC-2099-%05d (%s)"

    def trade(n, title, status="In Process", prefix="BLDNCH", category="New HVAC", day=2):
        x = Case(200 + n, "B%02d" % n, title, status=status, filed=day, prefix=prefix, category=category).intake(day=day)
        add(x)
        return x

    trade(1, "HVAC, its building permit in review").linked(801).expects(
        "intake", days=12, level="none", comments=not_yet % (801, "In Process"), card=waits)
    trade(2, "electrical, linked from the building permit's side", prefix="BLDNCE", category="New Electrical").linked(
        802, "Reviews in Process", child=False).expects(
        "intake", days=12, level="none", comments=not_yet % (802, "Reviews in Process"), card=waits)
    trade(3, "its building permit was issued since: its intake can go on", prefix="BLDNCP", category="New Plumbing").linked(
        803, "Issued", done).expects("intake", days=12, level="none",
                                     comments="Building permit issued: BLDNCC-2099-00803 (Issued)", card=built)
    trade(4, "linked to no building permit: nothing says what it waits for").expects(
        "other", days=12, level="none", comments=only)
    trade(5, "another task is open as well: it did move on").task("Plan Review", None, "Y", "N").linked(805).expects(
        "other", days=12, level="none", comments=not_yet % (805, "In Process"))
    trade(6, "a completed task does not count as open").task("Zoning Review", "Not Required").linked(806).expects(
        "intake", days=12, level="none", comments=not_yet % (806, "In Process"), card=waits)
    trade(7, "issued itself with Intake open: clean-up", status="Issued").linked(807).expects(
        "other", days=12, level="none", comments=not_yet % (807, "In Process"))
    trade(8, "an online submittal waits as well, and is not late", status=ONLINE).linked(808).expects(
        "intake", days=12, level="none", comments=not_yet % (808, "In Process"), card=waits)
    trade(9, "an online submittal for an issued building permit is a new submission", status=ONLINE).linked(
        809, "Issued", done).expects("intake", days=12, level="alert",
                                     comments="Building permit issued: BLDNCC-2099-00809 (Issued)")
    x = Case(210, "B10", "waiting on the applicant comes first", status="In Process", filed=2, prefix="BLDNCH",
             category="New HVAC").intake(INFO, day=17).linked(810)
    add(x.expects("needinfo", INFO, days=1, comments=not_yet % (810, "In Process") + "; Record status In Process"))
    trade(11, "its only building permit was withdrawn").linked(811, "Withdrawn").expects(
        "other", days=12, level="none", comments="Check building permit BLDNCC-2099-00811 (Withdrawn) in Accela; " + only)
    trade(12, "one building permit issued, another not").linked(812, "Issued", done).linked(813).expects(
        "intake", days=12, level="none", comments=not_yet % (813, "In Process"), card=waits)
    trade(13, "one issued, one without a Permit Issuance task").linked(814, "Issued", done).linked(815, "Open", None).expects(
        "other", days=12, level="none", comments="Check building permit BLDNCC-2099-00815 (Open) in Accela; " + only)
    trade(14, "a withdrawn building permit replaced by an issued one").linked(816, "Withdrawn").linked(
        817, "Issued", done).expects("intake", days=12, level="none",
                                     comments="Building permit issued: BLDNCC-2099-00817 (Issued)", card=built)
    trade(15, "not a trade permit, though linked to a building permit", prefix="BLDVAR", category="Alteration").linked(
        818).expects("other", days=12, level="none", comments=only)
    trade(16, "its building permit was issued again").linked(819, "Issued", ("Re-Issue Permit", "N", "Y")).expects(
        "intake", days=12, level="none", comments="Building permit issued: BLDNCC-2099-00819 (Issued)", card=built)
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
    add(Case(53, "T04", "two open tasks, two assignees: the one read is the newer task's, aged from its status date", filed=2)
        .intake(None, day=2, staff="Pat Example").intake(INFO, day=17, staff="Sam Test", assigned=18)
        .expects("needinfo", INFO, days=1, staff="Sam Test"))
    add(Case(54, "T05", "an older assigned task, a newer one nobody has", filed=2)
        .intake(None, day=2, staff="Pat Example").intake(INFO, day=17).expects("needinfo", INFO, days=1))
    return c


# City closures used below, from the holiday rule (src/js/20-helpers.js: the
# eight paid holidays, Ho-Chunk Day, Christmas Eve and New Year's Eve; a
# Sunday holiday closes Monday, a Saturday holiday closes nothing):
#   Mon 19 Jan MLK Day; Mon 25 May Memorial Day; Fri 19 Jun Juneteenth;
#   Sat 4 Jul (no closure); Mon 7 Sep Labor Day; Thu 26 and Fri 27 Nov;
#   Thu 24, Fri 25 and Thu 31 Dec; Fri 1 Jan 2100.
def holiday_cases():
    """The 3/5 and 7/10 business-day warnings when the wait spans a closure.
    `plain` is the age if closures were counted as business days: every case
    but the Saturday one differs from it."""
    c = []

    def add(cid, title, start, now, days, level, plain, status=None, queue="intake", record=ONLINE):
        x = Case(100 + len(c), cid, title, status=record, filed=start).intake(status, day=start)
        x.expects(queue, status or "", days, level, comments="Intake is its only open task" if queue == "other" else "")
        d = x.data()
        d["now"], d["plain"] = now + " 09:00:00", plain
        d["answer"] = answer_xml(answer_rows([d], now=d["now"]))
        c.append(d)

    # Filed Wednesday 25 November. Counted: 30 Nov, 1, 2, 3, 4 Dec.
    add("H01", "Thanksgiving week: 1 day on Monday, not 3", "2099-11-25", "2099-11-30", 1, "ok", 3)
    add("H02", "Thanksgiving week: the last day before the warning", "2099-11-25", "2099-12-01", 2, "ok", 4)
    add("H03", "Thanksgiving week: warn on the third open day", "2099-11-25", "2099-12-02", 3, "warn", 5)
    add("H04", "Thanksgiving week: the last day before the alert", "2099-11-25", "2099-12-03", 4, "warn", 6)
    add("H05", "Thanksgiving week: alert on the fifth open day", "2099-11-25", "2099-12-04", 5, "alert", 7)
    # The portal is open when the office is closed.
    add("H06", "filed on Thanksgiving Day", "2099-11-26", "2099-12-01", 2, "ok", 3)
    # Filed Wednesday 23 December. Counted: 28, 29, 30 Dec, 4, 5 Jan.
    add("H07", "Christmas to New Year: warn on 30 December", "2099-12-23", "2099-12-30", 3, "warn", 5)
    add("H08", "read on New Year's Eve, a closure: no day is added", "2099-12-23", "2099-12-31", 3, "warn", 6)
    add("H09", "into the next year: the last day before the alert", "2099-12-23", "2100-01-04", 4, "warn", 8)
    add("H10", "into the next year: alert", "2099-12-23", "2100-01-05", 5, "alert", 9)
    add("H11", "MLK Day", "2099-01-16", "2099-01-21", 2, "ok", 3)
    add("H12", "Memorial Day", "2099-05-22", "2099-05-28", 3, "warn", 4)
    add("H13", "Juneteenth, a Friday", "2099-06-16", "2099-06-22", 3, "warn", 4)
    add("H14", "4 July on a Saturday closes nothing", "2099-07-01", "2099-07-06", 3, "warn", 3)
    # Needs Information, asked Friday 28 August: 31 Aug, 1-4, 8, 9 Sep.
    add("H15", "Labor Day: a request the day before its warning", "2099-08-28", "2099-09-08", 6, "ok", 7, INFO, "needinfo")
    add("H16", "Labor Day: a request on its warning day", "2099-08-28", "2099-09-09", 7, "warn", 8, INFO, "needinfo")
    # Asked Friday 18 December: 21, 22, 23, 28, 29, 30 Dec, 4, 5, 6, 7 Jan.
    add("H17", "the year end: a request the day before its warning", "2099-12-18", "2099-12-30", 6, "ok", 8, INFO, "needinfo")
    add("H18", "the year end: a request on its warning day", "2099-12-18", "2100-01-04", 7, "warn", 11, INFO, "needinfo")
    add("H19", "the year end: a request the day before its alert", "2099-12-18", "2100-01-06", 9, "warn", 13, INFO, "needinfo")
    add("H20", "the year end: a request on its alert day", "2099-12-18", "2100-01-07", 10, "alert", 14, INFO, "needinfo")
    add("H21", "Left At Intake is never flagged, holidays or not", "2099-12-18", "2100-01-07", 10, "none", 14,
        queue="other", record="In Process")
    return c


def refreshes():
    """Four permits through five refreshes on the fixed clock. A: only its
    assignee changes. B: moves queue at each refresh, then its record is made
    inactive. C: asked, resubmitted, asked again, then accepted and at Permit
    Issuance, where it is reassigned. D: never changes."""
    steps = []

    def permit(n, cid, title, filed, task, expect, **record):
        x = Case(n, cid, title, filed=filed, **record).intake(**task)
        queue, shown, days, level = expect or (None, "", None, "ok")
        moved = record.get("status")
        return x.expects(queue, shown, days, level, staff=task.get("staff") or "",
                         comments="Record status " + moved if moved and queue == "needinfo" else "").data()

    def at(title, a, b, c, issue_staff=None, given=None):
        """a: A's assignee, given it on day `given`. b, c: (intake task, expected, record fields)."""
        # Assigning somebody later sets no status, so A still ages from filing.
        cases = [permit(91, "A", title, 12, dict(day=12, staff=a, assigned=given), ("intake", "", 4, "warn")),
                 permit(92, "B", title, 2, b[0], b[1], **b[2]), permit(93, "C", title, 2, c[0], c[1]),
                 permit(94, "D", title, 17, dict(day=17), ("intake", "", 1, "ok"))]
        i = iss.Case(93, "C", title)
        i.ids, i.alt = tuple(cases[2]["key"]), cases[2]["record"]
        i.rows = {t: [] for t in iss.COLUMNS}
        i.add("B1PERMIT", B1_ALT_ID=i.alt, REC_STATUS="A", B1_APPL_STATUS="In Process", B1_PER_GROUP="Permitting",
              B1_PER_TYPE="Building")
        if issue_staff:
            i.professional().reviews().issuance(staff=issue_staff).detail().fee()
        steps.append({"id": "S%d" % (len(steps) + 1), "title": title, "cases": cases,
                      "answer": answer_xml(answer_rows(cases)),
                      "issuance_answer": iss.answer_xml(iss.answer_rows([i.data()])),
                      "issuance_rows": i.data()["rows"], "issue_staff": issue_staff})

    moved, blank = dict(status="In Process"), dict(day=2)
    b_asked = dict(status=INFO, day=17, staff="Pat Example")
    accepted = (dict(status="Package Submitted", day=18, active="N", done="Y"), None)
    at("first load", None, (blank, ("intake", "", 12, "alert"), {}),
       (dict(status=INFO, day=10), ("needinfo", INFO, 6, "ok")))
    at("A assigned; B moved on with Intake open; C resubmitted", "Pat Example",
       (blank, ("other", "", 12, "none"), moved), (dict(status="Resubmitted", day=16), ("intake", "Resubmitted", 2, "ok")), given=16)
    at("A reassigned; B asked for information; C asked again", "Sam Test",
       (b_asked, ("needinfo", INFO, 1, "ok"), moved), (dict(status=INFO, day=17), ("needinfo", INFO, 1, "ok")), given=17)
    at("A unassigned; B's record inactive; C accepted and at Permit Issuance", None,
       (b_asked, None, dict(moved, rec="I")), accepted, "Pat Example")
    at("C reassigned at Permit Issuance", None, (b_asked, None, dict(moved, rec="I")), accepted, "Sam Test")
    return steps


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
        i.add("B1PERMIT", B1_ALT_ID=x.alt, REC_STATUS="A", B1_APPL_STATUS="In Process", B1_PER_GROUP="Permitting",
              B1_PER_TYPE="Building")
        if issue:
            i.professional().reviews().issuance().detail().fee()
        d["issuance_answer"] = iss.answer_xml(iss.answer_rows([i.data()]))
        d["expect"]["views"] = d["expect"]["views"] + (["issue"] if issue else [])
        d["expect"]["issue"] = issue
        steps.append(d)

    at("submitted online", lambda x: x.intake(day=11), "intake", days=5, level="alert")
    at("additional information requested", lambda x: x.intake(INFO, day=16), "needinfo", INFO, days=2)
    at("resubmitted", lambda x: x.intake("Resubmitted", day=17), "intake", "Resubmitted", days=1)
    at("accepted and at Permit Issuance", lambda x: x.intake("Package Submitted", 17, "N", "Y"), None,
       issue="Ready To Issue")
    return steps


def answer_rows(cases, seed=0, now=NOW):
    db = connect()
    try:
        dc.load(db, cases, seed)
        return sql_emulate.rows(db, rs.INTAKE_SQL, now)
    finally:
        db.close()


def answer_xml(rows):
    return dc.answer_xml(rows, "DashboardOnlineIntake", "Intake",
                         "Synthetic online intake decision cases (tools/make_intake_cases.py).")


def build():
    cases = [c.data() for c in hand_cases()]
    note = ("Synthetic DV2 online intake decision cases (tools/make_intake_cases.py). Expected results are "
            "written by hand from the documented rules; the clock is %s." % NOW)
    return dc.dump(note, [("cases", cases), ("sequence", sequence()), ("holidays", holiday_cases()),
                          ("refreshes", refreshes())]), answer_xml(answer_rows(cases))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="fail if the fixtures are out of date")
    args = ap.parse_args(argv)
    return dc.write_or_check(list(zip((CASES_PATH, ANSWER_PATH), build())), args.check, "tools/make_intake_cases.py")


if __name__ == "__main__":
    sys.exit(main())
