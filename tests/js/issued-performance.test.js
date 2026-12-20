"use strict";
// IPERF (7.33): the Issued permits speed work reuses results it used to make
// again. Each reuse must give exactly the full calculation's answer, and must
// be made again when anything it was made from changes. The page-side parts
// (rows kept on a refresh, rows outside the page) are checked in the browser:
// tools/smoke/sources.cjs and tools/perf_baseline.cjs issued.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {load} = require("./harness");

const fixture = name => fs.readFileSync(path.join(__dirname, "..", "fixtures", name), "utf8");
function issued(d){
  const permits = new Map();
  d.mergeIssuedRows(permits, d.parseIssuedXml(fixture("issued_report.xml")));
  return permits;
}
const queueViews = d => d.REVIEW_TYPES.filter(v => v.regroup);

test("A view's regrouped tasks equal the full regrouping, and are made again when the record, tasks or day change", () => {
  const d = load();
  d.STATE.today = new Date(2026, 10, 16);
  const permits = issued(d), views = queueViews(d);
  assert.ok(views.length >= 6, "the Issued queues regroup their tasks");
  let compared = 0;
  for (const p of permits.values()) {
    const tasks = d.reviewTasks(p, "isd");
    if (!tasks.length) continue;
    for (const v of views) {
      const first = d.viewTasks(v, p, tasks);
      assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(d.regroupTasks(v, p, tasks))), v.id + " " + p.record_id);
      assert.equal(d.viewTasks(v, p, tasks), first, "the same inputs reuse the answer");
      compared++;
    }
    const v = views[0], kept = d.viewTasks(v, p, tasks);
    // Another record object for the same permit (a new snapshot).
    const copy = Object.assign({}, p);
    assert.notEqual(d.viewTasks(v, copy, tasks), kept, "a new record object is regrouped again");
    // A new task list (a new snapshot's tasks).
    assert.notEqual(d.viewTasks(v, p, tasks.slice()), kept, "a new task list is regrouped again");
    // A new day: the age-based queues can move a task.
    const saved = d.STATE.today;
    d.STATE.today = new Date(2026, 10, 17);
    const later = d.viewTasks(v, p, tasks);
    assert.notEqual(later, kept, "a new day is regrouped again");
    assert.deepEqual(JSON.parse(JSON.stringify(later)), JSON.parse(JSON.stringify(d.regroupTasks(v, p, tasks))));
    d.STATE.today = saved;
  }
  assert.ok(compared > 0, "the fixture has issued tasks to compare");
});

test("Regrouping copies every own field and never changes the task it copies", () => {
  const d = load();
  d.STATE.today = new Date(2026, 10, 16);
  const view = {id: "x", regroup: () => ["new-cat", "new-sub"]};
  const task = {id: "t1", cat: "old", sub: "o", label: "Final", status: "Scheduled", date: new Date(2026, 1, 2)};
  const [copy] = d.regroupTasks(view, {record_id: "BLDNCC-2099-00001"}, [task]);
  assert.deepEqual(Object.keys(copy).sort(), Object.keys(task).sort());
  assert.equal(copy.cat, "new-cat"); assert.equal(copy.sub, "new-sub");
  assert.equal(copy.date, task.date); assert.equal(copy.label, "Final");
  assert.equal(task.cat, "old", "the shared task is untouched");
  // A view without a regroup rule returns the record's own list.
  const tasks = [task];
  assert.equal(d.viewTasks({id: "plain"}, {}, tasks), tasks);
});

test("A search split once matches exactly as the search text itself", () => {
  const d = load();
  const texts = ["bldncc-2099-00001 100 example st pat example", "", "example inspector 7 last inspection 03/04/2099",
    "unicode \u00e9cole", "a  b"];
  const terms = ["", "example", "pat example", "example  st", "zz9", "inspector 7", "03/04", "\u00e9cole", "b a", "a b c"];
  for (const text of texts) for (const term of terms)
    assert.equal(d.textHasWords(text, d.searchWords(term)), d.textHasTerm(text, term), JSON.stringify([text, term]));
  assert.equal(d.textHasWords(null, []), true);
  assert.equal(d.textHasWords(undefined, ["x"]), false);
});

test("A contact added with its digits worked out beforehand is filed as without them", () => {
  const d = load();
  const rows = [
    ["PAT EXAMPLE (Applicant)", "(608) 555-0101", "pat@example.com"],
    ["Pat Example (Owner)", "608-555-0101", "PAT@example.com"],
    ["Sam Test", "555-0102", ""],
    ["SAM TEST (Contractor)", "5550102", ""],
    ["", "", "lee@example.com"],
    ["Alex Sample", "", ""]
  ];
  const plain = {}, given = {};
  rows.forEach(r => d.addContact(plain, r[0], r[1], r[2]));
  rows.forEach(r => d.addContact(given, r[0], r[1], r[2], d.phoneDigits(r[1])));
  assert.deepEqual(given, plain);
  assert.ok(Object.keys(plain).length < rows.length, "the same person is merged");
});

