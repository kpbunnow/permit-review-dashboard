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
  const comment = root.querySelector('section[aria-label="Latest comment"]');
  out.comment = comment ? parts(comment) : [];
  root.querySelectorAll("tbody tr").forEach(tr => {
    const heads = [...tr.closest("table").querySelectorAll("thead th")].map(text), cells = {};
    [...tr.children].forEach((c, i) => { cells[heads[i]] = {v: parts(c), title: [c, ...c.querySelectorAll("[title]")].map(e => clean(e.title || "")).join(" ").trim()}; });
    if (heads[0] === "Review" && heads.includes("Latest comment")) {
      const sec = tr.closest(".dr-reviews"), under = sec && /^(?:Agencies remaining|Open agencies) under (.*)$/.exec(sec.getAttribute("aria-label") || "");
      out.tasks.push({track: tr.dataset.track, name: (under ? under[1] + " › " : "") + cells.Review.v[0], fold: fold(tr), cells});
    } else out.rows.push({section: section(tr), fold: fold(tr), text: Object.keys(cells).map(k => k + ": " + cells[k].v.join(" ")).join(" | ")});
  });
  root.querySelectorAll("dl:not(.dr-decision) > dt, dl:not(.dr-decision) > div > dt").forEach(dt =>
    out.facts.push({section: section(dt), fold: fold(dt), k: text(dt), v: text(dt.nextElementSibling)}));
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
const HEADINGS = new Set(["Reviews", "Issued", "Certificate of Occupancy", "Inspections", "Intake", "Contacts and email"]);
// The same button in sentence case (D-07). Each text is looked for as it reads
// now, so a missing, second or otherwise reworded one is still found.
const RELABELLED = new Map([["Copy Permit Number", "Copy permit number"], ["Create Email", "Create email"],
  ["BUTTON Copy Permit Number", "BUTTON Copy permit number"], ["BUTTON Create Email", "BUTTON Create email"]]);

