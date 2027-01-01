// ============================================================================
// REVIEW TASKS — each track's tasks, categories and statuses
// ============================================================================
// Shared domain calculations. Views are projections of tasks, not HTML.
// A new track declares task fields and policies in REVIEW_TRACKS; its report
// adapter fills those fields. The selectors below are shared by lists and
// metrics, including missing-date fallback and per-track deadlines.
function taskCategory(status, track){
  var def = REVIEW_TRACKS[track] || {};
  var key = collapse(status);
  if (def.statusCategories && Object.prototype.hasOwnProperty.call(def.statusCategories, key)) {
    return def.statusCategories[key];
  }
  return categorizeStatus(status);
}

// A view may explicitly group a parent task type with its child tasks.
// Parent relationships come from the source, never a formatted display label.
// Open/staff/department filters still have to hold on this SAME actual task.
function taskTypeMatches(view, task, selected){
  if (task.taskType === selected) return true;
  return (view.taskTypeParents || []).some(function(parent){
    return collapse(selected) === collapse(parent) && collapse(task.parent) === collapse(parent);
  });
}

function taskAge(status, date, intake){
  return daysBetween(countFromIntake(status) || !date ? intake : date, STATE.today);
}
// The date reviewTasks counted a task's age from.
function taskAgeDate(p, t){
  var def = REVIEW_TRACKS[t.track] || {};
  if (t.date && (def.calendarAge || !countFromIntake(t.status))) return t.date;
  return def.startDate ? t.startDate : p.intake_date;
}

function reviewTasks(p, track){
  var def = REVIEW_TRACKS[track] || {};
  if (def.suppress && def.suppress(p)) return [];
  // A track whose tasks are a list on the permit (Site Plan, issuance,
  // issued permits, intake): each already
  // carries its own fields; the track decides its category.
  if (def.taskList) {
    // R5: a list track owns only the records that carry its flag. Two tracks
    // may read the same list (a test view over the issued facts), and
    // without this check each would draw blocks on the other's records.
    if (def.present && !p[def.present]) return [];
    return def.taskList(p).map(function(t){
      var tr = def.categorize(t, p);
      if (tr[0] === null) return null;
      var owner = approvalAssignee(t.status, t.reviewer, t.actionBy);
      var basis = identityConflict(p) ? "conflict" : owner ? "approval" : "known";
      // assignedDate: since when the assignee has the task. Only for a person the
      // source names, and only while it is theirs (not once it is completed).
      // No age, group or limit reads it.
      return { assignment: basis, id: t.id, v: t.id, key: t.key || t.label, legacyKey: t.legacyKey || "", keyVerified: t.keyVerified !== false, track: track, label: t.label, rev: t.reviewer || owner || "",
        status: t.status || "", date: t.date || null, startDate: def.startDate ? def.startDate(p, t) : null,
        cat: tr[0], sub: tr[1] || "", chip: t.chip || "",
        recordStatus: t.recordStatus || "", blockers: t.blockers || "", nextAction: t.nextAction || "", comments: t.comments || "", dept: t.dept || "", taskType: t.task || "", parent: t.parent || "",
        active: t.active, activityKnown: t.activityKnown, complete: t.complete, completionKnown: t.completionKnown,
        actionBy: t.actionBy || "", actionDept: t.actionDept || "",
        assignedDate: t.reviewer && !taskCompleted(t) && t.assignedDate || null,
        days: def.calendarAge && t.date ? Math.max(0, calendarDaysBetween(t.date, STATE.today)) :
          taskAge(t.status, t.date || null, def.startDate ? def.startDate(p, t) : p.intake_date) };
    }).filter(function(t){ return t !== null; });
  }
  var out = [];
  (def.tasks || []).forEach(function(spec){
    if (!p[spec.present]) return;
    var prefix = spec.prefix, status = clean(p[prefix + "_status"]);
    var tr = taskCategory(status, track);
    // At Permit Issuance: filed under the issuance card, with the evidence's
    // verdict as its sub-status (roadmap R1), never a bare "ready".
    // `chip` is the smaller choice of the card it is under (taskSubChip): the
    // status its row shows, so that the choice and its rows say the same.
    var at = def.readyOverride ? issuanceRowStatus(p) : null;
    if (at) tr = [CAT_READY, at.verdictSub];
    if (tr[0] === null) return;
    var date = p[prefix + "_status_date"] || null;
    // Roadmap A3: `rev` is the current assignee when the live task list
    // reports one (assignment "known"), else the last person who acted,
    // marked "unknown" so the work panel never treats them as the owner.
    // The staff-approved approval-actor exception has basis "approval".
    var asg = taskAssignment(p, spec.id, prefix);
    var inactive = taskCategory(status, track)[0] === null;
    out.push({ id: spec.id, v: spec.id, track: track, label: spec.label || def.name,
      rev: inactive ? "" : asg.name, status: status, date: date,
      cat: tr[0], sub: tr[1] || "", chip: at ? at.sub : "", comments: clean(p[prefix + "_comments"]),
      assignment: identityConflict(p) ? "conflict" : asg.basis || (asg.known ? "known" : "unknown"), actionBy: inactive ? "" : asg.actionBy,
      assignedDate: asg.date, dept: asg.dept, others: inactive ? [] : (asg.others || []),
      days: taskAge(status, date, p.intake_date) });
  });
  return out;
}

