// ============================================================================
// INSPECTIONS — today's inspector routes and projected arrival times
// (docs/PLAN_INSPECTION_ARRIVALS.md; shown when the server has a route source, arrivalsAvailable)
// ============================================================================
//
// The page never calculates a time. The local server's arrival_service.py
// builds one derived answer per Madison day ("arrivalPredictions", plan
// 11.1): every included inspection as a stop, grouped by assigned
// inspector in route order, with a projected time where the engine could
// calculate the whole route. This partial reads that answer strictly,
// decides what it may claim (arrivalTrust), and arranges it for display
// (arrivalBoard): search, filters and sort change only what is shown,
// never the calculation (R-EN-5, R-UI-9). The section is available with
// synthetic developer routes; live routes still require IA0 verification.
//
// One displayed row is one inspection (D-14), keyed by its composite
// identity, not by the permit: a permit with two inspections is two stops.
//
// Staff wording: a projection is "route-based; does not account for actual
// progress". Never turn a past projected time into an arrival or "late".
//
// 6.78 live progress (arrival_progress.py): where the server read today's
// entered results, a finished stop shows its entered time ("actual"), and
// the stops after an inspector's latest result are projected again from it
// (prediction.basis "progress"). A stop before that result with no result
// of its own is "passed": probably done, not yet entered. The server never
// moves a time because the clock moved, only because a result was entered.

var ARRIVAL_MODEL_STATES = ["not_enabled", "ready", "unavailable", "engine_failed"];
var ARRIVAL_ROUTE_STATES = ["projected", "incomplete", "not_projected"];
var ARRIVAL_PROJECTION_NOTE = "Route-based projection; does not account for actual progress.";
var ARRIVAL_TIME_RE = /^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/;
var ARRIVAL_PROGRESS_STATES = ["applied", "not_supported", "unavailable", "not_read"];
var ARRIVAL_STOP_PROGRESS = ["planned", "done", "passed", "updated"];
var ARRIVAL_PROGRESS_NOTE = "Times after an inspector's latest entered result are projected from that result; " +
  "other times are the morning's route-based projection.";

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

function arrivalLabels(list){
  return Array.isArray(list) && list.length <= 10 && list.every(function(v){
    return typeof v === "string" && !!v && v.length <= 80;
  });
}

function arrivalContractsMatch(contract){
  var C = CONFIG.ARRIVALS;
  return contract && ((contract.engine_contract === C.ENGINE_CONTRACT &&
    contract.normalization_contract === C.NORMALIZATION_CONTRACT) ||
    (contract.engine_contract === C.STREET_ENGINE_CONTRACT &&
     contract.normalization_contract === C.STREET_NORMALIZATION_CONTRACT));
}

function arrivalModelIdentityOk(id, engine){
  return !!(arrivalContractsMatch(id) && id.engine_contract === engine.engine_contract &&
    id.normalization_contract === engine.normalization_contract && typeof id.sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(id.sha256) && id.short_hash === id.sha256.slice(0, 12));
}

// Check one stop object; returns an error string or "".
function arrivalStopProblem(s){
  if (!s || typeof s !== "object") return "a stop is not an object";
  if (typeof s.key !== "string" || !s.key || s.key.length > 2004) return "a stop has no key";
  var parent = s.parent;
  if (!parent || typeof parent !== "object") return "a stop has no parent record";
  var fields = ["agency", "id1", "id2", "id3", "record_id"];
  for (var i = 0; i < fields.length; i++) {
    if (!arrivalText(parent[fields[i]]) || !parent[fields[i]]) return "a stop's parent record is incomplete";
  }
  if (!arrivalText(s.inspection_id) || !s.inspection_id) return "a stop has no inspection number";
  var identity = [parent.agency, parent.id1, parent.id2, parent.id3, s.inspection_id];
  if (identity.some(function(v){ return v.indexOf("|") >= 0; }) || s.key !== identity.join("|")) {
    return "a stop key does not match its identity";
  }
  var texts = ["inspector_id", "inspector_name", "route_order", "address", "inspection_type",
               "inspection_category", "status", "result"];
  for (var j = 0; j < texts.length; j++) {
    if (!arrivalText(s[texts[j]], texts[j] === "inspector_name" ? 801 : 400)) return "a stop field is not text";
  }
  if (ARRIVAL_CATEGORIES.indexOf(s.category) < 0) return "a stop has no category";
  if (s.position !== null && !(typeof s.position === "number" && s.position >= 1 &&
      s.position <= CONFIG.ARRIVALS.MAX_STOPS && Math.floor(s.position) === s.position)) {
    return "a stop position is not a whole number";
  }
  if (!arrivalLabels(s.flags) || !arrivalLabels(s.reasons)) {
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
    if (p.basis !== undefined && p.basis !== "plan" && p.basis !== "progress") return "a prediction basis is unknown";
  }
  // 6.78: optional (an earlier server sends neither).
  var a = s.actual;
  if (a !== undefined && a !== null && !(a && typeof a === "object" && arrivalMinutes(a.minutes) &&
      ARRIVAL_TIME_RE.test(a.time || ""))) {
    return "an entered result time is malformed";
  }
  // 6.84: optional (an earlier server sends none): what the inspector
  // entered for a finished stop.
  var e = s.entered;
  if (e !== undefined && e !== null && !(e && typeof e === "object" && arrivalText(e.time, 40) &&
      arrivalText(e.status, 400) && arrivalText(e.note, 400))) {
    return "an entered result is malformed";
  }
  if (s.progress !== undefined && s.progress !== null && ARRIVAL_STOP_PROGRESS.indexOf(s.progress) < 0) {
    return "a stop's progress is unknown";
  }
  if ((s.progress === "updated") !== !!(p && p.basis === "progress")) return "a stop's progress and its time disagree";
  return "";
}

function arrivalMinutes(v){
  return typeof v === "number" && isFinite(v) && v >= 0 && v < 1440;
}

