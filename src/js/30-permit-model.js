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
    intake_from: "",          // the REPORT_SOURCES id that gave the intake date
    balance_from: "",         // and the balance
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

// A person as the source wrote them. One display name per person is decided
// once the data is combined (combineStaffNames, 33-staff-names.js).
function reviewerName(raw){
  return clean(raw);
}

// The first source to supply a field keeps it (field authority is the fixed
// REPORT_SOURCES order; 32-records.js). A later different value is recorded
// for identity fields instead of vanishing (noteFieldOffer).
function takeFirst(p, attr, value){
  if (!value) return;
  if (!p[attr]) { p[attr] = value; noteFieldOffer(p, attr, value, true); }
  else noteFieldOffer(p, attr, value, false);
}

// The record `rid` names, added to `permits` when no source has listed it yet.
function permitFor(permits, rid){
  var p = permits.get(rid);
  if (!p) { p = makePermit(rid); permits.set(rid, p); }
  return p;
}

// The shared merge of a source with one row per record (Issued permits,
// Online Permits intake, Certificate of Occupancy): the first row's item is
// kept as p[track + "_item"] and a repeated row is ignored; the row offers
// the address, description and Accela ids; `more(p, row)` adds what only
// that source knows.
function mergeRecordItemRows(permits, rows, track, source, itemFromRow, more){
  var skipped = rows.scopeSkipped || 0, itemKey = track + "_item";
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permitFor(permits, rid);
    if (p[itemKey]) return;
    p[itemKey] = itemFromRow(row);
    p["has_" + track] = true;
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    offerRecordIdentity(p, [row.AccelaID1, row.AccelaID2, row.AccelaID3], source);
    if (more) more(p, row);
  });
  return { rows: rows.length, skipped: skipped };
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
// `newer`: the caller knows that this row is the later reading.
function adoptTrack(p, prefix, status, reviewer, date, comments, rawDate, newer){
  var rank = trackRank(date, status, reviewer, comments, workflowTime(rawDate));
  var key = "_" + prefix + "_rank";
  if (!newer && !betterRank(rank, p[key])) return;
  p[key] = rank;
  p[prefix + "_status"]      = status;
  p[prefix + "_reviewer"]    = reviewerName(reviewer);
  p[prefix + "_status_date"] = date;
  p[prefix + "_comments"]    = comments;
}

// One entry per person. 6.51 (staff report): an online submittal names the
// same person as its Applicant and as its licensed professional (the
// Applicant contact and the GENERAL contractor), so the panel showed
// "EXAMPLE CO ... (Applicant)" and "EXAMPLE CO ... (GENERAL)" with the same phone
// and email. A contact with the same email (or, with no email, the same name
// before its "(type)") and the same phone is the one already listed: its
// types are added to that entry, "(Applicant, GENERAL)", and the fuller name
// is kept.
// digits: phoneDigits(phone), when the caller has it already (IPERF, 7.33).
function addContact(bucket, name, phone, email, digits){
  if (!name && !phone && !email) return;
  if (digits === undefined) digits = phoneDigits(phone);
  var key = (name || "").toLowerCase() + "|" + digits + "|" + (email || "").toLowerCase();
  if (bucket[key]) return;
  var keys = Object.keys(bucket);
  if (!keys.length) { bucket[key] = [name, phone, email]; return; }
  var mine = contactNameParts(name);
  var same = keys.filter(function(k){ return samePerson(bucket[k], [name, phone, email], digits); })[0];
  if (!same) { bucket[key] = [name, phone, email]; return; }
  var have = contactNameParts(bucket[same][0]);
  var base = mine.base.length > have.base.length ? mine.base : have.base;
  var types = have.types.slice();
  mine.types.forEach(function(t){
    if (!types.some(function(x){ return x.toLowerCase() === t.toLowerCase(); })) types.push(t);
  });
  bucket[same][0] = types.length ? (base ? base + " (" + types.join(", ") + ")" : types.join(", ")) : base;
}

// Are these two entries ([name, phone, email]) one person? One telephone and
// one address; without an address, also one name. digits: b's telephone.
function samePerson(a, b, digits){
  var mail = (b[2] || "").toLowerCase();
  if (phoneDigits(a[1]) !== digits || (a[2] || "").toLowerCase() !== mail) return false;
  var name = mail ? "" : contactNameParts(b[0]).base.toLowerCase();
  return !!mail || (!!name && contactNameParts(a[0]).base.toLowerCase() === name);
}

