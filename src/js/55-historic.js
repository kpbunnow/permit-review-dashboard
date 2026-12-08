// ============================================================================
// HISTORIC — the Landmark / Local Historic review view and its report
// ============================================================================
//
// Everything specific to the Historic view, gathered in one place: reading
// its report (named by column position, see CONFIG.HISTORIC), merging it
// into the permits, its two review tasks, its district / landmark groups,
// and what the page says when that report is unavailable. The generic view
// machinery is in 15-review-types.js; the "hist" entries there point here.
//
// ADDING A REPORT (for a future view whose data comes from another report)
//   server:  a URL constant and proxy path in serve_dashboard.py (next to
//            HISTORIC_URL / HISTORIC_PROXY_PATH), its own _SSRSCache, a
//            fetch_<name>_xml() and a branch in do_GET / do_HEAD; a test that
//            the URL matches the dashboard's CONFIG value (test_repo_invariants)
//            and a --diagnose check (_diagnostic_report).
//   page:    a REPORT_SOURCES descriptor (57-reports.js) with URL, root
//            matcher, parser and merge adapter. Each source has independent
//            snapshots, freshness, deadlines and errors. Merges must not
//            mutate another source's snapshot. Add synthetic file-detection,
//            outage and progressive-load browser tests.


// The district as a name. The report now holds a number (see
// CONFIG.HISTORIC.DISTRICT_CODES; 0 = none); a number we do not know is shown
// as "District N" rather than dropped, and anything that is already text (the
// older "2 Third Lake Ridge Local Historic District") passes through.
function histDistrictName(raw){
  var v = clean(raw);
  var m = v.match(/^(\d+)(?:\.0+)?$/);
  if (!m) return v;
  var code = String(parseInt(m[1], 10));
  // 0 means "no district" (the permit is not in one), so it has no bubble and
  // no filter pill; it is NOT shown as "District 0".
  if (code === "0") return "";
  return CONFIG.HISTORIC.DISTRICT_CODES[code] || ("District " + code);
}

// Merge one row of the Historic report into a permit (which may be new: a
// permit can appear in this report without being in the main one). Only the
// Historic track is its own; address, description, balance, contacts and
// Accela ids are filled in only where the main report left them empty, so
// the main report stays authoritative for everything it supplies.
function mergeHistoricRow(p, row){
  var C = CONFIG.HISTORIC.COLUMNS;
  takeFirst(p, "accela_id1", cellVal(row, C.ACCELA_ID1));
  takeFirst(p, "accela_id2", cellVal(row, C.ACCELA_ID2));
  takeFirst(p, "accela_id3", cellVal(row, C.ACCELA_ID3));
  takeFirst(p, "address", fmtAddress(cellVal(row, C.ADDRESS)));

  takeFirst(p, "description", cellVal(row, C.DESCRIPTION));

  if (!p.intake_raw) {
    var raw = cellVal(row, C.INTAKE_DATE);
    if (raw) { p.intake_raw = raw; p.intake_date = parseDate(raw); }
  }
  var bal = cellVal(row, C.BALANCE);
  if (bal && !p.balance_due) p.balance_due = bal;

  takeFirst(p, "hist_district", histDistrictName(cellVal(row, C.DISTRICT)));
  takeFirst(p, "hist_designation", cellVal(row, C.DESIGNATION));
  takeFirst(p, "hist_tasks", cellVal(row, C.TASKS));

  var tasksTxt = cellVal(row, C.TASKS);
  var land = { status: cellVal(row, C.LAND_STATUS), rev: cellVal(row, C.LAND_REVIEWER),
               comm: cellVal(row, C.LAND_COMMENTS), raw: cellVal(row, C.LAND_STATUS_DATE),
               active: cellVal(row, C.LAND_ACTIVE).toUpperCase(),
               complete: cellVal(row, C.LAND_COMPLETE).toUpperCase() };
  var hld  = { status: cellVal(row, C.STATUS), rev: cellVal(row, C.REVIEWER),
               comm: cellVal(row, C.COMMENTS), raw: cellVal(row, C.STATUS_DATE),
               active: cellVal(row, C.HIST_ACTIVE).toUpperCase(),
               complete: cellVal(row, C.HIST_COMPLETE).toUpperCase() };
  var shown = (land.active || hld.active)
    ? histTasksFromFlags(p, land, hld)
    : histTasksFromData(land, hld, tasksTxt);
  if (shown.land) {
    p.has_land = true;
    adoptTrack(p, "land", land.status, land.rev, parseDate(land.raw), land.comm, land.raw);
  }
  if (shown.hld) {
    p.has_hld = true;
    adoptTrack(p, "hist", hld.status, hld.rev, parseDate(hld.raw), hld.comm, hld.raw);
  }
  p.has_hist = p.has_land || p.has_hld;

  addContact(p.contacts, cellVal(row, C.CONTRACTOR_NAME),
    fmtPhone(cellVal(row, C.CONTRACTOR_PHONE)), cellVal(row, C.CONTRACTOR_EMAIL));
  addContact(p.designers, cellVal(row, C.DESIGNER_NAME),
    fmtPhone(cellVal(row, C.DESIGNER_PHONE)), cellVal(row, C.DESIGNER_EMAIL));
}

