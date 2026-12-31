'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), {load} = require('./harness');
const key = record => JSON.stringify([record, 'plan', 'plan']);
const note = text => ({watch: true, doing: false, followup: '', note: text});
function domain(values = {}) {
  return load({localStorage: {getItem: k => values[k] || null, setItem: (k, v) => {values[k] = v;}, removeItem: k => {delete values[k];}}});
}
// 6.29 (PERF1 E): only the chosen person's tasks are observed, so the
// fixture task is assigned (live task list) to the person chosen in My Work.
function setup(D, time = new Date(Date.now() - 5 * 60000)) {
  const p = D.makePermit('TEST-OBS'); p.has_plan = true; p.plan_status = 'Assigned for Review'; p.plan_reviewer = 'Pat Reviewer';
  p.wf_tasks = [D.workflowTaskFromRow({RecordID: 'TEST-OBS', ProcessId: '1', StepId: '1', Task: 'Plan Review', Active: 'Y', Complete: 'N', AssignedTo: 'Pat Reviewer'})];
  D.WORK.person = 'Pat Reviewer';
  D.STATE.permits = [p]; D.STATE.reports = {main: {ok: true, source: 'server', at: time, schema: 1}, tasks: {ok: true, source: 'server', at: time, schema: 2}};
  return p;
}
test('restoring observation history retains its same-load observation ordering stamp',()=>{
 const at=new Date().toISOString(),observed=new Date(Date.now()+1000).toISOString();
 const values={'permit-dash-work-v1':JSON.stringify({version:1,personal:{}}),'permit-dash-history-v1':JSON.stringify({version:2,sources:{main:{at,observed,person:'Example Alice',items:{}}},events:[]})};
 const d=domain(values);d.workLoad();assert.equal(d.WORK.sources.main.observed,observed);
 const next={...d.WORK.sources.main,person:'Example Bob',observed:new Date(Date.now()+2000).toISOString()};
 assert.equal(d.workMergeHistory({sources:{main:next}},{sources:d.WORK.sources}).sources.main.person,'Example Bob');
});
test('known observation upgrades preserve notes, first seen and acknowledgments without fake changes', async () => {
  const at = new Date(Date.now() - 5 * 60000).toISOString(), first = new Date(Date.now() - 86400000).toISOString();
  const values = {'permit-dash-work-v1': JSON.stringify({version: 1, personal: {'TEST-OBS': note('keep')}}),
    'permit-dash-history-v1': JSON.stringify({version: 1, sources: {main: {at, items: {[key('TEST-OBS')]: {record: 'TEST-OBS', label: 'Building', signature: 'old encoding', summary: 'Pat', first}}}},
      events: [{id: 'old', record: 'TEST-OBS', text: 'Observed', at, seen: true}]})};
  const D = domain(values); D.workLoad(); const p = setup(D, new Date(at)); D.observeWork(); await D.workPersist();
  let saved = JSON.parse(values['permit-dash-history-v1']);
  assert.equal(saved.version, 2); assert.equal(saved.sources.main.contract.identity, 2);
  assert.equal(saved.sources.main.items[key('TEST-OBS')].first, first);
  assert.equal(saved.events.length, 1); assert.equal(saved.events[0].seen, true);
  assert.equal(JSON.parse(values['permit-dash-work-v1']).version, 1);
  assert.equal(JSON.parse(values['permit-dash-work-v1']).personal['TEST-OBS'].note, 'keep');
  p.plan_status = 'Additional Info Required'; D.STATE.reports.main.at = new Date(new Date(at).getTime() + 60000);
  D.observeWork(); await D.workPersist(); saved = JSON.parse(values['permit-dash-history-v1']);
  assert.equal(saved.events.length, 2); assert.match(saved.events[1].text, /Reported change/);
});
test('future envelope/contracts and damaged v2 history are preserved while notes remain editable', () => {
  for (const history of [
    {version: 99, sources: {}, events: []},
    {version: 2, sources: {main: {contract: {version: 99, identity: 2, signature: 2, schema: 1}}}, events: []},
    {version: 2, sources: 'damaged', events: []}
  ]) {
    const raw = JSON.stringify(history), values = {'permit-dash-work-v1': JSON.stringify({version: 1, personal: {A: note('before')}}), 'permit-dash-history-v1': raw};
    const D = domain(values); D.workLoad(); D.WORK.personal.A.note = 'after';
    assert.equal(D.workCommit(), true); assert.equal(values['permit-dash-history-v1'], raw);
    assert.equal(JSON.parse(values['permit-dash-work-v1']).personal.A.note, 'after');
    assert.match(D.WORK.storageError, /history.*preserved/);
  }
});
test('unsupported inline history is not dropped during a personal-note save', () => {
  const sources = {main: {contract: {version: 99, identity: 2, signature: 2, schema: 1}}};
  const values = {'permit-dash-work-v1': JSON.stringify({version: 1, personal: {A: note('before')}, sources, events: []})};
  const D = domain(values); D.workLoad(); D.WORK.personal.A.note = 'after'; assert.equal(D.workCommit(), true);
  assert.deepEqual(JSON.parse(values['permit-dash-work-v1']).sources, sources);
  assert.equal(values['permit-dash-history-v1'], undefined);
});
test('equal-time merges prefer the supported normalized contract over a legacy baseline', () => {
  const D = domain(), at = '2026-12-08T08:00:00Z';
  const modern = {at, contract: D.workObservationContract('main', {schema: 1}), items: {}};
  const legacy = {at, items: {old: {}}};
  assert.deepEqual(D.workMergeHistory({sources: {main: modern}}, {sources: {main: legacy}}).sources.main, modern);
  assert.deepEqual(D.workMergeHistory({sources: {main: legacy}}, {sources: {main: modern}}).sources.main, modern);
});
test('assignment-only refresh records the actual field source and its timestamp', () => {
  const D = domain(), p = setup(D), base = Date.now() - 3 * 60000;
  const task = who => D.workflowTaskFromRow({RecordID: p.record_id, ProcessId: '1', StepId: '2', Task: 'Plan Review', Active: 'Y', Complete: 'N', AssignedTo: who});
  p.wf_tasks = [task('Pat Reviewer')]; D.STATE.reports.tasks = {ok: true, source: 'server', schema: 1, at: new Date(base)};
  D.STATE.reports.main.at = new Date(base);
  D.observeWork(); assert.equal(D.WORK.events.length, 0);
  const snapshot = D.WORK.sources.main;
  assert.equal(snapshot.items[key(p.record_id)].evidence.fields.assigned, 'tasks');
  assert.equal(snapshot.provenance.sources.tasks.at, D.STATE.reports.tasks.at.toISOString());
  assert.equal(snapshot.provenance.sources.tasks.sourceAsOf, null);
  // Reassigned away from the chosen person: reported as no longer theirs (6.29).
  p.wf_tasks = [task('Sam Checker')]; D.STATE.reports.tasks.at = new Date(base + 60000); D.observeWork();
  assert.equal(D.WORK.events.length, 1); assert.match(D.WORK.events[0].text, /^No longer yours: .*Sam Checker/);
});
test('a record in doubt is neither lost nor new for the person it is reported for', () => {
  const D = domain(), p = setup(D), base = Date.now() - 9 * 60000;
  const task = who => D.workflowTaskFromRow({RecordID: p.record_id, ProcessId: '1', StepId: '2', Task: 'Plan Review', Active: 'Y', Complete: 'N', AssignedTo: who});
  p.wf_tasks = [task('Pat Reviewer')]; D.STATE.reports.tasks = {ok: true, source: 'server', schema: 1, at: new Date(base)};
  D.STATE.reports.main.at = new Date(base);
  const load = (n, doubt, who) => { p.wf_tasks = [task(who || 'Pat Reviewer')]; p.identity_conflicts = doubt ? [{field: 'accela_id3', kept: '1', keptFrom: 'main', offered: '2', source: 'tasks'}] : [];
    D.STATE.reports.tasks.at = new Date(base + n * 60000); D.observeWork(); return D.WORK.events.length; };
  assert.equal(load(0), 0);
  assert.equal(load(1, true), 0, 'the doubt itself is no reassignment');
  assert.equal(D.WORK.sources.main.items[key(p.record_id)].evidence.conflict, true);
  assert.equal(load(2), 0, 'nor is its end');
  assert.equal(load(3, false, 'Sam Checker'), 1, 'a real one still is');
  p.identity_conflicts = [{field: 'accela_id3'}];
  assert.doesNotMatch(D.workPersonText(D.calculateWorkTasks(p)[0]), /last action/);
});
test('observation aliases migrate only an unambiguous task and never move personal keys', () => {
  const D = domain(), first = '2026-12-01T09:00:00Z', old = key('TEST-OBS'), next = key('test-obs');
  D.WORK.personal['TEST-OBS'] = note('private');
  const previous = {at: first, contract: D.workObservationContract('main', {}), items: {[old]: {record: 'TEST-OBS', first}}};
  const items = {[next]: {record: 'test-obs', evidence: {keyVerified: true}}};
  const moved = D.migrateObservationAliases(previous, items);
  assert.equal(moved.previous.items[next].first, first); assert.equal(moved.previous.items[old], undefined);
  assert.deepEqual(Object.keys(D.WORK.personal), ['TEST-OBS']);
  const ambiguous = D.migrateObservationAliases({...previous, items: {...previous.items, [key('TeSt-ObS')]: {record: 'TeSt-ObS'}}}, items);
  assert.ok(ambiguous.ignored.has(next)); assert.ok(ambiguous.previous.items[old]);
});
test('R7 partial workflow keys remain unverified and do not produce false lifecycle changes', () => {
  const D = domain(), rows = [{RecordId: 'LNDUSE-2026-1', Task: 'Planning', TID4: '1', TID5: '', IsActive: 'Y', IsComplete: 'N'}];
  const permits = new Map(); D.mergeLandUseRows(permits, rows); const p = permits.values().next().value;
  assert.equal(D.workTasks(p)[0].keyVerified, false);
  D.STATE.permits = [p]; D.STATE.reports = {landuse: {ok: true, source: 'server', at: new Date(Date.now() - 2 * 60000)}};
  D.observeWork(); p.lu_tasks = []; D.STATE.reports.landuse.at = new Date(Date.now() - 60000); D.observeWork();
  assert.equal(D.WORK.events.length, 0);
});
test('unambiguous personal aliases reuse the stored key; ambiguous/disputed aliases stay separate', () => {
  const D = domain(); D.WORK.personal['TEST-OBS'] = note('keep'); D.STATE.permits = [D.makePermit('test-obs')];
  assert.equal(D.workPersonalKey('test-obs'), 'TEST-OBS');
  assert.deepEqual(Object.keys(D.workBackup().personal), ['TEST-OBS']);
  D.WORK.personal['TeSt-ObS'] = note('other'); D.workGroups();
  assert.equal(D.workPersonalKey('test-obs'), 'test-obs');
  delete D.WORK.personal['TeSt-ObS']; D.STATE.permits[0].identity_conflicts = [{field: 'accela_id1'}]; D.workGroups();
  assert.equal(D.workPersonalKey('test-obs'), 'test-obs');
});
test('R1 handoffs require verified current issuance evidence and support source-only permits', () => {
  const D = domain(); const permits = new Map();
  D.mergeIssuanceRows(permits, [{RecordID: 'TEST-ISS', Task: 'Permit Issuance', ProcessId: '1', StepId: '2', Balance: '0', FeeNew: '0', Holds: '0', OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1'}]);
  const p = permits.values().next().value;
  assert.equal(D.workHandoffs({ready: true}, []).length, 0);
  D.STATE.reports = {issuance: {ok: true, source: 'server', freshness: 'live', at: new Date()}};
  assert.equal(D.workHandoffs(p, []).length, 1);
  D.STATE.reports.issuance.ok = false; assert.equal(D.workHandoffs(p, []).length, 0);
  assert.match(D.workNext(p, [], ''), /not current/);
});


test('notes can be edited after reload regardless of JSON property order', () => {
  const values = {'permit-dash-work-v1': JSON.stringify({version: 1, personal: {A: {watch: true, doing: false, followup: '', note: 'before'}}})};
  const D = domain(values); D.workLoad(); D.WORK.personal.A.note = 'after';
  assert.equal(D.workCommit(), true);
  assert.equal(JSON.parse(values['permit-dash-work-v1']).personal.A.note, 'after');
});

test('rollback: the frozen v5.90 writer preserves a v2 envelope during a note save', () => {
  const fs = require('node:fs'), path = require('node:path');
  const fixture = fs.readFileSync(path.join(__dirname, '../fixtures/legacy_history_writer_v1.js'), 'utf8');
  const raw = JSON.stringify({version: 2, sources: {}, events: []});
  const values = {'permit-dash-history-v1': raw};
  const D = load({localStorage: {getItem: k => values[k] || null, setItem: (k, v) => {values[k] = v;}}}, fixture);
  D.WORK.personal.A = note('compatible notes'); assert.equal(D.workCommit(), true);
  assert.equal(values['permit-dash-history-v1'], raw);
  assert.equal(JSON.parse(values['permit-dash-work-v1']).version, 1);
  assert.equal(JSON.parse(values['permit-dash-work-v1']).personal.A.note, 'compatible notes');
});
test('R7 one/two/one keeps the original verified workflow instance and first observation', () => {
  const D = domain(), base = Date.now() - 5 * 60000;
  const row = step => ({RecordId: 'LNDUSE-2026-2', Task: 'Planning', TID4: '1', TID5: String(step), IsActive: 'Y', IsComplete: 'N', AssignedTo: 'Pat Planner'});
  D.WORK.person = 'Pat Planner';
  function observe(rows, n) {
    const permits = new Map(); D.mergeLandUseRows(permits, rows); D.STATE.permits = Array.from(permits.values());
    D.STATE.reports = {landuse: {ok: true, source: 'server', schema: 1, at: new Date(base + n * 60000)}};
    D.observeWork(); return D.workTasks(D.STATE.permits[0])[0].key;
  }
  const original = observe([row(1)], 0), first = D.WORK.sources.landuse.items[original].first;
  observe([row(1), row(2), row(1)], 1);
  assert.equal(D.WORK.sources.landuse.items[original].first, first);
  assert.equal(D.WORK.events.length, 1); assert.match(D.WORK.events[0].text, /Newly reported/);
  assert.equal(observe([row(1)], 2), original);
  assert.equal(D.WORK.sources.landuse.items[original].first, first);
  assert.match(D.WORK.events[1].text, /does not confirm completion/);
});
test('R7 legacy workflow-key migration retains normalized contract metadata', () => {
  const D = domain(), contract = D.workObservationContract('landuse', {schema: 1});
  const previous = {at: '2026-12-01', contract, items: {legacy: {first: '2026-11-01'}}};
  const migrated = D.migrateWorkKeys(previous, {modern: {}}, {modern: 'legacy'});
  assert.equal(migrated.items.modern.first, '2026-11-01'); assert.deepEqual(migrated.contract, contract);
  assert.ok(previous.items.legacy);
});


test('approval signature upgrade rebaselines v2 observations and preserves first seen and acknowledgments', () => {
  const D = domain(), p = setup(D), first = '2026-11-01T00:00:00Z';
  p.plan_status = 'Approved'; D.observeWork();
  const source = D.WORK.sources.main, k = key('TEST-OBS');
  source.contract.signature = 2; source.items[k].signature = 'old actor interpretation'; source.items[k].first = first;
  D.WORK.events = [{id: 'seen', record: p.record_id, text: 'Earlier', at: new Date().toISOString(), seen: true}];
  D.STATE.reports.main.at = new Date(); D.observeWork();
  assert.equal(D.WORK.sources.main.contract.signature, 3);
  assert.equal(D.WORK.sources.main.items[k].first, first);
  assert.equal(D.WORK.events.length, 1); assert.equal(D.WORK.events[0].seen, true);
});
