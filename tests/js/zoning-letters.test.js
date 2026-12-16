"use strict";
// 6.87: Zoning Letters (ZONZL) are in no report, only in the live task list,
// so the list builds their records (CONFIG.TASKS.ADD_RECORD_PREFIXES) and the
// Sign/Letter view lists them. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 14);
  return D;
}
function row(extra) {
  return Object.assign({RecordID: 'ZONZL-2026-00001', ProcessId: '5', StepId: '2', Task: 'Zoning Review',
    Status: 'Assigned for Review', StatusDate: '2026-12-08T09:00:00', Active: 'Y', Complete: '',
    AssignedTo: 'Pat Example', AssignedDate: '2026-12-09T10:00:00', ActionBy: 'Sam Test', Address: '100 EXAMPLE ST',
    Description: 'Zoning letter for a synthetic parcel', AccelaID1: '26TMP', AccelaID2: '00000', AccelaID3: '00001'}, extra || {});
}

test('an active Zoning Review task on a ZONZL record builds a Sign/Letter record', () => {
  const D = domain();
  const permits = new Map();
  const out = D.mergeTaskRows(permits, [row()]);
  assert.equal(out.rows, 1);
  const p = permits.get('ZONZL-2026-00001');
  assert.ok(p, 'the record is built from its task');
  assert.equal(p.has_zon, true);
  assert.equal(p.zon_status, 'Assigned for Review');
  assert.equal(p.description, 'Zoning letter for a synthetic parcel');
  assert.ok(p.address);
  assert.equal(p.from_task_list, true);
  // Aged from the earlier of the task's assigned and status dates.
  assert.equal(p.intake_raw, '2026-12-08T09:00:00');
  const later = new Map();
  D.mergeTaskRows(later, [row({AssignedDate: '2026-12-07T08:00:00'})]);
  assert.equal(later.get('ZONZL-2026-00001').intake_raw, '2026-12-07T08:00:00');
  assert.equal(p.wf_tasks.length, 1);
  assert.equal(D.taskAssignment(p, 'zon').name, 'Pat Example');
  assert.ok(D.CONFIG.SIGN_PREFIXES.some(x => p.record_id.indexOf(x) === 0), 'its prefix lists it under Sign/Letter');
  assert.equal(D.reviewTypeDef('sign').label, 'Sign/Letter');
});

test('other prefixes, finished or inactive tasks and other task names build nothing', () => {
  const D = domain();
  for (const extra of [{RecordID: 'BLD-2026-0001'}, {RecordID: 'ZONSGN-2026-0001'}, {Active: 'N'},
      {Complete: 'Y'}, {Task: 'Plan Review'}, {Task: 'Intake'}]) {
    const permits = new Map();
    D.mergeTaskRows(permits, [row(extra)]);
    assert.equal(permits.size, 0, JSON.stringify(extra));
  }
});

test('with two open Zoning Review tasks, the latest sets the status and the earliest the age', () => {
  const D = domain();
  const permits = new Map();
  D.mergeTaskRows(permits, [
    row({StatusDate: '2026-12-11T09:00:00', AssignedDate: '2026-12-11T09:00:00', Status: 'Additional Info Required'}),
    row({ProcessId: '6', StatusDate: '2026-12-13T09:00:00', AssignedDate: '2026-12-13T09:00:00', Status: 'Assigned for Review'}),
    row({ProcessId: '4', StatusDate: '2026-12-02T09:00:00', AssignedDate: '2026-12-02T08:00:00', Status: 'Under Review'})]);
  const p = permits.get('ZONZL-2026-00001');
  assert.equal(p.zon_status, 'Assigned for Review');
  assert.equal(p.intake_raw, '2026-12-02T08:00:00');
  assert.equal(p.wf_tasks.length, 3);
});

test('a ZONZL record a report already lists is not rebuilt', () => {
  const D = domain();
  const p = Object.assign(D.makePermit('ZONZL-2026-00001'), {has_zon: true, zon_status: 'Under Review', address: 'Report address'});
  const permits = new Map([[p.record_id, p]]);
  D.mergeTaskRows(permits, [row()]);
  assert.equal(permits.get('ZONZL-2026-00001'), p);
  assert.equal(p.zon_status, 'Under Review');
  assert.equal(p.address, 'Report address');
  assert.equal(p.from_task_list, undefined);
});
