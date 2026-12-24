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
// The product's sources: a permit's completed inspections (6.33,
// 59c-inspections.js). Roadmap Q6 proves the path with
// tests/fixtures/sql_foundation_profile.js (test only).
var SCOPED_SOURCES = { inspections: INSPECTIONS_SOURCE };
var SCOPED_CACHE = {entries: new Map(), inflight: new Map(), bytes: 0,
  maxEntries: 40, maxBytes: 8 * 1024 * 1024, ttlMs: 5 * 60 * 1000};
// A detail list holds page KEYS only, never another copy/reference to rows.
// Both this metadata and the actual answer cache are bounded.
var _scopedChains = new Map();

function scopedSource(id){
  if (!Object.prototype.hasOwnProperty.call(SCOPED_SOURCES, id)) throw new Error("Unknown scoped source: " + id);
  var def = SCOPED_SOURCES[id];
  if ([def.maxBytes, def.maxRows, def.maxValueChars].some(function(n){ return !Number.isInteger(n) || n < 1; }) || !def.required || !def.required.length) {
    throw new Error("Scoped source " + id + " needs complete payload budgets and row keys.");
  }
  if (def.cursor && !def.pageLimit) throw new Error("Scoped source " + id + " needs its page-limit parameter.");
  return def;
}

// One value per parameter type, normalized exactly as the server does
// (source_requests.py _NORMALIZERS, one function per type there too), or an
// Error naming the parameter (never the value).
var SCOPED_PARAM_TYPES = {
  record: function(d, v){
    v = v.trim().toUpperCase();
    if (!v || v.length > d.max_len || !/^[A-Z0-9][A-Z0-9-]*$/.test(v)) throw new Error(d.name + " is not a permit or record number");
    return v;
  },
  text: function(d, v){
    v = v.normalize("NFC").trim();
    if (!v || /[\x00-\x1f\x7f]/.test(v) || v.length > d.max_len) throw new Error(d.name + " is not acceptable text");
    return v;
  },
  "enum": function(d, v){
    if (d.values.indexOf(v) < 0) throw new Error(d.name + " is not one of its allowed values");
    return v;
  },
  date: function(d, v){
    if (!scopedDateOk(v) || v < (d.min || "1900-01-01") || v > (d.max || "2100-12-31")) throw new Error(d.name + " is not an allowed date");
    return v;
  },
  "int": function(d, v){
    if (!/^-?\d{1,9}$/.test(v)) throw new Error(d.name + " is not a whole number");
    var n = parseInt(v, 10);
    if (n < d.min || n > d.max) throw new Error(d.name + " is out of range");
    return String(n);
  },
  cursor: function(d, v){
    if (v.length > 512 || !/^[A-Za-z0-9_-]+$/.test(v)) throw new Error(d.name + " is not a page position");
    return v;
  }
};

// A real calendar date written YYYY-MM-DD (no time, no zone).
function scopedDateOk(v){
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m || +m[1] < 1) return false;
  var day = new Date(0);
  day.setUTCFullYear(+m[1], +m[2] - 1, +m[3]);
  return day.getUTCMonth() === +m[2] - 1 && day.getUTCDate() === +m[3];
}

