"use strict";
// The Permit Intelligence Engine on the lists other than Online Permits (PI3,
// PI8; docs/plans/PERMIT_INTELLIGENCE_ENGINE.md): the reviews, Site Plan,
// Issued Permits and Certificate Of Occupancy. The expected answers are the
// hand-written decision cases; the recommendation may word them, never differ.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const fixture = n => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');
const cases = n => JSON.parse(fixture(n + '_cases.json')).cases;
const NOW = new Date(), SPRING = new Date(2099, 2, 18, 9, 0, 0), WINTER = new Date(2026, 11, 20);
const live = {ok: true, loading: false, requested: true, source: 'server', freshness: 'live', via: 'database'};
const plain = v => JSON.parse(JSON.stringify(v));

// The snapshot renderAll holds, for the sources and changes of one test.
function page(today, reports, merge, inject) {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}}, inject);
  D.STATE.today = new Date(today);
  D.STATE.reports = {};
  D.STATE.onlineBlocked = false;
  for (const id of Object.keys(reports)) D.STATE.reports[id] = Object.assign({at: new Date(NOW)}, live, reports[id]);
  const permits = new Map();
  merge(D, permits);
  const records = Array.from(permits.values()), tasks = new Map(), selections = new Map();
  D.STATE.byId = permits;
  D.STATE.permits = records;
  for (const p of records) {
    const tracks = {};
    for (const t of Object.keys(D.REVIEW_TRACKS)) tracks[t] = D.reviewTasks(p, t);
    tasks.set(p.record_id, tracks);
  }
  D.STATE.tasks = tasks;
  D.STATE.taskCacheDay = D.STATE.today.getTime();
  for (const v of D.REVIEW_TYPES) if (v.selector) selections.set(v.selector, new Set(D.selectRecords(v.selector, records, D.STATE.today)));
  D.STATE.viewSelections = selections;
  D.STATE.viewSelectionUniverse = new Set(records);
  D.STATE.viewMembership = D.viewMembershipIndex(selections);
  const ctx = D.intelContext(new Date(NOW), D.STATE.reports), found = D.snapshotFindings(records, ctx);
  return {D, ctx, permits, found: new Map(found.map(r => [r.p.record_id, r.findings]))};
}
const ids = list => (list || []).map(f => f.ruleId);
// What every finding must have, whatever its rule.
function unsound(s) {
  for (const [id, list] of s.found) for (const f of list) {
    if (f.recordId !== id) return id + ': a finding of ' + f.recordId;
    const facts = s.D.findingEvidence(f, s.ctx);
    if (!f.action || !f.explanation || !facts.length) return id + ': ' + f.ruleId + ' has no action, reason or evidence';
    if (facts.some(x => x.recordKey !== f.recordKey)) return id + ': evidence of another record';
    if (f.category === 'ready' && facts.some(x => x.state !== 'known')) return id + ': ready on unknown evidence';
  }
  return null;
}

