"use strict";
// Refactoring plan R4 (7.11): work a refresh used to repeat is now done once.
// Each reuse must give exactly the answer of the full calculation it replaces.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {load} = require("./harness");

const fixture = name => fs.readFileSync(path.join(__dirname, "..", "fixtures", name), "utf8");
function allSources(d){
  const permits = d.parseReportXml(fixture("sample_report.xml"), "The report").permits;
  d.mergeHistoricRows(permits, d.parseHistoricXml(fixture("historic_report.xml")));
  d.mergeLandUseRows(permits, d.parseLandUseXml(fixture("land_use_report.xml")));
  d.mergeIssuedRows(permits, d.parseIssuedXml(fixture("issued_report.xml")));
  d.mergeIntakeRows(permits, d.parseIntakeXml(fixture("intake_report.xml")));
  return permits;
}

test("Memoized day counts equal the full calculation over two years of pairs, both counting modes", () => {
  const d = load();
  const saved = d.CONFIG.COUNT_BUSINESS_DAYS;
  try {
    for (const business of [true, false]) {
      d.CONFIG.COUNT_BUSINESS_DAYS = business;
      const today = new Date(2026, 11, 28);   // after Christmas, New Year's Eve ahead
      for (let back = -10; back < 730; back++) {
        // Times of day vary: the count is by calendar day.
        const date = new Date(2026, 11, 28 - back, (back * 7) % 24, back % 60);
        const first = d.daysBetween(date, today), again = d.daysBetween(date, today);
        assert.equal(first, d.daysBetweenUncached(date, today), (business ? "business " : "calendar ") + date);
        assert.equal(again, first, "the remembered answer is the same");
      }
    }
    d.CONFIG.COUNT_BUSINESS_DAYS = true;
    const t = new Date(2026, 6, 6), day = new Date(2026, 6, 1);
    const business = d.daysBetween(day, t);
    d.CONFIG.COUNT_BUSINESS_DAYS = false;
    assert.notEqual(d.daysBetween(day, t), business, "switching the counting mode is never answered from the other mode");
    assert.equal(d.daysBetween(null, t), null);
  } finally { d.CONFIG.COUNT_BUSINESS_DAYS = saved; }
});

test("The snapshot's membership index equals asking every view about every record", () => {
  const d = load();
  const permits = allSources(d);
  const records = Array.from(permits.values());
  const now = new Date();
  const selected = d.selectViewRecords(records, now);
  const index = d.viewMembershipIndex(selected.selections);
  d.STATE.viewSelections = selected.selections;
  d.STATE.viewSelectionUniverse = new Set(records);
  d.STATE.viewMembership = null;
  // The full calculation: every selector view asked in turn (the 7.10 path).
  const full = new Map(records.map(p => [p, d.recordViewMembership(p)]));
  let listed = 0;
  for (const p of records) {
    assert.equal(index.get(p) || "", full.get(p), p.record_id);
    if (full.get(p)) listed++;
  }
  assert.ok(listed > 0, "some fixture records belong to selector views");
  d.STATE.viewMembership = index;
  for (const p of records) assert.equal(d.recordViewMembership(p), full.get(p), "the snapshot answers from its index");
  const outsider = d.makePermit("BLDRES-2099-00999");
  assert.equal(d.recordViewMembership(outsider), d.REVIEW_TYPES.filter(v => v.selector && v.selector !== "review" &&
    d.selectorAllowsRecord(outsider, v)).map(v => v.id).join(" "), "a record outside the snapshot is asked in full");
});

test("A record's search text is built once per snapshot and equals the full build", () => {
  const d = load();
  const permits = allSources(d);
  d.STATE.byId = permits;
  d.STATE.recordFacts = new Map();
  for (const p of permits.values()) {
    const once = d.recordSearchText(p);
    assert.equal(once, d.buildSearchBlob(p, Object.values(p.contacts), Object.values(p.designers)), p.record_id);
    assert.equal(d.recordSearchText(p), once);
    assert.equal(d.recordFacts(p).search, once, "kept with the record's facts");
  }
});
