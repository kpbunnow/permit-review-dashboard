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
//   - Needs Information: the Intake status is Add'l Info Req'd or
//     Application Incomplete, or the record status is Additional Info
//     Required (CONFIG.INTAKE).
//   - 6.51 (staff request): three queues in the Online Permits tab
//     (intakeQueue): Intake (record status Online Submittal), Needs
//     Information (the rule above) and Left at Intake (every other status).
//   - The Staff column names the Intake task's current assignee in Accela
//     (6.98, maintainer: a record assigned in Accela showed nobody; 6.50 had
//     assumed nobody is assigned on Intake). Still a record track (F6):
//     these are not reviews, and no review queue or My work counts them.
//   - 7.68 (D-101, maintainer, December 28, 2026): a trade permit whose only
//     open task is Intake and which waits for its building permit is in
//     Intake, whatever its record status, with a card of its own. Staff make
//     it In Process together with the building permit, so it never moved on
//     (intakeBuilding, intakeItemQueue).
// Ages are business days, like the review views: from the date filed while
// nothing has been set, else from the date the status was set. In Needs
// Information they count from the newest request (intakeRequest, 7.50).

function parseIntakeXml(text, sourceLabel){
  return parseSourceRows(text, sourceLabel || "The online intake queue", {
    namespace: CONFIG.INTAKE.NAMESPACE, what: "online intake queue",
    check: function(row){
      return !row.RecordID || !row.FiledDate || !row.RecordType ? "a row has no RecordID, FiledDate or record type." : "";
    },
    // The query selects BLD records; anything else is not this queue's.
    inScope: function(row){ return clean(row.RecordID).toUpperCase().indexOf("BLD") === 0; }
  });
}

function intakeRootMatches(root){ return reportRootMatches(root, CONFIG.INTAKE.NAMESPACE); }

function intakeListed(list, value){
  var v = collapse(value);
  return !!v && list.some(function(s){ return collapse(s) === v; });
}

// Is the record waiting on more information from the applicant?
function intakeNeedsInfo(taskStatus, recordStatus){
  return intakeListed(CONFIG.INTAKE.ADDITIONAL_INFO_TASK_STATUSES, taskStatus) ||
    intakeListed(CONFIG.INTAKE.ADDITIONAL_INFO_RECORD_STATUSES, recordStatus);
}

// The newest request for information (7.50; maintainer, December 21, 2026):
// the record keeps saying Additional Info Required, and staff give it a new
// date when what was received was not sufficient, so the age starts again
// there. Before, a status on the Intake task hid that date. A status that is
// not a request never gives the date. One day, or no date on either: the
// Intake task's. Returns {status, date, from}, or null when nothing was asked.
function intakeRequest(taskStatus, taskDate, recordStatus, recordDate){
  var task = intakeListed(CONFIG.INTAKE.ADDITIONAL_INFO_TASK_STATUSES, taskStatus) ?
    {status: taskStatus, date: taskDate, from: "Intake status"} : null;
  var record = intakeListed(CONFIG.INTAKE.ADDITIONAL_INFO_RECORD_STATUSES, recordStatus) ?
    {status: recordStatus, date: recordDate, from: "record status"} : null;
  if (!task || !record) return task || record;
  return record.date && (!task.date || record.date > task.date) ? record : task;
}

// One record's single item on the intake track. The status and date are the
// Intake task's, or those of the newest request for information when there is
// one, so the row shows the status its age counts from.
function intakeItemFromRow(row){
  var taskStatus = clean(row.IntakeStatus), recordStatus = clean(row.RecordStatus);
  var balance = issuanceNumber(row.Balance);
  var taskDate = parseDate(clean(row.IntakeStatusDate)), recordDate = parseDate(clean(row.RecordStatusDate));
  var request = intakeRequest(taskStatus, taskDate, recordStatus, recordDate);
  var item = {
    id: "itk", key: "itk", task: "Intake", parent: "", label: "Intake",
    status: request ? request.status : taskStatus, date: request ? request.date : taskDate,
    taskStatus: taskStatus, taskDate: taskDate, requestFrom: request ? request.from : "",
    filed: parseDate(clean(row.FiledDate)), rawFiled: clean(row.FiledDate),
    recordStatus: recordStatus, recordStatusDate: recordDate,
    needsInfo: intakeNeedsInfo(taskStatus, recordStatus),
    type: issuedTypeText(row), balance: balance, intakeComment: clean(row.IntakeComment),
    active: true, activityKnown: true, complete: false, completionKnown: true,
    reviewer: clean(row.AssignedTo), assignedDate: parseDate(clean(row.AssignedDate)), dept: "",
    otherOpenCount: issuanceNumber(row.OtherOpenCount)
  };
  // The building permits a trade permit is linked to. An answer that cannot be
  // read, or does not add up, says nothing: the record stays where it was.
  var linked = issuanceBuildings(row.BuildingPermits, true);
  item.buildings = linked && linked.length === issuanceNumber(row.BuildingCount) ? linked : [];
  item.building = intakeBuilding(item.buildings);
  item.comments = intakeItemComments(item);
  return item;
}

