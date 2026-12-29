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
var ARRIVAL_RESULT_STATES = ["read", "unavailable", "not_read"];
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
  route_incomplete: "Another stop on this route is missing information",
  // D-08: the day would be projected from its start without the cleared
  // stops, so a time that follows no entered result is not shown.
  orders_cleared: "No projected time: Accela cleared the route order of other stops on this route"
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
  if (arrivalStopCalledOff(s) && (p || s.progress)) return "a cancelled or rescheduled stop has a time";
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
  // A missing route (or unassigned stop) can leave all remaining keys
  // and positions consistent. Verify the server's independent totals too.
  if (!obj.counts || src.rows !== obj.stops.length || obj.counts.stops !== obj.stops.length ||
      obj.counts.routes !== obj.routes.length || obj.counts.unassigned !== obj.unassigned.length) {
    return no("the route and inspection counts do not match the reported stops");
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
    // A cancelled stop may keep its number; the cancelled and rescheduled
    // ones without a number come last (D-39).
    var cleared = 0, last = 0;
    for (var s = 0; s < route.stops.length; s++) {
      if (!place(route.stops[s])) return no("a route names an unknown or repeated stop");
      var member = byKey[route.stops[s]];
      if (member.flags.indexOf("order_cleared") >= 0) {
        if (cleared !== s || member.position !== null || member.prediction) {
          return no("a cleared stop is out of place");
        }
        cleared++;
      }
      if (member.position === null && arrivalStopCalledOff(member)) last++;
      if (member.inspector_id !== route.inspector_id ||
          (s >= cleared && member.position !== (last ? null : s + 1 - cleared)) ||
          (last && !arrivalStopCalledOff(member))) {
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
  // 7.22 (INSP1): whether today's entered results were read. An earlier
  // server sends none; progress applied (or not supported) means it read them.
  var entered = obj.entered_results, results;
  if (entered === undefined || entered === null) {
    results = progress && (progress.state === "applied" || progress.state === "not_supported") ? "read" : "not_read";
  } else if (entered && typeof entered === "object" && ARRIVAL_RESULT_STATES.indexOf(entered.state) >= 0) {
    results = entered.state;
  } else {
    return no("the entered results state is unknown");
  }
  return {ok: true, env: {date: date, failed: false, source: src, model: model, engine: obj.engine,
    calculated_at: obj.calculated_at, counts: obj.counts, routes: obj.routes, unassigned: obj.unassigned,
    stops: obj.stops, byKey: byKey, progress: progress ? progress.state : "not_read", results: results}};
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
    lines: ["These inspections are for " + arrivalDayText(env.date) + ", not today. Refresh to read today's."]};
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
      ? "Projected times could not be updated from entered results. Refresh Inspections to try again."
      : "Today's entered results could not be read. Times and notes may be missing. Refresh Inspections to try again.");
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
  return {state: state, showTimes: showTimes, stale: stale,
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

// As in arrival_service._permit_count, count each Accela parent once.
// A public permit number can label more than one parent.
function arrivalPermitCount(stops){
  var parents = new Set();
  stops.forEach(function(s){
    var p = s.parent;
    parents.add([p.agency, p.id1, p.id2, p.id3].join("|"));
  });
  return parents.size;
}

// ---------------------------------------------------------------------------
// 7.22 (INSP1): Needs attention. Two claims only, each from evidence the
// answer carries, never from the clock (an elapsed projected time alone
// never flags a stop; a time is a guess, not a missed visit):
//   * "unassigned": an unfinished inspection with no inspector;
//   * "no_result": an unfinished route stop before a later stop on the same
//     route that has a result (probably done, not yet entered). Claimed only
//     when today's entered results were read: a failed result read must not
//     look like a clean board. A stop whose route order another stop shares
//     (duplicate_order) has no known place, so it neither makes nor gets
//     this claim; a stop whose order Accela cleared has no position.
// A cancelled or rescheduled inspection waits for nobody and no result, and
// its place on the route says nothing about earlier stops: never listed here.
// Keyed by stop key, so a stop is listed once whatever else is true of it.
// ---------------------------------------------------------------------------
var ARRIVAL_ATTENTION_TEXT = {
  unassigned: "Not assigned to an inspector",
  no_result: "No result entered, though a later stop on this route has one"
};

// {stop key: [reason, ...]} over the whole day (pure).
function arrivalAttention(env){
  var out = Object.create(null);
  if (!env || env.failed) return out;
  env.unassigned.forEach(function(key){
    if (!arrivalStopDone(env.byKey[key]) && !arrivalStopCalledOff(env.byKey[key])) out[key] = ["unassigned"];
  });
  if (env.results !== "read") return out;
  env.routes.forEach(function(route){
    var members = route.stops.map(function(key){ return env.byKey[key]; });
    // Display positions separate same-site ties and put unusable orders last.
    // Only a strictly later, positive order (arrival_engine.parse_route_order) counts.
    function order(s){
      if (!s.position || s.flags.indexOf("duplicate_order") >= 0 ||
          s.reasons.indexOf("order_unusable") >= 0 || s.reasons.indexOf("order_not_positive") >= 0) return 0;
      var n = Math.trunc(Number(s.route_order));
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    var through = 0;
    members.forEach(function(s){ if (arrivalStopDone(s)) through = Math.max(through, order(s)); });
    members.forEach(function(s){
      var n = order(s);
      if (n && n < through && !arrivalStopDone(s) && !arrivalStopCalledOff(s) && !out[s.key]) out[s.key] = ["no_result"];
    });
  });
  return out;
}

function arrivalAttentionText(reasons){
  return (reasons || []).map(function(r){ return ARRIVAL_ATTENTION_TEXT[r] || r; }).join("; ");
}

// What Needs attention could not check, each said on its own line (pure):
// result gaps when results were not read, finished stops that lost their place
// (D-11, maintainer, 2026-12-21), old route data, routes missing information
// and missing projections (which this list never uses).
function arrivalAttentionLines(info, trust){
  var lines = [];
  if (info.results === "unavailable") {
    lines.push("Today's entered results could not be read, so stops still waiting for a result cannot be checked: only unassigned inspections are listed. Refresh Inspections to try again.");
  } else if (info.results !== "read") {
    lines.push("Today's entered results are not read here, so stops still waiting for a result cannot be checked: only unassigned inspections are listed.");
  }
  // Without its place, a finished stop cannot show that an earlier one still
  // waits for its result. With no results read, the line above says more.
  if (info.cleared && info.results === "read") {
    lines.push("Accela cleared the route order of " + arrivalCount(info.cleared, "finished stop") +
      ". An earlier stop still waiting for a result may be missing from this list.");
  }
  if (trust.stale) lines.push("Route data is old: refresh inspections before acting on this list.");
  if (info.incomplete) {
    lines.push(arrivalCount(info.incomplete, "route") + (info.incomplete === 1 ? " is" : " are") +
      " missing information on a stop; " + (info.incomplete === 1 ? "its" : "their") + " stops are still checked by route order.");
  }
  if (info.unprojected) {
    lines.push(arrivalCount(info.unprojected, "route") + (info.unprojected === 1 ? " has" : " have") +
      " no projected times; this list does not use projected times.");
  }
  return lines;
}

// Arrange the answer for display. `opts`: search (text), inspectors,
// categories, statuses (arrays; empty = all), hideDone (completed stops
// collapsed, still counted), attention (7.22: only stops that need
// attention, with the other filters), sort "route" | "time" | "street". Returns
// {groups, counts}; each group carries its complete route size whatever
// is shown (R-UI-6). The calculation is never repeated.
function arrivalBoard(env, opts){
  opts = opts || {};
  var C = CONFIG.ARRIVALS;
  var routeNames = Object.create(null);
  env.routes.forEach(function(r){ routeNames[r.inspector_id] = r.inspector_name; });
  function listed(list, value){ return !list || !list.length || list.indexOf(value) >= 0; }
  var statuses = (opts.statuses || []).map(collapse);
  var attention = opts.attention ? arrivalAttention(env) : null;
  function shown(stop){
    if (attention && !attention[stop.key]) return false;
    if (opts.hideDone && arrivalStopDone(stop)) return false;
    if (!listed(opts.inspectors, stop.inspector_id || "")) return false;
    if (!listed(opts.categories, stop.category || "")) return false;
    if (!listed(statuses, collapse(arrivalStopStatus(stop)))) return false;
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
    var visible = sortStops(all.filter(shown));
    return {id: route.inspector_id, label: route.inspector_name || route.inspector_id,
      nameMissing: !route.inspector_name, state: route.state, flags: route.flags, progress: route.progress || null,
      unknownInspector: !!route.unknown_inspector, category: route.home_category || arrivalGroupCategory(all),
      total: all.length, off: arrivalCalledOffText(all), done: all.filter(arrivalStopDone).length, permits: arrivalPermitCount(all),
      first: timed.length ? timed[0].prediction.projected : null,
      last: timed.length ? timed[timed.length - 1].prediction.projected : null,
      stops: visible, allOff: all.every(arrivalStopCalledOff)};
  });
  function rank(g){
    var i = C.GROUP_ORDER.indexOf(g.category);
    return i < 0 ? C.GROUP_ORDER.length : i;
  }
  groups.sort(function(a, b){
    return rank(a) - rank(b) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  var unassignedAll = env.unassigned.map(function(key){ return env.byKey[key]; });
  var unassigned = {id: "", label: "Unassigned", state: "unassigned", flags: [], total: unassignedAll.length, off: arrivalCalledOffText(unassignedAll),
    done: unassignedAll.filter(arrivalStopDone).length, stops: sortStops(unassignedAll.filter(shown))};
  var shownCount = unassigned.stops.length;
  groups.forEach(function(g){ shownCount += g.stops.length; });
  var info = null;
  if (attention) {
    info = {total: Object.keys(attention).length, results: env.results,
      cleared: env.stops.filter(function(s){ return s.inspector_id && s.flags.indexOf("order_cleared") >= 0; }).length,
      incomplete: env.routes.filter(function(r){ return r.state === "incomplete"; }).length,
      unprojected: env.model.state === "ready" ? groups.filter(function(g){ return g.state === "not_projected" && !g.allOff; }).length
        : env.routes.length};
  }
  return {groups: groups.filter(function(g){ return g.stops.length || !hasDisplayFilter(opts); }),
    unassigned: unassigned, attention: attention, attentionInfo: info,
    counts: {inspections: env.stops.length, off: arrivalCalledOffText(env.stops), shown: shownCount, inspectors: env.routes.length,
      permits: arrivalPermitCount(env.stops), unassigned: unassignedAll.length}};
}

// " · 1 cancelled, 2 rescheduled" for a counts line, "" when there are none:
// they are on the board and in its totals. Pure.
function arrivalCalledOffText(stops){
  var parts = ["cancelled", "rescheduled"].map(function(kind){
    var n = stops.filter(function(s){ return arrivalStopCalledOff(s) === kind; }).length;
    return n ? n + " " + kind : "";
  }).filter(Boolean);
  return parts.length ? " · " + parts.join(", ") : "";
}

function hasDisplayFilter(opts){
  return !!(String(opts.search || "").trim() || (opts.inspectors && opts.inspectors.length) ||
    (opts.categories && opts.categories.length) || (opts.statuses && opts.statuses.length) || opts.hideDone || opts.attention);
}

// ---------------------------------------------------------------------------
// 7.23 (INSP2): a permit and its inspections today are matched by agency and
// the three Accela ID parts only, never by the permit number shown or the
// address: a public number can label more than one record, and one record
// can carry more than one label. A stop is focused by its full key, which
// adds the inspection number.
// ---------------------------------------------------------------------------
// "AGENCY|id1|id2|id3", or "" when a part is missing (pure).
function arrivalParentKey(agency, id1, id2, id3){
  var parts = [agency, id1, id2, id3].map(function(v){ return v === null || v === undefined ? "" : String(v).trim(); });
  if (parts.some(function(v){ return !v || v.indexOf("|") >= 0; })) return "";
  parts[0] = parts[0].toUpperCase();
  return parts.join("|");
}

function arrivalStopParentKey(stop){
  var p = stop.parent;
  return arrivalParentKey(p.agency, p.id1, p.id2, p.id3);
}

// A loaded record's key: only a verified identity (all three ID parts, no
// conflict between sources) can be matched.
function arrivalRecordParentKey(p){
  if (!p) return "";
  var id = recordIdentity(p);
  return id.verified ? arrivalParentKey(id.agency, p.accela_id1, p.accela_id2, p.accela_id3) : "";
}

// One parent's stops today, in board order (each route in the answer's
// order, then the unassigned list), with the inspector's name (pure).
function arrivalParentStops(env, key){
  var out = [];
  if (!key || !env || env.failed) return out;
  env.routes.forEach(function(r){
    r.stops.forEach(function(k){
      var s = env.byKey[k];
      if (arrivalStopParentKey(s) === key) out.push({stop: s, inspector: r.inspector_name || r.inspector_id});
    });
  });
  env.unassigned.forEach(function(k){
    var s = env.byKey[k];
    if (arrivalStopParentKey(s) === key) out.push({stop: s, inspector: ""});
  });
  return out;
}

// What can be said about one parent's inspections today (pure). `read`:
// {env, problem, loading}; trust from arrivalTrust. States: no_key (the
// record has no full Accela ID), loading, unchecked, unavailable (the read
// failed), other_day (an answer for another Madison day: never shown as
// today's), none, found. `stale`: the answer is old, or the latest read
// failed and this is the earlier one.
function arrivalLookup(read, trust, key){
  var env = read.env;
  if (!key) return {state: "no_key", stops: [], stale: false};
  if (!env && read.loading) return {state: "loading", stops: [], stale: false};
  if (!env) return {state: read.problem ? "unavailable" : "unchecked", stops: [], stale: false};
  if (trust.state === "other_day" || trust.state === "not_checked") return {state: "other_day", stops: [], stale: false};
  if (env.failed || trust.state === "source_failed") return {state: "unavailable", stops: [], stale: false};
  var stops = arrivalParentStops(env, key);
  return {state: stops.length ? "found" : "none", stops: stops, stale: !!(trust.stale || read.problem)};
}

var ARRIVAL_LOOKUP_TEXT = {
  no_key: "Today's inspections cannot be matched: this record has no full Accela ID.",
  loading: "Reading today's inspections…",
  unchecked: "Today's inspections have not been checked yet.",
  unavailable: "Today's inspections could not be read. Try Refresh Inspections; if it keeps failing, tell the maintainer.",
  other_day: "Today's inspections are not read for today yet.",
  none: "No inspection on today's routes for this permit."
};

// The Full details section (pure): every stop of the parent, each with a
// button that shows that exact stop on Today's routes.
function arrivalDetailsHtml(look, trust){
  var out = [];
  if (look.state !== "found") out.push('<p class="dr-note">' + esc(ARRIVAL_LOOKUP_TEXT[look.state] || "") + '</p>');
  if (look.state === "unchecked" || look.state === "other_day") {
    out.push('<button type="button" class="dr-btn arr-check-now">Check Today\'s Inspections</button>');
  }
  if (look.stale && (look.state === "found" || look.state === "none")) {
    out.push('<p class="dr-note">Route data is old. Refresh Inspections before relying on it.</p>');
  }
  if (look.state !== "found") return out.join("");
  out.push('<p class="dr-note">' + esc(arrivalCount(look.stops.length, "inspection") + " on today's routes") + '</p>');
  out.push('<table class="arr-detail"><thead><tr><th>Inspector</th><th>Stop</th><th>Inspection Type</th>' +
    '<th>Projected Arrival</th><th>Status</th><th><span class="visually-hidden">Show</span></th></tr></thead><tbody>' +
    look.stops.map(function(row){
      var s = row.stop, p = trust.showTimes && !arrivalStopDone(s) ? s.prediction : null;
      var place = s.position ? String(s.position) : s.flags.indexOf("order_cleared") >= 0 ? "Order Cleared" : "";
      return '<tr data-stop="' + esc(s.key) + '"><td>' + esc(row.inspector || "Unassigned") + '</td><td>' + esc(place) + '</td>' +
        '<td>' + esc(s.inspection_type || "Type not given") + '</td><td>' + esc(p ? p.projected + " (" + p.earliest + "–" + p.latest + ")" : ARRIVAL_CALLED_OFF_TEXT[arrivalStopCalledOff(s)] || "") + '</td>' +
        '<td>' + esc(arrivalStopStatus(s)) + '</td>' +
        '<td><button type="button" class="dr-btn arr-goto" data-arr-goto="' + esc(s.key) + '">Show On Today\'s Routes</button></td></tr>';
    }).join("") + '</tbody></table>');
  return out.join("");
}

// One permit's inspections today, for its badge (R-UI-12): lead with the
// next stop not yet done, in route order; never present a finished stop
// as a coming arrival. Returns null when the permit has none today.
// 7.23 (INSP2): matched by the parent key, never by the permit number.
// D-39: a cancelled or rescheduled inspection is not coming, so it is neither
// next nor counted; a permit with no other today says that instead.
function arrivalBadge(env, parentKey, trust){
  if (!env || env.failed || !parentKey) return null;
  var mine = arrivalParentStops(env, parentKey).map(function(row){ return row.stop; });
  if (!mine.length) return null;
  var off = arrivalStopCalledOff(mine[0]), all = mine;
  mine = mine.filter(function(s){ return !arrivalStopCalledOff(s); });
  if (!mine.length) {
    var both = all.some(function(s){ return arrivalStopCalledOff(s) !== off; });
    return {text: "Today's inspection" + (all.length > 1 ? "s " : " ") + (both ? "cancelled or rescheduled" : off) +
      (all.length > 1 ? " (" + all.length + ")" : ""), stop: all[0].key, timed: false};
  }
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

// D-39 (maintainer): a cancelled or rescheduled inspection stays on the day's
// board, says so where its projected arrival would be, and has no time.
var ARRIVAL_CALLED_OFF_TEXT = {cancelled: "Cancelled", rescheduled: "Rescheduled"};

// The stop's status (6.84): the entered result's, else the route's. A
// cancelled or rescheduled one shows Accela's status, never its result type.
// A cancellation timestamp records an administrative action, not a visit.
function arrivalActualTime(stop){
  if (arrivalStopCalledOff(stop)) return "";
  return (stop.entered && stop.entered.time) || (stop.actual && stop.actual.time) || "";
}

function arrivalStopStatus(stop){
  if (arrivalStopCalledOff(stop)) return stop.status || "";
  return (stop.entered && stop.entered.status) || stop.result || stop.status || "";
}

// The stops the board shows, in its order, as Copy list rows (R-UI-10:
// filtered stops, not one row per permit). Times only where the board may
// show them; a stop without one says why. Pure.
// A stop's permit as a record: its number and Accela key, for its link.
function arrivalRecord(stop){
  var p = stop.parent;
  return {record_id: p.record_id, accela_id1: p.id1, accela_id2: p.id2, accela_id3: p.id3};
}

function arrivalCopyRows(board, trust){
  var rows = [];
  function add(g, who){
    g.stops.forEach(function(s){
      var p = trust.showTimes ? s.prediction : null;
      var notes = board.attention && board.attention[s.key] ? ["Needs attention: " + arrivalAttentionText(board.attention[s.key])] : [];
      if (trust.stale || trust.refreshFailed) notes.push("Earlier route data. Refresh before relying on it.");
      if (s.reasons.length) notes.push(arrivalReasonText(s));
      if (arrivalStopCalledOff(s)) notes.push(ARRIVAL_CALLED_OFF_TEXT[arrivalStopCalledOff(s)] + ": no projected time");
      if (s.actual || s.entered) { /* the entered time has its own column */ }
      else if (s.progress === "passed") notes.push("No result entered yet");
      else if (p && p.basis === "progress") notes.push("Projected from the latest entered result");
      if (p && p.low_confidence) notes.push("Low Confidence");
      if (s.flags.indexOf("duplicate_order") >= 0) notes.push("Same route order as a stop elsewhere; times may swap");
      if (s.flags.indexOf("order_cleared") >= 0) notes.push(ARRIVAL_CLEARED_TEXT);
      var e = s.entered || {};
      rows.push(copyRowLinked([who, s.position || "", s.parent.record_id, s.address || "", s.inspection_type || "", s.category,
        p ? p.projected : "", p ? p.earliest + "-" + p.latest : "", arrivalActualTime(s),
        arrivalStopStatus(s), e.note || "", notes.join("; ")], 2, arrivalRecord(s)));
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

// Nothing to show on either Inspections view, in the box every list uses.
function arrivalEmptyHtml(text, reset){ return '<div class="arr-empty">' + emptyStateHtml(text, reset) + '</div>'; }

function arrivalStopHtml(stop, trust, attention){
  var p = stop.prediction, when, e = stop.entered || null, off = arrivalStopCalledOff(stop);
  // 6.84 (maintainer): the projected time stays beside the entered one, so
  // a finished stop can be compared with its projection at a glance.
  if (p && trust.showTimes) {
    when = '<span class="arr-time"' + (p.basis === "progress" ? ' title="Projected from the inspector\'s latest entered result"' : "") +
      '>' + esc(p.projected) + '</span>' +
      '<span class="arr-window">' + esc(p.earliest) + "–" + esc(p.latest) + '</span>' +
      (p.low_confidence ? '<span class="arr-low" title="Few comparable past routes: a wider, less certain window">Low Confidence</span>' : "");
  } else if (off) {
    when = '<span class="arr-none">' + esc(ARRIVAL_CALLED_OFF_TEXT[off]) + '</span>';
  } else if (stop.flags.indexOf("order_cleared") >= 0) {
    when = '<span class="arr-none arr-cleared" title="' + esc(ARRIVAL_CLEARED_TITLE) + '">' + esc(ARRIVAL_CLEARED_TEXT) + '</span>';
  } else {
    when = '<span class="arr-none">' + esc(stop.reasons.length ? arrivalReasonText(stop) : "No projected time") + '</span>';
  }
  if (stop.progress === "passed" && trust.showTimes) {
    when += '<span class="arr-passed" title="A later stop on this route has a result; this one has none yet">No result yet</span>';
  }
  var permit = renderPermitIdLink(arrivalRecord(stop));
  if (stop.flags.indexOf("duplicate_order") >= 0) {
    when += '<span class="arr-flag" title="A stop at another address has the same route order number, so which comes first is not known">Same order as another stop; times may swap</span>';
  }
  if (attention) when = '<span class="arr-attn">' + esc(arrivalAttentionText(attention)) + '</span>' + when;
  var actual = arrivalActualTime(stop);
  var status = arrivalStopStatus(stop);
  // 6.83 (maintainer): Permit, Site address, Inspection type, Category,
  // Projected arrival; 6.84: then Actual arrival (the time the inspector
  // entered), Status and the inspector's result Notes. The route position
  // is the row's order and its title.
  return '<li class="arr-stop' + (arrivalStopDone(stop) ? " arr-done" : "") + (attention ? " arr-needs" : "") + '" data-stop="' + esc(stop.key) +
    '" data-record-id="' + esc(stop.parent.record_id) + '"' +
    (stop.position ? ' title="Stop ' + esc(String(stop.position)) + ' on the route"' : "") + '>' +
    '<span class="arr-permit">' + permit +
      '<button type="button" class="arr-details" data-arr-details="' + esc(stop.key) + '" aria-label="Full Details for ' + esc(stop.parent.record_id) + '">Full Details</button></span>' +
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
var ARRIVAL_STOPS_HEAD = '<div class="arr-stops-head" aria-hidden="true"><span>Permit</span><span>Site Address</span>' +
  '<span>Inspection Type</span><span>Category</span><span>Projected Arrival</span><span>Actual Arrival</span>' +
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
    arrivalCount(board.counts.inspectors, "inspector") + " · " + arrivalCount(board.counts.permits, "permit") + board.counts.off) + '</p>');
  var info = board.attentionInfo;
  if (info) {
    out.push('<div class="arr-attn-notes"><p><strong>' + esc(arrivalCount(info.total, "inspection") +
      (info.total === 1 ? " needs" : " need") + " attention today") + '</strong></p>' +
      arrivalAttentionLines(info, trust).map(function(l){ return '<p>' + esc(l) + '</p>'; }).join("") + '</div>');
  }
  function section(g, heading){
    var key = arrivalGroupKey(g), folded = arrivalFolded(collapsed, key), listId = "arr-stops-" + (groupIndex++);
    var times = g.first && trust.showTimes ? " · " + g.first + "–" + g.last : "";
    var state = g.state === "incomplete" ? " · No projected times: a stop is missing information"
      : g.state === "not_projected" && trust.showTimes && !g.allOff ? " · Not projected" : "";
    if (g.progress && trust.showTimes) {
      state += " · " + arrivalCount(g.progress.completed, "result") + " entered; " +
        (g.progress.updated ? "later stops follow the one entered at " + g.progress.through : "latest entered at " + g.progress.through);
    }
    out.push(arrivalGroupStart(key, "arr-" + g.state + (folded ? " arr-folded" : ""), g.stops) +
      arrivalToggleHtml(heading, listId, folded) +
      '<p class="arr-group-meta">' + esc(g.stops.length + " of " + arrivalCount(g.total, "stop") +
        (g.permits !== undefined ? " · " + arrivalCount(g.permits, "permit") : "") + g.off + times + state +
        (g.flags.indexOf("duplicate_orders") >= 0 ? " · Two stops at different addresses share an order number" : "") +
        (g.unknownInspector && g.state === "projected" ? " · Not in the model's inspector list: less reliable" : "")) + '</p>' +
      '<div class="arr-stops-wrap" id="' + listId + '"' + (folded ? " hidden" : "") + '>' + ARRIVAL_STOPS_HEAD +
      '<ol class="arr-stops">' + g.stops.map(function(s){
        return arrivalStopHtml(s, trust, board.attention ? board.attention[s.key] : null);
      }).join("") + '</ol></div></section>');
  }
  board.groups.forEach(function(g){
    section(g, g.label + (g.nameMissing ? " (no name on record)" : "") + " · " + g.category);
  });
  if (board.unassigned.stops.length) section(board.unassigned, "Unassigned Inspections");
  if (!board.counts.inspections) {
    out.push(arrivalEmptyHtml("No inspections are on today's routes. Routes may not be entered yet."));
  } else if (!board.counts.shown && info) {
    out.push(arrivalEmptyHtml(info.results === "read"
      ? "Nothing needs attention within these filters: no unassigned inspection and no stop waiting for a result before a later one."
      : "No unassigned inspection within these filters. Stops waiting for a result could not be checked.", "today"));
  } else if (!board.counts.shown) {
    out.push(arrivalEmptyHtml("No inspection matches these filters.", "today"));
  }
  out.push('</div>');
  return out.join("");
}
