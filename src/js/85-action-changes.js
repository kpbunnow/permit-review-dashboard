// ============================================================================
// ACTION CENTER: WHAT CHANGED, AND THE DAILY BRIEFING (PI6, PI10)
// ============================================================================
// Three small copies per list, on this computer only: `ack`, what the person
// had last marked as seen; `prev`, the load before this one; and `cur`, this
// one. A refresh moves cur to prev and never touches ack.
//
// A list is compared, and its copies move, only when every report its rules
// read is current and came the same way as before (database or report server).
// So a failed or partial load makes no change, clears nothing and pays nothing.
// Issued Permits is not compared: its list is long and loaded on request.
//
// What is kept for a record: its number, the names of the rules that apply,
// the dashboard's own status words, how many agency reviews are complete, and
// a short code for each person assigned. No name, address, contact, comment,
// amount or description.

var VISIT_KEY = "permit-dash-visit";
var VISIT_VERSION = 1;
var VISIT_RULES = 1;             // raise when a rule's meaning changes: the lists then start again
var VISIT = {raw: null, data: null, saved: true, undo: null, taken: null};

// The changes, most useful first: a record is counted under its first.
var CHANGE_KINDS = [
  {id: "ready",    label: "Now Ready"},
  {id: "again",    label: "Can Move Again"},
  {id: "approved", label: "Review Approved"},
  {id: "paid",     label: "Balance No Longer Due"},
  {id: "agency",   label: "Agency Review Complete"},
  {id: "assigned", label: "Assigned"},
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
// A person: the first initial and a code of the last name. One display name can
// be spelled another way once more reports are here (33-staff-names.js), and
// that is no new assignment.
function staffCode(name){ var s = staffParse(name); return s ? s.first.charAt(0) + "." + (s.last ? shortCode(s.last) : "") : ""; }
function sameStaff(a, b){ var x = a.split("."), y = b.split("."); return x[0] === y[0] && (x[1] === y[1] || !x[1] || !y[1]); }
function hasStaff(codes, code){ return !!code && codes.some(function(c){ return sameStaff(c, code); }); }

// --- What a list says of a record (pure) ------------------------------------
// Findings that follow the calendar or a location say nothing happened.
function visitRule(f){ return f.category !== "deadline" && f.basis !== "inferred"; }
function visitState(p, view, findings){
  var rules = [], words = [], staff = [], tasks = {};
  findings.filter(visitRule).forEach(function(f){
    var id = f.ruleId.slice(3);
    if (rules.indexOf(id) < 0) rules.push(id);
    if (staffCode(f.staff) && staff.indexOf(staffCode(f.staff)) < 0) staff.push(staffCode(f.staff));
    if (!tasks[f.task.id]) { tasks[f.task.id] = true; words.push((f.task.track === "iss" && view.track !== "iss" ? "^" : "") + [f.task.cat || "", f.task.sub || ""].filter(Boolean).join(" / ")); }
  });
  return [rules.join(","), words.sort().join(";"), staff.sort().join(","), view.track === "lu" ? String(landReadinessFor(p).completed) : ""].join("~");
}
function visitParts(text){
  var f = String(text).split("~");
  return {rules: f[0] ? f[0].split(",") : [], words: f[1] || "", staff: f[2] ? f[2].split(",") : [], done: f[3] === "" || f[3] === undefined ? null : Number(f[3])};
}
var _visitRules = null;
function visitRuleOf(short){
  if (!_visitRules || _visitRules.n !== INTEL_RULES.length) {
    _visitRules = {n: INTEL_RULES.length, by: {}};
    INTEL_RULES.forEach(function(r){ _visitRules.by[r.id.slice(3)] = r; });
  }
  return _visitRules.by[short] || null;
}
function visitGroup(parts){ var r = visitRuleOf(parts.rules[0]); return r ? actionGroupOf(r.kind) : ""; }
// "^": the review's permit is at Permit Issuance, so its review was over. That
// it was approved is said only when the review's own status says so.
function visitApproved(words){ return words !== "" && words.split(";").every(function(w){ return w.indexOf(CAT_REV_DONE) === 0; }); }
function visitAtIssuance(words){ return words.charAt(0) === "^"; }
function visitOwes(parts){ return parts.rules.some(function(r){ var rule = visitRuleOf(r); return !!rule && rule.kind === "payment"; }); }

// Every meaningful difference of one record in one list: [{kind, text}].
function visitDiff(before, after, findings){
  var a = visitParts(before), b = visitParts(after), out = [], from = visitGroup(a), to = visitGroup(b);
  function say(kind, text){ out.push({kind: kind, text: text}); }
  if (to === "ready" && from !== "ready") say("ready", "Now ready");
  else if (from === "waiting" && to === "attention") say("again", "Can move again");
  if (visitAtIssuance(b.words) && !visitAtIssuance(a.words)) say("status", "Now at Permit Issuance");
  if (visitApproved(b.words) && !visitApproved(a.words) && !visitAtIssuance(a.words) && findings.some(function(f){ return ["plan", "zon", "hist"].indexOf(reviewTypeDef(f.destination).track) >= 0; })) say("approved", "Review approved");
  if (visitOwes(a) && !visitOwes(b)) say("paid", "Balance no longer due");
  if (a.done !== null && b.done !== null && b.done > a.done) say("agency", (b.done - a.done) + (b.done - a.done === 1 ? " more agency review" : " more agency reviews") + " complete");
  var added = b.staff.filter(function(s){ return !hasStaff(a.staff, s); });
  if (added.length) {
    var names = [];
    findings.forEach(function(f){ if (f.staff && added.indexOf(staffCode(f.staff)) >= 0 && names.indexOf(f.staff) < 0) names.push(f.staff); });
    if (names.length) say("assigned", "Assigned to " + names.join(" and "));
  }
  if (to !== "ready") {
    var held = b.rules.filter(function(r){
      var rule = visitRuleOf(r);
      return rule && a.rules.indexOf(r) < 0 && (actionGroupOf(rule.kind) === "waiting" || rule.kind === "verify");
    });
    var why = findings.filter(function(f){ return held.indexOf(f.ruleId.slice(3)) >= 0; }).map(function(f){ return f.explanation; });
    if (why.length) say("held", "Now held: " + why.join("; "));
  }
  if (!out.length && a.words !== b.words && b.words) say("status", "Status changed to " + visitWords(b.words) + (a.words ? ", from " + visitWords(a.words) : ""));
  return out;
}
function visitWords(words){ return words.split(";").map(function(w){ var f = w.replace("^", "").split(" / "); return f[1] || f[0]; }).join(", "); }

// --- Which lists can be compared --------------------------------------------
function visitViews(){
  return REVIEW_TYPES.filter(function(v){ return intelRulesFor(v.track).length && CONFIG.ACTION_CENTER.ON_REQUEST.indexOf(v.report || "main") < 0; });
}
function visitSources(view){
  var out = [view.report || "main"];
  intelRulesFor(view.track).forEach(function(r){ r.sources.forEach(function(s){ if (out.indexOf(s) < 0) out.push(s); }); });
  if (view.issuanceSubs && out.indexOf("issuance") < 0) out.push("issuance");
  // Who a review is assigned to comes from the task list.
  if (viewSourceIds(view).indexOf("tasks") >= 0 && out.indexOf("tasks") < 0) out.push("tasks");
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
      via: ids.map(function(id){ return [ctx.reports[id].via || "", ctx.reports[id].source || ""].join("/"); }).join(","),
      rules: VISIT_RULES + "." + shortCode(intelRulesFor(v.track).map(function(r){ return r.id; }).join()), n: {}};
  });
  records.forEach(function(r){
    if (identityConflict(r.p)) return;           // which record it is, is not known
    var by = {};
    r.findings.forEach(function(f){ (by[f.destination] = by[f.destination] || []).push(f); });
    Object.keys(by).forEach(function(id){ if (out[id] && out[id].n) out[id].n[r.p.record_id] = visitState(r.p, reviewTypeDef(id), by[id]); });
  });
  Object.keys(out).forEach(function(id){
    if (out[id].n && Object.keys(out[id].n).length > CONFIG.ACTION_CENTER.CHANGES_MAX_RECORDS) out[id] = {why: "it is too long to compare"};
  });
  return out;
}
// Why `now` cannot be compared with `before`, or "".
function visitApart(before, now){
  if (!now || !now.n) return now ? now.why : "it is not loaded";
  if (!before) return "";
  if (before.via !== now.via) return "its data came from another source than before";
  var was = Object.keys(before.n).length, is = Object.keys(now.n).length;
  if (was >= 20 && is < was / 2) return "it is much shorter than before";
  return "";
}

