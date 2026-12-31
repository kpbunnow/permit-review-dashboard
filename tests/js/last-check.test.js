// The last check of one person on several computers and windows (D-136, 7.95).
// A change may show once more; none may be hidden that nobody marked. Judged by
// what the page would show (visitSince), never by comparing stored copies.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
const plain = x => JSON.parse(JSON.stringify(x));
const D = load();
const T = '2099-01-05T10:00:00.000Z', LATE = '2099-01-05T18:00:00.000Z';
const copy = (n, more) => Object.assign({at: T, via: 'v', rules: 'r', by: 1, seen: T, n}, more);
const store = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear()}; };
const LINE = {line: true, fresh: [], dirty: true, base: null};
const join = (l, s, m) => plain(D.visitJoin(l, s, Object.assign({}, LINE, m)));

// One record, made of independent parts: what is asked of it, who has it, and
// the balance. The findings are what the dashboard would say of that state.
const PEOPLE = {'pj.aa': 'Pat Example', 's.bb': 'Sam Test', 'k.cc': 'Kim Sample'};
const ASKS = {ready: ['ISS-READY', 'r'], hold: ['ISS-VERIFY', 'h'], pay: ['ISS-PAYMENT', 'p'], build: ['ISS-BUILDING', 'b'], prof: ['ISS-PROFESSIONAL', 'n'], review: ['BLD-REVIEW', 'v'], old: ['BLD-SOURCE', 'v']};
const state = (ask, staff, money, done) => [ASKS[ask][0], ASKS[ask][1], staff, done === undefined ? '' : done, money || ''].join('~');
const findings = s => { const [rule, , staff] = s.split('~'); return staff.split(',').map(c => ({ruleId: 'PI-' + rule, destination: 'plan', staff: PEOPLE[c] || '', owner: PEOPLE[c] ? 'assigned' : 'unknown', explanation: 'about ' + rule})); };
const since = (D, was, is) => is === undefined ? (D.visitStates(was).some(Boolean) ? ['No longer listed'] : [])
  : is === '?' ? D.visitStates(was).includes('') ? ['New in Building Code'] : [] : plain(D.visitSince(was, is, findings(is), D.reviewTypeDef('plan'))).map(c => c.text);

// Is this change among those shown? "2 more reviews complete" says "1 more", too.
const says = (shown, t) => shown.includes(t) || / more agency review/.test(t) && shown.some(s => / more agency review/.test(s) && parseInt(s, 10) >= parseInt(t, 10));

test('V794-01: paid on one computer and held since: both show, whichever side joins first', () => {
  const a = {plan: copy({P: state('pay', 'pj.aa', 'd')})}, b = {plan: copy({P: state('ready', 'pj.aa', 'z')})}, now = state('hold', 'pj.aa', 'z');
  const want = ['Balance no longer due', 'Now held: about ISS-VERIFY'];
  assert.deepEqual(since(D, a.plan.n.P, now), want);
  for (const [l, s] of [[a, b], [b, a]]) for (const m of [{line: false}, {fresh: ['plan'], base: b}, {base: null}])
    assert.deepEqual(since(D, join(l, s, m).plan.n.P, now), want);
  // A shorter name of the same person hid the payment and the way to Ready.
  for (const [x, y] of [['pj.aa', 'p.aa'], ['p.aa', 'pj.aa']]) {
    const l = {plan: copy({P: state('pay', x, 'd')})}, s = {plan: copy({P: state('ready', y, 'z')})};
    for (const [one, two] of [[l, s], [s, l]]) assert.deepEqual(since(D, join(one, two, {line: false}).plan.n.P, state('ready', 'pj.aa', 'z')), ['Now ready', 'Balance no longer due']);
  }
});

