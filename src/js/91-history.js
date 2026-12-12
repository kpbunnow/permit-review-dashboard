// ============================================================================
// HISTORY — review durations from Accela's workflow history (5.75; roadmap D1)
// ============================================================================
//
// serve_dashboard.DATABASE_VIEWS "history" (report_scripts.HISTORY_SQL): every
// status ever set on a Plan Review or Zoning Review task instance of a Building
// or Zoning permit that had a status in the last 180 days, one row
// per status, in order (Seq) within each task instance (ProcessId + StepId).
// It is read only when the Metrics panel opens: it is history, not the work
// list, so nobody waits for it at start-up. Since 5.87 (roadmap F7) the query
// has hard bounds (CONFIG.HISTORY.MAX_TASKS / MAX_STATUSES) and marks the rows
// when one is reached; historyScope says what the rows cover.
//
// The definitions (proposed December 2026, accepted in staff testing in 5.94;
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
//   Reopened: a task that had any different status (including another
//     decision) after it was Approved or Denied.
//   Terminal statuses (Withdrawn, Void, ...; 5.76) close whatever was open
//     without inventing an end date; see historyMetrics.
//   Reviewer attribution: the person who made each decision (ActionBy), not
//     whoever holds the task today.
//   Window: an interval or decision counts when it ENDED in the last
//     WINDOW_DAYS days; an interval may have started earlier.
// Business days use daysBetween (20-helpers.js), so city holidays are
// skipped exactly as the ages on the list skip them.

// The review tracks whose history is loaded (the task names in
// CONFIG.TASKS.TRACK_TASKS); any other view says history does not cover it.
var HISTORY_TRACKS = ["plan", "zon"];
var HISTORY = {rows: null, at: null, fetchedAt: null, triedAt: null, loading: null, error: null, track: null};

function parseHistoryXml(text, sourceLabel){
  var rows = parseSourceRows(text, sourceLabel || "The review history", {
    namespace: CONFIG.HISTORY.NAMESPACE, what: "review history", maxRows: CONFIG.HISTORY.MAX_ROWS,
    check: function(row){
      Object.keys(row).forEach(function(k){
        if (row[k].length > CONFIG.HISTORY.MAX_VALUE_CHARS) throw reportLimitError();
      });
      return !row.RecordID || !row.Task || !row.Status ? "a row has no RecordID, Task or Status." : "";
    }
  });
  delete rows.via;           // the history answer's source is in its headers
  return rows;
}

// Which fixed review track a history task belongs to (CONFIG.TASKS.TRACK_TASKS),
// or "" for any other task.
function historyTrackFor(taskName){
  var key = taskNameKey(taskName);
  for (var i = 0; i < HISTORY_TRACKS.length; i++) {
    var names = (CONFIG.TASKS.TRACK_TASKS[HISTORY_TRACKS[i]] || []).map(taskNameKey);
    if (names.indexOf(key) >= 0) return HISTORY_TRACKS[i];
  }
  return "";
}

function historyStatusKind(status){
  var s = clean(status).toLowerCase().replace(/\s+/g, " ");
  var decision = CONFIG.HISTORY.DECISIONS[s];
  if (decision) return decision;
  if (CONFIG.HISTORY.RESUBMISSIONS.indexOf(s) >= 0) return "resubmit";
  if (CONFIG.HISTORY.TERMINAL.indexOf(s) >= 0) return "terminal";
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
    inst.events.sort(function(a, b){
      return a.seq - b.seq || a.date - b.date || (a.norm < b.norm ? -1 : a.norm > b.norm ? 1 : 0);
    });
    out.push(inst);
  });
  return out;
}

