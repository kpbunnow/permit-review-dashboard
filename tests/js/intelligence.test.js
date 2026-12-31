"use strict";
// The Permit Intelligence Engine and the Action Center's lists (PI1, PI2, PI3,
// PI4, PI8; docs/plans/PERMIT_INTELLIGENCE_ENGINE.md). The expected results are
// the hand-written decision cases (tests/fixtures/*_cases.json): the engine may
// recommend, never decide differently from them. The real page code reads the
// answer the registered SQL gives for those cases.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const fixture = n => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');
const ISSUANCE = JSON.parse(fixture('issuance_cases.json')).cases, INTAKE = JSON.parse(fixture('intake_cases.json')).cases;
const NOW = new Date(), TODAY = new Date(2099, 2, 18, 9, 0, 0);
const live = {ok: true, loading: false, requested: true, source: 'server', freshness: 'live'};
const plain = v => JSON.parse(JSON.stringify(v));

function domain(meta, today, inject) {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}}, inject);
  D.STATE.today = new Date(today || NOW);
  D.STATE.reports = {};
  for (const id of Object.keys(D.REPORT_SOURCES)) D.STATE.reports[id] = Object.assign({at: new Date(NOW)}, live, (meta || {})[id]);
  D.STATE.onlineBlocked = false;
  return D;
}
// The snapshot renderAll holds: records by number and each one's tasks.
function snapshot(D, permits) {
  D.STATE.byId = permits;
  D.STATE.permits = Array.from(permits.values());
  D.STATE.tasks = null;
  const tasks = new Map();
  for (const p of D.STATE.permits) {
    const tracks = {};
    for (const t of Object.keys(D.REVIEW_TRACKS)) tracks[t] = D.reviewTasks(p, t);
    tasks.set(p.record_id, tracks);
  }
  D.STATE.tasks = tasks;
  D.STATE.taskCacheDay = D.STATE.today.getTime();
  const ctx = D.intelContext(new Date(NOW), D.STATE.reports);
  return {ctx, records: D.snapshotFindings(D.STATE.permits, ctx)};
}
function issuance(D, text) {
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(text || fixture('issuance_cases_answer.xml')));
  return snapshot(D, permits);
}
function intake(D, text) {
  const permits = new Map();
  D.mergeIntakeRows(permits, D.parseIntakeXml(text || fixture('intake_cases_answer.xml')));
  return snapshot(D, permits);
}
const byNumber = s => new Map(s.records.map(r => [r.p.record_id, r]));
const ALL = {scope: 'all', me: '', staff: '', view: '', priority: '', sort: 'urgency', q: '', group: '', kind: ''};
const issRow = (id, x) => Object.assign({RecordID: id, ProcessId: 1, StepId: 7, Task: 'Permit Issuance', Active: 'Y', Complete: 'N',
  RecordGroup: 'Permitting', RecordType: 'Building', RecordStatus: 'In Process', StatusDate: '2026-12-01T00:00:00', Balance: 0, TotalFee: 100, TotalPaid: 100,
  FeeItems: 1, FeeNew: 0, FeeNewAmount: 0, Holds: 0, OtherOpenCount: 0, OtherOpen: '', BuildingCount: 0, BuildingNotIssued: '', ProfCount: 1,
  AssignedTo: 'Sam Test', Address: '1 Example St'}, x);
const answer = rows => '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>' +
  rows.map(r => '<Details ' + Object.keys(r).filter(k => r[k] !== null).map(k => k + '="' + r[k] + '"').join(' ') + ' />').join('\n') + '</Details_Collection></Issuance></Report>';

// The card of the hand-written decision, and the recommendation it must get.
const LEAD = {'Ready To Issue': 'PI-ISS-READY', 'Balance Due': 'PI-ISS-PAYMENT', 'Waiting On Building Permit': 'PI-ISS-BUILDING',
  'Needs Professional': 'PI-ISS-PROFESSIONAL', 'Needs Verification': 'PI-ISS-VERIFY'};
const INTAKE_LEAD = {needinfo: 'PI-INT-INFO', other: 'PI-INT-OPEN'};
const INTAKE_CARD = {'New Submissions': 'PI-INT-REVIEW', 'Waiting On Building Permit': 'PI-INT-BUILDING', 'Building Permit Issued': 'PI-INT-CONTINUE'};

