"use strict";
// DV3 decision verification, page stages: the Issued permits list, its six
// queues and an issued permit's inspection history. The answers the real
// ISSUED_SQL, ISSUED_INSPECTIONS_SQL and INSPECTIONS_SQL return for the
// synthetic cases (tests/fixtures/issued_cases_answer.xml,
// issued_inspections_cases_answer.xml, inspections_cases_answers.json;
// tools/make_issued_cases.py, checked by tests/test_issued_cases.py) go
// through the page's readers, merges, queue selectors, cards and Full
// details on a fixed clock (Wednesday 18 March 2099), and each permit must
// show what was written by hand for its case. Rows are shuffled, repeated
// and respelled per seed. A failure names the stage, the case and the seed.
// Replay: ISSUED_CASE=Q18 ISSUED_CASE_SEED=7 node --test tests/js/issued-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const FIX = path.join(__dirname, '../fixtures');
const LIST = fs.readFileSync(path.join(FIX, 'issued_cases_answer.xml'), 'utf8');
const SUMMARY = fs.readFileSync(path.join(FIX, 'issued_inspections_cases_answer.xml'), 'utf8');
const HISTORY = JSON.parse(fs.readFileSync(path.join(FIX, 'inspections_cases_answers.json'), 'utf8'));
const DOC = JSON.parse(fs.readFileSync(path.join(FIX, 'issued_cases.json'), 'utf8'));
const ONLY = process.env.ISSUED_CASE || '';
const CASES = DOC.cases.filter(c => !ONLY || c.id === ONLY);
const SEEDS = [0, 1, 2, 3, 4, 5].concat(process.env.ISSUED_CASE_SEED ? [Number(process.env.ISSUED_CASE_SEED)] : []);
const TODAY = new Date(2099, 2, 18, 9, 0, 0);
const NOW = new Date();          // fetch times: the page checks freshness on the real clock
const QUEUES = ['needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired'];
// The card each queue files a permit under, by hand from the staff
// definitions (6.43): where its inspections stand, or how long ago it failed.
const CARD = {
  needinsp: {none: 'Not scheduled', scheduled: 'Inspection scheduled'},
  nextinsp: {completed: 'Nothing scheduled', scheduled: 'Next inspection scheduled'},
  failinsp: {recent: 'Failed 31\u201390 days ago', long: 'Failed over 90 days ago', undated: 'Failed, date not reported'},
  expiring: {none: 'Never inspected', completed: 'Inspected, nothing scheduled', scheduled: 'Inspection scheduled'}
};
CARD.renewal = CARD.expired = CARD.expiring;
// The Issued permits list's own cards, by calendar days since issued (6.38).
const AGE_CARD = {month: 'Issued in the last 30 days', quarter: 'Issued 31\u201390 days ago',
  year: 'Issued 91 days to a year ago', older: 'Issued over a year ago'};
const NOT_LOADED = 'Inspections not loaded';

