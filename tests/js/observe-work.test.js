"use strict";
// TRIAL-93-L: observeWork reads each record once for all sources, and not at
// all while no name is chosen and nothing is remembered. What it remembers and
// reports must stay what these hand-written cases say.
const test = require('node:test'), assert = require('node:assert/strict'), {load} = require('./harness');
const BASE = Date.now() - 60 * 60000;
const key = (record, task) => JSON.stringify([record, task || 'plan', task || 'plan']);

// A Building Code permit whose Plan Review is assigned to `who`.
function permit(D, id, who, status) {
  const p = D.makePermit(id); p.has_plan = true; p.plan_status = status || 'Assigned for Review';
  assign(D, p, who); return p;
}
function assign(D, p, who) {
  p.wf_tasks = [D.workflowTaskFromRow({RecordID: p.record_id, ProcessId: '1', StepId: '1', Task: 'Plan Review', Active: 'Y', Complete: 'N', AssignedTo: who})];
}
function sitePlan(D, id, who) {
  const permits = new Map();
  D.mergeLandUseRows(permits, [{RecordId: id, Task: 'Planning', TID4: '1', TID5: '1', IsActive: 'Y', IsComplete: 'N', TaskStatus: 'In Review', AssignedTo: who}]);
  return permits.get(id);
}
// One refresh, `minute` minutes in, with the named sources answered.
function refresh(D, minute, ids) {
  const at = new Date(BASE + minute * 60000); D.STATE.reports = {};
  ids.forEach(id => { D.STATE.reports[id] = {ok: true, source: 'server', at, schema: id === 'tasks' ? 2 : 1}; });
  D.observeWork();
}
const BOTH = ['main', 'tasks'], ALL = ['main', 'tasks', 'landuse'];
const kept = (D, source) => Object.values(D.WORK.sources[source].items).map(i => i.record).sort();
const texts = D => Array.from(D.WORK.events, e => e.record + ': ' + e.text);
// Counts walks of the record list.
function countWalks(D, list) {
  const seen = {n: 0}; const each = list.forEach;
  Object.defineProperty(list, 'forEach', {value: function (fn) { seen.n++; return each.call(this, fn); }});
  D.STATE.permits = list; return seen;
}

test('a chosen name keeps that person\'s tasks only, each under its own source', () => {
  const D = load(); D.WORK.person = 'Alex';
  D.STATE.permits = [permit(D, 'TEST-A', 'Alex'), permit(D, 'TEST-B', 'Sam'), sitePlan(D, 'LNDUSE-2099-1', 'Alex'), sitePlan(D, 'LNDUSE-2099-2', 'Sam')];
  refresh(D, 0, ALL);
  assert.deepEqual(kept(D, 'main'), ['TEST-A']);
  assert.deepEqual(kept(D, 'landuse'), ['LNDUSE-2099-1']);
  assert.deepEqual(texts(D), []);
});

test('several sources in one refresh each report their own changes', () => {
  const D = load(); D.WORK.person = 'Alex';
  const a = permit(D, 'TEST-A', 'Alex'); D.STATE.permits = [a, sitePlan(D, 'LNDUSE-2099-1', 'Alex')];
  refresh(D, 0, ALL);
  assign(D, a, 'Sam'); D.STATE.permits = [a, sitePlan(D, 'LNDUSE-2099-1', 'Pat')];
  refresh(D, 1, ALL);
  const got = texts(D).sort();
  assert.equal(got.length, 2, got.join(' | '));
  assert.match(got[0], /^LNDUSE-2099-1: No longer yours: Planning — Pat; In Review$/);
  assert.match(got[1], /^TEST-A: No longer yours: .* — Sam; /);
});

test('each refresh reads the records again', () => {
  const D = load(); D.WORK.person = 'Alex'; D.STATE.permits = [permit(D, 'TEST-A', 'Alex')];
  refresh(D, 0, BOTH);
  D.STATE.permits = [permit(D, 'TEST-A', 'Alex'), permit(D, 'TEST-B', 'Alex')];
  refresh(D, 1, BOTH);
  assert.deepEqual(kept(D, 'main'), ['TEST-A', 'TEST-B']);
  assert.equal(texts(D).length, 1); assert.match(texts(D)[0], /^TEST-B: Newly reported: /);
});

