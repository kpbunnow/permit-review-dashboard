"use strict";
// Roadmap C1 (5.72): the Issuance view's "Ready To Issue" rule. A $0
// balance is not enough: fees assessed but not invoiced, holds, other open
// tasks, unreported evidence or out-of-date data each prevent the claim.
// Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain(current) {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 8);
  D.STATE.reports = {issuance: current === false
    ? {ok: true, loading: false, requested: true, at: new Date(), source: 'file'}
    : {ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live'}};
  return D;
}
function xml(rows) {
  return '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>' +
    rows.map(raw => { const r=Object.assign({RecordGroup:'Permitting',RecordType:'Building',Active:'Y',Complete:'N'},raw);return '<Details ' + Object.entries(r).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />';}).join('') +
    '</Details_Collection></Issuance></Report>';
}
const READY = {RecordGroup:'Permitting',RecordType:'Building',Active:'Y',Complete:'N',RecordID: 'BLD-2026-0101', ProcessId: '5', StepId: '9', Task: 'Permit Issuance', Status: 'Ready',
  StatusDate: '2026-12-01T00:00:00', AssignedTo: 'Counter Staff', Balance: '0.00', TotalFee: '250.00', TotalPaid: '250.00',
  FeeItems: '3', FeeNew: '0', FeeNewAmount: '0.00', Holds: '0', OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1', Address: '1 EXAMPLE ST'};
function task(D, row) {
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([row])));
  const p = permits.get(row.RecordID);
  D.STATE.permits = [p];
  return Array.from(D.reviewTasks(p, 'iss'))[0];
}

test('ready only with $0, every fee invoiced, no holds, nothing else open and current data', () => {
  const t = task(domain(), READY);
  assert.equal(t.cat, 'Permit Ready To Issue');
  assert.equal(t.sub, 'Ready To Issue');
  assert.equal(t.comments, "");  // 6.46: no readiness sentence on a ready row
  assert.equal(t.rev, 'Counter Staff');
});

test('a $0 balance with fees not yet invoiced needs verification', () => {
  const t = task(domain(), Object.assign({}, READY, {FeeNew: '2', FeeNewAmount: '1500.00'}));
  assert.equal(t.cat, 'Needs Review');
  assert.equal(t.sub, 'Needs Verification');
  assert.match(t.comments, /2 fees assessed but not invoiced \(\$1,500\.00\)/);
});

test('a balance under one cent is neither due nor ready, and never reads $0.00', () => {
  for (const [Balance, sub] of [['0.004', 'Needs Verification'], ['-0.004', 'Needs Verification'], ['0.0000001', 'Needs Verification'],
                                ['0.01', 'Balance Due'], ['0', 'Ready To Issue']]) {
    const t = task(domain(), Object.assign({}, READY, {Balance}));
    assert.equal(t.sub, sub, Balance);
    assert.doesNotMatch(t.comments, /\$0\.00/, Balance);
    if (sub === 'Needs Verification') assert.match(t.comments, /Balance under \$0\.01; check the fees/);
  }
});

test('a balance due and nothing else is the applicant\'s move', () => {
  const t = task(domain(), Object.assign({}, READY, {Balance: '75.5'}));
  assert.equal(t.cat, 'Revisions Needed');
  assert.equal(t.sub, 'Balance Due');
  assert.match(t.comments, /Balance due \$75\.50/);
  // ...but with a hold as well, staff must look.
  assert.equal(task(domain(), Object.assign({}, READY, {Balance: '75.5', Holds: '1'})).sub, 'Needs Verification');
});

test('unreported evidence is never read as zero', () => {
  const t = task(domain(), Object.assign({}, READY, {Balance: '', FeeNew: ''}));
  assert.equal(t.sub, 'Needs Verification');
  assert.match(t.comments, /Balance not reported/);
  assert.match(t.comments, /Fee invoicing not reported/);
  const open = task(domain(), Object.assign({}, READY, {OtherOpenCount: '1', BuildingCount: '0', ProfCount: '1', OtherOpen: 'Fire Review'}));
  assert.match(open.comments, /Still open: Fire Review/);
  assert.equal(open.sub, 'Needs Verification');
  // 7.65: Full Details never says that nothing else is open under a line that names it.
  const details = o => { const D = domain(); task(D, Object.assign({}, READY, o)); return D.drawerHtml(D.STATE.permits[0], 'issue'); };
  assert.match(details({}), /No other open review is reported/);
  assert.doesNotMatch(details({OtherOpenCount: '1', BuildingCount: '0', ProfCount: '1', OtherOpen: 'Fire Review'}), /No other open review/);
  assert.doesNotMatch(details({OtherOpenCount: ''}), /No other open review/);
});

test('a downloaded or out-of-date copy cannot say ready', () => {
  const t = task(domain(false), READY);
  assert.equal(t.sub, 'Needs Verification');
  assert.match(t.comments, /not current/);
});

test('the queue adds permits only it lists, and the task list attaches to them', () => {
  const D = domain();
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([READY, READY])));
  const p = permits.get('BLD-2026-0101');
  assert.equal(p.iss_tasks.length, 1);              // a repeated row is one task
  assert.equal(p.has_iss, true);
  assert.equal(p.address, '1 EXAMPLE ST');
  assert.throws(() => D.parseIssuanceXml('<Report xmlns="DashboardWorkflowTasks"/>'), /not the dashboard's issuance queue/);
});

test('an issuance-only permit has the same verdict in its list, eligibility and details', () => {
  const D = domain(), permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([READY])));
  const p = permits.get(READY.RecordID);
  assert.equal(p.ready, false); // no active-workflow report supplied this record
  assert.equal(D.reviewTasks(p, 'iss')[0].sub, 'Ready To Issue');
  assert.equal(D.issuanceVerdict(p).sub, 'Ready To Issue');
  assert.equal(D.eligibility('issuance', p).state, 'eligible');
  assert.match(D.drawerHtml(p, 'issue'), /<dt>Permit Issuance<\/dt><dd><span class="st-pill st-ok">Ready To Issue</);
  D.STATE.reports.issuance.source = 'file';
  assert.equal(D.eligibility('issuance', p).state, 'unknown');
});

test('issuance eligibility evaluates evidence at the supplied time', () => {
  const D = domain(), permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([READY])));
  const p = permits.get(READY.RecordID);
  p.ready = true;
  const at = new Date(2026, 0, 5, 9);
  D.STATE.reports.issuance.at = at;
  assert.equal(D.eligibility('issuance', p, new Date(2026, 0, 5, 10)).state, 'eligible');
  const expired = new Date(at.getTime() + D.CONFIG.REPORT_OLD_AFTER_MINUTES * 60000);
  assert.equal(D.eligibility('issuance', p, expired).state, 'unknown');
});

