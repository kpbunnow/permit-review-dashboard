// ============================================================================
// RECORDS, SUBJECTS AND EVIDENCE (foundation F1, F2, F4, F5, F6)
// ============================================================================
// The small contracts that let a permit exist, be found and carry facts
// without a review task (docs/archive/FOUNDATION_PLAN.md). Today's reports still merge
// into the permit objects of 30-permit-model.js by public record number (one
// agency, and the review tracks read those fields); what this section adds:
//
//  - identity: recordIdentity() prefers Accela's internal key over the
//    printed number, and mergeRecordFacts() refuses to join two records whose
//    verified keys differ even when their numbers match (F1);
//  - membership: which loaded sources listed a record (markSource, set by
//    combineReports). Being absent from a source is NOT evidence of anything:
//    leaving the active-review query does not mean issued, closed or deleted;
//  - lifecycle facts (recordFact / recordLifecycle): only explicit evidence
//    sets a lifecycle state, with its source, never a missing row (F1, F4);
//  - typed subjects (attachSubject / subjectsOf): source, kind, stable id,
//    parent, full timestamp and separate actors, deterministic in any arrival
//    order (F2, F5);
//  - eligibility rules (ELIGIBILITY_RULES / eligibility): decisions are pure
//    functions over facts and source state with reasons; a rule that is not
//    implemented answers "unsupported", never a guess (F4);
//  - selectors and detail sections (RECORD_SELECTORS / DETAIL_SECTIONS): a
//    record-oriented list or a Full details section is registered, not
//    branched into the generic code (F6). The product registers the
//    no-review issuance selector (5.95), the issued-permit selector and its
//    six queues (6.10, 6.38-6.43), the intake queues (6.50, 6.51) and the
//    completed-inspections section (6.33); tests register synthetic ones.

// --- F1: identity -----------------------------------------------------------

// {key, number, agency, verified}. A verified key comes from Accela's three
// internal IDs; without them the key is the normalized public number and is
// marked unverified, so callers can say a link is by number only.
function recordIdentity(p){
  var number = recordNumberKey(p && p.record_id);
  var agency = (p && p.agency) || CONFIG.ACCELA.AGENCY || "";
  if (p && p.accela_id1 && p.accela_id2 && p.accela_id3 && !identityConflict(p)) {
    return {key: "accela:" + agency + ":" + p.accela_id1 + "-" + p.accela_id2 + "-" + p.accela_id3,
            number: number, agency: agency, verified: true};
  }
  return {key: "number:" + agency + ":" + number, number: number, agency: agency, verified: false};
}

// Two records are the same record when their verified keys match, or, when
// either has no verified key, when agency and number match. Different
// verified keys (or agencies) are different records whatever the number says.
function sameRecord(a, b){
  var x = recordIdentity(a), y = recordIdentity(b);
  if (x.agency !== y.agency) return false;
  if (x.verified && y.verified) return x.key === y.key;
  return x.number === y.number && !!x.number;
}

// Join one source's facts for a record into the shared record. Fills only
// what is empty (the first source keeps a field, as takeFirst does) and
// reports conflicting values instead of overwriting them. Returns
// {merged: false, conflict: "identity"} when the two are not the same record.
function mergeRecordFacts(target, facts, source){
  if (!sameRecord(target, facts)) return {merged: false, conflict: "identity"};
  var conflicts = [];
  ["address", "description", "agency"].forEach(function(field){
    var v = facts[field];
    if (v === undefined || v === null || v === "") return;
    if (!target[field]) target[field] = v;
    else if (String(target[field]) !== String(v)) conflicts.push(field);
  });
  var parts = IDENTITY_FIELDS.map(function(field){
    if (target[field] && facts[field] && String(target[field]) !== String(facts[field])) conflicts.push(field);
    return facts[field] || "";
  });
  offerRecordIdentity(target, parts, source);
  if (source) markSource(target, source);
  return {merged: true, conflicts: conflicts};
}

