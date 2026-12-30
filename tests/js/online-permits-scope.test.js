"use strict";
// 6.95 (maintainer, December 17, 2026): every Online Permits queue lists BLD
// permits only, and never a permit the Building Code view lists. Its chips
// count the same records its lists show. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

const ONLINE = ['issue', 'intake', 'needinfo', 'intakeother'];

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
  ProcessId: '1', StepId: '2', Balance: '0', FeeItems: '1', FeeNew: '0', Holds: '0', OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1', NoReview: 'Y', NoReviewReason: 'no_tasks'});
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
const HOME = {intake: 1, needinfo: 2, intakeother: 3, issue: 4};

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
// sign is offered there (a letter there all the same: the next test); both are
// offered at an open Intake.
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
  assert.deepEqual(Object.keys(HOME).map(shown), [id(1), '', '', id(4)]);
});

// TRIAL-17-P: the issuance answer is read before the task list and may already
// have made a letter's record. A letter with an open Zoning Review is in
// Sign/Letter whichever answers name it, in whatever order they arrive.
test('a Zoning letter with an open review is in Sign/Letter once, whichever answers name it and in any order', () => {
  const letter = 'ZONZL-2099-00802', other = 'ZONOTH-2099-00803';
  const task = (extra) => attrs(Object.assign({RecordID: letter, ProcessId: '1', StepId: '1', Task: 'Zoning Review', Status: 'In Review',
    Active: 'Y', Complete: 'N', StatusDate: '2099-03-16T00:00:00', AssignedDate: '2099-03-15T00:00:00', AssignedTo: 'Pat Example'}, extra || {}));
  const answers = D => ({
    tasks: rows => D.parseTasksXml(REPORT('DashboardWorkflowTasks', 'Tasks', rows || [task()])),
    intake: () => D.parseIntakeXml(REPORT('DashboardOnlineIntake', 'Intake', [intakeRow(letter, 'In Process', '')])),
    issuance: rows => D.parseIssuanceXml(REPORT('DashboardPermitIssuance', 'Issuance', rows || [issuanceRow(letter)]))});
  function views(D) {
    D.STATE.permits = Array.from(D.combineReports().permits.values());
    assert.ok(D.STATE.permits.filter(p => p.record_id === letter).length <= 1, 'one record');
    return Array.from(D.REVIEW_TYPES).filter(t => D.STATE.permits.some(p => p.record_id === letter && D.permitInReviewType(p, t.id))).map(t => t.id).join(' ');
  }
  const fresh = () => { const {D} = pageWith(null); D.REPORT_SOURCES.intake.snapshot = D.REPORT_SOURCES.issuance.snapshot = null; return D; };
  const orders = [['tasks'], ['tasks', 'intake'], ['intake', 'tasks'], ['tasks', 'issuance'], ['issuance', 'tasks'],
    ['tasks', 'intake', 'issuance'], ['tasks', 'issuance', 'intake'], ['intake', 'tasks', 'issuance'],
    ['intake', 'issuance', 'tasks'], ['issuance', 'tasks', 'intake'], ['issuance', 'intake', 'tasks']];
  for (const order of orders) {
    const D = fresh(), make = answers(D);
    order.forEach((source, i) => {
      D.REPORT_SOURCES[source].snapshot = make[source]();
      assert.equal(views(D), /tasks|issuance/.test(order.slice(0, i + 1).join()) ? 'sign' : '', order.slice(0, i + 1).join(', then '));
    });
    const p = D.STATE.permits.find(x => x.record_id === letter);
    assert.deepEqual([p.zon_status, D.taskAssignment(p, 'zon').name, p.intake_raw, p.wf_tasks.length], ['In Review', 'Pat Example', '2099-03-15T00:00:00', 1]);
  }
  // Two open reviews: one record, the newer status, as without the issuance answer.
  const D = fresh(), make = answers(D), two = [task(), task({ProcessId: '2', Status: 'Additional Info Required', StatusDate: '2099-03-17T00:00:00'})];
  D.REPORT_SOURCES.issuance.snapshot = make.issuance();
  for (const rows of [two, two.slice().reverse()]) {
    D.REPORT_SOURCES.tasks.snapshot = make.tasks(rows);
    assert.equal(views(D), 'sign');
    const p = D.STATE.permits.find(x => x.record_id === letter);
    assert.deepEqual([p.zon_status, p.wf_tasks.length], ['Additional Info Required', 2]);
  }
  // A finished review, or none on the list, leaves Sign/Letter as before; a later refresh brings it back.
  for (const rows of [[task({Active: 'N', Complete: 'Y'})], [task({Complete: 'Y'})], [task({Task: 'Plan Review'})], [task({RecordID: 'BLDRES-2099-00709'})]]) {
    D.REPORT_SOURCES.tasks.snapshot = make.tasks(rows);
    // At issuance it stays, on that card (D-106); on no list of open work it goes.
    assert.equal(views(D), 'sign', rows[0]);
    assert.equal(D.STATE.permits.find(x => x.record_id === letter).ready, true);
    const issuance = D.REPORT_SOURCES.issuance.snapshot;
    D.REPORT_SOURCES.issuance.snapshot = null;
    assert.equal(views(D), '', rows[0]);
    D.REPORT_SOURCES.issuance.snapshot = issuance;
    D.REPORT_SOURCES.tasks.snapshot = make.tasks();
    assert.equal(views(D), 'sign');
  }
  // A refresh of the task list that fails keeps its last answer, and so the letter.
  D.REPORT_SOURCES.tasks.error = new Error('synthetic');
  assert.equal(views(D), 'sign');
  D.REPORT_SOURCES.tasks.error = null;
  // The issuance task ends: the task list alone still lists it.
  D.REPORT_SOURCES.issuance.snapshot = make.issuance([issuanceRow('BLDRES-2099-00704')]);
  assert.equal(views(D), 'sign');
  // Only the prefixes in CONFIG.TASKS: another record is as before.
  D.REPORT_SOURCES.issuance.snapshot = make.issuance([issuanceRow(other), issuanceRow('BLDRES-2099-00704')]);
  D.REPORT_SOURCES.tasks.snapshot = make.tasks([task({RecordID: other}), task({RecordID: 'BLDRES-2099-00704'})]);
  views(D);
  for (const rid of [other, 'BLDRES-2099-00704']) {
    const p = D.STATE.permits.find(x => x.record_id === rid);
    // A Zoning record at issuance is in Sign/Letter for that alone (D-106).
    assert.deepEqual([p.has_zon, p.from_task_list], [rid === other, undefined], rid);
  }
  const online = D.STATE.permits.find(p => p.record_id === 'BLDRES-2099-00704');
  assert.deepEqual(['issue', 'zon', 'sign'].map(v => D.permitInReviewType(online, v)), [true, false, false]);
});