// --- Reviews ----------------------------------------------------------------
const REVIEWS = {main: {}, tasks: {}, historic: {}, issuance: {}};
function reviews(meta, inject) {
  return page(SPRING, Object.assign({}, REVIEWS, meta), (D, m) => {
    D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml')));
    D.mergeHistoricRows(m, D.parseHistoricXml(fixture('review_cases_historic.xml')));
    D.mergeTaskRows(m, D.parseTasksXml(fixture('review_cases_tasks.xml')));
  }, inject);
}
const CODE = {plan: 'BLD', zon: 'ZON', land: 'HIS', hld: 'HIS'};
// The rule of a hand-written category and person, in words of its own.
function reviewRule(e, which, waits) {
  const [cat, sub] = e[which], code = 'PI-' + CODE[which] + '-', person = (e[which + '_rev'] || [])[0];
  if (cat === 'Permit Ready To Issue') return code + 'ISSUANCE';
  if (cat === 'Revisions Needed') return code + 'APPLICANT';
  if (cat === 'Other') return code + 'STATUS';
  if (cat.startsWith('Approved')) return CODE[which] === 'HIS' ? '' : waits && waits.length ? code + 'OTHER' : waits ? code + 'NEXT' : null;
  assert.ok(/^(In Line|Needs Review)/.test(cat), cat + sub);
  return person === undefined ? null : person ? code + 'REVIEW' : code + 'UNASSIGNED';
}
function reviewProblem(s) {
  for (const c of cases('review')) {
    const e = c.expect, got = s.found.get(c.record) || [];
    if (!e.views.length) { if (got.length) return c.id + ': listed'; continue; }
    if (got.some(f => e.views.indexOf(f.destination) < 0)) return c.id + ': opens a list that does not have it';
    for (const which of ['plan', 'zon', 'land', 'hld']) {
      const inView = which === 'plan' ? e.views.includes('plan') : which === 'zon' ? e.views.includes('zon') || e.views.includes('sign') : e.views.includes('hist');
      if (!e[which] || !inView) continue;
      const want = reviewRule(e, which, (e.waits || {})[which]);
      if (want && !got.some(f => f.leads && f.ruleId === want)) return c.id + ' ' + which + ': ' + ids(got) + ', expected ' + want;
      const level = ((e.ages || {})[which] || [])[1], limit = 'PI-' + CODE[which] + '-LIMIT';
      if ((level === 'yellow' || level === 'red') && !ids(got).includes(limit)) return c.id + ' ' + which + ': no limit finding';
    }
    const levels = Object.values(e.ages || {}).map(a => a[1]);
    if (levels.length && levels.length === ['plan', 'zon', 'land', 'hld'].filter(w => e[w]).length && !levels.some(l => l === 'yellow' || l === 'red') && got.some(f => /LIMIT$/.test(f.ruleId)))
      return c.id + ': a limit finding within the limit';
  }
  return null;
}
test('PI3: every review gets the recommendation of its hand-written category, person and limit', () => {
  const s = reviews();
  assert.equal(reviewProblem(s), null);
  assert.equal(unsound(s), null);
  assert.ok(!Array.from(s.found.values()).flat().some(f => f.category === 'ready'), 'a review list never says ready');
  assert.equal(Array.from(s.found.values()).flat().filter(f => f.ruleId === 'PI-ZON-ISSUANCE' && f.destination === 'zon').length > 0, true);
});
test('PI3: "not at Permit Issuance" is said only while current issuance data says so', () => {
  const now = Array.from(reviews().found.values()).flat();
  assert.ok(now.some(f => /-NEXT$/.test(f.ruleId)));
  for (const meta of [{at: null, ok: false}, {ok: false, stale: true}, {source: 'file'}, {at: new Date(NOW - 3 * 86400000)}]) {
    const s = reviews({issuance: meta}), all = Array.from(s.found.values()).flat();
    assert.ok(!all.some(f => /-NEXT$/.test(f.ruleId)), JSON.stringify(meta));
    assert.ok(all.some(f => /-WAIT$/.test(f.ruleId) && f.category === 'source'));
  }
});