// An index of records by identity, with every number pointing at the keys
// it is printed on. Looking up a number printed on two different records
// says so (ambiguous) rather than picking one.
function recordIndex(records){
  var byKey = new Map(), byNumber = new Map();
  records.forEach(function(p){
    var id = recordIdentity(p);
    byKey.set(id.key, p);
    var keys = byNumber.get(id.number) || [];
    if (keys.indexOf(id.key) < 0) keys.push(id.key);
    byNumber.set(id.number, keys);
  });
  return {byKey: byKey, byNumber: byNumber};
}
function findRecord(index, ref){
  if (index.byKey.has(ref)) return {record: index.byKey.get(ref)};
  var keys = index.byNumber.get(recordNumberKey(ref)) || [];
  if (keys.length === 1) return {record: index.byKey.get(keys[0])};
  return keys.length ? {ambiguous: true, keys: keys.slice()} : {};
}

// --- F1/F5: source membership ----------------------------------------------

// Which loaded sources listed this record in the combine that built it.
// Membership is per combine (combineReports starts each record's list
// afresh), so a source that failed, was not requested or bounded its query
// simply has no say: absence is not a tombstone.
function markSource(p, source){
  if (!p.sources) p.sources = Object.create(null);
  p.sources[source] = true;
}
function recordSources(p){ return Object.keys((p && p.sources) || {}); }

// The join key for a printed record number (F1's limited fallback for
// sources without Accela keys): case, surrounding and repeated spaces are not
// part of a number. "bld-2026-1 " and "BLD-2026-1" name the same record; any
// other difference does not.
function recordNumberKey(rid){
  return String(rid === undefined || rid === null ? "" : rid).trim().replace(/\s+/g, " ").toUpperCase();
}

// Records a merge adapter looks up or stores are the ones its rows name.
// combineReports hands each adapter this view of the shared map and marks
// membership afterwards, so adapters need no membership code of their own.
// Lookups go through the number aliases (recordNumberKey), so a source that
// prints a number differently joins the same record instead of creating a
// second one; the record keeps the number as its first source printed it,
// which is also the key of personal notes, so notes stay attached.
function membershipView(permits, touched, aliases){
  aliases = aliases || new Map();
  function resolve(id){
    var key = aliases.get(recordNumberKey(id));
    return key === undefined ? id : key;
  }
  return {
    get: function(id){ var k = resolve(id); touched[k] = true; return permits.get(k); },
    set: function(id, p){
      var k = resolve(id);
      if (!aliases.has(recordNumberKey(id))) aliases.set(recordNumberKey(id), k);
      touched[k] = true; permits.set(k, p); return this;
    },
    has: function(id){ return permits.has(resolve(id)); },
    forEach: function(fn){ permits.forEach(fn); },
    get size(){ return permits.size; }
  };
}

// --- F1/F5: identity guard and field provenance ----------------------------

// The source whose rows combineReports is merging now (null outside a
// combine). Field authority is the fixed REPORT_SOURCES order, never the
// order reports happened to arrive in: the first source that supplies a field
// keeps it (takeFirst), and every later source that offers a DIFFERENT value
// is recorded instead of being dropped silently.
var _mergingSource = null;
var IDENTITY_FIELDS = ["accela_id1", "accela_id2", "accela_id3"];