function issuanceProblem(D, s) {
  const found = byNumber(s), seen = new Set();
  for (const c of ISSUANCE) {
    if (seen.has(c.record)) continue;
    seen.add(c.record);
    const r = found.get(c.record);
    // Worked in Building Code or Sign/Letter, or in no view at all.
    if (!c.expect.rows || c.expect.views.indexOf('issue') < 0) {
      if (r && r.findings.some(f => c.expect.views.indexOf(f.destination) < 0)) return c.id + ': opens a list that does not have it';
      continue;
    }
    if (!r) return c.id + ': missing';
    const lead = r.findings[0], unsure = /Conflicting evidence|Record identity/.test(c.expect.blockers.join());
    const want = unsure ? 'PI-ISS-CONFLICT' : LEAD[c.expect.decision];
    if (!r.findings.some(f => f.leads && f.ruleId === want)) return c.id + ': ' + lead.ruleId + ', expected ' + want;
    if (c.expect.decision !== 'Ready To Issue' && r.findings.some(f => f.category === 'ready')) return c.id + ': false ready';
    for (const f of r.findings) {
      if (f.recordId !== c.record || f.destination !== 'issue') return c.id + ': a finding of another record or view';
      const facts = D.findingEvidence(f, s.ctx);
      if (!facts.length || !f.action || !f.explanation) return c.id + ': ' + f.ruleId + ' has no evidence, action or reason';
      if (facts.some(x => x.recordKey !== f.recordKey)) return c.id + ': evidence of another record';
      if (f.category === 'ready' && facts.some(x => x.state !== 'known')) return c.id + ': ready on ' + JSON.stringify(facts.filter(x => x.state !== 'known').map(x => x.name + ' ' + x.state));
    }
  }
  return null;
}
function intakeProblem(D, s) {
  const found = byNumber(s);
  for (const c of INTAKE) {
    const r = found.get(c.record), e = c.expect;
    if (!e.listed || !e.views.length) { if (r) return c.id + ': listed'; continue; }
    if (!r) return c.id + ': missing';
    const want = e.queue === 'needinfo' && e.level === 'alert' ? 'PI-INT-FOLLOWUP' : INTAKE_LEAD[e.queue] || INTAKE_CARD[e.card || 'New Submissions'], lead = r.findings.filter(f => f.leads).map(f => f.ruleId);
    if (lead.indexOf(want) < 0) return c.id + ': ' + lead + ', expected ' + want;
    const limit = r.findings.filter(f => f.ruleId === 'PI-INT-LIMIT')[0], urgent = e.level === 'warn' || e.level === 'alert';
    if (!!limit !== urgent) return c.id + ': limit finding ' + !!limit + ' at level ' + e.level;
    if (limit && limit.priority !== (e.level === 'alert' ? 1 : 2)) return c.id + ': priority ' + limit.priority;
    if (r.findings[0].days !== e.days) return c.id + ': ' + r.findings[0].days + ' days, expected ' + e.days;
    if (r.findings[0].staff !== (e.staff || '')) return c.id + ': staff ' + r.findings[0].staff;
    if (r.findings.some(f => e.views.indexOf(f.destination) < 0)) return c.id + ': opens a list that does not have it';
  }
  return null;
}

test('PI2: every rule is complete, and its id is permanent', () => {
  const D = domain();
  for (const r of D.INTEL_RULES) assert.deepEqual(plain(D.intelRuleProblems(r)), [], r.id);
  // Never remove or rename one: findings, notes and the catalog name them.
  const ids = D.INTEL_RULES.map(r => r.id);
  for (const id of ['PI-ISS-READY', 'PI-ISS-SOURCE', 'PI-ISS-CONFLICT', 'PI-ISS-VERIFY', 'PI-ISS-BUILDING', 'PI-ISS-PROFESSIONAL', 'PI-ISS-PAYMENT',
    'PI-INT-REVIEW', 'PI-INT-CONTINUE', 'PI-INT-LIMIT', 'PI-INT-INFO', 'PI-INT-FOLLOWUP', 'PI-INT-BUILDING', 'PI-INT-OPEN', 'PI-INT-PAYMENT', 'PI-INT-IDENTITY'])
    assert.ok(ids.includes(id), id);
  const ok = D.INTEL_RULES[0];
  assert.throws(() => D.registerIntelRule(Object.assign({}, ok)), /already used/);
  assert.throws(() => D.registerIntelRule(Object.assign({}, ok, {id: 'PI-ISS-NEW', kind: 'maybe', facts: ['nothing']})), /kind maybe.*a fact/);
});

