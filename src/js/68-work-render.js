// ============================================================================
// DAILY WORK, DRAWN — the My work & team panel: cards, team tables, queues,
// changes and the panel's event wiring. The model it draws (tasks, owners,
// queues, handoffs, change tracking) is in 65-work-center.js; storage is in
// 64-work-storage.js; navigation and backups in 66; data checks in 67.
// ============================================================================
// Every reported review on a record, open ones first, with the chosen
// person's rows marked.
function workTeamHtml(tasks){
  return (
    '<div class="work-table-wrap" role="region" aria-label="Review table; scroll horizontally on narrow screens" tabindex="0"><table class="work-table"><caption>Reported Team Reviews</caption><thead><tr><th>Review</th><th>Staff / Reported Reviewer</th><th>State</th><th>Status Updated</th></tr></thead><tbody>' +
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
          esc(workPersonText(t, "Not assigned / not reported")) +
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
  // An unsaved draft (kept across redraws by workCaptureDrafts) is shown in
  // preference to the saved value, so a refresh never discards typing.
  var id = g.p.record_id, personalKey = workPersonalKey(id),
    personal = WORK.drafts[personalKey] || g.personal,
    today = workDay(new Date());
  return (
    '<article class="work-record" data-work-record="' +
    esc(id) +
    '"><div class="work-record-head"><h3>' +
    permitNumberHtml(id, g.p) +
    " <span>" +
    esc((g.p.address || "").toUpperCase()) +
    "</span></h3>" +
    '<div><button type="button" data-work-act="copy-summary">Copy Coordination Summary</button> <button type="button" data-work-act="details" aria-label="Full Details for ' + esc(id) + '">Full Details</button></div></div><p>' +
    esc(workNext(g.p, g.tasks, WORK.person)) +
    "</p>" +
    // Personal markers are labelled as personal, so nobody mistakes them for
    // something recorded in Accela.
    (personal.doing
      ? '<p class="work-personal-label">Personal: marked in progress on this computer</p>'
      : "") +
    (personal.followup
      ? '<p class="work-personal-label">Personal follow-up: ' +
        esc(personal.followup) +
        (personal.followup <= today ? " — due" : "") +
        "</p>"
      : "") +
    // Each handoff says why it is ready and since when it has been seen.
    g.handoffs
      .map(function(h){
        return (
          '<p class="work-handoff"><strong>' +
          esc(h.type) +
          "</strong>: " +
          esc(h.reason) +
          " " +
          esc(h.doubt) +
          "Next owner: " +
          esc(h.owner) +
          ". First observed: " +
          esc(workFirstSeen(id, h.type)) +
          "</p>"
        );
      })
      .join("") +
    "<details" +
    (WORK.expanded.has(id) ? " open" : "") +
    "><summary>Team Reviews (" +
    g.tasks.length +
    ") and personal tracking</summary>" +
    workTeamHtml(g.tasks) +
    // data-work-base is the SAVED value (not the draft): the merge base for
    // this form's save (WORK_EDIT_BASE in 64-work-storage.js).
    '<form class="work-personal" data-personal-key="' + esc(personalKey) + '" data-work-base="' +
    esc(JSON.stringify(WORK.personal[personalKey] || null)) +
    '"><p>Personal to this browser on this computer. Coworkers cannot see these notes or markers.</p>' +
    '<label><input name="watch" type="checkbox"' +
    (personal.watch ? " checked" : "") +
    "> Watch This Record</label> " +
    '<label><input name="doing" type="checkbox"' +
    (personal.doing ? " checked" : "") +
    "> My Work In Progress</label>" +
    '<label>Follow Up <input name="followup" type="date" value="' +
    esc(personal.followup || "") +
    '"></label>' +
    '<label>Personal Note <textarea name="note" maxlength="' +
    CONFIG.WORK.NOTE_LENGTH +
    '">' +
    esc(personal.note || "") +
    "</textarea></label>" +
    '<button type="submit">Save Personal Tracking</button> <button type="button" data-work-act="clear-personal">Clear This Record’s Personal Tracking</button></form></details></article>'
  );
}
// Team workload: open tasks per staff member and task type. Each count is a
// button that drills into exactly those tasks (workDrillTask).
function workWorkloadHtml(groups){
  // One row per staff member and task type. "Action" tasks are the City's
  // move, "waiting" ones are someone else's (usually the applicant), and
  // "warnings" are action tasks at or past their warning age. The oldest age
  // shown is the longest any of those tasks has sat in its current stage.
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
    '<p>All loaded reports; independent of department list filters. Counts are tasks, not measures of staff productivity. Site Plan shows age without a formal deadline.</p><div class="work-table-wrap" role="region" aria-label="Review table; scroll horizontally on narrow screens" tabindex="0"><table class="work-table"><caption>Staff Workload By Review Task</caption><thead><tr><th>Staff</th><th>Task Type</th><th>Records</th><th>Actionable Tasks</th><th>Waiting Tasks</th><th>Warning Tasks</th><th>Oldest Stage Age (Business Days)</th></tr></thead><tbody>' +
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
    var id = form.getAttribute("data-personal-key") || form.closest("[data-work-record]").getAttribute("data-work-record");
    var value = {
      watch: form.elements.watch.checked,
      doing: form.elements.doing.checked,
      followup: workDate(form.elements.followup.value),
      note: form.elements.note.value
    };
    // Only a form that differs from what is saved is a draft; one that
    // matches again (the user undid their edit) stops being one.
    if (
      subjectSignature(value) !==
      subjectSignature(WORK.personal[id] || { watch: false, doing: false, followup: "", note: "" })
    )
      WORK.drafts[id] = value;
    else delete WORK.drafts[id];
  });
  // Which cards were expanded survives the redraw too.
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
      // When Accela does not report a current assignee, the last person to
      // act on the task can still pick their own name.
      else if (t.lastActor) names.add(t.lastActor);
    });
  });
  if (selected) names.add(selected);
  picker.innerHTML =
    '<option value="">Choose Your Name</option>' +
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
    : "";
  renderWorkNavigation();
  document.getElementById("workStorage").textContent = workStorageMessage();
  // Coverage is stated when a report is missing or not current: that is not
  // evidence that its work is finished. While every report is current the
  // explanation is left out (6.21, staff request).
  var html = workCoverage().indexOf("incomplete") < 0 ? "" : workFreshnessHtml(STATE.reports || {}, new Date());
  var box = document.getElementById("workFreshness"), old = box.querySelector("details");
  if (box.getAttribute("data-html") !== html) {
    var wasOpen = !!old && old.open;
    box.innerHTML = html;
    box.setAttribute("data-html", html);
    if (wasOpen && box.querySelector("details")) box.querySelector("details").open = true;
  }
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
// worst age colour of the person's own tasks, then the oldest; records of the
// same age as in the list (compareSameAge): the older date, then the number.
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
      }, 0),
      id: g.p.record_id
    });
    // The oldest date among the tasks of that age, as shown.
    var tie = keys.get(g);
    tie.date = g.owned.filter(function(t){ return (t.days || 0) === tie.age; })
      .map(function(t){ return fmtDate(taskAgeDate(g.p, t)); })
      .sort(function(x, y){ return compareSameAge({date: x, id: ""}, {date: y, id: ""}); })[0] || "";
  });
  return matches.sort(function(a, b){
    var follow = (a.personal.followup || "9999").localeCompare(b.personal.followup || "9999");
    if (follow) return follow;
    var ka = keys.get(a),
      kb = keys.get(b);
    return kb.rank - ka.rank || kb.age - ka.age || compareSameAge(ka, kb);
  });
}

