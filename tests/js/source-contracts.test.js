"use strict";
// Foundation F3/F4 (5.85): versioned source contracts, coverage states and
// an evaluator that reads only an explicit source context. Synthetic only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

const issXml = '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>' +
  '<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="BLD-2026-0201" ProcessId="5" StepId="9" Task="Permit Issuance" Status="Ready" Balance="0.00" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />' +
  '</Details_Collection></Issuance></Report>';

test('F3: every source declares a versioned, complete contract', () => {
  const D = load();
  for (const [id, d] of Object.entries(D.REPORT_SOURCES)) {
    const c = d.contract;
    assert.ok(Number.isInteger(c.schema) && c.schema >= 1, id);
    assert.ok(Array.isArray(c.nullable), id);
    assert.ok(Array.isArray(c.depends) && Array.isArray(c.enriches), id);
    assert.ok(c.bounds && 'window' in c.bounds && 'limit' in c.bounds && typeof c.bounds.paging === 'boolean', id);
    for (const dep of c.depends.concat(c.enriches)) assert.ok(dep in D.REPORT_SOURCES, id + ' -> ' + dep);
  }
  // The Site Plan window is declared, not implied.
  assert.match(D.REPORT_SOURCES.landuse.contract.bounds.window, /records opened in the last year/);
  assert.match(D.REPORT_SOURCES.landuse.contract.scope, /records opened in the last year/);
});

test('F3: a newer answer format is refused with what to do; older or unversioned is accepted', () => {
  const D = load();
  const provider = D.REPORT_SOURCES.issuance;
  assert.doesNotThrow(() => D.schemaProblem(provider, null));
  assert.doesNotThrow(() => D.schemaProblem(provider, provider.contract.schema));
  assert.throws(() => D.schemaProblem(provider, provider.contract.schema + 1),
    e => e.unsupported === true && /newer format/.test(e.message) && /reopen the dashboard/.test(e.message));
});

test('F3: unsupported, schema and source-as-of are separate from fetch time and freshness', () => {
  const D = load();
  const now = new Date(2026, 11, 8, 9, 0), at = new Date(2026, 11, 8, 8, 0);
  const meta = o => Object.assign({ok: true, loading: false, requested: true, at, source: 'server', rows: 3, freshness: 'live', schema: 1, sourceAsOf: null}, o);
  assert.equal(D.sourceCoverage('issuance', meta({ok: false, unsupported: true}), now).state, 'unsupported');
  const c = D.sourceCoverage('issuance', meta({}), now);
  assert.equal(c.state, 'current');
  assert.equal(c.schema, 1);
  assert.equal(c.sourceAsOf, null);          // a fetch time is never reported as a watermark
  const asOf = new Date(2026, 11, 7, 23, 0);
  assert.equal(D.sourceCoverage('issuance', meta({sourceAsOf: asOf}), now).sourceAsOf, asOf);
  assert.deepEqual(Array.from(D.sourceCoverage('tasks', meta({}), now).enriches), ['main', 'historic', 'issuance']);
});

function permitFrom(D) {
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(issXml));
  return permits.get('BLD-2026-0201');
}
const live = at => ({ok: true, loading: false, requested: true, at, source: 'server', freshness: 'live', rows: 1});

test('F4: eligibility reads only the explicit source context', () => {
  const D = load();
  const p = permitFrom(D);
  const at = new Date(2026, 11, 8, 8, 0);
  // The page itself has no issuance evidence at all...
  D.STATE.reports = {};
  // ...but the context given says live and current: eligible, and reported with its sources.
  const ctx = D.sourceContext(new Date(2026, 11, 8, 9, 0), {issuance: live(at)});
  const r = D.eligibility('issuance', p, ctx);
  assert.equal(r.state, 'eligible');
  assert.equal(r.asOf.getTime(), ctx.now.getTime());
  assert.deepEqual(JSON.parse(JSON.stringify(r.sources)), [{id: 'issuance', coverage: 'current'}]);
  // Same record and sources, later as-of: unknown. Page state is untouched.
  const late = D.sourceContext(new Date(2026, 11, 8, 13, 0), {issuance: live(at)});
  assert.equal(D.eligibility('issuance', p, late).state, 'unknown');
  assert.deepEqual(D.STATE.reports, {});
  // A file or daily-copy source in the context: unknown, with the stale coverage named.
  const file = D.sourceContext(new Date(2026, 11, 8, 9, 0), {issuance: Object.assign(live(at), {source: 'file'})});
  const rf = D.eligibility('issuance', p, file);
  assert.equal(rf.state, 'unknown');
  assert.equal(rf.sources[0].coverage, 'file');
  // The page's own state is still used when no context is given.
  D.STATE.reports = {issuance: live(new Date())};
  assert.equal(D.eligibility('issuance', p).state, 'eligible');
});

test('F4: inherited names are not rules', () => {
  const D = load();
  for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.equal(D.eligibility(id, D.makePermit('X')).state, 'unsupported', id);
  }
});


test('history rejects a newer schema, preserves its last good copy and retries', async () => {
  let schema = '2';
  const body = '<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><Details_Collection/></Report>';
  const D = load({AbortController, fetch: async () => new Response(body, {headers: {'X-Dashboard-Schema': schema}})});
  D.historyEnsure('plan', true); await D.HISTORY.loading;
  assert.equal(D.HISTORY.rows, null);
  assert.equal(D.HISTORY.error.unsupported, true);
  assert.equal(D.HISTORY.loading, null);
  schema = '1'; D.historyEnsure('plan', true); await D.HISTORY.loading;
  assert.equal(D.HISTORY.error, null);
  const last = D.HISTORY.rows;
  schema = '2'; D.historyEnsure('plan', true); await D.HISTORY.loading;
  assert.equal(D.HISTORY.rows, last);
  assert.equal(D.HISTORY.error.unsupported, true);
});