// Keep a record key as one reported tuple. Components from unrelated rows
// must never manufacture an internal key that no source actually supplied.
// Complete evidence wins over partial evidence in the fixed source order;
// every contradictory nonempty component is retained as a conflict.
function offerRecordIdentity(p, parts, source){
  source = _mergingSource || source || "unknown";
  parts = parts.map(function(v){ return clean(v); });
  if (!parts.some(function(v){ return !!v; })) return;
  if (!p.identity_evidence) {
    p.identity_evidence = [];
    var old = IDENTITY_FIELDS.map(function(f){ return p[f] || ""; });
    if (old.some(function(v){ return !!v; })) p.identity_evidence.push({source: (p.provenance || {}).accela_id1 || "unknown", parts: old});
  }
  var evidence = p.identity_evidence;
  if (!evidence.some(function(e){ return e.source === source && e.parts.every(function(v, i){ return v === parts[i]; }); })) {
    evidence.push({source: source, parts: parts.slice()});
  }
  var chosen = evidence.filter(function(e){ return e.parts.every(function(v){ return !!v; }); })[0] || evidence[0];
  if (!p.provenance) p.provenance = Object.create(null);
  p.identity_conflicts = [];
  IDENTITY_FIELDS.forEach(function(field, i){
    p[field] = chosen.parts[i];
    if (p[field]) p.provenance[field] = chosen.source;
    else delete p.provenance[field];
    evidence.forEach(function(e){
      if (p[field] && e.parts[i] && p[field] !== e.parts[i]) p.identity_conflicts.push({
        field: field, kept: p[field], keptFrom: chosen.source, offered: e.parts[i], source: e.source});
    });
  });
}

// Called by takeFirst for every field a source offers.
function noteFieldOffer(p, attr, value, kept){
  if (!_mergingSource) return;
  if (kept) {
    if (!p.provenance) p.provenance = Object.create(null);
    p.provenance[attr] = _mergingSource;
    return;
  }
  if (IDENTITY_FIELDS.indexOf(attr) < 0 || String(p[attr]) === String(value)) return;
  if (!p.identity_conflicts) p.identity_conflicts = [];
  var from = (p.provenance && p.provenance[attr]) || "unknown";
  var known = p.identity_conflicts.some(function(c){ return c.field === attr && c.offered === String(value) && c.source === _mergingSource; });
  if (!known) p.identity_conflicts.push({field: attr, kept: String(p[attr]), keptFrom: from, offered: String(value), source: _mergingSource});
}

// When sources disagree on a record's Accela key, the record is NOT claimed
// to be one verified record: its identity is unverified, no deep link is
// built from the disputed key (40-accela.js) and Full details says so. The
// rows stay on the record under its printed number, as before, so nothing
// disappears from a list.
function identityConflict(p){ return !!(p && p.identity_conflicts && p.identity_conflicts.length); }
function identityConflictText(p){
  if (!identityConflict(p)) return "";
  var names = {};
  p.identity_conflicts.forEach(function(c){
    names[c.keptFrom] = true; names[c.source] = true;
  });
  var labels = Object.keys(names).map(function(id){ return (REPORT_SOURCES[id] || {}).label || id; });
  return "Sources disagree on this record's Accela key (" + labels.join(", ") + "). Open it in Accela by its number and check.";
}

// Whether a record belongs on a review list at all. A record with any review
// track does. One with none belongs to a list only when a source that lists
// records for a section named it (REPORT_SOURCES[..].home): the active
// workflow report's permits with no reported status still appear in Building
// Code Review, as before; a record known only from a lifecycle-style source
// (home: null) is kept and can be found by identity, but is never added to a
// review list by being retained. Records built without membership (older
// callers, files) keep the earlier behaviour.
function recordHome(p){
  var sources = recordSources(p);
  if (!sources.length) return SECTIONS[0].id;
  for (var i = 0; i < sources.length; i++) {
    var d = REPORT_SOURCES[sources[i]];
    if (d && d.contract && d.contract.home) return d.contract.home;
  }
  return null;
}
// Only REVIEW tracks count here: a track declared kind: "record" (an item
// list that is not a review, F6) never puts a record on a review list.
function recordListed(p){
  var tracks = Object.keys(REVIEW_TRACKS);
  for (var i = 0; i < tracks.length; i++) {
    if (REVIEW_TRACKS[tracks[i]].kind === "record") continue;
    if (trackPresent(p, tracks[i])) return true;
  }
  return recordHome(p) !== null;
}

