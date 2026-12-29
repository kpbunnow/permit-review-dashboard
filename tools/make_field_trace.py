#!/usr/bin/env python3
"""QC1: follow every field of every registered database query (dev-only).

tests/fixtures/field_trace.json is written by hand: for each query, each
column it returns, the table cell it must come from and where staff see it.
This script builds two synthetic permits (A and B) per query in which EVERY
table cell holds its own marker (a unique word, date, telephone number,
email or number), runs the real SQL through the SQLite emulator, and writes
tests/fixtures/field_trace_answers.json: the answer as the server writes it,
and the value each field must have for each permit, worked out from the hand
written table alone and never from the answer.

    python tools/make_field_trace.py            # rewrite the answers
    python tools/make_field_trace.py --check    # are they current?

tests/test_field_trace.py checks the queries (and the two arrival views,
which the server reads); tests/js/field-trace.test.js follows the same
values through the page. Synthetic values only.
"""

import argparse
import datetime
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [p for p in (ROOT, os.path.join(ROOT, "tools")) if p not in sys.path]

import co_sqlite                  # noqa: E402
import decision_cases as dc       # noqa: E402
import make_arrival_cases         # noqa: E402
import make_contact_cases         # noqa: E402
import make_intake_cases          # noqa: E402
import make_issuance_cases        # noqa: E402
import make_issued_cases          # noqa: E402
import make_review_cases          # noqa: E402
import make_site_plan_cases as sp  # noqa: E402
import report_scripts as rs       # noqa: E402
import site_plan_approvals        # noqa: E402
import sql_emulate                # noqa: E402

FIX = os.path.join(ROOT, "tests", "fixtures")
TRACE_PATH = os.path.join(FIX, "field_trace.json")
ANSWERS_PATH = os.path.join(FIX, "field_trace_answers.json")
NOW = "2099-03-18 09:00:00"
DAY = "2099-03-18"
PERMITS = ("a", "b")

# Every table any query reads, with the columns the case generators know plus
# the few only this script needs (the whole street address, the history rows).
EXTRA = {
    "B3ADDRES": "B1_HSE_NBR_END, B1_UNIT_TYPE, B1_SITUS_CITY, B1_SITUS_STATE, B1_SITUS_ZIP",
    "GPROCESS_HISTORY": "RELATION_SEQ_ID, SD_STP_NUM, SD_APP_DES, REC_DATE, G6_ISS_FNAME, G6_ISS_LNAME",
    "B3PARCEL": ", ".join(site_plan_approvals.KEY) + ", B1_PARCEL_NBR, REC_STATUS",
}


def _tables():
    out, numeric = {}, {"L1_ADDRESS_NBR"}
    modules = (make_issuance_cases, make_intake_cases, make_issued_cases, make_contact_cases, co_sqlite,
               make_review_cases, sp, make_arrival_cases)
    for m in modules:
        tables = getattr(m, "TABLES", None) or {t: ", ".join(c) for t, c in m.COLUMNS.items()}
        for table, columns in list(tables.items()):
            known = out.setdefault(table, [])
            known.extend(c for c in columns.split(", ") if c not in known)
        numeric |= set(m.NUMERIC)
    for table, columns in EXTRA.items():
        known = out.setdefault(table, [])
        known.extend(c for c in columns.split(", ") if c not in known)
    for table, columns in sp.COPY_TABLES.items():
        out.setdefault(table, columns.split(", "))
    return out, numeric


TABLES, NUMERIC = _tables()
ORG = ["AGENCY_CODE", "BUREAU_CODE", "DIVISION_CODE", "SECTION_CODE", "GROUP_CODE", "OFFICE_CODE"]
# Kept short because the real column is one character or a code.
FLAGS = {"REC_STATUS": "A"}
ACTIVE = dict(SD_CHK_LV1="Y", SD_CHK_LV2="N")
DONE = dict(SD_CHK_LV1="N", SD_CHK_LV2="Y")
RECORD = dict(B1_PER_GROUP="Permitting", B1_PER_TYPE="Building", B1_APPL_CLASS="COMPLETE")
# One task may be assigned to one department and acted on by another.
STAFFED = {"ASGN_" + c: "ASG{p}" for c in ORG}
STAFFED.update({"SD_" + c: "ACT{p}" for c in ORG})


