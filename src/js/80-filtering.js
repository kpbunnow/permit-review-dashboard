// ============================================================================
// FILTERING / SORTING / SEARCH HIGHLIGHT
// ============================================================================

function reviewType(){
  var el = document.querySelector('input[name=rt]:checked');
  return el ? el.value : "plan";
}

// Each Review Type offers its own email templates (see EMAIL_TEMPLATES
// `scope`). CSS hides the other view's options; this makes sure a visible
// one is the ticked one, so what the user sees selected is what Generate
// Template sends. Runs when the Review Type changes or the list is rebuilt.
var _tmplRt = null;
function syncTemplateChoices(rt){
  if (rt === _tmplRt) return;
  _tmplRt = rt;
  var scope = templateScopeFor(rt);
  document.querySelectorAll(".tmpl-body").forEach(function(body){
    var first = null, ok = false;
    Array.prototype.forEach.call(body.querySelectorAll('input[type=radio]:not(:disabled)'), function(radio){
      if ((radio.getAttribute("data-scope") || "main") !== scope) return;
      if (!first) first = radio;
      if (radio.checked) ok = true;
    });
    if (!ok && first) first.checked = true;
  });
}

// Which review track a Review Type reads its status, reviewer and dates
// from. Sign Review lives on the zoning track (sign permits are zoning
// reviews); Historic has its own.
function trackFor(rt){
  return rt === "plan" ? "plan" : (rt === "hist" ? "hist" : "zon");
}

function checkedVals(cls){
  return Array.prototype.slice.call(document.querySelectorAll("." + cls + ":checked"))
    .map(function(e){ return e.value; });
}

