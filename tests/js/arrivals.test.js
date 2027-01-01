"use strict";
// Inspections section (in development): the page's reading of the server's
// derived arrival answer. The fixtures are built by arrival_service.py
// itself (tools/make_arrival_envelope_fixture.py), so these tests read
// exactly what the server sends. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const DIR = path.join(__dirname, '../fixtures/arrival');
const PROJECTED = JSON.parse(fs.readFileSync(path.join(DIR, 'derived_projected.json'), 'utf8'));
const ROUTE_ONLY = JSON.parse(fs.readFileSync(path.join(DIR, 'derived_route_only.json'), 'utf8'));
const STREET = JSON.parse(fs.readFileSync(path.join(DIR, 'derived_street.json'), 'utf8'));
const DAY = '2026-12-14';
const FETCHED = Date.parse('2026-12-14T14:00:00Z');
const MIN = 60000;

const D = load();
const copy = (o) => JSON.parse(JSON.stringify(o));
const read = (o) => D.parseArrivalEnvelope(copy(o), DAY);
const env = (o) => { const r = read(o || PROJECTED); assert.ok(r.ok, r.problem); return r.env; };
const pk = (id3) => 'MADISON|26SYN|00000|' + id3;

test('a repeated permit label cannot collapse distinct Accela parents or select an ambiguous badge', () => {
  const input = copy(PROJECTED);
  const [a, b] = input.stops;
  b.parent.record_id = a.parent.record_id;
  const e = env(input);
  const board = D.arrivalBoard(e, {search: a.parent.record_id});
  assert.equal(board.counts.permits, input.counts.permits);
  assert.equal(board.groups[0].permits, input.routes[0].permits);
  assert.equal(board.counts.shown, 2);
  const trust = D.arrivalTrust(e, FETCHED, DAY);
  // 7.23 (INSP2): the badge follows the parent key, so the shared label
  // finds each parent's own stop and never the other's.
  assert.equal(D.arrivalBadge(e, D.arrivalStopParentKey(a), trust).stop, a.key);
  assert.equal(D.arrivalBadge(e, D.arrivalStopParentKey(b), trust).stop, b.key);
  assert.match(D.arrivalBoardHtml(board, trust), /10 permits/);
  const alias = copy(PROJECTED);
  alias.stops[3].parent.record_id = "SYN-OTHER";
  const all = D.arrivalBoard(env(alias), {});
  assert.equal(all.counts.permits, 10);
  assert.equal(all.groups.find(g => g.id === "BIZAA").permits, 4);
});

test('street-model answers show three-minute transitions and identify fallback travel', () => {
  const e = env(STREET);
  assert.equal(e.engine.engine_contract, D.CONFIG.ARRIVALS.STREET_ENGINE_CONTRACT);
  assert.equal(e.stops[1].prediction.transition_minutes, 3);
  assert.equal(e.stops[1].prediction.distance_method, 'road_network');
  assert.equal(e.stops[2].prediction.pred_min, e.stops[3].prediction.pred_min, 'same-site inspection rows share a visit');
  const trust = D.arrivalTrust(e, FETCHED, DAY);
  assert.equal(trust.showTimes, true);
  // 6.83 (maintainer): the travel method and model details are not for staff.
  assert.doesNotMatch(trust.lines.join('\n'), /3-minute transition|street route was unavailable|Model |calibrated through/);
  const wrong = copy(STREET);
  wrong.engine.engine_contract = D.CONFIG.ARRIVALS.ENGINE_CONTRACT;
  wrong.engine.normalization_contract = D.CONFIG.ARRIVALS.NORMALIZATION_CONTRACT;
  assert.equal(read(wrong).ok, false, 'a street pack may not masquerade as the old engine');
});

test('the feature is off until the route-day source exists', () => {
  assert.equal(D.CONFIG.ARRIVALS.ENABLED, false);
  assert.equal(D.SECTIONS.some((s) => s.id === 'insp'), false);
  assert.equal(Object.keys(D.REVIEW_TYPES).includes('arrivals'), false);
});

test('Madison date ignores the workstation zone and follows DST', () => {
  assert.equal(D.chicagoDateIso(new Date('2026-01-15T05:59:00Z')), '2026-01-14');
  assert.equal(D.chicagoDateIso(new Date('2026-01-15T06:00:00Z')), '2026-01-15');
  assert.equal(D.chicagoDateIso(new Date('2026-03-09T04:59:00Z')), '2026-03-08');
  assert.equal(D.chicagoDateIso(new Date('2026-03-09T05:00:00Z')), '2026-03-09');
  assert.equal(D.chicagoDateIso(new Date('2026-11-02T05:59:00Z')), '2026-11-01');
  assert.equal(D.chicagoDateIso(new Date('2026-11-02T06:00:00Z')), '2026-11-02');
});

test('the server fixtures are accepted, keyed by inspection', () => {
  const e = env();
  assert.equal(e.stops.length, 11);
  assert.equal(Object.keys(e.byKey).length, 11);
  // One permit, two inspections: two stops with distinct keys.
  const same = e.stops.filter((s) => s.parent.record_id === 'SYN-2026-01003');
  assert.equal(same.length, 2);
  assert.notEqual(same[0].key, same[1].key);
  assert.ok(read(ROUTE_ONLY).ok);
});

test('malformed or mismatched answers are refused whole', () => {
  const bad = (change, why) => {
    const o = copy(PROJECTED); change(o);
    const r = D.parseArrivalEnvelope(o, DAY);
    assert.equal(r.ok, false, why);
    assert.equal(typeof r.problem, 'string');
  };
  assert.equal(D.parseArrivalEnvelope(copy(PROJECTED), '2026-12-15').ok, false);
  bad((o) => { o.schema = 2; }, 'schema');
  bad((o) => { o.source.rows++; }, 'source has more inspections than the board');
  bad((o) => { o.counts.stops++; }, 'summary has more inspections than the board');
  bad((o) => { o.counts.routes--; }, 'summary understates the routes');
  bad((o) => { o.counts.unassigned++; }, 'summary overstates unassigned inspections');
  bad((o) => {
    const key = o.unassigned.pop();
    o.stops = o.stops.filter(s => s.key !== key);
  }, 'a lost unassigned inspection still leaves every remaining route internally consistent');
  bad((o) => { o.format = 'Other'; }, 'format');
  bad((o) => { o.model.state = 'guessing'; }, 'model state');
  bad((o) => { o.stops[1].key = o.stops[0].key; }, 'duplicate key');
  bad((o) => { o.stops[0].prediction.pred_min = 'NaN'; }, 'non-number');
  bad((o) => { o.stops[0].prediction.projected = '25:00 PM'; }, 'time text');
  bad((o) => { o.stops[0].prediction.earliest_min = o.stops[0].prediction.pred_min + 1; }, 'window order');
  bad((o) => { o.stops[0].parent.id1 = ''; }, 'parent identity');
  bad((o) => { o.stops[0].position = 1.5; }, 'position');
  bad((o) => { o.routes[0].stops.push(o.routes[1].stops[0]); }, 'stop in two routes');
  bad((o) => { o.routes[0].stops.pop(); }, 'stop in no route');
  bad((o) => { o.routes[0].state = 'incomplete'; }, 'times on an incomplete route');
  bad((o) => { o.model = {state: 'unavailable', identity: null}; }, 'times without a model');
  bad((o) => { o.stops = new Array(2001).fill(o.stops[0]); }, 'over the stop budget');
  bad((o) => { o.stops[0].address = 7; }, 'non-text field');
});

