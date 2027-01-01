// ============================================================================
// SITE PLAN — the Site Plan Review section and its (Land Use) report
// ============================================================================
//
// The report "Land Use Active Workflow Tasks" has one row per active workflow
// task on a land use record (LNDUSE / LNDMAP / LNDMAC / LNDSPR), plus the
// "LM Agency Verification" subtasks while that parent task is active. Here the
// rows become one record each, holding its tasks as a list (p.lu_tasks); the
// lu track in REVIEW_TRACKS reads that list, and the generic list, filters,
// metrics, drawer and email machinery do the rest.
//
// The report names its columns after its textboxes (Det_RecordId, Det_Task,
// ...); a later version that names them after its fields (RecordId, Task) is
// read the same way. Unlike the Historic report the names say what each
// column holds, so a re-ordered report cannot be misread.
//
// Both database queries cover records opened in the past calendar year.
// A published report or downloaded file may cover a shorter period.

// A row's value by column name (the parser has already dropped the
// textboxes' Det_ prefix, so both spellings arrive as one).
function luVal(row, name){
  return cellVal(row, name);
}

// "123 N MAIN ST, #2, MADISON, WI 53703" -> "123 N MAIN ST, #2": the city,
// state and ZIP are the same on every Madison record and cost a line.
function luStreet(raw){
  var s = clean(raw).replace(/\s{2,}/g, " ");
  s = s.replace(/,\s*[^,]*,\s*[A-Z]{2}(?:\s*\d{5}(?:-\d{4})?)?\s*$/, "");
  s = s.replace(/,\s*[A-Z]{2}(?:\s*\d{5}(?:-\d{4})?)?\s*$/, "");
  return s.replace(/[,\s]+$/, "").trim();
}

// "Jane Doe" + "Example LLC" -> "Jane Doe (Example LLC)"; either alone as is.
function luContactName(name, org){
  name = clean(name); org = clean(org);
  if (name && org && name.toLowerCase() !== org.toLowerCase()) return name + " (" + org + ")";
  return name || org;
}

// A land use task's card category, as [category, sub] ([null, null] for a
// task that no longer counts). See CONFIG.LAND_USE.STATUS_RULES.
var LU_RULE_CATEGORIES = {
  needs: function(sub){ return [CAT_NEEDS_REV, sub === "received" ? SUB_REV_RECEIVED : SUB_UNDER]; },
  applicant: function(){ return [CAT_ON_APPL, SUB_REV_NEEDED]; },
  done: function(){ return [CAT_REV_DONE, SUB_APPROVED]; }
};
// With its record `p`, two rules more: a Traffic Engineering step left open is
// not listed beside other work (D-139), and the LM parent waits for the
// applicant when every open agency does (D-138).
function landUseCategory(t, p){
  if (p && landUseSpareStep(t, p)) return [null, null];
  if (p && collapse(t.task) === collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK) && landUseTaskOpen(t) && landUseReadiness(p).waiting)
    return [CAT_ON_APPL, SUB_LM_APPLICANT];
  return landUseStatusCategory(t);
}
function landUseStatusCategory(t){
  var status = collapse(t.status);
  if (t.complete) return [CAT_REV_DONE, SUB_APPROVED];
  // Inactive unfinished children are retained as readiness evidence, not
  // presented as current assigned workload.
  if (t.activityKnown && !t.active) return [null, null];
  if (STATUS_INACTIVE[status]) return [null, null];
  if (!status) return t.reviewer ? [CAT_NEEDS_REV, SUB_UNDER] : [CAT_IN_LINE, null];
  var rules = CONFIG.LAND_USE.STATUS_RULES || [];
  for (var i = 0; i < rules.length; i++) {
    if (rules[i].match.test(status)) {
      // Explicit workflow flags beat an approved-looking status: an active
      // Approved task can still need its assignee to finish/advance it.
      if (rules[i].cat === "done" && !t.complete) return [CAT_NEEDS_REV, SUB_UNDER];
      return LU_RULE_CATEGORIES[rules[i].cat](rules[i].sub);
    }
  }
  return [CAT_NEEDS_REV, SUB_UNDER];
}

// The Site Plan view's loaded line (its REVIEW_TYPES loadedText): when its
// report arrived and the scope it covers, or that it is still coming.
function landUseLoadedText(meta){
  return meta && meta.at ? reportLoadedText(meta.at) + " \u00b7 " + landUseScopeText(meta) :
    (meta && meta.message ? "Site Plan unavailable" : "Loading Site Plan\u2026");
}

// Is this XML root the Site Plan (Land Use) report?
function landUseRootMatches(root){
  if (!root || root.localName !== "Report") return false;
  var L = CONFIG.LAND_USE;
  return L.NAMESPACES.indexOf(root.namespaceURI) >= 0 || L.REPORT_NAMES.indexOf(root.getAttribute("Name")) >= 0;
}

