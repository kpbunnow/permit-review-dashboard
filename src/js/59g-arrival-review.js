// ============================================================================
// INSPECTIONS — an earlier day's results: projected against entered (6.79)
// ============================================================================
//
// The second view of the Inspections section, in place of the maintainer's
// emailed morning spreadsheet ("Inspection Projection Comparison"). The
// server (arrival_review.py) projects the chosen day's route sheet again
// with the model in use today and matches each entered result to its stop:
// the exact inspection first, then a unique different-type candidate for the same inspector, parent and
// site. This partial reads that answer
// strictly and lays it out in the board's own style: summary tiles, one
// row per inspector, then each inspector's inspections, then the entered
// results with no projection and the projected stops with no result.
//
// The entered time is when the result was entered in Accela, which can be
// after the arrival; the page says so. Never call a difference "late" for
// the inspector: it measures the projection, not the person.

var ARRIVAL_REVIEW_RESULTS = ["within", "outside", "no_projection", "not_usable"];
var ARRIVAL_REVIEW_REASON_TEXT = {
  time_unreadable: "Entered time cannot be read",
  am_pm: "Entered time looks like an AM/PM slip",
  date_not_scheduled: "Entered on a different day than scheduled",
  cancelled: "Cancelled",
  same_time_apart: "Same minute as an inspection at another site"
};
var ARRIVAL_REVIEW_COPY_COLUMNS = ["Inspector ID", "Inspector", "Permit Number", "Site Address", "Inspection Type",
  "Inspection Category", "Projected Arrival", "Earliest Projected", "Latest Projected", "Entered Time",
  "Difference (Entered - Projected, min)", "Abs Difference (min)", "Window", "Outside Window By (min)",
  "Flag (>45 min outside)", "Type Changed On-Site?", "Inspection Result"];

function arrivalReviewNumber(v){ return typeof v === "number" && isFinite(v); }
function arrivalReviewCount(v){ return arrivalReviewNumber(v) && v >= 0 && Math.floor(v) === v &&
  v <= CONFIG.ARRIVALS.MAX_STOPS + CONFIG.ARRIVALS.MAX_REVIEW_RESULTS; }

function arrivalReviewProjectedOk(p){
  return p === null || !!(p && typeof p === "object" &&
    ["pred_min", "earliest_min", "latest_min"].every(function(f){ return arrivalReviewNumber(p[f]); }) &&
    p.earliest_min <= p.pred_min && p.pred_min <= p.latest_min &&
    ["projected", "earliest", "latest"].every(function(f){ return ARRIVAL_TIME_RE.test(p[f] || ""); }) &&
    typeof p.low_confidence === "boolean");
}

function arrivalReviewStopOk(r){
  if (!r || typeof r !== "object" || typeof r.key !== "string" || !r.key) return false;
  var parent = r.parent;
  if (!parent || typeof parent !== "object" || !["agency", "id1", "id2", "id3", "record_id"].every(function(f){
    return typeof parent[f] === "string" && !!parent[f] && parent[f].length <= 400 &&
      (f === "record_id" || parent[f].indexOf("|") < 0);
  })) return false;
  var texts = ["inspector_id", "inspector_name", "address", "inspection_type", "inspection_category", "status"];
  for (var i = 0; i < texts.length; i++) {
    if (r[texts[i]] !== undefined && !arrivalText(r[texts[i]], 801)) return false;
  }
  return typeof r.inspection_id === "string" && !!r.inspection_id && r.inspection_id.length <= 400 &&
    r.inspection_id.indexOf("|") < 0 && r.key === [parent.agency, parent.id1, parent.id2, parent.id3, r.inspection_id].join("|") &&
    arrivalText(r.actual_text === undefined ? null : r.actual_text, 801) && arrivalReviewProjectedOk(r.projected);
}

