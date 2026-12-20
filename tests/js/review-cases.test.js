"use strict";
// DV5 decision verification, page stages: Building Code, Zoning, Sign/Letter
// and Historic. The answers the real ACTIVE_WORKFLOW_SQL, TASKS_SQL and
// HISTORIC_SQL return for the synthetic cases (tests/fixtures/review_cases_*;
// tools/make_review_cases.py, checked by tests/test_review_cases.py) go
// through the page's readers and its combine (the main report's snapshot,
// then Historic, then the live task list, in REPORT_SOURCES order), its
// view membership, each review's category, its current assignment and the
// workload counts, on a fixed clock (Wednesday 18 March 2099). Every record
// must show what was written by hand for its case. Rows are shuffled,
// repeated and respelled per seed. A failure names the stage, the case and
// the seed.
// Replay: REVIEW_CASE=A02 REVIEW_CASE_SEED=7 node --test tests/js/review-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const fixture = n => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');
const MAIN = fixture('review_cases_main.xml'), TASKS = fixture('review_cases_tasks.xml');
const HISTORIC = fixture('review_cases_historic.xml');
const DOC = JSON.parse(fixture('review_cases.json'));
const ONLY = process.env.REVIEW_CASE || '';
const CASES = DOC.cases.filter(c => !ONLY || c.id === ONLY);
const SEEDS = [0, 1, 2, 3, 4, 5].concat(process.env.REVIEW_CASE_SEED ? [Number(process.env.REVIEW_CASE_SEED)] : []);
const TODAY = new Date(2099, 2, 18, 9, 0, 0);
const VIEWS = ['plan', 'zon', 'sign', 'hist'];

function domain(writes) {
  const storage = {getItem: () => null, removeItem() {}, setItem(k) { if (writes) writes.push(k); }};
  const D = load({localStorage: storage, sessionStorage: storage,
    document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}});
  D.STATE.today = new Date(TODAY);
  return D;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rowsOf = text => text.split('\n').filter(l => l.startsWith('<Details '));
function withRows(text, rows) {
  const lines = text.split('\n');
  const head = lines.filter(l => !l.startsWith('<Details ') && !l.startsWith('</Details_Collection>'));
  const tail = lines.find(l => l.startsWith('</Details_Collection>'));
  return head.join('\n') + '\n' + rows.join('\n') + '\n' + tail + '\n';
}
// Shuffled; some rows repeated; status text respelled as Accela's does
// (case and spaces); the task list's flags in other case.
const PADS = [' ', '&#9;', '&#10;', '&#13;&#10;'];   // DV7: a space, a tab, a line break or CRLF
const pad = (r) => PADS[Math.floor(r() * PADS.length)];

function variant(text, seed) {
  if (!seed) return text;
  const r = rng(seed);
  let rows = rowsOf(text).map(l => r() < 0.3 ? l.replace(/(STATUS|Status)="Assigned for Review"/, '$1="ASSIGNED FOR  REVIEW' + pad(r) + '"') : l)
    .map(l => r() < 0.3 ? l.replace(/Active="Y"/, 'Active="y"') : l);
  rows = rows.concat(rows.filter(() => r() < 0.15));
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return withRows(text, rows);
}
const plain = v => JSON.parse(JSON.stringify(v));

// The page's combine, as loadData does it: the main report's snapshot is
// copied, then each source merges in REPORT_SOURCES order.
function run(D, main, tasks, historic) {
  const permits = new Map();
  D.mergeMainSnapshot(permits, D.parseReportXml(main));
  D.mergeHistoricRows(permits, D.parseHistoricXml(historic));
  D.mergeTaskRows(permits, D.parseTasksXml(tasks));
  return {permits, records: Array.from(permits.values())};
}
function answers(seed) { return [variant(MAIN, seed), variant(TASKS, seed + 11), variant(HISTORIC, seed + 23)]; }

const TRACKS = {plan: ['plan', 'plan', 'plan'], zon: ['zon', 'zon', 'zon'], land: ['hist', 'land', 'land'],
  hld: ['hist', 'hld', 'hist']};
function review(D, p, which) {
  const [track, id, prefix] = TRACKS[which];
  const t = D.reviewTasks(p, track).find(x => x.id === id);
  if (!t) return null;
  const asg = D.taskAssignment(p, id, prefix);
  return {cat: [t.cat, t.sub], rev: [asg.name, D.assignmentLabel(asg)], others: asg.others.map(o => o.name).sort()};
}

function compare(D, got, cases) {
  for (const c of cases || CASES) {
    const e = c.expect, p = got.permits.get(c.record), where = c.id + ' (' + c.title + ')';
    const views = p ? VIEWS.filter(v => D.permitInReviewType(p, v, got.records, TODAY)).sort() : [];
    if (JSON.stringify(views) !== JSON.stringify(e.views)) return 'views: ' + where + ' is in ' + JSON.stringify(views);
    const ids = p ? [p.accela_id1, p.accela_id2, p.accela_id3] : [];
    if (p && JSON.stringify(ids) !== JSON.stringify(c.key.slice(1)))
      return 'parent: ' + where + ' carries ' + JSON.stringify(ids);
    for (const which of ['plan', 'zon', 'land', 'hld']) {
      const g = p ? review(D, p, which) : null, want = e[which];
      if (!want) { if (g) return 'review: ' + where + ' has a ' + which + ' review ' + JSON.stringify(g.cat); continue; }
      if (!g) return 'review: ' + where + ' has no ' + which + ' review';
      if (JSON.stringify(g.cat) !== JSON.stringify(want)) return 'category: ' + where + ' ' + which + ' is ' + JSON.stringify(g.cat);
      const rev = e[which + '_rev'];
      if (rev && JSON.stringify(g.rev) !== JSON.stringify(rev)) return 'assignment: ' + where + ' ' + which + ' is ' + JSON.stringify(g.rev);
      if (which === 'plan' && JSON.stringify(g.others) !== JSON.stringify(e.others)) return 'assignment-others: ' + where + ' ' + JSON.stringify(g.others);
    }
  }
  return null;
}