// "NAME (Type)" -> { base: "NAME", types: ["Type"] }; "NAME (A, B)" gives
// both types.
function contactNameParts(name){
  var text = String(name || "").trim();
  var m = text.match(/^(.*?)\s*\(([^()]*)\)$/);
  if (!m) return { base: text, types: [] };
  return { base: m[1], types: m[2].split(",").map(function(t){ return t.trim(); }).filter(function(t){ return !!t; }) };
}

// Merge a single XML row (object of attribute name -> string) into a permit.
function mergeRow(p, row){
  // Accela internal ID parts, if this report supplies them under any of
  // the accepted column names. Harmless no-op when absent.
  offerRecordIdentity(p, [firstCell(row, CONFIG.ACCELA.ID1_FIELDS),
    firstCell(row, CONFIG.ACCELA.ID2_FIELDS), firstCell(row, CONFIG.ACCELA.ID3_FIELDS)], "main");

  takeFirst(p, "address", fmtAddress(cellVal(row, "ADDR_LINE")));

  var descVal = cellVal(row, "DESCRIPTION");
  if (descVal && descVal.length > p.description.length) {
    p.description = descVal;
  }

  if (!p.intake_raw) {
    var raw = cellVal(row, "Intake_STATUS_DATE");
    if (raw) {
      p.intake_raw = raw; p.intake_from = "main";
      p.intake_date = p.main_intake = parseDate(raw);
    }
  }

  var bal = cellVal(row, "BALANCE_DUE");
  if (bal && !p.balance_due) { p.balance_due = bal; p.balance_from = "main"; }

  var taskVal = cellVal(row, "ACTIVE_WORKFLOW");
  if (taskVal) {
    if (!p.task) p.task = taskVal;
    // A sign permit's stage is named Issuance; it stays under its review
    // while that is active too (7.73).
    var names = taskVal.split(",").map(taskNameKey);
    if (taskVal.toLowerCase().indexOf(CONFIG.PERMIT_ISSUANCE_PHRASE) >= 0 ||
        (isSignPermit(p.record_id) && names.indexOf(taskNameKey(CONFIG.SIGN_ISSUANCE_TASK)) >= 0 && names.indexOf("zoningreview") < 0)) {
      p.ready = true;
      p.task = taskVal;
    }
  }

  // The Building Code (plan) and Zoning reviews share one column layout.
  mergeReviewColumns(p, row, "PlanReview", "plan");
  mergeReviewColumns(p, row, "ZoningReview", "zon");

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

// One review's columns (<column>_STATUS, _ACTION_BY_NAME_FML, _STATUS_DATE,
// _COMMENTS) into the permit's <prefix>_* fields. The track exists when the
// report has its columns at all, even if this row leaves them empty; the
// values come from one row as a whole (adoptTrack).
function mergeReviewColumns(p, row, column, prefix){
  var status = cellVal(row, column + "_STATUS");
  var reviewer = cellVal(row, column + "_ACTION_BY_NAME_FML");
  var rawDate = cellVal(row, column + "_STATUS_DATE");
  var comments = cellVal(row, column + "_COMMENTS");
  if (status || reviewer || comments) {
    p["has_" + prefix] = true;
    adoptTrack(p, prefix, status, reviewer, parseDate(rawDate), comments, rawDate);
  } else if ((column + "_STATUS" in row) || (column + "_ACTION_BY_NAME_FML" in row)) {
    p["has_" + prefix] = true;
  }
}

// Derived properties (computed on-demand)
function planTrack(p){
  if (!p.has_plan) return [null, null];
  // Prefix-based suppression (ZON, BLDCRZ, BLDRRZ) — no Building Code Review
  if (suppressesPlanTrack(p.record_id)) return [null, null];
  return taskCategory(p.plan_status, "plan");
}
function zonTrack(p){
  if (!p.has_zon) return [null, null];
  return taskCategory(p.zon_status, "zon");
}
function permitCategories(p){
  var cats = [];
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    tasksFor(p, track).forEach(function(task){
      if (cats.indexOf(task.cat) < 0) cats.push(task.cat);
    });
  });
  return cats;
}
