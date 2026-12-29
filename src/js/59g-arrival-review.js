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
// strictly and lays it out in the board's own style: summary tiles (three
// of them filters), one row per inspector with a total for everyone, then
// each inspector's inspections (6.82: compared or not, by name), the entered
// results with no inspector, the projected stops with no result, and the
// cancelled and rescheduled inspections (D-39), which have no projection.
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
  rescheduled: "Rescheduled",
  same_time_apart: "Same minute as an inspection at another site"
};
// D-23: Accela cleared the route order of stops entered before this one (or
// of any, for a stop with no result), so its calculated time was wrong.
var ARRIVAL_REVIEW_CLEARED = "orders_cleared";
var ARRIVAL_REVIEW_CLEARED_TEXT = "Accela cleared the route order of other stops on this route";
// D-39: a cancelled or rescheduled inspection has no projected time; its
// reason says which.
function arrivalReviewCalledOff(row){ return row.reason === "cancelled" || row.reason === "rescheduled"; }
// 6.82: the four inspection categories the comparison is shown in
// (arrival_review.category_group folds Accela's spellings into these).
var ARRIVAL_REVIEW_CATEGORIES = ARRIVAL_CATEGORIES;
var ARRIVAL_REVIEW_COPY_COLUMNS = ["Inspector", "Permit Number", "Site Address", "Inspection Type", "Category",
  "Projected Arrival", "Earliest Projected", "Latest Projected", "Actual Arrival",
  "Difference (Actual - Projected, min)", "Inspection Status", "Within / Outside", "Outside Window By (min)"];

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
    arrivalText(r.actual_text === undefined ? null : r.actual_text, 801) && arrivalReviewProjectedOk(r.projected) &&
    ARRIVAL_REVIEW_CATEGORIES.indexOf(r.category) >= 0;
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
  if (obj.source && obj.source.order_cleared !== undefined &&
      (!arrivalReviewCount(obj.source.order_cleared) || obj.source.order_cleared > CONFIG.ARRIVALS.MAX_STOPS)) {
    return no("the cleared order count is invalid");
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
        !(r.same_minute === undefined || typeof r.same_minute === "boolean") ||
        !(r.actual === null || (r.actual && arrivalMinutes(r.actual.minutes) && ARRIVAL_TIME_RE.test(r.actual.time || ""))) ||
        !(r.reason === null || typeof r.reason === "string") ||
        (r.reason === ARRIVAL_REVIEW_CLEARED && (r.result !== "no_projection" || r.projected)) ||
        (arrivalReviewCalledOff(r) && r.result !== "not_usable") ||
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
    // A stop with no time says why (D-23); any other must have one.
    if (!arrivalReviewStopOk(obj.unentered[u]) || !place(obj.unentered[u]) ||
        !obj.unentered[u].projected !== (obj.unentered[u].reason === ARRIVAL_REVIEW_CLEARED) || arrivalReviewCalledOff(obj.unentered[u]) ||
        model.state !== "ready") return no("a projected stop is malformed");
  }
  // D-39: with or without a model, and never in the summary. Sent only on a
  // day that has some.
  var calledOff = obj.called_off === undefined ? [] : obj.called_off;
  if (!Array.isArray(calledOff) || calledOff.length > CONFIG.ARRIVALS.MAX_STOPS || !calledOff.every(function(c){
    if (!arrivalReviewStopOk(c) || keys[c.key] || c.projected || !arrivalReviewCalledOff(c)) return false;
    return keys[c.key] = true;
  })) return no("a cancelled or rescheduled inspection is malformed");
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
    rows: obj.rows, unentered: obj.unentered, calledOff: calledOff, summary: obj.summary, inspectors: obj.inspectors}};
}

// Entered times that look like an AM/PM slip (arrival_actuals: before
// 6:00 AM or from 7:00 PM, so probably PM typed as AM or the reverse).
// 6.89 (maintainer): they are listed together in their own "AM/PM" group,
// ahead of the inspectors, every one highlighted, so they get checked and
// corrected in Accela; they are not repeated in their inspector's table.
function arrivalReviewAmPm(row){ return row.reason === "am_pm"; }