def dept(code):
    return ("G3DPTTYP", dict({"R3_" + c: code + "{p}" for c in ORG}, SERV_PROV_CODE=dc.AGENCY))


ASSIGNED_DEPT, ACTION_DEPT = dept("ASG"), dept("ACT")
APPLICANT = ("B3CONTACT", dict(B1_CONTACT_TYPE="Applicant", B1_END_DATE=None))
APP_CONTACT = {"ask_name": ("BCHCKBOX", dict(B1_CHECKBOX_DESC="Contact Person")),
               "ask_phone": ("BCHCKBOX", dict(B1_CHECKBOX_DESC="Telephone Number", B1_CHECKLIST_COMMENT="phone")),
               "ask_email": ("BCHCKBOX", dict(B1_CHECKBOX_DESC="Email", B1_CHECKLIST_COMMENT="email"))}
ISSUED = ("GPROCESS", dict(DONE, SD_PRO_DES="Permit Issuance", SD_APP_DES="Issued"))
CONTACT_ROWS = dict({"pro": ("B3CONTRA", dict(B1_PRINT_FLAG="Y")), "person": ("B3CONTACT", dict(B1_END_DATE=None))},
                    **APP_CONTACT)
ONE_TASK = dict(SD_PRO_DES="Plan Review", SD_STP_NUM=7, RELATION_SEQ_ID=70)
CO_TASK = ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Certificate of Occupancy", SD_STP_NUM=90))
VISIT = dict(G6_ACT_DD=DAY + " 08:00:00", B1_PER_TYPE="Building")


def history_sql():
    """HISTORY_SQL with its one local variable (@bounded) written where it is
    read: the emulator binds only DECLARE @d date = ?."""
    m = re.search(r"DECLARE @bounded varchar\(1\) = (CASE .*? END);\n", rs.HISTORY_SQL)
    if not m or rs.HISTORY_SQL.count("@bounded") != 2:
        raise ValueError("HISTORY_SQL no longer declares @bounded once and reads it once")
    return rs.HISTORY_SQL.replace(m.group(0), "").replace("@bounded", m.group(1))


def world(prefix, sql, rows, record=None, **more):
    """One query's two permits. rows: {row name: (table, {column: fixed
    value})}; every column not named gets its own marker."""
    rows = dict({"permit": ("B1PERMIT", dict(RECORD, B1_ALT_ID=prefix + "-2099-0000{n}", **(record or {}))),
                 "detail": ("BPERMIT_DETAIL", dict(B1_CLOSED_DATE=None)), "work": ("BWORKDES", {}),
                 "addr": ("B3ADDRES", dict(B1_PRIMARY_ADDR_FLG="Y"))}, **rows)
    return dict({"sql": sql, "rows": rows}, **more)


def places_rows():
    """A Site Plan record and the building plan permit at its place: the same
    address and parcels, written the same, under a key of the permit's own."""
    key = dict(B1_PER_ID2="3000{n}", B1_PER_ID3="4000{n}")
    parts = ("B1_HSE_NBR_START", "B1_HSE_NBR_END", "B1_HSE_FRAC_NBR_START", "B1_STR_DIR", "B1_STR_NAME", "B1_STR_SUFFIX",
             "B1_STR_SUFFIX_DIR", "B1_UNIT_TYPE", "B1_UNIT_START", "B1_SITUS_CITY", "B1_SITUS_STATE", "B1_SITUS_ZIP")
    owned = {t: ("XPARADDR", dict(SOURCE_SEQ_NBR=155, L1_ADDRESS_NBR="{%s.L1_ADDRESS_NBR}" % a)) for t, a in (("lot", "addr"), ("plan_lot", "plan_addr"))}
    owned["lot"][1]["L1_PARCEL_NBR"] = "0709123401{n}2"
    owned["plan_lot"][1]["L1_PARCEL_NBR"] = "{lot.L1_PARCEL_NBR}"
    return dict({
        "task": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Plan Commission", SD_APP_DES="In Review")),
        "addr": ("B3ADDRES", dict(B1_HSE_NBR_START="41{n}", B1_HSE_NBR_END="43{n}", B1_HSE_FRAC_NBR_START="1/{n}", B1_SITUS_ZIP="5370{n}")),
        "parcel": ("B3PARCEL", dict(B1_PARCEL_NBR="0709123402{n}2")),
        "plan": ("B1PERMIT", dict(RECORD, B1_ALT_ID="BLDNRC-2099-0000{n}", B1_APPL_STATUS="Issued", **key)),
        "plan_addr": ("B3ADDRES", dict(key, **{c: "{addr.%s}" % c for c in parts})),
        "plan_parcel": ("B3PARCEL", dict(key, B1_PARCEL_NBR="{parcel.B1_PARCEL_NBR}")),
        "review": ("GPROCESS", dict(DONE, **dict(key, SD_PRO_DES="Plan Review", SD_APP_DES="Approved", G6_STAT_DD="-1"))),
        "plan_work": ("BWORKDES", key)}, **owned)


