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

// Is this report on its first load, with no copy to show yet?
function sourceFirstLoad(id){ var p = REPORT_SOURCES[id]; return !!p.loading && !p.at; }
// The seconds beside the yellow flag, for the reports it names (a name each
// when it names more than one).
function incompleteWait(named, now){
  var slow = sourceProgress(named, now);
  return !slow ? "" : named.length > 1 ? "Waiting: " + slow : "Waiting" + slow.slice(slow.lastIndexOf(" (")).replace(/[()]/g, "");
}

function syncSourceRefresh(){
  if (typeof document === "undefined" || !document.getElementById) return;
  var box = document.getElementById("sourceRefresh");
  if (!box) return;
  var ids = Object.keys(REPORT_SOURCES), now = perfNow();
  var section = reportsInSection(sectionOf(reviewType()));
  // Said once each: a report the open view reads by the yellow flag, any other
  // on its first load here at once, and a refresh here when it is slow.
  var named = viewSourceIds(reviewType()).filter(sourceFirstLoad);
  var others = ids.filter(function(id){ return named.indexOf(id) < 0; }).map(function(id){
    return sourceProgress([id], now) || (sourceFirstLoad(id) && section.indexOf(id) >= 0 ? REPORT_SOURCES[id].label : "");
  }).filter(Boolean).join(", ");
  var slow = sourceProgress(ids, now);
  var texts = {startProgress: slow && "Still loading " + slow, sourceProgress: others && "Still loading " + others,
    viewIncompleteTime: incompleteWait(named, now)};
  Object.keys(texts).forEach(function(id){
    var el = document.getElementById(id);
    if (el.textContent !== texts[id]) el.textContent = texts[id];
  });
  clearTimeout(_sourceTimer);
  if (ids.some(function(id){ return REPORT_SOURCES[id].loading; }))
    _sourceTimer = setTimeout(syncSourceRefresh, 1000);
  var shown = section.filter(function(id){ return REPORT_SOURCES[id].requested; });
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
