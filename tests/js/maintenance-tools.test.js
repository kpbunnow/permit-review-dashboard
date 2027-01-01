"use strict";
// FND-01: the maintenance tools must not say that all is well when they could not
// know. The tools themselves are run by hand (docs/maintenance/).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), {spawnSync} = require('node:child_process');
const C = require('../../tools/compare_releases.cjs');
const E = require('../../tools/endurance.cjs');
const M = require('../../tools/mutation_check.cjs');
const ROOT = path.join(__dirname, '../..');

// ---- compare_releases.cjs --------------------------------------------------
const screen = (row, more) => ({screens: {'bcr/issue': Object.assign({rows: [row], countbar: '1 permit', list: [['TEST-2099-0001', 'Pat Example', row]]}, more)}});
const found = (a, b) => C.compare(screen(a), screen(b)).map(d => d.what);

test('compare: money, quantities, dates, numbers and status words are never taken for a version', () => {
  for (const [a, b] of [['Balance due $25.00', 'Balance due $0.00'], ['Balance due $25.00', 'Balance due $95.00'], ['Balance due $25.00', 'Balance due $25.01'],
    ['2.50 acres', '3.50 acres'], ['Version 1.00 of the plan', 'Version 2.00 of the plan'], ['Issued 12/01/2026', 'Issued 12/02/2026'],
    ['BLDNRI-2099-0001', 'BLDNRI-2099-0002'], ['Ready To Issue', 'Balance Due']]) {
    assert.deepEqual(found(a, b), ['row 1', 'record TEST-2099-0001'], a + ' / ' + b);
    assert.deepEqual(found(a, a), []);
  }
  // Also outside the rows: a card or a line with money or a count.
  const line = (a, b) => C.compare(screen('x', {cardsArea: a}), screen('x', {cardsArea: b})).length;
  assert.equal(line('Balance due $25.00', 'Balance due $95.00'), 1);
  assert.equal(line('1.25 days', '1.75 days'), 1);
});

test('compare: only a number that is named as the version may differ', () => {
  const line = (a, b) => C.compare(screen('x', {genTimeMeta: a}), screen('x', {genTimeMeta: b})).length;
  assert.equal(line('Dashboard Version 7.96', 'Dashboard Version 7.97'), 0);
  assert.equal(line('v7.96, 4 permits', 'v7.97, 4 permits'), 0);
  assert.equal(line('v7.96, 4 permits', 'v7.97, 5 permits'), 1);
  assert.equal(line('7.96', '7.97'), 1);
});

test('compare: a record outside the drawn rows is missed by the rows and found in the list', () => {
  const page = list => ({screens: {'bcr/issued': {rows: ['first'], list}}});
  const all = [['A', 'Ready'], ['B', 'Waiting'], ['C', 'Ready']], whats = (a, b) => C.compare(page(a), page(b)).map(d => d.what);
  assert.deepEqual(whats(all, all), []);
  assert.deepEqual(whats(all, [all[0], all[2]]), ['record B']);
  assert.deepEqual(whats(all, [all[0], ['B', 'Ready'], all[2]]), ['record B']);
  assert.deepEqual(whats(all, all.concat([all[2]])), ['record C'], 'a record listed twice');
  assert.deepEqual(whats(all, [all[1], all[0], all[2]]), ['order of the records']);
  const none = {screens: {'bcr/issued': {rows: ['first']}}};
  assert.deepEqual(C.compare(page(all), none).map(d => d.what), ['complete list not compared']);
  assert.deepEqual(C.compare(none, none).map(d => d.what), ['complete list not compared'], 'also when neither page gives it');
  const panel = {screens: {'act/co': {rows: [], panel: 'Nothing'}}};
  assert.deepEqual(C.compare(panel, panel), [], 'a page without a list is compared by its text');
});

test('compare: the page still has what the tool watches', () => {
  assert.match(C.instrument(path.join(ROOT, 'Permit_Review_Dashboard.html')), /window\.__compareList = function completeList/);
  const html = fs.readFileSync(path.join(ROOT, 'Permit_Review_Dashboard.html'), 'utf8'), made = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/SOURCE_MANIFEST.json'), 'utf8')).database_views;
  for (const url of Object.keys(C.ANSWERS)) { const v = made[(/^\/db\/(\w+)\.xml$/.exec(url) || [])[1]]; if (v) assert.equal(C.schemaOf(html, url), String(v.schema), url); }
  assert.throws(() => C.instrument(path.join(ROOT, 'README.md')), /not a dashboard page/);
});

