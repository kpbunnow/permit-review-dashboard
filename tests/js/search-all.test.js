"use strict";
// IWF-D (7.39): the opt-in "All Views" search. Pure parts here; the panel,
// the view buttons, Reset and the not-loaded views are checked in the
// browser ("Search all views" in tools/smoke/filters.cjs). Synthetic data.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {load} = require("./harness");

const fixture = name => fs.readFileSync(path.join(__dirname, "..", "fixtures", name), "utf8");
const plain = v => JSON.parse(JSON.stringify(v));
const P = (id, extra) => Object.assign({record_id: id, address: id + " Example St", description: "Synthetic"}, extra);

test("Only records with every word and in at least one view are listed, in row order, up to the limit", () => {
  const d = load();
  const rows = ["A", "B", "C", "D", "E"].map((id, i) => ({row: {id}, permit: P(id), text: (i % 2 ? "deck example " : "porch example ") + id.toLowerCase()}));
  rows.push({row: {id: "X"}, permit: null, text: "porch example x"});            // a row with no record
  const views = {A: ["v1"], B: ["v1"], C: [], D: ["v2", "v3"], E: ["v1"]};
  const viewsFor = r => views[r.id] || [];
  const all = d.searchAllMatches(rows, ["example"], 10, viewsFor);
  assert.equal(all.total, 4, "C is in no view, X has no record");
  assert.deepEqual(plain(all.listed.map(m => m.permit.record_id)), ["A", "B", "D", "E"]);
  assert.deepEqual(plain(all.listed[2].views), ["v2", "v3"]);
  const porch = d.searchAllMatches(rows, ["porch", "e"], 10, viewsFor);
  assert.deepEqual(plain(porch.listed.map(m => m.permit.record_id)), ["A", "E"], "every word, anywhere in the text");
  assert.deepEqual(plain(d.searchAllMatches(rows, ["porch", "deck"], 10, viewsFor).listed), [], "a record needs all the words");
  const capped = d.searchAllMatches(rows, ["example"], 2, viewsFor);
  assert.equal(capped.total, 4); assert.equal(capped.listed.length, 2);
  assert.deepEqual(plain(d.searchAllMatches(rows, [], 10, viewsFor)), {total: 0, listed: []}, "no words, no answer");
});

test("A record whose only task has no name is found, in the queue that lists it (TRIAL-118)", () => {
  const d = load(), lu = d.REVIEW_TYPES.find(v => v.id === "lu"), permits = new Map();
  d.mergeLandUseRows(permits, [{RecordId: "LNDUSE-2099-1", Task: "", IsActive: "Y", IsComplete: "N"},
    {RecordId: "LNDUSE-2099-2", Task: "", IsActive: "Y", IsComplete: "N", RecordStatus: "Closed"}]);
  d.STATE.tasks = new Map();
  const found = id => plain(d.searchAllViewsFor({}, permits.get(id), [lu]).map(v => v.id));
  assert.deepEqual(found("LNDUSE-2099-1"), ["lu"]);
  assert.deepEqual(found("LNDUSE-2099-2"), [], "a closed record is in no view");
});

test("The panel names every view a record is in, escapes what it shows and says what was not searched", () => {
  const d = load();
  const issued = d.REVIEW_TYPES.find(v => !v.queueOf && v.loadOnOpen && d.REVIEW_TYPES.some(q => q.queueOf === v.id));
  const queue = d.REVIEW_TYPES.find(v => v.queueOf === issued.id);
  const plan = d.REVIEW_TYPES[0];
  assert.equal(d.searchAllViewName(queue), issued.label + " \u203A " + queue.label);
  const result = {total: 3, listed: [{permit: P("BLD-2099-0001", {address: "1 <b>Example</b> St"}), views: [plan, queue]}]};
  const html = d.searchAllHtml("example", result, {ready: [plan], missing: [{view: issued, why: "not loaded"}, {view: queue, why: "loading"}]});
  assert.match(html, /Showing the first 1 of 3 records in any view with every word of \u201Cexample\u201D/);
  assert.match(html, /1 &lt;b&gt;Example&lt;\/b&gt; St/);
  assert.doesNotMatch(html, /<b>Example/);
  assert.match(html, new RegExp('class="sa-open" data-view="' + plan.id + '" data-record-id="BLD-2099-0001"'));
  assert.match(html, new RegExp('data-view="' + queue.id + '"'));
  assert.match(html, /Not searched: [^<]*\(not loaded\)[^<]*\(loading\)/);
  assert.match(html, /id="searchAllLoad"/, "a view that is only not loaded can be loaded");
  const loadingOnly = d.searchAllHtml("example", result, {ready: [plan], missing: [{view: queue, why: "loading"}]});
  assert.doesNotMatch(loadingOnly, /searchAllLoad/, "nothing to load while it is already loading");
  assert.match(d.searchAllHtml("", {total: 0, listed: []}, {ready: [], missing: []}), /Type in the search box/);
  assert.match(d.searchAllHtml("zz9", {total: 0, listed: []}, {ready: [plan], missing: []}), /No loaded record in any view has every word of \u201Czz9\u201D/);
  assert.match(d.searchAllHtml("x", {total: 1, listed: result.listed.slice(0, 1)}, {ready: [plan], missing: []}), /^<p class="sa-summary" id="searchAllSummary">1 record in any view/);
});

