// ============================================================================
// ISSUED PERMITS — the issued-permit summary (database-only source, 6.10;
// roadmap S1, trial)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "issued" (report_scripts.ISSUED_SQL): one
// row per Permitting/Building or Permitting/Zoning permit issued in the last
// 7,306 days (7.85; 3,654 in 7.81, 2,193 in 7.80, 1,097 in 6.43, 90 at first) and not yet closed, read live
// from Accela. The maintainer tested and accepted this trial mapping
// (docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md); DBA authority confirmation is
// pending. The issued date is the date the Permit Issuance task was
// completed as "Issued" or "Re-Issue Permit" (7.87; US Central; 6.11, since BPERMIT_DETAIL.
// FIRST_ISSUED_DATE stopped in 2010); a closed date means finaled, expired
// or withdrawn. These are records, not reviews: the view lists them
// through a record track (F6) and never invents a review task for them.

function parseIssuedXml(text, sourceLabel){
  return parseSourceRows(text, sourceLabel || "The issued-permit summary", {
    namespace: CONFIG.ISSUED.NAMESPACE, what: "issued-permit summary",
    check: function(row){
      return !row.RecordID || !row.IssuedDate || !row.RecordGroup || !row.RecordType ?
        "a row has no RecordID, IssuedDate or record type." : "";
    },
    // The record population is the source's own type metadata, never a
    // guess from the public number. Anything outside it is not listed.
    inScope: function(row){
      return collapse(row.RecordGroup) === "permitting" && ["building", "zoning"].indexOf(collapse(row.RecordType)) >= 0;
    }
  });
}

function issuedRootMatches(root){ return reportRootMatches(root, CONFIG.ISSUED.NAMESPACE); }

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
    id: "isd", key: "isd", task: "Issued Permit", parent: "", label: "Issued Permit",
    status: clean(row.Status), date: parseDate(raw), rawDate: raw,
    statusDate: parseDate(clean(row.StatusDate)), type: issuedTypeText(row), balance: balance,
    active: true, activityKnown: true, complete: false, completionKnown: true,
    reviewer: clean(row.AssignedStaff), dept: "",
    insp: insp,
    // A balance left on an issued permit is worth seeing on the card.
    balanceNote: balance !== null && balance > 0 && !underOneCent(balance) ? "Balance due " + issuanceMoney(balance) : ""
  };
  item.comments = issuedItemComments(item, STATE.today);
  return item;
}

// The row's comment: the balance, then where its inspections stand (6.38).
function issuedItemComments(t, now){
  return [t.balanceNote, issuedInspectionText(t.insp, now)].filter(Boolean).join("; ");
}

// What an item keeps that depends on the day (TRIAL-34-P): its comment, and
// the next inspection an email may name (never a past or a guessed one).
// renderAll asks on every draw; it is worked out again only for another day.
function issuedItemForDay(item, now){
  var day = dayStart(now).getTime();
  if (item.insp.day === day) return;
  var s = issuedSchedule(item.insp, now);
  item.insp.day = day;
  item.insp.nextDate = s.exact ? s.date : null;
  item.comments = issuedItemComments(item, now);
}

// The inspection summary of each permit (6.38; since 6.39 its own source,
// ISSUED_INSPECTIONS_SQL): the count of completed inspections (a result recorded, as Full details lists
// them), the latest one, and any still scheduled. known is false when the
// summary has not arrived or does not report the permit: the queues then
// list nothing rather than guess "no inspections".
function issuedInspectionSummary(row){
  var count = function(v){ v = clean(v); return /^\d+$/.test(v) ? Number(v) : null; };
  var done = count(row.InspectionsDone), pending = count(row.InspectionsPending);
  var date = function(v){ return parseDate(clean(v)); };
  return {
    known: done !== null,
    done: done === null ? 0 : done,
    pending: pending === null ? 0 : pending,
    // Dates of the inspections still marked Scheduled: the earliest, the
    // next from the database's today on, and the last; undated counts those
    // without one (null: an older server, which sends only the earliest).
    firstDate: date(row.NextInspectionDate),
    upcomingDate: date(row.UpcomingInspectionDate),
    latestDate: date(row.LatestScheduledDate),
    undated: count(row.InspectionsUndated),
    nextDate: null,   // for a day: issuedItemForDay
    lastId: clean(row.LastInspectionId),
    lastDate: parseDate(clean(row.LastInspectionDate)),
    lastType: clean(row.LastInspectionType),
    lastResult: clean(row.LastInspectionResult)
  };
}