// Which Historic tasks to show, from the database's explicit workflow flags
// (roadmap A2, 5.66). Before this, presence was guessed from a task's data,
// so an active Landmark task with blank fields vanished beside an approved
// Local Historic task (independent review 2026-12-07, finding 2). Now:
// - any task that is active is shown, blank or not (blank = not started);
// - when some task is active, an inactive companion is not current work: it
//   is kept as context (p.hist_context, shown in Full details) and does not
//   enter queues, status cards, reviewer filters or workload counts;
// - when none is active (the permit is waiting on Permit Issuance with an
//   approved review), the finished tasks are shown. An inactive task that is
//   explicitly NOT finished beside a finished one is context, not current
//   work (roadmap R4, 5.78): before, it was shown and counted as Needs Review
//   only because it had data. With no finished task to show (or completion
//   not reported), every task is shown, as before, so no permit disappears.
function histTasksFromFlags(p, land, hld){
  var anyActive = land.active === "Y" || hld.active === "Y";
  var anyDone = land.complete === "Y" || hld.complete === "Y";
  var out = { land: false, hld: false };
  [["land", land, CONFIG.HISTORIC.TASK_LANDMARK], ["hld", hld, CONFIG.HISTORIC.TASK_HISTORIC]].forEach(function(t){
    var task = t[1];
    if (!task.active) return;                      // not on the permit
    if (task.active === "Y") { out[t[0]] = true; return; }
    if (!anyActive && !(anyDone && task.complete === "N")) { out[t[0]] = true; return; }
    if (!p.hist_context) p.hist_context = [];
    if (p.hist_context.some(function(c){ return c.label === t[2]; })) return;
    p.hist_context.push({ label: t[2], status: task.status, reviewer: task.rev,
                          date: parseDate(task.raw), complete: task.complete === "Y" });
  });
  return out;
}

// The report server's layout has no workflow flags, so there the older rule
// stays (its own adapter; the positional report is a fallback now): each task
// is shown when IT HAS DATA (a reviewer, status or comments). When neither
// has data, one block stands for "not started": the Local Historic task if
// the report lists it as open, else the Landmark task if that is listed, else
// (an older export that names no task) the Local Historic task. In that
// report the Landmark columns are usually empty, so showing a task merely for
// being open would put a blank Landmark block on every permit that lists it.
function histTasksFromData(land, hld, tasksTxt){
  var out = { land: !!(land.status || land.rev || land.comm),
              hld:  !!(hld.status || hld.rev || hld.comm) };
  if (!out.land && !out.hld) {
    var landListed = tasksTxt.indexOf(CONFIG.HISTORIC.TASK_LANDMARK) >= 0;
    var hldListed  = tasksTxt.indexOf(CONFIG.HISTORIC.TASK_HISTORIC) >= 0;
    if (landListed && !hldListed) out.land = true; else out.hld = true;
  }
  return out;
}

// The Historic groups a permit belongs to (see CONFIG.HISTORIC.GROUPS), in
// the configured order, then any district the report names that is not
// configured. Empty for a permit with neither a district nor a designation.
function histGroupsFor(p){
  var district = collapse(p.hist_district);
  var designation = collapse(p.hist_designation);
  var out = [];
  var explained = { district: false, designation: false };
  CONFIG.HISTORIC.GROUPS.forEach(function(g){
    var hit = g.field === "district"
      ? (district && district.indexOf(g.match) >= 0)
      : (designation && designation === g.match);
    if (hit) { out.push(g.label); explained[g.field] = true; }
  });
  if (district && !explained.district) {
    out.push(clean(p.hist_district).replace(/^\d+\s+/, "").replace(/\s+Local Historic District$/i, ""));
  }
  if (designation && !explained.designation) out.push(clean(p.hist_designation));
  return out;
}

// The two Historic-view tasks, each as [category, sub] ([null, null] when
// absent or inactive, i.e. Not Required / Withdrawn / Closed).
function landTrack(p){
  if (!p.has_land) return [null, null];
  return taskCategory(p.land_status, "hist");
}
function hldTrack(p){
  if (!p.has_hld) return [null, null];
  return taskCategory(p.hist_status, "hist");
}

