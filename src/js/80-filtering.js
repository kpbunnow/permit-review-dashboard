// ============================================================================
// FILTERING / SORTING / SEARCH HIGHLIGHT
// ============================================================================

function reviewType(){
  var el = barOne('input[name=rt]:checked');
  return el ? el.value : REVIEW_TYPES[0].id;
}

// Each Review Type offers its own email templates (see EMAIL_TEMPLATES
// `scope` and REVIEW_TYPES templateScope). This hides the other views'
// options and makes sure a visible one is the ticked one, so what the user
// sees selected is what Create email opens. Runs when the Review Type
// changes or the list is rebuilt.
var _tmplRt = null;
// The template choices live only in contact panels that have been opened
// (hydrateContactPanel) and in the drawer, so only those are looked at
// (6.46: a search of the whole page for them cost most of a second with the
// Issued permits list loaded). `root` limits it to one new panel.
var _tmplRoots = [];
function noteTemplateRoot(el){ if (el && _tmplRoots.indexOf(el) < 0) _tmplRoots.push(el); }
function syncTemplateChoices(rt, force, root){
  if (!root && rt === _tmplRt && !force) return;
  if (!root) _tmplRt = rt;
  _tmplRoots = _tmplRoots.filter(function(el){ return el.isConnected; });
  (root ? [root] : _tmplRoots).forEach(function(box){
    box.querySelectorAll(".tmpl-body").forEach(function(body){
      var record = body.closest("[data-record-id]");
      var permit = record && STATE.byId.get(record.getAttribute("data-record-id"));
      if (!permit) return;
      // The window can be open for another view than the list (drawerView).
      var view = root ? rt : panelView(box);
      var choices = emailChoices(view, permit);
      // A template a person picked (notePickedTemplate) stays while this view
      // offers it; otherwise the page suggests one, again on every change, so
      // "approved and not issued" never outlives the evidence for it.
      var suggested = defaultTemplate(view, permit, choices), picked = body.getAttribute("data-picked"), chosen = null;
      body.querySelectorAll(".tmpl-opt").forEach(function(opt){
        var radio = opt.querySelector("input");
        var visible = choices.some(function(t){ return t.id === radio.value; });
        opt.classList.toggle("tmpl-off", !visible);
        if (!visible) { radio.checked = false; return; }
        if (radio.value === picked || (!chosen && suggested && radio.value === suggested.id)) chosen = radio;
      });
      if (chosen) chosen.checked = true;
      if (picked && (!chosen || chosen.value !== picked)) body.removeAttribute("data-picked");
      var panel = body.closest(".cpanel");
      if (!body.hasAttribute("data-folded")) {
        body.classList.toggle("open", choices.length <= 3);
        panel.querySelector(".tmpl-toggle").setAttribute("aria-expanded", String(choices.length <= 3));
      }
      syncRecipient(panel, permit);
    });
  });
}
// A person's click (or arrow key) on a template, also on the one already chosen.
function notePickedTemplate(radio){
  radio.closest(".tmpl-body").setAttribute("data-picked", radio.value);
  emailSummary(radio.closest(".cpanel"), STATE.byId.get(radio.closest("[data-record-id]").getAttribute("data-record-id")));
}

// The filter controls all sit in the filter bar. Looking for them there,
// not in the whole page, matters at scale (6.46): with the Issued permits
// list loaded the page holds over a million elements, and each
// document-wide search walked all of them, a dozen or more times per pass.
var _filterBar = null;
function filterBarRoot(){
  if (!_filterBar || !_filterBar.isConnected) {
    var bar = document.querySelector(".filterbar");
    _filterBar = bar && typeof bar.querySelectorAll === "function" ? bar : null;
  }
  return _filterBar || document;
}
function barAll(sel){ return filterBarRoot().querySelectorAll(sel); }
function barOne(sel){ return filterBarRoot().querySelector(sel); }

// Every permit row, in list order. The rows are the list's own children, so
// this reads them directly instead of searching the whole page (6.46).
// Kept until the list is rebuilt or re-sorted (forgetListRows), since one
// filter pass reads it about ten times. Callers must not change the array.
var _listRows = null, _listRowsOf = null, _listRowsOther = 0;
function listRows(){
  if (_parkRows) return _parkRows;
  var list = document.getElementById("list");
  if (!list) return [];
  if (_listRows && _listRowsOf === list && list.childElementCount === _listRows.length + _listRowsOther) return _listRows;
  var out = [], other = 0;
  for (var el = list.firstElementChild; el; el = el.nextElementSibling) {
    if (el.classList.contains("rec")) out.push(el); else other++;
  }
  _listRows = out; _listRowsOf = list; _listRowsOther = other;
  return out;
}
function forgetListRows(){ _listRows = null; }

// IPERF (7.33): in a list of thousands of placeholder rows (Issued permits)
// only the rows being drawn are in the page; every other row element is
// kept here, in list order, outside the document ("parked"). A row the
// filter hides or the batch holds back is not shown either way, but while it
// sat in the page with display:none the browser restyled each one whose
// classes a filter or search changed (about 4 microseconds a row, some
// 200 ms for 30,000 rows, whatever the style sheet says), and every open,
// refresh and sort laid out all 50,000. Every reader goes through listRows
// and listRowFor, so the filters, counts, sort, Copy list, Metrics and print
// still read every row; Find in the browser never found a hidden row anyway.
// syncParkedRows puts exactly the drawn rows into the page, in list order,
// moving as few as it can; capRows calls it after each pass. Smaller lists
// (below CONFIG.LIST_PARK_ROWS) keep every row in the page as before.
// A parked row is found by record from _parkInOrder, the rows in the
// family's permit order, at its _rowOrder position (renderRecordList): one
// array, not a second map of 50,000 entries.
var _parkRows = null, _parkInOrder = null;
function rowDrawn(r){ return !r.classList.contains("hidden") && !r.classList.contains("rec-capped"); }
function listRowFor(id){
  if (id === null || id === undefined) return null;
  if (_parkRows) {
    var row = _parkInOrder[_rowOrder.get(String(id))];
    return row && row.getAttribute("data-record-id") === String(id) ? row : null;
  }
  return document.querySelector('#list .rec[data-record-id="' + cssEscape(String(id)) + '"]');
}
function parkRows(rows){
  _parkRows = rows;
  _parkInOrder = rows;
}
function syncParkedRows(){
  if (!_parkRows) return;
  var list = document.getElementById("list");
  var drawn = new Set();
  _parkRows.forEach(function(r){ if (rowDrawn(r)) drawn.add(r); });
  for (var el = list.firstElementChild; el; ) {
    var next = el.nextElementSibling;
    if (!drawn.has(el)) el.remove();
    el = next;
  }
  var cur = list.firstElementChild;
  _parkRows.forEach(function(r){
    if (!drawn.has(r)) return;
    if (r === cur) { cur = cur.nextElementSibling; return; }
    list.insertBefore(r, cur);
  });
}

function checkedVals(cls){
  return Array.prototype.slice.call(barAll("." + cls + ":checked"))
    .map(function(e){ return e.value; });
}

// opts.textOnly: the search box changed and nothing else. Ages, sort
// order, column widths, category labels and the metrics panel all depend on
// the data and the review type, never on the search term, so recomputing
// them on every keystroke was work whose result could not differ.
var _appliedView = null;
var _healthView = null;      // the view the data notes were last written for: its reports' skipped rows (RA-01)
// One filter pass: read the controls, show/hide every row, then refresh the
// counts and notices. The work is split into the steps below; when the view
// itself changed, the per-view layout is redone as well (applyViewChange).
function apply(opts){
  var started = perfNow();
  try { applyFilters(opts); } finally { perfFilter(perfNow() - started); }
}

function applyFilters(opts){
  var f = readFilters();
  if (syncRowFamily(f.rt)) { _appliedView = null; opts = null; }
  syncFilterControls(f, opts);
  var result = opts && opts.metaOnly ? reusedFilterResult(f) : null;
  var reused = !!result;
  if (!reused) result = filterRecords(f);
  var blocked = onlineUnavailable(f.view);
  document.getElementById("copyListBtn").disabled = blocked;
  // "" once every report that decides these numbers has arrived (viewWait).
  var wait = viewWait(f.rt, STATE.reports);
  if (blocked && wait !== "loading") document.getElementById("countbar").textContent = "Queue unverified";
  else document.getElementById("countbar").innerHTML = countbarHtml(result.shown, result.inType, f.view.noun || "permits", wait);
  renderEmptyState(f, result.shown, result.inType, wait);
  renderActiveFilters(f.term, f.preset, f.myReviewer, f.cats, f.needSubs, f.revs, f.groups, f.landTaskType, assignmentsMissing(f));
  if (_appliedView !== f.rt)
    _rowLimit = opts && typeof opts.restoreLimit === "number" ? opts.restoreLimit : CONFIG.LIST_PAGE_ROWS || 0;
  if (!reused) capRows(result.shown, f.view.noun || "permits", _appliedView !== f.rt);
  recountCards(result.chipCounts, wait);
  syncQueueChips(f.rt);
  if (blocked) document.getElementById("cardsArea").classList.add("hidden");
  updateSubChips(result.subChipCounts, f.cats, wait);
  updateSaveFiltersBtn();
  if (_appliedView !== f.rt) { applyViewChange(f); capRows(result.shown, f.view.noun || "permits"); }
  // A report that failed changes no row, so nothing else redraws Metrics.
  else if (_metricsWait !== wait) renderMetrics(f.track);
  if (!reused) applyHighlight(f.term, true);
  rememberFilterResult(f, result);
  renderSearchAll(f.term);             // the opt-in All views panel (82-search-all.js); nothing while off
}

