"use strict";
// What changed since the last check, and the daily briefing (PI6, PI10;
// src/js/85-action-changes.js). Each test loads the same synthetic reports
// twice with one difference, as two visits. A load that failed, or came from
// another source, may never make a change or move what is kept.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const fixture = n => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');
const FILES = {main: 'review_cases_main.xml', tasks: 'review_cases_tasks.xml', historic: 'review_cases_historic.xml', issuance: 'issuance_cases_answer.xml'};   // the intake cases reuse these record numbers with other Accela keys
const TODAY = new Date(2099, 2, 18, 9, 0, 0), START = Date.now() - 3600e3;
const live = {ok: true, loading: false, requested: true, source: 'server', freshness: 'live', via: 'database'};
const plain = v => JSON.parse(JSON.stringify(v));

// One load of the dashboard. edit: {source: fn(xml)}; meta: {source: {...}}.
let minute = 0;
function visit(edit, meta, inject) {
  edit = edit || {}; meta = meta || {};
  const D = load(Object.assign({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}}, meta.store && {localStorage: meta.store}), inject);
  const at = new Date(START + (++minute) * 1000), x = id => (edit[id] || (s => s))(fixture(FILES[id]));
  D.STATE.today = new Date(TODAY); D.STATE.onlineBlocked = false; D.STATE.reports = {};
  for (const id of Object.keys(FILES)) D.STATE.reports[id] = Object.assign({at}, live, meta[id]);
  const m = new Map();
  D.mergeMainSnapshot(m, D.parseReportXml(x('main')));
  D.mergeHistoricRows(m, D.parseHistoricXml(x('historic')));
  D.mergeIssuanceRows(m, D.parseIssuanceXml(x('issuance')));
  D.mergeTaskRows(m, D.parseTasksXml(x('tasks')));
  const list = [...m.values()], sel = new Map();
  D.STATE.byId = m; D.STATE.permits = list;
  D.STATE.tasks = new Map(list.map(p => [p.record_id, Object.fromEntries(Object.keys(D.REVIEW_TRACKS).map(t => [t, D.reviewTasks(p, t)]))]));
  D.STATE.taskCacheDay = D.STATE.today.getTime();
  for (const v of D.REVIEW_TYPES) if (v.selector) sel.set(v.selector, new Set(D.selectRecords(v.selector, list, D.STATE.today)));
  D.STATE.viewSelections = sel; D.STATE.viewSelectionUniverse = new Set(list); D.STATE.viewMembership = D.viewMembershipIndex(sel);
  const ctx = D.intelContext(new Date(), D.STATE.reports), records = D.snapshotFindings(list, ctx);
  return {D, at, records, now: D.visitNow(records, ctx)};
}
// Two visits: what the first keeps, and what the second finds against it.
function between(edit, meta, inject) {
  const a = visit(null, null, inject), kept = plain(a.D.visitTake(a.D.visitEmpty(), a.now, a.at).data);
  const b = visit(edit, meta, inject), out = b.D.visitChanges(b.records, b.now, b.D.visitClean(kept, new Date()).ack, b.D.visitListed);
  return Object.assign(b, {kept, out, said: Object.fromEntries(out.rows.map(r => [r.id, r.changes.map(c => c.text).join('. ')]))});
}
// The attributes of one record's row, changed.
const row = (id, change) => xml => {
  let n = 0;
  const out = xml.replace(/<Details [^>]*>/g, r => r.includes('="' + id + '"') ? (n++, change(r)) : r);
  assert.ok(n, id + ' is in the fixture');
  return out;
};
const set = (name, value) => r => r.replace(new RegExp(' ' + name + '="[^"]*"'), ' ' + name + '="' + value + '"');
const drop = () => '';

test('PI6: the first use counts from now, and the same load again changes nothing', () => {
  const s = between();
  assert.deepEqual(s.said, {});
  assert.ok(s.out.compared >= 5, 'lists compared: ' + s.out.compared);
  const none = s.D.visitChanges(s.records, s.now, {}, s.D.visitListed);
  assert.equal(none.rows.length, 0, 'no copy yet is no change');
});

test('PI6: one change gives one finding, in its own words', () => {
  const one = (edit, id, text, kind) => {
    const s = between(edit);
    assert.deepEqual(Object.keys(s.said), [id]);
    assert.match(s.said[id], text);
    assert.equal(s.out.rows[0].kind, kind);
  };
  one({issuance: row('BLDRES-2099-00002', set('Balance', '0'))}, 'BLDRES-2099-00002', /^Now ready\. Balance no longer due$/, 'ready');
  one({issuance: row('BLDRES-2099-00001', set('Holds', '1'))}, 'BLDRES-2099-00001', /^Now held: 1 hold or lock applied$/, 'held');
  one({issuance: row('BLDRES-2099-00220', set('ProfCount', '1'))}, 'BLDRES-2099-00220', /^Now ready$/, 'ready');
  one({issuance: row('BLDRES-2099-00226', set('Balance', '0'))}, 'BLDRES-2099-00226', /^Balance no longer due$/, 'paid');
  one({issuance: row('BLDNRH-2099-00140', r => set('Holds', '1')(set('BuildingCount', '0')(set('BuildingNotIssued', '')(r))))}, 'BLDNRH-2099-00140', /^Now held: 1 hold or lock applied$/, 'held');
  one({main: row('BLDNRC-2099-00002', set('PlanReview_STATUS', 'Approved'))}, 'BLDNRC-2099-00002', /Building Code review approved/, 'approved');
  one({issuance: row('ZONSGN-2099-00181', set('Balance', '0'))}, 'ZONSGN-2099-00181', /^Now ready\. Balance no longer due$/, 'ready');   // its review was over before
  one({issuance: row('BLDRES-2099-00001', drop)}, 'BLDRES-2099-00001', /^No longer in /, 'gone');
});

test('PI6: a payment is never read from a missing balance', () => {
  const s = between({issuance: row('BLDRES-2099-00002', set('Balance', ''))});
  assert.equal(s.out.rows.length, 1);
  assert.match(s.said['BLDRES-2099-00002'], /^Now held: Balance not reported/);
  assert.doesNotMatch(s.said['BLDRES-2099-00002'], /ready|no longer due|move again/i);
});

