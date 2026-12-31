// ============================================================================
// METRICS — what needs review, and who is carrying what
// ============================================================================
//
// Built around one distinction: WHO IS HOLDING THE BALL. Work the office
// owes the next move on ("ours") is actionable today; work waiting on an
// applicant, or already approved on this track, is expected to sit.
//
// Scope is the selected Review Type ONLY - the panel deliberately ignores
// the category chips, reviewer filters and search, so a supervisor who has
// filtered the list still sees the whole picture.
//
// Deliberately NOT shown: mean/median age of the current list. Durations
// come from the review history instead (91-history.js, roadmap D1), which
// loads only when this panel opens.

// Which bucket a category belongs to: "ours", "applicant", "pickup",
// "done", or "other".
function stageOwner(cat, sub, track){
  var map = (REVIEW_TRACKS[track] || {}).stageOwner || CONFIG.STAGE_OWNER || {};
  if (sub && map[cat + "|" + sub]) return map[cat + "|" + sub];
  if (map[cat]) return map[cat];
  return "other";
}

function stageLabel(cat, sub){
  return sub ? sub : (cat || "Unknown");
}

// The reviewer-table key for tasks nobody is assigned to. Empty, so it can
// never be a real reviewer's name.
var UNASSIGNED_KEY = "";
var UNASSIGNED_LABEL = "Unassigned / not reported";

function collectMetrics(activeTrack){
  var m = { wait: viewWait(reviewType(), STATE.reports), total: 0, ours: 0, applicant: 0, pickup: 0, done: 0, other: 0,
    unassigned: 0, oursRed: 0, oursYellow: 0, noLimits: ((REVIEW_TRACKS[activeTrack] || {}).ageDefault || {}).warn === null, doneBlockedBy: {}, byReviewer: {}, categories: {} };
  var rt = reviewType();
  STATE.permits.forEach(function(p){
    // The same membership test the list uses (15-review-types.js).
    if (!permitInReviewType(p, rt)) return;
    var tasks = viewTasks(reviewTypeDef(rt), p, tasksFor(p, activeTrack));
    var primary = primaryReviewTask(tasks, activeTrack);
    if (!primary) return;
    m.total++;
    m.categories[primary.cat] = (m.categories[primary.cat] || 0) + 1;
    var owner = stageOwner(primary.cat, primary.sub, activeTrack);
    m[owner === "other" ? "other" : owner]++;
    var ours = tasks.filter(function(t){ return stageOwner(t.cat, t.sub, activeTrack) === "ours"; });
    if (ours.some(function(t){ return taskOwner(t).state === "unassigned"; })) m.unassigned++;
    if (ours.some(function(t){ return taskColour(t) === "red"; })) m.oursRed++;
    else if (ours.some(function(t){ return taskColour(t) === "yellow"; })) m.oursYellow++;
    if (owner === "done") {
      var blockers = blockingReviews(p, activeTrack);
      var key = blockers.join("; ") || "No outstanding review";
      m.doneBlockedBy[key] = (m.doneBlockedBy[key] || 0) + 1;
    }
    tasks.forEach(function(t){
      // A task with no current reviewer is counted under UNASSIGNED_KEY
      // (6.31): the pile a supervisor hands out, listed like anyone's work.
      var who = taskOwner(t).name || UNASSIGNED_KEY;
      if (!m.byReviewer[who]) m.byReviewer[who] = {
        ours: 0, applicant: 0, pickup: 0, done: 0, red: 0,
        items: {ours: [], applicant: [], pickup: [], done: [], red: []} };
      var d = m.byReviewer[who], own = stageOwner(t.cat, t.sub, activeTrack);
      var item = {id: p.record_id, addr: p.address, desc: p.description,
        stage: stageLabel(t.cat, t.sub), age: t.days === null ? -1 : t.days,
        colour: taskColour(t), comment: t.comments};
      if (d.items[own]) { d[own]++; d.items[own].push(item); }
      if (own === "ours" && item.colour === "red") { d.red++; d.items.red.push(item); }
    });
  });
  return m;
}