// The count above the list, which is announced when it changes: "3 of 18
// permits shown", or what is known of it until its reports arrive. Pure.
function countbarHtml(shown, inType, noun, wait){
  if (!wait || shown) return shown + " of " + inType + " " + esc(noun) + " shown";
  if (inType) return countHtml(shown, wait) + " of " + inType + " " + esc(noun) + " shown";
  return wait === "missing" ? "Count not available" :
    '<span aria-hidden="true">' + countText(0, wait) + " " + esc(noun) + ' shown</span><span class="visually-hidden">Count loading</span>';
}

// IPERF (7.33): a source starting or finishing during a held Refresh changes
// its badge, banners and notices, never which rows match, while the rows on
// screen still belong to the same snapshot. Each such step ran the whole
// filter pass again (eight times in one Issued refresh, about 2 s). A
// metadata-only pass (updateReportMetadata) reuses the last pass's result
// when every input to the row decisions is the same object or value: the
// filters, the snapshot, its tasks, the rows, the day, the Online Permits
// scope and the batch size. Anything else runs the full pass.
var _lastFilter = null, _rowsBuilt = 0;
function filterInputs(f){
  return {key: JSON.stringify([f.rt, f.term, f.preset, f.myReviewer, f.cats, f.needSubs, f.revs, f.groups,
      f.landTaskType, f.openTasksOnly, f.narrowsTasks]),
    permits: STATE.permits, tasks: STATE.tasks, rows: _rowsBuilt, count: listRows().length, membership: STATE.viewMembership,
    // Whether there is an answer about building plans decides this queue, and a
    // failed first load changes no record.
    sites: f.preset === "bpunchecked" ? siteApprovalState() : "",
    day: STATE.today ? STATE.today.getTime() : 0, blocked: !!STATE.onlineBlocked, limit: _rowLimit,
    view: _appliedView};
}
function reusedFilterResult(f){
  var now = filterInputs(f), last = _lastFilter;
  if (!last || now.view !== f.rt) return null;
  for (var k in now) if (now[k] !== last.inputs[k]) return null;
  return last.result;
}
function rememberFilterResult(f, result){
  _lastFilter = {inputs: filterInputs(f), result: result};
}

// 6.46 (staff request, speed): drawing tens of thousands of matching rows at
// once is what made Issued permits slow, so at most _rowLimit are drawn, in
// list order; "Show more" draws the next batch. Every row still counts and
// filters; only drawing is held back. A new view starts again at one batch.
var _rowLimit = 0;
function capRows(shown, noun, deferBody){
  var limit = _rowLimit, n = 0, capped = 0, drawn = [];
  listRows().forEach(function(r){
    // IPERF (7.33): a hidden row keeps whatever batch mark it had. Either
    // way it is not drawn, and every reader asks "capped and not hidden".
    // Clearing the mark on each row a filter hid cost a second style pass
    // over tens of thousands of rows (about 200 ms on Issued permits).
    if (r.classList.contains("hidden")) return;
    n++;
    var over = limit > 0 && n > limit;
    if (over) capped++;
    if (over !== r.classList.contains("rec-capped")) r.classList.toggle("rec-capped", over);
    if (!deferBody && !over && hydrateRecordRow(r)) drawn.push(r);
  });
  syncParkedRows();
  if (drawn.length) {
    layoutTracks(reviewType(), drawn);
    updateHeaderDates(reviewType(), drawn);
    var f = readFilters();
    drawn.forEach(function(r){
      if (!r.hasAttribute("data-adaptive-tasks")) return;
      var p = STATE.byId.get(r.getAttribute("data-record-id"));
      var all = viewTasks(f.view, p, (STATE.tasks.get(p.record_id) || {})[f.track] || []);
      var matches = filteredTasks(f, p, all).filter(function(t){ return taskCategoryMatches(f, t); });
      syncTaskRows(r, f.track, visibleReviewTasks(f.track, all, matches, f.narrowsTasks, f.term), all.length, f.term);
    });
  }
  var box = document.getElementById("listMore");
  if (!box) return;
  box.classList.toggle("hidden", !capped);
  if (!capped) return;
  document.getElementById("listMoreText").textContent = "Showing the first " + fmtCount(shown - capped) + " of " +
    fmtCount(shown) + " matching " + noun + ". Search, pick a queue or a card to narrow them, or show more.";
  document.getElementById("listMoreBtn").textContent = "Show " + fmtCount(Math.min(capped, CONFIG.LIST_PAGE_ROWS)) + " more";
}
function fmtCount(n){ return Number(n).toLocaleString("en-US"); }
function showMoreRows(all){
  _rowLimit = all ? 0 : _rowLimit + (CONFIG.LIST_PAGE_ROWS || 0);
  var f = readFilters(), shown = 0;
  listRows().forEach(function(r){ if (!r.classList.contains("hidden")) shown++; });
  capRows(shown, f.view.noun || "permits");
  applyHighlight(f.term, true);
}
function drawThroughRecord(target){
  if (!target || !target.classList.contains("rec-capped") || target.classList.contains("hidden")) return;
  var matched = 0;
  listRows().some(function(r){
    if (!r.classList.contains("hidden")) matched++;
    return r === target;
  });
  _rowLimit = Math.max(_rowLimit, matched);
  var f = readFilters();
  capRows(listRows().filter(function(r){ return !r.classList.contains("hidden"); }).length, f.view.noun || "permits");
}

// A printed list contains every matching record, including unopened batches.
// Restore the screen limit afterwards; print-media emulation and native print
// events can both fire, so entering/leaving is idempotent.
var _printRowLimit = null;
var _printShells = [];
function beginListPrint(){
  if (_printRowLimit !== null) return;
  _printRowLimit = _rowLimit;
  _printShells = listRows().filter(function(r){ return r.classList.contains("rec-shell"); });
  showMoreRows(true);
}
function endListPrint(){
  if (_printRowLimit === null) return;
  _rowLimit = _printRowLimit; _printRowLimit = null;
  var f = readFilters(), shown = listRows().filter(function(r){ return !r.classList.contains("hidden"); }).length;
  capRows(shown, f.view.noun || "permits");
  // Printing a large list must not leave every printed body in memory.
  // Keep anything staff had already opened before print, and the current
  // screen batch; only discard bodies constructed solely for paper.
  _printShells.forEach(function(r){
    if (!r.classList.contains("rec-capped") && !r.classList.contains("hidden")) return;
    r.innerHTML = ""; r.classList.add("rec-shell");
    r.removeAttribute("data-adaptive-tasks");
    r._layoutTrack = null; r._datesKey = null;
  });
  _printShells = [];
}

// Everything the filter pass needs, read once from the controls.
// Queue choices of a task-list view that look at open tasks only.
function filterReadsOpenTasks(view, preset){
  return !!view.taskTypeFilter && (preset === "mine" || preset === "unassigned" || preset === "ready");
}

