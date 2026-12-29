// ============================================================================
// CERTIFICATE OF OCCUPANCY — the permits that need a certificate, and which
// are ready to issue (database-only source, 7.26; roadmap CO1)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "certificates" (report_scripts.CO_SQL): one
// row per issued BLDNRC / BLDNCC permit whose Certificate of Occupancy task
// is open, including possible reopenings, or whose invoiced fee needs review.
// Each row carries its fee, task, Fire Inspection and Final facts and its
// related records; the rules are applied here (certificateVerdict), so they
// are tested in one place. The maintainer's rules (December 19, 2026;
// docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md):
//   - A permit needs a certificate when its COO1 or ZNCOO fee is invoiced and paid; a
//     voided line never counts. Clean-up requires an active, unfinished
//     task and no invoiced fee of either code.
//   - Ready to issue: the building permit's own most recent Final and that of
//     every linked electrical, HVAC and plumbing permit is Approved, CO
//     Approved Open or CO Approved Closed, and on BLDNCC the Fire Inspection
//     task is Approved (one is enough, D-83). Otherwise Waiting, with what is still open named.
//   - Flags for a check by hand, never ignored: a trade with no linked permit
//     (staff check when they issue), a linked trade permit voided, withdrawn
//     or expired (it cannot finish, so the permit stays Waiting), and a BLDNCC
//     permit with no Fire Inspection task, or with another that is not
//     approved beside the approved one (which counts).
//   - Every listed permit is shown, however old (889 issued more than three
//     years ago, to clean up by hand).
// Ages are calendar days since the certificate task became active (7.41,
// CoTaskStart). An earlier step can supply an estimated start. With neither
// date available the clock uses issue and Full details says so. A task that
// was completed before has no estimate and no days when its start is not
// reported (D-30): the earlier step belongs to its first run.
// Contacts come beside the list (certificate_contacts, 7.41), from the same
// query body as the Issued permits contacts.

function parseCertificatesXml(text, sourceLabel){
  var seen = new Set();
  return parseSourceRows(text, sourceLabel || "The Certificate of Occupancy list", {
    namespace: CONFIG.CO.NAMESPACE, what: "Certificate of Occupancy list",
    check: function(row){
      // CO2 (7.29): a row without an issue date is held on its own
      // ("Verify the issue date"); it no longer refuses every other permit.
      var id = recordNumberKey(row.RecordID);
      if (!id || !row.FeeState) return "a row has no RecordID or FeeState.";
      if (seen.has(id)) return "duplicate record number. Check the source before issuing.";
      seen.add(id);
      return "";
    },
    // The query lists BLDNRC and BLDNCC permits only; anything else is not this tab's.
    inScope: function(row){ return certificatePrefix(row.RecordID) !== ""; }
  });
}

function certificatesRootMatches(root){ return reportRootMatches(root, CONFIG.CO.NAMESPACE); }

function certificatePrefix(recordId){
  var id = clean(recordId).toUpperCase();
  for (var i = 0; i < CONFIG.CO.PREFIXES.length; i++) {
    if (id.indexOf(CONFIG.CO.PREFIXES[i]) === 0) return CONFIG.CO.PREFIXES[i];
  }
  return "";
}

function certificateListed(list, value){
  var v = collapse(value);
  return !!v && list.some(function(s){ return collapse(s) === v; });
}

// Which trade a related record is (CONFIG.CO.TRADES), from its record
// category; null for anything else (an Early Start permit and the like).
function certificateTrade(category){
  if (!collapse(category)) return null;
  for (var i = 0; i < CONFIG.CO.TRADES.length; i++) {
    if (certificateListed(CONFIG.CO.TRADES[i].categories, category)) return CONFIG.CO.TRADES[i];
  }
  return null;
}

