// End-to-end tests of the report-ingest path: XML text -> parseReportXml ->
// permits -> permitCategories. Uses the synthetic fixture in tests/fixtures/
// and the small DOMParser stand-in in harness.js (Node has no DOMParser).
//
//   node --test tests/js/parse.test.js

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./harness");

const D = load();
test("Historic schema rejects inserted columns and accepts named data elements", () => {
  const row = {cell0:'BLDRES-2026-88001',cell10:'2026-03-01',cell15:'Test Reviewer',cell16:'Approved',cell24:'88001'};
  const moved = Object.fromEntries(Object.entries(row).map(([k,v]) => [+k.slice(4)>=11 ? 'cell'+(+k.slice(4)+1) : k,v]));
  assert.match(D.historicLayoutProblem([moved]), /Unexpected positional/);
  const named = '<Report xmlns="ActiveLandmarkHistoricReviewPermits"><Details RecordID="BLDRES-2026-88001" IntakeDate="2026-03-01" HistoricReviewer="Test Reviewer" HistoricStatus="Approved"/></Report>';
  const rows = D.parseHistoricXml(named);
  assert.equal(rows[0].cell15, 'Test Reviewer');
  assert.equal(rows[0].cell16, 'Approved');
});

test("Historic only fills a missing main description", () => {
  const p = D.makePermit('TEST-2026-1');
  p.description = 'Current main description';
  D.mergeHistoricRow(p, {cell4:'An older Historic description that happens to be much longer'});
  assert.equal(p.description, 'Current main description');
});
const FIXTURE = fs.readFileSync(
  path.join(__dirname, "..", "fixtures", "sample_report.xml"), "utf8");

const wrap = (inner) =>
  '<Report xmlns="Permit_Active_Workflow"><Details_Collection>' + inner +
  "</Details_Collection></Report>";

test("fixture: counts, merge of duplicate RECORD_IDs, skipped rows", () => {
  const r = D.parseReportXml(FIXTURE, "The report");
  assert.equal(r.total, 6);                 // <Details> elements in the file
  assert.equal(r.skipped, 1);               // the row with no RECORD_ID
  assert.equal(r.permits.size, 4);          // TEST-2026-0004 appears twice
  assert.deepEqual([...r.permits.keys()],   // insertion order is file order
    ["TEST-2026-0001", "TEST-2026-0002", "TEST-2026-0003", "TEST-2026-0004"]);
});

test("fixture: fields come through, entities decoded, longest description wins", () => {
  const r = D.parseReportXml(FIXTURE, "The report");
  assert.equal(r.permits.get("TEST-2026-0002").description, "Garage & shed");
  assert.equal(r.permits.get("TEST-2026-0004").description,
    "a longer description of the same permit");
  assert.equal(r.permits.get("TEST-2026-0001").balance_due, "125.50");
});

test("fixture: each permit lands in the expected category", () => {
  const r = D.parseReportXml(FIXTURE, "The report");
  // Spread: arrays from the vm sandbox have a different Array prototype.
  const cats = (id) => [...D.permitCategories(r.permits.get(id))];
  assert.deepEqual(cats("TEST-2026-0001"), ["In Line For Initial Review"]);
  assert.deepEqual(cats("TEST-2026-0002"), ["Needs Review"]);
  assert.deepEqual(cats("TEST-2026-0003"),
    ["Revisions Needed", "Approved – Awaiting Other Review"]);
  assert.deepEqual(cats("TEST-2026-0004"),
    ["Approved – Awaiting Other Review", "Needs Review"]);
});

test("a UTF-8 BOM before the XML is tolerated", () => {
  const r = D.parseReportXml("﻿" + FIXTURE, "The report");
  assert.equal(r.permits.size, 4);
});

test("single-quoted attributes and numeric entities parse", () => {
  const r = D.parseReportXml(
    wrap("<Details RECORD_ID='X-1' DESCRIPTION='A &#38; B &#x26; C' />"), "The report");
  assert.equal(r.permits.get("X-1").description, "A & B & C");
});

test("error: empty and whitespace-only responses", () => {
  assert.throws(() => D.parseReportXml("", "The report"), /came back empty/);
  assert.throws(() => D.parseReportXml("  \n ", "The report"), /came back empty/);
  assert.throws(() => D.parseReportXml(null, "That file"), /That file came back empty/);
});

test("error: an HTML sign-in / error page is recognised as such", () => {
  const page = "<!DOCTYPE html><html><body>Sign in</body></html>";
  assert.throws(() => D.parseReportXml(page, "The report"),
    /looks like a web page, not report data/);
});

test("error: malformed XML is reported as unreadable, with a snippet", () => {
  for (const bad of [
    wrap("<Details RECORD_ID='X-1'>"),                    // unclosed element
    '<Report xmlns="Permit_Active_Workflow"><Details></Report>', // mismatched
    "this is just text",                                  // no XML at all
    "<Report><Details RECORD_ID='1' /></Report> <<junk",  // stray "<"
  ]) {
    assert.throws(() => D.parseReportXml(bad, "The report"),
      /Could not read the report as XML/, bad);
  }
});

test("recognized empty report is a success; arbitrary empty XML is rejected", () => {
  assert.equal(D.parseReportXml('<Report xmlns="Permit_Active_Workflow"/>').permits.size, 0);
  assert.throws(
    () => D.parseReportXml('<Report/>', "The report"),
    /contains no permit records/);
  assert.throws(() => D.parseReportXml('<Report xmlns="DifferentReport"><Details RECORD_ID="X"/></Report>'), /different report/);
  assert.throws(() => D.parseReportXml(wrap('<Details DESCRIPTION="missing columns"/>')), /RECORD_ID is missing/);
});

test("the source label is used in messages", () => {
  assert.throws(() => D.parseReportXml("", "That file"), /^Error: That file came back empty/);
});

// ---------------------------------------------------------------------------
// The Historic report: a second report, columns named by position.
// ---------------------------------------------------------------------------
const HIST = fs.readFileSync(
  path.join(__dirname, "..", "fixtures", "historic_report.xml"), "utf8");

function loadHistoric(mainXml) {
  const data = mainXml ? D.parseReportXml(mainXml, "The report") : { permits: new Map() };
  const rows = D.parseHistoricXml(HIST);
  const merged = D.mergeHistoricRows(data.permits, rows);
  return { permits: data.permits, rows, merged };
}

test("historic: rows are read and the layout check passes on the right report", () => {
  const rows = D.parseHistoricXml(HIST);
  assert.equal(rows.length, 9);
  assert.equal(rows[0].cell0, "BLDRPR-2026-90001");
  assert.equal(D.historicLayoutProblem(rows), "");
});

test("historic: a permit in both reports gets a Historic track; one only here stands alone", () => {
  const { permits, merged } = loadHistoric(FIXTURE);
  assert.equal(merged.rows, 9);
  // 4 main permits + 8 historic-only
  assert.equal(permits.size, 12);
  const both = permits.get("TEST-2026-0002");
  assert.equal(both.has_plan, true);          // still has its main-report review
  assert.equal(both.has_hist, true);
  assert.equal(both.hist_status, "Resubmit");
  assert.equal(both.hist_reviewer, "Hannah Historian");
  assert.equal(both.description, "Garage & shed");   // main report stays authoritative
  const only = permits.get("BLDRPR-2026-90001");
  assert.equal(only.has_plan, false);
  assert.equal(only.has_zon, false);
  assert.equal(only.has_hist, true);
  assert.equal(only.address.length > 0, true);
  assert.equal(only.hist_district, "Third Lake Ridge");
});