function readFilters(){
  var f = {};
  f.term = document.getElementById("q").value.trim().toLowerCase();
  f.allViews = searchAllOn();
  f.words = searchWords(f.term);   // split once per pass, not once per row
  // A card the view hides cannot be seen to be selected, so it never
  // filters (6.46: a saved choice of an Issued permits age card would
  // otherwise empty the list with nothing on screen to say why).
  var hiddenCats = reviewTypeDef(reviewType()).hideCategories || [];
  f.cats = checkedVals("f-cat").filter(function(c){ return hiddenCats.indexOf(c) < 0; });
  // Sub-chips only bite while their parent chip is selected. Without this
  // test a stale sub-selection would keep filtering for one pass after
  // Needs Review was switched off, quietly dropping a record.
  f.rt = reviewType();
  f.needSubs = checkedVals("f-needsub").filter(function(s){ return subChipOpen(s, reviewTypeDef(f.rt), f.cats); });
  // Reviewer names belong to a section (syncSectionPills): a name ticked in
  // the other section's list must not filter this one.
  f.section = sectionOf(f.rt);
  f.revs = checkedVals("f-rev").filter(function(name){
    var pill = barOne('.f-rev[value="' + cssEscape(name) + '"]');
    var label = pill ? pill.closest("label") : null;
    // 6.45: a name this view does not offer (tagReviewerViews) does not filter it.
    if (reviewTypeDef(f.rt).keepSavedChoices) return true; // keep a saved zero-match assignment until removed
    if (label && label.hasAttribute("data-views")) return label.getAttribute("data-views").split(" ").indexOf(f.rt) >= 0;
    var sections = label ? (label.getAttribute("data-sections") || "") : "";
    return !sections || sections.split(" ").indexOf(f.section) >= 0;
  });
  // "view:<id>" names a queue view (queueOf), not a preset: the view itself
  // is the filter, so it reads as All.
  f.preset = document.getElementById("queuePreset").value;
  if (f.preset.indexOf("view:") === 0) f.preset = "all";
  f.myReviewer = document.getElementById("myReviewer").value;
  f.view = reviewTypeDef(f.rt);
  f.track = f.view.track;
  f.landTaskType = f.view.taskTypeFilter ? document.getElementById("landTaskType").value : "";
  // Group filter, per view: Historic's district / landmark groups (a permit
  // matches if it is in ANY selected group; groupFilter, which also shows the
  // header bubbles), or a value per TASK (Site Plan: the department a task is
  // assigned to; taskGroup), which must hold for the same task as the queue,
  // reviewer and status filters. Each view has its own pills.
  f.hasGroups = !!(f.view.groupFilter || f.view.taskGroup);
  f.groups = f.hasGroups ? Array.prototype.slice.call(document.querySelectorAll(
    '#histGroupList label[data-view="' + f.rt + '"] .f-hgrp:checked')).map(function(e){ return e.value; }) : [];
  f.recordGroups = f.view.groupFilter ? f.groups : [];
  f.taskGroups = f.view.taskGroup ? f.groups : [];
  // Task-list views (Site Plan): filters on staff or task type
  // must match an explicitly open task: a finished task's assignee is
  // history, not current work.
  f.openTasksOnly = !!f.view.taskTypeFilter && !!(f.landTaskType || f.revs.length || f.taskGroups.length) ||
    filterReadsOpenTasks(f.view, f.preset);
  // Any filter that narrows tasks (not just records) shows the matching tasks.
  // A building plan at the location is a fact of the record, not of one task.
  f.narrowsTasks = !!(f.revs.length || f.landTaskType || f.cats.length || f.taskGroups.length || (f.preset !== "all" && f.preset !== "bpapproved" && f.preset !== "bpunchecked"));
  return f;
}

// Controls whose visibility depends on the view or queue, and the panels
// that follow the filters.
function syncFilterControls(f, opts){
  _activeFilterView = f.rt;
  _activeQueuePreset = f.preset;
  document.getElementById("myReviewerLabel").classList.toggle("hidden", f.preset !== "mine");
  document.getElementById("landTaskTypeLabel").classList.toggle("hidden", !f.view.taskTypeFilter);
  var taskHint = document.getElementById("landTaskHint");
  taskHint.classList.toggle("hidden", !f.view.taskTypeFilter);
  taskHint.textContent = (f.view.taskTypeParents || []).length ?
    "Includes open subtasks for " + f.view.taskTypeParents.join(", ") + ". Staff and department must match the same active, unfinished task. Select staff under Filters." :
    "Task type and assigned staff must match the same active, unfinished task. Select staff under Filters.";
  document.querySelector('#queuePreset option[value="ready"]').hidden = !f.view.readyQueue;
  document.querySelector('#queuePreset option[value="lmcheck"]').hidden = !f.view.readyQueue;
  document.querySelector('#queuePreset option[value="lmone"]').hidden = !f.view.readyQueue;
  document.querySelector('#queuePreset option[value="bpapproved"]').hidden = !f.view.readyQueue;
  document.querySelector('#queuePreset option[value="bpunchecked"]').hidden = !f.view.readyQueue;
  // A queue view's Overdue choice would open its parent view, so the parent decides.
  document.querySelector('#queuePreset option[value="overdue"]').hidden = !!f.view.readyQueue ||
    !!reviewTypeDef(f.view.queueOf || f.rt).hideOverdue;
  document.querySelector('#queuePreset option[value="all"]').textContent = f.track === "lu" ? "All Records" :
    f.view.online ? "All" : "All Permits";
  syncQueueViews(f.rt);
  // The row of its own that Online Permits had (Unassigned Only, Sort By Age and
  // a hint) went with 7.70 (D-103): the Queue choice and the Days number do both
  // in every view.
  document.getElementById("list").parentElement.classList.toggle("online-list", !!f.view.online);
  if (!opts || !opts.textOnly) renderWorkCenter();
  renderReportStatus(f.view.report || "main");
  document.getElementById("histGroupWrap").classList.toggle("hidden", !f.hasGroups);
  document.getElementById("list").setAttribute("data-rt", f.rt);
  document.getElementById("list").setAttribute("data-groups", f.view.groupFilter ? "1" : "0");
  syncRowReasons(f.rt);
  syncListHeadings(f.view);
}

// The Date and Days headings name the clock the view shows (IWF-B, 7.35:
// "Issued" and "Days since issue" on Issued permits); the rest keep theirs.
function syncListHeadings(view){
  var date = document.getElementById("lhDate"), days = document.getElementById("lhDays");
  if (date) date.textContent = view.dateHeading || "Date";
  // The narrow column says "Days" in every view; what they count is its hover
  // text. In full the two read as one heading, "Issued Days Since Issue" (7.76).
  if (days) { days.textContent = "Days"; days.title = view.daysHeading || ""; }
}

// Only the open view's reasons show: one rule, rewritten when the view
// changes (applyViewChange), so rows built for another queue need no redraw.
function syncRowReasons(rt){
  var el = document.getElementById("viewReasonStyle");
  if (!el) {
    el = document.createElement("style"); el.id = "viewReasonStyle";
    document.head.appendChild(el);
  }
  // A row showing its reason drops the "Last inspection" label the reason
  // already implies (where the browser supports :has; elsewhere it stays).
  var css = /^[A-Za-z0-9_-]+$/.test(rt || "") ? '#list[data-rt="' + rt + '"] .row-why[data-why="' + rt + '"]{display:inline}' +
    '#list[data-rt="' + rt + '"] .isd-line:has(.row-why[data-why="' + rt + '"]) .isd-k{display:none}' : "";
  if (el.textContent !== css) el.textContent = css;
}


// The record's tasks on the view's track that pass the queue, reviewer,
// task-type and group filters. A parent type may include its children; every
// staff/department/queue condition still holds for the SAME matching task.
function filteredTasks(f, permit, allTasks){
  var ready = f.preset === "ready" || f.preset === "lmcheck" || f.preset === "lmone" ? landReadinessFor(permit) : null;
  if (f.view.readyQueue && f.preset === "lmcheck" && (!ready || !ready.check)) return [];
  if (f.view.readyQueue && f.preset === "lmone" && (!ready || !ready.remainingId)) return [];
  if (f.view.readyQueue && f.preset === "bpapproved" && !siteApprovedPermits(permit).length) return [];
  if (f.view.readyQueue && f.preset === "bpunchecked" && !siteUnchecked(permit)) return [];
  var preset = f.preset === "mine" && f.view.online ? "online-mine" : f.preset;
  return allTasks.filter(function(t){
    if (f.openTasksOnly && !trackTaskOpen(f.view.track, t)) return false;
    if (f.landTaskType && !taskTypeMatches(f.view, t, f.landTaskType)) return false;
    if (f.view.readyQueue && f.preset === "ready" && (!ready || !ready.ready || t.id !== ready.parentId)) return false;
    // SP2: only the remaining child, so staff, department, age, the row's
    // line, Copy list and Full details all read that one task.
    if (f.view.readyQueue && f.preset === "lmone" && t.id !== ready.remainingId) return false;
    return taskMatchesQueue(t, preset, f.myReviewer) && (!f.revs.length || f.revs.indexOf(taskStaff(t)) >= 0) &&
      (!f.taskGroups.length || f.taskGroups.indexOf(f.view.taskGroup(t)) >= 0);
  });
}

// A record with no task to show, which the view still lists in this queue
// (listsWithoutTask, D-44). A filter that asks for a task (staff, department,
// task type, card) finds none on it, so it drops out then. Without a task it
// is no member of the view (inReviewType): every other queue, Metrics and the
// section's counts leave it out.
function listedWithoutTask(f, permit, allTasks){
  return !!f.view.listsWithoutTask && !allTasks.length && !f.revs.length && !f.taskGroups.length &&
    !f.landTaskType && !f.cats.length && !f.needSubs.length && f.view.listsWithoutTask(permit, f.preset);
}

// Does the record pass the record-level filters (view, search, groups)?
function recordPasses(f, r){
  // The caller has checked membership and open state once for the count.
  if (f.term && !textHasWords(rowSearchText(r), f.words)) return false;
  if (f.recordGroups.length) {
    var mine = (r.getAttribute("data-hist-groups") || "").split("|");
    if (!f.recordGroups.some(function(g){ return mine.indexOf(g) >= 0; })) return false;
  }
  return true;
}
function taskCategoryMatches(f, t){
  // A card's smaller choices narrow that card alone.
  var subs = f.needSubs.filter(function(s){ return subChipCard(s) === t.cat; });
  return (!f.cats.length || f.cats.indexOf(t.cat) >= 0) && (!subs.length || subs.indexOf(taskSubChip(t)) >= 0);
}

