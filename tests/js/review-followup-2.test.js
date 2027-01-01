'use strict';
// Second review (2026-11-28) follow-ups. Synthetic values only.
const test = require('node:test'), assert = require('node:assert/strict'), { load } = require('./harness');

test('LM subtask labels follow the configured parent task name, ignoring case', () => {
  const d = load(), permits = new Map();
  d.mergeLandUseRows(permits, [
    { RecordId: 'LNDUSE-2026-90101', ParentTask: 'lm agency verification', Task: 'Fire Review', TaskStatus: 'In Review', IsActive: 'Y', IsComplete: 'N' },
    { RecordId: 'LNDUSE-2026-90101', ParentTask: 'Some Other Process', Task: 'Traffic', TaskStatus: 'In Review', IsActive: 'Y', IsComplete: 'N' }
  ]);
  const labels = permits.get('LNDUSE-2026-90101').lu_tasks.map(t => t.label);
  assert.deepEqual(Array.from(labels), ['lm agency verification › Fire Review', 'Traffic']);
});

test('Historic instructions subject asks for the address when it is blank', () => {
  const d = load(), t = Array.from(d.ALL_EMAIL_TEMPLATES).find(x => x.id === 'studio_dash_historic_instructions');
  const blank = Array.from(d.EMAIL_TEMPLATES).find(x => x.id === 'hist_blank');
  assert.equal(blank.subjectFn({ record_id: 'HIST-2026-1', address: '' }), 'HIST-2026-1');
  assert.equal(t.subjectFn({ record_id: 'HIST-2026-1', address: '' }), 'HIST-2026-1 - [ADDRESS] - Historic or Landmark Application Instructions');
  assert.equal(t.subjectFn({ record_id: 'HIST-2026-1', address: '1 EXAMPLE ST' }), 'HIST-2026-1 - 1 EXAMPLE ST - Historic or Landmark Application Instructions');
});

test('ASCII email folding keeps accented letters as their base letter', () => {
  const d = load();
  assert.equal(d.asciiFold('José Müller — café'), 'Jose Muller - cafe');
  assert.equal(d.asciiFold('“quoted” …'), '"quoted" ...');
});

// Helpers extracted in the 5.58/5.59 maintainability passes.
test('a ready permit files every active track under Permit Ready To Issue', () => {
  const d = load();
  // 5.79 (R1): the issuance verdict is the sub-status, never a bare "ready".
  assert.deepEqual({ ...d.readyAwareFilter({ ready: true }, true, 'Needs Review', 'Under Review') }, { cat: 'Permit Ready To Issue', sub: 'Readiness Not Verified' });
  assert.deepEqual({ ...d.readyAwareFilter({ ready: true }, false, 'Needs Review', 'x') }, { cat: '', sub: '' });
  assert.deepEqual({ ...d.readyAwareFilter({ ready: false }, true, null, null) }, { cat: '', sub: '' });
  assert.deepEqual({ ...d.readyAwareFilter({ ready: false }, true, 'Needs Review', 'Under Review') }, { cat: 'Needs Review', sub: 'Under Review' });
});

test('Land Use status meaning: first rule, known in-progress wording, or unknown', () => {
  const d = load();
  assert.equal(d.landUseStatusMeaning('approved').meaning.cat, 'done');
  const known = d.landUseStatusMeaning('in review');
  assert.equal(known.rule, null); assert.equal(known.meaning.cat, 'needs'); assert.equal(known.known, true);
  const unknown = d.landUseStatusMeaning('zzz synthetic');
  assert.equal(unknown.meaning, null); assert.equal(unknown.known, false);
});

test('untracked personal records appear only in the queues that track them', () => {
  const d = load();
  d.STATE.byId = new Map([['LOADED-2026-1', {}]]);
  d.WORK.personal = Object.assign(Object.create(null), {
    'LOADED-2026-1': { watch: true, followup: '2000-01-01', note: '', doing: false },
    'GONE-2026-2': { watch: true, followup: '', note: '', doing: false },
    'GONE-2026-3': { watch: false, followup: '2000-01-01', note: '', doing: false },
    'GONE-2026-4': { watch: false, followup: '2999-01-01', note: '', doing: false }
  });
  const ids = (bucket, search) => { d.WORK.bucket = bucket; return Array.from(d.workUntrackedIds(search || '')); };
  assert.deepEqual(ids('watch'), ['GONE-2026-2']);
  assert.deepEqual(ids('followup'), ['GONE-2026-3', 'GONE-2026-4']);
  assert.deepEqual(ids('due'), ['GONE-2026-3']);
  assert.deepEqual(ids('action'), []);
  assert.deepEqual(ids('followup', 'gone-2026-4'), ['GONE-2026-4']);
});

