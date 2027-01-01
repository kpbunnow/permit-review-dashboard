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
  if (!barOne(".f-cat")) return null;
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
  // Refactoring plan R4 (7.11): each step of a redraw is timed on its own
  // (PERF.phases; Support details and tools/perf_baseline.cjs read it).
  var phase = perfPhases();
  var recordUi = captureRecordUi();
  // Every merged record is kept (STATE.records, by identity: F1); the lists
  // show what the views' selectors pick (viewRecords), so a record kept only
  // for its lifecycle facts is never added to a review list (F6).
  // One display name per person on every record (6.34), before anything
  // reads a name. A re-render of the same data keeps its index.
  if (!data.staffNames) data.staffNames = combineStaffNames(data.permits);
  else STAFF = data.staffNames;
  // My work's chosen name, saved under another spelling, is the same person.
  if (typeof WORK !== "undefined" && WORK && WORK.person) WORK.person = staffName(WORK.person);
  phase("names");
  STATE.records = Array.from(data.permits.values());
  var selected = selectViewRecords(STATE.records, new Date());
  STATE.permits = selected.records;
  STATE.viewSelections = selected.selections;
  STATE.viewSelectionUniverse = new Set(STATE.records);
  STATE.viewMembership = viewMembershipIndex(selected.selections);
  STATE.byId = data.permits;
  STATE.historic = data.historic || null;
  STATE.reports = data.reports || {};
  STATE.onlineBlocked = onlineScopeBlocked(STATE.reports, new Date());
  STATE.certificateCurrent = certificateDataCurrent(STATE.reports, new Date());
  STATE.evidenceKey = issuanceEvidenceKey();
  STATE.today = new Date();
  STATE.today.setHours(0,0,0,0);
  STATE.landReadiness = new Map();
  STATE.permits.forEach(function(p){ if (p.has_lu) STATE.landReadiness.set(p.record_id, landUseReadiness(p)); });
  // Filter choices belong to one snapshot (36-record-facts.js).
  STATE.lineTasks = new Map();
  STATE.recordFacts = new Map();   // rows' filter and age state (recordFacts)
  STATE.rowAges = new Map();       // rows' sort values (rowSort)
  STATE.recordRanks = null;        // record numbers in order (tieOrder)
  STATE.taskCacheDay = STATE.today.getTime();
  STATE.tasks = new Map();
  forgetViewTasks();                // the last view's task copies belong to the old snapshot
  STATE.permits.forEach(function(p){
    if (p.cof_item) setCertificateVerdict(p.cof_item, STATE.certificateCurrent, identityConflict(p));
    if (p.isd_item) issuedItemForDay(p.isd_item, STATE.today);   // a page kept open past midnight
    var tracks = {};
    Object.keys(REVIEW_TRACKS).forEach(function(track){ tracks[track] = reviewTasks(p, track); });
    STATE.tasks.set(p.record_id, tracks);
  });
  STATE.workTaskCache = new WeakMap();
  STATE.workQualityCache = new WeakMap();
  _appliedView = null;
  phase("facts");

  refreshLoadedTime(data);

  var savedFilters = captureFilterState();
  buildSummaryCards();
  buildReviewerOptions();
  if (savedFilters) {
    restoreFilterState(savedFilters);      // a refresh keeps current choices
  } else {
    applySavedFilters(readSavedFilters()); // first load opens on saved view
  }
  phase("controls");
  renderRecordList();
  phase("rows");
  tagReviewerViews();
  restoreRecordUi(recordUi, false);
  hideStatusOverlay();
  apply({ restoreLimit: recordUi.limit }); // same view keeps its opened batches
  phase("filter");
  restoreRecordUi(recordUi, true);
  if (drawerIsOpen()) { fillDrawer(); if (!_drawer.temp) markDrawerRow(_drawer.id, true); }   // new data under an open drawer
  phase("restore");
}

// Which permits belong to a section: those with a review its views read. A
// permit with no review at all is the main report's, so Building Code Review's.
function permitInSection(p, section){
  var views = viewsInSection(section);
  var any = Object.keys(REVIEW_TRACKS).filter(function(t){
    var def = REVIEW_TRACKS[t];
    return trackPresent(p, t) && !(def.taskList && def.suppress && def.suppress(p));
  });
  if (!any.length) return !p.has_lu && recordHome(p) === section;
  return any.some(function(t){ return views.some(function(v){ return v.track === t && selectorAllowsRecord(p, v); }); });
}

// "Loaded <time> CT". It carried a total too, of the section in one view and of
// the view in another (86, then 138), beside the list's own count: dropped
// after the user test of December 2026.
var _loadedMetaHtml = null;
function refreshLoadedTime(data){
  var timestamps = Object.keys(data.reports || {}).map(function(id){ return data.reports[id].at; }).filter(Boolean);
  var loadedAt = timestamps.length ? new Date(Math.max.apply(null, timestamps.map(function(d){ return d.getTime(); }))) : new Date();
  STATE.loadedAt = loadedAt;
  STATE.loadedText = reportLoadedText(loadedAt);
  updateLoadedMeta(reviewType());
}

function reportLoadedText(loadedAt, full){
  var zone = {timeZone: "America/Chicago"};
  if (!full && loadedAt.toLocaleDateString("en-US", zone) === new Date().toLocaleDateString("en-US", zone))
    return "Loaded " + loadedAt.toLocaleTimeString("en-US", {hour:"numeric", minute:"2-digit", timeZone:zone.timeZone}) + " CT";
  var genTime = loadedAt.toLocaleString("en-US", {
    month: "long", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
    timeZone: "America/Chicago"
  });
  return "Loaded " + genTime + " CT";
}

function updateLoadedMeta(rt){
  var metaEl = document.getElementById("genTimeMeta");
  if (!metaEl || !STATE.loadedText) return;
  var view = reviewTypeDef(rt);
  var moduleNote = metaEl.getAttribute("data-module-note");
  var stamp = view.loadedText ? ((STATE.reports || {})[view.report || "main"] || {}).at : STATE.loadedAt;
  metaEl.title = stamp ? reportLoadedText(stamp, true) : "";
  var loaded = stamp ? reportLoadedText(stamp) : STATE.loadedText;
  // A view whose report says more about itself (Site Plan: its scope).
  if (view.loadedText) loaded = view.loadedText((STATE.reports || {})[view.report || "main"]);
  // On its first load the yellow flag says that the report is coming.
  if (view.loadedText && freshnessState((STATE.reports || {})[view.report || "main"], new Date()) === "loading") loaded = "";
  var parts = [esc(loaded), esc(moduleNote || "")];
  var html = parts.filter(Boolean).join(" \u00b7 ");
  // A printout is read on another day, so it has the whole date.
  if (stamp && loaded) html = '<span class="screen-only">' + html + '</span><span class="print-only">' +
    [esc(loaded.replace(reportLoadedText(stamp), reportLoadedText(stamp, true))), parts[1]].filter(Boolean).join(" \u00b7 ") + '</span>';
  if (html !== _loadedMetaHtml) { metaEl.innerHTML = html; _loadedMetaHtml = html; }
}

