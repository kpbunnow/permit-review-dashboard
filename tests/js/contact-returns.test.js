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
    fetch: url => new Promise(done => { const started = String(clock.now); (held[url] = held[url] || []).push((name, what) => done(reply(name, what, started))); })},
    'STATE.redraws = 0; STATE.painted = null; STATE.nextLoad = function(){ return ++_loadSeq; };' +
    'presentLoadedData = function(data){ STATE.redraws++; STATE.painted = data; _lastGoodData = data; };' +
    'updateReportMetadata = refreshLoadedTime = finishSuccessfulLoad = showStatusError = syncSourceRefresh = noteProblemAction = function(){};' +
    'readSavedFilters = function(){ return null; }; reviewType = function(){ return "issued"; };');
  D.STATE.today = new Date(TODAY);
  const url = name => D.REPORT_SOURCES[NAMES[name]].url;
  const reply = (name, what, started) => {
    if (what === 'fail') return {ok: false, status: 502, text: async () => 'not read', headers: {get: () => null}};
    if (what !== 'same') bodies[name] = what;
    const token = crypto.createHash('sha256').update(bodies[name]).digest('hex');
    return {ok: true, status: what === 'same' ? 204 : 200, text: async () => what === 'same' ? '' : what,
      headers: {get: h => h === 'X-Dashboard-Snapshot' ? token : h === 'X-Dashboard-Read-Started' ? started : null}};
  };
  // Timers of the page (the short wait that joins near-simultaneous answers).
  const draw = async () => { for (let i = 0; i < 4 && timers.length; i++) { timers.splice(0).forEach(fn => fn()); await settle(); } };
  const self = {D, clock, draw,
    ask: names => { D.loadReports(D.STATE.nextLoad(), names.map(n => NAMES[n])).catch(() => {}); },
    answer: async (name, what, nth = 0) => { held[url(name)].splice(nth, 1)[0](name, what); await settle(); },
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

// TRIAL-66: an earlier request that ends late, failed or answered, must not
// touch what a later one for the same reports brought.
for (const [end, late] of [['fails', 'fail'], ['answers', {list: [R.K], contacts: R.people([R.SAM], [])}]])
test('DV8: an earlier request that ' + end + ' after a later one succeeded leaves the new data current', async () => {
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
    const old = late === 'fail' ? {} : R.stepAnswers(way.B, late);
    for (const name of names) await p.answer(name, old[name] || 'fail');  // the earlier one
    await p.draw();
    assert.equal(facts(), before, way.B);
    assert.equal(p.D.STATE.redraws, redraws, way.B);
    check(p, R.people([R.PAT_MOVED], [R.MAX]), way.B);
  }
});

// ---------------------------------------------------------------------------
// TRIAL-77: an answer that arrives after a later Refresh, which did not ask
// for that report again. It is the newest copy of the report, so the page must
// show it. Here the page's own Refresh (loadData), view switch (ensureSources)
// and downloaded file run, on a clock the test moves; every report but the
// four of these views is unavailable. The server is report_cache.py's in
// small: a read is one for everybody who asks while it runs, its copy is handed
// out for 20 seconds more and its failure for 5, and each answer says when its
// read started. skew: how far the computer's clock was set back meanwhile.
// gap: how long a request waits in the browser (six at a time to one server)
// before it reaches the server, so two reads asked for together start apart.
const KEEPS = 20000, KEEPS_ERROR = 5000;
const SOURCE = Object.assign({issuance: 'issuance', main: 'main', intake: 'intake'}, NAMES);
function desk(more = []) {
  const clock = {now: TODAY.getTime(), skew: 0}, held = [], timers = [], server = {}, self = {gap: () => 0};
  const readFor = name => {
    const mine = server[name] = server[name] || {}, now = clock.now + self.gap(name);
    if (mine.copy && now - mine.copy.done < KEEPS) return mine.copy;
    if (mine.error && now - mine.error.done < KEEPS_ERROR) return mine.error;
    return mine.run = mine.run || {name, started: now};
  };
  const finish = (read, body) => {
    const mine = server[read.name];
    Object.assign(read, {body, done: clock.now}); mine.run = null;
    if (body === 'fail') mine.error = read; else { mine.copy = read; mine.error = null; }
  };
  const own = Object.keys(NAMES).concat(more), snapshots = {}; let D, last = 0;
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock.now - clock.skew])); } static now() { return clock.now - clock.skew; } }
  const answerOf = (status, text, token, read) => ({ok: status === 200 || status === 204, status, text: async () => text,
    headers: {get: h => ({'X-Dashboard-Snapshot': token, 'X-Dashboard-Read-Started': read && String(read.started),
      'X-Dashboard-Fetched-At': read && new Date(Math.floor((read.done - clock.skew) / 1000) * 1000).toISOString(),
      'X-Dashboard-Fetch-Ms': read && String(read.done - read.started)})[h] || null}});
  D = load({Date: Clock, AbortController, performance: {now: () => clock.now}, console: Object.assign({}, console, {error() {}}),
    document: {readyState: 'loading', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      getElementById: () => ({textContent: '', classList: {add() {}}})},
    setTimeout: (fn, ms) => { timers.push({fn, at: clock.now + (ms || 0), id: ++last}); return last; },
    clearTimeout: id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    fetch: (url, options) => {
      const name = own.find(n => D.REPORT_SOURCES[SOURCE[n]].url === url);
      if (!name) return Promise.resolve(answerOf(502, 'not read'));
      return new Promise(done => held.push({name, read: readFor(name), load: D.STATE.probe().load, at: clock.now, had: options.headers['X-Dashboard-Snapshot'], done}));
    }},
    'STATE.redraws = 0; STATE.painted = null; STATE.view = "issued";' +
    'STATE.probe = function(){ return {load: _loadSeq, holding: !!_holdPaintSeq, busy: _loadInFlight, reports: (_lastGoodData || {}).reports}; };' +
    // One report read again by its own button (wireSourceRefresh).
    'STATE.again = function(id){ loadReports(_loadSeq, [id]).catch(function(){}); };' +
    'STATE.refresh = loadData; STATE.open = function(view){ STATE.view = view; ensureSources(); };' +
    // What handleFiles does once the file is read; with no list loaded it says so.
    'STATE.file = function(result){ try { commitFileReports([result], ++_fileSeq); } catch (err) { return; } _refreshRun++; _holdPaintSeq = 0; _loadInFlight = false; };' +
    // A drawing asks for what the open view still needs (applyViewChange).
    'presentLoadedData = function(data){ STATE.redraws++; STATE.painted = data; if (STATE.drawn) STATE.drawn(data); ensureSources(); _lastGoodData = data; };' +
    'refreshLoadedTime = finishSuccessfulLoad = showStatusError = showStatusLoading = syncSourceRefresh = setRefreshBusy = noteProblemAction = ' +
    'updateDataHealth = apply = updateSupportSummary = function(){}; rerenderIfEvidenceChanged = function(){ return false; };' +
    'readSavedFilters = function(){ return null; }; reviewType = function(){ return STATE.view; };');
  D.STATE.today = new Date(TODAY);
  Object.assign(self, {D, clock, held, own,
    // Moves the clock, running what falls due, in order.
    wait: async ms => {
      const until = clock.now + ms;
      await settle();
      for (;;) {
        const next = timers.filter(t => t.at <= until).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!next) break;
        timers.splice(timers.indexOf(next), 1); clock.now = Math.max(clock.now, next.at); next.fn(); await settle();
      }
      clock.now = until;
    },
    // Answers one request. Its read ends with "fail" or this body, unless it
    // has ended before: then everybody gets what it brought. "Unchanged" when
    // the page named that very copy.
    answer: async (request, body) => {
      if (clock.now < request.read.started) await self.wait(request.read.started - clock.now);
      held.splice(held.indexOf(request), 1);
      if (!request.read.done) finish(request.read, body);
      body = request.read.body;
      const token = crypto.createHash('sha256').update(body).digest('hex');
      if (body !== 'fail') snapshots[token] = body;
      request.done(body === 'fail' ? answerOf(502, 'not read') : request.had === token ? answerOf(204, '', token, request.read) : answerOf(200, body, token, request.read));
      await settle();
    },
    had: request => snapshots[request.had],
    asked: (name, nth = 0) => held.filter(r => r.name === name)[nth],
    refresh: async () => { D.STATE.refresh(); await settle(); },
    open: async view => { D.STATE.open(view); await settle(); }});
  return self;
}
const people2 = (p, id) => { const r = p.D.STATE.painted.permits.get(id); return r ? section(r.contacts).concat(section(r.designers)) : null; };
// What Permit Issuance reports (7.53): the permit's applicant, or nobody.
const ISSUED_TO = (id, v) => ['Applicant', 'Ira Example ' + v, '608-555-01' + id.slice(-2), 'ira' + v + '.k' + id.slice(-2) + '@example.com'];
const issuanceXml = who => '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection>' + Object.keys(who).map(id => '<Details RecordID="' + id +
  '" RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" Task="Permit Issuance" ProcessId="1" StepId="2"' +
  who[id].map(c => ' ApplicantName="' + c[1] + '" ApplicantPhone="' + c[2] + '" ApplicantEmail="' + c[3] + '"').join('') + ' />').join('') + '</Details_Collection></Issuance></Report>';
const PLAIN_LIST = [R.K, R.M];
const LABELS = {issued: 'Issued permits', co: 'Certificate of Occupancy'};
// One person per permit from the report or from intake, told apart by name.
const NAMED = {main: (id, v) => ['', 'Mel Example ' + v, '608-555-01' + id.slice(-2), 'mel' + v + '.k' + id.slice(-2) + '@example.com'],
  intake: (id, v) => ['Applicant', 'Ingrid Example ' + v, '608-555-01' + id.slice(-2), 'ingrid' + v + '.k' + id.slice(-2) + '@example.com']};
const mainXml = who => '<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>' + Object.keys(who).map(id => '<Details RECORD_ID="' + id +
  '" PlanReview_STATUS="Approved" ACTIVE_WORKFLOW="Permit Issuance"' + who[id].map(c => ' Prof_Business_Name="' + c[1] + '" Prof_Phone1="' + c[2] + '" Prof_Email="' + c[3] + '"').join('') + ' />').join('') + '</Details_Collection></Tablix1></Report>';
const intakeXml = who => '<Report xmlns="DashboardOnlineIntake" Name="DashboardOnlineIntake"><Intake><Details_Collection>' + Object.keys(who).map(id => '<Details RecordID="' + id +
  '" FiledDate="2099-03-16T00:00:00" RecordStatus="In Process" RecordGroup="Permitting" RecordType="Building"' + who[id].map(c => ' ApplicantName="' + c[1] + '" ApplicantPhone="' + c[2] + '" ApplicantEmail="' + c[3] + '"').join('') + ' />').join('') + '</Details_Collection></Intake></Report>';
const bodyOf = (name, what) => name === 'main' ? mainXml(what) : name === 'intake' ? intakeXml(what) : name === 'issuance' ? issuanceXml(what) : /contacts/.test(name) ? R.contactsXml(name, what) : R.listXml(name, what);
async function answerView(p, view, contacts, lists = PLAIN_LIST) {
  const v = R.VIEWS[view];
  await p.answer(p.asked(v.list), bodyOf(v.list, lists));
  await p.answer(p.asked(v.contacts), contacts === 'fail' ? 'fail' : bodyOf(v.contacts, contacts));
  await p.wait(300);
}
// Both views loaded, a Refresh in B, A opened while its contacts are slow, B
// opened and refreshed, then A again: A's contacts are still the ones asked
// for before that Refresh.
async function lateContacts(way, held) {
  const p = desk(), A = R.VIEWS[way.A], B = R.VIEWS[way.B];
  const old = R.people([R.PAT], [R.MAX]), other = R.people([], [R.MAX]);
  // K is on A's list only, so A's answer is the one shown for it.
  p.D.STATE.view = way.A; await p.refresh(); await answerView(p, way.A, old);
  await p.open(way.B); await answerView(p, way.B, other, [R.M]);
  await p.wait(60000); await p.refresh(); await answerView(p, way.B, other, [R.M]);
  await p.wait(60000); await p.open(way.A);
  await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST)); await p.wait(300);
  await p.wait(60000); await p.open(way.B); await p.refresh();
  assert.equal(p.held.length, 3, 'the slow contacts and the two reports of the Refresh');
  if (held) return p;
  await answerView(p, way.B, other, [R.M]);
  await p.open(way.A);
  await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST)); await p.wait(300);
  assert.deepEqual(p.held.map(r => r.name), [A.contacts]);
  assert.deepEqual(people2(p, R.K), lines([R.PAT]));
  return p;
}
const badge = (p, way) => p.D.freshnessState(p.D.STATE.probe().reports[NAMES[R.VIEWS[way.A].contacts]], new Date(p.clock.now));