// Personally tracked records that no loaded report contains any more. They
// stay visible in the queues that track them (watch, follow-ups) so a record
// leaving the report is never mistaken for finished work.
function workUntrackedIds(search){
  var today = workDay(new Date());
  return Object.keys(WORK.personal).filter(function(id){
    var mine = WORK.personal[id];
    if (STATE.byId && STATE.byId.has(id)) return false;
    var index = _personalAliasIndex || workBuildPersonalIndex(), loaded = index.loaded.get(recordNumberKey(id)) || [];
    if (loaded.some(function(p){ return workPersonalKey(p.record_id) === id; })) return false; // shown with its report row
    if (search && collapse(id).indexOf(search) < 0) return false;
    if (WORK.bucket === "watch") return mine.watch;
    if (WORK.bucket === "followup") return !!mine.followup;
    if (WORK.bucket === "due") return !!mine.followup && mine.followup <= today;
    return false;
  });
}

function workChangesHtml(search){
  var events = workEventsForPerson()
    .filter(function(e){
      return !search || collapse(e.record + " " + e.text).indexOf(search) >= 0;
    })
    .slice()
    .reverse();
  var shown = WORK.page * CONFIG.WORK.PAGE_SIZE;
  return (
    (WORK.person ? "<p>Observed differences in " + esc(WORK.person) + "\u2019s tasks" : "<p><strong>Choose your name above to track changes to your tasks.</strong> Observed differences") +
    " between successful server loads on this computer; not a workflow audit log. Initial loads, and choosing a name, establish a baseline. Downloaded files and failed requests do not update it. Most recent " +
    CONFIG.WORK.MAX_EVENTS +
    (WORK.events.some(function(e){ return typeof e.person !== "string"; }) ? " changes across all names. Earlier unscoped history remains saved outside this person's list. " : " changes across all names. ") +
    '</p><button type="button" data-work-act="ack-all">Acknowledge All Changes</button>' +
    events.slice(0, shown).map(workChangeHtml).join("") +
    (events.length > shown ? '<button type="button" data-work-act="more">Show More Changes</button>' : "") +
    (!events.length ? workEmptyHtml(search ? "No observed change matches your search." : "No observed changes yet.") : "")
  );
}

