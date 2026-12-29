"use strict";
// CO2 decision audit, page stage (7.29). The answer the real CO_SQL returns
// for the synthetic decision cases (tests/fixtures/co_cases_answer.xml, made
// by tools/make_co_cases.py and checked by tests/test_co_cases.py) goes
// through the page's own reader, merge and verdict, and each permit must land
// in the group with the open items and flags written by hand for its case
// (tests/fixtures/co_cases.json). Rows are shuffled and link entries repeated
// per seed; permits are matched by the full parent key. A failure names the
// first differing stage (reader, group, reason, open, flags), the case and
// the seed. CO_CASE_SEED=<n> adds a seed; CO_CASE=<id> checks one case.
// Replay: CO_CASE=R11 CO_CASE_SEED=7 node --test tests/js/co-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const ANSWER = fs.readFileSync(path.join(__dirname, '../fixtures/co_cases_answer.xml'), 'utf8');
const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/co_cases.json'), 'utf8')).cases;
const ONLY = process.env.CO_CASE || '';
const SEEDS = [0, 1, 2, 3, 4, 5].concat(process.env.CO_CASE_SEED ? [Number(process.env.CO_CASE_SEED)] : []);
const GROUPS = {ready: 'Permit Ready To Issue', waiting: 'Needs Review', cleanup: 'Other'};

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 20);
  return D;
}
function rng(seed) {      // small deterministic generator (mulberry32)
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// The answer with its rows shuffled and, for some rows, a link entry repeated.
function variant(seed) {
  if (!seed) return ANSWER;
  const r = rng(seed), lines = ANSWER.split('\n'), rows = lines.filter(l => l.startsWith('<Details '));
  const changed = rows.map(l => r() < 0.3 ? l.replace(/ Links="([^"|]+)/, (m, first) => ' Links="' + first + '|' + first) : l);
  for (let i = changed.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [changed[i], changed[j]] = [changed[j], changed[i]]; }
  const head = lines.filter(l => !l.startsWith('<Details ') && !l.startsWith('</Details_Collection>'));
  return head.join('\n') + '\n' + changed.join('\n') + '\n</Details_Collection></Certificates></Report>\n';
}
const keyOf = parts => ['MADISON'].concat(parts).join('/');
const sorted = list => Array.from(list).sort();

function run(D, text) {
  const rows = D.parseCertificatesXml(text), permits = new Map();
  D.mergeCertificateRows(permits, rows);
  const out = new Map();
  for (const row of rows) {
    const p = permits.get(row.RecordID.trim());
    out.set(keyOf([row.AccelaID1, row.AccelaID2, row.AccelaID3]), {p, t: p.cof_item});
  }
  return out;
}