// The report's XML as plain row objects (column -> value), refusing anything
// that is not this report or no longer has the columns this view reads.
function parseLandUseXml(text, sourceLabel){
  try { return parseLandUseXmlContent(text, sourceLabel || "The Site Plan report"); }
  catch (err) { err.stage = "parse"; throw err; }
}

var LAND_USE_ID_RE = /^[A-Za-z]+-\d{2,4}-\d+$/;
// The report's columns are named after its textboxes; rows use the field.
var _luFieldNames = Object.create(null);
function luFieldName(name){ return _luFieldNames[name] || (_luFieldNames[name] = name.replace(/^Det_/, "")); }
// TRIAL-93-L: DOMParser and copying its attributes were half of the time to
// open Site Plan Review (2,000 records, 25,000 subtasks; docs/PERFORMANCE.md).
// The plain answer the server writes, read by the shared scanner; null for
// anything else (two columns with one field name included), which
// readLandUseDocument then reads or refuses exactly as before.
function scanLandUseRows(text, where){
  text = checkedReportText(text, where);
  for (var i = 0, found = null; i < CONFIG.LAND_USE.NAMESPACES.length && !found; i++) {
    found = scanSourceRows(text, CONFIG.LAND_USE.NAMESPACES[i], luFieldName);
  }
  if (!found) return null;
  found.rows.via = found.via;
  return found.rows;
}
function readLandUseDocument(text, where){
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!landUseRootMatches(root)) {
    throw new Error(where + " is XML from a different report. Expected \"" +
      CONFIG.LAND_USE.REPORT_NAMES[0] + "\".");
  }
  // Match the server's all-or-nothing check for XML files and report
  // fallback too. Ignoring one foreign child can turn 1/2 into 1/1 ready.
  var details = doc.getElementsByTagNameNS(root.namespaceURI, "Details");
  if (details.length !== doc.getElementsByTagNameNS("*", "Details").length) {
    throw new Error(where + " contains tasks outside the Site Plan report. Refresh or load a new export.");
  }
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = {}, attrs = details[i].attributes;
    for (var a = 0; a < attrs.length; a++) {
      var field = attrs[a].name.replace(/^Det_/, "");
      if (Object.prototype.hasOwnProperty.call(row, field) && row[field] !== attrs[a].value) {
        throw new Error(where + " contains conflicting columns. Refresh or load a new export.");
      }
      row[field] = attrs[a].value;
    }
    rows.push(row);
  }
  // Which source answered (serve_dashboard.py, LAND_USE_SOURCE: on "auto"
  // the live query, then the daily copy, then the report): the badge says so.
  rows.via = root.getAttribute("DashboardSource") || "";
  return rows;
}
// Too many rows without a task name to be single gaps in Accela?
function landUseLayoutLost(rows){
  var L = CONFIG.LAND_USE, unnamed = rows.filter(function(r){ return !luVal(r, "Task"); });
  // Records, not rows: a join can repeat one gap.
  function records(list){ return new Set(list.map(function(r){ return luVal(r, "RecordId"); })).size; }
  return unnamed.length > 0 && (unnamed.length * 2 >= rows.length ||
    records(unnamed) > Math.max(L.UNNAMED_RECORDS, records(rows) * L.UNNAMED_SHARE));
}
function parseLandUseXmlContent(text, where){
  var rows = scanLandUseRows(text, where) || readLandUseDocument(text, where);
  if (rows.length) {
    var missing = ["RecordId", "Task"].filter(function(col){
      return !rows.some(function(r){ return Object.prototype.hasOwnProperty.call(r, col); });
    });
    var badIds = rows.filter(function(r){ return !LAND_USE_ID_RE.test(luVal(r, "RecordId")); }).length;
    if (missing.length || badIds || landUseLayoutLost(rows)) {
      throw new Error(where + " has a different layout than this dashboard expects, so it was not used. " +
        (missing.length ? "Missing column(s): " + missing.join(", ") + "." : badIds ? "The RecordId column does not hold record numbers." : "Too many rows are missing their task name.") +
        " The report was probably edited; 56-land-use.js in the dashboard needs updating to match.");
    }
  }
  return rows;
}