// What a category should be CALLED for the review type currently selected.
// The stored value never changes - it keys AGE_THRESHOLDS, STAGE_OWNER and
// saved filter snapshots - but "Approved, awaiting the other review" is
// clearer when it names which review is actually outstanding.
function categoryLabel(cat, rt){
  var names = reviewTypeDef(rt).categoryNames;
  if (names && names[cat]) return names[cat];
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
  document.getElementById("statusCountScope").textContent = (REVIEW_TRACKS[view.track] || {}).kind === "record"
    ? "Counts show distinct " + noun + "; each " + singular + " appears in one group."
    : "Counts show " + noun +
    " with matching tasks; a " + singular + " can appear in multiple statuses.";
  var blurbs = view.categoryBlurbs || CATEGORY_BLURB;
  barAll("[data-cat-label]").forEach(function(el){
    el.textContent = categoryLabel(el.getAttribute("data-cat-label"), rt);
  });
  barAll(".card[data-cat]").forEach(function(el){
    var cat = el.getAttribute("data-cat");
    el.title = blurbs[cat] || CATEGORY_BLURB[cat] || "";
    // A card that can never apply to this view (Site Plan has no "Permit
    // Ready To Issue") is hidden rather than showing a permanent 0.
    el.classList.toggle("hidden", (view.hideCategories || []).indexOf(cat) >= 0);
  });
}