test("A placeholder's fingerprint changes with any change to its HTML", () => {
  const d = load();
  const html = '<div class="rec rec-shell" data-record-id="BLDNCC-2099-00001" data-cat="ok" data-age="12"></div>';
  assert.equal(d.shellPrint(html), d.shellPrint(html.slice()));
  const seen = new Set([d.shellPrint(html)]);
  // Every one-character change, and the same text moved about.
  for (let i = 0; i < html.length; i++) {
    const changed = html.slice(0, i) + (html[i] === "1" ? "2" : "1") + html.slice(i + 1);
    const print = d.shellPrint(changed);
    assert.ok(!seen.has(print), "a change at " + i + " has its own fingerprint");
    seen.add(print);
  }
  assert.notEqual(d.shellPrint(html.replace('data-age="12"', 'data-age="21"')), d.shellPrint(html));
  assert.notEqual(d.shellPrint(html + " "), d.shellPrint(html));
  assert.notEqual(d.shellPrint(""), d.shellPrint(" "));
});

test("Merging the same contacts answer again gives exactly a first merge's contacts, also where an earlier source filed some", () => {
  const fresh = () => { const d = load(); return {d, permits: issued(d)}; };
  const contactsOf = permits => Array.from(permits.values()).map(p => [p.record_id, p.contacts, p.designers, p.contact_labels || null]);
  const first = fresh(), rows = first.d.parseIssuedContactsXml(fixture("issued_contacts.xml"));
  assert.ok(rows.length > 0);
  first.d.mergeIssuedContactRows(first.permits, rows);
  const want = JSON.stringify(contactsOf(first.permits));
  assert.ok(contactsOf(first.permits).some(c => Object.keys(c[1]).length), "the fixture files contacts");
  // The same answer, merged again into a new snapshot's permits (a Refresh of another source).
  const again = issued(first.d);
  first.d.mergeIssuedContactRows(again, rows);
  assert.equal(JSON.stringify(contactsOf(again)), want);
  for (const [id, p] of again) assert.notEqual(p.contacts, first.permits.get(id).contacts, "each snapshot has its own lists");
  // A permit an earlier source already gave a contact is merged row by row.
  const third = issued(first.d), id = contactsOf(first.permits).find(c => Object.keys(c[1]).length)[0];
  first.d.addContact(third.get(id).contacts, "Lee Placeholder", "608-555-0199", "lee@example.com");
  const control = fresh();
  control.d.addContact(control.permits.get(id).contacts, "Lee Placeholder", "608-555-0199", "lee@example.com");
  first.d.mergeIssuedContactRows(third, rows);
  control.d.mergeIssuedContactRows(control.permits, control.d.parseIssuedContactsXml(fixture("issued_contacts.xml")));
  assert.equal(JSON.stringify(contactsOf(third)), JSON.stringify(contactsOf(control.permits)));
  // A different answer is merged in full.
  const fourth = issued(first.d), fewer = rows.slice(1);
  fewer.kindSkipped = rows.kindSkipped;
  first.d.mergeIssuedContactRows(fourth, fewer);
  const control2 = fresh();
  control2.d.mergeIssuedContactRows(control2.permits, fewer);
  assert.equal(JSON.stringify(contactsOf(fourth)), JSON.stringify(contactsOf(control2.permits)));
});

test("A list track's task copy has exactly the task's own fields and values, for every list track", () => {
  const d = load();
  d.STATE.today = new Date(2026, 10, 16);
  const permits = Array.from(issued(d).values());
  // Every list-track literal reviewTasks makes, whatever the track.
  const lists = Object.keys(d.REVIEW_TRACKS).filter(k => d.REVIEW_TRACKS[k].taskList);
  assert.ok(lists.includes("isd"));
  let checked = 0;
  for (const p of permits) for (const track of lists) for (const t of d.reviewTasks(p, track)) {
    const copy = d.copyListTask(t);
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(t).sort(), track);
    for (const k of Object.keys(t)) assert.equal(copy[k], t[k], track + " " + k);
    checked++;
  }
  // The literal itself, read from the source: no field there is missing from the copy.
  const src = fs.readFileSync(path.join(__dirname, "..", "..", "src", "js", "35-review-tasks.js"), "utf8");
  const literal = /return \{ assignment: owner[\s\S]*?\};\n/.exec(src)[0];
  const fields = Array.from(literal.matchAll(/(?:\{|,)\s*([a-zA-Z]+):/g), m => m[1]);
  assert.ok(fields.length > 20);
  const fake = Object.fromEntries(fields.map(f => [f, "x"]));
  assert.deepEqual(Object.keys(d.copyListTask(fake)).sort(), fields.slice().sort());
  assert.ok(checked > 0);
});

test("Contact rows are put in SortOrder order exactly as a stable sort on it would", () => {
  const d = load();
  const orders = ["1", "2", "", "x", "9", "3", "-1", "0", "2.5", "10", null, undefined, "1e3", " 2 "];
  const rows = [];
  for (let i = 0; i < 3000; i++) rows.push({SortOrder: orders[(i * 7) % orders.length], i});
  const want = rows.slice().sort((a, b) => (Number(a.SortOrder) || 9) - (Number(b.SortOrder) || 9));
  assert.deepEqual(Array.from(d.contactRowsInOrder(rows), r => r.i), want.map(r => r.i));
  // One very large group (more rows than a call can take as arguments).
  const many = Array.from({length: 200000}, (_, i) => ({SortOrder: "1", i}));
  const out = d.contactRowsInOrder(many);
  assert.equal(out.length, many.length);
  assert.equal(out[199999].i, 199999);
});
