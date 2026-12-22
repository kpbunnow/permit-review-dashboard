"use strict";
// Returning to a view (TRIAL-73, DV8). Issued permits and Certificate of
// Occupancy share permits, and the newest contact answer that covers a permit
// is shown (D-48). When both say "unchanged", the newest can still be the
// other one: the whole page is drawn again only if somebody it shows would
// differ. The hand-written cases are in tests/fixtures/contact_returns.cjs;
// the page's own loader reads them here and every redraw is counted.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {load} = require('./harness');
const R = require('../fixtures/contact_returns.cjs');

const TODAY = new Date(2099, 2, 18, 9, 0, 0);
const NAMES = {issued: 'issued', issued_contacts: 'issuedContacts', certificates: 'certificates', certificate_contacts: 'certificateContacts'};
const settle = async () => { for (let i = 0; i < 60; i++) await null; };

// The real loader and the real decision to draw; only the drawing is counted
// instead of done. Each request is held until the test answers it.
function page() {
  const clock = {now: TODAY.getTime()}, held = {}, bodies = {}, timers = [];
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
  const D = load({Date: Clock, AbortController, setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
    fetch: url => new Promise(done => { (held[url] = held[url] || []).push(done); })},
    'STATE.redraws = 0; STATE.painted = null; STATE.nextLoad = function(){ return ++_loadSeq; };' +
    'presentLoadedData = function(data){ STATE.redraws++; STATE.painted = data; _lastGoodData = data; };' +
    'updateReportMetadata = refreshLoadedTime = finishSuccessfulLoad = showStatusError = syncSourceRefresh = noteProblemAction = function(){};' +
    'readSavedFilters = function(){ return null; }; reviewType = function(){ return "issued"; };');
  D.STATE.today = new Date(TODAY);
  const url = name => D.REPORT_SOURCES[NAMES[name]].url;
  const reply = (name, what) => {
    if (what === 'fail') return {ok: false, status: 502, text: async () => 'not read', headers: {get: () => null}};
    if (what !== 'same') bodies[name] = what;
    const token = crypto.createHash('sha256').update(bodies[name]).digest('hex');
    return {ok: true, status: what === 'same' ? 204 : 200, text: async () => what === 'same' ? '' : what,
      headers: {get: h => h === 'X-Dashboard-Snapshot' ? token : null}};
  };
  // Timers of the page (the short wait that joins near-simultaneous answers).
  const draw = async () => { for (let i = 0; i < 4 && timers.length; i++) { timers.splice(0).forEach(fn => fn()); await settle(); } };
  const self = {D, clock, draw,
    ask: names => { D.loadReports(D.STATE.nextLoad(), names.map(n => NAMES[n])).catch(() => {}); },
    answer: async (name, what, nth = 0) => { held[url(name)].splice(nth, 1)[0](reply(name, what)); await settle(); },
    // One view's reports are read; returns how often the page was drawn.
    read: async (answers, apart) => {
      const before = D.STATE.redraws, names = Object.keys(answers);
      clock.now += 60000;
      self.ask(names);
      for (const name of apart === 'contacts first' ? names.slice().reverse() : names) {
        await self.answer(name, answers[name]);
        if (apart) await draw();
      }
      await draw();
      return D.STATE.redraws - before;
    }};
  return self;
}
const section = bucket => Object.values(bucket).map(c => [c[0], c[1] || '', c[2] || '']);
const shown = (p, id) => { const r = p.D.STATE.painted.permits.get(id); return section(r.contacts).concat(section(r.designers)); };
const lines = list => list.map(c => R.line(...c));
// Every permit whole, as drawn and as a drawing from the newest answers would
// be: a skipped redraw may leave no difference anywhere.
const whole = data => JSON.stringify(Array.from(data.permits.entries()));
async function opened(c, way) {
  const p = page();
  await p.read(R.openAnswers(way.A, c.A));
  await p.read(R.openAnswers(way.B, c.B));
  return p;
}
function check(p, want, where) {
  for (const id of [R.K, R.M]) {
    assert.deepEqual(shown(p, id), lines(want[id]), where + ' ' + id);
  }
  assert.equal(whole(p.D.STATE.painted), whole(p.D.combineReports()), where + ': whole records');
}

test('DV8: returning to a view draws the page again only when a shared contact differs', async () => {
  const wrong = [];
  for (const c of R.CASES) for (const way of R.DIRECTIONS) {
    const p = await opened(c, way), name = 'case ' + c.id + ' (' + c.title + '), back to ' + way.A;
    check(p, R.start(c), name + ' at the start');
    for (const [i, s] of c.steps.entries()) {
      const drawn = await p.read(R.stepAnswers(way[s.read], s));
      if (drawn !== s.redraws) wrong.push(name + ' step ' + (i + 1) + ': drawn ' + drawn + ', expected ' + s.redraws);
      check(p, s.shows, name + ' step ' + (i + 1));
    }
  }
  assert.deepEqual(wrong, []);
});

