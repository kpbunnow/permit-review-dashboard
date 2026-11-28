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
    WORK_BASE = workClone({
      personal: WORK.personal,
      person: WORK.person,
      open: WORK.open,
      layout: WORK.layout
    });
    var history = localStorage.getItem(WORK_HISTORY_KEY);
    if (history) {
      var parsed = JSON.parse(history);
      if (parsed.version !== 1) throw new Error("Unknown history version");
      saved.sources = parsed.sources;
      saved.events = parsed.events;
    }
    // History is local observation, not an authoritative workflow audit log.
    if (saved.sources && typeof saved.sources === "object")
      Object.keys(REPORT_SOURCES).forEach(function(id){
        var s = saved.sources[id];
        if (
          !s ||
          typeof s.at !== "string" ||
          !s.items ||
          typeof s.items !== "object" ||
          Array.isArray(s.items)
        )
          return;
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
    if (Array.isArray(saved.events))
      WORK.events = saved.events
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
  } catch (ignored) {
    WORK.storageError = "Personal tracking could not be read. Browser storage may be unavailable or damaged.";
  }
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
          record: p.record_id,
          key: JSON.stringify([p.record_id, track, track === "lu" ? t.label : t.id]),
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
// Whose move it is: "ours", "applicant", "pickup", "done" or "other".
function workOwner(t){
  return stageOwner(t.cat, t.sub, t.track);
}
// Open = still work for someone. Land Use relies on the explicit task flags
// (active and not complete), never on approved-looking status text.
function workOpen(t){
  if (t.track === "lu") return landUseTaskOpen(t);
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
      return workOpen(t) && !t.rev;
    })
  )
    return "Review assignment needed for an open task.";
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
    if (previous && previous.at === at) return;
    var items = Object.create(null);
    STATE.permits.forEach(function(p){
      workTasks(p)
        .filter(function(t){
          return t.source === source;
        })
        .forEach(function(t){
          items[t.key] = {
            record: p.record_id,
            label: t.label,
            summary: (t.rev || "Unassigned") + "; " + (t.status || "Status not reported"),
            signature: JSON.stringify([
              t.rev,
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
    if (Object.keys(items).length > CONFIG.WORK.MAX_SNAPSHOT_TASKS) {
      WORK.storageError = "Report exceeds personal history capacity; change tracking was not updated.";
      return;
    }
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
  if (bucket === "quality") return workQualityIssues(g.p).length > 0;
  if (bucket === "due") return !!g.personal.followup && g.personal.followup <= workDay(new Date());
  if (bucket === "action") return g.owned.length > 0;
  if (bucket === "warning")
    return g.owned.some(function(t){
      return taskColour(t) === "yellow" || taskColour(t) === "red";
    });
  if (bucket === "handoff")
    return g.handoffs.length > 0 && (!WORK.person || g.mine.length > 0 || g.personal.watch);
  if (bucket === "colleagues")
    return (
      (g.mine.length > 0 || g.personal.watch) &&
      g.tasks.some(function(t){
        return workOpen(t) && t.rev !== WORK.person;
      })
    );
  if (bucket === "applicant")
    return g.mine.some(function(t){
      return workOpen(t) && workOwner(t) === "applicant";
    });
  if (bucket === "watch") return !!g.personal.watch;
  if (bucket === "followup") return !!g.personal.followup;
  return true;
}
// Every reported review on a record, open ones first, with the chosen
// person's rows marked.
function workTeamHtml(tasks){
  return (
    '<div class="work-table-wrap" role="region" aria-label="Review table; scroll horizontally on narrow screens" tabindex="0"><table class="work-table"><caption>Reported team reviews</caption><thead><tr><th>Review</th><th>Staff / reported reviewer</th><th>State</th><th>Status updated</th></tr></thead><tbody>' +
    tasks
      .slice()
      .sort(function(a, b){
        return Number(!workOpen(a)) - Number(!workOpen(b));
      })
      .map(function(t){
        return (
          "<tr" +
          (WORK.person && t.rev === WORK.person ? ' class="work-mine"' : "") +
          '><th scope="row">' +
          esc(t.label) +
          "</th><td>" +
          esc(t.rev || "Not assigned / not reported") +
          (WORK.person && t.rev === WORK.person ? " (you)" : "") +
          "</td><td>" +
          esc(t.status || "Not reported") +
          "</td><td>" +
          esc(t.date ? fmtDate(t.date) : "Not reported") +
          "<br>" +
          esc(t.days === null ? "Age unknown" : t.days + " business days in stage") +
          (taskColour(t) === "red"
            ? " — past warning"
            : taskColour(t) === "yellow"
              ? " — approaching warning"
              : "") +
          "</td></tr>"
        );
      })
      .join("") +
    "</tbody></table></div>"
  );
}
// Earliest successful load in which a handoff was observed, in Central time.
function workFirstSeen(record, type){
  var keys = Object.keys(WORK.sources);
  var times = [];
  keys.forEach(function(k){
    var s = WORK.sources[k];
    if (s.items[JSON.stringify([record, "handoff", type])])
      times.push(s.items[JSON.stringify([record, "handoff", type])].first || s.at);
  });
  return times.length ? centralTimestamp(times.sort()[0]) : "Not observed from a successful server report";
}
// A full card: record facts, the person's tasks, handoffs and the personal
// tracking form (unsaved drafts win over saved values).
function workCardHtml(g){
  var id = g.p.record_id,
    personal = WORK.drafts[g.p.record_id] || g.personal,
    today = workDay(new Date());
  return (
    '<article class="work-record" data-work-record="' +
    esc(id) +
    '"><div class="work-record-head"><h3>' +
    esc(id) +
    " <span>" +
    esc(g.p.address || "") +
    "</span></h3>" +
    '<div><button type="button" data-work-act="copy-summary">Copy coordination summary</button> <button type="button" data-work-act="details">Open full details / Accela</button></div></div><p>' +
    esc(workNext(g.p, g.tasks, WORK.person)) +
    "</p>" +
    (personal.doing
      ? '<p class="work-personal-label">Personal: marked in progress on this computer</p>'
      : "") +
    (personal.followup
      ? '<p class="work-personal-label">Personal follow-up: ' +
        esc(personal.followup) +
        (personal.followup <= today ? " — due" : "") +
        "</p>"
      : "") +
    g.handoffs
      .map(function(h){
        return (
          '<p class="work-handoff"><strong>' +
          esc(h.type) +
          "</strong>: " +
          esc(h.reason) +
          " Next owner: " +
          esc(h.owner) +
          ". First observed: " +
          esc(workFirstSeen(id, h.type)) +
          "</p>"
        );
      })
      .join("") +
    "<details" +
    (WORK.expanded.has(id) ? " open" : "") +
    "><summary>Team reviews (" +
    g.tasks.length +
    ") and personal tracking</summary>" +
    workTeamHtml(g.tasks) +
    '<form class="work-personal" data-work-base="' +
    esc(JSON.stringify(WORK.personal[id] || null)) +
    '"><p>Personal to this browser on this computer. Coworkers cannot see these notes or markers.</p>' +
    '<label><input name="watch" type="checkbox"' +
    (personal.watch ? " checked" : "") +
    "> Watch this record</label> " +
    '<label><input name="doing" type="checkbox"' +
    (personal.doing ? " checked" : "") +
    "> My work in progress</label>" +
    '<label>Follow up <input name="followup" type="date" value="' +
    esc(personal.followup || "") +
    '"></label>' +
    '<label>Personal note <textarea name="note" maxlength="' +
    CONFIG.WORK.NOTE_LENGTH +
    '">' +
    esc(personal.note || "") +
    "</textarea></label>" +
    '<button type="submit">Save personal tracking</button> <button type="button" data-work-act="clear-personal">Clear this record’s personal tracking</button></form></details></article>'
  );
}
// Team workload: open tasks per staff member and task type. Each count is a
// button that drills into exactly those tasks (workDrillTask).
function workWorkloadHtml(groups){
  var staff = Object.create(null);
  groups.forEach(function(g){
    g.tasks.forEach(function(t){
      if (!workOpen(t)) return;
      var name = t.rev || "Unassigned / not reported",
        key = JSON.stringify([name, t.taskType || t.label]);
      if (!staff[key])
        staff[key] = {
          name: name,
          type: t.taskType || t.label,
          action: 0,
          waiting: 0,
          warnings: 0,
          records: new Set(),
          oldest: null
        };
      var row = staff[key];
      row.records.add(g.p.record_id);
      if (workOwner(t) === "ours") {
        row.action++;
        if (taskColour(t) === "red" || taskColour(t) === "yellow") row.warnings++;
      } else row.waiting++;
      if (t.days !== null) row.oldest = row.oldest === null ? t.days : Math.max(row.oldest, t.days);
    });
  });
  return (
    '<p>All loaded reports; independent of department list filters. Counts are tasks, not measures of staff productivity. Land Use shows age without a formal deadline.</p><div class="work-table-wrap" role="region" aria-label="Review table; scroll horizontally on narrow screens" tabindex="0"><table class="work-table"><caption>Staff workload by review task</caption><thead><tr><th>Staff</th><th>Task type</th><th>Records</th><th>Actionable tasks</th><th>Waiting tasks</th><th>Warning tasks</th><th>Oldest stage age (business days)</th></tr></thead><tbody>' +
    Object.keys(staff)
      .sort()
      .map(function(key){
        var r = staff[key];
        return (
          '<tr data-work-staff="' +
          esc(r.name) +
          '" data-work-type="' +
          esc(r.type) +
          '"><th scope="row">' +
          esc(r.name) +
          "</th><td>" +
          esc(r.type) +
          "</td><td>" +
          workCountButton(r.records.size, "all") +
          "</td><td>" +
          workCountButton(r.action, "action") +
          "</td><td>" +
          workCountButton(r.waiting, "waiting") +
          "</td><td>" +
          workCountButton(r.warnings, "warning") +
          "</td><td>" +
          (r.oldest === null ? "Unknown" : r.oldest) +
          "</td></tr>"
        );
      })
      .join("") +
    "</tbody></table></div>"
  );
}
// Keep unsaved personal edits in memory before the panel is redrawn.
function workCaptureDrafts(){
  document.querySelectorAll("#workBody .work-personal").forEach(function(form){
    var id = form.closest("[data-work-record]").getAttribute("data-work-record");
    var value = {
      watch: form.elements.watch.checked,
      doing: form.elements.doing.checked,
      followup: workDate(form.elements.followup.value),
      note: form.elements.note.value
    };
    if (
      JSON.stringify(value) !==
      JSON.stringify(WORK.personal[id] || { watch: false, doing: false, followup: "", note: "" })
    )
      WORK.drafts[id] = value;
    else delete WORK.drafts[id];
  });
  document.querySelectorAll("#workBody [data-work-record] details").forEach(function(details){
    var id = details.closest("[data-work-record]").getAttribute("data-work-record");
    if (details.open) WORK.expanded.add(id);
    else WORK.expanded.delete(id);
  });
}
// Redraw the panel and put keyboard focus back on the same control (or the
// same record's control) if the redraw replaced it.
function renderWorkCenter(){
  var active = document.activeElement,
    within = active && active.closest("#workCenter");
  var id = within && active.id,
    act = within && active.getAttribute("data-work-act"),
    ack = within && active.getAttribute("data-work-ack");
  var card = within && active.closest("[data-work-record]"),
    record = card && card.getAttribute("data-work-record");
  renderWorkCenterContent();
  if (within && !active.isConnected && WORK.open) {
    var target = id && document.getElementById(id);
    var scope = record
      ? document.querySelector('#workBody [data-work-record="' + cssEscape(record) + '"]')
      : document.getElementById("workCenter");
    if (!target && scope && act) target = scope.querySelector('[data-work-act="' + cssEscape(act) + '"]');
    if (!target && scope && ack) target = scope.querySelector('[data-work-ack="' + cssEscape(ack) + '"]');
    (target || document.getElementById("workTitle")).focus({ preventScroll: true });
  }
}
// The panel is drawn in steps: the name picker, the header (counts, tabs,
// freshness), then ONE body - Data checks, Team workload, Changes, or a
// work queue. Each step reads the same workGroups() snapshot.
function renderWorkCenterContent(){
  var panel = document.getElementById("workCenter");
  if (!panel) return;
  panel.classList.toggle("hidden", !WORK.open);
  document.getElementById("workCenterBtn").setAttribute("aria-expanded", String(WORK.open));
  if (!WORK.open) return;
  // Report refreshes must not replace a note while staff are typing.
  if (document.activeElement && document.activeElement.closest(".work-personal")) return;
  workCaptureDrafts();
  renderWorkPersonPicker();
  var groups = workGroups(),
    search = collapse(WORK.search);
  renderWorkHeader(groups);
  var body = document.getElementById("workBody");
  if (WORK.bucket === "quality") body.innerHTML = renderWorkQuality(groups, search);
  else if (WORK.bucket === "team") body.innerHTML = workWorkloadHtml(groups);
  else if (WORK.bucket === "changes") body.innerHTML = workChangesHtml(search);
  else body.innerHTML = workQueueHtml(workQueueMatches(groups, search), workUntrackedIds(search));
}

// Every reported reviewer, plus the chosen name even when today's reports no
// longer list it (so a choice is never silently dropped).
function renderWorkPersonPicker(){
  var picker = document.getElementById("workPerson"),
    selected = WORK.person;
  var names = new Set();
  (STATE.permits || []).forEach(function(p){
    workTasks(p).forEach(function(t){
      if (t.rev) names.add(t.rev);
    });
  });
  if (selected) names.add(selected);
  picker.innerHTML =
    '<option value="">Choose your name</option>' +
    Array.from(names)
      .sort()
      .map(function(n){
        return '<option value="' + esc(n) + '">' + esc(n) + "</option>";
      })
      .join("");
  picker.value = selected;
}

function renderWorkHeader(groups){
  var selected = WORK.person;
  var action = groups.reduce(function(n, g){
      return n + g.owned.length;
    }, 0),
    records = groups.filter(function(g){
      return g.owned.length;
    }).length;
  document.getElementById("workSummary").textContent = selected
    ? action + " actionable tasks across " + records + " records for " + selected
    : "Choose your name for personal queues. Team workload and all reported work remain available.";
  renderWorkNavigation();
  document.getElementById("workStorage").textContent = WORK.storageError;
  // Coverage is stated every time: a missing or stale report is not evidence
  // that its work is finished.
  document.getElementById("workFreshness").textContent =
    Object.keys(REPORT_SOURCES)
      .map(function(id){
        return (
          REPORT_SOURCES[id].label +
          ": " +
          FRESHNESS[freshnessState((STATE.reports || {})[id], new Date())].word
        );
      })
      .join(" · ") +
    ". " +
    workCoverage() +
    " " +
    landUseWindowNote() +
    " Missing data is not evidence of completion.";
  // Changes, Team and Follow-ups due have their own tabs/buttons; the rest
  // are personal queue buttons with live counts.
  document.getElementById("workBuckets").innerHTML = Object.keys(WORK_BUCKETS)
    .filter(function(key){
      return key !== "changes" && key !== "team" && key !== "due";
    })
    .map(function(key){
      var n = groups.filter(function(g){
        return workMatches(g, key);
      }).length;
      return (
        '<button type="button" data-work-bucket="' +
        key +
        '" aria-pressed="' +
        (WORK.bucket === key) +
        '">' +
        esc(WORK_BUCKETS[key]) +
        " (" +
        n +
        (key === "quality" ? " records" : "") +
        ")" +
        "</button>"
      );
    })
    .join("");
}

// Records in the selected queue (or workload drill-down) that match the
// panel's search, most pressing first: earliest personal follow-up, then the
// worst age colour of the person's own tasks, then the oldest, then number.
function workQueueMatches(groups, search){
  var matches = groups.filter(function(g){
    var inQueue = WORK.drill
      ? g.tasks.some(function(t){
          return workDrillTask(t, WORK.drill);
        })
      : workMatches(g, WORK.bucket);
    if (!inQueue) return false;
    if (!search) return true;
    var text = [g.p.record_id, g.p.address, g.p.description].concat(
      g.tasks.map(function(t){
        return t.label + " " + t.rev;
      })
    );
    return collapse(text.join(" ")).indexOf(search) >= 0;
  });
  // Rank and age are computed once per record, not once per comparison.
  var keys = new Map();
  matches.forEach(function(g){
    keys.set(g, {
      rank: g.owned.reduce(function(n, t){
        var colour = taskColour(t);
        return Math.max(n, colour === "red" ? 2 : colour === "yellow" ? 1 : 0);
      }, 0),
      age: g.owned.reduce(function(n, t){
        return Math.max(n, t.days || 0);
      }, 0)
    });
  });
  return matches.sort(function(a, b){
    var follow = (a.personal.followup || "9999").localeCompare(b.personal.followup || "9999");
    if (follow) return follow;
    var ka = keys.get(a),
      kb = keys.get(b);
    return kb.rank - ka.rank || kb.age - ka.age || a.p.record_id.localeCompare(b.p.record_id);
  });
}

// Personally tracked records that no loaded report contains any more. They
// stay visible in the queues that track them (watch, follow-ups) so a record
// leaving the report is never mistaken for finished work.
function workUntrackedIds(search){
  var today = workDay(new Date());
  return Object.keys(WORK.personal).filter(function(id){
    var mine = WORK.personal[id];
    if (STATE.byId && STATE.byId.has(id)) return false; // shown with its report row
    if (search && collapse(id).indexOf(search) < 0) return false;
    if (WORK.bucket === "watch") return mine.watch;
    if (WORK.bucket === "followup") return !!mine.followup;
    if (WORK.bucket === "due") return !!mine.followup && mine.followup <= today;
    return false;
  });
}

function workChangesHtml(search){
  var events = WORK.events
    .filter(function(e){
      return !search || collapse(e.record + " " + e.text).indexOf(search) >= 0;
    })
    .slice()
    .reverse();
  var shown = WORK.page * CONFIG.WORK.PAGE_SIZE;
  return (
    "<p>Observed differences between successful server loads on this computer; not a workflow audit log. Initial loads establish a baseline. Downloaded files and failed requests do not update it. Most recent " +
    CONFIG.WORK.MAX_EVENTS +
    ' changes retained.</p><button type="button" data-work-act="ack-all">Acknowledge all changes</button>' +
    events.slice(0, shown).map(workChangeHtml).join("") +
    (events.length > shown ? '<button type="button" data-work-act="more">Show more changes</button>' : "") +
    (!events.length ? "<p>No observed changes yet.</p>" : "")
  );
}

function workChangeHtml(e){
  return (
    '<article class="work-record" data-work-record="' +
    esc(e.record) +
    '"><strong>' +
    esc(e.record) +
    "</strong>" +
    (STATE.byId && STATE.byId.has(e.record)
      ? '<button type="button" data-work-act="details">Open record</button>'
      : "<span> — Record not in loaded reports</span>") +
    "<p>" +
    esc(e.text) +
    "</p><small>Observed " +
    esc(centralTimestamp(e.at)) +
    "</small> " +
    (e.seen ? "Acknowledged" : '<button type="button" data-work-ack="' + esc(e.id) + '">Acknowledge</button>') +
    "</article>"
  );
}

function workQueueHtml(matches, untrackedIds){
  var shown = WORK.page * CONFIG.WORK.PAGE_SIZE;
  return (
    "<p>" +
    matches.length +
    " loaded records in this queue.</p>" +
    workDrillLabel() +
    matches
      .slice(0, shown)
      .map(function(g){
        // A drill-down shows only the tasks it counted, not the whole record.
        if (WORK.drill)
          g = Object.assign({}, g, {
            tasks: g.tasks.filter(function(t){
              return workDrillTask(t, WORK.drill);
            })
          });
        return WORK.layout === "table" ? workCompactRow(g) : workCardHtml(g);
      })
      .join("") +
    (matches.length > shown ? '<button type="button" data-work-act="more">Show more records</button>' : "") +
    untrackedIds.map(workUntrackedHtml).join("") +
    (!matches.length && !untrackedIds.length ? "<p>No matching work in the loaded reports.</p>" : "")
  );
}

function workUntrackedHtml(id){
  return (
    '<article class="work-record" data-work-record="' +
    esc(id) +
    '"><strong>' +
    esc(id) +
    "</strong><p>No longer reported / not in loaded data. Completion is not confirmed.</p><p>Personal follow-up: " +
    esc(WORK.personal[id].followup || "None") +
    "</p><p>" +
    esc(WORK.personal[id].note || "") +
    '</p><button type="button" data-work-act="clear-personal">Clear personal tracking</button></article>'
  );
}
// One-time event wiring; handlers are delegated so redraws need no rewiring.
function wireWorkCenter(){
  workLoad();
  wireWorkTools();
  document.getElementById("workCenter").addEventListener("change", function(ev){
    if (ev.target.id !== "workQualityType") return;
    WORK.qualityType = ev.target.value;
    WORK.page = 1;
    renderWorkCenter();
    document.getElementById("workQualityType").focus();
  });
  document.getElementById("workCenterBtn").addEventListener("click", function(){
    WORK.open = !WORK.open;
    workPersist();
    renderWorkCenter();
    if (WORK.open) document.getElementById("workTitle").focus();
  });
  document.getElementById("workPerson").addEventListener("change", function(){
    WORK.person = this.value;
    WORK.page = 1;
    workPersist();
    renderWorkCenter();
  });
  document.getElementById("workSearch").addEventListener("input", function(){
    WORK.search = this.value;
    WORK.page = 1;
    renderWorkCenter();
  });
  document.getElementById("workCenter").addEventListener("click", function(ev){
    var btn = ev.target.closest("button");
    if (!btn) return;
    var bucket = btn.getAttribute("data-work-bucket"),
      act = btn.getAttribute("data-work-act"),
      ack = btn.getAttribute("data-work-ack"),
      card = btn.closest("[data-work-record]");
    if (bucket) {
      WORK.drill = null;
      WORK.bucket = bucket;
      WORK.page = 1;
      renderWorkCenter();
      document.querySelector('[data-work-bucket="' + bucket + '"]').focus();
      return;
    }
    if (btn.hasAttribute("data-work-count")) {
      var row = btn.closest("[data-work-staff]");
      WORK.drill = {
        staff: row.getAttribute("data-work-staff"),
        type: row.getAttribute("data-work-type"),
        kind: btn.getAttribute("data-work-count")
      };
      WORK.bucket = "all";
      WORK.search = "";
      document.getElementById("workSearch").value = "";
      WORK.page = 1;
      renderWorkCenter();
      document.getElementById("workTitle").focus();
      return;
    }
    if (act === "clear-drill") {
      WORK.drill = null;
      renderWorkCenter();
      return;
    }
    if (act === "copy-summary" && card) {
      var record = STATE.byId && STATE.byId.get(card.getAttribute("data-work-record"));
      if (record)
        copyText(workCoordinationSummary(record), function(ok){
          document.getElementById("workMessage").textContent = ok
            ? "Coordination summary copied; personal notes excluded."
            : "Copy failed. Try again using your browser’s clipboard permission.";
        });
      return;
    }
    if (ack) {
      WORK.events.forEach(function(e){
        if (e.id === ack) e.seen = true;
      });
      workPersist();
      renderWorkCenter();
      return;
    }
    if (act === "details" && card) {
      openDrawer(card.getAttribute("data-work-record"), btn);
      return;
    }
    if (act === "clear-personal" && card) {
      var cleared = card.getAttribute("data-work-record");
      var f = card.querySelector(".work-personal");
      WORK_EDIT_BASE[cleared] = f
        ? JSON.parse(f.getAttribute("data-work-base") || "null")
        : WORK_BASE.personal[cleared] || null;
      delete WORK.personal[cleared];
      delete WORK.drafts[cleared];
      card.remove();
      workPersist().then(function(ok){
        document.getElementById("workMessage").textContent = ok
          ? "Personal tracking cleared."
          : "Clear was not saved. Reload saved tracking to review the current record.";
      });
      renderWorkCenter();
    }
    if (act === "ack-all") {
      WORK.events.forEach(function(e){
        e.seen = true;
      });
      workPersist();
      renderWorkCenter();
    }
    if (act === "more") {
      WORK.page++;
      renderWorkCenter();
    }
  });
  document.getElementById("workCenter").addEventListener("submit", function(ev){
    if (!ev.target.classList.contains("work-personal")) return;
    ev.preventDefault();
    var form = ev.target,
      id = form.closest("[data-work-record]").getAttribute("data-work-record");
    if (
      !Object.prototype.hasOwnProperty.call(WORK.personal, id) &&
      Object.keys(WORK.personal).length >= CONFIG.WORK.MAX_PERSONAL
    ) {
      WORK.storageError = "Personal tracking capacity reached. Clear an old record first.";
      renderWorkCenter();
      return;
    }
    WORK_EDIT_BASE[id] = JSON.parse(form.getAttribute("data-work-base") || "null");
    WORK.personal[id] = {
      watch: form.elements.watch.checked,
      doing: form.elements.doing.checked,
      followup: workDate(form.elements.followup.value),
      note: form.elements.note.value.slice(0, CONFIG.WORK.NOTE_LENGTH)
    };
    delete WORK.drafts[id];
    document.getElementById("workMessage").textContent = "Saving personal tracking…";
    workPersist().then(function(ok){
      if (ok && form.isConnected)
        form.setAttribute("data-work-base", JSON.stringify(WORK.personal[id] || null));
      document.getElementById("workMessage").textContent = ok
        ? "Personal tracking saved for " + id
        : "Personal tracking could not be saved. Review the storage warning.";
    });
    // Keep the form and its focus in place after saving.
    document.getElementById("workStorage").textContent = WORK.storageError;
  });
  renderWorkCenter();
}