// The Links column: entries joined by "|", each number ~ category ~ status ~
// latest Final result ~ its date (yyyy-mm-dd) ~ (7.41) the inspector who
// resulted it ~ (7.59) its three-part Accela key, which its link needs. A malformed entry is dropped and counted, so Full details can
// say the list is incomplete; a five-field entry (before 7.41) has no
// inspector, and one of five or six has no link.
function parseCertificateLinks(text){
  var out = {links: [], unreadable: 0};
  var seen = new Set();
  clean(text).split("|").forEach(function(entry){
    if (!clean(entry)) return;
    // The same link entered twice in Accela is one related record (CO2).
    var same = entry.split("~").map(collapse).join("~");
    if (seen.has(same)) return;
    seen.add(same);
    var f = entry.split("~");
    if ((f.length !== 5 && f.length !== 6 && f.length !== 9) || !clean(f[0]) || !clean(f[1])) { out.unreadable++; return; }
    var trade = certificateTrade(f[1]);
    out.links.push({
      id: clean(f[0]), category: clean(f[1]), trade: trade ? trade.key : null,
      status: clean(f[2]), closedOut: certificateListed(CONFIG.CO.CLOSED_OUT, f[2]),
      final: clean(f[3]), finalDate: parseDate(clean(f[4])), inspector: clean(f[5]),
      key: [clean(f[6]), clean(f[7]), clean(f[8])]
    });
  });
  return out;
}

function certificateFinalApproved(result){ return certificateListed(CONFIG.CO.FINAL_APPROVED, result); }

function certificateFinalText(result){
  return clean(result) ? "latest Final " + clean(result) : "no Final result yet";
}

// Pure: where the permit stands. group is "ready", "waiting" or "cleanup";
// open lists what keeps it from being ready; flags what staff check by hand.
function certificateVerdict(t, current, conflict){
  var open = [], flags = [];
  if (current === false) open.push("Refresh Certificate of Occupancy before acting");
  if (conflict) open.push("Verify conflicting Accela IDs");
  if (!t.issued) open.push("Verify the issue date");
  // A completed task plus an active row alone cannot establish the order.
  if (t.coTask.uncertain) open.push("Verify certificate task order in Accela");
  if (t.coTask.reopened) flags.push("Certificate task was reopened");
  if (t.fee.state !== "INVOICED") {
    if (!t.coTask.active && !t.coTask.uncertain) open.push("Verify an active certificate task in Accela");
    if (["NONE", "NEW", "OTHER"].indexOf(t.fee.state) < 0 || t.fee.paid) open.push("Verify the certificate fee");
    if (open.length) return {group: "waiting", open: open, flags: flags, reason: ""};
    return {group: "cleanup", open: [], flags: flags, reason: CONFIG.CO.CLEANUP_REASONS[t.fee.state] || CONFIG.CO.CLEANUP_REASONS.NONE};
  }
  if (!t.fee.paid) open.push("Certificate fee not paid");
  if (!certificateFinalApproved(t.final.result)) open.push("Building: " + certificateFinalText(t.final.result));
  if (t.commercial) {
    // "C" is an Approved Fire Inspection task beside one that is not. The
    // approved one counts (D-83); the other is a flag, never a hold.
    if (t.fire.known && t.fire.other) flags.push("Another Fire Inspection task is not approved");
    if (!t.fire.known) open.push("Verify Fire Inspection task and approval");
    else if (!t.fire.task) flags.push("No Fire Inspection task");
    else if (!t.fire.approved) open.push("Fire Inspection not approved" + (t.fire.taskStatus ? " (" + t.fire.taskStatus + ")" : ""));
  }
  CONFIG.CO.TRADES.forEach(function(trade){
    var links = t.links.filter(function(l){ return l.trade === trade.key; });
    if (!links.length && !t.linksUnreadable) { flags.push("No " + trade.noun + " permit linked"); return; }
    links.forEach(function(l){
      if (!l.status) open.push(trade.label + " " + l.id + ": verify permit status");
      else if (l.closedOut) {
        flags.push(trade.label + " permit " + l.id + " is " + l.status);
        open.push(trade.label + " " + l.id + ": " + l.status + ", cannot be finished");
      } else if (!certificateFinalApproved(l.final)) {
        open.push(trade.label + " " + l.id + ": " + certificateFinalText(l.final));
      }
    });
  });
  if (t.linksUnreadable) {
    flags.push("Some related records could not be read");
    open.push("Verify incomplete related records");
  }
  // 7.81 (D-117): nothing is left to issue once staff set the task to No CoO
  // Required, Issued, Closed or Void. Only when nothing else is open.
  if (!open.length && certificateListed(CONFIG.CO.SETTLED_STATUSES, t.coTask.status))
    return {group: "cleanup", open: open, flags: flags, reason: t.coTask.status, settled: true};
  return {group: open.length ? "waiting" : "ready", open: open, flags: flags, reason: ""};
}

