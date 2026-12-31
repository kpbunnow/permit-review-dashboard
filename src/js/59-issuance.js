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
// other open review task, no Plan or Zoning Review left unfinished (even one
// that is not active; two never started do not count, decided December 26,
// 2026), and current data. Anything missing, unknown or
// out of date makes it "Needs verification", with the reasons listed; a
// positive balance and nothing else is "Balance due" (the applicant's move).
// 7.75 (D-108): the record's own status counts too (issuanceRecordReasons).
// 7.66 (D-97, maintainer, December 28, 2026): "if a mechanical permit is linked
// to a building permit and the building permit has not yet been issued, ... the
// mechanical permit can't be at the ready to issue stage." Such a permit is
// "Waiting On Building Permit" and names the building permit.
// Accela stays the place to issue: the view never claims more than the
// reported evidence shows.

function parseIssuanceXml(text, sourceLabel){
  return parseSourceRows(text, sourceLabel || "The issuance queue", {
    namespace: CONFIG.ISSUANCE.NAMESPACE, what: "issuance queue",
    check: function(row, where){
      if (!row.RecordID || !row.Task) return "a row has no RecordID or Task.";
      if (!clean(row.RecordGroup) || !clean(row.RecordType) || !clean(row.Active) || !clean(row.Complete)) {
        throw new Error(where + " lacks verified record-type or workflow-stage fields. Load a current issuance XML export from this dashboard (schema 3 or later).");
      }
      return "";
    },
    // A no-review flag cannot broaden the accepted record population. Check
    // source metadata, never guess the type from its public-number prefix.
    inScope: function(row){
      var type = collapse(row.RecordType), task = taskNameKey(row.Task);
      return collapse(row.RecordGroup) === "permitting" && ["building", "zoning"].indexOf(type) >= 0 &&
        (task === "permitissuance" || (type === "zoning" && task === taskNameKey(CONFIG.SIGN_ISSUANCE_TASK))) &&
        taskOutstanding(taskFlagFields(row.Active, row.Complete));
    }
  });
}

function issuanceRootMatches(root){ return reportRootMatches(root, CONFIG.ISSUANCE.NAMESPACE); }

