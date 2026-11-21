// ============================================================================
// XML INGEST — fetch SSRS, parse, merge into permits dict
// ============================================================================

// SSRS namespaces its elements under xmlns="Permit_Active_Workflow".
// querySelectorAll on the parsed XMLDocument *does* work for namespaced
// elements because it uses HTML-style local-name matching, but
// getElementsByTagNameNS is more explicit and survives stricter parsers.
var SSRS_NS = "Permit_Active_Workflow";

// Parse report XML text into permits. Shared by BOTH load paths - the
// automatic fetch and the manually loaded file - so the two can never
// drift apart. Throws Error with a plain-English message on bad input.
function parseReportXml(text, sourceLabel){
  try { return parseReportXmlContent(text, sourceLabel); }
  catch (err) { err.stage = "parse"; throw err; }
}

// The checks every report needs before its own structure is looked at:
// not empty, not a web page, well-formed XML. Returns the parsed document.
function readXmlDocument(text, where){
  if (!text || !text.trim()) {
    throw new Error(where + " came back empty. Nothing was returned at all - " +
      "the report server may be unreachable or the download may have failed.");
  }
  // Some XML serializers prepend a UTF-8 BOM. Browser DOMParser usually
  // handles this transparently but stricter parsers throw; strip it to be safe.
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

  // A downloaded HTML error/login page is the most common wrong file.
  var head = text.slice(0, 300).toLowerCase();
  if (head.indexOf("<!doctype html") >= 0 || head.indexOf("<html") >= 0) {
    throw new Error(where + " looks like a web page, not report data.\n\n" +
      "This usually means the request returned a sign-in page or an error " +
      "page instead of the report.");
  }

  // Diagnose the content BEFORE complaining about its size, so a small but
  // structurally wrong response gets the accurate message rather than a
  // generic "too small".
  var parser = new DOMParser();
  var doc = parser.parseFromString(text, "application/xml");
  var parserErr = doc.querySelector("parsererror");
  if (parserErr) {
    throw new Error("Could not read " + where.toLowerCase() + " as XML.\n\n" +
      "The response was not valid XML. First part of what came back:\n" +
      text.slice(0, 200));
  }
  return doc;
}

function parseReportXmlContent(text, sourceLabel){
  var where = sourceLabel || "The report";
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!root || root.localName !== "Report" ||
      (root.namespaceURI && root.namespaceURI !== SSRS_NS) ||
      (root.getAttribute("Name") && root.getAttribute("Name") !== SSRS_NS)) {
    throw new Error(where + " is XML from a different report. Download the active workflow report and try again.");
  }
  var details = doc.getElementsByTagNameNS(SSRS_NS, "Details");
  // Fallback for any environment that doesn't honor the default namespace
  if (details.length === 0) {
    details = doc.getElementsByTagName("Details");
  }
  if (details.length === 0) {
    // Only the report-specific namespace establishes a recognized empty export.
    if (root.namespaceURI === SSRS_NS) return ingestDetailsElements(details);
    throw new Error(where + " is valid XML but contains no permit records.\n\n" +
      "Either the report genuinely returned no rows, or the response came " +
      "from a different report. Check the report opens normally in the " +
      "report portal.");
  }
  if (!Array.prototype.some.call(details, function(el){ return el.hasAttribute("RECORD_ID"); })) {
    throw new Error(where + " has an unexpected column layout: RECORD_ID is missing. Download the active workflow report and try again.");
  }
  return ingestDetailsElements(details);
}

// ----------------------------------------------------------------------------
// The Historic report
// ----------------------------------------------------------------------------

