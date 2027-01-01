"use strict";
// FND-02: docs/VIEW_COVERAGE.md is what the checks find now, and a view that is
// added, or a mistake in one, is named by them. What is compared and where the
// rest is proven: tools/view_coverage.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const V = require('../../tools/view_coverage.cjs');
const W = require('./view-worlds.js');
const ROOT = path.join(__dirname, '../..');

let kept;
const collected = () => kept || (kept = V.collect());       // the same answer each time; about two seconds

test('FND-02: every capability of every view is proven or has a reason, and the matrix is current', () => {
  const r = collected();
  assert.deepEqual(r.problems, []);
  assert.equal(fs.readFileSync(path.join(ROOT, 'docs/VIEW_COVERAGE.md'), 'utf8').replace(/\r\n/g, '\n'), r.text, 'run node tools/view_coverage.cjs --write and review the difference');
  assert.ok(r.views.length >= 17 && r.sections.length >= 2);
  for (const v of r.views) assert.ok(r.results[v].n >= 5, v + ': only ' + r.results[v].n + ' records');
});

// A mistake in one place of the page. Each must be named by the check of its capability.
const replace = (name, body) => '(function(){ var was = ' + name + '; ' + name + ' = function(){ var r = was.apply(this, arguments), a = arguments; ' + body + ' return r; }; })();';
const MISTAKES = [
  ['reviews', 'plan', 'eligibility', replace('recordDataAttrs', 'if (a[0].record_id === "BLDNRC-2099-00004") r = r.replace(/data-hasplan="1"/, \'data-hasplan="0"\');')],
  ['reviews', 'hist', 'assignment', replace('drawerHtml', 'r = r.replace(/Alex Sample/g, "Sam Wrong");')],
  ['issuance', 'issue', 'status', replace('drawerHtml', 'r = r.replace(/Waiting On Building Permit/g, "Ready To Issue");')],
  ['intake', 'needinfo', 'aging', replace('drawerClock', 'r = Object.assign({}, r, {days: r.days === null ? null : r.days + 1});')],
  ['issued', 'issued', 'links', replace('listCopyRow', 'if (r.recordLink) r.recordLink = {at: 0, url: r.recordLink.url + "1"};')],
  ['certificates', 'co', 'email', replace('emailChoices', 'r = r.map(function(t){ return Object.assign({}, t, {subjectFn: function(){ return "BLDNCC-2099-99999"; }}); });')],
  ['sitePlan', 'lu', 'copy', replace('listCopyRow', 'r.length = 3;')],
  ['intake', 'intake', 'contacts', replace('drawerHtml', 'r = r.replace(/contact-([0-9]+)@/g, function(m, n){ return "contact-" + (Number(n) + 1) + "@"; });')],
  ['reviews', 'zon', 'search', replace('buildSearchBlob', 'r = "";')],
  ['issuance', 'issue', 'action', replace('drawerDecisionHtml', 'r = r.replace(/Issue the building permit first/g, "Confirm in Accela");')],
];
test('FND-02: a decision that differs on one surface is named, with its view and record', () => {
  const clean = new Map();
  for (const [name, view, capability, mistake] of MISTAKES) {
    if (!clean.has(name)) clean.set(name, V.conform([W.world(name)])[view]);
    const found = V.conform([W.world(name, mistake)])[view].results[capability];
    assert.ok(found && /^[A-Z]+-2099-\d+: /.test(found), view + ' ' + capability + ': the mistake is not found');
  }
});

test('FND-02: a repeated answer that lists a record twice, or one more, is named', () => {
  const [s] = V.worlds(['certificates']); s.twice = [{records: s.records.slice(1), D: s.D}];
  assert.match(V.conform([s]).co.results.duplicates, /repeated answer/);
});