test('a failed source is not an empty day', () => {
  const r = D.parseArrivalEnvelope({format: 'DashboardArrivalPredictions', schema: 1, date: DAY,
    source: {state: 'failed', category: 'timeout'}, calculated_at: '2026-12-14T14:00:05Z'}, DAY);
  assert.ok(r.ok);
  const t = D.arrivalTrust(r.env, FETCHED, DAY);
  assert.equal(t.state, 'source_failed');
  assert.equal(t.showTimes, false);
  const board = D.arrivalBoardHtml(D.arrivalBoard(r.env, {}), t);
  assert.doesNotMatch(board, /Routes may not be entered yet/);
});

test('trust states: current, route only, stale, wrong day, last good, model unavailable', () => {
  const e = env();
  let t = D.arrivalTrust(e, FETCHED + 2 * MIN, DAY);
  assert.equal(t.state, 'current');
  assert.equal(t.showTimes, true);
  assert.equal(t.badgeTimes, true);
  assert.ok(t.lines.includes(D.ARRIVAL_PROJECTION_NOTE));
  assert.ok(!t.lines.some((l) => /calibrated through|Model /.test(l)), 'no model details for staff (6.83)');

  t = D.arrivalTrust(e, FETCHED + 12 * MIN, DAY);
  assert.equal(t.state, 'source_stale');
  assert.equal(t.badgeTimes, true);       // stale but within the badge limit
  t = D.arrivalTrust(e, FETCHED + 16 * MIN, DAY);
  assert.equal(t.badgeTimes, false);      // R-UI-19: badges stop showing times
  assert.equal(t.showTimes, true);        // the board keeps them, labelled stale
  assert.match(t.lines[0], /over 10 minutes old/);

  t = D.arrivalTrust(e, FETCHED, '2026-12-15');
  assert.equal(t.state, 'other_day');
  assert.equal(t.showTimes, false);

  assert.equal(D.arrivalTrust(env(ROUTE_ONLY), FETCHED, DAY).state, 'route_only');
  assert.equal(D.arrivalTrust(null, FETCHED, DAY).state, 'not_checked');

  const saved = copy(PROJECTED); saved.model.origin = 'last_good';
  assert.equal(D.arrivalTrust(env(saved), FETCHED, DAY).showTimes, true);
  assert.equal(D.arrivalTrust(e, FETCHED, DAY, {stale: true}).state, 'current'); // an unrelated status cannot relabel this model
  const old = copy(PROJECTED); old.model.identity.calibrated_through = '2026-11-01';
  assert.equal(D.arrivalTrust(env(old), FETCHED, DAY, {stale: false}).state, 'model_stale');

  const gone = copy(ROUTE_ONLY); gone.model = {state: 'unavailable', origin: null, category: 'unreachable', identity: null};
  const tg = D.arrivalTrust(env(gone), FETCHED, DAY);
  assert.equal(tg.state, 'model_unavailable');
  assert.match(tg.lines[0], /tell the maintainer/);
});

test('unknown Madison date and future read timestamps cannot certify current times', () => {
  const e = env();
  assert.equal(D.arrivalTrust(e, FETCHED, null).showTimes, false);
  assert.equal(D.arrivalTrust(e, FETCHED, null).badgeTimes, false);
  const future = D.arrivalTrust(e, FETCHED - MIN, DAY);
  assert.equal(future.state, 'source_stale');
  assert.equal(future.badgeTimes, false);
  const unknown = copy(PROJECTED); unknown.model.identity.calibrated_through = null;
  assert.match(D.arrivalTrust(env(unknown), FETCHED, DAY).lines.join(' '), /calibration age is unknown/);
});

test('contracts and inspection ownership are checked before displaying any times', () => {
  const changes = [
    (o) => { o.engine.engine_contract = 'arrival-engine-v2'; },
    (o) => { o.engine.normalization_contract = 'arrival-input-v2'; },
    (o) => { o.model.identity.engine_contract = 'arrival-engine-v2'; },
    (o) => { o.stops[0].parent.id3 = 'wrong-parent'; },
    (o) => { o.stops[0].inspector_id = 'OTHER'; },
    (o) => { o.stops[0].position = 100; },
    (o) => { o.stops[0].flags = [{}]; },
    (o) => { o.routes[0].inspector_id = o.routes[1].inspector_id; }
  ];
  changes.forEach((change) => { const o = copy(PROJECTED); change(o); assert.equal(read(o).ok, false); });
});

test('board groups by inspector, keeps every stop and counts honestly', () => {
  const b = D.arrivalBoard(env(), {});
  assert.deepEqual(b.groups.map((g) => g.id), ['EIZXX', 'BIZAA', 'BIZBB', 'BIZCC']);
  assert.deepEqual(b.groups.map((g) => g.category), ['Building', 'Building', 'Electric', 'Plumbing']);
  // 6.83: without a model the stops' own four-way category groups them
  // (Accela's "Electrical" is Electric; a blank one follows the type).
  assert.deepEqual(D.arrivalBoard(env(ROUTE_ONLY), {}).groups.map((g) => [g.category, g.label]),
    [['Building', 'Kim Sample'], ['Building', 'Pat Example'], ['Electric', 'Lee Sample'], ['Plumbing', 'Sam Test']]);
  assert.equal(b.counts.inspections, 11);
  assert.equal(b.counts.shown, 11);
  assert.equal(b.counts.inspectors, 4);
  assert.equal(b.counts.unassigned, 1);
  const aa = b.groups.find((g) => g.id === 'BIZAA');
  assert.equal(aa.total, 5);
  assert.equal(aa.permits, 4);
  assert.equal(aa.done, 1);
  assert.equal(aa.label, 'Pat Example');
  assert.equal(aa.first, '10:51 AM');
  assert.equal(aa.last, '11:48 AM');
  const bb = b.groups.find((g) => g.id === 'BIZBB');
  assert.equal(bb.state, 'incomplete');
  assert.equal(bb.first, null);
});

test('filters and sorts change only what is shown, never the times', () => {
  const e = env();
  const times = () => e.stops.map((s) => s.prediction && s.prediction.projected);
  const before = times();
  const search = D.arrivalBoard(e, {search: '103 sample'});
  assert.equal(search.counts.shown, 2);
  assert.equal(search.groups.length, 1);
  assert.equal(search.groups[0].total, 5);          // the route's size stays whole
  assert.deepEqual(search.groups[0].stops.map((s) => s.position), [3, 4]);
  const hide = D.arrivalBoard(e, {hideDone: true}).groups.find((g) => g.id === 'BIZAA');
  assert.equal(hide.stops.length, 4);
  assert.equal(hide.total, 5);
  const byPermit = D.arrivalBoard(e, {search: 'SYN-2026-02002'});
  assert.equal(byPermit.counts.shown, 1);
  const byInspector = D.arrivalBoard(e, {inspectors: ['BIZCC']});
  assert.deepEqual(byInspector.groups.map((g) => g.id), ['BIZCC']);
  const street = D.arrivalBoard(e, {sort: 'street', inspectors: ['BIZCC']});
  assert.deepEqual(street.groups[0].stops.map((s) => D.arrivalStreet(s.address)), ['E PLACEHOLDER ST', 'N FIXTURE LN']);
  const time = D.arrivalBoard(e, {sort: 'time'});
  const incomplete = time.groups.find((g) => g.id === 'BIZBB');
  assert.deepEqual(incomplete.stops.map((s) => s.position), [1, 2]);   // no times: route order
  assert.deepEqual(times(), before);
  const none = D.arrivalBoard(e, {search: 'no such place'});
  assert.equal(none.counts.shown, 0);
  assert.match(D.arrivalBoardHtml(none, D.arrivalTrust(e, FETCHED, DAY)), /No inspection matches these filters/);
});