test("historic: statuses map onto the existing categories", () => {
  const { permits } = loadHistoric(null);
  const cat = (id) => D.histTrack(permits.get(id))[0];
  assert.equal(cat("BLDRPR-2026-90001"), "In Line For Initial Review");   // blank status
  assert.equal(cat("TEST-2026-0002"), "Revisions Needed");                // Resubmit
  assert.equal(cat("BLDRPR-2026-90003"), "Approved – Awaiting Other Review");
  assert.equal(cat("BLDRPR-2026-90004"), null);                           // Not Required: inactive
  assert.equal(cat("BLDHVA-2026-90005"), "Other");                        // unknown status
  assert.equal(cat("BLDRPR-2026-90006"), "Needs Review");                 // assigned
});

test("historic: contacts and Accela ids come through; the intake date is read", () => {
  const { permits } = loadHistoric(null);
  const p = permits.get("BLDRPR-2026-90001");
  assert.equal(Object.keys(p.contacts).length, 1);
  assert.equal(p.accela_id1, "26PER");
  assert.equal(p.accela_id3, "90001");
  assert.equal(D.parseDate(p.intake_raw).getMonth(), 2);                  // March
  const both = permits.get("TEST-2026-0002");
  assert.equal(Object.keys(both.designers).length, 1);
});

test("historic: a re-ordered report is refused instead of misread", () => {
  // Swap the permit-number and address columns: the permit-number column no
  // longer holds permit numbers.
  const swapped = HIST.replace(/cell0=/g, "cellX=").replace(/cell1=/g, "cell0=").replace(/cellX=/g, "cell1=");
  assert.throws(() => D.parseHistoricXml(swapped), /different layout/);
  // The intake-date column holding something else.
  const noDates = HIST.replace(/cell10=/g, "cellY=").replace(/cell4=/g, "cell10=").replace(/cellY=/g, "cell4=");
  assert.throws(() => D.parseHistoricXml(noDates), /different layout/);
});

test("historic: the wrong report, a web page and an empty export are told apart", () => {
  assert.throws(() => D.parseHistoricXml(FIXTURE), /different report/);
  assert.throws(() => D.parseHistoricXml("<html><body>Sign in</body></html>"), /web page/);
  assert.throws(() => D.parseHistoricXml(""), /empty/);
  const empty = '<Report Name="Active Landmark Historic Review Permits" ' +
    'xmlns="Active_x0020_Landmark_x0020_Historic_x0020_Review_x0020_Permits"><PermitTablix/></Report>';
  assert.deepEqual(Array.from(D.parseHistoricXml(empty)), []);            // valid, just no rows
});

test("historic: a duplicated permit keeps one Historic snapshot, whatever the row order", () => {
  const a = '<Details cell0="BLDRPR-2026-95000" cell10="2026-03-01T00:00:00" cell16="Assigned for Review" cell18="2026-03-02T00:00:00" cell15="Early Person" />';
  const b = '<Details cell0="BLDRPR-2026-95000" cell10="2026-03-01T00:00:00" cell16="Approved" cell18="2026-03-09T00:00:00" cell15="Later Person" />';
  const wrapH = (x) => '<Report Name="Active Landmark Historic Review Permits" ' +
    'xmlns="Active_x0020_Landmark_x0020_Historic_x0020_Review_x0020_Permits"><PermitTablix>' + x + '</PermitTablix></Report>';
  for (const order of [a + b, b + a]) {
    const permits = new Map();
    D.mergeHistoricRows(permits, D.parseHistoricXml(wrapH(order)));
    const p = permits.get("BLDRPR-2026-95000");
    assert.equal(p.hist_status, "Approved");
    assert.equal(p.hist_reviewer, "Later Person");
  }
});

test("historic: health counts treat a Historic-only permit as having a review", () => {
  const { permits } = loadHistoric(null);
  const c = D.healthCounts(permits.values());
  assert.equal(c.noStatus, 0);                                  // none are "no review at all"
  assert.deepEqual(Array.from(c.inactiveIds), ["BLDRPR-2026-90004"]);  // Not Required only
  assert.deepEqual(Array.from(c.unknownIds), ["BLDHVA-2026-90005"]);
});

test("historic: which track each review type reads", () => {
  assert.equal(D.trackFor("plan"), "plan");
  assert.equal(D.trackFor("zon"), "zon");
  assert.equal(D.trackFor("sign"), "zon");
  assert.equal(D.trackFor("hist"), "hist");
});

test("freshness: each report is judged on its own state, age and source", () => {
  const now = new Date(2026, 10, 22, 14, 0);
  const at = new Date(2026, 10, 22, 13, 30);
  assert.equal(D.freshnessState(undefined, now), "loading");
  assert.equal(D.freshnessState({ loading: true }, now), "loading");
  assert.equal(D.freshnessState({ loading: true, at, ok: true }, now), "refreshing");
  assert.equal(D.freshnessState({ ok: true, at, source: "server" }, now), "current");
  assert.equal(D.freshnessState({ ok: true, at: new Date(2026, 10, 22, 9, 59), source: "server" }, now), "old");
  assert.equal(D.freshnessState({ ok: true, at, source: "file" }, now), "file");
  assert.equal(D.freshnessState({ ok: false, stale: true, at, message: "HTTP 500" }, now), "stale");
  assert.equal(D.freshnessState({ ok: false, message: "HTTP 404" }, now), "unavailable");
});

test("historic: saved filters may name the Historic view", () => {
  assert.equal(D.normalizeSavedFilters({ rt: "hist", cats: [], needSubs: [], revs: [] }).rt, "hist");
  assert.equal(D.normalizeSavedFilters({ rt: "nope" }), null);
});

test("historic groups: districts and landmark designations map onto the seven groups", () => {
  const { permits } = loadHistoric(null);
  const g = (id) => Array.from(D.histGroupsFor(permits.get(id)));
  assert.deepEqual(g("BLDRPR-2026-90001"), ["Third Lake Ridge"]);
  assert.deepEqual(g("TEST-2026-0002"), ["University Heights", "Landmark"]);       // district AND landmark
  assert.deepEqual(g("BLDRPR-2026-90004"), ["Adjacent to Landmark"]);            // designation only
  assert.deepEqual(g("BLDRPR-2026-90003"), ["Mansion Hill"]);
  assert.deepEqual(g("BLDHVA-2026-90005"), ["Marquette Bungalows"]);
});

test("historic groups: 'Landmark' does not also match 'Adjacent to Landmark'; unknown districts are kept", () => {
  const mk = (district, designation) => {
    const p = D.makePermit("BLDRPR-2026-99999");
    p.hist_district = district; p.hist_designation = designation;
    return Array.from(D.histGroupsFor(p));
  };
  assert.deepEqual(mk("", "Adjacent to Landmark"), ["Adjacent to Landmark"]);
  assert.deepEqual(mk("", "Landmark"), ["Landmark"]);
  assert.deepEqual(mk("", ""), []);
  assert.deepEqual(mk("6 Brand New Local Historic District", ""), ["Brand New"]);  // not silently dropped
  assert.deepEqual(mk("2 THIRD LAKE RIDGE Local Historic District", ""), ["Third Lake Ridge"]);
});

test("historic groups: saved filters keep the selected groups", () => {
  const snap = D.normalizeSavedFilters({ rt: "hist", cats: [], needSubs: [], revs: [], groups: ["Landmark", "Landmark", 5] });
  assert.deepEqual(Array.from(snap.groups), ["Landmark"]);
  assert.deepEqual(Array.from(D.normalizeSavedFilters({ rt: "hist" }).groups), []);   // older saves have none
});

