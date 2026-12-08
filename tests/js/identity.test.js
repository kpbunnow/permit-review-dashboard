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
const issRow = (id, ids, extra) => '<Details RecordID="' + id + '" ProcessId="5" StepId="9" Task="Permit Issuance" Status="Ready" ' +
  'Balance="0.00" FeeNew="0" Holds="0" OtherOpenCount="0" Address="9 Other St"' +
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
  assert.match(D.drawerHtml(p, 'plan'), /Sources disagree on this record&#39;s Accela key \(Active workflow, Issuance\)|Sources disagree on this record.s Accela key/);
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
  const first = summary(a, a.combineReports());
  assert.equal(summary(b, b.combineReports()), first);
  assert.equal(summary(a, a.combineReports()), first);     // replay: no duplicated conflicts
  // Partial refresh: issuance failed (no snapshot): no conflict, no claim from it.
  a.REPORT_SOURCES.issuance.snapshot = null;
  const p = a.combineReports().permits.get('BLD-2026-0106');
  assert.equal(D_conflicts(p), 0);
  assert.deepEqual(Array.from(a.recordSources(p)), ['main']);
  // The retained main snapshot is never marked by a combine.
  assert.equal(a.REPORT_SOURCES.main.snapshot.permits.get('BLD-2026-0106').identity_conflicts, undefined);
});
function D_conflicts(p) { return (p.identity_conflicts || []).length; }
