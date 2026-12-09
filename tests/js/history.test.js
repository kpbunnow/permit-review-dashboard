"use strict";
// Roadmap D1 (5.75): review-history durations on the definitions proposed in
// December 2026 (91-history.js). Every expected number below was counted by
// hand. March 2026 has no city holidays and March 2 is a Monday, so business
// days are plain weekdays. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  return load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
}
const seqs = {};
function ev(record, task, status, date, by, proc) {
  const key = record + (proc || '1');
  seqs[key] = (seqs[key] || 0) + 1;
  return {RecordID: record, ProcessId: proc || '1', StepId: '3', Task: task, Status: status,
    StatusDate: date + 'T00:00:00', Seq: String(seqs[key]), ActionBy: by || ''};
}
const P = 'Plan Review', Z = 'Zoning Review';
const ROWS = [
  // R1: decided in 3 days.
  ev('BLD-1', P, 'Assigned for Review', '2026-03-02', 'Pat Reviewer'),
  ev('BLD-1', P, 'Approved', '2026-03-05', 'Pat Reviewer'),
  // R2: info required (saved twice), resubmitted 5 days later, approved 2 days after that.
  ev('BLD-2', P, 'Assigned for Review', '2026-03-02', 'Pat Reviewer'),
  ev('BLD-2', P, 'Additional Info Required', '2026-03-04', 'Pat Reviewer'),
  ev('BLD-2', P, 'Additional Info Required', '2026-03-04', 'Pat Reviewer'),
  ev('BLD-2', P, 'Revision Received', '2026-03-11', ''),
  ev('BLD-2', P, 'Approved with Conditions', '2026-03-13', 'Sam Checker'),
  // R3: still waiting on the applicant.
  ev('BLD-3', P, 'Assigned for Review', '2026-03-02', ''),
  ev('BLD-3', P, 'Additional Info Required', '2026-03-03', 'Sam Checker'),
  // R4: the first status is already a decision (no measurable start), nobody recorded.
  ev('BLD-4', P, 'Approved', '2026-03-02', ''),
  // R5: approved, reopened by a revision, approved again.
  ev('BLD-5', P, 'Assigned for Review', '2026-03-02', ''),
  ev('BLD-5', P, 'Approved', '2026-03-06', 'Pat Reviewer'),
  ev('BLD-5', P, 'Revision Received', '2026-03-09', ''),
  ev('BLD-5', P, 'Approved', '2026-03-10', 'Pat Reviewer'),
  // R6: not decided yet.
  ev('BLD-6', P, 'Assigned for Review', '2026-03-02', ''),
  // R7: a Zoning Review task; never counted under Building Code.
  ev('BLD-7', Z, 'Assigned for Review', '2026-03-02', ''),
  ev('BLD-7', Z, 'Denied', '2026-03-03', 'Alex Zoner'),
  // R8: two cycles; the second resubmission is still in re-review.
  ev('BLD-8', P, 'Assigned for Review', '2026-03-02', ''),
  ev('BLD-8', P, 'Additional Info Required', '2026-03-03', 'Pat Reviewer'),
  ev('BLD-8', P, 'Revision Received', '2026-03-05', ''),
  ev('BLD-8', P, 'Additional Info Required', '2026-03-09', 'Pat Reviewer'),
  ev('BLD-8', P, 'Revision Received', '2026-03-10', ''),
  // R9: two instances of the task on one record are measured separately.
  ev('BLD-9', P, 'Assigned for Review', '2026-03-02', '', '1'),
  ev('BLD-9', P, 'Approved', '2026-03-04', 'Sam Checker', '1'),
  ev('BLD-9', P, 'Assigned for Review', '2026-03-16', '', '2'),
  ev('BLD-9', P, 'Denied', '2026-03-18', 'Sam Checker', '2'),
  // R10: everything ended before the window.
  ev('BLD-10', P, 'Assigned for Review', '2025-09-01', ''),
  ev('BLD-10', P, 'Approved', '2025-09-03', 'Pat Reviewer'),
];
const TODAY = new Date(2026, 2, 31);
const sorted = a => Array.from(a).sort((x, y) => x - y);

test('time to first decision: measured, left out (no start) and not decided yet', () => {
  const m = domain().historyMetrics(ROWS, 'plan', TODAY);
  assert.deepEqual(sorted(m.firstDecision), [1, 1, 2, 2, 2, 3, 4]);
  assert.equal(m.medianFirst, 2);
  assert.equal(m.firstExcluded, 1);
  assert.equal(m.firstOpen, 1);
  assert.equal(m.instances, 9);
});

