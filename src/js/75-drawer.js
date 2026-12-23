// ============================================================================
// PERMIT DETAILS ("Full details")
// ============================================================================
// Everything about one permit in one place: every open review task in every
// department (stage, owner, status, reviewer, age, comments), the permit's
// facts and actions, and its contacts with the email templates. Built only
// when opened, so the list stays as light as before, and rebuilt when the data
// refreshes.
//
// It opens as a large window over the dashboard: staff asked (5.45) for "a new
// window that pushes the rest of the dashboard to the background and uses the
// screen space as efficiently as possible", replacing the 5.41 side panel.
// The dashboard behind is dimmed, inert and does not scroll; Tab stays
// inside; Escape, the close button or a click on the dimmed edge closes it and
// focus returns to the button that opened it. On a wide screen the work
// sits beside the contacts; on a narrow one everything stacks.
//
// FD1 (prototype): one reading order for every kind of record. The number,
// address and actions stay in sight above; then one line says where the record
// stands (status, next step, who has it, age and what it counts from); then the
// latest comment and the other open work, beside warnings, people and email;
// then completed work and secondary facts, opened on request. Nothing here
// decides anything: the line only repeats what issuanceVerdict, onlineAction,
// certificateVerdict, landReadinessFor, stageOwner and recordClock answer.
// (Internal names still say "drawer"; it began as a side drawer.)
//
// The actions inside reuse the row's own handlers (recordClick): the Accela
// link opens the one shared Accela window (and copies nothing), copy
// buttons flash "Copied!", and "Create Email" offers only the selected
// view's templates, exactly as in the row's Contact panel.
var _drawer = {id: null, modal: true, returnTo: null, temp: null};

// The record the window shows: a loaded one, or (7.23, INSP2) a route-only
// permit opened from Today's routes that no loaded list has.
function drawerRecord(id){
  if (_drawer.temp && _drawer.temp.record_id === id) return _drawer.temp;
  return STATE.byId && STATE.byId.get(id);
}

function openRouteOnlyDrawer(p, trigger){ openDrawer(p.record_id, trigger, p); }

// Open in Accela, Copy Permit Number and Copy address: the buttons at the top
// of every Full details window, beside its title so that they never scroll away.
function drawerActionsHtml(p, accela){
  return '<div class="dr-actions" data-record-id="' + esc(p.record_id) + '">' +
    (accela.url ? '<a class="pid dr-btn" href="' + esc(accela.url) + '" target="_blank" rel="noopener"' +
      ' title="Open this record in Accela">Open in Accela</a>' : '') +
    '<button type="button" class="pid-copy dr-btn">Copy Permit Number</button>' +
    (p.address ? '<button type="button" class="addr dr-btn" data-copy="' + esc(p.address) + '" data-label="Copy address">Copy address</button>' : '') +
    '</div>';
}

// A route-only permit's window: what the route says, with the same Accela
// link (module preference included) and copy buttons as any permit.
function routeOnlyDrawerHtml(p){
  return '<div class="dr-record" data-record-id="' + esc(p.record_id) + '">' +
    '<p class="dr-note">This permit is not in any list loaded on this computer. Only today\'s inspections are shown.</p>' +
    detailSectionsHtml(p, []) + '</div>';
}

// ----------------------------------------------------------------------------
// The reviews table (6.20). 5.97 put an "All reviews on this permit" table
// under the card, with an "Open in window" button for contacts, facts and
// templates. Staff liked the table but not the second click: "Full details"
// now opens the window directly, and the window lists the reviews in that
// table (one row per task, this view's first) instead of one card per task.
// Everything the cards said is still here: stage owner, status, who has the
// task (and since when, approval-based owners, other active instances, the
// last actor), department, status date, the age with its limit in the
// tooltip, Site Plan task flags, and the full latest comment.