test('whatever changes in two steps, nothing that either computer would show is lost', () => {
  const all = [];
  for (const ask of Object.keys(ASKS)) for (const staff of ['pj.aa', 'p.aa', 's.bb', 'pj.aa,s.bb', '-', '?', '?,s.bb']) for (const money of ['', 'd', 'z']) all.push(state(ask, staff, money, money ? 3 : 1));
  all.push('?', undefined);
  let n = 0, kept = 0;
  for (let i = 0; i < all.length; i++) for (let j = 0; j < all.length; j += 1 + (i + j) % 5) {
    const l = {plan: copy(all[i] ? {P: all[i]} : {})}, s = {plan: copy(all[j] ? {P: all[j]} : {}, {seen: LATE})};
    const one = join(l, s, {line: false}).plan.n.P, two = join(s, l, {line: false}).plan.n.P;
    assert.equal(one, two, 'the order does not matter');
    for (let k = (i * 7 + j) % 11; k < all.length; k += 11) {
      const shown = since(D, one, all[k]);
      for (const was of [all[i], all[j]]) for (const c of since(D, was, all[k])) { n++; assert.ok(says(shown, c), [all[i], all[j], all[k], c].join('  ')); }
      kept++;
    }
  }
  assert.ok(n > 50000 && kept > 20000, [n, kept].join());
});

test('a change on one side only is taken: a mark, one taken back, and one that was learned', () => {
  const base = {plan: copy({A: '1', B: '1', C: '1', E: '1'})};
  const here = {plan: copy({A: '2', B: '1', D: '1', E: '1'}, {at: '2099-01-05T12:00:00.000Z'})};        // A marked, C gone, D new
  const there = {plan: copy({A: '1', B: '2', C: '1'}, {seen: '2099-01-05T11:00:00.000Z'})};             // B marked, E gone
  const got = join(here, there, {base}).plan;
  assert.deepEqual(got.n, {A: '2', B: '2', D: '1'});
  assert.deepEqual([got.at, got.seen], ['2099-01-05T12:00:00.000Z', '2099-01-05T11:00:00.000Z']);
  assert.deepEqual(join(base, there, {base}).plan, plain(there.plan));
  assert.deepEqual(join(here, base, {base}).plan, plain(here.plan));
  assert.equal(join({plan: copy({A: '9'})}, there, {dirty: false}).plan.n.A, '1', 'nothing was changed here');
  // Several reports: as new as both in each of them, or an older window would compare.
  assert.equal(join({plan: copy({A: '1'}, {at: T + ',' + LATE})}, {plan: copy({A: '2'}, {at: LATE + ',' + T})}, {}).plan.at, LATE + ',' + LATE);
  // Changed on both: both count. Said by both alike: that one.
  assert.equal(join({plan: copy({A: '2'})}, {plan: copy({A: '3'})}, {base}).plan.n.A, '2|3');
  assert.equal(join({plan: copy({A: '2'})}, {plan: copy({A: '2', B: '1'})}, {base}).plan.n.A, '2');
  // Marked here, while a computer that joined added where it began: the mark counts, and so does that.
  assert.equal(join({plan: copy({A: '2'})}, {plan: copy({A: '1|2'})}, {base}).plan.n.A, '2');
  assert.equal(join({plan: copy({A: '1|3'})}, {plan: copy({A: '2'})}, {base}).plan.n.A, '2|3');
  // Each let go what the other kept: both stay.
  assert.equal(join({plan: copy({A: '1'})}, {plan: copy({A: '2'})}, {base: {plan: copy({A: '1|2'})}}).plan.n.A, '1|2');
  // Not listed on one of them, and not known on one of them.
  assert.equal(join({plan: copy({})}, {plan: copy({A: '3'})}, {line: false}).plan.n.A, '|3');
  for (const [x, y] of [['?', '3'], ['3', '?']]) assert.equal(join({plan: copy({A: x})}, {plan: copy({A: y})}, {line: false}).plan.n.A, '3');
  // Counted from now on one of them (another source): that one, whole.
  assert.deepEqual(join({plan: copy({A: '5'}, {via: 'w'})}, base, {base}).plan.n, {A: '5'});
});

