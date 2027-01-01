// What Full details of one build says, compared with another build's, fact by
// fact. Used by tools/details_inventory.cjs, which holds the window to what it
// said before it was rearranged (tests/fixtures/details_before.json).
//
//   readDetails(root)     runs in the page: the window as facts, table rows,
//                         buttons and other texts, each with where it stands
//   compareDetails(a, b)  every fact of a that b does not have in the same
//                         words and place: {kind, what, was, now}
//
// kind is "moved" (same words, another place), "reworded" (said in other
// words, by a rule below) or "lost". A task's facts are looked for only where
// that task is (its row, or the first line and its comment), so that another
// task's date or name never stands in for them.
"use strict";

function readDetails(root) {
  const clean = s => s.replace(/\s+/g, " ").trim().replace(/\d{1,2}:\d\d [AP]M/g, "(time)");
  const parts = n => { const out = [], w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let x; (x = w.nextNode());) { const c = clean(x.textContent); if (c) out.push(c); } return out; };
  const text = n => parts(n).join(" ");
  const fold = e => { const f = e.closest("details.dr-fold"); return f && !e.closest("summary") ? f.dataset.fold : ""; };
  const section = e => { const s = e.closest("section[data-section],details[data-section]"); return s ? s.dataset.section : fold(e); };
  const own = e => e.closest(".tmpl-off,.tmpl-list,.dr-side");
  const out = {facts: [], tasks: [], rows: [], texts: [], side: [], controls: [], line: null};
  out.folds = [...root.querySelectorAll("details.dr-fold")].map(f => f.dataset.fold);
  out.foldTitle = text(root.querySelector('details[data-fold="done"] .dr-fold-t') || document.createElement("i"));
  const dec = root.querySelector(".dr-decision");
  if (dec) out.line = {track: dec.dataset.track || "", id: dec.dataset.taskId || "",
    cells: [...dec.children].map(c => ({k: text(c.children[0]), v: parts(c.children[1]), title: [...c.querySelectorAll("[title]")].map(e => clean(e.title)).join(" ")}))};
  const comment = root.querySelector('section[aria-label="Latest Comment"]');
  out.comment = comment ? parts(comment) : [];
  root.querySelectorAll("tbody tr").forEach(tr => {
    const heads = [...tr.closest("table").querySelectorAll("thead th")].map(text), cells = {};
    [...tr.children].forEach((c, i) => { cells[heads[i]] = {v: parts(c), title: [c, ...c.querySelectorAll("[title]")].map(e => clean(e.title || "")).join(" ").trim()}; });
    if (heads[0] === "Review" && heads.includes("Latest Comment")) {
      const sec = tr.closest(".dr-reviews"), under = sec && /^(?:Agencies Remaining|Open Agencies) Under (.*)$/.exec(sec.getAttribute("aria-label") || "");
      out.tasks.push({track: tr.dataset.track, name: (under ? under[1] + " › " : "") + cells.Review.v[0], fold: fold(tr), cells});
    } else out.rows.push({section: section(tr), fold: fold(tr), text: Object.keys(cells).map(k => k + ": " + cells[k].v.join(" ")).join(" | ")});
  });
  root.querySelectorAll("dl:not(.dr-decision) > dt, dl:not(.dr-decision) > div > dt").forEach(dt =>
    out.facts.push({section: section(dt), fold: fold(dt), k: text(dt), v: text(dt.nextElementSibling)}));
  // Record Progress (7.90): a step that is done, with its date.
  out.steps = [...root.querySelectorAll(".pg-step.is-done")].filter(e => !fold(e) && e.querySelector(".pg-date")).map(e => ({k: text(e.querySelector("strong")), v: text(e.querySelector(".pg-date"))}));
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement, t = clean(n.textContent);
    if (!t || e.closest("table,dl,summary,.tmpl-off") || (comment && comment.contains(e))) continue;
    if (own(e) && !e.closest(".dr-warnings")) out.side.push(t);
    else out.texts.push({section: section(e), fold: fold(e), warn: !!e.closest(".dr-warnings"), t});
  }
  root.querySelectorAll("a[href],button,input").forEach(e => { if (!e.closest(".tmpl-off"))
    out.controls.push([e.tagName, e.getAttribute("href"), e.dataset.email, e.dataset.copy, e.dataset.dial, e.type === "radio" || e.type === "checkbox" ? e.type : text(e)].filter(Boolean).join(" ")); });
  return out;
}