// Every review task on permit p, this view's first, one row each. Pure:
// reads only p, STATE.today (through tasksFor) and config.
function drawerTasks(p, view){
  var tasks = [];
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    var def = REVIEW_TRACKS[track];
    if (def.suppress && def.suppress(p)) return;
    tasksFor(p, track).forEach(function(t){ tasks.push(t); });
  });
  var ours = tasks.filter(function(t){ return t.track === view.track; });
  return ours.concat(tasks.filter(function(t){ return t.track !== view.track; }));
}
// only (FD1): the tasks to list, when the window has already said the rest;
// short: their own names, where the heading names the task they belong to.
function reviewsTableHtml(p, rt, only, short){
  var view = reviewTypeDef(rt) || REVIEW_TYPES[0];
  var tasks = only || drawerTasks(p, view);
  var ours = drawerTasks(p, view).filter(function(t){ return t.track === view.track; });
  // With several tasks on this view's track, the one the list row shows (the
  // filters' choice, 36-record-facts.js) is marked, so its owner, status,
  // date and age read the same here as on the row and in Copy list (7.09).
  var pick = ours.length > 1 ? selectedTask(p, view.track) : null;
  var rows = tasks.map(function(t){
    var mine = !only && t.track === view.track, picked = !!pick && t.track === view.track && t.id === pick.id;
    var th = thresholdsFor(t.cat, t.sub, t.track);
    var u = ageUrgency(t.days, th);
    var whose = t.track === "itk" ? "Intake still open" :
      t.track === "iss" ? onlineAction(t) : DRAWER_WHOSE[stageOwner(t.cat, t.sub, t.track)] || "";
    return '<tr' + (mine || picked ? ' class="rd-this' + (picked ? ' rd-pick' : '') + '"' : '') + ' data-track="' + esc(t.track) + '"' +
        (picked ? ' data-task-id="' + esc(t.id) + '"' : '') + '>' +
      '<th scope="row">' + esc(short && t.taskType || t.label) + (mine ? '<span class="visually-hidden"> (this view)</span>' : '') +
        (picked ? '<span class="rd-pick-note">Shown in the list</span>' : '') + '</th>' +
      '<td>' + statusPillHtml(taskStatusText(t.track, t.status, t.sub, t.recordStatus), t.cat, t.sub, t.track) +
        ((t.track === "iss" || t.sub === INTAKE_LEFT_SUB) && t.status ? '<span class="rd-sub">Workflow status: ' + esc(t.status) + '</span>' : '') +
        (whose ? '<span class="rd-sub">' + whose + '</span>' : '') + reviewFlagsHtml(t) + '</td>' +
      '<td data-label="Assigned to">' + reviewPersonHtml(t) + '</td>' +
      '<td data-label="Department">' + (t.dept ? esc(t.dept) : '<span class="kv-none">—</span>') + '</td>' +
      '<td data-label="Status date">' + (t.date ? esc(fmtDate(t.date)) : '<span class="kv-none">—</span>') + '</td>' +
      // The count only, coloured by state (6.21, staff request); the words
      // ("Overdue · 196 business days") are in the hover text and read aloud.
      '<td data-label="Age"><span class="rd-age age ' + u.cls + '" title="' + esc(u.text + "\n" + thresholdText(th)) + '">' +
        (t.days === null || t.days === undefined ? '<span aria-hidden="true">\u2014</span>' : esc(String(t.days))) +
        '<span class="visually-hidden"> (' + esc(u.text) + ')</span></span></td>' +
      '<td class="rd-cmt" data-label="Latest comment">' + (t.comments ? esc(t.comments) : '<span class="kv-none">—</span>') + '</td>' +
    '</tr>';
  }).join("");
  var none = rows ? null : landUseNoTaskWords(p);   // D-68
  return rows
    // This view's row is highlighted (rd-this); the words that said so
    // were removed in 6.21 (staff request) and remain for screen readers.
    ? '<div class="rd-wrap"><table class="rd-table"><thead><tr><th scope="col">Review</th><th scope="col">Status</th>' +
      '<th scope="col">Assigned to</th><th scope="col">Department</th><th scope="col">Status date</th>' +
      '<th scope="col">Age</th><th scope="col">Latest comment</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    : '<p class="rd-note">' + esc(none ? none.note : "No open review tasks.") + '</p>';
}

// Who the stage is waiting on. "With the City" is left out: it is the normal
// case and the status says so.
var DRAWER_WHOSE = { applicant: "With the applicant", pickup: "Ready for the applicant", done: "This review is done" };

