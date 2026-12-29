// ============================================================================
// STAFF NAMES — one name per person, everywhere (6.34)
// ============================================================================
//
// Accela does not give one person one name. The dashboard reads people from
// several places, and each writes them differently (staff report on 6.33,
// December 2026: "Katie", "Katie Mooney" and "Katherine Mooney" were three
// pills; the Staff column said "Jordan" while the filter said "Jordan Poole"):
//   - the active workflow report's _ACTION_BY_NAME_FML gives the first name
//     and middle initial only ("Jordan", "Christina M", "Kyle P");
//   - the live task list's assignee (ASGN_*) and last actor (GA_*) are typed
//     onto each task, so the same person appears with and without a middle
//     initial, or by nickname ("Katie" / "Katherine", "Steve" / "Steven",
//     "Mike" / "Michael");
//   - Historic, Site Plan and issuance each carry their own copies.
// No source gives a staff ID the page could key on (that needs discovery on
// the city database; see docs/STAFF_NAMES.md). Until then this file decides,
// from the names in the loaded data, which spellings are one person, and
// gives that person ONE display name. combineStaffNames rewrites every name
// field on the combined records before anything reads them, so the Staff
// column, Full details, the reviewer filter, queues, My work, Metrics and
// search all see the same name, and a name on screen is a name that filters.
//
// The rules, deliberately conservative (a wrong merge is worse than a pill
// too many):
//   1. A full name is first [middle...] last. Two full names are one person
//      when the last names match, the first names are compatible (equal; one
//      is the start of the other, at least 3 letters: Steve / Steven; or a
//      common nickname: Katie / Katherine, Mike / Michael) and any middle
//      initials agree. A spelling joins a person only if it is compatible
//      with EVERY spelling already there, so "Chris Smith" can never chain
//      "Christina Smith" to "Christopher Smith".
//   2. A partial name (first name, or first name and initial, as the active
//      workflow report gives it) is the person whose full names fit it, if
//      exactly one does.
//   3. When several fit ("Katie": Katie J Bannon and Katie Mooney), the same
//      task's other names decide: the active workflow report's last actor and
//      the live list's last actor on the SAME task are the same action. That
//      evidence also settles the partial everywhere else when at least three
//      quarters of it points to one person; otherwise the partial stays as
//      written, since two people really may share it.
//   4. A person's display name is the full spelling seen most often (ties:
//      the longer, then alphabetical). CONFIG.STAFF_DISPLAY_NAMES can name
//      one instead, by any of the person's spellings.

var STAFF_NICKNAMES = {
  katie: ["katherine", "kathryn", "catherine", "kathleen", "katharine"],
  kate: ["katherine", "kathryn", "catherine", "kathleen", "katharine"],
  kathy: ["katherine", "kathryn", "catherine", "kathleen", "katharine"],
  cathy: ["catherine", "katherine", "kathryn", "kathleen"],
  mike: ["michael"], mikey: ["michael"],
  steve: ["steven", "stephen"],
  chris: ["christina", "christine", "christopher", "kristina", "kristin"],
  chrissy: ["christina", "christine"], christy: ["christina", "christine"],
  bill: ["william"], billy: ["william"], will: ["william"], liam: ["william"],
  bob: ["robert"], bobby: ["robert"], rob: ["robert"], robbie: ["robert"],
  jim: ["james"], jimmy: ["james"], jamie: ["james"],
  jen: ["jennifer"], jenny: ["jennifer"], jenn: ["jennifer"],
  tom: ["thomas"], tommy: ["thomas"],
  dan: ["daniel"], danny: ["daniel"], dave: ["david"],
  matt: ["matthew"], sam: ["samuel", "samantha"],
  alex: ["alexander", "alexandra", "alexis"],
  liz: ["elizabeth"], beth: ["elizabeth"], betsy: ["elizabeth"],
  tony: ["anthony"], andy: ["andrew"], drew: ["andrew"],
  joe: ["joseph"], joey: ["joseph"], nick: ["nicholas"],
  pat: ["patrick", "patricia"], patty: ["patricia"],
  rick: ["richard"], rich: ["richard"], dick: ["richard"],
  ken: ["kenneth"], kenny: ["kenneth"], tim: ["timothy"], greg: ["gregory"],
  jeff: ["jeffrey", "jeffery"], josh: ["joshua"], ben: ["benjamin"],
  nate: ["nathan", "nathaniel"], abby: ["abigail"],
  becky: ["rebecca"], becca: ["rebecca"],
  deb: ["deborah", "debra"], debbie: ["deborah", "debra"],
  sue: ["susan", "suzanne"], peggy: ["margaret"], maggie: ["margaret"], meg: ["margaret"],
  jon: ["jonathan"], don: ["donald"], ron: ["ronald"],
  ed: ["edward"], eddie: ["edward"], ted: ["edward", "theodore"],
  fred: ["frederick"], gabby: ["gabriela", "gabrielle"],
  terry: ["terrence", "terence", "teresa", "theresa"], larry: ["lawrence"],
  jerry: ["gerald", "jerome"], cindy: ["cynthia"], mandy: ["amanda"], lynn: ["linda"]
};
var STAFF_SUFFIXES = ["jr", "sr", "ii", "iii", "iv"];

