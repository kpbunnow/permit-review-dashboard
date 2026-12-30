// ============================================================================
// EVENT WIRING
// ============================================================================

// Browser mode tries to reuse an Accela tab. The private desktop app instead
// hands URLs to the usual browser through the local server.
//
// Try the retained reference, but a cross-origin page with its opener
// removed can become impossible to navigate after an internal transition.
// Reopening its old name can fail again or leave a blank tab. Once that
// happens, use fresh isolated tabs for this session. Never restore opener:
// the external page must not gain access to the local dashboard.
var _accelaWin = null;
var _accelaFreshOnly = false;
var _accelaPending = null, _accelaAttempt = 0;

function accelaLaunchStatus(channel, status){
  // Deliberately no URLs, keys, permit numbers, cookies or response bodies.
  STATE.accelaLaunch = {channel: channel, status: status, at: new Date().toISOString()};
  if (typeof updateSupportSummary === "function") updateSupportSummary();
}
function accelaSupportLine(){
  var s = STATE.accelaLaunch;
  return "Accela navigation: " + (s ? s.channel + ", " + s.status + ", " + s.at +
    "; Accela page content is not verified" : "not used this session");
}
function dismissAccelaNotice(){
  var box = document.getElementById("accelaNotice");
  if (box) box.classList.add("hidden");
}
function accelaLaunchFailure(url, status){
  accelaLaunchStatus("default browser", status);
  var box = document.getElementById("accelaNotice");
  if (!box) return;
  document.getElementById("accelaNoticeText").textContent =
    "Could not confirm that Accela opened in your usual browser. If a tab already opened, use it. " +
    "Otherwise copy the record link and paste it into your signed-in Edge window.";
  document.getElementById("accelaCopyLink").onclick = function(){
    copyText(url, function(ok){
      document.getElementById("accelaNoticeText").textContent = ok ?
        "Record link copied. Paste it into your signed-in Edge window." :
        "The link could not be copied. Copy the permit number and use Accela's search.";
    });
  };
  document.getElementById("accelaDismiss").onclick = dismissAccelaNotice;
  box.classList.remove("hidden");
}

// 6.35: true in the desktop app's window (launch_app.py opens it with
// ?window=app). That window uses its own private browser profile. From it,
// Issued and Issuance record links showed a blank page, while the same
// links pasted into the user's everyday Edge opened the record (staff
// report, December 2026). There the link goes to the local server, which
// opens it in the default browser where staff are signed in. Accela then
// gets a new tab per record instead of the one reused tab below.
function inAppWindow(){
  return /[?&]window=app(&|$)/.test(window.location.search || "") &&
    /^https?:$/.test(window.location.protocol || "");
}

function openAccela(url){
  if (!url) return;
  // Only ever navigate this window to the configured Accela host.
  var host = String(CONFIG.ACCELA.HOST || "");
  if (!host || url.slice(0, host.length + 1) !== host + "/") {
    console.warn("Refusing to open a non-Accela URL");
    return;
  }
  if (inAppWindow()) {
    if (typeof fetch !== "function") {
      accelaLaunchFailure(url, "browser handoff unavailable");
      return;
    }
    if (_accelaPending && _accelaPending.url === url) return _accelaPending.promise;
    var attempt = ++_accelaAttempt, pending = {url: url, promise: null};
    _accelaPending = pending;
    dismissAccelaNotice();
    accelaLaunchStatus("default browser", "handoff requested");
    pending.promise = Promise.resolve().then(function(){ return fetch("/open-accela", {
      method: "POST",
      headers: {"Content-Type": "application/json", "X-Permit-Dashboard": "open"},
      body: JSON.stringify({url: url})
    }); }).then(function(r){
      if (attempt !== _accelaAttempt) return;
      if (r.ok) accelaLaunchStatus("default browser", "handoff accepted");
      else accelaLaunchFailure(url, "handoff not confirmed (HTTP " + Number(r.status) + ")");
    }, function(){
      if (attempt === _accelaAttempt) accelaLaunchFailure(url, "handoff not confirmed (network error)");
    }).then(function(){ if (_accelaPending === pending) _accelaPending = null; });
    // A failed acknowledgement does not prove that the OS launch failed.
    // Never silently reopen in this private, separately authenticated profile.
    return pending.promise;
  }
  dismissAccelaNotice();
  openAccelaWindow(url);
}