// --- The copies on this computer --------------------------------------------
function visitEmpty(){ return {v: VISIT_VERSION, ack: {}, prev: {}, cur: {}}; }
// Anything unreadable, of another version or too old starts again: a copy is a
// convenience, and the only honest answer to a damaged one is a new start.
function visitClean(value, now){
  var out = visitEmpty();
  if (!value || typeof value !== "object" || value.v !== VISIT_VERSION) return out;
  ["ack", "prev", "cur"].forEach(function(part){
    var from = value[part];
    if (!from || typeof from !== "object" || Array.isArray(from)) return;
    visitViews().forEach(function(v){
      var c = Object.prototype.hasOwnProperty.call(from, v.id) ? from[v.id] : null, seen = c && Date.parse(c.seen);
      if (!c || typeof c.at !== "string" || typeof c.via !== "string" || typeof c.rules !== "string" || !c.n || typeof c.n !== "object" || Array.isArray(c.n)) return;
      if (isNaN(seen) || seen > now.getTime() + 864e5 || now.getTime() - seen > CONFIG.ACTION_CENTER.CHANGES_MAX_DAYS * 864e5) return;
      var ids = Object.keys(c.n);
      if (ids.length > CONFIG.ACTION_CENTER.CHANGES_MAX_RECORDS || ids.some(function(id){ return typeof c.n[id] !== "string" || c.n[id].length > 600; })) return;
      out[part][v.id] = {at: c.at, via: c.via, rules: c.rules, seen: c.seen, n: Object.assign(Object.create(null), c.n)};
    });
  });
  return out;
}
function visitRead(now){
  var raw = null;
  try { raw = localStorage.getItem(VISIT_KEY); } catch (e) { return VISIT.data || visitEmpty(); }
  if (!VISIT.saved && VISIT.data) return VISIT.data;          // this page's own, which could not be kept
  if (VISIT.data && raw === VISIT.raw) return VISIT.data;     // another tab may have marked it since
  var value = null;
  try { value = JSON.parse(raw || "null"); } catch (e) {}
  VISIT.raw = raw;
  return (VISIT.data = visitClean(value, now));
}
function visitWrite(data){
  VISIT.data = data;
  try {
    var raw = JSON.stringify(data);
    localStorage.setItem(VISIT_KEY, raw);
    VISIT.raw = raw; VISIT.saved = true;
  } catch (e) { VISIT.saved = false; }
}
// Takes this load in. Pure: returns new copies, and whether anything moved.
function visitTake(data, now, when){
  var out = {v: VISIT_VERSION, ack: Object.assign({}, data.ack), prev: Object.assign({}, data.prev), cur: Object.assign({}, data.cur)}, moved = false;
  Object.keys(now).forEach(function(id){
    var c = now[id];
    if (!c.n) return;
    var copy = {at: c.at, via: c.via, rules: c.rules, seen: when.toISOString(), n: c.n};
    // Other rules: nothing before can be compared, so the list starts again.
    ["ack", "prev", "cur"].forEach(function(part){ if (out[part][id] && out[part][id].rules !== c.rules) { delete out[part][id]; moved = true; } });
    if (!out.ack[id]) { out.ack[id] = copy; moved = true; }
    if (!out.cur[id]) { out.cur[id] = copy; moved = true; }
    else if (out.cur[id].at !== c.at && !visitApart(out.cur[id], c)) { out.prev[id] = out.cur[id]; out.cur[id] = copy; moved = true; }
  });
  return {data: out, moved: moved};
}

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
    var row = best.get(id), rank = Math.min.apply(null, list.map(function(c){ return changeRank(c.kind); }));
    if (!row) best.set(id, row = {id: id, view: view, rank: 99, changes: [], staffBefore: [], views: []});
    list.forEach(function(c){ if (!row.changes.some(function(o){ return o.text === c.text; })) row.changes.push(c); });
    visitParts(before || "").staff.forEach(function(s){ row.staffBefore.push(s); });
    row.views.push(view.id);
    if (rank < row.rank) { row.rank = rank; row.view = view; }
  }
  ready.forEach(function(v){
    var was = base[v.id].n, is = now[v.id].n;
    Object.keys(is).forEach(function(id){
      var r = byId.get(id), mine = r ? r.findings.filter(function(f){ return f.destination === v.id; }) : [];
      if (!Object.prototype.hasOwnProperty.call(was, id) && was[id] === undefined) add(id, v, [{kind: "new", text: "New in " + searchAllViewName(v)}]);
      else if (was[id] !== is[id]) { var d = visitDiff(was[id], is[id], mine); if (d.length) add(id, v, d, was[id]); }
    });
    Object.keys(was).forEach(function(id){
      // In another list now, or here without advice: not gone.
      if (is[id] === undefined && !present.has(id) && !listed(id, v.id)) add(id, v, [{kind: "gone", text: "No longer in " + searchAllViewName(v)}], was[id]);
    });
  });
  best.forEach(function(row){
    row.changes.sort(function(a, b){ return changeRank(a.kind) - changeRank(b.kind); });
    // A record that came into one list and changed in another: the change says more.
    if (row.changes.length > 1) row.changes = row.changes.filter(function(c){ return c.kind !== "gone"; });
    row.kind = row.changes[0].kind;
    row.record = byId.get(row.id) || null;
    out.rows.push(row);
  });
  return out;
}
function visitListed(id, viewId){
  var p = STATE.byId && STATE.byId.get(id), v = reviewTypeDef(viewId);
  return !!p && searchAllViewsFor(permitMembershipRow(p), p, [v]).length > 0;
}