// The resolved index (staffIndex); empty until data is combined, and then
// staffName returns its input cleaned.
var STAFF = null;

// One spelling, parsed: lower-case key, first name, middle initial, last
// name (empty for a partial name), and the spelling as written.
// IPERF (7.33): one snapshot names the same few hundred people tens of
// thousands of times (every issued permit's inspector), and each paint parsed
// every one of those spellings twice. A spelling's parse depends on the text
// alone, and a display name without hints on the text and the index; both are
// remembered until the next index is built (combineStaffNames), at most
// STAFF_MEMO_LIMIT spellings each (beyond that they are worked out each time).
// The parsed objects are shared and never changed.
var STAFF_MEMO_LIMIT = 5000, _staffParsed = new Map(), _staffNamed = new Map(), _staffNamedFor = null;
function staffParse(raw){
  if (typeof raw !== "string") return staffParseText(raw);
  var hit = _staffParsed.get(raw);
  if (hit !== undefined) return hit;
  var s = staffParseText(raw);
  if (_staffParsed.size < STAFF_MEMO_LIMIT) _staffParsed.set(raw, s);
  return s;
}
function staffParseText(raw){
  var text = clean(raw).replace(/\s+/g, " ");
  var tokens = text.replace(/[.,]/g, " ").split(/\s+/).filter(function(t){ return !!t; });
  while (tokens.length > 1 && STAFF_SUFFIXES.indexOf(tokens[tokens.length - 1].toLowerCase()) >= 0) tokens.pop();
  if (!tokens.length) return null;
  var low = tokens.map(function(t){ return t.toLowerCase(); });
  var partial = low.length === 1 || (low.length === 2 && low[1].length === 1);
  return { key: low.join(" "), text: text, first: low[0],
    mi: low.length > 1 && (partial || low.length > 2) ? low[1].charAt(0) : "",
    last: partial ? "" : low[low.length - 1] };
}

function staffFirstCompatible(a, b){
  if (a === b) return true;
  var shorter = a.length < b.length ? a : b, longer = shorter === a ? b : a;
  if (shorter.length >= 3 && longer.indexOf(shorter) === 0) return true;
  var fa = [a].concat(STAFF_NICKNAMES[a] || []), fb = [b].concat(STAFF_NICKNAMES[b] || []);
  return fa.some(function(x){ return fb.indexOf(x) >= 0; });
}
function staffInitialCompatible(a, b){ return !a.mi || !b.mi || a.mi === b.mi; }
// Two full names: the same person by rule 1.
function staffSamePerson(a, b){
  return a.last === b.last && staffFirstCompatible(a.first, b.first) && staffInitialCompatible(a, b);
}
// A partial name fits a full one (rule 2).
function staffFits(partial, full){
  return staffFirstCompatible(partial.first, full.first) && staffInitialCompatible(partial, full);
}

