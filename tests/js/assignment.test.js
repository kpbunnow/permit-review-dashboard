"use strict";
// Roadmap A3 (independent review 2026-12-07, finding 3): current assignment
// comes from the live task list; the report's action-by is the last actor,
// never the owner. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 8);
  return D;
}
function tasksXml(rows) {
  return '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
    rows.map(r => '<Details ' + Object.entries(r).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />').join('') +
    '</Details_Collection></Tasks></Report>';
}
function permit(D, extra) {
  return Object.assign(D.makePermit('BLD-2026-0001'), {has_plan: true, plan_status: 'Assigned for Review',
    plan_reviewer: 'Previous Actor'}, extra || {});
}
function withTasks(D, p, rows) {
  const permits = new Map([[p.record_id, p]]);
  D.mergeTaskRows(permits, D.parseTasksXml(tasksXml(rows)));
  D.STATE.permits = [p];
  return p;
}
const plan = (D, p) => D.reviewTasks(p, 'plan')[0];
const work = (D, p) => Array.from(D.workTasks(p)).filter(t => t.track === 'plan')[0];

test('after reassignment from A to B, open work belongs to B; A stays the last actor', () => {
  const D = domain();
  const p = withTasks(D, permit(D), [{RecordID: 'BLD-2026-0001', ProcessId: '7', StepId: '2', Task: 'Plan Review',
    Active: 'Y', Complete: 'N', AssignedTo: 'Current Owner', AssignedDate: '2026-12-01T09:00:00',
    AssignedDept: 'Example Section', ActionBy: 'Previous Actor'}]);
  const t = plan(D, p);
  assert.equal(t.rev, 'Current Owner');
  assert.equal(t.assignment, 'known');
  assert.equal(t.actionBy, 'Previous Actor');
  assert.equal(t.dept, 'Example Section');
  assert.equal(work(D, p).rev, 'Current Owner');
  const tasks = Array.from(D.workTasks(p));
  assert.match(D.workNext(p, tasks, 'Current Owner'), /^Your next action: review Building Code Review/);
  assert.doesNotMatch(D.workNext(p, tasks, 'Previous Actor'), /Your next action/);
  const row = D.renderOneRecord ? D.renderOneRecord(p) : '';
  if (row) assert.match(row, /Assigned to:<\/b> Current Owner/);
  const drawer = D.drawerHtml(p, 'plan');
  assert.match(drawer, /<dt>Assigned to<\/dt><dd>Current Owner/);
  assert.match(drawer, /Last action by<\/dt><dd>Previous Actor/);
});

test('unknown assignment stays unknown: shown as last action, never owned', () => {
  const D = domain();
  const p = permit(D); D.STATE.permits = [p];
  const t = plan(D, p);
  assert.equal(t.assignment, 'unknown');
  assert.equal(t.rev, 'Previous Actor');          // what the row shows, labelled "Last action by"
  assert.equal(work(D, p).rev, '');               // ...but nobody owns it in the work panel
  assert.equal(work(D, p).lastActor, 'Previous Actor');
  const tasks = Array.from(D.workTasks(p));
  const next = D.workNext(p, tasks, 'Previous Actor');
  assert.doesNotMatch(next, /Your next action/);
  assert.match(next, /You acted last on Building Code Review; its current assignment is not reported/);
  assert.match(D.workNext(p, tasks, 'Someone Else'), /Current assignment is not reported/);
  const drawer = D.drawerHtml(p, 'plan');
  assert.match(drawer, /Current assignment not reported/);
  assert.match(drawer, /Last action by<\/dt><dd>Previous Actor/);
});

test('a task the live list does not report as active keeps its last actor (completed history)', () => {
  const D = domain();
  const p = withTasks(D, permit(D, {plan_status: 'Approved', plan_reviewer: 'Decider'}),
    [{RecordID: 'BLD-2026-0001', ProcessId: '7', StepId: '9', Task: 'Zoning Review', Active: 'Y', AssignedTo: 'Zoner'}]);
  const t = plan(D, p);
  assert.equal(t.assignment, 'unknown');
  assert.equal(t.rev, 'Decider');
});

test('a reported task with nobody assigned is unassigned, not unknown', () => {
  const D = domain();
  const p = withTasks(D, permit(D), [{RecordID: 'BLD-2026-0001', ProcessId: '7', StepId: '2',
    Task: 'plan review', Active: 'Y', ActionBy: 'Previous Actor'}]);
  const t = plan(D, p);
  assert.equal(t.assignment, 'known');
  assert.equal(t.rev, '');
  assert.match(D.workNext(p, Array.from(D.workTasks(p)), 'Previous Actor'), /Review assignment needed/);
});

test('join duplicates collapse; two instances of the same task stay separate', () => {
  const D = domain();
  const row = {RecordID: 'BLD-2026-0001', ProcessId: '7', StepId: '2', Task: 'Plan Review', Active: 'Y', AssignedTo: 'A'};
  const p = withTasks(D, permit(D), [row, row, Object.assign({}, row, {StepId: '5', AssignedTo: 'B',
    AssignedDate: '2026-12-05T00:00:00'})]);
  assert.deepEqual(Array.from(p.wf_tasks, t => t.id), ['7/2', '7/5']);
  assert.equal(plan(D, p).rev, 'B');             // the most recently assigned instance
});

test('the task list parser refuses other XML and broken rows', () => {
  const D = domain();
  assert.throws(() => D.parseTasksXml('<Report xmlns="Permit_Active_Workflow"/>'), /not the dashboard's workflow task list/);
  assert.throws(() => D.parseTasksXml(tasksXml([{ProcessId: '1', StepId: '1', Task: 'Plan Review'}])), /no RecordID or Task/);
  assert.equal(D.parseTasksXml(tasksXml([])).length, 0);
  assert.equal(D.parseTasksXml(tasksXml([])).via, 'database');
});

test('the reviewer filter and Historic reviewers follow the shown person', () => {
  const D = domain();
  const p = withTasks(D, Object.assign(permit(D), {has_land: true, has_hist: true, land_status: 'Assigned for Review',
    land_reviewer: 'Old Historic Actor'}), [{RecordID: 'BLD-2026-0001', ProcessId: '3', StepId: '1',
    Task: 'Landmark Review', Active: 'Y', AssignedTo: 'Historic Owner'}]);
  assert.deepEqual(Array.from(D.histReviewersFor(p)), ['Historic Owner']);
});
