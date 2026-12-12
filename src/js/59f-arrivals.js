// ============================================================================
// INSPECTIONS — today's inspector routes and projected arrival times
// (docs/PLAN_INSPECTION_ARRIVALS.md; in development, CONFIG.ARRIVALS.ENABLED)
// ============================================================================
//
// The page never calculates a time. The local server's arrival_service.py
// builds one derived answer per Madison day ("arrivalPredictions", plan
// 11.1): every included inspection as a stop, grouped by assigned
// inspector in route order, with a projected time where the engine could
// calculate the whole route. This partial reads that answer strictly,
// decides what it may claim (arrivalTrust), and arranges it for display
// (arrivalBoard): search, filters and sort change only what is shown,
// never the calculation (R-EN-5, R-UI-9). Nothing here is wired to a view
// yet: the Inspections section arrives with the IA1 route-day source.
//
// One displayed row is one inspection (D-14), keyed by its composite
// identity, not by the permit: a permit with two inspections is two stops.
//
// Staff wording: a projection is "route-based; does not account for actual
// progress". Never turn a past projected time into an arrival or "late".

var ARRIVAL_MODEL_STATES = ["not_enabled", "ready", "unavailable", "engine_failed"];
var ARRIVAL_ROUTE_STATES = ["projected", "incomplete", "not_projected"];
var ARRIVAL_PROJECTION_NOTE = "Route-based projection; does not account for actual progress.";
var ARRIVAL_TIME_RE = /^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/;

// Why a stop has no time, in staff words (arrival_engine REASON_* codes).
var ARRIVAL_REASON_TEXT = {
  unassigned: "No inspector assigned",
  inspector_not_modeled: "Inspector not covered by the projection model",
  order_unusable: "No usable route order",
  order_not_positive: "Route order is zero or negative",
  address_unusable: "No usable address",
  type_unusable: "No usable inspection type",
  route_incomplete: "Another stop on this route is missing information"
};

// Today's date in Madison, YYYY-MM-DD, whatever the workstation's zone
// (plan 7.5). Edge's Intl has America/Chicago; null if this browser cannot
// say, and then nothing claims to be today's.
function chicagoDateIso(date){
  try {
    var parts = new Intl.DateTimeFormat("en-US", {timeZone: "America/Chicago", year: "numeric",
      month: "2-digit", day: "2-digit"}).formatToParts(date || new Date());
    var got = {};
    parts.forEach(function(part){ got[part.type] = part.value; });
    if (!got.year || !got.month || !got.day) return null;
    return got.year + "-" + got.month + "-" + got.day;
  } catch (e) {
    return null;
  }
}

function arrivalText(value, limit){
  return value === null || (typeof value === "string" && value.length <= (limit || 400));
}

// Check one stop object; returns an error string or "".
function arrivalStopProblem(s){
  if (!s || typeof s !== "object") return "a stop is not an object";
  if (typeof s.key !== "string" || !s.key || s.key.length > 400) return "a stop has no key";
  var parent = s.parent;
  if (!parent || typeof parent !== "object") return "a stop has no parent record";
  var fields = ["agency", "id1", "id2", "id3", "record_id"];
  for (var i = 0; i < fields.length; i++) {
    if (typeof parent[fields[i]] !== "string" || !parent[fields[i]]) return "a stop's parent record is incomplete";
  }
  if (typeof s.inspection_id !== "string" || !s.inspection_id) return "a stop has no inspection number";
  var texts = ["inspector_id", "inspector_name", "route_order", "address", "inspection_type",
               "inspection_category", "status", "result"];
  for (var j = 0; j < texts.length; j++) {
    if (!arrivalText(s[texts[j]])) return "a stop field is not text";
  }
  if (s.position !== null && !(typeof s.position === "number" && s.position >= 1 && Math.floor(s.position) === s.position)) {
    return "a stop position is not a whole number";
  }
  if (!Array.isArray(s.flags) || !Array.isArray(s.reasons) || s.flags.length > 10 || s.reasons.length > 10) {
    return "a stop's flags are malformed";
  }
  var p = s.prediction;
  if (p !== null) {
    if (!p || typeof p !== "object") return "a prediction is malformed";
    var nums = ["pred_min", "pred_sd", "earliest_min", "latest_min"];
    for (var k = 0; k < nums.length; k++) {
      if (typeof p[nums[k]] !== "number" || !isFinite(p[nums[k]])) return "a prediction is not a finite number";
    }
    if (!(p.earliest_min <= p.pred_min && p.pred_min <= p.latest_min) || p.pred_sd < 0) return "a prediction window is inconsistent";
    var times = ["projected", "earliest", "latest"];
    for (var t = 0; t < times.length; t++) {
      if (!ARRIVAL_TIME_RE.test(p[times[t]] || "")) return "a projected time is malformed";
    }
    if (typeof p.low_confidence !== "boolean") return "a prediction has no confidence flag";
  }
  return "";
}

