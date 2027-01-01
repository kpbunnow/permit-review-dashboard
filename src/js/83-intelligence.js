// ============================================================================
// PERMIT INTELLIGENCE ENGINE (PI1, PI2; docs/plans/PERMIT_INTELLIGENCE_ENGINE.md)
// ============================================================================
// What should happen next to a record, why, and on what evidence. The engine
// decides nothing the views have not decided: every rule reads the answer of
// the view's own decision (issuanceDecision, intakeCategory, ...), so the
// Action Center, the list and Full Details cannot disagree. It adds the words
// "do this next", the kind of work, a priority and the evidence.
//
// Three parts:
//   PERMIT_FACTS   one named, sourced fact of a record at a time (PI1). A
//                  value is only "known" when a loaded source reports it;
//                  "not reported", "unavailable", "stale" and "conflict" are
//                  said, never turned into zero, false or approved.
//   INTEL_RULES    the recommendations (PI2). Permanent ids: never reuse or
//                  rename one, a changed meaning gets a new id.
//   recordFindings the rules that hold for one record, best first.
//
// Pure functions of the record, its tasks and a context (time and source
// state). No request, no storage, no DOM. Nothing runs until something asks
// (the Action Center, Full Details), and then once for each loaded snapshot.

// The kinds of work, in the order they come at equal priority. `group` is the
// Action Center card. "source" is no advice: the record cannot be judged now.
var ACTION_KINDS = [
  {id: "ready",     label: "Ready To Advance",           group: "ready"},
  {id: "deadline",  label: "Near Or Past Its Limit",     group: "attention"},
  {id: "staff",     label: "Staff Action",               group: "attention"},
  {id: "verify",    label: "Verification Required",      group: "attention"},
  {id: "missing",   label: "Missing Information",        group: "waiting"},
  {id: "applicant", label: "Applicant Action",           group: "waiting"},
  {id: "payment",   label: "Waiting For Payment",        group: "waiting"},
  {id: "permit",    label: "Waiting For Another Permit", group: "waiting"},
  {id: "review",    label: "Waiting For Another Review", group: "waiting"},
  {id: "source",    label: "Source Unavailable",         group: "unchecked"}
];
var ACTION_GROUPS = [
  {id: "attention", label: "Needs Attention"},
  {id: "ready",     label: "Ready"},
  {id: "waiting",   label: "Waiting"},
  {id: "unchecked", label: "Cannot Be Checked", quiet: true}
];
var ACTION_PRIORITIES = {1: "High", 2: "Normal", 3: "Low"};
function actionKind(id){
  for (var i = 0; i < ACTION_KINDS.length; i++) if (ACTION_KINDS[i].id === id) return ACTION_KINDS[i];
  return null;
}
function actionGroupOf(kind){ return (actionKind(kind) || {}).group || ""; }

// What an evaluation reads besides the record. Source coverage is worked out
// once for each source, not once for each record.
function intelContext(now, reports){
  var ctx = sourceContext(now, reports);
  return {now: ctx.now, reports: ctx.reports, states: {}, issuance: issuanceDataCurrent(ctx)};
}
// "current", "stale" (a copy is here, but it is old, downloaded, failed to
// refresh or incomplete) or "unavailable" (no copy).
function intelSourceState(id, ctx){
  if (ctx.states[id]) return ctx.states[id];
  var meta = ctx.reports[id];
  var state = !meta || !meta.at ? "unavailable" : sourceCoverage(id, meta, ctx.now, ctx.reports).current ? "current" : "stale";
  return (ctx.states[id] = state);
}

