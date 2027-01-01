// ============================================================================
// DAILY WORK — report facts plus clearly personal, browser-local tracking.
// Never writes workflow state or shares a personal note with another user.
// ============================================================================
var WORK_KEY = "permit-dash-work-v1";
var WORK = {
  person: "",
  bucket: "action",
  search: "",
  page: 1,
  open: false,
  layout: "cards",
  drill: null,
  personal: Object.create(null),
  drafts: Object.create(null),
  expanded: new Set(),
  sources: Object.create(null),
  events: [],
  observationNotice: "",
  fullSources: new Map(),
  storageError: ""
};
// Personal notes/backups stay version 1. Only replaceable observations use
// envelope 2, so older releases refuse to overwrite their newer history.
var WORK_HISTORY_VERSION = 2;
var WORK_OBSERVATION_VERSION = 1;
function workStorageMessage(){
  // A successful note write cannot restore a report skipped by observeWork.
  var full = [];
  WORK.fullSources.forEach(function(person, source){
    if (person === WORK.person) full.push(REPORT_SOURCES[source].label);
  });
  var capacity = full.length ? "Personal history capacity reached. Changes were not tracked for " + full.join(", ") + "." : "";
  return [WORK.storageError || WORK.observationNotice, capacity].filter(Boolean).join(" ");
}
function workObservationContract(source, meta){
  return {version: WORK_OBSERVATION_VERSION, identity: 2, signature: 3, schema: (meta && meta.schema) || null};
}
function workValidateHistory(history){
  if (!history || (history.version !== 1 && history.version !== WORK_HISTORY_VERSION)) throw new Error("Unsupported observation history");
  if (history.version === WORK_HISTORY_VERSION && (!history.sources || typeof history.sources !== "object" || Array.isArray(history.sources) || !Array.isArray(history.events))) throw new Error("Damaged observation history");
  Object.keys(history.sources || {}).forEach(function(id){
    if (history.version === WORK_HISTORY_VERSION && !Object.prototype.hasOwnProperty.call(REPORT_SOURCES, id)) throw new Error("Unsupported observation source");
    var c = history.sources[id] && history.sources[id].contract;
    if (!c) return; // recognized unversioned legacy baseline
    var provider = REPORT_SOURCES[id], max = provider && (provider.contract || {}).schema;
    if (!provider || c.version !== WORK_OBSERVATION_VERSION || !(Number.isInteger(c.identity) && c.identity >= 1 && c.identity <= 2) ||
        !(Number.isInteger(c.signature) && c.signature >= 1 && c.signature <= 3) || (c.schema !== null && (!Number.isInteger(c.schema) || c.schema < 1 || c.schema > max))) {
      throw new Error("Unsupported observation contract");
    }
  });
  return history;
}

var WORK_BUCKETS = {
  quality: "Data Checks",
  due: "Follow-Ups Due",
  action: "Needs My Action",
  warning: "Approaching / Past Warning",
  handoff: "Ready For Handoff",
  colleagues: "Other Open Reviews",
  applicant: "Waiting On Applicant",
  followup: "Follow-Ups",
  watch: "Watchlist",
  changes: "Changes",
  all: "All Reported Work",
  team: "Team Workload"
};
// A follow-up date as stored: "YYYY-MM-DD" for a real calendar day, else "".
// Round-tripping through parseDate rejects impossible days such as 2026-02-31.
function workDate(value){
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return "";
  var d = parseDate(value);
  return d && workDay(d) === value ? value : "";
}
// Local calendar day as "YYYY-MM-DD" (the same form follow-ups are stored in,
// so they compare as plain strings).
function workDay(d){
  return dateKey(d);
}
// Read saved personal tracking and change history. Anything malformed is
// dropped field by field; an unknown history version is refused rather than
// guessed at (see 64-work-storage.js for the write side).
function workLoad(){
  try {
    var saved = JSON.parse(localStorage.getItem(WORK_KEY) || "null");
    if (!saved || saved.version !== 1) return;
    workLoadSettings(saved);
    workValidateHistory(saved);
    var history = localStorage.getItem(WORK_HISTORY_KEY);
    if (history) {
      var parsed = JSON.parse(history);
      workValidateHistory(parsed);
      saved.sources = parsed.sources;
      saved.events = parsed.events;
    }
    workLoadSources(saved.sources);
    workLoadEvents(saved.events);
  } catch (ignored) {
    WORK.storageError = "Personal tracking was loaded where readable; unsupported or damaged observation history was preserved. Update the dashboard or recover a backup before replacing it.";
  }
}

