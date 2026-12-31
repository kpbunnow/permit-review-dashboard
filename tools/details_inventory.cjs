// Browser scenarios: Full Details keeps every fact, link, warning and recipient.
// Part of the "screen" area (tools/smoke/screen.cjs). Run just these with:
//   SMOKE_ONLY="details inventory" node tools/browser_smoke.cjs screen
//
// One record of each kind, synthetic, opened in the view that lists it. What
// the window must say is written down in tests/fixtures/details_inventory.json:
// each text under the place it belongs (the first line, the open work, beside
// the contacts, a named fold), each table row as one line so that a cell cannot
// move to another row, and every link, button and tick box. A text that is
// gone, or that slipped from sight into a fold, fails. When a layout change is
// meant, run with DETAILS_INVENTORY=write and review the file's difference as
// carefully as the code: a line that disappears is a fact staff lose.
//
// tests/fixtures/details_before.json is what each of these windows said before
// it was rearranged (7.53, commit 86efa4a). Every fact in it is still said, or
// said in other words by a rule of tools/details_compare.cjs. Written once from
// that version's page; for a new case, from it again:
//   git show 86efa4a:Permit_Review_Dashboard.html > OLD.html
//   DETAILS_BEFORE=OLD.html SMOKE_ONLY="details inventory: nothing" node tools/browser_smoke.cjs screen
"use strict";
const {readDetails, compareDetails} = require("./details_compare.cjs");
const {catchDrafts, assert, fs, path, root, historicXml} = require("./smoke/common.cjs");
const FILE = path.join(root, "tests/fixtures/details_inventory.json");
const siteApprovalsXml = fs.readFileSync(path.join(root, "tests/fixtures/site_approvals.xml"), "utf8");
const BEFORE = path.join(root, "tests/fixtures/details_before.json");
const NOW = new Date("2026-12-10T15:20:00Z");
const day=n=>{const d=new Date(NOW);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10)+"T09:00:00";};
const attr=o=>Object.entries(o).filter(([,v])=>v!==undefined&&v!==null).map(([k,v])=>k+'="'+String(v).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;")+'"').join(" ");
const wrap=(ns,rows,extra)=>'<Report xmlns="'+ns+'" Name="'+ns+'" DashboardSource="database"'+(extra||"")+'><Rows><Details_Collection>'+rows.map(r=>"<Details "+attr(r)+" />").join("")+'</Details_Collection></Rows></Report>';
const LONG="Plans reviewed against IBC 2015 as amended. 1) Provide a complete life-safety plan with occupant loads for each space, exit widths and travel distances. 2) Show the rated separation between the kitchen and the assembly area, with a listed assembly number. 3) Stair S2: guards shall be 42 inches; dimension the openings. 4) Accessible route: show slopes at the north entry and the clear floor space at each door. 5) Structural: submit sealed calculations for the new roof opening, and confirm the existing joists carry the added rooftop unit. 6) Energy: the envelope compliance report lists a different roof area from the drawings; correct one of them. 7) Provide a statement of special inspections. Upload one combined PDF with revisions clouded and a written response to each item. Partial resubmittals will not be reviewed.";
const main=[
 {RECORD_ID:"BLD-2099-00001",ADDR_LINE:"100 Example St",DESCRIPTION:"Commercial tenant alteration, second floor offices",Intake_STATUS_DATE:day(35),BALANCE_DUE:"250.00",ACTIVE_WORKFLOW:"Plan Review",
  PlanReview_STATUS:"Revision Received",PlanReview_ACTION_BY_NAME_FML:"Pat Example",PlanReview_STATUS_DATE:day(16),PlanReview_COMMENTS:"Revised stair details uploaded. Check the guard height at the landing.",
  ZoningReview_STATUS:"Assigned for Review",ZoningReview_ACTION_BY_NAME_FML:"Sam Test",ZoningReview_STATUS_DATE:day(5),ZoningReview_COMMENTS:"Bicycle parking count to be confirmed.",
  Prof_Business_Name:"Example Builders LLC",Prof_Phone1:"6085550101",Prof_Email:"office@example.com",ASI_CONTACT_PERSON:"Jamie Designer",ASI_TELEPHONE_NUMBER:"6085550110",ASI_EMAIL:"design@example.com",T_ID1:"99EXA",T_ID2:"00000",T_ID3:"00001"},
 {RECORD_ID:"BLD-2099-00002",ADDR_LINE:"200 Example St",DESCRIPTION:"Water heater and furnace replacement",Intake_STATUS_DATE:day(21),BALANCE_DUE:"40.00",ACTIVE_WORKFLOW:"Permit Issuance",
  Prof_Business_Name:"Sample Construction",Prof_Phone1:"6085550102",Prof_Email:"info@example.com",T_ID1:"99EXA",T_ID2:"00000",T_ID3:"00002"},
 {RECORD_ID:"BLD-2099-00008",ADDR_LINE:"800 Example St",DESCRIPTION:"Sunroom addition",Intake_STATUS_DATE:day(21),BALANCE_DUE:"40.00",ACTIVE_WORKFLOW:"Permit Issuance",
  PlanReview_STATUS:"Approved",PlanReview_ACTION_BY_NAME_FML:"Pat Example",PlanReview_STATUS_DATE:day(8),PlanReview_COMMENTS:"Approved with conditions on the drawings.",
  ZoningReview_STATUS:"Approved",ZoningReview_ACTION_BY_NAME_FML:"Sam Test",ZoningReview_STATUS_DATE:day(10),
  Prof_Business_Name:"Sample Construction",Prof_Phone1:"6085550102",Prof_Email:"info@example.com",T_ID1:"99EXA",T_ID2:"00000",T_ID3:"00008"},
 {RECORD_ID:"BLD-2099-00006",ADDR_LINE:"600 Placeholder Ln",DESCRIPTION:"Restaurant in an existing retail space with a new hood, two accessible toilet rooms, a rooftop unit and an outdoor eating area",Intake_STATUS_DATE:day(40),BALANCE_DUE:"0",ACTIVE_WORKFLOW:"Plan Review",
  PlanReview_STATUS:"Additional Info Required",PlanReview_ACTION_BY_NAME_FML:"Lee Placeholder",PlanReview_STATUS_DATE:day(12),PlanReview_COMMENTS:LONG,ZoningReview_STATUS:"Approved",ZoningReview_ACTION_BY_NAME_FML:"Sam Test",ZoningReview_STATUS_DATE:day(20),T_ID1:"99EXA",T_ID2:"00000",T_ID3:"00006"}];
const task=(id,n,t,who,extra)=>Object.assign({RecordID:id,ProcessId:"9"+n,StepId:n,Task:t,Active:"Y",Complete:"N",AssignedTo:who,AssignedDate:day(15),AssignedDept:"Example Section",ActionBy:who},extra);
const tasks=[task("BLD-2099-00001",1,"Plan Review","Pat Example",{ActionBy:"Alex Sample"}),task("BLD-2099-00001",2,"Zoning Review","Sam Test",{AssignedDept:"Zoning"}),task("BLD-2099-00006",3,"Plan Review","Lee Placeholder")];
const issuance=[{RecordGroup:"Permitting",RecordType:"Building",Active:"Y",Complete:"N",RecordID:"BLD-2099-00002",ProcessId:1,StepId:9,Task:"Permit Issuance",Status:"Ready",StatusDate:day(8),AssignedTo:"Robin Counter",AssignedDept:"Permit Counter",AssignedDate:day(8),Address:"200 EXAMPLE ST",Balance:"40.00",FeeItems:2,FeeNew:0,FeeNewAmount:0,Holds:0,OtherOpenCount:0, BuildingCount:0, ProfCount:1,IntakeDate:day(21),AccelaID1:"99EXA",AccelaID2:"00000",AccelaID3:"00002"}];
issuance.push(Object.assign({},issuance[0],{RecordID:"BLD-2099-00008",Address:"800 EXAMPLE ST",AccelaID3:"00008"}));
const lu=(task,o)=>Object.assign({Det_RecordId:"LNDSPR-2099-00003",Det_AgencyId:"MADISON",Det_TID1:"99LUP",Det_TID2:"00000",Det_TID3:"00003",Det_RecordType:"Site Plan Verification",Det_DetailedDescription:"Four-story mixed-use building with underground parking",Det_RecordStatus:"In Review",Det_RecordOpenDate:day(45),Det_SiteAddress:"300 EXAMPLE AVE, MADISON, WI 53703",Det_RespPartyName:"Rory Responsible",Det_RespPartyOrg:"Example Holdings LLC",Det_RespPartyEmail:"rory@example.com",Det_ApplicantName:"Avery Applicant",Det_ApplicantOrg:"Example Design",Det_ApplicantEmail:"avery@example.com",Det_RowSource:"LM Agency Verification Subtask",Det_ParentTask:"LM Agency Verification",Det_Task:task,Det_TaskStatus:"In Review",Det_IsActive:"Y",Det_IsComplete:"N",Det_DateAssigned:day(30),Det_DateStatus:day(20),Det_Comments:""},o);
const land=[lu("LM Agency Verification",{Det_RowSource:"Other Active Task",Det_ParentTask:"",Det_AssignedTo:"Lee Placeholder",Det_AssignedDept:"Planning",Det_DateStatus:day(30)}),
 lu("Fire Review",{Det_AssignedTo:"Pat Example",Det_AssignedDept:"Fire",Det_TaskStatus:"Additional Info Required",Det_Comments:"Show the aerial access lane and hydrant spacing.",Det_ActionBy:"Pat Example",Det_ActionByDept:"Fire"}),
 lu("Traffic Engineering Review",{Det_AssignedTo:"",Det_AssignedDept:"Traffic Engineering",Det_TaskStatus:"",Det_DateStatus:null}),
 lu("City Engineering Review",{Det_AssignedTo:"Alex Sample",Det_AssignedDept:"Engineering",Det_TaskStatus:"Revision Received",Det_DateStatus:day(3),Det_Comments:"Revised storm water plan received."}),
 lu("Parks Review",{Det_AssignedTo:"Robin Park",Det_AssignedDept:"Parks",Det_TaskStatus:"Approved",Det_IsActive:"N",Det_IsComplete:"Y",Det_DateStatus:day(12),Det_Comments:"Street tree plan approved."}),
 lu("Zoning Review",{Det_AssignedTo:"Sam Test",Det_AssignedDept:"Zoning",Det_TaskStatus:"Approved",Det_IsActive:"N",Det_IsComplete:"Y",Det_DateStatus:day(9)})];
const landXml=()=>'<Report DashboardSource="database" Name="Land Use Active Workflow Tasks" xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks"><TaskTablix><Details_Collection>'+land.concat(land24).map(r=>"<Details "+attr(r)+" />").join("")+'</Details_Collection></TaskTablix></Report>';
const issued=[{RecordID:"BLD-2099-00004",IssuedDate:day(60),Status:"Inspections",StatusDate:day(57),RecordGroup:"Permitting",RecordType:"Building",RecordSubType:"Residential",RecordCategory:"Addition",Address:"400 SAMPLE AVE",Description:"Garage addition with room above",Balance:"0.00",AccelaID1:"99EXA",AccelaID2:"00000",AccelaID3:"00004"}];
const issInsp=[{RecordID:"BLD-2099-00004",InspectionsDone:3,InspectionsPending:1,NextInspectionDate:day(-4),LastInspectionDate:day(6),LastInspectionType:"Rough Electrical",LastInspectionResult:"Failed"}];
const insp=[["3",6,"Rough Electrical","Pat Example","Failed","Box fill at the garage panel. Secure cable within 12 inches of each box."],["2",20,"Framing","Sam Test","Approved","Hangers corrected on site."],["1",45,"Footing","Sam Test","Approved",""]].map(x=>({RecordID:"BLD-2099-00004",InspectionId:x[0],InspectionDate:day(x[1]),InspectionType:x[2],Inspector:x[3],Result:x[4],ResultType:x[4]==="Failed"?"DENIED":x[4],ResultComment:x[5]}));
const con=(id,n,k,t,name,bus,ph,em)=>({RecordID:id,Kind:k,ContactType:t,Name:name,Business:bus,Phone:ph,Email:em,SortOrder:n});
const issCon=[con("BLD-2099-00004",1,"professional","Contractor","Pat Example","Example Builders LLC","6085550104","pat@example.com"),con("BLD-2099-00004",2,"professional","Electrician","Kim Sample","Sample Electric","6085550105","kim@example.com"),con("BLD-2099-00004",3,"contact","Owner","Robin Sample",null,"6085550106",null)];
const cert=[{RecordID:"BLDNCC-2099-00005",IssuedDate:day(300),Status:"Issued",RecordType:"Building",RecordSubType:"New Construction",RecordCategory:"Commercial",Address:"500 SAMPLE AVE",Description:"Office building, shell and core",AccelaID1:"99XX1",AccelaID2:"00000",AccelaID3:"00005",FeeState:"INVOICED",FeePaid:"Y",CoTaskStatus:"Pending",CoTaskActive:"Y",CoTaskReopened:"N",FireTask:"Y",FireApproved:"N",FireStatus:"Pending",FireDate:day(11),FireInspector:"Lee Placeholder",CoTaskStart:day(14),CoTaskStartFrom:"P",FinalResult:"Not Approved",FinalDate:day(9),FinalInspector:"Sam Test",Links:"ELE-2099-00511~New Electrical~Issued~Approved~"+day(20).slice(0,10)+"~Pat Example|HVA-2099-00512~New HVAC~Withdrawn~~|EAR-2099-00513~Early Start~Closed~~"},
 {RecordID:"BLDNCC-2099-00007",IssuedDate:day(300),Status:"Issued",RecordType:"Building",RecordSubType:"New Construction",RecordCategory:"Commercial",Address:"700 SAMPLE AVE",Description:"Warehouse",AccelaID1:"99XX1",AccelaID2:"00000",AccelaID3:"00007",FeeState:"INVOICED",FeePaid:"Y",CoTaskStatus:"Pending",CoTaskStatusDate:day(3).slice(0,10),CoTaskBy:"Pat Example",CoTaskComment:"Waiting for the synthetic easement",CoTaskActive:"Y",CoTaskReopened:"N",FireTask:"N",FireApproved:"N",CoTaskStart:day(14),CoTaskStartFrom:"T",FinalResult:"Approved",FinalDate:day(9),FinalInspector:"Sam Test",Links:"ELE-2099-00711~New Electrical~Issued~Approved~"+day(20).slice(0,10)+"~Pat Example"}];
// Completed before and open again: only an estimate of its start, which is not used (D-30).
cert.push(Object.assign({},cert[1],{RecordID:"BLDNCC-2099-00010",Address:"1000 SAMPLE AVE",Description:"Clinic",AccelaID3:"00010",CoTaskReopened:"Y",CoTaskStartFrom:"P",FinalResult:"Not Approved"}));
// Inspections without a date: the failed one, and one of the two still scheduled.
issued.push(Object.assign({},issued[0],{RecordID:"BLD-2099-00009",Address:"900 SAMPLE AVE",Description:"Porch",AccelaID3:"00009"}));
issInsp.push({RecordID:"BLD-2099-00009",InspectionsDone:1,InspectionsPending:2,InspectionsUndated:1,NextInspectionDate:day(5),LastInspectionType:"Framing",LastInspectionResult:"Failed"});
const inspUndated=[{RecordID:"BLD-2099-00009",InspectionId:"9",InspectionType:"Framing",Inspector:"Sam Test",Result:"Failed",ResultType:"DENIED",ResultComment:"Ledger bolts missing."}];
// Issued with Dana on file; a newer issuance answer names another applicant,
// so the contacts are in doubt (TRIAL-100).
issued.push(Object.assign({},issued[0],{RecordID:"BLD-2099-00011",Address:"1100 SAMPLE AVE",Description:"Fence",AccelaID3:"00011"}));
issInsp.push({RecordID:"BLD-2099-00011",InspectionsDone:0,InspectionsPending:0,InspectionsUndated:0});
issCon.push(con("BLD-2099-00011",1,"contact","Applicant","Dana Example",null,"6085550111","dana@example.com"));
const newerApplicant=Object.assign({},issuance[0],{RecordID:"BLD-2099-00011",Address:"1100 SAMPLE AVE",AccelaID3:"00011",ApplicantName:"Morgan Sample",ApplicantPhone:"6085550112",ApplicantEmail:"morgan@example.com"});
const certCon=[con("BLDNCC-2099-00005",1,"professional","Contractor","Pat Example","Example Builders LLC","6085550107","pat@example.com"),con("BLDNCC-2099-00005",3,"contact","Owner","Alex Sample",null,"6085550108",null),con("BLDNCC-2099-00005",4,"application","Application Contact","Lee Placeholder",null,null,"lee@example.com")];

// ---- Records whose facts come from more than one source --------------------
const mainRow=(n,o)=>Object.assign({RECORD_ID:"BLD-2099-000"+n,ADDR_LINE:n+"00 MIXED ST",DESCRIPTION:"Synthetic "+n,Intake_STATUS_DATE:day(38),BALANCE_DUE:"0.00",ACTIVE_WORKFLOW:"Plan Review",
  PlanReview_STATUS:"Approved",PlanReview_ACTION_BY_NAME_FML:"Pat Example",PlanReview_STATUS_DATE:day(20),T_ID1:"99EXA",T_ID2:"00000",T_ID3:"000"+n},o);
const issRow=(n,o)=>Object.assign({},issuance[0],{RecordID:"BLD-2099-000"+n,Address:n+"00 MIXED ST",AccelaID3:"000"+n,Balance:"0.00"},o);
const issuedRow=(n,o)=>{issInsp.push({RecordID:"BLD-2099-000"+n,InspectionsDone:0,InspectionsPending:0,InspectionsUndated:0});
  return Object.assign({},issued[0],{RecordID:"BLD-2099-000"+n,Address:n+"00 MIXED ST",Description:"Synthetic "+n,AccelaID3:"000"+n},o);};
// Approved, with Permit Issuance ready and open in Accela.
main.push(mainRow(20,{ACTIVE_WORKFLOW:"Permit Issuance"})); issuance.push(issRow(20));
// Issued, and Permit Issuance is still open with a balance, a fee and holds.
issued.push(issuedRow(21,{Balance:"40.00"})); issuance.push(issRow(21,{Balance:"40.00",FeeNew:1,Holds:2}));
// Two reports, two balances; its review is not finished.
main.push(mainRow(22,{PlanReview_STATUS:"Revision Received",BALANCE_DUE:"250.00"})); issued.push(issuedRow(22));
// A certificate whose permit still has Permit Issuance open.
cert.push(Object.assign({},cert[1],{RecordID:"BLDNCC-2099-00023",Address:"2300 MIXED ST",Description:"Synthetic 23",AccelaID3:"00023"}));
issuance.push(issRow(23,{RecordID:"BLDNCC-2099-00023",AccelaID1:"99XX1",Holds:1}));
// Site Plan does not report whether Fire Review is complete.
const lu24=(task,o)=>lu(task,Object.assign({Det_RecordId:"LNDSPR-2099-00024",Det_TID3:"00024",Det_SiteAddress:"2400 MIXED AVE, MADISON, WI 53703",Det_AssignedTo:"Sam Test",Det_AssignedDept:"Fire"},o));
const land24=[lu24("LM Agency Verification",{Det_RowSource:"Other Active Task",Det_ParentTask:""}),
 lu24("Fire Review",{Det_TaskStatus:"Additional Info Required",Det_IsComplete:"",Det_Comments:"Show the hydrant."}),
 lu24("Parks Review",{Det_TaskStatus:"Approved",Det_IsActive:"N",Det_IsComplete:"Y"})];
// An agency set aside but not complete beside an open one; and only such left (D-17).
const luOf=n=>(task,o)=>lu24(task,Object.assign({Det_RecordId:"LNDSPR-2099-000"+n,Det_TID3:"000"+n,Det_SiteAddress:n+"00 MIXED AVE, MADISON, WI 53703"},o)), lu31=luOf(31), lu32=luOf(32);
land24.push(lu31("LM Agency Verification",{Det_RowSource:"Other Active Task",Det_ParentTask:""}),lu31("Fire Review",{Det_TaskStatus:"Withdrawn"}),lu31("Traffic Engineering Review",{Det_TaskStatus:"In Review"}),
 lu32("LM Agency Verification",{Det_RowSource:"Other Active Task",Det_ParentTask:""}),lu32("Fire Review",{Det_TaskStatus:"Not Required"}),
 lu32("Parks Review",{Det_TaskStatus:"In Review",Det_IsActive:"N"}),lu32("Zoning Review",{Det_TaskStatus:"Approved",Det_IsActive:"N",Det_IsComplete:"Y"}));
// Permit Issuance with no workflow status, and only a filing date.
issuance.push(issRow(25,{Status:"",IntakeDate:null,FiledDate:day(30)}));
// Two sources name two Accela records; the review is open twice.
main.push(mainRow(26,{PlanReview_STATUS:"Assigned for Review"})); issuance.push(issRow(26,{AccelaID1:"98BAD"}));
tasks.push(task("BLD-2099-00026",1,"Plan Review","Pat Example"),task("BLD-2099-00026",2,"Plan Review","Lee Placeholder",{AssignedDate:day(18)}));
// Approved, but its task is still open in Accela.
main.push(mainRow(27,{ZoningReview_STATUS:"Assigned for Review",ZoningReview_ACTION_BY_NAME_FML:"Sam Test",ZoningReview_STATUS_DATE:day(6)}));
tasks.push(task("BLD-2099-00027",1,"Plan Review","Pat Example"));
// The same, opened from its own view; and "Not Required" at Permit Issuance.
main.push(mainRow(29),mainRow(30,{ACTIVE_WORKFLOW:"Permit Issuance",PlanReview_STATUS:"Not Required",ZoningReview_STATUS:"Approved",ZoningReview_ACTION_BY_NAME_FML:"Sam Test",ZoningReview_STATUS_DATE:day(20)}));
tasks.push(task("BLD-2099-00029",1,"Plan Review","Pat Example"),task("BLD-2099-00030",1,"Plan Review","Pat Example"));
// Issued, seen from Building Code; its inspections cannot be loaded.
main.push(mainRow(33,{PlanReview_STATUS:"Revision Received"})); issued.push(issuedRow(33));
const NO_INSPECTIONS="BLD-2099-00033";
// The active workflow report's date is not the one Online Intake has.
main.push(mainRow(28,{RECORD_ID:"BLDCOM-2099-00203",PlanReview_STATUS:null,PlanReview_ACTION_BY_NAME_FML:null,PlanReview_STATUS_DATE:null,ACTIVE_WORKFLOW:null,T_ID3:null,T_ID1:null,T_ID2:null}));

const CASES = [
  // name, record, section, view
  ["two reviews and a balance", "BLD-2099-00001", "bcr", "plan"],
  ["balance due at issuance", "BLD-2099-00002", "bcr", "issue"],
  ["Site Plan with agencies", "LNDSPR-2099-00003", "lu", "lu"],
  ["issued with inspections", "BLD-2099-00004", "bcr", "issued"],
  ["certificate with a Fire check", "BLDNCC-2099-00005", "bcr", "co"],
  ["certificate without a Fire task", "BLDNCC-2099-00007", "bcr", "co"],
  ["long comment, no contacts", "BLD-2099-00006", "bcr", "plan"],
  ["review done, permit at issuance", "BLD-2099-00008", "bcr", "plan"],
  ["one Historic review", "BLDRPR-2026-90001", "bcr", "hist"],
  ["two Historic reviews", "BLDRPR-2026-90008", "bcr", "hist"],
  ["intake waiting for information", "BLDRES-2099-00202", "bcr", "needinfo"],
  ["certificate reopened, no start date", "BLDNCC-2099-00010", "bcr", "co"],
  ["inspections without a date", "BLD-2099-00009", "bcr", "issued"],
  ["contacts that cannot be confirmed", "BLD-2099-00011", "bcr", "issued"],
  ["approved, Permit Issuance ready and open", "BLD-2099-00020", "bcr", "plan"],
  ["issued, Permit Issuance still open", "BLD-2099-00021", "bcr", "issued"],
  ["issued, two balances", "BLD-2099-00022", "bcr", "issued"],
  ["issued, from Building Code", "BLD-2099-00022", "bcr", "plan"],
  ["certificate, Permit Issuance still open", "BLDNCC-2099-00023", "bcr", "co"],
  ["Site Plan, completion not reported", "LNDSPR-2099-00024", "lu", "lu"],
  ["Site Plan, an agency set aside beside an open one", "LNDSPR-2099-00031", "lu", "lu"],
  ["Site Plan, only set-aside agencies left", "LNDSPR-2099-00032", "lu", "lu"],
  ["Permit Issuance without a status, filed", "BLD-2099-00025", "bcr", "issue"],
  ["two Accela records, open twice", "BLD-2099-00026", "bcr", "plan"],
  ["approved, task still open", "BLD-2099-00027", "bcr", "zon"],
  ["approved, task still open, from its view", "BLD-2099-00029", "bcr", "plan"],
  ["not required, task still open at issuance", "BLD-2099-00030", "bcr", "zon"],
  ["folded inspections that could not load", NO_INSPECTIONS, "bcr", "plan"],
  ["two filing dates", "BLDCOM-2099-00203", "bcr", "needinfo"]
];

// ---- What the open window says, place by place (runs in the page) ----------
function readWindow() {
  const d = document.getElementById("drawer"), clean = s => s.replace(/\s+/g, " ").trim()
    .replace(/\d{1,2}:\d\d [AP]M/g, "(time)");     // the reader's own time zone
  const out = {};
  const add = (place, text) => { if (text && !/^[\s—·✕:;,.()]+$/.test(text)) (out[place] = out[place] || []).push(text); };
  const placeOf = el => {
    const fold = el.closest("details");
    if (fold && !el.closest("summary")) return "fold " + fold.dataset.fold;
    return el.closest(".drawer-head") ? "head" : el.closest(".dr-decision") ? "first line" : el.closest(".dr-warnings") ? "warnings" :
      el.closest(".dr-side") ? "side" : el.closest(".dr-work") ? "work" : "below";
  };
  // {words} are only read aloud; every other word is on the screen.
  const aloud = el => !!el.closest(".visually-hidden");
  const walk = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const el = n.parentElement, text = clean(n.textContent);
    if (el.closest(".tmpl-off,thead,tbody,dl")) continue;           // tables and pairs are read as lines, below
    add(placeOf(el), aloud(el) ? "{" + text + "}" : text);
  }
  const words = el => { const t = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const x = clean(n.textContent); if (x) t.push(aloud(n.parentElement) ? "{" + x + "}" : x); } return t.join(" "); };
  d.querySelectorAll("tbody tr").forEach(r => {
    const heads = [...r.closest("table").querySelectorAll("thead th")].map(words);
    add(placeOf(r), [...r.children].map((c, i) => (heads[i] || "") + ": " + (words(c) || "(blank)")).join(" | "));
  });
  d.querySelectorAll("dl dt").forEach(k => add(placeOf(k), words(k) + ": " + words(k.nextElementSibling)));
  d.querySelectorAll("a[href],button,input,summary").forEach(e => {
    if (e.closest(".tmpl-off")) return;
    const what = e.tagName === "A" ? "link " + e.getAttribute("href") : e.tagName === "INPUT" ? e.type + " " + (e.dataset.email || e.value) :
      e.tagName === "SUMMARY" ? "opens" : "button " + (e.dataset.copy || e.dataset.dial || "");
    const fold = e.tagName === "SUMMARY" ? null : e.closest("details");
    add("controls" + (fold ? " in fold " + fold.dataset.fold : ""), clean(what + " " + (e.getAttribute("aria-label") || (e.tagName === "INPUT" ? "" : e.textContent))));
  });
  d.querySelectorAll("[title]").forEach(e => { if (!e.closest(".tmpl-off")) add("hover, " + placeOf(e), clean(e.title)); });
  return out;
}

