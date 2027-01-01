// The Review Type registry (src/js/15-review-types.js): the table every view
// is defined by. These checks keep each entry complete and consistent, so a
// new view added to the table cannot half-work.
//
//   node --test tests/js/review-types.test.js

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./harness");
const { held } = require("./view-worlds");

const D = load();
const row = (flags) => ({ getAttribute: (name) => name === 'data-view-membership' ?
  (flags.hashist ? 'hist' : '') : (flags[name.replace(/^data-/, "")] ? "1" : "0") });

test("every view is complete: unique id and label, known tracks, membership rules", () => {
  const ids = new Set(), labels = new Set();
  for (const v of D.REVIEW_TYPES) {
    assert.match(v.id, /^[a-z]+$/, "id " + v.id);
    assert.ok(!ids.has(v.id), "duplicate id " + v.id); ids.add(v.id);
    assert.ok(v.label && !labels.has(v.label), "label " + v.label); labels.add(v.label);
    assert.ok(D.REVIEW_TRACKS[v.track], v.id + ": unknown track " + v.track);
    assert.ok(Array.isArray(v.requires) && v.requires.length > 0, v.id + ": requires");
    assert.ok(Array.isArray(v.excludes), v.id + ": excludes");
    assert.ok(v.approvedLabel, v.id + ": approvedLabel");
    // Every view must be able to send at least one email template.
    assert.ok(D.defaultTemplate(v.id), v.id + ": no usable email template for its scope");
  }
});

test("every track is complete", () => {
  for (const [name, t] of Object.entries(D.REVIEW_TRACKS)) {
    assert.ok(t.name, name);
    // A track that waits on others names them; one that stands alone (Land
    // Use) has none.
    if (t.others.length) assert.ok(t.otherName, name + ": otherName");
    for (const o of t.others) assert.ok(D.REVIEW_TRACKS[o] && o !== name, name + " -> " + o);
    // Fixed task fields, or a task list with its own categories.
    if (t.taskList) {
      assert.equal(typeof t.categorize, "function", name + ": categorize");
      assert.ok(t.present, name + ": present");
    } else {
      assert.ok(Array.isArray(t.tasks) && t.tasks.length > 0, name + ": tasks");
    }
  }
});

test("the views, their order and labels are what staff see", () => {
  assert.deepEqual(Array.from(D.reviewTypeIds()), ["plan", "zon", "sign", "hist", "issue", "intake", "needinfo", "intakeother", "issued", "needinsp", "nextinsp", "failinsp", "expiring", "renewal", "expired", "co", "lu"]);
  assert.deepEqual(Array.from(D.REVIEW_TYPES, v => v.label), ["Building Code", "Zoning", "Sign/Letter", "Historic", "Online Permits", "Intake", "Needs Information", "Intake Task Still Open", "Issued Permits", "Needs Inspection", "Needs Next Inspection", "Failed Inspection Needs Follow-Up", "About To Expire", "Need Renewal Or Final Inspection", "Expired Close Permit", "Certificate Of Occupancy", "Site Plan"]);
  assert.equal(D.reviewTypeDef("nonsense").id, "plan");          // unknown: the first view
  assert.equal(D.trackFor("sign"), "zon");
  assert.equal(D.trackFor("lu"), "lu");
});

test("sections: Building Code Review holds the building views, Site Plan Review its own", () => {
  assert.deepEqual(Array.from(D.SECTIONS, s => s.label), ["Building Code Review", "Site Plan Review"]);
  const ids = D.SECTIONS.map(s => s.id);
  for (const v of D.REVIEW_TYPES) assert.ok(ids.includes(v.section), v.id + ": section " + v.section);
  assert.deepEqual(Array.from(D.viewsInSection("bcr"), v => v.id), ["plan", "zon", "sign", "hist", "issue", "intake", "needinfo", "intakeother", "issued", "needinsp", "nextinsp", "failinsp", "expiring", "renewal", "expired", "co"]);
  assert.deepEqual(Array.from(D.viewsInSection("lu"), v => v.id), ["lu"]);
  assert.equal(D.sectionOf("hist"), "bcr");
  assert.equal(D.sectionOf("lu"), "lu");
  assert.deepEqual(Array.from(D.reportsInSection("bcr")), ["main", "historic", "issuance", "tasks"]);  // 6.10: Issued Permits loads only while open
  assert.deepEqual(Array.from(D.reportsInSection("bcr", "issued")), ["issued", "issuedContacts", "issuedInspections"]);  // Record-only startup does not load unrelated task lists
  assert.deepEqual(Array.from(D.reportsInSection("bcr", "failinsp")), ["issued", "issuedContacts", "issuedInspections"]);  // 6.38: the queues read the same report
  assert.deepEqual(Array.from(D.reportsInSection("bcr", "intake")), ["intake", "issuance", "main"]);  // 6.50: Online Intake loads its own source (6.51: and the issuance list its tab chip counts; 6.55: and main, which that count reads)
  assert.deepEqual(Array.from(D.reportsInSection("lu")), ["landuse", "siteApprovals"]);
});

test("membership honors track flags and the Historic selector, for every combination of row flags", () => {
  // The hand-written tests apply() and inReviewType() used before the table.
  const old = {
    plan: f => f.hasplan,
    zon:  f => f.haszon && !f.sign,
    sign: f => f.sign && f.haszon,
    hist: f => f.hashist, // fixture marks these as selected unfinished Historic records
  };
  const names = ["hasplan", "haszon", "sign", "hashist"];
  for (let bits = 0; bits < 16; bits++) {
    const f = {};
    names.forEach((n, i) => { f[n] = !!(bits & (1 << i)); });
    for (const rt of Object.keys(old)) {
      assert.equal(D.inReviewType(row(f), rt), !!old[rt](f), rt + " " + JSON.stringify(f));
    }
  }
  // Land Use lists only records with land use tasks, and a land-use-only
  // record is in none of the building views.
  assert.equal(D.inReviewType(row({haslu: true}), "lu"), true);
  assert.equal(D.inReviewType(row({hasplan: true}), "lu"), false);
  for (const rt of ["plan", "zon", "sign", "hist"]) assert.equal(D.inReviewType(row({haslu: true}), rt), false, rt);
});