def worlds():
    """Each registered query's synthetic tables ("query:case" is a second set
    of permits for the same query). Values fixed here are the
    ones the query filters on; "+N"/"-N" is a day before or after today where
    the query compares dates."""
    copy_rows = {
        "task": ("PL_LAND_WORKFLOW", dict(RECORD_ID="LNDUSE-2099-0000{n}", T_ID1="99QC{p}", T_ID2="2000{n}", T_ID3="1000{n}",
                                          RECORD_STATUS="In Review", TASK_IS_ACTIVE="Y", TASK_IS_COMPLETE="N",
                                          PARENT_TASK_NO="Site Plan Review Process", STEPORDER="1", AGENCY_ID="MADISON")),
        "people": ("PL_LNDUSE", dict(RECORD_RecordID="LNDUSE-2099-0000{n}")),
        "work": ("BWORKDES", {}),
    }
    land = {"task": ("GPROCESS", dict(ACTIVE, **STAFFED)), "group": ("GPROCESS_GROUP", dict(RELATION_SEQ_ID="{task.RELATION_SEQ_ID}")), "asg": ASSIGNED_DEPT, "act": ACTION_DEPT,
            "applicant": ("B3CONTACT", dict(B1_CONTACT_TYPE="Applicant")),
            "party": ("B3CONTACT", dict(B1_CONTACT_TYPE="Responsible Party"))}
    intake = dict({"task": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Intake", SD_APP_DES="Additional Info Required")),
                   "applicant": APPLICANT, "pro": ("B3CONTRA", dict(B1_PRINT_FLAG="Y"))}, **APP_CONTACT)
    # The building permit a trade permit is linked to, and its issuance.
    building = {
        "building": ("B1PERMIT", dict(RECORD, B1_PER_ID2="2000B", B1_ALT_ID="BLDNRC-2099-0010{n}", B1_PER_CATEGORY="New Construction")),
        "building_task": ("GPROCESS", dict(B1_PER_ID2="2000B", SD_CHK_LV1="N", SD_CHK_LV2="N", SD_PRO_DES="Permit Issuance")),
        "link": ("XAPP2REF", dict(B1_MASTER_ID1="{permit.B1_PER_ID1}", B1_MASTER_ID2="2000B", B1_MASTER_ID3="{permit.B1_PER_ID3}"))}
    out = {
        "active_workflow": {"sql": rs.ACTIVE_WORKFLOW_SQL, "local": True, "rows": {
            "wf": ("BI_PERMIT_ACTIVE_WORKFLOW", dict(
                RECORD_ID="BLDNRC-2099-0000{n}", T_ID1="99QC{p}", T_ID2="2000{n}", T_ID3="1000{n}",
                PlanReview_STATUS="In Review", ZoningReview_STATUS="Additional Info Required",
                ACTIVE_WORKFLOW="Plan Review, Zoning Review"))}},
        "issuance": world("BLDRES", rs.ISSUANCE_SQL, {
            "task": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Permit Issuance", SD_APP_DES="Ready to Issue", **STAFFED)),
            "review": ("GPROCESS", dict(DONE, SD_PRO_DES="Plan Review", SD_APP_DES="Not Required")),
            "open": ("GPROCESS", dict(ACTIVE)), "asg": ASSIGNED_DEPT,
            "intake": ("GPROCESS_HISTORY", dict(SD_PRO_DES="Intake")),
            "fee": ("F4FEEITEM", dict(GF_ITEM_STATUS_FLAG="NEW")), "paid_fee": ("F4FEEITEM", dict(GF_ITEM_STATUS_FLAG="INVOICED")),
            "hold": ("B6CONDIT", dict(B1_CON_STATUS="Applied", B1_CON_IMPACT_CODE="Hold")),
            # The building permit it is linked to, not issued yet (D-97).
            "building": ("B1PERMIT", dict(RECORD, B1_PER_ID2="2000B", B1_ALT_ID="BLDNRC-2099-0010{n}", B1_PER_CATEGORY="New Construction")),
            "building_task": ("GPROCESS", dict(B1_PER_ID2="2000B", SD_CHK_LV1="N", SD_CHK_LV2="N", SD_PRO_DES="Permit Issuance")),
            "link": ("XAPP2REF", dict(B1_MASTER_ID1="{permit.B1_PER_ID1}", B1_MASTER_ID2="2000B", B1_MASTER_ID3="{permit.B1_PER_ID3}")),
            "applicant": APPLICANT, "pro": ("B3CONTRA", dict(B1_PRINT_FLAG="Y"))}, record=dict(B1_PER_CATEGORY="New HVAC")),
        # D-106: a sign permit at Issuance, listed in Sign/Letter from this answer alone.
        "issuance:sign": world("ZONSGN", rs.ISSUANCE_SQL, {
            "task": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Issuance", SD_APP_DES="In Progress", **STAFFED)),
            "zoning": ("GPROCESS", dict(DONE, SD_PRO_DES="Zoning Review", SD_APP_DES="Approved")),
            "asg": ASSIGNED_DEPT, "intake": ("GPROCESS_HISTORY", dict(SD_PRO_DES="Intake")),
            "fee": ("F4FEEITEM", dict(GF_ITEM_STATUS_FLAG="INVOICED")),
            "applicant": APPLICANT, "pro": ("B3CONTRA", dict(B1_PRINT_FLAG="Y"))}, record=dict(B1_PER_TYPE="Zoning")),
        "intake": world("BLDRES", rs.INTAKE_SQL, intake),
        # D-101: In Process and linked, so it waits in Intake.
        "intake:trade": world("BLDNRH", rs.INTAKE_SQL, dict(intake, task=("GPROCESS", dict(
            ACTIVE, SD_PRO_DES="Intake", SD_APP_DES="Received")), **building),
            record=dict(B1_APPL_STATUS="In Process", B1_PER_CATEGORY="New HVAC")),
        "tasks": world("BLDNRC", rs.TASKS_SQL, {
            "task": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Plan Review", SD_APP_DES="In Review", **STAFFED)),
            "group": ("GPROCESS_GROUP", dict(RELATION_SEQ_ID="{task.RELATION_SEQ_ID}")), "asg": ASSIGNED_DEPT, "act": ACTION_DEPT}),
        # The newest request for information gives the row's status and date:
        # the record's here, then the Intake task's.
        "intake:asked": world("BLDRES", rs.INTAKE_SQL, dict(intake, task=("GPROCESS", dict(
            ACTIVE, SD_PRO_DES="Intake", SD_APP_DES="Application Incomplete", G6_STAT_DD="-7"))),
            record=dict(B1_APPL_STATUS="Additional Info Required", B1_APPL_STATUS_DATE="-3")),
        "intake:asked_again": world("BLDRES", rs.INTAKE_SQL, dict(intake, task=("GPROCESS", dict(
            ACTIVE, SD_PRO_DES="Intake", SD_APP_DES="Application Incomplete", G6_STAT_DD="-3"))),
            record=dict(B1_APPL_STATUS="Additional Info Required", B1_APPL_STATUS_DATE="-7")),
        # A Zoning Letter is on no report: the task list alone makes its record.
        "tasks:letter": world("ZONZL", rs.TASKS_SQL, {
            "task": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Zoning Review", SD_APP_DES="In Review", **STAFFED)),
            "group": ("GPROCESS_GROUP", dict(RELATION_SEQ_ID="{task.RELATION_SEQ_ID}")), "asg": ASSIGNED_DEPT, "act": ACTION_DEPT},
            record=dict(B1_PER_TYPE="Zoning")),
        "tasks:unassigned": world("ZONZL", rs.TASKS_SQL, {
            "task": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Zoning Review", SD_APP_DES="In Review", ASGN_FNAME=None,
                                      ASGN_MNAME=None, ASGN_LNAME=None, **STAFFED)),
            "group": ("GPROCESS_GROUP", dict(RELATION_SEQ_ID="{task.RELATION_SEQ_ID}")), "asg": ASSIGNED_DEPT, "act": ACTION_DEPT},
            record=dict(B1_PER_TYPE="Zoning")),
        "historic": world("BLDEXT", rs.HISTORIC_SQL, dict({
            "land": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Landmark Review", SD_APP_DES="In Review")),
            "hist": ("GPROCESS", dict(ACTIVE, SD_PRO_DES="Local Historic Review", SD_APP_DES="Additional Info Required")),
            "intake": ("GPROCESS_HISTORY", dict(SD_PRO_DES="Intake")), "pro": ("B3CONTRA", dict(B1_PRINT_FLAG="Y")),
            "parcel": ("XPARADDR", dict(L1_ADDRESS_NBR="{addr.L1_ADDRESS_NBR}", SOURCE_SEQ_NBR=155)),
            "district": ("L3APO_ATTRIBUTE", dict(L1_APO_NBR="{addr.L1_ADDRESS_NBR}", SOURCE_SEQ_NBR=155, L1_APO_TYPE="ADDRESS",
                                                 L1_ATTRIBUTE_NAME="LOCAL HISTORIC DISTRICT")),
            "landmark": ("L3APO_ATTRIBUTE", dict(L1_APO_NBR="{addr.L1_ADDRESS_NBR}", SOURCE_SEQ_NBR=155, L1_APO_TYPE="ADDRESS",
                                                 L1_ATTRIBUTE_NAME="LANDMARK"))}, **APP_CONTACT)),
        "history": world("BLDNRC", history_sql(), {
            "assigned": ("GPROCESS_HISTORY", dict(ONE_TASK, SD_APP_DES="Assigned for Review", SD_APP_DD="-9")),
            "decided": ("GPROCESS_HISTORY", dict(ONE_TASK, SD_APP_DES="Additional Info Required", SD_APP_DD="-5"))}),
        "issued": world("BLDRES", rs.ISSUED_SQL, {
            "issue": ISSUED, "staff": ("G3STAFFS", dict(SERV_PROV_CODE=dc.AGENCY, USER_NAME="{detail.B1_ASGN_STAFF}"))}),
        "issued_contacts": world("BLDRES", rs.ISSUED_CONTACTS_SQL, dict({"issue": ISSUED}, **CONTACT_ROWS)),
        "issued_inspections": world("BLDRES", rs.ISSUED_INSPECTIONS_SQL, {
            "issue": ISSUED,
            "older": ("G6ACTION", dict(G6_ACT_NUM=1, G6_COMPL_DD="-9", INSP_RESULT_TYPE="Approved")),
            "last": ("G6ACTION", dict(G6_ACT_NUM="2{n}", G6_COMPL_DD="-4", INSP_RESULT_TYPE="Approved")),
            "missed": ("G6ACTION", dict(G6_ACT_NUM=3, G6_ACT_DD="-2", G6_STATUS="Scheduled", INSP_RESULT_TYPE=None)),
            "next": ("G6ACTION", dict(G6_ACT_NUM=4, G6_ACT_DD="+3", G6_STATUS="Scheduled", INSP_RESULT_TYPE=None)),
            "later": ("G6ACTION", dict(G6_ACT_NUM=5, G6_ACT_DD="+6", G6_STATUS="Scheduled", INSP_RESULT_TYPE=None)),
            "undated": ("G6ACTION", dict(G6_ACT_NUM=6, G6_ACT_DD=None, G6_STATUS="Scheduled", INSP_RESULT_TYPE=None))}),
        "inspections": world("BLDRES", rs.INSPECTIONS_SQL, {
            "visit": ("G6ACTION", dict(INSP_RESULT_TYPE="Approved")),
            "note": ("BACTIVITY_COMMENT", dict(G6_ACT_NUM="{visit.G6_ACT_NUM}", COMMENT_TYPE="Inspection Result Comment"))},
            each=lambda who, cells: (cells["permit.B1_ALT_ID"],)),
        "certificates": world("BLDNCC", rs.CO_SQL, {
            "issue": ISSUED, "task": CO_TASK,
            "before": ("GPROCESS", dict(DONE, SD_PRO_DES="Final Review", SD_STP_NUM=80)),
            "fire": ("GPROCESS", dict(DONE, SD_PRO_DES="Fire Inspection", SD_APP_DES="Approved", SD_STP_NUM=95)),
            "fee": ("F4FEEITEM", dict(GF_COD="COO1", GF_ITEM_STATUS_FLAG="INVOICED", FEEITEM_SEQ_NBR=1, GF_FEE=50)),
            "paid": ("X4PAYMENT_FEEITEM", dict(FEEITEM_SEQ_NBR=1, FEE_ALLOCATION=50)),
            "final": ("G6ACTION", dict(G6_ACT_TYP="Final", G6_STATUS="Approved", INSP_RESULT_TYPE="Pass")),
            "child": ("B1PERMIT", dict(RECORD, B1_PER_ID2="2000C", B1_ALT_ID="BLDELE-2099-0010{n}", B1_PER_CATEGORY="New Electrical",
                                       B1_APPL_STATUS="Issued")),
            "link": ("XAPP2REF", dict(B1_MASTER_ID1="{permit.B1_PER_ID1}", B1_MASTER_ID2="{permit.B1_PER_ID2}",
                                      B1_MASTER_ID3="{permit.B1_PER_ID3}", B1_PER_ID2="2000C")),
            "child_final": ("G6ACTION", dict(B1_PER_ID2="2000C", G6_ACT_TYP="Final", G6_STATUS="Approved",
                                             INSP_RESULT_TYPE="Pass"))}),
        "certificate_contacts": world("BLDNCC", rs.CO_CONTACTS_SQL, dict({"issue": ISSUED, "task": CO_TASK}, **CONTACT_ROWS)),
        "land_use_live": world("LNDUSE", rs.LAND_USE_LIVE_SQL, land, record=dict(B1_APPL_STATUS="In Review")),
        "land_use": {"sql": sp.copy_sql(), "local": True, "rows": copy_rows},
        "site_places": world("LNDUSE", site_plan_approvals.PLACES_SQL, places_rows()),
        "route_day": world("BLDNRC", rs.ROUTE_DAY_SQL, {
            "visit": ("G6ACTION", dict(G6_ACT_DD=DAY + " 08:00:00", G6_STATUS="Approved", INSP_RESULT_TYPE="Pass",
                                       G6_REC_TYP="{n}"))}, params=(DAY,)),
        "inspection_actuals": world("BLDNRC", rs.INSPECTION_ACTUALS_SQL, {
            "visit": ("G6ACTION", dict(G6_ACT_DD=DAY + " 08:00:00", G6_COMPL_DD=DAY + " 00:00:00", G6_COMPL_T1="AM",
                                       G6_COMPL_T2="09:1{n}", G6_STATUS="Approved", INSP_RESULT_TYPE="Pass",
                                       G6_REC_TYP="{n}")),
            "note": ("BACTIVITY_COMMENT", dict(G6_ACT_NUM="{visit.G6_ACT_NUM}", COMMENT_TYPE="Inspection Result Comment"))},
            params=(DAY,)),
    }
    for n, spec in enumerate(out.values()):
        spec["word"] = "Qc" + "abcdefghijklmnopqrstuvwxyz"[n]
    return out


