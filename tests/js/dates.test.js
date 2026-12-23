// Day-counting across daylight-saving changes and times of day.
//
// This file pins the process time zone to US Central (City of Madison) so the
// DST cases run the same on every machine, including CI runners set to UTC.
// node --test runs each test file in its own process, so this cannot leak
// into other test files.
//
//   node --test tests/js/dates.test.js

"use strict";

process.env.TZ = "America/Chicago";

const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./harness");

const D = load();

test('issued age descriptions use calendar days while review descriptions retain business days', () => {
  const issued = D.ageUrgency(5, D.thresholdsFor('Needs Review', '', 'isd'));
  assert.equal(issued.state, 'ok', 'issued record age is not a review deadline');
  assert.match(issued.text, /5 days/);
  assert.doesNotMatch(issued.text, /business/);
  assert.equal(D.ageUrgency(900, D.thresholdsFor('Needs Review', '', 'isd')).state, 'ok');
  const review = D.ageUrgency(5, D.thresholdsFor('Needs Review', '', 'plan'));
  assert.match(review.text, /5 business days/);
});

// Local date (and optional hour) for readable cases.
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

test('completed inspections keep their time when sorting same-day results', () => {
  const p = D.makePermit('BLD-2099-7200');
  const row = (id, date) => ({RecordID: p.record_id, InspectionId: id, InspectionDate: date});
  const rows = [row('10', '2026-12-10T09:00:00'), row('5', '2026-12-10T16:00:00'), row('50', '2026-12-09T18:00:00')];
  for (const list of [rows, rows.slice().reverse()]) {
    assert.deepEqual(Array.from(D.inspectionRows(p, list), r => r.InspectionId), ['5', '10', '50']);
  }
});

test('inspection ordering honors offsets, DST repetition and deterministic missing-date ties', () => {
  const p = D.makePermit('BLD-2099-7201');
  const row = (id, date) => ({RecordID: p.record_id, InspectionId: id, InspectionDate: date});
  const rows = [row('10', '2026-11-01T01:30:00-05:00'), row('5', '2026-11-01T01:30:00-06:00'),
    row('30', ''), row('40', 'invalid'), row('45', '2026-02-31T09:00:00')];
  assert.deepEqual(Array.from(D.inspectionRows(p, rows), r => r.InspectionId), ['5', '10', '45', '40', '30']);
});

test("the pinned time zone really observes DST (guards this file's premise)", () => {
  // Spring forward: 2026-03-08 has 23 hours. Fall back: 2026-11-01 has 25.
  assert.equal((at(2026, 3, 9) - at(2026, 3, 8)) / 3600000, 23);
  assert.equal((at(2026, 11, 2) - at(2026, 11, 1)) / 3600000, 25);
});

test("calendar days are whole days across both DST changes", () => {
  assert.equal(D.calendarDaysBetween(at(2026, 3, 2), at(2026, 3, 9)), 7);    // spring forward
  assert.equal(D.calendarDaysBetween(at(2026, 10, 26), at(2026, 11, 2)), 7); // fall back
  assert.equal(D.calendarDaysBetween(at(2026, 3, 9), at(2026, 3, 2)), -7);
});

test("calendar-day mode (COUNT_BUSINESS_DAYS off) is exact across DST", () => {
  D.CONFIG.COUNT_BUSINESS_DAYS = false;
  try {
    assert.equal(D.daysBetween(at(2026, 3, 2), at(2026, 3, 9)), 7);          // was 6 with floor()
    assert.equal(D.daysBetween(at(2026, 10, 26), at(2026, 11, 2)), 7);
    assert.equal(D.daysBetween(at(2026, 3, 9), at(2026, 3, 2)), 0);          // future: never negative
  } finally {
    D.CONFIG.COUNT_BUSINESS_DAYS = true;
  }
});

test("business days across DST: Mon -> next Mon is 5", () => {
  assert.equal(D.daysBetween(at(2026, 3, 2), at(2026, 3, 9)), 5);
  assert.equal(D.daysBetween(at(2026, 10, 26), at(2026, 11, 2)), 5);
});

