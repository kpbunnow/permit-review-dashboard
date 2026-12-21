"use strict";
// IWF-A (7.37): every fact an Issued permit shows belongs to that permit,
// after any sequence of refreshes. Totals are not enough: two permits can
// exchange their contacts or inspection summaries without changing a single
// count. tools/issued_ownership.cjs builds the three answers with markers
// unique per permit and works out each permit's facts from the inputs alone;
// these tests compare them with what the merge produced. The browser half
// (rows, Full details, the 5,000-row boundary, late replies) is the
// "IWF-A" scenario in tools/smoke/issuance.cjs. Synthetic data only.
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./harness");
const own = require("../../tools/issued_ownership.cjs");

function domain(){
  const D = load({document: {readyState: "loading", addEventListener(){}, querySelector(){ return {value: "plan"}; }}});
  D.STATE.today = new Date(own.BASE_DAY[0], own.BASE_DAY[1], own.BASE_DAY[2]);
  return D;
}
// One combine of the three answers, as the page does after a load or refresh.
function combine(D, specs, answers){
  const a = answers || {};
  D.REPORT_SOURCES.issued.snapshot = D.parseIssuedXml(own.issuedXml(specs));
  D.REPORT_SOURCES.issuedContacts.snapshot = a.contacts === null ? null : D.parseIssuedContactsXml(a.contacts || own.contactsXml(specs));
  D.REPORT_SOURCES.issuedInspections.snapshot = a.inspections === null ? null : D.parseIssuedInspectionsXml(a.inspections || own.inspectionsXml(specs));
  const data = D.combineReports();
  D.STATE.byId = data.permits;
  D.STATE.permits = Array.from(data.permits.values());
  return data;
}
const diff = (specs, data, opts) => own.ownershipDiff(own.ownershipExpect(specs, opts), own.pageFacts(data.permits));
const TWINS = [[40, 41]];
const A = "ISD-2099-000040", B = "ISD-2099-000041";

test("A clean merge gives each permit exactly its own contacts, staff and inspection summary", () => {
  const D = domain(), specs = own.ownershipPermits(120, {twins: TWINS});
  const data = combine(D, specs);
  assert.deepEqual(diff(specs, data), []);
  // The twins really are twins: same address and names, different markers.
  const a = data.permits.get(A), b = data.permits.get(B);
  assert.equal(a.address, b.address);
  assert.deepEqual(Object.values(a.contacts).map(c => c[0]), Object.values(b.contacts).map(c => c[0]));
  assert.notEqual(a.isd_item.insp.lastId || a.isd_item.insp.done, b.isd_item.insp.lastId || -1);
});

test("Swapping two twins' companion rows keeps every total but fails the ownership check, naming only the twins; restoring passes", () => {
  const D = domain(), specs = own.ownershipPermits(120, {twins: TWINS});
  const clean = combine(D, specs);
  const totals = data => ({rows: data.total, contacts: data.reports.issuedContacts.rows, insp: data.reports.issuedInspections.rows,
    missing: data.reports.issuedInspections.missingPermits || 0,
    people: Array.from(data.permits.values()).reduce((n, p) => n + Object.keys(p.contacts).length + Object.keys(p.designers).length, 0)});
  const before = totals(clean);
  const swapped = combine(D, specs, {contacts: own.contactsXml(specs, {swap: [[A, B]]}), inspections: own.inspectionsXml(specs, {swap: [[A, B]]})});
  assert.deepEqual(totals(swapped), before, "a swap changes no count, so a totals check cannot see it");
  const found = diff(specs, swapped);
  assert.ok(found.length > 0, "the ownership check sees the swap");
  assert.deepEqual(Array.from(new Set(found.map(d => d.id))).sort(), [A, B], "only the twins differ");
  const fields = new Set(found.map(d => d.field));
  for (const f of ["contacts", "designers", "lastType"]) assert.ok(fields.has(f), "the swap shows in " + f);
  assert.ok(!fields.has("address") && !fields.has("staff") && !fields.has("permit"), "the summary's own facts stay put");
  assert.ok(found.some(d => d.field === "contacts" && d.got.includes("pro41@example.com") && d.id === A), "A shows B's contractor");
  // Restored answers pass again.
  assert.deepEqual(diff(specs, combine(D, specs)), []);
});

test("A permit missing from a companion shows no contacts and an unknown inspection summary, never another permit's or 'nothing scheduled'", () => {
  const D = domain(), specs = own.ownershipPermits(60, {twins: TWINS});
  const data = combine(D, specs, {contacts: own.contactsXml(specs, {drop: [A]}), inspections: own.inspectionsXml(specs, {drop: [B]})});
  assert.deepEqual(diff(specs, data, {drop: {contacts: [A], inspections: [B]}}), []);
  const b = data.permits.get(B);
  assert.equal(b.isd_item.insp.known, false);
  assert.equal(data.reports.issuedInspections.missingPermits, 1);
  const facts = D.issuedInspectionFacts(b.isd_item, D.STATE.today);
  assert.doesNotMatch(JSON.stringify(facts), /Nothing scheduled|No inspection yet/i, "an unreported summary is unknown");
  // A companion that has not answered at all leaves every permit unknown.
  const none = combine(D, specs, {inspections: null});
  assert.deepEqual(diff(specs, none, {drop: {inspections: specs.map(s => s.id)}}), []);
});