test('PI6: a load that failed, is old, or came another way changes nothing and moves nothing', () => {
  const edit = {issuance: x => x.replace(/ Balance="[^"]*"/g, ' Balance="0"')};
  for (const [why, meta] of [['failed', {ok: false, stale: true}], ['downloaded', {source: 'file', via: ''}], ['old', {at: new Date(Date.now() - 9 * 3600e3)}], ['never came', {at: null, ok: false}], ['report server', {via: 'report server'}]]) {
    const s = between(edit, {issuance: meta});
    assert.deepEqual(s.said, {}, why);
    assert.ok(s.out.apart.some(a => a.view.id === 'issue'), why + ': said not to be compared');
    const step = s.D.visitTake(s.D.visitClean(s.kept, new Date()), s.now, new Date());
    assert.deepEqual(plain(step.data.ack), s.kept.ack, why + ': the last check stays');
    assert.deepEqual(plain(step.data.cur.issue), s.kept.cur.issue, why + ': the last good load stays');
  }
  assert.ok(Object.keys(between(edit).said).length > 3, 'the same answer, current, is compared');
});

test('PI6: an answer that lost most of its rows is not read as finished work', () => {
  let n = 0;
  const s = between({issuance: x => x.replace(/<Details [^>]*>/g, r => n++ % 5 ? '' : r)});
  assert.equal(s.out.rows.filter(r => r.kind === 'gone' && r.view.id === 'issue').length, 0);
  assert.match(s.out.apart.filter(a => a.view.id === 'issue')[0].why, /shorter/);
});

test('PI6: a refresh moves the load before, never the last check', () => {
  const a = visit(), first = a.D.visitTake(a.D.visitEmpty(), a.now, a.at).data;
  const b = visit({issuance: row('BLDRES-2099-00002', set('Balance', '0'))}), second = b.D.visitTake(plain(first), b.now, b.at).data;
  const c = visit({issuance: row('BLDRES-2099-00002', set('Balance', '0'))}), third = c.D.visitTake(plain(second), c.now, c.at).data;
  const ids = base => plain(c.D.visitChanges(c.records, c.now, plain(base), c.D.visitListed).rows.map(r => r.id));
  assert.deepEqual(ids(third.ack), ['BLDRES-2099-00002'], 'still unseen after two refreshes');
  assert.deepEqual(ids(third.prev), [], 'nothing since the load before');
  assert.deepEqual(plain(third.ack), plain(first.ack));
  assert.equal(c.D.visitTake(plain(third), c.now, new Date()).moved, false, 'drawing again moves nothing');
});

test('PI6: another spelling of one name is no assignment; another person is', () => {
  const D = load();
  const same = (a, b) => D.sameStaff(D.staffCode(a), D.staffCode(b));
  for (const [a, b] of [['Katie Mooney', 'Katherine J Mooney'], ['Bob Example', 'Robert Example'], ['Robert Example', 'Bob Example'], ['Bill Example', 'William Example'], ['Jordan', 'Jordan Example']]) assert.ok(same(a, b), a + ', ' + b);
  for (const [a, b] of [['Pat Example', 'Sam Test'], ['Pat Example', 'Sam Example'], ['Bob Example', 'Bob Test']]) assert.ok(!same(a, b), a + ', ' + b);
  const s = between({issuance: row('BLDRES-2099-00001', set('AssignedTo', 'Alex Sample'))});
  assert.deepEqual(s.said, {'BLDRES-2099-00001': 'Assigned to Alex Sample'});
});

test('PI6: what is kept holds no name, address, contact, amount, comment or description', () => {
  const s = visit(), text = JSON.stringify(s.D.visitTake(s.D.visitEmpty(), s.now, s.at).data);
  for (const p of s.D.STATE.permits) for (const v of [p.address, p.description, p.plan_comments, p.zon_comments])
    if (v && String(v).length > 5) assert.ok(!text.includes(v), p.record_id + ': ' + v);
  assert.doesNotMatch(text, /Example|Test|@|555|\$|Synthetic|clearForm/);
  assert.ok(text.length < 400000);
});

test('PI6: damaged, foreign, outdated or refused storage starts again and stays usable', () => {
  const s = visit(), D = s.D, good = plain(D.visitTake(D.visitEmpty(), s.now, s.at).data), now = new Date();
  for (const bad of [null, 7, [], {v: 99, ack: good.ack}, {v: 1, ack: [], cur: 'x', prev: null}, {v: 1, ack: {issue: {at: 1}}}, {v: 1, ack: {nothere: good.ack.issue}}])
    assert.deepEqual(plain(D.visitClean(bad, now)), plain(D.visitEmpty()));
  const old = plain(good); for (const k of Object.keys(old.ack)) old.ack[k].seen = '2020-01-01T00:00:00.000Z';
  assert.deepEqual(plain(D.visitClean(old, now).ack), {}, 'kept for a limited time');
  assert.deepEqual(plain(D.visitClean(good, now)), good);
  const full = load({localStorage: {getItem() { throw new Error('no'); }, setItem() { throw new Error('full'); }, removeItem() {}}});
  full.visitWrite(full.visitEmpty());
  assert.equal(full.VISIT.saved, false);
  assert.deepEqual(plain(full.visitRead(now)), plain(full.visitEmpty()));
});

test('PI6: work that left my name is still mine to see, and every card number is its rows', () => {
  const s = between({issuance: x => row('BLDRES-2099-00001', set('AssignedTo', 'Alex Sample'))(row('BLDRES-2099-00002', set('Balance', '0'))(x))});
  const x = o => Object.assign({scope: 'all', me: '', staff: '', view: '', priority: '', sort: 'urgency', q: '', group: 'changed', kind: ''}, o);
  const ids = o => plain(s.D.actionChangeRows(s.out, x(o), s.records).rows.map(r => r.id));
  assert.ok(ids({scope: 'mine', me: 'Pat Example'}).includes('BLDRES-2099-00001'));
  assert.ok(ids({scope: 'mine', me: 'Alex Sample'}).includes('BLDRES-2099-00001'));
  const kind = me => s.D.actionChangeRows(s.out, x({scope: 'mine', me}), s.records).rows.find(r => r.id === 'BLDRES-2099-00001').change.kind;
  assert.equal(kind('Alex Sample'), 'assigned');
  assert.equal(kind('Pat Example'), 'left', 'given to another is not newly assigned to me');
  assert.deepEqual(ids({scope: 'mine', me: ''}), []);
  assert.deepEqual(ids({q: '00002'}), ['BLDRES-2099-00002']);
  const all = s.D.actionChangeRows(s.out, x({}), s.records);
  assert.equal(all.total, all.rows.length);
  for (const k of Object.keys(all.kinds)) assert.equal(ids({kind: k}).length, all.kinds[k]);
});

// PI8: each mistake must show in what two visits say.
test('PI8: the comparison notices each of these mistakes', () => {
  const paid = {issuance: row('BLDRES-2099-00002', set('Balance', '0'))}, zero = {issuance: x => x.replace(/ Balance="[^"]*"/g, ' Balance="0"')};
  const right = inject => {
    const one = between(paid, null, inject), bad = between(zero, {issuance: {ok: false, stale: true}}, inject), way = between(zero, {issuance: {via: 'report server'}}, inject);
    const cut = between({issuance: x => x.replace(/<Details [^>]*BLDRES[^>]*>/g, '')}, null, inject), gone = between({issuance: row('BLDRES-2099-00001', drop)}, null, inject);
    const blank = between({issuance: row('BLDRES-2099-00002', set('Balance', ''))}, null, inject);
    const sign = between({issuance: row('ZONSGN-2099-00181', set('Balance', '0'))}, null, inject);
    return JSON.stringify(one.said) === '{"BLDRES-2099-00002":"Now ready. Balance no longer due"}' && !Object.keys(bad.said).length && !Object.keys(way.said).length &&
      !cut.out.rows.some(r => r.kind === 'gone' && r.view.id === 'issue') && gone.out.rows.length === 1 && gone.out.rows[0].kind === 'gone' &&
      !/no longer due/.test(blank.said['BLDRES-2099-00002']) && sign.said['ZONSGN-2099-00181'] === 'Now ready. Balance no longer due';
  };
  assert.equal(right(), true);
  for (const [name, code] of Object.entries({
    'every list compared': 'visitApart = function(b, n){ return n && n.n ? "" : "x"; };',
    'a source that is not current taken in': 'intelSourceState = function(){ return "current"; }; issuanceDataCurrent = intelSourceState; landSourceCurrent = intelSourceState;',
    'a payment not noticed': 'visitPaid = function(){ return false; };',
    'a missing balance read as paid': 'visitPaid = function(a, b){ return a.money === "d" && b.money !== "d"; };',
    'gone records forgotten': 'visitListed = function(){ return true; };',
    'at issuance read as approved': 'visitAtIssuance = function(){ return false; }; visitApproved = function(w){ return w.indexOf(visitWordCode(CAT_REV_DONE)) === 0 || w.indexOf("^") === 0 && w.indexOf(visitWordCode(CAT_READY)) >= 0; };'
  })) assert.equal(right(code), false, name);
});

test('PI6: a review approved by another is no change of my own open review, and is named', () => {
  const s = between({main: row('BLDNRC-2099-00002', set('PlanReview_STATUS', 'Approved'))}), r = s.out.rows[0];
  const part = {view: s.D.reviewTypeDef('zon'), changes: [{kind: 'status', text: 'Zoning status changed to Under Review'}], staffBefore: []};
  assert.deepEqual(plain(r.views), ['plan']);
  // The same record has an open Zoning review of Sam Test.
  const f = Object.assign({}, r.record.findings[0], {destination: 'zon', staff: 'Sam Test', owner: 'assigned'});
  const both = {rows: [Object.assign({}, r, {record: {p: r.record.p, findings: r.record.findings.concat(f)}, parts: r.parts.concat(part)})]};
  const x = {scope: 'mine', me: 'Sam Test', staff: '', view: '', priority: '', q: '', group: 'changed', kind: ''};
  const mine = s.D.actionChangeRows(both, x, s.records).rows;
  assert.deepEqual(plain(mine.map(m => m.change.changes.map(c => c.text))), [['Zoning status changed to Under Review']]);
});

test('PI6: Mark As Seen leaves a list that could not be compared as it was', () => {
  let n = 0;
  for (const [why, edit, meta] of [['cut short', {issuance: x => x.replace(/<Details [^>]*>/g, r => n++ % 5 ? '' : r)}, {}], ['another source', {}, {issuance: {via: 'report server'}}], ['failed', {}, {issuance: {ok: false, stale: true}}]]) {
    const s = between(edit, meta), D = s.D;
    D.VISIT.data = D.visitClean(s.kept, new Date()); D.VISIT.saved = false; D.VISIT.taken = {now: s.now};
    D.visitMark([], true, new Date());
    assert.deepEqual(plain(D.VISIT.data.ack.issue), s.kept.ack.issue, why);
    // Only on request does it count from now, and only with current data.
    D.visitRestart(new Date(), offered(D));
    const again = D.visitChanges(s.records, s.now, D.VISIT.data.ack, D.visitListed);
    assert.equal(again.apart.some(a => a.view.id === 'issue'), why === 'failed', why);
    assert.equal(again.rows.length, 0, why);
  }
});

test('PI6: a marked row also moves the time of its list, so an older window cannot undo it', () => {
  const s = between({issuance: row('BLDRES-2099-00002', set('Balance', '0'))}), D = s.D;
  D.VISIT.data = D.visitClean(s.kept, new Date()); D.VISIT.saved = false; D.VISIT.taken = {now: s.now};
  D.visitMark(s.out.rows.map(change => ({id: change.id, change})), false, new Date());
  assert.equal(D.VISIT.data.ack.issue.at, s.now.issue.at);
  assert.equal(D.visitChanges(s.records, s.now, D.VISIT.data.ack, D.visitListed).rows.length, 0);
});

test('7.94: marked with a person unknown, the change is gone and the known person stays', () => {
  const s = between(null), D = s.D, id = 'BLDRES-2099-00002', state = (code, who) => { const p = s.now.issue.n[id].split('~'); p[1] = code; p[2] = who; return p.join('~'); };
  const now = plain(s.now), kept = plain(s.kept);
  // 7.95: both persons are kept, so that a third one, known later, shows.
  for (const [was, is, after] of [[state('A', 'pat'), state('B', '?'), state('B', 'pat')], [state('A', 'sam'), state('A', '?,pat'), state('A', 'pat,sam')]])
    for (const whole of [false, true]) {
      now.issue.n[id] = is; kept.ack.issue.n[id] = was;
      D.VISIT.data = D.visitClean(plain(kept), new Date()); D.VISIT.raw = null; D.VISIT.saved = false; D.VISIT.taken = {now};
      D.visitMark(whole ? [] : [{id, change: {id, views: ['issue']}}], whole, new Date());
      assert.equal(D.VISIT.data.ack.issue.n[id], after);
      assert.equal(D.visitChanges(s.records, now, D.VISIT.data.ack, D.visitListed).rows.filter(r => r.id === id && r.views.includes('issue')).length, 0);
    }
});

// V795-02 (7.96): a start waits for the browser's lock, and what it was chosen
// for has changed when it runs. Two lists, by hand: one cut short, one whole.
const RESET = () => {
  const T0 = Date.parse('2099-01-05T10:00:00.000Z'), st = 'ISS-VERIFY~h~p.a~~d', paid = 'ISS-VERIFY~h~p.a~~z', at = i => new Date(T0 + i * 60000);
  const many = (n, s) => { const o = {}; for (let i = 0; i < n; i++) o['BLD-2099-' + (100 + i)] = i ? st : s || st; return o; };
  const list = (i, n, more) => Object.assign({at: at(i).toISOString(), via: 'v', rules: 'r', by: 1, n}, more), kept = store();
  const open = () => { const D = load({localStorage: kept}); return {D, take(now, i) { const step = D.visitTake(D.visitRead(at(i)), now, at(i)); if (step.moved) D.visitWrite(step.data); D.VISIT.taken = {now}; },
    show() { const base = D.visitRead(at(9)).ack; return {base, taken: D.VISIT.taken, restart: D.visitRestarts({ack: base}, D.VISIT.taken.now)}; }, ack: () => plain(D.visitRead(at(9)).ack)}; };
  return {st, paid, at, many, list, kept, open};
};
test('V795-02: a start chosen for one list never counts another one, and says that it was refused', () => {
  const R = RESET(), {at, many, list} = R, first = {issue: list(0, many(40)), hist: list(0, many(33))}, short = {issue: list(1, many(10)), hist: list(1, many(33))};
  const cases = {
    'the other list is short now': w => w.take({issue: list(2, many(40, R.paid)), hist: list(2, many(4))}, 2),
    'a second list is short, too': w => w.take({issue: list(2, many(10, R.paid)), hist: list(2, many(4))}, 2),
    'the list can be compared again': w => w.take({issue: list(2, many(40, R.paid)), hist: list(2, many(33))}, 2),
    'the same list in a later load': w => w.take({issue: list(2, many(10, R.paid)), hist: list(2, many(33))}, 2),
    'the list is not loaded now': w => w.take({issue: {why: 'its data is not current'}, hist: list(2, many(33))}, 2),
    'another window marked': (w, o) => { o.take({issue: list(1, many(40, R.paid)), hist: list(1, many(33))}, 1); o.D.visitMark([], true, at(1), o.show().base); },
    'another window took a mark back': (w, o, undo) => undo(),
    'another computer came in': w => { const d = w.D.visitRead(at(3)); w.D.visitWrite(Object.assign({}, d, {ack: Object.assign({}, d.ack, {issue: Object.assign({}, d.ack.issue, {n: Object.assign({}, d.ack.issue.n, {'BLD-2099-100': R.paid + '|' + R.st})})})})); },
    'a newer version keeps the list': w => { const d = w.D.visitRead(at(3)); w.D.visitWrite(Object.assign({}, d, {ack: Object.assign({}, d.ack, {issue: list(1, many(40), {rules: 'new', by: 9, seen: at(1).toISOString()})})})); },
  };
  for (const why in cases) for (const sharing of [false, true]) {
    R.kept.m.clear();
    const w = R.open(), o = R.open(); let undo;
    w.take(first, 0);
    if (sharing) w.D.visitSharedKeep({id: 'f', rev: 'r', fresh: [], dirty: false, sent: ''});
    if (why === 'another window took a mark back') { o.take({issue: list(0, many(40)), hist: list(0, many(33, R.paid))}, 0); o.D.visitMark([], true, at(0), o.show().base); undo = () => o.D.visitUndo(at(1)); }
    w.take(short, 1);
    const shown = w.show();
    assert.deepEqual(plain(shown.restart), ['issue'], why);
    cases[why](w, o, undo);
    const before = w.ack(), mark = w.D.VISIT.undo = {hist: {rules: 'r', seen: [], n: {}}}, note = plain(w.D.visitSharedNote());
    w.D.visitRestart(at(4), shown);
    assert.deepEqual(w.ack(), before, why);
    assert.equal(w.D.VISIT.undo, mark, why + ': what can be taken back still can');
    assert.deepEqual(plain(w.D.visitSharedNote()), note, why);
    assert.match(w.D.VISIT.notes.refused, /^New information arrived before the comparison could be reset/, why);
  }
});
test('V795-02: an unchanged start counts the lists it named, all of them and no other', () => {
  for (const full of [false, true]) for (const both of [false, true]) {
    const R = RESET(), {at, many, list} = R, w = R.open();
    w.take({issue: list(0, many(40)), hist: list(0, many(33)), plan: list(0, many(30))}, 0);
    w.take({issue: list(1, many(10, R.paid)), hist: list(1, many(both ? 4 : 33, R.paid)), plan: {why: 'its data is not current'}}, 1);
    if (full) { R.kept.setItem = () => { throw new Error('quota'); }; w.D.visitWrite(w.D.VISIT.data); }
    const shown = w.show(), before = w.ack(), mark = {issue: {rules: 'r', seen: [], n: {}}, plan: {rules: 'r', seen: [], n: {}}};
    assert.deepEqual(plain(shown.restart), both ? ['issue', 'hist'] : ['issue']);
    w.D.VISIT.undo = mark;
    w.D.visitRestart(at(2), shown);
    const after = w.ack();
    assert.deepEqual(after.issue.n, many(10, R.paid));
    assert.deepEqual(after.hist.n, both ? many(4, R.paid) : before.hist.n);
    assert.deepEqual(after.plan, before.plan, 'without data: nothing of it is acknowledged');
    assert.deepEqual(plain(w.D.VISIT.undo), {plan: mark.plan});
    assert.equal(w.D.VISIT.notes.refused, '');
  }
});
test('V795-02: a start in a window with an older load leaves the later load of another window', () => {
  const R = RESET(), {at, many, list} = R, w = R.open(), o = R.open();
  w.take({issue: list(0, many(40))}, 0); w.take({issue: list(1, many(10))}, 1); o.take({issue: list(2, many(12))}, 2);
  w.D.visitRestart(at(3), w.show());
  const kept = plain(w.D.visitRead(at(3)));
  assert.equal(Object.keys(kept.ack.issue.n).length, 10);
  assert.equal(kept.cur.issue.at, at(2).toISOString());
});
// The lock passes to another window before what was saved does (Chromium: some
// milliseconds). Here 30; `cleared`: the saved data never comes.
test('V795-02: a window that gets the lock waits until it can read what the last one saved', async () => {
  for (const cleared of [false, true]) {
    const held = new Map(), queue = [], R = RESET(), {at, many, list} = R;
    const pump = () => { for (const r of queue.slice()) if (!held.has(r.name)) { queue.splice(queue.indexOf(r), 1); held.set(r.name, 1); Promise.resolve(r.f()).then(v => { held.delete(r.name); r.ok(v); pump(); }); } };
    const locks = {request: (name, f) => new Promise(ok => { queue.push({name, f, ok}); pump(); }), query: async () => ({held: [...held.keys()].map(name => ({name})), pending: []})};
    const views = [new Map(), new Map()], seen = i => ({getItem: k => views[i].has(k) ? views[i].get(k) : null, removeItem: k => views[i].delete(k),
      setItem: (k, v) => { views[i].set(k, String(v)); if (!cleared) setTimeout(() => views[1 - i].set(k, String(v)), 30); }});
    const open = i => load({localStorage: seen(i), navigator: {locks}, setTimeout});
    const a = open(0), b = open(1), now = {issue: list(0, many(40))};
    const turn = (D, work) => new Promise(ok => D.visitLocked(work, ok));
    await turn(a, () => a.visitWrite({v: 2, ack: {issue: list(0, many(40, R.paid), {seen: at(0).toISOString()})}, prev: {}, cur: now}));
    let got;
    await turn(b, () => { got = b.visitRead(at(1)).ack.issue; });
    assert.equal(got ? got.n['BLD-2099-100'] : null, cleared ? null : R.paid);
    // The other way round, and a turn that fails does not hold the next one up.
    await turn(b, () => { b.visitWrite({v: 2, ack: {issue: list(1, many(40), {seen: at(1).toISOString()})}, prev: {}, cur: now}); });
    await turn(a, () => { got = a.visitRead(at(1)).ack.issue; });
    assert.equal(got.n['BLD-2099-100'], cleared ? R.paid : R.st);
    assert.ok([...held.keys()].filter(k => /-turn-/.test(k)).length <= 2, 'one number for each window');
  }
});
test('V795-02: a mark for all takes no list that was named as not compared, though it can be by now', () => {
  const R = RESET(), {at, many, list} = R, w = R.open();
  w.take({issue: list(0, many(40)), hist: list(0, many(33))}, 0);
  w.take({issue: list(1, many(40, R.paid), {via: 'other'}), hist: list(1, many(33, R.paid))}, 1);
  const shown = w.show(), d = w.D.visitRead(at(2));
  w.D.visitWrite(Object.assign({}, d, {ack: Object.assign({}, d.ack, {issue: Object.assign({}, d.ack.issue, {via: 'other'})})}));
  w.D.visitMark([], true, at(2), shown.base);
  assert.equal(w.ack().issue.n['BLD-2099-100'], R.st);
  assert.equal(w.ack().hist.n['BLD-2099-100'], R.paid);
});
test('V795-02: an Undo that waited takes back the marking it was shown for, or nothing', () => {
  const R = RESET(), {at, many, list} = R, w = R.open();
  w.take({issue: list(0, many(40))}, 0); w.take({issue: list(1, many(40, R.paid))}, 1);
  w.D.visitMark([], true, at(1), w.show().base);
  const shown = w.D.VISIT.undo, before = w.ack(); w.D.VISIT.undo = null;
  w.D.visitUndo(at(2), shown);
  assert.deepEqual(w.ack(), before);
  assert.match(w.D.VISIT.notes.refused, /nothing was changed/);
  w.D.VISIT.undo = shown; w.D.visitUndo(at(2), shown);
  assert.equal(w.ack().issue.n['BLD-2099-100'], R.st);
});

// V794-02 (7.95): what a load does not know is on no page, so no mark covers it.
test('V794-02: a balance or a person not reported when a mark is made still shows once it is known', () => {
  const id = 'BLDRES-2099-00002', all = (...f) => x => f.reduce((a, g) => g(a), x), held = row(id, set('Holds', '1')), due = v => row(id, set('Balance', v)), other = row('BLDRES-2099-00220', set('ProfCount', '1'));
  const texts = (s, ack) => plain(s.D.visitChanges(s.records, s.now, ack, s.D.visitListed).rows.filter(r => r.id === id).map(r => r.changes.map(c => c.text)));
  const go = (loads, whole) => { let data = null, out = [];
    loads.forEach((edit, i) => { const s = visit({issuance: edit}), D = s.D; data = D.visitTake(data ? D.visitClean(plain(data), s.at) : D.visitEmpty(), s.now, s.at).data;
      out.push(texts(s, data.ack));
      if (i !== 1) return;
      D.VISIT.data = data; D.VISIT.saved = false; D.VISIT.taken = {now: s.now};
      D.visitMark(plain(D.visitChanges(s.records, s.now, data.ack, D.visitListed).rows).map(change => ({id: change.id, change})), whole, s.at, data.ack);
      data = D.VISIT.data; });
    return out; };
  assert.deepEqual(go([held, all(held, due(''), other), all(held, due('0'), other)], true), [[], [], [['Balance no longer due']]]);
  for (const whole of [true, false]) assert.deepEqual(go([x => x, due(''), all(held, due('0'))], whole).pop(), [['Balance no longer due']]);
});

test('V794-02: a record that is gone without a line stays in the copy; a balance first known later counts from then', () => {
  const D = load(), P = 'BLD-2099-001', T0 = Date.parse('2099-01-05T10:00:00.000Z'), V = D.reviewTypeDef('plan');
  const at = i => new Date(T0 + i * 60000), list = (i, n) => ({at: at(i).toISOString(), via: 'v', rules: 'r', by: 1, n});
  const mark = (data, now, i) => { D.VISIT.data = data; D.VISIT.saved = false; D.VISIT.raw = null; D.VISIT.taken = {now}; D.visitMark([], true, at(i), data.ack); return D.VISIT.data; };
  const st = 'ISS-VERIFY~h~p.a~~d', other = {'BLD-2099-002': st}, first = {plan: list(0, Object.assign({[P]: st}, other)), issue: list(0, {'BLD-2099-003': st})};
  const kept = () => D.visitTake(D.visitEmpty(), first, at(0)).data;
  // Listed still, with nothing advised for it: nobody was told that it left.
  assert.equal(mark(kept(), {plan: list(1, other), issue: first.issue}, 1).ack.plan.n[P], st);
  // Not in this list and in another one: that one has it from here on.
  const moved = {plan: list(1, other), issue: list(1, {'BLD-2099-003': st, [P]: st})}, has = kept();
  has.ack.issue = Object.assign({}, has.ack.issue, {n: moved.issue.n});
  assert.equal(mark(has, moved, 1).ack.plan.n[P], undefined);
  // Moved to a list that this same mark covers, in either order of the two: not
  // kept here, or this list would soon look much shorter than its copy.
  const many = (from, to) => { const n = {}; for (let i = from; i < to; i++) n['BLD-2099-' + (100 + i)] = st; return n; };
  for (const [a, b] of [['plan', 'issue'], ['issue', 'plan']]) {
    const start = {[a]: list(0, many(0, 40)), [b]: list(0, many(40, 90))}, then = {[a]: list(30240, Object.assign(many(0, 10), many(100, 120))), [b]: list(30240, many(10, 90))};
    const after = mark(D.visitTake(D.visitEmpty(), start, at(0)).data, then, 30240);
    assert.equal(Object.keys(after.ack[a].n).length, 30, a);
    for (const id of [a, b]) assert.equal(D.visitApart(after.ack[id], then[id]), '', id);
  }
  // New here, and which record it is, is not known: marked, it is new no longer.
  for (const [was, left] of [['|?', '?'], ['|' + st, st], [st, st], ['?', '?']]) {
    const doubt = kept(); doubt.ack.plan.n = Object.assign({}, doubt.ack.plan.n, {[P]: was});
    assert.equal(mark(doubt, {plan: list(1, Object.assign({[P]: '?'}, other))}, 1).ack.plan.n[P], left);
  }
  // A person beside one not reported; later nobody.
  assert.equal(D.visitCarry('ISS-VERIFY~h~-~~d', 'ISS-VERIFY~h~?,s.b~~d'), 'ISS-VERIFY~h~s.b~~d');
  let data = D.visitEmpty();
  ['', 'd', 'z'].forEach((money, i) => { data = D.visitTake(data, {plan: list(i, {[P]: 'ISS-VERIFY~h~p.a~~' + money})}, at(i)).data; });
  assert.deepEqual(plain(D.visitSince(data.ack.plan.n[P], 'ISS-VERIFY~h~p.a~~z', [], V)).map(c => c.kind), ['paid']);
});

test('V794-02: random loads and marks, with parts not reported: each change shows until a mark that had it on the page', () => {
  const D = load(), V = D.reviewTypeDef('plan'), T0 = Date.parse('2099-01-05T10:00:00.000Z'), P = 'BLD-2099-001', Q = 'BLD-2099-002';
  const who = {'Pat Example': '', 'Sam Test': '', 'Kim Sample': ''}; for (const n in who) who[n] = D.staffCode(n);
  const names = Object.keys(who), found = names.map(staff => ({ruleId: 'PI-ISS-READY', destination: 'plan', staff, owner: 'assigned', explanation: 'x'}));
  let seen = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    let x = seed * 7919; const rnd = n => (x = (x * 48271) % 2147483647) % n;
    // The judge: of each part, what the page said when the record was last marked.
    let w = {ready: false, money: 'd', staff: names[0]}, base = null, data = D.visitEmpty();
    for (let i = 0; i < 14; i++) {
      const what = rnd(3); w = Object.assign({}, w);
      if (what === 0) w.ready = !w.ready; else if (what === 1) w.money = w.money === 'd' ? 'z' : 'd'; else w.staff = names[rnd(3)];
      const hide = i ? rnd(6) : 5, when = new Date(T0 + i * 60000);        // 0 balance, 1 person, 2 nothing can be judged, 3 which record
      const st = hide === 3 ? '?' : hide === 2 ? 'BLD-SOURCE~v~~~' : [w.ready ? 'ISS-READY' : 'ISS-VERIFY', w.ready ? 'r' : 'h', hide === 1 ? '?' : who[w.staff], '', hide === 0 ? '' : w.money].join('~');
      const now = {plan: {at: when.toISOString(), via: 'v', rules: 'r', by: 1, n: {[P]: st, [Q]: 'ISS-VERIFY~h~p.a~~d'}}};
      data = D.visitTake(data, now, when).data;
      if (!base) base = w;
      const shows = plain(D.visitSince(data.ack.plan.n[P], st, found, V)).map(c => c.text), must = [];
      if (hide < 2 || hide > 3) {
        if (w.ready && !base.ready) must.push('Now ready');
        if (hide !== 0 && w.money === 'z' && base.money === 'd') must.push('Balance no longer due');
        if (hide !== 1 && w.staff !== base.staff) must.push('Assigned to ' + w.staff);
      }
      for (const t of must) { seen++; assert.ok(shows.includes(t), 'seed ' + seed + ' load ' + i + ': ' + t + ' is not shown'); }
      const how = rnd(4);
      if (how > 1) continue;
      D.VISIT.data = data; D.VISIT.saved = false; D.VISIT.raw = null; D.VISIT.taken = {now};
      D.visitMark(shows.length ? [{id: P, change: {id: P, views: ['plan']}}] : [], how === 0, when, data.ack);
      data = D.VISIT.data;
      assert.deepEqual(plain(D.visitSince(data.ack.plan.n[P], st, found, V)), [], 'seed ' + seed + ': marked, and it still shows');
      if ((how === 0 || shows.length) && (hide < 2 || hide > 3)) base = {ready: w.ready, money: hide === 0 ? base.money : w.money, staff: hide === 1 ? base.staff : w.staff};
    }
  }
  assert.ok(seen > 2000, String(seen));
});

test('PI6: a window with an older load compares nothing and moves nothing', () => {
  const old = visit(), late = visit({issuance: row('BLDRES-2099-00002', set('Balance', '0'))});
  const kept = plain(late.D.visitTake(late.D.visitEmpty(), late.now, late.at).data);
  const out = old.D.visitChanges(old.records, old.now, kept.ack, old.D.visitListed);
  assert.equal(out.rows.length, 0);
  assert.match(out.apart.filter(a => a.view.id === 'issue')[0].why, /older data/);
  assert.equal(old.D.visitTake(kept, old.now, new Date()).moved, false);
  assert.equal(old.D.visitRestarts(kept, old.now).length, 0);
});

test('PI6: each report a list reads can stop its comparison, and a doubted record has no change', () => {
  for (const [source, view] of [['issuance', 'plan'], ['tasks', 'plan'], ['main', 'plan'], ['issuance', 'sign'], ['historic', 'hist'], ['main', 'issue']])
    assert.ok(between(null, {[source]: {ok: false, stale: true}}).out.apart.some(a => a.view.id === view), source + ' for ' + view);
  const s = between({issuance: row('BLDRES-2099-00002', set('Balance', '0'))});
  const p = s.D.STATE.byId.get('BLDRES-2099-00002');
  assert.ok(s.now.issue.n['BLDRES-2099-00002']);
  p.identity_conflicts = [{source: 'main', keptFrom: 'issuance'}];
  assert.equal(s.D.visitNow(s.records, s.D.intelContext(new Date(), s.D.STATE.reports)).issue.n['BLDRES-2099-00002'], '?');
  // In doubt, and then known: it never left, so it is not new; from then on it counts.
  const D = s.D, doubt = D.visitNow(s.records, D.intelContext(new Date(), D.STATE.reports)), kept = D.visitTake(D.visitEmpty(), doubt, s.at).data;
  assert.equal(D.visitChanges(s.records, s.now, kept.ack, D.visitListed).rows.length, 0);
  assert.equal(D.visitChanges(s.records, doubt, D.visitTake(D.visitEmpty(), s.now, s.at).data.ack, D.visitListed).rows.length, 0);
  // New in the list while in doubt: marked as seen, it is gone.
  const before = plain(D.visitTake(D.visitEmpty(), s.now, s.at).data); delete before.ack.issue.n['BLDRES-2099-00002'];
  D.VISIT.data = D.visitClean(before, new Date()); D.VISIT.saved = false; D.VISIT.taken = {now: doubt};
  const rows = () => D.visitChanges(s.records, doubt, D.VISIT.data.ack, D.visitListed).rows.filter(r => r.id === 'BLDRES-2099-00002' && r.views.includes('issue'));
  assert.equal(rows().length, 1);
  D.visitMark(rows().map(change => ({id: change.id, change})), false, new Date());
  assert.equal(rows().length, 0);
  assert.equal(D.visitTake(plain(kept), s.now, new Date()).data.ack.issue.n['BLDRES-2099-00002'], s.now.issue.n['BLDRES-2099-00002']);
});

test('PI6: an agency review completed and a certificate fee are said only from the reports\' own words', () => {
  const D = load(), lu = D.reviewTypeDef('lu'), co = D.reviewTypeDef('co');
  const text = (a, b, v) => plain(D.visitDiff(a, b, [], v).map(c => c.text));
  assert.deepEqual(text('SPR-AGENCIES~A / B~~2~', 'SPR-AGENCIES~A / B~~3~', lu), ['1 more agency review complete']);
  assert.deepEqual(text('SPR-AGENCIES~A / B~~3~', 'SPR-AGENCIES~A / B~~2~', lu), []);
  assert.deepEqual(text('CO-FEE~A / B~~~d', 'CO-FEE~A / B~~~z', co), ['Certificate fee paid']);
  assert.deepEqual(text('CO-FEE~A / B~~~d', 'CO-WAITING~A / B~~~d', co), []);
  assert.deepEqual(text('CO-FEE~A / B~~~d', 'CO-FEE~A / B~~~', co), []);
});

test('PI10: "nothing" and "no change" are said only when that is so', () => {
  const D = load(), x = {scope: 'all', me: ''}, count = o => plain(D.BRIEF_ITEMS).map(item => ({item, n: o[item.id] || 0}));
  const whole = {whole: true, lists: 9, staffKnown: true};
  const html = (o, skip) => D.briefHtml(count(o), x, {briefOff: '', briefSkip: skip || []}, '9:20 AM', '2026-12-31', 0, whole);
  assert.match(html({}), /Nothing is late, ready or to check.*no change/);
  assert.doesNotMatch(html({ready: 72}, ['late', 'ready', 'verify']), /Nothing is late/);
  assert.doesNotMatch(html({changes: 1}), /no change</);
  const apart = o => D.briefHtml(count(o), x, {briefOff: '', briefSkip: []}, '9:20 AM', '2026-12-31', 4, whole);
  // Never an all-clear over lists that are not here (R3).
  const lacks = (o, y) => D.briefHtml(count({}), Object.assign({}, x, y), {briefOff: '', briefSkip: []}, '', '2026-12-31', 0, Object.assign({}, whole, o));
  assert.match(lacks({whole: false}), /Nothing found in the lists available now/);
  assert.match(lacks({whole: false, loading: true}), /Still loading/);
  assert.match(lacks({onRequest: true}), /Nothing is late, ready or to check in the lists loaded/);
  assert.match(lacks({staffKnown: false}), /Nothing is late/);
  assert.match(lacks({staffKnown: false}, {scope: 'mine', me: 'Pat Example'}), /Nothing found in the lists available now/);
  assert.match(apart({}), /no change in the lists compared<.*4 lists not compared/);
  assert.match(apart({changes: 1}), /4 lists not compared/);
  assert.match(html({changes: 1}), /<strong>1<\/strong> change in all/);
  assert.doesNotMatch(html({changes: 1}, ['changes']), /no change|Since/);
});

test('PI10: every number of the briefing is the number of records its list shows', () => {
  const s = between({issuance: x => row('BLDRES-2099-00220', set('ProfCount', '1'))(row('BLDRES-2099-00002', set('Balance', '0'))(x))});
  for (const who of [{scope: 'all', me: ''}, {scope: 'mine', me: 'Pat Example'}]) {
    const x = o => Object.assign({staff: '', view: '', priority: '', sort: 'urgency', q: '', group: '', kind: '', since: 'ack'}, who, o);
    const counts = s.D.briefCounts(s.D.actionRows(s.records, x({})), s.D.actionChangeRows(s.out, x({}), s.records));
    for (const c of counts) {
      const pick = x(c.item.choose), rows = pick.group === 'changed' ? s.D.actionChangeRows(s.out, pick, s.records).rows : s.D.actionRows(s.records, pick).rows;
      assert.equal(rows.length, c.n, who.scope + ' ' + c.item.id);
    }
    assert.ok(counts.filter(c => c.n).length >= 3);
    const prefs = {briefOff: '', briefSkip: ['ready']}, html = s.D.briefHtml(counts, x({}), prefs, 'Dec 30', '2026-12-31');
    assert.doesNotMatch(html, /data-act-brief="ready"/);
    assert.match(html, /data-act-brief="nowready"/);
    assert.equal(s.D.briefHtml(counts, x({}), {briefOff: '2026-12-31', briefSkip: []}, '', '2026-12-31'), '');
  }
  assert.equal(s.D.briefHtml([], {scope: 'mine', me: ''}, {briefOff: '', briefSkip: []}, '', '2026-12-31'), '', 'whose work is asked first');
});

// --- R4: several windows of one computer ------------------------------------
const store = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m}; };
const PAID2 = row('BLDRES-2099-00002', set('Balance', '0')), HELD1 = row('BLDRES-2099-00001', set('Holds', '1')), PROF = row('BLDRES-2099-00220', set('ProfCount', '1'));
// A window on the shared copies, as actionChangesNow does it.
function openWindow(kept, edit) {
  const s = visit(edit, {store: kept}), D = s.D;
  const step = D.visitTake(D.visitRead(s.at), s.now, s.at);
  if (step.moved) D.visitWrite(step.data);
  D.VISIT.taken = {now: s.now};
  s.rows = () => D.visitChanges(s.records, s.now, D.visitRead(new Date()).ack, D.visitListed).rows;
  s.ids = () => plain(s.rows().map(r => r.id)).sort();
  s.mark = ids => D.visitMark(s.rows().filter(r => !ids || ids.includes(r.id)).map(change => ({id: change.id, change})), !ids, new Date());
  return s;
}
test('R4: two windows marking different records both count, and each takes back only its own', () => {
  const kept = store(), edit = {issuance: x => PAID2(PROF(x))};
  openWindow(kept);
  const b = openWindow(kept, edit);
  assert.deepEqual(b.ids(), ['BLDRES-2099-00002', 'BLDRES-2099-00220']);
  const c = openWindow(kept, edit); c.now = b.now; c.D.VISIT.taken = {now: b.now};   // the same load in two windows
  b.mark(['BLDRES-2099-00002']); c.mark(['BLDRES-2099-00220']);
  assert.deepEqual(b.ids(), []);
  b.D.visitUndo(new Date());
  assert.deepEqual(c.ids(), ['BLDRES-2099-00002'], "the other window's mark stays");
  c.D.visitUndo(new Date());
  assert.deepEqual(b.ids(), ['BLDRES-2099-00002', 'BLDRES-2099-00220']);
});
test('R4: an older window never marks, moves back or takes back what a newer one kept', () => {
  const kept = store(); openWindow(kept);
  const old = openWindow(kept, {issuance: PAID2}), rows = old.rows();
  const late = openWindow(kept, {issuance: x => PAID2(HELD1(x))});
  late.mark();
  const was = kept.getItem('permit-dash-visit-2');
  for (const whole of [false, true]) {
    old.D.visitMark(rows.map(change => ({id: change.id, change})), whole, new Date());
    assert.equal(kept.getItem('permit-dash-visit-2'), was, 'whole ' + whole);
    assert.match(old.D.VISIT.notes.refused, /changed in another window. Choose Refresh Data/);
  }
  old.D.visitUndo(new Date()); old.D.visitRestart(new Date(), offered(old.D));
  assert.equal(JSON.parse(kept.getItem('permit-dash-visit-2')).ack.issue.at, late.now.issue.at);
});
test('R4: what another window marked again after me stays marked when I take mine back', () => {
  const kept = store(); openWindow(kept);
  const a = openWindow(kept, {issuance: PAID2}); a.mark();
  const b = openWindow(kept, {issuance: x => PAID2(row('BLDRES-2099-00002', set('Holds', '1'))(x))}); b.mark();
  a.D.visitUndo(new Date());
  assert.match(a.D.VISIT.notes.refused, /^1 record was marked again in another window/);
  assert.deepEqual(b.ids(), []);
  b.D.visitUndo(new Date());
  assert.deepEqual(b.ids(), ['BLDRES-2099-00002']);
});