// Which inspection marked Scheduled is still to come on `now` (D-21, the
// maintainer, December 21, 2026): one for that day or later, or one with no
// date. A past one has no result and does not count. `now` is the page's own
// day, the computer's date (US Central on a city PC), as every queue counts; an
// answer can be older than that, so its "from today on" date is only a
// candidate, and its last date decides whether anything is left. Pure.
//   booked: one counts    date: the next, null if none or only undated ones
//   exact:  false when `date` is only the last one, so another may come first
//   past:   the earliest one that has passed without a result, or null
//   unsure: an older server named only that past one, and there are others
function issuedSchedule(insp, now){
  var out = {booked: false, date: null, exact: true, past: null, unsure: false};
  if (!insp || !insp.known || !insp.pending) return out;
  if (!insp.firstDate) { out.booked = true; return out; }
  var today = dayStart(now).getTime();
  var due = function(d){ return !!d && dayStart(d).getTime() >= today; };
  if (due(insp.firstDate)) out.date = insp.firstDate;
  else {
    out.past = insp.firstDate;
    if (due(insp.upcomingDate)) out.date = insp.upcomingDate;
    else if (due(insp.latestDate)) {
      out.date = insp.latestDate;
      // Known when every dated one is among the dates reported.
      var dates = new Set([insp.firstDate, insp.upcomingDate, insp.latestDate].filter(Boolean).map(Number));
      out.exact = insp.pending - insp.undated === dates.size;
    }
  }
  out.booked = !!out.date || insp.undated > 0;
  out.unsure = !out.booked && insp.undated === null && insp.pending > 1;
  return out;
}

// The scheduled inspections in words, one part each: the next, then a past
// one that has no result.
function issuedScheduleParts(s){
  var parts = [];
  if (s.date) parts.push("Next scheduled " + (s.exact ? "" : "by ") + fmtDate(s.date));
  else if (s.booked) parts.push("Scheduled, no date reported");
  if (s.past) parts.push("Scheduled " + fmtDate(s.past) + ", no result");
  if (s.unsure) parts.push("Others not reported");
  return parts;
}

