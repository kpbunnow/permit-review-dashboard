// ============================================================================
// ACTION CENTER (PI4; docs/plans/PERMIT_INTELLIGENCE_ENGINE.md)
// ============================================================================
// "What needs my attention, what can move, and what holds the rest?" across
// the lists, from the findings of 83-intelligence.js. A layout section of its
// own (registerLayoutSection), beside the sections staff know: the chosen
// view and its filters stay as they were underneath.
//
// Every number counts records, never findings, and is counted from the same
// rows the table lists. A list whose report is not here is named, so an empty
// table never reads as "nothing to do" (actionCoverage).
// Nothing is worked out until the section is opened.

var ACTION_PREFS_KEY = "permit-dash-action-center";
var ACTION_SCOPES = ["mine", "department", "all"];
var ACTION_SORTS = ["urgency", "oldest", "newest"];
var UNASSIGNED_STAFF = "(unassigned)", UNREPORTED_STAFF = "(not reported)";
var ACT = {
  f: {scope: "all", me: "", staff: "", view: "", priority: "", sort: "urgency", q: "", group: "", kind: "", since: "ack"},
  limit: 0, snapshot: null, shown: null, returnTo: null, y: 0, typing: null,
  drawn: {}   // the HTML each part shows now, by element id
};

function actionsOpen(){ return layoutOpen("actions"); }

// --- The snapshot -----------------------------------------------------------
// The findings of the loaded reports, worked out once for each redraw of the
// data: renderAll makes new arrays, and a change of the issuance evidence
// (rerenderIfEvidenceChanged) redraws everything.
function actionSnapshot(){
  var was = ACT.snapshot, now = new Date();
  var key = [STATE.evidenceKey, STATE.today && STATE.today.getTime(), STATE.onlineBlocked, REVIEW_TYPES.map(function(v){
    return intelRulesFor(v.track).length ? intelSourceKey(v.report || "main", now) : "";
  }).join(), landSourceCurrent((STATE.reports || {}).landuse, now), certificateDataCurrent(STATE.reports || {}, now)].join("|");
  if (was && was.permits === STATE.permits && was.key === key) return was;
  var ctx = intelContext(now, STATE.reports || {});
  return (ACT.snapshot = {permits: STATE.permits, key: key, ctx: ctx, records: snapshotFindings(STATE.permits || [], ctx)});
}
// Whether a source may be relied on, as one word: what a finding's own
// sourceState reads, so a report that failed or grew old is worked out again.
function intelSourceKey(id, now){ return intelSourceState(id, {now: now, reports: STATE.reports || {}, states: {}}); }

// --- Which findings a choice lists (pure) -----------------------------------
// The departments of a person's own work, as the reports name them. Not every
// report does, so "My Department" is offered only when there is one.
function actionDepartments(records, me){
  var out = {};
  if (me) records.forEach(function(r){
    r.findings.forEach(function(f){ if (findingIsOf(f, me) && f.dept) out[collapse(f.dept)] = true; });
  });
  return out;
}
// Is the work theirs? Only what is assigned to them, or to the group chosen
// as the name (certificates: Clerical Staff). Who approved a finished
// review keeps the credit under Staff, and has nothing left to do (R1).
function findingIsOf(f, person){ return !!person && f.staff === person && (f.owner === "assigned" || f.owner === "stale" || f.owner === "team"); }
// Nobody can say from the reports who has it.
function findingUnowned(f){ return f.owner === "unknown" || f.owner === "conflict"; }
function actionFindingPasses(f, x, departments){
  if (x.scope === "mine" && !findingIsOf(f, x.me)) return false;
  if (x.scope === "department" && !(f.dept && departments[collapse(f.dept)])) return false;
  if (x.scope === "all" && x.staff && (x.staff === UNASSIGNED_STAFF ? f.owner !== "unassigned" : x.staff === UNREPORTED_STAFF ? !findingUnowned(f) : f.staff !== x.staff)) return false;
  return !x.view || f.destination === x.view;
}

