// ============================================================================
// SITE PLAN — building plans approved at the same location (TRIAL-96-G)
// ============================================================================
//
// Accela links no Site Plan record to a building permit, so the server compares
// their parcels and addresses (site_plan_approvals.py) and answers with the
// permits to show beside each record: /site_approvals.xml, a companion of the
// Site Plan report. It never adds a record and changes no task, count or
// readiness. The maintainer, December 27, 2026: only permits whose Building
// Code plan review is approved; one still in review is not listed at all.
//
// The same place is not the same project: in the maintainer's 32 judged pairs
// every place was right, and 14 of the 17 the row announces were one project.
// So the words are always "at this location", and Full details puts the two
// descriptions side by side.

var SITE_APPROVAL_RESULTS = ["approved", "check", "older", "none", "unable"];
// location_match.evidence(): what the two records' places have in common.
var SITE_APPROVAL_PLACES = {
  "parcel and address": "Same parcel and address",
  "parcel, another address": "Same parcel, different address",
  "parcel, address unclear": "Same parcel, address incomplete",
  "address, another parcel": "Same address, different parcel",
  "address, no parcel to compare": "Same address"
};

function parseSiteApprovalsXml(text, sourceLabel){
  var seen = new Set();
  return parseSourceRows(text, sourceLabel || "The building plans at Site Plan locations", {
    namespace: CONFIG.LAND_USE.APPROVALS_NAMESPACE, what: "building plans at Site Plan locations",
    check: function(row){
      if (!clean(row.RecordID)) return "a row has no RecordID.";
      if (SITE_APPROVAL_RESULTS.indexOf(row.Result) < 0) return "a row has an unknown result.";
      var permit = row.Result !== "none" && row.Result !== "unable";
      if (permit !== !!clean(row.PermitID)) return "a row does not say which permit it is about.";
      if (!clean(row.SiteID1) || !clean(row.SiteID2) || !clean(row.SiteID3)) return "a row lacks the Site Plan key.";
      if (permit && (!clean(row.PermitID1) || !clean(row.PermitID2) || !clean(row.PermitID3))) return "a row lacks the building permit key.";
      if (row.Result === "approved" && !parseDate(row.ApprovedOn)) return "an approval lacks a valid date.";
      var key = CONFIG.LAND_USE.APPROVALS_KEY.map(function(f){ return row[f] || ""; }).join("|");
      if (seen.has(key)) return "a permit is listed twice for one record.";
      seen.add(key);
      return "";
    }
  });
}

function siteApprovalsRootMatches(root){ return reportRootMatches(root, CONFIG.LAND_USE.APPROVALS_NAMESPACE); }

// p.site_approvals: {approved, check, older} lists of permits and `unable`
// (the server could not compare this record). A record without it was not in
// the answer: it is newer than that answer, or the answer has not arrived.
function mergeSiteApprovalRows(permits, rows){
  var skipped = 0;
  rows.forEach(function(row){
    var rid = clean(row.RecordID), p = permits.has(rid) ? permits.get(rid) : null;
    // Another record that carries the same number must not lend its permits.
    var sameSite = p && (p.identity_evidence || []).some(function(e){
      return e.source === "landuse" && e.parts[0] === row.SiteID1 && e.parts[1] === row.SiteID2 && e.parts[2] === row.SiteID3;
    });
    if (!p || !p.has_lu || !sameSite || identityConflict(p)) { skipped++; return; }
    var mine = p.site_approvals || (p.site_approvals = {approved: [], check: [], older: [], unable: false});
    if (row.Result === "unable") { mine.unable = true; return; }
    if (row.Result === "none") return;
    mine[row.Result].push({ id: clean(row.PermitID), key: [clean(row.PermitID1), clean(row.PermitID2), clean(row.PermitID3)],
      status: clean(row.PermitStatus), approved: parseDate(row.ApprovedOn), conditions: row.Conditions === "Y",
      reason: clean(row.Reason), place: SITE_APPROVAL_PLACES[row.Place] || "Location not certain", work: clean(row.Work) });
  });
  var unchecked = 0;
  permits.forEach(function(p){
    if (p.has_lu && landUseRecordOpen(p) && (!p.site_approvals || p.site_approvals.unable)) unchecked++;
    if (p.site_approvals) ["approved", "check", "older"].forEach(function(k){
      p.site_approvals[k].sort(function(a, b){ return (b.approved || 0) - (a.approved || 0) || (a.id < b.id ? -1 : 1); });
    });
  });
  return {rows: rows.length, skipped: skipped, uncheckedSites: unchecked};
}