test('TRIAL-77: contacts that answer after a later Refresh in the other view are drawn, once, and their badge ends', async () => {
  for (const way of R.DIRECTIONS) {
    const A = R.VIEWS[way.A], moved = R.people([R.PAT_MOVED], [R.MAX]), same = R.people([R.PAT], [R.MAX]);
    for (const [what, body, redraws, shows, state] of [['another address', bodyOf(A.contacts, moved), 1, [R.PAT_MOVED], 'current'],
      ['nobody', bodyOf(A.contacts, R.people([], [R.MAX])), 1, [], 'current'],
      ['unchanged', bodyOf(A.contacts, same), 0, [R.PAT], 'current'], ['a failure', 'fail', 0, [R.PAT], 'stale']]) {
      const p = await lateContacts(way), before = p.D.STATE.redraws, where = way.A + ', ' + what;
      assert.equal(badge(p, way), 'refreshing', where);
      await p.answer(p.held[0], body); await p.wait(300);
      // Asked for before the Refresh, they are read once more when drawn.
      assert.deepEqual(p.held.map(r => [r.name, r.load]), redraws ? [[A.contacts, 3]] : [], where + ' reads');
      if (redraws) { await p.answer(p.held[0], body); await p.wait(300); }
      assert.deepEqual(people2(p, R.K), lines(shows), where);
      assert.equal(p.D.STATE.redraws - before, redraws, where + ' redraws');
      assert.equal(badge(p, way), state, where + ' badge');
      assert.equal(whole(p.D.STATE.painted), whole(p.D.combineReports()), where + ': whole records');
    }
  }
});

test('TRIAL-77: contacts that answer while a later Refresh is running wait for its one redraw', async () => {
  for (const way of R.DIRECTIONS) {
    const A = R.VIEWS[way.A], p = await lateContacts(way, true), before = p.D.STATE.redraws;
    await p.answer(p.asked(A.contacts), bodyOf(A.contacts, R.people([R.PAT_MOVED], [R.MAX]))); await p.wait(300);
    assert.equal(p.D.STATE.redraws, before, 'held');
    await answerView(p, way.B, R.people([], [R.MAX]), [R.M]);
    assert.equal(p.D.STATE.redraws - before, 1);
    assert.deepEqual(people2(p, R.K), lines([R.PAT_MOVED]));
    assert.equal(badge(p, way), 'current');
  }
});

// V's sequences: K20 is on both lists. A's contacts were read while the old
// address was on file, B's Refresh after it changed.
test('TRIAL-77: contacts read before a Refresh in the other view never win, however late they arrive or are handed out again', async () => {
  const old = R.people([R.PAT], [R.MAX]), now = R.people([R.PAT_MOVED], [R.MAX]);
  for (const way of R.DIRECTIONS) for (const joined of [false, true]) {
    const p = desk(), A = R.VIEWS[way.A], where = way.A + (joined ? ', a read joined' : ', a copy');
    p.D.STATE.view = way.A; await p.refresh(); await answerView(p, way.A, old);
    await p.open(way.B); await answerView(p, way.B, old);
    await p.wait(60000); await p.refresh(); await answerView(p, way.B, old);
    await p.wait(60000); await p.open(way.A);
    await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST));
    await p.wait(60000); await p.open(way.B); await p.refresh(); await answerView(p, way.B, now);
    assert.deepEqual(people2(p, R.K), lines([R.PAT_MOVED]), where);
    if (joined) {
      // A's own Refresh asks again while that read still runs.
      await p.wait(60000); await p.open(way.A); await p.refresh();
      assert.equal(p.asked(A.contacts, 0).read, p.asked(A.contacts, 1).read, where);
      await p.answer(p.asked(A.contacts, 1), bodyOf(A.contacts, old));
      await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST)); await p.wait(300);
    } else {
      await p.wait(1000); await p.open(way.A); await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST));
      await p.answer(p.asked(A.contacts), bodyOf(A.contacts, old)); await p.wait(300);
      // Once drawn or opened again, A asks again and gets the same copy.
      await p.open(way.B); await p.refresh(); await answerView(p, way.B, now);
      await p.open(way.A); const again = p.asked(A.contacts);
      assert.ok(again && again.read.done, where + ': handed out again');
      while (p.held.length) await p.answer(p.held[0], 'fail');
      await p.wait(300);
    }
    assert.deepEqual(people2(p, R.K), lines([R.PAT_MOVED]), where + ', at the end');
    assert.equal(badge(p, way), 'current', where);
  }
});

// D-35 in the page's own loader, by hand: M has nobody on file, G joins the list.
test('D-35: contacts read before a permit joined its list, or read again without the list, never say that nobody is on file', async () => {
  const G = 'BLDNRC-2099-00022', none = 'No contact on file';
  for (const way of R.DIRECTIONS) {
    const p = desk(), A = R.VIEWS[way.A], people = R.people([R.PAT], []), say = id => p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now));
    p.D.STATE.view = way.A; await p.refresh(); await answerView(p, way.A, people);
    assert.deepEqual([say(R.K), say(R.M)], ['', none], way.A);
    // Ten seconds later the list is new; the server hands the same contacts out again.
    await p.wait(10000);
    await p.refresh(); const list = p.asked(A.list); list.read = {name: A.list, started: p.clock.now};
    await p.answer(list, bodyOf(A.list, [R.K, R.M, G]));
    assert.ok(p.asked(A.contacts).read.done, 'handed out again');
    await p.answer(p.asked(A.contacts)); await p.wait(300);
    assert.deepEqual([say(R.K), say(R.M), say(G)], ['', none, 'Contacts are not loaded yet. Refresh data to load them.'], way.A);
    await p.wait(60000); await p.refresh(); await answerView(p, way.A, people, [R.K, R.M, G]);
    assert.deepEqual([say(R.K), say(R.M), say(G)], ['', none, none], way.A + ', both read');
    // Only the contacts again, later than one slow read could explain.
    await p.wait(300000); p.D.STATE.again(NAMES[A.contacts]); await settle();
    assert.deepEqual([say(R.K), say(R.M)], ['', none], way.A + ': the copy on screen still answers');
    await p.answer(p.asked(A.contacts), bodyOf(A.contacts, people)); await p.wait(300);
    assert.deepEqual([say(R.K), say(R.M)], ['', 'Contacts cannot be confirmed. Refresh data to try again.'], way.A + ', contacts alone');
    // A Refresh whose contacts are in, while the list is still awaited: M has
    // somebody now, not drawn yet.
    await p.wait(60000); await p.refresh();
    await p.answer(p.asked(A.contacts), bodyOf(A.contacts, R.people([R.PAT], [R.MAX])));
    assert.deepEqual([say(R.K), say(R.M)], ['', 'Contacts are still loading.'], way.A + ', not drawn yet');
    await p.answer(p.asked(A.list), bodyOf(A.list, [R.K, R.M, G])); await p.wait(300);
    assert.deepEqual([say(R.K), say(R.M), say(G)], ['', '', none], way.A + ', drawn');
    // The list alone again, which fails, then at once the contacts alone.
    await p.wait(30000); p.D.STATE.again(NAMES[A.list]); await settle(); await p.answer(p.asked(A.list), 'fail'); await p.wait(300);
    assert.equal(say(G), none, way.A + ': the contacts were read with the list on screen');
    p.D.STATE.again(NAMES[A.contacts]); await settle(); await p.answer(p.asked(A.contacts), bodyOf(A.contacts, people)); await p.wait(300);
    assert.equal(say(G), 'The ' + (way.A === 'co' ? 'Certificate of Occupancy' : 'Issued permits') + ' list could not be refreshed. Contacts cannot be confirmed. Refresh data to try again.', way.A);
  }
});

// V's finding on #348, by hand. K has nobody and N somebody, both on both lists;
// the other view was read last, so its answer is the one shown.
test('D-35: contacts the open view could not read are said, also for a permit the other view answers for', async () => {
  const N = 'BLDNRC-2099-00022', lists = [R.K, R.M, N], people = {[N]: [R.SAM]}, none = 'No contact on file';
  for (const way of R.DIRECTIONS) for (const later of [300000, 5 * 3600000]) for (const first of [false, true]) {
    const p = desk(), A = R.VIEWS[way.A], where = way.A + ', ' + later / 60000 + ' min' + (first ? ', first opening' : '');
    const say = id => p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now));
    const button = id => !p.D.noContactOnFile(p.D.STATE.painted.permits.get(id), new Date(p.clock.now));
    if (!first) { p.D.STATE.view = way.A; await p.refresh(); await answerView(p, way.A, people, lists); await p.wait(300000); await p.open(way.B); }
    else { p.D.STATE.view = way.B; await p.refresh(); }
    await answerView(p, way.B, people, lists);
    const shown = p.D.freshTime(new Date(Math.floor(p.D.REPORT_SOURCES[R.VIEWS[way.B].ids[1]].at / 1000) * 1000), new Date(p.clock.now + later));
    assert.deepEqual([say(R.K), say(N)], [none, ''], where);
    await p.wait(later); await p.open(way.A);
    if (!first) await p.refresh();
    await answerView(p, way.A, 'fail', lists);
    const advice = ' Refresh data to try again.', person = people2(p, N);
    assert.deepEqual([say(R.K), say(N)], ['Contacts could not be refreshed. The copy from ' + shown + ' has no contact for this permit.' + advice,
      'Contacts could not be refreshed; the copy shown is from ' + shown + '.' + advice], where);
    assert.ok(button(R.K), where + ': the row keeps its button');
    assert.deepEqual(person, lines([R.SAM]), where + ': the people are still the newest answer\'s (D-48)');
    // In the view that answered, nothing of its own is missing.
    if (later < 3600000) { await p.open(way.B); assert.deepEqual([say(R.K), say(N)], [none, ''], where + ', in ' + way.B); await p.open(way.A); }
    while (p.held.length) await p.answer(p.held[0], 'fail');
    await p.wait(60000); await p.refresh(); await answerView(p, way.A, people, lists);
    assert.deepEqual([say(R.K), say(N), button(R.K)], [none, '', false], where + ', recovered');
  }
});

