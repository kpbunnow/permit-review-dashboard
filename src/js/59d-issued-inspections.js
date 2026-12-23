// ============================================================================
// ISSUED PERMITS — inspection summary (database-only source, 6.39)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "issued_inspections"
// (report_scripts.ISSUED_INSPECTIONS_SQL): one row per permit the
// issued-permit summary lists, with its completed and scheduled inspection
// counts, its scheduled dates (the earliest, the next from today on, the last,
// and how many have none) and the latest completed inspection. The
// 6.38 queues (Needs Inspection, Needs Next Inspection, Failed Inspection
// Needs Follow-up, About To Expire) select by it, and every Issued permits
// queue shows it (REPORT_SOURCES.issuedInspections usedBy). 6.38 read it inside the issued
// list's own query, and the two-year list timed out; as a companion (like the
// contacts) a slow inspection read no longer holds up the list. This source
// only enriches permits the summary listed: it never adds a permit.

function parseIssuedInspectionsXml(text, sourceLabel){
  var seen = new Set();
  return parseSourceRows(text, sourceLabel || "The issued-permit inspection summary", {
    namespace: CONFIG.ISSUED.INSPECTION_SUMMARY.NAMESPACE, what: "issued-permit inspection summary",
    check: function(row){
      if (!row.RecordID || !clean(row.RecordID)) return "a row has no RecordID.";
      var key = recordNumberKey(row.RecordID);
      if (seen.has(key)) return "a permit has more than one inspection summary.";
      seen.add(key);
      // An older server does not send InspectionsUndated (issuedSchedule).
      var undated = clean(row.InspectionsUndated);
      return !/^\d+$/.test(clean(row.InspectionsDone)) || !/^\d+$/.test(clean(row.InspectionsPending)) ||
        (undated && !/^\d+$/.test(undated)) ?
        "a row has invalid inspection counts." : "";
    }
  });
}

function issuedInspectionsRootMatches(root){ return reportRootMatches(root, CONFIG.ISSUED.INSPECTION_SUMMARY.NAMESPACE); }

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
    issuedItemForDay(p.isd_item, STATE.today);
  });
  // The two snapshots may differ even when their row counts agree.
  var result = {rows: rows.length, skipped: skipped}, missing = 0;
  permits.forEach(function(p){
    if (p.has_isd && p.isd_item && !p.isd_item.insp.known) missing++;
  });
  if (missing) result.missingPermits = missing;
  return result;
}