// --- PI1: facts -------------------------------------------------------------
// {label, source, read(p)}. read returns the value, or null / "" when the
// source did not report it. `source` may be a function of the record. What the
// page never receives (parcels, review documents) has no entry: the plan's
// coverage table names it.
function issuanceFactTask(p){ return p.has_iss && p.iss_tasks && p.iss_tasks[0] || null; }
function issuanceFact(name){
  return function(p){ var t = issuanceFactTask(p); return t ? t.evidence[name] : null; };
}
function firstListed(p, ids){
  var from = recordSources(p);
  for (var i = 0; i < ids.length; i++) if (from.indexOf(ids[i]) >= 0) return ids[i];
  return ids[0];
}
var PERMIT_FACTS = {
  address:       {label: "Address", source: function(p){ return firstListed(p, Object.keys(REPORT_SOURCES)); }, read: function(p){ return p.address; }},
  recordStatus:  {label: "Record status", source: "issuance", read: issuanceFact("recordStatus")},
  balance:       {label: "Balance", source: "issuance", read: issuanceFact("balance"), text: function(v){ return v > 0 ? "Balance due " + issuanceMoney(v) : v < 0 ? "Credit balance " + issuanceMoney(v) : "Balance $0"; }},
  feesNew:       {label: "Uninvoiced fees", source: "issuance", read: issuanceFact("feeNew"), text: function(v){ return v ? v + (v === 1 ? " fee" : " fees") + " not invoiced" : "Every fee is invoiced"; }},
  holds:         {label: "Holds", source: "issuance", read: issuanceFact("holds"), text: function(v){ return v ? v + (v === 1 ? " hold or lock" : " holds or locks") : "No holds"; }},
  otherOpen:     {label: "Other open tasks", source: "issuance", read: issuanceFact("otherOpenCount"), text: function(v, p){ return v ? "Still open: " + (issuanceFact("otherOpen")(p) || v + " other tasks") : "No other open tasks"; }},
  professionals: {label: "Licensed professional", source: "issuance", read: issuanceFact("professionals"), text: function(v){ return v ? "Licensed professional listed" : "No licensed professional listed"; }},
  buildingLinks: {label: "Linked building permits", source: "issuance", read: issuanceFact("buildingCount"), text: function(v, p){
    var all = issuanceBuildings(issuanceFact("buildings")(p)) || [], waits = all.filter(function(b){ return b.state === "W"; });
    return waits.length ? "Building permit not issued: " + waits.map(function(b){ return b.id; }).join(", ") : v ? "No linked building permit is waiting to be issued" : "No linked building permit";
  }},
  issuanceTask:  {label: "Permit Issuance task", source: "issuance", read: function(p){ var t = issuanceFactTask(p); return t ? t.status || t.label : null; }, text: function(){ return "Permit Issuance is the open task"; }},
  intakeStatus:  {label: "Intake status", source: "intake", read: function(p){ return p.itk_item ? p.itk_item.status || "New submission" : null; }},
  intakeRecord:  {label: "Record status", source: "intake", read: function(p){ return p.itk_item ? p.itk_item.recordStatus : null; }},
  intakeBalance: {label: "Balance", source: "intake", read: function(p){ return p.itk_item ? p.itk_item.balance : null; }, text: function(v){ return PERMIT_FACTS.balance.text(v); }},
  intakeBuilding:{label: "Linked building permit", source: "intake", read: function(p){ return p.itk_item ? intakeBuildingText(p.itk_item) : null; }, text: function(v){ return v; }},
  filed:         {label: "Filed", source: "intake", read: function(p){ return p.itk_item ? p.itk_item.filed : null; }, text: function(v){ return "Filed " + fmtDate(v); }}
};

// One fact with where it came from. `state` says whether it may be relied on:
// a stale or conflicting value is still returned, and still marked.
function permitFact(p, name, ctx){
  var def = PERMIT_FACTS[name], source = recordSource(p, typeof def.source === "function" ? def.source(p) : def.source);
  var out = {name: name, label: def.label, recordKey: recordIdentity(p).key, source: source, state: "not reported", value: null, text: "", asOf: (ctx.reports[source] || {}).at || null};
  var have = intelSourceState(source, ctx);
  if (have === "unavailable") { out.state = "unavailable"; return out; }
  var v = def.read(p);
  if (v === null || v === undefined || v === "") return out;
  out.value = v;
  out.text = def.text ? def.text(v, p) : def.label + ": " + v;
  out.state = identityConflict(p) || (source === "issuance" && p.iss_conflict) ? "conflict" : have === "current" ? "known" : "stale";
  return out;
}
var FACT_STATE_WORDS = {"not reported": "not reported", unavailable: "not available: its report is not loaded", stale: "from a copy that is not current", conflict: "reports disagree"};
function factText(f){
  return (f.text || f.label) + (f.state === "known" ? "" : (f.text ? " (" : " ") + FACT_STATE_WORDS[f.state] + (f.text ? ")" : ""));
}

