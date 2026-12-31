// ============================================================================
// REPORT A PROBLEM (6.57)
// ============================================================================
// Problem reports used to arrive as "the dashboard is broken", and finding out
// why meant someone at that PC running --diagnose and reading Support details
// aloud. "Report a problem" (in Support details and on the error screen) puts
// all of that into an email draft instead:
//   - what the person typed;
//   - where they were (section and view), the browser and the window size;
//   - the Support details lines (supportSummaryLines);
//   - where the page's recent errors happened (errorLocation: the error type
//     and function names, never the message);
//   - on request, the connection checks of --diagnose (/diagnostics.json,
//     without the database counts).
// Automatic fields omit record data and paths, like Support details. The
// free-form description is included as entered, so the person reviews the text
// before the draft is made, and nothing is ever sent on its own: it opens in
// their mail program like the contact emails. The address comes from
// support_email in launcher_settings.ini (/support.json); blank leaves the
// draft without a recipient.
//
// 6.94: most reports still needed a reply before anything could be fixed, so
// the dialog now asks for what is needed (the kind of report, what the person
// was trying to do, what they expected, what happened, how often, how much it
// affects their work, and the permit it happened on) and the report adds what
// the page knows (C6-problem-context.js): the selections on screen, the last
// actions, the incomplete-information notes, each report's failure stage and
// code, how this computer runs the dashboard, the server's recent warnings
// (/support_log.json, scrubbed on the server), and counts of which views and
// controls are used here. "An idea or request" uses the same dialog, so staff
// can say what would help with the work they were doing. The checks run on
// their own when a report the open view needs has failed.

var PROBLEM = { email: "", checks: null, checking: false, errors: [], run: 0, abort: null,
  server: null, log: null, lastRecord: "", pageStarted: new Date() };

// Each kind of report asks its own three questions. "often" names the
// frequency choices.
var PROBLEM_OFTEN = ["This is the first time", "Sometimes", "Every time I do this"];
var PROBLEM_USE_OFTEN = ["Every day", "A few times a week", "Now and then"];
var PROBLEM_IMPACT = ["I cannot do my work", "I can work around it", "It is not urgent"];
var PROBLEM_KINDS = [
  {id: "error", label: "Something shows an error or will not load", trying: "What were you trying to do?",
    expected: "What did you expect to happen?", what: "What happened instead? Copy any message on the screen word for word."},
  {id: "data", label: "Information is wrong or missing", trying: "What were you looking for?",
    expected: "What should it show? (For example, what Accela shows.)", what: "What does the dashboard show instead?"},
  {id: "slow", label: "It is slow", trying: "What were you doing when it was slow?",
    expected: "About how long did it take?", what: "Anything else you noticed?"},
  {id: "hard", label: "It is hard to use or confusing", trying: "What were you trying to do?",
    expected: "What did you expect?", what: "What made it hard?"},
  {id: "idea", label: "An idea or a request for something new", trying: "What part of your work is this for?",
    expected: "What would help? (A view, a filter, a column, a button, an email, a total...)",
    what: "How do you do it today without it?", useOften: true},
  {id: "other", label: "Something else", trying: "What were you trying to do?",
    expected: "What did you expect?", what: "What happened?"}
];

function problemKind(id){
  for (var i = 0; i < PROBLEM_KINDS.length; i++) if (PROBLEM_KINDS[i].id === id) return PROBLEM_KINDS[i];
  return null;
}

// A permit or record number as typed: letters, digits and dashes only.
function problemRecordId(v){
  var t = String(v || "").trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{2,39}$/.test(t) ? t : "";
}
var PROBLEM_MAX_ERRORS = 5;
var PROBLEM_MAX_TEXT = 2000;          // what the person types, at most
var PROBLEM_MAX_CHECKS = 40;          // more than --diagnose has ever listed

