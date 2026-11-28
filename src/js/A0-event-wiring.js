// ============================================================================
// EVENT WIRING
// ============================================================================

// Open a record in the single reused Accela tab.
//
// Kept as an explicit navigation rather than a named link target: with
// rel="noopener" the browser discards the name and opens a new tab every
// time, and dropping rel would hand the Accela page a live handle to this
// dashboard. Holding the window reference here gives both - one tab, and
// no opener - and lets a closed tab be reopened cleanly.
var _accelaWin = null;

function openAccela(url){
  if (!url) return;
  // Only ever navigate this window to the configured Accela host.
  var host = String(CONFIG.ACCELA.HOST || "");
  if (!host || url.slice(0, host.length + 1) !== host + "/") {
    console.warn("Refusing to open a non-Accela URL:", url);
    return;
  }
  try {
    if (_accelaWin && !_accelaWin.closed) {
      _accelaWin.location.href = url;    // allowed cross-origin
      _accelaWin.focus();
      return;
    }
  } catch (e) {
    _accelaWin = null;                   // handle no longer usable; reopen
  }
  var w = null;
  try { w = window.open(url, CONFIG.ACCELA.WINDOW_NAME || "accelaRecord"); }
  catch (e) { w = null; }
  if (!w) {                              // popup blocked - one-off tab instead
    window.open(url, "_blank", "noopener");
    return;
  }
  try { w.opener = null; } catch (e) {}  // cross-origin browsers may refuse
  _accelaWin = w;
  try { w.focus(); } catch (e) {}
}

function syncCopy(text){
  // Try modern clipboard API first; fall back to legacy execCommand.
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(function(){
      legacyCopy(text);
    });
    return true;
  }
  return legacyCopy(text);
}
// Copy, and say whether it worked: done(true|false). syncCopy above answers
// "true" as soon as the modern clipboard API accepts the request, before it
// has actually written anything. That is fine for a "Copied!" flash, but not
// for a message the user is about to paste into an email to an applicant:
// a write that failed after the fact would paste whatever was on the
// clipboard before.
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
  document.body.appendChild(ta);
  ta.select();
  var ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  if (previousFocus && previousFocus.isConnected) previousFocus.focus({preventScroll: true});
  return ok;
}

function flashCopied(btn, originalHTML){
  btn.classList.add("copied");
  if (!btn.dataset.orig) {
    btn.dataset.orig = originalHTML !== undefined ? originalHTML : btn.innerHTML;
  }
  btn.textContent = "Copied!";
  clearTimeout(btn._t);
  btn._t = setTimeout(function(){
    btn.innerHTML = btn.dataset.orig;
    delete btn.dataset.orig;
    btn.classList.remove("copied");
    var term = document.getElementById("q").value.trim().toLowerCase();
    if (term) applyHighlight(term);
  }, 800);
}

// Reviewer checkbox expand/collapse is handled by delegation in
// wireRecordHandlers() so it survives reviewer-list rebuilds without
// re-attaching listeners.

