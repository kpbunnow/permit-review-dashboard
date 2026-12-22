"use strict";
// DV6: repeated reads through one day, and days beside a weekend clock
// change or a city closure, on the page. tests/fixtures/arrival_cases_days.json
// (tools/make_arrival_cases.py, day_reads) holds each read's hand-written
// expectations and the server's own answers. Synthetic values only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const DOC = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/arrival_cases_days.json'), 'utf8'));
const D = load({});
const READS = Object.fromEntries(DOC.reads.map((r) => [r.expected.id, r]));
const COL = Object.fromEntries(D.ARRIVAL_COPY_COLUMNS.map((c, i) => [c, i]));
const REVIEW_COL = Object.fromEntries(D.ARRIVAL_REVIEW_COPY_COLUMNS.map((c, i) => [c, i]));
const copy = (o) => JSON.parse(JSON.stringify(o));
const id = (key) => key.split('|').pop();

function view(read, opts) {
  const e = read.expected, now = Date.parse(e.at);
  assert.equal(D.chicagoDateIso(new Date(now)), e.day, e.id);
  const parsed = D.parseArrivalEnvelope(copy(read.today), e.day);
  assert.ok(parsed.ok, e.id + ': ' + parsed.problem);
  const trust = D.arrivalTrust(parsed.env, now, e.day);
  const board = D.arrivalBoard(parsed.env, opts || {});
  return {e, now, env: parsed.env, trust, board};
}

test('each read of a changing day shows the hand-written board', () => {
  for (const read of DOC.reads) {
    const {e, env, trust, board} = view(read);
    assert.equal(trust.stale, false, e.id);
    assert.equal(trust.showTimes, true, e.id);
    assert.deepEqual(Object.fromEntries(board.groups.map((g) => [g.id, g.stops.map((s) => id(s.key))])), e.routes, e.id);
    assert.equal(board.counts.inspections, Object.keys(e.stops).length, e.id);
    assert.equal(board.unassigned.total, 0, e.id);
    const rows = D.arrivalCopyRows(board, trust);
    const keys = [].concat(...board.groups.map((g) => g.stops.map((s) => id(s.key))));
    keys.forEach((k, i) => {
      const want = e.stops[k], row = rows[i], where = e.id + ' ' + k;
      assert.equal(row[COL['Permit Number']], e.records[k], where);
      assert.equal(row[COL['Projected Arrival']], want.projected || '', where);
      assert.equal(row[COL['Actual Arrival']], want.entered || '', where);
      const note = row[COL['Projection Note']];
      assert.equal(/Projected from the latest entered result/.test(note), want.progress === 'updated', where);
      assert.equal(/No result entered yet/.test(note), want.progress === 'passed', where);
      assert.equal(/route order cleared in Accela/.test(note), want.flags.includes('order_cleared'), where);
    });
    // A projected time that has passed never flags a stop (MON2 at 10:30 AM).
    const attention = D.arrivalAttention(env);
    assert.deepEqual(Object.fromEntries(Object.keys(attention).map((k) => [id(k), copy(attention[k])])), e.attention, e.id);
  }
});

test('results entered out of order finish both stops, and only the one never entered is flagged', () => {
  const {board, trust} = view(READS.MON3);
  const groups = Object.fromEntries(board.groups.map((g) => [g.id, g]));
  assert.deepEqual([groups.BIZRV.done, groups.BIZRV.total, groups.BIZEV.done, groups.BIZEV.total], [3, 5, 2, 4]);
  assert.equal(groups.BIZRV.progress.through, '10:40 AM');
  assert.equal(groups.BIZEV.progress.through, '10:20 AM');
  const html = D.arrivalBoardHtml(board, trust, {});
  assert.match(html, /3 results entered; later stops follow the one entered at 10:40 AM/);
  assert.match(html, /2 results entered; later stops follow the one entered at 10:20 AM/);
});

test('an inspector whose last stop was rescheduled is not on the board; a day with no stops says so', () => {
  assert.ok(view(READS.MON1).board.groups.some((g) => g.id === 'BIZTI'));
  assert.equal(view(READS.MON2).board.groups.some((g) => g.id === 'BIZTI'), false);
  // Still chosen in the inspector filter: nothing matches, nothing else is shown.
  const only = view(READS.MON2, {inspectors: ['BIZTI']});
  assert.equal(only.board.counts.shown, 0);
  assert.match(D.arrivalBoardHtml(only.board, only.trust, {}), /No inspection matches these filters\./);
  const closed = view(READS.XMAS1);
  const html = D.arrivalBoardHtml(closed.board, closed.trust, {});
  assert.match(html, /No inspections are on today&#39;s routes|No inspections are on today's routes/);
  assert.doesNotMatch(html, /could not be read/);
});

test('a refresh says what changed, in Madison time on both sides of the clock change', () => {
  const s1 = view(READS.MON1), s2 = view(READS.MON2), s3 = view(READS.MON3);
  assert.equal(D.arrivalChangeNotice(s1.env, s1.env, s1.now), '');
  assert.equal(D.arrivalChangeNotice(s1.env, s2.env, s2.now), 'Route change observed at 10:30 AM CT.');
  assert.equal(D.arrivalChangeNotice(s2.env, s3.env, s3.now), 'Route change observed at 1:00 PM CT.');
  DOC.reads.forEach((read) => {
    const {e, env} = view(read);
    assert.ok(D.arrivalFreshnessText(env).includes('Routes for ' + e.day), e.id);
    assert.ok(D.arrivalFreshnessText(env).includes('calculated ' + e.local + ' CT'), e.id);
  });
});

test("an earlier read is never shown as another day's", () => {
  const {env} = view(READS.XMAS1);
  const next = D.arrivalTrust(env, Date.parse(READS.XMAS2.expected.at), READS.XMAS2.expected.day);
  assert.equal(next.state, 'other_day');
  assert.equal(next.showTimes, false);
  assert.equal(D.parseArrivalEnvelope(copy(READS.XMAS1.today), READS.XMAS2.expected.day).ok, false);
});

test('the earlier day opens on the last working day, across the clock change and the closure', () => {
  for (const read of DOC.reads) {
    const e = read.expected, want = e.review;
    const parsed = D.parseArrivalReview(copy(read.review), '');
    assert.ok(parsed.ok, e.id + ': ' + parsed.problem);
    const r = parsed.review;
    assert.equal(r.date, want.date, e.id);
    assert.deepEqual(r.inspectors.map((i) => i.inspector_id), want.inspectors, e.id);
    const got = {};
    D.arrivalReviewCopyRows(r, {}).forEach((row) => {
      got[row[REVIEW_COL['Permit Number']]] = [row[REVIEW_COL['Within / Outside']],
        row[REVIEW_COL['Difference (Actual - Projected, min)']], row[REVIEW_COL['Projected Arrival']]];
    });
    const text = {within: 'Within', no_projection: 'No projection', not_usable: 'Entered on a different day than scheduled'};
    const expected = {};
    Object.keys(want.rows).forEach((k) => {
      const [result, diff] = want.rows[k];
      expected[e.records[k]] = [text[result], diff === null ? '' : diff, result === 'within' ? '9:00 AM' : ''];
    });
    Object.keys(want.unentered).forEach((k) => { expected[e.records[k]] = ['No result entered', '', want.unentered[k]]; });
    assert.deepEqual(got, expected, e.id);
  }
});