// One permit's single item on the certificate track. Its date is when the
// certificate task became active (7.41; the Days column counts from it), or
// the issue date when that is not reported (Full details says so; not a
// flag, since a computer whose database lacks the column would flag every
// permit).
function certificateItemFromRow(row){
  var raw = clean(row.IssuedDate), links = parseCertificateLinks(row.Links);
  var issued = parseDate(raw);
  var feeState = clean(row.FeeState).toUpperCase();
  var reopened = clean(row.CoTaskReopened), taskActive = clean(row.CoTaskActive) === "Y";
  // Y and U both mean that a completed certificate task is on the permit. One
  // completed and reopened on the same row reads N; the answer cannot tell.
  var before = reopened === "Y" || reopened === "U", previous = clean(row.CoTaskStartFrom) === "P";
  var start = taskActive && !(before && previous) ? parseDate(clean(row.CoTaskStart)) : null;
  var fire = clean(row.FireTask), approved = clean(row.FireApproved);
  var fireApproved = approved === "Y" || approved === "C";
  // Older answers can omit the display status. When supplied, it must
  // agree with the task and approval flags before staff can rely on them.
  var fireStatus = clean(row.FireStatus);
  var consistent = !fireStatus || (fire === "Y" && (collapse(fireStatus) === "approved") === fireApproved);
  var from = start || (before ? null : issued);
  var item = {
    id: "cof", key: "cof", task: "Certificate of Occupancy", parent: "", label: "Certificate Of Occupancy",
    // startsAt: the task start, or what stands in for it. date: the day the row counts from (setCertificateVerdict).
    startsAt: from, startsRaw: start ? clean(row.CoTaskStart) : before ? "" : raw, issued: issued,
    recordStatus: clean(row.Status), type: issuedTypeText(row),
    commercial: certificatePrefix(row.RecordID) === CONFIG.CO.COMMERCIAL_PREFIX,
    fee: {state: feeState, paid: clean(row.FeePaid) === "Y"},
    // 7.78: when the status was set and the comment entered with it (who set it
    // is actionBy, below, which gets one display name per person).
    coTask: {rawStatusDate: clean(row.CoTaskStatusDate), status: certificateTaskStatus(row.CoTaskStatus), active: taskActive, start: start,
      statusDate: parseDate(clean(row.CoTaskStatusDate)), comment: clean(row.CoTaskComment),
      // 7.43: T = Accela's track start, P = when the step before finished.
      startFrom: start ? (previous ? "previous" : "track") : "", completedBefore: before,
      reopened: reopened === "Y" && taskActive,
      uncertain: reopened === "Y" ? !taskActive : !!reopened && reopened !== "N"},
    fire: {task: fire === "Y", approved: fireApproved, other: approved === "C",
      known: consistent && ((fire === "Y" && (fireApproved || approved === "N")) || (fire === "N" && approved === "N")),
      taskStatus: fireStatus, date: parseDate(clean(row.FireDate)), inspector: clean(row.FireInspector)},
    final: {result: clean(row.FinalResult), date: parseDate(clean(row.FinalDate)), inspector: clean(row.FinalInspector)},
    links: links.links, linksUnreadable: links.unreadable,
    active: true, activityKnown: true, complete: false, completionKnown: true,
    reviewer: "", dept: "", // Someone acted only where they left a status or a comment.
    actionBy: clean(row.CoTaskStatus) || clean(row.CoTaskComment) ? reviewerName(row.CoTaskBy) : ""
  };
  return setCertificateVerdict(item);
}

function certificateDataCurrent(reports, now){
  var meta = (reports || {}).certificates;
  return !!(meta && meta.freshness === "live" && meta.at <= now && sourceCoverage("certificates", meta, now, reports).current);
}

