// ============================================================================
// RECORD FACTS — which task a row stands for, and Site Plan LM readiness,
// decided once per snapshot (refactoring plan R2, 7.09)
// ============================================================================
// Before 7.09 each consumer chose its own task. A Historic permit with both
// tasks open, filtered to the second reviewer, showed that task on the row's
// line while its age, date, sort order and copied list row came from the
// first. Site Plan alone kept the filtered task (on the row element,
// `_landLine`). Now the row's line, age badge, date, sort, Copy list and
// Full details all read the same selection, held by record identity.
//
// Two tasks are kept distinct:
//   defaultTask   the task that decides the record's status (no filters).
//   selectedTask  the task the current filters and search picked for the
//                 row's line; the default when they pick none or the same.
// The task list itself (tasksFor) and LM readiness are calculated once for
// each loaded snapshot (renderAll) and reused; a refresh builds new permit
// objects, so an entry for an older object is never returned.

function defaultTask(p, track){
  return p ? primaryReviewTask(tasksFor(p, track), track) : null;
}

// The filters' choice for this record and track in this snapshot, else the
// default. STATE.lineTasks: record id -> {p, track, task}.
function selectedTask(p, track){
  var hit = p && STATE.lineTasks ? STATE.lineTasks.get(p.record_id) : null;
  if (hit && hit.p === p && hit.track === track) return hit.task;
  return defaultTask(p, track);
}

// Record the task the row's line shows (filterRecords). The stored task is
// the track's own, never a view's regrouped copy. Returns true when the
// choice changed, so the caller redraws that row's dates.
function noteSelectedTask(p, track, task){
  if (!STATE.lineTasks) STATE.lineTasks = new Map();
  var hit = STATE.lineTasks.get(p.record_id);
  var own = task ? tasksFor(p, track).filter(function(t){ return t.id === task.id; })[0] || task : null;
  var def = defaultTask(p, track);
  // The default needs no entry; keeping none means a stale one cannot linger.
  if (!own || (def && own.id === def.id)) {
    if (!hit) return false;
    STATE.lineTasks.delete(p.record_id);
    // Only an entry this row's clock was reading changes what it shows.
    return hit.p === p && hit.track === track;
  }
  if (hit && hit.p === p && hit.track === track && hit.task.id === own.id) return false;
  STATE.lineTasks.set(p.record_id, {p: p, track: track, task: own});
  return true;
}

// The task whose own date and stage a record's clock uses instead of its
// track's row values, or null when those values already describe it. Site
// Plan always reads its task (the row values describe the default, which is
// the same task); any track does when the filters picked a task other than
// the default.
function clockTask(p, track){
  if (!p) return null;
  // No pick for this record (the usual case): the default, which only Site
  // Plan reads here. noteSelectedTask never stores the default.
  if (!clockPicked(p, track)) return track === "lu" ? defaultTask(p, track) : null;
  return STATE.lineTasks.get(p.record_id).task;
}

// Whether the filters picked a task other than the default for this record
// and track in this snapshot.
function clockPicked(p, track){
  var hit = STATE.lineTasks ? STATE.lineTasks.get(p.record_id) : null;
  return !!hit && hit.p === p && hit.track === track;
}

// ----------------------------------------------------------------------------
// The row's clock from the record (refactoring plan R3, 7.10)
// ----------------------------------------------------------------------------
// Before 7.10 the age badge, its colour, the date, the sort order and the
// copied list rebuilt a row's dates from its HTML data attributes, and the
// sort read its number off the row element (`_sortDays`). They now come from
// the record and the selected task, found by record identity, so nothing a
// decision rests on is kept on the page. The data attributes stay for the
// stylesheet, the browser checks and the Metrics panel, written from the same
// values.

// The filter and age state a record's row is drawn from, calculated once per
// snapshot (renderAll clears STATE.recordFacts) and reused by the full row,
// its placeholder and its clock. A permit object outside the snapshot (a test,
// an older object) is calculated fresh and never cached.
function recordFacts(p){
  var day = STATE.today.getTime();
  var current = STATE.byId && STATE.byId.get(p.record_id) === p;
  var hit = current && STATE.recordFacts ? STATE.recordFacts.get(p.record_id) : null;
  if (hit && hit.p === p && hit.day === day) return hit;
  hit = {p: p, day: day, f: recordFilterState(p), a: recordAgeState(p)};
  if (current) {
    if (!STATE.recordFacts) STATE.recordFacts = new Map();
    STATE.recordFacts.set(p.record_id, hit);
  }
  return hit;
}