// Where the linked building permits stand: "waits" while one is still to be
// issued, "issued" when one is and none is unclear, "check" when nothing
// linked was or will be issued as far as Accela says, "" without a link.
function intakeBuilding(buildings){
  function some(state){ return buildings.some(function(b){ return b.state === state; }); }
  return !buildings.length ? "" : some("W") ? "waits" : some("I") && !some("U") ? "issued" : "check";
}
// Those permits as a sentence for the row; one closed out says nothing beside
// another that is issued or awaited.
function intakeBuildingText(t){
  function named(states){
    return t.buildings.filter(function(b){ return states.indexOf(b.state) >= 0; }).map(function(b){
      return b.id + (b.status ? " (" + b.status + ")" : ""); }).join(", ");
  }
  return t.building === "waits" ? "Building permit not issued: " + named("W") :
    t.building === "issued" ? "Building permit issued: " + named("I") :
    t.building === "check" ? "Check building permit " + named("UC") + " in Accela" : "";
}

// The row's comment: whichever of the two statuses the row does not already
// show, a balance, then the Intake task's own comment. Left at Intake shows
// the record status (taskStatusText), so its comment gives the Intake status;
// it used to repeat the record status (maintainer, December 21, 2026).
function intakeItemComments(t){
  var parts = [], left = intakeItemQueue(t) === "other";
  if (t.taskStatus && (left || collapse(t.taskStatus) !== collapse(t.status))) parts.push("Intake status " + t.taskStatus);
  // What it waits for says why a record In Process is still at Intake.
  if (t.building) parts.push(intakeBuildingText(t));
  // Not a clean-up then: nothing else is open that it could have moved on to.
  if (left && intakeListed([CONFIG.INTAKE.TRADE_STATUS], t.recordStatus) && t.otherOpenCount === 0) parts.push("Intake is its only open task");
  if (!left && (t.needsInfo || !intakeStays(t)) && t.recordStatus && collapse(t.recordStatus) !== collapse(CONFIG.INTAKE.ONLINE_STATUS) &&
      collapse(t.recordStatus) !== collapse(t.status)) parts.push("Record status " + t.recordStatus);
  if (t.balance !== null && t.balance > 0 && !underOneCent(t.balance)) parts.push("Balance due " + issuanceMoney(t.balance));
  if (t.intakeComment) parts.push(t.intakeComment);
  return parts.join("; ");
}

// The two groups (cards, intakeCardNames): New submissions (staff to act) and
// Needs Information (waiting on the applicant).
function intakeCategory(t){
  if (t.needsInfo) return [CAT_ON_APPL, null];
  // 6.53: a record whose status moved on is marked, so its (often years
  // old) age is not flagged as a late acceptance (REVIEW_TRACKS.itk).
  if (intakeItemQueue(t) === "other") return [CAT_NEEDS_REV, INTAKE_LEFT_SUB];
  // 7.68: nor is one that waits for its building permit.
  if (t.building === "waits") return [CAT_IN_LINE, SUB_ISS_BUILDING];
  if (intakeStays(t)) return [CAT_READY, INTAKE_BUILT_SUB];
  return [CAT_NEEDS_REV, null];
}

function intakeContactName(business, name, type){
  var parts = [clean(business), clean(name)].filter(function(v){ return !!v; });
  if (parts.length === 2 && parts[0].toLowerCase() === parts[1].toLowerCase()) parts.pop();
  var text = parts.join(" · ");
  type = clean(type);
  return type ? (text ? text + " (" + type + ")" : type) : text;
}

