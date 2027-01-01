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

test('model membership rows share selection evidence across views without building HTML', () => {
  const p = D.makePermit('BLD-2099-7100');
  D.mergeHistoricRow(p, {cell16:'Assigned for Review'});
  const select = D.RECORD_SELECTORS.historic; let calls = 0;
  D.RECORD_SELECTORS.historic = records => { calls++; return select(records); };
  try {
    const row = D.permitMembershipRow(p);
    assert.equal(row.getAttribute('data-hashist'), '1');
    assert.equal(row.getAttribute('data-hasplan'), '0');
    assert.equal(D.inReviewType(row, 'hist'), true);
    assert.equal(D.inReviewType(row, 'hist'), true);
    assert.equal(calls, 1, 'one selector calculation for the snapshot membership row');
    const html = D.renderRecordPlaceholder(p);
    assert.match(html, /class="rec rec-shell"/);
    assert.doesNotMatch(html, /data-search=/, 'the search text is the record\'s, not the row\'s (7.11)');
    assert.match(D.recordSearchText(p), /bld-2099-7100/);
    assert.doesNotMatch(html, /details-btn|class="tracks"/);
  } finally { D.RECORD_SELECTORS.historic = select; }
});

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

test("cityHolidays agrees with the server's city_holidays for 2020-2045", () => {
  // The server skips the same closures for the Inspections earlier-day
  // default (arrival_actuals.city_holidays, 6.80); the fixture is written
  // from it and tests/test_arrival_actuals.py checks it is current.
  const fx = JSON.parse(require("node:fs").readFileSync(
    require("node:path").join(__dirname, "..", "fixtures", "city_holidays.json"), "utf8"));
  for (const year of Object.keys(fx.years)) {
    assert.deepEqual(Object.keys(D.cityHolidays(Number(year))).sort(), fx.years[year], year);
  }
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
  // A "+" left as it is reads as a space in some mail programs: another address.
  assert.equal(D.mailtoHref("pat+city@example.com"), "mailto:pat%2Bcity@example.com");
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

test("inactive-only permits have no active summary category", () => {
  // Match active-list exclusion; never count withdrawn work as in line.
  const p = D.makePermit("B-3");
  D.mergeRow(p, { RECORD_ID: "B-3", PlanReview_STATUS: "Withdrawn" });
  assert.deepEqual([...D.permitCategories(p)], []);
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
      let long = 0;
      for (const t of D.ALL_EMAIL_TEMPLATES) {
        const url = D.buildComposeUrl(picks, t.subjectFn(p), t.body(p));
        if (url.length > LIMIT) {
          long++;
          // Too long for a link: it is sent by copy-and-paste, so what
          // must stay short is the link that is actually opened.
          const plan = D.planEmail(picks, t.subjectFn(p), t.body(p));
          assert.ok(plan.copyText && plan.url.length <= LIMIT,
            mode + " / " + t.id + ": the paste-note link is " + plan.url.length + " characters");
          continue;
        }
        assert.equal(D.planEmail(picks, t.subjectFn(p), t.body(p)).copyText, null, t.id);
      }
      assert.ok(long, "no long message was tested");
    }
  } finally {
    D.CONFIG.EMAIL_MODE = saved;
  }
});

test('saved filters reject invalid review types and normalize untrusted arrays', () => {
  for (const value of [null, 7, [], 'plan', {rt: '\"'}, {rt: 'unknown'}]) assert.equal(D.normalizeSavedFilters(value), null);
  const normalized = D.normalizeSavedFilters({rt:'zon',cats:{indexOf:1},needSubs:2,revs:['Pat',null,'Pat',5,'Alex']});
  assert.deepEqual(JSON.parse(JSON.stringify(normalized)), {rt:'zon',cats: [],needSubs:[],revs:['Alex','Pat'],groups:[],taskType:'',preset:'all'});
  assert.equal(D.sameFilters({rt:'plan',revs:['B','A']}, {rt:'plan',cats: [],revs:['A','B'],needSubs:[]}), true);
});

test('a queue view cannot restore a hidden parent queue from older saved filters', () => {
  for (const preset of ['unassigned', 'overdue', 'view:noreview']) {
    const saved = D.normalizeSavedFilters({rt:'intake',preset,revs:['Example Counter'],cats:['Needs Review']});
    assert.equal(saved.preset,'all');
    assert.deepEqual(Array.from(saved.revs),['Example Counter']);
    assert.deepEqual(Array.from(saved.cats),['Needs Review']);
  }
  for (const preset of ['mine','applicant','online-unassigned']) assert.equal(D.normalizeSavedFilters({rt:'intake',preset}).preset,preset);
  assert.equal(D.normalizeSavedFilters({rt:'issue',preset:'mine'}).preset,'mine');
});

