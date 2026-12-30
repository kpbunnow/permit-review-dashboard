"use strict";
// Maintainer decisions D-13 and D-29 (December 21, 2026): ages in Ready To
// At Permit Issuance shows, but nothing is coloured until limits are
// agreed; and Ready To Issue does not offer the Overdue queue, which could
// only ever be empty. Other views keep their limits. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

const TODAY = new Date(2099, 2, 18);     // a Wednesday
// Business days to that Wednesday, counted by hand (closed: 27 and 28
// November, 24, 25 and 31 December, 1 and 19 January), on both sides of every
// limit the review views use: 5/10, 30/45 and 60/120.
const AGES = [['2099-03-18', 0], ['2099-03-12', 4], ['2099-03-11', 5], ['2099-03-05', 9], ['2099-03-04', 10],
  ['2099-02-05', 29], ['2099-02-04', 30], ['2099-01-14', 44], ['2099-01-13', 45], ['2098-12-18', 59],
  ['2098-12-17', 60], ['2098-09-23', 119], ['2098-09-22', 120]];
const GROUPS = [['Ready To Issue', {}], ['Balance Due', {Balance: '75.50'}], ['Needs Verification', {Holds: '1'}]];
const BASE = {RecordGroup: 'Permitting', RecordType: 'Building', Active: 'Y', Complete: 'N', Task: 'Permit Issuance', ProcessId: '1', StepId: '2',
  Status: 'In Progress', Balance: '0', FeeItems: '1', FeeNew: '0', Holds: '0', OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1', NoReview: 'Y', NoReviewReason: 'no_tasks'};
const doc = (ns, collection, rows) => '<Report xmlns="' + ns + '" Name="' + ns + '" DashboardSource="database"><' + collection + '><Details_Collection>' +
  rows.map(r => '<Details ' + Object.entries(r).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />').join('') +
  '</Details_Collection></' + collection + '></Report>';

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'issue'};}}});
  D.STATE.today = new Date(TODAY);
  const live = {ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live'};
  D.STATE.reports = {issuance: live, main: live};
  D.STATE.onlineBlocked = false;
  return D;
}

test('D-13: every group at every age shows its days and no colour, in both issuance queues', () => {
  const D = domain(), rows = [], want = [];
  GROUPS.forEach(([decision, change], g) => AGES.forEach(([date, days], i) => {
    const id = 'BLDRES-2099-' + String(1000 + g * 100 + i);
    rows.push(Object.assign({RecordID: id, StatusDate: date + 'T00:00:00'}, BASE, change));
    want.push([id, decision, days]);
  }));
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(doc('DashboardPermitIssuance', 'Issuance', rows)));
  const all = Array.from(permits.values());
  for (const [id, decision, days] of want) {
    const p = permits.get(id), task = D.reviewTasks(p, 'iss')[0], where = decision + ' at ' + days;
    assert.equal(task.sub, decision, where);
    assert.equal(task.days, days, where);
    assert.equal(D.taskColour(task), 'green', where);                // My Work, the team table and Metrics read this
    assert.equal(D.taskMatchesQueue(task, 'overdue', ''), false, where);
    for (const view of ['issue']) {
      assert.equal(D.permitInReviewType(p, view, all), true, view + ' ' + where);
      const clock = D.recordClock(p, view), th = D.thresholdsFor(clock.cat, clock.sub, 'iss'), age = D.ageUrgency(clock.days, th);
      assert.deepEqual([clock.days, age.state, age.text], [days, 'ok', days + (days === 1 ? ' business day' : ' business days')], view + ' ' + where);
      assert.match(D.thresholdText(th), /^No time limit is set for Issuance tasks yet/, where);
    }
  }
});

test('D-13: the review views keep their colours, at Permit Issuance too', () => {
  const D = domain();
  const colours = (status, workflow) => AGES.map(([date, days], i) => {
    const row = {RECORD_ID: 'BLDRES-2099-' + (2000 + i), ACTIVE_WORKFLOW: workflow, Intake_STATUS_DATE: '2098-09-01T00:00:00'};
    ['PlanReview', 'ZoningReview'].forEach(c => { row[c + '_STATUS'] = status; row[c + '_STATUS_DATE'] = date + 'T00:00:00'; });
    const p = D.parseReportXml(doc('Permit_Active_Workflow', 'Tablix1', [row])).permits.values().next().value;
    const seen = ['plan', 'zon'].map(t => D.reviewTasks(p, t)[0]);
    seen.forEach(t => assert.equal(t.days, days, t.track + ' ' + date));
    assert.equal(D.taskColour(seen[0]), D.taskColour(seen[1]));
    return D.taskColour(seen[0]);
  });
  const byLimit = (warn, alert) => AGES.map(([, d]) => d >= alert ? 'red' : d >= warn ? 'yellow' : 'green');
  assert.deepEqual(colours('Revision Received', 'Plan Review'), byLimit(5, 10));
  assert.deepEqual(colours('Additional Info Required', 'Plan Review'), byLimit(30, 45));
  assert.deepEqual(colours('Approved', 'Permit Issuance'), byLimit(60, 120));
});

test('D-29: a saved Overdue opens Ready To Issue as All and keeps the other choices; other views keep it', () => {
  const D = domain();
  const saved = D.normalizeSavedFilters({rt: 'issue', preset: 'overdue', revs: ['Pat Example'], cats: ['Needs Review']});
  assert.equal(saved.preset, 'all');
  assert.deepEqual([Array.from(saved.revs), Array.from(saved.cats)], [['Pat Example'], ['Needs Review']]);
  for (const preset of ['mine', 'unassigned', 'applicant']) assert.equal(D.normalizeSavedFilters({rt: 'issue', preset}).preset, preset);
  // D-46 (December 22, 2026): the same in Issued Permits and Certificate of Occupancy.
  for (const rt of ['issued', 'co']) {
    assert.equal(D.normalizeSavedFilters({rt, preset: 'overdue'}).preset, 'all', rt);
    // 7.76: nor is anybody assigned there, or waiting for an applicant. Their Queue list no longer offers these.
    for (const preset of ['mine', 'unassigned', 'applicant']) assert.equal(D.normalizeSavedFilters({rt, preset}).preset, 'all', rt);
  }
  for (const rt of ['plan', 'zon', 'sign', 'hist']) assert.equal(D.normalizeSavedFilters({rt, preset: 'overdue'}).preset, 'overdue', rt);
});

test('D-46: a view that hides Overdue has nothing that could be overdue, whatever its stage or age', () => {
  const D = domain(), hiding = D.REVIEW_TYPES.filter(v => v.hideOverdue);
  assert.deepEqual(Array.from(hiding, v => v.id), ['issue', 'issued', 'co']);
  const stages = ['In Line For Initial Review', 'Needs Review', 'Revisions Needed', 'Approved \u2013 Awaiting Other Review',
    'Permit Ready To Issue', 'Other Status', ''];
  for (const v of hiding) for (const cat of stages) for (const sub of ['', 'Left At Intake', 'Ready To Issue', 'Under Review'])
    for (const days of [null, 0, 1, 1097, 9999]) {
      const task = {track: v.track, cat, sub, days}, where = [v.id, cat, sub, days].join(' / ');
      assert.ok(['green', 'unknown'].includes(D.taskColour(task)), where);
      assert.equal(D.taskMatchesQueue(task, 'overdue', ''), false, where);
    }
});
