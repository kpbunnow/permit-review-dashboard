// The Review Type registry (src/js/15-review-types.js): the table every view
// is defined by. These checks keep each entry complete and consistent, so a
// new view added to the table cannot half-work.
//
//   node --test tests/js/review-types.test.js

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./harness");

const D = load();
const row = (flags) => ({ getAttribute: (name) => (flags[name.replace(/^data-/, "")] ? "1" : "0") });

test("every view is complete: unique id and label, known tracks, membership rules", () => {
  const ids = new Set(), labels = new Set();
  for (const v of D.REVIEW_TYPES) {
    assert.match(v.id, /^[a-z]+$/, "id " + v.id);
    assert.ok(!ids.has(v.id), "duplicate id " + v.id); ids.add(v.id);
    assert.ok(v.label && !labels.has(v.label), "label " + v.label); labels.add(v.label);
    assert.ok(D.REVIEW_TRACKS[v.track], v.id + ": unknown track " + v.track);
    assert.ok(v.alt === null || D.REVIEW_TRACKS[v.alt], v.id + ": unknown alt " + v.alt);
    assert.notEqual(v.alt, v.track, v.id + ": alt must differ from track");
    assert.ok(Array.isArray(v.requires) && v.requires.length > 0, v.id + ": requires");
    assert.ok(Array.isArray(v.excludes), v.id + ": excludes");
    assert.ok(v.approvedLabel, v.id + ": approvedLabel");
    // Every view must be able to send at least one email template.
    assert.ok(D.defaultTemplate(v.id), v.id + ": no usable email template for its scope");
  }
});

test("every track is complete", () => {
  for (const [name, t] of Object.entries(D.REVIEW_TRACKS)) {
    assert.ok(t.name && t.otherName, name);
    assert.ok(t.others.length > 0, name);
    for (const o of t.others) assert.ok(D.REVIEW_TRACKS[o] && o !== name, name + " -> " + o);
  }
});

test("the views, their order and labels are what staff see", () => {
  assert.deepEqual(Array.from(D.reviewTypeIds()), ["plan", "zon", "sign", "hist"]);
  assert.deepEqual(Array.from(D.REVIEW_TYPES, v => v.label), ["Building Code", "Zoning", "Sign", "Historic"]);
  assert.equal(D.reviewTypeDef("nonsense").id, "plan");          // unknown: the first view
  assert.equal(D.trackFor("sign"), "zon");
});

test("membership matches the rules it replaced, for every combination of row flags", () => {
  // The hand-written tests apply() and inReviewType() used before the table.
  const old = {
    plan: f => f.hasplan,
    zon:  f => f.haszon && !f.sign,
    sign: f => f.sign && f.haszon,
    hist: f => f.hashist,
  };
  const names = ["hasplan", "haszon", "sign", "hashist"];
  for (let bits = 0; bits < 16; bits++) {
    const f = {};
    names.forEach((n, i) => { f[n] = !!(bits & (1 << i)); });
    for (const rt of Object.keys(old)) {
      assert.equal(D.inReviewType(row(f), rt), !!old[rt](f), rt + " " + JSON.stringify(f));
    }
  }
});

test("each view names 'approved, awaiting other review' as it did before", () => {
  const done = "Approved – Awaiting Other Review";
  assert.equal(D.categoryLabel(done, "plan"), "Approved – Zoning Review Due");
  assert.equal(D.categoryLabel(done, "zon"), "Approved – Building Review Due");
  assert.equal(D.categoryLabel(done, "sign"), "Approved – Building Review Due");
  assert.equal(D.categoryLabel(done, "hist"), "Approved");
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
