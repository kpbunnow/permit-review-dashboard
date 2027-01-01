// ============================================================================
// PERMIT INTELLIGENCE ENGINE: THE RULES OF THE OTHER LISTS (PI3)
// ============================================================================
// Building Code, Zoning, Sign/Letter, Historic, Site Plan, Issued Permits and
// Certificate Of Occupancy. As in 83-intelligence.js, each rule words an answer
// its list already gives (stageOwner, blockingReviews, landReadinessFor,
// rowReason, certificateVerdict); none adds a business rule or an age limit.
//
// A permit at Permit Issuance in Building Code or Sign/Letter is judged by the
// PI-ISS rules, as in Online Permits (issuanceTaskFor, recordFindings).

function reviewFact(track, label, source, read){
  PERMIT_FACTS[track + "Reviews"] = {label: label, source: source, read: function(p){
    return tasksFor(p, track).length || null;
  }, text: function(v, p){ return read(p); }};
}
function reviewStatesText(p, track){
  return tasksFor(p, track).map(function(t){
    return t.label + ": " + taskStatusText(track, t.status, t.sub, t.recordStatus) + (t.rev ? ", " + t.rev : "");
  }).join("; ");
}
reviewFact("plan", "Building Code Review", "main", function(p){ return reviewStatesText(p, "plan"); });
reviewFact("zon", "Zoning Review", "main", function(p){ return reviewStatesText(p, "zon"); });
reviewFact("hist", "Historic reviews", "historic", function(p){ return reviewStatesText(p, "hist"); });
reviewFact("lu", "Site Plan tasks", "landuse", function(p){ return tasksFor(p, "lu").length + " open or completed tasks listed"; });
PERMIT_FACTS.agencies = {label: "LM agency reviews", source: "landuse",
  read: function(p){ return p.has_lu && landReadinessFor(p).total || null; },
  text: function(v, p){ var r = landReadinessFor(p); return r.completed + " of " + r.total + " LM agency reviews explicitly complete"; }};
PERMIT_FACTS.approvedHere = {label: "Building plan approved here", source: "siteApprovals",
  read: function(p){ return siteApprovedPermits(p).length || null; },
  text: function(v, p){ return "Approved building plan at this location: " + siteApprovedPermits(p).map(function(a){ return a.id; }).join(", "); }};
PERMIT_FACTS.issuedOn = {label: "Issued", source: "issued", read: function(p){ return p.isd_item ? p.isd_item.date : null; },
  text: function(v){ return "Issued " + fmtDate(v); }};
PERMIT_FACTS.inspections = {label: "Inspections", source: "issuedInspections",
  read: function(p){ return p.isd_item && issuedInspectionFacts(p.isd_item, STATE.today).known ? true : null; },
  text: function(v, p){
    var f = issuedInspectionFacts(p.isd_item, STATE.today), last = issuedLastParts(f);
    return (last ? "Last inspection " + [last.result, last.type, last.date].filter(Boolean).join(", ") : "No completed inspections") + "; " + issuedNextText(f);
  }};
PERMIT_FACTS.certificate = {label: "Certificate checks", source: "certificates", read: function(p){ return p.cof_item ? p.cof_item.verdict.group : null; },
  text: function(v, p){ return p.cof_item.openItems.length ? "Still open: " + p.cof_item.openItems.join("; ") : "Nothing the dashboard checks is open"; }};
PERMIT_FACTS.certificateManual = {label: "Check by hand", source: "certificates", read: function(p){ return p.cof_item ? true : null; },
  text: function(v, p){ return p.cof_item.manualChecks.length ? "Check by hand: " + p.cof_item.manualChecks.join("; ") : "Nothing flagged to check by hand"; }};

