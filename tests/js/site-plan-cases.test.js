"use strict";
// DV4 decision verification, page stages: Site Plan Review. The answer the
// real LAND_USE_LIVE_SQL returns for the synthetic cases
// (tests/fixtures/site_plan_cases_answer.xml; tools/make_site_plan_cases.py,
// checked by tests/test_site_plan_cases.py) goes through the page's reader,
// merge, task list, LM Agency Verification readiness, ages and filters on a
// fixed clock (Wednesday 18 March 2099), and each record must show what was
// written by hand for its case. Rows are shuffled, repeated and respelled
// per seed. A failure names the stage, the case and the seed.
// Replay: SITE_PLAN_CASE=P04 SITE_PLAN_CASE_SEED=7 node --test tests/js/site-plan-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const ANSWER = fs.readFileSync(path.join(__dirname, '../fixtures/site_plan_cases_answer.xml'), 'utf8');
const COPY = fs.readFileSync(path.join(__dirname, '../fixtures/site_plan_cases_copy.xml'), 'utf8');
const DOC = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/site_plan_cases.json'), 'utf8'));
const ONLY = process.env.SITE_PLAN_CASE || '';
const CASES = DOC.cases.filter(c => (!ONLY || c.id === ONLY) && !c.expect.refused);
const SEEDS = [0, 1, 2, 3, 4, 5].concat(process.env.SITE_PLAN_CASE_SEED ? [Number(process.env.SITE_PLAN_CASE_SEED)] : []);
const TODAY = new Date(2099, 2, 18, 9, 0, 0);

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(TODAY);
  return D;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rowsOf = text => text.split('\n').filter(l => l.startsWith('<Details '));
function withRows(text, rows) {
  const head = text.split('\n').filter(l => !l.startsWith('<Details ') && !l.startsWith('</Details_Collection>'));
  const tail = text.split('\n').find(l => l.startsWith('</Details_Collection>'));
  return head.join('\n') + '\n' + rows.join('\n') + '\n' + tail + '\n';
}
// Shuffled; some rows repeated (the same task key: one task); flags and
// task names respelled as the database still compares them.
// names: respell the parent task's name too. The Task Type list offers each
// spelling as its own choice (exact names, buildLandTaskOptions), so the
// filter stage keeps Accela's spelling; readiness compares ignoring case.
const PADS = [' ', '&#9;', '&#10;', '&#13;&#10;'];   // DV7: a space, a tab, a line break or CRLF
const pad = (r) => PADS[Math.floor(r() * PADS.length)];

function variant(seed, names = true, answer = ANSWER) {
  if (!seed) return answer;
  const r = rng(seed);
  let rows = rowsOf(answer).map(l => r() < 0.3 ? l.replace(/Det_IsComplete="Y"/, 'Det_IsComplete="y"') : l)
    .map(l => r() < 0.3 && names ? l.replace(/Det_Task="LM Agency Verification"/, 'Det_Task="LM AGENCY VERIFICATION' + pad(r) + '"') : l);
  rows = rows.concat(rows.filter(() => r() < 0.15));
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return withRows(answer, rows);
}
const plain = v => JSON.parse(JSON.stringify(v));
const norm = s => s.replace(/\s+/g, ' ').trim().toLowerCase();

function run(D, text) {
  const permits = new Map();
  D.mergeLandUseRows(permits, D.parseLandUseXml(text));
  const records = Array.from(permits.values()), out = new Map();
  permits.forEach(p => {
    const tasks = D.tasksFor(p, 'lu'), ready = D.landUseReadiness(p);
    const lm = ready.ready ? 'ready' : ready.remainingId ? 'one' : ready.check ? 'check' : ready.parentId ? 'progress' : null;
    out.set(['MADISON', p.accela_id1 || '', p.accela_id2 || '', p.accela_id3 || ''].join('/'), {p, tasks, ready, lm,
      inView: D.permitInReviewType(p, 'lu', records, TODAY)});
  });
  return {out, permits, records};
}
const keyOf = c => c.key.join('/');
function byRecord(got, c) {
  for (const g of got.out.values()) if (g.p.record_id === c.record) return g;
  return null;
}