// Clicks on a permit's controls, in a list row or in the detail drawer
// (75-drawer.js). Both carry data-record-id on an ancestor, which is how
// every action here finds its permit.
function recordClick(ev){
  var t = ev.target;
  var tasksToggle = t.closest(".tasks-toggle");
  if (tasksToggle) {
    var row = tasksToggle.closest(".rec"), track = trackFor(reviewType());
    row._expandedTasks = row._expandedTasks || {};
    row._expandedTasks[track] = !row._expandedTasks[track];
    apply();
    return;
  }

  // Permit ID link: copy the number as it opens.
  // The Accela record link is session-sensitive and sometimes lands on
  // "Access is denied (capTabSummary 8395R)". Putting the permit number
  // on the clipboard at click time means the recovery is always a single
  // paste into Accela's search box - no going back to the dashboard.
  var pidLink = t.closest("a.pid");
  if (pidLink) {
    var recEl0 = pidLink.closest("[data-record-id]");
    if (recEl0) syncCopy(recEl0.getAttribute("data-record-id") || "");
    // Ctrl/Cmd/Shift-click and middle-click mean "I want my own tab" -
    // leave those to the browser.
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
    ev.preventDefault();
    openAccela(pidLink.getAttribute("href"));
    return;
  }

  // Permit ID hover-menu "Copy Permit Number"
  // Use closest() so clicking text inside the button still matches
  var pidCopyBtn = t.closest(".pid-copy");
  if (pidCopyBtn) {
    ev.preventDefault();
    var recEl = pidCopyBtn.closest("[data-record-id]");
    syncCopy(recEl.getAttribute("data-record-id") || "");
    // Guard against rapid re-clicks capturing "Copied!" as the label.
    if (!pidCopyBtn.dataset.label) {
      pidCopyBtn.dataset.label = pidCopyBtn.textContent;
    }
    pidCopyBtn.textContent = "Copied!";
    pidCopyBtn.style.color = "var(--success)";
    clearTimeout(pidCopyBtn._t);
    pidCopyBtn._t = setTimeout(function(){
      pidCopyBtn.textContent = pidCopyBtn.dataset.label;
      pidCopyBtn.style.color = "";
    }, 800);
    return;
  }
  // Address / Balance click-to-copy
  var addrBtn = t.closest(".addr");
  var balBtn = !addrBtn ? t.closest(".balance") : null;
  var copyBtn = addrBtn || balBtn;
  if (copyBtn) {
    // Read the value from the attribute, not from the button's text:
    // flashCopied swaps that text to "Copied!" for 800ms, so a quick
    // second click used to put the acknowledgement on the clipboard.
    var copyText = copyBtn.getAttribute("data-copy");
    if (copyText === null) copyText = copyBtn.textContent;
    if (!copyText) return;
    syncCopy(copyText);
    // Restore plain text, not the old innerHTML (it may hold stale search
    // <mark>s). A button whose label is not the value itself - the drawer's
    // "Copy address" - names its label in data-label.
    flashCopied(copyBtn, esc(copyBtn.getAttribute("data-label") || copyText));
    return;
  }
  // Age chip — toggles sort direction
  var ageBtn = t.closest("button.age");
  if (ageBtn) {
    ev.preventDefault();
    STATE.ageDir = -STATE.ageDir;
    sortByAge();
    return;
  }
  // Phone copy
  var phoneBtn = t.closest("button.cp");
  if (phoneBtn) {
    var dial = phoneBtn.getAttribute("data-dial") || "";
    if (!dial) return;
    syncCopy(dial);
    if (!phoneBtn.dataset.label) {
      phoneBtn.dataset.label = phoneBtn.textContent;
    }
    phoneBtn.textContent = "Copied " + dial;
    phoneBtn.classList.add("copied");
    clearTimeout(phoneBtn._t);
    phoneBtn._t = setTimeout(function(){
      phoneBtn.textContent = phoneBtn.dataset.label;
      phoneBtn.classList.remove("copied");
      var term = document.getElementById("q").value.trim().toLowerCase();
      if (term) applyHighlight(term);
    }, 1200);
    return;
  }
  // Contact bubble toggle
  var cBtn = t.closest(".cbtn");
  if (cBtn) {
    ev.preventDefault();
    ev.stopPropagation();
    var panel = cBtn.parentNode.querySelector(".cpanel");
    hydrateContactPanel(panel);
    var open = panel.classList.toggle("hidden") === false;
    cBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      applyHighlight(document.getElementById("q").value.trim().toLowerCase());
      var first = panel.querySelector("button, a[href], input:not(:disabled)");
      if (first) first.focus();
    }
    return;
  }
  // Email template toggle
  var tmplBtn = t.closest(".tmpl-toggle");
  if (tmplBtn) {
    var body = tmplBtn.parentNode.querySelector(".tmpl-body");
    var openT = body.classList.toggle("open");
    tmplBtn.setAttribute("aria-expanded", openT ? "true" : "false");
    return;
  }
  // "Generate Template" — opens mailto with chosen template
  var emailBtn = t.closest(".emailsel");
  if (emailBtn) {
    sendSelectedEmails(emailBtn);
    return;
  }
}

