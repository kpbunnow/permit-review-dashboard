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

// D-36 (maintainer, 2026-12-21): one person who is both Contractor and
// Applicant shows both roles. `again` holds, for each repeated row of a person
// (recordContactKey), the permit, the row that person was added from, the
// repeated one and the phone digits. Run once every entry is filed, so nothing but the roles of
// an entry already there can change: no entry, name, phone or address. The
// application contact has no role (its heading is one), so it neither gives
// nor takes any.
function addContactRoles(again){
  var filed = new Map();         // that row -> its entry, and whether that is named by roles alone
  again.forEach(function(x){
    var p = x[0], first = x[1], type = clean(x[2].ContactType), kept = clean(first.ContactType);
    if (!type || type.toLowerCase() === kept.toLowerCase() || x[2].Kind === "application" || first.Kind === "application") return;
    var name = issuedContactName(first), mine = filed.get(first);
    if (!mine) {
      var digits = x[3], mail = clean(first.Email).toLowerCase(), base = contactNameParts(name).base.toLowerCase();
      // The entry addContact filed that person under.
      var entry = Object.values(p.contacts).filter(function(c){
        return (c[2] || "").toLowerCase() === mail && phoneDigits(c[1]) === digits &&
          (!!mail || c[0] === name || contactNameParts(c[0]).base.toLowerCase() === base);
      })[0];
      if (!entry) return;
      filed.set(first, mine = {entry: entry, bare: entry[0] === name && !clean(first.Business) && !clean(first.Name)});
    }
    var text = mine.entry[0];
    // A name may itself end in brackets, and a type may hold some.
    var open = !kept && text === name ? -1 : lastBracket(text);
    var types = mine.bare ? (text ? text.split(", ") : []) : open < 0 ? [] : text.slice(open + 1, -1).split(", ");
    if (types.some(function(t){ return t.toLowerCase() === type.toLowerCase(); })) return;
    var shown = mine.bare ? "" : open < 0 ? text : text.slice(0, open).trim();
    types = types.concat([type]).join(", ");
    mine.entry[0] = shown ? shown + " (" + types + ")" : types;
  });
}
// Where the last "(...)" of a name begins, or -1 when it does not end in one.
function lastBracket(name){
  if (name.slice(-1) !== ")") return -1;
  for (var i = name.length - 1, depth = 0; i >= 0; i--) {
    var c = name.charAt(i);
    if (c === ")") depth++;
    else if (c === "(" && !--depth) return i;
  }
  return -1;
}

// The entries an earlier source filed belong to its own copy, which the next
// redraw reads again: a role added to one of them would stay after Accela
// changed it. So a permit gets its own entries before any is added to:
// each redraw's copy of the active workflow report does too (mergeMainSnapshot).
function ownContactEntries(p){
  [p.contacts, p.designers].forEach(function(bucket){
    Object.keys(bucket).forEach(function(k){ bucket[k] = bucket[k].slice(); _otherContacts.add(p); });
  });
}

// D-48 (maintainer, 2026-12-22): a permit in both Issued permits and Certificate of
// Occupancy takes these contacts from ONE answer, the newest that covers it.
// A Refresh reads only the open view's contacts, and both merges only add, so
// before this a person replaced or removed in Accela was still offered, and
// could be emailed, from the other view's older answer.
//   newest   when its read started (answerReadAt), then the later load, then the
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
function contactAnswerOf(id){ return CONTACT_ANSWERS.filter(function(a){ return a.id === id; })[0]; }