// Reuse only while the browser permits it; otherwise request an isolated tab.
function openAccelaWindow(url){
  if (_accelaFreshOnly || CONFIG.ACCELA.WINDOW_NAME === "_blank") {
    window.open(url, "_blank", "noopener");
    accelaLaunchStatus("dashboard browser", "isolated Accela tab requested");
    return;
  }
  try {
    if (_accelaWin && !_accelaWin.closed) {
      _accelaWin.location.href = url;
      _accelaWin.focus();
      accelaLaunchStatus("dashboard browser", "existing Accela tab navigated");
      return;
    }
  } catch (e) {
    _accelaWin = null;
    _accelaFreshOnly = true;
    // Do not retry the stale window name: that repeats the same browser
    // permission failure. An OS handoff is not involved in this path.
    window.open(url, "_blank", "noopener");
    accelaLaunchStatus("dashboard browser", "isolated tab requested after reuse refused");
    return;
  }
  var w = null;
  try { w = window.open(url, CONFIG.ACCELA.WINDOW_NAME || "accelaRecord"); }
  catch (e) { w = null; }
  if (!w) {                              // popup blocked - one-off tab instead
    _accelaFreshOnly = true;
    window.open(url, "_blank", "noopener");
    accelaLaunchStatus("dashboard browser", "one-off navigation requested");
    return;
  }
  try { w.opener = null; } catch (e) {}  // cross-origin browsers may refuse
  _accelaWin = w;
  accelaLaunchStatus("dashboard browser", "Accela tab requested");
  try { w.focus(); } catch (e) {}
}

// Copy, and say whether it worked: done(true|false), only once the clipboard
// has really taken the text or every way failed. Never say "Copied" sooner:
// a write that failed after the fact would paste whatever was on the
// clipboard before, into an email to an applicant for instance.
function copyText(text, done){
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(
      function(){ done(true); },
      function(){ done(legacyCopy(text)); });
    return;
  }
  done(legacyCopy(text));
}

function legacyCopy(text){
  var previousFocus = document.activeElement;
  var ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-1000px";
  ta.style.opacity = "0";
  // An open dialog makes the rest of the page inert: a text box outside it
  // cannot be selected, yet the copy command still answers true, so "Copied"
  // was said with the old text left on the clipboard. The box goes inside
  // the dialog, and the answer counts only while the box has the focus.
  var dialogs = document.querySelectorAll("dialog[open]");
  (dialogs[dialogs.length - 1] || document.body).appendChild(ta);
  ta.select();
  var ok = false;
  try { ok = document.activeElement === ta && document.execCommand("copy"); } catch (e) { ok = false; }
  ta.remove();
  if (previousFocus && previousFocus.isConnected) previousFocus.focus({preventScroll: true});
  return ok;
}

// Show `text` on a button for `ms` milliseconds, then put its own label back
// (6.61: the one copy of what each "Copied!" button did by hand). The label
// is saved only when no message is showing, so a quick second click never
// saves "Copied!" as the label. opts:
//   restore  the HTML to put back (default: the button's text, escaped)
//   cls      a class held while the message shows
//   color    a text colour held while it shows
//   after    run once the label is back
// A button named by aria-label is named by its message meanwhile, or a screen
// reader would never hear it. The label waits while the button is held down:
// it can be narrower than the message, and a press near the edge then ended
// beside the button and did nothing (V, #344).
function flashLabel(btn, text, ms, opts){
  opts = opts || {};
  if (!btn._flashTimer) {
    btn._flashRestore = opts.restore !== undefined ? opts.restore : esc(btn.textContent);
    btn._flashName = btn.getAttribute("aria-label");
  }
  btn.removeAttribute("aria-label");
  btn.textContent = text;
  if (opts.cls) btn.classList.add(opts.cls);
  if (opts.color) btn.style.color = opts.color;
  clearTimeout(btn._flashTimer);
  btn._flashTimer = setTimeout(function restore(){
    if (btn.matches(":active")) { btn._flashTimer = setTimeout(restore, 100); return; }
    btn._flashTimer = null;
    btn.innerHTML = btn._flashRestore;
    if (btn._flashName !== null) btn.setAttribute("aria-label", btn._flashName);
    if (opts.cls) btn.classList.remove(opts.cls);
    if (opts.color) btn.style.color = "";
    if (opts.after) opts.after();
  }, ms);
}