// --- F1/F4: lifecycle facts -------------------------------------------------

// A fact is what a source reported, with where and when: {kind, value, at,
// source}. Kinds: "issued" (recorded by mergeIssuedRows, 59a-issued.js),
// and "closed" and "expires", which only tests produce so far.
// Adapters own their input snapshots; retain an independent JSON-like copy,
// including dates, so a later source refresh cannot mutate merged evidence.
function copyEvidence(value){
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(copyEvidence);
  if (value && typeof value === "object") {
    var out = Object.create(null);
    Object.keys(value).forEach(function(k){ out[k] = copyEvidence(value[k]); });
    return out;
  }
  return value;
}
function recordFact(p, fact){
  if (!fact || !fact.kind || !fact.source) throw new Error("A record fact needs a kind and a source.");
  if (!p.facts) p.facts = [];
  var signature = subjectSignature(fact);
  if (!p.facts.some(function(f){ return subjectSignature(f) === signature; })) p.facts.push(copyEvidence(fact));
  return p;
}
function factsOf(p, kind){
  return ((p && p.facts) || []).filter(function(f){ return f.kind === kind; }).sort(compareSubjectsByTime);
}

// The lifecycle state the evidence supports: "issued" or "closed" only when a
// source reported it; otherwise "unknown" (never inferred from a missing row,
// a review leaving the active query, or elapsed days). Conflicting reports
// are returned as such.
function recordLifecycle(p){
  var kinds = ["closed", "issued"];
  for (var i = 0; i < kinds.length; i++) {
    var facts = factsOf(p, kinds[i]);
    var yes = facts.some(function(f){ return f.value === true; });
    var no = facts.some(function(f){ return f.value === false; });
    if (yes && no) return {state: "conflict", evidence: facts};
    if (yes) return {state: kinds[i], evidence: facts};
  }
  return {state: "unknown", evidence: []};
}

// --- F2/F5: typed subjects --------------------------------------------------

// A stable subject id from its keys, or null when a key is missing: the
// caller then marks the subject keyVerified: false (told apart within one
// load, not claimed to be the same subject across loads).
function subjectId(parts){
  for (var i = 0; i < parts.length; i++) if (parts[i] === undefined || parts[i] === null || parts[i] === "") return null;
  return parts.map(function(part){ return encodeURIComponent(String(part)); }).join("/");
}

function subjectTime(s){ return s && s.at instanceof Date && !isNaN(s.at.getTime()) ? s.at.getTime() : null; }
// Full time first (09:00 before 14:00 on the same day), undated last, then id
// so equal times order the same way in any arrival order.
function compareSubjectsByTime(a, b){
  var x = subjectTime(a), y = subjectTime(b);
  if (x !== y) return x === null ? 1 : y === null ? -1 : x - y;
  var i = String(a.id || a.kind || ""), j = String(b.id || b.kind || "");
  return i < j ? -1 : i > j ? 1 : 0;
}
// A canonical form, so the choice between two copies of a subject never
// depends on which arrived first.
function subjectSignature(value){
  if (value instanceof Date) return isNaN(value.getTime()) ? "null" : JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return "[" + value.map(subjectSignature).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(function(k){
      return JSON.stringify(k) + ":" + subjectSignature(value[k]);
    }).join(",") + "}";
  }
  return JSON.stringify(value) || "null";
}