// --- Site Plan --------------------------------------------------------------
function sitePlan(meta, inject) {
  return page(SPRING, {landuse: meta || {}}, (D, m) => D.mergeLandUseRows(m, D.parseLandUseXml(fixture('site_plan_cases_answer.xml'))), inject);
}
function sitePlanProblem(s, isLive) {
  const seen = new Set();
  for (const c of cases('site_plan')) {
    const e = c.expect, got = ids(s.found.get(c.record));
    if (e.refused || !e.listed || e.repeats || seen.has(c.record)) continue;
    seen.add(c.record);
    const has = n => got.includes('PI-SPR-' + n);
    if (has('ADVANCE') !== (e.lm === 'ready' && isLive)) return c.id + ': ready is ' + has('ADVANCE') + ', LM is ' + e.lm;
    if (has('SOURCE') !== (e.lm === 'ready' && !isLive)) return c.id + ': not live';
    if (has('CHECK') !== (e.lm === 'check')) return c.id + ': check is ' + has('CHECK') + ', LM is ' + e.lm;
    if (has('AGENCIES') !== (e.lm === 'one' || e.lm === 'progress')) return c.id + ': waiting for agencies, LM is ' + e.lm;
  }
  return seen.size > 40 ? null : 'only ' + seen.size + ' cases compared';
}
test('PI3: LM Agency Verification is ready, waiting or to check exactly as in the hand-written cases', () => {
  const s = sitePlan();
  assert.equal(sitePlanProblem(s, true), null);
  assert.equal(unsound(s), null);
});
test('PI8: a Site Plan copy that is not live never says ready', () => {
  for (const meta of [{freshness: 'daily'}, {via: 'report'}, {ok: false, stale: true}, {at: new Date(NOW - 86400000)}]) assert.equal(sitePlanProblem(sitePlan(meta), false), null, JSON.stringify(meta));
});
test('PI3, PI7: a building plan approved at the location is a thing to compare, never a completed requirement', () => {
  const row = {RecordId: 'LNDSPR-2099-00001'};
  const s = page(SPRING, {landuse: {}, siteApprovals: {}}, (D, m) => {
    D.mergeLandUseRows(m, D.parseLandUseXml(fixture('site_plan_cases_answer.xml')));
    const p = Array.from(m.values()).find(x => D.landUseReadiness(x).parentId && !D.landUseReadiness(x).ready);
    row.id = p.record_id;
    p.site_approvals = {state: 'found', approved: [{id: 'BLDNRC-2099-00001'}]};
  });
  const D = s.D, p = s.permits.get(row.id), got = s.found.get(row.id).filter(f => f.ruleId === 'PI-SPR-LOCATION');
  assert.equal(D.siteApprovedPermits(p).length, got.length);
  for (const f of got) { assert.equal(f.basis, 'inferred'); assert.equal(f.leads, false); assert.equal(f.category, 'verify'); }
  assert.ok(!s.found.get(row.id).some(f => f.category === 'ready'));
});

