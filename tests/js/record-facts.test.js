"use strict";
// Refactoring plan R2 (7.09): one choice of task per row, one LM readiness
// answer per snapshot, and the date each kind of work counts from.
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./harness");

// A row as the list holds it: the attributes renderOneRecord writes.
function rowFor(d, p){
  const attrs = {};
  const text = d.recordDataAttrs(p, d.recordFilterState(p), d.recordAgeState(p), null);
  for (const m of text.matchAll(/ ([a-z0-9-]+)="([^"]*)"/g)) attrs[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return {getAttribute: n => (n in attrs ? attrs[n] : null), hasAttribute: n => n in attrs};
}
function snapshot(d, permits){
  d.STATE.byId = new Map(permits.map(p => [p.record_id, p]));
  d.STATE.lineTasks = new Map();
  d.STATE.landReadiness = new Map(permits.filter(p => p.has_lu).map(p => [p.record_id, d.landUseReadiness(p)]));
}
const ago = (d, n) => { const t = new Date(d.STATE.today); t.setDate(t.getDate() - n); return t; };

function historicPair(d){
  const p = d.makePermit("BLDRES-2099-00601");
  Object.assign(p, {address: "1 Example St", description: "Synthetic porch", intake_date: ago(d, 60), has_hist: true,
    has_land: true, land_status: "Assigned for Review", land_reviewer: "Pat Example", land_status_date: ago(d, 40),
    has_hld: true, hist_status: "Additional Info Required", hist_reviewer: "Sam Test", hist_status_date: ago(d, 10)});
  return p;
}

