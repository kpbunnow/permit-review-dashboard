// ============================================================================
// CONTACTS — the Contact bubble on each row and its panel (also used in Full
// details): contact rows, phone and email controls, and the email template
// choices. Addresses are validated here (splitEmails / mailtoHref) for every
// mail path; Create Email opens the editor in A1-email-dialog.js.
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
      '<div id="' + panelId + '" class="cpanel hidden" role="region" aria-label="Contact information">' +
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
// changes: what is ticked, the template and the focus stay.
function syncContactNote(panel, p){
  var old = panel.querySelector(".contact.muted"), html = contactNoteHtml(p);
  if (old && old.outerHTML === html) return;
  if (old) old.remove();
  if (html) panel.insertAdjacentHTML("afterbegin", html);
}

// A read of the contacts or of their list can start, fail or be confirmed
// without a redraw (updateReportMetadata). Then the rows already drawn and an
// open Full details say what is true now; rows drawn later ask by
// themselves. Runs with every status update, so it first looks whether
// anything changed. While a Refresh holds its one redraw nothing is touched:
// the copy on screen still answers.
var _contactNotesFor = null;
function syncContactNotes(){
  var now = new Date();
  if (_holdPaintSeq && Object.keys(REPORT_SOURCES).some(function(id){
    var s = REPORT_SOURCES[id]; return s.loading && s.fetchSeq === _holdPaintSeq;
  })) return;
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
  syncTemplateChoices(reviewType(), true, panel);
}

// nameSuffix keeps the drawer's template radios (75-drawer.js) a separate
// group from the same permit's row panel.
function renderContactPanel(p, contacts, designers, nameSuffix){
  var bits = [contactNoteHtml(p)];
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
      '<button type="button" class="tmpl-toggle" aria-expanded="false">Email templates \u25BE</button>' +
      '<div class="tmpl-body">'
  );
  var firstUsable = defaultTemplate();
  for (var t = 0; t < ALL_EMAIL_TEMPLATES.length; t++) {
    var tmpl = ALL_EMAIL_TEMPLATES[t];
    // A scoped template (Historic, Site Plan, intake) is built only into records it can
    // apply to, and shown only on its view (see syncTemplateChoices).
    if (!templateOfferedFor(tmpl, p)) continue;
    // An unfinished template stays visible but disabled, so it is obvious
    // the option exists and is not ready, rather than appearing to have
    // been removed.
    bits.push(
      '<label class="tmpl-opt' + (tmpl.unavailable ? ' is-disabled' : '') + '"' +
      (tmpl.scope ? ' data-scope="' + esc(tmpl.scope) + '"' : '') +
      (tmpl.unavailable ? ' title="' + esc(tmpl.unavailable) + '"' : '') + '>' +
      '<input type="radio" name="tmpl-' + esc(p.record_id + (nameSuffix || "")) + '" value="' + esc(tmpl.id) + '"' +
      (tmpl.scope ? ' data-scope="' + esc(tmpl.scope) + '"' : '') +
      (tmpl.unavailable ? ' disabled' : '') +
      (firstUsable && tmpl.id === firstUsable.id ? ' checked' : '') + '> ' +
      esc(tmpl.label) +
      (tmpl.unavailable ? ' <span class="tmpl-na">(' + esc(tmpl.unavailable) + ')</span>' : '') +
      '</label>'
    );
  }
  bits.push('</div></div>');
  return bits.join("");
}

// One "email" field in the report can hold several addresses separated by
// ; or , (live data: "A@example.com; B@example.net"), and can also hold
// something that is not an address at all ("JWdesignshvac.com", no @).
// Split them out and keep only plausible ones, de-duplicated.
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function splitEmails(raw){
  var out = [], seen = {};
  String(raw || "").split(/[;,]/).forEach(function(one){
    var addr = one.trim();
    if (!EMAIL_RE.test(addr)) return;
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
    var href = mailtoHref(email);
    bits.push(
      '<label class="cemail">' +
        '<input type="checkbox" class="pick" data-email="' + esc(email) + '"> ' +
        (href
          ? '<a href="' + esc(href) + '">' + esc(email) + '</a>'
          : '<span class="cemail-bad" title="Not a usable email address">' +
              esc(email) + '</span>') +
      '</label>'
    );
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