// Read the server's answer for `date`. Returns {ok: true, env} or
// {ok: false, problem}: a malformed answer is refused whole, never shown
// in part (R-MP-6: plausible numbers from the wrong contract are worse
// than none).
function parseArrivalEnvelope(obj, date){
  var C = CONFIG.ARRIVALS;
  function no(problem){ return {ok: false, problem: problem}; }
  if (!obj || typeof obj !== "object") return no("the answer is not an object");
  if (obj.format !== C.FORMAT || obj.schema !== C.SCHEMA) return no("not a supported arrivals answer");
  if (obj.date !== date) return no("the answer is for another day");
  var src = obj.source;
  if (!src || (src.state !== "complete" && src.state !== "failed")) return no("the source state is missing");
  if (src.state === "failed") {
    return {ok: true, env: {date: date, failed: true, category: String(src.category || "unknown"),
      calculated_at: obj.calculated_at, routes: [], stops: [], unassigned: [], byKey: {}}};
  }
  if (!Array.isArray(obj.stops) || !Array.isArray(obj.routes) || !Array.isArray(obj.unassigned)) {
    return no("the answer has no stop list");
  }
  if (obj.stops.length > C.MAX_STOPS) return no("the answer has more stops than allowed");
  var model = obj.model;
  if (!model || ARRIVAL_MODEL_STATES.indexOf(model.state) < 0) return no("the model state is missing");
  if (model.state === "ready" && !(model.identity && typeof model.identity.short_hash === "string")) {
    return no("a ready model has no identity");
  }
  var byKey = {};
  for (var i = 0; i < obj.stops.length; i++) {
    var problem = arrivalStopProblem(obj.stops[i]);
    if (problem) return no(problem);
    if (Object.prototype.hasOwnProperty.call(byKey, obj.stops[i].key)) return no("two stops share one key");
    byKey[obj.stops[i].key] = obj.stops[i];
  }
  // Every stop belongs to exactly one route or to the unassigned list.
  var placed = {};
  function place(key){
    if (!Object.prototype.hasOwnProperty.call(byKey, key) || placed[key]) return false;
    placed[key] = true;
    return true;
  }
  for (var r = 0; r < obj.routes.length; r++) {
    var route = obj.routes[r];
    if (!route || typeof route.inspector_id !== "string" || !route.inspector_id || !Array.isArray(route.stops)
        || !arrivalText(route.home_category === undefined ? null : route.home_category, 40)
        || ARRIVAL_ROUTE_STATES.indexOf(route.state) < 0 || !Array.isArray(route.flags)) {
      return no("a route is malformed");
    }
    for (var s = 0; s < route.stops.length; s++) {
      if (!place(route.stops[s])) return no("a route names an unknown or repeated stop");
      if (byKey[route.stops[s]].prediction && route.state !== "projected") return no("a route without times has a time");
    }
  }
  for (var u = 0; u < obj.unassigned.length; u++) {
    if (!place(obj.unassigned[u]) || byKey[obj.unassigned[u]].prediction) return no("an unassigned stop is malformed");
  }
  if (Object.keys(placed).length !== obj.stops.length) return no("a stop belongs to no route");
  if (model.state !== "ready") {
    for (var k2 in byKey) { if (byKey[k2].prediction) return no("times without a model"); }
  }
  return {ok: true, env: {date: date, failed: false, source: src, model: model, engine: obj.engine,
    calculated_at: obj.calculated_at, counts: obj.counts, routes: obj.routes, unassigned: obj.unassigned,
    stops: obj.stops, byKey: byKey}};
}

