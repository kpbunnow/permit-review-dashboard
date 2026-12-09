// ============================================================================
// WORKFLOW TASKS — the live task list (database-only source, 5.70)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "tasks" (report_scripts.TASKS_SQL): every
// active workflow task on a Building or Zoning permit, one row per task
// instance, read live from Accela. It is the source that reports who a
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
  try { return parseTasksXmlContent(text, sourceLabel || "The workflow task list"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseTasksXmlContent(text, where){
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!tasksRootMatches(root)) {
    throw new Error(where + " is not the dashboard's workflow task list.");
  }
  var details = doc.getElementsByTagNameNS(CONFIG.TASKS.NAMESPACE, "Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = {}, attrs = details[i].attributes;
    for (var a = 0; a < attrs.length; a++) row[attrs[a].name] = attrs[a].value;
    if (!row.RecordID || !row.Task) {
      throw new Error(where + " has an unexpected layout: a row has no RecordID or Task.");
    }
    rows.push(row);
  }
  rows.via = root.getAttribute("DashboardSource") || "";
  return rows;
}

function tasksRootMatches(root){
  return !!root && root.localName === "Report" &&
    (root.namespaceURI === CONFIG.TASKS.NAMESPACE || root.getAttribute("Name") === CONFIG.TASKS.NAMESPACE);
}

// One row as a task object. `id` is the workflow instance (process + step),
// so two tasks with the same name, or a repeated cycle, stay apart (B2).
function workflowTaskFromRow(row){
  var flag = function(v){ v = clean(v).toUpperCase(); return v === "Y" ? true : v === "N" ? false : null; };
  return {
    id: clean(row.ProcessId) + "/" + clean(row.StepId),
    task: clean(row.Task), parent: clean(row.ParentTask),
    status: clean(row.Status), statusRaw: clean(row.StatusDate), date: parseDate(clean(row.StatusDate)),
    due: parseDate(clean(row.DueDate)),
    active: flag(row.Active), complete: flag(row.Complete),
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

// Attach the rows to the permits the other reports made. A permit only in
// this list is added only when it has an open task for the Other reviews view
// (5.73; say Fire or Plumbing): one whose only tasks belong to other views
// would be a permit with nothing to show. Join duplicates of one instance
// collapse; returns the counts the source badge reports.
function mergeTaskRows(permits, rows){
  var skipped = 0, touched = [], extra = new Map();
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var alias = recordNumberKey(rid);
    var p = permits.get(rid) || extra.get(alias);
    if (!p) { p = makePermit(rid); extra.set(alias, p); }
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    // Permits here are this combine's own copies (mergeMainSnapshot), so a
    // new list never reaches a cached snapshot.
    if (!p.wf_tasks) { p.wf_tasks = []; touched.push(p); }
    var t = workflowTaskFromRow(row);
    offerRecordIdentity(p, [row.AccelaID1, row.AccelaID2, row.AccelaID3], "tasks");
    if (p.wf_tasks.some(function(x){ return x.id === t.id; })) return;
    p.wf_tasks.push(t);
  });
  touched.forEach(function(p){ p.oth_tasks = otherReviewTasks(p); p.has_oth = p.oth_tasks.length > 0; });
  extra.forEach(function(p){ if (p.has_oth) permits.set(p.record_id, p); });
  return { rows: rows.length, skipped: skipped };
}

// The task names other views already show (CONFIG.TASKS.TRACK_TASKS) and
// CONFIG.TASKS.NOT_OTHER: what Other reviews leaves out.
function otherReviewExcluded(name){
  var key = taskNameKey(name), names = (CONFIG.TASKS.NOT_OTHER || []).slice();
  Object.keys(CONFIG.TASKS.TRACK_TASKS).forEach(function(id){ names = names.concat(CONFIG.TASKS.TRACK_TASKS[id]); });
  return names.some(function(n){ return taskNameKey(n) === key; });
}

// A permit's tasks for the Other reviews view, in the shape task-list tracks
// use (as Site Plan's). Explicitly active and not explicitly finished. One
// lifecycle rule for the list, its cards and filters, My work and workload
// (roadmap R3, 5.78; othTaskOpen): a task with Complete=N is open, even when
// its status says Approved (it still has to be advanced in Accela); one whose
// completion is not reported is listed as "Completion not reported" so it is
// verified, never silently counted as finished or as ordinary open work.
function otherReviewTasks(p){
  return (p.wf_tasks || []).filter(function(t){
    return t.active === true && t.complete !== true && !otherReviewExcluded(t.task);
  }).map(function(t){
    var label = t.parent && taskNameKey(t.parent) !== taskNameKey(t.task) ? t.parent + " \u203a " + t.task : t.task;
    return { id: "wf:" + t.id, key: "wf:" + t.id, task: t.task, parent: t.parent, label: label,
      status: t.status, date: t.date, rawDate: t.statusRaw,
      active: true, activityKnown: true, complete: t.complete === false ? false : null,
      completionKnown: t.complete === false,
      reviewer: t.assignedTo, dept: t.assignedDept, actionBy: t.actionBy, actionDept: t.actionDept,
      assignedDate: t.assignedDate, comments: t.comments };
  });
}

// Shared status words decide the card; no status yet is "In line" unless
// someone already has it. A status nobody mapped stays "Other", never guessed.
// Two lifecycle cases come first (roadmap R3): completion not reported needs
// verification; an approval on a task that is explicitly unfinished still
// needs its next step in Accela, so it is ours, not done.
var SUB_OTH_VERIFY = "Completion not reported", SUB_OTH_ADVANCE = "Approved, not yet advanced";
function otherReviewCategory(t){
  if (t.completionKnown !== true) return [CAT_NEEDS_REV, SUB_OTH_VERIFY];
  var status = collapse(t.status);
  if (!status) return t.reviewer ? [CAT_NEEDS_REV, SUB_UNDER] : [CAT_IN_LINE, null];
  var c = categorizeStatus(t.status);
  if (c[0] === CAT_REV_DONE) return [CAT_NEEDS_REV, SUB_OTH_ADVANCE];
  return c;
}

// Is an Other reviews task current work? Everything the view lists is:
// active and not explicitly complete (otherReviewTasks). Filters, My work
// and workload use this, not the Site Plan rule, which needs Complete=N.
function othTaskOpen(t){
  return t.active === true && t.complete !== true;
}

function taskNameKey(name){ return clean(name).toLowerCase().replace(/\s+/g, ""); }

// The live task behind one fixed review task (REVIEW_TRACKS task id: plan,
// zon, land, hld), or null when the task list does not report one: not
// loaded, or that review is not active in Accela. With two active
// instances, the most recently assigned (liveTasksFor gives all of them).
function liveTaskFor(p, taskId){
  return liveTasksFor(p, taskId)[0] || null;
}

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
    return t.active === true && names.indexOf(taskNameKey(t.task)) >= 0;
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

// Who a fixed review task is with, as the page shows it:
//   known: true  - the live list reports the task: `name` is its CURRENT
//                  assignee ("" = nobody yet), with date and department.
//   known: false - not reported: `name` is the last person who acted (from
//                  the report), shown as "Last action by", never as owner.
// actionBy is always the last actor, kept for completed-work history.
// This inference is deliberately narrow and always labelled in the UI.
// Never replace a reported assignee, or borrow an actor from another instance.
function approvalAssignee(status, assignedTo, actionBy){
  if (clean(assignedTo)) return "";
  return CONFIG.APPROVAL_ASSIGNMENT_STATUSES.indexOf(collapse(status)) >= 0 ? clean(actionBy) : "";
}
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