// Read /arrival_review.json. Returns {ok: true, review} or {ok: false,
// problem}; a malformed answer is refused whole.
function parseArrivalReview(obj, expectedDate){
  function no(problem){ return {ok: false, problem: problem}; }
  if (!obj || typeof obj !== "object" || obj.format !== "DashboardArrivalReview" || obj.schema !== 1) {
    return no("not a supported results answer");
  }
  if (typeof obj.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(obj.date)) return no("the answer has no day");
  var dayMs = Date.parse(obj.date + "T12:00:00Z");
  if (!isFinite(dayMs) || new Date(dayMs).toISOString().slice(0, 10) !== obj.date ||
      (expectedDate && obj.date !== expectedDate)) return no("the answer is for another or invalid day");
  if (obj.state === "failed") return {ok: true, review: {date: obj.date, failed: true, category: String(obj.category || "unknown")}};
  if (obj.state !== "complete" && obj.state !== "no_projection") return no("the answer state is unknown");
  if (!Array.isArray(obj.rows) || !Array.isArray(obj.unentered) || !Array.isArray(obj.inspectors) ||
      !obj.summary || typeof obj.summary !== "object") return no("the answer has no rows");
  if (obj.rows.length > CONFIG.ARRIVALS.MAX_REVIEW_RESULTS || obj.unentered.length > CONFIG.ARRIVALS.MAX_STOPS ||
      obj.inspectors.length > CONFIG.ARRIVALS.MAX_REVIEW_RESULTS + CONFIG.ARRIVALS.MAX_STOPS) {
    return no("the answer has more inspections than allowed");
  }
  var model = obj.model;
  if (!model || ARRIVAL_MODEL_STATES.indexOf(model.state) < 0 || !arrivalContractsMatch(obj.engine) ||
      (model.state === "ready" && !arrivalModelIdentityOk(model.identity, obj.engine)) || obj.flag_minutes !== 45) {
    return no("the comparison model or rule is unsupported");
  }
  var keys = Object.create(null), owners = Object.create(null);
  function place(r){
    if (keys[r.key]) return false;
    keys[r.key] = true;
    if (r.inspector_id) owners[r.inspector_id] = true;
    return true;
  }
  for (var i = 0; i < obj.rows.length; i++) {
    var r = obj.rows[i];
    if (!arrivalReviewStopOk(r) || !place(r) || ARRIVAL_REVIEW_RESULTS.indexOf(r.result) < 0 ||
        typeof r.flag !== "boolean" || typeof r.type_changed !== "boolean" ||
        !(r.actual === null || (r.actual && arrivalMinutes(r.actual.minutes) && ARRIVAL_TIME_RE.test(r.actual.time || ""))) ||
        !(r.reason === null || typeof r.reason === "string") ||
        !arrivalText(r.projected_type === undefined ? null : r.projected_type) ||
        !arrivalText(r.result_type === undefined ? null : r.result_type)) {
      return no("a result row is malformed");
    }
    var compared = r.result === "within" || r.result === "outside";
    if (compared !== !!(r.projected && r.actual && arrivalReviewNumber(r.diff) && arrivalReviewNumber(r.outside_by))) {
      return no("a result row's comparison is incomplete");
    }
    if ((compared && model.state !== "ready") || (r.projected && model.state !== "ready") ||
        (!compared && (r.diff !== null || r.outside_by !== null || r.flag)) ||
        (r.result === "within" && r.outside_by !== 0) || (r.result === "outside" && r.outside_by <= 0) ||
        r.flag !== (r.result === "outside" && r.outside_by > obj.flag_minutes)) return no("a comparison is inconsistent");
  }
  for (var u = 0; u < obj.unentered.length; u++) {
    if (!arrivalReviewStopOk(obj.unentered[u]) || !place(obj.unentered[u]) || !obj.unentered[u].projected ||
        model.state !== "ready") return no("a projected stop is malformed");
  }
  var counts = ["completed", "matched", "within", "outside", "flagged", "no_projection", "not_usable", "unentered"];
  if (!counts.every(function(f){ return arrivalReviewCount(obj.summary[f]); })) return no("the summary is malformed");
  function consistent(summary, rows, unentered){
    function n(result){ return rows.filter(function(r){ return r.result === result; }).length; }
    var within = n("within"), outside = n("outside"), matched = within + outside;
    return summary.completed === rows.length && summary.matched === matched && summary.within === within &&
      summary.outside === outside && summary.no_projection === n("no_projection") && summary.not_usable === n("not_usable") &&
      summary.flagged === rows.filter(function(r){ return r.flag; }).length && summary.unentered === unentered.length &&
      (matched ? arrivalReviewNumber(summary.within_share) && Math.abs(summary.within_share - within / matched) <= 0.000501 &&
        arrivalReviewNumber(summary.mean_diff) && arrivalReviewNumber(summary.mean_abs) && summary.mean_abs >= 0
        : summary.within_share === null && summary.mean_diff === null && summary.mean_abs === null);
  }
  if (!consistent(obj.summary, obj.rows, obj.unentered)) return no("the summary does not match its inspections");
  var inspectors = Object.create(null);
  for (var k = 0; k < obj.inspectors.length; k++) {
    var ins = obj.inspectors[k];
    if (!ins || typeof ins.inspector_id !== "string" || !ins.inspector_id || inspectors[ins.inspector_id] ||
        !arrivalText(ins.inspector_name === undefined ? null : ins.inspector_name, 801) ||
        !consistent(ins, obj.rows.filter(function(r){ return r.inspector_id === ins.inspector_id; }),
          obj.unentered.filter(function(r){ return r.inspector_id === ins.inspector_id; }))) {
      return no("an inspector summary is malformed");
    }
    inspectors[ins.inspector_id] = true;
  }
  if (Object.keys(inspectors).length !== Object.keys(owners).length ||
      Object.keys(owners).some(function(who){ return !inspectors[who]; })) return no("an inspector summary is missing");
  return {ok: true, review: {date: obj.date, failed: false, state: obj.state, model: model,
    calculated_at: obj.calculated_at, source: obj.source || {}, flagMinutes: obj.flag_minutes || 45,
    rows: obj.rows, unentered: obj.unentered, summary: obj.summary, inspectors: obj.inspectors}};
}