// V794-01 (7.95): what two or three computers of one person say together, with
// real reports: a payment before one computer's first load, a hold after it.
test('V794-01: a payment another computer never saw unpaid is not lost, in any order of the computers', () => {
  const id = 'BLDRES-2099-00002', held = x => row(id, set('Holds', '1'))(PAID2(x)), later = (s, ms) => {
    const n = plain(s.now);
    for (const v of Object.values(n)) if (v.at) v.at = v.at.split(',').map(t => new Date(Date.parse(t) + ms).toISOString()).join(',');
    return n;
  };
  const a = visit(), b = visit({issuance: PAID2}), other = visit({issuance: x => row('BLDRES-2099-00220', set('Balance', '0'))(x)}), c = visit({issuance: held});
  const load = [[a, 0], [b, 5], [other, 9]].map(([s, m]) => later(s, m * 60000)), now = later(c, 30 * 60000), when = new Date(Date.parse(now.issue.at.split(',')[0]) + 1000);
  const first = load.map(n => c.D.visitTake(c.D.visitEmpty(), n, when).data.ack);
  const said = ack => plain(c.D.visitChanges(c.records, now, ack, c.D.visitListed).rows.filter(r => r.id === id).map(r => r.changes.map(x => x.text)))[0].sort();
  const join = (x, y) => { const out = c.D.visitJoin(plain(x), plain(y), {line: false, fresh: [], dirty: false, open: null, base: null, now}, when.toISOString()); return plain(out.here || out); };
  const want = said(first[0]);
  assert.equal(want.length, 2);
  assert.match(want.join(' '), /Balance no longer due.*Now held/);
  for (const order of [[0, 1], [1, 0], [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]])
    assert.deepEqual(said(order.map(i => first[i]).reduce(join)), want, order.join());
  // Marked on one of them, once joined: gone on all; nothing else was.
  const all = join(first[0], first[1]);
  c.D.VISIT.data = c.D.visitClean({v: 2, ack: all, prev: {}, cur: {}}, when); c.D.VISIT.saved = false; c.D.VISIT.taken = {now};
  c.D.visitMark([{id, change: {id, views: ['issue', 'plan']}}], false, when, c.D.VISIT.data.ack);
  const marked = plain(c.D.visitJoin(plain(c.D.VISIT.data.ack), all, {line: true, fresh: [], dirty: true, base: all}));
  assert.equal(c.D.visitChanges(c.records, now, marked, c.D.visitListed).rows.filter(r => r.id === id).length, 0);
});