// "+12 min" (entered later than projected), "-8 min", "0 min".
function arrivalSignedMinutes(v){
  if (!arrivalReviewNumber(v)) return "";
  var n = Math.round(v);
  return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n) + " min";
}

function arrivalShare(v){ return arrivalReviewNumber(v) ? Math.round(v * 100) + "%" : "–"; }

// The name staff know an inspector by (6.82: names only; the Accela code
// only when no name came with the day's routes).
function arrivalReviewWho(id, name){ return name || id || ""; }

// The inspectors with a line in the summary, and those the day knows only from
// a cancelled or rescheduled inspection. Pure.
function arrivalReviewPeople(review){
  var known = Object.create(null), out = review.inspectors.slice();
  out.forEach(function(ins){ known[ins.inspector_id] = true; });
  (review.calledOff || []).forEach(function(c){
    if (!c.inspector_id || known[c.inspector_id]) return;
    known[c.inspector_id] = true;
    out.push({inspector_id: c.inspector_id, inspector_name: c.inspector_name});
  });
  return out;
}

// Inspectors (`list`: every one of the day's when left out) in the order of
// their names. Pure.
function arrivalReviewByName(review, list){
  return (list || arrivalReviewPeople(review)).slice().sort(function(a, b){
    var x = arrivalReviewWho(a.inspector_id, a.inspector_name).toUpperCase();
    var y = arrivalReviewWho(b.inspector_id, b.inspector_name).toUpperCase();
    return x < y ? -1 : x > y ? 1 : a.inspector_id < b.inspector_id ? -1 : 1;
  });
}

// What `opts` ({inspector, show}) keeps of the entered results. Pure.
// "no_projection" keeps every entered result that was not compared (no
// projected stop, or an entered time that could not be used); "unentered"
// keeps only the projected stops with no result, which are not rows.
function arrivalReviewShown(row, opts, names){
  opts = opts || {};
  if (opts.inspector && row.inspector_id !== opts.inspector) return false;
  if (!arrivalReviewSearched(row, opts, names)) return false;
  if (opts.show === "outside") return row.result === "outside";
  if (opts.show === "flag") return !!row.flag;
  if (opts.show === "no_projection") return row.result === "no_projection" || row.result === "not_usable" || !row.result;
  if (opts.show === "unentered" || opts.show === "called_off") return false;
  return true;
}

// The projected stops with no result that `opts` keeps; or (`which`
// "called_off") the cancelled and rescheduled inspections. Pure.
function arrivalReviewUnenteredShown(review, opts, which){
  opts = opts || {};
  which = which || "unentered";
  if (opts.show && opts.show !== which) return [];
  var names = arrivalReviewNames(review);
  return (which === "called_off" ? review.calledOff || [] : review.unentered).filter(function(u){
    return (!opts.inspector || u.inspector_id === opts.inspector) && arrivalReviewSearched(u, opts, names);
  });
}

function arrivalReviewNames(review){
  var names = Object.create(null);
  arrivalReviewPeople(review).forEach(function(ins){ names[ins.inspector_id] = ins.inspector_name; });
  return names;
}

function arrivalReviewActualTime(row){
  return arrivalReviewCalledOff(row) ? "" : row.actual ? row.actual.time : (row.actual_text || "");
}

// 6.83: the shared Inspections search (arrivalSearchMatch): every word in
// one of the row's columns or its inspector's name. Pure.
function arrivalReviewSearched(row, opts, names){
  if (!String(opts.search || "").trim()) return true;
  return arrivalSearchMatch([row.parent.record_id, row.address, row.inspector_id, row.inspector_name,
    names && names[row.inspector_id], row.inspection_type, row.projected_type, row.category, row.status,
    arrivalReviewActualTime(row)], opts.search);
}
var ARRIVAL_MARK_REVIEW = ".arr-group h3, table.arr-rv tbody td";

// A difference big enough to look at first (6.82): more than
// CONFIG.ARRIVALS.REVIEW_ALERT_MINUTES either way.
function arrivalReviewAlert(row){
  return arrivalReviewNumber(row.diff) && Math.abs(row.diff) > CONFIG.ARRIVALS.REVIEW_ALERT_MINUTES;
}