// --- PI2: rules -------------------------------------------------------------
// One rule:
//   id         permanent, PI-<area>-<name>
//   exception  the detector of the plan it answers (EX..), or ""
//   name       the title in the recommendation catalog
//   track      whose tasks it reads (REVIEW_TRACKS)
//   sources    what must be loaded; the first is the rule's own
//   kind       ACTION_KINDS id; priority 1 high, 2 normal, 3 low
//   when       eligibility, in words, for the catalog
//   applies(x) the test. x = {p, t: the view's task, view, ctx}
//   leads(x)   this is the view's own status, so it is the main recommendation
//   action(x), why(x)   what to do, and the reason in one line
//   facts      the PERMIT_FACTS that prove it
//   needs      the sources that must be current for it to be said (default:
//              all of `sources`; R2). Advice on an old copy is never given
//   gate       "identity": said alone while the reports disagree on which
//              record this is. "source": said when what the others need is
//              not current. One of each for a track, so that no list is silent
var INTEL_RULES = [];
var _intelByTrack = null;
function registerIntelRule(rule){
  var problems = intelRuleProblems(rule);
  if (problems.length) throw new Error(problems.join("; "));
  INTEL_RULES.push(rule);
  _intelByTrack = null;
}
function intelRuleProblems(rule){
  var out = [], id = rule && rule.id;
  if (!/^PI-[A-Z]+(-[A-Z0-9]+)+$/.test(id || "")) return ["a rule needs an id such as PI-ISS-READY"];
  if (INTEL_RULES.some(function(r){ return r.id === id && r !== rule; })) out.push(id + " is already used");
  if (!REVIEW_TRACKS[rule.track]) out.push(id + ": track " + rule.track + " does not exist");
  if (!actionKind(rule.kind)) out.push(id + ": kind " + rule.kind + " does not exist");
  if (!ACTION_PRIORITIES[rule.priority]) out.push(id + ": priority must be 1, 2 or 3");
  if (!rule.sources || !rule.sources.length || rule.sources.some(function(s){ return !REPORT_SOURCES[s]; })) out.push(id + ": a source does not exist");
  if ((rule.facts || []).some(function(f){ return !PERMIT_FACTS[f]; })) out.push(id + ": a fact does not exist");
  if (rule.needs && rule.needs.some(function(s){ return rule.sources.indexOf(s) < 0; })) out.push(id + ": needs a source it does not name");
  if (rule.gate && INTEL_RULES.some(function(r){ return r !== rule && r.track === rule.track && r.gate === rule.gate; })) out.push(id + ": its track already has a " + rule.gate + " gate");
  ["name", "when"].forEach(function(k){ if (typeof rule[k] !== "string" || !rule[k]) out.push(id + ": " + k + " is missing"); });
  ["applies", "leads", "action", "why"].forEach(function(k){ if (typeof rule[k] !== "function") out.push(id + ": " + k + " is missing"); });
  return out;
}
function intelRulesFor(track){
  if (!_intelByTrack) {
    _intelByTrack = {};
    INTEL_RULES.forEach(function(r){ (_intelByTrack[r.track] = _intelByTrack[r.track] || []).push(r); });
  }
  return _intelByTrack[track] || [];
}

