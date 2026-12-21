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

// Every Online Permits queue against every kind of owner, through the real
// readers and the refresh path (combineReports). The expected column is the
// 6.95/6.96 rule: a permit the Building Code, Zoning or Sign/Letter view
// lists is worked there; a review that is Not Required puts it in no review
// view, so it stays; Historic never excludes.
const REPORT = (ns, collection, rows) => '<Report xmlns="' + ns + '" Name="' + ns + '" DashboardSource="database"><' + collection +
  '><Details_Collection>' + rows.join('') + '</Details_Collection></' + collection + '></Report>';
const attrs = o => '<Details ' + Object.entries(o).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />';
const intakeRow = (id, record, task) => attrs({RecordID: id, FiledDate: '2099-03-16T00:00:00', RecordStatus: record, RecordStatusDate: '2099-03-16T00:00:00',
  RecordGroup: 'Permitting', RecordType: 'Building', IntakeStatus: task, IntakeStatusDate: '2099-03-16T00:00:00'});
const issuanceRow = id => attrs({RecordID: id, RecordGroup: 'Permitting', RecordType: 'Building', Active: 'Y', Complete: 'N', Task: 'Permit Issuance',
  ProcessId: '1', StepId: '2', Balance: '0', FeeItems: '1', FeeNew: '0', Holds: '0', OtherOpenCount: '0', NoReview: 'Y', NoReviewReason: 'no_tasks'});
const mainRow = (id, plan, zoning) => attrs(Object.assign({RECORD_ID: id, Intake_STATUS_DATE: '2099-03-16T00:00:00', ACTIVE_WORKFLOW: 'Intake'},
  plan ? {PlanReview_STATUS: plan} : {}, zoning ? {ZoningReview_STATUS: zoning} : {}));

function pageWith(main) {
  const D = domain(), live = {ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live'};
  D.STATE.reports = {main: live, intake: live, issuance: live};
  D.STATE.onlineBlocked = false;
  const id = n => 'BLDRES-2099-0070' + n;
  D.REPORT_SOURCES.intake.snapshot = D.parseIntakeXml(REPORT('DashboardOnlineIntake', 'Intake', [
    intakeRow(id(1), 'Online Submittal', ''), intakeRow(id(2), 'Online Submittal', 'Application Incomplete'), intakeRow(id(3), 'In Process', '')]));
  D.REPORT_SOURCES.issuance.snapshot = D.parseIssuanceXml(REPORT('DashboardPermitIssuance', 'Issuance', [issuanceRow(id(4))]));
  const refresh = reviews => {
    D.REPORT_SOURCES.main.snapshot = D.parseReportXml(REPORT('Permit_Active_Workflow', 'Tablix1',
      reviews ? [1, 2, 3, 4].map(n => mainRow(id(n), reviews[0], reviews[1])) : []));
    D.STATE.permits = Array.from(D.combineReports().permits.values());
    return D.STATE.permits;
  };
  const shown = view => D.STATE.permits.filter(p => D.permitInReviewType(p, view)).map(p => p.record_id).sort().join();
  refresh(main);
  return {D, refresh, shown, id};
}
const HOME = {intake: 1, needinfo: 2, intakeother: 3, issue: 4, noreview: 4};

test('each queue leaves out a permit exactly while Building Code or Zoning lists it', () => {
  const owners = [
    ['no review', null, true, []],
    ['Building Code', ['In Review', ''], false, ['plan']],
    ['Zoning', ['', 'In Review'], false, ['zon']],
    ['both reviews', ['Approved', 'In Review'], false, ['plan', 'zon']],
    ['an approved Building Code review', ['Approved', 'Not Required'], false, ['plan']],
    ['reviews that are both Not Required', ['Not Required', 'Not Required'], true, []]];
  for (const [name, reviews, stays, views] of owners) {
    const {D, shown, id} = pageWith(reviews);
    for (const [queue, n] of Object.entries(HOME)) {
      assert.equal(shown(queue), stays ? id(n) : '', queue + ' with ' + name);
      assert.equal(D.queueChipCount(D.reviewTypeDef(queue), 'issue', D.STATE.reports), stays ? '1' : '0', queue + ' chip with ' + name);
    }
    for (const view of ['plan', 'zon']) assert.equal(shown(view), views.includes(view) ? [1, 2, 3, 4].map(id).join() : '', view + ' with ' + name);
    assert.equal(shown('sign'), '', name);        // a BLD permit is never a sign or letter
  }
});

test('a refresh that gives a permit a review moves it out of its queue, and one that ends the review brings it back', () => {
  const {refresh, shown, id} = pageWith(null);
  for (const [reviews, stays] of [[null, true], [['In Review', ''], false], [null, true], [['', 'In Review'], false], [['Not Required', 'Not Required'], true]]) {
    refresh(reviews);
    for (const [queue, n] of Object.entries(HOME)) assert.equal(shown(queue), stays ? id(n) : '', queue + ' ' + JSON.stringify(reviews));
  }
});

// A letter's workflow has no Permit Issuance step (CONFIG.TASKS), so only the
// sign is offered there; both are offered at an open Intake.
test('signs and Zoning letters stay in Sign/Letter, never in an Online Permits queue', () => {
  const {D, shown, id} = pageWith(null), sign = 'ZONSGN-2099-00801', letter = 'ZONZL-2099-00802';
  const add = (source, parse, ns, collection, rows) => { D.REPORT_SOURCES[source].snapshot = parse(REPORT(ns, collection, rows)); };
  add('main', D.parseReportXml, 'Permit_Active_Workflow', 'Tablix1', [mainRow(sign, '', 'In Review')]);
  add('tasks', D.parseTasksXml, 'DashboardWorkflowTasks', 'Tasks', [attrs({RecordID: letter, ProcessId: '1', StepId: '1', Task: 'Zoning Review',
    Status: 'In Review', Active: 'Y', Complete: 'N', StatusDate: '2099-03-16T00:00:00'})]);
  add('intake', D.parseIntakeXml, 'DashboardOnlineIntake', 'Intake', [intakeRow(id(1), 'Online Submittal', ''),
    intakeRow(sign, 'Online Submittal', ''), intakeRow(letter, 'In Process', '')]);
  add('issuance', D.parseIssuanceXml, 'DashboardPermitIssuance', 'Issuance', [issuanceRow(id(4)), issuanceRow(sign)]);
  D.STATE.permits = Array.from(D.combineReports().permits.values());
  assert.equal(shown('sign'), [sign, letter].sort().join());
  assert.deepEqual(Object.keys(HOME).map(shown), [id(1), '', '', id(4), id(4)]);
});