// "+12 min" (entered later than projected), "-8 min", "0 min".
function arrivalSignedMinutes(v){
  if (!arrivalReviewNumber(v)) return "";
  var n = Math.round(v);
  return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n) + " min";
}

function arrivalShare(v){ return arrivalReviewNumber(v) ? Math.round(v * 100) + "%" : "–"; }

// What `opts` ({inspector, show}) keeps. Pure.
function arrivalReviewShown(row, opts){
  opts = opts || {};
  if (opts.inspector && row.inspector_id !== opts.inspector) return false;
  if (opts.show === "outside") return row.result === "outside";
  if (opts.show === "flag") return !!row.flag;
  if (opts.show === "no_projection") return row.result === "no_projection" || row.result === "not_usable" || !row.result;
  return true;
}

function arrivalReviewWindowHtml(row, flagMinutes){
  if (row.result === "within") return '<span class="arr-rv-in">Within</span>';
  if (row.result === "outside") {
    return '<span class="' + (row.flag ? "arr-flag" : "arr-low") + '" title="' +
      (row.flag ? "More than " + esc(String(flagMinutes)) + " minutes outside the window" : "Outside the window") + '">' +
      "Outside by " + esc(String(row.outside_by)) + " min</span>";
  }
  if (row.result === "not_usable") return '<span class="arr-none">' + esc(ARRIVAL_REVIEW_REASON_TEXT[row.reason] || "Not usable") + '</span>';
  return '<span class="arr-none">No projection</span>';
}