// The rows of a choice, and the count of every card with all of the choices
// but the card's own. A record is one row: its best finding that passes
// decides its card, its priority is the highest of the findings that pass, and
// the others are named beside it.
function actionRows(records, x){
  var words = searchWords(collapse(x.q)), departments = x.scope === "department" ? actionDepartments(records, x.me) : {};
  var groups = {}, kinds = {}, inGroup = {}, rows = [], total = 0;
  records.forEach(function(r){
    var mine = r.findings.filter(function(f){ return actionFindingPasses(f, x, departments); });
    if (!mine.length) return;
    var priority = mine.reduce(function(best, f){ return Math.min(best, f.priority); }, 3);
    // Nothing can be said to be urgent of a record that cannot be checked.
    if (mine[0].category === "source") priority = mine[0].priority;
    if (x.priority && String(priority) !== String(x.priority)) return;
    if (words.length && !textHasWords(collapse(r.p.record_id + " " + (r.p.address || "")), words)) return;
    var f = mine[0];
    total++;
    groups[f.group] = (groups[f.group] || 0) + 1;
    // Under its own card, each kind of finding it has, once (R6): a review
    // to do that is also past its limit is found under both.
    // A limit is also found under Waiting: late is late, whoever is next.
    var has = {}, here = inGroup[f.group] = inGroup[f.group] || {};
    mine.forEach(function(o){
      if (has[o.category] || o.group !== f.group && o.category !== "deadline") return;
      has[o.category] = true;
      here[o.category] = (here[o.category] || 0) + 1;
      if (o.group === f.group) kinds[o.category] = (kinds[o.category] || 0) + 1;
    });
    if (x.group && f.group !== x.group) return;
    if (x.kind && !has[x.kind]) return;
    rows.push({p: r.p, main: f, others: actionOthers(f, mine), priority: priority, days: f.days,
      late: mine.some(function(o){ return o.category === "deadline" && o.priority === 1; })});
  });
  rows.sort(actionOrder(x.sort));
  return {rows: rows, groups: groups, kinds: kinds, inGroup: inGroup, total: total};
}
// The further findings to name: one per rule, never the main one again.
function actionOthers(main, list){
  var seen = {};
  seen[main.ruleId] = true;
  return list.filter(function(f){ if (seen[f.ruleId]) return false; return (seen[f.ruleId] = true); });
}
function actionOrder(sort){
  function age(r){ return r.days === null || r.days === undefined ? -1 : r.days; }
  function number(a, b){ return a.p.record_id < b.p.record_id ? -1 : a.p.record_id > b.p.record_id ? 1 : 0; }
  if (sort === "oldest") return function(a, b){ return age(b) - age(a) || number(a, b); };
  // No date is never the newest: it goes last in both.
  if (sort === "newest") return function(a, b){ return (age(a) < 0) - (age(b) < 0) || age(a) - age(b) || number(a, b); };
  return function(a, b){
    // Past its limit before anything else, then what can be finished now.
    return a.priority - b.priority || (a.late ? 0 : 1) - (b.late ? 0 : 1) ||
      ACTION_KINDS.indexOf(actionKind(a.main.category)) - ACTION_KINDS.indexOf(actionKind(b.main.category)) ||
      age(b) - age(a) || number(a, b);
  };
}