// --- The review lists -------------------------------------------------------
function reviewOwner(x){ return stageOwner(x.t.cat, x.t.sub, x.t.track); }
function reviewStatus(x){ return x.t.label + ": " + taskStatusText(x.t.track, x.t.status, x.t.sub, x.t.recordStatus); }
function atIssuance(x){ return x.t.cat === CAT_READY; }
[
  {code: "BLD", track: "plan", list: "Building Code", what: "Building Code Review", sources: ["main"], fact: "planReviews", pair: true, limits: true},
  {code: "ZON", track: "zon", list: "Zoning", what: "Zoning Review", sources: ["main"], fact: "zonReviews", pair: true, limits: true},
  {code: "HIS", track: "hist", list: "Historic", what: "Historic review", sources: ["historic"], fact: "histReviews", limits: true},
  {code: "SPR", track: "lu", list: "Site Plan", what: "Site Plan task", sources: ["landuse"], fact: "luReviews"}
].forEach(function(area){
  function rule(name, def){
    registerIntelRule(Object.assign({id: "PI-" + area.code + "-" + name, exception: "", track: area.track, sources: area.sources,
      facts: [area.fact], leads: yes}, def));
  }
  registerIntelRule(intelIdentityGate("PI-" + area.code + "-IDENTITY", area.track, area.list, area.sources, [area.fact]));
  registerIntelRule(intelSourceGate("PI-" + area.code + (area.track === "lu" ? "-OLD" : "-SOURCE"), area.track, area.list, area.sources, [area.fact]));
  // LM Agency Verification waits for its agencies; its own rules follow below.
  function own(x){ return !x.none && !(area.track === "lu" && x.t.id === landReadinessFor(x.p).parentId); }
  rule("REVIEW", {name: area.what + " to do", kind: "staff", priority: 2,
    when: "An open " + area.what + " that waits for the City, assigned or with no reported assignment",
    applies: function(x){ return own(x) && reviewOwner(x) === "ours" && x.owner.state !== "unassigned"; },
    action: function(x){ return x.t.sub === SUB_REV_RECEIVED ? "Review the revision" : x.t.cat === CAT_IN_LINE ? "Start the review" : "Continue the review"; },
    why: reviewStatus});
  rule("UNASSIGNED", {name: area.what + " without a reviewer", exception: "EX03", kind: "staff", priority: 2,
    when: "An open " + area.what + " that waits for the City and is reported as assigned to nobody",
    applies: function(x){ return own(x) && reviewOwner(x) === "ours" && x.owner.state === "unassigned"; },
    action: function(){ return "Assign a reviewer"; },
    why: function(x){ return reviewStatus(x) + ", nobody assigned"; }});
  if (area.limits) rule("LIMIT", {name: area.what + " near or past its limit", exception: "EX04", kind: "deadline", priority: 1,
    when: "A " + area.what + " as old as, or older than, its existing Due Soon or Overdue limit",
    applies: function(x){ return intelUrgent(x.t); }, leads: function(){ return false; },
    priorityOf: function(x){ return intelUrgency(x.t) === "alert" ? 1 : 2; },
    action: function(){ return "Check the age limit"; },
    why: function(x){ return x.t.label + ": " + intelLimitText(x.t); }});
  rule("APPLICANT", {name: area.what + " waits for the applicant", kind: "applicant", priority: 3,
    when: "A " + area.what + " with revisions or information asked of the applicant",
    applies: function(x){ return !x.none && reviewOwner(x) === "applicant" && !(area.limits && applicantLate(x.t)); },
    action: function(){ return "Wait for the applicant"; },
    why: reviewStatus});
  // 7.93 (D-134): past the Overdue limit it is staff work again.
  if (area.limits) rule("FOLLOWUP", {name: area.what + ": the applicant is overdue", exception: "EX04", kind: "staff", priority: 1, comparedAs: "PI-" + area.code + "-APPLICANT",
    when: "A " + area.what + " with revisions or information asked of the applicant, past the existing Overdue limit",
    applies: function(x){ return !x.none && applicantLate(x.t); },
    action: function(){ return FOLLOW_UP_ACTION; },
    why: reviewStatus});
  if (area.pair) {
    rule("OTHER", {name: area.what + " done, another review open", kind: "review", priority: 3,
      when: "The " + area.what + " is approved and another reported review is not",
      applies: function(x){ return reviewOwner(x) === "done" && blockingReviews(x.p, area.track).length > 0; },
      action: function(){ return "Wait for the " + REVIEW_TRACKS[area.track].otherName + " review"; },
      why: function(x){ return reviewStatus(x) + ". " + REVIEW_TRACKS[area.track].otherName + ": " + blockingReviews(x.p, area.track).join("; "); }});
    rule("NEXT", {name: "Reviews done, not at Permit Issuance", exception: "EX01", kind: "verify", priority: 2,
      when: "Every reported Building Code and Zoning review is approved, and no loaded report has the permit at Permit Issuance",
      sources: ["main", "tasks", "issuance"],
      applies: function(x){ return x.ctx.issuance && reviewOwner(x) === "done" && !atIssuance(x) && !blockingReviews(x.p, area.track).length && !(x.p.iss_tasks || []).length; },
      action: function(){ return "Check the next workflow step"; },
      why: function(x){ return reviewStatus(x) + ". The permit is not at Permit Issuance"; }});
    rule("WAIT", {name: "Reviews done, next step not known", kind: "source", priority: 3,
      when: "Every reported Building Code and Zoning review is approved, and the issuance data is missing or not current",
      sources: ["main", "issuance"],
      applies: function(x){ return !x.ctx.issuance && reviewOwner(x) === "done" && !atIssuance(x) && !blockingReviews(x.p, area.track).length; },
      action: function(){ return "Refresh Data, or check Accela"; },
      why: function(x){ return reviewStatus(x) + ". The issuance data is not current"; }});
    rule("ISSUANCE", {name: "At Permit Issuance, not checked", exception: "", kind: "verify", priority: 3,
      when: "The active workflow report has the permit at Permit Issuance and the issuance data does not list it",
      sources: ["main", "issuance"],
      applies: function(x){ return atIssuance(x) && !(x.p.iss_tasks || []).length; },
      action: function(){ return "Check issuance in Accela"; },
      why: function(){ return "At Permit Issuance; no issuance information for this permit"; }});
  }
  rule("STATUS", {name: area.what + " with an unknown status", exception: "EX10", kind: "verify", priority: 3,
    when: "A " + area.what + " with a status the dashboard does not know",
    applies: function(x){ return !x.none && reviewOwner(x) === "other"; },
    action: function(){ return "Check the status in Accela"; },
    why: reviewStatus});
});