function arrivalRouteProgressOk(rp){
  if (rp === undefined || rp === null) return true;
  function whole(v){ return typeof v === "number" && v >= 0 && Math.floor(v) === v && v <= CONFIG.ARRIVALS.MAX_STOPS; }
  return !!(rp && typeof rp === "object" && ARRIVAL_TIME_RE.test(rp.through || "") && arrivalMinutes(rp.through_min) &&
    whole(rp.completed) && whole(rp.updated));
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
  if (obj.stops.length > C.MAX_STOPS || obj.routes.length > C.MAX_STOPS || obj.unassigned.length > C.MAX_STOPS) {
    return no("the answer has more stops than allowed");
  }
  if (!arrivalContractsMatch(obj.engine)) return no("not a supported arrival engine contract");
  var model = obj.model;
  if (!model || ARRIVAL_MODEL_STATES.indexOf(model.state) < 0) return no("the model state is missing");
  if (model.state === "ready" && !arrivalModelIdentityOk(model.identity, obj.engine)) {
    return no("a ready model has no identity");
  }
  var byKey = Object.create(null);
  for (var i = 0; i < obj.stops.length; i++) {
    var problem = arrivalStopProblem(obj.stops[i]);
    if (problem) return no(problem);
    if (Object.prototype.hasOwnProperty.call(byKey, obj.stops[i].key)) return no("two stops share one key");
    byKey[obj.stops[i].key] = obj.stops[i];
  }
  // Every stop belongs to exactly one route or to the unassigned list.
  var placed = Object.create(null), inspectors = Object.create(null);
  function place(key){
    if (!Object.prototype.hasOwnProperty.call(byKey, key) || placed[key]) return false;
    placed[key] = true;
    return true;
  }
  for (var r = 0; r < obj.routes.length; r++) {
    var route = obj.routes[r];
    if (!route || typeof route.inspector_id !== "string" || !route.inspector_id || !Array.isArray(route.stops)
        || !arrivalText(route.home_category === undefined ? null : route.home_category, 40)
        || ARRIVAL_ROUTE_STATES.indexOf(route.state) < 0 || !arrivalLabels(route.flags)
        || !arrivalText(route.inspector_name, 801) || !route.stops.length || inspectors[route.inspector_id]
        || !arrivalRouteProgressOk(route.progress)) {
      return no("a route is malformed");
    }
    inspectors[route.inspector_id] = true;
    // 6.85: resulted stops whose route order Accela cleared come first,
    // with no position and no time; the planned stops follow, numbered 1..n.
    var cleared = 0;
    for (var s = 0; s < route.stops.length; s++) {
      if (!place(route.stops[s])) return no("a route names an unknown or repeated stop");
      var member = byKey[route.stops[s]];
      if (member.flags.indexOf("order_cleared") >= 0) {
        if (cleared !== s || member.position !== null || member.prediction) {
          return no("a cleared stop is out of place");
        }
        cleared++;
      }
      if (member.inspector_id !== route.inspector_id ||
          (s >= cleared && member.position !== s + 1 - cleared)) {
        return no("a stop belongs to another inspector or route position");
      }
      if (byKey[route.stops[s]].prediction && route.state !== "projected") return no("a route without times has a time");
    }
  }
  for (var u = 0; u < obj.unassigned.length; u++) {
    if (!place(obj.unassigned[u]) || byKey[obj.unassigned[u]].prediction || byKey[obj.unassigned[u]].inspector_id !== null) {
      return no("an unassigned stop is malformed");
    }
  }
  if (Object.keys(placed).length !== obj.stops.length) return no("a stop belongs to no route");
  if (model.state !== "ready") {
    for (var k2 in byKey) { if (byKey[k2].prediction) return no("times without a model"); }
  }
  var progress = obj.progress === undefined ? null : obj.progress;
  if (progress !== null && !(progress && typeof progress === "object" && ARRIVAL_PROGRESS_STATES.indexOf(progress.state) >= 0)) {
    return no("the progress state is unknown");
  }
  return {ok: true, env: {date: date, failed: false, source: src, model: model, engine: obj.engine,
    calculated_at: obj.calculated_at, counts: obj.counts, routes: obj.routes, unassigned: obj.unassigned,
    stops: obj.stops, byKey: byKey, progress: progress ? progress.state : "not_read"}};
}

function arrivalAgeMinutes(stamp, nowMs){
  var at = Date.parse(stamp || "");
  return isNaN(at) || at > nowMs ? null : (nowMs - at) / 60000;
}

