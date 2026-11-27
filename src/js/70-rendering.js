// ============================================================================
// RENDERING
// ============================================================================

// Capture the user's current filter selections so a data Refresh doesn't
// silently reset them. Returns null on first load (nothing to capture).
//
// This uses exactly the same snapshot shape as "Save my filters". An
// earlier version kept its own smaller record that left out the Needs
// Review sub-chips, so refreshing while "Revision Received" was selected
// quietly widened the list to both sub-statuses - the sub-chips are rebuilt
// unchecked, and nothing put them back. One representation, used by both
// paths, is what stops that class of gap reappearing.
function captureFilterState(){
  if (!document.querySelector(".f-cat")) return null;
  return currentFilterSnapshot();
}

// Re-apply captured selections to the freshly rebuilt controls. Anything
// that no longer exists in the new data (a reviewer who left, a category
// with no permits today) is skipped rather than filtering to nothing.
function restoreFilterState(state){
  if (!state) return;
  applySavedFilters(state);
}

function renderAll(data){
  var recordUi=captureRecordUi();
  STATE.permits = Array.from(data.permits.values());
  STATE.byId = data.permits;
  STATE.historic = data.historic || null;
  STATE.reports = data.reports || {};
  STATE.today = new Date();
  STATE.today.setHours(0,0,0,0);
  STATE.landReadiness = new Map();
  STATE.permits.forEach(function(p){ if (p.has_lu) STATE.landReadiness.set(p.record_id, landUseReadiness(p)); });
  STATE.taskCacheDay=STATE.today.getTime();
  STATE.tasks = new Map();
  STATE.permits.forEach(function(p){
    var tracks = {};
    Object.keys(REVIEW_TRACKS).forEach(function(track){ tracks[track] = reviewTasks(p, track); });
    STATE.tasks.set(p.record_id, tracks);
  });
  STATE.workTaskCache=new WeakMap();
  STATE.workQualityCache=new WeakMap();
  _appliedView = null;
  _fitCache = {};               // new rows: column widths must be measured again

  var timestamps = Object.keys(data.reports || {}).map(function(id){ return data.reports[id].at; }).filter(Boolean);
  var loadedAt = timestamps.length ? new Date(Math.max.apply(null, timestamps.map(function(d){ return d.getTime(); }))) : new Date();
  var genTime = loadedAt.toLocaleString("en-US", {
    month: "long", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
    timeZone: "America/Chicago"
  });
  STATE.loadedText = "Loaded " + genTime + " CT";
  updateLoadedMeta(reviewType());

  var savedFilters = captureFilterState();
  buildSummaryCards();
  buildReviewerOptions();
  if (savedFilters) {
    restoreFilterState(savedFilters);      // a refresh keeps current choices
  } else {
    applySavedFilters(readSavedFilters()); // first load opens on saved view
  }
  renderRecordList();
  restoreRecordUi(recordUi,false);
  hideStatusOverlay();
  apply(); // run initial filter/sort/highlight pass
  restoreRecordUi(recordUi,true);
  if (drawerIsOpen()) { fillDrawer(); markDrawerRow(_drawer.id, true); }   // new data under an open drawer
}

// What a category should be CALLED for the review type currently selected.
// The stored value never changes - it keys AGE_THRESHOLDS, STAGE_OWNER and
// saved filter snapshots - but "Approved, awaiting the other review" is
// clearer when it names which review is actually outstanding.
// Which permits belong to a section: those with a review its views read. A
// permit with no review at all is the main report's, so Building Code Review's.
function permitInSection(p, section){
  var tracks = viewsInSection(section).map(function(t){ return t.track; });
  var any = Object.keys(REVIEW_TRACKS).filter(function(t){ var def=REVIEW_TRACKS[t];return trackPresent(p,t) && !(def.taskList && def.suppress && def.suppress(p)); });
  if (!any.length) return !p.has_lu && section === SECTIONS[0].id;
  return any.some(function(t){ return tracks.indexOf(t) >= 0; });
}

// "Loaded <time> CT · N permits": N counts the section on screen.
function updateLoadedMeta(rt){
  var metaEl = document.getElementById("genTimeMeta");
  if (!metaEl || !STATE.loadedText) return;
  var section = sectionOf(rt), view = reviewTypeDef(rt);
  var n = (STATE.permits || []).filter(function(p){ return permitInSection(p, section); }).length;
  var moduleNote = metaEl.getAttribute("data-module-note");
  metaEl.textContent = STATE.loadedText + " \u00b7 " + n + " " + (n === 1 ? (view.noun || "permits").replace(/s$/, "") : (view.noun || "permits")) +
    (moduleNote ? " \u00b7 " + moduleNote : "");
}

function categoryLabel(cat, rt){
  if (cat !== CAT_REV_DONE) return cat;
  // Each view names it (REVIEW_TYPES approvedLabel): Building's counterpart
  // is Zoning and vice versa; Sign lives on the zoning track; Historic is
  // its own approval with no "other review due".
  return reviewTypeDef(rt).approvedLabel;
}

// Review-type changes don't rebuild the sidebar or the cards, so refresh
// the labels in place whenever the filter pass runs.
function updateCategoryLabels(rt){
  var view = reviewTypeDef(rt);
  var noun = view.noun || "permits", singular = noun.replace(/s$/, "");
  document.getElementById("statusCountScope").textContent = "Counts show " + noun +
    " with matching tasks; a " + singular + " can appear in multiple statuses.";
  var blurbs = view.categoryBlurbs || CATEGORY_BLURB;
  document.querySelectorAll("[data-cat-label]").forEach(function(el){
    el.textContent = categoryLabel(el.getAttribute("data-cat-label"), rt);
  });
  document.querySelectorAll(".card[data-cat]").forEach(function(el){
    var cat = el.getAttribute("data-cat");
    el.title = blurbs[cat] || CATEGORY_BLURB[cat] || "";
    // A card that can never apply to this view (Land Use has no "Permit
    // Ready To Issue") is hidden rather than showing a permanent 0.
    el.classList.toggle("hidden", (view.hideCategories || []).indexOf(cat) >= 0);
  });
}

