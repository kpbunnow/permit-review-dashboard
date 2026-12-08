// ============================================================================
// HISTORY — review durations from Accela's workflow history (5.75; roadmap D1)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "history" (report_scripts.HISTORY_SQL): every
// status ever set on a Plan Review or Zoning Review task of a Building or
// Zoning permit that had one of those statuses in the last 180 days, one row
// per status, in order (Seq) within each task instance (ProcessId + StepId).
// It is read only when the Metrics panel opens: it is history, not the work
// list, so nobody waits for it at start-up.
//
// The definitions (proposed December 2026, a trial until staff confirm them;
// the panel prints them so nobody has to guess what a number means):
//   Decision: a status change to Approved, Approved with Conditions,
//     Additional Info Required or Denied (CONFIG.HISTORY.DECISIONS). The same
//     status set again straight after itself is a re-save, not a new decision.
//   Time to first decision: business days from the task's first status
//     (normally Assigned for Review) to its first decision. A task whose very
//     first status is a decision has no measurable start and is left out.
//   Resubmission cycle: an Additional Info Required followed by the next new
//     submission (CONFIG.HISTORY.RESUBMISSIONS).
//   Applicant waiting time: business days from that Additional Info Required
//     to the resubmission. One still waiting is counted as open, never as a
//     duration.
//   Re-review time: business days from a resubmission to the next decision.
//   Reopened: a task that had a status other than a decision after it was
//     Approved or Denied.
//   Reviewer attribution: the person who made each decision (ActionBy), not
//     whoever holds the task today.
//   Window: an interval or decision counts when it ENDED in the last
//     WINDOW_DAYS days; an interval may have started earlier.
// Business days use daysBetween (20-helpers.js), so city holidays are
// skipped exactly as the ages on the list skip them.

var HISTORY = {rows: null, at: null, fetchedAt: null, loading: null, error: null, track: null};

function parseHistoryXml(text, sourceLabel){
  var where = sourceLabel || "The review history";
  try {
    var doc = readXmlDocument(text, where);
    var root = doc.documentElement;
    if (!root || root.localName !== "Report" ||
        (root.namespaceURI !== CONFIG.HISTORY.NAMESPACE && root.getAttribute("Name") !== CONFIG.HISTORY.NAMESPACE)) {
      throw new Error(where + " is not the dashboard's review history.");
    }
    var details = doc.getElementsByTagNameNS(CONFIG.HISTORY.NAMESPACE, "Details");
    var rows = [];
    for (var i = 0; i < details.length; i++) {
      var row = {}, attrs = details[i].attributes;
      for (var a = 0; a < attrs.length; a++) row[attrs[a].name] = attrs[a].value;
      if (!row.RecordID || !row.Task || !row.Status) {
        throw new Error(where + " has an unexpected layout: a row has no RecordID, Task or Status.");
      }
      rows.push(row);
    }
    return rows;
  } catch (err) { err.stage = "parse"; throw err; }
}

// Which fixed review track a history task belongs to (CONFIG.TASKS.TRACK_TASKS),
// or "" for any other task.
function historyTrackFor(taskName){
  var key = taskNameKey(taskName);
  var tracks = ["plan", "zon"];
  for (var i = 0; i < tracks.length; i++) {
    var names = (CONFIG.TASKS.TRACK_TASKS[tracks[i]] || []).map(taskNameKey);
    if (names.indexOf(key) >= 0) return tracks[i];
  }
  return "";
}

function historyStatusKind(status){
  var s = clean(status).toLowerCase().replace(/\s+/g, " ");
  var decision = CONFIG.HISTORY.DECISIONS[s];
  if (decision) return decision;
  if (CONFIG.HISTORY.RESUBMISSIONS.indexOf(s) >= 0) return "resubmit";
  return "other";
}

// The task instances of one track: {key, record, events[]}, events in order.
function historyInstances(rows, track){
  var byKey = new Map();
  (rows || []).forEach(function(r){
    if (historyTrackFor(r.Task) !== track) return;
    var date = parseDate(r.StatusDate);
    if (!date) return;
    var key = clean(r.RecordID) + "|" + clean(r.ProcessId) + "|" + clean(r.StepId);
    if (!byKey.has(key)) byKey.set(key, {key: key, record: clean(r.RecordID), events: []});
    byKey.get(key).events.push({status: clean(r.Status), norm: clean(r.Status).toLowerCase().replace(/\s+/g, " "),
      kind: historyStatusKind(r.Status), date: date, by: clean(r.ActionBy), seq: parseInt(r.Seq, 10) || 0});
  });
  var out = [];
  byKey.forEach(function(inst){
    inst.events.sort(function(a, b){ return a.seq - b.seq || a.date - b.date; });
    out.push(inst);
  });
  return out;
}

