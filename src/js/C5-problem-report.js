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

var PROBLEM = { email: "", checks: null, checking: false, errors: [], run: 0, abort: null };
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
  PROBLEM.errors.push({ at: at || new Date(), where: errorLocation(err) });
  if (PROBLEM.errors.length > PROBLEM_MAX_ERRORS) PROBLEM.errors.shift();
}

// "Edge 131", "Chrome 131", or "Other browser": the name and major version
// only, never the whole user-agent string.
function browserLine(ua){
  var s = String(ua || "");
  var m = /\bEdg\/(\d+)/.exec(s);
  if (m) return "Edge " + m[1];
  m = /\bFirefox\/(\d+)/.exec(s);
  if (m) return "Firefox " + m[1];
  m = /\bChrome\/(\d+)/.exec(s);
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

// The whole message. Pure: everything it reports is passed in.
function problemReportText(info){
  var what = String(info.what || "").trim().slice(0, PROBLEM_MAX_TEXT);
  var lines = ["What happened:", what || "(not described)", "",
    "Where: " + info.where,
    "When: " + (info.at ? info.at.toISOString() : "unknown"),
    "Browser: " + info.browser + ", window " + info.screen, ""];
  lines = lines.concat(info.summary || []);
  lines.push("");
  if (!info.errors || !info.errors.length) lines.push("Recent page errors: none");
  else {
    lines.push("Recent page errors:");
    info.errors.forEach(function(e){ lines.push("- " + e.at.toISOString() + " " + e.where); });
  }
  lines.push("");
  lines = lines.concat(diagnosticsLines(info.checks, info.reports));
  lines.push("", "(Automatic diagnostics omit permit records and file paths. Your description is included as entered; review everything before sharing.)");
  return lines.join("\n");
}

function problemWhere(){
  var rt = reviewType();
  var def = reviewTypeDef(rt);
  var section = sectionDef(_layoutSection || sectionOf(rt));
  if (section && section.layout) return section.label + " (" + section.id + ")";
  return (section ? section.label + " > " : "") + (def.label || rt) + " (" + rt + ")";
}

function currentProblemText(){
  return problemReportText({
    what: document.getElementById("problemWhat").value,
    where: problemWhere(),
    at: new Date(),
    browser: browserLine(navigator.userAgent),
    screen: window.innerWidth + "x" + window.innerHeight,
    summary: supportSummaryLines(),
    errors: PROBLEM.errors,
    checks: PROBLEM.checks,
    reports: STATE.reports
  });
}

function paintProblemPreview(){
  document.getElementById("problemPreview").textContent = currentProblemText();
  var to = document.getElementById("problemTo");
  to.textContent = PROBLEM.email ? "To: " + PROBLEM.email
    : "No support address is set on this computer; add the maintainer's address to the draft.";
}

function openProblemReport(){
  var dlg = document.getElementById("problemDialog");
  document.getElementById("problemStatus").textContent = "";
  paintProblemPreview();
  if (dlg.showModal && !dlg.open) dlg.showModal(); else dlg.setAttribute("open", "");
  document.getElementById("problemWhat").focus();
  fetch("/support.json", { cache: "no-store" })
    .then(function(r){ return r.ok ? r.json() : {}; })
    .then(function(info){
      var picks = splitEmails(info && info.support_email);
      PROBLEM.email = picks.length === 1 ? picks[0] : "";
      paintProblemPreview();
    })
    .catch(function(){ /* opened from a file, or an older server: no address */ });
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
  status.textContent = "Checking the connections (usually under a minute)…";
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
  var body = currentProblemText();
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
  copyText(currentProblemText(), function(ok){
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
  document.getElementById("problemWhat").addEventListener("input", paintProblemPreview);
  document.getElementById("problemChecksBtn").addEventListener("click", runProblemChecks);
  document.getElementById("problemEmailBtn").addEventListener("click", createProblemEmail);
  document.getElementById("problemCopyBtn").addEventListener("click", copyProblemText);
  document.getElementById("problemCloseBtn").addEventListener("click", closeProblemReport);
  document.getElementById("problemDialog").addEventListener("close", forgetProblemRun);
}
