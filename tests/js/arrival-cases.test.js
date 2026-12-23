"use strict";
// DV6: inspection arrival decisions on the page. The answers are the
// server's own (tools/make_arrival_cases.py runs ROUTE_DAY_SQL and
// INSPECTION_ACTUALS_SQL on SQLite and the server's arrival runtime over
// them); the expectations in arrival_cases.json are written by hand from the
// documented rules and the hand-written model. Synthetic values only.
// Replay: ARRIVAL_CASE=P4 ARRIVAL_CASE_SEED=7 node --test tests/js/arrival-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const FIX = path.join(__dirname, '../fixtures');
const DOC = JSON.parse(fs.readFileSync(path.join(FIX, 'arrival_cases.json'), 'utf8'));
const TODAY = JSON.parse(fs.readFileSync(path.join(FIX, 'arrival_cases_today.json'), 'utf8'));
const REVIEW = JSON.parse(fs.readFileSync(path.join(FIX, 'arrival_cases_review.json'), 'utf8'));
const E = DOC.expected[0];
const ONLY = process.env.ARRIVAL_CASE || '';
const SEEDS = [1, 2, 3, 4, 5].concat(process.env.ARRIVAL_CASE_SEED ? [Number(process.env.ARRIVAL_CASE_SEED)] : []);
const NOW = Date.parse(E.fetched) + 60000;
let writes = null;
const storage = {getItem: () => null, removeItem() {}, setItem(k) { if (writes) writes.push(k); }};
const D = load({localStorage: storage, sessionStorage: storage});
const copy = (o) => JSON.parse(JSON.stringify(o));

// {inspection id: {cid, key, want}} for the inspections on today's board.
function expectations(field) {
  const out = {};
  DOC.cases.forEach((c) => {
    Object.keys(c.expect).forEach((id) => {
      if (field in c.expect[id]) out[id] = {cid: c.id, key: c.key.concat([id]).join('|'), want: c.expect[id], record: c.record};
    });
  });
  return out;
}
const BOARD_CASES = expectations('listed');

function envOf(obj) {
  const r = D.parseArrivalEnvelope(copy(obj), E.day);
  assert.ok(r.ok, r.problem);
  return r.env;
}

// Each listed inspection's copy-list row, by inspection id.
function rowsById(obj) {
  const env = envOf(obj);
  const trust = D.arrivalTrust(env, NOW, E.day);
  const board = D.arrivalBoard(env, {});
  board.attention = D.arrivalAttention(env);
  const rows = D.arrivalCopyRows(board, trust);
  const order = [];
  board.groups.forEach((g) => g.stops.forEach((s) => order.push(s.key)));
  board.unassigned.stops.forEach((s) => order.push(s.key));
  const out = {};
  order.forEach((key, i) => { out[key.split('|').pop()] = {row: rows[i], key: key}; });
  return {env, trust, board, out, order};
}

const COL = Object.fromEntries(D.ARRIVAL_COPY_COLUMNS.map((c, i) => [c, i]));

// Every difference between the page and the hand expectations (one case
// with ARRIVAL_CASE; the tests that change a fact always compare every case).
function compare(obj, only = ONLY) {
  const problems = [];
  const {trust, board, out} = rowsById(obj);
  if (!trust.showTimes) problems.push('times not shown');
  Object.entries(BOARD_CASES).forEach(([id, {cid, key, want, record}]) => {
    if (only && cid !== only) return;
    const got = out[id];
    if (!want.listed) {
      if (got) problems.push(cid + ' ' + key + ': unexpectedly on the board');
      return;
    }
    if (!got) { problems.push(cid + ' ' + key + ': not on the board'); return; }
    if (got.key !== key) problems.push(cid + ' ' + key + ': a different parent ' + got.key);
    const r = got.row;
    const actual = {route: r[COL.Inspector], position: r[COL.Order] === '' ? null : r[COL.Order],
      projected: r[COL['Projected Arrival']] || null, entered: r[COL['Actual Arrival']] || null,
      note: r[COL.Notes] || null, address: r[COL['Site Address']] || null, record: r[COL['Permit Number']]};
    const route = want.route ? E.routes[want.route].name : 'Unassigned';
    const expect = {route, position: want.position, projected: want.projected, entered: want.entered,
      note: want.note, address: want.address, record};
    Object.keys(expect).forEach((f) => {
      if (expect[f] !== actual[f]) problems.push(cid + ' ' + key + ': ' + f + ' expected ' + JSON.stringify(expect[f]) + ', got ' + JSON.stringify(actual[f]));
    });
    if (want.status && r[COL.Status] !== want.status) problems.push(cid + ' ' + key + ': status ' + r[COL.Status]);
  });
  if (only) return problems;
  if (board.counts.inspections !== E.counts.stops) problems.push('inspections ' + board.counts.inspections);
  if (board.counts.permits !== E.counts.permits) problems.push('permits ' + board.counts.permits);
  if (board.counts.unassigned !== E.counts.unassigned) problems.push('unassigned ' + board.counts.unassigned);
  return problems;
}

