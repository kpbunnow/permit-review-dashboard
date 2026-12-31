// ============================================================================
// RECORD UI STATE ACROSS A REBUILD
//
// A supplemental report may arrive minutes after staff start using the list
// (a slow source such as Site Plan or the issued permits' companions can
// take several), and renderAll rebuilds
// every row. Without this, an open contact panel, ticked recipients, an
// expanded task list or open comments would all close under the user.
//
// Only what the USER did is kept - which things were open or ticked, and
// where focus was - keyed by record number and task. Nothing from the old
// report (statuses, names, addresses) is carried into the new rows.
// ============================================================================

function recordControlSelector(active){
  // Prefer what identifies the control by meaning (an id, the phone number
  // it dials, the address it ticks, the template it picks) over position.
  var selector = null;
  if (active.id) selector = "#" + cssEscape(active.id);
  // Full details has several permit numbers beside Open in Accela (7.59).
  else if (active.matches(".pid.dr-btn")) selector = "a.pid.dr-btn";
  else if (active.matches("a.pid") && active.closest("#drawer"))
    selector = 'a.pid:not(.dr-btn)[href="' + cssEscape(active.getAttribute("href")) + '"]';
  else if (active.hasAttribute("data-dial"))
    selector = '[data-dial="' + cssEscape(active.getAttribute("data-dial")) + '"]';
  else if (active.matches(".pick"))
    selector = '.pick[data-email="' + cssEscape(active.getAttribute("data-email")) + '"]';
  else if (active.matches("input[type=radio]"))
    selector = 'input[type=radio][value="' + cssEscape(active.value) + '"]';
  else if (active.matches(".task-comments summary")) {
    var t = active.closest(".track");
    selector =
      '.track[data-trk="' +
      cssEscape(t.getAttribute("data-trk")) +
      '"][data-label="' +
      cssEscape(t.getAttribute("data-label")) +
      '"] .task-comments summary';
  } else if (active.classList.length)
    selector = active.tagName.toLowerCase() + "." + cssEscape(active.classList[0]);
  return selector;
}

function contactChoices(panel){
  var body = panel.querySelector(".tmpl-body");
  return {
    manual: panel.hasAttribute("data-person"),
    folded: body && body.hasAttribute("data-folded"),
    templateOpen: !!panel.querySelector(".tmpl-body.open"),
    picked: body && body.getAttribute("data-picked"),
    selected: Array.from(panel.querySelectorAll(".pick:checked")).map(function(e){
      return e.getAttribute("data-email");
    })
  };
}
function restoreContactChoices(panel, state){
  var body = panel.querySelector(".tmpl-body"),
    toggle = panel.querySelector(".tmpl-toggle");
  if (body && state.folded) { body.setAttribute("data-folded", ""); body.classList.toggle("open", state.templateOpen); }
  if (toggle && state.folded) toggle.setAttribute("aria-expanded", String(state.templateOpen));
  if (state.manual) {
    panel.setAttribute("data-person", "");
    var selected = state.selected.slice();
    panel.querySelectorAll(".pick").forEach(function(e){
      e.removeAttribute("data-auto");
      var index = selected.indexOf(e.getAttribute("data-email"));
      e.checked = !e.disabled && index >= 0;
      if (e.checked) selected.splice(index, 1);
    });
  }
  // Only a person's pick outlives a refresh, and only while it is offered:
  // the page's own suggestion is made anew from the new record.
  if (body && state.picked) {
    body.setAttribute("data-picked", state.picked);
  }
  syncTemplateChoices(panelView(panel), true, panel);
}

// Sample the first visible record below the sticky filters. Avoid a layout
// read on every row, even when thousands of records are on the page.
function readingPosition(){
  if (!window.scrollY || !document.elementFromPoint || drawerIsOpen()) return null;
  var bar = document.querySelector(".filterbar"), list = document.getElementById("list");
  var line = Math.max(0, bar ? bar.getBoundingClientRect().bottom : 0);
  if (!list || list.getBoundingClientRect().top > line) return null;
  for (var offset = 1; offset <= 65; offset += 16) {
    var hit = document.elementFromPoint(window.innerWidth / 2, line + offset);
    var row = hit && hit.closest("#list .rec");
    if (row) return { id: row.getAttribute("data-record-id"), top: row.getBoundingClientRect().top };
  }
  return null;
}

// Large lists use estimated heights off screen. A newly visible block can
// change size for a few frames. Stop immediately on user scroll or rebuild.
function alignReadingPosition(row, top, frames){
  var delta = row.getBoundingClientRect().top - top;
  if (Math.abs(delta) >= 1) window.scrollBy(0, delta);
  var y = window.scrollY;
  if (frames) requestAnimationFrame(function(){
    if (row.isConnected && window.scrollY === y && row.getClientRects().length)
      alignReadingPosition(row, top, frames - 1);
  });
}

