// ============================================================================
// PERMIT MODEL — originally ported from the v2 Python generator (docs/archive/)
// ============================================================================

function makePermit(recordId){
  return {
    record_id: recordId,
    address: "",
    description: "",
    intake_date: null,
    intake_raw: "",
    has_plan: false, plan_reviewer: "", plan_status: "",
    plan_status_date: null, plan_comments: "",
    has_zon: false, zon_reviewer: "", zon_status: "",
    zon_status_date: null, zon_comments: "",
    // Historic track: filled only from the Historic report (see
    // mergeHistoricRow). A permit can exist ONLY there.
    // has_hist = has either task. hist_* is the Local Historic Review task,
    // land_* the Landmark Review task (they are separate workflow tasks).
    has_hist: false, has_hld: false, has_land: false,
    hist_reviewer: "", hist_status: "",
    hist_status_date: null, hist_comments: "",
    land_reviewer: "", land_status: "",
    land_status_date: null, land_comments: "",
    hist_district: "", hist_designation: "", hist_tasks: "",
    task: "",
    ready: false,
    contacts: {},
    designers: {},
    balance_due: "",
    // Accela internal record key (three parts). Populated only if the
    // report supplies them; empty otherwise. See CONFIG.ACCELA.
    accela_id1: "", accela_id2: "", accela_id3: "",
    // Which row each track's snapshot currently comes from. See adoptTrack.
    _plan_rank: null, _zon_rank: null, _hist_rank: null, _land_rank: null
  };
}

// Treat the SSRS "NULL" string and literally-empty strings the same.
function cellVal(row, key){
  var v = clean(row[key]);
  if (!v || v.toUpperCase() === "NULL") return "";
  return v;
}

// Return the first non-empty value among several possible column names.
// Lets the dashboard accept more than one spelling without code changes.
function firstCell(row, names){
  for (var i = 0; i < names.length; i++) {
    var v = cellVal(row, names[i]);
    if (v) return v;
  }
  return "";
}

// Status text as staff should read it. The report uses Accela's wording;
// these are the phrasings the office actually uses. Display only - the raw
// value still drives categorisation, so renaming one here can never change
// which bucket a permit lands in.
// All four statuses that mean "the applicant owes us something" read the
// same way on screen. Accela records the distinction between them; staff
// don't act on it differently, and four phrasings for one situation made
// the list harder to scan.
var STATUS_DISPLAY = {
  "assigned for review":       "Assigned For Initial Review",
  "additional info required":  "Revisions Needed",
  "additional info requested": "Revisions Needed",
  "resubmit":                  "Revisions Needed",
  "failure to resubmit":       "Revisions Needed"
};

function statusDisplay(raw){
  var v = clean(raw);
  if (!v) return "";
  return STATUS_DISPLAY[collapse(v)] || v;
}

// Map a reviewer's recorded name to the name staff use. Unknown names pass
// through unchanged, so a new reviewer needs no code change.
function reviewerName(raw){
  var n = clean(raw);
  var alias = CONFIG.REVIEWER_ALIASES[n];
  return alias || n;
}

function takeFirst(p, attr, value){
  if (!p[attr] && value) p[attr] = value;
}

// Score one row's snapshot of one review track, for choosing between rows.
// A row carrying a status date beats one without; a later date beats an
// earlier one; then the fuller row; then the text itself. The last two are
// arbitrary but total, which is the point: the winner cannot depend on the
// order the rows happened to arrive in.
function trackRank(date, status, reviewer, comments, timestamp){
  return {
    hasDate: date ? 1 : 0,
    time: timestamp !== null ? timestamp : (date ? date.getTime() : 0),
    filled: (status ? 1 : 0) + (reviewer ? 1 : 0) + (comments ? 1 : 0),
    text: (status || "") + "\u0000" + (reviewer || "") + "\u0000" + (comments || "")
  };
}

// Is candidate rank a strictly better claim on the track than incumbent?
function betterRank(cand, cur){
  if (!cur) return true;
  if (cand.hasDate !== cur.hasDate) return cand.hasDate > cur.hasDate;
  if (cand.time !== cur.time) return cand.time > cur.time;
  if (cand.filled !== cur.filled) return cand.filled > cur.filled;
  return cand.text > cur.text;
}

// Take a review track from one row - all of it, or none of it.
//
// The report repeats every workflow column once per contact, and in live
// data those copies are not always identical. Merging the fields
// independently (newest date, first reviewer, longest comment) could
// assemble a permit that exists in no single row: an old status beside a
// newer date, with a third row's reviewer. Worse, which one you got
// depended on the order the rows arrived in, so the same report could put
// a permit in a different bucket on a different day. Choose the
// authoritative row instead and take status, reviewer, date and comments
// from it together.
function adoptTrack(p, prefix, status, reviewer, date, comments, rawDate){
  var rank = trackRank(date, status, reviewer, comments, workflowTime(rawDate));
  var key = "_" + prefix + "_rank";
  if (!betterRank(rank, p[key])) return;
  p[key] = rank;
  p[prefix + "_status"]      = status;
  p[prefix + "_reviewer"]    = reviewerName(reviewer);
  p[prefix + "_status_date"] = date;
  p[prefix + "_comments"]    = comments;
}