// Show or hide every row. Returns the counts the header needs.
//
// "N of M": M is the permits in THIS review type, not every permit loaded.
// (A Historic-only permit is not one of the Building permits, and counting
// it made the Building view say "of 600" with 450 in it.)
//
// Chip counts are computed with every filter applied EXCEPT the category
// checkboxes themselves. A deselected chip therefore still shows how many
// permits it is holding back, instead of collapsing to zero and hiding the
// very thing the reader wants to know.
// IWF-D (7.38): what a row's decision takes from everything except the
// search words. Typing or clearing a search changes only the words, yet each
// pass worked out again, for every row, its view membership, its view's tasks
// and the queue, staff and group filters on them (about a third of a search
// pass on 50,000 Issued permits). Those answers are kept per record for the
// pass's other inputs (termFreeInputs) and used while every one of them is
// the same object or value; any other change works them out again. The words
// are still tested on every row, so which rows match never comes from here.
var _termFree = null;
function termFreeInputs(f){
  var now = filterInputs(f);
  now.key = JSON.stringify([f.rt, f.preset, f.myReviewer, f.cats, f.needSubs, f.revs, f.groups,
    f.landTaskType, f.openTasksOnly]);
  delete now.limit;
  return now;
}
function termFreeRows(f){
  var now = termFreeInputs(f), last = _termFree;
  if (last && last.view === f.rt) {
    var same = true;
    for (var k in now) if (now[k] !== last.inputs[k]) { same = false; break; }
    if (same) return last.rows;
  }
  _termFree = {inputs: now, view: f.rt, rows: new Map()};
  return _termFree.rows;
}
function filterRecords(f){
  var out = { shown: 0, inType: 0, chipCounts: {}, subChipCounts: {} };
  var changedClocks = [], kept = termFreeRows(f);
  listRows().forEach(function(r){
    var id = r.getAttribute("data-record-id"), permit = STATE.byId.get(id);
    var row = kept.get(id);
    if (!row || row.permit !== permit) {
      var member = inReviewType(r, f.rt) && viewRecordOpen(f.view, permit);
      var all = member ? viewTasks(f.view, permit, (STATE.tasks.get(permit.record_id) || {})[f.track] || []) : [];
      row = {permit: permit, inType: member, all: all, tasks: member ? filteredTasks(f, permit, all) : [],
        bare: false};
      if (!member && permit && listedWithoutTask(f, permit, all)) row.inType = row.bare = true;
      kept.set(id, row);
    }
    var inType = row.inType;
    if (inType) out.inType++;
    var allTasks = row.all;
    var passes = inType && recordPasses(f, r), tasks = passes ? row.tasks : [];
    if (tasks.length) {
      countChips(tasks, out);
      tasks = tasks.filter(function(t){ return taskCategoryMatches(f, t); });
    }
    var ok = tasks.length > 0 || (passes && row.bare);
    if (ok === r.classList.contains("hidden")) r.classList.toggle("hidden", !ok);
    if (!ok) {
      // A filter can hide a non-default task and be cleared while the
      // record stays hidden. Restore its clock and sort age at the same
      // time as its selection, even if the next pass uses the default.
      if (permit && STATE.lineTasks.has(permit.record_id) && noteSelectedTask(permit, f.track, null)) {
        r._datesKey = null;
        changedClocks.push(r);
      }
      return;
    }
    out.shown++;
    var adaptive = r.hasAttribute("data-adaptive-tasks");
    // The task the row's line shows (36-record-facts.js, 7.09): its age,
    // date, sort place, copied row and Full details follow it on every track.
    if (adaptive || allTasks.length > 1 || STATE.lineTasks.has(permit.record_id)) {
      var visible = visibleReviewTasks(f.track, allTasks, tasks, f.narrowsTasks, f.term);
      if (noteSelectedTask(permit, f.track, visible.line)) {
        r._datesKey = null;
        changedClocks.push(r);
      }
      if (adaptive) syncTaskRows(r, f.track, visible, allTasks.length, f.term);
    }
  });
  if (changedClocks.length && _appliedView === f.rt) {
    updateHeaderDates(f.rt, changedClocks);
    sortByAge();
  }
  return out;
}

// A record counts once per category (and smaller choice of it) it has.
function countChips(tasks, out){
  var counted = {}, subCounted = {};
  tasks.forEach(function(t){
    if (!counted[t.cat]) { out.chipCounts[t.cat] = (out.chipCounts[t.cat] || 0) + 1; counted[t.cat] = true; }
    var sub = taskSubChip(t);
    if (sub && !subCounted[sub] && subChipCard(sub) === t.cat) {
      out.subChipCounts[sub] = (out.subChipCounts[sub] || 0) + 1; subCounted[sub] = true;
    }
  });
}

// "Nothing matches", the same box in every view (D-06): why, and Reset filters
// while there is something to reset. `reset` names what the button resets for
// the panel's own click handler. The permit lists' box is #emptyState.
function emptyStateHtml(text, reset){
  return '<div class="empty-state"><p>' + esc(text) + '</p>' +
    (reset ? '<button type="button" data-empty-reset="' + esc(reset) + '">Reset Filters</button>' : '') + '</div>';
}

// Why nothing is shown, most specific reason first. `inType` is how many
// records the view holds before the filters.
function certificateReadyUnavailable(f){
  return f.track === "cof" && f.cats.length === 1 && f.cats[0] === CAT_READY &&
    !STATE.certificateCurrent && STATE.reports.certificates && STATE.reports.certificates.at;
}
// 7.92: how many permits of the open view have a review whose assignment nobody
// reported (Assignments failed or does not have it) or is in doubt. My Review Queue and
// Unassigned leave them out, so an empty one must not read as "no work".
function assignmentsMissing(f){
  if (["mine", "unassigned", "online-unassigned"].indexOf(f.preset) < 0) return 0;
  return STATE.permits.filter(function(p){
    return inReviewType(permitMembershipRow(p), f.rt) && tasksFor(p, f.track).some(function(t){
      var state = taskOwner(t).state;
      // A queue of Online Permits lists everything assigned, also what waits.
      return (state === "unknown" || state === "conflict") && (f.view.online || stageOwner(t.cat, t.sub, t.track) === "ours");
    });
  }).length;
}
function emptyStateText(f, inType){
  if (certificateReadyUnavailable(f)) return "Certificate data could not be refreshed. No permits can be confirmed ready. Press Refresh Data to try again.";
  if (onlineUnavailable(f.view)) return "Online Permits needs current Active Workflow data to exclude Building Code, Zoning and Sign/Letter records. Refresh Active Workflow to verify this queue.";
  // A view whose report has no copy yet is empty for that reason; the
  // banner above says why and offers recovery, so this only points to it.
  var viewReport = (STATE.reports || {})[f.view.report || "main"];
  if (!viewReport || !viewReport.at) return "This view has no " + (f.view.noun || (f.track === "lu" ? "records" : "permits")) + " until the " +
    (REPORT_SOURCES[f.view.report || "main"] || {label: ""}).label + " report loads. See the notice above.";
  // Its own report has a copy here, but one that decides its rows cannot vouch
  // for an empty list (sourceWait): the inspection summary of an Issued
  // permits queue, Sign/Letter's task list, or a refresh that failed.
  var missing = inType !== 0 ? null : viewListSources(f.rt).filter(function(id){ return sourceWait((STATE.reports || {})[id]); })[0];
  if (missing) return "The " + REPORT_SOURCES[missing].label + " report is missing, incomplete or out of date, so permits may be missing here. See the notice above.";
  if (f.preset === "mine" && !f.myReviewer) return "Choose your reviewer name to show your review queue.";
  // An old or partial copy of a report that decides the list (never its
  // contacts) cannot prove that nothing is there (FND-03), whether or not any
  // other record is loaded and whatever was chosen (ARCH-01A).
  var decide = viewListSources(f.rt);
  var gap = viewCompleteness(f.rt, STATE.reports, new Date()).filter(function(c){ return decide.indexOf(c.id) >= 0; })[0];
  var said = emptyAnswer(f, inType, gap);
  return said + (gap && said.indexOf(gap.detail) < 0 ? " Some may be missing: " + gap.detail : "");
}
// Why nothing is listed, once every report that decides the list has answered.
function emptyAnswer(f, inType, gap){
  var unsaid = assignmentsMissing(f);
  if (unsaid) return "The person assigned is not reported or not certain for " + (unsaid === 1 ? "1 permit" : unsaid + " permits") + " in this view, so work may be missing here. Choose All Permits under Queue to see " +
    (unsaid === 1 ? "it" : "them") + ", or press Refresh Data to try again.";
  if (f.view.readyQueue && f.preset === "lmcheck") return "No records need an LM workflow check within the current filters.";
  if (f.view.readyQueue && f.preset === "lmone") return "No loaded records have exactly one LM agency review left within the current filters: every other subtask must be explicitly complete and the parent active.";
  if (f.view.readyQueue && f.preset === "bpapproved" && (STATE.reports || {}).siteApprovals && STATE.reports.siteApprovals.uncheckedSites)
    return "No matches in the checked records. Some records could not be checked: choose Building Plan Not Checked under Queue to see them.";
  if (f.view.readyQueue && f.preset === "bpunchecked") return siteApprovalState() === "loading" ?
    "The building plans approved at Site Plan locations are still loading, so it is not known yet which records could not be checked." :
    "Every open record within the current filters was checked for building plans at its location" +
    (siteApprovalGap() ? ", in the copy shown. That copy may be out of date." : ".");
  if (f.view.readyQueue && f.preset === "bpapproved") return sourceWait((STATE.reports || {}).siteApprovals) ?
    "The building plans approved at Site Plan locations are still loading or could not be loaded, so this queue may be incomplete." :
    "No records within the current filters have a building plan approved at their location" +
    (siteApprovalGap() ? ", in the copy shown. That copy may be out of date." : ".");
  if (f.view.readyQueue && f.preset === "ready") return "No loaded records match the ready-to-advance criteria and your filters: the LM parent must be active and every reported subtask explicitly complete.";
  if (f.view.taskTypeFilter && (f.landTaskType || f.revs.length || f.taskGroups.length)) return "No records have an active, unfinished task matching the selected filters.";
  var noun = f.view.noun || (f.track === "lu" ? "records" : "permits");
  // Nothing is filtered away: there is nothing to reset (FND-03).
  if (gap && (inType === 0 || !STATE.permits.length)) return "No " + noun + " are in the copy shown, but some may be missing: " + gap.detail + " Refresh Data to check again.";
  if (STATE.permits.length === 0) return "No " + noun + " in this report. Refresh Data to check again later.";
  if (inType === 0) return "No " + noun + " are in this view now." + (f.term && !f.allViews ? " To look through every loaded record, tick All Views beside the search." : "");
  return "No " + noun + " match this view and your filters. Reset Filters or open another view." +
    (f.term && !f.allViews ? " To look through every loaded record, tick All Views beside the search." : "");
}

