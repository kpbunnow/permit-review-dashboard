"use strict";
// Roadmap Q4/Q5 (6.01): scoped database requests on the page, and the
// TEST-ONLY SQL foundation profile (tests/fixtures/sql_foundation_profile.js):
// zero-review issued records in two views sharing one source, and a lazy,
// paged per-permit detail source that never merges into the list.
// Synthetic data only; fetch is faked. tools/browser_smoke.cjs runs the same
// profile against the real Python server (tools/sql_foundation_demo.py).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');
const profile = fs.readFileSync(path.join(__dirname, '../fixtures/sql_foundation_profile.js'), 'utf8');
const mainXml = fs.readFileSync(path.join(__dirname, '../fixtures/sample_report.xml'), 'utf8');
const NS = 'DashboardSyntheticFoundation';
const P1 = 'BLD-2099-00001';

function issuedXml(scope) {
  return '<Report xmlns="' + NS + '" Name="SyntheticIssued" DashboardSource="database"' + (scope === null ? '' : ' DashboardScope="' + scope + '"') +
    '><Rows><Details_Collection>' +
    '<Details RecordID="BLD-2099-00001" IssuedDate="2026-11-02" Kind="BLD" />' +
    '<Details RecordID="ZON-2099-00003" IssuedDate="2026-12-01" Kind="ZON" />' +
    '<Details RecordID="BLD-2099-00004" IssuedDate="2026-12-03" />' +
    '</Details_Collection></Rows></Report>';
}
function eventsXml(scope, rows, next) {
  return '<Report xmlns="' + NS + '" Name="SyntheticEvents" DashboardSource="database" DashboardScope="' + scope.replace(/&/g, '&amp;') + '"' +
    (next ? ' DashboardNextCursor="' + next + '"' : '') + '><Rows><Details_Collection>' +
    rows.map(r => '<Details RecordID="' + r[0] + '" Seq="' + r[1] + '" EventType="Example Check ' + r[1] + '"' +
      (r[2] ? ' EventDate="' + r[2] + '"' : '') + (r[3] ? ' Result="' + r[3] + '"' : '') + ' />').join('') +
    '</Details_Collection></Rows></Report>';
}

// A fake fetch: answers[url] is a string (200), {status, text}, or a function.
function fakeFetch(answers, calls) {
  return function(url) {
    calls.push(url);
    let a = answers[url];
    if (typeof a === 'function') a = a(url);
    if (a === undefined) a = {status: 404, text: 'no'};
    if (typeof a === 'string') a = {status: 200, text: a};
    const headers = new Map(Object.entries(Object.assign({'X-Dashboard-Schema': '1', 'X-Dashboard-Freshness': 'live',
      'X-Dashboard-Fetched-At': '2026-12-09T15:00:00Z'}, a.headers || {})));
    const body = Buffer.from(a.text, 'utf8');
    const answer = {ok: a.status === 200, status: a.status, headers: {get: k => headers.has(k) ? headers.get(k) : null},
      text: () => Promise.resolve(a.text),
      body: {getReader() { let sent = false; return {read: () => Promise.resolve(sent ? {done: true} : (sent = true, {done: false, value: new Uint8Array(body)})),
        cancel: () => Promise.resolve()}; }}};
    return a.delay ? new Promise(r => setTimeout(() => r(answer), a.delay)) : Promise.resolve(answer);
  };
}

function setup(answers) {
  const calls = [];
  const D = load({fetch: fakeFetch(answers || {}, calls), AbortController}, profile);
  D.STATE.reports = {};
  D.REPORT_SOURCES.main.snapshot = D.parseReportXml(mainXml);
  D.REPORT_SOURCES.sqlissued.snapshot = D.REPORT_SOURCES.sqlissued.parse(issuedXml('since=2026-11-01'), 'test');
  return {D, calls};
}