test('never more than six states; beyond that the record always shows', () => {
  let n = '1';
  for (let i = 2; i < 12; i++) n = D.visitAny(D.visitStates(n).concat(String(i)));
  assert.equal(D.visitStates(n).length, 6);
  assert.equal(D.visitStates(n)[0], '');
  assert.equal(D.visitAny(['', '']), undefined);
  assert.equal(D.visitAny(['?', '?']), '?');
  assert.equal(D.visitAny(['', '?']), '|?', 'it was listed on one of them, so that it left is news');
});

test('a damaged note counts as none, and a record of another form stays on this computer', () => {
  D.VISIT.saved = false;
  for (const [rec, id] of [[{id: 'f', rev: 'r', fresh: [], dirty: false}, 'f'], [{id: 'f', rev: 'r'}, ''], [{id: 3, rev: 'r', fresh: []}, ''], ['x', ''], [null, '']]) {
    D.SHARE.rec = rec;
    assert.equal(D.visitSharedNote().id, id);
  }
  const rules = D.visitRulesOf(D.reviewTypeDef('plan'), D.visitSources(D.reviewTypeDef('plan'))), good = state('ready', 'pj.aa', 'z');
  const ack = {plan: copy({'BLDRES-2099-00001': good, 'Owner said call 555-0100': good, 'BLDRES-2099-00002': 'Owner said 12 Example Street'}, {rules})};
  const step = D.visitRound({id: '', rev: '', lists: []}, ack, {id: '', rev: '', fresh: [], dirty: false}, {rev: '', base: null}, new Date(T));
  assert.deepEqual(plain(step.ack.plan.n), plain(ack.plan.n));
  assert.deepEqual(Object.keys(step.send.lists[0].n), ['BLDRES-2099-00001']);
  // Sent once, not again and again.
  assert.equal(D.visitRound({id: 'f', rev: 'r', lists: plain(step.send.lists)}, step.ack, {id: 'f', rev: 'r', fresh: [], dirty: false}, {rev: 'r', base: step.there}, new Date(T)).send, null);
});

test('lists read by other rules stay in the file, the latest version of each', () => {
  const now = new Date('2099-01-06T10:00:00.000Z'), view = D.reviewTypeDef('plan'), rules = D.visitRulesOf(view, D.visitSources(view));
  const one = (r, by, seen, n) => ({view: 'plan', at: seen, via: 'v', rules: r, by, seen, n});
  const mine = one(rules, 1, T, {A: '1'}), newer = one('4.new', 2, '2099-01-04T10:00:00.000Z', {A: '0'});
  const got = D.visitFromShared([one('2.older', 1, '2099-01-05T10:00:00.000Z', {}), newer, mine, one('1.x', 9, '2098-01-01T00:00:00.000Z', {}), null], now);
  assert.deepEqual(plain(got.ack.plan.n), {A: '1'});
  assert.deepEqual(plain(got.other), [newer]);
  assert.deepEqual(plain(D.visitToShared(got.ack, got.other)), plain([mine, newer]));
  assert.deepEqual(plain(D.visitFromShared({not: 'a list'}, now)), {ack: {}, other: []});
  // Kept here by a newer version: not sent, not replaced, still new to the file.
  const step = D.visitRound({id: 'f', rev: 'r', lists: [mine]}, {plan: copy({A: '2'}, {rules: 'newer', by: 2})}, {id: 'f', rev: 'r', fresh: ['plan'], dirty: false}, {rev: '', base: null}, now);
  assert.deepEqual([plain(step.ack.plan.n), step.send, plain(step.rec.fresh)], [{A: '2'}, null, ['plan']]);
});