function arrivalReviewRowHtml(row, flagMinutes){
  var p = row.projected;
  var permit = renderPermitIdLink({record_id: row.parent.record_id, accela_id1: row.parent.id1,
    accela_id2: row.parent.id2, accela_id3: row.parent.id3});
  var type = [row.inspection_type, row.inspection_category].filter(Boolean).join(" · ") || "Type not given";
  return '<tr data-stop="' + esc(row.key) + '" data-record-id="' + esc(row.parent.record_id) + '"' +
    (row.flag ? ' class="arr-rv-flagged"' : "") + '>' +
    '<td class="arr-rv-t">' + (row.actual ? esc(row.actual.time) : '<span class="arr-none">–</span>') + '</td>' +
    '<td class="arr-rv-t">' + (p ? esc(p.projected) + '<span class="arr-window">' + esc(p.earliest) + "–" + esc(p.latest) + '</span>' : "–") + '</td>' +
    '<td class="arr-rv-t">' + (row.diff === null || row.diff === undefined ? "" : esc(arrivalSignedMinutes(row.diff))) + '</td>' +
    '<td>' + arrivalReviewWindowHtml(row, flagMinutes) + '</td>' +
    '<td>' + esc(row.address || "No address") + '</td>' +
    '<td>' + permit + '</td>' +
    '<td class="arr-type">' + esc(type) +
      (row.type_changed ? ' <span class="arr-low" title="Paired with the projected stop at the same site: the type was changed on site">Was ' +
        esc(row.projected_type || "another type") + '</span>' : "") + '</td>' +
    '<td class="arr-status">' + esc(row.result_type || row.status || "") + '</td></tr>';
}

var ARRIVAL_REVIEW_HEAD = '<thead><tr><th scope="col">Entered</th><th scope="col">Projected · window</th>' +
  '<th scope="col">Difference</th><th scope="col">Window</th><th scope="col">Address</th><th scope="col">Permit</th>' +
  '<th scope="col">Type</th><th scope="col">Result</th></tr></thead>';