test('the product registers no scoped source and no sourced detail section', () => {
  const D = load();
  assert.deepEqual(Object.keys(D.SCOPED_SOURCES), []);
  assert.equal(D.DETAIL_SECTIONS.some(s => s.source), false);
});

test('Q5: the canonical request matches the server (order, defaults, normalizing, encoding)', () => {
  const {D} = setup();
  assert.equal(D.scopedQuery('sqlsyn_events', {record: ' bld-2099-00001 '}), 'limit=3&record=' + P1);
  assert.equal(D.scopedQuery('sqlsyn_events', {record: P1, limit: '007'}), 'limit=7&record=' + P1);
  assert.equal(D.scopeKey('sqlsyn_events', {record: P1}), 'sqlsyn_events|1|limit=3&record=' + P1);
  // urllib.parse.quote(safe="") encodes !'()* too.
  assert.equal(D.scopedQuery('sqlsyn_events', {record: P1, after: 'ab_c-1'}), 'limit=3&record=' + P1 + '&after=ab_c-1');
  for (const bad of [{}, {record: 'BLD 1'}, {record: P1, limit: '0'}, {record: P1, colour: 'x'}, {record: P1, after: 'a=b'}]) {
    assert.throws(() => D.scopedQuery('sqlsyn_events', bad));
  }
  assert.equal(D.scopedParamValue({name: 'd', type: 'date'}, '2028-02-29'), '2028-02-29');
  assert.throws(() => D.scopedParamValue({name: 'd', type: 'date'}, '2027-02-29'));
  assert.equal(D.scopedParamValue({name: 't', type: 'text', max_len: 10}, ' Café '), 'Café');
});

test('Q5: identical requests share one fetch; different requests never share an answer', async () => {
  const q1 = 'limit=3&record=' + P1, q2 = 'limit=3&record=BLD-2099-00002';
  const {D, calls} = setup({
    ['/db/sqlsyn_events.xml?' + q1]: {status: 200, delay: 20, text: eventsXml(q1, [[P1, '001', '2026-11-03T09:00:00', 'Passed']])},
    ['/db/sqlsyn_events.xml?' + q2]: eventsXml(q2, [['BLD-2099-00002', '001']]),
  });
  const [a, b] = await Promise.all([D.scopedFetch('sqlsyn_events', {record: P1}), D.scopedFetch('sqlsyn_events', {record: P1.toLowerCase()})]);
  assert.equal(a, b);
  assert.equal(calls.length, 1);
  const c = await D.scopedFetch('sqlsyn_events', {record: 'BLD-2099-00002'});
  assert.notEqual(c.key, a.key);
  assert.equal(c.rows[0].RecordID, 'BLD-2099-00002');
  await D.scopedFetch('sqlsyn_events', {record: P1});
  assert.equal(calls.length, 2, 'cached');
});

test('Q5: a failed or mismatched request never shows another request\'s answer', async () => {
  const q1 = 'limit=3&record=' + P1, q2 = 'limit=3&record=BLD-2099-00002', q3 = 'limit=3&record=BLD-2099-00003';
  const {D} = setup({
    ['/db/sqlsyn_events.xml?' + q1]: eventsXml(q1, [[P1, '001']]),
    ['/db/sqlsyn_events.xml?' + q2]: {status: 500, text: 'Database: the synthetic events query failed.'},
    ['/db/sqlsyn_events.xml?' + q3]: eventsXml(q1, [[P1, '001']]),        // answers record 1 for record 3
  });
  const a = await D.scopedFetch('sqlsyn_events', {record: P1});
  await assert.rejects(D.scopedFetch('sqlsyn_events', {record: 'BLD-2099-00002'}), /HTTP 500/);
  await assert.rejects(D.scopedFetch('sqlsyn_events', {record: 'BLD-2099-00003'}), /answered a different request/);
  assert.deepEqual(Array.from(D.SCOPED_CACHE.entries.keys()), [a.key]);
});