test("Removed and added permits: nothing is carried from a removed permit, an added one gets only its own rows", () => {
  const D = domain();
  const first = own.ownershipPermits(80, {twins: TWINS});
  const contacts = own.contactsXml(first);
  combine(D, first, {contacts});
  // The next refresh removes the first twin and permit 79 and adds 5 new permits,
  // while the contacts answer is still the earlier one (a slower source): the
  // removed permits' rows must be ignored and the new permits have none yet.
  const next = own.ownershipPermits(80, {twins: TWINS, remove: [40, 79], add: 5});
  const data = combine(D, next, {contacts});
  const added = next.filter(s => s.r >= 80).map(s => s.id);
  assert.deepEqual(diff(next, data, {drop: {contacts: added}}), []);
  assert.equal(data.permits.has(A), false);
  assert.equal(data.permits.has("ISD-2099-000079"), false);
  // Once the contacts answer catches up every permit is whole again.
  assert.deepEqual(diff(next, combine(D, next)), []);
});

test("Warm re-merges (kept contacts, changed summary, swapped then restored rows) end exactly where a clean merge of the final answers does", () => {
  const D = domain(), specs = own.ownershipPermits(150, {twins: [[40, 41], [100, 101]]});
  const contacts = own.contactsXml(specs), inspections = own.inspectionsXml(specs);
  const steps = [
    {specs, contacts, inspections},
    // The summary refreshes (new objects); the contacts answer is the same rows object.
    {specs, contactsSame: true, inspections},
    {specs: own.ownershipPermits(150, {twins: [[40, 41], [100, 101]], remove: [100]}), contactsSame: true, inspections},
    {specs, contacts: own.contactsXml(specs, {swap: [[A, B]]}), inspections: own.inspectionsXml(specs, {swap: [[A, B]]})},
    {specs, contacts, inspections}
  ];
  let kept = null, data = null;
  for (const s of steps) {
    D.REPORT_SOURCES.issued.snapshot = D.parseIssuedXml(own.issuedXml(s.specs));
    if (!s.contactsSame) kept = D.parseIssuedContactsXml(s.contacts);
    D.REPORT_SOURCES.issuedContacts.snapshot = kept;
    D.REPORT_SOURCES.issuedInspections.snapshot = D.parseIssuedInspectionsXml(s.inspections);
    data = D.combineReports();
  }
  const warm = own.pageFacts(data.permits);
  const fresh = own.pageFacts(combine(domain(), specs).permits);
  assert.deepEqual(warm, fresh, "same permits, same order, same facts");
  assert.deepEqual(own.ownershipDiff(own.ownershipExpect(specs), warm), []);
});

test("The row, Full details, contact panel, email fields, Accela link and Copy list row of a twin all name that twin", () => {
  const D = domain(), specs = own.ownershipPermits(60, {twins: TWINS});
  const data = combine(D, specs);
  for (const [mine, other] of [[A, B], [B, A]]) {
    const p = data.permits.get(mine), r = mine === A ? 40 : 41, o = r === 40 ? 41 : 40;
    const row = D.renderOneRecord(p, "issued");
    assert.match(row, new RegExp('data-record-id="' + mine + '"'));
    assert.doesNotMatch(row, new RegExp(other));
    const drawer = D.drawerHtml(p, "issued");
    assert.match(drawer, new RegExp(mine));
    assert.doesNotMatch(drawer, new RegExp(other + "|pro" + o + "@|OWN-INSP-" + o + "\\b"));
    const panel = D.renderContactPanel(p, Object.values(p.contacts), Object.values(p.designers));
    for (const kind of ["pro", "own", "app"]) {
      assert.match(panel, new RegExp(kind + r + "@example\\.com"));
      assert.doesNotMatch(panel, new RegExp(kind + o + "@example\\.com"));
    }
    const fields = D.emailFields(p, "issued");
    assert.equal(fields.record, mine);
    const spec = specs.find(s => s.id === mine);
    assert.equal(fields.inspectionType, spec.insp.lastType || "[ENTER INSPECTION TYPE]");
    const link = D.accelaLinkFor(p).url;
    assert.match(link, new RegExp("ID3=" + spec.accela[2] + "&"));
    const el = {getAttribute: k => k === "data-record-id" ? mine : null, querySelector: () => null, querySelectorAll: () => [], classList: {contains: () => false}, dataset: {}};
    const copied = D.listCopyRow(el, "issued");
    assert.equal(copied[0], mine);
    assert.equal(copied[3], spec.staff);
  }
});