// Online Permits, At Permit Issuance. issuanceDecision has put the task under
// one sub-status and kept every reason; the sub-status leads, each other kind
// of reason stays as a further finding.
function issuanceReasonsOf(x, kind){
  return (x.t.reasons || []).filter(function(r){ return r.kind === kind; });
}
function reasonsText(list){ return list.map(function(r){ return r.text; }).join("; "); }
function issuanceStale(x){ return !x.ctx.issuance; }
function issuanceUnsure(x){ return !!x.p.iss_conflict || identityConflict(x.p); }
[
  {id: "PI-ISS-READY", exception: "EX02", name: "Ready to issue", kind: "ready", priority: 1,
    when: "At Permit Issuance with balance $0, every fee invoiced, no holds, no other open task, a licensed professional and no linked building permit waiting, in current data",
    applies: function(x){ return x.t.sub === SUB_ISS_READY && !issuanceStale(x) && !issuanceUnsure(x); },
    action: function(x){ return onlineAction(x.t); },
    why: function(){ return "Paid, no holds and nothing else open"; },
    facts: ["issuanceTask", "balance", "feesNew", "holds", "otherOpen", "professionals", "buildingLinks"]},
  {id: "PI-ISS-SOURCE", exception: "", name: "Issuance data is not current", kind: "source", priority: 3, gate: "source",
    when: "At Permit Issuance while the issuance data is old, downloaded, incomplete or could not be refreshed",
    applies: issuanceStale, leads: function(){ return true; },
    action: function(){ return "Refresh Data, or check Accela"; },
    why: function(){ return "The issuance data is not current"; },
    facts: ["issuanceTask"]},
  {id: "PI-ISS-CONFLICT", exception: "EX10", name: "Conflicting issuance information", kind: "verify", priority: 2, gate: "identity",
    when: "Issuance rows of one permit disagree, or the reports disagree on the record's Accela key",
    applies: issuanceUnsure,
    action: function(x){ return identityConflict(x.p) ? INTEL_IDENTITY_ACTION : "Compare issuance rows"; },
    why: function(x){ return identityConflict(x.p) ? intelIdentityWhy(x) : "Issuance rows disagree on fees, holds or open tasks"; },
    facts: ["issuanceTask", "balance", "holds", "otherOpen"]},
  {id: "PI-ISS-VERIFY", exception: "EX10", name: "Check before issuing", kind: "verify", priority: 2,
    when: "At Permit Issuance with a fee, hold, open task, record status or missing value that somebody must check",
    applies: function(x){ return issuanceReasonsOf(x, "verify").length > 0; },
    leads: function(x){ return x.t.sub === SUB_ISS_VERIFY && !issuanceStale(x); },
    // As its own advice, the queue's own next action, which counts every blocker.
    action: function(x){ var r = issuanceReasonsOf(x, "verify"); return x.t.sub === SUB_ISS_VERIFY ? onlineAction(x.t) : r.length === 1 && r[0].action ? r[0].action : r.length > 1 ? "Check all blockers" : "Verify in Accela"; },
    why: function(x){ return reasonsText(issuanceReasonsOf(x, "verify")); },
    facts: ["issuanceTask", "balance", "feesNew", "holds", "otherOpen", "professionals", "buildingLinks", "recordStatus"]},
  {id: "PI-ISS-BUILDING", exception: "", name: "Waiting on a building permit", kind: "permit", priority: 3,
    when: "A trade permit at Permit Issuance linked in Accela to a building permit that is not issued",
    applies: function(x){ return issuanceReasonsOf(x, "building").length > 0; },
    leads: function(x){ return x.t.sub === SUB_ISS_BUILDING; },
    action: function(){ return "Issue the building permit first"; },
    why: function(x){ return reasonsText(issuanceReasonsOf(x, "building")); },
    facts: ["issuanceTask", "buildingLinks"]},
  {id: "PI-ISS-PROFESSIONAL", exception: "EX07", name: "Needs a licensed professional", kind: "missing", priority: 2,
    when: "A building permit at Permit Issuance with no licensed professional on the record",
    applies: function(x){ return issuanceReasonsOf(x, "professional").length > 0; },
    leads: function(x){ return x.t.sub === SUB_ISS_PROFESSIONAL; },
    action: function(){ return "Add the licensed professional"; },
    why: function(){ return "No licensed professional on the record in Accela"; },
    facts: ["issuanceTask", "professionals"]},
  {id: "PI-ISS-PAYMENT", exception: "", name: "Balance due", kind: "payment", priority: 3,
    when: "At Permit Issuance with a balance above $0",
    applies: function(x){ return issuanceReasonsOf(x, "applicant").length > 0; },
    leads: function(x){ return x.t.sub === SUB_ISS_BALANCE; },
    action: function(){ return "Check payment"; },
    why: function(x){ return reasonsText(issuanceReasonsOf(x, "applicant")); },
    facts: ["issuanceTask", "balance"]}
].forEach(function(r){
  r.track = "iss"; r.sources = ["issuance", "main"]; r.needs = ["issuance"];
  if (!r.leads) r.leads = function(){ return true; };
  registerIntelRule(r);
});