// The list rows an answer speaks for, remembered with the answer.
function contactAnswerList(source, list){
  var mine = source.covers;
  // The list of the answer's own load: not one asked for after it. The load
  // number alone does not tell, because the list's own Retry keeps it: a permit
  // that joined the list since would read "No contact on file", or lose the
  // people the other view has for it (V, 7.51).
  function own(askedAt){ return !!list.snapshot && list.readSeq === source.readSeq && !(list.askedAt > askedAt); }
  if (!mine || mine.answer !== source.snapshot || mine.readAt !== source.readAt || mine.readSeq !== source.readSeq) {
    // before: the list this very read was first loaded with, when the server
    // hands the same read out again for a later load (contactState).
    var before = mine && source.readAt && mine.answer === source.snapshot && mine.readAt === source.readAt ? mine.before || mine.rows : null;
    // Without its own list, the one on hand when it was asked for (askedList).
    var together = own(source.askedAt), then = source.askedAt ? source.askedList : list.snapshot;
    // said: the last answer before this one that was read with the list on hand
    // now (contactCover).
    var said = !mine ? null : !list.snapshot || !listReadWith(mine, list) ? mine.said :
      {answer: mine.answer, knew: mine.before || mine.rows, list: list.snapshot, readAt: mine.readAt, readSeq: mine.readSeq};
    mine = source.covers = {answer: source.snapshot, readAt: source.readAt, readSeq: source.readSeq, askedAt: source.askedAt,
      rows: together || then === undefined ? list.snapshot : then, settled: together, before: before, said: said};
  }
  // Its own load's list may arrive after it; a list asked for later may not
  // change what this answer knew.
  if (!mine.settled && own(mine.askedAt)) { mine.rows = list.snapshot; mine.settled = true; }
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
    var source = REPORT_SOURCES[a.id], list = REPORT_SOURCES[a.list];
    if (!source.snapshot) return;
    contactAnswerList(source, list);
    if (source.readAt && list.readAt && listReadWith(source.covers, list)) list.contactsWith = {list: list.readAt, contacts: source.readAt};
  });
}
// The loaded contact answers, newest first. has: the permits with a row in
// it; listed: the permits it may speak for (contactCover). Kept with a drawing,
// so the rest is as it was then: together, whether the list was read with it or
// later; before and said (contactAnswerList).
function contactAnswers(){
  if (_contactAnswers) return _contactAnswers;
  _contactAnswers = CONTACT_ANSWERS.map(function(a){
    var source = REPORT_SOURCES[a.id];
    if (!source.snapshot) return null;
    var list = REPORT_SOURCES[a.list], listed = answerNumbers(contactAnswerList(source, list)), mine = source.covers;
    return {id: a.id, flag: a.flag, readAt: source.readAt || 0, readSeq: source.readSeq || 0, has: answerNumbers(source.snapshot), listed: listed,
      together: listReadWith(mine, list), before: mine.before, said: mine.said && mine.said.list === list.snapshot ? mine.said : null};
  }).filter(function(a){ return !!a; }).sort(newerContactAnswer);
  return _contactAnswers;
}
function newerContactAnswer(a, b){ return (b.readAt || 0) - (a.readAt || 0) || (b.readSeq || 0) - (a.readSeq || 0); }
// The read by which this answer covers the permit with this number, or null:
//   it has a row for the permit, or
//   it can say that the permit has nobody: the permit is on the list it speaks
//   for, read with it or later, and joined before the answer was first read
//   (before: the server only handed it out again since), or
//   the answer before it, read with the same list, said so (said).
// An answer that cannot speak for a permit leaves the other's people (V, #362).
function contactCover(x, key){
  if (x.has.has(key)) return x;
  if (!x.listed.has(key) || (x.before && !answerNumbers(x.before).has(key))) return null;
  if (x.together) return x;
  var s = x.said;
  return s && answerNumbers(s.knew).has(key) && !answerNumbers(s.answer).has(key) ? {id: x.id, readAt: s.readAt, readSeq: s.readSeq, earlier: true} : null;
}
// The newest read among these answers that covers the permit, if any; of two
// at one time the Issued permits one.
function newestCovering(answers, key){
  var best = null;
  CONTACT_ANSWERS.forEach(function(a){
    answers.forEach(function(x){
      var read = x.id === a.id ? contactCover(x, key) : null;
      if (read && (!best || newerContactAnswer(read, best) < 0)) best = read;
    });
  });
  return best;
}
// Whether this answer's rows are the ones to show for permit p.
function contactAnswerUsed(p, id){
  if (!p.has_isd || !p.has_cof) return true;
  var newest = newestCovering(contactAnswers(), recordNumberKey(p.record_id));
  return !newest || newest.id === id;
}