test('PI2: the rule catalog in the plan is the registry', () => {
  const plan = fs.readFileSync(path.join(__dirname, '../../docs/plans/PERMIT_INTELLIGENCE_ENGINE.md'), 'utf8'), D = domain();
  const listed = [...plan.matchAll(/^\| `(PI-[A-Z0-9-]+)` \|/gm)].map(m => m[1]);
  assert.deepEqual(listed, plain(D.INTEL_RULES.map(r => r.id)));
  for (const r of D.INTEL_RULES) assert.ok(plan.includes('| ' + r.when + ' |'), r.id);
});

test('PI3: at Permit Issuance the recommendation is the hand-written decision of every case', () => {
  const D = domain();
  assert.equal(issuanceProblem(D, issuance(D)), null);
});

test('PI3: at Intake the recommendation is the hand-written queue, card and limit of every case', () => {
  const D = domain(null, TODAY);
  assert.equal(intakeProblem(D, intake(D)), null);
});

test('PI3: the further problems stay visible beside the main one', () => {
  const D = domain();
  const s = issuance(D, answer([issRow('BLDRES-2099-00001', {Balance: 120, ProfCount: 0, BuildingCount: 1,
    BuildingNotIssued: 'BLDNRC-2099-00009~W~In Process~26CAP~00000~00009'}), issRow('BLDRES-2099-00002', {Balance: 50, Holds: 1})]));
  const r = byNumber(s);
  assert.deepEqual(plain(r.get('BLDRES-2099-00001').findings.map(f => f.ruleId)), ['PI-ISS-BUILDING', 'PI-ISS-PROFESSIONAL', 'PI-ISS-PAYMENT']);
  assert.deepEqual(plain(r.get('BLDRES-2099-00002').findings.map(f => f.ruleId)), ['PI-ISS-VERIFY', 'PI-ISS-PAYMENT']);
  assert.equal(r.get('BLDRES-2099-00002').findings[1].explanation, 'Balance due $50.00');
});

test('PI1, PI8: old, failed, downloaded or missing evidence recommends nothing but a refresh', () => {
  for (const meta of [{at: new Date(NOW.getTime() - 3 * 86400000)}, {ok: false, stale: true}, {source: 'file'}, {freshness: 'daily'}, {at: new Date(NOW.getTime() + 3600000)}]) {
    const D = domain({issuance: meta}), s = issuance(D);
    assert.ok(s.records.length > 50);
    for (const r of s.records) {
      // No second reason beside it either: it would read as current (R2).
      if (r.findings.some(f => f.destination === 'issue')) assert.deepEqual(plain(r.findings.filter(f => f.destination === 'issue').map(f => f.ruleId)), ['PI-ISS-SOURCE'], JSON.stringify(meta) + r.p.record_id);
      assert.ok(!r.findings.some(f => f.category === 'ready'));
    }
    const counts = D.actionRows(s.records, ALL);
    assert.ok(counts.groups.unchecked > 50);
    assert.equal(counts.groups.ready, undefined);
  }
  // No copy at all: nothing is listed, and the notice says why.
  const D = domain({issuance: {at: null, ok: false, message: 'failed'}}), s = issuance(D);
  assert.ok(!s.records.some(r => r.findings.some(f => f.destination === 'issue' || f.category === 'ready')));
  assert.match(D.actionNoticeHtml(D.actionCoverage(D.STATE.reports, NOW)), /Not included:<\/strong>.* Online Permits \(could not be loaded\)/);
});

test('PI1: a fact says where it is from, and an unknown one is never zero or complete', () => {
  const D = domain();
  const s = issuance(D, answer([issRow('BLDRES-2099-00001', {Balance: null, Holds: null, ProfCount: null}), issRow('BLDRES-2099-00002', {})]));
  const p = D.STATE.byId.get('BLDRES-2099-00001'), q = D.STATE.byId.get('BLDRES-2099-00002');
  for (const name of ['balance', 'holds', 'professionals']) {
    const f = D.permitFact(p, name, s.ctx);
    assert.equal(f.state, 'not reported'); assert.equal(f.value, null);
    assert.match(D.factText(f), /not reported$/);
  }
  const f = D.permitFact(q, 'balance', s.ctx);
  assert.deepEqual([f.state, f.value, f.text, f.source, f.recordKey], ['known', 0, 'Balance $0', 'issuance', 'number:madison:BLDRES-2099-00002']);
  assert.equal(f.asOf.getTime(), NOW.getTime());
  // A source that never came is unavailable, not "none"; one that is old says so beside its value.
  assert.equal(D.permitFact(q, 'intakeStatus', D.intelContext(NOW, {issuance: D.STATE.reports.issuance})).state, 'unavailable');
  const old = Object.assign({}, D.STATE.reports, {issuance: Object.assign({}, D.STATE.reports.issuance, {ok: false, stale: true})});
  assert.match(D.factText(D.permitFact(q, 'balance', D.intelContext(NOW, old))), /Balance \$0 \(from a copy that is not current\)/);
  q.iss_conflict = true;
  assert.equal(D.permitFact(q, 'balance', s.ctx).state, 'conflict');
});

