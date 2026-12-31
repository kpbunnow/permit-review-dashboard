// 7.94 (D-136): one person's last check, joined from two computers. A record
// may show once more; none may be hidden that nobody marked.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
const plain = x => JSON.parse(JSON.stringify(x));
const D = load();
const copy = (n, more) => Object.assign({at: '2099-01-05T10:00:00.000Z', via: 'v', rules: 'r', seen: '2099-01-05T10:00:00.000Z', n}, more);
const join = (b, l, s) => plain(D.visitJoin(b, l, s));

test('marks of two computers are joined, record by record', () => {
  const base = {plan: copy({A: '1', B: '1', C: '1', E: '1'})};
  const here = {plan: copy({A: '2', B: '1', D: '1', E: '1'}, {at: '2099-01-05T12:00:00.000Z'})};        // A marked, C gone, D new
  const there = {plan: copy({A: '1', B: '2', C: '1'}, {seen: '2099-01-05T11:00:00.000Z'})};             // B marked, E gone
  const got = join(base, here, there).plan;
  assert.deepEqual(got.n, {A: '2', B: '2', D: '1'});
  assert.deepEqual([got.at, got.seen], ['2099-01-05T12:00:00.000Z', '2099-01-05T11:00:00.000Z']);
  assert.deepEqual(join(base, base, there).plan, plain(there.plan));
  assert.deepEqual(join(base, here, base).plan, plain(here.plan));
});

test('where it is not known what was marked here, the file decides', () => {
  const here = {plan: copy({A: '9'}), zon: copy({Z: '1'})}, there = {plan: copy({A: '1'}), co: copy({Q: '1'})};
  assert.deepEqual(join(null, here, there), plain({plan: there.plan, zon: here.zon, co: there.co}));
  assert.deepEqual(join({}, here, there).plan, plain(there.plan));
  // Both marked one record in other ways, or one counted the list from now.
  assert.equal(join({plan: copy({A: '0'})}, here, there).plan.n.A, '1');
  assert.deepEqual(join({plan: copy({A: '0'})}, {plan: copy({A: '9', B: '9'}, {via: 'w'})}, there).plan, plain(there.plan));
});

test('every way two computers can move three records: only a marked state hides one', () => {
  const states = [undefined, '1', '2'], row = v => { const n = {}; if (v !== undefined) n.A = v; return n; };
  for (const b of states) for (const l of states) for (const s of states) {
    const got = join({plan: copy(row(b))}, {plan: copy(row(l), {seen: 'x'})}, {plan: copy(row(s), {seen: 'y'})}).plan.n.A;
    assert.equal(got, s === b ? l : s, [b, l, s].join());
  }
});

test('lists read by other rules stay in the file and are never compared', () => {
  const now = new Date('2099-01-06T10:00:00.000Z'), view = D.reviewTypeDef('plan');
  const rules = D.visitRulesOf(view, D.visitSources(view));
  const one = (r, seen, n) => ({view: 'plan', at: seen, via: 'v', rules: r, seen, n});
  const mine = one(rules, '2099-01-05T10:00:00.000Z', {A: '1'}), old = one('1.old', '2099-01-04T10:00:00.000Z', {A: '0'});
  const got = D.visitFromShared([one('1.older', '2099-01-03T10:00:00.000Z', {}), old, mine, one('1.x', '2098-01-01T00:00:00.000Z', {}), null], now);
  assert.deepEqual(plain(got.ack.plan.n), {A: '1'});
  assert.deepEqual(plain(got.other), [old]);
  assert.deepEqual(plain(D.visitToShared(got.ack, got.other)), plain([mine, old]));
  assert.deepEqual(plain(D.visitFromShared({not: 'a list'}, now)), {ack: {}, other: []});
});