// Was the list read with this answer (read: its source.covers, which keeps when
// it was first asked for) or later? The
// query names only permits of its own list at that moment, so beside an older
// list a permit without a row may have left the list, not lost its contacts
// (V on #362). One load asks for both at one time, and a request may have to
// wait its turn in the browser; but the server can hand out a copy of a list
// it read before that (fromCopy). Contacts read again alone, or beside a list
// that failed, are newer than it. settled: the answer when a read time is not
// known (a downloaded file). Two reads that counted as together stay so
// (contactsWith): a Refresh within 20 seconds is handed copies of both, which
// say nothing new, though the contacts had waited their turn after the list.
var CONTACT_READS_TOGETHER_MS = 1000;
function listReadWith(read, list){
  if (!read.askedAt || !list.askedAt) return read.settled;
  if (list.askedAt === read.askedAt && !list.fromCopy) return true;
  var pair = list.contactsWith;
  if (pair && read.readAt && pair.contacts === read.readAt && pair.list === list.readAt) return true;
  return read.readAt && list.readAt ? list.readAt >= read.readAt - CONTACT_READS_TOGETHER_MS : list.askedAt >= read.askedAt;
}
// D-71 (maintainer, 2026-12-23): the same rule for the people Permit Issuance
// (7.53) and Online intake (TRIAL-100) name. Once a contacts answer read after
// theirs covers the permit, they add nobody, also when that answer names
// nobody and can say so (contactCover). Only an answer whose view lists the
// permit now can speak for it: no other is shown. Contacts read before them are
// not touched.
var ONLINE_PEOPLE = ["issuance", "intake"];
function onlineContactsReplaced(id, rid){
  var key = recordNumberKey(rid);
  var newest = newestCovering(contactAnswers().filter(function(x){
    return answerNumbers(REPORT_SOURCES[contactAnswerOf(x.id).list].snapshot).has(key);
  }), key);
  return !!newest && newerContactAnswer(newest, REPORT_SOURCES[id]) < 0;
}
// The permits whose people one of them names and that are left out, as one text.
// It can change though no answer does: "unchanged" makes the older one newest.
function onlineReplacedNow(){
  return ONLINE_PEOPLE.map(function(id){
    return (REPORT_SOURCES[id].snapshot || []).filter(function(row){
      return onlineRowNamesSomebody(row) && onlineContactsReplaced(id, row.RecordID);
    }).map(function(row){ return id + "\t" + recordNumberKey(row.RecordID); }).sort().join("\n");
  }).filter(function(text){ return !!text; }).join("\n");
}
// TRIAL-100: an applicant issuance read after the contacts shown for these
// permits, and that they do not have (`wanted`: number -> [permit, row]). The
// applicant may have been replaced, so the older contacts are in doubt
// (contactState). The same person has the same address or the same name, or is
// shown as one entry with them (samePerson: an applicant with only a telephone).
function markUnmatchedApplicants(wanted){
  if (!wanted.size) return;
  function name(business, person){ return [clean(business), clean(person)].join("|").toLowerCase(); }
  CONTACT_ANSWERS.forEach(function(a){
    var found = new Map();                    // number -> whether one of its rows is that person
    (REPORT_SOURCES[a.id].snapshot || []).forEach(function(row){
      var key = recordNumberKey(row.RecordID), mine = wanted.get(key);
      if (!mine || !mine[0][a.flag] || !contactAnswerUsed(mine[0], a.id)) return;
      var is = mine[1], mail = clean(is.ApplicantEmail).toLowerCase(), who = name(is.ApplicantBusiness, is.ApplicantName), entry = onlineApplicantEntry(is);
      found.set(key, !!found.get(key) || (!!mail && clean(row.Email).toLowerCase() === mail) || (who !== "|" && name(row.Business, row.Name) === who) ||
        (row.Kind !== "application" && samePerson([issuedContactName(row), clean(row.Phone), clean(row.Email)], entry, phoneDigits(entry[1]))));
    });
    found.forEach(function(same, key){ if (!same) wanted.get(key)[0].iss_unmatched = true; });
  });
}
// Would a drawing now offer other people for one of the permits in which these
// two texts differ? Asked of a whole new merge, so "no" is exact.
function onlinePeopleDiffer(was, is, drawn, next){
  function set(text){ return new Set(text ? text.split("\n") : []); }
  function number(k){ return k.slice(k.indexOf("\t") + 1); }
  var a = set(was), b = set(is), moved = new Set();
  a.forEach(function(k){ if (!b.has(k)) moved.add(number(k)); });
  b.forEach(function(k){ if (!a.has(k)) moved.add(number(k)); });
  function people(p){ return p ? JSON.stringify([Object.values(p.contacts), Object.values(p.designers)]) : ""; }
  var differ = false;
  next.forEach(function(p, id){ if (!differ && moved.has(recordNumberKey(id))) differ = people(p) !== people(drawn.get(id)); });
  return differ;
}

