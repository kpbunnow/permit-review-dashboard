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
  return parseContactRowsXml(text, sourceLabel || "The issued-permit contacts", CONFIG.ISSUED.CONTACTS.NAMESPACE, "issued-permit contacts");
}

// 7.41: the Certificate of Occupancy contacts come from the same query body
// (report_scripts.record_contacts_sql), so they are read the same way.
function parseContactRowsXml(text, sourceLabel, namespace, what){
  return parseSourceRows(text, sourceLabel, {
    namespace: namespace, what: what,
    check: function(row){
      return !row.RecordID || !row.Kind || !row.SortOrder ? "a row has no RecordID, Kind or SortOrder." : "";
    },
    // A kind this page does not know is left out, never shown as something else.
    inScope: function(row){ return ISSUED_CONTACT_KINDS.indexOf(row.Kind) >= 0; },
    skipCount: "kindSkipped"
  });
}

function issuedContactsRootMatches(root){ return reportRootMatches(root, CONFIG.ISSUED.CONTACTS.NAMESPACE); }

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

// One person on one permit, for skipping a repeated contact row: business
// and name (any case), phone digits and email.
function recordContactKey(rid, row, digits, email){
  return rid + "|" + [clean(row.Business), clean(row.Name)].join("|").toLowerCase() + "|" + digits + "|" + email.toLowerCase();
}

// Headings for a permit only record views list; a permit a review view also
// lists keeps that view's Contractor / Designer headings.
function useRecordContactLabels(p){
  if (!p.has_plan && !p.has_zon && !p.has_hist && !p.has_iss && !p.has_lu) p.contact_labels = CONFIG.ISSUED.CONTACTS.LABELS;
}

// One contact row on its permit: licensed professionals and record contacts
// to p.contacts, the application contact to p.designers (digits passed on,
// IPERF 7.33).
function addRecordContactRow(p, row, phone, email, digits){
  addContact(row.Kind === "application" ? p.designers : p.contacts, issuedContactName(row), phone, email, digits);
  useRecordContactLabels(p);
}

// D-48 (maintainer, 2026-12-22): a permit in both Issued permits and Certificate of
// Occupancy takes these contacts from ONE answer, the newest that covers it.
// A Refresh reads only the open view's contacts, and both merges only add, so
// before this a person replaced or removed in Accela was still offered, and
// could be emailed, from the other view's older answer.
//   newest   when it was read (answerReadAt), then the later load, then the
//            Issued permits one; a failed read changes neither the answer
//            nor its time.
//   covers   it has a contact row for the permit, or the permit is on the
//            view's own list from the same load. A list that did not arrive
//            with it counts as it stood then. So an answer with no row says
//            the permit has no contact, but never for a permit it could not
//            have known: one the list gained after it was read.
// With no covering answer nothing is left out, and contacts of any other
// source are not touched.
var CONTACT_ANSWERS = [
  {id: "issuedContacts", list: "issued", flag: "has_isd"},
  {id: "certificateContacts", list: "certificates", flag: "has_cof"}
];
var _contactAnswers = null;

// The list rows an answer speaks for, remembered with the answer.
function contactAnswerList(source, list){
  var mine = source.covers;
  if (!mine || mine.answer !== source.snapshot || mine.readAt !== source.readAt || mine.readSeq !== source.readSeq)
    mine = source.covers = {answer: source.snapshot, readAt: source.readAt, readSeq: source.readSeq, rows: list.snapshot, settled: false};
  // Its own load's list may arrive after it; a list of a later load may not
  // change what this answer knew.
  if (!mine.settled && list.snapshot && list.readSeq === source.readSeq) { mine.rows = list.snapshot; mine.settled = true; }
  return mine.rows;
}
// The record numbers in an answer, once per answer (150,000 contact rows).
var _answerNumbers = new WeakMap();
function answerNumbers(rows){
  if (!rows) return new Set();
  var out = _answerNumbers.get(rows), last = null;
  if (out) return out;
  _answerNumbers.set(rows, out = new Set());
  rows.forEach(function(row){
    if (row.RecordID !== last) out.add(recordNumberKey(last = row.RecordID));     // a permit's rows are together
  });
  return out;
}
// Run whenever a report is stored, so an answer remembers the list of its own
// time even while no permit is in both views yet: the list of a later load
// may name a permit the answer never knew.
function noteContactCoverage(){
  _contactAnswers = null;
  CONTACT_ANSWERS.forEach(function(a){
    if (REPORT_SOURCES[a.id].snapshot) contactAnswerList(REPORT_SOURCES[a.id], REPORT_SOURCES[a.list]);
  });
}
// The loaded contact answers, newest first. has: the permits with a row in
// it; listed: the permits it speaks for.
function contactAnswers(){
  if (_contactAnswers) return _contactAnswers;
  _contactAnswers = CONTACT_ANSWERS.map(function(a){
    var source = REPORT_SOURCES[a.id];
    if (!source.snapshot) return null;
    return {id: a.id, flag: a.flag, readAt: source.readAt || 0, readSeq: source.readSeq || 0,
      has: answerNumbers(source.snapshot), listed: answerNumbers(contactAnswerList(source, REPORT_SOURCES[a.list]))};
  }).filter(function(a){ return !!a; }).sort(function(a, b){ return b.readAt - a.readAt || b.readSeq - a.readSeq; });
  return _contactAnswers;
}
// The newest of these answers that covers the permit with this number, if any.
function newestCovering(answers, key){
  for (var i = 0; i < answers.length; i++) if (answers[i].has.has(key) || answers[i].listed.has(key)) return answers[i];
  return null;
}
// Whether this answer's rows are the ones to show for permit p.
function contactAnswerUsed(p, id){
  if (!p.has_isd || !p.has_cof) return true;
  var newest = newestCovering(contactAnswers(), recordNumberKey(p.record_id));
  return !newest || newest.id === id;
}