function addContact(bucket, name, phone, email){
  if (!name && !phone && !email) return;
  var key = (name || "").toLowerCase() + "|" + phoneDigits(phone) + "|" + (email || "").toLowerCase();
  if (!bucket[key]) bucket[key] = [name, phone, email];
}

// Merge a single XML row (object of attribute name -> string) into a permit.
function mergeRow(p, row){
  // Accela internal ID parts, if this report supplies them under any of
  // the accepted column names. Harmless no-op when absent.
  takeFirst(p, "accela_id1", firstCell(row, CONFIG.ACCELA.ID1_FIELDS));
  takeFirst(p, "accela_id2", firstCell(row, CONFIG.ACCELA.ID2_FIELDS));
  takeFirst(p, "accela_id3", firstCell(row, CONFIG.ACCELA.ID3_FIELDS));

  takeFirst(p, "address", fmtAddress(cellVal(row, "ADDR_LINE")));

  var descVal = cellVal(row, "DESCRIPTION");
  if (descVal && descVal.length > p.description.length) {
    p.description = descVal;
  }

  if (!p.intake_raw) {
    var raw = cellVal(row, "Intake_STATUS_DATE");
    if (raw) {
      p.intake_raw = raw;
      p.intake_date = parseDate(raw);
    }
  }

  var bal = cellVal(row, "BALANCE_DUE");
  if (bal && !p.balance_due) p.balance_due = bal;

  var taskVal = cellVal(row, "ACTIVE_WORKFLOW");
  if (taskVal) {
    if (!p.task) p.task = taskVal;
    if (taskVal.toLowerCase().indexOf(CONFIG.PERMIT_ISSUANCE_PHRASE) >= 0) {
      p.ready = true;
      p.task = taskVal;
    }
  }

  // Plan track
  var pStatus = cellVal(row, "PlanReview_STATUS");
  var pRev    = cellVal(row, "PlanReview_ACTION_BY_NAME_FML");
  var pDate   = parseDate(cellVal(row, "PlanReview_STATUS_DATE"));
  var pComm   = cellVal(row, "PlanReview_COMMENTS");
  var planColPresent = ("PlanReview_STATUS" in row) || ("PlanReview_ACTION_BY_NAME_FML" in row);
  if (pStatus || pRev || pComm) {
    p.has_plan = true;
    adoptTrack(p, "plan", pStatus, pRev, pDate, pComm, cellVal(row, "PlanReview_STATUS_DATE"));
  } else if (planColPresent) {
    p.has_plan = true;
  }

  // Zoning track
  var zStatus = cellVal(row, "ZoningReview_STATUS");
  var zRev    = cellVal(row, "ZoningReview_ACTION_BY_NAME_FML");
  var zDate   = parseDate(cellVal(row, "ZoningReview_STATUS_DATE"));
  var zComm   = cellVal(row, "ZoningReview_COMMENTS");
  var zonColPresent = ("ZoningReview_STATUS" in row) || ("ZoningReview_ACTION_BY_NAME_FML" in row);
  if (zStatus || zRev || zComm) {
    p.has_zon = true;
    adoptTrack(p, "zon", zStatus, zRev, zDate, zComm, cellVal(row, "ZoningReview_STATUS_DATE"));
  } else if (zonColPresent) {
    p.has_zon = true;
  }

  // Contacts
  addContact(p.contacts,
    cellVal(row, "Prof_Business_Name"),
    fmtPhone(cellVal(row, "Prof_Phone1")),
    cellVal(row, "Prof_Email"));

  addContact(p.designers,
    cellVal(row, "ASI_CONTACT_PERSON"),
    fmtPhone(cellVal(row, "ASI_TELEPHONE_NUMBER")),
    cellVal(row, "ASI_EMAIL"));
}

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

  var descVal = cellVal(row, C.DESCRIPTION);
  if (descVal && descVal.length > p.description.length) p.description = descVal;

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

// Derived properties (computed on-demand)
function planTrack(p){
  if (!p.has_plan) return [null, null];
  // Prefix-based suppression (ZON, BLDCRZ, BLDRRZ) — no Building Code Review
  if (suppressesPlanTrack(p.record_id)) return [null, null];
  return categorizeStatus(p.plan_status);
}
function zonTrack(p){
  if (!p.has_zon) return [null, null];
  return categorizeStatus(p.zon_status);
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
  return categorizeStatus(p.land_status);
}
function hldTrack(p){
  if (!p.has_hld) return [null, null];
  return categorizeStatus(p.hist_status);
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

// Every reviewer on an ACTIVE Historic task (either task), for the filter.
function histReviewersFor(p){
  var out = [];
  if (landTrack(p)[0] !== null && clean(p.land_reviewer)) out.push(clean(p.land_reviewer));
  if (hldTrack(p)[0] !== null && clean(p.hist_reviewer) && out.indexOf(clean(p.hist_reviewer)) < 0) {
    out.push(clean(p.hist_reviewer));
  }
  return out;
}
function permitCategories(p){
  if (p.ready) return [CAT_READY];
  var cats = [];
  var pc = planTrack(p)[0];
  var zc = zonTrack(p)[0];
  var hc = histTrack(p)[0];
  if (pc && cats.indexOf(pc) < 0) cats.push(pc);
  if (zc && cats.indexOf(zc) < 0) cats.push(zc);
  if (hc && cats.indexOf(hc) < 0) cats.push(hc);
  // Inactive-only records are excluded from active lists and summary counts.
  return cats;
}