function compare(D, got, cases) {
  for (const c of cases || CASES) {
    const e = c.expect, g = byRecord(got, c), where = c.id + ' (' + c.title + ')';
    if (!e.listed) { if (g && g.inView) return 'reader: ' + where + ' is listed but should not be'; continue; }
    if (!g || g.inView === !!e.bare) return 'reader: ' + where + (e.bare ? ' has a task to show' : ' is missing from Site Plan');
    const shown = g.tasks.map(t => norm(t.label)).sort();
    if (JSON.stringify(shown) !== JSON.stringify(e.shown.map(norm).sort())) return 'tasks: ' + where + ' shows ' + JSON.stringify(shown);
    if (g.lm !== e.lm) return 'readiness: ' + where + ' is ' + g.lm + ', expected ' + e.lm + ' ' + JSON.stringify(plain(g.ready.problems));
    if (e.lm && (g.ready.total !== e.total || g.ready.completed !== e.completed)) return 'readiness-count: ' + where + ' ' + g.ready.completed + '/' + g.ready.total;
    if (g.ready.waiting !== !!e.waiting) return 'waiting: ' + where + ' is ' + g.ready.waiting;
    const top = D.defaultTask(g.p, 'lu'), row = top && D.taskStatusText('lu', top.status, top.sub);
    if (e.row && row !== e.row) return 'row: ' + where + ' reads ' + JSON.stringify(row);
    if (top && (top.cat === 'Revisions Needed' && /^lm agency verification$/i.test(top.label.trim())) !== !!e.waiting) return 'card: ' + where + ' is ' + top.cat;
    if ((g.ready.remaining || null) !== e.remaining) return 'remaining: ' + where + ' ' + JSON.stringify(g.ready.remaining);
    // The words staff read, without the markup: the row's tag, Full Details.
    const words = detail => D.landUseReadyHtml(g.p, detail).replace(/ title="[^"]*"/g, '').replace(/<[^>]*>/g, ' ')
      .replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
    const tag = words(false), full = words(true);
    if (e.tag && tag !== e.tag) return 'tag: ' + where + ' reads ' + JSON.stringify(tag);
    for (const line of e.says || []) if (!full.includes(line)) return 'details: ' + where + ' lacks ' + JSON.stringify(line) + ' in ' + JSON.stringify(full);
    for (const line of e.never || []) if ((tag + ' ' + full).includes(line)) return 'words: ' + where + ' must not say ' + JSON.stringify(line);
    for (const [label, days] of Object.entries(e.ages)) {
      const t = g.tasks.find(x => norm(x.label) === norm(label));
      if (!t || t.days !== days) return 'age: ' + where + ' ' + label + ' is ' + (t && t.days) + ', expected ' + days;
    }
    for (const t of g.tasks) {
      const state = D.ageUrgency(t.days, D.thresholdsFor(t.cat, t.sub, 'lu')).state;
      if (state === 'warn' || state === 'alert') return 'age-warning: ' + where + ' ' + t.label + ' is flagged ' + state + ' (Site Plan has no limits yet)';
    }
  }
  return null;
}

// The filter the controls build (readFilters, 80-filtering.js) for these
// choices; the browser scenario sets the real controls.
function filterOf(D, choice) {
  const view = D.REVIEW_TYPES.find(v => v.id === 'lu'), preset = choice.preset || 'all';
  const revs = choice.revs || [], groups = choice.groups || [], taskType = choice.taskType || '';
  return {view, track: 'lu', rt: 'lu', preset, myReviewer: '', revs, taskGroups: groups, recordGroups: [],
    landTaskType: taskType, cats: [], needSubs: [],
    openTasksOnly: !!(taskType || revs.length || groups.length || ['mine', 'unassigned', 'ready'].includes(preset))};
}

test('DV4: every case shows its hand-written tasks, LM verdict, remaining agency and ages, for every seed', () => {
  for (const seed of SEEDS) {
    const D = domain(), problem = compare(D, run(D, variant(seed)));
    assert.equal(problem, null, 'stage ' + problem + ', seed ' + seed + '; replay: SITE_PLAN_CASE_SEED=' + seed);
  }
});

test('DV4: task, staff, department and LM queue filters match the same open task', () => {
  for (const seed of SEEDS) {
    const D = domain(), got = run(D, variant(seed, false));
    for (const f of DOC.filters.filter(x => !ONLY || x.case === ONLY)) {
      const c = DOC.cases.find(x => x.id === f.case), g = byRecord(got, c);
      const kept = D.filteredTasks(filterOf(D, f.filter), g.p, g.tasks).map(t => norm(t.label)).sort();
      assert.deepEqual(plain(kept), f.tasks.map(norm).sort(), 'stage filter ' + f.id + ' (' + f.title + '), seed ' + seed);
    }
  }
});