test('every inspection on the board matches the hand expectations by full key', () => {
  assert.deepEqual(compare(TODAY), []);
});

test('each route lists its stops in route order, cleared results first', () => {
  const {board} = rowsById(TODAY);
  const groups = Object.fromEntries(board.groups.map((g) => [g.id, g]));
  Object.entries(E.routes).forEach(([who, want]) => {
    const g = groups[who];
    assert.ok(g, who);
    assert.deepEqual(g.stops.map((s) => s.key.split('|').pop()), want.stops, who);
    assert.equal(g.state, want.state, who);
    assert.equal(g.permits, want.permits, who);
    assert.equal(g.label, want.name, who);
  });
  // Groups by the inspector's category (CONFIG.ARRIVALS.GROUP_ORDER), then name, then code.
  assert.deepEqual(board.groups.map((g) => g.id),
    ['BIZCL', 'BIZNA', 'BIZEV', 'BIZLT', 'BIZOU', 'BIZPA', 'BIZTI', 'EIZXX', 'BIZSL']);
});

test('the notes say why a stop has no time, how it was moved and what is cleared', () => {
  const {out} = rowsById(TODAY);
  const note = (id) => out[id].row[COL['Projection Note']];
  assert.match(note('2302'), /Resulted; route order cleared in Accela/);
  assert.match(note('1103'), /Projected from the latest entered result/);
  assert.match(note('1105'), /No result entered yet/);
  assert.match(note('5001'), /times may swap/);
  assert.match(note('5002'), /times may swap/);
  assert.doesNotMatch(note('5004'), /times may swap/, 'one address, one visit: no tie note');
  ['5101', '5103', '6101', '6102', '7101', '7201'].forEach((id) => assert.notEqual(note(id), '', id));
});

test('Needs attention: unassigned, and a stop before a later finished one', () => {
  const env = envOf(TODAY);
  const attention = D.arrivalAttention(env);
  const got = Object.keys(attention).map((k) => k.split('|').pop() + ':' + attention[k].join(',')).sort();
  // Q1 has no inspector. P1 comes before P2, which has a result. S1 and S2
  // come before S3, whose result was entered (even though its time could not
  // be read). Cleared results have no place, so they flag nothing.
  assert.deepEqual(got, ['1105:no_result', '2101:no_result', '2102:no_result', '7201:unassigned']);
  // Without a read of entered results, only the unassigned stop is claimed.
  const unread = copy(TODAY);
  unread.entered_results = {state: 'not_read'};
  assert.deepEqual(Object.keys(D.arrivalAttention(envOf(unread))).map((k) => k.split('|').pop()), ['7201']);
});

test('record and inspection counts stay apart, and reading writes nothing', () => {
  writes = [];
  const {board} = rowsById(TODAY);
  assert.equal(board.counts.inspections, 32);
  assert.equal(board.counts.permits, 32);
  const groups = Object.fromEntries(board.groups.map((g) => [g.id, g]));
  assert.equal(groups.BIZPA.total, 7);
  assert.equal(groups.BIZPA.done, 1);
  assert.equal(groups.BIZCL.done, 2);
  assert.deepEqual(writes, []);
  writes = null;
});

test('shuffled stops and routes give the same board', () => {
  const base = rowsById(TODAY);
  for (const seed of SEEDS) {
    const shuffled = copy(TODAY);
    let s = (seed >>> 0) % 2147483646 + 1;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (const items of [shuffled.stops, shuffled.routes]) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
    }
    const got = rowsById(shuffled);
    assert.deepEqual(got.order, base.order, 'seed ' + seed);
    assert.deepEqual(compare(shuffled), [], 'seed ' + seed + '; replay: ARRIVAL_CASE_SEED=' + seed);
  }
});

