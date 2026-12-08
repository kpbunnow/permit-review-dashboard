// Rendering: the HTML for one permit row and for the metrics panel.
//
// Two kinds of test:
//   * GOLDEN: the exact HTML for a set of permits / metrics, stored in
//     tests/fixtures/golden_render.json. This is what makes it safe to
//     reorganise rendering code: if the output changes at all, a test fails
//     and says where. When a change is INTENDED, review it, then refresh the
//     file with
//         UPDATE_GOLDEN=1 node --test tests/js/render.test.js
//     and commit the new golden file together with the code change.
//   * RULES: readable assertions about the state helpers, so the important
//     behaviour is documented as tests, not only as snapshots.
//
// Pinned to US Central with a fixed "today" so ages never depend on the day
// the tests run. All data is synthetic.

"use strict";

process.env.TZ = "America/Chicago";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./harness");

const D = load();
const GOLDEN_PATH = path.join(__dirname, "..", "fixtures", "golden_render.json");
const UPDATE = process.env.UPDATE_GOLDEN === "1";

D.STATE.today = new Date(2026, 2, 20);        // Fri 2026-03-20, local midnight

function permit(rows) {
  const list = Array.isArray(rows) ? rows : [rows];
  const p = D.makePermit(list[0].RECORD_ID);
  list.forEach((r) => D.mergeRow(p, r));
  return p;
}

const base = { Intake_STATUS_DATE: "2026-03-02T00:00:00", ADDR_LINE: "100, EXAMPLE ST", DESCRIPTION: "Deck addition" };

// name -> rows for permit(). Each case targets something specific.
const PERMITS = {
  "in line (no reviews started)": { ...base, RECORD_ID: "BLDRES-2026-10001", PlanReview_STATUS: "NULL", ZoningReview_STATUS: "NULL", BALANCE_DUE: "125.50" },
  "plan under review, zoning not required": { ...base, RECORD_ID: "BLDRES-2026-10002", PlanReview_STATUS: "Assigned for Review", PlanReview_ACTION_BY_NAME_FML: "Pat Reviewer", PlanReview_STATUS_DATE: "2026-03-04", ZoningReview_STATUS: "Not Required" },
  "revisions needed (waiting on applicant)": { ...base, RECORD_ID: "BLDCOM-2026-10003", PlanReview_STATUS: "Additional Info Required", PlanReview_ACTION_BY_NAME_FML: "Sam Checker", PlanReview_STATUS_DATE: "2026-03-10", PlanReview_COMMENTS: "Missing site plan", ZoningReview_STATUS: "Approved" },
  "plan approved, zoning still open": [
    { ...base, RECORD_ID: "BLDRES-2026-10004", PlanReview_STATUS: "Approved", ZoningReview_STATUS: "Assigned for Review", ZoningReview_ACTION_BY_NAME_FML: "Alex Zoner", ASI_CONTACT_PERSON: "Jo Contact", ASI_EMAIL: "jo@example.com", ASI_TELEPHONE_NUMBER: "6085550102" },
    { ...base, RECORD_ID: "BLDRES-2026-10004", DESCRIPTION: "a longer description of the same permit", Prof_Business_Name: "Example Builders LLC", Prof_Phone1: "(608) 555-0101", Prof_Email: "builder@example.com;office@example.com" },
  ],
  "ready to issue (Permit Issuance)": { ...base, RECORD_ID: "BLDRES-2026-10005", ACTIVE_WORKFLOW: "Permit Issuance", PlanReview_STATUS: "Not Required", ZoningReview_STATUS: "Not Required", BALANCE_DUE: "1,234.50" },
  "sign permit (ZON prefix has no plan track)": { ...base, RECORD_ID: "ZON-2026-10006", ZoningReview_STATUS: "Assigned for Review", ZoningReview_ACTION_BY_NAME_FML: "Alex Zoner" },
  "BLDCRZ prefix suppresses the plan track": { ...base, RECORD_ID: "BLDCRZ-2026-10007", PlanReview_STATUS: "Assigned for Review", ZoningReview_STATUS: "Assigned for Review" },
  "unknown status": { ...base, RECORD_ID: "BLDRES-2026-10008", PlanReview_STATUS: "Weird Unknown Status", ZoningReview_STATUS: "NULL" },
  "no address, no description, bad date": { RECORD_ID: "BLDRES-2026-10009", Intake_STATUS_DATE: "not a date", PlanReview_STATUS: "Assigned for Review" },
  "with Accela ids": { ...base, RECORD_ID: "BLDRES-2026-10010", T_ID1: "26CAP", T_ID2: "00000", T_ID3: "12345", PlanReview_STATUS: "Revision Received", PlanReview_ACTION_BY_NAME_FML: "Pat Reviewer", PlanReview_STATUS_DATE: "2026-03-18" },
  "hostile markup in every text field": { RECORD_ID: "BLDRES-2026-10011", Intake_STATUS_DATE: "2026-03-02", ADDR_LINE: "<img src=x onerror=1> 1 St", DESCRIPTION: "\"><svg onload=1>", BALANCE_DUE: "50", PlanReview_STATUS: "Assigned for Review", PlanReview_ACTION_BY_NAME_FML: "<b>Eve</b>", PlanReview_COMMENTS: "<script>1</script>", ZoningReview_STATUS: "Assigned for Review", ZoningReview_ACTION_BY_NAME_FML: "O'Brien & \"Sons\"", Prof_Business_Name: "<i>Acme</i>", Prof_Phone1: "javascript:1", Prof_Email: "x@example.com?bcc=evil@example.net", ASI_CONTACT_PERSON: "\"><b>" },
  "record id with quotes": { ...base, RECORD_ID: "BLDRES-2026-1'2\"<3>", PlanReview_STATUS: "Assigned for Review" },
};

