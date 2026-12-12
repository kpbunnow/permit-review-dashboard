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
// The report currently returns records opened in the last 30 days only (a
// limit in its query, kept while it is tested). Nothing here depends on that:
// when the query is widened to every open land use record, older records
// simply appear, and their ages count from their open date as usual.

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
function landUseCategory(t){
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
      if (rules[i].cat === "done" && t.completionKnown && !t.complete) return [CAT_NEEDS_REV, SUB_UNDER];
      return LU_RULE_CATEGORIES[rules[i].cat](rules[i].sub);
    }
  }
  return [CAT_NEEDS_REV, SUB_UNDER];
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
function parseLandUseXmlContent(text, where){
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!landUseRootMatches(root)) {
    throw new Error(where + " is XML from a different report. Expected \"" +
      CONFIG.LAND_USE.REPORT_NAMES[0] + "\".");
  }
  var details = root.namespaceURI ? doc.getElementsByTagNameNS(root.namespaceURI, "Details") : [];
  if (!details.length) details = doc.getElementsByTagName("Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = {}, attrs = details[i].attributes;
    for (var a = 0; a < attrs.length; a++) row[attrs[a].name.replace(/^Det_/, "")] = attrs[a].value;
    rows.push(row);
  }
  // Which source answered (serve_dashboard.py, LAND_USE_SOURCE: on "auto"
  // the live query, then the daily copy, then the report): the badge says so.
  rows.via = root.getAttribute("DashboardSource") || "";
  if (rows.length) {
    var missing = ["RecordId", "Task"].filter(function(col){
      return !rows.some(function(r){ return Object.prototype.hasOwnProperty.call(r, col); });
    });
    var badIds = rows.filter(function(r){ return !LAND_USE_ID_RE.test(luVal(r, "RecordId")); }).length;
    if (missing.length || badIds * 10 > rows.length) {
      throw new Error(where + " has a different layout than this dashboard expects, so it was not used. " +
        (missing.length ? "Missing column(s): " + missing.join(", ") + "." : "The RecordId column does not hold record numbers.") +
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
  var skipped = 0, seen = new Set();
  rows.forEach(function(row){
    var rid = luVal(row, "RecordId");
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    if (!seen.has(p)) { seen.add(p); p.lu_tasks = []; }
    mergeLandUseRow(p, row);
  });
  seen.forEach(function(p){ landUseTaskKeys(p.lu_tasks); });
  return { rows: rows.length, skipped: skipped };
}

function mergeLandUseRow(p, row){
  p.has_lu = true;
  offerRecordIdentity(p, [luVal(row, "TID1"), luVal(row, "TID2"), luVal(row, "TID3")], "landuse");
  takeFirst(p, "address", luStreet(luVal(row, "SiteAddress")));
  takeFirst(p, "description", luVal(row, "DetailedDescription"));
  takeFirst(p, "lu_type", luVal(row, "RecordType"));
  takeFirst(p, "lu_record_status", luVal(row, "RecordStatus"));
  if (!p.intake_raw) {
    var opened = luVal(row, "RecordOpenDate");
    if (opened) { p.intake_raw = opened; p.intake_date = parseDate(opened); }
  }
  if (!p.has_plan && !p.has_zon && !p.has_hist) p.contact_labels = CONFIG.LAND_USE.CONTACT_LABELS;
  addContact(p.contacts, luContactName(luVal(row, "ApplicantName"), luVal(row, "ApplicantOrg")), "",
    luVal(row, "ApplicantEmail"));
  addContact(p.designers, luContactName(luVal(row, "RespPartyName"), luVal(row, "RespPartyOrg")), "",
    luVal(row, "RespPartyEmail"));

  var parent = luVal(row, "ParentTask"), task = luVal(row, "Task");
  if (!task) return;
  // The LM Agency Verification subtasks are named under their parent, so
  // "Traffic Engineering" reads as the agency review it is.
  var label = parent && parent !== task && collapse(parent) === collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK) ? parent + " › " + task : task;
  var rawDate = luVal(row, "DateStatus");
  // Roadmap B2: the workflow row's own keys (TID4/TID5), when the source
  // fills them, tell a repeated task (same name, another process or step)
  // from a duplicate join row (same keys). Their exact Accela meaning is
  // still to be confirmed (--diagnose --database: db_site_plan_repeats), so
  // they only ever SEPARATE tasks; blank keys keep the name rule.
  var instance = [luVal(row, "TID4"), luVal(row, "TID5")].join("/");
  if (instance === "/") instance = "";
  var t = { id: "", key: "", instance: instance, instanceVerified: !!luVal(row, "TID4") && !!luVal(row, "TID5"), parent: parent, task: task, label: label,
    status: luVal(row, "TaskStatus"),
    complete: luVal(row, "IsComplete").toUpperCase() === "Y",
    completionKnown: /^(Y|N)$/.test(luVal(row, "IsComplete").toUpperCase()),
    active: luVal(row, "IsActive").toUpperCase() === "Y",
    activityKnown: /^(Y|N)$/.test(luVal(row, "IsActive").toUpperCase()),
    // An earlier actor is history, never proof of a current assignment.
    reviewer: reviewerName(luVal(row, "AssignedTo")),
    dept: luVal(row, "AssignedDept"),
    actionBy: reviewerName(luVal(row, "ActionBy")), actionDept: luVal(row, "ActionByDept"),
    date: parseDate(rawDate), time: workflowTime(rawDate), rawDate: rawDate, comments: luVal(row, "Comments") };
  // One entry per task: a repeated row (the report joins can duplicate one)
  // keeps the later status date.
  for (var i = 0; i < p.lu_tasks.length; i++) {
    var old = p.lu_tasks[i];
    if (old.parent === t.parent && old.task === t.task && old.instance === t.instance) {
      // Ordering retains the full validated workflow timestamp; date above
      // deliberately stays day-only for business-day ages and display.
      if ((t.time !== null && (old.time === null || t.time > old.time)) ||
          (t.time === old.time && !old.status && t.status)) {
        t.id = old.id; p.lu_tasks[i] = t;
      }
      return;
    }
  }
  t.id = "lu" + p.lu_tasks.length;
  p.lu_tasks.push(t);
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
  var byLabel = {};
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
  return task.active === true && task.completionKnown === true && task.complete === false;
}

function landUseRecordOpen(p){ return collapse(p.lu_record_status) !== "closed"; }

// Read-only readiness assessment of the reported snapshot. Missing flags,
// missing children and approved-looking status text never prove completion.
function landUseReadiness(p){
  var name = collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK);
  var tasks = p.lu_tasks || [];
  var parent = tasks.filter(function(t){ return collapse(t.task) === name && landUseTaskOpen(t); })[0];
  var children = tasks.filter(function(t){ return collapse(t.parent) === name && collapse(t.task) !== name; });
  var completed = children.filter(function(t){ return t.completionKnown === true && t.complete === true; }).length;
  return {ready: !identityConflict(p) && landUseRecordOpen(p) && !!parent && children.length > 0 && completed === children.length,
    parentId: parent ? parent.id : "", total: children.length, completed: completed};
}