// Add the report's rows to the permits. A record found nowhere else becomes a
// permit of its own (it shows under Site Plan Review only); for one that is
// already there, address, description and ids are only filled where empty.
// The rows themselves are never changed (the snapshot is reused on refresh).
function mergeLandUseRows(permits, rows){
  var skipped = 0, seen = new Map();
  rows.forEach(function(row){
    var rid = luVal(row, "RecordId");
    if (!rid) { skipped++; return; }
    var p = permitFor(permits, rid);
    if (!seen.has(p)) seen.set(p, new Map());
    mergeLandUseRow(p, row, seen.get(p));
  });
  seen.forEach(function(groups, p){
    p.lu_tasks = [];
    groups.forEach(function(rows){
      var t = landUseLatestTask(rows);
      t.id = "lu" + p.lu_tasks.length;
      p.lu_tasks.push(t);
    });
    landUseTaskKeys(p.lu_tasks);
  });
  var out = { rows: rows.length, skipped: skipped };
  seen.forEach(function(groups, p){ if (p.lu_missing_task && landUseRecordOpen(p)) out.unnamedRecords = (out.unnamedRecords || 0) + 1; });
  return out;
}

function mergeLandUseRow(p, row, groups){
  p.has_lu = true;
  offerRecordIdentity(p, [luVal(row, "TID1"), luVal(row, "TID2"), luVal(row, "TID3")], "landuse");
  takeFirst(p, "address", luStreet(luVal(row, "SiteAddress")));
  takeFirst(p, "description", luVal(row, "DetailedDescription"));
  takeFirst(p, "lu_type", luVal(row, "RecordType"));
  var recordStatus = luVal(row, "RecordStatus");
  // A later row must not silently undo a Closed record.
  if (collapse(recordStatus) === "closed") p.lu_record_status = recordStatus;
  else takeFirst(p, "lu_record_status", recordStatus);
  var opened = luVal(row, "RecordOpenDate");
  if (opened && !p.lu_opened) p.lu_opened = parseDate(opened);
  if (!p.intake_raw && opened) { p.intake_raw = opened; p.intake_date = parseDate(opened); p.intake_from = "landuse"; }
  if (!p.has_plan && !p.has_zon && !p.has_hist) p.contact_labels = CONFIG.LAND_USE.CONTACT_LABELS;
  addContact(p.contacts, luContactName(luVal(row, "ApplicantName"), luVal(row, "ApplicantOrg")), "",
    luVal(row, "ApplicantEmail"));
  addContact(p.designers, luContactName(luVal(row, "RespPartyName"), luVal(row, "RespPartyOrg")), "",
    luVal(row, "RespPartyEmail"));

  var parent = luVal(row, "ParentTask"), task = luVal(row, "Task");
  if (!task) { p.lu_missing_task = true; return; }
  // The LM Agency Verification subtasks are named under their parent, so
  // "Traffic Engineering" reads as the agency review it is.
  var label = parent && collapse(parent) !== collapse(task) && collapse(parent) === collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK) ? parent + " › " + task : task;
  var rawDate = luVal(row, "DateStatus");
  // Roadmap B2: the workflow row's own keys (TID4/TID5), when the source
  // fills them, tell a repeated task (same name, another process or step)
  // from a duplicate join row (same keys). Their exact Accela meaning is
  // still to be confirmed (--diagnose --database: db_site_plan_repeats), so
  // they only ever SEPARATE tasks; blank keys keep the name rule.
  var instance = [luVal(row, "TID4"), luVal(row, "TID5")].join("/");
  if (instance === "/") instance = "";
  var flags = taskFlagFields(luVal(row, "IsActive"), luVal(row, "IsComplete"));
  var t = { id: "", key: "", instance: instance, instanceVerified: !!luVal(row, "TID4") && !!luVal(row, "TID5"), parent: parent, task: task, label: label,
    status: luVal(row, "TaskStatus"),
    complete: flags.complete, completionKnown: flags.completionKnown,
    active: flags.active, activityKnown: flags.activityKnown,
    // An earlier actor is history, never proof of a current assignment.
    reviewer: reviewerName(luVal(row, "AssignedTo")),
    dept: luVal(row, "AssignedDept"),
    actionBy: reviewerName(luVal(row, "ActionBy")), actionDept: luVal(row, "ActionByDept"),
    date: parseDate(rawDate), time: workflowTime(rawDate), rawDate: rawDate, comments: luVal(row, "Comments"),
    // Since when the assignee has it: said beside the name, never an age's start.
    assignedDate: parseDate(luVal(row, "DateAssigned")) };
  var key = JSON.stringify([collapse(parent), collapse(task), instance]);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(t);
}

// Select by the full workflow timestamp, not the displayed day. An undated
// copy cannot safely contradict the latest flags. Ties with incompatible
// flags have no verified owner or completion state, regardless of row order.
function landUseLatestTask(rows){
  if (rows.length === 1) return rows[0];
  var latest = rows.reduce(function(a, b){
    if (a.time !== b.time) return a.time === null || (b.time !== null && b.time > a.time) ? b : a;
    if (!!a.status !== !!b.status) return a.status ? a : b;
    return JSON.stringify(a) < JSON.stringify(b) ? a : b;
  });
  var disputed = rows.some(function(t){
    return (t.time === null || t.time === latest.time) &&
      (t.active !== latest.active || t.activityKnown !== latest.activityKnown ||
       t.complete !== latest.complete || t.completionKnown !== latest.completionKnown);
  });
  if (disputed) {
    latest.active = latest.activityKnown = latest.complete = latest.completionKnown = false;
    latest.reviewer = latest.actionBy = latest.dept = latest.actionDept = "";
    latest.assignedDate = null;
    latest.status = "Check workflow flags";
  }
  return latest;
}

