"use strict";
// IWF-B (7.35, docs/ISSUED_STAFF_WORKFLOW_PLAN.md B): each Issued row says
// why it is in the open queue, what the latest inspection found and what is
// next, from one presentation model shared with Full Details. Nothing a
// queue decides by, nor the row's comment (search, Copy List, drafts),
// changes. Synthetic data only; the clock is fixed.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

const NOW = new Date(2026, 11, 9, 15, 0);   // Wednesday December 9, 2026
const QUEUES = ['needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired'];
const SUMMARY = ['InspectionsDone', 'InspectionsPending', 'NextInspectionDate', 'LastInspectionId', 'LastInspectionDate', 'LastInspectionType', 'LastInspectionResult'];

const heads = {lhDate: {textContent: ''}, lhDays: {textContent: ''}};
function domain() {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; },
    getElementById(id) { return heads[id] || null; }}});
  D.STATE.today = new Date(2026, 11, 9);
  return D;
}
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + 'T09:00:00';
const daysAgo = n => iso(new Date(2026, 11, 9 - n));
const attr = (r, keep) => Object.entries(r).filter(([k, v]) => keep(k) && v !== undefined && v !== null)
  .map(([k, v]) => k + '="' + String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '"').join(' ');
// Permits through the real parsers and merges. A row without counts gets no
// summary row at all, so its inspections stay unknown.
function permitsFrom(D, rows) {
  const issued = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits"><Issued><Details_Collection>' +
    rows.map(r => '<Details RecordGroup="Permitting" RecordType="Building" Status="' + (r.Status || 'Inspections') + '" ' +
      attr(r, k => !SUMMARY.includes(k) && k !== 'Status') + ' />').join('') + '</Details_Collection></Issued></Report>';
  const summary = '<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections"><Rows><Details_Collection>' +
    rows.filter(r => r.InspectionsDone !== undefined).map(r => '<Details ' +
      attr(r, k => k === 'RecordID' || SUMMARY.includes(k)) + ' />').join('') + '</Details_Collection></Rows></Report>';
  const permits = new Map();
  D.mergeIssuedRows(permits, D.parseIssuedXml(issued));
  if (rows.some(r => r.InspectionsDone !== undefined)) D.mergeIssuedInspectionRows(permits, D.parseIssuedInspectionsXml(summary));
  return Array.from(permits.values());
}
const one = (D, row) => permitsFrom(D, [Object.assign({RecordID: 'BLD-2099-00500', IssuedDate: daysAgo(200)}, row)])[0];
const queuesOf = (D, p) => QUEUES.filter(q => D.selectRecords(q, [p], NOW).length === 1);
const reasons = (D, p) => {
  const html = D.issuedRowLineHtml(p, p.isd_item, NOW), out = {};
  for (const m of html.matchAll(/data-why="([^"]+)">([^<]*)</g)) out[m[1]] = m[2];
  return out;
};

test('the result is read from the queue rule and the shared result mapping, never from the permit status', () => {
  const D = domain();
  assert.deepEqual(['Failed', ' failed ', 'FAILED', 'Approved', 'Partial', 'Corrections Required', ''].map(D.issuedResultOutcome),
    ['failed', 'failed', 'failed', 'passed', '', '', '']);
  // A status of "Inspections" is a stage: never the pass colour.
  assert.match(D.statusPillHtml('Inspections', 'Needs Review', '', 'isd'), /st-stage/);
  assert.doesNotMatch(D.statusPillHtml('Inspections', 'Needs Review', '', 'isd'), /st-ok/);
  // Other tracks keep their tones.
  assert.match(D.statusPillHtml('In Review', 'Needs Review', '', 'plan'), /st-city/);
  // Certificate Of Occupancy (7.76): the category each group really gets.
  // 7.79: green only for the words Ready To Issue, not for a status staff left its task at.
  for (const [group, tone, text] of [['ready', 'st-ok', 'Ready To Issue'], ['ready', 'st-city', 'In Process'], ['waiting', 'st-city', 'x'], ['cleanup', 'st-check', 'x']])
    assert.match(D.statusPillHtml(text, D.certificateCategory({verdict: {group}})[0], '', 'cof'), new RegExp(tone), group);
  const failed = one(D, {InspectionsDone: '2', InspectionsPending: '0', LastInspectionDate: daysAgo(10), LastInspectionType: 'Framing', LastInspectionResult: 'Failed'});
  const html = D.issuedRowLineHtml(failed, failed.isd_item, NOW);
  assert.match(html, /<span class="st-pill isd-result st-bad">Failed<\/span> <span class="isd-type">Framing<\/span> <span class="isd-date">11\/29\/2026<\/span>/);
});

