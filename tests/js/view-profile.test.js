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

test('the product registers its Historic work selector and the issued record views', () => {
  const D = load();
  assert.deepEqual(Object.keys(D.RECORD_SELECTORS), ['review', 'historic', 'noreview', 'issued', 'needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired', 'intake', 'needinfo', 'intakeother', 'co']);
  assert.deepEqual(Object.keys(D.REVIEW_TRACKS).filter(k => D.REVIEW_TRACKS[k].kind === 'record'), ['isd', 'itk', 'cof']);
  assert.deepEqual(Array.from(D.REVIEW_TYPES.filter(v => v.selector && v.selector !== 'review'), v => v.id), ['hist', 'noreview', 'intake', 'needinfo', 'intakeother', 'issued', 'needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired', 'co']);
  assert.deepEqual(Array.from(D.DETAIL_SECTIONS, s => s.id), ['noreview', 'issued', 'site_approvals', 'intake', 'certificate', 'inspections', 'today_inspections']);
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

test('two views sharing a track honor their own selectors rather than their union', () => {
  const D = setup();
  D.REPORT_SOURCES.lifecycle.snapshot.push({id: 'TEST-2026-9102', address: '2 Example St', issued: '', attempt: '1', result: 'Fail', inspector: 'Ivy Inspector'});
  D.RECORD_SELECTORS.unissued = list => list.filter(p => p.has_lct && D.recordLifecycle(p).state === 'unknown');
  D.SECTIONS.push({id: 'lcu', label: 'Unissued (test)'});
  D.REVIEW_TYPES.push({...D.REVIEW_TYPES.find(v => v.id === 'lct'), id: 'lcu', section: 'lcu', label: 'Unissued (test)', selector: 'unissued'});
  const records = Array.from(D.combineReports().permits.values());
  const a = records.find(p => p.record_id === 'TEST-2026-9101');
  const b = records.find(p => p.record_id === 'TEST-2026-9102');
  assert.ok(D.viewRecords(records).includes(a) && D.viewRecords(records).includes(b));
  assert.equal(D.permitInReviewType(a, 'lct'), true);
  assert.equal(D.permitInReviewType(a, 'lcu'), false);
  assert.equal(D.permitInReviewType(b, 'lct'), false);
  assert.equal(D.permitInReviewType(b, 'lcu'), true);
  assert.equal(D.permitInSection(a, 'lcu'), false);
  assert.equal(D.permitInSection(b, 'lct'), false);
});


test('aggregate selectors use the full snapshot and are evaluated once per render selection', () => {
  const D = setup();
  const records = Array.from(D.combineReports().permits.values());
  const target = records[records.length - 1];
  let calls = 0;
  D.RECORD_SELECTORS.lifecycle = list => { calls++; return list.slice(-1); };
  const selected = D.selectViewRecords(records, new Date(2026, 2, 5));
  assert.equal(calls, 1);
  D.STATE.records = records;
  D.STATE.viewSelections = selected.selections;
  D.STATE.viewSelectionUniverse = new Set(records);
  assert.equal(D.permitInReviewType(target, 'lct'), true);
  assert.equal(D.permitInReviewType(records[0], 'lct'), false);
  assert.equal(calls, 1); // cached membership, not an O(n) selector per row/filter
});