// --- Issued Permits ---------------------------------------------------------
const QUEUES = {needinsp: 'NEEDINSP', nextinsp: 'NEXTINSP', failinsp: 'FAILINSP', expiring: 'EXPIRING', renewal: 'RENEWAL', expired: 'EXPIRED'};
function issued(meta, inject) {
  return page(SPRING, Object.assign({issued: {}, issuedInspections: {}}, meta), (D, m) => {
    D.mergeIssuedRows(m, D.parseIssuedXml(fixture('issued_cases_answer.xml')));
    if (!meta) D.mergeIssuedInspectionRows(m, D.parseIssuedInspectionsXml(fixture('issued_inspections_cases_answer.xml')));
  }, inject);
}
function issuedProblem(s) {
  for (const c of cases('issued')) {
    const e = c.expect, got = ids(s.found.get(c.record));
    if (!e.listed) continue;
    for (const v of Object.keys(QUEUES)) {
      // A permit with an inspection still to come waits for it.
      const want = e.views.includes(v) && !(/^(need|next)insp$/.test(v) && (e.upcoming || e.undated));
      if (got.includes('PI-ISD-' + QUEUES[v]) !== want) return c.id + ': ' + v + ' ' + !want + ' [' + got + '] ' + JSON.stringify(e.upcoming);
    }
  }
  return null;
}
test('PI3: an issued permit is recommended exactly in its hand-written queues', () => {
  const s = issued();
  assert.equal(issuedProblem(s), null);
  assert.equal(unsound(s), null);
});
test('PI8: scheduled inspections without a known date are no reason to follow up', () => {
  // An older server that does not count the undated ones: the list keeps it under Inspection Scheduled.
  const s = page(SPRING, {issued: {}, issuedInspections: {}}, (D, m) => {
    D.mergeIssuedRows(m, D.parseIssuedXml(fixture('issued_cases_answer.xml')));
    D.mergeIssuedInspectionRows(m, D.parseIssuedInspectionsXml(fixture('issued_inspections_cases_answer.xml').replace(/ InspectionsUndated="[^"]*"/g, '')));
  });
  assert.ok(!ids(s.found.get('BLDRES-2099-00126')).includes('PI-ISD-NEEDINSP'));
});
test('PI8: without the inspection summary no permit is said to need an inspection', () => {
  const s = issued({issuedInspections: {at: null, ok: false}});
  assert.ok(!Array.from(s.found.values()).flat().some(f => /INSP$/.test(f.ruleId)));
});

// --- Certificate Of Occupancy -----------------------------------------------
function certificates(meta, inject) {
  return page(WINTER, {certificates: meta || {}}, (D, m) => D.mergeCertificateRows(m, D.parseCertificatesXml(fixture('co_cases_answer.xml'))), inject);
}
function certificateProblem(s) {
  for (const c of cases('co')) {
    const e = c.expect, got = s.found.get(c.record) || [], first = (got[0] || {}).ruleId;
    if (!e.listed) { if (got.length) return c.id + ': listed'; continue; }
    if (got.some(f => f.category === 'ready') !== (e.group === 'ready')) return c.id + ': ready, group ' + e.group;
    if (e.group === 'cleanup' && first !== 'PI-CO-CLEANUP') return c.id + ': ' + first;
    if (e.group === 'waiting' && !/^PI-CO-(VERIFY|FEE|WAITING)$/.test(first)) return c.id + ': ' + first;
    // A check by hand stays in sight beside the ready permit.
    if (e.group === 'ready') for (const flag of e.flags) if (!got[0].explanation.includes(flag)) return c.id + ': ' + flag + ' is not said';
    if (e.group === 'waiting') for (const open of e.open) if (!got.some(f => f.explanation.includes(open))) return c.id + ': ' + open + ' is not said';
  }
  return null;
}
test('PI3: a certificate is ready, waiting or to clean up exactly as in the hand-written cases', () => {
  const s = certificates();
  assert.equal(certificateProblem(s), null);
  assert.equal(unsound(s), null);
  assert.ok(Array.from(s.found.values()).flat().some(f => f.category === 'ready' && /No Fire Inspection task/.test(f.explanation)));
});
test('PI8: old or failed certificate data recommends nothing but a refresh', () => {
  for (const meta of [{ok: false, stale: true}, {at: new Date(NOW - 3 * 86400000)}, {source: 'file'}]) {
    const all = Array.from(certificates(meta).found.values()).flat();
    assert.ok(all.length > 50);
    assert.ok(all.every(f => f.ruleId === 'PI-CO-SOURCE'), JSON.stringify(meta));
  }
});

test('PI4: a review past its limit comes before what is ready, and every record keeps one row', () => {
  const s = reviews(), D = s.D, all = Array.from(s.found, ([, findings]) => ({p: findings[0].p, findings}));
  const rows = D.actionRows(all, {scope: 'all', me: '', staff: '', view: '', priority: '', sort: 'urgency', q: '', group: '', kind: ''}).rows;
  const late = rows.map(r => [r.main].concat(r.others).some(f => /LIMIT$/.test(f.ruleId) && f.priority === 1));
  assert.ok(late.includes(true) && late.includes(false));
  assert.equal(late.lastIndexOf(true), late.filter(Boolean).length - 1);
  assert.equal(new Set(rows.map(r => r.p.record_id)).size, rows.length);
});

// PI8: each deliberate mistake must fail the comparison with the cases.
const MISTAKES = [
  ['an agency not complete counted as complete', sitePlan, s => sitePlanProblem(s, true),
    'var _l = landReadinessFor; landReadinessFor = function(p){ var r = _l(p); return r.remainingId ? Object.assign({}, r, {ready: true}) : r; };'],
  ['Check LM Workflow ignored', sitePlan, s => sitePlanProblem(s, true),
    'var _l = landReadinessFor; landReadinessFor = function(p){ return Object.assign({}, _l(p), {check: false}); };'],
  ['the missing Fire task not said', certificates, certificateProblem,
    'certificateGroup = function(x, g){ x.p.cof_item.manualChecks = []; return x.p.cof_item.verdict.group === g; };'],
  ['a waiting certificate called ready', certificates, certificateProblem, 'certificateGroup = function(){ return true; };'],
  ['another open review ignored', reviews, reviewProblem, 'blockingReviews = function(){ return []; };'],
  ['an unassigned review not seen', reviews, reviewProblem, 'reviewOwner = function(){ return "applicant"; };'],
  ['a scheduled inspection ignored', issued, issuedProblem, 'issuedSchedule = function(){ return {booked: false}; };']
];
test('PI8: each deliberate mistake on these lists is caught by the cases', () => {
  for (const [name, make, problem, inject] of MISTAKES) assert.notEqual(problem(make(undefined, inject)), null, name);
});