def _day(offset):
    return (datetime.date(2099, 3, 18) + datetime.timedelta(days=offset)).isoformat() + " 00:00:00"


def is_date(column):
    return bool(re.search(r"(_DD|_DATE|OPEN_DATE|DATE_ASSIGNED|DATE_STATUS)$", column))


def marker(column, who, k, kind=None, word="Mark"):
    """The unique value of one cell: k is its place among the query's cells,
    word the query's own, so two answers read together never share a name."""
    second = who == "b"
    if is_date(column):
        return _day(-20 - 2 * k - second)
    if column in NUMERIC or column == "BALANCE_DUE":
        return 1000 + 10 * k + second
    if kind == "email" or re.search("email", column, re.I):
        return "%s%02d%s@example.com" % (word.lower(), k, who)
    if kind == "phone" or re.search("phone", column, re.I):
        return "608-555-01%02d" % ((2 * k + second) % 100)
    return "%s%02d%s" % (word, k, who)


def build(spec):
    """({permit: {"row.COLUMN": value}}, [(table, row values)])."""
    cells, out = {}, []
    for who in PERMITS:
        n = PERMITS.index(who) + 1
        mine = cells[who] = {}
        # A person, a date and a number are counted apart, so dates stay
        # inside the days the queries look back.
        counts = {"date": 0, "phone": 0, "other": 0}

        def fill(value):
            if isinstance(value, str):
                if re.fullmatch(r"[+-]\d+", value):
                    return _day(2 * int(value) - (n - 1))
                value = value.replace("{n}", str(n)).replace("{p}", who.upper())
                return re.sub(r"\{(\w+\.\w+)\}", lambda m: str(mine[m.group(1)]), value)
            return value
        for name, (table, fixed) in spec["rows"].items():
            row = []
            for column in TABLES[table]:
                key = {"SERV_PROV_CODE": dc.AGENCY, "B1_PER_ID1": "99QC{p}", "B1_PER_ID2": "2000{n}", "B1_PER_ID3": "1000{n}"}
                values = dict({c: v for c, v in key.items() if c in TABLES[table] and "B1_PER_ID1" in TABLES[table]}, **FLAGS)
                values.update(fixed)
                kind = values.get(column) if values.get(column) in ("phone", "email") else None
                if column in values and not kind:
                    value = fill(values[column])
                else:
                    sort = "date" if is_date(column) else "phone" if kind == "phone" or "PHONE" in column.upper() else "other"
                    value = marker(column, who, counts[sort], kind, spec.get("word", "Mark"))
                    counts[sort] += 1
                mine[name + "." + column] = value
                row.append(value)
            out.append((table, row))
        if counts["date"] > 70 or counts["phone"] > 50:
            raise ValueError("too many markers for one query")
    return cells, out


