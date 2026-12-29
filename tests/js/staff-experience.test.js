'use strict';
// 6.92 (staff request): the incomplete-information flag, folding every
// inspector group at once, and the optional Inspections defaults.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const D = load();
const NOW = new Date('2026-12-14T15:00:00Z');
const AT = new Date('2026-12-14T14:50:00Z');
const good = (extra) => Object.assign({ok: true, at: AT, source: 'server', freshness: 'live', requested: true, rows: 5, schema: 9}, extra || {});

test('a view reads its own report, the companions it brings and, for Sign/Letter, Assignments', () => {
  assert.deepEqual(Array.from(D.viewSourceIds('issued')).slice(0, 3), ['issued', 'issuedContacts', 'issuedInspections']);
  assert.ok(D.viewSourceIds('sign').indexOf('tasks') >= 0);
  assert.deepEqual(Array.from(D.viewSourceIds('plan')), ['main']);
});

test('Online Permits warns about the sources its other queue counts need, whichever queue is open', () => {
  const reports = {main:good(), issuance:good(), intake:{ok:false, requested:true}};
  for (const view of ['issue', 'intake', 'needinfo', 'intakeother']) {
    const sources = Array.from(D.viewSourceIds(view));
    assert.deepEqual(sources.sort(), ['intake', 'issuance', 'main'], view);
    assert.ok(sources.every(id => D.reportsInSection('bcr',view).includes(id)), view);
    assert.deepEqual(Array.from(D.viewCompleteness(view,reports,NOW), x => x.id), ['intake'], view);
  }
  assert.equal(D.viewCompleteness('plan',reports,NOW).length, 0);
});

test('everything current: no flag; a refresh over a good copy is not incomplete', () => {
  const reports = {issued: good(), issuedContacts: good(), issuedInspections: good({loading: true})};
  assert.equal(D.viewCompleteness('issued', reports, NOW).length, 0);
});

test('a companion that failed or is still loading is named, with what it is used for', () => {
  const reports = {issued: good(), issuedContacts: good(),
    issuedInspections: {ok: false, requested: true, message: 'HTTP 500'}};
  const out = D.viewCompleteness('issued', reports, NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'issuedInspections');
  assert.equal(out[0].state, 'unavailable');
  assert.equal(out[0].text, 'could not be loaded');
  assert.match(out[0].detail, /Issued Permit Inspections could not be loaded; it is used for the Needs Inspection/);
  reports.issuedInspections = {ok: false, loading: true, requested: true};
  assert.equal(D.viewCompleteness('issued', reports, NOW)[0].text, 'is still loading');
});

test('a failed refresh shows when the copy is from; an old copy and a bounded answer are flagged', () => {
  const stale = D.viewCompleteness('plan', {main: {ok: false, stale: true, at: AT, requested: true}}, NOW);
  assert.equal(stale[0].state, 'stale');
  assert.match(stale[0].text, /could not be refreshed; the copy shown is from/);
  const old = D.viewCompleteness('plan', {main: good({at: new Date(NOW.getTime() - 6 * 3600000)})}, NOW);
  assert.equal(old[0].state, 'old');
  const empty = good({at: new Date(NOW.getTime() - 6 * 3600000), rows: 0});
  assert.equal(D.viewCompleteness('plan', {main:empty}, NOW)[0].state, 'old');
  assert.match(old[0].text, /was last loaded 6 hours ago/);
  const part = D.viewCompleteness('plan', {main: good({partial: true})}, NOW);
  assert.equal(part[0].text, 'lists only part of its records');
});

test('Sign/Letter is incomplete while a list that adds to it is missing', () => {
  const gone = {ok: false, requested: true, message: 'x'};
  const flagged = (reports) => Array.from(D.viewCompleteness('sign', reports, NOW), (x) => x.id);
  assert.deepEqual(flagged({main: good(), tasks: gone, issuance: good()}), ['tasks']);
  assert.deepEqual(flagged({main: good(), tasks: good(), issuance: gone}), ['issuance']);
  assert.deepEqual(flagged({main: good(), tasks: good(), issuance: good()}), []);
});