function buildSummaryCards(){
  var counts = countCategories(STATE.permits);
  var parts = [];
  for (var i = 0; i < CATEGORY_ORDER.length; i++) {
    var c = CATEGORY_ORDER[i];
    // "Other" shows only while something is in it (recountCards); it is
    // always built since a view's own grouping (6.43 regroup) can fill it.
    parts.push(
      '<label class="card' + (c === CAT_OTHER && !(counts[c] || 0) ? ' card-empty' : '') + '" data-cat="' + esc(c) + '" title="' +
        esc((CATEGORY_BLURB[c] || "") + " \u2014 click to filter to this") + '">' +
        '<input type="checkbox" class="f-cat" value="' + esc(c) + '">' +
        '<span class="card-n" data-card-count="' + esc(c) + '">' + (counts[c] || 0) + '</span>' +
        '<span class="card-gap"> </span>' +   // read as "3 Waiting", not "3Waiting"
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
// separate the two, in the Show row (updateSubChips).
var NEEDS_REVIEW_SUBS = [
  { value: SUB_UNDER,        label: "Assigned For Initial Review" },
  { value: SUB_REV_RECEIVED, label: "Revision Received" }
];
// 7.73 (D-106): At Permit Issuance opens the same way in a view that sets
// issuanceSubs (Building Code since 7.74, D-107), into the answers the Online
// Permits cards give. Few of these permits wait on another building permit, so
// that choice (`quiet`) shows only while one does; Needs Professional likewise.
var ISSUANCE_SUBS = [
  { value: SUB_ISS_READY,   label: SUB_ISS_READY,   why: "Balance $0, every fee invoiced, no holds and nothing else open, in current data; a building permit also has a licensed professional. Confirm in Accela before issuing." },
  { value: SUB_ISS_BALANCE, label: SUB_ISS_BALANCE, why: "A balance is due and nothing else is in the way. Without current issuance data, only the balance is known." },
  { value: SUB_ISS_VERIFY,  label: SUB_ISS_VERIFY,  why: "Check fees, holds, open tasks or missing information. Point at the status of a row, or open Full Details, for the reason." },
  { value: SUB_ISS_BUILDING, label: SUB_ISS_BUILDING, quiet: true, why: "Linked in Accela to a building permit that is not issued. The row names it." },
  { value: SUB_ISS_PROFESSIONAL, label: SUB_ISS_PROFESSIONAL, quiet: true, why: "No licensed professional is listed on the record in Accela. Add one before issuing. A balance may be due as well; the row shows it." }
];
// The card a smaller choice belongs to, or "" for a value that is none.
function subChipCard(value){
  function has(list){ return list.some(function(s){ return s.value === value; }); }
  return has(NEEDS_REVIEW_SUBS) ? CAT_NEEDS_REV : has(ISSUANCE_SUBS) || isCertificateSub(value) ? CAT_READY : "";
}
function subChipLabel(value){
  var known = allSubChips().filter(function(s){ return s.value === value; })[0];
  if (known || value.indexOf(CERTIFICATE_SUB)) return known ? known.label : value;
  // A saved certificate status that no loaded permit has: Accela's words, else its value.
  var words = value.slice(CERTIFICATE_SUB.length), listed = certificateTaskStatus(words);
  return listed !== words ? listed : words.replace(/(^| )([a-z])/g, function(m){ return m.toUpperCase(); });
}
function allSubChips(){
  return NEEDS_REVIEW_SUBS.concat(ISSUANCE_SUBS, certificateSubs(STATE.permits));
}
// The choices a card opens into in this view, one test for every reader.
function subChipOpen(value, view, cats){
  var card = subChipCard(value);
  return cats.indexOf(card) >= 0 && subChipCards(view).indexOf(card) >= 0 && (card !== CAT_READY || isCertificateSub(value) === !!view.statusSubs);
}
// A task's smaller choice. Without issuance evidence its readiness is not
// verified, which is a permit to check.
function taskSubChip(t){ var sub = t.chip || t.sub; return sub === SUB_ISS_UNVERIFIED ? SUB_ISS_VERIFY : sub; }
// The cards that open into smaller choices in this view.
function subChipCards(view){
  var track = REVIEW_TRACKS[view.track] || {};
  if (view.statusSubs) return [CAT_READY];
  if (track.kind === "record" || track.reviewSubs === false) return [];   // these are review stages
  return [CAT_NEEDS_REV].concat(view.issuanceSubs ? [CAT_READY] : [])
    .filter(function(c){ return (view.hideCategories || []).indexOf(c) < 0; });
}

// 7.77 (maintainer, December 29, 2026: "I only want the subfilters at the
// bottom to reflect the initial selection from above"): the choices are a
// "Show" row under the cards, and it holds only what the selected card splits
// into (updateSubChips). With no such card selected there is no row. Until then
// (7.75, 7.76) it always held every choice, and one could select its own card.
function buildNeedsReviewSubChips(){
  var box = document.getElementById("subChips");
  if (!box) return;
  box.innerHTML = '<span class="queue-chips-l">Show</span>' + allSubChips().map(subChipHtml).join("");
}
function subChipHtml(s){
  return '<label class="subchip"' + (s.why ? ' title="' + esc(s.why) + '"' : '') + (s.quiet ? ' data-quiet="1"' : '') + '>' +
    '<input type="checkbox" class="f-needsub" value="' + esc(s.value) + '">' +
    '<span class="subchip-n" data-subchip-count="' + esc(s.value) + '">0</span>' +
    '<span class="subchip-l">' + esc(s.label) + '</span>' +
  '</label>';
}
// A saved certificate status that no permit has now, or whose list is still
// loading, keeps its choice: dropping it would widen the list to every status.
function keepSubChips(values){
  var box = document.getElementById("subChips");
  if (!box) return;
  values.forEach(function(v){
    if (!isCertificateSub(v) || Array.prototype.some.call(barAll(".f-needsub"), function(e){ return e.value === v; })) return;
    box.insertAdjacentHTML("beforeend", subChipHtml({value: v, label: subChipLabel(v), quiet: true}));
  });
}

// The reviewer pills and "My review queue" names. Each name is tagged with
// the section(s) it has tasks in, so Building Code Review lists its own
// reviewers and Site Plan Review its own (syncSectionPills shows one set).
function buildReviewerOptions(){
  var roster = buildReviewerRoster(STATE.permits);
  var mine = document.getElementById("myReviewer"), selected = mine.value;
  if (!selected) { try { selected = localStorage.getItem("permit-dash-my-reviewer") || ""; } catch (e) {} }
  selected = staffName(selected);
  mine.innerHTML = '<option value="">Choose Your Reviewer Name</option>' + roster.reviewers.map(function(name){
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
  buildLandTaskOptions(reviewType());
  if (_appliedView) syncSectionPills(_appliedView);
}

// Which views each reviewer name returns something in (6.45, staff request:
// a name that lists nothing in this view is not offered here). Read from the
// complete model with the filter's own rules (inReviewType, the view's tasks,
// taskStaff, open tasks where the view counts only those), so a name shown
// is a name that matches. Tags each pill and "my name" option with
// data-views; syncSectionPills shows the selected view's.
function tagReviewerViews(){
  var views = {}, rows = new Map();
  REVIEW_TYPES.forEach(function(v){
    var selected = STATE.viewSelections && STATE.viewSelections.get(v.selector || "review");
    (selected || STATE.permits).forEach(function(p){
      var tracks = (STATE.tasks.get(p.record_id) || {});
      if (!rows.has(p)) rows.set(p, permitMembershipRow(p));
      var row = rows.get(p);
      if (!inReviewType(row, v.id) || !viewRecordOpen(v, p)) return;
      (tracks[v.track] || []).forEach(function(t){
        if (v.taskTypeFilter && !trackTaskOpen(v.track, t)) return;
        var who = taskStaff(t);
        if (!who) return;
        var seen = views[who] = views[who] || {};
        seen[v.id] = true;
      });
    });
  });
  var tag = function(el, name){ el.setAttribute("data-views", Object.keys(views[name] || {}).join(" ")); };
  document.querySelectorAll("#reviewerList .revpill").forEach(function(label){
    var box = label.querySelector(".f-rev");
    if (box && !/\(waiting for report\)$/.test(label.textContent)) tag(label, box.value);
  });
  document.querySelectorAll("#myReviewer option[data-sections]").forEach(function(opt){ tag(opt, opt.value); });
  if (_appliedView) syncSectionPills(_appliedView);
}

// Every view's group pills (Historic districts, Site Plan departments), each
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
        if (view.online && (!p.has_itk || !permitInReviewType(p, view.id))) return;
        tasksFor(p, view.track).forEach(function(t){
          if (view.taskTypeFilter && !trackTaskOpen(view.track, t)) return;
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
  document.getElementById("reviewerListLabel").textContent = view.online ? "Staff" : view.taskTypeFilter ? "Assigned Staff (Open Tasks)" : "Reviewer";
  var inSection = function(el){
    // 6.45: by view once the rows have been read (tagReviewerViews).
    if (el.hasAttribute("data-views")) return el.getAttribute("data-views").split(" ").indexOf(rt) >= 0;
    var s = el.getAttribute("data-sections") || "";
    return !s || s.split(" ").indexOf(section) >= 0;
  };
  document.querySelectorAll("#reviewerList .revpill").forEach(function(label){
    label.classList.toggle("hidden", !inSection(label) && !(reviewTypeDef(rt).keepSavedChoices && label.querySelector(".f-rev:checked")));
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
  var names = Object.create(null);
  // Which sections show each track (Zoning is read by two views, one section).
  var trackSections = {};
  REVIEW_TYPES.forEach(function(t){
    var list = trackSections[t.track] = trackSections[t.track] || [];
    var s = t.section || SECTIONS[0].id;
    if (list.indexOf(s) < 0) list.push(s);
  });
  // Every name the Staff column shows (taskStaff), so a name on screen is a
  // name that filters (6.33). Names are already one per person
  // (combineStaffNames, 6.34).
  plist.forEach(function(p){ Object.keys(REVIEW_TRACKS).forEach(function(track){
    tasksFor(p, track).forEach(function(t){
      var who = taskStaff(t);
      if (!who) return;
      var list = names[who] = names[who] || [];
      (trackSections[track] || []).forEach(function(s){ if (list.indexOf(s) < 0) list.push(s); });
    });
  }); });
  Object.keys(names).forEach(function(n){ names[n].sort(); });
  return { reviewers: Object.keys(names).sort(), sections: names };
}

// ----------------------------------------------------------------------------
// Per-record HTML
// ----------------------------------------------------------------------------

// The list goes in a chunk at a time (6.19). One string for every record hit
// the browser's string limit (about 536 million characters; "Invalid string
// length") on the city PC once the full Assignments load (244,000 tasks) was
// in: the page kept the previous screen and said "Could not display the
// report". RECORD_CHUNK rows per string stays far below that limit.
var RECORD_CHUNK = 2000;
// 6.46 (speed): the rows of the open view's family only. A review view
// ("review") cannot list a permit that only the Issued permits views
// ("record") select, and the reverse, so those rows are not built: with the
// three-year issued list loaded, its 37,000 hidden rows made every review
// view slow. Moving between the families rebuilds the list (syncRowFamily).
var _rowFamily = null;
// 6.50: each record track is its own family ("record:isd", "record:itk"),
// so opening Online intake never builds the 37,000 issued rows, nor the
// reverse.
function viewFamily(rt){
  var track = reviewTypeDef(rt).track;
  return (REVIEW_TRACKS[track] || {}).kind === "record" ? "record:" + track : "review";
}
function permitsForFamily(family){
  var sel = STATE.viewSelections;
  if (!sel) return STATE.permits;
  var sets = [];
  REVIEW_TYPES.forEach(function(v){
    if (viewFamily(v.id) !== family) return;
    var set = sel.get(v.selector || "review");
    if (set && sets.indexOf(set) < 0) sets.push(set);
  });
  return STATE.permits.filter(function(p){ return sets.some(function(set){ return set.has(p); }); });
}
// Rebuild the rows when the open view is of the other family. Returns true
// when it did (the caller's filter pass then sees the new rows).
function syncRowFamily(rt){
  if (!STATE.permits || _rowFamily === null || viewFamily(rt) === _rowFamily) return false;
  var recordUi = captureRecordUi();
  renderRecordList(rt);
  restoreRecordUi(recordUi, false);
  return true;
}

function renderRecordList(rt){
  var list = document.getElementById("list");
  rt = rt || reviewType();
  _rowFamily = viewFamily(rt);
  var onlyTrack = _rowFamily === "review" ? null : trackFor(rt);
  var permits = permitsForFamily(_rowFamily);
  list.classList.toggle("large-report", permits.length >= CONFIG.WORK.LARGE_REPORT);
  // Each record's place in the family (parked rows are found by it).
  _rowOrder = new Map();
  permits.forEach(function(p, i){ _rowOrder.set(p.record_id, i); });
  // Parked rows (syncParkedRows): only a long placeholder list.
  var park = !!onlyTrack && permits.length >= (CONFIG.LIST_PARK_ROWS || Infinity);
  var shellKey = onlyTrack ? _rowFamily + "|" + onlyTrack + "|" + (park ? "park" : "page") : null;
  var reuse = shellKey && shellKey === _shellKey;
  _shellKey = shellKey;
  if (reuse) renderShellRowsKeeping(list, permits, onlyTrack, park);
  else {
    list.innerHTML = "";
    parkRows(null);
    forgetListRows();
    // Parked rows are built outside the page; capRows draws the first batch.
    var into = park ? document.createElement("div") : list, made = [];
    for (var start = 0; start < permits.length; start += RECORD_CHUNK) {
      var rows = [];
      for (var i = start; i < Math.min(start + RECORD_CHUNK, permits.length); i++) {
        rows.push(onlyTrack ? renderRecordPlaceholder(permits[i], onlyTrack) : renderOneRecord(permits[i]));
      }
      if (onlyTrack) made.push.apply(made, appendShellRows(into, rows, null));
      else list.insertAdjacentHTML("beforeend", rows.join(""));
    }
    if (park) parkRows(made);
  }
  forgetListRows();
  _rowsBuilt++;                 // new row elements: no earlier filter result applies to them
  _tmplRt = null;               // new radios: the template choices must be synced again
  // Note: click handlers are delegated and wired ONCE in init() via
  // wireRecordHandlers(); they survive innerHTML replacement because they
  // live on #list and document, not on the per-record elements.
}

// IPERF (7.33): a redraw of a placeholder list (Issued permits and other
// record views) keeps every row element whose placeholder would be exactly
// what it was built from, instead of making all of them again. On a refresh
// of 50,000 Issued permits, parsing and styling the new rows was about
// 0.6 s, though nearly every placeholder was unchanged. Only a row still a
// placeholder is kept (a drawn row is redrawn from the new data); a kept row
// forgets its dates and layout, so both are worked out again from the new
// snapshot like a new row's. Which placeholder built a row is remembered as
// one 52-bit number made from two hashes of its HTML and its length, in a
// WeakMap, never the HTML itself (that would hold tens of megabytes; a
// string fingerprint held 3.5 MB for 50,000 rows). A changed placeholder
// replaces its row in place; a new record's row is added and a gone record's
// removed. The sort then orders every row by age and, on a tie, by its
// date and record number (sortByAge), so the order is what a fresh list gives.
var _shellPrints = new WeakMap(), _shellKey = null, _rowOrder = new Map();
function shellPrint(html){
  var a = 0x811c9dc5 ^ html.length, b = 0x01000193 ^ Math.imul(html.length, 0x9e3779b1);
  for (var i = 0; i < html.length; i++) {
    var c = html.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 2246822519) ^ (b >>> 15);
  }
  // 32 bits of one hash and 20 of the other: exact in a double.
  return (a >>> 0) * 1048576 + (b >>> 12);
}
// Parse placeholders and append them (before `before`, or at the end),
// remembering what built each. Returns the new elements in order.
function appendShellRows(list, htmls, before){
  var template = document.createElement("template");
  template.innerHTML = htmls.join("");
  var made = Array.prototype.slice.call(template.content.children);
  made.forEach(function(el, i){ _shellPrints.set(el, shellPrint(htmls[i])); });
  list.insertBefore(template.content, before || null);
  return made;
}
function renderShellRowsKeeping(list, permits, onlyTrack, park){
  var old = new Map();
  listRows().forEach(function(r){ old.set(r.getAttribute("data-record-id"), r); });
  // `next` is the new list in permit order, for parked rows (the page then
  // holds whichever of them capRows draws).
  var changed = [], added = [], next = [];
  permits.forEach(function(p){
    var html = renderRecordPlaceholder(p, onlyTrack), el = old.get(p.record_id);
    if (el) old.delete(p.record_id);
    if (el && el.classList.contains("rec-shell") && _shellPrints.get(el) === shellPrint(html)) {
      el._datesKey = null; el._layoutTrack = null;
      next.push(el);
      return;
    }
    var item = {el: el, html: html, at: next.length};
    next.push(null);
    (el ? changed : added).push(item);
  });
  // Records the new snapshot no longer lists.
  old.forEach(function(el){ el.remove(); });
  var holder = document.createElement("div");
  for (var start = 0; start < changed.length; start += RECORD_CHUNK) {
    var part = changed.slice(start, start + RECORD_CHUNK);
    var made = appendShellRows(holder, part.map(function(c){ return c.html; }), null);
    part.forEach(function(c, i){
      // A row in the page is swapped where it stands; a parked one has no
      // place in the page, so dropping it is enough.
      if (c.el.parentNode === list) c.el.replaceWith(made[i]); else c.el.remove();
      next[c.at] = made[i];
    });
  }
  for (var at = 0; at < added.length; at += RECORD_CHUNK) {
    var some = added.slice(at, at + RECORD_CHUNK);
    var built = appendShellRows(park ? holder : list, some.map(function(c){ return c.html; }), null);
    some.forEach(function(c, i){ next[c.at] = built[i]; });
  }
  if (park) parkRows(next);
}

// Keep filter/search/sort evidence for every record, without constructing
// thousands of invisible contact, task and detail controls. A drawn row
// uses the unchanged full renderer; its outer element/identity stays put.
function renderRecordPlaceholder(p, onlyTrack){
  var facts = recordFacts(p);
  return '<div class="rec rec-shell"' + recordDataAttrs(p, facts.f, facts.a, onlyTrack) + '></div>';
}
function hydrateRecordRow(row){
  if (!row.classList.contains("rec-shell")) return false;
  var p = STATE.byId.get(row.getAttribute("data-record-id"));
  if (!p) return false;
  var template = document.createElement("template");
  template.innerHTML = renderOneRecord(p);
  var full = template.content.firstElementChild;
  // Move the parsed nodes once. Serializing and reparsing each opened
  // row costs a second HTML pass on every batch and on print.
  row.replaceChildren.apply(row, Array.from(full.childNodes));
  if (full.hasAttribute("data-adaptive-tasks")) row.setAttribute("data-adaptive-tasks", "1");
  row.classList.remove("rec-shell");
  row._highlightKey = null;  // print may have discarded a marked body
  row._layoutTrack = null; row._datesKey = null;
  return true;
}

// ---------------------------------------------------------------------------
// One permit row. renderOneRecord() only COMPOSES the row; the pieces it is
// built from are separate so each can be read (and tested) on its own:
//   recordFilterState  - which tracks are active, and the filter attributes
//   recordAgeState     - the dates and ages shown and sorted on
//   renderPermitIdLink - the permit number and its Accela link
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
  // review status is "Not Required", except where another view lists the
  // permit (reviewSetAside, D-32 to D-37). Plan track also honours prefix
  // suppression (ZON / BLDCRZ / BLDRRZ never have a Building Code review).
  var hasPlanActive = p.has_plan && (planActive || p.ready) && !suppressesPlanTrack(p.record_id) && !reviewSetAside(p, "plan");
  var hasZonActive  = p.has_zon  && (zonActive  || p.ready) && !reviewSetAside(p, "zon");
  // The Historic task is independent of "Permit Issuance": it is active
  // exactly when its own status says so.
  var hasHistActive = p.has_hist && histCat !== null;
  var hasLandActive = p.has_land && landTrack(p)[0] !== null;
  var hasHldActive  = p.has_hld  && hldTrack(p)[0]  !== null;

  // Data-attribute values for filtering.
  // For a ready ("Permit Issuance") permit, the track's underlying status can
  // be "Not Required" (inactive), but the permit must still appear under
  // its review type filtered as "Permit Ready To Issue". So whenever the track
  // is active, its filter category is CAT_READY - we must NOT leave it empty,
  // or the record would be filtered out of every category view.
  var planFilter = readyAwareFilter(p, hasPlanActive, planCat, planSub);
  var zonFilter  = readyAwareFilter(p, hasZonActive, zonCat, zonSub);

  return {
    sign: sign,
    planCat: planCat, planSub: planSub,
    zonCat: zonCat, zonSub: zonSub,
    histCat: histCat, histSub: histSub,
    hasPlanActive: hasPlanActive, hasZonActive: hasZonActive,
    hasHistActive: hasHistActive,
    planCatFilter: planFilter.cat, zonCatFilter: zonFilter.cat,
    planSubFilter: planFilter.sub, zonSubFilter: zonFilter.sub,
    histCatFilter: histCat || "", histSubFilter: histSub || "",
    // The person each row shows (A3): the current assignee when the live
    // task list reports one, otherwise the last person who acted.
    planReviewer: planActive ? taskAssignment(p, "plan", "plan").name : "",
    zonReviewer:  zonActive  ? taskAssignment(p, "zon", "zon").name  : "",
    hasLandActive: hasLandActive, hasHldActive: hasHldActive,
    // The primary task's reviewer drives the metrics; every active task's
    // reviewer counts for the reviewer filter.
    histReviewer: hasHistActive ? clean(histPrimaryFields(p).reviewer) : "",
    histReviewers: hasHistActive ? histReviewersFor(p) : [],
    histGroups: hasHistActive ? histGroupsFor(p) : []
  };
}

// A track's filter category and sub-status. A permit at Permit Issuance files
// every active track under that card (see the comment in recordFilterState),
// with the issuance evidence's verdict as the sub-status (roadmap R1, 5.79).
function readyAwareFilter(p, active, cat, sub){
  if (p.ready) return { cat: active ? CAT_READY : "", sub: active ? issuanceVerdict(p).sub : "" };
  return { cat: cat || "", sub: sub || "" };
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
// otherwise. It copies nothing and has no menu (D-51, maintainer request,
// December 22, 2026: the links work now, and the copying was in the way).
function renderPermitIdLink(p){
  // The one Accela route CONFIG.ACCELA.MODE selects (accelaLinkFor); plain
  // text when no link can be built.
  var accela = accelaLinkFor(p);
  return '<span class="pid-wrap">' +
    (accela.url
      // Earlier wrong-record incidents motivated a single-tab policy (#124).
      // Browser policy can refuse reuse after an isolated tab navigates, so
      // openAccela() now falls back to a fresh isolated tab when necessary.
      // Keep a real href and noopener for copy-link, native browser modifier
      // clicks and the no-JavaScript case. Every view uses this shared builder;
      // Full details uses the same accelaLinkFor and delegated open handler.
      ? '<a class="pid" href="' + esc(accela.url) + '" target="_blank"' +
          ' rel="noopener"' +
          ' title="Open this record in Accela">' +
          esc(p.record_id) +
        '</a>'
      : '<span class="pid pid-nolink" tabindex="0" title="No Accela link available for this record">' +
          esc(p.record_id) + '</span>') +
  '</span>';
}

// A permit number wherever else one is shown (My work & team, Search all
// views, a certificate's related permits, ...): the same Accela link, or the
// plain number when Accela's key for it is not known (maintainer, December 27,
// 2026: every permit number should open its record). `p` is the record, or
// just its number and key; without it, the loaded record of that number.
function permitNumberHtml(id, p){
  p = p || (STATE.byId && STATE.byId.get(id));
  return p && accelaLinkFor(p).url ? renderPermitIdLink(p) : esc(id);
}

// A related permit's number, opening it in Accela, unless the permit is loaded
// too and a source gives it another key: never open what may be the wrong one.
function relatedPermitLinkHtml(l){
  var p = STATE.byId && STATE.byId.get(l.id);
  if (p && (identityConflict(p) || [p.accela_id1, p.accela_id2, p.accela_id3].some(function(part, i){ return part && part !== l.key[i]; }))) return esc(l.id);
  return permitNumberHtml(l.id, {record_id: l.id, accela_id1: l.key[0], accela_id2: l.key[1], accela_id3: l.key[2]});
}

// Text staff typed in Accela (a comment, a description), escaped, with each
// record number of a loaded record as its link. A number that is not loaded
// stays text: Accela opens a record by its key, which only a source reports.
// A longer number ("...-00007-A") is another record's.
var RECORD_NUMBER_PATTERN = /\b[A-Z]{3,8}-\d{4}-\d{3,7}(?!-?\w)/gi;
// `known`: related permits whose key the record's own answer gives, by number.
function linkedTextHtml(text, ownId, known){
  text = String(text == null ? "" : text);
  var out = "", at = 0;
  text.replace(RECORD_NUMBER_PATTERN, function(found, offset){
    var related = known && Object.prototype.hasOwnProperty.call(known, found.toUpperCase()) ? known[found.toUpperCase()] : null;
    var p = STATE.byId && STATE.byId.get(found.toUpperCase());
    if (related) {
      out += esc(text.slice(at, offset)) + relatedPermitLinkHtml(related);
      at = offset + found.length;
      return found;
    }
    if (!p || p.record_id === ownId || !accelaLinkFor(p).url) return found;
    out += esc(text.slice(at, offset)) + renderPermitIdLink(p);
    at = offset + found.length;
    return found;
  });
  return out + esc(text.slice(at));
}

// The data-* attributes on a row, which the filters and the stylesheet read.
// `f` is recordFilterState(p), `a` is recordAgeState(p). The search text is
// not among them (7.11): it is the record's (recordSearchText).
function recordDataAttrs(p, f, a, onlyTrack){
  return ' data-record-id="' + esc(p.record_id) + '"' +
    ' data-sign="' + (f.sign ? "1" : "0") + '"' +
    // Only when there are some, so rows without Historic groups render as before.
    (f.histGroups.length ? ' data-hist-groups="' + esc(f.histGroups.join("|")) + '"' : '') +
    (f.histReviewers.length ? ' data-hist-revs="' + esc(f.histReviewers.join("|")) + '"' : '') +
    // Only when a permit has two open Historic tasks: then the metrics count
    // each under its own reviewer (REVIEW_TRACKS tasksAttr).
    (a.histTasks && a.histTasks.length > 1 ? ' data-hist-tasks="' + esc(JSON.stringify(a.histTasks)) + '"' : '') +
    ' data-age="' + (a.intakeDays != null ? a.intakeDays : "") + '"' +
    (p.from_task_list ? ' data-task-start="1"' : '') +
    ' data-intake-days="' + (a.intakeDays != null ? a.intakeDays : "") + '"' +
    ' data-intake-txt="' + esc(a.intakeTxt) + '"' +
    trackAttrs(p, f, a, onlyTrack) + recordViewAttrs(p);
}

function renderOneRecord(p){
  var facts = recordFacts(p);
  var f = facts.f;
  var ages = facts.a;

  var contacts  = Object.values(p.contacts);
  var designers = Object.values(p.designers);

  var trackBlocks = renderReviewBlocks(p);
  var multiple = Object.keys(REVIEW_TRACKS).some(function(track){ return tasksFor(p, track).length > 1; });
  var longComments = Object.keys(REVIEW_TRACKS).some(function(track){ return tasksFor(p, track).some(function(t){ return t.comments.length > 160; }); });
  // The district / landmark bubbles in the header. Shown only on a view with
  // groupFilter (CSS keys on #list[data-groups]).
  var groupBadges = f.histGroups.map(function(g){
    return '<span class="badge hist-grp" title="' + esc(g) + '">' + esc(g) + '</span>';
  }).join("");


  // The record's own stage and balance, in the status column when the view
  // has no task line for this record. Otherwise each task carries a copy
  // beside its status and the stylesheet shows the one on the line (6.23).
  var at = issuanceRowStatus(p);
  var issHtml = at ? '<span class="rec-iss">' + issuancePillHtml(null, at) + issuanceAsideHtml(p, at).replace(/^<span class="rec-iss">|<\/span>$/g, "") + '</span>' : recordIssHtml(p);
  // Small tags that belong with the description (district, LM ready).
  var tags = groupBadges + landUseReadyHtml(p, false);

  // Addresses read in capitals everywhere (6.23, staff request), as Accela
  // and the city's maps write them; the copied text is left as reported.
  var addrHtml = p.address ? esc(p.address.toUpperCase()) : "No address";
  var descHtml = p.description ? esc(p.description) : "";

  // One line per record (6.15, staff-approved mockup): record, address,
  // description, then the view's task (person, status) placed beside the
  // Contact and Full details buttons, then date and days. The pieces stay in
  // their own containers (filters, search and tests read them there); the
  // stylesheet lays them on one grid shared by every row, so the columns
  // line up down the list. layoutTracks marks which task block is on the
  // line (.on-line); further tasks are short lines underneath.
  return (
    '<div class="rec"' + recordDataAttrs(p, f, ages) + ((multiple || longComments) ? ' data-adaptive-tasks="1"' : '') + '>' +
      '<div class="rec-top" role="group" aria-label="Permit ' + esc(p.record_id) + '">' +
        '<div class="rec-left">' +
          renderPermitIdLink(p) +
          '<button class="addr copyable" type="button" title="Click to copy address"' +
            ' data-copy="' + esc(p.address || "") + '">' + addrHtml + '</button>' +
          // Tags (district, Sign, LM ready) come right after the address and
          // before the description (6.16, staff request), on the same line.
          '<div class="rec-dcell">' + (tags ? '<span class="rec-tags">' + tags + '</span>' : '') +
            '<span class="rec-desc">' + descHtml + '</span></div>' +
          // Under the record number and address, where the line is free.
          siteApprovalTagHtml(p) +
        '</div>' +
        '<div class="rec-right">' +
          issHtml + renderContactBubble(p, contacts, designers) +
          // Opens the details window directly (6.20, staff request).
          '<button class="details-btn" type="button" aria-haspopup="dialog" aria-controls="drawer" aria-expanded="false"' +
            ' aria-label="Full Details for ' + esc(p.record_id) + '">Full Details</button>' +
          '<span class="rec-date"></span>' +
          '<button class="age" type="button" title="Click to toggle sort by age" aria-live="polite"></button>' +
        '</div>' +
      '</div>' +
      '<div class="rec-body">' +
        // Only the view's main task shows (or, under a filter, the tasks
        // it matched); every task is in Full details (6.21, staff request:
        // the "N tasks" line and "Show all" button repeated that window).
        '<div class="tracks">' + trackBlocks + '</div>' +
      '</div>' +
    '</div>'
  );
}

// A subtask's own name first: the line cuts long names off, and every open
// agency of a Site Plan read "LM Agency Verificatio\u2026" (staff walkthrough, 7.65).
function rowTaskName(label){
  var at = String(label || "").indexOf(" \u203a ");
  return at < 0 ? label : label.slice(at + 3) + " (" + label.slice(0, at) + ")";
}

// One review task as a row. `b` describes it: {track, label, has, reviewer,
// status, dateText, comments, cat, variant (task id when a track has
// several), lead (the task that decides the record's status), dept}.
// dept: the department a task is assigned to (Site Plan), shown after the
// person. The track's reviewerLabel / emptyStatus (REVIEW_TRACKS) name the
// person and a task with no status yet.
function renderTrackBlock(p, b){
  var def = REVIEW_TRACKS[b.track] || {}, status = b.status || "";
  if (!b.has) return "";
  // "Permit Issuance" hides a review that never started; that is about the
  // Building/Zoning pair, not the independent Historic task.
  if (def.readyOverride && p.ready && !status.trim()) return "";
  if (b.cat === null && status.trim()) return "";
  // A track may draw its own line in place of the plain comment (lineHtml;
  // Issued permits, 7.35). The comment itself stays the task's: search,
  // Copy list and drafts read it, not the screen.
  var at = def.readyOverride ? issuanceRowStatus(p) : null;
  var info = b.track === "iss" ? issuancePresentation(p, b, null, issuanceAmount(p)) : null;
  var verify = info && info.verify, owed = info ? renderBalancePill(info.amount) : "";
  var asked = info && info.asked;
  var iss = owed || asked ? '<span class="rec-iss">' + owed + (asked ? '<span class="iss-why">' + esc(asked) + '</span>' : "") + '</span>'
    : b.track === "iss" || b.track === "itk" || b.track === "cof" ? "" : at ? issuanceAsideHtml(p, at, b) : recordIssHtml(p);
  return trackOpenTag(p, b) + trackRowHtml(b, def, iss, at, b.track === "cof" ? certificateStatusTitle(p.cof_item) : "") +
    // Not "Balance due $355." under a row whose status already says it, nor what
    // to verify: that is the status's hover text (issuancePillHtml, 7.77).
    (def.lineHtml ? def.lineHtml(p, b) : trackCommentsHtml(owed || verify || b.sub === SUB_ISS_PROFESSIONAL ? "" : b.comments, b.track === "iss" || b.track === "itk" ? function(t){ return issuanceTextHtml(p, t); } : esc)) + '</div>';
}

// At Permit Issuance in a review view: the status Online Permits gives the
// permit (issuanceRowStatus), and beside it the amount due. What to verify is
// in the hover text and Full Details only (7.77, maintainer: "make the screen a
// little bit cleaner"); the other statuses keep their words.
function issuancePillHtml(b, at){
  return statusPillHtml(at.text, at.cat, at.sub, "iss",
    (b && clean(b.status) ? "Review status: " + taskStatusText(b.track, b.status, b.sub, b.recordStatus) + ". " : "") + at.title);
}
function issuanceAsideHtml(p, at, b){
  var info = issuancePresentation(p, b, at, issuanceAmount(p));
  var html = renderBalancePill(info.amount) + (info.verify ? [] : [at.why, info.review]).filter(Boolean).map(function(t){
    return '<span class="iss-why">' + issuanceTextHtml(p, t) + '</span>';
  }).join("");
  return html ? '<span class="rec-iss">' + html + '</span>' : "";
}

// The record's stage ("Permit Issuance") and balance due, or "" for neither.
// Views of an independent task (Historic, Site Plan) keep the stage tag: their
// status is that task's own.
// Staff asked for the balance on the same line as the status (6.23): it was
// on a second line under it. Which task is on the line is decided after
// rendering (markLineTask), so every task gets the pair and the stylesheet
// shows only the one on the line.
function recordIssHtml(p){
  var taskBadge = p.ready ? '<span class="badge task">Permit Issuance</span>' : "";
  var balPill = renderBalancePill(p.balance_due);
  // 6.32: the amount comes first, beside the status ("Balance due $355"),
  // instead of after the stage badge on a line of its own.
  return (taskBadge || balPill) ? '<span class="rec-iss">' + balPill + taskBadge + '</span>' : "";
}

function trackOpenTag(p, b){
  var trk = b.track, variant = b.variant;
  // Easter egg: celebration styling on the Building Code Review track only,
  // when the permit's intake date lands on a date in CONFIG.CELEBRATIONS.
  // Purely cosmetic - filtering, sorting, counts and search are untouched.
  var theme = (trk === "plan") ? celebrationFor(p.intake_date) : "";
  var bday = theme ? (" bday bday-" + theme) : "";
  return '<div class="track t-' + trk + (variant ? ' t-' + trk + '-' + variant : '') + (b.lead ? ' is-lead' : '') +
    bday + ' hidden" data-trk="' + trk + '" data-label="' + esc(b.label) + '"' +
    (variant ? ' data-task-id="' + esc(variant) + '"' : '') + '>';
}

// One task (6.15, staff-approved): the person's name only, then the status,
// with no "Last action by" / department words on the
// line; what they said stays in the hover text, for screen readers and in
// Full details. Nobody reported shows a dash. The task name leads only where
// a track can hold several tasks (namesTasks), since there it is what tells
// the lines apart. The task's own date and days are drawn only on a further
// task's short line; the task on the record's line uses the record's date
// and age columns (updateHeaderDates).
// 6.32 (staff request): with nobody assigned, the Staff column shows the
// last person who acted on the task (BLDNCP-2026-28169 showed a dash while
// Accela listed the reviewer who set "Assigned for Initial Review"). Only the
// text changes: queues, filters and Metrics still treat the task as
// unassigned, and the hover text says it is the last action.

// What to do next at Permit Issuance or Intake, for Full details. The rows had
// it as a column until 7.62: staff know it from the queue they opened.
function onlineAction(b){
  if (b.track === "iss") {
    if (b.sub === SUB_ISS_READY) return "Confirm in Accela";
    if (b.sub === SUB_ISS_BALANCE) return "Check payment";
    return b.nextAction || "Verify in Accela";
  }
  if (b.track !== "itk") return "";
  if (b.sub === INTAKE_LEFT_SUB) return "Verify open Intake task";
  if (b.sub === SUB_ISS_BUILDING) return "Wait for the building permit";
  if (b.sub === INTAKE_BUILT_SUB) return "Continue the intake";
  return intakeApplicantLate(b) ? FOLLOW_UP_ACTION : b.cat === CAT_ON_APPL ? "Check for applicant reply" : "Review application";
}

// The Staff column's words when no one is assigned, or "" where it says
// something else. The row, the search and Copy list read this one answer.
function noStaffText(track, rev, status, cat){
  if (rev) return "";
  if (!(REVIEW_TRACKS[track] || {}).assigneeOnly || cat === CAT_REV_DONE) return "";
  return status === "Check workflow flags" ? "Verify in Accela" : "Unassigned";
}

function trackRowHtml(b, def, iss, at, title){
  var who = trackWho(b, def);
  var stTxt = taskStatusText(b.track, b.status, b.sub, b.recordStatus);
  var nobody = noStaffText(b.track, b.reviewer, b.status, b.cat);
  if (nobody) who = {name: true, text: nobody, label: "Staff", title: b.track === "lu" ? who.title : "No assigned staff reported"};
  var named = trackNamesTasks(def, b.several);
  return '<div class="trk-r' + (named ? ' has-h' : '') + '">' +
    (named ? '<span class="trk-h" title="' + esc(b.label) + '">' + esc(rowTaskName(b.label)) + '</span>' : '') +
    '<span class="trk-st">' + (at ? issuancePillHtml(b, at) : statusPillHtml(stTxt, b.cat, b.sub, b.track, b.track === "iss" && (b.sub === SUB_ISS_VERIFY || b.sub === SUB_ISS_PROFESSIONAL) ? b.comments : title)) + (iss || '') + '</span>' +
    '<span class="trk-who" title="' + esc(who.title) + '">' +
      '<span class="visually-hidden">' + esc(who.label) + ': </span>' +
      (who.name ? '<span class="trk-name">' + esc(who.text) + '</span>'
                : '<span class="kv-none" aria-hidden="true">\u2014</span><span class="visually-hidden">' + esc(who.text) + '</span>') +
      '</span>' +
    (b.dateText ? '<span class="trk-date">' + esc(b.dateText) + '</span>' : '') +
    trackDaysHtml(b) +
  '</div>';
}

// The Staff column of a task line: the person (assignee, else the last
// person who acted), the text shown, the label read aloud and the hover text.
function trackWho(b, def){
  var assigned = clean(b.reviewer), actor = assigned ? "" : clean(b.lastActor);
  var name = assigned || actor, text = name || b.emptyReviewer || "Unassigned";
  var lastAction = !!actor || (name && b.reviewerLabel === "Last Action By");
  var label = lastAction ? "Last Action By" : (b.reviewerTitle || b.reviewerLabel || def.reviewerLabel || "Reviewer");
  var title = label + ": " + text + (b.dept ? " (" + b.dept + ")" : "") +
    (actor ? " \u2014 " + (b.emptyReviewer || "Unassigned").toLowerCase()
      : lastAction && b.reviewerTitle ? " \u2014 " + b.reviewerTitle.toLowerCase() : "");
  return {name: name, text: text, label: label, title: title};
}

// A further task line's own day count (the line on the record's row uses the
// record's age column instead). A bare number under the Days heading (6.21,
// staff request); the unit is in the hover text and read aloud.
function trackDaysHtml(b){
  var days = b.date ? daysBetween(b.date, STATE.today) : null;
  if (days === null || isNaN(days)) return '';
  var unit = ageUnit(days, b.track);
  return '<span class="trk-days' + (stageOwner(b.cat, b.sub || "", b.track) === "done" ? ' is-done' : '') +
    '" title="' + days + unit + '">' + days + '<span class="visually-hidden">' + unit + '</span></span>';
}

// Does a task line start with the task's name (REVIEW_TRACKS namesTasks)?
function trackNamesTasks(def, several){
  if (def.namesTasks === "several") return !!several;
  if (def.namesTasks !== undefined) return !!def.namesTasks;
  return !!def.taskList || (def.tasks || []).length > 1;
}

// A status as a coloured pill, toned by whose move it is (stageOwner): with
// the applicant amber, done or ready green, with the City the accent colour;
// staff must check something first, an amber outline; none of these, grey.
function statusPillHtml(text, cat, sub, track, title){
  var owner = stageOwner(cat, sub || "", track);
  var tone = owner === "applicant" ? "st-warn" : (owner === "done" || owner === "pickup") ? "st-ok" : owner === "other" ? "st-stage" : "st-city";
  if (track === "itk") tone = cat === CAT_ON_APPL ? "st-warn" : "st-city";
  if (REVIEW_TRACKS[track] && REVIEW_TRACKS[track].statusTone) tone = REVIEW_TRACKS[track].statusTone;
  if (sub === SUB_ISS_VERIFY || (track === "cof" && cat === CAT_OTHER)) tone = "st-check";
  // Green is ready: a certificate task that staff left at another status is not.
  if (track === "cof" && cat === CAT_READY && text !== "Ready To Issue") tone = "st-city";
  return '<span class="st-pill ' + tone + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</span>';
}

// Comments go on a quiet line under the task, with no label (6.15): just
// what the reviewer wrote. Long ones show their start and open in place.
function trackCommentsHtml(comments, html){
  if (!comments) return "";
  html = html || esc;
  return comments.length > 160
    ? '<details class="task-comments"><summary><span class="trk-c-short">' + html(comments.slice(0, 150).replace(/\s+\S*$/, "").replace(/[\s.,;:]+$/, "")) +
        '\u2026</span><span class="trk-c-more">more</span></summary><div class="trk-c">' + html(comments) + '</div></details>'
    : '<div class="trk-c">' + html(comments) + '</div>';
}

// The name says what the amount is; "Copied!" and "Could not copy" replace it
// while they show (flashLabel).
function renderBalancePill(balRaw){
  var formatted = formatBalance(balRaw);
  if (!formatted) return "";
  return (
    '<button class="balance copyable" type="button" title="Click to copy balance"' +
    ' aria-label="Balance ' + esc(formatted) + '" data-copy="' + esc(formatted) + '">' + esc(formatted) + '</button>'
  );
}

function buildSearchBlob(p, contacts, designers){
  var parts = [p.record_id, p.address, p.description, p.plan_reviewer, p.zon_reviewer,
               p.plan_status, p.zon_status, p.task];
  if (p.cof_item) parts.push(p.cof_item.coTask.status, certificateStatusText(p.cof_item.verdict));   // its card too: "ready to issue" finds a permit at In Process
  if (p.cof_item) p.cof_item.links.forEach(function(l){ parts.push(l.id, l.category, l.status, l.final); });
  // Historic fields only when there are some, so a permit with no Historic
  // review searches (and renders) exactly as it did before that view existed.
  [p.hist_reviewer, p.hist_status, p.hist_district, p.hist_designation,
   p.hist_tasks, p.land_reviewer, p.land_status, p.lu_type, p.lu_record_status].forEach(function(v){ if (v) parts.push(v); });
  // IPERF (7.33): the snapshot's task lists, looked up once per record
  // rather than once per track (tasksFor's own test, ten tracks a record).
  var cached = STATE.tasks && STATE.byId && STATE.byId.get(p.record_id) === p &&
    STATE.taskCacheDay === STATE.today.getTime() ? STATE.tasks.get(p.record_id) : null;
  Object.keys(REVIEW_TRACKS).forEach(function(track){
    var def = REVIEW_TRACKS[track] || {};
    (cached && cached[track] ? cached[track] : reviewTasks(p, track)).forEach(function(task){
      if (!def.searchInRecord) parts.push(task.label, task.rev, task.status, task.dept || "", task.actionBy || "");
      parts.push(def.taskList ? task.status : statusDisplay(task.status));
      if (!task.rev) parts.push("Not Yet Assigned", "Waiting To Be Assigned");   // the older wordings still find it; "unassigned" below
      // Site Plan only: a permit can be in Building Code and Online Permits at
      // once, so there "unassigned" would list some of the rows that say it,
      // and rows in the other view that do not. Their Queue list has the choice.
      if (track === "lu") parts.push(noStaffText(track, task.rev, task.status, task.cat));
      if (task.assignment !== "unknown" && task.rev) parts.push(task.rev);
      if (task.sub === SUB_LM_APPLICANT) parts.push(task.sub);   // the row's own words (D-138)
      if (track === "iss" || track === "itk") {
        parts.push(taskStatusText(track, task.status, task.sub, task.recordStatus), onlineAction(task));
      } else if (!clean(task.status)) parts.push(def.emptyStatus || "Application In Line");
      if (task.comments) parts.push(task.comments);
    });
  });
  // Site Plan: the row's own words and the building permit it names (7.63).
  if (p.has_lu) parts.push(landUseTagText(p));
  siteApprovedPermits(p).forEach(function(a){ parts.push("Plan approved here: " + a.id); });
  // Live task list (A3; Plan, Zoning and Historic tasks since 6.26):
  // assignees and task names find a permit too.
  (p.wf_tasks || []).forEach(function(t){
    [t.task, t.assignedTo, t.assignedDept].forEach(function(v){ if (v) parts.push(v); });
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
