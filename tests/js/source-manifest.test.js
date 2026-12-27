"use strict";
// Roadmap Q1 (6.00): the page's source descriptors agree with the server's
// registrations, through docs/SOURCE_MANIFEST.json (generated from
// serve_dashboard.py by tools/source_manifest.py; a Python test checks it is
// current). A renamed path, a format bump on one side only or a reworded
// grain/scope fails here instead of in a staff member's browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {load} = require('./harness');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'SOURCE_MANIFEST.json'), 'utf8'));

test('Q1: every page descriptor of a database view matches its server registration', () => {
  const D = load();
  const views = manifest.database_views;
  let matched = 0;
  for (const [id, d] of Object.entries(D.REPORT_SOURCES)) {
    const viewId = Object.keys(views).find(v => views[v].path === d.url);
    if (!viewId) continue;
    matched++;
    const v = views[viewId];
    assert.equal(d.contract.schema, v.schema, id + ' schema');
    assert.equal(d.contract.grain, v.grain, id + ' grain');
    assert.equal(d.contract.scope, v.scope, id + ' scope');
    assert.equal(d.contract.bounds.paging, !!v.paging, id + ' paging');
    // The page's row key and the server's required columns overlap (the
    // server refuses rows missing what every row must carry).
    assert.ok(d.contract.keys.some(k => v.required.indexOf(k) >= 0), id + ' shares a key');
  }
  assert.ok(matched >= 2, 'tasks and issuance are database views');
});

test('Q1: every database view the server registers is read by the page', () => {
  const D = load();
  const pageUrls = Object.values(D.REPORT_SOURCES).map(d => d.url).concat([D.CONFIG.HISTORY_PROXY_URL])
    .concat(Object.values(D.SCOPED_SOURCES).map(d => d.url));
  for (const [id, v] of Object.entries(manifest.database_views)) {
    if (v.reader === 'server') {          // 6.70: read by the server (Inspections routes)
      assert.ok(pageUrls.indexOf(v.path) < 0, id + ' is server-read but the page asks for it');
      continue;
    }
    assert.ok(pageUrls.indexOf(v.path) >= 0, id + ' has no page reader');
  }
  const h = manifest.database_views.history;
  assert.equal(D.CONFIG.HISTORY.SCHEMA, h.schema);
  assert.equal(D.CONFIG.HISTORY.NAMESPACE, h.namespace);
  assert.equal(D.CONFIG.ISSUANCE.NAMESPACE, manifest.database_views.issuance.namespace);
  assert.equal(D.CONFIG.TASKS.NAMESPACE, manifest.database_views.tasks.namespace);
});

test('Q1: report endpoints agree on their answer format', () => {
  const D = load();
  for (const [p, r] of Object.entries(manifest.reports)) {
    const d = Object.values(D.REPORT_SOURCES).find(s => s.url === p);
    assert.ok(d, p + ' has no page reader');
    assert.equal(d.contract.schema, r.schema, p);
  }
});

test('Q1: no test-only view reaches the manifest', () => {
  for (const id of Object.keys(manifest.database_views)) assert.doesNotMatch(id, /^sqlsyn/);
});

// 6.89: the page and the server agree on more than paths and formats. The
// page's row key IS the query's declared key; every column the page names as
// optional is one the query returns (read from its text into the manifest);
// and a companion enriches the view its contract says it covers.
test('6.89: page keys, optional columns and companions match the queries', () => {
  const D = load();
  const views = manifest.database_views;
  let checked = 0;
  for (const [id, d] of Object.entries(D.REPORT_SOURCES)) {
    const viewId = Object.keys(views).find(v => views[v].path === d.url);
    if (!viewId) continue;
    const v = views[viewId];
    checked++;
    assert.deepEqual(Array.from(d.contract.keys), v.key, id + ' row key');
    for (const name of d.contract.nullable) {
      assert.ok(v.result_columns.indexOf(name) >= 0, id + ': ' + name + ' is not returned by ' + v.query);
    }
    for (const name of v.required.concat(v.columns)) {
      assert.ok(v.result_columns.indexOf(name) >= 0, id + ': contract column ' + name + ' is not returned');
    }
    if (v.covers) assert.ok(d.contract.enriches.indexOf(v.covers.view) >= 0, id + ' enriches what it covers');
  }
  assert.ok(checked >= 6);
});

