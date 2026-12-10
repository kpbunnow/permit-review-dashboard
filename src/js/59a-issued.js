// ============================================================================
// ISSUED PERMITS — the issued-permit summary (database-only source, 6.10;
// roadmap S1, trial)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "issued" (report_scripts.ISSUED_SQL): one
// row per Permitting/Building or Permitting/Zoning permit issued in the last
// 1,097 days (6.40; 730 in 6.38, 90 before) and not yet closed, read live from Accela. The maintainer tested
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
  // 6.39: the inspection summary arrives with its own source
  // (59d-issued-inspections.js); until then it is not reported.
  var insp = issuedInspectionSummary({});
  var item = {
    id: "isd", key: "isd", task: "Issued permit", parent: "", label: "Issued permit",
    status: clean(row.Status), date: parseDate(raw), rawDate: raw,
    statusDate: parseDate(clean(row.StatusDate)), type: issuedTypeText(row), balance: balance,
    active: true, activityKnown: true, complete: false, completionKnown: true,
    reviewer: clean(row.AssignedStaff), dept: "",
    insp: insp,
    // A balance left on an issued permit is worth seeing on the card.
    balanceNote: balance !== null && balance > 0 ? "Balance due " + issuanceMoney(balance) : ""
  };
  item.comments = issuedItemComments(item);
  return item;
}

// The row's comment: the balance, then where its inspections stand (6.38).
function issuedItemComments(t){
  return [t.balanceNote, issuedInspectionText(t.insp)].filter(Boolean).join("; ");
}

// The inspection summary of each permit (6.38; since 6.39 its own source,
// ISSUED_INSPECTIONS_SQL): the
// count of completed inspections (a result recorded, as Full details lists
// them), the latest one, and any still scheduled. known is false when the
// summary has not arrived or does not report the permit: the queues then
// list nothing rather than guess "no inspections".
function issuedInspectionSummary(row){
  var count = function(v){ v = clean(v); return /^\d+$/.test(v) ? Number(v) : null; };
  var done = count(row.InspectionsDone), pending = count(row.InspectionsPending);
  return {
    known: done !== null,
    done: done === null ? 0 : done,
    pending: pending === null ? 0 : pending,
    nextDate: parseDate(clean(row.NextInspectionDate)),
    lastDate: parseDate(clean(row.LastInspectionDate)),
    lastType: clean(row.LastInspectionType),
    lastResult: clean(row.LastInspectionResult)
  };
}

function issuedInspectionText(insp){
  if (!insp || !insp.known) return "";
  var parts = [];
  if (!insp.done) parts.push("No completed inspections");
  else if (insp.lastDate) parts.push("Last inspection " + fmtDate(insp.lastDate) +
    (insp.lastResult ? " (" + insp.lastResult + (insp.lastType ? ", " + insp.lastType : "") + ")" : ""));
  if (insp.pending) parts.push(insp.nextDate ? "Next scheduled " + fmtDate(insp.nextDate) : "Inspection scheduled");
  return parts.join("; ");
}

// --- The Issued permits queues (6.38, staff definitions) --------------------
// Each is a record selector (RECORD_SELECTORS) and a queue view in the Issued
// permits tab's Queue list (REVIEW_TYPES queueOf "issued"). Ages are whole
// calendar days (or months) before today, as the Days column counts them.

function issuedQueueItem(p){
  return p && p.has_isd && p.isd_item && p.isd_item.date ? p.isd_item : null;
}

// The day `months` calendar months before `now` (start of day). A day that
// month does not have becomes its last day (May 31 less 3 months = Feb 28).
function issuedMonthsBefore(now, months){
  var d = dayStart(now), y = d.getFullYear(), m = d.getMonth() - months;
  var last = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d.getDate(), last));
}

// Needs Inspection: issued more than 90 days ago and no inspection completed.
function issuedNeedsInspection(p, now){
  var t = issuedQueueItem(p);
  return !!t && t.insp.known && t.insp.done === 0 &&
    calendarDaysBetween(t.date, now) > CONFIG.ISSUED.QUEUES.NO_INSPECTION_AFTER_DAYS;
}

// Needs Next Inspection: the latest completed inspection is more than 45
// days old. A permit with one already scheduled is still listed (the staff
// definition); its row says when.
function issuedNeedsNextInspection(p, now){
  var t = issuedQueueItem(p);
  return !!t && t.insp.known && t.insp.done > 0 && !!t.insp.lastDate &&
    calendarDaysBetween(t.insp.lastDate, now) > CONFIG.ISSUED.QUEUES.NEXT_INSPECTION_AFTER_DAYS;
}

