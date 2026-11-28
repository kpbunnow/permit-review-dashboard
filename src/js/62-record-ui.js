// A supplemental report may arrive minutes after staff start using the list.
// Keep local disclosures/selections without carrying old report content forward.
function captureRecordUi(){
  var saved = { rows: new Map(), focus: null, y: window.scrollY };
  document.querySelectorAll("#list .rec").forEach(function(row){
    var panel = row.querySelector(".cpanel"),
      hydrated = panel && panel.getAttribute("data-hydrated") === "1";
    var comments = [];
    row.querySelectorAll(".task-comments[open]").forEach(function(d){
      var t = d.closest(".track");
      comments.push([t.getAttribute("data-trk"), t.getAttribute("data-label"), !!d._searchOpened]);
    });
    if (row._expandedTasks || hydrated || comments.length)
      saved.rows.set(row.getAttribute("data-record-id"), {
        expanded: Object.assign({}, row._expandedTasks || {}),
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
function restoreRecordUi(saved, focus){
  if (!saved) return;
  if (!focus)
    saved.rows.forEach(function(state, id){
      var row = document.querySelector('#list .rec[data-record-id="' + cssEscape(id) + '"]');
      if (!row) return;
      row._expandedTasks = state.expanded;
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
    var target = row && saved.focus.selector && row.querySelector(saved.focus.selector);
    if (!target || row.classList.contains("hidden") || !target.getClientRects().length) {
      document.getElementById("q").focus();
      return;
    }
    target.focus({ preventScroll: true });
    window.scrollTo(0, saved.y);
  }
}