// --- Site Plan: LM Agency Verification --------------------------------------
// The answer is landReadinessFor's. Where every open agency waits for the
// applicant (D-138), PI-SPR-APPLICANT says so.
function landFor(x){ return landReadinessFor(x.p); }
function landLive(x){ return x.ctx.landLive === undefined ? (x.ctx.landLive = landSourceCurrent(x.ctx.reports.landuse, x.ctx.now)) : x.ctx.landLive; }
function lmParent(x){ return !x.none && x.t.id === landFor(x).parentId; }
[
  {id: "PI-SPR-ADVANCE", exception: "EX05", name: "LM Agency Verification ready to advance", kind: "ready", priority: 1,
    when: "The LM Agency Verification task is active and every agency review activated under it is explicitly complete, in live data", version: 2,
    applies: function(x){ return lmParent(x) && landFor(x).ready === true && landLive(x); }, leads: yes,
    action: function(){ return "Verify and advance LM Agency Verification"; },
    why: function(x){ return "All " + landFor(x).total + " agency reviews are complete"; },
    facts: ["agencies"]},
  {id: "PI-SPR-SOURCE", exception: "", name: "LM complete in a copy that is not live", kind: "source", priority: 3,
    when: "Every agency review is complete in a Site Plan copy that is not live",
    applies: function(x){ return lmParent(x) && landFor(x).ready === true && !landLive(x); }, leads: yes,
    action: function(){ return "Refresh Data, or check Accela"; },
    why: function(){ return "The Site Plan data is not live"; },
    facts: ["agencies"]},
  {id: "PI-SPR-CHECK", exception: "EX10", name: "LM workflow to check", kind: "verify", priority: 2,
    when: "The LM workflow of the record is incomplete or contradicts itself (Check LM Workflow)",
    applies: function(x){ return x.first && landFor(x).check; }, leads: yes,
    action: function(){ return "Check the LM workflow in Accela"; },
    why: function(x){ var r = landFor(x), f = landUseFlagText(x.p, r, ""); return f ? f.heading : r.problems.concat(r.setAside.length ? ["Inactive unfinished subtasks: " + r.setAside.join(", ")] : []).join(" ").replace(/\.$/, ""); },
    facts: ["agencies"]},
  {id: "PI-SPR-AGENCIES", exception: "", name: "LM Agency Verification waits for agencies", kind: "review", priority: 3,
    when: "The LM Agency Verification task is active, and an agency or another task of the record waits for the City", version: 2,
    applies: function(x){ return lmParent(x) && !landFor(x).ready && !landFor(x).check && !landFor(x).waiting; }, leads: yes,
    action: function(x){ return landFor(x).remainingId ? "Wait for the last agency" : "Wait for the agencies"; },
    why: function(x){ var r = landFor(x); return r.remainingId ? landUseRemainingText(x.p, r).replace(/\.$/, "") : r.completed + " of " + r.total + " agency reviews complete"; },
    facts: ["agencies"]},
  {id: "PI-SPR-LOCATION", exception: "EX06", name: "Building plan approved at this location", kind: "verify", priority: 3, basis: "inferred",
    when: "A Site Plan record with work left, at a location where a building plan is approved",
    applies: function(x){ return x.first && siteApprovedPermits(x.p).length > 0; }, leads: function(){ return false; },
    action: function(){ return "Compare with the building permit"; },
    why: function(x){ return "Building plan approved at this location: " + siteApprovedPermits(x.p).map(function(a){ return a.id; }).join(", "); },
    facts: ["approvedHere"]}
].forEach(function(r){ r.track = "lu"; r.sources = r.id === "PI-SPR-LOCATION" ? ["landuse", "siteApprovals"] : ["landuse"]; registerIntelRule(r); });

