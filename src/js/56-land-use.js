// ============================================================================
// LAND USE — the Land Use Review section and its report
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

// A row's value by column name, with or without the textbox prefix.
function luVal(row, name){
  return cellVal(row, name);
}

// "123 N MAIN ST, #2, MADISON, WI 53703" -> "123 N MAIN ST, #2": the city,
// state and ZIP are the same on every Madison record and cost a line.
function luStreet(raw){
  var s = clean(raw).replace(/\s{2,}/g, " ");
  s = s.replace(/,\s*[^,]*,\s*[A-Z]{2}\s*\d{5}(?:-\d{4})?\s*$/, "");
  s = s.replace(/,\s*[A-Z]{2}\s*\d{5}(?:-\d{4})?\s*$/, "");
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
  if (STATUS_INACTIVE[status]) return [null, null];
  if (!status) return t.reviewer ? [CAT_NEEDS_REV, SUB_UNDER] : [CAT_IN_LINE, null];
  var rules = CONFIG.LAND_USE.STATUS_RULES || [];
  for (var i = 0; i < rules.length; i++) {
    if (rules[i].match.test(status)) return LU_RULE_CATEGORIES[rules[i].cat](rules[i].sub);
  }
  return [CAT_NEEDS_REV, SUB_UNDER];
}

// Is this XML root the Land Use report?
function landUseRootMatches(root){
  if (!root || root.localName !== "Report") return false;
  var L = CONFIG.LAND_USE;
  return L.NAMESPACES.indexOf(root.namespaceURI) >= 0 || L.REPORT_NAMES.indexOf(root.getAttribute("Name")) >= 0;
}

// The report's XML as plain row objects (column -> value), refusing anything
// that is not this report or no longer has the columns this view reads.
function parseLandUseXml(text, sourceLabel){
  try { return parseLandUseXmlContent(text, sourceLabel || "The Land Use report"); }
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
  // Read straight from the database while the report is not published
  // (serve_dashboard.py, LAND_USE_SOURCE): the badge says so.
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
// permit of its own (it shows under Land Use Review only); for one that is
// already there, address, description and ids are only filled where empty.
// The rows themselves are never changed (the snapshot is reused on refresh).
function mergeLandUseRows(permits, rows){
  var skipped = 0, seen = {};
  rows.forEach(function(row){
    var rid = luVal(row, "RecordId");
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    if (!seen[rid]) { seen[rid] = true; p.lu_tasks = []; }
    mergeLandUseRow(p, row);
  });
  return { rows: rows.length, skipped: skipped };
}

function mergeLandUseRow(p, row){
  p.has_lu = true;
  takeFirst(p, "accela_id1", luVal(row, "TID1"));
  takeFirst(p, "accela_id2", luVal(row, "TID2"));
  takeFirst(p, "accela_id3", luVal(row, "TID3"));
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
  var label = parent && parent !== task && parent === "LM Agency Verification" ? parent + " › " + task : task;
  var rawDate = luVal(row, "DateStatus");
  var t = { id: "", parent: parent, task: task, label: label,
    status: luVal(row, "TaskStatus"),
    complete: luVal(row, "IsComplete").toUpperCase() === "Y",
    // Who has the task: the person it is assigned to; until it is assigned,
    // the last person who acted on it.
    reviewer: reviewerName(luVal(row, "AssignedTo") || luVal(row, "ActionBy")),
    dept: luVal(row, "AssignedDept") || luVal(row, "ActionByDept"),
    date: parseDate(rawDate), time: workflowTime(rawDate), rawDate: rawDate, comments: luVal(row, "Comments") };
  // One entry per task: a repeated row (the report joins can duplicate one)
  // keeps the later status date.
  for (var i = 0; i < p.lu_tasks.length; i++) {
    var old = p.lu_tasks[i];
    if (old.parent === t.parent && old.task === t.task) {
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