// Turn the Historic report's XML into plain row objects (attribute name ->
// value), refusing anything that is not that report or whose columns no
// longer look like the layout CONFIG.HISTORIC describes. Returns an array;
// an export with the right report name and no rows is a valid empty report.
function parseHistoricXml(text, sourceLabel){
  try { return parseHistoricXmlContent(text, sourceLabel || "The Historic report"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseHistoricXmlContent(text, where){
  var H = CONFIG.HISTORIC;
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  var name = root ? root.getAttribute("Name") : "";
  if (!root || root.localName !== "Report" ||
      (root.namespaceURI && H.NAMESPACES.indexOf(root.namespaceURI) < 0) ||
      (name && H.REPORT_NAMES.indexOf(name) < 0)) {
    throw new Error(where + " is XML from a different report. Expected \"" +
      H.REPORT_NAMES[0] + "\".");
  }
  var details = doc.getElementsByTagNameNS(root.namespaceURI || H.NAMESPACES[0], "Details");
  if (details.length === 0) details = doc.getElementsByTagName("Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = {}, attrs = details[i].attributes;
    for (var a = 0; a < attrs.length; a++) row[attrs[a].name] = attrs[a].value;
    rows.push(row);
  }
  var problem = historicLayoutProblem(rows);
  if (problem) throw new Error(where + " has a different layout than this " +
    "dashboard expects, so it was not used. " + problem +
    " The report was probably edited; the column table CONFIG.HISTORIC in " +
    "the dashboard needs updating to match.");
  return rows;
}

var HISTORIC_ID_RE = /^[A-Za-z]+-\d{2,4}-\d+$/;

// The report names its columns by position, so a re-ordered report would
// read the wrong values without any error. Check what must be true of the
// right layout: the permit-number column holds permit numbers, the intake
// column holds dates, and the status column holds statuses, not dates or
// numbers. A few odd rows are tolerated (10%); a column of nonsense is not.
function historicLayoutProblem(rows){
  if (!rows.length) return "";
  var C = CONFIG.HISTORIC.COLUMNS;
  var badId = 0, badDate = 0, badStatus = 0;
  rows.forEach(function(row){
    if (!HISTORIC_ID_RE.test(cellVal(row, C.RECORD_ID))) badId++;
    var d = cellVal(row, C.INTAKE_DATE);
    if (d && !parseDate(d)) badDate++;
    var s = cellVal(row, C.STATUS);
    if (s && (parseDate(s) || /^[\d.,$ -]+$/.test(s))) badStatus++;
  });
  // More than one row in ten wrong means the column holds something else.
  // (An earlier "at least max(1, n/10)" test refused a report of under 20
  // rows over a single odd permit number, contradicting the 10% promise.)
  var tooMany = function(bad){ return bad * 10 > rows.length; };
  if (tooMany(badId)) return "The permit-number column (" + C.RECORD_ID + ") does not hold permit numbers.";
  if (tooMany(badDate)) return "The intake-date column (" + C.INTAKE_DATE + ") does not hold dates.";
  if (tooMany(badStatus)) return "The status column (" + C.STATUS + ") does not hold statuses.";
  return "";
}

// Add the Historic report's rows to the permits already read from the main
// report: a permit found in both gets a Historic track; one found only here
// becomes a permit of its own (it shows under Historic only).
function mergeHistoricRows(permits, rows){
  var C = CONFIG.HISTORIC.COLUMNS;
  var skipped = 0;
  rows.forEach(function(row){
    var rid = cellVal(row, C.RECORD_ID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    mergeHistoricRow(p, row);
  });
  return { rows: rows.length, skipped: skipped };
}

// Fetch the Historic report's text. NEVER rejects: if the Historic report is
// unavailable the other views must still work, so a failure is returned as
// { error } and recorded by mergeHistoricResult instead of failing the load.
function fetchHistoricText(){
  return fetch(CONFIG.HISTORIC_PROXY_URL, { credentials: "include", cache: "no-store" })
    .then(function(resp){
      if (!resp.ok) {
        return resp.text().then(function(errBody){
          var detail = errBody && errBody.trim() ? errBody.trim() : (resp.statusText || "");
          throw new Error("HTTP " + resp.status + "\n\n" + detail);
        });
      }
      return resp.text();
    })
    .then(function(text){ return { text: text }; },
          function(err){ return { error: err }; });
}

// Merge a fetched Historic report into `data` (from the main report), and
// record the outcome on data.historic for the header line and the tab.
//
// If this fetch failed but an earlier one worked, the earlier Historic rows
// are merged in again and marked stale, so a passing report-server problem
// does not empty the Historic view (the main report already keeps its last
// good copy the same way). Nothing is stored on disk: the copy lives only
// as long as the window.
var _historicLastGood = null;      // { rows, at } from the last good fetch
function mergeHistoricResult(data, got){
  try {
    if (got.error) throw got.error;
    var rows = parseHistoricXml(got.text);
    var merged = mergeHistoricRows(data.permits, rows);
    _historicLastGood = { rows: rows, at: new Date() };
    data.historic = { ok: true, rows: merged.rows, skipped: merged.skipped };
  } catch (err) {
    console.error("Historic report not loaded:", err);
    var message = String(err && err.message || err);
    if (_historicLastGood) {
      var kept = mergeHistoricRows(data.permits, _historicLastGood.rows);
      data.historic = { ok: false, stale: true, at: _historicLastGood.at,
                        rows: kept.rows, message: message };
    } else {
      data.historic = { ok: false, message: message };
    }
  }
  return data;
}

// Path 1: automatic fetch through the local server (serve_dashboard.py)
// running on this machine. The server fetches SSRS using your Windows
// credentials and hands the XML back same-origin, so the browser is happy.
// This is the normal path - staff just click Refresh. The main report is
// required; the Historic report is added if it can be had. Both are asked
// for at once (each is a separate fetch on the server): waiting for the main
// report before even starting the Historic one made every Refresh take the
// two fetch times added together.
function fetchAndParse(){
  var historic = fetchHistoricText();
  return fetchMainReport().then(function(data){
    return historic.then(function(got){ return mergeHistoricResult(data, got); });
  });
}

function fetchMainReport(){
  return fetch(CONFIG.PROXY_URL, {
    credentials: "include",
    cache: "no-store"
  }).then(function(resp){
    if (!resp.ok) {
      // The local server returns a plain-text body explaining exactly what
      // went wrong (SSRS HTTP code, network error, etc.). Surface that
      // rather than a bare "HTTP 502".
      return resp.text().then(function(errBody){
        var detail = errBody && errBody.trim() ? errBody.trim() : (resp.statusText || "");
        throw new Error("HTTP " + resp.status + "\n\n" + detail);
      });
    }
    return resp.text();
  }).then(function(text){
    return parseReportXml(text, "The report");
  }).catch(function(err){
    if (!err.stage) err.stage = "fetch";
    throw err;
  });
}

// Path 2: a file the user downloaded and handed us. Always works, no
// network involved at all.
function readFileAndParse(file){
  return new Promise(function(resolve, reject){
    if (!file) { reject(new Error("No file was selected.")); return; }
    var reader = new FileReader();
    reader.onload = function(){
      try {
        resolve(parseReportXml(String(reader.result), "That file"));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = function(){
      var err = new Error("Could not read \"" + file.name + "\" from disk. " +
        "If the file is open in another program, close it and try again.");
      err.stage = "file";
      reject(err);
    };
    reader.readAsText(file);
  });
}

function ingestDetailsElements(detailsList){
  // Use a Map to preserve insertion order while allowing fast lookup.
  // Multiple Details elements can share a RECORD_ID; they merge into one permit.
  var permits = new Map();
  var skipped = 0;

  for (var i = 0; i < detailsList.length; i++) {
    var el = detailsList[i];
    // Convert all attributes to a plain row object
    var row = {};
    var attrs = el.attributes;
    for (var a = 0; a < attrs.length; a++) {
      row[attrs[a].name] = attrs[a].value;
    }
    var rid = cellVal(row, "RECORD_ID");
    if (!rid) { skipped++; continue; }
    var p = permits.get(rid);
    if (!p) {
      p = makePermit(rid);
      permits.set(rid, p);
    }
    mergeRow(p, row);
  }
  return { permits: permits, skipped: skipped, total: detailsList.length };
}