def query_rows(spec, sql=None):
    """The real query's rows for this query's two permits."""
    cells, rows = build(spec)
    db = sql_emulate.connect({t: ", ".join(c) for t, c in TABLES.items()}, NUMERIC)
    try:
        for table, row in rows:
            sql_emulate.insert(db, table, row)
        sql = sql or spec["sql"]
        asks = [spec["each"](who, cells[who]) for who in PERMITS] if "each" in spec else [spec.get("params", ())]
        local = spec.get("local", False)
        return cells, [r for p in asks for r in sql_emulate.rows(db, sql, NOW, params=p, local=local, address=not local)]
    finally:
        db.close()


def trace():
    """The hand-written table. "like": the rest is another entry's, and only
    the columns that differ are written."""
    with open(TRACE_PATH, encoding="utf-8") as fh:
        table = json.load(fh)["sources"]
    for source, entry in table.items():
        if "like" in entry:
            base = table[entry["like"]]
            table[source] = dict(base, **dict(entry, columns=dict(base["columns"], **entry["columns"])))
        # A query whose kinds of row each fill in a few of many columns: the
        # columns a kind does not name must be empty on it.
        if "order" in entry:
            blank = [None, "unused", "not a fact of this kind of row; it must be empty"]
            entry["rows"] = {kind: {c: columns.get(c, blank) for c in entry["order"]} for kind, columns in entry["rows"].items()}
    return table