// --- Issued Permits: one rule for each queue --------------------------------
// The queue's own test and reason (rowReason); `todo` on the view names the
// action. A permit whose inspection is scheduled waits for it.
REVIEW_TYPES.forEach(function(view){
  if (!view.todo) return;
  registerIntelRule({id: view.todo.rule, exception: "", name: view.label, track: view.track, kind: view.todo.kind, priority: view.todo.priority,
    sources: view.countsNeed ? [view.report, view.countsNeed] : [view.report],
    when: view.why.replace(/\.$/, "") + (view.todo.unlessBooked ? " No inspection is scheduled" : ""),
    applies: function(x){
      if (x.view.id !== view.id || !view.rowReason(x.p, STATE.today)) return false;
      // Not known whether one is scheduled: the list keeps it under Inspection Scheduled, too.
      var next = view.todo.unlessBooked && issuedSchedule(x.p.isd_item.insp, STATE.today);
      return !next || !next.booked && !next.unsure;
    },
    leads: yes,
    action: function(){ return view.todo.action; },
    why: function(x){ return view.rowReason(x.p, STATE.today); },
    facts: ["issuedOn", "inspections"]});
});

registerIntelRule(intelIdentityGate("PI-ISD-IDENTITY", "isd", "Issued Permits", ["issued"], ["issuedOn"]));
registerIntelRule(intelSourceGate("PI-ISD-SOURCE", "isd", "Issued Permits", ["issued"], ["issuedOn"]));