test('a refresh walks the records once however many sources it has, and not at all with nothing to follow', () => {
  const D = load(), list = [permit(D, 'TEST-A', 'Alex'), sitePlan(D, 'LNDUSE-2099-1', 'Alex')], walks = countWalks(D, list);
  refresh(D, 0, ALL);
  assert.equal(walks.n, 0, 'no name, nothing remembered');
  assert.deepEqual([kept(D, 'main'), kept(D, 'landuse')], [[], []]);
  // The watch list's index adds a walk of its own, whatever the sources.
  D.WORK.person = 'Alex'; refresh(D, 1, ['main']); const one = walks.n;
  walks.n = 0; refresh(D, 2, ALL);
  assert.ok(one > 0 && walks.n <= one, 'one source: ' + one + ' walks, three: ' + walks.n);
});

test('a name chosen after loading starts a quiet baseline, and the next refresh reports changes', () => {
  const D = load(), a = permit(D, 'TEST-A', 'Alex'); D.STATE.permits = [a];
  refresh(D, 0, BOTH);
  D.WORK.person = 'Alex'; D.observeWork();             // the name choice, on the same answers
  assert.deepEqual(kept(D, 'main'), ['TEST-A']); assert.deepEqual(texts(D), []);
  a.plan_status = 'Additional Info Required'; refresh(D, 1, BOTH);
  assert.equal(texts(D).length, 1); assert.match(texts(D)[0], /^TEST-A: Reported change: /);
});

// Before 6.29 the whole team's tasks were remembered, under no name.
function teamBaseline(D, contract) {
  D.WORK.sources.main = {at: new Date(BASE - 60000).toISOString(), person: '', items: {[key('TEST-A')]: {record: 'TEST-A', label: 'Building', summary: 'Alex', signature: 'old', first: '2026-11-01T00:00:00Z'}}};
  if (contract) D.WORK.sources.main.contract = D.workObservationContract('main', {schema: 1});
}
test('an old team baseline with no name chosen still says who holds the task now', () => {
  const D = load(); teamBaseline(D, true); D.STATE.permits = [permit(D, 'TEST-A', 'Sam')];
  refresh(D, 0, BOTH);
  assert.equal(texts(D).length, 1); assert.match(texts(D)[0], /^TEST-A: No longer yours: Building — Sam; /);
});
test('an old team baseline becomes a chosen person\'s without alerts and keeps first seen', () => {
  const D = load(); teamBaseline(D, true); D.WORK.person = 'Sam'; D.STATE.permits = [permit(D, 'TEST-A', 'Sam')];
  refresh(D, 0, BOTH);
  assert.deepEqual(texts(D), []);
  assert.equal(D.WORK.sources.main.items[key('TEST-A')].first, '2026-11-01T00:00:00Z');
});
test('the first refresh after an upgrade is a baseline without alerts, with or without a name', () => {
  for (const person of ['', 'Alex']) {
    const D = load(); teamBaseline(D, false); D.WORK.sources.main.person = person; D.WORK.person = person;
    D.STATE.permits = [permit(D, 'TEST-A', 'Alex')];
    refresh(D, 0, BOTH);
    assert.deepEqual(texts(D), [], person || 'no name');
    assert.match(D.WORK.observationNotice, /Observation format updated/);
    assert.deepEqual(kept(D, 'main'), person ? ['TEST-A'] : []);
    if (person) assert.equal(D.WORK.sources.main.items[key('TEST-A')].first, '2026-11-01T00:00:00Z');
  }
});

test('a watched record\'s handoff is followed though nobody chosen holds its task; an unwatched one is not', () => {
  const D = load(), permits = new Map(); D.WORK.person = 'Alex';
  D.mergeIssuanceRows(permits, ['TEST-W', 'TEST-U'].map(RecordID => ({RecordID, ProcessId: '1', StepId: '2', Task: 'Permit Issuance', Balance: '0', FeeNew: '0', Holds: '0', OtherOpenCount: '0'})));
  D.STATE.permits = Array.from(permits.values());
  D.WORK.personal['TEST-W'] = {watch: true, doing: false, followup: '', note: ''};
  D.WORK.personal['TEST-U'] = {watch: false, doing: false, followup: '', note: ''};
  const at = new Date(); D.STATE.reports = {issuance: {ok: true, source: 'server', freshness: 'live', at}, main: {ok: true, source: 'server', at}, historic: {ok: true, source: 'server', at}, tasks: {ok: true, source: 'server', schema: 2, at}};
  D.observeWork();
  assert.deepEqual(Object.keys(D.WORK.sources.issuance.items), [JSON.stringify(['TEST-W', 'handoff', 'Permit issuance'])]);
  D.WORK.person = ''; D.WORK.sources = Object.create(null); D.observeWork();
  assert.deepEqual(kept(D, 'issuance'), [], 'watching needs a name');
});

