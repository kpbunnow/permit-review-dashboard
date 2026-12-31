"use strict";
// DV1 decision verification, page stages: Ready to Issue and
// no-review issuance. The answer the real ISSUANCE_SQL returns for the
// synthetic cases (tests/fixtures/issuance_cases_answer.xml, made by
// tools/make_issuance_cases.py and checked by tests/test_issuance_cases.py)
// goes through the page's own reader, merge, decision, view membership,
// details and counts, and each permit must show what was written by hand for
// its case (tests/fixtures/issuance_cases.json). Rows are shuffled, repeated
// and respelled per seed; permits are matched by the full parent key.
// A failure names the first differing stage (reader, parent, decision,
// blockers, action, views, details, counts), the case and the seed.
// Replay: ISSUANCE_CASE=R01 ISSUANCE_CASE_SEED=7 node --test tests/js/issuance-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const ANSWER = fs.readFileSync(path.join(__dirname, '../fixtures/issuance_cases_answer.xml'), 'utf8');
const DOC = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/issuance_cases.json'), 'utf8'));
const ONLY = process.env.ISSUANCE_CASE || '';
const CASES = DOC.cases.filter(c => !ONLY || c.id === ONLY);
const SEEDS = [0, 1, 2, 3, 4, 5].concat(process.env.ISSUANCE_CASE_SEED ? [Number(process.env.ISSUANCE_CASE_SEED)] : []);
// The page decides against the real clock (issuanceCategory is given no
// context), so the answer's fetch time is now.
const NOW = new Date();

