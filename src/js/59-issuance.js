// ============================================================================
// ISSUANCE — permits at Permit Issuance (database-only source, 5.72; roadmap C1)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "issuance" (report_scripts.ISSUANCE_SQL):
// one row per permit whose ACTIVE workflow task is Permit Issuance, read live
// from Accela, with the evidence a "ready to issue" claim needs.
//
// Staff rule (December 2026): a permit is ready to issue when the active task
// is Permit Issuance and the fees are paid, but a $0 balance alone does not
// prove that: fees assessed but not yet invoiced do not show in the balance.
// So "Ready to issue" needs ALL of: a reported balance of exactly $0, no fee
// item still marked NEW (assessed, not invoiced), no applied hold or lock, no
// other open review task, and current data. Anything missing, unknown or
// out of date makes it "Needs verification", with the reasons listed; a
// positive balance and nothing else is "Balance due" (the applicant's move).
// Accela stays the place to issue: the view never claims more than the
// reported evidence shows.

function parseIssuanceXml(text, sourceLabel){
  try { return parseIssuanceXmlContent(text, sourceLabel || "The issuance queue"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseIssuanceXmlContent(text, where){
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!issuanceRootMatches(root)) {
    throw new Error(where + " is not the dashboard's issuance queue.");
  }
  var details = doc.getElementsByTagNameNS(CONFIG.ISSUANCE.NAMESPACE, "Details");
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

function issuanceRootMatches(root){
  return !!root && root.localName === "Report" &&
    (root.namespaceURI === CONFIG.ISSUANCE.NAMESPACE || root.getAttribute("Name") === CONFIG.ISSUANCE.NAMESPACE);
}

// A reported number, or null when the column is blank or not a number (not
// reported is never read as zero).
function issuanceNumber(v){
  v = clean(v);
  if (!v || !/^-?\d+(\.\d+)?$/.test(v)) return null;
  return Number(v);
}

function issuanceMoney(n){
  return "$" + Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// What the row proves, as reasons it is NOT ready (empty = ready on the
// evidence). Each: {kind: "applicant" | "verify", text}.
function issuanceReasons(e){
  var out = [];
  if (e.balance === null) out.push({kind: "verify", text: "Balance not reported"});
  else if (e.balance > 0) out.push({kind: "applicant", text: "Balance due " + issuanceMoney(e.balance)});
  else if (e.balance < 0) out.push({kind: "verify", text: "Credit balance " + issuanceMoney(e.balance) + "; check the fees"});
  if (e.feeNew === null) out.push({kind: "verify", text: "Fee invoicing not reported"});
  else if (e.feeNew > 0) out.push({kind: "verify", text: e.feeNew + (e.feeNew === 1 ? " fee" : " fees") +
    " assessed but not invoiced" + (e.feeNewAmount ? " (" + issuanceMoney(e.feeNewAmount) + ")" : "")});
  if (e.holds === null) out.push({kind: "verify", text: "Holds not reported"});
  else if (e.holds > 0) out.push({kind: "verify", text: e.holds + (e.holds === 1 ? " hold or lock" : " holds or locks") + " applied"});
  if (e.otherOpenCount === null) out.push({kind: "verify", text: "Other open tasks not reported"});
  else if (e.otherOpenCount > 0) out.push({kind: "verify", text: "Still open: " + (e.otherOpen || e.otherOpenCount + " other tasks")});
  return out;
}

function issuanceTaskFromRow(row){
  var e = {
    balance: issuanceNumber(row.Balance), totalFee: issuanceNumber(row.TotalFee), totalPaid: issuanceNumber(row.TotalPaid),
    feeItems: issuanceNumber(row.FeeItems), feeNew: issuanceNumber(row.FeeNew), feeNewAmount: issuanceNumber(row.FeeNewAmount),
    holds: issuanceNumber(row.Holds), otherOpenCount: issuanceNumber(row.OtherOpenCount), otherOpen: clean(row.OtherOpen)
  };
  var rawDate = clean(row.StatusDate);
  return {
    id: "iss:" + clean(row.ProcessId) + "/" + clean(row.StepId), key: "Permit Issuance",
    task: clean(row.Task), parent: "", label: clean(row.Task) || "Permit Issuance",
    status: clean(row.Status), date: parseDate(rawDate), rawDate: rawDate,
    active: true, activityKnown: true, complete: false, completionKnown: true,
    reviewer: reviewerName(clean(row.AssignedTo)), dept: clean(row.AssignedDept),
    assignedDate: parseDate(clean(row.AssignedDate)),
    actionBy: reviewerName(clean(row.ActionBy)), actionDept: "",
    evidence: e, reasons: issuanceReasons(e), comments: ""
  };
}

// Rows -> permits. A permit only in this queue is added (it is listed by the
// Issuance view alone). One Permit Issuance task per permit; a repeated row
// of the same task instance collapses.
function mergeIssuanceRows(permits, rows){
  var skipped = 0, seen = {};
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    if (!seen[rid]) { seen[rid] = true; p.iss_tasks = []; }
    p.has_iss = true;
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    takeFirst(p, "accela_id1", clean(row.AccelaID1));
    takeFirst(p, "accela_id2", clean(row.AccelaID2));
    takeFirst(p, "accela_id3", clean(row.AccelaID3));
    var t = issuanceTaskFromRow(row);
    if (p.iss_tasks.some(function(x){ return x.id === t.id; })) return;
    p.iss_tasks.push(t);
  });
  return { rows: rows.length, skipped: skipped };
}

// Out-of-date or downloaded evidence never supports an unconditional claim.
function issuanceDataCurrent(){
  var meta = (STATE.reports || {}).issuance;
  return !!meta && freshnessState(meta, new Date()) === "current";
}

var SUB_ISS_READY = "Ready to issue", SUB_ISS_VERIFY = "Needs verification", SUB_ISS_BALANCE = "Balance due";

// One task -> [category, sub], and the sentence the row shows about it.
function issuanceCategory(t){
  var reasons = (t.reasons || []).slice();
  if (!issuanceDataCurrent()) reasons.push({kind: "verify", text: "Issuance data is not current; refresh or check Accela"});
  t.comments = reasons.length
    ? reasons.map(function(r){ return r.text; }).join("; ") + "."
    : "Balance $0.00, every fee invoiced, no holds and no other open tasks. Confirm in Accela before issuing.";
  if (!reasons.length) return [CAT_READY, SUB_ISS_READY];
  if (reasons.every(function(r){ return r.kind === "applicant"; })) return [CAT_ON_APPL, SUB_ISS_BALANCE];
  return [CAT_NEEDS_REV, SUB_ISS_VERIFY];
}