test('a changed fact is reported with its case, then restored', () => {
  const changed = copy(TODAY);
  const p4 = changed.stops.find((s) => s.inspection_id === '1102');
  p4.prediction.projected = '9:56 AM';
  const problems = compare(changed, '');
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /^P4 MADISON\|99ARR\|00000\|00004\|1102: projected expected "9:46 AM", got "9:56 AM"$/);
  assert.deepEqual(compare(TODAY, ''), []);
});

test('a paired swap is caught on both stops; swapped parents are refused', () => {
  const swapped = copy(TODAY);
  const a = swapped.stops.find((s) => s.inspection_id === '1102');
  const b = swapped.stops.find((s) => s.inspection_id === '1104');
  [a.prediction, b.prediction] = [b.prediction, a.prediction];
  const problems = compare(swapped, '');
  assert.equal(problems.length, 2, problems.join('\n'));
  assert.match(problems[0] + problems[1], /P4 .*projected expected "9:46 AM", got "10:26 AM"/);
  assert.match(problems[0] + problems[1], /P5 .*projected expected "10:26 AM", got "9:46 AM"/);
  // Two permits at one address: a parent moved to the other's stop no
  // longer matches its key, and the reader refuses the whole answer.
  const crossed = copy(TODAY);
  const p2 = crossed.stops.find((s) => s.inspection_id === '1101');
  const p3 = crossed.stops.find((s) => s.inspection_id === '1103');
  [p2.parent, p3.parent] = [p3.parent, p2.parent];
  assert.equal(D.parseArrivalEnvelope(crossed, E.day).ok, false);
});

test('another day, a foreign answer and a malformed one are refused', () => {
  assert.equal(D.parseArrivalEnvelope(copy(TODAY), E.prior).ok, false);
  const foreign = copy(TODAY);
  foreign.format = 'DashboardRouteDay';
  assert.equal(D.parseArrivalEnvelope(foreign, E.day).ok, false);
  const broken = copy(TODAY);
  delete broken.stops[0].key;
  assert.equal(D.parseArrivalEnvelope(broken, E.day).ok, false);
  const twice = copy(TODAY);
  twice.stops.push(copy(twice.stops[0]));
  assert.equal(D.parseArrivalEnvelope(twice, E.day).ok, false);
});

test('Madison dates follow the US daylight-time rule', () => {
  E.dates.forEach(([utc, day]) => assert.equal(D.chicagoDateIso(new Date(utc)), day, utc));
});

test("the earlier day's results match on the same parent", () => {
  const r = D.parseArrivalReview(copy(REVIEW), E.prior);
  assert.ok(r.ok, r.problem);
  const rows = D.arrivalReviewCopyRows(r.review, {});
  const cols = Object.fromEntries(D.ARRIVAL_REVIEW_COPY_COLUMNS.map((c, i) => [c, i]));
  const got = rows.map((row) => [row[cols['Permit Number']], row[cols['Within / Outside']],
    row[cols['Difference (Actual - Projected, min)']], row[cols['Inspection Type']]].join(' | ')).sort();
  // D-23: R3, R5 and R6 lost their times with the route's cleared orders;
  // R1 was entered before every cleared stop and is still compared.
  const gone = 'No projection: Accela cleared the route order of other stops on this route';
  assert.deepEqual(got, [
    'BLDNRC-2099-00007 | No result entered |  | Rough',
    'BLDNRC-2099-00086 | No result entered |  | Rough',
    'BLDNRC-2099-00091 | Within | 10 | Rough',
    'BLDNRC-2099-00092 | No projection |  | Rough',
    'BLDNRC-2099-00093 | No result entered; ' + gone + ' |  | Rough',
    'BLDNRC-2099-00094 | No projection |  | Final',
    'BLDNRC-2099-00095 | ' + gone + ' |  | Final (was Rough)',
    'BLDNRC-2099-00096 | No projection |  | Final',
    'BLDNRC-2099-00096 | No result entered; ' + gone + ' |  | Rough',
  ]);
});