function historyMedian(values){
  if (!values.length) return null;
  var v = values.slice().sort(function(a, b){ return a - b; });
  var mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

function historyWindowStart(today){
  var d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  d.setDate(d.getDate() - CONFIG.HISTORY.WINDOW_DAYS);
  return d;
}

// Everything the panel shows, from the history rows, for one track, as of
// `today`. Pure: reads only its arguments and CONFIG.
function historyMetrics(rows, track, today){
  var start = historyWindowStart(today);
  var end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  var m = {track: track, windowStart: start, windowEnd: end, instances: 0,
    decisions: 0, approve: 0, info: 0, deny: 0,
    firstDecision: [], firstExcluded: 0, firstOpen: 0,
    waits: [], waitsOpen: 0, cycles: 0, reReview: [], reReviewOpen: 0,
    reopened: 0, byPerson: {}};
  var inWindow = function(d){ return d >= start; };
  historyInstances(rows, track).forEach(function(inst){
    var ev = inst.events, touched = false;
    var firstSeen = false, infoAt = null, resubAt = null, finalSeen = false, reopenedHere = false;
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      var isDecision = e.kind !== "resubmit" && e.kind !== "other" &&
        (i === 0 || ev[i - 1].norm !== e.norm);
      if (isDecision) {
        if (!firstSeen) {
          firstSeen = true;
          if (i === 0) { if (inWindow(e.date)) m.firstExcluded++; }
          else if (inWindow(e.date)) m.firstDecision.push(daysBetween(ev[0].date, e.date));
        }
        if (resubAt) {
          if (inWindow(e.date)) m.reReview.push(daysBetween(resubAt, e.date));
          resubAt = null;
        }
        if (e.kind === "info" && !infoAt) infoAt = e.date;
        if (inWindow(e.date)) {
          touched = true;
          m.decisions++; m[e.kind]++;
          var who = e.by || "Not recorded";
          if (!m.byPerson[who]) m.byPerson[who] = {decisions: 0, approve: 0, info: 0, deny: 0};
          m.byPerson[who].decisions++; m.byPerson[who][e.kind]++;
        }
        finalSeen = e.kind === "approve" || e.kind === "deny";
      } else if (e.kind !== "info" && e.kind !== "approve" && e.kind !== "deny") {
        if (finalSeen && !reopenedHere) {
          reopenedHere = true;
          if (inWindow(e.date)) { m.reopened++; touched = true; }
        }
        finalSeen = false;
        if (e.kind === "resubmit" && infoAt) {
          if (inWindow(e.date)) { m.waits.push(daysBetween(infoAt, e.date)); m.cycles++; touched = true; }
          infoAt = null;
          resubAt = e.date;
        }
      }
    }
    // Still open today: counted however long ago it started, since it is
    // still running inside the window.
    if (!firstSeen) { m.firstOpen++; touched = true; }
    if (infoAt) { m.waitsOpen++; touched = true; }
    if (resubAt) { m.reReviewOpen++; touched = true; }
    if (touched) m.instances++;
  });
  m.medianFirst = historyMedian(m.firstDecision);
  m.medianWait = historyMedian(m.waits);
  m.medianReReview = historyMedian(m.reReview);
  return m;
}

function historyDays(v){
  if (v === null) return "&ndash;";
  return (Math.round(v * 10) / 10) + (v === 1 ? " day" : " days");
}