test('V794-06: a page of an older version never clears what a newer one keeps', () => {
  const kept = {ack: {plan: copy({A: '1'}, {rules: 'new', by: 3})}, prev: {}, cur: {plan: copy({A: '1'}, {rules: 'new', by: 3})}};
  const load = (rules, by) => ({plan: {at: LATE, via: 'v', rules, by, n: {A: '2'}}});
  const old = D.visitTake(kept, load('old', 2), new Date(LATE));
  assert.deepEqual([plain(old.data.ack), old.moved, plain(old.again)], [plain(kept.ack), false, []]);
  assert.match(D.visitApart(kept.ack.plan, load('old', 2).plan), /newer version of the dashboard/);
  assert.deepEqual(plain(D.visitRestarts(old.data, load('old', 2))), ['plan'], 'only when the person says so');
  // After an update, and back on the newer version: its own list is still there.
  assert.deepEqual(plain(D.visitTake(kept, load('newest', 4), new Date(LATE)).again), ['plan']);
  assert.equal(D.visitTake(old.data, load('new', 3), new Date(LATE)).data.ack.plan.n.A, '1');
  // Nor does the Undo of a window from before the update write into it.
  const page = require('./harness').load({localStorage: store()}), now = new Date(LATE);
  page.visitWrite(kept); page.VISIT.undo = {plan: {rules: 'old', seen: [T, T], n: {A: ['0', '1']}}}; page.visitUndo(now);
  assert.equal(page.visitRead(now).ack.plan.n.A, '1');
  assert.match(page.VISIT.notes.refused, /started again since/);
});

test('V794-01: a computer whose clock is days ahead keeps its check, and changes that of no other', () => {
  const V = D.reviewTypeDef('plan'), rules = D.visitRulesOf(V, D.visitSources(V)), now = new Date(T), fast = new Date(Date.parse(T) + 2 * 864e5).toISOString();
  const was = state('pay', 'pj.aa', 'd'), is = state('ready', 'pj.aa', 'z'), file = {id: 'f', rev: '1', lists: [Object.assign({view: 'plan'}, copy({'BLD-2099-001': was}, {rules, at: fast, seen: fast}))]};
  const got = D.visitRound(file, {plan: copy({'BLD-2099-001': is}, {rules})}, {id: '', rev: '', fresh: [], dirty: false, sent: ''}, {rev: '', base: null}, now).ack.plan;
  assert.deepEqual(plain(D.visitStates(got.n['BLD-2099-001'])).sort(), [was, is].sort());
  assert.equal(got.at, T, 'and it can be compared here');
  assert.equal(D.visitClean({v: 2, ack: {plan: copy({A: was}, {at: fast, seen: fast})}, prev: {}, cur: {}}, now).ack.plan.seen, T);
});

test('V794-01: two copies that are too long together stay as they are, on both sides', () => {
  const V = D.reviewTypeDef('plan'), rules = D.visitRulesOf(V, D.visitSources(V)), now = new Date(T);
  const some = (a, b) => { const n = {}; for (let i = a; i < b; i++) n['BLD-2099-' + String(i).padStart(5, '0')] = 'BLD-REVIEW~v~-~~d'; return copy(n, {rules}); };
  const mine = some(0, 7900), theirs = some(200, 8100), file = {id: 'f', rev: '1', lists: [Object.assign({view: 'plan'}, theirs)]};
  let rec = {id: '', rev: '', fresh: [], dirty: false, sent: ''}, mem = {rev: '', base: null};
  for (let i = 0; i < 3; i++) {
    const step = D.visitRound(file, {plan: mine}, rec, mem, now);
    assert.equal(step.send, null, 'round ' + i);
    assert.deepEqual(plain(step.ack.plan.n), mine.n);
    assert.equal(Object.keys(D.visitClean({v: 2, ack: step.ack, prev: {}, cur: {}}, now).ack.plan.n).length, 7900, 'and it is still there at the next start');
    rec = step.rec; mem = {rev: '1', base: step.base};
  }
  assert.equal(Object.keys(D.visitRound(file, {plan: some(0, 7000)}, rec, mem, now).ack.plan.n).length, 7000);
  assert.equal(Object.keys(D.visitRound(file, {plan: some(300, 8000)}, rec, mem, now).ack.plan.n).length, 7900, 'together again as soon as it fits');
});

