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
  collapsed: {}, announced: "", pending: null, userMoved: false, back: null};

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
  var parts = ["Routes for " + arrivalDayText(env.date), "read " + arrivalClock(env.source.fetched_at) + " CT",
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
  if (opts.attention) parts.push("needing attention only");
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
    // Jitter can make a scheduled read fall before the freshness threshold.
    // If hidden at that instant, no timer remains when the tab returns.
    if (!arrivalsDayCheck() && (ARR.timer === null || age === null || age > CONFIG.ARRIVALS.REFRESH_MINUTES)) arrivalsLoad();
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
  var attention = document.getElementById("arrAttention");
  return {search: arrivalsSearchTerm(), inspectors: inspectors, categories: cat ? [cat] : [], statuses: status ? [status] : [],
    hideDone: !!(done && done.checked), attention: !!(attention && attention.checked), sort: val("arrSort") || "route"};
}

// Rebuild a choice list only when its values change, so a refresh keeps
// what is chosen and where the focus is (R-UI-11).
function arrivalsSyncSelect(id, values, anyLabel, restore){
  var el = document.getElementById(id);
  if (!el) return;
  // Do not widen a same-day filter when its last matching stop disappears.
  var keep = el.getAttribute("data-day") === ARR.date ? el.value : "";
  if (restore !== undefined) keep = restore;
  keep = arrivalsSpelling(values, keep) || keep;
  var missing = keep && values.indexOf(keep) < 0 ? keep : "";
  var key = JSON.stringify([ARR.date, values, missing]);
  if (el.getAttribute("data-values") === key) return;
  el.setAttribute("data-day", ARR.date);
  el.innerHTML = '<option value="">' + esc(anyLabel) + '</option>' + values.map(function(v){
    return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
  }).join("");
  if (missing) el.add(new Option(missing + " (no stops)", missing));
  el.setAttribute("data-values", key);
  el.value = keep;
}

function arrivalsSyncInspectors(env, restore){
  var box = document.getElementById("arrInspectors");
  if (!box) return;
  var routes = env && !env.failed ? env.routes : [];
  var options = routes.map(function(r){ return {id: r.inspector_id, name: r.inspector_name}; });
  var keep = [];
  if (restore) {
    keep = restore.inspectors;
    keep.forEach(function(id){
      if (!options.some(function(o){ return o.id === id; })) options.push({id: id, missing: true});
    });
  } else if (ARR.pending && routes.length) {
    keep = ARR.pending.inspectors;
  } else if (box.getAttribute("data-day") === ARR.date) {
    var present = new Set(options.map(function(o){ return o.id; }));
    box.querySelectorAll("input:checked").forEach(function(cb){
      keep.push(cb.value);
      if (!present.has(cb.value)) options.push({id: cb.value, name: cb.getAttribute("data-name"), missing: true});
    });
  }
  var key = JSON.stringify([ARR.date, options]);
  if (box.getAttribute("data-values") === key) return;
  box.setAttribute("data-day", ARR.date);
  box.innerHTML = options.map(function(r){
    var label = r.name || r.id + " (no name on record)";
    return '<label><input type="checkbox" value="' + esc(r.id) + '" data-name="' + esc(label) + '"' +
      (keep.indexOf(r.id) >= 0 ? " checked" : "") + '> ' + esc(label) + (r.missing ? " (no stops)" : "") + '</label>';
  }).join("") || '<p class="arr-none">No inspectors today.</p>';
  box.setAttribute("data-values", key);
  arrivalsInspectorCount();
}

function arrivalsInspectorCount(){
  var n = readArrivalControls().inspectors.length, label = document.getElementById("arrInspectorsLabel");
  if (label) label.textContent = n ? "Inspectors (" + n + ")" : "All Inspectors";
}

function arrivalsDistinct(env, field){
  var seen = Object.create(null);
  if (env && !env.failed) env.stops.forEach(function(s){
    var value = field === "status" ? arrivalStopStatus(s) : s[field];
    if (value) seen[value] = true;
  });
  // Accela writes one status in two cases ("CANCELLED", "Cancelled"): one
  // choice, in the mixed-case spelling when there is one (7.63).
  var byText = Object.create(null);
  Object.keys(seen).sort().forEach(function(v){ byText[collapse(v)] = v; });
  return Object.keys(byText).map(function(k){ return byText[k]; }).sort();
}