test('applicant waits and resubmission cycles; an open wait is not a duration', () => {
  const m = domain().historyMetrics(ROWS, 'plan', TODAY);
  assert.deepEqual(sorted(m.waits), [1, 2, 5]);
  assert.equal(m.medianWait, 2);
  assert.equal(m.cycles, 3);
  assert.equal(m.waitsOpen, 1);
});

test('re-review runs from a resubmission to the next decision', () => {
  const m = domain().historyMetrics(ROWS, 'plan', TODAY);
  assert.deepEqual(sorted(m.reReview), [1, 2, 2]);
  assert.equal(m.reReviewOpen, 1);
});

test('decisions: a repeated status counts once; reopening is counted once per task', () => {
  const m = domain().historyMetrics(ROWS, 'plan', TODAY);
  assert.equal(m.decisions, 11);
  assert.equal(m.approve, 6);
  assert.equal(m.info, 4);
  assert.equal(m.deny, 1);
  assert.equal(m.reopened, 1);
});

test('decisions are attributed to the person who made them', () => {
  const m = domain().historyMetrics(ROWS, 'plan', TODAY);
  assert.deepEqual({...m.byPerson['Pat Reviewer']}, {decisions: 6, approve: 3, info: 3, deny: 0});
  assert.deepEqual({...m.byPerson['Sam Checker']}, {decisions: 4, approve: 2, info: 1, deny: 1});
  assert.deepEqual({...m.byPerson['Not recorded']}, {decisions: 1, approve: 1, info: 0, deny: 0});
  assert.equal(m.byPerson['Alex Zoner'], undefined);
});

test('each track reads only its own task', () => {
  const m = domain().historyMetrics(ROWS, 'zon', TODAY);
  assert.equal(m.instances, 1);
  assert.equal(m.deny, 1);
  assert.deepEqual(Array.from(m.firstDecision), [1]);
  assert.deepEqual(Object.keys(m.byPerson), ['Alex Zoner']);
});

test('the window counts what ENDED in the last 180 days, even if it began earlier', () => {
  const D = domain();
  const m = D.historyMetrics(ROWS.filter(r => r.RecordID === 'BLD-2'), 'plan', new Date(2026, 8, 5));
  assert.deepEqual([m.windowStart.getFullYear(), m.windowStart.getMonth(), m.windowStart.getDate()], [2026, 2, 9]);
  assert.equal(m.decisions, 1);                   // the 03/04 request is before the window
  assert.deepEqual(Array.from(m.waits), [5]);     // began 03/04, ended 03/11
  assert.equal(m.firstDecision.length, 0);
});

test('medians of even counts average the middle pair; none is null', () => {
  const D = domain();
  assert.equal(D.historyMedian([4, 1, 3, 2]), 2.5);
  assert.equal(D.historyMedian([]), null);
});

test('the panel prints its definitions and escapes names', () => {
  const D = domain();
  const rows = ROWS.concat([ev('BLD-11', P, 'Approved', '2026-03-20', '<b>Lee</b>')]);
  const html = D.historyHtml(D.historyMetrics(rows, 'plan', TODAY));
  assert.match(html, /How these are counted/);
  assert.match(html, /not whoever holds the task today/);
  assert.match(html, /03\/31\/2026/);
  assert.match(html, /&lt;b&gt;Lee&lt;\/b&gt;/);
  assert.match(html, /1 still waiting/);
  assert.match(html, /1 left out|2 left out/);
  const empty = D.historyHtml(D.historyMetrics([], 'plan', TODAY));
  assert.match(empty, /No .* history in this period/);
});

test('parseHistoryXml reads the dashboard history and refuses anything else', () => {
  const D = domain();
  const x = '<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><History><Details_Collection>' +
    '<Details RecordID="BLD-1" ProcessId="1" StepId="3" Task="Plan Review" Status="Approved" StatusDate="2026-03-05T00:00:00" Seq="1" ActionBy="Pat Reviewer" />' +
    '</Details_Collection></History></Report>';
  const rows = D.parseHistoryXml(x);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ActionBy, 'Pat Reviewer');
  assert.throws(() => D.parseHistoryXml(x.replace(/DashboardReviewHistory/g, 'Other')), /not the dashboard's review history/);
  assert.equal(D.historyStatusKind('  Additional  Info Required '), 'info');
  assert.equal(D.historyStatusKind('Revisions Received'), 'resubmit');
  assert.equal(D.historyTrackFor('zoning review'), 'zon');
  assert.equal(D.historyTrackFor('Landmark Review'), '');
});

