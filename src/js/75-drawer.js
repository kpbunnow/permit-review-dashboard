// ============================================================================
// PERMIT DETAIL DRAWER
// ============================================================================
// Everything about one permit in one place: every open review task in every
// department (stage, reviewer, age and the limit that applies, which date
// starts the clock, comments), the permit's facts, and its contacts with the
// email templates. Built only when opened, so the list stays as light as
// before, and rebuilt when the data refreshes.
//
// Wide windows: a panel beside the list that does NOT block it - the list
// stays usable, and another permit's "Full details" swaps the content.
// Narrow windows: it covers the page, so it is modal - the rest of the page
// is inert and Tab stays inside. Either way Escape or the close button shuts
// it and focus returns to the button that opened it.
//
// The actions inside reuse the row's own handlers (recordClick): the Accela
// link opens the one shared Accela window and copies the number, copy
// buttons flash "Copied!", and "Generate Template" offers only the selected
// view's templates, exactly as in the row's Contact panel.
var DRAWER_MODAL_QUERY = "(max-width: 899px)";
var _drawer = {id: null, modal: false, returnTo: null};

// One task, as a block of plain facts. Text is escaped here, once.
function drawerTaskHtml(task){
  var th = thresholdsFor(task.cat, task.sub, task.track);
  var u = ageUrgency(task.days, th);
  var fromIntake = countFromIntake(task.status) || !task.date;
  var owner = stageOwner(task.cat, task.sub, task.track);
  var whose = owner === "ours" ? "With the City" : owner === "applicant" ? "With the applicant" :
    owner === "pickup" ? "Ready for the applicant" : owner === "done" ? "This review is done" : "";
  return '<section class="dr-task" data-track="' + esc(task.track) + '">' +
    '<h3 class="dr-task-h">' + esc(task.label) + '</h3>' +
    '<p class="dr-age age ' + u.cls + '">' +
      (u.icon ? '<span class="age-ic" aria-hidden="true">' + u.icon + '</span>' : '') +
      '<span class="age-t">' + esc(u.text) + '</span></p>' +
    '<dl class="dr-kv">' +
      '<dt>Stage</dt><dd>' + esc(stageLabel(task.cat, task.sub)) + (whose ? ' <span class="dr-muted">(' + whose + ')</span>' : '') + '</dd>' +
      '<dt>Status</dt><dd>' + esc(statusDisplay(task.status) || "Application In Line") + '</dd>' +
      '<dt>Reviewer</dt><dd>' + (task.rev ? esc(task.rev) : '<span class="dr-muted">Waiting To Be Assigned</span>') + '</dd>' +
      '<dt>Status date</dt><dd>' + (task.date ? esc(fmtDate(task.date)) : '<span class="dr-muted">None in the report</span>') + '</dd>' +
      '<dt>Clock</dt><dd>' + (fromIntake ? "Counts from intake" : "Counts from the status date") + '. ' + esc(thresholdText(th)) + '</dd>' +
    '</dl>' +
    (task.comments ? '<div class="dr-comments"><span class="dr-label">Comments</span><p>' + esc(task.comments) + '</p></div>' : '') +
  '</section>';
}

