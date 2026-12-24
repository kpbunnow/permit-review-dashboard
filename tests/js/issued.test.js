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
  // 6.38: split at 30 / 90 / 365 calendar days (three years since 6.43).
  assert.equal(cat('BLD-2099-00101'), 'Needs Review');                      // 2 days
  assert.equal(cat('BLD-2099-00102'), 'Needs Review');                      // 19 days
  assert.equal(cat('ZON-2099-00103'), 'Revisions Needed');                  // 85 days
  assert.equal(cat('BLD-2099-00105'), 'Other');
  const at = (days) => D.issuedCategory({date: new Date(2026, 11, 9 - days)})[0];
  assert.deepEqual([0, 30, 31, 90, 91, 365, 366, 1096].map(at),
    ['Needs Review', 'Needs Review', 'Revisions Needed', 'Revisions Needed',
     'Approved – Awaiting Other Review', 'Approved – Awaiting Other Review', 'Permit Ready To Issue', 'Permit Ready To Issue']);
  const view = D.reviewTypeDef('issued');
  assert.equal(view.categoryNames['Needs Review'], 'Issued in the last 30 days');
  assert.equal(view.categoryNames['Revisions Needed'], 'Issued 31–90 days ago');
  assert.equal(view.categoryNames['Approved – Awaiting Other Review'], 'Issued 91 days to a year ago');
  assert.equal(view.categoryNames['Permit Ready To Issue'], 'Issued over a year ago');
  // 6.46 (staff request): the age cards are hidden; the six queues are the
  // view's cards instead (queueCards). Only Other (unreadable date) can show.
  assert.deepEqual(Array.from(view.hideCategories), ['In Line For Initial Review', 'Needs Review',
    'Revisions Needed', 'Approved – Awaiting Other Review', 'Permit Ready To Issue']);
  assert.equal(view.queueCards, true);
  assert.equal(D.REVIEW_TYPES.filter(t => t.queueOf === 'issued').length, 6);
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
 assert.deepEqual(Array.from(D.reportsInSection('bcr','issued')),['issued','issuedContacts','issuedInspections']);  // 6.33: its contacts come with it (6.39: and the inspection summary)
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
  // The same person as professional and applicant is shown once, with both roles (D-36).
  assert.deepEqual(Object.values(p.contacts).map(c => c[0]),
    ['Example Builders LLC · Pat Example (Contractor, Applicant)', 'Robin Sample (Owner)']);
  assert.deepEqual(Object.values(p.designers).map(c => [c[0], c[2]]), [['Lee Placeholder', 'lee@example.com']]);
  assert.equal(p.contact_labels.contacts, 'Professionals and contacts');
  const panel = D.renderContactPanel(p, Object.values(p.contacts), Object.values(p.designers));
  assert.match(panel, /Professionals and contacts[\s\S]*Example Builders LLC · Pat Example \(Contractor, Applicant\)[\s\S]*Application contact[\s\S]*Lee Placeholder/);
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
  assert.deepEqual(Array.from(D.reportCompanions('issued')), ['issuedContacts', 'issuedInspections']);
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

// 6.38: the Issued permits queues (staff definitions, December 2026), read
// from the inspection summary each row carries. Today is 2026-12-09.
// 6.39: the inspection columns come from their own companion source
// (DATABASE_VIEWS "issued_inspections"); a row without them has no summary row.
const INSPECTION_COLUMNS = ['InspectionsDone', 'InspectionsPending', 'NextInspectionDate',
  'LastInspectionDate', 'LastInspectionType', 'LastInspectionResult', 'LastInspectionId'];
const attrs = (r, keep) => Object.entries(r).filter(([k]) => keep(k)).map(([k, v]) => k + '="' + v + '"').join(' ');
function summaryXml(rows) {
  return '<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections"><Inspections><Details_Collection>' +
    rows.filter(r => 'InspectionsDone' in r).map(r => '<Details RecordID="' + r.RecordID + '" ' +
      attrs(r, k => INSPECTION_COLUMNS.includes(k)) + ' />').join('') +
    '</Details_Collection></Inspections></Report>';
}