// A reported number, or null when the column is blank or not a number (not
// reported is never read as zero).
function issuanceNumber(v){
  v = clean(v);
  if (!v || !/^-?\d+(\.\d+)?$/.test(v)) return null;
  var n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function issuanceMoney(n){
  if (underOneCent(n)) return "under $0.01";
  return "$" + Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// BuildingNotIssued: the linked building permits not issued, each "number ~
// state ~ record status ~ Accela key" (ISSUANCE_BUILDING_STATE_SQL in
// report_scripts.py). Null when it cannot be read.
// Online intake's BuildingPermits lists the issued ones as well (state I).
function issuanceBuildings(text, withIssued){
  if (!clean(text)) return [];
  var out = clean(text).split("|").map(function(entry){
    var f = entry.split("~").map(clean);
    return f.length === 6 && f[0] && ["W", "C", "U"].concat(withIssued ? "I" : []).indexOf(f[1]) >= 0 ? {id: f[0], state: f[1], status: f[2], key: f.slice(3)} : null;
  });
  return out.indexOf(null) >= 0 ? null : out;
}

// Why the linked building permits keep a trade permit from being ready. A void,
// withdrawn or expired one says nothing while another one is issued or awaited.
function issuanceBuildingReasons(e){
  var all = issuanceBuildings(e.buildings), out = [];
  if (e.buildingCount === null) return [{kind: "verify", label: "Missing building permit data", text: "Linked building permits not reported"}];
  if (!all || !Number.isSafeInteger(e.buildingCount) || e.buildingCount < all.length)
    return [{kind: "verify", label: "Inconsistent building permit data", action: "Check building permit", text: "Linked building permits could not be read. Verify in Accela"}];
  function named(state){
    return all.filter(function(b){ return b.state === state; }).map(function(b){ return b.id + (b.status ? " (" + b.status + ")" : ""); });
  }
  function ids(state){ return all.filter(function(b){ return b.state === state; }).map(function(b){ return b.id; }).join(" and "); }
  var waits = named("W"), unknown = named("U"), closed = named("C");
  if (waits.length) out.push({kind: "building", label: "Building permit " + ids("W") + " not issued", action: "Issue the building permit first",
    text: "Building permit not issued: " + waits.join(", ")});
  if (unknown.length) out.push({kind: "verify", label: "Building permit " + ids("U") + " unclear", action: "Check building permit",
    text: "No issuance reported for building permit " + unknown.join(", ") + "; check it in Accela"});
  if (!out.length && closed.length && closed.length === e.buildingCount)
    out.push({kind: "verify", label: "Building permit " + ids("C") + " closed out", action: "Check building permit",
      text: "Its only building permit was never issued: " + closed.join(", ") + "; check the link in Accela"});
  return out;
}

// A sentence about this permit, escaped, its building permits' numbers as links.
function issuanceTextHtml(p, text){
  var known = {};
  (p.iss_tasks || []).forEach(function(t){
    (issuanceBuildings(t.evidence.buildings) || []).forEach(function(b){ known[b.id.toUpperCase()] = b; });
  });
  if (p.itk_item) p.itk_item.buildings.forEach(function(b){ known[b.id.toUpperCase()] = b; });
  return linkedTextHtml(text, p.record_id, known);
}

// What the record's own status says (7.75, D-108). The city's list of
// December 28, 2026: these are a permit on its way to issuance and say nothing
// against it. Records that are over (Closed, Withdrawn, Expired, Void) are not
// in the answer at all (ISSUANCE_OVER_SQL).
var ISSUANCE_WORKING_STATUSES = ["in process", "reviews in process", "pending payment", "open", "online submittal", "assigned for review"];

// "Additional Info Requested": the applicant was asked for something, so the
// permit is not ready; with a balance as well, both are the applicant's and it
// stays under Balance Due. Any other status (Issued, Rejected, one not seen
// before) contradicts an issuance still to come: somebody checks the record.
function issuanceRecordReasons(e){
  var status = clean(e.recordStatus), key = collapse(status);
  if (!status || ISSUANCE_WORKING_STATUSES.indexOf(key) >= 0) return [];
  var asked = /^additional info(rmation)? (requested|required)$/.test(key);
  return [{kind: asked && e.balance > 0 && !underOneCent(e.balance) ? "applicant" : "verify", label: asked ? "Additional info requested" : "Record status " + status,
    action: "Check record status: " + status, text: "Record status in Accela: " + status}];
}

// Whether any issuance row of the permit has a record status that contradicts
// an issuance still to come.
function issuanceStatusInDoubt(p){
  return !!p.has_iss && (p.iss_tasks || []).some(function(t){ return issuanceRecordReasons(t.evidence).length > 0; });
}

// The record status to say on a Balance Due or Needs Professional row as well: money is not all that
// is missing. "" on every other row, whose words or hover text say it.
function issuanceAskedText(p, sub){
  var t = (sub === SUB_ISS_BALANCE || sub === SUB_ISS_PROFESSIONAL) && p.has_iss && p.iss_tasks && p.iss_tasks[0];
  return t && issuanceRecordReasons(t.evidence).length ? t.evidence.recordStatus : "";
}

// 7.87 (D-125, maintainer, December 30, 2026): "the permit must have a licensed
// professional listed in order to be able to issue the permit". It is often
// entered late. Building permits only: sign permits (Sign/Letter) are not held.
var ISSUANCE_NO_PROFESSIONAL = "No licensed professional";
function issuanceProfessionalReasons(e){
  if (!e.needsProfessional) return [];
  if (e.professionals === null) return [{kind: "verify", label: "Missing professional data", text: "Licensed professionals not reported"}];
  if (!Number.isSafeInteger(e.professionals) || e.professionals < 0)
    return [{kind: "verify", label: "Inconsistent professional data", text: "Licensed professionals could not be read. Verify in Accela"}];
  return e.professionals ? [] : [{kind: "professional", label: ISSUANCE_NO_PROFESSIONAL, action: "Add the licensed professional",
    text: "No licensed professional on the record in Accela"}];
}

// What the row proves, as reasons it is NOT ready (empty = ready on the
// evidence). Each: {kind: "applicant" | "professional" | "building" | "verify", text}.
function issuanceReasons(e){
  var out = [];
  if ([e.feeNew, e.holds, e.otherOpenCount, e.feeItems].some(function(n){
    return n !== null && (!Number.isSafeInteger(n) || n < 0);
  }) || (e.feeNew === 0 && e.feeNewAmount) ||
    (e.feeItems !== null && e.feeNew > e.feeItems) || (e.otherOpenCount === 0 && e.otherOpen)) {
    out.push({kind: "verify", label: "Inconsistent data", text: "Inconsistent fee, hold or task data. Verify in Accela"});
  }
  if (e.balance === null) out.push({kind: "verify", label: "Missing balance", text: "Balance not reported"});
  // Not "Balance due": there is nothing to collect. Not ready either: that
  // needs a reported balance of exactly $0.
  else if (underOneCent(e.balance)) out.push({kind: "verify", label: "Balance under 1 cent", action: "Check fees", text: "Balance under $0.01; check the fees"});
  else if (e.balance > 0) out.push({kind: "applicant", label: "Collect balance", action: "Check payment", text: "Balance due " + issuanceMoney(e.balance)});
  else if (e.balance < 0) out.push({kind: "verify", label: "Credit balance", action: "Check credit balance", text: "Credit balance " + issuanceMoney(e.balance) + "; check the fees"});
  if (e.feeNew === null) out.push({kind: "verify", label: "Missing fee data", text: "Fee invoicing not reported"});
  else if (e.feeNew > 0) out.push({kind: "verify", label: "Uninvoiced fee", action: "Check uninvoiced fee", text: e.feeNew + (e.feeNew === 1 ? " fee" : " fees") +
    " assessed but not invoiced" + (e.feeNewAmount ? " (" + issuanceMoney(e.feeNewAmount) + ")" : "")});
  if (e.holds === null) out.push({kind: "verify", label: "Missing hold data", text: "Holds not reported"});
  else if (e.holds > 0) out.push({kind: "verify", label: "Hold or lock", action: "Check hold or lock", text: e.holds + (e.holds === 1 ? " hold or lock" : " holds or locks") + " applied"});
  if (e.otherOpenCount === null) out.push({kind: "verify", label: "Missing task data", text: "Other open tasks not reported"});
  else if (e.otherOpenCount > 0) out.push({kind: "verify", label: "Open prerequisite", action: "Check open tasks", text: "Still open: " + (e.otherOpen || e.otherOpenCount + " other tasks")});
  return out.concat(issuanceProfessionalReasons(e), issuanceRecordReasons(e), issuanceBuildingReasons(e));
}

// The issuance clock's start: the active workflow report's Intake date, else
// the issuance answer's own, else the filing date, shown as Filed. Never
// p.intake_date, which another report can fill with a date of its own (Online
// intake: the filing date), so the age changed when that report arrived.
function issuanceStart(p){
  return p.main_intake || p.iss_intake || p.iss_filed || null;
}

// Shared by the list clock and the starting date in Full Details.
function issuanceStartLabel(p, track, fallback){
  return (track === "iss" || p.intake_from === "issuance") && issuanceUsesFiled(p) ? "filed" : fallback;
}

function issuanceUsesFiled(p){
  return !p.main_intake && !p.iss_intake && !!p.iss_filed;
}

function issuanceTaskFromRow(row){
  var e = {
    balance: issuanceNumber(row.Balance), totalFee: issuanceNumber(row.TotalFee), totalPaid: issuanceNumber(row.TotalPaid),
    feeItems: issuanceNumber(row.FeeItems), feeNew: issuanceNumber(row.FeeNew), feeNewAmount: issuanceNumber(row.FeeNewAmount),
    holds: issuanceNumber(row.Holds), otherOpenCount: issuanceNumber(row.OtherOpenCount), otherOpen: clean(row.OtherOpen),
    buildingCount: issuanceNumber(row.BuildingCount), buildings: clean(row.BuildingNotIssued),
    professionals: issuanceNumber(row.ProfCount), needsProfessional: !isSignPermit(row.RecordID),
    recordStatus: clean(row.RecordStatus)
  };
  var rawDate = clean(row.StatusDate), flags = taskFlagFields(row.Active, row.Complete);
  return {
    id: "iss:" + clean(row.ProcessId) + "/" + clean(row.StepId), key: "Permit Issuance",
    task: clean(row.Task), parent: "", label: clean(row.Task) || "Permit Issuance",
    status: clean(row.Status), date: parseDate(rawDate), rawDate: rawDate,
    active: flags.active, activityKnown: flags.activityKnown,
    complete: flags.complete, completionKnown: flags.completionKnown,
    reviewer: reviewerName(row.AssignedTo), dept: clean(row.AssignedDept),
    assignedDate: parseDate(clean(row.AssignedDate)),
    actionBy: reviewerName(row.ActionBy), actionDept: "",
    evidence: e, reasons: issuanceReasons(e), comments: ""
  };
}

// Rows -> permits. A permit only in this queue is added (it is listed only by
// the Online Permits tab's Ready To Issue and No-review queues). One Permit Issuance task per permit; a repeated row
// of the same task instance collapses.
function mergeIssuanceRows(permits, rows){
  var skipped = rows.scopeSkipped || 0, seen = new Map();
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permitFor(permits, rid);
    var reason = clean(row.NoReviewReason).toLowerCase();
    // Legacy schema 1's Y only meant explicit Not Required. Schema 2 adds
    // no_tasks with its own reason; unknown reasons never imply exemption.
    // Every row must agree, including duplicate task joins. A contradictory
    // or missing flag cannot turn into a no-review claim by row arrival order.
    var basis = clean(row.NoReview).toUpperCase() === "Y" &&
      (!reason || reason === "not_required" || reason === "no_tasks") ? (reason || "not_required") : "";
    if (!seen.has(p)) { seen.set(p, row); p.iss_tasks = []; p.iss_conflict = false; p.iss_no_review = !!basis; p.iss_no_review_basis = basis; }
    else if (!basis || basis !== p.iss_no_review_basis) { p.iss_no_review = false; p.iss_no_review_basis = ""; }
    p.has_iss = true;
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    offerRecordIdentity(p, [row.AccelaID1, row.AccelaID2, row.AccelaID3], "issuance");
    var t = issuanceTaskFromRow(row);
    // Fees, balance, holds and prerequisites are permit-wide. Check agreement
    // before discarding a repeated join, including across different steps.
    var first = p.iss_tasks[0];
    if (first && Object.keys(t.evidence).some(function(k){
      return first.evidence[k] !== t.evidence[k];
    })) p.iss_conflict = true;
    if (p.iss_tasks.some(function(x){ return x.id === t.id; })) return;
    p.iss_tasks.push(t);
  });
  _issuanceRows = seen;
  if (!_mergingSource) finishIssuance();     // merged alone: no other report follows
  return { rows: rows.length, skipped: skipped };
}

