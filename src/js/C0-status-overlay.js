// ============================================================================
// STATUS OVERLAY
// ============================================================================

function showStatusError(err, forceOverlay){
  _lastLoadError = err;
  var stage = (err && err.stage) || "fetch";
  var titles = { fetch: "Could not download the report", parse: "Could not read the report data",
    file: "Could not read the selected file", render: "Could not display the report" };
  if (_lastGoodData && !forceOverlay && err && err.report) {
    // One report failed but data is on screen: its badge and (in the views
    // that read it) the banner say so, with Retry and file recovery. A second,
    // page-wide notice here repeated it - and for a Historic failure, put
    // the Building Code view under a warning that did not concern it.
    hideStatusOverlay();
    document.getElementById("loadNotice").classList.add("hidden");
    document.getElementById("loadFailure").classList.add("hidden");
    updateSupportSummary();
    return;
  }
  if (_lastGoodData && !forceOverlay) {
    hideStatusOverlay();
    document.getElementById("loadNotice").textContent =
      (titles[stage] || "Could not load the report") + ". Showing the last successful load; data may be stale. Retry with Refresh data, or open recovery below to load a file.";
    document.getElementById("loadNotice").classList.remove("hidden");
    document.getElementById("loadFailure").classList.remove("hidden");
    document.getElementById("loadFailureText").textContent = err.message || String(err);
    return;
  }
  var overlay = document.getElementById("statusOverlay");
  var title   = document.getElementById("statusTitle");
  var msg     = document.getElementById("statusMsg");
  var errBox  = document.getElementById("statusErr");
  var actions = document.getElementById("statusActions");
  var manual  = document.getElementById("manualLoad");
  openStatusOverlay();
  document.getElementById("returnToDataBtn").classList.toggle("hidden", !_lastGoodData);
  title.textContent = titles[stage] || "Could not load the report";
  var provider = err && err.report && REPORT_SOURCES[err.report];
  msg.textContent = stage === "fetch" && provider ? fetchRecoveryText(provider, err.message || "")
    : stage === "render"
    ? "The report was received, but the page could not display it. Clear saved preferences below and retry. If it continues, report the version and failing step from Support details."
    : stage === "parse"
      ? "The file or response was not a recognized active workflow report. Download a fresh XML report and load it below."
      : stage === "file"
        ? "Check that the file is available, then choose or drop it again."
        : "Check your city network or VPN connection and retry. You can also download the report and load the XML file below.";
  errBox.textContent = (err && err.message) ? err.message : String(err);
  errBox.classList.remove("hidden");
  actions.classList.remove("hidden");
  manual.classList.remove("hidden");   // offer the always-works fallback
  document.getElementById("statusSupport").classList.remove("hidden");
}

// Recovery help for one report that could not be fetched, naming its sources
// (roadmap A5). Every report is read from the database first and the report
// server second (auto); the server's message names each failure, so this
// only says what to try. The access advice is shown when the server's
// message says access was refused.
function fetchRecoveryText(provider, message){
  var denied = /access|permission|denied|cannot read/i.test(message);
  return "The " + provider.label + " data could not be loaded. The dashboard reads it straight from the " +
    "database with your Windows sign-in and, if that fails, from the report server; the details below " +
    "say what each one answered. " +
    (denied ? "If your account was refused, ask the database administrator for read access. "
            : "Check your city network or VPN connection and retry. ") +
    "You can also download the report and load the XML file below.";
}

function showStatusLoading(customMsg){
  if (_lastGoodData) {
    // A refresh shows on each report's badge ("Refreshing..."); only a file
    // being read, which has no badge yet, needs a notice of its own.
    hideStatusOverlay();
    document.getElementById("loadNotice").textContent = customMsg || "";
    document.getElementById("loadNotice").classList.toggle("hidden", !customMsg);
    return;
  }
  var overlay = document.getElementById("statusOverlay");
  var title   = document.getElementById("statusTitle");
  var msg     = document.getElementById("statusMsg");
  var errBox  = document.getElementById("statusErr");
  var actions = document.getElementById("statusActions");
  var manual  = document.getElementById("manualLoad");
  openStatusOverlay();
  title.innerHTML = '<span class="spinner"></span>Loading permit data\u2026';
  // textContent, not innerHTML: the caller passes a filename here, and a
  // filename is data. The spinner lives in the title, which is separately
  // controlled, so this line never needs to carry markup.
  msg.textContent = customMsg ||
    "Fetching the latest data from the report server. This usually takes a few seconds.";
  errBox.classList.add("hidden");
  errBox.textContent = "";
  actions.classList.add("hidden");
  manual.classList.add("hidden");
  document.getElementById("statusSupport").classList.add("hidden");
}

