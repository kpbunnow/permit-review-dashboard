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

// One <Details> element's attributes as a plain row object (every report's
// rows are attribute-only elements).
function attributeRow(el){
  var row = {};
  // Chromium materializes an Attr node for each indexed attribute. On the
  // contacts report this can mean a million temporary nodes. Read the same
  // XML names and decoded values without retaining those wrappers.
  if (el.getAttributeNames) {
    var names = el.getAttributeNames();
    for (var i = 0; i < names.length; i++) row[names[i]] = el.getAttribute(names[i]);
  } else {
    var attrs = el.attributes;
    for (var a = 0; a < attrs.length; a++) row[attrs[a].name] = attrs[a].value;
  }
  return row;
}

// Does a database answer's root belong to the source with this namespace?
// The page's own exports carry it as the namespace, the server's answers
// also as the root's Name.
function reportRootMatches(root, namespace){
  return !!root && root.localName === "Report" &&
    (root.namespaceURI === namespace || root.getAttribute("Name") === namespace);
}

// The rows of one database source's answer (6.61: the steps the seven
// database parsers each repeated). spec:
//   namespace  the source's XML namespace (its root and its <Details>)
//   what       its name in "<where> is not the dashboard's <what>."
//   check(row, where) "" for a usable row, or the end of "<where> has an
//              unexpected layout: ..." (one bad row refuses the whole answer;
//              a check may also throw its own error)
//   inScope(row) optional: false leaves the row out, counted in
//              rows[spec.skipCount || "scopeSkipped"]
//   maxRows    optional: more rows than this throws reportLimitError(where)
// Errors carry stage "parse" (the status overlay says the answer was wrong,
// not unreachable). rows.via is the root's DashboardSource.
function parseSourceRows(text, where, spec){
  try {
    var doc = readXmlDocument(text, where);
    var root = doc.documentElement;
    if (!reportRootMatches(root, spec.namespace)) {
      throw new Error(where + " is not the dashboard's " + spec.what + ".");
    }
    var details = doc.getElementsByTagNameNS(spec.namespace, "Details");
    if (spec.maxRows && details.length > spec.maxRows) throw reportLimitError(where);
    var rows = [], skipKey = spec.skipCount || "scopeSkipped";
    for (var i = 0; i < details.length; i++) {
      var row = attributeRow(details[i]);
      var problem = spec.check(row, where);
      if (problem) throw new Error(where + " has an unexpected layout: " + problem);
      if (spec.inScope && !spec.inScope(row)) { rows[skipKey] = (rows[skipKey] || 0) + 1; continue; }
      rows.push(row);
    }
    rows.via = root.getAttribute("DashboardSource") || "";
    return rows;
  } catch (err) { err.stage = "parse"; throw err; }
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
    if (root.namespaceURI === SSRS_NS) {
      var empty = ingestDetailsElements(details);
      empty.via = root.getAttribute("DashboardSource") || "";
      return empty;
    }
    throw new Error(where + " is valid XML but contains no permit records.\n\n" +
      "Either the report genuinely returned no rows, or the response came " +
      "from a different report. Check the report opens normally in the " +
      "report portal.");
  }
  if (!Array.prototype.some.call(details, function(el){ return el.hasAttribute("RECORD_ID"); })) {
    throw new Error(where + " has an unexpected column layout: RECORD_ID is missing. Download the active workflow report and try again.");
  }
  var snapshot = ingestDetailsElements(details);
  // Read straight from the database (serve_dashboard.py ACTIVE_WORKFLOW_SOURCE):
  // the badge and support details say so, as for Site Plan.
  snapshot.via = root.getAttribute("DashboardSource") || "";
  return snapshot;
}

// Network coordination lives in 57-reports.js; each source settles independently.

// Path 2: a file the user downloaded and handed us. Always works, no
// network involved at all.
function readFileAndParse(file){
  return new Promise(function(resolve, reject){
    if (!file) { reject(new Error("No file was selected.")); return; }
    var reader = new FileReader();
    reader.onload = function(){
      try {
        resolve(parseReportFile(String(reader.result), file.name));
      } catch (err) {
        if (!err.stage) err.stage = "parse";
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
  var permits = new Map(), aliases = new Map();
  var skipped = 0;

  for (var i = 0; i < detailsList.length; i++) {
    var row = attributeRow(detailsList[i]);
    var rid = cellVal(row, "RECORD_ID");
    if (!rid) { skipped++; continue; }
    var alias = recordNumberKey(rid);
    var p = permits.get(aliases.get(alias) || rid);
    if (!p) {
      p = makePermit(rid);
      permits.set(rid, p);
      aliases.set(alias, rid);
    }
    mergeRow(p, row);
  }
  return { permits: permits, skipped: skipped, total: detailsList.length };
}

