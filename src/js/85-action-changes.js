// ============================================================================
// ACTION CENTER: WHAT CHANGED, AND THE DAILY BRIEFING (PI6, PI10)
// ============================================================================
// Three small copies per list, on this computer: `ack`, what the person had
// last marked as seen; `prev`, the load before this one; and `cur`, this one. A
// refresh moves cur to prev and never touches ack. `ack` is also in the person's
// file, where the office has a folder for it ("The last check on every computer").
//
// A list is compared, and its copies move, only when every report its rules
// read is current and came the same way as before (database or report server).
// So a failed or partial load makes no change, clears nothing and pays nothing.
// Issued Permits is not compared: its list is long and loaded on request.
//
// What is kept for a record: its number, the names of the rules that apply, a
// code of the dashboard's own status words, how many agency reviews are complete,
// whether a balance is due (never how much), and a short code for each person
// assigned. No name, address, contact, comment, amount or description. The
// server checks this form before it writes anything (VISIT_STATE here,
// LAST_CHECK_STATE there; tests/fixtures/last_check_states.json holds both to it):
// no text fits it, though one short word can look like a code.
//
// `ack` can hold more than one state of a record, joined with "|": two
// computers counted from different ones, and nobody said which was seen. The
// record then shows what changed since any of them (visitSince). An empty one
// means that it was not in the list.

// Its own copy since 7.95: a page of 7.94 or before, still open or rolled back
// to, keeps the old one and cannot touch this.
var VISIT_KEY = "permit-dash-visit-2", VISIT_KEY_BEFORE = "permit-dash-visit";
var VISIT_VERSION = 2;
// Raise VISIT_RULES when what is kept, or how it is compared, changes: every
// list then starts again. When only one rule's meaning changes, raise that
// rule's `version` instead: only the lists that use it start again. A source
// whose contract changes (columns, window) does so by itself (visitRulesOf).
var VISIT_RULES = 3;
// Raise this whenever the rules of any list change in one of these ways (a test
// compares tests/fixtures/visit_rules.json). An older page that is still open,
// or was rolled back to, then never clears what a newer one keeps.
var VISIT_ORDER = 3;
var VISIT_STATE = /^([A-Z]{2,4}(-[A-Z]{2,14}){1,2}(,[A-Z]{2,4}(-[A-Z]{2,14}){1,2})*)?~\^?[0-9a-z]{0,7}(\/[0-9a-z]{1,7})?(;\^?[0-9a-z]{0,7}(\/[0-9a-z]{1,7})?)*~(([a-z]{1,6}\.[0-9a-z]{0,7}|-|\?)(,([a-z]{1,6}\.[0-9a-z]{0,7}|-|\?))*)?~[0-9]{0,3}~[dz]?$/;
var VISIT_RECORD = /^[A-Za-z]{2,10}-[0-9]{4}-[0-9]{3,7}(-[A-Z0-9]{1,6})?$/;
var VISIT_STATES_MAX = 6;
// notes: what to say once about the copies themselves (visitNotes). first: this
// is the first load ever kept, so there is nothing to compare it with.
var VISIT = {raw: null, data: null, saved: true, undo: null, taken: null, notes: {}, first: false};

// The changes, most useful first: a record is counted under its first.
var CHANGE_KINDS = [
  {id: "ready",    label: "Now Ready"},
  {id: "again",    label: "Can Move Again"},
  {id: "approved", label: "Review Approved"},
  {id: "paid",     label: "Balance No Longer Due"},
  {id: "agency",   label: "Agency Review Complete"},
  {id: "assigned", label: "Assigned"},
  {id: "left",     label: "Assigned To Others"},
  {id: "nobody",   label: "No Longer Assigned"},
  {id: "held",     label: "Newly Held"},
  {id: "status",   label: "Status Changed"},
  {id: "new",      label: "New In A List"},
  {id: "gone",     label: "No Longer Listed"}
];
function changeRank(id){ for (var i = 0; i < CHANGE_KINDS.length; i++) if (CHANGE_KINDS[i].id === id) return i; return 99; }

