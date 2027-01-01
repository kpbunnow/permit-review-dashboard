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
// FD1: one reading order for every kind of record. The number,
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
// buttons flash "Copied!", and "Create email" offers only the selected
// view's templates, exactly as in the row's Contact panel.
var _drawer = {id: null, modal: true, returnTo: null, temp: null, view: ""};

// The view whose task, sources and messages the window reads: the open list,
// or the one a finding came from (the Action Center lists records of every
// view while another list stays chosen underneath).
function drawerView(){ return _drawer.view || reviewType(); }
// The same for a contact panel, which stands in a row or in this window.
function panelView(el){ return el && el.closest && el.closest("#drawer") ? drawerView() : reviewType(); }

// The record the window shows: a loaded one, or (7.23, INSP2) a route-only
// permit opened from Today's routes that no loaded list has.
function drawerRecord(id){
  if (_drawer.temp && _drawer.temp.record_id === id) return _drawer.temp;
  return STATE.byId && STATE.byId.get(id);
}

function openRouteOnlyDrawer(p, trigger){ openDrawer(p.record_id, trigger, p); }

// Open in Accela, Copy permit number and Copy address: the buttons at the top
// of every Full details window, beside its title. On a small or zoomed window they scroll away and the number
// and Close stay (styles.css).
function drawerActionsHtml(p, accela){
  return '<div class="dr-actions" data-record-id="' + esc(p.record_id) + '">' +
    (accela.url ? '<a class="pid dr-btn" href="' + esc(accela.url) + '" target="_blank" rel="noopener"' +
      ' title="Open this record in Accela">Open In Accela</a>' : '') +
    '<button type="button" class="pid-copy dr-btn">Copy ' + (reviewTypeDef(drawerView()).noun === "records" ? "Record" : "Permit") + ' Number</button>' +
    (p.address ? '<button type="button" class="addr dr-btn" data-copy="' + esc(p.address) + '" data-label="Copy Address">Copy Address</button>' : '') +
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
    var age = drawerAge(p, t, t.days, t.cat, t.sub, t.track), u = age.u;
    var whose = t.track === "itk" ? "Intake still open" :
      t.track === "iss" ? onlineAction(t) : drawerWhose(p, t);
    return '<tr' + (mine || picked ? ' class="rd-this' + (picked ? ' rd-pick' : '') + '"' : '') + ' data-track="' + esc(t.track) + '"' +
        (picked ? ' data-task-id="' + esc(t.id) + '"' : '') + '>' +
      '<th scope="row">' + esc(short && t.taskType || t.label) + (mine ? '<span class="visually-hidden"> (this view)</span>' : '') +
        (picked ? '<span class="rd-pick-note">Shown in the list</span>' : '') + '</th>' +
      '<td' + (t.track === "lu" && reviewFlagsExpected(t) ? ' title="' + esc(reviewFlagsText(t)) + '"' : '') + '>' + statusPillHtml(taskStatusText(t.track, t.status, t.sub, t.recordStatus), t.cat, t.sub, t.track) +
        ((t.track === "iss" || t.sub === INTAKE_LEFT_SUB) && t.status ? '<span class="rd-sub">Workflow Status: ' + esc(t.status) + '</span>' : '') +
        (whose ? '<span class="rd-sub">' + whose + '</span>' : '') + reviewFlagsHtml(t) + '</td>' +
      '<td data-label="Assigned To">' + reviewPersonHtml(t) + '</td>' +
      '<td data-label="Department">' + (t.dept ? esc(t.dept) : '<span class="kv-none">—</span>') + '</td>' +
      '<td data-label="Status Date">' + (t.date ? esc(fmtDate(t.date)) : '<span class="kv-none">—</span>') + '</td>' +
      // The count only, coloured by state (6.21, staff request); the words
      // ("Overdue · 196 business days") are in the hover text and read aloud.
      '<td data-label="Age"><span class="rd-age age ' + u.cls + '" title="' + esc(u.text + "\n" + age.limit) + '">' +
        (t.days === null || t.days === undefined ? '<span aria-hidden="true">\u2014</span>' : esc(String(t.days))) +
        '<span class="visually-hidden"> (' + esc(u.text) + ')</span></span></td>' +
      '<td class="rd-cmt" data-label="Latest Comment">' + (t.comments ? (t.track === "iss" || t.track === "itk" ? issuanceTextHtml(p, t.comments) : linkedTextHtml(t.comments, p.record_id)) : '<span class="kv-none">—</span>') + '</td>' +
    '</tr>';
  }).join("");
  return rows
    // This view's row is highlighted (rd-this); the words that said so
    // were removed in 6.21 (staff request) and remain for screen readers.
    ? '<div class="rd-wrap"><table class="rd-table"><thead><tr><th scope="col">Review</th><th scope="col">Status</th>' +
      '<th scope="col">Assigned To</th><th scope="col">Department</th><th scope="col">Status Date</th>' +
      '<th scope="col">Age</th><th scope="col">Latest Comment</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    : '<p class="rd-note">' + esc(noOpenTasksText(p)) + '</p>';   // D-68
}