// Registering a view is all it takes to be checked (the test-only profile of
// tests/js/synthetic-view.test.js; no source of the page names it).
const PROFILE = W.fixture('sql_foundation_profile.js');
test('FND-02: a new view is asked for its records, its evidence and its reasons until it has them', () => {
  const made = V.worlds(null, PROFILE), views = Array.from(made[0].D.REVIEW_TYPES, v => v.id), base = collected();
  assert.ok(views.includes('sqi') && views.includes('sqib'));
  const first = V.matrix(views, base.sections, base.register, base.decided, V.conform(made)).problems;
  assert.ok(first.some(p => /^sqi: no synthetic record is in this view; add its answer to tests\/js\/view-worlds\.js/.test(p)), first.join('\n'));
  assert.ok(first.some(p => /^sqi status: no evidence\. Add a test and name it/.test(p)));
  // ARCH-01C: no shared test is taken to have had it, and a test that is only named proves nothing for it.
  const before = V.matrix(views, base.sections, base.register, base.decided, V.conform(made));
  assert.deepEqual([...new Set(before.rows.map(r => r.cells.sqi))].sort(), ['', 'R']);
  for (const id of ['search', 'loading', 'partial', 'keyboard', 'source']) assert.ok(first.some(p => p.startsWith('sqi ' + id + ': ')), id);
  assert.ok(first.some(p => /^sqi links: a test is named, but it does not say that it had this view\./.test(p)));
  assert.ok(!first.some(p => !/^sqib? |^sqib?:/.test(p)), 'another view is blamed: ' + first.find(p => !/^sqi/.test(p)));
  // With records: the checks run on it by themselves; what is left is written down, in one file.
  const xml = '<Report xmlns="DashboardSyntheticFoundation" Name="SyntheticIssued" DashboardSource="database" DashboardScope="since=2026-11-01"><Rows><Details_Collection>' +
    [1, 2, 3].map(i => '<Details RecordID="BLD-2099-0000' + i + '" IssuedDate="2026-11-0' + i + '" Kind="BLD" />').join('') + '</Details_Collection></Rows></Report>';
  const results = V.conform([...made, W.world('certificates', PROFILE, [['sqlissued', xml]])]);
  assert.equal(results.sqi.n, 3);
  // Records without a task, a person or a step: what was not compared is not claimed.
  for (const id of ['assignment', 'action', 'warning']) assert.equal(results.sqi.results[id], undefined, id);
  const second = V.matrix(views, base.sections, base.register, base.decided, results).problems;
  assert.ok(!second.some(p => /no synthetic record/.test(p)), second.join('\n'));
  for (const id of ['identity', 'eligibility', 'aging', 'copy', 'links']) assert.equal(results.sqi.results[id], '', id);
  const register = JSON.parse(JSON.stringify(base.register));
  for (const c of register.capabilities) for (const v of ['sqi', 'sqib']) if (second.some(p => p.startsWith(v + ' ' + c.id + ':'))) c.not_applicable = Object.assign({}, c.not_applicable, {[v]: 'A synthetic view.'});
  assert.deepEqual(V.matrix(views, base.sections, register, base.decided, results).problems, []);
});

// 7.98: also where no task leads, where the copy is not live, and with two records under one number.
// A second view of a track is one entry of REVIEW_TYPES and nothing else: its
// rows, steps, people, ages, copies and drafts come from the shared code.
test('ARCH-03: a new view on a track that exists needs its entry alone', () => {
  for (const [world, like] of [['reviews', 'zon'], ['issuance', 'issue'], ['sitePlan', 'lu'], ['certificates', 'co']]) {
    const s = W.world(world, 'REVIEW_TYPES.push(Object.assign({}, reviewTypeDef("' + like + '"), {id: "another", label: "Another"}));');
    const got = V.conform([s]), made = got.another, was = got[like];
    assert.ok(made.n > 0 && made.n === was.n, like);
    assert.deepEqual(made.results, was.results, like);
    assert.deepEqual(Object.entries(made.results).filter(r => r[1]), [], like);
  }
});

// ARCH-02/03: one record, one answer. Until 8.00 Full Details judged another
// view's task as the first view of its track does: an issued permit opened from
// My work or Inspections showed no next step while the Action Center had one,
// and a copy that was old advised as if it were current.
const ASK = 'var asked = emailChoices; emailChoices = function(how, b){ if (how !== "__ask") return asked.apply(this, arguments);' +
  ' var t = drawerTask(b[0], b[1], drawerTasks(b[0], b[1])); if (!t && !b[0].has_lu) return null; WORK.person = "Sam Test";' +
  ' var html = drawerDecisionHtml(b[0], b[1], t, drawerTasks(b[0], b[1]), null); WORK.person = "";' +
  ' return {id: t ? t.id : "", track: t ? t.track : "lu", ready: !!t && t.cat === CAT_READY, html: html, action: (recordDecision(b[0], b[1], t, intelContext(new Date(), STATE.reports)) || {}).action}; };';