function arrivalStopDone(stop){
  return !!(CONFIG.ARRIVALS.COMPLETED_WHEN_RESULT && stop.result);
}

function arrivalAgeMinutes(stamp, nowMs){
  var at = Date.parse(stamp || "");
  return isNaN(at) ? null : (nowMs - at) / 60000;
}

// What the board and badges may claim (plan 10.5, 10.6, R-UI-19). Returns
// {state, showTimes, badgeTimes, lines}: lines are staff sentences, most
// important first. `status` is /arrival_status.json's model summary, when
// the page has one (origin, stale, category).
function arrivalTrust(env, nowMs, today, status){
  var C = CONFIG.ARRIVALS;
  var lines = [];
  if (!env) return {state: "not_checked", showTimes: false, badgeTimes: false,
    lines: ["Today's inspections not checked."]};
  if (today && env.date !== today) return {state: "other_day", showTimes: false, badgeTimes: false,
    lines: ["These inspections are for " + env.date + ", not today. Refresh to read today's."]};
  if (env.failed) return {state: "source_failed", showTimes: false, badgeTimes: false,
    lines: ["Today's inspection routes could not be read. Try Refresh; if it keeps failing, tell the maintainer."]};
  var age = arrivalAgeMinutes(env.source.fetched_at, nowMs);
  var stale = age === null || age > C.REFRESH_MINUTES;
  var state = "current";
  var showTimes = env.model.state === "ready";
  if (env.model.state === "not_enabled") {
    state = "route_only";
    lines.push("Route order only: projected times are not turned on yet.");
  } else if (env.model.state !== "ready") {
    state = "model_unavailable";
    lines.push("Projected times unavailable — tell the maintainer.");
  }
  if (showTimes) {
    var id = env.model.identity;
    lines.push(ARRIVAL_PROJECTION_NOTE);
    lines.push("Model " + id.model_version + " (" + id.short_hash + "), calibrated through " + id.calibrated_through +
      (env.model.origin === "last_good" ? "; the saved copy on this computer (the shared model could not be used)" : "") + ".");
    if (status && status.stale) {
      state = "model_stale";
      lines.push("The model has not been recalibrated in over " + C.MODEL_STALE_DAYS + " days; times may be less reliable.");
    }
  }
  if (stale) {
    if (state === "current") state = "source_stale";
    lines.unshift("Route data is " + (age === null ? "of unknown age" : "over " + C.REFRESH_MINUTES + " minutes old") + ". Refresh to update it.");
  }
  return {state: state, showTimes: showTimes,
    badgeTimes: showTimes && age !== null && age <= C.BADGE_MAX_AGE_MINUTES, lines: lines};
}

function arrivalStreet(address){
  return String(address || "").toUpperCase().replace(/^\s*\d+[A-Z]?\s+/, "").replace(/\s+/g, " ").trim();
}

function arrivalGroupCategory(stops){
  var seen = {};
  stops.forEach(function(s){ if (s.inspection_category) seen[s.inspection_category] = true; });
  var cats = Object.keys(seen);
  return cats.length === 1 ? cats[0] : cats.length ? "Mixed" : "Unknown";
}