function onlineApplicantNamed(row){ return !!(clean(row.ApplicantName) || clean(row.ApplicantBusiness) || clean(row.ApplicantPhone) || clean(row.ApplicantEmail)); }
function onlineProfessionalNamed(row){ return !!(clean(row.ProfName) || clean(row.ProfBusiness) || clean(row.ProfPhone) || clean(row.ProfEmail)); }
function onlineAppContactNamed(row){ return !!(clean(row.AppContactName) || clean(row.AppContactPhone) || clean(row.AppContactEmail)); }
function onlineRowNamesSomebody(row){ return onlineApplicantNamed(row) || onlineProfessionalNamed(row) || onlineAppContactNamed(row); }
// The applicant as a contact entry: name, phone, email.
function onlineApplicantEntry(row){
  return [intakeContactName(row.ApplicantBusiness, row.ApplicantName, "Applicant"), fmtPhone(clean(row.ApplicantPhone)), clean(row.ApplicantEmail)];
}
function addOnlineContacts(p, row){
  var ap = onlineApplicantEntry(row);
  if (onlineApplicantNamed(row)) addContact(p.contacts, ap[0], ap[1], ap[2]);
  if (onlineProfessionalNamed(row))
    addContact(p.contacts, intakeContactName(row.ProfBusiness, row.ProfName, row.ProfType), fmtPhone(clean(row.ProfPhone)), clean(row.ProfEmail));
}

// Which Online Permits queue a record at Intake belongs to (6.51): waiting
// on the applicant is "needinfo"; otherwise record status Online Submittal
// is "intake" and anything else "other"; "" when it is not at Intake. 7.68:
// "intake" too is a trade permit that waits, or waited, for its building
// permit there (intakeStays).
function intakeQueue(p){
  return p && p.has_itk && p.itk_item ? intakeItemQueue(p.itk_item) : "";
}
function intakeItemQueue(t){
  if (t.needsInfo) return "needinfo";
  return intakeOnline(t) || intakeStays(t) ? "intake" : "other";
}
function intakeOnline(t){ return clean(t.recordStatus).toLowerCase() === CONFIG.INTAKE.ONLINE_STATUS.toLowerCase(); }
// Not an online submittal, yet it never left Intake: a trade permit made with
// its building permit, with no other task open. Once that one is issued it
// is work for Intake, so it does not drop back into the clean-up list then.
function intakeStays(t){
  return !intakeOnline(t) && intakeListed([CONFIG.INTAKE.TRADE_STATUS], t.recordStatus) && t.otherOpenCount === 0 &&
    (t.building === "waits" || t.building === "issued");
}

// Adds the records to the record map. One row per record (the source's key);
// a repeated row keeps the first.
var _intakeRows = null;                      // permit -> its row, of the merge now running
function mergeIntakeRows(permits, rows){
  var named = _intakeRows = new Map();
  var result = mergeRecordItemRows(permits, rows, "itk", "intake", intakeItemFromRow, function(p, row){
    if (!p.intake_date && p.itk_item.filed) { p.intake_date = p.itk_item.filed; p.intake_raw = p.itk_item.rawFiled; p.intake_from = "intake"; }
    if (onlineRowNamesSomebody(row)) named.set(p, row);
    // Headings for a record only this queue lists; one a review view also
    // lists keeps that view's Contractor / Designer headings.
    if (!p.has_plan && !p.has_zon && !p.has_hist && !p.has_iss && !p.has_lu && !p.has_isd) p.contact_labels = CONFIG.INTAKE.LABELS;
  });
  if (!_mergingSource) finishIntake();       // merged alone: no other report follows
  return result;
}

// Contacts arrive on the row: the Applicant and the primary professional under
// the first heading, the application contact fields under the second. Added
// once every report is merged, as issuance's (finishIssuance): not when the
// reports disagree on the record, whichever says so, and not once newer
// contacts of its Issued or Certificate list cover it (D-71, TRIAL-100).
function finishIntake(){
  (_intakeRows || new Map()).forEach(function(row, p){
    if (identityConflict(p) || onlineContactsReplaced("intake", row.RecordID)) return;
    ownContactLists(p);
    addOnlineContacts(p, row);
    if (onlineAppContactNamed(row))
      addContact(p.designers, clean(row.AppContactName), fmtPhone(clean(row.AppContactPhone)), clean(row.AppContactEmail));
  });
  _intakeRows = null;
}
// The contact merges keep a permit's lists for the next redraw (59b): never add to theirs.
function ownContactLists(p){
  p.contacts = Object.assign({}, p.contacts); p.designers = Object.assign({}, p.designers);
  ownContactEntries(p);
}

