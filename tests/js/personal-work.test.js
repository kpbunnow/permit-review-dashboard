"use strict";
// ARCH-07: what My Work tells the chosen person rests on the reports of that
// very task. The whole Full Details window is read, folds included.
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('./view-worlds');

const OLD = () => ({ at: new Date(Date.now() - 80 * 3600e3) });
const GO = /Your next action: review/, CHECK = /Refresh Data, or check Accela/;
const MIXED = 'BLDNRC-2099-00026';        // Zoning Review: Lee Placeholder; Landmark Review: Alex Sample
// The world with the named reports changed; every surface of one record for `person`.
function open(name, person, changes) {
  const s = W.world(name), D = s.D;
  s.set = c => Object.keys(c || {}).forEach(id => Object.assign(s.reports[id], typeof c[id] === 'function' ? c[id]() : c[id]));
  s.set(changes);
  D.WORK.person = person;
  s.say = (id, view) => {
    const p = s.records.find(r => r.record_id === id), tasks = D.workTasks(p), g = D.workGroups().find(x => x.p === p);
    const html = D.drawerHtml(p, view), text = x => x.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const fold = D.workContextHtml(p);
    assert.ok(html.includes(fold), id + ': Reported Team Reviews is in the window');
    return { next: D.workNext(p, tasks, person), firm: D.workAdvice(p, tasks, person).firm, window: text(html), html, fold: text(fold), card: text(D.workCardHtml(g)),
      row: text(D.workCompactRow(g)), copy: D.workCoordinationSummary(p), primary: (html.match(/<dt>Next Step<\/dt><dd><strong>([^<]*)/) || [])[1] || '', g };
  };
  return s;
}
const everywhere = x => [x.next, x.window, x.fold, x.card, x.row];

test('a stale Historic report takes back Landmark Review only, and the reverse', () => {
  let s = open('reviews', 'Alex Sample', { historic: OLD }), x = s.say(MIXED, 'zon');
  assert.doesNotMatch(x.primary, CHECK);                       // Zoning itself is current
  for (const t of everywhere(x)) {
    assert.doesNotMatch(t, GO);
    assert.match(t, /Reported as yours: Landmark Review\. Refresh Data, or check Accela, before acting on it\. Not current: Historic\./);
  }
  assert.match(x.fold, /Landmark Review\s+Alex Sample\s+\(you\)/);   // what the copy says stays
  // The same data, for the person whose report is current.
  x = open('reviews', 'Lee Placeholder', { historic: OLD }).say(MIXED, 'hist');
  assert.match(x.primary, CHECK);
  for (const t of everywhere(x)) assert.match(t, /Your next action: review Zoning Review\./);
  // Reversed: Zoning (Active Workflow) is old.
  x = open('reviews', 'Lee Placeholder', { main: OLD }).say(MIXED, 'hist');
  for (const t of everywhere(x)) { assert.doesNotMatch(t, GO); assert.match(t, /Reported as yours: Zoning Review\..*Not current: Active Workflow\./); }
  x = open('reviews', 'Alex Sample', { main: OLD }).say(MIXED, 'zon');
  assert.match(x.primary, CHECK);
  for (const t of everywhere(x)) assert.match(t, /Your next action: review Landmark Review\./);
});

test('nobody is told to act on anything old, failed, partial, from a file or missing; current data is as before', () => {
  const states = { old: OLD, failed: { ok: false, stale: true }, partial: { partial: true }, file: { source: 'file' }, none: { at: null, ok: false } };
  for (const name of ['reviews', 'issuance', 'sitePlan']) for (const [state, change] of Object.entries(states).concat([['current', null]])) {
    const s = open(name, '', null), people = new Set([].concat(...s.records.map(p => s.D.workTasks(p).map(t => t.rev)))), D = s.D;
    if (change) s.set(Object.fromEntries(Object.keys(s.reports).map(id => [id, change])));
    let yours = 0;
    for (const person of people) for (const p of s.records) {
      D.WORK.person = person;
      const tasks = D.workTasks(p), a = D.workAdvice(p, tasks, person), where = [name, state, person, p.record_id, a.text].join(' | ');
      const mine = tasks.filter(t => person && t.rev === person && D.workOpen(t) && D.workOwner(t) === 'ours');
      if (D.identityConflict(p)) { assert.match(a.text, /^Check record identity\./, where); assert.equal(a.firm, false); continue; }
      if (mine.length) yours++;
      if (state === 'current') { assert.equal(GO.test(a.text), mine.length > 0, where); assert.doesNotMatch(a.text, CHECK, where); continue; }
      assert.equal(a.firm, false, where);
      assert.doesNotMatch(a.text, /Your next action|^Ready for|Follow up on|Review assignment needed|Review the reported/, where);
      assert.match(a.text, /check Accela|check its assignment in Accela|readiness not verified/i, where);
      if (mine.length) assert.match(a.text, /^Reported as yours: .*Refresh Data, or check Accela, before acting on it\. Not current: /, where);
    }
    assert.ok(yours > 15, name + ' ' + yours);
  }
});