// D-30: such a permit has no date and no days, so its row and the first line
// of Full details say why.
function certificateStartNote(item){ return item.coTask.completedBefore && !item.date ? "Task start date not reported" : ""; }
// Re-evaluate after merging all sources and whenever the retained copy changes age or health.
function setCertificateVerdict(item, current, conflict){
  item.verdict = certificateVerdict(item, current, conflict);
  // 7.79: one status per row, as in the review views. A ready permit says where
  // staff left its task ("In Process"), the words of its choice in the Show row.
  item.status = item.verdict.group === "ready" && item.coTask.status || certificateStatusText(item.verdict);
  // 7.81 (D-115): a row that shows its task's own status counts its days from
  // the day that status was set, the date a review view counts from too.
  // Any other row counts from the task start: a wait is as old as the task.
  item.sinceStatus = !!((item.verdict.group === "ready" || item.verdict.settled) && item.coTask.status && item.coTask.statusDate);
  item.date = item.sinceStatus ? item.coTask.statusDate : item.startsAt;
  item.rawDate = item.sinceStatus ? item.coTask.rawStatusDate : item.startsRaw;
  item.chip = item.verdict.group === "ready" ? certificateSub(item.coTask) : "";
  // First, because a long comment is folded after its start (trackCommentsHtml).
  // One line: what is open, the comment staff entered, then what to check.
  item.comments = [certificateStartNote(item)].concat(item.verdict.open, certificateIdleText(item), item.coTask.comment, certificateFlagsLeft(item.verdict).join(", "))
    .filter(Boolean).join("; ");
  return item;
}

// A ready permit whose task is not active (and has no status) has nothing to
// complete in Accela yet: the row and Copy List say so.
function certificateIdleText(item){ return item.chip === CERTIFICATE_SUB_IDLE ? "Task Not Active" : ""; }

// A display caution, separate from the checks that decide the card.
function certificateManualChecks(item){
  return [certificateIdleText(item)].concat(item.verdict.flags).filter(Boolean);
}

function certificateStatusText(v){
  if (v.group === "cleanup") return v.reason;
  if (v.group === "ready") return "Ready To Issue";
  return "Waiting: " + v.open.length + " open";
}

// What to check by hand, in its own words on the row (7.78, the maintainer: "check
// by hand" is "already implied"). A closed-out trade permit is also open; it is said once.
function certificateFlagsLeft(v){
  return v.flags.filter(function(f){
    var m = /^(.+) permit (\S+) is (.+)$/.exec(f);
    return !m || v.open.indexOf(m[1] + " " + m[2] + ": " + m[3] + ", cannot be finished") < 0;
  });
}