function renderEmptyState(f, shown, inType, wait){
  if (_certificatePlace && _certificatePlace.key !== filterInputs(f).key) _certificatePlace = null;
  var viewReport = (STATE.reports || {})[f.view.report || "main"];
  var blocked = onlineUnavailable(f.view);
  var retry = document.getElementById("onlineRetry");
  retry.classList.toggle("hidden", !blocked || location.protocol === "file:");
  retry.disabled = !!(STATE.reports.main && STATE.reports.main.loading);
  var reportMissing = blocked || !viewReport || !viewReport.at || (!!wait && !inType);
  // Still coming: the yellow flag says so, and an empty list has no reason yet.
  document.getElementById("emptyState").classList.toggle("hidden", shown !== 0 || (wait === "loading" && !inType));
  document.getElementById("emptyStateText").textContent = emptyStateText(f, inType);
  document.getElementById("emptyResetBtn").classList.toggle("hidden", STATE.permits.length === 0 || !inType || reportMissing);
}

// The review type changed: relayout the rows for its track and refresh
// everything that depends on the view (labels, ages, sort, metrics).
function applyViewChange(f){
  var rt = f.rt;
  _appliedView = rt;
  // A view that regroups has just filled the store (viewTasks) for itself;
  // any other leaves the previous view's copies behind, so they go.
  if (!f.view.regroup) forgetViewTasks();
  syncSectionUi(rt);
  ensureSources();                    // the new section's reports, if not loaded yet
  syncSectionPills(rt);
  updateLoadedMeta(rt);
  if (rt !== _healthView) { _healthView = rt; updateDataHealth(_lastGoodData); }
  if (drawerIsOpen()) fillDrawer();   // the new view's review leads the drawer, with its templates

  layoutTracks(rt);
  syncTemplateChoices(rt);
  updateHeaderDates(rt);
  sortByAge();
  updateCategoryLabels(rt);
  _drillKey = null;          // filters changed; any open drill-down is stale
  renderMetrics(f.track);
}

// A compact list is a projection only: every task remains in the model,
// category counts, search and full details. A row shows the view's main task;
// filters and search show the tasks they matched instead (6.21: the "Show all
// tasks" disclosure was removed; Full details lists every task).
function visibleReviewTasks(track, all, matches, filtered, term){
  var primary = primaryReviewTask(all, track);
  var textMatches = term ? matches.filter(function(t){
    return textHasAnyWord([t.label,t.rev,t.status,t.comments,t.dept,t.actionBy].join(" ").toLowerCase(), term);
  }) : [];
  var relevant = filtered ? matches : textMatches.length ? textMatches : primary ? [primary] : [];
  return {tasks: relevant, line: relevant.indexOf(primary) >= 0 ? primary : relevant[0],
    highlight: !!(filtered || textMatches.length)};
}

function syncTaskRows(rec, track, visible, total, term){
  var ids = visible.tasks.map(function(t){ return t.id; });
  ensureTaskBlocks(rec, track, ids);
  rec.querySelectorAll(".track").forEach(function(block){
    var current = block.getAttribute("data-trk") === track;
    var id = block.getAttribute("data-task-id") || track;
    var match = ids.indexOf(id) >= 0;
    block.classList.toggle("task-folded", current && total > 1 && !match);
    block.classList.toggle("is-filter-match", current && visible.highlight && match);
    var comments = block.querySelector(".task-comments");
    if (comments) {
      var commentMatch = !!term && textHasAnyWord(comments.textContent.toLowerCase(), term);
      if (commentMatch && !comments.open) { comments.open = true; comments._searchOpened = true; }
      else if (!commentMatch && comments._searchOpened) { comments.open = false; comments._searchOpened = false; }
    }
  });
  markLineTask(rec);
}

// SP1 (7.20): a lead-only row (drawTasks "lead") draws a further task's
// block the first time it must show, in the record's task order, with the
// same visibility as the row's other blocks of that track. ids null: every
// task. A saved open comment draws its own task before the filter pass
// (restoreRecordUi). Blocks once drawn stay, folded when not shown, so focus and open comments
// survive later passes. Returns the number drawn.
function ensureTaskBlocks(rec, track, ids){
  var def = REVIEW_TRACKS[track] || {};
  if (def.drawTasks !== "lead" || rec.classList.contains("rec-shell")) return 0;
  var p = STATE.byId ? STATE.byId.get(rec.getAttribute("data-record-id")) : null;
  if (!p) return 0;
  var list = tasksFor(p, track);
  if (list.length < 2) return 0;
  var have = {};
  rec.querySelectorAll('.track[data-trk="' + track + '"]').forEach(function(b){ have[b.getAttribute("data-task-id")] = b; });
  var missing = list.filter(function(t){ return !have[t.id] && (!ids || ids.indexOf(t.id) >= 0); });
  if (!missing.length) return 0;
  var lead = (primaryReviewTask(list, track) || {}).id;
  var sample = have[lead] || rec.querySelector('.track[data-trk="' + track + '"]');
  var container = sample ? sample.parentNode : rec.querySelector(".tracks");
  if (!container) return 0;
  var template = document.createElement("template"), drawn = 0, prev = null;
  list.forEach(function(t){
    var block = have[t.id];
    if (!block && missing.indexOf(t) >= 0) {
      template.innerHTML = taskListBlock(p, track, t, list, lead);
      block = template.content.firstElementChild;
      if (!block) return;
      block.classList.toggle("hidden", sample ? sample.classList.contains("hidden") : true);
      if (prev) prev.after(block);
      else if (sample) container.insertBefore(block, container.querySelector('.track[data-trk="' + track + '"]'));
      else container.appendChild(block);
      have[t.id] = block; drawn++;
    }
    if (block) prev = block;
  });
  return drawn;
}

// Queue views (REVIEW_TYPES queueOf, 6.21): listed in the Queue choice of
// their parent view and selected there while open.
function syncQueueViews(rt){
  var view = reviewTypeDef(rt), parent = view.queueOf || rt;
  var queue = document.getElementById("queuePreset");
  queue.querySelectorAll("option[data-queue-of]").forEach(function(opt){
    // Retain legacy values for the chip handler and saved filters.
    opt.hidden = true;
  });
  var bar = queue.closest(".filterbar");
  var host = bar.querySelector(view.online ? ".fb-queues" : view.track === "lu" ? ".fb-primary" : ".fb-cards");
  if (queue.parentNode.parentNode !== host) {
    if (view.online) host.appendChild(queue.parentNode);
    else host.insertBefore(queue.parentNode, view.track === "lu" ? document.getElementById("landTaskTypeLabel") : host.firstChild);
  }
  var child = !!(view.online && view.queueOf);
  queue.querySelector('option[value="online-unassigned"]').hidden = !child;
  // Issued Permits and Certificate Of Occupancy hold no reviews: nobody is
  // assigned, and none waits for its applicant (7.76).
  var reviews = viewHasReviews(view);
  queue.querySelector('option[value="unassigned"]').hidden = child || !reviews;
  queue.querySelector('option[value="mine"]').hidden = !view.online && !reviews;
  queue.querySelector('option[value="applicant"]').hidden = !view.online && !reviews;
  // Typing a letter in the closed list still picks a choice that is only
  // hidden ("o": Overdue in Ready To Issue, D-29). A disabled one is skipped.
  var choices = 0;
  queue.querySelectorAll("option").forEach(function(opt){ opt.disabled = opt.hidden; if (!opt.hidden) choices++; });
  // A list of one choice is none (Certificate Of Occupancy).
  queue.parentNode.classList.toggle("hidden", choices < 2);
  if (view.online) {
    if (queue.value.indexOf("view:") === 0) queue.value = "all";
    return;
  }
  if (view.queueOf) queue.value = "view:" + rt;
  else if (queue.value.indexOf("view:") === 0) queue.value = "all";
}