// SUP1 (6.67): the report must stay usable when the thing being reported is
// broken. A hung report server used to leave "Checking the connections" up
// for as long as the browser waited, a second window queued behind the first
// run, an unexpected answer was printed as if it were checks, and a failed
// report-server check read as a fault on a computer that loads everything
// from the database and only keeps the report server as a backup. So: the
// page stops waiting after CONFIG.PROBLEM_CHECKS_TIMEOUT_MS, the server
// answers "busy" at once while a run is going and labels an earlier run
// "cached", only answers of the expected shape are used, and each report
// check carries its role on this computer (primary / backup / unused),
// weighed against what this page actually loaded.

// The answer, kept only if it has the shape the server sends; plain short
// text in every field. null for anything else.
function validDiagnostics(report){
  if (!report || typeof report !== "object" || Array.isArray(report)) return null;
  if (report.state === "busy") return { state: "busy" };
  if (["pass", "fail", "incomplete"].indexOf(report.result) < 0) return null;
  if (!Array.isArray(report.checks) || report.checks.length > PROBLEM_MAX_CHECKS) return null;
  var checks = [];
  for (var i = 0; i < report.checks.length; i++) {
    var c = report.checks[i];
    if (!c || typeof c !== "object") return null;
    if (typeof c.check !== "string" || !/^[a-z_]{1,40}$/.test(c.check)) return null;
    if (["pass", "fail", "skipped"].indexOf(c.status) < 0) return null;
    if (typeof c.message !== "string" || c.message.length > 300) return null;
    if (c.role !== undefined && ["primary", "backup", "unused"].indexOf(c.role) < 0) return null;
    checks.push({ check: c.check, status: c.status, message: c.message, role: c.role });
  }
  var out = { result: report.result, checks: checks };
  if (report.state === "fresh" || report.state === "cached") out.state = report.state;
  var age = report.age_seconds;
  if (typeof age === "number" && isFinite(age) && age >= 0) out.age_seconds = Math.floor(age);
  if (report.arrivals && typeof report.arrivals === "object" && !Array.isArray(report.arrivals)) out.arrivals = report.arrivals;
  var w = validWorkerStats(report.sql_workers);
  if (w) out.sql_workers = w;
  return out;
}

// The database query processes' counts (PERF2, 6.68): kept only when every
// field is what the server sends (a yes/no and small whole numbers), so
// nothing else can ride along into the report.
var PROBLEM_WORKER_COUNTS = ["started", "reused", "answered", "failed", "timed_out", "idle_ended", "fallbacks", "waiting", "busy"];
function validWorkerStats(w){
  if (!w || typeof w !== "object" || Array.isArray(w) || typeof w.running !== "boolean") return null;
  var out = { running: w.running };
  for (var i = 0; i < PROBLEM_WORKER_COUNTS.length; i++) {
    var k = PROBLEM_WORKER_COUNTS[i], v = w[k];
    if (v === undefined) continue;
    if (typeof v !== "number" || v < 0 || v > 1e9 || Math.floor(v) !== v) return null;
    out[k] = v;
  }
  return out;
}

// One information line; it never changes the checks' result.
function workerStatsLine(w){
  if (!w) return null;
  if (!w.running) return "- database query processes (information): not kept running here; fallbacks " + (w.fallbacks || 0);
  return "- database query processes (information): started " + (w.started || 0) + ", reused " + (w.reused || 0) +
    ", answered " + (w.answered || 0) + ", failed " + (w.failed || 0) + ", timed out " + (w.timed_out || 0) +
    ", ended when idle " + (w.idle_ended || 0) + ", fallbacks " + (w.fallbacks || 0) +
    "; now waiting " + (w.waiting || 0) + ", busy " + (w.busy || 0);
}

// Which page report each report-server check stands behind.
var PROBLEM_CHECK_REPORT = { ssrs: "main", ssrs_historic: "historic", ssrs_land_use: "landuse" };

