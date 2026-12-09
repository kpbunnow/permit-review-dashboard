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
    if (!clean(row.RecordGroup) || !clean(row.RecordType) || !clean(row.Active) || !clean(row.Complete)) {
      throw new Error(where + " lacks verified record-type or workflow-stage fields. Load a current issuance XML export from this dashboard (schema 3 or later).");
    }
    // A no-review flag cannot broaden the accepted record population. Check
    // source metadata, never guess the type from its public-number prefix.
    if (collapse(row.RecordGroup) !== "permitting" || ["building", "zoning"].indexOf(collapse(row.RecordType)) < 0 ||
        taskNameKey(row.Task) !== "permitissuance" || clean(row.Active).toUpperCase() !== "Y" || clean(row.Complete).toUpperCase() !== "N") {
      rows.scopeSkipped = (rows.scopeSkipped || 0) + 1;
      continue;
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
    active: clean(row.Active).toUpperCase() === "Y", activityKnown: /^(Y|N)$/i.test(clean(row.Active)),
    complete: clean(row.Complete).toUpperCase() === "Y", completionKnown: /^(Y|N)$/i.test(clean(row.Complete)),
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
  var skipped = rows.scopeSkipped || 0, seen = new Set();
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    var reason = clean(row.NoReviewReason).toLowerCase();
    // Legacy schema 1's Y only meant explicit Not Required. Schema 2 adds
    // no_tasks with its own reason; unknown reasons never imply exemption.
    var basis = clean(row.NoReview).toUpperCase() === "Y" &&
      (!reason || reason === "not_required" || reason === "no_tasks") ? (reason || "not_required") : "";
    if (!seen.has(p)) { seen.add(p); p.iss_tasks = []; p.iss_no_review = !!basis; p.iss_no_review_basis = basis; }
    else if (!basis || basis !== p.iss_no_review_basis) { p.iss_no_review = false; p.iss_no_review_basis = ""; }
    p.has_iss = true;
    // Every row must agree, including duplicate task joins. A contradictory
    // or missing flag cannot turn into a no-review claim by row arrival order.
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    offerRecordIdentity(p, [row.AccelaID1, row.AccelaID2, row.AccelaID3], "issuance");
    var t = issuanceTaskFromRow(row);
    if (p.iss_tasks.some(function(x){ return x.id === t.id; })) return;
    p.iss_tasks.push(t);
  });
  return { rows: rows.length, skipped: skipped };
}

// Out-of-date or downloaded evidence never supports an unconditional claim.
// Roadmap R1 (5.79): the evidence must be all of: loaded from the server
// (not a file), its last refresh succeeded, younger than the age limit
// (CONFIG.REPORT_OLD_AFTER_MINUTES), and from a source class on
// CONFIG.ISSUANCE.READY_FRESHNESS (live). A refresh in progress keeps the
// copy on screen current until it lands or fails; a recent fetch from a
// source whose freshness is unknown does not qualify.
function issuanceEvidence(meta, now, reports){
  if (!meta || !(meta.at instanceof Date) || isNaN(meta.at.getTime()) || meta.at > now) return {current: false, state: "unverified"};
  var state = meta ? freshnessState(meta, now) : "loading";
  if (state === "refreshing" && meta.ok && meta.at) state = freshnessState(Object.assign({}, meta, {loading: false}), now);
  if (state !== "current") return {current: false, state: state};
  if ((CONFIG.ISSUANCE.READY_FRESHNESS || []).indexOf(meta.freshness) < 0) return {current: false, state: "unverified"};
  var coverage = sourceCoverage("issuance", meta, now, reports || STATE.reports || {});
  if (!coverage.current) return {current: false, state: coverage.state};
  return {current: true, state: state};
}

// Foundation F4: what an evaluation reads besides the record - the time and
// the source metadata - is an explicit input, so a verdict can be computed for
// any as-of moment and source state without touching the page. Screen code
// passes nothing and gets the page's current state (sourceContext()); a bare
// Date (older callers, #91) is that moment with the page's sources.
function sourceContext(now, reports){
  return {now: now || new Date(), reports: reports || STATE.reports || {}};
}
function asSourceContext(x){
  if (x && x.reports && x.now) return x;
  return sourceContext(x instanceof Date ? x : null);
}

function issuanceDataCurrent(ctx){
  ctx = asSourceContext(ctx);
  return issuanceEvidence(ctx.reports.issuance, ctx.now, ctx.reports).current;
}