test('Q5: the cache is bounded by entries and by bytes, least recently used first', async () => {
  const answers = {};
  for (let n = 1; n <= 5; n++) {
    const q = 'limit=3&record=BLD-2099-0000' + n;
    answers['/db/sqlsyn_events.xml?' + q] = eventsXml(q, [['BLD-2099-0000' + n, '001']]);
  }
  const {D} = setup(answers);
  D.SCOPED_CACHE.maxEntries = 3;
  for (let n = 1; n <= 5; n++) await D.scopedFetch('sqlsyn_events', {record: 'BLD-2099-0000' + n});
  assert.equal(D.SCOPED_CACHE.entries.size, 3);
  assert.ok(!Array.from(D.SCOPED_CACHE.entries.keys()).some(k => /0000[12]$/.test(k)));
  D.SCOPED_CACHE.maxBytes = 1;
  await D.scopedFetch('sqlsyn_events', {record: 'BLD-2099-00001'});
  assert.equal(D.SCOPED_CACHE.entries.size, 1);
  assert.ok(D.SCOPED_CACHE.bytes > 0);
});

test('Q5: a downloaded answer fills only the request it names; one without a scope is refused', () => {
  const {D} = setup();
  const q1 = 'limit=3&record=' + P1;
  const e = D.scopedImport('sqlsyn_events', eventsXml(q1, [[P1, '001']]), 'events.xml');
  assert.equal(e.key, D.scopeKey('sqlsyn_events', {record: P1}));
  assert.equal(e.source, 'file');
  assert.equal(D.SCOPED_CACHE.entries.has(D.scopeKey('sqlsyn_events', {record: 'BLD-2099-00002'})), false);
  const unscoped = eventsXml(q1, []).replace(/ DashboardScope="[^"]*"/, '');
  assert.throws(() => D.scopedImport('sqlsyn_events', unscoped, 'events.xml'), /does not say which request/);
  assert.throws(() => D.scopedImport('sqlsyn_events', eventsXml('record=X&colour=1', []), 'e.xml'));
});

test('Q4: zero-review issued records reach two views with independent membership', () => {
  const {D} = setup();
  const data = D.combineReports();
  const records = Array.from(data.permits.values());
  const p1 = data.permits.get(P1), p3 = data.permits.get('ZON-2099-00003'), p4 = data.permits.get('BLD-2099-00004');
  for (const p of [p1, p3, p4]) {
    assert.equal(D.recordListed(p), false, 'not a review record');
    assert.equal(D.recordLifecycle(p).state, 'issued');
    assert.equal(D.permitInReviewType(p, 'sqi'), true);
    for (const rt of ['plan', 'zon', 'sign', 'hist', 'issue', 'noreview']) assert.equal(D.permitInReviewType(p, rt), false, rt);
  }
  assert.equal(D.permitInReviewType(p1, 'sqib'), true);
  assert.equal(D.permitInReviewType(p3, 'sqib'), false);
  assert.equal(D.permitInReviewType(p4, 'sqib'), false, 'an unknown kind is not assumed');
  assert.equal(Array.from(D.reviewTasks(p1, 'sqi')).length, 1);
  assert.equal(D.reviewTasks(p1, 'plan').length || 0, 0, 'no review task invented');
  // Review records are unchanged.
  const review = records.filter(p => !p.has_sqi);
  assert.ok(review.length > 0);
  for (const r of review) assert.equal(D.permitInReviewType(r, 'sqi'), false);
});

test('Q4: a list answer for another scope is not this list', () => {
  const {D} = setup();
  assert.throws(() => D.REPORT_SOURCES.sqlissued.parse(issuedXml('since=2026-12-01'), 'file'), /different request/);
  assert.throws(() => D.REPORT_SOURCES.sqlissued.parse(issuedXml(null), 'file'), /different request/);
});