// What the payload covers (5.87, roadmap F7). The query keeps at most
// CONFIG.HISTORY.MAX_TASKS task instances, the most recently active first,
// and at most MAX_STATUSES statuses of each (the earliest); it marks every
// row Bounded="Y" when instances were left out and an over-long instance's
// rows Truncated="Y". Pure.
//   truncated: keys of instances whose later statuses are missing. Their
//     state today is unknown, so the figures leave them out and count them.
//   bounded: older instances were left out. Every instance whose latest
//     status is AFTER the oldest kept instance's latest status was kept (the
//     cut is by latest status), so everything that happened from the day
//     after that date on is complete: completeFrom. Statuses on that day
//     itself may belong to instances that were cut.
// A truncated instance's real latest status is not in the rows, so it does
// not set completeFrom (it was kept, so its real latest is no older).
function historyScope(rows, today){
  var scope = {bounded: false, truncated: new Set(), completeFrom: null};
  var latest = new Map(), future = false;
  (rows || []).forEach(function(r){
    var key = clean(r.RecordID) + "|" + clean(r.ProcessId) + "|" + clean(r.StepId);
    if (r.Bounded === "Y") scope.bounded = true;
    if (r.Truncated === "Y") scope.truncated.add(key);
    var d = parseDate(r.StatusDate);
    if (today && d && d > today) future = true;
    if (d && (!latest.has(key) || d > latest.get(key))) latest.set(key, d);
  });
  if (scope.bounded) {
    var oldest = null;
    latest.forEach(function(d, key){
      if (scope.truncated.has(key)) return;
      if (!oldest || d < oldest) oldest = d;
    });
    if (oldest && !future) {
      scope.completeFrom = new Date(oldest.getFullYear(), oldest.getMonth(), oldest.getDate() + 1);
    }
  }
  return scope;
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
//
// Each task instance is walked as a small state machine (5.76, roadmap R6).
// Open intervals are closed by later evidence, never left "still waiting":
//   - an applicant wait (Additional Info Required) ends at a resubmission
//     (measured); a decision or terminal status with no resubmission between
//     closes it as NOT measurable: no resubmission date is invented;
//   - a re-review (from a resubmission) ends at the next decision (measured);
//     a terminal status closes it unmeasured;
//   - a task that reaches a terminal status (Withdrawn, Void, ...;
//     CONFIG.HISTORY.TERMINAL) before any decision ended without one; it is
//     not "not decided yet";
//   - after Approved or Denied, the next DIFFERENT status, decision or not,
//     reopens the task (the printed definition; an Approved followed by
//     Additional Info Required is a reopening).
// Events dated after `today` are ignored and counted (future-dated data is an
// error in the source, not work). An interval or decision counts when it
// ended inside [windowStart, today].
function historyMetrics(rows, track, today){
  var start = historyWindowStart(today);
  var end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // A bounded payload (F7) is complete only from scope.completeFrom: the
  // period narrows to that, and says so, rather than under-count silently.
  var scope = historyScope(rows, end);
  var scopeUnavailable = scope.bounded && (!scope.completeFrom || scope.completeFrom > end);
  var narrowed = false;
  if (!scopeUnavailable && scope.completeFrom && scope.completeFrom > start) { start = scope.completeFrom; narrowed = true; }
  var m = {track: track, windowStart: start, windowEnd: end, instances: 0,
    bounded: scope.bounded, narrowed: narrowed, truncated: 0, scopeUnavailable: scopeUnavailable,
    decisions: 0, approve: 0, info: 0, deny: 0,
    firstDecision: [], firstExcluded: 0, firstOpen: 0, endedUndecided: 0,
    waits: [], waitsOpen: 0, waitsUnmeasured: 0, cycles: 0,
    reReview: [], reReviewOpen: 0, reReviewUnmeasured: 0,
    reopened: 0, futureIgnored: 0, byPerson: {}};
  var inWindow = function(d){ return d >= start && d <= end; };
  historyInstances(rows, track).forEach(function(inst){
    if (scope.truncated.has(inst.key)) { m.truncated++; return; }
    var ev = inst.events.filter(function(e){
      if (e.date > end) { m.futureIgnored++; return false; }
      return true;
    });
    if (!ev.length || scopeUnavailable) return;
    historyCountInstance(m, ev, inWindow, narrowed);
  });
  m.medianFirst = historyMedian(m.firstDecision);
  m.medianWait = historyMedian(m.waits);
  m.medianReReview = historyMedian(m.reReview);
  return m;
}

// One task instance's events (in order, none after today) added to the
// metrics m. st follows the instance: has a first decision been seen, did it
// end, is an information request (infoAt) or a re-review (resubAt) open, and
// was it reopened after a final decision.
function historyCountInstance(m, ev, inWindow, narrowed){
  var st = {touched: false, firstSeen: false, ended: false, infoAt: null, resubAt: null,
    finalNorm: null, reopenedHere: false};
  st.touch = function(d){ if (inWindow(d)) st.touched = true; };
  for (var i = 0; i < ev.length; i++) {
    var e = ev[i], prev = i ? ev[i - 1] : null;
    if (prev && prev.norm === e.norm) continue;         // a re-save changes nothing
    if (st.finalNorm !== null && !st.reopenedHere) {
      st.reopenedHere = true;
      if (inWindow(e.date)) m.reopened++;
      st.touch(e.date);
    }
    st.finalNorm = null;
    if (e.kind === "approve" || e.kind === "deny" || e.kind === "info") historyDecision(m, st, ev, i, inWindow);
    else if (e.kind === "resubmit") historyResubmission(m, st, e, inWindow);
    else if (e.kind === "terminal") historyEnd(m, st, e, inWindow);
    else st.ended = false;
  }
  // Still open today: counted however long ago it started, since it is
  // still running at the end of the window.
  // A narrowed answer cannot count older open work that may also exist
  // among omitted instances. Match the period promised by the notice.
  var openInScope = !narrowed || ev.some(function(e){ return inWindow(e.date); });
  if (openInScope && !st.firstSeen && !st.ended) { m.firstOpen++; st.touched = true; }
  if (openInScope && st.infoAt) { m.waitsOpen++; st.touched = true; }
  if (openInScope && st.resubAt) { m.reReviewOpen++; st.touched = true; }
  if (st.touched) m.instances++;
}

// A decision (approve, deny or information request): ev[i].
function historyDecision(m, st, ev, i, inWindow){
  var e = ev[i], counted = inWindow(e.date);
  if (!st.firstSeen && !st.ended) {
    if (i === 0) { if (counted) m.firstExcluded++; }
    else if (counted) m.firstDecision.push(daysBetween(ev[0].date, e.date));
  }
  st.firstSeen = true; st.ended = false;
  if (st.resubAt) {
    if (counted) m.reReview.push(daysBetween(st.resubAt, e.date));
    st.resubAt = null;
  }
  if (st.infoAt && e.kind !== "info") {
    if (counted) m.waitsUnmeasured++;
    st.infoAt = null;
  }
  if (e.kind === "info" && !st.infoAt) st.infoAt = e.date;
  if (counted) {
    m.decisions++; m[e.kind]++;
    var who = staffName(e.by) || "Not recorded";   // one name per person (6.34)
    if (!m.byPerson[who]) m.byPerson[who] = {decisions: 0, approve: 0, info: 0, deny: 0};
    m.byPerson[who].decisions++; m.byPerson[who][e.kind]++;
  }
  st.touch(e.date);
  if (e.kind !== "info") st.finalNorm = e.norm;
}

// A resubmission: ends an open information request (its wait is measured)
// and starts a re-review.
function historyResubmission(m, st, e, inWindow){
  if (st.infoAt) {
    if (inWindow(e.date)) { m.waits.push(daysBetween(st.infoAt, e.date)); m.cycles++; }
    st.touch(e.date);
    st.infoAt = null;
  }
  // A reported resubmission starts re-review even without a prior
  // info request, including work reactivated after withdrawal.
  st.ended = false;
  st.resubAt = e.date;
  st.touch(e.date);
}

// A terminal status (withdrawn, void ...): whatever was open is unmeasured.
function historyEnd(m, st, e, inWindow){
  var counted = inWindow(e.date);
  if (!st.firstSeen && !st.ended && counted) m.endedUndecided++;
  if (st.infoAt && counted) m.waitsUnmeasured++;
  if (st.resubAt && counted) m.reReviewUnmeasured++;
  st.infoAt = null; st.resubAt = null; st.ended = true;
  st.touch(e.date);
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
    ' (business days). Definitions agreed in staff testing (December 2026); see How these are counted.</p>');
  // Roadmap F7 (5.87): a bounded payload is never shown as the full period.
  if (m.bounded) {
    bits.push('<p class="m-sub m-hist-bound">More review history exists than the dashboard loads at once (' +
      CONFIG.HISTORY.MAX_TASKS + ' tasks, the most recently active). ' +
      (m.scopeUnavailable ? "A complete period cannot be established from this limited answer." : m.narrowed
        ? 'The figures start on ' + esc(fmtDate(m.windowStart)) + ', the earliest day loaded completely; tasks still open are counted only if they had a status since then.'
        : 'The figures cover the whole period.') + '</p>');
  }
  if (m.truncated) {
    bits.push('<p class="m-sub m-hist-bound">' + m.truncated + (m.truncated === 1 ? ' task has' : ' tasks have') +
      ' more than ' + CONFIG.HISTORY.MAX_STATUSES + ' statuses and ' + (m.truncated === 1 ? 'is' : 'are') +
      ' left out of these figures; check ' + (m.truncated === 1 ? 'it' : 'them') + ' in Accela.</p>');
  }
  if (m.scopeUnavailable) {
    bits.push('<p class="m-empty">No complete review-history period is available from this limited answer. Check Accela or ask the maintainer to review the history load limit.</p>');
    return bits.join("");
  }
  if (!m.instances) {
    bits.push('<p class="m-empty">No ' + esc(taskName) + ' history in this period.</p>');
    return bits.join("");
  }
  bits.push('<div class="m-tiles">' +
    tile(historyDays(m.medianFirst), "median to first decision",
      m.firstDecision.length + " measured" + (m.firstOpen ? ", " + m.firstOpen + " not decided yet" : "") +
      (m.firstExcluded ? ", " + m.firstExcluded + " left out (no start)" : "") +
      (m.endedUndecided ? ", " + m.endedUndecided + " ended without a decision" : "")) +
    tile(historyDays(m.medianWait), "median applicant wait",
      m.waits.length + " measured" + (m.waitsOpen ? ", " + m.waitsOpen + " still waiting" : "") +
      (m.waitsUnmeasured ? ", " + m.waitsUnmeasured + " closed without a resubmission" : "")) +
    tile(historyDays(m.medianReReview), "median re-review",
      m.reReview.length + " measured" + (m.reReviewOpen ? ", " + m.reReviewOpen + " in re-review" : "") +
      (m.reReviewUnmeasured ? ", " + m.reReviewUnmeasured + " ended without a decision" : "")) +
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
    '<li><b>Applicant wait</b>: from Additional Info Required to that resubmission. Permits still waiting are counted separately, not as a duration. A wait closed by a decision or a withdrawal with no resubmission recorded is counted as closed, never given a made-up end date.</li>' +
    '<li><b>Re-review</b>: from a resubmission to the next decision. Withdrawn or voided first is counted separately.</li>' +
    '<li><b>Reopened</b>: any different status, including another decision, after Approved or Denied.</li>' +
    '<li>A task withdrawn or voided before any decision ended without one; it is not counted as waiting.</li>' +
    '<li><b>Decided by</b>: the person who made each decision, not whoever holds the task today.</li>' +
    '<li>Something is counted when it ended in this period, even if it started earlier. Statuses dated after today are ignored' +
      (m.futureIgnored ? ' (' + m.futureIgnored + ' here; check them in Accela)' : '') + '.</li>' +
    '</ul></details>');
  return bits.join("");
}

