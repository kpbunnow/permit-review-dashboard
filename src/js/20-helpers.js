// ============================================================================
// PURE HELPERS — originally ported from the v2 Python generator (docs/archive/)
// ============================================================================

function clean(s){ return s == null ? "" : String(s).trim(); }
function collapse(s){
  if (s == null) return "";
  return String(s).replace(/\ufeff/g, "").trim().toLowerCase().replace(/\s+/g, " ");
}
// Is this text one of the listed words, whatever its capitals and spaces?
function wordListed(list, value){
  var v = collapse(value);
  return !!v && list.some(function(s){ return collapse(s) === v; });
}
function esc(s){
  if (s == null) return "";
  var value = String(s);
  if (!/[&<>"']/.test(value)) return value;
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Parse an SSRS-style datetime "2024-04-15T00:00:00" (no timezone).
// Returns a JS Date or null. Use local-time construction to avoid TZ drift
// when comparing to "today" — these are calendar dates, not instants.
function parseDate(s){
  s = clean(s);
  if (!s) return null;
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return buildDate(+m[1], +m[2], +m[3]);
  // Fallback: US slash format
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    var yr = +m[3];
    if (yr < 100) yr += 2000;
    return buildDate(yr, +m[1], +m[2]);
  }
  return null;
}

// Ranking workflow snapshots needs the time that calendar ages deliberately
// discard. Unzoned SSRS values are compared as wall-clock values using UTC
// components, so the browser's zone and DST gaps cannot reorder them. Explicit
// offsets are honored; do not mix zoned and unzoned timestamps in one report.
function workflowTime(raw){
  var s = clean(raw);
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(\.\d{1,7})?(Z|[+-]\d{2}:\d{2})?)?$/i);
  if (!m) {
    var date = parseDate(s);
    return date && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s)
      ? Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) : null;
  }
  if (!buildDate(+m[1], +m[2], +m[3])) return null;
  var h = +(m[4] || 0), min = +(m[5] || 0), sec = +(m[6] || 0);
  if (h > 23 || min > 59 || sec > 59) return null;
  var offset = 0;
  if (m[8] && m[8].toUpperCase() !== "Z") {
    var oh = +m[8].slice(1, 3), om = +m[8].slice(4, 6);
    if (oh > 23 || om > 59) return null;
    offset = (oh * 60 + om) * (m[8].charAt(0) === "+" ? 1 : -1);
  }
  return Date.UTC(+m[1], +m[2] - 1, +m[3], h, min, sec) +
    Math.floor(+(m[7] || 0) * 1000) - offset * 60000;
}

// Build a local-time Date, but only if the components survive the round
// trip. JavaScript rolls out-of-range values over silently - new Date(2026,
// 1, 31) is March 3 - so an impossible value like "2026-02-31" would
// otherwise become a real date and quietly shift ages, sort order and
// overdue colouring instead of being reported as missing.
function buildDate(year, month, day){
  var d = new Date(year, month - 1, day);
  if (isNaN(d.getTime())) return null;
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

// ---------------------------------------------------------------------------
// BUSINESS DAY COUNTING
//
// "Days old" counts working days, not calendar days: weekends and City of
// Madison holidays are skipped, so a permit sitting over a long weekend
// doesn't appear to age while nobody was at work.
//
// Source: City of Madison HR, Vacation & Holidays. Offices are closed on
// the eight official paid holidays plus three paid leave days.
//
// Observance rule (note it is NOT the federal rule): "Sunday holidays will
// be celebrated on the following Monday. Saturday holidays are transferred
// to an extra vacation day." So a Sunday holiday closes the office on
// Monday, but a Saturday holiday closes nothing - there is no Friday shift.
// The server keeps a copy for the Inspections earlier-day default
// (arrival_actuals.city_holidays, 6.80): change both; tests/fixtures/
// city_holidays.json and its tests hold them to one answer.
// ---------------------------------------------------------------------------

// nth (1-based) given weekday of a month. weekday: 0=Sun .. 6=Sat
function nthWeekday(year, month, weekday, n){
  var d = new Date(year, month, 1);
  var shift = (weekday - d.getDay() + 7) % 7;
  return new Date(year, month, 1 + shift + (n - 1) * 7);
}

// Last given weekday of a month.
function lastWeekday(year, month, weekday){
  var d = new Date(year, month + 1, 0);          // last day of month
  var shift = (d.getDay() - weekday + 7) % 7;
  return new Date(year, month, d.getDate() - shift);
}

function dateKey(d){
  return d.getFullYear() + "-" +
         String(d.getMonth() + 1).padStart(2, "0") + "-" +
         String(d.getDate()).padStart(2, "0");
}

// Apply Madison's observance rule to a fixed-date holiday.
// Returns the date the office is actually closed, or null if none
// (Saturday holidays become a vacation day, closing no weekday).
function observedDate(d){
  var dow = d.getDay();
  if (dow === 0) return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); // Sun -> Mon
  if (dow === 6) return null;                                                     // Sat -> no closure
  return d;
}