// Online Permits at an open Intake task. intakeCategory is the authority.
function intakeIs(cat, sub){
  return function(x){ return x.t.cat === cat && (x.t.sub || "") === sub; };
}
function yes(){ return true; }
[
  {id: "PI-INT-REVIEW", exception: "", name: "Review a new application", kind: "staff", priority: 2,
    when: "An online submittal at Intake with nothing asked of the applicant",
    applies: intakeIs(CAT_NEEDS_REV, ""), leads: yes,
    action: function(x){ return onlineAction(x.t); },
    why: function(){ return "New online submittal"; },
    facts: ["intakeStatus", "intakeRecord", "filed"]},
  {id: "PI-INT-CONTINUE", exception: "EX08", name: "Building permit issued: continue the intake", kind: "staff", priority: 2,
    when: "A trade permit still at Intake whose linked building permit is now issued",
    applies: intakeIs(CAT_READY, INTAKE_BUILT_SUB), leads: yes,
    action: function(x){ return onlineAction(x.t); },
    why: function(x){ return intakeBuildingText(x.p.itk_item); },
    facts: ["intakeRecord", "intakeBuilding"]},
  {id: "PI-INT-LIMIT", exception: "EX04", name: "Intake near or past its limit", kind: "deadline", priority: 1,
    when: "At Intake for as long as, or longer than, the existing Due Soon or Overdue limit",
    applies: function(x){ return intelUrgent(x.t); }, leads: function(){ return false; },
    priorityOf: function(x){ return intelUrgency(x.t) === "alert" ? 1 : 2; },
    action: function(x){ return onlineAction(x.t); },
    why: function(x){ return intelLimitText(x.t); },
    facts: ["intakeStatus", "filed"]},
  {id: "PI-INT-INFO", exception: "", name: "Waiting for the applicant's information", kind: "applicant", priority: 3,
    when: "At Intake with more information asked of the applicant",
    applies: function(x){ return intakeIs(CAT_ON_APPL, "")(x) && !intakeApplicantLate(x.t); }, leads: yes,
    action: function(x){ return onlineAction(x.t); },
    why: function(){ return "More information was requested"; },
    facts: ["intakeStatus", "intakeRecord"]},
  {id: "PI-INT-FOLLOWUP", exception: "EX04", name: "The applicant's information is overdue", kind: "staff", priority: 1, comparedAs: "PI-INT-INFO",
    when: "At Intake with more information asked of the applicant, past the existing Overdue limit",
    applies: function(x){ return intakeIs(CAT_ON_APPL, "")(x) && intakeApplicantLate(x.t); }, leads: yes,
    action: function(x){ return onlineAction(x.t); },
    why: function(){ return "More information was requested"; },
    facts: ["intakeStatus", "intakeRecord"]},
  {id: "PI-INT-BUILDING", exception: "", name: "Intake waits for a building permit", kind: "permit", priority: 3,
    when: "A trade permit at Intake linked in Accela to a building permit that is not issued",
    applies: intakeIs(CAT_IN_LINE, SUB_ISS_BUILDING), leads: yes,
    action: function(x){ return onlineAction(x.t); },
    why: function(x){ return intakeBuildingText(x.p.itk_item); },
    facts: ["intakeRecord", "intakeBuilding"]},
  {id: "PI-INT-OPEN", exception: "EX10", name: "Intake task still open", kind: "verify", priority: 3,
    when: "The Intake task is open and the record is no longer an online submittal",
    applies: intakeIs(CAT_NEEDS_REV, INTAKE_LEFT_SUB), leads: yes,
    action: function(x){ return onlineAction(x.t); },
    why: function(x){ return "Record status " + (x.t.recordStatus || "not reported") + ", and Intake is still open"; },
    facts: ["intakeRecord", "intakeStatus"]},
  {id: "PI-INT-PAYMENT", exception: "", name: "Balance due at Intake", kind: "payment", priority: 3,
    when: "At Intake with a balance above $0",
    applies: function(x){ var b = x.p.itk_item.balance; return b !== null && b > 0 && !underOneCent(b); }, leads: function(){ return false; },
    action: function(){ return "Check payment"; },
    why: function(x){ return "Balance due " + issuanceMoney(x.p.itk_item.balance); },
    facts: ["intakeBalance"]},
  {id: "PI-INT-IDENTITY", exception: "EX10", name: "Conflicting record identity at Intake", kind: "verify", priority: 2, gate: "identity",
    when: "The reports disagree on the Accela key of a record at Intake",
    applies: function(x){ return identityConflict(x.p); }, leads: yes,
    action: function(){ return INTEL_IDENTITY_ACTION; },
    why: function(x){ return intelIdentityWhy(x); },
    facts: ["intakeStatus"]}
].forEach(function(r){ r.track = "itk"; r.sources = ["intake", "main"]; r.needs = ["intake"]; registerIntelRule(r); });
registerIntelRule(intelSourceGate("PI-INT-SOURCE", "itk", "Intake", ["intake"], ["intakeStatus"]));

