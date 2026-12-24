"use strict";
// TRIAL-99: what the dashboard shows TODAY for the two open date exceptions,
// from the answers the real queries return for made-up tables
// (tests/fixtures/date_exceptions.json, tools/make_date_exceptions.py).
// These are the known gaps, held so that a repair changes them on purpose.
// Nothing is decided here: first the city counts whether the cases exist
// (python tools/date_exceptions.py --live).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const {load} = require('./harness');
const DOC = require(path.join(__dirname, '../fixtures/date_exceptions.json'));

function domain(today) {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}});
  D.STATE.today = today;
  const live = {ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live'};
  D.STATE.reports = {issued: Object.assign({}, live), issuedInspections: Object.assign({}, live), certificates: Object.assign({}, live)};
  return D;
}

test('a failure without a date is hidden by a dated approval, whichever came first', () => {
  const now = new Date(2099, 2, 18, 9), D = domain(now), permits = new Map();
  D.mergeIssuedRows(permits, D.parseIssuedXml(DOC.answers.list));
  D.mergeIssuedInspectionRows(permits, D.parseIssuedInspectionsXml(DOC.answers.summary));
  const all = Array.from(permits.values());
  const queues = id => ['needinsp', 'nextinsp', 'failinsp'].filter(v => D.permitInReviewType(permits.get(DOC.records[id]), v, all, now));
  const says = id => D.issuedRowLineHtml(permits.get(DOC.records[id]), permits.get(DOC.records[id]).isd_item, now).replace(/<[^>]*>/g, ' ');
  // The gap: in no queue, and the row names only the approval.
  for (const id of ['D1', 'D2', 'D8', 'D10']) {                   // D8, D10: Not Ready and Not Approved, failures since December 24, 2026
    assert.deepEqual(queues(id), [], id);
    assert.match(says(id), /Approved/, id);
    assert.doesNotMatch(says(id), /Failed|Not Ready|Not Approved/, id);
  }
  // Beside it, what is right today and has to stay so.
  assert.deepEqual(queues('D3'), ['failinsp']);
  assert.deepEqual(queues('D4'), ['failinsp']);
  for (const id of ['D5', 'D6']) assert.deepEqual(queues(id), [], id);
  assert.equal(permits.has(DOC.records.D7), false);
});

test('a certificate task reopened in place keeps the date of the step before its first run', () => {
  const D = domain(new Date(2026, 11, 20)), permits = new Map();
  D.mergeCertificateRows(permits, D.parseCertificatesXml(DOC.answers.certificates));
  const days = id => D.reviewTasks(permits.get(DOC.records[id]), 'cof')[0].days;
  // The gap: counted from 2 November, though it was reopened on 14 December.
  assert.equal(days('E1'), 48);
  // Never completed: the same estimate is right. Reopened as a new row: none.
  assert.equal(days('E2'), 48);
  assert.equal(days('E3'), null);
});