test("historic: the district column holds a number, which is read as the district name", () => {
  assert.equal(D.histDistrictName("1"), "Mansion Hill");
  assert.equal(D.histDistrictName("2"), "Third Lake Ridge");
  assert.equal(D.histDistrictName("3"), "University Heights");
  assert.equal(D.histDistrictName("4"), "Marquette Bungalows");
  assert.equal(D.histDistrictName("5"), "First Settlement");
  assert.equal(D.histDistrictName(" 2.0 "), "Third Lake Ridge");               // a number written as a decimal
  assert.equal(D.histDistrictName("6"), "District 6");                         // unknown: kept, not dropped
  assert.equal(D.histDistrictName("2 Third Lake Ridge Local Historic District"),
    "2 Third Lake Ridge Local Historic District");                             // older text passes through
  assert.equal(D.histDistrictName(""), "");
  const { permits } = loadHistoric(null);
  assert.equal(permits.get("BLDRPR-2026-90001").hist_district, "Third Lake Ridge");
  assert.deepEqual(Array.from(D.histGroupsFor(permits.get("BLDRPR-2026-90003"))), ["Mansion Hill"]);
  assert.deepEqual(Array.from(D.histGroupsFor(permits.get("BLDHVA-2026-90005"))), ["Marquette Bungalows"]);
});

test("historic: an unknown district number still gets a group of its own", () => {
  const p = D.makePermit("BLDRPR-2026-99998");
  p.hist_district = D.histDistrictName("7");
  assert.deepEqual(Array.from(D.histGroupsFor(p)), ["District 7"]);
});

test("historic: the report is accepted under its new name and under the old one", () => {
  const body = '<PermitTablix><Details_Collection><Details cell0="BLDRPR-2026-95001" cell10="2026-03-01T00:00:00" cell16="" /></Details_Collection></PermitTablix>';
  const newName = '<Report Name="ActiveLandmarkHistoricReviewPermits" xmlns="ActiveLandmarkHistoricReviewPermits">' + body + '</Report>';
  const oldName = '<Report Name="Active Landmark Historic Review Permits" ' +
    'xmlns="Active_x0020_Landmark_x0020_Historic_x0020_Review_x0020_Permits">' + body + '</Report>';
  assert.equal(D.parseHistoricXml(newName).length, 1);
  assert.equal(D.parseHistoricXml(oldName).length, 1);
  assert.throws(() => D.parseHistoricXml('<Report Name="Something Else" xmlns="Something_Else">' + body + '</Report>'), /different report/);
});

// ---------------------------------------------------------------------------
// Two tasks: Landmark Review and Local Historic Review.
// ---------------------------------------------------------------------------
test("two tasks: a task with data shows; both with data show both", () => {
  const { permits } = loadHistoric(null);
  const p7 = permits.get("BLDRPR-2026-90007");      // Landmark data only
  assert.equal(p7.has_land, true);
  assert.equal(p7.has_hld, false);
  assert.equal(p7.land_status, "Assigned for Review");
  assert.equal(p7.land_reviewer, "Lena Landmark");
  const p8 = permits.get("BLDRPR-2026-90008");      // both have data
  assert.equal(p8.has_land, true);
  assert.equal(p8.has_hld, true);
  assert.equal(p8.land_status, "Approved");
  assert.equal(p8.hist_status, "Resubmit");
  const p2 = permits.get("TEST-2026-0002");         // lists both tasks, only Historic has data
  assert.equal(p2.has_land, false);
  assert.equal(p2.has_hld, true);
});

test("two tasks: with no data anywhere ONE block stands for 'not started'", () => {
  const { permits } = loadHistoric(null);
  const p9 = permits.get("BLDRPR-2026-90009");      // both listed open, neither has data
  assert.equal(p9.has_land, false);
  assert.equal(p9.has_hld, true);
  const only = (tasks) => {
    const permits2 = new Map();
    const row = { cell0: "BLDRPR-2026-99001", cell9: tasks, cell10: "2026-03-01T00:00:00" };
    D.mergeHistoricRows(permits2, [row]);
    return permits2.get("BLDRPR-2026-99001");
  };
  assert.equal(only("Landmark Review").has_land, true);          // only Landmark listed
  assert.equal(only("Landmark Review").has_hld, false);
  assert.equal(only("Local Historic Review").has_hld, true);
  assert.equal(only("").has_hld, true);                          // an older export naming no task
});

test("two tasks: the permit is judged by the task that most needs attention", () => {
  const { permits } = loadHistoric(null);
  const p8 = permits.get("BLDRPR-2026-90008");      // Landmark Approved, Historic Resubmit
  assert.equal(D.histPrimary(p8), "hld");
  assert.equal(D.histTrack(p8)[0], "Revisions Needed");
  assert.equal(D.histPrimary(permits.get("BLDRPR-2026-90007")), "land");
  assert.equal(D.histTrack(permits.get("BLDRPR-2026-90007"))[0], "Needs Review");
  // Needs Review beats In Line beats Revisions Needed beats Approved.
  const mk = (landStatus, hldStatus) => {
    const p = D.makePermit("BLDRPR-2026-99002");
    p.has_land = true; p.land_status = landStatus; p.has_hld = true; p.hist_status = hldStatus; p.has_hist = true;
    return D.histPrimary(p);
  };
  assert.equal(mk("Assigned for Review", "Resubmit"), "land");
  assert.equal(mk("Resubmit", "Assigned for Review"), "hld");
  assert.equal(mk("Approved", "Resubmit"), "hld");
  assert.equal(mk("Resubmit", "Approved"), "land");
  assert.equal(mk("Not Required", "Approved"), "hld");           // an inactive task never wins
  assert.equal(mk("Not Required", "Not Required"), null);
});

test("two tasks: the reviewer filter knows both reviewers", () => {
  const { permits } = loadHistoric(null);
  assert.deepEqual(Array.from(D.histReviewersFor(permits.get("BLDRPR-2026-90008"))), ["Lena Landmark", "Hannah Historian"]);
  assert.deepEqual(Array.from(D.histReviewersFor(permits.get("BLDRPR-2026-90007"))), ["Lena Landmark"]);
});

test("district 0 means none: no name, no bubble, no 'District 0'", () => {
  assert.equal(D.histDistrictName("0"), "");
  assert.equal(D.histDistrictName(" 0 "), "");
  assert.equal(D.histDistrictName("0.0"), "");
  assert.equal(D.histDistrictName("00"), "");
  const row = { cell0: "BLDRPR-2026-99010", cell2: "0", cell3: "", cell10: "2026-03-01T00:00:00" };
  const permits = new Map();
  D.mergeHistoricRows(permits, [row]);
  const p = permits.get("BLDRPR-2026-99010");
  assert.equal(p.hist_district, "");
  assert.deepEqual(Array.from(D.histGroupsFor(p)), []);
  // Landmark designation still works when the district is 0.
  const row2 = { cell0: "BLDRPR-2026-99011", cell2: "0", cell3: "Landmark", cell10: "2026-03-01T00:00:00" };
  D.mergeHistoricRows(permits, [row2]);
  assert.deepEqual(Array.from(D.histGroupsFor(permits.get("BLDRPR-2026-99011"))), ["Landmark"]);
});

// ---------------------------------------------------------------------------
// The Historic email template.
// ---------------------------------------------------------------------------
test("email: the Historic view offers its template and Blank Email, and suggests the template in line only", () => {
  const p = D.makePermit("BLDRPR-2026-12345"), ids = rt => D.emailChoices(rt, p).map(t => t.id).join();
  D.mergeHistoricRow(p, {cell0: p.record_id, cell10: "2026-03-01T00:00:00"});
  assert.equal(ids("hist"), "studio_dash_historic_instructions,hist_blank");
  assert.equal(D.defaultTemplate("hist", p).id, "studio_dash_historic_instructions");
  assert.equal(D.defaultTemplate("hist").id, "hist_blank");
  p.identity_conflicts = ["conflict"];
  assert.equal(ids("hist"), "hist_blank");                          // never without a choice
  assert.equal(D.defaultTemplate("zon").id, D.defaultTemplate("plan").id);
  assert.equal(D.defaultTemplate().id, D.defaultTemplate("sign").id);
  assert.equal(D.templateScopeFor("hist"), "hist");
  assert.equal(D.templateScopeFor("plan"), "main");
});