// The metrics panel's HTML for a set of counts `m` (see collectMetrics) and
// the review type being looked at. A pure function of its arguments: it
// reads nothing from the page, so it can be tested on its own.
function recordMetricsHtml(m, view){
  var names = view.categoryNames || {}, cats = Object.keys(names);
  return '<p class="m-defs">' + (m.total || !m.wait ? m.total + ' loaded ' + esc(view.noun || "records") + '. ' : '') +
    'Each record appears once. These counts cover the loaded view and ignore list filters.</p>' +
    '<div class="m-tiles">' + cats.map(function(cat){
      return '<div class="m-tile"><span class="m-n">' + countHtml(m.categories[cat], m.wait) + '</span>' +
        '<span class="m-l">' + esc(names[cat]) + '</span></div>';
    }).join("") + '</div>';
}
// What a review's permits at issuance are called: the stage, for one there can
// still be blocked (D-97). Online Permits (`pickup`) counts only the ready ones.
function pickupLabel(track){
  var said = (REVIEW_TRACKS[track] || {}).pickup;
  return said === false ? "" : said || "At Permit Issuance";
}

function metricsHtml(m, activeTrack){
  if ((REVIEW_TRACKS[activeTrack] || {}).kind === "record") return recordMetricsHtml(m, reviewTypeDef(reviewType()));
  // Name the finished bucket after the review being looked at, so "done"
  // is never ambiguous about which of the two it means.
  var trackName = (REVIEW_TRACKS[activeTrack] || REVIEW_TRACKS.zon).name;
  var pickup = pickupLabel(activeTrack);
  var doneLabel = trackName + " Review Done";
  if (!m.total && m.wait) return metricsTilesHtml(m, doneLabel, pickup);
  if (!m.total) {
    return '<p class="m-empty">Nothing matches the current review ' +
      'type, so there is nothing to measure.</p>';
  }
  return metricsTilesHtml(m, doneLabel, pickup) + metricsReviewerTableHtml(m, doneLabel, pickup) +
    metricsBlockersHtml(m, activeTrack, trackName);
}

function metricsTilesHtml(m, doneLabel, pickup){
  var bits = [];
  // --- Where the work sits -------------------------------------------
  bits.push('<div class="m-tiles">' +
    '<div class="m-tile m-ours"><span class="m-n">' + countHtml(m.ours, m.wait) + '</span>' +
      '<span class="m-l">Needs Review</span></div>' +
    (m.unassigned
      ? '<div class="m-tile m-unassigned"><span class="m-n">' + m.unassigned + '</span>' +
        '<span class="m-l">Unassigned</span></div>' : '') +
    // No tile where no limit is set (Site Plan): "0 overdue" would say all is on time.
    (m.noLimits ? '' : '<div class="m-tile m-alert"><span class="m-n">' + countHtml(m.oursRed, m.wait) + '</span>' +
      '<span class="m-l">Overdue</span></div>') +
    '<div class="m-tile m-muted"><span class="m-n">' + countHtml(m.applicant, m.wait) + '</span>' +
      '<span class="m-l">Revisions Needed</span></div>' +
    (m.done
      ? '<div class="m-tile m-done"><span class="m-n">' + m.done + '</span>' +
        '<span class="m-l">' + esc(doneLabel) + '</span></div>' : '') +
    (pickup ? '<div class="m-tile m-muted"><span class="m-n">' + countHtml(m.pickup, m.wait) + '</span>' +
      '<span class="m-l">' + esc(pickup) + '</span></div>' : '') +
  '</div>');
  return bits.join("");
}