test('Collapse All folds every group, later ones too; one opened by hand stays open', () => {
  assert.equal(D.arrivalFolded({}, 'i:A'), false);
  assert.equal(D.arrivalFolded(undefined, 'i:A'), false);
  const all = {'*': true};
  assert.equal(D.arrivalFolded(all, 'i:NEW'), true);
  all['i:A'] = false;
  assert.equal(D.arrivalFolded(all, 'i:A'), false);
  assert.equal(D.arrivalFolded({'i:B': true}, 'i:B'), true);
});

test('the earlier day folds like today: real buttons, matching ids, hidden lists still counted', () => {
  const dir = path.join(__dirname, '../fixtures/arrival');
  const r = D.parseArrivalReview(JSON.parse(fs.readFileSync(path.join(dir, 'derived_review.json'), 'utf8')));
  assert.ok(r.ok, r.problem);
  const open = D.arrivalReviewHtml(r.review, {});
  const ids = [...open.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 3);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(open, new RegExp('<div class="arr-acc-wrap" id="' + id + '">'));
  const folded = D.arrivalReviewHtml(r.review, {collapsed: {'*': true}});
  assert.equal((folded.match(/aria-expanded="false"/g) || []).length, ids.length);
  assert.equal((folded.match(/<div class="arr-acc-wrap" id="arv-rows-\d+" hidden>/g) || []).length, ids.length);
  assert.match(folded, /Results Entered/);
});

test('saved Inspections choices are read as untrusted input', () => {
  assert.equal(JSON.stringify(D.normalizeArrivalPrefs(null)), '{"open":false,"choices":null}');
  assert.equal(JSON.stringify(D.normalizeArrivalPrefs([1])), '{"open":false,"choices":null}');
  const p = D.normalizeArrivalPrefs({open: true, choices: {inspectors: ['B', 'A', 'A', 3, ''], category: 'Plumbing',
    status: 7, sort: 'nope', hideDone: 'yes'}});
  assert.equal(p.open, true);
  assert.deepEqual(Array.from(p.choices.inspectors), ['A', 'B']);
  assert.equal(p.choices.category, 'Plumbing');
  assert.equal(p.choices.status, '');
  assert.equal(p.choices.sort, 'route');
  assert.equal(p.choices.hideDone, false);
  assert.equal(D.normalizeArrivalPrefs({open: 'true'}).open, false);
});

// TRIAL-30 (D-03): the expected results are written from the rule: a zero is
// said only when every report that decides it has a copy here.
const NONE = {ok: false, requested: true};
const COMING = Object.assign({loading: true}, NONE), FAILED = Object.assign({message: 'HTTP 503'}, NONE);

test('a number waits for the reports that decide the rows, never for contacts', () => {
  assert.deepEqual(Array.from(D.viewListSources('plan')), ['main']);
  assert.deepEqual(Array.from(D.viewListSources('sign')), ['main', 'tasks', 'issuance']);
  assert.deepEqual(Array.from(D.viewListSources('needinsp')), ['issued', 'issuedInspections']);
  assert.deepEqual(Array.from(D.viewListSources('issued')), ['issued']);
  assert.equal(D.viewWait('issued', {issued: good(), issuedContacts: COMING, issuedInspections: COMING}), '');
  assert.equal(D.viewWait('needinsp', {issued: good(), issuedInspections: COMING}), 'loading');
  assert.equal(D.viewWait('needinsp', {issued: good(), issuedInspections: FAILED}), 'missing');
  // A queue needs both its reports: once one failed, nothing can be listed.
  assert.equal(D.viewWait('needinsp', {issued: FAILED, issuedInspections: COMING}), 'missing');
  assert.equal(D.viewWait('needinsp', {issued: COMING, issuedInspections: FAILED}), 'missing');
  // Assignments adds letters of its own, so either report can still bring some.
  assert.equal(D.viewWait('sign', {main: FAILED, tasks: COMING}), 'loading');
  assert.equal(D.viewWait('sign', {main: COMING, tasks: FAILED}), 'loading');
});