// Roadmap R1 (5.79): readiness is evidence, recomputed whenever the evidence
// changes, and every view says the same thing about a permit at issuance.
test('evidence expires with the clock, a failed refresh and unknown freshness', () => {
  const D = domain();
  const at = new Date(2026, 11, 8, 8, 0);
  const meta = {ok: true, loading: false, requested: true, at, source: 'server', freshness: 'live'};
  assert.equal(D.issuanceEvidence(meta, new Date(2026, 11, 8, 9, 0)).current, true);
  // Past the age limit (CONFIG.REPORT_OLD_AFTER_MINUTES) with nothing reloaded.
  const late = new Date(at.getTime() + (D.CONFIG.REPORT_OLD_AFTER_MINUTES || 240) * 60000);
  assert.deepEqual(Object.assign({}, D.issuanceEvidence(meta, late)), {current: false, state: 'old'});
  // A refresh in flight keeps the earlier good load's verdict...
  assert.equal(D.issuanceEvidence(Object.assign({}, meta, {loading: true}), new Date(2026, 11, 8, 9, 0)).current, true);
  // ...but a refresh that failed (old rows kept) does not.
  assert.equal(D.issuanceEvidence(Object.assign({}, meta, {ok: false, stale: true}), new Date(2026, 11, 8, 9, 0)).state, 'stale');
  // Freshness the server did not report, or a daily copy, is not live evidence.
  assert.equal(D.issuanceEvidence(Object.assign({}, meta, {freshness: undefined}), new Date(2026, 11, 8, 9, 0)).state, 'unverified');
  assert.equal(D.issuanceEvidence(Object.assign({}, meta, {freshness: 'daily copy'}), new Date(2026, 11, 8, 9, 0)).current, false);
});

test('unknown freshness needs verification, then recovers on a live load', () => {
  const D = domain();
  D.STATE.reports.issuance.freshness = 'unknown';
  const before = D.issuanceEvidenceKey();
  assert.equal(task(D, READY).sub, 'Needs Verification');
  D.STATE.reports.issuance.freshness = 'live';
  assert.notEqual(D.issuanceEvidenceKey(), before);    // a re-render is due
  assert.equal(task(D, READY).sub, 'Ready To Issue');
});

test('other views only say Ready To Issue when the Issuance evidence does', () => {
  const D = domain();
  assert.equal(D.issuanceVerdict({ready: false}), null);
  // At the stage, no issuance row: never "Ready To Issue".
  const bare = D.issuanceVerdict({ready: true});
  assert.equal(bare.sub, 'Readiness Not Verified');
  assert.match(bare.text, /not verified/);
  // Un-invoiced fees on a $0 balance: Building and Full Details agree.
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([Object.assign({}, READY, {FeeNew: '1', FeeNewAmount: '40.00'})])));
  const p = Object.assign(permits.get(READY.RecordID), {ready: true});
  const v = D.issuanceVerdict(p);
  assert.equal(v.sub, 'Needs Verification');
  assert.doesNotMatch(v.text, /^Ready To Issue/);
  assert.match(v.text, /not invoiced/);
  // A clean row is ready, while the evidence holds.
  const permits2 = new Map();
  D.mergeIssuanceRows(permits2, D.parseIssuanceXml(xml([READY])));
  const q = Object.assign(permits2.get(READY.RecordID), {ready: true});
  assert.equal(D.issuanceVerdict(q).sub, 'Ready To Issue');
  D.STATE.reports.issuance.source = 'file';
  assert.equal(D.issuanceVerdict(q).sub, 'Needs Verification');
});

// Permits at Permit Issuance without a Plan or Zoning Review, or with every one
// Not Required, as the query reports with NoReview="Y". Its queue is gone
// (D-100); the fact still decides which view lists a permit and what Full
// Details says about its reviews.
const noReview = records => records.filter(p => p.has_iss && p.iss_no_review);
test('no-review issuance: only an explicit NoReview="Y" puts a permit in the view', () => {
  const D = domain(), permits = new Map();
  const NONE = Object.assign({}, READY, {RecordID: 'TRD-2026-0201', NoReview: 'Y'});
  const BLANK = Object.assign({}, READY, {RecordID: 'BLD-2026-0202', NoReview: ''});
  const MISSING = Object.assign({}, READY, {RecordID: 'BLD-2026-0203'});
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([NONE, BLANK, MISSING])));
  const all = Array.from(permits.values());
  assert.deepEqual(Array.from(noReview(all), p => p.record_id), ['TRD-2026-0201']);
  // Every one of them stays in Issuance (the review selector lists issuance-only permits).
  assert.deepEqual(Array.from(D.selectRecords('review', all), p => p.record_id).sort(),
    ['BLD-2026-0202', 'BLD-2026-0203', 'TRD-2026-0201']);
  const p = permits.get('TRD-2026-0201');
  // The readiness verdict is the Issuance one, unchanged.
  assert.equal(D.issuanceVerdict(p).sub, 'Ready To Issue');
  assert.equal(D.eligibility('issuance', p).state, 'eligible');
  // Full Details says why there is no review; a reviewed permit does not.
  assert.match(D.drawerHtml(p, 'issue'), /data-section="noreview"[\s\S]*every Plan Review and Zoning Review task on this permit is Not Required/);
  assert.doesNotMatch(D.drawerHtml(permits.get('BLD-2026-0202'), 'issue'), /data-section="noreview"/);
});

test('no-review issuance: a later refresh without the flag takes the permit out of the view', () => {
  const D = domain(), permits = new Map();
  const row = Object.assign({}, READY, {RecordID: 'TRD-2026-0204', NoReview: 'Y'});
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([row])));
  assert.equal(permits.get('TRD-2026-0204').iss_no_review, true);
  const fresh = new Map([['TRD-2026-0204', permits.get('TRD-2026-0204')]]);
  D.mergeIssuanceRows(fresh, D.parseIssuanceXml(xml([Object.assign({}, row, {NoReview: ''})])));
  assert.equal(fresh.get('TRD-2026-0204').iss_no_review, false);
  assert.equal(noReview(Array.from(fresh.values())).length, 0);
});