const METRICS = {
  "empty": [{ total: 0 }, "plan"],
  "typical, building": [{ total: 40, ours: 12, applicant: 8, pickup: 3, done: 0, other: 1, unassigned: 0, oursRed: 2, oursYellow: 4, doneBlockedBy: {}, byReviewer: {
    "Pat Reviewer": { ours: 7, applicant: 3, pickup: 1, done: 0, red: 2 }, "Sam Checker": { ours: 5, applicant: 5, pickup: 2, done: 0, red: 0 } } }, "plan"],
  "full, zoning (unassigned, done, blocked-by)": [{ total: 90, ours: 20, applicant: 11, pickup: 4, done: 9, other: 0, unassigned: 3, oursRed: 6, oursYellow: 5,
    doneBlockedBy: { "Additional Info Required": 5, "Assigned for Review": 4 }, byReviewer: {
    "Alex Zoner": { ours: 9, applicant: 4, pickup: 2, done: 3, red: 3 }, "Idle Person": { ours: 0, applicant: 0, pickup: 0, done: 0, red: 0 },
    "Pat Reviewer": { ours: 9, applicant: 4, pickup: 2, done: 3, red: 1 } } }, "zon"],
  "hostile reviewer and status names": [{ total: 5, ours: 2, applicant: 1, pickup: 0, done: 2, other: 0, unassigned: 0, oursRed: 0, oursYellow: 0,
    doneBlockedBy: { "<img src=x onerror=1>": 2 }, byReviewer: { "\"><svg onload=1>": { ours: 2, applicant: 1, pickup: 0, done: 2, red: 0 } } }, "plan"],
};

function currentOutputs() {
  const out = { records: {}, metrics: {} };
  for (const [name, rows] of Object.entries(PERMITS)) out.records[name] = D.renderOneRecord(permit(rows));
  for (const [name, [m, track]] of Object.entries(METRICS)) out.metrics[name] = D.metricsHtml(m, track);
  return out;
}

function firstDifference(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return "first difference at character " + i + "\n  expected: ..." + JSON.stringify(a.slice(Math.max(0, i - 50), i + 70)) +
         "\n  actual:   ..." + JSON.stringify(b.slice(Math.max(0, i - 50), i + 70));
}

if (UPDATE) {
  fs.writeFileSync(GOLDEN_PATH, JSON.stringify(currentOutputs(), null, 1) + "\n");
  console.log("golden_render.json updated - review the diff before committing");
}
const GOLDEN = JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8"));

for (const [name, rows] of Object.entries(PERMITS)) {
  test("golden row HTML: " + name, () => {
    assert.ok(name in GOLDEN.records, "no golden entry - run with UPDATE_GOLDEN=1");
    const actual = D.renderOneRecord(permit(rows));
    assert.ok(actual === GOLDEN.records[name], firstDifference(GOLDEN.records[name], actual));
  });
}

for (const [name, [m, track]] of Object.entries(METRICS)) {
  test("golden metrics HTML: " + name, () => {
    assert.ok(name in GOLDEN.metrics, "no golden entry - run with UPDATE_GOLDEN=1");
    const actual = D.metricsHtml(m, track);
    assert.ok(actual === GOLDEN.metrics[name], firstDifference(GOLDEN.metrics[name], actual));
  });
}

test("golden rows contain no raw hostile markup", () => {
  const html = GOLDEN.records["hostile markup in every text field"];
  for (const raw of ["<img src=x", "<svg onload", "<script>", "<b>Eve", "<i>Acme"]) {
    assert.ok(!html.includes(raw), "unescaped: " + raw);
  }
  const metrics = GOLDEN.metrics["hostile reviewer and status names"];
  for (const raw of ["<img src=x", "<svg onload"]) assert.ok(!metrics.includes(raw), "unescaped: " + raw);
});

