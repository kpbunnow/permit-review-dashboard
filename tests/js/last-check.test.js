// 7.94 (D-136): one person's last check, joined from several computers. A
// record may show once more; none may be hidden that nobody marked.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
const plain = x => JSON.parse(JSON.stringify(x));
const D = load();
const T = '2099-01-05T10:00:00.000Z', LATE = '2099-01-05T18:00:00.000Z';
const copy = (n, more) => Object.assign({at: T, via: 'v', rules: 'r', seen: T, from: T, n}, more);
const LINE = {line: true, fresh: [], dirty: true, base: null, now: {}, held: T};
const join = (l, s, m) => plain(D.visitJoin(l, s, Object.assign({}, LINE, m)));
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

test('a first load is no check: without a common file the older data decides', () => {
  const old = copy({P: '1'}), start = copy({P: '2'}, {seen: LATE, from: LATE});
  for (const m of [{line: false}, {fresh: ['plan']}]) {
    assert.equal(join({plan: old}, {plan: start}, m).plan.n.P, '1');
    assert.equal(join({plan: start}, {plan: old}, m).plan.n.P, '1');
  }
  assert.deepEqual(Object.keys(join({zon: old}, {plan: old}, {line: false})).sort(), ['plan', 'zon']);
});

test('changed on both computers: it still shows, once newer data is here', () => {
  const l = {plan: copy({P: '1'})}, s = {plan: copy({P: '2'})};
  for (const base of [{plan: copy({P: '?'})}, null]) {
    assert.equal(join(l, s, {base}), null, 'waits');
    assert.equal(join(l, s, {base, now: {plan: {at: T, n: {P: '2'}}}}), null, 'waits for a load after the file was read');
    assert.equal(join(l, s, {base, now: loaded({P: '2'})}).plan.n.P, '1');
    assert.equal(join(l, s, {base, now: loaded({P: '1'})}).plan.n.P, '2');
  }
  assert.equal(join(l, s, {dirty: false}).plan.n.P, '2', 'nothing was changed here');
});

test('what became known, and a list that starts, are told apart from what was marked', () => {
  const now = n => ({plan: {at: LATE, via: 'v', rules: 'r', n}}), take = (ack, n) => D.visitTake({ack, prev: {}, cur: {}}, now(n), new Date(LATE));
  let step = take({plan: copy({P: '?'})}, {P: 'BLD~S1~x~~'});
  assert.deepEqual([plain(step.made), step.learned, step.data.ack.plan.n.P], [[], true, 'BLD~S1~x~~']);
  step = take({plan: copy({P: 'BLD~S1~x~~'})}, {P: 'BLD~S2~x~~'});
  assert.deepEqual([plain(step.made), step.learned, step.data.ack.plan.n.P], [[], false, 'BLD~S1~x~~']);
  step = take({plan: copy({P: 'BLD~S1~x~~'}, {rules: 'older'})}, {P: 'BLD~S2~x~~'});
  assert.deepEqual(plain(step.made), ['plan']);
});

test('lists read by other rules stay in the file and are never compared', () => {
  const now = new Date('2099-01-06T10:00:00.000Z'), view = D.reviewTypeDef('plan');
  const rules = D.visitRulesOf(view, D.visitSources(view));
  const one = (r, seen, n) => ({view: 'plan', at: seen, via: 'v', rules: r, seen, from: seen, n});
  const mine = one(rules, '2099-01-05T10:00:00.000Z', {A: '1'}), old = one('1.old', '2099-01-04T10:00:00.000Z', {A: '0'});
  const got = D.visitFromShared([one('1.older', '2099-01-03T10:00:00.000Z', {}), old, mine, one('1.x', '2098-01-01T00:00:00.000Z', {}), null], now);
  assert.deepEqual(plain(got.ack.plan.n), {A: '1'});
  assert.deepEqual(plain(got.other), [old]);
  assert.deepEqual(plain(D.visitToShared(got.ack, got.other)), plain([mine, old]));
  assert.deepEqual(plain(D.visitFromShared({not: 'a list'}, now)), {ack: {}, other: []});
});