test('badges lead with the next stop not done and respect trust', () => {
  const e = env();
  const fresh = D.arrivalTrust(e, FETCHED, DAY);
  const old = D.arrivalTrust(e, FETCHED + 20 * MIN, DAY);
  assert.equal(D.arrivalBadge(e, pk('79999'), fresh), null);
  const done = D.arrivalBadge(e, pk('70001'), fresh);
  assert.equal(done.text, "Today's inspections completed");
  const two = D.arrivalBadge(e, pk('70003'), fresh);
  assert.equal(two.text, 'Inspection today ~11:17 AM (2 today)');
  assert.equal(two.stop, e.stops.find((s) => s.inspection_id === '810003').key);
  assert.equal(D.arrivalBadge(e, pk('70003'), old).text, 'Inspection today: time unavailable (2 today)');
  assert.equal(D.arrivalBadge(e, pk('70006'), fresh).text, 'Inspection today: time unavailable');
  assert.equal(D.arrivalBadge(env(ROUTE_ONLY), pk('70002'), D.arrivalTrust(env(ROUTE_ONLY), FETCHED, DAY)).timed, false);
});

test('board HTML escapes values, shows reasons and never repeats an id', () => {
  const o = copy(PROJECTED);
  o.stops[1].address = '<img src=x onerror=alert(1)> SAMPLE CT';
  const e = env(o);
  const html = D.arrivalBoardHtml(D.arrivalBoard(e, {}), D.arrivalTrust(e, FETCHED, DAY));
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
  assert.match(html, /No usable address/);
  assert.match(html, /Another stop on this route is missing information/);
  assert.match(html, /Inspector not covered by the projection model/);
  assert.match(html, /Unassigned Inspections/);
  assert.match(html, /Same order as another stop/);
  assert.match(html, /Low Confidence/);
  // Ids come from group positions only (6.66: the fold buttons' targets),
  // never from a permit, so a permit with two stops cannot repeat one.
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.every((id) => /^arr-stops-\d+$/.test(id)));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal((html.match(/data-stop="/g) || []).length, 11);
  const empty = copy(ROUTE_ONLY); empty.stops = []; empty.routes = []; empty.unassigned = [];
  empty.source.rows = 0;
  for (const key of Object.keys(empty.counts)) empty.counts[key] = 0;
  const ee = env(empty);
  assert.match(D.arrivalBoardHtml(D.arrivalBoard(ee, {}), D.arrivalTrust(ee, FETCHED, DAY)), /Routes may not be entered yet/);
});

test('the section exists only when the server offers routes', () => {
  assert.equal(D.arrivalsAvailable(null), false);
  assert.equal(D.arrivalsAvailable({route_source: 'not_verified'}), false);   // the shipped placeholder
  assert.equal(D.arrivalsAvailable({route_source: 'synthetic'}), true);       // a developer's fixture file
  assert.equal(D.sectionDef('insp'), null);
  assert.equal(D.sectionDef('bcr').label, 'Building Code Review');
});

test('automatic reads: the interval, a bounded doubling retry, and jitter', () => {
  const base = D.CONFIG.ARRIVALS.REFRESH_MINUTES * MIN;
  assert.equal(D.arrivalNextDelayMs(0, 0.5), base);
  assert.equal(D.arrivalNextDelayMs(1, 0.5), 30000);
  assert.equal(D.arrivalNextDelayMs(2, 0.5), 60000);
  assert.equal(D.arrivalNextDelayMs(50, 0.5), base);              // never longer than the interval
  assert.equal(D.arrivalNextDelayMs(0, 0), Math.round(base * 0.9));
  assert.equal(D.arrivalNextDelayMs(0, 1), Math.round(base * 1.1));
});

test('freshness line and change notices say what the page knows', () => {
  const e = env();
  const line = D.arrivalFreshnessText(e);
  assert.match(line, /^Routes for 12\/14\/2026 · read \d{1,2}:\d\d [AP]M CT · calculated \d{1,2}:\d\d [AP]M CT · snapshot [0-9a-f]{8}/);
  assert.equal(D.arrivalFreshnessText(null), '');
  const now = Date.parse('2026-12-14T16:05:00Z');
  assert.equal(D.arrivalChangeNotice(e, env(), now), '');               // same snapshot, same model
  const changed = copy(PROJECTED); changed.source.snapshot_hash = 'f'.repeat(64);
  assert.equal(D.arrivalChangeNotice(e, env(changed), now), 'Route change observed at 10:05 AM CT.');
  assert.equal(D.arrivalChangeNotice(e, env(ROUTE_ONLY), now).indexOf('Projection model changed at 10:05 AM CT.') >= 0, true);
  assert.equal(D.arrivalChangeNotice(null, e, now), '');
});

test('the printed board says which stops it shows', () => {
  assert.equal(D.arrivalFilterText({}), 'Showing every inspection; sorted by route order.');
  assert.equal(D.arrivalFilterText({search: ' main ', inspectors: ['BIZAA'], hideDone: true, sort: 'time'}, {BIZAA: 'Alex Example'}),
    'Showing search "main"; inspectors Alex Example; completed hidden; sorted by projected time.');
});

test('every stop row carries its permit for the shared link and copy handlers', () => {
  const e = env();
  const html = D.arrivalBoardHtml(D.arrivalBoard(e, {}), D.arrivalTrust(e, FETCHED + MIN, DAY, null));
  const rows = html.match(/<li class="arr-stop[^>]*>/g);
  assert.equal(rows.length, 11);
  for (const row of rows) assert.match(row, /data-record-id="SYN-/);
});

test('groups fold by inspector key, with a real button and matching ids', () => {
  const e = env();
  const board = D.arrivalBoard(e, {});
  const trust = D.arrivalTrust(e, FETCHED + MIN, DAY, null);
  const open = D.arrivalBoardHtml(board, trust);
  assert.equal((open.match(/class="arr-toggle" aria-expanded="true"/g) || []).length, 5);   // 4 inspectors + unassigned
  const ids = [...open.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(open, new RegExp('<div class="arr-stops-wrap" id="' + id + '"><div class="arr-stops-head"'));
  const folded = D.arrivalBoardHtml(board, trust, {'i:BIZAA': true, unassigned: true});
  assert.equal((folded.match(/aria-expanded="false"/g) || []).length, 2);
  assert.match(folded, /data-group="i:BIZAA"><h3><button type="button" class="arr-toggle" aria-expanded="false"/);
  assert.equal((folded.match(/<div class="arr-stops-wrap" id="[^"]+" hidden>/g) || []).length, 2);
  // Folded stops are still counted.
  assert.match(folded, /11 of 11 inspections/);
});

test('Copy List rows: the shown stops in board order, times only where allowed', () => {
  const e = env();
  const trust = D.arrivalTrust(e, FETCHED + MIN, DAY, null);
  const rows = D.arrivalCopyRows(D.arrivalBoard(e, {}), trust);
  assert.equal(rows.length, 11);
  assert.equal(D.ARRIVAL_COPY_COLUMNS.length, rows[0].length);
  assert.deepEqual([...D.ARRIVAL_COPY_COLUMNS.slice(2, 7)], ['Permit Number', 'Site Address', 'Inspection Type', 'Category', 'Projected Arrival']);
  const pat = rows.find((r) => r[0] === 'Pat Example' && r[6]);
  assert.match(pat[6], /^\d{1,2}:\d\d [AP]M$/);
  assert.ok(rows.every((r) => D.ARRIVAL_CATEGORIES.includes(r[5])), 'four categories only');
  assert.equal(rows[rows.length - 1][0], 'Unassigned');
  assert.equal(rows[rows.length - 1][11], 'No inspector assigned');
  const filtered = D.arrivalCopyRows(D.arrivalBoard(e, {search: 'SYN-2026-01003'}), trust);
  assert.deepEqual(Array.from(filtered, (r) => r[2]), ['SYN-2026-01003', 'SYN-2026-01003']);   // one row per inspection
  const noTimes = D.arrivalCopyRows(D.arrivalBoard(e, {}), Object.assign({}, trust, {showTimes: false}));
  assert.ok(noTimes.every((r) => r[6] === '' && r[7] === ''));
  for (const warning of [{stale:true}, {refreshFailed:true}]) {
    const copy = D.arrivalCopyRows(D.arrivalBoard(e, {}), Object.assign({}, trust, warning));
    assert.ok(copy.every(r => r[11].includes('Earlier route data')));
  }
  const table = D.listCopyTable(rows, D.ARRIVAL_COPY_COLUMNS);
  assert.equal(table.text.split('\r\n')[0], D.ARRIVAL_COPY_COLUMNS.join('\t'));
});

// 6.78: live progress from entered results; 6.84: entered time, status and notes.
const PROGRESS = JSON.parse(fs.readFileSync(path.join(DIR, 'derived_progress.json'), 'utf8'));
const byId = (e) => Object.fromEntries(e.stops.map((s) => [s.inspection_id, s]));

test('entered results: done, passed and re-projected stops are read and shown', () => {
  const e = env(PROGRESS);
  assert.equal(e.progress, 'applied');
  const s = byId(e);
  assert.equal(D.arrivalStopDone(s['810001']), true);
  assert.equal(D.arrivalStopDone(s['810002']), false, 'passed is not done: no result is entered');
  const trust = D.arrivalTrust(e, FETCHED, DAY);
  assert.ok(trust.lines.includes(D.ARRIVAL_PROGRESS_NOTE));
  assert.ok(!trust.lines.includes(D.ARRIVAL_PROJECTION_NOTE));
  const html = D.arrivalBoardHtml(D.arrivalBoard(e, {}), trust);
  // 6.84: the entered time, status and note in their own columns.
  assert.match(html, /<span class="arr-actual" title="The result time entered in Accela">8:42 AM<\/span><span class="arr-status arr-status-set">Approved<\/span><span class="arr-note">Footings poured to plan\. Rebar spacing checked\.<\/span>/);
  assert.match(html, /<span class="arr-actual" title="The result time entered in Accela">9:50 AM<\/span>/);
  assert.match(html, /<span class="arr-actual" title=""><\/span><span class="arr-status">Scheduled<\/span><span class="arr-note"><\/span>/);
  assert.match(html, /<span>Projected Arrival<\/span><span>Actual Arrival<\/span><span>Status<\/span><span>Notes<\/span>/);
  assert.match(html, /No result yet/);
  assert.match(html, /3 results entered; later stops follow the one entered at 9:50 AM/);
  // 6.85: a resulted stop whose route order Accela cleared is listed first,
  // without a stop number or a time; D-08: only the times that follow a
  // result are shown on such a route.
  const cleared = s['810012'];
  assert.equal(cleared.position, null);
  assert.equal(D.arrivalStopDone(cleared), true);
  assert.match(html, /6 of 6 stops · 5 permits · 9:50 AM–10:15 AM/);
  assert.ok(html.indexOf('data-stop="' + cleared.key + '"') < html.indexOf('data-stop="' + s['810001'].key + '"'));
  assert.match(D.arrivalStopHtml(cleared, trust), /<span class="arr-none arr-cleared" title="Accela cleared[^"]*">Resulted; route order cleared in Accela<\/span>.*8:20 AM/);
  assert.match(D.arrivalStopHtml(s['810004'], trust), /Projected from the inspector&#39;s latest entered result|Projected from the inspector's latest entered result/);
  const rows = D.arrivalCopyRows(D.arrivalBoard(e, {}), trust);
  const first = rows.find((r) => r[2] === s['810001'].parent.record_id);
  // Entered at 8:42, after the cleared stop's 8:20: its projection was
  // worked out without that stop, so none is shown (D-08).
  assert.deepEqual([first[6], first[11]], ['', 'No projected time: Accela cleared the route order of other stops on this route']);
  assert.deepEqual([...first.slice(8, 11)], ['8:42 AM', 'Approved', 'Footings poured to plan. Rebar spacing checked.']);
  assert.deepEqual([...D.ARRIVAL_COPY_COLUMNS.slice(8)], ['Actual Arrival', 'Status', 'Notes', 'Projection Note']);
  assert.ok(rows.some((r) => /No result entered yet/.test(r[11])));
  assert.ok(rows.some((r) => /Projected from the latest entered result/.test(r[11])));
  const clearedRow = rows.find((r) => r[2] === cleared.parent.record_id);
  assert.deepEqual([clearedRow[1], clearedRow[6], clearedRow[8], clearedRow[11]], ['', '', '8:20 AM', D.ARRIVAL_CLEARED_TEXT]);
  // The search reads the notes, and a malformed entered block is refused.
  assert.equal(D.arrivalBoard(e, {search: 'rebar'}).counts.shown, 1);
  const bad = copy(PROGRESS);
  bad.stops.find((x) => x.entered).entered.note = 7;
  assert.equal(D.parseArrivalEnvelope(bad, DAY).ok, false);
  // The badge leads with the next stop not done.
  const badge = D.arrivalBadge(e, D.arrivalStopParentKey(s['810001']), trust);
  assert.match(badge.text, /completed/);
});

test('progress fields are checked strictly but stay optional', () => {
  const old = copy(PROJECTED);
  delete old.progress;
  old.stops.forEach((s) => { delete s.actual; delete s.progress; });
  old.routes.forEach((r) => { delete r.progress; });
  assert.equal(env(old).progress, 'not_read', 'an earlier server sends no progress');
  const bad = (change) => { const o = copy(PROGRESS); change(o); return read(o).ok; };
  assert.equal(bad((o) => { o.stops[0].actual = {minutes: 522, time: '8:42'}; }), false);
  assert.equal(bad((o) => { o.stops[0].actual = {minutes: 2000, time: '8:42 AM'}; }), false);
  assert.equal(bad((o) => { o.stops[0].progress = 'late'; }), false);
  const again = (o) => o.stops.find((x) => x.inspection_id === '810004');
  assert.equal(again(PROGRESS).progress, 'updated');
  assert.equal(bad((o) => { again(o).prediction.basis = 'guess'; }), false);
  assert.equal(bad((o) => { again(o).progress = 'planned'; }), false, 'a re-projected time must say so');
  // 6.85: a cleared stop must come first, without a position or a time.
  const clearedOf = (o) => o.stops.find((x) => x.inspection_id === '810012');
  assert.equal(bad((o) => { clearedOf(o).position = 1; }), false);
  assert.equal(bad((o) => { const r = o.routes.find((x) => x.inspector_id === 'BIZAA'); r.stops.push(r.stops.shift()); }), false);
  assert.equal(bad((o) => { clearedOf(o).prediction = again(o).prediction; }), false);
  assert.equal(bad((o) => { o.routes[0].progress.through = 'soon'; }), false);
  assert.equal(bad((o) => { o.progress.state = 'maybe'; }), false);
  const unavailable = copy(STREET);
  unavailable.progress = {state: 'unavailable', results: null, updated: null};
  assert.match(D.arrivalTrust(env(unavailable), FETCHED, DAY).lines.join('\n'), /entered results could not be read/);
});

// 6.79: an earlier day's results (arrival_review.py's own answer).
const REVIEW = JSON.parse(fs.readFileSync(path.join(DIR, 'derived_review.json'), 'utf8'));
const review = (o) => { const r = D.parseArrivalReview(copy(o || REVIEW)); assert.ok(r.ok, r.problem); return r.review; };

test('earlier day: summary tiles, inspector table and grouped rows', () => {
  const r = review();
  const html = D.arrivalReviewHtml(r, {});
  assert.match(html, /<span class="m-n">9<\/span><span class="m-l">Results Entered/);
  assert.match(html, /<span class="m-n">17%<\/span><span class="m-l">1 Within The Window/);
  // 6.83 (maintainer): no explanatory box above the view; the column names explain.
  assert.doesNotMatch(html, /arr-trust|morning projection for|synthetic-street/);
  assert.match(html, /<th scope="col" title="When the result was entered in Accela[^"]*">Actual Arrival<\/th>/);
  // 6.83: a result sharing its minute with another site is still compared.
  assert.match(html, /Same minute as another site/);
  assert.equal((html.match(/Same minute as another site<\/span>/g) || []).length, 2);
  assert.match(html, /<table class="arr-acc arr-rv-sum">/);
  // 6.82: names only, sorted by name; the code only when there is no name.
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ' '), /BIZAA|BIZCC/, 'no codes in the visible text');
  assert.match(html, /<th scope="row">Pat Example<\/th>/);
  // 6.83: the name comes from the entered result (Jo Sample), sorted by name.
  assert.ok(html.indexOf('<th scope="row">Jo Sample') < html.indexOf('<th scope="row">Pat Example'));
  assert.ok(html.indexOf('<th scope="row">Pat Example') < html.indexOf('<th scope="row">Sam Test'));
  assert.match(html, /<tfoot><tr class="arr-acc-total"><th scope="row">All Inspectors<\/th><td>9<\/td><td>6<\/td><td>1<\/td><td>5<\/td><td>17%<\/td><td>\+120 min<\/td><td>120 min<\/td><td>3<\/td><td>1<\/td>/);
  // Column order: Permit, Site Address, Inspection Type, Category, Projected,
  // Actual, Difference, Inspection Status, Within / Outside (last).
  const heads = [...html.matchAll(/<th scope="col"(?: title="[^"]*")?>([^<]*)<\/th>/g)].map((m) => m[1]);
  assert.deepEqual(heads.slice(heads.indexOf('Permit'), heads.indexOf('Permit') + 9), ['Permit', 'Site Address',
    'Inspection Type', 'Category', 'Projected Arrival', 'Actual Arrival', 'Difference', 'Inspection Status', 'Within / Outside']);
  assert.match(html, /Was Final/, 'a type changed on site says what was projected');
  assert.match(html, /<td class="arr-status">Disapproved<\/td><td><span class="arr-flag"[^>]*>Outside by 105 min/, 'Accela status as entered, then the window');
  assert.match(html, /<tr data-stop="[^"]*810009" [^>]*class="arr-rv-flagged arr-rv-alert">/, 'more than 300 minutes off: the whole row is red');
  assert.equal((html.match(/arr-rv-alert/g) || []).length, 1);
  assert.match(html, /Entered time cannot be read/);
  // Rows with no projection sit in their inspector's own table.
  assert.match(html, /data-group="i:ZIZQQ"><h3><button[^>]*><span class="arr-caret" aria-hidden="true"><\/span><span class="arr-name">Jo Sample<\/span>[\s\S]*?<span class="arr-none">No projection<\/span>/);
  assert.doesNotMatch(html, /Entered, no projection/);
  assert.match(html, /data-group="nobody"><h3><button[^>]*><span class="arr-caret" aria-hidden="true"><\/span><span class="arr-name">Entered, no inspector<\/span>/);
  assert.match(html, /Projected, No Result Entered/);
  assert.match(html, /<td>Building<\/td>/);
  assert.match(html, /<td>Electric<\/td>/, 'Accela spellings fold into four categories');
  assert.equal((html.match(/data-record-id=/g) || []).length, r.rows.length + r.unentered.length);
  for (const show of ['flag', 'no_projection', 'unentered']) {
    assert.match(html, new RegExp('<button type="button" class="m-tile arr-rv-filter[^"]*" data-show="' + show + '" aria-pressed="false"'));
  }
  assert.match(D.arrivalReviewHtml(r, {show: 'flag'}), /data-show="flag" aria-pressed="true"/);
  // 6.83: a projected stop with no result that is no longer Scheduled stands out.
  assert.doesNotMatch(html, /arr-rv-unsched/);
  const moved = copy(REVIEW);
  moved.unentered[0].status = 'Rescheduled';
  assert.match(D.arrivalReviewHtml(review(moved), {}), /<tr data-stop="[^"]+" data-record-id="[^"]+" class="arr-rv-unsched">/);
});

test('earlier day: filters and the spreadsheet-shaped Copy List', () => {
  const r = review();
  const flagged = D.arrivalReviewHtml(r, {show: 'flag'});
  assert.equal((flagged.match(/<tr data-stop=/g) || []).length, 3);
  assert.match(flagged, /<span class="m-n">9<\/span>/, 'the summary keeps the whole day');
  assert.doesNotMatch(flagged, /Projected, No Result Entered/);
  const notCompared = D.arrivalReviewHtml(r, {show: 'no_projection'});
  assert.equal((notCompared.match(/<tr data-stop=/g) || []).length, 3);
  assert.doesNotMatch(notCompared, /Projected, No Result Entered/);
  const unentered = D.arrivalReviewHtml(r, {show: 'unentered'});
  assert.equal((unentered.match(/<tr data-stop=/g) || []).length, 1);
  assert.match(unentered, /<th scope="col">Inspector<\/th><th scope="col">Permit<\/th><th scope="col">Site Address<\/th><th scope="col">Inspection Type<\/th><th scope="col">Category<\/th><th scope="col">Projected Arrival<\/th><th scope="col">Inspection Status<\/th>/);
  const one = D.arrivalReviewHtml(r, {inspector: 'BIZCC'});
  assert.doesNotMatch(one, /<span class="arr-name">Pat Example<\/span>/);
  assert.match(one, /<span class="arr-name">Sam Test<\/span>/);
  const rows = D.arrivalReviewCopyRows(r, {});
  assert.equal(rows.length, r.rows.length + r.unentered.length);
  for (const row of rows) assert.equal(row.length, D.ARRIVAL_REVIEW_COPY_COLUMNS.length);
  assert.deepEqual([...D.ARRIVAL_REVIEW_COPY_COLUMNS.slice(0, 5)], ['Inspector', 'Permit Number', 'Site Address', 'Inspection Type', 'Category']);
  assert.deepEqual([...rows.map((x) => x[0]).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3)], ['Jo Sample', 'Pat Example', 'Sam Test']);
  const late = rows.find((x) => x[1] === 'SYN-2026-03001');
  assert.deepEqual([...late.slice(8)], ['10:40 AM', late[9], 'Disapproved', 'Outside', 105]);
  assert.ok(late[9] > 0, 'difference is actual minus projected');
  assert.ok(rows.some((x) => x[11] === 'No projection'));
  assert.ok(rows.some((x) => / \(was Final\)$/.test(x[3])));
  assert.ok(rows.every((x) => D.ARRIVAL_REVIEW_CATEGORIES.includes(x[4])));
  const none = rows.filter((x) => x[11] === 'No result entered');
  assert.equal(none.length, 1);
  assert.equal(none[0][8], '');
  assert.equal(D.arrivalReviewCopyRows(r, {show: 'flag'}).length, 3);
  assert.equal(D.arrivalReviewCopyRows(r, {show: 'unentered'}).length, 1);
  assert.equal(D.arrivalSignedMinutes(-8), '−8 min');
  assert.equal(D.arrivalSignedMinutes(12.4), '+12 min');
});

// 6.89 (maintainer): AM/PM slips are their own highlighted group, first.
test('earlier day: entered times that look like an AM/PM slip are grouped and highlighted', () => {
  const o = copy(REVIEW);
  const slip = o.rows.find((x) => x.reason === 'time_unreadable');
  slip.reason = 'am_pm';
  slip.actual = {minutes: 135, time: '2:15 AM'};
  const r = review(o);
  const html = D.arrivalReviewHtml(r, {});
  const group = html.match(/<section class="arr-group arr-rv-ampm-group" style="--arr-rows:1" data-group="ampm"><h3><button[^>]*><span class="arr-caret" aria-hidden="true"><\/span><span class="arr-name">AM\/PM<\/span>[\s\S]*?<\/section>/);
  assert.ok(group, 'an AM/PM group');
  assert.ok(html.indexOf('data-group="ampm"') < html.indexOf('data-group="i:'), 'ahead of the inspectors');
  assert.match(group[0], /1 inspection whose entered time looks like an AM\/PM slip/);
  assert.match(group[0], /<th scope="col">Inspector<\/th><th scope="col">Permit<\/th>/);
  assert.match(group[0], new RegExp('<tr data-stop="' + slip.key.replace(/\|/g, '\\|') + '" [^>]*class="arr-rv-ampm"><td>[^<]+</td>'));
  assert.match(group[0], /2:15 AM/);
  assert.match(group[0], /Entered time looks like an AM\/PM slip/);
  assert.equal((html.match(new RegExp('data-stop="' + slip.key.replace(/\|/g, '\\|') + '"', 'g')) || []).length, 1, 'not repeated in its inspector table');
  assert.equal((html.match(/data-record-id=/g) || []).length, r.rows.length + r.unentered.length);
  // Filters keep it where they would keep the row; Copy List puts it first.
  assert.match(D.arrivalReviewHtml(r, {show: 'no_projection'}), /data-group="ampm"/);
  assert.doesNotMatch(D.arrivalReviewHtml(r, {show: 'flag'}), /data-group="ampm"/);
  const rows = D.arrivalReviewCopyRows(r, {});
  assert.equal(rows.length, r.rows.length + r.unentered.length);
  assert.equal(rows[0][1], slip.parent.record_id);
  assert.equal(rows[0][11], 'Entered time looks like an AM/PM slip');
  // A day without one has no AM/PM group.
  assert.doesNotMatch(D.arrivalReviewHtml(review(), {}), /data-group="ampm"|arr-rv-ampm/);
});

test('earlier day: malformed answers are refused whole; failures explain', () => {
  const bad = (change) => { const o = copy(REVIEW); change(o); return D.parseArrivalReview(o).ok; };
  assert.equal(bad((o) => { o.rows[0].result = 'late'; }), false);
  assert.equal(bad((o) => { o.rows[0].diff = null; }), false);
  assert.equal(bad((o) => { o.rows[0].projected.projected = '8:30'; }), false);
  assert.equal(bad((o) => { o.summary.within = 'one'; }), false);
  assert.equal(bad((o) => { o.format = 'Other'; }), false);
  assert.equal(bad((o) => { o.rows[0].category = 'Zoning'; }), false, 'only the four categories');
  assert.equal(bad((o) => { delete o.unentered[0].category; }), false);
  const failed = D.parseArrivalReview({format: 'DashboardArrivalReview', schema: 1, date: DAY, state: 'failed', category: 'not_verified'});
  assert.match(D.arrivalReviewHtml(failed.review, {}), /live inspection source/);
  const injected = copy(REVIEW);
  injected.rows[0].address = '<img src=x>';
  assert.doesNotMatch(D.arrivalReviewHtml(review(injected), {}), /<img/);
});

test('deployment review: comparison identities, days, totals and model contracts are checked', () => {
  const bad = change => { const o = copy(REVIEW); change(o); assert.equal(D.parseArrivalReview(o, DAY).ok, false); };
  assert.equal(D.parseArrivalReview(copy(REVIEW), '2026-12-13').ok, false);
  bad(o => { o.rows[0].parent.id3 = 'OTHER'; });
  bad(o => { o.rows.push(copy(o.rows[0])); });
  bad(o => { o.summary.matched += 1; });
  bad(o => { o.inspectors[0].completed += 1; });
  bad(o => { o.model.identity.sha256 = 'bad'; });
  bad(o => { o.engine.engine_contract = 'unknown'; });
  bad(o => { o.rows[0].flag = !o.rows[0].flag; });
  bad(o => { o.date = '2026-02-30'; });
});

test('deployment review: completed-result and route budgets are independent', () => {
  const o = copy(REVIEW);
  const original = o.rows.find(r => r.result === 'no_projection');
  const n = D.CONFIG.ARRIVALS.MAX_STOPS + 1;
  o.rows = Array.from({length: n}, (_, i) => {
    const r = copy(original);
    r.inspection_id = String(990000 + i);
    r.key = [r.parent.agency, r.parent.id1, r.parent.id2, r.parent.id3, r.inspection_id].join('|');
    return r;
  });
  o.unentered = [];
  const summary = {completed: n, matched: 0, within: 0, outside: 0, flagged: 0, no_projection: n,
    not_usable: 0, unentered: 0, within_share: null, mean_diff: null, mean_abs: null};
  o.summary = copy(summary);
  o.inspectors = [Object.assign(copy(summary), {inspector_id: original.inspector_id, inspector_name: null})];
  assert.equal(D.parseArrivalReview(o, DAY).ok, true);
});

test('deployment review: a passed stop is not advertised as an upcoming arrival', () => {
  const e = env(PROGRESS);
  const s = byId(e)['810002'];
  const badge = D.arrivalBadge(e, D.arrivalStopParentKey(s), D.arrivalTrust(e, FETCHED, DAY));
  assert.equal(badge.timed, false);
  assert.match(badge.text, /no result entered yet/);
});

test('search: every word anywhere in the stop, as in the permit lists (6.83)', () => {
  assert.equal(D.arrivalSearchMatch(['SYN-2026-01003', '103 SAMPLE CT', 'BIZAA', 'Pat Example', 'Final'], 'pat final'), true);
  assert.equal(D.arrivalSearchMatch(['SYN-2026-01003', '103 SAMPLE CT', 'BIZAA', 'Pat Example', 'Final'], '  '), true);
  assert.equal(D.arrivalSearchMatch(['SYN-2026-01003', '103 SAMPLE CT', null, undefined], 'sample rough'), false);
  // Words do not join across columns.
  assert.equal(D.arrivalSearchMatch(['103 SAMPLE', 'CT'], 'sample ct'), true);
  assert.equal(D.arrivalSearchMatch(['103 SAMPLE', 'CT'], 'samplect'), false);
  const e = env(STREET);
  const all = D.arrivalBoard(e, {}).counts.shown;
  const byWords = D.arrivalBoard(e, {search: 'pat final'});
  assert.ok(byWords.counts.shown > 0 && byWords.counts.shown < all);
  assert.ok(byWords.groups.every(g => g.label === 'Pat Example'));
  assert.ok(byWords.groups.every(g => g.stops.every(s => s.inspection_type === 'Final')));
  const byCategory = D.arrivalBoard(e, {search: 'electric'});
  assert.ok(byCategory.groups.length > 0 && byCategory.groups.every(g => g.stops.every(s => s.category === 'Electric')));
});

test('search: the earlier day keeps rows and unentered stops with every word (6.83)', () => {
  const rv = D.parseArrivalReview(copy(REVIEW), DAY).review;
  const html = D.arrivalReviewHtml(rv, {search: 'sam test'});
  assert.match(html, /<span class="arr-name">Sam Test<\/span>/);
  assert.doesNotMatch(html, /<span class="arr-name">Pat Example<\/span>/);
  const rows = D.arrivalReviewCopyRows(rv, {search: 'sam test'});
  assert.ok(rows.length > 0 && rows.every(r => r[0] === 'Sam Test'));
  assert.equal(D.arrivalReviewCopyRows(rv, {search: 'no such words'}).length, 0);
  assert.match(D.arrivalReviewHtml(rv, {search: 'no such words'}), /No inspection matches these choices/);
  // The unentered stop is found by its status like any other column.
  const unentered = rv.unentered[0];
  const found = D.arrivalReviewCopyRows(rv, {show: 'unentered', search: unentered.status});
  assert.equal(found.length, 1);
});

test('status choices, search and copy use the status shown for an entered result', () => {
  const e = env(PROGRESS);
  const selected = D.arrivalBoard(e, {statuses: ['Approved']});
  assert.equal(selected.counts.shown, 3);
  assert.ok(D.arrivalCopyRows(selected, D.arrivalTrust(e, FETCHED, DAY)).every(row => row[9] === 'Approved'));
  assert.equal(D.arrivalBoard(e, {statuses: ['Scheduled'], search: 'rebar'}).counts.shown, 0);
  assert.equal(D.arrivalBoard(e, {search: 'scheduled 103'}).counts.shown, 1);
});

test('results failure is visible with projections disabled', () => {
  const e = env(ROUTE_ONLY);
  e.progress = 'unavailable';
  assert.match(D.arrivalTrust(e, FETCHED, DAY).lines.join(' '), /entered results could not be read/);
});

test('earlier day distinguishes a lost route order from an empty schedule', () => {
  const r = D.parseArrivalReview(copy(REVIEW), DAY).review;
  r.source.order_cleared = 3;
  assert.match(D.arrivalReviewHtml(r), /Accela cleared the route order for 3 inspections/);
  const empty = JSON.parse(fs.readFileSync(path.join(DIR, 'derived_review_empty.json'), 'utf8'));
  empty.unentered = []; empty.inspectors = [];
  empty.summary.projected = 0; empty.summary.unentered = 0;
  assert.match(D.arrivalReviewHtml(review(empty)), /Route stops were found/);
  empty.source.routes = 0;
  assert.match(D.arrivalReviewHtml(review(empty)), /No routed or completed inspections/);
  empty.source.order_cleared = -1;
  assert.equal(D.parseArrivalReview(empty).ok, false);
});

// 7.22 (INSP1): Needs Attention.
test('needs attention: unassigned work and stops waiting for a result, each once, from evidence only', () => {
  const e = env(PROGRESS);
  assert.equal(e.results, 'read');
  const s = byId(e);
  const attn = D.arrivalAttention(e);
  assert.equal(JSON.stringify(attn), JSON.stringify({[s['810011'].key]: ['unassigned'], [s['810002'].key]: ['no_result']}));
  const trust = D.arrivalTrust(e, FETCHED, DAY);
  const board = D.arrivalBoard(e, {attention: true});
  assert.equal(board.counts.shown, 2);
  assert.equal(board.attentionInfo.total, 2);
  // Route Order kept; only groups with a flagged stop are listed.
  assert.equal(board.groups.map((g) => g.id).join(), 'BIZAA');
  assert.equal(board.groups[0].stops.map((x) => x.inspection_id).join(), '810002');
  const html = D.arrivalBoardHtml(board, trust);
  assert.match(html, /2 inspections need attention today/);
  assert.match(html, /<span class="arr-attn">No result entered, though a later stop on this route has one<\/span>/);
  assert.match(html, /<span class="arr-attn">Not assigned to an inspector<\/span>/);
  assert.match(html, /1 route is missing information on a stop/);
  assert.match(html, /1 route has no projected times; this list does not use projected times/);
  assert.equal((html.match(/data-stop="/g) || []).length, 2, 'each stop once');
  const rows = D.arrivalCopyRows(board, trust);
  assert.deepEqual(JSON.parse(JSON.stringify(rows.map((r) => r[11].split('; ')[0]))),
    ['Needs attention: No result entered, though a later stop on this route has one', 'Needs attention: Not assigned to an inspector']);
  // Intersects the other filters.
  assert.equal(D.arrivalBoard(e, {attention: true, inspectors: ['BIZAA']}).counts.shown, 1);
  assert.equal(D.arrivalBoard(e, {attention: true, search: 'no such words'}).counts.shown, 0);
  assert.match(D.arrivalBoardHtml(D.arrivalBoard(e, {attention: true, search: 'zz'}), trust), /Nothing needs attention within these filters/);
  // A late-entered result removes the flag; a later stop's result adds one.
  const late = copy(PROGRESS);
  late.stops.find((x) => x.inspection_id === '810002').entered = {time: '9:10 AM', status: 'Approved', note: ''};
  assert.equal(D.arrivalAttention(env(late))[s['810002'].key], undefined);
  // Reassignment: the unassigned stop joins a route and is no longer flagged.
  const moved = copy(PROGRESS);
  const key = moved.unassigned.pop();
  const stop = moved.stops.find((x) => x.key === key);
  const route = moved.routes.find((r) => r.inspector_id === 'EIZXX');
  stop.inspector_id = 'EIZXX'; stop.position = route.stops.length + 1;
  route.stops.push(key);
  moved.counts.unassigned = 0;
  assert.equal(JSON.stringify(Object.keys(D.arrivalAttention(env(moved)))), JSON.stringify([s['810002'].key]));
});

test('needs attention: a display position is not evidence of a later route order', () => {
  for (const order of ['2', '2.7', '0', '-1', null, 'bad']) {
    const e = env(PROGRESS), s = byId(e);
    s['810003'].route_order = order;
    assert.equal(D.arrivalAttention(e)[s['810002'].key], undefined, String(order));
  }
  const e = env(PROGRESS), s = byId(e);
  s['810002'].route_order = '0';
  assert.equal(D.arrivalAttention(e)[s['810002'].key], undefined);
});

test('needs attention: an elapsed time alone never flags, and unread results never look clean', () => {
  const e = env(PROGRESS);
  // A projected time long past (the clock is not evidence): still only two.
  const trust = D.arrivalTrust(e, FETCHED + 600 * MIN, DAY);
  assert.equal(Object.keys(D.arrivalAttention(e)).length, 2);
  assert.match(D.arrivalAttentionLines(D.arrivalBoard(e, {attention: true}).attentionInfo, trust).join(' '), /Route data is old/);
  // Results not read: no "no result" claims, and the board says so.
  for (const state of ['unavailable', 'not_read']) {
    const off = copy(PROGRESS);
    off.entered_results = {state};
    const e2 = env(off);
    const attn = D.arrivalAttention(e2);
    assert.equal(Object.values(attn).map((r) => r[0]).join(), 'unassigned');
    const html = D.arrivalBoardHtml(D.arrivalBoard(e2, {attention: true, inspectors: ['BIZAA']}), D.arrivalTrust(e2, FETCHED, DAY));
    assert.match(html, /stops still waiting for a result cannot be checked/);
    assert.match(html, /Stops waiting for a result could not be checked/);
    assert.doesNotMatch(html, /Nothing needs attention/);
  }
  // An earlier server: no entered_results; progress applied means read.
  const old = copy(PROGRESS);
  delete old.entered_results;
  assert.equal(env(old).results, 'read');
  const older = copy(ROUTE_ONLY);
  delete older.entered_results;
  assert.equal(env(older).results, 'not_read');
  const bad = copy(PROGRESS);
  bad.entered_results = {state: 'maybe'};
  assert.equal(read(bad).ok, false);
  // A stop sharing its route order neither makes nor gets the claim.
  const dup = copy(PROGRESS);
  dup.stops.find((x) => x.inspection_id === '810009').entered = {time: '9:00 AM', status: 'Approved', note: ''};
  assert.equal(D.arrivalAttention(env(dup))[byId(env(dup))['810008'].key], undefined);
  // A failed source has nothing to claim.
  assert.equal(Object.keys(D.arrivalAttention({failed: true})).length, 0);
});

// 7.23 (INSP2): a permit and its inspections, by Accela identity only.
test('cross-view: parents match by agency and three ID parts, never by label', () => {
  assert.equal(D.arrivalParentKey('madison', '26SYN', '00000', '70003'), 'MADISON|26SYN|00000|70003');
  assert.equal(D.arrivalParentKey('MADISON', '26SYN', '', '70003'), '');
  assert.equal(D.arrivalParentKey('MADISON', '26SYN', '0|0', '70003'), '');
  // A loaded record needs a verified identity; its label plays no part.
  assert.equal(D.arrivalRecordParentKey({record_id: 'SYN-2026-01003'}), '');
  const rec = {record_id: 'TEST-LABEL', accela_id1: '26SYN', accela_id2: '00000', accela_id3: '70003'};
  assert.equal(D.arrivalRecordParentKey(rec), 'MADISON|26SYN|00000|70003');
  const input = copy(PROJECTED);
  // Identical labels on different parents; two labels on one parent.
  input.stops.find((s) => s.inspection_id === '810002').parent.record_id = 'SYN-2026-01003';
  input.stops.find((s) => s.inspection_id === '810004').parent.record_id = 'SYN-2026-OTHER';
  const e = env(input);
  const stops = D.arrivalParentStops(e, pk('70003'));
  assert.equal(stops.map((r) => r.stop.inspection_id).join(), '810003,810004', 'several stops, in route order');
  assert.equal(D.arrivalParentStops(e, pk('70002')).map((r) => r.stop.inspection_id).join(), '810002');
  // Route-only and unassigned parents are found too.
  assert.equal(D.arrivalParentStops(e, pk('70011'))[0].inspector, '');
});

test('cross-view: lookup states are distinct and a Madison date change hides yesterday', () => {
  const e = env(PROJECTED);
  const trust = D.arrivalTrust(e, FETCHED, DAY);
  const look = (read, t, key) => D.arrivalLookup(read, t || trust, key === undefined ? pk('70003') : key);
  assert.equal(look({env: e}, trust, '').state, 'no_key');
  assert.equal(look({env: null, loading: true}).state, 'loading');
  assert.equal(look({env: null}).state, 'unchecked');
  assert.equal(look({env: null, problem: 'x'}).state, 'unavailable');
  const failed = env({...copy(PROJECTED), source: {state: 'failed', category: 'timeout'}});
  assert.equal(look({env: failed}, D.arrivalTrust(failed, FETCHED, DAY)).state, 'unavailable');
  assert.equal(look({env: e}, trust, pk('79999')).state, 'none');
  const found = look({env: e});
  assert.equal(found.state, 'found');
  assert.equal(found.stale, false);
  assert.equal(look({env: e}, D.arrivalTrust(e, FETCHED + 600 * MIN, DAY)).stale, true);
  assert.equal(look({env: e, problem: 'later read failed'}).stale, true);
  // The next Madison day: yesterday's answer is never today's.
  const next = D.arrivalTrust(e, FETCHED + 24 * 60 * MIN, '2026-12-15');
  assert.equal(look({env: e}, next).state, 'other_day');
  assert.doesNotMatch(D.arrivalDetailsHtml(look({env: e}, next), next), /arr-goto/);
  // The section: one button per stop, keyed by the full stop key, escaped.
  const html = D.arrivalDetailsHtml(found, trust);
  assert.equal((html.match(/class="dr-btn arr-goto"/g) || []).length, 2);
  for (const r of found.stops) assert.ok(html.includes('data-arr-goto="' + r.stop.key + '"'));
  assert.match(html, /2 inspections on today&#39;s routes|2 inspections on today's routes/);
  assert.match(D.arrivalDetailsHtml(look({env: null}), trust), /arr-check-now/);
  assert.match(D.arrivalDetailsHtml(look({env: e}, trust, ''), trust), /no full Accela ID/);
  assert.match(D.arrivalDetailsHtml(look({env: e}, D.arrivalTrust(e, FETCHED + 600 * MIN, DAY)), trust), /Route data is old/);
  const evil = copy(PROJECTED);
  evil.stops[0].inspection_type = '<img src=x>';
  const e2 = env(evil);
  assert.doesNotMatch(D.arrivalDetailsHtml(D.arrivalLookup({env: e2}, trust, D.arrivalStopParentKey(e2.stops[0])), trust), /<img/);
});

test('a group whose stops miss information keeps its amber warning: the page builds the class name from the state', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../src/styles.css'), 'utf8');
  for (const name of ['incomplete', 'unassigned']) {
    assert.match(css, new RegExp('\\.arr-' + name + ' \\.arr-group-meta[^{]*\\{ color: var\\(--warn-ink\\)'), name);
    assert.match(css, new RegExp('\\.arr-' + name + '[ ,][^{]*\\{ border-color: var\\(--warn-bd\\)'), name);
  }
});