test("email: the Historic template fills in the permit and carries the Preservation wording", () => {
  const t = D.ALL_EMAIL_TEMPLATES.find(x => x.id === "studio_dash_historic_instructions");
  const p = D.makePermit("BLDRPR-2026-12345");
  p.address = "100 EXAMPLE ST";
  p.description = "Replace 3 windows";
  assert.equal(t.subjectFn(p), "BLDRPR-2026-12345 - 100 EXAMPLE ST - Historic or Landmark Application Instructions");
  const body = t.body(p);
  assert.match(body, /^Applicant,\n\nWe have received your online application\.\n\nAddress: 100 EXAMPLE ST\nPermit Number: BLDRPR-2026-12345\nScope Of Work: Replace 3 windows\n\n/);
  assert.match(body, /may require a Certificate of Approval \(COA\) before the permit application can be approved and issued\./);
  assert.match(body, /landmarkscommission@cityofmadison\.com/);
  assert.match(body, /608-266-6552 \(email is preferred\)/);
  assert.match(body, /Building Inspection staff cannot grant this approval\./);
  assert.match(body, /Thank you,$/);
  // The four links, each written out under its name.
  assert.match(body, /How to Apply for a Certificate of Approval \(COA\)\nhttps:\/\/www\.cityofmadison\.com\/dpced\/planning\/historic-preservation\n/);
  assert.match(body, /Local Landmarks:\nSecretary of the Interior's Standards for Rehabilitation \(PDF\)\nhttps:\/\/\S+\/SOI\.pdf\n/);
  assert.match(body, /Historic District Standards \(PDF\)\nhttps:\/\/\S+\/Historic%20Districts%20Standards\.pdf\n/);
  assert.match(body, /Illustrated Design Standards \(PDF\)\nhttps:\/\/\S+\/2025_MadisonWI_DesignGuideline_r\.pdf\n/);
  assert.doesNotMatch(body, /<<|>>/);                              // no template placeholders left
  // Missing fields never leave a hole.
  const bare = D.makePermit("BLDRPR-2026-12346");
  assert.match(t.body(bare), /Address: \[ADDRESS\]\nPermit Number: BLDRPR-2026-12346\nScope Of Work: \[DESCRIPTION\]\n\n/);
});

test("email: a message too long for a link is sent by copy-and-paste", () => {
  const t = D.ALL_EMAIL_TEMPLATES.find(x => x.id === "studio_dash_historic_instructions");
  const p = D.makePermit("BLDRPR-2026-12345");
  p.address = "100 EXAMPLE ST"; p.description = "Replace 3 windows";
  const picks = ["builder@example.com"];
  const plan = D.planEmail(picks, t.subjectFn(p), t.body(p));
  assert.ok(plan.longUrl.length > D.CONFIG.EMAIL_MAX_LINK);         // would not have fit
  assert.ok(plan.url.length <= D.CONFIG.EMAIL_MAX_LINK);            // what is opened does
  assert.ok(plan.copyText.indexOf("Certificate of Approval") > 0);  // the full text goes to the clipboard
  assert.ok(plan.url.indexOf(encodeURIComponent("Ctrl+V")) > 0);
  assert.ok(plan.url.indexOf("builder@example.com") > 0);
  // A short message is passed through untouched, with nothing to copy.
  const short = D.projectEmailTemplates([{id: "x", view: "plan", name: "X", subject: "{record}", body: "Hello {record}", rule: "manual"}])[0];
  const q = D.planEmail(picks, short.subjectFn(p), short.body(p));
  assert.equal(q.copyText, null);
  assert.equal(q.url, q.longUrl);
});

test("historic layout check: tolerates up to one odd row in ten, even in a short report", () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ cell0: "BLDRPR-2026-" + (10000 + i), cell10: "2026-03-01T00:00:00", cell16: "" }));
  const r15 = mk(15); r15[3].cell0 = "SOMETHING ODD";
  assert.equal(D.historicLayoutProblem(r15), "");                 // 1 in 15: tolerated (was refused)
  r15[4].cell0 = "ALSO ODD";
  assert.match(D.historicLayoutProblem(r15), /permit-number column/);   // 2 in 15 (13%): refused
  const r10 = mk(10); r10[0].cell0 = "ODD";
  assert.equal(D.historicLayoutProblem(r10), "");                 // exactly 10%: tolerated
  const r1 = mk(1); r1[0].cell0 = "ODD";
  assert.match(D.historicLayoutProblem(r1), /permit-number column/);    // a one-row report with a bad id
  const d15 = mk(15); d15[0].cell10 = "not a date"; d15[1].cell10 = "nope";
  assert.match(D.historicLayoutProblem(d15), /intake-date column/);
});

test("historic: a failed refresh keeps the last good Historic copy, marked stale", () => {
  // The shared load path (REPORT_SOURCES + combineReports) replaced the
  // Historic-only mergeHistoricResult; this checks the same promises there.
  const D2 = load(), main = D2.REPORT_SOURCES.main, hist = D2.REPORT_SOURCES.historic;
  main.snapshot = D2.parseReportXml(FIXTURE, "The report"); main.at = new Date();
  // First load fails and there is nothing to fall back on.
  hist.error = new Error("HTTP 500\n\ndetail");
  const a = D2.combineReports();
  assert.equal(a.historic.ok, false);
  assert.equal(a.historic.stale, false);
  assert.equal(a.permits.has("BLDRPR-2026-90001"), false);
  // A good load, then a failed one: the good rows are merged in again.
  hist.snapshot = D2.parseHistoricXml(HIST); hist.at = new Date(); hist.error = null;
  assert.equal(D2.combineReports().historic.ok, true);
  hist.error = new Error("HTTP 500\n\ndetail");
  const c = D2.combineReports();
  assert.equal(c.historic.ok, false);
  assert.equal(c.historic.stale, true);
  assert.ok(c.historic.at instanceof Object);
  assert.equal(c.permits.get("BLDRPR-2026-90001").has_hist, true);
  assert.equal(c.permits.get("TEST-2026-0002").hist_status, "Resubmit");
});

test("errors: the header shows the report server's own reason when the server passed one on", () => {
  const msg = "HTTP 500\n\nReport server: An error has occurred during report processing. (rsProcessingAborted) " +
              "Query execution failed for dataset 'ActiveReviewPermits'. (rsErrorExecutingCommand)\n\n" +
              "The report server returned HTTP 500.\n\nURL: https://example.invalid/x";
  assert.equal(D.errorSummary(msg), "HTTP 500: An error has occurred during report processing. (rsProcessingAborted) " +
               "Query execution failed for dataset 'ActiveReviewPermits'. (rsErrorExecutingCommand)");
  assert.equal(D.errorSummary("HTTP 404\n\nThe report server returned HTTP 404."), "HTTP 404");   // no reason: as before
  assert.equal(D.errorSummary(""), "");
  assert.match(D.reportFreshness("historic", { ok: false, message: msg }, new Date()).banner,
    /^The Historic report could not be loaded \(HTTP 500: An error has occurred .*rsErrorExecutingCommand\)\)\. Retry/);
});