// Attach one subject to a record: {source, kind, id, parent, at, actors,
// evidence}. The same source/kind/id from a repeated join row collapses to
// one: the later `at` wins, and on a tie the canonical form decides, so
// replay and arrival order give the same record. Distinct ids survive even
// with the same name (two attempts, two instances of a task).
function attachSubject(p, s){
  if (!s || !s.kind || !s.source) throw new Error("A subject needs a kind and a source.");
  if (!s.id) throw new Error("A subject needs an id (subjectId); mark it keyVerified: false when its keys are missing.");
  if (!p.subjects) p.subjects = Object.create(null);
  var list = Object.prototype.hasOwnProperty.call(p.subjects, s.kind) ? p.subjects[s.kind] : (p.subjects[s.kind] = []);
  for (var i = 0; i < list.length; i++) {
    var cur = list[i];
    if (cur.source !== s.source || cur.id !== s.id) continue;
    var a = subjectTime(cur), b = subjectTime(s);
    var newer = a === null ? b !== null : b !== null && b > a;
    if (newer || (a === b && subjectSignature(s) > subjectSignature(cur))) list[i] = copyEvidence(s);
    return p;
  }
  list.push(copyEvidence(s));
  return p;
}
function subjectsOf(p, kind){
  var subjects = (p && p.subjects) || {};
  return (Object.prototype.hasOwnProperty.call(subjects, kind) ? subjects[kind] : []).slice().sort(compareSubjectsByTime);
}
// The subjects whose parent is the given subject id (an inspection result
// under its attempt, a child task under its parent task).
function childSubjects(p, kind, parentId){
  return subjectsOf(p, kind).filter(function(s){ return s.parent === parentId; });
}

// --- F4: eligibility ----------------------------------------------------------

// Each rule: {version, owner, sources, evaluate(p, ctx) -> {state, reasons,
// unknown}}. ctx is the explicit source context (sourceContext: the as-of
// time and the source metadata); a rule reads nothing else from the page, so
// the same record, time and sources always give the same answer (F4).
// state is "eligible", "not eligible" or "unknown"; reasons and unknown list
// the evidence used and missing. Only rules agreed with staff are here; any
// other id is "unsupported" (F4: an unimplemented policy is never a guess).
var ELIGIBILITY_RULES = {
  // The Issuance rule (59-issuance.js, C1/R1): a permit at Permit
  // Issuance with current live evidence of $0, every fee invoiced, no holds,
  // no other open tasks, no Plan or Zoning Review started and left
  // unfinished (D-84; the query names those among the open tasks) and no
  // linked building permit still to be issued (D-97), and, on a building
  // permit, a licensed professional listed (D-125).
  issuance: {version: "7.87", owner: "Building Inspection (accepted in staff testing, 2026-12-08; unfinished reviews and linked building permits, the maintainer, 2026-12-26 and 2026-12-28; licensed professional, 2026-12-30)", sources: ["issuance"],
    evaluate: function(p, ctx){
      var v = issuanceVerdict(p, ctx);
      if (!v) return {state: "not eligible", reasons: ["Not at Permit Issuance"], unknown: []};
      if (v.sub === SUB_ISS_READY) return {state: "eligible", reasons: [v.text], unknown: []};
      if (v.sub === SUB_ISS_UNVERIFIED || v.sub === SUB_ISS_VERIFY) return {state: "unknown", reasons: [v.text], unknown: [v.sub]};
      return {state: "not eligible", reasons: [v.text], unknown: []};
    }}
};
// ctx: a sourceContext, or a Date (that moment with the page's sources), or
// nothing (now, the page's sources). Own rules only: "constructor" or
// "toString" are not rules.
function eligibility(ruleId, p, ctx){
  var rule = Object.prototype.hasOwnProperty.call(ELIGIBILITY_RULES, ruleId) ? ELIGIBILITY_RULES[ruleId] : null;
  if (!rule) return {state: "unsupported", rule: ruleId, reasons: ["No agreed rule for " + ruleId + "."], unknown: []};
  ctx = asSourceContext(ctx);
  var plan = sourceLoadPlan(rule.sources || []);
  var sourceIds = plan.ids.concat(Object.keys(plan.errors));
  var blocked = sourceIds.filter(function(id){
    var c = sourceCoverage(id, ctx.reports[id], ctx.now, ctx.reports);
    return c.blocked || c.state === "unsupported";
  });
  var r = blocked.length ? {state: "unknown", reasons: ["Required report coverage is incomplete; refresh or check the source notices."], unknown: blocked}
    : rule.evaluate(p, ctx);
  return {state: r.state, rule: ruleId, version: rule.version, reasons: r.reasons || [], unknown: r.unknown || [],
    asOf: ctx.now, sources: sourceIds.map(function(id){
      return {id: id, coverage: sourceCoverage(id, ctx.reports[id], ctx.now, ctx.reports).state};
    })};
}

