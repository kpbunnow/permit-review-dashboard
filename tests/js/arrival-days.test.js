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
    assert.deepEqual(board.unassigned.stops.map((s) => id(s.key)), copy(e.unassigned || []), e.id);
    const rows = D.arrivalCopyRows(board, trust);
    const keys = [].concat(...board.groups.map((g) => g.stops.map((s) => id(s.key))), e.unassigned || []);
    assert.equal(rows.length, keys.length, e.id);
    keys.forEach((k, i) => {
      const want = e.stops[k], row = rows[i], where = e.id + ' ' + k;
      assert.equal(row[COL['Permit Number']], e.records[k], where);
      assert.equal(row[COL['Projected Arrival']], want.projected || '', where);
      // OFF1 includes cancellation timestamps in the raw feed. Neither is an arrival.
      assert.equal(row[COL['Actual Arrival']], OFF_IDS[k] ? '' : want.entered || '', where);
      const note = row[COL['Projection Note']];
      assert.equal(/Projected from the latest entered result/.test(note), want.progress === 'updated', where);
      assert.equal(/No result entered yet/.test(note), want.progress === 'passed', where);
      assert.equal(/route order cleared in Accela/.test(note), want.flags.includes('order_cleared'), where);
      assert.equal(note.includes('No projected time: Accela cleared the route order of other stops on this route'),
        want.reasons.includes('orders_cleared'), where);
      const off = want.flags.find((f) => f === 'cancelled' || f === 'rescheduled');
      assert.equal((/(Cancelled|Rescheduled): no projected time$/.exec(note) || ['', ''])[1].toLowerCase(), off || '', where);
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

test('an inspector whose last stop was rescheduled keeps it, without a time; a day with no stops says so', () => {
  // D-39: before it, this inspector left the board between the two reads.
  assert.ok(view(READS.MON1).board.groups.some((g) => g.id === 'BIZTI'));
  const only = view(READS.MON2, {inspectors: ['BIZTI']});
  assert.equal(only.board.counts.shown, 1);
  const text = D.arrivalBoardHtml(only.board, only.trust, {});
  assert.match(text, /1 of 1 stop · 1 permit · 1 rescheduled</);
  assert.match(text, /<span class="arr-when"><span class="arr-none">Rescheduled<\/span><\/span>/);
  // Chosen in the inspector filter on a day without that inspector: nothing matches.
  const gone = view(READS.XMAS2, {inspectors: ['BIZTI']});
  assert.match(D.arrivalBoardHtml(gone.board, gone.trust, {}), /No inspection matches these filters\./);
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
    assert.ok(D.arrivalFreshnessText(env).includes('Routes for ' + e.day.replace(/^(\d+)-(\d+)-(\d+)$/, '$2/$3/$1')), e.id);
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
    const text = {within: 'Within', outside: 'Outside', no_projection: 'No projection'};
    // The projected times of OFF1's compared results, by hand (off_read).
    const offTimes = {62011: '9:00 AM', 62013: '9:39 AM', 62021: '9:00 AM', 62041: '9:00 AM', 62052: '9:36 AM'};
    const reasons = {date_not_scheduled: 'Entered on a different day than scheduled', time_unreadable: 'Entered time cannot be read',
      orders_cleared: 'No projection: Accela cleared the route order of other stops on this route',
      cancelled: 'Cancelled', rescheduled: 'Rescheduled'};
    const expected = {};
    Object.keys(want.rows).forEach((k) => {
      const [result, diff, reason] = want.rows[k];
      const at = e.id === 'OFF1' ? offTimes[k] || '' : result !== 'within' ? '' : ['9:00 AM', '9:36 AM', '10:12 AM'][e.id === 'ORD1' && k !== '52062' ? Number(k.slice(-1)) - 1 : 0];
      expected[e.records[k]] = [reasons[reason] || text[result], diff === null ? '' : diff, at];
    });
    Object.keys(want.unentered).forEach((k) => { expected[e.records[k]] = ['cancelled', 'rescheduled'].includes(want.unentered[k])
      ? [reasons[want.unentered[k]], '', ''] : want.unentered[k]
      ? ['No result entered', '', want.unentered[k]] : ['No result entered; ' + reasons.orders_cleared, '', '']; });
    assert.deepEqual(got, expected, e.id);
  }
});

test('a stop whose time a cleared order removed says so on both boards, and keeps No result yet', () => {
  const {env, trust, board} = view(READS.ORD1);
  const stop = (k) => env.stops.find((s) => s.inspection_id === k);
  const passed = D.arrivalStopHtml(stop('51022'), trust);
  assert.match(passed, /No projected time: Accela cleared the route order of other stops on this route/);
  assert.match(passed, /No result yet/);
  assert.doesNotMatch(passed, /class="arr-time"/);
  // Entered before every cleared stop: its projection stays beside the result.
  assert.match(D.arrivalStopHtml(stop('51081'), trust), /class="arr-time">9:00 AM</);
  const html = D.arrivalReviewHtml(D.parseArrivalReview(copy(READS.ORD1.review), '').review, {});
  assert.match(html, /9 stops on the route sheet with no entered result that day/);
  assert.match(html, /No projection: Accela cleared the route order of other stops on this route/);
  assert.equal(board.counts.shown, 48);
});

test('the reader accepts a missing time only with its reason', () => {
  const ok = (change) => { const o = copy(READS.ORD1.review); change(o); return D.parseArrivalReview(o, '').ok; };
  const left = (o, k) => o.unentered.find((u) => u.inspection_id === k);
  assert.equal(ok(() => {}), true);
  assert.equal(ok((o) => { delete left(o, '52014').reason; }), false);
  assert.equal(ok((o) => { left(o, '52024').reason = 'orders_cleared'; }), false, 'a time and a reason for none');
  assert.equal(ok((o) => { o.rows.find((r) => r.inspection_id === '52021').reason = 'orders_cleared'; }), false);
});

// D-39 (maintainer): "If an inspection is Cancelled Or Rescheduled I want you
// to show this information but no longer project an arrival time for the day."
const OFF_IDS = {61012: 'Cancelled', 61022: 'Cancelled', 61032: 'Rescheduled', 61042: 'Rescheduled', 61073: 'Cancelled',
  61083: 'Cancelled', 61091: 'Cancelled', 61101: 'Cancelled', 61102: 'Rescheduled'};

test('a Cancelled Or Rescheduled stop says so where its time would be, everywhere it is shown', () => {
  const {env, trust, board, now} = view(READS.OFF1);
  const byId = Object.fromEntries(env.stops.map((s) => [s.inspection_id, s]));
  for (const [k, s] of Object.entries(byId)) {
    const html = D.arrivalStopHtml(s, trust), want = OFF_IDS[k];
    assert.equal(html.includes('<span class="arr-when"><span class="arr-none">' + want + '</span></span>'), !!want, k);
    if (!want) continue;
    assert.doesNotMatch(html, /arr-time|arr-done|No projected time|No result yet|No inspector assigned/, k);
    assert.equal(/title="Stop \d on the route"/.test(html), ['61012', '61073', '61083'].includes(k), k);
    // Full Details, and the permit's badge: not coming, never a time.
    const look = D.arrivalLookup({env}, trust, D.arrivalStopParentKey(s));
    assert.ok(D.arrivalDetailsHtml(look, trust).includes('<td>' + want + '</td>'), k);
    assert.deepEqual(copy(D.arrivalBadge(env, D.arrivalStopParentKey(s), trust)),
      {text: "Today's inspection " + want.toLowerCase(), stop: s.key, timed: false}, k);
  }
  const text = D.arrivalBoardHtml(board, trust, {});
  assert.match(text, /35 of 35 inspections · 9 inspectors · 35 permits · 6 cancelled, 3 rescheduled</);
  assert.match(text, /4 of 4 stops · 4 permits · 1 cancelled · 9:00 AM–10:18 AM · /);       // BIF1: the times skip stop 2
  assert.match(text, /1 of 1 stop · 1 permit · 1 cancelled</);                             // BIF9: nothing else to project
  assert.match(text, /1 result entered; later stops follow the one entered at 9:10 AM/);   // BIF7: the cancellation is no result
  assert.match(text, /2 of 2 stops · 1 cancelled, 1 rescheduled</);                        // unassigned
  // The order, and the times, on BIF3's list: the rescheduled one last.
  const three = board.groups.find((g) => g.id === 'BIF3').stops;
  assert.deepEqual(three.map((s) => [s.position, s.prediction && s.prediction.projected]),
    [[1, '9:00 AM'], [2, '9:39 AM'], [3, '10:18 AM'], [null, null]]);
  // Nothing is written over by a view without times.
  const old = D.arrivalTrust(env, now + 24 * 3600000, '2099-05-14');
  assert.equal(old.showTimes, false);
});

test('Needs Attention says how many finished stops lost their route order, and only then (D-11)', () => {
  const LINE = /Accela cleared the route order of (\d+ finished stops?)\. An earlier stop still waiting for a result may be missing from this list\./;
  const said = (env, trust, opts) => {
    const html = D.arrivalBoardHtml(D.arrivalBoard(env, opts), trust, {});
    assert.ok((html.match(/Accela cleared the route order of \d/g) || []).length <= 1, 'one line');
    return (LINE.exec(html) || [])[1] || '';
  };
  // By hand, from the days' cases (order_cases, day_reads, off_cases).
  const want = {MON1: '', MON2: '1 finished stop', MON3: '3 finished stops', XMAS1: '', XMAS2: '', XMAS3: '',
    ORD1: '12 finished stops', OFF1: '1 finished stop'};
  assert.deepEqual(Object.keys(want).sort(), Object.keys(READS).sort());
  for (const [id, n] of Object.entries(want)) {
    const {env, trust} = view(READS[id]);
    assert.equal(said(env, trust, {attention: true}), n, id);
    assert.equal(said(env, trust, {}), '', id + ' without Needs Attention');
    // The whole day, whatever else is chosen, as the other lines.
    assert.equal(said(env, trust, {attention: true, inspectors: ['BIO1'], hideDone: true}), n, id + ' filtered');
  }
  // Results not read: that line says that no stop could be checked at all.
  for (const state of ['unavailable', 'not_read']) {
    const answer = copy(READS.ORD1.today);
    answer.entered_results = {state};
    const env = D.parseArrivalEnvelope(answer, READS.ORD1.expected.day).env, {trust} = view(READS.ORD1);
    assert.equal(said(env, trust, {attention: true}), '', state);
    assert.match(D.arrivalBoardHtml(D.arrivalBoard(env, {attention: true}), trust, {}), /only unassigned inspections are listed/);
  }
});

test('a Cancelled Or Rescheduled stop is not completed work and needs no attention', () => {
  const {env} = view(READS.OFF1);
  assert.deepEqual(copy(D.arrivalAttention(env)), {});
  const left = view(READS.OFF1, {hideDone: true}).board;
  const shown = [].concat(...left.groups.map((g) => g.stops), left.unassigned.stops).map((s) => s.inspection_id);
  assert.deepEqual(Object.keys(OFF_IDS).filter((k) => !shown.includes(k)), [], 'Hide Completed keeps them');
  assert.deepEqual(['61051', '61052', '61061', '61062', '61071'].filter((k) => shown.includes(k)), [], 'results are hidden');
  // The Status filter and the search find them by Accela's own word.
  const by = (opts) => view(READS.OFF1, opts).board.counts.shown;
  assert.equal(by({search: 'cancelled'}), 6);
  assert.equal(by({search: 'rescheduled'}), 3);
  // One of the six is "CANCELLED" in Accela: one choice finds both spellings.
  assert.equal(by({statuses: ['Cancelled']}), 6);
  assert.equal(by({statuses: ['CANCELLED']}), 6);
  // By time, they come after every projected stop of their inspector.
  const seven = view(READS.OFF1, {sort: 'time'}).board.groups.find((g) => g.id === 'BIF7').stops;
  assert.deepEqual(seven.map((s) => s.inspection_id), ['61071', '61072', '61074', '61073']);
});

test('one permit with a cancelled and a coming inspection is counted by the coming one', () => {
  const answer = copy(READS.OFF1.today);
  const from = answer.stops.find((s) => s.inspection_id === '61012'), to = answer.stops.find((s) => s.inspection_id === '61013');
  // The same permit for both: a cancelled one, and one at 9:39.
  const old = from.key;
  from.parent = copy(to.parent);
  from.key = to.key.replace(/[^|]+$/, '61012');
  answer.routes.forEach((r) => { r.stops = r.stops.map((k) => (k === old ? from.key : k)); });
  const parsed = D.parseArrivalEnvelope(answer, READS.OFF1.expected.day);
  assert.ok(parsed.ok, parsed.problem);
  const {trust} = view(READS.OFF1);
  assert.equal(D.arrivalBadge(parsed.env, D.arrivalStopParentKey(to), trust).text, 'Inspection today ~9:39 AM');
});

test('the reader refuses a time on a cancelled stop and a list out of order, and reads an earlier server', () => {
  const read = (change) => { const o = copy(READS.OFF1.today); change(o, (k) => o.stops.find((s) => s.inspection_id === k),
    (who) => o.routes.find((r) => r.inspector_id === who)); return D.parseArrivalEnvelope(o, READS.OFF1.expected.day); };
  assert.equal(read(() => {}).ok, true);
  assert.equal(read((o, s) => { s('61012').prediction = copy(s('61011').prediction); }).ok, false);
  assert.equal(read((o, s) => { s('61012').progress = 'passed'; }).ok, false);
  assert.equal(read((o, s, r) => { r('BIF2').stops.reverse(); }).ok, false, 'the unnumbered one is last');
  assert.equal(read((o, s) => { s('61022').flags = []; }).ok, false, 'only a called-off stop has no number');
  assert.equal(read((o, s) => { s('61032').position = 5; }).ok, false);
  // Before this version the server sent no such flag: its answer reads as it did.
  const before = read((o, s) => { const x = s('61012'); x.flags = []; x.prediction = copy(s('61011').prediction); x.progress = 'planned'; });
  assert.ok(before.ok, before.problem);
  const review = (change) => { const o = copy(READS.OFF1.review); change((k) => o.unentered.concat(o.rows, o.called_off).find((u) => u.inspection_id === k), o);
    return D.parseArrivalReview(o, '').ok; };
  assert.equal(review(() => {}), true);
  assert.equal(review((u) => { u('62012').projected = copy(u('62014').projected); }), false);
  assert.equal(review((u) => { u('62012').reason = 'other'; }), false);
  assert.equal(review((u) => { u('62014').reason = 'cancelled'; }), false);
  assert.equal(review((u) => { u('62011').reason = 'cancelled'; }), false, 'never compared');
  assert.equal(review((u, o) => { o.called_off.push(copy(o.called_off[0])); }), false, 'listed twice');
  assert.equal(review((u, o) => { o.called_off = {}; }), false);
  assert.equal(review((u, o) => { delete o.called_off; }), true, 'sent only when there are some');
});

test('the earlier day lists them apart, with their own card, and leaves Projected, No Result alone', () => {
  const read = (answer) => { const r = D.parseArrivalReview(copy(answer), ''); assert.ok(r.ok, r.problem); return r.review; };
  const r = read(READS.OFF1.review), html = D.arrivalReviewHtml(r, {});
  const group = (text, key) => (text.split('<section ').find((x) => x.includes('data-group="' + key + '"')) || '');
  const ids = (text) => (text.match(/data-stop="[^"]*"/g) || []).map((x) => x.slice(0, -1).split('|').pop());
  const off = group(html, 'called_off'), missing = group(html, 'unentered');
  assert.match(off, /class="arr-name">Cancelled Or Rescheduled</);
  assert.match(off, /5 inspections that day, not projected or compared</);
  assert.deepEqual(ids(off), ['62012', '62022', '62032', '62062', '62081']);
  // On the day's board under Unassigned, so here with no inspector named.
  assert.match(off, /\|62081"[^>]*><td>No inspector<\/td>/);
  assert.match(off, /<span class="arr-none">Cancelled<\/span>/);
  assert.match(off, /<span class="arr-none">Rescheduled<\/span>/);
  assert.doesNotMatch(off, /arr-rv-unsched/);
  assert.match(missing, /class="arr-name">Projected, No Result Entered</);
  assert.match(missing, /16 stops on the route sheet with a projected time and no entered result that day/);
  assert.match(html, /data-show="unentered"[^>]*><span class="m-n">16<\/span><span class="m-l">Projected, No Result</);
  assert.match(html, /data-show="called_off"[^>]*><span class="m-n">5<\/span><span class="m-l">Cancelled Or Rescheduled</);
  // Dated in Accela (62042): among the results that were not compared.
  assert.ok(!ids(off).includes('62042') && html.includes('|62042"'));
  // Show, inspector and search narrow it; Copy List follows.
  const only = (opts) => ids(D.arrivalReviewHtml(r, opts));
  assert.deepEqual(only({show: 'called_off'}), ['62012', '62022', '62032', '62062', '62081']);
  assert.deepEqual(only({show: 'called_off', inspector: 'BIF3'}), ['62032']);
  assert.equal(only({show: 'unentered'}).length, 16);
  assert.deepEqual(only({search: 'rescheduled'}), ['62032', '62081']);
  assert.equal(D.arrivalReviewCopyRows(r, {show: 'called_off'}).length, 5);
  assert.equal(D.arrivalReviewCopyRows(r, {show: 'called_off'})[4][0], 'No inspector');
  // A day with none has no such card or group.
  const without = D.arrivalReviewHtml(read(READS.ORD1.review), {});
  assert.doesNotMatch(without, /ancelled or rescheduled/);
  // An inspector whose only inspection was called off: listed by name, no line in the figures.
  const lone = copy(READS.OFF1.review);
  lone.called_off[0].inspector_id = 'BIZQQ'; lone.called_off[0].inspector_name = 'Jo Sample';
  const l = read(lone), text = D.arrivalReviewHtml(l, {});
  assert.match(group(text, 'called_off'), /<td>Jo Sample<\/td>/);
  assert.doesNotMatch(text, /<th scope="row">Jo Sample/);
  assert.equal(D.arrivalReviewCopyRows(l, {inspector: 'BIZQQ'}).length, 1);
  // 7.65: no time, so nothing to say about the same minute.
  const minute = copy(READS.OFF1.review);
  minute.called_off.forEach(function(row){ row.same_minute = true; });
  assert.doesNotMatch(group(D.arrivalReviewHtml(read(minute), {}), 'called_off'), /Same minute/);
  // With times off, still listed.
  const bare = copy(READS.OFF1.review);
  Object.assign(bare, {rows: [], unentered: [], inspectors: [], state: 'no_projection', model: {state: 'not_enabled'}});
  Object.assign(bare.summary, {completed: 0, matched: 0, within: 0, outside: 0, flagged: 0, no_projection: 0, not_usable: 0,
    unentered: 0, within_share: null, mean_diff: null, mean_abs: null});
  assert.equal(ids(D.arrivalReviewHtml(read(bare), {})).length, 5);
});

test('a refresh that finds a stop cancelled says the route changed, and the later stops move up', () => {
  const after = view(READS.OFF1), before = copy(READS.OFF1.today);
  before.source.snapshot_hash = 'earlier';
  const was = D.parseArrivalEnvelope(before, READS.OFF1.expected.day).env;
  assert.equal(D.arrivalChangeNotice(was, after.env, after.now), 'Route change observed at 1:00 PM CT.');
});

test('7.63: one status in two spellings is one choice, in the mixed-case spelling', () => {
  const {env} = view(READS.OFF1), all = new Set(env.stops.map(D.arrivalStopStatus));
  assert.ok(all.has('CANCELLED') && all.has('Cancelled'), 'the case holds both spellings');
  const choices = copy(D.arrivalsDistinct(env, 'status'));
  assert.deepEqual(choices.filter(s => /cancelled/i.test(s)), ['Cancelled']);
  assert.equal(new Set(choices.map(s => s.toLowerCase())).size, choices.length);
  // Every stop is under exactly one choice.
  const shown = choices.map(s => view(READS.OFF1, {statuses: [s]}).board.counts.shown);
  assert.equal(shown.reduce((a, b) => a + b, 0), env.stops.filter(D.arrivalStopStatus).length);
});

test('called-off result timestamps never become actual visits in either list or copy', () => {
  const {board, trust} = view(READS.OFF1);
  for (const stop of board.groups.flatMap(g => g.stops).filter(s => s.entered && s.flags.includes('cancelled'))) {
    assert.doesNotMatch(D.arrivalStopHtml(stop, trust), /10:15 AM/);
  }
  const review = D.parseArrivalReview(copy(READS.OFF1.review), '').review;
  const rows = D.arrivalReviewCopyRows(review, {}).filter(r => r[REVIEW_COL['Inspection Status']] === 'Cancelled');
  assert.ok(rows.length >= 3);
  assert.ok(rows.every(r => !r[REVIEW_COL['Actual Arrival']]));
  assert.doesNotMatch(D.arrivalReviewHtml(review, {}), /2:15 AM/);
});

test('a filtered route does not show an empty Unassigned heading', () => {
  const {board, trust} = view(READS.OFF1, {inspectors:['BIF3']});
  assert.ok(board.unassigned.total && !board.unassigned.stops.length);
  assert.doesNotMatch(D.arrivalBoardHtml(board, trust, {}), /Unassigned Inspections/);
});