test("historic metrics: each open task is listed with its own reviewer, stage and age", () => {
  const { permits } = loadHistoric(null);
  D.STATE.today = new Date(2026, 3, 1);                     // 1 April 2026, fixed
  const tasks = Array.from(D.histTaskList(permits.get("BLDRPR-2026-90008"), 30), t => Object.assign({}, t));
  assert.equal(tasks.length, 2);
  assert.deepEqual(tasks.map(t => [t.v, t.rev, t.cat]), [
    ["land", "Lena Landmark", "Approved – Awaiting Other Review"],
    ["hld", "Hannah Historian", "Revisions Needed"],
  ]);
  assert.ok(tasks.every(t => typeof t.days === "number" && t.days > 0));
  // A not-yet-started task is aged from intake, as the row is.
  const notStarted = Array.from(D.histTaskList(permits.get("BLDRPR-2026-90001"), 42));
  assert.equal(notStarted.length, 1);
  assert.equal(notStarted[0].days, 42);
  // An inactive task (Not Required) is not listed.
  assert.equal(D.histTaskList(permits.get("BLDRPR-2026-90004"), 1).length, 0);
});

// --- Land Use report (56-land-use.js) ---------------------------------------
const LU = fs.readFileSync(path.join(__dirname, "..", "fixtures", "land_use_report.xml"), "utf8");

test("land use: the export is recognized and its textbox columns read by name", () => {
  const rows = D.parseLandUseXml(LU);
  assert.equal(rows.length, 8);
  assert.equal(rows[0].RecordId, "LNDUSE-2026-90001");                  // "Det_" prefix dropped
  assert.equal(rows[1].ParentTask, "LM Agency Verification");
  // Field-named columns (a later version of the report) read the same way.
  const named = '<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">' +
    '<Details RecordId="LNDUSE-2026-1" Task="Planning Review"/></Report>';
  assert.equal(D.parseLandUseXml(named)[0].Task, "Planning Review");
});

test("Site Plan does not let an aliased column overwrite a completion flag", () => {
  const report = fields => '<Report xmlns="LandUseActiveWorkflowTasks">' +
    '<Details RecordId="LNDUSE-2026-1" Task="Fire" ' + fields + '/></Report>';
  for (const fields of ['IsComplete="N" Det_IsComplete="Y"', 'Det_IsComplete="Y" IsComplete="N"']) {
    assert.throws(() => D.parseLandUseXml(report(fields)), /conflicting columns/);
  }
  assert.equal(D.parseLandUseXml(report('Det_IsComplete="N" IsComplete="N"'))[0].IsComplete, "N");
});

test("land use: another report, or one missing its columns, is refused rather than misread", () => {
  assert.throws(() => D.parseLandUseXml('<Report xmlns="Permit_Active_Workflow"><Details RECORD_ID="X-2026-1"/></Report>'),
    /different report/);
  assert.throws(() => D.parseLandUseXml('<Report xmlns="LandUseActiveWorkflowTasks"><Details Det_RecordId="LNDUSE-2026-1"/></Report>'),
    /Missing column\(s\): Task/);
  assert.throws(() => D.parseLandUseXml('<Report xmlns="LandUseActiveWorkflowTasks"><Details Det_RecordId="Conditional Use" Det_Task="x"/></Report>'),
    /does not hold record numbers/);
  // An empty report is a valid report with nothing in it.
  assert.deepEqual(Array.from(D.parseLandUseXml('<Report xmlns="LandUseActiveWorkflowTasks"/>')), []);
});

test("land use: rows become one record each, with its tasks, contacts and ids", () => {
  D.STATE.today = new Date(2026, 10, 20);
  const permits = new Map();
  const rows = D.parseLandUseXml(LU);
  const before = JSON.stringify(rows);
  const merged = D.mergeLandUseRows(permits, rows);
  assert.equal(JSON.stringify(rows), before);                          // the snapshot is never changed
  assert.equal(merged.rows, 8);
  assert.equal(permits.size, 4);
  const p = permits.get("LNDUSE-2026-90001");
  assert.equal(p.has_lu, true);
  assert.equal(p.address, "101 EXAMPLE ST");                           // city, state, ZIP dropped
  assert.equal(p.lu_type, "Conditional Use");
  assert.equal(p.accela_id3, "90001");
  assert.equal(p.intake_date.getDate(), 2);                            // opened 11/02/2026
  assert.deepEqual(Array.from(p.lu_tasks, t => t.label), ["LM Agency Verification",
    "LM Agency Verification › Traffic Engineering", "LM Agency Verification › City Engineering",
    "LM Agency Verification › Fire Department"]);
  assert.deepEqual(Array.from(Object.values(p.contacts)[0]), ["Avery Applicant (Example Design)", "", "avery@example.com"]);
  assert.deepEqual(Array.from(Object.values(p.designers)[0]), ["Rory Responsible (Example Holdings LLC)", "", "rory@example.com"]);
  assert.equal(p.contact_labels.contacts, "Applicant");
  // A repeated row keeps one task, with the later status.
  const spr = permits.get("LNDSPR-2026-90003");
  assert.equal(spr.lu_tasks.length, 1);
  assert.equal(spr.lu_tasks[0].status, "In Review");
  assert.equal(spr.address, "303 MOCK BLVD");
  assert.equal(permits.get("LNDMAP-2026-90002").address, "202 SAMPLE AVE, #3");
});

test("land use: task categories, the reviewer (assigned to), department and no time limits", () => {
  D.STATE.today = new Date(2026, 10, 20);
  const permits = new Map();
  D.mergeLandUseRows(permits, D.parseLandUseXml(LU));
  const tasks = id => Array.from(D.reviewTasks(permits.get(id), "lu"));
  const cu = tasks("LNDUSE-2026-90001");
  assert.deepEqual(cu.map(t => [t.cat, t.sub]), [
    ["Needs Review", "Under Review"],                   // In Review, with Lee Planner
    ["Approved – Awaiting Other Review", "Approved"],   // marked complete
    ["Needs Review", "Revision Received"],              // Resubmittal Received
    ["Revisions Needed", "Revisions Needed"]]);         // Additional Info Required
  assert.equal(cu[0].rev, "Lee Planner");
  assert.equal(cu[2].dept, "City Engineering");
  // The task that most needs attention decides the record (Needs Review first).
  assert.equal(D.primaryReviewTask(cu, "lu").id, cu[0].id);
  const map = tasks("LNDMAP-2026-90002");
  assert.deepEqual([map[0].cat, map[0].rev], ["In Line For Initial Review", ""]);   // nobody assigned
  assert.equal(map[0].days, D.daysBetween(new Date(2026, 10, 16), D.STATE.today));  // from the open date
  const mac = tasks("LNDMAC-2026-90004");
  assert.deepEqual([mac[0].cat, mac[0].rev, mac[0].dept], ["Needs Review", "Kim Reviewer", ""]);
  // No limits yet: even a very old task is never due soon or overdue.
  const old = Object.assign({}, cu[0], {days: 400});
  assert.equal(D.taskColour(old), "green");
  const th = D.thresholdsFor(old.cat, old.sub, "lu");
  assert.equal(D.ageUrgency(400, th).state, "ok");
  assert.match(D.thresholdText(th), /No time limit is set for Site Plan tasks yet/);
  assert.equal(D.ageUrgency(12, D.thresholdsFor(cu[1].cat, cu[1].sub, "lu")).text, "Review Done · 12 business days");
  // A withdrawn task no longer counts.
  assert.deepEqual(Array.from(D.landUseCategory({status: "Withdrawn"})), [null, null]);
});


