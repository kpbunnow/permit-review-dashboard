// ============================================================================
// CONTACTS — the Contact bubble on each row and its panel (also used in Full
// details): contact rows, phone and email controls, and the email template
// choices. Addresses are validated here (splitEmails / mailtoHref) for every
// mail path; Create Email opens the draft (A1-email-dialog.js).
// ============================================================================
// The "Contact (n)" button and the panel it opens.
function renderContactBubble(p, contacts, designers){
  var count = contacts.length + designers.length;
  // No button when there is nobody to contact (6.21, staff request); the
  // empty cell keeps the row's columns lined up. When that is not known, the
  // button stays, without a number, and its panel says why (D-35).
  if (!count && noContactOnFile(p, new Date())) return '<div class="cbubble cbubble-none" aria-hidden="true"></div>';
  var panelId = esc("contacts-" + encodeURIComponent(p.record_id));
  return '<div class="cbubble">' +
      '<button class="cbtn" type="button" aria-controls="' + panelId + '" aria-label="Show contact details for ' + esc(p.record_id) + '" aria-expanded="false">' +
        'Contact ' + (count ? '(' + count + ') ' : '') + '▾' +
      '</button>' +
      '<div id="' + panelId + '" class="cpanel hidden" role="region" aria-label="Contact Information">' +
      '</div>' +
    '</div>';
}

// What the page says about the contacts themselves (contactNote, D-35), first
// in the panel; "" when they need no remark.
function contactNoteHtml(p){
  var text = contactNote(p, new Date());
  return text ? '<div class="contact muted">' + esc(text) + '</div>' : "";
}
// Puts the current words into a panel already built. Nothing else in it
// is rebuilt. Recheck automatic choices, preserving the person's picks.
function syncContactNote(panel, p){
  var old = panel.querySelector(".contact.muted"), html = contactNoteHtml(p);
  syncTemplateChoices(panelView(panel), true, panel);
  if (old && old.outerHTML === html) return;
  if (old) old.remove();
  if (html) panel.insertAdjacentHTML("afterbegin", html);
}

// A read of the contacts or of their list can start, fail or be confirmed
// without a redraw (updateReportMetadata). Then the rows already drawn and an
// open Full details say what is true now; rows drawn later ask by
// themselves. Runs with every status update, also while a Refresh holds its
// one redraw, so that a row and Full details never say different things. It
// first looks whether anything changed.
var _contactNotesFor = null;
function syncContactNotes(){
  var now = new Date();
  // The advice depends on what Refresh data reads in the open view.
  var facts = [STATE.byId, sourcesNeeded().join()];
  CONTACT_ANSWERS.forEach(function(a){
    [a.id, a.list].forEach(function(id){
      var s = REPORT_SOURCES[id];
      facts.push(s.snapshot, s.loading, s.error, s.at, s.askedAt, freshnessState(reportMeta(s), now));
    });
  });
  if (_contactNotesFor && facts.every(function(f, i){ return f === _contactNotesFor[i]; })) return;
  _contactNotesFor = facts;
  if (!STATE.byId) return;
  listRows().forEach(function(row){
    if (!row.firstElementChild) return;              // not drawn yet
    var p = STATE.byId.get(row.getAttribute("data-record-id"));
    if (!p || !CONTACT_ANSWERS.some(function(a){ return p[a.flag]; })) return;
    var bubble = row.querySelector(".cbubble"), panel = bubble && bubble.querySelector(".cpanel");
    if (!bubble) return;
    if (panel && panel.getAttribute("data-hydrated") === "1") syncContactNote(panel, p);
    if (contactCount(p) || noContactOnFile(p, now) === !panel) return;
    // Never from under somebody reading or using it.
    if (panel && (!panel.classList.contains("hidden") || bubble.contains(document.activeElement))) return;
    bubble.outerHTML = renderContactBubble(p, [], []);
  });
  var drawn = drawerIsOpen() && drawerRecord(_drawer.id), side = drawn && document.querySelector("#drawerBody .cpanel");
  if (side) syncContactNote(side, drawn);
}

