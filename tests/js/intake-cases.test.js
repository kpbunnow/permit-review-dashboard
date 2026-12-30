"use strict";
// DV2 decision verification, page stages: the Online Permits intake queues.
// The answer the real INTAKE_SQL returns for the synthetic cases
// (tests/fixtures/intake_cases_answer.xml; tools/make_intake_cases.py,
// checked by tests/test_intake_cases.py) goes through the page's reader,
// merge, queue, age, views, contacts and daily counts on a fixed clock
// (Wednesday 18 March 2099), and each permit must show what was written by
// hand for its case. Rows are shuffled, repeated and respelled per seed.
// A failure names the stage, the case and the seed.
// Replay: INTAKE_CASE=N02 INTAKE_CASE_SEED=7 node --test tests/js/intake-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const ANSWER = fs.readFileSync(path.join(__dirname, '../fixtures/intake_cases_answer.xml'), 'utf8');
const DOC = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/intake_cases.json'), 'utf8'));
const ONLY = process.env.INTAKE_CASE || '';
const CASES = DOC.cases.filter(c => !ONLY || c.id === ONLY);
const SEEDS = [0, 1, 2, 3, 4, 5].concat(process.env.INTAKE_CASE_SEED ? [Number(process.env.INTAKE_CASE_SEED)] : []);
const TODAY = new Date(2099, 2, 18, 9, 0, 0);
const NOW = new Date();          // fetch times: the page checks freshness on the real clock