for (const state of ['current', 'old', 'two records']) test('ARCH-02: the next step is the Action Center\'s from whichever view it is opened (' + state + ')', () => {
  let n = 0, without = 0, issuing = 0;
  for (const name of Object.keys(W.WORLDS)) {
    const s = W.world(name, ASK), D = s.D;
    if (state === 'old') for (const id of Object.keys(s.reports)) s.reports[id].at = new Date(Date.now() - 80 * 3600e3);
    if (state === 'two records') for (const p of s.records) p.identity_conflicts = [{keptFrom: 'main', source: 'tasks'}];
    const found = new Map(D.snapshotFindings(s.records, D.intelContext(new Date(), s.reports)).map(r => [r.p.record_id, r.findings]));
    for (const p of s.records) for (const v of D.REVIEW_TYPES) {
      const got = D.emailChoices('__ask', [p, v]), all = (found.get(p.record_id) || []).filter(f => f.leads);
      if (!got) continue;
      let own = all.filter(f => f.task.id === got.id && f.task.track === got.track);
      // At Permit Issuance the issuance task answers for the review.
      if (!own.length && got.ready) { own = all.filter(f => f.destination === v.id && f.task.track === 'iss'); if (own.length) issuing++; }
      if (!own.length) continue;
      const where = p.record_id + ' from ' + v.id;
      assert.ok(own.some(f => f.action === got.action), where + ': ' + own[0].action + ', Full Details ' + got.action);
      if (state !== 'current') {
        assert.match(got.html, state === 'old' ? /<strong>Refresh Data, or check Accela/ : /<strong>Check record identity/, where);
        assert.doesNotMatch(got.html, /Your next action/, where);
      }
      if (got.track === 'isd') assert.match(got.html, /Counted from the issue date|dd-age is-nodate/, where);
      if (!got.id) without++;
      n++;
    }
  }
  assert.ok(n > 500 && without > 50 && (issuing > 10 || state !== 'current'), [n, without, issuing] + ' compared');
});

test('FND-03: a Site Plan step is the Action Center\'s, without a task, in an old copy and in doubt', () => {
  const s = W.world('sitePlan'), v = s.D.REVIEW_TYPES.find(x => x.id === 'lu'), ready = s.permits.get('LNDUSE-2099-00051');
  const step = id => { s.found = new Map(); return V.surfaces(s, v, s.permits.get(id)).cells['Next Step'] || ''; };
  assert.match(step('LNDUSE-2099-00043'), /^Check the LM workflow in Accela LM Agency Verification not ready/);
  assert.match(step('LNDUSE-2099-00051'), /^Verify and advance LM Agency Verification/);
  ready.identity_conflicts = [{keptFrom: 'landuse', source: 'tasks'}];
  assert.match(step('LNDUSE-2099-00051'), /^Check record identity/);
  delete ready.identity_conflicts;
  s.D.STATE.reports.landuse.at = new Date(Date.now() - 72 * 3600 * 1000);
  assert.match(step('LNDUSE-2099-00051'), /^Refresh Data, or check Accela/);
});

// TRIAL-187-S: where the row's task stands beside LM Agency Verification, its own person is shown; beside LM itself no one is (the agencies are).
test('a Site Plan task beside LM Agency Verification shows its own person, and LM itself shows the agencies', () => {
  const s = W.world('sitePlan'), v = s.D.REVIEW_TYPES.find(x => x.id === 'lu'), at = id => V.surfaces(s, v, s.permits.get(id));
  const beside = at('LNDUSE-2099-00041'), lm = at('LNDUSE-2099-00022');
  assert.equal(beside.task.label, 'Planning Review');
  assert.match(beside.cells['Assigned To'], /^Pat Example since 03\/13\/2099 Planning Division$/);
  assert.ok(beside.cells['Agencies Remaining'] && lm.cells['Agencies Remaining']);
  assert.equal(lm.cells['Assigned To'], undefined);
});