function historyStatusLine(){
  if (HISTORY.loading) return "Loading review history\u2026";
  if (!HISTORY.rows) return "";
  var at = HISTORY.fetchedAt || HISTORY.at;
  var hh = String(at.getHours()).padStart(2, "0"), mi = String(at.getMinutes()).padStart(2, "0");
  return "Updated " + fmtDate(at) + " " + hh + ":" + mi + " \u00b7 live data";
}

function historyErrorText(){
  return esc(clean(HISTORY.error.message).split("\n")[0]);
}

function renderHistory(){
  var box = document.getElementById("mHistory");
  if (!box) return;
  var track = HISTORY.track;
  var head = '<h3 class="m-h">Review history</h3>';
  if (HISTORY_TRACKS.indexOf(track) < 0) {
    box.innerHTML = head + '<p class="m-empty">Review history covers Building Code and Zoning reviews only.</p>';
    return;
  }
  var retry = '<button type="button" class="m-jump" id="historyRetry">Try again</button>';
  // A small Refresh beside the time: history is fetched on demand, so the
  // person reading it decides when an older copy is not good enough.
  var status = '<p class="m-sub m-hist-status">' + esc(historyStatusLine()) +
    (HISTORY.rows && !HISTORY.loading && !HISTORY.error
      ? ' <button type="button" class="m-jump" id="historyRefresh">Refresh</button>' : '') + '</p>';
  var html;
  if (HISTORY.error && !HISTORY.rows) {
    html = head + '<p class="m-empty m-hist-error">Review history could not be loaded: ' +
      historyErrorText() + ' ' + (HISTORY.loading ? '' : retry) + '</p>';
  } else if (!HISTORY.rows) {
    html = head + status;
  } else {
    // A failed refresh keeps the last good copy, but says so (roadmap R5):
    // old numbers are never shown as if they were the latest.
    var stale = HISTORY.error
      ? '<p class="m-sub m-hist-error">The latest refresh failed: ' + historyErrorText() +
        '. Showing the copy loaded earlier. ' + (HISTORY.loading ? '' : retry) + '</p>'
      : '';
    html = head + status + stale + historyHtml(historyMetrics(HISTORY.rows, track, STATE.today || new Date()));
  }
  box.innerHTML = html;
  ["historyRetry", "historyRefresh"].forEach(function(id){
    var btn = document.getElementById(id);
    if (btn) btn.addEventListener("click", function(){ historyEnsure(HISTORY.track, true); });
  });
}