def expected(origin, cells):
    """The value the hand-written origin names: text with {row.COLUMN}
    cells. |day keeps the date only; |upper is the street line's capitals."""
    if origin is None:
        return None

    def cell(m):
        value = dc._text(cells[m.group(1)])
        return value[:10] if m.group(2) == "|day" else value.upper() if m.group(2) == "|upper" else value
    return re.sub(r"\{(\w+\.\w+)(\|\w+)?\}", cell, origin)


def groups(source, entry):
    """A query with several kinds of row per permit (contacts) names each
    row's columns under "rows", by the value of the column in "by"."""
    if "rows" in entry:
        return [(kind, entry["by"], columns) for kind, columns in entry["rows"].items()]
    return [(None, None, entry["columns"])]


def record_column(entry):
    return entry.get("record", "RecordID")


def wanted(source, entry, cells):
    """{permit: [{column: value}]}: one dict per row the answer must have."""
    return {who: [{c: expected(t[0], cells[who]) for c, t in columns.items()} for _, _, columns in groups(source, entry)]
            for who in PERMITS}


def problems(source, entry, cells, rows):
    """Every field that is not the hand-named cell of its own permit."""
    out, col = [], record_column(entry)
    want = wanted(source, entry, cells)
    for who in PERMITS:
        for (kind, by, _), values in zip(groups(source, entry), want[who]):
            mine = [r for r in rows if r.get(col) == values[col] and (kind is None or r.get(by) == kind)]
            label = "%s%s, permit %s" % (source, " " + kind if kind else "", who.upper())
            if len(mine) != 1:
                out.append("%s: %d rows, not 1" % (label, len(mine)))
                continue
            for column, value in values.items():
                got = mine[0].get(column)
                got = None if got is None else dc._text(got)
                if got != value:
                    other = [w for w in PERMITS if w != who and expected(_origin(entry, kind, column), cells[w]) == got and got]
                    where = [c for c, v in cells[who].items() if got and dc._text(v) == got]
                    out.append("%s.%s, permit %s: %s, not %s%s" % (
                        source + (" " + kind if kind else ""), column, who.upper(), got, value,
                        " (permit %s's value)" % other[0].upper() if other else " (that is %s)" % where[0] if where else ""))
    return out