// Who has the task. Site Plan and the live task list (assignment "known") say
// who it is assigned to; otherwise the report only knows the last person who
// acted, and the table says so instead of calling them the owner (roadmap A3).
// Other active instances of the same review (roadmap R10) are listed, never
// dropped, and the last actor is shown when that is not the assignee.
function reviewPersonHtml(t){
  if ((REVIEW_TRACKS[t.track] || {}).kind === "record") return '<span class="kv-none">Not applicable</span>';
  var html;
  if (t.assignment === "unknown") {
    html = '<span class="kv-none">Not reported</span>' + (t.actionBy ? ' <span class="kv-dept">(last action by ' + esc(t.actionBy) + ')</span>' : '');
  } else {
    // 6.32 (staff request): with nobody assigned the last actor's name leads,
    // marked as the last action; "(from approval)" is no longer shown.
    if (!t.rev && t.actionBy) {
      html = esc(t.actionBy) + '<span class="rd-sub">Last action' + (t.actionDept ? ' (' + esc(t.actionDept) + ')' : '') +
        '; not yet assigned' + (t.assignedDate ? ' since ' + esc(fmtDate(t.assignedDate)) : '') + '</span>';
    } else {
      html = (t.rev ? esc(t.rev) : '<span class="kv-none">Not Yet Assigned</span>') +
        (t.assignedDate ? ' <span class="kv-dept">since ' + esc(fmtDate(t.assignedDate)) + '</span>' : '');
    }
    if (t.rev && t.actionBy && t.actionBy !== t.rev) {
      html += '<span class="rd-sub">Last action by ' + esc(t.actionBy) + (t.actionDept ? ' (' + esc(t.actionDept) + ')' : '') + '</span>';
    }
  }
  if (t.others && t.others.length) html += '<span class="rd-sub">Also active: ' + t.others.map(function(o){
    return (o.name ? esc(o.name) : 'Not Yet Assigned') + (o.date ? ' since ' + esc(fmtDate(o.date)) : '');
  }).join('; ') + '</span>';
  return html;
}

// Site Plan: the report's explicit workflow flags, which readiness relies on.
function reviewFlagsHtml(t){
  if (t.track !== "lu") return "";
  function flag(known, value){ return known ? (value ? "Yes" : "No") : "Not reported"; }
  return '<span class="rd-sub">Task active: ' + flag(t.activityKnown, t.active) +
    ' · complete: ' + flag(t.completionKnown, t.complete) + '</span>';
}

// What sits beside the number in the window's title line: the address and the
// description (one line with the number, wrapping when long). Pure.
function drawerIdentHtml(p){
  return '<span class="dr-addr">' + (p.address ? esc(p.address.toUpperCase()) : '<span class="dr-muted">No address</span>') + '</span>' +
    (p.description ? '<span class="dr-desc">' + esc(p.description) + '</span>' : '');
}

// Is this task still work for someone? workOpen's rule, except that a review
// filed under Permit Issuance is judged by its own status: only a finished one
// may be folded away.
function drawerTaskOpen(t){
  if (t.cat === CAT_READY && !(REVIEW_TRACKS[t.track] || {}).taskList) {
    var cat = taskCategory(t.status, t.track)[0];
    return cat !== null && cat !== CAT_REV_DONE;
  }
  return workOpen(t);
}

// Completed work and secondary facts: closed until asked for, with a count and
// a word on what is inside. A native details element, so Enter, Space and the
// browser's own find work. f: {id, title, count, hint, html, attrs}.
function drawerFoldHtml(f){
  return '<details class="dr-fold" data-fold="' + esc(f.id) + '"' + (f.attrs || '') + '><summary id="drFold-' + esc(f.id) + '">' +
    '<span class="dr-fold-t">' + esc(f.title) + '</span> <span class="dr-fold-n">' +
    (f.count === undefined ? '' : '(' + f.count + ')') + '</span>' +
    (f.hint ? '<span class="dr-fold-h">' + esc(f.hint) + '</span>' : '') + '</summary><div class="dr-fold-b">' + f.html + '</div></details>';
}

// The task the window leads with: this view's (the one the list row shows),
// else, for a record opened from somewhere else, its first open one.
function drawerTask(p, view, tasks){
  return selectedTask(p, view.track) || tasks.filter(drawerTaskOpen)[0] || tasks[0] || null;
}

function sameTask(a, b){ return !!a && !!b && a.track === b.track && a.id === b.id; }

function drawerSub(text){ return text ? '<span class="rd-sub">' + esc(text) + '</span>' : ''; }

// The status, in the list's own words; Accela's word under it when that differs.
function decisionStatusHtml(p, t, several){
  var shown = taskStatusText(t.track, t.status, t.sub, t.recordStatus);
  // The certificate's and the issued permit's status is a summary or a record
  // status; only a workflow task has a raw one.
  var raw = t.track !== "cof" && clean(t.status) && collapse(t.status) !== collapse(shown) ? "Workflow status: " + clean(t.status) : "";
  // Said once: not here when the next step already names the same amount.
  var balance = formatBalance(p.balance_due), iss = (p.iss_tasks || [])[0];
  var said = !!iss && (t.track === "iss" || t.cat === CAT_READY) && iss.evidence.balance > 0 &&
    iss.evidence.balance === issuanceNumber(p.balance_due);
  // At Permit Issuance the next step is the issuance answer, so whose move the
  // review itself says it is stays here.
  var whose = t.cat === CAT_READY && t.track !== "iss" && t.track !== "cof" ? DRAWER_WHOSE[stageOwner(t.cat, t.sub, t.track)] : "";
  return statusPillHtml(shown, t.cat, t.sub, t.track) + drawerSub(raw) + drawerSub(whose) + drawerSub(several ? "Shown in the list" : "") +
    (balance && !said ? drawerSub("Balance due " + balance) : '');
}