// ---- endurance.cjs ---------------------------------------------------------
const reading = (i, more) => Object.assign({cycle: (i + 1) * E.CHECK, heapMB: 8, nodes: 3000, listeners: 165, timers: 1, storageKB: 16, requests: 0, repeatedRows: 0}, more);
const long = (n, f) => Array.from({length: n}, (_, i) => reading(i, f && f(i)));
const judge = (readings, more, functional) => E.judge(Object.assign({readings, errors: [], differences: [], asked: readings.length * E.CHECK, completed: readings.length * E.CHECK, stopped: ''}, more), functional);

test('endurance: the cycles needed follow from how often it reads and the warm-up, and the default has them', () => {
  assert.equal(E.trend(Array(E.MIN_READINGS).fill(1), 1).enough, true);
  assert.equal(E.trend(Array(E.MIN_READINGS - 1).fill(1), 1).enough, false);
  assert.equal(E.MIN_CYCLES, E.MIN_READINGS * E.CHECK);
  assert.equal(judge(long(Math.floor(E.DEFAULT_CYCLES / E.CHECK))).verdict, 'PASSED');
});

test('endurance: level use passes, growing use does not', () => {
  const level = judge(long(E.MIN_READINGS));
  assert.deepEqual([level.verdict, level.functional, level.resources, level.exit], ['PASSED', 'passed', 'level', 0]);
  for (const [k, step] of [['heapMB', 1], ['nodes', 300], ['listeners', 40], ['timers', 2], ['storageKB', 15]]) {
    const r = judge(long(12, i => ({[k]: 10 + i * step})));
    assert.deepEqual([r.functional, r.resources, r.exit, r.problems], ['passed', 'grow', 1, [k + ' grows']]);
  }
});

test('endurance: too few readings or a run that stopped is never a pass', () => {
  // A value that was not read is not a level one.
  for (const bad of [undefined, NaN]) {
    const r = judge(long(12, () => ({nodes: bad})));
    assert.equal(r.exit, 2); assert.equal(r.resources, 'not judged'); assert.match(r.missing.join(), /not measured: nodes/);
  }
  const few = judge(long(E.MIN_READINGS - 1, i => ({heapMB: 8 + i * 5})));
  assert.deepEqual([few.verdict, few.functional, few.resources, few.exit], ['INCOMPLETE', 'passed', 'not judged', 2]);
  assert.match(few.missing[0], /growth not judged: 7 readings, 8 are needed \(32 cycles\)/);
  const asked = judge(long(3), {}, true);
  assert.deepEqual([asked.verdict, asked.exit], ['FUNCTIONAL CHECKS PASSED, growth not judged', 0]);
  const stopped = judge(long(9), {asked: 60, completed: 37, stopped: 'Timeout 20000ms exceeded.'});
  assert.deepEqual([stopped.verdict, stopped.functional, stopped.exit], ['INCOMPLETE', 'incomplete', 2]);
  assert.match(stopped.missing[0], /stopped in cycle 38: Timeout/);
  assert.equal(judge(long(9), {asked: 60}).exit, 2);
  assert.equal(judge([], {asked: 3, completed: 3}, true).exit, 2, 'nothing was compared');
});

test('endurance: a failure that recovered is no problem; an open request, a repeated record and a difference are', () => {
  // The reports fail in most cycles; only what is left after they answer again counts.
  assert.equal(judge(long(9)).exit, 0);
  assert.deepEqual(judge(long(9, i => i === 4 ? {requests: 1} : {})).problems, ['a request stayed open']);
  assert.deepEqual(judge(long(9, i => i === 4 ? {repeatedRows: 1} : {})).problems, ['a record is listed twice']);
  assert.equal(judge(long(9), {differences: [{}]}).functional, 'failed');
  assert.equal(judge(long(9), {errors: [{}]}).exit, 1);
  assert.equal(judge(long(2), {errors: [{}]}).verdict, 'PROBLEMS', 'a fault is not hidden by too few readings');
});