// --- What is in it, and what is not -----------------------------------------
// The lists the rules read: missing ones by name and reason, and the ones
// whose copy is here but cannot be fully relied on. Text only.
function actionCoverage(reports, now){
  var scope = searchAllScope(reports), missing = [], doubtful = [], seen = {}, lists = 0, failed = false, onRequest = false, loading = false;
  function name(v){ return searchAllViewName(v); }
  var gone = {};
  scope.missing.forEach(function(m){ if (!m.source) gone[m.view.id] = m.why; });
  scope.missing.forEach(function(m){
    if (!intelRulesFor(m.view.track).length) return;
    if (searchAllLoadable(m)) {
      if (actionOnRequest(m)) onRequest = true; else failed = true;
    }
    if (m.view.queueOf && gone[m.view.queueOf] === m.why) return;
    missing.push({name: name(m.view) + (m.source ? ", " + ADDED_RECORDS[m.source] : ""),
      onRequest: searchAllLoadable(m) && actionOnRequest(m),
      why: m.why === "unverified" ? "cannot be shown until the active workflow report is current" : m.why});
  });
  function tell(s, state, text){
    if (told[s]) return;
    told[s] = true;
    if (state === "loading") loading = true;
    doubtful.push(((REPORT_SOURCES[s] || {}).label || s) + " " + text);
  }
  // Loaded, and still no ground for "nothing": a downloaded or daily copy, or
  // a list's own report without one record.
  function unreliable(s, own){
    var meta = reports[s] || {}, state = sourceCoverage(s, meta, now, reports).state;
    if (state === "loading") return;
    if (intelSourceState(s, {now: now, reports: reports, states: {}}) !== "current") tell(s, state, state === "file" ? "is a downloaded copy" : "is not current");
    else if (s === "landuse" && !landSourceCurrent(meta, now) || s === "issuance" && !issuanceDataCurrent({now: now, reports: reports}) || s === "certificates" && !certificateDataCurrent(reports, now)) tell(s, state, "is not live data");
    else if (own && state === "empty") tell(s, state, "came without any record");
  }
  // The person work is assigned to, for the lists of reviews.
  var staffKnown = !scope.ready.some(staffFromTasks) || intelSourceKey("tasks", now) === "current";
  var oldest = null, told = {};
  scope.ready.forEach(function(v){
    var id = v.report || "main";
    if (!intelRulesFor(v.track).length) return;
    lists++;
    // Each other report its advice is read from, or who has the work.
    visitSources(v).forEach(function(s){
      if (s === id || told[s]) return;
      var meta = reports[s];
      if (meta && meta.loading && meta.ok && meta.at) return;         // its earlier copy is here
      var state = sourceCoverage(s, meta, now, reports).state;
      if (INCOMPLETE_TEXT[state]) tell(s, state, INCOMPLETE_TEXT[state](meta || {}, now));
      else unreliable(s, false);
    });
    if (seen[id]) return;
    seen[id] = true;
    intelRulesFor(v.track).forEach(function(r){ r.sources.forEach(function(s){
      var at = (reports[s] || {}).at;
      if (at && (!oldest || at < oldest)) oldest = at;
    }); });
    viewCompleteness(v.id, reports, now).forEach(function(c){
      if (c.id === id && c.state !== "unconfirmed") tell(c.id, c.state, c.text);
    });
    unreliable(id, true);
  });
  return {missing: missing, doubtful: doubtful, lists: lists, failed: failed, onRequest: onRequest, oldest: oldest, staffKnown: staffKnown,
    loading: loading || missing.some(function(m){ return m.why === "loading"; }),
    // Whether nothing found means nothing there, in the lists that load by themselves.
    whole: lists > 0 && !doubtful.length && !missing.some(function(m){ return !m.onRequest; })};
}
// A list nobody has asked for yet, because its queries are long.
function actionOnRequest(m){ return m.why === "not loaded" && CONFIG.ACTION_CENTER.ON_REQUEST.indexOf(m.view.report) >= 0; }
// The state of every report now. Before the first redraw, or after a load that
// brought nothing, the snapshot has no state of a report that loads or failed.
function actionReports(){
  var out = Object.assign({}, STATE.reports);
  Object.keys(REPORT_SOURCES).forEach(function(id){ if (!out[id] || !out[id].at) out[id] = reportMeta(REPORT_SOURCES[id]); });
  return out;
}
// Nothing is here yet, and something may still come: loading, and no list is
// called missing. `_loadSeq` is 0 until the first load has begun.
function actionCoverageNow(now){
  var c = actionCoverage(actionReports(), now);
  if (!c.lists && (!_loadSeq || Object.keys(REPORT_SOURCES).some(function(id){ return REPORT_SOURCES[id].loading; })))
    return Object.assign(c, {loading: true, missing: [], failed: false});
  return c;
}
// Asks again for the lists the notice names, and for no other: `onRequest`
// loads the long ones, else those that are missing or failed.
function actionLoad(onRequest){
  var ids = [];
  searchAllScope(actionReports()).missing.forEach(function(m){
    if (!searchAllLoadable(m) || !intelRulesFor(m.view.track).length || actionOnRequest(m) !== onRequest) return;
    var root = m.source || m.view.report || "main";
    [root].concat(reportCompanions(root)).forEach(function(id){
      var s = REPORT_SOURCES[id];
      if (s && !s.loading && !s.at && ids.indexOf(id) < 0) ids.push(id);
    });
  });
  loadMoreReports(ids);
  // The button goes while they load: the keyboard goes to the count below it.
  document.getElementById("actCount").focus({preventScroll: true});
}
// The reports the section asks for when it is opened: short lists. The Issued
// Permits queries are long, so they are loaded only when somebody asks.
function actionSources(){
  var out = [];
  REVIEW_TYPES.forEach(function(v){
    if (!intelRulesFor(v.track).length) return;
    var id = v.report || "main", asked = (REPORT_SOURCES[id] || {}).requested;
    if (!asked && CONFIG.ACTION_CENTER.ON_REQUEST.indexOf(id) >= 0) return;
    [id].concat(reportCompanions(id), queueCountSources(v), visitSources(v)).forEach(function(s){
      if (REPORT_SOURCES[s] && out.indexOf(s) < 0) out.push(s);
    });
  });
  return out;
}

