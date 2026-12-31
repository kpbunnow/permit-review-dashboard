// ============================================================================
// INIT
// ============================================================================

// Accept only text that looks like a version number ("5.3", "5.3.1",
// "5.4-beta"). /version is plain text, but if something else answers that
// path (an error page, a sign-in page) it must never be shown in the header.
function cleanServerVersion(text){
  var t = String(text == null ? "" : text).trim();
  return /^[0-9][0-9A-Za-z.\-]{0,15}$/.test(t) ? t : "";
}

// Show which server build is running, so staff can quote it when reporting
// a problem without having to visit /version. Purely informational: when
// the page is opened as a file (no server) or the request fails, the line
// simply stays hidden.
function showServerVersion(){
  if (window.location.protocol === "file:") return;
  fetch("/version", { cache: "no-store" })
    .then(function(resp){ return resp.ok ? resp.text() : ""; })
    .then(function(text){
      var v = cleanServerVersion(text);
      // Shown in Support details (moved from the header in 6.21).
      if (!v) return;
      STATE.serverVersion = v;
      updateSupportSummary();
    })
    .catch(function(){ /* informational only */ });
}

// Tell the local server this window is still open. Harmless when nobody is
// listening (a failed request is ignored) and skipped for a file opened
// straight from disk, which has no server to tell.
function startHeartbeat(){
  var every = CONFIG.HEARTBEAT_SECONDS;
  if (!every || window.location.protocol === "file:") return;
  var beat = function(){
    fetch("/ping", { cache: "no-store" }).catch(function(){ /* nobody to tell */ });
  };
  window.setInterval(beat, every * 1000);
}

function init(){
  setupTheme();
  setupDisplayMenu();
  setupDensity();
  showServerVersion();
  startHeartbeat();
  // 6.87: the Manual link opens the copy the server serves; a page opened
  // straight from its file has no server, so the link would lead nowhere.
  if (!/^https?:$/.test(window.location.protocol || "")) {
    var manualBtn = document.getElementById("manualBtn");
    if (manualBtn) manualBtn.style.display = "none";
  }

  applyMachineOverrides();
  wireAccelaModuleSettings();

  // Wire all delegated record/reviewer handlers exactly once.
  wireRecordHandlers();
  wireDrawer();
  wirePermitNumbers();
  wireDataHealth();
  wireWorkCenter();

  wireFilterControls();
  startDayRefresh();
  wireResetButton();
  document.getElementById("lhDays").addEventListener("click", function(ev){ toggleAgeSort(this, ev); });
  document.addEventListener("keydown", function(ev){
    if (!ev.ctrlKey || ev.altKey || ev.shiftKey || ev.metaKey || ev.key.toLowerCase() !== "k") return;
    if (document.querySelector('[aria-modal=true]:not(.hidden), dialog[open]')) return;
    var search = document.getElementById(arrivalsOpen() ? "arrSearch" : actionsOpen() ? "actSearch" : "q");
    if (!search || !search.getClientRects().length) return;
    ev.preventDefault();
    search.focus(); search.select();
  });
  wireSearchAll();
  wireStickyOffset();
  wireHeaderButtons();
  wireMetricsPanel();
  wireRecoveryButtons();
  wireFileLoading();

  wireActions();                    // before the first load: it may be the opening section
  loadData();
  arrivalsProbe();                  // the Inspections section, when the server offers it
}

// Per-machine overrides (?email=, ?module=) apply before the first render,
// and the header notes any that are active.
function applyMachineOverrides(){
  var moduleOverride = applyModuleOverride();
  var emailOverride  = applyEmailModeOverride();
  var notes = [];
  if (emailOverride === "owa")    notes.push("Email: new Outlook (web)");
  if (emailOverride === "mailto") notes.push("Email: classic Outlook");
  if (moduleOverride)             notes.push("Accela module: " + moduleOverride);
  if (notes.length) {
    document.getElementById("genTimeMeta")
      .setAttribute("data-module-note", notes.join(" \u00b7 "));
  }
}

