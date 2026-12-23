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
    // IPERF (7.33): a server answer in the plain shape it is written in is
    // read by scanSourceRows; anything else (and every error) by DOMParser.
    var scanned = scanSourceRows(checkedReportText(text, where), spec.namespace);
    if (scanned) return sourceRowsFrom(scanned.rows, scanned.via, where, spec);
    var doc = readXmlDocument(text, where);
    var root = doc.documentElement;
    if (!reportRootMatches(root, spec.namespace)) {
      throw new Error(where + " is not the dashboard's " + spec.what + ".");
    }
    var details = doc.getElementsByTagNameNS(spec.namespace, "Details");
    if (spec.maxRows && details.length > spec.maxRows) throw reportLimitError(where);
    return sourceRowsFrom(Array.prototype.map.call(details, attributeRow), root.getAttribute("DashboardSource") || "", where, spec);
  } catch (err) { err.stage = "parse"; throw err; }
}

// The checks and scope of parseSourceRows over rows already read, by either
// reader: one definition, so the two can never decide differently.
function sourceRowsFrom(found, via, where, spec){
  if (spec.maxRows && found.length > spec.maxRows) throw reportLimitError(where);
  var rows = [], skipKey = spec.skipCount || "scopeSkipped";
  for (var i = 0; i < found.length; i++) {
    var row = found[i];
    var problem = spec.check(row, where);
    if (problem) throw new Error(where + " has an unexpected layout: " + problem);
    if (spec.inScope && !spec.inScope(row)) { rows[skipKey] = (rows[skipKey] || 0) + 1; continue; }
    rows.push(row);
  }
  rows.via = via;
  return rows;
}

