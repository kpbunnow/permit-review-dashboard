// ============================================================================
// ONLINE INTAKE — BLD records left at an open Intake task (database-only
// source, 6.50 trial)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "intake" (report_scripts.INTAKE_SQL): one row
// per record whose number starts BLD (building, plumbing, electrical, HVAC)
// and whose Intake workflow task is active and not complete, read live from
// Accela. The clerical staff who accept online submittals work it; it is a
// queue in the Online Permits tab (REVIEW_TYPES "intake", queueOf "issue"),
// since the same staff handle intake and issuance (maintainer, December 11,
// 2026).
//
// The maintainer's rules, from that day's counts:
//   - Everything left at Intake is listed, whatever the record status. About
//     a third were Online Submittal; the rest (In Process, Issued, Withdrawn,
//     ...) are records that moved on without Intake being closed, which staff
//     will clean up in Accela. The row says the record status for that.
//   - Additional information: the Intake status is Add'l Info Req'd or
//     Application Incomplete, or the record status is Additional Info
//     Required (CONFIG.INTAKE). Everything else is a New submission.
//   - 6.51 (staff request): three queues in the Online Permits tab
//     (intakeQueue): Intake (record status Online Submittal), Needs
//     Information (the rule above) and Left at Intake (every other status).
//   - Nobody is assigned on Intake, so the queue names nobody (a record
//     track, F6: these are not reviews, and no review queue counts them).
// Ages are business days, like the review views: from the date filed while
// nothing has been set, else from the date the status was set.

function parseIntakeXml(text, sourceLabel){
  try { return parseIntakeXmlContent(text, sourceLabel || "The online intake queue"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseIntakeXmlContent(text, where){
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!intakeRootMatches(root)) {
    throw new Error(where + " is not the dashboard's online intake queue.");
  }
  var details = doc.getElementsByTagNameNS(CONFIG.INTAKE.NAMESPACE, "Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = attributeRow(details[i]);
    if (!row.RecordID || !row.FiledDate || !row.RecordType) {
      throw new Error(where + " has an unexpected layout: a row has no RecordID, FiledDate or record type.");
    }
    // The query selects BLD records; anything else is not this queue's.
    if (clean(row.RecordID).toUpperCase().indexOf("BLD") !== 0) {
      rows.scopeSkipped = (rows.scopeSkipped || 0) + 1;
      continue;
    }
    rows.push(row);
  }
  rows.via = root.getAttribute("DashboardSource") || "";
  return rows;
}

function intakeRootMatches(root){
  return !!root && root.localName === "Report" &&
    (root.namespaceURI === CONFIG.INTAKE.NAMESPACE || root.getAttribute("Name") === CONFIG.INTAKE.NAMESPACE);
}

function intakeListed(list, value){
  var v = collapse(value);
  return !!v && list.some(function(s){ return collapse(s) === v; });
}

// Is the record waiting on more information from the applicant?
function intakeNeedsInfo(taskStatus, recordStatus){
  return intakeListed(CONFIG.INTAKE.ADDITIONAL_INFO_TASK_STATUSES, taskStatus) ||
    intakeListed(CONFIG.INTAKE.ADDITIONAL_INFO_RECORD_STATUSES, recordStatus);
}

// One record's single item on the intake track. The status is the Intake
// task's; with none set and the record marked Additional Info Required, the
// record status stands in (dated by the record status date), so the row says
// why it is in that group and its age counts from when it was set.
function intakeItemFromRow(row){
  var taskStatus = clean(row.IntakeStatus), recordStatus = clean(row.RecordStatus);
  var balance = issuanceNumber(row.Balance);
  var byRecord = !taskStatus && intakeListed(CONFIG.INTAKE.ADDITIONAL_INFO_RECORD_STATUSES, recordStatus);
  var item = {
    id: "itk", key: "itk", task: "Intake", parent: "", label: "Intake",
    status: byRecord ? recordStatus : taskStatus,
    date: parseDate(clean(byRecord ? row.RecordStatusDate : row.IntakeStatusDate)),
    filed: parseDate(clean(row.FiledDate)), rawFiled: clean(row.FiledDate),
    recordStatus: recordStatus, recordStatusDate: parseDate(clean(row.RecordStatusDate)),
    needsInfo: intakeNeedsInfo(taskStatus, recordStatus),
    type: issuedTypeText(row), balance: balance, intakeComment: clean(row.IntakeComment),
    active: true, activityKnown: true, complete: false, completionKnown: true,
    reviewer: "", dept: ""
  };
  item.comments = intakeItemComments(item);
  return item;
}

// The row's comment: the record status when it is not a fresh online
// submittal (an Issued or Withdrawn record still at Intake is the clean-up
// staff asked to see), a balance, then the Intake task's own comment.
function intakeItemComments(t){
  var parts = [];
  if (t.recordStatus && collapse(t.recordStatus) !== collapse(CONFIG.INTAKE.ONLINE_STATUS) &&
      collapse(t.recordStatus) !== collapse(t.status)) parts.push("Record status " + t.recordStatus);
  if (t.balance !== null && t.balance > 0) parts.push("Balance due " + issuanceMoney(t.balance));
  if (t.intakeComment) parts.push(t.intakeComment);
  return parts.join("; ");
}

// The two groups (cards): New submissions (staff to act) and Additional
// information (waiting on the applicant).
function intakeCategory(t){
  return [t.needsInfo ? CAT_ON_APPL : CAT_NEEDS_REV, null];
}

function intakeContactName(business, name, type){
  var parts = [clean(business), clean(name)].filter(function(v){ return !!v; });
  if (parts.length === 2 && parts[0].toLowerCase() === parts[1].toLowerCase()) parts.pop();
  var text = parts.join(" · ");
  type = clean(type);
  return type ? (text ? text + " (" + type + ")" : type) : text;
}

// Adds the records to the record map. One row per record (the source's key);
// a repeated row keeps the first. Contacts arrive on the row: the Applicant
// and the primary professional under the first heading, the application
// contact fields under the second.
// Which Online Permits queue a record at Intake belongs to (6.51): waiting
// on the applicant is "needinfo"; otherwise record status Online Submittal
// is "intake" and anything else "other"; "" when it is not at Intake.
function intakeQueue(p){
  var t = p && p.has_itk ? p.itk_item : null;
  if (!t) return "";
  if (t.needsInfo) return "needinfo";
  return clean(t.recordStatus).toLowerCase() === CONFIG.INTAKE.ONLINE_STATUS.toLowerCase() ? "intake" : "other";
}

function mergeIntakeRows(permits, rows){
  var skipped = rows.scopeSkipped || 0;
  rows.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid) { skipped++; return; }
    var p = permits.get(rid);
    if (!p) { p = makePermit(rid); permits.set(rid, p); }
    if (p.itk_item) return;
    p.itk_item = intakeItemFromRow(row);
    p.has_itk = true;
    if (!p.intake_date && p.itk_item.filed) { p.intake_date = p.itk_item.filed; p.intake_raw = p.itk_item.rawFiled; }
    takeFirst(p, "address", clean(row.Address));
    takeFirst(p, "description", clean(row.Description));
    offerRecordIdentity(p, [row.AccelaID1, row.AccelaID2, row.AccelaID3], "intake");
    var ap = intakeContactName(row.ApplicantBusiness, row.ApplicantName, "Applicant");
    if (clean(row.ApplicantName) || clean(row.ApplicantBusiness) || clean(row.ApplicantPhone) || clean(row.ApplicantEmail))
      addContact(p.contacts, ap, fmtPhone(clean(row.ApplicantPhone)), clean(row.ApplicantEmail));
    if (clean(row.ProfName) || clean(row.ProfBusiness) || clean(row.ProfPhone) || clean(row.ProfEmail))
      addContact(p.contacts, intakeContactName(row.ProfBusiness, row.ProfName, row.ProfType), fmtPhone(clean(row.ProfPhone)), clean(row.ProfEmail));
    if (clean(row.AppContactName) || clean(row.AppContactPhone) || clean(row.AppContactEmail))
      addContact(p.designers, clean(row.AppContactName), fmtPhone(clean(row.AppContactPhone)), clean(row.AppContactEmail));
    // Headings for a record only this queue lists; one a review view also
    // lists keeps that view's Contractor / Designer headings.
    if (!p.has_plan && !p.has_zon && !p.has_hist && !p.has_iss && !p.has_lu && !p.has_isd) p.contact_labels = CONFIG.INTAKE.LABELS;
  });
  return { rows: rows.length, skipped: skipped };
}