// The checks weighed against this page (pure; reports is STATE.reports).
// A failed backup check is not a fault while that report loaded from the
// database; an unused one never is. overall: pass, backup (pass, but a
// backup is down), fail, or incomplete.
function problemCheckSummary(report, reports){
  var notes = [], failed = false, skipped = false, backupDown = false;
  (report.checks || []).forEach(function(c){
    if (c.status === "skipped") { skipped = true; return; }
    if (c.status !== "fail") return;
    var meta = (reports || {})[PROBLEM_CHECK_REPORT[c.check]];
    if (c.role === "unused") {
      notes.push(c.check + ": not used on this computer (it reads the database only)");
    } else if (c.role === "backup" && meta && meta.ok && meta.via === "database") {
      backupDown = true;
      notes.push(c.check + ": the backup report server is unavailable; not needed now (this page loaded from the database)");
    } else {
      failed = true;
    }
  });
  var overall = failed ? "fail" : skipped ? "incomplete" : backupDown ? "backup" : "pass";
  return { overall: overall, notes: notes };
}

var PROBLEM_OVERALL = {
  pass: "everything checked works",
  backup: "works; a backup source is unavailable",
  fail: "something the dashboard needs failed",
  incomplete: "some checks could not run here"
};

function problemAgeText(seconds){
  var m = Math.round((seconds || 0) / 60);
  return m < 1 ? "under a minute ago" : m === 1 ? "1 minute ago" : m + " minutes ago";
}

// Remember where an uncaught page error happened (not its message).
function notePageError(err, at){
  var where = errorLocation(err);
  PROBLEM.errors.push({ at: at || new Date(), where: where });
  if (PROBLEM.errors.length > PROBLEM_MAX_ERRORS) PROBLEM.errors.shift();
  noteProblemAction("page error: " + where, at);
}

// "Edge 131", "Chrome 131", or "Other browser": the name and major version
// only, never the whole user-agent string.
function browserLine(ua){
  var s = String(ua || "");
  var m = /\bEdg\/(\d+)/.exec(s);
  if (m) return "Edge " + m[1];
  m = /\bFirefox\/(\d+)/.exec(s);
  if (m) return "Firefox " + m[1];
  m = /(?:\b|Headless)Chrome\/(\d+)/.exec(s);
  if (m) return "Chrome " + m[1];
  return "Other browser";
}

