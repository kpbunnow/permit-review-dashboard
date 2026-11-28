// Personal edits use three-way merging, with Web Locks on supported origins.
// Optional observation history cannot exhaust the space needed for staff notes.
var WORK_HISTORY_KEY = "permit-dash-history-v1";
var WORK_BASE = { personal: {}, person: "", open: false, layout: "cards" };
var WORK_EDIT_BASE = Object.create(null);
var WORK_WRITE_QUEUE = Promise.resolve();
// Deep copy of plain JSON data.
function workClone(value){
  return JSON.parse(JSON.stringify(value));
}
// Three-way merge per record against the copy this window started from:
// whichever side changed it wins; if both changed it differently, refuse and
// let the user reload to compare (their draft stays in this window).
function workMergePersonal(base, local, latest){
  var merged = Object.create(null),
    keys = new Set(Object.keys(base).concat(Object.keys(local), Object.keys(latest)));
  keys.forEach(function(id){
    var own = function(map){
      return Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined;
    };
    var a = JSON.stringify(own(base)),
      b = JSON.stringify(own(local)),
      c = JSON.stringify(own(latest));
    if (b !== a && c !== a && b !== c)
      throw new Error(
        "Another window changed tracking for " +
          id +
          ". Reload saved tracking to review both versions; your draft remains in this window."
      );
    var chosen = b !== a ? own(local) : own(latest);
    if (chosen !== undefined) merged[id] = chosen;
  });
  if (Object.keys(merged).length > CONFIG.WORK.MAX_PERSONAL)
    throw new Error("Combined personal tracking exceeds capacity. Clear an old record before saving.");
  return merged;
}
// Combine change history from this window and the stored copy: the newest
// snapshot per report, events de-duplicated by id (acknowledged if either
// side acknowledged it), latest MAX_EVENTS kept.
function workMergeHistory(local, latest){
  var sources = Object.create(null),
    events = Object.create(null);
  [latest.sources || {}, local.sources || {}].forEach(function(map){
    Object.keys(REPORT_SOURCES).forEach(function(id){
      var s = map[id];
      if (s && (!sources[id] || s.at > sources[id].at)) sources[id] = s;
    });
  });
  (latest.events || []).concat(local.events || []).forEach(function(e){
    if (!e || typeof e.id !== "string") return;
    var old = events[e.id];
    events[e.id] = Object.assign({}, e, { seen: !!e.seen || !!(old && old.seen) });
  });
  return {
    version: 1,
    sources: sources,
    events: Object.keys(events)
      .map(function(k){
        return events[k];
      })
      .sort(function(a, b){
        return a.at.localeCompare(b.at) || a.id.localeCompare(b.id);
      })
      .slice(-CONFIG.WORK.MAX_EVENTS)
  };
}
// Read the stored copy, refusing (not overwriting) anything corrupt.
function workReadStored(){
  var saved = JSON.parse(localStorage.getItem(WORK_KEY) || "null");
  if (
    saved &&
    (saved.version !== 1 ||
      !saved.personal ||
      typeof saved.personal !== "object" ||
      Array.isArray(saved.personal))
  )
    throw new Error(
      "Saved tracking has an unsupported or damaged format. Export your in-window tracking and recover the saved data before overwriting it."
    );
  if (saved) {
    try {
      validateWorkBackup({ format: "permit-dashboard-personal", version: 1, personal: saved.personal });
    } catch (ignored) {
      throw new Error(
        "Saved tracking contains damaged personal records. Export your draft and recover the saved data before overwriting it."
      );
    }
  }
  return saved || { version: 1, personal: {} };
}
// Merge with the latest stored copy and write it. When storage is full,
// replaceable change history is dropped before staff notes are refused.
// Returns false (with WORK.storageError set) when nothing was saved.
function workCommit(){
  try {
    var latest = workReadStored(),
      base = Object.assign(Object.create(null), workClone(WORK_BASE.personal));
    Object.keys(WORK_EDIT_BASE).forEach(function(id){
      if (WORK_EDIT_BASE[id] === null) delete base[id];
      else base[id] = WORK_EDIT_BASE[id];
    });
    var merged = workMergePersonal(base, WORK.personal, latest.personal);
    var result = { version: 1, personal: merged };
    ["person", "open", "layout"].forEach(function(k){
      result[k] = WORK[k] !== WORK_BASE[k] ? WORK[k] : latest[k] === undefined ? WORK[k] : latest[k];
    });
    var history,
      historyError = "";
    try {
      var raw = localStorage.getItem(WORK_HISTORY_KEY);
      var prior = raw ? JSON.parse(raw) : latest;
      if (raw && prior.version !== 1) throw new Error("Unsupported history");
      history = workMergeHistory(WORK, prior);
    } catch (ignored) {
      historyError = "Personal tracking saved; existing change history could not be read and was preserved.";
    }
    var encoded = JSON.stringify(result);
    try {
      localStorage.setItem(WORK_KEY, encoded);
    } catch (err) {
      // Storage quotas apply to the whole origin, not each key. Prefer staff
      // notes over replaceable history already occupying that quota.
      var optional = localStorage.getItem(WORK_HISTORY_KEY);
      if (
        !optional ||
        !(err.name === "QuotaExceededError" || err.code === 22 || err.code === 1014) ||
        JSON.parse(optional).version !== 1
      )
        throw err;
      localStorage.removeItem(WORK_HISTORY_KEY);
      try {
        localStorage.setItem(WORK_KEY, encoded);
      } catch (retry) {
        try {
          localStorage.setItem(WORK_HISTORY_KEY, optional);
        } catch (ignored) {}
        throw retry;
      }
    }
    WORK.personal = merged;
    WORK_BASE = workClone(result);
    WORK_EDIT_BASE = Object.create(null);
    if (history) {
      try {
        localStorage.setItem(WORK_HISTORY_KEY, JSON.stringify(history));
        WORK.sources = history.sources;
        WORK.events = history.events;
      } catch (ignored) {
        historyError =
          "Personal tracking saved; change history is only in this window because browser storage is full or unavailable.";
      }
    }
    WORK.storageError = historyError;
    return true;
  } catch (err) {
    WORK.storageError =
      err && err.message && /Another window|unsupported|damaged|capacity/.test(err.message)
        ? err.message
        : "Changes are only in this window. Browser storage is unavailable or full; they have not been saved.";
    return false;
  }
}
// Run commits one at a time; with Web Locks, also one at a time across
// windows, so two open windows cannot lose each other's edits.
function workPersist(){
  var save = function(){
    return navigator.locks && navigator.locks.request
      ? navigator.locks.request(WORK_KEY, workCommit)
      : workCommit();
  };
  var pending = WORK_WRITE_QUEUE.then(save, save).catch(function(){
    WORK.storageError = "Tracking could not be saved. Keep this window open and export a backup.";
    return false;
  });
  WORK_WRITE_QUEUE = pending.then(function(){
    var el = document.getElementById("workStorage");
    if (el) el.textContent = WORK.storageError;
  });
  return pending;
}
// Re-read the saved copy (another window changed it). Local edits are kept
// as drafts so nothing typed here is lost.
function workReloadSaved(){
  workCaptureDrafts();
  Object.keys(WORK.personal).forEach(function(id){
    if (JSON.stringify(WORK.personal[id]) !== JSON.stringify(WORK_BASE.personal[id]))
      WORK.drafts[id] = workClone(WORK.personal[id]);
  });
  WORK_EDIT_BASE = Object.create(null);
  WORK.personal = Object.create(null);
  WORK.sources = Object.create(null);
  WORK.events = [];
  workLoad();
  document.getElementById("workBody").innerHTML = "";
  renderWorkCenter();
  document.getElementById("workMessage").textContent =
    "Saved tracking reloaded. In-window drafts are preserved; review them before saving.";
}
