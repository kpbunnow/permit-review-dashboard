"use strict";
// 6.34: one display name per person (33-staff-names.js). Accela writes the
// same person several ways: first name and initial only (the active workflow
// report), with or without a middle initial, or by nickname. Synthetic names
// only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  return load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}});
}
// Build records whose names the resolver sees exactly as listed: each name is
// a Site Plan task's assignee; `actors` adds an active workflow report
// actor with the live list's actor on the same task (same-task evidence).
function records(D, names, actors) {
  const permits = new Map();
  names.forEach((n, i) => {
    const p = D.makePermit('LNDUSE-2099-' + String(1000 + i));
    p.has_lu = true;
    p.lu_tasks = [{id: 't' + i, key: 't' + i, label: 'Planning Review', task: 'Planning Review', status: 'In Review', reviewer: n, actionBy: ''}];
    permits.set(p.record_id, p);
  });
  (actors || []).forEach(([partial, full], i) => {
    const p = D.makePermit('BLD-2099-' + String(5000 + i));
    Object.assign(p, {has_plan: true, plan_status: 'In Review', plan_reviewer: partial});
    p.wf_tasks = [{id: '1/' + i, task: 'Plan Review', active: true, complete: false, assignedTo: '', actionBy: full, status: 'In Review'}];
    permits.set(p.record_id, p);
  });
  D.combineStaffNames(permits);
  return permits;
}
const names = (D, list, actors) => { records(D, list, actors); return list.map(n => D.staffName(n)); };

test('an ambiguous assignee is never resolved from a different person who acted on the task', () => {
  for (const [list, assignee] of [['wf_tasks', 'assignedTo'], ['lu_tasks', 'reviewer'], ['iss_tasks', 'reviewer']]) {
    const D = domain();
    const p = D.makePermit('BLD-2099-7100'), q = D.makePermit('BLD-2099-7101');
    p[list] = [{task: 'Plan Review', active: true, complete: false, status: 'In Review', [assignee]: 'Alex', actionBy: 'Alex Beta'}];
    q[list] = [{task: 'Plan Review', active: true, complete: false, status: 'In Review', [assignee]: 'Alex Alpha', actionBy: ''}];
    const original = p[list][0];
    D.combineStaffNames(new Map([[p.record_id, p], [q.record_id, q]]));
    assert.equal(p[list][0][assignee], 'Alex', list + ': ambiguity stays visible');
    assert.equal(p[list][0].actionBy, 'Alex Beta', list + ': actor stays independent');
    assert.equal(original[assignee], 'Alex', 'source is untouched');
  }
});

test('an ambiguous actor is never resolved from the task assignee', () => {
  const D = domain();
  const p = D.makePermit('BLD-2099-7102'), q = D.makePermit('BLD-2099-7103');
  p.wf_tasks = [{task: 'Plan Review', active: true, complete: false, status: 'In Review', assignedTo: 'Alex Alpha', actionBy: 'Alex'}];
  q.wf_tasks = [{task: 'Plan Review', active: true, complete: false, status: 'In Review', assignedTo: 'Alex Beta', actionBy: ''}];
  D.combineStaffNames(new Map([[p.record_id, p], [q.record_id, q]]));
  assert.equal(p.wf_tasks[0].assignedTo, 'Alex Alpha');
  assert.equal(p.wf_tasks[0].actionBy, 'Alex');
});

test('6.34: a middle initial, letter case and a nickname do not make another person', () => {
  const D = domain();
  assert.deepEqual(names(D, ['Casey Q Example', 'Casey Example', 'Casey Example', 'CASEY EXAMPLE']),
    ['Casey Example', 'Casey Example', 'Casey Example', 'Casey Example']);
  assert.deepEqual(names(D, ['Katie Sample', 'Katherine Sample', 'Katherine Sample']),
    ['Katherine Sample', 'Katherine Sample', 'Katherine Sample']);       // the spelling used most often
  assert.deepEqual(names(D, ['Mike Testa', 'Michael Testa']), ['Michael Testa', 'Michael Testa']);   // a tie: the longer spelling
  assert.deepEqual(names(D, ['Steve Placer', 'Steven Placer', 'Steven Placer']), ['Steven Placer', 'Steven Placer', 'Steven Placer']);
});