// The one rule, stated per state; every number must follow it.
const STATES = [
  ['complete', good(), ''], ['refreshing', good({loading: true}), ''],
  ['old', good({at: new Date(NOW.getTime() - 9 * 3600000)}), ''], ['a file', good({source: 'file'}), ''],
  ['coming', COMING, 'loading'], ['failed', FAILED, 'missing'],
  ['summaries missing', good({missingPermits: 1}), 'missing'], ['summaries missing, refreshing', good({missingPermits: 1, loading: true}), 'loading'],
  ['refresh failed', good({ok: false, stale: true, message: 'HTTP 503'}), 'missing'],
  ['refresh failed, trying again', good({ok: false, stale: true, loading: true}), 'loading']];
test('a queue chip and the numbers of its own list agree about a zero in every state of a report', () => {
  const kept = D.STATE.permits;
  D.STATE.permits = [];
  try {
    for (const [name, meta, want] of STATES) for (const which of ['issued', 'issuedInspections']) {
      const reports = Object.assign({issued: good(), issuedInspections: good()}, {[which]: meta});
      assert.equal(D.viewWait('needinsp', reports), want, name + ' ' + which);
      assert.equal(D.queueChipCount(D.reviewTypeDef('needinsp'), 'issued', reports), D.countText(0, want), name + ' ' + which);
    }
  } finally { D.STATE.permits = kept; }
});

