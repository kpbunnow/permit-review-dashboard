// SYNTHETIC data for the user manual's screenshots (tools/manual/capture.cjs).
// A plausible day of work so the pictures look like the real screen, with
// every value fake: SAMPLE / EXAMPLE streets, example.com emails, 555-01xx
// phones, invented staff names. Never put a real export here (AGENTS.md rule 7).
// Dates are relative to TODAY, the date the screenshots pretend it is.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..", "..");

const TODAY = new Date("2026-12-10T15:20:00Z");          // Thursday, 9:20 AM in Madison
const day = n => { const d = new Date(TODAY); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10) + "T00:00:00"; };
const attr = o => Object.keys(o).filter(k => o[k] !== undefined && o[k] !== null)
  .map(k => k + '="' + String(o[k]).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;") + '"').join(" ");

const STREETS = ["SAMPLE ST", "EXAMPLE AVE", "TEST RD", "DEMO DR", "MOCK CT", "PLACEHOLDER LN", "FICTION WAY", "SPECIMEN BLVD"];
const CONTRACTORS = [["Example Builders LLC", "6085550101", "office@example.com"], ["Sample Construction", "6085550102", "info@example.com"],
  ["Demo Remodeling Inc", "6085550103", "jobs@example.com"], ["Mock Roofing Co", "6085550104", "roof@example.com"]];

// [description, intake days ago, plan status, plan reviewer, plan status days ago, zoning status, zoning reviewer, zoning days, balance, workflow]
const PERMITS = [
  ["Single-family addition", 3, null, null, null, null, null, null, "250.00", "Plan Review"],
  ["Deck replacement", 6, null, null, null, "Assigned for Review", "Riley Zoning", 2, "125.50", "Plan Review"],
  ["Basement finish", 9, null, null, null, null, null, null, "0", "Plan Review"],
  ["Commercial tenant alteration", 14, "Assigned for Review", "Pat Reviewer", 4, "Assigned for Review", "Alex Zoner", 5, "0", "Plan Review"],
  ["Kitchen remodel", 21, "Assigned for Review", "Sam Checker", 12, "Approved", "Alex Zoner", 10, "0", "Plan Review"],
  ["Detached garage", 30, "Revision Received", "Pat Reviewer", 2, "Approved", "Riley Zoning", 18, "0", "Plan Review"],
  ["Two-family new construction", 45, "Additional Info Required", "Jordan Plans", 20, "Additional Info Required", "Alex Zoner", 19, "0", "Plan Review"],
  ["Porch rebuild", 26, "Additional Info Required", "Sam Checker", 9, "Approved", "Riley Zoning", 15, "0", "Plan Review"],
  ["Window replacement", 12, "Approved", "Casey Codes", 3, "Assigned for Review", "Riley Zoning", 6, "0", "Zoning Review"],
  ["Retail build-out", 38, "Approved", "Jordan Plans", 8, "Revision Received", "Alex Zoner", 1, "0", "Zoning Review"],
  ["Bathroom remodel", 17, "Approved", "Casey Codes", 2, "Approved", "Riley Zoning", 4, "0", "Permit Issuance"],
  ["Sunroom addition", 25, "Approved", "Pat Reviewer", 5, "Approved", "Alex Zoner", 7, "310.00", "Permit Issuance"],
  ["Office renovation", 60, "Assigned for Review", "Jordan Plans", 33, "Approved", "Riley Zoning", 40, "0", "Plan Review"],
  ["Accessory dwelling unit", 8, "Assigned for Review", "Casey Codes", 1, null, null, null, "0", "Plan Review"],
  ["Restaurant hood system", 19, "Revision Received", "Sam Checker", 3, "Not Required", null, null, "0", "Plan Review"],
  ["Foundation repair", 4, null, null, null, "Not Required", null, null, "75.00", "Plan Review"],
  ["Apartment unit remodel", 52, "Additional Info Required", "Pat Reviewer", 28, "Approved", "Alex Zoner", 30, "0", "Plan Review"],
  ["Mixed-use new building", 33, "Assigned for Review", "Jordan Plans", 15, "Assigned for Review", "Riley Zoning", 16, "0", "Plan Review"]
];
const SIGNS = [["Wall sign", 7, "Assigned for Review", "Riley Zoning", 3], ["Monument sign", 15, "Additional Info Required", "Alex Zoner", 8],
  ["Projecting sign", 4, null, null, null]];

function mainReport() {
  const rows = [], tasks = [];
  PERMITS.forEach((p, i) => {
    const id = "BLD-2026-" + String(1201 + i).padStart(5, "0");
    const c = CONTRACTORS[i % CONTRACTORS.length];
    rows.push({RECORD_ID: id, ADDR_LINE: (100 + i * 37) + " " + STREETS[i % STREETS.length], DESCRIPTION: p[0],
      Intake_STATUS_DATE: day(p[1]), BALANCE_DUE: p[8], ACTIVE_WORKFLOW: p[9],
      PlanReview_STATUS: p[2] || "NULL", PlanReview_ACTION_BY_NAME_FML: p[3], PlanReview_STATUS_DATE: p[4] === null ? null : day(p[4]),
      PlanReview_COMMENTS: p[2] === "Additional Info Required" ? "Provide stair and guard details." : null,
      ZoningReview_STATUS: p[5] || "NULL", ZoningReview_ACTION_BY_NAME_FML: p[6], ZoningReview_STATUS_DATE: p[7] === null ? null : day(p[7]),
      Prof_Business_Name: c[0], Prof_Phone1: c[1], Prof_Email: c[2],
      ASI_CONTACT_PERSON: i % 3 === 0 ? "Jamie Designer" : null, ASI_TELEPHONE_NUMBER: i % 3 === 0 ? "6085550110" : null,
      ASI_EMAIL: i % 3 === 0 ? "design@example.com" : null,
      T_ID1: "26EXA", T_ID2: "00000", T_ID3: String(1201 + i).padStart(5, "0")});
    if (p[3] && !/Approved/.test(p[2])) tasks.push([id, "Plan Review", p[3], i]);
    if (p[6] && !/Approved/.test(p[5])) tasks.push([id, "Zoning Review", p[6], i]);
  });
  SIGNS.forEach((s, i) => {
    const id = "ZON-2026-" + String(301 + i).padStart(5, "0");
    rows.push({RECORD_ID: id, ADDR_LINE: (500 + i * 11) + " DEMO DR", DESCRIPTION: s[0], Intake_STATUS_DATE: day(s[1]), BALANCE_DUE: "0",
      ACTIVE_WORKFLOW: "Zoning Review", ZoningReview_STATUS: s[2] || "NULL", ZoningReview_ACTION_BY_NAME_FML: s[3],
      ZoningReview_STATUS_DATE: s[4] === null ? null : day(s[4]), Prof_Business_Name: "Example Sign Co", Prof_Phone1: "6085550105",
      Prof_Email: "signs@example.com", T_ID1: "26EXZ", T_ID2: "00000", T_ID3: String(301 + i).padStart(5, "0")});
    if (s[3]) tasks.push([id, "Zoning Review", s[3], 50 + i]);
  });
  const xml = '<?xml version="1.0" encoding="utf-8"?>\n<!-- SYNTHETIC manual screenshot data -->\n' +
    '<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>\n' +
    rows.map(r => "<Details " + attr(r) + " />").join("\n") + "\n</Details_Collection></Tablix1></Report>\n";
  const tasksXml = '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
    tasks.map((t, k) => "<Details " + attr({RecordID: t[0], ProcessId: 900 + k, StepId: k + 1, Task: t[1], Active: "Y", Complete: "N",
      AssignedTo: t[2], AssignedDate: day(3 + (t[3] % 9)), AssignedDept: "Building Inspection", ActionBy: t[2]}) + " />").join("") +
    // 6.87: a Zoning Letter, which only the task list names (Sign/Letter view).
    "<Details " + attr({RecordID: "ZONZL-2026-00001", ProcessId: 990, StepId: 2, Task: "Zoning Review", Status: "Assigned for Review",
      StatusDate: day(2), Active: "Y", Complete: "N", AssignedTo: "Riley Zoning", AssignedDate: day(2),
      AssignedDept: "Building Inspection", ActionBy: "Riley Zoning", Address: "540 DEMO DR", Description: "Zoning letter",
      AccelaID1: "26EXL", AccelaID2: "00000", AccelaID3: "00001"}) + " />" +
    "</Details_Collection></Tasks></Report>";
  return {xml, tasksXml};
}

function issuance() {
  const row = (n, extra) => Object.assign({RecordGroup: "Permitting", RecordType: "Building", Active: "Y", Complete: "N",
    RecordID: "BLD-2026-0" + n, ProcessId: 1, StepId: 9, Task: "Permit Issuance", Status: "Ready", StatusDate: day(n % 5),
    AssignedTo: "Counter Staff", Address: (n * 3) + " EXAMPLE AVE", Balance: "0.00", FeeItems: 2, FeeNew: 0, FeeNewAmount: 0,
    Holds: 0, OtherOpenCount: 0, BuildingCount: 0, ProfCount: 1, AccelaID1: "26EXA", AccelaID2: "00000", AccelaID3: "0" + n}, extra || {});
  // Sign permits at their own Issuance task (Sign/Letter, 7.73).
  const sign = (n, extra) => row(n, Object.assign({RecordType: "Zoning", RecordID: "ZON-2026-0" + n, Task: "Issuance", Status: "In Progress",
    Address: (n - 1000) + " DEMO DR", Description: "Wall sign", ZoningStatus: "Approved", ZoningStatusDate: day(n % 5 + 1), ZoningActionBy: "Riley Zoning",
    ApplicantName: "Example Sign Co", ApplicantPhone: "6085550105", ApplicantEmail: "signs@example.com", AccelaID1: "26EXZ"}, extra || {}));
  const rows = [sign(1311), sign(1312, {Balance: "25.00"}), sign(1313, {Balance: "50.00"}), sign(1314, {FeeNew: 1, FeeNewAmount: "40.00"}), row(1301), row(1302), row(1303, {Balance: "45.00"}), row(1304, {FeeNew: 1, FeeNewAmount: "80.00"}), row(1305, {ProfCount: 0}), row(1306, {Holds: 1}),
    row(1307, {BuildingCount: 1, BuildingNotIssued: "BLD-2026-01290~W~Under Review~26EXA~00000~01290"})];
  return '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>' +
    rows.map(r => "<Details " + attr(r) + " />").join("") + "</Details_Collection></Issuance></Report>";
}

function issued() {
  const kinds = [["Residential", "Alteration", "Deck"], ["Commercial", "NA", "Tenant fit-up"], ["Residential", "New", "New single-family home"],
    ["Residential", "Alteration", "Basement finish"], ["Commercial", "Alteration", "Office remodel"], ["Residential", "Addition", "Garage addition"]];
  const ages = [5, 12, 40, 75, 150, 220, 300, 400, 650, 700, 760, 900, 1000];
  const rows = [], insp = [];
  ages.forEach((a, i) => {
    const id = "BLD-2025-" + String(4101 + i).padStart(5, "0"), k = kinds[i % kinds.length];
    rows.push({RecordID: id, IssuedDate: day(a), Status: a > 30 ? "Inspections" : "Issued", StatusDate: day(Math.max(1, a - 3)),
      RecordGroup: "Permitting", RecordType: "Building", RecordSubType: k[0], RecordCategory: k[1],
      Address: (300 + i * 21) + " " + STREETS[(i + 3) % STREETS.length], Description: k[2], Balance: "0.00",
      AccelaID1: "25EXA", AccelaID2: "00000", AccelaID3: String(4101 + i).padStart(5, "0")});
    const done = a < 20 ? 0 : (i % 4) + 1;
    insp.push({RecordID: id, InspectionsDone: done, InspectionsPending: i % 3 === 0 ? 1 : 0,
      NextInspectionDate: i % 3 === 0 ? day(-2) : null, LastInspectionDate: done ? day(Math.max(2, a - 10)) : null,
      LastInspectionType: done ? ["Footing", "Framing", "Rough Electrical", "Final"][i % 4] : null,
      LastInspectionResult: done ? (i % 5 === 2 ? "Failed" : "Approved") : null});
  });
  const contacts = rows.map((r, i) => ({RecordID: r.RecordID, Kind: "professional", ContactType: "Contractor",
    Name: ["Pat Example", "Robin Sample", "Lee Demo", "Kim Placeholder"][i % 4],
    Business: ["Example Builders LLC", "Sample Remodeling", "Demo Construction", "Placeholder Homes"][i % 4],
    Phone: "608555" + String(110 + i).padStart(4, "0"), Email: "office" + (i + 1) + "@example.com", SortOrder: 1}));
  const wrap = (ns, inner) => '<Report xmlns="' + ns + '" Name="' + ns + '" DashboardSource="database"><' + "Rows" + "><Details_Collection>" +
    inner + "</Details_Collection></" + "Rows" + "></Report>";
  return {
    issued: wrap("DashboardIssuedPermits", rows.map(r => "<Details " + attr(r) + " />").join("")),
    contacts: wrap("DashboardIssuedContacts", contacts.map(r => "<Details " + attr(r) + " />").join("")),
    inspections: wrap("DashboardIssuedInspections", insp.map(r => "<Details " + attr(r) + " />").join(""))
  };
}

const fixture = name => fs.readFileSync(path.join(root, "tests", "fixtures", name), "utf8");

// Review History for Metrics: Plan Review task events over the last months.
function history() {
  const out = [];
  const who = ["Pat Reviewer", "Sam Checker", "Jordan Plans", "Casey Codes"];
  for (let i = 0; i < 40; i++) {
    const id = "BLD-2026-0" + (1100 + i), start = 20 + (i * 7) % 150, by = who[i % who.length];
    let seq = 1;
    const ev = (status, n, actor) => out.push({RecordID: id, ProcessId: 1, StepId: 3, Task: "Plan Review", Status: status,
      StatusDate: day(Math.max(0, n)), Seq: seq++, ActionBy: actor || ""});
    ev("Assigned for Review", start);
    if (i % 3 === 0) { ev("Additional Info Required", start - 4, by); ev("Revision Received", start - 10); }
    if (i % 5 !== 4) ev("Approved", start - (i % 3 === 0 ? 14 : 3 + i % 6), by);
  }
  return '<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory" DashboardSource="database"><History><Details_Collection>' +
    out.map(r => "<Details " + attr(r) + " />").join("") + "</Details_Collection></History></Report>";
}

// The intake fixture with trade permits and the building permits they are
// linked to: two wait, one can go on (7.68).
function intake(){
  const trade = (prefix, n, kind, where, what, building, state, status) => '<Details RecordID="' + prefix + "-2026-0" + n + '" FiledDate="2026-12-0' + (n % 7 + 1) +
    'T09:00:00" RecordStatus="In Process" RecordGroup="Permitting" RecordType="Building" RecordCategory="New ' + kind + '" Address="' + where + '" Description="' + what +
    '" Balance="0" OtherOpenCount="0" BuildingCount="1" BuildingPermits="BLDNCC-2026-0' + building + "~" + state + "~" + status + "~99XX3~00000~0" + building + '" AccelaID1="99XX2" AccelaID2="00000" AccelaID3="0' + n + '"/>';
  return fixture("intake_report.xml").replace(/<Details RecordID="ZON-2099-00206"[^>]*\/>/, trade("BLDNCE", 1410, "Electrical", "4100 EXAMPLE RD", "New maintenance building", 1409, "W", "In Process") +
    trade("BLDNCH", 1411, "HVAC", "4100 EXAMPLE RD", "New maintenance building", 1409, "W", "In Process") +
    trade("BLDNCP", 1398, "Plumbing", "4212 EXAMPLE RD", "New shop", 1397, "I", "Issued"));
}

module.exports = {intake, TODAY, mainReport, issuance, issued, history, fixture};
