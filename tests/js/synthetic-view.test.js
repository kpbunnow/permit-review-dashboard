"use strict";
// Refactoring plan R5 (7.12): a developer can register, display, test and
// remove a synthetic view without a special case in any other view or in
// the HTTP handler. The view is the TEST-ONLY SQL foundation profile
// (tests/fixtures/sql_foundation_profile.js): two views in their own section,
// a records source and a per-record detail source, read from the synthetic
// database views tests/synthetic_sql_views.py registers on the real server.
// The server side of the proof (same handler, same contract, removal leaves
// nothing) is tests/test_source_contracts.py; this is the page side.
process.env.TZ = "America/Chicago";
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {load} = require('./harness');

const fx = name => fs.readFileSync(path.join(__dirname, '..', 'fixtures', name), 'utf8');
const profile = fx('sql_foundation_profile.js');
const synthetic = JSON.parse(fx('synthetic_source_manifest.json')).database_views;
const SCOPE = 'since=2026-11-01';
const issuedXml = '<Report xmlns="DashboardSyntheticFoundation" Name="SyntheticIssued" DashboardSource="database" DashboardScope="' + SCOPE + '"><Rows><Details_Collection>' +
  '<Details RecordID="BLD-2099-00001" IssuedDate="2026-11-02" Kind="BLD" />' +
  '<Details RecordID="ZON-2099-00003" IssuedDate="2026-12-01" Kind="ZON" />' +
  '</Details_Collection></Rows></Report>';

// The page with every shipped fixture loaded, and the synthetic view's data
// too when it is registered.
function page(withProfile) {
  const D = withProfile ? load({}, profile) : load();
  D.STATE.today = new Date(2026, 11, 18);
  D.STATE.reports = {};
  const S = D.REPORT_SOURCES;
  S.main.snapshot = D.parseReportXml(fx('sample_report.xml'));
  S.historic.snapshot = D.parseHistoricXml(fx('historic_report.xml'));
  S.landuse.snapshot = D.parseLandUseXml(fx('land_use_report.xml'));
  S.issued.snapshot = D.parseIssuedXml(fx('issued_report.xml'));
  S.intake.snapshot = D.parseIntakeXml(fx('intake_report.xml'));
  if (withProfile) S.sqlissued.snapshot = S.sqlissued.parse(issuedXml, 'test');
  const data = D.combineReports();
  const records = Array.from(data.permits.values());
  D.STATE.byId = data.permits;
  D.STATE.recordFacts = new Map();
  return {D, records};
}

// What every SHIPPED view shows: which records it lists, in which views each
// record is, and each listed record's row.
function shippedOutput(D, records, shippedIds) {
  const now = new Date(2026, 11, 18, 9);
  const selected = D.selectViewRecords(records, now);
  D.STATE.viewSelections = selected.selections;
  D.STATE.viewSelectionUniverse = new Set(records);
  D.STATE.viewMembership = D.viewMembershipIndex(selected.selections);
  const out = {};
  for (const v of D.REVIEW_TYPES.filter(t => shippedIds.includes(t.id))) {
    const members = records.filter(p => D.permitInReviewType(p, v.id)).map(p => p.record_id).sort();
    out[v.id] = {members, membership: members.map(id => D.recordViewMembership(D.STATE.byId.get(id)))};
  }
  // Rows carry one empty set of data attributes per registered track (the
  // generic loop in recordDataAttrs); the synthetic track's own set is the
  // only thing it may add to another view's row.
  out.rows = records.filter(p => !p.has_sqi).map(p => D.renderOneRecord(p).replace(/ data-(has)?sqi(-[a-z]+)?="[^"]*"/g, ''));
  return out;
}

test('R5 register: the synthetic view and its sources meet the same declaration and agree with the server', () => {
  const {D} = page(true);
  const mine = D.REVIEW_TYPES.filter(v => v.section === 'sqf');
  assert.deepEqual(Array.from(mine, v => v.id), ['sqi', 'sqib']);
  for (const v of mine) assert.deepEqual(Array.from(D.viewDeclarationProblems(v)), [], v.id);
  const expectations = D.pageSourceExpectations().filter(e => /sqlsyn/.test(e.url));
  assert.deepEqual(Array.from(expectations, e => e.id).sort(), ['sqlissued', 'sqlsyn_events']);
  for (const e of expectations) {
    const server = Object.values(synthetic).find(v => v.path === e.url.split('?')[0]);
    assert.ok(server, e.id);
    assert.deepEqual(Array.from(D.sourceAgreement(e, server)), [], e.id);
  }
});

test('R5 display: it lists its own records through the shared selection, rows and details', () => {
  const {D, records} = page(true);
  shippedOutput(D, records, []);
  const sqi = records.filter(p => D.permitInReviewType(p, 'sqi')).map(p => p.record_id).sort();
  assert.deepEqual(sqi, ['BLD-2099-00001', 'ZON-2099-00003']);
  assert.deepEqual(records.filter(p => D.permitInReviewType(p, 'sqib')).map(p => p.record_id), ['BLD-2099-00001']);
  const html = D.renderOneRecord(D.STATE.byId.get('BLD-2099-00001'));
  assert.match(html, /data-record-id="BLD-2099-00001"/);
  assert.equal(D.viewDeclaration(D.reviewTypeDef('sqi')).sources.reads[0], 'sqlissued');
});

test('R5 no special cases: every shipped view shows exactly the same with or without it', () => {
  const shippedIds = load().REVIEW_TYPES.map(v => v.id);
  const without = page(false), withIt = page(true);
  const a = shippedOutput(without.D, without.records, shippedIds);
  const b = shippedOutput(withIt.D, withIt.records, shippedIds);
  assert.ok(a.rows.length > 20 && Object.values(a).some(v => v.members && v.members.length), 'the comparison covers real rows');
  assert.deepEqual(b, a);
});

test('R5 remove: without the profile nothing of it remains', () => {
  const D = load();
  assert.ok(!D.SECTIONS.some(s => s.id === 'sqf'));
  assert.ok(!D.REVIEW_TYPES.some(v => v.section === 'sqf'));
  for (const id of ['sqlissued']) assert.ok(!(id in D.REPORT_SOURCES), id);
  assert.ok(!('sqi' in D.REVIEW_TRACKS) && !('sqlissued' in D.RECORD_SELECTORS) && !('sqlsyn_events' in D.SCOPED_SOURCES));
  assert.ok(!D.DETAIL_SECTIONS.some(s => s.id === 'sqlevents'));
  assert.ok(!D.pageSourceExpectations().some(e => /sqlsyn/.test(e.url)));
});