test('inspection summary retains database provenance for populated and empty answers', () => {
  const D = domain();
  for (const rows of [[], [{RecordID: 'BLD-2099-7202', InspectionsDone: '1', InspectionsPending: '0'}]]) {
    const xml = summaryXml(rows).replace('<Report ', '<Report DashboardSource="database" ');
    assert.equal(D.parseIssuedInspectionsXml(xml).via, 'database');
    assert.equal(D.parseIssuedInspectionsXml(summaryXml(rows)).via, '');
  }
});
function queueRows(D, rows) {
  const xml = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits"><Issued><Details_Collection>' +
    rows.map(r => '<Details RecordGroup="Permitting" RecordType="Building" Status="Issued" ' +
      attrs(r, k => !INSPECTION_COLUMNS.includes(k)) + ' />').join('') +
    '</Details_Collection></Issued></Report>';
  const permits = new Map();
  D.mergeIssuedRows(permits, D.parseIssuedXml(xml));
  D.mergeIssuedInspectionRows(permits, D.parseIssuedInspectionsXml(summaryXml(rows)));
  return Array.from(permits.values());
}
const NOW = new Date(2026, 11, 9, 15, 0);
const ids = (D, selector, list) => Array.from(D.selectRecords(selector, list, NOW), p => p.record_id);

test('Needs Inspection: issued more than 90 days ago with no completed inspection', () => {
  const D = domain();
  const list = queueRows(D, [
    {RecordID: 'BLD-2099-00201', IssuedDate: '2026-09-09T08:00:00', InspectionsDone: '0', InspectionsPending: '0'},  // 91 days
    {RecordID: 'BLD-2099-00202', IssuedDate: '2026-09-10T08:00:00', InspectionsDone: '0', InspectionsPending: '0'},  // 90 days: not yet
    {RecordID: 'BLD-2099-00203', IssuedDate: '2026-01-05T08:00:00', InspectionsDone: '2', InspectionsPending: '0',
     LastInspectionDate: '2026-11-30T10:00:00', LastInspectionResult: 'Approved'},
    {RecordID: 'BLD-2099-00204', IssuedDate: '2026-01-05T08:00:00'},  // no summary reported: never guessed as none
  ]);
  assert.deepEqual(ids(D, 'needinsp', list), ['BLD-2099-00201']);
  assert.equal(list[0].isd_item.comments, 'No completed inspections');
  assert.equal(list[3].isd_item.insp.known, false);
});

test('Needs Next Inspection: the last completed inspection is more than 45 days old', () => {
  const D = domain();
  const list = queueRows(D, [
    {RecordID: 'BLD-2099-00211', IssuedDate: '2026-03-01T08:00:00', InspectionsDone: '3', InspectionsPending: '0',
     LastInspectionDate: '2026-10-24T10:00:00', LastInspectionType: 'Framing', LastInspectionResult: 'Approved'},  // 46 days
    {RecordID: 'BLD-2099-00212', IssuedDate: '2026-03-01T08:00:00', InspectionsDone: '1', InspectionsPending: '0',
     LastInspectionDate: '2026-10-25T10:00:00', LastInspectionResult: 'Approved'},  // 45 days: not yet
    {RecordID: 'BLD-2099-00213', IssuedDate: '2026-03-01T08:00:00', InspectionsDone: '1', InspectionsPending: '1',
     NextInspectionDate: '2026-12-14T09:00:00', LastInspectionDate: '2026-06-01T10:00:00', LastInspectionResult: 'Partial'},
    {RecordID: 'BLD-2099-00214', IssuedDate: '2026-03-01T08:00:00', InspectionsDone: '0', InspectionsPending: '0'},
  ]);
  // A scheduled next inspection still lists the permit; its row says when.
  assert.deepEqual(ids(D, 'nextinsp', list), ['BLD-2099-00211', 'BLD-2099-00213']);
  assert.match(list[0].isd_item.comments, /^Last inspection .*2026 \(Approved, Framing\)$/);
  assert.match(list[2].isd_item.comments, /Next scheduled .*2026$/);
});