test('one of two own tasks is current: that one is advised, the other is named to check', () => {
  const s = open('reviews', 'Alex Sample', { historic: OLD }), D = s.D, p = s.records.find(r => r.record_id === MIXED);
  const both = D.workTasks(p).map(t => t.track === 'zon' ? Object.assign({}, t, { rev: 'Alex Sample' }) : t);
  assert.match(D.workNext(p, both, 'Alex Sample'),
    /^Your next action: review Zoning Review\. Reported as yours: Landmark Review\. Refresh Data, or check Accela, before acting on it\. Not current: Historic\.$/);
  // Two of one report together.
  assert.match(open('reviews', 'Alex Sample').say('BLDNRC-2099-00035', 'hist').next, /^Your next action: review Landmark Review, Local Historic Review\.$/);
});

test('an unrelated report takes nothing away; the list of assignments does', () => {
  const others = Object.fromEntries(['issuance'].map(id => [id, OLD]));
  for (const t of everywhere(open('reviews', 'Alex Sample', others).say(MIXED, 'hist'))) { assert.match(t, GO); assert.doesNotMatch(t, CHECK); }
  const x = open('reviews', 'Alex Sample', { tasks: OLD }).say(MIXED, 'hist');
  assert.match(x.next, /^Reported as yours: Landmark Review\..*Not current: Assignments\.$/);
});

test('a Zoning Letter rests on the list of assignments alone, in My Work and in the shared decision', () => {
  const MINE = 'ZONZL-2099-00030', WAITS = 'ZONZL-2099-00033';
  // Its own list is old: nothing is advised.
  for (const change of [OLD, { ok: false, stale: true }, { partial: true }, { source: 'file' }]) {
    const s = open('reviews', 'Lee Placeholder', { tasks: change }), x = s.say(MINE, 'sign');
    assert.match(x.primary, CHECK);
    for (const t of everywhere(x)) { assert.doesNotMatch(t, GO); assert.match(t, /Reported as yours: Zoning Review\..*Not current: Assignments\./); }
    s.D.WORK.person = 'Pat Example';
    for (const id of [MINE, WAITS]) { const p = s.records.find(r => r.record_id === id), a = s.D.workAdvice(p, s.D.workTasks(p), 'Pat Example'); assert.equal(a.firm, false); assert.match(a.text, /^Refresh Data, or check Accela/); }
  }
  // Active Workflow never listed it: its being old takes nothing away.
  const x = open('reviews', 'Lee Placeholder', { main: OLD }).say(MINE, 'sign');
  assert.doesNotMatch(x.primary, CHECK); assert.ok(x.primary);
  for (const t of everywhere(x)) { assert.match(t, GO); assert.doesNotMatch(t, CHECK); }
  const s = open('reviews', '', { main: OLD }), ctx = s.D.intelContext(new Date(), s.reports), p = s.records.find(r => r.record_id === MINE);
  const f = s.D.recordFindings(p, s.D.REVIEW_TYPES.filter(v => v.id === 'sign'), ctx)[0];
  assert.equal(f.sourceState, 'current');
  assert.deepEqual(Array.from(s.D.findingEvidence(f, ctx), e => e.source + ' ' + e.state), ['tasks known']);
});

test('the Action Center keeps its findings only while every report they rest on stays as it was', () => {
  for (const [id, view, change] of [['ZONZL-2099-00030', 'sign', { ok: false, stale: true }], ['ZONZL-2099-00030', 'sign', OLD], [MIXED, 'zon', OLD]]) {
    const s = open('reviews', ''), lead = () => s.D.actionSnapshot().records.find(r => r.p.record_id === id).findings.find(f => f.destination === view);
    const before = s.D.actionSnapshot(), said = lead().action;
    assert.equal(s.D.actionSnapshot(), before);                // nothing changed: worked out once
    s.set({ tasks: change });                                  // only Assignments, and no new permits
    if (id === MIXED) assert.equal(lead().owner, 'stale'); else assert.match(lead().action, CHECK);
    s.set({ tasks: { at: new Date(), ok: true, stale: false } });
    assert.equal(lead().action, said); assert.notEqual(lead().owner, 'stale');
  }
});

test('the general sentence names only what is current, and needs the list of assignments', () => {
  const x = open('reviews', 'Pat Example', { main: OLD }).say(MIXED, 'hist').next;
  assert.match(x, /before acting on Zoning Review\. Not current: Active Workflow\. Review Landmark Review and coordinate with the assigned staff\.$/);
  assert.match(open('reviews', 'Pat Example', { tasks: OLD }).say('BLDNRC-2099-00014', 'plan').next, /^Refresh Data, or check Accela, .*Not current: Assignments\.$/);
});