// The next step in the words the page already uses, and what holds it up.
function decisionNextHtml(p, t){
  var verdict = issuanceVerdict(p), next, more = "";
  if (t.track === "iss") {
    next = onlineAction(t);
    more = drawerSub(verdict && verdict.sub === SUB_ISS_READY ? verdict.text : t.comments);
    verdict = null;
  } else if (t.track === "itk") {
    next = onlineAction(t);
    more = drawerSub("Intake still open");
  } else if (verdict && t.cat === CAT_READY) {
    // The queue's own action when its evidence is here; the full sentence below.
    var iss = tasksFor(p, "iss")[0];
    if (iss) next = onlineAction(iss); else { next = verdict.text; verdict = null; }
  } else {
    var owner = stageOwner(t.cat, t.sub, t.track), wait = owner === "done" ? blockingReviews(p, t.track) : [];
    next = DRAWER_WHOSE[owner] || (owner === "ours" ? "With the City" : stageLabel(t.cat, t.sub));
    if (wait.length) more = drawerSub("Other review: " + wait.join("; "));
  }
  return '<strong>' + esc(next) + '</strong>' + more + (verdict ? drawerSub(verdict.text) : '') +
    (WORK.person ? drawerSub(workNext(p, workTasks(p), WORK.person)) : '');
}

// The direct reviews under LM Agency Verification that Accela still has open.
function landRemaining(tasks){
  var parent = collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK);
  return tasks.filter(function(t){ return t.track === "lu" && collapse(t.parent) === parent && drawerTaskOpen(t); });
}

