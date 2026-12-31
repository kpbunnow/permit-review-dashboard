// 7.94 (D-136): one person's last check, joined from several computers. A
// record may show once more; none may be hidden that nobody marked.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
const plain = x => JSON.parse(JSON.stringify(x));
const D = load();
const T = '2099-01-05T10:00:00.000Z', LATE = '2099-01-05T18:00:00.000Z';
const copy = (n, more) => Object.assign({at: T, via: 'v', rules: 'r', seen: T, last: T, n}, more);
const LINE = {line: true, fresh: [], dirty: true, base: null, now: {}, open: null};
const both = (l, s, m, when) => plain(D.visitJoin(l, s, Object.assign({}, LINE, m), when || T));
const join = (l, s, m) => { const got = both(l, s, m); assert.deepEqual(got.here, got.there); return got.here; };
const loaded = n => ({plan: {at: LATE, n}});

test('marks of two computers are joined, record by record', () => {
  const base = {plan: copy({A: '1', B: '1', C: '1', E: '1'})};
  const here = {plan: copy({A: '2', B: '1', D: '1', E: '1'}, {at: '2099-01-05T12:00:00.000Z'})};        // A marked, C gone, D new
  const there = {plan: copy({A: '1', B: '2', C: '1'}, {seen: '2099-01-05T11:00:00.000Z'})};             // B marked, E gone
  const got = join(here, there, {base}).plan;
  assert.deepEqual(got.n, {A: '2', B: '2', D: '1'});
  assert.deepEqual([got.at, got.seen], ['2099-01-05T12:00:00.000Z', '2099-01-05T11:00:00.000Z']);
  assert.deepEqual(join(base, there, {base}).plan, plain(there.plan));
  assert.deepEqual(join(here, base, {base}).plan, plain(here.plan));
});

test('a first load is no check: without a common file, what still shows is kept', () => {
  const old = copy({P: '1'}), start = copy({P: '2'}, {seen: LATE});
  for (const m of [{line: false}, {fresh: ['plan'], base: {plan: old}}]) {
    assert.equal(join({plan: old}, {plan: start}, Object.assign({now: loaded({P: '2'})}, m)).plan.n.P, '1');
    assert.equal(join({plan: start}, {plan: old}, Object.assign({now: loaded({P: '2'})}, m)).plan.n.P, '1');
    // Data of about the same time as the file's proves nothing: clocks differ.
    const near = {plan: {at: '2099-01-05T10:09:00.000Z', n: {P: '2'}}};
    assert.deepEqual(Object.keys(both({plan: start}, {plan: old}, Object.assign({now: near}, m)).open), ['plan']);
  }
  const got = join({plan: start}, {plan: old}, {line: false, now: loaded({P: '2'})}).plan;
  assert.deepEqual([got.seen, got.last], [LATE, LATE], 'the later check, or it would expire early');
  assert.deepEqual(Object.keys(join({zon: old}, {plan: old}, {line: false})).sort(), ['plan', 'zon']);
});