// Where one review of a permit at Permit Issuance stands, for deciding which
// views list the permit: "absent" (no such review), "not required", "not
// started" (no status), "open" (any other status, recognized or not: D-61),
// "approved", or "" for a review that decides nothing: Withdrawn, Closed, or
// one no view lists (Building Code on BLDCRZ and BLDRRZ: D-65).
// An open task on the live list is newer than the report, so its review is
// open even where the report says Not Required.
function reviewStanding(p, track){
  var spec = REVIEW_TRACKS[track].tasks[0], unlisted = track === "plan" && suppressesPlanTrack(p.record_id);
  if (!p[spec.present]) return "absent";
  var status = p[spec.prefix + "_status"], none = collapse(status) === "not required", blank = !clean(status);
  if ((none || blank) && liveTasksFor(p, spec.id).some(function(t){ return collapse(t.status) !== "not required"; }))
    return unlisted ? "" : "open";
  if (none) return "not required";
  if (blank) return unlisted ? "absent" : "not started";
  var cat = taskCategory(status, track)[0];
  return unlisted || cat === null ? "" : cat === CAT_REV_DONE ? "approved" : "open";
}

// Is this review left out of its view at Permit Issuance? (Maintainer,
// December 21 and 23, 2026; docs/DECISION_VERIFICATION.md has every case.)
//   D-32, D-33, D-63: every review the permit has is Not Required, or it has
//     none. It is worked in the Online Permits queues, so its review views let
//     it go, but only while those queues do list it (onlineListsNoReview):
//     never listed nowhere. That answer has read every task, so a review with
//     no status is then one the permit does not have.
//   D-34, D-37, D-61: this one is Not Required and the other is approved or
//     open: only the other's view lists the permit.
// Only the lists change. The task stays, so Full details, search and the
// permit's facts read as before.
function reviewSetAside(p, track){
  var def = REVIEW_TRACKS[track] || {};
  if (!p.ready || !def.readyOverride) return false;
  // Most reviews have a status that keeps their view; ask no more of them.
  var own = collapse(p[def.tasks[0].prefix + "_status"]);
  if (own && own !== "not required") return false;
  var mine = reviewStanding(p, track);
  if (mine !== "not required" && mine !== "not started") return false;
  var others = def.others.map(function(other){ return reviewStanding(p, other); });
  if (onlineListsNoReview(p) && others.every(function(s){
    return s === "absent" || s === "not required" || s === "not started";
  })) return true;
  return mine === "not required" && others.some(function(s){ return s === "approved" || s === "open" || s === "not started"; });
}