// --- Drawing ----------------------------------------------------------------
// A number is drawn once it is known: a zero of lists that are still coming, or
// that never came, is none (R3).
function actionCountHtml(n, coverage){
  if (n || coverage.lists && !coverage.loading) return fmtCount(n);
  return coverage.loading ? '<span aria-hidden="true">…</span><span class="visually-hidden">Loading</span>' : '<span aria-hidden="true">–</span><span class="visually-hidden">Not Known</span>';
}
function actionCountsHtml(result, x, changed, coverage){
  return ACTION_GROUPS.concat(changed ? [{id: "changed", label: "Changed", title: x.since === "prev" ? "Since the load before" : "Since my last check"}] : []).filter(function(g){ return !g.quiet || result.groups[g.id] || x.group === g.id; }).map(function(g){
    var on = x.group === g.id;
    return '<button type="button" class="card act-card" data-act-group="' + g.id + '" aria-pressed="' + on + '"' + (g.title ? ' title="' + g.title + '"' : '') + '>' +
      '<span class="card-n">' + actionCountHtml(g.id === "changed" ? changed.total : result.groups[g.id] || 0, coverage) + '</span><span class="card-gap"> </span>' +
      '<span class="card-l">' + esc(g.label) + '</span></button>';
  }).join("");
}
var ACTION_SHOW = '<span class="fb-lab" title="A record can match more than one of these. Each card counts a record once.">Show</span>';
// The kinds of the chosen card alone (D-110).
function actionKindsHtml(result, x){
  if (!x.group) return "";
  var counts = (result.inGroup || {})[x.group] || {}, kinds = ACTION_KINDS.filter(function(k){ return counts[k.id] || x.kind === k.id; });
  if (kinds.length < 2 && !x.kind) return "";
  return ACTION_SHOW + kinds.map(function(k){
    return '<button type="button" class="subchip act-chip" data-act-kind="' + k.id + '" aria-pressed="' + (x.kind === k.id) + '">' +
      '<span class="subchip-n">' + fmtCount(counts[k.id] || 0) + '</span> <span class="subchip-l">' + esc(k.label) + '</span></button>';
  }).join("");
}
// What the number of days counts from: the words of Full Details.
function actionAgeBasis(r){
  var f = r.main, clock = f.task.none ? null : drawerClock(r.p, reviewTypeDef(f.destination), f.task);
  return clock && clock.days !== null && clock.days === r.days ? "Counted from " + drawerClockBasis(r.p, f.task, clock) : "";
}
function actionAgeText(days){ return days === null || days === undefined ? "Not reported" : String(days); }
// Under the heading Staff (R1): a name only when a report gives it.
var ACTION_OWNER_TEXT = {unassigned: "Unassigned", unknown: "Not Reported", conflict: "Check In Accela", none: "Not Available"};
function actionStaffText(f){
  return f.owner === "stale" ? (f.staff || "Unassigned") + " (Needs Verification)" : f.staff || ACTION_OWNER_TEXT[f.owner] || "";
}
function actionStaffHtml(f){
  var title = f.owner === "unknown" ? "The reports do not say who this is assigned to." + (f.actor ? " Last action by " + f.actor + "." : "") :
    f.owner === "approval" ? "Approved by " + f.staff + "; nobody is assigned" : f.owner === "stale" ? "The report of assignments is not current" :
    f.owner === "team" ? "The work of the clerical staff together; no one person is assigned" : f.owner === "none" ? "This list does not say who a permit is assigned to" : "";
  return (title ? '<span title="' + esc(title) + '">' : '<span>') + esc(actionStaffText(f)) + '</span>';
}