test('a save whose answer never came is not taken for another computer, and a mark joined since can be taken back', () => {
  const P = 'BLD-2099-001', V = D.reviewTypeDef('plan'), rules = D.visitRulesOf(V, D.visitSources(V)), now = new Date(T);
  const was = state('pay', 'pj.aa', 'd'), left = state('ready', 'pj.aa', 'z'), list = s => ({plan: copy({[P]: s}, {rules})}), file = (rev, s) => ({id: 'f', rev, lists: [Object.assign({view: 'plan'}, list(s).plan)]});
  // Marked and sent; the file took it, and nobody heard. Then the mark was taken back.
  const sent = D.visitRound(file('1', was), list(left), {id: 'f', rev: '1', fresh: [], dirty: true, sent: ''}, {rev: '1', base: null}, now);
  assert.ok(sent.send && sent.rec.sent && sent.rec.sent !== '?');
  const back = D.visitRound(file('2', left), list(was), Object.assign({}, sent.rec, {dirty: true}), {rev: '1', base: sent.base}, now);
  assert.deepEqual(plain(D.visitStates(back.ack.plan.n[P])).sort(), [was, left].sort(), 'shows again');
  // Heard as refused: what is there is another computer's, and that mark counts.
  assert.equal(D.visitRound(file('2', left), list(was), Object.assign({}, sent.rec, {dirty: true, sent: ''}), {rev: '1', base: sent.base}, now).ack.plan.n[P], left);
  // Still on its way, and sent again: which of them arrives is not known.
  assert.equal(D.visitRound(file('1', was), list(left), sent.rec, {rev: '1', base: null}, now).rec.sent, '?');
  // Undo, after a join with another computer that had never seen it: shows again.
  const page = load({localStorage: store()});
  const undo = kept => { page.visitWrite({v: 2, ack: list(kept), prev: {}, cur: {}}); page.VISIT.undo = {plan: {rules, seen: [T, T], n: {[P]: [was, left]}}}; page.visitUndo(now); return page.visitRead(now).ack.plan.n[P]; };
  assert.equal(undo(left), was);
  assert.equal(undo('|' + left), D.visitAny(['', left, was]));
  assert.equal(undo(state('hold', 'pj.aa', 'z')), state('hold', 'pj.aa', 'z'), 'marked further in another window: stays');
  assert.match(page.VISIT.notes.refused, /marked again in another window/);
});

// Three computers with two windows each, at random, through the page's own
// functions: work moves on in several parts at once, reports do not say who has
// it, pages load, are drawn, mark what was drawn (perhaps long ago), take marks
// back; the folder is away, an answer is lost, a browser is cleared, the file is
// deleted, a computer is updated while an old window stays open. Clocks differ
// by up to five minutes.
//
// The judge keeps its own books. For each computer: the check it would have
// with nobody marking and nothing shared (`own`). A mark is good for it when
// everything changed since then was on that screen, or marked before. At the
// end each computer must show everything that changed since every `own`, but
// for what a good mark covers.
const POOL = [0, 1, 2].map(() => { const local = store(), page = inject => load({localStorage: local}, inject);
  return {local, pages: [0, 1].map(() => [page(), page('VISIT_RULES = 999; VISIT_ORDER = 1000;')])}; });