test('DV5: every case is in its hand-written views with its categories and current assignment, for every seed', () => {
  for (const seed of SEEDS) {
    const D = domain(), problem = compare(D, run(D, ...answers(seed)));
    assert.equal(problem, null, 'stage ' + problem + ', seed ' + seed + '; replay: REVIEW_CASE_SEED=' + seed);
  }
});

test('DV5: workload counts records and tasks apart, and reading them writes nothing to personal tracking', () => {
  if (ONLY) return;
  const writes = [], D = domain(writes), got = run(D, ...answers(0));
  for (const v of VIEWS) {
    const want = DOC.cases.filter(c => c.expect.views.includes(v));
    const listed = got.records.filter(p => D.permitInReviewType(p, v, got.records, TODAY));
    assert.equal(listed.length, want.length, 'records in ' + v);
    const track = D.REVIEW_TYPES.find(x => x.id === v).track;
    const tasks = listed.reduce((n, p) => n + D.reviewTasks(p, track).length, 0);
    const parts = v === 'hist' ? ['land', 'hld'] : [track];
    assert.equal(tasks, want.reduce((n, c) => n + parts.filter(x => c.expect[x]).length, 0), 'tasks in ' + v);
  }
  // Historic: T02 is one record with two tasks.
  const t02 = got.permits.get(DOC.cases.find(c => c.id === 'T02').record);
  assert.equal(D.reviewTasks(t02, 'hist').length, 2);
  assert.deepEqual(writes, [], 'nothing saved while reading and counting');
});

test('DV5: one changed synthetic fact fails with its case, and restoring it passes', () => {
  if (ONLY) return;
  const a02 = DOC.cases.find(c => c.id === 'A02');
  // A02's later assignment (Sam, 14:00) arrives an hour before Pat's.
  const changed = TASKS.replace(/(RecordID="BLDNRC-2099-00023"[^\n]*AssignedTo="Sam Test" AssignedDate=")2099-03-10T14:00:00/, '$12099-03-10T07:00:00');
  assert.notEqual(changed, TASKS);
  let D = domain();
  assert.match(compare(D, run(D, MAIN, changed, HISTORIC), [a02]), /^assignment: A02 /);
  D = domain();
  assert.equal(compare(D, run(D, MAIN, TASKS, HISTORIC), [a02]), null);
  // S08's Building Code approval turns back to Assigned: Needs Review.
  const s08 = DOC.cases.find(c => c.id === 'S08');
  const back = MAIN.replace(/(RECORD_ID="BLDNRC-2099-00008"[^\n]*PlanReview_STATUS=")Approved/, '$1Assigned for Review');
  D = domain();
  assert.match(compare(D, run(D, back, TASKS, HISTORIC), [s08]), /^category: S08 .* plan is /);
});

test('DV5: a paired swap of two permits\' Building Code statuses moves each with its own permit', () => {
  if (ONLY) return;
  const s03 = DOC.cases.find(c => c.id === 'S03'), s04 = DOC.cases.find(c => c.id === 'S04');
  const swapped = MAIN.replace('PlanReview_STATUS="Revision Received"', 'PlanReview_STATUS="@@"')
    .replace('PlanReview_STATUS="Additional Info Required"', 'PlanReview_STATUS="Revision Received"')
    .replace('PlanReview_STATUS="@@"', 'PlanReview_STATUS="Additional Info Required"');
  const D = domain(), got = run(D, swapped, TASKS, HISTORIC);
  assert.deepEqual(plain(review(D, got.permits.get(s03.record), 'plan').cat), s04.expect.plan);
  assert.deepEqual(plain(review(D, got.permits.get(s04.record), 'plan').cat), s03.expect.plan);
});

test('DV5: the live list alone never adds a permit other than a Zoning Letter, and its rows never cross permits', () => {
  if (ONLY) return;
  const D = domain(), permits = new Map();
  D.mergeTaskRows(permits, D.parseTasksXml(TASKS));
  const letters = DOC.cases.filter(c => !c.expect.main && c.expect.views.includes('sign')).map(c => c.record).sort();
  assert.deepEqual(Array.from(permits.keys()).sort(), letters);
  const got = run(D, MAIN, TASKS, HISTORIC);
  got.permits.forEach((p, rid) => (p.wf_tasks || []).forEach(t => assert.ok(TASKS.includes('RecordID="' + rid + '" ProcessId="' + t.id.split('/')[0] + '"'), rid)));
});

test('DV5: foreign or malformed answers are refused, not read', () => {
  const D = domain();
  assert.throws(() => D.parseTasksXml(HISTORIC));
  assert.throws(() => D.parseHistoricXml(TASKS));
  assert.throws(() => D.parseTasksXml(TASKS.replace(/ Task="[^"]*"/, '')), /no RecordID or Task/);
  assert.throws(() => D.parseReportXml(TASKS));
});