// The whole drawer body for permit p, with the selected view's review first.
// Pure: reads only p, STATE.today (through reviewTasks) and config.
function drawerHtml(p, rt){
  var view = reviewTypeDef(rt) || REVIEW_TYPES[0];
  var tracks = Object.keys(REVIEW_TRACKS);
  tracks.sort(function(a, b){ return (a === view.track ? 0 : 1) - (b === view.track ? 0 : 1); });
  var tasks = [];
  tracks.forEach(function(track){ tasks = tasks.concat(reviewTasks(p, track)); });
  var accela = accelaLinkFor(p);
  var contacts = Object.values(p.contacts || {}), designers = Object.values(p.designers || {});
  var groups = histGroupsFor(p);
  var balance = formatBalance(p.balance_due);
  var facts = [
    ['Intake', p.intake_date ? fmtDate(p.intake_date) : (p.intake_raw || "")],
    ['Balance due', balance || ""],
    ['Sign permit', isSignPermit(p.record_id) ? "Yes" : ""],
    ['Permit Issuance', p.ready ? "Ready to issue" : ""],
    ['District or landmark', groups.join(", ")]
  ].filter(function(f){ return f[1]; });
  return '<div class="dr-record" data-record-id="' + esc(p.record_id) + '">' +
    '<p class="dr-addr">' + (p.address ? esc(p.address) : '<span class="dr-muted">No address</span>') + '</p>' +
    (p.description ? '<p class="dr-desc">' + esc(p.description) + '</p>' : '') +
    '<div class="dr-actions">' +
      (accela.url ? '<a class="pid dr-btn" href="' + esc(accela.url) + '" target="_blank" rel="noopener"' +
        ' title="Open this record in Accela (also copies the permit number)">Open in Accela</a>' : '') +
      '<button type="button" class="pid-copy dr-btn">Copy Permit Number</button>' +
      (p.address ? '<button type="button" class="addr dr-btn" data-copy="' + esc(p.address) + '">Copy address</button>' : '') +
    '</div>' +
    (facts.length ? '<dl class="dr-kv dr-facts">' + facts.map(function(f){
      return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>';
    }).join("") + '</dl>' : '') +
    '<h3 class="dr-sec">Reviews</h3>' +
    (tasks.length ? tasks.map(drawerTaskHtml).join("") : '<p class="dr-muted">No open review tasks.</p>') +
    '<h3 class="dr-sec">Contacts and email</h3>' +
    '<div class="cpanel dr-contacts">' + renderContactPanel(p, contacts, designers, "-drawer") +
      '<button class="emailsel" type="button">Generate Template</button></div>' +
  '</div>';
}

function drawerIsOpen(){ return _drawer.id !== null; }

function openDrawer(recordId, trigger){
  var p = STATE.byId && STATE.byId.get(recordId);
  if (!p) return;
  var drawer = document.getElementById("drawer");
  var changedRecord = _drawer.id !== recordId;
  if (_drawer.id !== null && changedRecord) markDrawerRow(_drawer.id, false);
  _drawer.id = recordId;
  // Remember where to come back to: the "Full details" button, found again by
  // permit number on close in case a refresh rebuilt the list meanwhile.
  _drawer.returnTo = trigger || document.activeElement;
  _drawer.modal = !!(window.matchMedia && window.matchMedia(DRAWER_MODAL_QUERY).matches);
  fillDrawer();
  if (changedRecord) document.getElementById("drawerBody").scrollTop = 0;
  drawer.classList.remove("hidden");
  drawer.setAttribute("aria-modal", _drawer.modal ? "true" : "false");
  document.getElementById("drawerBackdrop").classList.toggle("hidden", !_drawer.modal);
  document.body.classList.toggle("drawer-open", !_drawer.modal);
  document.body.classList.toggle("drawer-modal", _drawer.modal);
  syncDrawerInert();
  markDrawerRow(recordId, true);
  if (!_drawer.modal) { _fitCache = {}; fitTrackColumns(); }   // the list just got narrower
  document.getElementById("drawerTitle").focus();
}

function fillDrawer(){
  var p = STATE.byId && STATE.byId.get(_drawer.id);
  var body = document.getElementById("drawerBody");
  var hadFocus = body.contains(document.activeElement);
  document.getElementById("drawerTitle").textContent = "Permit " + _drawer.id;
  body.innerHTML = p ? drawerHtml(p, reviewType())
    : '<p class="dr-muted">This permit is no longer in the report.</p>';
  syncTemplateChoices(reviewType(), true);
  if (hadFocus) document.getElementById("drawerTitle").focus();
}