function history(seed) {
  let x = seed * 7919, clock = Date.parse(T), file = null, made = 0;
  const said = [], flying = [], same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
  const rnd = n => (x = (x * 48271) % 2147483647) % n, pick = a => a[rnd(a.length)], tick = () => { clock += 1000 + rnd(60) * 60000; };
  const RECORDS = ['BLD-2099-001', 'BLD-2099-002'], updates = seed % 3 === 0, real = {}, full = {}, doubt = {}, asks = Object.keys(ASKS).filter(a => a !== 'old');
  RECORDS.forEach(r => { real[r] = {ask: 'pay', staff: 'pj.aa', money: 'd', done: 1}; doubt[r] = Math.max(0, rnd(9) - 4); });
  const word = r => real[r].out ? undefined : doubt[r] === 2 ? '?' : doubt[r] === 4 ? state('old', '') : state(real[r].ask, doubt[r] === 1 ? '?' : real[r].staff, doubt[r] === 3 ? '' : real[r].money, real[r].done);
  const work = r => { const w = real[r] = Object.assign({}, real[r]), what = rnd(6);
    if (what === 0) w.ask = pick(asks); else if (what === 1) w.staff = pick(['pj.aa', 'p.aa', 's.bb', 'k.cc', 'pj.aa,s.bb', '-']); else if (what === 2) w.money = w.money === 'd' ? 'z' : 'd';
    else if (what === 3) w.done = (w.done + 1) % 6; else if (what === 4) { w.ask = 'ready'; w.money = 'z'; } else w.out = !w.out; };
  const pcs = POOL.map((p, i) => ({local: p.local, skew: i * 150000, v: updates ? 0 : 1, own: {}, good: {}, win: p.pages.map(w => ({page: w, D: w[updates ? 0 : 1], now: null, drawn: null, undo: null}))}));
  const close = w => { flying.forEach(s => { if (s.w === w) s.lost = true; }); w.page.forEach(D => { Object.assign(D.VISIT, {raw: null, data: null, saved: true, undo: null, taken: null, notes: {}}); Object.assign(D.SHARE, {rec: null, rev: '', base: null}); }); w.now = w.drawn = w.undo = null; };
  const wipe = c => { c.life = (c.life || 0) + 1; c.local.clear(); c.win.forEach(close); c.own = {}; c.good = {}; c.back = {}; c.first = {};
    // A mark that was shared, and an Undo that never left the cleared browser: the mark counts.
    (c.undone || []).forEach(u => { (u.p.good[u.r] = u.p.good[u.r] || []).push(u.m); }); c.undone = []; };
  pcs.forEach(wipe);
  const newest = w => w.D === w.page[1], at = c => new Date(clock + c.skew);
  const draw = (c, w) => { w.drawn = w.D.visitRead(at(c)).ack; };
  const loadPage = (c, w) => {
    tick();
    const V = D => D.reviewTypeDef('plan'), n = {};
    RECORDS.forEach(r => { const s = word(r); if (s !== undefined) n[r] = s; });
    w.now = {plan: {at: at(c).toISOString(), via: 'v', rules: w.D.visitRulesOf(V(w.D), w.D.visitSources(V(w.D))), by: w.D.VISIT_ORDER, n}};
    const step = w.D.visitTake(w.D.visitRead(at(c)), w.now, at(c));
    if (step.moved) { w.D.visitSharedChanged(step.made, step.learned); w.D.visitWrite(step.data); w.undo = null; w.D.VISIT.undo = null; }
    w.D.VISIT.taken = {now: w.now};
    // A new version starts its lists again, and says so: its check counts.
    // One that joined the file before its first load never had a check of its own.
    if (newest(w) && (c.own.plan || step.made.includes('plan'))) { const start = !c.own.plan; if (start) { c.good = {}; c.back = {}; } c.own = plain(w.D.visitTake({ack: c.own, prev: {}, cur: {}}, w.now, at(c)).data.ack); if (start) { c.first = Object.assign({}, c.own.plan.n); } }
    draw(c, w);
  };
  const covered = (marks, change, now) => marks.some(m => !says(since(D, m.state, now), change));
  // Not known then on this computer, and counted from when it was: another
  // computer that knew it earlier, or a mark made before, is right.
  const later = (first, t) => first === '?' || /^(Assigned to|No longer assigned)/.test(t) && first.includes('?') || /^Balance/.test(t) && first !== '' && !/~[dz]$/.test(first);
  // The marks that count for a computer, in whatever order they were made.
  const marksFor = (p, r, own, first) => { let good = [], more = true;
    while (more) { more = false; for (const m of p.good[r] || []) if (!good.includes(m) && since(D, own, m.now).every(t => later(first, t) || says(m.shown, t) || covered(good, t, m.now))) { good.push(m); more = true; } }
    return good; };
  const mark = (c, w, all) => {
    if (!w.now || !w.drawn || !w.drawn.plan) return;
    const before = plain(w.D.visitRead(at(c)).ack), ids = all ? RECORDS : [pick(RECORDS)], shown = {};
    ids.forEach(r => { shown[r] = since(D, w.drawn.plan.n[r], w.now.plan.n[r]); });
    tick();
    const last = w.D.VISIT.undo;
    w.D.visitMark(all ? [] : ids.map(id => ({id, change: {views: ['plan']}})), all, at(c), w.drawn);
    const after = plain(w.D.visitRead(at(c)).ack);
    if (newest(w) && w.D.VISIT.undo !== last) { const id = 'm' + clock; w.undo = id; w.took = {n: {}};
      ids.forEach(r => { const s = w.now.plan.n[r];
        if (before.plan.n[r] === after.plan.n[r]) return;
        w.took.n[r] = [before.plan.n[r], after.plan.n[r]];
        said.push({id, r, now: s, shown: shown[r]});
        pcs.forEach(p => { if (!p.own.plan) return; const old = p.good[r] = p.good[r] || [];
          old.push({id, now: s, state: after.plan.n[r], shown: shown[r]}); }); }); }
    draw(c, w);
  };
  // Undo goes back to before the mark, for a computer whose own check began at
  // that state too; not where another window has marked further since (it says so).
  const undo = (c, w) => {
    tick();
    const before = w.D.VISIT.undo && w.undo ? plain(w.D.visitRead(at(c)).ack).plan : null;
    w.D.visitUndo(at(c));
    if (before) said.splice(0, said.length, ...said.filter(m => m.id !== w.undo));
    if (before) for (const r in w.took.n) {
      const [was, left] = w.took.n[r];
      const still = D.visitStates(before.n[r]);
      if (plain(w.D.visitRead(at(c)).ack).plan.n[r] === before.n[r] && !D.visitStates(was).every(s => s === '?' || still.includes(s))) { assert.ok(w.D.VISIT.notes.refused || full[r], 'refused, and not said'); continue; }
      pcs.forEach(p => {
        (p.good[r] || []).filter(m => m.id === w.undo).forEach(m => c.undone.push({p, r, m}));
        if (p.good[r]) p.good[r] = p.good[r].filter(m => m.id !== w.undo);
        if (!p.own.plan || p.own.plan.n[r] !== left) return;
        (p.back[r] = p.back[r] || []).push(was);
      });
    }
    w.undo = null;
  };
  const sync = (c, w, lose) => {
    tick();
    const a = file ? plain(file) : {rev: '', id: '', lists: []}, S = w.D.SHARE, data = w.D.visitRead(at(c));
    const step = w.D.visitRound(a, data.ack, w.D.visitSharedNote(), {rev: S.rev, base: S.base}, at(c));
    w.D.visitWrite(Object.assign({}, data, {ack: step.ack}));
    w.D.visitSharedKeep(step.rec); S.rev = a.rev; S.base = step.base;
    RECORDS.forEach(r => { if (step.ack.plan && D.visitStates(step.ack.plan.n[r]).length === 6) full[r] = true; });
    if (rnd(2)) draw(c, w);
    if (!step.send || lose === 1) return;
    flying.push({undone: c.undone.slice(), c, w, step, base: a.rev, id: a.id, lost: lose === 2, D: w.D, life: c.life});
    if (lose !== 3) arrive(flying.length - 1);
  };
  // A save reaches the server, now or much later, and is answered or not.
  const arrive = i => {
    const s = flying.splice(i, 1)[0], V = s.D, open = !s.lost && s.life === s.c.life && s.w.D === V;
    if ((file ? file.rev : '') !== s.base) { if (open) V.visitSharedRefused(s.step.rec); return; }
    file = {rev: 'r' + ++made, id: s.id || 'f' + made, lists: plain(s.step.send.lists)};
    s.c.undone = s.c.undone.filter(u => !s.undone.includes(u));
    const rec = V.visitSharedNote();
    if (!open || rec.rev !== s.base || rec.id !== s.id) return;
    const ack = V.visitRead(at(s.c)).ack;
    V.visitSharedKeep({id: file.id, rev: file.rev, fresh: rec.fresh, sent: '', dirty: !same(ack, s.step.ack)});
    V.SHARE.rev = file.rev; V.SHARE.base = s.step.there;
  };
  loadPage(pcs[0], pcs[0].win[0]);
  for (let i = 0; i < 45; i++) {
    const c = pick(pcs), w = pick(c.win), what = rnd(30);
    if (what > 27) { if (flying.length) arrive(rnd(flying.length)); }
    else if (what < 6) { tick(); work(pick(RECORDS)); }
    else if (what < 11) loadPage(c, w);
    else if (what < 14) mark(c, w, !rnd(2));
    else if (what < 15) undo(c, w);
    else if (what < 20) sync(c, w, rnd(6));
    else if (what < 22) draw(c, w);
    else if (what < 23) { close(w); w.D = w.page[c.v]; }
    else if (what < 24) { if (c !== pcs[0]) { wipe(c); c.win.forEach(o => { o.D = o.page[c.v]; }); } }
    else if (what < 25) { if (!rnd(3)) file = null; }
    else if (what < 26) c.v = 1;
    else doubt[pick(RECORDS)] = Math.max(0, rnd(9) - 4);
  }
  while (flying.length) arrive(0);
  RECORDS.forEach(r => { doubt[r] = 0; });
  for (const c of pcs) for (const w of c.win) if (!newest(w)) { close(w); w.D = w.page[1]; }
  for (let i = 0; i < 4; i++) for (const c of pcs) { const w = c.win[i % 2]; loadPage(c, w); sync(c, w); }
  const out = {must: 0, covered: 0, shown: 0, sends: made};
  for (const c of pcs) for (const r of RECORDS) {
    const now = word(r), shows = since(D, plain(c.win[1].D.visitRead(at(c)).ack).plan.n[r], now);
    out.shown += shows.length;
    for (const p of pcs) if (p.own.plan) {
      // What of this check is neither shown nor marked, and how much was marked.
      const lost = (own, first) => { let bad = '', marked = 0; const good = marksFor(p, r, own, first);
        for (const t of since(D, own, now)) {
          if (later(first, t) || says(shows, t)) continue;
          // Too many states to keep: the record says New, whatever else it says.
          if (full[r] && shows[0] === 'New in Building Code') out.full = 1;
          else if (covered(good, t, now)) marked++;
          // Seen and marked, and not there any more since: between, it was taken
          // back and made again. That it did so twice cannot be known (the plan says so).
          else if (said.some(m => m.r === r && says(m.shown, t) && !says(since(D, m.now, now), t))) out.twice = 1;
          else bad = t;
        }
        return {bad, marked}; };
      const all = [lost(p.own.plan.n[r], p.first[r] || '')].concat((p.back[r] || []).map(was => lost(was, was || ''))), fine = all.filter(l => !l.bad)[0];
      assert.ok(fine, 'seed ' + seed + ': "' + all[0].bad + '" of ' + r + ' is not shown on computer ' + pcs.indexOf(c) + ', and nobody marked it');
      out.must += since(D, p.own.plan.n[r], now).length; out.covered += fine.marked;
    }
  }
  assert.deepEqual(plain(pcs[1].win[1].D.visitRead(at(pcs[1])).ack.plan.n), plain(pcs[0].win[1].D.visitRead(at(pcs[0])).ack.plan.n), 'seed ' + seed + ': the computers agree');
  return out;
}
test('whatever three computers do, no change is hidden that was not marked', () => {
  const sum = {must: 0, covered: 0, shown: 0, full: 0, twice: 0};
  const from = Number(process.env.LAST_CHECK_FROM || 1), count = Number(process.env.LAST_CHECK_RUNS || 800);
  for (let seed = from; seed < from + count; seed++) { const out = history(seed); for (const k in sum) sum[k] += out[k] || 0; }
  assert.ok(sum.must > count && sum.covered > count / 4 && sum.shown > count && sum.full <= count / 100 && sum.twice <= count / 100, JSON.stringify(sum));
});
