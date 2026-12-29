// ============================================================================
// SAVED FILTERS — each view's filter choices: the snapshot of the controls,
// its validation, per-view memory while switching, and "Save my filters"
// (stored on this computer only). Applied by renderAll and switchReviewType.
// ============================================================================
//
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
var _activeQueuePreset = "all";
function savedViewMap(){
  try { var value = JSON.parse(localStorage.getItem(VIEW_FILTERS_KEY) || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    // Choices saved in a queue that is gone belong to the view that lists its
    // records now, unless that view has its own.
    Object.keys(RETIRED_VIEWS).forEach(function(old){
      var now = RETIRED_VIEWS[old];
      if (value[old] && !value[now]) value[now] = normalizeSavedFilters(value[old]);
      delete value[old];
    });
    return value;
  } catch (e) { return {}; }
}
function switchReviewType(){
  var next = reviewType(), previous = _activeFilterView;
  // A Queue change has already replaced the control's value. Remember the
  // queue from the last applied pass, not the destination the user just chose.
  if (previous) {
    var snap = currentFilterSnapshot();
    snap.rt = previous;
    snap.preset = _activeQueuePreset;
    _viewFilters[previous] = snap;
  }
  applySavedFilters(_viewFilters[next] || readSavedFilters(next) || {rt: next});
  apply();
}

// Browser storage can outlive a release or be edited independently of the UI.
// Treat it as input, never as a trusted selector or array of selections.
function normalizeSavedFilters(snap){
  if (!snap || typeof snap !== "object" || Array.isArray(snap)) return null;
  if (Object.prototype.hasOwnProperty.call(RETIRED_VIEWS, snap.rt)) snap = Object.assign({}, snap, {rt: RETIRED_VIEWS[snap.rt],
    preset: snap.preset === "online-unassigned" ? "unassigned" : "all"});
  if (reviewTypeIds().indexOf(snap.rt) < 0) return null;
  function values(v, allowed){
    if (!Array.isArray(v)) return [];
    return v.filter(function(x, i){
      return typeof x === "string" && (!allowed || allowed.indexOf(x) >= 0) &&
        v.indexOf(x) === i;
    }).sort();
  }
  var view = reviewTypeDef(snap.rt);
  var presets = view.queueOf ? (view.online ? ["online-unassigned"] : []) : !viewHasReviews(view) ? [] :
    ["mine", "unassigned", "applicant"].concat(view.readyQueue ? ["ready", "lmone", "lmcheck", "bpapproved", "bpunchecked"] : view.hideOverdue ? [] : ["overdue"]);
  var cats = values(snap.cats, CATEGORY_ORDER);
  return { rt: snap.rt, cats: cats,
    byChip: values(snap.byChip, cats),       // the cards that the Show row chose (chooseSubChip)
    needSubs: values(snap.needSubs, NEEDS_REVIEW_SUBS.concat(ISSUANCE_SUBS).map(function(s){ return s.value; })),
    revs: values(snap.revs), groups: values(snap.groups),
    taskType: reviewTypeDef(snap.rt).taskTypeFilter && typeof snap.taskType === "string" ? snap.taskType : "",
    // Never restore a hidden parent preset into a child queue.
    preset: presets.indexOf(snap.preset) >= 0 ? snap.preset : "all" };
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
  var snap = { rt: reviewType(), cats: [], byChip: [], needSubs: [], revs: [], groups: [], taskType: document.getElementById("landTaskType").value, preset: document.getElementById("queuePreset").value };
  barAll(".f-cat").forEach(function(e){
    if (e.checked) snap.cats.push(e.value);
    if (e.checked && e.hasAttribute("data-by-chip")) snap.byChip.push(e.value);
  });
  barAll(".f-needsub").forEach(function(e){
    if (e.checked) snap.needSubs.push(e.value);
  });
  barAll(".f-rev").forEach(function(e){
    if (e.checked) snap.revs.push(e.value);
  });
  barAll(".f-hgrp").forEach(function(e){
    if (e.checked) snap.groups.push(e.value);
  });
  return snap;
}

function sameFilters(a, b){
  if (!a || !b) return false;
  // How a card was chosen lists nothing else, so it is no unsaved change.
  function key(s){ return JSON.stringify(Object.assign({}, normalizeSavedFilters(s), {byChip: []})); }
  return key(a) === key(b);
}

// Put a saved snapshot back onto the controls. Anything that no longer
// exists (a reviewer who left, a category with no permits today) is
// skipped rather than filtering the view down to nothing.
function applySavedFilters(snap){
  snap = normalizeSavedFilters(snap);
  if (!snap) return false;
  var radio = barOne('input[name=rt][value="' + snap.rt + '"]');
  if (radio) radio.checked = true;
  document.getElementById("queuePreset").value = snap.preset;
  buildLandTaskOptions(snap.rt);       // that view's task types, then its choice
  restoreLandTaskType(snap.taskType);
  if (snap.cats) {
    barAll(".f-cat").forEach(function(e){
      e.checked = snap.cats.indexOf(e.value) >= 0;
      // Each view's own: a mark left from another view would let go of a card chosen by hand here.
      if (snap.byChip.indexOf(e.value) >= 0) e.setAttribute("data-by-chip", "1"); else e.removeAttribute("data-by-chip");
    });
    // No guard needed for an empty set: with no chip selected the category
    // filter is simply off and every record shows.
  }
  barAll(".f-needsub").forEach(function(e){
    e.checked = (snap.needSubs || []).indexOf(e.value) >= 0;
  });
  // Independently loaded reports may not have supplied this person's name
  // yet. Retain the choice until that report arrives; a partial first render
  // must not silently widen a saved task/staff queue.
  var report = reviewTypeDef(snap.rt).report || "main";
  var meta = (STATE.reports || {})[report];
  // Loading, or not asked for yet (another section's report, 5.71).
  var waiting = !meta || meta.loading || !meta.at;
  // A saved Site Plan choice must not widen to everybody when the last
  // matching task closes. Keep an explicit, removable zero-match selection.
  var keep = !!reviewTypeDef(snap.rt).keepSavedChoices;
  if (keep || (meta && (meta.loading || meta.requested === false))) {
    (snap.revs || []).forEach(function(name){
      if (keep) name = staffName(name);
      if (Array.prototype.some.call(barAll(".f-rev"), function(cb){ return cb.value === name; })) return;
      var label = document.createElement("label"); label.className = "revpill";
      label.setAttribute("data-sections", sectionOf(snap.rt));
      var input = document.createElement("input"); input.type = "checkbox"; input.className = "f-rev"; input.value = name;
      var text = document.createElement("span"); text.textContent = name + (waiting ? " (waiting for report)" : " (no open tasks)");
      label.appendChild(input); label.appendChild(text); document.getElementById("reviewerList").appendChild(label);
    });
  }
  // A name saved under another spelling of the person ("Terry", "Katherine
  // Mooney") selects the one name shown now (staffName, 6.34).
  var savedRevs = (snap.revs || []).map(function(n){ return staffName(n); });
  barAll(".f-rev").forEach(function(cb){
    cb.checked = savedRevs.indexOf(cb.value) >= 0 || (snap.revs || []).indexOf(cb.value) >= 0;
  });
  // A saved status must survive an early render while either report is
  // missing. Group options are rebuilt from eligible records on recovery.
  if (keep || (reviewTypeDef(snap.rt).keepGroupsWhileWaiting && (STATE.onlineBlocked || !meta || !meta.at))) {
    snap.groups.forEach(function(group){
      var list = document.getElementById("histGroupList");
      if (Array.prototype.some.call(list.querySelectorAll('[data-view="' + snap.rt + '"] input'), function(cb){ return cb.value === group; })) return;
      var pill = document.createElement("label"); pill.className = "revpill";
      pill.setAttribute("data-view", snap.rt);
      var cb = document.createElement("input"); cb.className = "f-hgrp"; cb.type = "checkbox"; cb.value = group;
      var name = document.createElement("span"); name.textContent = group + (keep && !waiting ? " (no open tasks)" : " (waiting for report)");
      pill.appendChild(cb); pill.appendChild(name); list.appendChild(pill);
    });
  }
  barAll(".f-hgrp").forEach(function(cb){
    cb.checked = cb.closest("label").getAttribute("data-view") === snap.rt && (snap.groups || []).indexOf(cb.value) >= 0;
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
    if (label) label.textContent = "Filters Saved";
    btn.title = "Click to clear the saved filters for this review view.";
    btn.setAttribute("aria-pressed", "true");
  } else {
    if (label) label.textContent = saved ? "Update Saved" : "Save My Filters";
    btn.title = saved
      ? "Replace your saved filters with the ones set now."
      : "Remember these filters so the dashboard opens on your own work " +
        "every time. Saved on this computer only.";
    btn.setAttribute("aria-pressed", "false");
  }
}