// Search, status chips, view and section switches, queue and task type.
function wireFilterControls(){
  document.getElementById("q").addEventListener("input", onSearchInput);
  // The summary chips ARE the category filter now - clicking one toggles it.
  document.getElementById("cardsArea").addEventListener("change", function(ev){
    if (!ev.target.classList.contains("f-cat")) return;
    apply();
  });
  document.getElementById("subChips").addEventListener("change", function(ev){
    if (!ev.target.classList.contains("f-needsub")) return;
    apply();
  });
  buildReviewTypeOptions();         // before the change handlers below
  document.querySelectorAll('input[name=rt]').forEach(function(e){
    e.addEventListener("change", switchReviewType);
  });
  // The section switch opens the view last used in that section (this
  // session), else its first view, through the same path as a view button.
  var lastViewBySection = {};
  document.querySelectorAll('input[name=section]').forEach(function(e){
    e.addEventListener("change", function(){
      closeLayoutSection();             // leaving Inspections (a layout section) for a view
      lastViewBySection[sectionOf(reviewType())] = reviewType();
      var target = lastViewBySection[this.value] || (viewsInSection(this.value)[0] || REVIEW_TYPES[0]).id;
      var radio = document.querySelector('input[name=rt][value="' + target + '"]');
      if (radio) { radio.checked = true; switchReviewType(); }
    });
  });

  document.getElementById("queuePreset").addEventListener("change", onQueueChange);
  document.getElementById("landTaskType").addEventListener("change", apply);
  document.getElementById("showLandReady").addEventListener("click", function(){
    removeFilter(null);
    document.getElementById("queuePreset").value = "ready";
    apply();
    document.getElementById("queuePreset").focus();
  });
  document.getElementById("myReviewer").addEventListener("change", function(){
    try { localStorage.setItem("permit-dash-my-reviewer", this.value); } catch (e) {}
    apply();
  });
}

// 7.36 (IWF-C): the filter bar sticks to the top of the window, so a
// keyboard user moving up the list with Shift+Tab landed on rows hidden
// under it: the browser counted them as on screen. scroll-padding-top
// (styles.css, --sticky-top) tells it how much of the top the bar covers.
// The bar's height changes with the view, the Filters area and the window,
// and it stops sticking on a phone or a short window.
function syncStickyOffset(){
  var bar = document.querySelector(".filterbar");
  if (!bar) return;
  var sticky = window.getComputedStyle(bar).position === "sticky";
  document.documentElement.style.setProperty("--sticky-top", sticky ? bar.offsetHeight + "px" : "0px");
}
function wireStickyOffset(){
  var bar = document.querySelector(".filterbar");
  if (!bar) return;
  if (window.ResizeObserver) new window.ResizeObserver(function(){ syncStickyOffset(); }).observe(bar);
  window.addEventListener("resize", syncStickyOffset);
  syncStickyOffset();
}

// 7.81: staff scrolled back to the top of a long list only to refresh it. The
// header's button counts as gone when no part of it is on the screen; then the
// pinned one shows. It presses the header's button, so there is one refresh.
function wirePinnedRefresh(){
  var btn = document.getElementById("refreshBtn"), pin = document.getElementById("refreshPin");
  pin.addEventListener("click", function(){ if (!btn.disabled) btn.click(); });
  if (!window.IntersectionObserver) return;
  new window.IntersectionObserver(function(entries){
    var past = !entries[entries.length - 1].isIntersecting;
    var focused = !past && document.activeElement === pin;
    document.documentElement.toggleAttribute("data-past-header", past);
    syncPinWarning();
    // The pinned one is about to hide; a busy header button takes the focus once it is free.
    if (focused && btn.disabled) _refreshHadFocus = true;
    else if (focused) btn.focus({preventScroll: true});
  }).observe(btn);
}

// "Reset filters": everything back to the section's first view, unfiltered.
function wireResetButton(){
  document.getElementById("clear").addEventListener("click", function(){
    document.getElementById("q").value = "";
    document.getElementById("qAll").checked = false;   // the All views search is opt-in each time
    document.getElementById("queuePreset").value = "all";
    document.getElementById("landTaskType").value = "";
    _viewFilters = {};
    // Deselect every chip: with none selected the category filter is off
    // and all records show, which is where the dashboard starts.
    barAll(".f-cat").forEach(function(e){ e.checked = false; });
    barAll(".f-needsub").forEach(function(e){ e.checked = false; });
    barAll(".f-rev").forEach(function(cb){ cb.checked = false; });
    barAll(".f-hgrp").forEach(function(cb){ cb.checked = false; });
    STATE.ageDir = 0;
    sortByAge();
    apply();
  });
}

// Refresh, manual file load and the save-my-filters toggle.
function wireHeaderButtons(){
  wireSourceRefresh();
  wirePinnedRefresh();
  document.getElementById("refreshBtn").addEventListener("click", function(){
    loadData();
    if (ARR.registered) arrivalsLoad();      // today's inspections too (R-UI-16)
  });
  document.getElementById("manualLoadBtn").addEventListener("click", function(){
    document.getElementById("fileInput").click();
  });

  // Save / update / clear the person's usual view. One button covers all
  // three: if what's on screen already matches what's saved, clicking
  // clears it; otherwise it saves or updates.
  document.getElementById("saveFiltersBtn").addEventListener("click", function(){
    var saved = readSavedFilters(reviewType());
    var now = currentFilterSnapshot();
    writeSavedFilters(sameFilters(saved, now) ? null : now);
    updateSaveFiltersBtn();
  });
}

