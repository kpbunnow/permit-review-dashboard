"use strict";
// Synthetic records for every registered view (FND-02): the snapshot a page
// would hold, made from the answers of the hand-written decision cases.
// Used by tests/js/view-coverage.test.js and tools/view_coverage.cjs.
// No decision is made here; what a view shows is asked of the page's own code.
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const fixture = n => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');
const SPRING = new Date(2099, 2, 18, 9, 0, 0), WINTER = new Date(2026, 11, 20);
const live = {ok: true, loading: false, requested: true, source: 'server', freshness: 'live', via: 'database'};

// name: [today, the sources that have arrived, each as [REPORT_SOURCES id, fixture]]
const WORLDS = {
  reviews: [SPRING, [['main', 'review_cases_main.xml'], ['historic', 'review_cases_historic.xml'], ['tasks', 'review_cases_tasks.xml']], ['issuance']],
  issuance: [SPRING, [['main', 'review_cases_main.xml'], ['issuance', 'issuance_cases_answer.xml'], ['tasks', 'review_cases_tasks.xml']], ['historic', 'intake']],
  intake: [SPRING, [['intake', 'intake_cases_answer.xml']], ['main', 'tasks', 'historic', 'issuance']],
  sitePlan: [SPRING, [['landuse', 'site_plan_cases_answer.xml']], ['siteApprovals']],
  issued: [SPRING, [['issued', 'issued_cases_answer.xml'], ['issuedInspections', 'issued_inspections_cases_answer.xml']], ['issuedContacts']],
  certificates: [WINTER, [['certificates', 'co_cases_answer.xml']], ['certificateContacts']],
};

// The page as renderAll leaves it. `inject`: more page code (a test's own view,
// or a mistake); `extra`: more sources, as [id, text]; `answer`: changes each
// answer's text before it is read.
function world(name, inject, extra, answer) {
  const [today, loaded, arrived] = WORLDS[name];
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}}, inject);
  const reports = {}, now = new Date();
  for (const id of loaded.map(x => x[0]).concat(arrived, (extra || []).map(x => x[0]))) reports[id] = Object.assign({at: now}, live);
  Object.assign(D.STATE, {today: new Date(today), reports, onlineBlocked: false});
  const permits = new Map();
  for (const [id, text] of loaded.map(([id, file]) => [id, answer ? answer(fixture(file), id) : fixture(file)]).concat(extra || [])) D.REPORT_SOURCES[id].merge(permits, D.REPORT_SOURCES[id].parse(text, 'test'));
  // The decision cases name no address: here every two records share one. Nor
  // a contact: here every record has one of its own.
  const records = Array.from(permits.values()), tasks = new Map(), selections = new Map();
  records.forEach((p, i) => { if (!p.address) p.address = 100 + (i >> 1) + ' Example St'; if (!Object.keys(p.contacts).length) p.contacts.synthetic = ['Pat Example ' + i, '608-555-0100', 'contact-' + i + '@example.com']; });
  for (const p of records) tasks.set(p.record_id, Object.fromEntries(Object.keys(D.REVIEW_TRACKS).map(t => [t, D.reviewTasks(p, t)])));
  Object.assign(D.STATE, {byId: permits, permits: records, tasks, taskCacheDay: D.STATE.today.getTime()});
  for (const v of D.REVIEW_TYPES) if (v.selector) selections.set(v.selector, new Set(D.selectRecords(v.selector, records, D.STATE.today)));
  Object.assign(D.STATE, {viewSelections: selections, viewSelectionUniverse: new Set(records), viewMembership: D.viewMembershipIndex(selections)});
  const ctx = D.intelContext(now, reports), found = new Map(D.snapshotFindings(records, ctx).map(r => [r.p.record_id, r.findings]));
  return {name, D, ctx, permits, records, found, reports};
}

// A drawn row as the page's own code reads it: its data attributes.
function rowOf(D, p) {
  const attrs = {};
  for (const m of D.recordDataAttrs(p, D.recordFilterState(p), D.recordAgeState(p), null).matchAll(/ ([a-z0-9-]+)="([^"]*)"/g)) attrs[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return {getAttribute: n => n in attrs ? attrs[n] : null, hasAttribute: n => n in attrs};
}

// A test that goes through many views says which it had, and fails when that is
// not what docs/VIEW_COVERAGE.json says of it (ARCH-01C). So the matrix never
// takes a view that was not there, and a new view must be added to that file.
// ref: 'file::start of the title'; capabilities: 'sorting search ...'.
function held(ref, capabilities, views) {
  const register = JSON.parse(fs.readFileSync(path.join(__dirname, '../../docs/VIEW_COVERAGE.json'), 'utf8'));
  for (const id of capabilities.split(' ')) {
    const said = ((register.capabilities.find(c => c.id === id) || {}).held || {})[ref];
    const want = (said === 'every' ? register.lists : said || '').split(' ').sort().join(' '), had = Array.from(new Set(views)).sort().join(' ');
    if (want !== had) throw new Error(ref + ' had the views ' + had + ' for ' + id + '; docs/VIEW_COVERAGE.json says ' + (want || 'nothing of it'));
  }
}

module.exports = {WORLDS, world, rowOf, fixture, held};