// Who the stage is waiting on. "With the City" is left out: it is the normal
// case and the status says so.
var DRAWER_WHOSE = { applicant: "With the applicant", pickup: "Ready for the applicant", done: "This review is done" };

// Never "done" beside work that is still open: a record (an issued permit) is no
// review, and a review whose task Accela still has open says that instead. A
// Site Plan task's own flags are written out there (reviewFlagsHtml).
function drawerWhose(p, t){
  var owner = stageOwner(t.cat, t.sub, t.track);
  // Also at Permit Issuance, where every review reads "Ready for the applicant".
  if ((owner === "done" || owner === "pickup") && reviewTaskOpen(p, t)) return "Task still open in Accela";
  if (owner === "done" && !drawerTaskDone(p, t)) return "";
  // Never the applicant's turn while something still blocks the permit (D-97).
  var verdict = owner === "pickup" && issuanceVerdict(p);
  if (owner === "pickup" && !(verdict && verdict.sub === SUB_ISS_READY)) return "";
  return DRAWER_WHOSE[owner] || "";
}

// Does the live task list still have this review's task open, whatever its
// status says? Never for a track that carries its own flags.
function reviewTaskOpen(p, t){
  return !(REVIEW_TRACKS[t.track] || {}).taskList && liveTasksFor(p, t.id).some(function(x){ return x.complete !== true; });
}

// The age of task t in words and its limit, for its row and for the first line
// alike: an approved review that Accela still has open is not "Review done".
function drawerAge(p, t, days, cat, sub, track){
  var th = thresholdsFor(cat, sub, track);
  if (!t || !th.none || drawerTaskDone(p, t)) return {u: ageUrgency(days, th), limit: thresholdText(th)};
  return {u: ageUrgency(days, {warn: null, alert: null, track: track}), limit: reviewTaskOpen(p, t) ? "No limit applies: the review has its final status, but its task is still open in Accela." : thresholdText(th)};
}

// The assignment's own date, beside the name. The age counts from the date
// named under Age, never from this one.
function assignedSinceHtml(t){ return t.assignedDate ? ' <span class="kv-dept">since ' + esc(fmtDate(t.assignedDate)) + '</span>' : ''; }

// Who has the task. Site Plan and the live task list (assignment "known") say
// who it is assigned to; otherwise the report only knows the last person who
// acted, and the table says so instead of calling them the owner (roadmap A3).
// Other active instances of the same review (roadmap R10) are listed, never
// dropped, and the last actor is shown when that is not the assignee.
function reviewPersonHtml(t){
  // Intake is a record track (REVIEW_TRACKS.itk), but its task has an assignee.
  if ((REVIEW_TRACKS[t.track] || {}).kind === "record" && t.track !== "itk") return '<span class="kv-none">Not applicable</span>';
  var html;
  if (t.assignment === "conflict") {
    html = '<span class="kv-none">Check Assignment In Accela</span>' + (t.rev ? '<span class="rd-sub">Reported: ' + esc(t.rev) + assignedSinceHtml(t) + '</span>' : '');
  } else if (t.assignment === "unknown") {
    html = '<span class="kv-none">Not reported</span>' + (t.actionBy ? ' <span class="kv-dept">(last action by ' + esc(t.actionBy) + ')</span>' : '');
  } else {
    // 6.32 (staff request): with nobody assigned the last actor's name leads,
    // marked as the last action; "(from approval)" is no longer shown.
    if (!t.rev && t.actionBy) {
      html = esc(t.actionBy) + '<span class="rd-sub">Last action' + (t.actionDept ? ' (' + esc(t.actionDept) + ')' : '') +
        '; unassigned' + (t.assignedDate ? ' since ' + esc(fmtDate(t.assignedDate)) : '') + '</span>';
    } else {
      html = (t.rev ? esc(t.rev) : '<span class="kv-none">Unassigned</span>') +
        assignedSinceHtml(t);
    }
    if (t.rev && t.actionBy && t.actionBy !== t.rev) {
      html += '<span class="rd-sub">Last Action By ' + esc(t.actionBy) + (t.actionDept ? ' (' + esc(t.actionDept) + ')' : '') + '</span>';
    }
  }
  if (t.others && t.others.length) html += '<span class="rd-sub">Also active: ' + t.others.map(function(o){
    return (o.name ? esc(o.name) : 'Unassigned') + (o.date ? ' since ' + esc(fmtDate(o.date)) : '');
  }).join('; ') + '</span>';
  return html;
}

// Site Plan: the report's explicit workflow flags, which readiness relies on.
// "Active, not complete" on every open row said nothing, so the words show only
// when the flags disagree with the row's group (open or completed) or with its
// status. Otherwise they are the status cell's hover text and are read aloud,
// and every task's values are in the "Workflow values from Accela" fold.
function flagWord(known, value){ return known ? (value ? "Yes" : "No") : "Not reported"; }
function reviewFlagsText(t){
  return "Task Active: " + flagWord(t.activityKnown, t.active) + " \u00b7 complete: " + flagWord(t.completionKnown, t.complete);
}
function reviewFlagsExpected(t){
  if (!t.activityKnown || !t.completionKnown || t.active === t.complete) return false;
  var says = landUseStatusMeaning(collapse(t.status)).meaning;
  return !says || (says.cat === "done") === t.complete;
}
function reviewFlagsHtml(t){
  if (t.track !== "lu") return "";
  return reviewFlagsExpected(t) ? '<span class="visually-hidden"> ' + esc(reviewFlagsText(t)) + '</span>' :
    '<span class="rd-sub">' + esc(reviewFlagsText(t)) + '</span>';
}