function wireMetricsPanel(){
  // Metrics panel: hidden by default so the permit list stays the focus.
  // Clicking a permit number in the attention list jumps to that record.
  document.getElementById("metricsPanel").addEventListener("click", function(ev){
    var jump = ev.target.closest(".m-jump");
    if (jump) { jumpToRecord(jump.getAttribute("data-id")); return; }
    var drill = ev.target.closest(".m-drill");
    if (drill) {
      _drillTrigger = drill;
      renderDrill(trackFor(reviewType()),
                  drill.getAttribute("data-rev"),
                  drill.getAttribute("data-bucket"));
      return;
    }
    if (ev.target.closest(".m-drill-close")) {
      closeDrill();
    }
  });
  document.getElementById("metricsPanel").addEventListener("keydown", function(ev){
    if (ev.key === "Escape" && ev.target.closest("#mDrill")) {
      ev.preventDefault(); closeDrill();
    }
  });

  document.getElementById("metricsBtn").addEventListener("click", function(){
    var panel = document.getElementById("metricsPanel");
    var open = panel.classList.toggle("hidden") === false;
    this.setAttribute("aria-expanded", open ? "true" : "false");
    this.classList.toggle("is-on", open);
    document.getElementById("metricsScope").classList.toggle("hidden", !open);

    if (open) {
      renderMetrics(trackFor(reviewType()));
      if (panel.scrollIntoView) panel.scrollIntoView({ block: "nearest" });
    }
  });
}

// The loading / error overlay and the empty-state reset.
function wireRecoveryButtons(){
  document.getElementById("retryBtn").addEventListener("click", loadData);
  document.getElementById("helpBtn").addEventListener("click", showHelp);
  document.getElementById("openRecoveryBtn").addEventListener("click", function(){
    showStatusError(_lastLoadError, true);
  });
  document.getElementById("returnToDataBtn").addEventListener("click", hideStatusOverlay);
  document.getElementById("clearPreferencesBtn").addEventListener("click", function(){
    clearSavedView();
    if (_lastGoodData) {
      var first = viewsInSection(sectionOf(reviewType()))[0] || REVIEW_TYPES[0];
      document.querySelector('input[name=rt][value="' + first.id + '"]').checked = true;
      document.getElementById("clear").click();
    }
    else loadData();
  });
  document.getElementById("clearSavedViewBtn").addEventListener("click", clearSavedView);
  document.getElementById("listMoreBtn").addEventListener("click", function(){ showMoreRows(false); });
  document.getElementById("listAllBtn").addEventListener("click", function(){ showMoreRows(true); });
  document.getElementById("copyListBtn").addEventListener("click", function(){ copyList(this); });
  window.addEventListener("beforeprint", beginListPrint);
  window.addEventListener("afterprint", endListPrint);
  window.matchMedia("print").addEventListener("change", function(ev){
    if (ev.matches) beginListPrint(); else endListPrint();
  });
  document.getElementById("emptyResetBtn").addEventListener("click", function(){
    document.getElementById("clear").click();
    document.getElementById("q").focus();
  });
  document.getElementById("supportDetails").addEventListener("toggle", updateSupportSummary);
  wireProblemReport();
  wireProblemTrail();
  document.getElementById("statusOverlay").addEventListener("keydown", statusKeyboard);
}

function clearSavedView(){
  writeSavedFilters(null);
  updateSaveFiltersBtn();
  updateSupportSummary();
}