function compareDetails(a, b) {
  const out = [], add = (kind, what, was, now) => out.push({kind, what, was, now: now || ""});
  const line = b.line || {cells: []}, cell = k => line.cells.find(c => c.k === k) || {v: [], title: ""};
  const status = (line.cells[0] || {v: []}).v, next = [].concat(...line.cells.filter(c => /^(Next step|Waiting on|Still open|Check by hand)/.test(c.k)).map(c => c.v));
  const seen = b.texts.filter(x => !x.fold).map(x => x.t), warn = b.texts.filter(x => x.warn).map(x => x.t).join(" ");
  const fact = f => b.facts.filter(x => x.k === f.k && x.v === f.v);

  // ---- facts -------------------------------------------------------------
  for (const f of a.facts) {
    const same = fact(f);
    if (same.some(x => !x.fold)) continue;
    const what = (f.section ? f.section + ", " : "") + f.k;
    if (same.length) { add("moved", what, f.v, "the fold " + same[0].fold); continue; }
    const age = cell("Age").v.join(" ");
    if (!f.section && /^(Intake|Filed|Opened|Issued|Earliest task date)$/.test(f.k)) {
      const word = {Intake: "intake", Filed: "the date it was filed", Opened: "the date it was opened", "Earliest task date": "the earliest assignment or status date"}[f.k];
      const other = f.k === "Issued" && b.facts.find(x => !x.section && !x.fold && /^(Intake|Filed|Opened|Earliest task date)$/.test(x.k) && x.v.split(" (")[0] === f.v);
      if (other) add("reworded", what, f.v, other.k + ": it is not the issue date");
      else if (f.k === "Issued" && age.includes("Counted from the issue date, " + f.v)) add("moved", what, f.v, "Age: Counted from the issue date");
      else if (b.facts.some(x => x.k === f.k && x.v.startsWith(f.v + " (") && !x.fold)) add("reworded", what, f.v, "with the source that gave it");
      else if (age.includes("Counted from " + word + ", " + f.v)) add("moved", what, f.v, "Age: Counted from " + word);
      else if (b.facts.some(x => x.section === "intake" && x.k === "Filed" && x.v === f.v && !x.fold)) add("moved", what, f.v, "Filed, in the intake section in sight");
      else add("lost", what, f.v);
    } else if (!f.section && f.k === "Balance due") {
      const n = f.v.includes(".") ? f.v : f.v + ".00";
      if (status.includes("Balance due " + f.v)) add("moved", what, f.v, "under the status");
      else if (status.some(x => x.startsWith("Balance due " + f.v + " ("))) add("reworded", what, f.v, "under the status, each source named");
      else if (next.concat(seen).some(x => x.includes("Balance due " + n))) add("reworded", what, f.v, "in the Permit Issuance sentence");
      else add("lost", what, f.v);
    } else if (!f.section && f.k === "Permit Issuance") {
      const m = /^At Permit Issuance; [^:]*: (.*)$/.exec(f.v);
      if (next.includes(f.v)) add("moved", what, f.v, "the next step");
      else if (seen.includes(f.v)) add("moved", what, f.v, "Open work: Permit Issuance");
      else if (line.track === "iss" && m && next.includes(m[1])) add("reworded", what, f.v, "status and next step of Permit Issuance");
      else {
        const row = b.tasks.find(x => x.track === "iss" && !x.fold);
        if (row && (m ? row.cells["Latest comment"].v.includes(m[1]) : f.v === "Ready to issue." && row.cells.Status.v.includes("Ready to issue"))) add("reworded", what, f.v, "its row under Other open work");
        else add("lost", what, f.v);
      }
    } else if (!f.section && f.k === "Record identity") {
      if (warn.includes(f.v)) add("moved", what, f.v, "a warning above the contacts"); else add("lost", what, f.v);
    } else if (f.section === "certificate" && f.k === "Task active since" && b.facts.some(x => x.k === f.k && x.v === f.v)) add("moved", what, f.v, "Certificate facts");
    else add("lost", what, f.v);
  }

  // ---- review tasks, each against its own place ----------------------------
  const taken = new Set();
  for (const t of a.tasks) {
    const led = line.track === t.track && status.length && line.cells[0].k === t.name && !taken.has("line");
    const row = b.tasks.find((x, i) => x.track === t.track && x.name === t.name && !taken.has(i));
    if (row) taken.add(b.tasks.indexOf(row));
    if (led && !(row && !row.fold)) taken.add("line");
    if (!led && !row) { add("lost", "task", t.name + ": " + t.cells.Status.v[0]); continue; }
    if (row && row.fold) {
      add("moved", "a task reported as finished", t.name + ": " + t.cells.Status.v[0], "the fold " + b.foldTitle);
      // Only finished work may be folded.
      if (/complete: (No|Not reported)/.test(t.cells.Status.v.join(" ")) || t.track === "iss") add("lost", "open task folded away", t.name);
    }
    const inRow = row || {cells: {}};
    const who = cell("Assigned to").v;
    const scope = {Status: led ? status : [], "Assigned to": led ? who : [], Department: led ? who : [],
      "Status date": led ? [].concat(b.comment, status, cell("Age").v) : [], Age: led ? cell("Age").v : [], "Latest comment": led ? b.comment.concat(next, seen) : []};
    for (const k of Object.keys(scope)) {
      const here = inRow.cells[k] || {v: [], title: ""}, was = t.cells[k];
      for (const x of was.v) {
        if (here.v.includes(x)) continue;
        const what = k + " of " + (led ? "the task it opens with" : "a task"), place = scope[k];
        if (place.includes(x) || place.some(y => y.includes(x) && (DATE.test(x) || k === "Latest comment"))) { add("moved", what, x, k === "Latest comment" ? "Latest comment" : "the first line"); continue; }
        if (k === "Status" && /^Task active: /.test(x)) {
          if (here.v.includes(x) || here.title.includes(x)) add("moved", what, x, "read aloud and on hover"); else add("lost", what, x);
        } else if (k === "Status" && x === "This review is done" && (t.track === "isd" || t.track === "itk" || /complete: (No|Not reported)/.test(was.v.join(" ")) || here.v.includes("Task still open in Accela") || place.includes("Task still open in Accela")))
          add("reworded", what, x, t.track === "isd" ? "left out: an issued permit is no review" : "Task still open in Accela");
        else if (k === "Status" && x === "With the applicant" && next[0] === "The applicant") add("reworded", what, x, "Waiting on: The applicant");
        else if (k === "Status" && x === "Ready for the applicant" && here.v.concat(place).includes("Task still open in Accela")) add("reworded", what, x, "Task still open in Accela");
        else if (k === "Status" && x === "Ready for the applicant" && next[0] === "The applicant") add("reworded", what, x, "Waiting on: The applicant");
        else if (k === "Status" && led && next.includes(x)) add("moved", what, x, "the next step");
        else if (k === "Age") {
          const now = here.v.concat(place).join(" "), n = /\d+/.exec(x), num = n && new RegExp("(^|\\D)" + n[0] + "(\\D|$)").test(now);
          const word = /^\((Overdue|Due soon|Review done|No start date)/.exec(x);
          if (word && word[1] === "Review done" && num && !/Review done/.test(now)) add("reworded", what, "(Review done …)", "the number of days: the task is still open in Accela");
          else if ((n ? num : x === "—" || /no start date/i.test(now)) && (!word || now.includes(word[1]))) add("reworded", what, x, "Age, in words");
          else add("lost", what, x);
        } else if (x === "—") {
          if (k === "Latest comment" && b.comment.includes("No comment reported.")) add("reworded", what, x, "No comment reported.");
          else if (k === "Latest comment" && t.track === "iss") add("reworded", what, x, "a blank comment has no line");
          else add("reworded", what, x, "a blank " + k.toLowerCase() + " has no line");
        } else add("lost", what, x);
      }
      if (was.title && !(here.title || "").includes(was.title) && k === "Age") {
        const limit = was.title.split(/\d+ (?:business )?days |No start date /).pop();
        const now = led ? cell("Age").title : here.title;
        if (!now.includes(limit) && !(/never becomes overdue/.test(limit))) add("reworded", "limit on hover", limit, now);
      }
    }
    if (t.cells.Review.v.includes("Shown in the list") && !(row && row.cells.Review.v.includes("Shown in the list")) && !status.includes("Shown in the list")) add("lost", "Shown in the list", t.name);
  }

  // ---- tables, texts, contacts, buttons -----------------------------------
  for (const r of a.rows) {
    const same = b.rows.find(x => x.text === r.text && !x.fold) || b.rows.find(x => x.text === r.text);
    if (!same) add("lost", "row of " + r.section, r.text); else if (same.fold && !r.fold) add("moved", "row of " + r.section, r.text, "the fold " + same.fold);
  }
  const heads = new Set(line.cells.map(c => c.k)), decision = [].concat(...line.cells.map(c => c.v));
  for (const x of a.texts) {
    // 7.59: the footers no longer call the view a trial; every other word stays.
    const wanted = (RELABELLED.get(x.t) || x.t).replace(/ \(trial\)(?=\. Source: )/, "");
    const same = b.texts.filter(y => y.t === wanted);
    if (same.some(y => !y.fold)) continue;
    if (same.length) add("moved", "text", x.t, "the fold " + same[0].fold);
    else if (decision.includes(x.t)) add("moved", "text", x.t, "the first line");
    else if (HEADINGS.has(x.t)) add("reworded", "heading", x.t, "another heading");
    else if (x.t === "Ready to issue." && next.includes("Confirm in Accela before issuing")) add("reworded", "text", x.t, "Certificate of Occupancy: Ready to issue");
    else if ((x.t === "Still open:" && [...heads].some(k => k.startsWith("Still open ("))) || (x.t === "Check by hand:" && [...heads].some(k => k.startsWith("Check by hand")))) add("reworded", "text", x.t, "with a count, in the first line");
    else if (/^Other related records/.test(x.t) && b.folds.includes("certificate-others")) add("reworded", "text", x.t, "the fold Other related records, not counted");
    else if (decision.some(d => x.t === d + ".") ) add("reworded", "text", x.t, "the first line, without the full stop");
    else if (decision.join(" ").includes(x.t.replace(/^\. /, ""))) add("reworded", "text", x.t, "the first line");
    else if (x.t === "No open review tasks." && decision.includes("No open review")) add("moved", "text", x.t, "the status");
    else add("lost", "text", x.t);
  }
  for (const [what, was, now] of [["contacts", a.side, b.side], ["buttons and links", a.controls, b.controls]]) {
    const left = now.slice();
    for (const x of was) { const i = left.indexOf(RELABELLED.get(x) || x); if (i < 0) add("lost", what, x); else left.splice(i, 1); }
    // 7.59 (D-87): a permit number is a link: to the address Open in Accela
    // already had, or, for another record, one that details_inventory.json lists.
    const own = x => was.some(y => y.endsWith(" Open in Accela") && x.startsWith(y.slice(0, -"Open in Accela".length)) &&
      /^[A-Z]+-\d{4}-\d+$/.test(x.split(" ").pop()));
    if (what !== "contacts") left.filter(x => !own(x)).forEach(x => add("lost", "not expected: " + what, x));
  }
  return out;
}

module.exports = {readDetails, compareDetails};