test('DV8: the reports of a view may arrive one at a time, in either order', async () => {
  for (const c of R.CASES) for (const way of R.DIRECTIONS) for (const apart of ['list first', 'contacts first']) {
    const p = await opened(c, way);
    for (const [i, s] of c.steps.entries()) {
      const drawn = await p.read(R.stepAnswers(way[s.read], s), apart), where = c.id + ' ' + way.A + ' ' + apart + ' step ' + (i + 1);
      if (!s.redraws) assert.equal(drawn, 0, where);
      check(p, s.shows, where);
    }
  }
});

// Many permits and any sequence of reads: what is drawn always equals a
// drawing from the newest answers, every record whole, and the page is never
// drawn again without a changed answer or a changed record.
test('DV8: over many permits and any sequence of reads, a redraw is skipped only when every record is the same', async () => {
  let seed = 73;
  const random = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const COUNT = 600, ids = Array.from({length: COUNT}, (_, i) => 'BLDNRC-2099-' + String(10000 + i));
  const person = (id, v) => { const mark = id.slice(-5);
    return [['Applicant', 'Owner'][v % 2], 'Pat Example ' + (v >> 1) % 2, '608-555-01' + String(v % 4).padStart(2, '0'), 'pat' + (v >> 2) % 2 + '.' + mark + '@example.com',
      {kind: ['contact', 'professional', 'application'][v % 3], sort: 1 + v % 3}]; };
  const base = {}; ids.forEach((id, i) => { base[id] = Array.from({length: i % 4}, (_, n) => person(id, i + n)); });
  const vary = (from, share) => { const out = {}; ids.forEach(id => { out[id] = share && !random(share) ? Array.from({length: random(4)}, () => person(id, random(24))) : from[id]; }); return out; };
  const lists = {issued: ids.filter((_, i) => i % 7), co: ids.filter((_, i) => i % 5)};
  let kept = 0, needed = 0;
  // How many permits' people differ between the two views: none, a few, many.
  for (const share of [0, COUNT / 2, 10]) {
    const p = page();
    await p.read(R.openAnswers('issued', {lists: lists.issued, contacts: base}));
    await p.read(R.openAnswers('co', {lists: lists.co, contacts: vary(base, share)}));
    for (let i = 0; i < 12; i++) {
      const before = whole(p.D.STATE.painted), from = p.D.REPORT_SOURCES, had = Object.values(NAMES).map(n => from[n].snapshot);
      const what = () => random(5) ? 'same' : 'fail';
      const drawn = await p.read(R.stepAnswers(['issued', 'co'][random(2)], {list: what(), contacts: random(6) ? what() : vary(base, share)}));
      const now = whole(p.D.STATE.painted), changed = Object.values(NAMES).some((n, k) => from[n].snapshot !== had[k]);
      assert.ok(now === whole(p.D.combineReports()), 'share ' + share + ' read ' + i + ': the page equals the newest answers');
      assert.equal(drawn, changed || now !== before ? 1 : 0, 'share ' + share + ' read ' + i);
      if (!changed) { if (drawn) needed++; else kept++; }
    }
  }
  assert.ok(kept > 5 && needed > 2, 'both outcomes were met: ' + kept + ', ' + needed);
});

// TRIAL-66: a request that fails late must not touch what a later one brought.
test('DV8: an earlier request that fails after a later one succeeded leaves the new data current', async () => {
  for (const way of R.DIRECTIONS) {
    const p = await opened(R.CASES[0], way), names = Object.values(R.VIEWS[way.B]).slice(0, 2);
    p.clock.now += 60000; p.ask(names);
    p.clock.now += 1000; p.ask(names);
    const fresh = R.stepAnswers(way.B, {list: 'same', contacts: R.people([R.PAT_MOVED], [R.MAX])});
    for (const name of names) await p.answer(name, fresh[name], 1);      // the later request
    await p.draw();
    const facts = () => JSON.stringify(names.map(n => { const s = p.D.REPORT_SOURCES[NAMES[n]];
      return [s.error, s.loading, s.readAt, s.readSeq, s.snapshot]; })), before = facts(), redraws = p.D.STATE.redraws;
    assert.ok(names.every(n => !p.D.REPORT_SOURCES[NAMES[n]].error && !p.D.REPORT_SOURCES[NAMES[n]].loading));
    for (const name of names) await p.answer(name, 'fail');               // the earlier one
    await p.draw();
    assert.equal(facts(), before, way.B);
    assert.equal(p.D.STATE.redraws, redraws, way.B);
    check(p, R.people([R.PAT_MOVED], [R.MAX]), way.B);
  }
});