// ---- The certificate task's own status (7.78, D-111) -----------------------
// Staff set a status and a comment on the open certificate task in Accela
// ("In Process": a condition is still to be met). The dashboard showed neither.
// The status is the row's status on a ready permit (7.79, D-112; a tag of its own
// in 7.78), the comment is in the line under it, and under Ready To Issue the Show
// row has a choice for each status in use. It does not decide the card.
var CERTIFICATE_SUB = "co:", CERTIFICATE_SUB_NONE = "co-none", CERTIFICATE_SUB_IDLE = "co-idle";
function certificateTaskStatus(raw){
  var known = CONFIG.CO.TASK_STATUSES.filter(function(s){ return collapse(s) === collapse(raw); })[0];
  return known || clean(raw).replace(/\s+/g, " ");
}
// Every ready permit has exactly one, so the choices add up to the card.
function certificateSub(task){
  return task.status ? (CERTIFICATE_SUB + collapse(task.status)).slice(0, 80) : task.active ? CERTIFICATE_SUB_NONE : CERTIFICATE_SUB_IDLE;
}
// Also a saved choice, which comes from browser storage: a short text or nothing.
function isCertificateSub(value){
  return value === CERTIFICATE_SUB_NONE || value === CERTIFICATE_SUB_IDLE ||
    (typeof value === "string" && value.indexOf(CERTIFICATE_SUB) === 0 && value.length > 3 && value.length <= 80);
}
// The choices, in their order: no status, each status a loaded permit has
// (Accela's own list first), then the task that is not active. `quiet` ones show
// only while a permit has them.
function certificateSubs(permits){
  var out = [{value: CERTIFICATE_SUB_NONE, label: "No Status Yet", why: "The Certificate Of Occupancy task is active and has no status in Accela."}];
  var seen = {}, used = [];
  function place(s){ var i = CONFIG.CO.TASK_STATUSES.indexOf(s.label); return i < 0 ? CONFIG.CO.TASK_STATUSES.length : i; }
  (permits || []).forEach(function(p){
    var label = p.cof_item ? p.cof_item.coTask.status : "", value = label && certificateSub(p.cof_item.coTask);
    if (!label || seen[value]) return;
    seen[value] = true;
    used.push({value: value, label: label, quiet: true, why: "The status of the Certificate Of Occupancy task in Accela."});
  });
  used.sort(function(a, b){ return place(a) - place(b) || (a.label < b.label ? -1 : 1); });
  return out.concat(used, [{value: CERTIFICATE_SUB_IDLE, label: "Task Not Active", quiet: true,
    why: "The certificate fee is paid and the Finals are approved, but the Certificate Of Occupancy task is not active in Accela."}]);
}
// The hover text of the row's status: the task's own status, with its date and
// person, or that a ready permit's task is not active.
function certificateStatusTitle(item){
  return item.coTask.status ? "Certificate Of Occupancy task in Accela: " + item.coTask.status + certificateSetText(item) :
    item.chip === CERTIFICATE_SUB_IDLE ? "The Certificate Of Occupancy task is not active in Accela" : "";
}
function certificateSetText(item){
  return (item.coTask.statusDate ? ", set " + fmtDate(item.coTask.statusDate) : "") + (item.actionBy ? " by " + item.actionBy : "");
}
// Full details: the comment as the review views show theirs.
function certificateNoteHtml(p){
  var t = p.cof_item;
  if (!t.coTask.status && !t.coTask.comment) return "";
  return '<section aria-label="Latest Comment"><h3 class="dr-sec">Latest Comment <span class="dr-sec-of">' +
    esc("Certificate Of Occupancy" + (t.coTask.status ? ", " + t.coTask.status : "") + certificateSetText(t)) + '</span></h3>' +
    (t.coTask.comment ? '<p class="dr-comment">' + linkedTextHtml(t.coTask.comment, p.record_id) + '</p>' : '<p class="rd-note">No comment reported.</p>') + '</section>';
}

// The three groups (cards): Waiting, Ready to issue and the clean-up group.
var CERTIFICATE_GROUPS = {waiting: CAT_NEEDS_REV, ready: CAT_READY, cleanup: CAT_OTHER};
function certificateCategory(t){ return [CERTIFICATE_GROUPS[t.verdict.group] || CAT_OTHER, null]; }

function certificateCardNames(){
  var n = {};
  n[CAT_NEEDS_REV] = "Waiting";
  n[CAT_READY] = "Ready To Issue";
  n[CAT_OTHER] = "Clean-Up";
  return n;
}
function certificateCardBlurbs(){
  var b = {};
  b[CAT_NEEDS_REV] = "Check the row for missing approvals, payment, incomplete records or a required refresh.";
  b[CAT_READY] = "A certificate fee (COO1 or ZNCOO) is invoiced and paid; the building permit and every linked trade permit have an approved latest Final, and any reported commercial Fire Inspection task is approved. Check any flags, then confirm in Accela before issuing.";
  b[CAT_OTHER] = "Something to finish in Accela. The certificate task is at Issued, No CoO Required, Closed or Void and was never completed, or it is open and the permit has no invoiced certificate fee (COO1 or ZNCOO). The row says which.";
  return b;
}

// Adds the permits to the record map. One row per permit (the source's key);
// a repeated row keeps the first.
function mergeCertificateRows(permits, rows){
  return mergeRecordItemRows(permits, rows, "cof", "certificates", certificateItemFromRow);
}