function scopedParamValue(d, raw){
  var v = raw === undefined || raw === null ? "" : String(raw);
  if (v === "") throw new Error(d.name + " has no value");
  if (!Object.prototype.hasOwnProperty.call(SCOPED_PARAM_TYPES, d.type)) throw new Error(d.name + " has an unknown type");
  return SCOPED_PARAM_TYPES[d.type](d, v);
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
  return scopeKeyFor(sourceId, scopedQuery(sourceId, params));
}
// The cache key of an already-canonical request.
function scopeKeyFor(sourceId, query){
  return sourceId + "|" + scopedSource(sourceId).schema + "|" + query;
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
  var schema = root.getAttribute("DashboardSchema");
  if (!schema || !/^\d+$/.test(schema) || Number(schema) !== def.schema) {
    throw new Error(what + " has an unsupported schema/format. Reopen the dashboard or obtain a current export.");
  }
  var bytes = reportUtf8Bytes(text);
  if (bytes > def.maxBytes) throw scopedLimitError(def);
  var pageLimit = def.pageLimit && Number(new URLSearchParams(root.getAttribute("DashboardScope")).get(def.pageLimit));
  var maxRows = pageLimit > 0 ? Math.min(pageLimit, def.maxRows) : def.maxRows;
  var rows = [];
  Array.prototype.forEach.call(doc.getElementsByTagNameNS(def.namespace, "Details"), function(el){
    if (rows.length >= maxRows) throw scopedLimitError(def);
    var row = {};
    Array.prototype.forEach.call(el.attributes, function(a){
      if (a.value.length > def.maxValueChars) throw scopedLimitError(def);
      row[a.name] = a.value;
    });
    if ((def.required || []).some(function(k){ return !row[k]; })) throw new Error(what + " has a row without its required key, so it was not used.");
    Object.keys(def.scopeColumns || {}).forEach(function(param){
      var expected = new URLSearchParams(root.getAttribute("DashboardScope")).get(param);
      if (expected !== null && row[def.scopeColumns[param]] !== expected) throw new Error(what + " contains a row for a different request, so it was not used.");
    });
    rows.push(row);
  });
  var next = root.getAttribute("DashboardNextCursor") || null;
  if (next && (!def.cursor || !/^[A-Za-z0-9_-]{1,512}$/.test(next))) throw new Error(what + " has an invalid next page position.");
  return {rows: rows, scope: root.getAttribute("DashboardScope"), nextCursor: next, bytes: bytes};
}

function scopedLimitError(def){
  var err = new Error(def.label + " exceeds its safe load limit. Narrow the request or ask the maintainer to review this source's budget.");
  err.budget = true; return err;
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
  if (entry.bytes > SCOPED_CACHE.maxBytes || SCOPED_CACHE.maxEntries < 1) throw scopedLimitError(scopedSource(entry.sourceId));
  scopedForget(entry.key);
  entry.storedAt = Date.now();
  SCOPED_CACHE.entries.set(entry.key, entry);
  SCOPED_CACHE.bytes += entry.bytes;
  var keys = SCOPED_CACHE.entries.keys();
  while (SCOPED_CACHE.entries.size > SCOPED_CACHE.maxEntries ||
         SCOPED_CACHE.bytes > SCOPED_CACHE.maxBytes) {
    scopedForget(keys.next().value);
  }
  return entry;
}

// One request's answer: from the cache, from the fetch already in flight for
// the same request, or fetched now. Rejects with an Error the caller shows in
// that request's own slot.
function scopedFetch(sourceId, params){
  var def = scopedSource(sourceId), key, query;
  try { query = scopedQuery(sourceId, params); key = scopeKeyFor(sourceId, query); }
  catch (err) { return Promise.reject(err); }
  var cached = scopedCached(key);
  if (cached) return Promise.resolve(cached);
  if (SCOPED_CACHE.inflight.has(key)) return SCOPED_CACHE.inflight.get(key);
  if (SCOPED_CACHE.inflight.size >= SCOPED_CACHE.maxEntries) return Promise.reject(new Error(def.label + " is busy. Wait for another request to finish, then try again."));
  var started = Date.now();
  var work = fetchReportText({url: scopedUrl(sourceId, params), label: def.label,
                              timeoutMs: def.timeoutMs, maxBytes: def.maxBytes, contract: {schema: def.schema}})
    .then(function(got){
      // An explicit import supersedes a fetch that was already running.
      if (SCOPED_CACHE.inflight.get(key) !== work || work.superseded) {
        var newer = scopedCached(key);
        if (newer) return newer;
        throw new Error(def.label + " request was superseded. Try again.");
      }
      schemaProblem({label: def.label, contract: {schema: def.schema}}, got.schema);
      var parsed = parseScopedAnswer(sourceId, got.text, def.label + " answer");
      if (parsed.scope !== query) throw new Error(def.label + " answered a different request, so it was not used. Try again.");
      return scopedStore({key: key, sourceId: sourceId, scope: parsed.scope, rows: parsed.rows, nextCursor: parsed.nextCursor,
        bytes: parsed.bytes, fetchedAt: got.fetchedAt || new Date(), freshness: got.freshness || "unknown",
        sourceAsOf: got.sourceAsOf || null, source: "server", ms: Date.now() - started, serverMs: got.serverMs});
    }).catch(function(err){ if (err.budget) throw scopedLimitError(def); throw err; });
  SCOPED_CACHE.inflight.set(key, work);
  function done(){ if (SCOPED_CACHE.inflight.get(key) === work) SCOPED_CACHE.inflight.delete(key); }
  work.then(done, done);
  return work;
}

