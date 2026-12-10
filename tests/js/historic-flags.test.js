"use strict";
// Roadmap A2 (independent review 2026-12-07, finding 2): Historic task
// presence comes from the database's explicit workflow flags, never from
// blank reviewer/status/comments. Synthetic rows through the real
// parse -> merge pipeline.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'hist'};}}});
  D.STATE.today = new Date(2026, 11, 7);
  return D;
}
function permitFrom(D, attrs) {
  const xml = '<Report xmlns="ActiveLandmarkHistoricReviewPermits" Name="ActiveLandmarkHistoricReviewPermits" DashboardSource="database">' +
    '<Tablix1><Details_Collection><Details RecordID="BLD-2026-0001" IntakeDate="2026-11-02T00:00:00" ' +
    attrs + ' /></Details_Collection></Tablix1></Report>';
  const permits = new Map();
  D.mergeHistoricRows(permits, D.parseHistoricXml(xml));
  const p = permits.get('BLD-2026-0001');
  D.STATE.permits = [p];
  return p;
}
const labels = (D, p) => Array.from(D.reviewTasks(p, 'hist'), t => t.label).sort();

test('Historic work excludes approval-only permits but retains their review context',()=>{
  const D=domain();
  const p=permitFrom(D,'Tasks="Permit Issuance" LandmarkStatus="Approved" HistoricStatus="Approved" '+
    'LandmarkActive="N" LandmarkComplete="Y" HistoricActive="N" HistoricComplete="Y"');
  assert.equal(D.permitInReviewType(p,'hist'),false);
  assert.equal(D.selectRecords('historic',[p],D.STATE.today).length,0);
  assert.deepEqual(labels(D,p),['Landmark Review','Local Historic Review']);
  assert.match(D.drawerHtml(p,'issue'),/Approved/);
});

test('Historic keeps unfinished companions and unknown statuses, including blank active tasks',()=>{
  for(const status of ['Under Review','Additional Info Required','Revision Received','','Unexpected Status']){
    const D=domain();const p=permitFrom(D,'LandmarkStatus="Approved" LandmarkActive="N" LandmarkComplete="Y" '+
      'HistoricStatus="'+status+'" HistoricActive="Y" HistoricComplete="N"');
    assert.equal(D.permitInReviewType(p,'hist'),true,status);
  }
});

test('Historic excludes approval-only legacy exports and stale active approval flags',()=>{
  for(const flags of ['', 'HistoricActive="Y" HistoricComplete="Y"', 'HistoricActive="Y" HistoricComplete="N"']){
    const D=domain();const p=permitFrom(D,'HistoricStatus="Approved" '+flags);
    assert.equal(D.permitInReviewType(p,'hist'),false,flags);
  }
});

test('blank active Landmark stays beside an approved inactive Local Historic task', () => {
  const D = domain();
  const p = permitFrom(D, 'Tasks="Landmark Review, Permit Issuance" HistoricStatus="Approved" ' +
    'HistoricReviewer="Example Reviewer" HistoricStatusDate="2026-11-20T00:00:00" ' +
    'LandmarkActive="Y" LandmarkComplete="N" HistoricActive="N" HistoricComplete="Y"');
  assert.equal(p.has_land, true);
  assert.equal(p.has_hld, false);
  assert.deepEqual(labels(D, p), ['Landmark Review']);
  assert.equal(D.histPrimary(p), 'land');
  // The approved companion is context, not current work or a reviewer's load.
  assert.deepEqual(Array.from(D.histReviewersFor(p)), []);
  assert.equal(p.hist_context.length, 1);
  assert.equal(p.hist_context[0].label, 'Local Historic Review');
  assert.match(D.drawerHtml(p, 'hist'), /Local Historic Review: Approved by Example Reviewer/);
  const m = D.collectMetrics('hist');
  assert.equal(m.byReviewer['Example Reviewer'], undefined);
});

test('the reverse: blank active Local Historic beside an approved Landmark task', () => {
  const D = domain();
  const p = permitFrom(D, 'LandmarkStatus="Approved" LandmarkReviewer="Example Reviewer" ' +
    'LandmarkActive="N" LandmarkComplete="Y" HistoricActive="Y" HistoricComplete="N"');
  assert.deepEqual(labels(D, p), ['Local Historic Review']);
  assert.equal(D.histPrimary(p), 'hld');
});

