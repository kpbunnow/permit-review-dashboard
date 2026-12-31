"use strict";
// Foundation readiness proof (docs/archive/FOUNDATION_PLAN.md F1-F7, 5.80). Every
// record, source, subject and rule below that is not part of the product is
// TEST-ONLY and synthetic: the deferred views (no-review issuance,
// inspections, inspection history, expiration) are not implemented. These
// tests show the contracts can carry them without copying the program.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');
const mainXml = fs.readFileSync(path.join(__dirname, '../fixtures/sample_report.xml'), 'utf8');

test('missing lifecycle flags stay unknown and contradictory issuance evidence conflicts', () => {
  const D = load();
  for (const kind of ['issued', 'closed']) {
    for (const value of [undefined, null, '', 0, 'false']) {
      const p = D.makePermit('UNKNOWN');
      D.recordFact(p, {kind, value, source: 'synthetic'});
      assert.equal(D.recordLifecycle(p).state, 'unknown', kind + ': ' + String(value));
    }
  }
  const p = D.makePermit('CONFLICT');
  D.recordFact(p, {kind: 'issued', value: true, source: 'a'});
  D.recordFact(p, {kind: 'issued', value: false, source: 'b'});
  assert.equal(D.recordLifecycle(p).state, 'conflict');
});

test('nested subject evidence has deterministic tie resolution in either arrival order', () => {
  const D = load();
  const a = {source: 'test', kind: 'result', id: '1', evidence: {nested: {result: 'Pass'}}};
  const b = {source: 'test', kind: 'result', id: '1', evidence: {nested: {result: 'Fail'}}};
  const merge = rows => {
    const p = D.makePermit('NESTED'); rows.forEach(r => D.attachSubject(p, r));
    return JSON.stringify(D.subjectsOf(p, 'result'));
  };
  assert.equal(merge([a, b]), merge([b, a]));
  assert.equal(merge([a, b, a, b]), merge([a, b]));
});

test('attached facts and subjects own their evidence rather than aliasing input snapshots', () => {
  const D = load(), p = D.makePermit('SNAPSHOT');
  const fact = {kind: 'issued', value: true, source: 'test', at: new Date(2026, 2, 4)};
  const subject = {kind: 'result', id: '1', source: 'test', evidence: {result: 'Pass'}, at: new Date(2026, 2, 4)};
  D.recordFact(p, fact); D.attachSubject(p, subject);
  fact.value = false; fact.at.setFullYear(2020);
  subject.evidence.result = 'Fail'; subject.at.setFullYear(2020);
  assert.equal(D.recordLifecycle(p).state, 'issued');
  assert.equal(D.factsOf(p, 'issued')[0].at.getFullYear(), 2026);
  assert.equal(D.subjectsOf(p, 'result')[0].evidence.result, 'Pass');
  assert.equal(D.subjectsOf(p, 'result')[0].at.getFullYear(), 2026);
});

test('composite subject keys cannot collide when a source key contains a separator', () => {
  const D = load();
  assert.notEqual(D.subjectId(['a/b', 'c']), D.subjectId(['a', 'b/c']));
  assert.notEqual(D.subjectId(['a%2Fb', 'c']), D.subjectId(['a/b', 'c']));
  assert.equal(D.subjectId(['1', '2']), '1/2');
});

test('unknown timestamps and subject kind names do not break evidence collection', () => {
  const D = load(), p = D.makePermit('UNDATED');
  const row = {source: 'test', kind: 'constructor', id: '1', at: new Date('invalid'), evidence: {value: 'a'}};
  D.attachSubject(p, row);
  D.attachSubject(p, {...row, evidence: {value: 'b'}});
  assert.equal(D.subjectsOf(p, 'constructor').length, 1);
});