test('LM verification from an old copy stays a reported fact, with what to check first', () => {
  const lead = s => s.D.workGroups().find(g => g.handoffs.some(h => h.type === 'LM verification') && !g.owned.length).p.record_id;
  let s = open('sitePlan', 'Nobody Here'), id = lead(s), x = s.say(id, 'lu');
  assert.match(x.next, /^Ready for LM verification; verify current workflow in Accela\.$/);
  assert.doesNotMatch(x.card + x.copy, CHECK);
  s.set({ landuse: OLD }); x = s.say(id, 'lu');
  assert.match(x.primary, CHECK);
  for (const t of [x.next, x.window, x.fold, x.card, x.row]) { assert.doesNotMatch(t, /Ready for LM/); assert.match(t, CHECK); }
  assert.match(x.card, /LM verification : Active LM parent; every activated subtask explicitly complete\. Refresh Data, or check Accela\. Not current: Site Plan\. Next owner: /);
  assert.match(x.copy, /\nHandoff: LM verification — Active LM parent; .* Refresh Data, or check Accela\. Not current: Site Plan\. Next owner: /);
  // A successful refresh gives the advice back.
  s.set({ landuse: { at: new Date(), ok: true } }); x = s.say(id, 'lu');
  assert.match(x.next, /^Ready for LM verification/); assert.doesNotMatch(x.window + x.card + x.copy, CHECK);
});

test('Permit Issuance from old data is no handoff, and comes back after a refresh', () => {
  const s = open('issuance', 'Nobody Here'), id = s.D.workGroups().find(g => g.handoffs.some(h => h.type === 'Permit issuance')).p.record_id;
  assert.match(s.say(id, 'issue').next, /^Ready for Permit issuance/);
  s.set({ issuance: OLD });
  const x = s.say(id, 'issue');
  assert.equal(x.g.handoffs.length, 0);
  assert.doesNotMatch(x.window + x.card + x.copy, /Ready for Permit issuance|Handoff: Permit/);
  assert.match(x.next, /not current; refresh or check Accela/); assert.match(x.primary, CHECK);
  s.set({ issuance: { at: new Date() } });
  assert.match(s.say(id, 'issue').card, /Ready for Permit issuance/);
});

test('two records under one number: nothing but the identity to check, also in the copied summary', () => {
  for (const [name, view] of [['reviews', 'hist'], ['sitePlan', 'lu']]) {
    const s = open(name, 'Alex Sample'), g = s.D.workGroups().find(x => x.owned.length);
    g.p.identity_conflicts = [{ keptFrom: 'main', source: 'tasks' }];
    const x = s.say(g.p.record_id, view);
    assert.match(x.next, /^Check record identity\./); assert.equal(x.firm, false);
    assert.doesNotMatch(x.window + x.card + x.row, GO);
    assert.match(x.copy, /Check record identity: The reports disagree/);
  }
});

test('an unknown assignment and a waiting applicant', () => {
  let s = open('reviews', 'Pat Example', null);
  const unknown = s.records.find(p => /You acted last/.test(s.D.workNext(p, s.D.workTasks(p), 'Pat Example')));
  assert.ok(unknown); s.set({ main: OLD });
  assert.match(s.D.workNext(unknown, s.D.workTasks(unknown), 'Pat Example'), /Check Accela before treating it as yours/);
  s = open('reviews', '', null);
  const waits = s.records.find(p => /^Follow up on reported applicant/.test(s.D.workNext(p, s.D.workTasks(p), '')) && p.has_hist && !p.has_plan && !p.has_zon);
  s.set({ main: OLD }); assert.match(s.D.workNext(waits, s.D.workTasks(waits), ''), /^Follow up on/);   // its own report is current
  s.set({ historic: OLD }); assert.match(s.D.workNext(waits, s.D.workTasks(waits), ''), /^Refresh Data, or check Accela, before acting on .* Not current: Historic\./);
});

// ARCH-08: where no review is open, nobody is sent to "the reported open tasks".
const GENERAL = /Review (the reported open tasks|.* and coordinate with)/, NONE = /No open review tasks are reported\./;
const LM = /Next step of the record: Check the LM workflow in Accela\./;