test("land use: incomplete and negative statuses never match completion substrings", () => {
  for (const status of ["Incomplete","Application Incomplete"]) {
    assert.equal(D.landUseCategory({status,complete:false})[0],"Revisions Needed",status);
  }
  for (const status of ["Not Approved","Not Completed","Approval Required","Conditions Required"]) {
    assert.equal(D.landUseCategory({status,complete:false})[0],"Needs Review",status);
  }
  for (const status of ["Approved with Conditions","Complete","Completed","Comments Provided"]) {
    assert.equal(D.landUseCategory({status,complete:false})[0],"Needs Review",status);
  }
  assert.equal(D.landUseCategory({status:"Incomplete",complete:true})[0],"Approved – Awaiting Other Review");
  // As Accela writes it (city counts, December 27, 2026; 324 open tasks).
  for (const status of ["Add'l Info Req'd","ADD\u2019L INFO REQ\u2019D","Addl. Info Required","Additional Information Needed"])
    assert.equal(D.landUseCategory({status,active:true,activityKnown:true})[0],"Revisions Needed",status);
  assert.equal(D.landUseCategory({status:"Add'l Info Req'd",complete:true})[0],"Approved – Awaiting Other Review");
  assert.equal(D.landUseCategory({status:"Add'l Info Received"})[0],"Needs Review");
});

test("land use: same-day duplicate tasks keep the latest full timestamp in either order", () => {
  const base={RecordId:"LNDUSE-2026-99999",Task:"Planning Review",ParentTask:"",RecordOpenDate:"2026-11-01"};
  const earlier={...base,TaskStatus:"In Review",AssignedTo:"Early Reviewer",DateStatus:"2026-11-25T09:00:00"};
  const later={...base,TaskStatus:"Additional Info Required",AssignedTo:"Later Reviewer",DateStatus:"2026-11-25T15:00:00"};
  for(const rows of [[earlier,later],[later,earlier]]){
    const permits=new Map();D.mergeLandUseRows(permits,rows);
    const t=permits.get(base.RecordId).lu_tasks[0];
    assert.equal(t.reviewer,"Later Reviewer");assert.equal(t.status,"Additional Info Required");
    assert.equal(t.date.getHours(),0);assert.equal(t.date.getDate(),25);
  }
  const invalid={...earlier,DateStatus:"2026-11-25T25:00:00"};
  const permits=new Map();D.mergeLandUseRows(permits,[invalid,later]);
  assert.equal(permits.get(base.RecordId).lu_tasks[0].reviewer,"Later Reviewer");
});


test("Land Use readiness requires an active unfinished parent and explicit completion of every reported subtask",()=>{
  const base={RecordId:"LNDUSE-2026-77770",RecordOpenDate:"2026-11-01",RecordStatus:"In Review"};
  const parent={...base,Task:"LM Agency Verification",IsActive:"Y",IsComplete:"N",AssignedTo:"Parent Planner"};
  const child={...base,ParentTask:"LM Agency Verification",Task:"Traffic Engineering",IsActive:"N",IsComplete:"Y",TaskStatus:"Approved"};
  function evaluate(rows){const permits=new Map();D.mergeLandUseRows(permits,rows);return D.landUseReadiness(permits.get(base.RecordId));}
  assert.equal(evaluate([parent,child]).ready,true);
  for(const rows of [[parent],[child],[{...parent,IsActive:"N"},child],[{...parent,IsComplete:"Y"},child],[{...parent,IsComplete:""},child],[parent,{...child,IsComplete:"N"}],[parent,{...child,IsComplete:""}],[parent,child,{...child,Task:"Fire Department",IsComplete:"N"}],[{...parent,RecordStatus:"Closed"},{...child,RecordStatus:"Closed"}]]){
    assert.equal(evaluate(rows).ready,false,JSON.stringify(rows));
  }
  assert.equal(evaluate([parent,child,child]).total,1);
  const done={...child,TID4:"1",TID5:"11",DateStatus:"2026-11-03T10:15:00"};
  const otherState={...done,IsActive:"Y",IsComplete:"N",TaskStatus:"In Review"};
  for(const pair of [[done,otherState],[otherState,done],[done,{...otherState,DateStatus:""}]]){
    const result=evaluate([parent,...pair]);
    assert.equal(result.check,true);
    assert.equal(result.ready,false);
    assert.equal(result.completed,0);
  }
  assert.equal(evaluate([parent,done,{...otherState,DateStatus:"2026-11-03T10:16:00"}]).ready,false);
  assert.equal(evaluate([parent,done,{...otherState,DateStatus:"2026-11-03T10:14:00"}]).ready,true);
  assert.equal(evaluate([parent,done,{...otherState,TID5:"12"}]).total,2);
  assert.equal(evaluate([parent,done,{...otherState,TID5:"12"}]).ready,false);
  for(const rows of [[parent],[parent,{...parent,TID4:"2",TID5:"3"},child],
      [{...parent,TaskStatus:"Withdrawn"},child],[parent,child,{...child,Task:""}]]){
    assert.equal(evaluate(rows).check,true);
    assert.equal(evaluate(rows).ready,false);
  }
  assert.equal(evaluate([parent,{...child,RecordStatus:"Closed"},child]).ready,false);
  assert.throws(()=>D.parseLandUseXml('<Report xmlns="LandUseActiveWorkflowTasks">'+
    '<Details RecordId="LNDUSE-2026-1" Task="Planning Review"/><Details RecordId="LNDUSE-2026-1" Task=" "/></Report>'),/missing their task name/);
  const reopened={...child,IsActive:"Y",IsComplete:"N",DateStatus:"2026-11-25T15:00:00"};
  const earlier={...child,DateStatus:"2026-11-25T09:00:00"};
  for(const rows of [[parent,earlier,reopened],[parent,reopened,earlier]]) assert.equal(evaluate(rows).ready,false);
  assert.equal(evaluate([parent,{...child,IsActive:"N",IsComplete:"N"}]).ready,false);
});

test("SP2: one agency remaining needs one active unfinished child, every other explicitly complete, and clean evidence",()=>{
  const base={RecordId:"LNDUSE-2026-77790",RecordOpenDate:"2026-11-01",RecordStatus:"In Review"};
  const parent={...base,Task:"LM Agency Verification",IsActive:"Y",IsComplete:"N",AssignedTo:"Parent Planner"};
  const done={...base,ParentTask:"LM Agency Verification",Task:"Traffic Engineering",IsActive:"N",IsComplete:"Y",TaskStatus:"Approved"};
  const open={...base,ParentTask:"LM Agency Verification",Task:"Fire Department",IsActive:"Y",IsComplete:"N",TaskStatus:"In Review",AssignedTo:"Lee Placeholder",AssignedDept:"Fire"};
  function evaluate(rows){const permits=new Map();D.mergeLandUseRows(permits,rows);const p=permits.get(base.RecordId);return {p,r:D.landUseReadiness(p)};}
  // One remaining child: named, with its department and owner.
  const one=evaluate([parent,done,open]);
  assert.equal(one.r.remaining,"Fire Department");assert.equal(one.r.ready,false);assert.equal(one.r.check,false);
  assert.match(D.tasksFor(one.p,"lu").find(t=>t.id===one.r.remainingId).label,/Fire Department$/);
  assert.equal(D.landUseRemainingText(one.p,one.r),"One Agency Remaining: Fire Department (Fire), assigned to Lee Placeholder.");
  assert.match(D.landUseReadyHtml(one.p,false),/LM 1\/2 complete \u00b7 1 left/);
  assert.equal(D.landUseRemainingText(evaluate([parent,done,{...open,AssignedTo:""}]).p,evaluate([parent,done,{...open,AssignedTo:""}]).r),
    "One Agency Remaining: Fire Department (Fire), not assigned.");
  // Not one remaining: two open children (even in one department), none,
  // missing flags, duplicate parents, inactive unfinished, closed, all done.
  const cases={
    twoSameDept:[parent,done,open,{...open,Task:"Fire Hydrants"}],
    noChildren:[parent],
    allDone:[parent,done],
    missingFlag:[parent,done,{...open,IsComplete:""}],
    missingActive:[parent,done,{...open,IsActive:""}],
    parentFlags:[{...parent,IsActive:""},done,open],
    duplicateParents:[parent,{...parent,TID4:"2",TID5:"3"},done,open],
    inactiveUnfinished:[parent,{...done,IsComplete:"N"},open],
    closed:[{...parent,RecordStatus:"Closed"},{...done,RecordStatus:"Closed"},{...open,RecordStatus:"Closed"}]
  };
  for(const [name,rows] of Object.entries(cases)) assert.equal(evaluate(rows).r.remainingId,"",name);
  assert.equal(evaluate(cases.missingActive).r.check,true,"an unfinished child without activity needs a workflow check");
  // Completing the last child makes the record ready; reopening reverses it.
  const finished=evaluate([parent,done,{...open,IsActive:"N",IsComplete:"Y",TaskStatus:"Approved"}]).r;
  assert.equal(finished.ready,true);assert.equal(finished.remainingId,"");
  const reopened=evaluate([parent,{...done,IsActive:"Y",IsComplete:"N",TaskStatus:"Resubmittal Received"},{...open,IsActive:"N",IsComplete:"Y",TaskStatus:"Approved"}]).r;
  assert.equal(reopened.ready,false);assert.equal(reopened.remaining,"Traffic Engineering");
  // Counted once per record.
  assert.equal(JSON.stringify(D.landReadyCounts(new Map([["a",one.r],["b",finished],["c",reopened]]))),JSON.stringify({ready:1,check:0,one:2}));
});