// The sign-off table (7.43): Building, Electric, Plumbing, HVAC, Fire.
function certificateSignoffHtml(p, t, finalText, inspectorText){
  var muted = function(s){ return '<span class="dr-muted">' + esc(s) + '</span>'; };
  function row(label, record, status, result, inspector, cls){
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + esc(label) + '</th><td data-label="Record">' + record +
      '</td><td data-label="Record Status">' + status + '</td><td data-label="Latest Result">' + result +
      '</td><td data-label="Inspector">' + inspector + '</td></tr>';
  }
  var rows = [row("Building", permitNumberHtml(p.record_id || "", p), t.recordStatus ? esc(t.recordStatus) : muted("Not reported"),
    finalText(t.final.result, t.final.date), inspectorText(t.final.result, t.final.inspector))];
  ["electrical", "plumbing", "hvac"].forEach(function(key){
    var trade = CONFIG.CO.TRADES.filter(function(x){ return x.key === key; })[0];
    if (!trade) return;
    var mine = t.links.filter(function(l){ return l.trade === key; });
    if (!mine.length) {
      var missing = t.linksUnreadable ? "Link unknown. Check Accela." : "No " + trade.noun + " permit linked";
      rows.push(row(trade.label, muted(missing), "", "", ""));
      return;
    }
    mine.forEach(function(l){
      rows.push(row(trade.label, relatedPermitLinkHtml(l), esc(l.status || "Not reported"), finalText(l.final, l.finalDate),
        inspectorText(l.final, l.inspector), l.closedOut ? "cof-closed" : ""));
    });
  });
  if (t.commercial || t.fire.task || t.fire.taskStatus) {
    var fire = t.fire, status = fire.taskStatus ||
      (!fire.known ? "Unknown" : !fire.task ? "No Fire Inspection task" : fire.approved ? "Approved" : "Not approved");
    rows.push(row("Fire", muted("Workflow Task"), "",
      esc(status) + (fire.date ? ' <span class="dr-muted">' + esc(fmtDate(fire.date)) + '</span>' : ''),
      fire.taskStatus ? (fire.inspector ? esc(fire.inspector) : muted("Not reported")) : ""));
  }
  return '<div class="rd-wrap"><table class="rd-table cof-links cof-signoff"><caption class="visually-hidden">Sign-Offs For This Certificate</caption><thead><tr><th scope="col">Inspection</th>' +
    '<th scope="col">Record</th><th scope="col">Record Status</th><th scope="col">Latest Result</th>' +
    '<th scope="col">Inspector</th></tr></thead><tbody>' + rows.join("") + '</tbody></table></div>';
}