// V's finding on the combined 7.51, by hand: the list alone is read again after the
// contacts (its own Retry). N joined it meanwhile: nobody read its contacts.
test('D-35, D-48: a permit that joined with the list\'s own Retry is not loaded yet, and keeps the other view\'s people', async () => {
  const N = 'BLDNRC-2099-00022', none = 'No contact on file', joined = [R.K, R.M, N], unread = 'Contacts are not loaded yet. Refresh data to load them.';
  for (const way of R.DIRECTIONS) {
    const A = R.VIEWS[way.A], B = R.VIEWS[way.B], people = R.people([R.PAT], []);
    const say = (p, id) => p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now));
    const retry = async (p, name, body) => { p.D.STATE.again(NAMES[name]); await settle(); await p.answer(p.asked(name), body); await p.wait(300); };
    for (const later of [60000, 300000, 180 * 60000]) for (const other of [false, true]) {
      const where = way.A + ', ' + later / 60000 + ' min' + (other ? ', read in the other view' : '');
      const p = desk();
      if (other) { p.D.STATE.view = way.B; await p.refresh(); await answerView(p, way.B, Object.assign({[N]: [R.SAM]}, people), joined); await p.wait(60000); await p.open(way.A); }
      else { p.D.STATE.view = way.A; await p.refresh(); }
      await answerView(p, way.A, people);
      await p.wait(60000); await p.refresh();
      await p.answer(p.asked(A.contacts), bodyOf(A.contacts, people)); await p.answer(p.asked(A.list), 'fail'); await p.wait(300);
      assert.deepEqual([say(p, R.K), say(p, R.M)], ['', 'The ' + LABELS[way.A] + ' list could not be refreshed. Contacts cannot be confirmed. Refresh data to try again.'], where);
      await p.wait(later); const before = p.D.STATE.redraws;
      await retry(p, A.list, bodyOf(A.list, joined));
      assert.equal(p.D.STATE.redraws - before, 1, where + ' redraws');
      assert.deepEqual([say(p, R.K), say(p, R.M)], ['', none], where + ': the others are known');
      assert.deepEqual(people2(p, N), other ? lines([R.SAM]) : [], where + ': people');
      assert.equal(say(p, N), other ? 'Contacts cannot be confirmed. Refresh data to try again.' : unread, where);
      assert.equal(p.D.noContactOnFile(p.D.STATE.painted.permits.get(N), new Date(p.clock.now)), false, where + ': the row keeps its button');
      // The contacts' own Retry reads them after that list: N may have left it
      // since (V, #362). A Refresh then reads them with the list.
      await p.wait(30000);
      if (other) {
        await retry(p, A.contacts, bodyOf(A.contacts, people));
        assert.deepEqual([say(p, N), people2(p, N)], ['Contacts cannot be confirmed. Refresh data to try again.', lines([R.SAM])], where + ', the contacts read again alone');
        await p.wait(30000);
      }
      await p.refresh(); await answerView(p, way.A, people, joined);
      assert.deepEqual([say(p, N), people2(p, N)], [none, []], where + ', read again');
    }
    // Both Retries within 20 seconds: the contacts handed out again are the same read.
    const c = desk(); c.D.STATE.view = way.A; await c.refresh(); await answerView(c, way.A, people); await c.wait(60000); await c.refresh();
    await c.answer(c.asked(A.contacts), bodyOf(A.contacts, people)); await c.answer(c.asked(A.list), 'fail'); await c.wait(6000);
    await retry(c, A.list, bodyOf(A.list, joined)); await c.wait(5000);
    c.D.STATE.again(NAMES[A.contacts]); await settle(); assert.ok(c.asked(A.contacts).read.done, 'the same copy');
    await c.answer(c.asked(A.contacts)); await c.wait(300);
    assert.deepEqual([say(c, R.M), say(c, N)], [none, unread], way.A + ', both Retries');
    // On a first opening whose list fails, the contacts speak for no list at all.
    const p = desk(); p.D.STATE.view = way.A; await p.refresh();
    await p.answer(p.asked(A.contacts), bodyOf(A.contacts, people)); await p.answer(p.asked(A.list), 'fail'); await p.wait(120000);
    await retry(p, A.list, bodyOf(A.list, joined));
    assert.deepEqual([say(p, R.K), say(p, R.M), say(p, N)], ['', unread, unread], way.A + ', first opening');
    // The list's Retry answers while the contacts are still being read.
    const q = desk(); q.D.STATE.view = way.A; await q.refresh(); await answerView(q, way.A, people);
    await q.wait(60000); await q.open(way.B); await answerView(q, way.B, Object.assign({[N]: [R.SAM]}, people), joined); await q.refresh(); await answerView(q, way.B, Object.assign({[N]: [R.SAM]}, people), joined);
    await q.wait(60000); await q.open(way.A);
    await q.answer(q.asked(A.list), 'fail'); await q.wait(30000);
    await retry(q, A.list, bodyOf(A.list, joined));
    await q.answer(q.asked(A.contacts), bodyOf(A.contacts, people)); await q.wait(300);
    assert.deepEqual([say(q, R.M), people2(q, N)], [none, lines([R.SAM])], way.A + ', the contacts answer last');
  }
});

// V's finding on 7.51 at efd78e1, by hand. The other view read Kay for K; then Kay
// is removed in Accela. This view's list fails, its contacts have nobody for K,
// and the list's own Retry follows. Or K joined this list only then: the page
// sees the same, so Kay stays (D-48) and the page says that it cannot tell.
test('D-35, D-48: a person only the older answer of the other view names stays and is never shown as current', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], remark = 'Contacts cannot be confirmed. Refresh data to try again.';
  for (const way of R.DIRECTIONS) for (const nobody of [false, true]) for (const later of [60000, 5 * 3600000]) {
    const p = desk(), A = R.VIEWS[way.A], where = way.A + (nobody ? ', nobody' : ', Kay') + ', ' + later / 60000 + ' min', gone = R.people([], [R.MAX]);
    const state = () => { const r = p.D.STATE.painted.permits.get(R.K), now = new Date(p.clock.now); return [p.D.contactNote(r, now), !!people2(p, R.K).length || !p.D.noContactOnFile(r, now)]; };
    const again = async (name, body) => { p.D.STATE.again(NAMES[name]); await settle(); if (body) { await p.answer(p.asked(name), body); await p.wait(300); } };
    const kept = nobody ? [] : lines([KAY]);
    p.D.STATE.view = way.B; await p.refresh(); await answerView(p, way.B, R.people(nobody ? [] : [KAY], [R.MAX]));
    await p.wait(60000); await p.open(way.A);
    await p.answer(p.asked(A.list), 'fail'); await p.answer(p.asked(A.contacts), bodyOf(A.contacts, gone)); await p.wait(later);
    const drawn = p.D.STATE.redraws; await again(A.list, bodyOf(A.list, PLAIN_LIST));
    assert.equal(p.D.STATE.redraws - drawn, 1, where + ' redraws');
    assert.deepEqual([people2(p, R.K), state()], [kept, [remark, true]], where);
    // Kay is offered in every view, so every view says it (TRIAL-85). Where
    // nobody is offered, the other view's own answer has nobody, as it says.
    for (const view of [way.B, 'plan']) {
      p.D.STATE.view = view;
      const words = !nobody ? remark.replace('Refresh data', view === 'plan' ? 'Open Issued permits and refresh data there' : 'Refresh data')
        : later === 60000 ? 'No contact on file' : null;
      if (words) assert.deepEqual([people2(p, R.K), state()], [kept, [words, !nobody]], where + ', in ' + view);
    }
    p.D.STATE.view = way.A;
    // This view's contacts are read again: running, failed, tried again.
    await p.wait(30000); await again(A.contacts);
    assert.deepEqual([people2(p, R.K), state()], [kept, ['Contacts are still loading.', true]], where + ', running');
    await p.answer(p.asked(A.contacts), 'fail'); await p.wait(300);
    assert.equal(people2(p, R.K).length, kept.length); assert.match(state()[0], /^Contacts could not be refreshed[.;]/, where + ', failed');
    await p.wait(30000); await again(A.contacts); assert.equal(state()[0], 'Contacts are still loading.', where + ', tried again');
    // Read after the list, the contacts cannot say that K has nobody (V, #362).
    await p.answer(p.asked(A.contacts), bodyOf(A.contacts, gone)); await p.wait(300);
    assert.deepEqual([people2(p, R.K), state()], [kept, [remark, true]], where + ', the contacts alone');
    // A complete read covers the permit: Kay is gone, and nothing is left to say.
    await p.wait(30000); await p.refresh(); await answerView(p, way.A, gone);
    assert.deepEqual([people2(p, R.K), state()], [[], ['No contact on file', false]], where + ', covered');
  }
});

// TRIAL-85: every order in which that person can come to be offered or go, by
// hand. Kay (K) and Max (M) are on both lists; this view reads that Kay is gone.
// After each event: who K and M are offered, and what is said of K in this view
// (A), the other one (B) and Building Code. M is never in doubt, and nobody is
// ever offered for another permit.
test('TRIAL-85: in any order of late, failed and retried reads, every view that offers the person says the same', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], NONE = 'No contact on file';
  const UNSURE_ = 'Contacts cannot be confirmed. Refresh data to try again.', LOADING = 'Contacts are still loading.';
  const inPlan = words => words.replace('Refresh data', 'Open Issued permits and refresh data there');
  for (const way of R.DIRECTIONS) {
    const A = R.VIEWS[way.A], B = R.VIEWS[way.B], gone = R.people([], [R.MAX]), had = R.people([KAY], [R.MAX]);
    const start = async () => { const p = desk(); p.D.STATE.view = way.B; await p.refresh(); await answerView(p, way.B, had); await p.wait(60000); return p; };
    const again = async (p, name, body) => { p.D.STATE.again(NAMES[name]); await settle(); if (body) { await p.answer(p.asked(name), body); await p.wait(300); } };
    const at = (p, where, kay, a, b = a, plan = inPlan(a)) => {
      const view = p.D.STATE.view, now = new Date(p.clock.now), records = p.D.STATE.painted.permits;
      assert.deepEqual([people2(p, R.K), people2(p, R.M)], [kay ? lines([KAY]) : [], lines([R.MAX])], way.A + ', ' + where + ': people');
      for (const [name, words] of [[way.A, a], [way.B, b], ['plan', plan]]) {
        p.D.STATE.view = name;
        if (words !== null) assert.equal(p.D.contactNote(records.get(R.K), now), words, way.A + ', ' + where + ', in ' + name);
        // words null: that view's own read failed, which is said of M too.
        if (words !== null) assert.equal(p.D.contactNote(records.get(R.M), now), '', way.A + ', ' + where + ', M in ' + name);
      }
      p.D.STATE.view = view;
    };
    // Ordinary use: the list and its contacts together, in either order.
    for (const order of [[A.list, A.contacts], [A.contacts, A.list]]) {
      const p = await start(); at(p, 'only the other view read', true, '');
      await p.open(way.A); for (const n of order) { await p.answer(p.asked(n), /contacts/.test(n) ? bodyOf(n, gone) : bodyOf(n, PLAIN_LIST)); await p.wait(300); }
      at(p, 'read together, ' + order[0] + ' first', false, NONE);
    }
    for (const order of ['list', 'contacts']) {
      const p = await start(), events = {list: () => p.answer(p.asked(A.list), 'fail'), contacts: () => p.answer(p.asked(A.contacts), bodyOf(A.contacts, gone))};
      await p.open(way.A);
      await events[order](); await p.wait(300); at(p, order + ' answers first', true, '');   // K is on the other list alone
      await events[order === 'list' ? 'contacts' : 'list'](); await p.wait(300); at(p, 'the list failed', true, '');
      await p.wait(60000); await again(p, A.list, bodyOf(A.list, PLAIN_LIST));
      at(p, 'the list retried alone', true, UNSURE_);
      // The page says it as soon as the reports say it, not only when drawn again.
      await p.wait(6 * 3600000); { const later = p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now)); assert.equal(later, UNSURE_, way.A + ', hours later'); }
      p.D.STATE.view = way.B; assert.equal(p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now)), UNSURE_, way.B + ', hours later'); p.D.STATE.view = way.A;
      // The contacts alone again: running, then with that list.
      await again(p, A.contacts); { const r = p.D.STATE.painted.permits.get(R.K); for (const v of [way.A, way.B]) { p.D.STATE.view = v; assert.equal(p.D.contactNote(r, new Date(p.clock.now)), LOADING, way.A + ' running, in ' + v); } p.D.STATE.view = way.A; }
      await p.answer(p.asked(A.contacts), bodyOf(A.contacts, gone)); await p.wait(300);
      // Read after the list, they cannot say that Kay is gone (V, #362); a full read can.
      at(p, 'the contacts read again alone', true, UNSURE_);
      await p.wait(30000); await p.refresh(); await answerView(p, way.A, gone); at(p, 'both read again', false, NONE);
    }
    const gap = async () => { const p = await start(); await p.open(way.A); await p.answer(p.asked(A.list), 'fail'); await p.answer(p.asked(A.contacts), bodyOf(A.contacts, gone));
      await p.wait(60000); await again(p, A.list, bodyOf(A.list, PLAIN_LIST)); await p.wait(30000); return p; };
    { // A full Refresh here, and one in the other view, each settle it.
      const p = await gap(); await p.refresh(); await answerView(p, way.A, gone); at(p, 'a full Refresh here', false, NONE);
      const q = await gap(); await q.open(way.B); await q.refresh(); await answerView(q, way.B, gone); at(q, 'a full Refresh in the other view', false, NONE);
      const r = await gap(); await r.open(way.B); await r.refresh(); await answerView(r, way.B, had); at(r, 'the other view still has Kay', true, '');
    }
    { // The other view's own Refresh fails: its own trouble is said there.
      const p = await gap(); await p.open(way.B); await p.refresh(); await answerView(p, way.B, 'fail');
      assert.match(p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now)), /^Contacts could not be refreshed; the copy shown is from .+ Refresh data to try again\.$/, way.B);
      at(p, 'the other view kept its copy', true, UNSURE_, null);
      await p.wait(30000); await p.refresh(); await answerView(p, way.B, gone); at(p, 'and then read', false, NONE);
    }
    { // This view's retry fails after the other view kept Kay.
      const p = await gap(); await again(p, A.contacts, 'fail');
      for (const v of [way.A, way.B, 'plan']) { p.D.STATE.view = v; assert.match(p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now)), /^Contacts could not be refreshed; the copy shown is from /, way.A + ' retry failed, in ' + v); }
    }
    { // Two permits swap their people while this view's list cannot be read:
      // each keeps its own (D-48) until a read covers it, and never both.
      const p = await start(); await p.open(way.A); await p.answer(p.asked(A.list), 'fail');
      await p.answer(p.asked(A.contacts), bodyOf(A.contacts, R.people([R.MAX], [KAY]))); await p.wait(300);
      await p.wait(60000); await again(p, A.list, bodyOf(A.list, PLAIN_LIST));
      assert.deepEqual([people2(p, R.K), people2(p, R.M)], [lines([R.MAX]), lines([KAY])], way.A + ': swapped');
      for (const v of [way.A, way.B, 'plan']) { p.D.STATE.view = v; for (const id of [R.K, R.M]) assert.equal(p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now)), '', way.A + ' swap in ' + v); }
    }
  }
});