// V794-02 (7.95): a mark covers what the page drew, and nothing else. Drawn is
// what the page keeps of it: the rows, and the kept copy they were made from.
// What the page would offer to count from now, as renderActions keeps it.
function offered(D) { const base = D.visitRead(new Date()).ack; return {base, taken: D.VISIT.taken, restart: D.visitRestarts({ack: base}, D.VISIT.taken.now)}; }
function drawn(w) { return {rows: w.rows().map(change => ({id: change.id, change})), base: w.D.visitRead(new Date()).ack}; }
const TWO = {issuance: x => PAID2(PROF(x))}, P2 = 'BLDRES-2099-00002', P220 = 'BLDRES-2099-00220';
function pair(kept, edit) { openWindow(kept); const a = openWindow(kept, edit), b = openWindow(kept, edit); b.now = a.now; b.D.VISIT.taken = {now: a.now}; return [a, b]; }
test('V794-02: marked while another window took a mark back: only what was on the page is marked', () => {
  for (const sharing of [false, true]) for (const whole of [true, false]) {
    const kept = store(), [a, b] = pair(kept, TWO);
    if (sharing) b.D.visitSharedKeep({id: 'f', rev: 'r', fresh: [], dirty: false, sent: ''});
    a.mark([P2]);
    const seen = drawn(b);
    assert.deepEqual(plain(seen.rows.map(r => r.id)), [P220]);
    a.D.visitUndo(new Date());
    b.D.visitMark(seen.rows, whole, new Date(), seen.base);
    assert.deepEqual(b.ids(), [P2], 'the one that was not on the page stays, whole ' + whole);
    assert.equal(/^1 record changed in another window while you marked, and stays listed/.test(b.D.VISIT.notes.refused), whole);
    if (whole) assert.equal(b.D.visitRead(new Date()).ack.issue.seen, seen.base.issue.seen, 'not all of it was seen now');
    assert.equal(b.D.visitSharedNote().dirty, sharing);
    b.D.visitUndo(new Date());
    assert.deepEqual(b.ids(), [P2, P220], 'and only that is taken back');
  }
});
test('V794-02: two windows, any order of marks and marks taken back: nothing off the page is marked', () => {
  let n = 0, x = 7; const rnd = k => (x = (x * 48271) % 2147483647) % k;
  const kept = store(), windows = pair(kept, TWO), start = kept.getItem('permit-dash-visit-2');
  for (let round = 0; round < 60; round++) {
    kept.setItem('permit-dash-visit-2', start);
    const seen = [null, null];
    for (const w of windows) { w.D.VISIT.undo = null; w.D.VISIT.notes = {}; }
    for (let i = 0; i < 12; i++) {
      const k = rnd(2), w = windows[k], what = rnd(4);
      if (what === 0 || !seen[k]) seen[k] = drawn(w);
      else if (what < 3) {
        const listed = w.ids(), whole = what === 2, on = seen[k].rows.map(r => r.id);
        w.D.visitMark(whole ? seen[k].rows : seen[k].rows.slice(0, 1), whole, new Date(), seen[k].base);
        for (const id of listed) if (!w.ids().includes(id)) { n++; assert.ok(on.includes(id), id + ' was not on the page'); }
      } else w.D.visitUndo(new Date());
    }
  }
  assert.ok(n > 60, String(n));
});
test('V794-02: a permit that changed once more while the mark waited stays, whichever window loaded it', () => {
  const kept = store(), [a, b] = pair(kept, {issuance: PAID2}), seen = drawn(b);
  // Newer data in another window that marked it: the older page marks nothing.
  const late = openWindow(kept, {issuance: x => PAID2(row(P2, set('Holds', '1'))(x))});
  b.D.visitMark(seen.rows, true, new Date(), seen.base);
  assert.deepEqual(b.ids(), [], 'marked: this window saw the payment');
  assert.deepEqual(late.ids(), [P2], 'and the hold shows');
  assert.match(late.rows()[0].changes.map(c => c.text).join(), /^Now held/);
  assert.ok(a);
});
test('V794-02: with storage full, off or without browser locks a mark never takes more than was drawn', () => {
  for (const fail of ['full', 'off']) {
    const kept = store(), [a, b] = pair(kept, TWO);
    a.mark([P2]); const seen = drawn(b); a.D.visitUndo(new Date());
    const was = kept.getItem('permit-dash-visit-2');
    kept.setItem = () => { throw new Error('QuotaExceededError'); };
    if (fail === 'off') kept.getItem = () => { throw new Error('SecurityError'); };
    b.D.visitMark(seen.rows, true, new Date(), seen.base);
    assert.deepEqual(b.ids(), fail === 'off' ? [] : [P2], fail);     // off: this page never learned of the other window
    if (fail === 'full') { assert.equal(kept.getItem('permit-dash-visit-2'), was); assert.deepEqual(a.ids(), [P2, P220], 'nothing kept, nothing hidden there'); }
  }
});
test('V794-02: one permit in two lists: a mark taken back in one list shows again only there', () => {
  const s = between({issuance: PAID2}), D = s.D, now = plain(s.now), kept = plain(s.kept);
  for (const id of ['plan', 'issue']) if (now[id].n) { kept.ack[id].n[P2] = plain(s.kept).ack.issue.n[P2]; now[id].n[P2] = plain(s.now).issue.n[P2]; }
  D.VISIT.data = D.visitClean(kept, new Date()); D.VISIT.saved = false; D.VISIT.raw = null; D.VISIT.taken = {now};
  const base = D.VISIT.data.ack, change = {id: P2, change: {id: P2, views: ['plan', 'issue']}};
  // Another window marked it in `plan` and took it back; in `issue` it stayed.
  const other = Object.assign({}, D.VISIT.data, {ack: Object.assign({}, base, {plan: Object.assign({}, base.plan, {n: Object.assign({}, base.plan.n, {[P2]: 'ISS-OTHER~a~-~~z'})})})});
  D.VISIT.data = other;
  D.visitMark([change], false, new Date(), base);
  assert.equal(D.VISIT.data.ack.issue.n[P2], now.issue.n[P2]);
  assert.equal(D.VISIT.data.ack.plan.n[P2], 'ISS-OTHER~a~-~~z', 'not what was drawn, so not marked');
});