// D-44, D-41: Check LM Workflow lists what it counts. A record it counts that
// has no task to show is listed only there, and not once a filter asks for a task.
test('DV4: a record with no task to show is listed in Check LM Workflow only', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, ANSWER), bare = CASES.filter(c => c.expect.bare).map(c => c.id);
  assert.deepEqual(bare, ['P21', 'P22', 'P23', 'P24', 'P25', 'P26', 'P27', 'R08']);
  const lists = (choice) => CASES.filter(c => c.expect.listed).filter(c => { const g = byRecord(got, c), f = filterOf(D, choice);
    return D.filteredTasks(f, g.p, g.tasks).length > 0 || D.listedWithoutTask(f, g.p, g.tasks); }).map(c => c.id).sort();
  assert.deepEqual(plain(lists({preset: 'lmcheck'})), CASES.filter(c => c.expect.lm === 'check').map(c => c.id).sort());
  // Every other queue leaves both out.
  for (const preset of ['all', 'ready', 'lmone', 'unassigned', 'applicant', 'mine', 'overdue'])
    assert.deepEqual(plain(lists({preset})).filter(id => bare.includes(id)), [], preset);
  // Each filter that asks for a task drops them, whatever it asks for: there
  // is no task on them to match, not even their own agency's or assignee's.
  const all = lists({preset: 'lmcheck'}), dropped = (extra, choice) => {
    const f0 = Object.assign(filterOf(D, Object.assign({preset: 'lmcheck'}, choice)), extra);
    return bare.filter(id => { const g = byRecord(got, CASES.find(c => c.id === id)); return !D.listedWithoutTask(f0, g.p, g.tasks); }); };
  assert.equal(all.length, CASES.filter(c => c.expect.lm === 'check').length);
  assert.deepEqual(dropped({}, {}), []);
  assert.deepEqual(dropped({}, {revs: ['Sam Test']}), bare, 'staff');
  assert.deepEqual(dropped({}, {groups: ['Traffic Engineering']}), bare, 'department');
  assert.deepEqual(dropped({}, {taskType: 'LM Agency Verification'}), bare, 'task type');
  assert.deepEqual(dropped({cats: ['Needs Review']}, {}), bare, 'card');
  assert.deepEqual(dropped({needSubs: ['Under Review']}, {}), bare, 'card detail');
});

test('D-68: a record with no task to show names the open task and its status; every other record keeps its words', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, ANSWER);
  for (const c of CASES.filter(c => c.expect.listed)) {
    const g = byRecord(got, c), html = D.reviewsTableHtml(g.p, 'lu'), clock = D.recordClock(g.p, 'lu');
    if (!c.expect.none) {
      assert.doesNotMatch(html + clock.from, /No review in progress|No open review tasks|open tasks? (is|are) marked/, c.id);
      continue;
    }
    assert.equal(html.replace(/<[^>]*>/g, ''), c.expect.none[0], c.id);
    // Days and date are the opening's, as before.
    assert.deepEqual([clock.from, clock.days, clock.date], ['the date it was opened, 03/02/2099 (' + c.expect.none[1] + ')', 12, '03/02/2099'], c.id);
  }
  assert.equal(CASES.filter(c => c.expect.none).length, CASES.filter(c => c.expect.bare).length);
});

test('a record whose only open task has no name never says that it has no open tasks', () => {
  if (ONLY) return;
  const D = domain(), g = byRecord(run(D, ANSWER), CASES.find(c => c.id === 'P21'));
  const says = () => [D.reviewsTableHtml(g.p, 'lu'), D.drawerHtml(g.p, 'landuse')];
  g.p.lu_tasks = []; g.p.lu_missing_task = true; D.STATE.rowAges = null;
  assert.equal(D.landUseReadiness(g.p).flag, 'unnamed');
  says().forEach(h => { assert.match(h, /a task without a name, which cannot be shown here/); assert.doesNotMatch(h, /No Open Review/); });
  assert.match(says()[1], /<dt>Status<\/dt><dd><strong>Incomplete</);
  // Beside an open task marked Withdrawn: that one alone does not sum it up.
  const q = byRecord(run(D, ANSWER), CASES.find(c => c.id === 'P21')).p;
  assert.ok(D.landUseNoTaskWords(q));
  q.lu_missing_task = true;
  assert.equal(D.landUseNoTaskWords(q), null);
  assert.doesNotMatch(D.reviewsTableHtml(q, 'lu') + D.drawerHtml(q, 'landuse'), /No review in progress|No Open Review/);
  g.p.lu_missing_task = false;
  says().forEach(h => assert.match(h, /No open review tasks/));
});

