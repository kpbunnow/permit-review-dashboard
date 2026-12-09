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
// focus returns to the button that opened it. On a wide screen the reviews sit
// side by side with contacts on the right; on a narrow one everything stacks.
// (Internal names still say "drawer"; it began as a side drawer.)
//
// The actions inside reuse the row's own handlers (recordClick): the Accela
// link opens the one shared Accela window and copies the number, copy
// buttons flash "Copied!", and "Generate Template" offers only the selected
// view's templates, exactly as in the row's Contact panel.
var _drawer = {id: null, modal: true, returnTo: null};

// ----------------------------------------------------------------------------
// Full details in the card (5.97). Staff chose to see only the selected
// view's task on each card, with every other review one click away inside the
// card: "Full details" now opens an "All reviews on this permit" table under
// the card, and its "Open in window" button opens the full window above
// (contacts, facts, templates), which staff asked to keep. Built only when
// opened; remembered by permit number so a refresh brings it back open.
var _inlineDetails = {};

// Every review task on permit p, this view's first, one row each. Pure:
// reads only p, STATE.today (through tasksFor) and config.
function inlineDetailsHtml(p, rt){
  var view = reviewTypeDef(rt) || REVIEW_TYPES[0];
  var tasks = [];
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    var def = REVIEW_TRACKS[track];
    if (def.suppress && def.suppress(p)) return;
    tasksFor(p, track).forEach(function(t){ tasks.push(t); });
  });
  var ours = tasks.filter(function(t){ return t.track === view.track; });
  tasks = ours.concat(tasks.filter(function(t){ return t.track !== view.track; }));
  var rows = tasks.map(function(t){
    var mine = t.track === view.track;
    var person = (REVIEW_TRACKS[t.track] || {}).kind === "record" ? '<span class="kv-none">Not applicable</span>' : t.assignment === "unknown"
      ? '<span class="kv-none">Not reported</span>' + (t.actionBy ? ' <span class="kv-dept">(last action by ' + esc(t.actionBy) + ')</span>' : '')
      : (t.rev ? esc(t.rev) + (t.assignment === "approval" ? ' <span class="kv-dept">(from approval)</span>' : '') : '<span class="kv-none">Not Yet Assigned</span>');
    if (t.others && t.others.length) person += ' <span class="kv-dept">· Also active: ' + t.others.map(function(o){
      return (o.name ? esc(o.name) : 'Not Yet Assigned') + (o.basis === "approval" ? ' (from approval)' : '') + (o.date ? ' since ' + esc(fmtDate(o.date)) : '');
    }).join('; ') + '</span>';
    return '<tr' + (mine ? ' class="rd-this"' : '') + '>' +
      '<th scope="row">' + esc(t.label) + (mine ? ' <span class="rd-tag">this view</span>' : '') + '</th>' +
      '<td>' + statusPillHtml(taskStatusText(t.track, t.status), t.cat, t.sub, t.track) + '</td>' +
      '<td>' + person + '</td>' +
      '<td>' + (t.dept ? esc(t.dept) : '<span class="kv-none">—</span>') + '</td>' +
      '<td>' + (t.date ? esc(fmtDate(t.date)) : '<span class="kv-none">—</span>') + '</td>' +
      '<td class="rd-cmt">' + (t.comments ? esc(t.comments) : '<span class="kv-none">—</span>') + '</td>' +
    '</tr>';
  }).join("");
  return '<div class="rd-head"><h3 class="rd-title">All reviews on this permit</h3>' +
      '<button class="drawer-btn" type="button" aria-haspopup="dialog" aria-controls="drawer" aria-expanded="false"' +
        ' aria-label="Open full details window for ' + esc(p.record_id) + '">Open in window</button></div>' +
    (rows
      ? '<p class="rd-note">This view’s review is marked. The window adds contacts, permit facts and email templates.</p>' +
        '<div class="rd-wrap"><table class="rd-table"><thead><tr><th scope="col">Review</th><th scope="col">Status</th>' +
        '<th scope="col">Assigned to</th><th scope="col">Department</th><th scope="col">Status date</th>' +
        '<th scope="col">Latest comment</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="rd-note">No open review tasks.</p>') + detailSectionsHtml(p);
}