test('Permit Issuance always supersedes underlying review categories', () => {
  const p = D.makePermit('TEST-READY');
  D.mergeRow(p, {ACTIVE_WORKFLOW:'Permit Issuance',PlanReview_STATUS:'Revision Received',ZoningReview_STATUS:'Approved'});
  const f = D.recordFilterState(p);
  assert.equal(D.permitCategories(p).length, 1);
  assert.equal(D.permitCategories(p)[0], f.planCatFilter);
  assert.equal(f.planCatFilter, f.zonCatFilter);
  // 5.79 (R1): the stage is not readiness; without issuance evidence it says so.
  assert.equal(f.planSubFilter, 'Readiness Not Verified');
  assert.equal(Object.hasOwn(D.CONFIG, 'READY_OVERRIDES_TRACKS'), false);
});

test("formatBalance: a number is shown, anything that is not a number is not", () => {
  // Scientific notation parses as the number it is.
  assert.equal(D.formatBalance("1e6"), "$1,000,000");
  assert.equal(D.formatBalance("1E+06"), "$1,000,000");
  assert.equal(D.formatBalance("1.5e3"), "$1,500");
  // Separators and a currency sign are fine.
  assert.equal(D.formatBalance("$ 1,234.50"), "$1,234.50");
  assert.equal(D.formatBalance("  75 "), "$75");
  assert.equal(D.formatBalance(".5"), "$0.50");
  // Letters mixed into digits used to be stripped and the digits glued
  // together (abc123 -> $123, 12ab34 -> $1,234): a WRONG amount. Now no pill.
  for (const junk of ["abc123", "12ab34", "12.34.56", "1 2e", "e6", "--5", "5-", "0x10", "(50.00)", "12 USD"]) {
    assert.equal(D.formatBalance(junk), "", junk);
  }
  // Out of range stays quiet rather than showing "$Infinity".
  assert.equal(D.formatBalance("1e999"), "");
  // Zero and negative are still not shown (balance DUE).
  assert.equal(D.formatBalance("-50.25"), "");
  assert.equal(D.formatBalance("0.00"), "");
  // Under half a cent is a remainder: never a "$0.00" pill (user test, 7.59).
  for (const tiny of ["0.004", "0.0000001", "1E-7", "$0.0049"]) assert.equal(D.formatBalance(tiny), "", tiny);
  assert.equal(D.formatBalance("0.005"), "$0.01");
  assert.equal(D.formatBalance("0.01"), "$0.01");
});

test("phoneDialDigits / phoneExtension: the extension is not part of the dial string", () => {
  assert.equal(D.phoneDialDigits("+1 (608) 555-0101 x123"), "16085550101");
  assert.equal(D.phoneExtension("+1 (608) 555-0101 x123"), "123");
  assert.equal(D.phoneDialDigits("608-555-0101 ext. 45"), "6085550101");
  assert.equal(D.phoneExtension("608-555-0101 ext. 45"), "45");
  assert.equal(D.phoneDialDigits("608-555-0101 Extension 7"), "6085550101");
  assert.equal(D.phoneDialDigits("608-555-0101 #22"), "6085550101");
  assert.equal(D.phoneExtension("608-555-0101"), "");
  assert.equal(D.phoneDialDigits("(608) 555-0101"), "6085550101");
  assert.equal(D.phoneDialDigits(null), "");
  // phoneDigits (used to tell contacts apart) is unchanged: it keeps every digit.
  assert.equal(D.phoneDigits("608-555-0101 x123"), "6085550101123");
});

test("healthCounts: no-status, inactive-only and unrecognised are counted separately", () => {
  const p = (rows) => { const x = D.makePermit(rows.RECORD_ID); D.mergeRow(x, rows); return x; };
  const permits = new Map([
    ["A", p({ RECORD_ID: "BLDRES-1", PlanReview_STATUS: "Assigned for Review" })],                 // active
    ["B", p({ RECORD_ID: "BLDRES-2", PlanReview_STATUS: "NULL" })],                                 // not started: active
    ["C", p({ RECORD_ID: "BLDRES-3", PlanReview_STATUS: "Withdrawn" })],                            // inactive-only
    ["D", p({ RECORD_ID: "BLDRES-4", ACTIVE_WORKFLOW: "Plan Review" })],                            // no status columns at all
    ["E", p({ RECORD_ID: "BLDRES-5", PlanReview_STATUS: "Weird Unknown Status" })],                 // unrecognised
    ["F", p({ RECORD_ID: "BLDRES-6", PlanReview_STATUS: "Closed", ZoningReview_STATUS: "Not Required" })], // inactive-only
  ]);
  const c = D.healthCounts(permits.values());
  assert.equal(c.noStatus, 1);
  assert.equal(c.inactive, 2);
  assert.equal(c.unknown, 1);
  assert.deepEqual(Array.from(c.inactiveIds), ["BLDRES-3", "BLDRES-6"]);
  assert.deepEqual(Array.from(c.noStatusIds), ["BLDRES-4"]);
  assert.deepEqual(Array.from(c.unknownIds), ["BLDRES-5"]);
});