test('Failed Inspection Needs Follow-up: last result Failed over 30 days ago, nothing scheduled since', () => {
  const D = domain();
  const failed = (id, date, extra) => Object.assign({RecordID: id, IssuedDate: '2026-02-01T08:00:00', InspectionsDone: '2',
    InspectionsPending: '0', LastInspectionDate: date, LastInspectionResult: 'Failed'}, extra || {});
  const list = queueRows(D, [
    failed('BLD-2099-00221', '2026-11-08T10:00:00'),                          // 31 days
    failed('BLD-2099-00222', '2026-11-09T10:00:00'),                          // 30 days: not yet
    failed('BLD-2099-00223', '2026-10-01T10:00:00', {InspectionsPending: '1'}),   // re-inspection scheduled
    failed('BLD-2099-00224', '2026-10-01T10:00:00', {LastInspectionResult: 'Not Approved'}),
    failed('BLD-2099-00225', '2026-10-01T10:00:00', {LastInspectionResult: 'failed'}),
  ]);
  assert.deepEqual(ids(D, 'failinsp', list), ['BLD-2099-00221', 'BLD-2099-00224', 'BLD-2099-00225']);
});

test('About To Expire: issued 21 to 24 calendar months ago, both ends included', () => {
  const D = domain();
  const list = queueRows(D, [
    {RecordID: 'BLD-2099-00231', IssuedDate: '2025-03-09T08:00:00'},  // exactly 21 months
    {RecordID: 'BLD-2099-00232', IssuedDate: '2025-03-10T08:00:00'},  // a day short of 21 months
    {RecordID: 'BLD-2099-00233', IssuedDate: '2024-12-09T08:00:00'},  // exactly 24 months
    {RecordID: 'BLD-2099-00234', IssuedDate: '2024-12-08T08:00:00'},  // past 24 months
    {RecordID: 'BLD-2099-00235', IssuedDate: '2025-01-15T08:00:00'},  // about 23 months
    {RecordID: 'BLD-2099-00236', IssuedDate: '2025-06-01T08:00:00'},  // 18 months: not yet
  ]);
  assert.deepEqual(ids(D, 'expiring', list), ['BLD-2099-00231', 'BLD-2099-00233', 'BLD-2099-00235']);
  // A day the month lacks becomes its last day.
  assert.equal(D.issuedMonthsBefore(new Date(2026, 4, 31), 3).getDate(), 28);
  assert.equal(D.issuedMonthsBefore(new Date(2026, 1, 15), 24).getFullYear(), 2024);
});

test('Need Renewal Or Final Inspection: past 24 up to 28 months; Expired Close Permit: past 28, with no upper end', () => {
  const D = domain();
  const list = queueRows(D, [
    {RecordID: 'BLD-2099-00241', IssuedDate: '2024-12-09T08:00:00'},  // exactly 24 months: About To Expire
    {RecordID: 'BLD-2099-00242', IssuedDate: '2024-12-08T08:00:00'},  // a day past 24 months
    {RecordID: 'BLD-2099-00243', IssuedDate: '2024-08-09T08:00:00'},  // exactly 28 months
    {RecordID: 'BLD-2099-00244', IssuedDate: '2024-08-08T08:00:00'},  // a day past 28 months
    {RecordID: 'BLD-2099-00245', IssuedDate: '2023-12-09T08:00:00'},  // exactly 36 months
    {RecordID: 'BLD-2099-00246', IssuedDate: '2023-12-08T08:00:00'},  // past 36 months
    {RecordID: 'BLD-2099-00247', IssuedDate: '2024-03-01T08:00:00'},  // about 33 months
  ]);
  assert.deepEqual(ids(D, 'expiring', list), ['BLD-2099-00241']);
  assert.deepEqual(ids(D, 'renewal', list), ['BLD-2099-00242', 'BLD-2099-00243']);
  assert.deepEqual(ids(D, 'expired', list), ['BLD-2099-00244', 'BLD-2099-00245', 'BLD-2099-00246', 'BLD-2099-00247']);
  // The window always reaches the day exactly 36 months back (leap years included).
  const back = D.issuedMonthsBefore(new Date(2026, 11, 9), 36);
  assert.ok(D.calendarDaysBetween(back, new Date(2026, 11, 9)) <= D.CONFIG.ISSUED.WINDOW_DAYS - 1);
});