// The changes of this redraw, against the choice of "Compared With".
function actionChangesNow(snap){
  var now = new Date(), taken = VISIT.taken;
  if (!taken || taken.snap !== snap) {
    var is = visitNow(snap.records, snap.ctx), step = visitTake(visitRead(now), is, now);
    if (step.moved) { visitWrite(step.data); VISIT.undo = null; }
    taken = VISIT.taken = {snap: snap, now: is, result: {}};
  }
  var data = visitRead(now), part = ACT.f.since === "prev" ? "prev" : "ack", was = taken.result[part];
  if (was && was.data === data[part]) return was;
  return (taken.result[part] = Object.assign(visitChanges(snap.records, taken.now, data[part], visitListed), {data: data[part]}));
}

// The rows a choice lists. The people a record had before count too, so work
// that left my name shows in My Work.
function actionChangeRows(changes, x, records){
  var words = searchWords(collapse(x.q)), departments = x.scope === "department" ? actionDepartments(records, x.me) : {};
  var who = x.scope === "mine" ? x.me : x.scope === "all" && x.staff !== UNASSIGNED_STAFF ? x.staff : "";
  var kinds = {}, rows = [], total = 0;
  changes.rows.forEach(function(c){
    var all = c.record ? c.record.findings : [], p = c.record ? c.record.p : STATE.byId && STATE.byId.get(c.id) || null;
    var mine = all.filter(function(f){ return actionFindingPasses(f, x, departments); });
    if (!mine.length) {
      var before = (!x.view || c.views.indexOf(x.view) >= 0) && (who ? hasStaff(c.staffBefore, staffCode(who)) : x.scope === "all" && !x.staff);
      if (!before) return;
      mine = all;
    }
    if (x.scope === "mine" && !x.me) return;
    var priority = mine.reduce(function(best, f){ return Math.min(best, f.priority); }, 3);
    if (x.priority && (!mine.length || String(priority) !== String(x.priority))) return;
    if (words.length && !textHasWords(collapse(c.id + " " + (p && p.address || "")), words)) return;
    total++;
    kinds[c.kind] = (kinds[c.kind] || 0) + 1;
    if (x.kind && c.kind !== x.kind) return;
    var main = mine.filter(function(f){ return f.destination === c.view.id; })[0] || mine[0] || null;
    rows.push({p: p, id: c.id, main: main, others: [], priority: priority, days: main ? main.days : null, late: false, change: c});
  });
  rows.sort(function(a, b){ return changeRank(a.change.kind) - changeRank(b.change.kind) || a.priority - b.priority || (a.id < b.id ? -1 : 1); });
  return {rows: rows, kinds: kinds, total: total};
}