function hydrateContactPanel(panel){
  var p = STATE.byId.get(panel.closest(".rec").getAttribute("data-record-id"));
  if (!p) return;
  if (panel.getAttribute("data-hydrated") === "1") { syncContactNote(panel, p); return; }
  panel.innerHTML = renderContactPanel(p, Object.values(p.contacts), Object.values(p.designers)) +
    '<button class="emailsel" type="button">Create Email</button>';
  panel.setAttribute("data-hydrated", "1");
  noteTemplateRoot(panel);
  syncTemplateChoices(panelView(panel), true, panel);
}

// nameSuffix keeps the drawer's template radios (75-drawer.js) a separate
// group from the same permit's row panel.
function renderContactPanel(p, contacts, designers, nameSuffix){
  var bits = [contactNoteHtml(p)];
  if (!nameSuffix) bits.push('<div class="contact-record">' + permitNumberHtml(p.record_id, p) + ' ' + esc(p.address || "") + '</div>');
  // Building permits carry a contractor and a designer; a land use record
  // its applicant and responsible party (p.contact_labels).
  var labels = p.contact_labels || { contacts: "Contractor", designers: "Designer" };
  if (contacts.length) {
    bits.push('<div class="csection">' + esc(labels.contacts) + '</div>');
    for (var i = 0; i < contacts.length; i++) bits.push(renderOneContact(contacts[i]));
  }
  if (designers.length) {
    bits.push('<div class="csection">' + esc(labels.designers) + '</div>');
    for (var j = 0; j < designers.length; j++) bits.push(renderOneContact(designers[j]));
  }

  // Email template selector
  bits.push(
    '<div class="tmpl-section">' +
      '<button type="button" class="tmpl-toggle" aria-expanded="false">Email Templates \u25BE</button>' +
      '<div class="tmpl-body">'
  );
  // syncTemplateChoices chooses one, for this record and the open view.
  for (var t = 0; t < ALL_EMAIL_TEMPLATES.length; t++) {
    var tmpl = ALL_EMAIL_TEMPLATES[t];
    // A scoped template (Historic, Site Plan, intake) is built only into records it can
    // apply to, and shown only on its view (see syncTemplateChoices).
    if (!templateOfferedFor(tmpl, p)) continue;
    bits.push(
      '<label class="tmpl-opt"' +
      (tmpl.scope ? ' data-scope="' + esc(tmpl.scope) + '"' : '') + '>' +
      '<input type="radio" name="tmpl-' + esc(p.record_id + (nameSuffix || "")) + '" value="' + esc(tmpl.id) + '"' +
      (tmpl.scope ? ' data-scope="' + esc(tmpl.scope) + '"' : '') + '> ' +
      esc(tmpl.label) +
      '</label>'
    );
  }
  bits.push('</div></div><div class="email-summary" role="status"></div>');
  return bits.join("");
}