// Beside 7.56, by hand: every result the city enters (docs/PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md
// lists them), its age, and whether one is to come. Only Not Ready, No Access and Not Approved differ.
test('TRIAL-119: which last results need follow-up, beside 7.56', () => {
  const D = domain(), NOW = new Date(2026, 11, 9);
  D.STATE.today = NOW;
  const day = n => { const d = new Date(2026, 11, 9 - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + 'T08:00:00'; };
  const before = {Failed: true}, now = {Failed: true, 'Not Ready': true, 'No Access': true, 'Not Approved': true};
  const results = ['Failed', 'Not Ready', 'No Access', 'Not Approved', 'Permit Expired', 'Incorrect Installation', 'Additional Stop', 'Approved', 'Partial Approval',
    'Approved with Conditions', 'Approved Partial', 'Correctly Installed', 'Completed', 'CO Approved Closed', 'CO Approved Open', 'Cancelled', 'No Access Fee', 'Not Ready Yet', 'Not Approved Yet'];
  let moved = 0;
  for (const result of results) for (const age of [0, 30, 31, 90, 91, null]) for (const next of [null, -3, 0, 5]) {
    const p = queueRows(D, [{RecordID: 'BLD-2099-00300', IssuedDate: day(200), InspectionsDone: '1', LastInspectionResult: result, LastInspectionDate: age === null ? undefined : day(age),
      InspectionsPending: next === null ? '0' : '1', NextInspectionDate: next === null ? undefined : day(-next), UpcomingInspectionDate: next !== null && next >= 0 ? day(-next) : undefined,
      LatestScheduledDate: next === null ? undefined : day(-next), InspectionsUndated: '0'}]);
    const due = (age === null || age > 30) && (next === null || next < 0), where = [result, age, next].join(' ');
    const listed = ids(D, 'failinsp', p).length === 1;
    assert.equal(listed, due && !!now[result], where);
    if (listed !== (due && !!before[result])) { moved++; assert.ok(['Not Ready', 'No Access', 'Not Approved'].includes(result), where); }
    // An undated one is in one of the two queues, never both.
    if (age === null) assert.equal(ids(D, 'nextinsp', p).length, listed ? 0 : 1, where);
    const permit = Array.from(p.values ? p.values() : p)[0];
    assert.equal(D.issuedReasonFailed(permit, NOW).startsWith(listed ? result : ''), true, where);
    assert.equal(D.issuedInspectionFacts(permit.isd_item, NOW).last.outcome === 'failed', !!now[result], where);
  }
  assert.equal(moved, 3 * 4 * 2, 'three results, at 31, 90, 91 days or undated, with nothing to come');
});

// "Not Approved" holds the word "Approved": every rule that reads a result or a
// status must take it as what it is (TRIAL-120).
test('TRIAL-120: Not Approved is nowhere read as approved', () => {
  const D = domain();
  for (const text of ['Not Approved', 'NOT APPROVED', ' not  approved ']) {
    assert.equal(D.issuedResultOutcome(text), 'failed', text);
    assert.equal(D.issuedInspectionFacts({insp: {known: true, done: 1, pending: 0, lastResult: text}}, new Date(2026, 11, 9)).last.outcome, 'failed', text);
    // Review statuses: no approval, and its last actor is not its assignee.
    for (const track of ['plan', 'zon']) assert.notEqual(D.taskCategory(text, track)[0], D.taskCategory('Approved', track)[0], text);
    assert.equal(D.approvalAssignee(text, '', 'Pat Example'), '', text);
    assert.notEqual(D.landUseCategory({status: text})[0], D.landUseCategory({status: 'Approved', complete: true})[0], text);
    // A Final on a certificate.
    assert.equal(D.certificateFinalApproved(text), false, text);
  }
  assert.equal(D.approvalAssignee('Approved', '', 'Pat Example'), 'Pat Example');
  assert.equal(D.certificateFinalApproved('Approved'), true);
  // Full details' history goes by the result type, which Accela gives as DENIED.
  assert.equal(D.inspectionTone({Result: 'Not Approved', ResultType: 'DENIED'}), 'st-warn');
});

test('each queue has its own status cards (6.43), filed from its inspections; the track keeps its age cards', () => {
  const D = domain();
  D.STATE.today = new Date(2026, 11, 9);
  const list = queueRows(D, [
    {RecordID: 'BLD-2099-00251', IssuedDate: '2024-10-01T08:00:00', InspectionsDone: '0', InspectionsPending: '0'},
    {RecordID: 'BLD-2099-00252', IssuedDate: '2024-10-01T08:00:00', InspectionsDone: '2', InspectionsPending: '0',
     LastInspectionDate: '2026-11-01T10:00:00', LastInspectionResult: 'Approved'},
    {RecordID: 'BLD-2099-00253', IssuedDate: '2024-10-01T08:00:00', InspectionsDone: '1', InspectionsPending: '1',
     NextInspectionDate: '2026-12-12T09:00:00', LastInspectionDate: '2026-11-01T10:00:00', LastInspectionResult: 'Failed'},
    {RecordID: 'BLD-2099-00254', IssuedDate: '2024-10-01T08:00:00'},   // summary not reported
  ]);
  const cards = (view, p) => {
    const v = D.reviewTypeDef(view);
    return D.viewTasks(v, p, Array.from(D.reviewTasks(p, 'isd'))).map(t => v.categoryNames[t.cat])[0];
  };
  assert.deepEqual(list.map(p => cards('renewal', p)),
    ['Never inspected', 'Inspected, nothing scheduled', 'Inspection scheduled', 'Inspections not loaded']);
  assert.equal(cards('needinsp', list[0]), 'Not scheduled');
  assert.equal(cards('nextinsp', list[2]), 'Next inspection scheduled');
  // The cached task is not changed: Issued permits keeps its age card.
  assert.equal(Array.from(D.reviewTasks(list[0], 'isd'))[0].cat, 'Permit Ready To Issue');
  assert.equal(D.reviewTypeDef('issued').regroup, undefined);
  // A queue never shows a card it cannot hold.
  assert.ok(D.reviewTypeDef('needinsp').hideCategories.includes('Revisions Needed'));
  assert.ok(D.reviewTypeDef('nextinsp').hideCategories.includes('Needs Review'));
  // Failed follow-up: by how long ago it failed.
  const failed = queueRows(D, [
    {RecordID: 'BLD-2099-00255', IssuedDate: '2026-01-05T08:00:00', InspectionsDone: '1', InspectionsPending: '0',
     LastInspectionDate: '2026-10-01T10:00:00', LastInspectionResult: 'Failed'},   // 69 days
    {RecordID: 'BLD-2099-00256', IssuedDate: '2026-01-05T08:00:00', InspectionsDone: '1', InspectionsPending: '0',
     LastInspectionDate: '2026-08-01T10:00:00', LastInspectionResult: 'Failed'},   // 130 days
  ]);
  assert.deepEqual(failed.map(p => cards('failinsp', p)), ['Failed 31–90 days ago', 'Failed over 90 days ago']);
});

test('the queues are choices in the Issued permits Queue list, each its own view over the same report', () => {
  const D = domain();
  for (const [id, label] of [['needinsp', 'Needs Inspection'], ['nextinsp', 'Needs Next Inspection'],
      ['failinsp', 'Failed Inspection Needs Follow-up'], ['expiring', 'About To Expire'],
      ['renewal', 'Need Renewal Or Final Inspection'], ['expired', 'Expired Close Permit']]) {
    const v = D.reviewTypeDef(id);
    assert.equal(v.id, id);
    assert.equal(v.queueOf, 'issued');
    assert.equal(v.queueLabel, label);
    assert.equal(v.selector, id);
    assert.equal(v.track, 'isd');
    assert.equal(v.report, 'issued');
    assert.equal(v.detailLead, 'inspections');
  }
});

test('Full details shows the inspection counts when the source reports them', () => {
  const D = domain();
  const [p] = queueRows(D, [{RecordID: 'BLD-2099-00241', IssuedDate: '2026-02-01T08:00:00', InspectionsDone: '4',
    InspectionsPending: '1', NextInspectionDate: '2026-12-15T09:00:00'}]);
  // 7.35 (IWF-B): the same model as the row. The count, what is next and
  // the latest result each have a line; nothing completed is said in words.
  const html = D.issuedDetailHtml(p);
  assert.match(html, /<dt>Next<\/dt><dd>Next scheduled 12\/15\/2026<\/dd>/);
  assert.match(html, /<dt>Completed<\/dt><dd>4<\/dd><dt>Inspection summary<\/dt>/);
  assert.match(html, /<dt>Latest inspection<\/dt><dd><span class="st-pill isd-result st-stage">Result not reported<\/span>/);
  // A permit the summary has not reported says why, never "nothing scheduled".
  const [old] = queueRows(D, [{RecordID: 'BLD-2099-00242', IssuedDate: '2026-02-01T08:00:00'}]);
  assert.match(D.issuedDetailHtml(old), /<dt>Inspections<\/dt><dd><span class="dr-muted">The inspection summary/);
  assert.doesNotMatch(D.issuedDetailHtml(old), /Nothing scheduled/);
});

test('6.39: the inspection summary is a companion: the list never waits for it, and nothing is guessed before it arrives', () => {
  const D = domain();
  assert.deepEqual(Array.from(D.reportCompanions('issued')), ['issuedContacts', 'issuedInspections']);
  assert.equal(D.REPORT_SOURCES.issuedInspections.records, false);
  const xml = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits"><Issued><Details_Collection>' +
    '<Details RecordID="BLD-2099-00301" IssuedDate="2026-01-05T08:00:00" RecordGroup="Permitting" RecordType="Building" Status="Issued" Balance="40.00" />' +
    '</Details_Collection></Issued></Report>';
  const permits = new Map();
  D.mergeIssuedRows(permits, D.parseIssuedXml(xml));
  const p = permits.get('BLD-2099-00301');
  // Before the summary: no queue lists it, and the row only says the balance.
  for (const q of ['needinsp', 'nextinsp', 'failinsp']) assert.equal(D.selectRecords(q, [p], NOW).length, 0, q);
  assert.equal(p.isd_item.comments, 'Balance due $40.00');
  // With it: Needs Inspection, and the comment says so after the balance.
  const result = D.mergeIssuedInspectionRows(permits, D.parseIssuedInspectionsXml(summaryXml([
    {RecordID: 'BLD-2099-00301', InspectionsDone: '0', InspectionsPending: '0'},
    {RecordID: 'BLD-2099-00399', InspectionsDone: '1', InspectionsPending: '0'}])));   // not listed: skipped, never added
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {rows: 2, skipped: 1});
  assert.equal(permits.has('BLD-2099-00399'), false);
  assert.deepEqual(Array.from(D.selectRecords('needinsp', [p], NOW), r => r.record_id), ['BLD-2099-00301']);
  assert.equal(p.isd_item.comments, 'Balance due $40.00; No completed inspections');
  assert.throws(() => D.parseIssuedInspectionsXml(summaryXml([{RecordID: 'X', InspectionsDone: 'many', InspectionsPending: '0'}])), /unexpected layout/);
  assert.throws(() => D.parseIssuedInspectionsXml('<Report xmlns="Other" Name="Other"/>'), /inspection summary/);
});

test('equal-sized issued snapshots with different permits are incomplete and repeated summaries are refused', () => {
  const D = domain();
  const row = RecordID => ({RecordID, InspectionsDone:'0', InspectionsPending:'0'});
  const reports = D.REPORT_SOURCES;
  reports.issued.snapshot = D.parseIssuedXml(XML);
  const ids = reports.issued.snapshot.map(r => r.RecordID);
  const missing = ids.pop();
  reports.issuedInspections.snapshot = D.parseIssuedInspectionsXml(summaryXml(ids.concat('OTHER').map(row)));
  const result = D.combineReports();
  assert.equal(result.reports.issuedInspections.missingPermits, 1);
  assert.equal(result.permits.get(missing).isd_item.insp.known, false);
  assert.equal(result.permits.has('OTHER'), false);
  assert.throws(() => D.parseIssuedInspectionsXml(summaryXml([row('BLD-X'),row('bld-x ')])), /more than one/);
  reports.issuedInspections.snapshot = D.parseIssuedInspectionsXml(summaryXml(ids.concat(missing).map(row)));
  assert.equal(D.combineReports().reports.issuedInspections.missingPermits, undefined);
});