// Marks what is shown as seen; everything, when no choice narrows it, so the
// lists then count from now. `Undo` puts the copy of before back.
function visitMark(rows, whole, when){
  var data = visitRead(when), out = {v: VISIT_VERSION, ack: Object.assign({}, data.ack), prev: data.prev, cur: data.cur}, now = VISIT.taken.now;
  VISIT.undo = data.ack;
  if (whole) Object.keys(now).forEach(function(id){
    var c = now[id];
    if (!c.n) return;
    out.ack[id] = {at: c.at, via: c.via, rules: c.rules, seen: when.toISOString(), n: c.n};
    if (visitApart(out.cur[id], c)) out.cur = Object.assign({}, out.cur, singleKey(id, out.ack[id]));
  });
  else rows.forEach(function(r){
    r.change.views.forEach(function(id){
      if (!out.ack[id] || !now[id] || !now[id].n) return;
      if (out.ack[id] === data.ack[id]) out.ack[id] = Object.assign({}, data.ack[id], {n: Object.assign(Object.create(null), data.ack[id].n)});
      if (now[id].n[r.id] === undefined) delete out.ack[id].n[r.id]; else out.ack[id].n[r.id] = now[id].n[r.id];
    });
  });
  visitWrite(out);
}
function singleKey(k, v){ var o = {}; o[k] = v; return o; }
function visitUndo(){
  if (!VISIT.undo) return;
  var data = visitRead(new Date());
  visitWrite({v: VISIT_VERSION, ack: VISIT.undo, prev: data.prev, cur: data.cur});
  VISIT.undo = null;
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
function actionChangeBarHtml(changes, result, x){
  var data = visitRead(new Date()), ack = changeSince(data, "ack"), prev = changeSince(data, "prev");
  var apart = changes.apart.map(function(a){ return searchAllViewName(a.view) + " (" + a.why + ")"; });
  return '<label class="fb-field">Compared With <select id="actSince">' +
      '<option value="ack"' + (x.since !== "prev" ? " selected" : "") + '>My Last Check' + (ack ? ", " + esc(ack) : "") + '</option>' +
      '<option value="prev"' + (x.since === "prev" ? " selected" : "") + (prev ? "" : " disabled") + '>The Load Before' + (prev ? ", " + esc(prev) : "") + '</option></select></label>' +
    (x.since === "prev" ? '' : result.rows.length ? '<button type="button" class="fb-btn" id="actSeen">Mark ' + (result.rows.length === 1 ? "1 Record" : fmtCount(result.rows.length) + " Records") + ' As Seen</button>' : '') +
    (VISIT.undo && x.since !== "prev" ? '<button type="button" class="fb-link" id="actUnseen">Undo</button>' : '') +
    '<span class="act-asof">' + (apart.length ? 'Not compared: ' + esc(apart.join(", ")) + '. ' : '') + 'Issued Permits is not compared.' +
      (VISIT.saved ? '' : ' This browser could not keep the comparison: it lasts until the page closes.') + '</span>';
}
function actionChangeKindsHtml(result, x){
  var kinds = CHANGE_KINDS.filter(function(k){ return result.kinds[k.id] || x.kind === k.id; });
  if (kinds.length < 2 && !x.kind) return "";
  return '<span class="fb-lab">Show</span>' + kinds.map(function(k){
    return '<button type="button" class="subchip act-chip" data-act-kind="' + k.id + '" aria-pressed="' + (x.kind === k.id) + '">' +
      '<span class="subchip-n">' + fmtCount(result.kinds[k.id] || 0) + '</span> <span class="subchip-l">' + esc(k.label) + '</span></button>';
  }).join("");
}
// --- The daily briefing (PI10) ----------------------------------------------
// One line on top of the section: the few numbers worth a look now, for the
// work chosen above it (My Work, or everyone's). Each number is counted by
// the list it opens. What is zero is not said. Hidden for a day, or a number
// at a time, on this computer.
var BRIEF_ITEMS = [
  {id: "late",     label: "near or past a limit",        choose: {group: "attention", kind: "deadline"}},
  {id: "ready",    label: "ready to advance",            choose: {group: "ready", kind: ""}},
  {id: "verify",   label: "to check in Accela",          choose: {group: "attention", kind: "verify"}},
  {id: "nowready", label: "became ready",                choose: {group: "changed", kind: "ready"}},
  {id: "again",    label: "can move again",              choose: {group: "changed", kind: "again"}},
  {id: "approved", label: "reviews approved",            one: "review approved", choose: {group: "changed", kind: "approved"}},
  {id: "paid",     label: "no longer owe a balance",     one: "no longer owes a balance", choose: {group: "changed", kind: "paid"}},
  {id: "assigned", label: "newly assigned",              choose: {group: "changed", kind: "assigned"}}
];
function briefCounts(result, changed){
  return BRIEF_ITEMS.map(function(b){
    var n = b.choose.group === "changed" ? changed.kinds[b.choose.kind] : b.choose.kind ? result.kinds[b.choose.kind] : result.groups[b.choose.group];
    return {item: b, n: n || 0};
  });
}
function briefHtml(counts, x, prefs, since, today){
  if (prefs.briefOff === today) return "";
  if (x.scope !== "all" && !x.me) return "";                   // the list asks for the name
  var shown = counts.filter(function(c){ return c.n && prefs.briefSkip.indexOf(c.item.id) < 0; });
  function part(changed){
    return shown.filter(function(c){ return (c.item.choose.group === "changed") === changed; }).map(function(c){
      return '<button type="button" class="fb-link act-brief-n" data-act-brief="' + c.item.id + '"><strong>' + fmtCount(c.n) + '</strong> ' + esc(c.n === 1 && c.item.one || c.item.label) + '</button>';
    }).join("");
  }
  var now = part(false), later = part(true);
  return '<h3 class="act-brief-t">Daily Briefing</h3>' + (now || '<span>Nothing is late, ready or to check.</span>') +
    (since ? '<span class="act-brief-s">Since ' + esc(since) + ':</span>' + (later || '<span>no change</span>') : '') +
    '<details class="act-brief-c"><summary>Choose</summary><div class="act-brief-m">' + BRIEF_ITEMS.map(function(b){
      return '<label class="arr-check"><input type="checkbox" data-act-brief-item="' + b.id + '"' + (prefs.briefSkip.indexOf(b.id) < 0 ? " checked" : "") + '> ' + esc(b.label.charAt(0).toUpperCase() + b.label.slice(1)) + '</label>';
    }).join("") + '</div></details>' +
    '<button type="button" class="fb-link" id="actBriefHide">Hide Until Tomorrow</button>';
}

function changeText(c){ return c.changes.map(function(o){ return o.text; }).join(". "); }