// The two gates of a list (R2). Two records under one number, or a copy that is
// old, downloaded or could not be refreshed, leave nothing to advise but this.
var INTEL_IDENTITY_ACTION = "Check record identity", INTEL_SOURCE_ACTION = "Refresh Data, or check Accela";
function intelIdentityWhy(){ return "The reports disagree on which Accela record this is; verify it in Accela"; }
function intelIdentityGate(id, track, what, sources, facts){
  return {id: id, track: track, exception: "EX10", name: what + ": conflicting record identity", kind: "verify", priority: 2, gate: "identity", sources: sources, facts: facts,
    when: "The reports disagree on the Accela key of a record in " + what, applies: function(x){ return identityConflict(x.p); }, leads: function(){ return true; },
    action: function(){ return INTEL_IDENTITY_ACTION; }, why: intelIdentityWhy};
}
function intelSourceGate(id, track, what, sources, facts){
  return {id: id, track: track, exception: "", name: what + ": data is not current", kind: "source", priority: 3, gate: "source", sources: sources, facts: facts,
    when: "Something can be said of a record in " + what + " only from a report that is missing, old, downloaded or could not be refreshed", applies: function(){ return false; }, leads: function(){ return true; },
    action: function(){ return INTEL_SOURCE_ACTION; },
    why: function(x){ return notCurrentText(x.lost || []); }};
}

// The existing age limits (thresholdsFor), never a new one: "alert", "warn"
// or "" for the task's own stage.
function intelUrgency(t){
  var state = ageUrgency(t.days, thresholdsFor(t.cat, t.sub, t.track)).state;
  return state === "alert" || state === "warn" ? state : "";
}
function intelUrgent(t){ return !!intelUrgency(t); }
// Asked of the applicant and overdue: staff follow it up (7.93, D-134).
function applicantLate(t){ return stageOwner(t.cat, t.sub, t.track) === "applicant" && intelUrgency(t) === "alert"; }
function intakeApplicantLate(t){ return t.track === "itk" && t.cat === CAT_ON_APPL && intelUrgency(t) === "alert"; }
var FOLLOW_UP_ACTION = "Follow up with the applicant";
function intelLimitText(t){ return ageUrgency(t.days, thresholdsFor(t.cat, t.sub, t.track)).text; }