// Wired ONCE from init(). All record interactions are delegated from #list
// (or document), so they keep working after every innerHTML rebuild without
// ever stacking up duplicate listeners.
function wireRecordHandlers(){
  var list = document.getElementById("list");

  list.addEventListener("click", recordClick);

  list.addEventListener("keydown", function(ev){
    if (ev.key !== "Escape") return;
    var panel = ev.target.closest(".cpanel");
    if (panel) {
      ev.preventDefault();
      panel.classList.add("hidden");
      var trigger = panel.parentNode.querySelector(".cbtn");
      trigger.setAttribute("aria-expanded", "false");
      trigger.focus();
      return;
    }
    var wrap = ev.target.closest(".pid-wrap");
    if (wrap) {
      ev.preventDefault();
      var link = wrap.querySelector(".pid");
      if (link) link.focus();
      wrap.classList.add("menu-dismissed");
    }
  });
  list.addEventListener("focusout", function(ev){
    var wrap = ev.target.closest(".pid-wrap");
    if (wrap && !wrap.contains(ev.relatedTarget)) wrap.classList.remove("menu-dismissed");
  });
  list.addEventListener("mouseover", function(ev){
    var wrap = ev.target.closest(".pid-wrap");
    if (wrap && !wrap.contains(ev.relatedTarget)) wrap.classList.remove("menu-dismissed");
  });

  // Close open contact panels when clicking outside them.
  // This prevents stale open panels from overlaying other records' buttons.
  document.addEventListener("click", function(ev){
    if (ev.target.closest(".cbubble")) return;
    document.querySelectorAll(".cbubble > .cpanel:not(.hidden)").forEach(function(panel){
      panel.classList.add("hidden");
      var btn = panel.parentNode.querySelector(".cbtn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  });

  // Reviewer top-level checkbox: expand/collapse its sub-statuses and
  // mirror the checked state down to them. Delegated so it survives
  // reviewer-list rebuilds. Sub-status checkboxes re-run apply().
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
  document.body.appendChild(a);
  try { a.click(); } catch (e) { if (owa) window.open(url, "_blank", "noopener"); }
  setTimeout(function(){
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 0);
}

function sendSelectedEmails(btn){
  var box = btn.closest(".cpanel");
  // Addresses are split and validated by splitEmails (see above), shared
  // with the click-to-email links so both paths agree on what a usable
  // address is.
  var picks = [];
  var seenPick = {};
  Array.prototype.slice.call(box.querySelectorAll(".pick:checked"))
    .forEach(function(e){
      splitEmails(e.getAttribute("data-email")).forEach(function(addr){
        var key = addr.toLowerCase();
        if (seenPick[key]) return;          // same address on two contacts
        seenPick[key] = true;
        picks.push(addr);
      });
    });
  if (!picks.length) {
    alert("Tick one or more email boxes first.\n\n" +
          "(If a box is ticked, the address on file may be incomplete.)");
    return;
  }
  var rec = btn.closest("[data-record-id]");
  var recordId = rec.getAttribute("data-record-id") || "";
  // Find permit object
  var p = null;
  for (var i = 0; i < STATE.permits.length; i++) {
    if (STATE.permits[i].record_id === recordId) { p = STATE.permits[i]; break; }
  }
  if (!p) return;
  // Find chosen template (radio selected in this bubble)
  var radio = box.querySelector('input[name^="tmpl-"]:checked');
  var rtNow = reviewType();
  var tmpl = defaultTemplate(rtNow);
  if (radio) {
    for (var k = 0; k < EMAIL_TEMPLATES.length; k++) {
      // Only a template this Review Type offers: a tick left over from
      // another view must not decide what is sent.
      if (EMAIL_TEMPLATES[k].id === radio.value &&
          templateScope(EMAIL_TEMPLATES[k]) === templateScopeFor(rtNow)) { tmpl = EMAIL_TEMPLATES[k]; break; }
    }
  }
  // Belt and braces: the selector disables unfinished templates, but the
  // guard that matters is the one next to the action. A placeholder body
  // must never reach an applicant's draft.
  if (!tmpl || tmpl.unavailable) {
    alert("That email template isn't ready yet" +
          (tmpl && tmpl.unavailable ? " (" + tmpl.unavailable + ")" : "") + ".\n\n" +
          "Pick another one, or write the message by hand.");
    return;
  }
  var subject = asciiFold(tmpl.subjectFn(p));
  var body    = asciiFold(tmpl.body(p));

  var plan = planEmail(picks, subject, body);
  if (plan.copyText === null) { launchMail(plan.url); return; }

  // Too long for a link. Copy first, starting in this same click (the
  // browser only allows it while the click is fresh), and open the draft only
  // once the copy has really succeeded, so "paste" never pastes something
  // else. The write takes milliseconds, well inside the click's allowance
  // for opening the mail program.
  copyText(plan.copyText, function(ok){
    if (ok) {
      launchMail(plan.url);
      var shown = btn.dataset.sendLabel || btn.textContent;
      btn.dataset.sendLabel = shown;
      btn.textContent = "Message copied - paste it into the draft (Ctrl+V)";
      clearTimeout(btn._tSend);
      btn._tSend = setTimeout(function(){
        btn.textContent = btn.dataset.sendLabel;
        delete btn.dataset.sendLabel;
      }, 10000);
      return;
    }
    // Could not reach the clipboard: try the whole message as a link anyway
    // (it may still work on this machine) and say what to do if it does not.
    launchMail(plan.longUrl);
    alert("This message is too long to be sure Outlook will open it, and it " +
          "could not be copied for you.\n\nIf the draft does not appear, or " +
          "its text is cut short, write the message by hand.");
  });
}