// A test-only "lifecycle" source: rows name a record and say it was issued.
// It lists records for no section (home: null): retained, never a review row.
function lifecycleSource(D, rows) {
  D.REPORT_SOURCES.lifecycle_test = {
    label: 'Lifecycle (test only)', records: true,
    contract: {grain: 'one row per record (test)', keys: ['RecordID'], home: null, scope: 'synthetic', complete: false},
    merge(permits, snapshot) {
      snapshot.forEach(r => {
        let p = permits.get(r.id);
        if (!p) { p = D.makePermit(r.id); permits.set(r.id, p); }
        p.address = p.address || r.address;
        if (r.issued) D.recordFact(p, {kind: 'issued', value: true, at: r.issued, source: 'lifecycle_test'});
      });
      return {rows: snapshot.length, skipped: 0};
    },
    snapshot: rows, at: new Date(), error: null, loading: false, source: 'server'};
}
const ISSUED = {id: 'TEST-2026-9001', address: '9 Example St', issued: new Date(2026, 2, 3, 9, 30)};

test('F1: a zero-review issued record is retained, found by identity and never added to a review list', () => {
  const D = load();
  lifecycleSource(D, [ISSUED]);
  const data = D.combineReports();
  const p = data.permits.get('TEST-2026-9001');
  assert.ok(p, 'retained');
  assert.deepEqual(Array.from(D.recordSources(p)), ['lifecycle_test']);
  assert.equal(D.recordListed(p), false);
  assert.equal(D.permitInSection(p, 'bcr'), false);
  assert.equal(D.permitInSection(p, 'lu'), false);
  assert.equal(D.selectRecords('review', [p]).length, 0);
  assert.equal(D.recordLifecycle(p).state, 'issued');
  const index = D.recordIndex(Array.from(data.permits.values()));
  assert.equal(D.findRecord(index, 'test-2026-9001 ').record, p);
  assert.equal(D.findRecord(index, D.recordIdentity(p).key).record, p);
});

test('F1: joining another source gives one record; main membership keeps today\'s lists', () => {
  const D = load();
  D.REPORT_SOURCES.main.snapshot = D.parseReportXml(mainXml);
  lifecycleSource(D, [Object.assign({}, ISSUED, {id: 'TEST-2026-0002'})]);
  const data = D.combineReports();
  const p = data.permits.get('TEST-2026-0002');
  assert.deepEqual(Array.from(D.recordSources(p)).sort(), ['lifecycle_test', 'main']);
  assert.equal(D.recordListed(p), true);
  assert.equal(D.recordLifecycle(p).state, 'issued');
  // Every main-report permit is still listed and in Building Code Review.
  D.REPORT_SOURCES.main.snapshot.permits.forEach((_, id) => {
    assert.equal(D.recordListed(data.permits.get(id)), true, id);
  });
  // ...and the retained snapshot was not marked (membership is per combine).
  assert.equal(D.REPORT_SOURCES.main.snapshot.permits.get('TEST-2026-0002').sources, undefined);
});

test('F1/F5: a missing source or a review leaving the report does not invent a lifecycle', () => {
  const D = load();
  D.REPORT_SOURCES.main.snapshot = D.parseReportXml(mainXml);
  let data = D.combineReports();
  const id = 'TEST-2026-0002';
  assert.equal(D.recordLifecycle(data.permits.get(id)).state, 'unknown');
  // The lifecycle source failed: nothing about issuance is claimed.
  lifecycleSource(D, null);
  data = D.combineReports();
  assert.equal(D.recordLifecycle(data.permits.get(id)).state, 'unknown');
  assert.deepEqual(Array.from(D.recordSources(data.permits.get(id))), ['main']);
  // The record leaves the active-review report: it is simply not there; no
  // closed/issued fact, no tombstone.
  D.REPORT_SOURCES.main.snapshot.permits.delete(id);
  data = D.combineReports();
  assert.equal(data.permits.has(id), false);
});

test('F1: same number, different verified keys are different records', () => {
  const D = load();
  const a = Object.assign(D.makePermit('BLD-2026-1'), {accela_id1: '26A', accela_id2: '00000', accela_id3: '00001'});
  const b = Object.assign(D.makePermit('BLD-2026-1'), {accela_id1: '26A', accela_id2: '00000', accela_id3: '00999'});
  assert.equal(D.sameRecord(a, b), false);
  assert.deepEqual(Object.assign({}, D.mergeRecordFacts(a, b, 'x')), {merged: false, conflict: 'identity'});
  const idx = D.recordIndex([a, b]);
  assert.equal(D.findRecord(idx, 'BLD-2026-1').ambiguous, true);
  // An unverified copy joins by number; differing facts are reported, not overwritten.
  const c = Object.assign(D.makePermit('bld-2026-1'), {address: '2 Other St'});
  a.address = '1 Example St';
  const r = D.mergeRecordFacts(a, c, 'y');
  assert.equal(r.merged, true);
  assert.deepEqual(Array.from(r.conflicts), ['address']);
  assert.equal(a.address, '1 Example St');
  assert.equal(D.recordIdentity(c).verified, false);
});