test('no-review detail provenance qualifies downloaded and failed-refresh copies', () => {
  const D=domain(), permits=new Map();
  D.mergeIssuanceRows(permits,[Object.assign({},READY,{NoReview:'Y'})]);
  const p=permits.get(READY.RecordID);
  assert.match(D.detailSectionsHtml(p),/Current live issuance query/);
  D.STATE.reports.issuance.source='file';
  assert.match(D.detailSectionsHtml(p),/Loaded issuance XML copy/);
  assert.doesNotMatch(D.detailSectionsHtml(p),/Current live|live Accela data/);
  D.STATE.reports.issuance.source='server';D.STATE.reports.issuance.ok=false;
  assert.match(D.detailSectionsHtml(p),/not current/);
  assert.doesNotMatch(D.detailSectionsHtml(p),/Current live|live Accela data/);
});

test('no-review inclusion reasons stay distinct without bypassing readiness checks', () => {
  const D=domain(), permits=new Map();
  const row=Object.assign({},READY,{NoReview:'Y',NoReviewReason:'no_tasks'});
  D.mergeIssuanceRows(permits,[row]);const p=permits.get(READY.RecordID);
  assert.equal(noReview([p]).length,1);
  assert.match(D.drawerHtml(p,'issue'),/No Plan Review or Zoning Review tasks are reported/);
  assert.doesNotMatch(D.detailSectionsHtml(p),/every Plan Review.*Not Required/);
  assert.equal(D.issuanceVerdict(p).sub,'Ready To Issue');
  for(const changed of [{FeeNew:'1'},{Holds:'1'},{OtherOpenCount:'1', BuildingCount:'0', ProfCount:'1'},{Balance:''}]){
    const next=new Map();D.mergeIssuanceRows(next,[Object.assign({},row,changed)]);
    assert.notEqual(D.issuanceVerdict(next.get(READY.RecordID)).sub,'Ready To Issue');
  }
});

test('conflicting no-review evidence cannot qualify by duplicate row or arrival order', () => {
  const D=domain(), yes=Object.assign({},READY,{NoReview:'Y',NoReviewReason:'no_tasks'});
  for(const other of [{NoReview:''},{NoReview:'N'},{NoReview:'Y',NoReviewReason:'not_required'},
                      {NoReview:'Y',NoReviewReason:'unknown-policy'}]){
    for(const rows of [[yes,Object.assign({},yes,other)],[Object.assign({},yes,other),yes]]){
      const permits=new Map();D.mergeIssuanceRows(permits,rows);
      assert.equal(noReview(Array.from(permits.values())).length,0);
    }
  }
});

test('D-100: filters saved in No Review Needed open At Permit Issuance, with their card and staff', () => {
  const D=domain(), saved=D.normalizeSavedFilters({rt:'noreview',preset:'online-unassigned',cats:['Permit Ready To Issue'],revs:['Example Counter']});
  assert.equal(D.REVIEW_TYPES.some(v=>v.id==='noreview'||v.queueOf==='noreview'),false);
  assert.deepEqual([saved.rt,saved.preset,saved.cats[0],saved.revs[0]],['issue','unassigned','Permit Ready To Issue','Example Counter']);
  assert.equal(D.normalizeSavedFilters({rt:'noreview',preset:'all'}).preset,'all');
  assert.equal(D.normalizeSavedFilters({rt:'constructor'}),null);
});

test('issuance uses authoritative record type and explicit unfinished stage, not a public-number prefix', () => {
  const D=domain();
  const good=Object.assign({},READY,{RecordID:'SYNTHETIC-CAP-001',NoReview:'Y',NoReviewReason:'no_tasks'});
  const bad=[
    Object.assign({},READY,{RecordID:'PERTEM-2099-00001',RecordType:'Temporary Encroachment',NoReview:'Y'}),
    Object.assign({},READY,{RecordID:'BLD-2099-00002',RecordType:'Temporary',NoReview:'Y'}),
    Object.assign({},READY,{RecordID:'BLD-2099-00003',Complete:'Y',Status:'Issued'}),
    Object.assign({},READY,{RecordID:'BLD-2099-00004',Active:'N'}),
    Object.assign({},READY,{RecordID:'BLD-2099-00005',Task:'Inspection'})
  ];
  const rows=D.parseIssuanceXml(xml([good,...bad]));
  assert.deepEqual(Array.from(rows,r=>r.RecordID),['SYNTHETIC-CAP-001']);
  assert.equal(rows.scopeSkipped,5);
  const permits=new Map();D.mergeIssuanceRows(permits,rows);
  assert.equal(noReview(Array.from(permits.values())).length,1);
});

test('legacy issuance copies without type/stage evidence are refused with migration guidance', () => {
  const D=domain();
  for(const field of ['RecordGroup','RecordType','Active','Complete']) {
    const row=Object.assign({},READY,{[field]:''});
    assert.throws(()=>D.parseIssuanceXml(xml([row])),/current issuance XML export/);
  }
});

test('conflicting permit evidence blocks every step and detail regardless of join order', () => {
  for (const step of [READY.StepId, '12']) {
    const held = {...READY, StepId:step, Holds:'1'};
    for (const rows of [[held,READY],[READY,held]]) {
      const D=domain(), records=new Map();
      D.mergeIssuanceRows(records,D.parseIssuanceXml(xml(rows)));
      const p=records.get(READY.RecordID);
      assert.equal(D.issuanceVerdict(p).sub,'Needs Verification');
      assert.equal(p.iss_tasks.length,step===READY.StepId?1:2);
      for(const t of D.reviewTasks(p,'iss')){
        assert.equal(t.sub,'Needs Verification');
        assert.match(t.comments,/disagree/);
      }
    }
  }
});

test('invalid counts and contradictions require verification even at zero balance',()=>{
  for (const fields of [{Holds:'-1'},{FeeNew:'-2'},{FeeItems:'-5'},{OtherOpenCount:'-1'},
      {FeeNew:'0',FeeNewAmount:'75'},{OtherOpenCount:'0', BuildingCount:'0', ProfCount:'1',OtherOpen:'Synthetic task'},
      {FeeNew:'3',FeeItems:'2'},{Holds:'0.2'}]) {
    assert.equal(task(domain(),{...READY,...fields}).sub,'Needs Verification');
  }
});

test('issuance alone carries a professional without an applicant, never across conflicting parents', () => {
  const D = domain();
  const row = {...READY, ProfType:'Electrical', ProfBusiness:'Example Co', ProfPhone:'6085550101',
    ProfEmail:'trade@example.com', AccelaID1:'99PER', AccelaID2:'00000', AccelaID3:'00001'};
  task(D,row);
  const contacts = Object.values(D.STATE.permits[0].contacts);
  assert.equal(contacts.length,1);
  assert.match(contacts[0][0], /Example Co.*Electrical/);
  assert.equal(contacts[0][2], row.ProfEmail);
  const permits = new Map();
  D.mergeIssuanceRows(permits,[row,{...row,AccelaID3:'00002'}]);
  assert.equal(Object.keys(permits.get(row.RecordID).contacts).length,0);
});

