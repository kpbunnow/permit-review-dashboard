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