// --- Certificate Of Occupancy -----------------------------------------------
// certificateVerdict decides; the manual checks (such as a commercial permit
// without a Fire Inspection task) stay in sight beside a ready permit.
function certificateGroup(x, group){ return x.p.cof_item.verdict.group === group; }
function certificateLive(x){ return x.ctx.cofLive === undefined ? (x.ctx.cofLive = certificateDataCurrent(x.ctx.reports, x.ctx.now)) : x.ctx.cofLive; }
function certificateToVerify(x){ return x.p.cof_item.openItems.filter(function(t){ return /(^|: )verify /i.test(t); }); }
[
  {id: "PI-CO-READY", exception: "EX12", name: "Certificate ready to issue", kind: "ready", priority: 1,
    when: "The certificate fee is paid, the building Final and every linked trade Final are approved, and Fire is approved where the permit has it, in current data",
    applies: function(x){ return certificateGroup(x, "ready") && certificateLive(x); }, leads: yes,
    // With a check by hand left it can still be issued, but not at once.
    priorityOf: function(x){ return x.p.cof_item.manualChecks.length ? 2 : 1; },
    action: function(){ return "Confirm in Accela before issuing"; },
    why: function(x){ return "Fee paid and nothing else open" + (x.p.cof_item.manualChecks.length ? ". Check by hand: " + x.p.cof_item.manualChecks.join("; ") : ""); },
    facts: ["certificate", "certificateManual"]},
  {id: "PI-CO-SOURCE", exception: "", name: "Certificate data is not current", kind: "source", priority: 3, gate: "source",
    when: "A certificate permit while the certificate data is old or could not be refreshed",
    applies: function(x){ return !certificateLive(x); }, leads: yes,
    action: function(){ return "Refresh Data, or check Accela"; },
    why: function(){ return "The certificate data is not current"; },
    facts: ["certificate"]},
  {id: "PI-CO-VERIFY", exception: "EX10", name: "Certificate information to verify", kind: "verify", priority: 2,
    when: "A certificate permit with missing or conflicting information that somebody must check",
    applies: function(x){ return certificateLive(x) && certificateGroup(x, "waiting") && certificateToVerify(x).length > 0; }, leads: yes,
    action: function(){ return "Verify in Accela"; },
    why: function(x){ return certificateToVerify(x).join("; "); },
    facts: ["certificate"]},
  {id: "PI-CO-FEE", exception: "", name: "Certificate waits only for its fee", kind: "payment", priority: 3,
    when: "Only the certificate fee is still open",
    applies: function(x){ return certificateLive(x) && x.p.cof_item.openItems.join() === "Certificate fee not paid"; }, leads: yes,
    action: function(){ return "Check payment"; },
    why: function(){ return "Certificate fee not paid"; },
    facts: ["certificate"]},
  {id: "PI-CO-WAITING", exception: "", name: "Certificate waits for other work", kind: "review", priority: 3,
    when: "An inspection, Fire or a linked trade permit is still open",
    applies: function(x){
      var open = x.p.cof_item.openItems;
      return certificateLive(x) && certificateGroup(x, "waiting") && open.length > certificateToVerify(x).length && open.join() !== "Certificate fee not paid";
    }, leads: yes,
    action: function(){ return "Wait for the open items"; },
    why: function(x){ var skip = certificateToVerify(x); return x.p.cof_item.openItems.filter(function(t){ return skip.indexOf(t) < 0; }).join("; "); },
    facts: ["certificate"]},
  {id: "PI-CO-CLEANUP", exception: "", name: "Certificate task to clean up", kind: "verify", priority: 3,
    when: "The certificate task is open with no invoiced fee, or with a status that says nothing is left to issue",
    applies: function(x){ return certificateLive(x) && certificateGroup(x, "cleanup"); }, leads: yes,
    action: function(x){ return x.p.cof_item.verdict.settled ? "Complete the certificate task" : "Close the task or correct the fee"; },
    why: function(x){ return x.p.cof_item.verdict.reason; },
    facts: ["certificate"]}
].forEach(function(r){ r.track = "cof"; r.sources = ["certificates"]; registerIntelRule(r); });
registerIntelRule(intelIdentityGate("PI-CO-IDENTITY", "cof", "Certificate Of Occupancy", ["certificates"], ["certificate"]));