// V's findings on #358 (7.53), each by hand, through the page's own readers and
// combineReports. `add` puts one report's rows in; reports merge in one fixed
// order, so "arrives later" is a second combine with that report added.
const REPORTS = {
  main: ['Permit_Active_Workflow', 'Tablix1'], issuance: ['DashboardPermitIssuance', 'Issuance'], intake: ['DashboardOnlineIntake', 'Intake'],
  issued: ['DashboardIssuedPermits', 'Issued'], certificates: ['DashboardCertificates', 'Certificates'], certificateContacts: ['DashboardCertificateContacts', 'Contacts']};
const BASE = {issuance: {RecordGroup: 'Permitting', RecordType: 'Building', Active: 'Y', Complete: 'N', Task: 'Permit Issuance', ProcessId: '1', StepId: '2',
    Balance: '0', FeeItems: '1', FeeNew: '0', Holds: '0', OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1'},
  intake: {RecordGroup: 'Permitting', RecordType: 'Building', RecordStatus: 'In Process'}, main: {ACTIVE_WORKFLOW: 'Permit Issuance'},
  certificateContacts: {Kind: 'contact', ContactType: 'Applicant', SortOrder: '3'},
  certificates: {RecordType: 'Building', RecordSubType: 'New Construction', RecordCategory: 'Construction', Status: 'Issued', IssuedDate: '2026-12-01T00:00:00',
    FeeState: 'NONE', FeePaid: 'N', CoTaskStatus: '', CoTaskActive: 'Y', CoTaskReopened: 'N', FireTask: 'N', FireApproved: 'N'},
  issued: {RecordGroup: 'Permitting', RecordType: 'Building', Status: 'Issued', IssuedDate: '2026-12-01T00:00:00', Balance: '0'}};
const rowText = o => '<Details ' + Object.entries(o).filter(e => e[1] !== undefined).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />';
function add(D, id, ...rows) {
  const [ns, tag] = REPORTS[id], source = D.REPORT_SOURCES[id];
  source.snapshot = source.parse('<Report xmlns="' + ns + '" Name="' + ns + '" DashboardSource="database"><' + tag + '><Details_Collection>' +
    rows.map(r => rowText({...BASE[id], ...r})).join('') + '</Details_Collection></' + tag + '></Report>', 'test');
}
const people = p => Object.values(p.contacts).concat(Object.values(p.designers)).map(c => c[2]).sort();
const permitOf = (D, id) => D.combineReports().permits.get(id);
const KEY = n => ({AccelaID1: '99PER', AccelaID2: '00000', AccelaID3: n});
const ID = 'BLDRES-2099-00901';

test('7.53: reports that disagree on the record offer nobody from issuance or intake, whichever is known first', () => {
  const bob = {RecordID: ID, ApplicantName: 'Bob Example', ApplicantEmail: 'bob@example.com', IntakeDate: '2026-12-04', FiledDate: '2026-10-01', ...KEY('00001')};
  const zed = {RecordID: ID, FiledDate: '2026-11-01T00:00:00', ApplicantName: 'Zed Example', ApplicantEmail: 'zed@example.com'};
  for (const [later, row, shown] of [['intake', zed, ['zed@example.com']], ['issued', {RecordID: ID}, []]]) {     // shown: with one key
    const D = domain();
    add(D, 'issuance', bob);
    assert.deepEqual(people(permitOf(D, ID)), ['bob@example.com'], 'issuance alone');
    add(D, later, {...row, ...KEY('00999')});
    const p = permitOf(D, ID);
    assert.deepEqual(people(p), [], later);
    assert.equal(D.issuanceStart(p), null, later + ': nor its dates');
    // The same record: both reports speak of it.
    add(D, later, {...row, ...KEY('00001')});
    assert.deepEqual(people(permitOf(D, ID)), ['bob@example.com'].concat(shown).sort(), later + ', one key');
  }
  // The active workflow report keeps its own people beside an Intake row of another record.
  const D = domain();
  add(D, 'main', {RECORD_ID: ID, T_ID1: '99PER', T_ID2: '00000', T_ID3: '00001', PlanReview_STATUS: 'Approved', Prof_Business_Name: 'Acme Example', Prof_Email: 'acme@example.com'});
  add(D, 'intake', {...zed, AppContactName: 'Lee Placeholder', AppContactEmail: 'lee@example.com', ...KEY('00999')});
  assert.deepEqual(people(permitOf(D, ID)), ['acme@example.com']);
  add(D, 'intake', {...zed, ...KEY('00001')}); assert.deepEqual(people(permitOf(D, ID)), ['acme@example.com', 'zed@example.com']);
  // Certificate of Occupancy merges after Intake: the conflict is known only then.
  const C = domain(), CO = 'BLDNRC-2099-00901'; add(C, 'intake', {...zed, RecordID: CO, ...KEY('00001')}); assert.deepEqual(people(permitOf(C, CO)), ['zed@example.com']);
  add(C, 'certificates', {RecordID: CO, ...KEY('00999')}); add(C, 'certificateContacts', {RecordID: CO, Name: 'Sam Test', Email: 'sam@example.com'});
  assert.deepEqual(people(permitOf(C, CO)), ['sam@example.com'], 'Intake and a Certificate of another record');
});

test('7.53: each permit gets its own row\'s people, dates and headings from issuance', () => {
  const D = domain(), ids = Array.from({length: 40}, (_, i) => 'BLDRES-2099-0' + (2000 + i));
  const has = (i, n) => (i >> n) % 2 === 0;               // every mix of applicant and professional
  add(D, 'issuance', ...ids.map((id, i) => ({RecordID: id, FiledDate: '2026-10-' + String(1 + i % 28).padStart(2, '0'), IntakeDate: has(i, 2) ? '2026-11-' + String(1 + i % 28).padStart(2, '0') : undefined,
    ApplicantName: has(i, 0) ? 'Pat Example' : undefined, ApplicantEmail: has(i, 0) ? 'app' + i + '@example.com' : undefined,
    ProfType: has(i, 1) ? 'Electrical' : undefined, ProfBusiness: has(i, 1) ? 'Example Co' : undefined, ProfEmail: has(i, 1) ? 'pro' + i + '@example.com' : undefined})));
  const permits = D.combineReports().permits;
  ids.forEach((id, i) => {
    const p = permits.get(id), day = 1 + i % 28;
    assert.deepEqual(people(p), [has(i, 0) && 'app' + i + '@example.com', has(i, 1) && 'pro' + i + '@example.com'].filter(Boolean), id);
    assert.deepEqual([D.issuanceStart(p).getMonth(), D.issuanceStart(p).getDate(), D.issuanceUsesFiled(p)], has(i, 2) ? [10, day, false] : [9, day, true], id);
    // The heading speaks of its people, so it comes with them (findings on #362).
    assert.equal(p.contact_labels, has(i, 0) || has(i, 1) ? D.CONFIG.INTAKE.LABELS : undefined, id);
  });
});

test('7.53: the issuance clock is the report\'s Intake date, else issuance\'s, else Filed, whatever is loaded', () => {
  const clock = p => { const c = D.recordClock(p, 'issue'); return c.label.trim(); }, D = domain();
  const iss = {RecordID: ID, IntakeDate: '2026-12-04', FiledDate: '2026-10-01'}, intake = {RecordID: ID, FiledDate: '2026-10-01T00:00:00'};
  add(D, 'issuance', iss); const alone = clock(permitOf(D, ID)); assert.match(alone, /^Since intake .*12\/0?4\/2026/);
  add(D, 'intake', intake); assert.equal(clock(permitOf(D, ID)), alone, 'the Intake answer arrives');
  assert.equal(D.recordClock(permitOf(D, ID), 'intakeother').label.includes('10/'), true, 'the Intake queues keep their own clock');
  add(D, 'issuance', {...iss, IntakeDate: undefined}); assert.match(clock(permitOf(D, ID)), /^Since filed .*10\/0?1\/2026/);
  add(D, 'main', {RECORD_ID: ID, PlanReview_STATUS: 'Approved', Intake_STATUS_DATE: '2026-11-20T00:00:00'});
  add(D, 'issuance', iss); assert.match(clock(permitOf(D, ID)), /^Since intake .*11\/20\/2026/, 'the active workflow report\'s own date first');
  add(D, 'issuance', {...iss, IntakeDate: undefined}); assert.match(clock(permitOf(D, ID)), /^Since intake .*11\/20\/2026/, 'and never called Filed');
});

// D-74: issuance names people for the permits the active workflow report does
// not list, which is what 7.53 added them for.
test('D-74: a permit the active workflow report lists has only that report\'s people, late, kept or empty', () => {
  const kay = {RecordID: ID, ApplicantName: 'Kay Example', ApplicantEmail: 'kay@example.com'};
  const main = more => ({RECORD_ID: ID, PlanReview_STATUS: 'Approved', ...more}), D = domain();
  add(D, 'issuance', kay); assert.deepEqual(people(permitOf(D, ID)), ['kay@example.com'], 'main is late, or failed with no copy');
  add(D, 'main', main({Prof_Business_Name: 'Acme Example', Prof_Email: 'acme@example.com'}));
  assert.deepEqual(people(permitOf(D, ID)), ['acme@example.com'], 'main arrives');
  Object.assign(D.REPORT_SOURCES.main, {error: new Error('Synthetic outage')});
  assert.deepEqual(people(permitOf(D, ID)), ['acme@example.com'], 'main fails and keeps its copy');
  add(D, 'main', main()); const p = permitOf(D, ID);
  assert.deepEqual(people(p), [], 'main names nobody'); assert.equal(p.contact_labels, undefined);
  add(D, 'main', {RECORD_ID: 'BLDRES-2099-00902', PlanReview_STATUS: 'Approved'});
  assert.deepEqual(people(permitOf(D, ID)), ['kay@example.com'], 'main no longer lists it');
});

// 7.58 (maintainer, December 26, 2026): a review view gives a permit at Permit
// Issuance the words Online Permits uses, never "Approved" and a stage tag.
test('D-85: at Permit Issuance a review row reads as Online Permits does, with the current amount', () => {
  const row = (issuance, main, current) => {
    const D = domain(current !== false), permits = new Map();
    D.STATE.permits = [];
    if (issuance) D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([Object.assign({}, READY, issuance)])));
    const q = permits.get(READY.RecordID) || D.makePermit(READY.RecordID);
    D.mergeRow(q, Object.assign({RECORD_ID: READY.RecordID, ACTIVE_WORKFLOW: 'Permit Issuance', PlanReview_STATUS: 'Approved',
      ZoningReview_STATUS: 'Approved', BALANCE_DUE: '0'}, main || {}));
    const html = D.renderOneRecord(q);
    const cell = /data-trk="plan"[\s\S]*?<span class="trk-st">([\s\S]*?)<span class="trk-who"/.exec(html)[1];
    assert.doesNotMatch(html.replace(/ (title|data-[a-z-]+)="[^"]*"/g, ''), />Permit Issuance</);
    assert.match(cell, /title="Review status: /);
    return [cell.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|').replace(/^\||\|$/g, ''), /st-pill (st-\w+)/.exec(cell)[1]];
  };
  assert.deepEqual(row({}), ['Ready To Issue', 'st-ok']);
  assert.deepEqual(row({Balance: '355'}, {BALANCE_DUE: '355'}), ['Balance Due|$355', 'st-warn']);
  // The daily report still says $355; the live answer the status rests on says paid.
  assert.deepEqual(row({}, {BALANCE_DUE: '355'}), ['Ready To Issue', 'st-ok']);
  assert.deepEqual(row({Balance: '40'}, {BALANCE_DUE: '355'}), ['Balance Due|$40', 'st-warn']);
  assert.deepEqual(row({Holds: '1'}), ['Needs Verification', 'st-check']);
  assert.deepEqual(row({OtherOpenCount: '1', BuildingCount: '0', ProfCount: '1', OtherOpen: 'Zoning Review'}, {ZoningReview_STATUS: 'In Review'}),
    ['Needs Verification', 'st-check']);
  // A review still open is named, except beside what to verify (7.77: hover text, below).
  assert.deepEqual(row({OtherOpenCount: '1', BuildingCount: '0', ProfCount: '1', OtherOpen: 'Plan Review'}, {PlanReview_STATUS: 'Additional Info Required'}),
    ['Needs Verification', 'st-check']);
  assert.deepEqual(row(null, {PlanReview_STATUS: 'Revision Received', BALANCE_DUE: '355'}), ['Balance Due|$355|Review: Revision Received', 'st-warn']);
  // An old answer never says ready, and its amount is not trusted over the report's.
  assert.deepEqual(row({Balance: '40'}, {BALANCE_DUE: '355'}, false), ['Needs Verification|$355', 'st-check']);
  assert.deepEqual(row({}, {}, false), ['Needs Verification', 'st-check']);
  // No issuance answer for the permit: only what the report says.
  assert.deepEqual(row(null, {BALANCE_DUE: '355'}), ['Balance Due|$355', 'st-warn']);
  assert.deepEqual(row(null), ['At Permit Issuance', 'st-city']);
});

test('D-85: an email from a review view names the amount on the row, never an older one', () => {
  const amount = (balance, current, scope) => {
    const D = domain(current), permits = new Map();
    D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([Object.assign({}, READY, {Balance: balance})])));
    const p = permits.get(READY.RecordID);
    D.mergeRow(p, {RECORD_ID: READY.RecordID, ACTIVE_WORKFLOW: 'Permit Issuance', PlanReview_STATUS: 'Approved', BALANCE_DUE: '355'});
    if (scope === 'other key') p.identity_conflicts = [{keptFrom: 'main', source: 'issuance'}];
    // The built-in review emails pass no scope at all.
    assert.equal(D.emailFields(p, 'main').amount, D.emailFields(p).amount);
    return D.emailFields(p, scope === 'other key' ? undefined : scope).amount;
  };
  assert.equal(amount('40.5', true, 'hist'), '$355');      // its row shows the report's amount
  assert.equal(amount('40.5', true, 'lu'), '$355');
  assert.equal(amount('40.5', true, 'other key'), '$355'); // it may be another permit's amount
  assert.equal(amount('40.5', true), '$40.50');
  assert.equal(amount('0', true), '$0.00');
  assert.equal(amount('40.5', false), '$355');     // the issuance answer is old: the report's
});