function toggleInlineDetails(rec, btn){
  var id = rec.getAttribute("data-record-id");
  var panel = rec.querySelector(".rec-details");
  var open = btn.getAttribute("aria-expanded") !== "true";
  var p = STATE.byId && STATE.byId.get(id);
  if (open && !p) return;
  if (open) { _inlineDetails[id] = true; panel.innerHTML = inlineDetailsHtml(p, reviewType()); hydrateScopedSections(panel); }
  else { delete _inlineDetails[id]; panel.innerHTML = ""; }
  panel.classList.toggle("hidden", !open);
  btn.setAttribute("aria-expanded", open ? "true" : "false");
}

// Switching views changes which review is "this view": redraw open panels.
function refreshInlineDetails(rt){
  document.querySelectorAll(".rec .rec-details:not(.hidden)").forEach(function(panel){
    var p = STATE.byId && STATE.byId.get(panel.closest(".rec").getAttribute("data-record-id"));
    if (p) { panel.innerHTML = inlineDetailsHtml(p, rt); hydrateScopedSections(panel); }
  });
}

// One task, as a card of plain facts. Text is escaped here, once.
function drawerTaskHtml(task){
  var th = thresholdsFor(task.cat, task.sub, task.track);
  var u = ageUrgency(task.days, th);
  var whose = DRAWER_WHOSE[stageOwner(task.cat, task.sub, task.track)] || "";
  // The age badge carries the limit in its tooltip; the long "Clock" sentence
  // that used to sit here was dropped at staff request as noise.
  return '<section class="dr-task" data-track="' + esc(task.track) + '">' +
    '<h3 class="dr-task-h">' + esc(task.label) + '</h3>' +
    '<p class="dr-age age ' + u.cls + '" title="' + esc(thresholdText(th)) + '">' +
      (u.icon ? '<span class="age-ic" aria-hidden="true">' + u.icon + '</span>' : '') +
      '<span class="age-t">' + esc(u.text) + '</span></p>' +
    '<dl class="dr-kv">' +
      '<dt>Stage</dt><dd>' + esc(stageLabel(task.cat, task.sub)) + (whose ? ' <span class="dr-muted">(' + whose + ')</span>' : '') + '</dd>' +
      '<dt>Status</dt><dd>' + esc(taskStatusText(task.track, task.status)) + '</dd>' +
      drawerPersonHtml(task) + drawerFlagsHtml(task) +
      '<dt>Status date</dt><dd>' + (task.date ? esc(fmtDate(task.date)) : '<span class="dr-muted">None in the report</span>') + '</dd>' +
    '</dl>' +
    (task.comments ? '<div class="dr-comments"><span class="dr-label">Comments</span><p>' + esc(task.comments) + '</p></div>' : '') +
  '</section>';
}

// Who the stage is waiting on. "With the City" is left out: it is the normal
// case and the stage says so.
var DRAWER_WHOSE = { applicant: "With the applicant", pickup: "Ready for the applicant", done: "This review is done" };

// Who has the task. Land Use and the live task list (assignment "known") say
// "Assigned to"; otherwise the report only knows the last person who acted,
// and the window says so instead of calling them the owner (roadmap A3).
function drawerPersonHtml(task){
  if ((REVIEW_TRACKS[task.track] || {}).kind === "record") return "";
  if (task.assignment === "unknown") {
    return '<dt>Assigned to</dt><dd><span class="dr-muted">Current assignment not reported</span></dd>' +
      '<dt>Last action by</dt><dd>' + (task.actionBy ? esc(task.actionBy) : '<span class="dr-muted">None reported</span>') + '</dd>';
  }
  var label = task.assignment === "approval" ? "Assigned from approval" : (task.assignment === "known" ? "Assigned to" : "Reviewer");
  return '<dt>' + label + '</dt><dd>' + (task.rev ? esc(task.rev) : '<span class="dr-muted">Not Yet Assigned</span>') +
    (task.assignment === "known" && task.dept ? ' <span class="dr-muted">(' + esc(task.dept) + ')</span>' : '') +
    (task.assignedDate ? ' <span class="dr-muted">since ' + esc(fmtDate(task.assignedDate)) + '</span>' : '') + '</dd>' +
    drawerOthersHtml(task) + drawerLastActionHtml(task);
}

