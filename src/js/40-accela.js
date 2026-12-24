// ============================================================================
// ACCELA LINKING
// ============================================================================

// decodeURIComponent throws URIError on malformed input - a bare "%", or a
// truncated multi-byte sequence like "%E0%A4". Both are one mistyped
// character away in a pasted link, and both used to happen during init(),
// before any handler or data load was wired up, leaving the dashboard stuck
// on its loading overlay with no way back. An invalid optional setting must
// never be fatal: treat anything undecodable as "no override given".
function safeDecode(s){
  try { return decodeURIComponent(s); } catch (e) { return null; }
}

// Per-machine email delivery mode override.
//
// The 2026 migration to "new Outlook" (olk.exe) broke mailto: parameter
// handling on some machines while classic Outlook machines are unaffected,
// so the right mode differs person to person. Since everyone runs their own
// copy, each person sets theirs once:
//
//   http://localhost:8765/?email=owa       new Outlook  -> web compose
//   http://localhost:8765/?email=mailto    classic Outlook
//   http://localhost:8765/?email=reset     back to the file default
//
// Returns the override in effect, or null when using the file default.
function applyEmailModeOverride(){
  var KEY = "permit-dash-email-mode";
  if (CONFIG._fileEmailMode === undefined) {
    CONFIG._fileEmailMode = CONFIG.EMAIL_MODE;
  }
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}

  var m = /[?&]email=([^&#]+)/.exec(window.location.search);
  var decoded = m ? safeDecode(m[1]) : null;
  if (m && decoded !== null) {
    var val = decoded.trim().toLowerCase();
    if (val === "reset" || val === "") {
      try { localStorage.removeItem(KEY); } catch (e) {}
      saved = null;
    } else if (val === "owa" || val === "mailto") {
      try { localStorage.setItem(KEY, val); } catch (e) {}
      saved = val;
    }
  }
  CONFIG.EMAIL_MODE = saved || CONFIG._fileEmailMode;
  return saved;
}

// Per-machine Accela module override.
//
// Accela grants module access per user profile, so the module that opens a
// record for one staff member can be denied for another. Since everyone
// runs their own copy of the dashboard, each person can set the module
// their account actually has, without editing this file:
//
//   http://localhost:8765/?module=Enforcement     set and remember
//   http://localhost:8765/?module=reset           back to the default
//
// Runs before anything else so the setting applies to the first render.
// A module typed in any case is stored as the known spelling (6.49:
// ?module=permitting kept "permitting", which then went into every record
// link and listed twice in Support details). Unknown names are kept as typed.
var ACCELA_KNOWN_MODULES = ["Permitting", "Enforcement", "Licenses"];
function canonicalModule(val){
  var known = ACCELA_KNOWN_MODULES.concat(Object.keys(CONFIG.ACCELA.MODULE_BY_PREFIX || {}).map(function(k){
    return CONFIG.ACCELA.MODULE_BY_PREFIX[k];
  }), [CONFIG.ACCELA._fileModule || CONFIG.ACCELA.DEFAULT_MODULE]);
  for (var i = 0; i < known.length; i++) {
    if (known[i] && String(known[i]).toLowerCase() === String(val).toLowerCase()) return known[i];
  }
  return val;
}

function applyModuleOverride(){
  var KEY = "permit-dash-accela-module";
  // Remember the value shipped in this file, so "reset" can restore it
  // even after an override has already been applied this session.
  if (CONFIG.ACCELA._fileModule === undefined) {
    CONFIG.ACCELA._fileModule = CONFIG.ACCELA.DEFAULT_MODULE;
  }
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (saved) saved = canonicalModule(saved);   // an older lowercase choice

  var m = /[?&]module=([^&#]+)/.exec(window.location.search);
  var decoded = m ? safeDecode(m[1]) : null;
  if (m && decoded !== null) {
    var val = decoded.trim();
    if (/^reset$/i.test(val) || val === "") {
      try { localStorage.removeItem(KEY); } catch (e) {}
      saved = null;
    } else if (/^[A-Za-z]{1,40}$/.test(val)) {   // module names are plain words
      val = canonicalModule(val);
      try { localStorage.setItem(KEY, val); } catch (e) {}
      saved = val;
    }
  }
  CONFIG.ACCELA.DEFAULT_MODULE = saved || CONFIG.ACCELA._fileModule;
  return saved;
}

// Reuse the existing remembered URL override from inside the private app
// profile too. Editing an ordinary Edge dashboard's setting cannot change
// that profile. Keep all other local query settings, including window=app.
function wireAccelaModuleSettings(){
  var select = document.getElementById("accelaModuleSetting");
  var applyButton = document.getElementById("applyAccelaModule");
  if (!select || !applyButton) return;
  var saved = null;
  try { saved = localStorage.getItem("permit-dash-accela-module"); } catch (e) {}
  if (saved) saved = canonicalModule(saved);
  var choices = ["reset"].concat(ACCELA_KNOWN_MODULES);
  if (saved && /^[A-Za-z]{1,40}$/.test(saved) && choices.indexOf(saved) < 0) choices.push(saved);
  select.innerHTML = choices.map(function(value){
    var label = value === "reset" ? "Use default (" + (CONFIG.ACCELA._fileModule || CONFIG.ACCELA.DEFAULT_MODULE) + ")" : value;
    return '<option value="' + esc(value) + '">' + esc(label) + '</option>';
  }).join("");
  select.value = saved && choices.indexOf(saved) >= 0 ? saved : "reset";
  applyButton.addEventListener("click", function(){
    var value = select.value;
    if (value !== "reset" && !/^[A-Za-z]{1,40}$/.test(value)) return;
    var next = new URL(window.location.href);
    next.searchParams.set("module", value);
    window.location.assign(next.href);
  });
}

// Pick the Accela module for a record from its ID prefix (longest match wins).
function accelaModule(recordId){
  var up = clean(recordId).toUpperCase();
  var map = CONFIG.ACCELA.MODULE_BY_PREFIX || {};
  var best = "", bestLen = -1;
  for (var pre in map) {
    if (!Object.prototype.hasOwnProperty.call(map, pre)) continue;
    if (up.indexOf(pre.toUpperCase()) === 0 && pre.length > bestLen) {
      best = map[pre]; bestLen = pre.length;
    }
  }
  return best || CONFIG.ACCELA.DEFAULT_MODULE;
}

// Build the V360 (modern Accela) record URL from the permit number.
// BLDNRC-2026-16325 -> https://<host>/portlets/web/en-us/#/core/spacev360/madison.bldnrc202616325
function accelaV360Url(recordId){
  var slug = clean(recordId).toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!slug) return "";
  return CONFIG.ACCELA.HOST + "/portlets/web/en-us/#/core/spacev360/" +
         CONFIG.ACCELA.AGENCY + "." + slug;
}

// Build the CLASSIC (CapTabSummary portlet) URL. Requires the internal
// ID parts; returns "" when the report didn't supply them.
function accelaClassicUrl(p){
  if (!(p.accela_id1 && p.accela_id2 && p.accela_id3)) return "";
  // Sources disagree on the key (foundation F1): never deep-link to a record
  // that may be the wrong one; staff open it by number instead.
  if (identityConflict(p)) return "";
  var A = CONFIG.ACCELA;
  return A.HOST + "/portlets/cap/capsummary/CapTabSummary.do" +
    "?mode=list" +
    "&module=" + encodeURIComponent(accelaModule(p.record_id)) +
    "&serviceProviderCode=" + encodeURIComponent(A.SERVICE_PROVIDER_CODE) +
    "&ID1=" + encodeURIComponent(p.accela_id1) +
    "&ID2=" + encodeURIComponent(p.accela_id2) +
    "&ID3=" + encodeURIComponent(p.accela_id3) +
    "&clearForm=clearForm";
}

// Expand CUSTOM_URL_TEMPLATE for a permit. Lets a new Accela URL pattern
// be tried by editing config only - no code change, no redistribution.
function accelaCustomUrl(p){
  var tpl = CONFIG.ACCELA.CUSTOM_URL_TEMPLATE;
  if (!tpl) return "";
  if (identityConflict(p) && /\{id[123]\}/.test(tpl)) return "";
  var slug = clean(p.record_id).toLowerCase().replace(/[^a-z0-9]/g, "");
  return tpl
    .replace(/\{slug\}/g, slug)
    .replace(/\{record_id\}/g, encodeURIComponent(clean(p.record_id)))
    .replace(/\{agency\}/g, CONFIG.ACCELA.AGENCY)
    .replace(/\{module\}/g, encodeURIComponent(accelaModule(p.record_id)))
    .replace(/\{id1\}/g, encodeURIComponent(p.accela_id1 || ""))
    .replace(/\{id2\}/g, encodeURIComponent(p.accela_id2 || ""))
    .replace(/\{id3\}/g, encodeURIComponent(p.accela_id3 || ""));
}

// Decide what the permit number links to.
// Returns { url, kind } - url is "" when no link can be built.
//
// Only ONE route is offered, deliberately. Tested alternatives that did
// NOT work and should not be re-added without new evidence:
//   * V360 (#/core/spacev360/madison.<record>) - an in-app route only.
//     Opened cold, or reloaded with F5, Accela redirects to the default
//     space (madison.inspections) instead of the record.
//   * /portlets/global/globalSearch.do - not a real endpoint on this
//     install; returns "Invalid path /global/globalSearch was requested."
//
// The classic CapTabSummary link is session-sensitive: it works when the
// user has an active Accela session, and intermittently returns "Access
// is denied ... (capTabSummary 8395R)" when they don't. Then copy the number
// (select it, or Copy permit number in Full details) and paste it into
// Accela's own search. The link itself copies nothing (D-51).
function accelaLinkFor(p){
  var A = CONFIG.ACCELA;
  var routes = {
    classic: accelaClassicUrl(p),
    v360:    accelaV360Url(p.record_id),
    custom:  accelaCustomUrl(p)
  };
  var url = routes[A.MODE] || routes.classic || "";
  if (!url) return { url: "", kind: "none" };
  return { url: url, kind: routes[A.MODE] ? A.MODE : "classic" };
}

