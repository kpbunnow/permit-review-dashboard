"use strict";
// Roadmap A3 (independent review 2026-12-07, finding 3): current assignment
// comes from the live task list; the report's action-by is the last actor,
// only an owner through the labelled approval exception (6.07). Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 8);
  const now = {at: new Date(), ok: true, source: 'server'};
  D.STATE.reports = {main: now, tasks: now};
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
  // 6.15: the line shows the name only; the label and department are in the hover text.
  if (row) assert.match(row, /title="Assigned To: Current Owner \(Example Section\)"><span class="visually-hidden">Assigned To: <\/span><span class="trk-name">Current Owner<\/span><\/span>/);
  const drawer = D.drawerHtml(p, 'plan');
  // FD1: the first line of the window, with the department (before: the reviews table's "Assigned To" column).
  assert.match(drawer, /<dt>Assigned To<\/dt><dd>Current Owner <span class="kv-dept">since 12\/01\/2026<\/span><span class="rd-sub">Last Action By Previous Actor<\/span><span class="rd-sub">Example Section<\/span><\/dd>/);
});

test('unknown assignment stays unknown: shown as last action, never owned', () => {
  const D = domain();
  const p = permit(D); D.STATE.permits = [p];
  const t = plan(D, p);
  assert.equal(t.assignment, 'unknown');
  assert.equal(t.rev, 'Previous Actor');          // what the row shows, labelled "Last Action By"
  assert.equal(work(D, p).rev, '');               // ...but nobody owns it in the work panel
  assert.equal(work(D, p).lastActor, 'Previous Actor');
  const tasks = Array.from(D.workTasks(p));
  const next = D.workNext(p, tasks, 'Previous Actor');
  assert.doesNotMatch(next, /Your next action/);
  assert.match(next, /You acted last on Building Code Review; its current assignment is not reported/);
  assert.match(D.workNext(p, tasks, 'Someone Else'), /Current assignment is not reported/);
  const drawer = D.drawerHtml(p, 'plan');
  assert.match(drawer, /<dt>Assigned To<\/dt><dd><span class="kv-none">Not Reported<\/span> <span class="kv-dept">\(last action by Previous Actor\)<\/span><\/dd>/);
});