function domain(meta) {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(NOW);
  const live = {ok: true, loading: false, requested: true, at: new Date(NOW), source: 'server', freshness: 'live'};
  D.STATE.reports = {issuance: Object.assign({}, live, meta || {}), main: Object.assign({}, live, {freshness: 'live'})};
  D.STATE.onlineBlocked = false;
  return D;
}
function rng(seed) {      // small deterministic generator (mulberry32)
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rowsOf = text => text.split('\n').filter(l => l.startsWith('<Details '));
function withRows(text, rows) {
  const head = text.split('\n').filter(l => !l.startsWith('<Details ') && !l.startsWith('</Details_Collection>'));
  return head.join('\n') + '\n' + rows.join('\n') + '\n</Details_Collection></Issuance></Report>\n';
}
// The answer shuffled; some rows repeated exactly (the same task twice), some
// flags and names respelled as SQL Server would still match them.
const PADS = [' ', '&#9;', '&#10;', '&#13;&#10;'];   // DV7: a space, a tab, a line break or CRLF
const pad = (r) => PADS[Math.floor(r() * PADS.length)];

function variant(seed, text) {
  text = text || ANSWER;
  if (!seed) return text;
  const r = rng(seed);
  let rows = rowsOf(text).map(l => r() < 0.3 ? l.replace(/ Active="Y"/, ' Active="y"').replace(/ Complete="N"/, ' Complete="n' + pad(r) + '"') : l)
    .map(l => r() < 0.3 ? l.replace(/ RecordGroup="Permitting"/, ' RecordGroup="PERMITTING' + pad(r) + '"').replace(/ Task="Permit Issuance"/, ' Task="' + pad(r) + 'permit issuance"') : l);
  rows = rows.concat(rows.filter(() => r() < 0.15));
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return withRows(text, rows);
}
const keyOf = (a, b, c) => ['MADISON', a, b, c].join('/');
const VIEWS = D => D.REVIEW_TYPES.map(v => v.id);

// What the page shows for every permit in an answer, by full parent key.
function run(D, text) {
  const rows = D.parseIssuanceXml(text), permits = new Map();
  D.mergeIssuanceRows(permits, rows);
  const records = Array.from(permits.values()), out = new Map();
  for (const row of rows) {
    const p = permits.get(row.RecordID.trim());
    const key = keyOf(row.AccelaID1, row.AccelaID2, row.AccelaID3);
    if (out.has(key)) { if (out.get(key).p !== p) out.get(key).parents = 2; continue; }
    const tasks = D.reviewTasks(p, 'iss'), t = tasks[0];
    out.set(key, {p, t, tasks, parents: 1, record: row.RecordID.trim(),
      views: VIEWS(D).filter(v => D.permitInReviewType(p, v, records, NOW)).sort()});
  }
  return {out, records, rows};
}

function expectedBlockers(e, extra) {
  return (e.blockers.length && e.blockers[0] === 'Conflicting evidence' ? ['Conflicting evidence'] : e.blockers).concat(extra || []);
}

// The first stage at which a case differs, or null. extra: blockers every
// listed permit must add (a stale source adds Refresh required).
function compare(D, run_, extra, cases) {
  const {out} = run_;
  for (const c of cases || CASES) {
    const e = c.expect, g = out.get(keyOf.apply(null, c.key.slice(1))), where = c.id + ' (' + c.title + ')';
    if (!e.rows) { if (g) return 'reader: ' + where + ' is listed but should not be'; continue; }
    if (!g) return 'reader: ' + where + ' is missing';
    if (g.parents !== 1 || g.record !== c.record) return 'parent: ' + where + ' belongs to ' + g.record;
    const blockers = expectedBlockers(e, extra);
    const decision = extra && extra.length ? 'Needs Verification' : e.decision;
    if (g.t.sub !== decision) return 'decision: ' + where + ' is ' + g.t.sub + ', expected ' + decision + ' [' + g.t.blockers + ']';
    if (JSON.stringify(g.t.blockers ? g.t.blockers.split(', ') : []) !== JSON.stringify(blockers)) return 'blockers: ' + where + ' ' + g.t.blockers;
    // What must come first is named, the same words the Action Center uses (7.90).
    const action = extra && extra.length ? 'Refresh Data, or check Accela' : blockers.length < 2 ? (blockers.length ? e.action : '') :
      {'Waiting On Building Permit': 'Issue the building permit first', 'Needs Professional': 'Add the licensed professional'}[decision] || 'Check all blockers';
    if ((g.t.nextAction || '') !== action) return 'action: ' + where + ' ' + g.t.nextAction;
    if (JSON.stringify(g.views) !== JSON.stringify(e.views)) return 'views: ' + where + ' ' + JSON.stringify(g.views);
    if (!!g.p.iss_no_review !== !!e.basis || (g.p.iss_no_review_basis || '') !== e.basis) return 'basis: ' + where + ' ' + g.p.iss_no_review_basis;
    if (g.tasks.length !== new Set(g.tasks.map(t => t.id)).size) return 'tasks: ' + where + ' repeats a task';
    // Details and the drawer say the same decision as the row.
    const verdict = D.issuanceVerdict(g.p);
    if (!verdict || verdict.sub !== decision) return 'details: ' + where + ' verdict ' + (verdict && verdict.sub);
    if (decision !== 'Ready To Issue' && verdict.text.indexOf(g.t.comments) < 0) return 'details: ' + where + ' text';
  }
  return null;
}

// Per view: how many permits it lists and how many of each decision.
function counts(run_) {
  const n = {};
  for (const g of run_.out.values()) for (const v of g.views) {
    n[v] = n[v] || {total: 0};
    if (n[v].seen && n[v].seen.has(g.p)) continue;
    (n[v].seen = n[v].seen || new Set()).add(g.p);
    n[v].total++; n[v][g.t.sub] = (n[v][g.t.sub] || 0) + 1;
  }
  Object.values(n).forEach(x => delete x.seen);
  return n;
}
function expectedCounts(cases) {
  const n = {}, records = new Set();
  for (const c of cases) for (const v of c.expect.views) {
    if (records.has(v + c.record)) continue;    // one record number is one permit row
    records.add(v + c.record);
    n[v] = n[v] || {total: 0};
    n[v].total++; n[v][c.expect.decision] = (n[v][c.expect.decision] || 0) + 1;
  }
  return n;
}

test('DV1: every case shows its hand-written decision, blockers, action, views and details, for every seed', () => {
  for (const seed of SEEDS) {
    const D = domain(), problem = compare(D, run(D, variant(seed)));
    assert.equal(problem, null, 'stage ' + problem + ', seed ' + seed + '; replay: ISSUANCE_CASE_SEED=' + seed);
  }
});

test('DV1: view counts equal the hand-written cases (records, not tasks)', () => {
  if (ONLY) return;
  for (const seed of SEEDS) {
    const D = domain();
    assert.deepEqual(counts(run(D, variant(seed))), expectedCounts(CASES), 'stage counts, seed ' + seed);
  }
  // Two tasks or a repeated row are one permit in every count.
  const D = domain(), r = run(D, ANSWER);
  const two = r.out.get(keyOf.apply(null, DOC.cases.find(c => c.id === 'T05').key.slice(1)));
  assert.equal(two.tasks.length, 2);
  // The cards count a permit once per category (permitCategories), not once per task.
  assert.equal(D.permitCategories(two.p).length, 1);
});

test('DV1: a deliberately changed fact is reported with its stage and case', () => {
  if (ONLY) return;
  const D = domain();
  const row = rowsOf(ANSWER).find(l => l.indexOf('Synthetic case R01"') > 0);
  const changed = ANSWER.replace(row, row.replace(' Holds="0"', ' Holds="1"'));
  assert.match(compare(D, run(D, changed)), /^decision: R01 /);
  assert.equal(compare(domain(), run(domain(), ANSWER)), null);
});

test('DV1: a paired swap moves two outcomes and keeps the totals', () => {
  if (ONLY) return;
  const D = domain();
  const a = rowsOf(ANSWER).find(l => l.indexOf('Synthetic case R01"') > 0);
  const b = rowsOf(ANSWER).find(l => l.indexOf('Synthetic case R10"') > 0);
  const swapped = ANSWER.replace(a, a.replace(' Holds="0"', ' Holds="1"')).replace(b, b.replace(' Holds="1"', ' Holds="0"'));
  const cases = DOC.cases.map(c => c.id === 'R01' ? Object.assign({}, c, {expect: DOC.cases.find(x => x.id === 'R10').expect})
    : c.id === 'R10' ? Object.assign({}, c, {expect: DOC.cases.find(x => x.id === 'R01').expect}) : c);
  const r = run(D, swapped);
  assert.equal(compare(D, r, null, cases), null);
  assert.deepEqual(counts(r), expectedCounts(DOC.cases));
});

test('DV1: stale, failed, file and future evidence never shows Ready', () => {
  if (ONLY) return;
  const stale = [
    {at: new Date(NOW.getTime() - 3 * 86400000)},           // old
    {ok: false, error: 'synthetic failure'},                 // the refresh failed
    {freshness: 'daily'},                                    // not live data
    {at: new Date(NOW.getTime() + 3600000)},                 // from the future
  ];
  for (const meta of stale) {
    const D = domain(meta), r = run(D, ANSWER);
    assert.equal(compare(D, r, ['Refresh required']), null, 'stage stale ' + JSON.stringify(meta));
    assert.equal(Array.from(r.out.values()).filter(g => g.t.sub === 'Ready To Issue').length, 0);
  }
  // A file copy is never live evidence either.
  const D = domain({source: 'file'});
  assert.equal(Array.from(run(D, ANSWER).out.values()).filter(g => g.t.sub === 'Ready To Issue').length, 0);
});

test('DV1: an absent task is not a failed source', () => {
  if (ONLY) return;
  // A permit the answer omits is simply not listed; the others are unchanged.
  const D = domain(), gone = DOC.cases.find(c => c.id === 'R01');
  const without = withRows(ANSWER, rowsOf(ANSWER).filter(l => l.indexOf('Synthetic case R01"') < 0));
  const r = run(D, without);
  assert.equal(r.out.has(keyOf.apply(null, gone.key.slice(1))), false);
  assert.equal(compare(D, r, null, DOC.cases.filter(c => c.id !== 'R01')), null);
  // An unreadable answer is refused whole: no permit is listed from it.
  assert.throws(() => D.parseIssuanceXml(ANSWER.replace(/ RecordGroup="[^"]*"/, '')), /record-type|workflow-stage/);
  assert.throws(() => D.parseIssuanceXml('<Report xmlns="Other"/>'));
});

test('DV1: the refresh sequence moves one permit through each decision and out', () => {
  let D = domain();
  const key = keyOf.apply(null, DOC.sequence[0].key.slice(1));
  const seen = [];
  for (const step of DOC.sequence) {
    D = domain();
    const r = run(D, step.answer);
    assert.equal(compare(D, r, null, [step]), null, 'stage sequence ' + step.id + ' (' + step.title + ')');
    seen.push(r.out.has(key) ? r.out.get(key).t.sub : 'not listed');
  }
  assert.deepEqual(seen, ['Needs Professional', 'Needs Professional', 'Balance Due', 'Ready To Issue', 'Needs Verification', 'Ready To Issue', 'not listed']);
});
