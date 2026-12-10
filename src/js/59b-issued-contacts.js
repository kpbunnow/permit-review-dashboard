// ============================================================================
// ISSUED PERMITS — contacts (database-only source, 6.33)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "issued_contacts"
// (report_scripts.ISSUED_CONTACTS_SQL): one row per contact on each permit
// the issued-permit summary lists. Until 6.33 the Issued permits view's
// Contact button was missing: the summary carries no contacts, and an issued
// permit is no longer in the active workflow report that supplies them for
// the review views. Rows come in three kinds, in this order:
//   professional  a licensed professional (any license type), primary first
//   contact       a record contact (Applicant, Owner, ...), active, not ended
//   application   the application contact (custom fields), as Historic reads it
// Staff said a permit usually has one contact, sometimes two. This source
// only enriches permits the summary listed: it never adds a permit.

var ISSUED_CONTACT_KINDS = ["professional", "contact", "application"];

function parseIssuedContactsXml(text, sourceLabel){
  try { return parseIssuedContactsXmlContent(text, sourceLabel || "The issued-permit contacts"); }
  catch (err) { err.stage = "parse"; throw err; }
}

function parseIssuedContactsXmlContent(text, where){
  var doc = readXmlDocument(text, where);
  var root = doc.documentElement;
  if (!issuedContactsRootMatches(root)) {
    throw new Error(where + " is not the dashboard's issued-permit contacts.");
  }
  var details = doc.getElementsByTagNameNS(CONFIG.ISSUED.CONTACTS.NAMESPACE, "Details");
  var rows = [];
  for (var i = 0; i < details.length; i++) {
    var row = attributeRow(details[i]);
    if (!row.RecordID || !row.Kind || !row.SortOrder) {
      throw new Error(where + " has an unexpected layout: a row has no RecordID, Kind or SortOrder.");
    }
    // A kind this page does not know is left out, never shown as something else.
    if (ISSUED_CONTACT_KINDS.indexOf(row.Kind) < 0) { rows.kindSkipped = (rows.kindSkipped || 0) + 1; continue; }
    rows.push(row);
  }
  rows.via = root.getAttribute("DashboardSource") || "";
  return rows;
}

function issuedContactsRootMatches(root){
  return !!root && root.localName === "Report" &&
    (root.namespaceURI === CONFIG.ISSUED.CONTACTS.NAMESPACE || root.getAttribute("Name") === CONFIG.ISSUED.CONTACTS.NAMESPACE);
}

// The name line of one contact: business and person (either may be blank),
// then its type in brackets, e.g. "Example Builders · Pat Example
// (Contractor)". The application contact's type is its section heading.
function issuedContactName(row){
  var parts = [clean(row.Business), clean(row.Name)].filter(function(v){ return !!v; });
  if (parts.length === 2 && parts[0].toLowerCase() === parts[1].toLowerCase()) parts.pop();
  var name = parts.join(" · "), type = clean(row.ContactType);
  if (row.Kind !== "application" && type) name = name ? name + " (" + type + ")" : type;
  return name;
}

// Adds the rows to the permits the issued source listed (has_isd): licensed
// professionals and record contacts to p.contacts, the application contact
// to p.designers. The same person reported twice (as a professional and as a
// record contact, say) is shown once, the first kind winning.
function mergeIssuedContactRows(permits, rows){
  var skipped = rows.kindSkipped || 0, seen = Object.create(null);
  var ordered = rows.slice().sort(function(a, b){ return (Number(a.SortOrder) || 9) - (Number(b.SortOrder) || 9); });
  ordered.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid || !permits.has(rid)) return;
    var p = permits.get(rid);
    if (!p || !p.has_isd) return;
    var phone = fmtPhone(clean(row.Phone)), email = clean(row.Email);
    var who = [clean(row.Business), clean(row.Name)].join("|").toLowerCase();
    var key = p.record_id + "|" + who + "|" + phoneDigits(phone) + "|" + email.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    addContact(row.Kind === "application" ? p.designers : p.contacts, issuedContactName(row), phone, email);
    // Headings for a permit only this view lists; a permit a review view
    // also lists keeps that view's Contractor / Designer headings.
    if (!p.has_plan && !p.has_zon && !p.has_hist && !p.has_iss && !p.has_lu) p.contact_labels = CONFIG.ISSUED.CONTACTS.LABELS;
  });
  return { rows: rows.length, skipped: skipped };
}