// The queue chips (6.44, staff request): a view with two or more queue views
// (Issued permits, Online Permits) shows them as chips above its status cards,
// in a row named Queue: a choice there opens another list, where one in a
// "Show" row (syncSubChips) narrows the list on screen (7.76). Each has how
// many loaded permits it holds; a click opens that queue, and clicking the
// open one returns to the parent view. The counts ignore list filters, like
// the Metrics tiles. A queue that reads a companion source (`countsNeed`)
// shows "\u2026" until that source has loaded, never a misleading 0, and
// "\u2013" when it failed. Counted again only when the view, the day or a
// source's load time changes.
var _queueChipsKey = null, _queueChipsPermits = null;
function syncQueueChips(rt){
  var box = document.getElementById("queueChips");
  if (!box) return;
  var view = reviewTypeDef(rt), parent = view.queueOf || rt;
  var kids = REVIEW_TYPES.filter(function(t){ return t.queueOf === parent; });
  var cardsBox = document.getElementById("cardsArea");
  if (kids.length < 2) {
    box.classList.add("hidden"); _queueChipsKey = null;
    if (cardsBox) cardsBox.classList.remove("hidden");
    return;
  }
  var reports = STATE.reports || {};
  var key = [rt, STATE.permits && STATE.permits.length, STATE.today && STATE.today.getTime()].concat(
    Object.keys(reports).map(function(k){
      return k + ":" + ((reports[k] || {}).at || "") + ":" + sourceWait(reports[k]);
    })).join("|");
  box.classList.remove("hidden");
  // Needs Information, Intake Task Still Open: one group only, so no cards
  // (D-99). Issued Permits has none either, bar a non-empty "Other", a data
  // error worth seeing (recountCards has just marked it; .hidden is still the
  // last view's here).
  if (cardsBox) cardsBox.classList.toggle("hidden", CATEGORY_ORDER.every(function(c){
    return (view.hideCategories || []).indexOf(c) >= 0 ||
      c === CAT_OTHER && !cardsBox.querySelector('.card[data-cat="' + CAT_OTHER + '"]:not(.card-empty)');
  }));
  key += onlineUnavailable(view) ? "|blocked" : "";
  if (key === _queueChipsKey && STATE.permits === _queueChipsPermits) return;
  _queueChipsKey = key; _queueChipsPermits = STATE.permits;
  // 6.51: a parent with queueSelfLabel is itself a chip (Online Permits:
  // Intake, Needs Information, then Ready To Issue); the queues not marked
  // queueMain follow under "Clean-Up" (D-100).
  var parentDef = reviewTypeDef(parent), self = parentDef.queueSelfLabel;
  var main = self ? kids.filter(function(k){ return k.queueMain; }).concat([parentDef]) : kids;
  var more = self ? kids.filter(function(k){ return !k.queueMain; }) : [];
  function chip(k){
    var isSelf = k.id === parent;
    var n = queueChipCount(k, parent, reports);
    var on = k.id === rt;
    var title = isSelf ? (on ? "" : "Back to ") + (k.queueSelfLabel || k.label) :
      on ? "Back to " + (self || "all " + (parentDef.noun || "permits")) : (k.why || "") + (k.why ? " \u2014 " : "") + "click to open this queue";
    return '<button type="button" class="subchip queue-chip' + (on ? " is-on" : "") + '" data-queue-view="' + esc(k.id) +
      '" aria-pressed="' + on + '" title="' + esc(title) + '">' +
      '<span class="subchip-n"' + (countSay(n) ? ' aria-label="' + countSay(n) + '"' : '') + '>' + n + '</span>' +
      '<span class="subchip-l">' + esc(isSelf ? self : (k.queueLabel || k.label)) + '</span></button>';
  }
  // Counting again must not drop the keyboard focus of the chip in use.
  var focused = box.contains(document.activeElement) ? document.activeElement.getAttribute("data-queue-view") : "";
  box.innerHTML = '<span class="queue-chips-l">Queue</span>' + main.map(chip).join("") +
    (more.length ? '<span class="queue-chips-l queue-chips-more">Clean-Up</span>' + more.map(chip).join("") : "");
  if (focused) {
    var again = box.querySelector('[data-queue-view="' + cssEscape(focused) + '"]');
    if (again) again.focus({preventScroll: true});
  }
  box.onclick = function(ev){
    var btn = ev.target.closest ? ev.target.closest("[data-queue-view]") : null;
    if (!btn) return;
    var queue = document.getElementById("queuePreset"), id = btn.getAttribute("data-queue-view");
    queue.value = "view:" + (id === reviewType() ? parent : id);
    if (queue.value === "") {
      barOne('input[name=rt][value="' + cssEscape(parent) + '"]').checked = true;
      switchReviewType(); return;
    }
    onQueueChange();
  };
}

// The number on one queue chip: always what its own list says when opened, so
// the number of the copy shown, and for a zero nobody can vouch for "\u2026" or
// "\u2013" (viewWait). Each queue needs its own report and any additional
// source it reads (6.55: Ready To Issue also reads "main").
function queueChipCount(k, parent, reports){
  var isSelf = k.id === parent;
  var wait = viewWait(k.id, reports);
  if (isSelf) return countText((STATE.permits || []).filter(function(p){ return permitInReviewType(p, parent, STATE.permits, STATE.today); }).length, wait);
  var selection = STATE.viewSelections && STATE.viewSelections.get(k.selector);
  var list = selection ? Array.from(selection) : selectRecords(k.selector, STATE.permits || [], STATE.today);
  // 6.95: the queue's own requires/excludes/recordPrefixes, as its list.
  return countText(list.filter(function(p){ return reviewTypeFlagsMatch(permitMembershipRow(p), k); }).length, wait);
}

// The Queue choice: a queue view opens that view; other choices narrow Online Permits
// in place. Legacy view options still open the selected queue.
function onQueueChange(){
  var queue = document.getElementById("queuePreset"), value = queue.value;
  var current = reviewTypeDef(reviewType());
  if (value.indexOf("view:") !== 0 && current.online && current.queueOf) {
    // The preset narrows this queue. Keep independently selected staff filters.
    apply(); return;
  }
  var target = value.indexOf("view:") === 0 ? value.slice(5) : current.queueOf;
  // The open queue itself, chosen again from its Unassigned: the same view
  // without that choice (7.70). Opening it anew brought the choice back.
  if (!target || value === "view:" + current.id) { apply(); return; }
  var radio = barOne('input[name=rt][value="' + cssEscape(target) + '"]');
  if (!radio) { apply(); return; }
  radio.checked = true;
  switchReviewType();
  if (value.indexOf("view:") !== 0) { queue.value = value; apply(); }
}

// Typing is the one input that fires many times a second. Coalesce the
// keystrokes so a fast typist gets one pass after they pause, not one per
// character.
var _searchTimer = null;
function onSearchInput(){
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(function(){ apply({ textOnly: true }); }, 120);
}

// Show the selected view's review on each row (REVIEW_TYPES track). A track
// can have several blocks on one permit (Historic's two tasks): all of them
// show. Every other review hides; the other department's review used to sit
// behind a "Zoning Details" / "Building Details" expander, which "Full
// details" replaced (it shows every review at once).
function layoutTracks(rt, rows){
  var view = reviewTypeDef(rt);
  var recs = rows || listRows();
  recs.forEach(function(r){
    if (r.classList.contains("rec-shell")) return;
    // 6.46: already laid out for this track. Only adaptive rows have their
    // tasks narrowed by a filter pass (syncTaskRows), so they are always redone.
    if (r._layoutTrack === view.track && !r.hasAttribute("data-adaptive-tasks")) return;
    r._layoutTrack = view.track;
    var primaries = Array.prototype.slice.call(r.querySelectorAll(".t-" + view.track));
    r.querySelectorAll(".track").forEach(function(t){ t.classList.add("hidden"); });
    primaries.forEach(function(t){ t.classList.remove("hidden"); });
    markLineTask(r);
  });
}

// Which task sits on the record's own line (6.15): the shown task that
// decides the record's status (.is-lead), else the first shown one. The rest
// draw as short lines underneath. A record with no shown task (a permit at
// Permit Issuance whose review never started) puts its stage in the status
// column instead (.no-line).
function markLineTask(rec){
  var shown = Array.prototype.filter.call(rec.querySelectorAll(".track"), function(t){
    return !t.classList.contains("hidden") && !t.classList.contains("task-folded");
  });
  var line = shown.filter(function(t){ return t.classList.contains("is-lead"); })[0] || shown[0] || null;
  rec.querySelectorAll(".track.on-line").forEach(function(t){ if (t !== line) t.classList.remove("on-line"); });
  if (line) line.classList.add("on-line");
  rec.classList.toggle("no-line", !line);
}