test("healthCounts: a view opened later never changes what is not in a review list", () => {
  // User test follow-up, 7.59: opening Issued Permits cut "10 not listed" to 3.
  const count = p => { const c = load().healthCounts([p]); return [c.inactive, c.noStatus]; };
  const closed = {record_id: "BLD-2099-0001", has_plan: true, plan_status: "Not Required", has_zon: true, zon_status: "Not Required"};
  assert.deepEqual(count(closed), [1, 0]);
  assert.deepEqual(count(Object.assign({}, closed, {has_isd: true})), [1, 0]);
  // A record only Issued Permits reports was never meant for a review list.
  assert.deepEqual(count({record_id: "BLD-2099-0002", has_isd: true}), [0, 0]);
});

test("7.63: a Site Plan record listed only in Check LM Workflow is not called excluded", () => {
  const D = load(), n = D.healthNotes({noStatus: 0, inactive: 1, unknown: 0, suppressed: 0, lmOnly: 2, inactiveIds: ["LNDUSE-2099-00003"],
    lmOnlyIds: ["LNDUSE-2099-00001", "LNDUSE-2099-00002"]}, 0);
  assert.equal(n.unlisted, 1); assert.equal(n.lmOnly, 2);
  assert.match(n.items.join("|"), /2 records with no open task to show; the Check LM Workflow queue lists them \(LNDUSE-2099-00001, LNDUSE-2099-00002\)/);
  // Counted for real: an LM parent still active but marked Withdrawn, and a record with nothing open.
  const permits = new Map();
  D.mergeLandUseRows(permits, [{RecordId: "LNDUSE-2099-00004", TID1: "99AAA", TID2: "00000", TID3: "00004", Task: "LM Agency Verification", IsActive: "Y", IsComplete: "N", TaskStatus: "Withdrawn"},
    {RecordId: "LNDUSE-2099-00005", TID1: "99AAA", TID2: "00000", TID3: "00005", Task: "Planning Review", IsActive: "Y", IsComplete: "N", TaskStatus: "Withdrawn"}]);
  D.STATE.permits = [...permits.values()];
  const c = D.healthCounts(permits.values());
  assert.deepEqual([Array.from(c.lmOnlyIds), Array.from(c.inactiveIds)], [["LNDUSE-2099-00004"], ["LNDUSE-2099-00005"]]);
});

test("7.63: a task that is not a review is not said to be a finished one", () => {
  const D = load();
  assert.match(D.thresholdText({none: true, track: "plan"}), /the review is done/);
  for (const track of ["lu", "itk"]) assert.equal(D.thresholdText({none: true, track}), "No time limit applies to this task.");
});

test("nothing is said to be in no review list while a review report has not answered", () => {
  const now = new Date(), good = {ok: true, at: now, requested: true, source: "server"}, bad = {ok: false, at: null, requested: true};
  const known = (section, reports) => D.reviewListsKnown(section, reports, now);
  assert.equal(known("bcr", {main: good, issuance: good, historic: good}), true);
  assert.equal(known("bcr", {main: good, issuance: good, historic: good, issued: bad, certificates: bad}), true, "not a review list");
  assert.equal(known("bcr", {main: good, issuance: good, historic: bad}), false);
  assert.equal(known("bcr", {main: good, issuance: good, historic: {loading: true, requested: true}}), false);
  assert.equal(known("bcr", {main: good, issuance: good, historic: Object.assign({}, bad, {stale: true, at: now})}), true, "the kept copy answers");
  assert.equal(known("bcr", {main: good, issuance: bad, historic: good}), false);
  assert.equal(known("lu", {main: bad, landuse: good}), true);
});

test("healthCounts: an open Building Code review on a ZON permit is 'suppressed', not inactive", () => {
  const p = (rows) => { const x = D.makePermit(rows.RECORD_ID); D.mergeRow(x, rows); return x; };
  const permits = new Map([
    ["A", p({ RECORD_ID: "ZON-2026-0001", PlanReview_STATUS: "Assigned for Review" })],            // suppressed
    ["B", p({ RECORD_ID: "ZON-2026-0002", PlanReview_STATUS: "Withdrawn" })],                      // really inactive
    ["C", p({ RECORD_ID: "ZON-2026-0003", PlanReview_STATUS: "Assigned for Review", ZoningReview_STATUS: "Assigned for Review" })], // zoning is active: shown
  ]);
  const c = D.healthCounts(permits.values());
  assert.deepEqual(Array.from(c.suppressedIds), ["ZON-2026-0001"]);
  assert.deepEqual(Array.from(c.inactiveIds), ["ZON-2026-0002"]);
  assert.equal(c.suppressed, 1);
  assert.equal(c.inactive, 1);
});

test("healthIdList: lists a few permit numbers, then says how many more", () => {
  assert.equal(D.healthIdList([]), "");
  assert.equal(D.healthIdList(["A-1", "A-2"]), " (A-1, A-2)");
  assert.equal(D.healthIdList(["1", "2", "3", "4", "5", "6", "7"]), " (1, 2, 3, 4, 5, +2 more)");
});