// The same person beside a contact of the permit's own (Online Permits and Building
// Code show it): there an old copy is no remark (D-35), but a person who may
// have been removed is one.
test('TRIAL-85: the person is in doubt also where the permit has a contact of another report', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], open = 'Open Issued permits and refresh data there to try again.';
  const issuance = '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection><Details RecordID="' + R.K + '" RecordGroup="Permitting" ' +
    'RecordType="Building" Active="Y" Complete="N" Task="Permit Issuance" ProcessId="1" StepId="2" ProfType="Contractor" ProfName="Sam Test" ProfPhone="608-555-0162" ' +
    'ProfEmail="sam.k20@example.com" /></Details_Collection></Issuance></Report>';
  for (const way of R.DIRECTIONS) {
    const PRO = ['Contractor'].concat(R.SAM.slice(1)), p = desk(), A = R.VIEWS[way.A], again = async (name, body) => { p.D.STATE.again(NAMES[name]); await settle(); await p.answer(p.asked(name), body); await p.wait(300); };
    const said = () => [way.A, way.B, 'plan', 'issue'].map(v => { p.D.STATE.view = v; const text = p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now)); p.D.STATE.view = way.A; return text; });
    p.D.STATE.view = way.B; await p.refresh();
    // Read after every contacts answer here, so its people stay (D-71).
    Object.assign(p.D.REPORT_SOURCES.issuance, {snapshot: p.D.parseIssuanceXml(issuance), readAt: p.clock.now + 9 * 3600000});
    await answerView(p, way.B, R.people([KAY], [R.MAX]));
    const both = lines([KAY, PRO]);
    assert.deepEqual([people2(p, R.K), said()], [both, ['', '', '', '']], way.A + ' at the start');
    await p.wait(60000); await p.open(way.A);
    await p.answer(p.asked(A.list), 'fail'); await p.answer(p.asked(A.contacts), bodyOf(A.contacts, R.people([], [R.MAX]))); await p.wait(60000);
    await again(A.list, bodyOf(A.list, PLAIN_LIST));
    const here = 'Contacts cannot be confirmed. Refresh data to try again.', there = 'Contacts cannot be confirmed. ' + open;
    assert.deepEqual([people2(p, R.K), said()], [both, [here, here, there, there]], way.A + ', the list retried alone');
    await p.wait(30000); await again(A.contacts, 'fail');
    assert.ok(said().every(text => /^Contacts could not be refreshed; /.test(text)), way.A + ', its contacts failed: ' + said().join(' | '));
    await p.wait(30000); p.D.STATE.again(NAMES[A.contacts]); await settle();
    assert.deepEqual(said(), Array(4).fill('Contacts are still loading.'), way.A + ', tried again');
    await p.answer(p.asked(A.contacts), bodyOf(A.contacts, R.people([], [R.MAX]))); await p.wait(300);
    assert.deepEqual([people2(p, R.K), said()], [both, [here, here, there, there]], way.A + ', the contacts alone (V, #362)');
    await p.wait(30000); await p.refresh(); await answerView(p, way.A, R.people([], [R.MAX]));
    assert.deepEqual([people2(p, R.K), said()], [lines([PRO]), ['', '', '', '']], way.A + ', covered: only its own contact is left');
  }
});

// Random work at a desk against D-48 written again from its text, with sets
// and none of the page's functions: who each permit must show.
function ruleOfD48(oneRead, clock) {
  let issuance = null;
  // V, #362: an answer without the permit says that it has nobody only when
  // the list was read with it or later. One load reads both together, unless
  // the server hands out a list it had begun to read before (seen by its
  // answer coming sooner than the read took).
  // Two reads that counted as together stay so when the server hands both out again.
  const pairs = new Set(), pair = (a, l) => [l.view, a.started, l.started].join();
  const together = (a, l) => !a.at || !l.at ? a.mine : (l.at === a.asked && !l.copy) || l.started >= a.started - 1000 || pairs.has(pair(a, l));
  // The read that shows it: this answer, or the one before it read with this list.
  const shows = (a, l, id) => together(a, l) ? a : a.said && a.said.snap === l.snap && (a.said.knew || []).includes(id) && !(a.said.rows[id] || []).length ? a.said : null;
  const plain = {}, read = {};
  // A contacts answer read after `mine` that covers the permit (on its view's list).
  const newer = (id, mine) => ['issued', 'co'].filter(v => lists[v] && lists[v].ids.includes(id)).map(v => covers(v, id))
    .some(a => a && (a.started - mine.started || a.load - mine.load) > 0);
  // The read by which a view's answer covers the permit, or null: a row, or what
  // shows that it has nobody. Handed out again, it knows only the permits of its time.
  const covers = (v, id) => { const a = answers[v]; if (!a || !lists[v]) return null;
    return (a.rows[id] || []).length ? a : (a.list || []).includes(id) && !(a.knew && !a.knew.includes(id)) ? shows(a, lists[v], id) : null; };
  const newestOf = (on, id) => on.filter(v => covers(v, id)).sort((x, y) => { const a = covers(x, id), b = covers(y, id); return b.started - a.started || b.load - a.load; })[0];
  const lists = {}, answers = {}, latest = {}, asks = {}, failed = {}, failedAt = {};
  const VIEW = {issued: 'issued', issued_contacts: 'issued', certificates: 'co', certificate_contacts: 'co', issuance: 'issuance', main: 'main', intake: 'intake'};
  return {
    ask: r => { latest[r.name] = asks[r.name] = r; const l = lists[VIEW[r.name]]; r.then = l ? l.ids : null; },
    fail: r => { if (latest[r.name] === r) { failed[r.name] = true; failedAt[r.name] = r.at; asks[r.name] = null; } },
    // A server answer, or a file's (request null: its age is not known, and
    // no request still running for that report counts any more).
    got: (name, value, r) => {
      if (r && latest[name] !== r) return;
      if (!r) latest[name] = null;
      const v = VIEW[name], started = r ? r.read.started : 0, load = r ? r.load : 0;
      failed[name] = false; asks[name] = null;
      if (name === 'issuance') { issuance = {rows: value, started, load}; return; }
      if (name === 'main' || name === 'intake') { plain[name] = value; read[name] = {started, load}; return; }
      const old = answers[v], again = /contacts/.test(name) && old && started && old.started === started;
      // The same read handed out again for the same load is the same answer.
      // Its own list: of the same load and not asked for after it (DV8). Without
      // one, the list as it stood when the contacts were asked for.
      const own = !!r && !!lists[v] && lists[v].load === load && lists[v].at <= r.at;
      if (again && old.load === load) old.at = r.at;
      else if (/contacts/.test(name)) answers[v] = {said: !old ? null : !lists[v] || !together(old, lists[v]) ? old.said : {rows: old.rows, knew: old.knew || old.list, snap: lists[v].snap, started: old.started, load: old.load}, knew: again ? old.knew || old.list : null, rows: value, started, load, at: r && r.at, asked: r && r.at,
        list: own || !r ? lists[v] && lists[v].ids : r.then, mine: own};
      else {
        const same = lists[v] && lists[v].ids.join() === value.join(), took = r && (r.read.done || clock.now) - started;
        lists[v] = {view: v, ids: value, load, at: r && r.at, started, copy: !!r && clock.now - r.at < took, snap: same ? lists[v].snap : {}};
        const a = answers[v];
        if (a && r && a.load === load && !a.mine && r.at <= a.asked) { a.list = value; a.mine = true; }
      }
      if (r && lists[v] && lists[v].at && answers[v] && answers[v].at && together(answers[v], lists[v])) pairs.add(pair(answers[v], lists[v]));
    },
    shows: id => {
      const on = ['issued', 'co'].filter(v => lists[v] && lists[v].ids.includes(id));
      if (!on.length) return null;
      const have = on.filter(v => answers[v]).map(v => [v, answers[v]]);
      if (on.length < 2) return have.length ? have[0][1].rows[id] || [] : [];
      const newest = newestOf(on, id);
      return newest ? answers[newest].rows[id] || [] : [];
    },
    // D-71, from its text: the applicant issuance names, unless a contacts answer
    // read after it covers the permit (on the list of that answer's view).
    applicant: id => {
      if (!issuance || !issuance.rows[id]) return null;
      if (plain.main && plain.main[id]) return [];             // the active workflow report lists it (D-74)
      return newer(id, issuance) ? [] : issuance.rows[id];
    },
    // The active workflow report keeps the people of its own newest answer,
    // whatever else is newer; intake's go like issuance's (TRIAL-100).
    of: (name, id) => !(plain[name] || {})[id] ? null : name === 'intake' && newer(id, read.intake) ? [] : plain[name][id],
    // D-35, from its text: "No contact on file" only when the newest answer
    // that knows the permit has nobody for it and its list was read with that
    // answer or later (or, in the same load, up to one read earlier and not
    // failed since, when the answer before it said the same). Otherwise what is
    // still missing.
    // open: the open view. Its own contacts, not read after the answer shown,
    // are said whoever is shown (V's finding).
    says: (id, open) => {
      const on = ['issued', 'co'].filter(v => lists[v] && lists[v].ids.includes(id));
      const contacts = {issued: 'issued_contacts', co: 'certificate_contacts'}, list = {issued: 'issued', co: 'certificates'};
      // Without an answer that covers it, the newest that lists it is spoken of.
      const v = newestOf(on, id) || on.filter(x => answers[x] && (answers[x].list || []).includes(id))
        .sort((a, b) => answers[b].started - answers[a].started || answers[b].load - answers[a].load)[0];
      const running = names => names.some(n => asks[n]), broken = names => names.some(n => failed[n]);
      if (v) {
        const a = answers[v], somebody = (a.rows[id] || []).length > 0;
        // A person whom a newer answer of the other view does not know is in
        // doubt in every view (TRIAL-85): each says what that other view says,
        // unless the answer shown is the open view's own and failed since.
        const newer = on.find(x => x !== v && answers[x] && (answers[x].started - a.started || answers[x].load - a.load) > 0);
        if (somebody && newer && !(open === v && failed[contacts[v]])) open = newer;
        const missed = open !== v && on.includes(open) && failed[contacts[open]] && !(a.at >= failedAt[contacts[open]]);
        const here = on.length > 1 && on.includes(open) && open !== v, who = missed || (here && failed[contacts[v]] && failed[contacts[open]]) ? open : v;
        // Handed out again, a read still knows only the permits of its time.
        if (!somebody && a.knew && !a.knew.includes(id)) return running(on.map(x => contacts[x])) ? 'loading' : broken(on.map(x => contacts[x])) ? 'failed' : 'idle';
        // The open view read its own contacts after this answer, and they do not
        // cover the permit: joined since, or removed. Nobody can tell.
        const o = answers[open];
        if (here && !missed && o && (o.started - a.started || o.load - a.load) > 0)
          return running([contacts[open], list[open]]) ? 'loading' : failed[contacts[open]] ? 'failed' : 'unsure';
        if (somebody || together(a, lists[v]) || (shows(a, lists[v], id) && lists[v].load === a.load && !failed[list[v]] && a.at - lists[v].at <= oneRead[v]))
          // A failed read that is tried again is loading, like the note above the list.
          return missed ? (running([contacts[open]]) ? 'loading' : a.at ? 'stale' : 'file') : failed[contacts[who]] && running([contacts[who]]) ? 'loading' : !a.at ? 'file' : failed[contacts[v]] ? 'stale' : somebody ? 'fine' : 'none';
        return running([contacts[v], list[v]].concat(contacts[who])) ? 'loading' : missed || failed[contacts[v]] ? 'failed' : 'unsure';
      }
      const own = on.map(x => contacts[x]);
      return running(own) ? 'loading' : broken(own) ? 'failed' : 'idle';
    }};
}
// The words of each state, first for a permit without a contact, then with one.
const UNSURE = /^(The (Issued permits|Certificate of Occupancy) list could not be refreshed\. )?Contacts cannot be confirmed\. (Refresh data|Open (Issued permits|Certificate of Occupancy) and refresh data there) to try again\.$/;
const WORDS = {none: [/^No contact on file$/], fine: [null, /^$/],
  loading: [/^Contacts are still loading\.$/, /^Contacts are still loading\.$/], failed: [/^Contacts could not be loaded\. (Refresh data|Open (Issued permits|Certificate of Occupancy) and refresh data there) to try again\.$/, /^Contacts could not be refreshed\. (Refresh data|Open (Issued permits|Certificate of Occupancy) and refresh data there) to try again\.$/],
  idle: [/^Contacts are not loaded yet\. (Refresh data|Open (Issued permits|Certificate of Occupancy) and refresh data there) to load them\.$/],
  unsure: [UNSURE, UNSURE],
  stale: [/^Contacts could not be refreshed\. The copy from .+ has no contact for this permit\. (Refresh data|Open (Issued permits|Certificate of Occupancy) and refresh data there) to try again\.$/, /^Contacts could not be refreshed; the copy shown is from .+M\. (Refresh data|Open (Issued permits|Certificate of Occupancy) and refresh data there) to try again\.$/],
  file: [/^The downloaded file has no contact for this permit\. /, /^Contacts are from a downloaded file\. /]};