// What `now` no longer has, or has only elsewhere. Every copy counts. A text
// may be added without failing; a control may not: a second Create Email or a
// recipient nobody asked for is a fault too.
function lost(want, now) {
  const out = [];
  for (const [place, texts] of Object.entries(want)) {
    const left = (now[place] || []).slice();
    for (const text of texts) {
      const i = left.indexOf(text);
      if (i >= 0) { left.splice(i, 1); continue; }
      const seen = Object.keys(now).filter(k => k !== place && now[k].includes(text));
      out.push(place + ": " + text + (seen.length ? "  [now in " + seen.join(", ") + "]" : ""));
    }
    if (place.startsWith("controls")) left.forEach(x => out.push(place + ": not expected: " + x));
  }
  return out;
}

async function start(p, origin, opt) {
  opt = opt || {};
  await p.setViewportSize({width: opt.width || 1536, height: opt.height || 864});
  await p.clock.install({time: NOW});
  await p.addInitScript(t => localStorage.setItem("permit-dash-theme", t), opt.theme || "light");
  const fail = opt.fail || new Set();
  const answer = async (glob, body, schema) => p.route(glob, r => fail.has(glob) ? r.fulfill({status: 503, contentType: "text/plain", body: "Synthetic failure"}) :
    r.fulfill({contentType: "application/xml", body, headers: Object.assign({"X-Dashboard-Freshness": "live"}, schema ? {"X-Dashboard-Schema": String(schema)} : {})}));
  await answer("**/ssrs.xml", '<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow" DashboardSource="database"><Tablix1><Details_Collection>' +
    main.map(r => "<Details " + attr(r) + " />").join("") + "</Details_Collection></Tablix1></Report>");
  await answer("**/historic.xml", historicXml);
  await answer("**/landuse.xml", landXml());
  await answer("**/site_approvals.xml", siteApprovalsXml, 1);
  await answer("**/db/tasks.xml", wrap("DashboardWorkflowTasks", tasks), 2);
  await answer("**/db/issuance.xml", wrap("DashboardPermitIssuance", issuance), 3);
  await answer("**/db/issued.xml", wrap("DashboardIssuedPermits", issued), 3);
  await answer("**/db/issued_inspections.xml", wrap("DashboardIssuedInspections", issInsp), 1);
  await answer("**/db/issued_contacts.xml", wrap("DashboardIssuedContacts", issCon), 1);
  // Each permit's own inspections, under its own scope.
  await p.route("**/db/inspections.xml?*", r => { const id = new URL(r.request().url()).searchParams.get("record");
    if (id === NO_INSPECTIONS) return r.fulfill({status: 503, contentType: "text/plain", body: "Synthetic failure"});
    return r.fulfill({contentType: "application/xml", headers: {"X-Dashboard-Freshness": "live", "X-Dashboard-Schema": "1"},
      body: wrap("DashboardInspections", insp.concat(inspUndated).filter(x => x.RecordID === id), ' DashboardScope="record=' + id + '" DashboardSchema="1"')}); });
  await answer("**/db/certificates.xml", wrap("DashboardCertificates", cert), 3);
  await answer("**/db/certificate_contacts.xml", wrap("DashboardCertificateContacts", certCon), 1);
  await answer("**/db/intake.xml", fs.readFileSync(path.join(root, "tests/fixtures/intake_report.xml"), "utf8"), 2);
  await p.goto(origin);
  await idle(p);
}
const idle = p => p.waitForFunction(() => document.querySelectorAll("#list .rec").length > 0 && !document.getElementById("refreshBtn").disabled);
async function open(p, [, id, section, view]) {
  if (await p.locator("#drawer").evaluate(e => !e.classList.contains("hidden"))) await p.keyboard.press("Escape");
  const pick = async sel => { const i = p.locator(sel); if (!(await i.isChecked())) await i.locator("..").click(); };
  await pick('#sectionSwitch input[value="' + section + '"]');
  if (view === "needinfo") { await pick("input[name=rt][value=issue]"); await p.locator("#queueChips [data-queue-view=needinfo]").click(); }
  else if (section === "bcr") await pick('input[name=rt][value="' + view + '"]');
  const row = p.locator('.rec[data-record-id="' + id + '"]:not(.hidden)');
  await row.waitFor(); await idle(p);
  await row.locator(".details-btn").click();
  // Opening a view can read its reports again after the list is there: until
  // each has arrived and is drawn, the window says so, truthfully. ("networkidle"
  // does not wait for that: it stays reached once the page has been idle.)
  await p.waitForFunction(() => !document.querySelector("#drawerBody .scoped-loading") && !/loading|Refreshing/i.test(document.getElementById("drawerBody").textContent));
}
async function openCase(p, c) {
  await open(p, c);
  if (c[0] === "contacts that cannot be confirmed") {
    // Issuance is read again, after the contacts, in the view that reads it alone.
    await p.keyboard.press("Escape");
    await p.route("**/db/issuance.xml", r => r.fulfill({contentType: "application/xml", body: wrap("DashboardPermitIssuance", issuance.concat(newerApplicant)),
      headers: {"X-Dashboard-Freshness": "live", "X-Dashboard-Schema": "3"}}));
    await p.locator("input[name=rt][value=issue]").locator("..").click(); await idle(p);
    await p.clock.runFor(1000); await refresh(p);
    await open(p, c);
  }
}
const caseNamed = name => CASES.find(c => c[0] === name);
const refresh = async p => { await p.evaluate(() => document.getElementById("refreshBtn").click()); await p.waitForTimeout(50); await idle(p); };

