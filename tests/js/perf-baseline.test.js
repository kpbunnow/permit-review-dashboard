"use strict";
// The performance baseline (tools/perf_baseline.cjs, refactoring plan R1/R7)
// is only comparable while its synthetic workloads keep the documented sizes.
const test = require("node:test");
const assert = require("node:assert/strict");
const {benchmarkVersion, landUseXml, bodiesFor, median, p95} = require("../../tools/perf_baseline.cjs");
const scale = require("../../tools/scale_audit.cjs");

const count = (xml, re) => (xml.match(re) || []).length;

test("Site Plan workload has one parent per record and exactly the subtasks asked for", () => {
  const xml = landUseXml(40, 500);
  assert.equal(count(xml, /Det_RowSource="Other Active Task"/g), 40);
  assert.equal(count(xml, /Det_RowSource="LM Agency Verification Subtask"/g), 500);
  assert.equal(new Set(xml.match(/Det_RecordId="[^"]+"/g)).size, 40);
  assert.doesNotMatch(xml, /cityofmadison|BLD[A-Z]{3}-20[0-8]/);
});

test("Issued inspection summaries total two completed inspections per permit", () => {
  const xml = scale.issuedInspectionsXml(1000);
  const done = (xml.match(/InspectionsDone="(\d+)"/g) || []).reduce((n, m) => n + +m.match(/\d+/)[0], 0);
  assert.equal(count(xml, /<Details /g), 1000);
  assert.equal(done, 2000);
});

test("Workload sizes stay as documented", () => {
  const {sizes} = bodiesFor("main", "<html></html>");
  assert.equal(sizes.main, 2000);
  assert.equal(sizes.tasks, 4000);
  assert.equal(sizes.issued, 0);
});

test("Median and nearest-rank p95", () => {
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([1, 2, 3, 4]), 3);
  assert.equal(p95([1, 2, 3, 4, 5]), 5);
  assert.equal(p95(Array.from({length: 100}, (_, i) => i + 1)), 95);
});

test("An external benchmark does not inherit the current server version", () => {
  assert.match(benchmarkVersion({}), /^\d+\.\d+$/);
  assert.equal(benchmarkVersion({BASELINE_HTML: "old.html"}), "external");
  assert.equal(benchmarkVersion({BASELINE_HTML: "old.html", BASELINE_VERSION: "7.32"}), "7.32");
});

// IWF-A (7.37): the benchmark's per-permit expectations agree with what the
// page's own merge makes of the generated answers, and a swap of two
// permits' contact rows (BASELINE_MUTATE=swap) is caught by them alone.
test("The Issued benchmark's per-permit facts match the merge, and a contact swap is caught", () => {
  const {issuedExpect, swapContacts} = require("../../tools/perf_baseline.cjs");
  const own = require("../../tools/issued_ownership.cjs");
  const {load} = require("./harness");
  const n = 620, D = load({document: {readyState: "loading", addEventListener(){}, querySelector(){ return {value: "plan"}; }}});
  D.STATE.today = new Date();
  const merge = contacts => {
    D.REPORT_SOURCES.issued.snapshot = D.parseIssuedXml(scale.issuedXml(n));
    D.REPORT_SOURCES.issuedContacts.snapshot = D.parseIssuedContactsXml(contacts);
    D.REPORT_SOURCES.issuedInspections.snapshot = D.parseIssuedInspectionsXml(scale.issuedInspectionsXml(n));
    return own.pageFacts(D.combineReports().permits);
  };
  const want = issuedExpect(n, new Date()).facts;
  assert.deepEqual(own.ownershipDiff(want, merge(scale.issuedContactsXml(n))), []);
  const wrong = own.ownershipDiff(want, merge(swapContacts(scale.issuedContactsXml(n))));
  assert.deepEqual(Array.from(new Set(wrong.map(d => d.id))).sort(), ["ISD-2025-000001", "ISD-2025-000002"]);
});