// One "email" field in the report can hold several addresses separated by
// ; or , (live data: "A@example.com; B@example.net"), and can also hold
// something that is not an address at all ("JWdesignshvac.com", no @).
// Split them out and keep only plausible ones, de-duplicated.
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function usableEmail(a){
  return a.length <= 254 && EMAIL_RE.test(a) && /^[a-z0-9_+'-]+(?:\.[a-z0-9_+'-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(a);
}

function onlyRecipient(fields, warning){
  if (warning) return -1;
  var first = -1, address = "";
  for (var i = 0; i < fields.length; i++) {
    var list = splitEmails(fields[i]);
    if (!list.length) continue;
    if (list.length > 1 || (address && address !== list[0].toLowerCase())) return -1;
    if (!address) { first = i; address = list[0].toLowerCase(); }
  }
  return first;
}

// Why the page may not tick an address by itself: what the contacts' own
// answers say, two reports that disagree about which record this is, or a
// report naming it that is an old or kept copy (V, 7.83). "" when nothing is.
function autoTickDoubt(p, now){
  if (identityConflict(p) || p.iss_conflict) return "Sources disagree";
  var kept = recordSources(p).some(function(id){
    // As it stands on the page: asking again does not make a kept copy good.
    var meta = Object.assign({}, (STATE.reports || {})[id], {loading: false});
    return ["stale", "unavailable", "old", "file"].indexOf(freshnessState(meta, now)) >= 0;
  });
  return kept ? "Not current" : contactNote(p, now);
}

// Only the page's own tick may change as more evidence arrives.
function syncRecipient(panel, p){
  if (!panel.hasAttribute("data-person")) {
    var boxes = Array.from(panel.querySelectorAll(".pick"));
    var index = onlyRecipient(boxes.map(function(e){ return e.getAttribute("data-email"); }), autoTickDoubt(p, new Date()));
    boxes.forEach(function(e, i){
      e.checked = i === index;
      e.toggleAttribute("data-auto", e.checked);
    });
  }
  emailSummary(panel, p);
}

function emailSummary(panel, p){
  var note = panel.querySelector(".email-summary");
  if (!note) return;
  var radio = panel.querySelector(".tmpl-opt:not(.tmpl-off) input:checked");
  var choice = radio && ALL_EMAIL_TEMPLATES.find(function(t){ return t.id === radio.value; });
  var count = selectedRecipients(panel).length;
  var text = count ? "Choose a template." : panel.querySelector(".pick:enabled") ? "Choose an address." : "";
  if (count && choice && p) {
    text = choice.label + ", to " + count + (count === 1 ? " address." : " addresses.");
    var prompts = emailPrompts(choice.subjectFn(p) + "\n" + choice.editor(p));
    if (prompts.length) text += " You will fill in: " + prompts.join(", ") + ".";
  }
  if (note.textContent !== text) note.textContent = text;
}

function splitEmails(raw){
  var out = [], seen = {};
  String(raw || "").split(/[;,]/).forEach(function(one){
    var addr = one.trim();
    if (!usableEmail(addr)) return;
    var key = addr.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(addr);
  });
  return out;
}

// Build the href for a click-to-email link.
//
// esc() makes a value safe as HTML, which is not the same as safe as a URL.
// A contact field reading "person@example.com?bcc=someone@example.net"
// passes through HTML escaping untouched (the &amp; is decoded back by the
// parser), and the mail client then honours the parameter - adding a
// recipient nobody chose. Validate, then percent-encode each address, the
// same treatment the template path already gives them. "@" is left literal
// because several Outlook builds fail to parse %40.
function mailtoHref(rawEmail){
  var addrs = splitEmails(rawEmail);
  if (!addrs.length) return "";
  return "mailto:" + addrs.map(function(a){
    return encodeURIComponent(a).replace(/%40/g, "@");
  }).join(CONFIG.EMAIL_SEPARATOR);
}

function renderOneContact(triple){
  var name = triple[0], phone = triple[1], email = triple[2];
  var bits = ['<div class="contact">'];
  if (name)  bits.push('<div class="cn">' + esc(name) + '</div>');
  if (phone) bits.push(renderPhoneButton(phone));
  if (email) {
    var addresses = splitEmails(email);
    var bad = email.split(/[;,]/).map(function(a){ return a.trim(); }).filter(function(a){ return a && !usableEmail(a); });
    bits.push('<label class="cemail"><input type="checkbox" class="pick" data-email="' + esc(email) + '"' +
      (addresses.length ? "" : " disabled") + '> <span>' + esc(addresses.join("; ")) +
      (bad.length || !addresses.length ? '<span class="cemail-bad">' + esc(bad.join("; ") || email) + ' — Not a usable address</span>' : "") +
      '</span></label>');
  }
  bits.push('</div>');
  return bits.join("");
}

function renderPhoneButton(phone){
  var digits = phoneDialDigits(phone);
  if (digits.length === 11 && digits.charAt(0) === "1") digits = digits.slice(1);
  // 7 to 15 digits is a plausible phone number (the international maximum is
  // 15). Anything else - "1", "12345", a pasted web address - cannot be
  // dialled, so show it as plain text instead of a button that copies junk.
  if (digits.length < 7 || digits.length > 15) {
    return '<div class="cp">' + esc(phone) + '</div>';
  }
  var dialStr = digits.length === 10 ? CONFIG.PHONE_DIAL_PREFIX + digits : digits;
  var ext = phoneExtension(phone);
  return (
    '<button class="cp" type="button" data-dial="' + esc(dialStr) + '"' +
    ' title="Click to copy ' + esc(dialStr) + ' for dialing' +
    (ext ? ' (extension ' + esc(ext) + ' is not included)' : '') + '">' + esc(phone) + '</button>'
  );
}
