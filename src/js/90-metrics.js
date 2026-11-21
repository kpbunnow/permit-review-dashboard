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
// Deliberately NOT shown: mean/median age. Without history there is nothing
// to compare against, so it can't say whether things are improving.

// Which bucket a category belongs to: "ours", "applicant", "pickup",
// "done", or "other".
function stageOwner(cat, sub){
  var map = CONFIG.STAGE_OWNER || {};
  if (sub && map[cat + "|" + sub]) return map[cat + "|" + sub];
  if (map[cat]) return map[cat];
  return "other";
}

function stageLabel(cat, sub){
  return sub ? sub : (cat || "Unknown");
}

// Which records belong to the selected Review Type: inReviewType
// (15-review-types.js), the same test apply() uses.

function collectMetrics(activeTrack){
  var m = {
    total: 0,
    ours: 0, applicant: 0, pickup: 0, done: 0, other: 0,
    unassigned: 0,          // in "ours" with nobody assigned
    oursRed: 0, oursYellow: 0,
    doneBlockedBy: {},      // this review finished -> what still holds it
    byReviewer: {}
  };

  var rt = reviewType();
  document.querySelectorAll(".rec").forEach(function(r){
    if (!inReviewType(r, rt)) return;
    m.total++;

    var cat  = r.getAttribute("data-" + activeTrack + "-cat") || "";
    var sub  = r.getAttribute("data-" + activeTrack + "-sub") || "";
    var rev  = r.getAttribute("data-" + activeTrack + "-rev") || "";
    var own  = stageOwner(cat, sub);
    var raw  = r.getAttribute("data-age");
    var age  = raw === "" ? null : parseInt(raw, 10);
    if (isNaN(age)) age = null;
    var rWarn  = parseInt(r.getAttribute("data-warn-at")  || "", 10);
    var rAlert = parseInt(r.getAttribute("data-alert-at") || "", 10);
    var colour = (age !== null && !isNaN(rAlert) && age >= rAlert) ? "red"
               : (age !== null && !isNaN(rWarn)  && age >= rWarn)  ? "yellow"
               : "green";

    m[own === "other" ? "other" : own]++;

    if (own === "ours") {
      if (colour === "red") m.oursRed++;
      else if (colour === "yellow") m.oursYellow++;
      if (!rev) m.unassigned++;
    }

    // This review is finished. The permit is held by the OTHER track (or
    // by payment), so record what that is - "I'm done, who has it now?"
    if (own === "done") {
      // The "other" review is the first of REVIEW_TRACKS `others` the
      // permit still has open: for Building/Zoning the other of the pair;
      // for Historic Building, then Zoning (a Historic-only permit has none).
      var others = (REVIEW_TRACKS[activeTrack] || REVIEW_TRACKS.zon).others;
      var otherTrack = others.filter(function(t){
        return r.getAttribute("data-" + t + "-cat");
      })[0] || others[0];
      var oCat = r.getAttribute("data-" + otherTrack + "-cat") || "";
      var oSub = r.getAttribute("data-" + otherTrack + "-sub") || "";
      var key = oCat ? stageLabel(oCat, oSub) : "Not started / not required";
      m.doneBlockedBy[key] = (m.doneBlockedBy[key] || 0) + 1;
    }

    // Reviewer workload, split by who is waiting. One entry per open task:
    // normally the row's own reviewer and stage; for a permit with several
    // open tasks on this track (Historic), each task under its own reviewer,
    // with that task's stage, age and comment.
    var commentEl0 = r.querySelector(".t-" + activeTrack + " .trk-c");
    var assignments = [{ rev: rev, cat: cat, sub: sub, own: own, age: age, colour: colour,
                         comment: commentEl0 ? commentEl0.textContent : "" }];
    var tasksAttr = (REVIEW_TRACKS[activeTrack] || {}).tasksAttr;
    var tasksRaw = tasksAttr ? r.getAttribute(tasksAttr) : null;
    if (tasksRaw) {
      try {
        assignments = JSON.parse(tasksRaw).map(function(t){
          var th = thresholdsFor(t.cat, t.sub);
          var tAge = (t.days === null || t.days === undefined) ? null : t.days;
          var tColour = (tAge === null || th.none) ? "green"
                      : (th.alert !== null && tAge >= th.alert) ? "red"
                      : (th.warn !== null && tAge >= th.warn) ? "yellow" : "green";
          var cEl = r.querySelector(".t-" + activeTrack + "-" + t.v + " .trk-c");
          return { rev: t.rev, cat: t.cat, sub: t.sub, own: stageOwner(t.cat, t.sub),
                   age: tAge, colour: tColour, comment: cEl ? cEl.textContent : "" };
        });
      } catch (e) { /* keep the row's own entry */ }
    }
    assignments.forEach(function(a){
      var rev = a.rev, own = a.own;
      if (rev) {
        if (!m.byReviewer[rev]) {
          m.byReviewer[rev] = { ours: 0, applicant: 0, pickup: 0, done: 0,
                                red: 0,
                                // The permits behind each number, so clicking
                                // a count can show exactly which records it is.
                                items: { ours: [], applicant: [], pickup: [],
                                         done: [], red: [] } };
        }
        var d = m.byReviewer[rev];
        var descEl = r.querySelector(".rec-desc");
        var item = {
          id: r.getAttribute("data-record-id") || "",
          addr: (r.querySelector(".addr") || {}).textContent || "",
          desc: descEl ? descEl.textContent : "",
          stage: stageLabel(a.cat, a.sub),
          age: a.age === null ? -1 : a.age,
          colour: a.colour,
          comment: a.comment
        };
        if (own === "ours" || own === "applicant" ||
            own === "pickup" || own === "done") {
          d[own]++;
          d.items[own].push(item);
        }
        if (own === "ours" && a.colour === "red") {
          d.red++;
          d.items.red.push(item);
        }
      }
    });
  });

  return m;
}