// Every workflow task's own values as Accela has them, set-aside tasks too.
function workflowValues(p){
  var out = [];
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    var def = REVIEW_TRACKS[track];
    if (def.kind === "record" || (def.suppress && def.suppress(p))) return;
    if (def.taskList && def.present && !p[def.present]) return;
    if (def.taskList) { out = out.concat(def.taskList(p)); return; }
    tasksFor(p, track).forEach(function(t){
      // The review's report has no flags; the live task list has them, one row
      // for each time the task is open.
      var live = liveTasksFor(p, t.id);
      if (!live.length) out.push(t);
      live.forEach(function(x){
        out.push({label: t.label, status: x.status || t.status, active: x.active === true, activityKnown: x.active !== null,
          complete: x.complete === true, completionKnown: x.complete !== null});
      });
    });
  });
  return out;
}
function workflowValuesHtml(list){
  return '<div class="rd-wrap"><table class="rd-table"><thead><tr><th scope="col">Task</th><th scope="col">Workflow Status</th>' +
    '<th scope="col">Task Active</th><th scope="col">Complete</th></tr></thead><tbody>' + list.map(function(t){
      return '<tr><th scope="row">' + esc(t.label) + '</th><td data-label="Workflow Status">' + esc(clean(t.status) || "None") + '</td>' +
        '<td data-label="Task Active">' + flagWord(t.activityKnown, t.active) + '</td>' +
        '<td data-label="Complete">' + flagWord(t.completionKnown, t.complete) + '</td></tr>';
    }).join("") + '</tbody></table></div>';
}

// What sits beside the number in the window's title line: the address and the
// description (one line with the number, wrapping when long). Pure.
function drawerIdentHtml(p){
  return '<span class="dr-addr">' + (p.address ? esc(p.address.toUpperCase()) : '<span class="dr-muted">No address</span>') + '</span>' +
    (p.description ? '<span class="dr-desc">' + linkedTextHtml(p.description, p.record_id) + '</span>' : '');
}

// Is task t reported as finished (31-work-states.js)? Only such work is folded
// as completed; everything else, unknown included, stays in sight. A review is
// judged by its own status, also when it is filed under Permit Issuance, and
// not while the live task list still has its task open.
function drawerTaskDone(p, t){
  if ((REVIEW_TRACKS[t.track] || {}).taskList) return taskFinished(t);
  var cat = taskCategory(t.status, t.track)[0];
  return taskFinished(t, cat === null || cat === CAT_REV_DONE) && !reviewTaskOpen(p, t);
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
  return selectedTask(p, view.track) || tasks.filter(function(t){ return !drawerTaskDone(p, t); })[0] || tasks[0] || null;
}

function sameTask(a, b){ return !!a && !!b && a.track === b.track && a.id === b.id; }

function drawerSub(text){ return text ? '<span class="rd-sub">' + esc(text) + '</span>' : ''; }
// The same for what the issuance evidence says: its permit numbers are links.
function drawerIssuanceSub(p, text){ return text ? '<span class="rd-sub">' + issuanceTextHtml(p, text) + '</span>' : ''; }

// The status, in the list's own words; Accela's word under it when that differs.
function decisionStatusHtml(p, t, several){
  var shown = taskStatusText(t.track, t.status, t.sub, t.recordStatus);
  // A waiting certificate's status is a summary, with its task's own under it;
  // a ready one shows the task's own, with what it is ready for under it (7.79).
  var own = t.track === "cof" ? p.cof_item.coTask.status : clean(t.status);
  var raw = own && collapse(own) !== collapse(shown) ? "Workflow Status: " + own :
    t.track === "cof" && t.cat === CAT_READY && collapse(shown) !== "ready to issue" ? "Ready To Issue" : "";
  // Where the next cell says what else is needed (Permit Issuance, another
  // review), what this review itself has come to stays here.
  var owner = stageOwner(t.cat, t.sub, t.track);
  var whose = (REVIEW_TRACKS[t.track] || {}).kind !== "record" && t.track !== "iss" && (t.cat === CAT_READY || owner === "done") ? drawerWhose(p, t) : "";
  // The age counts from another date where no status is reported (Permit
  // Issuance); every other task's status date is beside its comment.
  var dated = t.track === "iss" && t.date && countFromIntake(t.status) ? "Status Date " + fmtDate(t.date) : "";
  return statusPillHtml(shown, t.cat, t.sub, t.track) + drawerSub(raw) + drawerSub(dated) + drawerSub(whose) + drawerSub(several ? "Shown in the list" : "") +
    drawerBalances(p, t).map(drawerSub).join("");
}

function drawerSourceName(id){ return (REPORT_SOURCES[id] || {}).label || id; }