// Inspection-shaped subjects (test only): two attempts and a result.
const at = (h, m) => new Date(2026, 2, 4, h, m);
const attempt = (n, when, extra) => Object.assign({source: 'insp_test', kind: 'attempt', id: 'INSP-1/' + n, at: when,
  actors: {assigned: 'Inspector ' + n}, evidence: {result: 'Scheduled'}}, extra || {});

test('F2: two attempts and a date fact attach without colliding with reviews', () => {
  const D = load();
  const p = D.makePermit('TEST-2026-9002');
  D.attachSubject(p, attempt(2, at(14, 0)));
  D.attachSubject(p, attempt(1, at(9, 0)));
  D.attachSubject(p, {source: 'insp_test', kind: 'result', id: 'R1', parent: 'INSP-1/1', at: at(10, 0), evidence: {result: 'Pass'}});
  D.recordFact(p, {kind: 'expires', value: '2027-03-04', source: 'date_test'});
  assert.deepEqual(Array.from(D.subjectsOf(p, 'attempt'), s => s.id), ['INSP-1/1', 'INSP-1/2']);   // 09:00 before 14:00
  assert.deepEqual(Array.from(D.childSubjects(p, 'result', 'INSP-1/1'), s => s.id), ['R1']);
  assert.equal(D.factsOf(p, 'expires').length, 1);
  // Review selectors are untouched: no review task was invented.
  for (const track of Object.keys(D.REVIEW_TRACKS)) assert.equal(D.tasksFor(p, track).length, 0, track);
  assert.equal(D.subjectId(['INSP', '', '3']), null);   // a missing key is not an id
});

test('F2/F5: duplicates collapse; order, replay and one/two/one changes keep identity', () => {
  const D = load();
  const rows = [attempt(1, at(9, 0)), attempt(2, at(14, 0)), attempt(1, at(9, 0)),
    attempt(1, at(9, 0), {evidence: {result: 'Pass'}})];
  const build = list => { const p = D.makePermit('X'); list.forEach(s => D.attachSubject(p, s)); return p; };
  const forward = D.subjectsOf(build(rows), 'attempt');
  const backward = D.subjectsOf(build(rows.slice().reverse()), 'attempt');
  const replay = D.subjectsOf(build(rows.concat(rows)), 'attempt');
  assert.equal(forward.length, 2);
  assert.deepEqual(JSON.stringify(forward), JSON.stringify(backward));
  assert.deepEqual(JSON.stringify(forward), JSON.stringify(replay));
  // one -> two -> one: the first attempt keeps its id throughout.
  const ids = [[rows[0]], [rows[0], rows[1]], [rows[0]]].map(l => D.subjectsOf(build(l), 'attempt')[0].id);
  assert.deepEqual(ids, ['INSP-1/1', 'INSP-1/1', 'INSP-1/1']);
  // A later copy of the same attempt wins.
  const later = build([attempt(1, at(9, 0)), attempt(1, at(11, 0), {evidence: {result: 'Fail'}})]);
  assert.equal(D.subjectsOf(later, 'attempt')[0].evidence.result, 'Fail');
});

