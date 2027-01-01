"""What each column of each registered query may hold (FND-04). Development only.

The names, the row key, required and optional columns, the parameters, the
grain and the limits are already declared with each source
(serve_dashboard.source_definition, docs/SOURCE_MANIFEST.json), and where each
column comes from and ends up is in tests/fixtures/field_trace.json. This file
adds the one thing none of them says: the kind of value, and for a fixed list,
which values the program knows.

  python tools/data_contracts.py            the contracts, one line per query
  python tools/data_contracts.py FILE.xml REPORT   check one synthetic answer

`unexpected` reports column names and counts, never a value, so the same check
runs on a city computer inside `sql_dev.py audit --live`. A value outside a
list is a warning there, not a failure: staff can add a status in Accela at any
time, and the page must treat what it does not know as not ready
(tests/js/data-contracts.test.js).
"""
import io
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path

# Kinds of value. `text` is free text; `status` is a list kept by staff in
# Accela, so any value is allowed and its meaning is decided in the page.
KINDS = {
    "record": r"[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+",
    "id": r"[A-Za-z0-9]+",
    "date": r"\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)?)?",
    "money": r"-?\d+(?:\.\d+)?",
    "count": r"\d+",
    "number": r"-?\d+(?:\.\d+)?",
    "text": None,
    "status": None,
}


def real_date(value):
    """A date of the kind above that the calendar and the clock have. SQL Server
    sends up to seven decimals; only the first six are read."""
    if not re.fullmatch(KINDS["date"], value):
        return False
    try:
        datetime.fromisoformat(re.sub(r"(\.\d{6})\d+", r"\1", value))
    except ValueError:
        return False
    return True


YES_NO = ("Y", "N")
IDS = "AccelaID1 AccelaID2 AccelaID3"
CONTACT = {"record": "RecordID", "text": "ContactType Name Business Phone Email", "count": "SortOrder",
           "Kind": ("professional", "contact", "application")}
LAND_USE = {
    "record": "RecordId", "id": "TID1 TID2 TID3 TID4 TID5", "date": "RecordOpenDate DateAssigned DateStatus",
    "text": "AgencyId RecordType DetailedDescription SiteAddress RespPartyName RespPartyOrg RespPartyEmail ApplicantName"
            " ApplicantOrg ApplicantEmail ParentTask Task ActionBy ActionByDept AssignedTo AssignedDept Comments",
    "status": "RecordStatus TaskStatus",
    "IsActive": YES_NO, "IsComplete": YES_NO,
    "RowSource": ("LM Agency Verification Subtask", "Other Active Task"),
}