// What issuance alone knows of a permit: its dates, and the applicant and the
// primary professional (7.53). Decided once every report is merged
// (combineReports), so it never depends on which one came first:
//   - reports that disagree on the record's Accela key: nothing of this row,
//     which may be another record's;
//   - people only for a permit the active workflow report does not list, which
//     has them itself, and not once newer contacts of its Issued permits or
//     Certificate of Occupancy list cover it (D-71).
var _issuanceRows = null;                    // permit -> its first row, of the merge now running
function finishIssuance(){
  var applicants = new Map();
  (_issuanceRows || new Map()).forEach(function(row, p){
    if (identityConflict(p)) return;
    p.iss_intake = parseDate(row.IntakeDate);
    p.iss_filed = parseDate(row.FiledDate);
    if (p.sources && p.sources.main) return;
    if (onlineRowNamesSomebody(row) && !onlineContactsReplaced("issuance", row.RecordID)) {
      ownContactLists(p);
      addOnlineContacts(p, row);
      if (onlineApplicantNamed(row) && (p.has_isd || p.has_cof)) applicants.set(recordNumberKey(p.record_id), [p, row]);
      if (!p.has_plan && !p.has_zon && !p.has_hist && !p.has_lu) p.contact_labels = CONFIG.INTAKE.LABELS;
    }
    // People of its Issued or Certificate list, alone or beside these, stand
    // under that list's heading.
    if ((p.has_isd || p.has_cof) && !p.has_plan && !p.has_zon && !p.has_hist && !p.has_lu) p.contact_labels = CONFIG.ISSUED.CONTACTS.LABELS;
  });
  markUnmatchedApplicants(applicants);
  (_issuanceRows || new Map()).forEach(function(row, p){ if (isSignPermit(p.record_id)) listSignAtIssuance(p, row); });
  _issuanceRows = null;
}