test('Q4: detail rows become typed subjects on their own holder: duplicates, order and unknowns', () => {
  const {D} = setup();
  const p1 = D.combineReports().permits.get(P1);
  const section = D.DETAIL_SECTIONS.find(s => s.id === 'sqlevents');
  const rows = [
    {RecordID: P1, Seq: '002', EventType: 'Example Check 2', EventDate: '2026-11-04T14:00:00'},
    {RecordID: P1, Seq: '001', EventType: 'Example Check 1', EventDate: '2026-11-04T09:00:00', Result: 'Passed'},
    {RecordID: P1, Seq: '001', EventType: 'Example Check 1', EventDate: '2026-11-04T09:00:00', Result: 'Passed'},
    {RecordID: P1, Seq: '003', EventType: 'Example Check 3'},
    {RecordID: 'BLD-2099-00009', Seq: '001', EventType: 'Someone else'},
  ];
  const html = section.html(p1, {rows});
  const reversed = section.html(p1, {rows: rows.slice().reverse()});
  assert.equal(html, reversed, 'arrival order does not matter');
  assert.deepEqual([...html.matchAll(/data-event="([^"]+)"/g)].map(m => m[1]), [P1 + '/001', P1 + '/002', P1 + '/003']);
  assert.match(html, /Example Check 2 · result not reported/);
  assert.match(html, /Example Check 3 · result not reported · date not reported/);
  assert.doesNotMatch(html, /Someone else/);
  assert.equal(p1.subjects, undefined, 'the record itself is untouched');
  assert.match(section.html(p1, {rows: []}), /does not mean none are required/);
});

test('Q5: details draw a placeholder until loaded, then rows with honest coverage', async () => {
  const q1 = 'limit=3&record=' + P1;
  const {D} = setup({['/db/sqlsyn_events.xml?' + q1]: eventsXml(q1, [[P1, '001'], [P1, '002'], [P1, '003']], 'CURSOR1')});
  const p1 = D.combineReports().permits.get(P1);
  const before = D.detailSectionsHtml(p1);
  assert.match(before, /data-scoped-key="sqlsyn_events\|1\|limit=3&amp;record=BLD-2099-00001"/);
  assert.match(before, /Loading/);
  await D.scopedFetch('sqlsyn_events', {record: P1});
  const after = D.detailSectionsHtml(p1);
  assert.match(after, /Showing the first 3; more exist \(total not known\)/);
  assert.match(after, /data-scoped-more/);
  const view = D.scopedView({pages: [{rows: [{}], nextCursor: null, fetchedAt: new Date(), freshness: 'live', source: 'server'}]});
  assert.equal(view.complete, true);
  assert.match(D.scopedCoverageHtml(null, view), /All 1 row for this permit/);
});

test('Q5: a newer answer format is refused', async () => {
  const q1 = 'limit=3&record=' + P1;
  const {D} = setup({['/db/sqlsyn_events.xml?' + q1]: {status: 200, text: eventsXml(q1, []), headers: {'X-Dashboard-Schema': '2'}}});
  await assert.rejects(D.scopedFetch('sqlsyn_events', {record: P1}), /newer format/);
});

test('Q5: loaded detail pages are forgotten with their cache entry, then loaded again', async () => {
  const q1 = 'limit=3&record=' + P1;
  const {D, calls} = setup({['/db/sqlsyn_events.xml?' + q1]: eventsXml(q1, [[P1, '001']])});
  const p1 = D.combineReports().permits.get(P1);
  await D.scopedFetch('sqlsyn_events', {record: P1});
  assert.match(D.detailSectionsHtml(p1), /All 1 row/);
  D.SCOPED_CACHE.entries.clear(); D.SCOPED_CACHE.bytes = 0;
  assert.match(D.detailSectionsHtml(p1), /Loading/);
  await D.scopedFetch('sqlsyn_events', {record: P1});
  assert.equal(calls.length, 2);
});