test('D-68: the sentence is escaped, and a finished task, a closed record or an unknown flag claims nothing', () => {
  if (ONLY) return;
  const D = domain(), g = byRecord(run(D, ANSWER), CASES.find(c => c.id === 'P21')), t = g.p.lu_tasks[0];
  const agency = byRecord(run(D, ANSWER), CASES.find(c => c.id === 'R08')).p;
  agency.lu_tasks.find(x => x.task === 'Traffic Engineering').task = 'Traffic <b>1</b>';
  assert.match(D.reviewsTableHtml(agency, 'lu'), /No review in progress\. Traffic &lt;b&gt;1&lt;\/b&gt; is still open in Accela, marked Not Required\./);
  // A finished task has a row of its own, so the record has a task to show.
  const both = byRecord(run(D, ANSWER), CASES.find(c => c.id === 'P22')).p, done = both.lu_tasks.find(x => x.task === 'Traffic Engineering');
  done.active = false; done.complete = true;
  assert.equal(D.landUseNoTaskWords(both), null);
  assert.match(D.reviewsTableHtml(both, 'lu'), /<table[\s\S]*Traffic Engineering/);
  const general = change => { const kept = Object.assign({}, t), status = g.p.lu_record_status; change();
    assert.match(D.reviewsTableHtml(g.p, 'lu'), /No open review tasks\./); assert.equal(D.landUseNoTaskWords(g.p), null);
    Object.assign(t, kept); g.p.lu_record_status = status; };
  general(() => { t.activityKnown = false; t.active = false; });
  general(() => { t.completionKnown = false; });
  general(() => { g.p.lu_record_status = 'Closed'; });
  assert.ok(D.landUseNoTaskWords(g.p), 'restored');
  t.active = false; t.complete = true;   // everything finished
  assert.equal(D.landUseNoTaskWords(g.p), null);
  assert.doesNotMatch(D.reviewsTableHtml(g.p, 'lu'), /No review in progress/);
});

test('DV4: only Site Plan lists a record without a task, and the queue says which', () => {
  const D = domain();
  assert.deepEqual(plain(D.REVIEW_TYPES.filter(v => v.listsWithoutTask).map(v => v.id)), ['lu']);
  for (const v of D.REVIEW_TYPES) assert.deepEqual(plain(D.viewDeclarationProblems(v)), [], v.id);
});

test('DV4: tasks keep the order of the answer, and the verdict does not depend on it', () => {
  const D = domain(), got = run(D, ANSWER);
  for (const c of CASES.filter(x => x.expect.order)) {
    assert.deepEqual(plain(byRecord(got, c).tasks.map(t => t.label)), c.expect.order, 'stage order: ' + c.id + ' (' + c.title + ')');
  }
  // The verdict under every shuffled order is the first test above.
});

// The daily copy (LAND_USE_SQL) is what staff see when the live query fails:
// a day behind, so it may disagree with the live answer. Each answer must
// show its own rows; the task keys must agree, or change tracking would
// report every task as new when the source switches.
test('DV4: the daily copy shows yesterday where the live answer has changed, under the same task keys', () => {
  // P11 is not in the copy fixture (NOT_IN_COPY in the generator).
  const cases = CASES.filter(c => c.id !== 'P11').map(c => c.copy ? Object.assign({}, c, {expect: c.copy.expect}) : c);
  for (const seed of SEEDS) {
    const D = domain(), problem = compare(D, run(D, variant(seed, true, COPY)), cases);
    assert.equal(problem, null, 'copy stage ' + problem + ', seed ' + seed);
  }
  const livePage = domain(), copyPage = domain(), live = run(livePage, ANSWER), copy = run(copyPage, COPY);
  let same = 0;
  for (const c of CASES) {
    const a = byRecord(live, c), b = byRecord(copy, c);
    if (!a || !b || c.copy) continue;
    // D-20: in the same order, so the same task is shown with the same age.
    assert.deepEqual(plain(b.tasks.map(t => t.key)), plain(a.tasks.map(t => t.key)), c.id);
    const shown = (D, g) => { const t = D.defaultTask(g.p, 'lu'), k = D.recordClock(g.p, 'lu'); return [t && t.key, k.days, k.date, k.label]; };
    assert.deepEqual(plain(shown(copyPage, b)), plain(shown(livePage, a)), c.id + ' shown task and age');
    same++;
  }
  if (!ONLY) assert.ok(same > 25, 'records compared: ' + same);
  const verdict = (got, id) => { const g = byRecord(got, DOC.cases.find(c => c.id === id)); return g && g.inView ? g.lm : 'not listed'; };
  if (!ONLY) assert.deepEqual(['C01', 'C02', 'C03', 'C04'].map(id => [verdict(live, id), verdict(copy, id)]),
    [['ready', 'one'], ['one', 'ready'], ['not listed', null], [null, 'not listed']]);
  // Only the live answer may be called current, so a verdict from the copy
  // is worded "in the loaded copy".
  const D = domain(), now = new Date(TODAY), meta = {ok: true, at: now, source: 'server', via: 'database'};
  assert.equal(D.landSourceCurrent(Object.assign({freshness: 'live'}, meta), now), true);
  assert.equal(D.landSourceCurrent(Object.assign({freshness: 'unknown'}, meta), now), false);
});