// 7.73 (D-106, maintainer, December 28, 2026): "once the zoning review has been
// completed and the permit advances to the issuance workflow task, I want you to
// incorporate it ... Currently, that gets dropped." The active workflow report
// drops a sign permit then, and its task is called Issuance, not Permit
// Issuance. This live answer lists it, with its Zoning Review as Accela reports
// it (nothing is made up: a review it does not report has no status), which
// also settles a report of the same day that still shows the review as open.
// While that review is open beside Issuance, the permit stays with its
// reviewer, under the review's own card.
// Nothing of the row is taken while sources disagree on the record's key: the
// answer may then be another permit's, so a review that is open stays open.
function listSignAtIssuance(p, row){
  p.has_zon = true;
  function reviewing(){ return ["open", "not started"].indexOf(reviewStanding(p, "zon")) >= 0; }
  if (identityConflict(p)) { if (!p.sources.main || !reviewing()) p.ready = true; return; }
  var status = clean(row.ZoningStatus), raw = clean(row.ZoningStatusDate), date = parseDate(raw);
  var sameDay = !!(date && p.zon_status_date) && +dayStart(date) === +dayStart(p.zon_status_date);
  if (status) adoptTrack(p, "zon", status, clean(row.ZoningActionBy), date, clean(row.ZoningComments), raw, sameDay);
  // Named active by the answer itself: open even before it has a status.
  var named = clean(row.OtherOpen).split(",").some(function(n){ return taskNameKey(n) === "zoningreview"; });
  if (named && reviewing()) return;
  var open = liveTasksFor(p, "zon").some(taskOutstanding) || (p.zon_status_date && (!date || p.zon_status_date > date) && !!status);
  if (open && reviewStanding(p, "zon") === "open") return;
  p.ready = true;
  p.task = clean(row.Task);
  if (!p.intake_date && issuanceStart(p)) { p.intake_date = issuanceStart(p); p.intake_raw = fmtDate(p.intake_date); p.intake_from = "issuance"; }
}

