"use strict";
// 6.50 (trial): the Online Intake queue. BLD records left at an open Intake
// task, as a queue in the Ready To Issue tab; two groups (New Submissions,
// Additional information); contacts on the row. 6.51: the tab is Online
// Permits, with three queues (Intake, Needs Information, Intake Task Still Open) and
// one entry per contact. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const XML = fs.readFileSync(path.join(__dirname, '../fixtures/intake_report.xml'), 'utf8');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 9);
  return D;
}
function merged(D) {
  const permits = new Map(), rows = D.parseIntakeXml(XML);
  const result = D.mergeIntakeRows(permits, rows);
  D.STATE.permits = Array.from(permits.values());
  return {permits, rows, result};
}
const task = (D, p) => Array.from(D.reviewTasks(p, 'itk'))[0];

test('parses the queue and keeps only BLD records', () => {
  const D = domain(), {permits, rows, result} = merged(D);
  assert.equal(rows.length, 5);
  assert.equal(rows.scopeSkipped, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {rows: 5, skipped: 1});
  assert.equal(permits.has('ZON-2099-00206'), false);
  assert.throws(() => D.parseIntakeXml(XML.replace('FiledDate="2026-12-07T10:15:00" ', '')), /unexpected layout/);
  assert.throws(() => D.parseIntakeXml('<Report xmlns="Other" Name="Other"/>'), /not the dashboard's online intake queue/);
});

test('the queues sit in the Online Permits tab, load their own source (and the tab its), and are record views', () => {
  const D = domain();
  const v = D.reviewTypeDef('intake');
  assert.equal(D.reviewTypeDef('issue').label, 'Online Permits');
  assert.equal(D.reviewTypeDef('issue').queueSelfLabel, 'At Permit Issuance');
  ['intake', 'needinfo', 'intakeother'].forEach(id => {
    assert.equal(D.reviewTypeDef(id).queueOf, 'issue');
    assert.equal(D.reviewTypeDef(id).loadOnOpen, true);
    assert.equal(D.reviewTypeDef(id).track, 'itk');
  });
  assert.deepEqual(Array.from(D.REVIEW_TYPES.filter(t => t.queueMain), t => t.queueLabel), ['Intake', 'Needs Information']);
  assert.equal(D.REVIEW_TRACKS[v.track].kind, 'record');
  // A queue loads its own source and the issuance list its tab chip counts.
  assert.deepEqual(Array.from(D.reportsInSection('bcr', 'intake')), ['intake', 'issuance', 'main']);  // 6.55: main for Ready To Issue's Building Code exclusion
  // The Online Permits tab loads the intake source too, for its chips.
  assert.equal(D.reportsInSection('bcr', 'issue').includes('intake'), true);
  // Not loaded with the rest of the section: opening Building Code never queries intake.
  assert.equal(D.reportsInSection('bcr', 'plan').includes('intake'), false);
  // Its own row family: opening it never builds the issued rows, nor the reverse.
  assert.equal(D.viewFamily('intake'), 'record:itk');
  assert.equal(D.viewFamily('issued'), 'record:isd');
  assert.equal(D.viewFamily('issue'), 'review');
});

test('three queues: Intake is Online Submittal, Needs Information waits on the applicant, the rest are left at Intake', () => {
  const D = domain(), {permits} = merged(D);
  const all = Array.from(permits.values());
  const ids = sel => Array.from(D.selectRecords(sel, all), p => p.record_id).sort();
  assert.deepEqual(ids('intake'), ['BLDRES-2099-00201']);
  assert.deepEqual(ids('needinfo'), ['BLDCOM-2099-00203', 'BLDRES-2099-00202', 'BLDRES-2099-00205']);
  assert.deepEqual(ids('intakeother'), ['BLDRES-2099-00204']);
  // Every record at Intake is in exactly one queue.
  assert.equal(ids('intake').length + ids('needinfo').length + ids('intakeother').length, all.length);
});

test('every record is an intake item, never a review, listed by its own selector', () => {
  const D = domain();
  D.REPORT_SOURCES.intake.snapshot = D.parseIntakeXml(XML);
  const data = D.combineReports();
  const p = data.permits.get('BLDRES-2099-00201');
  assert.equal(p.address, '100 EXAMPLE ST');
  assert.equal(D.recordListed(p), false);
  assert.deepEqual(Array.from(D.selectRecords('intake', [p]), r => r.record_id), ['BLDRES-2099-00201']);
  // 6.98 (maintainer): the Intake task's assignee in Accela is its staff
  // name; a record nobody is assigned shows nobody.
  const t = task(D, p);
  assert.equal(t.rev, 'Sam Test');
  assert.equal(D.taskStaff(t), 'Sam Test');
  assert.equal(task(D, data.permits.get('BLDRES-2099-00202')).rev, '');
});

test('two groups: Needs Information by Intake status or record status, New Submissions otherwise', () => {
  const D = domain(), {permits} = merged(D);
  const v = D.reviewTypeDef('intake');
  const group = id => v.categoryNames[task(D, permits.get(id)).cat];
  assert.equal(group('BLDRES-2099-00201'), 'New Submissions');          // fresh online submittal
  assert.equal(group('BLDRES-2099-00202'), 'Needs Information');   // Add'l Info Req'd
  assert.equal(group('BLDCOM-2099-00203'), 'Needs Information');   // record status Additional Info Required
  assert.equal(group('BLDRES-2099-00204'), 'New Submissions');          // moved on without closing Intake: still listed
  assert.equal(group('BLDRES-2099-00205'), 'Needs Information');   // Application Incomplete
  // Spelling and spacing differences do not matter.
  assert.equal(D.intakeNeedsInfo("ADD'L  INFO REQ'D", ''), true);
  assert.equal(D.intakeNeedsInfo('', 'additional info required'), true);
  assert.equal(D.intakeNeedsInfo('', 'Online Submittal'), false);
});

test('rows say the record status when it is not Online Submittal, the balance and the Intake comment', () => {
  const D = domain(), {permits} = merged(D);
  const t = id => task(D, permits.get(id));
  assert.equal(t('BLDRES-2099-00201').comments, '');
  assert.equal(t('BLDRES-2099-00201').status, '');
  assert.equal(D.taskStatusText('itk', '', ''), 'New Submission');
  assert.equal(t('BLDRES-2099-00202').comments, 'Record status Pending Payment; Balance due $125.50; Need site plan');
  // Intake Task Still Open: the row's status is the record's, so the comment never repeats it (D-16).
  assert.equal(t('BLDRES-2099-00204').comments, '');
  // Additional information from the record status shows that status (not repeated in the comment).
  assert.equal(t('BLDCOM-2099-00203').status, 'Additional Info Required');
  assert.equal(t('BLDCOM-2099-00203').comments, '');
});

test('ages are business days: from the date filed while nothing is set, else from the status date', () => {
  const D = domain(), {permits} = merged(D);
  const days = id => task(D, permits.get(id)).days;
  const p1 = permits.get('BLDRES-2099-00201');
  assert.equal(days('BLDRES-2099-00201'), D.daysBetween(p1.intake_date, D.STATE.today));
  assert.equal(days('BLDRES-2099-00202'), D.daysBetween(new Date(2026, 11, 2, 8), D.STATE.today));
  assert.equal(days('BLDCOM-2099-00203'), D.daysBetween(new Date(2026, 10, 30), D.STATE.today));
  assert.ok(days('BLDRES-2099-00204') > 1000);                        // the clean-up staff asked to see
});

test('contacts come with the row: applicant and professional, then the application contact', () => {
  const D = domain(), {permits} = merged(D);
  const p = permits.get('BLDRES-2099-00201');
  // 6.51: the Applicant who is also the professional is one entry, with both types.
  assert.deepEqual(Object.values(p.contacts).map(c => [c[0], c[2]]), [['Pat Example (Applicant, GENERAL)', 'pat@example.com']]);
  assert.equal(p.contact_labels.contacts, 'Applicant And Professional');
  const q = permits.get('BLDRES-2099-00202');
  assert.deepEqual(Object.values(q.contacts).map(c => c[0]), ['Example Builders (Contractor)']);
  const r = permits.get('BLDCOM-2099-00203');
  assert.deepEqual(Object.values(r.designers).map(c => [c[0], c[2]]), [['Sam Example', 'sam@example.com']]);
  assert.deepEqual(Object.keys(permits.get('BLDRES-2099-00204').contacts), []);
});

test('Full Details says what the source reported about the intake', () => {
  const D = domain(), {permits} = merged(D);
  const html = D.intakeDetailHtml(permits.get('BLDRES-2099-00202'));
  assert.match(html, /Intake Status<\/dt><dd>Add&#39;l Info Req&#39;d|Intake Status<\/dt><dd>Add'l Info Req'd/);
  assert.match(html, /Record Status<\/dt><dd>Pending Payment/);
  assert.match(html, /Need site plan/);
  assert.match(D.intakeDetailHtml(permits.get('BLDRES-2099-00201')), /None set \(new submission\)/);
});

test('addContact keeps one entry per person: same email and phone, types combined', () => {
  const D = domain(), b = {};
  D.addContact(b, 'EXAMPLE HEARTH CO · PAT EXAMPLE (Applicant)', '(608) 555-0102', 'fire@example.com');
  D.addContact(b, 'EXAMPLE HEARTH CO · PAT EXAMPLE (GENERAL)', '608-555-0102', 'FIRE@example.com');
  D.addContact(b, 'PAT EXAMPLE (GENERAL)', '608-555-0102', 'fire@example.com');
  assert.deepEqual(Object.values(b).map(c => c[0]), ['EXAMPLE HEARTH CO · PAT EXAMPLE (Applicant, GENERAL)']);
  // No email: the same name and phone is the same person.
  D.addContact(b, 'SAM EXAMPLE (Applicant)', '', '');
  D.addContact(b, 'SAM EXAMPLE (Contractor)', '', '');
  // A different phone (or email) is a different contact.
  D.addContact(b, 'PAT EXAMPLE (Applicant)', '608-555-0109', 'fire@example.com');
  D.addContact(b, 'SAM EXAMPLE (Owner)', '608-555-0110', '');
  assert.deepEqual(Object.values(b).map(c => c[0]), ['EXAMPLE HEARTH CO · PAT EXAMPLE (Applicant, GENERAL)',
    'SAM EXAMPLE (Applicant, Contractor)', 'PAT EXAMPLE (Applicant)', 'SAM EXAMPLE (Owner)']);
});

test('6.53: age limits: Intake yellow at 3 and red at 5 business days, Needs Information 7 and 10, Intake Task Still Open never', () => {
  const D = domain(), {permits} = merged(D);
  const colour = (id, days) => D.taskColour(Object.assign({}, task(D, permits.get(id)), {days}));
  assert.deepEqual([2, 3, 4, 5].map(d => colour('BLDRES-2099-00201', d)), ['green', 'yellow', 'yellow', 'red']);
  assert.deepEqual([6, 7, 9, 10].map(d => colour('BLDRES-2099-00202', d)), ['green', 'yellow', 'yellow', 'red']);
  assert.equal(task(D, permits.get('BLDRES-2099-00204')).sub, 'Intake Task Still Open');
  assert.equal(colour('BLDRES-2099-00204', 1500), 'green');
  assert.deepEqual({...D.CONFIG.INTAKE.AGE_LIMITS.INTAKE}, {warn: 3, alert: 5});
  assert.deepEqual({...D.CONFIG.INTAKE.AGE_LIMITS.NEEDS_INFO}, {warn: 7, alert: 10});
});

test('6.53: the intake queues offer the acceptance email and a blank one, only for intake records', () => {
  const D = domain(), {permits} = merged(D);
  assert.equal(D.reviewTypeDef('intake').templateScope, 'intake');
  assert.equal(D.reviewTypeDef('needinfo').templateScope, 'request');
  const mine = D.EMAIL_TEMPLATES.filter(t => t.scope === 'intake');
  assert.deepEqual(Array.from(mine, t => t.label), ['In Line For Review', 'Blank Email']);
  const p = permits.get('BLDRES-2099-00201');
  assert.match(mine[0].body(p), /has been accepted and is in line for review/);
  assert.doesNotMatch(mine[0].body(p), /\[BALANCE\]/);
  assert.equal(D.templateOfferedFor(mine[0], p), true);
  assert.equal(D.templateOfferedFor(mine[0], D.makePermit('BLD-2099-1')), false);
});

test('6.53: daily counts: one entry per day, the latest kept, shown newest first with the change', () => {
  const D = domain();
  let h = D.intakeTrendWith({}, '2026-12-10', {intake: 450, needinfo: 120, other: 980}, 3);
  h = D.intakeTrendWith(h, '2026-12-11', {intake: 446, needinfo: 118, other: 970}, 3);
  h = D.intakeTrendWith(h, '2026-12-11', {intake: 440, needinfo: 118, other: 960}, 3);     // same day: replaced
  assert.deepEqual(Object.keys(h), ['2026-12-10', '2026-12-11']);
  h = D.intakeTrendWith(h, '2026-12-12', {}, 3); h = D.intakeTrendWith(h, '2026-12-13', {other: 900}, 3);
  assert.deepEqual(Object.keys(h).sort(), ['2026-12-11', '2026-12-12', '2026-12-13']);   // oldest dropped
  const html = D.intakeTrendHtml({'2026-12-10': [450, 120, 980], '2026-12-11': [440, 118, 960]}, 14);
  assert.match(html, /Intake Task Still Open: <strong>960<\/strong> \(−20 since 12\/10\/2026\)/);
  assert.ok(html.indexOf('12/11/2026') < html.lastIndexOf('12/10/2026'));
  assert.match(D.intakeTrendHtml({}, 14), /No counts yet/);
});

test('stored trend counts cannot inject markup or fabricate invalid totals', () => {
  const D=domain();
  const bad={'2026-12-10':[1,2,3],'2026-12-11':[1,2,'<img src=x onerror=alert(1)>'],'2026-12-12':[-1,2,3]};
  const html=D.intakeTrendHtml(bad,14);
  assert.doesNotMatch(html,/<img|onerror|NaN|−4/);
  assert.doesNotMatch(html,/12\/11\/2026|12\/12\/2026/);
  const safe=D.intakeTrendWith(bad,'2026-12-13',{intake:4,needinfo:5,other:6},120);
  assert.deepEqual(Object.keys(safe),['2026-12-10','2026-12-13']);
});

test('intake ages use their own filed date when a review source supplied a different intake date',()=>{
  const D=domain(),{permits}=merged(D),p=permits.get('BLDRES-2099-00201');
  p.intake_date=new Date(2026,11,8);
  assert.equal(task(D,p).days,D.daysBetween(p.itk_item.filed,D.STATE.today));
  const html=D.renderOneRecord(p);
  assert.match(html,/data-itk-starttxt="12\/07\/2026"/);
  p.itk_item.filed=null;
  assert.equal(task(D,p).days,null);
  assert.match(D.renderOneRecord(p),/data-itk-startdays=""/);
});

test('daily observations require successful live coverage and retain their fetch day across midnight',()=>{
  const D=domain(),{permits}=merged(D),at=new Date(2026,11,11,23,59),now=new Date(2026,11,12,0,1);
  const good={ok:true,loading:false,source:'server',freshness:'live',at};
  const observation=D.intakeTrendObservation([...permits.values()],good,now);
  assert.deepEqual({...observation.counts},{intake:1,needinfo:3,other:1,trades:0});
  assert.equal(D.dateKey(observation.at),'2026-12-11');
  for(const change of [{source:'file'},{freshness:'unknown'},{freshness:'daily'},{ok:false},{loading:true},{at:null},
    {at:new Date(2026,11,1)},{at:new Date(2026,11,13)}]) {
    assert.equal(D.intakeTrendObservation([...permits.values()],{...good,...change},now),null);
  }
  assert.deepEqual({...D.intakeTrendObservation([],good,now).counts},{intake:0,needinfo:0,other:0,trades:0});
});

test('a cleanup record never inherits New Submission in text, search or details',()=>{
  const D=domain(), {permits}=merged(D), p=permits.get('BLDRES-2099-00204');
  const t=task(D,p);
  assert.equal(D.taskStatusText('itk',t.status,t.sub,t.recordStatus),'Withdrawn');
  assert.equal(D.taskStatusText('itk',t.status,t.sub,''),'Status unknown');
  assert.doesNotMatch(D.buildSearchBlob(p,[],[]),/new submission/i);
  assert.doesNotMatch(D.drawerHtml(p,'intakeother'),/new submission|this review is done/i);
  assert.equal(D.reviewTypeDef('intakeother').taskGroup(t),'Withdrawn');
  assert.equal(D.normalizeSavedFilters({rt:'intakeother',preset:'online-unassigned'}).preset,'online-unassigned');
  assert.equal(D.normalizeSavedFilters({rt:'issued',preset:'online-unassigned'}).preset,'all');
});

test('Online Permits needs complete current workflow even when a different source is live',()=>{
  const D=domain(),now=new Date(), main={at:now,ok:true,rows:0,source:'server',freshness:'live'};
  assert.equal(D.onlineScopeBlocked({main},now),false);
  assert.equal(D.onlineScopeBlocked({},now),true);
  for(const delta of [{ok:false,stale:true},{missingPermits:1},{partial:true},{unsupported:true},
    {at:new Date(now.getTime()+1000)},{at:new Date(now.getTime()-86400000)},{source:'file'}]){
    assert.equal(D.onlineScopeBlocked({main:{...main,...delta}},now),true);
  }
  const p=merged(D).permits.get('BLDRES-2099-00201');
  D.STATE.onlineBlocked=true;
  assert.equal(D.permitInReviewType(p,'intake'),false);
  assert.equal(D.emailChoices('intake',p).length,0);
});

// 7.51 (D-26, maintainer, December 21, 2026): the age counts from the newest
// request for information. Today is Wednesday, December 9, 2026: December 8,
// 4 and 2 are 1, 3 and 5 business days ago; November 23 is 10 (Thanksgiving
// and the day after are closed).
const ASK_TASK = "Add'l Info Req'd", ASK_RECORD = 'Additional Info Required';
const asked = (n, task, taskDate, record, recordDate) => ({RecordID: 'BLDRES-2099-0070' + n, RecordType: 'Building',
  FiledDate: '2026-11-18T00:00:00', IntakeStatus: task, IntakeStatusDate: taskDate, RecordStatus: record, RecordStatusDate: recordDate});
function shown(D, rows) {
  const permits = new Map();
  D.mergeIntakeRows(permits, rows);
  D.STATE.permits = Array.from(permits.values());
  D.STATE.byId = permits;
  return D.STATE.permits;
}
const rowOf = p => ({getAttribute: k => k === 'data-record-id' ? p.record_id : null});

test('7.51: an unreadable date is no date: the other request, or filing, gives the age', () => {
  const D = domain();
  // An impossible day and text that is not a date, on either side.
  for (const bad of ['', '2026-02-31T00:00:00', 'not a date']) {
    const [a, b, c] = shown(D, [asked(1, ASK_TASK, '2026-12-04', ASK_RECORD, bad), asked(2, ASK_TASK, bad, ASK_RECORD, '2026-12-04'),
      asked(3, ASK_TASK, bad, ASK_RECORD, bad)]);
    assert.deepEqual([a, b].map(p => [task(D, p).status, D.recordClock(p, 'needinfo').date, D.recordClock(p, 'needinfo').days]),
      [[ASK_TASK, '12/04/2026', 3], [ASK_RECORD, '12/04/2026', 3]], JSON.stringify(bad));
    const clock = D.recordClock(c, 'needinfo');
    assert.equal(clock.date, '11/18/2026');
    assert.equal(clock.label, 'Since filed 11/18/2026');
    assert.match(D.intakeDetailHtml(c), /Waiting Since<\/dt><dd><span class="dr-muted">Not reported; the age counts from filing/);
    assert.ok([a, b, c].every(p => D.intakeQueue(p) === 'needinfo'));
  }
});

test('7.51: the row, Copy List, Overdue, the sort age, the row data and Full Details read the same request', () => {
  const D = domain();
  const cases = [
    // [row, status shown, date, age, overdue, where Full Details says it is from]
    [asked(1, ASK_TASK, '2026-11-23', ASK_RECORD, '2026-12-08'), ASK_RECORD, '12/08/2026', 1, false, 'record status'],
    [asked(2, ASK_TASK, '2026-12-08', ASK_RECORD, '2026-11-23'), ASK_TASK, '12/08/2026', 1, false, 'Intake status'],
    [asked(3, ASK_TASK, '2026-11-23', 'In Process', '2026-12-08'), ASK_TASK, '11/23/2026', 10, true, 'Intake status'],
    [asked(4, 'Resubmitted', '2026-12-08', ASK_RECORD, '2026-11-23'), ASK_RECORD, '11/23/2026', 10, true, 'record status']];
  const permits = shown(D, cases.map(c => c[0]));
  cases.forEach(([row, status, date, days, overdue, from], i) => {
    const p = permits[i], t = task(D, p), clock = D.recordClock(p, 'needinfo'), id = row.RecordID;
    assert.deepEqual([t.status, D.fmtDate(t.date), t.days], [status, date, days], id);
    assert.deepEqual([clock.date, clock.days, clock.label], [date, days, 'Since status ' + date], id);
    assert.equal(D.taskMatchesQueue(t, 'overdue', ''), overdue, id);
    assert.deepEqual(Array.from(D.listCopyRow(rowOf(p), 'needinfo')).slice(4), [status, date, days], id);
    const html = D.renderOneRecord(p);
    assert.match(html, new RegExp('data-itk-days="' + days + '"[^>]*data-itk-stxt="' + date + '"[^>]*data-itk-waiting="0"'), id);
    const detail = D.intakeDetailHtml(p);
    assert.ok(detail.includes('Waiting Since</dt><dd>' + date + ' <span class="dr-muted">from the ' + from + '</span>'), id + detail);
    // Both statuses keep their own dates there.
    assert.ok(detail.includes(D.fmtDate(D.parseDate(row.IntakeStatusDate))) && detail.includes(D.fmtDate(D.parseDate(row.RecordStatusDate))), id);
    // The status the age does not count from stays on the row, and is found by a search.
    const other = status === row.RecordStatus ? 'Intake status ' + row.IntakeStatus : 'Record status ' + row.RecordStatus;
    assert.equal(t.comments, other, id);
    assert.ok(D.buildSearchBlob(p, [], []).toLowerCase().includes(row.IntakeStatus.toLowerCase()), id);
  });
});

test('7.51: a refresh with a new request date restarts the age and keeps the permit in Needs Information', () => {
  const D = domain();
  const read = date => {
    const [p] = shown(D, [asked(1, ASK_TASK, '2026-11-23', ASK_RECORD, date)]);
    return [D.intakeQueue(p), task(D, p).days, D.taskColour(task(D, p))];
  };
  assert.deepEqual(read('2026-11-23'), ['needinfo', 10, 'red']);
  assert.deepEqual(read('2026-12-08'), ['needinfo', 1, 'green']);
});

test('7.51: Full Details of a record nobody asked about has no Waiting Since, and never calls a record status the Intake status', () => {
  const D = domain(), {permits} = merged(D);
  assert.doesNotMatch(D.intakeDetailHtml(permits.get('BLDRES-2099-00201')), /Waiting Since/);
  assert.doesNotMatch(D.intakeDetailHtml(permits.get('BLDRES-2099-00204')), /Waiting Since/);
  const html = D.intakeDetailHtml(permits.get('BLDCOM-2099-00203'));   // Intake blank, the record asks
  assert.match(html, /Waiting Since<\/dt><dd>11\/30\/2026 <span class="dr-muted">from the record status/);
  assert.match(html, /Intake Status<\/dt><dd><span class="dr-muted">None set</);
});

test('D-16: Intake Task Still Open gives the Intake status under the row, once each, and both are found by a search', () => {
  const D = domain();
  const [p, blank] = shown(D, [asked(1, 'Assigned for Review', '2026-12-04', 'Issued', '2026-12-08'), asked(2, '', '', 'Issued', '2026-12-08')]);
  const t = task(D, p);
  assert.equal(D.intakeQueue(p), 'other');
  assert.equal(D.taskStatusText('itk', t.status, t.sub, t.recordStatus), 'Issued');
  assert.equal(t.comments, 'Intake status Assigned for Review');
  assert.equal(task(D, blank).comments, '');
  const blob = D.buildSearchBlob(p, [], []).toLowerCase();
  assert.ok(blob.includes('issued') && blob.includes('intake status assigned for review'));
  assert.equal(D.listCopyRow(rowOf(p), 'intakeother')[4], 'Issued \u2014 Intake still open');
  // Ages and colours are unchanged: never flagged.
  assert.equal(D.taskColour(t), 'green');
  assert.equal(D.taskColour(task(D, blank)), 'green');
});

test('D-15: only Intake and Needs Information start with the oldest, and an order staff chose holds in every view', () => {
  const D = domain(), ids = Array.from(D.reviewTypeIds());
  const oldest = () => ids.filter(id => D.ageDirection(id) === -1);
  assert.deepEqual(oldest(), ['intake', 'needinfo']);
  D.STATE.ageDir = 1;
  assert.deepEqual(oldest(), []);
  D.STATE.ageDir = -1;
  assert.deepEqual(oldest(), ids);
});

test('D-99: every record of Needs Information and of Intake Task Still Open is in one and the same group, so these queues draw no status card', () => {
  const D = domain(), seen = {};
  for (const [status, record] of [['', 'Online Submittal'], ['Awaiting', 'Online Submittal'], ["Add'l Info Req'd", 'Online Submittal'], ['Application Incomplete', 'In Process'],
    ['', 'Additional Info Required'], ['', 'In Process'], ['', 'Issued'], ['Something new', 'Withdrawn'], ['', '']]) {
    const t = {status, recordStatus: record, buildings: [], building: '', otherOpenCount: 0}; t.needsInfo = D.intakeNeedsInfo(status, record);
    const q = D.intakeItemQueue(t); (seen[q] = seen[q] || new Set()).add(D.intakeCategory(t)[0]);
  }
  assert.deepEqual(Object.keys(seen).sort(), ['intake', 'needinfo', 'other']);
  for (const q of Object.keys(seen)) assert.equal(seen[q].size, 1, q);
  for (const id of ['needinfo', 'intakeother']) assert.deepEqual(Array.from(D.reviewTypeDef(id).hideCategories), Array.from(D.CATEGORY_ORDER), id);
});

test('7.68: daily counts compare only days counted the same way, and say when trade permits moved into Intake', () => {
  const D = load();
  const old = D.intakeTrendHtml({'2026-12-01': [10, 2, 300], '2026-12-28': [11, 2, 290]}, 14);
  assert.match(old, /Still Open: <strong>290<\/strong> \(\u221210 since 12\/01\/2026\)/); assert.doesNotMatch(old, /count in Intake now/);
  const first = D.intakeTrendHtml({'2026-12-28': [11, 2, 290], '2026-12-29': [161, 2, 140, 150]}, 14);
  assert.doesNotMatch(first, /since/, 'moving 150 permits is no clean-up');
  assert.match(first, /Until 12\/28\/2026, trade permits waiting for their building permit counted in Intake Task Still Open/);
  assert.match(D.intakeTrendHtml({'2026-12-28': [11, 2, 290], '2026-12-29': [161, 2, 140, 150], '2026-12-30': [160, 2, 135, 150]}, 14),
    /Still Open: <strong>135<\/strong> \(\u22125 since 12\/29\/2026\)/);
});

test('D-101: an unreadable or inconsistent building permit answer leaves the record where it was', () => {
  const D = load(), base = {RecordID: 'BLDNCH-2099-00001', FiledDate: '2026-12-01', RecordType: 'Building', RecordStatus: 'In Process', OtherOpenCount: '0'};
  const one = 'BLDNCC-2099-00002~W~In Process~99BLD~00000~00002';
  const queue = o => D.intakeItemQueue(D.intakeItemFromRow(Object.assign({}, base, o)));
  assert.equal(queue({BuildingCount: '1', BuildingPermits: one}), 'intake');
  for (const o of [{}, {BuildingCount: '2', BuildingPermits: one}, {BuildingCount: '1', BuildingPermits: 'cut off~W'}, {BuildingPermits: one},
    {BuildingCount: '1', BuildingPermits: one, OtherOpenCount: ''}, {BuildingCount: '1', BuildingPermits: one, OtherOpenCount: '1'}])
    assert.equal(queue(o), 'other', JSON.stringify(o));
});