// A view's own grouping of its track's tasks (REVIEW_TYPES `regroup`, 6.43):
// the Issued permits queues file the same task under cards that suit the
// queue (where its inspections stand) instead of the track's age cards. The
// cached tasks are never changed; the view counts and filters copies.
// IPERF (7.33): a filter pass asked for every permit's copies afresh, about
// 19,000 permits per Issued queue pass. The copies depend only on the view,
// the permit snapshot, its task list and the day, so the open view's are kept
// (by permit, with the task list they came from) and made again whenever any
// of these differ. Only the open view asks for them (the filter pass, its
// drawn rows, Metrics), so opening another view, a new snapshot or a new day
// starts again: the store holds at most one view's copies of one snapshot.
// It holds permits, so it is dropped as soon as the snapshot or the view
// changes (forgetViewTasks): kept any longer, it would keep a refreshed-away
// snapshot alive. Callers never change the copies.
var _viewTaskCopies = null;
function forgetViewTasks(){ _viewTaskCopies = null; }
function viewTasks(view, p, tasks){
  if (!view || !view.regroup || !tasks.length) return tasks;
  var day = STATE.today ? STATE.today.getTime() : 0, kept = _viewTaskCopies;
  if (!kept || kept.view !== view.id || kept.regroup !== view.regroup || kept.day !== day || kept.permits !== STATE.permits)
    kept = _viewTaskCopies = {view: view.id, regroup: view.regroup, day: day, permits: STATE.permits, byRecord: new Map()};
  var hit = kept.byRecord.get(p);
  if (hit && hit.tasks === tasks) return hit.out;
  var out = regroupTasks(view, p, tasks);
  kept.byRecord.set(p, {tasks: tasks, out: out});
  return out;
}

function regroupTasks(view, p, tasks){
  return tasks.map(function(t){
    // IPERF (7.33): a list track's task (the literal in reviewTasks) is
    // copied field by field, about five times faster than Object.assign over
    // 19,000 tasks; any other task by Object.assign. Both copy the same own
    // fields as the for-in with hasOwnProperty they replace.
    var tr = view.regroup(t, p, STATE.today);
    var copy = (REVIEW_TRACKS[t.track] || {}).taskList ? copyListTask(t) : Object.assign({}, t);
    copy.cat = tr[0]; copy.sub = tr[1] || "";
    return copy;
  });
}
// Every field of the list-track literal in reviewTasks, and nothing else.
// A field added there must be added here: tests/js/issued-performance.test.js
// compares the two for every list track.
function copyListTask(t){
  return { assignment: t.assignment, id: t.id, v: t.v, key: t.key, legacyKey: t.legacyKey, keyVerified: t.keyVerified, track: t.track, label: t.label, rev: t.rev,
    status: t.status, date: t.date, startDate: t.startDate, cat: t.cat, sub: t.sub, chip: t.chip,
    recordStatus: t.recordStatus, blockers: t.blockers, nextAction: t.nextAction, comments: t.comments, dept: t.dept, taskType: t.taskType, parent: t.parent,
    active: t.active, activityKnown: t.activityKnown, complete: t.complete, completionKnown: t.completionKnown,
    actionBy: t.actionBy, actionDept: t.actionDept, assignedDate: t.assignedDate, days: t.days };
}

// Only reuse normalized tasks for the exact immutable snapshot and age day.
function tasksFor(p, track){
  var cache = STATE.tasks && STATE.byId && STATE.byId.get(p.record_id) === p &&
    STATE.taskCacheDay === STATE.today.getTime() ? STATE.tasks.get(p.record_id) : null;
  return cache && cache[track] ? cache[track] : reviewTasks(p, track);
}

// The status as staff read it. Building-side statuses get the office's
// wording (statusDisplay); a task on a list track shows Accela's own words. No
// status yet means the application is in, but no review has started.
// sub: the task's sub-status; a track's statusFromSub names those shown
// instead of the reported status.
function taskStatusText(track, status, sub, recordStatus){
  if (track === "itk" && sub === INTAKE_LEFT_SUB) return recordStatus || "Status unknown";
  if (status === "Check workflow flags") return "Check Workflow Flags";   // kept as stored: work tracking compares it
  var def = REVIEW_TRACKS[track] || {};
  if (sub && (def.statusFromSub || []).indexOf(sub) >= 0) return sub;
  return (def.taskList ? clean(status) : statusDisplay(status)) || def.emptyStatus || "Application In Line";
}