function arrivalReviewWindowHtml(row, flagMinutes){
  if (row.result === "within") return '<span class="arr-rv-in">Within</span>';
  if (row.result === "outside") {
    return '<span class="' + (row.flag ? "arr-flag" : "arr-low") + '" title="' +
      (row.flag ? "More than " + esc(String(flagMinutes)) + " minutes outside the window" : "Outside the window") + '">' +
      "Outside by " + esc(String(row.outside_by)) + " min</span>";
  }
  if (row.result === "not_usable") return '<span class="arr-none">' + esc(ARRIVAL_REVIEW_REASON_TEXT[row.reason] || "Not usable") + '</span>';
  return '<span class="arr-none">' + esc(arrivalReviewNoProjection(row)) + '</span>';
}

// "No projection", with the reason when a cleared route order removed it;
// a cancelled or rescheduled inspection says only that.
function arrivalReviewNoProjection(row){
  if (arrivalReviewCalledOff(row)) return ARRIVAL_REVIEW_REASON_TEXT[row.reason];
  return "No projection" + (row.reason === ARRIVAL_REVIEW_CLEARED ? ": " + ARRIVAL_REVIEW_CLEARED_TEXT : "");
}

function arrivalReviewPermitHtml(row){
  return renderPermitIdLink(arrivalRecord(row));
}

function arrivalReviewProjectedHtml(p){
  return p ? esc(p.projected) + '<span class="arr-window">' + esc(p.earliest) + "–" + esc(p.latest) + '</span>'
    : '<span class="arr-none">No projection</span>';
}

// One entered inspection, in the 6.82 column order: Permit, Site address,
// Inspection type, Category, Projected arrival, Actual arrival, Difference,
// Inspection status (Accela's own words), Within / outside. `who` (the AM/PM
// group, which mixes inspectors) adds an Inspector column first.
function arrivalReviewRowHtml(row, flagMinutes, who){
  var actual = arrivalReviewActualTime(row);
  var cls = [];
  if (row.flag) cls.push("arr-rv-flagged");
  if (arrivalReviewAlert(row)) cls.push("arr-rv-alert");
  if (arrivalReviewAmPm(row)) cls.push("arr-rv-ampm");
  return '<tr data-stop="' + esc(row.key) + '" data-record-id="' + esc(row.parent.record_id) + '"' +
    (cls.length ? ' class="' + cls.join(" ") + '"' : "") + '>' +
    (who === undefined ? "" : '<td>' + esc(who) + '</td>') +
    '<td>' + arrivalReviewPermitHtml(row) + '</td>' +
    '<td>' + esc(row.address || "No address") + '</td>' +
    '<td class="arr-type">' + esc(row.inspection_type || "Type not given") +
      (row.type_changed ? ' <span class="arr-low" title="Paired with the projected stop at the same site: the type was changed on site">Was ' +
        esc(row.projected_type || "another type") + '</span>' : "") + '</td>' +
    '<td>' + esc(row.category) + '</td>' +
    '<td class="arr-rv-t">' + arrivalReviewProjectedHtml(row.projected) + '</td>' +
    '<td class="arr-rv-t">' + (actual ? esc(actual) : '<span class="arr-none">–</span>') +
      (actual && row.same_minute ? '<span class="arr-window" title="Another site has a result entered in the same minute; this one is still compared with its projection">Same minute as another site</span>' : "") + '</td>' +
    '<td class="arr-rv-t">' + (arrivalReviewNumber(row.diff) ? esc(arrivalSignedMinutes(row.diff)) : "") + '</td>' +
    '<td class="arr-status">' + esc(row.status || "") + '</td>' +
    '<td>' + arrivalReviewWindowHtml(row, flagMinutes) + '</td></tr>';
}