// --- R5: which loads can be compared ----------------------------------------
test('R5: a list that emptied, halved, doubled or was replaced is asked about; a small one done is done', () => {
  const D = load(), at = '2099-03-18T09:00:00.000Z', seen = '2099-03-17T09:00:00.000Z';
  const list = (n, from) => Object.fromEntries(Array.from({length: n}, (_, i) => ['R' + ((from || 0) + i), 'x']));
  const why = (was, is, when) => D.visitPopulation({seen: when || seen, n: was}, {at, n: is});
  assert.match(why(list(19), {}), /empty now and had 19/);
  assert.match(why(list(20), list(10)), /shorter/);
  assert.equal(why(list(4), {}), '');
  assert.equal(why(list(20), list(11)), '');
  assert.equal(why(list(0), list(30)), '');
  assert.match(why(list(30), list(90)), /longer/);
  assert.match(why(list(40), list(40, 30)), /others than before/);
  assert.equal(why(list(40), list(40, 30), '2099-02-18T09:00:00.000Z'), '', 'a month is time enough');
});
test('R5: data that becomes live, or was not, makes no event', () => {
  // The same facts, read as a daily copy first: nothing may become ready by it.
  const kept = store(), daily = visit(null, {store: kept, issuance: {freshness: 'daily'}});
  const base = plain(daily.D.visitTake(daily.D.visitEmpty(), daily.now, daily.at).data), now = visit();
  assert.deepEqual(plain(now.D.visitChanges(now.records, now.now, base.ack, now.D.visitListed).rows), []);
  // Also without the note of where it came from.
  for (const id of Object.keys(base.ack)) if (now.now[id].n) { base.ack[id].via = now.now[id].via; base.ack[id].rules = now.now[id].rules; }
  assert.deepEqual(plain(now.D.visitChanges(now.records, now.now, base.ack, now.D.visitListed).rows.filter(r => /ready|move/i.test(JSON.stringify(r.changes.map(c => c.text))))), []);
});
test('R5: a rule that means something else starts only its own lists again, and it is said', () => {
  const a = visit(), kept = plain(a.D.visitTake(a.D.visitEmpty(), a.now, a.at).data);
  for (const [code, again, stays] of [['INTEL_RULES.filter(function(r){ return r.id === "PI-HIS-LIMIT"; })[0].version = 2;', 'hist', 'zon'], ['REPORT_SOURCES.historic.contract.bounds.window = "other";', 'hist', 'zon']]) {
    const b = visit({issuance: PAID2}, null, code), step = b.D.visitTake(kept, b.now, b.at);
    assert.ok(step.again.includes(again), again); assert.ok(!step.again.includes(stays), stays);
    assert.equal(step.data.ack[stays].at, kept.ack[stays].at);
    // An older window of the version before does not clear the newer one's copy.
    assert.deepEqual(plain(a.D.visitTake(plain(step.data), a.now, new Date()).data.ack[again]), plain(step.data.ack[again]));
  }
});
test('R5: storage that is full gives up the load before first, and lost copies are said', () => {
  const s = visit(), now = new Date(), good = plain(s.D.visitTake(s.D.visitEmpty(), s.now, s.at).data);
  good.prev = good.cur;
  const kept = store(), set = kept.setItem; kept.setItem = (k, v) => { if (v.length > JSON.stringify(good).length - 100) throw new Error('full'); set(k, v); };
  const D = visit(null, {store: kept}).D;
  D.visitWrite(plain(good));
  assert.equal(D.VISIT.saved, true);
  assert.deepEqual(Object.keys(JSON.parse(kept.getItem('permit-dash-visit-2')).prev), []);
  const said = raw => { const k = store(); k.setItem('permit-dash-visit-2', raw); const W = visit(null, {store: k}).D; W.visitRead(now); return W.visitNotes().join(' '); };
  assert.match(said('{broken'), /could not be read, so every list starts again/);
  const part = plain(good); part.ack.issue.n = 3; assert.match(said(JSON.stringify(part)), /Part of the last check could not be read/);
  const old = plain(good); old.ack.issue.seen = '2020-01-01T00:00:00.000Z'; assert.match(said(JSON.stringify(old)), /more than 90 days ago/);
  assert.equal(said(JSON.stringify(good)), '');
});