// D-97 (maintainer, December 28, 2026): a trade permit is never ready while a
// building permit it is linked to is not issued.
const BUILDING = 'BLDNRC-2099-00900~W~Under Review~99BLD~00000~00900';
function building(D, extra, more) {
  const row = Object.assign({}, READY, {RecordID: 'BLDNRH-2099-00001', AccelaID1: '99AAA', AccelaID2: '00000', AccelaID3: '00001',
    BuildingCount: '1', BuildingNotIssued: BUILDING}, extra), permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([row].concat(more || []))));
  const p = permits.get(row.RecordID);
  D.STATE.permits = Array.from(permits.values());
  D.STATE.byId = permits;
  return p;
}
test('D-97: a permit waiting on its building permit is not ready anywhere, and names and links the building permit', () => {
  const D = domain(), p = building(D), t = D.reviewTasks(p, 'iss')[0], v = D.issuanceVerdict(p);
  assert.equal(t.sub, 'Waiting On Building Permit');
  assert.equal(D.categoryLabel(t.cat, 'issue'), 'Waiting On Building Permit');
  assert.equal(D.categoryLabel(t.cat, 'issue'), 'Waiting On Building Permit');
  assert.equal(v.sub, 'Waiting On Building Permit');
  assert.equal(D.eligibility('issuance', p).state, 'not eligible');
  for (const html of [D.renderOneRecord(p), D.drawerHtml(p, 'issue')]) {
    assert.match(html, /not issued: <span[^>]*><a[^>]*99BLD.{0,500}BLDNRC-2099-00900/);
    assert.doesNotMatch(html, /Ready To Issue/i);
  }
  // In a review view the row says the same, and names the building permit.
  p.ready = true; p.has_plan = true;
  const at = D.issuanceRowStatus(p);
  assert.equal(at.text, 'Waiting On Building Permit');
  assert.match(at.why, /BLDNRC-2099-00900 not issued/);
  // No draft tells the applicant that the permit can be issued or paid for now.
  assert.equal(D.emailChoices('issue', p).some(x => x.rule === 'issue'), false);
});
test('D-97: without a readable answer about building permits, a permit is never ready', () => {
  const sub = extra => { const D = domain(); return D.reviewTasks(building(D, extra), 'iss')[0].sub; };
  assert.equal(sub({BuildingCount: '0', BuildingNotIssued: ''}), 'Ready To Issue');
  assert.equal(sub({BuildingCount: '1', BuildingNotIssued: ''}), 'Ready To Issue');   // the one linked permit is issued
  for (const extra of [{BuildingCount: undefined}, {BuildingCount: 'x'}, {BuildingCount: '0'}, {BuildingNotIssued: 'BLDNRC-2099-00900'},
    {BuildingNotIssued: BUILDING.replace('~W~', '~Z~')}, {BuildingNotIssued: BUILDING + '|x'}, {BuildingCount: '-1', BuildingNotIssued: ''}])
    assert.equal(sub(extra), 'Needs Verification', JSON.stringify(extra));
});
test('D-97: two rows of one permit that name different building permits need verification', () => {
  const D = domain(), p = building(D, {}, [Object.assign({}, READY, {RecordID: 'BLDNRH-2099-00001', StepId: '10',
    AccelaID1: '99AAA', AccelaID2: '00000', AccelaID3: '00001', BuildingCount: '1', BuildingNotIssued: ''})]);
  assert.equal(D.reviewTasks(p, 'iss')[0].blockers, 'Conflicting evidence');
});
test('D-97: a building permit number never opens the wrong record, and its text is escaped', () => {
  const D = domain(), p = building(D, {BuildingNotIssued: BUILDING.replace('Under Review', '&lt;b&gt;x')});
  assert.match(D.renderOneRecord(p), /&lt;b&gt;x/);
  const other = {RecordID: 'BLDNRC-2099-00900', AccelaID1: '99BLD', AccelaID2: '00000', AccelaID3: '00777', ProcessId: '7'};
  const E = domain(), q = building(E, {}, [Object.assign({}, READY, other)]);
  assert.doesNotMatch(E.issuanceTextHtml(q, 'see BLDNRC-2099-00900'), /<a/);
});