// Support output intentionally contains no permit IDs, filenames, addresses,
// reviewer/contact names, report text, URLs or authentication information.
function supportSourceName(meta){
  if (meta.source === "file") return "downloaded file";
  if (meta.via === "database") return "database";
  if (meta.via === "ssrs") return "report server";
  // 6.94: was "not established", which read as a fault; an older server's
  // answer simply does not say which backend it came from.
  return "local server (backend not stated)";
}
// A committed source's provenance describes the answer, never a guessed
// backend based on its transport or a request that has not returned yet.
function supportSourceSummary(reports){
  var kinds = [];
  Object.keys(reports || {}).forEach(function(id){
    var r = reports[id];
    if (r.at && kinds.indexOf(supportSourceName(r)) < 0) kinds.push(supportSourceName(r));
  });
  return kinds.length > 1 ? "mixed sources (" + kinds.join(", ") + ")" : (kinds[0] || "none");
}
function supportLoadState(reports, loading, error, hasData){
  var requested = Object.keys(reports || {}).map(function(id){ return reports[id]; })
    .filter(function(r){ return r.requested !== false || r.at || r.loading; });
  if (loading || requested.some(function(r){ return r.loading; })) return "loading";
  if (error || requested.some(function(r){ return !r.ok || r.missingPermits; })) return hasData ? "partial" : "unavailable";
  return requested.length ? "ready" : "not loaded";
}
// Where a page error happened, as the error type and the names of the
// functions it passed through (6.19): enough to find the code, with no
// message text, data, file paths or addresses. "none" when nothing failed.
function errorLocation(err){
  if (!err) return "none";
  var name = /^[A-Za-z]+$/.test(err.name || "") ? err.name : "Error";
  var names = [], re = /(?:^|\n)\s*at\s+(?:new\s+)?([A-Za-z_$][\w$.]*)\s*\(|(?:^|\n)([A-Za-z_$][\w$.]*)@/g, m;
  var stack = String(err.stack || "");
  while ((m = re.exec(stack)) && names.length < 8) names.push(m[1] || m[2]);
  return name + (names.length ? " in " + names.join(" < ") : "");
}
function updateSupportSummary(){
  var lines = supportSummaryLines();
  ["supportSummary", "errorSupportSummary"].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.textContent = lines.join("\n");
  });
}
// The Support details lines; "Report a problem" (6.57) sends the same ones.
function supportSummaryLines(){
  var stage = _lastLoadError && _lastLoadError.stage;
  var safeStage = ["fetch", "parse", "file", "render"].indexOf(stage) >= 0 ? stage : "unknown";
  var lines = ["Permit Review Dashboard", "Server version: " + (STATE.serverVersion || "unavailable"),
    "Last successful load: " + (_lastGoodAt ? _lastGoodAt.toISOString() : "none"),
    "Source: " + supportSourceSummary(STATE.reports),
    "State: " + supportLoadState(STATE.reports, _loadInFlight, _lastLoadError, !!_lastGoodData) + (_lastLoadError ? " (failed at " + safeStage + ")" : ""),
    "Error location: " + errorLocation(_lastLoadError),
    "Report rows: " + (_lastGoodData ? _lastGoodData.total : 0),
    "Unique permits: " + (_lastGoodData ? _lastGoodData.permits.size : 0),
    "Skipped rows: " + (_lastGoodData ? _lastGoodData.skipped : 0)];
  Object.keys(STATE.reports || {}).forEach(function(id){
    var state = STATE.reports[id];
    if (state.requested === false && !state.loading && !state.at) {
      lines.push(REPORT_SOURCES[id].label + ": not loaded yet (its section has not been opened)");
      return;
    }
    lines.push(REPORT_SOURCES[id].label + ": " + (state.loading ? "loading" : state.ok ? "ready" : state.stale ? "stale" : "unavailable") +
      (state.at ? ", loaded " + state.at.toISOString() : "") + ", source " + supportSourceName(state) +
      (state.source !== "file" ? ", freshness " + (state.freshness || "unknown") : ""));
  });
  lines = lines.concat(perfSummaryLines());
  lines.push("Accela default link module: " + CONFIG.ACCELA.DEFAULT_MODULE);
  lines.push(accelaSupportLine());
  return lines;
}

