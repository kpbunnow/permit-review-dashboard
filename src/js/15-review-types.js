// ============================================================================
// REVIEW TYPES — the views along the top (Building Code, Zoning, Sign, Historic)
// ============================================================================
//
// Everything that differs between the views lives in the two tables below;
// the filters, the record layout, the age, the metrics panel, saved filters
// and the buttons themselves all read them. Before this table each of those
// had its own if/else chain over "plan" / "zon" / "sign" / "hist", and adding
// the Historic view meant finding and editing every one.
//
// ADDING A VIEW
//   * that reuses an existing review track (as Sign reuses Zoning's): add an
//     entry to REVIEW_TYPES. That is all.
//   * with a new review track (as Historic added "hist"): also add the track
//     to REVIEW_TRACKS, give the permit model its fields and a <name>Track(p)
//     function, have recordFilterState / recordAgeState / recordDataAttrs
//     emit its data-<track>-* attributes and data-has<track>, and render its
//     block with renderTrackBlock(p, "<track>", ...). Historic is the worked
//     example: see 55-historic.js.
//   * whose data comes from another report: see "ADDING A REPORT" in
//     55-historic.js (a server endpoint, a fetch and a merge).
// Then add the view to tests/js/review-types.test.js and a browser scenario.

// Review tracks: one per kind of review a permit can have. A track is what a
// view reads its category, reviewer, status date and comments from.
//   name       how the metrics panel names this review ("Building review ...")
//   otherName  how it names the review(s) a finished permit is still waiting on
//   others     those tracks, in the order to look for one that is open
//   reviewersAttr  (optional) a row attribute listing EVERY reviewer on the
//              track ("a|b"), when one permit can have several (Historic has
//              two tasks); the reviewer filter matches any of them
//   tasksAttr  (optional) a row attribute holding each open task as JSON
//              ([{v, rev, cat, sub, days}]) when a permit has more than one;
//              the metrics panel counts each under its own reviewer
var REVIEW_TRACKS = {
  plan: { name: "Building", otherName: "Zoning", others: ["zon"], readyOverride: true,
    suppress: function(p){ return suppressesPlanTrack(p.record_id); },
    tasks: [{ id: "plan", prefix: "plan", present: "has_plan", label: "Building Code Review" }] },
  zon:  { name: "Zoning", otherName: "Building Code", others: ["plan"], readyOverride: true,
    tasks: [{ id: "zon", prefix: "zon", present: "has_zon", label: "Zoning Review" }] },
  hist: { name: "Historic", otherName: "Building / Zoning", others: ["plan", "zon"],
          reviewersAttr: "data-hist-revs", tasksAttr: "data-hist-tasks",
          tasks: [{ id: "land", prefix: "land", present: "has_land", label: CONFIG.HISTORIC.TASK_LANDMARK },
                  { id: "hld", prefix: "hist", present: "has_hld", label: CONFIG.HISTORIC.TASK_HISTORIC }] }
};

// The views, in button order. The first is where the dashboard opens and
// where Reset returns.
//   id         stored in saved filters: never rename one that has shipped
//   label      the button text
//   track      which REVIEW_TRACKS entry it reads
//   alt        the track shown dimmed behind the "Details" expander (or null)
//   requires   row flags (data-<flag>="1") a permit must have to be listed
//   excludes   row flags it must NOT have
//   approvedLabel  what "Approved - awaiting other review" is called here
//   templateScope  which email templates it offers (EMAIL_TEMPLATES `scope`;
//              default "main")
//   groupFilter  shows the district / landmark group pills and bubbles
//   report     the extra report the view depends on ("historic"), so an
//              empty view can say that report did not load
var REVIEW_TYPES = [
  { id: "plan", label: "Building Code", track: "plan", alt: "zon", report: "main",
    requires: ["hasplan"], excludes: [],
    approvedLabel: "Approved – Zoning Review Due" },
  { id: "zon", label: "Zoning", track: "zon", alt: "plan", report: "main",
    // ZON-prefix permits are signs: they are listed under Sign instead.
    requires: ["haszon"], excludes: ["sign"],
    approvedLabel: "Approved – Building Review Due" },
  { id: "sign", label: "Sign", track: "zon", alt: "plan", report: "main",
    // Sign permits are zoning reviews, so the view reads the zoning track.
    requires: ["haszon", "sign"], excludes: [],
    approvedLabel: "Approved – Building Review Due" },
  { id: "hist", label: "Historic", track: "hist", alt: null,
    requires: ["hashist"], excludes: [],
    // Its own approval, not one of a pair: no "other review due" suffix.
    approvedLabel: "Approved",
    templateScope: "hist", groupFilter: true, report: "historic" }
];

function reviewTypeDef(rt){
  for (var i = 0; i < REVIEW_TYPES.length; i++) {
    if (REVIEW_TYPES[i].id === rt) return REVIEW_TYPES[i];
  }
  return REVIEW_TYPES[0];
}

function reviewTypeIds(){
  return REVIEW_TYPES.map(function(t){ return t.id; });
}

// Which review track a Review Type reads its status, reviewer and dates from.
function trackFor(rt){
  return reviewTypeDef(rt).track;
}

// Which email templates a Review Type offers (see EMAIL_TEMPLATES `scope`).
function templateScopeFor(rt){
  return reviewTypeDef(rt).templateScope || "main";
}

// Does this record row belong to the Review Type? The ONE membership test:
// the list filter and the metrics panel both use it, so they cannot disagree.
function inReviewType(r, rt){
  var def = reviewTypeDef(rt);
  var flag = function(name){ return r.getAttribute("data-" + name) === "1"; };
  for (var i = 0; i < def.requires.length; i++) {
    if (!flag(def.requires[i])) return false;
  }
  for (var j = 0; j < def.excludes.length; j++) {
    if (flag(def.excludes[j])) return false;
  }
  return true;
}

// The Review Type buttons, built from REVIEW_TYPES (once, from init()).
function buildReviewTypeOptions(){
  var box = document.getElementById("reviewTypes");
  if (!box) return;
  box.innerHTML = REVIEW_TYPES.map(function(t, i){
    return '<label class="seg-opt">' +
      '<input type="radio" name="rt" value="' + esc(t.id) + '"' + (i === 0 ? ' checked' : '') + '>' +
      '<span>' + esc(t.label) + '</span></label>';
  }).join("");
}