test("time of day never changes the count (a 3pm 'today' is the same day as midnight)", () => {
  const mon = at(2026, 3, 2);
  for (const h of [0, 1, 9, 11, 12, 13, 17, 23]) {
    assert.equal(D.daysBetween(mon, at(2026, 3, 3, h, 30)), 1, "Tue " + h + ":30");
    assert.equal(D.daysBetween(mon, at(2026, 3, 6, h, 30)), 4, "Fri " + h + ":30");
    assert.equal(D.daysBetween(mon, at(2026, 3, 9, h, 30)), 5, "next Mon " + h + ":30");
  }
  // Time of day on the permit's own date is ignored too.
  assert.equal(D.daysBetween(at(2026, 3, 2, 16, 45), at(2026, 3, 3, 8)), 1);
});

test("weekends contribute nothing, whatever the time of day", () => {
  assert.equal(D.daysBetween(at(2026, 3, 6), at(2026, 3, 7, 15)), 0);   // Fri -> Sat afternoon
  assert.equal(D.daysBetween(at(2026, 3, 6), at(2026, 3, 8, 23)), 0);   // Fri -> Sun night
  assert.equal(D.daysBetween(at(2026, 3, 6), at(2026, 3, 9, 13)), 1);   // Fri -> Mon afternoon
});

test("same day and future dates are 0", () => {
  assert.equal(D.daysBetween(at(2026, 3, 4, 9), at(2026, 3, 4, 17)), 0);
  assert.equal(D.daysBetween(at(2026, 3, 5), at(2026, 3, 4)), 0);
  assert.equal(D.daysBetween(null, at(2026, 3, 4)), null);
});

test("holidays still come off, including one on the final day", () => {
  // Thanksgiving 2026 is Thu Nov 26; Ho-Chunk Day Fri Nov 27 is also closed.
  assert.equal(D.daysBetween(at(2026, 11, 23), at(2026, 11, 26, 15)), 2);  // Tue, Wed (Thu closed)
  assert.equal(D.daysBetween(at(2026, 11, 23), at(2026, 11, 30, 15)), 3);  // Tue, Wed, Mon
});

test("workflow ranking preserves same-day times on either review track", () => {
  for (const prefix of ['PlanReview', 'ZoningReview']) {
    for (const reverse of [false, true]) {
      const rows = [
        { [prefix + '_STATUS']: 'Revision Received', [prefix + '_STATUS_DATE']: '2026-11-06T09:00:00' },
        { [prefix + '_STATUS']: 'Approved', [prefix + '_STATUS_DATE']: '2026-11-06T15:00:00' }
      ];
      if (reverse) rows.reverse();
      const p = D.makePermit('TEST-TIME');
      rows.forEach(row => D.mergeRow(p, row));
      const track = prefix === 'PlanReview' ? 'plan' : 'zon';
      assert.equal(p[track + '_status'], 'Approved');
      assert.equal(p[track + '_status_date'].getHours(), 0);
    }
  }
});

test("workflow time validates components and preserves DST wall clocks and offsets", () => {
  assert.equal(D.workflowTime('2026-03-08T03:00:00') - D.workflowTime('2026-03-08T01:00:00'), 7200000);
  assert.equal(D.workflowTime('2026-11-01T01:30:00-06:00') - D.workflowTime('2026-11-01T01:30:00-05:00'), 3600000);
  assert.equal(D.workflowTime('2026-01-01T01:00:00+01:00'), D.workflowTime('2026-01-01T00:00:00Z'));
  assert.ok(D.workflowTime('2026-01-02') > D.workflowTime('2026-01-01T23:59:59.9999999'));
  assert.equal(D.workflowTime('1/2/2026'), D.workflowTime('2026-01-02'));
  for (const bad of ['', 'bad', '2026-02-31T12:00:00', '2026-01-01T25:00:00', '2026-01-01T12:60:00', '2026-01-01T12:00:00+99:00']) assert.equal(D.workflowTime(bad), null);
});

