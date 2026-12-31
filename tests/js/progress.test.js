"use strict";
// Full Details: Record Progress and Related Records (PI5, PI7;
// src/js/76-progress.js). A step is said only when a report says it, a missing
// date is said to be missing, and a place in common never becomes a link.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const fixture = n => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');
const cases = n => JSON.parse(fixture(n + '_cases.json')).cases;
const TODAY = new Date(2099, 2, 18, 9, 0, 0);
const plain = v => JSON.parse(JSON.stringify(v));
function domain(today) {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}});
  D.STATE.today = new Date(today || TODAY);
  D.STATE.onlineBlocked = false;
  D.STATE.reports = {};
  for (const id of Object.keys(D.REPORT_SOURCES)) D.STATE.reports[id] = {ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live', via: 'database'};
  return D;
}
function keep(D, permits) { D.STATE.byId = permits; D.STATE.permits = Array.from(permits.values()); D.STATE.tasks = null; return permits; }
const step = (D, p, label) => D.recordProgress(p).filter(s => s.label === label)[0];

test('PI5: every review is done, open or left out, as in its hand-written case', () => {
  const D = domain(), m = new Map();
  D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml')));
  D.mergeHistoricRows(m, D.parseHistoricXml(fixture('review_cases_historic.xml')));
  D.mergeTaskRows(m, D.parseTasksXml(fixture('review_cases_tasks.xml')));
  keep(D, m);
  let done = 0, open = 0;
  for (const c of cases('review')) {
    const p = m.get(c.record);
    if (!p) continue;
    for (const [which, label] of [['plan', 'Building Code Review'], ['zon', 'Zoning Review']]) {
      const e = c.expect[which], s = step(D, p, label);
      if (!e || e[0] === 'Permit Ready To Issue') continue;
      const live = c.expect.tasks.length && s && /task still open in Accela$/.test(s.text);
      const want = e[0].startsWith('Approved') && !live ? 'done' : 'now';
      assert.equal(s && s.state, want, c.id + ' ' + which);
      if (want === 'done') done++; else open++;
    }
    const steps = D.recordProgress(p), states = steps.map(s => ['done', 'aside', 'now', 'next'].indexOf(s.state));
    assert.deepEqual(plain(states), plain(states).sort(), c.id + ': done, then open, then next');
    // No date that no report gave.
    const known = new Set([p.intake_date, p.plan_status_date, p.zon_status_date, p.land_status_date, p.hist_status_date].filter(Boolean).map(Number));
    for (const s of steps) if (s.date) assert.ok(known.has(Number(s.date)), c.id + ' ' + s.label);
  }
  assert.ok(done > 5 && open > 10, done + "/" + open);
});

test('PI5: an approved review whose task is still open is not done; Not Required is set aside', () => {
  const D = domain(), m = new Map();
  D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml')));
  D.mergeTaskRows(m, D.parseTasksXml(fixture('review_cases_tasks.xml')));
  keep(D, m);
  let still = 0;
  for (const p of m.values()) for (const t of D.reviewTasks(p, 'plan')) {
    const s = step(D, p, 'Building Code Review');
    if (s && D.reviewTaskOpen(p, t) && /^Approved/.test(p.plan_status)) { still++; assert.equal(s.state, 'now'); assert.match(s.text, /still open in Accela$/); }
  }
  assert.ok(still > 0, 'a case has it');
  const p = {record_id: 'BLDCOM-2099-00002', sources: {main: true}, has_zon: true, zon_status: 'Not Required', contacts: {}, designers: {}};
  keep(D, new Map([[p.record_id, p]]));
  assert.equal(step(D, p, 'Zoning Review').state, 'aside');
});

test('PI5: at issuance each reason in the way is said, and nothing is met that is not known', () => {
  const D = domain(), m = keep(D, new Map());
  D.mergeIssuanceRows(m, D.parseIssuanceXml(fixture('issuance_cases_answer.xml')));
  keep(D, m);
  for (const p of m.values()) {
    const t = p.iss_tasks[0], facts = D.recordProgress(p).filter(s => s.facts.length)[0].facts;
    if (p.iss_conflict || D.identityConflict(p)) { assert.ok(facts.every(f => f.ok === null)); continue; }
    assert.deepEqual(plain(facts.filter(f => f.ok === false).map(f => f.text)), plain(t.reasons.map(r => r.text)), p.record_id);
    const met = facts.filter(f => f.ok).map(f => f.text).join();
    if (t.evidence.balance !== 0) assert.ok(!met.includes('Balance'), p.record_id);
    if (t.evidence.holds !== 0) assert.ok(!met.includes('holds'), p.record_id);
    if (!t.evidence.professionals) assert.ok(!met.includes('professional'), p.record_id);
  }
  D.STATE.reports.issuance.ok = false; D.STATE.reports.issuance.stale = true;
  for (const p of m.values()) assert.ok(!D.recordProgress(p).some(s => s.facts.some(f => f.ok)), 'an old copy confirms nothing');
});