function shortCode(text){
  var h = 5381, s = collapse(text);
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
// A person: the first initial, also of the names a nickname stands for (Bob,
// Robert), and a code of the last name. One display name can be spelled another
// way once more reports are here (33-staff-names.js), and that is no new assignment.
function staffCode(name){
  var s = staffParse(name), initials = "";
  if (!s) return "";
  [s.first].concat(STAFF_NICKNAMES[s.first] || []).forEach(function(n){
    var c = n.charAt(0);
    if (!/[a-z]/.test(c)) c = String.fromCharCode(97 + c.charCodeAt(0) % 26);   // a code has plain letters only
    if (initials.indexOf(c) < 0) initials += c;
  });
  return initials + "." + (s.last ? shortCode(s.last) : "");
}
function sameStaff(a, b){
  var x = a.split("."), y = b.split(".");
  return x[0].split("").some(function(c){ return y[0].indexOf(c) >= 0; }) && (x[1] === y[1] || !x[1] || !y[1]);
}
// Names on the page that share one code: a change from one to the other cannot
// be seen, so the Changed card says so (R8). Nothing more of a name is kept.
function staffAlike(records){
  var by = {}, out = [];
  records.forEach(function(r){ r.findings.forEach(function(f){ if (f.owner === "assigned" && f.staff) by[f.staff] = staffCode(f.staff); }); });
  var names = Object.keys(by).sort();
  names.forEach(function(a, i){ names.slice(i + 1).forEach(function(b){ if (by[a] && by[b] && sameStaff(by[a], by[b])) out.push(a + " and " + b); }); });
  return out;
}
function hasStaff(codes, code){ return !!code && codes.some(function(c){ return sameStaff(c, code); }); }

// --- What a list says of a record (pure) ------------------------------------
// Findings that follow the calendar or a location say nothing happened.
function visitRule(f){ return f.category !== "deadline" && f.basis !== "inferred"; }
// Whether a report says that money is due ("d") or that none is ("z"). A rule
// that no longer applies is no payment: the balance may just be missing.
function visitMoney(p, view){
  if (view.track === "cof") return p.cof_item && p.cof_item.fee.state === "INVOICED" ? (p.cof_item.fee.paid ? "z" : "d") : "";
  var n = issuanceNumber(view.track === "itk" ? p.itk_item && p.itk_item.balance : currentIssuanceBalance(p));
  return n === null ? "" : n > 0 && !underOneCent(n) ? "d" : "z";
}
// The rule kept of a finding. One that only says how late it is (comparedAs) is
// kept as the rule it follows: the calendar is no change.
function visitRuleId(f){ return (f.rule && f.rule.comparedAs || f.ruleId).slice(3); }
var VISIT_DOUBT = "?";           // in the list, and nothing can be said of it
// A status word is kept as a code. The page knows the words again from its own
// lists and from the records it shows; one it does not know is not named.
var _visitWords = null;
function visitWordCode(text){
  if (!_visitWords) {
    _visitWords = {};
    CATEGORY_ORDER.concat(SUB_UNDER, SUB_REV_RECEIVED, SUB_REV_NEEDED, SUB_LM_APPLICANT, SUB_APPROVED, SUB_ISS_READY, SUB_ISS_VERIFY, SUB_ISS_BALANCE,
      SUB_ISS_UNVERIFIED, SUB_ISS_BUILDING, SUB_ISS_PROFESSIONAL).forEach(function(w){ _visitWords[shortCode(w)] = w; });
  }
  if (!text) return "";
  var code = shortCode(text);
  _visitWords[code] = text;
  return code;
}
function visitState(p, view, findings){
  var rules = [], words = [], staff = [], tasks = {};
  // In the order the followed rules give, too: the first decides whether the
  // record waits, so an overdue request must not come before other work here.
  findings.filter(visitRule).map(function(f){
    var base = f.rule && f.rule.comparedAs && visitRuleOf(visitRuleId(f));
    return base ? Object.assign({}, f, {ruleId: base.id, rule: base, category: base.kind, priority: base.priority}) : f;
  }).sort(compareFindings).forEach(function(f){
    var id = visitRuleId(f);
    if (rules.indexOf(id) < 0) rules.push(id);
    // "-": the report of assignments has it, and names nobody.
    // "?": who has it was not reported, so a name later is no assignment.
    var mark = f.owner === "unassigned" ? "-" : ["unknown", "conflict", "stale"].indexOf(f.owner) >= 0 ? "?" : "";
    if (mark && staff.indexOf(mark) < 0) staff.push(mark);
    if (f.owner === "assigned" && staffCode(f.staff) && staff.indexOf(staffCode(f.staff)) < 0) staff.push(staffCode(f.staff));
    if (!tasks[f.task.id]) { tasks[f.task.id] = true; words.push((f.task.track === "iss" && view.track !== "iss" ? "^" : "") + visitWordCode(f.task.cat) + (f.task.sub ? "/" + visitWordCode(f.task.sub) : "")); }
  });
  return [rules.join(","), words.sort().join(";"), staff.sort().join(","), view.track === "lu" ? String(landReadinessFor(p).completed) : "", visitMoney(p, view)].join("~");
}
function visitParts(text){
  var f = String(text).split("~");
  return {rules: f[0] ? f[0].split(",") : [], words: f[1] || "", staff: f[2] ? f[2].split(",") : [], done: f[3] === "" || f[3] === undefined ? null : Number(f[3]), money: f[4] || ""};
}
var _visitRules = null;
function visitRuleOf(short){
  if (!_visitRules || _visitRules.n !== INTEL_RULES.length) {
    _visitRules = {n: INTEL_RULES.length, by: {}};
    INTEL_RULES.forEach(function(r){ _visitRules.by[r.id.slice(3)] = r; });
  }
  return _visitRules.by[short] || null;
}
function visitKind(parts){ var r = visitRuleOf(parts.rules[0]); return r ? r.kind : ""; }
function visitGroup(parts){ return visitKind(parts) ? actionGroupOf(visitKind(parts)) : ""; }
// "^": the review's permit is at Permit Issuance, so its review was over. That
// it was approved is said only when the review's own status says so.
function visitApproved(words){ var done = visitWordCode(CAT_REV_DONE); return words !== "" && words.split(";").every(function(w){ return w.split("/")[0] === done; }); }
function visitAtIssuance(words){ return words.charAt(0) === "^"; }
function visitPaid(a, b){ return a.money === "d" && b.money === "z"; }

// Every meaningful difference of one record in one list: [{kind, text}].
function visitDiff(before, after, findings, view){
  var a = visitParts(before), b = visitParts(after), out = [], from = visitGroup(a), to = visitGroup(b);
  function say(kind, text){ out.push({kind: kind, text: text}); return out[out.length - 1]; }
  // What could not be judged before, or cannot be now, did not happen since (R5).
  if (from === "unchecked" || to === "unchecked" || before === VISIT_DOUBT || after === VISIT_DOUBT) return out;
  if (to === "ready" && from !== "ready") say("ready", "Now ready");
  // Only when the City has its own next step: something to check is no way forward.
  else if (from === "waiting" && visitKind(b) === "staff") say("again", "Can move again");
  if (visitAtIssuance(b.words) && !visitAtIssuance(a.words)) say("status", "Now at Permit Issuance");
  if (visitApproved(b.words) && !visitApproved(a.words) && !visitAtIssuance(a.words) && findings.some(function(f){ return ["plan", "zon", "hist"].indexOf(reviewTypeDef(f.destination).track) >= 0; })) say("approved", searchAllViewName(view) + " review approved");
  if (visitPaid(a, b)) say("paid", view.track === "cof" ? "Certificate fee paid" : "Balance no longer due");
  if (a.done !== null && b.done !== null && b.done > a.done) say("agency", (b.done - a.done) + (b.done - a.done === 1 ? " more agency review" : " more agency reviews") + " complete");
  var added = a.staff.indexOf("?") >= 0 ? [] : b.staff.filter(function(s){ return s !== "-" && s !== "?" && !hasStaff(a.staff, s); });
  // Confirmed: the task is still reported, and now names nobody.
  if (b.staff.join() === "-" && a.staff.length && a.staff.indexOf("-") < 0 && a.staff.indexOf("?") < 0) say("nobody", "No longer assigned to anyone");
  if (added.length) {
    var names = [];
    findings.forEach(function(f){ if (f.staff && added.indexOf(staffCode(f.staff)) >= 0 && names.indexOf(f.staff) < 0) names.push(f.staff); });
    if (names.length) say("assigned", "Assigned to " + names.join(" and ")).staff = added;
  }
  if (to !== "ready") {
    var held = b.rules.filter(function(r){
      var rule = visitRuleOf(r);
      return rule && a.rules.indexOf(r) < 0 && (actionGroupOf(rule.kind) === "waiting" || rule.kind === "verify");
    });
    var why = findings.filter(function(f){ return held.indexOf(visitRuleId(f)) >= 0; }).map(function(f){ return f.explanation; });
    if (why.length) say("held", "Now held: " + why.join("; "));
  }
  if (!out.length && a.words !== b.words && b.words) say("status", searchAllViewName(view) + " status changed to " + visitWords(b.words) + (visitWords(a.words) ? ", from " + visitWords(a.words) : ""));
  return out;
}
function visitWords(words){
  visitWordCode("");
  var out = words.split(";").map(function(w){ var f = w.replace("^", "").split("/"); return _visitWords[f[1] || f[0]] || ""; });
  return out.every(Boolean) ? out.join(", ") : "";
}
// --- More than one state to count from --------------------------------------
function visitStates(text){ return text === undefined ? [""] : String(text).split("|"); }
// The states of several copies as one; undefined when it was in none of them.
function visitAny(states){
  var out = states.filter(function(s, i){ return states.indexOf(s) === i; }).sort();
  // One that is not known says nothing beside one that is, but that it was listed.
  if (out.some(function(s){ return s && s !== VISIT_DOUBT; })) out = out.filter(function(s){ return s !== VISIT_DOUBT; });
  // Too many to keep: also as one never seen before, which always shows.
  if (out.length > VISIT_STATES_MAX) out = [""].concat(out.filter(Boolean).slice(0, VISIT_STATES_MAX - 1));
  return out.length === 1 && !out[0] ? undefined : out.join("|");
}
// What changed since any of these states, each said once.
function visitSince(before, after, findings, view){
  var out = [];
  visitStates(before).forEach(function(was){
    (!was ? [{kind: "new", text: "New in " + searchAllViewName(view)}] : was === after ? [] : visitDiff(was, after, findings, view)).forEach(function(c){
      // Reviews complete since either of two states: the larger count has both.
      var same = out.filter(function(o){ return o.kind === c.kind && (o.text === c.text || c.kind === "agency"); })[0];
      if (!same) out.push(c);
      else if (parseInt(c.text, 10) > parseInt(same.text, 10)) out[out.indexOf(same)] = c;
    });
  });
  return out;
}

// --- Which lists can be compared --------------------------------------------
function visitViews(){
  return REVIEW_TYPES.filter(function(v){ return intelRulesFor(v.track).length && CONFIG.ACTION_CENTER.ON_REQUEST.indexOf(v.report || "main") < 0; });
}
function staffFromTasks(view){ var def = REVIEW_TRACKS[view.track]; return !def.taskList && !!def.tasks; }
function visitSources(view){
  var out = [view.report || "main"];
  intelRulesFor(view.track).forEach(function(r){ r.sources.forEach(function(s){ if (out.indexOf(s) < 0) out.push(s); }); });
  if ((view.issuanceSubs || view.issuanceHere) && out.indexOf("issuance") < 0) out.push("issuance");
  // Who a review is assigned to comes from the task list.
  if (staffFromTasks(view) && out.indexOf("tasks") < 0) out.push("tasks");
  return out;
}
// This load of every list: {view id: {at, via, rules, n: {record: state}}}, or
// {why} for a list that cannot be judged now.
function visitNow(records, ctx){
  var out = {}, loaded = {};
  intelViews(ctx.reports).forEach(function(v){ loaded[v.id] = true; });
  visitViews().forEach(function(v){
    var ids = visitSources(v), bad = !loaded[v.id] || ids.some(function(id){ return intelSourceState(id, ctx) !== "current"; });
    if (v.track === "lu" && !landSourceCurrent(ctx.reports.landuse, ctx.now)) bad = true;
    out[v.id] = bad ? {why: "its data is not current"} : {
      at: ids.map(function(id){ return new Date(ctx.reports[id].at).toISOString(); }).join(","),
      via: ids.map(function(id){ var m = ctx.reports[id]; return shortCode([m.via || "", m.source || "", m.freshness || ""].join("/")); }).join(","),
      rules: visitRulesOf(v, ids), by: VISIT_ORDER, n: {}};
  });
  records.forEach(function(r){
    var by = {}, doubt = identityConflict(r.p);   // listed, but which record it is, is not known
    r.findings.forEach(function(f){ (by[f.destination] = by[f.destination] || []).push(f); });
    Object.keys(by).forEach(function(id){ if (out[id] && out[id].n) out[id].n[r.p.record_id] = doubt ? VISIT_DOUBT : visitState(r.p, reviewTypeDef(id), by[id]); });
  });
  Object.keys(out).forEach(function(id){
    if (out[id].n && Object.keys(out[id].n).length > CONFIG.ACTION_CENTER.CHANGES_MAX_RECORDS) out[id] = {why: "it is too long to compare"};
  });
  return out;
}
function visitRulesOf(view, sources){
  var rules = intelRulesFor(view.track).concat(view.issuanceSubs || view.issuanceHere ? intelRulesFor("iss") : []);
  return VISIT_RULES + "." + shortCode(rules.map(function(r){ return r.id + ":" + (r.version || 1); }).join() + "|" + sources.map(function(id){
    var c = REPORT_SOURCES[id].contract || {}, b = c.bounds || {};
    return [id, c.schema || "", c.scope || "", b.window || "", b.limit || ""].join(":"); }).join());
}
function visitOlder(before, now){
  var then = before.at.split(",");
  return now.at.split(",").some(function(at, i){ return at < (then[i] || ""); });
}
// Kept by a later version of the dashboard: not this page's to change.
function visitNewer(before, now){ return before.rules !== now.rules && (before.by || 0) > (now.by || 0); }
// Why `now` cannot be compared with `before`, or "".
function visitApart(before, now){
  if (!now || !now.n) return now ? now.why : "it is not loaded";
  if (!before) return "";
  // Another window of this computer may have taken in, or marked, a later load.
  if (visitOlder(before, now)) return "this window has older data; choose Refresh Data";
  if (visitNewer(before, now)) return "a newer version of the dashboard keeps its last check";
  if (before.rules !== now.rules) return "the dashboard now reads it another way";
  if (before.via !== now.via) return "its data came from another source than before";
  if (before.odd) return "the load before was very different";
  return visitPopulation(before, now);
}
// Every report said it is whole, and still the list is not believable as the
// same work moved on: nothing left of a list, half of a long one gone or a
// long one doubled, or most of a long one replaced within days. That may be
// right, so it is said and the person decides (Count These Lists From Now);
// it is never read as work that was finished or arrived.
function visitPopulation(before, now){
  var ids = Object.keys(before.n), was = ids.length, is = Object.keys(now.n).length;
  if (!is && was >= CONFIG.ACTION_CENTER.CHANGES_EMPTY) return "it is empty now and had " + was + " records";
  if (was >= 20 && is * 2 <= was) return "it is much shorter than before";
  if (is >= 40 && is > was * 2) return "it is much longer than before";
  if (was >= 20 && Date.parse(now.at.split(",")[0]) - Date.parse(before.seen || "") < CONFIG.ACTION_CENTER.CHANGES_REPLACED_DAYS * 864e5 &&
      ids.filter(function(id){ return now.n[id] !== undefined; }).length * 2 < was) return "most of its records are others than before";
  return "";
}

// --- The copies on this computer --------------------------------------------
function visitEmpty(){ return {v: VISIT_VERSION, ack: {}, prev: {}, cur: {}}; }
// Anything unreadable, of another version or too old starts again: a copy is a
// convenience, and the only honest answer to a damaged one is a new start.
// A time more than ten minutes ahead of this computer's clock was written by one
// that is wrong: it counts as now, and what was kept with it stays (7.95).
function visitClean(value, now){
  var out = visitEmpty(), ahead = now.getTime() + 6e5;
  function time(t){ return Date.parse(t) > ahead ? now.toISOString() : t; }
  if (!value || typeof value !== "object" || value.v !== VISIT_VERSION) return out;
  ["ack", "prev", "cur"].forEach(function(part){
    var from = value[part];
    if (!from || typeof from !== "object" || Array.isArray(from)) return;
    visitViews().forEach(function(v){
      var c = Object.prototype.hasOwnProperty.call(from, v.id) ? from[v.id] : null, seen = c && Date.parse(c.seen);
      if (!c || typeof c.at !== "string" || typeof c.via !== "string" || typeof c.rules !== "string" || !c.n || typeof c.n !== "object" || Array.isArray(c.n)) return;
      if (isNaN(seen) || now.getTime() - seen > CONFIG.ACTION_CENTER.CHANGES_MAX_DAYS * 864e5) return;
      var ids = Object.keys(c.n);
      if (ids.length > CONFIG.ACTION_CENTER.CHANGES_MAX_RECORDS || ids.some(function(id){ return typeof c.n[id] !== "string" || !c.n[id] || c.n[id].length > 600 * VISIT_STATES_MAX; })) return;
      out[part][v.id] = {at: c.at.split(",").map(time).join(","), via: c.via, rules: c.rules, by: Number(c.by) || 0, seen: time(c.seen), n: Object.assign(Object.create(null), c.n)};
      if (c.odd === true) out[part][v.id].odd = true;
    });
  });
  return out;
}
function visitRead(now){
  var raw = null;
  try { raw = localStorage.getItem(VISIT_KEY); } catch (e) { return VISIT.data || visitEmpty(); }
  // This page's own, which could not be kept, until another window keeps some:
  // those are the ones to go on from, and what was marked here shows again.
  if (!VISIT.saved && VISIT.data) {
    if (raw === VISIT.raw) return VISIT.data;
    VISIT.saved = true;
    if (VISIT.unkept) VISIT.notes.refused = "Another window saved its marks. The ones made here could not be saved, so those records show again.";
  }
  if (VISIT.data && raw === VISIT.raw) return VISIT.data;     // another tab may have marked it since
  var value = null;
  try { value = JSON.parse(raw || "null"); } catch (e) {}
  VISIT.raw = raw;
  VISIT.data = visitClean(value, now);
  // Said on the page: the changes before that are gone, and why.
  if (raw) visitLost(value, VISIT.data, now);
  return VISIT.data;
}
function visitLost(value, clean, now){
  var ack = value && typeof value === "object" && value.v === VISIT_VERSION && value.ack && typeof value.ack === "object" ? value.ack : null;
  if (!ack) { VISIT.notes.damaged = "The last check could not be read, so every list starts again."; return; }
  Object.keys(ack).forEach(function(id){
    if (clean.ack[id] || !visitViews().some(function(v){ return v.id === id; })) return;
    if (now.getTime() - Date.parse((ack[id] || {}).seen) > CONFIG.ACTION_CENTER.CHANGES_MAX_DAYS * 864e5)
      VISIT.notes.expired = "The last check was more than " + CONFIG.ACTION_CENTER.CHANGES_MAX_DAYS + " days ago, so it starts again.";
    else VISIT.notes.damaged = "Part of the last check could not be read, so those lists start again.";
  });
}
// Without room for all three copies, the load before this one is given up first.
function visitWrite(data){
  VISIT.data = data;
  VISIT.saved = [data, Object.assign({}, data, {prev: {}})].some(function(d){
    try {
      var raw = JSON.stringify(d);
      localStorage.setItem(VISIT_KEY, raw);
      VISIT.raw = raw; VISIT.data = d;
      return true;
    } catch (e) { return false; }
  });
  if (VISIT.saved) VISIT.unkept = false;           // whatever was marked is in the copy just kept
}
// Reads, changes and writes the copies with no other window of this computer
// in between (Web Locks). Every change starts from what is kept at that
// moment, never from what this window read earlier. Without the lock (an old
// browser) it runs at once; the checks in visitMark and visitUndo still hold.
function visitLocked(work, done){
  var locks = typeof navigator !== "undefined" && navigator.locks;
  if (!locks || !locks.request || !locks.query) { try { work(); } finally { if (done) done(); } return; }
  var ran = false;
  function run(){ if (!ran) { ran = true; work(); } }
  locks.request(VISIT_KEY, function(){
    return visitArrived(locks).then(function(turn){ run(); return visitAnnounce(locks, turn + 1); });
  }).catch(function(){ run(); }).then(function(){ if (done) done(); });
}
// The lock reaches the next window some milliseconds before what the last one
// saved does (measured in Chromium, 7.96), and a change would be made on old
// copies. So each turn is numbered: its number is saved after the copies, and
// the window holds a lock with that number in its name. The next one waits until
// it can read the highest number held. Two seconds is no lag any more (the
// browser's data was cleared): it goes on with what it has.
var VISIT_TURN = VISIT_KEY + "-turn", visitTurnEnd = null;
function visitTurnRead(){ try { return Number(localStorage.getItem(VISIT_TURN)) || 0; } catch(e) { return 0; } }
function visitArrived(locks){
  return locks.query().then(function(all){
    var last = all.held.reduce(function(n, l){ return l.name.indexOf(VISIT_TURN + "-") ? n : Math.max(n, Number(l.name.slice(VISIT_TURN.length + 1)) || 0); }, 0);
    return new Promise(function(go){
      var late = false;
      // One timer for the end, not a count of looks: a hidden window's are slow.
      (function look(){ if (late || visitTurnRead() >= last) go(Math.max(last, visitTurnRead())); else setTimeout(look, 5); })();
      setTimeout(function(){ late = true; }, 2000);
    });
  });
}
function visitAnnounce(locks, turn){
  try { localStorage.setItem(VISIT_TURN, String(turn)); } catch(e) { return; }    // nothing could be saved
  return new Promise(function(held){
    locks.request(VISIT_TURN + "-" + turn, function(){
      if (visitTurnEnd) visitTurnEnd();
      held();
      return new Promise(function(end){ visitTurnEnd = end; });
    }).catch(held);
  });
}
// `was` with what `is` first says of it; `is` is one state, `was` may be several.
function visitLearned(was, is){
  return was.indexOf("|") < 0 ? visitLearnedOne(was, is) : visitAny(visitStates(was).map(function(s){ return visitLearnedOne(s, is); }));
}
function visitLearnedOne(was, is){
  if (is === undefined || is === VISIT_DOUBT || was === is) return was;
  if (was === VISIT_DOUBT) return is;
  var a = was.split("~"), b = is.split("~");
  if (a.length < 3 || b.length < 3) return was;    // not a state this page wrote
  if (a[2].split(",").indexOf("?") >= 0 && b[2].split(",").indexOf("?") < 0) a[2] = b[2];
  if (!a[4] && b[4]) a[4] = b[4];
  return a.join("~");
}
// The state a mark leaves: `now`, but for what `now` does not know. That was on
// no page, so what was known before (one state or several) goes on counting (7.95).
function visitCarry(was, now){
  if (was === undefined || now === undefined) return now;
  if (now === VISIT_DOUBT) return visitAny(visitStates(was).filter(Boolean)) || now;    // that it is new here was on the page
  return visitAny(visitStates(was).map(function(s){
    if (!s || s === VISIT_DOUBT) return now;
    var a = visitParts(s), b = visitParts(now), f = now.split("~");
    if (visitGroup(b) === "unchecked") return visitGroup(a) === "unchecked" ? now : s;
    if (b.staff.indexOf("?") >= 0 && a.staff.length && a.staff.indexOf("?") < 0)
      f[2] = a.staff.concat(b.staff).filter(function(c, i, all){ return c !== "?" && (c !== "-" || b.staff.length < 2) && all.indexOf(c) === i; }).sort().join(",");
    if (f.length > 4 && !b.money) f[4] = a.money;
    return f.join("~");
  }));
}
// Takes this load in. Pure: returns new copies, and whether anything moved.
function visitTake(data, now, when){
  var out = {v: VISIT_VERSION, ack: Object.assign({}, data.ack), prev: Object.assign({}, data.prev), cur: Object.assign({}, data.cur)}, moved = false, again = [], made = [], learned = false;
  Object.keys(now).forEach(function(id){
    var c = now[id];
    // What a later version keeps stays as it is, whole, until the person says so (visitRestart).
    if (!c.n || ["ack", "prev", "cur"].some(function(part){ return out[part][id] && visitNewer(out[part][id], c); })) return;
    var copy = visitCopy(c, when);
    // Other rules: nothing before can be compared, so the list starts again.
    // An older window (before an update) never clears what a newer one keeps.
    ["ack", "prev", "cur"].forEach(function(part){
      if (!out[part][id] || out[part][id].rules === c.rules || visitOlder(out[part][id], c)) return;
      if (part === "ack") again.push(id);
      delete out[part][id]; moved = true;
    });
    if (!out.ack[id]) { out.ack[id] = copy; made.push(id); moved = true; }
    // What was not known then (which record, who has it) counts from the first
    // load that says it.
    var known = visitOlder(out.ack[id], c) ? [] : Object.keys(out.ack[id].n).filter(function(r){ return visitLearned(out.ack[id].n[r], c.n[r]) !== out.ack[id].n[r]; });
    if (known.length) {
      out.ack[id] = Object.assign({}, out.ack[id], {n: Object.assign(Object.create(null), out.ack[id].n)});
      known.forEach(function(r){ out.ack[id].n[r] = visitLearned(out.ack[id].n[r], c.n[r]); });
      moved = learned = true;
    }
    // A sudden change of the list is withheld when it is compared; the load
    // before moves on all the same, or it would stay behind for good. Such a
    // load is `odd`: the next one is not compared with it either.
    var last = out.cur[id], sudden = last ? visitPopulation(last, c) : "", why = last ? visitApart(Object.assign({}, last, {odd: false}), c) : "";
    if (sudden) copy = Object.assign({}, copy, {odd: true});
    if (!last) { out.cur[id] = copy; moved = true; }
    else if (last.at !== c.at && (!why || why === sudden)) { out.prev[id] = out.cur[id]; out.cur[id] = copy; moved = true; }
  });
  return {data: out, moved: moved, again: again, made: made, learned: learned};
}

// --- The last check on every computer (D-136) -------------------------------
// Where the settings name a folder (last_check_folder), `ack` is also kept in
// this person's file there; the server knows whose. `prev` and `cur` stay
// here. This computer's copy always works alone, and a folder that is off or
// away changes nothing but that.
//
// Nothing may be hidden that this person did not mark; showing a record again
// is allowed. So where the file and this computer differ:
//
// - `id` names the file, new whenever one is made. Only a copy that came from
//   this very file (visitSharedNote: id and rev) says what was changed here;
//   then a mark, or one taken back, counts for the state it was made on, and a
//   state that the other side added stays (visitMerge).
// - Otherwise the record keeps the states of both (visitAny) and shows what
//   changed since either: changed on both sides, first use, a list that started
//   again here (`fresh`), or one changed here (`dirty`) from a copy no longer at
//   hand, or a save of this computer's with no answer yet (`sent`): what the
//   file has may be its own. A new computer's first load is no check of anybody.
//
// No clock and no order of the computers decides between two states (7.95; until then one
// state was chosen of the two, and the changes since the other could be lost).
// A record or a state that is not of the form the file may hold stays here.
//
// Lists read by other rules (a computer not updated yet) are kept in the file
// and never compared.
var VISIT_REV_KEY = "permit-dash-visit-2-shared";
var SHARE = {state: "", rec: null, rev: "", base: null, busy: false, again: false, at: 0};
function visitSharedNote(){
  var rec = SHARE.rec;
  if (VISIT.saved) try { rec = JSON.parse(localStorage.getItem(VISIT_REV_KEY) || "null"); } catch (e) { rec = null; }
  SHARE.rec = rec;                                 // cleared in the browser is cleared here
  return rec && typeof rec.id === "string" && typeof rec.rev === "string" && Array.isArray(rec.fresh) ? rec : {id: "", rev: "", fresh: [], dirty: false, sent: ""};
}
// What the file had when this computer last went on with it. Its rev is that of
// its content, and a mark taken back brings the same one again, so each save
// of a window here leaves a new value, too.
var VISIT_SAVES_KEY = VISIT_REV_KEY + "-saves";
function visitSharedAt(){
  var saves = "";
  try { saves = localStorage.getItem(VISIT_SAVES_KEY) || ""; } catch (e) {}
  return saves + "/" + visitSharedNote().rev;
}
function visitSharedKeep(rec){
  SHARE.rec = rec;
  if (VISIT.saved) try { localStorage.setItem(VISIT_REV_KEY, JSON.stringify(rec)); } catch (e) { try { localStorage.removeItem(VISIT_REV_KEY); } catch (e2) {} }
}
function visitSharedRefused(sent){
  var rec = visitSharedNote();
  if (rec.sent === sent.sent && rec.sent !== "?") visitSharedKeep(Object.assign({}, rec, {sent: ""}));
}
// Before the copies here change on their own: `fresh` started again, `dirty`
// was marked or learned. Without a file there is nothing to note.
function visitSharedChanged(fresh, dirty){
  var rec = visitSharedNote();
  if (!rec.id || !fresh.length && (!dirty || rec.dirty)) return;
  visitSharedKeep({id: rec.id, rev: rec.rev, sent: rec.sent || "", dirty: rec.dirty || !!dirty, fresh: rec.fresh.concat(fresh.filter(function(id){ return rec.fresh.indexOf(id) < 0; }))});
}
function visitSame(a, b){
  var x = Object.keys(a.n);
  return a.at === b.at && a.via === b.via && a.rules === b.rules && a.by === b.by && a.seen === b.seen && x.length === Object.keys(b.n).length &&
    x.every(function(id){ return a.n[id] === b.n[id]; });
}
// The states two sides have of a record that both had as `base`, or no base: a
// state that one side let go (marked) is gone, one that a side added stays.
function visitMerge(mine, file, base){
  var out = mine.concat(file).filter(function(s){ return !base || base.indexOf(s) < 0 || mine.indexOf(s) >= 0 && file.indexOf(s) >= 0; });
  return visitAny(out.length ? out : mine.concat(file));     // each let go what the other kept: both stay
}
// here, there: {view id: copy}. m: {line: from this very file, fresh, dirty,
// base: the copy both started from, or null}. Gives what both sides then have.
// Pure.
function visitJoin(here, there, m){
  var out = {};
  Object.keys(Object.assign({}, here, there)).forEach(function(id){
    var l = here[id], s = there[id];
    if (!l || !s || visitSame(l, s)) { out[id] = s || l; return; }
    var known = m.line && m.fresh.indexOf(id) < 0, b = known && m.base ? m.base[id] : null;
    if (b ? visitSame(l, b) : known && !m.dirty) { out[id] = s; return; }
    if (b && (visitSame(s, b) || l.via !== b.via || s.via !== b.via)) { out[id] = visitSame(s, b) ? l : s; return; }    // counted from now on one of them
    var n = Object.create(null), then = s.at.split(","), at = l.at.split(",");
    Object.keys(Object.assign({}, l.n, s.n)).forEach(function(r){
      var mine = l.n[r], file = s.n[r], v = mine === file ? mine : visitMerge(visitStates(mine), visitStates(file), b && visitStates(b.n[r]));
      if (v !== undefined) n[r] = v;
    });
    // As new as both: a window with older data compares nothing before a refresh.
    out[id] = {at: at.length !== then.length ? s.at : at.map(function(t, i){ return t > then[i] ? t : then[i]; }).join(","), via: s.via, rules: s.rules, by: s.by,
      seen: b && s.seen === b.seen ? l.seen : b || s.seen > l.seen ? s.seen : l.seen, n: n};
  });
  return out;
}
// What the file may hold of a record; the server refuses anything else.
function visitSharable(id, state){
  var all = visitStates(state), known = all.filter(Boolean);
  return VISIT_RECORD.test(id) && known.length > 0 && all.length <= VISIT_STATES_MAX && all.length - known.length <= (all[0] ? 0 : 1) &&
    known.every(function(s){ return s === VISIT_DOUBT || s.length <= 600 && VISIT_STATE.test(s); });
}
// One round with the file's answer. Pure: what to keep here, what the file has
// then, what to note about it, and what to send (or null).
function visitRound(a, ack, rec, mem, now){
  var got = visitFromShared(a.lists, now), line = !!a.id && rec.id === a.id, mine = {}, apart = {}, only = {};
  Object.keys(ack).forEach(function(id){
    var view = reviewTypeDef(id), c = ack[id];
    // Another version of the dashboard keeps lists here, too: this page neither
    // sends nor replaces them, and that version joins them as new to the file.
    if (c.rules !== visitRulesOf(view, visitSources(view))) { apart[id] = c; return; }
    var own = Object.keys(c.n).filter(function(r){ return !visitSharable(r, c.n[r]); });
    if (own.length) {
      only[id] = {};
      c = Object.assign({}, c, {n: Object.assign(Object.create(null), c.n)});
      own.forEach(function(r){ only[id][r] = c.n[r]; delete c.n[r]; });
    }
    mine[id] = c;
  });
  var there = visitJoin(mine, got.ack, {line: line, fresh: rec.fresh, dirty: rec.dirty,
    base: !line ? null : rec.rev === a.rev ? got.ack : !rec.sent && mem.base && mem.rev === rec.rev ? mem.base : null}), here = Object.assign({}, there, apart);
  // Together too long to keep: each side keeps its own, and neither loses anything.
  var long = Object.keys(there).filter(function(id){ return mine[id] && got.ack[id] && Object.keys(there[id].n).length + Object.keys(only[id] || {}).length > CONFIG.ACTION_CENTER.CHANGES_MAX_RECORDS; });
  long.forEach(function(id){ there[id] = got.ack[id]; here[id] = mine[id]; });
  Object.keys(only).forEach(function(id){ here[id] = Object.assign({}, here[id], {n: Object.assign(Object.create(null), here[id].n, only[id])}); });
  var send = Object.keys(there).some(function(id){ return !got.ack[id] || !visitSame(there[id], got.ack[id]); });
  // An earlier save that may still arrive, as the file has not changed since.
  var waits = rec.rev === a.rev && rec.sent ? "?" : "";
  return {ack: here, there: there, base: got.ack, rec: {id: a.id, rev: a.rev, fresh: Object.keys(apart).concat(long), dirty: send, sent: waits || (send ? String(Math.random()) : "")},
    send: send ? {rev: a.rev, lists: visitToShared(there, got.other)} : null};
}
// The file's lists: `ack`, those this dashboard can compare, and `other`, of
// those it cannot the one of the latest version per list.
function visitFromShared(lists, now){
  var ack = {}, other = {};
  (Array.isArray(lists) ? lists : []).forEach(function(c){
    var view = c && visitViews().filter(function(v){ return v.id === c.view; })[0];
    if (view && c.rules === visitRulesOf(view, visitSources(view))) ack[c.view] = c;
    else if (c && now.getTime() - Date.parse(c.seen) < CONFIG.ACTION_CENTER.CHANGES_MAX_DAYS * 864e5 &&
             (!other[c.view] || other[c.view].by < c.by || other[c.view].by === c.by && other[c.view].seen < c.seen)) other[c.view] = c;
  });
  return {ack: visitClean({v: VISIT_VERSION, ack: ack}, now).ack, other: Object.keys(other).map(function(k){ return other[k]; })};
}
function visitToShared(ack, other){
  return Object.keys(ack).map(function(id){ var c = ack[id]; return {view: id, at: c.at, via: c.via, rules: c.rules, by: c.by, seen: c.seen, n: c.n}; }).concat(other);
}
// Reads the file, joins it with what is kept here, and saves what is new.
// One at a time; a change made meanwhile goes in the next round.
function visitShare(){
  if (SHARE.state === "off" || typeof fetch !== "function" || window.location.protocol === "file:") return;
  if (SHARE.busy) { SHARE.again = true; return; }
  SHARE.busy = true; SHARE.again = false; SHARE.at = Date.now();
  var drew = false;
  function ask(body){
    var controller = new AbortController(), timer = setTimeout(function(){ controller.abort(); }, 20000);
    var options = {method: body ? "POST" : "GET", cache: "no-store", mode: "same-origin", redirect: "error",
      headers: {"X-Permit-Dashboard": "last-check"}, signal: controller.signal};
    if (body) { options.headers["Content-Type"] = "application/json"; options.body = JSON.stringify(body); }
    return fetch("/last_check.json", options).then(function(r){
      return r.status === 409 ? {state: "changed"} : r.ok ? r.json() : r.status === 404 ? {state: "off"} : {state: "away"};
    }).then(function(a){ clearTimeout(timer); return a; }, function(){ clearTimeout(timer); return {state: "away"}; });
  }
  function round(left){
    var noted = visitSharedAt(), old = false;
    return ask().then(function(a){
      if (a.state !== "ok") return a.state === "off" ? "off" : "away";
      return new Promise(function(done){
        var step = null;
        visitLocked(function(){ try { take(); } catch (e) { step = null; } }, function(){
          if (old) { done(left ? round(left - 1) : "away"); return; }
          if (!step) { done("away"); return; }        // never without an answer
          if (!step.send) { done("on"); return; }
          send();
        });
        function take(){
          // Another window went on with the file while this one asked (an Undo,
          // say): this answer may be older than that, so it asks again (7.96).
          old = visitSharedAt() !== noted;
          if (old) return;
          var now = new Date(), data = visitRead(now);
          step = visitRound(a, data.ack, visitSharedNote(), {rev: SHARE.rev, base: SHARE.base}, now);
          if (Object.keys(step.ack).some(function(id){ return !data.ack[id] || !visitSame(step.ack[id], data.ack[id]); })) {
            visitWrite(Object.assign({}, data, {ack: step.ack}));
            VISIT.first = false; drew = true;
          }
          visitSharedKeep(step.rec);
          SHARE.rev = a.rev; SHARE.base = step.base;
        }
        function send(){
          ask(step.send).then(function(b){
            if (b.state === "changed") {
              // Refused, so what the file has is certainly not ours.
              visitLocked(function(){ visitSharedRefused(step.rec); }, function(){ done(left ? round(left - 1) : "away"); });
              return;
            }
            if (b.state !== "ok") { done("away"); return; }
            visitLocked(function(){
              try { localStorage.setItem(VISIT_SAVES_KEY, String(Math.random())); } catch (e) {}
              // Another window may have gone on with a later copy meanwhile.
              var rec = visitSharedNote();
              if (rec.rev !== a.rev || rec.id !== a.id) return;
              var ack = visitRead(new Date()).ack;
              visitSharedKeep({id: b.id, rev: b.rev, fresh: rec.fresh, sent: "",
                dirty: Object.keys(ack).some(function(id){ return !step.ack[id] || !visitSame(ack[id], step.ack[id]); })});
              SHARE.rev = b.rev; SHARE.base = step.there;
            }, function(){ done("on"); });
          });
        }
      });
    });
  }
  round(3).catch(function(){ return "away"; }).then(function(state){
    var said = SHARE.state === "away";
    SHARE.state = state; SHARE.busy = false;
    if (drew || said !== (state === "away")) renderActions();
    if (SHARE.again && state === "on") visitShare();
  });
}
// Back at this window: another computer may have marked something since.
function visitShareAgain(){ if (actionsOpen() && Date.now() - SHARE.at > 60000) visitShare(); }

// --- The changes (pure) -----------------------------------------------------
// base: {view id: copy}. listed(id, viewId): is it in that list, whatever the
// rules say. One row a record; the list it changed most in is where it opens.
function visitChanges(records, now, base, listed){
  var byId = new Map(), out = {rows: [], apart: [], compared: 0, since: null}, best = new Map(), present = new Set();
  records.forEach(function(r){ byId.set(r.p.record_id, r); });
  var ready = visitViews().filter(function(v){
    var c = now[v.id], b = base[v.id], why = visitApart(b, c);
    if (why) { out.apart.push({view: v, why: why}); return false; }
    if (!b) return false;
    out.compared++;
    if (!out.since || b.seen < out.since) out.since = b.seen;
    return true;
  });
  Object.keys(now).forEach(function(id){ if (now[id].n) Object.keys(now[id].n).forEach(function(r){ present.add(r); }); });
  function add(id, view, list, before){
    if (!best.has(id)) best.set(id, []);
    best.get(id).push({view: view, changes: list, staffBefore: visitStates(before).reduce(function(all, s){ return all.concat(visitParts(s).staff); }, [])});
  }
  ready.forEach(function(v){
    var was = base[v.id].n, is = now[v.id].n;
    Object.keys(is).forEach(function(id){
      var r = byId.get(id), mine = r ? r.findings.filter(function(f){ return f.destination === v.id; }) : [];
      if (was[id] !== is[id]) { var d = visitSince(was[id], is[id], mine, v); if (d.length) add(id, v, d, was[id]); }
    });
    Object.keys(was).forEach(function(id){
      // In another list now, or here without advice: not gone.
      if (is[id] === undefined && !present.has(id) && !listed(id, v.id)) add(id, v, [{kind: "gone", text: "No longer in " + searchAllViewName(v)}], was[id]);
    });
  });
  best.forEach(function(parts, id){ out.rows.push(changeRow(id, parts, byId.get(id) || null)); });
  return out;
}
// One record's changes in these lists: the most useful first, each said once.
function changeRow(id, parts, record){
  var changes = [];
  parts.forEach(function(p){ p.changes.forEach(function(c){
    if (!changes.some(function(o){ return o.text === c.text && o.kind === c.kind; })) changes.push(Object.assign({view: p.view}, c));
  }); });
  changes.sort(function(a, b){ return changeRank(a.kind) - changeRank(b.kind); });
  return {id: id, record: record, parts: parts, changes: changes, kind: changes[0].kind, view: changes[0].view, views: parts.map(function(p){ return p.view.id; })};
}
function visitListed(id, viewId){
  var p = STATE.byId && STATE.byId.get(id), v = reviewTypeDef(viewId);
  return !!p && searchAllViewsFor(permitMembershipRow(p), p, [v]).length > 0;
}

// The changes of this redraw, against the choice of "Compared With".
function actionChangesNow(snap){
  var now = new Date(), taken = VISIT.taken;
  if (!taken || taken.snap !== snap) {
    // Said while that load was on the page; of a start, until all lists are here.
    if (taken) VISIT.notes = VISIT.first && VISIT.notes.again ? {again: VISIT.notes.again} : {};
    var is = visitNow(snap.records, snap.ctx), before = visitRead(now), step = visitTake(before, is, now);
    if (step.again.length) VISIT.notes.again = "Started again after an update of the dashboard: " + step.again.map(function(id){ return searchAllViewName(reviewTypeDef(id)); }).join(", ") + ".";
    if (!Object.keys(before.ack).length) try {
      if (localStorage.getItem(VISIT_KEY_BEFORE)) VISIT.notes.again = "Started again after an update of the dashboard.";
    } catch (e) {}
    if (step.moved) {
      // The lists of a first load arrive one by one, and none has a load before it.
      VISIT.first = (VISIT.first || !Object.keys(before.ack).length) && !Object.keys(step.data.prev).length;
      VISIT.undo = null;
      // Noted before the copies change: a stop in between only shows more.
      visitSharedChanged(step.made, step.learned);
      VISIT.data = step.data;                          // drawn now; kept when no other window writes
      visitLocked(function(){
        var again = visitTake(visitRead(new Date()), is, now);
        visitSharedChanged(again.made, again.learned);
        if (again.moved || VISIT.data === step.data) visitWrite(again.data);
      });
    }
    taken = VISIT.taken = {snap: snap, now: is, result: {}};
    visitShare();
  }
  var data = visitRead(now), part = ACT.f.since === "prev" ? "prev" : "ack", was = taken.result[part];
  if (was && was.data === data[part]) return was;
  return (taken.result[part] = Object.assign(visitChanges(snap.records, taken.now, data[part], visitListed), {data: data[part]}));
}

// The rows a choice lists. Only the lists where the work is, or was, this
// person's count: another reviewer's approval is no change of mine. Work that
// left my name shows as assigned to others.
function actionChangeRows(changes, x, records){
  var words = searchWords(collapse(x.q)), departments = x.scope === "department" ? actionDepartments(records, x.me) : {};
  var who = x.scope === "mine" ? x.me : x.scope === "all" && x.staff !== UNASSIGNED_STAFF && x.staff !== UNREPORTED_STAFF ? x.staff : "";
  var kinds = {}, rows = [], total = 0;
  changes.rows.forEach(function(c){
    if (x.scope === "mine" && !x.me) return;
    var all = c.record ? c.record.findings : [], p = c.record ? c.record.p : STATE.byId && STATE.byId.get(c.id) || null;
    var mine = all.filter(function(f){ return actionFindingPasses(f, x, departments); });
    var parts = c.parts.filter(function(part){
      return mine.some(function(f){ return f.destination === part.view.id; }) ||
        (!x.view || part.view.id === x.view) && (who ? isTeamName(who) && REVIEW_TRACKS[part.view.track].team === who || hasStaff(part.staffBefore, staffCode(who)) : x.scope === "all" && !x.staff);
    }).map(function(part){
      return !who ? part : Object.assign({}, part, {changes: part.changes.map(function(o){
        return o.kind === "assigned" && !hasStaff(o.staff, staffCode(who)) ? Object.assign({}, o, {kind: "left"}) : o; })});
    });
    if (!parts.length) return;
    c = changeRow(c.id, parts, c.record);
    if (!mine.length) mine = all;
    var priority = mine.reduce(function(best, f){ return Math.min(best, f.priority); }, 3);
    if (x.priority && (!mine.length || String(priority) !== String(x.priority))) return;
    if (words.length && !textHasWords(collapse(c.id + " " + (p && p.address || "")), words)) return;
    total++;
    // Under each kind of change it had, once (R6); the row stays one.
    var had = {};
    c.changes.forEach(function(o){ if (!had[o.kind]) { had[o.kind] = true; kinds[o.kind] = (kinds[o.kind] || 0) + 1; } });
    if (x.kind && !had[x.kind]) return;
    var main = mine.filter(function(f){ return f.destination === c.view.id; })[0] || mine[0] || null;
    rows.push({p: p, id: c.id, main: main, others: [], priority: priority, days: main ? main.days : null, late: false, change: c});
  });
  rows.sort(function(a, b){ return changeRank(a.change.kind) - changeRank(b.change.kind) || a.priority - b.priority || (a.id < b.id ? -1 : 1); });
  return {rows: rows, kinds: kinds, total: total};
}

// Marks what is shown as seen; every compared list, when no choice narrows it,
// so those lists then count from now. It starts from the copies kept at this
// moment. A list that cannot be compared keeps its copy, and one another
// window has read or marked later is refused, record by record or whole (R4).
//
// `shown` is the copy the page had drawn when the person chose to mark. A record
// that counts from something else by now (another window took a mark back, or
// another computer's check came in) shows changes nobody saw here: it stays (7.95).
var VISIT_REFUSED = "This list has changed in another window. Choose Refresh Data before marking these records as seen.";
function visitMark(rows, whole, when, shown){
  var data = visitRead(when), out = {v: VISIT_VERSION, ack: Object.assign({}, data.ack), prev: data.prev, cur: data.cur}, now = VISIT.taken.now, undo = {}, refused = false, other = Object.create(null);
  function open(id){
    if (!out.ack[id] || !now[id] || !now[id].n) return false;
    if (visitOlder(out.ack[id], now[id])) { refused = true; return false; }
    return out.ack[id].rules === now[id].rules;
  }
  // Not in the list, with no line that says so: it is in another list now, which
  // counts it from this mark on or did before, or it stays in this copy.
  var lists = whole ? Object.keys(now).filter(function(id){ return open(id) && !visitApart(out.ack[id], now[id]) &&
    (!shown || shown[id] && !visitApart(shown[id], now[id])); }) : [];     // named as not compared when it was chosen: nothing of it was shown
  function leaves(id, r){
    return rows.some(function(c){ return c.id === r && c.change.views.indexOf(id) >= 0; }) ||
      Object.keys(now).some(function(o){ return o !== id && now[o].n && now[o].n[r] !== undefined && (lists.indexOf(o) >= 0 || data.ack[o] && data.ack[o].n[r] !== undefined); });
  }
  function mark(id, ids, seen){
    var was = data.ack[id], n = Object.assign(Object.create(null), out.ack[id].n), u = undo[id] = undo[id] || {rules: was.rules, seen: [was.seen, seen || was.seen], n: Object.create(null)}, left = false;
    ids.forEach(function(r){
      if (n[r] === now[id].n[r]) return;
      if (shown && (!shown[id] || shown[id].n[r] !== n[r])) { other[r] = left = true; return; }
      var v = visitCarry(n[r], now[id].n[r]);
      if (v === n[r] || v === undefined && !leaves(id, r)) return;
      u.n[r] = [n[r], v];
      if (v === undefined) delete n[r]; else n[r] = v;
    });
    if (!Object.keys(u.n).length && (left || !seen)) { delete undo[id]; return; }
    if (left) u.seen[1] = seen = was.seen;         // not all of it was seen now
    out.ack[id] = Object.assign({}, was, {at: now[id].at, seen: seen || was.seen, n: n});
  }
  if (whole) lists.forEach(function(id){
    mark(id, Object.keys(Object.assign({}, out.ack[id].n, now[id].n)), when.toISOString());
  });
  else rows.forEach(function(r){ r.change.views.forEach(function(id){ if (open(id)) mark(id, [r.id]); }); });
  var kept = Object.keys(other).length;
  VISIT.notes.refused = refused ? VISIT_REFUSED : kept ? fmtCount(kept) + (kept === 1 ? " record" : " records") + " changed in another window while you marked, and " + (kept === 1 ? "stays" : "stay") + " listed." : "";
  if (!Object.keys(undo).length) return;
  VISIT.undo = undo;
  visitSharedChanged([], true);
  visitWrite(out);
  VISIT.unkept = !VISIT.saved;                     // marks only this page has
}
function visitCopy(c, when){ return {at: c.at, via: c.via, rules: c.rules, by: c.by || 0, seen: when.toISOString(), n: c.n}; }
// The lists that have current data and still cannot be compared (another source,
// far fewer records) count from now, because the person says so.
function visitRestarts(data, now){
  return Object.keys(now).filter(function(id){ return now[id].n && data.ack[id] && visitApart(data.ack[id], now[id]) && !visitOlder(data.ack[id], now[id]); });
}
// `shown` is what the page had drawn when the person chose it: the lists it
// named (restart), its load (taken) and its last check (base). If anything of
// that is another by now, nothing starts again and it is said (7.96). With both
// the same, the lists are, too: they follow from them (visitRestarts).
function visitRestart(when, shown){
  var data = visitRead(when), now = VISIT.taken.now, out = {v: VISIT_VERSION, ack: Object.assign({}, data.ack), prev: Object.assign({}, data.prev), cur: Object.assign({}, data.cur)};
  var ids = shown.restart, base = shown.base || {};
  if (!ids.length || VISIT.taken !== shown.taken ||
      Object.keys(Object.assign({}, base, data.ack)).some(function(id){ return !base[id] || !data.ack[id] || !visitSame(base[id], data.ack[id]); })) {
    VISIT.notes.refused = "New information arrived before the comparison could be reset. Review the affected lists and try again.";
    return;
  }
  ids.forEach(function(id){
    out.ack[id] = visitCopy(now[id], when);
    // Another window may have a later load of it.
    if (!out.cur[id] || !visitOlder(out.cur[id], now[id])) { out.cur[id] = out.ack[id]; delete out.prev[id]; }
    // Marks in the other lists can still be taken back.
    if (VISIT.undo) delete VISIT.undo[id];
  });
  if (VISIT.undo && !Object.keys(VISIT.undo).length) VISIT.undo = null;
  VISIT.notes.refused = "";
  visitSharedChanged([], true);
  visitWrite(out);
}
// Takes back this window's own last marking, and only the records it marked
// that nobody has marked again since: another window's marks stay (R4).
// The state a mark left, or that state with the person found out since.
function visitStillMarked(left, now){
  if (left === now) return true;
  if (!left || !now || left === VISIT_DOUBT || now === VISIT_DOUBT) return false;
  var a = left.split("~"), b = now.split("~");
  return a.every(function(part, i){ return part === b[i] || i === 2 && part.split(",").indexOf("?") >= 0 || i === 4 && !part; });
}
// `shown`: the marking whose Undo was on the page, if it is not the last one.
function visitUndo(when, shown){
  if (shown && shown !== VISIT.undo) { VISIT.notes.refused = "New data arrived before the marks could be taken back, so nothing was changed. Look at the list again."; return; }
  var undo = VISIT.undo, data = visitRead(when || new Date()), kept = 0, anew = false;
  VISIT.undo = null;
  if (!undo) return;
  var out = {v: VISIT_VERSION, ack: Object.assign({}, data.ack), prev: data.prev, cur: data.cur};
  Object.keys(undo).forEach(function(id){
    var u = undo[id], c = out.ack[id];
    if (!c) return;
    // Another version of the dashboard has started this list again since.
    if (c.rules !== u.rules) { anew = true; return; }
    var n = Object.assign(Object.create(null), c.n);
    Object.keys(u.n).forEach(function(r){
      var was = u.n[r][0], left = u.n[r][1];
      if (n[r] !== left) {
        // Joined with another computer's copy since: the mark is still in it, so
        // what was before it counts again beside the rest. Marked later: stays.
        if (!visitStates(left).every(function(s){ return visitStates(n[r]).some(function(t){ return visitStillMarked(s, t); }); })) { kept++; return; }
        was = visitAny(visitStates(n[r]).concat(visitStates(was)));
      }
      if (was === undefined) delete n[r]; else n[r] = was;
    });
    out.ack[id] = Object.assign({}, c, {seen: c.seen === u.seen[1] ? u.seen[0] : c.seen, n: n});
  });
  VISIT.notes.refused = kept ? fmtCount(kept) + (kept === 1 ? " record was" : " records were") + " marked again in another window and stay as seen." : anew ? "A list was started again since, after an update of the dashboard, so its marks were not taken back." : "";
  visitSharedChanged([], true);
  visitWrite(out);
}

// --- Drawing ----------------------------------------------------------------
function visitTime(iso){
  var d = iso ? new Date(iso) : null;
  return d ? freshTime(d, new Date()) : "";
}
function changeSince(data, part){
  var all = Object.keys(data[part]).map(function(id){ return data[part][id].seen; }).sort();
  return all.length ? visitTime(all[0]) : "";
}
function visitNotes(){ return Object.keys(VISIT.notes).map(function(k){ return VISIT.notes[k]; }).filter(Boolean); }
// restart: the lists its button would count from now, and no others (visitRestart).
function actionChangeBarHtml(changes, result, x, alike, restart){
  var data = visitRead(new Date()), ack = changeSince(data, "ack"), prev = changeSince(data, "prev");
  function named(yes){
    return changes.apart.filter(function(a){ return (restart.indexOf(a.view.id) >= 0) === yes; }).map(function(a){ return searchAllViewName(a.view) + " (" + a.why + ")"; }).join(", ");
  }
  var apart = named(false), again = named(true);
  return '<label class="fb-field">Compared With <select id="actSince">' +
      '<option value="ack"' + (x.since !== "prev" ? " selected" : "") + '>My Last Check' + (ack ? ", " + esc(ack) : "") + '</option>' +
      '<option value="prev"' + (x.since === "prev" ? " selected" : "") + (prev ? "" : " disabled") + '>The Load Before' + (prev ? ", " + esc(prev) : "") + '</option></select></label>' +
    (x.since === "prev" ? '' : result.rows.length ? '<button type="button" class="fb-btn" id="actSeen">Mark ' + (result.rows.length === 1 ? "1 Record" : "All " + fmtCount(result.rows.length) + " Matching Records") + ' As Seen</button>' : '') +
    (VISIT.undo && x.since !== "prev" ? '<button type="button" class="fb-link" id="actUnseen">Undo</button>' : '') +
    '<span class="act-asof">' + (again ? 'Not compared until counted from now: ' + esc(again) + '. ' : '') + (apart ? 'Not compared: ' + esc(apart) + '. ' : '') +
      (x.since === "prev" && VISIT.taken && visitRestarts(data, VISIT.taken.now).length ? 'To count a list from now, choose My Last Check. ' : '') + 'Issued Permits is not compared.' +
      (alike && alike.length ? ' Not told apart: ' + esc(alike.join("; ")) + '.' : '') +
      (VISIT.saved ? '' : ' Changes can be reviewed now, but this browser could not save the comparison: it lasts until the page closes.') +
      (SHARE.state === "away" ? ' Your last check on other computers cannot be reached now; this computer\'s is used.' : '') + '</span>' +
    visitNotes().map(function(t){ return '<strong class="act-visit-note" role="status">' + esc(t) + '</strong>'; }).join("") +
    (restart.length ? '<button type="button" class="fb-link" id="actRestart">Count These Lists From Now</button>' : '');
}
function actionChangeKindsHtml(result, x){
  var kinds = CHANGE_KINDS.filter(function(k){ return result.kinds[k.id] || x.kind === k.id; });
  if (kinds.length < 2 && !x.kind) return "";
  return ACTION_SHOW + kinds.map(function(k){
    return '<button type="button" class="subchip act-chip" data-act-kind="' + k.id + '" aria-pressed="' + (x.kind === k.id) + '">' +
      '<span class="subchip-n">' + fmtCount(result.kinds[k.id] || 0) + '</span> <span class="subchip-l">' + esc(k.label) + '</span></button>';
  }).join("");
}
// --- The daily briefing (PI10) ----------------------------------------------
// One line on top of the section: the few numbers worth a look now, for the
// work chosen above it (Assigned To Me, or everyone's). Each number is counted by
// the list it opens. What is zero is not said. Hidden for a day, or a number
// at a time, on this computer.
var BRIEF_ITEMS = [
  {id: "late",     label: "near or past a limit",        choose: {group: "attention", kind: "deadline"}},
  {id: "waitlate", label: "waiting, near or past a limit", choose: {group: "waiting", kind: "deadline"}},
  {id: "ready",    label: "ready to advance",            choose: {group: "ready", kind: ""}},
  {id: "verify",   label: "to check in Accela",          choose: {group: "attention", kind: "verify"}},
  {id: "nowready", label: "became ready",                choose: {group: "changed", kind: "ready"}},
  {id: "again",    label: "can move again",              choose: {group: "changed", kind: "again"}},
  {id: "approved", label: "reviews approved",            one: "review approved", choose: {group: "changed", kind: "approved"}},
  {id: "paid",     label: "no longer owe a balance",     one: "no longer owes a balance", choose: {group: "changed", kind: "paid"}},
  {id: "assigned", label: "newly assigned",              choose: {group: "changed", kind: "assigned"}},
  {id: "changes",  label: "changes in all",              one: "change in all", choose: {group: "changed", kind: ""}}
];
function briefCounts(result, changed){
  return BRIEF_ITEMS.map(function(b){
    var n = b.choose.group === "changed" ? (b.choose.kind ? changed.kinds[b.choose.kind] : changed.total) : b.choose.kind ? (result.inGroup[b.choose.group] || {})[b.choose.kind] : result.groups[b.choose.group];
    return {item: b, n: n || 0};
  });
}
// apart: how many lists could not be compared; "no change" never covers those.
// "Nothing is late" is said only when every list was here to look at (R3).
// first: nothing was kept before this load, so nothing is compared yet.
function briefHtml(counts, x, prefs, since, today, apart, coverage, first){
  if (prefs.briefOff === today) return "";
  if (x.scope !== "all" && !x.me) return "";                   // the list asks for the name
  var shown = counts.filter(function(c){ return c.n && prefs.briefSkip.indexOf(c.item.id) < 0; });
  function part(changed){
    return shown.filter(function(c){ return (c.item.choose.group === "changed") === changed; }).map(function(c){
      return '<button type="button" class="fb-link act-brief-n" data-act-brief="' + c.item.id + '"><strong>' + fmtCount(c.n) + '</strong> ' + esc(c.n === 1 && c.item.one || c.item.label) + '</button>';
    }).join("");
  }
  // "Nothing" and "no change" only when that is so, not when a number is not chosen.
  function none(changed){ return counts.every(function(c){ return !c.n || (c.item.choose.group === "changed") !== changed; }); }
  var now = part(false) || (none(false) ? '<span>' + (coverage.loading ? 'Still loading.' : !coverage.whole || x.scope !== "all" && !coverage.staffKnown ? 'Nothing found in the lists available now.' : 'Nothing is late, ready or to check' + (coverage.onRequest ? ' in the lists loaded.' : '.')) + '</span>' : ''), later = part(true) || (none(true) ? '<span>no change' + (apart ? ' in the lists compared' : '') + '</span>' : '');
  return '<h3 class="act-brief-t">Daily Briefing' + {mine: ", Assigned To Me", department: ", My Department", all: x.staff ? "" : ", All Work"}[x.scope] + '</h3>' + now +
    (first ? '<span>No comparison is available yet.</span>' : since && later ? '<span class="act-brief-s">' + (x.since === "prev" ? 'Since the load before:' : 'Since my last check:') + '</span>' + later : '') +
    (apart ? '<button type="button" class="fb-link act-brief-n act-brief-apart" data-act-brief="changes">' + (apart === 1 ? "1 list" : fmtCount(apart) + " lists") + ' not compared</button>' : '') +
    '<details class="act-brief-c"><summary>Choose</summary><div class="act-brief-m">' + BRIEF_ITEMS.map(function(b){
      return '<label class="arr-check"><input type="checkbox" data-act-brief-item="' + b.id + '"' + (prefs.briefSkip.indexOf(b.id) < 0 ? " checked" : "") + '> ' + esc(b.label.charAt(0).toUpperCase() + b.label.slice(1)) + '</label>';
    }).join("") + '</div></details>' +
    '<button type="button" class="fb-link" id="actBriefHide">Hide Until Tomorrow</button>';
}

function changeText(c){ return c.changes.map(function(o){ return o.text; }).join(". "); }
