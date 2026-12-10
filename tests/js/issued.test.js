"use strict";
// Roadmap S1 (6.10, trial): the issued-permit summary. Records, not reviews:
// one item per permit, cards by how recently it was issued, a type filter
// from the source's own metadata. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const XML = fs.readFileSync(path.join(__dirname, '../fixtures/issued_report.xml'), 'utf8');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 9);
  return D;
}
function merged(D) {
  const permits = new Map(), rows = D.parseIssuedXml(XML);
  const result = D.mergeIssuedRows(permits, rows);
  D.STATE.permits = Array.from(permits.values());
  return {permits, rows, result};
}

test('parses the summary and keeps only Permitting/Building and Permitting/Zoning rows', () => {
  const D = domain(), {permits, rows, result} = merged(D);
  assert.equal(rows.length, 4);
  assert.equal(rows.scopeSkipped, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {rows: 4, skipped: 1});
  assert.equal(permits.has('FIRE-2099-00104'), false);
  assert.throws(() => D.parseIssuedXml(XML.replace('IssuedDate="2026-12-07T10:15:00" ', '')), /unexpected layout/);
  assert.throws(() => D.parseIssuedXml('<Report xmlns="Other" Name="Other"/>'), /not the dashboard's issued-permit summary/);
});

test('each permit is a record with one issued item and an issued fact, never a review', () => {
  const D = domain();
  D.REPORT_SOURCES.issued.snapshot = D.parseIssuedXml(XML);
  const p = D.combineReports().permits.get('BLD-2099-00101');
  assert.equal(p.address, '100 EXAMPLE ST');
  assert.equal(D.recordLifecycle(p).state, 'issued');
  assert.equal(D.recordListed(p), false);
  assert.deepEqual(Array.from(D.selectRecords('issued', [p]), r => r.record_id), ['BLD-2099-00101']);
  const items = Array.from(D.reviewTasks(p, 'isd'));
  assert.equal(items.length, 1);
  assert.equal(items[0].rev, '');
  assert.equal(items[0].status, 'Issued');
});

test('cards split the window by calendar days since issued; an unreadable date is Other', () => {
  const D = domain(), {permits} = merged(D);
  const cat = id => Array.from(D.reviewTasks(permits.get(id), 'isd'))[0].cat;
  assert.equal(cat('BLD-2099-00101'), 'Needs Review');                          // 2 days
  assert.equal(cat('BLD-2099-00102'), 'Revisions Needed');                      // 19 days
  assert.equal(cat('ZON-2099-00103'), 'Approved – Awaiting Other Review');  // 85 days
  assert.equal(cat('BLD-2099-00105'), 'Other');
  const view = D.reviewTypeDef('issued');
  assert.equal(view.categoryNames['Needs Review'], 'Issued in the last 7 days');
  assert.equal(view.categoryNames['Revisions Needed'], 'Issued 8–30 days ago');
  assert.equal(view.categoryNames['Approved – Awaiting Other Review'], 'Issued 31–90 days ago');
  // Nobody's work queue: every card is finished work, not a review to pick up.
  for (const id of ['BLD-2099-00101', 'BLD-2099-00102']) {
    const t = Array.from(D.reviewTasks(permits.get(id), 'isd'))[0];
    assert.equal(D.taskMatchesQueue(t, 'unassigned', ''), false);
  }
});

test('a balance left on an issued permit shows on the card and in Full details', () => {
  const D = domain(), {permits} = merged(D);
  const owing = Array.from(D.reviewTasks(permits.get('BLD-2099-00102'), 'isd'))[0];
  assert.equal(owing.comments, 'Balance due $125.50');
  assert.equal(Array.from(D.reviewTasks(permits.get('BLD-2099-00101'), 'isd'))[0].comments, '');
  const html = D.issuedDetailHtml(permits.get('BLD-2099-00102'));
  assert.match(html, /Building \/ Commercial/);
  assert.doesNotMatch(html, /\bNA\b/);
  assert.match(html, /\$125\.50/);
  assert.match(D.issuedDetailHtml(permits.get('BLD-2099-00105')), /Credit \$10\.00/);
  assert.match(D.detailSectionsHtml(permits.get('BLD-2099-00101')), /data-section="issued"/);
});


test('record view metrics and details do not invent review ownership and initial loading is isolated',()=>{
 const D=domain(),{permits}=merged(D),p=permits.get('BLD-2099-00101');
 assert.deepEqual(Array.from(D.reportsInSection('bcr','issued')),['issued','issuedContacts']);  // 6.33: its contacts come with it
 const html=D.drawerHtml(p,'issued');assert.doesNotMatch(html,/Not Yet Assigned/);
 // 6.36: Inspections lead (beside the contacts), Issued facts last; no Reviews or team block.
 assert.doesNotMatch(html,/>Reviews<|Next action and team|Reported team reviews/);
 assert.ok(html.indexOf('data-section="inspections"')>0&&html.indexOf('data-section="inspections"')<html.indexOf('Contacts and email')&&html.indexOf('Contacts and email')<html.indexOf('data-section="issued"'));
 const metrics=D.metricsHtml(D.collectMetrics('isd'),'isd');
 assert.match(metrics,/Each record appears once/);assert.doesNotMatch(metrics,/needs review|review done|holding these|Who is working/i);
 assert.doesNotMatch(D.drawerHtml(p,'issued'),/<dt>Assigned to<\/dt>/);
});


test('issued details qualify downloaded and retained answers instead of claiming live data',()=>{
 const D=domain(),{permits}=merged(D),p=permits.get('BLD-2099-00101'),at=new Date();
 D.STATE.reports={issued:{source:'file',at,ok:true}};
 assert.match(D.issuedDetailHtml(p),/Downloaded file/);assert.doesNotMatch(D.issuedDetailHtml(p),/from live Accela/);
 D.STATE.reports.issued={source:'server',via:'database',freshness:'live',at,ok:false,stale:true};
 assert.match(D.issuedDetailHtml(p),/Refresh failed/);assert.doesNotMatch(D.issuedDetailHtml(p),/from live Accela/);
 D.STATE.reports.issued.ok=true;D.STATE.reports.issued.stale=false;
 assert.match(D.issuedDetailHtml(p),/live data/);
});

// ---- 6.33: contacts and completed inspections ------------------------------

const CONTACTS = fs.readFileSync(path.join(__dirname, '../fixtures/issued_contacts.xml'), 'utf8');

test('6.33: issued permits get their professionals and contacts, once each, without adding permits', () => {
  const D = domain();
  D.REPORT_SOURCES.issued.snapshot = D.parseIssuedXml(XML);
  D.REPORT_SOURCES.issuedContacts.snapshot = D.parseIssuedContactsXml(CONTACTS);
  assert.equal(D.REPORT_SOURCES.issuedContacts.snapshot.kindSkipped, 1);       // an unknown kind is left out
  const data = D.combineReports();
  assert.equal(data.permits.has('ZZZ-2099-00999'), false);                       // never adds a permit
  assert.equal(data.total, 4);                                                    // contact rows are not list rows
  const p = data.permits.get('BLD-2099-00101');
  // The same person as professional and applicant is shown once (the professional).
  assert.deepEqual(Object.values(p.contacts).map(c => c[0]),
    ['Example Builders LLC · Pat Example (Contractor)', 'Robin Sample (Owner)']);
  assert.deepEqual(Object.values(p.designers).map(c => [c[0], c[2]]), [['Lee Placeholder', 'lee@example.com']]);
  assert.equal(p.contact_labels.contacts, 'Professionals and contacts');
  const panel = D.renderContactPanel(p, Object.values(p.contacts), Object.values(p.designers));
  assert.match(panel, /Professionals and contacts[\s\S]*Example Builders LLC · Pat Example \(Contractor\)[\s\S]*Application contact[\s\S]*Lee Placeholder/);
  assert.match(D.renderOneRecord(p, 'issued'), /Contact \(3\)/);
  const q = data.permits.get('BLD-2099-00102');
  assert.deepEqual(Object.values(q.contacts).map(c => c[0]), ['Sample Electric (Electrician)']);
  assert.throws(() => D.parseIssuedContactsXml(CONTACTS.replace('SortOrder="1"', '')), /unexpected layout/);
  assert.throws(() => D.parseIssuedContactsXml('<Report xmlns="Other" Name="Other"/>'), /issued-permit contacts/);
});

test('6.33: a permit a review view also lists keeps its Contractor / Designer headings', () => {
  const D = domain();
  const permits = new Map();
  D.mergeIssuedRows(permits, D.parseIssuedXml(XML));
  const p = permits.get('BLD-2099-00101');
  p.has_plan = true;
  D.mergeIssuedContactRows(permits, D.parseIssuedContactsXml(CONTACTS));
  assert.equal(p.contact_labels, undefined);
  assert.ok(Object.keys(p.contacts).length);
});

test('6.33: the contacts load with the Issued permits view only', () => {
  const D = domain();
  assert.deepEqual(Array.from(D.reportCompanions('issued')), ['issuedContacts']);
  assert.equal(D.reportsInSection('bcr').indexOf('issuedContacts'), -1);
  assert.equal(D.REPORT_SOURCES.issuedContacts.records, false);
});

function insp(o) {
  return Object.assign({RecordID: 'BLD-2099-00101', InspectionId: '1', ResultType: 'APPROVED', InspectionType: 'Example Footing',
    InspectionDate: '2026-10-22T00:00:00', Inspector: 'Pat Inspector', Result: 'Approved', ResultComment: 'Looks good'}, o);
}

test('6.33: completed inspections show newest first with date, type, inspector, result and comment', () => {
  const D = domain(), {permits} = merged(D), p = permits.get('BLD-2099-00101');
  const rows = [
    insp({InspectionId: '5', InspectionDate: '2026-09-01T00:00:00', Result: 'No Access', ResultType: 'DENIED', ResultComment: 'Gate locked\nCall first'}),
    insp({InspectionId: '9'}),
    insp({InspectionId: '7', InspectionDate: '2026-10-22T00:00:00', Result: 'Partial Approval', InspectionType: 'Example Framing', Inspector: '', ResultComment: ''}),
    insp({RecordID: 'BLD-2099-00102', InspectionId: '3'})
  ];
  const html = D.inspectionsHtml(p, {rows});
  assert.deepEqual(Array.from(html.matchAll(/data-inspection="(\d+)"/g), m => m[1]), ['9', '7', '5']);   // another permit's row never shows
  assert.match(html, /<th scope="col">Date<\/th><th scope="col">Inspection<\/th><th scope="col">Inspector<\/th><th scope="col">Result<\/th><th scope="col">Result comment<\/th>/);
  assert.match(html, /10\/22\/2026/);
  assert.match(html, /<span class="st-pill st-ok">Approved<\/span>/);
  assert.match(html, /<span class="st-pill st-ok">Partial Approval<\/span>/);           // the result type decides the tone
  assert.match(html, /<span class="st-pill st-warn">No Access<\/span>/);
  assert.match(html, /Gate locked\nCall first/);
  assert.equal(D.inspectionsHtml(p, {rows: []}), '<p class="rd-note">No completed inspections reported for this permit.</p>');
  assert.match(D.inspectionsHtml(p, {rows: [insp({Result: '<b>x</b>'})]}), /&lt;b&gt;x&lt;\/b&gt;/);
});

test('6.33: Inspections is a Full details section of issued permits only, asked for by permit number', () => {
  const D = domain(), {permits} = merged(D), p = permits.get('BLD-2099-00101');
  const s = D.DETAIL_SECTIONS.find(x => x.id === 'inspections');
  assert.equal(s.source, 'inspections');
  assert.equal(s.applies(p), true);
  assert.equal(s.applies(D.makePermit('BLD-2099-00999')), false);
  assert.equal(D.scopedQuery('inspections', s.params(p)), 'record=BLD-2099-00101');
  assert.equal(D.scopedUrl('inspections', s.params(p)), '/db/inspections.xml?record=BLD-2099-00101');
});

test('6.36: the Assigned to Staff is the Staff name, through the shared name matching', () => {
  const D = domain();
  const row = (id, who) => '<Details RecordID="' + id + '" IssuedDate="2026-12-08T00:00:00" RecordGroup="Permitting" RecordType="Building" Status="Issued"' + (who ? ' AssignedStaff="' + who + '"' : '') + '/>';
  const xml = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits"><Issued><Details_Collection>' +
    row('ISD-2099-0001', 'Robin Q Example') + row('ISD-2099-0002', 'Robin Example') + row('ISD-2099-0003', 'Robin Example') + row('ISD-2099-0004', '') +
    '</Details_Collection></Issued></Report>';
  const permits = new Map();
  D.mergeIssuedRows(permits, D.parseIssuedXml(xml));
  D.combineStaffNames(permits);
  const staff = id => D.taskStaff(D.reviewTasks(permits.get(id), 'isd')[0]);
  // One person, one spelling (the more frequent full spelling wins).
  assert.equal(staff('ISD-2099-0001'), 'Robin Example');
  assert.equal(staff('ISD-2099-0002'), 'Robin Example');
  assert.equal(staff('ISD-2099-0004'), '');
});

test('6.36: Days on an issued permit is calendar days since it was issued', () => {
  const D = domain();   // today: Wednesday 2026-12-09
  const row = (id, date) => '<Details RecordID="' + id + '" IssuedDate="' + date + '" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>';
  const xml = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits"><Issued><Details_Collection>' +
    row('ISD-2099-0011', '2026-12-09T08:00:00') + row('ISD-2099-0012', '2026-12-05T08:00:00') + row('ISD-2099-0013', '2026-11-25T08:00:00') +
    '</Details_Collection></Issued></Report>';
  const permits = new Map();
  D.mergeIssuedRows(permits, D.parseIssuedXml(xml));
  const days = id => D.reviewTasks(permits.get(id), 'isd')[0].days;
  assert.equal(days('ISD-2099-0011'), 0);
  assert.equal(days('ISD-2099-0012'), 4);    // a Saturday: weekend days count
  assert.equal(days('ISD-2099-0013'), 14);   // across Thanksgiving: holidays count
});
