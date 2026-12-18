// Refresh one visible source on demand. The normal loader still owns
// dependency checks, request tokens, stale copies and error recovery.
// A slow read gets an elapsed time, never a guessed completion percentage.
var _sourceTimer = null;
function sourceProgress(ids, now){
  return ids.map(function(id){
    var p = REPORT_SOURCES[id], elapsed = now - p.started;
    return p.loading && elapsed >= CONFIG.SOURCE_PROGRESS_MS ?
      p.label + " (" + Math.floor(elapsed / 1000) + " s)" : "";
  }).filter(Boolean).join(", ");
}

function syncSourceRefresh(){
  if (typeof document === "undefined" || !document.getElementById) return;
  var box = document.getElementById("sourceRefresh");
  if (!box) return;
  var ids = Object.keys(REPORT_SOURCES), now = perfNow();
  var slow = sourceProgress(ids, now);
  var text = slow ? "Still loading " + slow : "";
  ["sourceProgress", "startProgress"].forEach(function(id){
    var el = document.getElementById(id);
    if (el.textContent !== text) el.textContent = text;
  });
  clearTimeout(_sourceTimer);
  if (ids.some(function(id){ return REPORT_SOURCES[id].loading; }))
    _sourceTimer = setTimeout(syncSourceRefresh, 1000);
  var shown = reportsInSection(sectionOf(reviewType())).filter(function(id){ return REPORT_SOURCES[id].requested; });
  box.classList.toggle("hidden", !shown.length || location.protocol === "file:");
  var choices = document.getElementById("sourceChoices"), key = shown.join("|");
  if (choices.getAttribute("data-sources") !== key) {
    choices.setAttribute("data-sources", key);
    choices.innerHTML = shown.map(function(id){
      return '<button type="button" class="src-act" data-source="' + esc(id) + '"></button>';
    }).join("");
  }
  var busy = document.getElementById("refreshBtn").disabled;
  choices.querySelectorAll("button").forEach(function(btn){
    var p = REPORT_SOURCES[btn.getAttribute("data-source")];
    var label = p.label + (p.loading ? " …" : p.error ? " · Retry" : "");
    if (btn.textContent !== label) btn.textContent = label;
    btn.setAttribute("aria-disabled", String(!!(busy || p.loading)));
  });
}

function wireSourceRefresh(){
  document.getElementById("onlineRetry").addEventListener("click", function(){
    var main = document.querySelector('#sourceChoices button[data-source="main"]');
    if (main) main.click();
  });
  document.getElementById("sourceChoices").addEventListener("click", function(ev){
    var btn = ev.target.closest("button[data-source]");
    if (!btn || btn.getAttribute("aria-disabled") === "true" || _loadInFlight || !_lastGoodData) return;
    var id = btn.getAttribute("data-source");
    if (reportsInSection(sectionOf(reviewType())).indexOf(id) < 0) return;
    var p = REPORT_SOURCES[id];
    if (!p.requested || p.loading) return;
    // Keep the current generation so unrelated reads can finish. A file
    // opened meanwhile invalidates this source's token in commitFileReports.
    var run = ++_refreshRun;
    _loadInFlight = true;
    setRefreshBusy(true);
    loadReports(_loadSeq, [id]).catch(function(err){
      if (run === _refreshRun) showStatusError(err);
    }).then(function(){
      if (run !== _refreshRun) return;
      _loadInFlight = false;
      setRefreshBusy(false);
    });
  });
}