test('6.34: different last names, different initials or unrelated first names stay apart', () => {
  const D = domain();
  assert.deepEqual(names(D, ['Cary One', 'Cary Two']), ['Cary One', 'Cary Two']);
  assert.deepEqual(names(D, ['Dana J Fixture', 'Dana K Fixture']), ['Dana J Fixture', 'Dana K Fixture']);
  // "Chris" fits both, but Christina and Christopher are never chained together.
  const got = names(D, ['Christina Mock', 'Christina Mock', 'Christopher Mock', 'Christopher Mock', 'Chris Mock']);
  assert.equal(got[0], 'Christina Mock');
  assert.equal(got[2], 'Christopher Mock');
});

test('6.34: a first name (and initial) alone is the one full name it fits', () => {
  const D = domain();
  assert.deepEqual(names(D, ['Jordan', 'Jordan Example']), ['Jordan Example', 'Jordan Example']);
  assert.deepEqual(names(D, ['Christina M', 'Christina M Example', 'Christina Q Other']),
    ['Christina M Example', 'Christina M Example', 'Christina Q Other']);
  assert.deepEqual(names(D, ['Sean']), ['Sean']);                         // nobody to resolve to
});

test('6.34: an ambiguous first name is settled by the same task, and everywhere when the evidence agrees', () => {
  const D = domain();
  const list = ['Katie J Alpha', 'Katie Beta', 'Katie'];
  // Three of three same-task actions say Katie Beta: "Katie" is Katie Beta everywhere.
  records(D, list, [['Katie', 'Katie Beta'], ['Katie', 'Katie Beta'], ['Katie', 'Katie Beta']]);
  assert.equal(D.staffName('Katie'), 'Katie Beta');
  // Split evidence: two people really share the name, so it stays as written...
  records(D, list, [['Katie', 'Katie Beta'], ['Katie', 'Katie J Alpha']]);
  assert.equal(D.staffName('Katie'), 'Katie');
  // ...except where the task itself says who it was.
  assert.equal(D.staffName('Katie', ['Katie J Alpha']), 'Katie J Alpha');
  assert.equal(D.staffName('Katie', ['Someone Else']), 'Katie');
});

test('6.34: CONFIG.STAFF_DISPLAY_NAMES chooses the name by any spelling', () => {
  const D = domain();
  D.CONFIG.STAFF_DISPLAY_NAMES = {'Katie Sample': 'Kate Sample'};
  assert.deepEqual(names(D, ['Katherine Sample', 'Katherine Sample', 'Katie Sample', 'Katie']),
    ['Kate Sample', 'Kate Sample', 'Kate Sample', 'Kate Sample']);
});

test('6.34: every name on the combined records is rewritten, the Staff column and the filter agree, and sources are not touched', () => {
  const D = domain();
  const live = {id: '1/1', task: 'Plan Review', active: true, complete: false, assignedTo: 'Pat Q Example', actionBy: 'Pat Example', status: 'In Review'};
  const p = Object.assign(D.makePermit('BLD-2099-7000'), {has_plan: true, plan_status: 'Approved', plan_reviewer: 'Pat', wf_tasks: [live]});
  const q = Object.assign(D.makePermit('BLD-2099-7001'), {has_plan: true, plan_status: 'In Review', plan_reviewer: 'Pat'});
  D.combineStaffNames(new Map([[p.record_id, p], [q.record_id, q]]));
  // One person, written three ways; a tie goes to the longer spelling.
  assert.equal(p.plan_reviewer, 'Pat Q Example');
  assert.equal(q.plan_reviewer, 'Pat Q Example');                       // the report's first name alone
  assert.equal(p.wf_tasks[0].actionBy, 'Pat Q Example');
  assert.equal(live.actionBy, 'Pat Example');                           // the parsed row is a copy, untouched
  const roster = D.buildReviewerRoster([p, q]).reviewers;
  assert.deepEqual(Array.from(roster), ['Pat Q Example']);
});
