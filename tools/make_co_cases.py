"""Certificate of Occupancy decision cases (CO2, 7.29; development only).

Writes two synthetic fixtures the decision audit reads:

  tests/fixtures/co_cases.json        every case: the Accela table rows it
                                      puts in the database, and what staff
                                      must see (listed or not, group, the
                                      open items and the flags), written by
                                      hand from the maintainer's rules
                                      (docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md),
                                      never derived from the code under test
  tests/fixtures/co_cases_answer.xml  the Certificate of Occupancy answer the
                                      real CO_SQL text returns for those rows
                                      (run on SQLite by tools/co_sqlite.py),
                                      in the server's XML shape

The hand-written cases cover one rule each. The seeded combinations
(COMBO_SEED) join independent parts (fee, building Final, Fire, three
trades); each part's expected items are written by hand and the combination
expects their union, so it is a check of how parts interact, not a second
copy of the rules.

  python tools/make_co_cases.py           rewrite both fixtures
  python tools/make_co_cases.py --check   exit 1 if either is out of date

tests/test_co_cases.py (the SQL stage) and tests/js/co-cases.test.js (the
reader and verdict stage) read them. Synthetic values only: 2099 record
numbers, no addresses, no names.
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

import co_sqlite  # noqa: E402
import report_scripts as rs  # noqa: E402

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "co_cases.json")
ANSWER_PATH = os.path.join(ROOT, "tests", "fixtures", "co_cases_answer.xml")
COMBO_SEED = 20261220
COMBOS = 160
AGENCY = "MADISON"
TRADES = {"electrical": ("New Electrical", "Electric", "electrical", "BLDNRE"),
          "hvac": ("New HVAC", "HVAC", "HVAC", "BLDNRH"),
          "plumbing": ("New Plumbing", "Plumbing", "plumbing", "BLDNRP")}
COLUMNS = {t: c.split(", ") for t, c in co_sqlite.TABLES.items()}



STEPS = {"Permit Issuance": 5, "Fire Inspection": 6, "Inspection": 7, "Certificate of Occupancy": 8}

class Case:
    """One parent permit and everything the query reads about it."""

    def __init__(self, n, cid, title, prefix="BLDNRC"):
        self.n, self.id, self.title = n, cid, title
        self.ids = (AGENCY, "99CAP", "00000", "%05d" % n)
        self.alt = "%s-2099-%05d" % (prefix, n)
        self.rows = {t: [] for t in COLUMNS}
        self.children = 0
        self.fee_seq = n * 10
        self.act = n * 100
        self.expect = {"listed": True}

    def add(self, table, **values):
        row = [values.get(c) for c in COLUMNS[table]]
        self.rows[table].append(row)
        return row

    def permit(self, status="Issued", rec="A", alt=None):
        self.add("B1PERMIT", **dict(zip(COLUMNS["B1PERMIT"][:4], self.ids)), B1_ALT_ID=alt or self.alt,
                 REC_STATUS=rec, B1_APPL_STATUS=status, B1_PER_TYPE="Building",
                 B1_PER_SUB_TYPE="New Construction", B1_PER_CATEGORY="Construction")
        self.add("BWORKDES", **dict(zip(COLUMNS["BWORKDES"][:4], self.ids)), B1_WORK_DESC="Synthetic case " + self.id)
        return self

    def task(self, name, status=None, lv1="N", lv2="N", day="2026-12-01T08:00:00", ids=None, start=None,
             step=None, by=("Lee", "Placeholder"), comment=None):
        # 7.43: workflow order (SD_STP_NUM) as a building permit's: Permit
        # Issuance, Fire Inspection, Inspection, Certificate of Occupancy.
        step = step if step is not None else STEPS.get(name, 1)
        self.add("GPROCESS", **dict(zip(COLUMNS["GPROCESS"][:4], ids or self.ids)), SD_PRO_DES=name,
                 SD_APP_DES=status, SD_CHK_LV1=lv1, SD_CHK_LV2=lv2, G6_STAT_DD=day, SD_TRACK_START_DATE=start,
                 SD_STP_NUM=step, GA_FNAME=by[0] if by else None, GA_LNAME=by[1] if by else None, SD_COMMENT=comment)
        return self

    def issued(self, day="2026-06-01T09:00:00"):
        return self.task("Permit Issuance", "Issued", "N", "Y", day)

    # 7.41: an active task records when it became active (the Days column
    # counts from it); start=None leaves it out, as a database without the
    # column answers.
    def co_task(self, status=None, lv1="Y", lv2="N", start="2026-11-20T08:00:00"):
        return self.task("Certificate of Occupancy", status, lv1, lv2, start=start if lv1 == "Y" else None)

    def fire(self, status, lv1="N", lv2="Y"):
        return self.task("Fire Inspection", status, lv1, lv2)

    def fee(self, flag="INVOICED", amount=100, payments=(), code="COO1", rec="A"):
        self.fee_seq += 1
        self.add("F4FEEITEM", **dict(zip(COLUMNS["F4FEEITEM"][:4], self.ids)), FEEITEM_SEQ_NBR=self.fee_seq,
                 REC_STATUS=rec, GF_COD=code, GF_ITEM_STATUS_FLAG=flag, GF_FEE=amount)
        for pay in payments:
            value, prec = pay if isinstance(pay, tuple) else (pay, "A")
            self.add("X4PAYMENT_FEEITEM", **dict(zip(COLUMNS["X4PAYMENT_FEEITEM"][:4], self.ids)),
                     FEEITEM_SEQ_NBR=self.fee_seq, FEE_ALLOCATION=value, REC_STATUS=prec)
        return self

    def paid(self):
        return self.fee(payments=(100,))

    def final(self, status, day="2026-11-01T10:00:00", ids=None, kind="Final", result_type="R", rec="A", num=None,
              inspector=("Sam", "Test")):
        if num is None:
            self.act += 1
            num = self.act
        self.add("G6ACTION", **dict(zip(COLUMNS["G6ACTION"][:4], ids or self.ids)), REC_STATUS=rec,
                 G6_ACT_TYP=kind, INSP_RESULT_TYPE=result_type, G6_STATUS=status, G6_COMPL_DD=day, G6_ACT_NUM=num,
                 GA_FNAME=inspector[0] if inspector else None, GA_LNAME=inspector[1] if inspector else None)
        return self

    def link(self, trade=None, status="Issued", finals=("Approved",), category=None, link_rec="A",
             child_rec="A", alt=None, parent=None):
        self.children += 1
        k = self.children
        cat = category if category is not None else TRADES[trade][0] if trade else "Early Start Program"
        prefix = TRADES[trade][3] if trade else "BLDCES"
        ids = (AGENCY, "99CHD", "00000", "%05d%02d" % (self.n, k))
        number = alt if alt is not None else "%s-2099-%05d%02d" % (prefix, self.n, k)
        self.add("B1PERMIT", **dict(zip(COLUMNS["B1PERMIT"][:4], ids)), B1_ALT_ID=number, REC_STATUS=child_rec,
                 B1_APPL_STATUS=status, B1_PER_TYPE="Building", B1_PER_SUB_TYPE="Trade", B1_PER_CATEGORY=cat)
        master = parent or self.ids
        self.add("XAPP2REF", SERV_PROV_CODE=AGENCY, B1_MASTER_ID1=master[1], B1_MASTER_ID2=master[2],
                 B1_MASTER_ID3=master[3], B1_PER_ID1=ids[1], B1_PER_ID2=ids[2], B1_PER_ID3=ids[3], REC_STATUS=link_rec)
        for i, result in enumerate(finals):
            self.final(result, "2026-10-%02dT10:00:00" % (10 + i), ids=ids)
        return number

    def trades(self, skip=()):
        """Approved electrical, HVAC and plumbing permits (all but `skip`)."""
        return {t: self.link(t) for t in TRADES if t not in skip}

    def expects(self, group=None, open_=(), flags=(), reason=None, listed=True, row=None, days=None,
                start_from=None):
        """By hand. days: calendar days to the page test's clock (20 December
        2026) from the status date of a ready permit whose task has a
        status (7.81), else from the task start, or from issue when no start is known;
        "none": no date and no days (D-30, a task completed before whose
        start is not reported);
        start_from: 'track', 'previous' (the step before) or '' (not known)."""
        self.expect = {"listed": listed}
        if listed:
            self.expect.update(group=group, open=sorted(open_), flags=sorted(flags))
            if reason:
                self.expect["reason"] = reason
            # The readiness probe (db_co_ready) counts exactly the permits the
            # page calls Ready (7.30: no explained differences remain).
            self.expect["sql_ready"] = group == "ready"
        if row:
            self.expect["row"] = row
        if days is not None:
            self.expect["days"] = days
        if start_from is not None:
            self.expect["start_from"] = start_from
        return self

    def data(self):
        return {"id": self.id, "title": self.title, "key": list(self.ids), "record": self.alt,
                "rows": {t: r for t, r in self.rows.items() if r}, "expect": self.expect}


def ready_base(n, cid, title, prefix="BLDNRC"):
    """Issued, COO1 invoiced and paid, building Final approved, three approved
    trades, an active certificate task; commercial ones an approved Fire task."""
    c = Case(n, cid, title, prefix).permit().issued().co_task().paid().final("Approved")
    if prefix == "BLDNCC":
        c.fire("Approved")
    return c


def label(trade):
    return TRADES[trade][1]


def hand_cases():
    cases, n = [], [0]

    def new(cid, title, prefix="BLDNRC", base=True):
        n[0] += 1
        c = ready_base(n[0], cid, title, prefix) if base else Case(n[0], cid, title, prefix)
        cases.append(c)
        return c

    # --- Listed or not ------------------------------------------------------
    c = new("R01", "certificate task completed: removed", base=False)
    c.permit().issued().paid().final("Approved").task("Certificate of Occupancy", "Issued", "N", "Y").trades()
    c.expects(listed=False)
    c = new("R02", "not issued: Permit Issuance still open", base=False)
    c.permit("In Process").task("Permit Issuance", None, "Y", "N").co_task().paid().trades()
    c.expects(listed=False)
    c = new("R03", "issuance completed but not Issued", base=False)
    c.permit().task("Permit Issuance", "Not Issued", "N", "Y").co_task().paid().trades()
    c.expects(listed=False)
    n[0] += 1
    c = Case(n[0], "R04", "not a certificate record type", "BLDRES")
    cases.append(c)
    c.permit().issued().co_task().paid().final("Approved").trades()
    c.expects(listed=False)
    c = new("R05", "parent record voided", base=False)
    c.permit("Void").issued().co_task().paid().final("Approved").trades()
    c.expects(listed=False)
    c = new("R06", "parent record deleted (inactive)", base=False)
    c.permit(rec="I").issued().co_task().paid().final("Approved").trades()
    c.expects(listed=False)
    c = new("R07", "no COO1 fee and no certificate task", base=False)
    c.permit().issued().final("Approved").trades()
    c.expects(listed=False)
    c = new("R08", "lower-case record number is still the permit", base=False)
    c.alt = c.alt.lower()
    c.permit().issued().co_task().paid().final("Approved").trades()
    c.expects("ready")
    c = new("R09", "issued more than three years ago: still listed", base=False)
    c.permit().issued("2021-03-01T09:00:00").co_task().paid().final("Approved", "2021-09-01T10:00:00").trades()
    c.expects("ready")
    c = new("R10", "invoiced fee and no certificate task at all: listed", base=False)
    c.permit().issued().paid().final("Approved").trades()
    c.expects("ready", row={"CoTaskActive": "N"}, days=202, start_from="")
    c = new("R11", "issue date missing on the completed issuance task", base=False)
    c.permit().task("Permit Issuance", "Issued", "N", "Y", None).co_task().paid().final("Approved").trades()
    c.expects("waiting", ["Verify the issue date"])

    # --- The COO1 fee ---------------------------------------------------------
    c = new("F01", "one invoiced line fully paid")
    c.trades()
    c.expects("ready", row={"FeeState": "INVOICED", "FeePaid": "Y"})
    c = new("F02", "split payments that add up", base=False)
    c.permit().issued().co_task().fee(payments=(60, 40)).final("Approved").trades()
    c.expects("ready", row={"FeePaid": "Y"})
    c = new("F03", "partly paid", base=False)
    c.permit().issued().co_task().fee(payments=(60,)).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"], row={"FeePaid": "N"})
    c = new("F04", "paid, then the payment credited back", base=False)
    c.permit().issued().co_task().fee(payments=(100, -100)).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"])
    c = new("F05", "payment voided (inactive)", base=False)
    c.permit().issued().co_task().fee(payments=((100, "I"),)).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"])
    c = new("F06", "one paid line is enough beside an unpaid one", base=False)
    c.permit().issued().co_task().fee(payments=(100,)).fee().final("Approved").trades()
    c.expects("ready")
    c = new("F07", "payments cannot cross from one line to another", base=False)
    c.permit().issued().co_task().fee(payments=(60,)).fee(payments=(40,)).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"])
    c = new("F08", "overpaid", base=False)
    c.permit().issued().co_task().fee(payments=(150,)).final("Approved").trades()
    c.expects("ready")
    c = new("F09", "the only invoiced line is inactive", base=False)
    c.permit().issued().co_task().fee(rec="I", payments=(100,)).final("Approved").trades()
    c.expects("cleanup", reason="No certificate fee", row={"FeeState": "NONE"})
    c = new("F10", "assessed, not invoiced", base=False)
    c.permit().issued().co_task().fee("NEW").final("Approved").trades()
    c.expects("cleanup", reason="Certificate fee assessed, not invoiced", row={"FeeState": "NEW"})
    c = new("F11", "voided line only", base=False)
    c.permit().issued().co_task().fee("VOIDED", payments=(100,)).final("Approved").trades()
    c.expects("cleanup", reason="Certificate fee voided or credited", row={"FeeState": "OTHER"})
    c = new("F12", "credited line only", base=False)
    c.permit().issued().co_task().fee("CREDITED").final("Approved").trades()
    c.expects("cleanup", reason="Certificate fee voided or credited")
    c = new("F13", "a paid voided line never pays an invoiced one", base=False)
    c.permit().issued().co_task().fee("VOIDED", payments=(100,)).fee().final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"], row={"FeeState": "INVOICED", "FeePaid": "N"})
    c = new("F14", "status flag in lower case", base=False)
    c.permit().issued().co_task().fee("invoiced", payments=(100,)).final("Approved").trades()
    c.expects("ready", row={"FeeState": "INVOICED"})
    # 7.42: Accela adds the certificate task inactive ("Up Next") and makes
    # it active only when the workflow reaches it. Not active and no fee:
    # nothing to clean up, so the permit is not listed. With an invoiced fee
    # it is listed for the fee, as before.
    c = new("F24", "certificate task not active yet, no fee: not listed", base=False)
    c.permit().issued().co_task(lv1="N").final("Approved").trades()
    c.expects(listed=False)
    c = new("F25", "certificate task not active yet, fee paid: listed for the fee", base=False)
    c.permit().issued().co_task(lv1="N").paid().final("Approved").trades()
    c.expects("ready")
    # 7.43: Madison's GPROCESS answered no track start date, so the task's
    # start is when the step before it finished.
    c = new("S01", "no track start: the start is when the step before finished", base=False)
    c.permit().issued().paid().final("Approved").co_task(start=None).trades()
    c.task("Inspection", "Complete", "N", "Y", "2026-12-14T15:00:00")
    c.expects("ready", row={"CoTaskStart": "2026-12-14T15:00:00", "CoTaskStartFrom": "P"}, days=6,
              start_from="previous")
    c = new("S02", "a task finished after the certificate step never starts it", base=False)
    c.permit().issued().paid().final("Approved").co_task(start=None).trades()
    c.task("Closed", "Closed", "N", "Y", "2026-12-20T15:00:00", step=9)
    c.expects("ready", row={"CoTaskStart": "2026-06-01T09:00:00", "CoTaskStartFrom": "P"}, days=202,
              start_from="previous")
    c = new("S03", "the track start date wins over the step before", base=False)
    c.permit().issued().paid().final("Approved").co_task(start="2026-12-15T08:00:00").trades()
    c.task("Inspection", "Complete", "N", "Y", "2026-12-14T15:00:00")
    c.expects("ready", row={"CoTaskStart": "2026-12-15T08:00:00", "CoTaskStartFrom": "T"}, days=5,
              start_from="track")
    c = new("S04", "Fire Inspection Status, date and who signed off", "BLDNCC", base=False)
    c.permit().issued().paid().final("Approved").co_task().trades()
    c.task("Fire Inspection", "Approved", "N", "Y", "2026-11-30T10:00:00", by=("Alex", "Sample"))
    c.expects("ready", row={"FireStatus": "Approved", "FireDate": "2026-11-30T10:00:00", "FireInspector": "Alex Sample"})
    c = new("F15", "task open with no fee at all", base=False)
    c.permit().issued().co_task().final("Approved").trades()
    c.expects("cleanup", reason="No certificate fee")
    c = new("F16", "another fee paid, COO1 not", base=False)
    c.permit().issued().co_task().fee().fee(code="BLDPRMT", payments=(500,)).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"])
    # D-102 (maintainer, December 28, 2026): the fee for a zoning change of
    # use, ZNCOO, is as good as COO1, by the same rules line by line.
    zoning = dict(code="ZNCOO")
    c = new("Z01", "ZNCOO invoiced and paid, no COO1: enough", base=False)
    c.permit().issued().co_task().fee(payments=(100,), **zoning).final("Approved").trades()
    c.expects("ready", row={"FeeState": "INVOICED", "FeePaid": "Y"})
    c = new("Z02", "ZNCOO invoiced, not paid", base=False)
    c.permit().issued().co_task().fee(**zoning).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"], row={"FeeState": "INVOICED", "FeePaid": "N"})
    c = new("Z03", "ZNCOO paid beside an unpaid COO1: one is enough", base=False)
    c.permit().issued().co_task().fee().fee(payments=(100,), **zoning).final("Approved").trades()
    c.expects("ready", row={"FeePaid": "Y"})
    c = new("Z04", "COO1 paid beside an unpaid ZNCOO: one is enough", base=False)
    c.permit().issued().co_task().paid().fee(**zoning).final("Approved").trades()
    c.expects("ready", row={"FeePaid": "Y"})
    c = new("Z05", "half paid on each code: neither line is paid", base=False)
    c.permit().issued().co_task().fee(payments=(50,)).fee(payments=(50,), **zoning).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"])
    c = new("Z06", "ZNCOO assessed, not invoiced", base=False)
    c.permit().issued().co_task().fee("NEW", **zoning).final("Approved").trades()
    c.expects("cleanup", reason="Certificate fee assessed, not invoiced", row={"FeeState": "NEW"})
    c = new("Z07", "ZNCOO voided", base=False)
    c.permit().issued().co_task().fee("VOIDED", payments=(100,), **zoning).final("Approved").trades()
    c.expects("cleanup", reason="Certificate fee voided or credited", row={"FeeState": "OTHER"})
    c = new("Z08", "ZNCOO paid, certificate task not active yet: listed for the fee", base=False)
    c.permit().issued().co_task(lv1="N").fee(payments=(100,), **zoning).final("Approved").trades()
    c.expects("ready")
    c = new("Z09", "ZNCOO paid, certificate task completed: not listed", base=False)
    c.permit().issued().fee(payments=(100,), **zoning).co_task("Issued", "N", "Y").final("Approved").trades()
    c.expects(listed=False)
    c = new("F17", "invoiced at zero", base=False)
    c.permit().issued().co_task().fee(amount=0).final("Approved").trades()
    c.expects("ready")

    # --- The building permit's own Final -------------------------------------
    c = new("B01", "failed after an approval", base=False)
    c.permit().issued().co_task().paid().final("Approved", "2026-10-01T10:00:00").final("Failed", "2026-11-01T10:00:00").trades()
    c.expects("waiting", ["Building: latest Final Failed"], row={"FinalResult": "Failed"})
    c = new("B02", "approved after a failure", base=False)
    c.permit().issued().co_task().paid().final("Failed", "2026-10-01T10:00:00").final("Approved", "2026-11-01T10:00:00").trades()
    c.expects("ready")
    c = new("B03", "a later Rescheduled entry is not a result")
    c.final("Rescheduled", "2026-12-01T10:00:00").trades()
    c.expects("ready")
    c = new("B04", "no Final yet", base=False)
    c.permit().issued().co_task().paid().trades()
    c.expects("waiting", ["Building: no Final result yet"])
    c = new("B05", "same day: the higher inspection number failed", base=False)
    c.permit().issued().co_task().paid().final("Approved", num=c.act + 1).final("Failed", num=c.act + 2).trades()
    c.expects("waiting", ["Building: latest Final Failed"])
    c = new("B06", "same day: the higher inspection number approved", base=False)
    c.permit().issued().co_task().paid().final("Failed", num=c.act + 1).final("Approved", num=c.act + 2).trades()
    c.expects("ready")
    c = new("B07", "a later Final scheduled with no result")
    c.final(None, "2026-12-05T10:00:00", result_type="").trades()
    c.expects("ready")
    c = new("B08", "a later failed Final that was deleted (inactive)")
    c.final("Failed", "2026-12-05T10:00:00", rec="I").trades()
    c.expects("ready")
    c = new("B09", "only another inspection type approved", base=False)
    c.permit().issued().co_task().paid().final("Approved", kind="Framing").trades()
    c.expects("waiting", ["Building: no Final result yet"])
    c = new("B10", "result in lower case", base=False)
    c.permit().issued().co_task().paid().final("co approved closed").trades()
    c.expects("ready")
    c = new("B11", "result with a trailing space", base=False)
    c.permit().issued().co_task().paid().final("Approved ").trades()
    c.expects("ready")
    c = new("B12", "partial approval", base=False)
    c.permit().issued().co_task().paid().final("Partial Approval").trades()
    c.expects("waiting", ["Building: latest Final Partial Approval"])

    # --- Fire Inspection (commercial permits only) ----------------------------
    c = new("X01", "commercial with Fire approved", "BLDNCC")
    c.trades()
    c.expects("ready", row={"FireTask": "Y", "FireApproved": "Y"})
    c = new("X02", "commercial with Fire pending", "BLDNCC", base=False)
    c.permit().issued().co_task().paid().final("Approved").fire("Pending", "Y", "N").trades()
    c.expects("waiting", ["Fire Inspection not approved (Pending)"], row={"FireApproved": "N"})
    c = new("X03", "commercial with no Fire task", "BLDNCC", base=False)
    c.permit().issued().co_task().paid().final("Approved").trades()
    c.expects("ready", flags=["No Fire Inspection task"], row={"FireTask": "N"})
    c = new("X04", "commercial: an approved and a pending Fire task", "BLDNCC")
    c.fire("Pending", "Y", "N").trades()
    c.expects("ready", flags=["Another Fire Inspection task is not approved"], row={"FireApproved": "C", "FireStatus": "Approved"})
    c = new("X05", "commercial: the approved Fire task entered twice", "BLDNCC")
    c.fire("Approved").trades()
    c.expects("ready", row={"FireApproved": "Y"})
    c = new("X06", "residential with a pending Fire task (not needed)")
    c.fire("Pending", "Y", "N").trades()
    c.expects("ready")
    c = new("X07", "commercial, no Fire task and the building Final failed", "BLDNCC", base=False)
    c.permit().issued().co_task().paid().final("Failed").trades()
    c.expects("waiting", ["Building: latest Final Failed"], ["No Fire Inspection task"])

    # --- Trade permits ----------------------------------------------------------
    c = new("T01", "no electrical permit linked")
    c.trades(skip=("electrical",))
    c.expects("ready", flags=["No electrical permit linked"])
    c = new("T02", "no trade permits linked")
    c.expects("ready", flags=["No electrical permit linked", "No HVAC permit linked", "No plumbing permit linked"])
    c = new("T03", "electrical latest Final failed")
    e = c.link("electrical", finals=("Approved", "Failed"))
    c.trades(skip=("electrical",))
    c.expects("waiting", ["Electric %s: latest Final Failed" % e])
    c = new("T04", "two electrical permits, one failed")
    c.link("electrical")
    e = c.link("electrical", finals=("Failed",))
    c.trades(skip=("electrical",))
    c.expects("waiting", ["Electric %s: latest Final Failed" % e])
    c = new("T05", "two plumbing permits, both approved")
    c.link("plumbing")
    c.trades()
    c.expects("ready")
    for cid, status in (("T06", "Void"), ("T07", "Withdrawn"), ("T08", "Expired"), ("T09", "voided")):
        c = new(cid, "HVAC permit %s" % status)
        h = c.link("hvac", status=status, finals=("Approved",) if cid == "T06" else ())
        c.trades(skip=("hvac",))
        c.expects("waiting", ["HVAC %s: %s, cannot be finished" % (h, status)], ["HVAC permit %s is %s" % (h, status)])
    c = new("T10", "the plumbing link was removed (inactive)")
    c.link("plumbing", link_rec="I")
    c.trades(skip=("plumbing",))
    c.expects("ready", flags=["No plumbing permit linked"])
    c = new("T11", "the linked plumbing record was deleted (inactive)")
    c.link("plumbing", child_rec="I", finals=("Failed",))
    c.trades(skip=("plumbing",))
    c.expects("ready", flags=["No plumbing permit linked"])
    c = new("T12", "electrical permit with no status")
    e = c.link("electrical", status=None)
    c.trades(skip=("electrical",))
    c.expects("waiting", ["Electric %s: verify permit status" % e])
    c = new("T13", "an Early Start permit is not a trade")
    c.link(None, status="In Process", finals=("Failed",))
    c.trades()
    c.expects("ready")
    c = new("T14", "the permit is listed under a land use record")
    c.trades()
    c.add("XAPP2REF", SERV_PROV_CODE=AGENCY, B1_MASTER_ID1="99LND", B1_MASTER_ID2="00000",
          B1_MASTER_ID3="%05d" % c.n, B1_PER_ID1=c.ids[1], B1_PER_ID2=c.ids[2], B1_PER_ID3=c.ids[3], REC_STATUS="A")
    c.add("B1PERMIT", SERV_PROV_CODE=AGENCY, B1_PER_ID1="99LND", B1_PER_ID2="00000", B1_PER_ID3="%05d" % c.n,
          B1_ALT_ID="LNDUSE-2099-%05d" % c.n, REC_STATUS="A", B1_APPL_STATUS="Open", B1_PER_TYPE="Planning",
          B1_PER_SUB_TYPE="Land Use", B1_PER_CATEGORY="NA")
    c.expects("ready")
    c = new("T15", "an HVAC permit linked to another record only")
    c.link("hvac", finals=("Failed",), parent=(AGENCY, "99OTH", "00000", "%05d" % c.n))
    c.trades(skip=("hvac",))
    c.expects("ready", flags=["No HVAC permit linked"])
    c = new("T16", "electrical permit with no Final yet")
    e = c.link("electrical", finals=())
    c.trades(skip=("electrical",))
    c.expects("waiting", ["Electric %s: no Final result yet" % e])
    c = new("T17", "a related record with no category")
    c.link(None, category="", finals=("Failed",))
    c.trades()
    c.expects("waiting", ["Verify incomplete related records"], ["Some related records could not be read"])
    c = new("T18", "a related record with no number, and no plumbing linked")
    c.link("electrical", alt="")
    c.trades(skip=("plumbing",))
    # An unreadable record may be the missing trade, so no "not linked" flag.
    c.expects("waiting", ["Verify incomplete related records"], ["Some related records could not be read"])
    c = new("T19", "trade category in lower case")
    c.link(None, category="new electrical")
    c.trades(skip=("electrical",))
    c.expects("ready")
    c = new("T20", "trade category with a doubled space, its Final failed")
    e = c.link(None, category="New  Electrical", finals=("Failed",))
    c.trades(skip=("electrical",))
    c.expects("waiting", ["Electric %s: latest Final Failed" % e])
    # 7.45: staff treat a plain "Electrical", "Plumbing" or "HVAC" record
    # the same as a "New ..." one.
    c = new("T27", "trade categories without \"New\"")
    c.link(None, category="Electrical")
    c.link(None, category="Plumbing")
    c.link(None, category="hvac")
    c.expects("ready")
    c = new("T28", "plain Electrical permit with its Final failed")
    e = c.link(None, category="Electrical", finals=("Failed",))
    c.trades(skip=("electrical",))
    c.expects("waiting", ["Electric %s: latest Final Failed" % e])
    c = new("T21", "the same plumbing link entered twice")
    c.trades()
    c.rows["XAPP2REF"].append(list(c.rows["XAPP2REF"][-1]))
    c.expects("ready")
    # 7.30 (CO2 review): a reopened task lists the permit again; an old open
    # row that is not active does not.
    c = new("R12", "certificate task completed, then reopened (active again)")
    c.task("Certificate of Occupancy", "Issued", "N", "Y", "2026-11-30").trades()
    c.expects("ready", flags=["Certificate task was reopened"], row={"CoTaskReopened": "Y", "CoTaskActive": "Y"})
    c = new("R13", "completed task beside an old open row that is not active", base=False)
    c.permit().issued().paid().final("Approved").trades()
    c.task("Certificate of Occupancy", "Issued", "N", "Y", "2026-11-30").co_task(lv1="N")
    c.expects(listed=False)
    c = new("R14", "reopened with no COO1 fee: clean-up, still flagged", base=False)
    c.permit().issued().final("Approved").trades()
    c.task("Certificate of Occupancy", "Issued", "N", "Y", "2026-11-30").co_task()
    c.expects("cleanup", reason="No certificate fee", flags=["Certificate task was reopened"])
    # 7.30 (CO2 review): a negative invoiced line (a credit) is never the fee
    # and never pays; before, its empty payment sum "covered" it.
    c = new("F18", "negative invoiced line beside an unpaid one", base=False)
    c.permit().issued().co_task().fee(amount=-100).fee().final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"], row={"FeeState": "INVOICED", "FeePaid": "N"})
    c = new("F19", "only a negative invoiced line", base=False)
    c.permit().issued().co_task().fee(amount=-100).final("Approved").trades()
    c.expects("cleanup", reason="Certificate fee voided or credited", row={"FeeState": "OTHER", "FeePaid": "N"})
    c = new("F20", "an invoiced line with no amount is the fee, never paid", base=False)
    c.permit().issued().co_task().fee(amount=None, payments=(100,)).final("Approved").trades()
    c.expects("waiting", ["Certificate fee not paid"], row={"FeeState": "INVOICED", "FeePaid": "N"})
    c = new("F21", "negative invoiced line, no task: not listed", base=False)
    c.permit().issued().fee(amount=-100).final("Approved").trades()
    c.expects(listed=False)
    c = new("F22", "a paid line beside a negative one is enough", base=False)
    c.permit().issued().co_task().fee(amount=-100).paid().final("Approved").trades()
    c.expects("ready", row={"FeePaid": "Y"})
    return cases


# Seeded combinations: independent parts, each with its own expected items.
FEES = {
    "paid": (lambda c: c.paid(), [], None),
    "split": (lambda c: c.fee(payments=(30, 70)), [], None),
    "unpaid": (lambda c: c.fee(), ["Certificate fee not paid"], None),
    "partial": (lambda c: c.fee(payments=(99,)), ["Certificate fee not paid"], None),
    "credited": (lambda c: c.fee(payments=(100, -40)), ["Certificate fee not paid"], None),
    "none": (lambda c: c, [], "No certificate fee"),
    "new": (lambda c: c.fee("NEW"), [], "Certificate fee assessed, not invoiced"),
    "voided": (lambda c: c.fee("VOIDED", payments=(100,)), [], "Certificate fee voided or credited"),
}
FINALS = {
    "approved": (lambda c: c.final("Approved"), []),
    "failed": (lambda c: c.final("Approved", "2026-10-01T10:00:00").final("Failed"), ["Building: latest Final Failed"]),
    "none": (lambda c: c, ["Building: no Final result yet"]),
    "tie": (lambda c: c.final("Failed", num=c.act + 1).final("CO Approved Open", num=c.act + 2), []),
}
FIRES = {
    "approved": (lambda c: c.fire("Approved"), [], []),
    "pending": (lambda c: c.fire("Pending", "Y", "N"), ["Fire Inspection not approved (Pending)"], []),
    "none": (lambda c: c, [], ["No Fire Inspection task"]),
    "conflict": (lambda c: c.fire("Approved").fire(None, "Y", "N"), [], ["Another Fire Inspection task is not approved"]),
}


def _trade_part(c, trade, kind):
    lab, noun = TRADES[trade][1], TRADES[trade][2]
    if kind == "approved":
        c.link(trade)
        return [], []
    if kind == "missing":
        return [], ["No %s permit linked" % noun]
    if kind == "failed":
        e = c.link(trade, finals=("Failed",))
        return ["%s %s: latest Final Failed" % (lab, e)], []
    if kind == "void":
        e = c.link(trade, status="Void")
        return ["%s %s: Void, cannot be finished" % (lab, e)], ["%s permit %s is Void" % (lab, e)]
    if kind == "two":
        c.link(trade)
        e = c.link(trade, finals=("Approved", "Failed"))
        return ["%s %s: latest Final Failed" % (lab, e)], []
    if kind == "nofinal":
        e = c.link(trade, finals=())
        return ["%s %s: no Final result yet" % (lab, e)], []
    raise ValueError(kind)


TRADE_KINDS = ("approved", "approved", "approved", "missing", "failed", "void", "two", "nofinal")


def combo_cases(start):
    rnd = random.Random(COMBO_SEED)
    cases = []
    for i in range(COMBOS):
        n = start + i
        prefix = rnd.choice(("BLDNRC", "BLDNCC"))
        fee, final = rnd.choice(sorted(FEES)), rnd.choice(sorted(FINALS))
        fire = rnd.choice(sorted(FIRES)) if prefix == "BLDNCC" else None
        kinds = {t: rnd.choice(TRADE_KINDS) for t in TRADES}
        c = Case(n, "M%03d" % (i + 1), "combination: fee %s, Final %s, Fire %s, trades %s" % (
            fee, final, fire or "-", ", ".join("%s %s" % kv for kv in sorted(kinds.items()))), prefix)
        c.permit().issued("2026-%02d-15T09:00:00" % rnd.randint(1, 11)).co_task()
        apply_fee, open_, reason = FEES[fee]
        apply_fee(c)
        open_, flags = list(open_), []
        apply_final, more = FINALS[final]
        apply_final(c)
        open_ += more
        if fire:
            apply_fire, more, more_flags = FIRES[fire]
            apply_fire(c)
            open_ += more
            flags += more_flags
        for trade in TRADES:
            more, more_flags = _trade_part(c, trade, kinds[trade])
            open_ += more
            flags += more_flags
        if reason:
            c.expects("cleanup", reason=reason)
        else:
            c.expects("waiting" if open_ else "ready", open_, flags)
        cases.append(c)
    return cases


def review_cases():
    """Keep the original combination keys stable as the audit grows."""
    task = "Certificate of Occupancy"
    for n, (cid, label, done, active, flag) in enumerate((
        ("R15", "active predates completion", "2026-12-02", "2026-12-01", "N"),
        ("R16", "equal dates", "2026-12-01", "2026-12-01", "N"),
        ("R17", "undated completion beside older dated completion", None, "2026-12-01", "N"),
        ("R18", "undated active task", "2026-12-01", None, "N"),
        ("R19", "later active task missing completion flag", "2026-12-01", "2026-12-02", None),
        ("R20", "no fee, uncertain reopening", "2026-12-02", "2026-12-01", "N"),
    ), 1001):
        c = Case(n, cid, label).permit().issued().final("Approved")
        if cid != "R20":
            c.paid()
        c.trades()
        c.task(task, "Issued", "N", "Y", "2026-11-30").task(task, "Issued", "N", "Y", done)
        c.task(task, None, "Y", flag, active)
        yield c.expects("waiting", ["Verify certificate task order in Accela"], row={"CoTaskReopened": "U"})

    c = ready_base(1007, "T22", "leading space on expired trade")
    e = c.link("electrical", status=" Expired")
    c.trades(skip=("electrical",))
    yield c.expects("waiting", ["Electric %s: Expired, cannot be finished" % e],
                    ["Electric permit %s is Expired" % e])
    c = ready_base(1008, "T23", "line break in failed electrical category")
    e = c.link("electrical", category="New\r\nElectrical", finals=("Failed",))
    c.trades(skip=("electrical",))
    yield c.expects("waiting", ["Electric %s: latest Final Failed" % e])
    c = ready_base(1009, "T24", "extra whitespace in building and trade approvals")
    c.final("CO  Approved Open", day="2026-11-05")
    c.link("electrical", category="new\tElectrical", finals=(" CO  Approved Closed",))
    c.trades(skip=("electrical",))
    yield c.expects("ready")
    for n, field in enumerate(({"category": "New|Electrical"}, {"status": "Expired~Approved"}), 1):
        c = ready_base(1009 + n, "T%d" % (24 + n), "wire delimiter in related record")
        c.link("electrical", **field)
        c.trades(skip=("electrical",))
        yield c.expects("waiting", ["Verify incomplete related records"], ["Some related records could not be read"])


def survey_cases():
    """Rules the first cases left out (the decision coverage survey); their
    own numbers, so the keys above stay the same."""
    def base(n, cid, title, prefix="BLDNRC", status="Issued"):
        return Case(n, cid, title, prefix).permit(status).issued()

    c = base(1021, "R21", "parent record status spelled VOIDED", status="Voided").co_task().paid().final("Approved")
    c.trades()
    yield c.expects(listed=False)
    c = base(1022, "R22", "active certificate task with no completion flag, no fee: clean-up")
    c.co_task(lv2=None).final("Approved").trades()
    yield c.expects("cleanup", reason="No certificate fee", row={"CoTaskActive": "Y", "CoTaskReopened": "N",
                                                          "CoTaskStart": "2026-11-20T08:00:00"}, days=30,
                    start_from="track")
    c = base(1023, "R23", "two open certificate tasks: the active one is shown, not the newer inactive one")
    c.paid().final("Approved").trades()
    c.task("Certificate of Occupancy", "In Review", "Y", "N", "2026-11-20", start="2026-11-20T08:00:00")
    c.task("Certificate of Occupancy", "Note", "N", "N", "2026-12-10")
    yield c.expects("ready", row={"CoTaskStatus": "In Review", "CoTaskActive": "Y"}, days=30)
    # 7.46: with equal status dates the latest known start decides, then the
    # higher step; the status and start shown are that task's own.
    c = base(1030, "R24", "two active certificate tasks, same status date: the later start, with its own status")
    c.paid().final("Approved").trades()
    c.task("Certificate of Occupancy", "Pending", "Y", "N", "2026-12-01", start="2026-11-27T09:00:00")
    c.task("Certificate of Occupancy", "In Review", "Y", "N", "2026-12-01", start="2026-11-20T09:00:00", step=9)
    yield c.expects("ready", row={"CoTaskStatus": "Pending", "CoTaskStart": "2026-11-27T09:00:00"}, days=19,
                    start_from="track")
    c = base(1031, "R25", "two active certificate tasks tied without a start: the higher step, 10 over 9 (numbers)")
    c.paid().final("Approved").trades()
    c.task("Certificate of Occupancy", "In Review", "Y", "N", "2026-12-01", step=9)
    c.task("Certificate of Occupancy", "Pending", "Y", "N", "2026-12-01", step=10)
    yield c.expects("ready", row={"CoTaskStatus": "Pending"}, days=19)
    c = base(1032, "R26", "two active certificate tasks: the later status date is read, though the other started later")
    c.paid().final("Approved").trades()
    c.task("Certificate of Occupancy", "Pending", "Y", "N", "2026-12-03", start="2026-11-20T09:00:00")
    c.task("Certificate of Occupancy", "In Review", "Y", "N", "2026-12-01", start="2026-11-27T09:00:00")
    yield c.expects("ready", row={"CoTaskStatus": "Pending", "CoTaskStart": "2026-11-20T09:00:00"}, days=17,
                    start_from="track")
    # 7.78: the status date, person and comment are the shown task's own, and a
    # status decides nothing about the card.
    c = base(1033, "R27", "the active certificate task's status, date, person and comment, not the completed or fire task's")
    c.paid().final("Approved").trades()
    c.task("Certificate of Occupancy", "In Process", "Y", "N", "2026-12-15", start="2026-12-14T09:00:00", by=("Sam", "Test"),
           comment="Waiting for the synthetic easement")
    c.task("Certificate of Occupancy", "Note", "N", "N", "2026-12-18", by=("Pat", "Example"), comment="Not this comment")
    yield c.expects("ready", row={"CoTaskStatus": "In Process", "CoTaskStatusDate": "2026-12-15", "CoTaskBy": "Sam Test",
                                  "CoTaskComment": "Waiting for the synthetic easement"}, days=5)
    c = base(1034, "R28", "nothing open and the task at No CoO Required: clean-up")
    c.paid().final("Approved").trades()
    c.task("Certificate of Occupancy", "No CoO Required", "Y", "N", "2026-12-15", start="2026-12-14T09:00:00", by=None)
    yield c.expects("cleanup", reason="No CoO Required", row={"CoTaskStatus": "No CoO Required", "CoTaskBy": "", "CoTaskComment": ""}, days=5)
    # 7.81 (D-117): the other settled statuses, one spelled another way, one on
    # a task that is not active; then the statuses that are not settled.
    for n, cid, status, lv1, group in ((1071, "R30", "Issued", "Y", "cleanup"), (1072, "R31", " closed", "Y", "cleanup"),
                                       (1073, "R32", "Void", "N", "cleanup"), (1074, "R33", "Partial CoO Issued", "Y", "ready"),
                                       (1075, "R34", "Expired Permit", "Y", "ready")):
        c = base(n, cid, "nothing open and the certificate task at %s: %s" % (status.strip(), group))
        c.paid().final("Approved").trades()
        c.task("Certificate of Occupancy", status, lv1, "N", "2026-12-15", start="2026-12-14T09:00:00", by=None)
        yield c.expects(group, reason=status.strip() if group == "cleanup" else None, days=5)
    c = base(1076, "R35", "the task at No CoO Required and the fee not paid: still waiting")
    c.fee(payments=()).final("Approved").trades()
    c.task("Certificate of Occupancy", "No CoO Required", "Y", "N", "2026-12-15", start="2026-12-14T09:00:00", by=None)
    yield c.expects("waiting", ["Certificate fee not paid"], days=6)
    c = base(1077, "R36", "the task at No CoO Required and no fee: clean-up for the fee")
    c.final("Approved").trades()
    c.task("Certificate of Occupancy", "No CoO Required", "Y", "N", "2026-12-15", start="2026-12-14T09:00:00", by=None)
    yield c.expects("cleanup", reason="No certificate fee", days=6)
    # 7.81: not ready, so the wait counts from the task start, not from its status.
    c = base(1035, "R29", "a permit still waiting counts from the task start, whatever its task's status date")
    c.paid().trades()
    c.task("Certificate of Occupancy", "In Process", "Y", "N", "2026-12-15", start="2026-12-01T09:00:00", by=None)
    yield c.expects("waiting", ["Building: no Final result yet"], row={"CoTaskStatusDate": "2026-12-15"}, days=19)
    c = base(1024, "F26", "a payment with no record status counts").co_task().fee(payments=((100, None),))
    c.final("Approved").trades()
    yield c.expects("ready", row={"FeePaid": "Y"})
    c = base(1025, "F27", "the only assessed line is inactive").co_task().fee("NEW", rec="I").final("Approved")
    c.trades()
    yield c.expects("cleanup", reason="No certificate fee", row={"FeeState": "NONE"})
    c = base(1026, "F28", "the only voided line is inactive").co_task().fee("VOIDED", rec="I").final("Approved")
    c.trades()
    yield c.expects("cleanup", reason="No certificate fee", row={"FeeState": "NONE"})
    c = base(1027, "F29", "invoiced at zero and no certificate task: listed for the fee").fee(amount=0)
    c.final("Approved").trades()
    yield c.expects("ready", row={"FeeState": "INVOICED", "FeePaid": "Y", "CoTaskActive": "N"}, days=202,
                    start_from="")
    c = base(1028, "X08", "Fire approved twice: the later approval and its inspector are shown", "BLDNCC")
    c.co_task().paid().final("Approved").trades()
    c.task("Fire Inspection", "Approved", "N", "Y", "2026-11-05T10:00:00", by=("Sam", "Test"))
    c.task("Fire Inspection", "Approved", "N", "Y", "2026-11-25T10:00:00", by=("Alex", "Sample"))
    yield c.expects("ready", row={"FireApproved": "Y", "FireDate": "2026-11-25T10:00:00",
                                  "FireInspector": "Alex Sample"})
    c = base(1029, "B13", "a later Final of another agency on the same record ids is not this permit's")
    c.co_task().paid().final("Approved").trades()
    c.final("Failed", "2026-12-05T10:00:00", ids=("OTHERTOWN",) + c.ids[1:])
    yield c.expects("ready", row={"FinalResult": "Approved"})


def reopened_cases():
    """D-30 (the maintainer, December 21, 2026): a certificate task completed
    before, with no start date, has no estimated start. The step before it was
    finished for its first run, so that date is old. One never completed keeps
    the estimate. Whether it was completed before is a completed certificate
    task on the permit (CoTaskReopened Y or U)."""
    task, flag = "Certificate of Occupancy", ["Certificate task was reopened"]

    def base(n, cid, title):
        c = Case(n, cid, title).permit().issued().final("Approved")
        c.trades()
        return c.task("Inspection", "Complete", "N", "Y", "2026-11-02T15:00:00")
    # The November example: inspections finished on 2 November, certificate
    # issued on the 30th, task reopened on 14 December. The estimate said it
    # had been active for 48 days, since 2 November.
    before = {"CoTaskStart": "2026-11-02T15:00:00", "CoTaskStartFrom": "P"}
    c = base(1041, "N01", "November: completed on the 30th, reopened on 14 December, no start date").paid()
    c.task(task, "Issued", "N", "Y", "2026-11-30").task(task, None, "Y", "N", "2026-12-14")
    yield c.expects("ready", flags=flag, row=dict(before, CoTaskReopened="Y"), days="none", start_from="")
    c = base(1042, "N02", "completed before, and which came last is not clear, no start date").paid()
    c.task(task, "Issued", "N", "Y", "2026-11-30").task(task, None, "Y", "N", None)
    yield c.expects("waiting", ["Verify certificate task order in Accela"], row=dict(before, CoTaskReopened="U"),
                    days="none", start_from="")
    c = base(1043, "N03", "the same permit, never completed: the estimate stays").paid()
    c.task(task, None, "Y", "N", "2026-12-14")
    yield c.expects("ready", row=dict(before, CoTaskReopened="N"), days=48, start_from="previous")
    c = base(1044, "N04", "reopened, with the start date Accela records").paid()
    c.task(task, "Issued", "N", "Y", "2026-11-30").task(task, None, "Y", "N", "2026-12-14", start="2026-12-14T09:00:00")
    yield c.expects("ready", flags=flag, row={"CoTaskStart": "2026-12-14T09:00:00", "CoTaskStartFrom": "T"}, days=6,
                    start_from="track")
    c = base(1045, "N05", "reopened with no fee and no start date: clean-up, no estimate")
    c.task(task, "Issued", "N", "Y", "2026-11-30").task(task, None, "Y", "N", "2026-12-14")
    yield c.expects("cleanup", reason="No certificate fee", flags=flag, row=before, days="none", start_from="")
    # The row's comment is folded after its start: the reason for the missing
    # date must be in the part that shows.
    c = Case(1046, "N06", "reopened with no start date, and three trades with no Final: a long comment")
    c.permit().issued().final("Approved").task("Inspection", "Complete", "N", "Y", "2026-11-02T15:00:00").paid()
    missing = ["%s %s: no Final result yet" % (word, c.link(trade, finals=()))
               for trade, word in (("electrical", "Electric"), ("hvac", "HVAC"), ("plumbing", "Plumbing"))]
    c.task(task, "Issued", "N", "Y", "2026-11-30").task(task, None, "Y", "N", "2026-12-14")
    yield c.expects("waiting", missing, flags=flag, row=dict(before, CoTaskReopened="Y"), days="none", start_from="")
    # 7.87 (D-126): a permit issued again; its Permit Issuance task is completed as Re-Issue Permit.
    c = Case(1990, "N07", "issued again: the task says Re-Issue Permit").permit()
    c.task("Permit Issuance", "Re-Issue Permit", "N", "Y", "2026-06-01T09:00:00").final("Approved").trades()
    yield c.co_task().paid().expects("ready")


def order_cases():
    """Which row the query reads when a permit has several (TRIAL-53). The
    reviews of the page trust these orders; each case has the other row look
    right to a query that picks by anything else."""
    def base(n, cid, title, prefix="BLDNRC", final="Approved"):
        c = Case(n, cid, title, prefix).permit().issued().paid()
        return c.final(final) if final else c

    def trade(n, cid, title, *finals):
        c = base(n, cid, title).co_task()
        number = c.link("electrical", finals=())
        for status, day, num in finals:
            c.final(status, day, num=num, ids=(AGENCY, "99CHD", "00000", "%05d01" % n))
        c.trades(skip=("electrical",))
        return c, number
    old, new = "2026-10-10T10:00:00", "2026-11-10T10:00:00"
    # Inspections are numbered when they are requested, not when they are done.
    c = base(1047, "W01", "the later Final has the lower number: the permit", final=None).co_task()
    c.final("Approved", old, num=900).final("Failed", new, num=800).trades()
    yield c.expects("waiting", ["Building: latest Final Failed"], row={"FinalResult": "Failed", "FinalDate": new})
    c = base(1048, "W02", "the later Final has the lower number and is approved: the permit", final=None).co_task()
    c.final("Failed", old, num=900).final("Approved", new, num=800).trades()
    yield c.expects("ready", row={"FinalResult": "Approved", "FinalDate": new})
    c, e = trade(1049, "W03", "the later Final has the lower number: a trade permit", ("Approved", old, 900), ("Failed", new, 800))
    yield c.expects("waiting", ["Electric %s: latest Final Failed" % e])
    c, e = trade(1050, "W04", "the later Final has the lower number and is approved: a trade permit",
                 ("Failed", old, 900), ("Approved", new, 800))
    yield c.expects("ready")
    # On one date the higher number is the later request.
    c = base(1051, "W05", "two Finals on one date: the higher number, the permit", final=None).co_task()
    c.final("Failed", new, num=900).final("Approved", new, num=800).trades()
    yield c.expects("waiting", ["Building: latest Final Failed"], row={"FinalResult": "Failed"})
    c, e = trade(1052, "W06", "two Finals on one date: the higher number, a trade permit", ("Failed", new, 900), ("Approved", new, 800))
    yield c.expects("waiting", ["Electric %s: latest Final Failed" % e])

    # Fire: an approved task first, then the latest status date, then
    # by status, last name and first name.
    def fire(n, cid, title, *tasks):
        c = base(n, cid, title, "BLDNCC").co_task()
        for status, day, by in tasks:
            c.task("Fire Inspection", status, "N", "Y", day, by=by)
        c.trades()
        return c
    another = ["Another Fire Inspection task is not approved"]   # D-83: the approved one counts, whatever the dates
    pat, sam = ("Pat", "Example"), ("Sam", "Test")
    c = fire(1053, "W07", "Fire approved after a correction", ("Correction Notice", old, pat), ("Approved", new, sam))
    yield c.expects("ready", flags=another, row={"FireStatus": "Approved", "FireDate": new, "FireInspector": "Sam Test"})
    c = fire(1054, "W08", "Fire approved and not approved on one date", ("Approved", new, pat), ("Correction Notice", new, sam))
    yield c.expects("ready", flags=another, row={"FireStatus": "Approved", "FireInspector": "Pat Example"})
    c = fire(1055, "W09", "two Fire tasks not approved on one date: by status", ("Pending", new, pat), ("Correction Notice", new, sam))
    yield c.expects("waiting", ["Fire Inspection not approved (Correction Notice)"],
                    row={"FireStatus": "Correction Notice", "FireInspector": "Sam Test"})
    c = fire(1056, "W10", "two Fire tasks alike: by last name", ("Approved", new, ("Ann", "Test")), ("Approved", new, ("Sam", "Example")))
    yield c.expects("ready", row={"FireStatus": "Approved", "FireInspector": "Sam Example"})
    c = fire(1057, "W11", "two Fire tasks alike with one last name: by first name", ("Approved", new, sam), ("Approved", new, ("Ann", "Test")))
    yield c.expects("ready", row={"FireStatus": "Approved", "FireInspector": "Ann Test"})

    c = Case(1058, "W12", "issued twice: the later date").permit().issued(new).issued(old).paid().final("Approved").co_task()
    c.trades()
    yield c.expects("ready", row={"IssuedDate": new})
    # The same status date, start date and step.
    c = base(1059, "W13", "two active certificate tasks alike: by status text").co_task("Pending").co_task("Assigned")
    c.trades()
    yield c.expects("ready", row={"CoTaskStatus": "Assigned"})
    c = fire(1060, "W14", "Fire not approved after an approval: the approval counts", ("Approved", old, pat), ("Correction Notice", new, sam))
    yield c.expects("ready", flags=another, row={"FireStatus": "Approved", "FireDate": old, "FireInspector": "Pat Example"})
    c = fire(1061, "W15", "two Fire tasks not approved: the later one", ("Correction Notice", old, pat), ("Pending", new, sam))
    yield c.expects("waiting", ["Fire Inspection not approved (Pending)"], row={"FireDate": new, "FireInspector": "Sam Test"})


def all_cases():
    hand = hand_cases()
    return hand + combo_cases(len(hand) + 1) + list(review_cases()) + list(survey_cases()) + list(reopened_cases()) + \
        list(order_cases())


def load(db, cases, seed=0):
    """Insert every case's rows. seed 0: in order; otherwise shuffled, with
    some rows repeated (a duplicated task, link, Final or Fire task)."""
    rows = [(t, r) for c in cases for t, rs_ in c["rows"].items() for r in rs_]
    if seed:
        rnd = random.Random(seed)
        extra = [(t, r) for t, r in rows if t in ("GPROCESS", "XAPP2REF", "G6ACTION") and rnd.random() < 0.15]
        rows = rows + extra
        rnd.shuffle(rows)
    for table, row in rows:
        db.execute("INSERT INTO %s VALUES (%s)" % (table, ",".join("?" * len(row))), row)


def answer_rows(cases, seed=0):
    db = co_sqlite.connect()
    try:
        load(db, cases, seed)
        return co_sqlite.rows(db, rs.CO_SQL)
    finally:
        db.close()


def answer_xml(rows):
    """The server's XML for these rows (omit_null: no attribute for NULL)."""
    out = ['<?xml version="1.0" encoding="utf-8"?>',
           '<!-- Synthetic Certificate of Occupancy decision cases (tools/make_co_cases.py). Fake values only. -->',
           '<Report xmlns="DashboardCertificates" Name="DashboardCertificates" DashboardSource="database"'
           # 7.30: the database writer lists every column it returned.
           ' DashboardColumns=%s>' % quoteattr(" ".join(rows[0]) if rows else "") +
           '<Certificates><Details_Collection>']
    for row in rows:
        attrs = "".join(" %s=%s" % (k, quoteattr(_text(v))) for k, v in row.items() if v is not None)
        out.append("<Details%s />" % attrs)
    out.append("</Details_Collection></Certificates></Report>")
    return "\n".join(out) + "\n"