test('endurance: its own counting of timers does not grow, and counts only what goes through it', () => {
  let next = 0; const due = new Map();
  const w = {setTimeout: f => { due.set(++next, f); return next; }, clearTimeout: id => due.delete(id), setInterval: f => { due.set(++next, f); return next; }, clearInterval: id => due.delete(id)};
  const tap = E.tapTimers(w);
  let ran = 0;
  for (let i = 0; i < 5000; i++) { tap.setTimeout(() => ran++, 0); if (i % 2) tap.clearTimeout(next); }
  w.setTimeout(() => {}, 0);                                   // Playwright's or the tool's own
  for (const [id, f] of Array.from(due)) { due.delete(id); f(); }
  assert.deepEqual([tap.open.size, ran], [0, 2500]);
  const id = tap.setInterval(() => {}, 1); assert.equal(tap.open.size, 1); tap.clearInterval(id); assert.equal(tap.open.size, 0);
  tap.setInterval(() => {}, 1); assert.equal(tap.open.size, 1, 'a timer that is left open is counted');
});

// ---- mutation_check.cjs ----------------------------------------------------
test('mutation: every entry names one place in the code and tests that exist', () => {
  assert.deepEqual(M.problems(M.MUTANTS, []), []);
});

test('mutation: wrong entries and ids are refused before anything runs', () => {
  const ok = ['a', '59-issuance.js', 'function issuanceReasons(e){', 'x', ['issuance']], bad = (change, ids) => M.problems([ok.map((v, i) => i in change ? change[i] : v)], ids || []);
  assert.deepEqual(bad({}), []);
  assert.match(bad({}, ['b'])[0], /b: no such mistake/);
  assert.match(bad({1: 'none.js'})[0], /src\/js\/none\.js is missing/);
  assert.match(bad({2: 'not in the file'})[0], /0 times, not once/);
  assert.match(bad({2: 'var '})[0], /times, not once/);
  assert.match(bad({3: ok[2]})[0], /same as the right text/);
  assert.match(bad({4: []})[0], /no tests are named/);
  assert.match(bad({4: ['issuance', 'issued-rows']})[0], /issued-rows\.test\.js is missing/);
  assert.match(M.problems([ok, ok], [])[0], /used twice/);
  assert.equal(M.problems([], []).length, 1);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/mutation_check.cjs'), 'no-such-id'], {encoding: 'utf8'});
  assert.equal(r.status, 2); assert.match(r.stderr, /Nothing was run/);
});

test('mutation: only a named test that ran and failed is a detection', () => {
  const js = (out, more) => M.verdict(Object.assign({code: 0, signal: null, error: '', out}, more), false)[0];
  const py = (out, more) => M.verdict(Object.assign({code: 0, signal: null, error: '', out}, more), true)[0];
  assert.equal(js('not ok 3 - the balance\n# tests 9\n', {code: 1}), 'detected');
  assert.equal(js('ok 1 - the balance\n# tests 9\n'), 'passed');
  assert.equal(js('# tests 0\n'), 'NO COVERAGE');
  assert.equal(js('not ok 1 - /tmp/x/tests/js/issuance.test.js\n# tests 1\n', {code: 1}), 'INFRASTRUCTURE');
  assert.equal(js("SyntaxError: Unexpected token '}'\nnot ok 1 - a\n# tests 9\n", {code: 1}), 'INVALID');
  assert.equal(js('', {code: 1, error: 'ENOENT'}), 'INFRASTRUCTURE');
  assert.equal(js('not ok 3 - the balance\n# tests 9\n', {code: 1, signal: 'SIGTERM'}), 'INFRASTRUCTURE');
  assert.equal(js('out of memory', {code: 134}), 'INFRASTRUCTURE');
  assert.equal(py('FAIL: test_fee (tests.test_co_cases.X.test_fee)\nRan 8 tests in 1s\n', {code: 1}), 'detected');
  assert.equal(py('ERROR: tests.test_none (unittest.loader._FailedTest.tests.test_none)\nRan 1 test in 0s\n', {code: 1}), 'INFRASTRUCTURE');
  assert.equal(py('ERROR: setUpClass (tests.test_x.X)\nRan 0 tests in 0s\n', {code: 1}), 'INFRASTRUCTURE');
  assert.equal(py('Ran 0 tests in 0s\n\nNO TESTS RAN\n', {code: 5}), 'NO COVERAGE');
  assert.equal(py('Ran 8 tests in 1s\n\nOK\n'), 'passed');
});

test('mutation: anything but a detection for every mistake ends with a failure', () => {
  assert.equal(M.exitCode([['a', 'detected']], 1), 0);
  for (const kind of ['SURVIVED', 'INVALID', 'NO COVERAGE', 'INFRASTRUCTURE']) assert.equal(M.exitCode([['a', 'detected'], ['b', kind]], 2), 1, kind);
  assert.equal(M.exitCode([['a', 'detected']], 2), 1, 'one was not run');
  assert.equal(M.exitCode([], 0), 1);
});