test('changed on both computers: it still shows, once newer data is here', () => {
  const l = {plan: copy({P: '1'})}, s = {plan: copy({P: '2'}, {last: LATE})};
  for (const base of [{plan: copy({P: '?'})}, null]) {
    // It waits, alone: other lists and records go on. Then for a load after the file was read.
    const got = both({zon: copy({Z: '1'}), plan: copy({P: '1', Q: '5'})}, {plan: copy({P: '2', Q: '5'}, {last: LATE})}, {base, now: loaded({P: '2'})}), open = got.open;
    assert.deepEqual([got.here.plan.n, got.there.plan.n, got.there.zon.n.Z], [{P: '1', Q: '5'}, {P: '2', Q: '5'}, '1']);
    assert.deepEqual(open, {plan: {P: ['2', T]}});
    assert.deepEqual(both(l, s, {open, dirty: false, now: {plan: {at: T, n: {P: '2'}}}}).open, open);
    assert.equal(join(l, s, {open, dirty: false, now: loaded({P: '2'})}).plan.n.P, '1');
    assert.equal(join(l, s, {open, dirty: false, now: loaded({P: '1'})}).plan.n.P, '2');
    // A mark of another record goes on meanwhile, both ways.
    const here = {plan: copy({P: '1', Q: '6', R: '7'})}, there = {plan: copy({P: '2', Q: '5', R: '8'}, {last: LATE})};
    const on = both(here, there, {open, base: {plan: copy({P: '2', Q: '5', R: '7'}, {last: LATE})}});
    assert.deepEqual([on.here.plan.n, on.there.plan.n, on.open], [{P: '1', Q: '6', R: '8'}, {P: '2', Q: '6', R: '8'}, open]);
    // The file has another state by then: wait for newer data than that one.
    assert.deepEqual(both(l, {plan: copy({P: '3'}, {last: LATE})}, {open, now: loaded({P: '3'})}).open, {plan: {P: ['3', T]}});
  }
  assert.equal(join(l, s, {dirty: false}).plan.n.P, '2', 'nothing was changed here');
  // Not known then says nothing against what is known, in whichever copy.
  const q = {plan: copy({P: '?'})};
  for (const m of [{}, {line: false}, {fresh: ['plan']}, {base: {plan: copy({P: '?', Q: '1'})}}])
    for (const [a, b] of [[l, q], [q, l]]) assert.equal(join(a, b, m).plan.n.P, '1');
});

test('data that cannot tell the two apart, or is older than this copy, decides nothing', () => {
  const st = x => 'BLD~S~' + x + '~~', l = {plan: copy({P: st('b')})}, s = {plan: copy({P: st('a')})};
  for (const n of [{P: st('?')}, {P: '?'}]) assert.deepEqual(Object.keys(both(l, s, {now: loaded(n)}).open), ['plan']);
  assert.equal(join(l, s, {now: loaded({P: st('b')})}).plan.n.P, st('a'));
  assert.equal(join(l, s, {now: loaded({P: 'BLD~T~?~~'})}).plan.n.P, st('a'), 'both still show');
  assert.deepEqual(Object.keys(both({plan: copy({P: st('b')}, {last: '2099-01-05T19:00:00.000Z'})}, s, {now: loaded({P: st('b')})}, '2099-01-05T20:00:00.000Z').open), ['plan']);
  // One record waits: the copies still hold what the file's later load gave.
  const some = both({plan: copy({P: '1', Q: '1'})}, {plan: copy({P: '2', Q: '2'}, {last: '2099-01-05T20:00:00.000Z'})},
    {open: {plan: {P: ['2', T], Q: ['2', T]}}, now: loaded({P: '2', Q: '?'})}, '2099-01-05T21:00:00.000Z');
  assert.deepEqual([Object.keys(some.open.plan), some.there.plan.last], [['Q'], '2099-01-05T20:00:00.000Z']);
  // Decided by an older load than the file's newest: the file is no older for it.
  const kept = both({plan: copy({P: '1', Q: '1'})}, {plan: copy({P: '2', Q: '2'}, {last: '2099-01-05T20:00:00.000Z'})},
    {open: {plan: {P: ['2', T]}}, base: {plan: copy({P: '2', Q: '1'})}, now: loaded({P: '2', Q: '1'})}, '2099-01-05T21:00:00.000Z');
  assert.deepEqual([kept.open, kept.here.plan.n.Q, kept.there.plan.last], [{}, '2', '2099-01-05T20:00:00.000Z']);
  // A time to come is a clock set wrong, and must not hold it for ever.
  assert.equal(join({plan: copy({P: st('b')}, {last: '2199-01-01T00:00:00.000Z'})}, s, {now: loaded({P: st('b')})}).plan.n.P, st('a'));
});