// The metrics panel's HTML for a set of counts `m` (see collectMetrics) and
// the review type being looked at. A pure function of its arguments: it
// reads nothing from the page, so it can be tested on its own.
function metricsHtml(m, activeTrack){
  // Name the finished bucket after the review being looked at, so "done"
  // is never ambiguous about which of the two it means.
  var trackName = (REVIEW_TRACKS[activeTrack] || REVIEW_TRACKS.zon).name;
  var doneLabel = trackName + " Review Done";
  if (!m.total) {
    return '<p class="m-empty">Nothing matches the current review ' +
      'type, so there is nothing to measure.</p>';
  }
  var bits = [];

  // --- Where the work sits -------------------------------------------
  bits.push('<div class="m-tiles">' +
    '<div class="m-tile m-ours"><span class="m-n">' + m.ours + '</span>' +
      '<span class="m-l">needs review</span></div>' +
    (m.unassigned
      ? '<div class="m-tile m-unassigned"><span class="m-n">' + m.unassigned + '</span>' +
        '<span class="m-l">unassigned</span></div>' : '') +
    '<div class="m-tile m-alert"><span class="m-n">' + m.oursRed + '</span>' +
      '<span class="m-l">overdue</span></div>' +
    '<div class="m-tile m-muted"><span class="m-n">' + m.applicant + '</span>' +
      '<span class="m-l">revisions needed</span></div>' +
    (m.done
      ? '<div class="m-tile m-done"><span class="m-n">' + m.done + '</span>' +
        '<span class="m-l">' + esc(doneLabel) + '</span></div>' : '') +
    '<div class="m-tile m-muted"><span class="m-n">' + m.pickup + '</span>' +
      '<span class="m-l">ready to issue</span></div>' +
  '</div>');

  // --- Who is working on what -----------------------------------------
  var revs = Object.keys(m.byReviewer).filter(function(n){
    var d = m.byReviewer[n];
    return (d.ours + d.applicant + d.pickup + d.done) > 0;   // hide idle rows
  }).sort(function(a, b){
    var diff = m.byReviewer[b].ours - m.byReviewer[a].ours;
    return diff !== 0 ? diff : m.byReviewer[b].red - m.byReviewer[a].red;
  });
  if (revs.length) {
    bits.push('<h3 class="m-h">Who is working on what</h3><table class="m-table">' +
      '<thead><tr><th>Reviewer</th><th class="m-num">Needs review</th>' +
      '<th class="m-num">Overdue</th>' +
      '<th class="m-num">Revisions needed</th>' +
      '<th class="m-num">' + esc(doneLabel) + '</th>' +
      '<th class="m-num">Ready to issue</th></tr></thead><tbody>');
    revs.forEach(function(name){
      var d = m.byReviewer[name];
      // Every count is a button: clicking it lists exactly those permits
      // underneath the table. A zero has nothing to show, so it stays
      // plain text rather than an unresponsive button.
      var cell = function(n, bucket, extraCls){
        if (!n) return '<td class="m-num m-zero">0</td>';
        return '<td class="m-num' + (extraCls || '') + '">' +
          '<button type="button" class="m-drill" data-rev="' + esc(name) +
          '" data-bucket="' + bucket + '">' + n + '</button></td>';
      };
      bits.push('<tr>' +
        '<td>' + esc(name) + '</td>' +
        cell(d.ours, "ours") +
        cell(d.red, "red", " m-flag") +
        cell(d.applicant, "applicant") +
        cell(d.done, "done") +
        cell(d.pickup, "pickup") +
      '</tr>');
    });
    bits.push('</tbody></table>');
    bits.push('<div id="mDrill" class="m-drill-panel hidden"></div>');
  }

  // --- Finished here, held elsewhere ----------------------------------
  var blockKeys = Object.keys(m.doneBlockedBy).sort(function(a, b){
    return m.doneBlockedBy[b] - m.doneBlockedBy[a];
  });
  if (blockKeys.length) {
    var otherName = (REVIEW_TRACKS[activeTrack] || REVIEW_TRACKS.zon).otherName;
    bits.push('<h3 class="m-h">' + esc(trackName) + ' review complete \u2014 ' +
      'what is still holding these ' + m.done + '</h3>');
    bits.push('<table class="m-table"><thead><tr>' +
      '<th>' + esc(otherName) + ' review status</th>' +
      '<th class="m-num">Permits</th></tr></thead><tbody>');
    blockKeys.forEach(function(k){
      bits.push('<tr><td>' + esc(k) + '</td>' +
        '<td class="m-num">' + m.doneBlockedBy[k] + '</td></tr>');
    });
    bits.push('</tbody></table>');
  }

  return bits.join("");
}