// Builds the index from every spelling seen (seen: key -> {parsed, count,
// texts}) and the same-task evidence (pairs: partial key -> {full key: n}).
function staffIndex(seen, pairs){
  var keys = Object.keys(seen).sort(function(a, b){ return seen[b].count - seen[a].count || (a < b ? -1 : 1); });
  var people = [], personOf = Object.create(null);
  keys.forEach(function(k){
    var s = seen[k].parsed;
    if (!s.last) return;
    var fits = people.filter(function(g){ return g.members.every(function(m){ return staffSamePerson(seen[m].parsed, s); }); });
    var g = fits[0];
    if (!g) { g = {id: people.length, members: []}; people.push(g); }
    g.members.push(k); personOf[k] = g.id;
  });
  // Partial names: one fitting person, or the same-task evidence (rule 3).
  var partialOf = Object.create(null), candidatesOf = Object.create(null);
  keys.forEach(function(k){
    var s = seen[k].parsed;
    if (s.last) return;
    var cands = people.filter(function(g){ return g.members.some(function(m){ return staffFits(s, seen[m].parsed); }); })
      .map(function(g){ return g.id; });
    candidatesOf[k] = cands;
    if (cands.length === 1) { partialOf[k] = cands[0]; return; }
    var votes = {}, total = 0;
    Object.keys(pairs[k] || {}).forEach(function(full){
      var id = personOf[full];
      if (id === undefined || cands.indexOf(id) < 0) return;
      votes[id] = (votes[id] || 0) + pairs[k][full]; total += pairs[k][full];
    });
    var best = Object.keys(votes).sort(function(a, b){ return votes[b] - votes[a]; })[0];
    if (best !== undefined && votes[best] * 4 >= total * 3) partialOf[k] = +best;
  });
  // Display names (rule 4).
  var overrides = Object.create(null);
  Object.keys(CONFIG.STAFF_DISPLAY_NAMES || {}).forEach(function(n){
    var s = staffParse(n);
    if (s) overrides[s.key] = clean(CONFIG.STAFF_DISPLAY_NAMES[n]);
  });
  people.forEach(function(g){
    var named = g.members.filter(function(m){ return overrides[m]; })[0];
    Object.keys(partialOf).forEach(function(k){ if (!named && partialOf[k] === g.id && overrides[k]) named = k; });
    var best = g.members.slice().sort(function(a, b){
      return seen[b].count - seen[a].count || b.length - a.length || (a < b ? -1 : 1);
    })[0];
    g.display = named ? overrides[named] : staffSpelling(seen[best]);
  });
  return {seen: seen, people: people, personOf: personOf, partialOf: partialOf, candidatesOf: candidatesOf};
}

// The spelling as written most often; mixed case over ALL CAPS.
function staffSpelling(entry){
  var texts = Object.keys(entry.texts).sort(function(a, b){
    var ca = a === a.toUpperCase(), cb = b === b.toUpperCase();
    if (ca !== cb) return ca ? 1 : -1;
    return entry.texts[b] - entry.texts[a] || (a < b ? -1 : 1);
  });
  return texts[0];
}

// The one display name for a spelling. hints: other names on the SAME task,
// used only to settle a partial name that fits several people (rule 3).
function staffName(raw, hints){
  if (typeof raw === "string" && !(hints && hints.length)) {
    if (_staffNamedFor !== STAFF) { _staffNamed = new Map(); _staffNamedFor = STAFF; }
    var named = _staffNamed.get(raw);
    if (named !== undefined) return named;
    named = staffNameFrom(raw, null);
    if (_staffNamed.size < STAFF_MEMO_LIMIT) _staffNamed.set(raw, named);
    return named;
  }
  return staffNameFrom(raw, hints);
}
function staffNameFrom(raw, hints){
  var s = staffParse(raw);
  if (!s) return "";
  if (!STAFF) return s.text;
  var id = STAFF.personOf[s.key];
  if (id === undefined) id = STAFF.partialOf[s.key];
  if (id === undefined && !s.last) {
    var cands = STAFF.candidatesOf[s.key] || [];
    (hints || []).some(function(h){
      var hs = staffParse(h);
      var hid = hs ? STAFF.personOf[hs.key] : undefined;
      if (hid !== undefined && cands.indexOf(hid) >= 0) { id = hid; return true; }
      return false;
    });
  }
  if (id !== undefined) return STAFF.people[id].display;
  return STAFF.seen[s.key] ? staffSpelling(STAFF.seen[s.key]) : s.text;
}