// What is owed, in words. One amount is said once, and not here when the
// Permit Issuance sentence in sight already names it. Sources that differ are
// all named: neither is known to be the right one.
function drawerBalances(p, t){
  var track = t ? t.track : "", iss = (p.iss_tasks || [])[0], all = [];
  function add(id, n){ if (n !== null && n !== undefined && isFinite(n)) all.push({from: id, n: n}); }
  add(p.balance_from || "main", clean(p.balance_due) ? issuanceNumber(clean(p.balance_due).replace(/[$,\s]/g, "")) : null);
  if (iss) add("issuance", iss.evidence.balance);
  // A record's own balance alone is in its section, or on its row.
  if (p.has_isd && p.isd_item && (all.length || track === "isd")) add("issued", p.isd_item.balance);
  if (p.has_itk && p.itk_item && all.length) add("intake", p.itk_item.balance);
  function words(n){ return underOneCent(n) ? "Balance under $0.01" : n > 0 ? "Balance Due " + formatBalance(String(n)) : n < 0 ? "Credit balance " + issuanceMoney(n) : "Balance $0"; }
  if (all.some(function(x){ return x.n !== all[0].n; }))
    return all.map(function(x){ return words(x.n) + " (" + drawerSourceName(x.from) + ")"; });
  // As formatBalance reads it: an amount written another way is still shown.
  if (!all.length) return formatBalance(p.balance_due) ? ["Balance Due " + formatBalance(p.balance_due)] : [];
  var verdict = issuanceVerdict(p);
  return all[0].n > 0 && !underOneCent(all[0].n) && !(verdict && verdict.text.indexOf("Balance due " + issuanceMoney(all[0].n)) >= 0) ? [words(all[0].n)] : [];
}

// {label, html}: the next step in the words the page already uses and what holds
// it up; else the applicant or the other review this one waits on; else null.
function followUpNow(p, t){
  var f = drawerFinding(p, {track: ""}, t);
  return !!f && f.action === FOLLOW_UP_ACTION;
}
var DRAWER_WAITING = { applicant: "The applicant", pickup: "The applicant" };
function decisionNext(p, t){
  var verdict = issuanceVerdict(p), label = "Next Step", next, more = "";
  if (t.track === "iss") {
    next = onlineAction(t);
    more = drawerIssuanceSub(p, verdict && verdict.sub === SUB_ISS_READY ? verdict.text : t.comments);
    verdict = null;
  } else if (t.track === "itk") {
    next = onlineAction(t);
    more = drawerSub("Intake still open");
    verdict = null;                          // said as open work (drawerIssuanceHtml)
  } else if (verdict && t.cat === CAT_READY) {
    // The queue's own action when its evidence is here; the full sentence below.
    var iss = tasksFor(p, "iss")[0];
    if (iss) next = onlineAction(iss); else { next = verdict.text; verdict = null; }
  } else {
    var owner = stageOwner(t.cat, t.sub, t.track), wait = owner === "done" ? blockingReviews(p, t.track) : [];
    next = DRAWER_WAITING[owner] || (wait.length ? "Other review" : "");
    more = drawerSub(wait.join("; "));
    // The City's own work is not said to wait on the City (staff, 5.47).
    // An overdue applicant is staff work: the same words as the Action Center.
    // Like it, only while the review's report is current.
    if (owner === "applicant" && applicantLate(t) && followUpNow(p, t)) next = FOLLOW_UP_ACTION;
    else if (next) label = "Waiting On"; else if (!verdict) return null;
  }
  return {label: label, html: (next ? '<strong>' + esc(next) + '</strong>' : '') + more + (verdict ? drawerIssuanceSub(p, verdict.text) : '')};
}

// The agencies under LM Agency Verification not reported as complete, from the
// one readiness answer, so the number is always its total less its completed.
// rows: those among `tasks`. One that is set aside or inactive has no row.
function landRemaining(p, tasks){
  var ready = p.has_lu ? landReadinessFor(p) : {unfinished: [], total: 0}, all = ready.unfinished;
  return {all: all, total: ready.total, rows: tasks.filter(function(t){
    return t.track === "lu" && all.some(function(x){ return x.id === t.id; });
  })};
}