// The list's search marks, put back on a label that was just restored.
function rehighlightSearch(){
  var term = document.getElementById("q").value.trim().toLowerCase();
  if (term) applyHighlight(term);
}

// Free pixels between a row's balance and the date beside it; no limit for
// any other button.
function roomBeforeDate(btn){
  var date = btn.classList.contains("balance") && btn.closest(".rec").querySelector(".rec-date");
  if (!date) return Infinity;
  var a = btn.getBoundingClientRect(), b = date.getBoundingClientRect();
  // On a narrow window the date is on another line.
  return b.width && b.left >= a.right && b.top < a.bottom && b.bottom > a.top ? Math.max(0, b.left - a.right - 6) : Infinity;
}

// A copy button's click: copy `text`, then show `said` on the button, or
// "Could not copy" when every way failed (the clicks used to say "Copied!"
// whatever happened). opts as in flashLabel; its look is for a success only.
function copyFromButton(btn, text, said, ms, opts){
  copyText(text, function(ok){
    btn.style.margin = "";               // an earlier failure may still be showing
    if (ok) { flashLabel(btn, said, ms, opts); return; }
    // Or any earlier message: measure the button with its own label.
    if (btn._flashTimer) btn.innerHTML = btn._flashRestore;
    if (opts.cls) btn.classList.remove(opts.cls);
    if (opts.color) btn.style.color = "";
    // The margins make up the change in width, so nothing beside or below
    // the button moves (a balance would drop to a second line). It grows
    // into the free space on its right, and past that to its left: over the
    // end of the status, never over the date, whose rest reads as another.
    // Exact widths: whole pixels left the buttons of Full details, which
    // are aligned to the right, up to half a pixel out.
    var width = btn.getBoundingClientRect().width, room = roomBeforeDate(btn);
    flashLabel(btn, "Could not copy", 4000, {restore: opts.restore, after: function(){
      btn.style.margin = "";
      if (opts.after) opts.after();
    }});
    var more = btn.getBoundingClientRect().width - width, left = Math.max(0, more - room);
    btn.style.margin = "0 " + (left - more) + "px 0 " + -left + "px";
  });
}

// Clicks on a permit's controls, in a list row or in the detail drawer
// (75-drawer.js). Both carry data-record-id on an ancestor, which is how
// every action here finds its permit.
function recordClick(ev){
  for (var i = 0; i < RECORD_ACTIONS.length; i++) {
    var el = ev.target.closest(RECORD_ACTIONS[i][0]);
    if (el) { RECORD_ACTIONS[i][1](el, ev); return; }
  }
}

// [selector, handler] in priority order: the first control the click is
// inside wins (closest(), so clicking text inside a button still matches).
var RECORD_ACTIONS = [
  ["a.pid", openPermitLink],
  [".pid-copy", copyPermitNumber],
  [".addr", copyButtonValue],              // address
  [".balance", copyButtonValue],
  ["button.age", toggleAgeSort],
  ["button.cp", copyPhone],
  [".cbtn", toggleContactPanel],
  [".tmpl-toggle", toggleTemplateList],
  [".pick", function(box){
    var panel = box.closest(".cpanel");
    panel.setAttribute("data-person", "");
    panel.querySelectorAll("[data-auto]").forEach(function(e){ e.removeAttribute("data-auto"); });
    emailSummary(panel, STATE.byId.get(box.closest("[data-record-id]").getAttribute("data-record-id")));
  }],
  [".tmpl-opt input", notePickedTemplate],
  [".emailsel", sendSelectedEmails]        // "Create email"
];

// Permit ID link: opens the record in Accela, and nothing else.
// Until 7.48 the click also copied the number, for the times the
// session-sensitive link lands on "Access is denied (capTabSummary 8395R)".
// The links work now, and staff lost what they had copied each time they
// opened a record (D-51). The clipboard is the user's: never write to it here.
function openPermitLink(link, ev){
  // In the desktop window, native modifier/middle-click would bypass the
  // handoff and open Accela in the wrong private profile. Ordinary browser
  // tabs retain the browser's normal modifier behavior.
  if (!inAppWindow() && (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0)) return;
  if (ev.button > 1) return;
  ev.preventDefault();
  if (ev.detail > 1) return; // the second click of a double-click is not a second launch
  openAccela(link.getAttribute("href"));
}