test('a file or a note damaged by hand counts as not there, and never stops the rest', () => {
  const now = new Date('2099-01-06T10:00:00.000Z'), rules = D.visitRulesOf(D.reviewTypeDef('plan'), D.visitSources(D.reviewTypeDef('plan')));
  const mine = {plan: copy({P: '1'}, {rules})}, rec = {id: 'f', rev: 'r', fresh: [], open: {}, dirty: false};
  for (const last of ['-', '2099-99-99T00:00:00.000Z', 7]) {
    const step = plain(D.visitRound({id: 'f', rev: 'r', lists: [Object.assign({view: 'plan'}, copy({P: '2'}, {rules, last}))]}, mine, rec, {rev: '', base: null}, {}, now));
    assert.deepEqual([step.ack.plan.n, step.send.lists[0].last], [{P: '1'}, T]);
  }
  for (const [open, id] of [[{}, 'f'], [{plan: {P: ['2', T]}}, 'f'], [{plan: ['2', T]}, ''], [{plan: {}}, ''], [{plan: {P: [2, T]}}, ''], [{plan: null}, '']]) {
    D.VISIT.saved = false; D.SHARE.rec = Object.assign({}, rec, {open});
    assert.equal(D.visitSharedNote().id, id);
  }
});

test('two versions of the dashboard on one computer leave each other alone', () => {
  const now = new Date('2099-01-06T10:00:00.000Z'), rules = id => D.visitRulesOf(D.reviewTypeDef(id), D.visitSources(D.reviewTypeDef(id)));
  const newer = copy({P: '2'}, {rules: 'newer'}), rec = {id: 'f', rev: 'r', fresh: ['plan'], open: {}, dirty: false};
  for (const lists of [[Object.assign({view: 'plan'}, copy({P: '1'}, {rules: 'newer'}))], [Object.assign({view: 'plan'}, copy({P: '0'}, {rules: rules('plan')}))]]) {
    const step = plain(D.visitRound({id: 'f', rev: 'r', lists}, {plan: newer, zon: copy({Z: '1'}, {rules: rules('zon')})}, rec, {rev: '', base: null}, {}, now));
    assert.deepEqual(step.ack.plan, plain(newer), 'stays here');
    assert.deepEqual(step.send.lists.filter(l => l.view === 'plan'), plain(lists), 'and is not sent');
    assert.deepEqual(step.rec.fresh, ['plan'], 'still new to the file');
  }
  // Kept before 7.94: not sent before a load here has said how new it is.
  const old = copy({Z: '1'}, {rules: rules('zon')}); delete old.last;
  const step = D.visitRound({id: '', rev: '', lists: []}, {zon: old}, Object.assign({}, rec, {id: ''}), {rev: '', base: null}, {}, now);
  assert.deepEqual([step.send, plain(step.ack.zon.n), plain(step.rec.fresh)], [null, {Z: '1'}, ['zon']]);
});

test('what became known, and a list that starts, are told apart from what was marked', () => {
  const now = n => ({plan: {at: LATE, via: 'v', rules: 'r', n}}), take = (ack, n) => D.visitTake({ack, prev: {}, cur: {}}, now(n), new Date(LATE));
  let step = take({plan: copy({P: '?'})}, {P: 'BLD~S1~x~~'});
  assert.deepEqual([plain(step.made), step.learned, step.data.ack.plan.n.P, step.data.ack.plan.last], [[], true, 'BLD~S1~x~~', LATE]);
  step = take({plan: copy({P: 'BLD~S1~x~~'})}, {P: 'BLD~S2~x~~'});
  assert.deepEqual([plain(step.made), step.learned, step.data.ack.plan.n.P], [[], false, 'BLD~S1~x~~']);
  step = take({plan: copy({P: 'BLD~S1~x~~'}, {rules: 'older'})}, {P: 'BLD~S2~x~~'});
  assert.deepEqual(plain(step.made), ['plan']);
});

test('lists read by other rules stay in the file and are never compared', () => {
  const now = new Date('2099-01-06T10:00:00.000Z'), view = D.reviewTypeDef('plan');
  const rules = D.visitRulesOf(view, D.visitSources(view));
  const one = (r, seen, n) => ({view: 'plan', at: seen, via: 'v', rules: r, seen, last: seen, n});
  const mine = one(rules, '2099-01-05T10:00:00.000Z', {A: '1'}), old = one('1.old', '2099-01-04T10:00:00.000Z', {A: '0'});
  const got = D.visitFromShared([one('1.older', '2099-01-03T10:00:00.000Z', {}), old, mine, one('1.x', '2098-01-01T00:00:00.000Z', {}), null], now);
  assert.deepEqual(plain(got.ack.plan.n), {A: '1'});
  assert.deepEqual(plain(got.other), [old]);
  assert.deepEqual(plain(D.visitToShared(got.ack, got.other)), plain([mine, old]));
  assert.deepEqual(plain(D.visitFromShared({not: 'a list'}, now)), {ack: {}, other: []});
});