// Three computers of one person, at random: work moves on (every state of a
// record is a new one, so a state says when it was), pages load, marks are
// made, the folder is away, an answer is lost, a page closes, a browser is
// cleared, the file is deleted. The first computer made the first check and
// keeps its copies. At the end all are back: a record that does not show must
// have been marked in its present state, or never have changed.
test('whatever three computers do, no change is hidden that was not marked', () => {
  const view = D.reviewTypeDef('plan'), rules = D.visitRulesOf(view, D.visitSources(view)), RECORDS = ['A', 'B', 'C'];
  let shown = 0, quiet = 0, unmarked = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    let x = seed * 7919, clock = Date.parse(T), file = null, made = 0;
    const rnd = n => (x = (x * 48271) % 2147483647) % n, iso = () => new Date(clock).toISOString(), tick = () => { clock += 1000 + rnd(60) * 60000; };
    const real = {A: 1, B: 1, C: 1}, doubt = {A: rnd(2), B: rnd(2), C: rnd(2)}, marked = new Set(['A1', 'B1', 'C1']);
    const word = r => 'BLD-REVIEW~S' + real[r] + '~' + (doubt[r] ? '?' : 'x') + '~~';
    const blank = () => ({ack: {}, rec: {id: '', rev: '', fresh: [], dirty: false}, mem: {rev: '', base: null, held: null}, now: {}});
    const pcs = [blank(), blank(), blank()];
    const note = (c, fresh, dirty) => { if (c.rec.id) c.rec = {id: c.rec.id, rev: c.rec.rev, dirty: c.rec.dirty || dirty, fresh: [...new Set([...c.rec.fresh, ...fresh])]}; };
    const loadPage = c => {
      tick(); const n = {}; RECORDS.forEach(r => { n[r] = word(r); });
      c.now = {plan: {at: iso(), via: 'v', rules, n}};
      const step = D.visitTake({ack: c.ack, prev: {}, cur: {}}, c.now, new Date(clock));
      note(c, step.made, step.learned); c.ack = step.data.ack;
    };
    const mark = (c, all) => {
      if (!c.ack.plan || !c.now.plan || c.now.plan.at < c.ack.plan.at) return;
      tick(); const was = c.ack.plan, n = Object.assign({}, was.n);
      for (const r of all ? RECORDS : [RECORDS[rnd(3)]]) if (n[r] !== c.now.plan.n[r]) { n[r] = c.now.plan.n[r]; marked.add(r + n[r].split('~')[1].slice(1)); }
      note(c, [], true);
      c.ack = {plan: {at: c.now.plan.at, via: 'v', rules, n, seen: all ? iso() : was.seen, from: all ? c.now.plan.at : was.from}};
    };
    const sync = (c, lose) => {
      tick();
      const a = file ? plain(file) : {rev: '', id: '', lists: []};
      if (!c.mem.held || c.mem.held.rev !== a.rev) c.mem.held = {rev: a.rev, at: iso()};
      const step = D.visitRound(a, c.ack, c.rec, {rev: c.mem.rev, base: c.mem.base, held: c.mem.held.at}, c.now, new Date(clock));
      if (!step) return;
      c.ack = step.ack; c.rec = step.rec; c.mem.rev = a.rev; c.mem.base = step.base;
      if (!step.send || lose === 1) return;
      file = {rev: 'r' + ++made, id: a.id || 'f' + made, lists: plain(step.send.lists)};
      if (lose === 2) return;
      c.rec = {id: file.id, rev: file.rev, fresh: [], dirty: false}; c.mem.rev = file.rev; c.mem.base = step.ack;
    };
    loadPage(pcs[0]);
    for (let i = 0; i < 40; i++) {
      const c = pcs[rnd(3)], what = rnd(24);
      if (what < 4) { tick(); real[RECORDS[rnd(3)]]++; }
      else if (what < 9) loadPage(c);
      else if (what < 11) mark(c, rnd(2));
      else if (what < 16) sync(c, rnd(6));
      else if (what < 17) { c.mem = {rev: '', base: null, held: null}; c.now = {}; }
      else if (what < 18 && c !== pcs[0]) Object.assign(c, blank());
      else if (what < 19 && !rnd(3)) file = null;
      else { tick(); const r = RECORDS[rnd(3)]; doubt[r] = !doubt[r]; }
    }
    RECORDS.forEach(r => { doubt[r] = false; });
    for (let i = 0; i < 8; i++) for (const c of pcs) { loadPage(c); sync(c); }
    for (const c of pcs) for (const r of RECORDS) {
      const hidden = c.ack.plan.n[r] === c.now.plan.n[r];
      if (hidden) quiet++; else shown++;
      if (!marked.has(r + real[r])) { unmarked++; assert.ok(!hidden, 'seed ' + seed + ': ' + r + ' is hidden on computer ' + pcs.indexOf(c)); }
    }
    assert.deepEqual(plain(pcs[1].ack), plain(pcs[0].ack), 'seed ' + seed + ': the computers agree');
  }
  assert.ok(shown > 1000 && quiet > 1000 && unmarked > 1000, [shown, quiet, unmarked].join());
});