// The "Copy permit number" button at the top of Full details.
function copyPermitNumber(btn, ev){
  ev.preventDefault();
  var rec = btn.closest("[data-record-id]");
  copyFromButton(btn, rec.getAttribute("data-record-id") || "", "Copied!", 800, {color: "var(--success)"});
}

// A click on a permit number outside the main list's own handler (the
// Inspections boards): open it in Accela, as in the main list.
function permitNumberClick(ev){
  var link = ev.target.closest("a.pid");
  if (link) openPermitLink(link, ev);
}

// A permit number anywhere else (My work & team, Search all views, the email
// window): the page's last word, for a click no handler of its own area took.
function wirePermitNumbers(){
  document.addEventListener("click", function(ev){ if (!ev.defaultPrevented) permitNumberClick(ev); });
  document.addEventListener("auxclick", function(ev){ if (!ev.defaultPrevented) permitLinkAuxClick(ev); });
}

// A middle-click on a permit number in the desktop window takes the same
// handoff as a click (openPermitLink).
function permitLinkAuxClick(ev){
  var link = ev.target.closest("a.pid");
  if (link && ev.button === 1 && inAppWindow()) openPermitLink(link, ev);
}

// Address / Balance click-to-copy.
function copyButtonValue(btn){
  // Read the value from the attribute, not from the button's text:
  // copyFromButton swaps that text to "Copied!" for 800ms, so a quick
  // second click used to put the acknowledgement on the clipboard.
  var value = btn.getAttribute("data-copy");
  if (value === null) value = btn.textContent;
  if (!value) return;
  // Restore plain text, not the old innerHTML (it may hold stale search
  // <mark>s). A button whose label is not the value itself - the drawer's
  // "Copy address" - names its label in data-label.
  copyFromButton(btn, value, "Copied!", 800, {cls: "copied", after: rehighlightSearch,
    restore: esc(btn.getAttribute("data-label") || value)});
}

// Age chip: toggles the sort direction.
function toggleAgeSort(btn, ev){
  ev.preventDefault();
  // 1 newest first, -1 oldest first; it holds in every view.
  var keyboard = !ev.detail;
  STATE.ageDir = -ageDirection(reviewType());
  sortByAge();
  var f = readFilters();
  capRows(listRows().filter(function(r){ return !r.classList.contains("hidden"); }).length, f.view.noun || "permits");
  applyHighlight(f.term, true);
  if (keyboard) (btn.getClientRects().length ? btn : document.getElementById("lhDays")).focus();
}

// Phone: copy the digits to dial (never the extension; see phoneDialDigits).
function copyPhone(btn){
  var dial = btn.getAttribute("data-dial") || "";
  if (!dial) return;
  copyFromButton(btn, dial, "Copied " + dial, 1200, {cls: "copied", after: rehighlightSearch});
}