// The advice must work in the open view (D-35): Refresh data there reads only
// that view's own contacts.
const advised = (note, open, lists) => /Refresh data to/.test(note) ? lists.includes(open)
  : !/Open /.test(note) || lists.some(v => v !== open && note.includes('Open ' + LABELS[v] + ' and'));
const IDS = [R.K, R.M, 'BLDNRC-2099-00022', 'BLDNRC-2099-00023'];
async function randomDesk(seed, events, said = {}, more = []) {
  let state = seed + 1;
  const random = n => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 8) % n; };
  const p = desk(more), rule = ruleOfD48({issued: p.D.REPORT_SOURCES.issuedContacts.timeoutMs, co: p.D.REPORT_SOURCES.certificateContacts.timeoutMs}, p.clock), known = new Set(), values = new Map(), log = [], met = {late: 0, held: 0, again: 0, joined: 0};
  const people = id => Array.from({length: random(3)}, (_, i) => ['Applicant', 'Pat Example ' + i, '608-555-01' + id.slice(-2), 'v' + random(3) + '.' + i + '.k' + id.slice(-2) + '@example.com']);
  const make = name => { const value = NAMED[name] ? Object.fromEntries(IDS.filter(() => random(2)).map(id => [id, random(4) ? [NAMED[name](id, random(3))] : []]))
      : name === 'issuance' ? Object.fromEntries(IDS.filter(() => random(4)).map(id => [id, random(4) ? [ISSUED_TO(id, random(3))] : []]))
      : /contacts/.test(name) ? Object.fromEntries(IDS.filter(() => random(4)).map(id => [id, people(id)]))
      : IDS.filter(() => random(4)); const body = bodyOf(name, value); values.set(body, value); return body; };
  const where = () => 'seed ' + seed + ': ' + log.join(' | ');
  const noteAsked = () => p.held.forEach(r => { if (!known.has(r)) { known.add(r); rule.ask(r); } });
  // Each request reaches the server up to five seconds after it was asked for.
  p.gap = () => [0, 0, 900, 1500, 5000][random(5)];
  const answer = async r => {
    if (p.clock.now < r.read.started) await p.wait(r.read.started - p.clock.now);
    if (!p.held.includes(r)) return;
    const again = !!r.read.done, had = p.had(r), now = p.D.STATE.probe();
    const body = again ? r.read.body : !random(6) ? 'fail' : had && random(2) ? had : make(r.name);
    if (again) met.again++;
    else if (p.held.some(o => o !== r && o.read === r.read)) met.joined++;
    if (r.load < now.load) met[now.holding ? 'held' : 'late']++;
    log.push(r.name + ' of load ' + r.load + (body === 'fail' ? ' fails' : body === had ? ' unchanged' : ' new') + (again ? ', handed out again' : ''));
    if (body !== 'fail') rule.got(r.name, values.get(body), r); else rule.fail(r);
    await p.answer(r, body);
  };
  // Every redraw has a reason: a changed answer, or a record that differs.
  let drawn = '', from = [], needless = 0;
  p.D.STATE.drawn = data => {
    const now = whole(data), holds = p.own.map(n => p.D.REPORT_SOURCES[SOURCE[n]].snapshot);
    if (now === drawn && holds.every((s, i) => s === from[i])) needless++;
    drawn = now; from = holds;
  };
  const check = () => {
    const D = p.D, probe = D.STATE.probe();
    assert.equal(needless, 0, 'a needless redraw; ' + where());
    // Nothing may be waiting to be drawn, except by a Refresh's one redraw.
    if (probe.holding || !drawn) return;
    noteAsked();
    for (const id of IDS) {
      const r = D.STATE.painted.permits.get(id), says = r && rule.says(id, D.STATE.view);
      if (!r) continue;
      const applicant = rule.applicant(id);
      // Beside an applicant from issuance the words speak of "other contacts" (contact-cases.test.js).
      // An applicant only the newer issuance answer names, beside older contacts: always said (TRIAL-100).
      if (applicant && applicant.length && (rule.shows(id) || []).length) { met.unmatched = (met.unmatched || 0) + 1; assert.notEqual(D.contactNote(r, new Date(p.clock.now)), '', id + ' unsaid; ' + where()); }
      if ([].concat(rule.of('main', id) || [], rule.of('intake', id) || []).length) { met.others = (met.others || 0) + 1; continue; }
      if (applicant && applicant.length) { met.applicant = (met.applicant || 0) + 1; continue; }
      if (applicant && more.length) met.nobody = (met.nobody || 0) + 1;
      if (!r.has_isd && !r.has_cof) { assert.equal(D.contactNote(r, new Date(p.clock.now)), 'No contact on file', id); continue; }   // issuance alone, and it names nobody
      const some = people2(p, id).length > 0, note = D.contactNote(r, new Date(p.clock.now)), words = WORDS[says][some ? 1 : 0];
      assert.ok(words && words.test(note), id + ' must say ' + says + ' and says "' + note + '"; ' + where());
      assert.ok(advised(note, D.STATE.view, [r.has_isd && 'issued', r.has_cof && 'co'].filter(Boolean)), id + ' says "' + note + '" in ' + D.STATE.view + '; ' + where());
      assert.equal(D.noContactOnFile(r, new Date(p.clock.now)), says === 'none', id + '; ' + where());
      said[says] = (said[says] || 0) + 1;
    }
    assert.ok(drawn === whole(D.combineReports()), 'not the newest answers; ' + where());
    for (const id of IDS) {
      const applicant = rule.applicant(id), others = rule.shows(id);
      const all = [rule.of('main', id), others, rule.of('intake', id), applicant].filter(Boolean);
      assert.deepEqual(people2(p, id), all.length ? lines([].concat(...all)) : null, id + '; ' + where());
    }
    for (const n of p.own) if (probe.reports[SOURCE[n]].loading) assert.ok(D.REPORT_SOURCES[SOURCE[n]].loading, n + ' badge; ' + where());
  };
  await p.refresh();
  for (let i = 0; i < events; i++) {
    noteAsked();                                    // also what a drawing asked for
    const what = random(16);
    if (what < 6 && p.held.length) await answer(p.held[random(p.held.length)]);
    else if (what < 9) { const view = ['issued', 'co', 'co', 'issued', more.length ? ['issue', 'intake', 'plan'][random(more.length)] : 'plan'][random(5)]; log.push('open ' + view); await p.open(view); }
    else if (what < 11) { log.push('Refresh' + (p.D.STATE.probe().busy ? ' (busy)' : '')); await p.refresh(); }
    else if (what < 12) {
      if (random(3)) { p.clock.skew += 600000 * random(3); log.push('the clock is set back'); continue; }
      const name = ['issued_contacts', 'certificate_contacts'][random(2)], body = make(name), id = NAMES[name];
      log.push('file ' + name); rule.got(name, values.get(body), null);
      p.D.STATE.file({report: id, snapshot: p.D.REPORT_SOURCES[id].parse(body, 'file'), filename: 'file.xml'});
    } else if (what < 13) {
      const name = p.own[random(p.own.length)], s = p.D.REPORT_SOURCES[SOURCE[name]];
      if (!s.requested || s.loading || !drawn || p.D.STATE.probe().busy) continue;
      const ms = [0, 100000, 300000][random(3)]; log.push(ms / 1000 + ' s, only ' + name + ' again');
      await p.wait(ms); p.D.STATE.again(SOURCE[name]); await settle();
    } else { const ms = [1500, 6000, 21000][random(3)]; log.push(ms / 1000 + ' s'); await p.wait(ms); }
    // Sometimes the next thing happens before the page has drawn.
    if (random(4)) { await p.wait(300); check(); } else if (random(2)) await p.wait(random(45));
  }
  while (p.held.length) { noteAsked(); await answer(p.held[random(p.held.length)]); await p.wait(300); check(); }
  await p.wait(30000); check();
  assert.ok(!p.D.STATE.probe().holding, 'a Refresh ends; ' + where());
  return met;
}
test('TRIAL-77: after any sequence of views, Refreshes, late answers and files the page shows the newest answers (D-48)', async () => {
  const met = {late: 0, held: 0, again: 0, joined: 0}, said = {}, runs = Number(process.env.CONTACT_RUNS || 100), first = Number(process.env.CONTACT_CASE_SEED || 0) * 100000;
  const each = () => Object.keys(WORDS).every(s => said[s] > runs / 10);
  // "idle" is rare (8 times in seed 7592's 100 sequences), so a seed that has
  // not met every state goes on, at most three times as long. Every sequence is checked in full.
  for (let i = 0; i < runs || (i < runs * 3 && !each()); i++) { const m = await randomDesk(first + i, 40, said); Object.keys(met).forEach(k => { met[k] += m[k]; }); }
  assert.ok(Object.values(met).every(n => n > runs / 5), 'late, held, repeated and joined answers were met: ' + JSON.stringify(met));
  assert.ok(each(), 'every state of the contacts was met: ' + JSON.stringify(said));
});