// Which task a permit is judged by on the Historic view when BOTH are open:
// the one that most needs someone's attention. Waiting for a reviewer comes
// before not yet started, then revisions with the applicant, then anything
// unrecognised, then finished. A tie goes to Landmark Review. Returns "land",
// "hld" or null (neither task is active).
var HIST_PRIORITY = [CAT_NEEDS_REV, CAT_IN_LINE, CAT_ON_APPL, CAT_OTHER, CAT_REV_DONE];
function histPrimary(p){
  var l = landTrack(p)[0], h = hldTrack(p)[0];
  if (l === null && h === null) return null;
  if (l === null) return "hld";
  if (h === null) return "land";
  var li = HIST_PRIORITY.indexOf(l), hi = HIST_PRIORITY.indexOf(h);
  return (hi >= 0 && (li < 0 || hi < li)) ? "hld" : "land";
}

// The Historic view's category for the permit: that of its primary task.
function histTrack(p){
  var which = histPrimary(p);
  if (which === "land") return landTrack(p);
  if (which === "hld") return hldTrack(p);
  return [null, null];
}

// The primary task's own fields (what the age and the reviewer filter use).
function histPrimaryFields(p){
  var which = histPrimary(p);
  if (which === "land") return { status: p.land_status, date: p.land_status_date, reviewer: taskAssignment(p, "land", "land").name };
  if (which === "hld")  return { status: p.hist_status, date: p.hist_status_date, reviewer: taskAssignment(p, "hld", "hist").name };
  return { status: "", date: null, reviewer: "" };
}

// Each ACTIVE Historic task on its own: who has it, its stage and its age
// (same rule as the row: from intake until a reviewer acts, then from the
// task's status date). The metrics panel's per-reviewer table counts every
// task under its own reviewer; before 5.30 a permit with both tasks open
// counted only under the reviewer of the more urgent one, while the reviewer
// filter already found it under both.
function histTaskList(p, intakeDays){
  var out = [];
  var add = function(variant, tr, reviewer, status, date){
    if (tr[0] === null) return;
    var days = countFromIntake(status) || !date ? intakeDays : daysBetween(date, STATE.today);
    out.push({ v: variant, rev: clean(reviewer), cat: tr[0], sub: tr[1] || "",
               days: (days === null || days === undefined) ? null : days });
  };
  if (p.has_land) add("land", landTrack(p), taskAssignment(p, "land", "land").name, p.land_status, p.land_status_date);
  if (p.has_hld)  add("hld",  hldTrack(p),  taskAssignment(p, "hld", "hist").name, p.hist_status, p.hist_status_date);
  return out;
}

// Every reviewer on an ACTIVE Historic task (either task), for the filter.
function histReviewersFor(p){
  var out = [];
  var land = taskAssignment(p, "land", "land").name, hld = taskAssignment(p, "hld", "hist").name;
  if (landTrack(p)[0] !== null && land) out.push(land);
  if (hldTrack(p)[0] !== null && hld && out.indexOf(hld) < 0) out.push(hld);
  return out;
}

// ----------------------------------------------------------------------------
// The Historic report
// ----------------------------------------------------------------------------