// The whole view's HTML (pure). `opts`: {inspector, show}.
function arrivalReviewHtml(review, opts){
  opts = opts || {};
  if (!review) return '<div class="arr-board"><div class="arr-trust"><p>Choose a day to compare.</p></div></div>';
  if (review.failed) {
    var why = review.category === "not_verified"
      ? "Earlier days need the live inspection source on this computer."
      : "That day's routes or results could not be read. Try Read again; if it keeps failing, tell the maintainer.";
    return '<div class="arr-board"><div class="arr-trust"><p>' + esc(why) + '</p></div></div>';
  }
  var s = review.summary, out = ['<div class="arr-board">'], lines = [];
  var id = review.model && review.model.identity;
  if (review.state === "no_projection" || !id) {
    lines.push("No projection model is in use on this computer, so the entered results are listed without projected times.");
  } else {
    lines.push("The morning projection for " + review.date + ", calculated again from that day's route sheet with model " +
      id.model_version + " (" + id.short_hash + "), the one in use now.");
  }
  lines.push("Entered is when the result was entered in Accela, which can be after the arrival. " +
    "Difference is entered minus projected: positive means later than projected.");
  if (opts.inspector || opts.show) lines.push("Summary counts cover the full day; your choices narrow the inspection rows below.");
  out.push('<div class="arr-trust">' + lines.map(function(l){ return '<p>' + esc(l) + '</p>'; }).join("") + '</div>');
  function tile(n, label, cls){
    return '<div class="m-tile' + (cls ? " " + cls : "") + '"><span class="m-n">' + esc(String(n)) + '</span><span class="m-l">' + esc(label) + '</span></div>';
  }
  out.push('<div class="m-tiles arr-rv-tiles">' +
    tile(s.completed, "completed inspections") + tile(s.matched, "matched to a projection") +
    tile(arrivalShare(s.within_share), s.within + " within the window", "m-done") +
    tile(s.outside, "outside the window", s.outside ? "m-unassigned" : "m-muted") +
    tile(s.mean_diff === null || s.mean_diff === undefined ? "–" : arrivalSignedMinutes(s.mean_diff), "average difference", "m-muted") +
    tile(s.mean_abs === null || s.mean_abs === undefined ? "–" : Math.round(s.mean_abs) + " min", "average miss", "m-muted") +
    tile(s.flagged, "more than " + review.flagMinutes + " min outside", s.flagged ? "m-alert" : "m-muted") +
    tile(s.no_projection + s.not_usable, "entered, not compared", "m-muted") +
    tile(s.unentered, "projected, no result", "m-muted") + '</div>');
  if (review.inspectors.length) {
    out.push('<div class="arr-acc-wrap"><table class="arr-acc arr-rv-sum"><thead><tr><th scope="col">Inspector</th>' +
      ["Completed", "Matched", "Within", "Outside", "% within", "Average difference", "Average miss",
       "More than " + review.flagMinutes + " min", "Projected, no result"].map(function(h){ return '<th scope="col">' + esc(h) + '</th>'; }).join("") +
      '</tr></thead><tbody>' + review.inspectors.map(function(ins){
        return '<tr><th scope="row">' + esc(ins.inspector_name || ins.inspector_id) +
          (ins.inspector_name ? ' <span class="arr-acc-note">' + esc(ins.inspector_id) + '</span>' : "") + '</th>' +
          '<td>' + ins.completed + '</td><td>' + ins.matched + '</td><td>' + ins.within + '</td><td>' + ins.outside + '</td>' +
          '<td>' + esc(arrivalShare(ins.within_share)) + '</td><td>' + esc(arrivalSignedMinutes(ins.mean_diff) || "–") + '</td>' +
          '<td>' + esc(arrivalReviewNumber(ins.mean_abs) ? Math.round(ins.mean_abs) + " min" : "–") + '</td>' +
          '<td>' + ins.flagged + '</td><td>' + ins.unentered + '</td></tr>';
      }).join("") + '</tbody></table></div>');
  }
  var compared = Object.create(null), order = [], extra = [];
  review.rows.forEach(function(r){
    if (!arrivalReviewShown(r, opts)) return;
    if ((r.result === "within" || r.result === "outside" || r.result === "not_usable") && r.inspector_id) {
      if (!compared[r.inspector_id]) { compared[r.inspector_id] = []; order.push(r.inspector_id); }
      compared[r.inspector_id].push(r);
    } else {
      extra.push(r);
    }
  });
  var names = Object.create(null);
  review.inspectors.forEach(function(ins){ names[ins.inspector_id] = ins.inspector_name; });
  function group(key, heading, meta, rows, cls){
    out.push('<section class="arr-group' + (cls ? " " + cls : "") + '" data-group="' + esc(key) + '"><h3>' + esc(heading) + '</h3>' +
      '<p class="arr-group-meta">' + esc(meta) + '</p><div class="arr-acc-wrap"><table class="arr-rv">' + ARRIVAL_REVIEW_HEAD +
      '<tbody>' + rows.map(function(r){ return arrivalReviewRowHtml(r, review.flagMinutes); }).join("") + '</tbody></table></div></section>');
  }
  order.forEach(function(who){
    var rows = compared[who], within = rows.filter(function(r){ return r.result === "within"; }).length;
    var matched = rows.filter(function(r){ return r.result === "within" || r.result === "outside"; }).length;
    group("i:" + who, (names[who] || who) + (names[who] ? " · " + who : ""),
      arrivalCount(rows.length, "inspection") + " · " + within + " of " + matched + " within the window", rows);
  });
  if (extra.length) {
    group("noproj", "Entered, no projection", arrivalCount(extra.length, "inspection") +
      " with an entered result and no projected stop (not on a projected route, or a route without times)", extra, "arr-unassigned");
  }
  // Projected stops with no result have no window to be outside of: they
  // show with every inspection and with "No projection", by inspector.
  var unenteredShown = !opts.show || opts.show === "no_projection";
  var unentered = !unenteredShown ? [] : review.unentered.filter(function(u){ return arrivalReviewShown(u, {inspector: opts.inspector}); });
  if (unentered.length) {
    out.push('<section class="arr-group arr-unassigned" data-group="unentered"><h3>Projected, no result entered</h3>' +
      '<p class="arr-group-meta">' + esc(arrivalCount(unentered.length, "stop") + " on the route sheet with a projected time and no entered result that day") + '</p>' +
      '<div class="arr-acc-wrap"><table class="arr-rv"><thead><tr><th scope="col">Inspector</th><th scope="col">Projected · window</th>' +
      '<th scope="col">Address</th><th scope="col">Permit</th><th scope="col">Type</th><th scope="col">Status</th></tr></thead><tbody>' +
      unentered.map(function(u){
        return '<tr data-stop="' + esc(u.key) + '" data-record-id="' + esc(u.parent.record_id) + '"><td>' + esc(u.inspector_name || u.inspector_id || "") + '</td>' +
          '<td class="arr-rv-t">' + esc(u.projected.projected) + '<span class="arr-window">' + esc(u.projected.earliest) + "–" + esc(u.projected.latest) + '</span></td>' +
          '<td>' + esc(u.address || "No address") + '</td><td>' + renderPermitIdLink({record_id: u.parent.record_id, accela_id1: u.parent.id1,
            accela_id2: u.parent.id2, accela_id3: u.parent.id3}) + '</td>' +
          '<td class="arr-type">' + esc([u.inspection_type, u.inspection_category].filter(Boolean).join(" · ")) + '</td>' +
          '<td class="arr-status">' + esc(u.status || "") + '</td></tr>';
      }).join("") + '</tbody></table></div></section>');
  }
  if (!review.rows.length && !review.unentered.length) {
    out.push('<p class="arr-empty">No routed or completed inspections were found for ' + esc(review.date) + '.</p>');
  } else if (!order.length && !extra.length && !unentered.length) {
    out.push('<p class="arr-empty">No inspection matches these choices.</p>');
  }
  out.push('</div>');
  return out.join("");
}