// Everything a search can find on a record, lower case (buildSearchBlob):
// built once per snapshot and kept with its facts, not in a page attribute
// (refactoring plan R4, 7.11). Before, every row carried it as data-search,
// built again when the row was drawn in full, and the filter read it back
// off the element. For the issued permits that is the bulk of the list's
// HTML, contacts included.
function recordSearchText(p){
  var facts = recordFacts(p);
  if (facts.search === undefined)
    facts.search = buildSearchBlob(p, Object.values(p.contacts), Object.values(p.designers));
  return facts.search;
}
function rowSearchText(r){
  var p = STATE.byId ? STATE.byId.get(r.getAttribute("data-record-id")) : null;
  return p ? recordSearchText(p) : "";
}

function clockDays(x){
  if (x === null || x === undefined || x === "") return null;
  var n = parseInt(x, 10);
  return isNaN(n) ? null : n;
}

// Which clock a record's age runs on in view `rt`: the task's own status date
// once someone has acted, the intake (or the view's start) date until then.
// Returns {days, date, label, from, cat, sub}; cat and sub are the stage the
// age limits are looked up for. The age badge, the date, the sort order and
// the copied list (6.58) all read it.
function recordClock(p, rt){
  var start = reviewTypeDef(rt).startLabel || "intake";
  if (!p) return {days: null, date: "", label: "Since " + start + " ", cat: "", sub: "",
    from: (start === "intake" ? "intake" : "the date it was " + start) + ",  (no review action recorded yet)"};
  var facts = recordFacts(p), trk = trackFor(rt);
  var line = clockTask(p, trk);
  // Without a filter's pick the clock depends only on the snapshot's record,
  // the track and the start label, so each is worked out once per snapshot.
  var key = clockPicked(p, trk) ? null : trk + "|" + start;
  if (key && facts.clocks && facts.clocks[key]) return facts.clocks[key];
  var clock = clockFrom(p, facts, trk, start, line);
  if (key) { if (!facts.clocks) facts.clocks = {}; facts.clocks[key] = clock; }
  return clock;
}

function clockFrom(p, facts, trk, start, line){
  var a = facts.a, v = trackRowValues(p, trk, facts.f, a);
  // A record-only track may own a different start date from the review
  // intake date on the joined record. An explicitly missing start stays
  // unknown rather than borrowing another source's date.
  var startDays = a.intakeDays, startTxt = a.intakeTxt || "";
  if (v.startdays !== undefined) { startDays = v.startdays; startTxt = v.starttxt || ""; }
  startDays = clockDays(startDays);
  var days = clockDays(v.days), stxt = v.stxt || "", wait = !!v.waiting, cat = v.cat || "", sub = v.sub || "";
  if (line) {
    wait = countFromIntake(line.status) || !line.date;
    days = clockDays(line.days);
    stxt = fmtDate(line.date);
    cat = line.cat || ""; sub = line.sub || "";
  }
  if (trk === "cof" && p.cof_item) {
    var task = p.cof_item.coTask;
    var source = p.cof_item.sinceStatus ? "certificate task status date" : !task.start ? "issue date" : task.startFrom === "previous" ?
      "earlier workflow step (estimated start)" : "certificate task start";
    return { days: days, date: stxt, label: "Since " + source + " " + stxt, cat: cat, sub: sub,
             from: "the " + source + ", " + stxt };
  }
  if (!wait && days !== null) {
    return { days: days, date: stxt, label: "Since status " + stxt, cat: cat, sub: sub,
             from: "the review's status date, " + stxt };
  }
  if ((trk === "iss" || p.intake_from === "issuance") && issuanceUsesFiled(p)) start = "filed";
  if (p.from_task_list) {
    return { days: startDays, date: startTxt, label: "Since earliest task date " + startTxt, cat: cat, sub: sub,
             from: "the earliest assignment or status date, " + startTxt };
  }
  var none = trk === "lu" && !line ? landUseNoTaskWords(p) : null;   // D-68
  return { days: startDays, date: startTxt, label: "Since " + start + " " + startTxt, cat: cat, sub: sub,
           from: (start === "intake" ? "intake" : "the date it was " + start) + ", " + startTxt + " (" + (none ? none.clock : "no review action recorded yet") + ")" };
}