test('unknown, none completed, scheduled without a date, scheduled and failed are told apart', () => {
  const D = domain();
  const cases = {
    unknown: one(D, {}),
    none: one(D, {InspectionsDone: '0', InspectionsPending: '0'}),
    undated: one(D, {InspectionsDone: '0', InspectionsPending: '1'}),
    booked: one(D, {InspectionsDone: '1', InspectionsPending: '2', NextInspectionDate: daysAgo(-3), LastInspectionDate: daysAgo(20), LastInspectionResult: 'Approved'}),
    noresult: one(D, {InspectionsDone: '1', InspectionsPending: '0'})
  };
  // The facts only: a queue's reason is drawn too but shown only in that queue.
  const line = p => D.issuedRowLineHtml(p, p.isd_item, NOW).replace(/<span class="row-why[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, '');
  assert.equal(line(cases.unknown), 'Inspections not reported');
  assert.equal(D.issuedNextText(D.issuedInspectionFacts(cases.unknown.isd_item, NOW)), '');
  assert.equal(line(cases.none), 'No completed inspections · Nothing scheduled');
  assert.equal(line(cases.undated), 'No completed inspections · Scheduled, no date reported');
  assert.equal(line(cases.booked), 'Last inspection Approved 11/19/2026 · Next scheduled 12/12/2026');
  assert.equal(line(cases.noresult), 'Last inspection Result not reported Date not reported · Nothing scheduled');
  // Its comment, which the search reads, says it too.
  assert.equal(cases.noresult.isd_item.comments, 'Last inspection date not reported');
  // Nothing missing is ever called "nothing scheduled".
  assert.doesNotMatch(line(cases.unknown), /Nothing scheduled|No completed/);
});

test('each queue reason shows exactly when the queue lists the permit, at 30/31, 45/46 and 90/91 days', () => {
  const D = domain();
  const failedAt = n => one(D, {InspectionsDone: '1', InspectionsPending: '0', LastInspectionDate: daysAgo(n), LastInspectionResult: 'Failed'});
  const lastAt = n => one(D, {InspectionsDone: '2', InspectionsPending: '1', NextInspectionDate: daysAgo(-14), LastInspectionDate: daysAgo(n), LastInspectionResult: 'Approved'});
  const issuedAt = n => one(D, {IssuedDate: daysAgo(n), InspectionsDone: '0', InspectionsPending: '0'});
  assert.deepEqual(reasons(D, failedAt(30)), {});
  assert.deepEqual(queuesOf(D, failedAt(30)), []);
  assert.equal(reasons(D, failedAt(31)).failinsp, 'Failed 31 days ago · No inspection scheduled since');
  assert.deepEqual(queuesOf(D, failedAt(31)), ['failinsp']);
  assert.deepEqual(reasons(D, lastAt(45)), {});
  assert.equal(reasons(D, lastAt(46)).nextinsp, 'Last completed 46 days ago');
  // Still in Needs Next Inspection with one scheduled: the line says when.
  assert.match(D.issuedRowLineHtml(lastAt(46), lastAt(46).isd_item, NOW), /Next scheduled 12\/23\/2026/);
  assert.deepEqual(reasons(D, issuedAt(90)), {});
  assert.equal(reasons(D, issuedAt(91)).needinsp, 'Issued 91 days ago · No completed inspection');
  // A failure with one scheduled since is not in the failed queue, and says what is next.
  const followed = one(D, {InspectionsDone: '1', InspectionsPending: '1', LastInspectionDate: daysAgo(60), LastInspectionResult: 'Failed'});
  assert.equal(reasons(D, followed).failinsp, undefined);
  assert.match(D.issuedRowLineHtml(followed, followed.isd_item, NOW), /Scheduled, no date reported/);
});

test('for every day across 40 months, each row reason matches its queue and the age queues state only the age', () => {
  const D = domain();
  const rows = [];
  for (let n = 0; n <= 1220; n++) rows.push({RecordID: 'BLD-2099-' + String(10000 + n), IssuedDate: daysAgo(n),
    InspectionsDone: String(n % 3), InspectionsPending: String(n % 5 === 0 ? 1 : 0), NextInspectionDate: n % 10 === 0 ? daysAgo(-2) : undefined,
    LastInspectionDate: n % 3 ? daysAgo(Math.floor(n / 2)) : undefined, LastInspectionResult: n % 3 ? (n % 7 ? 'Approved' : 'Failed') : undefined});
  const permits = permitsFrom(D, rows);
  const limits = {expiring: [21, 24], renewal: [24, 28], expired: [28, 40]};
  for (const p of permits) {
    const r = reasons(D, p);
    assert.deepEqual(Object.keys(r).sort(), queuesOf(D, p).sort(), p.record_id);
    for (const q of Object.keys(limits)) {
      if (!r[q]) continue;
      const m = Number(/Issued (\d+) months? ago/.exec(r[q])[1]);
      assert.ok(m >= limits[q][0] && m <= limits[q][1], p.record_id + ' ' + q + ' ' + m);
      assert.doesNotMatch(r[q], /expire|close|legal/i);
    }
  }
});

test('month ends: whole months count once the day is reached', () => {
  const D = domain();
  const m = (a, b) => D.issuedMonthsAgo(new Date(a[0], a[1] - 1, a[2]), new Date(b[0], b[1] - 1, b[2]));
  assert.equal(m([2026, 1, 31], [2026, 2, 28]), 0);
  assert.equal(m([2026, 1, 31], [2026, 3, 1]), 1);
  // A leap day: the queues take Feb 28, 2024 as 24 months before Feb 28,
  // 2026 (issuedMonthsBefore), so Feb 29 is still 23; the reason agrees.
  assert.equal(m([2024, 2, 29], [2026, 2, 28]), 23);
  assert.equal(m([2024, 2, 29], [2026, 3, 1]), 24);
  assert.equal(m([2024, 3, 31], [2026, 12, 30]), 32);
  assert.equal(m([2024, 3, 31], [2026, 12, 31]), 33);
  assert.equal(D.issuedAgo(0), 'today');
  assert.equal(D.issuedAgo(1), '1 day ago');
  assert.equal(D.issuedAgo(null), '');
});

test('H03: a fractional-second inspection time reads as its day', () => {
  const D = domain();
  const p = one(D, {InspectionsDone: '1', InspectionsPending: '0', LastInspectionDate: '2026-11-08T23:59:59.9999999', LastInspectionResult: 'Failed'});
  const f = D.issuedInspectionFacts(p.isd_item, NOW);
  assert.equal(f.last.days, 31);
  assert.equal(reasons(D, p).failinsp, 'Failed 31 days ago · No inspection scheduled since');
});

test('IDs, queue membership, counts and the row comment are unchanged by the presentation', () => {
  const D = domain();
  const p = one(D, {InspectionsDone: '3', InspectionsPending: '1', NextInspectionDate: daysAgo(-5), LastInspectionDate: daysAgo(50),
    LastInspectionType: 'Rough <Electrical> & "Plumbing"', LastInspectionResult: 'Approved', Balance: '12.50'});
  // The comment search, Copy List and drafts read is the 6.38 text.
  assert.equal(p.isd_item.comments, 'Balance due $12.50; Last inspection 10/20/2026 (Approved, Rough <Electrical> & "Plumbing"); Next scheduled 12/14/2026');
  assert.deepEqual(queuesOf(D, p), ['nextinsp']);
  const html = D.issuedRowLineHtml(p, p.isd_item, NOW);
  // Escaped, and every reported fact is on the line.
  assert.match(html, /Rough &lt;Electrical&gt; &amp; &quot;Plumbing&quot;/);
  assert.match(html, /Balance due \$12\.50/);
  // Rendering twice gives the same line (a pure function of the record and day).
  assert.equal(D.issuedRowLineHtml(p, p.isd_item, NOW), html);
  // The track draws this line in place of the comment, and the comment stays the task's.
  assert.equal(typeof D.REVIEW_TRACKS.isd.lineHtml, 'function');
  assert.equal(D.REVIEW_TRACKS.isd.statusTone, 'st-stage');
});

test('Full Details reads the same model and says why a summary is unknown', () => {
  const D = domain();
  const p = one(D, {InspectionsDone: '2', InspectionsPending: '3', NextInspectionDate: daysAgo(-4), LastInspectionDate: daysAgo(34),
    LastInspectionType: 'Final', LastInspectionResult: 'Failed'});
  const html = D.issuedDetailInspectionsHtml(p.isd_item, NOW);
  assert.match(html, /<dt>Latest Inspection<\/dt><dd><span class="st-pill isd-result st-bad">Failed<\/span> Final 11\/05\/2026 <span class="dr-muted">\(34 days ago\)<\/span><\/dd>/);
  assert.match(html, /<dt>Next<\/dt><dd>Next scheduled 12\/13\/2026 <span class="dr-muted">\(3 scheduled\)<\/span><\/dd>/);
  const unknown = one(D, {});
  D.STATE.reports = {issuedInspections: {ok: false, error: 'Synthetic outage', loading: false}};
  assert.match(D.issuedDetailInspectionsHtml(unknown.isd_item, NOW), /did not load, so nothing is known/);
  D.STATE.reports = {issuedInspections: {ok: false, error: null, loading: true}};
  assert.match(D.issuedDetailInspectionsHtml(unknown.isd_item, NOW), /has not loaded yet/);
  D.STATE.reports = {issuedInspections: {ok: true, error: null, loading: false}};
  assert.match(D.issuedDetailInspectionsHtml(unknown.isd_item, NOW), /does not list this permit/);
});

test('every Issued view names its clock and every queue has a row reason; other views keep theirs', () => {
  const D = domain();
  for (const v of D.REVIEW_TYPES) {
    // 7.81: a certificate counts from its status or its task start, so its heading names neither.
    if (v.track === 'cof') { assert.equal(v.dateHeading, undefined); assert.match(v.daysHeading, /^Calendar days since the date/); assert.equal(v.rowReason, undefined); continue; }
    if (v.track !== 'isd') { assert.equal(v.dateHeading, undefined, v.id); assert.equal(v.rowReason, undefined, v.id); continue; }
    assert.equal(v.dateHeading, 'Issued', v.id);
    assert.equal(v.daysHeading, 'Days Since Issue', v.id);
    assert.equal(typeof v.rowReason === 'function', !!v.queueOf, v.id);
  }
  D.syncListHeadings(D.reviewTypeDef('failinsp'));
  assert.deepEqual([heads.lhDate.textContent, heads.lhDays.textContent, heads.lhDays.title], ['Issued', 'Days', 'Days Since Issue']);
  D.syncListHeadings(D.reviewTypeDef('plan'));
  assert.deepEqual([heads.lhDate.textContent, heads.lhDays.textContent, heads.lhDays.title], ['Date', 'Days', '']);
});