// The no-review fact is reported by the issuance source, not a guarantee of
// live access. Downloaded and retained copies must say where it came from.
function issuanceReviewExplanation(p){
  var meta = (STATE.reports || {}).issuance;
  var origin = meta && meta.source === "file" ? "Loaded issuance XML copy; verify current workflow in Accela."
    : issuanceDataCurrent() ? "Current live issuance query."
    : "Issuance evidence is not current; refresh or verify current workflow in Accela.";
  var basis = p && p.iss_no_review_basis === "no_tasks"
    ? "No Plan Review or Zoning Review tasks are reported in this workflow. Active Permit Issuance is reported."
    : "No plan review needed: every Plan Review and Zoning Review task on this permit is Not Required.";
  return basis + " " + origin + " Confirm in Accela before issuing.";
}

// What a readiness claim on screen depends on besides the rows: whether the
// issuance evidence qualifies, and which load it came from. When this changes
// (a clock advance past the age limit, a refresh that failed or succeeded, a
// file), every row, card, filter and detail is drawn again (D0-init.js), so
// no cached "Ready to issue" outlives its evidence.
function issuanceEvidenceKey(){
  var meta = (STATE.reports || {}).issuance;
  // Only whether the evidence qualifies, and which load qualified it: a
  // change between two unqualified states (unavailable -> loading) cannot
  // change any verdict, so it must not cost a full redraw.
  if (!issuanceEvidence(meta, new Date(), STATE.reports || {}).current) return "none";
  return "live|" + meta.at.getTime() + "|" + meta.freshness;
}

// Draw everything again when the issuance evidence changed since the last
// render (roadmap R1): normalized tasks, cards and rows are cached per render,
// so a claim must be recomputed, not just its badge. Returns whether it did.
function rerenderIfEvidenceChanged(){
  if (!_lastGoodData || STATE.evidenceKey === issuanceEvidenceKey()) return false;
  // Called from a report load and the clock timer: a drawing failure here
  // must not stop that load from finishing (its own render reports it).
  try { renderAll(_lastGoodData); updateDataHealth(_lastGoodData); }
  catch (e) { console.error(e); return false; }
  return true;
}

// What the other views say about a permit at Permit Issuance (roadmap R1).
// p.ready only means the issuance STAGE is present (the active workflow
// names Permit Issuance); readiness is the Issuance view's evidence rule.
// Every view and Full details use this, so none says "Ready to issue" while
// the evidence says otherwise. Returns null when the stage is not present.
function issuanceVerdict(p, ctx){
  ctx = asSourceContext(ctx);
  // The issuance source can list a permit absent from the main report.
  // Its task is stage evidence too; p.ready is only the main report's flag.
  var t = p && p.has_iss && p.iss_tasks && p.iss_tasks[0];
  if (!p || (!p.ready && !t)) return null;
  if (!t) return {sub: SUB_ISS_UNVERIFIED, text: "At Permit Issuance; readiness not verified (no current issuance evidence)."};
  var copy = Object.assign({}, t);
  var c = issuanceCategory(copy, ctx, p);
  if (c[1] === SUB_ISS_READY) return {sub: SUB_ISS_READY, text: "Ready to issue: " + copy.comments};
  return {sub: c[1], text: "At Permit Issuance; " + c[1].toLowerCase() + ": " + copy.comments};
}

var SUB_ISS_READY = "Ready to issue", SUB_ISS_VERIFY = "Needs verification", SUB_ISS_BALANCE = "Balance due",
    SUB_ISS_UNVERIFIED = "Readiness not verified";

// One task -> [category, sub], and the sentence the row shows about it.
function issuanceCategory(t, ctx, p){
  var reasons = (t.reasons || []).slice();
  if (identityConflict(p)) reasons.push({kind: "verify", text: "Sources disagree on this record's Accela key; check the record identity in Accela"});
  if (!issuanceDataCurrent(ctx)) reasons.push({kind: "verify", text: "Issuance data is not current; refresh or check Accela"});
  t.comments = reasons.length
    ? reasons.map(function(r){ return r.text; }).join("; ") + "."
    : "Balance $0.00, every fee invoiced, no holds and no other open tasks. Confirm in Accela before issuing.";
  if (!reasons.length) return [CAT_READY, SUB_ISS_READY];
  if (reasons.every(function(r){ return r.kind === "applicant"; })) return [CAT_ON_APPL, SUB_ISS_BALANCE];
  return [CAT_NEEDS_REV, SUB_ISS_VERIFY];
}