// The key change observations remember a task by (personal notes are kept
// per record, not per task).
//
// Roadmap R7 (5.77): a task the source identifies (TID4/TID5) is ALWAYS
// "label #instance", whether or not another task shares its name. Before,
// a lone task was keyed by its label and switched to "label #instance" as
// soon as a same-named instance appeared (and back when it went), so the
// change list reported a departure and a new task for a task that had not
// changed. `legacyKey` is the label it was saved under by 5.71-5.76;
// observeWork moves an old observation to the new key once, and only when
// that is unambiguous.
//
// A task WITHOUT source keys keeps its label, and same-named ones add their
// place among themselves: that keeps them apart in one load but is not a
// guaranteed identity across loads (keyVerified: false), which is all a
// report without workflow keys can support.
function landUseTaskKeys(tasks){
  var byLabel = Object.create(null);
  tasks.forEach(function(t){ (byLabel[t.label] = byLabel[t.label] || []).push(t); });
  Object.keys(byLabel).forEach(function(label){
    var same = byLabel[label];
    var keyed = same.filter(function(t){ return !!t.instance; });
    var plain = same.filter(function(t){ return !t.instance; });
    keyed.forEach(function(t){ t.key = label + " #" + t.instance; t.legacyKey = label; t.keyVerified = t.instanceVerified !== false; });
    if (plain.length === 1 && !keyed.length) {
      plain[0].key = label; plain[0].legacyKey = ""; plain[0].keyVerified = false;
      return;
    }
    // Same label, no keys: sort on parent, never on row order.
    plain.slice().sort(function(a, b){
      return a.parent < b.parent ? -1 : a.parent > b.parent ? 1 : 0;
    }).forEach(function(t, i){ t.key = label + " #" + String(i + 1); t.legacyKey = ""; t.keyVerified = false; });
  });
}

// Open-task filters require explicit workflow flags, rather than guessing
// from a status label (an Approved task can still be active awaiting advance).
function landUseTaskOpen(task){
  return taskOutstanding(task) && !STATUS_INACTIVE[collapse(task.status)];
}

// D-139 (the maintainer, January 1, 2027). In three years every entry on
// Electrical Review and Signing and Marking was made the same day as one on
// Traffic Engineering Review, and 92% stayed open after the agency round was
// over. So an open one under that review that names nobody is no work of its
// own. One with a person (also who approved it), or outside that review, still is.
function landUseTrafficStep(t){
  var steps = CONFIG.LAND_USE.TRAFFIC_STEPS;
  return taskOutstanding(t) && !t.reviewer && !approvalAssignee(t.status, t.reviewer, t.actionBy) && steps.TASKS.indexOf(collapse(t.task)) >= 0 && collapse(t.parent).indexOf(steps.PARENT) >= 0;
}
// Left out only beside other open work, so no record leaves the list.
function landUseSpareStep(t, p){
  return landUseTrafficStep(t) && (p.lu_tasks || []).some(function(o){ return landUseTaskOpen(o) && !landUseTrafficStep(o); });
}
function landUseSpareStepsText(p){
  var names = (p.lu_tasks || []).filter(function(t){ return landUseSpareStep(t, p); }).map(function(t){ return t.task; })
    .filter(function(n, i, all){ return all.indexOf(n) === i; });
  return names.length ? "Also open in Accela, as part of Traffic Engineering Review and assigned to nobody: " + names.join(", ") + "." : "";
}

// D-140: Accela lists about 20 agencies on every record and activates those
// that are asked. 5,923 of 5,930 finished rounds (January 1, 2027) still had
// some that were never active and have no status: they were not needed. One
// that is inactive with a status was active once, and is still to be checked;
// so is one somebody acted or commented on, or whose completion is not known.
// A status date proves nothing: Accela gives nearly every one of them a date.
function landUseNeverActive(t){
  return taskSetAside(t) && t.completionKnown === true && !clean(t.status) && !t.actionBy && !clean(t.comments);
}

function landUseRecordOpen(p){ return collapse(p.lu_record_status) !== "closed"; }