test('PI5: a date that was not reported is said to be missing', () => {
  const D = domain(), p = {record_id: 'BLDCOM-2099-00001', sources: {main: true}, has_plan: true, plan_status: 'Approved', plan_status_date: null, contacts: {}, designers: {}};
  keep(D, new Map([[p.record_id, p]]));
  assert.equal(step(D, p, 'Building Code Review').text, 'Approved, date not reported');
  assert.equal(D.recordProgress(p)[0].date, null);
  assert.equal(step(D, p, 'Permit Issuance').state, 'next');
  p.plan_status = 'Approved <b>'; // reported text is escaped
  assert.ok(!D.progressHtml(p).includes('<b>'));
});

test('PI5: the LM agencies are one step, never done while one is not', () => {
  const D = domain(), m = new Map();
  D.mergeLandUseRows(m, D.parseLandUseXml(fixture('site_plan_cases_answer.xml')));
  keep(D, m);
  for (const p of m.values()) {
    const r = D.landUseReadiness(p), s = step(D, p, 'LM Agency Verification');
    if (!r.total) { assert.equal(s, undefined); continue; }
    assert.equal(s.text, r.completed + ' of ' + r.total + ' agency reviews complete');
    if (s.state === 'done') assert.equal(r.completed, r.total);
  }
  // Finished when its own row says so; without that row it is not known.
  const parent = change => {
    const E = domain(), n = new Map();
    E.mergeLandUseRows(n, E.parseLandUseXml(fixture('site_plan_cases_answer.xml')));
    change(n.get('LNDUSE-2099-00021'));
    keep(E, n);
    return step(E, n.get('LNDUSE-2099-00021'), 'LM Agency Verification');
  };
  const own = t => t.task === 'LM Agency Verification';
  assert.equal(parent(q => Object.assign(q.lu_tasks.find(own), {complete: true, active: false, status: 'Approved'})).state, 'done');
  const gone = parent(q => { q.lu_tasks = q.lu_tasks.filter(t => !own(t)); });
  assert.equal(gone.state, 'now');
  assert.match(JSON.stringify(gone.facts), /does not say this task is finished/);
});

test('PI7: each kind of evidence is one of six relationships, and only an Accela link is one', () => {
  const D = domain(), P = D.SITE_APPROVAL_PLACES;
  assert.deepEqual(Object.keys(P).map(k => D.relationOfPlace(P[k])), ['place', 'conflicting', 'parcel', 'conflicting', 'address']);
  assert.equal(D.relationOfPlace('Location not certain'), 'insufficient');
  assert.equal(Object.keys(D.RELATION_KINDS).length, 6);
});

test('PI7: a building permit names the Site Plans at its location as inferred, by its whole key', () => {
  const D = domain(), m = new Map();
  D.mergeLandUseRows(m, D.parseLandUseXml(fixture('land_use_report.xml')));
  D.mergeSiteApprovalRows(m, D.parseSiteApprovalsXml(fixture('site_approvals.xml')));
  const before = m.size;
  const add = (id, k3) => { const p = {record_id: id, sources: {main: true}, accela_id1: '99BLD', accela_id2: '00000', accela_id3: k3, contacts: {}, designers: {}}; m.set(id, p); return p; };
  const same = add('BLDNCC-2099-00011', '00011'), other = add('BLDNCC-2099-00012', '99999'), near = add('BLDNRC-2099-00014', '00014'), none = add('BLDNRC-2099-00015', '00015');
  keep(D, m);
  assert.deepEqual(plain(D.relatedRecords(same).map(r => [r.id, r.relation])), [['LNDUSE-2026-90001', 'place']]);
  assert.deepEqual(plain(D.relatedRecords(near).map(r => [r.id, r.relation])), [['LNDSPR-2026-90003', 'conflicting']]);
  assert.equal(D.relatedRecords(other).length, 0, 'the same number with another key is another permit');
  assert.equal(D.relatedRecords(none).length, 0);
  same.accela_id3 = '';
  assert.equal(D.relatedRecords(same).length, 0, 'a permit without its whole key is not matched by its number');
  same.accela_id3 = '00011';
  assert.equal(m.size, before + 4, 'no record is added');
  assert.ok(!D.recordProgress(same).some(s => /LND/.test(JSON.stringify(s))), 'a place in common is no step of the permit');
});