// Arrange the answer for display. `opts`: search (text), inspectors,
// categories, statuses (arrays; empty = all), hideDone (completed stops
// collapsed, still counted), sort "route" | "time" | "street". Returns
// {groups, counts}; each group carries its complete route size whatever
// is shown (R-UI-6). The calculation is never repeated.
function arrivalBoard(env, opts){
  opts = opts || {};
  var C = CONFIG.ARRIVALS;
  var needle = String(opts.search || "").trim().toUpperCase();
  function listed(list, value){ return !list || !list.length || list.indexOf(value) >= 0; }
  function shown(stop){
    if (opts.hideDone && arrivalStopDone(stop)) return false;
    if (!listed(opts.inspectors, stop.inspector_id || "")) return false;
    if (!listed(opts.categories, stop.inspection_category || "")) return false;
    if (!listed(opts.statuses, stop.status || "")) return false;
    if (!needle) return true;
    return [stop.parent.record_id, stop.address, stop.inspector_id, stop.inspector_name, stop.inspection_type]
      .some(function(v){ return v && String(v).toUpperCase().indexOf(needle) >= 0; });
  }
  function sortStops(stops){
    var copy = stops.slice();
    if (opts.sort === "time") {
      copy.sort(function(a, b){
        var x = a.prediction ? a.prediction.pred_min : Infinity, y = b.prediction ? b.prediction.pred_min : Infinity;
        return x === y ? (a.position || 1e9) - (b.position || 1e9) : x - y;
      });
    } else if (opts.sort === "street") {
      copy.sort(function(a, b){
        var x = arrivalStreet(a.address), y = arrivalStreet(b.address);
        return x < y ? -1 : x > y ? 1 : (a.position || 1e9) - (b.position || 1e9);
      });
    }
    return copy;     // "route": already in route order
  }
  var groups = env.routes.map(function(route){
    var all = route.stops.map(function(key){ return env.byKey[key]; });
    var timed = all.filter(function(s){ return s.prediction; });
    var permits = {};
    all.forEach(function(s){ permits[s.parent.record_id] = true; });
    var visible = sortStops(all.filter(shown));
    return {id: route.inspector_id, label: route.inspector_name || route.inspector_id,
      nameMissing: !route.inspector_name, state: route.state, flags: route.flags,
      unknownInspector: !!route.unknown_inspector, category: route.home_category || arrivalGroupCategory(all),
      total: all.length, done: all.filter(arrivalStopDone).length, permits: Object.keys(permits).length,
      first: timed.length ? timed[0].prediction.projected : null,
      last: timed.length ? timed[timed.length - 1].prediction.projected : null,
      stops: visible};
  });
  function rank(g){
    var i = C.GROUP_ORDER.indexOf(g.category);
    return i < 0 ? C.GROUP_ORDER.length : i;
  }
  groups.sort(function(a, b){
    return rank(a) - rank(b) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  var unassignedAll = env.unassigned.map(function(key){ return env.byKey[key]; });
  var unassigned = {id: "", label: "Unassigned", state: "unassigned", flags: [], total: unassignedAll.length,
    done: unassignedAll.filter(arrivalStopDone).length, stops: sortStops(unassignedAll.filter(shown))};
  var shownCount = unassigned.stops.length, permitSet = {};
  groups.forEach(function(g){ shownCount += g.stops.length; });
  env.stops.forEach(function(s){ permitSet[s.parent.record_id] = true; });
  return {groups: groups.filter(function(g){ return g.stops.length || !hasDisplayFilter(opts); }),
    unassigned: unassigned,
    counts: {inspections: env.stops.length, shown: shownCount, inspectors: env.routes.length,
      permits: Object.keys(permitSet).length, unassigned: unassignedAll.length}};
}

function hasDisplayFilter(opts){
  return !!(String(opts.search || "").trim() || (opts.inspectors && opts.inspectors.length) ||
    (opts.categories && opts.categories.length) || (opts.statuses && opts.statuses.length) || opts.hideDone);
}

// One permit's inspections today, for its badge (R-UI-12): lead with the
// next stop not yet done, in route order; never present a finished stop
// as a coming arrival. Returns null when the permit has none today.
function arrivalBadge(env, recordId, trust){
  if (!env || env.failed) return null;
  var mine = env.stops.filter(function(s){ return s.parent.record_id === recordId; });
  if (!mine.length) return null;
  var pending = mine.filter(function(s){ return !arrivalStopDone(s); });
  pending.sort(function(a, b){ return (a.position || 1e9) - (b.position || 1e9); });
  var more = mine.length > 1 ? " (" + mine.length + " today)" : "";
  if (!pending.length) return {text: "Today's inspections completed" + more, stop: mine[0].key, timed: false};
  var next = pending[0];
  if (trust && trust.badgeTimes && next.prediction) {
    return {text: "Inspection today ~" + next.prediction.projected + more, stop: next.key, timed: true,
      lowConfidence: next.prediction.low_confidence};
  }
  return {text: "Inspection today: time unavailable" + more, stop: next.key, timed: false};
}

// "1 permit", "2 permits".
function arrivalCount(n, word){ return n + " " + word + (n === 1 ? "" : "s"); }

function arrivalReasonText(stop){
  return stop.reasons.map(function(r){ return ARRIVAL_REASON_TEXT[r] || r; }).join("; ");
}

function arrivalStopHtml(stop, trust){
  var p = stop.prediction, when;
  if (p && trust.showTimes) {
    when = '<span class="arr-time">' + esc(p.projected) + '</span>' +
      '<span class="arr-window">' + esc(p.earliest) + "–" + esc(p.latest) + '</span>' +
      (p.low_confidence ? '<span class="arr-low" title="Few comparable past routes: a wider, less certain window">Low confidence</span>' : "");
  } else {
    when = '<span class="arr-none">' + esc(stop.reasons.length ? arrivalReasonText(stop) : "No projected time") + '</span>';
  }
  var permit = renderPermitIdLink({record_id: stop.parent.record_id, accela_id1: stop.parent.id1,
    accela_id2: stop.parent.id2, accela_id3: stop.parent.id3});
  // Always present (maybe empty) so every row keeps the same columns.
  var flags = '<span class="arr-flags">' + (stop.flags.indexOf("duplicate_order") >= 0
    ? '<span class="arr-flag" title="Another stop on this route has the same order number">Same order as another stop</span>' : "") + '</span>';
  return '<li class="arr-stop' + (arrivalStopDone(stop) ? " arr-done" : "") + '" data-stop="' + esc(stop.key) + '">' +
    '<span class="arr-pos">' + (stop.position ? esc(String(stop.position)) : "–") + '</span>' +
    '<span class="arr-when">' + when + '</span>' +
    '<span class="arr-addr">' + esc(stop.address || "No address") + '</span>' + permit +
    '<span class="arr-type">' + esc([stop.inspection_type, stop.inspection_category].filter(Boolean).join(" · ") || "Type not given") + '</span>' +
    '<span class="arr-status">' + esc(stop.result || stop.status || "No status") + '</span>' + flags +
    '</li>';
}

// The board's HTML (pure). Every value is escaped; ids are not used, so a
// permit with several stops never repeats one.
function arrivalBoardHtml(board, trust){
  var out = ['<div class="arr-board">'];
  out.push('<div class="arr-trust">' + trust.lines.map(function(l){ return '<p>' + esc(l) + '</p>'; }).join("") + '</div>');
  if (trust.state === "source_failed" || trust.state === "not_checked" || trust.state === "other_day") {
    out.push('</div>');      // nothing below may look like a complete day
    return out.join("");
  }
  out.push('<p class="arr-counts">' + esc(board.counts.shown + " of " + arrivalCount(board.counts.inspections, "inspection") + " · " +
    arrivalCount(board.counts.inspectors, "inspector") + " · " + arrivalCount(board.counts.permits, "permit")) + '</p>');
  function section(g, heading){
    var times = g.first && trust.showTimes ? " · " + g.first + "–" + g.last : "";
    var state = g.state === "incomplete" ? " · No projected times: a stop is missing information"
      : g.state === "not_projected" && trust.showTimes ? " · Not projected" : "";
    out.push('<section class="arr-group arr-' + esc(g.state) + '"><h3>' + esc(heading) + '</h3>' +
      '<p class="arr-group-meta">' + esc(g.stops.length + " of " + arrivalCount(g.total, "stop") +
        (g.permits !== undefined ? " · " + arrivalCount(g.permits, "permit") : "") + times + state +
        (g.flags.indexOf("duplicate_orders") >= 0 ? " · Two stops share an order number" : "") +
        (g.unknownInspector && g.state === "projected" ? " · Not in the model's inspector list: less reliable" : "")) + '</p>' +
      '<ol class="arr-stops">' + g.stops.map(function(s){ return arrivalStopHtml(s, trust); }).join("") + '</ol></section>');
  }
  board.groups.forEach(function(g){
    section(g, g.label + (g.nameMissing ? " (no name on record)" : "") + " · " + g.category);
  });
  if (board.unassigned.total) section(board.unassigned, "Unassigned inspections");
  if (!board.counts.inspections) {
    out.push('<p class="arr-empty">No inspections are on today\'s routes. Routes may not be entered yet.</p>');
  } else if (!board.counts.shown) {
    out.push('<p class="arr-empty">No inspection matches these filters.</p>');
  }
  out.push('</div>');
  return out.join("");
}