// A further finding on the same review does not name the review again.
function actionAlsoText(main, also){
  var name = main.slice(0, main.indexOf(": ") + 2);
  return name.length > 2 && also.indexOf(name) === 0 ? also.slice(name.length) : also;
}
function actionRowHtml(r){
  if (!r.main) return actionGoneRowHtml(r);
  var f = r.main, id = r.p.record_id, view = reviewTypeDef(f.destination), name = searchAllViewName(view);
  var why = issuanceTextHtml(r.p, f.explanation), basis = actionAgeBasis(r);
  return '<tr data-record-id="' + esc(id) + '" data-view="' + esc(view.id) + '">' +
    '<td data-label="Priority"><span class="act-pri act-pri-' + r.priority + '">' + ACTION_PRIORITIES[r.priority] + '</span></td>' +
    '<th scope="row">' + permitNumberHtml(id, r.p) + '</th>' +
    '<td data-label="Address">' + esc(r.p.address || "") + '</td>' +
    '<td data-label="Next Action" class="act-next">' + (r.change ? '<strong>' + esc(changeText(r.change)) + '</strong><span class="act-why">' + esc(f.action) + ". " + why :
      '<strong>' + esc(f.action) + '</strong><span class="act-why">' + why) +
      (r.others.length ? '. Also: ' + r.others.map(function(o){ return issuanceTextHtml(r.p, actionAlsoText(f.explanation, o.explanation)); }).join("; ") : '') + '</span></td>' +
    '<td data-label="Staff">' + actionStaffHtml(f) + '</td>' +
    '<td data-label="Days" class="act-days"' + (basis ? ' title="' + esc(basis) + '"' : '') + '>' + esc(actionAgeText(r.days)) + '</td>' +
    '<td class="act-open"><button type="button" class="details-btn act-details" data-act-key="d:' + esc(id) + '" aria-haspopup="dialog" aria-label="Full Details for ' + esc(id) + '">Full Details</button>' +
      '<button type="button" class="fb-link act-view" data-act-key="v:' + esc(id) + '" aria-label="Open ' + esc(id) + ' in ' + esc(name) + '">' + esc(name) + '</button></td></tr>';
}
// It left every compared list: only its number is known for certain.
function actionGoneRowHtml(r){
  return '<tr data-record-id="' + esc(r.id) + '" data-view="' + esc(r.change.view.id) + '"><td data-label="Priority"></td><th scope="row">' + (r.p ? permitNumberHtml(r.id, r.p) : esc(r.id)) + '</th>' +
    '<td data-label="Address">' + esc(r.p && r.p.address || "") + '</td><td data-label="Next Action" class="act-next"><strong>' + esc(changeText(r.change)) + '</strong>' +
    '<span class="act-why">Finished, moved on, or left the report. Accela has the reason.</span></td><td data-label="Staff"></td><td data-label="Days" class="act-days"></td><td class="act-open"></td></tr>';
}
function actionListHtml(result, x, limit, coverage){
  if (!result.rows.length) return '<p class="act-empty">' + esc(actionEmptyText(result, x, coverage)) + '</p>';
  var rows = result.rows.slice(0, limit), left = result.rows.length - rows.length;
  return '<table class="act-table"><thead><tr><th scope="col" title="The card says what a record needs. Priority says how soon to look at it.">Priority</th><th scope="col">Permit</th><th scope="col">Address</th>' +
    '<th scope="col">' + (x.group === "changed" ? "What Changed" : "Next Action") + '</th><th scope="col">Staff</th><th scope="col" title="Each list counts from its own date. Hover a number, or open Full Details, to see which.">Days</th><th scope="col">Open</th></tr></thead><tbody>' +
    rows.map(actionRowHtml).join("") + '</tbody></table>' +
    (left ? '<button type="button" class="fb-btn act-more" data-act-key="more">Show ' + fmtCount(Math.min(left, CONFIG.ACTION_CENTER.ROWS)) + ' More</button>' +
      '<p class="act-print-left">' + fmtCount(left) + ' more records are not on this page.</p>' : '');
}
// Never "nothing to do" while a list is missing or the choice asks for a name.
function actionEmptyText(result, x, coverage){
  if (x.scope !== "all" && !x.me) return "Choose your name under Staff to see your work.";
  if (coverage.loading) return "Still loading. Records appear here when they arrive.";
  // Nothing arrived at all: say so, never that nothing needs action.
  if (!coverage.lists) return "No list could be loaded, so work cannot be shown. Choose Refresh Data, or check Accela.";
  if (x.group !== "changed" && x.scope !== "all" && !coverage.staffKnown) return "Who reviews are assigned to is not known now. Choose Refresh Data, or look under All Work.";
  if (x.group === "changed" && (x.kind || x.q || x.view || x.priority || x.staff || x.scope !== "all")) return "No change matches these choices.";
  if (x.group === "changed" && VISIT.first) return "No comparison is available yet. Changes show from the next refresh on.";
  if (x.group === "changed") return "Nothing changed in the lists that could be compared.";
  var some = x.q || x.group || x.kind || x.view || x.priority || (x.scope === "all" && x.staff);
  var text = result.total ? "No record matches this card." : some ? "No record matches these choices." :
    x.scope === "mine" ? "No loaded list has work assigned to " + x.me + "." :
    x.scope === "department" ? "No loaded list has work for your department." : "No record in the loaded lists needs action.";
  return text + (coverage.whole ? "" : " Some information is missing; see above.") + (coverage.onRequest ? " Issued Permits is not included." : "");
}
// x, records: with a person or department chosen, what that choice cannot see.
function actionNoticeHtml(c, x, records){
  var parts = [], unowned = 0, noDept = 0;
  if (c.missing.length) parts.push('<strong>Not included:</strong> ' + esc(c.missing.map(function(m){ return m.name + " (" + m.why + ")"; }).join(", ")) + '.');
  if (c.doubtful.length) parts.push('<strong>Incomplete information:</strong> ' + esc(c.doubtful.join("; ")) + '.');
  if (x && x.scope !== "all") (records || []).forEach(function(r){
    if (r.findings.some(findingUnowned)) unowned++;
    if (!r.findings.some(function(f){ return f.dept; })) noDept++;
  });
  if (x && x.scope === "department" && noDept) parts.push('Department work includes only records whose department is reported; ' + fmtCount(noDept) + (noDept === 1 ? ' record has' : ' records have') + ' none.');
  else if (unowned) parts.push('The assignment of ' + fmtCount(unowned) + (unowned === 1 ? ' record' : ' records') + ' is not reported, so this may be incomplete. <button type="button" class="fb-link" id="actUnowned">Show ' + (unowned === 1 ? 'It' : 'Them') + '</button>');
  return parts.join(" ") + (c.failed ? ' <button type="button" class="src-act" id="actLoad" data-act-key="load">Try Again</button>' : '') +
    (c.onRequest ? ' <button type="button" class="src-act" id="actLoadIssued" data-act-key="load-issued">Load Issued Permits</button>' : '');
}