// The shown inspections as Copy list rows, in the spreadsheet's columns.
// Pure.
function arrivalReviewCopyRows(review, opts){
  if (!review || review.failed) return [];
  return review.rows.filter(function(r){ return arrivalReviewShown(r, opts); }).map(function(r){
    var p = r.projected, compared = r.result === "within" || r.result === "outside";
    return [r.inspector_id || "", r.inspector_name || "", r.parent.record_id, r.address || "", r.inspection_type || "",
      r.inspection_category || "", p ? p.projected : "", p ? p.earliest : "", p ? p.latest : "",
      r.actual ? r.actual.time : (r.actual_text || ""), compared ? r.diff : "", compared ? Math.abs(r.diff) : "",
      r.result === "within" ? "Within" : r.result === "outside" ? "Outside" :
        r.result === "not_usable" ? (ARRIVAL_REVIEW_REASON_TEXT[r.reason] || "Not usable") : "No Projection",
      compared ? r.outside_by : "", r.flag ? "FLAG" : "", r.type_changed ? "Yes (projected " + (r.projected_type || "") + ")" : "",
      r.result_type || r.status || ""];
  });
}

// ---------------------------------------------------------------------------
// On the page: the switch between the two views, the day, and the reader.
// ---------------------------------------------------------------------------

var ARV = {mode: "today", review: null, problem: "", loading: false, gen: 0, wired: false};

function arrivalReviewOpts(){
  function val(id){ var el = document.getElementById(id); return el ? el.value : ""; }
  return {inspector: val("arrReviewInspector"), show: val("arrReviewShow")};
}

function arrivalsSetMode(mode){
  ARV.mode = mode === "review" ? "review" : "today";
  var review = ARV.mode === "review";
  var today = document.getElementById("arrToday"), past = document.getElementById("arrReview");
  if (today) today.hidden = review;
  if (past) past.hidden = !review;
  var a = document.getElementById("arrModeToday"), b = document.getElementById("arrModeReview");
  if (a) a.setAttribute("aria-pressed", review ? "false" : "true");
  if (b) b.setAttribute("aria-pressed", review ? "true" : "false");
  var title = document.getElementById("arrivalsTitle");
  if (title) title.textContent = review ? "Earlier day's inspection results" : "Today's inspections";
  if (review && !ARV.review && !ARV.loading) arrivalReviewLoad();
  if (review) renderArrivalReview();
}

function arrivalReviewLoad(){
  var input = document.getElementById("arrReviewDate");
  var date = input && input.value ? input.value : "";
  var gen = ++ARV.gen;
  ARV.loading = true;
  renderArrivalReview();
  return arrivalsFetchJson("arrival_review.json" + (date ? "?date=" + encodeURIComponent(date) : "")).then(function(body){
    if (gen !== ARV.gen) return;
    var read = parseArrivalReview(body, date);
    ARV.review = read.ok ? read.review : null;
    ARV.problem = read.ok ? "" : read.problem;
  }, function(err){
    if (gen !== ARV.gen) return;
    ARV.review = null;
    ARV.problem = err && err.body && err.body.message ? String(err.body.message) : "the local dashboard did not answer";
  }).then(function(){
    if (gen !== ARV.gen) return;
    ARV.loading = false;
    renderArrivalReview();
  });
}