function primaryReviewTask(tasks, track){
  var priority = (REVIEW_TRACKS[track] || {}).priority ||
    [CAT_NEEDS_REV, CAT_IN_LINE, CAT_ON_APPL, CAT_OTHER, CAT_REV_DONE, CAT_READY];
  return tasks.reduce(function(best, task){
    if (!best) return task;
    var a = priority.indexOf(task.cat), b = priority.indexOf(best.cat);
    // D-138: among tasks that wait for the applicant, the LM parent speaks for all.
    return a >= 0 && (b < 0 || a < b || a === b && task.sub === SUB_LM_APPLICANT) ? task : best;
  }, null);
}

function taskColour(task){
  if (task.days === null) return "unknown";
  var th = thresholdsFor(task.cat, task.sub, task.track);
  if (th.none) return "green";
  if (th.alert !== null && task.days >= th.alert) return "red";
  if (th.warn !== null && task.days >= th.warn) return "yellow";
  return "green";
}

function permitMembershipRow(p, records, now){
  var membership;
  return {getAttribute: function(name){
    if (name === "data-view-membership") {
      if (membership === undefined) membership = recordViewMembership(p, records, now);
      return membership;
    }
    if (name === "data-sign") return isSignPermit(p.record_id) ? "1" : "0";
    if (name === "data-record-id") return p.record_id;
    var match = name.match(/^data-has(.+)$/);
    return match && tasksFor(p, match[1]).length && !reviewSetAside(p, match[1]) ? "1" : "0";
  }};
}
function permitInReviewType(p, rt, records, now){
  return inReviewType(permitMembershipRow(p, records, now), rt);
}

function blockingReviews(p, track){
  var others = (REVIEW_TRACKS[track] || {}).others || [];
  var labels = [];
  others.forEach(function(other){
    tasksFor(p, other).forEach(function(t){
      if (stageOwner(t.cat, t.sub, other) === "done" || t.cat === CAT_READY) return;
      var label = (others.length > 1 ? REVIEW_TRACKS[other].name + ": " : "") + stageLabel(t.cat, t.sub);
      if (labels.indexOf(label) < 0) labels.push(label);
    });
  });
  return labels;
}

// Does the permit have this track at all (whether or not a task is open)?
function trackPresent(p, track){
  var def = REVIEW_TRACKS[track] || {};
  if (def.taskList) return !!(def.present ? p[def.present] : def.taskList(p).length);
  return (def.tasks || []).some(function(t){ return p[t.present]; });
}

// The word before the person on a fixed review row (A3): "Assigned to" only
// when the live task list says so; otherwise the report's last actor is
// called exactly that. Nobody at all: "Assigned to: Not reported".
function assignmentLabel(asg){
  return asg.basis === "approval" ? "Assigned To" : (asg.known || !asg.name ? "Assigned To" : "Last Action By");
}