// Full details, in parts (FD1): what is open and what to check by hand lead
// the window, the sign-off table follows, and the facts and other related
// records are opened on request. A view that does not lead with the
// certificate shows all of them in one section (certificateDetailHtml).
function certificateFacts(p){
  var t = p.cof_item, none = '<span class="dr-muted">Not reported</span>';
  var fee = {INVOICED: "Invoiced", NEW: "Assessed, not invoiced", OTHER: "Voided or credited", NONE: "None"}[t.fee.state];
  var startText = !t.coTask.start ? '<span class="dr-muted">Not reported; ' + (t.coTask.completedBefore ?
      'the task was completed before' + (t.date ? '' : ', so no days are counted') : t.sinceStatus ? 'issued ' + esc(fmtDate(t.issued)) :
      'days are counted from issue') + '</span>' :
    esc(fmtDate(t.coTask.start)) + (t.coTask.startFrom === "previous" ?
      ' <span class="dr-muted">(estimated from the latest completed earlier workflow step)</span>' : '');
  return [
    ["Issued", t.issued ? esc(fmtDate(t.issued)) : none],
    ["Task Active Since", startText],
    ["Record Status", t.recordStatus ? esc(t.recordStatus) : none],
    ["Type", t.type ? esc(t.type) : none],
    ["Certificate Fee", esc(fee || "Unknown") + (t.fee.state === "INVOICED" ? esc(t.fee.paid ? ", paid" : ", not paid") : '')],
    ["Certificate Task", esc((t.coTask.active ? "Active" : "No active task reported") +
      (t.coTask.uncertain ? ", reopening unconfirmed" : t.coTask.reopened ? ", reopened after completion" : "")) +
      (t.coTask.status ? ' <span class="dr-muted">' + esc(t.coTask.status) + '</span>' : '')]
  ];
}
function certificateFactsHtml(p){
  return '<dl class="dr-kv">' + certificateFacts(p).map(function(f){ return '<dt>' + esc(f[0]) + '</dt><dd>' + f[1] + '</dd>'; }).join("") + '</dl>';
}
// 7.43: staff asked for one table in the order they sign off a
// certificate: the building permit's own Final, then Electric, Plumbing
// and HVAC (each linked trade permit, or a row saying none is linked),
// then the Fire Inspection task (commercial permits, or wherever one
// exists) with its status, date and who signed it off. Related records
// that are not trade permits follow in their own short table.
function certificateSignoffs(p){
  function finalText(result, date){
    return clean(result) ? esc(result) + (date ? ' <span class="dr-muted">' + esc(fmtDate(date)) + '</span>' : '') :
      '<span class="dr-muted">No Final result yet</span>';
  }
  function inspectorText(result, name){
    return !clean(result) ? '' : name ? esc(name) : '<span class="dr-muted">Not reported</span>';
  }
  return certificateSignoffHtml(p, p.cof_item, finalText, inspectorText);
}
function certificateOthers(p){
  return p.cof_item.links.filter(function(l){ return !certificateTrade(l.category); });
}
function certificateOthersHtml(p){
  return '<div class="rd-wrap"><table class="rd-table cof-links cof-other">' +
    '<caption class="visually-hidden">Other Related Records, Not Counted</caption>' +
    '<thead><tr><th scope="col">Related Record</th><th scope="col">Category</th><th scope="col">Status</th></tr></thead><tbody>' +
    certificateOthers(p).map(function(l){
      return '<tr' + (l.closedOut ? ' class="cof-closed"' : '') + '><th scope="row">' + relatedPermitLinkHtml(l) + '</th><td data-label="Category">' + esc(l.category || "Other") +
        '</td><td data-label="Status">' + esc(l.status || "Not reported") + '</td></tr>';
    }).join("") + '</tbody></table></div>';
}
function certificateUnreadableHtml(p){
  return p.cof_item.linksUnreadable ? '<p>Related record list incomplete. Check Accela.</p>' : '';
}
function certificateListHtml(cls, items){
  return '<ul class="' + cls + '">' + items.map(function(s){ return '<li>' + esc(s) + '</li>'; }).join("") + '</ul>';
}
function certificateCleanupText(v){
  return v.settled ? "Staff set the Certificate of Occupancy task to this status, but the task is not completed in Accela. Complete it there, or correct the status." :
    "The Certificate of Occupancy task is open without an invoiced certificate fee (COO1 or ZNCOO): close the task or correct the fee in Accela.";
}
function certificateSourceHtml(){
  return '<p class="dr-muted">Listed from issue until the Certificate of Occupancy task is completed. Source: ' +
    esc(reportFreshness("certificates", (STATE.reports || {}).certificates, new Date()).short) + '. Confirm in Accela before issuing.</p>';
}
function certificateDetailHtml(p){
  var v = p.cof_item.verdict, checks = certificateManualChecks(p.cof_item), html = certificateNoteHtml(p) + certificateFactsHtml(p) + certificateSignoffs(p);
  if (certificateOthers(p).length) html += '<p class="dr-muted">Other related records (not counted):</p>' + certificateOthersHtml(p);
  html += certificateUnreadableHtml(p);
  if (v.group === "cleanup") {
    html += '<p><strong>' + esc(v.reason) + '.</strong> ' + certificateCleanupText(v) + '</p>';
  } else {
    html += '<p><strong>' + esc(v.group === "ready" ? "Ready To Issue." : "Still open:") + '</strong></p>' +
      (v.open.length ? certificateListHtml("cof-open", v.open) : '') +
      (checks.length ? '<p><strong>Check by hand:</strong></p>' + certificateListHtml("cof-flags", checks) : '');
  }
  return html + certificateSourceHtml();
}