test('F4: facts without a rule are not decisions; unimplemented rules are unsupported', () => {
  const D = load();
  const p = D.makePermit('TEST-2026-9003');
  D.recordFact(p, {kind: 'issued', value: true, at: new Date(2026, 2, 3), source: 'lifecycle_test'});
  for (const rule of ['inspection-required', 'expiring', 'no-review-issuance']) {
    assert.equal(D.eligibility(rule, p).state, 'unsupported', rule);
  }
  // The shipped issuance rule: a stage without current evidence is unknown, with its reason.
  D.STATE.reports = {};
  const r = D.eligibility('issuance', Object.assign(D.makePermit('TEST-2026-9004'), {ready: true}));
  assert.equal(r.state, 'unknown');
  assert.match(r.reasons[0], /not verified/);
  assert.equal(D.eligibility('issuance', D.makePermit('TEST-2026-9005')).state, 'not eligible');
  // Conflicting closure reports are a conflict, not a choice.
  const q = D.makePermit('Y');
  D.recordFact(q, {kind: 'closed', value: true, source: 'a'});
  D.recordFact(q, {kind: 'closed', value: false, source: 'b'});
  assert.equal(D.recordLifecycle(q).state, 'conflict');
});

test('F6: a test-only selector and detail section consume a zero-review record', () => {
  const D = load();
  lifecycleSource(D, [ISSUED]);
  D.REPORT_SOURCES.main.snapshot = D.parseReportXml(mainXml);
  const records = Array.from(D.combineReports().permits.values());
  D.RECORD_SELECTORS.issued_test = list => list.filter(p => D.recordLifecycle(p).state === 'issued');
  D.DETAIL_SECTIONS.push({id: 'lifecycle_test', title: 'Lifecycle (test)', applies: p => D.factsOf(p, 'issued').length > 0,
    html: p => '<p>Issued (reported by ' + D.esc(D.factsOf(p, 'issued')[0].source) + ')</p>'});
  const picked = D.selectRecords('issued_test', records);
  assert.deepEqual(Array.from(picked, p => p.record_id), ['TEST-2026-9001']);
  const html = D.drawerHtml(picked[0], 'plan');
  assert.match(html, /data-section="lifecycle_test"/);
  assert.match(html, /No open review tasks/);
  // Review records are unchanged, with no extra section.
  const review = D.selectRecords('review', records);
  assert.equal(review.some(p => p.record_id === 'TEST-2026-9001'), false);
  assert.doesNotMatch(D.drawerHtml(review[0], 'plan'), /data-section="(?!progress)/);
  // The product registers the no-review issuance (5.95), issued-permit (6.10) and intake (6.50) sections.
  assert.deepEqual(Array.from(load().DETAIL_SECTIONS, s => s.id), ['related', 'progress', 'noreview', 'issued', 'site_approvals', 'intake', 'certificate', 'inspections', 'today_inspections']);
});

test('F3: every source declares its contract; coverage keeps states apart', () => {
  const D = load();
  for (const [id, d] of Object.entries(D.REPORT_SOURCES)) {
    assert.ok(d.contract, id);
    assert.ok(d.contract.grain && d.contract.scope && d.contract.keys.length, id);
    assert.ok('home' in d.contract && typeof d.contract.complete === 'boolean', id);
  }
  const now = new Date(2026, 11, 8, 9, 0), when = new Date(2026, 11, 8, 8, 0);
  const meta = o => Object.assign({ok: true, loading: false, requested: true, at: when, source: 'server', rows: 5, freshness: 'live'}, o);
  assert.equal(D.sourceCoverage('tasks', meta({requested: false, at: null, ok: false}), now).state, 'not requested');
  assert.equal(D.sourceCoverage('tasks', meta({ok: false}), now).state, 'unavailable');
  assert.equal(D.sourceCoverage('tasks', meta({ok: false, stale: true}), now).state, 'stale');
  assert.equal(D.sourceCoverage('tasks', meta({rows: 0}), now).state, 'empty');
  assert.equal(D.sourceCoverage('tasks', meta({partial: true}), now).state, 'partial');
  assert.equal(D.sourceCoverage('tasks', meta({}), now).state, 'current');
  assert.equal(D.sourceCoverage('tasks', meta({freshness: ''}), now).freshness, 'unknown');
  assert.match(D.sourceCoverage('issuance', meta({}), now).scope, /says nothing about other record types or stages/);
});

test('F7: a registered source is fetched only where a view or section declares it', () => {
  const D = load();
  lifecycleSource(D, null);
  for (const section of D.SECTIONS.map(s => s.id)) {
    assert.equal(Array.from(D.reportsInSection(section)).includes('lifecycle_test'), false, section);
  }
});