// ---------------------------------------------------------------------------
// Roadmap R6 (5.76): terminal and reopening transitions, the as-of bound,
// and deterministic order. Each sequence is one task instance; hand-counted.
function seq(id, list) {
  return list.map(([status, date, by], i) => ({RecordID: id, ProcessId: '1', StepId: '3', Task: P, Status: status,
    StatusDate: date + 'T00:00:00', Seq: String(i + 1), ActionBy: by || ''}));
}

test('R6: info required then approved with no resubmission closes the wait, unmeasured', () => {
  const m = domain().historyMetrics(seq('T-1', [['Assigned for Review', '2026-03-02'],
    ['Additional Info Required', '2026-03-03', 'Pat'], ['Approved', '2026-03-10', 'Pat']]), 'plan', TODAY);
  assert.equal(m.approve, 1);
  assert.equal(m.waitsOpen, 0);
  assert.equal(m.waitsUnmeasured, 1);
  assert.equal(m.waits.length, 0);           // no resubmission date is invented
  assert.equal(m.cycles, 0);
});

test('R6: a withdrawal during re-review ends it; nothing is still open', () => {
  const m = domain().historyMetrics(seq('T-2', [['Assigned for Review', '2026-03-02'],
    ['Additional Info Required', '2026-03-03', 'Pat'], ['Revision Received', '2026-03-05'], ['Withdrawn', '2026-03-09']]), 'plan', TODAY);
  assert.deepEqual(Array.from(m.waits), [2]);
  assert.equal(m.reReviewOpen, 0);
  assert.equal(m.reReviewUnmeasured, 1);
  assert.equal(m.reReview.length, 0);
});

test('R6: approved then info required is a reopening (another decision counts)', () => {
  const m = domain().historyMetrics(seq('T-3', [['Assigned for Review', '2026-03-02'],
    ['Approved', '2026-03-04', 'Pat'], ['Additional Info Required', '2026-03-06', 'Sam']]), 'plan', TODAY);
  assert.equal(m.reopened, 1);
  assert.equal(m.decisions, 2);
  assert.equal(m.waitsOpen, 1);
});

test('R6: withdrawn before any decision ended without one, not "not decided yet"', () => {
  const m = domain().historyMetrics(seq('T-4', [['Assigned for Review', '2026-03-02'], ['Withdrawn', '2026-03-05']]), 'plan', TODAY);
  assert.equal(m.firstOpen, 0);
  assert.equal(m.endedUndecided, 1);
  assert.equal(m.firstDecision.length, 0);
  assert.equal(m.instances, 1);
});

test('R6: statuses dated after today are ignored and counted', () => {
  const m = domain().historyMetrics(seq('T-5', [['Assigned for Review', '2026-03-02'], ['Approved', '2026-04-15', 'Pat']]), 'plan', TODAY);
  assert.equal(m.futureIgnored, 1);
  assert.equal(m.decisions, 0);
  assert.equal(m.firstOpen, 1);
  assert.match(m.windowEnd.toDateString(), /Mar 31 2026/);
});

test('R6: tied events sort the same whatever order the rows arrive in', () => {
  const D = domain();
  const rows = [
    {RecordID: 'T-6', ProcessId: '1', StepId: '3', Task: P, Status: 'Assigned for Review', StatusDate: '2026-03-02T00:00:00', Seq: '1'},
    {RecordID: 'T-6', ProcessId: '1', StepId: '3', Task: P, Status: 'Approved', StatusDate: '2026-03-04T00:00:00', Seq: '2', ActionBy: 'Pat'},
    {RecordID: 'T-6', ProcessId: '1', StepId: '3', Task: P, Status: 'Denied', StatusDate: '2026-03-04T00:00:00', Seq: '2', ActionBy: 'Sam'},
  ];
  const a = Array.from(D.historyInstances(rows, 'plan')[0].events, e => e.status);
  const b = Array.from(D.historyInstances(rows.slice().reverse(), 'plan')[0].events, e => e.status);
  assert.deepEqual(a, b);
  assert.deepEqual(a, ['Assigned for Review', 'Approved', 'Denied']);
});

test('R6: an instance with no rows in the window and nothing open is not counted', () => {
  const m = domain().historyMetrics(seq('T-7', [['Assigned for Review', '2025-01-02'], ['Approved', '2025-01-06', 'Pat']]), 'plan', TODAY);
  assert.equal(m.instances, 0);
  assert.equal(m.decisions, 0);
});


