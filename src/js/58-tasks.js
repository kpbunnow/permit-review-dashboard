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

// Attach the rows to the permits the other reports made. The list holds only
// the four review tasks the views read a current assignee for (6.26); a
// permit no report lists is not added (until 6.25 the Other reviews view
// listed such permits). Join duplicates of one instance collapse; returns the
// counts the source badge reports.
function mergeTaskRows(permits, rows){
  var skipped = 0;
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) return;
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