// The listed choice that is this one in any spelling, or "".
function arrivalsSpelling(values, wanted){
  return values.filter(function(v){ return collapse(v) === collapse(wanted); })[0] || "";
}

// What the current read may claim, for the board and every other view
// that reads it (one shared read, R-UI-16).
function arrivalsTrustNow(env, today){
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
  return trust;
}

function arrivalsSyncChoices(env, restore){
  arrivalsSyncInspectors(env, restore);
  var categories = arrivalsDistinct(env, "category");
  arrivalsSyncSelect("arrCategory", ARRIVAL_CATEGORIES.filter(function(c){
    return categories.indexOf(c) >= 0;
  }), "All Categories", restore && (restore.categories[0] || ""));
  arrivalsSyncSelect("arrStatus", arrivalsDistinct(env, "status"), "All Statuses", restore && (restore.statuses[0] || ""));
}

function renderArrivals(){
  var board = document.getElementById("arrivalsBoard");
  if (!board || !ARR.registered) return;
  var env = ARR.env, today = chicagoDateIso();
  var trust = arrivalsTrustNow(env, today);
  if (arrivalSynthetic(env)) trust.lines.unshift("Synthetic test data from a developer file: not real inspections.");
  arrivalsSyncChoices(env);
  // Saved choices wait for the first day's answer that has their options;
  // one not on today's routes is skipped (the saved choice stays saved).
  if (ARR.pending && env && !env.failed && env.stops.length) {
    [["arrCategory", ARR.pending.category], ["arrStatus", ARR.pending.status]].forEach(function(pair){
      var el = document.getElementById(pair[0]);
      // A choice saved before 7.63 may be in the other spelling ("CANCELLED").
      var saved = el && pair[1] ? arrivalsSpelling(Array.prototype.map.call(el.options, function(o){ return o.value; }), pair[1]) : "";
      if (saved) el.value = saved;
    });
    ARR.pending = null;
    arrivalsInspectorCount();
  }
  var data = env && !env.failed ? arrivalBoard(env, readArrivalControls()) : null;
  // 7.22 (INSP1): the whole day's count beside the box, whatever is shown;
  // none when the day could not be read (never "0" for an unread day).
  var attnLabel = document.getElementById("arrAttentionLabel");
  if (attnLabel) {
    var attnText = "Needs Attention" + (env && !env.failed && env.date === today
      ? " (" + Object.keys(arrivalAttention(env)).length + ")" : "");
    if (attnLabel.textContent !== attnText) attnLabel.textContent = attnText;
  }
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
  syncPinWarning();
  arrivalsSyncPrefsBtn();
  arrivalsSyncDetails();
}

// ---------------------------------------------------------------------------
// 7.23 (INSP2): from a permit to its exact inspection and back.
// Full details lists the permit's stops today (arrivalDetailsHtml), matched
// by its verified Accela identity. "Show on Today's routes" opens the board
// on that stop; Back returns to the permit's row with the list, its filters
// and the scroll position as they were. A stop's Details opens the permit's
// Full details, or, for a permit no loaded list has (route-only), a short
// window with its Accela link and today's inspections.
// ---------------------------------------------------------------------------
function arrivalsDetailsFor(p){
  var env = ARR.env, today = chicagoDateIso();
  var look = arrivalLookup({env: env, problem: ARR.problem, loading: ARR.loading},
    arrivalsTrustNow(env, today), p.route_only ? p.parent_key : arrivalRecordParentKey(p));
  // One shared read: details never start a second one (arrivalsLoad is single-flight).
  if (look.state === "unchecked" && !ARR.inflight) setTimeout(function(){ if (!ARR.env && !ARR.inflight) arrivalsLoad(); }, 0);
  return arrivalDetailsHtml(look, arrivalsTrustNow(env, today));
}

// Redraw the open details window's section after a read, keeping focus.
function arrivalsSyncDetails(){
  if (typeof drawerIsOpen !== "function" || !drawerIsOpen()) return;
  var sec = document.querySelector('#drawerBody [data-section="today_inspections"]');
  var p = sec && drawerRecord(_drawer.id);
  if (!p) return;
  var active = document.activeElement, focusKey = active && sec.contains(active) ? active.getAttribute("data-arr-goto") : null;
  var refocus = active && sec.contains(active);
  var html = '<h3 class="dr-sec">Today\'s Inspections</h3>' + arrivalsDetailsFor(p);
  if (sec.innerHTML === html) return;
  sec.innerHTML = html;
  if (!refocus) return;
  var target = focusKey ? sec.querySelector('[data-arr-goto="' + cssEscape(focusKey) + '"]') : null;
  (target || document.getElementById("drawerTitle")).focus();
}