// --- Findings ---------------------------------------------------------------
// One finding: what to do on one task of one record, as one view lists it.
// `basis` is how the evidence is known: "reported" by Accela, or "inferred"
// (a location match), which never says more than "check". Evidence is worked
// out when somebody looks (findingEvidence): a snapshot holds thousands.
function makeFinding(rule, x){
  return {
    ruleId: rule.id, rule: rule, recordKey: recordIdentity(x.p).key, recordId: x.p.record_id, p: x.p, task: x.t,
    category: rule.kind, group: actionGroupOf(rule.kind), priority: rule.priorityOf ? rule.priorityOf(x) : rule.priority,
    action: rule.action(x), explanation: rule.why(x), basis: rule.basis || "reported",
    sourceState: rule.sources.reduce(function(worst, id){
      var s = intelSourceState(recordSource(x.p, id), x.ctx);
      return s === "unavailable" || worst === "unavailable" ? "unavailable" : s === "stale" || worst === "stale" ? "stale" : "current";
    }, "current"),
    destination: x.view.id, staff: x.owner.name, owner: x.owner.state, actor: x.owner.actor, dept: x.t.dept || "", days: x.t.days, leads: rule.leads(x)
  };
}
// The reports a task rests on: the one that lists it, and the one that names
// its assignee.
function trackReport(track){ return (REVIEW_TYPES.filter(function(v){ return v.track === track; })[0] || {}).report || "main"; }
function assigneeSource(t, report){
  return t.track === "iss" ? "issuance" : (REVIEW_TRACKS[t.track] || {}).taskList ? report : "tasks";
}
// A Zoning Letter is in no report of reviews: the list of assignments has all
// that is known of it, so it stands where a rule names the main report.
function recordSource(p, id){ return id === "main" && p.from_task_list ? "tasks" : id; }
// Those of them that are not current; `owner`: also the one of the assignee.
// Of this task alone: another report being old says nothing about it (ARCH-07).
function taskSourcesLost(p, t, owner, ctx){
  var report = recordSource(p, trackReport(t.track)), from = assigneeSource(t, report);
  return [report].concat(owner && from !== report ? [from] : []).filter(function(id){ return intelSourceState(id, ctx) !== "current"; });
}
function notCurrentText(ids){ return "Not current: " + ids.map(function(s){ return REPORT_SOURCES[s].label; }).join(", "); }
// Who has the finding's task: taskOwner's answer, or "stale" when the report
// that names the assignee is not current.
function intelOwner(t, view, ctx){
  if (t.none) return {state: "none", name: "", actor: ""};
  var owner = taskOwner(t), from = assigneeSource(t, view.report || "main");
  return (owner.state === "assigned" || owner.state === "unassigned") && intelSourceState(from, ctx) !== "current" ? Object.assign(owner, {state: "stale"}) : owner;
}
// The rules of one task that may be said now. Advice whose reports are not
// current is dropped, and when that leaves no main advice, the list says so.
function intelRulesNow(rules, x){
  function gate(name){ return rules.filter(function(r){ return r.gate === name; })[0]; }
  var source = gate("source"), identity = gate("identity"), lost = [];
  if (source && source.applies(x)) return x.first ? [source] : [];
  if (identity && identity.applies(x)) return x.first ? [identity] : [];
  var hits = rules.filter(function(r){ return !r.gate && r.applies(x); });
  var said = hits.filter(function(r){
    var bad = r.kind === "source" ? [] : (r.needs || r.sources).map(function(s){ return recordSource(x.p, s); }).filter(function(s){ return intelSourceState(s, x.ctx) !== "current"; });
    if (r.leads(x)) bad.forEach(function(s){ if (lost.indexOf(s) < 0) lost.push(s); });
    return !bad.length;
  });
  if (lost.length && source && !said.some(function(r){ return r.leads(x); })) { x.lost = lost; said.push(source); }
  return said;
}
function findingEvidence(f, ctx){
  return (f.rule.facts || []).map(function(name){ return permitFact(f.p, name, ctx); });
}

// Best first, and always the same order for the same facts: the view's own
// status, then priority, kind, age (oldest first), rule id, view and task.
function compareFindings(a, b){
  if (a.leads !== b.leads) return a.leads ? -1 : 1;
  if (a.priority !== b.priority) return a.priority - b.priority;
  var ka = ACTION_KINDS.indexOf(actionKind(a.category)), kb = ACTION_KINDS.indexOf(actionKind(b.category));
  if (ka !== kb) return ka - kb;
  if ((a.days || 0) !== (b.days || 0)) return (b.days || 0) - (a.days || 0);
  var x = a.ruleId + "|" + a.destination + "|" + a.task.id, y = b.ruleId + "|" + b.destination + "|" + b.task.id;
  return x < y ? -1 : x > y ? 1 : 0;
}