// opts.textOnly: the search box changed and nothing else. Ages, sort
// order, column widths, category labels and the metrics panel all depend on
// the data and the review type, never on the search term, so recomputing
// them on every keystroke was work whose result could not differ.
function apply(opts){
  var textOnly = !!(opts && opts.textOnly === true);
  var term = document.getElementById("q").value.trim().toLowerCase();
  var cats = checkedVals("f-cat");
  // Sub-chips only bite while their parent chip is selected. Without this
  // test a stale sub-selection would keep filtering for one pass after
  // Needs Review was switched off, quietly dropping a record.
  var needSubs = (cats.indexOf(CAT_NEEDS_REV) >= 0)
    ? checkedVals("f-needsub") : [];
  var revs = checkedVals("f-rev");
  var anyRevChecked = revs.length > 0;
  // Historic district / landmark groups: a permit matches if it is in ANY
  // selected group. Only meaningful on the Historic view.
  var groups = (reviewType() === "hist") ? checkedVals("f-hgrp") : [];
  var rt = reviewType();
  var activeTrack = trackFor(rt);
  // The group filter row and the header bubbles belong to the Historic view.
  document.getElementById("histGroupList").classList.toggle("hidden", rt !== "hist");
  document.getElementById("list").setAttribute("data-rt", rt);


  var recs = document.querySelectorAll(".rec");
  var shown = 0;
  // "N of M": M is the permits in THIS review type, not every permit
  // loaded. (A Historic-only permit is not one of the Building permits,
  // and counting it made the Building view say "of 600" with 450 in it.)
  var inType = 0;
  // Chip counts are computed with every filter applied EXCEPT the category
  // checkboxes themselves. A deselected chip therefore still shows how many
  // permits it is holding back, instead of collapsing to zero and hiding
  // the very thing the reader wants to know.
  var chipCounts = {};
  var subChipCounts = {};
  recs.forEach(function(r){
    var hp = r.getAttribute("data-hasplan") === "1";
    var hz = r.getAttribute("data-haszon") === "1";
    var sg = r.getAttribute("data-sign")   === "1";
    var hh = r.getAttribute("data-hashist") === "1";
    var ok = true;
    if (rt === "plan" && !hp) ok = false;
    if (rt === "zon"  && (!hz || sg)) ok = false;     // ZON excluded from Zoning Review
    if (rt === "sign" && (!sg || !hz)) ok = false;
    if (rt === "hist" && !hh) ok = false;
    if (ok) inType++;

    var trackCat = r.getAttribute("data-" + activeTrack + "-cat") || "";
    var trackSub = r.getAttribute("data-" + activeTrack + "-sub") || "";
    var trackRev = r.getAttribute("data-" + activeTrack + "-rev") || "";

    if (ok && term && r.getAttribute("data-search").indexOf(term) < 0) ok = false;
    if (ok && groups.length) {
      var mine = (r.getAttribute("data-hist-groups") || "").split("|");
      if (!groups.some(function(g){ return mine.indexOf(g) >= 0; })) ok = false;
    }
    if (ok && anyRevChecked) {
      // On the Historic view a permit can have two open tasks with two
      // reviewers; it matches if either one is selected.
      var theirs = (activeTrack === "hist" ? (r.getAttribute("data-hist-revs") || trackRev) : trackRev).split("|");
      if (!theirs.some(function(n){ return n && revs.indexOf(n) >= 0; })) ok = false;
    }

    // Everything except the category test has now been applied.
    if (ok && trackCat) chipCounts[trackCat] = (chipCounts[trackCat] || 0) + 1;
    if (ok && trackCat === CAT_NEEDS_REV && trackSub) {
      subChipCounts[trackSub] = (subChipCounts[trackSub] || 0) + 1;
    }

    if (ok && cats.length > 0) {
      if (!trackCat || cats.indexOf(trackCat) < 0) ok = false;
    }
    // Sub-chips refine Needs Review only, and only when some are selected.
    if (ok && needSubs.length > 0 && trackCat === CAT_NEEDS_REV) {
      if (!trackSub || needSubs.indexOf(trackSub) < 0) ok = false;
    }

    r.classList.toggle("hidden", !ok);
    if (ok) shown++;
  });
  document.getElementById("countbar").textContent = shown + " of " + inType + " permits shown";
  var empty = document.getElementById("emptyState");
  empty.classList.toggle("hidden", shown !== 0);
  var histDown = (rt === "hist" && !(STATE.historic && STATE.historic.stale))
    ? historicNotice({ historic: STATE.historic }) : "";
  document.getElementById("emptyStateText").textContent = histDown
    ? histDown + "."
    : STATE.permits.length === 0
    ? "No permits in this report. Refresh data to check again later."
    : "No permits match this review type and your filters. Reset filters or select another review type.";
  document.getElementById("emptyResetBtn").classList.toggle("hidden", STATE.permits.length === 0);

  applyHighlight(term);
  recountCards(chipCounts);
  updateSubChips(chipCounts, subChipCounts, cats);
  updateSaveFiltersBtn();
  if (textOnly) return;

  layoutTracks(rt);
  syncTemplateChoices(rt);
  updateHeaderDates(rt);
  sortByAge();
  fitTrackColumns();
  updateCategoryLabels(rt);
  _drillKey = null;          // filters changed; any open drill-down is stale
  renderMetrics(activeTrack);
}

// Typing is the one input that fires many times a second. Coalesce the
// keystrokes so a fast typist gets one pass after they pause, not one per
// character.
var _searchTimer = null;
function onSearchInput(){
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(function(){ apply({ textOnly: true }); }, 120);
}

// Decide which track is the visible "primary" box and which sits behind expander.
// Sign Review uses zoning track (sign permits live there).
function layoutTracks(rt){
  var recs = document.querySelectorAll(".rec");
  recs.forEach(function(r){
    var plan = r.querySelector(".t-plan");
    var zon  = r.querySelector(".t-zon");
    var hists = Array.prototype.slice.call(r.querySelectorAll(".t-hist"));   // one per open task
    var primary, alt;
    if (rt === "plan")      { primary = plan; alt = zon; }
    else if (rt === "hist") { primary = hists[0] || null; alt = null; }   // no expander
    else                    { primary = zon;  alt = plan; }
    [plan, zon].concat(hists).forEach(function(t){
      if (t) { t.classList.add("hidden"); t.classList.remove("is-alt"); }
    });
    if (rt === "hist") hists.forEach(function(t){ t.classList.remove("hidden"); });
    if (primary) primary.classList.remove("hidden");
    if (alt) alt.classList.add("is-alt");
    // Collapse the other review and reset its expander whenever the view
    // changes, so a record never opens showing yesterday's expansion.
    var btn = primary ? primary.querySelector(".alt-toggle") : null;
    if (btn) btn.setAttribute("aria-expanded", "false");
  });
}