function arrivalsControlsApply(c){
  function set(id, v){ var el = document.getElementById(id); if (el) el.value = v; }
  set("arrSearch", c.search || "");
  set("arrCategory", c.categories[0] || "");
  var status = document.getElementById("arrStatus");
  if (status) status.value = arrivalsSpelling(Array.prototype.map.call(status.options, function(o){ return o.value; }), c.statuses[0] || "");
  set("arrSort", c.sort || "route");
  var done = document.getElementById("arrHideDone"), attn = document.getElementById("arrAttention");
  if (done) done.checked = !!c.hideDone;
  if (attn) attn.checked = !!c.attention;
  document.querySelectorAll("#arrInspectors input").forEach(function(box){ box.checked = c.inspectors.indexOf(box.value) >= 0; });
  arrivalsInspectorCount();
}

// No filter on today's board; the sort is not one.
function arrivalsResetControls(){
  arrivalsControlsApply({search: "", inspectors: [], categories: [], statuses: [], hideDone: false, attention: false,
    sort: readArrivalControls().sort});
}

function arrivalsBoardShows(board, key){
  var groups = board.groups.concat([board.unassigned]);
  return groups.some(function(g){ return g.stops.some(function(s){ return s.key === key; }); });
}

// Show one stop on Today's routes. From a permit's details (a list view),
// remember where to come back to; from the board itself, just go there.
function arrivalsGoto(key){
  var env = ARR.env;
  if (!env || env.failed || !env.byKey[key]) return;
  var fromList = !arrivalsOpen();
  var record = drawerIsOpen() ? _drawer.id : null;
  var back = fromList ? {date: ARR.date, rt: reviewType(), recordId: record, y: window.scrollY, controls: readArrivalControls(), cleared: false} : ARR.back;
  if (drawerIsOpen()) closeDrawer();
  if (fromList) {
    ARR.back = back;
    openLayoutSection("insp");
  }
  if (ARV.mode === "review") arrivalsSetMode("today");
  // Filters that would hide the stop are cleared; Back puts them back.
  if (!arrivalsBoardShows(arrivalBoard(env, readArrivalControls()), key)) {
    arrivalsResetControls();
    if (ARR.back) ARR.back.cleared = true;
  }
  var stop = env.byKey[key];
  ARR.collapsed[stop.inspector_id ? "i:" + stop.inspector_id : "unassigned"] = false;
  renderArrivals();
  arrivalsSyncBack();
  var row = null;
  document.querySelectorAll("#arrivalsBoard [data-stop]").forEach(function(el){
    if (!row && el.getAttribute("data-stop") === key) row = el;
  });
  if (!row) return;
  document.querySelectorAll("#arrivalsBoard .arr-focus").forEach(function(el){ el.classList.remove("arr-focus"); });
  row.classList.add("arr-focus");
  row.tabIndex = -1;
  row.scrollIntoView({block: "center"});
  row.focus({preventScroll: true});
}

function arrivalsSyncBack(){
  var bar = document.getElementById("arrBackBar");
  if (!bar) return;
  var b = ARR.back;
  bar.hidden = !b;
  var btn = document.getElementById("arrBack"), note = document.getElementById("arrBackNote");
  if (btn) btn.textContent = b && b.recordId ? "Back to " + b.recordId : "Back To The Permit List";
  if (note) note.textContent = b && b.cleared ? "Your Inspections filters were cleared to show this inspection; Back puts them back." : "";
}

// Back to the row the person came from: same view, filters and scroll, with
// focus on that row's Full details button (or the search box if a refresh
// removed the row).
function arrivalsBack(){
  var b = ARR.back;
  if (!b) return;
  closeLayoutSection();                 // restores the Inspections filters (arrivalsClosed)
  if (reviewType() !== b.rt) {
    var radio = document.querySelector('input[name=rt][value="' + cssEscape(b.rt) + '"]');
    if (radio) { radio.checked = true; switchReviewType(); }
  } else {
    syncSectionUi(b.rt);
  }
  window.scrollTo(0, b.y);
  var target = b.recordId ? document.querySelector('.rec[data-record-id="' + cssEscape(b.recordId) + '"] .details-btn') : null;
  if (!target || !target.getClientRects().length) target = document.getElementById("q");
  if (target) target.focus({preventScroll: true});
}