// --- F6: selectors and detail sections ---------------------------------------

// A selector names the records a list shows: function(records, now) ->
// records. "review" is today's lists (every view's rows are then filtered by
// REVIEW_TYPES). A later record-oriented view registers its own selector
// instead of adding a branch to rendering or filtering.
var RECORD_SELECTORS = {
  review: function(records){ return records.filter(recordListed); },
  historic: function(records){ return records.filter(historicNeedsReview); },
  // Issued permits (6.10, trial): every record the issued-permit summary
  // reported, whether or not it also has reviews or an issuance task.
  issued: function(records){
    return records.filter(function(p){ return !!(p.has_isd && p.isd_item); });
  },
  // The Issued permits queues (6.38; 59a-issued.js holds the rules).
  needinsp: function(records, now){
    return records.filter(function(p){ return issuedNeedsInspection(p, now); });
  },
  nextinsp: function(records, now){
    return records.filter(function(p){ return issuedNeedsNextInspection(p, now); });
  },
  failinsp: function(records, now){
    return records.filter(function(p){ return issuedFailedNeedsFollowUp(p, now); });
  },
  expiring: function(records, now){
    return records.filter(function(p){ return issuedAboutToExpire(p, now); });
  },
  renewal: function(records, now){
    return records.filter(function(p){ return issuedNeedsRenewal(p, now); });
  },
  expired: function(records, now){
    return records.filter(function(p){ return issuedExpiredToClose(p, now); });
  },
  // Online intake (6.50, trial): every record the intake source reported.
  // 6.51: the Online Permits tab's three intake queues split the records
  // at an open Intake task (intakeQueue, 59e-intake.js).
  intake: function(records){
    return records.filter(function(p){ return intakeQueue(p) === "intake"; });
  },
  needinfo: function(records){
    return records.filter(function(p){ return intakeQueue(p) === "needinfo"; });
  },
  intakeother: function(records){
    return records.filter(function(p){ return intakeQueue(p) === "other"; });
  },
  // Certificate of Occupancy (7.26, trial): every permit the source listed;
  // the tab's cards split them (certificateVerdict, 59i-certificates.js).
  co: function(records){
    return records.filter(function(p){ return !!(p.has_cof && p.cof_item); });
  }
};
function selectRecords(selectorId, records, now){
  var fn = Object.prototype.hasOwnProperty.call(RECORD_SELECTORS, selectorId) ? RECORD_SELECTORS[selectorId] : null;
  if (!fn) throw new Error("Unknown record selector: " + selectorId);
  return fn(records, now || new Date());
}

// The records the page lists: every view declares its selector (REVIEW_TYPES
// `selector`, default "review"), and the list holds the union, in merge
// order. Each view's own rows are then picked by its track and flags, as
// before, so a view whose records have no review track needs no branch in
// rendering, filtering, counting or details (F6).
function selectViewRecords(records, now){
  var selections = new Map(), chosen = new Set();
  REVIEW_TYPES.forEach(function(v){
    var id = v.selector || "review";
    if (!selections.has(id)) selections.set(id, new Set(selectRecords(id, records, now)));
  });
  selections.forEach(function(set){ set.forEach(function(p){ chosen.add(p); }); });
  return {records: records.filter(function(p){ return chosen.has(p); }), selections: selections};
}
function viewRecords(records, now){ return selectViewRecords(records, now).records; }