// ---------------------------------------------------------------------------
// TRIAL-43-P: permits at Permit Issuance with a review marked Not Required.
// Expected views are written by hand from the maintainer's answers (HISTORY):
//   D-32 both Not Required: At Permit Issuance, not in
//        Building Code or Zoning; D-33 only one review, Not Required: the same;
//   D-34 one Not Required, the other approved: the approved review's view only;
//   D-37 one Not Required, the other open: the open review's view only;
//   D-60 to D-65 (December 23, 2026): named at their cases below;
// and from the condition that no permit disappears from every view: until the
// issuance queues can list a D-32 or D-33 permit it stays where it was.
// ---------------------------------------------------------------------------
const NR = 'Not Required', QUEUES = 'issue';
// [name, Plan Review, Zoning Review (undefined: no such task; '': not started),
//  the issuance answer's no-review basis, views while the queues list it,
//  views while they cannot]
const AT_ISSUANCE = [
  ['D-32 both Not Required', NR, NR, 'not_required', QUEUES, 'plan zon'],
  ['D-32 both, in other case and spacing', ' not  required', 'NOT REQUIRED ', 'not_required', QUEUES, 'plan zon'],
  ['D-33 only Building Code', NR, undefined, 'not_required', QUEUES, 'plan'],
  ['D-33 only Zoning', undefined, NR, 'not_required', QUEUES, 'zon'],
  // The report server writes NULL for a review a permit does not have, as for
  // one not started. The issuance answer, which reads every task, tells them apart.
  ['D-33 only Zoning, from the report server', 'NULL', NR, 'not_required', QUEUES, 'plan'],
  ['D-34 Building Code approved', 'Approved', NR, '', 'plan', 'plan'],
  ['D-34 Zoning approved', NR, 'Approved', '', 'zon', 'zon'],
  ['D-37 Building Code assigned', 'Assigned for Review', NR, '', 'plan', 'plan'],
  ['D-37 Zoning assigned', NR, 'Assigned for Review', '', 'zon', 'zon'],
  ['D-37 Zoning waits on the applicant', NR, 'Additional Info Required', '', 'zon', 'zon'],
  ['D-37 Building Code revision received', 'Revision Received', NR, '', 'plan', 'plan'],
  ['D-37 Zoning not started', NR, '', '', 'zon', 'zon'],
  // Neither Not Required: as before.
  ['both approved', 'Approved', 'Approved', '', 'plan zon', 'plan zon'],
  ['one approved, one open', 'Approved', 'Assigned for Review', '', 'plan zon', 'plan zon'],
  ['only Building Code, approved', 'Approved', undefined, '', 'plan', 'plan'],
  ['only Zoning, open', undefined, 'Assigned for Review', '', 'zon', 'zon'],
  // D-60: Withdrawn or Closed goes to the queues only once the issuance answer
  // says no review is needed. ISSUANCE_SQL says that only for no review tasks
  // or all Not Required (tests/test_issuance_population.py), so it stays.
  ['D-60 Not Required and Withdrawn', NR, 'Withdrawn', '', 'plan zon', 'plan zon'],
  ['D-60 Closed and Not Required', 'Closed', NR, '', 'plan zon', 'plan zon'],
  ['D-61 Zoning has a status not recognized', NR, 'On Hold', '', 'zon', 'zon'],
  ['D-61 Building Code has a status not recognized', 'In Review', NR, '', 'plan', 'plan'],
  ['D-62 both Not Required, but the issuance answer reports a review', NR, NR, '', 'plan zon', 'plan zon'],
  ['D-63 neither review started, none exists', '', '', 'no_tasks', QUEUES, 'plan zon'],
  ['D-63 the same from the report server', 'NULL', 'NULL', 'no_tasks', QUEUES, 'plan zon'],
  ['D-63 one review not started, none exists', undefined, '', 'no_tasks', QUEUES, 'zon'],
  ['neither review started, and both exist', '', '', '', 'plan zon', 'plan zon'],
];
function atIssuance(id, plan, zon, more) {
  const row = Object.assign({RECORD_ID: id, Intake_STATUS_DATE: '2099-03-16T00:00:00', ACTIVE_WORKFLOW: 'Permit Issuance'}, more || {});
  if (plan !== undefined) row.PlanReview_STATUS = plan;
  if (zon !== undefined) row.ZoningReview_STATUS = zon;
  return attrs(row);
}
const issuanceOf = (id, basis, more) => attrs(Object.assign({RecordID: id, RecordGroup: 'Permitting', RecordType: 'Building', Active: 'Y', Complete: 'N',
  Task: 'Permit Issuance', ProcessId: '1', StepId: '2', Balance: '0', FeeItems: '1', FeeNew: '0', Holds: '0', OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1'},
  basis ? {NoReview: 'Y', NoReviewReason: basis} : {}, more || {}));
const LIVE = (over) => Object.assign({ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live'}, over || {});
const OLD = new Date(Date.now() - 48 * 3600 * 1000);
const NOT_LISTED = 'not listed';
// Every state the issuance answer (and the main report) can be in. queues:
// whether the Online Permits queues can list the permit then.
const STATES = [
  ['the issuance answer lists it', {}, true],
  ['the issuance answer is being refreshed', {issuance: LIVE({loading: true})}, true],
  ['the issuance refresh failed, its copy kept', {issuance: LIVE({ok: false, stale: true, message: 'Synthetic outage'})}, true],
  ['the issuance copy is old', {issuance: LIVE({at: OLD})}, true],
  ['issuance is loading for the first time', {issuance: {ok: false, loading: true, requested: true, at: null}, rows: null}, false],
  ['issuance failed and has no copy', {issuance: {ok: false, loading: false, requested: true, at: null, message: 'Synthetic outage'}, rows: null}, false],
  ['issuance was not requested', {issuance: {ok: false, loading: false, requested: false, at: null}, rows: null}, false],
  ['a current issuance answer does not list it', {rows: NOT_LISTED}, false],
  ['the main report is old: the queues are unverified', {main: LIVE({at: OLD})}, false],
  ['the main refresh failed: the queues are unverified', {main: LIVE({ok: false, stale: true, message: 'Synthetic outage'})}, false],
];
// The page after these reports, through the real readers and the merge.
function issuancePage(mainRows, issuanceRows, reports, tasks) {
  const D = domain();
  const show = (main, issuance, metas, list) => {
    D.REPORT_SOURCES.main.snapshot = main === null ? null : D.parseReportXml(REPORT('Permit_Active_Workflow', 'Tablix1', main));
    D.REPORT_SOURCES.issuance.snapshot = issuance === null ? null : D.parseIssuanceXml(REPORT('DashboardPermitIssuance', 'Issuance', issuance));
    D.REPORT_SOURCES.tasks.snapshot = list ? D.parseTasksXml(REPORT('DashboardWorkflowTasks', 'Tasks', list)) : null;
    D.STATE.reports = Object.assign({main: LIVE(), issuance: LIVE()}, metas || {});
    D.STATE.onlineBlocked = D.onlineScopeBlocked(D.STATE.reports, new Date());
    D.STATE.permits = Array.from(D.combineReports().permits.values());
  };
  show(mainRows, issuanceRows, reports, tasks);
  const viewsOf = id => {
    const p = D.STATE.permits.find(x => x.record_id === id);
    return p ? D.REVIEW_TYPES.map(v => v.id).filter(v => D.permitInReviewType(p, v)).sort().join(' ') : '';
  };
  return {D, show, viewsOf, permit: id => D.STATE.permits.find(x => x.record_id === id)};
}
const sorted = views => views.split(' ').sort().join(' ');

test('TRIAL-43: at Permit Issuance, each Not Required case is in the views the maintainer chose, whatever the issuance answer is doing', () => {
  const ids = AT_ISSUANCE.map((c, i) => 'BLDRES-2099-' + String(8100 + i).padStart(5, '0'));
  const main = AT_ISSUANCE.map((c, i) => atIssuance(ids[i], c[1], c[2]));
  for (const [state, how, listed] of STATES) {
    const rows = how.rows === null ? null : how.rows === NOT_LISTED ? [] : AT_ISSUANCE.map((c, i) => issuanceOf(ids[i], c[3]));
    const {D, viewsOf, permit} = issuancePage(main, rows, how);
    AT_ISSUANCE.forEach((c, i) => {
      const where = c[0] + ' while ' + state;
      assert.equal(viewsOf(ids[i]), sorted(listed ? c[4] : c[5]), where);
      // The row's own attributes (what the list, cards and search filter on) agree.
      const html = D.renderRecordPlaceholder(permit(ids[i]));
      for (const track of ['plan', 'zon'])
        assert.equal(html.includes('data-has' + track + '="1"'), viewsOf(ids[i]).split(' ').includes(track), track + ' row: ' + where);
    });
    // Chips count what the lists show.
    for (const q of ['issue']) {
      const n = AT_ISSUANCE.filter(c => (listed ? c[4] : c[5]).split(' ').includes(q)).length;
      if (n) assert.equal(D.queueChipCount(D.reviewTypeDef(q), 'issue', D.STATE.reports), String(n), q + ' chip while ' + state);
    }
  }
});

test('TRIAL-43: a permit only the issuance answer lists, and one the main report does not yet show at issuance, stay in the queues', () => {
  const {viewsOf} = issuancePage([atIssuance('BLDRES-2099-08202', NR, NR, {ACTIVE_WORKFLOW: 'Plan Review'}),
    atIssuance('BLDRES-2099-08203', '', NR, {ACTIVE_WORKFLOW: 'Plan Review'})],
    ['BLDRES-2099-08201', 'BLDRES-2099-08202', 'BLDRES-2099-08203'].map(id => issuanceOf(id, 'not_required')));
  assert.equal(viewsOf('BLDRES-2099-08201'), QUEUES);
  assert.equal(viewsOf('BLDRES-2099-08202'), QUEUES);
  assert.equal(viewsOf('BLDRES-2099-08203'), 'plan');   // in line for review, not at issuance: as before
});

test('TRIAL-43: D-64 a sign stays in Sign/Letter, D-65 a BLDCRZ or BLDRRZ permit stays in Zoning', () => {
  // [record, Plan Review, Zoning Review, no-review basis, views in every order]
  const cases = [
    ['ZONSGN-2099-08301', undefined, NR, 'not_required', 'sign'],
    ['ZONSGN-2099-08302', '', '', 'no_tasks', 'sign'],
    // Building Code never lists these, so its review cannot take the permit.
    ...['BLDCRZ', 'BLDRRZ'].flatMap((pre, k) => ['Assigned for Review', 'Approved', 'On Hold', ''].map((status, n) =>
      [pre + '-2099-0831' + (4 * k + n), status, NR, '', 'zon'])),
    // The main report is behind an answer that says none is needed.
    ['BLDCRZ-2099-08321', 'Approved', NR, 'not_required', 'zon'],
    ['BLDRRZ-2099-08322', 'Assigned for Review', NR, 'not_required', 'zon']];
  const main = cases.map(c => atIssuance(c[0], c[1], c[2])), iss = cases.map(c => issuanceOf(c[0], c[3]));
  const page = issuancePage([], []);
  for (const [state, how] of STATES) {
    page.show(main, how.rows === null ? null : how.rows === NOT_LISTED ? [] : iss, how);
    cases.forEach(c => assert.equal(page.viewsOf(c[0]), c[4], c.join() + ' while ' + state));
  }
  // D-33 still holds for one with only a Zoning Review.
  page.show([atIssuance('BLDCRZ-2099-08303', undefined, NR)], [issuanceOf('BLDCRZ-2099-08303', 'not_required')]);
  assert.equal(page.viewsOf('BLDCRZ-2099-08303'), QUEUES);
  // One open on the live list, which Building Code would not show, does not empty Zoning.
  for (const basis of ['', 'not_required']) {
    page.show([atIssuance('BLDCRZ-2099-08303', NR, NR)], [issuanceOf('BLDCRZ-2099-08303', basis)], {},
      [attrs({RecordID: 'BLDCRZ-2099-08303', ProcessId: '1', StepId: '1', Task: 'Plan Review', Status: 'In Review', Active: 'Y', Complete: 'N'})]);
    assert.equal(page.viewsOf('BLDCRZ-2099-08303'), 'zon');
  }
  // A Zoning task open on the live list outranks D-33.
  page.show([atIssuance('BLDCRZ-2099-08303', undefined, NR)], [issuanceOf('BLDCRZ-2099-08303', 'not_required')], {},
    [attrs({RecordID: 'BLDCRZ-2099-08303', ProcessId: '1', StepId: '1', Task: 'Zoning Review', Status: 'In Review', Active: 'Y', Complete: 'N'})]);
  assert.equal(page.viewsOf('BLDCRZ-2099-08303'), 'zon');
});

test('TRIAL-43: D-60 to D-63 in both report orders, with a failed and an old issuance answer: never in no view', () => {
  const failed = {ok: false, loading: false, requested: true, at: null, message: 'Synthetic outage'}, loading = {ok: false, loading: true, requested: true, at: null};
  const kept = LIVE({ok: false, stale: true, message: 'Synthetic outage'}), old = LIVE({at: OLD}), id = 'BLDRES-2099-08650';
  // [case, Plan Review, Zoning Review, basis, views while issuance is missing, views once it lists the permit]
  for (const [name, plan, zon, basis, without, listed] of [
    ['D-60', NR, 'Withdrawn', '', 'plan zon', 'plan zon'], ['D-61', NR, 'On Hold', '', 'zon', 'zon'],
    ['D-62', NR, NR, '', 'plan zon', 'plan zon'], ['D-63', '', '', 'no_tasks', 'plan zon', QUEUES]]) {
    const main = [atIssuance(id, plan, zon)], iss = [issuanceOf(id, basis)], page = issuancePage([], []);
    const step = (what, m, i, metas, views, tasks) => { page.show(m, i, metas, tasks); assert.equal(page.viewsOf(id), sorted(views), name + ': ' + what); };
    step('main first', main, null, {issuance: loading}, without);
    step('then issuance', main, iss, {}, listed);
    step('issuance first: only the main report can vouch for the queues', null, iss, {main: loading}, '');
    step('then main', main, iss, {}, listed);
    step('issuance failed', main, null, {issuance: failed}, without);
    step('its refresh failed', main, iss, {issuance: kept}, listed);
    step('its copy is old', main, iss, {issuance: old}, listed);
    step('the main refresh failed', main, iss, {main: kept}, without);
    step('issued, main behind', main, [], {}, without);
  }
  // A live open task outranks D-63.
  const page = issuancePage([atIssuance(id, '', '')], [issuanceOf(id, 'no_tasks')], {},
    [attrs({RecordID: id, ProcessId: '1', StepId: '1', Task: 'Plan Review', Active: 'Y', Complete: 'N'})]);
  assert.equal(page.viewsOf(id), 'plan zon');
});

test('TRIAL-43: a review the live task list still has open is never taken as Not Required or absent', () => {
  const task = (id, name, status) => attrs({RecordID: id, ProcessId: '1', StepId: '1', Task: name, Status: status, Active: 'Y', Complete: 'N',
    StatusDate: '2099-03-16T00:00:00'});
  const [a, b, c, d, e, f] = [1, 2, 3, 4, 5, 6].map(n => 'BLDRES-2099-0840' + n);
  const main = [atIssuance(a, 'Approved', NR), atIssuance(b, '', NR)].concat([c, d, e, f].map(id => atIssuance(id, NR, NR)));
  const live = [task(a, 'Zoning Review', 'In Review'), task(b, 'Plan Review', ''), task(c, 'Zoning Review', 'In Review'),
    task(d, 'Plan Review', 'Assigned for Review'), task(e, 'Plan Review', 'In Review'),
    task(e, 'Zoning Review', 'In Review').replace('StepId="1"', 'StepId="2"'), task(f, 'Zoning Review', NR)];
  // The main report is older than a reopened review, whatever the issuance answer says.
  for (const basis of ['not_required', '']) {
    const page = issuancePage(main, [a, b, c, d, e, f].map(id => issuanceOf(id, id === a ? '' : basis)), {}, live);
    assert.equal(page.viewsOf(a), 'plan zon', 'approved, and reopened');
    assert.equal(page.viewsOf(b), 'plan', 'D-37: not started is open');
    assert.equal(page.viewsOf(c), 'zon', 'D-37: Zoning is open');
    assert.equal(page.viewsOf(d), 'plan', 'D-37: Building Code is open');
    assert.equal(page.viewsOf(e), 'plan zon', 'both are open');
    assert.equal(page.viewsOf(f), basis ? QUEUES : 'plan zon', 'an open task that says Not Required is no open review');
    // The open task leaves the live list again: back to D-32.
    page.show(main, [a, b, c, d, e, f].map(id => issuanceOf(id, id === a ? '' : 'not_required')), {}, null);
    for (const id of [c, d, e, f]) assert.equal(page.viewsOf(id), QUEUES, 'the live task has gone');
    assert.equal(page.viewsOf(a), 'plan');
  }
});

test('TRIAL-43: Ready To Issue keeps every safety check on a permit that moves there', () => {
  const blocked = [['Balance', '25', 'Balance Due'], ['Holds', '1', 'Needs Verification'], ['FeeNew', '1', 'Needs Verification'],
    ['OtherOpenCount', '1', 'Needs Verification'], ['Balance', '', 'Needs Verification'], ['Balance', '0', 'Ready To Issue']];
  const ids = blocked.map((x, i) => 'BLDRES-2099-0850' + i);
  const main = ids.map(id => atIssuance(id, NR, NR));
  const rows = ids.map((id, i) => issuanceOf(id, 'not_required', {[blocked[i][0]]: blocked[i][1]}));
  let page = issuancePage(main, rows);
  ids.forEach((id, i) => {
    assert.equal(page.viewsOf(id), QUEUES);
    assert.equal(page.D.reviewTasks(page.permit(id), 'iss')[0].sub, blocked[i][2], blocked[i].join());
  });
  // An answer that is not current never says ready, though the permit stays listed.
  page = issuancePage(main, rows, {issuance: LIVE({ok: false, stale: true, message: 'Synthetic outage'})});
  ids.forEach(id => {
    assert.equal(page.viewsOf(id), QUEUES);
    assert.equal(page.D.reviewTasks(page.permit(id), 'iss')[0].sub, 'Needs Verification');
  });
});

// The limit the coordinator accepted (V's finding): a kept issuance copy still
// says no review is needed after a newer main report shows one not started.
// Trusting the blank then would move permits at every failed refresh.
test('TRIAL-43: a review reopened as not started stays in the queues, never ready, until issuance refreshes', () => {
  const id = 'BLDRES-2099-08602', iss = [issuanceOf(id, 'not_required')], blank = [atIssuance(id, '', NR)];
  const kept = {issuance: LIVE({ok: false, stale: true, message: 'Synthetic outage'})};
  const page = issuancePage([atIssuance(id, NR, NR)], iss);
  assert.equal(page.viewsOf(id), QUEUES);
  page.show(blank, iss, kept, null);                        // Assignments unavailable too
  assert.equal(page.viewsOf(id), QUEUES);
  assert.equal(page.D.reviewTasks(page.permit(id), 'iss')[0].sub, 'Needs Verification');
  page.show(blank, iss, kept, [attrs({RecordID: id, ProcessId: '1', StepId: '1', Task: 'Plan Review', Active: 'Y', Complete: 'N'})]);
  assert.equal(page.viewsOf(id), 'plan');                   // the live task list knows
  page.show(blank, [issuanceOf(id, '', {OtherOpenCount: '1', BuildingCount: '0', ProfCount: '1'})], {}, null);
  assert.equal(page.viewsOf(id), 'plan');                   // so does a current issuance answer
});

// Event orders: after each event, where the D-32 permit is. It is never in a
// review view and a queue at once, and in none only while the main report has
// not arrived (the queues then say they are unverified).
test('TRIAL-43: whichever report is late, fails or comes back, the permit has one home', () => {
  const id = 'BLDRES-2099-08601', main = [atIssuance(id, NR, NR)], iss = [issuanceOf(id, 'not_required')];
  const loading = {ok: false, loading: true, requested: true, at: null}, failed = {ok: false, loading: false, requested: true, at: null, message: 'Synthetic outage'};
  const kept = LIVE({ok: false, stale: true, message: 'Synthetic outage'}), HOMES = 'plan zon';
  const orders = {
    'issuance is late': [[main, null, {issuance: loading}, HOMES], [main, iss, {}, QUEUES]],
    'main is late': [[null, iss, {main: loading}, ''], [main, iss, {}, QUEUES]],
    'issuance fails, then a retry works': [[main, null, {issuance: failed}, HOMES], [main, null, {issuance: loading}, HOMES], [main, iss, {}, QUEUES]],
    'main fails, then a retry works': [[null, iss, {main: failed}, ''], [main, iss, {}, QUEUES]],
    'an issuance refresh fails': [[main, iss, {}, QUEUES], [main, iss, {issuance: LIVE({loading: true})}, QUEUES], [main, iss, {issuance: kept}, QUEUES], [main, iss, {}, QUEUES]],
    'a main refresh fails': [[main, iss, {}, QUEUES], [main, iss, {main: LIVE({loading: true})}, QUEUES], [main, iss, {main: kept}, HOMES], [main, iss, {}, QUEUES]],
    'it is issued before the main report shows it': [[main, iss, {}, QUEUES], [main, [], {}, HOMES], [[], [], {}, '']],
    'a review becomes required again': [[main, iss, {}, QUEUES], [[atIssuance(id, 'Assigned for Review', NR)], [issuanceOf(id, '', {OtherOpenCount: '1', BuildingCount: '0', ProfCount: '1'})], {}, 'plan'],
      [[atIssuance(id, 'Approved', NR)], [issuanceOf(id, '')], {}, 'plan'], [main, iss, {}, QUEUES]],
  };
  for (const [name, steps] of Object.entries(orders)) {
    const page = issuancePage([], []);
    steps.forEach(([m, i, metas, views], n) => {
      page.show(m, i, metas);
      assert.equal(page.viewsOf(id), sorted(views), name + ', step ' + (n + 1));
    });
  }
});

test('TRIAL-43: only the view changes: the reviews, Full Details and search text of the permit stay', () => {
  const id = 'BLDRES-2099-08701', other = 'BLDRES-2099-08702';
  const {D, permit} = issuancePage([atIssuance(id, NR, NR), atIssuance(other, 'Approved', NR)], [issuanceOf(id, 'not_required'), issuanceOf(other, '')]);
  for (const x of [id, other]) assert.deepEqual(['plan', 'zon'].map(t => D.reviewTasks(permit(x), t).length), [1, 1]);
  assert.match(D.drawerHtml(permit(other), 'plan'), /Zoning Review[\s\S]*Not Required/);
  assert.match(D.drawerHtml(permit(id), 'issue'), /every Plan Review and Zoning Review task on this permit is Not Required/);
});

// TRIAL-103: Issued Permits' list takes Zoning records too, and is read before
// the task list. The letter stays in Sign/Letter while its Zoning Review is
// open, whichever lists of records also name it, and beside their own views.
test('a Zoning letter that is also an issued permit stays in Sign/Letter while its review is open, in any order', () => {
  const letter = 'ZONZL-2099-00802', other = 'ZONOTH-2099-00803', key = {AccelaID1: '99ZLT', AccelaID2: '00000', AccelaID3: '00802'};
  const task = extra => attrs(Object.assign({RecordID: letter, ProcessId: '1', StepId: '1', Task: 'Zoning Review', Status: 'In Review',
    Active: 'Y', Complete: 'N', StatusDate: '2099-03-16T00:00:00'}, key, extra));
  const make = D => ({
    issued: id => D.parseIssuedXml(REPORT('DashboardIssuedPermits', 'Issued', [attrs(Object.assign({RecordID: id, RecordGroup: 'Permitting', RecordType: 'Zoning',
      Status: 'Issued', IssuedDate: '2099-03-10T00:00:00', Balance: '0'}, key))])),
    issuance: id => D.parseIssuanceXml(REPORT('DashboardPermitIssuance', 'Issuance', [issuanceRow(id)])),
    intake: id => D.parseIntakeXml(REPORT('DashboardOnlineIntake', 'Intake', [intakeRow(id, 'In Process', '')])),
    tasks: (id, extra) => D.parseTasksXml(REPORT('DashboardWorkflowTasks', 'Tasks', [task(Object.assign({RecordID: id}, extra))]))});
  const page = () => { const {D} = pageWith(null); D.REPORT_SOURCES.intake.snapshot = D.REPORT_SOURCES.issuance.snapshot = null; return D; };
  const views = (D, id) => { D.STATE.permits = Array.from(D.combineReports().permits.values());
    assert.ok(D.STATE.permits.filter(p => p.record_id === id).length <= 1, 'one record');
    return Array.from(D.REVIEW_TYPES).filter(t => D.STATE.permits.some(p => p.record_id === id && D.permitInReviewType(p, t.id))).map(t => t.id); };
  for (const order of [['issued', 'tasks'], ['tasks', 'issued'], ['issued', 'issuance', 'tasks'], ['tasks', 'issuance', 'issued'], ['issuance', 'tasks', 'issued'],
    ['intake', 'issued', 'tasks'], ['issued', 'tasks', 'intake'], ['issued', 'intake', 'issuance', 'tasks'], ['tasks', 'intake', 'issuance', 'issued']]) {
    const D = page(), sources = make(D);
    order.forEach((source, i) => {
      const so = order.slice(0, i + 1);
      D.REPORT_SOURCES[source].snapshot = sources[source](letter);
      const got = views(D, letter), say = so.join(', then ');
      assert.equal(got.includes('sign'), /tasks|issuance/.test(so.join()), say);
      assert.equal(got.includes('issued'), so.includes('issued'), say + ': its own list');
      // Only Issued Permits' own queues beside those two.
      assert.deepEqual(got.filter(v => v !== 'sign' && D.reviewTypeDef(v).track !== 'isd'), [], say);
    });
    const p = D.STATE.permits.find(x => x.record_id === letter);
    assert.deepEqual([p.zon_status, p.isd_item.status, p.wf_tasks.length], ['In Review', 'Issued', 1], order.join());
  }
  // Finished, not active, another review, or another kind of record: as before.
  for (const [id, extra] of [[letter, {Active: 'N', Complete: 'Y'}], [letter, {Active: 'N'}], [letter, {Task: 'Plan Review'}], [other, {}]]) {
    const D = page(), sources = make(D);
    D.REPORT_SOURCES.issued.snapshot = sources.issued(id); const before = views(D, id);
    D.REPORT_SOURCES.tasks.snapshot = sources.tasks(id, extra);
    assert.deepEqual(views(D, id), before, id + ' ' + JSON.stringify(extra)); assert.ok(!before.includes('sign'));
  }
});
