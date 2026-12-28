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

// p.site_approvals: {approved, check, older} lists of permits, `unable` (the
// server could not compare this record) and its reason (unableReason). A record without it was not in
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
    if (row.Result === "unable") { mine.unable = true; mine.unableReason = clean(row.Reason); return; }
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

// What to confirm before a permit is taken for this record's project, from
// what the two places have in common.
var SITE_APPROVAL_CONFIRM = {
  "Same parcel and address": "that the descriptions are the same project.",
  "Same address": "the parcel (it could not be compared) and the project.",
  "Same address, different parcel": "which parcel it is on, and the project.",
  "Same parcel, address incomplete": "the address or unit, and the project."
};
function siteApprovalConfirm(a, kind){
  if (kind === "check") return a.reason === "other_address" ? "Often another project. Confirm the address and the project."
    : "Confirm its approval and status in Accela: they are not certain.";
  if (kind === "older") return "Approved before this Site Plan was opened. Confirm whether it covers this project.";
  return "Confirm " + (SITE_APPROVAL_CONFIRM[a.place] || "the location and the project.");
}

function siteApprovalRowHtml(a, kind){
  return '<tr><th scope="row">' + relatedPermitLinkHtml(a) + '</th><td data-label="Description">' +
    (a.work ? esc(a.work) : '<span class="dr-muted">No description</span>') +
    '</td><td data-label="Plan review">' + (a.approved ? "Approved " + esc(fmtDate(a.approved)) : "Approved, date not known") +
    (a.conditions ? " with conditions" : "") + '</td><td data-label="Permit status">' + esc(a.status || "Not reported") +
    '</td><td data-label="Location">' + esc(a.place) + '<br><span class="site-confirm">' + esc(siteApprovalConfirm(a, kind)) + '</span></td></tr>';
}

// Why the copy on screen may be out of date, or undefined. A retry that is
// still running does not make an old copy good, so the copy is judged as it
// was before the retry began (V's review of 7.64). The records that could not
// be compared are said on those records.
function siteApprovalGap(){
  var reports = Object.assign({}, STATE.reports || {}), meta = reports.siteApprovals;
  if (meta && meta.at) reports.siteApprovals = Object.assign({}, meta, {loading: false, uncheckedSites: 0});
  return viewCompleteness("lu", reports, new Date()).filter(function(x){
    return x.id === "siteApprovals" && x.state !== "loading";
  })[0];
}

// Is there an answer to read? "ready" (also an earlier copy), "loading" or
// "failed": then no record was checked.
function siteApprovalState(){
  var meta = (STATE.reports || {}).siteApprovals;
  return meta && meta.at ? "ready" : sourceWait(meta) === "loading" ? "loading" : "failed";
}

// Why a record's location was not compared, or not fully, in a few words; ""
// when it was, and while the answer is still on its way (then nothing is known).
var SITE_UNCHECKED_REASONS = {
  no_usable_location: "it has no usable address or parcel",
  location_not_exact: "its address or parcel is incomplete or unclear",
  parcel_on_several_streets: "its parcel is listed on several streets",
  too_many_candidates: "too many permits are at its location",
  permit_without_key: "a building permit has no complete Accela key",
  source_not_complete: "the building permit list is incomplete"
};
function siteUncheckedReason(p){
  var found = p.site_approvals, state = siteApprovalState();
  if (found) return found.unable ? SITE_UNCHECKED_REASONS[found.unableReason] || "its location could not be compared" : "";
  if (state === "loading") return "";
  if (state === "failed") return "the building plans could not be loaded";
  if (identityConflict(p)) return "the reports disagree on its Accela key";
  // No approval is ever attached by the display number alone.
  if (!(p.identity_evidence || []).some(function(e){ return e.source === "landuse" && e.parts.every(function(x){ return !!x; }); }))
    return "the Site Plan report gave no complete Accela key for it";
  return "it was not in the last building plan check";
}
// The queue "Building plan not checked": open records only, like the approved one.
function siteUnchecked(p){ return !!p && !!p.has_lu && landUseRecordOpen(p) && !!siteUncheckedReason(p); }
function siteUncheckedCount(permits){ return permits.filter(siteUnchecked).length; }

// The queue's number for "Building plan approved here". With records not
// checked it is the least there can be ("12+"), and none is no zero ("\u2013").
function siteApprovalCountText(permits, wait){
  // Asked of the records, not of the report's state: it is also true while a
  // refresh or a retry runs (V's review of 7.65).
  var n = siteApprovalCount(permits), text = countText(n, wait);
  return n && siteUncheckedCount(permits) ? text + "+" : text;
}

// Full details: this record's description above each permit's, so staff can
// tell whether they are one project. The best kind found is in sight; the
// less certain ones are one click away.
function siteApprovalsHtml(p){
  var found = p.site_approvals, why = siteUncheckedReason(p);
  function note(text){ return '<p class="dr-note">' + esc(text) + '</p>'; }
  if (!found) return note(why ? "Not checked: " + why + ". Look in Accela." : "Looking for building plans approved at this location\u2026");
  var kinds = [
    {id: "approved", title: ""},
    {id: "check", title: "Less certain matches"},
    {id: "older", title: "Approved before this Site Plan was opened"}
  ].filter(function(k){ return found[k.id].length > 0; });
  function table(kind, title, first){
    return '<div class="rd-wrap"><table class="rd-table site-approvals"><caption class="visually-hidden">' + esc(title) + '</caption>' +
      '<thead><tr><th scope="col">Record</th><th scope="col">Description</th><th scope="col">Plan review</th><th scope="col">Permit status</th><th scope="col">Location</th></tr></thead><tbody>' +
      (first ? '<tr class="site-this"><th scope="row">This Site Plan</th><td data-label="Description" colspan="4">' +
        (p.description ? esc(p.description) : '<span class="dr-muted">No description</span>') + '</td></tr>' : '') +
      found[kind].map(function(a){ return siteApprovalRowHtml(a, kind); }).join("") + '</tbody></table></div>';
  }
  var lead = found.approved.length ?
      (found.approved.length === 1 ? "A building plan is" : found.approved.length + " building plans are") +
      " approved at this location. The same place is not always the same project, so compare the descriptions."
    : kinds.length ? "No building plan is known to be approved here for this Site Plan. These are close, so compare the descriptions."
    : found.unable ? "" : "None found. A permit entered under another address and parcel would not be found.";
  // A copy that could not be refreshed, or is old: said here, because the
  // window's warnings leave this report to its own section (saidInSection).
  var gap = siteApprovalGap();
  return (gap ? note("This may be out of date. " + gap.detail) : "") + (lead ? note(lead) : "") +
    (why ? note("This record could not be compared fully: " + why + ". A permit may be missing here. Look in Accela.") : "") +
    kinds.map(function(k, i){
      return i === 0 ? table(k.id, "Building plans at this location", true)
        : drawerFoldHtml({id: "site-" + k.id, title: k.title, count: found[k.id].length, html: table(k.id, k.title, false)});
    }).join("");
}

// Copy list's cell: the permits announced, and what is not known. An empty
// cell means the location was checked and nothing is approved there.
function siteApprovalCopyText(p, gap){
  var out = siteApprovedPermits(p).map(function(a){ return a.id; }), why = siteUncheckedReason(p);
  if (why) out.push((out.length ? "Partial check (" : "Not checked (") + why + ")");
  else if (!p.site_approvals) out.push("Not checked (still loading)");
  if (p.site_approvals && gap) out.push("May be out of date. Check Accela.");
  return out.join(", ");
}