// Another window's saved copy is merged as it stands (workMergeHistory), so a
// damaged, empty entry can get here past the check at start.
test('an empty saved entry drops out alone and the refresh is still compared', () => {
  for (const damaged of ['TEST-A', 'TEST-GONE']) {
    const D = load(); D.WORK.person = 'Alex';
    const a = permit(D, 'TEST-A', 'Alex'), b = permit(D, 'TEST-B', 'Alex'); D.STATE.permits = [a, b];
    refresh(D, 0, BOTH);
    const saved = D.WORK.sources.main.items, k = Object.keys(saved).find(x => saved[x].record === 'TEST-A');
    saved[damaged === 'TEST-A' ? k : k.replace('TEST-A', 'TEST-GONE')] = null;
    b.plan_status = 'Additional Info Required'; refresh(D, 1, BOTH);
    assert.deepEqual(kept(D, 'main'), ['TEST-A', 'TEST-B'], damaged);
    // As after a restart, which drops the entry too: a task not remembered reads as new.
    assert.deepEqual(texts(D).map(x => x.split(': ').slice(0, 2).join(': ')).sort(),
      (damaged === 'TEST-A' ? ['TEST-A: Newly reported'] : []).concat('TEST-B: Reported change'), damaged);
  }
});

test('A partial refresh never turns one assignment into a removal and a new task', () => {
  for (const first of BOTH) {
    const D = load(); D.WORK.person = 'Alex';
    D.STATE.permits = [permit(D, 'TEST-A', 'Alex')];
    refresh(D, 0, BOTH);
    const baseline = D.WORK.sources.main;
    D.STATE.permits = first === 'main' ? [Object.assign(permit(D, 'TEST-A', 'Alex'), {wf_tasks: []})] : [];
    refresh(D, 1, [first]);
    assert.equal(D.WORK.sources.main === baseline, true, first + ' alone');
    D.STATE.permits = [permit(D, 'TEST-A', 'Alex')];
    refresh(D, 2, BOTH);
    assert.deepEqual(texts(D), []);
    D.STATE.permits = [permit(D, 'TEST-A', 'Sam')];
    D.STATE.reports.tasks.loading = true;
    D.STATE.reports.main.at = new Date(BASE + 3 * 60000);
    D.observeWork();
    assert.deepEqual(texts(D), []);
    refresh(D, 4, BOTH);
    assert.equal(texts(D).length, 1);
    assert.match(texts(D)[0], /No longer yours: .*Sam/);
  }
});

test('A general workflow snapshot does not need Assignments until a person is selected', () => {
  const D = load();
  D.STATE.permits = [permit(D, 'TEST-A', 'Alex')];
  refresh(D, 0, ['main']);
  assert.deepEqual(kept(D, 'main'), []);
  D.WORK.person = 'Alex';
  refresh(D, 1, ['main']);
  assert.deepEqual(kept(D, 'main'), []);
  refresh(D, 2, BOTH);
  assert.deepEqual(kept(D, 'main'), ['TEST-A']);
  assert.deepEqual(texts(D), []);
});

// TRIAL-116-P. A Permit issuance handoff is followed on records where the chosen
// person has a task, so it reads the issuance report and the three that hold tasks.
const READS = ['issuance', 'main', 'historic', 'tasks'];
const READY = {RecordID: 'BLDNRC-2099-1', ProcessId: '1', StepId: '2', Task: 'Permit Issuance', Balance: '0', FeeNew: '0', Holds: '0', OtherOpenCount: '0'};
// `mine`: whether the reports loaded so far show the task Pat approved; `ready`: the issuance answer.
function records(D, mine, ready) {
  const permits = new Map(); D.mergeIssuanceRows(permits, [Object.assign({}, READY, ready ? {} : {FeeNew: '1'})]);
  const p = permits.get('BLDNRC-2099-1');
  if (mine) { p.has_plan = true; p.plan_status = 'Approved'; p.plan_reviewer = 'Pat Example'; }
  D.STATE.permits = [p];
}
function reports(D, minute, states) {
  D.STATE.reports = {};
  READS.forEach(id => {
    const state = (states || {})[id] || 'ok', at = new Date(BASE + (state === 'ok' ? minute : +state || 0) * 60000);
    if (state !== 'absent') D.STATE.reports[id] = {ok: state !== 'failed', loading: state === 'loading', stale: state === 'stale' || state === 'failed',
      source: 'server', freshness: 'live', schema: id === 'tasks' ? 2 : 1, at};
  });
  D.observeWork();
}
const handoffs = D => texts(D).filter(t => /Permit issuance/.test(t));
const pat = () => { const D = load(); D.WORK.person = 'Pat Example'; return D; };

