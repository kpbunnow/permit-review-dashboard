"use strict";
// IWF-A (7.37): does every fact on an Issued permit belong to that permit?
//
// The scale benchmark (tools/perf_baseline.cjs) and the smoke fixtures check
// totals: 2 contacts per permit, n summaries. A refresh that gave permit A the
// contacts or inspection summary of permit B would keep every total, every
// chip and every row count, and pass. This module builds the three Issued
// answers (summary, contacts, inspection summary) with markers that are
// unique per permit, works out from those inputs what each permit must show,
// reads the same facts back from the page's permits, and lists every
// difference by permit and field.
//
// Two neighbouring permits can be made "twins": the same address and the same
// contact names, but different record numbers, emails, phones and inspection
// summaries. Twins are where a join on a display value instead of the record
// number would go wrong without changing a count. `swap` exchanges their
// companion rows (counts unchanged), so a test can show that the check fails
// for the intended reason and passes again once the rows are restored.
//
// Synthetic values only: example.com, 555-01xx, record numbers in 2099.
// Used by tests/js/issued-ownership.test.js, tools/perf_baseline.cjs and
// tools/smoke/issuance.cjs (pageFacts runs inside the browser, so it refers
// to nothing outside itself).

// The fixed day every answer is built around (local date, 09:00): queues,
// ages and "N months ago" read the same on every run.
const BASE_DAY = [2026, 10, 16];
function dayIso(back){
  return new Date(Date.UTC(BASE_DAY[0], BASE_DAY[1], BASE_DAY[2] - back)).toISOString().slice(0, 10);
}
const pad = (n, w) => String(n).padStart(w, '0');
const xmlAttr = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// One permit's inputs. `r` is its row number; `twinOf` copies another row's
// address and contact names (only), so the pair differs in everything that
// identifies a permit.
function permitSpec(r, twinOf){
  const look = twinOf === undefined ? r : twinOf;
  const done = r % 5, pending = r % 3 ? 0 : 1, age = (r * 37) % 1097;
  return {
    r, id: 'ISD-2099-' + pad(r, 6),
    address: (100 + look) + ' Example Ave', description: 'Ownership permit ' + r,
    staff: 'Example Inspector ' + r, issued: dayIso(age),
    accela: ['99OWN', '00000', pad(r % 100000, 5)],
    contacts: [
      {Kind: 'professional', SortOrder: 0, ContactType: 'Contractor', Business: 'Example Builder ' + look, Name: 'Pat Example ' + look,
        Phone: '60855501' + pad(r % 100, 2), Email: 'pro' + r + '@example.com'},
      {Kind: 'contact', SortOrder: 1, ContactType: 'Owner', Business: '', Name: 'Sam Test ' + look,
        Phone: '60855501' + pad((r + 37) % 100, 2), Email: 'own' + r + '@example.com'},
      {Kind: 'application', SortOrder: 2, ContactType: 'Applicant', Business: '', Name: 'Lee Placeholder ' + look,
        Phone: '60855501' + pad((r + 71) % 100, 2), Email: 'app' + r + '@example.com'}
    ],
    insp: {
      done, pending,
      nextDate: pending ? dayIso(-(3 + r % 20)) : '',
      lastId: done ? 'OWN-INSP-' + r : '',
      lastDate: done ? dayIso(Math.min(age, r % 90)) : '',
      lastType: done ? 'Example Check ' + r : '',
      lastResult: done ? (r % 4 ? 'Approved' : 'Failed') : ''
    }
  };
}

// The permits of one answer. options: twins [[a, b], ...] (row numbers; b
// takes a's address and names), remove [row numbers], add (extra rows after n).
function ownershipPermits(n, options){
  const o = options || {}, twin = new Map((o.twins || []).map(([a, b]) => [b, a]));
  const gone = new Set(o.remove || []), out = [];
  for (let r = 0; r < n + (o.add || 0); r++) if (!gone.has(r)) out.push(permitSpec(r, twin.get(r)));
  return out;
}

// Whose companion rows each permit's rows are written under. swap [[idA, idB]]
// exchanges two permits' rows; drop removes a permit's rows from that answer.
function rowOwner(specs, swap){
  const owner = new Map(specs.map(s => [s.id, s.id]));
  (swap || []).forEach(([a, b]) => { owner.set(a, b); owner.set(b, a); });
  return owner;
}

function issuedXml(specs){
  const parts = ['<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'];
  for (const s of specs)
    parts.push('<Details RecordID="' + s.id + '" IssuedDate="' + s.issued + 'T09:00:00" Status="Issued" RecordGroup="Permitting" RecordType="Building"' +
      ' RecordSubType="Residential" Address="' + xmlAttr(s.address) + '" Description="' + xmlAttr(s.description) + '" Balance="0.00"' +
      ' AssignedStaff="' + xmlAttr(s.staff) + '" AccelaID1="' + s.accela[0] + '" AccelaID2="' + s.accela[1] + '" AccelaID3="' + s.accela[2] + '" />');
  parts.push('</Details_Collection></Issued></Report>');
  return parts.join('');
}

