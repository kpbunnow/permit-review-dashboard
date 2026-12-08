"use strict";
// Foundation F6 (5.86): a TEST-ONLY record-oriented profile
// (tests/fixtures/lifecycle_profile.js) goes through the same selection,
// task, flag and details code as the review views. The browser scenario in
// tools/browser_smoke.cjs drives it through loading, filters, counts and the
// drawer. Synthetic data only; no product view is added.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');
const profile = fs.readFileSync(path.join(__dirname, '../fixtures/lifecycle_profile.js'), 'utf8');
const mainXml = fs.readFileSync(path.join(__dirname, '../fixtures/sample_report.xml'), 'utf8');
const lifecycleXml = '<Report xmlns="TestLifecycleRecords" Name="TestLifecycleRecords"><Details_Collection>' +
  '<Details RecordID="TEST-2026-9101" Address="1 Issued Way" Issued="2026-03-02T00:00:00" AttemptId="2" AttemptAt="2026-03-04T14:00:00" Result="Fail" Inspector="Ivy Inspector" />' +
  '<Details RecordID="TEST-2026-9101" Address="1 Issued Way" Issued="2026-03-02T00:00:00" AttemptId="1" AttemptAt="2026-03-04T09:00:00" Result="Pass" Inspector="Ivy Inspector" />' +
  '<Details RecordID="TEST-2026-9101" Address="1 Issued Way" Issued="2026-03-02T00:00:00" AttemptId="1" AttemptAt="2026-03-04T09:00:00" Result="Pass" Inspector="Ivy Inspector" />' +
  '</Details_Collection></Report>';

function setup() {
  const D = load({}, profile);
  D.STATE.reports = {};
  D.REPORT_SOURCES.main.snapshot = D.parseReportXml(mainXml);
  D.REPORT_SOURCES.lifecycle.snapshot = D.REPORT_SOURCES.lifecycle.parse(lifecycleXml, 'test');
  return D;
}

test('the product registers no record-kind track, extra selector or detail section', () => {
  const D = load();
  assert.deepEqual(Object.keys(D.RECORD_SELECTORS), ['review']);
  assert.equal(Object.values(D.REVIEW_TRACKS).some(t => t.kind === 'record'), false);
  assert.equal(D.REVIEW_TYPES.some(v => v.selector && v.selector !== 'review'), false);
  assert.equal(D.DETAIL_SECTIONS.length, 0);
});

test('a zero-review record reaches its own view through the shared selection and task code', () => {
  const D = setup();
  const data = D.combineReports();
  const records = Array.from(data.permits.values());
  const listed = D.viewRecords(records);
  const p = data.permits.get('TEST-2026-9101');
  assert.ok(listed.includes(p), 'listed through its view\'s selector');
  assert.equal(D.recordListed(p), false);           // not a review record
  assert.equal(D.permitInReviewType(p, 'lct'), true);
  for (const rt of ['plan', 'zon', 'sign', 'hist', 'lu', 'issue', 'oth']) assert.equal(D.permitInReviewType(p, rt), false, rt);
  assert.equal(D.permitInSection(p, 'lct'), true);
  assert.equal(D.permitInSection(p, 'bcr'), false);
  // Its items come from typed subjects: duplicates collapsed, 09:00 before 14:00.
  const items = Array.from(D.reviewTasks(p, 'lct'));
  assert.deepEqual(items.map(t => [t.status, t.cat]), [['Pass', 'Approved – Awaiting Other Review'], ['Fail', 'Needs Review']]);
  // Every review record is still listed exactly as before, and none is in the profile's view.
  for (const r of records.filter(r => r !== p)) {
    assert.ok(listed.includes(r), r.record_id);
    assert.equal(D.permitInReviewType(r, 'lct'), false, r.record_id);
  }
  // Full details composes the registered section without a review task.
  const html = D.drawerHtml(p, 'lct');
  assert.match(html, /data-section="lifecycle"/);
  assert.match(html, /2 attempt\(s\)/);
});

test('without its source the profile lists nothing and review lists are unchanged', () => {
  const D = setup();
  D.REPORT_SOURCES.lifecycle.snapshot = null;
  const records = Array.from(D.combineReports().permits.values());
  assert.equal(D.viewRecords(records).length, D.selectRecords('review', records).length);
  assert.equal(records.some(r => D.permitInReviewType(r, 'lct')), false);
});