// Do the Online Permits queues list this permit under No review needed now?
// Its review views let it go only then (reviewSetAside, 35-review-tasks.js).
// An issuance copy that is old or could not be refreshed still lists it, as
// "Needs verification"; with no copy, or while the main report cannot vouch
// for the queues (onlineUnavailable), it stays in its review views.
function onlineListsNoReview(p){
  return !STATE.onlineBlocked && !!(p.has_iss && p.iss_no_review && p.iss_tasks && p.iss_tasks.length) &&
    recordHasPrefix(p.record_id, CONFIG.ONLINE_PERMIT_PREFIXES);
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
  var state = freshnessState(meta, now);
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
  if (!_lastGoodData || (STATE.evidenceKey === issuanceEvidenceKey() &&
      STATE.certificateCurrent === certificateDataCurrent(STATE.reports, new Date()) &&
      STATE.onlineBlocked === onlineScopeBlocked(STATE.reports, new Date()))) return false;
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
  var decision = issuanceDecision(t, p, issuanceDataCurrent(ctx));
  if (decision.sub === SUB_ISS_READY) return {sub: decision.sub, text: "Ready To Issue."};
  return {sub: decision.sub, text: "At Permit Issuance; " + decision.sub.toLowerCase() + ": " + decision.comments,
    action: decision.nextAction, blockers: decision.blockers};
}

function currentIssuanceBalance(p){
  var t = p.has_iss && p.iss_tasks && p.iss_tasks[0];
  return t && !p.iss_conflict && !identityConflict(p) && issuanceDataCurrent() ? t.evidence.balance : null;
}

// The amount owed as a row shows it beside "Balance due": the current issuance
// answer's own balance, which the status was decided on, else the report's.
// Never both: a paid permit read "Ready to issue" beside an old amount. Where
// the sources disagree on the record's Accela key, the answer's amount may be
// another permit's, so the report's stays.
function issuanceAmount(p){
  var value = currentIssuanceBalance(p);
  return value === null || value === undefined ? p.balance_due : String(value);
}

// Shared row and export values. Review tracks retain their own clock and
// can carry an open review alongside the issuance decision.
function issuancePresentation(p, task, at, amount){
  var sub = at ? at.sub : task.sub;
  var verify = sub === SUB_ISS_VERIFY, professional = sub === SUB_ISS_PROFESSIONAL;
  return {
    status: at ? at.text : taskStatusText("iss", task.status, sub, task.recordStatus),
    amount: at || verify || professional || sub === SUB_ISS_BALANCE ? amount : "",
    blockers: verify || sub === SUB_ISS_BUILDING ? (at || task).blockers || "" : "",
    asked: issuanceAskedText(p, sub),
    review: at && task ? issuanceOpenReview(task, task.track) : "",
    verify: verify
  };
}

// A review the reports still have open on a permit at Permit Issuance, in the
// row's words ("Review: Revisions Needed"); "" once it is finished, blank or
// Not Required. The issuance status replaces only a finished review's.
function issuanceOpenReview(task, track){
  var cat = task && clean(task.status) ? taskCategory(task.status, track)[0] : null;
  return cat === null || cat === CAT_REV_DONE ? "" : "Review: " + taskStatusText(track, task.status, "", task.recordStatus);
}