// Called whenever the Metrics panel draws: fetches the history once, then
// reuses it for CONFIG.HISTORY.CACHE_MINUTES. After a failure it waits as
// long again before trying by itself; "Try again" (force) retries at once.
// Every outcome, including a response that is not the history (a parse
// error), clears `loading`, so one bad answer can never wedge the panel.
function historyEnsure(track, force){
  HISTORY.track = track;
  var ttl = CONFIG.HISTORY.CACHE_MINUTES * 60000;
  var recent = function(at){ return !!at && (Date.now() - at.getTime()) < ttl; };
  var need = force || (!HISTORY.error ? !recent(HISTORY.at) : !recent(HISTORY.triedAt));
  if (!need || HISTORY.loading || HISTORY_TRACKS.indexOf(track) < 0) {
    renderHistory();
    return;
  }
  HISTORY.triedAt = new Date();
  HISTORY.loading = fetchReportText({url: CONFIG.HISTORY_PROXY_URL, label: "The review history",
      timeoutMs: CONFIG.HISTORY_REPORT_TIMEOUT_MS, maxBytes: CONFIG.HISTORY.MAX_BYTES})
    .then(function(got){
      schemaProblem({label: "The review history", contract: {schema: CONFIG.HISTORY.SCHEMA}}, got.schema);
      var rows = parseHistoryXml(got.text);
      HISTORY.rows = rows;
      HISTORY.at = new Date();
      HISTORY.fetchedAt = got.fetchedAt;
      HISTORY.error = null;
    })
    .catch(function(err){ HISTORY.error = err; })
    .then(function(){ HISTORY.loading = null; renderHistory(); });
  renderHistory();
}