test('PI4: every count is the number of records its list shows, whatever the choices', () => {
  const D = domain(null, TODAY), permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(fixture('issuance_cases_answer.xml').replace(/-2099-0/g, '-2099-7')));
  D.mergeIntakeRows(permits, D.parseIntakeXml(fixture('intake_cases_answer.xml')));
  const s = snapshot(D, permits);
  const staff = [...new Set(s.records.flatMap(r => r.findings.map(f => f.staff)).filter(Boolean))];
  assert.ok(staff.length > 1);
  const bases = [{}, {q: '00001'}, {view: 'intake'}, {priority: '1'}, {staff: D.UNASSIGNED_STAFF}, {staff: staff[0]}, {scope: 'mine', me: staff[0]}, {scope: 'mine'}];
  for (const b of bases) {
    const x = Object.assign({}, ALL, b), all = D.actionRows(s.records, x);
    assert.equal(all.rows.length, all.total);
    assert.equal(new Set(all.rows.map(r => r.main.recordKey)).size, all.total, 'one row for each record');
    assert.equal(Object.values(all.groups).reduce((a, n) => a + n, 0), all.total);
    for (const g of D.ACTION_GROUPS) {
      const one = D.actionRows(s.records, Object.assign({}, x, {group: g.id}));
      assert.equal(one.rows.length, all.groups[g.id] || 0, JSON.stringify(b) + g.id);
      assert.ok(one.rows.every(r => r.main.group === g.id));
      for (const k of D.ACTION_KINDS.filter(k => k.group === g.id))
        assert.equal(D.actionRows(s.records, Object.assign({}, x, {group: g.id, kind: k.id})).rows.length, all.kinds[k.id] || 0);
    }
  }
  assert.ok(D.actionRows(s.records, Object.assign({}, ALL, {scope: 'mine', me: staff[0]})).rows.every(r => r.main.staff === staff[0]));
});

test('PI4: the search reads number and address, in any capitals', () => {
  const D = domain(), s = issuance(D, answer([issRow('BLDRES-2099-00001', {Address: '12 Example St'}), issRow('BLDRES-2099-00002', {Address: '9 Sample Ave'})]));
  for (const [q, n] of [['BLDRES-2099-00001', 1], ['bldres', 2], ['ST Example', 1], ['  ', 2], ['nowhere', 0]])
    assert.equal(D.actionRows(s.records, Object.assign({}, ALL, {q})).rows.length, n, q);
});

test('PI2: the order does not depend on the order of the data', () => {
  const D = domain(), s = issuance(D);
  const list = x => D.actionRows(x, ALL).rows.map(r => r.p.record_id).join();
  const first = list(s.records), found = s.records.map(r => r.findings.map(f => f.ruleId).join());
  assert.equal(list(s.records.slice().reverse()), first);
  s.records.forEach((r, i) => assert.equal(r.findings.slice().reverse().sort(D.compareFindings).map(f => f.ruleId).join(), found[i]));
  const oldest = D.actionRows(s.records, Object.assign({}, ALL, {sort: 'oldest'})).rows.map(r => r.days);
  assert.deepEqual(plain(oldest), plain(oldest).sort((a, b) => b - a));
});

test('PI4: an empty list never reads as finished while something is missing', () => {
  const D = domain({intake: {at: null, loading: true, ok: false}}), c = D.actionCoverage(D.STATE.reports, NOW);
  const none = D.actionRows([], ALL);
  assert.match(D.actionListHtml(none, ALL, 10, c), /Still loading/);
  const failed = domain({intake: {at: null, ok: false, message: 'x'}});
  assert.match(failed.actionListHtml(none, ALL, 10, failed.actionCoverage(failed.STATE.reports, NOW)), /Some information is missing/);
  assert.match(D.actionEmptyText(none, Object.assign({}, ALL, {scope: 'mine'}), c), /Choose your name/);
  // Nothing arrived at all.
  const down = domain();
  for (const id of Object.keys(down.STATE.reports)) down.STATE.reports[id] = {at: null, ok: false, message: 'x'};
  down.STATE.onlineBlocked = true;
  const nothing = down.actionCoverage(down.STATE.reports, NOW);
  assert.equal(nothing.lists, 0);
  assert.match(down.actionEmptyText(none, ALL, nothing), /^No list could be loaded/);
});