function domain(today) {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(today || TODAY);
  const live = {ok: true, loading: false, requested: true, at: new Date(NOW), source: 'server', freshness: 'live'};
  D.STATE.reports = {issued: Object.assign({}, live), issuedInspections: Object.assign({}, live)};
  return D;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rowsOf = text => text.split('\n').filter(l => l.startsWith('<Details '));
function withRows(text, rows) {
  const head = text.split('\n').filter(l => !l.startsWith('<Details ') && !l.startsWith('</Details_Collection>'));
  const tail = text.split('\n').find(l => l.startsWith('</Details_Collection>'));
  return head.join('\n') + '\n' + rows.join('\n') + '\n' + tail + '\n';
}
function shuffle(rows, r) {
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return rows;
}
// Shuffled; some list rows repeated (one row per permit: the merge keeps the
// first); results respelled as the database still compares them.
const PADS = [' ', '&#9;', '&#10;', '&#13;&#10;'];   // DV7: a space, a tab, a line break or CRLF
const pad = (r) => PADS[Math.floor(r() * PADS.length)];

function variant(seed) {
  if (!seed) return {list: LIST, summary: SUMMARY};
  const r = rng(seed), list = rowsOf(LIST);
  const summary = rowsOf(SUMMARY).map(l => r() < 0.5 ? l.replace(/LastInspectionResult="Failed"/, 'LastInspectionResult="' + pad(r) + 'failed' + pad(r) + '"') : l);
  return {list: withRows(LIST, shuffle(list.concat(list.filter(() => r() < 0.15)), r)),
          summary: withRows(SUMMARY, shuffle(summary, r))};
}
const plain = v => JSON.parse(JSON.stringify(v));
const keyOf = parts => ['MADISON'].concat(parts).join('/');
const dayText = iso => iso ? iso.slice(5, 7) + '/' + iso.slice(8, 10) + '/' + iso.slice(0, 4) : '';

function run(D, listText, summaryText, today) {
  const permits = new Map(), now = today || TODAY;
  const rows = D.parseIssuedXml(listText);
  const merged = D.mergeIssuedRows(permits, rows);
  const companion = summaryText === null ? null : D.mergeIssuedInspectionRows(permits, D.parseIssuedInspectionsXml(summaryText));
  const records = Array.from(permits.values()), out = new Map();
  const views = D.REVIEW_TYPES.map(v => v.id);
  for (const row of rows) {
    const p = permits.get(row.RecordID.trim()), t = p.isd_item;
    const k = keyOf([row.AccelaID1, row.AccelaID2, row.AccelaID3]);
    if (out.has(k)) continue;
    const member = views.filter(v => D.permitInReviewType(p, v, records, now)).sort();
    const cards = {};
    member.filter(v => QUEUES.includes(v)).forEach(v => {
      const rt = D.REVIEW_TYPES.find(x => x.id === v);
      const task = D.viewTasks(rt, p, D.tasksFor(p, 'isd'))[0];
      cards[v] = rt.categoryNames[task.cat];
    });
    const own = D.REVIEW_TYPES.find(x => x.id === 'issued');
    const age = own.categoryNames[D.viewTasks(own, p, D.tasksFor(p, 'isd'))[0].cat];
    out.set(k, {p, t, views: member, cards, age, state: D.inspectionSummaryState(t.insp)});
  }
  return {out, permits, merged, companion, now};
}
// What a row says is scheduled, and its reason in Failed Inspection Needs Follow-up.
function lineOf(D, p, now) {
  const html = D.issuedRowLineHtml(p, p.isd_item, now);
  const text = re => { const m = re.exec(html); return m ? m[1].replace(/<[^>]*>/g, '') : ''; };
  const next = Array.from(html.matchAll(/<span class="isd-next[^"]*">([^<]*)<\/span>/g), m => m[1]).join(' \u00b7 ');
  return {next, why: text(/data-why="failinsp">([^<]*)</)};
}

function expectedComments(e) {
  const parts = e.balance ? ['Balance due ' + e.balance] : [];
  if (!e.done) parts.push('No completed inspections');
  else if (e.last) parts.push('Last inspection ' + (dayText(e.last[3]) || 'date not reported') + ' (' + e.last[2] + ', ' + e.last[1] + ')');
  // TRIAL-34-P: where a case gives the row's words, the comment says the same.
  if (e.pending) parts.push(e.says ? e.says.split(' \u00b7 ').join('; ').replace('Scheduled, no date reported', 'Inspection scheduled') :
    e.next ? 'Next scheduled ' + dayText(e.next) : 'Inspection scheduled');
  return parts.join('; ');
}

function compare(D, got, cases) {
  for (const c of cases || CASES) {
    const e = c.expect, g = got.out.get(c.key.join('/')), where = c.id + ' (' + c.title + ')';
    if (!e.listed) { if (g) return 'reader: ' + where + ' is listed but should not be'; continue; }
    if (!g) return 'reader: ' + where + ' is missing';
    if (g.p.record_id !== c.record) return 'parent: ' + where + ' belongs to ' + g.p.record_id;
    if (D.fmtDate(g.t.date) !== dayText(e.issued)) return 'issued-date: ' + where + ' ' + D.fmtDate(g.t.date);
    if ((g.t.reviewer || null) !== e.staff) return 'staff: ' + where + ' ' + JSON.stringify(g.t.reviewer);
    if (JSON.stringify(g.views) !== JSON.stringify(e.views.slice().sort())) return 'views: ' + where + ' ' + JSON.stringify(g.views);
    if (g.state !== e.state) return 'inspection-state: ' + where + ' is ' + g.state + ', expected ' + e.state;
    const i = g.t.insp;
    // nextDate is the next one from today on (the email field); the earliest
    // can be past (TRIAL-34-P).
    if (i.done !== e.done || i.pending !== e.pending || D.fmtDate(i.nextDate) !== dayText(e.upcoming)) {
      return 'summary: ' + where + ' ' + JSON.stringify([i.done, i.pending, D.fmtDate(i.nextDate)]);
    }
    const line = lineOf(D, g.p, got.now), says = e.says || (!e.pending ? 'Nothing scheduled' :
      e.next ? 'Next scheduled ' + dayText(e.next) : 'Scheduled, no date reported');
    if (line.next !== says) return 'row-words: ' + where + ' ' + JSON.stringify(line.next) + ', expected ' + JSON.stringify(says);
    if (!!line.why !== e.views.includes('failinsp') || (e.why && line.why !== e.why)) return 'row-reason: ' + where + ' ' + JSON.stringify(line.why);
    const last = e.last ? [String(e.last[0]), e.last[1], dayText(e.last[3])] : ['', '', ''];
    if (JSON.stringify([i.lastId, i.lastType, D.fmtDate(i.lastDate)]) !== JSON.stringify(last)) {
      return 'latest: ' + where + ' ' + JSON.stringify([i.lastId, i.lastType, D.fmtDate(i.lastDate)]);
    }
    // D-22: no date is invented, nor a count of days from one.
    if (e.last && !e.last[3]) {
      const html = D.issuedRowLineHtml(g.p, g.t, got.now), text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      if (!text.toLowerCase().includes((e.last[2] + ' ' + e.last[1] + ' Date not reported').toLowerCase())) return 'undated-row: ' + where + ' ' + text;
      const why = (/data-why="nextinsp">([^<]*)</.exec(html) || [])[1] || '';
      if (why !== (e.views.includes('nextinsp') ? 'Last inspection date not reported' : '')) return 'undated-reason: ' + where + ' ' + why;
      if (/Last completed|days? ago|today/.test(text)) return 'undated-days: ' + where + ' ' + text;
    }
    if (e.age && g.age !== AGE_CARD[e.age]) return 'age-card: ' + where + ' is ' + JSON.stringify(g.age);
    for (const q of Object.keys(g.cards)) {
      const want = CARD[q][q === 'failinsp' ? e.failed : e.card || e.state];
      if (g.cards[q] !== want) return 'card: ' + where + ' in ' + q + ' is ' + JSON.stringify(g.cards[q]) + ', expected ' + JSON.stringify(want);
    }
    if (g.t.comments.toLowerCase() !== expectedComments(e).toLowerCase()) return 'comments: ' + where + ' ' + JSON.stringify(g.t.comments);
  }
  return null;
}

test('DV3: every case shows its hand-written views, cards, inspection summary and latest inspection, for every seed', () => {
  for (const seed of SEEDS) {
    const D = domain(), v = variant(seed), problem = compare(D, run(D, v.list, v.summary));
    assert.equal(problem, null, 'stage ' + problem + ', seed ' + seed + '; replay: ISSUED_CASE_SEED=' + seed);
  }
});

test('DV3: Full details lists each permit\'s own inspections newest first, starting with the summary\'s latest', () => {
  for (const seed of SEEDS) {
    const D = domain(), got = run(D, LIST, SUMMARY), r = rng(seed + 1);
    for (const c of CASES.filter(c => c.expect.listed)) {
      const g = got.out.get(c.key.join('/')), text = HISTORY[c.record], where = c.id + ' seed ' + seed;
      const rows = D.parseScopedAnswer('inspections', seed ? withRows(text, shuffle(rowsOf(text), r)) : text, 'test').rows;
      const listed = D.inspectionRows(g.p, rows).map(x => x.InspectionId);
      assert.equal(listed.length, c.expect.done, 'stage history-count: ' + where);
      if (c.expect.history) assert.deepEqual(plain(listed), c.expect.history.map(String), 'stage history-order: ' + where);
      if (c.expect.done) assert.equal(listed[0], g.t.insp.lastId, 'stage history-latest: ' + where + ' (same inspection, same parent)');
      const html = D.inspectionsHtml(g.p, {rows});
      for (const [id, note] of Object.entries(c.expect.comments)) {
        const row = html.split('</tr>').find(part => part.includes('data-inspection="' + id + '"'));
        assert.ok(row && row.includes('data-label="Result comment">' + note + '</td>'), 'stage history-comment: ' + where + ' #' + id);
      }
      if (c.id === 'H03') {
        const entry = {rows, source: 'server', freshness: 'live'};
        assert.equal(D.emailInspectionNotes(g.p, g.t.insp, entry), 'Later approval.', where);
      }
      if (!c.expect.done) assert.match(html, /No completed inspections reported/, 'stage history-empty: ' + where);
    }
  }
});

test('DV3: a history answer for another permit, or for no stated request, is refused', () => {
  if (ONLY) return;
  const D = domain(), h01 = DOC.cases.find(c => c.id === 'H01'), text = HISTORY[h01.record];
  const other = DOC.cases.find(c => c.id === 'H02').record;
  assert.throws(() => D.parseScopedAnswer('inspections', text.replace('RecordID="' + h01.record + '"', 'RecordID="' + other + '"'), 'x'), /different request/);
  assert.throws(() => D.parseScopedAnswer('inspections', text.replace(/ DashboardScope="[^"]*"/, ''), 'x'), /which request/);
});

test('DV3: without the inspection summary no inspection queue guesses, and the month queues say so on their cards', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, LIST, null);
  for (const c of DOC.cases.filter(c => c.expect.listed)) {
    const g = got.out.get(c.key.join('/'));
    const months = c.expect.views.filter(v => ['expiring', 'renewal', 'expired'].includes(v));
    assert.deepEqual(plain(g.views), ['issued'].concat(months).sort(), 'stage views-not-loaded: ' + c.id);
    months.forEach(q => assert.equal(g.cards[q], NOT_LOADED, 'stage card-not-loaded: ' + c.id));
    assert.equal(g.state, 'unknown', c.id);
  }
});

test('DV3: a partial or out-of-date summary leaves the unreported permits out of the inspection queues and counts them', () => {
  if (ONLY) return;
  const drop = ['Q02', 'M08'].map(id => DOC.cases.find(c => c.id === id).record);
  const stray = '<Details RecordID="BLDRES-2099-09999" InspectionsDone="0" InspectionsPending="0" />';
  const summary = withRows(SUMMARY, rowsOf(SUMMARY).filter(l => !drop.some(r => l.includes('"' + r + '"'))).concat([stray]));
  const D = domain(), got = run(D, LIST, summary);
  assert.equal(got.companion.missingPermits, 2, 'stage companion-missing');
  assert.equal(got.companion.skipped, 1, 'stage companion-stray: a summary row for a permit the list does not hold');
  assert.ok(!got.permits.has('BLDRES-2099-09999'), 'the summary never adds a permit');
  const q02 = got.out.get(keyOf(DOC.cases.find(c => c.id === 'Q02').key.slice(1)));
  assert.deepEqual(plain(q02.views), ['issued'], 'stage views-partial: Q02');
  const m08 = got.out.get(keyOf(DOC.cases.find(c => c.id === 'M08').key.slice(1)));
  assert.deepEqual(plain(m08.views), ['expiring', 'issued'], 'stage views-partial: M08');
  assert.equal(m08.cards.expiring, NOT_LOADED, 'stage card-partial: M08');
  const rest = DOC.cases.filter(c => !['Q02', 'M08'].includes(c.id));
  assert.equal(compare(D, got, rest), null, 'the other permits are unchanged');
});

test('DV3: one changed synthetic fact fails with its case, and restoring it passes', () => {
  if (ONLY) return;
  const q01 = DOC.cases.find(c => c.id === 'Q01'), q12 = DOC.cases.find(c => c.id === 'Q12');
  const day91 = '2098-12-17';
  let D = domain(), list = LIST.replace(new RegExp('(RecordID="' + q01.record + '" IssuedDate=")[^"]*'), '$1' + day91);
  assert.match(compare(D, run(D, list, SUMMARY)), /^issued-date: Q01 /);
  D = domain();
  const changed = JSON.parse(JSON.stringify(DOC.cases));
  Object.assign(changed.find(c => c.id === 'Q01').expect, {issued: day91, views: ['issued', 'needinsp']});
  assert.equal(compare(D, run(D, list, SUMMARY), changed), null, 'the hand expectation for 91 days: Needs Inspection');
  D = domain();
  const summary = SUMMARY.replace(new RegExp('(RecordID="' + q12.record + '"[^>]*LastInspectionResult=")Failed'), '$1Approved');
  assert.match(compare(D, run(D, LIST, summary)), /^views: Q12 /);
  D = domain();
  assert.equal(compare(D, run(D, LIST, SUMMARY)), null, 'restored');
});

test('DV3: swapping the same-day results of Q18 and Q19 swaps their Failed Inspection Needs Follow-up membership', () => {
  if (ONLY) return;
  const [a, b] = ['Q18', 'Q19'].map(id => DOC.cases.find(c => c.id === id));
  const resultOf = rec => SUMMARY.match(new RegExp('RecordID="' + rec + '"[^>]*LastInspectionResult="([^"]*)"'))[1];
  const ra = resultOf(a.record), rb = resultOf(b.record);
  const swap = SUMMARY.split('\n').map(l => l.includes('"' + a.record + '"') ? l.replace('LastInspectionResult="' + ra + '"', 'LastInspectionResult="' + rb + '"') :
    l.includes('"' + b.record + '"') ? l.replace('LastInspectionResult="' + rb + '"', 'LastInspectionResult="' + ra + '"') : l).join('\n');
  const before = run(domain(), LIST, SUMMARY), after = run(domain(), LIST, swap);
  const inFail = (got, c) => got.out.get(c.key.join('/')).views.includes('failinsp');
  assert.deepEqual([inFail(before, a), inFail(before, b)], [false, true]);
  assert.deepEqual([inFail(after, a), inFail(after, b)], [true, false]);
});

test('DV3: month boundaries at a month end: a day the month lacks is its last day', () => {
  if (ONLY) return;
  // 31 March 2099: 21 months back is 30 June 2097 (June has no 31st), 24
  // months back 31 March 2097. Each date by hand.
  const today = new Date(2099, 2, 31, 9, 0, 0);
  const rows = [['A', '2097-06-30', ['expiring', 'issued']], ['B', '2097-07-01', ['issued']],
    ['C', '2097-03-31', ['expiring', 'issued']], ['D', '2097-03-30', ['issued', 'renewal']]];
  const list = withRows(LIST, rows.map(([n, d], i) =>
    '<Details RecordID="BLDRES-2099-0980' + i + '" IssuedDate="' + d + '" RecordGroup="Permitting" RecordType="Building" AccelaID1="99ISD" AccelaID2="00000" AccelaID3="0980' + i + '" />'));
  const summary = withRows(SUMMARY, rows.map((_, i) =>
    '<Details RecordID="BLDRES-2099-0980' + i + '" InspectionsDone="1" InspectionsPending="0" LastInspectionDate="2099-03-30" LastInspectionId="1" LastInspectionResult="Approved" />'));
  const got = run(domain(today), list, summary, today);
  rows.forEach(([n, d, views], i) => assert.deepEqual(plain(got.out.get(keyOf(['99ISD', '00000', '0980' + i])).views), views, n + ' ' + d));
});

test('DV3: foreign or malformed answers are refused, not read', () => {
  if (ONLY) return;
  const D = domain();
  assert.throws(() => D.parseIssuedXml(LIST.replace(/DashboardIssuedPermits/g, 'Other')));
  assert.throws(() => D.parseIssuedInspectionsXml(SUMMARY.replace(/DashboardIssuedInspections/g, 'Other')));
  assert.throws(() => D.parseIssuedInspectionsXml(SUMMARY.replace(/InspectionsDone="2"/, 'InspectionsDone="two"')), /invalid inspection counts/);
  assert.throws(() => D.parseIssuedInspectionsXml(SUMMARY.replace(/InspectionsPending="1"/, 'InspectionsPending="one"')), /invalid inspection counts/);
  assert.throws(() => D.parseIssuedInspectionsXml(SUMMARY.replace(/<Details RecordID="[^"]*"/, '<Details RecordID=" "')), /no RecordID/);
  // A listed permit must name its number, issued date and record type.
  for (const field of ['RecordID', 'IssuedDate', 'RecordGroup', 'RecordType'])
    assert.throws(() => D.parseIssuedXml(LIST.replace(new RegExp('(<Details [^>]*?)' + field + '="[^"]*"'), '$1')), /no RecordID, IssuedDate or record type/, field);
  const dup = rowsOf(SUMMARY)[0];
  assert.throws(() => D.parseIssuedInspectionsXml(withRows(SUMMARY, rowsOf(SUMMARY).concat([dup]))), /more than one/);
});

test('DV3: an exact timestamp tie uses the full inspection number', () => {
  const D = domain(), p = {record_id: 'SYNTHETIC'};
  const ids = ['9007199254740992', '9007199254740993'];
  const rows = ids.map(InspectionId => ({RecordID: p.record_id, InspectionId, InspectionDate: '2099-01-01T09:00:00'}));
  assert.deepEqual(plain(D.inspectionRows(p, rows).map(r => r.InspectionId)), ids.reverse());
});

// --- TRIAL-34-P (D-21): only an inspection scheduled for today or later, or
// one with no date, keeps a failed permit off the follow-up list. The page
// decides with its own date. Each expectation by hand from that rule.
const caseOf = id => DOC.cases.find(c => c.id === id);
const shown = (D, got, id) => {
  const g = got.out.get(caseOf(id).key.join('/'));
  return Object.assign({listed: g.views.includes('failinsp')}, lineOf(D, g.p, got.now));
};

const fourDates = SUMMARY.split('\n').map(l => l.includes('"' + caseOf('SG1').record + '"') ?
  l.replace('InspectionsPending="3"', 'InspectionsPending="4"') : l).join('\n');

test('TRIAL-34-P: an answer kept past midnight is read with the page\'s date, never the answer\'s', () => {
  if (ONLY) return;
  // The same answer, made on March 18, on later days.
  const NONE = 'No upcoming inspection';
  for (const [id, day, listed, next, why] of [
    ['SB1', 18, false, 'Next scheduled 03/18/2099', ''],
    ['SB1', 19, true, 'Scheduled 03/18/2099, no result', 'Failed 41 days ago \u00b7 ' + NONE],
    ['SC1', 19, true, 'Scheduled 03/18/2099, no result', 'Failed 41 days ago \u00b7 ' + NONE],
    ['SD1', 19, false, 'Next scheduled 03/19/2099', ''],
    ['SD1', 20, true, 'Scheduled 03/19/2099, no result', 'Failed 42 days ago \u00b7 ' + NONE],
    ['SE1', 30, false, 'Scheduled, no date reported', ''],
    ['SI1', 30, false, 'Scheduled, no date reported \u00b7 Scheduled 03/02/2099, no result', ''],
    ['SF1', 25, false, 'Next scheduled 03/25/2099 \u00b7 Scheduled 03/02/2099, no result', ''],
    ['SF1', 26, true, 'Scheduled 03/02/2099, no result', 'Failed 48 days ago \u00b7 ' + NONE],
    // March 20 has passed; the 27th is the only one left, so it is the next.
    ['SG1', 21, false, 'Next scheduled 03/27/2099 \u00b7 Scheduled 03/02/2099, no result', ''],
    ['SG1', 28, true, 'Scheduled 03/02/2099, no result', 'Failed 50 days ago \u00b7 ' + NONE]]) {
    const today = new Date(2099, 2, day, 0, 5), D = domain(today), got = run(D, LIST, SUMMARY, today);
    assert.deepEqual(shown(D, got, id), {listed, next, why}, id + ' on March ' + day);
  }
  // A fourth date, between the 20th and the 27th, is not in the answer.
  const today = new Date(2099, 2, 21, 0, 5), D = domain(today);
  assert.equal(shown(D, run(D, LIST, fourDates, today), 'SG1').next, 'Next scheduled by 03/27/2099 \u00b7 Scheduled 03/02/2099, no result');
});

test('TRIAL-34-P: the day changes under an open page: same permits, new date', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, LIST, SUMMARY), p = got.out.get(caseOf('SB1').key.join('/')).p;
  const at = d => [D.selectRecords('failinsp', [p], d).length, lineOf(D, p, d).next];
  assert.deepEqual(at(new Date(2099, 2, 18, 23, 59, 59)), [0, 'Next scheduled 03/18/2099']);
  assert.deepEqual(at(new Date(2099, 2, 19, 0, 0, 0)), [1, 'Scheduled 03/18/2099, no result']);
});

// What an older server sent: no InspectionsUndated and neither new date.
const older = text => text.replace(/ (?:InspectionsUndated|UpcomingInspectionDate|LatestScheduledDate)="[^"]*"/g, '');
test('TRIAL-34-P: an answer from an older server is read, and what it cannot say is said', () => {
  if (ONLY) return;
  const D = domain(), text = older(SUMMARY), got = run(D, LIST, text);
  assert.notEqual(text, SUMMARY, 'the new columns are in the answer');
  const check = 'Failed 40 days ago \u00b7 Check Accela for a later inspection';
  for (const [id, listed, next, why] of [
    ['SA1', true, 'Scheduled 03/17/2099, no result', 'Failed 40 days ago \u00b7 No upcoming inspection'],   // the only one
    ['SB1', false, 'Next scheduled 03/18/2099', ''], ['SD1', false, 'Next scheduled 03/19/2099', ''],
    ['SE1', false, 'Scheduled, no date reported', ''], ['SK1', true, 'Nothing scheduled', 'Failed 40 days ago \u00b7 No inspection scheduled since'],
    // Two or more, the earliest past: the others may be past, later or
    // undated. Listed, so no permit is hidden without a word.
    ['SF1', true, 'Scheduled 03/02/2099, no result \u00b7 Others not reported', check],
    ['SI1', true, 'Scheduled 03/02/2099, no result \u00b7 Others not reported', check],
    ['SJ1', true, 'Scheduled 03/02/2099, no result \u00b7 Others not reported', check]]) {
    assert.deepEqual(shown(D, got, id), {listed, next, why}, id);
  }
  // Every permit is still there, and the other queues hold the same ones.
  const fresh = run(domain(), LIST, SUMMARY), others = v => v.filter(q => q !== 'failinsp');
  assert.equal(got.out.size, fresh.out.size);
  for (const [k, g] of fresh.out) assert.deepEqual(plain(others(got.out.get(k).views)), plain(others(g.views)), k);
  assert.throws(() => D.parseIssuedInspectionsXml(SUMMARY.replace(/InspectionsUndated="1"/, 'InspectionsUndated="one"')), /invalid inspection counts/);
});

test('TRIAL-34-P: a late, failed, old or retried summary: what staff see at each step', () => {
  if (ONLY) return;
  // The page rebuilds its permits from the copies it holds (combineReports),
  // so a failed refresh reads the earlier summary again.
  const D = domain(), day = n => new Date(2099, 2, n, 0, 5);
  const without = SUMMARY.split('\n').filter(l => !l.includes('"' + caseOf('SB1').record + '"')).join('\n');
  const later = SUMMARY.split('\n').map(l => l.includes('"' + caseOf('SB1').record + '"') ?
    l.replace(/InspectionsPending="1"/, 'InspectionsPending="2"').replace(/(UpcomingInspectionDate|LatestScheduledDate)="[^"]*"/g, '$1="2099-03-24"') : l).join('\n');
  const steps = [
    // event, the summary the page holds, its date, listed, the words
    ['the list came first', null, 18, false, ''],
    ['the summary came late', SUMMARY, 18, false, 'Next scheduled 03/18/2099'],
    ['it came after midnight', SUMMARY, 19, true, 'Scheduled 03/18/2099, no result'],
    ['a refresh failed: the old one stays', SUMMARY, 20, true, 'Scheduled 03/18/2099, no result'],
    ['a retry brought a new appointment', later, 20, false, 'Next scheduled 03/24/2099 \u00b7 Scheduled 03/18/2099, no result'],
    ['an answer without the permit', without, 20, false, '']];
  for (const [event, summary, n, listed, next] of steps) {
    D.STATE.today = day(n);
    const got = run(D, LIST, summary, day(n)), g = got.out.get(caseOf('SB1').key.join('/')), html = D.issuedRowLineHtml(g.p, g.t, day(n));
    assert.deepEqual([shown(D, got, 'SB1').listed, shown(D, got, 'SB1').next], [listed, next], event);
    if (!next) { assert.match(html, /Inspections not reported/, event); assert.doesNotMatch(html, /Nothing scheduled|no result|Next scheduled/, event); }
    // Never: a past date called next.
    const said = /Next scheduled (?:by )?(\d\d)\/(\d\d)\/(\d{4})/.exec(html);
    if (said) assert.ok(new Date(+said[3], said[1] - 1, +said[2]) >= D.dayStart(day(n)), event);
  }
});

test('TRIAL-34-P: the comment and the email\'s next inspection follow the day, and are worked out once a day', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, LIST, SUMMARY), t = id => got.out.get(caseOf(id).key.join('/')).p;
  const read = id => { const p = t(id); return [p.isd_item.comments.split('; ').pop(), D.emailFields(p, 'issued').nextInspection]; };
  assert.deepEqual(read('SB1'), ['Next scheduled 03/18/2099', '03/18/2099']);
  assert.deepEqual(read('SA1'), ['Scheduled 03/17/2099, no result', '[ENTER NEXT INSPECTION DATE]']);
  const next = new Date(2099, 2, 21);
  for (const id of ['SB1', 'SG1']) D.issuedItemForDay(t(id).isd_item, next);
  assert.deepEqual(read('SB1'), ['Scheduled 03/18/2099, no result', '[ENTER NEXT INSPECTION DATE]']);
  assert.equal(read('SG1')[1], '03/27/2099');
  // With a fourth date the next is not known: an email never names a guess.
  const four = run(D, LIST, fourDates).out.get(caseOf('SG1').key.join('/')).p;
  D.issuedItemForDay(four.isd_item, next);
  assert.equal(D.emailFields(four, 'issued').nextInspection, '[ENTER NEXT INSPECTION DATE]');
  // The same day again: nothing is worked out.
  t('SB1').isd_item.comments = 'kept';
  D.issuedItemForDay(t('SB1').isd_item, next);
  assert.equal(t('SB1').isd_item.comments, 'kept');
});

test('D-67: a past inspection counts under nothing scheduled, by the page\'s date, and an unknown one never does', () => {
  if (ONLY) return;
  const card = (got, id, q) => got.out.get(caseOf(id).key.join('/')).cards[q];
  const NEXT = 'Next inspection scheduled', NONE = 'Nothing scheduled';
  // The answer of March 18 on later days: today still counts, yesterday not.
  for (const [day, sb2, sc2, sd2, se2, sf2] of [[18, NEXT, NEXT, NEXT, NEXT, NEXT], [19, NONE, NONE, NEXT, NEXT, NEXT],
    [20, NONE, NONE, NONE, NEXT, NEXT], [26, NONE, NONE, NONE, NEXT, NONE]]) {
    const today = new Date(2099, 2, day, 0, 5), got = run(domain(today), LIST, SUMMARY, today);
    assert.deepEqual(['SB2', 'SC2', 'SD2', 'SE2', 'SF2'].map(id => card(got, id, 'nextinsp')), [sb2, sc2, sd2, se2, sf2], 'March ' + day);
  }
  // An older server: one past inspection is known; of several, the others
  // are not, so nothing is claimed and the card stays the scheduled one.
  const got = run(domain(), LIST, older(SUMMARY));
  assert.deepEqual([card(got, 'SA2', 'nextinsp'), card(got, 'SA3', 'needinsp'), card(got, 'C1', 'expiring'), card(got, 'C3', 'expiring')],
    [NONE, 'Not scheduled', 'Inspected, nothing scheduled', 'Never inspected']);
  assert.deepEqual([card(got, 'SF2', 'nextinsp'), card(got, 'SJ2', 'nextinsp'), card(got, 'SJ3', 'needinsp')],
    [NEXT, NEXT, 'Inspection scheduled']);
});
