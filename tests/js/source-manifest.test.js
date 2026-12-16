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