test('D-97: Building Code and Zoning never say it is the applicant\'s turn while Permit Issuance is blocked, and Metrics names the stage', () => {
  const D = domain(), p = building(D);
  p.has_plan = true; p.plan_status = 'Approved'; p.plan_cat = 'Permit Ready To Issue'; p.ready = true;
  const t = {track: 'plan', id: 'plan', cat: 'Permit Ready To Issue', sub: null, status: 'Approved'};
  assert.equal(D.drawerWhose(p, t), '');
  delete p.iss_tasks[0].reasons; p.iss_tasks[0].reasons = [];
  assert.equal(D.drawerWhose(p, t), D.issuanceVerdict(p).sub === 'Ready To Issue' ? 'Ready for the applicant' : 'unexpected');
  const m = D.metricsHtml({total: 3, wait: '', ours: 0, applicant: 0, pickup: 3, done: 0, other: 0, unassigned: 0, oursRed: 0, oursYellow: 0,
    doneBlockedBy: {}, byReviewer: {'Pat Reviewer': {ours: 0, applicant: 0, pickup: 3, done: 0, red: 0, items: {}}}, categories: {}}, 'plan');
  assert.match(m, /At Permit Issuance/); assert.doesNotMatch(m, /ready to issue/i);
  // Online Permits counts only the ready ones there, and says so.
  assert.equal(D.pickupLabel('iss'), 'Ready To Issue'); assert.equal(D.pickupLabel('zon'), 'At Permit Issuance'); assert.equal(D.pickupLabel('lu'), '');
});

