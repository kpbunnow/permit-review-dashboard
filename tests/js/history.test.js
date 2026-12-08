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
  assert.deepEqual(sorted(m.reReview), [2, 2]);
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
