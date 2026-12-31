// ============================================================================
// REPORT A PROBLEM: WHERE THE PERSON WAS AND WHAT THEY DID (6.94)
// ============================================================================
// A report used to name the view and nothing else, so the first reply to
// almost every report was a question: what had you searched for, which cards
// or queue were chosen, what had you just clicked, which permit? This part
// keeps the answers so the report can carry them:
//   - the selections on screen now (problemSelections): search, cards, queue,
//     reviewers, groups, task type, the count line, and on Inspections the
//     day, the inspectors and the display choices;
//   - a short trail of the last PROBLEM_TRAIL_MAX actions (problemTrail):
//     which control was used and when, named by its id or its fixed label,
//     never by what was typed and never by text inside a permit row or the
//     Full details window (those hold addresses, names and contacts);
//   - counts kept on this computer of which views are opened and which
//     controls are used (problemUsage), so reports and ideas also show where
//     staff spend their time. Counts only, never record data.
// What the person typed in the search box and the staff names they filtered
// by go in only while "Include my search and filter names" is ticked.

var PROBLEM_TRAIL_MAX = 25;
var PROBLEM_USAGE_KEY = "permit-dash-usage";
var PROBLEM_USAGE_MAX_KEYS = 80;
var PROBLEM_TRAIL = { items: [], where: "" };

// Controls named by what they do, by class (their own text can hold a
// permit number, an address or a person's name, so it is never read). A name
// is also what its use is counted under on this computer, so it stays when a
// button is reworded ("Create Email").
var PROBLEM_ROW_CONTROLS = { "pid": "permit link", "pid-copy": "copy permit number", "addr": "copy address",
  "balance": "copy balance", "age": "age sort", "cp": "copy phone", "cbtn": "contact panel",
  "tmpl-toggle": "template list", "emailsel": "Create Email", "details-btn": "Full Details",
  "arr-toggle": "fold or unfold a group", "arr-rv-filter": "results tile" };
// Choices whose value is a fixed word of the dashboard (a view id, a card, a
// queue, a district, a task type, a sort), safe to name in the trail.
var PROBLEM_VALUE_CLASSES = ["f-cat", "f-needsub", "f-hgrp"];
var PROBLEM_VALUE_IDS = ["queuePreset", "landTaskType", "arrSort", "arrCategory", "arrStatus", "arrReviewShow", "accelaModuleSetting"];
var PROBLEM_VALUE_NAMES = ["rt", "density", "theme", "section"];