// A stop's Details: the loaded record with the same Accela identity (never
// the same number alone), else a route-only window.
function arrivalsOpenDetails(key, trigger){
  var env = ARR.env, stop = env && !env.failed && env.byKey[key];
  if (!stop) return;
  var parentKey = arrivalStopParentKey(stop), found = null;
  if (STATE.byId) STATE.byId.forEach(function(p){ if (!found && arrivalRecordParentKey(p) === parentKey) found = p; });
  if (found) { openDrawer(found.record_id, trigger); return; }
  openRouteOnlyDrawer({record_id: stop.parent.record_id, agency: stop.parent.agency, accela_id1: stop.parent.id1,
    accela_id2: stop.parent.id2, accela_id3: stop.parent.id3, address: stop.address, route_only: true,
    parent_key: parentKey}, trigger);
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

function arrivalChoicesSame(a, b){
  function key(c){ return JSON.stringify(Object.assign({}, c, {status: collapse(c.status)})); }
  return !!a && !!b && key(a) === key(b);
}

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
  btn.textContent = same ? "Choices Saved" : saved ? "Update Saved Choices" : "Save My Choices";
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
    if (!writeArrivalPrefs(prefs)) { start.checked = !start.checked; return; }
    // One place to open on: the Action Center gives way.
    var other = document.getElementById("actStartHere");
    if (start.checked && other && other.checked && writeActionPrefs({open: false})) other.checked = false;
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
  if (stop) return {stop: stop.getAttribute("data-stop"), sel: el.classList.contains("arr-details") ? ".arr-details" : ".pid"};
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
  // No board yet: say so while it is being read, as the permit lists do.
  if (!env || env.failed || env.date !== today) { say(ARR.loading ? "Still loading" : "Nothing to copy"); return; }
  var trust = arrivalsTrustNow(env, today);
  trust.refreshFailed = !!ARR.problem;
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
  // 7.23: leaving Inspections ends a visit from a permit; filters cleared
  // to show its stop are put back.
  var b = ARR.back;
  ARR.back = null;
  if (b && b.cleared) {
    var c = b.controls;
    // A temporary reset can remove same-day "(no stops)" choices.
    if (b.date === ARR.date) arrivalsSyncChoices(ARR.env, c);
    else c = Object.assign({}, c, {categories: [], statuses: [], inspectors: []});
    arrivalsControlsApply(c);
  }
  arrivalsSyncBack();
}

function arrivalsWire(){
  if (ARR.wired) return;
  ARR.wired = true;
  arrivalReviewWire();
  var rerender = function(){ arrivalsInspectorCount(); renderArrivals(); };
  ["arrCategory", "arrStatus", "arrSort", "arrHideDone", "arrAttention"].forEach(function(id){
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
  // The permit link uses the shared handler (permitNumberClick, below).
  var back = document.getElementById("arrBack");
  if (back) back.addEventListener("click", arrivalsBack);
  var drawerBody = document.getElementById("drawerBody");
  if (drawerBody) drawerBody.addEventListener("click", function(ev){
    var go = ev.target.closest(".arr-goto");
    if (go) { arrivalsGoto(go.getAttribute("data-arr-goto")); return; }
    if (ev.target.closest(".arr-check-now")) arrivalsLoad();
  });
  var board = document.getElementById("arrivalsBoard");
  if (board) board.addEventListener("click", function(ev){
    if (ev.target.closest("[data-empty-reset]")) {
      arrivalsResetControls();
      renderArrivals();
      document.getElementById("arrSearch").focus();
      return;
    }
    var details = ev.target.closest(".arr-details");
    if (details) { arrivalsOpenDetails(details.getAttribute("data-arr-details"), details); return; }
    var toggle = ev.target.closest(".arr-toggle");
    if (toggle) { arrivalsToggleGroup(toggle, ARR.collapsed); return; }
    permitNumberClick(ev);
  });
  if (board) board.addEventListener("auxclick", permitLinkAuxClick);
}