function renderReviewBlocks(p){
  return Object.keys(REVIEW_TRACKS).map(function(track){
    var def = REVIEW_TRACKS[track];
    if (def.suppress && def.suppress(p)) return "";
    if (def.taskList) {
      // One block per open task; with several, the one that decides the
      // record's status, age and queue is marked, as on Historic.
      // SP1 (7.20): a track with drawTasks "lead" (Site Plan: 2,000 records
      // carried about 25,000 subtasks, 171 page elements each record, all
      // but one hidden) draws only that lead task. Every task stays in the
      // record, so search, filters, counts, Copy list and Full details are
      // unchanged; a further task's block is drawn the first time a filter or
      // search shows it (ensureTaskBlocks, 80-filtering.js).
      var list = tasksFor(p, track);
      var lead = list.length > 1 ? (primaryReviewTask(list, track) || {}).id : null;
      return list.map(function(t){
        if (def.drawTasks === "lead" && lead !== null && t.id !== lead) return "";
        return taskListBlock(p, track, t, list, lead);
      }).join("");
    }
    // With several open tasks on one track (Historic), mark the one that
    // decides the permit's status, age and queue, so the two read differently.
    var openTasks = (def.tasks || []).length > 1 ? tasksFor(p, track) : [];
    var leadId = openTasks.length > 1 ? (primaryReviewTask(openTasks, track) || {}).id : null;
    var shown = (def.tasks || []).filter(function(spec){ return !!p[spec.present]; }).length;
    return (def.tasks || []).map(function(spec){
      var prefix = spec.prefix, raw = clean(p[prefix + "_status"]);
      var tr = taskCategory(raw, track), date = p[prefix + "_status_date"];
      var asg = taskAssignment(p, spec.id, prefix);
      return renderTrackBlock(p, { track: track, label: spec.label || def.name, has: !!p[spec.present],
        reviewer: asg.name, lastActor: raw && taskCategory(raw, track)[0] !== null ? asg.actionBy : "", status: raw, date: date, dateText: date ? fmtDate(date) : "",
        comments: clean(p[prefix + "_comments"]), cat: tr[0], sub: tr[1], dept: asg.dept,
        reviewerLabel: assignmentLabel(asg), emptyReviewer: asg.known ? "Unassigned" : "Not reported",
        reviewerTitle: asg.known ? "" : "Current assignment not reported",
        variant: def.tasks.length > 1 ? spec.id : "", lead: leadId !== null && leadId === spec.id, several: shown > 1 });
    }).join("");
  }).join("");
}

// One task of a task-list track as its block (renderReviewBlocks, and
// ensureTaskBlocks when a lead-only row first shows another task).
function taskListBlock(p, track, t, list, lead){
  var def = REVIEW_TRACKS[track];
  return renderTrackBlock(p, { track: track, label: t.label, has: true, reviewer: t.rev,
    reviewerLabel: (def.kind === "record" && def.reviewerLabel) || "Assigned To",
    emptyReviewer: def.emptyReviewer, lastActor: def.kind === "record" && !def.showsActor ? "" : t.actionBy,
    recordStatus: t.recordStatus, nextAction: t.nextAction, status: t.status, date: t.date, dateText: t.date ? fmtDate(t.date) : "", comments: t.comments, cat: t.cat, sub: t.sub,
    variant: t.id, lead: lead !== null && lead === t.id, dept: t.dept, several: list.length > 1 });
}

// One track's row values: the track's own rowValues (fixed-field tracks,
// from the row's filter and age state), else its primary task's.
function trackRowValues(p, track, f, a){
  var def = REVIEW_TRACKS[track];
  if (def.rowValues) return def.rowValues(f, a);
  var tasks = tasksFor(p, track), task = primaryReviewTask(tasks, track);
  var v = {has: tasks.length > 0, cat: task ? task.cat : "", sub: task ? task.sub : "", rev: task ? task.rev : "",
    days: task ? task.days : null, stxt: task && task.date ? fmtDate(task.date) : "",
    waiting: !!task && (countFromIntake(task.status) || !task.date)};
  // A track whose tasks also carry their own start date (startDate, 6.60).
  if (task && def.startDate) {
    v.startdays = task.startDate ? daysBetween(task.startDate, STATE.today) : "";
    v.starttxt = task.startDate ? fmtDate(task.startDate) : "";
  }
  return v;
}