# {report: {kind: "columns", or a column's own name: (the values the program knows)}}
# Each list is compared without regard to capitals. An empty value is allowed
# except in a source's required columns, which the server refuses empty.
CONTRACTS = {
    "active_workflow": {
        "record": "RECORD_ID", "id": "T_ID1 T_ID2 T_ID3", "money": "BALANCE_DUE",
        "date": "Intake_STATUS_DATE PlanReview_STATUS_DATE ZoningReview_STATUS_DATE",
        "status": "PlanReview_STATUS ZoningReview_STATUS",
        "text": "ADDR_LINE DESCRIPTION ASI_CONTACT_PERSON ASI_TELEPHONE_NUMBER ASI_EMAIL ACTIVE_WORKFLOW PlanReview_ACTION_BY_NAME_FML"
                " PlanReview_COMMENTS ZoningReview_ACTION_BY_NAME_FML ZoningReview_COMMENTS Prof_Business_Name Prof_Phone1 Prof_Email"},
    "historic": {
        "record": "RecordID", "id": IDS, "money": "Balance", "date": "IntakeDate LandmarkStatusDate HistoricStatusDate",
        "status": "LandmarkStatus HistoricStatus",
        "LandmarkActive": YES_NO, "LandmarkComplete": YES_NO, "HistoricActive": YES_NO, "HistoricComplete": YES_NO,
        "text": "Address District Designation Description DesignerName DesignerPhone DesignerEmail Tasks LandmarkReviewer LandmarkComments"
                " HistoricReviewer HistoricComments ContractorName ContractorPhone ContractorEmail"},
    "land_use": LAND_USE,
    "land_use_live": LAND_USE,
    "tasks": {
        "record": "RecordID", "id": "ProcessId StepId " + IDS, "date": "StatusDate DueDate AssignedDate", "status": "Status",
        "Active": YES_NO, "Complete": YES_NO,
        "text": "Task ParentTask AssignedTo AssignedDept ActionBy ActionDept Comments Address Description"},
    "history": {
        "record": "RecordID", "id": "ProcessId StepId", "count": "Seq", "date": "StatusDate", "status": "Status",
        "Truncated": ("Y",), "Bounded": ("Y",), "text": "Task ActionBy"},
    "issuance": {
        "record": "RecordID", "id": "ProcessId StepId " + IDS,
        "date": "StatusDate AssignedDate ZoningStatusDate IntakeDate FiledDate",
        "money": "Balance TotalFee TotalPaid FeeNewAmount",
        "count": "FeeItems FeeNew Holds OtherOpenCount BuildingCount ProfCount",
        "status": "Status RecordStatus ZoningStatus", "Active": YES_NO, "Complete": YES_NO,
        "RecordGroup": ("Permitting",), "RecordType": ("Building", "Zoning"),
        "NoReview": ("Y",), "NoReviewReason": ("no_tasks", "not_required"),
        "text": "Task AssignedTo AssignedDept ActionBy Address Description OtherOpen BuildingNotIssued ZoningActionBy ZoningComments"
                " ApplicantName ApplicantBusiness ApplicantPhone ApplicantEmail ProfType ProfName ProfBusiness ProfPhone ProfEmail"},
    "intake": {
        "record": "RecordID", "id": IDS, "date": "FiledDate RecordStatusDate IntakeStatusDate AssignedDate", "money": "Balance",
        "count": "OtherOpenCount BuildingCount", "status": "RecordStatus IntakeStatus",
        "text": "RecordGroup RecordType RecordSubType RecordCategory Address Description IntakeComment AssignedTo BuildingPermits"
                " ApplicantName ApplicantBusiness ApplicantPhone ApplicantEmail ProfType ProfName ProfBusiness ProfPhone ProfEmail"
                " AppContactName AppContactPhone AppContactEmail"},
    "issued": {
        "record": "RecordID", "id": IDS, "date": "IssuedDate StatusDate", "money": "Balance", "status": "Status",
        "RecordGroup": ("Permitting",), "RecordType": ("Building", "Zoning"),
        "text": "RecordSubType RecordCategory Address Description AssignedStaff"},
    "issued_contacts": CONTACT,
    "certificate_contacts": CONTACT,
    "issued_inspections": {
        "record": "RecordID", "id": "LastInspectionId", "count": "InspectionsDone InspectionsPending InspectionsUndated",
        "date": "NextInspectionDate UpcomingInspectionDate LatestScheduledDate LastInspectionDate",
        "status": "LastInspectionResult", "text": "LastInspectionType"},
    "inspections": {
        "record": "RecordID", "id": "InspectionId", "date": "InspectionDate", "status": "Result ResultType",
        "text": "InspectionType Inspector ResultComment"},
    "certificates": {
        "record": "RecordID", "id": IDS, "date": "IssuedDate CoTaskStatusDate CoTaskStart FireDate FinalDate",
        "status": "Status CoTaskStatus FireStatus FinalResult",
        "FeeState": ("INVOICED", "NEW", "OTHER", "NONE"), "FeePaid": YES_NO, "CoTaskActive": YES_NO,
        "CoTaskReopened": ("Y", "N", "U"), "CoTaskStartFrom": ("T", "P"), "FireTask": YES_NO, "FireApproved": ("Y", "N", "C"),
        "text": "RecordType RecordSubType RecordCategory Address Description CoTaskBy CoTaskComment FireInspector FinalInspector Links"},
    "site_places": {
        "record": "RecordID", "date": "OnDate", "status": "Status", "Active": YES_NO, "Complete": YES_NO,
        "Kind": ("site", "site_address", "site_parcel_by_address", "site_parcel_on_record", "site_work", "permit", "permit_address",
                 "permit_parcel_by_address", "permit_parcel_on_record", "permit_work", "permit_review"),
        "text": "K1 K2 K3 K4 Task Parcel HouseNo HouseEnd Fraction Dir Street Suffix SuffixDir UnitType Unit City State Zip Work"},
    "route_day": {
        "record": "RecordID", "id": IDS + " InspectionId", "date": "ScheduledDate", "number": "X Y RouteOrder", "status": "Status ResultType",
        "text": "Agency InspectorId InspectorFirst InspectorLast Address InspectionType InspectionCategory"},
    "inspection_actuals": {
        "record": "RecordID", "id": IDS + " InspectionId", "date": "CompletedDate ScheduledDate", "number": "X Y RouteOrder",
        "status": "Status ResultType", "CompletedAmPm": ("AM", "PM"),
        "text": "Agency CompletedClock InspectorId InspectorFirst InspectorLast InspectionType RecordType InspectionCategory Address ResultComment"},
}