test('7.66: a banner that names one report still says that another, whose name is part of it, has a problem', () => {
  const D = domain(), x = {state: 'unconfirmed', label: 'Certificate Of Occupancy', text: 'cannot confirm full coverage'};
  assert.equal(D.bannerAlso('Certificate Of Occupancy Contacts could not be loaded.', [x]), 'Certificate Of Occupancy cannot confirm full coverage.');
  assert.equal(D.bannerAlso('Certificate Of Occupancy could not be loaded.', [x]), '');
});

// ---------------------------------------------------------------------------
// 7.73 (D-106): sign permits at Issuance are in Sign/Letter, At Permit
// Issuance. Expected results are written from the maintainer's rule: once the
// Zoning Review is complete and the permit advances to the Issuance task.
const SIGN = 'ZONSGN-2099-00001';
function signPage(over, main, tasks) {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'sign'}; }}});
  const attr = o => '<Details ' + Object.entries(o).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />';
  const wrap = (name, tag, rows) => '<Report xmlns="' + name + '"><' + tag + '><Details_Collection>' + rows.map(attr).join('') + '</Details_Collection></' + tag + '></Report>';
  const now = new Date(), use = (id, text) => Object.assign(D.REPORT_SOURCES[id], {error: null, at: now, readAt: now.getTime(), freshness: 'live', source: 'server',
    requested: true, snapshot: D.REPORT_SOURCES[id].parse(text, 'test')});
  D.STATE.today = now;
  use('main', wrap('Permit_Active_Workflow', 'Tablix1', [Object.assign({RECORD_ID: 'BLDNRC-2099-00001', PlanReview_STATUS: 'In Review'})].concat(main || [])));
  use('tasks', wrap('DashboardWorkflowTasks', 'Tasks', tasks || [{RecordID: 'BLDNRC-2099-00001', ProcessId: 1, StepId: 1, Task: 'Plan Review', Active: 'Y', Complete: 'N'}]));
  if (over) use('issuance', wrap('DashboardPermitIssuance', 'Issuance', [Object.assign({RecordID: SIGN, ProcessId: 1, StepId: 7, Task: 'Issuance', Status: 'In Progress',
    StatusDate: '2099-03-02T00:00:00', RecordGroup: 'Permitting', RecordType: 'Zoning', Active: 'Y', Complete: 'N', Balance: '0', FeeItems: '1', FeeNew: '0', Holds: '0',
    OtherOpenCount: '0', BuildingCount: '0', ProfCount: '1', ZoningStatus: 'Approved', ZoningStatusDate: '2099-03-02T00:00:00', ZoningActionBy: 'Pat Example', IntakeDate: '2099-02-01T00:00:00'}, over)]));
  const data = D.combineReports();
  D.STATE.reports = data.reports; D.STATE.byId = data.permits; D.STATE.permits = Array.from(data.permits.values());
  const p = data.permits.get(SIGN), t = p && D.reviewTasks(p, 'zon')[0];
  return {D, p, at: t ? [t.cat, t.sub] : null, listed: p ? D.REVIEW_TYPES.map(v => v.id).filter(v => D.permitInReviewType(p, v)) : [],
    emails: p ? D.emailChoices('sign', p).filter(x => x.view).map(x => x.label) : []};
}
const OPEN_MAIN = [{RECORD_ID: SIGN, ZoningReview_STATUS: 'Assigned for Review', ZoningReview_STATUS_DATE: '2099-03-01T00:00:00', ACTIVE_WORKFLOW: 'Zoning Review'}];

test('D-106: a sign permit at Issuance is in Sign/Letter only, on At Permit Issuance, with its sub-filter', () => {
  const D = load(), READY = D.CAT_READY;
  const cases = [
    ['paid', {}, READY, 'Ready To Issue', []],
    ['owing', {Balance: '25.00'}, READY, 'Balance Due', ['Sign Permit Balance Due']],
    ['a fee not invoiced', {FeeNew: '1', FeeNewAmount: '40'}, READY, 'Needs Verification', []],
    ['the task named Permit Issuance', {Task: 'Permit Issuance'}, READY, 'Ready To Issue', []],
    ['no Zoning Review reported', {ZoningStatus: '', ZoningStatusDate: '', NoReview: 'Y', NoReviewReason: 'no_tasks'}, READY, 'Ready To Issue', []]];
  for (const [name, over, cat, sub, emails] of cases) {
    const got = signPage(over);
    assert.deepEqual(Array.from(got.listed), ['sign'], name);
    assert.deepEqual(got.at, [cat, sub], name);
    assert.deepEqual(Array.from(got.emails), emails, name);
  }
  assert.equal(signPage(null).p, undefined, 'only this answer lists it');
});

test('D-106: the later answer settles a report that still shows the review open, and an open review keeps its card', () => {
  const D = load();
  assert.deepEqual(signPage({}, OPEN_MAIN).at, [D.CAT_READY, 'Ready To Issue'], 'approved after the report');
  assert.deepEqual(signPage({ZoningStatusDate: '2099-03-01T00:00:00'}, OPEN_MAIN).at, [D.CAT_READY, 'Ready To Issue'], 'approved the same day');
  assert.equal(signPage({ZoningStatusDate: '2099-03-01T00:00:00'}, OPEN_MAIN).p.zon_status, 'Approved');
  // Sent back for review since the issuance answer was read.
  assert.equal(signPage({ZoningStatusDate: '2099-02-20T00:00:00'}, OPEN_MAIN).at[0], D.CAT_NEEDS_REV, 'the report is newer');
  // Both tasks active: the review is not completed.
  const both = signPage({ZoningStatus: 'Additional Info Required', OtherOpenCount: '1', OtherOpen: 'Zoning Review'});
  assert.equal(both.at[0], D.CAT_ON_APPL);
  assert.deepEqual(Array.from(both.listed), ['sign']);
  // The answer names the review active before it has a status, and Assignments did not load.
  const waiting = signPage({ZoningStatus: '', ZoningStatusDate: '', OtherOpenCount: '1', OtherOpen: 'Zoning Review'}, [{RECORD_ID: SIGN, ACTIVE_WORKFLOW: 'Zoning Review', ZoningReview_STATUS: ''}]);
  assert.equal(waiting.at[0], D.CAT_IN_LINE);
  // Sources that name two records: the row may be the other permit's.
  const other = {AccelaID1: '99AAA', AccelaID2: '00000', AccelaID3: '00001'}, mine = {T_ID1: '99BBB', T_ID2: '00000', T_ID3: '00009'};
  assert.equal(signPage(other, [Object.assign({}, OPEN_MAIN[0], mine)]).at[0], D.CAT_NEEDS_REV);
  // A main report that names the stage itself; a building permit's Issuance does not count.
  const named = (id, stage) => { const p = D.makePermit(id); D.mergeRow(p, {RECORD_ID: id, ACTIVE_WORKFLOW: stage, ZoningReview_STATUS: 'Approved'}); return !!p.ready; };
  assert.deepEqual([named(SIGN, 'Issuance'), named(SIGN, 'Zoning Review, Issuance'), named('BLDRES-2099-00001', 'Issuance')], [true, false, false]);
});