// The --diagnose checks as lines. The server's report is already allowlisted
// (fixed messages, no paths or raw errors); this keeps only plain short text
// in case an older or damaged answer arrives.
function diagnosticsLines(report, reports){
  if (!report) return ["Connection checks: not run"];
  if (report.error) return ["Connection checks: could not run (" + report.error + ")"];
  var plain = function(v, n){ return String(v === undefined || v === null ? "" : v).replace(/[^\x20-\x7e]/g, " ").slice(0, n); };
  var sum = problemCheckSummary(report, reports);
  var lines = ["Connection checks: " + plain(report.result, 20) + " (for this page: " + PROBLEM_OVERALL[sum.overall] + ")" +
    (report.state === "cached" ? ", from a run " + problemAgeText(report.age_seconds) : "")];
  (report.checks || []).forEach(function(c){
    lines.push("- " + plain(c.check, 60) + ": " + plain(c.status, 20) + (c.role ? " [" + plain(c.role, 10) + "]" : "") + ". " + plain(c.message, 300));
  });
  sum.notes.forEach(function(n){ lines.push("  note: " + plain(n, 200)); });
  // The Inspections state (information only; it never fails the checks).
  var a = report.arrivals;
  if (a && typeof a === "object") {
    var model = a.model_available
      ? plain(a.model_version, 40) + " (" + plain(a.model_short_hash, 20) + "), calibrated through " +
        plain(a.calibrated_through, 10) + ", from the " + (a.model_origin === "last_good" ? "saved copy on this computer" : "shared folder") +
        (a.model_stale ? ", not recalibrated recently" : "")
      : "not available (" + plain(a.model_category || "unknown", 30) + ")";
    // 6.70: which routes this server reads, how its latest read went, and
    // whether times are switched on (arrival_routes / arrival_times).
    var source = {live: "live from Accela", not_verified: "off", synthetic: "a synthetic test file"}[a.route_source] ||
      plain(a.route_source || "unknown", 20);
    var whole = function(v){ return typeof v === "number" && isFinite(v) && v >= 0 && Math.floor(v) === v; };
    var ago = whole(a.route_read_minutes_ago) ? ", " + a.route_read_minutes_ago + " min ago" : "";
    var read = !a.route_read ? "no read since the app started"
      : a.route_read === "ok" ? "last read ok" + (whole(a.route_stops) ? ", " + a.route_stops + " stops" : "") + ago
      : "last read failed (" + plain(a.route_read, 20) + ")" + ago;
    var times = a.times === "on" ? "times on" : a.times === "off" ? "times off (route order only)" : "times unknown";
    // 6.80: whether today's read also read entered results (live progress).
    if (a.route_progress === "read") read += ", results read";
    else if (a.route_progress === "unavailable") read += ", results unavailable";
    // How the projected legs measured distance: the geocode coverage in use.
    // 6.71: "coords" = Accela's own address coordinates (absent from an
    // older server's report, then not shown).
    var L = a.route_legs;
    var legs = L && typeof L === "object" && whole(L.geocode) && whole(L.street) && whole(L.none)
      ? "; distance " + (whole(L.coords) ? L.coords + " by Accela coordinates, " : "") + L.geocode + " geocoded, " +
        L.street + " by house number, " + L.none + " unknown" : "";
    if (L && whole(L.road_network) && whole(L.drive_fallback) && (L.road_network || L.drive_fallback)) {
      legs += "; travel " + L.road_network + " by street network, " + L.drive_fallback + " estimated fallback";
    }
    lines.push("- inspections (information): routes " + source + "; " + read + legs + "; " + times + "; model " + model);
  }
  var workers = workerStatsLine(report.sql_workers);
  if (workers) lines.push(workers);
  return lines;
}

function problemSubject(version){
  return "Permit Dashboard problem report (v" + (version || "unknown") + ")";
}

// The whole message. Pure: everything it reports is passed in. The person's
// answers come first, then where they were and what they did, then the
// dashboard's own state, so the top of the email reads as a report.
function problemReportText(info){
  var clip = function(v){ return String(v || "").trim().slice(0, PROBLEM_MAX_TEXT); };
  var kind = problemKind(info.kind);
  var what = clip(info.what);
  var lines = ["Kind of report: " + (kind ? kind.label : "(not chosen)"), ""];
  var ask = kind || PROBLEM_KINDS[0];
  if (info.trying !== undefined) lines.push(ask.trying, clip(info.trying) || "(not answered)", "");
  if (info.expected !== undefined) lines.push(ask.expected, clip(info.expected) || "(not answered)", "");
  lines.push("What happened:", what || "(not described)", "");
  var often = PROBLEM_OFTEN.concat(PROBLEM_USE_OFTEN).indexOf(info.often) >= 0 ? info.often : "";
  var impact = PROBLEM_IMPACT.indexOf(info.impact) >= 0 ? info.impact : "";
  if (info.often !== undefined) lines.push((kind && kind.useOften ? "How often it would be used: " : "How often: ") + (often || "(not answered)"));
  if (info.impact !== undefined) lines.push("Effect on work: " + (impact || "(not answered)"));
  if (info.record !== undefined) lines.push("Permit or record: " + (problemRecordId(info.record) || "(not given)"));
  if (info.often !== undefined || info.record !== undefined) {
    lines.push("[If you took a screenshot, paste it here (Ctrl+V).]", "");
  }
  lines.push("Where: " + info.where);
  lines = lines.concat(info.selections || []);
  if (info.incomplete) lines = lines.concat(info.incomplete);
  lines.push("When: " + (info.at ? (info.local ? info.local + "; " : "") + info.at.toISOString() : "unknown"));
  lines.push("Browser: " + info.browser + ", window " + info.screen);
  lines = lines.concat(info.setup || []);
  lines.push("");
  if (info.trail) lines = lines.concat(info.trail, [""]);
  lines = lines.concat(info.summary || []);
  if (info.sourceErrors && info.sourceErrors.length) lines = lines.concat(info.sourceErrors);
  lines.push("");
  if (!info.errors || !info.errors.length) lines.push("Recent page errors: none");
  else {
    lines.push("Recent page errors:");
    info.errors.forEach(function(e){ lines.push("- " + e.at.toISOString() + " " + e.where); });
  }
  if (info.serverLog !== undefined) {
    lines.push("");
    lines = lines.concat(problemServerLogLines(info.serverLog));
  }
  lines.push("");
  lines = lines.concat(diagnosticsLines(info.checks, info.reports));
  if (info.usage) lines = lines.concat([""], info.usage);
  lines.push("", "(Automatic details omit record data and file paths. Your answers, the permit number and your search are included as shown; review everything before sharing.)");
  return lines.join("\n");
}

