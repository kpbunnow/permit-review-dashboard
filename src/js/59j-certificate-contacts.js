// ==========================================================================
// CERTIFICATE OF OCCUPANCY CONTACTS (7.41): companion of 59i-certificates.js
// ==========================================================================
// The contacts on the listed permits (7.41; companion "certificateContacts").
// Only permits this list named are filled; it never adds a permit. A permit
// the Issued permits contacts already filled (it is in both lists) gets the
// same people once: addContact keeps one entry per name, phone and email.
function parseCertificateContactsXml(text, sourceLabel){
  return parseContactRowsXml(text, sourceLabel || "The Certificate of Occupancy contacts", CONFIG.CO.CONTACTS_NAMESPACE,
    "Certificate of Occupancy contacts");
}
function certificateContactsRootMatches(root){ return reportRootMatches(root, CONFIG.CO.CONTACTS_NAMESPACE); }
function mergeCertificateContactRows(permits, rows){
  var skipped = rows.kindSkipped || 0, seen = Object.create(null);
  contactRowsInOrder(rows).forEach(function(row){
    var rid = clean(row.RecordID), p = rid ? permits.get(rid) : null;
    if (!p || !p.has_cof) return;
    var phone = fmtPhone(clean(row.Phone)), email = clean(row.Email), digits = phoneDigits(phone);
    var key = rid + "|" + [clean(row.Business), clean(row.Name)].join("|").toLowerCase() + "|" + digits + "|" + email.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    addRecordContactRow(p, row, phone, email, digits);
  });
  return { rows: rows.length, skipped: skipped };
}