function landUseReadyHtml(p, detail){
  var result = landUseReadiness(p);
  if (!result.ready) {
    if (!detail || !result.parentId || !result.total) return "";
    var inactive = (p.lu_tasks || []).filter(function(t){
      return collapse(t.parent) === collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK) &&
        t.activityKnown && !t.active && !t.complete;
    }).map(function(t){ return t.task; });
    return '<div class="land-ready-detail is-pending"><strong>LM Agency Verification not ready to advance</strong><p>' +
      result.completed + ' of ' + result.total + ' reported subtasks explicitly complete.' +
      (identityConflict(p) ? ' Sources disagree on the record identity; verify it in Accela.' : '') +
      (inactive.length ? ' Inactive unfinished subtasks: ' + esc(inactive.join(", ")) + '.' : '') + '</p></div>';
  }
  var text = "LM Agency Verification ready to advance";
  var why = "All " + result.total + " reported subtasks are explicitly complete and the parent task is active. " +
    "Verify the current workflow before advancing in Accela.";
  return detail ? '<div class="land-ready-detail"><strong>' + esc(text) + '</strong><p>' + esc(why) + '</p></div>'
    : '<span class="land-ready-badge" title="' + esc(why) + '">LM ready to advance</span>';
}

// Visible even when list filters exclude a ready record; the section count
// also makes readiness discoverable while staff are in Building Code Review.
function renderLandUseAdvanceAlert(){
  var ready = 0;
  (STATE.landReadiness || new Map()).forEach(function(r){ if (r.ready) ready++; });
  var meta = (STATE.reports || {}).landuse;
  var current = !!meta && freshnessState(meta, new Date()) === "current";
  var section = document.querySelector('#sectionSwitch input[value="lu"]');
  if (section) {
    var pill = section.parentNode.querySelector(".land-ready-count");
    if (!pill) { pill = document.createElement("small"); pill.className = "land-ready-count"; section.parentNode.querySelector("span").appendChild(pill); }
    pill.classList.toggle("hidden", ready === 0);
    pill.textContent = ready + (current ? " ready" : " ready*");
    pill.setAttribute("aria-label", ready + (current ? " records ready to advance" : " records ready in the loaded copy; verify current workflow"));
    pill.title = "LM Agency Verification: all reported subtasks complete, parent active. Check report freshness.";
  }
  var banner = document.getElementById("landAdvanceAlert");
  banner.classList.toggle("hidden", ready === 0 || reviewType() !== "lu");
  banner.classList.toggle("is-cached", !current);
  document.getElementById("landAdvanceTitle").textContent = ready + (ready === 1 ? " record" : " records") +
    (current ? " ready to advance" : " ready in the loaded copy");
  document.getElementById("landAdvanceText").textContent = "LM Agency Verification is active and every reported subtask is explicitly complete. " +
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
      if (!t.taskType) return;
      var names = [t.taskType];
      (view.taskTypeParents || []).forEach(function(parent){
        if (names.indexOf(parent) < 0 && taskTypeMatches(view, t, parent)) names.push(parent);
      });
      names.forEach(function(name){
        if (!Object.prototype.hasOwnProperty.call(counts, name)) counts[name] = 0;
        if ((track !== "lu" || landUseRecordOpen(p)) && landUseTaskOpen(t) && !seen[name]) { counts[name]++; seen[name] = true; }
      });
    });
  });
  select.innerHTML = '<option value="">Any task type</option>' + Object.keys(counts).sort().map(function(name){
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