// Closes every row's Contact panel except `keep`; what was ticked in it stays.
// Two open at once overlapped, and a panel does not name its permit, so staff
// could have ticked another permit's contact. _contactRecord is the record
// whose panel opened last: its row can be out of the page (listRowFor, 7.33)
// and would come back with its panel still open.
var _contactRecord = null;
function closeContactPanels(keep){
  var panels = Array.from(document.querySelectorAll(".cbubble > .cpanel:not(.hidden)"));
  var row = listRowFor(_contactRecord), away = row && !row.isConnected && row.querySelector(".cbubble > .cpanel:not(.hidden)");
  if (away) panels.push(away);
  panels.forEach(function(panel){
    if (panel === keep) return;
    panel.classList.add("hidden");
    var btn = panel.parentNode.querySelector(".cbtn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  });
}

// Contact bubble: built on first open (hydrateContactPanel), then toggled.
function toggleContactPanel(btn, ev){
  ev.preventDefault();
  ev.stopPropagation();          // the document click handler closes panels
  var panel = btn.parentNode.querySelector(".cpanel");
  hydrateContactPanel(panel);
  var open = panel.classList.toggle("hidden") === false;
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    closeContactPanels(panel);
    _contactRecord = btn.closest(".rec").getAttribute("data-record-id");
    applyHighlight(document.getElementById("q").value.trim().toLowerCase());
    var first = panel.querySelector("button, a[href], input:not(:disabled)");
    if (first) first.focus();
  }
}

// "Email templates" disclosure inside a contact panel.
function toggleTemplateList(btn){
  var body = btn.parentNode.querySelector(".tmpl-body");
  body.setAttribute("data-folded", "");
  var open = body.classList.toggle("open");
  btn.setAttribute("aria-expanded", open ? "true" : "false");
}

// Wired ONCE from init(). All record interactions are delegated from #list
// (or document), so they keep working after every innerHTML rebuild without
// ever stacking up duplicate listeners.
function wireRecordHandlers(){
  var list = document.getElementById("list");

  list.addEventListener("click", recordClick);
  list.addEventListener("auxclick", permitLinkAuxClick);

  list.addEventListener("keydown", function(ev){
    if (ev.key !== "Escape") return;
    var panel = ev.target.closest(".cpanel");
    if (panel) {
      ev.preventDefault();
      panel.classList.add("hidden");
      var trigger = panel.parentNode.querySelector(".cbtn");
      trigger.setAttribute("aria-expanded", "false");
      trigger.focus();
    }
  });

  // Close open contact panels when clicking outside them.
  // This prevents stale open panels from overlaying other records' buttons.
  document.addEventListener("click", function(ev){
    if (ev.target.closest(".cbubble")) return;
    closeContactPanels(null);
  });

  // "More filters" shows or hides the less-used filters; each active
  // filter's chip removes that filter when clicked.
  document.getElementById("moreFilters").addEventListener("click", function(){
    setMoreFilters(this.getAttribute("aria-expanded") !== "true");
  });
  document.getElementById("activeFilterChips").addEventListener("click", function(ev){
    var chip = ev.target.closest(".fchip");
    if (!chip) return;
    var chips = Array.prototype.slice.call(this.querySelectorAll(".fchip"));
    var at = chips.indexOf(chip);
    removeFilter(chip.getAttribute("data-kind"), chip.getAttribute("data-value"));
    // Keep keyboard users in place: the next chip, else Clear, else search.
    var left = this.querySelectorAll(".fchip");
    var next = left[Math.min(at, left.length - 1)] ||
      (!document.getElementById("activeFilters").classList.contains("hidden") ? document.getElementById("clearFilters") : null) ||
      document.getElementById("q");
    next.focus();
  });
  document.getElementById("clearFilters").addEventListener("click", function(){
    removeFilter(null);
    document.getElementById("q").focus();
  });
  // The report banner's recovery actions (see renderReportStatus).
  document.getElementById("sourceBanner").addEventListener("click", function(ev){
    var btn = ev.target.closest("[data-act]");
    if (!btn || btn.disabled) return;
    var act = btn.getAttribute("data-act");
    var provider = REPORT_SOURCES[this.getAttribute("data-report")] || REPORT_SOURCES.main;
    if (act === "retry") loadData();
    else if (act === "file") document.getElementById("fileInput").click();
    else if (act === "help") showStatusError(provider.error || _lastLoadError || new Error(provider.label + " report is unavailable."), true);
  });
  document.getElementById("histGroupList").addEventListener("change", function(ev){
    if (ev.target.classList.contains("f-hgrp")) apply();
  });
  document.getElementById("reviewerList").addEventListener("change", function(ev){
    if (ev.target.classList.contains("f-rev")) apply();
  });
}

// Replace typographic characters with ASCII equivalents. Windows hands
// mailto text to Outlook through the system codepage, and multi-byte UTF-8
// can arrive garbled - or prevent Outlook opening at all - on some
// machines. Plain ASCII behaves identically everywhere.
function asciiFold(s){
  if (!CONFIG.EMAIL_FORCE_ASCII) return s;
  var t = String(s);
  // Drop accents rather than whole letters: "José" -> "Jose", not "Jos".
  if (t.normalize) t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return t
    .replace(/[\u2022\u25CF\u25AA]/g, "-")     // bullets
    .replace(/[\u2013\u2014]/g, "-")           // en / em dash
    .replace(/[\u2018\u2019\u201B]/g, "'")     // curly single quotes
    .replace(/[\u201C\u201D]/g, '"')           // curly double quotes
    .replace(/\u2026/g, "...")                 // ellipsis
    .replace(/\u00A0/g, " ")                   // non-breaking space
    .replace(/[^\x00-\x7F]/g, "");             // strip anything else left
}

// Normalise line endings for Outlook (%0D%0A rather than bare %0A).
function mailBreaks(s){
  var t = String(s).replace(/\r\n/g, "\n");
  return CONFIG.EMAIL_USE_CRLF ? t.replace(/\n/g, "\r\n") : t;
}

// Build the compose URL for a set of recipients and a template.
//
// mailto mode: the recipient list keeps "@" and the separator LITERAL.
// Percent-encoding them (%40, %3B) is what several Outlook builds fail to
// parse. Classic Outlook expects semicolons.
//
// owa mode: a normal https URL, so everything is ordinary query encoding.
// OWA expects comma-separated recipients. Used on machines running new
// Outlook, which ignores or mishandles mailto parameters.
function buildComposeUrl(picks, subject, body){
  var subj = asciiFold(subject);
  var text = mailBreaks(asciiFold(body));

  if (CONFIG.EMAIL_MODE === "owa") {
    return CONFIG.OWA_COMPOSE_URL +
      "?to="      + encodeURIComponent(picks.join(",")) +
      "&subject=" + encodeURIComponent(subj) +
      "&body="    + encodeURIComponent(text);
  }

  var to = picks.map(function(e){
    return encodeURIComponent(String(e).trim()).replace(/%40/g, "@");
  }).join(CONFIG.EMAIL_SEPARATOR);
  return "mailto:" + to +
         "?subject=" + encodeURIComponent(subj) +
         "&body="    + encodeURIComponent(text);
}

// Decide how a message reaches the mail program. Short enough: the compose
// link carries everything. Too long for a link (CONFIG.EMAIL_MAX_LINK): the
// link carries only the recipients, the subject and a note to paste, and the
// full text is returned as copyText for the clipboard. Pure: no page access.
function planEmail(picks, subject, body){
  var url = buildComposeUrl(picks, subject, body);
  if (url.length <= CONFIG.EMAIL_MAX_LINK) return { url: url, copyText: null, longUrl: url };
  return {
    url: buildComposeUrl(picks, subject, CONFIG.EMAIL_PASTE_NOTE),
    copyText: asciiFold(body),
    longUrl: url
  };
}

// Open a planned draft (planEmail) and say how: done("link") when the link
// carried everything; otherwise the text is copied first, starting in this
// same click (the browser only allows it while the click is fresh), and the
// draft opened only once the copy has really succeeded, so "paste" never
// pastes something else: done("copied"). The write takes milliseconds, well
// inside the click's allowance for opening the mail program. When the
// clipboard could not be reached, the whole message goes as a link anyway (it
// may still work on this machine): done("not copied"). Shared by the email
// templates and Report a problem (6.61).
function openMailDraft(plan, done){
  if (plan.copyText === null) { launchMail(plan.url); done("link"); return; }
  copyText(plan.copyText, function(ok){
    launchMail(ok ? plan.url : plan.longUrl);
    done(ok ? "copied" : "not copied");
  });
}

// Open the user's mail client (or Outlook on the web, in "owa" mode).
//
// NOTE: a web page cannot detect whether a mailto: handler actually opened.
// There is no callback, no error, no status - the link is handed to the
// operating system and nothing comes back. So this does not try to guess;
// if mailto doesn't work on a machine, that machine should use "owa" mode.
function launchMail(url){
  var owa = CONFIG.EMAIL_MODE === "owa";
  var a = document.createElement("a");
  a.href = url;
  if (owa) {                       // https link - open beside the dashboard
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  a.style.display = "none";
  a.addEventListener("click", function(ev){ ev.stopPropagation(); });   // not a click beside an open contact panel
  document.body.appendChild(a);
  try { a.click(); } catch (e) { if (owa) window.open(url, "_blank", "noopener"); }
  setTimeout(function(){
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 0);
}

// Ticked addresses in a contact panel, de-duplicated across contacts.
// Addresses are split and validated by splitEmails (72-contacts.js), shared with
// the click-to-email links so both paths agree on what a usable address is.
function selectedRecipients(box){
  var picks = [], seen = {};
  Array.prototype.slice.call(box.querySelectorAll(".pick:checked")).forEach(function(e){
    splitEmails(e.getAttribute("data-email")).forEach(function(addr){
      var key = addr.toLowerCase();
      if (seen[key]) return;          // same address on two contacts
      seen[key] = true;
      picks.push(addr);
    });
  });
  return picks;
}