def _origin(entry, kind, column):
    return (entry["rows"][kind] if kind else entry["columns"])[column][0]


def is_date_value(value):
    return isinstance(value, str) and bool(re.fullmatch(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d", value))


def answer(source, rows):
    """As the server writes it (dates in its T form)."""
    source = source.split(":")[0]
    dates = [c for c in (rows[0] if rows else {}) if any(is_date_value(r[c]) for r in rows)]
    return dc.server_answer(source, rows, "QC1: what the query returns for two marked permits "
                                          "(tools/make_field_trace.py).", dates)


ARRIVAL_VIEWS = ("route_day", "inspection_actuals")


def arrival_answer(rows):
    """Today's arrival answer the server works out from {view: rows}."""
    return make_arrival_cases.server_answers({(v, make_arrival_cases.DAY): answer(v, r) for v, r in rows.items()})[0]


def build_all():
    out, table, arrival = {}, trace(), {}
    for source, spec in worlds().items():
        cells, rows = query_rows(spec)
        want = wanted(source, table[source], cells)
        out[source] = {"xml": answer(source, rows), "values": want}
        if source in ARRIVAL_VIEWS:
            arrival[source] = rows
    out[ARRIVAL_VIEWS[0]]["server"] = arrival_answer(arrival)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="fail when the answers are not current")
    args = ap.parse_args(argv)
    text = json.dumps({"_about": "Made by tools/make_field_trace.py from tests/fixtures/field_trace.json; never edit. "
                                 "Synthetic values only.", "sources": build_all()}, indent=1, ensure_ascii=True) + "\n"
    return dc.write_or_check([(ANSWERS_PATH, text)], args.check, "tools/make_field_trace.py")


if __name__ == "__main__":
    sys.exit(main())