var _holidayCache = {};

// Set of "YYYY-MM-DD" keys for every day City offices are closed in a year.
function cityHolidays(year){
  if (_holidayCache[year]) return _holidayCache[year];
  var set = {};
  function addFixed(month, day){                 // observance rule applies
    var o = observedDate(new Date(year, month, day));
    if (o) set[dateKey(o)] = true;
  }
  function addFloating(d){                       // always lands on a weekday
    set[dateKey(d)] = true;
  }

  // --- Official paid holidays ---
  addFixed(0, 1);                                 // New Year's Day
  addFloating(nthWeekday(year, 0, 1, 3));         // MLK Jr. Day - 3rd Monday Jan
  addFloating(lastWeekday(year, 4, 1));           // Memorial Day - last Monday May
  addFixed(5, 19);                                // Juneteenth
  addFixed(6, 4);                                 // Independence Day
  addFloating(nthWeekday(year, 8, 1, 1));         // Labor Day - 1st Monday Sep
  var thanksgiving = nthWeekday(year, 10, 4, 4);  // 4th Thursday Nov
  addFloating(thanksgiving);                      // Thanksgiving
  addFixed(11, 25);                               // Christmas Day

  // --- Additional paid leave days (offices also closed) ---
  addFloating(new Date(year, 10, thanksgiving.getDate() + 1)); // Ho-Chunk Day
  addFixed(11, 24);                               // Christmas Eve
  addFixed(11, 31);                               // New Year's Eve

  _holidayCache[year] = set;
  return set;
}

// Local midnight at the start of a date's day. The day-counting helpers below
// compare calendar DATES, so they drop the time of day first: otherwise a
// "today" of 3pm would round up and add a day, and a daylight-saving change
// (a 23- or 25-hour day) would shift whole-day maths by one. The app already
// passes midnight (renderAll), but the helpers must not depend on that.
function dayStart(d){
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Whole calendar days from a to b (negative if b is earlier). Rounded, not
// floored, because the span between two local midnights is not always an
// exact multiple of 24 hours.
function calendarDaysBetween(a, b){
  return Math.round((dayStart(b).getTime() - dayStart(a).getTime()) / 86400000);
}

// Count Mon-Fri days in (start, end]. Arithmetic, not a day-by-day loop,
// so decade-old records cost the same as yesterday's.
function weekdaysBetween(start, end){
  start = dayStart(start);
  end = dayStart(end);
  var total = Math.round((end.getTime() - start.getTime()) / 86400000);
  if (total <= 0) return 0;
  var whole = Math.floor(total / 7);
  var count = whole * 5;
  var rest = total - whole * 7;
  for (var i = 1; i <= rest; i++) {
    var d = new Date(start.getFullYear(), start.getMonth(),
                     start.getDate() + whole * 7 + i);
    var dow = d.getDay();
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}

// Subtract City holidays that land on a weekday within (start, end].
// Dates are de-duplicated across years first: an observance can shift into
// the next calendar year (New Year's Eve on a Sunday is observed Jan 1,
// landing on the next year's New Year's Day), and without de-duplication
// that single closure would be counted twice.
function holidaysBetween(start, end){
  start = dayStart(start);
  end = dayStart(end);
  var seen = {};
  for (var y = start.getFullYear(); y <= end.getFullYear() + 1; y++) {
    var set = cityHolidays(y);
    for (var key in set) {
      if (Object.prototype.hasOwnProperty.call(set, key)) seen[key] = true;
    }
  }
  var n = 0;
  for (var k in seen) {
    if (!Object.prototype.hasOwnProperty.call(seen, k)) continue;
    var parts = k.split("-");
    var d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    var dow = d.getDay();
    if (dow === 0 || dow === 6) continue;         // already excluded as a weekend
    if (d.getTime() > start.getTime() && d.getTime() <= end.getTime()) n++;
  }
  return n;
}

// Days elapsed since `date`, as of `today`. Business days by default;
// set CONFIG.COUNT_BUSINESS_DAYS to false for plain calendar days.
function daysBetween(date, today){
  if (!date) return null;
  // Refactoring plan R4 (7.11): the answer depends only on the two calendar
  // days and the counting mode (the holidays are fixed rules), and a refresh
  // asks the same few hundred pairs for every task again, so each pair is
  // worked out once. Profiled: business-day counting was 150-250 ms of a
  // 2,000-record Site Plan redraw.
  var key = dayKeyOf(date) + "|" + dayKeyOf(today) + (CONFIG.COUNT_BUSINESS_DAYS ? "|b" : "|c");
  var hit = _daysMemo.get(key);
  if (hit !== undefined) return hit;
  var days = daysBetweenUncached(date, today);
  if (_daysMemo.size >= DAYS_MEMO_MAX) _daysMemo.clear();
  _daysMemo.set(key, days);
  return days;
}
var _daysMemo = new Map(), DAYS_MEMO_MAX = 50000;
function dayKeyOf(d){ return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); }
function daysBetweenUncached(date, today){
  // A date in the future is 0 days old in either mode (never negative).
  if (!CONFIG.COUNT_BUSINESS_DAYS) {
    return Math.max(0, calendarDaysBetween(date, today));
  }
  if (calendarDaysBetween(date, today) <= 0) return 0;
  return Math.max(0, weekdaysBetween(date, today) - holidaysBetween(date, today));
}

function fmtDate(d){
  if (!d) return "";
  var mm = String(d.getMonth() + 1).padStart(2, "0");
  var dd = String(d.getDate()).padStart(2, "0");
  return mm + "/" + dd + "/" + d.getFullYear();
}

// "2026-12-14", as the inspection answers write a day, read like every other date.
function arrivalDayText(iso){
  var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || "");
  return m ? m[2] + "/" + m[3] + "/" + m[1] : String(iso || "");
}