// IPERF (7.33): the server writes every database answer as one <Report
// xmlns="<namespace>"> holding attribute-only <Details .../> rows. DOMParser
// built a full document for it (150,000 contact rows took about 1.5 s) and
// every value then crossed into script one getAttribute at a time. This reads
// that one plain shape straight from the text, with the XML rules for it:
// attribute values normalised (a literal tab, line break or CRLF is one
// space), the five named and numeric character references decoded, and names
// matched exactly. It returns null, and the caller uses DOMParser instead,
// for anything else at all: another root or namespace, a prefix or a second
// namespace declaration, a DOCTYPE, CDATA, a processing instruction other
// than the opening declaration, text between elements, a character XML does
// not allow, a bad or unknown reference, a repeated attribute, or tags that
// do not nest. So every error message, and every unusual answer, is exactly
// what DOMParser gives; tests/js/xml-scan.test.js and the browser area
// sources hold the two readers to the same rows.
// Match only at lastIndex. Searching forward after a miss would scan
// every remaining suffix of a long run of trailing spaces.
var XML_SCAN_TAG = /[ \t\r\n]*<(?:(\/)?([A-Za-z_][\w.-]*)((?:[ \t\r\n]+[A-Za-z_][\w.-]*[ \t\r\n]*=[ \t\r\n]*(?:"[^"<]*"|'[^'<]*'))*)[ \t\r\n]*(\/)?>|!--((?:[^-]|-(?!-))*)-->)/y;
var XML_SCAN_ATTR = /[ \t\r\n]+([A-Za-z_][\w.-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"<]*)"|'([^'<]*)')/g;
var XML_SCAN_DECL = /^<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(["'])1\.[0-9]+\1(?:[ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(["'])[A-Za-z][\w.-]*\2)?(?:[ \t\r\n]+standalone[ \t\r\n]*=[ \t\r\n]*(["'])(?:yes|no)\3)?[ \t\r\n]*\?>/;
var XML_SCAN_BAD_CHAR = /[\x00-\x08\x0B\x0C\x0E-\x1F\uD800-\uDFFF\uFFFE\uFFFF]/u;
var XML_SCAN_REF = /&(?:(amp|lt|gt|quot|apos)|#([0-9]+)|#x([0-9a-fA-F]+));|&/g;
var XML_SCAN_NAMED = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'"};
// fieldName: optional, the row's name for a <Details> attribute.
function scanSourceRows(text, namespace, fieldName){
  if (XML_SCAN_BAD_CHAR.test(text)) return null;
  var pos = 0, decl = XML_SCAN_DECL.exec(text);
  if (decl) pos = decl[0].length;
  _scanValues = new Map();
  try { return scanRows(text, pos, namespace, [], [], fieldName); }
  finally { _scanValues = null; }
}
function scanRows(text, pos, namespace, stack, rows, fieldName){
  var root = null, closed = false, m;
  XML_SCAN_TAG.lastIndex = pos;
  while (pos < text.length) {
    m = XML_SCAN_TAG.exec(text);
    if (!m || m.index !== pos) {
      // Only white space may be left, and only after the root has closed.
      if (closed && !/[^ \t\r\n]/.test(text.slice(pos))) break;
      return null;
    }
    pos = XML_SCAN_TAG.lastIndex;
    if (m[2] === undefined) {                              // a comment
      if (m[5].charAt(m[5].length - 1) === "-") return null;
      continue;
    }
    if (closed) return null;                               // a second root
    if (m[1]) {                                            // a closing tag
      if (m[3] || m[4] || stack.pop() !== m[2]) return null;
      if (!stack.length) closed = true;
      continue;
    }
    if (m[2] === "parsererror") return null;  // readXmlDocument checks this marker
    var attrs = scanAttributes(m[3], root && m[2] === "Details" ? fieldName : null);
    if (!attrs) return null;
    if (!root) {
      if (m[2] !== "Report" || attrs.xmlns !== namespace) return null;
      root = attrs;
    } else if (Object.prototype.hasOwnProperty.call(attrs, "xmlns")) return null;
    else if (m[2] === "Details") rows.push(attrs);
    if (m[4]) { if (!stack.length) closed = true; }
    else stack.push(m[2]);
  }
  if (!closed) return null;
  return {rows: rows, via: root.DashboardSource || ""};
}
// Each distinct value is kept once per answer, as DOMParser's documents
// keep attribute values (shared strings): dates, statuses, types and names
// repeat across tens of thousands of rows. The copy also matters: a value
// matched out of the answer can be a slice of the whole answer text (V8
// keeps a substring of 13 or more characters as a view of its parent), and
// one kept slice would keep all 30 MB of it.
var _scanValues = null;
function scanShared(text){
  var kept = _scanValues.get(text);
  if (kept === undefined) {
    kept = text.length < 13 ? text : (text + " ").slice(0, -1);
    _scanValues.set(kept, kept);
  }
  return kept;
}
// One tag's attributes in document order, or null to use DOMParser.
function scanAttributes(text, fieldName){
  var row = {}, a;
  if (!text) return row;
  XML_SCAN_ATTR.lastIndex = 0;
  while ((a = XML_SCAN_ATTR.exec(text))) {
    var name = fieldName ? fieldName(a[1]) : a[1], value = a[2] !== undefined ? a[2] : a[3];
    // A plain object's __proto__ setter would hide a repeated attribute.
    if (name === "__proto__" || Object.prototype.hasOwnProperty.call(row, name)) return null;
    // XML 1.0 2.11 and 3.3.3: a literal CRLF, CR, LF or tab in a value is
    // one space; references are decoded after that and keep what they name.
    if (/[\t\n\r]/.test(value)) value = value.replace(/\r\n|[\t\n\r]/g, " ");
    if (value.indexOf("&") >= 0 && (value = scanDecode(value)) === null) return null;
    row[name] = scanShared(value);
  }
  return row;
}
function scanDecode(value){
  var bad = false;
  var out = value.replace(XML_SCAN_REF, function(m, named, dec, hex){
    if (named) return XML_SCAN_NAMED[named];
    var n = dec !== undefined ? parseInt(dec, 10) : hex !== undefined ? parseInt(hex, 16) : -1;
    if (!(n === 0x9 || n === 0xA || n === 0xD || (n >= 0x20 && n <= 0xD7FF) ||
          (n >= 0xE000 && n <= 0xFFFD) || (n >= 0x10000 && n <= 0x10FFFF))) { bad = true; return ""; }
    return String.fromCodePoint ? String.fromCodePoint(n) : String.fromCharCode(n);
  });
  return bad ? null : out;
}

// The checks every report needs before its own structure is looked at:
// not empty, not a web page, well-formed XML. Returns the parsed document.
function readXmlDocument(text, where){
  text = checkedReportText(text, where);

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
// Not empty and not a web page; a leading byte-order mark removed.
function checkedReportText(text, where){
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
  return text;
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