def columns(report):
    """{column: its kind, or the tuple of values the program knows}."""
    out = {}
    for kind, names in CONTRACTS[report].items():
        if isinstance(names, tuple):
            out[kind] = names
            continue
        for name in names.split():
            out[name] = kind if name not in out else "declared twice"
    return out


def problems(report, result_columns):
    """What is wrong with a contract itself, against the query's own columns."""
    if report not in CONTRACTS:
        return ["the query has no data contract (tools/data_contracts.py)"]
    have = columns(report)
    return (["column %s has no kind in tools/data_contracts.py" % c for c in result_columns if c not in have]
            + ["tools/data_contracts.py names %s, which the query does not return" % c for c in sorted(set(have) - set(result_columns))]
            + ["%s is %s" % (c, k) for c, k in have.items() if not isinstance(k, tuple) and k not in KINDS])


def unexpected(data, report, prefix=""):
    """{column: how many rows hold a value of another kind}; counts only."""
    have = {prefix + c: k for c, k in columns(report).items()}
    known = {c: {v.casefold() for v in k} for c, k in have.items() if isinstance(k, tuple)}
    forms = {c: re.compile(KINDS[k]) for c, k in have.items() if not isinstance(k, tuple) and KINDS[k]}
    dates = {c for c, k in have.items() if k == "date"}
    found = {}
    for _event, el in ET.iterparse(io.BytesIO(data), events=("end",)):
        if el.tag.rsplit("}", 1)[-1] != "Details":
            continue
        for name, value in el.items():
            value = value.strip()
            if value and (name not in have or name in known and value.casefold() not in known[name]
                          or name in forms and not forms[name].fullmatch(value)
                          or name in dates and not real_date(value)):
                found[name] = found.get(name, 0) + 1
        el.clear()
    return {c[len(prefix):] if c.startswith(prefix) else c: n for c, n in sorted(found.items())}


def main(argv):
    if len(argv) == 2 and argv[1] in CONTRACTS:
        prefix = "Det_" if argv[1] in ("land_use", "land_use_live") else ""
        found = unexpected(Path(argv[0]).read_bytes(), argv[1], prefix)
        for name, rows in found.items():
            print("%s: %d row(s) hold a value this contract does not know" % (name, rows))
        print("checked" if not found else "%d column(s) to look at" % len(found))
        return 1 if found else 0
    if argv:
        print("Use: data_contracts.py [FILE.xml REPORT]")
        return 2
    for report in sorted(CONTRACTS):
        print("%s: %s" % (report, "; ".join("%s %s" % (k, "|".join(v) if isinstance(v, tuple) else v.replace(" ", ", "))
                                            for k, v in CONTRACTS[report].items() if k != "text")))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