// Other active instances of the same review (roadmap R10): the row shows the
// most recently assigned one; the rest are listed here, never dropped.
function drawerOthersHtml(task){
  if (!task.others || !task.others.length) return "";
  return '<dt>Also active</dt><dd>' + task.others.map(function(o){
    return (o.name ? esc(o.name) : '<span class="dr-muted">Not Yet Assigned</span>') +
      (o.basis === "approval" ? ' <span class="dr-muted">(from approval)</span>' : '') +
      (o.date ? ' <span class="dr-muted">since ' + esc(fmtDate(o.date)) + '</span>' : '');
  }).join('; ') + '</dd>';
}

// The last person to act, when that is not the assignee (a previous actor is
// history, not the current assignment).
function drawerLastActionHtml(task){
  if (!task.actionBy || task.actionBy === task.rev) return "";
  return '<dt>Last action by</dt><dd>' + esc(task.actionBy) + (task.actionDept ? ' (' + esc(task.actionDept) + ')' : '') + '</dd>';
}

// Land Use: the report's explicit workflow flags, which readiness relies on.
function drawerFlagsHtml(task){
  if (task.track !== "lu") return "";
  function flag(known, value){ return known ? (value ? "Yes" : "No") : "Not reported"; }
  return '<dt>Task active</dt><dd>' + flag(task.activityKnown, task.active) +
    '</dd><dt>Task complete</dt><dd>' + flag(task.completionKnown, task.complete) + '</dd>';
}

// What sits beside the number in the window's title line: the address and the
// description (one line with the number, wrapping when long). Pure.
function drawerIdentHtml(p){
  return '<span class="dr-addr">' + (p.address ? esc(p.address) : '<span class="dr-muted">No address</span>') + '</span>' +
    (p.description ? '<span class="dr-desc">' + esc(p.description) + '</span>' : '');
}

