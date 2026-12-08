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
  storageError: ""
};
var WORK_BUCKETS = {
  quality: "Data checks",
  due: "Follow-ups due",
  action: "Needs my action",
  warning: "Approaching / past warning",
  handoff: "Ready for handoff",
  colleagues: "Other open reviews",
  applicant: "Waiting on applicant",
  followup: "Follow-ups",
  watch: "Watchlist",
  changes: "Changes",
  all: "All reported work",
  team: "Team workload"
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
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}
// Read saved personal tracking and change history. Anything malformed is
// dropped field by field; an unknown history version is refused rather than
// guessed at (see 64-work-storage.js for the write side).
function workLoad(){
  try {
    var saved = JSON.parse(localStorage.getItem(WORK_KEY) || "null");
    if (!saved || saved.version !== 1) return;
    workLoadSettings(saved);
    var history = localStorage.getItem(WORK_HISTORY_KEY);
    if (history) {
      var parsed = JSON.parse(history);
      if (parsed.version !== 1) throw new Error("Unknown history version");
      saved.sources = parsed.sources;
      saved.events = parsed.events;
    }
    workLoadSources(saved.sources);
    workLoadEvents(saved.events);
  } catch (ignored) {
    WORK.storageError = "Personal tracking could not be read. Browser storage may be unavailable or damaged.";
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
            first: typeof t.first === "string" ? t.first : s.at
          };
      });
      WORK.sources[id] = { at: s.at, items: items };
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
// Kept as the public name; the merging write lives in 64-work-storage.js.
function workSave(){
  return workCommit();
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
// `key` identifies a task across loads for change tracking; Land Use tasks
// use their label because their ids are positional within one report.
function calculateWorkTasks(p){
  var out = [];
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    // Tracks, rather than views, prevent Sign/Zoning double counting.
    if (track === "lu" && !landUseRecordOpen(p)) return;
    tasksFor(p, track).forEach(function(t){
      out.push(
        Object.assign({}, t, {
          // Ownership is the CURRENT assignee only (roadmap A3). A last actor
          // from the report ("assignment unknown") is not an owner: such a
          // task counts as "Unassigned / not reported", never as theirs.
          rev: t.assignment === "unknown" ? "" : t.rev,
          lastActor: t.assignment === "unknown" ? t.rev : (t.actionBy || ""),
          record: p.record_id,
          key: JSON.stringify([p.record_id, track, t.key || t.id]),
          legacyKey: t.legacyKey ? JSON.stringify([p.record_id, track, t.legacyKey]) : "",
          source:
            (
              REVIEW_TYPES.filter(function(v){
                return v.track === track;
              })[0] || {}
            ).report || "main"
        })
      );
    });
  });
  return out;
}
// The person part of a task's line in the work panel: the current assignee,
// or - when the assignment is not reported (A3) - the last actor, said as
// such, or `none`.
function workPersonText(t, none){
  if (t.rev) return t.rev;
  if (t.assignment === "unknown" && t.lastActor) return "assignment not reported (last action by " + t.lastActor + ")";
  return none || "Unassigned / not reported";
}
// Whose move it is: "ours", "applicant", "pickup", "done" or "other".
function workOwner(t){
  return stageOwner(t.cat, t.sub, t.track);
}
// Open = still work for someone. Land Use relies on the explicit task flags
// (active and not complete), never on approved-looking status text.
function workOpen(t){
  // A task-list track decides from its workflow flags (Site Plan, Other
  // reviews; roadmap R3), the same rule its view's filters use.
  if ((REVIEW_TRACKS[t.track] || {}).taskOpen) return trackTaskOpen(t.track, t);
  return workOwner(t) !== "done" && t.cat !== CAT_READY;
}
// Evidence-based handoffs only: LM readiness (every reported subtask
// explicitly complete) and Permit Issuance. Nothing is inferred from text.
function workHandoffs(p, tasks){
  var out = [];
  var ready =
    STATE.landReadiness && STATE.byId && STATE.byId.get(p.record_id) === p
      ? STATE.landReadiness.get(p.record_id)
      : null;
  ready = ready || landUseReadiness(p);
  if (ready.ready)
    out.push({
      type: "LM verification",
      reason: "Active LM parent; every reported subtask explicitly complete.",
      owner:
        (ready.parentId
          ? (
              tasks.filter(function(t){
                return t.id === ready.parentId && t.track === "lu";
              })[0] || {}
            ).rev
          : "") || "Next owner not reported"
    });
  if (p.ready)
    out.push({
      type: "Permit issuance",
      // The stage only, never readiness (roadmap R1); kept fixed because it is
      // also the change-tracking signature.
      reason: "Permit issuance is the reported active workflow stage.",
      owner: "Next owner not reported"
    });
  return out;
}
// The "Next action and team" block in Full details, once a name is chosen.
function workContextHtml(p){
  if (!WORK.person) return "";
  var tasks = workTasks(p);
  return (
    '<section class="work-context"><h3>Next action and team</h3><p>' +
    esc(workNext(p, tasks, WORK.person)) +
    "</p><p>Other open reviews may run in parallel; they are not necessarily blockers.</p>" +
    workTeamHtml(tasks) +
    "</section>"
  );
}
// One plain sentence: the person's own open work first, then handoffs, then
// what the record is waiting on. Parallel reviews are not called blockers.
function workNext(p, tasks, person){
  var mine = tasks.filter(function(t){
    return t.rev === person && workOpen(t) && workOwner(t) === "ours";
  });
  if (person && mine.length)
    return (
      "Your next action: review " +
      mine
        .map(function(t){
          return t.label;
        })
        .join(", ") +
      "."
    );
  // A task whose current assignment is not reported is never called "yours"
  // (A3); the last actor is told what is known instead.
  var actedLast = tasks.filter(function(t){
    return person && t.assignment === "unknown" && t.lastActor === person && workOpen(t) && workOwner(t) === "ours";
  });
  if (actedLast.length)
    return (
      "You acted last on " +
      actedLast.map(function(t){ return t.label; }).join(", ") +
      "; its current assignment is not reported. Check Accela before treating it as yours."
    );
  var handoffs = workHandoffs(p, tasks);
  if (handoffs.length)
    return (
      "Ready for " +
      handoffs
        .map(function(h){
          return h.type;
        })
        .join(", ") +
      "; verify current workflow in Accela."
    );
  if (
    tasks.some(function(t){
      return workOpen(t) && workOwner(t) === "applicant";
    })
  )
    return "Follow up on reported applicant revisions when appropriate.";
  if (
    tasks.some(function(t){
      return workOpen(t) && !t.rev && t.assignment !== "unknown";
    })
  )
    return "Review assignment needed for an open task.";
  if (
    tasks.some(function(t){
      return workOpen(t) && t.assignment === "unknown";
    })
  )
    return "Current assignment is not reported for an open task; check Accela.";
  return "Review the reported open tasks and coordinate with the assigned staff.";
}
// Called only for a successful server snapshot. Baselines are per source so
// progressive loads, partial failures and downloaded files cannot remove work.
function workDiff(previous, items){
  var changes = [];
  if (!previous) return changes;
  Object.keys(items).forEach(function(key){
    var a = previous[key],
      b = items[key];
    // The wording reports what the REPORT shows, never what happened in
    // Accela: a task can leave a report for many reasons besides completion.
    if (!a) changes.push({ record: b.record, text: "Newly reported: " + b.label });
    else if (a.signature !== b.signature)
      changes.push({ record: b.record, text: "Reported change: " + b.label + " — " + b.summary });
  });
  Object.keys(previous).forEach(function(key){
    if (!Object.prototype.hasOwnProperty.call(items, key))
      changes.push({
        record: previous[key].record,
        text: "No longer reported: " + previous[key].label + ". This does not confirm completion."
      });
  });
  return changes;
}
// Snapshot each successful SERVER report and record what changed since the
// last snapshot of that same report. Files, failures and partial loads are
// skipped so a missing report can never read as completed work.
function observeWork(){
  var changed = false;
  Object.keys(REPORT_SOURCES).forEach(function(source){
    var meta = STATE.reports[source];
    if (!meta || !meta.ok || meta.loading || meta.stale || meta.source !== "server" || !meta.at) return;
    var at = meta.at.toISOString(),
      previous = WORK.sources[source];
    // The same load seen again (a re-render, a day change) is not a change.
    if (previous && previous.at === at) return;
    // One item per task of this report, and one per evidence-based handoff.
    // The signature holds only what a person acts on; a change in it is a
    // "Reported change" in the Changes tab.
    var items = Object.create(null), legacy = Object.create(null);
    STATE.permits.forEach(function(p){
      workTasks(p)
        .filter(function(t){
          return t.source === source;
        })
        .forEach(function(t){
          if (t.legacyKey) legacy[t.key] = t.legacyKey;
          items[t.key] = {
            record: p.record_id,
            label: t.label,
            summary: workPersonText(t, "Unassigned") + "; " + (t.status || "Status not reported"),
            // `t.rev || t.lastActor`: the same value as before 5.70 when the
            // assignment is not reported, so upgrading invents no changes.
            signature: JSON.stringify([
              t.rev || t.lastActor || "",
              t.status,
              t.date ? t.date.toISOString() : "",
              t.active,
              t.complete,
              t.completionKnown
            ])
          };
        });
      var ready = workHandoffs(p, workTasks(p)).filter(function(h){
        return (
          (source === "landuse" && h.type === "LM verification") ||
          (source === "main" && h.type === "Permit issuance")
        );
      });
      ready.forEach(function(h){
        items[JSON.stringify([p.record_id, "handoff", h.type])] = {
          record: p.record_id,
          label: h.type + " ready for handoff",
          summary: h.reason,
          signature: h.reason
        };
      });
    });
    // A snapshot too large for browser storage is not kept at all: a partial
    // one would make the next load report thousands of false changes.
    if (Object.keys(items).length > CONFIG.WORK.MAX_SNAPSHOT_TASKS) {
      WORK.storageError = "Report exceeds personal history capacity; change tracking was not updated.";
      return;
    }
    previous = migrateWorkKeys(previous, items, legacy);
    // When each item was first seen survives across loads, so "ready since"
    // (workFirstSeen) means the first load that showed it, not the latest.
    Object.keys(items).forEach(function(key){
      items[key].first = (previous && previous.items[key] && previous.items[key].first) || at;
    });
    workDiff(previous && previous.items, items).forEach(function(e, i){
      WORK.events.push({
        id: source + ":" + at + ":" + i,
        record: e.record,
        text: e.text,
        at: at,
        seen: false
      });
    });
    WORK.events = WORK.events.slice(-CONFIG.WORK.MAX_EVENTS);
    WORK.sources[source] = { at: at, items: items };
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
  return moved ? { at: previous.at, items: moved } : previous;
}
// One entry per loaded record: all its tasks, the chosen person's tasks
// (mine), the ones that person must act on (owned) and any handoffs.
function workGroups(){
  return STATE.permits.map(function(p){
    var tasks = workTasks(p),
      personal = WORK.personal[p.record_id] || {};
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