// Failed Inspection Needs Follow-up: the last inspection failed, it was
// completed more than 30 days ago, and nothing is scheduled since (a newer
// scheduled inspection would be the last one, and it has not failed).
function issuedFailedNeedsFollowUp(p, now){
  var t = issuedQueueItem(p), q = CONFIG.ISSUED.QUEUES;
  return !!t && t.insp.known && t.insp.done > 0 && !t.insp.pending && !!t.insp.lastDate &&
    collapse(t.insp.lastResult) === collapse(q.FAILED_RESULT) &&
    calendarDaysBetween(t.insp.lastDate, now) > q.FAILED_FOLLOW_UP_AFTER_DAYS;
}

// About To Expire: issued between 21 and 24 months ago (both ends included).
function issuedAboutToExpire(p, now){
  var t = issuedQueueItem(p), q = CONFIG.ISSUED.QUEUES;
  if (!t) return false;
  var day = dayStart(t.date).getTime();
  return day <= issuedMonthsBefore(now, q.EXPIRE_FROM_MONTHS).getTime() &&
         day >= issuedMonthsBefore(now, q.EXPIRE_TO_MONTHS).getTime();
}

// The queues' own cards (6.40, staff request: status cards like the review
// views'). Every queue but Failed Inspection Needs Follow-up groups by where
// the permit's inspections stand; that one by how long ago it failed (all of
// its permits have nothing scheduled). Before the inspection summary arrives
// every permit is "Inspections not loaded", never guessed.
function issuedInspectionCategory(t, p){
  var item = issuedQueueItem(p), insp = item && item.insp;
  if (!insp || !insp.known) return [CAT_OTHER, null];
  if (insp.pending) return [CAT_REV_DONE, null];
  return [insp.done ? CAT_ON_APPL : CAT_NEEDS_REV, null];
}
function issuedFailedCategory(t, p, now){
  var item = issuedQueueItem(p), insp = item && item.insp;
  if (!insp || !insp.known || !insp.lastDate) return [CAT_OTHER, null];
  return [calendarDaysBetween(insp.lastDate, now) > CONFIG.ISSUED.QUEUES.FAILED_LONG_AGO_DAYS ? CAT_ON_APPL : CAT_NEEDS_REV, null];
}

// Issued more than `from` and up to `to` calendar months ago (6.40). The
// day exactly `from` months back belongs to the queue before.
function issuedIssuedBetweenMonths(p, now, from, to){
  var t = issuedQueueItem(p);
  if (!t) return false;
  var day = dayStart(t.date).getTime();
  return day < issuedMonthsBefore(now, from).getTime() &&
         day >= issuedMonthsBefore(now, to).getTime();
}

// Need Renewal Or Final Inspection: issued more than 24 and up to 28 months ago.
function issuedNeedsRenewal(p, now){
  var q = CONFIG.ISSUED.QUEUES;
  return issuedIssuedBetweenMonths(p, now, q.RENEWAL_FROM_MONTHS, q.RENEWAL_TO_MONTHS);
}

// Expired Close Permit: issued more than 28 and up to 36 months ago.
function issuedExpiredToClose(p, now){
  var q = CONFIG.ISSUED.QUEUES;
  return issuedIssuedBetweenMonths(p, now, q.EXPIRED_FROM_MONTHS, q.EXPIRED_TO_MONTHS);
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

// The status cards split the three years by how recently the permit was
// issued (calendar days, today = 0; 6.38: 30 / 90 / 365 / older). An
// unreadable date is "Other", never guessed.
function issuedCategory(t){
  if (!t.date) return [CAT_OTHER, null];
  var days = calendarDaysBetween(t.date, STATE.today);
  if (days <= CONFIG.ISSUED.RECENT_DAYS) return [CAT_NEEDS_REV, null];
  if (days <= CONFIG.ISSUED.MONTH_DAYS) return [CAT_ON_APPL, null];
  if (days <= CONFIG.ISSUED.YEAR_DAYS) return [CAT_REV_DONE, null];
  return [CAT_READY, null];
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
    (t.insp && t.insp.known ? '<dt>Inspections</dt><dd>' + esc(t.insp.done + " completed" +
      (t.insp.pending ? ", " + t.insp.pending + " scheduled" + (t.insp.nextDate ? " (next " + fmtDate(t.insp.nextDate) + ")" : "") : "")) + '</dd>' : '') +
    '</dl><p class="dr-muted">Issued within the source\'s ' + CONFIG.ISSUED.WINDOW_DAYS + '-day window and not closed (trial). Source: ' +
      esc(reportFreshness("issued", (STATE.reports || {}).issued, new Date()).short) + '. Confirm in Accela before acting.</p>';
}