function metricsReviewerTableHtml(m, doneLabel, pickup){
  var bits = [];
  // --- Who is working on what -----------------------------------------
  var revs = Object.keys(m.byReviewer).filter(function(n){
    var d = m.byReviewer[n];
    return (d.ours + d.applicant + d.pickup + d.done) > 0;   // hide idle rows
  }).sort(function(a, b){
    // The unassigned row comes last, after every named reviewer.
    if ((a === UNASSIGNED_KEY) !== (b === UNASSIGNED_KEY)) return a === UNASSIGNED_KEY ? 1 : -1;
    var diff = m.byReviewer[b].ours - m.byReviewer[a].ours;
    return diff !== 0 ? diff : m.byReviewer[b].red - m.byReviewer[a].red;
  });
  if (revs.length) {
    bits.push('<h3 class="m-h">Who Is Working On What</h3><table class="m-table">' +
      '<thead><tr><th>Reviewer</th><th class="m-num">Needs Review</th>' +
      (m.noLimits ? '' : '<th class="m-num">Overdue</th>') +
      '<th class="m-num">Revisions Needed</th>' +
      '<th class="m-num">' + esc(doneLabel) + '</th>' +
      (pickup ? '<th class="m-num">' + esc(pickup) + '</th>' : '') + '</tr></thead><tbody>');
    revs.forEach(function(name){
      var d = m.byReviewer[name];
      // Every count is a button: clicking it lists exactly those permits
      // underneath the table. A zero has nothing to show, so it stays
      // plain text rather than an unresponsive button.
      var cell = function(n, bucket, extraCls){
        if (!n) return '<td class="m-num m-zero">' + countHtml(0, m.wait) + '</td>';
        return '<td class="m-num' + (extraCls || '') + '">' +
          '<button type="button" class="m-drill" data-rev="' + esc(name) +
          '" data-bucket="' + bucket + '">' + n + '</button></td>';
      };
      bits.push('<tr' + (name === UNASSIGNED_KEY ? ' class="m-unassigned-row"' : '') + '>' +
        '<td>' + esc(name === UNASSIGNED_KEY ? UNASSIGNED_LABEL : name) + '</td>' +
        cell(d.ours, "ours") +
        (m.noLimits ? '' : cell(d.red, "red", " m-flag")) +
        cell(d.applicant, "applicant") +
        cell(d.done, "done") +
        (pickup ? cell(d.pickup, "pickup") : '') +
      '</tr>');
    });
    bits.push('</tbody></table>');
    bits.push('<div id="mDrill" class="m-drill-panel hidden"></div>');
  }
  return bits.join("");
}

function metricsBlockersHtml(m, activeTrack, trackName){
  var bits = [];
  // --- Finished here, held elsewhere ----------------------------------
  var blockKeys = Object.keys(m.doneBlockedBy).sort(function(a, b){
    return m.doneBlockedBy[b] - m.doneBlockedBy[a];
  });
  if (blockKeys.length) {
    var otherName = (REVIEW_TRACKS[activeTrack] || REVIEW_TRACKS.zon).otherName;
    bits.push('<h3 class="m-h">' + esc(trackName) + ' review complete on ' + m.done +
      (m.done === 1 ? ' permit: what is still holding it' : ' permits: what is still holding them') + '</h3>');
    bits.push('<table class="m-table"><thead><tr>' +
      '<th>' + esc(otherName) + ' Review Status</th>' +
      '<th class="m-num">Permits</th></tr></thead><tbody>');
    blockKeys.forEach(function(k){
      bits.push('<tr><td>' + esc(k) + '</td>' +
        '<td class="m-num">' + m.doneBlockedBy[k] + '</td></tr>');
    });
    bits.push('</tbody></table>');
  }
  return bits.join("");
}

