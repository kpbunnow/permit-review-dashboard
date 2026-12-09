// ============================================================================
// SCOPED DATABASE SOURCES (roadmap Q4/Q5, 6.01)
// ============================================================================
// A scoped source answers ONE request, such as one permit's events or one date
// range, not the whole workload a REPORT_SOURCES list holds. Each distinct
// request has its own cache entry, keyed by source, answer format and the
// canonical request (scopeKey). Identical requests share one fetch in flight;
// different requests never see each other's answer, error or late response.
// The cache is bounded by entries and bytes, and entries expire.
//
// The server checks and binds every value (serve_dashboard.parse_view_request).
// The page builds the same canonical request (declared order, defaults
// included, the same normalizing) and refuses an answer whose DashboardScope
// is not exactly that request. So a late, mixed-up or imported record A copy
// can never fill record B's details. A file name proves nothing.
//
// A source is registered in SCOPED_SOURCES with its id, url, label, schema,
// namespace and report name, params (the server's declared parameters,
// mirrored), cursor (the paging parameter, if any), timeoutMs and maxBytes.
// A Full details section uses one by declaring "source" and "params(p)" in
// DETAIL_SECTIONS. Its html(p, view) then receives the rows loaded so far
// and their coverage. A detail answer is never merged into the list: it
// cannot add, replace or remove records, sources or membership.
// Empty in the product: sources arrive with a real dataset (roadmap Q6 proves
// the path with tests/fixtures/sql_foundation_profile.js, test only).
var SCOPED_SOURCES = {};
var SCOPED_CACHE = {entries: new Map(), inflight: new Map(), bytes: 0,
  maxEntries: 40, maxBytes: 8 * 1024 * 1024, ttlMs: 5 * 60 * 1000};
// A detail list's first-page key -> {pages, error, loading}. A chain lives
// only as long as its first page is in the bounded cache (scopedChain).
var _scopedChains = new Map();

function scopedSource(id){
  if (!Object.prototype.hasOwnProperty.call(SCOPED_SOURCES, id)) throw new Error("Unknown scoped source: " + id);
  return SCOPED_SOURCES[id];
}

// One value, normalized exactly as the server does (_normalize_param), or an
// Error naming the parameter (never the value).
function scopedParamValue(d, raw){
  var v = raw === undefined || raw === null ? "" : String(raw), n;
  if (v === "") throw new Error(d.name + " has no value");
  if (d.type === "record") {
    v = v.trim().toUpperCase();
    if (!v || v.length > d.max_len || !/^[A-Z0-9][A-Z0-9-]*$/.test(v)) throw new Error(d.name + " is not a permit or record number");
    return v;
  }
  if (d.type === "text") {
    v = v.normalize("NFC").trim();
    if (!v || /[\x00-\x1f\x7f]/.test(v) || v.length > d.max_len) throw new Error(d.name + " is not acceptable text");
    return v;
  }
  if (d.type === "enum") {
    if (d.values.indexOf(v) < 0) throw new Error(d.name + " is not one of its allowed values");
    return v;
  }
  if (d.type === "date") {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    var day = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!m || day.getUTCMonth() !== +m[2] - 1 || day.getUTCDate() !== +m[3] ||
        v < (d.min || "1900-01-01") || v > (d.max || "2100-12-31")) throw new Error(d.name + " is not an allowed date");
    return v;
  }
  if (d.type === "int") {
    if (!/^-?\d{1,9}$/.test(v)) throw new Error(d.name + " is not a whole number");
    n = parseInt(v, 10);
    if (n < d.min || n > d.max) throw new Error(d.name + " is out of range");
    return String(n);
  }
  if (d.type === "cursor") {
    if (v.length > 512 || !/^[A-Za-z0-9_-]+$/.test(v)) throw new Error(d.name + " is not a page position");
    return v;
  }
  throw new Error(d.name + " has an unknown type");
}