// 6.83: the explanations once in a box above the tables are the column
// names' tooltips (the maintainer: the box was not for staff).
var ARRIVAL_REVIEW_HEAD_TIPS = {
  "Projected Arrival": "The morning's projected time and its window, calculated again with the model in use now",
  "Actual Arrival": "When the result was entered in Accela, which can be after the arrival",
  "Difference": "Actual minus projected: positive means later than projected"
};
function arrivalReviewHead(withInspector){
  return '<thead><tr>' + (withInspector ? ["Inspector"] : []).concat(["Permit", "Site Address", "Inspection Type", "Category",
    "Projected Arrival", "Actual Arrival", "Difference", "Inspection Status", "Within / Outside"]).map(function(h){
      return '<th scope="col"' + (ARRIVAL_REVIEW_HEAD_TIPS[h] ? ' title="' + esc(ARRIVAL_REVIEW_HEAD_TIPS[h]) + '"' : "") + '>' + esc(h) + '</th>';
    }).join("") + '</tr></thead>';
}
var ARRIVAL_REVIEW_HEAD = arrivalReviewHead(false);

// The tiles that are also filters: each sets the Show choice (and a
// second press clears it).
var ARRIVAL_REVIEW_TILE_FILTERS = ["flag", "no_projection", "unentered", "called_off"];

// The whole view's HTML (pure). `opts`: {inspector, show}.
// The day's figures as tiles (the one for cancelled and rescheduled
// inspections only on a day that has some); the last ones filter the list (`show` is the
// one pressed). Pure.
function arrivalReviewTilesHtml(s, flagMinutes, show, calledOff){
  function tile(n, label, cls, filter){
    var inner = '<span class="m-n">' + esc(String(n)) + '</span><span class="m-l">' + esc(label) + '</span>';
    if (!filter) return '<div class="m-tile' + (cls ? " " + cls : "") + '">' + inner + '</div>';
    var on = show === filter;
    return '<button type="button" class="m-tile arr-rv-filter' + (cls ? " " + cls : "") + '" data-show="' + esc(filter) +
      '" aria-pressed="' + (on ? "true" : "false") + '" title="' + esc(on ? "Show Every Inspection" : "Show Only These") + '">' + inner + '</button>';
  }
  return '<div class="m-tiles arr-rv-tiles">' +
    tile(s.completed, "Results Entered") + tile(s.matched, "Matched To A Projection") +
    tile(arrivalShare(s.within_share), s.within + " Within The Window", "m-done") +
    tile(s.outside, "Outside The Window", s.outside ? "m-unassigned" : "m-muted") +
    tile(s.mean_diff === null || s.mean_diff === undefined ? "–" : arrivalSignedMinutes(s.mean_diff), "Average Difference", "m-muted") +
    tile(s.mean_abs === null || s.mean_abs === undefined ? "–" : Math.round(s.mean_abs) + " min", "Average Miss", "m-muted") +
    tile(s.flagged, "More Than " + flagMinutes + " Min Outside", s.flagged ? "m-alert" : "m-muted", "flag") +
    tile(s.no_projection + s.not_usable, "Entered, Not Compared", "m-muted", "no_projection") +
    tile(s.unentered, "Projected, No Result", "m-muted", "unentered") +
    (calledOff ? tile(calledOff, "Cancelled Or Rescheduled", "m-muted", "called_off") : "") + '</div>';
}

// One row per inspector and the day's total. Pure.
function arrivalReviewSummaryHtml(byName, total, flagMinutes){
  function sumCells(x){
    return '<td>' + x.completed + '</td><td>' + x.matched + '</td><td>' + x.within + '</td><td>' + x.outside + '</td>' +
      '<td>' + esc(arrivalShare(x.within_share)) + '</td><td>' + esc(arrivalSignedMinutes(x.mean_diff) || "–") + '</td>' +
      '<td>' + esc(arrivalReviewNumber(x.mean_abs) ? Math.round(x.mean_abs) + " min" : "–") + '</td>' +
      '<td>' + x.flagged + '</td><td>' + x.unentered + '</td>';
  }
  return '<div class="arr-acc-wrap"><table class="arr-acc arr-rv-sum"><thead><tr><th scope="col">Inspector</th>' +
    ["Results Entered", "Matched", "Within", "Outside", "% Within", "Average Difference", "Average Miss",
     "More Than " + flagMinutes + " Min", "Projected, No Result"].map(function(h){ return '<th scope="col">' + esc(h) + '</th>'; }).join("") +
    '</tr></thead><tbody>' + byName.map(function(ins){
      return '<tr><th scope="row">' + esc(arrivalReviewWho(ins.inspector_id, ins.inspector_name)) + '</th>' + sumCells(ins) + '</tr>';
    }).join("") + '</tbody><tfoot><tr class="arr-acc-total"><th scope="row">All Inspectors</th>' + sumCells(total) +
    '</tr></tfoot></table></div>';
}

