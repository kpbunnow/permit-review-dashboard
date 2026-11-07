// ============================================================================
// STATUS OVERLAY
// ============================================================================

function showStatusError(err){
  var overlay = document.getElementById("statusOverlay");
  var title   = document.getElementById("statusTitle");
  var msg     = document.getElementById("statusMsg");
  var errBox  = document.getElementById("statusErr");
  var actions = document.getElementById("statusActions");
  var manual  = document.getElementById("manualLoad");
  overlay.classList.remove("hidden");
  title.innerHTML = "Could not load permit data automatically";
  msg.innerHTML =
    "The dashboard couldn't get the report through the local server. " +
    "You can still load the data yourself using the two steps below \u2014 " +
    "everything in the dashboard works exactly the same afterward.";
  errBox.textContent = (err && err.message) ? err.message : String(err);
  errBox.classList.remove("hidden");
  actions.classList.remove("hidden");
  manual.classList.remove("hidden");   // offer the always-works fallback
}

function showStatusLoading(customMsg){
  var overlay = document.getElementById("statusOverlay");
  var title   = document.getElementById("statusTitle");
  var msg     = document.getElementById("statusMsg");
  var errBox  = document.getElementById("statusErr");
  var actions = document.getElementById("statusActions");
  var manual  = document.getElementById("manualLoad");
  overlay.classList.remove("hidden");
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
}

function hideStatusOverlay(){
  document.getElementById("statusOverlay").classList.add("hidden");
}

function showHelp(){
  var msg = document.getElementById("statusMsg");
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
    "the local server entirely. The black Command Prompt window that " +
    "started the dashboard also logs what went wrong, if you want detail.";
}