function renderMetrics(activeTrack){
  var panel = document.getElementById("metricsPanel");
  if (!panel || panel.classList.contains("hidden")) return;

  panel.innerHTML = metricsHtml(collectMetrics(activeTrack), activeTrack);
}

// Show the permits behind one number in the reviewer table. Clicking the
// same number again closes it, so the table stays the primary view and
// the detail is opt-in.
var _drillKey = null;

var DRILL_LABELS = {
  ours:      "needs review",
  red:       "needs review and overdue",
  applicant: "with revisions needed",
  done:      "this review complete",
  pickup:    "ready to issue"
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

  var unit = CONFIG.COUNT_BUSINESS_DAYS ? "business days" : "days";
  var bits = ['<div class="m-drill-head">' +
    '<strong>' + esc(reviewer) + '</strong> \u00b7 ' + items.length + ' ' +
    esc(DRILL_LABELS[bucket] || bucket) +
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
        '<td>' + esc(x.addr) + '</td>' +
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
  document.querySelectorAll(".rec").forEach(function(r){
    if (r.getAttribute("data-record-id") === id) target = r;
  });
  if (!target) return;
  // The metrics panel deliberately ignores the search box, the category
  // chips and the reviewer filters, so a drill-down row can legitimately
  // name a record the list is currently hiding. Scrolling to a
  // display:none element does nothing at all, which reads as a dead link.
  // Clear the filters that could be hiding it and re-run the pass first,
  // so the counts on screen stay consistent with what is shown.
  if (target.classList.contains("hidden")) {
    document.getElementById("q").value = "";
    document.querySelectorAll(".f-cat").forEach(function(e){ e.checked = false; });
    document.querySelectorAll(".f-needsub").forEach(function(e){ e.checked = false; });
    document.querySelectorAll(".f-rev").forEach(function(e){ e.checked = false; });
    document.querySelectorAll(".f-hgrp").forEach(function(e){ e.checked = false; });
    apply();
  }
  // Still hidden means the record isn't in the selected Review Type, which
  // the metrics panel's own scoping should already have prevented. Leave
  // the view alone rather than switching it under the user.
  if (target.classList.contains("hidden")) return;
  if (target.scrollIntoView) target.scrollIntoView({ block: "center" });
  target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  target.classList.add("rec-flash");
  setTimeout(function(){ target.classList.remove("rec-flash"); }, 1600);
}


// ---------------------------------------------------------------------------
// Column autofit
//
// Each record's review row is its own grid, so CSS can't make columns line
// up across records - separate grids never negotiate a shared width. Fixed
// widths align them but leave dead space when the content is short. So the
// widths are measured here, spreadsheet style: find the widest item in each
// column across every visible row and size the column to exactly that.
//
// Text is measured on a canvas rather than by laying it out, which avoids
// forcing the browser into a read/write/read reflow cycle on every keystroke.
// ---------------------------------------------------------------------------

var _fitCanvas = null;
// Column widths already measured, by review type. They depend only on the
// rendered rows and the review type, never on the filters (see
// fitTrackColumns), so re-measuring thousands of rows on every filter click
// repeated identical work. renderAll() empties this when the rows change.
var _fitCache = {};

// Returns a 2D context, or null where canvas isn't available. Callers must
// handle null: the CSS fallback (max-content) still lays the rows out
// sensibly, just without cross-record alignment.
function _measurer(){
  try {
    if (!_fitCanvas) _fitCanvas = document.createElement("canvas");
    return _fitCanvas.getContext ? _fitCanvas.getContext("2d") : null;
  } catch (e) {
    return null;
  }
}

// Width of one cell's text. The label ("Reviewer:") is rendered at weight
// 500 and the value at 400, so they're measured separately - assuming one
// weight for the whole string is off by enough to show as a ragged edge.
function _cellWidth(ctx, el, family){
  var label = el.querySelector("b");
  var w = 0;
  if (label) {
    ctx.font = "500 13px " + family;
    w += ctx.measureText(label.textContent).width;
    ctx.font = "400 13px " + family;
    w += ctx.measureText(el.textContent.slice(label.textContent.length)).width;
  } else {
    // The review-type cell is bold throughout.
    ctx.font = "700 13px " + family;
    w += ctx.measureText(el.textContent).width;
  }
  return w;
}

function fitTrackColumns(){
  var list = document.getElementById("list");
  if (!list) return;
  // Below 860px the grid stacks, so measuring is pointless.
  if (window.matchMedia && window.matchMedia("(max-width:860px)").matches) return;

  // Measure every record in the current REVIEW TYPE, not just the ones
  // passing the other filters. Sizing to the filtered set would be a shade
  // tighter, but the columns would then jump on every keystroke while
  // searching. Holding them steady while filtering is worth a few pixels.
  var rt = reviewType();
  var max = _fitCache[rt];
  if (!max) {
    var recs = list.querySelectorAll(".rec");
    var rows = [];
    for (var r = 0; r < recs.length; r++) {
      if (!inReviewType(recs[r], rt)) continue;
      var row = recs[r].querySelector(".track:not(.hidden) .trk-r");
      if (row) rows.push(row);
    }
    if (!rows.length) return;

    var ctx = _measurer();
    if (!ctx) return;           // no canvas: keep the CSS fallback
    var family = window.getComputedStyle(document.body).fontFamily;
    max = [0, 0, 0];            // the last column takes what's left

    for (var i = 0; i < rows.length; i++) {
      var cells = rows[i].children;
      for (var c = 0; c < 3 && c < cells.length; c++) {
        var w = _cellWidth(ctx, cells[c], family);
        if (w > max[c]) max[c] = w;
      }
    }
    _fitCache[rt] = max;
  }

  // A little slack so nothing sits hard against the next column, and a
  // floor so a column of very short values doesn't collapse.
  var style = list.style;
  for (var k = 0; k < 3; k++) {
    style.setProperty("--trk-c" + (k + 1),
      Math.max(Math.ceil(max[k]) + 4, 60) + "px");
  }
}

// Search highlighting (carried over from the v2 generator)
var HIGHLIGHT_SELECTORS = ".pid, .addr, .rec-desc, .trk-h, .trk-r, .trk-c, " +
                         ".cn, .cp, .cemail a, .cemail-bad";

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

function applyHighlight(term){
  var recs = document.querySelectorAll(".rec");
  for (var i = 0; i < recs.length; i++) {
    if (recs[i].querySelector("mark")) clearHighlight(recs[i]);
  }
  if (!term) return;
  var regex = new RegExp(escapeRe(term), "gi");
  for (var j = 0; j < recs.length; j++) {
    var rec = recs[j];
    if (rec.classList.contains("hidden")) continue;
    var targets = rec.querySelectorAll(HIGHLIGHT_SELECTORS);
    for (var k = 0; k < targets.length; k++) {
      regex.lastIndex = 0;
      highlightIn(targets[k], regex);
    }
  }
}