// A projected stop with no entered result, or a cancelled or rescheduled one
// (`calledOff`: in their own list, where none stands out). 6.83 (maintainer): a stop no
// longer Scheduled with no result (cancelled, rescheduled, ...) stands out.
// Pure.
function arrivalReviewUnenteredRowHtml(u, names, calledOff){
  var unsched = !calledOff && String(u.status || "").trim().toUpperCase() !== "SCHEDULED";
  return '<tr data-stop="' + esc(u.key) + '" data-record-id="' + esc(u.parent.record_id) + '"' +
    (unsched ? ' class="arr-rv-unsched"' : "") + '>' +
    '<td>' + esc(arrivalReviewWho(u.inspector_id, u.inspector_name || names[u.inspector_id]) || "No inspector") + '</td>' +
    '<td>' + arrivalReviewPermitHtml(u) + '</td><td>' + esc(u.address || "No address") + '</td>' +
    '<td class="arr-type">' + esc(u.inspection_type || "Type not given") + '</td><td>' + esc(u.category) + '</td>' +
    '<td class="arr-rv-t">' + (u.projected ? arrivalReviewProjectedHtml(u.projected)
      : '<span class="arr-none">' + esc(arrivalReviewNoProjection(u)) + '</span>') + '</td>' +
    '<td class="arr-status">' + esc(u.status || "") + '</td></tr>';
}