function actionStaffOptions(records, x){
  var names = {};
  records.forEach(function(r){ r.findings.forEach(function(f){ if (f.staff) names[f.staff] = true; }); });
  if (x.me) names[x.me] = true;
  if (x.scope !== "all" && WORK.person) names[WORK.person] = true;
  if (x.staff && x.staff !== UNASSIGNED_STAFF && x.staff !== UNREPORTED_STAFF) names[x.staff] = true;
  return Object.keys(names).sort(function(a, b){ return a.localeCompare(b); });
}
function setOptions(select, options, value){
  var html = options.map(function(o){ return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join("");
  if (select.getAttribute("data-html") !== html) { select.innerHTML = html; select.setAttribute("data-html", html); }
  select.value = value;
}

// Draws the section when it is open: after every redraw of the data, a change
// of a report's state, and a choice.
function renderActions(){
  if (!actionsOpen()) return;
  var x = ACT.f, snap = actionSnapshot(), now = new Date();
  // One display name for each person (33-staff-names.js), also for a saved one.
  if (x.me && !isTeamName(x.me)) x.me = staffName(x.me);
  var coverage = actionCoverageNow(now), all = actionRows(snap.records, x);
  // Nothing loaded is nothing to compare, and must not start a first copy.
  var changes = coverage.lists ? actionChangesNow(snap) : null;
  var changed = changes && actionChangeRows(changes, x.group === "changed" ? x : Object.assign({}, x, {kind: ""}), snap.records);
  var result = x.group === "changed" ? changed || {rows: [], groups: {}, kinds: {}, total: 0} : all;
  // What the buttons under Changed act on is what is drawn here, not what is
  // there when they run (7.96).
  ACT.shown = Object.assign({base: changes ? changes.data : null, taken: VISIT.taken, undo: VISIT.undo,
    whole: x.scope === "all" && !x.staff && !x.view && !x.priority && !x.q && !x.kind,
    restart: changes && x.since !== "prev" ? visitRestarts({ack: changes.data}, VISIT.taken.now) : []}, result);
  if (!ACT.limit) ACT.limit = CONFIG.ACTION_CENTER.ROWS;
  ACTION_SCOPES.forEach(function(s){
    var b = document.querySelector('[data-act-scope="' + s + '"]');
    b.setAttribute("aria-pressed", String(x.scope === s));
    if (s === "department") {
      var none = !Object.keys(actionDepartments(snap.records, x.me)).length;
      b.disabled = none && x.scope !== s;
      b.title = none ? "The loaded lists name no department for your work" : "Work of the departments your own work is in";
    }
  });
  var staff = actionStaffOptions(snap.records, x).map(function(n){
    // Two names can be kept, here and in My Work & Team: say which is that one.
    return [n, n + (x.scope !== "all" && WORK.person && x.me !== WORK.person && n === WORK.person ? " (as in My Work & Team)" : "")]; });
  document.getElementById("actStaffLabel").textContent = x.scope === "all" ? "Staff" : "My Name";
  setOptions(document.getElementById("actStaff"), (x.scope === "all" ? [["", "Everyone"], [UNASSIGNED_STAFF, "Unassigned"], [UNREPORTED_STAFF, "Assignment Not Reported"]] : [["", "Choose Your Name"]]).concat(staff), x.scope === "all" ? x.staff : x.me);
  setOptions(document.getElementById("actView"), [["", "All Lists"]].concat(REVIEW_TYPES.filter(function(v){ return intelRulesFor(v.track).length; })
    .map(function(v){ return [v.id, searchAllViewName(v)]; })), x.view);
  document.getElementById("actPriority").value = x.priority;
  document.getElementById("actSort").value = x.sort;
  var q = document.getElementById("actSearch");
  if (document.activeElement !== q) q.value = x.q;
  var noticeHtml = actionNoticeHtml(coverage, x, snap.records);
  var focus = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute("data-act-key");
  actionFill("actNotice", noticeHtml);
  document.getElementById("actNotice").classList.toggle("hidden", !noticeHtml);
  // Only the long list nobody asked for is left out: said, but no warning.
  document.getElementById("actNotice").classList.toggle("act-quiet", !coverage.doubtful.length && !coverage.missing.some(function(m){ return !m.onRequest; }));
  actionFill("actCards", actionCountsHtml(all, x, changed, coverage));
  actionFill("actKinds", x.group === "changed" ? actionChangeKindsHtml(result, x) : actionKindsHtml(result, x));
  actionFill("actChange", x.group === "changed" && changes ? actionChangeBarHtml(changes, result, x, staffAlike(snap.records), ACT.shown.restart) : "");
  // Its numbers are those of the lists they open, whatever is chosen below it.
  var plain = {scope: x.scope, me: x.me, staff: x.staff, view: "", priority: "", sort: x.sort, q: "", group: "", kind: "", since: x.since};
  var plainRows = actionRows(snap.records, plain);
  if (plainRows.groups.unchecked) coverage = Object.assign({}, coverage, {whole: false});
  var prefs = readActionPrefs(), brief = coverage.lists ? briefHtml(briefCounts(plainRows, actionChangeRows(changes, plain, snap.records)),
    x, prefs, visitTime(changes.since), chicagoDateIso(now), changes.apart.length, coverage, VISIT.first) : "";
  actionFill("actBrief", brief);
  document.getElementById("actBrief").classList.toggle("hidden", !brief);
  document.getElementById("actBriefShow").classList.toggle("hidden", !coverage.lists || prefs.briefOff !== chicagoDateIso(now));
  document.getElementById("actCount").textContent = fmtCount(result.rows.length) + (result.rows.length === 1 ? " record" : " records") +
    (result.total !== result.rows.length ? " of " + fmtCount(result.total) : "");
  document.getElementById("actAsOf").textContent = coverage.oldest ? "Data From " + freshTime(coverage.oldest, now) : "";
  actionFill("actBody", actionListHtml(result, x, ACT.limit, coverage));
  document.getElementById("actReset").classList.toggle("hidden", !actionChoicesSet(x));
  if (focus && !document.activeElement.closest("#actionsPanel, #drawer")) {
    var back = document.querySelector('#actionsPanel [data-act-key="' + cssEscape(focus) + '"]');
    if (back) back.focus({preventScroll: true});
  }
}
// Replaces a part only when its words change, so a screen reader and the
// focus are left alone by a refresh that brought nothing new.
function actionFill(id, html){
  var el = document.getElementById(id);
  if (ACT.drawn[id] === html) return;
  var key = el.contains(document.activeElement) && document.activeElement.outerHTML && ["data-act-group", "data-act-kind"].map(function(a){
    var v = document.activeElement.getAttribute(a); return v ? "[" + a + '="' + v + '"]' : ""; }).join("");
  el.innerHTML = ACT.drawn[id] = html;
  var again = key && el.querySelector(key);
  if (again) again.focus({preventScroll: true});
}
function actionChoicesSet(x){ return !!(x.q || x.group || x.kind || x.view || x.priority || (x.scope === "all" && x.staff)); }

// --- Choices ----------------------------------------------------------------
// Kept on this computer: whose work, and whether the dashboard opens here.
// The other choices last while the page is open.
function normalizeActionPrefs(v){
  var out = {open: false, scope: "all", me: "", briefOff: "", briefSkip: []};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  out.open = v.open === true;
  if (ACTION_SCOPES.indexOf(v.scope) >= 0) out.scope = v.scope;
  if (typeof v.me === "string" && v.me.length <= 120) out.me = v.me;
  if (typeof v.briefOff === "string" && /^\d{4}-\d\d-\d\d$/.test(v.briefOff)) out.briefOff = v.briefOff;
  if (Array.isArray(v.briefSkip)) out.briefSkip = BRIEF_ITEMS.map(function(b){ return b.id; }).filter(function(id){ return v.briefSkip.indexOf(id) >= 0; });
  return out;
}
function readActionPrefs(){
  try { return normalizeActionPrefs(JSON.parse(localStorage.getItem(ACTION_PREFS_KEY) || "null")); }
  catch (e) { return normalizeActionPrefs(null); }
}
function writeActionPrefs(change){
  var prefs = normalizeActionPrefs(Object.assign(readActionPrefs(), change));
  try { localStorage.setItem(ACTION_PREFS_KEY, JSON.stringify(prefs)); return true; }
  catch (e) { return false; }
}
function actionChoose(change){
  Object.assign(ACT.f, change);
  ACT.limit = CONFIG.ACTION_CENTER.ROWS;
  renderActions();
}

function copyActions(btn){
  var rows = ((ACT.shown || {}).rows || []).map(function(r){
    var f = r.main;
    if (!f) return copyRowLinked(["", r.id, r.p && r.p.address ? String(r.p.address).toUpperCase() : "", "", changeText(r.change), "", "", searchAllViewName(r.change.view)], 1, r.p || {record_id: r.id});
    return copyRowLinked([ACTION_PRIORITIES[r.priority], r.p.record_id, r.p.address ? String(r.p.address).toUpperCase() : "", f.action,
      (r.change ? [changeText(r.change)] : []).concat([f].concat(r.others).map(function(o){ return o.explanation; })).join("; "), actionStaffText(f), actionAgeText(r.days), searchAllViewName(reviewTypeDef(f.destination))], 1, r.p);
  });
  if (!rows.length) { flashLabel(btn, "Nothing to copy", 4000); return; }
  var c = actionCoverage(actionReports(), new Date()), note = c.missing.length || c.doubtful.length ?
    "This list may be incomplete. " + c.missing.map(function(m){ return m.name + " (" + m.why + ")"; }).concat(c.doubtful).join("; ") + ". Check Accela." : "";
  copyTable(listCopyTable(rows, ACTION_COPY_COLUMNS, note), function(ok){ flashLabel(btn, ok ? "Copied " + fmtCount(rows.length) + (rows.length === 1 ? " record" : " records") : "Could not copy", 4000); });
}
var ACTION_COPY_COLUMNS = ["Priority", "Permit", "Address", "Next Action", "Why", "Staff", "Days", "List"];

// --- Wiring -----------------------------------------------------------------
function onActionsOpen(){
  document.title = "Action Center – Permit Review Dashboard";
  ensureSources();
  renderActions();
  // Back from a list: the record it was opened on, in the same place.
  if (ACT.returnTo) {
    window.scrollTo(0, ACT.y);
    var btn = document.querySelector('#actBody [data-act-key="' + cssEscape(ACT.returnTo) + '"]');
    if (btn) btn.focus({preventScroll: true});
    ACT.returnTo = null;
  }
}
function wireActions(){
  var panel = document.getElementById("actionsPanel");
  if (!panel) return;
  registerLayoutSection({id: "act", label: "Action Center", layout: "actions", first: true, onOpen: onActionsOpen, onClose: function(){ document.title = "Permit Review Dashboard"; }});
  var prefs = readActionPrefs();
  ACT.f.scope = prefs.scope;
  ACT.f.me = prefs.me || WORK.person;
  document.getElementById("actStartHere").checked = prefs.open;
  panel.addEventListener("click", actionClick);
  panel.addEventListener("change", actionChange);
  document.getElementById("actSearch").addEventListener("input", function(){
    var value = this.value.trim();
    clearTimeout(ACT.typing);
    ACT.typing = setTimeout(function(){ actionChoose({q: value}); }, 150);
  });
  // Another window marked something: the counts here follow it.
  window.addEventListener("storage", function(ev){ if (!ev.key || ev.key === VISIT_KEY) renderActions(); });
  window.addEventListener("focus", visitShareAgain);
  if (prefs.open) openLayoutSection("act");
}
function actionClick(ev){
  function hit(sel){ return ev.target.closest(sel); }
  var b;
  if ((b = hit("[data-act-scope]"))) {
    var scope = b.getAttribute("data-act-scope");
    writeActionPrefs({scope: scope});
    actionChoose({scope: scope, staff: ""});
  } else if ((b = hit("[data-act-group]"))) {
    var g = b.getAttribute("data-act-group");
    actionChoose({group: ACT.f.group === g ? "" : g, kind: ""});
  } else if ((b = hit("[data-act-kind]"))) {
    var k = b.getAttribute("data-act-kind");
    actionChoose({kind: ACT.f.kind === k ? "" : k});
  } else if ((b = hit("[data-act-brief]"))) {
    var item = BRIEF_ITEMS.filter(function(i){ return i.id === b.getAttribute("data-act-brief"); })[0];
    actionChoose(Object.assign({q: "", view: "", priority: ""}, item.choose));
    document.getElementById("actCount").focus({preventScroll: true});
  } else if (hit("#actBriefHide")) { writeActionPrefs({briefOff: chicagoDateIso(new Date())}); renderActions(); document.getElementById("actBriefShow").focus({preventScroll: true}); }
  else if (hit("#actBriefShow")) { writeActionPrefs({briefOff: ""}); renderActions(); }
  else if (hit("#actSeen")) {
    actionVisit(function(shown){
      if (VISIT.taken === shown.taken) visitMark(shown.rows, shown.whole, new Date(), shown.base);
      else VISIT.notes.refused = "New data arrived while you marked, so nothing was marked. Look at the list again.";
    });
  } else if (hit("#actUnseen")) actionVisit(function(shown){ visitUndo(new Date(), shown.undo); });
  else if (hit("#actRestart")) actionVisit(function(shown){ visitRestart(new Date(), shown); });
  else if (hit("#actUnowned")) { writeActionPrefs({scope: "all"}); actionChoose({scope: "all", staff: UNREPORTED_STAFF, view: "", priority: "", q: "", group: "", kind: ""}); document.getElementById("actCount").focus({preventScroll: true}); }
  else if (hit("#actLoad")) actionLoad(false);
  else if (hit("#actLoadIssued")) actionLoad(true);
  else if (hit("#actReset")) actionChoose({q: "", group: "", kind: "", view: "", priority: "", staff: ""});
  else if ((b = hit("#actCopy"))) copyActions(b);
  else if (hit("#actPrint")) window.print();
  else if (hit(".act-more")) { ACT.limit += CONFIG.ACTION_CENTER.ROWS; renderActions(); }
  else if ((b = hit(".act-details"))) {
    var row = b.closest("tr");
    openDrawer(row.getAttribute("data-record-id"), b, null, row.getAttribute("data-view"));
  } else if ((b = hit(".act-view"))) {
    var tr = b.closest("tr");
    ACT.returnTo = b.getAttribute("data-act-key");
    ACT.y = window.scrollY;
    searchAllOpen(tr.getAttribute("data-view"), tr.getAttribute("data-record-id"));
  }
}
// Runs with what was drawn when the button was selected, whatever a refresh
// draws while another window finishes. A second one is not taken before the
// first is done and drawn: the person has not seen what it would act on.
function actionVisit(work){
  var shown = ACT.shown;
  if (ACT.visiting) return;
  ACT.visiting = true;
  visitLocked(function(){ work(shown); }, function(){ ACT.visiting = false; visitShare(); renderActions(); document.getElementById("actCount").focus({preventScroll: true}); });
}
function actionChange(ev){
  var el = ev.target, v = el.value;
  if (el.id === "actStaff") {
    if (ACT.f.scope === "all") actionChoose({staff: v});
    else { writeActionPrefs({me: v}); actionChoose({me: v}); }
  } else if (el.id === "actView") actionChoose({view: v});
  else if (el.id === "actPriority") actionChoose({priority: v});
  else if (el.id === "actSort") actionChoose({sort: v});
  else if (el.id === "actSince") actionChoose({since: v});
  else if (el.getAttribute("data-act-brief-item")) {
    var id = el.getAttribute("data-act-brief-item"), skip = readActionPrefs().briefSkip.filter(function(i){ return i !== id; });
    writeActionPrefs({briefSkip: el.checked ? skip : skip.concat(id)}); renderActions();
    var menu = document.querySelector("#actBrief details");     // still open, on the same box
    if (menu) { menu.open = true; menu.querySelector('[data-act-brief-item="' + id + '"]').focus(); }
  }
  else if (el.id === "actStartHere") {
    if (!writeActionPrefs({open: el.checked})) { el.checked = !el.checked; return; }
    // One place to open on: Inspections gives way.
    var other = readArrivalPrefs();
    if (el.checked && other.open) {
      other.open = false;
      writeArrivalPrefs(other);
      document.getElementById("arrStartHere").checked = false;
    }
  }
}