// Which age thresholds apply to a permit, based on the stage its active
// review track is in. First matching rule wins; specific rules (with a
// sub-status) are listed before general ones in CONFIG.AGE_THRESHOLDS.
// Returns { warn, alert, label } - label names the stage for the tooltip.
function thresholdsFor(cat, sub, track){
  var rules = (REVIEW_TRACKS[track] || {}).ageThresholds || CONFIG.AGE_THRESHOLDS || [];
  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    if (r.cat !== cat) continue;
    if (r.sub && r.sub !== sub) continue;
    // warn/alert of null means this stage never flags - the work here is
    // finished and its age is not a problem to solve.
    return { warn: r.warn, alert: r.alert,
             none: (r.warn === null && r.alert === null),
             track: track,
             label: stageCardName(cat, track) + (r.sub ? " \u2014 " + r.sub : "") };
  }
  // A track may set its own default; {warn: null, alert: null} means a stage
  // with no limit yet (Site Plan): its age is shown and never flagged.
  var d = (REVIEW_TRACKS[track] || {}).ageDefault || CONFIG.AGE_DEFAULT || { warn: 15, alert: 30 };
  return { warn: d.warn, alert: d.alert, unlimited: d.warn === null && d.alert === null,
           track: track, label: (sub ? stageCardName(cat, track) + " \u2014 " + sub : stageCardName(cat, track)) || "this stage" };
}

// A stage by the name of its status card, for the words about its age limit.
// The rules keep the stored value ("Permit Ready To Issue"), and the hover text
// repeated it beside a card that says "At Permit Issuance". By track, not by
// the open view: views that share a track share these words (updateHeaderDates).
function stageCardName(cat, track){
  for (var i = 0; i < REVIEW_TYPES.length; i++)
    if (REVIEW_TYPES[i].track === track) return (REVIEW_TYPES[i].categoryNames || {})[cat] || cat;
  return cat;
}

// A row's clock in view `rt`: the record's (recordClock, 36-record-facts.js),
// found by the row's record identity. Kept for the callers that hold a row.
function rowClock(r, rt){
  return recordClock(STATE.byId ? STATE.byId.get(r.getAttribute("data-record-id")) : null, rt);
}

function updateHeaderDates(rt, rows){
  var recs = rows || listRows();
  var view = reviewTypeDef(rt), online = view.online;
  // 6.46: a row's dates depend only on the view's track and start label
  // (and its own data, fixed until the rows are rebuilt), so moving between
  // views that share them (Issued permits and its six queues) redoes none.
  var memo = (online ? rt : trackFor(rt)) + "|" + (reviewTypeDef(rt).startLabel || "intake");
  recs.forEach(function(r){
    if (r._datesKey === memo) return;
    r._datesKey = memo;
    var track = trackFor(rt);
    var clock = rowClock(r, rt);
    var days = clock.days, dateLabel = clock.label, clockFrom = clock.from;

    // The sort reads these numbers by record identity (rowSort), computed
    // once here; data-age mirrors the age for the browser checks.
    var sortDays = days !== null && !isNaN(days) ? days : null;
    if (!STATE.rowAges) STATE.rowAges = new Map();
    var id = r.getAttribute("data-record-id");
    STATE.rowAges.set(id, {days: sortDays, tie: tieOrder(clock.date, id)});
    _sorted = null;
    r.setAttribute("data-age", sortDays === null ? "" : days);

    // Thresholds depend on the stage this permit is in, so a plan sitting
    // with a reviewer turns yellow far sooner than one waiting on the
    // applicant. The stage is the clock's task's (recordClock).
    var th = thresholdsFor(clock.cat, clock.sub, track);
    // Record them so the metrics panel can reuse the same decision.
    r.setAttribute("data-warn-at",  th.none ? "" : th.warn);
    r.setAttribute("data-alert-at", th.none ? "" : th.alert);

    var ageBadge = r.querySelector(".age");
    if (!ageBadge) return; // unbuilt body; age/sort evidence above is complete
    var hasDays = days !== null && !isNaN(days);
    var urgency = ageUrgency(hasDays ? days : null, th);
    var ageCls = urgency.cls;
    var ageTxt = urgency.text;
    // The line shows the count only (6.15, staff-approved: no icon, no
    // "Review done" / "Overdue" words), coloured by state. The words stay in
    // the hover text and the label read aloud, so colour is never the only
    // signal for anyone who needs another.
    ageBadge.innerHTML = '<span class="age-t">' + (hasDays ? days : "\u2014") + '</span>';
    ageBadge.className = "age " + ageCls;
    var why = (hasDays ? "Counted from " + clockFrom + "." : "No start date on file, so no age can be counted.") +
      (trackUsesBusinessDays(track) && hasDays ? " Weekends and City holidays are not counted." : "") +
      " " + thresholdText(th);
    ageBadge.setAttribute("aria-label", ageTxt + ". " + why + " Activate to change the sort order.");
    ageBadge.title = ageTxt + "\n" + why + "\nClick to toggle sort by age";

    r.classList.remove("age-warn", "age-alert");
    if (ageCls === "age-warn" || ageCls === "age-alert") r.classList.add(ageCls);

    var dateSpan = r.querySelector(".rec-date");
    // The date only (6.15); which date it is ("Since status", "Since
    // intake") is in its hover text. Only a real date is shown: echoing an
    // unparseable value looks like a rendering fault to staff.
    var shownDate = /\d/.test(clock.date) ? clock.date : "";
    dateSpan.textContent = shownDate;
    if (online) {
      var basis = clock.label.indexOf("Since filed") === 0 ? "Filed" : clock.label.indexOf("Since status") === 0
        ? (view.statusDateLabel || "Status Date")
        : (view.startLabel ? view.startLabel.charAt(0).toUpperCase() + view.startLabel.slice(1) : "Intake");
      // Read aloud and in the hover text only (7.62), as in the review views.
      dateSpan.setAttribute("aria-label", shownDate ? basis + " " + shownDate : "No date");
    } else {
      dateSpan.removeAttribute("aria-label");
    }
    if (shownDate) dateSpan.title = dateLabel; else dateSpan.removeAttribute("title");
  });
}

// ---------------------------------------------------------------------------
// Active filters: one removable chip per filter in force, so nothing hides
// the list without saying so, even when the "Filters" area is collapsed.
// ---------------------------------------------------------------------------
function activeFilterList(term, preset, myReviewer, cats, needSubs, revs, groups, taskType, unsaid){
  var out = [];
  if (term) out.push({ kind: "search", value: "",
    label: "Search: \u201c" + document.getElementById("q").value.trim() + "\u201d" });
  if (preset && preset !== "all") {
    var opt = document.querySelector('#queuePreset option[value="' + preset + '"]');
    var name = opt ? opt.textContent : preset;
    out.push({ kind: "queue", value: preset,
      label: "Queue: " + name + (preset === "mine" && myReviewer ? " (" + myReviewer + ")" : "") +
        // The list can be short of these: whose they are is not known (7.92).
        (unsaid ? ", " + unsaid + " Not Reported" : "") });
  }
  cats.forEach(function(c){ out.push({ kind: "cat", value: c, label: "Status: " + categoryLabel(c, reviewType()) }); });
  needSubs.forEach(function(s){ out.push({ kind: "needsub", value: s, label: categoryLabel(subChipCard(s), reviewType()) + ": " + subChipLabel(s) }); });
  revs.forEach(function(r){ out.push({ kind: "rev", value: r, label: (reviewTypeDef(reviewType()).taskTypeFilter ? "Assigned Staff: " : "Reviewer: ") + r }); });
  var groupName = (reviewTypeDef(reviewType()).groupLabel || "Group").replace(/ or landmark$/i, "");
  groups.forEach(function(g){ out.push({ kind: "hgrp", value: g, label: groupName + ": " + g }); });
  if (taskType) out.push({kind: "tasktype", value: taskType, label: "Open Task: " + taskType});
  return out;
}

var FILTER_INPUT_CLASS = { cat: "f-cat", needsub: "f-needsub", rev: "f-rev", hgrp: "f-hgrp" };

function renderActiveFilters(term, preset, myReviewer, cats, needSubs, revs, groups, taskType, unsaid){
  var list = activeFilterList(term, preset, myReviewer, cats, needSubs, revs, groups, taskType, unsaid);
  var box = document.getElementById("activeFilters");
  box.classList.toggle("hidden", !list.length);
  document.getElementById("activeFilterChips").innerHTML = list.filter(function(f){ return f.kind !== "cat" && f.kind !== "needsub"; }).map(function(f){
    return '<button type="button" class="fchip" data-kind="' + esc(f.kind) + '" data-value="' + esc(f.value) +
      '" aria-label="Remove filter: ' + esc(f.label) + '">' + esc(f.label) +
      ' <span aria-hidden="true">\u00d7</span></button>';
  }).join("");
  // How many filters sit inside the collapsed "Filters" area.
  var inside = revs.length + groups.length;
  var count = document.getElementById("moreFiltersCount");
  count.textContent = inside ? String(inside) : "";
  count.classList.toggle("hidden", !inside);
  document.getElementById("moreFilters").setAttribute("aria-label",
    "Filters" + (inside ? ", " + inside + " active" : ""));
}

