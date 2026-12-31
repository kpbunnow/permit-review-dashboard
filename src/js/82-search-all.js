// ============================================================================
// SEARCH ALL VIEWS (IWF-D, 7.39): an opt-in answer to "where is this permit?"
// ============================================================================
// The search box narrows the open view, which is what staff want nearly all
// the time. Sometimes they need to know where a permit, an address or a
// contact is anywhere in the dashboard without opening every view in turn.
// The "All views" box beside the search adds a panel above the list: every
// loaded record that has all the search words, and the views that list it,
// each a button that opens that view on that record.
//
// It is off on every page load, never saved with filters or personal
// defaults, and cleared by Reset, so the ordinary search is unchanged. It
// reads the same search text (recordSearchText) and the same membership
// tests as each view's own list (inReviewType, viewRecordOpen, the record's
// tasks on the view's track), with no filter but the view itself. It never
// loads a report by itself: views whose report is not loaded yet are named,
// with one button that loads them.

// One record's views, in REVIEW_TYPES order. A view whose report has no copy
// yet (or whose scope cannot be verified) is left to searchAllUnsearched.
// The regrouping a queue view applies (viewTasks) changes a task's card,
// never how many tasks there are, so the task count is read directly; that
// keeps the open view's regrouped copies (35-review-tasks.js) untouched.
function searchAllViewsFor(r, p, views){
  var tasks = (STATE.tasks && STATE.tasks.get(p.record_id)) || {};
  return views.filter(function(v){
    if (!viewRecordOpen(v, p)) return false;
    return (tasks[v.track] || []).length > 0 ? inReviewType(r, v.id) : searchAllWithoutTask(v, p);
  });
}

// A record with no task to show, which one queue of the view lists all the same.
function searchAllWithoutTask(v, p){
  return !!v.withoutTaskQueue && v.listsWithoutTask(p, v.withoutTaskQueue);
}

// The views a search can look in now, and the ones it cannot, with why.
function searchAllScope(reports){
  var ready = [], missing = [];
  REVIEW_TYPES.forEach(function(v){
    var meta = reports[v.report || "main"];
    if (v.online && STATE.onlineBlocked) missing.push({view: v, why: "unverified"});
    else if (!meta || !meta.at) missing.push({view: v, why: meta && meta.loading ? "loading" :
      meta && meta.message ? "could not be loaded" : "not loaded"});
    else ready.push(v);
    // Searched, but without the records another report adds to it (7.73).
    if (meta && meta.at) (v.adds || []).forEach(function(id){
      var wait = sourceWait(reports[id]);
      if (wait && !(reports[id] || {}).at) missing.push({view: v, source: id, why: wait === "loading" ? "loading" :
        (reports[id] || {}).message ? "could not be loaded" : "not loaded"});
    });
  });
  return {ready: ready, missing: missing};
}

// Pure: the matching records in `rows` order, each with its views, at most
// `limit` listed. rows: [{row, permit, text}]; viewsFor(row, permit) lists
// the record's views. A record in no view is not listed or counted: no view
// would show it either.
function searchAllMatches(rows, words, limit, viewsFor){
  var out = {total: 0, listed: []};
  if (!words.length) return out;
  for (var i = 0; i < rows.length; i++) {
    var x = rows[i];
    if (!x.permit || !textHasWords(x.text, words)) continue;
    var views = viewsFor(x.row, x.permit);
    if (!views.length) continue;
    out.total++;
    if (out.listed.length < limit) out.listed.push({permit: x.permit, views: views});
  }
  return out;
}

// A view's name in the panel: a queue view names its tab first.
function searchAllViewName(v){
  var parent = v.queueOf ? reviewTypeDef(v.queueOf) : null;
  return parent ? parent.label + " \u203A " + v.label : v.label;
}

// Pure: the panel's HTML for one answer.
function searchAllHtml(term, result, scope){
  var parts = [];
  var noun = result.total === 1 ? "record" : "records";
  var summary = !term ? "Type in the search box to look in every view." :
    !result.total ? "No loaded record in any view has every word of \u201C" + term + "\u201D." :
    result.listed.length < result.total ?
      "Showing the first " + fmtCount(result.listed.length) + " of " + fmtCount(result.total) + " " + noun +
        " in any view with every word of \u201C" + term + "\u201D. Add words to narrow the search." :
      fmtCount(result.total) + " " + noun + " in any view with every word of \u201C" + term + "\u201D.";
  parts.push('<p class="sa-summary" id="searchAllSummary">' + esc(summary) + '</p>');
  if (scope.missing.length) {
    // A tab's queues read its report, so they are named once, by the tab,
    // when the tab itself is in the same state.
    var whyOf = {};
    scope.missing.forEach(function(m){ if (!m.source) whyOf[m.view.id] = m.why; });
    var names = scope.missing.filter(function(m){
      return !(m.view.queueOf && whyOf[m.view.queueOf] === m.why);
    }).map(function(m){ return searchAllViewName(m.view) + (m.source ? ", " + ADDED_RECORDS[m.source] : "") + " (" + m.why + ")"; });
    var loadable = scope.missing.some(searchAllLoadable);
    parts.push('<p class="sa-missing">Not searched: ' + esc(names.join(", ")) + '.' +
      (loadable ? ' <button type="button" class="src-act" id="searchAllLoad">Load And Search Them</button>' : '') + '</p>');
    // A report that could not be loaded keeps its own banner and Retry in its
    // view; the button here asks for it again too.
  }
  if (result.listed.length) {
    parts.push('<table class="sa-table"><thead><tr><th scope="col">Record</th><th scope="col">Address</th>' +
      '<th scope="col">Description</th><th scope="col">Found In</th></tr></thead><tbody>');
    result.listed.forEach(function(m){
      var id = m.permit.record_id;
      parts.push('<tr data-record-id="' + esc(id) + '"><th scope="row">' + permitNumberHtml(id, m.permit) + '</th>' +
        '<td data-label="Address">' + esc(m.permit.address || "") + '</td>' +
        '<td data-label="Description">' + esc(m.permit.description || "") + '</td><td data-label="Found In">' +
        m.views.map(function(v){
          return '<button type="button" class="sa-open" data-view="' + esc(v.id) + '" data-record-id="' + esc(id) + '"' +
            ' aria-label="Open ' + esc(id) + ' in ' + esc(searchAllViewName(v)) + '">' + esc(searchAllViewName(v)) + '</button>';
        }).join(" ") + '</td></tr>');
    });
    parts.push('</tbody></table>');
  }
  return parts.join("");
}