test('FND-02: a skipped test is no evidence', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'coverage-')), js = path.join(dir, 'a.test.js'), py = path.join(dir, 'b.py');
  fs.writeFileSync(js, "test('runs', () => {});\ntest.skip('left out', () => {});\ntest('later', {todo: true}, () => {});\ntest('off', { skip: 'x' }, () => {});\n  await scenario('in the browser', async () => {});\n// see ('mentioned')\n");
  fs.writeFileSync(py, 'class T:\n    def test_a(self):\n        pass\n\n    @unittest.skip("x")\n    def test_b(self):\n        pass\n');
  const at = (file, title) => V.resolves(path.relative(ROOT, file).replace(/\\/g, '/') + '::' + title);
  assert.deepEqual(['runs', 'left out', 'later', 'off', 'in the browser', 'mentioned', 'gone'].map(t => at(js, t)), [true, false, false, false, true, false, false]);
  assert.deepEqual(['test_a', 'test_b'].map(t => at(py, t)), [true, false]);
  fs.rmSync(dir, {recursive: true});
});

test('FND-02: a wrong register is refused', () => {
  const b = collected(), check = change => { const r = JSON.parse(JSON.stringify(b.register)); change(r, id => r.capabilities.find(c => c.id === id)); return V.matrix(b.views, b.sections, r, b.decided, b.results).problems; };
  assert.deepEqual(check((r, c) => { c('search').evidence = ['tests/js/none.test.js::x']; }), ['no such test: tests/js/none.test.js::x']);
  assert.deepEqual(check((r, c) => { c('search').evidence = ['tests/js/identity.test.js::not a title']; }), ['no such test: tests/js/identity.test.js::not a title']);
  assert.deepEqual(check((r, c) => { c('email').gaps = {plan: 'old'}; }), ['plan email: the gap is closed; take it out of docs/VIEW_COVERAGE.json']);
  const wrong = JSON.parse(JSON.stringify(b.results)); wrong.lu.results.status = 'LNDUSE-2099-00001: differs';
  assert.deepEqual(V.matrix(b.views, b.sections, b.register, b.decided, wrong).problems, ['lu status: LNDUSE-2099-00001: differs']);
  assert.deepEqual(check((r, c) => { c('email').not_applicable = {nothere: 'x'}; }), ['email: not_applicable names nothere, which is no view']);
  assert.match(check(r => { r.capabilities.push(r.capabilities[0]); })[0], /is there twice/);
  assert.match(check(r => { r.capabilities = r.capabilities.filter(c => c.id !== 'copy'); })[0], /the check copy belongs to no capability/);
  assert.deepEqual(check(r => { delete r.sections.insp.email; }), ['insp email: no evidence and no reason']);
  assert.ok(check(r => { delete r.sections.act; }).includes('act source: no evidence and no reason'));
  assert.ok(check((r, c) => { c('loading').held = {}; }).includes('plan loading: no evidence. Add a test and name it in docs/VIEW_COVERAGE.json, or say there why the view does not have it'), 'declared only');
  // ARCH-01C: a shared test counts for the views it says it had, and for no other.
  const T30 = 'tools/smoke/sources.cjs::TRIAL-30: slow, failed and empty reports in every view', only = 'a test is named, but it does not say that it had this view. Add a test and name it in docs/VIEW_COVERAGE.json, or say there why the view does not have it';
  assert.deepEqual(check((r, c) => { c('loading').held = {[T30]: r.lists.replace(' lu', '')}; c('loading').evidence = [T30]; }), ['lu loading: ' + only]);
  assert.deepEqual(check((r, c) => { c('links').held = {'tests/js/accela-open.test.js::the confirmed module and exact record key': 'every'}; }),
    ['tests/js/accela-open.test.js::the confirmed module and exact record key: it does not say which views it had for links (held in tests/js/view-worlds.js)']);
  assert.ok(check((r, c) => { c('links').held = {[T30]: 'plan'}; })[0].endsWith('it does not say which views it had for links (held in tests/js/view-worlds.js)'), 'another capability');
  assert.deepEqual(check(r => { r.sections.insp.copy = ['tests/js/identity.test.js::a number printed differently']; }), ['insp copy: tests/js/identity.test.js::a number printed differently is no test of this page alone (own_tests)']);
  assert.throws(() => W.held(T30, 'loading', b.views.slice(1)), /had the views .*docs\/VIEW_COVERAGE\.json says/);
  assert.throws(() => W.held(T30, 'links', b.views), /says nothing of it/);
  assert.throws(() => W.held(T30, 'loading', b.views.concat('sqi')), /VIEW_COVERAGE/, 'a new view is added by hand');
});