function issuedInspectionText(insp, now){
  if (!insp || !insp.known) return "";
  var parts = [];
  if (!insp.done) parts.push("No completed inspections");
  // One whose date and result are both missing is said too: the row says so, and
  // a search for "date not reported" reads this text.
  else parts.push("Last inspection " + (insp.lastDate ? fmtDate(insp.lastDate) : "date not reported") +
    (insp.lastResult ? " (" + insp.lastResult + (insp.lastType ? ", " + insp.lastType : "") + ")" : ""));
  return parts.concat(issuedScheduleParts(issuedSchedule(insp, now)).map(function(text){
    return text === "Scheduled, no date reported" ? "Inspection scheduled" : text;
  })).join("; ");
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
// definition); its row says when. One whose completed inspections have no
// date is listed here, whatever its age, unless the failed queue lists it
// (D-22, the maintainer, December 21, 2026): it was in neither before.
function issuedNeedsNextInspection(p, now){
  var t = issuedQueueItem(p);
  if (!t || !t.insp.known || !t.insp.done) return false;
  if (!t.insp.lastDate) return !issuedFailedNeedsFollowUp(p, now);
  return calendarDaysBetween(t.insp.lastDate, now) > CONFIG.ISSUED.QUEUES.NEXT_INSPECTION_AFTER_DAYS;
}

// The result as CONFIG names it when it counts as a failed inspection, else "".
// By the exact text, never a word in it: a cancelled inspection, whatever
// Accela files it under, has the status Cancelled and is no result at all.
function issuedFailedResult(text){
  return CONFIG.ISSUED.QUEUES.FAILED_RESULTS.filter(function(r){ return collapse(r) === collapse(text); })[0] || "";
}

// Failed Inspection Needs Follow-up: the last inspection failed, it was
// completed more than 30 days ago, and none is still to come. An old
// inspection still marked Scheduled does not count (issuedSchedule, D-21).
// A failure with no date is listed too (D-22): when it failed is not known.
function issuedFailedNeedsFollowUp(p, now){
  var t = issuedQueueItem(p), q = CONFIG.ISSUED.QUEUES;
  return !!t && t.insp.known && t.insp.done > 0 && !issuedSchedule(t.insp, now).booked &&
    !!issuedFailedResult(t.insp.lastResult) &&
    (!t.insp.lastDate || calendarDaysBetween(t.insp.lastDate, now) > q.FAILED_FOLLOW_UP_AFTER_DAYS);
}

// About To Expire: issued between 21 and 24 months ago (both ends included).
function issuedAboutToExpire(p, now){
  var t = issuedQueueItem(p), q = CONFIG.ISSUED.QUEUES;
  if (!t) return false;
  var day = dayStart(t.date).getTime();
  return day <= issuedMonthsBefore(now, q.EXPIRE_FROM_MONTHS).getTime() &&
         day >= issuedMonthsBefore(now, q.EXPIRE_TO_MONTHS).getTime();
}

// The queues' own cards (6.43, staff request: status cards like the review
// views'). Every queue but Failed Inspection Needs Follow-up groups by where
// the permit's inspections stand; that one by how long ago it failed (all of
// its permits have nothing to come). Before the inspection summary arrives
// every permit is "Inspections not loaded", never guessed. A permit whose only
// inspections marked Scheduled are past counts as one with nothing scheduled
// (D-67, the maintainer, December 23, 2026), by the follow-up queue's own
// answer (issuedSchedule). When an older server does not say whether another
// is still to come, it stays on the scheduled card: Accela marks several as
// Scheduled, and "nothing scheduled" would claim what is not known.
var ISSUED_INSPECTION_CARDS = {unknown: CAT_OTHER, scheduled: CAT_REV_DONE, completed: CAT_ON_APPL, none: CAT_NEEDS_REV};
function issuedInspectionCategory(t, p, now){
  var item = issuedQueueItem(p), insp = item && item.insp, state = inspectionSummaryState(insp);
  if (state === "scheduled") {
    var s = issuedSchedule(insp, now);
    if (!s.booked && !s.unsure) state = insp.done ? "completed" : "none";
  }
  return [ISSUED_INSPECTION_CARDS[state], null];
}
// A failure with no date has its own card there, the last one (D-22).
function issuedFailedCategory(t, p, now){
  var item = issuedQueueItem(p), insp = item && item.insp;
  if (!insp || !insp.known || !insp.lastDate) return [CAT_OTHER, null];
  return [calendarDaysBetween(insp.lastDate, now) > CONFIG.ISSUED.QUEUES.FAILED_LONG_AGO_DAYS ? CAT_ON_APPL : CAT_NEEDS_REV, null];
}

// --- How a row explains its permit (IWF-B, 7.35) ---------------------------
// docs/ISSUED_STAFF_WORKFLOW_PLAN.md B. The row, Full details and the queue
// reasons read one presentation model (issuedInspectionFacts), so the list
// and the window never disagree. It only reads facts the queues already
// decide by: the row's comment (search text, Copy list, drafts) and every
// selector are unchanged. A permit whose status says "Inspections" is in
// the inspection stage; whether its latest inspection passed is the result,
// shown in words beside its date and type. A summary that has not reported
// the permit is "not reported", never "nothing scheduled".

// What a reported result means: failed by the queue's own rule
// (issuedFailedResult); otherwise the shared result mapping
// (inspectionOutcome). Anything else is shown in words with no colour.
function issuedResultOutcome(text){
  var v = collapse(text);
  if (!v) return "";
  if (issuedFailedResult(text)) return "failed";
  return inspectionOutcome(text);
}

// The presentation model of a permit's inspections on `now`. Pure.
//   state: inspectionSummaryState ("unknown", "none", "completed", "scheduled")
//   last:  the latest completed inspection, or null (none completed, or unknown)
//   next:  when any is marked Scheduled, issuedSchedule's answer and their
//          count; null when none is (only meaningful once known)
function issuedInspectionFacts(item, now){
  var insp = item && item.insp, state = inspectionSummaryState(insp);
  var out = {state: state, known: state !== "unknown", done: 0, last: null, next: null};
  if (!out.known) return out;
  out.done = insp.done;
  if (insp.done) out.last = {result: insp.lastResult, outcome: issuedResultOutcome(insp.lastResult), type: insp.lastType,
    date: insp.lastDate, days: insp.lastDate ? calendarDaysBetween(insp.lastDate, now) : null};
  if (insp.pending) out.next = Object.assign(issuedSchedule(insp, now), {count: insp.pending});
  return out;
}

// "today", "1 day ago", "34 days ago".
function issuedAgo(days){
  if (days === null || days === undefined || isNaN(days)) return "";
  if (days <= 0) return "today";
  return days === 1 ? "1 day ago" : days + " days ago";
}
// Whole calendar months from `from` to `now` (a month counts once its day is
// reached; Jan 31 to Feb 28 is 0), as the age queues count them.
function issuedMonthsAgo(from, now){
  var a = dayStart(from), b = dayStart(now);
  var m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  return issuedMonthsBefore(b, m).getTime() < a.getTime() ? m - 1 : m;
}

// What is scheduled, in words, or "" while the summary is unknown.
function issuedNextText(f){
  if (!f.known) return "";
  if (!f.next) return "Nothing scheduled";
  return issuedScheduleParts(f.next).join(" \u00b7 ");
}

// The latest inspection, in words: "Failed · Rough Electrical · 11/10/2026".
function issuedLastParts(f){
  if (!f.last) return null;
  return {result: f.last.result || "Result not reported", outcome: f.last.outcome,
    type: f.last.type, date: f.last.date ? fmtDate(f.last.date) : "Date not reported"};
}

// The queue reasons, each the first clause of the row's line in that queue
// (REVIEW_TYPES rowReason, which asks the queue's own rule first). The facts after it say the rest. Pure. Age
// queues are review prompts: their reason states the age only, never an
// expiry or a closure (age alone decides neither).
function issuedReasonNeedsInspection(p, now){
  var t = issuedQueueItem(p);
  return t ? "Issued " + issuedAgo(calendarDaysBetween(t.date, now)) + " \u00b7 No completed inspection" : "";
}
function issuedReasonNextInspection(p, now){
  var t = issuedQueueItem(p), f = issuedInspectionFacts(t, now);
  if (!f.last) return "";
  return f.last.date ? "Last completed " + issuedAgo(f.last.days) : "Last inspection date not reported";
}
function issuedReasonFailed(p, now){
  var t = issuedQueueItem(p), f = issuedInspectionFacts(t, now);
  if (!f.last) return "";
  // With no date, "since" would claim an order that is not known.
  return issuedFailedResult(f.last.result) + (f.last.date ? " " + issuedAgo(f.last.days) : ", date not reported") + " \u00b7 " +
    (!f.next ? (f.last.date ? "No inspection scheduled since" : "Nothing scheduled") :
    f.next.unsure ? "Check Accela for a later inspection" : "No upcoming inspection");
}
function issuedReasonAge(p, now){
  var t = issuedQueueItem(p);
  if (!t) return "";
  var m = issuedMonthsAgo(t.date, now);
  return "Issued " + m + (m === 1 ? " month" : " months") + " ago";
}

// The row's inspection line (track isd): one reason per queue that lists the
// permit (shown only in that queue; syncRowReasons), then the latest
// result and what is next. Replaces the plain comment line on screen only.
function issuedRowLineHtml(p, item, now){
  var f = issuedInspectionFacts(item, now), why = "";
  REVIEW_TYPES.forEach(function(v){
    if (!v.rowReason || v.track !== "isd") return;
    var text = v.rowReason(p, now);  // "" unless the queue lists the permit
    if (text) why += '<span class="row-why isd-why" data-why="' + esc(v.id) + '">' + esc(text) + '</span>';
  });
  var parts = [];
  if (!f.known) {
    parts.push('<span class="isd-unk" title="The inspection summary has not reported this permit: still loading, failed, or not listed. The notice above the list says which.">Inspections not reported</span>');
  } else {
    var last = issuedLastParts(f);
    if (last) parts.push('<span class="isd-last"><span class="isd-k">Last inspection</span> ' + issuedResultPill(last) +
      (last.type ? ' <span class="isd-type">' + esc(last.type) + '</span>' : '') + ' <span class="isd-date">' + esc(last.date) + '</span></span>');
    else parts.push('<span class="isd-last isd-none">No completed inspections</span>');
    // Only one still to come stands out; a past one without a result does not.
    (f.next ? issuedScheduleParts(f.next) : [issuedNextText(f)]).forEach(function(text, i){
      parts.push('<span class="isd-next' + (!i && f.next && f.next.booked ? ' is-booked' : '') + '">' + esc(text) + '</span>');
    });
  }
  if (item.balanceNote) parts.push('<span class="isd-bal">' + esc(item.balanceNote) + '</span>');
  return '<div class="isd-line">' + why + '<span class="isd-facts">' + parts.join('<span class="isd-sep" aria-hidden="true"> \u00b7 </span>') + '</span></div>';
}
// A result in words, toned by its outcome (failed amber, passed green, any
// other result neutral). The words are always shown, so colour is never the
// only signal.
function issuedResultPill(last){
  var tone = last.outcome === "failed" ? " st-bad" : last.outcome === "passed" ? " st-ok" : " st-stage";
  return '<span class="st-pill isd-result' + tone + '">' + esc(last.result) + '</span>';
}


// Issued more than `from` and up to `to` calendar months ago (6.43; to null:
// no upper end). The day exactly `from` months back belongs to the queue before.
function issuedIssuedBetweenMonths(p, now, from, to){
  var t = issuedQueueItem(p);
  if (!t) return false;
  var day = dayStart(t.date).getTime();
  return day < issuedMonthsBefore(now, from).getTime() &&
         (to === null || day >= issuedMonthsBefore(now, to).getTime());
}

// Need Renewal Or Final Inspection: issued more than 24 and up to 28 months ago.
function issuedNeedsRenewal(p, now){
  var q = CONFIG.ISSUED.QUEUES;
  return issuedIssuedBetweenMonths(p, now, q.RENEWAL_FROM_MONTHS, q.RENEWAL_TO_MONTHS);
}

// Expired Close Permit: issued more than 28 months ago, until the list's own
// window lets the permit go (decided December 24, 2026; it ended at 36 months).
function issuedExpiredToClose(p, now){
  return issuedIssuedBetweenMonths(p, now, CONFIG.ISSUED.QUEUES.EXPIRED_FROM_MONTHS, null);
}

// Adds the issued permits to the record map. One row per permit (the
// source's key); a repeated row keeps the first.
function mergeIssuedRows(permits, rows){
  return mergeRecordItemRows(permits, rows, "isd", "issued", issuedItemFromRow, function(p){
    if (p.isd_item.date) recordFact(p, {kind: "issued", value: true, at: p.isd_item.date, source: "issued"});
  });
}

// The status cards split the twenty years by how recently the permit was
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

// Full details' inspection lines, from the same model as the row
// (issuedInspectionFacts). An unknown summary says why: still loading,
// failed, or loaded without this permit. Its own freshness is shown, since
// it can differ from the issued list's.
function issuedDetailInspectionsHtml(t, now){
  var f = issuedInspectionFacts(t, now), rep = (STATE.reports || {}).issuedInspections;
  var muted = function(text){ return '<span class="dr-muted">' + esc(text) + '</span>'; };
  if (!f.known) {
    return '<dt>Inspections</dt><dd>' + muted(issuedUnknownText()) + '</dd>';
  }
  var last = issuedLastParts(f);
  return '<dt>Latest Inspection</dt><dd>' + (last ? issuedResultPill(last) + (last.type ? " " + esc(last.type) : "") + " " +
      esc(last.date) + (f.last.days !== null ? " " + muted("(" + issuedAgo(f.last.days) + ")") : "") : muted("No completed inspections")) + '</dd>' +
    '<dt>Next</dt><dd>' + esc(issuedNextText(f)) + (f.next && f.next.count > 1 ? " " + muted("(" + f.next.count + (f.next.past ? " still marked Scheduled)" : " scheduled)")) : "") + '</dd>' +
    '<dt>Completed</dt><dd>' + esc(String(f.done)) + '</dd>' +
    '<dt>Inspection Summary</dt><dd>' + muted(reportFreshness("issuedInspections", rep, new Date()).short) + '</dd>';
}

// The same model as two answers for Full details' first line (FD1): the
// latest completed inspection and what is scheduled. An unknown summary says
// why it is unknown, never "none".
function issuedDecision(t, now){
  var f = issuedInspectionFacts(t, now), last = issuedLastParts(f);
  if (!f.known) return {latest: '<span class="dr-muted">' + esc(issuedUnknownText()) + '</span>', next: '<span class="dr-muted">Not reported</span>'};
  return {
    latest: last ? issuedResultPill(last) + (last.type ? ' <strong>' + esc(last.type) + '</strong>' : '') +
      '<span class="rd-sub">' + esc(last.date + (f.last.days !== null ? " (" + issuedAgo(f.last.days) + ")" : "") + " \u00b7 " + f.done + " completed") + '</span>'
      : '<strong>No completed inspections</strong>',
    next: '<strong>' + esc(issuedNextText(f)) + '</strong>' + (f.next && f.next.count > 1 ?
      '<span class="rd-sub">' + f.next.count + (f.next.past ? " still marked Scheduled" : " scheduled") + '</span>' : '')
  };
}
function issuedUnknownText(){
  var rep = (STATE.reports || {}).issuedInspections;
  return rep && rep.error && !rep.loading ? "The inspection summary did not load, so nothing is known about this permit's inspections." :
    !rep || !rep.ok ? "The inspection summary has not loaded yet." :
    "The inspection summary does not list this permit. Check its inspections in Accela.";
}

// Full details: what the source reported about the issuance.
function issuedDetailHtml(p){
  var t = p.isd_item;
  return '<dl class="dr-kv">' +
    '<dt>Issued</dt><dd>' + (t.date ? esc(fmtDate(t.date)) : '<span class="dr-muted">Not reported</span>') + '</dd>' +
    '<dt>Current Status</dt><dd>' + (t.status ? esc(t.status) : '<span class="dr-muted">Not reported</span>') +
      (t.statusDate ? ' <span class="dr-muted">since ' + esc(fmtDate(t.statusDate)) + '</span>' : '') + '</dd>' +
    '<dt>Type</dt><dd>' + (t.type ? esc(t.type) : '<span class="dr-muted">Not reported</span>') + '</dd>' +
    '<dt>Balance</dt><dd>' + (t.balance === null ? '<span class="dr-muted">Not reported</span>' :
      esc((t.balance < 0 ? "Credit " : "") + issuanceMoney(t.balance))) + '</dd>' +
    issuedDetailInspectionsHtml(t, STATE.today) +
    '</dl><p class="dr-muted">Issued within the source\'s ' + CONFIG.ISSUED.WINDOW_DAYS + '-day window and not closed. Source: ' +
      esc(reportFreshness("issued", (STATE.reports || {}).issued, new Date()).short) + '. Confirm in Accela before acting.</p>';
}