test('a handoff is no change while a report it reads is loading, failed, old or not loaded yet', () => {
  for (const late of ['main', 'historic', 'tasks'])
    for (const state of ['loading', 'failed', 'stale', 'absent']) {
      const D = pat(); records(D, true, true); reports(D, 0);
      assert.deepEqual(handoffs(D), [], 'the first list');
      records(D, false, true); reports(D, 1, {[late]: state});
      assert.deepEqual(handoffs(D), [], late + ' ' + state);
      records(D, true, true); reports(D, 2);
      assert.deepEqual(handoffs(D), [], late + ' settled: nothing had changed');
    }
});

test('a change waits for the report that failed and is then reported once', () => {
  for (const [before, after, words] of [[true, false, /No longer reported: Permit issuance/], [false, true, /Newly reported: Permit issuance/]])
    for (const state of ['loading', 'failed', 'stale', 'absent']) {
      const D = pat(); records(D, true, before); reports(D, 0);
      records(D, true, after);
      for (let minute = 1; minute < 4; minute++) { reports(D, minute, {main: state}); assert.deepEqual(handoffs(D), [], state); }
      reports(D, 5); assert.equal(handoffs(D).length, 1, state); assert.match(handoffs(D)[0], words);
      reports(D, 6); assert.equal(handoffs(D).length, 1, 'once');
    }
});

test('a change survives closing the dashboard while a report still fails', async () => {
  const pc = () => { const saved = {}; return {getItem: k => k in saved ? saved[k] : null, setItem: (k, v) => { saved[k] = String(v); }, removeItem: k => { delete saved[k]; }}; };
  let storage = pc(); const open = () => { const D = load({localStorage: storage}); D.workLoad(); D.WORK.person = 'Pat Example'; return D; };
  let D = open(); records(D, true, true); reports(D, 0); await D.workPersist();
  D = open(); records(D, true, false); reports(D, 1, {main: 'failed'}); await D.workPersist();
  assert.deepEqual(handoffs(D), []);
  D = open(); records(D, true, false); reports(D, 2);
  assert.equal(handoffs(D).length, 1); assert.match(handoffs(D)[0], /No longer reported/);
  // A first list that never could be compared stays a first list, also after a restart.
  storage = pc();
  D = open(); records(D, true, true); reports(D, 0, {main: 'failed'}); await D.workPersist();
  D = open(); records(D, true, true); reports(D, 1);
  assert.deepEqual(handoffs(D), []); assert.equal(kept(D, 'issuance').length, 1);
  records(D, true, false); reports(D, 2); assert.equal(handoffs(D).length, 1);
});

test('the wait ends when the last report arrives, though the issuance answer is the same one', () => {
  const D = pat(); records(D, true, true); reports(D, 0);
  records(D, true, false);
  reports(D, 1, {main: 'loading'}); assert.deepEqual(handoffs(D), []);
  reports(D, 2, {issuance: '1'});                          // read at minute 1, as before
  assert.equal(handoffs(D).length, 1);
});

test('another person\'s handoffs are never carried over while reports load', () => {
  const D = pat(); records(D, true, true); reports(D, 0);
  D.WORK.person = 'Sam Test'; reports(D, 1, {main: 'loading'});
  assert.deepEqual(kept(D, 'issuance'), []);
  reports(D, 2); assert.deepEqual(handoffs(D), []);
});

test('an empty list of historic reviews waits for Assignments, as the main one does', () => {
  // Historic answers before Assignments: nothing names Alex yet, and that is no change.
  const D = load(); D.WORK.person = 'Alex';
  const hist = who => { const p = D.makePermit('TEST-H'); p.has_hist = p.has_hld = true; p.hist_status = 'In Review';
    if (who) p.wf_tasks = [D.workflowTaskFromRow({RecordID: 'TEST-H', ProcessId: '1', StepId: '1', Task: 'Local Historic Review', Active: 'Y', Complete: 'N', AssignedTo: who})];
    D.STATE.permits = [p]; };
  hist('Alex'); refresh(D, 0, ['historic', 'tasks']); assert.deepEqual(kept(D, 'historic'), ['TEST-H']);
  hist(''); refresh(D, 1, ['historic']); assert.deepEqual(texts(D), []);
  hist('Alex'); refresh(D, 2, ['historic', 'tasks']); assert.deepEqual(texts(D), []);
});