// ---- The queues' daily counts (6.53) -------------------------------------
// Staff asked to see Left at Intake shrink as they clean it up. Each load of
// the intake list notes that day's three counts on this computer (like the
// saved filters: nothing is shared or sent), the last CONFIG.INTAKE.TREND_DAYS
// days; the Metrics panel of the intake queues shows them.
var INTAKE_TREND_KEY = "permit-dash-intake-trend";

function readIntakeTrend(){
  try {
    var v = JSON.parse(localStorage.getItem(INTAKE_TREND_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}
// Three numbers until 7.67; since 7.68 a fourth, the trade permits that count
// in Intake for their building permit and counted as left there before.
function intakeTrendCounts(value){
  return Array.isArray(value) && (value.length === 3 || value.length === 4) && value.every(function(n){
    return typeof n === "number" && isFinite(n) && n >= 0 && Math.floor(n) === n && n <= 9007199254740991;
  }) ? value.slice() : null;
}
function validIntakeTrend(history){
  var out = {};
  Object.keys(history || {}).forEach(function(day){
    var counts = intakeTrendCounts(history[day]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && counts) out[day] = counts;
  });
  return out;
}
// Model rebuilds and downloaded/failed snapshots are not new observations.
// Date counts by the successful live fetch, not by a later render's clock.
function intakeTrendObservation(permits, meta, now){
  if (!meta || !meta.ok || meta.loading || meta.source !== "server" || meta.freshness !== "live" ||
      !(meta.at instanceof Date) || isNaN(meta.at.getTime()) || meta.at > now ||
      freshnessState(meta, now) !== "current") return null;
  var counts = {intake: 0, needinfo: 0, other: 0, trades: 0};
  permits.forEach(function(p){
    var q = intakeQueue(p);
    if (q) counts[q]++;
    if (q === "intake" && intakeStays(p.itk_item)) counts.trades++;
  });
  return {at: meta.at, counts: counts};
}
function observeIntakeTrend(data, now){
  var observation = intakeTrendObservation(data.permits, (data.reports || {}).intake, now);
  return observation ? noteIntakeTrend(observation.counts, observation.at) : false;
}
// Pure: the history with today's counts set, and only the latest `keep` days.
function intakeTrendWith(history, day, counts, keep){
  var out = validIntakeTrend(history);
  var sample = intakeTrendCounts([counts.intake || 0, counts.needinfo || 0, counts.other || 0, counts.trades || 0]);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day) && sample) out[day] = sample;
  var days = Object.keys(out).sort();
  days.slice(0, Math.max(0, days.length - keep)).forEach(function(k){ delete out[k]; });
  return out;
}
function noteIntakeTrend(counts, now){
  if (typeof localStorage === "undefined") return false;
  try {
    var next = intakeTrendWith(readIntakeTrend(), dateKey(now), counts, CONFIG.INTAKE.TREND_DAYS);
    var text = JSON.stringify(next);
    if (localStorage.getItem(INTAKE_TREND_KEY) === text) return false;
    localStorage.setItem(INTAKE_TREND_KEY, text);
    return true;
  } catch (e) { /* storage blocked or full: the trend is a convenience */ }
  return false;
}

// Pure: the Metrics section. Newest day first, at most `rows` days, with the
// change since the first day noted.
function intakeTrendHtml(history, rows){
  history = validIntakeTrend(history);
  var days = Object.keys(history).sort();
  var head = '<section class="m-intake-trend"><h3>Daily Counts On This Computer</h3><p>All open Intake records before Building Code, Zoning and Sign/Letter exclusions. Queue totals may be lower.</p>';
  if (!days.length) return head + '<p class="m-empty">No counts yet: they are noted each time the intake list loads.</p></section>';
  // Changes only between days counted the same way: 7.68 moved the trade
  // permits into Intake, which is no clean-up staff did.
  var last = history[days[days.length - 1]], old = days.filter(function(k){ return history[k].length < last.length; });
  var same = days.filter(function(k){ return history[k].length === last.length; }), first = history[same[0]];
  function change(i){
    var d = last[i] - first[i];
    return same.length < 2 ? "" : " (" + (d > 0 ? "+" : d < 0 ? "\u2212" : "\u00b1") + Math.abs(d) + " since " + fmtTrendDay(same[0]) + ")";
  }
  var shown = days.slice(-rows).reverse();
  return head +
    '<p class="m-trend-sum">Intake Task Still Open: <strong>' + last[2] + '</strong>' + esc(change(2)) +
      ' \u00b7 Intake: <strong>' + last[0] + '</strong>' + esc(change(0)) +
      ' \u00b7 Needs Information: <strong>' + last[1] + '</strong>' + esc(change(1)) + '</p>' +
    '<table class="m-table m-trend"><thead><tr><th scope="col">Day</th><th scope="col">Intake</th>' +
      '<th scope="col">Needs Information</th><th scope="col">Intake Task Still Open</th></tr></thead><tbody>' +
    shown.map(function(k){
      var c = history[k];
      return '<tr><th scope="row">' + esc(fmtTrendDay(k)) + '</th><td>' + (+c[0] || 0) + '</td><td>' + (+c[1] || 0) + '</td><td>' + (+c[2] || 0) + '</td></tr>';
    }).join("") + '</tbody></table>' +
    (old.length ? '<p>Until ' + esc(fmtTrendDay(old[old.length - 1])) + ', trade permits waiting for their building permit counted in Intake Task Still Open. They count in Intake now.</p>' : '') +
    '</section>';
}
function fmtTrendDay(k){ var p = k.split("-"); return p[1] + "/" + p[2] + "/" + p[0]; }
// The view field metricsExtra (REVIEW_TYPES intake queues).
function intakeTrendPanel(){ return intakeTrendHtml(readIntakeTrend(), 14); }

// Full details: what the source reported about the record's intake.
function intakeDetailHtml(p){
  var t = p.itk_item, none = '<span class="dr-muted">Not reported</span>';
  // Which request the age counts from, and its date.
  var waiting = !t.requestFrom ? '' : '<dt>Waiting Since</dt><dd>' + (t.date ?
    esc(fmtDate(t.date)) + ' <span class="dr-muted">from the ' + esc(t.requestFrom) + '</span>' :
    '<span class="dr-muted">Not reported; the age counts from filing</span>') + '</dd>';
  return '<dl class="dr-kv">' +
    '<dt>Filed</dt><dd>' + (t.filed ? esc(fmtDate(t.filed)) : none) + '</dd>' + waiting +
    '<dt>Intake Status</dt><dd>' + (t.taskStatus ? esc(t.taskStatus) :
      '<span class="dr-muted">' + (intakeItemQueue(t) === "intake" && intakeOnline(t) ? "None set (new submission)" : "None set") + '</span>') +
      (t.taskDate ? ' <span class="dr-muted">since ' + esc(fmtDate(t.taskDate)) + '</span>' : '') + '</dd>' +
    '<dt>Record Status</dt><dd>' + (t.recordStatus ? esc(t.recordStatus) : none) +
      (t.recordStatusDate ? ' <span class="dr-muted">since ' + esc(fmtDate(t.recordStatusDate)) + '</span>' : '') + '</dd>' +
    (t.building ? '<dt>Building Permit</dt><dd>' + issuanceTextHtml(p, t.buildings.map(function(b){
      return b.id + ": " + {W: "not issued", I: "issued", C: "closed out without being issued", U: "no issuance reported"}[b.state] +
        (b.status ? " (" + b.status + ")" : "");
    }).join("; ")) + '</dd>' : '') +
    '<dt>Type</dt><dd>' + (t.type ? esc(t.type) : none) + '</dd>' +
    '<dt>Balance</dt><dd>' + (t.balance === null ? none :
      esc((t.balance < 0 ? "Credit " : "") + issuanceMoney(t.balance))) + '</dd>' +
    (t.intakeComment ? '<dt>Intake Comment</dt><dd>' + linkedTextHtml(t.intakeComment, p.record_id) + '</dd>' : '') +
    '</dl><p class="dr-muted">Listed because its Intake task is open in Accela. Source: ' +
      esc(reportFreshness("intake", (STATE.reports || {}).intake, new Date()).short) + '. Confirm in Accela before acting.</p>';
}