// D-71 (maintainer, December 23, 2026): "the newest contact list wins" for the
// people of Permit Issuance (7.53) too. By hand, K at issuance with Kay as its
// applicant, then issued (or at its certificate) with Sam, or nobody, on file.
test('D-71: once newer contacts cover a permit, an older issuance answer adds nobody', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], NONE = 'No contact on file';
  for (const view of ['issued', 'co']) {
    const V = R.VIEWS[view], start = {[R.K]: [KAY], [R.M]: [R.MAX]};
    const say = (p, id = R.K) => p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now));
    const at = (p, k, m, where) => assert.deepEqual([people2(p, R.K), people2(p, R.M)], [lines(k), lines(m)], view + ': ' + where);
    const first = async (name, body) => { await p0.answer(p0.asked(name), body); await p0.wait(300); };
    let p0;
    const begin = async () => { p0 = desk(['issuance']); p0.D.STATE.view = 'issue'; await p0.refresh(); await first('issuance', issuanceXml(start)); at(p0, [KAY], [R.MAX], 'only issuance'); await p0.wait(60000); await p0.open(view); return p0; };
    const refreshIssuance = async body => { await p0.wait(60000); p0.D.STATE.again('issuance'); await settle(); await first('issuance', body); };
    for (const [sam, m] of [[[R.SAM], [R.MAX]], [[], []]]) for (const order of [[V.list, V.contacts], [V.contacts, V.list]]) {
      const p = await begin(), now = R.people(sam, m), where = (sam.length ? 'Sam' : 'nobody') + ', ' + order[0] + ' first';
      await first(order[0], bodyOf(order[0], order[0] === V.list ? PLAIN_LIST : now)); at(p, [KAY], [R.MAX], where + ', the other late');
      await first(order[1], bodyOf(order[1], order[1] === V.list ? PLAIN_LIST : now)); at(p, sam, m, where + ', both');
      assert.equal(say(p), sam.length ? '' : NONE, where);
      // A failed issuance read changes nothing; a good one is newest again.
      await refreshIssuance('fail'); at(p, sam, m, where + ', issuance failed'); assert.equal(say(p), sam.length ? '' : NONE, where + ', issuance failed');
      await refreshIssuance(issuanceXml(start)); at(p, sam.concat([KAY]), [R.MAX], where + ', issuance read again');
      // Both reports say "unchanged": who is newest still changes, and is drawn.
      const drawn = p.D.STATE.redraws; await p.wait(60000); p.D.STATE.again(NAMES[V.contacts]); await settle(); await first(V.contacts, bodyOf(V.contacts, now));
      if (sam.length) { at(p, sam, m, where + ', the contacts read again, unchanged'); assert.equal(p.D.STATE.redraws - drawn, 1, where + ': drawn once'); continue; }
      // Read after the list, an answer without K cannot say that K has nobody
      // (V, #362): the applicant issuance named since stays until both are read.
      at(p, [KAY], [R.MAX], where + ', the contacts read again alone'); assert.equal(p.D.STATE.redraws, drawn, where + ': nothing to draw');
      assert.equal(say(p), 'Other contacts cannot be confirmed. Refresh data to try again.', where);
      await p.wait(60000); await p.refresh(); await first('issuance', 'fail'); await first(V.list, bodyOf(V.list, PLAIN_LIST)); await first(V.contacts, bodyOf(V.contacts, now));
      at(p, [], [], where + ', both read again'); assert.equal(say(p), NONE, where + ', both read again');
    }
    { // The contacts cannot be read: Kay stays, and what is missing is said.
      const p = await begin(); await first(V.list, bodyOf(V.list, PLAIN_LIST)); await first(V.contacts, 'fail');
      at(p, [KAY], [R.MAX], 'the contacts failed'); assert.equal(say(p), 'Other contacts could not be loaded. Refresh data to try again.');
      // Read before issuance and kept: they are the older answer, whatever fails later.
      await p.wait(60000); await p.refresh(); await first('issuance', issuanceXml(start)); await first(V.contacts, bodyOf(V.contacts, R.people([R.SAM], []))); await first(V.list, bodyOf(V.list, PLAIN_LIST));
      await refreshIssuance(issuanceXml(start)); await p.wait(60000); p.D.STATE.again(NAMES[V.contacts]); await settle(); await first(V.contacts, 'fail');
      at(p, [R.SAM, KAY], [R.MAX], 'older contacts kept');
    }
    { // The list fails, then its own Retry: the contacts name K, so they cover it; not M.
      const p = await begin(); await first(V.contacts, bodyOf(V.contacts, R.people([R.SAM], []))); await first(V.list, 'fail'); at(p, [KAY], [R.MAX], 'on no list yet');
      await p.wait(60000); p.D.STATE.again(NAMES[V.list]); await settle(); await first(V.list, bodyOf(V.list, PLAIN_LIST));
      at(p, [R.SAM], [R.MAX], 'the list retried alone'); assert.equal(say(p, R.M), 'Other contacts are not loaded yet. Refresh data to load them.');
    }
    { // Two permits exchange their people after issuance was read.
      const p = await begin(); await first(V.list, bodyOf(V.list, PLAIN_LIST)); await first(V.contacts, bodyOf(V.contacts, R.people([R.MAX], [KAY])));
      at(p, [R.MAX], [KAY], 'exchanged');
    }
    { // The same person in both, in two roles: issuance's goes with it, and is
      // never written into what the contacts' merge keeps for the next redraw.
      const p = await begin(), OWNER = ['Owner'].concat(KAY.slice(1)); await first(V.list, bodyOf(V.list, PLAIN_LIST)); await first(V.contacts, bodyOf(V.contacts, R.people([OWNER], [R.MAX])));
      const roles = () => people2(p, R.K).map(c => c[0]);
      assert.deepEqual(roles(), ['Kay Example (Owner)'], view);
      await refreshIssuance(issuanceXml(start)); assert.deepEqual(roles(), ['Kay Example (Owner, Applicant)'], view + ': issuance is newer');
      await refreshIssuance(issuanceXml({[R.K]: [R.SAM], [R.M]: []})); assert.deepEqual(roles(), ['Kay Example (Owner)', 'Sam Test (Applicant)'], view + ': another applicant');
    }
    { // The same person in both: no redraw for a change nobody would see.
      const p = await begin(), same = R.people([KAY], [R.MAX]); await first(V.list, bodyOf(V.list, PLAIN_LIST)); await first(V.contacts, bodyOf(V.contacts, same));
      const drawn = p.D.STATE.redraws; for (let i = 0; i < 3; i++) { await refreshIssuance(issuanceXml(start)); at(p, [KAY], [R.MAX], 'the same'); }
      assert.equal(p.D.STATE.redraws, drawn, view + ': the same people are not drawn again');
    }
  }
});

test('D-71: after any sequence with Permit Issuance in it, the page offers exactly the people of the newest answers', async () => {
  const met = {late: 0, held: 0, again: 0, joined: 0}, runs = Number(process.env.CONTACT_RUNS || 60), first = 5000000 + Number(process.env.CONTACT_CASE_SEED || 0) * 100000;
  let applicant = 0, nobody = 0, others = 0, unmatched = 0;
  // Permit Issuance alone, then with the active workflow report and intake too.
  for (let i = 0; i < runs; i++) { const m = await randomDesk(first + i, 40, {}, i % 2 ? ['issuance'] : ['issuance', 'intake', 'main']); applicant += m.applicant || 0; nobody += m.nobody || 0; others += m.others || 0; unmatched += m.unmatched || 0; }
  assert.ok(applicant > runs && nobody > runs && others > runs, 'applicants offered, left out and beside others were met: ' + [applicant, nobody, others]);
  assert.ok(unmatched > runs / 2, 'an applicant older contacts lack was met: ' + unmatched);
});

// TRIAL-100, by hand. K and M are on the list with Sam and Max; issuance is
// read after those contacts and names an applicant.
test('TRIAL-100: an applicant only the newer issuance answer names is offered beside the older contacts, and every view says that they cannot be confirmed', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], here = 'Contacts cannot be confirmed. Refresh data to try again.';
  for (const view of ['issued', 'co']) {
    const V = R.VIEWS[view], there = 'Contacts cannot be confirmed. Open ' + LABELS[view] + ' and refresh data there to try again.';
    const setUp = async (contacts, issuance) => {
      const p = desk(['issuance']); p.D.STATE.view = view; await p.refresh();
      await p.answer(p.asked(V.list), bodyOf(V.list, PLAIN_LIST)); await p.answer(p.asked(V.contacts), bodyOf(V.contacts, contacts)); await p.wait(60000);
      await p.open('issue'); await p.answer(p.asked('issuance'), issuanceXml(issuance)); await p.wait(300); p.D.STATE.view = view; return p;
    };
    const says = (p, id = R.K) => [view, 'issue', 'plan'].map(v => { p.D.STATE.view = v; const text = p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now)); p.D.STATE.view = view; return text; });
    const NOTHING = ['', '', ''];
    const p = await setUp(R.people([R.SAM], [R.MAX]), {[R.K]: [KAY], [R.M]: [R.MAX]});
    assert.deepEqual([people2(p, R.K), says(p)], [lines([R.SAM, KAY]), [here, there, there]], view);
    assert.deepEqual([people2(p, R.M), says(p, R.M)], [lines([R.MAX]), NOTHING], view + ': the other permit has its applicant');
    // Hours later it is still in doubt, not only old.
    await p.wait(6 * 3600000); assert.equal(says(p)[0], here, view + ', hours later');
    // The contacts are read again: running, failed, then with Kay alone.
    const again = async body => { p.D.STATE.again(NAMES[V.contacts]); await settle(); if (body) { await p.answer(p.asked(V.contacts), body); await p.wait(300); } };
    await again('fail'); assert.match(says(p)[0], /^Contacts could not be refreshed; /, view + ', failed');
    await p.wait(30000); await again(); assert.equal(says(p)[0], 'Contacts are still loading.', view + ', running');
    await p.answer(p.asked(V.contacts), bodyOf(V.contacts, R.people([KAY], [R.MAX]))); await p.wait(300);
    assert.deepEqual([people2(p, R.K), says(p)], [lines([KAY]), NOTHING], view + ', read again');
    // A refresh that has brought only the contacts: Sam and Kay are still on screen.
    const w = await setUp(R.people([R.SAM], [R.MAX]), {[R.K]: [KAY], [R.M]: [R.MAX]}); await w.wait(60000); await w.refresh();
    await w.answer(w.asked(V.contacts), bodyOf(V.contacts, R.people([KAY], [R.MAX]))); await w.wait(300);
    assert.deepEqual([people2(w, R.K), says(w)[0], says(w, R.M)[0]], [lines([R.SAM, KAY]), 'Contacts are still loading.', ''], view + ', the list is slow');
    // Nothing is in doubt when the older contacts have that person, by address or
    // by name, or name nobody, or when issuance names no applicant.
    const same = [['the same person', [KAY]], ['that person and others', [R.SAM, KAY, R.LEE]], ['another role and phone', [['Owner', 'K. Example', '608-555-0199', 'KAY.k20@example.com']]],
      ['the same name, another address', [['Owner', 'Kay Example', '608-555-0199', 'kay.home@example.com']]], ['nobody', []]];
    for (const [what, contacts] of same) assert.deepEqual(says(await setUp(R.people(contacts, [R.MAX]), {[R.K]: [KAY], [R.M]: []})), NOTHING, view + ': ' + what);
    assert.deepEqual(says(await setUp(R.people([R.SAM], [R.MAX]), {[R.K]: [], [R.M]: []})), NOTHING, view + ': issuance names nobody');
    // An applicant with only a telephone: one entry with the same telephone, no doubt; another telephone, or a named person at it, is somebody else.
    const PHONE = ['Applicant', '', '608-555-0165', ''];
    for (const [contacts, shown, note] of [[[R.SAM, PHONE], 2, ''], [[['Applicant', '', '608-555-0166', '']], 2, here], [[['Applicant', 'Lee Placeholder', '608-555-0165', '']], 2, here]]) {
      const o = await setUp(R.people(contacts, [R.MAX]), {[R.K]: [PHONE], [R.M]: [R.MAX]});
      assert.deepEqual([people2(o, R.K).length, says(o)[0]], [shown, note], view + ': only a telephone, beside ' + JSON.stringify(contacts));
    }
    { // On both lists, only the answer shown counts: the other view's older one still names Sam.
      const o = view === 'issued' ? 'co' : 'issued', b = desk(['issuance']); b.D.STATE.view = o; await b.refresh(); await answerView(b, o, R.people([R.SAM], [R.MAX]));
      await b.wait(60000); await b.open(view); await answerView(b, view, R.people([KAY], [R.MAX]));
      await b.wait(60000); await b.open('issue'); await b.answer(b.asked('issuance'), issuanceXml({[R.K]: [KAY], [R.M]: [R.MAX]})); await b.wait(300); b.D.STATE.view = view;
      assert.deepEqual([people2(b, R.K), says(b)], [lines([KAY]), NOTHING], view + ': both lists');
    }
    // Two permits exchange their people: both in doubt, each with its own two.
    const q = await setUp(R.people([R.MAX], [KAY]), {[R.K]: [KAY], [R.M]: [R.MAX]});
    assert.deepEqual([people2(q, R.K), people2(q, R.M), says(q)[0], says(q, R.M)[0]], [lines([R.MAX, KAY]), lines([KAY, R.MAX]), here, here], view + ': exchanged');
  }
});