test('DV4: the LM counts are records, one per verdict, and never count a check as ready', () => {
  if (ONLY) return;
  const D = domain(), got = run(D, ANSWER), readiness = new Map();
  got.permits.forEach(p => readiness.set(p.record_id, D.landUseReadiness(p)));
  const listed = CASES.filter(c => c.expect.listed);
  const n = v => listed.filter(c => c.expect.lm === v).length;
  assert.deepEqual(plain(D.landReadyCounts(readiness)), {ready: n('ready'), check: n('check'), one: n('one')});
});

test('DV4: one changed synthetic fact fails with its case, and restoring it passes', () => {
  if (ONLY) return;
  const p01 = DOC.cases.find(c => c.id === 'P01');
  // One of P01's subtasks loses its completion flag: no longer ready.
  const lines = rowsOf(ANSWER), i = lines.findIndex(l => l.includes(p01.record) && l.includes('Det_Task="Fire Prevention"'));
  const changed = lines.slice(); changed[i] = changed[i].replace('Det_IsComplete="Y"', 'Det_IsComplete="N"').replace('Det_IsActive="N"', 'Det_IsActive="Y"');
  let D = domain();
  assert.match(compare(D, run(D, withRows(ANSWER, changed))), /^readiness: P01 /);
  D = domain();
  assert.equal(compare(D, run(D, ANSWER)), null, 'restored');
});

test('DV4: a paired swap of the remaining subtask moves One Agency Remaining with it', () => {
  if (ONLY) return;
  // P02 and P03 swap Traffic Engineering's flags: P02 then has no open
  // subtask left (ready), and P03 has one left (Zoning Office).
  const [a, b] = ['P02', 'P03'].map(id => DOC.cases.find(c => c.id === id));
  const flags = (l) => l.match(/Det_IsActive="[^"]*" Det_IsComplete="[^"]*"/)[0];
  const lines = rowsOf(ANSWER);
  const ia = lines.findIndex(l => l.includes(a.record) && l.includes('Det_Task="Traffic Engineering"'));
  const ib = lines.findIndex(l => l.includes(b.record) && l.includes('Det_Task="Traffic Engineering"'));
  const done = 'Det_IsActive="N" Det_IsComplete="Y"', fa = flags(lines[ia]), fb = flags(lines[ib]);
  assert.equal(fa, fb, 'both open before the swap');
  const swapped = lines.slice(); swapped[ia] = swapped[ia].replace(fa, done);
  const D = domain(), got = run(D, withRows(ANSWER, swapped));
  assert.equal(byRecord(got, a).lm, 'ready', 'P02 with nothing left');
  const swapped2 = lines.slice(); swapped2[ib] = swapped2[ib].replace(fb, done);
  const g3 = byRecord(run(domain(), withRows(ANSWER, swapped2)), b);
  assert.equal(g3.lm, 'one'); assert.equal(g3.ready.remaining, 'Zoning Office');
});

test('DV4: as many tasks without a name as with one is a changed layout, refused whole', () => {
  for (const c of DOC.cases.filter(x => x.expect.refused && (!ONLY || x.id === ONLY))) {
    assert.throws(() => domain().parseLandUseXml(c.answer), /missing their task name/, c.id);
  }
});

// TRIAL-118: named and unnamed rows, and whether the answer is used. The server
// has the same table (tests/test_land_use_database.py).
const UNNAMED = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/land_use_unnamed.json'), 'utf8')), LIMITS = UNNAMED.answers;
test('TRIAL-118: a blank task name reads the same on the page and the server', () => {
  const D = domain();
  for (const [list, used] of [[UNNAMED.blank, false], [UNNAMED.named, true]]) for (const name of list) {
    const text = '<Report xmlns="LandUseActiveWorkflowTasks"><Details RecordId="LNDUSE-2099-1" Task="Planning Review"/><Details RecordId="LNDUSE-2099-9" Task="' +
      name.replace(/\t/g, '&#9;') + '"/></Report>';
    if (used) assert.equal(D.parseLandUseXml(text).length, 2, JSON.stringify(name));
    else assert.throws(() => D.parseLandUseXml(text), /missing their task name/, JSON.stringify(name));
  }
});
test('TRIAL-118: how many tasks without a name still leave the answer usable', () => {
  const D = domain();
  for (const [named, unnamed, used] of LIMITS) {
    const rows = [];
    for (let i = 0; i < named + unnamed; i++) rows.push('<Details RecordId="LNDUSE-2099-' + (i + 1) + '" Task="' + (i < named ? 'Planning Review' : i % 2 ? ' ' : '') + '" IsActive="Y" IsComplete="N"/>');
    const text = '<Report xmlns="LandUseActiveWorkflowTasks">' + rows.join('') + '</Report>', where = named + ' named, ' + unnamed + ' unnamed';
    if (!used) { assert.throws(() => D.parseLandUseXml(text), /missing their task name/, where); continue; }
    const permits = new Map(), merged = D.mergeLandUseRows(permits, D.parseLandUseXml(text));
    assert.equal(permits.size, named + unnamed, where);
    assert.equal(merged.unnamedRecords || 0, unnamed, where);
    const lost = Array.from(permits.values()).filter(p => p.lu_missing_task);
    assert.equal(lost.length, unnamed, where);
    lost.forEach(p => { const r = D.landUseReadiness(p); assert.equal(r.check, true); assert.equal(r.ready, false); assert.equal(r.remainingId, ''); });
  }
});