// options: swap [[idA, idB]], drop [ids]
function contactsXml(specs, options){
  const o = options || {}, owner = rowOwner(specs, o.swap), drop = new Set(o.drop || []);
  const parts = ['<Report xmlns="DashboardIssuedContacts" Name="DashboardIssuedContacts" DashboardSource="database"><Contacts><Details_Collection>'];
  for (const s of specs) {
    if (drop.has(s.id)) continue;
    for (const c of s.contacts)
      parts.push('<Details RecordID="' + owner.get(s.id) + '"' + Object.keys(c).map(k => ' ' + k + '="' + xmlAttr(c[k]) + '"').join('') + ' />');
  }
  parts.push('</Details_Collection></Contacts></Report>');
  return parts.join('');
}

function inspectionsXml(specs, options){
  const o = options || {}, owner = rowOwner(specs, o.swap), drop = new Set(o.drop || []);
  const parts = ['<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections" DashboardSource="database"><Inspections><Details_Collection>'];
  for (const s of specs) {
    if (drop.has(s.id)) continue;
    const i = s.insp;
    parts.push('<Details RecordID="' + owner.get(s.id) + '" InspectionsDone="' + i.done + '" InspectionsPending="' + i.pending + '"' +
      (i.nextDate ? ' NextInspectionDate="' + i.nextDate + 'T09:00:00"' : '') +
      (i.done ? ' LastInspectionId="' + i.lastId + '" LastInspectionDate="' + i.lastDate + 'T09:00:00" LastInspectionType="' + xmlAttr(i.lastType) +
        '" LastInspectionResult="' + i.lastResult + '"' : '') + ' />');
  }
  parts.push('</Details_Collection></Inspections></Report>');
  return parts.join('');
}

const UNKNOWN = {known: false, lastId: '', lastDate: '', lastType: '', lastResult: '', nextDate: ''};

// What each permit must show, worked out from the inputs alone (never from
// the page). options.drop: {contacts: [ids], inspections: [ids]}: the permit
// has no row in that answer, so it shows no contact, and its inspections are
// unknown (never "nothing scheduled").
function ownershipExpect(specs, options){
  const drop = (options && options.drop) || {};
  const noContacts = new Set(drop.contacts || []), noInsp = new Set(drop.inspections || []);
  const emails = (s, kinds) => noContacts.has(s.id) ? [] : s.contacts.filter(c => kinds.includes(c.Kind)).map(c => c.Email.toLowerCase()).sort();
  const want = new Map();
  for (const s of specs) {
    want.set(s.id, Object.assign({
      address: s.address, staff: s.staff,
      contacts: emails(s, ['professional', 'contact']).join(' '),
      designers: emails(s, ['application']).join(' ')
    }, noInsp.has(s.id) ? UNKNOWN : {known: true, lastId: s.insp.lastId, lastDate: s.insp.lastDate,
      lastType: s.insp.lastType, lastResult: s.insp.lastResult, nextDate: s.insp.nextDate}));
  }
  return want;
}

// The same facts read from the page's permits (a Map or an array). Runs in
// Node (the harness) and in the browser (passed as source text), so it uses
// nothing outside itself. Emails stand for contacts: they are the unique
// marker, and the names are deliberately shared by twins.
function pageFacts(permits){
  const day = d => d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : '';
  const mails = bucket => Object.keys(bucket || {}).map(k => String(bucket[k][2] || '').toLowerCase()).filter(Boolean).sort().join(' ');
  const out = [];
  const list = permits && typeof permits.values === 'function' && !Array.isArray(permits) ? Array.from(permits.values()) : permits;
  list.forEach(p => {
    if (!p || !p.has_isd || !p.isd_item) return;
    const i = p.isd_item.insp || {};
    out.push([p.record_id, {
      address: p.address || '', staff: p.isd_item.reviewer || '',
      contacts: mails(p.contacts), designers: mails(p.designers),
      known: !!i.known, lastId: i.known ? i.lastId || '' : '', lastDate: i.known ? day(i.lastDate) : '',
      lastType: i.known ? i.lastType || '' : '', lastResult: i.known ? i.lastResult || '' : '', // The earliest date as reported; before TRIAL-34-P the page called it nextDate.
      nextDate: i.known ? day(i.firstDate || i.nextDate) : ''
    }]);
  });
  return out;
}

// Every difference between what was expected and what the page holds:
// [{id, field, want, got}], with field "permit" for one missing or extra.
function ownershipDiff(want, got){
  const have = new Map(got), out = [];
  want.forEach((w, id) => {
    const g = have.get(id);
    if (!g) { out.push({id, field: 'permit', want: 'listed', got: 'missing'}); return; }
    Object.keys(w).forEach(k => { if (w[k] !== g[k]) out.push({id, field: k, want: w[k], got: g[k]}); });
  });
  have.forEach((g, id) => { if (!want.has(id)) out.push({id, field: 'permit', want: 'absent', got: 'listed'}); });
  return out;
}

module.exports = {BASE_DAY, dayIso, permitSpec, ownershipPermits, issuedXml, contactsXml, inspectionsXml, ownershipExpect, pageFacts, ownershipDiff};