// The server's recent warnings (6.94). Its answer is checked like the
// connection checks: plain short text, small whole numbers, known levels.
function validSupportLog(answer){
  if (!answer || typeof answer !== "object" || Array.isArray(answer) || !Array.isArray(answer.lines) || answer.lines.length > 50) return null;
  var whole = function(v){ return typeof v === "number" && isFinite(v) && v >= 0 && v < 1e9 && Math.floor(v) === v; };
  if (!whole(answer.count)) return null;
  var lines = [];
  for (var i = 0; i < answer.lines.length; i++) {
    var l = answer.lines[i];
    if (!l || typeof l !== "object" || !whole(l.minutes_ago) || ["WARNING", "ERROR", "CRITICAL"].indexOf(l.level) < 0 ||
        typeof l.text !== "string" || l.text.length > 300) return null;
    lines.push({minutes_ago: l.minutes_ago, level: l.level, text: l.text});
  }
  return {count: answer.count, lines: lines};
}

function problemServerLogLines(log){
  if (!log) return ["Recent server warnings: not available"];
  if (log.error) return ["Recent server warnings: could not be read (" + log.error + ")"];
  if (!log.lines.length) return ["Recent server warnings: none since the server started"];
  var head = "Recent server warnings (" + log.count + " since the server started" + (log.count > log.lines.length ? ", last " + log.lines.length + " shown" : "") + "):";
  return [head].concat(log.lines.map(function(l){
    return "- " + (l.minutes_ago === 0 ? "now" : l.minutes_ago + " min ago") + " " + l.level + " " + problemPlain(l.text, 240);
  }));
}

function problemWhere(){
  var rt = reviewType();
  var def = reviewTypeDef(rt);
  var section = sectionDef(_layoutSection || sectionOf(rt));
  if (section && section.layout) return section.label + " (" + section.id + ")";
  return (section ? section.label + " > " : "") + (def.label || rt) + " (" + rt + ")";
}

function problemValue(id){ var el = document.getElementById(id); return el ? el.value : ""; }