// Remove one filter (a chip's kind/value), or every filter when kind is null.
// The department stays as it is: that is a view, not a filter.
function removeFilter(kind, value){
  if (!kind || kind === "tasktype") document.getElementById("landTaskType").value = "";
  if (!kind || kind === "search") document.getElementById("q").value = "";
  if (!kind || kind === "queue") document.getElementById("queuePreset").value = "all";
  Object.keys(FILTER_INPUT_CLASS).forEach(function(k){
    if (kind && kind !== k) return;
    barAll("." + FILTER_INPUT_CLASS[k]).forEach(function(el){
      if (kind && el.value !== value) return;
      el.checked = false;
    });
  });
  apply();
}

function setMoreFilters(open){
  document.getElementById("moreFilterArea").classList.toggle("hidden", !open);
  document.getElementById("moreFilters").setAttribute("aria-expanded", open ? "true" : "false");
}

// How an age reads. The colour classes stay as they were (age-warn /
// age-alert); every state also has words, and an icon where it matters, so
// colour is never the only way to tell overdue from due soon from fine.
var AGE_STATES = {
  alert:  { cls: "age-alert",  icon: "\u26a0", word: "Overdue" },
  warn:   { cls: "age-warn",   icon: "\u25f7", word: "Due Soon" },
  done:   { cls: "age-done",   icon: "\u2713", word: "Review Done" },
  ok:     { cls: "age-ok",     icon: "",        word: "" },
  none:   { cls: "age-none",   icon: "",        word: "" },
  nodate: { cls: "age-nodate", icon: "?",       word: "No Start Date" }
};
function trackUsesBusinessDays(track){
  return CONFIG.COUNT_BUSINESS_DAYS && !(REVIEW_TRACKS[track] || {}).calendarAge;
}
function ageUnit(days, track){
  if (trackUsesBusinessDays(track)) return days === 1 ? " business day" : " business days";
  return days === 1 ? " day" : " days";
}
// days: a number, or null when there is no date to count from.
// th: thresholdsFor(...). Returns {state, cls, icon, text}.
function ageUrgency(days, th){
  var state;
  if (days === null || days === undefined) state = "nodate";
  // 7.72: a record list (Online Permits' Intake) holds no review that is done:
  // a trade permit waiting on its building permit just has no limit.
  else if (th && th.none) state = (REVIEW_TRACKS[th.track] || {}).kind === "record" ? "none" : "done";
  else if (th && th.alert !== null && th.alert !== undefined && days >= th.alert) state = "alert";
  else if (th && th.warn !== null && th.warn !== undefined && days >= th.warn) state = "warn";
  else state = "ok";
  var s = AGE_STATES[state];
  var count = state === "nodate" ? "" : days + ageUnit(days, th && th.track);
  var text = state === "nodate" ? s.word : (s.word ? s.word + " \u00b7 " + count : count);
  return { state: state, cls: s.cls, icon: s.icon, text: text };
}
// Which limit applies, in a sentence.
function thresholdText(th){
  if (th && th.unlimited) return "No time limit is set for " + ((REVIEW_TRACKS[th.track] || {}).name || "these") + " tasks yet, so this age is never flagged.";
  // Not a review: no review to be done, and no payment to wait on.
  if ((!th || th.none) && th && (th.track === "lu" || th.track === "itk")) return "No time limit applies to this task.";
  if (!th || th.none) return "This stage never becomes overdue (the review is done; the permit waits on another review or on payment).";
  var unit = trackUsesBusinessDays(th.track) ? " business days" : " days";
  return "Limit for " + th.label + ": due soon at " + th.warn + ", overdue at " + th.alert + unit + ".";
}

// The age order in use in view `rt`: 1 = newest first, -1 = oldest first. The
// order staff chose holds in every view; until they choose one, a view with
// oldestFirst (Intake, Needs Information) starts with the oldest.
function ageDirection(rt){
  return STATE.ageDir || (reviewTypeDef(rt).oldestFirst ? -1 : 1);
}

// The rows as last sorted, and by what. A view that shares them (an Issued
// permits queue) or a redraw with the same ages has nothing to sort, compare
// or move. updateHeaderDates forgets it when any row's sort values are set.
var _sorted = null;
function sortByAge(){
  var list = document.getElementById("list");
  var before = listRows();
  // Age decides the order. A view's sortGroup (Records left at Intake: the
  // record status) only orders rows of the same age. 7.42: it used to come
  // first, so the list ran Closed, Expired, In Process, each by age, with
  // nothing on the screen marking a group, and staff read the Days column
  // as not sorted.
  var rt = reviewType(), sortGroup = reviewTypeDef(rt).sortGroup, direction = ageDirection(rt);
  var heading = document.getElementById("lhDays");
  if (heading && heading.setAttribute) {
    heading.setAttribute("data-order", direction > 0 ? "↑" : "↓");
    heading.setAttribute("aria-label", "Days, " + (direction > 0 ? "newest" : "oldest") + " first. Reverse the order");
  }
  if (_sorted && _sorted.rows === before && _sorted.group === sortGroup && _sorted.direction === direction) return;
  _sorted = null;
  // Each row's sort values, read once by record identity, never off the row.
  // Rows of one age go by compareSameAge's order, already one number (tieOrder),
  // with the dates turned round when the newest come first.
  var items = before.map(function(r){
    var id = r.getAttribute("data-record-id"), sort = rowSort(id);
    return { r: r, days: sort.days, tie: direction === 1 ? newestTie(sort.tie) : sort.tie, group: sortGroup ? sortGroup(STATE.byId.get(id)) : "" };
  });
  function tie(a, b){
    return (sortGroup ? a.group.localeCompare(b.group) : 0) || a.tie - b.tie || 0;   // two unknown rows: NaN
  }
  items.sort(function(a, b){
    var nx = a.days, ny = b.days;
    if (nx === null && ny === null) return tie(a, b);
    if (nx === null) return 1;
    if (ny === null) return -1;
    return (nx - ny) * direction || tie(a, b);
  });
  var recs = items.map(function(it){ return it.r; });
  // Re-attaching every row makes the browser redo layout for the whole list,
  // which is the slow part with thousands of rows. A filter change does not
  // change the ages, so most passes leave the order exactly as it was: only
  // touch the page when something actually moved.
  var moved = false;
  for (var i = 0; i < recs.length; i++) {
    if (recs[i] !== before[i]) { moved = true; break; }
  }
  function sorted(rows){ _sorted = {rows: rows, group: sortGroup, direction: direction}; }
  if (!moved) { sorted(before); return; }
  // Parked rows are reordered in the model only; the next capRows puts the
  // drawn ones into the page in the new order (every caller runs it next).
  if (_parkRows) { _parkRows = recs; sorted(recs); return; }
  recs.forEach(function(r){ list.appendChild(r); });
  forgetListRows();
}

// The "Show" row under the cards: only the choices of the cards that are
// selected (7.77), and no row without any. When a card is let go its choices
// are cleared: one left behind would silently narrow the view the next time.
function updateSubChips(subCounts, cats, wait){
  var box = document.getElementById("subChips");
  if (!box) return;
  var view = reviewTypeDef(reviewType()), open = subChipCards(view).filter(function(c){ return cats.indexOf(c) >= 0; });
  box.classList.toggle("hidden", !open.length);
  barAll(".f-needsub").forEach(function(e){
    var on = subChipOpen(e.value, view, cats);
    e.closest(".subchip").classList.toggle("hidden", !on);
    if (!on) e.checked = false;
  });
  if (!open.length) return;
  // The choices at issuance are read from the issuance answer: no number while
  // it is on its way, and no zero without it.
  var issuance = (STATE.reports || {}).issuance, unknown = issuance ? sourceWait(issuance) : "missing";
  barAll("[data-subchip-count]").forEach(function(el){
    var value = el.getAttribute("data-subchip-count"), n = subCounts[value], chip = el.closest(".subchip");
    if (subChipCard(value) !== CAT_READY || isCertificateSub(value)) setCount(el, n, wait);
    else setCount(el, unknown === "loading" ? 0 : n, wait || unknown);
    if (chip.hasAttribute("data-quiet") && !n && !chip.querySelector("input").checked) chip.classList.add("hidden");
  });
}

function recountCards(counts, wait){
  var quiet = [CAT_OTHER].concat(reviewTypeDef(reviewType()).quietCategories || []);
  barAll("[data-card-count]").forEach(function(el){
    var cat = el.getAttribute("data-card-count");
    setCount(el, counts[cat], wait);
    // An empty "Other" card, or one the view declares quiet, is not shown
    // (unless it is a chosen filter).
    var card = el.closest(".card"), box = card && card.querySelector("input");
    if (card) card.classList.toggle("card-empty", quiet.indexOf(cat) >= 0 && !counts[cat] && !(box && box.checked));
  });
}


