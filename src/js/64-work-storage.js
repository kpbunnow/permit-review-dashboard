// ============================================================================
// PERSONAL TRACKING STORAGE (browser localStorage, this computer only)
//
// Staff often keep the dashboard open in two windows. Each window holds its
// own copy of the tracking, so a plain "write what I have" would let one
// window silently erase notes typed in the other. Instead every save is a
// three-way merge: what this window started from (the base), what it has now
// (local) and what is stored now (latest). A record changed on only one side
// takes that side; changed differently on both, the save is refused and the
// user reloads to compare - their draft stays in the window.
//
// Two keys: WORK_KEY holds the notes, follow-ups and settings, which only
// staff can recreate; WORK_HISTORY_KEY holds observed report changes, which
// the next load can rebuild. When storage is full, history gives way first.
// ============================================================================
var WORK_HISTORY_KEY = "permit-dash-history-v1";
// The stored copy this window last read or wrote: the merge base.
var WORK_BASE = { personal: {}, person: "", open: false, layout: "cards" };
// Per record being saved or cleared, the value its form showed when it was
// drawn (the form's data-work-base; null = not tracked then). Overrides
// WORK_BASE for that record, so the merge compares against what the user
// actually saw and edited, even if this window reloaded in between.
var WORK_EDIT_BASE = Object.create(null);
// Saves run one after another (workPersist).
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
    var a = subjectSignature(own(base)),
      b = subjectSignature(own(local)),
      c = subjectSignature(own(latest));
    // Both windows changed this record, differently: no safe choice exists.
    if (b !== a && c !== a && b !== c)
      throw new Error(
        "Another window changed tracking for " +
          id +
          ". Reload saved tracking to review both versions; your draft remains in this window."
      );
    // Changed here: keep ours. Otherwise take the stored value, which may
    // carry the other window's edit (or its deletion).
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
      var old = sources[id], c = s && s.contract, prior = old && old.contract;
      var rank = c ? [c.version, c.identity, c.signature].join("/") : "0";
      var oldRank = prior ? [prior.version, prior.identity, prior.signature].join("/") : "0";
      // Same load time: the later observation wins (6.29: choosing a name
      // re-baselines without a new load, and must not lose to the old copy).
      var when = s && [s.at, s.observed || ""].join("|"), oldWhen = old && [old.at, old.observed || ""].join("|");
      if (s && (!old || when > oldWhen || (when === oldWhen && (rank > oldRank ||
          (rank === oldRank && subjectSignature(s) > subjectSignature(old)))))) sources[id] = s;
    });
  });
  // An acknowledgement made in either window sticks.
  (latest.events || []).concat(local.events || []).forEach(function(e){
    if (!e || typeof e.id !== "string") return;
    var old = events[e.id];
    events[e.id] = Object.assign({}, e, { seen: !!e.seen || !!(old && old.seen) });
  });
  return {
    version: WORK_HISTORY_VERSION,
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
    // Settings follow the same rule as records: changed here wins, otherwise
    // keep what is stored (another window may have changed it).
    ["person", "open", "layout"].forEach(function(k){
      result[k] = WORK[k] !== WORK_BASE[k] ? WORK[k] : latest[k] === undefined ? WORK[k] : latest[k];
    });
    var merge = workMergedHistory(latest),
      history = merge.history,
      historyError = merge.error;
    // Unknown inline legacy history is preserved too, even while notes are
    // saved. Removing those fields before a successful migration loses it.
    if (!history && historyError) {
      if (latest.sources !== undefined) result.sources = workClone(latest.sources);
      if (latest.events !== undefined) result.events = workClone(latest.events);
    }
    var encoded = JSON.stringify(result);
    workWriteNotes(encoded);
    // Saved: what was written becomes the new merge base.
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
    // Our own refusals already say what to do; anything else is the browser
    // refusing storage (private window, quota, policy).
    WORK.storageError =
      err && err.message && /Another window|unsupported|damaged|capacity/.test(err.message)
        ? err.message
        : "Changes are only in this window. Browser storage is unavailable or full; they have not been saved.";
    return false;
  }
}
// History is merged separately and is optional: if it cannot be read, the
// notes are still saved and the stored history is left as it was.
function workMergedHistory(latest){
  try {
    var raw = localStorage.getItem(WORK_HISTORY_KEY);
    var prior = raw ? JSON.parse(raw) : latest;
    workValidateHistory(prior);
    return { history: workMergeHistory(WORK, prior), error: "" };
  } catch (ignored) {
    return { history: null, error: "Personal tracking saved; existing change history could not be read and was preserved." };
  }
}

// Write the notes key, making room by dropping replaceable history if the
// browser's storage quota is full. Throws when the notes still cannot be
// written (and puts the history back).
function workWriteNotes(encoded){
  try {
    localStorage.setItem(WORK_KEY, encoded);
  } catch (err) {
    // Storage quotas apply to the whole origin, not each key. Prefer staff
    // notes over replaceable history already occupying that quota.
    var optional = localStorage.getItem(WORK_HISTORY_KEY);
    if (
      !optional ||
      !(err.name === "QuotaExceededError" || err.code === 22 || err.code === 1014) ||
      !workValidateHistory(JSON.parse(optional))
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
    if (el) el.textContent = workStorageMessage();
  });
  return pending;
}
// Re-read the saved copy (another window changed it). Local edits are kept
// as drafts so nothing typed here is lost.
function workReloadSaved(){
  workCaptureDrafts();
  Object.keys(WORK.personal).forEach(function(id){
    if (subjectSignature(WORK.personal[id]) !== subjectSignature(WORK_BASE.personal[id]))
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
