"use strict";
// 6.89: one definition each of completed, active and outstanding work on the
// page (31-work-states.js); the readers and rules ask it instead of keeping
// their own copies. The server's arrival modules share the inspection
// meanings (tests/test_work_states.py).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {load} = require('./harness');

test('workflow flags: Y, N or unknown, and unknown is never evidence', () => {
  const D = load();
  assert.equal(D.workflowFlag(' y '), true);
  assert.equal(D.workflowFlag('N'), false);
  for (const v of ['', null, undefined, 'NULL', 'Yes', '1']) assert.equal(D.workflowFlag(v), null, String(v));
  assert.deepEqual(Object.assign({}, D.taskFlagFields('Y', '')), {active: true, activityKnown: true, complete: false, completionKnown: false});
  assert.deepEqual(Object.assign({}, D.taskFlagFields('', 'N')), {active: false, activityKnown: false, complete: false, completionKnown: true});
});

test('a task is completed, outstanding or set aside only on explicit flags', () => {
  const D = load();
  const t = (a, c) => D.taskFlagFields(a, c);
  assert.equal(D.taskOutstanding(t('Y', 'N')), true);
  assert.equal(D.taskOutstanding(t('Y', '')), false, 'completion not reported');
  assert.equal(D.taskOutstanding(t('Y', 'Y')), false);
  assert.equal(D.taskOutstanding(t('N', 'N')), false);
  assert.equal(D.taskCompleted(t('N', 'Y')), true);
  assert.equal(D.taskCompleted(t('Y', '')), false);
  assert.equal(D.taskSetAside(t('N', 'N')), true);
  assert.equal(D.taskSetAside(t('', 'N')), false, 'activity not reported');
  assert.equal(D.taskActive({active: null}), false);
  assert.equal(D.taskCompleted(null), false);
  // Reported as finished (Full details folds only that): the flag decides where
  // there is one, a blank flag is unknown, and only a report without any flag
  // is read by its status.
  assert.equal(D.taskFinished(t('N', 'Y'), false), true);
  assert.equal(D.taskFinished(t('Y', 'N'), true), false);
  assert.equal(D.taskFinished(t('Y', ''), true), false);
  assert.equal(D.taskFinished(t('N', ''), true), false);
  assert.equal(D.taskFinished({}, true), true);
  assert.equal(D.taskFinished({}, false), false);
  assert.equal(D.taskFinished(null, true), false);
  // The live task list's open rows: active and not explicitly complete.
  assert.equal(D.taskRowOpen({Active: 'Y', Complete: ''}), true);
  assert.equal(D.taskRowOpen({Active: 'Y', Complete: 'Y'}), false);
  assert.equal(D.taskRowOpen({Active: '', Complete: 'N'}), false);
  // Site Plan's open-task rule is the shared outstanding rule.
  for (const [a, c] of [['Y', 'N'], ['Y', ''], ['N', 'N'], ['Y', 'Y']]) {
    assert.equal(D.landUseTaskOpen(t(a, c)), D.taskOutstanding(t(a, c)), a + c);
  }
});

test('an inspection outcome is its result type, never its words', () => {
  const D = load();
  assert.equal(D.inspectionOutcome(' approved '), 'passed');
  assert.equal(D.inspectionOutcome('DENIED'), 'failed');
  assert.equal(D.inspectionOutcome('Partial Approval'), '');
  assert.equal(D.inspectionTone({ResultType: 'APPROVED'}), 'st-ok');
  assert.equal(D.inspectionTone({ResultType: 'DENIED', Result: 'Approved'}), 'st-warn');
  assert.equal(D.inspectionTone({ResultType: ''}), '');
});

test('a permit inspection summary has one state, and the cards follow it', () => {
  const D = load();
  const s = (known, done, pending) => ({known, done, pending});
  assert.equal(D.inspectionSummaryState(null), 'unknown');
  assert.equal(D.inspectionSummaryState(s(false, 3, 0)), 'unknown');
  assert.equal(D.inspectionSummaryState(s(true, 3, 1)), 'scheduled');
  assert.equal(D.inspectionSummaryState(s(true, 3, 0)), 'completed');
  assert.equal(D.inspectionSummaryState(s(true, 0, 0)), 'none');
  const permit = insp => ({has_isd: true, isd_item: {date: new Date(2026, 0, 2), insp}});
  assert.equal(D.issuedInspectionCategory(null, permit(s(true, 0, 1)))[0], 'Approved – Awaiting Other Review');
  assert.equal(D.issuedInspectionCategory(null, permit(s(true, 2, 0)))[0], 'Revisions Needed');
  assert.equal(D.issuedInspectionCategory(null, permit(s(true, 0, 0)))[0], 'Needs Review');
  assert.equal(D.issuedInspectionCategory(null, permit(s(false, 0, 0)))[0], 'Other');
});

test('a Zoning Letter row adds its record only while its task is open', () => {
  const D = load();
  const row = (Active, Complete) => ({Active, Complete, Task: 'Zoning Review'});
  assert.equal(D.taskAddsRecord('ZONZL-2099-00001', row('Y', 'N')), true);
  assert.equal(D.taskAddsRecord('ZONZL-2099-00001', row('Y', '')), true);
  assert.equal(D.taskAddsRecord('ZONZL-2099-00001', row('Y', 'Y')), false);
  assert.equal(D.taskAddsRecord('ZONZL-2099-00001', row('N', 'N')), false);
});

test('no page file keeps its own copy of the Y/N or result-type rule', () => {
  const dir = path.join(__dirname, '..', '..', 'src', 'js');
  for (const name of fs.readdirSync(dir)) {
    if (name === '31-work-states.js') continue;
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.doesNotMatch(text, /\.(Active|Complete)\)\.toUpperCase\(\) === "[YN]"/, name);
    assert.doesNotMatch(text, /\/\^\(Y\|N\)\$\//, name);
    assert.doesNotMatch(text, /(active|complete) === "[YN]"/, name);
    assert.doesNotMatch(text, /=== "(APPROVED|DENIED)"/, name);
  }
});