// Record, per row, what is open or selected, plus the focused control as a
// selector that will find the same control in the rebuilt row.
function captureRecordUi(){
  var saved = { rows: new Map(), focus: null, y: window.scrollY, anchor: readingPosition(),
    limit: _appliedView === reviewType() ? _rowLimit : null };
  listRows().forEach(function(row){
    if (row.classList.contains("rec-shell")) return;
    var panel = row.querySelector(".cpanel"),
      hydrated = panel && panel.getAttribute("data-hydrated") === "1";
    // Comments are keyed by track and task label, not position: the new
    // report may list a record's tasks in a different order.
    var comments = [];
    row.querySelectorAll(".task-comments[open]").forEach(function(d){
      var t = d.closest(".track");
      comments.push([t.getAttribute("data-trk"), t.getAttribute("data-label"), !!d._searchOpened]);
    });
    // Rows nobody touched are skipped, so a large report costs nothing here.
    if (hydrated || comments.length)
      saved.rows.set(row.getAttribute("data-record-id"), {
        comments: comments,
        hydrated: hydrated,
        contactOpen: panel && !panel.classList.contains("hidden"),
        choices: hydrated ? contactChoices(panel) : null
      });
  });
  var active = document.activeElement,
    row = active && active.closest("#list .rec");
  if (row) {
    var selector = recordControlSelector(active);
    saved.focus = { record: row.getAttribute("data-record-id"), selector: selector };
  }
  return saved;
}
// Re-open what captureRecordUi recorded, on the newly rendered rows.
// renderAll calls this twice: first (focus false) right after the rows are
// built, so the filter pass sees the open panels; then (focus true) after
// the pass, when it is known which rows are visible and can take focus.
// A record that left the report simply has no row, and is skipped.
// A failed refresh moves all Ready certificates to Waiting. The following
// redraw cannot capture a reading position from the empty list. Keep only
// its anchor until the same filters get a current answer or staff move on.
var _certificatePlace = null;
function restoreRecordUi(saved, focus){
  if (!saved) return;
  if (!focus && saved.focus) {
    var focusedRow = listRowFor(saved.focus.record);
    if (focusedRow) hydrateRecordRow(focusedRow);
  }
  if (!focus)
    saved.rows.forEach(function(state, id){
      var row = listRowFor(id);
      if (!row) return;
      hydrateRecordRow(row);
      state.comments.forEach(function(key){
        // SP1: an open comment on a task the lead-only row has not drawn yet.
        if (!row.querySelector('.track[data-trk="' + cssEscape(key[0]) + '"][data-label="' + cssEscape(key[1]) + '"]'))
          ensureTaskBlocks(row, key[0], tasksFor(STATE.byId.get(id) || {}, key[0])
            .filter(function(t){ return t.label === key[1]; }).map(function(t){ return t.id; }));
        var d = row.querySelector(
          '.track[data-trk="' +
            cssEscape(key[0]) +
            '"][data-label="' +
            cssEscape(key[1]) +
            '"] .task-comments'
        );
        if (d) {
          d.open = true;
          d._searchOpened = key[2];
        }
      });
      // Contact panels are built on first open (hydrateContactPanel), so a
      // panel that had been built is built again before its choices return.
      // Only recipients still on file are re-ticked; a removed contact is not.
      if (state.hydrated) {
        var panel = row.querySelector(".cpanel");
        if (!panel) return;
        hydrateContactPanel(panel);
        panel.classList.toggle("hidden", !state.contactOpen);
        row.querySelector(".cbtn").setAttribute("aria-expanded", String(state.contactOpen));
        restoreContactChoices(panel, state.choices);
      }
    });
  if (focus && saved.focus) {
    var row = listRowFor(saved.focus.record);
    drawThroughRecord(row);
    var target = row && saved.focus.selector && row.querySelector(saved.focus.selector);
    // The control is gone or now filtered out: put focus somewhere sensible
    // rather than leaving it on the removed element (which reads as lost).
    if (!target || row.classList.contains("hidden") || !target.getClientRects().length) {
      document.getElementById("q").focus();
      return;
    }
    target.focus({ preventScroll: true });
  }
  if (focus && reviewTypeDef(reviewType()).track === "cof") {
    var filters = readFilters();
    if (certificateReadyUnavailable(filters)) {
      if (saved.anchor) _certificatePlace = {key: filterInputs(filters).key, anchor: saved.anchor};
    } else if (_certificatePlace && STATE.certificateCurrent) {
      saved.anchor = _certificatePlace.anchor;
      _certificatePlace = null;
    }
  }
  if (focus && (saved.anchor || saved.focus)) {
    var anchor = saved.anchor && listRowFor(saved.anchor.id);
    drawThroughRecord(anchor);
    if (anchor && anchor.getClientRects().length)
      alignReadingPosition(anchor, saved.anchor.top, 3);
    else window.scrollTo(0, saved.y);
  }
}