// --- R6 and R8 --------------------------------------------------------------
test('R6: a permit that became ready and was paid counts under both, and once in all', () => {
  const s = between({issuance: PAID2}), x = {scope: 'all', me: '', staff: '', view: '', priority: '', q: '', group: 'changed', kind: ''};
  const all = s.D.actionChangeRows(s.out, x, s.records);
  assert.deepEqual([all.total, all.kinds.ready, all.kinds.paid], [1, 1, 1]);
  assert.equal(s.D.actionChangeRows(s.out, Object.assign({}, x, {kind: 'paid'}), s.records).rows.length, 1);
});
test('R8: a review confirmed as nobody\'s is said; a report of assignments that fails says nothing', () => {
  const id = 'BLDNRC-2099-00022', clear = {tasks: row(id, r => r.replace(/ (Assigned[A-Za-z]*|ActionBy[A-Za-z]*)="[^"]*"/g, ' $1=""'))};
  const s = between(clear);
  assert.match(s.said[id], /No longer assigned to anyone/);
  assert.ok(s.D.actionChangeRows(s.out, {scope: 'mine', me: 'Sam Test', staff: '', view: '', priority: '', q: '', group: 'changed', kind: ''}, s.records).rows.some(r => r.id === id), 'the one who had it sees it');
  assert.deepEqual(between(clear, {tasks: {ok: false, stale: true}}).said, {});
  // Two people the short code cannot tell apart are named.
  const f = staff => ({findings: [{owner: 'assigned', staff}]});
  assert.deepEqual(plain(s.D.staffAlike([f('Pat Example'), f('Paul Example'), f('Sam Test')])), ['Pat Example and Paul Example']);
});
test('R8: a name that was only not reported before is no assignment', () => {
  const s = visit(null, null), D = s.D, zon = D.reviewTypeDef('zon');
  const f = [{staff: 'Sam Test', ruleId: 'PI-ZON-REVIEW', destination: 'zon', explanation: ''}], code = D.staffCode('Sam Test');
  const said = was => plain(D.visitDiff('ZON-REVIEW~A~' + was + '~~', 'ZON-REVIEW~A~' + code + '~~', f, zon).map(c => c.text));
  assert.deepEqual(said('?'), []);
  assert.deepEqual(said('-'), ['Assigned to Sam Test']);
  // From then on the name counts: the next person is news.
  const known = D.visitLearned('ZON-REVIEW~A~?~~d', 'ZON-REVIEW~B~' + code + '~~z');
  assert.equal(known, 'ZON-REVIEW~A~' + code + '~~d');
  assert.equal(D.visitLearned(known, 'ZON-REVIEW~B~-~~z'), known);
  assert.deepEqual(plain(D.visitDiff(known, 'ZON-REVIEW~A~' + D.staffCode('Alex Sample') + '~~d', [{staff: 'Alex Sample', ruleId: 'PI-ZON-REVIEW', destination: 'zon', explanation: ''}], zon).map(c => c.text)), ['Assigned to Alex Sample']);
  assert.deepEqual(plain(D.visitDiff('ZON-REVIEW~A~?~~', 'ZON-UNASSIGNED~A~-~~', f, zon).map(c => c.kind)), []);
});
test('R5: the load before moves on after a sudden change, which is not compared', () => {
  const D = load(), list = n => Object.fromEntries(Array.from({length: n}, (_, i) => ['R' + i, 'x']));
  let data = D.visitEmpty();
  [18, 40, 18, 17].forEach((n, i) => { data = D.visitTake(data, {zon: {at: '2099-03-18T0' + i + ':00:00.000Z', via: 'v', rules: 'r', n: list(n)}}, new Date(2099, 2, 18, i)).data; });
  assert.equal(Object.keys(data.cur.zon.n).length, 17);
  assert.equal(Object.keys(data.prev.zon.n).length, 18);
  // One empty answer in between makes nothing new, neither then nor after it.
  data = D.visitEmpty();
  const seen = [33, 0, 33, 33].map((n, i) => { const now = {at: '2099-03-18T0' + i + ':00:00.000Z', via: 'v', rules: 'r', n: list(n)};
    data = D.visitClean(plain(D.visitTake(data, {zon: now}, new Date()).data), new Date()); return data.prev.zon ? D.visitApart(data.prev.zon, now) : ''; });
  assert.match(seen[1], /empty now/); assert.match(seen[2], /very different/); assert.equal(seen[3], '');
});
test('R4: marks that could not be saved give way to those another window saved', () => {
  const kept = store(), edit = {issuance: x => PAID2(PROF(x))}; openWindow(kept);
  const a = openWindow(kept, edit), b = openWindow(kept, edit), write = kept.setItem;
  b.now = a.now; b.D.VISIT.taken = {now: a.now};
  kept.setItem = () => { throw new Error('full'); };
  a.mark(['BLDRES-2099-00220']);
  assert.equal(a.D.VISIT.saved, false);
  assert.deepEqual(a.ids(), ['BLDRES-2099-00002'], 'kept while the page is open');
  kept.setItem = write;
  b.mark(['BLDRES-2099-00002']);
  assert.deepEqual(a.ids(), ['BLDRES-2099-00220']);
  assert.match(a.D.visitNotes().join(' '), /show again/);
  a.mark(['BLDRES-2099-00220']);
  assert.deepEqual(b.ids(), [], 'both are kept');
});

test('PI6: a permit that is in another list now is not called gone', () => {
  const s = between(), base = plain(s.now), now = plain(s.now), views = Object.keys(now).filter(v => now[v].n);
  const from = views.find(v => Object.keys(now[v].n).some(id => views.filter(o => now[o].n[id] !== undefined).length === 1));
  const id = Object.keys(now[from].n).find(r => views.filter(o => now[o].n[r] !== undefined).length === 1), to = views.find(v => v !== from);
  now[to].n[id] = now[from].n[id]; delete now[from].n[id];
  const kinds = out => plain(out.rows.filter(r => r.id === id).flatMap(r => r.changes.map(c => c.kind)));
  assert.deepEqual(kinds(s.D.visitChanges(s.records, now, base, () => false)), ['new']);
  delete now[to].n[id];
  assert.deepEqual(kinds(s.D.visitChanges(s.records, now, base, () => false)), ['gone']);
});