function currentProblemText(){
  var now = new Date(), names = !!document.getElementById("problemIncludeNames").checked;
  var selections, incomplete;
  try { selections = problemSelectionLines(problemSelections(), names); } catch (e) { selections = ["Selections: could not be read"]; }
  var section = sectionDef(_layoutSection || sectionOf(reviewType()));
  try { incomplete = section && section.layout ? null : problemIncompleteLines(viewCompleteness(reviewType(), STATE.reports, now)); }
  catch (e2) { incomplete = ["Incomplete information: could not be read"]; }
  return problemReportText({
    kind: problemValue("problemKind"),
    trying: problemValue("problemTrying"),
    expected: problemValue("problemExpected"),
    what: problemValue("problemWhat"),
    often: problemValue("problemOften"),
    impact: problemValue("problemImpact"),
    record: problemValue("problemRecord"),
    where: problemWhere(),
    selections: selections,
    incomplete: incomplete,
    at: now,
    local: problemLocalStamp(now),
    browser: browserLine(navigator.userAgent),
    screen: window.innerWidth + "x" + window.innerHeight,
    setup: problemSetupLines(PROBLEM.server, PROBLEM.pageStarted, now).concat([problemDisplayLine()]),
    trail: problemTrailLines(PROBLEM_TRAIL.items),
    summary: supportSummaryLines(),
    sourceErrors: problemSourceErrorLines(REPORT_SOURCES),
    errors: PROBLEM.errors,
    serverLog: PROBLEM.log,
    checks: PROBLEM.checks,
    reports: STATE.reports,
    usage: problemUsageLines(problemUsageRead())
  });
}

// The questions follow the kind of report.
function syncProblemKind(){
  var kind = problemKind(problemValue("problemKind")) || PROBLEM_KINDS[0];
  document.getElementById("problemTryingLabel").textContent = kind.trying;
  document.getElementById("problemExpectedLabel").textContent = kind.expected;
  document.getElementById("problemWhatLabel").textContent = kind.what;
  document.getElementById("problemOftenLabel").textContent = kind.useOften ? "How often would you use it?" : "How often does it happen?";
  fillProblemSelect("problemOften", kind.useOften ? PROBLEM_USE_OFTEN : PROBLEM_OFTEN);
}

function fillProblemSelect(id, values, first){
  var el = document.getElementById(id), keep = el.value;
  var key = values.join("\u0001");
  if (el.getAttribute("data-values") === key) return;
  el.setAttribute("data-values", key);
  el.innerHTML = '<option value="">' + esc(first || "Choose\u2026") + '</option>' + values.map(function(v){
    return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
  }).join("");
  el.value = values.indexOf(keep) >= 0 ? keep : "";
}

// Run the checks without being asked when a report the open view needs has
// failed, or the page could not load at all: those are the reports that most
// need them, and the person may not know the button is there.
function problemNeedsChecks(){
  if (PROBLEM.checks || PROBLEM.checking) return false;
  if (_lastLoadError && !_lastGoodData) return true;
  var section = sectionDef(_layoutSection || sectionOf(reviewType()));
  if (section && section.layout) return section.layout === "routes" && !!(typeof ARR === "object" && ARR.problem);
  try {
    return viewCompleteness(reviewType(), STATE.reports, new Date()).some(function(x){
      return ["unavailable", "stale", "dependency unavailable"].indexOf(x.state) >= 0;
    });
  } catch (e) { return false; }
}

function loadProblemServerLog(){
  var hdr = {};
  hdr["X-Permit-Dashboard"] = "diagnose";
  return fetch("/support_log.json", { cache: "no-store", headers: hdr })
    .then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function(answer){ PROBLEM.log = validSupportLog(answer) || {error: "unexpected answer"}; },
      function(err){
        var msg = err && err.message;
        PROBLEM.log = {error: /^HTTP \d{3}$/.test(msg) ? msg : "the local server did not answer"};
      })
    .then(function(){ if (document.getElementById("problemDialog").open) paintProblemPreview(); });
}

function paintProblemPreview(){
  document.getElementById("problemPreview").textContent = currentProblemText();
  var to = document.getElementById("problemTo");
  to.textContent = PROBLEM.email ? "To: " + PROBLEM.email
    : "No support address is set on this computer; add the maintainer's address to the draft.";
}