function searchAllLoadable(m){ return m.why === "not loaded" || m.why === "could not be loaded"; }

function searchAllOn(){
  var box = document.getElementById("qAll");
  return !!(box && box.checked);
}

// Called at the end of every filter pass (applyFilters) and when the box is
// ticked. Does nothing, and costs nothing, while the box is off.
var _searchAllKey = null;
function renderSearchAll(term){
  var panel = document.getElementById("searchAll");
  if (!panel) return;
  if (!searchAllOn()) {
    if (!panel.classList.contains("hidden")) { panel.classList.add("hidden"); panel.innerHTML = ""; }
    _searchAllKey = null;
    return;
  }
  var scope = searchAllScope(STATE.reports || {});
  // The same words on the same snapshot, with the same views ready, give the
  // same answer. A view's "loading" turning to loaded or failed changes it.
  var key = [term, _rowsBuilt, scope.ready.length, scope.missing.map(function(m){ return m.why; }).join()].join("|");
  if (_searchAllKey === key && _searchAllPermits === STATE.permits && !panel.classList.contains("hidden")) return;
  _searchAllKey = key; _searchAllPermits = STATE.permits;
  // Records, not the drawn rows: the page draws one family of views at a
  // time (review views, or record views such as Issued permits;
  // syncRowFamily), so a record of the other family has no row now.
  // permitMembershipRow answers the same membership questions a row does.
  var rows = (STATE.permits || []).map(function(p){
    return {row: null, permit: p, text: recordSearchText(p)};
  });
  var result = searchAllMatches(rows, searchWords(term), CONFIG.SEARCH_ALL_ROWS,
    function(r, p){ return searchAllViewsFor(permitMembershipRow(p), p, scope.ready); });
  panel.innerHTML = '<h2 class="sa-title">Matches In All Views</h2>' + searchAllHtml(term, result, scope);
  panel.classList.remove("hidden");
}
var _searchAllPermits = null;

// Open one view on one record: the search words stay, the view opens with
// no other filter (a remembered queue or staff choice could hide the
// record), the box is turned off, and the record is drawn and focused.
function searchAllOpen(viewId, recordId){
  var radio = document.querySelector('input[name=rt][value="' + cssEscape(viewId) + '"]');
  if (!radio) return;
  document.getElementById("qAll").checked = false;
  closeLayoutSection();
  var previous = _activeFilterView;
  if (previous) {
    var snap = currentFilterSnapshot();
    snap.rt = previous; snap.preset = _activeQueuePreset;
    _viewFilters[previous] = snap;
  }
  radio.checked = true;
  var view = reviewTypeDef(viewId), p = STATE.byId && STATE.byId.get(recordId);
  var bare = p && !((STATE.tasks && STATE.tasks.get(recordId) || {})[view.track] || []).length && searchAllWithoutTask(view, p);
  applySavedFilters(bare ? {rt: viewId, preset: view.withoutTaskQueue} : {rt: viewId});
  apply();
  var row = listRowFor(recordId);
  if (!row || row.classList.contains("hidden")) return;
  drawThroughRecord(row);
  var target = row.querySelector(".pid") || row;
  if (row.scrollIntoView) row.scrollIntoView({block: "center"});
  if (target.focus) target.focus({preventScroll: true});
}

// Load every report a not-yet-searched view reads, the way opening each
// view would (only when asked: some are long queries).
function searchAllLoad(){
  if (!_loadSeq) return;
  var scope = searchAllScope(STATE.reports || {}), ids = [];
  scope.missing.forEach(function(m){
    if (!searchAllLoadable(m)) return;
    reportsInSection(sectionOf(m.view.id), m.view.id).forEach(function(id){
      var p = REPORT_SOURCES[id];
      if (p && !p.loading && ids.indexOf(id) < 0 && !p.at) ids.push(id);
    });
  });
  loadMoreReports(ids);
}

function wireSearchAll(){
  var box = document.getElementById("qAll"), panel = document.getElementById("searchAll");
  if (!box || !panel) return;
  box.checked = false;                    // never on when the page opens
  box.addEventListener("change", function(){
    // Refresh the empty-list hint too, reusing the current filter result.
    apply({metaOnly:true});
  });
  panel.addEventListener("click", function(ev){
    var open = ev.target.closest(".sa-open");
    if (open) { searchAllOpen(open.getAttribute("data-view"), open.getAttribute("data-record-id")); return; }
    if (ev.target.closest("#searchAllLoad")) searchAllLoad();
  });
}