// Turn the Historic report's XML into plain row objects (attribute name ->
// value), refusing anything that is not that report or whose columns no
// longer look like the layout CONFIG.HISTORIC describes. Returns an array;
// an export with the right report name and no rows is a valid empty report.
function parseHistoricXml(text, sourceLabel){
  try { return parseHistoricXmlContent(text, sourceLabel || "The Historic report"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseHistoricXmlContent(text, where){
  var H = CONFIG.HISTORIC;
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  var name = root ? root.getAttribute("Name") : "";
  if (!root || root.localName !== "Report" ||
      (root.namespaceURI && H.NAMESPACES.indexOf(root.namespaceURI) < 0) ||
      (name && H.REPORT_NAMES.indexOf(name) < 0)) {
    throw new Error(where + " is XML from a different report. Expected \"" +
      H.REPORT_NAMES[0] + "\".");
  }
  var details = doc.getElementsByTagNameNS(root.namespaceURI || H.NAMESPACES[0], "Details");
  if (details.length === 0) details = doc.getElementsByTagName("Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = {}, attrs = details[i].attributes;
    for (var a = 0; a < attrs.length; a++) row[attrs[a].name] = attrs[a].value;
    if (Object.prototype.hasOwnProperty.call(row, H.NAMED_COLUMNS.RECORD_ID)) {
      var normalized = {};
      Object.keys(H.NAMED_COLUMNS).forEach(function(field){
        if (Object.prototype.hasOwnProperty.call(row, H.NAMED_COLUMNS[field])) {
          normalized[H.COLUMNS[field]] = row[H.NAMED_COLUMNS[field]];
        }
      });
      row = normalized;
    }
    rows.push(row);
  }
  var problem = historicLayoutProblem(rows);
  if (problem) throw new Error(where + " has a different layout than this " +
    "dashboard expects, so it was not used. " + problem +
    " The report was probably edited; the column table CONFIG.HISTORIC in " +
    "the dashboard needs updating to match.");
  // Read straight from live Accela data (serve_dashboard.py HISTORIC_SOURCE):
  // the badge and support details say so.
  rows.via = root.getAttribute("DashboardSource") || "";
  return rows;
}

var HISTORIC_ID_RE = /^[A-Za-z]+-\d{2,4}-\d+$/;

// The report names its columns by position, so a re-ordered report would
// read the wrong values without any error. Check what must be true of the
// right layout: the permit-number column holds permit numbers, the intake
// column holds dates, and the status column holds statuses, not dates or
// numbers. A few odd rows are tolerated (10%); a column of nonsense is not.
function historicLayoutProblem(rows){
  if (!rows.length) return "";
  var C = CONFIG.HISTORIC.COLUMNS;
  var allowed = Object.keys(C).map(function(k){ return C[k]; });
  if (rows.some(function(row){ return Object.keys(row).some(function(k){
    return /^cell\d+$/.test(k) && allowed.indexOf(k) < 0;
  }); })) return "Unexpected positional columns were found.";
  var badId = 0, badDate = 0, badStatus = 0;
  rows.forEach(function(row){
    if (!HISTORIC_ID_RE.test(cellVal(row, C.RECORD_ID))) badId++;
    if ([C.INTAKE_DATE, C.STATUS_DATE, C.LAND_STATUS_DATE].some(function(k){
      var d = cellVal(row, k); return d && !parseDate(d);
    })) badDate++;
    var s = cellVal(row, C.STATUS);
    if (s && (parseDate(s) || /^[\d.,$ -]+$/.test(s))) badStatus++;
  });
  // More than one row in ten wrong means the column holds something else.
  // (An earlier "at least max(1, n/10)" test refused a report of under 20
  // rows over a single odd permit number, contradicting the 10% promise.)
  var tooMany = function(bad){ return bad * 10 > rows.length; };
  if (tooMany(badId)) return "The permit-number column (" + C.RECORD_ID + ") does not hold permit numbers.";
  if (tooMany(badDate)) return "The intake-date column (" + C.INTAKE_DATE + ") does not hold dates.";
  if (tooMany(badStatus)) return "The status column (" + C.STATUS + ") does not hold statuses.";
  return "";
}

// Add the Historic report's rows to the permits already read from the main
// report: a permit found in both gets a Historic track; one found only here
// becomes a permit of its own (it shows under Historic only).
function mergeHistoricRows(permits, rows){
  var C = CONFIG.HISTORIC.COLUMNS;
  var skipped = 0;
  rows.forEach(function(row){
    var rid = cellVal(row, C.RECORD_ID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    mergeHistoricRow(p, row);
  });
  return { rows: rows.length, skipped: skipped };
}

// Adapter used by isolated parser tests and callers with already-fetched
// Historic text. The application commits generation-checked results through
// 57-reports.js; both paths share the same report state.
function mergeHistoricResult(data, got){
  var provider = REPORT_SOURCES.historic;
  try {
    if (got.error) throw got.error;
    provider.snapshot = parseHistoricXml(got.text); provider.at = new Date(); provider.error = null;
  } catch (err) { provider.error = err; }
  data.historic = reportMeta(provider);
  if (provider.snapshot) {
    var kept = mergeHistoricRows(data.permits, provider.snapshot);
    data.historic.rows = kept.rows;
  }
  return data;
}

// The Historic district / landmark filter: the configured groups, always, in
// their configured order, then any other group the report produced. (The
// pills themselves are built with every view's by buildGroupOptions.)
function histGroupOptionValues(){
  var labels = CONFIG.HISTORIC.GROUPS.map(function(g){ return g.label; });
  STATE.permits.forEach(function(p){
    histGroupsFor(p).forEach(function(g){
      if (labels.indexOf(g) < 0) labels.push(g);
    });
  });
  return labels;
}

// The short form of a load error for a report's badge and banner: its first line
// ("HTTP 500"), plus the report server's own explanation when the local
// server passed one on (a line starting "Report server:"; see
// report_server_reason in serve_dashboard.py). Without it, "HTTP 500" alone
// sent staff to test the report by hand to learn it was rsProcessingAborted.
function errorSummary(message){
  var lines = String(message || "").split("\n").map(function(l){ return l.trim(); })
    .filter(function(l){ return l; });
  if (!lines.length) return "";
  for (var i = 1; i < lines.length; i++) {
    if (lines[i].indexOf("Report server:") === 0) {
      return lines[0] + ": " + lines[i].slice("Report server:".length).trim();
    }
  }
  return lines[0];
}