function openProblemReport(ev){
  var dlg = document.getElementById("problemDialog");
  document.getElementById("problemStatus").textContent = "";
  // Opened from the error screen: it is an error report.
  var kindEl = document.getElementById("problemKind");
  if (!kindEl.value && ev && ev.currentTarget && ev.currentTarget.id === "problemBtnError") kindEl.value = "error";
  syncProblemKind();
  // The permit open in Full details, or the last one opened, as a starting
  // point the person can clear.
  var rec = document.getElementById("problemRecord");
  // Follow a different permit on reopen only if staff have not edited or
  // deliberately cleared this field.
  if (!PROBLEM.recordEdited) rec.value = (_drawer.id !== null ? _drawer.id : PROBLEM.lastRecord) || "";
  paintProblemPreview();
  if (dlg.showModal && !dlg.open) dlg.showModal(); else dlg.setAttribute("open", "");
  kindEl.focus();
  fetch("/support.json", { cache: "no-store" })
    .then(function(r){ return r.ok ? r.json() : {}; })
    .then(function(info){
      var picks = splitEmails(info && info.support_email);
      PROBLEM.email = picks.length === 1 ? picks[0] : "";
      PROBLEM.server = info && typeof info === "object" && !Array.isArray(info) ? info : null;
      paintProblemPreview();
    })
    .catch(function(){ /* opened from a file, or an older server: no address */ });
  loadProblemServerLog();
  if (problemNeedsChecks()) runProblemChecks();
}

function runProblemChecks(){
  if (PROBLEM.checking) return;
  var btn = document.getElementById("problemChecksBtn");
  var status = document.getElementById("problemStatus");
  var run = ++PROBLEM.run;
  var controller = typeof AbortController === "function" ? new AbortController() : null;
  var timedOut = false;
  var timer = setTimeout(function(){ timedOut = true; if (controller) controller.abort(); }, CONFIG.PROBLEM_CHECKS_TIMEOUT_MS);
  PROBLEM.checking = true;
  btn.disabled = true;
  status.textContent = "Checking the connections (usually under a minute). You can keep writing; the result is added when it finishes.";
  var hdr = {};
  hdr["X-Permit-Dashboard"] = "diagnose";
  var opts = { cache: "no-store", headers: hdr };
  if (controller) opts.signal = controller.signal;
  PROBLEM.abort = controller ? function(){ controller.abort(); } : null;
  var said = "", result;       // applied at the end, only if this run still counts
  fetch("/diagnostics.json", opts)
    .then(function(r){
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json().then(null, function(){ throw new Error("unexpected answer"); });
    })
    .then(function(answer){
      var report = validDiagnostics(answer);
      if (!report) throw new Error("unexpected answer");
      if (report.state === "busy") {
        // Keep any earlier result: a run is going (another window, or the
        // one this page stopped waiting for) and its result will be kept.
        said = "The checks are already running for another window. Try again in a minute; the report can still be sent.";
        return;
      }
      result = report;
      var sum = problemCheckSummary(report, STATE.reports);
      said = "Checks finished: " + PROBLEM_OVERALL[sum.overall] + "." +
        (report.state === "cached" ? " (Earlier result, from a run " + problemAgeText(report.age_seconds) + ".)" : "");
    })
    .then(null, function(err){
      var msg = err && err.message;
      var code = timedOut ? "no answer in " + Math.round(CONFIG.PROBLEM_CHECKS_TIMEOUT_MS / 60000) + " minutes"
        : /^HTTP \d{3}$/.test(msg) || msg === "unexpected answer" ? msg : "the local server did not answer";
      result = { error: code };
      said = timedOut
        ? "The checks are taking too long; they keep running on this computer. Try again in a few minutes to get the result. The report can still be sent."
        : "The checks could not run (" + code + "). The report can still be sent.";
    })
    .then(function(){
      clearTimeout(timer);
      if (run !== PROBLEM.run) return;      // let go when the dialog closed (forgetProblemRun)
      PROBLEM.abort = null;
      if (result) PROBLEM.checks = result;
      PROBLEM.checking = false;
      btn.disabled = false;
      status.textContent = said;
      paintProblemPreview();
    });
}

