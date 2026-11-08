// Unit tests for the pure functions inside Permit_Review_Dashboard.html.
// Uses Node's built-in test runner - no npm install.
//
//   node --test tests/js/dashboard.test.js tests/js/parse.test.js
//
// Many of these are CHARACTERIZATION tests: they lock in today's behaviour
// so a refactor can't change it silently. If you change behaviour on
// purpose, update the test in the same commit and say why.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./harness");

const D = load();

// Compare calendar dates by local components (TZ-independent).
function ymd(d) {
  return d && [d.getFullYear(), d.getMonth() + 1, d.getDate()];
}

test("clean / collapse / esc", () => {
  assert.equal(D.clean(null), "");
  assert.equal(D.clean("  x "), "x");
  assert.equal(D.collapse("\ufeff  Assigned   FOR  Review "), "assigned for review");
  assert.equal(D.esc(`<a href="x">&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
});

test("parseDate: ISO, US slash, two-digit year", () => {
  assert.deepEqual(ymd(D.parseDate("2026-04-15T00:00:00")), [2026, 4, 15]);
  assert.deepEqual(ymd(D.parseDate("4/5/2026")), [2026, 4, 5]);
  assert.deepEqual(ymd(D.parseDate("4/5/26")), [2026, 4, 5]);
});

test("parseDate: rejects impossible and garbage dates", () => {
  assert.equal(D.parseDate("2026-02-31"), null);
  assert.equal(D.parseDate("13/1/2026"), null);
  assert.equal(D.parseDate("garbage"), null);
  assert.equal(D.parseDate(""), null);
  assert.equal(D.parseDate(null), null);
});

test("cityHolidays 2026 matches the Madison calendar", () => {
  const keys = Object.keys(D.cityHolidays(2026)).sort();
  assert.deepEqual(keys, [
    "2026-01-01", // New Year's Day
    "2026-01-19", // MLK Day
    "2026-05-25", // Memorial Day
    "2026-06-19", // Juneteenth
    "2026-09-07", // Labor Day
    "2026-11-26", // Thanksgiving
    "2026-11-27", // Ho-Chunk Day
    "2026-12-24", // Christmas Eve
    "2026-12-25", // Christmas
    "2026-12-31"  // New Year's Eve
  ]);
});

test("observance: Saturday holiday closes nothing (Madison rule, not federal)", () => {
  // July 4, 2026 is a Saturday: no Friday July 3 closure.
  const h = D.cityHolidays(2026);
  assert.ok(!("2026-07-03" in h));
  assert.ok(!("2026-07-04" in h));
});

test("observance: Sunday holiday moves to Monday", () => {
  // Jan 1, 2023 was a Sunday -> office closed Monday Jan 2.
  assert.ok("2023-01-02" in D.cityHolidays(2023));
});

test("daysBetween counts business days, excluding weekends and holidays", () => {
  // Fri Nov 20 -> Mon Nov 30, 2026: 6 weekdays minus Thanksgiving + Ho-Chunk.
  assert.equal(D.weekdaysBetween(new Date(2026, 10, 20), new Date(2026, 10, 30)), 6);
  assert.equal(D.daysBetween(new Date(2026, 10, 20), new Date(2026, 10, 30)), 4);
  // Plain week with no holidays.
  assert.equal(D.daysBetween(new Date(2026, 0, 2), new Date(2026, 0, 9)), 5);
  // Future dates and missing dates.
  assert.equal(D.daysBetween(new Date(2026, 1, 1), new Date(2026, 0, 1)), 0);
  assert.equal(D.daysBetween(null, new Date()), null);
});

test("fmtPhone", () => {
  assert.equal(D.fmtPhone("6082228490"), "(608) 222-8490");
  assert.equal(D.fmtPhone("16082228490"), "(608) 222-8490");
  assert.equal(D.fmtPhone("608-222-8490 x12"), "608-222-8490 x12"); // extension: left alone
  assert.equal(D.fmtPhone("12345"), "12345");
  assert.equal(D.phoneDigits("(608) 222-8490"), "6082228490");
});

test("fmtAddress moves a second bare number to SUITE", () => {
  assert.equal(D.fmtAddress("123 MAIN ST"), "123 MAIN ST");
  assert.equal(D.fmtAddress("100 200 ,  E WASHINGTON AVE"), "100 E WASHINGTON AVE SUITE 200");
  assert.equal(D.fmtAddress("100, MAIN ST"), "100 MAIN ST");
});

test("formatBalance shows only positive amounts", () => {
  assert.equal(D.formatBalance("1500"), "$1,500");
  assert.equal(D.formatBalance("$1,234.5"), "$1,234.50");
  assert.equal(D.formatBalance("0"), "");
  assert.equal(D.formatBalance("-5"), "");
  assert.equal(D.formatBalance("NULL"), "");
});

test("email helpers validate, de-duplicate and block header injection", () => {
  assert.deepEqual([...D.splitEmails("a@x.com; A@X.com, bad, b@y.org")], ["a@x.com", "b@y.org"]);
  assert.equal(D.mailtoHref("a@x.com;b@y.org"), "mailto:a@x.com;b@y.org");
  assert.equal(D.mailtoHref("person@example.com?bcc=someone@example.net"), "");
});

test("permit prefixes", () => {
  assert.equal(D.isSignPermit("zon-2026-1"), true);
  assert.equal(D.isSignPermit("BLDNRC-2026-1"), false);
  assert.equal(D.suppressesPlanTrack("BLDCRZ-2026-1"), true);
  assert.equal(D.suppressesPlanTrack("BLDRRZ-2026-1"), true);
  assert.equal(D.suppressesPlanTrack("BLDNRC-2026-1"), false);
});

test("categorizeStatus", () => {
  assert.deepEqual([...D.categorizeStatus("Assigned for Review")], ["Needs Review", "Under Review"]);
  assert.deepEqual([...D.categorizeStatus("Revision Received")], ["Needs Review", "Revision Received"]);
  assert.deepEqual([...D.categorizeStatus("Resubmit")], ["Revisions Needed", "Revisions Needed"]);
  assert.deepEqual([...D.categorizeStatus("Approved")], ["Approved \u2013 Awaiting Other Review", "Approved"]);
  assert.deepEqual([...D.categorizeStatus("")], ["In Line For Initial Review", null]);
  assert.deepEqual([...D.categorizeStatus("Something New")], ["Other", null]);
  for (const s of ["Not Required", "Withdrawn", "Closed"]) {
    assert.deepEqual([...D.categorizeStatus(s)], [null, null], s);
  }
});

test("statusDisplay renames for staff without changing categorisation", () => {
  assert.equal(D.statusDisplay("Resubmit"), "Revisions Needed");
  assert.equal(D.statusDisplay("Approved"), "Approved");
});

test("mergeRow: multi-row permit consolidates fields and contacts", () => {
  const p = D.makePermit("B-1");
  D.mergeRow(p, { RECORD_ID: "B-1", DESCRIPTION: "short", PlanReview_STATUS: "NULL",
    Prof_Business_Name: "Acme", Prof_Phone1: "6085551212", Prof_Email: "a@b.com" });
  D.mergeRow(p, { RECORD_ID: "B-1", DESCRIPTION: "a longer description",
    Prof_Business_Name: "ACME", Prof_Phone1: "(608) 555-1212", Prof_Email: "A@B.com",
    Intake_STATUS_DATE: "2026-01-05T00:00:00" });
  assert.equal(p.description, "a longer description");       // longest wins
  assert.deepEqual(ymd(p.intake_date), [2026, 1, 5]);
  assert.equal(Object.keys(p.contacts).length, 1);            // de-duplicated
  assert.equal(p.has_plan, true);                             // column present, value "NULL"
  assert.deepEqual([...D.permitCategories(p)], ["In Line For Initial Review"]);
});

test("mergeRow: 'Permit Issuance' workflow overrides track categories", () => {
  const p = D.makePermit("BLDNRC-2026-1");
  D.mergeRow(p, { RECORD_ID: "BLDNRC-2026-1", PlanReview_STATUS: "Assigned for Review",
    ACTIVE_WORKFLOW: "Permit Issuance" });
  assert.equal(p.ready, true);
  assert.deepEqual([...D.permitCategories(p)], ["Permit Ready To Issue"]);
});

test("ZON permits have no Building Code track", () => {
  const p = D.makePermit("ZON-2026-1");
  D.mergeRow(p, { RECORD_ID: "ZON-2026-1", PlanReview_STATUS: "Assigned for Review",
    ZoningReview_STATUS: "Approved" });
  assert.deepEqual([...D.planTrack(p)], [null, null]);
  assert.deepEqual([...D.permitCategories(p)], ["Approved \u2013 Awaiting Other Review"]);
});

test("inactive track is ignored; the other track decides", () => {
  const p = D.makePermit("B-2");
  D.mergeRow(p, { RECORD_ID: "B-2", PlanReview_STATUS: "Not Required",
    ZoningReview_STATUS: "Revision Received" });
  assert.deepEqual([...D.permitCategories(p)], ["Needs Review"]);
});

test("CHARACTERIZATION: permit whose only track is inactive falls back to In Line", () => {
  // Current behaviour, possibly unintended - see docs/BACKLOG.md.
  const p = D.makePermit("B-3");
  D.mergeRow(p, { RECORD_ID: "B-3", PlanReview_STATUS: "Withdrawn" });
  assert.deepEqual([...D.permitCategories(p)], ["In Line For Initial Review"]);
});

test("Accela V360 URL slug", () => {
  assert.equal(D.accelaV360Url("BLDNRC-2026-16325"),
    D.CONFIG.ACCELA.HOST + "/portlets/web/en-us/#/core/spacev360/madison.bldnrc202616325");
});

test("safeDecode never throws", () => {
  assert.equal(D.safeDecode("%E0%A4"), null);
  assert.equal(D.safeDecode("a%20b"), "a b");
});

test("celebrationFor matches month/day in any year", () => {
  const [md, theme] = Object.entries(D.CONFIG.CELEBRATIONS)[0] || [];
  if (!md) return; // feature switched off
  const [m, d] = md.split("/").map(Number);
  assert.equal(D.celebrationFor(new Date(1999, m - 1, d)), theme);
  assert.equal(D.celebrationFor(null), "");
});

test("cleanServerVersion: accepts version-shaped text only", () => {
  assert.equal(D.cleanServerVersion("5.3"), "5.3");
  assert.equal(D.cleanServerVersion(" 5.3.1\n"), "5.3.1");
  assert.equal(D.cleanServerVersion("5.4-beta"), "5.4-beta");
  // Anything else answering /version must never reach the header.
  assert.equal(D.cleanServerVersion(""), "");
  assert.equal(D.cleanServerVersion(null), "");
  assert.equal(D.cleanServerVersion("<!DOCTYPE html><html>Sign in</html>"), "");
  assert.equal(D.cleanServerVersion("Not Found"), "");
  assert.equal(D.cleanServerVersion("5.3\n<script>"), "");
  assert.equal(D.cleanServerVersion("1".repeat(40)), "");
});

test("every email template stays under a safe link length (both delivery modes)", () => {
  // Mail clients and the Windows shell handle very long mailto: links badly
  // (commonly cited limit: about 2,000 characters), and a too-long link
  // fails silently - the compose window just doesn't open or is cut short.
  // Today the longest is ~1,600 with five recipients; this fails the moment
  // a template edit pushes a realistic message past the margin.
  const LIMIT = 1900;
  const p = D.makePermit("BLDNRC-2026-12345");
  D.mergeRow(p, {
    RECORD_ID: "BLDNRC-2026-12345", ADDR_LINE: "1200 400, JOHN Q HAMMONS DR",
    DESCRIPTION: "x", BALANCE_DUE: "1234.50",
    PlanReview_STATUS: "Additional Info Required",
    ZoningReview_STATUS: "Additional Info Required",
    PlanReview_ACTION_BY_NAME_FML: "Pat Reviewer",
  });
  const picks = [];
  for (let i = 0; i < 5; i++) picks.push("firstname.lastname" + i + "@contractor-example.com");
  const saved = D.CONFIG.EMAIL_MODE;
  try {
    for (const mode of ["mailto", "owa"]) {
      D.CONFIG.EMAIL_MODE = mode;
      for (const t of D.EMAIL_TEMPLATES) {
        if (t.unavailable) continue;
        const url = D.buildComposeUrl(picks, t.subjectFn(p), t.body(p));
        assert.ok(url.length <= LIMIT,
          mode + " / " + t.id + ": link is " + url.length + " characters (limit " + LIMIT + ")");
      }
    }
  } finally {
    D.CONFIG.EMAIL_MODE = saved;
  }
});

test('saved filters reject invalid review types and normalize untrusted arrays', () => {
  for (const value of [null, 7, [], 'plan', {rt: '\"'}, {rt: 'unknown'}]) assert.equal(D.normalizeSavedFilters(value), null);
  const normalized = D.normalizeSavedFilters({rt:'zon',cats:{indexOf:1},needSubs:2,revs:['Pat',null,'Pat',5,'Alex']});
  assert.deepEqual(JSON.parse(JSON.stringify(normalized)), {rt:'zon',cats:[],needSubs:[],revs:['Alex','Pat']});
  assert.equal(D.sameFilters({rt:'plan',revs:['B','A']}, {rt:'plan',cats:[],revs:['A','B'],needSubs:[]}), true);
});

test('Permit Issuance always supersedes underlying review categories', () => {
  const p = D.makePermit('TEST-READY');
  D.mergeRow(p, {ACTIVE_WORKFLOW:'Permit Issuance',PlanReview_STATUS:'Revision Received',ZoningReview_STATUS:'Approved'});
  const f = D.recordFilterState(p);
  assert.equal(D.permitCategories(p).length, 1);
  assert.equal(D.permitCategories(p)[0], f.planCatFilter);
  assert.equal(f.planCatFilter, f.zonCatFilter);
  assert.equal(f.planSubFilter, '');
  assert.equal(Object.hasOwn(D.CONFIG, 'READY_OVERRIDES_TRACKS'), false);
});