// Read-only readiness assessment of the reported snapshot. Missing flags,
// missing children and approved-looking status text never prove completion.
function landUseReadiness(p){
  var name = collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK);
  var tasks = p.lu_tasks || [];
  var parents = tasks.filter(function(t){ return collapse(t.task) === name && !taskCompleted(t) && (t.active || !t.activityKnown); });
  var parent = parents.filter(landUseTaskOpen)[0];
  var listed = tasks.filter(function(t){ return collapse(t.parent) === name && collapse(t.task) !== name; });
  var children = listed.filter(function(t){ return !landUseNeverActive(t); }), unused = listed.length - children.length;
  var completed = children.filter(taskCompleted).length;
  var problems = [];
  if (identityConflict(p)) problems.push("Record identifiers disagree.");
  if (parents.length > 1) problems.push("Multiple possible parent tasks.");
  // A parent Accela still has open but marks Withdrawn (or another status
  // that sets a task aside) has explicit flags: name its status (D-19, D-44).
  if (!parent && parents.length === 1 && taskOutstanding(parents[0]))
    problems.push(CONFIG.LAND_USE.AGENCY_PARENT_TASK + ' is still open with status "' + parents[0].status + '".');
  else if (!parent && parents.length) problems.push("Parent workflow flags are missing or inconsistent.");
  if (p.lu_missing_task) problems.push("A task has no name in Accela, so what is shown here is incomplete.");
  if (!children.length) problems.push(unused ? "No agency has been activated." : "No subtasks reported.");
  var unknown = children.filter(function(t){ return !t.completionKnown; });
  if (unknown.length) problems.push("Check completion for " + unknown.map(function(t){ return t.task; }).join(", ") + ".");
  var inactive = children.filter(taskSetAside).map(function(t){
    return t.task + (t.status ? ' (status "' + t.status + '")' : "");
  });
  var open = landUseRecordOpen(p);
  // SP2 (7.21): one agency remaining. The same evidence as ready, except
  // that exactly one direct child is still active and unfinished (open by
  // its explicit flags); every other child is explicitly complete. Uncertain,
  // conflicting or inactive unfinished children stay in Check LM workflow.
  var unfinished = children.filter(function(t){ return !taskCompleted(t); });
  var uncertain = unfinished.filter(function(t){ return t.completionKnown && !landUseTaskOpen(t) && !taskSetAside(t); });
  // D-19: with explicit flags the question is the status (Not Required or
  // Withdrawn on a task Accela still has open, which is not finished: D-17),
  // so name it. Only a missing activity flag asks for the activity.
  uncertain.filter(taskActive).forEach(function(t){
    problems.push(t.task + ' is still open with status "' + t.status + '".');
  });
  var noActivity = uncertain.filter(function(t){ return !taskActive(t); });
  if (noActivity.length) problems.push("Check activity for " + noActivity.map(function(t){ return t.task; }).join(", ") + ".");
  var one = open && !!parent && !problems.length && !inactive.length &&
    unfinished.length === 1 && landUseTaskOpen(unfinished[0]);
  var ready = open && !!parent && !problems.length && completed === children.length;
  // D-138: nobody at the City has open work on the record: every open task
  // but the parent itself and Traffic Engineering's steps waits for the applicant.
  // A task whose flags are missing may be City work, so it is never waiting.
  // Nor is a record whose parent itself says that a revision was received.
  var work = tasks.filter(function(t){
    if (t === parent || taskCompleted(t) || landUseTrafficStep(t)) return false;
    return !t.activityKnown || !t.completionKnown || (t.active && !STATUS_INACTIVE[collapse(t.status)]);
  });
  var waiting = open && !!parent && !problems.length && !inactive.length && unfinished.length > 0 &&
    landUseStatusCategory(parent)[1] !== SUB_REV_RECEIVED &&
    work.every(function(t){ return landUseTaskOpen(t) && landUseStatusCategory(t)[0] === CAT_ON_APPL; });
  // D-18: with no unfinished parent, an agency that is open again, or a
  // parent Accela marks complete but has not moved on. Both are listed in
  // Check LM workflow (D-25) and never count as ready. The queries leave out
  // a parent that is no longer active, so "finished" is said only when its
  // row is there and says so.
  var finished = tasks.filter(function(t){ return collapse(t.task) === name && taskCompleted(t); });
  // D-41: an agency Accela still has open counts here even when marked Not
  // Required or Withdrawn, but only when no parent row is active at all.
  var parentActive = finished.some(taskActive);
  var openChildren = children.filter(function(t){
    return landUseTaskOpen(t) || (!parentActive && taskOutstanding(t) && /^(not required|withdrawn)$/.test(collapse(t.status)));
  });
  // Which task it is, and so what is left to do, is not known: whatever else
  // the record shows, it is listed in Check LM workflow and says so first.
  var flag = !open ? "" : p.lu_missing_task ? "unnamed" : parents.length ? "" :
    openChildren.length ? (finished.length ? "open-parent-finished" : "open-no-parent") :
    parentActive ? "finished-active" : "";
  // D-19: the latest status date among the agencies, and only when every one
  // has a date; otherwise the latest is unknown. Said in Full details and the
  // hover text, not on the row, which it made taller (D-42).
  var undated = ready ? children.filter(function(t){ return !t.date; }).map(function(t){ return t.task; }) : [];
  var since = ready && !undated.length ? children.reduce(function(d, t){ return !d || t.date > d ? t.date : d; }, null) : null;
  return {ready: ready, waiting: waiting, unused: unused, since: since, undated: undated,
    flag: flag, openIds: flag ? openChildren.map(function(t){ return t.id; }) : [],
    check: open && (!!flag || (!!parents.length && !!(problems.length || inactive.length))),
    parentId: parent ? parent.id : "", total: children.length, completed: completed,
    problems: problems, setAside: inactive, unfinished: unfinished,
    remainingId: one ? unfinished[0].id : "", remaining: one ? unfinished[0].task : ""};
}