// Make the draft: the same route, length rule and clipboard step as the
// contact emails (planEmail / sendSelectedEmails).
function createProblemEmail(){
  var body = document.getElementById("problemPreview").textContent;
  var plan = planEmail(PROBLEM.email ? [PROBLEM.email] : [], problemSubject(STATE.serverVersion), body);
  openMailDraft(plan, function(how){
    document.getElementById("problemStatus").textContent = {
      "link": "The draft was opened in your mail program. Check it, then send it.",
      "copied": "The report was copied. Paste it into the draft (Ctrl+V), then send it.",
      "not copied": "The report could not be copied. If the draft is empty, use Copy text, then paste it into an email."
    }[how];
  });
}

function copyProblemText(){
  copyText(document.getElementById("problemPreview").textContent, function(ok){
    document.getElementById("problemStatus").textContent = ok
      ? "Copied. Paste it into an email or chat to the dashboard maintainer."
      : "Could not copy. Select the text below and copy it by hand.";
  });
}

// Closing the dialog (button, Escape) lets a running check go: its answer
// must not change a report opened later, and the server keeps the result for
// the next try.
function forgetProblemRun(){
  if (!PROBLEM.checking) return;
  PROBLEM.run++;
  PROBLEM.checking = false;
  if (PROBLEM.abort) PROBLEM.abort();
  document.getElementById("problemChecksBtn").disabled = false;
}

function closeProblemReport(){
  var dlg = document.getElementById("problemDialog");
  if (dlg.close && dlg.open) dlg.close(); else { dlg.removeAttribute("open"); forgetProblemRun(); }
}

function wireProblemReport(){
  window.addEventListener("error", function(ev){ notePageError(ev.error || {name: "Error"}); });
  window.addEventListener("unhandledrejection", function(ev){
    notePageError(ev.reason instanceof Error ? ev.reason : {name: "Rejection"});
  });
  ["problemBtn", "problemBtnError"].forEach(function(id){
    document.getElementById(id).addEventListener("click", openProblemReport);
  });
  fillProblemSelect("problemKind", PROBLEM_KINDS.map(function(k){ return k.id; }), "Choose one\u2026");
  Array.prototype.forEach.call(document.getElementById("problemKind").options, function(o){
    var k = problemKind(o.value);
    if (k) o.textContent = k.label;
  });
  fillProblemSelect("problemImpact", PROBLEM_IMPACT);
  syncProblemKind();
  document.getElementById("problemRecord").addEventListener("input", function(){ PROBLEM.recordEdited = true; });
  ["problemTrying", "problemExpected", "problemWhat", "problemRecord"].forEach(function(id){
    document.getElementById(id).addEventListener("input", paintProblemPreview);
  });
  document.getElementById("problemKind").addEventListener("change", function(){ syncProblemKind(); paintProblemPreview(); });
  ["problemOften", "problemImpact", "problemIncludeNames"].forEach(function(id){
    document.getElementById(id).addEventListener("change", paintProblemPreview);
  });
  document.getElementById("problemChecksBtn").addEventListener("click", runProblemChecks);
  document.getElementById("problemEmailBtn").addEventListener("click", createProblemEmail);
  document.getElementById("problemCopyBtn").addEventListener("click", copyProblemText);
  document.getElementById("problemCloseBtn").addEventListener("click", closeProblemReport);
  document.getElementById("problemDialog").addEventListener("close", function(){
    forgetProblemRun();
    // Its button is in the closed More menu (7.83), which cannot take the focus back.
    var at = document.activeElement;
    if (at === document.body || this.contains(at)) document.getElementById("moreMenuBtn").focus({preventScroll: true});
  });
}
