// ============================================================================
// ISSUED PERMITS — the issued-permit summary (database-only source, 6.10;
// roadmap S1, trial)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "issued" (report_scripts.ISSUED_SQL): one
// row per Permitting/Building or Permitting/Zoning permit issued in the last
// 90 days and not yet closed, read live from Accela. The maintainer tested
// and accepted this trial mapping (docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md);
// DBA authority confirmation is pending. The issued date is
// the date the Permit Issuance task was completed as "Issued" (US Central;
// 6.11, since BPERMIT_DETAIL.FIRST_ISSUED_DATE stopped in 2010); a closed date means finaled,
// expired or withdrawn. These are records, not reviews: the view lists them
// through a record track (F6) and never invents a review task for them.

function parseIssuedXml(text, sourceLabel){
  try { return parseIssuedXmlContent(text, sourceLabel || "The issued-permit summary"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseIssuedXmlContent(text, where){
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!issuedRootMatches(root)) {
    throw new Error(where + " is not the dashboard's issued-permit summary.");
  }
  var details = doc.getElementsByTagNameNS(CONFIG.ISSUED.NAMESPACE, "Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = attributeRow(details[i]);
    if (!row.RecordID || !row.IssuedDate || !row.RecordGroup || !row.RecordType) {
      throw new Error(where + " has an unexpected layout: a row has no RecordID, IssuedDate or record type.");
    }
    // The record population is the source's own type metadata, never a
    // guess from the public number. Anything outside it is not listed.
    if (collapse(row.RecordGroup) !== "permitting" || ["building", "zoning"].indexOf(collapse(row.RecordType)) < 0) {
      rows.scopeSkipped = (rows.scopeSkipped || 0) + 1;
      continue;
    }
    rows.push(row);
  }
  rows.via = root.getAttribute("DashboardSource") || "";
  return rows;
}

function issuedRootMatches(root){
  return !!root && root.localName === "Report" &&
    (root.namespaceURI === CONFIG.ISSUED.NAMESPACE || root.getAttribute("Name") === CONFIG.ISSUED.NAMESPACE);
}

// "Building / Residential / New" from the reported type hierarchy, without
// the group every listed permit shares.
function issuedTypeText(row){
  return [row.RecordType, row.RecordSubType, row.RecordCategory].map(clean)
    .filter(function(v){ return v && v.toUpperCase() !== "NA"; }).join(" / ");
}

// One permit's single item on the record track. The issued date is the
// item's date, so ages count from it; the status is the record's current
// status (often "Issued"). The person is the record's own "Assigned to
// Staff" in Accela (6.36; AssignedStaff, often the inspector), shown in the
// Staff column; blank when the source does not report it.
function issuedItemFromRow(row){
  var raw = clean(row.IssuedDate), balance = issuanceNumber(row.Balance);
  return {
    id: "isd", key: "isd", task: "Issued permit", parent: "", label: "Issued permit",
    status: clean(row.Status), date: parseDate(raw), rawDate: raw,
    statusDate: parseDate(clean(row.StatusDate)), type: issuedTypeText(row), balance: balance,
    active: true, activityKnown: true, complete: false, completionKnown: true,
    reviewer: clean(row.AssignedStaff), dept: "",
    // A balance left on an issued permit is worth seeing on the card.
    comments: balance !== null && balance > 0 ? "Balance due " + issuanceMoney(balance) : ""
  };
}

// Adds the issued permits to the record map. One row per permit (the
// source's key); a repeated row keeps the first.
function mergeIssuedRows(permits, rows){
  var skipped = rows.scopeSkipped || 0;
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    if (p.isd_item) return;
    p.isd_item = issuedItemFromRow(row);
    p.has_isd = true;
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    offerRecordIdentity(p, [row.AccelaID1, row.AccelaID2, row.AccelaID3], "issued");
    if (p.isd_item.date) recordFact(p, {kind: "issued", value: true, at: p.isd_item.date, source: "issued"});
  });
  return { rows: rows.length, skipped: skipped };
}

// The status cards split the 90 days by how recently the permit was issued
// (calendar days, today = 0). An unreadable date is "Other", never guessed.
function issuedCategory(t){
  if (!t.date) return [CAT_OTHER, null];
  var days = calendarDaysBetween(t.date, STATE.today);
  if (days <= CONFIG.ISSUED.RECENT_DAYS) return [CAT_NEEDS_REV, null];
  if (days <= CONFIG.ISSUED.MONTH_DAYS) return [CAT_ON_APPL, null];
  return [CAT_REV_DONE, null];
}

// Full details: what the source reported about the issuance.
function issuedDetailHtml(p){
  var t = p.isd_item;
  return '<dl class="dr-kv">' +
    '<dt>Issued</dt><dd>' + (t.date ? esc(fmtDate(t.date)) : '<span class="dr-muted">Not reported</span>') + '</dd>' +
    '<dt>Current status</dt><dd>' + (t.status ? esc(t.status) : '<span class="dr-muted">Not reported</span>') +
      (t.statusDate ? ' <span class="dr-muted">since ' + esc(fmtDate(t.statusDate)) + '</span>' : '') + '</dd>' +
    '<dt>Type</dt><dd>' + (t.type ? esc(t.type) : '<span class="dr-muted">Not reported</span>') + '</dd>' +
    '<dt>Balance</dt><dd>' + (t.balance === null ? '<span class="dr-muted">Not reported</span>' :
      esc((t.balance < 0 ? "Credit " : "") + issuanceMoney(t.balance))) + '</dd>' +
    '</dl><p class="dr-muted">Issued within the source\'s ' + CONFIG.ISSUED.WINDOW_DAYS + '-day window and not closed (trial). Source: ' +
      esc(reportFreshness("issued", (STATE.reports || {}).issued, new Date()).short) + '. Confirm in Accela before acting.</p>';
}
