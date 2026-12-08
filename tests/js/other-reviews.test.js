"use strict";
// Roadmap C2/C3 (5.73): the Other reviews view, built from the live task list.
// Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 8);
  return D;
}
function xml(rows) {
  return '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
    rows.map(r => '<Details ' + Object.entries(r).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />').join('') +
    '</Details_Collection></Tasks></Report>';
}
let step = 0;
const row = (task, extra) => Object.assign({RecordID: 'BLD-2026-0201', ProcessId: '3', StepId: String(++step), Task: task,
  Active: 'Y', Complete: 'N', Address: '2 EXAMPLE ST'}, extra || {});
function permitFrom(D, rows, permits) {
  permits = permits || new Map();
  D.mergeTaskRows(permits, D.parseTasksXml(xml(rows)));
  return permits.get('BLD-2026-0201');
}

test('other reviews leave out the tasks other views show, and anything not explicitly open', () => {
  const D = domain();
  const p = permitFrom(D, [row('Plan Review'), row('Zoning Review'), row('Permit Issuance'), row('Landmark Review'),
    row('Fire Review', {AssignedTo: 'Finn Fire', AssignedDept: 'Fire Prevention'}),
    row('Plumbing Review', {Active: 'N'}), row('Electrical Review', {Complete: 'Y'})]);
  assert.deepEqual(Array.from(p.oth_tasks, t => t.task), ['Fire Review']);
  assert.equal(p.has_oth, true);
  const t = Array.from(D.reviewTasks(p, 'oth'))[0];
  assert.equal(t.rev, 'Finn Fire');
  assert.equal(t.dept, 'Fire Prevention');
  assert.equal(t.taskType, 'Fire Review');
});

test('a permit only in the task list is added, with its address', () => {
  const D = domain();
  const p = permitFrom(D, [row('Traffic Engineering Review')]);
  assert.ok(p);
  assert.equal(p.address, '2 EXAMPLE ST');
  // ...and one the main report already has keeps its own facts.
  const permits = new Map([['BLD-2026-0201', Object.assign(D.makePermit('BLD-2026-0201'), {address: '9 REPORT ST'})]]);
  assert.equal(permitFrom(D, [row('Traffic Engineering Review')], permits).address, '9 REPORT ST');
});

test('categories come from shared status words; an unknown status is never guessed', () => {
  const D = domain();
  const cat = extra => Array.from(D.otherReviewCategory(Object.assign({status: '', reviewer: '', completionKnown: true}, extra)));
  assert.equal(cat({})[0], 'In Line For Initial Review');
  assert.equal(cat({reviewer: 'Someone'})[0], 'Needs Review');
  assert.equal(cat({status: 'Additional Info Required'})[0], 'Revisions Needed');
  assert.equal(cat({status: 'Something New'})[0], 'Other');
});

test('two open tasks with one name stay apart, each with a stable key', () => {
  const D = domain();
  const p = permitFrom(D, [row('Fire Review', {StepId: '4'}), row('Fire Review', {ProcessId: '8', StepId: '4'})]);
  assert.deepEqual(Array.from(p.oth_tasks, t => t.key).sort(), ['wf:3/4', 'wf:8/4']);
});

test('a permit only in the task list with nothing for Other reviews is not added', () => {
  const D = domain();
  const permits = new Map();
  D.mergeTaskRows(permits, D.parseTasksXml(xml([row('Plan Review', {RecordID: 'BLD-2026-0999'})])));
  assert.equal(permits.has('BLD-2026-0999'), false);
});

// Roadmap R3 (5.78): one lifecycle rule for the list, cards, filters, My work
// and workload.
test('R3: approved but explicitly unfinished is still work: needs advancing, ours, open everywhere', () => {
  const D = domain();
  const p = permitFrom(D, [row('Fire Review', {Status: 'Approved', AssignedTo: 'Finn Fire'})]);
  D.STATE.permits = [p];
  const t = Array.from(D.reviewTasks(p, 'oth'))[0];
  assert.equal(t.cat, 'Needs Review');
  assert.equal(t.sub, 'Approved, not yet advanced');
  assert.equal(D.trackTaskOpen('oth', t), true);
  const w = Array.from(D.workTasks(p)).filter(x => x.track === 'oth')[0];
  assert.equal(D.workOpen(w), true);
  assert.equal(D.workOwner(w), 'ours');
});

test('R3: completion not reported is listed for verification, and every consumer agrees it is open', () => {
  const D = domain();
  const r = row('Plumbing Review', {AssignedTo: 'Pip Plumber'});
  delete r.Complete;
  const p = permitFrom(D, [r]);
  D.STATE.permits = [p];
  const t = Array.from(D.reviewTasks(p, 'oth'))[0];
  assert.equal(t.sub, 'Completion not reported');
  assert.equal(t.completionKnown, false);
  assert.equal(D.trackTaskOpen('oth', t), true);           // the staff/type filter keeps it
  const w = Array.from(D.workTasks(p)).filter(x => x.track === 'oth')[0];
  assert.equal(D.workOpen(w), true);                        // My work and workload count it
});

test('R3: completed or inactive tasks are not listed; Site Plan keeps its stricter rule', () => {
  const D = domain();
  const p = permitFrom(D, [row('Fire Review', {Complete: 'Y'}), row('Traffic Review', {Active: 'N'}), row('Utility Review')]);
  assert.deepEqual(Array.from(p.oth_tasks, t => t.task), ['Utility Review']);
  assert.equal(D.trackTaskOpen('lu', {active: true, complete: null, completionKnown: false}), false);
});