test("A view is searched only once its report has a copy, and an Online Permits view only while its scope is verified", () => {
  const d = load();
  const issued = d.REVIEW_TYPES.find(v => (v.report || "main") !== "main" && v.loadOnOpen);
  const online = d.REVIEW_TYPES.find(v => v.online);
  const reports = {main: {at: new Date()}};
  d.STATE.onlineBlocked = false;
  let scope = d.searchAllScope(reports);
  assert.ok(scope.ready.includes(d.REVIEW_TYPES[0]));
  assert.ok(scope.missing.some(m => m.view === issued && m.why === "not loaded"));
  reports[issued.report] = {loading: true};
  assert.ok(d.searchAllScope(reports).missing.some(m => m.view === issued && m.why === "loading"));
  reports[issued.report] = {loading: false, message: "The server answered 404"};
  assert.ok(d.searchAllScope(reports).missing.some(m => m.view === issued && m.why === "could not be loaded"));
  reports[issued.report] = {at: new Date()};
  assert.ok(d.searchAllScope(reports).ready.includes(issued));
  // Sign/Letter is searched, and the records a failed report would add are named (7.73).
  const sign = d.REVIEW_TYPES.find(v => v.id === "sign"), one = {main: {at: new Date()}, tasks: {ok: true, at: new Date()}, issuance: {message: "HTTP 503"}};
  scope = d.searchAllScope(one);
  assert.ok(scope.ready.includes(sign));
  assert.match(d.searchAllHtml("x", {total: 0, listed: []}, {ready: [], missing: scope.missing.filter(m => m.view === sign)}),
    /Not searched: Sign\/Letter, sign permits at issuance \(could not be loaded\)\./);
  one.issuance = {ok: true, at: new Date()};
  assert.ok(!d.searchAllScope(one).missing.some(m => m.view === sign));
  if (online) {
    reports[online.report || "main"] = {at: new Date()};
    d.STATE.onlineBlocked = true;
    assert.ok(d.searchAllScope(reports).missing.some(m => m.view === online && m.why === "unverified"));
  }
});

test("A record's views are the views whose own test admits it with no other filter", () => {
  const d = load();
  d.STATE.today = new Date(2026, 11, 9);
  const permits = d.parseReportXml(fixture("sample_report.xml"), "The report").permits;
  d.mergeHistoricRows(permits, d.parseHistoricXml(fixture("historic_report.xml")));
  d.mergeIssuedRows(permits, d.parseIssuedXml(fixture("issued_report.xml")));
  d.STATE.byId = permits;
  d.STATE.tasks = new Map();
  const views = d.REVIEW_TYPES;
  let checked = 0;
  for (const p of permits.values()) {
    const tasks = {};
    for (const tr of Object.keys(d.REVIEW_TRACKS)) tasks[tr] = d.reviewTasks(p, tr);
    d.STATE.tasks.set(p.record_id, tasks);
    const row = d.permitMembershipRow(p);
    const got = plain(d.searchAllViewsFor(row, p, views).map(v => v.id));
    const want = plain(views.filter(v => d.permitInReviewType(p, v.id) && d.viewRecordOpen(v, p) && tasks[v.track].length).map(v => v.id));
    assert.ok(Array.isArray(got));
    assert.deepEqual(got, want, p.record_id);
    if (got.length) checked++;
  }
  assert.ok(checked > 5, "the fixtures put records in views");
});