// D-44: Check LM workflow counts records, and one whose open tasks are all
// marked Withdrawn or Not Required has no task to show. That queue lists it
// all the same, so its list equals its count (the view's listsWithoutTask).
function landUseListedWithoutTask(p, preset){
  if (preset === "bpapproved") return !!p.has_lu && landUseRecordOpen(p) && siteApprovedPermits(p).length > 0;
  if (preset === "bpunchecked") return siteUnchecked(p);
  return preset === "lmcheck" && !!p.has_lu && landReadinessFor(p).check;
}

// D-68 (the maintainer, December 23, 2026): what such a record says of the
// tasks Accela still has open on it, or null for any other record. Every open
// one must be marked with a status that sets it aside (Withdrawn, Not Required
// or Closed), and no unfinished task may lack a flag: what is not known is not
// summed up. `note` is Full details' sentence under Reviews, `clock` the age's
// hover text. Plain text.
function landUseNoTaskWords(p){
  if (landUseUnnamedTask(p) || !landUseListedWithoutTask(p, "lmcheck") || tasksFor(p, "lu").length) return null;
  var left = (p.lu_tasks || []).filter(function(t){ return !taskCompleted(t); });
  if (left.some(function(t){ return !t.activityKnown || !t.completionKnown; })) return null;
  var open = left.filter(taskOutstanding), one = open.length === 1, statuses = [];
  if (!open.length || !open.every(function(t){ return STATUS_INACTIVE[collapse(t.status)]; })) return null;
  open.forEach(function(t){
    if (!statuses.some(function(s){ return collapse(s) === collapse(t.status); })) statuses.push(clean(t.status));
  });
  return {
    note: "No review in progress. " + (one ? open[0].task + " is still open in Accela, marked " + statuses[0] :
      "Still open in Accela: " + open.map(function(t){ return t.task + " (" + clean(t.status) + ")"; }).join(", ")) + ".",
    clock: "the open " + (one ? "task is" : "tasks are") + " marked " +
      (statuses.length < 2 ? statuses[0] : statuses.slice(0, -1).join(", ") + " or " + statuses[statuses.length - 1])
  };
}

// What Full details says where a record has no task to show. A task without a
// name cannot be shown, so "no open tasks" may be untrue: the record's flag
// says to check it in Accela.
function landUseUnnamedTask(p){ return !!(p.has_lu && p.lu_missing_task && landReadinessFor(p).flag === "unnamed"); }
function noOpenTasksText(p){
  var none = landUseNoTaskWords(p);
  return none ? none.note : landUseUnnamedTask(p) ?
    "Accela gives a task without a name, which cannot be shown here." : "No open review tasks.";
}

// The row's tag in words, for the search and Copy list; "" for none.
function landUseTagText(p){
  var result = landReadinessFor(p);
  if (result.ready) return "LM ready";
  if (!result.parentId && !result.check) return "";
  var flagged = landUseFlagText(p, result, "");
  if (flagged) return flagged.tag;
  return result.check ? "Check LM Workflow" : "LM " + result.completed + "/" + result.total + " complete" + (result.remainingId ? " \u00b7 1 left" : "");
}

// What the agency count leaves out, in words (D-140); "" when nothing.
function landUseUnusedText(result){
  return !result.unused ? "" : " " + result.unused + (result.unused === 1 ? " agency" : " agencies") + " never activated in Accela " +
    (result.unused === 1 ? "is" : "are") + " not counted.";
}

// Copy list's cell (7.65): the row's words, with what the row shows beside or
// behind them: that the copy is not live, and which agency is the last one.
function landUseCopyText(p){
  var tag = landUseTagText(p), id = landReadinessFor(p).remainingId;
  var left = id && (p.lu_tasks || []).filter(function(t){ return t.id === id; })[0];
  if (tag === "LM ready" && !landSourceCurrent((STATE.reports || {}).landuse, new Date())) return tag + " in loaded copy";
  return tag + (left ? ": " + left.task : "");
}