test('an approved task without a live assignee uses its approval actor', () => {
  const D = domain();
  const p = withTasks(D, permit(D, {plan_status: 'Approved', plan_reviewer: 'Decider'}),
    [{RecordID: 'BLD-2026-0001', ProcessId: '7', StepId: '9', Task: 'Zoning Review', Active: 'Y', AssignedTo: 'Zoner'}]);
  const t = plan(D, p);
  assert.equal(t.assignment, 'approval');
  assert.equal(t.rev, 'Decider');
  // 6.32: the name alone; "(from approval)" is no longer shown (staff request).
  assert.match(D.drawerHtml(p, 'plan'), /<dt>Assigned To<\/dt><dd>Decider<\/dd>/);
  assert.doesNotMatch(D.reviewsTableHtml(p, 'plan'), /from approval/);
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

test('6.32: with nobody assigned, the Staff column and details name the last actor without making them the owner', () => {
  const D = domain();
  const p = withTasks(D, permit(D, {plan_status: 'Assigned For Initial Review', plan_reviewer: 'Report Actor'}),
    [{RecordID: 'BLD-2026-0001', ProcessId: '7', StepId: '2', Task: 'Plan Review', Active: 'Y',
      Status: 'Assigned For Initial Review', ActionBy: 'Last Actor', AssignedDate: '2026-12-07T00:00:00'}]);
  const t = plan(D, p);
  assert.equal(t.rev, '');                       // still unassigned for queues, filters and Metrics
  const row = D.renderOneRecord(p);
  assert.match(row, /<span class="trk-name">Last Actor<\/span>/);
  assert.match(row, /title="Last Action By: Last Actor \u2014 unassigned"/);
  assert.match(D.drawerHtml(p, 'plan'), /<dt>Assigned To<\/dt><dd>Last Actor<span class="rd-sub">Last action; unassigned since 12\/07\/2026<\/span>/);
  assert.equal(D.workPersonText(t, 'none'), 'Last Actor (last action)');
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

// Roadmap R10 (5.77): ordering uses the full assignment time, not the day.
const inst = (proc, step, who, at, extra) => Object.assign({RecordID: 'BLD-2026-0001', ProcessId: proc, StepId: step,
  Task: 'Plan Review', Active: 'Y', Complete: 'N', AssignedTo: who, AssignedDate: at}, extra || {});

test('R10: two same-day assignments: the 14:00 one is current, whatever the row order', () => {
  for (const order of [0, 1]) {
    const D = domain();
    const rows = [inst('7', '2', 'Morning Owner', '2026-12-07T09:00:00'), inst('8', '2', 'Afternoon Owner', '2026-12-07T14:00:00')];
    const p = withTasks(D, permit(D), order ? rows.reverse() : rows);
    assert.equal(plan(D, p).rev, 'Afternoon Owner');
    // The other active instance is kept, not dropped.
    assert.deepEqual(Array.from(plan(D, p).others, o => o.name), ['Morning Owner']);
    assert.match(D.drawerHtml(p), /<span class="rd-sub">Also active: Morning Owner since 12\/07\/2026<\/span>/);
  }
});

test('R10: a true tie is decided by status time, then the higher instance, in any row order', () => {
  for (const order of [0, 1]) {
    const D = domain();
    const rows = [inst('7', '2', 'Lower', '2026-12-07T09:00:00'), inst('9', '1', 'Higher', '2026-12-07T09:00:00')];
    const p = withTasks(D, permit(D), order ? rows.reverse() : rows);
    assert.equal(plan(D, p).rev, 'Higher');
  }
  for (const order of [0, 1]) {
    const D = domain();
    const rows = [inst('9', '1', 'Older status', '2026-12-07T09:00:00', {StatusDate: '2026-12-07T09:30:00'}),
      inst('7', '2', 'Newer status', '2026-12-07T09:00:00', {StatusDate: '2026-12-07T10:00:00'})];
    const p = withTasks(D, permit(D), order ? rows.reverse() : rows);
    assert.equal(plan(D, p).rev, 'Newer status');
  }
});

test('R10: a missing assignment time sorts after any known one', () => {
  const D = domain();
  const p = withTasks(D, permit(D), [inst('9', '9', 'No date', ''), inst('1', '1', 'Dated', '2026-11-01T08:00:00')]);
  assert.equal(plan(D, p).rev, 'Dated');
  assert.equal(D.compareInstanceIds === undefined, true);   // internal helper stays private
});


test('approval fallback is narrow, keeps explicit assignees and never borrows actors between instances', () => {
  const D = domain();
  for (const status of ['Assigned for Review', 'Revision Received', 'Denied', 'Not Approved', 'Complete', '']) {
    const p = permit(D, {plan_status: status});
    const a = D.taskAssignment(p, 'plan', 'plan');
    assert.equal(a.known, false, status);
  }
  for (const [status, actor, assigned, expected] of [
    ['Approved', 'Approval Actor', '', 'Approval Actor'],
    ['Approved with conditions', 'Approval Actor', '', 'Approval Actor'],
    ['Approved', '', '', ''],
    ['Approved', 'Approval Actor', 'Explicit Owner', 'Explicit Owner'],
    ['Revision Received', 'Approval Actor', '', '']
  ]) {
    const p = withTasks(D, permit(D, {plan_status: status}), [{RecordID: 'BLD-2026-0001', Task: 'Plan Review',
      ProcessId: '1', StepId: '2', Active: 'Y', Complete: 'N', Status: status, ActionBy: actor, AssignedTo: assigned}]);
    const a = D.taskAssignment(p, 'plan', 'plan');
    assert.equal(a.name, expected); assert.equal(a.basis, expected === actor && !!actor ? 'approval' : 'known');
  }
  const p = withTasks(D, permit(D, {plan_status: 'Approved', plan_reviewer: 'Unrelated Actor'}), [
    {RecordID: 'BLD-2026-0001', Task: 'Plan Review', Active: 'Y', Complete: 'N', Status: 'Assigned for Review', AssignedTo: ''}]);
  assert.equal(D.taskAssignment(p, 'plan', 'plan').name, '');
});

test('Site Plan approval actor is visible without changing explicit completion and readiness', () => {
  const D = domain(), permits = new Map();
  D.mergeLandUseRows(permits, [{RecordId: 'TEST-APPROVAL', Task: 'Fire Review', ParentTask: 'LM Agency Verification',
    TaskStatus: 'Approved', IsActive: 'Y', IsComplete: 'N', AssignedTo: '', ActionBy: 'Avery <Example>'}]);
  const p = permits.get('TEST-APPROVAL'), t = D.reviewTasks(p, 'lu')[0];
  assert.equal(t.rev, 'Avery <Example>'); assert.equal(t.assignment, 'approval');
  assert.equal(t.complete, false); assert.equal(D.landUseTaskOpen(t), true);
  assert.match(D.renderOneRecord(p), /Avery &lt;Example&gt;/);
  assert.match(D.reviewsTableHtml(p, 'lu'), /Avery &lt;Example&gt;/);
  assert.doesNotMatch(D.renderOneRecord(p) + D.reviewsTableHtml(p, 'lu'), /from approval/);
  assert.equal(Array.from(D.workTasks(p)).find(t => t.track === 'lu').rev, t.rev);
});


test('additional active review instances disclose their own approval fallback without borrowing the primary actor', () => {
  const D = domain(), p = withTasks(D, permit(D), [
    {RecordID:'BLD-2026-0001', Task:'Plan Review', ProcessId:'4', StepId:'1', Active:'Y', Complete:'N', AssignedTo:'Primary Owner', AssignedDate:'2026-12-08T12:00:00'},
    {RecordID:'BLD-2026-0001', Task:'Plan Review', ProcessId:'3', StepId:'1', Active:'Y', Complete:'N', Status:'Approved', ActionBy:'Additional Approver'},
    {RecordID:'BLD-2026-0001', Task:'Plan Review', ProcessId:'2', StepId:'1', Active:'Y', Complete:'N', Status:'Revision Received', ActionBy:'Prior Actor'}]);
  const t = plan(D,p);
  assert.equal(t.rev, 'Primary Owner'); assert.equal(t.others[0].name, 'Additional Approver');
  assert.equal(t.others[0].basis, 'approval'); assert.equal(t.others[1].name, '');
  for (const html of [D.reviewsTableHtml(p,'plan'), D.drawerHtml(p,'plan')]) {
    assert.match(html, /Also active: Additional Approver/);
    assert.doesNotMatch(html, /from approval/);
    assert.doesNotMatch(html, /Prior Actor/);
  }
});

test('6.33/6.34: the reviewer filter matches the name the Staff column shows, and a first-name-only assignee is the one full name it fits', () => {
  const D = domain();
  const shown = withTasks(D, Object.assign(D.makePermit('BLD-2026-0001'), {has_plan: true, plan_status: 'Assigned For Initial Review'}),
    [{RecordID: 'BLD-2026-0001', ProcessId: '7', StepId: '2', Task: 'Plan Review', Active: 'Y',
      Status: 'Assigned For Initial Review', ActionBy: 'Terry Example'}]);
  const assignedShort = Object.assign(D.makePermit('BLD-2026-0002'), {has_plan: true, plan_status: 'Approved'});
  D.mergeTaskRows(new Map([[assignedShort.record_id, assignedShort]]), D.parseTasksXml(tasksXml([{RecordID: 'BLD-2026-0002',
    ProcessId: '7', StepId: '2', Task: 'Plan Review', Active: 'Y', Status: 'Approved', AssignedTo: 'Terry', ActionBy: 'Someone Else'}])));
  const twin = (id, who) => { const p = Object.assign(D.makePermit(id), {has_plan: true, plan_status: 'In Review'});
    D.mergeTaskRows(new Map([[id, p]]), D.parseTasksXml(tasksXml([{RecordID: id, ProcessId: '7', StepId: '2', Task: 'Plan Review',
      Active: 'Y', Status: 'In Review', AssignedTo: who}]))); return p; };
  const all = [shown, assignedShort, twin('BLD-2026-0003', 'Will'), twin('BLD-2026-0004', 'Will One'), twin('BLD-2026-0005', 'Will Two')];
  D.combineStaffNames(new Map(all.map(p => [p.record_id, p])));
  assert.equal(plan(D, shown).rev, '');                               // still unassigned
  assert.equal(D.taskStaff(plan(D, shown)), 'Terry Example');
  assert.equal(plan(D, assignedShort).rev, 'Terry Example');           // the Staff column shows the full name too
  const roster = D.buildReviewerRoster(all).reviewers;
  assert.ok(roster.includes('Terry Example'));
  assert.ok(!roster.includes('Terry'), 'the first name alone is its only full name');
  assert.ok(roster.includes('Will') && roster.includes('Will One') && roster.includes('Will Two'), 'ambiguous first names stay');
  const f = {revs: ['Terry Example'], preset: 'all', taskGroups: [], view: D.reviewTypeDef('plan'), rt: 'plan'};
  assert.equal(D.filteredTasks(f, shown, D.reviewTasks(shown, 'plan')).length, 1);
  assert.equal(D.filteredTasks(f, assignedShort, D.reviewTasks(assignedShort, 'plan')).length, 1);
  assert.equal(D.staffName('Will'), 'Will');
  // My Review Queue still means assigned work, reached by either spelling.
  assert.equal(D.taskMatchesQueue(plan(D, shown), 'mine', 'Terry Example'), false);
  assert.equal(D.taskMatchesQueue(plan(D, assignedShort), 'mine', 'Terry'), false);   // Approved is not ours
});

// TRIAL-102-G: the assignment date of a Permit Issuance, Intake or Site Plan
// task was read and never shown.
const SINCE = {
  iss: (D, permits, o) => D.mergeIssuanceRows(permits, D.parseIssuanceXml(tasksXml([Object.assign({RecordGroup: 'Permitting', RecordType: 'Building',
    RecordID: 'BLD-2099-00001', ProcessId: '1', StepId: '9', Task: 'Permit Issuance', Active: 'Y', Complete: 'N', Status: '',
    IntakeDate: '2026-11-30T00:00:00'}, o)]).replace(/DashboardWorkflowTasks/g, 'DashboardPermitIssuance'))),
  itk: (D, permits, o) => D.mergeIntakeRows(permits, [Object.assign({RecordID: 'BLD-2099-00001', RecordStatus: 'Online Submittal', FiledDate: '2026-11-30T00:00:00'}, o)]),
  lu: (D, permits, o) => { const row = Object.assign({RecordId: 'BLD-2099-00001', Task: 'Fire Review', TaskStatus: '', IsActive: 'Y', IsComplete: 'N',
    RecordOpenDate: '2026-11-30T00:00:00'}, o, {DateAssigned: o.AssignedDate}); if (row.Complete) row.IsComplete = row.Complete; D.mergeLandUseRows(permits, [row]); }
};
const VIEW = {iss: 'issue', itk: 'intake', lu: 'lu'};
function assignedCell(track, o) {
  const D = domain(), permits = new Map();
  SINCE[track](D, permits, o);
  const p = permits.get('BLD-2099-00001');
  D.STATE.permits = [p];
  const t = Array.from(D.reviewTasks(p, track))[0], html = D.drawerHtml(p, VIEW[track]);
  return {t, clock: D.recordClock(p, VIEW[track]), cell: (/<dt>Assigned To<\/dt><dd>(.*?)<\/dd>/.exec(html) || [])[1],
    row: (/<td data-label="Assigned To">(.*?)<\/td>/.exec(D.reviewsTableHtml(p, 'plan')) || [])[1]};
}
for (const track of Object.keys(SINCE)) test('TRIAL-102-G: Full Details says since when the assignee has a task: ' + track, () => {
  const who = {AssignedTo: 'Pat Example', AssignedDate: '2026-12-04T09:30:00'};
  const since = 'Pat Example <span class="kv-dept">since 12/04/2026</span>';
  const with_ = assignedCell(track, who), without = assignedCell(track, {AssignedTo: 'Pat Example'});
  assert.equal(with_.cell, since);
  assert.equal(with_.row, since);
  // No date, no words.
  assert.equal(without.cell, 'Pat Example');
  assert.equal(assignedCell(track, {...who, AssignedDate: 'soon'}).cell, 'Pat Example');
  // It is the assignment's date, never the age's: no clock starts or changes,
  // not even here, where the task has no status date to count from.
  assert.equal(JSON.stringify(with_.clock), JSON.stringify(without.clock));
  assert.equal(with_.t.days, without.t.days);
  assert.equal(with_.clock.days, 6);
  // Nobody is named: a date on its own says nothing about an assignee.
  assert.doesNotMatch(JSON.stringify([assignedCell(track, {AssignedDate: who.AssignedDate}).cell]), /since/);
  assert.equal(assignedCell(track, {AssignedDate: who.AssignedDate, ActionBy: 'Sam Test'}).t.assignedDate, null);
});
// V, 7.54: the task above has no status, so its age never asked for a status
// date. These do, and have none: "since <date>" is said beside the name and
// changes nothing else, not the task's date, its age, its place or a word.
for (const [track, tasks] of Object.entries({iss: [{Status: 'Under Review'}, {Status: 'Hold'}],
  itk: [{IntakeStatus: 'Additional Info Required'}, {IntakeStatus: 'Under Review'}, {RecordStatus: 'Additional Info Required'}],
  lu: [{TaskStatus: 'In Review'}, {TaskStatus: 'Additional Info Required'}]}))
  test('TRIAL-109: an assignment date never stands in for a missing status date: ' + track, () => {
    for (const task of tasks) {
      const see = date => {
        const D = domain(), permits = new Map(); SINCE[track](D, permits, Object.assign({AssignedTo: 'Pat Example'}, task, date));
        const p = permits.get('BLD-2099-00001'), t = Object.assign({}, D.reviewTasks(p, track)[0]), assigned = t.assignedDate; D.STATE.permits = [p];
        t.assignedDate = null;
        return {assigned, date: t.date, all: JSON.stringify([t, D.recordClock(p, VIEW[track])]), html: D.drawerHtml(p, VIEW[track]).replaceAll(' <span class="kv-dept">since 12/04/2026</span>', '')};
      };
      const got = see({AssignedDate: '2026-12-04T09:30:00'}), none = see({}), where = JSON.stringify(task);
      assert.ok(got.assigned && !none.assigned, where);
      assert.ok(!got.date, where + ': the task has no status date');
      assert.equal(got.all, none.all, where);
      assert.equal(got.html, none.html, where);
      assert.doesNotMatch(got.html, /12\/04\/2026/, where);
    }
  });
test('TRIAL-102-G: a completed Site Plan task is no longer with its assignee, and two that disagree give no date', () => {
  const D = domain(), permits = new Map(), row = o => Object.assign({RecordId: 'LNDSPR-2099-00001', Task: 'Fire Review', TaskStatus: 'Approved',
    IsActive: 'N', IsComplete: 'Y', AssignedTo: 'Pat Example', DateAssigned: '2026-12-01T00:00:00', DateStatus: '2026-12-04T00:00:00'}, o);
  D.mergeLandUseRows(permits, [row({}), row({Task: 'Parks Review', TaskStatus: 'In Review'}), row({Task: 'Parks Review', TaskStatus: 'In Review', IsActive: 'Y', IsComplete: 'N'})]);
  const p = permits.get('LNDSPR-2099-00001');
  assert.equal(D.reviewTasks(p, 'lu').length, 2);
  assert.doesNotMatch(D.reviewsTableHtml(p, 'lu'), /since/);
});