// Which age thresholds apply to a permit, based on the stage its active
// review track is in. First matching rule wins; specific rules (with a
// sub-status) are listed before general ones in CONFIG.AGE_THRESHOLDS.
// Returns { warn, alert, label } - label names the stage for the tooltip.
function thresholdsFor(cat, sub){
  var rules = CONFIG.AGE_THRESHOLDS || [];
  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    if (r.cat !== cat) continue;
    if (r.sub && r.sub !== sub) continue;
    // warn/alert of null means this stage never flags - the work here is
    // finished and its age is not a problem to solve.
    return { warn: r.warn, alert: r.alert,
             none: (r.warn === null && r.alert === null),
             label: r.sub ? (r.cat + " \u2014 " + r.sub) : r.cat };
  }
  var d = CONFIG.AGE_DEFAULT || { warn: 15, alert: 30 };
  return { warn: d.warn, alert: d.alert,
           label: (sub ? cat + " \u2014 " + sub : cat) || "this stage" };
}

function updateHeaderDates(rt){
  var recs = document.querySelectorAll(".rec");
  recs.forEach(function(r){
    var intakeDays = parseInt(r.getAttribute("data-intake-days") || "", 10);
    var intakeTxt  = r.getAttribute("data-intake-txt") || "";
    var planDays   = r.getAttribute("data-plan-days");
    var planStxt   = r.getAttribute("data-plan-stxt") || "";
    var planWait   = r.getAttribute("data-plan-waiting") === "1";
    var zonDays    = r.getAttribute("data-zon-days");
    var zonStxt    = r.getAttribute("data-zon-stxt") || "";
    var zonWait    = r.getAttribute("data-zon-waiting") === "1";
    var histDays   = r.getAttribute("data-hist-days");
    var histStxt   = r.getAttribute("data-hist-stxt") || "";
    var histWait   = r.getAttribute("data-hist-waiting") === "1";

    // The review being looked at decides which clock runs: its own status
    // date once someone has acted, the intake date until then.
    var tDays, tStxt, tWait;
    if (rt === "plan")      { tDays = planDays; tStxt = planStxt; tWait = planWait; }
    else if (rt === "hist") { tDays = histDays; tStxt = histStxt; tWait = histWait; }
    else                    { tDays = zonDays;  tStxt = zonStxt;  tWait = zonWait; }

    var days, dateLabel;
    if (!tWait && tDays !== "" && tDays !== null) {
      days = parseInt(tDays, 10);
      dateLabel = "Status: " + tStxt;
    } else {
      days = isNaN(intakeDays) ? null : intakeDays;
      dateLabel = "Intake: " + intakeTxt;
    }

    r.setAttribute("data-age", (days !== null && !isNaN(days)) ? days : "");

    // Thresholds depend on the stage this permit is in, so a plan sitting
    // with a reviewer turns yellow far sooner than one waiting on the
    // applicant. Read the stage off the active track's data attributes.
    var track = trackFor(rt);
    var stageCat = r.getAttribute("data-" + track + "-cat") || "";
    var stageSub = r.getAttribute("data-" + track + "-sub") || "";
    var th = thresholdsFor(stageCat, stageSub);
    // Record them so the metrics panel can reuse the same decision.
    r.setAttribute("data-warn-at",  th.none ? "" : th.warn);
    r.setAttribute("data-alert-at", th.none ? "" : th.alert);

    var ageBadge = r.querySelector(".age");
    var ageCls = "";
    // "1 day" reads better than "1 days"; the unit word makes it clear the
    // count is business days, not calendar days.
    var unit = CONFIG.COUNT_BUSINESS_DAYS ? " business days" : " days";
    if (days === 1) unit = CONFIG.COUNT_BUSINESS_DAYS ? " business day" : " day";
    var ageTxt = (days !== null && !isNaN(days)) ? (days + unit) : "\u2014";
    if (days !== null && !isNaN(days) && !th.none) {
      if (th.alert !== null && days >= th.alert) ageCls = "age-alert";
      else if (th.warn !== null && days >= th.warn) ageCls = "age-warn";
    }
    ageBadge.textContent = ageTxt;
    ageBadge.className = "age" + (ageCls ? " " + ageCls : "");
    ageBadge.setAttribute("aria-label", ageTxt + " since last activity");
    // The tooltip explains WHY a chip is the colour it is - the thresholds
    // differ per stage, so the number alone isn't self-explanatory.
    ageBadge.title =
      ageTxt + " since last activity" +
      (CONFIG.COUNT_BUSINESS_DAYS ? " (weekends and City holidays excluded)" : "") +
      "\n" + (th.none
        ? "This review is complete \u2014 the permit is waiting on the other " +
          "review or on payment, so this is never flagged as overdue."
        : th.label + ": yellow at " + th.warn + ", red at " + th.alert) +
      "\nClick to toggle sort by age";

    var top = r.querySelector(".rec-top");
    top.classList.remove("age-warn", "age-alert");
    if (ageCls) top.classList.add(ageCls);

    var dateSpan = r.querySelector(".rec-date");
    // Only show a date label when there is a real date behind it. Echoing
    // an unparseable value ("Intake: not-a-date") or a bare "Intake:" with
    // nothing after it looks like a rendering fault to staff.
    dateSpan.textContent = /\d/.test(dateLabel) ? dateLabel : "";
  });
}