// What the age counts from. recordClock calls every task's date "the review's
// status date"; the records that are not reviews name their own.
function drawerClockBasis(p, t, clock){
  var own = !t ? "" : t.track === "isd" ? "the issue date" : t.track === "iss" ? "the Permit Issuance status date" :
    t.track === "itk" && p.itk_item.requestFrom ? "the " + p.itk_item.requestFrom : "";
  var from = clock.from.replace(/,\s+\(/, " (");
  return own ? from.replace("the review's status date", own) : from;
}

// "Where it stands": four answers in the same four places for every record.
function drawerDecisionHtml(p, view, t, tasks){
  var cells = [], v = t && t.track === "cof" ? p.cof_item.verdict : null;
  function cell(label, html, cls){ cells.push('<div class="dd-cell' + (cls ? " " + cls : "") + '"><dt>' + esc(label) + '</dt><dd>' + html + '</dd></div>'); }
  if (t) cell(t.label, decisionStatusHtml(p, t, view.track === t.track && t.track !== "lu" &&
    tasks.filter(function(x){ return x.track === t.track; }).length > 1));
  else {
    var balance = formatBalance(p.balance_due);
    cell("Status", '<strong>No open review</strong>' + drawerSub(balance ? "Balance due " + balance : ""));
  }
  if (v) {
    if (v.group === "waiting") cell("Still open (" + v.open.length + ")", certificateListHtml("cof-open", v.open), "dd-next");
    else cell("Next step", v.group === "ready" ? '<strong>Confirm in Accela before issuing</strong>' :
      '<strong>' + esc(v.reason) + '</strong>' + drawerSub(CERTIFICATE_CLEANUP_TEXT), "dd-next");
    cell("Check by hand" + (v.flags.length ? " (" + v.flags.length + ")" : ""), v.flags.length ? certificateListHtml("cof-flags", v.flags) :
      '<span class="dr-muted">Nothing flagged</span>', v.flags.length ? "dd-warn" : "");
  } else if (t && t.track === "isd") {
    var insp = issuedDecision(p.isd_item, STATE.today);
    cell("Latest inspection", insp.latest, "dd-next");
    cell("Next inspection", insp.next);
  } else {
    var lm = landUseReadyHtml(p, true), left = landRemaining(tasks), ready = p.has_lu ? landReadinessFor(p) : null;
    var issuance = !t && issuanceVerdict(p);
    // A Site Plan record's next step is what its LM workflow says; where it
    // has no LM review, its own task's. A review has no single next step in
    // the code, only whose move it is, and is not given one here.
    cell(lm || !t || /^(iss|itk)$/.test(t.track) || t.cat === CAT_READY ? "Next step" : "Next move", lm && (!t || t.track === "lu") ? lm : lm + (t ? decisionNextHtml(p, t) : issuance ? esc(issuance.text) :
      '<span class="dr-muted">No open review tasks</span>'), "dd-next");
    if (lm && WORK.person && (!t || t.track === "lu")) cells[cells.length - 1] = cells[cells.length - 1]
      .replace(/<\/dd><\/div>$/, function(end){ return drawerSub(workNext(p, workTasks(p), WORK.person)) + end; });
    if (left.length && t && t.track === "lu") {
      cell("Agencies remaining", '<strong>' + left.length + ' of ' + ready.total + '</strong>' +
        drawerSub(left.map(function(x){ return x.taskType || x.label; }).join(", ")));
    } else if (t) cell("Assigned to", (t.track === "itk" ? esc(t.rev || "Unassigned") : reviewPersonHtml(t)) + drawerSub(t.dept));
  }
  var clock = t && recordClock(p, view.track === t.track ? view.id : (REVIEW_TYPES.filter(function(x){ return x.track === t.track; })[0] || view).id);
  if (!t) clock = recordClock(p, view.id);
  var th = thresholdsFor(clock.cat, clock.sub, t ? t.track : view.track), u = ageUrgency(clock.days, th);
  cell("Age", '<strong class="dd-age is-' + u.state + '" title="' + esc(thresholdText(th)) + '">' + esc(u.text) + '</strong>' +
    (clock.days === null ? '' : drawerSub("Counted from " + drawerClockBasis(p, t, clock))));
  return '<dl class="dr-decision" aria-label="Where this record stands">' + cells.join("") + '</dl>';
}

// The record's few plain facts, on one quiet line. What the first line already
// says (balance, issuance) is not said again.
function drawerFactsHtml(p, view, lead){
  var start = p.from_task_list ? "earliest task date" : (view.startLabel || "intake");
  var startDate = view.track === "iss" ? issuanceStart(p) : p.intake_date;
  if (view.track === "iss" && issuanceUsesFiled(p)) start = "filed";
  var facts = [
    // The intake section, when it leads, has the filing date itself.
    lead && lead.id === "intake" ? ["", ""] : [start.charAt(0).toUpperCase() + start.slice(1), startDate ? fmtDate(startDate) : (p.intake_raw || "")],
    ['Record type', p.lu_type || ""],
    ['Record status', p.lu_record_status || ""],
    isLetterPermit(p.record_id) ? ['Zoning letter', "Yes"] : ['Sign permit', isSignPermit(p.record_id) ? "Yes" : ""],
    ['District or landmark', histGroupsFor(p).join(", ")],
    ['Other Historic review', histContextText(p)]
  ].filter(function(f){ return f[1]; });
  return facts.length ? '<dl class="dr-facts" aria-label="Record facts">' + facts.map(function(f){
    return '<div class="dr-fact"><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
  }).join("") + '</dl>' : '';
}

// What makes the window less than certain: sources that disagree on the
// record's Accela key, and any report the open view reads that is old, failed
// or incomplete (the flag beside the list's count, in the same words). The
// contacts' own remark stays with the contacts (contactNoteHtml).
function drawerWarningsHtml(p){
  var out = [identityConflictText(p)].filter(Boolean);
  // Not the reports that only count the queues beside this one.
  var own = reviewTypeDef(reviewType()).report || "main";
  var reads = [own, reviewTypeDef(reviewType()).letterSource].concat(reportCompanions(own), ((REPORT_SOURCES[own] || {}).contract || {}).depends || []);
  if (STATE.reports) viewCompleteness(reviewType(), STATE.reports, new Date()).forEach(function(x){
    if (reads.indexOf(x.id) >= 0 && !CONTACT_ANSWERS.some(function(a){ return a.id === x.id; })) out.push(x.detail);
  });
  return out.map(function(text){ return '<p>' + esc(text) + '</p>'; }).join("");
}
function syncDrawerWarnings(){
  var p = drawerIsOpen() && drawerRecord(_drawer.id), box = p && document.querySelector("#drawerBody .dr-warnings");
  if (!box) return;
  var html = drawerWarningsHtml(p);
  if (box.innerHTML !== html) box.innerHTML = html;
}

// The current task's comment, then every other task still open: open agencies
// first on a Site Plan record. Completed ones are folded below (drawerHtml).
function drawerWorkHtml(p, rt, t, tasks){
  var open = tasks.filter(drawerTaskOpen), html = "";
  function table(title, list, short){
    return list.length ? '<section class="dr-reviews" aria-label="' + esc(title) + '"><h3 class="dr-sec">' + esc(title) + ' (' + list.length + ')</h3>' +
      reviewsTableHtml(p, rt, list, short) + '</section>' : '';
  }
  if (t && t.track === "lu") {
    var left = landRemaining(tasks), rest = open.filter(function(x){ return left.indexOf(x) < 0; });
    // The picked task is in a table whatever its state, so its comment,
    // flags and dates are never out of sight.
    if (!drawerTaskOpen(t)) rest = [t].concat(rest);
    return table("Agencies remaining under " + CONFIG.LAND_USE.AGENCY_PARENT_TASK, left, true) + table(left.length ? "Other open tasks" : "Open tasks", rest);
  }
  if (!t) {
    var none = landUseNoTaskWords(p);   // D-68
    return '<p class="rd-note">' + esc(none ? none.note : "No open review tasks.") + '</p>';
  }
  // Online Permits' comment is the list of what holds it up, said above.
  if (t.track !== "iss") html += '<section aria-label="Latest comment"><h3 class="dr-sec">Latest comment <span class="dr-sec-of">' + esc(t.label) +
    (t.date ? ", status date " + esc(fmtDate(t.date)) : "") + '</span></h3>' +
    (t.comments ? '<p class="dr-comment">' + esc(t.comments) + '</p>' : '<p class="rd-note">No comment reported.</p>') + '</section>';
  var others = open.filter(function(x){ return !sameTask(x, t); });
  return html + (table("Other open work", others) || '<p class="rd-note">No other open review is reported.</p>');
}

// The whole window body for permit p (see FD1 at the top of this file).
// Reads only p, STATE (through tasksFor, recordClock and the source
// states), config and which task the list row shows (selectedTask).
function drawerHtml(p, rt){
  var view = reviewTypeDef(rt) || REVIEW_TYPES[0];
  var lead = detailLeadSection(view, p), tasks = drawerTasks(p, view), t = drawerTask(p, view, tasks);
  var contacts = Object.values(p.contacts || {}), designers = Object.values(p.designers || {});
  var skip = (view.detailSkip || []).concat(lead ? [lead.id] : []);
  var sections = DETAIL_SECTIONS.filter(function(s){ return s.applies(p) && skip.indexOf(s.id) < 0; });
  var done = lead ? [] : tasks.filter(function(x){ return !sameTask(x, t) && !drawerTaskOpen(x); });
  var team = lead || !WORK.person ? "" : drawerFoldHtml({id: "team", title: "Reported team reviews", count: workTasks(p).length,
    hint: "Who has each review, with yours marked", html: workContextHtml(p)});
  return '<div class="dr-record" data-record-id="' + esc(p.record_id) + '">' +
    drawerDecisionHtml(p, view, t, tasks) +
    '<div class="dr-main">' +
      // 6.36: a view with a detailLead (Issued permits: Inspections) shows
      // that section here instead of the reviews and the team block (staff
      // request: an issued permit has no reviews left to work).
      '<div class="dr-work">' + (lead ? detailSectionHtml(lead, p, "dr-extra dr-reviews dr-lead", true) : drawerWorkHtml(p, rt, t, tasks)) + '</div>' +
      '<section class="dr-side" aria-label="Contacts and email">' +
        '<div class="dr-warnings" role="status">' + drawerWarningsHtml(p) + '</div>' +
        '<h3 class="dr-sec">Contacts and email</h3>' +
        '<div class="cpanel dr-contacts">' + renderContactPanel(p, contacts, designers, "-drawer") +
          '<button class="emailsel" type="button">Create Email</button></div>' +
      '</section>' +
      '<div class="dr-below">' +
        sections.filter(function(s){ return !s.fold; }).map(function(s){ return detailSectionHtml(s, p, "dr-extra"); }).join("") +
        drawerFactsHtml(p, view, lead) +
        (done.length ? drawerFoldHtml({id: "done", title: "Completed reviews", count: done.length,
          hint: done.map(function(x){ return x.taskType && x.track === "lu" ? x.taskType : x.label; }).join(", "), html: reviewsTableHtml(p, rt, done)}) : '') +
        (lead && lead.folds ? lead.folds(p).map(drawerFoldHtml).join("") : '') +
        sections.filter(function(s){ return s.fold; }).map(function(s){ return detailFoldHtml(s, p); }).join("") + team +
      '</div>' +
    '</div>' +
  '</div>';
}

// An inactive Historic task beside an active one (roadmap A2): shown as
// context only, e.g. "Local Historic Review: Approved by A. Reviewer, Dec 1, 2026".
function histContextText(p){
  return (p.hist_context || []).map(function(c){
    var s = c.label + ": " + (c.status || "no status");
    if (c.reviewer) s += " by " + c.reviewer;
    if (c.date) s += ", " + fmtDate(c.date);
    if (!c.complete) s += " (inactive, not marked complete)";
    return s;
  }).join("; ");
}

function drawerIsOpen(){ return _drawer.id !== null; }

function openDrawer(recordId, trigger, temp){
  if (_drawer.id !== null && (_drawer.id !== recordId || !!temp !== !!_drawer.temp)) markDrawerRow(_drawer.id, false);
  _drawer.temp = temp || null;
  var p = drawerRecord(recordId);
  if (!p) return;
  var drawer = document.getElementById("drawer");
  _drawer.workReturn = trigger && trigger.closest("#workBody") ? {id: recordId, y: window.scrollY} : null;
  _drawer.id = recordId;
  PROBLEM.lastRecord = recordId;      // 6.94: offered in Report a problem
  // Remember where to come back to: the "Full details" button, found again by
  // permit number on close in case a refresh rebuilt the list meanwhile.
  _drawer.returnTo = trigger || document.activeElement;
  fillDrawer();
  drawer.classList.remove("hidden");
  // A new permit starts at the top. Only after showing: a scroll position set
  // while the window is hidden is ignored, and the last permit's was kept.
  document.getElementById("drawerBody").scrollTop = 0;
  document.getElementById("drawerBackdrop").classList.remove("hidden");
  document.body.classList.add("drawer-modal");             // the page behind does not scroll
  syncDrawerInert();
  if (!_drawer.temp) markDrawerRow(recordId, true);
  document.getElementById("drawerTitle").focus();
}

function fillDrawer(){
  var p = drawerRecord(_drawer.id);
  var body = document.getElementById("drawerBody");
  var same = body.querySelector('.dr-record[data-record-id="' + cssEscape(_drawer.id) + '"]');
  var oldPanel = same && same.querySelector(".cpanel");
  var choices = oldPanel && contactChoices(oldPanel), scroll = same ? body.scrollTop : 0;
  var actions = document.getElementById("drawerActions");
  var hadFocus = body.contains(document.activeElement) || actions.contains(document.activeElement);
  var opened = same ? Array.from(body.querySelectorAll(".dr-fold[open]")).map(function(d){ return d.getAttribute("data-fold"); }) : [];
  var selector = same && hadFocus && recordControlSelector(document.activeElement);
  // A land use record, or one opened from a view of "records" (the intake
  // queues), is a "record": it is not a permit yet.
  var luOnly = p && p.has_lu && !p.has_plan && !p.has_zon && !p.has_hist;
  var asRecord = luOnly || reviewTypeDef(reviewType()).noun === "records";
  // The number reads on its own; "Permit" / "Record" is there for screen readers.
  document.getElementById("drawerTitle").innerHTML = '<span class="visually-hidden">' + (asRecord ? "Record " : "Permit ") +
    '</span>' + esc(_drawer.id);
  document.getElementById("drawerIdent").innerHTML = p ? drawerIdentHtml(p) : "";
  actions.innerHTML = p ? drawerActionsHtml(p, accelaLinkFor(p)) : "";
  body.innerHTML = p ? (p.route_only ? routeOnlyDrawerHtml(p) : drawerHtml(p, reviewType()))
    // A record a refresh removed shows only that it is gone: nothing of
    // another record, and nothing kept from before (plan R3, 7.10).
    : '<p class="dr-muted dr-gone">This ' + (asRecord ? "record" : "permit") + ' is no longer in the report.</p>';
  // A refresh keeps open what was opened, for this record only.
  body.querySelectorAll(".dr-fold").forEach(function(d){ d.open = opened.indexOf(d.getAttribute("data-fold")) >= 0; });
  hydrateScopedSections(body);
  noteTemplateRoot(body);
  syncTemplateChoices(reviewType(), true, body);
  var panel = body.querySelector(".cpanel");
  if (panel && choices) restoreContactChoices(panel, choices);
  if (hadFocus) {
    var target = selector && document.getElementById("drawer").querySelector(selector);
    if (target && !target.disabled && target.getClientRects().length) target.focus({preventScroll: true});
    else document.getElementById("drawerTitle").focus();
  }
  body.scrollTop = scroll;
}

function closeDrawer(){
  if (_drawer.id === null) return;
  var id = _drawer.id;
  _drawer.id = null;
  document.getElementById("drawer").classList.add("hidden");
  document.getElementById("drawerBackdrop").classList.add("hidden");
  document.body.classList.remove("drawer-modal");
  document.getElementById("drawerBody").innerHTML = "";
  document.getElementById("drawerIdent").innerHTML = "";
  document.getElementById("drawerActions").innerHTML = "";
  syncDrawerInert();
  if (!_drawer.temp) markDrawerRow(id, false);
  _drawer.temp = null;
  var target = _drawer.returnTo;
  if ((!target || !target.isConnected) && _drawer.workReturn) target = document.querySelector('#workBody [data-work-record="' + cssEscape(id) + '"] [data-work-act="details"]');
  if (!target || !target.isConnected) target = document.querySelector('.rec[data-record-id="' + cssEscape(id) + '"] .details-btn');
  if (!target || target.getClientRects().length === 0) target = document.getElementById("q");
  _drawer.returnTo = null;
  target.focus({preventScroll: !!_drawer.workReturn});
  if (_drawer.workReturn) window.scrollTo(0, _drawer.workReturn.y);
  _drawer.workReturn = null;
}

function markDrawerRow(id, open){
  // Through listRowFor: a row outside the page (7.33, a long Issued list)
  // still loses its open mark when the window closes.
  var row = listRowFor(id), btn = row && row.querySelector(".details-btn");
  if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  if (btn) row.classList.toggle("is-drawer", open);
}

// While it is open everything else is inert, as under the status overlay.
// Called again when that overlay closes, so it cannot re-enable the page
// under the details window.
function syncDrawerInert(){
  var inert = _drawer.id !== null && _drawer.modal;
  if (!document.getElementById("statusOverlay").classList.contains("hidden")) return;
  document.querySelectorAll("header, .filterbar, main, .skip-link").forEach(function(el){ el.inert = inert; });
}

function drawerKeydown(ev){
  if (ev.key === "Escape") {
    // A template list open inside? Escape still closes the
    // window: there is nothing nested here that Escape should close first.
    ev.preventDefault(); closeDrawer(); return;
  }
  if (ev.key === "Tab") trapTab(ev, document.getElementById("drawer"), 'button:not(:disabled), a[href], input:not(:disabled), summary, [tabindex="0"]');
}

// Keep Tab and Shift+Tab inside a modal window: past the last visible
// control back to the first, and the other way round.
function trapTab(ev, container, selector){
  var nodes = Array.prototype.slice.call(container.querySelectorAll(selector))
    // What a closed section holds is not on the screen, though it may have a size.
    .filter(function(el){ return el.getClientRects().length > 0 && !el.closest("details:not([open]) > :not(summary)"); });
  if (!nodes.length) { ev.preventDefault(); return; }
  var active = document.activeElement, index = nodes.indexOf(active);
  // The browser also stops on things not in this list: a table too wide for
  // the window scrolls, and Chrome and Edge let Tab focus it. From there the
  // next control is the browser's to find; going back to the first one put
  // the contacts and Create Email out of Tab's reach.
  if (index < 0 && container.contains(active) && nodes.some(function(el){
    return !!(active.compareDocumentPosition(el) &
      (ev.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING));
  })) return;
  if ((ev.shiftKey && index <= 0) || (!ev.shiftKey && (index < 0 || index === nodes.length - 1))) {
    ev.preventDefault(); nodes[ev.shiftKey ? nodes.length - 1 : 0].focus();
  }
}

// Permit numbers are plain text, but a selector built from one must not be
// able to break out of its quotes.
function cssEscape(s){
  return window.CSS && CSS.escape ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, "\\$&");
}

function wireDrawer(){
  var drawer = document.getElementById("drawer");
  drawer.addEventListener("click", recordClick);
  drawer.addEventListener("auxclick", permitLinkAuxClick);
  drawer.addEventListener("keydown", drawerKeydown);
  document.getElementById("drawerClose").addEventListener("click", closeDrawer);
  document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);
  document.getElementById("list").addEventListener("click", function(ev){
    var btn = ev.target.closest(".details-btn");
    if (!btn) return;
    var id = btn.closest(".rec").getAttribute("data-record-id");
    openDrawer(id, btn);
  });
}