var _statusReturnFocus = null;
function openStatusOverlay(){
  var overlay = document.getElementById("statusOverlay");
  if (!overlay.contains(document.activeElement)) _statusReturnFocus = document.activeElement;
  overlay.classList.remove("hidden");
  document.querySelectorAll("header, .filterbar, main, .skip-link, #drawer").forEach(function(el){ el.inert = true; });
  document.getElementById("statusTitle").focus();
}

function hideStatusOverlay(){
  var overlay = document.getElementById("statusOverlay");
  var wasOpen = !overlay.classList.contains("hidden");
  overlay.classList.add("hidden");
  document.querySelectorAll("header, .filterbar, main, .skip-link, #drawer").forEach(function(el){ el.inert = false; });
  syncDrawerInert();   // a modal drawer underneath keeps the page inert
  if (wasOpen) {
    var target = _statusReturnFocus;
    if (!target || !target.isConnected || target.disabled || target === document.body) target = document.getElementById("q");
    // A refresh can rebuild the original trigger, or the window can become
    // narrow while recovery is open. Never return focus to inert content.
    if (_drawer.id !== null && _drawer.modal && !document.getElementById("drawer").contains(target)) {
      target = document.getElementById("drawerTitle");
    }
    target.focus();
  }
}

function statusKeyboard(ev){
  if (ev.key === "Escape" && _lastGoodData) { ev.preventDefault(); hideStatusOverlay(); return; }
  if (ev.key !== "Tab") return;
  var nodes = Array.prototype.slice.call(document.getElementById("statusOverlay")
    .querySelectorAll('button:not(:disabled), a[href], summary, [tabindex="0"]'))
    .filter(function(el){ return el.getClientRects().length > 0; });
  if (!nodes.length) { ev.preventDefault(); return; }
  var index = nodes.indexOf(document.activeElement);
  if ((ev.shiftKey && index <= 0) || (!ev.shiftKey && (index < 0 || index === nodes.length - 1))) {
    ev.preventDefault(); nodes[ev.shiftKey ? nodes.length - 1 : 0].focus();
  }
}

function showHelp(){
  var msg = document.getElementById("statusMsg");
  var stage = _lastLoadError && _lastLoadError.stage;
  if (stage === "parse") {
    msg.textContent = "The download or file was received, but its contents were not a recognized active workflow XML report. Download a fresh report using the link above, then choose that XML file. A sign-in page saved as XML will not work.";
    return;
  }
  if (stage === "render") {
    msg.textContent = "The report was received and read, but the dashboard could not display it. Clear saved preferences and retry. If it continues, share the version and failing step from Support details with the dashboard maintainer.";
    return;
  }
  if (stage === "file") {
    msg.textContent = "The selected file could not be read from disk. Make sure it is downloaded and available on this PC, close any program locking it, then choose it again.";
    return;
  }
  msg.innerHTML =
    "<strong>Common causes:</strong><br>" +
    "1. <em>You're not on the city network or VPN.</em> The report server " +
    "can't be reached from home without VPN. Connect, then click " +
    "\u201cTry automatic fetch again\u201d.<br>" +
    "2. <em>Your account doesn't have access to the report</em> (shows as " +
    "HTTP 401 or 403 above). You need the same read access required to " +
    "open the report in the report portal \u2014 ask the report " +
    "administrator.<br>" +
    "3. <em>The report was moved or renamed</em> (shows as HTTP 404). " +
    "Whoever maintains the dashboard needs to update the report address " +
    "in both <code>serve_dashboard.py</code> and the dashboard file.<br>" +
    "4. <em>The report server is down.</em> Quick check: can you open the " +
    "report normally in the report portal right now? If not, it's a " +
    "server-side outage.<br><br>" +
    "<strong>Either way, the two steps above still work.</strong> " +
    "Downloading the report yourself and dropping the file here bypasses " +
    "the local server entirely. For detail, the dashboard's log file " +
    "(permit_dashboard.log in its logs folder) records what went wrong. " +
    "The desktop app has no console window, so look there.";
}

