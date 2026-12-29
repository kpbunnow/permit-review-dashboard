// ============================================================================
// COPY THE LIST (6.58)
// ============================================================================
// "Copy list" (beside the permit count) copies every permit the current view,
// queue, search and filters match, in the order shown, as a table: it pastes
// into Excel as columns and into an Outlook message as a table. It copies
// what the list itself shows: permit number, address, description, staff,
// status, date and days. Contact names, phone numbers and emails are never
// included. The record number is a link to Accela where the list has one
// (7.68). Rows not yet drawn on screen (6.46 "Show more") are copied too,
// from the same data the row is drawn from. Nothing leaves the computer
// unless the person pastes it somewhere.

var LIST_COPY_COLUMNS = ["Record", "Address", "Description", "Staff", "Status", "Date", "Days"];
var SITE_PLAN_COPY_COLUMNS = LIST_COPY_COLUMNS.concat(["LM Workflow", "Building Plan Approved Here"]);

// One cell as plain text: one line, no tabs (they would split the cell).
// A value starting with = + - or @ would be read by Excel as a formula, so
// it is marked as text with a leading apostrophe.
function listCopyCell(v){
  var s = String(v === null || v === undefined ? "" : v).replace(/[\t\r\n]+/g, " ").trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// One row whose record number, cell `at`, opens its Accela record from the
// pasted table, as it does in the list (7.68, staff request). The cells stay
// text; the address goes beside them. `p`: the record, or a route stop's own
// number and key. No link where the list has none.
function copyRowLinked(cells, at, p){
  var url = p && p.record_id ? accelaLinkFor(p).url : "";
  if (/^https:\/\//i.test(url)) cells.recordLink = {at: at, url: url};
  return cells;
}
function listCopyCellHtml(r, v, i){
  var text = esc(listCopyCell(v)), link = r.recordLink;
  return "<td>" + (link && link.at === i ? '<a href="' + esc(link.url) + '">' + text + "</a>" : text) + "</td>";
}

// The table as tab-separated text and as HTML. Pure. `columns` defaults to
// the permit list's (the Inspections board passes its own, 6.66). `note` is a
// line above the headings, only for a list that may be out of date.
function listCopyTable(rows, columns, note){
  columns = columns || LIST_COPY_COLUMNS;
  var all = [columns].concat(rows);
  var text = (note ? listCopyCell(note) + "\r\n" : "") + all.map(function(r){ return r.map(listCopyCell).join("\t"); }).join("\r\n");
  var html = '<table border="1" cellspacing="0" cellpadding="3"><thead>' +
    (note ? '<tr><th colspan="' + columns.length + '">' + esc(listCopyCell(note)) + "</th></tr>" : "") + "<tr>" +
    columns.map(function(c){ return "<th>" + esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
    rows.map(function(r){
      return "<tr>" + r.map(function(v, i){ return listCopyCellHtml(r, v, i); }).join("") + "</tr>";
    }).join("") + "</tbody></table>";
  return { text: text, html: html };
}

// One matching row as table cells, read from the record and the row's own
// data attributes (present on rows not drawn yet too). The task is the one
// on the row's own line: the filters' choice, else the one that decides the
// record's status (36-record-facts.js).
function listCopyRow(r, rt, approvalGap){
  var id = r.getAttribute("data-record-id") || "";
  var p = (STATE.byId && STATE.byId.get(id)) || {};
  var trk = trackFor(rt);
  var task = p.record_id ? selectedTask(p, trk) : null;
  var clock = rowClock(r, rt);
  var status = task ? taskStatusText(trk, task.status, task.sub, task.recordStatus) : "";
  // At Permit Issuance, the words and the amount on the row (issuanceRowStatus).
  var at = task && (REVIEW_TRACKS[trk] || {}).readyOverride ? issuanceRowStatus(p) : null;
  if (at) status = at.text + (at.blockers ? " \u2014 " + at.blockers : "");
  if ((at && at.sub === SUB_ISS_BALANCE) || (trk === "iss" && task && task.sub === SUB_ISS_BALANCE)) status = clean(status + " " + formatBalance(issuanceAmount(p)));
  var asked = at || trk === "iss" ? issuanceAskedText(p, at ? at.sub : task && task.sub) : "";
  if (asked) status += " \u2014 " + asked;
  if (at && issuanceOpenReview(task, trk)) status += " \u2014 " + issuanceOpenReview(task, trk);
  // Only controlled reason labels, never free-form comments or names.
  if (trk === "iss" && task && (task.sub === SUB_ISS_VERIFY || task.sub === SUB_ISS_BUILDING) && task.blockers) status += " — " + task.blockers;
  // The task's status, then everything to check (what is open is only counted
  // here, so nothing is left out as said); never its comment, which is free text.
  if (trk === "cof" && p.cof_item) {
    if (certificateTagText(p.cof_item)) status += " (" + certificateTagText(p.cof_item) + ")";
    if (p.cof_item.verdict.flags.length) status += " — " + p.cof_item.verdict.flags.join(", ");
  }
  if (trk === "itk" && task && task.sub === INTAKE_LEFT_SUB) status += " — Intake still open";
  if (trk === "lu" && p.lu_missing_task) status += (status ? " \u2014 " : "") + LAND_USE_UNNAMED_TAG;
  // What a trade permit at Intake waits for, as on its row.
  if (trk === "itk" && task && (task.sub === SUB_ISS_BUILDING || task.sub === INTAKE_BUILT_SUB)) status += " — " + p.itk_item.buildings.filter(function(b){
    return b.state === (task.sub === SUB_ISS_BUILDING ? "W" : "I"); }).map(function(b){ return b.id; }).join(", ");
  var cells = [id, p.address ? String(p.address).toUpperCase() : "", p.description || "",
    task ? taskStaff(task) || noStaffText(trk, task.rev, task.status, task.cat) : "", status,
    clock.date, clock.days === null || isNaN(clock.days) ? "" : clock.days];
  // Site Plan (7.63): the row's tag, and the permits its queue is about. An
  // empty cell means none found, so a record not compared says so.
  if (trk === "lu") cells.push(landUseCopyText(p), siteApprovalCopyText(p, approvalGap));
  return copyRowLinked(cells, 0, p);
}

// A source that decides which rows the view lists has not arrived yet and none
// of its records are here: "Nothing to copy" read as an empty queue. Those
// are the reports its count needs (the inspection summary of three Issued
// permits queues) and, for Sign/Letter, the two that add records (`adds`); never
// one that only adds details, such as contacts. Once a needed one failed with
// no copy, nothing can be listed whatever else is loading. One that failed but
// kept its earlier copy can still list rows, so it does not end the wait, though
// the count is then "not available" (viewWait). Rows that are here and only
// filtered away are not loading, nor is a list being refreshed.
function listStillLoading(rt){
  var reports = STATE.reports || {}, def = reviewTypeDef(rt), needed = queueCountSources(def);
  function without(loading){                     // no copy yet: still loading, or failed
    return function(id){ var meta = reports[id]; return !!meta && !meta.at && !!meta.loading === loading; };
  }
  var coming = needed.some(without(true)) && !needed.some(without(false));
  return (coming || (def.adds || []).some(without(true))) &&
    !listRows().some(function(r){ return inReviewType(r, rt); });
}

// What the banner above the list says of an old copy goes with the copied list
// (staff walkthrough, 7.65: a colleague could not tell that it was old). Only
// the reports that decide the rows; a retry still running makes none current,
// and one that has not arrived yet can still bring rows.
function listCopyNote(rt, now){
  var reports = STATE.reports || {}, said = viewListSources(rt).map(function(id){
    var meta = reports[id];
    if (!meta) return "";
    var state = freshnessState(meta.at ? Object.assign({}, meta, {loading: false}) : meta, now);
    var text = state === "file" ? "is a downloaded copy, loaded " + freshTime(meta.at, now)
      : ["loading", "stale", "old", "unavailable"].indexOf(state) >= 0 ? INCOMPLETE_TEXT[state](meta, now) : "";
    // Read whole, but without some of the records the list needs.
    if (!text && meta.missingPermits) text = INCOMPLETE_TEXT.partial(meta);
    return text && (REPORT_SOURCES[id] || {label: id}).label + " " + text;
  }).filter(function(x, i, all){ return x && all.indexOf(x) === i; });
  return said.length ? "This list may be incomplete or out of date. " + said.join("; ") + ". Check Accela." : "";
}

function copyList(btn){
  var rt = reviewType();
  if (onlineUnavailable(reviewTypeDef(rt))) return;
  var approvalGap = trackFor(rt) === "lu" && siteApprovalGap();
  var rows = listRows().filter(function(r){ return !r.classList.contains("hidden"); })
    .map(function(r){ return listCopyRow(r, rt, approvalGap); });
  var noun = reviewTypeDef(rt).noun || "permits";
  if (rows.length === 1) noun = noun.replace(/s$/, "");
  function say(text){ flashLabel(btn, text, 4000); }
  if (!rows.length) { say(listStillLoading(rt) ? "Still loading" : "Nothing to copy"); return; }
  copyTable(listCopyTable(rows, trackFor(rt) === "lu" ? SITE_PLAN_COPY_COLUMNS : null, listCopyNote(rt, new Date())), function(ok){ say(ok ? "Copied " + fmtCount(rows.length) + " " + noun : "Could not copy"); });
}

// Put a listCopyTable result on the clipboard; done(ok).
function copyTable(table, done){
  // Both forms when the browser allows it (Outlook pastes the HTML as a
  // table, Excel either); otherwise the text, which both paste as columns.
  if (navigator.clipboard && navigator.clipboard.write && window.isSecureContext && typeof ClipboardItem !== "undefined") {
    var item = {};
    item["text/plain"] = new Blob([table.text], { type: "text/plain" });
    item["text/html"] = new Blob([table.html], { type: "text/html" });
    navigator.clipboard.write([new ClipboardItem(item)]).then(
      function(){ done(true); },
      function(){ copyText(table.text, done); });
    return;
  }
  copyText(table.text, done);
}