function sortByAge(){
  var list = document.getElementById("list");
  var recs = Array.prototype.slice.call(list.querySelectorAll(".rec"));
  var before = recs.slice();
  recs.sort(function(a, b){
    var x = a.getAttribute("data-age"), y = b.getAttribute("data-age");
    var nx = x === "" ? null : parseInt(x, 10);
    var ny = y === "" ? null : parseInt(y, 10);
    if (nx === null && ny === null) return 0;
    if (nx === null) return 1;
    if (ny === null) return -1;
    return (nx - ny) * STATE.ageDir;
  });
  // Re-attaching every row makes the browser redo layout for the whole list,
  // which is the slow part with thousands of rows. A filter change does not
  // change the ages, so most passes leave the order exactly as it was: only
  // touch the page when something actually moved.
  var moved = false;
  for (var i = 0; i < recs.length; i++) {
    if (recs[i] !== before[i]) { moved = true; break; }
  }
  if (!moved) return;
  recs.forEach(function(r){ list.appendChild(r); });
}

// The sub-chips are only meaningful while Needs Review is selected. When it
// isn't, they're hidden AND cleared - leaving a stale selection behind would
// silently narrow the view the next time Needs Review was switched on.
function updateSubChips(chipCounts, subCounts, cats){
  var box = document.getElementById("subChips");
  if (!box) return;
  var show = cats.indexOf(CAT_NEEDS_REV) >= 0;
  box.classList.toggle("hidden", !show);
  if (!show) {
    document.querySelectorAll(".f-needsub").forEach(function(e){ e.checked = false; });
    return;
  }
  document.querySelectorAll("[data-subchip-count]").forEach(function(el){
    el.textContent = (subCounts[el.getAttribute("data-subchip-count")] || 0);
  });
}

function recountCards(counts){
  document.querySelectorAll("[data-card-count]").forEach(function(el){
    var cat = el.getAttribute("data-card-count");
    el.textContent = (counts[cat] || 0);
  });
}