// 7.74 (D-107): the same choices in Building Code. Each permit is under the
// one its row names, with and without the issuance answer.
test('D-107: a permit at issuance is under the choice its row shows', () => {
  const D = load(), id = 'BLDNRC-2099-00007';
  assert.deepEqual(Array.from(D.REVIEW_TYPES.filter(v => v.issuanceSubs), v => v.id), ['plan', 'sign']);
  const at = (over, balance) => {
    const p = D.makePermit(id);
    D.mergeRow(p, {RECORD_ID: id, ACTIVE_WORKFLOW: 'Permit Issuance', PlanReview_STATUS: 'Approved', BALANCE_DUE: balance || '0'});
    if (over) { p.has_iss = true; p.iss_tasks = [{evidence: {balance: null}, reasons: over}]; }
    D.STATE.reports = over ? {issuance: {ok: true, at: new Date(), freshness: 'live'}} : {};
    const t = D.reviewTasks(p, 'plan')[0], row = D.issuanceRowStatus(p);
    return [t.cat === D.CAT_READY, D.taskSubChip(t), row.text];
  };
  const why = kind => ({kind, label: 'x', action: 'x', text: 'x'});
  assert.deepEqual(at([why('professional')]), [true, 'Needs Professional', 'Needs Professional']);
  assert.deepEqual(at([why('professional'), why('applicant')]), [true, 'Needs Professional', 'Needs Professional']);
  assert.deepEqual(at([why('professional'), why('building')]), [true, 'Waiting On Building Permit', 'Waiting On Building Permit']);
  assert.deepEqual(at([why('professional'), why('verify')]), [true, 'Needs Verification', 'Needs Verification']);
  assert.deepEqual(at([]), [true, 'Ready To Issue', 'Ready To Issue']);
  assert.deepEqual(at([why('applicant')]), [true, 'Balance Due', 'Balance Due']);
  assert.deepEqual(at([why('verify')]), [true, 'Needs Verification', 'Needs Verification']);
  assert.deepEqual(at([why('building')]), [true, 'Waiting On Building Permit', 'Waiting On Building Permit']);
  assert.deepEqual(at(null, '40'), [true, 'Balance Due', 'Balance Due'], 'the report\'s balance, without evidence');
  assert.deepEqual(at(null), [true, 'Needs Verification', 'At Permit Issuance'], 'never ready without evidence');
});

test('D-107: a message about a balance needs issuance evidence, though the list shows the balance', () => {
  const owing = signPage(null, [{RECORD_ID: SIGN, ZoningReview_STATUS: 'Approved', ACTIVE_WORKFLOW: 'Issuance', BALANCE_DUE: '50'}]);
  assert.equal(owing.D.taskSubChip(owing.D.reviewTasks(owing.p, 'zon')[0]), 'Balance Due');
  assert.deepEqual(Array.from(owing.emails), []);
});

// D-125 (maintainer, December 30, 2026): a building permit is issued to a
// licensed professional, so without one on the record it is not ready.
test('D-125: a permit without a licensed professional is not ready anywhere, and says so once', () => {
  const D = domain(), p = building(D, {BuildingCount: '0', BuildingNotIssued: '', ProfCount: '0', Balance: '40'}), t = D.reviewTasks(p, 'iss')[0];
  assert.equal(t.sub, 'Needs Professional');
  assert.equal(D.categoryLabel(t.cat, 'issue'), 'Needs Professional');
  assert.equal(D.eligibility('issuance', p).state, 'not eligible');
  const row = D.renderOneRecord(p);
  assert.match(row, /Needs Professional<\/span>/);
  assert.match(row, /\$40/);
  assert.doesNotMatch(row, /Ready To Issue|class="trk-c"/);
  assert.match(D.drawerHtml(p, 'issue'), /No licensed professional on the record in Accela/);
  assert.equal(D.listCopyRow ? /Needs Professional \$40$/.test(D.listCopyRow({getAttribute: () => p.record_id}, 'issue')[4]) : true, true);
  // No message asks for payment, or says that it can be issued.
  assert.equal(D.emailChoices('issue', p).some(x => x.rule === 'issue' || x.usesAmount), false);
  p.ready = true; p.has_plan = true;
  assert.equal(D.emailChoices('plan', p).filter(x => D.suggestTemplate(x, p)).length, 0);
});
test('D-125: a count that cannot be read is never ready, and a sign permit is not held', () => {
  const sub = extra => { const D = domain(); return D.reviewTasks(building(D, Object.assign({BuildingCount: '0', BuildingNotIssued: ''}, extra)), 'iss')[0].sub; };
  assert.equal(sub({}), 'Ready To Issue');
  assert.equal(sub({ProfCount: '3'}), 'Ready To Issue');
  for (const ProfCount of [undefined, '', 'x', '-1', '1.5']) assert.equal(sub({ProfCount}), 'Needs Verification', String(ProfCount));
  for (const ProfCount of [undefined, '0']) assert.equal(sub({RecordID: 'ZONSGN-2099-00001', RecordType: 'Zoning', Task: 'Issuance', ProfCount}), 'Ready To Issue');
});
test('D-125: only Online Permits at issuance has the Needs Professional card', () => {
  const D = load();
  assert.deepEqual(Array.from(D.REVIEW_TYPES.filter(v => !(v.hideCategories || []).includes(D.CAT_NO_PROF)), v => v.id), ['issue']);
});