// A downloaded scoped answer goes into the cache only under the request it
// says it answers (its DashboardScope), never under the one being viewed.
function scopedImport(sourceId, text, what){
  var parsed = parseScopedAnswer(sourceId, text, what);
  var given = {};
  parsed.scope.split("&").forEach(function(part){
    if (!part) return;
    var i = part.indexOf("=");
    given[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1));
  });
  var query = scopedQuery(sourceId, given);
  if (query !== parsed.scope) throw new Error(what + " names a request this dashboard would not make, so it was not used.");
  var key = scopeKeyFor(sourceId, query);
  var entry = scopedStore({key: key, sourceId: sourceId, scope: query, rows: parsed.rows,
    nextCursor: parsed.nextCursor, bytes: parsed.bytes, fetchedAt: null, freshness: "unknown", sourceAsOf: null, source: "file"});
  var pending = SCOPED_CACHE.inflight.get(key);
  if (pending) pending.superseded = true;
  _scopedChains.forEach(function(chain, first){
    if (chain.pages.indexOf(key) < 0) return;
    // The import replaces one page: a chain that starts with it keeps it;
    // any other chain that held it must reload from its first page.
    chain.pages = first === key ? [key] : [];
    chain.error = first === key ? null : "A loaded page changed. Try again to reload the details.";
    chain.generation = (chain.generation || 0) + 1;
    chain.loading = false;
  });
  return entry;
}

// -- Full details sections fed by a scoped source ------------------------------

// What a section's html(p, view) receives: every row loaded so far, whether
// more exist, and how current it is. Never claims a total it does not have.
function scopedView(chain){
  var rows = [], pages = [], source = null, freshness = "live", fetchedAt = null;
  chain.pages.forEach(function(key){ var e = scopedCached(key); if (e) pages.push(e); });
  pages.forEach(function(e){
    rows = rows.concat(e.rows);
    source = source === null ? e.source : (source === e.source ? source : "mixed");
    if (e.source === "file" || e.freshness !== "live") freshness = "unknown";
    if (e.fetchedAt && (!fetchedAt || e.fetchedAt < fetchedAt)) fetchedAt = e.fetchedAt;
  });
  var intact = pages.length === chain.pages.length, last = pages[pages.length - 1] || null;
  return {rows: rows, more: !!(intact && last && last.nextCursor), complete: !!(intact && last && !last.nextCursor),
    pages: pages.length, error: chain.error || (!intact ? "Loaded pages expired. Try again." : null), loading: !!chain.loading,
    fetchedAt: fetchedAt, freshness: freshness, source: source};
}