function closeDrawer(){
  if (_drawer.id === null) return;
  var id = _drawer.id, wasModal = _drawer.modal;
  _drawer.id = null;
  document.getElementById("drawer").classList.add("hidden");
  document.getElementById("drawerBackdrop").classList.add("hidden");
  document.body.classList.remove("drawer-open", "drawer-modal");
  document.getElementById("drawerBody").innerHTML = "";
  syncDrawerInert();
  markDrawerRow(id, false);
  if (!wasModal) { _fitCache = {}; fitTrackColumns(); }
  var target = _drawer.returnTo;
  if (!target || !target.isConnected) target = document.querySelector('.rec[data-record-id="' + cssEscape(id) + '"] .drawer-btn');
  if (!target || target.getClientRects().length === 0) target = document.getElementById("q");
  _drawer.returnTo = null;
  target.focus();
}

function markDrawerRow(id, open){
  var btn = document.querySelector('.rec[data-record-id="' + cssEscape(id) + '"] .drawer-btn');
  if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  if (btn) btn.closest(".rec").classList.toggle("is-drawer", open);
}

// Modal (narrow) drawer: everything else is inert, as under the status overlay.
// Called again when that overlay closes, so it cannot re-enable the page
// under a modal drawer.
// CSS changes width at the breakpoint; focus, inertness and the backdrop
// must change with it, including when a recovery dialog is above the drawer.
function syncDrawerMode(){
  if (!drawerIsOpen()) return;
  var modal = !!(window.matchMedia && window.matchMedia(DRAWER_MODAL_QUERY).matches);
  if (modal === _drawer.modal) return;
  _drawer.modal = modal;
  var drawer = document.getElementById("drawer");
  drawer.setAttribute("aria-modal", modal ? "true" : "false");
  document.getElementById("drawerBackdrop").classList.toggle("hidden", !modal);
  document.body.classList.toggle("drawer-open", !modal);
  document.body.classList.toggle("drawer-modal", modal);
  syncDrawerInert();
  if (modal && !drawer.contains(document.activeElement) &&
      document.getElementById("statusOverlay").classList.contains("hidden")) {
    document.getElementById("drawerTitle").focus();
  }
  _fitCache = {}; fitTrackColumns();
}

function syncDrawerInert(){
  var inert = _drawer.id !== null && _drawer.modal;
  if (!document.getElementById("statusOverlay").classList.contains("hidden")) return;
  document.querySelectorAll("header, .filterbar, main, .skip-link").forEach(function(el){ el.inert = inert; });
}

function drawerKeydown(ev){
  if (ev.key === "Escape") {
    // A copy menu or template list open inside? Escape still closes the drawer:
    // there is nothing nested here that Escape should close first.
    ev.preventDefault(); closeDrawer(); return;
  }
  if (ev.key !== "Tab" || !_drawer.modal) return;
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
  window.addEventListener("resize", syncDrawerMode);
  drawer.addEventListener("click", recordClick);
  drawer.addEventListener("keydown", drawerKeydown);
  document.getElementById("drawerClose").addEventListener("click", closeDrawer);
  document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);
  // Not modal on a wide screen, so focus may be in the list or the filters:
  // Escape still closes the drawer there, unless something nearer (a contact
  // panel, the copy menu, a metrics drill-down, the recovery dialog) already
  // used that Escape to close itself.
  document.addEventListener("keydown", function(ev){
    if (ev.key === "Escape" && !ev.defaultPrevented && drawerIsOpen() && !drawer.contains(ev.target)) {
      ev.preventDefault(); closeDrawer();
    }
  });
  document.getElementById("list").addEventListener("click", function(ev){
    var btn = ev.target.closest(".drawer-btn");
    if (!btn) return;
    var id = btn.closest(".rec").getAttribute("data-record-id");
    if (_drawer.id === id) closeDrawer();
    else openDrawer(id, btn);
  });
}