test('PI4: text from the reports is escaped', () => {
  const D = domain(), s = issuance(D, answer([issRow('BLDRES-2099-00001', {Address: '1 &lt;b&gt;x&lt;/b&gt;', AssignedTo: '&lt;i&gt;Pat', RecordStatus: '&lt;img&gt;'})]));
  const html = D.actionListHtml(D.actionRows(s.records, ALL), ALL, 10, {missing: [], doubtful: []});
  assert.ok(!/<b>|<i>|<img/.test(html), html);
});

test('PI4: saved preferences are read strictly', () => {
  const D = domain();
  assert.deepEqual(plain(D.normalizeActionPrefs({open: 'yes', scope: 'everything', me: 7, briefOff: 'never', briefSkip: ['x', 'ready']})), {open: false, scope: 'all', me: '', briefOff: '', briefSkip: ['ready']});
  assert.deepEqual(plain(D.normalizeActionPrefs({open: true, scope: 'mine', me: 'Pat Example', extra: 1, briefOff: '2026-12-31'})), {open: true, scope: 'mine', me: 'Pat Example', briefOff: '2026-12-31', briefSkip: []});
  for (const bad of [null, [], 'x', 3]) assert.equal(D.normalizeActionPrefs(bad).open, false);
});

// PI8: an email may never say more than the recommendation does.
test('PI8: the messages offered agree with the recommendation of every permit', () => {
  const D = domain(), s = issuance(D);
  let paid = 0, ready = 0;
  for (const {p, findings} of s.records) {
    const ids = findings.map(f => f.ruleId), offered = D.emailChoices('issue', p);
    const isReady = ids.includes('PI-ISS-READY'), owes = ids.includes('PI-ISS-PAYMENT'), says = D.readyToIssueOrBalance(p);
    if (findings.every(f => f.destination !== 'issue')) continue;
    assert.ok(!says || isReady || owes, p.record_id + ': a ready message for ' + ids);
    assert.ok(!isReady || says, p.record_id + ': ready, and no message allows it');
    for (const t of offered) if (t.usesAmount && D.suggestTemplate(t, p)) { paid++; assert.ok(owes, p.record_id + ': asks for a payment with ' + ids); }
    for (const t of offered) if (t.rule === 'issue') { ready++; assert.ok(isReady || owes, p.record_id + ': ' + t.id); }
  }
  assert.ok(paid + ready > 0, 'some message was offered');
});

// PI8: the suite must notice each of these mistakes. A mutation replaces one
// function of the page; the case comparison above then has to fail.
const MUTATIONS = {
  'a missing balance read as zero': 'var _n = issuanceNumber; issuanceNumber = function(v){ var n = _n(v); return n === null ? 0 : n; };',
  'a hold ignored': 'var _r = issuanceReasons; issuanceReasons = function(e){ return _r(Object.assign({}, e, {holds: 0})); };',
  'the professional rule removed': 'issuanceProfessionalReasons = function(){ return []; };',
  'a building permit that waits ignored': 'issuanceBuildingReasons = function(){ return []; };',
  'the engine calls a balance ready': 'INTEL_RULES[0].applies = function(x){ return x.t.sub === SUB_ISS_READY || x.t.sub === SUB_ISS_BALANCE; };',
  'evidence taken from another record': 'var _f = permitFact, _last = null; permitFact = function(p, n, c){ var q = _last || p; _last = p; return _f(q, n, c); };'
};
test('PI8: each deliberate mistake is caught by the cases', () => {
  for (const name of Object.keys(MUTATIONS)) {
    const D = domain(null, null, MUTATIONS[name]);
    assert.notEqual(issuanceProblem(D, issuance(D)), null, name);
  }
  const old = domain({issuance: {ok: false, stale: true}}, null, 'issuanceDataCurrent = function(){ return true; };');
  assert.ok(!issuance(old).records.some(r => r.findings.some(f => f.category === 'ready')), 'the rule still asks whether its report is current');
  const both = domain({issuance: {ok: false, stale: true}}, null, 'issuanceDataCurrent = function(){ return true; }; INTEL_RULES.forEach(function(r){ r.needs = ["issuance"]; }); intelRulesNow = function(rules, x){ return rules.filter(function(r){ return r.applies(x); }); };');
  const s = issuance(both), ready = s.records.filter(r => r.findings[0].category === 'ready');
  assert.ok(ready.length > 0 && ready.every(r => both.findingEvidence(r.findings[0], s.ctx).some(f => f.state === 'stale')),
    'stale data treated as current still shows in the evidence');
});