test('the empty-state reason is the most specific one', () => {
  const d = load();
  const view = d.reviewTypeDef('plan');
  const f = (extra) => Object.assign({ view, rt: 'plan', preset: 'all', myReviewer: '', landTaskType: '', revs: [] }, extra);
  d.STATE.reports = {}; d.STATE.permits = [];
  assert.match(d.emptyStateText(f()), /until the Active Workflow report loads/);
  d.STATE.reports = { main: { at: new Date() } };
  assert.match(d.emptyStateText(f({ preset: 'mine' })), /Choose your reviewer name/);
  assert.match(d.emptyStateText(f()), /No permits in this report/);
  d.STATE.permits = [{}];
  assert.match(d.emptyStateText(f()), /No permits match this view and your filters/);
  assert.doesNotMatch(d.emptyStateText(f()), /All Views/);
  assert.match(d.emptyStateText(f({ term: 'x' })), /tick All Views/);
  // FND-03: an empty view has nothing to reset.
  // One whose report cannot vouch for it still says that first.
  assert.match(d.emptyStateText(f(), 0), /^The Active Workflow report is missing, incomplete or out of date/);
  d.STATE.reports.main = { at: new Date(), ok: true, loading: false, requested: true, source: 'server', freshness: 'live', via: 'database' };
  assert.match(d.emptyStateText(f(), 0), /^No permits are in this view now\.$/);
  assert.match(d.emptyStateText(f(), 3), /Reset Filters/);
  // An old copy cannot say that there are none now.
  d.STATE.reports.main.at = new Date(Date.now() - 72 * 3600 * 1000);
  assert.match(d.emptyStateText(f(), 0), /^No permits are in the copy shown, but some may be missing: Active Workflow was last loaded .* Refresh Data to check again\.$/);
  // Contacts that did not load take no permit off a list.
  const main = Object.assign(d.STATE.reports.main, { at: new Date() });
  d.STATE.reports = { issued: Object.assign({}, main, { at: new Date(), schema: 9 }), issuedContacts: { ok: false, loading: false, requested: true } };
  assert.match(d.emptyStateText(f({ view: d.reviewTypeDef('issued'), rt: 'issued' }), 0), /^No permits are in this view now\.$/);
  d.STATE.reports = { main };
  // 7.92: a queue by person, while nobody reported who has the review.
  const p = d.makePermit('BLDRES-2026-88010'); p.has_plan = true;
  d.mergeRow(p, {PlanReview_STATUS: 'Assigned for Review', PlanReview_ACTION_BY_NAME_FML: 'Pat Reviewer'});
  d.STATE.permits = [p]; d.STATE.today = new Date(2026, 10, 20);
  const own = {track: 'plan', myReviewer: 'Pat Reviewer'};
  for (const preset of ['mine', 'unassigned']) assert.match(d.emptyStateText(f(Object.assign({preset}, own))), /not reported or not certain for 1 permit in this view/);
  p.identity_conflicts = [{source: 'tasks', keptFrom: 'main'}];
  assert.match(d.emptyStateText(f(Object.assign({preset: 'mine'}, own))), /not certain for 1 permit/);
  p.identity_conflicts = [];
  assert.match(d.emptyStateText(f(own)), /match this view and your filters/);
  p.wf_tasks = [{id: 'Plan Review', task: 'Plan Review', active: true, complete: false, assignedTo: 'Sam Test', actionBy: '', status: ''}];
  assert.match(d.emptyStateText(f(Object.assign({preset: 'mine'}, own))), /match this view and your filters/);
  d.STATE.reports.landuse = { at: new Date() };
  assert.match(d.emptyStateText(f({ taskGroups: [], view: d.reviewTypeDef('lu'), rt: 'lu', track: 'lu' })), /^No records match/);
});

test('missing Land Use flags are each reported once', () => {
  const d = load(), out = [];
  d.checkMissingFlags({ activityKnown: false, completionKnown: false }, (kind, t, detail) => out.push(detail));
  assert.equal(out.length, 2);
  out.length = 0; d.checkMissingFlags({ activityKnown: true, completionKnown: true }, () => out.push(1));
  assert.equal(out.length, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(d.WORK_ACTIONS, 'toString'), false);
});