// What a row sorts on, by record identity: {days, tie}, its age and its place
// among rows of that age (updateHeaderDates fills STATE.rowAges from
// recordClock, once per snapshot and view; renderAll clears it).
var NO_ROW_SORT = {days: null, tie: Infinity};
function rowSort(id){
  return (STATE.rowAges && STATE.rowAges.get(id)) || NO_ROW_SORT;
}
function rowAge(id){ return rowSort(id).days; }

// TRIAL-81: rows of the same age keep one stated order in every redraw and
// view, whatever order the reports named them in: the older date first (several
// dates share an age: a weekend, a holiday), then the record number. No
// date comes last. The list (so Copy list too) and My work both use it; a list
// that runs newest first turns the dates round (newestTie). a, b: {date: as shown, "MM/DD/YYYY", id}.
function compareSameAge(a, b){
  var x = dateOrder(a.date), y = dateOrder(b.date);
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
// 20260307 for "03/07/2026". Text that is not such a date (a source's raw
// value, for which the row shows no date) is no date.
var NO_DATE_ORDER = 99999999;
function dateOrder(shown){
  var m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(shown || "");
  return m && buildDate(+m[3], +m[1], +m[2]) ? +m[3] * 10000 + +m[1] * 100 + +m[2] : NO_DATE_ORDER;
}
// The same order as one number for the list, which redraws 50,000 rows: the
// date, then the record number's place among the snapshot's (at most 10
// million, so the number stays exact).
function tieOrder(date, id){
  if (!STATE.recordRanks) {
    STATE.recordRanks = new Map();
    STATE.dateOrders = new Map();       // 50,000 permits share a thousand dates
    Array.from(STATE.byId ? STATE.byId.keys() : []).sort(function(a, b){ return a < b ? -1 : a > b ? 1 : 0; })
      .forEach(function(key, i){ STATE.recordRanks.set(key, i); });
  }
  var rank = STATE.recordRanks.get(id), day = STATE.dateOrders.get(date);
  if (day === undefined) { day = dateOrder(date); STATE.dateOrders.set(date, day); }
  return day * 10000000 + (rank === undefined ? 9999999 : rank);
}

// The same place for a list that runs newest first: the newer date first, then
// the record number; no date still last. 7.61: Intake sorted newest first
// showed December 23 above December 24, because a holiday gave both 0 days.
function newestTie(tie){
  var day = Math.floor(tie / 10000000);
  return day >= NO_DATE_ORDER ? tie : tie - 2 * day * 10000000;
}

// Site Plan LM readiness for this snapshot: the value renderAll calculated,
// or a fresh calculation for a permit object outside it. The list badge,
// the LM queues, Full details, My work and the data checks all read this.
function landReadinessFor(p){
  var cached = p && STATE.landReadiness && STATE.byId && STATE.byId.get(p.record_id) === p ?
    STATE.landReadiness.get(p.record_id) : null;
  return cached || landUseReadiness(p);
}

// How many records are ready, and how many need their LM workflow checked.
// Pure. Only an explicit `ready` counts, so missing or conflicting evidence
// (which landUseReadiness never marks ready) cannot raise the alert.
function landReadyCounts(readiness){
  var out = {ready: 0, check: 0, one: 0};
  (readiness || new Map()).forEach(function(r){
    if (r && r.ready === true) out.ready++;
    if (r && r.check) out.check++;
    if (r && r.remainingId) out.one++;      // SP2: one agency remaining
  });
  return out;
}

// Whether the Site Plan copy may be called live at `now`. Kept apart from
// readiness: the answer ages with the clock (the minute timer re-reads it),
// so a loaded copy loses its live designation without a reload.
function landSourceCurrent(meta, now){
  return !!meta && meta.via === "database" && meta.freshness === "live" && freshnessState(meta, now) === "current";
}
