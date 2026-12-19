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

// The task whose own date and stage a row's clock must use instead of the
// row's written attributes, or null when those attributes already describe
// it. Site Plan always reads its task (its attributes describe the default,
// which is the same values); any track does when the filters picked a task
// other than the default.
function rowSelectedTask(r, rt){
  var p = STATE.byId ? STATE.byId.get(r.getAttribute("data-record-id")) : null;
  if (!p) return null;
  var track = trackFor(rt), task = selectedTask(p, track);
  if (!task) return null;
  if (track === "lu") return task;
  var def = defaultTask(p, track);
  return def && def.id !== task.id ? task : null;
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
  var out = {ready: 0, check: 0};
  (readiness || new Map()).forEach(function(r){
    if (r && r.ready === true) out.ready++;
    if (r && r.check) out.check++;
  });
  return out;
}

// Whether the Site Plan copy may be called live at `now`. Kept apart from
// readiness: the answer ages with the clock (the minute timer re-reads it),
// so a loaded copy loses its live designation without a reload.
function landSourceCurrent(meta, now){
  return !!meta && meta.via === "database" && meta.freshness === "live" && freshnessState(meta, now) === "current";
}