// Every finding of one record in the given views, best first. `views` must be
// views that list the record (searchAllViewsFor).
function recordFindings(p, views, ctx){
  var out = [];
  views.forEach(function(view){
    var rules = intelRulesFor(view.track);
    if (!rules.length) return;
    var tasks = tasksFor(p, view.track);
    // Listed for its evidence, with no task to show (Site Plan, D-44).
    if (!tasks.length) tasks = [{none: true, id: "", track: view.track, cat: null, sub: "", rev: "", dept: "", days: null, status: ""}];
    tasks.forEach(function(t, i){
      // At Permit Issuance: judged as Online Permits judges it.
      var at = t.cat === CAT_READY && (view.issuanceSubs || view.issuanceHere && view.issuanceHere(p)) ? tasksFor(p, "iss")[0] : null, run = at ? intelRulesFor("iss") : rules;
      t = at || t;
      // The issuance task's reasons live on the reported task, not on the
      // copy the lists read.
      var own = t.track === "iss" ? (p.iss_tasks || []).filter(function(o){ return o.id === t.id; })[0] : null;
      var x = {p: p, t: own ? Object.assign({}, t, {reasons: own.reasons}) : t, view: view, ctx: ctx, first: !i, none: !!t.none, owner: intelOwner(t, view, ctx)};
      intelRulesNow(run, x).forEach(function(rule){ out.push(makeFinding(rule, x)); });
    });
  });
  return out.length > 1 ? out.sort(compareFindings) : out;
}

// The one answer to "what now" for a task of a record as `view` shows it
// (ARCH-02): the finding that leads, or null where nothing is asked. It holds
// the action and why, who has it, its age, the evidence and whether the reports
// are current. The Action Center shows the same finding, so a screen that
// wants a next step asks here and never decides one.
// The open view answers first. Where it asks nothing, or the task is another
// track's, the views that list the record answer, best first: an issued permit's
// queues ask different things, and it has the same step wherever it is opened.
// No task: the record itself (a Site Plan record listed for its LM workflow).
// Two records under one number concern every task, though it is said at the first.
function recordDecision(p, view, t, ctx){
  var track = t ? t.track : "lu", all = REVIEW_TYPES.filter(function(v){ return v.track === track; });
  function lead(views){
    return recordFindings(p, views, ctx).filter(function(f){
      return f.leads && (!t || f.task.id === t.id && f.task.track === track || f.action === INTEL_IDENTITY_ACTION ||
        // At Permit Issuance the issuance task answers for the review.
        t.cat === CAT_READY && f.task.track === "iss");
    })[0] || null;
  }
  var listed = searchAllViewsFor(permitMembershipRow(p), p, all);
  return view.track === track && lead([view]) || lead(listed.length ? listed : all.slice(0, 1));
}
// Nothing may be advised of it until this is settled: its reports are not
// current, or two records share its number.
function decisionInDoubt(f){ return !!f && (f.category === "source" || f.action === INTEL_IDENTITY_ACTION); }

// The views the engine has rules for, whose report has a copy.
function intelViews(reports){
  return searchAllScope(reports).ready.filter(function(v){ return intelRulesFor(v.track).length > 0; });
}

// Every record's findings, for one loaded snapshot: [{p, findings}], only the
// records that have any. One pass: a record's tasks say which views to ask.
function snapshotFindings(permits, ctx){
  var byTrack = {}, out = [];
  intelViews(ctx.reports).forEach(function(v){ (byTrack[v.track] = byTrack[v.track] || []).push(v); });
  var tracks = Object.keys(byTrack);
  permits.forEach(function(p){
    var views = [];
    tracks.forEach(function(track){
      byTrack[track].forEach(function(v){ if (tasksFor(p, track).length || searchAllWithoutTask(v, p)) views.push(v); });
    });
    if (!views.length) return;
    views = searchAllViewsFor(permitMembershipRow(p), p, views);
    if (!views.length) return;
    var found = recordFindings(p, views, ctx);
    if (found.length) out.push({p: p, findings: found});
  });
  return out;
}
