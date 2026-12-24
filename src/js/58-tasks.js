// ============================================================================
// WORKFLOW TASKS — the live task list (database-only source, 5.70)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "tasks" (report_scripts.TASKS_SQL): the
// active Plan, Zoning, Landmark and Local Historic Review tasks on a Building
// or Zoning permit (only those since 6.26), one row per task instance, read
// live from Accela. It is the source that reports who a
// review is assigned to NOW. The active-workflow report only names the last
// person who acted ("action by"), and a reassigned task used to be shown,
// and put in My work, under its previous actor (independent review
// 2026-12-07, finding 3; roadmap A3).
//
// Rows attach to permits already read from the other reports as p.wf_tasks
// (new arrays and objects each time; the snapshot itself is never touched).
// When this source is missing (no access to the link, still loading, a
// downloaded file), fixed reviews normally say "Last action by" and do not guess an owner.
// Staff explicitly authorized an exception for approval actors (6.07);
// approvalAssignee below labels that fallback and never overrides assignment.

// Turn the task list's XML into rows, refusing anything else.
function parseTasksXml(text, sourceLabel){
  return parseSourceRows(text, sourceLabel || "The workflow task list", {
    namespace: CONFIG.TASKS.NAMESPACE, what: "workflow task list",
    check: function(row){ return !row.RecordID || !row.Task ? "a row has no RecordID or Task." : ""; }
  });
}

function tasksRootMatches(root){ return reportRootMatches(root, CONFIG.TASKS.NAMESPACE); }

// One row as a task object. `id` is the workflow instance (process + step),
// so two tasks with the same name, or a repeated cycle, stay apart (B2).
function workflowTaskFromRow(row){
  return {
    id: clean(row.ProcessId) + "/" + clean(row.StepId),
    task: clean(row.Task), parent: clean(row.ParentTask),
    status: clean(row.Status), statusRaw: clean(row.StatusDate), date: parseDate(clean(row.StatusDate)),
    due: parseDate(clean(row.DueDate)),
    active: workflowFlag(row.Active), complete: workflowFlag(row.Complete),
    // Full validated times for ORDERING (roadmap R10, 5.77): the day-only
    // dates above and below are for display and ages. Two assignments on one
    // day used to tie at midnight and the earlier assignee could win.
    statusAt: workflowTime(row.StatusDate), assignedAt: workflowTime(row.AssignedDate),
    assignedTo: clean(row.AssignedTo), assignedDate: parseDate(clean(row.AssignedDate)),
    assignedDept: clean(row.AssignedDept),
    actionBy: clean(row.ActionBy), actionDept: clean(row.ActionDept),
    comments: clean(row.Comments)
  };
}

// Attach the rows to the permits the other reports made. The list holds only
// the four review tasks the views read a current assignee for (6.26); a
// permit no report lists is not added (until 6.25 the Other reviews view
// listed such permits), except a Zoning Letter (6.87, taskAddsRecord).
// Join duplicates of one instance collapse; returns the counts the source
// badge reports.
function mergeTaskRows(permits, rows){
  var skipped = 0;
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p && taskAddsRecord(rid, row)) p = recordFromTask(permits, rid);
    if (!p) return;
    // 7.54: the issuance answer, read first, may already have made the letter;
    // so may Issued permits' list (TRIAL-103). None of those says that its
    // Zoning Review is open, so without this it was not in Sign/Letter.
    if (noReviewReported(p) && taskAddsRecord(rid, row)) listFromTask(p);
    // Every open Zoning Review task of a record built here is offered: the
    // latest one sets its status (adoptTrack keeps the newest), as the
    // report does for the records it lists.
    if (p.from_task_list && taskAddsRecord(rid, row)) adoptTaskRow(p, row);
    // Permits here are this combine's own copies (mergeMainSnapshot), so a
    // new list never reaches a cached snapshot.
    if (!p.wf_tasks) p.wf_tasks = [];
    var t = workflowTaskFromRow(row);
    offerRecordIdentity(p, [row.AccelaID1, row.AccelaID2, row.AccelaID3], "tasks");
    if (p.wf_tasks.some(function(x){ return x.id === t.id; })) return;
    p.wf_tasks.push(t);
  });
  return { rows: rows.length, skipped: skipped };
}

// 6.87: a record type no report lists but this live list does (Zoning
// Letters, CONFIG.TASKS.ADD_RECORD_PREFIXES): its active Zoning Review task.
function taskAddsRecord(rid, row){
  var id = clean(rid).toUpperCase();
  if (!(CONFIG.TASKS.ADD_RECORD_PREFIXES || []).some(function(x){ return id.indexOf(x) === 0; })) return false;
  if (!taskRowOpen(row)) return false;
  return CONFIG.TASKS.TRACK_TASKS.zon.some(function(n){ return taskNameKey(n) === taskNameKey(row.Task); });
}

// The record, built from its task row as the active workflow report would
// list it: address, description, the current task, and the Zoning Review
// status, last actor, status date and comments. It has no contacts and no
// balance (the task list reads neither), and no Building Code review.
function recordFromTask(permits, rid){
  var p = makePermit(rid);
  permits.set(rid, p);
  return listFromTask(p);
}