var _metricsWait = "";   // what the drawn numbers were still waiting for (viewWait)
function renderMetrics(activeTrack){
  var panel = document.getElementById("metricsPanel");
  if (!panel || panel.classList.contains("hidden")) return;
  _metricsWait = viewWait(reviewType(), STATE.reports);

  if ((REVIEW_TRACKS[activeTrack] || {}).kind === "record") {
    var extra = reviewTypeDef(reviewType()).metricsExtra;
    panel.innerHTML = metricsHtml(collectMetrics(activeTrack), activeTrack) + (extra ? extra() : "");
    return;
  }
  panel.innerHTML = metricsHtml(collectMetrics(activeTrack), activeTrack) +
    '<section id="mHistory" class="m-history" aria-live="polite"></section>';
  historyEnsure(activeTrack);
}

// Show the permits behind one number in the reviewer table. Clicking the
// same number again closes it, so the table stays the primary view and
// the detail is opt-in.
var _drillKey = null;

var DRILL_LABELS = {
  ours:      "needs review",
  red:       "needs review and overdue",
  applicant: "with revisions needed",
  done:      "this review complete"
};

function renderDrill(activeTrack, reviewer, bucket){
  var box = document.getElementById("mDrill");
  if (!box) return;
  var key = reviewer + "|" + bucket;
  if (_drillKey === key) {          // second click on the same number
    closeDrill();
    return;
  }
  _drillKey = key;

  var m = collectMetrics(activeTrack);
  var d = m.byReviewer[reviewer];
  var items = (d && d.items[bucket]) ? d.items[bucket].slice() : [];
  // Oldest first - within one bucket every permit shares a stage, so plain
  // age is the right ordering here.
  items.sort(function(a, b){ return b.age - a.age; });

  var unit = trackUsesBusinessDays(activeTrack) ? "business days" : "days";
  var bits = ['<div class="m-drill-head">' +
    '<strong>' + esc(reviewer === UNASSIGNED_KEY ? UNASSIGNED_LABEL : reviewer) + '</strong> \u00b7 ' + items.length + ' ' +
    esc(DRILL_LABELS[bucket] || pickupLabel(activeTrack).toLowerCase()) +
    '<button type="button" class="m-drill-close" aria-label="Close">\u00d7</button></div>'];

  if (!items.length) {
    bits.push('<p class="m-empty">Nothing to show.</p>');
  } else {
    bits.push('<table class="m-table m-drill-table"><thead><tr>' +
      '<th>Permit</th><th>Address</th><th>Description</th>' +
      '<th>Stage</th><th class="m-num">Age (' + unit + ')</th>' +
      '</tr></thead><tbody>');
    items.forEach(function(x){
      bits.push('<tr class="m-row-' + x.colour + '">' +
        '<td><button type="button" class="m-jump" data-id="' + esc(x.id) + '">' +
          esc(x.id) + '</button></td>' +
        '<td>' + esc((x.addr || "").toUpperCase()) + '</td>' +
        '<td class="m-desc">' + esc(x.desc) + '</td>' +
        '<td>' + esc(x.stage) + '</td>' +
        '<td class="m-num">' + (x.age < 0 ? "\u2014" : x.age) + '</td>' +
      '</tr>');
      if (x.comment) {
        bits.push('<tr class="m-comment-row"><td></td>' +
          '<td colspan="4" class="m-comment">' + esc(x.comment) + '</td></tr>');
      }
    });
    bits.push('</tbody></table>');
  }
  box.innerHTML = bits.join("");
  box.classList.remove("hidden");
  box.setAttribute("tabindex", "-1");
  box.setAttribute("role", "region");
  box.setAttribute("aria-label", "Permits for " + reviewer);
  if (box.scrollIntoView) box.scrollIntoView({ block: "nearest" });
  box.focus({ preventScroll: true });
}

var _drillTrigger = null;
function closeDrill(){
  _drillKey = null;
  var box = document.getElementById("mDrill");
  if (box) { box.classList.add("hidden"); box.innerHTML = ""; }
  if (_drillTrigger && _drillTrigger.isConnected) _drillTrigger.focus();
  else document.getElementById("metricsBtn").focus();
}