// 7.50: whether anyone shown on a permit of both lists would differ if the
// page, drawn with the answers `drawn`, were drawn with `now`. Asked only when
// neither answer's rows changed: "unchanged" from the server says that a view
// still holds its own copy, not that the two copies agree. Every value a
// contact is built from is compared, in the order the merges file them, so
// "no" means the merges would build the same contacts. A difference that would
// not be seen (a space, say) counts as one: then the page is drawn again.
var CONTACT_FIELDS = ["Kind", "ContactType", "Business", "Name", "Phone", "Email"];
function sharedContactsDiffer(permits, drawn, now){
  var moved = new Map(), rows = Object.create(null);         // number -> the two answers' ids
  permits.forEach(function(p){
    if (!p.has_isd || !p.has_cof) return;
    var key = recordNumberKey(p.record_id), was = newestCovering(drawn, key), is = newestCovering(now, key);
    was = was ? was.id : ""; is = is ? is.id : "";
    if (was !== is) moved.set(key, [was, is]);
  });
  if (!moved.size) return false;
  CONTACT_ANSWERS.forEach(function(a){
    var mine = rows[a.id] = new Map(), last = null, key = "", list;
    contactRowsInOrder(REPORT_SOURCES[a.id].snapshot || []).forEach(function(row){
      if (row.RecordID !== last) key = recordNumberKey(last = row.RecordID);
      if (!moved.has(key)) return;
      if ((list = mine.get(key))) list.push(row);
      else mine.set(key, [row]);
    });
  });
  function of(id, key){ return (id && rows[id].get(key)) || []; }
  return Array.from(moved).some(function(m){
    var was = of(m[1][0], m[0]), is = of(m[1][1], m[0]);
    return was.length !== is.length || was.some(function(row, i){
      return CONTACT_FIELDS.some(function(f){ return (row[f] || "") !== (is[i][f] || ""); });
    });
  });
}

// Adds the rows to the permits the issued source listed (has_isd): licensed
// professionals and record contacts to p.contacts, the application contact
// to p.designers. The same person reported twice (as a professional and as a
// record contact, say) is shown once, the first kind winning.
//
// IPERF (7.33): every paint builds the permits again from every source, so
// a Refresh of only the inspection summaries merged all 150,000 contact rows
// once more (about 0.4 s), though the contacts answer was the same. A
// permit's contacts depend only on that answer's rows for it, on whether the
// issued list has it, and on what earlier sources had already filed for it.
// So the merge keeps, for the answer it last merged, each permit's finished
// lists when nothing had been filed before them, and the next merge of the
// same answer gives a permit whose lists start empty copies of those (no
// later source adds contacts). Any other answer, or a permit an earlier
// source gave contacts, is merged row by row as before. Kept: one entry per
// permit, for one answer only.
var _issuedContactMerge = null;
function bucketEmpty(bucket){
  for (var k in bucket) if (Object.prototype.hasOwnProperty.call(bucket, k)) return false;
  return true;
}
// The rows in SortOrder order (no number: 9), keeping the answer's order
// within one SortOrder: exactly a stable sort on that number, in one pass
// over 150,000 rows instead of a comparison sort.
function contactRowsInOrder(rows){
  var groups = new Map();
  rows.forEach(function(row){
    var n = Number(row.SortOrder) || 9, list = groups.get(n);
    if (!list) groups.set(n, list = []);
    list.push(row);
  });
  var keys = Array.from(groups.keys()).sort(function(a, b){ return a - b; }), out = [];
  keys.forEach(function(n){ var list = groups.get(n); for (var i = 0; i < list.length; i++) out.push(list[i]); });
  return out;
}
function mergeIssuedContactRows(permits, rows){
  var skipped = rows.kindSkipped || 0, seen = Object.create(null);
  var last = _issuedContactMerge && _issuedContactMerge.rows === rows ? _issuedContactMerge : null;
  var ordered = contactRowsInOrder(rows);
  // made: rid -> the permit whose lists started empty (its finished lists
  // once the loop ends); reused: rid -> true for permits given kept lists;
  // other: rid -> true for permits merged row by row on top of earlier ones.
  var made = new Map(), reused = Object.create(null), other = Object.create(null);
  ordered.forEach(function(row){
    var rid = clean(row.RecordID);
    if (!rid || !permits.has(rid)) return;
    var p = permits.get(rid);
    if (!p || !p.has_isd || reused[rid] || !contactAnswerUsed(p, "issuedContacts")) return;
    if (!other[rid] && !made.has(rid)) {
      if (!bucketEmpty(p.contacts) || !bucketEmpty(p.designers)) other[rid] = true;
      else {
        var kept = last && last.made.get(rid);
        if (kept) {
          p.contacts = Object.assign({}, kept.contacts);
          p.designers = Object.assign({}, kept.designers);
          useRecordContactLabels(p);
          reused[rid] = true;
          made.set(rid, p);
          return;
        }
        made.set(rid, p);
      }
    }
    var phone = fmtPhone(clean(row.Phone)), email = clean(row.Email), digits = phoneDigits(phone);
    var key = recordContactKey(p.record_id, row, digits, email);
    if (seen[key]) return;
    seen[key] = true;
    addRecordContactRow(p, row, phone, email, digits);
  });
  made.forEach(function(p, rid){ made.set(rid, {contacts: p.contacts, designers: p.designers}); });
  _issuedContactMerge = {rows: rows, made: made};
  return { rows: rows.length, skipped: skipped };
}