test("approved card labels distinguish partial task completion", () => {
  const done = "Approved – Awaiting Other Review";
  assert.equal(D.categoryLabel(done, "plan"), "Approved – Zoning Review Due");
  assert.equal(D.categoryLabel(done, "zon"), "Approved – Building Review Due");
  // D-106: no sign permit has a Building Code review; the card is not shown.
  assert.equal(D.categoryLabel(done, "sign"), "Review Done");
  assert.ok(D.reviewTypeDef("sign").quietCategories.includes(done));
  assert.equal(D.categoryLabel(done, "hist"), "Has Approved Tasks");
  assert.equal(D.categoryLabel("Needs Review", "hist"), "Needs Review");   // others unchanged
});

test("email template scope follows the view, and scoped templates only reach their permits", () => {
  assert.equal(D.templateScopeFor("plan"), "main");
  assert.equal(D.templateScopeFor("sign"), "main");
  assert.equal(D.templateScopeFor("hist"), "hist");
  const histTmpl = D.EMAIL_TEMPLATES.find(t => t.scope === "hist");
  const mainTmpl = D.EMAIL_TEMPLATES.find(t => !t.scope);
  const p = D.makePermit("BLDRES-2026-1");
  assert.equal(D.templateOfferedFor(mainTmpl, p), true);
  assert.equal(D.templateOfferedFor(histTmpl, p), false);
  p.has_hist = true;
  assert.equal(D.templateOfferedFor(histTmpl, p), true);
});

test("saved filters accept exactly the views in the table", () => {
  for (const id of D.reviewTypeIds()) {
    assert.equal(D.normalizeSavedFilters({ rt: id }).rt, id);
  }
  assert.equal(D.normalizeSavedFilters({ rt: "retired-view" }), null);
});

// Refactoring plan R5 (7.12): a view is its declaration.
test("R5: every view's declaration is complete, typed and names only things that exist", () => {
  const problems = [];
  for (const v of D.REVIEW_TYPES) problems.push(...D.viewDeclarationProblems(v));
  assert.deepEqual(problems, []);
  for (const v of D.REVIEW_TYPES) {
    const d = D.viewDeclaration(v);
    assert.deepEqual(Object.keys(d), Array.from(D.VIEW_ASPECTS), v.id);
    assert.ok(d.sources.reads.length >= 1 && d.sources.reads[0] === (v.report || "main"), v.id + " reads its own report first");
    assert.ok(d.email.templateScope in D.TEMPLATE_SCOPES, v.id);
    assert.ok(Array.isArray(d.warnings.thresholds), v.id);
  }
  held("tests/js/review-types.test.js::R5: every view's declaration is complete", "source", Array.from(D.REVIEW_TYPES, (v) => v.id));
  // Every field the declaration contract knows belongs to one aspect.
  for (const [k, [aspect]] of Object.entries(D.VIEW_FIELDS)) assert.ok(D.VIEW_ASPECTS.includes(aspect), k);
});

test("R5: a misspelled, mistyped or dangling setting is refused", () => {
  const good = Object.assign({}, D.reviewTypeDef("hist"));
  assert.deepEqual(Array.from(D.viewDeclarationProblems(good)), []);
  const said = D.viewDeclarationProblems(Object.assign({}, good, {templateScop: "hist", loadOnOpen: "yes",
    track: "nope", section: "nowhere", report: "nothing", selector: "none", templateScope: "unknown", queueOf: "hist"})).join("\n");
  for (const w of [/templateScop is not a view field/, /loadOnOpen must be boolean/, /track nope/, /section nowhere/,
                   /report nothing/, /selector none/, /email scope unknown/, /queueOf hist is not a view/]) assert.match(said, w);
  const bare = {id: "x"};
  assert.match(D.viewDeclarationProblems(bare).join(), /label is missing/);
});

test("R5: shared code never tests which view is open; views declare what differs", () => {
  const fs = require("node:fs"), path = require("node:path");
  const dir = path.join(__dirname, "..", "..", "src", "js");
  // A view's own module may name its own view (Site Plan's banner).
  const own = {"56-land-use.js": ["lu"]};
  const ids = D.REVIEW_TYPES.map(v => v.id);
  const found = [];
  for (const file of fs.readdirSync(dir)) {
    if (file === "15-review-types.js") continue;
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    const re = /(reviewType\(\)|\brt|snap\.rt|f\.rt|view\.id|def\.id)\s*[!=]==?\s*"([a-z]+)"/g;
    let m;
    while ((m = re.exec(text))) {
      if (ids.includes(m[2]) && !(own[file] || []).includes(m[2])) found.push(file + ": " + m[0]);
    }
  }
  assert.deepEqual(found, []);
});

test("D-99: a view draws status cards only when its records can fall in two or more groups", () => {
  for (const view of D.REVIEW_TYPES) {
    // "Other" appears only while something is in it, so it is no second group.
    const cards = Array.from(D.CATEGORY_ORDER).filter(c => c !== "Other" && !(view.hideCategories || []).includes(c));
    // Issued Permits has its queues above the list, and no cards.
    if (view.id === "issued") assert.equal(cards.length, 0, view.id);
    else assert.notEqual(cards.length, 1, view.id + " repeats its own chip: " + cards);
  }
});