// Full details: what the source reported about the record's intake.
function intakeDetailHtml(p){
  var t = p.itk_item, none = '<span class="dr-muted">Not reported</span>';
  return '<dl class="dr-kv">' +
    '<dt>Filed</dt><dd>' + (t.filed ? esc(fmtDate(t.filed)) : none) + '</dd>' +
    '<dt>Intake status</dt><dd>' + (t.status ? esc(t.status) : '<span class="dr-muted">None set (new submission)</span>') +
      (t.date ? ' <span class="dr-muted">since ' + esc(fmtDate(t.date)) + '</span>' : '') + '</dd>' +
    '<dt>Record status</dt><dd>' + (t.recordStatus ? esc(t.recordStatus) : none) +
      (t.recordStatusDate ? ' <span class="dr-muted">since ' + esc(fmtDate(t.recordStatusDate)) + '</span>' : '') + '</dd>' +
    '<dt>Type</dt><dd>' + (t.type ? esc(t.type) : none) + '</dd>' +
    '<dt>Balance</dt><dd>' + (t.balance === null ? none :
      esc((t.balance < 0 ? "Credit " : "") + issuanceMoney(t.balance))) + '</dd>' +
    (t.intakeComment ? '<dt>Intake comment</dt><dd>' + esc(t.intakeComment) + '</dd>' : '') +
    '</dl><p class="dr-muted">Listed because its Intake task is open in Accela (trial). Source: ' +
      esc(reportFreshness("intake", (STATE.reports || {}).intake, new Date()).short) + '. Confirm in Accela before acting.</p>';
}
