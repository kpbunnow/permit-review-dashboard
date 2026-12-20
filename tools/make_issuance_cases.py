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
import json
import os
import random
import sys
from xml.sax.saxutils import quoteattr

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import report_scripts as rs  # noqa: E402
import sql_emulate  # noqa: E402

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "issuance_cases.json")
ANSWER_PATH = os.path.join(ROOT, "tests", "fixtures", "issuance_cases_answer.xml")
AGENCY = "MADISON"
KEY = "SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3"
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_PER_GROUP, B1_PER_TYPE",
    "GPROCESS": KEY + ", RELATION_SEQ_ID, SD_STP_NUM, SD_PRO_DES, SD_APP_DES, G6_STAT_DD, SD_CHK_LV1, SD_CHK_LV2, "
                "ASGN_FNAME, ASGN_MNAME, ASGN_LNAME, G6_ASGN_DD, GA_FNAME, GA_MNAME, GA_LNAME, "
                "ASGN_AGENCY_CODE, ASGN_BUREAU_CODE, ASGN_DIVISION_CODE, ASGN_SECTION_CODE, ASGN_GROUP_CODE, "
                "ASGN_OFFICE_CODE",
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

READY, BALANCE, VERIFY = "Ready to issue", "Balance due", "Needs verification"


def connect():
    db = sql_emulate.connect(TABLES, NUMERIC)
    sql_emulate.insert(db, "G3DPTTYP", list(DEPT))
    return db


class Case:
    """One permit and every table row the query reads about it."""

    def __init__(self, n, cid, title, prefix="BLDRES", group="Permitting", ptype="Building", status="Ready",
                 rec="A", agency=AGENCY):
        self.n, self.id, self.title = n, cid, title
        self.ids = (agency, "99ISS", "00000", "%05d" % n)
        self.alt = "%s-2099-%05d" % (prefix, n)
        self.rows = {t: [] for t in COLUMNS}
        self.step = 0
        self.expect = {}
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_APPL_STATUS=status, B1_PER_GROUP=group,
                 B1_PER_TYPE=ptype)
        self.add("BWORKDES", B1_WORK_DESC="Synthetic case " + cid)

    def add(self, table, **values):
        values.update(dict(zip(COLUMNS[table][:4], self.ids)) if table != "G3DPTTYP" else {})
        row = [values.get(c) for c in COLUMNS[table]]
        self.rows[table].append(row)
        return row

    def task(self, name, status=None, active="N", done="Y", process=1, step=None, date="2099-01-05"):
        self.step = step or self.step + 1
        self.add("GPROCESS", RELATION_SEQ_ID=process, SD_STP_NUM=self.step, SD_PRO_DES=name, SD_APP_DES=status,
                 G6_STAT_DD=date, SD_CHK_LV1=active, SD_CHK_LV2=done,
                 ASGN_FNAME="Pat", ASGN_LNAME="Example", G6_ASGN_DD="2099-01-02",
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

    def fee(self, flag="INVOICED", amount=125, rec="A"):
        self.add("F4FEEITEM", REC_STATUS=rec, GF_ITEM_STATUS_FLAG=flag, GF_FEE=amount)
        return self

    def condition(self, impact="Hold", status="Applied", rec="A"):
        self.add("B6CONDIT", REC_STATUS=rec, B1_CON_STATUS=status, B1_CON_IMPACT_CODE=impact)
        return self

    def expects(self, decision=READY, blockers=(), views=("issue",), rows=1, basis="", other=""):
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
        self.expect = {"rows": rows, "views": sorted(views), "decision": decision, "blockers": list(blockers),
                       "basis": basis, "other": other, "action": action}
        return self

    def data(self):
        return {"id": self.id, "title": self.title, "record": self.alt, "key": list(self.ids),
                "rows": self.rows, "expect": self.expect}


ACTIONS = {"Collect balance": "Check payment", "Credit balance": "Check credit balance",
           "Uninvoiced fee": "Check uninvoiced fee", "Hold or lock": "Check hold or lock",
           "Open prerequisite": "Check open tasks", "Conflicting evidence": "Compare issuance rows",
           "Record identity": "Check record identity", "Refresh required": "Refresh issuance"}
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
             ptype="Zoning").expects(views=()))
    add(base(49, "S10", "a Zoning-type BLD record", ptype="Zoning").expects())
    add(base(50, "S11", "another agency", agency="OTHERTOWN").expects(rows=0))
    add(base(51, "S12", "group and type in other case and spacing", group="permitting ", ptype="BUILDING")
        .expects())
    # No-review issuance: absent reviews and explicit Not Required.
    add(Case(60, "N01", "no Plan or Zoning Review task").task("Application Acceptance", "Accepted").issuance()
        .detail().fee().expects(views=("issue", "noreview"), basis="no_tasks"))
    add(Case(61, "N02", "both reviews Not Required").reviews("Not Required", "Not Required").issuance().detail()
        .fee().expects(views=("issue", "noreview"), basis="not_required"))
    add(Case(62, "N03", "Not Required in other case and with spaces").reviews(" not required ", "NOT REQUIRED")
        .issuance().detail().fee().expects(views=("issue", "noreview"), basis="not_required"))
    add(Case(63, "N04", "one review Not Required, the other approved").reviews("Not Required", "Approved")
        .issuance().detail().fee().expects())
    add(Case(64, "N05", "only a Zoning Review, Not Required").reviews(None, "Not Required").issuance().detail()
        .fee().expects(views=("issue", "noreview"), basis="not_required"))
    add(Case(65, "N06", "a review with no status: not no-review").reviews(None, None)
        .task("Plan Review", None, "N", "N").issuance().detail().fee().expects())
    add(Case(66, "N07", "a status that only starts with Not Required").reviews("Not Required - Exempt", None)
        .issuance().detail().fee().expects())
    add(Case(67, "N08", "review task names in other case count as reviews").task("plan review", "Approved")
        .issuance().detail().fee().expects())
    add(Case(68, "N09", "no-review still needs the balance paid").task("Application Acceptance", "Accepted")
        .issuance().detail(60).fee().expects(BALANCE, ["Collect balance"], views=("issue", "noreview"),
                                             basis="no_tasks"))
    add(Case(69, "N10", "no-review still blocked by a hold").reviews("Not Required", "Not Required").issuance()
        .detail().fee().condition("Lock").expects(VERIFY, ["Hold or lock"], views=("issue", "noreview"),
                                                   basis="not_required"))
    add(Case(70, "N11", "no-review still blocked by an uninvoiced fee").issuance().detail().fee("NEW", 30)
        .expects(VERIFY, ["Uninvoiced fee"], views=("issue", "noreview"), basis="no_tasks"))
    add(Case(71, "N12", "no-review with an open prerequisite").issuance().detail().fee()
        .task("Fire Review", None, "Y", "N")
        .expects(VERIFY, ["Open prerequisite"], views=("issue", "noreview"), basis="no_tasks", other="Fire Review"))
    add(Case(72, "N13", "no-review with two Permit Issuance tasks: still no-review")
        .reviews("Not Required", "Not Required").issuance(process=1).issuance(process=2, step=1).detail().fee()
        .expects(views=("issue", "noreview"), basis="not_required", rows=2))
    # Neighbours: unrelated records never lend each other evidence.
    add(base(80, "U01", "first of two permits for one project: ready").expects())
    add(base(81, "U02", "second of two permits for one project: on hold").condition("Hold")
        .expects(VERIFY, ["Hold or lock"]))
    add(Case(82, "U03", "no review tasks of its own, next to a permit in review")
        .issuance().detail().fee().expects(views=("issue", "noreview"), basis="no_tasks"))
    add(Case(83, "U04", "in review, next to a no-review permit").task("Plan Review", "In Review", "Y", "N")
        .issuance().detail().fee().expects(VERIFY, ["Open prerequisite"], other="Plan Review"))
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

    def at(title, hold=None, balance=120, done=False, expect=None):
        x = Case(90, "Q%d" % (len(steps) + 1), title).reviews().issuance("N" if done else "Y", "Y" if done else "N")
        x.detail(balance).fee()
        if hold:
            x.condition("Hold", hold)
        x.expects(*expect) if expect else x.expects(rows=0)
        steps.append(x.data())

    at("balance due", expect=(BALANCE, ["Collect balance"]))
    at("paid", balance=0, expect=(READY, []))
    at("a new hold", balance=0, hold="Applied", expect=(VERIFY, ["Hold or lock"]))
    at("the hold released", balance=0, hold="Met", expect=(READY, []))
    at("Permit Issuance completed", balance=0, hold="Met", done=True)
    return steps


