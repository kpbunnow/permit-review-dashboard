// ==========================================================================
// CERTIFICATE OF OCCUPANCY CONTACTS (7.41): companion of 59i-certificates.js
// ==========================================================================
// The contacts on the listed permits (7.41; companion "certificateContacts").
// Only permits this list named are filled; it never adds a permit. A permit
// in both lists takes its contacts from the newest answer that covers it
// (contactAnswerUsed, D-48).
function parseCertificateContactsXml(text, sourceLabel){
  return parseContactRowsXml(text, sourceLabel || "The Certificate of Occupancy contacts", CONFIG.CO.CONTACTS_NAMESPACE,
    "Certificate of Occupancy contacts");
}
function certificateContactsRootMatches(root){ return reportRootMatches(root, CONFIG.CO.CONTACTS_NAMESPACE); }
function mergeCertificateContactRows(permits, rows){
  var skipped = rows.kindSkipped || 0, seen = Object.create(null), own = Object.create(null), again = [];
  contactRowsInOrder(rows).forEach(function(row){
    var rid = clean(row.RecordID), p = rid ? permits.get(rid) : null;
    if (!p || !p.has_cof || !contactAnswerUsed(p, "certificateContacts")) return;
    var phone = fmtPhone(clean(row.Phone)), email = clean(row.Email), digits = phoneDigits(phone);
    var key = recordContactKey(rid, row, digits, email);
    if (seen[key]) { again.push([p, seen[key], row, digits]); return; }
    seen[key] = row;
    if (!own[rid]) { own[rid] = true; ownContactEntries(p); }
    addRecordContactRow(p, row, phone, email, digits);
  });
  addContactRoles(again);
  return { rows: rows.length, skipped: skipped };
}