test('TRIAL-100: once newer contacts cover a permit, an older Intake answer adds nobody, not even the application contact', async () => {
  const ING = ['Applicant', 'Ingrid Example', '608-555-0166', 'ingrid.k20@example.com'];
  const intake = who => intakeXml(who).replace('ApplicantEmail="ingrid.k20@example.com"', '$& AppContactName="Lee Placeholder" AppContactEmail="lee.k20@example.com"');
  const LEE = ['Lee Placeholder', '', 'lee.k20@example.com'];
  for (const view of ['issued', 'co']) { // One person in two roles: intake's role goes with its answer.
    const V = R.VIEWS[view], p = desk(['intake']), names = () => people2(p, R.K).map(c => c[0]);
    p.D.STATE.view = view; await p.refresh(); await answerView(p, view, R.people([['Owner'].concat(ING.slice(1))], [R.MAX])); await p.wait(60000);
    await p.open('intake'); await p.answer(p.asked('intake'), intakeXml({[R.K]: [ING]})); await p.wait(300); assert.deepEqual(names(), ['Ingrid Example (Owner, Applicant)'], view);
    await p.wait(60000); p.D.STATE.again('intake'); await settle(); await p.answer(p.asked('intake'), intakeXml({[R.K]: [R.SAM]})); await p.wait(300);
    assert.deepEqual(names(), ['Ingrid Example (Owner)', 'Sam Test (Applicant)'], view + ', another applicant');
  }
  { // The application contact alone is somebody too.
    const p = desk(['intake']), only = intake({[R.K]: [ING]}).replace(/ Applicant\w+="[^"]*"/g, ''); p.D.STATE.view = 'intake'; await p.refresh(); await p.answer(p.asked('intake'), only); await p.wait(60000);
    assert.deepEqual(people2(p, R.K), [LEE]); await p.open('issued'); await answerView(p, 'issued', R.people([R.SAM], [])); assert.deepEqual(people2(p, R.K), lines([R.SAM]));
  }
  for (const view of ['issued', 'co']) for (const now of [[R.SAM], []]) for (const first of ['list', 'contacts']) {
    const V = R.VIEWS[view], p = desk(['intake']), body = intake({[R.K]: [ING], [R.M]: [R.MAX]}), where = view + ', ' + now.length + ', ' + first + ' first';
    const got = async (name, text) => { await p.answer(p.asked(name), text); await p.wait(300); };
    p.D.STATE.view = 'intake'; await p.refresh(); await got('intake', body);
    const old = lines([ING]).concat([LEE]); assert.deepEqual(people2(p, R.K), old, where + ', intake alone');
    await p.wait(60000); await p.open(view);
    const texts = {list: bodyOf(V.list, PLAIN_LIST), contacts: bodyOf(V.contacts, R.people(now, [R.MAX]))};
    await got(V[first], texts[first]); assert.deepEqual(people2(p, R.K), old, where + ', the other late');
    const second = first === 'list' ? 'contacts' : 'list'; await got(V[second], texts[second]);
    assert.deepEqual([people2(p, R.K), people2(p, R.M)], [lines(now), lines([R.MAX])], where + ', both');
    // Intake read again, unchanged, is the newest again; it is drawn.
    await p.wait(60000); p.D.STATE.again('intake'); await settle(); const drawn = p.D.STATE.redraws; await got('intake', body);
    assert.deepEqual(people2(p, R.K).map(c => c[2]).sort(), old.concat(lines(now)).map(c => c[2]).sort(), where + ', intake is newer'); assert.equal(p.D.STATE.redraws - drawn, 1, where);
    await p.wait(60000); p.D.STATE.again('intake'); await settle(); await got('intake', 'fail'); assert.equal(people2(p, R.K).length, old.length + now.length, where + ', a failed read changes nothing');
  }
});

// Findings on #362, by hand.
test('TRIAL-85: while a refresh has brought only the contacts, the person in doubt is not shown as current', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], gone = R.people([], [R.MAX]), LOADING = 'Contacts are still loading.';
  for (const way of R.DIRECTIONS) {
    const p = desk(), A = R.VIEWS[way.A], says = id => [way.A, way.B].map(v => { p.D.STATE.view = v; const text = p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now)); p.D.STATE.view = way.A; return text; });
    p.D.STATE.view = way.B; await p.refresh(); await answerView(p, way.B, R.people([KAY], [R.MAX])); await p.wait(60000); await p.open(way.A);
    await p.answer(p.asked(A.list), 'fail'); await p.answer(p.asked(A.contacts), bodyOf(A.contacts, gone)); await p.wait(60000);
    p.D.STATE.again(NAMES[A.list]); await settle(); await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST)); await p.wait(60000);
    await p.refresh(); assert.deepEqual([says(R.K), says(R.M)], [[LOADING, LOADING], ['', '']], way.A + ', running');
    await p.answer(p.asked(A.contacts), bodyOf(A.contacts, R.people([], [R.MAX, R.LEE]))); await p.wait(300);      // its list is slow
    assert.deepEqual(people2(p, R.K), lines([KAY]), way.A + ': still offered');
    assert.deepEqual([says(R.K), says(R.M)], [[LOADING, LOADING], ['', '']], way.A + ', the contacts are in, the list is not');
    await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST)); await p.wait(300);
    assert.deepEqual([people2(p, R.K), says(R.K)[0]], [[], 'No contact on file'], way.A + ', drawn');
  }
});

test('D-71: contacts read before the permit joined their list, and handed out again, replace nobody', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'];
  // named: they had Sam for the permit all along, so they do speak for it.
  for (const view of ['issued', 'co']) for (const named of [[], [R.SAM]]) {
    const V = R.VIEWS[view], p = desk(['issuance']), say = () => p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now));
    p.D.STATE.view = 'issue'; await p.refresh(); await p.answer(p.asked('issuance'), issuanceXml({[R.K]: [KAY]})); await p.wait(60000);
    await p.open(view); await answerView(p, view, R.people(named, [R.MAX]), [R.M]);
    // Ten seconds later K is on the list; the server hands the same contacts out again.
    await p.wait(10000); await p.refresh(); await p.answer(p.asked('issuance'), 'fail');
    const list = p.asked(V.list); list.read = {name: V.list, started: p.clock.now}; await p.answer(list, bodyOf(V.list, PLAIN_LIST));
    assert.ok(p.asked(V.contacts).read.done, 'handed out again'); await p.answer(p.asked(V.contacts)); await p.wait(300);
    assert.deepEqual([people2(p, R.K), say()], named.length ? [lines(named), ''] : [lines([KAY]), 'Other contacts are not loaded yet. Refresh data to load them.'], view);
    // Read anew, they know K, and that nobody is on file.
    await p.wait(60000); await p.refresh(); await p.answer(p.asked('issuance'), 'fail'); await answerView(p, view, R.people([], [R.MAX]));
    assert.deepEqual([people2(p, R.K), say()], [[], 'No contact on file'], view + ', read anew');
  }
});

test('D-71: newer contacts stand under their own heading, not under issuance\'s', async () => {
  const OWNER = ['Owner'].concat(R.SAM.slice(1));
  for (const view of ['issued', 'co']) {
    const p = desk(['issuance']), labels = () => p.D.STATE.painted.permits.get(R.K).contact_labels;
    p.D.STATE.view = 'issue'; await p.refresh(); await p.answer(p.asked('issuance'), issuanceXml({[R.K]: [R.PAT]})); await p.wait(60000);
    assert.equal(labels(), p.D.CONFIG.INTAKE.LABELS);
    await p.open(view); await answerView(p, view, R.people([OWNER], []));
    assert.deepEqual(people2(p, R.K), lines([OWNER])); assert.equal(labels(), p.D.CONFIG.ISSUED.CONTACTS.LABELS, view);
  }
});

// V's finding on #362, by hand. The contacts query names only
// permits on its own list, so an answer whose list was read before it says
// nothing of a permit it does not name: that permit may have left the list.
test('D-35: contacts read after their list never say that a permit has nobody', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], NONE = 'No contact on file', unsure = 'Contacts cannot be confirmed. Refresh data to try again.';
  for (const view of ['issued', 'co']) {
    const V = R.VIEWS[view], both = R.people([R.PAT], [R.MAX]), gone = R.people([], [R.MAX]);
    const say = (p, id = R.K) => p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now));
    const got = async (p, name, body) => { await p.answer(p.asked(name), body === 'fail' ? 'fail' : bodyOf(name, body)); await p.wait(300); };
    const at = (p, k, note, where) => {
      const r = p.D.STATE.painted.permits.get(R.K);
      assert.deepEqual([people2(p, R.K), say(p)], [lines(k), note], view + ': ' + where);
      assert.equal(p.D.noContactOnFile(r, new Date(p.clock.now)), note === NONE, view + ': ' + where + ', its Contact button');
      assert.deepEqual([people2(p, R.M), say(p, R.M)], [lines([R.MAX]), ''], view + ': ' + where + ', the other permit');
    };
    const full = async (p, now, lists = PLAIN_LIST) => { await p.wait(60000); await p.refresh(); if (p.asked('issuance')) await got(p, 'issuance', 'fail'); await got(p, V.list, lists); await got(p, V.contacts, now); };
    for (const issuance of [false, true]) for (const [what, reread] of [
      // Only the contacts, up to 200 seconds after the list.
      ['the contacts read again alone', async p => { await got(p, V.list, PLAIN_LIST); await got(p, V.contacts, both); await p.wait(issuance ? 1000 : 90000);
        if (issuance) { await p.open('issue'); await got(p, 'issuance', {[R.K]: [KAY], [R.M]: [R.MAX]}); p.D.STATE.view = view; await p.wait(60000); }
        p.D.STATE.again(NAMES[V.contacts]); await settle(); await got(p, V.contacts, gone); }],
      // The server hands out its copy of the list, 20 seconds; the contacts failed, so they are read.
      ['the list from the server\'s copy', async p => { await p.wait(5000); await got(p, V.list, PLAIN_LIST); await got(p, V.contacts, 'fail'); await p.wait(8000);
        if (issuance) { await p.open('issue'); await got(p, 'issuance', {[R.K]: [KAY], [R.M]: [R.MAX]}); p.D.STATE.view = view; await p.wait(1000); }
        await p.refresh(); if (issuance) await got(p, 'issuance', 'fail'); await got(p, V.contacts, gone); await got(p, V.list, PLAIN_LIST); await p.wait(300); }]]) {
      const p = desk(issuance ? ['issuance'] : []), where = what + (issuance ? ', after an issuance answer' : '');
      p.D.STATE.view = view; await p.refresh(); await reread(p);
      at(p, issuance ? [KAY] : [], issuance ? 'Other c' + unsure.slice(1) : unsure, where);
      // The next full read settles it, whichever is true.
      await full(p, gone); at(p, [], NONE, where + ', then both: it has nobody');
      await full(p, both); at(p, [R.PAT], '', where + ', then both: it has somebody');
      await full(p, gone, [R.M]); assert.equal(people2(p, R.K) === null, !issuance, view + ': ' + where + ', then both: it left the list');
    }
  }
});