test('R6: resubmission after withdrawal reactivates undecided work and re-review', () => {
  const m = domain().historyMetrics(seq('RESUME', [['Assigned for Review', '2026-03-02'],
    ['Withdrawn', '2026-03-05'], ['Revision Received', '2026-03-09']]), 'plan', TODAY);
  assert.equal(m.firstOpen, 1);
  assert.equal(m.reReviewOpen, 1);
  assert.equal(m.waitsOpen, 0);
  assert.equal(m.cycles, 0); // no applicant wait is invented
});

test('R6: resubmission after approval measures re-review without inventing an info request', () => {
  const m = domain().historyMetrics(seq('REOPEN', [['Assigned for Review', '2026-03-02'],
    ['Approved', '2026-03-05'], ['Revision Received', '2026-03-09'], ['Approved', '2026-03-11']]), 'plan', TODAY);
  assert.deepEqual(Array.from(m.reReview), [2]);
  assert.equal(m.reopened, 1);
  assert.equal(m.cycles, 0);
  assert.equal(m.waits.length, 0);
  assert.equal(m.reReviewOpen, 0);
});

// ---------------------------------------------------------------------------
// Roadmap F7 (5.87): the query's hard bounds and what the page does when one
// is reached. Synthetic data only.
const ymd = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
function flagged(rows, flags) { return rows.map(r => Object.assign({}, r, flags)); }

test('F7: an unbounded payload keeps the full period and adds no notes', () => {
  const D = domain();
  const m = D.historyMetrics(ROWS, 'plan', TODAY);
  assert.equal(m.bounded, false);
  assert.equal(m.narrowed, false);
  assert.equal(m.truncated, 0);
  assert.doesNotMatch(D.historyHtml(m), /m-hist-bound/);
});

test('F7: a truncated instance is left out of every figure and counted', () => {
  const D = domain();
  const cut = flagged(seq('T-CUT', [['Assigned for Review', '2026-03-02'], ['Additional Info Required', '2026-03-03', 'Pat']]),
    {Truncated: 'Y'});
  const whole = seq('T-OK', [['Assigned for Review', '2026-03-02'], ['Approved', '2026-03-05', 'Pat']]);
  const m = D.historyMetrics(cut.concat(whole), 'plan', TODAY);
  assert.equal(m.truncated, 1);
  assert.equal(m.instances, 1);
  assert.equal(m.decisions, 1);              // the cut instance's decision is not counted
  assert.equal(m.waitsOpen, 0);              // nor read as still waiting
  assert.match(D.historyHtml(m), /1 task has more than 100 statuses and is left out/);
});