function buildSummaryCards(){
  var counts = countCategories(STATE.permits);
  var parts = [];
  for (var i = 0; i < CATEGORY_ORDER.length; i++) {
    var c = CATEGORY_ORDER[i];
    if (c === CAT_OTHER && (counts[c] || 0) === 0) continue;
    parts.push(
      '<label class="card" data-cat="' + esc(c) + '" title="' +
        esc((CATEGORY_BLURB[c] || "") + " \u2014 click to filter to this") + '">' +
        '<input type="checkbox" class="f-cat" value="' + esc(c) + '">' +
        '<span class="card-n" data-card-count="' + esc(c) + '">' + (counts[c] || 0) + '</span>' +
        '<span class="card-l" data-cat-label="' + esc(c) + '">' +
          esc(categoryLabel(c, reviewType())) + '</span>' +
      '</label>'
    );
  }
  document.getElementById("cardsArea").innerHTML = parts.join("");
  buildNeedsReviewSubChips();
}

// "Needs Review" covers two quite different situations - a plan a reviewer
// has been handed but not yet opened, and one where revisions have come
// back and are waiting to be looked at again. These sub-chips let staff
// separate the two. They only appear when the Needs Review chip is on,
// since they mean nothing otherwise.
var NEEDS_REVIEW_SUBS = [
  { value: SUB_UNDER,        label: "Assigned For Initial Review" },
  { value: SUB_REV_RECEIVED, label: "Revision Received" }
];

function buildNeedsReviewSubChips(){
  var box = document.getElementById("subChips");
  if (!box) return;
  box.innerHTML = NEEDS_REVIEW_SUBS.map(function(s){
    return '<label class="subchip">' +
      '<input type="checkbox" class="f-needsub" value="' + esc(s.value) + '">' +
      '<span class="subchip-n" data-subchip-count="' + esc(s.value) + '">0</span>' +
      '<span class="subchip-l">' + esc(s.label) + '</span>' +
    '</label>';
  }).join("");
}