function domain(meta) {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(TODAY);
  const live = {ok: true, loading: false, requested: true, at: new Date(NOW), source: 'server', freshness: 'live'};
  D.STATE.reports = {intake: Object.assign({}, live, meta || {}), issuance: Object.assign({}, live), main: Object.assign({}, live)};
  D.STATE.onlineBlocked = false;
  return D;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rowsOf = text => text.split('\n').filter(l => l.startsWith('<Details '));
function withRows(text, rows, collection) {
  const head = text.split('\n').filter(l => !l.startsWith('<Details ') && !l.startsWith('</Details_Collection>'));
  return head.join('\n') + '\n' + rows.join('\n') + '\n</Details_Collection></' + collection + '></Report>\n';
}
// Shuffled, some rows repeated (the reader keeps the first per record), some
// statuses respelled as SQL Server would still read them.
const PADS = [' ', '&#9;', '&#10;', '&#13;&#10;'];   // DV7: a space, a tab, a line break or CRLF
const pad = (r) => PADS[Math.floor(r() * PADS.length)];

function variant(seed) {
  if (!seed) return ANSWER;
  const r = rng(seed);
  let rows = rowsOf(ANSWER).map(l => r() < 0.3 ? l.replace(/ RecordStatus="Online Submittal"/, ' RecordStatus="' + pad(r) + 'ONLINE SUBMITTAL' + pad(r) + '"') : l)
    .map(l => r() < 0.3 ? l.replace(/ IntakeStatus="Add&apos;l Info Req&apos;d"| IntakeStatus="Add'l Info Req'd"/, ' IntakeStatus="ADD\'L INFO REQ\'D' + pad(r) + '"') : l);
  const extra = rows.filter(() => r() < 0.15);
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return withRows(ANSWER, rows.concat(extra), 'Intake');
}
// Values made inside the page's sandbox, as plain data for deepEqual.
const plain = v => JSON.parse(JSON.stringify(v));
const keyOf = parts => ['MADISON'].concat(parts).join('/');
const QUEUE_VIEW = {intake: 'intake', needinfo: 'needinfo', other: 'intakeother'};

function run(D, intakeText, issuanceText) {
  const permits = new Map(), rows = D.parseIntakeXml(intakeText);
  D.mergeIntakeRows(permits, rows);
  if (issuanceText) D.mergeIssuanceRows(permits, D.parseIssuanceXml(issuanceText));
  const records = Array.from(permits.values()), out = new Map();
  for (const row of rows) {
    const p = permits.get(row.RecordID.trim()), t = p.itk_item;
    const view = QUEUE_VIEW[D.intakeItemQueue(t)];
    const clock = D.recordClock(p, view);
    const level = D.ageUrgency(clock.days, D.thresholdsFor(clock.cat, clock.sub, 'itk')).state;
    out.set(keyOf([row.AccelaID1, row.AccelaID2, row.AccelaID3]), {p, t, queue: D.intakeItemQueue(t), days: clock.days, level,
      views: D.REVIEW_TYPES.map(v => v.id).filter(v => D.permitInReviewType(p, v, records, NOW)).sort()});
  }
  return {out, permits};
}

function compare(D, got, cases) {
  for (const c of cases || CASES) {
    const e = c.expect, g = got.out.get(keyOf(c.key.slice(1))), where = c.id + ' (' + c.title + ')';
    if (!e.listed) { if (g) return 'reader: ' + where + ' is listed but should not be'; continue; }
    if (!g) return 'reader: ' + where + ' is missing';
    if (g.p.record_id !== c.record) return 'parent: ' + where + ' belongs to ' + g.p.record_id;
    if (g.queue !== e.queue) return 'queue: ' + where + ' is ' + g.queue + ', expected ' + e.queue;
    if (g.t.status.toLowerCase().trim() !== e.shown.toLowerCase()) return 'status: ' + where + ' shows ' + JSON.stringify(g.t.status);
    if (g.days !== e.days) return 'age: ' + where + ' is ' + g.days + ' business days, expected ' + e.days;
    if (g.level !== e.level) return 'warning: ' + where + ' is ' + g.level + ', expected ' + e.level;
    if (JSON.stringify(g.views) !== JSON.stringify(e.views)) return 'views: ' + where + ' ' + JSON.stringify(g.views);
    const people = Object.keys(g.p.contacts).length + Object.keys(g.p.designers).length;
    if (people !== e.contacts) return 'contacts: ' + where + ' has ' + people;
    const staff = D.taskStaff(D.reviewTasks(g.p, 'itk')[0]);
    if (staff !== (e.staff || '')) return 'staff: ' + where + ' names ' + JSON.stringify(staff);
    // A respelled status (variant) is quoted in the comment as it came.
    if ((g.t.comments || '').toLowerCase() !== e.comments.toLowerCase()) return 'comments: ' + where + ' ' + JSON.stringify(g.t.comments);
    if (g.queue === 'intake' && D.reviewTypeDef('intake').categoryNames[D.intakeCategory(g.t)[0]] !== (e.card || 'New Submissions')) return 'card: ' + where + ' is in ' + D.intakeCategory(g.t)[0];
  }
  return null;
}
const handCounts = cases => cases.filter(c => c.expect.listed).reduce((n, c) => (n[c.expect.queue]++, n),
  // B01-B03, B06, B12 and B14: trade permits in Intake that are no online submittal.
  {intake: 0, needinfo: 0, other: 0, trades: cases.filter(c => /^B(01|02|03|06|12|14|16)$/.test(c.id)).length});

test('DV2: every case shows its hand-written queue, status, age, warning, views and contacts, for every seed', () => {
  for (const seed of SEEDS) {
    const D = domain(), problem = compare(D, run(D, variant(seed)));
    assert.equal(problem, null, 'stage ' + problem + ', seed ' + seed + '; replay: INTAKE_CASE_SEED=' + seed);
  }
});

test('DV2: the daily counts are the queues, and only a current live read counts', () => {
  if (ONLY) return;
  for (const seed of SEEDS) {
    const D = domain(), got = run(D, variant(seed));
    const obs = D.intakeTrendObservation(got.permits, D.STATE.reports.intake, NOW);
    assert.deepEqual(plain(obs.counts), handCounts(DOC.cases), 'stage daily-counts, seed ' + seed);
  }
  for (const meta of [{ok: false}, {source: 'file'}, {freshness: 'daily'}, {at: new Date(NOW.getTime() + 3600000)},
    {at: new Date(NOW.getTime() - 3 * 86400000)}, {loading: true}]) {
    const D = domain(meta), got = run(D, ANSWER);
    assert.equal(D.intakeTrendObservation(got.permits, D.STATE.reports.intake, NOW), null, JSON.stringify(meta));
  }
});

test('DV2: a Building Code permit at Intake leaves the queue but stays in the daily count (explained difference)', () => {
  if (ONLY) return;
  // OP1 asks for the pre-exclusion daily counts to be reconciled with the
  // queues; until the owner decides, the difference is exactly the records
  // another view owns.
  const D = domain(), got = run(D, ANSWER), c = DOC.cases.find(x => x.id === 'I01');
  const p = got.out.get(keyOf(c.key.slice(1))).p;
  D.mergeRow(p, {RECORD_ID: c.record, PlanReview_STATUS: 'In Review', ACTIVE_WORKFLOW: 'Plan Review'});
  const records = Array.from(got.permits.values());
  assert.equal(D.permitInReviewType(p, 'intake', records, NOW), false);
  assert.equal(D.permitInReviewType(p, 'plan', records, NOW), true);
  const counts = D.intakeTrendObservation(got.permits, D.STATE.reports.intake, NOW).counts;
  const shown = records.filter(x => D.permitInReviewType(x, 'intake', records, NOW)).length;
  assert.equal(counts.intake - shown, 1);
});

test('DV2: a deliberately changed fact is reported with its stage and case', () => {
  if (ONLY) return;
  const D = domain(), row = rowsOf(ANSWER).find(l => l.indexOf('Synthetic case N02"') > 0);
  assert.match(compare(D, run(D, ANSWER.replace(row, row.replace('IntakeStatusDate="2099-03-09"', 'IntakeStatusDate="2099-03-10"')))), /^age: N02 /);
  const D2 = domain(), i03 = rowsOf(ANSWER).find(l => l.indexOf('Synthetic case I03"') > 0);
  assert.match(compare(D2, run(D2, ANSWER.replace(i03, i03.replace('RecordStatus="Online Submittal"', 'RecordStatus="In Process"')))), /^queue: I03 /);
});

test('DV2: a paired swap of two queues keeps the totals', () => {
  if (ONLY) return;
  const D = domain();
  const a = rowsOf(ANSWER).find(l => l.indexOf('Synthetic case I02"') > 0);
  const b = rowsOf(ANSWER).find(l => l.indexOf('Synthetic case O01"') > 0);
  const swapped = ANSWER.replace(a, a.replace('RecordStatus="Online Submittal"', 'RecordStatus="In Process"'))
    .replace(b, b.replace('RecordStatus="In Process"', 'RecordStatus="Online Submittal"'));
  const got = run(D, swapped);
  const q = id => got.out.get(keyOf(DOC.cases.find(c => c.id === id).key.slice(1))).queue;
  assert.deepEqual([q('I02'), q('O01')], ['other', 'intake']);
  assert.deepEqual(plain(D.intakeTrendObservation(got.permits, D.STATE.reports.intake, NOW).counts), handCounts(DOC.cases));
});

test('DV2: one permit from submission through missing information and resubmission to Ready To Issue', () => {
  const seen = [];
  for (const step of DOC.sequence) {
    const D = domain(), got = run(D, step.answer, step.issuance_answer);
    assert.equal(compare(D, got, [step]), null, 'stage sequence ' + step.id + ' (' + step.title + ')');
    const p = got.permits.get(step.record);
    const views = p ? D.REVIEW_TYPES.map(v => v.id).filter(v => D.permitInReviewType(p, v, Array.from(got.permits.values()), NOW)).sort() : [];
    assert.deepEqual(plain(views), step.expect.views, 'views ' + step.id);
    if (step.expect.issue) assert.equal(D.reviewTasks(p, 'iss')[0].sub, step.expect.issue, 'issuance ' + step.id);
    seen.push(views.join('+') || 'none');
  }
  assert.deepEqual(seen, ['intake', 'needinfo', 'intake', 'issue']);
});

test('DV2: the age warnings skip City holidays', () => {
  if (ONLY) return;
  // Weekdays only, counted here day by day: what the age would be if the
  // office never closed. It confirms the case spans a closure.
  const weekdays = (from, to) => {
    let n = 0;
    for (const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1); d <= to; d.setDate(d.getDate() + 1))
      if (d.getDay() % 6) n++;
    return n;
  };
  for (const c of DOC.holidays) {
    const D = domain();
    D.STATE.today = new Date(c.now.replace(' ', 'T'));
    const got = run(D, c.answer);
    assert.equal(compare(D, got, [c]), null, 'stage holidays ' + c.id + ' on ' + c.now);
    const p = got.permits.get(c.record), start = p.itk_item.date || p.itk_item.filed;
    assert.equal(weekdays(start, D.STATE.today), c.plain, c.id + ' weekdays');
    assert.equal(c.plain === c.expect.days, c.id === 'H14', c.id + ' spans a closure');
  }
});