// The first stage at which a case differs, or null.
function compare(D, got) {
  for (const c of CASES) {
    if (ONLY && c.id !== ONLY) continue;
    const key = keyOf(c.key.slice(1)), e = c.expect, g = got.get(key);
    const where = c.id + ' (' + c.title + ')';
    if (!e.listed) { if (g) return 'reader: ' + where + ' is listed but should not be'; continue; }
    if (!g) return 'reader: ' + where + ' is missing';
    const v = g.t.verdict;
    if (v.group !== e.group) return 'group: ' + where + ' is ' + v.group + ', expected ' + e.group + ' [' + v.open.concat(v.flags).join('; ') + ']';
    if (D.certificateCategory(g.t)[0] !== GROUPS[e.group]) return 'card: ' + where;
    if (e.group === 'cleanup' && v.reason !== e.reason) return 'reason: ' + where + ' says ' + v.reason;
    if (JSON.stringify(sorted(v.open)) !== JSON.stringify(e.open)) return 'open: ' + where + ' ' + JSON.stringify(sorted(v.open));
    if (JSON.stringify(sorted(v.flags)) !== JSON.stringify(e.flags)) return 'flags: ' + where + ' ' + JSON.stringify(sorted(v.flags));
    // The row: its status, then every open item and every flag in words.
    const says = {ready: g.t.coTask.status || 'Ready To Issue', waiting: 'Waiting: ' + e.open.length + ' open', cleanup: e.reason}[e.group];
    if (g.t.status !== says) return 'status: ' + where + ' says ' + g.t.status;
    // 7.78: no "Check by hand" before a flag; a closed-out permit that is
    // already named as open is not named twice.
    const said = x => g.t.comments.includes(x) || (m => m && g.t.comments.includes(m[1] + ' ' + m[2] + ': ' + m[3] + ', cannot be finished'))(/^(.+) permit (\S+) is (.+)$/.exec(x));
    if (e.open.concat(e.flags).some(x => !said(x)) || /check by hand/i.test(g.t.comments))
      return 'comments: ' + where + ' ' + g.t.comments;
    if (e.days !== undefined) {
      const task = D.reviewTasks(g.p, 'cof')[0];
      if (task.days !== (e.days === 'none' ? null : e.days) || D.taskColour(task) !== (e.days === 'none' ? 'unknown' : 'green')) return 'days: ' + where + ' ' + task.days + ' ' + D.taskColour(task);
    }
    if (e.start_from !== undefined && g.t.coTask.startFrom !== e.start_from) return 'start-from: ' + where + ' ' + g.t.coTask.startFrom;
  }
  if (ONLY) return null;
  const listed = CASES.filter(c => c.expect.listed).length;
  if (got.size !== listed) return 'reader: ' + got.size + ' permits, expected ' + listed;
  return null;
}

test('CO2: every case lands in its hand-written group with its reasons and flags, for every seed', () => {
  for (const seed of SEEDS) {
    const D = domain(), problem = compare(D, run(D, variant(seed)));
    assert.equal(problem, null, 'stage ' + problem + ', seed ' + seed + '; replay: CO_CASE_SEED=' + seed);
  }
});

test('CO2: the cases cover every group, every manual flag and both commercial and residential permits', () => {
  const listed = CASES.filter(c => c.expect.listed);
  for (const g of ['ready', 'waiting', 'cleanup']) assert.ok(listed.filter(c => c.expect.group === g).length >= 15, g);
  const flags = new Set(listed.flatMap(c => c.expect.flags || []).map(f => f.replace(/ [A-Z]{6}-2099-\d+ /, ' # ')));
  for (const f of ['No Fire Inspection task', 'No electrical permit linked', 'No HVAC permit linked',
    'No plumbing permit linked', 'HVAC permit # is Void', 'Some related records could not be read']) assert.ok(flags.has(f), f);
  assert.ok(listed.some(c => c.record.startsWith('BLDNCC')) && listed.some(c => c.record.startsWith('BLDNRC')));
  // No Ready permit carries an open item: a false Ready cannot be hand-written either.
  assert.equal(listed.filter(c => c.expect.group === 'ready' && c.expect.open.length).length, 0);
});

test('CO2: a deliberately wrong expectation is reported with its stage, case and seed', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, variant(2));
  const first = CASES.find(c => c.expect.listed && c.expect.group === 'ready');
  const saved = first.expect.group;
  first.expect.group = 'waiting';
  try { assert.match(compare(D, got), new RegExp('^group: ' + first.id + ' ')); }
  finally { first.expect.group = saved; }
});

test('CO2: a repeated row or two permits under one record number refuse the whole answer', () => {
  const D = domain(), row = ANSWER.split('\n').find(l => l.startsWith('<Details '));
  assert.throws(() => D.parseCertificatesXml(ANSWER.replace(row, row + '\n' + row)), /duplicate/);
  const other = row.replace(/AccelaID3="\d+"/, 'AccelaID3="99999"').replace(/FinalResult="[^"]*"/, 'FinalResult="Failed"');
  assert.throws(() => D.parseCertificatesXml(ANSWER.replace(row, row + '\n' + other)), /duplicate/);
});