// The approved permits staff are told about on the row, newest approval first.
function siteApprovedPermits(p){ return p && p.site_approvals ? p.site_approvals.approved : []; }

function siteApprovalCount(permits){
  return permits.filter(function(p){ return p.has_lu && landUseRecordOpen(p) && siteApprovedPermits(p).length > 0; }).length;
}

// On the row: the newest one's number, which opens it in Accela, and how many
// more. Its line under the record number and address is otherwise empty.
function siteApprovalTagHtml(p){
  var found = siteApprovedPermits(p);
  if (!found.length) return "";
  var first = found[0], more = found.length - 1;
  var why = (more ? found.length + " building plans are" : "A building plan is") + " approved at this location. " +
    "It may be another project: compare the descriptions in Full details.";
  return '<span class="site-approved" title="' + esc(why) + '">Plan approved here: ' + relatedPermitLinkHtml(first) +
    (more ? ' +' + more : '') + '</span>';
}

function siteApprovalRowHtml(a, note){
  return '<tr><th scope="row">' + relatedPermitLinkHtml(a) + '</th><td data-label="Description">' +
    (a.work ? esc(a.work) : '<span class="dr-muted">No description</span>') +
    '</td><td data-label="Plan review">' + (a.approved ? "Approved " + esc(fmtDate(a.approved)) : "Approved, date not known") +
    (a.conditions ? " with conditions" : "") + '</td><td data-label="Permit status">' + esc(a.status || "Not reported") +
    '</td><td data-label="Location">' + esc(a.place) + (note ? '<br><span class="dr-muted">' + esc(note) + '</span>' : '') + '</td></tr>';
}

// Full details: this record's description above each permit's, so staff can
// tell whether they are one project.
function siteApprovalGap(){
  return viewCompleteness("lu", STATE.reports || {}, new Date()).filter(function(x){
    return x.id === "siteApprovals" && x.state !== "loading" && x.state !== "incomplete records";
  })[0];
}

function siteApprovalsHtml(p){
  var found = p.site_approvals, meta = (STATE.reports || {}).siteApprovals;
  var wait = meta && meta.ok && meta.at ? "" : sourceWait(meta);
  function note(text){ return '<p class="dr-note">' + esc(text) + '</p>'; }
  if (!found) return note(wait === "loading" ? "Looking for building plans approved at this location\u2026"
    : wait ? "Not checked: the building plans at Site Plan locations could not be loaded. Look in Accela."
    // The report is here and says nothing of this record: its Accela keys differ, or it is newer than the report.
    : "This record could not be checked for building plans. Look in Accela.");
  var rows = found.approved.map(function(a){ return siteApprovalRowHtml(a, ""); })
    .concat(found.check.map(function(a){
      return siteApprovalRowHtml(a, a.reason === "other_address" ? "Check: often another project" : "Check in Accela: its approval or status is not certain");
    }))
    .concat(found.older.map(function(a){ return siteApprovalRowHtml(a, "Approved before this Site Plan was opened"); }));
  var lead = found.approved.length ?
      (found.approved.length === 1 ? "A building plan is" : found.approved.length + " building plans are") +
      " approved at this location. The same place is not always the same project, so compare the descriptions."
    : rows.length ? "No building plan is known to be approved here for this Site Plan. These are close, so compare the descriptions."
    : found.unable ? "" : "None found. A permit entered under another address and parcel would not be found.";
  // A copy that could not be refreshed, or is old: said here, because the
  // window's warnings leave this report to its own section (saidInSection).
  var gap = siteApprovalGap();
  return (gap ? note("This may be out of date. " + gap.detail) : "") + (lead ? note(lead) : "") +
    (found.unable ? note("This record\u2019s address or parcel could not be compared fully, so a permit may be missing here. Look in Accela.") : "") +
    (rows.length ? '<div class="rd-wrap"><table class="rd-table site-approvals"><caption class="visually-hidden">Building plans at this location</caption>' +
      '<thead><tr><th scope="col">Record</th><th scope="col">Description</th><th scope="col">Plan review</th><th scope="col">Permit status</th><th scope="col">Location</th></tr></thead>' +
      '<tbody><tr class="site-this"><th scope="row">This Site Plan</th><td data-label="Description" colspan="4">' +
      (p.description ? esc(p.description) : '<span class="dr-muted">No description</span>') + '</td></tr>' + rows.join("") + '</tbody></table></div>' : "");
}
