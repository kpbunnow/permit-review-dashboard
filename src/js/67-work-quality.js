// ============================================================================
// DATA CHECKS — gaps in the reported evidence: no reviewer on actionable work,
// missing dates the age clock needs, statuses the dashboard cannot map, and
// Site Plan workflow flags that disagree with the status text or are missing.
//
// They explain what to verify and where; they never edit assignments or
// workflow, and a check is not proof of an error (an approved-looking task
// can legitimately wait to be advanced).
// ============================================================================
var WORK_QUALITY_TYPES = {
  all: "All Checks",
  assignment: "Reviewer / Assignment",
  dates: "Missing Dates",
  status: "Unrecognized / Missing Status",
  flags: "Workflow Completion Flags"
};
// Cached per record object until the next renderAll (which replaces both the
// records and this cache). The checks never depend on today's date.
function workQualityIssues(p){
  var cache = STATE.workQualityCache;
  if (cache && STATE.byId && STATE.byId.get(p.record_id) === p) {
    if (cache.has(p)) return cache.get(p);
    var issues = calculateWorkQualityIssues(p);
    cache.set(p, issues);
    return issues;
  }
  return calculateWorkQualityIssues(p);
}
// Evidence gaps for one record. Building-side tracks are checked first, then
// each Site Plan task; each issue says what to verify and where.
function calculateWorkQualityIssues(p){
  // Each issue names its task, the reported reviewer and the report it came
  // from, so the Data checks list can show how fresh that evidence is.
  var issues = [],
    intakeFlagged = false;
  function add(kind, t, detail, action){
    issues.push({
      kind: kind,
      label: t.label || t.task || "Record",
      reviewer: t.rev || t.reviewer || approvalAssignee(t.status, t.reviewer, t.actionBy) || "Not reported",
      source: t.source || "landuse",
      detail: detail,
      action: action
    });
  }
  // A task's age is measured from its status date, or from the record's
  // intake/open date while nothing has happened yet (countFromIntake). Flag
  // whichever date that clock needs and the report did not supply; the
  // missing intake date is reported once per record, not once per task.
  function dates(t){
    if (!t.date && !countFromIntake(t.status))
      add(
        "dates",
        t,
        "A usable task status date is not reported. Stage age may fall back to the record intake date.",
        "Check the task status date in Accela and the report export."
      );
    if ((countFromIntake(t.status) || !t.date) && !p.intake_date && !intakeFlagged) {
      intakeFlagged = true;
      add(
        "dates",
        t,
        "A usable record intake/open date is not reported, so the age clock has no reliable start.",
        "Verify the record intake/open date and report fields."
      );
    }
  }
  // Only tracks with fixed task fields are categorized from their status text
  // (STATUS_TO_CATEGORY), so only their status can be unrecognized. A track
  // whose tasks are a list (Site Plan, issuance) decides from its own
  // evidence: an issuance task with no status or reviewer is normal (6.64).
  workTasks(p)
    .filter(function(t){
      return (REVIEW_TRACKS[t.track] || {}).tasks && workOpen(t);
    })
    .forEach(function(t){
      checkReviewTask(t, add, dates);
    });
  if (!landUseRecordOpen(p)) return issues;
  var lm = landReadinessFor(p);
  (p.lu_tasks || []).forEach(function(t){
    checkLandUseTask(t, p, lm, add, dates);
  });
  return issues;
}
// A Building Code, Zoning or Historic task: unassigned actionable work and
// statuses the dashboard has no mapping for.
function checkReviewTask(t, add, dates){
  if (workOwner(t) === "ours" && !t.rev)
    add(
      "assignment",
      t,
      "No reviewer is reported for actionable work. This report may not expose the current assignment.",
      "Check the actual assignment in Accela; assign or correct the source report as appropriate."
    );
  var def = REVIEW_TRACKS[t.track] || {},
    key = collapse(t.status);
  if (
    !key ||
    (!Object.prototype.hasOwnProperty.call(STATUS_TO_CATEGORY, key) &&
      !Object.prototype.hasOwnProperty.call(def.statusCategories || {}, key))
  )
    add(
      "status",
      t,
      key ? 'Status is not recognized by the dashboard: "' + t.status + '".' : "Task status is not reported.",
      "Verify the workflow status in Accela; ask the report/dashboard maintainer to review the mapping if needed."
    );
  dates(t);
}

// A Site Plan task whose IsActive / IsComplete flag is missing or not Y/N:
// active work and completion cannot be confirmed from the report.
function checkMissingFlags(t, add){
  if (!t.activityKnown)
    add(
      "flags",
      t,
      "Task activity flag is missing or invalid; active work cannot be confirmed.",
      "Verify IsActive in the report and current task in Accela."
    );
  if (!t.completionKnown)
    add(
      "flags",
      t,
      "Task completion flag is missing or invalid; completion cannot be confirmed.",
      "Verify IsComplete in the report. LM readiness requires explicit completion for every reported child."
    );
}

// What a Site Plan status text means under CONFIG.LAND_USE: the first matching
// STATUS_RULES entry, else a known in-progress wording ("needs"), else null.
function landUseStatusMeaning(status){
  var rules = CONFIG.LAND_USE.STATUS_RULES || [];
  var rule = rules.filter(function(r){
    return r.match.test(status);
  })[0];
  var known = CONFIG.LAND_USE.KNOWN_WORK_STATUSES.indexOf(status) >= 0;
  return { rule: rule || null, meaning: rule || (known ? { cat: "needs" } : null), known: !!rule || known };
}

