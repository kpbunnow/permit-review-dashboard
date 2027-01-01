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
const TASK = {plan: 'Plan Review', zon: 'Zoning Review', land: 'Landmark Review', hld: 'Local Historic Review'};
function reviewRule(e, which, waits) {
  const [cat, sub] = e[which], code = 'PI-' + CODE[which] + '-', person = (e[which + '_rev'] || [])[0];
  if (cat === 'Permit Ready To Issue') return code + 'ISSUANCE';
  // Overdue at the applicant is staff work (D-134).
  if (cat === 'Revisions Needed') return code + (((e.ages || {})[which] || [])[1] === 'red' ? 'FOLLOWUP' : 'APPLICANT');
  if (cat === 'Other') return code + 'STATUS';
  if (cat.startsWith('Approved')) return CODE[which] === 'HIS' ? '' : waits && waits.length ? code + 'OTHER' : waits ? code + 'NEXT' : null;
  assert.ok(/^(In Line|Needs Review)/.test(cat), cat + sub);
  // Unassigned only when the live list has the task and names nobody (R1).
  return person === undefined ? null : !person && e.tasks.includes(TASK[which] + '/') ? code + 'UNASSIGNED' : code + 'REVIEW';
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
function sitePlanProblem(s, isLive, old) {
  const seen = new Set();
  for (const c of cases('site_plan')) {
    const e = c.expect, got = ids(s.found.get(c.record));
    if (e.refused || !e.listed || e.repeats || seen.has(c.record)) continue;
    seen.add(c.record);
    const has = n => got.includes('PI-SPR-' + n);
    if (has('ADVANCE') !== (e.lm === 'ready' && isLive)) return c.id + ': ready is ' + has('ADVANCE') + ', LM is ' + e.lm;
    if (old && got.some(r => !/-(OLD|SOURCE|IDENTITY)$/.test(r))) return c.id + ': ' + got + ' from an old copy';
    if (old) { if (!got.length && (e.lm === 'one' || e.lm === 'check')) return c.id + ': silent'; continue; }
    if (has('SOURCE') !== (e.lm === 'ready' && !isLive)) return c.id + ': not live';
    if (has('CHECK') !== (e.lm === 'check')) return c.id + ': check is ' + has('CHECK') + ', LM is ' + e.lm;
    if (has('AGENCIES') !== (!e.waiting && (e.lm === 'one' || e.lm === 'progress'))) return c.id + ': waiting for agencies, LM is ' + e.lm + ' ' + got;
  }
  return seen.size > 40 ? null : 'only ' + seen.size + ' cases compared';
}
test('PI3: LM Agency Verification is ready, waiting or to check exactly as in the hand-written cases', () => {
  const s = sitePlan();
  assert.equal(sitePlanProblem(s, true), null);
  assert.equal(unsound(s), null);
});
test('PI8: a Site Plan copy that is not live never says ready', () => {
  for (const meta of [{freshness: 'daily'}, {via: 'report'}, {ok: false, stale: true}, {at: new Date(NOW - 86400000)}]) assert.equal(sitePlanProblem(sitePlan(meta), false, !meta.freshness && !meta.via), null, JSON.stringify(meta));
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

// --- R1: whose work it is ---------------------------------------------------
const REV = {scope: 'all', me: '', staff: '', view: '', priority: '', sort: 'urgency', q: '', group: '', kind: ''};
const asRecords = s => Array.from(s.found, ([, findings]) => ({p: findings[0].p, findings}));
test('R1: the owner of a review is the live assignment, never the last person who acted', () => {
  const s = reviews(), D = s.D;
  const owner = (id, code) => { const f = s.found.get(cases('review').find(c => c.id === id).record).find(x => x.ruleId.startsWith('PI-' + code)); return [f.owner, f.staff, D.actionStaffText(f)]; };
  assert.deepEqual(owner('A01', 'BLD'), ['assigned', 'Sam Test', 'Sam Test']);
  assert.deepEqual(owner('A03', 'BLD'), ['unassigned', '', 'Unassigned']);
  assert.deepEqual(owner('S03', 'BLD'), ['unknown', '', 'Not Reported']);     // Pat Example acted last
  assert.deepEqual(owner('A12', 'BLD'), ['approval', 'Pat Example', 'Pat Example']);
  // My Work, Unassigned and My Review Queue read the same answer, for every open review and person.
  const all = asRecords(s), people = ['Pat Example', 'Sam Test'];
  for (const r of all) for (const f of r.findings.filter(x => x.leads && /-(REVIEW|UNASSIGNED)$/.test(x.ruleId))) {
    for (const me of people) assert.equal(D.actionFindingPasses(f, Object.assign({}, REV, {scope: 'mine', me}), {}), D.taskMatchesQueue(f.task, 'mine', me), f.recordId + me);
    assert.equal(D.actionFindingPasses(f, Object.assign({}, REV, {staff: D.UNASSIGNED_STAFF}), {}), D.taskMatchesQueue(f.task, 'unassigned', ''), f.recordId);
  }
  // Credit for an approval is kept under the name, and is no work of theirs.
  const done = all.flatMap(r => r.findings).filter(f => f.owner === 'approval');
  assert.ok(done.length && done.every(f => D.actionFindingPasses(f, Object.assign({}, REV, {staff: f.staff}), {}) && !D.actionFindingPasses(f, Object.assign({}, REV, {scope: 'mine', me: f.staff}), {})));
});
test('R1: without the report of assignments nobody owns a review, none is unassigned, and the review stays', () => {
  const s = page(SPRING, {main: {}, historic: {}, issuance: {}, tasks: {at: null, ok: false, message: 'x'}}, (D, m) => {
    D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml')));
    D.mergeHistoricRows(m, D.parseHistoricXml(fixture('review_cases_historic.xml')));
  }), D = s.D, all = asRecords(s), found = all.flatMap(r => r.findings), open = found.filter(f => /-REVIEW$/.test(f.ruleId));
  assert.ok(open.length > 10 && open.some(f => f.actor === 'Pat Example'));
  assert.ok(!found.some(f => f.owner === 'assigned' || f.owner === 'unassigned' || /-UNASSIGNED$/.test(f.ruleId)));
  for (const pick of [{scope: 'mine', me: 'Pat Example'}, {staff: D.UNASSIGNED_STAFF}]) assert.equal(D.actionRows(all, Object.assign({}, REV, pick)).total, 0);
  assert.ok(D.actionRows(all, Object.assign({}, REV, {staff: D.UNREPORTED_STAFF})).total > 10);
  // It is said, with the way to them, and no empty list says there is no work.
  const c = D.actionCoverage(D.STATE.reports, NOW), mine = Object.assign({}, REV, {scope: 'mine', me: 'Pat Example'});
  assert.equal(c.staffKnown, false);
  assert.match(D.actionNoticeHtml(c, mine, all), /Assignments? .*could not be loaded.*The assignment of [0-9]+ records is not reported/);
  assert.match(D.actionEmptyText({rows: [], total: 0}, mine, c), /assigned to is not known now/);
});
test('R1: an old report of assignments keeps the name and asks to verify it', () => {
  const s = reviews({tasks: {ok: false, stale: true}}), found = Array.from(s.found.values()).flat();
  const f = found.find(x => x.owner === 'stale' && x.staff);
  assert.match(s.D.actionStaffText(f), / \(Needs Verification\)$/);
  assert.ok(!found.some(x => x.owner === 'assigned' && ['plan', 'zon', 'hist'].includes(x.task.track)));
  assert.ok(!found.some(x => /-UNASSIGNED$/.test(x.ruleId)));
});

// --- R2: which record it is, and how old its report ---------------------------
test('R2: while the reports disagree on the record, every list says only that', () => {
  const doubt = s => {
    const list = Array.from(s.permits.values());
    for (const p of list) p.identity_conflicts = [{source: 'main', keptFrom: 'tasks'}];
    for (const p of list) s.D.STATE.tasks.set(p.record_id, Object.fromEntries(Object.keys(s.D.REVIEW_TRACKS).map(t => [t, s.D.reviewTasks(p, t)])));
    return s.D.snapshotFindings(list, s.ctx);
  };
  for (const [name, make] of [['reviews', reviews], ['Site Plan', sitePlan], ['Issued Permits', issued], ['certificates', certificates]]) {
    const s = make(), got = doubt(s);
    assert.equal(got.length > 0 && got.length >= s.found.size, true, name + ': none is dropped');
    for (const r of got) for (const f of r.findings) {
      assert.match(f.ruleId, /-(IDENTITY|CONFLICT)$/, name + ' ' + r.p.record_id);
      assert.equal(f.action, 'Check record identity');
      if (f.owner !== 'none' && f.owner !== 'team') assert.deepEqual([f.owner, f.staff], ['conflict', '']);
      assert.equal(s.D.accelaLinkFor(r.p).url || '', '', 'no link is built from a doubted key');
    }
  }
});
test('R2: what an old report says is not advised, and what another report says stays', () => {
  for (const meta of [{ok: false, stale: true}, {source: 'file'}, {at: new Date(NOW - 864e5)}]) {
    const main = Array.from(reviews({main: meta}).found.values()).flat(), of = t => main.filter(f => f.task.track === t);
    assert.ok(of('plan').length && of('plan').every(f => f.category === 'source'), JSON.stringify(meta));
    assert.ok(of('hist').some(f => f.category === 'staff'), 'Historic has its own report');
    // Old issuance data takes nothing from a review that waits for the City.
    const iss = Array.from(reviews({issuance: meta}).found.values()).flat();
    assert.ok(iss.some(f => f.ruleId === 'PI-BLD-REVIEW') && iss.some(f => f.ruleId === 'PI-BLD-LIMIT'));
  }
  const issuedOnly = issued({issuedInspections: {ok: false, stale: true}}), found = Array.from(issuedOnly.found.values()).flat();
  assert.ok(found.some(f => f.ruleId === 'PI-ISD-EXPIRED') && !found.some(f => /INSP$/.test(f.ruleId)));
});
test('R2: a row without a number makes no record, and one number written two ways is one', () => {
  const s = page(SPRING, REVIEWS, (D, m) => {
    const row = (id, status) => '<Details RECORD_ID="' + id + '" PlanReview_STATUS="' + status + '" />';
    D.mergeMainSnapshot(m, D.parseReportXml('<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><T><Details_Collection>' +
      ['', ' ', 'BLDRES-2099-70001', 'bldres-2099-70001 '].map(id => row(id, 'Assigned for Review')).join('') + '</Details_Collection></T></Report>'));
  });
  assert.deepEqual([...s.permits.keys()], ['BLDRES-2099-70001']);
  assert.ok(!s.D.sameRecord(s.D.makePermit(''), s.D.makePermit('')), 'two blanks are never one record');
});

test('R3: what the lists could not be read from is named, once, and only a whole answer is an all-clear', () => {
  const cover = meta => { const D = reviews(meta).D; for (const id of Object.keys(D.REPORT_SOURCES)) if (!D.STATE.reports[id]) D.STATE.reports[id] = Object.assign({at: new Date(NOW)}, live); return [D, D.actionCoverage(D.STATE.reports, NOW)]; };
  const [, good] = cover(); assert.deepEqual([good.whole, good.doubtful.length], [true, 0]);
  for (const [id, meta] of [['tasks', {at: null, ok: false, message: 'x'}], ['issuance', {ok: false, stale: true}], ['tasks', {at: null, loading: true, ok: false}]]) {
    const [D, c] = cover({[id]: meta}), html = D.actionNoticeHtml(c);
    assert.equal(c.whole, false);
    assert.equal(html.split(D.REPORT_SOURCES[id].label).length, 2, id + ' is named once: ' + html);
    assert.equal(c.loading, !!meta.loading);
    // No count is drawn as zero while it is not known.
    if (meta.loading) assert.match(D.actionCountsHtml({groups: {}}, REV, null, c), /Loading/);
  }
});

test('R3: a downloaded, daily or empty report is no ground for "nothing"', () => {
  const all = extra => { const D = reviews().D; for (const id of Object.keys(D.REPORT_SOURCES)) if (!D.STATE.reports[id]) D.STATE.reports[id] = Object.assign({at: new Date(NOW), rows: 5}, live); for (const id of Object.keys(extra)) Object.assign(D.STATE.reports[id], extra[id]); return D.actionCoverage(D.STATE.reports, NOW); };
  assert.equal(all({}).whole, true);
  for (const extra of [{main: {source: 'file'}}, {main: {rows: 0}}, {landuse: {freshness: 'daily copy'}}, {issuance: {freshness: 'daily copy'}}, {certificates: {freshness: 'daily copy'}}, {tasks: {source: 'file'}}]) {
    const c = all(extra);
    assert.equal(c.whole, false, JSON.stringify(extra)); assert.equal(c.doubtful.length, 1, JSON.stringify(c.doubtful));
  }
  assert.equal(all({siteApprovals: {rows: 0}}).whole, true, 'no building plan at any location is an answer');
});
test('R3, R6: work that waits and is late is counted under Waiting, and in the briefing', () => {
  const s = reviews(), D = s.D, all = asRecords(s), got = D.actionRows(all, REV), counts = D.briefCounts(got, {kinds: {}, total: 0});
  const n = counts.find(c => c.item.id === 'waitlate').n;
  assert.ok(n > 0);
  assert.equal(D.actionRows(all, Object.assign({}, REV, {group: 'waiting', kind: 'deadline'})).rows.length, n);
  for (const group of Object.keys(got.inGroup)) for (const kind of Object.keys(got.inGroup[group])) assert.equal(D.actionRows(all, Object.assign({}, REV, {group, kind})).rows.length, got.inGroup[group][kind], group + ' ' + kind);
  const late = all.filter(r => r.findings.some(f => f.category === 'deadline') && r.findings[0].category !== 'source').length;
  assert.equal(counts.find(c => c.item.id === 'late').n + n, late, 'every late record is in one of the two');
});
test('R1: credit for an approval puts nothing into My Review Queue', () => {
  const D = load(), t = {track: 'iss', id: 'x', cat: 'Issuance', sub: '', rev: 'Sam Test', assignment: 'approval', none: false};
  assert.equal(D.taskMatchesQueue(t, 'online-mine', 'Sam Test'), false);
  assert.equal(D.taskMatchesQueue(Object.assign({}, t, {assignment: 'owner'}), 'online-mine', 'Sam Test'), true);
});

// --- R10: who is in neither, and mistakes that must be noticed -------------------
// Read from the answers themselves, not from what a list or the engine kept:
// two that leave out the same permit would agree with each other.
const NOT_LISTED = {T03: 'Historic review approved', T18: 'Historic review approved', T20: 'Historic review approved', T21: 'its report has no review of it', T32: 'Historic review approved'};
test('R10: every permit the reports name is in the Action Center, or is left out for a known reason', () => {
  const s = reviews(), named = new Set();
  for (const n of ['main', 'tasks', 'historic']) for (const m of fixture('review_cases_' + n + '.xml').matchAll(/(?:RECORD_ID|RecordID|cell0)="([A-Z]+-[0-9-]+)"/g)) named.add(m[1]);
  assert.ok(named.size > 80);
  const by = new Map(cases('review').map(c => [c.record, c.id])), out = [...named].filter(id => !s.found.has(id));
  const unknown = out.filter(id => s.permits.has(id) && !NOT_LISTED[by.get(id)]);
  assert.deepEqual(unknown, []);
  // Named by the task list alone: a permit no report of reviews has, and no zoning letter with a Zoning Review (Z03 has none).
  for (const id of out.filter(x => !s.permits.has(x))) assert.ok((!/^ZONZL/.test(id) || by.get(id) === 'Z03') && !fixture('review_cases_main.xml').includes('"' + id + '"') && !fixture('review_cases_historic.xml').includes('"' + id + '"'), id);
});
test('R10: a zoning-only permit at issuance is in Zoning, and is not called ready to issue', () => {
  const row = (id, a) => '<Details RECORD_ID="' + id + '" ACTIVE_WORKFLOW="Permit Issuance" ZoningReview_STATUS="Approved" ' + a + '/>';
  const s = page(SPRING, REVIEWS, (D, m) => D.mergeMainSnapshot(m, D.parseReportXml('<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><T><Details_Collection>' + row('BLDRES-2099-70002', '') + '</Details_Collection></T></Report>')));
  const got = s.found.get('BLDRES-2099-70002');
  assert.ok(got && got.length);
  assert.deepEqual([...new Set(got.map(f => f.destination))], ['zon']);
  assert.ok(!got.some(f => f.category === 'ready'));
});
test('D-131: a zoning-only permit at issuance is judged as Online Permits judges it', () => {
  const of = (id, plan, more) => '<Details RECORD_ID="' + id + '" ACTIVE_WORKFLOW="Permit Issuance" ZoningReview_STATUS="Approved" ' + (plan ? 'PlanReview_STATUS="' + plan + '" ' : '') + (more || '') + '/>';
  const answer = fixture('issuance_cases_answer.xml'), rows = [...answer.matchAll(/<Details [^>]*>/g)].map(m => m[0]);
  const pick = id => rows.find(r => r.includes('RecordID="' + id + '"'));
  const seen = {}, wanted = {'Ready To Issue': 'PI-ISS-READY', 'Balance Due': 'PI-ISS-PAYMENT', 'Needs Professional': 'PI-ISS-PROFESSIONAL', 'Waiting On Building Permit': 'PI-ISS-BUILDING', 'Needs Verification': 'PI-ISS-VERIFY'};
  for (const c of JSON.parse(fixture('issuance_cases.json')).cases) {
    if (!wanted[c.expect.decision] || seen[c.expect.decision] || !pick(c.record) || !/^BLD/.test(c.record) || c.expect.rows !== 1 || rows.filter(r => r.includes('RecordID="' + c.record + '"')).length > 1) continue;
    const s = page(SPRING, REVIEWS, (D, m) => { D.mergeMainSnapshot(m, D.parseReportXml('<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><T><Details_Collection>' + of(c.record) + '</Details_Collection></T></Report>'));
      D.mergeIssuanceRows(m, D.parseIssuanceXml(answer.slice(0, answer.indexOf('<Details ')) + pick(c.record) + answer.slice(answer.lastIndexOf('/>') + 2))); });
    const got = (s.found.get(c.record) || []).filter(f => f.destination === 'zon');
    if (!s.permits.get(c.record) || !s.permits.get(c.record).ready) continue;
    seen[c.expect.decision] = got.filter(f => f.leads).map(f => f.ruleId);
    assert.ok(seen[c.expect.decision].includes(wanted[c.expect.decision]), c.id + ' ' + c.expect.decision + ': ' + ids(got));
    assert.equal(unsound(s), null);
  }
  assert.ok(seen['Ready To Issue'] && Object.keys(seen).length >= 3, JSON.stringify(seen));
});
test('D-132: a certificate is the work of the clerical staff', () => {
  const D = load(), o = D.taskOwner({track: 'cof', rev: '', actionBy: 'Sam Test'});
  assert.deepEqual(plain(o), {state: 'team', name: 'Clerical Staff', actor: 'Sam Test'});
  const f = {owner: o.state, staff: o.name};
  assert.equal(D.findingIsOf(f, 'Clerical Staff'), true); assert.equal(D.findingIsOf(f, 'Sam Test'), false);
  assert.equal(D.actionStaffText(f), 'Clerical Staff');
  assert.equal(D.taskOwner({track: 'isd'}).state, 'none');
  assert.ok(D.isTeamName('Clerical Staff') && !D.isTeamName('Sam Test') && !D.isTeamName(''));
  // One that left the list still shows for the group.
  const view = D.reviewTypeDef('co'), part = {view, staffBefore: [], changes: [{kind: 'gone', text: 'x'}]};
  const listed = x => D.actionChangeRows({rows: [{id: 'BLDNRC-2099-00001', parts: [part], changes: part.changes, view}]}, Object.assign({}, REV, x), []).rows.length;
  assert.deepEqual([listed({scope: 'mine', me: 'Clerical Staff'}), listed({staff: 'Clerical Staff'}), listed({staff: 'Sam Test'})], [1, 1, 0]);
});
test('D-134: an overdue applicant is staff work, and the calendar alone is no change', () => {
  const s = reviews(), all = Array.from(s.found.values()).flat(), late = all.filter(f => /-FOLLOWUP$/.test(f.ruleId));
  assert.ok(late.length > 0);
  for (const f of late) {
    assert.deepEqual([f.group, f.priority, f.action], ['attention', 1, 'Follow up with the applicant']);
    assert.ok(s.found.get(f.recordId).some(o => /-LIMIT$/.test(o.ruleId) && o.priority === 1));
    assert.ok(!s.found.get(f.recordId).some(o => o.ruleId === f.rule.comparedAs && o.task.id === f.task.id));
  }
  assert.ok(all.some(f => /-APPLICANT$/.test(f.ruleId) && f.group === 'waiting'), 'in time, it still waits');
  const f = late[0], view = s.D.reviewTypeDef(f.destination), before = Object.assign({}, f, {rule: s.D.INTEL_RULES.find(r => r.id === f.rule.comparedAs), ruleId: f.rule.comparedAs, priority: 3, category: 'applicant'});
  assert.equal(s.D.visitState(f.p, view, [f]), s.D.visitState(f.p, view, [before]));
  // Beside a review the City can do now, the late request does not make it a record that waits.
  const work = Object.assign({}, f, {ruleId: 'PI-HIS-REVIEW', rule: s.D.INTEL_RULES.find(r => r.id === 'PI-HIS-REVIEW'), priority: 2, days: 1, task: Object.assign({}, f.task, {id: 'other', cat: 'Needs Review', sub: ''})});
  const both = s.D.visitState(f.p, view, [f, work]), renewed = s.D.visitState(f.p, view, [work, before]);
  assert.equal(both.split('~')[0].split(',')[0], 'HIS-REVIEW');
  assert.equal(both, renewed);
  assert.deepEqual(plain(s.D.visitDiff(both, s.D.visitState(f.p, view, [work]), [work], view).filter(c => c.kind === 'again')), []);
});
test('R10: each of these mistakes shows', () => {
  const owned = s => Array.from(s.found.values()).flat().filter(f => f.owner === 'assigned');
  const right = inject => {
    const s = reviews({}, inject), noTasks = page(SPRING, {main: {}, historic: {}, issuance: {}, tasks: {at: null, ok: false}}, (D, m) => D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml'))), inject);
    const doubted = page(SPRING, REVIEWS, (D, m) => { D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml'))); for (const p of m.values()) p.identity_conflicts = [{source: 'main', keptFrom: 'tasks'}]; }, inject);
    const old = reviews({main: {ok: false, stale: true}}, inject);
    const acted = s.found.get(cases('review').find(c => c.id === 'S03').record);
    return owned(s).length > 5 && !acted.some(f => f.owner === 'assigned') && !owned(noTasks).length && Array.from(doubted.found.values()).flat().every(f => /IDENTITY$/.test(f.ruleId)) &&
      Array.from(old.found.values()).flat().filter(f => f.task.track === 'plan').every(f => f.category === 'source') &&
      !Array.from(s.found.values()).flat().some(f => f.owner === 'approval' && s.D.actionFindingPasses(f, Object.assign({}, REV, {scope: 'mine', me: f.staff}), {}));
  };
  assert.equal(right(), true);
  for (const [name, code] of Object.entries({
    'the last person who acted taken as the owner': 'var _to = taskOwner; taskOwner = function(t){ var o = _to(t); return o.state === "unknown" && o.actor ? {state: "assigned", name: o.actor, actor: ""} : o; };',
    'a doubted record advised on': 'identityConflict = function(){ return null; };',
    'old data taken as current': 'intelSourceState = function(){ return "current"; };',
    'an approval counted as open work': 'findingIsOf = function(f, me){ return f.staff === me; };'
  })) assert.equal(right(code), false, name);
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

// --- What the shared last check may hold (V794-03, 7.95) ---------------------
// tests/fixtures/last_check_states.json: every state the page makes of all the
// decision cases, and what no copy may hold. The page's own form and the
// server's (tests/test_last_check.py) must both take the first and refuse the
// second. UPDATE_GOLDEN=1 writes the first anew; review the difference.
test('V794-03: every state the page makes has the form the shared file takes, and nothing else has', () => {
  const file = path.join(__dirname, '../fixtures/last_check_states.json'), kept = JSON.parse(fs.readFileSync(file, 'utf8')), lists = {}, states = new Set(), records = new Set();
  const D = load(), more = page(SPRING, {main: {}, tasks: {}, historic: {}, issuance: {}, intake: {}}, (D, m) => {
    D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml')));
    D.mergeIssuanceRows(m, D.parseIssuanceXml(fixture('issuance_cases_answer.xml')));
    D.mergeTaskRows(m, D.parseTasksXml(fixture('review_cases_tasks.xml')));
  }), intake = page(SPRING, {main: {}, issuance: {}, intake: {}}, (D, m) => D.mergeIntakeRows(m, D.parseIntakeXml(fixture('intake_cases_answer.xml'))));
  const site = page(SPRING, {landuse: {}, siteApprovals: {}}, (D, m) => D.mergeLandUseRows(m, D.parseLandUseXml(fixture('site_plan_cases_answer.xml'))));
  for (const s of [reviews(), site, certificates(), more, intake]) {
    const now = s.D.visitNow([...s.permits.values()].map(p => ({p, findings: s.found.get(p.record_id) || []})), s.ctx);
    for (const id of Object.keys(now)) if (now[id].n) {
      const {at, via, rules, by, n} = now[id];
      if (Object.keys(n).length) lists[id] = {view: id, at: at.replace(/[^,]+/g, '2099-01-05T15:00:00.000Z'), via, rules, by, seen: '2099-01-05T15:00:00.000Z', n: {}};
      for (const r of Object.keys(n)) { states.add(n[r]); records.add(r.replace(/\d+$/, x => '1'.padStart(x.length, '0'))); }
    }
  }
  // Every rule there is and every word of the page's own, also those no case has.
  for (const r of D.INTEL_RULES) states.add([D.visitRuleId({rule: r, ruleId: r.id}), '', '-', '', ''].join('~'));
  for (const w of D.CATEGORY_ORDER) states.add(['BLD-REVIEW', '^' + D.visitWordCode(w) + '/' + D.visitWordCode(w), D.staffCode('Bob ' + w), '12', 'd'].join('~'));
  const made = {lists: Object.keys(lists).sort().map(k => lists[k]), records: [...records].sort(), states: [...states].sort()};
  assert.ok(made.lists.some(l => l.view === 'lu') && made.lists.length >= 10 && made.states.length > 100, made.lists.length + ' lists, ' + made.states.length + ' states');
  for (const r of made.records.concat(kept.recordsToo)) assert.ok(D.visitSharable(r, 'BLD-REVIEW~~-~~'), r);
  for (const s of made.states.concat(kept.statesToo)) assert.ok(D.visitSharable('BLDNRC-2099-00001', s), s);
  for (const s of kept.refusedStates) assert.ok(!D.visitSharable('BLDNRC-2099-00001', s), s);
  for (const r of kept.refusedRecords) assert.ok(!D.visitSharable(r, 'BLD-REVIEW~~-~~'), r);
  if (process.env.UPDATE_GOLDEN) fs.writeFileSync(file, JSON.stringify(Object.assign({}, kept, made), null, 1) + '\n');
  else assert.deepEqual({lists: kept.lists, records: kept.records, states: kept.states}, made, 'run with UPDATE_GOLDEN=1 and review the difference');
});

// An older page never clears what a newer one keeps, and tells them apart by
// VISIT_ORDER: raise it with any change of the rules of a list, or this fails.
test('V794-06: VISIT_ORDER goes up with every change of how a list is read', () => {
  const file = path.join(__dirname, '../fixtures/visit_rules.json'), kept = JSON.parse(fs.readFileSync(file, 'utf8')), D = load(), rules = {};
  for (const v of D.REVIEW_TYPES) if (v.track && D.REVIEW_TRACKS[v.track]) { try { rules[v.id] = D.visitRulesOf(v, D.visitSources(v)); } catch (e) { continue; } }
  if (process.env.UPDATE_GOLDEN) {
    assert.ok(JSON.stringify(kept.rules) === JSON.stringify(rules) || D.VISIT_ORDER > kept.order, 'raise VISIT_ORDER first: a list is read another way');
    fs.writeFileSync(file, JSON.stringify({order: D.VISIT_ORDER, rules}, null, 1) + '\n');
  } else assert.deepEqual({order: D.VISIT_ORDER, rules}, kept, 'raise VISIT_ORDER in 85-action-changes.js, then run with UPDATE_GOLDEN=1');
});

// One permit, every surface (maintenance cycle, January 2027): for every record
// of the decision cases the list's row, the copied row and the Action Center
// name the same person, date's age and list. `disagree` returns the first
// record on which they do not.
function rowOf(D, p) {
  const attrs = {};
  for (const m of D.recordDataAttrs(p, D.recordFilterState(p), D.recordAgeState(p), null).matchAll(/ ([a-z0-9-]+)="([^"]*)"/g)) attrs[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return {getAttribute: n => n in attrs ? attrs[n] : null, hasAttribute: n => n in attrs};
}
function disagree(s, seen) {
  const D = s.D;
  for (const [id, list] of s.found) for (const f of list) {
    const p = s.permits.get(id), view = D.REVIEW_TYPES.find(v => v.id === f.destination), picked = p && D.selectedTask(p, view.track);
    if (!D.permitInReviewType(p, view.id) && !(f.task.none && view.listsWithoutTask && view.listsWithoutTask(p, view.withoutTaskQueue))) return id + ': ' + f.ruleId + ' opens ' + view.id + ', which does not list it';
    if (!picked || !f.task || f.task.id !== picked.id || f.task.track !== picked.track) continue;
    const row = rowOf(D, p), copied = D.listCopyRow(row, view.id), clock = D.rowClock(row, view.id);
    seen.push(id + view.id);
    if (copied[0] !== id) return id + ': copied as ' + copied[0];
    if (copied[5] !== clock.date || (copied[6] === '' ? null : copied[6]) !== (clock.days === undefined ? null : clock.days)) return id + ': the copied date is not the row\'s';
    if (f.days !== null && clock.days !== null && f.days !== clock.days) return id + ' ' + view.id + ': ' + f.days + ' days in the Action Center, ' + clock.days + ' on the row';
    if (f.staff && (D.REVIEW_TRACKS[view.track] || {}).team !== f.staff && copied[3] !== f.staff) return id + ' ' + view.id + ': ' + f.staff + ' in the Action Center, ' + copied[3] + ' on the row';
  }
  return null;
}
test('M2: the row, the copied row and the Action Center agree on the list, person and age of every case', () => {
  const made = {reviews: reviews(), sitePlan: sitePlan(), issued: issued(), certificates: certificates()};
  for (const [name, s] of Object.entries(made)) {
    const seen = [];
    assert.equal(disagree(s, seen), null, name);
    assert.ok(new Set(seen).size > 10, name + ': ' + new Set(seen).size + ' compared');
  }
  // A wrong person or age on one surface shows.
  const s = reviews(), one = Array.from(s.found.values()).flat().find(f => f.staff && f.days !== null && f.task.id === s.D.selectedTask(f.p, s.D.REVIEW_TYPES.find(v => v.id === f.destination).track).id);
  const {staff, days} = one;
  one.staff = 'Sam Wrong'; assert.match(disagree(s, []), /Sam Wrong in the Action Center/);
  one.staff = staff; one.days = days + 1; assert.match(disagree(s, []), /days in the Action Center/);
});