// D-35 (maintainer, 2026-12-21): "No contact on file" only when there really
// is none. What the page can say about permit p's contacts, from the answer
// shown for it (the newest that covers it, D-48):
//   null       p is on neither list: this says nothing about it
//   current    the answer and its list were read together, and are recent
//   stale, old, file   the same, from an earlier copy or a downloaded file
//   (loading and unsupported can also speak of the read after such a copy)
//   loading, failed, unsupported, idle   no answer read so far knows p
//   unsure     the answer has nobody for p, and p's list was last read
//              before it (it failed, or only the contacts were refreshed):
//              p may have left that list, not lost its contact (#329). Also
//              a person of one view's older answer, when the other view's
//              newer one does not cover p, in every view. And contacts older
//              than an issuance answer whose applicant they lack
// Until this, all of these read "No contact on file", or nothing at all on
// the row, which staff take to mean the same.
var _drawnContacts = null;                 // the answers the records on screen were built from
function noteDrawnContacts(){
  _drawnContacts = {};
  CONTACT_ANSWERS.forEach(function(a){
    _drawnContacts[a.id] = REPORT_SOURCES[a.id].snapshot;
  });
  _drawnContacts.answers = contactAnswers();
}
// Is a person on screen in doubt by the answers the screen was drawn from (doubt,
// contactState): named by the answer shown, while a newer one was read that did
// not cover the permit, or only as of a read before the one shown?
// Returns the answer that names them.
function drawnInDoubt(p, key){
  var read = _drawnContacts.answers.filter(function(x){ return p[x.flag]; });
  // An applicant only a newer issuance answer names (TRIAL-100) is in doubt beside any of them.
  var cover = newestCovering(read, key), shown = cover && read.filter(function(x){ return x.id === cover.id; })[0];
  var names = p.iss_unmatched ? read.filter(function(x){ return x.has.has(key); })[0] :
    shown && shown.has.has(key) && newerContactAnswer(read[0], shown) < 0 ? shown : null;
  return names ? contactAnswerOf(names.id) : null;
}
function contactState(p, now){
  var own = CONTACT_ANSWERS.filter(function(a){ return p[a.flag]; });
  if (!own.length) return null;
  function source(a){ return REPORT_SOURCES[a.id]; }
  // An answer that arrived and waits for the redraw: with a copy on screen
  // that copy still answers, as during any refresh.
  var waiting = _drawnContacts && own.filter(function(a){ return source(a).snapshot !== _drawnContacts[a.id]; });
  // Not a person who was in doubt there: the read that settles it is not drawn yet.
  var doubted = waiting && waiting.length && drawnInDoubt(p, recordNumberKey(p.record_id));
  if (doubted) return {state: "loading", from: doubted, of: own, doubt: true};
  if (waiting && waiting.length)
    return {state: waiting.some(function(a){ return !_drawnContacts[a.id]; }) || !contactCount(p) ? "loading" : "current"};
  var key = recordNumberKey(p.record_id), found = null;
  var answers = contactAnswers().filter(function(x){ return p[x.flag]; }), cover = newestCovering(answers, key);
  if (cover) {
    var by = contactAnswerOf(cover.id), ownList = REPORT_SOURCES[by.list];
    // Contacts that were slow are asked for once more when they are drawn
    // (reloadOnOpen): then the read before may say it, for one read's time,
    // but not of a person an issuance or Intake answer named between the two,
    // or in the very moment of the first (V, #377): that person is offered too
    // (onlineContactsReplaced).
    found = {of: by, sure: !cover.earlier || (source(by).readSeq === ownList.readSeq && !ownList.error &&
      source(by).askedAt - ownList.askedAt <= source(by).timeoutMs && !(contactCount(p) && ONLINE_PEOPLE.some(function(id){
        var online = REPORT_SOURCES[id];
        return online.snapshot && newerContactAnswer(online, cover) <= 0 && newerContactAnswer(source(by), online) < 0 && answerNumbers(online.snapshot).has(key);
      })))};
  } else {
    // No answer covers p. The newest that lists it cannot be confirmed, unless
    // it was only handed out again since p joined: then it is not loaded.
    var listing = answers.filter(function(x){ return x.listed.has(key); })[0];
    if (listing && !(listing.before && !answerNumbers(listing.before).has(key))) found = {of: contactAnswerOf(listing.id), sure: false};
  }
  // A permit on both lists shows the other view's people (D-48) when the open
  // view's own contacts do not speak for it. The read staff just asked for is
  // the one spoken of, in the views that read it:
  //   missed  it could not be read after the answer shown (V, #348)
  //   gap     it was read after that answer and does not cover p: p joined the
  //           list since, or its contact was removed. The page cannot tell which,
  //           so the person stays and is never shown as if current (V, 7.51).
  // That person is in doubt wherever they are offered, so every view says what
  // the view that found the gap says (TRIAL-85), except one whose own contacts
  // are the ones shown and failed: it says that. With nobody to offer, the
  // other views speak of their own answer.
  var here = [], missed = [], gap = [], doubt = [];
  if (own.length > 1) {
    var read = sourcesNeeded();
    if (found && answerNumbers(source(found.of).snapshot).has(key)) doubt = own.filter(function(a){
      return a !== found.of && source(a).snapshot && newerContactAnswer(source(a), source(found.of)) < 0;
    });
    var ownTrouble = found && read.indexOf(found.of.id) >= 0 && source(found.of).error;
    here = own.filter(function(a){ return read.indexOf(a.id) >= 0 || (doubt.indexOf(a) >= 0 && !ownTrouble); });
  }
  if (found) here.forEach(function(a){
    if (a === found.of) return;
    if (source(a).error && !(source(found.of).askedAt >= source(a).failedAt)) missed.push(a);
    else if (source(a).snapshot && newerContactAnswer(source(a), source(found.of)) < 0) gap.push(a);
  });
  // What the last read came to, by the same rule as the note above the list
  // (coverageOwnState): a newer format stays unreadable however often it is
  // asked for, and while a failed read is tried again it is loading.
  function problem(sources){
    var all = sources.filter(function(x){ return !!x.error; });
    if (all.length && all.every(function(x){ return x.error.unsupported; })) return "unsupported";
    if (all.some(function(x){ return x.loading && !x.error.unsupported; })) return "loading";
    return all.length ? "failed" : "";
  }
  var failing = here.filter(function(a){ return !!source(a).error; }), shown = found && found.of;
  var kept = !missed.length && gap.length ? shown : null;       // the older answer whose people stay
  if (kept) found = {of: gap[0], sure: false};
  // When the shown answer's source fails too, or none covers p, the open view's own trouble comes first.
  var asked = missed.length ? missed : failing.length && (!found || source(found.of).error) ? failing : found ? [found.of] : own;
  var wrong = problem(asked.map(source));
  function say(state, more){ return Object.assign({state: state, from: kept, of: own, doubt: doubt.length > 0 || !!p.iss_unmatched}, more); }
  if (found && found.sure) {
    // A refresh over a good copy does not make the copy on screen less good, and
    // one that failed does not make a downloaded file a copy of its load time.
    var state = wrong === "unsupported" || wrong === "loading" ? wrong : source(shown).source === "file" ? "file" : wrong ? "stale" :
      p.iss_unmatched ? "unsure" : freshnessState(Object.assign(reportMeta(source(shown)), {loading: false}), now);
    return say(CONTACT_STATE_TEXT[state] ? state : "current", {at: source(shown).at, from: shown});
  }
  var list = found && REPORT_SOURCES[found.of.list], unread = list ? problem([list]) : "";
  if ((found ? asked.concat([found.of]) : own).map(source).some(function(x){ return x.loading && !(x.error && x.error.unsupported); }) ||
      (list && list.loading && unread !== "unsupported")) return say("loading");
  if (wrong) return say(wrong);
  return found ? say("unsure", {list: list.label, error: unread}) : say("idle");
}
function contactCount(p){ return Object.keys(p.contacts).length + Object.keys(p.designers).length; }

