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
//   page:    a fetch that never rejects (fetchHistoricText), a parser that
//            refuses the wrong report (parseHistoricXml), a merge into the
//            permits (mergeHistoricRows), and a call from fetchAndParse.
//   Copy this file's shape; keep the main report the only one that can fail
//   the whole load.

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

  // Every row in this report is a permit with an active Landmark and/or
  // Local Historic review task, so the track exists even before anyone has
  // acted on it (blank status). Each task is shown when IT HAS DATA (a
  // reviewer, status or comments): one with data shows alone, both with data
  // show both. When neither has any data yet, one block stands for "not
  // started": the Local Historic task if the report lists it as open, else
  // the Landmark task if that is listed, else (an older export that names no
  // task) the Local Historic task. In the live report the Landmark columns
  // are usually empty, so showing a task merely for being open would put a
  // blank Landmark block on every permit that lists it.
  var tasksTxt = cellVal(row, C.TASKS);
  var hldStatus = cellVal(row, C.STATUS), hldRev = cellVal(row, C.REVIEWER);
  var hldComm = cellVal(row, C.COMMENTS), hldRaw = cellVal(row, C.STATUS_DATE);
  var landStatus = cellVal(row, C.LAND_STATUS), landRev = cellVal(row, C.LAND_REVIEWER);
  var landComm = cellVal(row, C.LAND_COMMENTS), landRaw = cellVal(row, C.LAND_STATUS_DATE);
  var landHas = !!(landStatus || landRev || landComm);
  var hldHas  = !!(hldStatus || hldRev || hldComm);
  if (!landHas && !hldHas) {
    var landListed = tasksTxt.indexOf(CONFIG.HISTORIC.TASK_LANDMARK) >= 0;
    var hldListed  = tasksTxt.indexOf(CONFIG.HISTORIC.TASK_HISTORIC) >= 0;
    if (landListed && !hldListed) landHas = true; else hldHas = true;
  }
  if (landHas) {
    p.has_land = true;
    adoptTrack(p, "land", landStatus, landRev, parseDate(landRaw), landComm, landRaw);
  }
  if (hldHas) {
    p.has_hld = true;
    adoptTrack(p, "hist", hldStatus, hldRev, parseDate(hldRaw), hldComm, hldRaw);
  }
  p.has_hist = p.has_land || p.has_hld;

  addContact(p.contacts, cellVal(row, C.CONTRACTOR_NAME),
    fmtPhone(cellVal(row, C.CONTRACTOR_PHONE)), cellVal(row, C.CONTRACTOR_EMAIL));
  addContact(p.designers, cellVal(row, C.DESIGNER_NAME),
    fmtPhone(cellVal(row, C.DESIGNER_PHONE)), cellVal(row, C.DESIGNER_EMAIL));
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
  if (which === "land") return { status: p.land_status, date: p.land_status_date, reviewer: p.land_reviewer };
  if (which === "hld")  return { status: p.hist_status, date: p.hist_status_date, reviewer: p.hist_reviewer };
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
  if (p.has_land) add("land", landTrack(p), p.land_reviewer, p.land_status, p.land_status_date);
  if (p.has_hld)  add("hld",  hldTrack(p),  p.hist_reviewer, p.hist_status, p.hist_status_date);
  return out;
}

// Every reviewer on an ACTIVE Historic task (either task), for the filter.
function histReviewersFor(p){
  var out = [];
  if (landTrack(p)[0] !== null && clean(p.land_reviewer)) out.push(clean(p.land_reviewer));
  if (hldTrack(p)[0] !== null && clean(p.hist_reviewer) && out.indexOf(clean(p.hist_reviewer)) < 0) {
    out.push(clean(p.hist_reviewer));
  }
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

// Fetch the Historic report's text. NEVER rejects: if the Historic report is
// unavailable the other views must still work, so a failure is returned as
// { error } and recorded by mergeHistoricResult instead of failing the load.
function fetchHistoricText(){
  return fetch(CONFIG.HISTORIC_PROXY_URL, { credentials: "include", cache: "no-store" })
    .then(function(resp){
      if (!resp.ok) {
        return resp.text().then(function(errBody){
          var detail = errBody && errBody.trim() ? errBody.trim() : (resp.statusText || "");
          throw new Error("HTTP " + resp.status + "\n\n" + detail);
        });
      }
      return resp.text();
    })
    .then(function(text){ return { text: text }; },
          function(err){ return { error: err }; });
}

// Merge a fetched Historic report into `data` (from the main report), and
// record the outcome on data.historic for the header line and the tab.
//
// If this fetch failed but an earlier one worked, the earlier Historic rows
// are merged in again and marked stale, so a passing report-server problem
// does not empty the Historic view (the main report already keeps its last
// good copy the same way). Nothing is stored on disk: the copy lives only
// as long as the window.
var _historicLastGood = null;      // { rows, at } from the last good fetch
function mergeHistoricResult(data, got){
  try {
    if (got.error) throw got.error;
    var rows = parseHistoricXml(got.text);
    var merged = mergeHistoricRows(data.permits, rows);
    _historicLastGood = { rows: rows, at: new Date() };
    data.historic = { ok: true, rows: merged.rows, skipped: merged.skipped };
  } catch (err) {
    console.error("Historic report not loaded:", err);
    var message = String(err && err.message || err);
    if (_historicLastGood) {
      var kept = mergeHistoricRows(data.permits, _historicLastGood.rows);
      data.historic = { ok: false, stale: true, at: _historicLastGood.at,
                        rows: kept.rows, message: message };
    } else {
      data.historic = { ok: false, message: message };
    }
  }
  return data;
}

// The Historic district / landmark filter: the configured groups, always, in
// their configured order, then any other group the report produced.
function buildHistGroupOptions(){
  var box = document.getElementById("histGroupList");
  if (!box) return;
  var labels = CONFIG.HISTORIC.GROUPS.map(function(g){ return g.label; });
  STATE.permits.forEach(function(p){
    histGroupsFor(p).forEach(function(g){
      if (labels.indexOf(g) < 0) labels.push(g);
    });
  });
  box.innerHTML = labels.map(function(g){
    return '<label class="revpill">' +
      '<input type="checkbox" class="f-hgrp" value="' + esc(g) + '">' +
      '<span>' + esc(g) + '</span>' +
    '</label>';
  }).join("");
}

// Why the Historic view has nothing to show, or "" when it loaded. Used by
// the header line and by the Historic tab's empty message, so the two always
// say the same thing. The first line of an error is the short reason; the
// rest is detail for the log.
// The short form of a load error for the header line: its first line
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

function historicNotice(data){
  if (_lastGoodSource === "file") {
    return "The Historic view needs the report server and is not available from a downloaded file";
  }
  var h = data && data.historic;
  if (!h || h.ok) return "";
  var reason = errorSummary(h.message);
  if (h.stale) {
    return "The Historic report could not be refreshed" + (reason ? " (" + reason + ")" : "") +
           "; the Historic view is showing the copy loaded at " +
           (h.at ? h.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "an earlier time") +
           ". Click Refresh data to try again";
  }
  return "The Historic report could not be loaded" + (reason ? " (" + reason + ")" : "") +
         ". Click Refresh data to try again";
}

// Why a view that depends on an extra report (REVIEW_TYPES `report`) is
// empty, or "" when that report loaded (or a stale copy is being shown).
function reportDownNotice(report){
  if (report === "historic") {
    if (STATE.historic && STATE.historic.stale) return "";
    return historicNotice({ historic: STATE.historic });
  }
  return "";
}
