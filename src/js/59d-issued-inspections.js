// ============================================================================
// ISSUED PERMITS — inspection summary (database-only source, 6.39)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "issued_inspections"
// (report_scripts.ISSUED_INSPECTIONS_SQL): one row per permit the
// issued-permit summary lists, with its completed and scheduled inspection
// counts, the next scheduled date and the latest completed inspection. The
// 6.38 queues (Needs Inspection, Needs Next Inspection, Failed Inspection
// Needs Follow-up, About To Expire) read it. 6.38 read it inside the issued
// list's own query, and the two-year list timed out; as a companion (like the
// contacts) a slow inspection read no longer holds up the list. This source
// only enriches permits the summary listed: it never adds a permit.

function parseIssuedInspectionsXml(text, sourceLabel){
  try { return parseIssuedInspectionsXmlContent(text, sourceLabel || "The issued-permit inspection summary"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseIssuedInspectionsXmlContent(text, where){
  var doc = readXmlDocument(text, where);
  if (!issuedInspectionsRootMatches(doc.documentElement)) {
    throw new Error(where + " is not the dashboard's issued-permit inspection summary.");
  }
  var details = doc.getElementsByTagNameNS(CONFIG.ISSUED.INSPECTION_SUMMARY.NAMESPACE, "Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = attributeRow(details[i]);
    if (!row.RecordID || !/^\d+$/.test(clean(row.InspectionsDone)) || !/^\d+$/.test(clean(row.InspectionsPending))) {
      throw new Error(where + " has an unexpected layout: a row has no RecordID or inspection counts.");
    }
    rows.push(row);
  }
  rows.via = doc.documentElement.getAttribute("DashboardSource") || "";
  return rows;
}

function issuedInspectionsRootMatches(root){
  return !!root && root.localName === "Report" &&
    (root.namespaceURI === CONFIG.ISSUED.INSPECTION_SUMMARY.NAMESPACE ||
     root.getAttribute("Name") === CONFIG.ISSUED.INSPECTION_SUMMARY.NAMESPACE);
}

// Gives each listed permit its summary and redraws its row comment. A row for
// a permit the summary did not list (the two answers came at different
// times) is counted as skipped; a listed permit without a row stays
// "not reported", so no queue guesses about it.
function mergeIssuedInspectionRows(permits, rows){
  var skipped = 0;
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    var p = rid && permits.has(rid) ? permits.get(rid) : null;
    if (!p || !p.has_isd || !p.isd_item) { skipped++; return; }
    p.isd_item.insp = issuedInspectionSummary(row);
    p.isd_item.comments = issuedItemComments(p.isd_item);
  });
  return { rows: rows.length, skipped: skipped };
}