test('a Site Plan record with no open task says so, and keeps its LM check', () => {
  for (const person of ['Pat Example', 'Nobody Here']) {
    const s = open('sitePlan', person);
    for (const id of ['LNDUSE-2099-00043', 'LNDUSE-2099-00045', 'LNDUSE-2099-00078']) {     // none reported
      const x = s.say(id, 'landuse');
      assert.equal(s.D.workTasks(s.records.find(r => r.record_id === id)).length, 0);
      assert.match(x.window, /No Open Review/); assert.equal(x.primary, 'Check the LM workflow in Accela');
      for (const t of everywhere(x)) { assert.doesNotMatch(t, GENERAL); }
      for (const t of [x.next, x.fold, x.card, x.row]) { assert.match(t, LM); assert.doesNotMatch(t, /Other open reviews/); assert.match(t, /No (open review tasks are reported|review in progress)\./); }
    }
    for (const id of ['LNDUSE-2099-00062', 'LNDUSE-2099-00080']) {                            // all completed, parent still active
      const x = s.say(id, 'landuse');
      assert.match(x.next, NONE); assert.match(x.next, LM);
      assert.equal(x.window.split('Next step of the record').length, 2, 'said once, in the fold; the first line has it already');
    }
    assert.equal(s.say('LNDUSE-2099-00016', 'landuse').next, 'No open review tasks are reported.');   // finished, nothing to check
    // Its only open task is set aside: the words the record already has.
    assert.match(s.say('LNDUSE-2099-00044', 'landuse').next, /^No review in progress\. .*still open in Accela/);
  }
});

test('finished reviews are never work to review; what the record needs next stays', () => {
  const s = open('reviews', 'Nobody Here');
  assert.equal(s.say('BLDNRC-2099-00060', 'plan').next, "No open review tasks are reported. Next step of the record: Check the next workflow step.");
  assert.equal(s.say('BLDNRC-2099-00036', 'hist').next, 'No open review tasks are reported.');     // Landmark Review approved
  assert.equal(s.say('BLDNRC-2099-00086', 'plan').next, 'No open review tasks are reported.');     // no task at all
  // A legitimate review, a handoff and Permit Issuance are as before.
  assert.match(open('reviews', 'Lee Placeholder').say(MIXED, 'zon').next, /^Your next action: review Zoning Review\.$/);
  assert.match(s.say(MIXED, 'zon').next, GENERAL);
  assert.match(open('sitePlan', 'Nobody Here').say('LNDUSE-2099-00021', 'landuse').next, /^Ready for LM verification; verify current workflow in Accela\.$/);
  const i = open('issuance', 'Nobody Here'), ready = i.records.find(p => i.D.workHandoffs(p, i.D.workTasks(p)).some(h => h.type === 'Permit issuance'));
  assert.match(i.say(ready.record_id, 'issue').next, /^Ready for Permit issuance; verify current workflow in Accela\.$/);
});

test('no open task is claimed of missing or old data, or of two records under one number', () => {
  for (const change of [OLD, { ok: false, stale: true }, { partial: true }, { source: 'file' }, { at: null, ok: false }]) {
    const lu = open('sitePlan', 'Nobody Here', { landuse: change });
    for (const id of ['LNDUSE-2099-00043', 'LNDUSE-2099-00062']) { const t = lu.say(id, 'landuse').next; assert.match(t, CHECK); assert.doesNotMatch(t, NONE); assert.doesNotMatch(t, LM); }
    const s = open('reviews', 'Nobody Here', { main: change });
    for (const id of ['BLDNRC-2099-00060', 'BLDNRC-2099-00086']) { const t = s.say(id, 'plan').next; assert.match(t, CHECK); assert.doesNotMatch(t, NONE); }
    // Only Historic lists this one: its review is done, and the report that is not here is named.
    assert.equal(s.say('BLDNRC-2099-00036', 'hist').next, 'No open review tasks are reported. Not current: Active Workflow.');
  }
  const s = open('sitePlan', 'Nobody Here'), p = s.records.find(r => r.record_id === 'LNDUSE-2099-00043');
  p.identity_conflicts = ['conflicting key'];
  assert.match(s.D.workNext(p, [], 'Nobody Here'), /^Check record identity\./);
});

test('in every list, the general sentence is said only of a task that is open', () => {
  for (const name of ['reviews', 'issuance', 'sitePlan', 'issued', 'intake', 'certificates']) {
    const s = open(name, 'Nobody Here'), D = s.D;
    let none = 0;
    for (const p of s.records) {
      const tasks = D.workTasks(p), a = D.workAdvice(p, tasks, 'Nobody Here'), text = D.workNext(p, tasks, 'Nobody Here'), where = p.record_id + ': ' + text;
      if (GENERAL.test(text)) assert.ok(tasks.some(D.workOpen), where);
      if (!NONE.test(text)) continue;
      none++;
      assert.ok(!tasks.some(D.workOpen), where);
      // The record's step is the Action Center's own.
      const found = D.recordFindings(p, D.searchAllViewsFor(D.permitMembershipRow(p), p, D.REVIEW_TYPES), D.intelContext(new Date(), s.reports)).filter(f => f.leads)[0];
      assert.equal(a.step || '', found && found.category !== 'source' ? found.action : '', where);
    }
    assert.ok(none, name);
  }
});