// What the age counts from. recordClock calls every task's date "the review's
// status date"; the records that are not reviews name their own.
function drawerClockBasis(p, t, clock){
  // The intake section below has the filing date.
  if (t && t.track === "itk" && !p.itk_item.requestFrom && clock.label.indexOf("Since filed") === 0) return "the date it was filed";
  var own = !t ? "" : t.track === "isd" ? "the issue date" : t.track === "iss" ? "the Permit Issuance status date" :
    t.track === "itk" ? "the " + (p.itk_item.requestFrom || "Intake status date") : "";
  var from = clock.from.replace(/,\s+\(/, " (");
  return own ? from.replace("the review's status date", own) : from;
}

// The clock the age is read from: this view's, or the led-with task's own.
function drawerClock(p, view, t){
  return recordClock(p, !t || view.track === t.track ? view.id : (REVIEW_TYPES.filter(function(x){ return x.track === t.track; })[0] || view).id);
}

// The Action Center's recommendation for the task the window leads with, so
// the two never say different things. Without a task (a Site Plan record listed
// for its LM workflow) the one for the record. Two records under one number
// concern all its tasks, though the engine says so only at the first.
function drawerFinding(p, view, t){
  var track = t ? t.track : "lu", of = view.track === track ? view : REVIEW_TYPES.filter(function(x){ return x.track === track; })[0];
  var all = !of ? [] : recordFindings(p, [of], intelContext(new Date(), STATE.reports || {})).filter(function(f){ return f.leads; });
  return all.filter(function(f){ return !t || f.task.id === t.id || f.action === INTEL_IDENTITY_ACTION; })[0] || null;
}

// "Where it stands": the same answers in the same places for every
// record; one that has nothing to say is left out.
function drawerDecisionHtml(p, view, t, tasks, lead){
  var cells = [], v = t && t.track === "cof" ? p.cof_item.verdict : null, own;
  function cell(label, html, cls){ cells.push('<div class="dd-cell' + (cls ? " " + cls : "") + '"><dt>' + esc(label) + '</dt><dd>' + html + '</dd></div>'); }
  if (t) cell(t.label, decisionStatusHtml(p, t, view.track === t.track && t.track !== "lu" &&
    tasks.filter(function(x){ return x.track === t.track; }).length > 1));
  else cell("Status", '<strong>' + (landUseUnnamedTask(p) ? "Incomplete" : "No Open Review") + '</strong>' + drawerBalances(p, null).map(drawerSub).join(""));
  if (v) {
    if (v.group === "waiting") cell("Still open (" + p.cof_item.openItems.length + ")", certificateListHtml("cof-open", p.cof_item.openItems), "dd-next");
    else cell("Next Step", v.group === "ready" ? '<strong>Confirm in Accela before issuing</strong>' :
      '<strong>' + esc(v.reason) + '</strong>' + drawerSub(certificateCleanupText(v)), "dd-next");
    var checks = p.cof_item.manualChecks;
    cell("Check By Hand" + (checks.length ? " (" + checks.length + ")" : ""), checks.length ? certificateListHtml("cof-flags", checks) :
      '<span class="dr-muted">Nothing flagged</span>', checks.length ? "dd-warn" : "");
  } else if (t && t.track === "isd") {
    var insp = issuedDecision(p.isd_item, STATE.today);
    // What its queue asks for, in the Action Center's words (FND-03).
    own = drawerFinding(p, view, t);
    if (own) cell("Next Step", '<strong>' + esc(own.action) + '</strong>', "dd-next");
    cell("Latest Inspection", insp.latest, "dd-next");
    cell("Next Inspection", insp.next);
  } else {
    var lm = landUseReadyHtml(p, true), left = landRemaining(p, tasks);
    var issuance = !t && issuanceVerdict(p), next = t && decisionNext(p, t), said = cells.length;
    // Two records under one number: which one it is comes before any other step.
    var clash = next && t.track !== "iss" && identityConflict(p) ? drawerFinding(p, view, t) : null;
    if (clash) next = {label: "Next Step", html: '<strong>' + esc(clash.action) + '</strong>'};
    // My work's sentence: under the next step, or beside the person without one.
    var mine = t && WORK.person ? drawerSub(workNext(p, workTasks(p), WORK.person)) : '';
    // A Site Plan record's next step is what its LM workflow says; where it
    // has no LM review, its own task's.
    // FND-03: first the step itself, in the Action Center's words, then how far
    // the agencies are.
    if (lm && (!t || t.track === "lu")) {
      own = drawerFinding(p, view, t);
      cell("Next Step", (own ? '<strong>' + esc(own.action) + '</strong>' : '') + lm + mine, "dd-next");
    }
    else if (lm) cell("Next Step", lm + (!next ? '' : next.label === "Next Step" ? next.html : '<div class="rd-sub">' + next.label + ': ' + next.html + '</div>') + mine, "dd-next");
    else if (next) cell(next.label, next.html + mine, "dd-next");
    else if (issuance) cell("Next Step", issuanceTextHtml(p, issuance.text), "dd-next");
    // The City's own open review: what the Action Center says to do (PI5).
    else if (t || view.track === "lu") {
      own = drawerFinding(p, view, t);
      if (own) cell("Next Step", '<strong>' + esc(own.action) + '</strong>' + mine, "dd-next");
    }
    if (cells.length > said) mine = '';
    var agencies = left.all.length && (lm || left.rows.length) && (!t || t.track === "lu");
    if (agencies) {
      // Their names stand in the table right below, unless one has no row there.
      cell("Agencies Remaining", '<strong>' + left.all.length + ' of ' + left.total + '</strong>' +
        (lead || left.rows.length < left.all.length ? drawerSub(left.all.map(landUseRemainingName).join(", ")) : '') + mine);
    }
    // Beside LM Agency Verification another task of the record has its own person.
    if (t && (!agencies || (t.track === "lu" && t.id !== landReadinessFor(p).parentId))) cell("Assigned To", (t.track === "itk" ? esc(t.rev || (taskOwner(t).state === "unassigned" ? "Unassigned" : "Not Reported")) + assignedSinceHtml(t) : reviewPersonHtml(t)) + drawerSub(t.dept) + (agencies ? '' : mine));
  }
  var clock = drawerClock(p, view, t), age = drawerAge(p, t, clock.days, clock.cat, clock.sub, t ? t.track : view.track), u = age.u;
  cell("Age", '<strong class="dd-age is-' + u.state + '" title="' + esc(age.limit) + '">' + esc(u.text) + '</strong>' +
    (clock.days === null ? drawerSub(v ? certificateStartNote(p.cof_item) : "") : drawerSub("Counted from " + drawerClockBasis(p, t, clock))));
  return '<dl class="dr-decision' + (cells.length < 4 ? ' is-short' : cells.length > 4 ? ' is-five' : '') + '" aria-label="Where this record stands"' + (t ? ' data-track="' + esc(t.track) + '" data-task-id="' + esc(t.id) + '"' : '') + '>' + cells.join("") + '</dl>';
}

// The record's few plain facts, on one quiet line. What the first line already
// says (balance, issuance) is not said again.
var DRAWER_DATES = { landuse: "opened", tasks: "earliest task date", intake: "filed" };
function drawerFactsHtml(p, view, lead, t){
  var start = p.from_task_list ? "earliest task date" : (view.startLabel || "intake");
  var startDate = view.track === "iss" ? issuanceStart(p) : p.intake_date;
  start = issuanceStartLabel(p, view.track, start);
  // These views' own start (issue, certificate) is the clock's, in the first
  // line; the record's other date is named for what it is, never "Issued".
  if (view.track === "isd" || view.track === "cof") start = DRAWER_DATES[p.intake_from] || "intake";
  // Said once: not when the age already counts from it, nor beside the intake
  // section when that has the same filing date. Two sources can give two dates:
  // then this one is kept, with the source that gave it.
  var clock = drawerClock(p, view, t), filed = p.has_itk && p.itk_item && p.itk_item.filed;
  var differs = !!filed && !!startDate && fmtDate(filed) !== fmtDate(startDate);
  var from = view.track === "iss" && !p.main_intake ? "issuance" : p.intake_from;
  var said = !differs && (lead && lead.id === "intake") ||
    (!differs && clock.days !== null && !!startDate && clock.label === "Since " + start + " " + fmtDate(startDate));
  // Record Progress, right above, already has this very step and date.
  said = said || !differs && !!startDate && recordProgress(p).some(function(s){
    return s.state === "done" && s.label.toLowerCase() === start.toLowerCase() && s.date && fmtDate(s.date) === fmtDate(startDate); });
  var facts = [
    said ? ["", ""] : [start.charAt(0).toUpperCase() + start.slice(1), startDate ? fmtDate(startDate) + (differs && from ? " (" + drawerSourceName(from) + ")" : "") : (p.intake_raw || "")],
    ['Record Type', p.lu_type || ""],
    ['Record Status', p.lu_record_status || ""],
    isLetterPermit(p.record_id) ? ['Zoning Letter', "Yes"] : ['Sign Permit', isSignPermit(p.record_id) ? "Yes" : ""],
    ['District Or Landmark', histGroupsFor(p).join(", ")],
    ['Other Historic Review', histContextText(p)]
  ].filter(function(f){ return f[1]; });
  return facts.length ? '<dl class="dr-facts" aria-label="Record Facts">' + facts.map(function(f){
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
  var own = reviewTypeDef(drawerView()).report || "main";
  var reads = [own].concat(reviewTypeDef(drawerView()).adds || [], reportCompanions(own), ((REPORT_SOURCES[own] || {}).contract || {}).depends || []);
  if (STATE.reports) viewCompleteness(drawerView(), STATE.reports, new Date()).forEach(function(x){
    if (x.state === "incomplete records") return;     // said on those records themselves
    if ((REPORT_SOURCES[x.id] || {}).saidInSection) return;   // its own section below says so
    if (reads.indexOf(x.id) >= 0 && !CONTACT_ANSWERS.some(function(a){ return a.id === x.id; })) out.push(x.detail);
  });
  return out.map(function(text){ return '<p>' + esc(text) + '</p>'; }).join("");
}
function syncDrawerWarnings(){
  var p = drawerIsOpen() && drawerRecord(_drawer.id), box = p && document.querySelector("#drawerBody .dr-warnings");
  if (!box) return;
  var html = drawerWarningsHtml(p);
  // Browsers serialize escaped quotes in text as literal quotes. Compare
  // parsed content so an unchanged warning is not announced every minute.
  if (box.innerHTML === html) return;
  var next = document.createElement("div");
  next.innerHTML = html;
  if (box.innerHTML !== next.innerHTML) box.innerHTML = html;
}

// Permit Issuance beside a record that is not a review (an issued permit, a
// certificate, an intake), whose first line has no room for it: one sentence.
function drawerIssuanceHtml(p){
  var verdict = issuanceVerdict(p);
  return verdict ? '<section class="dr-open" aria-label="Open work: Permit Issuance"><h3 class="dr-sec">Open Work: Permit Issuance</h3>' +
    '<p>' + issuanceTextHtml(p, verdict.text) + '</p></section>' : '';
}

// The current task's comment, then every other task still open: open agencies
// first on a Site Plan record. Completed ones are folded below (drawerHtml).
function drawerWorkHtml(p, rt, t, tasks){
  var open = tasks.filter(function(x){ return !drawerTaskDone(p, x); }), html = "";
  function table(title, list, short){
    return list.length ? '<section class="dr-reviews" aria-label="' + esc(title) + '"><h3 class="dr-sec">' + esc(title) + ' (' + list.length + ')</h3>' +
      reviewsTableHtml(p, rt, list, short) + '</section>' : '';
  }
  if (t && t.track === "lu") {
    var left = landRemaining(p, tasks), rest = open.filter(function(x){ return left.rows.indexOf(x) < 0; });
    // The picked task is in a table whatever its state, so its comment,
    // flags and dates are never out of sight.
    if (drawerTaskDone(p, t)) rest = [t].concat(rest);
    // The heading counts the rows; the first line has every remaining agency.
    return table("Open Agencies Under " + CONFIG.LAND_USE.AGENCY_PARENT_TASK, left.rows, true) + table(left.all.length ? "Other Open Tasks" : "Open Tasks", rest);
  }
  if (!t) return '<p class="rd-note">' + esc(noOpenTasksText(p)) + '</p>';   // D-68
  // Online Permits' comment is the list of what holds it up, said above.
  if (t.track !== "iss") html += '<section aria-label="Latest Comment"><h3 class="dr-sec">Latest Comment <span class="dr-sec-of">' + esc(t.label) +
    (t.date ? ", status date " + esc(fmtDate(t.date)) : "") + '</span></h3>' +
    (t.comments ? '<p class="dr-comment">' + (t.track === "itk" ? issuanceTextHtml(p, t.comments) : linkedTextHtml(t.comments, p.record_id)) + '</p>' : '<p class="rd-note">No comment reported.</p>') + '</section>';
  var others = open.filter(function(x){ return !sameTask(x, t); });
  // Its own row says it where Permit Issuance is a task here.
  if ((REVIEW_TRACKS[t.track] || {}).kind === "record" && !tasksFor(p, "iss").length) html += drawerIssuanceHtml(p);
  // The issuance answer can name open tasks that no loaded report has a row for,
  // or say that it does not know: then nothing here may say there are none.
  var elsewhere = (p.iss_tasks || []).some(function(x){ return x.evidence && x.evidence.otherOpenCount !== 0; });
  return html + (table("Other Open Work", others) || (elsewhere ? "" : '<p class="rd-note">No other open review is reported.</p>'));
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
  var done = lead ? [] : tasks.filter(function(x){ return !sameTask(x, t) && drawerTaskDone(p, x); });
  // "Not Required" and "Withdrawn" reviews are finished, not completed.
  var closed = done.some(function(x){ return !(REVIEW_TRACKS[x.track] || {}).taskList && taskCategory(x.status, x.track)[0] === null; });
  var values = lead ? [] : workflowValues(p);
  var team = lead || !WORK.person ? "" : drawerFoldHtml({id: "team", title: "Reported Team Reviews", count: workTasks(p).length,
    hint: "Who has each review, with yours marked", html: workContextHtml(p)});
  return '<div class="dr-record" data-record-id="' + esc(p.record_id) + '">' +
    drawerDecisionHtml(p, view, t, tasks, lead) +
    '<div class="dr-main">' +
      // 6.36: a view with a detailLead (Issued permits: Inspections) shows
      // that section here instead of the reviews and the team block (staff
      // request: an issued permit has no reviews left to work).
      '<div class="dr-work">' + (lead ? (lead.leadNote ? lead.leadNote(p) : "") + detailSectionHtml(lead, p, "dr-extra dr-reviews dr-lead", true) + drawerIssuanceHtml(p) : drawerWorkHtml(p, rt, t, tasks)) + '</div>' +
      '<section class="dr-side" aria-label="Contacts And Email">' +
        '<div class="dr-warnings" role="status">' + drawerWarningsHtml(p) + '</div>' +
        '<h3 class="dr-sec">Contacts And Email</h3>' +
        '<div class="cpanel dr-contacts">' + renderContactPanel(p, contacts, designers, "-drawer") +
          '<button class="emailsel" type="button">Create Email</button></div>' +
      '</section>' +
      '<div class="dr-below">' +
        sections.filter(function(s){ return !s.fold; }).map(function(s){ return detailSectionHtml(s, p, "dr-extra"); }).join("") +
        drawerFactsHtml(p, view, lead, t) +
        (done.length ? drawerFoldHtml({id: "done", title: closed ? "Completed Or Closed Reviews" : "Completed Reviews", count: done.length,
          hint: done.map(function(x){ return x.taskType && x.track === "lu" ? x.taskType : x.label; }).join(", "), html: reviewsTableHtml(p, rt, done)}) : '') +
        (values.length ? drawerFoldHtml({id: "values", title: "Workflow Values From Accela", count: values.length,
          hint: "Status, active and complete, as reported", html: workflowValuesHtml(values)}) : '') +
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

function openDrawer(recordId, trigger, temp, view){
  if (_drawer.id !== null && (_drawer.id !== recordId || !!temp !== !!_drawer.temp)) markDrawerRow(_drawer.id, false);
  _drawer.temp = temp || null;
  _drawer.view = view || "";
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
  drawerScrollTo(0);
  document.getElementById("drawerBackdrop").classList.remove("hidden");
  document.body.classList.add("drawer-modal");             // the page behind does not scroll
  syncDrawerInert();
  if (!_drawer.temp) markDrawerRow(recordId, true);
  document.getElementById("drawerTitle").focus();
}

// The body scrolls under the head; on a small or zoomed window the whole
// window does, so that the head does not take the room (styles.css).
function drawerScrollTo(y){
  document.getElementById("drawer").scrollTop = y;
  document.getElementById("drawerBody").scrollTop = y;
}

function fillDrawer(){
  var p = drawerRecord(_drawer.id);
  var body = document.getElementById("drawerBody");
  var drawer = document.getElementById("drawer");
  var same = body.querySelector('.dr-record[data-record-id="' + cssEscape(_drawer.id) + '"]');
  var oldPanel = same && same.querySelector(".cpanel");
  var choices = oldPanel && contactChoices(oldPanel), scroll = same ? drawer.scrollTop || body.scrollTop : 0;
  var actions = document.getElementById("drawerActions");
  var hadFocus = [body, actions, document.getElementById("drawerTitle"), document.getElementById("drawerIdent")].some(function(e){
    return e !== document.activeElement && e.contains(document.activeElement); });
  var opened = same ? Array.from(body.querySelectorAll(".dr-fold[open]")).map(function(d){ return d.getAttribute("data-fold"); }) : [];
  var selector = same && hadFocus && recordControlSelector(document.activeElement);
  // A land use record, or one opened from a view of "records" (the intake
  // queues), is a "record": it is not a permit yet.
  var luOnly = p && p.has_lu && !p.has_plan && !p.has_zon && !p.has_hist;
  var asRecord = luOnly || reviewTypeDef(drawerView()).noun === "records";
  // The number reads on its own; "Permit" / "Record" is there for screen readers.
  document.getElementById("drawerTitle").innerHTML = '<span class="visually-hidden">' + (asRecord ? "Record " : "Permit ") +
    // Not a Tab stop: Open in Accela, the next control, does the same.
    '</span>' + permitNumberHtml(_drawer.id, p).replace('<a class="pid"', '<a class="pid" tabindex="-1"');
  document.getElementById("drawerIdent").innerHTML = p ? drawerIdentHtml(p) : "";
  actions.innerHTML = p ? drawerActionsHtml(p, accelaLinkFor(p)) : "";
  body.innerHTML = p ? (p.route_only ? routeOnlyDrawerHtml(p) : drawerHtml(p, drawerView()))
    // A record a refresh removed shows only that it is gone: nothing of
    // another record, and nothing kept from before (plan R3, 7.10).
    : '<p class="dr-muted dr-gone">This ' + (asRecord ? "record" : "permit") + ' is no longer in the report.</p>';
  // A refresh keeps open what was opened, for this record only.
  body.querySelectorAll(".dr-fold").forEach(function(d){ d.open = opened.indexOf(d.getAttribute("data-fold")) >= 0; });
  hydrateScopedSections(body);
  noteTemplateRoot(body);
  syncTemplateChoices(drawerView(), true, body);
  var panel = body.querySelector(".cpanel");
  if (panel && choices) restoreContactChoices(panel, choices);
  if (hadFocus) {
    var target = selector && drawer.querySelector(selector);
    if (target && !target.disabled && target.getClientRects().length) target.focus({preventScroll: true});
    else document.getElementById("drawerTitle").focus();
  }
  drawerScrollTo(scroll);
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
  _drawer.view = "";
  var target = _drawer.returnTo;
  if ((!target || !target.isConnected) && _drawer.workReturn) target = document.querySelector('#workBody [data-work-record="' + cssEscape(id) + '"] [data-work-act="details"]');
  if (!target || !target.isConnected) target = document.querySelector('.rec[data-record-id="' + cssEscape(id) + '"] .details-btn');
  if ((!target || !target.isConnected || !target.getClientRects().length) && actionsOpen())
    target = document.querySelector('#actBody [data-act-key="d:' + cssEscape(id) + '"]') || document.getElementById("actSearch");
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
  if (ev.key === "Tab") trapTab(ev, document.getElementById("drawer"), 'button:not(:disabled), a[href]:not([tabindex="-1"]), input:not(:disabled), summary, .rd-wrap, [tabindex="0"]');
}

// Keep Tab and Shift+Tab inside a modal window: past the last visible
// control back to the first, and the other way round.
function trapTab(ev, container, selector){
  var nodes = Array.prototype.slice.call(container.querySelectorAll(selector))
    // What a closed section holds is not on the screen, though it may have a size.
    // A table is a Tab stop only while it is too wide and scrolls.
    .filter(function(el){ return el.getClientRects().length > 0 && !el.closest("details:not([open]) > :not(summary)") &&
      (!el.classList.contains("rd-wrap") || el.scrollWidth > el.clientWidth); });
  if (!nodes.length) { ev.preventDefault(); return; }
  var active = document.activeElement, index = nodes.indexOf(active);
  // The browser also stops on things not in this list: a table too wide for
  // the window scrolls, and Chrome and Edge let Tab focus it. From there the
  // next control is the browser's to find; going back to the first one put
  // the contacts and Create email out of Tab's reach.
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
