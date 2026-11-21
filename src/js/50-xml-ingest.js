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

// Path 1: automatic fetch through the local server (serve_dashboard.py)
// running on this machine. The server fetches SSRS using your Windows
// credentials and hands the XML back same-origin, so the browser is happy.
// This is the normal path - staff just click Refresh. The main report is
// required; the Historic report is added if it can be had. Both are asked
// for at once (each is a separate fetch on the server): waiting for the main
// report before even starting the Historic one made every Refresh take the
// two fetch times added together.
function fetchAndParse(seq){
  var historic = fetchHistoricText();
  return fetchMainReport().then(function(data){
    return historic.then(function(got){
      // A discarded load must not change the fallback cache either.
      if (seq !== undefined && seq !== _loadSeq) return data;
      return mergeHistoricResult(data, got);
    });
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