// The union only decides which rows to build. Each view must still enforce
// its own selector, including when it shares a track with another view.
// A rendered snapshot caches each selector once over the complete universe;
// headless callers can supply that universe explicitly (not just one record).
function selectorAllowsRecord(p, view, records, now){
  var id = view.selector || "review";
  if (id === "review") return true; // existing review membership uses flags
  if (!records && STATE.viewSelectionUniverse && STATE.viewSelectionUniverse.has(p) && STATE.viewSelections) {
    var selected = STATE.viewSelections.get(id);
    if (selected) return selected.has(p);
  }
  return selectRecords(id, records || [p], now || new Date()).indexOf(p) >= 0;
}
function recordViewMembership(p, records, now){
  // A rendered snapshot answers from its index (viewMembershipIndex).
  if (!records && STATE.viewMembership && STATE.viewSelectionUniverse && STATE.viewSelectionUniverse.has(p))
    return STATE.viewMembership.get(p) || "";
  return REVIEW_TYPES.filter(function(v){
    return v.selector && v.selector !== "review" && selectorAllowsRecord(p, v, records, now);
  }).map(function(v){ return v.id; }).join(" ");
}
// Refactoring plan R4 (7.11): every record's view list for one snapshot,
// built by walking each selector view's own selection once, in REVIEW_TYPES
// order, instead of asking every view about every row (about 30 views for
// 50,000 issued permits: 240 ms of a refresh). Same answer as asking each
// view in turn (tests/js/refresh-reuse.test.js).
function viewMembershipIndex(selections){
  var index = new Map();
  REVIEW_TYPES.forEach(function(v){
    if (!v.selector || v.selector === "review") return;
    var selected = selections.get(v.selector);
    if (!selected) return;
    selected.forEach(function(p){
      var had = index.get(p);
      index.set(p, had ? had + " " + v.id : v.id);
    });
  });
  return index;
}
function recordViewAttrs(p){
  if (!REVIEW_TYPES.some(function(v){ return v.selector && v.selector !== "review"; })) return "";
  return ' data-view-membership="' + esc(recordViewMembership(p)) + '"';
}

