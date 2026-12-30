"use strict";
// Foundation F1/F5 through the real merge path (5.84): number aliases,
// identity conflicts, field authority and provenance in combineReports, with
// the shipped adapters. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

const mainXml = rows => '<Report xmlns="Permit_Active_Workflow"><Details_Collection>' + rows.join('') + '</Details_Collection></Report>';
const mainRow = (id, ids) => '<Details RECORD_ID="' + id + '" ADDR_LINE="1 Example St" Intake_STATUS_DATE="2026-03-02T00:00:00" ' +
  'PlanReview_STATUS="Assigned for Review" PlanReview_ACTION_BY_NAME_FML="Pat Reviewer"' +
  (ids ? ' T_ID1="' + ids[0] + '" T_ID2="' + ids[1] + '" T_ID3="' + ids[2] + '"' : '') + ' />';
const issXml = rows => '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>' +
  rows.join('') + '</Details_Collection></Issuance></Report>';
const issRow = (id, ids, extra) => '<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="' + id + '" ProcessId="5" StepId="9" Task="Permit Issuance" Status="Ready" ' +
  'Balance="0.00" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" Address="9 Other St"' +
  (ids ? ' AccelaID1="' + ids[0] + '" AccelaID2="' + ids[1] + '" AccelaID3="' + ids[2] + '"' : '') + (extra || '') + ' />';

function setup(main, iss) {
  const D = load();
  D.STATE.reports = {};
  D.REPORT_SOURCES.main.snapshot = D.parseReportXml(mainXml(main));
  if (iss) D.REPORT_SOURCES.issuance.snapshot = D.parseIssuanceXml(issXml(iss));
  return D;
}

test('a number printed differently by another source joins the same record', () => {
  const D = setup([mainRow('BLD-2026-0101')], [issRow(' bld-2026-0101 ')]);
  const data = D.combineReports();
  assert.equal(data.permits.size, 1);
  const p = data.permits.get('BLD-2026-0101');
  assert.equal(p.record_id, 'BLD-2026-0101');           // the first source's form: the notes key
  assert.deepEqual(Array.from(D.recordSources(p)).sort(), ['issuance', 'main']);
  assert.equal(p.has_iss, true);
  // Only case and spacing are aliases; any other difference is another record.
  assert.equal(D.recordNumberKey(' bld-2026-0101 '), D.recordNumberKey('BLD-2026-0101'));
  assert.notEqual(D.recordNumberKey('BLD-2026-0101A'), D.recordNumberKey('BLD-2026-0101'));
});

test('personal notes keyed by the record number stay attached across an alias join', () => {
  const D = setup([mainRow('BLD-2026-0102')], [issRow('bld-2026-0102')]);
  D.WORK.personal['BLD-2026-0102'] = {note: 'call back'};
  const p = D.combineReports().permits.get('BLD-2026-0102');
  assert.equal(D.WORK.personal[p.record_id].note, 'call back');
});