// Python's quote(safe=""): like encodeURIComponent, but also !'()*.
function scopeEncode(v){
  return encodeURIComponent(v).replace(/[!'()*]/g, function(c){ return "%" + c.charCodeAt(0).toString(16).toUpperCase(); });
}

// The canonical request: declared order, defaults included, NULLs left out.
// It is what the server echoes as DashboardScope.
function scopedQuery(sourceId, params){
  var def = scopedSource(sourceId), given = params || {}, parts = [];
  Object.keys(given).forEach(function(k){
    if (!def.params.some(function(d){ return d.name === k; })) throw new Error(def.label + " has no parameter called " + k);
  });
  def.params.forEach(function(d){
    var has = Object.prototype.hasOwnProperty.call(given, d.name) && given[d.name] !== null && given[d.name] !== undefined;
    var v = has ? scopedParamValue(d, given[d.name]) : (d.default !== undefined && d.default !== null ? scopedParamValue(d, d.default) : null);
    if (!has && d.required) throw new Error(d.name + " is required");
    if (v !== null) parts.push(scopeEncode(d.name) + "=" + scopeEncode(v));
  });
  return parts.join("&");
}
function scopeKey(sourceId, params){
  return sourceId + "|" + scopedSource(sourceId).schema + "|" + scopedQuery(sourceId, params);
}
function scopedUrl(sourceId, params){
  var q = scopedQuery(sourceId, params);
  return scopedSource(sourceId).url + (q ? "?" + q : "");
}

// Rows (attribute objects), scope and next page of one scoped answer. Refuses
// another document, and an answer that does not say what it answers.
function parseScopedAnswer(sourceId, text, what){
  var def = scopedSource(sourceId);
  var doc = readXmlDocument(text, what), root = doc.documentElement;
  if (!root || root.localName !== "Report" || root.namespaceURI !== def.namespace || root.getAttribute("Name") !== def.name) {
    throw new Error(what + " is not the " + def.label + " answer.");
  }
  if (!root.hasAttribute("DashboardScope")) {
    throw new Error(what + " does not say which request it answers, so it was not used.");
  }
  var rows = [];
  Array.prototype.forEach.call(doc.getElementsByTagNameNS(def.namespace, "Details"), function(el){
    var row = {};
    Array.prototype.forEach.call(el.attributes, function(a){ row[a.name] = a.value; });
    rows.push(row);
  });
  return {rows: rows, scope: root.getAttribute("DashboardScope"), nextCursor: root.getAttribute("DashboardNextCursor") || null};
}

function scopedCached(key, now){
  var e = SCOPED_CACHE.entries.get(key);
  if (!e) return null;
  if ((now || Date.now()) - e.storedAt > SCOPED_CACHE.ttlMs) { scopedForget(key); return null; }
  SCOPED_CACHE.entries.delete(key); SCOPED_CACHE.entries.set(key, e);   // most recently used last
  return e;
}
function scopedForget(key){
  var e = SCOPED_CACHE.entries.get(key);
  if (e) { SCOPED_CACHE.bytes -= e.bytes; SCOPED_CACHE.entries.delete(key); }
}
function scopedStore(entry){
  scopedForget(entry.key);
  entry.storedAt = Date.now();
  SCOPED_CACHE.entries.set(entry.key, entry);
  SCOPED_CACHE.bytes += entry.bytes;
  var keys = SCOPED_CACHE.entries.keys();
  while (SCOPED_CACHE.entries.size > SCOPED_CACHE.maxEntries ||
         (SCOPED_CACHE.bytes > SCOPED_CACHE.maxBytes && SCOPED_CACHE.entries.size > 1)) {
    scopedForget(keys.next().value);
  }
  return entry;
}

// One request's answer: from the cache, from the fetch already in flight for
// the same request, or fetched now. Rejects with an Error the caller shows in
// that request's own slot.
function scopedFetch(sourceId, params){
  var def = scopedSource(sourceId), key, query;
  try { query = scopedQuery(sourceId, params); key = sourceId + "|" + def.schema + "|" + query; }
  catch (err) { return Promise.reject(err); }
  var cached = scopedCached(key);
  if (cached) return Promise.resolve(cached);
  if (SCOPED_CACHE.inflight.has(key)) return SCOPED_CACHE.inflight.get(key);
  var started = Date.now();
  var work = fetchReportText({url: def.url + (query ? "?" + query : ""), label: def.label,
                              timeoutMs: def.timeoutMs, maxBytes: def.maxBytes, contract: {schema: def.schema}})
    .then(function(got){
      schemaProblem({label: def.label, contract: {schema: def.schema}}, got.schema);
      var parsed = parseScopedAnswer(sourceId, got.text, def.label + " answer");
      if (parsed.scope !== query) throw new Error(def.label + " answered a different request, so it was not used. Try again.");
      return scopedStore({key: key, sourceId: sourceId, scope: parsed.scope, rows: parsed.rows, nextCursor: parsed.nextCursor,
        bytes: got.bytes || got.text.length, fetchedAt: got.fetchedAt || new Date(), freshness: got.freshness || "unknown",
        sourceAsOf: got.sourceAsOf || null, source: "server", ms: Date.now() - started, serverMs: got.serverMs});
    });
  SCOPED_CACHE.inflight.set(key, work);
  function done(){ if (SCOPED_CACHE.inflight.get(key) === work) SCOPED_CACHE.inflight.delete(key); }
  work.then(done, done);
  return work;
}

// A downloaded scoped answer goes into the cache only under the request it
// says it answers (its DashboardScope), never under the one being viewed.
function scopedImport(sourceId, text, what){
  var def = scopedSource(sourceId), parsed = parseScopedAnswer(sourceId, text, what);
  var given = {};
  parsed.scope.split("&").forEach(function(part){
    if (!part) return;
    var i = part.indexOf("=");
    given[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1));
  });
  var query = scopedQuery(sourceId, given);
  if (query !== parsed.scope) throw new Error(what + " names a request this dashboard would not make, so it was not used.");
  return scopedStore({key: sourceId + "|" + def.schema + "|" + query, sourceId: sourceId, scope: query, rows: parsed.rows,
    nextCursor: parsed.nextCursor, bytes: text.length, fetchedAt: null, freshness: "unknown", sourceAsOf: null, source: "file"});
}

// -- Full details sections fed by a scoped source ------------------------------

// What a section's html(p, view) receives: every row loaded so far, whether
// more exist, and how current it is. Never claims a total it does not have.
function scopedView(chain){
  var rows = [], last = chain.pages[chain.pages.length - 1] || null;
  chain.pages.forEach(function(e){ rows = rows.concat(e.rows); });
  return {rows: rows, more: !!(last && last.nextCursor), complete: !!last && !last.nextCursor,
    pages: chain.pages.length, error: chain.error || null, loading: !!chain.loading,
    fetchedAt: last && last.fetchedAt, freshness: last ? last.freshness : "unknown", source: last ? last.source : null};
}

function scopedCoverageHtml(def, view){
  var n = view.rows.length;
  var parts = [];
  if (view.error) parts.push('<span class="dr-warn">' + esc(view.error) + '</span> <button type="button" class="dr-btn" data-scoped-retry>Try again</button>');
  if (view.loading) parts.push("Loading…");
  else if (view.pages) {
    parts.push(view.complete ? "All " + n + " " + (n === 1 ? "row" : "rows") + " for this permit."
      : "Showing the first " + n + "; more exist (total not known).");
    if (view.more) parts.push('<button type="button" class="dr-btn" data-scoped-more>Show more</button>');
    parts.push(view.source === "file" ? "From a downloaded file." :
      (view.fetchedAt ? "Fetched " + esc(fmtDate(view.fetchedAt)) + " " + esc(view.fetchedAt.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"})) + " · " + esc(view.freshness) + " data." : ""));
  }
  return '<p class="dr-muted dr-scoped-note" role="status">' + parts.join(" ") + '</p>';
}

function scopedSectionHtml(s, p){
  var params, key;
  try { params = s.params(p); key = scopeKey(s.source, params); }
  catch (err) {
    return '<div class="dr-scoped"><p class="dr-muted">' + esc(scopedSource(s.source).label) + ' cannot be requested for this record (' + esc(err.message) + ').</p></div>';
  }
  var chain = scopedChain(key);
  if (!chain) {
    var first = scopedCached(key);
    chain = {pages: first ? [first] : [], error: null, loading: false};
    if (first) _scopedChains.set(key, chain);
  }
  var view = scopedView(chain);
  return '<div class="dr-scoped" data-scoped-section="' + esc(s.id) + '" data-scoped-key="' + esc(key) + '"' +
    ' data-scoped-record="' + esc(p.record_id) + '">' + (view.pages ? s.html(p, view) : '') +
    scopedCoverageHtml(scopedSource(s.source), view.pages || view.error ? view : {rows: [], loading: true, pages: 0}) + '</div>';
}

// The loaded pages for a request, or null once its first page has left the
// cache (evicted or expired): it is then loaded again rather than kept.
function scopedChain(key){
  var chain = _scopedChains.get(key);
  if (chain && chain.pages.length && !chain.loading && !scopedCached(chain.pages[0].key)) {
    _scopedChains.delete(key);
    return null;
  }
  return chain || null;
}

function scopedSectionDef(id){
  for (var i = 0; i < DETAIL_SECTIONS.length; i++) if (DETAIL_SECTIONS[i].id === id) return DETAIL_SECTIONS[i];
  return null;
}

// Repaint one placeholder if it still shows the same request.
function paintScopedSection(el, key){
  if (!el.isConnected || el.getAttribute("data-scoped-key") !== key) return;
  var s = scopedSectionDef(el.getAttribute("data-scoped-section"));
  var p = STATE.byId && STATE.byId.get(el.getAttribute("data-scoped-record"));
  if (!s || !p) return;
  var fresh = document.createElement("div");
  fresh.innerHTML = scopedSectionHtml(s, p);
  el.innerHTML = fresh.firstChild.innerHTML;
}

// Load a section's next page (or its first). The answer lands in its own
// request's cache entry and chain, and paints only placeholders that still
// show that request; another permit's slot is never touched.
function loadScopedPage(el, retry){
  var key = el.getAttribute("data-scoped-key");
  var s = scopedSectionDef(el.getAttribute("data-scoped-section"));
  var p = STATE.byId && STATE.byId.get(el.getAttribute("data-scoped-record"));
  if (!s || !p) return Promise.resolve();
  var chain = scopedChain(key) || {pages: [], error: null, loading: false};
  _scopedChains.set(key, chain);
  if (chain.loading && !retry) return Promise.resolve();
  var params = s.params(p), last = chain.pages[chain.pages.length - 1];
  var def = scopedSource(s.source);
  if (last) {
    if (!last.nextCursor) return Promise.resolve();
    params = Object.assign({}, params);
    params[def.cursor] = last.nextCursor;
  }
  var expect = chain.pages.length;
  chain.loading = true; chain.error = null;
  paintScopedSection(el, key);
  return scopedFetch(s.source, params).then(function(entry){
    // Append only if the chain is still where this page continues it.
    if (chain.pages.length === expect) chain.pages.push(entry);
    chain.loading = false;
  }, function(err){
    chain.loading = false;
    chain.error = def.label + " could not be loaded: " + String(err && err.message || err).split("\n")[0];
  }).then(function(){
    document.querySelectorAll('.dr-scoped[data-scoped-key="' + cssEscapeValue(key) + '"]').forEach(function(node){
      paintScopedSection(node, key);
    });
  });
}

function cssEscapeValue(v){ return String(v).replace(/["\\]/g, "\\$&"); }

// Called after Full details (inline or window) is drawn: start the first
// page of every scoped section not already loaded, and wire its buttons once.
function hydrateScopedSections(container){
  if (!container) return;
  container.querySelectorAll(".dr-scoped[data-scoped-key]").forEach(function(el){
    var chain = scopedChain(el.getAttribute("data-scoped-key"));
    if (!chain || (!chain.pages.length && !chain.loading)) loadScopedPage(el);
  });
  if (container._scopedWired) return;
  container._scopedWired = true;
  container.addEventListener("click", function(ev){
    var btn = ev.target.closest && ev.target.closest("[data-scoped-more], [data-scoped-retry]");
    if (!btn || !container.contains(btn)) return;
    var el = btn.closest(".dr-scoped");
    if (el) loadScopedPage(el, btn.hasAttribute("data-scoped-retry"));
  });
}