test("age urgency: every state has words, not only a colour", () => {
  const th = { warn: 5, alert: 10, none: false, label: "Needs Review" };
  const u = (d, t) => Object.assign({}, D.ageUrgency(d, t));
  assert.deepEqual([u(12, th).state, u(12, th).cls, u(12, th).text], ["alert", "age-alert", "Overdue \u00b7 12 business days"]);
  assert.deepEqual([u(6, th).state, u(6, th).text], ["warn", "Due Soon \u00b7 6 business days"]);
  assert.deepEqual([u(2, th).state, u(2, th).text, u(2, th).icon], ["ok", "2 business days", ""]);
  assert.equal(u(1, th).text, "1 business day");
  // Nothing at Intake has been reviewed: no limit there is not "Review Done" (7.72).
  for (const cat of [D.CAT_IN_LINE, D.CAT_READY]) {
    const th = D.thresholdsFor(cat, null, "itk");
    assert.ok(th.none);
    assert.deepEqual([u(40, th).cls, u(40, th).text], ["age-none", "40 business days"]);
  }
  assert.equal(u(40, D.thresholdsFor(D.CAT_REV_DONE, null, "plan")).state, "done");
  assert.deepEqual([u(40, { none: true }).state, u(40, { none: true }).text], ["done", "Review Done \u00b7 40 business days"]);
  assert.deepEqual([u(null, th).state, u(null, th).text], ["nodate", "No Start Date"]);
  for (const s of ["alert", "warn", "done", "nodate"]) {
    const x = D.ageUrgency(s === "nodate" ? null : 50, s === "done" ? { none: true } : th);
    assert.ok(x.icon, s + " has an icon as well as a colour");
  }
});

test("threshold text says which limit applies, or that the stage never becomes overdue", () => {
  assert.equal(D.thresholdText({ warn: 5, alert: 10, none: false, label: "Needs Review" }),
    "Limit for Needs Review: due soon at 5, overdue at 10 business days.");
  assert.match(D.thresholdText({ none: true }), /never becomes overdue/);
});

// TRIAL-86-G: the hover text said "Limit for Permit Ready To Issue" beside the
// card "At Permit Issuance" (and "Revisions Needed" beside "Needs Information").
test("an age's limit names its stage as the view's status card does, in every view", () => {
  let checked = 0;
  for (const view of D.REVIEW_TYPES) for (const cat of ["In Line For Initial Review", "Needs Review", "Revisions Needed", "Permit Ready To Issue", "Other"]) {
    if ((view.hideCategories || []).includes(cat)) continue;
    // Every record of this queue has moved on from Intake, which never has a limit.
    const th = D.thresholdsFor(cat, view.id === "intakeother" ? "Left At Intake" : "", view.track), text = D.thresholdText(th);
    if (th.none || th.unlimited) continue;
    assert.ok(text.startsWith("Limit for " + D.categoryLabel(cat, view.id) + ": due soon at "), view.id + ": " + text);
    checked++;
  }
  assert.ok(checked >= 15, String(checked));
  assert.equal(D.thresholdText(D.thresholdsFor("Permit Ready To Issue", "Ready To Issue", "plan")),
    "Limit for At Permit Issuance: due soon at 60, overdue at 120 business days.");
  // The rules themselves still read the stored value.
  assert.equal(D.thresholdsFor("At Permit Issuance", "", "plan").warn, 15);
});

test("details window: every open review with its stage and owner; text escaped; own template group", () => {
  D.STATE.today = new Date(2026, 2, 20);
  const p = D.makePermit("BLDRES-2026-90001");
  D.mergeRow(p, { RECORD_ID: "BLDRES-2026-90001", ADDR_LINE: "1 <b>Fake</b> St", DESCRIPTION: "Deck & stairs",
    Intake_STATUS_DATE: "2026-03-02T00:00:00",
    PlanReview_STATUS: "Assigned for Review", PlanReview_ACTION_BY_NAME_FML: "Pat Reviewer",
    ZoningReview_STATUS: "Resubmit", ZoningReview_STATUS_DATE: "2026-03-10T00:00:00",
    ZoningReview_COMMENTS: "Need <setback> plan",
    Prof_Business_Name: "Example Builders", Prof_Email: "builder@example.com" });
  // Without a current report nothing is advised (ARCH-02); what the copy says stays.
  D.STATE.reports = {};
  assert.match(D.drawerHtml(p, "zon"), /<dt>Next Step<\/dt><dd><strong>Refresh Data, or check Accela<\/strong>.*Not current: .*Waiting On: The applicant/);
  D.STATE.reports = {main: {ok: true, loading: false, requested: true, at: new Date(), source: "server", freshness: "live"}};
  const html = D.drawerHtml(p, "zon");
  assert.match(html, /data-record-id="BLDRES-2026-90001"/);
  assert.match(html, /Need &lt;setback&gt; plan/);
  // Address and description sit on the title line, escaped (5.47).
  const ident = D.drawerIdentHtml(p);
  assert.match(ident, /1 &lt;B&gt;FAKE&lt;\/B&gt; ST/);
  assert.match(ident, /class="dr-desc">Deck &amp; stairs/);
  assert.doesNotMatch(ident + html, /<b>Fake/);
  assert.doesNotMatch(html, /With the City/);                 // removed at staff request (5.47)
  // Only the applicant or another review is waited on, never the City (FD1):
  // then the first line has no such item, and nothing empty in its place.
  assert.match(html, /<dt>Waiting On<\/dt><dd><strong>The applicant<\/strong>/);
  const ours = D.drawerHtml(p, "plan");
  assert.match(ours, /<dt>Next Step<\/dt><dd><strong>/)   // 7.90: the Action Center's step;
  assert.equal((ours.match(/<dt>[^<]*<\/dt>/g) || []).slice(0, 4).join(""), "<dt>Building Code Review</dt><dt>Next Step</dt><dt>Assigned To</dt><dt>Age</dt>");
  assert.doesNotMatch(ours, /Waiting On|The City/);
  // The selected view's review comes first.
  assert.ok(html.indexOf("Zoning Review") < html.indexOf("Building Code Review"), "zoning first");
  assert.doesNotMatch(html, /Clock|Counts from/);           // the Clock line was removed at staff request
  // The led-with review's age in words, with its limit in the tooltip (FD1).
  assert.match(html, /<dt>Age<\/dt><dd><strong class="dd-age is-\w+" title="[^"]*">[^<]*\d+ business days<\/strong><span class="rd-sub">Counted from the review&#39;s status date, 03\/10\/2026</);
  // In the table of other open work the age is a bare count (6.21); its words and the limit are the tooltip.
  assert.match(html, /title="Overdue · \d+ business days\nLimit for [^"]*">\d+<span class="visually-hidden"> \(Overdue/);
  // Where it stands, the other open work (6.20's table) and the contacts column.
  assert.match(html, /class="dr-decision"[\s\S]*Other Open Work \(1\)[\s\S]*class="rd-table"[\s\S]*class="dr-side"/);
  assert.match(html, /Pat Reviewer/);
  assert.match(html, /name="tmpl-BLDRES-2026-90001-drawer"/);   // not the row panel's radio group
  assert.match(html, /class="emailsel"/);
});