// Three computers of one person with two windows each, at random: work moves on (every state of a
// record is a new one, so a state says when it was), pages load, marks are
// made, the folder is away, an answer is lost, a page closes, a browser is
// cleared, the file is deleted, a computer is updated while an old window stays
// open. An update starts a list again, so what counts is the newer version's
// check. The first computer made the first check and
// keeps its copies. At the end all are back: a record that does not show must
// have been marked in its present state, or never have changed.
const NEWER = load(null, 'VISIT_RULES = 999;');
test('whatever three computers do, no change is hidden that was not marked', () => {
  const versions = [D, NEWER].map(v => ({D: v, rules: v.visitRulesOf(v.reviewTypeDef('plan'), v.visitSources(v.reviewTypeDef('plan')))})), RECORDS = ['A', 'B', 'C'];
  let shown = 0, quiet = 0, unmarked = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    let x = seed * 7919, clock = Date.parse(T), file = null, inFile = {}, made = 0;
    const older = (a, b, waits) => { RECORDS.forEach(r => { if (!(r in waits) && b[r] && !(a[r] <= b[r])) a[r] = b[r]; }); };
    const rnd = n => (x = (x * 48271) % 2147483647) % n, iso = () => new Date(clock).toISOString(), tick = () => { clock += 1000 + rnd(60) * 60000; };
    const updates = Math.floor(seed / 2) % 2, real = {A: 1, B: 1, C: 1}, doubt = {A: rnd(3), B: rnd(3), C: rnd(3)}, marked = new Set();
    // In every second history only the person assigned changes, and may be unknown.
    const byStaff = seed % 2, word = r => doubt[r] === 2 ? '?' : byStaff ? 'BLD-REVIEW~S~' + (doubt[r] === 1 ? '?' : real[r]) + '~~' : 'BLD-REVIEW~S' + real[r] + '~' + (doubt[r] ? '?' : 'x') + '~~';
    const number = v => v === undefined || v === '?' ? 0 : Number(v.split('~')[byStaff ? 2 : 1].replace(/S|\?,/, '')) || 0;
    const blank = () => ({ack: {}, rec: {id: '', rev: '', fresh: [], open: {}, dirty: false}, win: [0, 1].map(() => ({mem: {rev: '', base: null}, now: {}, v: versions[1 - updates]})), first: {}, v: versions[1 - updates]});
    const pcs = [blank(), blank(), blank()];
    const note = (c, fresh, dirty) => { if (c.rec.id) c.rec = {id: c.rec.id, rev: c.rec.rev, open: c.rec.open, dirty: c.rec.dirty || dirty, fresh: [...new Set([...c.rec.fresh, ...fresh])]}; };
    const loadPage = (c, w) => {
      tick(); const n = {}; RECORDS.forEach(r => { n[r] = word(r); if (w.v === versions[1] && number(n[r]) && !c.first[r]) c.first[r] = real[r]; });
      w.now = {plan: {at: iso(), via: 'v', rules: w.v.rules, n}};
      if (w.v === versions[0] && c.ack.plan && c.ack.plan.rules !== w.v.rules) c.first = {};       // an old window starts the list again
      const step = w.v.D.visitTake({ack: c.ack, prev: {}, cur: {}}, w.now, new Date(clock));
      note(c, step.made, step.learned); c.ack = step.data.ack;
    };
    const mark = (c, w, all) => {
      if (!c.ack.plan || !w.now.plan || w.now.plan.at < c.ack.plan.at) return;
      tick(); if (c.ack.plan.rules !== w.v.rules) return;
      const was = c.ack.plan, n = Object.assign({}, was.n);
      for (const r of all ? RECORDS : [RECORDS[rnd(3)]]) if (n[r] !== w.now.plan.n[r] && w.now.plan.n[r] !== '?') { n[r] = /~\?~~$/.test(w.now.plan.n[r]) && n[r] !== undefined ? D.visitKnown(w.now.plan.n[r], n[r]) : w.now.plan.n[r]; if (w.v === versions[1] && number(w.now.plan.n[r])) marked.add(r + number(n[r])); }
      note(c, [], true);
      c.ack = {plan: {at: w.now.plan.at, via: 'v', rules: w.v.rules, n, seen: all ? iso() : was.seen, last: [was.last, w.now.plan.at].sort()[1]}};
    };
    const sync = (c, w, lose) => {
      tick();
      const a = file ? plain(file) : {rev: '', id: '', lists: []};
      const own = w.v === versions[1] && !(c.ack.plan && c.ack.plan.rules !== w.v.rules);
      const step = w.v.D.visitRound(a, c.ack, c.rec, {rev: w.mem.rev, base: w.mem.base}, w.now, new Date(clock));
      // What the file knows is known here too, and the other way round, but for a record that waits
      // (each side keeps its own) and while this computer still has the list of the older version.
      const waits = step.rec.open.plan || {};
      if (own) older(c.first, inFile, waits);
      c.ack = step.ack; c.rec = step.rec; w.mem.rev = a.rev; w.mem.base = step.base;
      if (!step.send || lose === 1) return;
      if (own) older(inFile, c.first, waits);
      file = {rev: 'r' + ++made, id: a.id || 'f' + made, lists: plain(step.send.lists)};
      if (lose === 2) return;
      c.rec = {id: file.id, rev: file.rev, fresh: step.rec.fresh, open: step.rec.open, dirty: false}; w.mem.rev = file.rev; w.mem.base = step.there;
    };
    loadPage(pcs[0], pcs[0].win[0]);
    for (let i = 0; i < 40; i++) {
      const c = pcs[rnd(3)], w = c.win[rnd(2)], what = rnd(24);
      if (what < 4) { tick(); real[RECORDS[rnd(3)]]++; }
      else if (what < 9) loadPage(c, w);
      else if (what < 11) mark(c, w, rnd(2));
      else if (what < 16) sync(c, w, rnd(6));
      else if (what < 17) { w.mem = {rev: '', base: null}; w.now = {}; w.v = c.v; }
      else if (updates && what === 23) c.v = versions[1];
      else if (what < 18 && c !== pcs[0]) Object.assign(c, blank());
      else if (what < 19 && !rnd(3)) { file = null; inFile = {}; }
      else { tick(); const r = RECORDS[rnd(3)]; doubt[r] = rnd(3); }
    }
    RECORDS.forEach(r => { doubt[r] = 0; });
    for (const c of pcs) for (const w of c.win) if (w.v !== versions[1]) { w.v = c.v = versions[1]; w.now = {}; w.mem = {rev: '', base: null}; }
    for (let i = 0; i < 8; i++) for (const c of pcs) { loadPage(c, c.win[i % 2]); sync(c, c.win[i % 2]); }
    // The check began with the first state any of them knew (not one cleared since).
    RECORDS.forEach(r => marked.add(r + Math.min(...pcs.map(c => c.first[r]), inFile[r] || Infinity)));
    for (const c of pcs) for (const r of RECORDS) {
      const hidden = c.ack.plan.n[r] === word(r);
      if (hidden) quiet++; else shown++;
      if (!marked.has(r + real[r])) { unmarked++; assert.ok(!hidden, 'seed ' + seed + ': ' + r + ' is hidden on computer ' + pcs.indexOf(c)); }
    }
    assert.deepEqual(plain(pcs[1].ack), plain(pcs[0].ack), 'seed ' + seed + ': the computers agree');
  }
  assert.ok(shown > 1000 && quiet > 1000 && unmarked > 1000, [shown, quiet, unmarked].join());
});