test('TRIAL-118: a closed record is not counted, and a repeated row is one gap', () => {
  const D = domain(), row = more => Object.assign({RecordId: 'LNDUSE-2099-1', Task: '', IsActive: 'Y', IsComplete: 'N'}, more);
  assert.equal(D.mergeLandUseRows(new Map(), [row({RecordStatus: 'Closed'})]).unnamedRecords, undefined);
  assert.equal(D.mergeLandUseRows(new Map(), [row(), row(), row({RecordId: 'LNDUSE-2099-2'})]).unnamedRecords, 2);
});

test('TRIAL-118: the flag beside the count says how many records, for Site Plan only', () => {
  const D = domain(), now = new Date(), live = more => Object.assign({ok: true, loading: false, requested: true, at: now, source: 'server', freshness: 'live', schema: 1}, more);
  const say = more => plain(D.viewCompleteness('lu', {landuse: live(more), siteApprovals: live()}, now)).map(x => x.text);
  assert.deepEqual(say({}), []);
  assert.deepEqual(say({unnamedRecords: 1}), ['has a task without a name on 1 record']);
  assert.deepEqual(say({unnamedRecords: 2}), ['has a task without a name on 2 records']);
  assert.equal(say({unnamedRecords: 2, ok: false, stale: true, message: 'x'}).some(t => /without a name/.test(t)), false, 'a failed refresh says that instead');
  // Full Details of the other records do not repeat it; their own say it (P12).
  const W = load({document: {readyState: 'loading', addEventListener() {}, querySelector: () => ({value: 'lu'})}});
  W.STATE.reports = {landuse: live({unnamedRecords: 2})};
  const permits = new Map(); W.mergeLandUseRows(permits, [{RecordId: 'LNDUSE-2099-1', Task: 'Planning Review', IsActive: 'Y', IsComplete: 'N'}]);
  assert.equal(W.drawerWarningsHtml(permits.get('LNDUSE-2099-1')), '');
  assert.equal(D.viewCompleteness('plan', {main: live(), landuse: live({unnamedRecords: 2})}, now).some(x => /without a name/.test(x.text)), false);
});

test('DV4: a respelled task name is its own Task Type choice (explained difference)', () => {
  if (ONLY) return;
  const f01 = DOC.cases.find(c => c.id === 'F01');
  const lines = rowsOf(ANSWER).map(l => l.includes(f01.record) ? l.replace('Det_Task="LM Agency Verification"', 'Det_Task="LM AGENCY VERIFICATION"') : l);
  const D = domain(), g = byRecord(run(D, withRows(ANSWER, lines)), f01);
  const kept = name => D.filteredTasks(filterOf(D, {taskType: name}), g.p, g.tasks).map(t => norm(t.label)).sort();
  assert.deepEqual(plain(kept('LM Agency Verification')), ['lm agency verification › traffic engineering']);
  assert.deepEqual(plain(kept('LM AGENCY VERIFICATION')), ['lm agency verification', 'lm agency verification › traffic engineering']);
  assert.equal(byRecord(run(domain(), withRows(ANSWER, lines)), f01).lm, 'one', 'readiness still finds the parent');
});

test('DV4: a foreign or unreadable answer is refused, not read', () => {
  if (ONLY) return;
  const D = domain();
  assert.throws(() => D.parseLandUseXml(ANSWER.replace(/Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks/g, 'Other').replace(/Name="Land Use Active Workflow Tasks"/, 'Name="Other"')));
  assert.throws(() => D.parseLandUseXml(ANSWER.slice(0, ANSWER.length / 2)));
});