function landUseReadyHtml(p, detail){
  if (!p.has_lu) return "";
  var result = landReadinessFor(p);
  if (!result.ready) {
    if (!result.parentId && !result.check) return "";
    var progress = result.completed + " of " + result.total + " reported subtasks explicitly complete." + landUseUnusedText(result);
    var reasons = result.problems.slice();
    if (result.setAside.length) reasons.push("Inactive unfinished subtasks: " + result.setAside.join(", ") + ".");
    var left = landUseRemainingText(p, result);
    if (left) reasons.push(left);
    if (result.waiting) reasons.push("Every open agency waits for the applicant.");
    var flagged = landUseFlagText(p, result, progress);
    if (flagged) {
      var said = [flagged.text].concat(reasons).join(" ");
      return detail ? '<div class="land-ready-detail is-pending"><strong>' + esc(flagged.heading) + '</strong><p>' + esc(said) + '</p></div>'
        : '<span class="land-progress is-check" title="' + esc(said) + '">' + esc(flagged.tag) + '</span>';
    }
    if (!detail) {
      return '<span class="land-progress' + (result.check ? ' is-check' : '') + '" title="' +
        esc([progress].concat(reasons).join(" ")) + '">' + esc(landUseTagText(p)) + '</span>';
    }
    return '<div class="land-ready-detail is-pending"><strong>LM Agency Verification not ready to advance</strong><p>' +
      esc([progress].concat(reasons).join(" ")) + '</p></div>';
  }
  var copy = '<span class="land-copy-note"> in loaded copy</span>';
  var since = result.since ? "All agencies complete since " + fmtDate(result.since) : "";
  var why = "All " + result.total + " reported subtasks are explicitly complete and the parent task is active." + landUseUnusedText(result) + " " +
    (since ? since + ". " : "All agencies complete; status date not reported for " + result.undated.join(", ") + ". ") +
    "Verify the current workflow before advancing in Accela.";
  return detail ? '<div class="land-ready-detail"><strong>LM Agency Verification ready to advance' + copy + '</strong><p>' + esc(why) + '</p></div>'
    : '<span class="land-ready-badge" title="' + esc(why) + '">LM ready' + copy + '</span>';
}

var LAND_USE_UNNAMED_TAG = "Incomplete: task without a name";     // row tag and Copy list
// D-18: the words for a flagged record: its row tag, and the heading and
// sentence of Full details. null when the record has no flag.
function landUseFlagText(p, result, progress){
  var parent = CONFIG.LAND_USE.AGENCY_PARENT_TASK;
  if (!result.flag) return null;
  if (result.flag === "unnamed") {
    return {tag: LAND_USE_UNNAMED_TAG, heading: "This record is incomplete",
      text: "Check its workflow in Accela before relying on it." + (result.total ? " " + progress : "")};
  }
  if (result.flag === "finished-active") {
    return {tag: "LM finished, still active", heading: parent + " finished but still active",
      text: "Accela marks " + parent + " complete, but it is still an active task. " + progress +
        " Check whether it needs to be advanced in Accela."};
  }
  var names = result.openIds.map(function(id){ return landUseAgencyText(p, id); });
  var who = names.join("; ") + (names.length > 1 ? ", are open, but " : ", is open, but ") + parent;
  if (result.flag === "open-parent-finished") {
    return {tag: "LM agency open, parent finished", heading: "LM agency open after its parent finished",
      text: who + " is already marked complete. Check the workflow in Accela."};
  }
  return {tag: "LM agency open, parent not active", heading: "LM agency open without an active parent",
    text: who + " is not an active task. It may have been reopened after " + parent + " finished. Check the workflow in Accela."};
}

// "Fire Review (Fire), assigned to Pat Example": an LM review with its
// department and who has it (or that nobody does). "" for an unknown id.
function landUseAgencyText(p, id){
  function same(x){ return x.id === id; }
  var t = tasksFor(p, "lu").filter(same)[0], raw = (p.lu_tasks || []).filter(same)[0];
  if (!raw) return "";
  // A Not Required or Withdrawn task is not shown as work, so tasksFor has none.
  var who = t ? t.rev : raw.reviewer;
  return raw.task + (raw.dept ? " (" + raw.dept + ")" : "") + ", " + (who ? "assigned to " + who : "not assigned");
}

// SP2 (7.21): the one remaining LM review, as Full details and the progress tag say it.
function landUseRemainingText(p, result){
  if (!result || !result.remainingId) return "";
  var agency = landUseAgencyText(p, result.remainingId);
  return agency ? "One Agency Remaining: " + agency + "." : "";
}