// Extra Full details sections: {id, title, applies(p), html(p)}. Each is
// drawn after Reviews when it applies. A section may instead read a scoped
// source (roadmap Q4/Q5): {source, params(p), html(p, view)}; it is then
// loaded lazily for that record only, when details open (92-scoped-sources.js). A section is
// added with its view, never as a placeholder (FOUNDATION_PLAN F6).
var DETAIL_SECTIONS = [
  // PI5 and PI7 (7.90, 76-progress.js).
  { id: "related", title: "Related Records",
    applies: function(p){ return !!p && relatedRecords(p).length > 0; },
    html: function(p){ return relatedRecordsHtml(p); } },
  { id: "progress", title: "Record Progress",
    applies: function(p){ return !!p && recordProgress(p).length > 0; },
    html: function(p){ return progressHtml(p); } },
  // No-review issuance (5.95): Full details says why the permit has no review
  // and where that came from, so nobody takes a blank review as a skipped one.
  { id: "noreview", title: "Reviews",
    applies: function(p){ return !!(p && p.has_iss && p.iss_no_review); },
    html: function(p){
      return '<p class="dr-note">' + esc(issuanceReviewExplanation(p)) + '</p>';
    } },
  // Issued-permit summary (6.10, trial): the issuance facts the source reported.
  { id: "issued", title: "Issued", foldTitle: "Issued Permit Facts", fold: true, hint: "Issue date, status, type, balance, inspection summary",
    applies: function(p){ return !!(p && p.has_isd && p.isd_item); },
    html: function(p){ return issuedDetailHtml(p); } },
  // Site Plan (TRIAL-96-G): building plans approved at the same location.
  { id: "site_approvals", title: "Building Plans At This Location",
    applies: function(p){ return !!(p && p.has_lu); },
    html: function(p){ return siteApprovalsHtml(p); } },
  // Online intake (6.50, trial): what the source reported about the intake.
  { id: "intake", title: "Intake", fold: true, hint: "Filed, intake status, record status, type, balance",
    applies: function(p){ return !!(p && p.has_itk && p.itk_item); },
    html: function(p){ return intakeDetailHtml(p); } },
  // Certificate of Occupancy (7.26, trial): the fee, tasks, Finals and the
  // linked permits the tab's rules read, and what is still open.
  { id: "certificate", title: "Certificate Of Occupancy",
    applies: function(p){ return !!(p && p.has_cof && p.cof_item); },
    html: function(p){ return certificateDetailHtml(p); },
    // As the view's lead: the window's first line already lists what is open
    // and what to check by hand, so only the sign-offs stay in sight.
    leadTitle: "Sign-Offs",
    leadNote: function(p){ return certificateNoteHtml(p); },   // above it (7.78)
    lead: function(p){ return certificateSignoffs(p) + certificateUnreadableHtml(p) + certificateSourceHtml(); },
    folds: function(p){
      var others = certificateOthers(p), out = [{id: "certificate-facts", title: "Certificate Facts", count: certificateFacts(p).length,
        hint: certificateFacts(p).map(function(f){ return f[0]; }).join(", "), html: certificateFactsHtml(p)}];
      if (others.length) out.push({id: "certificate-others", title: "Other Related Records, Not Counted", count: others.length,
        hint: others.map(function(l){ return l.id; }).join(", "), html: certificateOthersHtml(p)});
      return out;
    } },
  // Completed inspections (6.33): loaded for this permit only, when Full
  // details opens on an issued permit (59c-inspections.js).
  { id: "inspections", title: "Inspections", source: "inspections", fold: true, hint: "Completed inspections",
    applies: function(p){ return !!(p && p.has_isd && p.isd_item); },
    params: function(p){ return { record: p.record_id }; },
    html: function(p, view){ return inspectionsHtml(p, view); } },
  // 7.23 (INSP2): the permit's inspections on today's routes, matched by
  // its Accela identity, each with a way to that stop (59h-arrival-controls.js).
  { id: "today_inspections", title: "Today's Inspections",
    applies: function(p){ return !!(p && ARR.registered); },
    html: function(p){ return arrivalsDetailsFor(p); } }
];
// skip: section ids a view leaves out or has already drawn (its detailLead).
function detailSectionsHtml(p, skip){
  return DETAIL_SECTIONS.filter(function(s){ return s.applies(p) && (skip || []).indexOf(s.id) < 0; }).map(function(s){
    return detailSectionHtml(s, p, "dr-extra");
  }).join("");
}
// FD1: `fold` sections hold completed work or secondary facts, opened on
// request; any other keeps its place in sight. `hint` says what is inside.
// A section loaded on opening says in its closed line how that went
// (syncScopedFold, 92-scoped-sources.js).
function detailFoldHtml(s, p){
  return drawerFoldHtml({id: s.id, title: s.foldTitle || s.title, hint: s.hint, attrs: ' data-section="' + esc(s.id) + '"',
    html: s.source ? scopedSectionHtml(s, p) : s.html(p)});
}
function detailSectionHtml(s, p, cls, asLead){
  var title = asLead && s.leadTitle || s.title;
  return '<section class="' + cls + '" data-section="' + esc(s.id) + '" aria-label="' + esc(title) + '">' +
    '<h3 class="dr-sec">' + esc(title) + '</h3>' +
    (s.source ? scopedSectionHtml(s, p) : asLead && s.lead ? s.lead(p) : s.html(p)) + '</section>';
}
// The section a view puts in place of Reviews (REVIEW_TYPES detailLead),
// when it applies to this record.
function detailLeadSection(view, p){
  return view && view.detailLead ? DETAIL_SECTIONS.filter(function(s){
    return s.id === view.detailLead && s.applies(p);
  })[0] || null : null;
}