def load(db, cases, seed=0):
    """Insert every case's rows. seed 0: in order; otherwise shuffled (the
    answer must not depend on the order the database stores rows in)."""
    rows = [(t, r) for c in cases for t, rs_ in c["rows"].items() for r in rs_]
    if seed:
        random.Random(seed).shuffle(rows)
    for table, row in rows:
        sql_emulate.insert(db, table, row)


def answer_rows(cases, seed=0):
    db = connect()
    try:
        load(db, cases, seed)
        return sql_emulate.rows(db, rs.ISSUANCE_SQL)
    finally:
        db.close()


def answer_xml(rows):
    """The server's XML for these rows (omit_null: no attribute for NULL)."""
    out = ['<?xml version="1.0" encoding="utf-8"?>',
           '<!-- Synthetic issuance decision cases (tools/make_issuance_cases.py). Fake values only. -->',
           '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"'
           ' DashboardColumns=%s>' % quoteattr(" ".join(rows[0]) if rows else "") +
           '<Issuance><Details_Collection>']
    for row in rows:
        attrs = "".join(" %s=%s" % (k, quoteattr(_text(v))) for k, v in row.items() if v is not None)
        out.append("<Details%s />" % attrs)
    out.append("</Details_Collection></Issuance></Report>")
    return "\n".join(out) + "\n"


def _text(v):
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v)


def build():
    cases = [c.data() for c in hand_cases()]
    steps = sequence()
    for s in steps:
        s["answer"] = answer_xml(answer_rows([s]))
    doc = {"note": "Synthetic DV1 issuance decision cases (tools/make_issuance_cases.py). Expected results are "
                   "written by hand from the documented rules.", "cases": cases, "sequence": steps}
    head = json.dumps({"note": doc["note"]})[:-1]
    text = head + ', "cases": [\n' + ",\n".join(
        json.dumps(c, sort_keys=True, separators=(",", ":")) for c in cases) + '\n], "sequence": [\n' + ",\n".join(
        json.dumps(s, sort_keys=True, separators=(",", ":")) for s in steps) + "\n]}\n"
    return text, answer_xml(answer_rows(cases))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="fail if the fixtures are out of date")
    args = ap.parse_args(argv)
    stale = []
    for path, text in zip((CASES_PATH, ANSWER_PATH), build()):
        try:
            with open(path, encoding="utf-8", newline="") as fh:
                same = fh.read() == text
        except FileNotFoundError:
            same = False
        if same:
            continue
        if args.check:
            stale.append(os.path.relpath(path, ROOT))
        else:
            with open(path, "w", encoding="utf-8", newline="\n") as fh:
                fh.write(text)
    if stale:
        sys.stderr.write("Out of date: %s. Run python tools/make_issuance_cases.py\n" % ", ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