// The live task the active workflow report's review columns describe (the
// fixed tracks), for rule 3's same-task evidence.
var STAFF_FIXED_TASKS = [["plan", "plan"], ["zon", "zon"], ["land", "land"], ["hld", "hist"]];

// Rewrites every person on the combined records (combineReports' own copies:
// snapshots are never touched) to its one display name. Run once per
// combined data set, before the views, filters and caches read it.
function combineStaffNames(permits){
  _staffParsed = new Map();
  var seen = Object.create(null), pairs = Object.create(null);
  function note(raw){
    var s = staffParse(raw);
    if (!s) return;
    var e = seen[s.key] = seen[s.key] || {parsed: s, count: 0, texts: {}};
    e.count++; e.texts[s.text] = (e.texts[s.text] || 0) + 1;
  }
  function pair(partial, full){
    var a = staffParse(partial), b = staffParse(full);
    if (!a || !b || a.last || !b.last || !staffFits(a, b)) return;
    var m = pairs[a.key] = pairs[a.key] || {};
    m[b.key] = (m[b.key] || 0) + 1;
  }
  var list = [];
  permits.forEach(function(p){ list.push(p); });
  list.forEach(function(p){
    STAFF_FIXED_TASKS.forEach(function(t){
      var actor = p[t[1] + "_reviewer"];
      note(actor);
      var live = p.wf_tasks ? liveTasksFor(p, t[0])[0] : null;
      // The report's actor and the live list's actor are the same action;
      // the assignee may be someone else, so it is never evidence.
      if (actor && live) pair(actor, live.actionBy);
    });
    (p.wf_tasks || []).forEach(function(t){ note(t.assignedTo); note(t.actionBy); });
    (p.lu_tasks || []).concat(p.iss_tasks || []).forEach(function(t){
      note(t.reviewer); note(t.actionBy);
    });
    (p.hist_context || []).forEach(function(c){ note(c.reviewer); });
    if (p.isd_item) note(p.isd_item.reviewer);
    if (p.cof_item) note(p.cof_item.actionBy);
  });
  STAFF = staffIndex(seen, pairs);
  list.forEach(function(p){
    STAFF_FIXED_TASKS.forEach(function(t){
      var field = t[1] + "_reviewer";
      if (!p[field]) return;
      var hints = p.wf_tasks ? liveTasksFor(p, t[0]).map(function(x){ return x.actionBy; }) : [];
      p[field] = staffName(p[field], hints);
    });
    function copy(tasks, a, b){
      return tasks.map(function(t){
        var out = Object.assign({}, t);
        // Assignment and the last action can belong to different people.
        // Only matching actor fields across sources provide same-action
        // evidence (above); one role cannot disambiguate the other.
        out[a] = staffName(t[a]); out[b] = staffName(t[b]);
        return out;
      });
    }
    if (p.wf_tasks) p.wf_tasks = copy(p.wf_tasks, "assignedTo", "actionBy");
    if (p.lu_tasks) p.lu_tasks = copy(p.lu_tasks, "reviewer", "actionBy");
    if (p.iss_tasks) p.iss_tasks = copy(p.iss_tasks, "reviewer", "actionBy");
    if (p.isd_item && p.isd_item.reviewer) p.isd_item = Object.assign({}, p.isd_item, {reviewer: staffName(p.isd_item.reviewer)});
    if (p.cof_item && p.cof_item.actionBy) p.cof_item = Object.assign({}, p.cof_item, {actionBy: staffName(p.cof_item.actionBy)});
    if (p.hist_context) p.hist_context = p.hist_context.map(function(c){ return Object.assign({}, c, {reviewer: staffName(c.reviewer)}); });
  });
  return STAFF;
}
