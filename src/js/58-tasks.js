// ============================================================================
// WORKFLOW TASKS — the live task list (database-only source, 5.70)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "tasks" (report_scripts.TASKS_SQL): every
// active workflow task on a Building or Zoning permit, one row per task
// instance, read live from Accela. It is the only source that says who a
// review is assigned to NOW. The active-workflow report only names the last
// person who acted ("action by"), and a reassigned task used to be shown,
// and put in My work, under its previous actor (independent review
// 2026-12-07, finding 3; roadmap A3).
//
// Rows attach to permits already read from the other reports as p.wf_tasks
// (new arrays and objects each time; the snapshot itself is never touched).
// When this source is missing (no access to the link, still loading, a
// downloaded file), every fixed review says "Last action by", never
// "Assigned to", and My work does not guess an owner.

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
    var p = permits.get(rid) || extra.get(rid);
    if (!p) { p = makePermit(rid); extra.set(rid, p); }
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    // Permits here are this combine's own copies (mergeMainSnapshot), so a
    // new list never reaches a cached snapshot.
    if (!p.wf_tasks) { p.wf_tasks = []; touched.push(p); }
    var t = workflowTaskFromRow(row);
    if (p.wf_tasks.some(function(x){ return x.id === t.id; })) return;
    p.wf_tasks.push(t);
    takeFirst(p, "accela_id1", clean(row.AccelaID1));
    takeFirst(p, "accela_id2", clean(row.AccelaID2));
    takeFirst(p, "accela_id3", clean(row.AccelaID3));
  });
  touched.forEach(function(p){ p.oth_tasks = otherReviewTasks(p); p.has_oth = p.oth_tasks.length > 0; });
  extra.forEach(function(p, rid){ if (p.has_oth) permits.set(rid, p); });
  return { rows: rows.length, skipped: skipped };
}

// The task names other views already show (CONFIG.TASKS.TRACK_TASKS) and
// CONFIG.TASKS.NOT_OTHER: what Other reviews leaves out.
function otherReviewExcluded(name){
  var key = taskNameKey(name), names = (CONFIG.TASKS.NOT_OTHER || []).slice();
  Object.keys(CONFIG.TASKS.TRACK_TASKS).forEach(function(id){ names = names.concat(CONFIG.TASKS.TRACK_TASKS[id]); });
  return names.some(function(n){ return taskNameKey(n) === key; });
}

// A permit's open tasks for the Other reviews view, in the shape task-list
// tracks use (as Site Plan's). Only explicitly active, unfinished tasks:
// the list holds no completed work, and an unknown flag is not "open".
function otherReviewTasks(p){
  return (p.wf_tasks || []).filter(function(t){
    return t.active === true && t.complete !== true && !otherReviewExcluded(t.task);
  }).map(function(t){
    var label = t.parent && taskNameKey(t.parent) !== taskNameKey(t.task) ? t.parent + " \u203a " + t.task : t.task;
    return { id: "wf:" + t.id, key: "wf:" + t.id, task: t.task, parent: t.parent, label: label,
      status: t.status, date: t.date, rawDate: t.statusRaw,
      active: true, activityKnown: true, complete: false, completionKnown: t.complete === false,
      reviewer: t.assignedTo, dept: t.assignedDept, actionBy: t.actionBy, actionDept: t.actionDept,
      assignedDate: t.assignedDate, comments: t.comments };
  });
}

// Shared status words decide the card; no status yet is "In line" unless
// someone already has it. A status nobody mapped stays "Other", never guessed.
function otherReviewCategory(t){
  var status = collapse(t.status);
  if (!status) return t.reviewer ? [CAT_NEEDS_REV, SUB_UNDER] : [CAT_IN_LINE, null];
  return categorizeStatus(t.status);
}

function taskNameKey(name){ return clean(name).toLowerCase().replace(/\s+/g, ""); }

// The live task behind one fixed review task (REVIEW_TRACKS task id: plan,
// zon, land, hld), or null when the task list does not report one: not
// loaded, or that review is not active in Accela. With two active
// instances, the most recently assigned.
function liveTaskFor(p, taskId){
  var names = (CONFIG.TASKS.TRACK_TASKS[taskId] || []).map(taskNameKey);
  if (!p || !p.wf_tasks || !names.length) return null;
  var found = p.wf_tasks.filter(function(t){
    return t.active === true && names.indexOf(taskNameKey(t.task)) >= 0;
  });
  found.sort(function(a, b){
    return (b.assignedDate ? b.assignedDate.getTime() : 0) - (a.assignedDate ? a.assignedDate.getTime() : 0);
  });
  return found[0] || null;
}

// Who a fixed review task is with, as the page shows it:
//   known: true  - the live list reports the task: `name` is its CURRENT
//                  assignee ("" = nobody yet), with date and department.
//   known: false - not reported: `name` is the last person who acted (from
//                  the report), shown as "Last action by", never as owner.
// actionBy is always the last actor, kept for completed-work history.
function taskAssignment(p, taskId, prefix){
  var lastActor = clean(p[prefix + "_reviewer"]);
  var live = liveTaskFor(p, taskId);
  if (!live) return { known: false, name: lastActor, actionBy: lastActor, date: null, dept: "" };
  return { known: true, name: live.assignedTo, actionBy: live.actionBy || lastActor,
           date: live.assignedDate, dept: live.assignedDept };
}
