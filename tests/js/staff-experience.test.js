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

test('Online Permits warns about the sources its other queue counts need, even on saved no-review startup', () => {
  const reports = {main:good(), issuance:good(), intake:{ok:false, requested:true}};
  for (const view of ['issue', 'noreview', 'intake', 'needinfo', 'intakeother']) {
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
  assert.match(out[0].detail, /Issued permit inspections could not be loaded; it is used for the Needs Inspection/);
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

test('Sign/Letter is incomplete while the Assignments list is missing', () => {
  const out = D.viewCompleteness('sign', {main: good(), tasks: {ok: false, requested: true, message: 'x'}}, NOW);
  assert.deepEqual(Array.from(out.map((x) => x.id)), ['tasks']);
});

test('Collapse all folds every group, later ones too; one opened by hand stays open', () => {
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
  assert.match(folded, /completed inspections/);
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