test("Land Use assignment filters never use the previous actor as the assignee",()=>{
  const permits=new Map();D.mergeLandUseRows(permits,[{RecordId:"LNDUSE-2026-77771",Task:"Planning Review",TaskStatus:"In Review",IsActive:"Y",IsComplete:"N",AssignedTo:"",ActionBy:"Previous Actor",ActionByDept:"Historic Department"}]);
  const p=permits.get("LNDUSE-2026-77771"),t=D.reviewTasks(p,"lu")[0];
  assert.equal(t.rev,"");assert.equal(t.dept,"");assert.equal(t.actionBy,"Previous Actor");
  assert.equal(D.landUseTaskOpen(t),true);
  // 6.32: the last actor's name shows, marked as the last action and not the assignee.
  assert.match(D.drawerHtml(p,"lu"),/Previous Actor<span class="rd-sub">Last action \(Historic Department\); not yet assigned/);
  assert.match(D.renderOneRecord(p),/title="Last Action By: Previous Actor[^"]*not yet assigned"/);
  assert.equal(D.landUseTaskOpen({...t,complete:true}),false);
  assert.equal(D.landUseTaskOpen({...t,active:false}),false);
  assert.equal(D.landUseTaskOpen({...t,completionKnown:false}),false);
});

test("explicit unfinished workflow flags beat an approved-looking Land Use status",()=>{
  assert.equal(D.landUseCategory({status:"Approved",completionKnown:true,complete:false})[0],"Needs Review");
  assert.equal(D.landUseCategory({status:"Approved",completionKnown:true,complete:true})[0],"Approved – Awaiting Other Review");
});

test("inactive unfinished agency children block readiness without becoming current workload",()=>{
  const permits=new Map();D.mergeLandUseRows(permits,[
    {RecordId:"LNDUSE-2026-77772",Task:"LM Agency Verification",IsActive:"Y",IsComplete:"N"},
    {RecordId:"LNDUSE-2026-77772",Task:"Traffic Engineering",ParentTask:"LM Agency Verification",IsActive:"N",IsComplete:"N",TaskStatus:"Not Started"}
  ]);
  const p=permits.get("LNDUSE-2026-77772");
  assert.equal(D.reviewTasks(p,"lu").length,1);
  assert.equal(D.landUseReadiness(p).ready,false);
  assert.match(D.drawerHtml(p,"lu"),/Inactive unfinished subtasks: Traffic Engineering/);
});

