// ============================================================================
// INSPECTIONS — completed inspections in an issued permit's Full details (6.33)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "inspections" (report_scripts.INSPECTIONS_SQL):
// one row per inspection with a recorded result on ONE permit, read live from
// Accela when Full details opens on a permit the Issued permits view lists
// (DETAIL_SECTIONS "inspections", 32-records.js). It is a scoped source
// (92-scoped-sources.js): its answer is cached per permit and never merged
// into the list. Maintainer decisions (December 2026,
// docs/PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md): completed only (a result
// was recorded), cancelled and rescheduled left out, the inspection type
// shown, every result comment shown, newest first. The date is Accela's
// Inspection Date (the day it was resulted), not the scheduled date.
//
// Registered in SCOPED_SOURCES (92-scoped-sources.js), which is declared
// after this file; the declaration there uses this object.
var INSPECTIONS_SOURCE = {
  id: "inspections", label: "Inspections", url: CONFIG.INSPECTIONS_PROXY_URL,
  namespace: CONFIG.ISSUED.INSPECTIONS.NAMESPACE, name: CONFIG.ISSUED.INSPECTIONS.NAMESPACE, schema: 1,
  timeoutMs: CONFIG.INSPECTIONS_TIMEOUT_MS, maxBytes: CONFIG.ISSUED.INSPECTIONS.MAX_BYTES,
  maxRows: CONFIG.ISSUED.INSPECTIONS.MAX_ROWS, maxValueChars: CONFIG.ISSUED.INSPECTIONS.MAX_VALUE_CHARS,
  required: ["RecordID", "InspectionId", "ResultType"], scopeColumns: {record: "RecordID"},
  // Mirrors the server's declared parameters (DATABASE_VIEWS "inspections").
  params: [{ name: "record", type: "record", required: true, max_len: 30 }]
};

// The pill tone of a result (display only; what the result means is
// inspectionOutcome in 31-work-states.js).
function inspectionTone(row){
  var outcome = inspectionOutcome(row.ResultType);
  return outcome === "passed" ? "st-ok" : outcome === "failed" ? "st-warn" : "";
}

// Newest first by the full inspection timestamp, then by Accela's inspection number, so
// the order does not depend on the order the rows arrived in. Rows for
// another permit are never shown (parseScopedAnswer refuses them too).
function inspectionRows(p, rows){
  return rows.filter(function(r){ return clean(r.RecordID) === p.record_id; }).map(function(r){
    // workflowTime ranks milliseconds. SQL datetime2 can distinguish four
    // more digits. Keep numeric IDs exact even above Number.MAX_SAFE_INTEGER.
    var time = workflowTime(r.InspectionDate);
    var fraction = time === null ? null : clean(r.InspectionDate).match(/\.(\d{1,7})/);
    var id = clean(r.InspectionId);
    return { row: r, time: time, ticks: fraction ? Number(fraction[1].padEnd(7, "0").slice(3)) : 0,
      num: (/^\d+$/.test(id) ? id : "0").padStart(20, "0") };
  }).sort(function(a, b){
    var at = a.time !== null ? a.time : -Infinity, bt = b.time !== null ? b.time : -Infinity;
    return bt - at || b.ticks - a.ticks || (a.num === b.num ? 0 : a.num > b.num ? -1 : 1);
  }).map(function(x){ return x.row; });
}

// Full details: the table of completed inspections (pure; view is what
// scopedView gives: the rows loaded so far).
function inspectionsHtml(p, view){
  var rows = inspectionRows(p, view.rows || []);
  if (!rows.length) return '<p class="rd-note">No completed inspections reported for this permit.</p>';
  var none = '<span class="kv-none">—</span>';
  var body = rows.map(function(r){
    var date = parseDate(r.InspectionDate), result = clean(r.Result) || clean(r.ResultType), tone = inspectionTone(r);
    return '<tr data-inspection="' + esc(clean(r.InspectionId)) + '">' +
      '<td data-label="Date">' + (date ? esc(fmtDate(date)) : none) + '</td>' +
      '<th scope="row" data-label="Inspection">' + (clean(r.InspectionType) ? esc(clean(r.InspectionType)) : none) + '</th>' +
      '<td data-label="Inspector">' + (clean(r.Inspector) ? esc(clean(r.Inspector)) : none) + '</td>' +
      '<td data-label="Result">' + (result ? '<span class="st-pill' + (tone ? " " + tone : "") + '">' + esc(result) + '</span>' : none) + '</td>' +
      '<td class="rd-cmt" data-label="Result Comment">' + (clean(r.ResultComment) ? linkedTextHtml(r.ResultComment.trim(), p.record_id) : none) + '</td>' +
    '</tr>';
  }).join("");
  return '<div class="rd-wrap"><table class="rd-table insp-table"><thead><tr><th scope="col">Date</th>' +
    '<th scope="col">Inspection</th><th scope="col">Inspector</th><th scope="col">Result</th>' +
    '<th scope="col">Result Comment</th></tr></thead><tbody>' + body + '</tbody></table></div>';
}
