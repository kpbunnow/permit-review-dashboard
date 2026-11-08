// End-to-end tests of the report-ingest path: XML text -> parseReportXml ->
// permits -> permitCategories. Uses the synthetic fixture in tests/fixtures/
// and the small DOMParser stand-in in harness.js (Node has no DOMParser).
//
//   node --test tests/js/parse.test.js

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./harness");

const D = load();
const FIXTURE = fs.readFileSync(
  path.join(__dirname, "..", "fixtures", "sample_report.xml"), "utf8");

const wrap = (inner) =>
  '<Report xmlns="Permit_Active_Workflow"><Details_Collection>' + inner +
  "</Details_Collection></Report>";

test("fixture: counts, merge of duplicate RECORD_IDs, skipped rows", () => {
  const r = D.parseReportXml(FIXTURE, "The report");
  assert.equal(r.total, 6);                 // <Details> elements in the file
  assert.equal(r.skipped, 1);               // the row with no RECORD_ID
  assert.equal(r.permits.size, 4);          // TEST-2026-0004 appears twice
  assert.deepEqual([...r.permits.keys()],   // insertion order is file order
    ["TEST-2026-0001", "TEST-2026-0002", "TEST-2026-0003", "TEST-2026-0004"]);
});

test("fixture: fields come through, entities decoded, longest description wins", () => {
  const r = D.parseReportXml(FIXTURE, "The report");
  assert.equal(r.permits.get("TEST-2026-0002").description, "Garage & shed");
  assert.equal(r.permits.get("TEST-2026-0004").description,
    "a longer description of the same permit");
  assert.equal(r.permits.get("TEST-2026-0001").balance_due, "125.50");
});

test("fixture: each permit lands in the expected category", () => {
  const r = D.parseReportXml(FIXTURE, "The report");
  // Spread: arrays from the vm sandbox have a different Array prototype.
  const cats = (id) => [...D.permitCategories(r.permits.get(id))];
  assert.deepEqual(cats("TEST-2026-0001"), ["In Line For Initial Review"]);
  assert.deepEqual(cats("TEST-2026-0002"), ["Needs Review"]);
  assert.deepEqual(cats("TEST-2026-0003"),
    ["Revisions Needed", "Approved – Awaiting Other Review"]);
  assert.deepEqual(cats("TEST-2026-0004"),
    ["Approved – Awaiting Other Review", "Needs Review"]);
});

test("a UTF-8 BOM before the XML is tolerated", () => {
  const r = D.parseReportXml("﻿" + FIXTURE, "The report");
  assert.equal(r.permits.size, 4);
});

test("single-quoted attributes and numeric entities parse", () => {
  const r = D.parseReportXml(
    wrap("<Details RECORD_ID='X-1' DESCRIPTION='A &#38; B &#x26; C' />"), "The report");
  assert.equal(r.permits.get("X-1").description, "A & B & C");
});

test("error: empty and whitespace-only responses", () => {
  assert.throws(() => D.parseReportXml("", "The report"), /came back empty/);
  assert.throws(() => D.parseReportXml("  \n ", "The report"), /came back empty/);
  assert.throws(() => D.parseReportXml(null, "That file"), /That file came back empty/);
});

test("error: an HTML sign-in / error page is recognised as such", () => {
  const page = "<!DOCTYPE html><html><body>Sign in</body></html>";
  assert.throws(() => D.parseReportXml(page, "The report"),
    /looks like a web page, not report data/);
});

test("error: malformed XML is reported as unreadable, with a snippet", () => {
  for (const bad of [
    wrap("<Details RECORD_ID='X-1'>"),                    // unclosed element
    '<Report xmlns="Permit_Active_Workflow"><Details></Report>', // mismatched
    "this is just text",                                  // no XML at all
    "<Report><Details RECORD_ID='1' /></Report> <<junk",  // stray "<"
  ]) {
    assert.throws(() => D.parseReportXml(bad, "The report"),
      /Could not read the report as XML/, bad);
  }
});

test("recognized empty report is a success; arbitrary empty XML is rejected", () => {
  assert.equal(D.parseReportXml('<Report xmlns="Permit_Active_Workflow"/>').permits.size, 0);
  assert.throws(
    () => D.parseReportXml('<Report/>', "The report"),
    /contains no permit records/);
  assert.throws(() => D.parseReportXml('<Report xmlns="DifferentReport"><Details RECORD_ID="X"/></Report>'), /different report/);
  assert.throws(() => D.parseReportXml(wrap('<Details DESCRIPTION="missing columns"/>')), /RECORD_ID is missing/);
});

test("the source label is used in messages", () => {
  assert.throws(() => D.parseReportXml("", "That file"), /^Error: That file came back empty/);
});
