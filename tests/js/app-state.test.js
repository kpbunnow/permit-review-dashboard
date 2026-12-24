"use strict";
// Refactoring plan R3 (7.10): what a row's age, date, stage and sort order
// rest on comes from the record, by record identity, not from the row's HTML.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {load} = require("./harness");

const fixture = name => fs.readFileSync(path.join(__dirname, "..", "fixtures", name), "utf8");

// Every synthetic source merged into one snapshot, as renderAll would hold it.
function allSources(d){
  const permits = d.parseReportXml(fixture("sample_report.xml"), "The report").permits;
  d.mergeHistoricRows(permits, d.parseHistoricXml(fixture("historic_report.xml")));
  d.mergeLandUseRows(permits, d.parseLandUseXml(fixture("land_use_report.xml")));
  d.mergeIssuedRows(permits, d.parseIssuedXml(fixture("issued_report.xml")));
  d.mergeIntakeRows(permits, d.parseIntakeXml(fixture("intake_report.xml")));
  d.STATE.byId = permits;
  d.STATE.lineTasks = new Map();
  d.STATE.recordFacts = new Map();
  return Array.from(permits.values());
}

// A row as the list holds it: the attributes renderOneRecord writes.
function rowFor(d, p){
  const attrs = {};
  const text = d.recordDataAttrs(p, d.recordFilterState(p), d.recordAgeState(p), null);
  for (const m of text.matchAll(/ ([a-z0-9-]+)="([^"]*)"/g)) attrs[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return {getAttribute: n => (n in attrs ? attrs[n] : null), hasAttribute: n => n in attrs};
}

// The 7.09 clock, which rebuilt the dates from a row's data attributes. Kept
// here only as the reference the record clock must agree with.
function attributeClock(d, r, rt){
  let intakeDays = parseInt(r.getAttribute("data-intake-days") || "", 10);
  let intakeTxt = r.getAttribute("data-intake-txt") || "";
  const trk = d.trackFor(rt);
  if (r.hasAttribute("data-" + trk + "-startdays")) {
    intakeDays = parseInt(r.getAttribute("data-" + trk + "-startdays") || "", 10);
    intakeTxt = r.getAttribute("data-" + trk + "-starttxt") || "";
  }
  const start = d.reviewTypeDef(rt).startLabel || "intake";
  let tDays = r.getAttribute("data-" + trk + "-days");
  let tStxt = r.getAttribute("data-" + trk + "-stxt") || "";
  let tWait = r.getAttribute("data-" + trk + "-waiting") === "1";
  let cat = r.getAttribute("data-" + trk + "-cat") || "", sub = r.getAttribute("data-" + trk + "-sub") || "";
  const p = d.STATE.byId.get(r.getAttribute("data-record-id"));
  const line = d.clockTask(p, trk);
  if (line) { tWait = d.countFromIntake(line.status) || !line.date; tDays = line.days; tStxt = d.fmtDate(line.date); cat = line.cat; sub = line.sub; }
  if (!tWait && tDays !== "" && tDays !== null) return {days: parseInt(tDays, 10), date: tStxt, label: "Since status " + tStxt, cat, sub};
  const days = isNaN(intakeDays) ? null : intakeDays;
  if (r.hasAttribute("data-task-start")) return {days, date: intakeTxt, label: "Since earliest task date " + intakeTxt, cat, sub};
  return {days, date: intakeTxt, label: "Since " + start + " " + intakeTxt, cat, sub};
}
const shape = c => JSON.stringify({days: c.days, date: c.date, label: c.label, cat: c.cat || "", sub: c.sub || ""});

test("The record clock agrees with the 7.09 attribute clock for every fixture record in every view", () => {
  const d = load();
  const permits = allSources(d);
  let compared = 0;
  for (const rt of d.reviewTypeIds()) {
    for (const p of permits) {
      const row = rowFor(d, p);
      assert.equal(shape(d.recordClock(p, rt)), shape(attributeClock(d, row, rt)), p.record_id + " in " + rt);
      assert.equal(shape(d.rowClock(row, rt)), shape(d.recordClock(p, rt)), "rowClock is the record's clock, found by identity");
      compared++;
    }
  }
  assert.ok(compared > 100, "compared " + compared);
});

test("A filter-selected task moves the record clock the same way", () => {
  const d = load();
  const permits = allSources(d);
  let moved = 0;
  for (const p of permits) {
    for (const track of Object.keys(d.REVIEW_TRACKS)) {
      const tasks = d.tasksFor(p, track), def = d.defaultTask(p, track);
      const other = def && tasks.find(t => t.id !== def.id);
      if (!other) continue;
      const rt = d.reviewTypeIds().find(id => d.trackFor(id) === track);
      const unpicked = shape(d.recordClock(p, rt));   // fills the snapshot's clock cache
      d.noteSelectedTask(p, track, other);
      const clock = d.recordClock(p, rt);
      assert.equal(shape(clock), shape(attributeClock(d, rowFor(d, p), rt)));
      assert.equal(clock.cat, other.cat || "", "the age limits follow the selected task's stage");
      d.noteSelectedTask(p, track, null);
      assert.equal(shape(d.recordClock(p, rt)), unpicked, "clearing the pick returns the default clock");
      moved++;
    }
  }
  assert.ok(moved > 0, "the fixtures hold records with more than one open task");
});

test("A row's facts are calculated once per snapshot and never reused for a replaced record", () => {
  const d = load();
  const permits = allSources(d);
  const p = permits[0];
  const first = d.recordFacts(p);
  assert.equal(d.recordFacts(p), first, "the same snapshot reuses its facts");
  const copy = Object.assign(d.makePermit(p.record_id), p);
  assert.notEqual(d.recordFacts(copy), first, "an object outside the snapshot is calculated fresh");
  assert.equal(d.STATE.recordFacts.get(p.record_id), first, "and it is not cached in the snapshot's place");
  d.STATE.byId.set(p.record_id, copy);
  assert.notEqual(d.recordFacts(copy), first, "a refreshed record never reads its predecessor's facts");
});

test("A missing record has no age, so it cannot inherit another record's clock", () => {
  const d = load();
  allSources(d);
  const clock = d.recordClock(null, "plan");
  assert.equal(clock.days, null);
  assert.equal(clock.date, "");
  const ghost = {getAttribute: n => (n === "data-record-id" ? "BLDRES-2099-99999" : "5"), hasAttribute: () => true};
  assert.equal(d.rowClock(ghost, "plan").days, null, "attributes alone no longer decide an age");
  assert.equal(d.rowAge("BLDRES-2099-99999"), null);
});

// Business values stay off page elements (R3). Only display memos, which say
// what was last drawn on that element, may be stored as element properties.
test("Page elements carry no business values as properties", () => {
  const src = path.join(__dirname, "..", "..", "src", "js");
  const allowed = new Set(["_datesKey", "_layoutTrack", "_highlightKey", "_searchOpened", "_scopedWired",
    "_flashTimer", "_flashRestore", "_flashName", "_fileModule", "_fileEmailMode"]);
  const found = [];
  for (const name of fs.readdirSync(src).filter(n => n.endsWith(".js"))) {
    const text = fs.readFileSync(path.join(src, name), "utf8");
    for (const m of text.matchAll(/[A-Za-z_$][\w$]*\.(_[A-Za-z]\w*)\s*=(?!=)/g)) {
      if (!allowed.has(m[1])) found.push(name + ": " + m[0]);
    }
  }
  assert.deepEqual(found, [], "keep record and task values in STATE, keyed by record identity");
});