test("data notes: a short summary, with the permit numbers only in the full notes", () => {
  const none = D.healthNotes({ unknown: 0, noStatus: 0, inactive: 0, suppressed: 0 }, 0);
  assert.equal(none.summary, "");
  assert.equal(none.items.length, 0);
  const n = D.healthNotes({ unknown: 1, unknownIds: ["X-1"], noStatus: 0, noStatusIds: [],
    inactive: 2, inactiveIds: ["X-2", "X-3"], suppressed: 1, suppressedIds: ["ZON-1"] }, 1);
  assert.equal(n.summary, "Data Notes: 1 row skipped \u00b7 1 unrecognized status \u00b7 3 not in a review list");
  assert.doesNotMatch(n.summary, /X-1/);
  assert.equal(n.items.length, 4);
  assert.match(n.items[1], /1 permit with an unrecognized status \(Other\) \(X-1\)/);
  assert.match(n.items[2], /2 inactive-only permits excluded from the review lists \(X-2, X-3\)/);

  // 6.21: only rows that may be unseen work are said on the main screen.
  assert.equal(none.warn, "");
  // What no review list holds is counted beside the list; a row is no permit (7.59).
  assert.deepEqual([none.unlisted, none.urgent, n.unlisted, n.urgent], [0, "", 3, "1 row skipped"]);
  const blank = D.healthNotes({ unknown: 0, noStatus: 2, noStatusIds: ["X-4", "X-5"], inactive: 1, inactiveIds: ["X-6"], suppressed: 0, suppressedIds: [] }, 0);
  assert.deepEqual([blank.unlisted, blank.urgent], [1, "2 with no review status"]);
  assert.match(blank.warn, /\(2\)/);
  assert.match(n.warn, /^Some report rows could not be listed \(1\)\. See Data Notes in Support Details\.$/);
  assert.equal(D.healthNotes({ unknown: 3, unknownIds: [], noStatus: 0, noStatusIds: [], inactive: 4, inactiveIds: [], suppressed: 0, suppressedIds: [] }, 0).warn, "");
});

test("Land Use task and ready filters normalize without changing other views",()=>{
  assert.equal(D.normalizeSavedFilters({rt:'lu',taskType:'Planning Review',preset:'ready'}).taskType,'Planning Review');
  assert.equal(D.normalizeSavedFilters({rt:'lu',preset:'ready'}).preset,'ready');
  assert.equal(D.normalizeSavedFilters({rt:'plan',taskType:'Planning Review',preset:'ready'}).taskType,'');
  assert.equal(D.normalizeSavedFilters({rt:'plan',preset:'ready'}).preset,'all');
});

test("a report not asked for yet is idle, not a failure (roadmap B2)", () => {
  const D = load();
  const meta = {ok: false, loading: false, requested: false, stale: false, at: null};
  assert.equal(D.freshnessState(meta, new Date()), "idle");
  const f = D.reportFreshness("landuse", meta, new Date());
  assert.equal(f.error, false);
  assert.equal(f.banner, "");
  // Once asked for, a failure is a failure again.
  assert.equal(D.freshnessState(Object.assign({}, meta, {requested: true}), new Date()), "unavailable");
});