// The report writes addresses as "<number> [direction] [suite], <street>":
//
//   "2001, HAWKS RIDGE DR"      -> 2001 HAWKS RIDGE DR
//   "121 N, BUTLER ST"          -> 121 N BUTLER ST
//   "33 E 310, MAIN"            -> 33 E MAIN SUITE 310
//   "1200 400, JOHN Q HAMMONS DR" -> 1200 JOHN Q HAMMONS DR SUITE 400
//
// The part before the comma holds the house number, an optional direction,
// and - when there is a second number - a suite. Left alone it reads as
// "33 E 310 MAIN", which looks like a street number of 310 on a street
// called MAIN. The suite is moved to the end where it belongs.
//
// Applied at ingest, so the cleaned form flows everywhere: display, search,
// click-to-copy, and email templates.
function fmtAddress(s){
  s = clean(s);
  if (!s) return "";

  var tidy = function(t){ return t.replace(/\s{2,}/g, " ").trim(); };
  var comma = s.indexOf(",");
  if (comma < 0) return tidy(s.replace(/\s*,\s*/g, " "));

  var head = tidy(s.slice(0, comma));
  var street = tidy(s.slice(comma + 1));
  var toks = head.split(" ").filter(Boolean);

  // A second bare number in the head is the suite. Everything else stays
  // in the order it was given.
  var nums = [];
  for (var i = 0; i < toks.length; i++) {
    if (/^\d+$/.test(toks[i])) nums.push(i);
  }
  var suite = "";
  if (nums.length > 1) {
    suite = toks[nums[nums.length - 1]];
    toks.splice(nums[nums.length - 1], 1);
  }

  var out = tidy(toks.join(" ") + " " + street);
  if (suite) out += " SUITE " + suite;
  return out;
}

// Which celebration theme, if any, applies to a date? Month + day only, so
// it matches every year automatically. Returns "" for null/invalid dates
// and for dates with nothing configured.
function celebrationFor(d){
  if (!d || isNaN(d.getTime())) return "";
  var key = (d.getMonth() + 1) + "/" + d.getDate();
  return CONFIG.CELEBRATIONS[key] || "";
}

function fmtPhone(raw){
  raw = clean(raw);
  if (!raw) return "";
  var digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.charAt(0) === "1") digits = digits.slice(1);
  if (digits.length === 10) {
    return "(" + digits.slice(0, 3) + ") " + digits.slice(3, 6) + "-" + digits.slice(6);
  }
  return raw;
}

function phoneDigits(s){ return (s || "").replace(/\D/g, ""); }