// Settings and personal records, each field checked and clipped to its
// limit; then the copy just read becomes this window's merge base.
function workLoadSettings(saved){
  WORK.person = typeof saved.person === "string" ? saved.person.slice(0, 150) : "";
  WORK.open = saved.open === true;
  WORK.layout = saved.layout === "table" ? "table" : "cards";
  if (saved.personal && typeof saved.personal === "object" && !Array.isArray(saved.personal)) {
    Object.keys(saved.personal)
      .slice(0, CONFIG.WORK.MAX_PERSONAL)
      .forEach(function(id){
        var p = saved.personal[id];
        if (!p || typeof p !== "object") return;
        WORK.personal[id] = {
          watch: p.watch === true,
          followup: workDate(p.followup),
          note: typeof p.note === "string" ? p.note.slice(0, CONFIG.WORK.NOTE_LENGTH) : "",
          doing: p.doing === true
        };
      });
  }
  // What was just read is the merge base for this window's next save.
  WORK_BASE = workClone({
    personal: WORK.personal,
    person: WORK.person,
    open: WORK.open,
    layout: WORK.layout
  });
}

// The last snapshot per report (for change tracking).
function workLoadSources(sources){
  // History is local observation, not an authoritative workflow audit log.
  if (sources && typeof sources === "object")
    Object.keys(REPORT_SOURCES).forEach(function(id){
      var s = sources[id];
      if (
        !s ||
        typeof s.at !== "string" ||
        !s.items ||
        typeof s.items !== "object" ||
        Array.isArray(s.items)
      )
        return;
      // Every stored item is re-checked field by field: storage may hold a
      // write from an older version, or a damaged one, and a bad item must
      // drop out alone rather than break the whole panel.
      var keys = Object.keys(s.items);
      if (keys.length > CONFIG.WORK.MAX_SNAPSHOT_TASKS) return;
      var items = Object.create(null);
      keys.forEach(function(key){
        var t = s.items[key];
        if (
          t &&
          typeof t.record === "string" &&
          typeof t.label === "string" &&
          typeof t.signature === "string" &&
          typeof t.summary === "string"
        )
          items[key] = {
            record: t.record,
            label: t.label,
            signature: t.signature,
            summary: t.summary,
            first: typeof t.first === "string" ? t.first : s.at,
            evidence: t.evidence && typeof t.evidence === "object" ? workClone(t.evidence) : null
          };
      });
      WORK.sources[id] = { at: s.at, items: items, contract: s.contract ? workClone(s.contract) : null,
        revision: typeof s.revision === "string" ? s.revision : "", provenance: s.provenance ? workClone(s.provenance) : null,
        person: typeof s.person === "string" ? s.person : null,
        observed: typeof s.observed === "string" ? s.observed : "",
        unsure: Array.isArray(s.unsure) ? s.unsure.filter(function(key){ return typeof key === "string"; }).slice(0, CONFIG.WORK.MAX_SNAPSHOT_TASKS) : [] };
    });
}