test('CO2: a missing issue date holds one permit and keeps every other one', () => {
  const D = domain(), got = run(D, ANSWER);
  const held = CASES.find(c => c.id === 'R11');
  const g = got.get(keyOf(held.key.slice(1)));
  assert.equal(g.t.issued, null);
  // 7.41: Days count from the certificate task start, which is still known.
  assert.ok(g.t.date instanceof Date && g.t.coTask.start === g.t.date);
  assert.deepEqual(Array.from(g.t.verdict.open), ['Verify the issue date']);
  assert.ok(Array.from(got.values()).filter(x => x.t.verdict.group === 'ready').length > 20);
});

test('CO2: a copy that is not current, or conflicting Accela ids, holds every case: never Ready, never Clean-up', () => {
  const D = domain(), got = run(D, ANSWER);
  const holds = [[false, false, 'Refresh Certificate of Occupancy before acting'], [true, true, 'Verify conflicting Accela IDs']];
  for (const c of CASES.filter(x => x.expect.listed && (!ONLY || x.id === ONLY))) {
    const t = got.get(keyOf(c.key.slice(1))).t;
    for (const [current, conflict, item] of holds) {
      D.setCertificateVerdict(t, current, conflict);
      assert.equal(t.verdict.group, 'waiting', c.id + ': ' + item);
      assert.deepEqual(sorted(t.verdict.open), sorted(c.expect.open.concat([item])), c.id);
    }
    D.setCertificateVerdict(t, true, false);
    assert.equal(t.verdict.group, c.expect.group, c.id + ' is itself again');
  }
});

test('CO2: a link entered twice is one related record', () => {
  const D = domain();
  const one = 'BLDNRE-2099-0000101~New Electrical~Issued~Approved~2026-10-10';
  assert.equal(D.parseCertificateLinks(one + '|' + one).links.length, 1);
  assert.equal(D.parseCertificateLinks(one + '|' + one.replace('Approved', 'Failed')).links.length, 2);
});

test('D-30: a task completed before with no start date shows no date and no days, and says why', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, ANSWER), of = id => got.get(keyOf(CASES.find(c => c.id === id).key.slice(1)));
  const since = g => /<dt>Task Active Since<\/dt><dd>(.*?)<\/dd>/.exec(D.certificateDetailHtml(g.p))[1].replace(/<[^>]*>/g, '');
  const SAYS = 'Not reported; the task was completed before, so no days are counted';
  const listed = CASES.filter(c => c.expect.listed), none = listed.filter(c => {
    const t = of(c.id).t; return !t.coTask.start && ['Y', 'U'].includes((c.expect.row || {}).CoTaskReopened); });
  assert.ok(none.length > 6, String(none.length));
  for (const c of none.concat([CASES.find(x => x.id === 'N05')])) {
    const g = of(c.id), clock = D.recordClock(g.p, 'co');
    assert.equal(g.t.date, null, c.id);
    assert.deepEqual([clock.days, clock.date], [null, ''], c.id);
    assert.equal(since(g), SAYS, c.id);
    assert.match(g.t.comments, /^Task start date not reported(; |$)/, c.id);
    // What stays visible of the row's comment, long or short.
    const shown = D.trackCommentsHtml(g.t.comments).replace(/<span class="trk-c-more">.*$/, '');
    assert.match(shown, /">Task start date not reported/, c.id);
    // An intake date from another report is never borrowed.
    g.p.intake_date = new Date(2026, 0, 5);
    assert.equal(D.reviewTasks(g.p, 'cof')[0].days, null, c.id);
  }
  // Three trades with no Final: over 160 characters, so it is folded.
  assert.ok(of('N06').t.comments.length > 160);
  assert.match(D.trackCommentsHtml(of('N06').t.comments), /^<details class="task-comments"><summary><span class="trk-c-short">Task start date not reported; Electric /);
  for (const c of listed.filter(c => !none.includes(c) && c.id !== 'N05')) assert.doesNotMatch(of(c.id).t.comments, /start date/, c.id);
  assert.match(since(of('N03')), /^11\/02\/2026 \(estimated from the latest completed earlier workflow step\)$/);
  assert.equal(since(of('N04')), '12/14/2026');
  // Never completed and with no earlier step known: from issue, as before.
  assert.equal(since(of('F29')), 'Not reported; days are counted from issue');
});