// What the board and badges may claim (plan 10.5, 10.6, R-UI-19). Returns
// {state, showTimes, badgeTimes, lines}: lines are staff sentences, most
// important first. Model trust comes from this answer, not a separate
// status request which may have observed a different model promotion.
function arrivalTrust(env, nowMs, today){
  var C = CONFIG.ARRIVALS;
  var lines = [];
  if (!env) return {state: "not_checked", showTimes: false, badgeTimes: false,
    lines: ["Today's inspections not checked."]};
  if (!today) return {state: "not_checked", showTimes: false, badgeTimes: false,
    lines: ["This browser cannot tell the date in Madison. Today's inspections are not checked."]};
  if (env.date !== today) return {state: "other_day", showTimes: false, badgeTimes: false,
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
  if (env.progress === "unavailable") {
    lines.push(env.stops.some(function(s){ return s.entered; })
      ? "Projected times could not be updated from entered results. Refresh inspections to try again."
      : "Today's entered results could not be read. Times and notes may be missing. Refresh inspections to try again.");
  }
  if (showTimes) {
    var id = env.model.identity;
    if (env.progress === "applied") {
      lines.push(ARRIVAL_PROGRESS_NOTE);
    } else {
      lines.push(ARRIVAL_PROJECTION_NOTE);
    }
    // 6.83 (maintainer): the model's name, hash, calibration day and travel
    // method are not for staff; Report a problem and the diagnostics keep
    // them. Only what changes how far a time can be trusted is said here.
    // Status and predictions are separate requests and may straddle a model
    // promotion. Judge the model that actually produced these times.
    var calibrated = id.calibrated_through && Date.parse(id.calibrated_through + "T00:00:00Z");
    var modelAge = calibrated ? (Date.parse(today + "T00:00:00Z") - calibrated) / 86400000 : null;
    if (modelAge === null || !isFinite(modelAge) || modelAge < 0) {
      state = "model_stale";
      lines.push("The model's calibration age is unknown; times may be less reliable.");
    } else if (modelAge > C.MODEL_STALE_DAYS) {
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

// 6.83: the four categories staff sort inspections by (the server's
// arrival_review.category_group folds Accela's spellings into these).
var ARRIVAL_CATEGORIES = ["Building", "Plumbing", "Electric", "HVAC"];

function arrivalGroupCategory(stops){
  var seen = {};
  stops.forEach(function(s){ if (s.category) seen[s.category] = true; });
  var cats = Object.keys(seen);
  return cats.length === 1 ? cats[0] : cats.length ? "Mixed" : "Unknown";
}

// 6.83 (maintainer): the Inspections search works like the permit lists'
// (textHasTerm): each word must appear somewhere in the stop, in any of
// its columns or its inspector's name, whatever the letter case. Pure.
function arrivalSearchMatch(values, term){
  term = String(term || "").trim().toLowerCase();
  if (!term) return true;
  return textHasTerm(values.map(function(v){ return v === null || v === undefined ? "" : String(v); })
    .join("\u0001").toLowerCase(), term);
}

// Mark the search words in what was just drawn, as the permit lists do
// (highlightIn, 90-metrics.js): longest word first.
function arrivalMarkSearch(root, selector, term){
  var words = searchWords(String(term || "").trim().toLowerCase()).sort(function(a, b){ return b.length - a.length; });
  if (!root || !words.length) return;
  var regex = new RegExp(words.map(escapeRe).join("|"), "gi");
  var targets = root.querySelectorAll(selector);
  for (var i = 0; i < targets.length; i++) {
    regex.lastIndex = 0;
    highlightIn(targets[i], regex);
  }
}
var ARRIVAL_MARK_TODAY = ".arr-toggle .arr-name, .arr-permit a.pid, .arr-addr, .arr-type, .arr-cat, .arr-status, .arr-note";

// Arrange the answer for display. `opts`: search (text), inspectors,
// categories, statuses (arrays; empty = all), hideDone (completed stops
// collapsed, still counted), sort "route" | "time" | "street". Returns
// {groups, counts}; each group carries its complete route size whatever
// is shown (R-UI-6). The calculation is never repeated.
function arrivalBoard(env, opts){
  opts = opts || {};
  var C = CONFIG.ARRIVALS;
  var routeNames = Object.create(null);
  env.routes.forEach(function(r){ routeNames[r.inspector_id] = r.inspector_name; });
  function listed(list, value){ return !list || !list.length || list.indexOf(value) >= 0; }
  function shown(stop){
    if (opts.hideDone && arrivalStopDone(stop)) return false;
    if (!listed(opts.inspectors, stop.inspector_id || "")) return false;
    if (!listed(opts.categories, stop.category || "")) return false;
    if (!listed(opts.statuses, arrivalStopStatus(stop))) return false;
    return arrivalSearchMatch([stop.parent.record_id, stop.address, stop.inspector_id, stop.inspector_name,
      routeNames[stop.inspector_id], stop.inspection_type, stop.category, arrivalStopStatus(stop),
      stop.entered && stop.entered.note], opts.search);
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
      nameMissing: !route.inspector_name, state: route.state, flags: route.flags, progress: route.progress || null,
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
  if (next.progress === "passed") {
    return {text: "Inspection today: no result entered yet" + more, stop: next.key, timed: false};
  }
  if (trust && trust.badgeTimes && next.prediction) {
    return {text: "Inspection today ~" + next.prediction.projected + more, stop: next.key, timed: true,
      lowConfidence: next.prediction.low_confidence};
  }
  return {text: "Inspection today: time unavailable" + more, stop: next.key, timed: false};
}

// A group's stable key for its folded state: the inspector id, or
// "unassigned" for the unassigned list (whose id is "").
function arrivalGroupKey(g){ return g.id ? "i:" + g.id : "unassigned"; }

var ARRIVAL_COPY_COLUMNS = ["Inspector", "Order", "Permit Number", "Site Address", "Inspection Type", "Category",
  "Projected Arrival", "Window", "Actual Arrival", "Status", "Notes", "Projection Note"];

// 6.85 (maintainer): Accela clears a stop's route order when its result is
// saved, so a resulted stop comes back with no order (the server's
// arrival_service.order_cleared). It is listed first, without a stop
// number or a projected time, in the order its result was entered.
var ARRIVAL_CLEARED_TEXT = "Resulted; route order cleared in Accela";
var ARRIVAL_CLEARED_TITLE = "Accela cleared this inspection's route order when its result was saved, " +
  "so it has no place on the planned route and no projected time";

// The stop's status (6.84): the entered result's, else the route's.
function arrivalStopStatus(stop){
  return (stop.entered && stop.entered.status) || stop.result || stop.status || "";
}

// The stops the board shows, in its order, as Copy list rows (R-UI-10:
// filtered stops, not one row per permit). Times only where the board may
// show them; a stop without one says why. Pure.
function arrivalCopyRows(board, trust){
  var rows = [];
  function add(g, who){
    g.stops.forEach(function(s){
      var p = trust.showTimes ? s.prediction : null;
      var notes = s.reasons.length ? [arrivalReasonText(s)] : [];
      if (s.actual || s.entered) { /* the entered time has its own column */ }
      else if (s.progress === "passed") notes.push("No result entered yet");
      else if (p && p.basis === "progress") notes.push("Projected from the latest entered result");
      if (p && p.low_confidence) notes.push("Low confidence");
      if (s.flags.indexOf("duplicate_order") >= 0) notes.push("Same route order as a stop elsewhere; times may swap");
      if (s.flags.indexOf("order_cleared") >= 0) notes.push(ARRIVAL_CLEARED_TEXT);
      var e = s.entered || {};
      rows.push([who, s.position || "", s.parent.record_id, s.address || "", s.inspection_type || "", s.category,
        p ? p.projected : "", p ? p.earliest + "-" + p.latest : "", e.time || (s.actual ? s.actual.time : ""),
        arrivalStopStatus(s), e.note || "", notes.join("; ")]);
    });
  }
  board.groups.forEach(function(g){ add(g, g.label); });
  add(board.unassigned, "Unassigned");
  return rows;
}

// "1 permit", "2 permits".
function arrivalCount(n, word){ return n + " " + word + (n === 1 ? "" : "s"); }

function arrivalReasonText(stop){
  return stop.reasons.map(function(r){ return ARRIVAL_REASON_TEXT[r] || r; }).join("; ");
}

function arrivalStopHtml(stop, trust){
  var p = stop.prediction, when, e = stop.entered || null;
  // 6.84 (maintainer): the projected time stays beside the entered one, so
  // a finished stop can be compared with its projection at a glance.
  if (p && trust.showTimes) {
    when = '<span class="arr-time"' + (p.basis === "progress" ? ' title="Projected from the inspector\'s latest entered result"' : "") +
      '>' + esc(p.projected) + '</span>' +
      '<span class="arr-window">' + esc(p.earliest) + "–" + esc(p.latest) + '</span>' +
      (p.low_confidence ? '<span class="arr-low" title="Few comparable past routes: a wider, less certain window">Low confidence</span>' : "") +
      (stop.progress === "passed" ? '<span class="arr-passed" title="A later stop on this route has a result; this one has none yet">No result yet</span>' : "");
  } else if (stop.flags.indexOf("order_cleared") >= 0) {
    when = '<span class="arr-none arr-cleared" title="' + esc(ARRIVAL_CLEARED_TITLE) + '">' + esc(ARRIVAL_CLEARED_TEXT) + '</span>';
  } else {
    when = '<span class="arr-none">' + esc(stop.reasons.length ? arrivalReasonText(stop) : "No projected time") + '</span>';
  }
  var permit = renderPermitIdLink({record_id: stop.parent.record_id, accela_id1: stop.parent.id1,
    accela_id2: stop.parent.id2, accela_id3: stop.parent.id3});
  if (stop.flags.indexOf("duplicate_order") >= 0) {
    when += '<span class="arr-flag" title="A stop at another address has the same route order number, so which comes first is not known">Same order as another stop; times may swap</span>';
  }
  var actual = e && e.time ? e.time : stop.actual ? stop.actual.time : "";
  var status = arrivalStopStatus(stop);
  // 6.83 (maintainer): Permit, Site address, Inspection type, Category,
  // Projected arrival; 6.84: then Actual arrival (the time the inspector
  // entered), Status and the inspector's result Notes. The route position
  // is the row's order and its title.
  return '<li class="arr-stop' + (arrivalStopDone(stop) ? " arr-done" : "") + '" data-stop="' + esc(stop.key) +
    '" data-record-id="' + esc(stop.parent.record_id) + '"' +
    (stop.position ? ' title="Stop ' + esc(String(stop.position)) + ' on the route"' : "") + '>' +
    '<span class="arr-permit">' + permit + '</span>' +
    '<span class="arr-addr">' + esc(stop.address || "No address") + '</span>' +
    '<span class="arr-type">' + esc(stop.inspection_type || "Type not given") + '</span>' +
    '<span class="arr-cat">' + esc(stop.category) + '</span>' +
    '<span class="arr-when">' + when + '</span>' +
    '<span class="arr-actual" title="' + esc(actual ? "The result time entered in Accela" : "") + '">' + esc(actual) + '</span>' +
    '<span class="arr-status' + (status && status.toUpperCase() !== "SCHEDULED" ? " arr-status-set" : "") + '">' + esc(status) + '</span>' +
    '<span class="arr-note">' + esc(e && e.note ? e.note : "") + '</span>' +
    '</li>';
}

// The column names over each inspector's stops (the same grid as a row).
var ARRIVAL_STOPS_HEAD = '<div class="arr-stops-head" aria-hidden="true"><span>Permit</span><span>Site address</span>' +
  '<span>Inspection type</span><span>Category</span><span>Projected arrival</span><span>Actual arrival</span>' +
  '<span>Status</span><span>Notes</span></div>';

// Reserve space for the rows that passed the filters, including special
// groups on the earlier day. Keep the grid/table intact for column sizing.
// Is a group folded? `collapsed` holds each group the person folded or
// opened by hand; "*" is what every other group does (6.92: Collapse all
// folds the groups that appear later too). Pure.
function arrivalFolded(collapsed, key){
  collapsed = collapsed || {};
  return Object.prototype.hasOwnProperty.call(collapsed, key) ? !!collapsed[key] : !!collapsed["*"];
}

// A group's fold button and the id of the list it hides (both views).
function arrivalToggleHtml(heading, listId, folded){
  return '<h3><button type="button" class="arr-toggle" aria-expanded="' + (folded ? "false" : "true") + '" aria-controls="' + listId + '">' +
    '<span class="arr-caret" aria-hidden="true"></span><span class="arr-name">' + esc(heading) + '</span></button></h3>';
}

function arrivalGroupStart(key, cls, rows){
  return '<section class="arr-group' + (cls ? " " + esc(cls) : "") + '" style="--arr-rows:' +
    rows.length + '" data-group="' + esc(key) + '">';
}

// The board's HTML (pure). Every value is escaped; element ids are made
// from the group's position only, so a permit with several stops never
// repeats one. `collapsed` (optional): group keys whose stop list is folded
// (R-UI-11: a refresh keeps them folded). Each group heading is a real
// button with aria-expanded.
function arrivalBoardHtml(board, trust, collapsed){
  collapsed = collapsed || {};
  var groupIndex = 0;
  var out = ['<div class="arr-board">'];
  out.push('<div class="arr-trust">' + trust.lines.map(function(l){ return '<p>' + esc(l) + '</p>'; }).join("") + '</div>');
  if (trust.state === "source_failed" || trust.state === "not_checked" || trust.state === "other_day") {
    out.push('</div>');      // nothing below may look like a complete day
    return out.join("");
  }
  out.push('<p class="arr-counts">' + esc(board.counts.shown + " of " + arrivalCount(board.counts.inspections, "inspection") + " · " +
    arrivalCount(board.counts.inspectors, "inspector") + " · " + arrivalCount(board.counts.permits, "permit")) + '</p>');
  function section(g, heading){
    var key = arrivalGroupKey(g), folded = arrivalFolded(collapsed, key), listId = "arr-stops-" + (groupIndex++);
    var times = g.first && trust.showTimes ? " · " + g.first + "–" + g.last : "";
    var state = g.state === "incomplete" ? " · No projected times: a stop is missing information"
      : g.state === "not_projected" && trust.showTimes ? " · Not projected" : "";
    if (g.progress && trust.showTimes) {
      state += " · " + arrivalCount(g.progress.completed, "result") + " entered; " +
        (g.progress.updated ? "later stops follow the one entered at " + g.progress.through : "latest entered at " + g.progress.through);
    }
    out.push(arrivalGroupStart(key, "arr-" + g.state + (folded ? " arr-folded" : ""), g.stops) +
      arrivalToggleHtml(heading, listId, folded) +
      '<p class="arr-group-meta">' + esc(g.stops.length + " of " + arrivalCount(g.total, "stop") +
        (g.permits !== undefined ? " · " + arrivalCount(g.permits, "permit") : "") + times + state +
        (g.flags.indexOf("duplicate_orders") >= 0 ? " · Two stops at different addresses share an order number" : "") +
        (g.unknownInspector && g.state === "projected" ? " · Not in the model's inspector list: less reliable" : "")) + '</p>' +
      '<div class="arr-stops-wrap" id="' + listId + '"' + (folded ? " hidden" : "") + '>' + ARRIVAL_STOPS_HEAD +
      '<ol class="arr-stops">' + g.stops.map(function(s){ return arrivalStopHtml(s, trust); }).join("") + '</ol></div></section>');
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

// ---------------------------------------------------------------------------
// The Inspections section on the page (plan 10.1, 10.6). Its layout is
// "routes": a panel of its own (the board), not the permit list, so it has
// no REVIEW_TYPES view and no record-row handlers are shared with it. The
// section exists only once arrivalsAvailable() says so: CONFIG.ARRIVALS
// .ENABLED, a server that reads live routes (arrival_routes = live, the
// release's setting since 6.70), or a developer's synthetic route file on
// the local server (PERMIT_DASH_ARRIVAL_FIXTURE). Where a computer sets off
// the server answers "not_verified" and no tab appears (R-UI-2: ship no
// empty tab).
// ---------------------------------------------------------------------------

// One loader state for the board (and, later, the badges): one snapshot,
// one freshness policy (R-UI-19). `gen` changes with every request and the
// Madison date, so a late answer for an earlier request never commits
// (R-UI-18).
var ARR = {status: null, env: null, problem: "", date: "", gen: 0, inflight: null, loading: false,
  failures: 0, timer: null, dayTimer: null, notice: "", registered: false, wired: false,
  collapsed: {}, announced: "", pending: null, userMoved: false};

function arrivalsAvailable(status){
  return !!(CONFIG.ARRIVALS.ENABLED || (status && (status.route_source === "synthetic" || status.route_source === "live")));
}

// The wait before the next automatic read (R-UI-16): the refresh interval,
// or after failures a shorter, doubling retry (30 s, 1, 2, 4 minutes ...)
// that never exceeds it; +/-10% jitter so staff PCs do not retry together.
// `rand` is 0..1.
function arrivalNextDelayMs(failures, rand){
  var base = CONFIG.ARRIVALS.REFRESH_MINUTES * 60000;
  var wait = failures > 0 ? Math.min(base, 30000 * Math.pow(2, Math.min(failures, 10) - 1)) : base;
  return Math.round(wait * (0.9 + 0.2 * (rand || 0)));
}

function arrivalClock(stamp){
  var at = Date.parse(stamp || "");
  if (isNaN(at)) return "unknown";
  try {
    return new Date(at).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", timeZone: "America/Chicago"});
  } catch (e) {
    return "unknown";
  }
}

// The freshness line (plan 10.6): route date, server read time,
// calculation time and the route snapshot. Fetch time is not an upstream
// watermark, so it is called "read", never "updated in Accela".
function arrivalFreshnessText(env){
  if (!env || env.failed) return "";
  var parts = ["Routes for " + env.date, "read " + arrivalClock(env.source.fetched_at) + " CT",
    "calculated " + arrivalClock(env.calculated_at) + " CT"];
  if (env.source.snapshot_hash) parts.push("snapshot " + String(env.source.snapshot_hash).slice(0, 8));
  if (env.engine && env.engine.version) parts.push("engine " + env.engine.version);
  return parts.join(" · ");
}

// What changed between two reads of the same day (R-UI-17). Says
// "observed", because the read time is all the page knows.
function arrivalChangeNotice(prev, env, nowMs){
  if (!prev || !env || prev.failed || env.failed || prev.date !== env.date) return "";
  var at = arrivalClock(new Date(nowMs).toISOString());
  var notes = [];
  if (prev.source.snapshot_hash !== env.source.snapshot_hash) notes.push("Route change observed at " + at + " CT.");
  var a = prev.model.identity ? prev.model.identity.short_hash : "", b = env.model.identity ? env.model.identity.short_hash : "";
  if (a !== b || prev.model.state !== env.model.state) notes.push("Projection model changed at " + at + " CT.");
  return notes.join(" ");
}

// The display choices in words, for the printed board (R-UI-10).
function arrivalFilterText(opts, names){
  var parts = [];
  if (String(opts.search || "").trim()) parts.push('search "' + String(opts.search).trim() + '"');
  if (opts.inspectors && opts.inspectors.length) parts.push("inspectors " + opts.inspectors.map(function(id){
    return (names && names[id]) || id;
  }).join(", "));
  if (opts.categories && opts.categories.length) parts.push("category " + opts.categories.join(", "));
  if (opts.statuses && opts.statuses.length) parts.push("status " + opts.statuses.join(", "));
  if (opts.hideDone) parts.push("completed hidden");
  var sort = {time: "projected time", street: "street name"}[opts.sort] || "route order";
  return (parts.length ? "Showing " + parts.join("; ") : "Showing every inspection") + "; sorted by " + sort + ".";
}

function arrivalSynthetic(env){
  return !!(env && !env.failed && env.source && env.source.freshness === "synthetic");
}

// Check whether the server offers the section (once, after the first data
// request has started: arrivals never delay the permit lists, R-UI-14).
function arrivalsProbe(){
  if (!/^https?:$/.test(location.protocol) || typeof fetch !== "function") return;
  // A person who picks a section or view before the probe answers is not
  // moved to Inspections by a saved "open here" choice.
  document.addEventListener("change", function(ev){
    var name = ev.target && ev.target.name;
    if (name === "section" || name === "rt") ARR.userMoved = true;
  }, true);
  arrivalsFetchJson("arrival_status.json").then(function(status){
    ARR.status = status;
    arrivalsMaybeRegister();
  }, function(){
    arrivalsMaybeRegister();
  });
}

function arrivalsMaybeRegister(){
  if (ARR.registered || !arrivalsAvailable(ARR.status)) return;
  ARR.registered = true;
  registerLayoutSection({id: "insp", label: "Inspections", layout: "routes",
    onOpen: arrivalsOpened, onClose: arrivalsClosed});
  arrivalsWire();
  var prefs = readArrivalPrefs();
  arrivalsApplyPrefs(prefs);
  if (prefs.open && !ARR.userMoved) openLayoutSection("insp");
  if (CONFIG.ARRIVALS.LOAD_AT_START) setTimeout(function(){ if (!ARR.env && !ARR.inflight) arrivalsLoad(); }, 1500);
  ARR.dayTimer = setInterval(arrivalsDayCheck, 60000);
  document.addEventListener("visibilitychange", function(){
    if (document.hidden) return;
    var age = ARR.env && !ARR.env.failed ? arrivalAgeMinutes(ARR.env.source.fetched_at, Date.now()) : null;
    if (!arrivalsDayCheck() && (age === null || age > CONFIG.ARRIVALS.REFRESH_MINUTES)) arrivalsLoad();
  });
}

function arrivalsFetchJson(name){
  // Bound both headers and body: a lost response must release the shared
  // in-flight read, re-enable Refresh and enter the ordinary retry path.
  return new Promise(function(resolve, reject){
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function(){
      if (controller) controller.abort();
      reject(new Error("arrival read timed out"));
    }, CONFIG.ARRIVALS.REQUEST_TIMEOUT_MS);
    var options = {cache: "no-store", credentials: "same-origin"};
    if (controller) options.signal = controller.signal;
    fetch(name, options).then(function(resp){
      return resp.text().then(function(text){
        var body;
        try { body = JSON.parse(text); } catch (e) { throw new Error("not JSON"); }
        if (!resp.ok) { var err = new Error("HTTP " + resp.status); err.body = body; throw err; }
        return body;
      });
    }).then(function(body){ clearTimeout(timer); resolve(body); }, function(err){ clearTimeout(timer); reject(err); });
  });
}

// At the Madison date boundary: drop yesterday's claims and read the new
// day (R-UI-18). Returns true when the day changed.
function arrivalsDayCheck(){
  var today = chicagoDateIso();
  if (!today || !ARR.date || today === ARR.date) return false;
  ARR.gen++;
  ARR.env = null; ARR.problem = ""; ARR.notice = ""; ARR.inflight = null; ARR.loading = false;
  ARR.date = today;
  arrivalReviewDateLimits();
  renderArrivals();
  arrivalsLoad();
  return true;
}

// Read today's answer (and the model status). Requests in flight for the
// same day are shared; nothing overlaps (R-UI-16).
function arrivalsLoad(){
  var today = chicagoDateIso();
  if (!today) { ARR.problem = "This browser cannot tell the date in Madison."; renderArrivals(); return null; }
  if (ARR.inflight && ARR.date === today) return ARR.inflight;
  if (ARR.date !== today) { ARR.env = null; ARR.notice = ""; }
  ARR.date = today;
  var gen = ++ARR.gen;
  ARR.loading = true;
  renderArrivals();
  clearTimeout(ARR.timer);
  var status = arrivalsFetchJson("arrival_status.json").then(null, function(){ return ARR.status; });
  var answer = arrivalsFetchJson("arrival_predictions.json?date=" + encodeURIComponent(today));
  ARR.inflight = Promise.all([answer, status]).then(function(got){
    if (gen !== ARR.gen) return;
    ARR.status = got[1];
    var read = parseArrivalEnvelope(got[0], today);
    if (read.ok) {
      ARR.notice = arrivalChangeNotice(ARR.env, read.env, Date.now()) || ARR.notice;
      ARR.env = read.env;
      ARR.problem = "";
      ARR.failures = read.env.failed ? ARR.failures + 1 : 0;
    } else {
      ARR.problem = read.problem;
      ARR.failures++;
    }
  }, function(){
    if (gen !== ARR.gen) return;
    ARR.problem = "the local dashboard did not answer";
    ARR.failures++;
  }).then(function(){
    if (gen !== ARR.gen) return;
    ARR.inflight = null;
    ARR.loading = false;
    renderArrivals();
    arrivalsAnnounce();
    ARR.timer = setTimeout(function(){
      if (document.hidden) { ARR.timer = null; return; }       // resumes on visibilitychange
      arrivalsLoad();
    }, arrivalNextDelayMs(ARR.failures, Math.random()));
  });
  return ARR.inflight;
}

// The one search box over both Inspections views (6.83).
function arrivalsSearchTerm(){
  var el = document.getElementById("arrSearch");
  return el ? el.value : "";
}

// The board's display choices (all display-only, R-UI-9).
function readArrivalControls(){
  function val(id){ var el = document.getElementById(id); return el ? el.value : ""; }
  var inspectors = [];
  document.querySelectorAll("#arrInspectors input:checked").forEach(function(box){ inspectors.push(box.value); });
  var cat = val("arrCategory"), status = val("arrStatus"), done = document.getElementById("arrHideDone");
  return {search: arrivalsSearchTerm(), inspectors: inspectors, categories: cat ? [cat] : [], statuses: status ? [status] : [],
    hideDone: !!(done && done.checked), sort: val("arrSort") || "route"};
}

// Rebuild a choice list only when its values change, so a refresh keeps
// what is chosen and where the focus is (R-UI-11).
function arrivalsSyncSelect(id, values, anyLabel){
  var el = document.getElementById(id);
  if (!el) return;
  var key = values.join("\u0001");
  if (el.getAttribute("data-values") === key) return;
  var keep = el.value;
  el.innerHTML = '<option value="">' + esc(anyLabel) + '</option>' + values.map(function(v){
    return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
  }).join("");
  el.setAttribute("data-values", key);
  el.value = values.indexOf(keep) >= 0 ? keep : "";
}

function arrivalsSyncInspectors(env){
  var box = document.getElementById("arrInspectors");
  if (!box) return;
  var routes = env && !env.failed ? env.routes : [];
  var key = routes.map(function(r){ return r.inspector_id + "=" + (r.inspector_name || ""); }).join("\u0001");
  if (box.getAttribute("data-values") === key) return;
  var keep = ARR.pending && routes.length ? ARR.pending.inspectors : readArrivalControls().inspectors;
  box.innerHTML = routes.map(function(r){
    var label = r.inspector_name || r.inspector_id + " (no name on record)";
    return '<label><input type="checkbox" value="' + esc(r.inspector_id) + '"' +
      (keep.indexOf(r.inspector_id) >= 0 ? " checked" : "") + '> ' + esc(label) + '</label>';
  }).join("") || '<p class="arr-none">No inspectors today.</p>';
  box.setAttribute("data-values", key);
  arrivalsInspectorCount();
}

function arrivalsInspectorCount(){
  var n = readArrivalControls().inspectors.length, label = document.getElementById("arrInspectorsLabel");
  if (label) label.textContent = n ? "Inspectors (" + n + ")" : "All inspectors";
}

function arrivalsDistinct(env, field){
  var seen = Object.create(null);
  if (env && !env.failed) env.stops.forEach(function(s){
    var value = field === "status" ? arrivalStopStatus(s) : s[field];
    if (value) seen[value] = true;
  });
  return Object.keys(seen).sort();
}

function renderArrivals(){
  var board = document.getElementById("arrivalsBoard");
  if (!board || !ARR.registered) return;
  var env = ARR.env, today = chicagoDateIso();
  var trust;
  if (ARR.problem && (!env || env.date !== today)) {
    trust = {state: "source_failed", showTimes: false, badgeTimes: false,
      lines: ["Today's inspections could not be read (" + ARR.problem + "). Try Refresh; if it keeps failing, tell the maintainer."]};
  } else if (!env && ARR.loading) {
    trust = {state: "loading", showTimes: false, badgeTimes: false, lines: ["Reading today's inspections…"]};
  } else {
    trust = arrivalTrust(env, Date.now(), today);
    if (ARR.problem) trust.lines.unshift("The latest read failed (" + ARR.problem + "); showing the earlier read.");
  }
  if (arrivalSynthetic(env)) trust.lines.unshift("Synthetic test data from a developer file: not real inspections.");
  arrivalsSyncInspectors(env);
  var categories = arrivalsDistinct(env, "category");
  arrivalsSyncSelect("arrCategory", ARRIVAL_CATEGORIES.filter(function(c){
    return categories.indexOf(c) >= 0;
  }), "All categories");
  arrivalsSyncSelect("arrStatus", arrivalsDistinct(env, "status"), "All statuses");
  // Saved choices wait for the first day's answer that has their options;
  // one not on today's routes is skipped (the saved choice stays saved).
  if (ARR.pending && env && !env.failed && env.stops.length) {
    [["arrCategory", ARR.pending.category], ["arrStatus", ARR.pending.status]].forEach(function(pair){
      var el = document.getElementById(pair[0]);
      if (el && pair[1] && el.querySelector('option[value="' + cssEscape(pair[1]) + '"]')) el.value = pair[1];
    });
    ARR.pending = null;
    arrivalsInspectorCount();
  }
  var data = env && !env.failed ? arrivalBoard(env, readArrivalControls()) : null;
  var html = data ? "" : '<div class="arr-board"><div class="arr-trust">' + trust.lines.map(function(l){ return '<p>' + esc(l) + '</p>'; }).join("") + '</div></div>';
  renderInspectionGroups(board, data ? arrivalBoardHtml(data, trust, ARR.collapsed) : html,
    ARRIVAL_MARK_TODAY, data ? arrivalsSearchTerm() : "");
  var panel = document.getElementById("arrivalsPanel");
  if (panel) panel.classList.toggle("arr-synthetic", arrivalSynthetic(env));
  var scope = document.getElementById("arrivalsScope");
  if (scope) {
    var names = {};
    if (env && !env.failed) env.routes.forEach(function(r){ names[r.inspector_id] = r.inspector_name || r.inspector_id; });
    scope.textContent = arrivalFilterText(readArrivalControls(), names);
  }
  var fresh = document.getElementById("arrivalsFresh");
  if (fresh) fresh.textContent = arrivalFreshnessText(env && env.date === today ? env : null);
  var note = document.getElementById("arrivalsNotice");
  if (note && note.textContent !== ARR.notice) note.textContent = ARR.notice;
  var btn = document.getElementById("arrRefresh");
  if (btn) btn.disabled = !!ARR.loading;
  arrivalsSyncPrefsBtn();
}

// ---------------------------------------------------------------------------
// 6.92 (staff request): optional personal defaults, saved on this computer
// only and never shared. "Save my choices" keeps the inspectors, category,
// status, sort and Hide completed; "Open the dashboard here" opens on
// Inspections instead of the permit lists. The search is not saved (as the
// permit lists' Save my filters does not save it).
// ---------------------------------------------------------------------------
var ARRIVAL_PREFS_KEY = "permit-dash-inspections-defaults";
var ARRIVAL_SORTS = ["route", "time", "street"];

// Storage is input, never trusted (pure).
function normalizeArrivalPrefs(v){
  var out = {open: false, choices: null};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  out.open = v.open === true;
  var c = v.choices;
  if (c && typeof c === "object" && !Array.isArray(c)) {
    var ids = Array.isArray(c.inspectors) ? c.inspectors.filter(function(x, i, all){
      return typeof x === "string" && x && all.indexOf(x) === i;
    }).sort() : [];
    out.choices = {inspectors: ids, category: typeof c.category === "string" ? c.category : "",
      status: typeof c.status === "string" ? c.status : "",
      sort: ARRIVAL_SORTS.indexOf(c.sort) >= 0 ? c.sort : "route", hideDone: c.hideDone === true};
  }
  return out;
}

function readArrivalPrefs(){
  try { return normalizeArrivalPrefs(JSON.parse(localStorage.getItem(ARRIVAL_PREFS_KEY) || "null")); }
  catch (e) { return normalizeArrivalPrefs(null); }
}

function writeArrivalPrefs(prefs){
  var notice = document.getElementById("arrPrefsNotice");
  try {
    if (!prefs.open && !prefs.choices) localStorage.removeItem(ARRIVAL_PREFS_KEY);
    else localStorage.setItem(ARRIVAL_PREFS_KEY, JSON.stringify(prefs));
  } catch (e) {
    if (notice) notice.textContent = "Could not save this change. Check browser storage settings.";
    return false;
  }
  if (notice) notice.textContent = "";
  return true;
}

// The choices on screen now, in the saved shape (pure over the controls).
function arrivalChoicesNow(){
  var c = readArrivalControls();
  return normalizeArrivalPrefs({choices: {inspectors: c.inspectors, category: c.categories[0] || "",
    status: c.statuses[0] || "", sort: c.sort, hideDone: c.hideDone}}).choices;
}

function arrivalChoicesSame(a, b){ return !!a && !!b && JSON.stringify(a) === JSON.stringify(b); }

function arrivalsApplyPrefs(prefs){
  var start = document.getElementById("arrStartHere");
  if (start) start.checked = prefs.open;
  if (!prefs.choices) return;
  var sort = document.getElementById("arrSort"), done = document.getElementById("arrHideDone");
  if (sort) sort.value = prefs.choices.sort;
  if (done) done.checked = prefs.choices.hideDone;
  ARR.pending = prefs.choices;
}

function arrivalsSyncPrefsBtn(){
  var btn = document.getElementById("arrSaveChoices");
  if (!btn) return;
  var saved = readArrivalPrefs().choices, same = !ARR.pending && arrivalChoicesSame(saved, arrivalChoicesNow());
  btn.textContent = same ? "Choices saved" : saved ? "Update saved choices" : "Save my choices";
  btn.setAttribute("aria-pressed", same ? "true" : "false");
  btn.disabled = !ARR.env || ARR.env.failed || !ARR.env.stops.length;
  btn.title = btn.disabled ? "Choices can be saved once inspections load." :
    same ? "Click to forget your saved choices." : saved ? "Replace your saved choices with the ones set now."
    : "Remember these inspectors, category, status, sort and Hide completed on this computer.";
}

function arrivalsWirePrefs(){
  var btn = document.getElementById("arrSaveChoices");
  if (btn) btn.addEventListener("click", function(){
    var prefs = readArrivalPrefs(), now = arrivalChoicesNow();
    prefs.choices = arrivalChoicesSame(prefs.choices, now) ? null : now;
    writeArrivalPrefs(prefs);
    arrivalsSyncPrefsBtn();
  });
  var start = document.getElementById("arrStartHere");
  if (start) start.addEventListener("change", function(){
    var prefs = readArrivalPrefs();
    prefs.open = start.checked;
    if (!writeArrivalPrefs(prefs)) start.checked = !start.checked;
  });
}

function arrivalsOpen(){
  return document.documentElement.getAttribute("data-layout") === "routes";
}

// R-UI-11: a refresh replaces the sections, so the browser forgets their
// measured heights. Keep the first visible group at the same offset, even
// if estimates above it change. Read only the outer boxes: measuring a
// stop inside each skipped group would force layout of every table.
function renderInspectionGroups(board, html, selector, search){
  var focus = arrivalsFocusKey(board), y = window.scrollY;
  var scrolled = y > 0 && arrivalsOpen() && board.getBoundingClientRect().top < 0;
  var sizes = new Map(), anchor, top, stop, stopTop;
  if (scrolled) {
    board.querySelectorAll(".arr-group").forEach(function(group){
      var key = group.getAttribute("data-group"), rect = group.getBoundingClientRect();
      if (!anchor && rect.bottom > 0 && rect.top < window.innerHeight) {
        anchor = key;
        top = rect.top;
        // 6.92: inside a long group, keep the first stop on screen where it
        // was; only this one group's rows are measured.
        if (rect.top < 0 && !group.classList.contains("arr-folded")) {
          var rows = group.querySelectorAll("[data-stop]");
          for (var i = 0; i < rows.length; i++) {
            var r = rows[i].getBoundingClientRect();
            if (r.bottom > 0) { stop = rows[i].getAttribute("data-stop"); stopTop = r.top; break; }
          }
        }
      }
      // Intrinsic size excludes the two matching borders. A folded heading
      // must never supply the estimate for an expanded list.
      if (!group.classList.contains("arr-folded")) {
        sizes.set(key, {rows: group.style.getPropertyValue("--arr-rows"), size: rect.height - 2 * group.clientTop});
      }
    });
  }
  board.innerHTML = html;
  arrivalMarkSearch(board, selector, search);
  var next;
  if (scrolled) {
    board.querySelectorAll(".arr-group").forEach(function(group){
      var key = group.getAttribute("data-group"), previous = sizes.get(key);
      if (anchor === key) next = group;
      if (previous && previous.rows === group.style.getPropertyValue("--arr-rows")) {
        group.style.setProperty("--arr-measured", previous.size + "px");
      }
    });
  }
  arrivalsRestoreFocus(board, focus);
  if (!scrolled) return;
  var row = null;
  if (next && stop !== undefined) next.querySelectorAll("[data-stop]").forEach(function(el){
    if (!row && el.getAttribute("data-stop") === stop) row = el;
  });
  if (row) window.scrollTo(0, window.scrollY + row.getBoundingClientRect().top - stopTop);
  else window.scrollTo(0, next ? window.scrollY + next.getBoundingClientRect().top - top : y);
}

// Fold or open one group in place (no redraw), remembering the choice.
function arrivalsToggleGroup(toggle, collapsed){
  var group = toggle.closest("[data-group]"), key = group.getAttribute("data-group");
  var open = arrivalFolded(collapsed, key);
  collapsed[key] = !open;
  arrivalsShowGroup(group, open);
}

function arrivalsShowGroup(group, open){
  var toggle = group.querySelector(".arr-toggle");
  if (!toggle) return;
  toggle.setAttribute("aria-expanded", open ? "true" : "false");
  group.classList.toggle("arr-folded", !open);
  var list = document.getElementById(toggle.getAttribute("aria-controls"));
  if (list) list.hidden = !open;
}

// 6.92 (staff request): Collapse all / Expand all over every inspector
// group of one view. The choice also covers groups a later read or filter
// adds; folding one by hand afterwards still works.
function arrivalsFoldAll(container, holder, fold){
  holder.collapsed = fold ? {"*": true} : {};
  if (container) container.querySelectorAll(".arr-group[data-group]").forEach(function(group){
    arrivalsShowGroup(group, !fold);
  });
}

function arrivalsWireFoldAll(foldId, openId, containerId, state){
  [[foldId, true], [openId, false]].forEach(function(pair){
    var btn = document.getElementById(pair[0]);
    if (btn) btn.addEventListener("click", function(){
      arrivalsFoldAll(document.getElementById(containerId), state(), pair[1]);
    });
  });
}

// What has focus inside the board, as something that survives a redraw.
function arrivalsFocusKey(board){
  var el = document.activeElement;
  if (!el || !board.contains(el)) return null;
  var group = el.closest("[data-group]"), stop = el.closest("[data-stop]");
  if (el.classList.contains("arr-toggle") && group) return {group: group.getAttribute("data-group"), sel: ".arr-toggle"};
  if (stop) return {stop: stop.getAttribute("data-stop"), sel: el.classList.contains("pid-copy") ? ".pid-copy" : ".pid"};
  return null;
}

function arrivalsRestoreFocus(board, key){
  if (!key) return;
  var holder = null;
  board.querySelectorAll(key.group ? "[data-group]" : "[data-stop]").forEach(function(el){
    if (el.getAttribute(key.group ? "data-group" : "data-stop") === (key.group || key.stop)) holder = el;
  });
  var target = holder && holder.querySelector(key.sel);
  if (target) target.focus({preventScroll: true});
}

// One short spoken line when a read ends with a different result than the
// last one announced; an unchanged automatic read says nothing (R-UI-11).
function arrivalsAnnounce(){
  var live = document.getElementById("arrivalsLive");
  if (!live || !arrivalsOpen()) return;
  var text = ARR.problem || (ARR.env && ARR.env.failed) ? "Today's inspections could not be read."
    : ARR.env ? "Today's inspections read: " + arrivalCount(ARR.env.stops.length, "inspection") + "." : "";
  if (ARR.notice && ARR.notice !== ARR.announcedNotice) { text = (text ? text + " " : "") + ARR.notice; ARR.announcedNotice = ARR.notice; }
  else if (text === ARR.announced) return;
  ARR.announced = text;
  live.textContent = text;
}

function arrivalsCopy(btn){
  var env = ARR.env, today = chicagoDateIso();
  function say(text){ flashLabel(btn, text, 4000); }
  if (!env || env.failed || env.date !== today) { say("Nothing to copy"); return; }
  var trust = arrivalTrust(env, Date.now(), today);
  var rows = arrivalCopyRows(arrivalBoard(env, readArrivalControls()), trust);
  if (!rows.length) { say("Nothing to copy"); return; }
  copyTable(listCopyTable(rows, ARRIVAL_COPY_COLUMNS), function(ok){
    say(ok ? "Copied " + arrivalCount(rows.length, "inspection") : "Could not copy");
  });
}

function arrivalsOpened(){
  document.title = "Inspections – Permit Review Dashboard";
  if (!ARR.env && !ARR.inflight) arrivalsLoad();
  renderArrivals();
  // 6.79: an earlier day's results, when that view was the one left open.
  if (ARV.mode === "review") arrivalsSetMode("review");
}

function arrivalsClosed(){
  document.title = "Permit Review Dashboard";
}

function arrivalsWire(){
  if (ARR.wired) return;
  ARR.wired = true;
  arrivalReviewWire();
  var rerender = function(){ arrivalsInspectorCount(); renderArrivals(); };
  ["arrCategory", "arrStatus", "arrSort", "arrHideDone"].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.addEventListener("change", rerender);
  });
  var search = document.getElementById("arrSearch");
  // 6.83: the search is shared by both views; it redraws the one shown.
  if (search) search.addEventListener("input", function(){
    if (ARV.mode === "review") renderArrivalReview(); else rerender();
  });
  var inspectors = document.getElementById("arrInspectors");
  if (inspectors) inspectors.addEventListener("change", rerender);
  var refresh = document.getElementById("arrRefresh");
  if (refresh) refresh.addEventListener("click", function(){ arrivalsLoad(); });
  var copyBtn = document.getElementById("arrCopy");
  if (copyBtn) copyBtn.addEventListener("click", function(){ arrivalsCopy(copyBtn); });
  arrivalsWireFoldAll("arrFoldAll", "arrOpenAll", "arrivalsBoard", function(){ return ARR; });
  arrivalsWirePrefs();
  var print = document.getElementById("arrPrint");
  if (print) print.addEventListener("click", function(){ window.print(); });
  // The permit link and its Copy Permit Number menu: the shared handlers,
  // which read the permit from the stop's data-record-id.
  var board = document.getElementById("arrivalsBoard");
  if (board) board.addEventListener("click", function(ev){
    var toggle = ev.target.closest(".arr-toggle");
    if (toggle) { arrivalsToggleGroup(toggle, ARR.collapsed); return; }
    var link = ev.target.closest("a.pid");
    if (link) { openPermitLink(link, ev); return; }
    var copy = ev.target.closest(".pid-copy");
    if (copy) copyPermitNumber(copy, ev);
  });
}