const DATE = /\d\d\/\d\d\/\d{4}/;
const HEADINGS = new Set(["reviews", "issued", "certificate of occupancy", "inspections", "intake", "contacts and email"]);
// Capitals do not count: 7.66 (D-98) gave the labels a capital on every word,
// and the earlier window was written down before that. Nor does the one label
// renamed since: the COO1 fee is the certificate fee from 7.69 (D-102).
// From 7.98 nobody assigned is "Unassigned" everywhere (FND-03).
// From 7.76 the copy button says Record in the views that list records.
function plain(x) {
  if (typeof x === "string") return x.toLowerCase().replace(/^coo1 fee$/, "certificate fee").replace(/copy record number$/, "copy permit number").replace(/not yet assigned/g, "unassigned");
  if (Array.isArray(x)) return x.map(plain);
  if (!x || typeof x !== "object") return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k === "foldTitle" ? k : k.toLowerCase(), plain(v)]));
}

// 7.72 (D-105): the maintainer replaced every email template. Which ones a
// record offers is held exactly by details_inventory.json; here the choices of
// the earlier window are no fact that can be lost.
const TEMPLATES = new Set(["in line for review", "additional information needed", "plans approved", "issue permit reminder",
  "historic or landmark application instructions", "(wording not approved yet)", "blank email", "balance due"]);
// 7.83 (B5): an address is plain text that ticks its box, no longer a link of
// its own. The address and its box are still compared.
function withoutTemplates(x) {
  return Object.assign({}, x, {side: x.side.filter(t => !TEMPLATES.has(t)), controls: x.controls.filter(c => c !== "input radio" && !c.startsWith("a mailto:"))});
}