function arrivalReviewHtml(review, opts){
  opts = opts || {};
  if (!review) return '<div class="arr-board"><div class="arr-trust"><p>Choose a day to compare.</p></div></div>';
  if (review.failed) {
    var why = review.category === "not_verified"
      ? "Earlier days need the live inspection source on this computer."
      : "That day's routes or results could not be read. Try Refresh Results; if it keeps failing, tell the maintainer.";
    return '<div class="arr-board"><div class="arr-trust"><p>' + esc(why) + '</p></div></div>';
  }
  var s = review.summary, out = ['<div class="arr-board">'];
  // Only flag gaps that affect the comparison.
  if (review.state === "no_projection" || !(review.model && review.model.identity)) {
    out.push('<div class="arr-trust"><p>No projected times are available on this computer, so the entered results are listed without them.</p></div>');
  } else if (review.source.order_cleared) {
    out.push('<div class="arr-trust"><p>Accela cleared the route order for ' +
      esc(arrivalCount(review.source.order_cleared, "inspection")) +
      '. These stops have no projected time. Comparisons cover only the remaining route.</p></div>');
  }
  out.push(arrivalReviewTilesHtml(s, review.flagMinutes, opts.show, review.calledOff.length));
  var byName = arrivalReviewByName(review, review.inspectors);
  var names = arrivalReviewNames(review);
  if (byName.length) out.push(arrivalReviewSummaryHtml(byName, s, review.flagMinutes));
  var mine = Object.create(null), nobody = [], ampm = [];
  review.rows.forEach(function(r){
    if (!arrivalReviewShown(r, opts, names)) return;
    if (arrivalReviewAmPm(r)) ampm.push(r);
    else if (r.inspector_id) (mine[r.inspector_id] = mine[r.inspector_id] || []).push(r);
    else nobody.push(r);
  });
  // 6.92: each group folds like Today's routes (its heading is a button).
  var listIndex = 0;
  function start(key, cls, rows, heading){
    var folded = arrivalFolded(opts.collapsed, key), listId = "arv-rows-" + (listIndex++);
    return {id: listId, folded: folded,
      html: arrivalGroupStart(key, (cls || "") + (folded ? " arr-folded" : ""), rows) + arrivalToggleHtml(heading, listId, folded)};
  }
  function wrap(head){ return '<div class="arr-acc-wrap" id="' + head.id + '"' + (head.folded ? " hidden" : "") + '>'; }
  function group(key, heading, meta, rows, cls, withInspector){
    var head = start(key, cls, rows, heading);
    out.push(head.html +
      '<p class="arr-group-meta">' + esc(meta) + '</p>' + wrap(head) + '<table class="arr-rv">' + arrivalReviewHead(withInspector) +
      '<tbody>' + rows.map(function(r){
        return arrivalReviewRowHtml(r, review.flagMinutes,
          withInspector ? arrivalReviewWho(r.inspector_id, r.inspector_name || names[r.inspector_id]) || "No inspector" : undefined);
      }).join("") + '</tbody></table></div></section>');
  }
  var groups = 0;
  if (ampm.length) {
    ampm = arrivalReviewInNameOrder(review, ampm);
    group("ampm", "AM/PM", arrivalCount(ampm.length, "inspection") +
      " whose entered time looks like an AM/PM slip (before 6:00 AM or from 7:00 PM); check the time in Accela",
      ampm, "arr-rv-ampm-group", true);
  }
  byName.forEach(function(ins){
    var who = ins.inspector_id, rows = mine[who];
    if (!rows) return;
    groups++;
    var within = rows.filter(function(r){ return r.result === "within"; }).length;
    var matched = rows.filter(function(r){ return r.result === "within" || r.result === "outside"; }).length;
    group("i:" + who, arrivalReviewWho(who, names[who]),
      arrivalCount(rows.length, "inspection") + " · " + within + " of " + matched + " within the window", rows);
  });
  if (nobody.length) {
    group("nobody", "Entered, no inspector", arrivalCount(nobody.length, "inspection") +
      " with an entered result and no inspector given", nobody, "arr-unassigned");
  }
  // Projected stops with no result have no time to compare: their own list,
  // shown with every inspection or alone.
  function missing(key, heading, meta, list, calledOff){
    var head = start(key, "arr-unassigned", list, heading);
    out.push(head.html + '<p class="arr-group-meta">' + esc(meta) + '</p>' +
      wrap(head) + '<table class="arr-rv"><thead><tr>' + ["Inspector", "Permit", "Site Address", "Inspection Type",
        "Category", "Projected Arrival", "Inspection Status"].map(function(h){ return '<th scope="col">' + esc(h) + '</th>'; }).join("") +
      '</tr></thead><tbody>' +
      list.map(function(u){ return arrivalReviewUnenteredRowHtml(u, names, calledOff); }).join("") +
      '</tbody></table></div></section>');
  }
  var unentered = arrivalReviewUnenteredShown(review, opts);
  if (unentered.length) {
    missing("unentered", "Projected, No Result Entered", arrivalCount(unentered.length, "stop") + " on the route sheet" +
      (unentered.every(function(u){ return u.projected; }) ? " with a projected time and" : " with") + " no entered result that day", unentered);
  }
  var off = arrivalReviewUnenteredShown(review, opts, "called_off");
  if (off.length) {
    missing("called_off", "Cancelled Or Rescheduled", arrivalCount(off.length, "inspection") + " that day, not projected or compared", off, true);
  }
  if (!review.rows.length && !review.unentered.length && !review.calledOff.length) {
    var empty = review.source.routes ? "Route stops were found, but there are no projected times or entered results to show for "
      : "No routed or completed inspections were found for ";
    out.push(arrivalEmptyHtml(empty + arrivalDayText(review.date) + "."));
  } else if (!groups && !nobody.length && !ampm.length && !unentered.length && !off.length) {
    out.push(arrivalEmptyHtml("No inspection matches these choices.", "review"));
  }
  out.push('</div>');
  return out.join("");
}

