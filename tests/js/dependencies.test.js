'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
function source(D, id, depends, enriches) {
  D.REPORT_SOURCES[id] = {label: id, url: '/' + id, timeoutMs: 10000,
    parse: JSON.parse, merge: () => ({rows: 0, skipped: 0}), records: false,
    contract: {schema: 1, complete: true, depends: depends || [], enriches: enriches || [], keys: ['id'], grain: 'synthetic', scope: 'test', home: null},
    snapshot: null, error: null, at: null, loading: false, source: 'server'};
}
const live = now => ({ok: true, requested: true, loading: false, at: now, source: 'server', freshness: 'live', rows: 0});
test('required closure is transitive, optional enrichment is not loaded, and invalid roots are isolated', () => {
  const D = load();
  source(D, 'leaf'); source(D, 'mid', ['leaf']); source(D, 'parent', ['mid'], ['optional']); source(D, 'optional');
  source(D, 'missing', ['unregistered']); source(D, 'cyclea', ['cycleb']); source(D, 'cycleb', ['cyclea']);
  const plan = D.sourceLoadPlan(['parent', 'missing', 'cyclea']);
  assert.deepEqual(Array.from(plan.ids), ['leaf', 'mid', 'parent']);
  assert.deepEqual(Object.keys(plan.errors).sort(), ['cyclea', 'missing']);
  assert.match(plan.errors.cyclea.message, /cycle/);
  assert.match(plan.errors.missing.message, /not registered/);
  assert.deepEqual(Array.from(D.reportsInSection('bcr')), ['main', 'historic', 'issuance', 'tasks']);
  assert.deepEqual(Array.from(D.reportsInSection('lu')), ['landuse', 'siteApprovals']);
});
test('shared dependencies reuse one in-flight request and loaded dependencies are not reloaded on a lazy root', async () => {
  let release; const delayed = new Promise(r => { release = r; }), hits = {};
  const D = load({AbortController, fetch: async url => {
    hits[url] = (hits[url] || 0) + 1;
    return {ok: true, text: () => url === '/leaf' ? delayed : Promise.resolve('[]'), headers: {get: () => null}};
  }}, 'paintAvailableReports = function(){};');
  source(D, 'leaf'); source(D, 'a', ['leaf']); source(D, 'b', ['leaf']);
  const a = D.loadReports(1, ['a']), b = D.loadReports(1, ['b']);
  release('[]'); await Promise.all([a, b]);
  assert.deepEqual(hits, {'/leaf': 1, '/a': 1, '/b': 1});
  source(D, 'c', ['leaf']); await D.loadReports(1, ['c']);
  assert.equal(hits['/leaf'], 1); assert.equal(hits['/c'], 1);
});
test('failed and unsupported required sources qualify coverage and eligibility without touching unrelated sources', () => {
  const D = load(), now = new Date(2026, 11, 8, 9);
  source(D, 'required'); D.REPORT_SOURCES.issuance.contract.depends = ['required'];
  const reports = {issuance: live(now), required: {...live(now), ok: false, unsupported: true}, main: live(now)};
  assert.equal(D.sourceCoverage('issuance', reports.issuance, now, reports).state, 'unsupported');
  assert.equal(D.sourceCoverage('main', reports.main, now, reports).current, true);
  const rows = [{RecordID: 'TEST-REQ', ProcessId: '1', StepId: '2', Task: 'Permit Issuance', Balance: '0', FeeNew: '0', Holds: '0', OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1'}];
  const permits = new Map(); D.mergeIssuanceRows(permits, rows);
  const p = permits.get('TEST-REQ'), ctx = D.sourceContext(now, reports);
  assert.equal(D.eligibility('issuance', p, ctx).state, 'unknown');
  reports.required = live(now);
  assert.equal(D.eligibility('issuance', p, ctx).state, 'eligible');
  reports.required = {...live(now), ok: false, stale: true};
  assert.equal(D.eligibility('issuance', p, ctx).state, 'unknown');
  assert.equal(D.sourceCoverage('issuance', reports.issuance, now, reports).state, 'dependency unavailable');
});
test('R1 current evidence needs a real fetch timestamp, and dependency expiry changes the evidence key', () => {
  const D = load(), now = new Date(); source(D, 'required');
  D.REPORT_SOURCES.issuance.contract.depends = ['required'];
  D.STATE.reports = {issuance: live(now), required: live(now)};
  const before = D.issuanceEvidenceKey(); assert.notEqual(before, 'none');
  D.STATE.reports.required.at = new Date(now.getTime() - 5 * 3600000);
  assert.equal(D.issuanceEvidenceKey(), 'none');
  assert.equal(D.issuanceEvidence({...live(now), at: null}, now).current, false);
  assert.equal(D.issuanceEvidence({...live(now), at: new Date('invalid')}, now).current, false);
});
test('invalid dependency configuration does not fetch that root or break a valid root', async () => {
  const hits = [];
  const D = load({AbortController, fetch: async url => {hits.push(url); return {ok: true, text: async () => '[]', headers: {get: () => null}};}}, 'paintAvailableReports = function(){};');
  source(D, 'bad', ['absent']); source(D, 'good');
  await D.loadReports(1, ['bad', 'good']);
  assert.deepEqual(hits, ['/good']);
  assert.equal(D.reportMeta(D.REPORT_SOURCES.bad).unsupported, true);
  assert.equal(D.reportMeta(D.REPORT_SOURCES.good).ok, true);
});


test('a same-generation retry after loading a file cannot revive the superseded request', async () => {
  const pending = [];
  const D = load({AbortController, fetch: async () => ({ok: true, text: () => new Promise(r => pending.push(r)), headers: {get: () => null}})},
    'paintAvailableReports = function(){}; _fileSeq=1;');
  source(D, 'leaf');
  const first = D.loadReports(1, ['leaf']); await Promise.resolve(); await Promise.resolve();
  D.commitFileReports([{report: 'leaf', snapshot: ['file'], filename: 'synthetic.xml'}], 1);
  const next = D.loadReports(1, ['leaf']); await Promise.resolve(); await Promise.resolve();
  pending[1]('["new"]'); await next;
  pending[0]('["old"]'); await first;
  assert.equal(JSON.stringify(D.REPORT_SOURCES.leaf.snapshot), '["new"]');
});


test('a registered decision cannot bypass unsupported required-source coverage', () => {
  const D = load(); source(D, 'parent', ['absent']);
  D.ELIGIBILITY_RULES.synthetic = {version: 'test', sources: ['parent'], evaluate: () => ({state: 'eligible'})};
  assert.equal(D.eligibility('synthetic', D.makePermit('TEST'), D.sourceContext(new Date(), {})).state, 'unknown');
});


test('the task list alone never paints the page, even under a saved Other reviews view (removed in 6.26)', () => {
  const D = load({}, 'readSavedFilters=function(){return {rt:"other"};}; reviewType=function(){return "plan";}; presentLoadedData=function(){throw new Error("painted");}; showStatusError=function(){};');
  D.REPORT_SOURCES.main.error = new Error('Synthetic main unavailable');
  D.REPORT_SOURCES.tasks.snapshot = [];
  assert.equal(D.REPORT_SOURCES.tasks.records, false);
  assert.throws(() => D.paintAvailableReports(), /Synthetic main unavailable/);
});