def _text(v):
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v)


def build():
    cases = [c.data() for c in all_cases()]
    doc = {"note": "Synthetic CO2 decision cases (tools/make_co_cases.py). Expected results are written by hand "
                   "from the maintainer's rules; the combinations join hand-written parts.",
           "combo_seed": COMBO_SEED, "cases": cases}
    # One case per line, so a changed case is a one-line diff.
    head = json.dumps({k: v for k, v in doc.items() if k != "cases"}, sort_keys=True)[:-1]
    text = head + ', "cases": [\n' + ",\n".join(
        json.dumps(c, sort_keys=True, separators=(",", ":")) for c in cases) + "\n]}\n"
    return text, answer_xml(answer_rows(cases))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="fail if the fixtures are out of date")
    args = ap.parse_args(argv)
    cases_text, answer = build()
    stale = []
    for path, text in ((CASES_PATH, cases_text), (ANSWER_PATH, answer)):
        try:
            with open(path, encoding="utf-8", newline="") as fh:
                same = fh.read() == text
        except FileNotFoundError:
            same = False
        if args.check:
            if not same:
                stale.append(os.path.relpath(path, ROOT))
        elif not same:
            with open(path, "w", encoding="utf-8", newline="\n") as fh:
                fh.write(text)
    if stale:
        sys.stderr.write("Out of date: %s. Run python tools/make_co_cases.py\n" % ", ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