function scopedCoverageHtml(view){
  var n = view.rows.length;
  var parts = [];
  if (view.error) parts.push('<span class="dr-warn">' + esc(view.error) + '</span> <button type="button" class="dr-btn" data-scoped-retry>Try again</button>');
  if (view.loading) parts.push("Loading…");
  else if (view.pages) {
    parts.push(view.complete ? "All " + n + " " + (n === 1 ? "row" : "rows") + " for this permit."
      : "Showing the first " + n + "; more exist (total not known).");
    if (view.more && !view.loading) parts.push('<button type="button" class="dr-btn" data-scoped-more>Show more</button>');
    parts.push(view.source === "file" ? "From a downloaded file." : view.source === "mixed" ? "Includes a downloaded file; freshness is unknown." :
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
    chain = {pages: first ? [first.key] : [], error: null, loading: false};
    if (first) scopedRememberChain(key, chain);
  }
  var view = scopedView(chain);
  return '<div class="dr-scoped" data-scoped-section="' + esc(s.id) + '" data-scoped-key="' + esc(key) + '"' +
    ' data-scoped-record="' + esc(p.record_id) + '">' + (view.pages ? s.html(p, view) : '') +
    scopedCoverageHtml(view.pages || view.error ? view : {rows: [], loading: true, pages: 0}) + '</div>';
}

// Page keys cannot keep evicted row objects alive. If ANY page leaves the
// cache, discard the sequence and ask for a fresh first page explicitly.
function scopedChain(key){
  var chain = _scopedChains.get(key);
  if (chain && chain.pages.some(function(page){ return !scopedCached(page); })) {
    chain.pages = [];
    chain.error = "Loaded pages expired or left the cache. Try again to reload the details.";
  }
  return chain || null;
}
function scopedRememberChain(key, chain){
  _scopedChains.delete(key); _scopedChains.set(key, chain);
  while (_scopedChains.size > SCOPED_CACHE.maxEntries) _scopedChains.delete(_scopedChains.keys().next().value);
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
  syncScopedFold(el);
}
// A folded section's closed line says whether its rows are here, how many,
// or that they could not be loaded: a failure is never hidden in a fold.
function syncScopedFold(el){
  var fold = el.closest(".dr-fold"), chain = scopedChain(el.getAttribute("data-scoped-key"));
  var note = fold && fold.querySelector(".dr-fold-n");
  if (!note) return;
  var view = chain ? scopedView(chain) : {loading: true};
  note.textContent = view.error ? "could not be loaded" : view.pages ? "(" + view.rows.length + (view.more ? "+" : "") + ")" : "loading\u2026";
  note.classList.toggle("is-warn", !!view.error);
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
  scopedRememberChain(key, chain);
  if (chain.loading) return Promise.resolve();
  if (retry && chain.restart) {
    chain.pages.forEach(scopedForget); chain.pages = []; chain.restart = false;
  }
  var params = s.params(p), last = SCOPED_CACHE.entries.get(chain.pages[chain.pages.length - 1]);
  var def = scopedSource(s.source);
  if (last) {
    if (!last.nextCursor) return Promise.resolve();
    // Reserve room for this source's largest permitted page before fetching
    // so Show more cannot silently evict the beginning of its own sequence.
    var bytes = 0;
    chain.pages.forEach(function(k){ bytes += SCOPED_CACHE.entries.get(k).bytes; });
    if (chain.pages.length >= SCOPED_CACHE.maxEntries || bytes + def.maxBytes > SCOPED_CACHE.maxBytes) {
      chain.error = "More rows exist, but this detail list reached its safe cache limit. Narrow the request or check Accela.";
      paintScopedSection(el, key); return Promise.resolve();
    }
    params = Object.assign({}, params);
    params[def.cursor] = last.nextCursor;
  }
  var expect = chain.pages.length, generation = chain.generation || 0;
  chain.loading = true; chain.error = null;
  paintScopedSection(el, key);
  return scopedFetch(s.source, params).then(function(entry){
    if (_scopedChains.get(key) !== chain || (chain.generation || 0) !== generation) return;
    // Repeated cursors must stop, not duplicate rows forever or claim All.
    if (entry.nextCursor && (entry.nextCursor === params[def.cursor] || chain.pages.some(function(k){
      var previous = SCOPED_CACHE.entries.get(k); return previous && previous.nextCursor === entry.nextCursor;
    }))) {
      chain.restart = true;
      throw new Error("The next page did not advance. Try again from page one or ask the maintainer to check the paging order.");
    }
    if (chain.pages.length === expect) chain.pages.push(entry.key);
    chain.loading = false;
  }).catch(function(err){
    if ((chain.generation || 0) !== generation) return;
    chain.loading = false;
    if (/^HTTP 400\b/.test(String(err && err.message || err))) chain.restart = true;
    chain.error = def.label + " could not be loaded: " + String(err && err.message || err).split("\n")[0];
  }).then(function(){
    document.querySelectorAll('.dr-scoped[data-scoped-key="' + cssEscape(key) + '"]').forEach(function(node){
      paintScopedSection(node, key);
    });
  });
}


// Called after Full details (inline or window) is drawn: start the first
// page of every scoped section not already loaded, and wire its buttons once.
function hydrateScopedSections(container){
  if (!container) return;
  container.querySelectorAll(".dr-scoped[data-scoped-key]").forEach(function(el){
    var chain = scopedChain(el.getAttribute("data-scoped-key"));
    if (!chain || (!chain.pages.length && !chain.loading && !chain.error)) loadScopedPage(el);
    syncScopedFold(el);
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