// `list` by inspector name, those with no inspector last, keeping the
// answer's order within each. Pure.
function arrivalReviewInNameOrder(review, list){
  var rank = Object.create(null);
  arrivalReviewByName(review).forEach(function(ins, i){ rank[ins.inspector_id] = i; });
  function place(r){ return r.inspector_id && rank[r.inspector_id] !== undefined ? rank[r.inspector_id] : 1e9; }
  return list.map(function(r, i){ return {r: r, i: i}; }).sort(function(a, b){
    return place(a.r) - place(b.r) || a.i - b.i;
  }).map(function(x){ return x.r; });
}

// The shown inspections as Copy list rows, in the page's order: the AM/PM
// group (6.89), then by inspector name, then the inspections with no
// inspector, then the projected stops with no result and the cancelled and
// rescheduled inspections when they are shown.
// Pure.
function arrivalReviewCopyRows(review, opts){
  if (!review || review.failed) return [];
  var names = arrivalReviewNames(review);
  function inOrder(list){ return arrivalReviewInNameOrder(review, list); }
  function times(p){ return p ? [p.projected, p.earliest, p.latest] : ["", "", ""]; }
  var shown = review.rows.filter(function(r){ return arrivalReviewShown(r, opts, names); });
  var rows = inOrder(shown.filter(arrivalReviewAmPm)).concat(inOrder(shown.filter(function(r){ return !arrivalReviewAmPm(r); }))).map(function(r){
    var compared = r.result === "within" || r.result === "outside";
    return copyRowLinked([arrivalReviewWho(r.inspector_id, r.inspector_name || names[r.inspector_id]), r.parent.record_id, r.address || "",
      (r.inspection_type || "") + (r.type_changed ? " (was " + (r.projected_type || "another type") + ")" : ""), r.category]
      .concat(times(r.projected), [arrivalReviewActualTime(r), compared ? Math.round(r.diff) : "",
        r.status || "",
        r.result === "within" ? "Within" : r.result === "outside" ? "Outside" :
          r.result === "not_usable" ? (ARRIVAL_REVIEW_REASON_TEXT[r.reason] || "Not usable") : arrivalReviewNoProjection(r),
        compared ? r.outside_by : ""]), 1, arrivalRecord(r));
  });
  return rows.concat(inOrder(arrivalReviewUnenteredShown(review, opts)).map(function(u){
    return copyRowLinked([arrivalReviewWho(u.inspector_id, u.inspector_name || names[u.inspector_id]), u.parent.record_id, u.address || "",
      u.inspection_type || "", u.category].concat(times(u.projected), ["", "", u.status || "",
      "No result entered" + (u.projected ? "" : "; " + arrivalReviewNoProjection(u)), ""]), 1, arrivalRecord(u));
  })).concat(inOrder(arrivalReviewUnenteredShown(review, opts, "called_off")).map(function(c){
    return copyRowLinked([arrivalReviewWho(c.inspector_id, c.inspector_name || names[c.inspector_id]) || "No inspector", c.parent.record_id, c.address || "",
      c.inspection_type || "", c.category].concat(times(null), ["", "", c.status || "", arrivalReviewNoProjection(c), ""]), 1, arrivalRecord(c));
  }));
}

// ---------------------------------------------------------------------------
// On the page: the switch between the two views, the day, and the reader.
// ---------------------------------------------------------------------------

var ARV = {mode: "today", review: null, problem: "", loading: false, gen: 0, wired: false, collapsed: {}};

function arrivalReviewOpts(){
  function val(id){ var el = document.getElementById(id); return el ? el.value : ""; }
  return {inspector: val("arrReviewInspector"), show: val("arrReviewShow"), search: arrivalsSearchTerm(), collapsed: ARV.collapsed};
}