// --- RULES --------------------------------------------------------------

test("recordFilterState: a ready permit filters under 'Permit Ready To Issue' on every active track", () => {
  const f = D.recordFilterState(permit(PERMITS["ready to issue (Permit Issuance)"]));
  assert.equal(f.hasPlanActive, true);
  assert.equal(f.hasZonActive, true);
  assert.equal(f.planCatFilter, D.CONFIG.CAT_READY || f.planCatFilter);
  assert.notEqual(f.planCatFilter, "");
  assert.equal(f.planSubFilter, "Readiness not verified");     // 5.79, roadmap R1
});

test("recordFilterState: ZON and BLDCRZ never have a Building Code track; ZON is a sign permit", () => {
  const zon = D.recordFilterState(permit(PERMITS["sign permit (ZON prefix has no plan track)"]));
  assert.equal(zon.hasPlanActive, false);
  assert.equal(zon.sign, true);
  const crz = D.recordFilterState(permit(PERMITS["BLDCRZ prefix suppresses the plan track"]));
  assert.equal(crz.hasPlanActive, false);
  assert.equal(crz.hasZonActive, true);
  assert.equal(crz.sign, false);
});

test("recordFilterState: reviewer names are only carried for an active track", () => {
  const f = D.recordFilterState(permit(PERMITS["plan under review, zoning not required"]));
  assert.equal(f.planReviewer, "Pat Reviewer");
  assert.equal(f.zonReviewer, "");
});

test("recordAgeState: age counts from intake while a review has not really started", () => {
  // Assigned for Review (a pre-review status) -> clock still runs from intake.
  const a = D.recordAgeState(permit(PERMITS["plan under review, zoning not required"]));
  assert.equal(a.planWait, true);
  // Intake Mon 2026-03-02 -> Fri 2026-03-20 is 14 business days.
  assert.equal(a.intakeDays, 14);
  // A real review action (revisions requested) -> the status date takes over.
  const b = D.recordAgeState(permit(PERMITS["revisions needed (waiting on applicant)"]));
  assert.equal(b.planWait, false);
  assert.equal(b.planDays, 8);                    // 2026-03-10 -> 2026-03-20
});

test("recordAgeState: an unreadable intake date gives no age and shows the raw text escaped", () => {
  const a = D.recordAgeState(permit(PERMITS["no address, no description, bad date"]));
  assert.equal(a.intakeDays, null);
  assert.equal(a.intakeTxt, "not a date");
});

test("recordAgeState / row HTML: raw intake text is escaped exactly once", () => {
  // A date the page cannot parse falls back to the report's raw text. It must
  // reach the attribute escaped ONCE, so that reading the attribute back (as
  // updateHeaderDates does) gives the original text, not "a&amp;b".
  const p = permit({ RECORD_ID: "BLDRES-2026-10012", Intake_STATUS_DATE: "3/5 & <6>" });
  assert.equal(D.recordAgeState(p).intakeTxt, "3/5 & <6>");
  const attr = /data-intake-txt="([^"]*)"/.exec(D.renderOneRecord(p))[1];
  assert.equal(attr, "3/5 &amp; &lt;6&gt;");
});

test("phone button: dials the number without its extension, and plain text for junk", () => {
  const html = (phone) => {
    const p = permit({ ...base, RECORD_ID: "BLDRES-2026-10020",
      PlanReview_STATUS: "Assigned for Review", Prof_Business_Name: "Acme", Prof_Phone1: phone });
    return D.renderContactPanel(p, Object.values(p.contacts), Object.values(p.designers));
  };
  const ext = html("+1 (608) 555-0101 x123");
  assert.match(ext, /data-dial="96085550101"/);                       // 10 digits + dial prefix, no "123"
  assert.match(ext, /extension 123 is not included/);
  assert.match(html("608-555-0102"), /data-dial="96085550102"/);
  assert.match(html("5550103"), /data-dial="5550103"/);                // 7 digits: dialled as given
  for (const junk of ["javascript:alert(1)", "12345", "abc", "1234567890123456"]) {
    const h = html(junk);
    assert.ok(!/data-dial=/.test(h), "no button for " + junk);
  }
});

test("deferred contact content escapes report markup", () => {
  const p=permit(PERMITS["hostile markup in every text field"]);
  const html=D.renderContactPanel(p,Object.values(p.contacts),Object.values(p.designers));
  assert.doesNotMatch(html, /<i>Acme<\/i>|<b>Eve<\/b>|<script>1<\/script>/);
  assert.match(html, /&lt;i&gt;Acme&lt;\/i&gt;/);
});
