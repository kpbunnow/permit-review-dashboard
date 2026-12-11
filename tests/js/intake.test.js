"use strict";
// 6.50 (trial): the Online intake queue. BLD records left at an open Intake
// task, as a queue in the Ready To Issue tab; two groups (New submissions,
// Additional information); contacts on the row. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const XML = fs.readFileSync(path.join(__dirname, '../fixtures/intake_report.xml'), 'utf8');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 9);
  return D;
}
function merged(D) {
  const permits = new Map(), rows = D.parseIntakeXml(XML);
  const result = D.mergeIntakeRows(permits, rows);
  D.STATE.permits = Array.from(permits.values());
  return {permits, rows, result};
}
const task = (D, p) => Array.from(D.reviewTasks(p, 'itk'))[0];

test('parses the queue and keeps only BLD records', () => {
  const D = domain(), {permits, rows, result} = merged(D);
  assert.equal(rows.length, 5);
  assert.equal(rows.scopeSkipped, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {rows: 5, skipped: 1});
  assert.equal(permits.has('ZON-2099-00206'), false);
  assert.throws(() => D.parseIntakeXml(XML.replace('FiledDate="2026-12-07T10:15:00" ', '')), /unexpected layout/);
  assert.throws(() => D.parseIntakeXml('<Report xmlns="Other" Name="Other"/>'), /not the dashboard's online intake queue/);
});

test('the queue sits in the Ready To Issue tab, loads only its own source, and is a record view', () => {
  const D = domain();
  const v = D.reviewTypeDef('intake');
  assert.equal(v.queueOf, 'issue');
  assert.equal(v.loadOnOpen, true);
  assert.equal(D.REVIEW_TRACKS[v.track].kind, 'record');
  assert.deepEqual(Array.from(D.reportsInSection('bcr', 'intake')), ['intake']);
  // Not loaded with the section: opening Building Code never queries intake.
  assert.equal(D.reportsInSection('bcr', 'plan').includes('intake'), false);
  // Its own row family: opening it never builds the issued rows, nor the reverse.
  assert.equal(D.viewFamily('intake'), 'record:itk');
  assert.equal(D.viewFamily('issued'), 'record:isd');
  assert.equal(D.viewFamily('issue'), 'review');
});

test('every record is an intake item, never a review, listed by its own selector', () => {
  const D = domain();
  D.REPORT_SOURCES.intake.snapshot = D.parseIntakeXml(XML);
  const data = D.combineReports();
  const p = data.permits.get('BLDRES-2099-00201');
  assert.equal(p.address, '100 EXAMPLE ST');
  assert.equal(D.recordListed(p), false);
  assert.deepEqual(Array.from(D.selectRecords('intake', [p]), r => r.record_id), ['BLDRES-2099-00201']);
  const t = task(D, p);
  assert.equal(t.rev, '');
  assert.equal(D.taskStaff(t), '');
});

test('two groups: Additional information by Intake status or record status, New submissions otherwise', () => {
  const D = domain(), {permits} = merged(D);
  const v = D.reviewTypeDef('intake');
  const group = id => v.categoryNames[task(D, permits.get(id)).cat];
  assert.equal(group('BLDRES-2099-00201'), 'New submissions');          // fresh online submittal
  assert.equal(group('BLDRES-2099-00202'), 'Additional information');   // Add'l Info Req'd
  assert.equal(group('BLDCOM-2099-00203'), 'Additional information');   // record status Additional Info Required
  assert.equal(group('BLDRES-2099-00204'), 'New submissions');          // moved on without closing Intake: still listed
  assert.equal(group('BLDRES-2099-00205'), 'Additional information');   // Application Incomplete
  // Spelling and spacing differences do not matter.
  assert.equal(D.intakeNeedsInfo("ADD'L  INFO REQ'D", ''), true);
  assert.equal(D.intakeNeedsInfo('', 'additional info required'), true);
  assert.equal(D.intakeNeedsInfo('', 'Online Submittal'), false);
});

test('rows say the record status when it is not Online Submittal, the balance and the Intake comment', () => {
  const D = domain(), {permits} = merged(D);
  const t = id => task(D, permits.get(id));
  assert.equal(t('BLDRES-2099-00201').comments, '');
  assert.equal(t('BLDRES-2099-00201').status, '');
  assert.equal(D.taskStatusText('itk', '', ''), 'New submission');
  assert.equal(t('BLDRES-2099-00202').comments, 'Record status Pending Payment; Balance due $125.50; Need site plan');
  assert.equal(t('BLDRES-2099-00204').comments, 'Record status Withdrawn');
  // Additional information from the record status shows that status (not repeated in the comment).
  assert.equal(t('BLDCOM-2099-00203').status, 'Additional Info Required');
  assert.equal(t('BLDCOM-2099-00203').comments, '');
});

test('ages are business days: from the date filed while nothing is set, else from the status date', () => {
  const D = domain(), {permits} = merged(D);
  const days = id => task(D, permits.get(id)).days;
  const p1 = permits.get('BLDRES-2099-00201');
  assert.equal(days('BLDRES-2099-00201'), D.daysBetween(p1.intake_date, D.STATE.today));
  assert.equal(days('BLDRES-2099-00202'), D.daysBetween(new Date(2026, 11, 2, 8), D.STATE.today));
  assert.equal(days('BLDCOM-2099-00203'), D.daysBetween(new Date(2026, 10, 30), D.STATE.today));
  assert.ok(days('BLDRES-2099-00204') > 1000);                        // the clean-up staff asked to see
});

test('contacts come with the row: applicant and professional, then the application contact', () => {
  const D = domain(), {permits} = merged(D);
  const p = permits.get('BLDRES-2099-00201');
  assert.deepEqual(Object.values(p.contacts).map(c => [c[0], c[2]]), [['Pat Example (Applicant)', 'pat@example.com']]);
  assert.equal(p.contact_labels.contacts, 'Applicant and professional');
  const q = permits.get('BLDRES-2099-00202');
  assert.deepEqual(Object.values(q.contacts).map(c => c[0]), ['Example Builders (Contractor)']);
  const r = permits.get('BLDCOM-2099-00203');
  assert.deepEqual(Object.values(r.designers).map(c => [c[0], c[2]]), [['Sam Example', 'sam@example.com']]);
  assert.deepEqual(Object.keys(permits.get('BLDRES-2099-00204').contacts), []);
});

test('Full details says what the source reported about the intake', () => {
  const D = domain(), {permits} = merged(D);
  const html = D.intakeDetailHtml(permits.get('BLDRES-2099-00202'));
  assert.match(html, /Intake status<\/dt><dd>Add&#39;l Info Req&#39;d|Intake status<\/dt><dd>Add'l Info Req'd/);
  assert.match(html, /Record status<\/dt><dd>Pending Payment/);
  assert.match(html, /Need site plan/);
  assert.match(D.intakeDetailHtml(permits.get('BLDRES-2099-00201')), /None set \(new submission\)/);
});