test('6.89: every query in the manifest declares a key inside its result', () => {
  for (const [id, q] of Object.entries(manifest.sql_reports)) {
    assert.ok(q.key.length > 0, id);
    for (const k of q.key) assert.ok(q.result_columns.indexOf(k) >= 0, id + ' key ' + k);
  }
});

// 7.12 (refactoring plan R5): each source has ONE server definition
// (serve_dashboard.source_definition, written out in the manifest). Every
// page expectation of a source - answer format, accepted answer, row key,
// how long the page waits, the largest answer it takes and when it asks -
// must agree with that definition, and every source on either side must have
// its counterpart.
test('R5: every source the page reads agrees with its one server definition', () => {
  const D = load();
  const byPath = {};
  for (const [id, v] of Object.entries(manifest.database_views)) byPath[v.path] = Object.assign({id}, v);
  for (const [p, r] of Object.entries(manifest.reports)) byPath[p] = Object.assign({id: p, load: 'with section'}, r);
  // An answer the server works out from a view it reads itself (TRIAL-96-G).
  for (const [p, d] of Object.entries(manifest.derived_answers)) byPath[p] = Object.assign({id: p}, d);
  const seen = new Set(), problems = [];
  for (const page of D.pageSourceExpectations()) {
    const server = byPath[page.url.split('?')[0]];
    assert.ok(server, page.id + ' (' + page.url + ') has no server definition');
    seen.add(page.url.split('?')[0]);
    problems.push(...D.sourceAgreement(page, server));
  }
  assert.deepEqual(problems, []);
  const unread = Object.keys(byPath).filter(p => !seen.has(p) && byPath[p].reader !== 'server');
  assert.deepEqual(unread, [], 'every source the server defines for the page is read by it');
});

test('R5: the agreement check names each kind of disagreement', () => {
  const D = load();
  const server = {schema: 2, answer_budget_s: 95, load: 'with section', payload: {max_bytes: 1000},
    queries: [{query: 'X_SQL', namespace: 'X', name: 'X', key: ['RecordID']}]};
  const good = {id: 'x', url: '/db/x.xml', schema: 2, timeoutMs: 110000, maxBytes: 0, load: 'with section',
    keys: ['RecordID'], matches: root => D.reportRootMatches(root, 'X')};
  assert.deepEqual(Array.from(D.sourceAgreement(good, server)), []);
  const bad = Object.assign({}, good, {schema: 1, timeoutMs: 60000, maxBytes: 10, load: 'on demand', keys: ['Id'],
    matches: () => true});
  const said = D.sourceAgreement(bad, server).join('\n');
  for (const words of [/answer format 1/, /stops waiting after 60 s/, /refuses answers over 10 bytes/,
                       /asked for on demand/, /keys rows by Id/, /accepts another source's answer/]) {
    assert.match(said, words);
  }
  assert.match(D.sourceAgreement(Object.assign({}, good, {matches: () => false}), server).join(), /does not accept the answer of X_SQL/);
});

test('TRIAL-96-G: a derived answer says the same of its rows on both sides, and the page never asks for the view behind it', () => {
  const D = load();
  const page = Object.values(D.REPORT_SOURCES);
  assert.ok(Object.keys(manifest.derived_answers).length >= 1);
  for (const [p, d] of Object.entries(manifest.derived_answers)) {
    const c = page.find(s => s.url === p).contract;
    assert.equal(c.grain, d.grain); assert.equal(c.scope, d.scope); assert.equal(c.schema, d.schema);
    for (const name of c.nullable.concat(c.keys)) assert.ok(d.fields.includes(name), name);
    assert.equal(manifest.database_views[d.from].reader, 'server');
    assert.ok(!page.some(s => s.url === manifest.database_views[d.from].path));
  }
});