// Jump from a drill-down row to the permit itself.
function jumpToRecord(id){
  var target = null;
  listRows().forEach(function(r){
    if (r.getAttribute("data-record-id") === id) target = r;
  });
  if (!target) return;
  // The metrics panel deliberately ignores the search box, the category
  // chips and the reviewer filters, so a drill-down row can legitimately
  // name a record the list is currently hiding. Scrolling to a
  // display:none element does nothing at all, which reads as a dead link.
  // Clear the filters that could be hiding it and re-run the pass first,
  // so the counts on screen stay consistent with what is shown.
  // removeFilter(null) also resets the queue preset (My queue, Unassigned...)
  // and the Site Plan task type: either can hide a record the drill-down
  // lists, and clearing only the chips used to leave the jump doing nothing.
  if (target.classList.contains("hidden")) removeFilter(null);
  // Still hidden means the record isn't in the selected Review Type, which
  // the metrics panel's own scoping should already have prevented. Leave
  // the view alone rather than switching it under the user.
  if (target.classList.contains("hidden")) return;
  drawThroughRecord(target);
  if (target.scrollIntoView) target.scrollIntoView({ block: "center" });
  target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  target.classList.add("rec-flash");
  setTimeout(function(){ target.classList.remove("rec-flash"); }, 1600);
}

// ============================================================================
// SEARCH HIGHLIGHTING — marks the search words in the visible rows
// ============================================================================
// (Carried over from the v2 generator.)
var HIGHLIGHT_SELECTORS = ".pid, .addr, .rec-desc, .trk-h, .trk-r, .trk-c, " +
                         ".cn, .cp, .cemail > span";

function clearHighlight(root){
  var marks = root.querySelectorAll("mark");
  for (var i = 0; i < marks.length; i++) {
    var m = marks[i];
    var parent = m.parentNode;
    parent.replaceChild(document.createTextNode(m.textContent), m);
    parent.normalize();
  }
}
function escapeRe(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

function highlightIn(el, regex){
  var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: function(node){
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      var p = node.parentNode;
      while (p && p !== el) {
        var tag = p.nodeName;
        if (tag === "MARK" || tag === "SCRIPT" || tag === "STYLE" || tag === "INPUT" || tag === "TEXTAREA") {
          return NodeFilter.FILTER_REJECT;
        }
        p = p.parentNode;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  var nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (var i = 0; i < nodes.length; i++) {
    var node = nodes[i];
    var text = node.nodeValue;
    if (!regex.test(text)) continue;
    regex.lastIndex = 0;
    var frag = document.createDocumentFragment();
    var last = 0, m;
    while ((m = regex.exec(text)) !== null) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      var mark = document.createElement("mark");
      mark.textContent = m[0];
      frag.appendChild(mark);
      last = m.index + m[0].length;
      if (m[0].length === 0) regex.lastIndex++;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
}

function applyHighlight(term, incremental){
  var recs = listRows();
  var key = reviewType() + "|" + term;
  // 6.52: each word is marked wherever it appears (longest first, so
  // "service" is not cut short by a shorter word inside it).
  var words = searchWords(term).sort(function(a, b){ return b.length - a.length; });
  var regex = words.length ? new RegExp(words.map(escapeRe).join("|"), "gi") : null;
  for (var j = 0; j < recs.length; j++) {
    var rec = recs[j];
    if (rec.classList.contains("hidden") || rec.classList.contains("rec-capped")) continue;
    if (incremental && rec._highlightKey === key) continue;
    if (rec.querySelector("mark")) clearHighlight(rec);
    rec._highlightKey = key;
    if (!regex) continue;
    var targets = rec.querySelectorAll(HIGHLIGHT_SELECTORS);
    for (var k = 0; k < targets.length; k++) {
      regex.lastIndex = 0;
      highlightIn(targets[k], regex);
    }
  }
}