// Every track's data attributes on a row (data-has<track>, data-<track>-cat,
// -sub, -rev, -days, -stxt, -waiting, and -startdays / -starttxt where the
// track reports a start date), which the filters, sorting and
// metrics read. One writer for all tracks (6.61; Plan, Zoning and Historic
// used to be written by hand).
function trackAttrs(p, f, a, onlyTrack){
  return Object.keys(REVIEW_TRACKS).map(function(track){
    var v = trackRowValues(p, track, f, a);
    // A record family is rebuilt on track changes. Keep every membership
    // flag (including intake exclusions), but only its own dates and status.
    var flag = ' data-has' + track + '="' + (v.has ? "1" : "0") + '"';
    if (onlyTrack && onlyTrack !== track) return flag;
    var attrs = {cat: v.cat || "", sub: v.sub || "", rev: v.rev || "",
      days: v.days !== null && v.days !== undefined && v.days !== "" ? v.days : "",
      stxt: v.stxt || "", waiting: v.waiting ? "1" : "0"};
    if (v.startdays !== undefined) { attrs.startdays = v.startdays; attrs.starttxt = v.starttxt; }
    return flag + Object.keys(attrs).map(function(k){
      return ' data-' + track + '-' + k + '="' + esc(attrs[k]) + '"';
    }).join("");
  }).join("");
}

// The person the Staff column shows for a task (6.32): the assignee, or with
// nobody assigned the last person who acted on a started task. Record tracks
// (issuance, issued) name nobody. The reviewer pills and filter use this name
// too (6.33): a filter that matched only assignees returned nothing for a name
// the Staff column showed (staff report, Terry Smith on Needs Review).
// Site Plan filters on the assigned person only. A previous actor stays
// searchable by name. Queues, My work and Metrics use the assignee alone.
function taskStaff(t){
  if (t.rev) return t.rev;
  var def = REVIEW_TRACKS[t.track] || {};
  if (def.assigneeOnly || (def.kind === "record" && !def.showsActor) || !clean(t.status)) return "";
  return clean(t.actionBy);
}

// Who is responsible for a task (R1, 7.92): the one answer for My Review Queue,
// Unassigned, Metrics, My Work & Team and the Action Center.
//   assigned    a source names the current assignee
//   approval    nobody is assigned; `name` approved it (credit, not an assignment)
//   unassigned  the source of assignments has the task and names nobody
//   unknown     no source reports the assignment; `name` is empty and
//               `actor` the last person who acted
//   conflict    the reports disagree on which record this is
//   team        its list is one group's shared work (`team` of the track)
//   none        its list has no assignee (Issued Permits)
function isTeamName(name){ return Object.keys(REVIEW_TRACKS).some(function(k){ return !!name && REVIEW_TRACKS[k].team === name; }); }
function taskOwner(t){
  var def = REVIEW_TRACKS[t.track] || {}, team = def.team;
  if (team) return {state: "team", name: team, actor: t.actionBy || ""};
  if (def.kind === "record" && !def.assigneeOnly) return {state: "none", name: "", actor: t.actionBy || ""};
  if (t.assignment === "conflict") return {state: "conflict", name: "", actor: t.rev || t.actionBy || ""};
  if (t.assignment === "unknown") return {state: "unknown", name: "", actor: t.rev || t.actionBy || ""};
  return {state: !t.rev ? "unassigned" : t.assignment === "approval" ? "approval" : "assigned", name: t.rev || "", actor: t.actionBy || ""};
}

// Queue predicates always apply to the same task as reviewer/category filters.
function taskMatchesQueue(task, preset, reviewer){
  var ours = stageOwner(task.cat, task.sub, task.track) === "ours", owner = taskOwner(task);
  // Names on tasks are already one per person (33-staff-names.js); a saved
  // "my name" from before 6.34 is resolved the same way.
  // Assigned, never only credited with an approval (7.92).
  var theirs = !!reviewer && owner.state === "assigned" && owner.name === staffName(reviewer);
  if (preset === "mine") return theirs && ours;
  if (preset === "online-unassigned") return owner.state === "unassigned";
  // The queues of Online Permits have no "ours": what is assigned to you there
  // is yours, also while it waits for a payment or an answer (7.84). With the
  // rule above a person with ten permits at issuance read "0 permits".
  if (preset === "online-mine") return theirs;
  if (preset === "unassigned") return owner.state === "unassigned" && (ours || task.track === "iss");
  if (preset === "overdue") return taskColour(task) === "red";
  if (preset === "applicant") return stageOwner(task.cat, task.sub, task.track) === "applicant";
  return true;
}