// The history section's HTML. Pure.
function historyHtml(m){
  // The Accela task name ("Plan Review"), which is exactly what is measured.
  var taskName = (CONFIG.TASKS.TRACK_TASKS[m.track] || [])[0] || "Review";
  var tile = function(value, label, note){
    return '<div class="m-tile m-muted"><span class="m-n">' + value + '</span>' +
      '<span class="m-l">' + esc(label) + '</span>' +
      (note ? '<span class="m-note">' + esc(note) + '</span>' : '') + '</div>';
  };
  var bits = [];
  bits.push('<p class="m-sub">' + esc(taskName) + ' tasks, ' +
    esc(fmtDate(m.windowStart)) + ' to ' + esc(fmtDate(m.windowEnd)) +
    ' (business days). Trial definitions: confirm with your supervisor before relying on them.</p>');
  if (!m.instances) {
    bits.push('<p class="m-empty">No ' + esc(taskName) + ' history in this period.</p>');
    return bits.join("");
  }
  bits.push('<div class="m-tiles">' +
    tile(historyDays(m.medianFirst), "median to first decision",
      m.firstDecision.length + " measured" + (m.firstOpen ? ", " + m.firstOpen + " not decided yet" : "") +
      (m.firstExcluded ? ", " + m.firstExcluded + " left out (no start)" : "")) +
    tile(historyDays(m.medianWait), "median applicant wait",
      m.waits.length + " measured" + (m.waitsOpen ? ", " + m.waitsOpen + " still waiting" : "")) +
    tile(historyDays(m.medianReReview), "median re-review",
      m.reReview.length + " measured" + (m.reReviewOpen ? ", " + m.reReviewOpen + " in re-review" : "")) +
    tile(String(m.cycles), "resubmission cycles", "") +
    tile(String(m.reopened), "reopened after decision", "") +
  '</div>');
  var people = Object.keys(m.byPerson).sort(function(a, b){
    return m.byPerson[b].decisions - m.byPerson[a].decisions || a.localeCompare(b);
  });
  if (people.length) {
    bits.push('<table class="m-table"><thead><tr><th>Decided by</th><th class="m-num">Decisions</th>' +
      '<th class="m-num">Approved</th><th class="m-num">Info required</th><th class="m-num">Denied</th>' +
      '</tr></thead><tbody>');
    people.forEach(function(name){
      var d = m.byPerson[name];
      bits.push('<tr><td>' + esc(name) + '</td><td class="m-num">' + d.decisions + '</td>' +
        '<td class="m-num">' + d.approve + '</td><td class="m-num">' + d.info + '</td>' +
        '<td class="m-num">' + d.deny + '</td></tr>');
    });
    bits.push('</tbody></table>');
  }
  bits.push('<details class="m-defs"><summary>How these are counted</summary><ul>' +
    '<li><b>Decision</b>: a status change to Approved, Approved with Conditions, Additional Info Required or Denied. The same status saved twice in a row counts once.</li>' +
    '<li><b>Time to first decision</b>: from the task&rsquo;s first status to its first decision. A task whose first status is already a decision is left out.</li>' +
    '<li><b>Resubmission cycle</b>: an Additional Info Required followed by the next new submission.</li>' +
    '<li><b>Applicant wait</b>: from Additional Info Required to that resubmission. Permits still waiting are counted separately, not as a duration.</li>' +
    '<li><b>Re-review</b>: from a resubmission to the next decision.</li>' +
    '<li><b>Reopened</b>: any other status after Approved or Denied.</li>' +
    '<li><b>Decided by</b>: the person who made each decision, not whoever holds the task today.</li>' +
    '<li>Something is counted when it ended in this period, even if it started earlier.</li>' +
    '</ul></details>');
  return bits.join("");
}

function historyStatusLine(){
  if (HISTORY.loading) return "Loading review history…";
  if (!HISTORY.rows) return "";
  var at = HISTORY.fetchedAt || HISTORY.at;
  var hh = String(at.getHours()).padStart(2, "0"), mi = String(at.getMinutes()).padStart(2, "0");
  return "Updated " + fmtDate(at) + " " + hh + ":" + mi + " · live data";
}

function renderHistory(){
  var box = document.getElementById("mHistory");
  if (!box) return;
  var track = HISTORY.track;
  var head = '<h3 class="m-h">Review history</h3>';
  if (track !== "plan" && track !== "zon") {
    box.innerHTML = head + '<p class="m-empty">Review history covers Building Code and Zoning reviews only.</p>';
    return;
  }
  var status = '<p class="m-sub m-hist-status">' + esc(historyStatusLine()) + '</p>';
  if (HISTORY.error && !HISTORY.rows) {
    box.innerHTML = head + '<p class="m-empty m-hist-error">Review history could not be loaded: ' +
      esc(HISTORY.error.message.split("\n")[0]) + ' ' +
      '<button type="button" class="m-jump" id="historyRetry">Try again</button></p>';
    document.getElementById("historyRetry").addEventListener("click", function(){
      HISTORY.error = null; historyEnsure(HISTORY.track);
    });
    return;
  }
  if (!HISTORY.rows) { box.innerHTML = head + status; return; }
  box.innerHTML = head + status + historyHtml(historyMetrics(HISTORY.rows, track, STATE.today || new Date()));
}

// Called whenever the Metrics panel draws: fetches the history once, then
// reuses it for CONFIG.HISTORY.CACHE_MINUTES.
function historyEnsure(track){
  HISTORY.track = track;
  var fresh = HISTORY.rows && HISTORY.at &&
    (Date.now() - HISTORY.at.getTime()) < CONFIG.HISTORY.CACHE_MINUTES * 60000;
  if (fresh || HISTORY.loading || (track !== "plan" && track !== "zon") || HISTORY.error) {
    renderHistory();
    return;
  }
  HISTORY.loading = fetchReportText({url: CONFIG.HISTORY_PROXY_URL, label: "The review history",
      timeoutMs: CONFIG.HISTORY_REPORT_TIMEOUT_MS})
    .then(function(got){
      HISTORY.rows = parseHistoryXml(got.text);
      HISTORY.at = new Date();
      HISTORY.fetchedAt = got.fetchedAt;
      HISTORY.error = null;
    }, function(err){ HISTORY.error = err; })
    .then(function(){ HISTORY.loading = null; renderHistory(); });
  renderHistory();
}