test("Historic: a filter that picks the second task moves the row's clock, stage, copied row and details to it", () => {
  const d = load();
  const p = historicPair(d);
  snapshot(d, [p]);
  const tasks = d.tasksFor(p, "hist");
  assert.equal(tasks.length, 2);
  const def = d.defaultTask(p, "hist"), other = tasks.find(t => t.id !== def.id);
  const row = rowFor(d, p);
  // No filter: the default task decides everything.
  assert.equal(d.selectedTask(p, "hist").id, def.id);
  assert.equal(d.clockTask(p, "hist"), null, "the row values already describe the default");
  const before = d.rowClock(row, "hist");
  // The reviewer filter matches only the other task.
  const visible = d.visibleReviewTasks("hist", tasks, [other], true, "");
  assert.equal(visible.line.id, other.id);
  assert.equal(d.noteSelectedTask(p, "hist", visible.line), true);
  assert.equal(d.noteSelectedTask(p, "hist", visible.line), false, "the same choice is not a change");
  const clock = d.rowClock(row, "hist");
  assert.equal(clock.days, other.days);
  assert.equal(clock.date, d.fmtDate(other.date));
  assert.notEqual(clock.days, before.days);
  const copied = d.listCopyRow(row, "hist");
  assert.equal(copied[3], d.taskStaff(other));
  assert.equal(copied[5], clock.date);
  assert.equal(copied[6], clock.days);
  const details = d.drawerHtml(p, "hist");
  // FD1: the window leads with the row's task (before: a marked table row).
  const picked = details.match(/<dl class="dr-decision"[^>]*data-task-id="([^"]+)"[\s\S]*?<\/dl>/);
  assert.ok(picked, "Full Details marks the row's task");
  assert.equal(picked[1], other.id);
  assert.match(picked[0], new RegExp(d.fmtDate(other.date).replace(/\//g, "\\/")));
  assert.match(picked[0], new RegExp(other.days + " business days<"));
  assert.match(picked[0], /Shown in the list/);
  // Clearing the filter returns every consumer to the default.
  assert.equal(d.noteSelectedTask(p, "hist", def), true);
  assert.deepEqual(d.rowClock(row, "hist"), before);
  assert.equal(d.listCopyRow(row, "hist")[3], d.taskStaff(def));
});

test("A choice belongs to one snapshot and one track", () => {
  const d = load();
  const p = historicPair(d);
  snapshot(d, [p]);
  const other = d.tasksFor(p, "hist").find(t => t.id !== d.defaultTask(p, "hist").id);
  d.noteSelectedTask(p, "hist", other);
  assert.equal(d.selectedTask(p, "plan"), d.defaultTask(p, "plan"));
  const fresh = historicPair(d);   // a refresh builds new permit objects
  snapshot(d, [fresh]);
  d.STATE.lineTasks.set(fresh.record_id, {p, track: "hist", task: other});
  assert.equal(d.selectedTask(fresh, "hist").id, d.defaultTask(fresh, "hist").id);
});

function sitePlan(d, children){
  const base = {RecordId: "LNDUSE-2099-00700", RecordOpenDate: d.fmtDate(ago(d, 90)), RecordStatus: "In Review", SiteAddress: "7 Example Ave"};
  const rows = [{...base, Task: "LM Agency Verification", IsActive: "Y", IsComplete: "N", AssignedTo: "Lee Placeholder", TaskStatus: "In Review"}]
    .concat(children.map((c, i) => ({...base, ParentTask: "LM Agency Verification", Task: "Example Agency " + i, TID4: "1", TID5: String(10 + i), ...c})));
  const permits = new Map();
  d.mergeLandUseRows(permits, rows);
  return permits.get(base.RecordId);
}

test("Site Plan: a filtered subtask has the same owner, status, date and age in the row, copied list and details", () => {
  const d = load();
  const p = sitePlan(d, [
    {IsActive: "Y", IsComplete: "N", TaskStatus: "In Review", AssignedTo: "Sam Test", DateStatus: d.fmtDate(ago(d, 12))},
    {IsActive: "N", IsComplete: "Y", TaskStatus: "Approved", AssignedTo: "Pat Example", DateStatus: d.fmtDate(ago(d, 3))}]);
  snapshot(d, [p]);
  const tasks = d.tasksFor(p, "lu"), sub = tasks.find(t => t.rev === "Sam Test");
  const row = rowFor(d, p);
  d.noteSelectedTask(p, "lu", d.visibleReviewTasks("lu", tasks, [sub], true, "").line);
  const clock = d.rowClock(row, "lu"), copied = d.listCopyRow(row, "lu");
  assert.equal(clock.days, sub.days);
  assert.deepEqual([copied[3], copied[4], copied[5], copied[6]], ["Sam Test", "In Review", d.fmtDate(sub.date), sub.days]);
  const picked = d.drawerHtml(p, "lu").match(/<tr class="rd-this rd-pick"[\s\S]*?<\/tr>/)[0];
  assert.match(picked, /Sam Test/);
  assert.match(picked, new RegExp(">" + sub.days + "<"));
});

test("Reopening one child removes LM readiness from every consumer", () => {
  const d = load();
  const done = {IsActive: "N", IsComplete: "Y", TaskStatus: "Approved"};
  const ready = sitePlan(d, [done, done]);
  snapshot(d, [ready]);
  assert.equal(d.landReadinessFor(ready).ready, true);
  assert.match(d.landUseReadyHtml(ready, false), /LM ready/);
  assert.equal(d.workHandoffs(ready, d.workTasks(ready)).some(h => h.type === "LM verification"), true);
  assert.equal(d.landReadyCounts(d.STATE.landReadiness).ready, 1);
  // The next load reports one subtask back in review.
  const reopened = sitePlan(d, [done, {IsActive: "Y", IsComplete: "N", TaskStatus: "In Review"}]);
  snapshot(d, [reopened]);
  assert.equal(d.landReadinessFor(reopened).ready, false);
  assert.doesNotMatch(d.landUseReadyHtml(reopened, false), /LM ready/);
  assert.doesNotMatch(d.drawerHtml(reopened, "lu"), /<strong>LM Agency Verification ready to advance/);
  assert.match(d.drawerHtml(ready, "lu"), /<strong>LM Agency Verification ready to advance/);
  assert.equal(d.workHandoffs(reopened, d.workTasks(reopened)).some(h => h.type === "LM verification"), false);
  assert.equal(d.landReadyCounts(d.STATE.landReadiness).ready, 0);
  // A stale cache entry for the old object is never returned for the new one.
  d.STATE.landReadiness.set(reopened.record_id, d.landUseReadiness(ready));
  d.STATE.byId.set(reopened.record_id, ready);
  assert.equal(d.landReadinessFor(reopened).ready, false);
});

test("Missing or conflicting evidence never counts toward the ready alert", () => {
  const d = load();
  const done = {IsActive: "N", IsComplete: "Y", TaskStatus: "Approved"};
  const cases = [
    sitePlan(d, []),                                                     // no subtasks reported
    sitePlan(d, [done, {IsActive: "N", IsComplete: "", TaskStatus: "Approved"}]), // completion not reported
    sitePlan(d, [done, {IsActive: "N", IsComplete: "N", TaskStatus: "Approved"}]), // set aside, unfinished
  ];
  const disputed = sitePlan(d, [{...done, DateStatus: "2099-01-02T10:00:00"}, {...done, IsActive: "Y", IsComplete: "N", DateStatus: "2099-01-02T10:00:00"}]);
  cases.push(disputed);
  const conflict = sitePlan(d, [done]); conflict.identity_conflicts = ["synthetic"]; cases.push(conflict);
  for (const p of cases) assert.equal(d.landUseReadiness(p).ready, false, JSON.stringify(p.lu_tasks.map(t => [t.task, t.active, t.complete])));
  const map = new Map(cases.map((p, i) => [String(i), d.landUseReadiness(p)]));
  map.set("odd", {ready: "yes"}); map.set("none", null);
  assert.equal(d.landReadyCounts(map).ready, 0);
});

test("The live Site Plan designation ages with the clock, apart from readiness", () => {
  const d = load();
  const now = new Date();
  const meta = {via: "database", freshness: "live", at: now, ok: true};
  assert.equal(d.landSourceCurrent(meta, now), true);
  assert.equal(d.landSourceCurrent(meta, new Date(now.getTime() + 6 * 3600 * 1000)), false);
  assert.equal(d.landSourceCurrent({...meta, freshness: "copy"}, now), false);
  assert.equal(d.landSourceCurrent(null, now), false);
});

// The date each kind of work counts from (plan R2 table). Characterization:
// these pin 7.08 behaviour so moving the code cannot change them.
test("Initial and active review: intake until a reviewer acts, then the status date, with the intake fallback", () => {
  const d = load();
  const intake = ago(d, 30), status = ago(d, 8);
  const make = (st, date) => { const p = d.makePermit("BLDRES-2099-00" + (700 + Math.floor(Math.random() * 99)));
    Object.assign(p, {intake_date: intake, has_plan: true, plan_status: st, plan_status_date: date, plan_reviewer: "Pat Example"}); return p; };
  const cases = [["", null, "intake"], ["Assigned for Review", status, "intake"], ["Additional Info Required", status, "status"],
    ["Additional Info Required", null, "intake"]];
  for (const [st, date, from] of cases) {
    const p = make(st, date); snapshot(d, [p]);
    const clock = d.rowClock(rowFor(d, p), "plan");
    const want = from === "status" ? status : intake;
    assert.equal(clock.date, d.fmtDate(want), st + " " + from);
    assert.equal(clock.days, d.daysBetween(want, d.STATE.today), st + " " + from);
  }
});

test("Site Plan: the matching task's status date, else the record's opening date", () => {
  const d = load();
  const p = sitePlan(d, [{IsActive: "Y", IsComplete: "N", TaskStatus: "In Review", AssignedTo: "Sam Test", DateStatus: d.fmtDate(ago(d, 5))},
    {IsActive: "Y", IsComplete: "N", TaskStatus: "", AssignedTo: "Pat Example"}]);
  snapshot(d, [p]);
  const tasks = d.tasksFor(p, "lu"), row = rowFor(d, p);
  d.noteSelectedTask(p, "lu", tasks.find(t => t.rev === "Sam Test"));
  assert.equal(d.rowClock(row, "lu").date, d.fmtDate(ago(d, 5)));
  d.noteSelectedTask(p, "lu", tasks.find(t => t.rev === "Pat Example"));
  const opened = d.rowClock(row, "lu");
  assert.equal(opened.date, d.fmtDate(ago(d, 90)));
  assert.match(opened.label, /^Since opened /);
});

test("Issued Permits count calendar days from the issued date; the inspection summary keeps the completion date", () => {
  const d = load();
  const permits = new Map();
  const issued = ago(d, 45), inspected = ago(d, 20);
  d.mergeIssuedRows(permits, [{RecordID: "BLDRES-2099-00801", IssuedDate: d.fmtDate(issued), Status: "Issued", Address: "8 Example Ln"}]);
  const p = permits.get("BLDRES-2099-00801");
  d.mergeIssuedInspectionRows(permits, [{RecordID: p.record_id, InspectionsDone: "1", InspectionsPending: "0",
    LastInspectionDate: d.fmtDate(inspected), LastInspectionType: "Example Framing", LastInspectionResult: "Approved"}]);
  snapshot(d, [p]);
  const clock = d.rowClock(rowFor(d, p), "issued");
  assert.equal(clock.date, d.fmtDate(issued));
  assert.equal(clock.days, d.calendarDaysBetween(issued, d.STATE.today));
  assert.equal(d.fmtDate(p.isd_item.insp.lastDate), d.fmtDate(inspected));
});

test("Online applications: filed date until Intake has a status date; Needs Information from its status date", () => {
  const d = load();
  const permits = new Map(), filed = ago(d, 15), asked = ago(d, 4);
  d.mergeIntakeRows(permits, [
    {RecordID: "BLDRES-2099-00901", FiledDate: d.fmtDate(filed), RecordStatus: "Online Submittal", RecordType: "Building"},
    {RecordID: "BLDRES-2099-00902", FiledDate: d.fmtDate(filed), RecordStatus: "Pending Payment", RecordType: "Building",
      IntakeStatus: "Add'l Info Req'd", IntakeStatusDate: d.fmtDate(asked)}]);
  const fresh = permits.get("BLDRES-2099-00901"), info = permits.get("BLDRES-2099-00902");
  snapshot(d, [fresh, info]);
  const a = d.rowClock(rowFor(d, fresh), "intake"), b = d.rowClock(rowFor(d, info), "needinfo");
  assert.equal(a.date, d.fmtDate(filed));
  assert.equal(b.date, d.fmtDate(asked));
});

// FD1: "Task Active: Yes · complete: No" on every open row said nothing. The
// flags are read aloud and in the hover text, and shown in words only where
// they disagree with the row's group or its status.
test("Full Details shows a task's flags in words only when they disagree; every task's values stay in one fold", () => {
  const d = load(), flags = (status, active, complete, known) => d.reviewFlagsHtml(Object.assign({track: "lu", status,
    active, complete, activityKnown: true, completionKnown: true}, known));
  const quiet = /^<span class="visually-hidden"> Task Active: (Yes · complete: No|No · complete: Yes)<\/span>$/;
  const loud = /^<span class="rd-sub">Task Active: /;
  assert.match(flags("In Review", true, false), quiet);
  assert.match(flags("", true, false), quiet);
  assert.match(flags("Approved", false, true), quiet);
  for (const [why, html] of Object.entries({
    "approved but still open": flags("Approved", true, false),
    "complete but in review": flags("In Review", false, true),
    "complete and still active": flags("Approved", true, true),
    "neither active nor complete": flags("In Review", false, false),
    "activity not reported": flags("In Review", false, false, {activityKnown: false}),
    "completion not reported": flags("In Review", true, false, {completionKnown: false})})) assert.match(html, loud, why);
  assert.match(flags("In Review", true, false, {completionKnown: false}), /complete: Not reported/);
  assert.equal(d.reviewFlagsHtml({track: "plan"}), "", "only Site Plan has the flags");
});

// TRIAL-81: same age, then the older date, then the record number.
test('records of one age keep one order, whatever order they arrive in', () => {
  const D = load();
  const want = [{date: '12/31/2025', id: 'BLD-9'}, {date: '03/06/2026', id: 'BLD-2'}, {date: '03/07/2026', id: 'BLD-1'},
    {date: '03/07/2026', id: 'BLDNRC-1'}, {date: '03/08/2026', id: 'BLD-0'}, {date: '', id: 'BLD-3'}, {date: '', id: 'BLD-4'}];
  for (let turn = 0; turn < want.length; turn++) {
    const mixed = want.slice(turn).concat(want.slice(0, turn)).reverse();
    assert.deepEqual(mixed.sort(D.compareSameAge).map(x => x.id), want.map(x => x.id));
  }
});

test('text that is not a date is no date: it sorts among the undated rows, by record number', () => {
  const D = load();
  const want = [{date: '03/08/2026', id: 'BLD-9'}, {date: '', id: 'BLD-1'}, {date: 'Not reported', id: 'BLD-2'}, {date: '2026-03-01', id: 'BLD-3'},
    {date: '3/1/2026', id: 'BLD-4'}, {date: '02/31/2026', id: 'BLD-5'}, {date: '03/01/2026 08:00', id: 'BLD-6'}, {date: undefined, id: 'BLD-7'}];
  D.STATE.byId = new Map(want.slice().reverse().map(x => [x.id, {}]));
  D.STATE.recordRanks = null;
  const ids = (list, order) => list.slice().reverse().sort(order).map(x => x.id);
  assert.deepEqual(ids(want, D.compareSameAge), want.map(x => x.id));
  // The list's one number gives the same order.
  assert.deepEqual(ids(want, (a, b) => D.tieOrder(a.date, a.id) - D.tieOrder(b.date, b.id)), want.map(x => x.id));
});

test('newest first turns the dates of one age round, not the record numbers, and keeps no date last', () => {
  const D = load();
  // On December 27, 2026 the 23rd and the 24th are both 0 business days old (a holiday and a weekend).
  const want = [{date: '12/24/2026', id: 'BLD-3'}, {date: '12/24/2026', id: 'BLD-4'}, {date: '12/23/2026', id: 'BLD-1'},
    {date: '12/23/2026', id: 'BLD-2'}, {date: '12/31/2025', id: 'BLD-0'}, {date: '', id: 'BLD-5'}, {date: 'Not reported', id: 'BLD-6'}];
  D.STATE.byId = new Map(want.map(x => [x.id, {}]));
  D.STATE.recordRanks = null;
  const place = x => D.newestTie(D.tieOrder(x.date, x.id));
  assert.deepEqual(want.slice().reverse().sort((a, b) => place(a) - place(b)).map(x => x.id), want.map(x => x.id));
  assert.ok(want.every(x => Number.isSafeInteger(place(x))));
  assert.equal(D.newestTie(Infinity), Infinity);
});

test('My Work orders records of one age as the list does', () => {
  const D = load();
  D.STATE.today = new Date(2026, 2, 16);
  D.STATE.byId = new Map();
  // Friday to Sunday share one age in business days; dates by the review's status.
  const group = (id, status, intake) => {
    const p = Object.assign(D.makePermit(id), {has_plan: true, plan_status: 'Additional Info Required', plan_status_date: status,
      plan_reviewer: 'Pat Example', intake_date: intake});
    const tasks = D.reviewTasks(p, 'plan');
    return {p, tasks, owned: tasks, personal: {}};
  };
  const day = n => new Date(2026, 2, n), old = new Date(2026, 1, 2);
  const groups = [group('BLD-3', day(8), old), group('BLD-2', day(8), old), group('BLD-4', day(7), old), group('BLD-5', day(6), old),
    group('BLD-1', new Date(2026, 1, 25), old), group('BLD-6', day(12), old)];
  const ages = Object.fromEntries(groups.map(g => [g.p.record_id, g.owned[0].days]));
  assert.equal(new Set(['BLD-2', 'BLD-3', 'BLD-4', 'BLD-5'].map(id => ages[id])).size, 1, JSON.stringify(ages));
  assert.ok(ages['BLD-1'] > ages['BLD-2'] && ages['BLD-2'] > ages['BLD-6'], JSON.stringify(ages));
  const order = list => D.workQueueMatches(list, '').map(g => g.p.record_id);
  const want = order(groups);
  // The older date first, whatever the number says; the number only within one date.
  assert.deepEqual(want, ['BLD-1', 'BLD-5', 'BLD-4', 'BLD-2', 'BLD-3', 'BLD-6']);
  assert.deepEqual(want.map(id => ages[id]), Object.values(ages).sort((a, b) => b - a));
  assert.deepEqual(order(groups.slice().reverse()), want);
});

test("Site Plan counts every unfinished LM child even when only some appear as open work", () => {
  const d = load();
  const pending = {IsActive: "Y", IsComplete: "N", TaskStatus: "In Review"};
  const done = {IsActive: "N", IsComplete: "Y", TaskStatus: "Approved"};
  for (const other of ["Withdrawn", "Not Required", "Closed", "inactive"]) {
    const hidden = other === "inactive" ? {...pending, IsActive:"N"} : {...pending, TaskStatus:other};
    for (const rows of [[hidden, done], [pending, hidden, done]]) {
      const p = sitePlan(d, rows);
      snapshot(d, [p]);
      const html = d.drawerHtml(p, "lu");
      assert.equal(d.landReadinessFor(p).ready, false);
      assert.ok(html.includes('Agencies Remaining</dt><dd><strong>' + (rows.length - 1) + ' of ' + rows.length + '</strong>'), other + " " + html.match(/Agencies Remaining.{0,75}/));
    }
  }
});

test("Unchanged warnings with quoted text are not announced again", () => {
  let writes = 0, sync;
  const element = () => ({
    get innerHTML(){ return this.value || ""; },
    set innerHTML(html){ this.value = html.replace(/&quot;/g, '"'); }
  });
  const box = element(), record = {record_id:"SITE-TEST", warning:'<p>Check &quot;task&quot;</p>'};
  const target = new Proxy(box, {set(obj, key, value){ writes++; obj[key] = value; return true; }});
  load({document:{readyState:"loading", addEventListener(){}, querySelector(){return target;}, createElement:element},
    keep:fn=>{sync=fn;}, record}, `
    _drawer.id = record.record_id;
    _drawer.temp = record;
    drawerWarningsHtml = p => p.warning;
    keep(syncDrawerWarnings);`);
  sync();
  sync();
  assert.equal(writes, 1);
  record.warning = "";
  sync();
  assert.equal(writes, 2);
});