// V on #377: both reports read in the same millisecond of one load. Neither is
// newer, so the applicant stays, and the contacts that named nobody then are
// no proof against a person of the same moment.
test('TRIAL-106: an applicant issuance named in the very moment of the contacts is in doubt once only the contacts are read again', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'];
  for (const view of ['issued', 'co']) for (const apart of [0, 1]) {
    const V = R.VIEWS[view], p = desk(['issuance']), gone = R.people([], [R.MAX]), where = view + ', ' + apart + ' ms apart';
    const say = () => p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now));
    p.D.STATE.view = view; await p.refresh(); await p.wait(apart); await p.open('issue'); p.D.STATE.view = view;
    const [contacts, issuance] = [p.asked(V.contacts), p.asked('issuance')];
    assert.equal(issuance.read.started - contacts.read.started, apart, where);
    await answerView(p, view, gone); await p.answer(issuance, issuanceXml({[R.K]: [KAY], [R.M]: [R.MAX]})); await p.wait(60000);
    assert.equal(p.D.REPORT_SOURCES.issuance.readSeq, p.D.REPORT_SOURCES[NAMES[V.contacts]].readSeq, where + ': one load');
    p.D.STATE.again(NAMES[V.contacts]); await settle(); await p.answer(p.asked(V.contacts), bodyOf(V.contacts, gone)); await p.wait(300);
    assert.deepEqual([people2(p, R.K), say()], [lines([KAY]), 'Other contacts cannot be confirmed. Refresh data to try again.'], where);
  }
});

// By hand (D-48 with V's finding on #362): K and M are on both lists, Kay and
// Max on file in both answers; the other view (B) was read first. K leaves this
// view's list (A), so A's contacts no longer name K, whatever K's contacts are.
test('D-48: a newer answer that cannot speak for a permit leaves the other view\'s people, in doubt, until one that can', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], NONE = 'No contact on file';
  const had = R.people([KAY], [R.MAX]), gone = R.people([], [R.MAX]), here = 'Contacts cannot be confirmed. Refresh data to try again.';
  for (const way of R.DIRECTIONS) {
    const A = R.VIEWS[way.A], B = R.VIEWS[way.B];
    const again = async (p, name, body) => { p.D.STATE.again(NAMES[name]); await settle(); await p.answer(p.asked(name), body); await p.wait(300); };
    const words = (p, id) => { const view = p.D.STATE.view, out = [way.A, way.B, 'plan'].map(v => { p.D.STATE.view = v; return p.D.contactNote(p.D.STATE.painted.permits.get(id), new Date(p.clock.now)); }); p.D.STATE.view = view; return out; };
    const doubt = [here, here, here.replace('Refresh data', 'Open Issued permits and refresh data there')], fine = ['', '', ''];
    const at = (p, where, kay, says) => {
      // M is never touched, and nobody appears on another permit.
      assert.deepEqual([people2(p, R.K), people2(p, R.M)], [kay ? lines([KAY]) : [], lines([R.MAX])], way.A + ', ' + where);
      assert.deepEqual([words(p, R.K), words(p, R.M)], [says, fine], way.A + ', ' + where);
      assert.equal(whole(p.D.STATE.painted), whole(p.D.combineReports()), way.A + ', ' + where + ': whole records');
    };
    const start = async () => { const p = desk(); p.D.STATE.view = way.B; await p.refresh(); await answerView(p, way.B, had); await p.wait(60000);
      await p.open(way.A); await answerView(p, way.A, had); at(p, 'both read', true, fine); await p.wait(60000); return p; };
    const alone = async () => { const p = await start(); await again(p, A.contacts, bodyOf(A.contacts, gone)); at(p, 'the contacts read again alone', true, doubt); await p.wait(60000); return p; };
    // (Opened again after a Refresh elsewhere, the other view reads both reports.)
    { // Leaves one list, and later the other.
      const p = await alone(); await p.refresh(); await answerView(p, way.A, gone, [R.M]);
      at(p, 'it left this list', true, fine);
      await p.wait(60000); await p.open(way.B); await answerView(p, way.B, gone, [R.M]);
      assert.deepEqual([people2(p, R.K), people2(p, R.M)], [null, lines([R.MAX])], way.A + ', it left both');
    }
    { // It stayed on the list, and its contact is gone; or the other view says so.
      const p = await alone(); await p.refresh(); await answerView(p, way.A, gone); at(p, 'this view covers it', false, [NONE, NONE, NONE]);
      const q = await alone(); await q.open(way.B); await q.refresh(); await answerView(q, way.B, gone); at(q, 'the other view covers it', false, [NONE, NONE, NONE]);
      const r = await alone(); await r.open(way.B); await r.refresh(); await answerView(r, way.B, had); at(r, 'the other view still has Kay', true, fine);
    }
    // One Refresh in which the list or the contacts fail, in both read orders.
    for (const failing of ['list', 'contacts']) for (const first of ['list', 'contacts']) {
      const p = await start(); await p.refresh();
      const send = {list: () => p.answer(p.asked(A.list), failing === 'list' ? 'fail' : bodyOf(A.list, PLAIN_LIST)), contacts: () => p.answer(p.asked(A.contacts), failing === 'contacts' ? 'fail' : bodyOf(A.contacts, gone))};
      await send[first](); await p.wait(300); await send[first === 'list' ? 'contacts' : 'list'](); await p.wait(300);
      assert.deepEqual([people2(p, R.K), people2(p, R.M)], [lines([KAY]), lines([R.MAX])], way.A + ', the ' + failing + ' failed, ' + first + ' first');
      const say = words(p, R.K); assert.ok(say.every(text => failing === 'list' ? /^(The .+ list could not be refreshed\. )?Contacts cannot be confirmed\. /.test(text) : /^$|^Contacts could not be refreshed; /.test(text)) && say[0], way.A + ', the ' + failing + ' failed: ' + say.join(' | '));
      await p.wait(60000); await p.refresh(); await answerView(p, way.A, gone); at(p, 'the ' + failing + ' failed, then both read', false, [NONE, NONE, NONE]);
    }
    { // Two permits exchange their people: A names both, so it covers both.
      const p = await start(); await again(p, A.contacts, bodyOf(A.contacts, R.people([R.MAX], [KAY])));
      assert.deepEqual([people2(p, R.K), people2(p, R.M), words(p, R.K), words(p, R.M)], [lines([R.MAX]), lines([KAY]), fine, fine], way.A + ', exchanged');
    }
  }
});

// Findings on #378, by hand. A Refresh within 20 seconds hands out the same two
// reads again; the contacts' one had started later than the list's.
test('D-48: a removed person stays removed when the server hands the same two reads out again', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], had = R.people([KAY], [R.MAX]), gone = R.people([], [R.MAX]);
  for (const way of R.DIRECTIONS) for (const gap of [0, 900, 1500, 5000]) for (const order of [['list', 'contacts'], ['contacts', 'list']]) {
    const p = desk(), A = R.VIEWS[way.A], B = R.VIEWS[way.B], where = way.A + ', ' + gap + ' ms apart, ' + order[0] + ' first';
    const at = what => { const r = p.D.STATE.painted.permits.get(R.K);
      assert.deepEqual([people2(p, R.K), p.D.contactNote(r, new Date(p.clock.now)), people2(p, R.M)], [[], 'No contact on file', lines([R.MAX])], where + ', ' + what); };
    p.D.STATE.view = way.B; await p.refresh(); await answerView(p, way.B, had); await p.wait(60000);
    p.gap = name => /contacts/.test(name) ? gap : 0;
    await p.open(way.A); await p.wait(6000); await answerView(p, way.A, gone); at('read');
    for (let i = 0; i < 2; i++) {
      await p.wait(3000); await p.refresh();
      const both = {list: p.asked(A.list), contacts: p.asked(A.contacts)};
      assert.ok(both.list.read.done && both.contacts.read.done, where + ': the same two reads');
      for (const n of order) await p.answer(both[n]);
      await p.wait(300); at('handed out again');
    }
  }
});
// This view (A) had nobody for K, then the other one (B) names Kay, then A's
// contacts alone are read again; a Refresh of A has brought only the contacts.
test('TRIAL-85: a person in doubt is not shown without a remark while a Refresh waits for the list', async () => {
  const KAY = ['Applicant', 'Kay Example', '608-555-0165', 'kay.k20@example.com'], had = R.people([KAY], [R.MAX]), gone = R.people([], [R.MAX]);
  for (const way of R.DIRECTIONS) {
    const p = desk(), A = R.VIEWS[way.A];
    const words = () => { const v = p.D.STATE.view, out = [way.A, way.B, 'plan'].map(x => { p.D.STATE.view = x; return p.D.contactNote(p.D.STATE.painted.permits.get(R.K), new Date(p.clock.now)); }); p.D.STATE.view = v; return out; };
    p.D.STATE.view = way.A; await p.refresh(); await answerView(p, way.A, gone); await p.wait(60000);
    await p.open(way.B); await answerView(p, way.B, had); await p.wait(60000);
    p.D.STATE.view = way.A; p.D.STATE.again(NAMES[A.contacts]); await settle(); await p.answer(p.asked(A.contacts), bodyOf(A.contacts, gone)); await p.wait(300);
    assert.ok(words().every(text => /^Contacts cannot be confirmed\. /.test(text)), way.A + ': ' + words().join(' | '));
    await p.wait(60000); await p.refresh(); await p.answer(p.asked(A.contacts), bodyOf(A.contacts, R.people([R.SAM], [R.MAX]))); await p.wait(300);
    assert.deepEqual([people2(p, R.K), words()], [lines([KAY]), Array(3).fill('Contacts are still loading.')], way.A + ', the list is slow');
    await p.answer(p.asked(A.list), bodyOf(A.list, PLAIN_LIST)); await p.wait(300);
    assert.deepEqual([people2(p, R.K), words()], [lines([R.SAM]), ['', '', '']], way.A + ', drawn');
  }
});

// TRIAL-80: Issued permits' contacts are still being read when staff go back to
// a review view and refresh it. They belong to another load, and wait for that
// Refresh's one redraw.
test('TRIAL-80: a Refresh of a review view draws once, whatever another view\'s contacts bring meanwhile', async () => {
  const NEW = {[R.K]: [NAMED.main(R.K, 2)]}, OLD = {[R.K]: [NAMED.main(R.K, 1)]};
  for (const way of R.DIRECTIONS) for (const [what, body] of [['their first copy', R.people([R.PAT], [R.MAX])], ['a failure', 'fail']]) for (const when of ['before', 'between', 'after']) {
    const p = desk(['main', 'issuance']), A = R.VIEWS[way.A], where = way.A + ', ' + what + ' ' + when;
    const got = async (name, value) => { await p.answer(p.asked(name), value === 'fail' ? 'fail' : bodyOf(name, value)); await p.wait(300); };
    p.D.STATE.view = 'plan'; await p.refresh(); await got('main', OLD); await got('issuance', {});
    await p.open(way.A); await got(A.list, PLAIN_LIST); await p.open('plan'); await p.wait(30000);
    const before = p.D.STATE.redraws, late = () => got(A.contacts, body);
    await p.refresh();
    if (when === 'before') await late();
    await got('main', NEW);
    if (when === 'between') await late();
    assert.equal(p.D.STATE.redraws, before, where + ': nothing is drawn while the Refresh runs');
    assert.deepEqual(people2(p, R.K), lines(OLD[R.K]), where);
    assert.ok(p.D.STATE.probe().holding, where + ': the Refresh still runs');
    await got('issuance', {});
    assert.equal(p.D.STATE.redraws - before, 1, where + ': one redraw');
    if (when === 'after') await late();
    assert.equal(p.D.STATE.redraws - before, when === 'after' && body !== 'fail' ? 2 : 1, where + ': in the end');
    assert.equal(whole(p.D.STATE.painted), whole(p.D.combineReports()), where + ': whole records');
    assert.equal(badge(p, way), body === 'fail' ? 'unavailable' : 'current', where + ': their badge');
  }
});