function listFromTask(p){
  p.has_zon = true;
  p.from_task_list = true;
  return p;
}

// Known from the issuance answer or a list of records (Issued permits, Online
// intake, Certificate of Occupancy), and from no report of its reviews.
function noReviewReported(p){
  var listed = false;
  var reviewed = Object.keys(REVIEW_TRACKS).some(function(track){
    if (!trackPresent(p, track)) return false;
    if (track !== "iss" && REVIEW_TRACKS[track].kind !== "record") return true;
    listed = true;
    return false;
  });
  return listed && !reviewed;
}

// One open Zoning Review task's facts onto a record built from the list.
// Its age: the task list carries no intake date, so the record is aged from
// the earliest assigned or status date of its tasks. Keep this distinction
// in the row's age title and Full details.
function adoptTaskRow(p, row){
  takeFirst(p, "address", fmtAddress(clean(row.Address)));
  takeFirst(p, "description", clean(row.Description));
  if (!p.task) p.task = clean(row.Task);
  adoptTrack(p, "zon", clean(row.Status), clean(row.ActionBy), parseDate(clean(row.StatusDate)),
    clean(row.Comments), clean(row.StatusDate));
  [clean(row.AssignedDate), clean(row.StatusDate)].forEach(function(raw){
    var d = parseDate(raw);
    if (d && (!p.intake_date || d < p.intake_date)) { p.intake_raw = raw; p.intake_date = d; p.intake_from = "tasks"; }
  });
}

function taskNameKey(name){ return clean(name).toLowerCase().replace(/\s+/g, ""); }

// Every active instance of a fixed review task, the current one first
// (roadmap R10): latest full assignment time, then latest status time, then
// the higher workflow instance (process, then step) so a true tie is decided
// the same way whatever order the rows arrived in. A missing time sorts after
// any known one. Concurrent instances are kept, not dropped: the details
// window lists the others (taskAssignment().others).
function liveTasksFor(p, taskId){
  var names = (CONFIG.TASKS.TRACK_TASKS[taskId] || []).map(taskNameKey);
  if (!p || !p.wf_tasks || !names.length) return [];
  var found = p.wf_tasks.filter(function(t){
    return taskActive(t) && names.indexOf(taskNameKey(t.task)) >= 0;
  });
  return found.sort(compareLiveTasks);
}

function compareLiveTasks(a, b){
  var byTime = function(x, y){
    if (x === y) return 0;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return y - x;
  };
  return byTime(a.assignedAt, b.assignedAt) || byTime(a.statusAt, b.statusAt) ||
    compareInstanceIds(b.id, a.id);
}

// Compare "process/step" ids numerically where they are numbers.
function compareInstanceIds(a, b){
  var pa = String(a).split("/"), pb = String(b).split("/");
  for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
    var x = pa[i] || "", y = pb[i] || "";
    var nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    var c = nx && ny ? (+x) - (+y) : (x < y ? -1 : x > y ? 1 : 0);
    if (c) return c;
  }
  return 0;
}

// The person who approved a task nobody is assigned to, as its holder: an
// Approved task's last actor (CONFIG.APPROVAL_ASSIGNMENT_STATUSES), else "".
// This inference is deliberately narrow and always labelled in the UI.
// Never replace a reported assignee, or borrow an actor from another instance.
function approvalAssignee(status, assignedTo, actionBy){
  if (clean(assignedTo)) return "";
  return CONFIG.APPROVAL_ASSIGNMENT_STATUSES.indexOf(collapse(status)) >= 0 ? clean(actionBy) : "";
}

// Who a fixed review task is with, as the page shows it:
//   known: true  - the live list reports the task: `name` is its CURRENT
//                  assignee ("" = nobody yet), with date and department.
//   known: false - not reported: `name` is the last person who acted (from
//                  the report), shown as "Last action by", never as owner.
// actionBy is always the last actor, kept for completed-work history.
function taskAssignment(p, taskId, prefix){
  var lastActor = clean(p[prefix + "_reviewer"]);
  var all = liveTasksFor(p, taskId), live = all[0];
  if (!live) {
    var inferred = approvalAssignee(p[prefix + "_status"], "", lastActor);
    return {known: !!inferred, basis: inferred ? "approval" : "unknown", name: lastActor,
      actionBy: lastActor, date: null, dept: "", others: []};
  }
  var owner = approvalAssignee(p[prefix + "_status"], live.assignedTo, approvalAssignee(live.status, "", live.actionBy));
  return { known: true, basis: owner ? "approval" : "known", name: live.assignedTo || owner, actionBy: live.actionBy || lastActor,
           date: live.assignedDate, dept: live.assignedDept,
           others: all.slice(1).map(function(t){
             var fallback = approvalAssignee(t.status, t.assignedTo, t.actionBy);
             return {name: t.assignedTo || fallback, basis: fallback ? "approval" : "known", date: t.assignedDate, id: t.id};
           }) };
}