function arrivalsSetMode(mode){
  ARV.mode = mode === "review" ? "review" : "today";
  var review = ARV.mode === "review";
  var today = document.getElementById("arrToday"), past = document.getElementById("arrReview");
  if (today) today.hidden = review;
  if (past) past.hidden = !review;
  var todayBar = document.getElementById("arrTodayControls"), pastBar = document.getElementById("arrReviewControls");
  if (todayBar) todayBar.hidden = review;
  if (pastBar) pastBar.hidden = !review;
  var a = document.getElementById("arrModeToday"), b = document.getElementById("arrModeReview");
  if (a) a.setAttribute("aria-pressed", review ? "false" : "true");
  if (b) b.setAttribute("aria-pressed", review ? "true" : "false");
  var title = document.getElementById("arrivalsTitle");
  if (title) title.textContent = review ? "Earlier Day's Inspection Results" : "Today's Inspections";
  if (review && !ARV.review && !ARV.loading) arrivalReviewLoad();
  if (review) renderArrivalReview();
  else renderArrivals(); // Apply the shared search even when it changed on the earlier day.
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
    var sorted = arrivalReviewByName(r);
    var who = sorted.map(function(i){ return i.inspector_id; });
    var choices = JSON.stringify(sorted.map(function(i){ return [i.inspector_id, i.inspector_name]; }));
    var sel = document.getElementById("arrReviewInspector");
    if (sel && sel.getAttribute("data-values") !== choices) {
      var keep = sel.value;
      sel.innerHTML = '<option value="">All Inspectors</option>' + sorted.map(function(i){
        return '<option value="' + esc(i.inspector_id) + '">' + esc(arrivalReviewWho(i.inspector_id, i.inspector_name)) + '</option>';
      }).join("");
      sel.setAttribute("data-values", choices);
      sel.value = who.indexOf(keep) >= 0 ? keep : "";
    }
  }
  var fresh = document.getElementById("arrReviewFresh");
  if (fresh) fresh.textContent = ARV.loading ? "Reading results; any values below are from the previous read…"
    : r && !r.failed ? "Results for " + arrivalDayText(r.date) + " · calculated " + arrivalClock(r.calculated_at) + " CT" : "";
  if (ARV.loading && !r) body.innerHTML = '<div class="arr-board"><div class="arr-trust"><p>Reading that day\'s routes and results…</p></div></div>';
  else if (ARV.problem) body.innerHTML = '<div class="arr-board"><div class="arr-trust"><p>' + esc("That day's results could not be read (" + ARV.problem + ").") + '</p></div></div>';
  else {
    var opts = arrivalReviewOpts();
    renderInspectionGroups(body, arrivalReviewHtml(r, opts), ARRIVAL_MARK_REVIEW, opts.search);
  }
  var btn = document.getElementById("arrReviewRefresh");
  if (btn) btn.disabled = !!ARV.loading;
}

function arrivalReviewCopy(btn){
  var rows = arrivalReviewCopyRows(ARV.review, arrivalReviewOpts());
  if (!rows.length) { flashLabel(btn, ARV.loading && !ARV.review ? "Still loading" : "Nothing to copy", 4000); return; }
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
  arrivalsWireFoldAll("arrReviewFoldAll", "arrReviewOpenAll", "arrReviewBody", function(){ return ARV; });
  var copyBtn = document.getElementById("arrReviewCopy");
  if (copyBtn) copyBtn.addEventListener("click", function(){ arrivalReviewCopy(copyBtn); });
  on("arrReviewBody", "click", function(ev){
    // The day stays: it is what is being looked at, not a filter on it.
    if (ev.target.closest("[data-empty-reset]")) {
      ["arrReviewInspector", "arrReviewShow", "arrSearch"].forEach(function(id){ document.getElementById(id).value = ""; });
      renderArrivalReview();
      document.getElementById("arrSearch").focus();
      return;
    }
    var tile = ev.target.closest("button.arr-rv-filter");
    var show = document.getElementById("arrReviewShow");
    if (tile && show) {
      var want = tile.getAttribute("data-show");
      show.value = show.value === want ? "" : want;
      renderArrivalReview();
      var again = document.querySelector('#arrReviewBody button.arr-rv-filter[data-show="' + want + '"]');
      if (again) again.focus();
      return;
    }
    var toggle = ev.target.closest(".arr-toggle");
    if (toggle) { arrivalsToggleGroup(toggle, ARV.collapsed); return; }
    permitNumberClick(ev);
  });
  on("arrReviewBody", "auxclick", permitLinkAuxClick);
}