test('only a zero is replaced, and it is heard as well as seen', () => {
  assert.equal(D.countText(0, ''), '0');
  assert.equal(D.countText(undefined, ''), '0');
  assert.equal(D.countText(0, 'loading'), '\u2026');
  assert.equal(D.countText(0, 'missing'), '\u2013');
  assert.equal(D.countText(3, 'loading'), '3');
  assert.equal(D.countHtml(3, 'missing'), '3');
  assert.match(D.countHtml(0, 'loading'), /aria-hidden="true">\u2026<.*visually-hidden">loading</);
  assert.match(D.countHtml(0, 'missing'), /aria-hidden="true">\u2013<.*visually-hidden">not available</);
  assert.equal(D.countbarHtml(0, 0, 'permits', ''), '0 of 0 permits shown');
  assert.equal(D.countbarHtml(0, 3, 'permits', ''), '0 of 3 permits shown');
  assert.equal(D.countbarHtml(3, 3, 'permits', 'loading'), '3 of 3 permits shown');
  assert.match(D.countbarHtml(0, 3, 'permits', 'loading'), /\u2026.* of 3 permits shown$/);
  assert.match(D.countbarHtml(0, 0, 'records', 'loading'), /\u2026 records shown.*Count loading/);
  assert.equal(D.countbarHtml(0, 0, 'permits', 'missing'), 'Count not available');
});

test('a queue chip waits, says when its report failed, and counts again', () => {
  const kept = D.STATE.permits, chip = (reports) => D.queueChipCount(D.reviewTypeDef('needinsp'), 'issued', reports);
  D.STATE.permits = [];
  try {
    assert.equal(chip({issued: good(), issuedInspections: COMING}), '\u2026');
    assert.equal(chip({issued: good(), issuedInspections: FAILED}), '\u2013');
    assert.equal(chip({issued: good(), issuedInspections: good({missingPermits: 1})}), '\u2013');
    assert.equal(chip({issued: good(), issuedInspections: good({ok: false, stale: true})}), '\u2013');
    assert.equal(chip({issued: good(), issuedInspections: good({ok: false, stale: true, loading: true})}), '\u2026');
    assert.equal(chip({issued: good(), issuedInspections: good({loading: true})}), '0');
  } finally { D.STATE.permits = kept; }
});

test('two reports in every pairing of states, for every view that reads two', () => {
  // Sign/Letter reads three (D-106): each pair of them, with the third here.
  const two = D.REVIEW_TYPES.map((v) => v.id).filter((id) => D.viewListSources(id).length > 1);
  assert.deepEqual(Array.from(two).sort(), ['failinsp', 'intake', 'intakeother', 'issue', 'needinfo', 'needinsp', 'nextinsp', 'sign']);
  for (const view of two) for (const [a, first, one] of STATES) for (const [b, second, other] of STATES) {
    const [x, y, z] = D.viewListSources(view), reports = {[x]: first, [y]: second};
    if (z) {
      const pair = (p, q, third) => D.viewWait(view, {[p]: first, [q]: second, [third]: good()});
      const said = ['loading', 'missing'].find((w) => w === one || w === other) || '';
      assert.deepEqual([pair(x, z, y), pair(y, z, x)], [said, said], view + ' third: ' + a + ' + ' + b);
      reports[z] = good();
    }
    // Sign/Letter: either can bring records. The rest need both.
    const order = view === 'sign' ? ['loading', 'missing'] : ['missing', 'loading'];
    const want = order.find((w) => w === one || w === other) || '';
    assert.equal(D.viewWait(view, reports), want, view + ': ' + a + ' + ' + b);
    // "appear here when they arrive" is promised only when it is so.
    const own = D.viewCompleteness(view, reports, NOW).find((e) => e.id === x);
    assert.equal(!!(own && own.note), a === 'coming' && want === 'loading', view + ' note: ' + a + ' + ' + b);
  }
});

test('Metrics says no zero and no "nothing matches" before its report is here', () => {
  const none = {total: 0, ours: 0, applicant: 0, pickup: 0, done: 0, other: 0, unassigned: 0, oursRed: 0, oursYellow: 0, doneBlockedBy: {}, byReviewer: {}, categories: {}};
  const html = (wait) => D.metricsHtml(Object.assign({wait: wait}, none), 'plan');
  assert.match(html(''), /Nothing matches the current review type/);
  for (const wait of ['loading', 'missing']) {
    assert.doesNotMatch(html(wait), /Nothing matches|>0</);
    assert.match(html(wait), wait === 'loading' ? /\u2026/ : /\u2013/);
  }
});

test('the yellow flag keeps what the banner said while a report loads, and drops it once it failed', () => {
  const loading = D.viewCompleteness('sign', {main: COMING, tasks: COMING, issuance: COMING}, NOW);
  assert.deepEqual(Array.from(loading, (x) => x.note), ['The permits appear here when they arrive.', 'Zoning letters may be missing.',
    'Sign permits at issuance may be missing.']);
  const failed = D.viewCompleteness('sign', {main: FAILED, tasks: FAILED, issuance: FAILED}, NOW);
  assert.deepEqual(Array.from(failed, (x) => x.note), ['', '', '']);
  // Never asked for (a page opened from a file): not "still loading" for ever.
  assert.equal(D.viewCompleteness('plan', {main: {ok: false, requested: false}}, NOW)[0].text, 'is not loaded');
});

test('an empty queue whose second report is missing says which one, unless the filters emptied it', () => {
  const kept = D.STATE.reports, f = {rt: 'needinsp', view: D.reviewTypeDef('needinsp'), preset: 'all', revs: [], taskGroups: []};
  D.STATE.reports = {issued: good(), issuedInspections: FAILED};
  try {
    assert.match(D.emptyStateText(f, 0), /^The Issued Permit Inspections report is missing, incomplete or out of date, so permits may be missing here/);
    assert.doesNotMatch(D.emptyStateText(f, 4), /report is missing, incomplete/);
    D.STATE.reports = {issued: good(), issuedInspections: good()};
    assert.doesNotMatch(D.emptyStateText(f, 0), /report is missing, incomplete/);
  } finally { D.STATE.reports = kept; }
});