// The whole window body for permit p, with the selected view's review first:
// a band of facts and actions across the top, then the reviews (side by side
// where there is room) and the contacts column.
// Pure: reads only p, STATE.today (through reviewTasks) and config.
function drawerHtml(p, rt){
  var view = reviewTypeDef(rt) || REVIEW_TYPES[0];
  var tracks = Object.keys(REVIEW_TRACKS);
  tracks.sort(function(a, b){ return (a === view.track ? 0 : 1) - (b === view.track ? 0 : 1); });
  var tasks = [];
  tracks.forEach(function(track){ tasks = tasks.concat(tasksFor(p, track)); });
  var accela = accelaLinkFor(p);
  var contacts = Object.values(p.contacts || {}), designers = Object.values(p.designers || {});
  var groups = histGroupsFor(p);
  var balance = formatBalance(p.balance_due);
  var start = view.startLabel || "intake";
  var issuance = issuanceVerdict(p);
  var facts = [
    [start.charAt(0).toUpperCase() + start.slice(1), p.intake_date ? fmtDate(p.intake_date) : (p.intake_raw || "")],
    ['Record type', p.lu_type || ""],
    ['Record status', p.lu_record_status || ""],
    ['Balance due', balance || ""],
    ['Sign permit', isSignPermit(p.record_id) ? "Yes" : ""],
    ['Permit Issuance', issuance ? issuance.text : ""],
    ['District or landmark', groups.join(", ")],
    ['Other Historic review', histContextText(p)],
    ['Record identity', identityConflictText(p)]
  ].filter(function(f){ return f[1]; });
  return '<div class="dr-record" data-record-id="' + esc(p.record_id) + '">' +
    workContextHtml(p) + landUseReadyHtml(p, true) + '<div class="dr-top">' +

      '<div class="dr-actions">' +
        (accela.url ? '<a class="pid dr-btn" href="' + esc(accela.url) + '" target="_blank" rel="noopener"' +
          ' title="Open this record in Accela (also copies the permit number)">Open in Accela</a>' : '') +
        '<button type="button" class="pid-copy dr-btn">Copy Permit Number</button>' +
        (p.address ? '<button type="button" class="addr dr-btn" data-copy="' + esc(p.address) + '" data-label="Copy address">Copy address</button>' : '') +
      '</div>' +
      (facts.length ? '<dl class="dr-facts">' + facts.map(function(f){
        return '<div class="dr-fact"><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
      }).join("") + '</dl>' : '') +
    '</div>' +
    '<div class="dr-main">' +
      '<section class="dr-reviews" aria-label="Reviews">' +
        '<h3 class="dr-sec">Reviews</h3>' +
        (tasks.length ? '<div class="dr-grid">' + tasks.map(drawerTaskHtml).join("") + '</div>'
          : '<p class="dr-muted">No open review tasks.</p>') +
      '</section>' +
      '<section class="dr-side" aria-label="Contacts and email">' +
        '<h3 class="dr-sec">Contacts and email</h3>' +
        '<div class="cpanel dr-contacts">' + renderContactPanel(p, contacts, designers, "-drawer") +
          '<button class="emailsel" type="button">Generate Template</button></div>' +
      '</section>' +
    '</div>' +
    detailSectionsHtml(p) +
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

function openDrawer(recordId, trigger){
  var p = STATE.byId && STATE.byId.get(recordId);
  if (!p) return;
  var drawer = document.getElementById("drawer");
  if (_drawer.id !== null && _drawer.id !== recordId) markDrawerRow(_drawer.id, false);
  _drawer.workReturn = trigger && trigger.closest("#workBody") ? {id:recordId,y:window.scrollY} : null;
  _drawer.id = recordId;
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
  markDrawerRow(recordId, true);
  document.getElementById("drawerTitle").focus();
}

function fillDrawer(){
  var p = STATE.byId && STATE.byId.get(_drawer.id);
  var body = document.getElementById("drawerBody");
  var hadFocus = body.contains(document.activeElement);
  // A land use record is a "record" (it is not a permit yet).
  var luOnly = p && p.has_lu && !p.has_plan && !p.has_zon && !p.has_hist;
  // The number reads on its own; "Permit" / "Record" is there for screen readers.
  document.getElementById("drawerTitle").innerHTML = '<span class="visually-hidden">' + (luOnly ? "Record " : "Permit ") +
    '</span>' + esc(_drawer.id);
  document.getElementById("drawerIdent").innerHTML = p ? drawerIdentHtml(p) : "";
  body.innerHTML = p ? drawerHtml(p, reviewType())
    : '<p class="dr-muted">This permit is no longer in the report.</p>';
  hydrateScopedSections(body);
  syncTemplateChoices(reviewType(), true);
  if (hadFocus) document.getElementById("drawerTitle").focus();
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
  syncDrawerInert();
  markDrawerRow(id, false);
  var target = _drawer.returnTo;
  if ((!target || !target.isConnected) && _drawer.workReturn) target = document.querySelector('#workBody [data-work-record="' + cssEscape(id) + '"] [data-work-act="details"]');
  if (!target || !target.isConnected) target = document.querySelector('.rec[data-record-id="' + cssEscape(id) + '"] .drawer-btn');
  if (!target || !target.isConnected) target = document.querySelector('.rec[data-record-id="' + cssEscape(id) + '"] .details-btn');
  if (!target || target.getClientRects().length === 0) target = document.getElementById("q");
  _drawer.returnTo = null;
  target.focus({preventScroll:!!_drawer.workReturn});
  if (_drawer.workReturn) window.scrollTo(0,_drawer.workReturn.y);
  _drawer.workReturn = null;
}

function markDrawerRow(id, open){
  var btn = document.querySelector('.rec[data-record-id="' + cssEscape(id) + '"] .drawer-btn');
  if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  if (btn) btn.closest(".rec").classList.toggle("is-drawer", open);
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
    // A copy menu or template list open inside? Escape still closes the
    // window: there is nothing nested here that Escape should close first.
    ev.preventDefault(); closeDrawer(); return;
  }
  if (ev.key !== "Tab") return;
  var nodes = Array.prototype.slice.call(document.getElementById("drawer")
    .querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]'))
    .filter(function(el){ return el.getClientRects().length > 0; });
  if (!nodes.length) { ev.preventDefault(); return; }
  var index = nodes.indexOf(document.activeElement);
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
  drawer.addEventListener("keydown", drawerKeydown);
  document.getElementById("drawerClose").addEventListener("click", closeDrawer);
  document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);
  document.getElementById("list").addEventListener("click", function(ev){
    var det = ev.target.closest(".details-btn");
    if (det) { toggleInlineDetails(det.closest(".rec"), det); return; }
    var btn = ev.target.closest(".drawer-btn");
    if (!btn) return;
    var id = btn.closest(".rec").getAttribute("data-record-id");
    openDrawer(id, btn);
  });
}
