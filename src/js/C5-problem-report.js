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

var PROBLEM = { email: "", checks: null, checking: false, errors: [] };
var PROBLEM_MAX_ERRORS = 5;
var PROBLEM_MAX_TEXT = 2000;          // what the person types, at most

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
function diagnosticsLines(report){
  if (!report) return ["Connection checks: not run"];
  if (report.error) return ["Connection checks: could not run (" + report.error + ")"];
  var plain = function(v, n){ return String(v === undefined || v === null ? "" : v).replace(/[^\x20-\x7e]/g, " ").slice(0, n); };
  var lines = ["Connection checks: " + plain(report.result, 20)];
  (report.checks || []).forEach(function(c){
    lines.push("- " + plain(c.check, 60) + ": " + plain(c.status, 20) + ". " + plain(c.message, 300));
  });
  // The Inspections state (information only; it never fails the checks).
  var a = report.arrivals;
  if (a && typeof a === "object") {
    var model = a.model_available
      ? plain(a.model_version, 40) + " (" + plain(a.model_short_hash, 20) + "), calibrated through " +
        plain(a.calibrated_through, 10) + ", from the " + (a.model_origin === "last_good" ? "saved copy on this computer" : "shared folder") +
        (a.model_stale ? ", not recalibrated recently" : "")
      : "not available (" + plain(a.model_category || "unknown", 30) + ")";
    lines.push("- inspections (information): route source " + plain(a.route_source || "unknown", 20) + "; model " + model);
  }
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
  lines = lines.concat(diagnosticsLines(info.checks));
  lines.push("", "(Automatic diagnostics omit permit records and file paths. Your description is included as entered; review everything before sharing.)");
  return lines.join("\n");
}

function problemWhere(){
  var rt = reviewType();
  var def = reviewTypeDef(rt);
  var section = SECTIONS.filter(function(s){ return s.id === sectionOf(rt); })[0];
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
    checks: PROBLEM.checks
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
  PROBLEM.checking = true;
  btn.disabled = true;
  status.textContent = "Checking the connections (usually under a minute)…";
  var hdr = {};
  hdr["X-Permit-Dashboard"] = "diagnose";
  fetch("/diagnostics.json", { cache: "no-store", headers: hdr })
    .then(function(r){
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function(report){
      PROBLEM.checks = report;
      status.textContent = "Checks finished: " + String(report.result || "unknown") + ".";
    }, function(err){
      var code = /^HTTP \d{3}$/.test(err && err.message) ? err.message : "the local server did not answer";
      PROBLEM.checks = { error: code };
      status.textContent = "The checks could not run (" + code + "). The report can still be sent.";
    })
    .then(function(){
      PROBLEM.checking = false;
      btn.disabled = false;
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

function closeProblemReport(){
  var dlg = document.getElementById("problemDialog");
  if (dlg.close && dlg.open) dlg.close(); else dlg.removeAttribute("open");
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
}
