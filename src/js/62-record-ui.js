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

// Record, per row, what is open or selected, plus the focused control as a
// selector that will find the same control in the rebuilt row.
function captureRecordUi(){
  var saved = { rows: new Map(), focus: null, y: window.scrollY };
  listRows().forEach(function(row){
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
        templateOpen: !!(panel && panel.querySelector(".tmpl-body.open")),
        template:
          hydrated && panel.querySelector("input[type=radio]:checked")
            ? panel.querySelector("input[type=radio]:checked").value
            : "",
        selected: hydrated
          ? Array.from(panel.querySelectorAll(".pick:checked")).map(function(e){
              return e.getAttribute("data-email");
            })
          : []
      });
  });
  var active = document.activeElement,
    row = active && active.closest("#list .rec");
  if (row) {
    // Prefer what identifies the control by meaning (an id, the phone number
    // it dials, the address it ticks, the template it picks) over position.
    var selector = null;
    if (active.id) selector = "#" + cssEscape(active.id);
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
    saved.focus = { record: row.getAttribute("data-record-id"), selector: selector };
  }
  return saved;
}
// Re-open what captureRecordUi recorded, on the newly rendered rows.
// renderAll calls this twice: first (focus false) right after the rows are
// built, so the filter pass sees the open panels; then (focus true) after
// the pass, when it is known which rows are visible and can take focus.
// A record that left the report simply has no row, and is skipped.
function restoreRecordUi(saved, focus){
  if (!saved) return;
  if (!focus && saved.focus) {
    var focusedRow = document.querySelector('#list .rec[data-record-id="' + cssEscape(saved.focus.record) + '"]');
    if (focusedRow) hydrateRecordRow(focusedRow);
  }
  if (!focus)
    saved.rows.forEach(function(state, id){
      var row = document.querySelector('#list .rec[data-record-id="' + cssEscape(id) + '"]');
      if (!row) return;
      hydrateRecordRow(row);
      state.comments.forEach(function(key){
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
        var body = panel.querySelector(".tmpl-body"),
          toggle = panel.querySelector(".tmpl-toggle");
        if (body) body.classList.toggle("open", state.templateOpen);
        if (toggle) toggle.setAttribute("aria-expanded", String(state.templateOpen));
        panel.querySelectorAll(".pick").forEach(function(e){
          e.checked = state.selected.indexOf(e.getAttribute("data-email")) >= 0;
        });
        var choice = panel.querySelector('input[type=radio][value="' + cssEscape(state.template) + '"]');
        if (choice && !choice.disabled) choice.checked = true;
      }
    });
  if (focus && saved.focus) {
    var row = document.querySelector('#list .rec[data-record-id="' + cssEscape(saved.focus.record) + '"]');
    drawThroughRecord(row);
    var target = row && saved.focus.selector && row.querySelector(saved.focus.selector);
    // The control is gone or now filtered out: put focus somewhere sensible
    // rather than leaving it on the removed element (which reads as lost).
    if (!target || row.classList.contains("hidden") || !target.getClientRects().length) {
      document.getElementById("q").focus();
      return;
    }
    target.focus({ preventScroll: true });
    window.scrollTo(0, saved.y);
  }
}