test('seeded task reorder and duplicate timestamps preserve reopened work and old-record coverage',()=>{
 const base={RecordId:'LNDUSE-2020-12345',RecordOpenDate:'2020-01-02'};
 const rows=[{...base,Task:'LM Agency Verification',IsActive:'Y',IsComplete:'N',TaskStatus:'In Review',AssignedTo:'Alex'},
 {...base,Task:'Agency One',ParentTask:'LM Agency Verification',IsActive:'N',IsComplete:'Y',TaskStatus:'Approved',DateStatus:'2026-11-27T09:00:00'},
 {...base,Task:'Agency One',ParentTask:'LM Agency Verification',IsActive:'Y',IsComplete:'N',TaskStatus:'Resubmittal Received',AssignedTo:'Sam',DateStatus:'2026-11-27T15:00:00'},
 {...base,Task:'Agency Two',ParentTask:'LM Agency Verification',IsActive:'N',IsComplete:'Y',TaskStatus:'Approved'}];
 let seed=71,expected;
 for(let run=0;run<80;run++){
  const shuffled=rows.slice();for(let i=shuffled.length-1;i>0;i--){seed=(seed*1664525+1013904223)>>>0;const j=seed%(i+1);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
  const permits=new Map();D.mergeLandUseRows(permits,shuffled);const p=permits.get(base.RecordId);
  assert.equal(p.lu_tasks.length,3);assert.equal(D.landUseReadiness(p).ready,false);
  const summary=D.workTasks(p).map(t=>[t.key,t.status,t.rev,t.complete]).sort((a,b)=>a[0].localeCompare(b[0]));
  if(expected)assert.deepEqual(summary,expected);else expected=summary;
 }
});

test("an active workflow read straight from the database says so (5.62)", () => {
  const db = '<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow" DashboardSource="database">' +
    '<Tablix1><Details_Collection><Details RECORD_ID="TEST-2026-0901" ACTIVE_WORKFLOW="Plan Review"/>' +
    '</Details_Collection></Tablix1></Report>';
  const r = D.parseReportXml(db, "The report");
  assert.equal(r.permits.size, 1);
  assert.equal(r.via, "database");
  assert.equal(D.parseReportXml(FIXTURE, "The report").via, "");
  assert.equal(D.parseReportXml('<Report xmlns="Permit_Active_Workflow" DashboardSource="database"/>').via, "database");
  const now = new Date(2026, 11, 7, 10, 0);
  const meta = {ok: true, at: new Date(2026, 11, 7, 9, 58), source: "server", via: "database"};
  const main = D.reportFreshness("main", meta, now);
  assert.match(main.short, /database/);
  assert.match(main.detail, /read straight from the database\./);
  assert.doesNotMatch(main.detail, /not published/);
  // 5.68 (A5): Site Plan is database-first by policy, not because its report is unpublished.
  assert.doesNotMatch(D.reportFreshness("landuse", meta, now).detail, /not published/);
});

test("Historic read straight from live data says so (5.63)", () => {
  const xml = '<Report xmlns="ActiveLandmarkHistoricReviewPermits" Name="ActiveLandmarkHistoricReviewPermits" DashboardSource="database">' +
    '<Tablix1><Details_Collection><Details RecordID="BLDRES-2026-88001" IntakeDate="2026-03-01T00:00:00" ' +
    'Tasks="Local Historic Review" HistoricReviewer="Test Reviewer" HistoricStatus="In Review"/>' +
    '</Details_Collection></Tablix1></Report>';
  const rows = D.parseHistoricXml(xml, "The Historic report");
  assert.equal(rows.length, 1);
  assert.equal(rows.via, "database");
  const now = new Date(2026, 11, 7, 10, 0);
  const detail = D.reportFreshness("historic", {ok: true, at: new Date(2026, 11, 7, 9, 58), source: "server", via: "database"}, now).detail;
  assert.match(detail, /read straight from the database\./);
});

// Roadmap B2: Site Plan task identity (5.71). Synthetic rows only.
function luRow(task, extra) {
  return Object.assign({RecordId: "LNDUSE-2026-1", Task: task, ParentTask: "", TaskStatus: "In Review",
    IsActive: "Y", IsComplete: "N", TID4: "", TID5: "", DateStatus: "2026-11-04T00:00:00"}, extra || {});
}
function luKeys(rows) {
  const permits = new Map();
  D.mergeLandUseRows(permits, rows);
  return Array.from(permits.get("LNDUSE-2026-1").lu_tasks, t => t.key).sort();
}

test("land use identity: a duplicate join row collapses, a repeated task with its own keys does not", () => {
  // Same keys: one task (a join duplicate). Since 5.77 (R7) a task with
  // source keys is always keyed by them, alone or not.
  assert.deepEqual(luKeys([luRow("Planning Review", {TID4: "1", TID5: "3"}), luRow("Planning Review", {TID4: "1", TID5: "3"})]),
    ["Planning Review #1/3"]);
  // Other step: two tasks, each with its own stable key.
  assert.deepEqual(luKeys([luRow("Planning Review", {TID4: "1", TID5: "3"}), luRow("Planning Review", {TID4: "2", TID5: "3"})]),
    ["Planning Review #1/3", "Planning Review #2/3"]);
  // No keys: the name rule as before.
  assert.deepEqual(luKeys([luRow("Planning Review"), luRow("Planning Review")]), ["Planning Review"]);
});

test("land use identity: keys do not depend on row order and a lone task keeps its label", () => {
  const a = luRow("Planning Review", {TID4: "1", TID5: "3", TaskStatus: "First"});
  const b = luRow("Planning Review", {TID4: "2", TID5: "3", TaskStatus: "Second"});
  const statusByKey = rows => {
    const permits = new Map();
    D.mergeLandUseRows(permits, rows);
    return Object.fromEntries(Array.from(permits.get("LNDUSE-2026-1").lu_tasks, t => [t.key, t.status]));
  };
  assert.deepEqual(statusByKey([a, b]), statusByKey([b, a]));
  // Same name under different parents without keys: ordered by parent, not rows.
  const x = luRow("Review", {ParentTask: "Alpha"}), y = luRow("Review", {ParentTask: "Beta"});
  const parentByKey = rows => {
    const permits = new Map();
    D.mergeLandUseRows(permits, rows);
    return Object.fromEntries(Array.from(permits.get("LNDUSE-2026-1").lu_tasks, t => [t.key, t.parent]));
  };
  assert.deepEqual(parentByKey([x, y]), parentByKey([y, x]));
  assert.deepEqual(luKeys([luRow("Zoning Text Review"), luRow("Planning Review")]), ["Planning Review", "Zoning Text Review"]);
});

test("R7: a keyed task keeps its key when a same-named instance appears and goes (one/two/one)", () => {
  const a = luRow("Fire Review", {TID4: "1", TID5: "2"}), b = luRow("Fire Review", {TID4: "1", TID5: "7"});
  assert.deepEqual(luKeys([a]), ["Fire Review #1/2"]);
  assert.deepEqual(luKeys([a, b]), ["Fire Review #1/2", "Fire Review #1/7"]);
  assert.deepEqual(luKeys([b, a]), ["Fire Review #1/2", "Fire Review #1/7"]);
  assert.deepEqual(luKeys([a]), ["Fire Review #1/2"]);
  const permits = new Map();
  D.mergeLandUseRows(permits, [a]);
  const t = permits.get("LNDUSE-2026-1").lu_tasks[0];
  assert.equal(t.legacyKey, "Fire Review");
  assert.equal(t.keyVerified, true);
  const plain = new Map();
  D.mergeLandUseRows(plain, [luRow("Fire Review")]);
  assert.equal(plain.get("LNDUSE-2026-1").lu_tasks[0].keyVerified, false);
});

test("R7: saved observations move from the old label key to the new key only when unambiguous", () => {
  const prev = {at: "x", items: {old: {first: "2026-12-01", signature: "s"}}};
  const moved = D.migrateWorkKeys(prev, {neu: {}}, {neu: "old"});
  assert.deepEqual(Object.keys(moved.items), ["neu"]);
  assert.equal(moved.items.neu.first, "2026-12-01");
  assert.deepEqual(Object.keys(prev.items), ["old"]);                 // not edited in place
  // Two current tasks claim the same old key: ambiguous, nothing moves.
  assert.equal(D.migrateWorkKeys(prev, {n1: {}, n2: {}}, {n1: "old", n2: "old"}), prev);
  // The old key is still a current key: nothing moves.
  assert.equal(D.migrateWorkKeys(prev, {old: {}, neu: {}}, {neu: "old"}), prev);
  // Already saved under the new key: nothing moves.
  const both = {at: "x", items: {old: {}, neu: {}}};
  assert.equal(D.migrateWorkKeys(both, {neu: {}}, {neu: "old"}), both);
});

// 6.59: one reader for every database source's answer.
test("parseSourceRows: root, layout check, scope, limit, via and parse stage", () => {
  const ns = "Example_Source";
  const doc = rows => '<Report xmlns="' + ns + '" Name="' + ns + '" DashboardSource="database">' +
    rows.map(r => '<Details ' + Object.entries(r).map(([k, v]) => k + '="' + v + '"').join(" ") + '/>').join("") + '</Report>';
  const spec = {namespace: ns, what: "example list",
    check: row => row.RecordID ? "" : "a row has no RecordID.",
    inScope: row => row.RecordID.indexOf("BLD") === 0};
  const rows = D.parseSourceRows(doc([{RecordID: "BLD-1"}, {RecordID: "ZON-2"}, {RecordID: "BLD-3"}]), "The list", spec);
  assert.deepEqual([...rows].map(r => r.RecordID), ["BLD-1", "BLD-3"]);
  assert.equal(rows.scopeSkipped, 1);
  assert.equal(rows.via, "database");
  const wrong = (() => { try { D.parseSourceRows('<Report xmlns="Other"/>', "The list", spec); } catch (e) { return e; } })();
  assert.match(wrong.message, /^The list is not the dashboard's example list\.$/);
  assert.equal(wrong.stage, "parse");
  assert.throws(() => D.parseSourceRows(doc([{Other: "x"}]), "The list", spec), /^Error: The list has an unexpected layout: a row has no RecordID\.$/);
  assert.equal(D.parseSourceRows(doc([{RecordID: "ZON-1"}]), "L", Object.assign({}, spec, {skipCount: "kindSkipped"})).kindSkipped, 1);
  assert.throws(() => D.parseSourceRows(doc([{RecordID: "BLD-1"}, {RecordID: "BLD-2"}]), "L", Object.assign({}, spec, {maxRows: 1})));
  assert.equal(D.reportRootMatches(null, ns), false);
});

test('an over-limit answer names its own source; review history keeps its advice (6.64)', () => {
  const d = load();
  assert.match(d.reportLimitError('Issued Permits').message, /^The Issued Permits data exceeds/);
  assert.match(d.reportLimitError('The issued-permit summary').message, /^The issued-permit summary exceeds/);
  assert.match(d.reportLimitError('The review history').message, /^Review history exceeds/);
  assert.match(d.reportLimitError().message, /^Review history exceeds/);
  assert.equal(d.reportLimitError('Issued Permits').budget, true);
});

test("browser XML attribute access preserves names, decoded punctuation and blanks", () => {
  const row = {RecordID:"ISD-TEST", Name:"A & B <test>", Other:""};
  const element = {getAttributeNames:()=>Object.keys(row),getAttribute:k=>row[k],
    get attributes(){throw Error("unexpected Attr allocation");}};
  assert.deepEqual({...load().attributeRow(element)},row);
});