test("timing lines carry durations and counts only (roadmap D2)", () => {
  const D = load();
  D.perfSource("main", {serverMs: 1200, waitMs: 1500.4, parseMs: 80.2, bytes: 2048 * 1024, rows: 800});
  for (let i = 1; i <= 20; i++) D.perfFilter(i);
  assert.equal(D.perfP95([5, 1, 3, 2, 4]), 5);
  assert.equal(D.perfP95([]), null);
  const lines = Array.from(D.perfSummaryLines());
  assert.equal(lines[0], "Timing Active Workflow: server 1200 ms, waited 1500 ms, parse 80 ms, 2048 KB, 800 rows");
  assert.match(lines[lines.length - 1], /filter p95 19 ms over 20 passes/);
});


// Site Plan parent filtering: synthetic cases based on the acceptance rule,
// not a real permit export. Parent metadata must survive normalization.
function agencyFilterCase() {
  const d = load();
  const rows = [
    '<Details RecordId="LNDUSE-2099-99001" Task="LM Agency Verification" IsActive="Y" IsComplete="N" AssignedTo="Pat Parent" AssignedDept="Planning"/>',
    '<Details RecordId="LNDUSE-2099-99001" ParentTask="LM Agency Verification" Task="Fire Review" IsActive="Y" IsComplete="N" AssignedTo="Finn Example" AssignedDept="Fire"/>',
    '<Details RecordId="LNDUSE-2099-99001" Task="Zoning Review" IsActive="Y" IsComplete="N" AssignedTo="Zoe Example" AssignedDept="Planning"/>',
    '<Details RecordId="LNDUSE-2099-99001" ParentTask="LM Agency Verification" Task="Completed Review" IsActive="Y" IsComplete="Y" AssignedTo="Casey Complete"/>',
    '<Details RecordId="LNDUSE-2099-99001" ParentTask="LM Agency Verification" Task="Inactive Review" IsActive="N" IsComplete="N" AssignedTo="Indy Inactive"/>',
    '<Details RecordId="LNDUSE-2099-99001" ParentTask="LM Agency Verification" Task="Unknown Review" IsActive="Y" AssignedTo="Uma Unknown"/>'
  ];
  const permits = new Map();
  d.mergeLandUseRows(permits,d.parseLandUseXml('<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+rows.join('')+'</Report>'));
  const permit = permits.get('LNDUSE-2099-99001'), tasks = d.reviewTasks(permit,'lu');
  const view = d.reviewTypeDef('lu');
  const filters = {rt:'lu',view,openTasksOnly:true,landTaskType:'LM Agency Verification',preset:'all',revs:[],taskGroups:[]};
  return {d,permit,tasks,filters};
}

test('Site Plan LM parent filter matches an open child assigned to the selected staff member', () => {
  const {d,permit,tasks,filters}=agencyFilterCase();
  filters.revs=['Finn Example'];
  assert.deepEqual(Array.from(d.filteredTasks(filters,permit,tasks),t=>t.taskType),['Fire Review']);
  filters.revs=['Pat Parent'];
  assert.deepEqual(Array.from(d.filteredTasks(filters,permit,tasks),t=>t.taskType),['LM Agency Verification']);
});

test('Site Plan parent group excludes unrelated, completed, inactive and unknown-completion assignments', () => {
  const {d,permit,tasks,filters}=agencyFilterCase();
  for(const staff of ['Zoe Example','Casey Complete','Indy Inactive','Uma Unknown']) {
    filters.revs=[staff];
    assert.equal(d.filteredTasks(filters,permit,tasks).length,0,staff);
  }
  filters.revs=['Finn Example']; filters.taskGroups=['Planning'];
  assert.equal(d.filteredTasks(filters,permit,tasks).length,0,'staff and department must match the same child');
  filters.taskGroups=['Fire'];
  assert.equal(d.filteredTasks(filters,permit,tasks).length,1);
  filters.taskGroups=[]; filters.landTaskType='Zoning Review';
  assert.equal(d.filteredTasks(filters,permit,tasks).length,0,'specific task types keep exact matching');
});

test('Site Plan parent relationships use explicit metadata, not a display label', () => {
  const {d,permit,tasks,filters}=agencyFilterCase();
  filters.revs=['Finn Example'];
  const child=tasks.find(t=>t.taskType==='Fire Review');
  child.label='Independent display wording';
  child.parent='  lm  agency verification  ';
  assert.equal(d.filteredTasks(filters,permit,tasks).length,1);
  child.parent='Different Parent';
  child.label='LM Agency Verification › Fire Review';
  assert.equal(d.filteredTasks(filters,permit,tasks).length,0);
  filters.rt='other'; filters.view=d.reviewTypeDef('other'); child.parent='LM Agency Verification';
  assert.equal(d.filteredTasks(filters,permit,tasks).length,0,'other views do not inherit the Site Plan group rule');
});

test("errorLocation names the error type and functions only (6.19)", () => {
  const { errorLocation } = D;
  assert.equal(errorLocation(null), "none");
  const err = new RangeError("Invalid string length for 123 MAIN ST");
  err.stack = "RangeError: Invalid string length for 123 MAIN ST\n    at Array.join (<anonymous>)\n" +
    "    at renderRecordList (http://127.0.0.1:8765/:5000:12)\n    at renderAll (http://127.0.0.1:8765/:4000:3)\n    at http://127.0.0.1:8765/:9:9";
  assert.equal(errorLocation(err), "RangeError in Array.join < renderRecordList < renderAll");
  const firefox = new Error("x"); firefox.stack = "presentLoadedData@http://127.0.0.1:8765/:1:1\n@http://127.0.0.1:8765/:2:2";
  assert.equal(errorLocation(firefox), "Error in presentLoadedData");
  assert.equal(errorLocation({ name: "<b>", stack: "" }), "Error");
});

test("Issuance shows the eligibility decision; other tracks keep the reported status", () => {
  assert.equal(D.taskStatusText("iss", "Ready", "Balance Due"), "Balance Due");
  assert.equal(D.taskStatusText("iss", "Ready", "Ready To Issue"), "Ready To Issue");
  assert.equal(D.taskStatusText("iss", "Ready", "Needs Verification"), "Needs Verification");
  assert.equal(D.taskStatusText("zon", "Approved", "Balance Due"), "Approved");
});

// TRIAL-30: a first load is quiet too; the yellow flag or the "Still loading"
// line names it, so the chip would only repeat them.
test("6.21: a source chip is quiet only when current (or refreshing) and read live, or on its first load", () => {
  const f = state => ({ state: state, error: state === "stale" || state === "unavailable" });
  assert.equal(D.sourceIsQuiet(f("current"), { freshness: "live" }), true);
  assert.equal(D.sourceIsQuiet(f("refreshing"), { freshness: "live" }), true);
  assert.equal(D.sourceIsQuiet(f("idle"), null), true);
  assert.equal(D.sourceIsQuiet(f("current"), { freshness: "unknown" }), false);   // copy or report fallback
  assert.equal(D.sourceIsQuiet(f("current"), { freshness: "" }), false);
  assert.equal(D.sourceIsQuiet(f("loading"), null), true);
  ["old", "file", "stale", "unavailable"].forEach(s => assert.equal(D.sourceIsQuiet(f(s), { freshness: "live" }), false, s));
});

test("6.52: the search matches every word typed, in any order", () => {
  const blob = "bldele-2023-19688 5321 fairway dr upgrade 100 amp overhead service to 200 amp";
  assert.equal(D.textHasTerm(blob, "service"), true);
  assert.equal(D.textHasTerm(blob, "service ele"), true);       // not next to each other
  assert.equal(D.textHasTerm(blob, "ele   service"), true);     // any order, any spacing
  assert.equal(D.textHasTerm(blob, "service roof"), false);     // every word must appear
  assert.equal(D.textHasTerm(blob, ""), true);
  assert.deepEqual([...D.searchWords(" a  b ")], ["a", "b"]);
  assert.equal(D.textHasAnyWord("final inspection", "roof final"), true);
  assert.equal(D.textHasAnyWord("final inspection", "roof"), false);
});

test("compact issued rows retain clocks, cross-view flags and escaped search evidence", () => {
  const p=D.makePermit("BLD-2099-1234");
  D.mergeRow(p, {RECORD_ID:p.record_id, PlanReview_STATUS:"Assigned for Review"});
  D.mergeIssuedRows(new Map([[p.record_id,p]]), [{RecordID:p.record_id,IssuedDate:"2026-11-02",Status:"Issued"}]);
  p.description='X <a> "quoted" & Y';
  const html=D.renderRecordPlaceholder(p,"isd");
  assert.match(html,/data-hasplan="1"/);
  assert.match(html,/data-hasisd="1"/);
  assert.match(html,/data-isd-days="\d+"/);
  // 7.11: the search text stays with the record; the row holds no copy to escape.
  assert.match(D.recordSearchText(p),/x <a> "quoted" & y/);
  assert.doesNotMatch(html,/<a>|data-search=/);
  assert.doesNotMatch(html,/data-plan-(days|stxt|rev|cat)=/);
});

test("email: only applicable wording, neutral defaults on issued and missing information", () => {
  const d=load(), m=new Map();
  d.mergeIntakeRows(m,[{RecordID:"BLD-2099-90001",Address:"100 Example",Balance:"150.00",RecordStatus:"Online Submittal"}]);
  const p=[...m.values()][0];
  p.balance_due="999";
  const t=d.projectEmailTemplates([{id:"x",view:"intake",name:"X",subject:"{record}",body:"Received\n\n{paymentSection}",rule:"intake"}])[0];
  assert.ok(d.templateOfferedFor(t,p));
  assert.equal(d.defaultTemplate("intake",p).label,"Blank Email");
  assert.match(t.body(p),/Cost: \$150/);
  for (const balance of [0, null, -10]) {
    p.itk_item.balance=balance;
    assert.doesNotMatch(t.body(p),/Payment|Cost:|BALANCE|999/);
  }
  p.itk_item.needsInfo=true;
  assert.ok(!d.templateOfferedFor(t,p));
  assert.equal(d.defaultTemplate("needinfo",p).label,"Blank Email");
  assert.equal(d.defaultTemplate("intake",p).label,"Blank Email");
  assert.equal(d.defaultTemplate("intakeother",p).label,"Blank Email");
  p.has_isd=true;
  p.has_iss=true;
  for (const view of d.REVIEW_TYPES.filter(v=>v.track==="isd"||v.track==="iss")) {
    assert.equal(d.defaultTemplate(view.id,p).label,"Blank Email",view.id);
  }
});

test("email: the text is escaped, only approved links resolve, and unusable drafts are refused", () => {
  const rendered=D.emailRender("<b>test</b>\n{coa}\nRésumé");
  assert.match(rendered.html,/&lt;b&gt;test/);
  assert.match(rendered.html,/<a href="https:/);
  assert.match(rendered.plain,/\nhttps:/);
  assert.match(rendered.plain,/Résumé/);
  const data={to:["one@example.com"],cc:[],bcc:[],subject:"Test",body:"OK"};
  assert.equal(D.emailIssue(data),"");
  assert.ok(!D.emailNeedsFilling(data));
  // Report text that email_drafts.py would refuse is made fit first; link codes stay.
  const clean=D.emailClean({...data,subject:"A\r\u2028\u0085B {x}",body:"One\r\nTwo\rThree\u0007 {x}\n{coa}\n\tEnd"});
  assert.deepEqual([clean.subject,clean.body,clean.to],["A B (x)","One\nTwo\nThree (x)\n{coa}\n\tEnd",data.to]);
  // A missing field does not stop the draft (7.75): staff are told to fill it in.
  for(const body of ["[DESCRIPTION]", "To pay: [BALANCE]"]) {
    assert.equal(D.emailIssue({...data,body}),"");
    assert.ok(D.emailNeedsFilling({...data,body}));
  }
  assert.match(D.emailIssue({...data,to:["A@example.com?cc=bad"]}),/cannot be used: A@example.com\?cc=bad/);
  assert.ok(D.emailIssue({...data,to:[]}));
  assert.ok(D.emailIssue({...data,to:Array.from({length:51},(_,i)=>"a"+i+"@example.com")}));
  assert.ok(D.emailIssue({...data,subject:""}));
  assert.ok(D.emailIssue({...data,body:"X".repeat(30001)}));
});

// TRIAL-31-G (D-06): "nothing matches" is one box, with Reset Filters while
// there is something to reset.
test("the empty box escapes its words and offers Reset Filters only when told what it resets", () => {
  assert.equal(D.emptyStateHtml("No <b> & c", "today"),
    '<div class="empty-state"><p>No &lt;b&gt; &amp; c</p><button type="button" data-empty-reset="today">Reset Filters</button></div>');
  assert.equal(D.emptyStateHtml("Nothing yet."), '<div class="empty-state"><p>Nothing yet.</p></div>');
});

test('P2: certificate presentation leaves staff notes out and resets the clock when evidence fails', () => {
  const task = Object.freeze({status:'In Process', statusDate:'status', start:'start', comment:'private'});
  const item = Object.freeze({coTask:task, startsAt:'start'});
  const ready = D.certificatePresentation(item,{group:'ready',open:[],flags:['Check Fire']});
  assert.equal(ready.status,'In Process');
  assert.equal(ready.date,'status');
  assert.equal(ready.manualChecks.join(), 'Check Fire');
  assert.doesNotMatch(JSON.stringify(ready),/private/);
  const failed = D.certificatePresentation(item,{group:'waiting',open:['Refresh'],flags:[]});
  assert.equal(failed.status,'Waiting: 1 open');
  assert.equal(failed.date,'start');
  assert.equal(failed.dateBasis,'certificate task start');
  assert.equal(failed.openItems.join(),'Refresh');
  assert.equal(failed.manualChecks.length,0);
});

test('P2: evaluating a failed read never changes the source task', () => {
  const task = Object.freeze({reasons:Object.freeze([])});
  assert.equal(D.issuanceDecision(task,{},false).blockers,'Refresh required');
  assert.equal(D.issuanceDecision(task,{},true).sub,'Ready To Issue');
  const held = D.issuancePresentation({}, {sub:'Needs Verification',blockers:'Hold or lock',comments:'private'}, null, '25');
  assert.equal(held.amount,'25');
  assert.equal(held.blockers,'Hold or lock');
  assert.doesNotMatch(JSON.stringify(held),/private/);
});

test('B1/B6: a single distinct usable address selects the first field only on reliable contacts', () => {
  for(const [fields,index] of [[[],-1],[['a@example.com'],0],[['a@example.com','A@example.com'],0],
    [['a@example.com','b@example.com'],-1],[['a@example.com; b@example.com'],-1],[['a@-bad.com'],-1],
    [['b@-bad.com, a@example.com'],0],[['bad','a@example.com'],1]]) {
    assert.equal(D.onlyRecipient(fields,''),index);
    for(const warning of ['loading','failed','old','in doubt'])assert.equal(D.onlyRecipient(fields,warning),-1);
  }
  assert.deepEqual([...D.splitEmails('bad; a@-bad.com; Pat@example.com')],['Pat@example.com']);
});