// An agency still remaining, named with its status when that sets it aside or
// its task is inactive: it then has no row among the open reviews (D-17, D-68).
function landUseRemainingName(t){
  var aside = taskSetAside(t) || STATUS_INACTIVE[collapse(t.status)];
  return t.task + (aside ? " (" + (clean(t.status) || "inactive, no status") + ")" : "");
}

// Visible even when list filters exclude a ready record; the section count
// also makes readiness discoverable while staff are in Building Code Review.
function renderLandUseAdvanceAlert(){
  var counts = landReadyCounts(STATE.landReadiness), ready = counts.ready, checks = counts.check;
  // TRIAL-30: a 0 is said only once the report is here (countText).
  var wait = reportsWait(["landuse"], STATE.reports), found = reportsWait(["landuse", "siteApprovals"], STATE.reports);
  [["lmcheck", "Check LM Workflow", countText(checks, wait)], ["lmone", "One Agency Remaining", countText(counts.one, wait)],
   ["bpapproved", "Building Plan Approved Here", siteApprovalCountText(STATE.permits, found)],
   ["bpunchecked", "Building Plan Not Checked", countText(siteUncheckedCount(STATE.permits), found)]].forEach(function(q){
    var option = document.querySelector('#queuePreset option[value="' + q[0] + '"]');
    if (!option) return;
    var text = q[2], say = countSay(text);
    option.textContent = q[1] + " (" + text + ")";
    if (say) option.setAttribute("aria-label", q[1] + ", count " + say); else option.removeAttribute("aria-label");
  });
  var meta = (STATE.reports || {}).landuse;
  var current = landSourceCurrent(meta, new Date());
  document.body.classList.toggle("land-live", current);
  var section = document.querySelector('#sectionSwitch input[value="lu"]');
  if (section) {
    var pill = section.parentNode.querySelector(".land-ready-count");
    if (!pill) { pill = document.createElement("small"); pill.className = "land-ready-count"; section.parentNode.querySelector("span").appendChild(pill); }
    pill.classList.toggle("hidden", ready === 0);
    pill.textContent = ready + (current ? " ready" : " ready*");
    pill.setAttribute("aria-label", ready + (current ? " records ready to advance" : " records ready in the loaded copy; verify current workflow"));
    pill.title = "LM Agency Verification: all activated subtasks complete, parent active. Check report freshness.";
  }
  var banner = document.getElementById("landAdvanceAlert");
  banner.classList.toggle("hidden", ready === 0 || reviewType() !== "lu");
  banner.classList.toggle("is-cached", !current);
  document.getElementById("landAdvanceTitle").textContent = ready + (ready === 1 ? " record" : " records") +
    (current ? " ready to advance" : " ready in the loaded copy");
  document.getElementById("landAdvanceText").textContent = "LM Agency Verification is active and every agency activated in Accela is explicitly complete. " +
    (current ? "Review the current workflow before advancing." : "Data may be out of date; refresh or verify the current workflow before advancing.");
}

// The task-type choices of a task-list view (taskTypeFilter: Site Plan),
// from its own track, with how many records have one open.
function buildLandTaskOptions(rt){
  var select = document.getElementById("landTaskType"), selected = select.value, counts = Object.create(null);
  var view = reviewTypeDef(rt || reviewType());
  if (!view.taskTypeFilter) return;
  var track = view.track;
  STATE.permits.forEach(function(p){
    var seen = Object.create(null);
    tasksFor(p, track).forEach(function(t){
      if (!t.taskType || !landUseTaskOpen(t)) return;
      var names = [t.taskType];
      (view.taskTypeParents || []).forEach(function(parent){
        if (names.indexOf(parent) < 0 && taskTypeMatches(view, t, parent)) names.push(parent);
      });
      names.forEach(function(name){
        if (!Object.prototype.hasOwnProperty.call(counts, name)) counts[name] = 0;
        if (!seen[name]) { counts[name]++; seen[name] = true; }
      });
    });
  });
  select.innerHTML = '<option value="">Any Task Type</option>' + Object.keys(counts).sort().map(function(name){
    return '<option value="' + esc(name) + '">' + esc(name) + ' (' + counts[name] + ' open' +
      ((view.taskTypeParents || []).indexOf(name) >= 0 ? '; includes subtasks' : '') + ')</option>';
  }).join("");
  restoreLandTaskType(selected);
}

function restoreLandTaskType(value){
  var select = document.getElementById("landTaskType");
  if (value && !Array.prototype.some.call(select.options, function(opt){ return opt.value === value; })) {
    var opt = document.createElement("option"); opt.value = value; opt.textContent = value + " (no open tasks)"; select.appendChild(opt);
  }
  select.value = value || "";
}
