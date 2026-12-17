"use strict";
// 6.95 (maintainer, December 17, 2026): every Online Permits queue lists BLD
// permits only, and never a permit the Building Code view lists. Its chips
// count the same records its lists show. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

const ONLINE = ['issue', 'noreview', 'intake', 'needinfo', 'intakeother'];

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 17);
  return D;
}

function issuancePermit(D, id, extra) {
  const p = D.makePermit(id);
  p.has_iss = true;
  p.iss_tasks = [{id: 'iss:1/1', key: 'Permit Issuance', task: 'Permit Issuance', label: 'Permit Issuance', status: '',
    active: true, activityKnown: true, complete: false, completionKnown: true, reviewer: '', dept: '',
    evidence: {}, reasons: [], comments: ''}];
  return Object.assign(p, extra || {});
}

test('every Online Permits queue lists BLD permits only', () => {
  const D = domain();
  ONLINE.forEach(id => assert.deepEqual(Array.from(D.reviewTypeDef(id).recordPrefixes), ['BLD'], id));
  const row = (id, flags) => ({getAttribute(name) {
    if (name === 'data-record-id') return id;
    return (flags || []).indexOf(name.replace(/^data-/, '')) >= 0 ? '1' : '0';
  }});
  const ready = D.reviewTypeDef('issue');
  assert.equal(D.reviewTypeFlagsMatch(row('BLDRES-2099-00001', ['hasiss']), ready), true);
  assert.equal(D.reviewTypeFlagsMatch(row('bldres-2099-00001', ['hasiss']), ready), true);
  assert.equal(D.reviewTypeFlagsMatch(row('ZON-2099-00001', ['hasiss']), ready), false);
  // Other views keep their own scope: Sign still lists ZON permits.
  assert.equal(D.reviewTypeDef('sign').recordPrefixes, undefined);
});

test('a permit the Building Code view lists never appears in Online Permits', () => {
  const D = domain();
  ONLINE.forEach(id => assert.ok(Array.from(D.reviewTypeDef(id).excludes).includes('hasplan'), id));
  // A BLD permit at issuance with a Building Code review: listed in
  // Building Code, not in Ready To Issue.
  const reviewed = issuancePermit(D, 'BLDRES-2099-00002');
  D.mergeRow(reviewed, {RECORD_ID: 'BLDRES-2099-00002', PlanReview_STATUS: 'Approved', ACTIVE_WORKFLOW: 'Permit Issuance'});
  const online = issuancePermit(D, 'BLDRES-2099-00003');
  const zon = issuancePermit(D, 'ZON-2099-00004');
  D.STATE.permits = [reviewed, online, zon];
  assert.equal(D.permitInReviewType(reviewed, 'plan'), true);
  assert.equal(D.permitInReviewType(reviewed, 'issue'), false);
  assert.equal(D.permitInReviewType(online, 'issue'), true);
  assert.equal(D.permitInReviewType(zon, 'issue'), false);
});

test('the queues wait for the main report before counting', () => {
  const D = domain();
  ONLINE.forEach(id => assert.equal(D.reviewTypeDef(id).countsNeed, 'main', id));
});

test('a queue chip counts what its list shows, without Building Code permits', () => {
  const D = domain();
  const fs = require('fs'), path = require('path');
  const permits = new Map();
  D.mergeIntakeRows(permits, D.parseIntakeXml(fs.readFileSync(path.join(__dirname, '../fixtures/intake_report.xml'), 'utf8')));
  const all = Array.from(permits.values());
  D.STATE.permits = all;
  const ok = {ok: true, at: new Date()};
  const reports = {intake: ok, main: ok, issuance: ok};
  ['intake', 'needinfo', 'intakeother'].forEach(id => {
    const k = D.reviewTypeDef(id);
    const listed = all.filter(p => D.permitInReviewType(p, id)).length;
    assert.equal(D.queueChipCount(k, 'issue', reports), String(listed), id);
  });
  // Give one intake record a Building Code review: it leaves its queue and the count.
  const p = all.find(x => D.permitInReviewType(x, 'intakeother') || D.permitInReviewType(x, 'intake'));
  const queue = D.permitInReviewType(p, 'intake') ? 'intake' : 'intakeother';
  const before = Number(D.queueChipCount(D.reviewTypeDef(queue), 'issue', reports));
  D.mergeRow(p, {RECORD_ID: p.record_id, PlanReview_STATUS: 'Assigned for Review'});
  assert.equal(D.permitInReviewType(p, queue), false);
  assert.equal(Number(D.queueChipCount(D.reviewTypeDef(queue), 'issue', reports)), before - 1);
  // Until the main report has loaded, the chip says it is waiting.
  assert.equal(D.queueChipCount(D.reviewTypeDef(queue), 'issue', {intake: ok, issuance: ok}), '\u2026');
});

// 6.96 (maintainer): nor a permit the Zoning or Sign/Letter view lists;
// a Historic permit still shows in Ready To Issue when it qualifies.
test('Zoning and Sign/Letter permits stay out; Historic permits qualify', () => {
  const D = domain();
  ONLINE.forEach(id => {
    const ex = Array.from(D.reviewTypeDef(id).excludes);
    assert.ok(ex.includes('haszon'), id);
    assert.ok(!ex.includes('hashist'), id);
  });
  const zoned = issuancePermit(D, 'BLDRES-2099-00005');
  D.mergeRow(zoned, {RECORD_ID: 'BLDRES-2099-00005', ZoningReview_STATUS: 'Approved', ACTIVE_WORKFLOW: 'Permit Issuance'});
  assert.equal(D.permitInReviewType(zoned, 'zon'), true);
  assert.equal(D.permitInReviewType(zoned, 'issue'), false);
  assert.equal(D.permitInReviewType(zoned, 'noreview'), false);

  const fs = require('fs'), path = require('path');
  const permits = new Map();
  D.mergeHistoricRows(permits, D.parseHistoricXml(fs.readFileSync(path.join(__dirname, '../fixtures/historic_report.xml'), 'utf8')));
  const hist = Array.from(permits.values()).find(p => /^BLD/i.test(p.record_id) && D.permitInReviewType(p, 'hist'));
  assert.ok(hist, 'the fixture has a BLD Historic permit');
  Object.assign(hist, {has_iss: true, iss_tasks: issuancePermit(D, hist.record_id).iss_tasks});
  assert.equal(D.permitInReviewType(hist, 'hist'), true);
  assert.equal(D.permitInReviewType(hist, 'issue'), true);
});