function problemPlain(v, n){
  return String(v === undefined || v === null ? "" : v).replace(/[^\x20-\x7e]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
}

// "h:mm:ss AM" in this computer's clock (the trail is read beside the
// person's own account of when it happened).
function problemClock(d){
  var h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
  return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s + (h < 12 ? " AM" : " PM");
}

// "2026-12-17 9:02:11 AM local (UTC-06:00)". Pure apart from the computer's
// time zone, which is the point.
function problemLocalStamp(d){
  var off = -d.getTimezoneOffset(), sign = off < 0 ? "-" : "+", a = Math.abs(off);
  var hh = Math.floor(a / 60), mm = a % 60;
  var mon = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + "-" + (mon < 10 ? "0" : "") + mon + "-" + (day < 10 ? "0" : "") + day + " " +
    problemClock(d) + " local (UTC" + sign + (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm + ")";
}

// How a control is named in the trail and the usage counts, or "" for an
// element that is not a control: its id, its action, or its class and the
// part of the page it is in. Never its text or label.
function problemControlName(el){
  if (!el || !el.closest) return "";
  var ctl = el.closest("button, a, summary, select, input, textarea, [role=button]");
  if (!ctl) return "";
  var tag = ctl.tagName.toLowerCase();
  var inRow = ctl.closest("[data-record-id], .cpanel");
  var inDrawer = ctl.closest("#drawer");
  var where = inDrawer ? "Full Details: " : inRow ? "permit row: " : "";
  var classes = String(ctl.getAttribute("class") || "").split(/\s+/).filter(Boolean);
  for (var i = 0; i < classes.length; i++) {
    if (Object.prototype.hasOwnProperty.call(PROBLEM_ROW_CONTROLS, classes[i])) return where + PROBLEM_ROW_CONTROLS[classes[i]];
  }
  var name;
  // Inside a row or Full details an id can carry the permit number.
  if (ctl.id && !inRow && !inDrawer) name = "#" + problemPlain(ctl.id, 40);
  else if (ctl.getAttribute("data-act")) name = tag + "[" + problemPlain(ctl.getAttribute("data-act"), 20) + "]";
  else name = tag + (classes.length ? "." + problemPlain(classes[0], 30) : "");
  // The section of the page it sits in, when the control has no id of its own.
  if (!ctl.id && !inRow && !inDrawer) {
    var box = ctl.parentElement && ctl.parentElement.closest("[id]");
    if (box && box.id) name += " in #" + box.id;
  }
  return where + name;
}

// The value a change set, when it is a fixed word of the dashboard.
function problemControlValue(el){
  if (!el || !el.tagName) return "";
  var tag = el.tagName.toLowerCase(), type = String(el.type || "").toLowerCase();
  if (type === "checkbox") {
    var own = PROBLEM_VALUE_CLASSES.some(function(c){ return el.classList && el.classList.contains(c); });
    return (own ? problemPlain(el.value, 40) + " " : "") + (el.checked ? "on" : "off");
  }
  if (type === "radio") return PROBLEM_VALUE_NAMES.indexOf(el.name) >= 0 ? problemPlain(el.value, 40) : "";
  if (tag === "select" && PROBLEM_VALUE_IDS.indexOf(el.id) >= 0) return problemPlain(el.value, 40) || "(any)";
  return "";
}

function noteProblemAction(text, at){
  var t = problemPlain(text, 120);
  if (!t) return;
  PROBLEM_TRAIL.items.push({ at: at || new Date(), text: t });
  if (PROBLEM_TRAIL.items.length > PROBLEM_TRAIL_MAX) PROBLEM_TRAIL.items.shift();
}

// --- Counts kept on this computer (staff work patterns, for new features).
function problemUsageRead(){
  try {
    var u = JSON.parse(localStorage.getItem(PROBLEM_USAGE_KEY) || "null");
    if (u && typeof u === "object" && !Array.isArray(u) && typeof u.since === "string" &&
        u.views && typeof u.views === "object" && u.actions && typeof u.actions === "object") return u;
  } catch (e) { /* storage blocked or edited: start again */ }
  return { since: new Date().toISOString().slice(0, 10), views: {}, actions: {} };
}

// A name counted before under other capitals keeps its count (7.66: labels
// were given capitals, and views are counted under theirs). Pure.
function problemUsageKey(map, k){
  if (Object.prototype.hasOwnProperty.call(map, k)) return k;
  return Object.keys(map).filter(function(old){ return old.toLowerCase() === k.toLowerCase(); })[0] || k;
}

function problemUsageAdd(group, key){
  var k = problemPlain(key, 80);
  if (!k) return;
  try {
    var u = problemUsageRead(), map = u[group];
    k = problemUsageKey(map, k);
    if (!Object.prototype.hasOwnProperty.call(map, k) && Object.keys(map).length >= PROBLEM_USAGE_MAX_KEYS) return;
    var n = map[k];
    map[k] = (typeof n === "number" && isFinite(n) && n >= 0 ? Math.floor(n) : 0) + 1;
    localStorage.setItem(PROBLEM_USAGE_KEY, JSON.stringify(u));
  } catch (e) { /* storage blocked: counts are a convenience */ }
}

// The most used entries, "name n", highest first (pure).
function problemUsageTop(map, n){
  return Object.keys(map || {}).filter(function(k){
    return typeof map[k] === "number" && isFinite(map[k]) && map[k] > 0;
  }).sort(function(a, b){ return map[b] - map[a] || (a < b ? -1 : 1); }).slice(0, n).map(function(k){
    return problemPlain(k, 80) + " " + Math.floor(map[k]);
  });
}

function problemUsageLines(u){
  if (!u) return ["Use on this computer: not kept"];
  var views = problemUsageTop(u.views, 12), actions = problemUsageTop(u.actions, 15);
  if (!views.length && !actions.length) return ["Use on this computer: nothing counted yet"];
  return ["Use on this computer since " + problemPlain(u.since, 10) + " (counts only):",
    "- views opened: " + (views.join("; ") || "none"),
    "- controls used most: " + (actions.join("; ") || "none")];
}

// --- The selections on screen now. Pure: `s` is gathered by problemSelections.
function problemSelectionLines(s, includeNames){
  var lines = [];
  var quote = function(v){ v = problemPlain(v, 80); return v ? "\u201c" + v + "\u201d" : "none"; };
  var names = function(list, noun){
    if (!list || !list.length) return "none";
    return includeNames ? list.map(function(n){ return problemPlain(n, 60); }).join(", ")
      : list.length + " " + noun + (list.length === 1 ? "" : "s") + " (names left out)";
  };
  var fixed = function(list){ return list && list.length ? list.map(function(n){ return problemPlain(n, 60); }).join(", ") : "none"; };
  if (s.layout === "routes") {
    lines.push("Inspections view: " + (s.mode === "review" ? "earlier day's results" + (s.reviewDate ? " for " + problemPlain(s.reviewDate, 10) : "") : "today's inspections"));
    lines.push("Search: " + (includeNames ? quote(s.search) : s.search ? "(left out)" : "none"));
    if (s.mode === "review") {
      lines.push("Inspector: " + (s.reviewInspector ? (includeNames ? problemPlain(s.reviewInspector, 60) : "one chosen (name left out)") : "all") +
        "; show: " + (problemPlain(s.reviewShow, 30) || "all"));
    } else {
      lines.push("Inspectors: " + names(s.inspectors, "inspector") + "; category: " + fixed(s.categories) +
        "; status: " + fixed(s.statuses) + "; hide completed: " + (s.hideDone ? "yes" : "no") + "; sort: " + (problemPlain(s.sort, 20) || "route"));
    }
    lines.push("Folded groups: " + (s.foldedAll ? "all" : (s.folded || 0)));
  } else if (s.layout === "actions") {
    lines.push("Work shown: " + problemPlain(s.scope, 20) + "; staff: " + (s.staff ? (includeNames ? problemPlain(s.staff, 60) : "one chosen (name left out)") : "all"));
    lines.push("Search: " + (includeNames ? quote(s.search) : s.search ? "(left out)" : "none"));
    lines.push("Card: " + (problemPlain(s.group, 20) || "all") + "; kind: " + (problemPlain(s.kind, 20) || "all") + "; list: " + (problemPlain(s.view, 20) || "all") +
      "; priority: " + (problemPlain(s.priority, 2) || "all") + "; sort: " + problemPlain(s.sort, 20));
  } else {
    lines.push("Search: " + (includeNames ? quote(s.search) : s.search ? "(left out)" : "none"));
    lines.push("Cards: " + fixed(s.cats) + (s.needSubs && s.needSubs.length ? " (" + fixed(s.needSubs) + ")" : ""));
    lines.push("Queue: " + (problemPlain(s.preset, 40) || "all") +
      (s.preset === "mine" ? ", reviewer " + (s.myReviewer ? (includeNames ? problemPlain(s.myReviewer, 60) : "(name left out)") : "not chosen") : ""));
    lines.push("Staff: " + names(s.revs, "name"));
    if (s.groups && s.groups.length) lines.push("Groups: " + fixed(s.groups));
    if (s.taskType) lines.push("Task type: " + problemPlain(s.taskType, 60));
  }
  if (s.count) lines.push("Shown: " + problemPlain(s.count, 80) + (s.capped ? "; " + s.capped + " more not drawn yet (Show more)" : ""));
  lines.push("Full Details window: " + (s.drawerOpen ? "open" : "not open"));
  return lines;
}

// The count line in words: the report keeps plain characters only, so a number
// that is not known (countbarHtml) is said, "not known (loading) of 3 permits shown".
function problemCountText(bar){
  var seen = bar.cloneNode(true);
  seen.querySelectorAll(".visually-hidden").forEach(function(e){ e.remove(); });
  var text = seen.textContent, say = countSay(text.charAt(0));
  return say ? "not known (" + say + ")" + ((/ of .*/.exec(text) || [""])[0]) : text;
}

function problemSelections(){
  var s = {};
  var section = sectionDef(_layoutSection || sectionOf(reviewType()));
  if (section && section.layout === "actions") {
    s.layout = section.layout;
    var a = ACT.f;
    s.scope = a.scope; s.staff = a.scope === "all" ? a.staff : a.me; s.search = a.q; s.group = a.group; s.kind = a.kind; s.view = a.view; s.priority = a.priority; s.sort = a.sort;
    s.count = document.getElementById("actCount").textContent;
  } else if (section && section.layout) {
    s.layout = section.layout;
    var c = typeof readArrivalControls === "function" ? readArrivalControls() : {};
    s.mode = ARV.mode; s.search = c.search; s.inspectors = c.inspectors; s.categories = c.categories;
    s.statuses = c.statuses; s.hideDone = c.hideDone; s.sort = c.sort;
    var r = arrivalReviewOpts();
    s.reviewInspector = r.inspector; s.reviewShow = r.show;
    var dateEl = document.getElementById("arrReviewDate");
    s.reviewDate = dateEl ? dateEl.value : "";
    var folded = s.mode === "review" ? ARV.collapsed : (typeof ARR === "object" && ARR.collapsed) || {};
    s.foldedAll = !!(folded && folded["*"]);
    s.folded = Object.keys(folded || {}).filter(function(k){ return k !== "*" && folded[k]; }).length;
  } else {
    var f = readFilters();
    s.search = document.getElementById("q").value.trim();
    s.cats = f.cats; s.needSubs = f.needSubs; s.revs = f.revs; s.groups = f.groups; s.taskType = f.landTaskType;
    s.preset = document.getElementById("queuePreset").value; s.myReviewer = f.myReviewer;
    var bar = document.getElementById("countbar");
    s.count = bar ? problemCountText(bar) : "";
    s.capped = listRows().filter(function(r){ return r.classList.contains("rec-capped") && !r.classList.contains("hidden"); }).length;
  }
  var drawer = document.getElementById("drawer");
  s.drawerOpen = !!(drawer && !drawer.classList.contains("hidden") && _drawer.id !== null);
  return s;
}

// The incomplete-information notes for the open view (6.92), as lines.
function problemIncompleteLines(list){
  if (!list || !list.length) return ["Incomplete information: none flagged"];
  return ["Incomplete information:"].concat(list.map(function(x){ return "- " + problemPlain(x.detail, 240); }));
}

// How each report failed, by stage and code only (never its message).
// `reports` is REPORT_SOURCES (each provider keeps its last error).
function problemSourceErrorLines(reports){
  var out = [];
  Object.keys(reports || {}).forEach(function(id){
    var err = reports[id] && reports[id].error;
    if (!err) return;
    var label = reports[id].label || id;
    out.push("- " + problemPlain(label, 60) + ": " + problemErrorCode(err));
  });
  return out.length ? ["Report failures:"].concat(out) : [];
}

// "fetch, HTTP 502" / "fetch, timed out" / "fetch, no connection" / "parse".
function problemErrorCode(err){
  var stage = ["fetch", "parse", "file", "render", "schema", "dependency"].indexOf(err.stage) >= 0 ? err.stage : "unknown stage";
  var bits = [stage];
  var m = /^HTTP (\d{3})\b/.exec(String(err.message || ""));
  if (m) bits.push("HTTP " + m[1]);
  if (err.timedOut) bits.push("timed out");
  if (err.network) bits.push("no connection");
  if (err.unsupported) bits.push("not supported by this version");
  if (err.limit) bits.push("too large");
  return bits.join(", ");
}

// Settings and setup that change what the person sees.
function problemSetupLines(server, pageStarted, now){
  var lines = [];
  var minutes = function(n){ return n < 60 ? n + " min" : Math.floor(n / 60) + " h " + (n % 60) + " min"; };
  var pageMin = Math.max(0, Math.floor((now - pageStarted) / 60000));
  var run = server && server.app ? {"desktop app": "the desktop app", "console": "a console window (Start_Dashboard)",
    "service": "the background service"}[server.app] || "unknown" : "unknown (an older server, or opened from a file)";
  lines.push("Running in: " + run + "; page open " + minutes(pageMin) +
    (server && typeof server.server_minutes === "number" ? "; server running " + minutes(Math.max(0, Math.floor(server.server_minutes))) : "") +
    (server && server.python ? "; Python " + problemPlain(server.python, 8) : ""));
  if (server && server.sources && typeof server.sources === "object") {
    lines.push("Data source settings: main " + problemPlain(server.sources.main, 12) + ", Historic " + problemPlain(server.sources.historic, 12) +
      ", Site Plan " + problemPlain(server.sources.land_use, 12));
  }
  return lines;
}

function problemDisplayLine(){
  var root = document.documentElement;
  var views = 0;
  try { views = Object.keys(savedViewMap()).length; } catch (e) { views = 0; }
  var defaults = false;
  try { defaults = !!localStorage.getItem(ARRIVAL_PREFS_KEY); } catch (e2) { defaults = false; }
  return "Display: theme " + problemPlain(root.getAttribute("data-theme") || "light", 10) + ", density " +
    problemPlain(root.getAttribute("data-density") || "standard", 12) + "; saved filters for " + views +
    (views === 1 ? " view" : " views") + "; Inspections defaults " + (defaults ? "saved" : "not saved");
}

// After any action: say when the person moved to another view.
function problemNoteWhere(){
  var where;
  try { where = problemWhere(); } catch (e) { return; }
  if (where === PROBLEM_TRAIL.where) return;
  PROBLEM_TRAIL.where = where;
  noteProblemAction("now in " + where);
  problemUsageAdd("views", where);
}

function problemTrailLines(items){
  if (!items || !items.length) return ["Recent actions: none recorded"];
  return ["Recent actions (oldest first, this computer's clock):"].concat(items.map(function(a){
    return "- " + problemClock(a.at) + " " + a.text;
  }));
}

function wireProblemTrail(){
  PROBLEM_TRAIL.where = "";
  setTimeout(problemNoteWhere, 0);
  document.addEventListener("click", function(ev){
    var t = ev.target;
    if (!t || !t.closest || t.closest("#problemDialog")) return;
    var ctl = t.closest("button, a, summary, [role=button]");
    if (!ctl) return;                       // inputs and selects are noted on change
    var name = problemControlName(ctl);
    if (!name) return;
    noteProblemAction("clicked " + name);
    problemUsageAdd("actions", name);
    setTimeout(problemNoteWhere, 0);
  }, true);
  document.addEventListener("change", function(ev){
    var t = ev.target;
    if (!t || !t.closest || t.closest("#problemDialog")) return;
    var name = problemControlName(t);
    if (!name) return;
    var value = problemControlValue(t);
    noteProblemAction("changed " + name + (value ? " to " + value : ""));
    problemUsageAdd("actions", name);
    setTimeout(problemNoteWhere, 0);
  }, true);
}