// "x123", "ext. 4", "extension 5" or "#12" at the end of a phone value.
var PHONE_EXT_RE = /\s*(?:x|ext\.?|extension|#)\s*(\d+)\s*$/i;

// The digits to DIAL: the number without its extension. The extension is not
// part of what a phone dials; gluing its digits on made "+1 (608) 555-0101
// x123" a 14-digit string that dials nothing useful.
function phoneDialDigits(raw){
  return String(raw || "").replace(PHONE_EXT_RE, "").replace(/\D/g, "");
}

// The extension digits, or "" when there is none.
function phoneExtension(raw){
  var m = PHONE_EXT_RE.exec(String(raw || ""));
  return m ? m[1] : "";
}

function isSignPermit(recordId){
  var up = clean(recordId).toUpperCase();
  for (var i = 0; i < CONFIG.SIGN_PREFIXES.length; i++) {
    if (up.indexOf(CONFIG.SIGN_PREFIXES[i]) === 0) return true;
  }
  return false;
}

function isLetterPermit(recordId){
  var up = clean(recordId).toUpperCase();
  return (CONFIG.LETTER_PREFIXES || []).some(function(x){ return up.indexOf(x) === 0; });
}

function suppressesPlanTrack(recordId){
  var up = clean(recordId).toUpperCase();
  for (var i = 0; i < CONFIG.PLAN_SUPPRESS_PREFIXES.length; i++) {
    if (up.indexOf(CONFIG.PLAN_SUPPRESS_PREFIXES[i]) === 0) return true;
  }
  return false;
}

// Statuses that mean "nothing has happened to this yet", so the age should
// still be measured from the intake date.
var PRE_REVIEW_STATUSES = { "assigned for review": 1 };

function countFromIntake(statusText){
  var t = collapse(statusText);
  return !t || !!PRE_REVIEW_STATUSES[t];
}

function categorizeStatus(statusText){
  var txt = collapse(statusText);
  if (!txt) return [CAT_IN_LINE, null];
  if (STATUS_INACTIVE[txt]) return [null, null];
  if (STATUS_TO_CATEGORY[txt]) return STATUS_TO_CATEGORY[txt];
  return [CAT_OTHER, null];
}

// Less than half a cent is a rounding remainder, not an amount anyone can pay:
// it read "$0.00" beside "Balance due" (user test, December 2026).
function underOneCent(n){ return n !== 0 && Math.abs(n) < 0.005; }
function formatBalance(bal){
  bal = clean(bal);
  if (!bal) return "";
  // Accept what the report really sends - a plain number, optionally with a
  // "$", thousands commas or spaces, and scientific notation ("1E+06") - and
  // nothing else. The old code stripped every non-digit and glued what was
  // left together, so "1e6" showed as $16 and "abc123" as $123. A wrong
  // amount is worse than no amount, so anything that is not a number shows
  // no balance at all.
  var s = bal.replace(/[$,\s]/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return "";
  var n = Number(s);
  if (!isFinite(n) || n <= 0 || underOneCent(n)) return "";
  if (n === Math.floor(n)) {
    return "$" + n.toLocaleString("en-US", {maximumFractionDigits:0});
  }
  return "$" + n.toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
}

// Operational timestamps share the City's Central zone on every staff PC.
function centralTimestamp(value){
  var date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? "Not reported" : date.toLocaleString("en-US", {timeZone: "America/Chicago"}) + " CT";
}
// The Site Plan queries' window, as a note ("" when none is configured).
function landUseScopeText(meta){
  if (meta && meta.source === "file") return "Downloaded file · date range unverified";
  if (meta && meta.via !== "database") return "Report server · date range unverified";
  return CONFIG.LAND_USE.WINDOW_NOTE;
}
function landUseWindowNote(){
  if (!clean(CONFIG.LAND_USE.WINDOW_NOTE)) return "";
  var meta = (STATE.reports || {}).landuse;
  return "Site Plan: " + landUseScopeText(meta && meta.at ? meta : null) + ".";
}

// The search box (6.52, staff request): every word typed must appear, in
// any order and anywhere in the record. "service ele" found nothing before,
// because it looked for those nine characters together; now it lists every
// record with both "service" and "ele" (BLDELE permits whose description
// says service). `term` is already lowercased.
function searchWords(term){
  return String(term || "").split(/\s+/).filter(function(w){ return !!w; });
}
function textHasTerm(text, term){
  return textHasWords(text, searchWords(term));
}
// The same test with the words already split (a filter pass splits once).
function textHasWords(text, words){
  if (!words.length) return true;
  text = String(text || "");
  for (var i = 0; i < words.length; i++) if (text.indexOf(words[i]) < 0) return false;
  return true;
}
// Any one word appears: which tasks or comments a search touched.
function textHasAnyWord(text, term){
  text = String(text || "");
  return searchWords(term).some(function(w){ return text.indexOf(w) >= 0; });
}