test('sources that disagree on the Accela key are recorded, not silently merged as verified', () => {
  const D = setup([mainRow('BLD-2026-0103', ['26CAP', '00000', '00011'])], [issRow('BLD-2026-0103', ['26CAP', '00000', '00099'])]);
  const p = D.combineReports().permits.get('BLD-2026-0103');
  assert.equal(p.accela_id3, '00011');                  // the first source keeps the field
  assert.equal(D.identityConflict(p), true);
  const c = p.identity_conflicts[0];
  assert.deepEqual([c.field, c.kept, c.keptFrom, c.offered, c.source], ['accela_id3', '00011', 'main', '00099', 'issuance']);
  assert.equal(D.recordIdentity(p).verified, false);
  assert.equal(D.accelaLinkFor(p).url, '');            // no deep link to a disputed key
  assert.match(D.drawerHtml(p, 'plan'), /Sources disagree on this record&#39;s Accela key \(Active Workflow, Issuance\)|Sources disagree on this record.s Accela key/);
  // The rows are still on the record: nothing disappears from a list.
  assert.equal(p.has_iss, true);
  assert.equal(p.has_plan, true);
});

test('agreeing keys are verified, carry provenance and keep the deep link', () => {
  const ids = ['26CAP', '00000', '00012'];
  const D = setup([mainRow('BLD-2026-0104', ids)], [issRow('BLD-2026-0104', ids)]);
  const p = D.combineReports().permits.get('BLD-2026-0104');
  assert.equal(D.identityConflict(p), false);
  assert.equal(D.recordIdentity(p).verified, true);
  assert.equal(p.provenance.accela_id1, 'main');
  assert.equal(p.provenance.address, 'main');
  assert.notEqual(D.accelaLinkFor(p).url, '');
});

test('a key first supplied by a later source is attributed to it', () => {
  const D = setup([mainRow('BLD-2026-0105')], [issRow('BLD-2026-0105', ['26CAP', '00000', '00013'])]);
  const p = D.combineReports().permits.get('BLD-2026-0105');
  assert.equal(p.provenance.accela_id1, 'issuance');
  assert.equal(p.provenance.address, 'main');
  assert.equal(D.recordIdentity(p).verified, true);
});

test('authority is the fixed source order, not arrival order; replay and partial refresh agree', () => {
  const build = order => {
    const D = load(); D.STATE.reports = {};
    const snaps = {
      main: () => D.parseReportXml(mainXml([mainRow('BLD-2026-0106', ['26CAP', '00000', '00014'])])),
      issuance: () => D.parseIssuanceXml(issXml([issRow('BLD-2026-0106', ['26CAP', '00000', '00098'])]))};
    order.forEach(id => { D.REPORT_SOURCES[id].snapshot = snaps[id](); });
    return D;
  };
  const summary = (D, data) => { const p = data.permits.get('BLD-2026-0106');
    return JSON.stringify({ids: [p.accela_id1, p.accela_id2, p.accela_id3], prov: p.provenance, conflicts: p.identity_conflicts}); };
  const a = build(['main', 'issuance']), b = build(['issuance', 'main']);
  const snapshotBefore = JSON.stringify(a.REPORT_SOURCES.main.snapshot.permits.get("BLD-2026-0106"));
  const first = summary(a, a.combineReports());
  assert.equal(summary(b, b.combineReports()), first);
  assert.equal(summary(a, a.combineReports()), first);     // replay: no duplicated conflicts
  // Partial refresh: issuance failed (no snapshot): no conflict, no claim from it.
  a.REPORT_SOURCES.issuance.snapshot = null;
  const p = a.combineReports().permits.get('BLD-2026-0106');
  assert.equal(D_conflicts(p), 0);
  assert.deepEqual(Array.from(a.recordSources(p)), ['main']);
  // The retained main snapshot is never marked by a combine.
  assert.equal(JSON.stringify(a.REPORT_SOURCES.main.snapshot.permits.get('BLD-2026-0106')), snapshotBefore);
});
function D_conflicts(p) { return (p.identity_conflicts || []).length; }

test('a conflicted record cannot be eligible or ready in any issuance consumer', () => {
  const D = setup([mainRow('BLD-2026-0110', ['26CAP', '00000', '00011'])], [issRow('BLD-2026-0110', ['26CAP', '00000', '00099'])]);
  const p = D.combineReports().permits.get('BLD-2026-0110');
  D.STATE.reports = {issuance: {ok: true, requested: true, at: new Date(), source: 'server', freshness: 'live'}};
  assert.equal(D.eligibility('issuance', p).state, 'unknown');
  assert.equal(D.reviewTasks(p, 'iss')[0].sub, 'Needs Verification');
  assert.match(D.drawerHtml(p, 'plan'), /needs verification/i);
});

test('partial keys from different reports never fabricate a verified Accela key', () => {
  const D = setup([mainRow('BLD-2026-0111', ['26CAP', '', ''])], [issRow('BLD-2026-0111', ['', '00000', '00011'])]);
  const p = D.combineReports().permits.get('BLD-2026-0111');
  assert.equal(D.recordIdentity(p).verified, false);
  assert.equal(D.accelaLinkFor(p).url, '');
});

test('a complete reported key can replace compatible partial evidence as one tuple', () => {
  const D = setup([mainRow('BLD-2026-0112', ['26CAP', '', ''])], [issRow('BLD-2026-0112', ['26CAP', '00000', '00012'])]);
  const data = D.combineReports(), p = data.permits.get('BLD-2026-0112');
  assert.equal(D.recordIdentity(p).verified, true);
  for (const field of ['accela_id1', 'accela_id2', 'accela_id3']) assert.equal(p.provenance[field], 'issuance');
  assert.equal(D.REPORT_SOURCES.main.snapshot.permits.get('BLD-2026-0112').accela_id2, '');
  assert.equal(JSON.stringify(D.combineReports().permits.get(p.record_id)), JSON.stringify(p));
});

test('aliases within the main source retain both review tracks and the first note key', () => {
  const D = setup([mainRow('BLD-2026-0113'), '<Details RECORD_ID="bld-2026-0113" ZoningReview_STATUS="Assigned for Review" />']);
  const p = D.combineReports().permits.values().next().value;
  assert.equal(p.record_id, 'BLD-2026-0113');
  assert.equal(p.has_plan, true);
  assert.equal(p.has_zon, true);
});

test('aliased issuance rows keep all distinct task instances', () => {
  const D = setup([], [issRow('BLD-2026-0114'), issRow('bld-2026-0114').replace('ProcessId="5"', 'ProcessId="6"')]);
  const data = D.combineReports();
  assert.equal(data.permits.size, 1);
  assert.equal(data.permits.values().next().value.iss_tasks.length, 2);
});

test('aliased Site Plan rows keep parent and subtasks; task rows for an unlisted permit add nothing (6.26)', () => {
  const D = load();
  D.REPORT_SOURCES.landuse.snapshot = [
    {RecordId: 'LNDUSE-2026-0115', Task: 'LM Agency Verification', TID4: '1', TID5: '1', IsActive: 'Y', IsComplete: 'N'},
    {RecordId: 'lnduse-2026-0115', Task: 'Agency A', ParentTask: 'LM Agency Verification', TID4: '1', TID5: '2', IsActive: 'N', IsComplete: 'Y'}];
  D.REPORT_SOURCES.tasks.snapshot = [
    {RecordID: 'BLD-2026-0116', ProcessId: '1', StepId: '1', Task: 'Plan Review', Active: 'Y', Complete: 'N'},
    {RecordID: 'bld-2026-0116', ProcessId: '1', StepId: '2', Task: 'Zoning Review', Active: 'Y', Complete: 'N'}];
  const data = D.combineReports();
  assert.equal(data.permits.size, 1);
  assert.equal(data.permits.get('LNDUSE-2026-0115').lu_tasks.length, 2);
  assert.equal(data.permits.has('BLD-2026-0116'), false);
});


test('disputed Site Plan record identity prevents the ready-to-advance claim', () => {
  const D = load();
  D.REPORT_SOURCES.landuse.snapshot = [
    {RecordId: 'LNDUSE-2026-0117', Task: 'LM Agency Verification', TID1: '26CAP', TID2: '0', TID3: '1', TID4: '1', TID5: '1', IsActive: 'Y', IsComplete: 'N'},
    {RecordId: 'LNDUSE-2026-0117', Task: 'Agency A', ParentTask: 'LM Agency Verification', TID1: '26CAP', TID2: '0', TID3: '2', TID4: '1', TID5: '2', IsActive: 'N', IsComplete: 'Y'}];
  const p = D.combineReports().permits.get('LNDUSE-2026-0117');
  assert.equal(D.identityConflict(p), true);
  assert.equal(D.landUseReadiness(p).ready, false);
});


test('the shared fact merge also preserves atomic identity evidence', () => {
  const D = load(), p = D.makePermit('BLD-2026-0118');
  p.accela_id1 = '26CAP';
  const row = Object.assign(D.makePermit(p.record_id), {accela_id2: '00000', accela_id3: '00018'});
  assert.equal(D.mergeRecordFacts(p, row, 'synthetic').merged, true);
  assert.equal(D.recordIdentity(p).verified, false);
  assert.equal(D.accelaLinkFor(p).url, '');
});