// The sentence for that state, in the Contact panel and Full details. Text
// only (callers escape it); "" when the contacts need no remark. With some
// contacts from another report on the permit it speaks of the others.
var UNREADABLE = " cannot be read by this version of the dashboard. ", UPDATE_ADVICE = "Close and reopen the dashboard or ask for an update.";
var CONTACT_STATE_TEXT = {
  loading: function(s, x){ return x.who + " are still loading."; },
  failed: function(s, x){ return x.who + (x.shown ? " could not be refreshed. " : " could not be loaded. ") + contactAdvice(s, "to try again"); },
  unsupported: function(s, x){ return x.who + UNREADABLE + UPDATE_ADVICE; },
  idle: function(s, x){ return x.who + " are not loaded yet. " + contactAdvice(s, "to load them"); },
  unsure: function(s, x){
    var newer = s.error === "unsupported";
    return (s.error ? "The " + s.list + " list" + (newer ? UNREADABLE : " could not be refreshed. ") : "") + x.who + " cannot be confirmed. " +
      (newer ? UPDATE_ADVICE : contactAdvice(s, "to try again"));
  },
  stale: function(s, x){
    var time = freshTime(s.at, x.now);
    return x.who + " could not be refreshed" + (x.shown ? "; the copy shown is from " + time + ". " : ". The copy from " + time + x.none + " ") +
      contactAdvice(s, "to try again");
  },
  old: function(s, x){
    return x.who + " were last loaded " + freshAgo(s.at, x.now) + (x.shown ? ". " : ", with" + x.none.slice(4) + " ") + contactAdvice(s, "to check again");
  },
  file: function(s, x){
    return (x.shown ? "Contacts are from a downloaded file." : "The downloaded file" + x.none) + " A downloaded copy does not say when the report was run.";
  }
};
// What to do about it, true where it is read: Refresh data reads these
// contacts only while a view of their own list is open (sourcesNeeded), so in
// any other view it would change nothing, and the sentence names that view. For
// a permit on both lists either one will do: the newest answer is shown.
function contactAdvice(s, purpose){
  var read = sourcesNeeded(), of = s.of || [];
  if (!of.length || of.some(function(a){ return read.indexOf(a.id) >= 0; })) return "Refresh data " + purpose + ".";
  // Not the view whose contacts are in a newer format: refreshing cannot help there.
  var use = of.filter(function(a){ var e = REPORT_SOURCES[a.id].error; return !(e && e.unsupported); })[0] || of[0];
  return "Open " + REPORT_SOURCES[use.list].label + " and refresh data there " + purpose + ".";
}
// The permits another report gave a contact too (noted by the merges).
var _otherContacts = new WeakSet();
function contactNote(p, now){
  var s = contactState(p, now), some = contactCount(p) > 0, text = s && CONTACT_STATE_TEXT[s.state];
  if (!text) return some ? "" : "No contact on file";
  // shown: people of this answer are among those on the page.
  var copied = some && !!s.from;
  var shown = copied && answerNumbers(REPORT_SOURCES[s.from.id].snapshot).has(recordNumberKey(p.record_id));
  // In a view that does not read these contacts and has its own for the permit,
  // the age of this copy is no remark about what staff came to see. A person
  // who may have been removed is (doubt).
  if (copied && !s.doubt && (!shown || _otherContacts.has(p))) {
    var read = sourcesNeeded();
    if (!s.of.some(function(a){ return read.indexOf(a.id) >= 0; })) return "";
  }
  return text(s, {who: some && !shown ? "Other contacts" : "Contacts", shown: shown, now: now,
    none: some ? " has no other contact for this permit." : " has no contact for this permit."});
}
// Whether the page can say that p has no contact, so its row needs no
// Contact button (6.21).
function noContactOnFile(p, now){
  if (contactCount(p)) return false;
  var s = contactState(p, now);
  return !s || s.state === "current";
}

// Whether anyone shown on a permit of both lists would differ if the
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
// record contact, say) is shown once, in the first kind's place, with every
// role (addContactRoles).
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
  var skipped = rows.kindSkipped || 0, seen = Object.create(null), again = [];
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
      if (!bucketEmpty(p.contacts) || !bucketEmpty(p.designers)) { other[rid] = true; ownContactEntries(p); }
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
    if (seen[key]) { again.push([p, seen[key], row, digits]); return; }
    seen[key] = row;
    addRecordContactRow(p, row, phone, email, digits);
  });
  addContactRoles(again);
  made.forEach(function(p, rid){ made.set(rid, {contacts: p.contacts, designers: p.designers}); });
  _issuedContactMerge = {rows: rows, made: made};
  return { rows: rows.length, skipped: skipped };
}