// How a permit at Permit Issuance reads in the status column of a review view
// (7.58, staff request): the words Online Permits uses, not the finished
// review's "Approved" beside a stage tag. {text, cat, sub, why}: `why` is what
// to check, where something is in the way. Without issuance evidence the row
// says only what is known: an amount due, or the stage. Null elsewhere.
function issuanceRowStatus(p){
  var v = p.ready ? issuanceVerdict(p) : null;
  if (!v) return null;
  var sub = v.sub, text = v.sub;
  if (sub === SUB_ISS_UNVERIFIED) {
    if (formatBalance(p.balance_due)) text = sub = SUB_ISS_BALANCE; else text = "At Permit Issuance";
  }
  return {text: text, sub: sub, verdictSub: v.sub, title: v.text,
    cat: sub === SUB_ISS_READY ? CAT_READY : sub === SUB_ISS_BALANCE ? CAT_ON_APPL : sub === SUB_ISS_BUILDING ? CAT_IN_LINE :
      sub === SUB_ISS_PROFESSIONAL ? CAT_NO_PROF : CAT_NEEDS_REV,
    why: sub === SUB_ISS_VERIFY ? v.action || "" : sub === SUB_ISS_BUILDING ? v.blockers : issuanceAskedText(p, sub), blockers: sub === SUB_ISS_VERIFY || sub === SUB_ISS_BUILDING ? v.blockers || "" : ""};
}

var SUB_ISS_READY = "Ready To Issue", SUB_ISS_VERIFY = "Needs Verification", SUB_ISS_BALANCE = "Balance Due",
    SUB_ISS_UNVERIFIED = "Readiness Not Verified", SUB_ISS_BUILDING = "Waiting On Building Permit",
    SUB_ISS_PROFESSIONAL = "Needs Professional";

// Evaluate without mutating a cached task. The caller supplies freshness.
function issuanceDecision(t, p, current){
  var reasons = (t.reasons || []).slice();
  if (p && p.iss_conflict) reasons = [{kind: "verify", label: "Conflicting evidence", action: "Compare issuance rows", text: "Issuance rows disagree. Check fees, holds and open tasks in Accela"}];
  if (identityConflict(p)) reasons.push({kind: "verify", label: "Record identity", action: "Check record identity", text: "Sources disagree on this record's Accela key; check the record identity in Accela"});
  if (!current) reasons.push({kind: "verify", label: "Refresh required", action: "Refresh Data, or check Accela", text: "Issuance data is not current; refresh or check Accela"});
  var cat = CAT_NEEDS_REV, sub = SUB_ISS_VERIFY;
  if (!reasons.length) { cat = CAT_READY; sub = SUB_ISS_READY; }
  else if (reasons.every(function(r){ return r.kind === "applicant"; })) { cat = CAT_ON_APPL; sub = SUB_ISS_BALANCE; }
  else if (!reasons.some(function(r){ return r.kind === "verify"; })) {
    // The building permit first: nothing can be issued before it (D-97).
    if (reasons.some(function(r){ return r.kind === "building"; })) { cat = CAT_IN_LINE; sub = SUB_ISS_BUILDING; }
    else { cat = CAT_NO_PROF; sub = SUB_ISS_PROFESSIONAL; }
  }
  // What comes first where one thing must: data that can be judged, then the
  // building permit, then the professional. The rest stay in the comments.
  var first = !current || identityConflict(p) ? reasons[reasons.length - 1] : p && p.iss_conflict ? reasons[0] :
    sub === SUB_ISS_VERIFY ? null : reasons.filter(function(r){ return r.kind === (sub === SUB_ISS_BUILDING ? "building" : "professional"); })[0];
  return {
    cat: cat, sub: sub,
    nextAction: reasons.length === 1 ? reasons[0].action : !reasons.length ? "" : first && first.action || "Check all blockers",
    blockers: reasons.map(function(r){ return r.label; }).join(", "),
    comments: reasons.length ? reasons.map(function(r){ return r.text; }).join("; ") + "." : ""
  };
}

// List-track adapter. The other consumers can read the decision directly.
function issuanceCategory(t, ctx, p){
  var d = issuanceDecision(t, p, issuanceDataCurrent(ctx));
  t.nextAction = d.nextAction;
  t.blockers = d.blockers;
  t.comments = d.comments;
  return [d.cat, d.sub];
}