// The real refresh path: the page keeps running, each source's answer is
// replaced and every record is built again (combineReports).
test('DV2: refreshes in one page move permits between queues and change assignees, and nothing else', () => {
  if (ONLY) return;
  const D = domain(), queues = {intake: 'intake', needinfo: 'needinfo', other: 'intakeother'};
  const assigned = [], issued = [];
  for (const step of DOC.refreshes) {
    const where = step.id + ' (' + step.title + ')';
    D.REPORT_SOURCES.intake.snapshot = D.parseIntakeXml(step.answer);
    D.REPORT_SOURCES.issuance.snapshot = D.parseIssuanceXml(step.issuance_answer);
    const records = Array.from(D.combineReports().permits.values());
    D.STATE.permits = records;
    const listed = v => records.filter(p => D.permitInReviewType(p, v, records, NOW)).map(p => p.record_id).sort();
    for (const [queue, view] of Object.entries(queues)) {
      const want = step.cases.filter(c => c.expect.queue === queue).map(c => c.record).sort();
      assert.deepEqual(plain(listed(view)), want, view + ' ' + where);
      assert.equal(D.queueChipCount(D.reviewTypeDef(view), 'issue', D.STATE.reports), String(want.length), view + ' chip ' + where);
    }
    for (const c of step.cases.filter(x => x.expect.listed)) {
      const p = records.find(x => x.record_id === c.record), t = D.reviewTasks(p, 'itk')[0], e = c.expect;
      const clock = D.recordClock(p, queues[e.queue]);
      assert.equal(clock.days, e.days, 'age ' + c.id + ' ' + where);
      assert.equal(D.ageUrgency(clock.days, D.thresholdsFor(clock.cat, clock.sub, 'itk')).state, e.level, 'warning ' + c.id + ' ' + where);
      assert.equal(D.taskStaff(t), e.staff || '', 'staff ' + c.id + ' ' + where);
      // Unassigned Only lists a record exactly while nobody has it.
      assert.equal(D.taskMatchesQueue(t, 'online-unassigned', ''), !e.staff, 'unassigned ' + c.id + ' ' + where);
      if (c.id === 'A') assigned.push(D.taskStaff(t));
    }
    const atIssuance = listed('issue');
    assert.deepEqual(plain(atIssuance), step.issue_staff ? [step.cases[2].record] : [], 'issue ' + where);
    if (atIssuance.length) issued.push(D.taskStaff(D.reviewTasks(records.find(p => p.record_id === atIssuance[0]), 'iss')[0]));
  }
  assert.deepEqual(assigned, ['', 'Pat Example', 'Sam Test', '', '']);
  assert.deepEqual(issued, ['Pat Example', 'Sam Test']);
});

test('DV2: a malformed or foreign answer is refused whole', () => {
  if (ONLY) return;
  const D = domain();
  assert.throws(() => D.parseIntakeXml(ANSWER.replace(/ FiledDate="[^"]*"/, '')), /FiledDate/);
  assert.throws(() => D.parseIntakeXml(ANSWER.replace(/"DashboardOnlineIntake"/g, '"Other"')), /not the dashboard/);
});