// Nothing to list here (D-06). A queue is a place, like a view of the permit
// lists, not a filter: Reset filters clears the search, the count opened from
// Team workload and the check type, and stays in the queue. As in the permit
// lists, no button while no record is loaded and resetting could show nothing.
// Saved changes and tracked records are listed without any report, though: a
// search that hides those can be cleared (V, 7.54).
function workEmptyHtml(text){
  var filtered = collapse(WORK.search) || WORK.drill || (WORK.bucket === "quality" && (WORK.qualityType || "all") !== "all");
  var hidden = (STATE.permits || []).length || (WORK.bucket === "changes" ? workEventsForPerson() : workUntrackedIds("")).length;
  return emptyStateHtml(text, filtered && hidden ? "work" : "");
}
function resetWorkFilters(){
  WORK.search = "";
  document.getElementById("workSearch").value = "";
  WORK.drill = null;
  if (WORK.bucket === "quality") WORK.qualityType = "all";
  WORK.page = 1;
  renderWorkCenter();
  document.getElementById("workSearch").focus();
}

function workChangeHtml(e){
  return (
    '<article class="work-record" data-work-record="' +
    esc(e.record) +
    '"><strong>' +
    permitNumberHtml(e.record) +
    "</strong>" +
    (STATE.byId && STATE.byId.has(e.record)
      ? '<button type="button" data-work-act="details" aria-label="Full Details for ' + esc(e.record) + '">Full Details</button>'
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
    (matches.length > shown ? '<button type="button" data-work-act="more">Show More Records</button>' : "") +
    untrackedIds.map(workUntrackedHtml).join("") +
    (!matches.length && !untrackedIds.length ? workEmptyHtml("No matching work in the loaded reports.") : "")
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
    '</p><button type="button" data-work-act="clear-personal">Clear Personal Tracking</button></article>'
  );
}
// One-time event wiring; handlers are delegated so redraws need no rewiring.
function wireWorkCenter(){
  workLoad();
  wireWorkTools();
  var panel = document.getElementById("workCenter");
  panel.addEventListener("change", function(ev){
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
    // Combined workload needs every section's reports (roadmap B2).
    if (WORK.open) { ensureSources(); document.getElementById("workTitle").focus(); }
  });
  document.getElementById("workPerson").addEventListener("change", function(){
    WORK.person = this.value;
    WORK.page = 1;
    // A fresh baseline for this person now, so the next load reports changes.
    if (_lastGoodData) observeWork();
    workPersist();
    renderWorkCenter();
  });
  document.getElementById("workSearch").addEventListener("input", function(){
    WORK.search = this.value;
    WORK.page = 1;
    renderWorkCenter();
  });
  panel.addEventListener("click", workCenterClick);
  panel.addEventListener("submit", saveWorkPersonal);
  renderWorkCenter();
}

// Every button in the panel, delegated. A button says what it does with
// one attribute: data-work-bucket (open a queue), data-work-count (drill
// into a workload count), data-work-ack (acknowledge one change) or
// data-work-act (one of WORK_ACTIONS, on the panel or its record card).
function workCenterClick(ev){
  var btn = ev.target.closest("button");
  if (!btn) return;
  var bucket = btn.getAttribute("data-work-bucket"),
    ack = btn.getAttribute("data-work-ack"),
    act = btn.getAttribute("data-work-act"),
    action = act && Object.prototype.hasOwnProperty.call(WORK_ACTIONS, act) ? WORK_ACTIONS[act] : null;
  if (btn.hasAttribute("data-empty-reset")) resetWorkFilters();
  else if (bucket) openWorkBucket(bucket);
  else if (btn.hasAttribute("data-work-count")) drillWorkCount(btn);
  else if (ack) acknowledgeWorkChange(ack);
  else if (action) action(btn, btn.closest("[data-work-record]"));
}

function openWorkBucket(bucket){
  WORK.drill = null;
  WORK.bucket = bucket;
  WORK.page = 1;
  renderWorkCenter();
  document.querySelector('[data-work-bucket="' + bucket + '"]').focus();
}

// A drill-down shows exactly the tasks a workload count counted, across all
// records, so the search and queue are reset to "all".
function drillWorkCount(btn){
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
}

function acknowledgeWorkChange(id){
  workEventsForPerson().forEach(function(e){
    if (e.id === id) e.seen = true;
  });
  workPersist();
  renderWorkCenter();
}

// data-work-act values. `card` is the record card the button sits in (null
// for panel-wide buttons); card actions do nothing without one.
var WORK_ACTIONS = {
  "clear-drill": function(){
    WORK.drill = null;
    renderWorkCenter();
  },
  "copy-summary": function(btn, card){
    var record = card && STATE.byId && STATE.byId.get(card.getAttribute("data-work-record"));
    if (!record) return;
    copyText(workCoordinationSummary(record), function(ok){
      document.getElementById("workMessage").textContent = ok
        ? "Coordination summary copied; personal notes excluded."
        : "Copy failed. Try again using your browser’s clipboard permission.";
    });
  },
  details: function(btn, card){
    if (card) openDrawer(card.getAttribute("data-work-record"), btn);
  },
  "clear-personal": clearWorkPersonal,
  "ack-all": function(){
    workEventsForPerson().forEach(function(e){
      e.seen = true;
    });
    workPersist();
    renderWorkCenter();
  },
  more: function(){
    WORK.page++;
    renderWorkCenter();
  }
};

// Clearing is a save like any other: the form's baseline goes into the
// merge, so a clear here cannot erase a newer edit from another window.
function clearWorkPersonal(btn, card){
  if (!card) return;
  var cleared = card.getAttribute("data-work-record");
  var f = card.querySelector(".work-personal");
  if (f && f.getAttribute("data-personal-key")) cleared = f.getAttribute("data-personal-key");
  WORK_EDIT_BASE[cleared] = f
    ? JSON.parse(f.getAttribute("data-work-base") || "null")
    : WORK_BASE.personal[cleared] || null;
  delete WORK.personal[cleared];
  delete WORK.drafts[cleared];
  card.remove();
  workPersist().then(function(ok){
    document.getElementById("workMessage").textContent = ok
      ? "Personal tracking cleared."
      : "Clear was not saved. Reload Saved Tracking to review the current record.";
  });
  renderWorkCenter();
}

// Saving one record's personal tracking (the form on its card). The form
// carries the value it was drawn with (data-work-base), which becomes the
// merge base for this record (WORK_EDIT_BASE in 64-work-storage.js).
function saveWorkPersonal(ev){
  if (!ev.target.classList.contains("work-personal")) return;
  ev.preventDefault();
  var form = ev.target,
    id = form.getAttribute("data-personal-key") || form.closest("[data-work-record]").getAttribute("data-work-record");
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
  document.getElementById("workStorage").textContent = workStorageMessage();
}

// Which reports the workload lacks: those with a problem by name, grouped by
// what is wrong; every report's state is one click away (user test, December
// 2026: all eleven in one paragraph was a wall of text). Pure.
function workFreshnessHtml(reports, now){
  var bad = {}, all = Object.keys(REPORT_SOURCES).map(function(id){
    var state = freshnessState(reports[id], now), word = FRESHNESS[state].word;
    if (["stale", "unavailable", "old", "file"].indexOf(state) >= 0) (bad[word] = bad[word] || []).push(REPORT_SOURCES[id].label);
    return REPORT_SOURCES[id].label + ": " + word;
  });
  var words = Object.keys(bad).map(function(w){ return "<strong>" + esc(w) + ":</strong> " + esc(bad[w].join(", ")) + "."; });
  return words.concat(esc(workCoverage() + " Missing data is not evidence of completion.")).join(" ") +
    "<details><summary>All Reports</summary>" + esc(all.join(" \u00b7 ") + ". " + landUseWindowNote()) + "</details>";
}