// D-18, page only: the queries never return a parent that is no longer
// active, but a loaded report file can. Finished and moved on is no flag;
// with an agency open again, that row is the proof that the parent finished.
test('DV4: a loaded file with a finished, inactive LM parent is flagged only when an agency is open', () => {
  const LM = 'LM Agency Verification', base = {RecordId: 'LNDUSE-2099-00900', RecordOpenDate: '2099-03-02', RecordStatus: 'In Review', DateStatus: '2099-03-16'};
  const parent = Object.assign({}, base, {Task: LM, IsActive: 'N', IsComplete: 'Y', TaskStatus: 'Approved'});
  const agency = (active, complete) => Object.assign({}, base, {Task: 'Traffic Engineering', ParentTask: LM, IsActive: active, IsComplete: complete, TaskStatus: 'In Review'});
  const read = rows => { const D = domain(), permits = new Map(); D.mergeLandUseRows(permits, rows);
    const p = permits.get(base.RecordId); return {r: D.landUseReadiness(p), html: D.landUseReadyHtml(p, false)}; };
  const done = read([parent, agency('N', 'Y')]);
  assert.equal(done.r.flag, ''); assert.equal(done.r.check, false); assert.equal(done.r.ready, false); assert.equal(done.html, '');
  const open = read([parent, agency('Y', 'N')]);
  assert.equal(open.r.check, true); assert.equal(open.r.ready, false);
  assert.match(open.html, />LM agency open, parent finished</);
});

// D-17: Full Details' "Agencies Remaining" is the readiness answer's total less
// its completed, whatever the window lists. Each agency: name, status, active,
// complete. Expected by hand: the number, the names said beside it (none when
// every one has a row), the heading over the rows with their count, the rows.
test('DV4: Agencies Remaining counts and names every agency not complete, with a row or without', () => {
  const FP = 'Fire Prevention', TE = 'Traffic Engineering', open = [TE, 'In Review', 'Y', 'N'];
  const OPEN = 'Open Agencies Under LM Agency Verification';
  for (const [title, agencies, number, names, heading, rows] of [
    ['set aside beside open', [[FP, 'Withdrawn', 'Y', 'N'], open], '2 of 2', FP + ' (Withdrawn), ' + TE, OPEN + ' (1)', [TE]],
    ['Closed beside open', [[FP, 'Closed', 'Y', 'N'], open], '2 of 2', FP + ' (Closed), ' + TE, OPEN + ' (1)', [TE]],
    ['never activated beside open (D-140)', [[FP, '', 'N', 'N'], open], '1 of 1', '', OPEN + ' (1)', [TE]],
    ['inactive with a status beside open', [[FP, 'In Review', 'N', 'N'], open], '2 of 2', FP + ' (In Review), ' + TE, OPEN + ' (1)', [TE]],
    ['completion not reported', [[FP, 'Approved', 'N', 'Y'], [TE, 'In Review', 'Y', '']], '1 of 2', '', OPEN + ' (1)', [TE]],
    ['set aside, completion not reported', [[FP, 'Not Required', 'Y', ''], open], '2 of 2', FP + ' (Not Required), ' + TE, OPEN + ' (1)', [TE]],
    ['set aside and complete', [[FP, 'Not Required', 'N', 'Y'], open], '1 of 2', '', OPEN + ' (1)', [TE]],
    ['all complete', [[FP, 'Approved', 'N', 'Y'], [TE, 'Approved', 'N', 'Y']], null],
    ['only set-aside left', [[FP, 'Withdrawn', 'Y', 'N'], [TE, 'Not Required', 'N', 'N'], ['Zoning Office', 'Approved', 'N', 'Y']],
      '2 of 3', FP + ' (Withdrawn), ' + TE + ' (Not Required)', null]]) {
    const D = domain(), permits = new Map();
    const row = (task, status, active, complete, parent) => ({RecordId: 'LNDUSE-2099-00922', RecordType: 'Site Plan Review', RecordStatus: 'In Review',
      ParentTask: parent || '', Task: task, TaskStatus: status, IsActive: active, IsComplete: complete, DateStatus: '2099-03-11T00:00:00'});
    D.mergeLandUseRows(permits, [row('LM Agency Verification', 'In Review', 'Y', 'N')].concat(agencies.map(a => row(...a, 'LM Agency Verification'))));
    const html = D.drawerHtml(permits.get('LNDUSE-2099-00922'), 'lu'), cell = /<dt>Agencies Remaining<\/dt><dd>(.*?)<\/dd>/.exec(html);
    if (number === null) { assert.equal(cell, null, title); assert.match(html, /LM Agency Verification ready to advance/, title); continue; }
    assert.ok(cell, title);
    assert.equal(cell[1], '<strong>' + number + '</strong>' + (names ? '<span class="rd-sub">' + names + '</span>' : ''), title);
    // The same answer as the sentence beside it.
    const done = /(\d+) of (\d+) reported subtasks/.exec(html), n = number.split(' of ').map(Number);
    assert.deepEqual([n[1] - n[0], n[1]], [Number(done[1]), Number(done[2])], title);
    const table = /<section class="dr-reviews" aria-label="[^"]* Under [^"]*"><h3 class="dr-sec">(.*?)<\/h3>([\s\S]*?)<\/section>/.exec(html);
    if (!heading) { assert.equal(table, null, title); assert.match(html, /<h3 class="dr-sec">Other Open Tasks \(1\)<\/h3>/, title); continue; }
    assert.equal(table[1], heading, title);
    assert.deepEqual(Array.from(table[2].matchAll(/<th scope="row">([^<]*)/g), m => m[1]), rows, title);
  }
});