test("freshness: badge and banner text (times in Central, like the header)", () => {
  const now = new Date(2026, 10, 22, 14, 0);
  const at = new Date(2026, 10, 22, 13, 30);
  const ok = D.reportFreshness("main", { ok: true, at, source: "server" }, now);
  assert.equal(ok.banner, "");
  // A4: "Updated", never "Current", plus what the server says about the source.
  assert.match(ok.short, /^Updated 1:30\sPM \u00b7 source age unknown$/);
  assert.match(ok.detail, /has not been verified/);
  const live = D.reportFreshness("main", { ok: true, at, source: "server", freshness: "live", via: "database" }, now);
  assert.match(live.short, /^Updated 1:30\sPM \u00b7 live data \u00b7 database$/);
  assert.match(live.detail, /read live from Accela/);
  const lu = D.reportFreshness("landuse", { ok: true, at, source: "server", freshness: "unknown" }, now);
  assert.doesNotMatch(lu.short + lu.detail, /live|Current/);
  const copy = D.reportFreshness("landuse", { ok: true, at, source: "server", freshness: "daily copy" }, now);
  assert.match(copy.short, /daily copy$/);
  assert.match(copy.detail, /time of that copy is not reported/);
  assert.match(ok.detail, /Used by the Building Code, Zoning and Sign\/Letter views\.$/);
  const down = D.reportFreshness("historic", { ok: false, message: "HTTP 404\n\nnot found" }, now);
  assert.equal(down.error, true);
  assert.match(down.banner, /^The Historic report could not be loaded \(HTTP 404\)\. Retry, or load a downloaded copy/);
  assert.match(down.detail, /Used by the Historic view\.$/);
  const stale = D.reportFreshness("historic", { ok: false, stale: true, at, message: "HTTP 500" }, now);
  assert.match(stale.banner, /could not be refreshed \(HTTP 500\)\. Showing the copy loaded 1:30\sPM; statuses may be out of date/);
  const file = D.reportFreshness("main", { ok: true, at, source: "file", filename: "main.xml" }, now);
  assert.match(file.banner, /downloaded copy of the Active workflow report \(main\.xml\)/);
  assert.match(file.detail, /does not say when the report was run/);
  assert.doesNotMatch(file.detail, /live/);
  const old = D.reportFreshness("main", { ok: true, at: new Date(2026, 10, 22, 8, 0), source: "server" }, now);
  assert.equal(old.short, "Loaded 6 hours ago");
  assert.match(old.banner, /last loaded 6 hours ago/);
});

test("recovery help names the report's sources and the right next step (A5)", () => {
  const denied = D.fetchRecoveryText(D.REPORT_SOURCES.landuse,
    "Site Plan could not be loaded from the database or from the report server.\n\nDatabase: This Windows account cannot read the Site Plan tables.");
  assert.match(denied, /^The Site Plan data could not be loaded\. The dashboard reads it straight from the database/);
  assert.match(denied, /ask the database administrator for read access/);
  const network = D.fetchRecoveryText(D.REPORT_SOURCES.main, "HTTP 0 could not reach the server");
  assert.match(network, /Check your city network or VPN/);
  assert.doesNotMatch(network, /read access/);
});

// 6.94: the problem report gives the computer's own time beside UTC.
test('problem report local time carries the Central offset, standard and daylight', () => {
  const d = load();
  assert.equal(d.problemLocalStamp(new Date('2026-12-17T15:02:09Z')), '2026-12-17 9:02:09 AM local (UTC-06:00)');
  assert.equal(d.problemLocalStamp(new Date('2026-07-01T17:00:00Z')), '2026-07-01 12:00:00 PM local (UTC-05:00)');
  assert.equal(d.problemClock(new Date('2026-12-17T06:05:00Z')), '12:05:00 AM');
});

test('issuance-only clock uses status, latest intake, then filed, never the due date', () => {
  const d = load();
  d.STATE.today = new Date(2026, 11, 8);
  const row = {RecordID:'BLD-2099-00001', Task:'Permit Issuance', Status:'In Progress',
    DueDate:'2026-12-08', Active:'Y', Complete:'N', Balance:'25'};
  for (const [status, intake, filed, label, age] of [
    ['2026-12-07', '2026-12-04', '2026-12-03', 'Since status', 1],
    ['', '2026-12-04', '2026-12-03', 'Since intake', 2],
    ['', 'invalid', '2026-12-03', 'Since filed', 3],
    ['', '', '', 'Since intake', null]
  ]) {
    const permits = new Map();
    d.mergeIssuanceRows(permits, [{...row, StatusDate:status, IntakeDate:intake, FiledDate:filed}]);
    const p = permits.get(row.RecordID);
    assert.equal(d.reviewTasks(p,'iss')[0].days, age);
    for (const view of ['issue','noreview']) {
      const clock = d.recordClock(p, view);
      assert.equal(clock.days, age);
      assert.equal(clock.label.startsWith(label), true, clock.label);
      // The hover text and Full details' start date, as in 7.53.
      const from = {'Since status': "the review's status date, 12/07/2026", 'Since filed': 'the date it was filed, 12/03/2026 (no review action recorded yet)',
        'Since intake': 'intake, ' + (age === null ? '' : '12/04/2026') + ' (no review action recorded yet)'}[label];
      assert.equal(clock.from, from);
    }
  }
});