function compareDetails(a, b) {
  a = withoutTemplates(plain(a)); b = withoutTemplates(plain(b));
  const out = [], add = (kind, what, was, now) => out.push({kind, what, was, now: now || ""});
  const line = b.line || {cells: []}, cell = k => line.cells.find(c => c.k === k) || {v: [], title: ""};
  const status = (line.cells[0] || {v: []}).v, next = [].concat(...line.cells.filter(c => /^(next step|waiting on|still open|check by hand)/.test(c.k)).map(c => c.v));
  const seen = b.texts.filter(x => !x.fold).map(x => x.t), warn = b.texts.filter(x => x.warn).map(x => x.t).join(" ");
  const fact = f => b.facts.filter(x => x.k === f.k && x.v === f.v);

  // ---- facts -------------------------------------------------------------
  for (const f of a.facts) {
    const same = fact(f);
    if (same.some(x => !x.fold)) continue;
    const what = (f.section ? f.section + ", " : "") + f.k;
    if (same.length) { add("moved", what, f.v, "the fold " + same[0].fold); continue; }
    const age = cell("age").v.join(" ");
    if (!f.section && /^(intake|filed|opened|issued|earliest task date)$/.test(f.k)) {
      const word = {intake: "intake", filed: "the date it was filed", opened: "the date it was opened", "earliest task date": "the earliest assignment or status date"}[f.k];
      const step = b.steps.find(x => x.v === f.v && (x.k === f.k || (f.k === "issued" && x.k === "intake")));
      const other = f.k === "issued" && b.facts.find(x => !x.section && !x.fold && /^(intake|filed|opened|earliest task date)$/.test(x.k) && x.v.split(" (")[0] === f.v);
      if (other) add("reworded", what, f.v, other.k + ": it is not the issue date");
      else if (f.k === "issued" && age.includes("counted from the issue date, " + f.v)) add("moved", what, f.v, "age: counted from the issue date");
      else if (b.facts.some(x => x.k === f.k && x.v.startsWith(f.v + " (") && !x.fold)) add("reworded", what, f.v, "with the source that gave it");
      else if (step) add(step.k === f.k ? "moved" : "reworded", what, f.v, "record progress: " + step.k);
      else if (age.includes("counted from " + word + ", " + f.v)) add("moved", what, f.v, "age: counted from " + word);
      else if (b.facts.some(x => x.section === "intake" && x.k === "filed" && x.v === f.v && !x.fold)) add("moved", what, f.v, "filed, in the intake section in sight");
      else add("lost", what, f.v);
    } else if (!f.section && f.k === "balance due") {
      const n = f.v.includes(".") ? f.v : f.v + ".00";
      if (status.includes("balance due " + f.v)) add("moved", what, f.v, "under the status");
      else if (status.some(x => x.startsWith("balance due " + f.v + " ("))) add("reworded", what, f.v, "under the status, each source named");
      else if (next.concat(seen).some(x => x.includes("balance due " + n))) add("reworded", what, f.v, "in the permit issuance sentence");
      else add("lost", what, f.v);
    } else if (!f.section && f.k === "permit issuance") {
      const m = /^at permit issuance; [^:]*: (.*)$/.exec(f.v);
      if (next.includes(f.v)) add("moved", what, f.v, "the next step");
      else if (seen.includes(f.v)) add("moved", what, f.v, "open work: permit issuance");
      else if (line.track === "iss" && m && next.includes(m[1])) add("reworded", what, f.v, "status and next step of permit issuance");
      else {
        const row = b.tasks.find(x => x.track === "iss" && !x.fold);
        if (row && (m ? row.cells["latest comment"].v.includes(m[1]) : f.v === "ready to issue." && row.cells.status.v.includes("ready to issue"))) add("reworded", what, f.v, "its row under other open work");
        else add("lost", what, f.v);
      }
    } else if (!f.section && f.k === "record identity") {
      if (warn.includes(f.v)) add("moved", what, f.v, "a warning above the contacts"); else add("lost", what, f.v);
    } else if (f.section === "certificate" && f.k === "task active since" && b.facts.some(x => x.k === f.k && x.v === f.v)) add("moved", what, f.v, "certificate facts");
    else add("lost", what, f.v);
  }

  // ---- review tasks, each against its own place ----------------------------
  const taken = new Set();
  for (const t of a.tasks) {
    const led = line.track === t.track && status.length && line.cells[0].k === t.name && !taken.has("line");
    const row = b.tasks.find((x, i) => x.track === t.track && x.name === t.name && !taken.has(i));
    if (row) taken.add(b.tasks.indexOf(row));
    if (led && !(row && !row.fold)) taken.add("line");
    if (!led && !row) { add("lost", "task", t.name + ": " + t.cells.status.v[0]); continue; }
    if (row && row.fold) {
      add("moved", "a task reported as finished", t.name + ": " + t.cells.status.v[0], "the fold " + b.foldTitle);
      // Only finished work may be folded.
      if (/complete: (no|not reported)/.test(t.cells.status.v.join(" ")) || t.track === "iss") add("lost", "open task folded away", t.name);
    }
    const inRow = row || {cells: {}};
    const who = cell("assigned to").v;
    const scope = {status: led ? status : [], "assigned to": led ? who : [], department: led ? who : [],
      "status date": led ? [].concat(b.comment, status, cell("age").v) : [], age: led ? cell("age").v : [], "latest comment": led ? b.comment.concat(next, seen) : []};
    for (const k of Object.keys(scope)) {
      const here = inRow.cells[k] || {v: [], title: ""}, was = t.cells[k];
      for (const x of was.v) {
        if (here.v.includes(x)) continue;
        const what = k + " of " + (led ? "the task it opens with" : "a task"), place = scope[k];
        if (place.includes(x) || place.some(y => y.includes(x) && (DATE.test(x) || k === "latest comment"))) { add("moved", what, x, k === "latest comment" ? "latest comment" : "the first line"); continue; }
        if (k === "status" && /^task active: /.test(x)) {
          if (here.v.includes(x) || here.title.includes(x)) add("moved", what, x, "read aloud and on hover"); else add("lost", what, x);
        } else if (k === "status" && x === "this review is done" && (t.track === "isd" || t.track === "itk" || /complete: (no|not reported)/.test(was.v.join(" ")) || here.v.includes("task still open in accela") || place.includes("task still open in accela")))
          add("reworded", what, x, t.track === "isd" ? "left out: an issued permit is no review" : "task still open in accela");
        else if (k === "status" && x === "with the applicant" && next[0] === "the applicant") add("reworded", what, x, "waiting on: the applicant");
        // 7.93 (D-134): overdue, it is staff who follow up; the sentence still names the applicant.
        else if (k === "status" && x === "with the applicant" && next[0] === "follow up with the applicant") add("reworded", what, x, "next step: follow up with the applicant");
        else if (k === "status" && x === "ready for the applicant" && here.v.concat(place).includes("task still open in accela")) add("reworded", what, x, "task still open in accela");
        // 7.66 (D-97): not said while Permit Issuance, in sight, reports something else than Ready To Issue.
        else if (k === "status" && x === "ready for the applicant" && (next.concat(seen).some(y => /^at permit issuance; /.test(y)) ||
          b.tasks.some(y => y.track === "iss" && !y.fold && !y.cells.status.v.includes("ready to issue")))) add("reworded", what, x, "what Permit Issuance reports");
        else if (k === "status" && x === "ready for the applicant" && next[0] === "the applicant") add("reworded", what, x, "waiting on: the applicant");
        else if (k === "status" && led && next.includes(x)) add("moved", what, x, "the next step");
        else if (k === "age") {
          const now = here.v.concat(place).join(" "), n = /\d+/.exec(x), num = n && new RegExp("(^|\\D)" + n[0] + "(\\D|$)").test(now);
          const word = /^\((overdue|due soon|review done|no start date)/.exec(x);
          if (word && word[1] === "review done" && num && !/review done/.test(now)) add("reworded", what, "(review done …)", "the number of days: the task is still open in accela");
          else if ((n ? num : x === "—" || /no start date/i.test(now)) && (!word || now.includes(word[1]))) add("reworded", what, x, "age, in words");
          else add("lost", what, x);
        // 7.92 (R1): the reports disagree on the record, so the name is what was reported, not who has it.
        } else if (k === "assigned to" && here.v.concat(place).includes("check assignment in accela") && here.v.concat(place).some(y => y.startsWith("reported: ") && y.includes(x))) {
          add("reworded", what, x, "check assignment in accela; reported");
        } else if (x === "—") {
          if (k === "latest comment" && b.comment.includes("no comment reported.")) add("reworded", what, x, "no comment reported.");
          else if (k === "latest comment" && t.track === "iss") add("reworded", what, x, "a blank comment has no line");
          else add("reworded", what, x, "a blank " + k.toLowerCase() + " has no line");
        } else add("lost", what, x);
      }
      if (was.title && !(here.title || "").includes(was.title) && k === "age") {
        const limit = was.title.split(/\d+ (?:business )?days |no start date /).pop();
        const now = led ? cell("age").title : here.title;
        if (!now.includes(limit) && !(/never becomes overdue/.test(limit))) add("reworded", "limit on hover", limit, now);
      }
    }
    if (t.cells.review.v.includes("shown in the list") && !(row && row.cells.review.v.includes("shown in the list")) && !status.includes("shown in the list")) add("lost", "shown in the list", t.name);
  }

  // ---- tables, texts, contacts, buttons -----------------------------------
  // From 7.98 the Fire row also names the building permit its task is on, and that permit's status.
  const rowText = x => x.text.replace(/^(inspection: fire \| record: )\S+ (workflow task \| record status: )[^|]+? \|/, "$1$2 |");
  for (const r of a.rows) {
    const same = b.rows.find(x => rowText(x) === r.text && !x.fold) || b.rows.find(x => rowText(x) === r.text);
    if (!same) add("lost", "row of " + r.section, r.text); else if (same.fold && !r.fold) add("moved", "row of " + r.section, r.text, "the fold " + same.fold);
  }
  const heads = new Set(line.cells.map(c => c.k)), decision = [].concat(...line.cells.map(c => c.v));
  for (const x of a.texts) {
    // 7.59: the footers no longer call the view a trial; every other word stays.
    // 7.85 (D-123): Issued Permits covers twenty years, not three.
    const wanted = (x.t).replace(/ \(trial\)(?=\. source: )/, "").replace("source's 1097-day window", "source's 7306-day window");
    const same = b.texts.filter(y => y.t === wanted);
    if (same.some(y => !y.fold)) continue;
    if (same.length) add("moved", "text", x.t, "the fold " + same[0].fold);
    else if (decision.includes(x.t)) add("moved", "text", x.t, "the first line");
    else if (HEADINGS.has(x.t)) add("reworded", "heading", x.t, "another heading");
    else if (x.t === "ready to issue." && next.includes("confirm in accela before issuing")) add("reworded", "text", x.t, "certificate of occupancy: ready to issue");
    else if ((x.t === "still open:" && [...heads].some(k => k.startsWith("still open ("))) || (x.t === "check by hand:" && [...heads].some(k => k.startsWith("check by hand")))) add("reworded", "text", x.t, "with a count, in the first line");
    else if (/^other related records/.test(x.t) && b.folds.includes("certificate-others")) add("reworded", "text", x.t, "the fold other related records, not counted");
    else if (decision.some(d => x.t === d + ".") ) add("reworded", "text", x.t, "the first line, without the full stop");
    else if (decision.join(" ").includes(x.t.replace(/^\. /, ""))) add("reworded", "text", x.t, "the first line");
    else if (x.t === "no open review tasks." && decision.includes("no open review")) add("moved", "text", x.t, "the status");
    else add("lost", "text", x.t);
  }
  for (const [what, was, now] of [["contacts", a.side, b.side], ["buttons and links", a.controls, b.controls]]) {
    const left = now.slice();
    for (const x of was) { const i = left.indexOf(x); if (i < 0) add("lost", what, x); else left.splice(i, 1); }
    // 7.59 (D-87): a permit number is a link: to the address Open in Accela
    // already had, or, for another record, one that details_inventory.json lists.
    const own = x => was.some(y => y.endsWith(" open in accela") && x.startsWith(y.slice(0, -"open in accela".length)) &&
      /^[a-z]+-\d{4}-\d+$/.test(x.split(" ").pop()));
    if (what !== "contacts") left.filter(x => !own(x)).forEach(x => add("lost", "not expected: " + what, x));
  }
  return out;
}

module.exports = {readDetails, compareDetails};