// D-138, D-139: what the registered query does not return (a task whose
// activity is unknown, a record already closed), and the words in Full Details.
test('D-138: waiting is never said of a record with unknown work, and the traffic steps are named in Full Details', () => {
  const row = (task, status, active, complete, parent, more) => Object.assign({RecordId: 'LNDUSE-2099-00923', RecordType: 'Site Plan Review',
    RecordStatus: 'In Review', ParentTask: parent || '', Task: task, TaskStatus: status, IsActive: active, IsComplete: complete}, more);
  const LM = 'LM Agency Verification', ask = "Add'l Info Req'd", STEP = LM + '>Traffic Engineering Review';
  const base = [row(LM, 'Ready to Review', 'Y', 'N'), row('Traffic Engineering Review', ask, 'Y', 'N', LM)];
  const made = rows => { const D = domain(), m = new Map(); D.mergeLandUseRows(m, rows); const p = m.get('LNDUSE-2099-00923'); return {D, p, r: D.landUseReadiness(p)}; };
  assert.equal(made(base).r.waiting, true);
  for (const [why, extra] of [['activity unknown', row('Planning Review', ask, '', 'N')], ['completion unknown', row('Planning Review', ask, 'Y', '')],
    ['no status', row('Planning Review', '', 'Y', 'N')], ['no name', row('', ask, 'Y', 'N')],
    ['a second agency with no flags', row('Fire Prevention', ask, '', '', LM)]]) assert.equal(made(base.concat(extra)).r.waiting, false, why);
  // V's review of 8.03: a missing flag proves nothing, whatever the status says.
  for (const [why, extra] of [['Withdrawn, no flags', row('Planning Review', 'Withdrawn', '', '')], ['inactive, completion unknown', row('Planning Review', ask, 'N', '')],
    ['an agency with no status and completion unknown', row('Parks Division', '', 'N', '', LM)],
    ['an agency somebody acted on', row('Parks Division', '', 'N', 'N', LM, {ActionBy: 'Sam Test'})],
    ['an agency with a comment', row('Parks Division', '', 'N', 'N', LM, {Comments: 'Synthetic note'})],
    ['a traffic step with its approver', row('Electrical Review', 'Approved', 'Y', 'N', STEP, {ActionBy: 'Sam Test'})]]) {
    const on = made(base.concat(extra)); assert.equal(on.r.waiting, false, why);
    if (extra.ParentTask !== LM) continue;
    const done = made([base[0], row('Fire Prevention', 'Approved', 'N', 'Y', LM), extra]);
    assert.deepEqual([done.r.ready, done.r.check, done.r.total, done.r.completed], [false, true, 2, 1], why);
  }
  assert.equal(made([row(LM, 'Revision Received', 'Y', 'N'), base[1]]).r.waiting, false, 'the parent has a revision');
  const w = made(base); w.D.STATE.byId = new Map([[w.p.record_id, w.p]]);
  assert.match(w.D.recordSearchText(w.p), /waiting on applicant/i);
  assert.ok(!w.D.workQualityIssues(w.p).some(i => i.kind === 'assignment'), 'nothing to assign while the applicant has it');
  assert.ok(made([row(LM, 'In Review', 'Y', 'N'), row('Fire Prevention', 'In Review', 'Y', 'N', LM)]).r.waiting === false);
  assert.equal(made(base.map(r => Object.assign({}, r, {RecordStatus: 'Closed'}))).r.waiting, false, 'closed');
  const steps = made(base.concat(row('Electrical Review', '', 'Y', 'N', STEP), row('Signing and Marking', '', 'Y', 'N', STEP)));
  const html = steps.D.drawerHtml(steps.p, 'landuse');
  assert.equal(steps.r.waiting, true);
  assert.match(html, /Also open in Accela, as part of Traffic Engineering Review and assigned to nobody: Electrical Review, Signing and Marking\./);
  assert.match(html, /Every open agency waits for the applicant\./);
  assert.match(html, /<dt>LM Agency Verification<\/dt><dd><span class="st-pill st-warn">Waiting On Applicant</);
  assert.doesNotMatch(made(base).D.drawerHtml(made(base).p, 'landuse'), /Also open in Accela/);
});