test('PI7: a record whose reports disagree on its key has no related records', () => {
  const related = key => {
    const D = domain(), m = new Map();
    D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml').replace(/RECORD_ID="BLDNRC-2099-00001" T_ID1="[^"]*" T_ID2="[^"]*" T_ID3="[^"]*"/, 'RECORD_ID="BLDNCH-2099-00167" T_ID1="' + key + '" T_ID2="00000" T_ID3="00167"')));
    D.mergeIssuanceRows(m, D.parseIssuanceXml(fixture('issuance_cases_answer.xml')));
    keep(D, m);
    return plain(D.relatedRecords(m.get('BLDNCH-2099-00167')).map(r => [r.id, r.relation]));
  };
  assert.deepEqual(related('99ISS'), [['BLDNRC-2099-00931', 'linked']]);
  assert.deepEqual(related('ZZZZZ'), []);
});

test('PI5: certificate data that is not current meets nothing in the progress', () => {
  const D = domain(new Date(2026, 11, 20)), m = new Map();
  D.mergeCertificateRows(m, D.parseCertificatesXml(fixture('co_cases_answer.xml')));
  keep(D, m);
  D.STATE.reports.certificates.ok = false; D.STATE.reports.certificates.stale = true;
  for (const p of m.values()) assert.deepEqual(plain(step(D, p, 'Certificate Of Occupancy').facts), [{ok: null, text: 'The certificate data is not current'}]);
});

test('PI5: the window\'s first line and the Action Center recommend the same step', () => {
  const D = domain(), m = new Map(), seen = {};
  D.mergeMainSnapshot(m, D.parseReportXml(fixture('review_cases_main.xml')));
  D.mergeHistoricRows(m, D.parseHistoricXml(fixture('review_cases_historic.xml')));
  D.mergeTaskRows(m, D.parseTasksXml(fixture('review_cases_tasks.xml')));
  D.mergeIssuanceRows(m, D.parseIssuanceXml(fixture('issuance_cases_answer.xml')));
  D.mergeIntakeRows(m, D.parseIntakeXml(fixture('intake_cases_answer.xml')));
  keep(D, m);
  const ctx = D.intelContext(new Date(), D.STATE.reports);
  for (const p of m.values()) for (const id of ['plan', 'zon', 'hist', 'issue', 'intake', 'needinfo']) {
    const view = D.REVIEW_TYPES.filter(v => v.id === id)[0], tasks = D.tasksFor(p, view.track);
    if (!tasks.length) continue;
    const f = D.recordFindings(p, [view], ctx).filter(x => x.leads)[0];
    const t = f && tasks.filter(x => x.id === f.task.id)[0];
    if (!t) continue;
    const html = D.drawerDecisionHtml(p, view, t, tasks, null), cell = /<dt>(Next Step|Waiting On)<\/dt><dd>([^]*?)<\/dd>/.exec(html);
    assert.ok(cell, id + ' ' + p.record_id + ' says no step');
    // No issuance evidence: the window says so in the queue's own sentence.
    if (/readiness not verified/.test(cell[2])) assert.equal(f.action, 'Check issuance in Accela');
    else if (cell[1] === 'Next Step') assert.ok(cell[2].includes(D.esc(f.action)), id + ' ' + p.record_id + ': ' + f.action + ' / ' + cell[2]);
    else assert.ok(['applicant', 'review'].includes(f.category), id + ' ' + p.record_id + ': ' + f.category + ' ' + f.action + ' / ' + cell[2]);
    seen[id + cell[1]] = (seen[id + cell[1]] || 0) + 1;
  }
  assert.ok(Object.keys(seen).length >= 6, JSON.stringify(seen));
});

test('PI4: a further finding names its review only when it is another one', () => {
  const D = domain();
  assert.equal(D.actionAlsoText('Zoning Review: In Line', 'Zoning Review: Overdue · 40 business days'), 'Overdue · 40 business days');
  assert.equal(D.actionAlsoText('Zoning Review: In Line', 'Building Code Review: Overdue'), 'Building Code Review: Overdue');
  assert.equal(D.actionAlsoText('Balance due $5.00', '1 hold or lock applied'), '1 hold or lock applied');
});