function arrivalReviewDateLimits(){
  var input = document.getElementById("arrReviewDate"), today = chicagoDateIso();
  if (!input || !today) return;
  var day = Date.parse(today + "T12:00:00Z");
  input.max = new Date(day - 86400000).toISOString().slice(0, 10);
  input.min = new Date(day - 62 * 86400000).toISOString().slice(0, 10);
}

function renderArrivalReview(){
  var body = document.getElementById("arrReviewBody");
  if (!body) return;
  var r = ARV.review;
  if (r && !r.failed) {
    var input = document.getElementById("arrReviewDate");
    if (input && !input.value) input.value = r.date;
    var who = r.inspectors.map(function(i){ return i.inspector_id; });
    var sel = document.getElementById("arrReviewInspector");
    if (sel && sel.getAttribute("data-values") !== who.join("\u0001")) {
      var keep = sel.value;
      sel.innerHTML = '<option value="">All inspectors</option>' + r.inspectors.map(function(i){
        return '<option value="' + esc(i.inspector_id) + '">' + esc((i.inspector_name || i.inspector_id) + (i.inspector_name ? " (" + i.inspector_id + ")" : "")) + '</option>';
      }).join("");
      sel.setAttribute("data-values", who.join("\u0001"));
      sel.value = who.indexOf(keep) >= 0 ? keep : "";
    }
  }
  var fresh = document.getElementById("arrReviewFresh");
  if (fresh) fresh.textContent = ARV.loading ? "Reading results; any values below are from the previous read…"
    : r && !r.failed ? "Results for " + r.date + " · calculated " + arrivalClock(r.calculated_at) + " CT" : "";
  if (ARV.loading && !r) body.innerHTML = '<div class="arr-board"><div class="arr-trust"><p>Reading that day\'s routes and results…</p></div></div>';
  else if (ARV.problem) body.innerHTML = '<div class="arr-board"><div class="arr-trust"><p>' + esc("That day's results could not be read (" + ARV.problem + ").") + '</p></div></div>';
  else body.innerHTML = arrivalReviewHtml(r, arrivalReviewOpts());
  var btn = document.getElementById("arrReviewRefresh");
  if (btn) btn.disabled = !!ARV.loading;
}

function arrivalReviewCopy(btn){
  var rows = arrivalReviewCopyRows(ARV.review, arrivalReviewOpts());
  if (!rows.length) { flashLabel(btn, "Nothing to copy", 4000); return; }
  copyTable(listCopyTable(rows, ARRIVAL_REVIEW_COPY_COLUMNS), function(ok){
    flashLabel(btn, ok ? "Copied " + arrivalCount(rows.length, "inspection") : "Could not copy", 4000);
  });
}

function arrivalReviewWire(){
  if (ARV.wired) return;
  ARV.wired = true;
  arrivalReviewDateLimits();
  function on(id, ev, fn){ var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); }
  on("arrModeToday", "click", function(){ arrivalsSetMode("today"); });
  on("arrModeReview", "click", function(){ arrivalsSetMode("review"); });
  on("arrReviewDate", "change", function(){ ARV.review = null; arrivalReviewLoad(); });
  on("arrReviewInspector", "change", renderArrivalReview);
  on("arrReviewShow", "change", renderArrivalReview);
  on("arrReviewRefresh", "click", function(){ arrivalReviewLoad(); });
  on("arrReviewPrint", "click", function(){ window.print(); });
  var copyBtn = document.getElementById("arrReviewCopy");
  if (copyBtn) copyBtn.addEventListener("click", function(){ arrivalReviewCopy(copyBtn); });
  on("arrReviewBody", "click", function(ev){
    var link = ev.target.closest("a.pid");
    if (link) { openPermitLink(link, ev); return; }
    var copy = ev.target.closest(".pid-copy");
    if (copy) copyPermitNumber(copy, ev);
  });
}