test('both blank and active: both tasks shown, not started', () => {
  const D = domain();
  const p = permitFrom(D, 'LandmarkActive="Y" LandmarkComplete="N" HistoricActive="Y" HistoricComplete="N"');
  assert.deepEqual(labels(D, p), ['Landmark Review', 'Local Historic Review']);
  assert.equal(D.landTrack(p)[0], D.hldTrack(p)[0]);
  assert.equal(p.hist_context, undefined);
});

test('a task that is not on the permit is not invented', () => {
  const D = domain();
  const p = permitFrom(D, 'HistoricActive="Y" HistoricComplete="N"');
  assert.deepEqual(labels(D, p), ['Local Historic Review']);
  assert.equal(p.has_land, false);
});

test('approved awaiting issuance (no task active): both reported tasks stay, as done', () => {
  const D = domain();
  const p = permitFrom(D, 'Tasks="Permit Issuance" LandmarkStatus="Approved" HistoricStatus="Approved" ' +
    'LandmarkActive="N" LandmarkComplete="Y" HistoricActive="N" HistoricComplete="Y"');
  assert.deepEqual(labels(D, p), ['Landmark Review', 'Local Historic Review']);
  assert.equal(D.histTrack(p)[0], D.landTrack(p)[0]);
});

test('a reopened task (active again, with an old status) is current work', () => {
  const D = domain();
  const p = permitFrom(D, 'LandmarkStatus="Revision Received" LandmarkReviewer="Example Reviewer" ' +
    'LandmarkActive="Y" LandmarkComplete="N" HistoricStatus="Approved" HistoricActive="N" HistoricComplete="Y"');
  assert.deepEqual(labels(D, p), ['Landmark Review']);
  assert.deepEqual(Array.from(D.histReviewersFor(p)), ['Example Reviewer']);
});

test('an inactive companion not marked complete says so', () => {
  const D = domain();
  const p = permitFrom(D, 'LandmarkActive="Y" HistoricActive="N" HistoricComplete="N" HistoricStatus="Not Required"');
  assert.match(D.drawerHtml(p, 'hist'), /not marked complete/);
});

test('the positional report keeps its own data-based rule', () => {
  const D = domain();
  const p = D.makePermit('BLD-2026-0002');
  D.mergeHistoricRow(p, {cell9: 'Landmark Review', cell16: 'Approved', cell15: 'Example Reviewer'});
  assert.equal(p.has_hld, true);
  assert.equal(p.has_land, false);
});

test('R4: an inactive unfinished Landmark beside an inactive approved Local Historic stays context', () => {
  const D = domain();
  const p = permitFrom(D, 'Tasks="Permit Issuance" LandmarkStatus="Assigned for Review" LandmarkReviewer="Lee Landmark" ' +
    'LandmarkActive="N" LandmarkComplete="N" HistoricStatus="Approved" HistoricReviewer="Example Reviewer" ' +
    'HistoricStatusDate="2026-11-20T00:00:00" HistoricActive="N" HistoricComplete="Y"');
  assert.equal(p.has_land, false);
  assert.equal(p.has_hld, true);
  assert.deepEqual(labels(D, p), ['Local Historic Review']);
  assert.equal(p.hist_context.length, 1);
  assert.equal(p.hist_context[0].label, 'Landmark Review');
  // No current work or reviewer load for the inactive companion.
  assert.equal(Array.from(D.histReviewersFor(p)).includes('Lee Landmark'), false);
  assert.equal(Array.from(D.workTasks(p)).some(t => t.rev === 'Lee Landmark'), false);
  assert.equal(Array.from(D.workTasks(p)).some(t => D.workOpen(t) && D.workOwner(t) === 'ours'), false);
});

test('R4: with neither task finished nor active, both are still shown (nothing disappears)', () => {
  const D = domain();
  const p = permitFrom(D, 'Tasks="Permit Issuance" LandmarkStatus="Assigned for Review" LandmarkActive="N" LandmarkComplete="N" ' +
    'HistoricStatus="Assigned for Review" HistoricActive="N" HistoricComplete="N"');
  assert.deepEqual(labels(D, p), ['Landmark Review', 'Local Historic Review']);
});
