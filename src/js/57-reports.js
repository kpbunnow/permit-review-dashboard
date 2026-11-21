// Independent report providers. Snapshots are committed only for the current
// load generation. Combining providers always starts from clean main records,
// so supplemental fields can never mutate a cached main snapshot.
var REPORT_SOURCES = {
  main: { label: "Active workflow", url: CONFIG.PROXY_URL, parse: parseReportXml, merge: mergeMainSnapshot,
    matches: function(root){ return root && root.localName === "Report" &&
      (root.namespaceURI === SSRS_NS || root.getAttribute("Name") === SSRS_NS || (!root.namespaceURI && !root.getAttribute("Name"))); },
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  historic: { label: "Historic", url: CONFIG.HISTORIC_PROXY_URL, parse: parseHistoricXml, merge: mergeHistoricRows,
    matches: function(root){ return root && (CONFIG.HISTORIC.NAMESPACES.indexOf(root.namespaceURI) >= 0 ||
      CONFIG.HISTORIC.REPORT_NAMES.indexOf(root.getAttribute("Name")) >= 0); },
    snapshot: null, at: null, error: null, loading: false, source: "server" }
};

function mergeMainSnapshot(permits, snapshot){
  snapshot.permits.forEach(function(p, id){
    permits.set(id, Object.assign({}, p, {contacts: Object.assign({}, p.contacts), designers: Object.assign({}, p.designers)}));
  });
  return {rows: snapshot.total, skipped: snapshot.skipped};
}

function parseReportFile(text, filename){
  var root = readXmlDocument(text, "That file").documentElement;
  var id = Object.keys(REPORT_SOURCES).filter(function(key){ return REPORT_SOURCES[key].matches(root); })[0];
  if (!id) throw new Error("That file is not a recognized dashboard report. Download the XML report and try again.");
  return {report: id, filename: filename, snapshot: REPORT_SOURCES[id].parse(text, "That file")};
}

function fetchReportText(provider){
  var controller = new AbortController();
  var timer = setTimeout(function(){ controller.abort(); }, provider.timeoutMs || CONFIG.REPORT_TIMEOUT_MS || 160000);
  return fetch(provider.url, {credentials: "include", cache: "no-store", signal: controller.signal})
    .then(function(response){ return response.text().then(function(text){
      if (!response.ok) throw new Error("HTTP " + response.status + "\n\n" + text);
      return text;
    }); }).catch(function(err){
      if (err.name === "AbortError") err = new Error(provider.label + " request timed out. Retry or load a downloaded XML report.");
      if (!err.stage) err.stage = "fetch";
      throw err;
    }).then(function(text){ clearTimeout(timer); return text; }, function(err){ clearTimeout(timer); throw err; });
}

function reportMeta(provider){
  return {ok: !!provider.snapshot && !provider.error, loading: provider.loading,
    stale: !!provider.snapshot && !!provider.error, at: provider.at, source: provider.source,
    filename: provider.filename || "", message: provider.error ? provider.error.message : ""};
}

function combineReports(){
  var data = {permits: new Map(), total: 0, skipped: 0, reports: {}};
  Object.keys(REPORT_SOURCES).forEach(function(id){
    var provider = REPORT_SOURCES[id];
    var meta = data.reports[id] = reportMeta(provider);
    if (provider.snapshot !== null) {
      var merged = provider.merge(data.permits, provider.snapshot);
      data.total += merged.rows; data.skipped += merged.skipped;
      meta.rows = merged.rows; meta.skipped = merged.skipped;
    }
  });
  data.historic = data.reports.historic;
  return data;
}

var _paintedSnapshots = null;
function updateReportMetadata(){
  Object.keys(REPORT_SOURCES).forEach(function(id){
    var previous = _lastGoodData.reports[id] || {}, meta = reportMeta(REPORT_SOURCES[id]);
    meta.rows = previous.rows || 0; meta.skipped = previous.skipped || 0;
    _lastGoodData.reports[id] = meta;
  });
  _lastGoodData.historic = _lastGoodData.reports.historic;
  STATE.reports = _lastGoodData.reports;
  STATE.historic = _lastGoodData.historic;
  updateDataHealth(_lastGoodData); apply(); updateSupportSummary();
}
function paintAvailableReports(source, filename){
  if (Object.keys(REPORT_SOURCES).some(function(id){ return REPORT_SOURCES[id].snapshot !== null; })) {
    var ids = Object.keys(REPORT_SOURCES);
    var changed = !_paintedSnapshots || ids.some(function(id){ return _paintedSnapshots[id] !== REPORT_SOURCES[id].snapshot; });
    if (changed || !_lastGoodData) {
      presentLoadedData(combineReports(), source || "server", filename);
      _paintedSnapshots = {};
      ids.forEach(function(id){ _paintedSnapshots[id] = REPORT_SOURCES[id].snapshot; });
    } else updateReportMetadata();
    // Main recovery remains available without putting every working view
    // under a global warning for an unavailable supplemental report.
    if (REPORT_SOURCES.main.error) showStatusError(REPORT_SOURCES.main.error);
  } else if (!Object.keys(REPORT_SOURCES).some(function(id){ return REPORT_SOURCES[id].loading; })) {
    throw REPORT_SOURCES.main.error || REPORT_SOURCES.historic.error || new Error("No report data is available.");
  } else if (REPORT_SOURCES.main.error) {
    // Offer file recovery immediately even if another report is still slow.
    showStatusError(REPORT_SOURCES.main.error);
  }
}

function loadReports(seq){
  Object.keys(REPORT_SOURCES).forEach(function(id){ REPORT_SOURCES[id].loading = true; });
  if (_lastGoodData) updateReportMetadata();
  return Promise.all(Object.keys(REPORT_SOURCES).map(function(id){
    var provider = REPORT_SOURCES[id];
    return fetchReportText(provider).then(function(text){ return provider.parse(text, provider.label + " report"); })
      .then(function(snapshot){
        if (seq !== _loadSeq) return;
        provider.snapshot = snapshot; provider.at = new Date(); provider.error = null;
        provider.source = "server"; provider.filename = "";
      }, function(err){ if (seq === _loadSeq) provider.error = err; })
      .then(function(){
        if (seq !== _loadSeq) return;
        provider.loading = false;
        paintAvailableReports();
      });
  }));
}

function commitFileReports(results, seq){
  if (seq !== _loadSeq) return;
  var seen = {};
  results.forEach(function(result){
    if (seen[result.report]) throw new Error("Choose one file per report, then try again.");
    seen[result.report] = true;
  });
  Object.keys(REPORT_SOURCES).forEach(function(id){ REPORT_SOURCES[id].loading = false; });
  results.forEach(function(result){
    var provider = REPORT_SOURCES[result.report];
    provider.snapshot = result.snapshot; provider.at = new Date(); provider.error = null;
    provider.source = "file"; provider.filename = result.filename;
  });
  paintAvailableReports("file", results.map(function(r){ return r.filename; }).join(", "));
}

function reportStatusText(id, meta){
  var provider = REPORT_SOURCES[id];
  if (!provider || !meta) return "";
  var label = provider.label;
  var time = meta.at ? meta.at.toLocaleString() : "";
  if (meta.loading) return label + " is refreshing" + (time ? "; showing the copy loaded " + time : "") + ".";
  if (!meta.ok) return label + " report is unavailable" + (meta.message ? " (" + errorSummary(meta.message) + ")" : "") +
    (meta.stale ? "; showing the copy loaded " + time : "") + ". Retry or load its downloaded XML file.";
  return label + ": " + (meta.source === "file" ? "downloaded file" : "report server") + (time ? ", loaded " + time : "") + ".";
}