test('F7: a bounded payload narrows the period to the days it holds completely', () => {
  const D = domain();
  // The oldest kept instance last moved on 03-10: anything else the query
  // cut moved on 03-10 or earlier, so 03-11 onward is complete.
  const rows = flagged(seq('B-1', [['Assigned for Review', '2026-03-02'], ['Approved', '2026-03-10', 'Pat']])
    .concat(seq('B-2', [['Assigned for Review', '2026-03-09'], ['Approved', '2026-03-12', 'Sam']]))
    .concat(flagged(seq('B-3', [['Assigned for Review', '2026-01-02']]), {Truncated: 'Y'})), {Bounded: 'Y'});
  const scope = D.historyScope(rows);
  assert.equal(scope.bounded, true);
  assert.equal(ymd(scope.completeFrom), '2026-3-11');   // the truncated B-3 does not set it
  const m = D.historyMetrics(rows, 'plan', TODAY);
  assert.equal(m.narrowed, true);
  assert.equal(ymd(m.windowStart), '2026-3-11');
  assert.equal(m.decisions, 1);              // only Sam's 03-12 decision is inside the complete days
  assert.deepEqual(Object.keys(m.byPerson), ['Sam']);
  const html = D.historyHtml(m);
  assert.match(html, /More review history exists than the dashboard loads at once \(40000 tasks/);
  assert.match(html, /The figures start on 03\/11\/2026/);
});

test('F7: a bound reached only before the window leaves the period whole', () => {
  const D = domain();
  const rows = flagged(seq('W-1', [['Assigned for Review', '2025-08-01'], ['Approved', '2025-09-01', 'Pat']])
    .concat(seq('W-2', [['Assigned for Review', '2026-03-02'], ['Approved', '2026-03-04', 'Pat']])), {Bounded: 'Y'});
  const m = D.historyMetrics(rows, 'plan', TODAY);
  assert.equal(m.bounded, true);
  assert.equal(m.narrowed, false);
  assert.match(D.historyHtml(m), /The figures cover the whole period/);
});

test('F7 stress: near the 100000-row budget (15000 tasks x 6 statuses) parses and measures within budget', () => {
  // Synthetic stress fixture at the query's cap: 15000 instances, 7500 per
  // track, 6 statuses each (90000 rows), every 50th truncated, Bounded set.
  const D = domain();
  const statuses = ['Assigned for Review', 'Additional Info Required', 'Revision Received',
    'Additional Info Required', 'Revision Received', 'Approved'];
  const parts = ['<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><History><Details_Collection>'];
  for (let i = 0; i < 15000; i++) {
    const task = i % 2 ? 'Zoning Review' : 'Plan Review';
    const base = new Date(2025, 9, 1 + (i % 170));
    for (let k = 0; k < statuses.length; k++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + k * 2);
      const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      parts.push('<Details RecordID="BLD-' + i + '" ProcessId="1" StepId="3" Task="' + task + '" Status="' + statuses[k] +
        '" StatusDate="' + iso + 'T00:00:00" Seq="' + (k + 1) + '" ActionBy="Reviewer ' + (i % 40) + '"' +
        (i % 50 === 0 ? ' Truncated="Y"' : '') + ' Bounded="Y" />');
    }
  }
  parts.push('</Details_Collection></History></Report>');
  const xml = parts.join('');
  const t0 = process.hrtime.bigint();
  const rows = D.parseHistoryXml(xml);
  const t1 = process.hrtime.bigint();
  const plan = D.historyMetrics(rows, 'plan', TODAY);
  const zon = D.historyMetrics(rows, 'zon', TODAY);
  const t2 = process.hrtime.bigint();
  D.historyHtml(plan); D.historyHtml(zon);
  assert.equal(rows.length, 90000);
  assert.equal(plan.truncated + zon.truncated, 300);
  assert.ok(plan.narrowed && zon.narrowed);
  const parseMs = Number(t1 - t0) / 1e6, measureMs = Number(t2 - t1) / 1e6;
  // Generous budgets (a shared CI runner); docs/PERFORMANCE.md records the
  // measured numbers. The payload size is recorded the same way.
  assert.ok(parseMs < 20000, 'parse ' + parseMs + ' ms');
  assert.ok(measureMs < 20000, 'measure ' + measureMs + ' ms');
  if (process.env.F7_REPORT) {
    console.log('F7 stress: ' + rows.length + ' rows, ' + (xml.length / 1048576).toFixed(1) + ' MB, parse ' +
      Math.round(parseMs) + ' ms, both tracks measured ' + Math.round(measureMs) + ' ms');
  }
});

test('bounded history excludes older open intervals outside the stated complete period', () => {
  const D = domain();
  const rows = flagged(seq('OLD-OPEN', [['Assigned for Review', '2026-03-02'], ['Additional Info Required', '2026-03-10', 'Pat']])
    .concat(seq('NEW-DONE', [['Assigned for Review', '2026-03-11'], ['Approved', '2026-03-12', 'Sam']])), {Bounded: 'Y'});
  const m = D.historyMetrics(rows, 'plan', TODAY);
  assert.equal(ymd(m.windowStart), '2026-3-11');
  assert.equal(m.waitsOpen, 0);
  assert.equal(m.instances, 1);
});

test('a cap reached today reports no complete days without an inverted date range', () => {
  const D = domain();
  const rows = flagged(seq('TODAY-CUT', [['Assigned for Review', '2026-03-31']]), {Bounded: 'Y'});
  const m = D.historyMetrics(rows, 'plan', TODAY);
  assert.ok(m.windowStart <= m.windowEnd);
  assert.equal(m.firstOpen, 0);
  assert.match(D.historyHtml(m), /No complete review-history period/i);
  assert.doesNotMatch(D.historyHtml(m), /earliest day loaded completely|figures cover the whole period|No Plan Review history/);
});

test('bounded all-truncated or future-dated payloads do not certify complete coverage', () => {
  const D = domain();
  for (const rows of [
    flagged(seq('ALL-CUT', [['Assigned for Review', '2026-03-10']]), {Bounded: 'Y', Truncated: 'Y'}),
    flagged(seq('FUTURE-CUT', [['Assigned for Review', '2026-04-15']]), {Bounded: 'Y'})
  ]) {
    const m = D.historyMetrics(rows, 'plan', TODAY);
    assert.equal(m.instances, 0);
    assert.match(D.historyHtml(m), /No complete review-history period/i);
    assert.doesNotMatch(D.historyHtml(m), /figures cover the whole period/);
  }
});