// One Site Plan task. Completed or inactive tasks are not current workload,
// but explicit status/flag disagreements and unknown LM-child completion
// still matter, because readiness depends on them.
function checkLandUseTask(t, p, lm, add, dates){
  var status = collapse(t.status);
  if (STATUS_INACTIVE[status] || landUseTrafficStep(t)) return;
  var m = landUseStatusMeaning(status);
  var child = !!lm.parentId && collapse(t.parent) === collapse(CONFIG.LAND_USE.AGENCY_PARENT_TASK);
  if (t.completionKnown && m.meaning && !!t.complete !== (m.meaning.cat === "done"))
    add(
      "flags",
      t,
      'Reported status "' +
        t.status +
        '" and completion flag ' +
        (t.complete ? "Y" : "N") +
        " suggest different stages. An approved-looking task can legitimately await advancement.",
      "Verify the task completion flag and current workflow before advancing; do not infer completion from the status text."
    );
  // Only unfinished tasks that are (or may be) active - or LM children, whose
  // completion decides readiness - are inspected further.
  var unfinished = !t.completionKnown || !t.complete;
  if (!unfinished || !(!t.activityKnown || t.active || child)) return;
  checkMissingFlags(t, add);
  if (t.activityKnown && !t.active) return; // readiness evidence, not workload
  var cat = landUseCategory(t, p);
  if (landUseTaskOpen(t) && stageOwner(cat[0], cat[1], "lu") === "ours" && !t.reviewer && !approvalAssignee(t.status, t.reviewer, t.actionBy))
    add(
      "assignment",
      t,
      "No assigned staff member is reported for an active, unfinished task. A previous actor is not a current assignee.",
      "Verify AssignedTo in Accela and arrange assignment or correct the report."
    );
  if (!status || !m.known)
    add(
      "status",
      t,
      status
        ? 'Status is not recognized by the Site Plan mapping: "' + t.status + '".'
        : "Task status is not reported.",
      "Verify the workflow status and review the provisional Site Plan status rules with the maintainer."
    );
  dates(t);
}

// The Data checks queue, filtered by check type and search, paged.
function renderWorkQuality(groups, search){
  var type = WORK.qualityType || "all",
    records = groups.map(function(g){
      return { g: g, issues: workQualityIssues(g.p) };
    });
  // The total before filtering is shown beside the filtered count, so a
  // narrow filter is never mistaken for "the data is clean".
  var all = records.reduce(function(n, r){
    return n + r.issues.length;
  }, 0);
  // Filter by check type and search, then drop records left with no issue.
  records = records
    .map(function(r){
      return {
        g: r.g,
        issues: r.issues.filter(function(i){
          return (
            (type === "all" || i.kind === type) &&
            (!search ||
              collapse([r.g.p.record_id, r.g.p.address, i.label, i.reviewer, i.detail].join(" ")).indexOf(
                search
              ) >= 0)
          );
        })
      };
    })
    .filter(function(r){
      return r.issues.length;
    });
  var count = records.reduce(function(n, r){
    return n + r.issues.length;
  }, 0);
  return (
    "<p>All reported staff and review types, independent of your selected name. These checks identify gaps to verify, not confirmed workflow errors. " +
    count +
    " checks across " +
    records.length +
    " records shown (" +
    all +
    " checks before filters). Sign/Zoning tasks are counted once.</p>" +
    workQualityFilters(type) +
    records
      .slice(0, WORK.page * CONFIG.WORK.PAGE_SIZE)
      .map(function(r){
        return (
          '<article class="work-record" data-work-record="' +
          esc(r.g.p.record_id) +
          '"><div class="work-record-head"><h3>' +
          permitNumberHtml(r.g.p.record_id, r.g.p) +
          " " +
          esc((r.g.p.address || "").toUpperCase()) +
          '</h3><button type="button" data-work-act="details" aria-label="Full Details for ' + esc(r.g.p.record_id) + '">Full Details</button></div><ul>' +
          r.issues
            .map(function(i){
              var meta = (STATE.reports || {})[i.source];
              return (
                "<li><strong>" +
                esc(WORK_QUALITY_TYPES[i.kind]) +
                ": " +
                esc(i.label) +
                "</strong><p>" +
                esc(i.detail) +
                "</p><p>Staff / reported reviewer: " +
                esc(i.reviewer) +
                ". Source: " +
                esc(REPORT_SOURCES[i.source].label) +
                " — " +
                esc(FRESHNESS[freshnessState(meta, new Date())].word) +
                ".</p><p>" +
                esc(i.action) +
                "</p></li>"
              );
            })
            .join("") +
          "</ul></article>"
        );
      })
      .join("") +
    (records.length > WORK.page * CONFIG.WORK.PAGE_SIZE
      ? '<button type="button" data-work-act="more">Show More Records</button>'
      : "") +
    (!records.length
      ? workEmptyHtml("No matching checks in the loaded reports. Missing or unavailable reports cannot be evaluated.")
      : "")
  );
}
// The check-type <select>.
function workQualityFilters(selected){
  return (
    '<label>Check Type <select id="workQualityType">' +
    Object.keys(WORK_QUALITY_TYPES)
      .map(function(key){
        return (
          '<option value="' +
          key +
          '"' +
          (key === selected ? " selected" : "") +
          ">" +
          esc(WORK_QUALITY_TYPES[key]) +
          "</option>"
        );
      })
      .join("") +
    "</select></label>"
  );
}