module.exports = async function (scenario, origin) {
  await scenario("details inventory: every fact, link, warning and recipient of each kind of record is in its place, in both themes and on a narrow window", async p => {
    const wanted = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {}, found = {}, problems = [];
    await start(p, origin);
    for (const c of CASES) {
      await openCase(p, c);
      const now = found[c[0]] = await p.evaluate(readWindow);
      if (c[0] === "contacts that cannot be confirmed") {
        // Create Email, under those words, writes to the address ticked.
        const drafts = await catchDrafts(p);
        await p.locator("#drawerBody .pick").first().check(); await p.locator("#drawerBody .emailsel").click();
        await p.locator("#drawerBody .email-note").waitFor();
        await p.waitForFunction(() => /Permit-draft/.test(document.querySelector("#drawerBody .email-note").textContent));
        now["create email"] = drafts[0][1].to;
      }
      lost(wanted[c[0]] || {"nothing written down": [c[0]]}, now).forEach(x => problems.push(c[0] + " / " + x));
      const ids = await p.evaluate(() => [...document.querySelectorAll("#drawer [id]")].map(e => e.id));
      assert.equal(new Set(ids).size, ids.length, "ids in the window are unique");
    }
    if (process.env.DETAILS_INVENTORY === "write") { fs.writeFileSync(FILE, JSON.stringify(found, null, 1) + "\n"); return; }
    assert.deepEqual(problems, []);
    assert.deepEqual(Object.keys(wanted), CASES.map(c => c[0]));
    // The comparison itself notices each kind of loss.
    await open(p, CASES[0]);
    // The City's own work waits on nobody else: no "Waiting On" (staff, 5.47).
    // Its next step is the Action Center's (7.90); no gap, at any width.
    for (const width of [1536, 960, 768, 390]) {
      await p.setViewportSize({width, height: 864});
      const line = await p.locator("#drawer .dr-decision").evaluate(e => ({names: [...e.querySelectorAll("dt")].map(x => x.textContent),
        first: e.getBoundingClientRect(), cells: [...e.children].map(x => x.getBoundingClientRect().toJSON())}));
      assert.deepEqual(line.names, ["Building Code Review", "Next Step", "Assigned To", "Age"]);
      if (width > 400) {
        // Four answers fold to two lines on a narrow window, as every other record's do.
        assert.equal(new Set(line.cells.map(c => c.top)).size, width > 900 ? 1 : 2, "lines at " + width);
        if (width > 900) line.cells.forEach((c, i) => assert.ok(Math.abs((i < line.cells.length - 1 ? line.cells[i + 1].left - 28 : line.first.right) - c.right) < 2, "a gap at " + width + ": " + JSON.stringify(line)));
      }
    }
    await p.setViewportSize({width: 1536, height: 864});
    for (const [sel, place] of [[".pick", "controls"], [".dr-comment", "work"], [".dd-cell:nth-child(4)", "first line"], [".dr-work tbody tr", "work"], ["#drawerActions a", "controls"]]) {
      const gone = await p.evaluate(sel => { const e = document.querySelector("#drawer " + sel), at = document.createComment(""); e.replaceWith(at); window.__back = () => at.replaceWith(e); }, sel);
      const missed = lost(wanted[CASES[0][0]], await p.evaluate(readWindow));
      assert.ok(missed.some(x => x.startsWith(place)), sel + " removed unnoticed");
      await p.evaluate(() => window.__back());
    }
    // Moving a fact into a fold is a loss of sight.
    await p.evaluate(() => { const f = document.querySelector("#drawer .dr-fold-b"); f.appendChild(document.querySelector("#drawer .dr-comment")); });
    assert.match(lost(wanted[CASES[0][0]], await p.evaluate(readWindow)).join("\n"), /^work: .*\[now in fold values\]/m);
    // Dark, and as wide as a 200% zoom of the office screen and as a phone:
    // the same words, all on the screen, nothing wider than the window.
    await p.keyboard.press("Escape");
    await p.evaluate(() => { document.documentElement.setAttribute("data-theme", "dark"); });
    for (const [width, height] of [[1536, 864], [768, 432], [390, 800]]) {
      await p.setViewportSize({width, height});
      for (const c of [CASES[2], CASES[4], CASES[6]]) {
        await open(p, c);
        assert.deepEqual(lost(wanted[c[0]], await p.evaluate(readWindow)), [], c[0] + " at " + width);
        const fit = await p.evaluate(() => {
          const d = document.getElementById("drawer"), seen = [...d.querySelectorAll("*")].filter(e => e.getClientRects().length && !e.closest(".visually-hidden,.rd-wrap,thead"));
          return {wide: d.scrollWidth - d.clientWidth, out: seen.filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.className),
            unreadable: seen.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && getComputedStyle(e).color === getComputedStyle(d).backgroundColor).length};
        });
        assert.deepEqual(fit, {wide: 0, out: [], unreadable: 0}, c[0] + " at " + width);
      }
    }
  });

  // The box is a live region: rewritten, it is read aloud again. The warning
  // has an apostrophe ("this record's"), which the browser gives back unescaped.
  await scenario("details inventory: idle minutes write nothing in the warnings box, and a new warning is written", async p => {
    await start(p, origin);
    await open(p, caseNamed("two Accela records, open twice"));
    const box = p.locator("#drawerBody .dr-warnings");
    assert.match(await box.innerText(), /this record's Accela key/);
    await box.evaluate(e => { window.__writes = 0; new MutationObserver(l => { window.__writes += l.filter(m => m.type === "childList").length; }).observe(e, {childList: true, subtree: true, characterData: true}); });
    const writes = () => p.evaluate(() => new Promise(r => queueMicrotask(() => r(window.__writes))));
    await p.clock.runFor(4 * 60000);
    assert.equal(await writes(), 0);
    // Four hours on the copy is old: that is new, and it is said.
    await p.clock.runFor(4 * 3600000);
    assert.match(await box.innerText(), /this record's Accela key[\s\S]*Active Workflow was last loaded/);
    const said = await writes();
    await p.clock.runFor(2 * 60000);
    assert.ok(said > 0);
    assert.equal(await writes(), said);
  });

  await scenario("details inventory: nothing the window said before it was rearranged is lost, and a missing fact is noticed", async p => {
    const old = process.env.DETAILS_BEFORE;
    if (old) await p.route(origin + "/", r => r.fulfill({contentType: "text/html", body: fs.readFileSync(old, "utf8")}));
    const before = old ? {} : JSON.parse(fs.readFileSync(BEFORE, "utf8")), problems = [];
    const read = () => p.evaluate("(" + readDetails + ")(document.getElementById('drawer'))");
    await start(p, origin);
    for (const c of CASES) {
      await openCase(p, c);
      const now = await read();
      if (old) { before[c[0]] = now; continue; }
      compareDetails(before[c[0]], now).filter(x => x.kind === "lost").forEach(x => problems.push(c[0] + " / " + x.what + ": " + x.was));
    }
    if (old) { fs.writeFileSync(BEFORE, JSON.stringify(before, null, 1) + "\n"); return; }
    assert.deepEqual(problems, []);
    assert.deepEqual(Object.keys(before), CASES.map(c => c[0]));
    // Each fault below was once in the window and passed every check.
    const fault = async (name, change, what) => {
      await openCase(p, caseNamed(name));
      await p.evaluate(change);
      const missed = compareDetails(before[name], await read()).filter(x => x.kind === "lost").map(x => x.what + ": " + x.was).join("\n");
      assert.match(missed, what, name);
    };
    await fault("two Accela records, open twice", () => document.querySelector("#drawer .dr-warnings p").remove(), /record identity: sources disagree/i);
    await fault("two Accela records, open twice", () => [...document.querySelectorAll("#drawer .rd-sub")].filter(e => /^Also active/.test(e.textContent)).forEach(e => e.remove()), /also active: Lee Placeholder|also active: Pat Example/i);
    await fault("Permit Issuance without a status, filed", () => { const d = document.querySelector("#drawer .dd-cell:last-child .rd-sub"); d.textContent = d.textContent.replace("the date it was filed", "intake"); document.querySelector("#drawer .pg-date").remove(); }, /^Filed: 11\/10\/2026$/im);
    await fault("Permit Issuance without a status, filed", () => [...document.querySelectorAll("#drawer .rd-sub")].filter(e => /^Status Date/.test(e.textContent)).forEach(e => e.remove()), /Status Date/i);
    await fault("two reviews and a balance", () => document.querySelector("#drawer .pg-date").textContent = "11/06/2026", /^Intake: 11\/05\/2026$/im);
    await fault("issued, Permit Issuance still open", () => document.querySelector("#drawer .dr-open").remove(), /Permit Issuance: At Permit Issuance/i);
    await fault("issued, two balances", () => [...document.querySelectorAll("#drawer .rd-sub")].filter(e => /\$250/.test(e.textContent)).forEach(e => e.remove()), /Balance Due: \$250/i);
    for (const [name, row] of [["approved, Permit Issuance ready and open", "iss"], ["Site Plan, completion not reported", "lu"]])
      await fault(name, new Function("const tr = document.querySelector('#drawer .dr-reviews tr[data-track=" + row + "]'), f = document.createElement('details');" +
        "f.className = 'dr-fold'; f.dataset.fold = 'done'; f.append(tr.closest('.dr-reviews')); document.querySelector('#drawer .dr-below').append(f);"), /open task folded away/i);
  });

  await scenario("details inventory: at 200% zoom the head takes a fifth of the window at most, and the number and Close stay in sight", async p => {
    for (const [width, height] of [[768, 432], [960, 540]]) {
      await p.setViewportSize({width, height});
      if (width === 768) await start(p, origin, {width, height});
      await open(p, caseNamed("long comment, no contacts"));
      const box = sel => p.locator(sel).boundingBox();
      assert.equal(await p.locator("#drawer").evaluate(e => e.scrollTop), 0);
      assert.equal(await p.locator("#drawerActions a").isVisible(), true);
      await p.mouse.move(width / 2, height / 2); await p.mouse.wheel(0, 2000);
      await p.waitForFunction(() => document.getElementById("drawer").scrollTop > 100);
      for (const sel of ["#drawerTitle", "#drawerClose"]) {
        const b = await box(sel);
        assert.ok(b.y >= 0 && b.y + b.height <= height / 5, sel + " at " + width + ": " + JSON.stringify(b));
      }
      assert.ok((await box("#drawerActions")).y < 0, "the buttons scroll away");
      // Keyboard focus is not left under the head.
      await p.locator("#drawerClose").focus();
      for (let i = 0; i < 9; i++) {
        await p.keyboard.press("Tab");
        const at = await p.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return {what: e.id || e.className, seen: !!t && (e === t || e.contains(t) || t.contains(e))}; });
        assert.ok(at.seen, JSON.stringify(at));
      }
      // The next permit starts at the top.
      await open(p, CASES[0]);
      assert.equal(await p.locator("#drawer").evaluate(e => e.scrollTop), 0);
    }
  });

  await scenario("details inventory: a refresh keeps the open fold, the tick, the focus and the place; the next permit starts clean; a failed refresh is said", async p => {
    const fail = new Set();
    await start(p, origin, {fail, height: 420});
    await open(p, caseNamed("certificate with a Fire check"));
    const at = () => p.evaluate(() => { const e = document.activeElement; return e.id || e.dataset.email || e.className; });
    const order = [];
    await p.locator("#drawerTitle").focus();
    do { await p.keyboard.press("Tab"); order.push(await at()); } while (order.length < 30 && order.filter(x => x === order[0]).length < 2);
    assert.deepEqual(order.slice(0, 4), ["pid dr-btn", "pid-copy dr-btn", "addr dr-btn", "drawerClose"]);
    assert.deepEqual(order.slice(-4, -1), ["emailsel", "drFold-certificate-facts", "drFold-certificate-others"]);
    await p.locator("#drFold-certificate-facts").focus(); await p.keyboard.press("Enter");
    await p.locator('#drawer .pick[data-email="lee@example.com"]').check();
    const y = await p.locator("#drawer").evaluate(e => e.scrollTop);
    assert.ok(y > 0);
    const state = () => p.evaluate(() => ({folds: [...document.querySelectorAll("#drawer .dr-fold[open]")].map(f => f.dataset.fold),
      ticked: [...document.querySelectorAll("#drawer .pick:checked")].map(e => e.dataset.email)}));
    const kept = {folds: ["certificate-facts"], ticked: ["lee@example.com"]};
    await refresh(p);
    assert.deepEqual(await state(), kept); assert.equal(await at(), "lee@example.com");
    assert.equal(await p.locator("#drawer").evaluate(e => e.scrollTop), y);
    assert.equal(await p.locator("#drawer .dr-warnings p").count(), 0);
    fail.add("**/db/certificates.xml"); await refresh(p);
    assert.match(await p.locator("#drawer .dr-warnings").innerText(), /^Certificate Of Occupancy could not be refreshed; the copy shown is from /);
    assert.deepEqual((await state()).folds, kept.folds);
    fail.clear(); await refresh(p);
    assert.equal(await p.locator("#drawer .dr-warnings p").count(), 0);
    await p.keyboard.press("Escape");
    assert.deepEqual(await p.evaluate(() => [document.activeElement.className, document.activeElement.closest(".rec").dataset.recordId]), ["details-btn", "BLDNCC-2099-00005"]);
    await open(p, caseNamed("certificate without a Fire task"));
    assert.deepEqual(await state(), {folds: [], ticked: []});
  });
};