// --- Manual file loading (fallback when the local server can't reach SSRS)
function wireFileLoading(){
  var input = document.getElementById("fileInput");
  var zone  = document.getElementById("dropZone");

  // Point the "Open the permit report" link at the real report URL.
  var link = document.getElementById("openReportLink");
  if (link) link.href = CONFIG.REPORT_XML_URL;
  document.getElementById("openHistoricReportLink").href = CONFIG.HISTORIC_XML_URL;
  document.getElementById("openLandUseReportLink").href = CONFIG.LAND_USE_XML_URL;

  // A hand-loaded file is a load like any other, and takes a place in the
  // same sequence. Without that, dropping a file while an automatic fetch
  // was still running let the older fetch land afterwards and replace the
  // file the user had just chosen - or bury it under a stale error.
  // Deliberately NOT gated on _loadInFlight: the user asked for this file,
  // so it supersedes whatever is running rather than being ignored.
  function handleFiles(files){
    files = Array.prototype.slice.call(files || []);
    if (!files.length) return;
    // Files take their own number: they must not cancel a server fetch of a
    // report the files do not contain, and a bad file must cancel nothing.
    var seq = ++_fileSeq;
    setRefreshBusy(true);
    showStatusLoading("Reading downloaded report files\u2026");
    Promise.all(files.map(readFileAndParse))
      .then(function(results){
        if (seq !== _fileSeq) return;     // superseded by a newer file load
        commitFileReports(results, seq);
        // The chosen data is on screen, so Refresh is offered again even if
        // a fetch of another report is still pending (a new Refresh
        // supersedes it).
        _refreshRun++;
        _holdPaintSeq = 0;
        _loadInFlight = false;
      })
      .catch(function(err){
        if (seq !== _fileSeq) return;
        console.error("File load failed:", err);
        showStatusError(err);
      })
      .then(function(){
        // A file that failed to read leaves a pending server load busy.
        if (seq === _fileSeq) setRefreshBusy(_loadInFlight);
      });
  }

  input.addEventListener("change", function(){
    handleFiles(this.files);
    this.value = "";   // allow re-loading the same filename later
  });

  zone.addEventListener("click", function(){ input.click(); });
  zone.addEventListener("keydown", function(ev){
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); input.click(); }
  });

  // Drag-and-drop, both on the drop zone and anywhere on the page.
  ["dragenter", "dragover"].forEach(function(evt){
    document.addEventListener(evt, function(ev){
      ev.preventDefault();
      zone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach(function(evt){
    document.addEventListener(evt, function(ev){
      ev.preventDefault();
      if (evt === "dragleave" && ev.relatedTarget) return;
      zone.classList.remove("dragover");
    });
  });
  document.addEventListener("drop", function(ev){
    var files = ev.dataTransfer && ev.dataTransfer.files;
    if (files && files.length) handleFiles(files);
  });
}

// Load (or reload) permit data.
//
// Every server load takes a number from _loadSeq, stamped on each report it
// fetches (provider.fetchSeq); only the newest number may store that report,
// show an error or clear the busy state. A stored answer is always drawn, also
// one that an earlier load asked for (scheduleReportPaint, 57-reports.js). Hand-loaded files take a
// number from _fileSeq instead. Together that covers the races:
//   * Duplicate work - a second Refresh click while a fetch is running is
//     ignored rather than launching another PowerShell fetch upstream.
//   * Stale renders - a slow response that arrives after a newer one has
//     already rendered is discarded instead of overwriting fresher data.
//   * Competing sources - a dropped file supersedes the pending fetch of
//     the reports it contains (commitFileReports), so the data the user
//     chose is the data that stays. Fetches of the other reports still
//     land, and a file that fails to read cancels nothing.
// The Refresh button is disabled while a load is in flight so the state is
// visible rather than the click seeming to do nothing.
var _loadSeq = 0;
var _fileSeq = 0;
var _loadInFlight = false;
// A file can release the refresh button before an older network request
// finishes. Only the current refresh may change that button or its notice.
var _refreshRun = 0;
var _lastGoodData = null;
var _lastGoodAt = null;
var _lastLoadError = null;

function presentLoadedData(data){
  var renderStart = perfNow();
  try { renderAll(data); PERF.renderMs = perfNow() - renderStart; }
  catch (err) {
    err.stage = "render";
    // Restore the previous model and DOM if rendering failed part-way.
    if (_lastGoodData) {
      try { renderAll(_lastGoodData); updateDataHealth(_lastGoodData); }
      catch (ignored) { /* the original error is the useful diagnosis */ }
    }
    throw err;
  }
  _lastGoodData = data;
  if (observeIntakeTrend(data, new Date())) renderMetrics(trackFor(reviewType()));
  observeWork();
  renderWorkCenter();
  finishSuccessfulLoad(data);
}

function finishSuccessfulLoad(data){
  // The newest fetch time among the loaded reports.
  var times = Object.keys(data.reports || {}).map(function(id){ return data.reports[id].at; })
    .filter(Boolean).map(function(at){ return at.getTime(); });
  _lastGoodAt = new Date(times.length ? Math.max.apply(null, times) : Date.now());
  _lastLoadError = null;
  document.getElementById("loadNotice").classList.add("hidden");
  var failure = document.getElementById("loadFailure");
  var focusInRecovery = failure.contains(document.activeElement);
  failure.classList.add("hidden");
  if (focusInRecovery) document.getElementById("q").focus();

  updateDataHealth(data);
  // Lazy sources commit after the main refresh has ended. Refresh support
  // only after STATE.reports and the last-good model/timestamp agree.
  updateSupportSummary();
}

// How many permits fall outside the active views, and why. Three different
// reasons, reported separately so the health line never mislabels one as
// another:
//   noStatus - the report row carried no review status columns at all, so
//              there is nothing to say whether a review is active (the
//              normal report writes the literal "NULL" instead, which
//              counts as a review that has not started)
//   inactive - every review that exists is Withdrawn / Closed / Not Required
//   unknown  - a review has a status this dashboard does not recognise
// A fourth reason is reported separately too:
//   suppressed - the only review that is still open is a Building Code review
//              on a ZON / BLDCRZ / BLDRRZ permit, which never has one by design
//              (CONFIG.PLAN_SUPPRESS_PREFIXES). It is NOT inactive, and it was
//              once lumped in with "inactive-only", which sent staff looking
//              for Withdrawn/Closed reviews that were not there.
// "Active" means a review: the lists that load at the start. Whether Issued
// permits, Online Permits or Certificate of Occupancy lists one as well is not
// known until that view is opened, so nothing here says it (7.59).
// The *Ids lists carry the permit numbers so staff can find the permits
// instead of hunting through the report (the health line shows them).
function healthCounts(permits){
  var out = { noStatus: 0, inactive: 0, lmOnly: 0, lmOnlyIds: [], unknown: 0, suppressed: 0,
              noStatusIds: [], inactiveIds: [], unknownIds: [], suppressedIds: [] };
  var tracks = Object.keys(REVIEW_TRACKS);
  var reviews = tracks.filter(function(track){ return REVIEW_TRACKS[track].kind !== "record"; });
  permits.forEach(function(p){
    if (!tracks.some(function(track){ return trackPresent(p, track); })) {
      out.noStatus++; out.noStatusIds.push(p.record_id);
    } else if (reviews.some(function(track){ return trackPresent(p, track); }) &&
               !reviews.some(function(track){ return tasksFor(p, track).length; })) {
      var planOpenButSuppressed = p.has_plan && suppressesPlanTrack(p.record_id) &&
                                  categorizeStatus(p.plan_status)[0] !== null;
      // Listed after all, in one queue only (D-44): said so, not "excluded".
      if (landUseListedWithoutTask(p, "lmcheck")) { out.lmOnly++; out.lmOnlyIds.push(p.record_id); }
      else if (planOpenButSuppressed) { out.suppressed++; out.suppressedIds.push(p.record_id); }
      else { out.inactive++; out.inactiveIds.push(p.record_id); }
    }
    var unknown = tracks.some(function(track){
      return tasksFor(p, track).some(function(t){ return t.cat === CAT_OTHER; });
    });
    if (unknown) { out.unknown++; out.unknownIds.push(p.record_id); }
  });
  return out;
}

// "BLDRES-1, BLDRES-2 (+3 more)" - enough to find them, short enough for the header.
var HEALTH_LIST_MAX = 5;
function healthIdList(ids){
  if (!ids || !ids.length) return "";
  var shown = ids.slice(0, HEALTH_LIST_MAX).join(", ");
  var more = ids.length - HEALTH_LIST_MAX;
  return " (" + shown + (more > 0 ? ", +" + more + " more" : "") + ")";
}

// The data-quality notes: a one-line summary that stays visible, and the full
// notes (with permit numbers) behind it. Staff open them when they need to
// find a permit; the rest of the time a paragraph of them pushed the list
// down by two or three lines. Pure; text only (the caller escapes nothing
// because it writes text, never HTML).
function healthNotes(counts, skipped){
  function permits(n){ return n + (n === 1 ? " permit" : " permits"); }
  var items = [], parts = [];
  if (skipped) {
    items.push(skipped + (skipped === 1 ? " row" : " rows") + " skipped: missing permit number");
    parts.push(skipped + (skipped === 1 ? " row" : " rows") + " skipped");
  }
  if (counts.unknown) {
    items.push(permits(counts.unknown) + " with " + (counts.unknown === 1 ? "an unrecognized status" : "unrecognized statuses") + " (Other)" + healthIdList(counts.unknownIds));
    parts.push(counts.unknown + (counts.unknown === 1 ? " unrecognized status" : " unrecognized statuses"));
  }
  if (counts.noStatus) items.push(permits(counts.noStatus) + " with no review status in the report" + healthIdList(counts.noStatusIds));
  if (counts.inactive) items.push(counts.inactive + " inactive-only " + (counts.inactive === 1 ? "permit" : "permits") + " excluded from the review lists" + healthIdList(counts.inactiveIds));
  if (counts.lmOnly) {
    items.push(counts.lmOnly + (counts.lmOnly === 1 ? " record" : " records") + " with no open task to show; the Check LM Workflow queue lists " + (counts.lmOnly === 1 ? "it" : "them") + healthIdList(counts.lmOnlyIds));
    parts.push(counts.lmOnly + " with no open task");
  }
  if (counts.suppressed) items.push(counts.suppressed + " zoning-type " + (counts.suppressed === 1 ? "permit" : "permits") + " with only an open Building Code review excluded from the review lists" + healthIdList(counts.suppressedIds));
  var excluded = counts.noStatus + counts.inactive + counts.suppressed;
  if (excluded) parts.push(excluded + " not in a review list");
  // What no review list holds is counted beside the list (user test, December
  // 2026); a skipped row is not a permit, so it is said apart.
  // Rows dropped for a missing permit number, and permits whose report row
  // has no review status, may be work nobody sees: these make it a warning.
  // Inactive and zoning-type exclusions are by design; unrecognized statuses
  // are listed under Other.
  var hidden = (skipped || 0) + counts.noStatus;
  var warn = hidden ? "Some report rows could not be listed (" + hidden + "). See Data Notes in Support Details." : "";
  return {summary: parts.length ? "Data Notes: " + parts.join(" \u00b7 ") : "", items: items, warn: warn, unlisted: counts.inactive + counts.suppressed, lmOnly: counts.lmOnly || 0,
    // Either may be work nobody sees, so these are said at once, whichever
    // report is still missing.
    urgent: [skipped ? skipped + (skipped === 1 ? " row" : " rows") + " skipped" : "",
      counts.noStatus ? counts.noStatus + " with no review status" : ""].filter(Boolean).join(" \u00b7 ")};
}

// IPERF (7.33): the counts read only the permits and their tasks, yet were
// made again on every source start and finish of a Refresh (eight times
// over 50,000 Issued permits). Kept for the same permits, tasks, day and
// section; any new snapshot counts again.
var _healthCountsFor = null;
function sectionHealthCounts(data, section){
  var key = {permits: data.permits, tasks: STATE.tasks, day: STATE.taskCacheDay, section: section};
  var last = _healthCountsFor;
  if (last && last.key.permits === key.permits && last.key.tasks === key.tasks &&
      last.key.day === key.day && last.key.section === key.section) return last.counts;
  // Health explains excluded source records too. A work-list selector must
  // not hide an inactive-only record from its section's quality notes.
  var counts = healthCounts(Array.from(data.permits.values()).filter(function(p){
    return recordHome(p) === section || permitInSection(p, section);
  }));
  _healthCountsFor = {key: key, counts: counts};
  return counts;
}

// Whether every report the section's review lists read has given its answer.
// Without the Historic report, a permit may be in its list all the same.
function reviewListsKnown(section, reports, now){
  return viewsInSection(section).every(function(t){
    if ((REVIEW_TRACKS[t.track] || {}).kind === "record") return true;
    return ["idle", "loading", "unavailable"].indexOf(freshnessState((reports || {})[t.report || "main"], now)) < 0;
  });
}

var HEALTH_OPEN_KEY = "permit-dash-health-open";
function updateDataHealth(data){
  // When and where each report came from is on its badge (renderReportStatus);
  // these notes are only about the data's quality - of the section on screen,
  // so Site Plan Review does not carry the building reports' notes.
  if (!data) return;
  var section = sectionOf(reviewType());
  var skipped = 0;
  reportsInSection(section).forEach(function(id){ skipped += ((data.reports || {})[id] || {}).skipped || 0; });
  if (!data.reports) skipped = data.skipped;
  var notes = healthNotes(sectionHealthCounts(data, section), skipped);
  var box = document.getElementById("dataHealthBox");
  box.classList.toggle("hidden", !notes.items.length);
  var warn = document.getElementById("dataWarn"), open = document.getElementById("dataWarnBtn");
  var known = !data.reports || reviewListsKnown(section, STATE.reports || data.reports, new Date());
  var said = [notes.urgent, notes.unlisted && known ? notes.unlisted + " not in a review list" : "",
    notes.lmOnly ? notes.lmOnly + " with no open task: see Check LM Workflow" : ""].filter(Boolean).join(" \u00b7 ");
  if (open.textContent !== said) open.textContent = said;
  open.title = !said ? "" : notes.warn || (notes.lmOnly && !(notes.unlisted && known) ? "The Check LM Workflow choice in Queue lists " + (notes.lmOnly === 1 ? "it" : "them") + ". Select to see which." : "") || "In the loaded reports, but with no review to list; most are finished or not required. Another view, such as Issued permits, may list them. Select to see which.";
  warn.classList.toggle("is-warn", !!notes.warn);
  warn.classList.toggle("hidden", !said);
  document.getElementById("dataHealthSummary").textContent = notes.summary;
  var list = document.getElementById("dataHealth");
  list.textContent = "";
  notes.items.forEach(function(text){
    var li = document.createElement("li");
    li.textContent = text;
    list.appendChild(li);
  });
}

// Open or closed is remembered in this browser, like the density choice.
function wireDataHealth(){
  var box = document.getElementById("dataHealthBox");
  try { box.open = localStorage.getItem(HEALTH_OPEN_KEY) === "1"; } catch (e) { /* storage blocked: start closed */ }
  document.getElementById("dataWarnBtn").addEventListener("click", function(){
    document.getElementById("supportDetails").open = true;
    box.open = true;
    box.querySelector("summary").focus();
  });
  box.addEventListener("toggle", function(){
    try { localStorage.setItem(HEALTH_OPEN_KEY, box.open ? "1" : "0"); } catch (e) { /* not remembered */ }
  });
}

var _refreshHadFocus = false;
function setRefreshBusy(busy){
  var btn = document.getElementById("refreshBtn");
  if (!btn) return;
  if (busy && document.activeElement === btn) _refreshHadFocus = true;
  btn.disabled = busy;
  syncSourceRefresh();
  if (!busy && _refreshHadFocus) {
    // To the button that is on the screen, never moving the page (7.81).
    // The pinned one can hide in the same frame and still hold the focus here.
    var at = document.activeElement;
    if (at === document.body || at === document.getElementById("refreshPin"))
      (document.documentElement.hasAttribute("data-past-header") ? document.getElementById("refreshPin") : btn).focus({preventScroll: true});
    _refreshHadFocus = false;
  }
  btn.setAttribute("aria-busy", busy ? "true" : "false");
  var label = btn.querySelector(".hdr-btn-label");
  if (label) label.textContent = busy ? "Refreshing\u2026" : "Refresh Data";
  var pin = document.getElementById("refreshPin");
  pin.setAttribute("aria-disabled", busy ? "true" : "false");   // never disabled: it keeps the focus
  pin.querySelector(".refresh-pin-label").textContent = busy ? "Refreshing\u2026" : "Refresh Data";
  document.querySelectorAll("#sourceBanner [data-act=retry]").forEach(function(b){ b.disabled = busy; });
  updateSupportSummary();
}

// Roadmap PERF1 option A (maintainer decision, 2026-12-10): a Refresh
// redraws the list once, when every report it asked for has answered, not
// once per report (three to four full redraws until 6.29). The list stays as
// it was meanwhile, with a note; after CONFIG.REFRESH_HOLD_MS whatever has
// arrived is shown anyway, so one slow report cannot hold back the rest.
// The first load still shows each report as it arrives.
var _holdPaintSeq = 0;
var REFRESH_NOTE = "Refreshing\u2026 the list updates once every report has answered.";
function loadData(){
  if (_loadInFlight) return;          // a fetch is already running
  _loadInFlight = true;
  var seq = ++_loadSeq, run = ++_refreshRun;
  setRefreshBusy(true);
  var refreshing = !!_lastGoodData;
  showStatusLoading(refreshing ? REFRESH_NOTE : undefined);
  if (refreshing) {
    _holdPaintSeq = seq;
    setTimeout(function(){
      if (_holdPaintSeq !== seq) return;
      _holdPaintSeq = 0;
      try { paintAvailableReports(); }
      catch (err) {
        // A display failure is said as on any other load (the list is restored).
        if (seq !== _loadSeq) return;
        console.error("Permit dashboard load failed:", err);
        showStatusError(err);
      }
    }, CONFIG.REFRESH_HOLD_MS);
  }
  loadReports(seq)
    .catch(function(err){
      if (run !== _refreshRun) return;
      console.error("Permit dashboard load failed:", err);
      showStatusError(err);
    })
    .then(function(){
      if (run === _refreshRun) {
        _loadInFlight = false;
        if (_holdPaintSeq === seq) _holdPaintSeq = 0;
        // Only the refresh note: an error said meanwhile stays on screen.
        var notice = document.getElementById("loadNotice");
        if (notice.textContent === REFRESH_NOTE) notice.classList.add("hidden");
        setRefreshBusy(false);
        // A load that brought nothing redraws nothing: "Still loading" ends here.
        renderActions();
      }
    });
}

// Recalculate local working-day ages after midnight or returning to a tab.
// This uses the existing snapshot and preserves the actual source timestamps.
function startDayRefresh(){
  function check(){
    var today = new Date(); today.setHours(0,0,0,0);
    if (_lastGoodData && STATE.today && today.getTime() !== STATE.today.getTime()) {
      renderAll(_lastGoodData); updateDataHealth(_lastGoodData);
    }
  }
  function schedule(){
    var next = new Date(); next.setHours(24,0,0,50);
    setTimeout(function(){ check(); schedule(); }, next.getTime() - Date.now());
  }
  // "Not refreshed recently" depends on the clock, not on a load, so the
  // badges are re-read every minute and when the window comes back.
  function freshness(){
    if (_lastGoodData) {
      // Evidence can expire with the clock alone (roadmap R1): redraw first.
      rerenderIfEvidenceChanged();
      renderReportStatus(reviewTypeDef(reviewType()).report || "main");
      renderWorkCenter();
    }
  }
  document.addEventListener("visibilitychange", function(){ if (!document.hidden) { check(); freshness(); } });
  setInterval(freshness, 60000);
  schedule();
}

// Boot when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