// --- Saved filters -------------------------------------------------------
// One button in the header stores this person's usual view - review type,
// status categories, reviewers and their sub-statuses - so the dashboard
// opens on their own work instead of the full list. Saved per browser, so
// it never affects anyone else.
//
// The search box is deliberately NOT saved: it's a momentary lookup, not a
// standing preference, and restoring an old search term would look broken.
var SAVED_FILTERS_KEY = "permit-dash-saved-filters";
var VIEW_FILTERS_KEY = "permit-dash-view-filters";
var _viewFilters = {};
var _activeFilterView = null;
function savedViewMap(){
  try { var value = JSON.parse(localStorage.getItem(VIEW_FILTERS_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch (e) { return {}; }
}
function switchReviewType(){
  var next = reviewType(), previous = _activeFilterView;
  if (previous) { var snap = currentFilterSnapshot(); snap.rt = previous; _viewFilters[previous] = snap; }
  applySavedFilters(_viewFilters[next] || readSavedFilters(next) || {rt:next});
  apply();
}

// Browser storage can outlive a release or be edited independently of the UI.
// Treat it as input, never as a trusted selector or array of selections.
function normalizeSavedFilters(snap){
  if (!snap || typeof snap !== "object" || Array.isArray(snap)) return null;
  if (reviewTypeIds().indexOf(snap.rt) < 0) return null;
  function values(v, allowed){
    if (!Array.isArray(v)) return [];
    return v.filter(function(x, i){
      return typeof x === "string" && (!allowed || allowed.indexOf(x) >= 0) &&
        v.indexOf(x) === i;
    }).sort();
  }
  return { rt: snap.rt, cats: values(snap.cats, CATEGORY_ORDER),
    needSubs: values(snap.needSubs, [SUB_UNDER, SUB_REV_RECEIVED]),
    revs: values(snap.revs), groups: values(snap.groups),
    taskType: snap.rt === "lu" && typeof snap.taskType === "string" ? snap.taskType : "",
    preset: ["all", "mine", "unassigned", "overdue", "applicant"].concat(snap.rt === "lu" ? ["ready"] : []).indexOf(snap.preset) >= 0 ? snap.preset : "all" };
}

function readSavedFilters(rt){
  if (rt) {
    var perView = normalizeSavedFilters(savedViewMap()[rt]);
    if (perView && perView.rt === rt) return perView;
  }
  try {
    var raw = localStorage.getItem(SAVED_FILTERS_KEY);
    var snap = raw ? normalizeSavedFilters(JSON.parse(raw)) : null;
    if (raw && !snap) localStorage.removeItem(SAVED_FILTERS_KEY);
    return rt && snap && snap.rt !== rt ? null : snap;
  } catch (e) {
    try { localStorage.removeItem(SAVED_FILTERS_KEY); } catch (ignored) {}
    return null;
  }
}

function writeSavedFilters(obj){
  try {
    var views = savedViewMap(), rt = obj ? obj.rt : reviewType();
    if (obj) views[rt] = normalizeSavedFilters(obj); else delete views[rt];
    localStorage.setItem(VIEW_FILTERS_KEY, JSON.stringify(views));
    if (obj) localStorage.setItem(SAVED_FILTERS_KEY, JSON.stringify(obj));
    else { var last = readSavedFilters(); if (last && last.rt === rt) localStorage.removeItem(SAVED_FILTERS_KEY); }
  } catch (e) {}
}

// Snapshot of the filter controls, in a form that survives a data refresh.
function currentFilterSnapshot(){
  var snap = { rt: reviewType(), cats: [], needSubs: [], revs: [], groups: [], taskType: document.getElementById("landTaskType").value, preset: document.getElementById("queuePreset").value };
  document.querySelectorAll(".f-cat").forEach(function(e){
    if (e.checked) snap.cats.push(e.value);
  });
  document.querySelectorAll(".f-needsub").forEach(function(e){
    if (e.checked) snap.needSubs.push(e.value);
  });
  document.querySelectorAll(".f-rev").forEach(function(e){
    if (e.checked) snap.revs.push(e.value);
  });
  document.querySelectorAll(".f-hgrp").forEach(function(e){
    if (e.checked) snap.groups.push(e.value);
  });
  return snap;
}

function sameFilters(a, b){
  if (!a || !b) return false;
  return JSON.stringify(normalizeSavedFilters(a)) === JSON.stringify(normalizeSavedFilters(b));
}

// Put a saved snapshot back onto the controls. Anything that no longer
// exists (a reviewer who left, a category with no permits today) is
// skipped rather than filtering the view down to nothing.
function applySavedFilters(snap){
  snap = normalizeSavedFilters(snap);
  if (!snap) return false;
  var radio = document.querySelector('input[name=rt][value="' + snap.rt + '"]');
  if (radio) radio.checked = true;
  document.getElementById("queuePreset").value = snap.preset;
  restoreLandTaskType(snap.taskType);
  if (snap.cats) {
    document.querySelectorAll(".f-cat").forEach(function(e){
      e.checked = snap.cats.indexOf(e.value) >= 0;
    });
    // No guard needed for an empty set: with no chip selected the category
    // filter is simply off and every record shows.
  }
  document.querySelectorAll(".f-needsub").forEach(function(e){
    e.checked = (snap.needSubs || []).indexOf(e.value) >= 0;
  });
  // Independently loaded reports may not have supplied this person's name
  // yet. Retain the choice until that report arrives; a partial first render
  // must not silently widen a saved task/staff queue.
  var report = reviewTypeDef(snap.rt).report || "main";
  if ((STATE.reports || {})[report] && STATE.reports[report].loading) {
    (snap.revs || []).forEach(function(name){
      if (Array.prototype.some.call(document.querySelectorAll(".f-rev"), function(cb){ return cb.value === name; })) return;
      var label = document.createElement("label"); label.className = "revpill";
      label.setAttribute("data-sections", sectionOf(snap.rt));
      var input = document.createElement("input"); input.type = "checkbox"; input.className = "f-rev"; input.value = name;
      var text = document.createElement("span"); text.textContent = name + " (waiting for report)";
      label.appendChild(input); label.appendChild(text); document.getElementById("reviewerList").appendChild(label);
    });
  }
  document.querySelectorAll(".f-rev").forEach(function(cb){
    cb.checked = (snap.revs || []).indexOf(cb.value) >= 0;
  });
  document.querySelectorAll(".f-hgrp").forEach(function(cb){
    cb.checked = (snap.groups || []).indexOf(cb.value) >= 0;
  });
  return true;
}

// Keep the header button's label and state in step with what a click does.
function updateSaveFiltersBtn(){
  var btn = document.getElementById("saveFiltersBtn");
  if (!btn) return;
  var saved = readSavedFilters(reviewType());
  var label = btn.querySelector(".hdr-btn-label");
  var on = saved && sameFilters(saved, currentFilterSnapshot());
  btn.classList.toggle("is-on", !!saved);
  if (on) {
    if (label) label.textContent = "Filters saved";
    btn.title = "Click to clear the saved filters for this review view.";
    btn.setAttribute("aria-pressed", "true");
  } else {
    if (label) label.textContent = saved ? "Update saved" : "Save my filters";
    btn.title = saved
      ? "Replace your saved filters with the ones set now."
      : "Remember these filters so the dashboard opens on your own work " +
        "every time. Saved on this computer only.";
    btn.setAttribute("aria-pressed", "false");
  }
}

// The reviewer pills and "My review queue" names. Each name is tagged with
// the section(s) it has tasks in, so Building Code Review lists its own
// reviewers and Land Use Review its own (syncSectionPills shows one set).
function buildReviewerOptions(){
  var roster = buildReviewerRoster(STATE.permits);
  var mine = document.getElementById("myReviewer"), selected = mine.value;
  if (!selected) { try { selected = localStorage.getItem("permit-dash-my-reviewer") || ""; } catch (e) {} }
  mine.innerHTML = '<option value="">Choose your reviewer name</option>' + roster.reviewers.map(function(name){
    return '<option value="' + esc(name) + '" data-sections="' + esc(roster.sections[name].join(" ")) + '">' + esc(name) + '</option>';
  }).join("");
  mine.value = selected;
  var reviewers = roster.reviewers;
  var parts = [];
  for (var i = 0; i < reviewers.length; i++) {
    var r = reviewers[i];
    parts.push(
      '<label class="revpill" data-sections="' + esc(roster.sections[r].join(" ")) + '">' +
        '<input type="checkbox" class="f-rev" value="' + esc(r) + '">' +
        '<span>' + esc(r) + '</span>' +
      '</label>'
    );
  }
  document.getElementById("reviewerList").innerHTML = parts.join("");
  // Reviewer change handling is delegated (wired once in init()).
  buildGroupOptions();
  buildLandTaskOptions();
  if (_appliedView) syncSectionPills(_appliedView);
}

// Every view's group pills (Historic districts, Land Use departments), each
// tagged with its view; only the selected view's are shown.
function buildGroupOptions(){
  var box = document.getElementById("histGroupList");
  if (!box) return;
  var html = [];
  REVIEW_TYPES.forEach(function(view){
    var values = [];
    if (view.groupFilter) values = histGroupOptionValues();
    else if (view.taskGroup) {
      STATE.permits.forEach(function(p){
        tasksFor(p, view.track).forEach(function(t){
          var g = view.taskGroup(t);
          if (g && values.indexOf(g) < 0) values.push(g);
        });
      });
      values.sort();
    }
    values.forEach(function(g){
      html.push('<label class="revpill" data-view="' + esc(view.id) + '">' +
        '<input type="checkbox" class="f-hgrp" value="' + esc(g) + '">' +
        '<span>' + esc(g) + '</span></label>');
    });
  });
  box.innerHTML = html.join("");
}

// Show the pills and names that belong to the selected view's section.
function syncSectionPills(rt){
  var section = sectionOf(rt), view = reviewTypeDef(rt);
  document.getElementById("reviewerListLabel").textContent = rt === "lu" ? "Assigned staff (open tasks)" : "Reviewer";
  var inSection = function(el){
    var s = el.getAttribute("data-sections") || "";
    return !s || s.split(" ").indexOf(section) >= 0;
  };
  document.querySelectorAll("#reviewerList .revpill").forEach(function(label){
    label.classList.toggle("hidden", !inSection(label));
  });
  document.querySelectorAll("#myReviewer option[data-sections]").forEach(function(opt){
    opt.hidden = !inSection(opt);
  });
  document.querySelectorAll("#histGroupList .revpill").forEach(function(label){
    label.classList.toggle("hidden", label.getAttribute("data-view") !== rt);
  });
  var groupLabel = document.getElementById("histGroupLabel");
  if (groupLabel) groupLabel.textContent = view.groupLabel || "Group";
}

function countCategories(plist){
  var counts = {};
  for (var i = 0; i < CATEGORY_ORDER.length; i++) counts[CATEGORY_ORDER[i]] = 0;
  for (var j = 0; j < plist.length; j++) {
    var cats = permitCategories(plist[j]);
    for (var k = 0; k < cats.length; k++) counts[cats[k]] = (counts[cats[k]] || 0) + 1;
  }
  return counts;
}

function buildReviewerRoster(plist){
  var names = {};
  // Which sections show each track (Zoning is read by two views, one section).
  var trackSections = {};
  REVIEW_TYPES.forEach(function(t){
    var list = trackSections[t.track] = trackSections[t.track] || [];
    var s = t.section || SECTIONS[0].id;
    if (list.indexOf(s) < 0) list.push(s);
  });
  plist.forEach(function(p){ Object.keys(REVIEW_TRACKS).forEach(function(track){
    tasksFor(p, track).forEach(function(t){
      if (!t.rev) return;
      var list = names[t.rev] = names[t.rev] || [];
      (trackSections[track] || []).forEach(function(s){ if (list.indexOf(s) < 0) list.push(s); });
    });
  }); });
  Object.keys(names).forEach(function(n){ names[n].sort(); });
  return { reviewers: Object.keys(names).sort(), sections: names };
}

// ----------------------------------------------------------------------------
// Per-record HTML
// ----------------------------------------------------------------------------

function renderRecordList(){
  var rows = [];
  for (var i = 0; i < STATE.permits.length; i++) {
    rows.push(renderOneRecord(STATE.permits[i]));
  }
  document.getElementById("list").classList.toggle("large-report",STATE.permits.length>=CONFIG.WORK.LARGE_REPORT);
  document.getElementById("list").innerHTML = rows.join("");
  _tmplRt = null;               // new radios: the template choices must be synced again
  // Note: click handlers are delegated and wired ONCE in init() via
  // wireRecordHandlers(); they survive innerHTML replacement because they
  // live on #list and document, not on the per-record elements.
}

// ---------------------------------------------------------------------------
// One permit row. renderOneRecord() only COMPOSES the row; the pieces it is
// built from are separate so each can be read (and tested) on its own:
//   recordFilterState  - which tracks are active, and the filter attributes
//   recordAgeState     - the dates and ages shown and sorted on
//   renderPermitIdLink - the permit number, its Accela link and copy menu
//   renderContactBubble- the "Contact (n)" button and its panel
//   recordDataAttrs    - the data-* attributes the filters and sort read
// All of them return plain objects or strings; none touches the page.
// ---------------------------------------------------------------------------

// Which review tracks are active for a permit, and the values the filters
// read from it. No HTML.
function recordFilterState(p){
  var sign = isSignPermit(p.record_id);
  var pt = planTrack(p);
  var zt = zonTrack(p);
  var ht = histTrack(p);
  var planCat = pt[0], planSub = pt[1];
  var zonCat  = zt[0], zonSub  = zt[1];
  var histCat = ht[0], histSub = ht[1];
  var planActive = planCat !== null;
  var zonActive  = zonCat  !== null;

  // Whether each track is active enough to show and to be filtered on.
  // A ready permit counts as having an active track even when the underlying
  // review status is "Not Required". Plan track also honours prefix
  // suppression (ZON / BLDCRZ / BLDRRZ never have a Building Code review).
  var hasPlanActive = p.has_plan && (planActive || p.ready) && !suppressesPlanTrack(p.record_id);
  var hasZonActive  = p.has_zon  && (zonActive  || p.ready);
  // The Historic task is independent of "Permit Issuance": it is active
  // exactly when its own status says so.
  var hasHistActive = p.has_hist && histCat !== null;
  var hasLandActive = p.has_land && landTrack(p)[0] !== null;
  var hasHldActive  = p.has_hld  && hldTrack(p)[0]  !== null;

  // Data-attribute values for filtering.
  // For a ready ("Permit Issuance") permit, the track's underlying status is
  // usually "Not Required" (inactive), but the permit must still appear under
  // its review type filtered as "Permit Ready To Issue". So whenever the track
  // is active, its filter category is CAT_READY - we must NOT leave it empty,
  // or the record would be filtered out of every category view.
  var planCatFilter, zonCatFilter, planSubFilter, zonSubFilter;
  if (p.ready) {
    planCatFilter = hasPlanActive ? CAT_READY : "";
    zonCatFilter  = hasZonActive  ? CAT_READY : "";
    planSubFilter = "";
    zonSubFilter  = "";
  } else {
    planCatFilter = planCat || "";
    zonCatFilter  = zonCat  || "";
    planSubFilter = planSub || "";
    zonSubFilter  = zonSub  || "";
  }

  return {
    sign: sign,
    planCat: planCat, planSub: planSub,
    zonCat: zonCat, zonSub: zonSub,
    histCat: histCat, histSub: histSub,
    hasPlanActive: hasPlanActive, hasZonActive: hasZonActive,
    hasHistActive: hasHistActive,
    planCatFilter: planCatFilter, zonCatFilter: zonCatFilter,
    planSubFilter: planSubFilter, zonSubFilter: zonSubFilter,
    histCatFilter: histCat || "", histSubFilter: histSub || "",
    planReviewer: planActive ? clean(p.plan_reviewer) : "",
    zonReviewer:  zonActive  ? clean(p.zon_reviewer)  : "",
    hasLandActive: hasLandActive, hasHldActive: hasHldActive,
    // The primary task's reviewer drives the metrics; every active task's
    // reviewer counts for the reviewer filter.
    histReviewer: hasHistActive ? clean(histPrimaryFields(p).reviewer) : "",
    histReviewers: hasHistActive ? histReviewersFor(p) : [],
    histGroups: hasHistActive ? histGroupsFor(p) : []
  };
}

// The dates shown on a row and the ages derived from them, as of
// STATE.today. No HTML: the *Txt values are PLAIN TEXT, escaped exactly once,
// when recordDataAttrs() writes them into attributes. (Escaping here too
// showed a literal "&amp;" in the header of a row whose raw date text
// contained an ampersand.)
function recordAgeState(p){
  var intakeDays = daysBetween(p.intake_date, STATE.today);
  var intakeTxt  = p.intake_date ? fmtDate(p.intake_date) : p.intake_raw;
  var planDays   = daysBetween(p.plan_status_date, STATE.today);
  var planSTxt   = p.plan_status_date ? fmtDate(p.plan_status_date) : "";
  var zonDays    = daysBetween(p.zon_status_date, STATE.today);
  var zonSTxt    = p.zon_status_date ? fmtDate(p.zon_status_date) : "";
  // Age counts from INTAKE, not the status date, while a permit is still
  // waiting for someone to start on it - both before it is assigned and
  // after it is assigned but before any review work has happened. Being
  // handed to a reviewer isn't progress the applicant can see, so the
  // clock must not reset when the status moves from blank to "Assigned
  // For Review". Once a real review action lands (revisions requested,
  // revision received, approved) the status date takes over.
  var planWait   = countFromIntake(p.plan_status);
  var zonWait    = countFromIntake(p.zon_status);
  // Historic follows the same rule. (The report carries no date for when the
  // historic task became active, so intake is the best start until a
  // reviewer acts; then the status date takes over.)
  var histTasks  = histTaskList(p, intakeDays);   // each open task, for the metrics
  var hp         = histPrimaryFields(p);      // the task that most needs attention
  var histDays   = daysBetween(hp.date, STATE.today);
  var histSTxt   = hp.date ? fmtDate(hp.date) : "";
  var histWait   = countFromIntake(hp.status);
  return {
    intakeDays: intakeDays, intakeTxt: intakeTxt,
    planDays: planDays, planSTxt: planSTxt, planWait: planWait,
    zonDays: zonDays, zonSTxt: zonSTxt, zonWait: zonWait,
    histDays: histDays, histSTxt: histSTxt, histWait: histWait,
    histTasks: histTasks
  };
}

// The permit number: a link into Accela when one can be built, plain text
// otherwise, plus the small "copy permit number" menu.
function renderPermitIdLink(p){
  // Accela link (exact when IDs are available, search otherwise, none if
  // both are unavailable).
  var accela = accelaLinkFor(p);
  return '<span class="pid-wrap">' +
    (accela.url
      // Accela's classic portlets keep one "current record" in the
      // server-side session, shared by every tab in the browser.
      // Opening a new tab per permit makes those tabs compete for
      // that single slot, which is what produced the reported
      // behaviour: the first click landing on the home screen,
      // the same link working on a second click, and a different
      // permit then showing the previous one. There must only ever
      // be one Accela tab.
      //
      // target="accelaRecord" rel="noopener" did NOT achieve that:
      // noopener makes the browser ignore the window name and open
      // a fresh tab every time, which is the multiple-tab problem
      // again. openAccela() below reuses one window explicitly and
      // severs the opener itself; this href stays for middle-click,
      // "copy link", and the no-JavaScript case.
      ? '<a class="pid" href="' + esc(accela.url) + '" target="_blank"' +
          ' rel="noopener"' +
          ' title="Open this record in Accela (also copies the permit number)">' +
          esc(p.record_id) +
        '</a>'
      : '<span class="pid pid-nolink" tabindex="0" title="No Accela link available for this record">' +
          esc(p.record_id) + '</span>') +
    '<span class="pid-menu">' +
      '<button type="button" class="pid-copy">Copy Permit Number</button>' +
    '</span>' +
  '</span>';
}

// The "Contact (n)" button and the panel it opens.
function renderContactBubble(p, contacts, designers){

  var contactCount = contacts.length + designers.length;
  var panelId = esc("contacts-" + encodeURIComponent(p.record_id));
  return '<div class="cbubble">' +
      '<button class="cbtn" type="button" aria-controls="' + panelId + '" aria-label="Show contact details for ' + esc(p.record_id) + '" aria-expanded="false">' +
        'Contact (' + contactCount + ') ▾' +
      '</button>' +
      '<div id="' + panelId + '" class="cpanel hidden" role="region" aria-label="Contact information">' +

      '</div>' +
    '</div>';
}

function hydrateContactPanel(panel){
  if (panel.getAttribute("data-hydrated") === "1") return;
  var p = STATE.byId.get(panel.closest(".rec").getAttribute("data-record-id"));
  if (!p) return;
  panel.innerHTML = renderContactPanel(p, Object.values(p.contacts), Object.values(p.designers)) +
    '<button class="emailsel" type="button">Generate Template</button>';
  panel.setAttribute("data-hydrated", "1");
  syncTemplateChoices(reviewType(), true);
}

// The data-* attributes on a row, which the filters, sort and search read.
// `f` is recordFilterState(p), `a` is recordAgeState(p).
function recordDataAttrs(p, f, a, searchBlob){
  return ' data-record-id="' + esc(p.record_id) + '"' +
    ' data-sign="' + (f.sign ? "1" : "0") + '"' +
    ' data-hasplan="' + (f.hasPlanActive ? "1" : "0") + '"' +
    ' data-haszon="' + (f.hasZonActive ? "1" : "0") + '"' +
    ' data-hashist="' + (f.hasHistActive ? "1" : "0") + '"' +
    ' data-plan-cat="' + esc(f.planCatFilter) + '"' +
    ' data-zon-cat="' + esc(f.zonCatFilter) + '"' +
    ' data-plan-sub="' + esc(f.planSubFilter) + '"' +
    ' data-zon-sub="' + esc(f.zonSubFilter) + '"' +
    ' data-hist-cat="' + esc(f.histCatFilter) + '"' +
    ' data-hist-sub="' + esc(f.histSubFilter) + '"' +
    ' data-hist-rev="' + esc(f.histReviewer) + '"' +
    // Only when there are some, so rows without Historic groups render as before.
    (f.histGroups.length ? ' data-hist-groups="' + esc(f.histGroups.join("|")) + '"' : '') +
    (f.histReviewers.length ? ' data-hist-revs="' + esc(f.histReviewers.join("|")) + '"' : '') +
    // Only when a permit has two open Historic tasks: then the metrics count
    // each under its own reviewer (REVIEW_TRACKS tasksAttr).
    (a.histTasks && a.histTasks.length > 1 ? ' data-hist-tasks="' + esc(JSON.stringify(a.histTasks)) + '"' : '') +
    ' data-plan-rev="' + esc(f.planReviewer) + '"' +
    ' data-zon-rev="' + esc(f.zonReviewer) + '"' +
    ' data-age="' + (a.intakeDays != null ? a.intakeDays : "") + '"' +
    ' data-intake-days="' + (a.intakeDays != null ? a.intakeDays : "") + '"' +
    ' data-intake-txt="' + esc(a.intakeTxt) + '"' +
    ' data-plan-days="' + (a.planDays != null ? a.planDays : "") + '"' +
    ' data-plan-stxt="' + esc(a.planSTxt) + '"' +
    ' data-plan-waiting="' + (a.planWait ? "1" : "0") + '"' +
    ' data-zon-days="' + (a.zonDays != null ? a.zonDays : "") + '"' +
    ' data-zon-stxt="' + esc(a.zonSTxt) + '"' +
    ' data-zon-waiting="' + (a.zonWait ? "1" : "0") + '"' +
    ' data-hist-days="' + (a.histDays != null ? a.histDays : "") + '"' +
    ' data-hist-stxt="' + esc(a.histSTxt) + '"' +
    ' data-hist-waiting="' + (a.histWait ? "1" : "0") + '"' +
    ' data-search="' + esc(searchBlob) + '"' + extraTrackAttrs(p);
}

function renderOneRecord(p){
  var f = recordFilterState(p);
  var ages = recordAgeState(p);

  var contacts  = Object.values(p.contacts);
  var designers = Object.values(p.designers);

  var trackBlocks = renderReviewBlocks(p);
  var multiple = Object.keys(REVIEW_TRACKS).some(function(track){ return tasksFor(p, track).length > 1; });
  var longComments = Object.keys(REVIEW_TRACKS).some(function(track){ return tasksFor(p, track).some(function(t){ return t.comments.length > 160; }); });
  var taskListId = "tasks-" + encodeURIComponent(p.record_id);
  var taskSummary = multiple ? '<div class="task-summary hidden"><span class="task-summary-text"></span>' +
    '<button type="button" class="tasks-toggle" aria-expanded="false" aria-controls="' + esc(taskListId) + '">Show all tasks</button></div>' : "";
  // The district / landmark bubbles in the header. Shown only on a view with
  // groupFilter (CSS keys on #list[data-groups]).
  var groupBadges = f.histGroups.map(function(g){
    return '<span class="badge hist-grp">' + esc(g) + '</span>';
  }).join("");

  var taskBadge = p.ready ? '<span class="badge task">Permit Issuance</span>' : "";
  var signBadge = f.sign  ? '<span class="badge sign">SIGN</span>'           : "";

  var balPill = renderBalancePill(p.balance_due);

  var searchBlob = buildSearchBlob(p, contacts, designers);

  var addrHtml = p.address ? esc(p.address) : "No address";
  var descHtml = p.description ? esc(p.description) : "";

  return (
    '<div class="rec"' + recordDataAttrs(p, f, ages, searchBlob) + ((multiple || longComments) ? ' data-adaptive-tasks="1"' : '') + '>' +
      '<div class="rec-top" aria-label="Permit ' + esc(p.record_id) + '">' +
        '<div class="rec-left">' +
          renderPermitIdLink(p) +
          '<button class="addr copyable" type="button" title="Click to copy address"' +
            ' data-copy="' + esc(p.address || "") + '">' + addrHtml + '</button>' +
          '<span class="rec-desc">' + descHtml + '</span>' +
        '</div>' +
        '<div class="rec-right">' +
          groupBadges + signBadge + taskBadge + landUseReadyHtml(p, false) + balPill + renderContactBubble(p, contacts, designers) +
          '<button class="drawer-btn" type="button" aria-haspopup="dialog" aria-controls="drawer" aria-expanded="false"' +
            ' aria-label="Full details for ' + esc(p.record_id) + '">Full details</button>' +
          '<span class="rec-date"></span>' +
          '<button class="age" type="button" title="Click to toggle sort by age" aria-live="polite"></button>' +
        '</div>' +
      '</div>' +
      '<div class="rec-body">' +
        taskSummary + '<div class="tracks"' + (multiple ? ' id="' + esc(taskListId) + '"' : '') + '>' + trackBlocks + '</div>' +
      '</div>' +
    '</div>'
  );
}

// dept: the department a task is assigned to (Land Use), shown after the
// person. The track's reviewerLabel / emptyStatus (REVIEW_TRACKS) name the
// person and a task with no status yet.
function renderTrackBlock(p, trkType, label, has, reviewer, status, sdateTxt, comments, cat, sub, variant, lead, dept){
  if (!has) return "";
  var def = REVIEW_TRACKS[trkType] || {};
  // "Permit Issuance" hides a review that never started; that is about the
  // Building/Zoning pair, not the independent Historic task.
  if ((REVIEW_TRACKS[trkType] || {}).readyOverride && p.ready && !status.trim()) return "";
  if (cat === null && status.trim()) return "";

  // Everything sits on ONE row: review type, reviewer, status, status date.
  // The intake date is deliberately left out - the record header already
  // carries it, and repeating it here cost a line on every permit.
  // Comments, when there are any, get a second row of their own.
  var revTxt = clean(reviewer) || "Waiting To Be Assigned";
  // No status recorded yet means the application has been taken in but no
  // review has started - say so, rather than showing an empty dash.
  // Building statuses get their staff names (statusDisplay); a land use task
  // shows Accela's own wording.
  var stTxt  = (def.taskList ? clean(status) : statusDisplay(status)) || def.emptyStatus || "Application In Line";

  // Easter egg: celebration styling on the Building Code Review track only,
  // when the permit's intake date lands on a date in CONFIG.CELEBRATIONS.
  // Purely cosmetic - filtering, sorting, counts and search are untouched.
  var theme = (trkType === "plan") ? celebrationFor(p.intake_date) : "";
  var bday = theme ? (" bday bday-" + theme) : "";

  var parts = [
    '<div class="track t-' + trkType + (variant ? ' t-' + trkType + '-' + variant : '') + (lead ? ' is-lead' : '') + bday + ' hidden" data-trk="' + trkType +
      '" data-label="' + esc(label) + '"' + (variant ? ' data-task-id="' + esc(variant) + '"' : '') + '>',
    '<div class="trk-r">',
      '<span class="trk-h">' + esc(label) +
        (lead ? ' <span class="lead-tag" title="This task decides the ' + (def.taskList ? 'record' : 'permit') + '\u2019s status, age and queue">Most urgent</span>' : '') +
        '</span>',
      '<span class="kv"><b>' + esc(def.reviewerLabel || "Reviewer") + ':</b> ' +
        (clean(reviewer) ? esc(revTxt)
                         : '<span class="kv-none">' + esc(revTxt) + '</span>') +
        (dept ? ' <span class="kv-dept">(' + esc(dept) + ')</span>' : '') +
        '</span>',
      '<span class="kv"><b>Status:</b> ' + esc(stTxt) + '</span>',
      // The status date is hidden on the review being viewed - the record
      // header already shows it on the right - and visible on the other
      // review, where nothing else reports it.
      '<span class="kv trk-date"><b>Status date:</b> ' +
        (sdateTxt ? esc(sdateTxt) : '<span class="kv-none">\u2014</span>') +
        '</span>',
    '</div>'
  ];
  if (comments) parts.push(comments.length > 160
    ? '<details class="task-comments"><summary>Comments</summary><div class="trk-c">' + esc(comments) + '</div></details>'
    : '<div class="trk-c">' + esc(comments) + '</div>');
  parts.push('</div>');
  return parts.join("");
}

// nameSuffix keeps the drawer's template radios (75-drawer.js) a separate
// group from the same permit's row panel.
function renderContactPanel(p, contacts, designers, nameSuffix){
  var bits = [];
  // Building permits carry a contractor and a designer; a land use record
  // its applicant and responsible party (p.contact_labels).
  var labels = p.contact_labels || { contacts: "Contractor", designers: "Designer" };
  if (contacts.length) {
    bits.push('<div class="csection">' + esc(labels.contacts) + '</div>');
    for (var i = 0; i < contacts.length; i++) bits.push(renderOneContact(contacts[i], p.record_id));
  }
  if (designers.length) {
    bits.push('<div class="csection">' + esc(labels.designers) + '</div>');
    for (var j = 0; j < designers.length; j++) bits.push(renderOneContact(designers[j], p.record_id));
  }
  if (!bits.length) bits.push('<div class="contact muted">No contact on file</div>');

  // Email template selector
  bits.push(
    '<div class="tmpl-section">' +
      '<button type="button" class="tmpl-toggle" aria-expanded="false">Email templates \u25BE</button>' +
      '<div class="tmpl-body">'
  );
  var firstUsable = defaultTemplate();
  for (var t = 0; t < EMAIL_TEMPLATES.length; t++) {
    var tmpl = EMAIL_TEMPLATES[t];
    // A scoped template (the Historic one) is built only into records it can
    // apply to, and shown only on its view (see syncTemplateChoices).
    if (!templateOfferedFor(tmpl, p)) continue;
    // An unfinished template stays visible but disabled, so it is obvious
    // the option exists and is not ready, rather than appearing to have
    // been removed.
    bits.push(
      '<label class="tmpl-opt' + (tmpl.unavailable ? ' is-disabled' : '') + '"' +
      (tmpl.scope ? ' data-scope="' + esc(tmpl.scope) + '"' : '') +
      (tmpl.unavailable ? ' title="' + esc(tmpl.unavailable) + '"' : '') + '>' +
      '<input type="radio" name="tmpl-' + esc(p.record_id + (nameSuffix || "")) + '" value="' + esc(tmpl.id) + '"' +
      (tmpl.scope ? ' data-scope="' + esc(tmpl.scope) + '"' : '') +
      (tmpl.unavailable ? ' disabled' : '') +
      (firstUsable && tmpl.id === firstUsable.id ? ' checked' : '') + '> ' +
      esc(tmpl.label) +
      (tmpl.unavailable ? ' <span class="tmpl-na">(' + esc(tmpl.unavailable) + ')</span>' : '') +
      '</label>'
    );
  }
  bits.push('</div></div>');
  return bits.join("");
}

// One "email" field in the report can hold several addresses separated by
// ; or , (live data: "A@example.com; B@example.net"), and can also hold
// something that is not an address at all ("JWdesignshvac.com", no @).
// Split them out and keep only plausible ones, de-duplicated.
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function splitEmails(raw){
  var out = [], seen = {};
  String(raw || "").split(/[;,]/).forEach(function(one){
    var addr = one.trim();
    if (!EMAIL_RE.test(addr)) return;
    var key = addr.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(addr);
  });
  return out;
}

// Build the href for a click-to-email link.
//
// esc() makes a value safe as HTML, which is not the same as safe as a URL.
// A contact field reading "person@example.com?bcc=someone@example.net"
// passes through HTML escaping untouched (the &amp; is decoded back by the
// parser), and the mail client then honours the parameter - adding a
// recipient nobody chose. Validate, then percent-encode each address, the
// same treatment the template path already gives them. "@" is left literal
// because several Outlook builds fail to parse %40.
function mailtoHref(rawEmail){
  var addrs = splitEmails(rawEmail);
  if (!addrs.length) return "";
  return "mailto:" + addrs.map(function(a){
    return encodeURIComponent(a).replace(/%40/g, "@");
  }).join(CONFIG.EMAIL_SEPARATOR);
}

// The first template a user is allowed to choose. Unfinished templates are
// disabled, so the default selection has to skip them.
function defaultTemplate(rt){
  var scope = templateScopeFor(rt || REVIEW_TYPES[0].id);
  for (var i = 0; i < EMAIL_TEMPLATES.length; i++) {
    if (!EMAIL_TEMPLATES[i].unavailable && templateScope(EMAIL_TEMPLATES[i]) === scope) {
      return EMAIL_TEMPLATES[i];
    }
  }
  return null;
}

function renderOneContact(triple, recordId){
  var name = triple[0], phone = triple[1], email = triple[2];
  var bits = ['<div class="contact">'];
  if (name)  bits.push('<div class="cn">' + esc(name) + '</div>');
  if (phone) bits.push(renderPhoneButton(phone));
  if (email) {
    var href = mailtoHref(email);
    bits.push(
      '<label class="cemail">' +
        '<input type="checkbox" class="pick" data-email="' + esc(email) + '"> ' +
        (href
          ? '<a href="' + esc(href) + '">' + esc(email) + '</a>'
          : '<span class="cemail-bad" title="Not a usable email address">' +
              esc(email) + '</span>') +
      '</label>'
    );
  }
  bits.push('</div>');
  return bits.join("");
}

function renderPhoneButton(phone){
  var digits = phoneDialDigits(phone);
  if (digits.length === 11 && digits.charAt(0) === "1") digits = digits.slice(1);
  // 7 to 15 digits is a plausible phone number (the international maximum is
  // 15). Anything else - "1", "12345", a pasted web address - cannot be
  // dialled, so show it as plain text instead of a button that copies junk.
  if (digits.length < 7 || digits.length > 15) {
    return '<div class="cp">' + esc(phone) + '</div>';
  }
  var dialStr = digits.length === 10 ? CONFIG.PHONE_DIAL_PREFIX + digits : digits;
  var ext = phoneExtension(phone);
  return (
    '<button class="cp" type="button" data-dial="' + esc(dialStr) + '"' +
    ' title="Click to copy ' + esc(dialStr) + ' for dialing' +
    (ext ? ' (extension ' + esc(ext) + ' is not included)' : '') + '">' + esc(phone) + '</button>'
  );
}

function renderBalancePill(balRaw){
  var formatted = formatBalance(balRaw);
  if (!formatted) return "";
  return (
    '<button class="balance copyable" type="button" title="Click to copy balance"' +
    ' data-copy="' + esc(formatted) + '"' +
    ' aria-label="Balance due ' + esc(formatted) + ', click to copy">' + esc(formatted) + '</button>'
  );
}

function buildSearchBlob(p, contacts, designers){
  var parts = [p.record_id, p.address, p.description, p.plan_reviewer, p.zon_reviewer,
               p.plan_status, p.zon_status, p.task];
  // Historic fields only when there are some, so a permit with no Historic
  // review searches (and renders) exactly as it did before that view existed.
  [p.hist_reviewer, p.hist_status, p.hist_district, p.hist_designation,
   p.hist_tasks, p.land_reviewer, p.land_status, p.lu_type, p.lu_record_status].forEach(function(v){ if (v) parts.push(v); });
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    tasksFor(p, track).forEach(function(task){
      if (["plan", "zon", "hist"].indexOf(track) < 0) parts.push(task.label, task.rev, task.status, task.dept || "", task.actionBy || "");
      var def=REVIEW_TRACKS[track] || {};
      parts.push(def.taskList ? task.status : statusDisplay(task.status));
      if(!task.rev) parts.push("Waiting To Be Assigned");
      if(!clean(task.status)) parts.push(def.emptyStatus || "Application In Line");
      if (task.comments) parts.push(task.comments);
    });
  });
  var bucket = function(list){
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c[0]) parts.push(c[0]);
      if (c[1]) {
        parts.push(c[1]);
        var d = phoneDigits(c[1]);
        if (d && d !== c[1]) parts.push(d);
      }
      if (c[2]) parts.push(c[2]);
    }
  };
  bucket(contacts); bucket(designers);
  return parts.join(" ").toLowerCase();
}

