// ============================================================================
// CONTACTS — the Contact bubble on each row and its panel (also used in Full
// details): contact rows, phone and email controls, and the email template
// choices. Addresses are validated here (splitEmails / mailtoHref) for every
// mail path; the send itself is sendSelectedEmails in A0-event-wiring.js.
// ============================================================================
// The "Contact (n)" button and the panel it opens.
function renderContactBubble(p, contacts, designers){
  var contactCount = contacts.length + designers.length;
  // No button when there is nobody to contact (6.21, staff request); the
  // empty cell keeps the row's columns lined up.
  if (!contactCount) return '<div class="cbubble cbubble-none" aria-hidden="true"></div>';
  var panelId = esc("contacts-" + encodeURIComponent(p.record_id));
  return '<div class="cbubble">' +
      '<button class="cbtn" type="button" aria-controls="' + panelId + '" aria-label="Show contact details for ' + esc(p.record_id) + '" aria-expanded="false">' +
        'Contact (' + contactCount + ') ▾' +
      '</button>' +
      '<div id="' + panelId + '" class="cpanel hidden" role="region" aria-label="Contact information">' +
      '</div>' +
    '</div>';
}

function hydrateContactPanel(panel){
  if (panel.getAttribute("data-hydrated") === "1") return;
  var p = STATE.byId.get(panel.closest(".rec").getAttribute("data-record-id"));
  if (!p) return;
  panel.innerHTML = renderContactPanel(p, Object.values(p.contacts), Object.values(p.designers)) +
    '<button class="emailsel" type="button">Generate Template</button>';
  panel.setAttribute("data-hydrated", "1");
  noteTemplateRoot(panel);
  syncTemplateChoices(reviewType(), true, panel);
}

// nameSuffix keeps the drawer's template radios (75-drawer.js) a separate
// group from the same permit's row panel.
function renderContactPanel(p, contacts, designers, nameSuffix){
  var bits = [];
  // Building permits carry a contractor and a designer; a land use record
  // its applicant and responsible party (p.contact_labels).
  var labels = p.contact_labels || { contacts: "Contractor", designers: "Designer" };
  if (contacts.length) {
    bits.push('<div class="csection">' + esc(labels.contacts) + '</div>');
    for (var i = 0; i < contacts.length; i++) bits.push(renderOneContact(contacts[i], p.record_id));
  }
  if (designers.length) {
    bits.push('<div class="csection">' + esc(labels.designers) + '</div>');
    for (var j = 0; j < designers.length; j++) bits.push(renderOneContact(designers[j], p.record_id));
  }
  if (!bits.length) bits.push('<div class="contact muted">No contact on file</div>');

  // Email template selector
  bits.push(
    '<div class="tmpl-section">' +
      '<button type="button" class="tmpl-toggle" aria-expanded="false">Email templates \u25BE</button>' +
      '<div class="tmpl-body">'
  );
  var firstUsable = defaultTemplate();
  for (var t = 0; t < EMAIL_TEMPLATES.length; t++) {
    var tmpl = EMAIL_TEMPLATES[t];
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

// The first template a user is allowed to choose. Unfinished templates are
// disabled, so the default selection has to skip them.
function defaultTemplate(rt){
  var scope = templateScopeFor(rt || REVIEW_TYPES[0].id);
  for (var i = 0; i < EMAIL_TEMPLATES.length; i++) {
    if (!EMAIL_TEMPLATES[i].unavailable && templateScope(EMAIL_TEMPLATES[i]) === scope) {
      return EMAIL_TEMPLATES[i];
    }
  }
  return null;
}

function renderOneContact(triple, recordId){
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