// Change entries, newest MAX_EVENTS kept.
function workLoadEvents(events){
  if (Array.isArray(events))
    WORK.events = events
      .filter(function(e){
        return (
          e &&
          typeof e.id === "string" &&
          typeof e.record === "string" &&
          typeof e.text === "string" &&
          typeof e.at === "string"
        );
      })
      .slice(-CONFIG.WORK.MAX_EVENTS);
}
// Change alerts belong to the person whose baseline produced them. Older
// unscoped events stay stored, never guessed to belong to the current name.
function workEventsForPerson(){
  // An entry saved under another spelling of the person is theirs (6.34).
  return WORK.person ? WORK.events.filter(function(e){ return staffName(e.person) === WORK.person; }) : [];
}
// One record's tasks across every track, tagged with the report they came
// from. Cached per record per day: ages change at midnight, report data only
// changes with a new renderAll (which replaces the record objects).
function workTasks(p){
  var cache = STATE.workTaskCache,
    day = STATE.today.getTime();
  if (cache && STATE.byId && STATE.byId.get(p.record_id) === p) {
    var entry = cache.get(p);
    if (entry && entry.day === day) return entry.tasks;
    var tasks = calculateWorkTasks(p);
    cache.set(p, { day: day, tasks: tasks });
    return tasks;
  }
  return calculateWorkTasks(p);
}
// `key` identifies a task across loads for change tracking: a task's own key
// (a Site Plan task's label, or label and instance; its id is positional
// within one report), else its id.
function calculateWorkTasks(p){
  var out = [];
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    // Tracks, rather than views, prevent Sign/Zoning double counting.
    if (track === "lu" && !landUseRecordOpen(p)) return;
    // A record track (issued permits, intake) lists records, not tasks
    // anyone holds: its items are always "open", so counting them made every
    // issued permit waiting work on Team workload (6.64).
    if (REVIEW_TRACKS[track].kind === "record") return;
    var tasks = tasksFor(p, track);
    if (!tasks.length) return;
    var source = trackReport(track);
    tasks.forEach(function(t){
      out.push(
        Object.assign({}, t, {
          // Ownership is the CURRENT assignee only (roadmap A3). A last actor
          // from the report ("assignment unknown") is not an owner: such a
          // task counts as "Unassigned / not reported", never as theirs.
          rev: taskOwner(t).name,
          lastActor: taskOwner(t).actor,
          record: p.record_id,
          key: JSON.stringify([p.record_id, track, t.key || t.id]),
          legacyKey: t.legacyKey ? JSON.stringify([p.record_id, track, t.legacyKey]) : "",
          source: source
        })
      );
    });
  });
  return out;
}
// The person part of a task's line in the work panel: the current assignee,
// or - with nobody assigned or the assignment not reported (A3) - the last
// person who acted, said as such (6.32: staff want the name, not "Not
// assigned"), or `none`. "(from approval)" was dropped in 6.32 at staff
// request; the narrow approval rule itself is unchanged.
function workPersonText(t, none){
  if (t.rev) return t.rev;
  var actor = t.lastActor || t.actionBy;
  if (actor) return actor + (t.assignment === "conflict" ? " (check in Accela)" : " (last action)");
  return none || "Unassigned / not reported";
}
// Whose move it is: "ours", "applicant", "pickup", "done" or "other".
function workOwner(t){
  return stageOwner(t.cat, t.sub, t.track);
}
// Open = still work for someone. Site Plan relies on the explicit task flags
// (active and not complete), never on approved-looking status text.
function workOpen(t){
  // A task-list track decides from its workflow flags (Site Plan; roadmap
  // R3), the same rule its view's filters use.
  if ((REVIEW_TRACKS[t.track] || {}).taskOpen) return trackTaskOpen(t.track, t);
  return workOwner(t) !== "done" && t.cat !== CAT_READY;
}
// Evidence-based handoffs only: LM readiness (every activated subtask
// explicitly complete) and Permit Issuance. Nothing is inferred from text.
// `lost`: its reports that are not current; then it stays a reported fact and
// `doubt` says what to check first. Issuance is never ready on an old copy.
function workHandoffs(p, tasks){
  var out = [];
  var ready = landReadinessFor(p);
  var lost = ready.ready ? taskSourcesLost(p, {track: "lu"}, false, intelContext(new Date(), STATE.reports || {})) : [];
  if (ready.ready)
    out.push({
      type: "LM verification", lost: lost,
      doubt: identityConflict(p) ? INTEL_IDENTITY_ACTION + ". " : lost.length ? INTEL_SOURCE_ACTION + ". " + notCurrentText(lost) + ". " : "",
      reason: "Active LM parent; every activated subtask explicitly complete.",
      owner:
        (ready.parentId
          ? (
              tasks.filter(function(t){
                return t.id === ready.parentId && t.track === "lu";
              })[0] || {}
            ).rev
          : "") || "Next owner not reported"
    });
  var verdict = issuanceVerdict(p);
  if (verdict && verdict.sub === SUB_ISS_READY)
    out.push({type: "Permit issuance", lost: [], doubt: "", reason: verdict.text,
      owner: ((p.iss_tasks || [])[0] || {}).reviewer || "Next owner not reported"});
  return out;
}
// The "Next action and team" block in Full details, once a name is chosen.
function workContextHtml(p){
  if (!WORK.person) return "";
  var tasks = workTasks(p);
  return (
    '<section class="work-context"><h3>Next Action And Team</h3><p>' +
    esc(workNext(p, tasks, WORK.person)) +
    "</p>" + (tasks.some(workOpen) ? "<p>Other open reviews may run in parallel; they are not necessarily blockers.</p>" : "") +
    workTeamHtml(tasks) +
    "</section>"
  );
}
// What the person should do next: their own open work first, then handoffs, then
// what the record is waiting on. Parallel reviews are not called blockers.
// Work is advised only where the reports that say so are current (ARCH-07):
// each task's own, so another report being old takes nothing away. What an old
// copy says stays named, with what to check first. `firm`: something in the
// text may be acted on now.
// `step`: the record's own next step where no review is open (ARCH-08); Full
// Details has it in its first line, so only the other surfaces add it.
function workNext(p, tasks, person){
  var a = workAdvice(p, tasks, person);
  return a.text + (a.step ? " Next step of the record: " + a.step + "." : "");
}
function workAdvice(p, tasks, person){
  if (identityConflict(p)) return {text: INTEL_IDENTITY_ACTION + ". " + intelIdentityWhy() + ".", firm: false};
  var ctx = intelContext(new Date(), STATE.reports || {}), said = [], unsure = null, firm = false, own = false, step = "";
  function doubt(names, lost, yours){
    unsure = unsure || (yours ? "Reported as yours: " + names + ". " : "") + INTEL_SOURCE_ACTION + ", before acting on " + (yours ? "it" : names) +
      ". " + notCurrentText(lost) + ".";
  }
  function once(list){ return list.filter(function(x, i){ return list.indexOf(x) === i; }); }
  function names(list){ return once(list.map(function(t){ return t.label; })).join(", "); }
  // Says it of the tasks whose reports are current; `owner`: who has the task
  // is part of what is said.
  function ask(list, owner, yours, text){
    var lost = [], open = list.filter(function(t){
      var bad = taskSourcesLost(p, t, owner, ctx);
      lost = lost.concat(bad);
      return !bad.length;
    });
    if (open.length) { said.push(text(names(open), open.length < list.length)); firm = true; }
    if (open.length < list.length) doubt(names(list.filter(function(t){ return open.indexOf(t) < 0; })), once(lost), yours);
    return open.length > 0;
  }
  function done(){ return {text: (own ? said.concat(unsure || []) : [].concat(unsure || [], said)).join(" "), firm: firm, step: step}; }
  var open = tasks.filter(workOpen);
  own = ask(open.filter(function(t){ return !!person && t.rev === person && workOwner(t) === "ours"; }), true, true,
    function(what){ return "Your next action: review " + what + "."; });
  if (own) return done();
  // A task whose current assignment is not reported is never called "yours"
  // (A3); the last actor is told what is known instead.
  var actedLast = open.filter(function(t){
    return person && t.assignment === "unknown" && t.lastActor === person && workOwner(t) === "ours";
  });
  if (actedLast.length) {
    said.push("You acted last on " + names(actedLast) + "; its current assignment is not reported. Check Accela before treating it as yours.");
    return done();
  }
  var handoffs = workHandoffs(p, tasks), ready = handoffs.filter(function(h){ return !h.lost.length; });
  if (ready.length) {
    said.push("Ready for " + ready.map(function(h){ return h.type; }).join(", ") + "; verify current workflow in Accela.");
    firm = true;
    return done();
  }
  if (handoffs.length) doubt(handoffs[0].type, handoffs[0].lost);
  // Says itself when its data is not current, and why it is not ready.
  var issuance = issuanceVerdict(p);
  if (issuance) { said.push(issuance.text); firm = ctx.issuance; return done(); }
  if (ask(open.filter(function(t){ return workOwner(t) === "applicant"; }), false, false,
    function(){ return "Follow up on reported applicant revisions when appropriate."; })) return done();
  if (ask(open.filter(function(t){ return taskOwner(t).state === "unassigned"; }), true, false,
    function(){ return "Review assignment needed for an open task."; })) return done();
  if (open.some(function(t){ return t.assignment === "conflict"; }))
    said.push("The reports disagree on this record; check its assignment in Accela.");
  else if (open.some(function(t){ return t.assignment === "unknown"; }))
    said.push("Current assignment is not reported for an open task; check Accela.");
  else if (open.length && !unsure)
    ask(open, true, false, function(what, some){ return "Review " + (some ? what : "the reported open tasks") + " and coordinate with the assigned staff."; });
  else if (!unsure) {
    // Nothing is open (ARCH-08). It rests on the reports of the finished tasks;
    // without a task, on those that list the record; in no list, the main one.
    var views = searchAllViewsFor(permitMembershipRow(p), p, REVIEW_TYPES);
    var lost = once((tasks.length ? tasks : views.length ? views : REVIEW_TYPES.slice(0, 1)).reduce(function(ids, x){
      return ids.concat(taskSourcesLost(p, {track: x.track}, false, ctx));
    }, []));
    if (lost.length) { doubt("this record", lost); return done(); }
    said.push(landUseUnnamedTask(p) || landUseNoTaskWords(p) ? noOpenTasksText(p) : "No open review tasks are reported.");
    // A review could be open in a report that is not here.
    var missing = p.has_lu ? [] : ["main", "historic", "tasks"].filter(function(id){ return intelSourceState(id, ctx) !== "current"; });
    if (missing.length) said.push(notCurrentText(missing) + ".");
    var found = recordFindings(p, views, ctx).filter(function(f){ return f.leads; })[0];
    if (decisionInDoubt(found)) said.push(found.action + ". " + found.explanation.replace(/\.$/, "") + ".");
    else if (found) step = found.action;
  }
  return done();
}
// Called only for a successful server snapshot. Baselines are per source so
// progressive loads, partial failures and downloaded files cannot remove work.
// `elsewhere` (6.29): tasks still reported but no longer the chosen
// person's, so a reassignment away reads as one, with the new holder.
function workDiff(previous, items, ignored, elsewhere){
  ignored = ignored || new Set();
  elsewhere = elsewhere || Object.create(null);
  var changes = [];
  if (!previous) return changes;
  Object.keys(items).forEach(function(key){
    if (ignored.has(key)) return;
    var a = previous[key],
      b = items[key];
    // The wording reports what the REPORT shows, never what happened in
    // Accela: a task can leave a report for many reasons besides completion.
    if (!a) changes.push({ record: b.record, text: "Newly reported: " + b.label });
    else if (a.signature !== b.signature)
      changes.push({ record: b.record, text: "Reported change: " + b.label + " — " + b.summary });
  });
  Object.keys(previous).forEach(function(key){
    if (ignored.has(key) || Object.prototype.hasOwnProperty.call(items, key)) return;
    if (elsewhere[key])
      changes.push({ record: previous[key].record, text: "No longer yours: " + previous[key].label + " — " + elsewhere[key] });
    else
      changes.push({
        record: previous[key].record,
        text: "No longer reported: " + previous[key].label + ". This does not confirm completion."
      });
  });
  return changes;
}
// What an observation of one task records about its record's identity.
function observationEvidence(p, fields, keyVerified){
  var identity = recordIdentity(p);
  return {recordKey: identity.key, verified: identity.verified, conflict: identityConflict(p),
    keyVerified: keyVerified !== false, fields: fields};
}
// Safe aliases apply only to observations. Personal notes and backup keys
// are never moved. Ambiguous or disputed identities suppress invented events.
function migrateObservationAliases(previous, items){
  if (!previous || !previous.items) {
    var unverified = new Set();
    Object.keys(items).forEach(function(key){ var e = items[key].evidence || {}; if (e.conflict || e.keyVerified === false) unverified.add(key); });
    return {previous: previous, ignored: unverified};
  }
  var old = Object.create(null), ignored = new Set();
  // An empty entry says nothing about its task (reading the saved ones back drops it too).
  Object.keys(previous.items).forEach(function(key){ if (previous.items[key]) old[key] = previous.items[key]; });
  function groups(map){
    var out = Object.create(null);
    Object.keys(map).forEach(function(key){
      try {
        var parts = JSON.parse(key);
        if (!Array.isArray(parts) || parts.length !== 3) return;
        var alias = JSON.stringify([recordNumberKey(parts[0]), parts[1], parts[2]]);
        (out[alias] || (out[alias] = [])).push(key);
      } catch (err) { /* legacy non-JSON keys remain exact-key only */ }
    });
    return out;
  }
  var a = groups(old), b = groups(items);
  Object.keys(b).forEach(function(alias){
    if (!a[alias]) return;
    var before = a[alias], after = b[alias];
    if (before.length !== 1 || after.length !== 1) {
      before.concat(after).forEach(function(key){ ignored.add(key); }); return;
    }
    var x = before[0], y = after[0], e = old[x].evidence || {}, f = items[y].evidence || {};
    if (e.conflict || f.conflict || e.keyVerified === false || f.keyVerified === false ||
        (e.verified && f.verified && e.recordKey !== f.recordKey)) {
      ignored.add(x); ignored.add(y); return;
    }
    if (x !== y && !old[y]) { old[y] = Object.assign({}, old[x], {record: items[y].record}); delete old[x]; }
  });
  Object.keys(old).concat(Object.keys(items)).forEach(function(key){
    var e = (items[key] || old[key]).evidence || {};
    if (e.conflict || e.keyVerified === false) ignored.add(key);
  });
  return {previous: Object.assign({}, previous, {items: old}), ignored: ignored};
}
// The handoff that a report's changes include, and every report it is read from.
// The issuance report alone says whether a permit is ready, but it is followed
// where the chosen person has a task, which another report may hold. With that
// one not read yet, an open handoff read as "No longer reported" (TRIAL-116-P).
var WORK_HANDOFF_READS = {
  landuse: {type: "LM verification", reads: ["landuse"]},
  issuance: {type: "Permit issuance", reads: ["issuance", "main", "historic", "tasks"]}
};
function observationProvenance(source, items){
  var ids = new Set([source]);
  // An empty list of my reviews also depends on Assignments. During a
  // partial refresh no item may be left to name that dependency.
  if (WORK.person && (source === "main" || source === "historic")) ids.add("tasks");
  Object.keys(items).forEach(function(key){
    var fields = (items[key].evidence || {}).fields || {};
    Object.keys(fields).forEach(function(field){ if (fields[field]) ids.add(fields[field]); });
  });
  return observationSources(ids);
}
// When each of these reports and those they depend on was read, and whether all
// of them are whole, current and from the server.
function observationSources(ids){
  var sources = Object.create(null), usable = true;
  Array.from(ids).forEach(function(id){
    var plan = sourceLoadPlan([id]);
    plan.ids.forEach(function(dep){ ids.add(dep); });
    if (Object.keys(plan.errors).length) usable = false;
  });
  Array.from(ids).sort().forEach(function(id){
    var meta = (STATE.reports || {})[id], coverage = sourceCoverage(id, meta, new Date(), STATE.reports || {});
    if (!meta || !meta.ok || meta.loading || meta.stale || meta.unsupported || meta.source !== "server" || !meta.at ||
        meta.partial || (REPORT_SOURCES[id] && REPORT_SOURCES[id].contract.complete === false) || coverage.blocked) usable = false;
    sources[id] = {at: meta && meta.at ? meta.at.toISOString() : null, sourceAsOf: meta && meta.sourceAsOf ? meta.sourceAsOf.toISOString() : null,
      schema: (meta && meta.schema) || null, freshness: (meta && meta.freshness) || "unknown", coverage: coverage.state};
  });
  return {sources: sources, usable: usable};
}
// Roadmap PERF1 option E (maintainer decision, 2026-12-10): change tracking
// follows the person chosen in My work: their tasks, and the handoffs on
// records where they have one. Until 6.29 it followed every task in every
// report, which at full size filled browser storage (about 1 MB per 1,000
// permits) and stopped above 20,000 tasks. With nobody chosen nothing is
// tracked. A new person starts a fresh baseline without change alerts, as a
// first load does. Watching a record adds only its handoffs (as the My work
// handoff queue): its tasks would all read as "Newly reported" next load.
function workObservedTask(p, t){
  // A record the reports disagree on stays under the name reported for it, so
  // that its doubt (evidence.conflict) stops the comparison. Left out, it would
  // read as "No longer yours" (7.92).
  return !!WORK.person && (t.rev || (t.assignment === "conflict" ? t.lastActor : "")) === WORK.person;
}
// Snapshot each successful SERVER report and record what changed since the
// last snapshot of that same report. Files, failures and partial loads are
// skipped so a missing report can never read as completed work.
function observeWork(){
  var changed = false, work = null;
  Object.keys(REPORT_SOURCES).forEach(function(source){
    var meta = STATE.reports[source];
    if (!meta || !meta.ok || meta.loading || meta.stale || meta.source !== "server" || !meta.at) return;
    var previous = WORK.sources[source], contract = workObservationContract(source, meta);
    // Another person's (or the whole team's, before 6.29) baseline is not this
    // person's: it becomes a new baseline without alerts, keeping first-seen
    // dates of the tasks both share.
    var samePerson = !previous || staffName(previous.person) === WORK.person;
    var items = Object.create(null), legacy = Object.create(null), elsewhere = Object.create(null);
    var handoff = WORK_HANDOFF_READS[source], ready = Object.create(null);
    // What every source's pass reads of a record, worked out once: only a
    // record with a task or on the watch list can add anything below.
    // (TRIAL-93-L: 50,000 Issued permits were walked again for each source.)
    if (!work) {
      work = [];
      // No name chosen and nothing remembered: no task is anyone's to follow
      // and there is no earlier list to compare with.
      var needed = !!WORK.person || Object.keys(WORK.sources).some(function(id){ return Object.keys((WORK.sources[id] || {}).items || {}).length > 0; });
      if (needed) STATE.permits.forEach(function(p){
        var tasks = workTasks(p), watched = !!WORK.person && !!(WORK.personal[workPersonalKey(p.record_id)] || {}).watch;
        if (tasks.length || watched) work.push({p: p, tasks: tasks, watched: watched,
          observed: tasks.filter(function(t){ return workObservedTask(p, t); })});
      });
    }
    work.forEach(function(w){
      var p = w.p, tasks = w.tasks, observed = w.observed;
      tasks.forEach(function(t){
        if (t.source === source && observed.indexOf(t) < 0) elsewhere[t.key] = workPersonText(t, "Unassigned") + "; " + (t.status || "Status not reported");
      });
      var followed = observed.length > 0 || w.watched;
      if (!followed && !handoff) return;
      observed.filter(function(t){ return t.source === source; }).forEach(function(t){
        if (t.legacyKey) legacy[t.key] = t.legacyKey;
        var fields = {status: source, assigned: t.assignment === "known" && !(REVIEW_TRACKS[t.track] || {}).taskList ? "tasks" : source, flags: source};
        items[t.key] = {record: p.record_id, label: t.label,
          summary: workPersonText(t, "Unassigned") + "; " + (t.status || "Status not reported"),
          signature: JSON.stringify([t.rev || t.lastActor || "", t.status, t.date ? t.date.toISOString() : "", t.active, t.complete, t.completionKnown]),
          evidence: observationEvidence(p, fields, t.keyVerified)};
      });
      workHandoffs(p, tasks).filter(function(h){
        return !!handoff && h.type === handoff.type;
      }).forEach(function(h){
        var key = JSON.stringify([p.record_id, "handoff", h.type]);
        ready[key] = {record: p.record_id, label: h.type + " ready for handoff",
          summary: h.reason, signature: h.reason,
          evidence: Object.assign(observationEvidence(p, {rule: source}, true), {ruleVersion: h.type === "Permit issuance" ? ELIGIBILITY_RULES.issuance.version : "strict-completion-1"})};
        if (followed) items[key] = ready[key];
      });
    });
    var provenance = observationProvenance(source, items);
    if (!provenance.usable) return;
    var compatible = previous && subjectSignature(previous.contract) === subjectSignature(contract), unsure = [];
    if (handoff) {
      var read = observationSources(new Set(handoff.reads)), before = compatible && samePerson ? previous.items : null;
      Object.assign(provenance.sources, read.sources);
      // A task without a name may be any of the saved ones that are missing on
      // its record (TRIAL-118), unless somebody else has it now.
      if (before && meta.unnamedRecords) {
        var gaps = new Set();
        STATE.permits.forEach(function(p){ if (p.lu_missing_task && landUseRecordOpen(p)) gaps.add(p.record_id); });
        Object.keys(before).forEach(function(key){ if (!items[key] && !elsewhere[key] && gaps.has(before[key].record)) items[key] = before[key]; });
      }
      // Still ready, and only the person's task is missing while a report that
      // may hold it is not read: not ended.
      if (before && !read.usable) Object.keys(before).forEach(function(key){ if (ready[key] && !items[key]) items[key] = before[key]; });
      // What was ready when this person's first list was made, but could not be
      // tied to them then, belongs to that list when a late report ties it.
      if (before) {
        previous = Object.assign({}, previous, {items: Object.assign({}, before)});
        (previous.unsure || []).forEach(function(key){ if (items[key] && !before[key]) previous.items[key] = Object.assign({}, items[key], {first: ""}); });
      }
      if (!read.usable) unsure = (before ? previous.unsure || [] : Object.keys(ready)).filter(function(key){ return ready[key] && !items[key]; });
    }
    // Include carried tasks and handoffs so workLoadSources can read the saved list.
    if (Object.keys(items).length > CONFIG.WORK.MAX_SNAPSHOT_TASKS || unsure.length > CONFIG.WORK.MAX_SNAPSHOT_TASKS) {
      WORK.fullSources.set(source, WORK.person); return;
    }
    WORK.fullSources.delete(source);
    var revision = subjectSignature(provenance);
    if (previous && previous.revision === revision && compatible && samePerson) return;
    var alias = migrateObservationAliases(migrateWorkKeys(previous, items, legacy), items);
    previous = alias.previous;
    var at = Object.keys(provenance.sources).map(function(id){ return provenance.sources[id].at || ""; }).sort().pop() || meta.at.toISOString();
    Object.keys(items).forEach(function(key){
      items[key].first = (!alias.ignored.has(key) && previous && previous.items[key] && previous.items[key].first) || at;
    });
    // Known format changes establish a baseline, not thousands of changes.
    var differences = compatible && samePerson ? workDiff(previous && previous.items, items, alias.ignored, elsewhere) : [];
    if (previous && !compatible) WORK.observationNotice = "Observation format updated; a new baseline was established without change alerts. Personal tracking and prior acknowledgments were retained.";
    if (alias.ignored.size) WORK.observationNotice = "Some task identities are missing or ambiguous; change alerts for those tasks were not inferred. Personal notes were not moved.";
    differences.forEach(function(e, i){ WORK.events.push({id: JSON.stringify([source, at, revision, WORK.person, i]), person: WORK.person, record: e.record, text: e.text, at: at, seen: false}); });
    WORK.events = WORK.events.slice(-CONFIG.WORK.MAX_EVENTS);
    WORK.sources[source] = {at: at, items: items, contract: contract, revision: revision, provenance: provenance, person: WORK.person, observed: new Date().toISOString(),
      unsure: unsure};
    changed = true;
  });
  if (changed) workPersist();
}
// Roadmap R7 (5.77): observations saved under a task's old key (`legacy`:
// new key -> old key) move to its new key, once. Only when it is unambiguous:
// the old key is not itself a current key, nothing is saved under the new key
// yet, and exactly one current task claims that old key. Anything else stays
// where it was (it then reads as a change, which is honest, rather than being
// attached to the wrong task). Returns a new object; the saved one is not
// edited in place.
function migrateWorkKeys(previous, items, legacy){
  if (!previous || !previous.items) return previous;
  var claims = Object.create(null);
  Object.keys(legacy).forEach(function(k){ var old = legacy[k]; claims[old] = (claims[old] || 0) + 1; });
  var moved = null;
  Object.keys(legacy).forEach(function(k){
    var old = legacy[k];
    if (claims[old] !== 1 || items[old] || previous.items[k] || !previous.items[old]) return;
    if (!moved) moved = Object.assign(Object.create(null), previous.items);
    moved[k] = moved[old];
    delete moved[old];
  });
  return moved ? Object.assign({}, previous, {items: moved}) : previous;
}
// Read aliases without moving stored note keys. A form captures the chosen
// physical key, so concurrent edits still use the original merge baseline.
var _personalAliasIndex = null;
function workBuildPersonalIndex(){
  var names = new Map(), loaded = new Map();
  new Set(Object.keys(WORK.personal).concat(Object.keys(WORK.drafts))).forEach(function(key){
    var id = recordNumberKey(key), list = names.get(id) || []; list.push(key); names.set(id, list);
  });
  (STATE.permits || []).forEach(function(p){
    var id = recordNumberKey(p.record_id), list = loaded.get(id) || []; list.push(p); loaded.set(id, list);
  });
  _personalAliasIndex = {names: names, loaded: loaded, personal: WORK.personal, drafts: WORK.drafts, records: STATE.permits};
  return _personalAliasIndex;
}
function workPersonalKey(id){
  if (Object.prototype.hasOwnProperty.call(WORK.personal, id) || Object.prototype.hasOwnProperty.call(WORK.drafts, id)) return id;
  var index = _personalAliasIndex;
  if (!index || index.personal !== WORK.personal || index.drafts !== WORK.drafts || index.records !== STATE.permits) index = workBuildPersonalIndex();
  var key = recordNumberKey(id), names = index.names.get(key) || [], loaded = index.loaded.get(key) || [];
  return names.length === 1 && loaded.length === 1 && !identityConflict(loaded[0]) ? names[0] : id;
}
// One entry per loaded record: all its tasks, the chosen person's tasks
// (mine), the ones that person must act on (owned) and any handoffs.
function workGroups(){
  workBuildPersonalIndex();
  return STATE.permits.map(function(p){
    var tasks = workTasks(p),
      personal = WORK.personal[workPersonalKey(p.record_id)] || {};
    var mine = tasks.filter(function(t){
      return WORK.person && t.rev === WORK.person;
    });
    var owned = mine.filter(function(t){
      return workOpen(t) && workOwner(t) === "ours";
    });
    return {
      p: p,
      tasks: tasks,
      personal: personal,
      mine: mine,
      owned: owned,
      handoffs: workHandoffs(p, tasks)
    };
  });
}
// Does a record belong in a queue? Each bucket is one rule, read top down.
function workMatches(g, bucket){
  // Data checks cover every record, whoever is chosen (67-work-quality.js).
  if (bucket === "quality") return workQualityIssues(g.p).length > 0;
  // Follow-ups are personal dates; "due" includes anything overdue.
  if (bucket === "due") return !!g.personal.followup && g.personal.followup <= workDay(new Date());
  // My open tasks where the next move is the City's (mine).
  if (bucket === "action") return g.owned.length > 0;
  // ...of those, the ones at or past the review's warning age.
  if (bucket === "warning")
    return g.owned.some(function(t){
      return taskColour(t) === "yellow" || taskColour(t) === "red";
    });
  // Handoffs on records I work on or watch (everyone's, with no name chosen).
  if (bucket === "handoff")
    return g.handoffs.length > 0 && (!WORK.person || g.mine.length > 0 || g.personal.watch);
  // Records I am involved in where someone else also has open work: who to
  // coordinate with. Parallel reviews, not necessarily blockers.
  if (bucket === "colleagues")
    return (
      (g.mine.length > 0 || g.personal.watch) &&
      g.tasks.some(function(t){
        return workOpen(t) && t.rev !== WORK.person;
      })
    );
  // My tasks waiting on the applicant (revisions, information).
  if (bucket === "applicant")
    return g.mine.some(function(t){
      return workOpen(t) && workOwner(t) === "applicant";
    });
  if (bucket === "watch") return !!g.personal.watch;
  if (bucket === "followup") return !!g.personal.followup;
  return true; // "all": every loaded record
}
