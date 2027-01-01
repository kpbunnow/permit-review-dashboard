"use strict";
// 7.26 (trial): the Certificate of Occupancy tab. The maintainer's rules
// (docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md) are applied on the page by
// certificateVerdict; these tests hold each rule. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const XML = fs.readFileSync(path.join(__dirname, '../fixtures/certificates_report.xml'), 'utf8');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2099, 3, 1);
  return D;
}
const LINKS = 'ELE-2099-1~New Electrical~Closed~Approved~2099-02-20|' +
  'HVA-2099-2~New HVAC~Closed~CO Approved Closed~2099-02-21|PLU-2099-3~New Plumbing~Closed~CO Approved Open~2099-02-22';
function row(extra) {
  return Object.assign({RecordID: 'BLDNRC-2099-00001', IssuedDate: '2099-01-10T09:00:00', FeeState: 'INVOICED',
    FeePaid: 'Y', CoTaskActive: 'Y', FinalResult: 'Approved', Links: LINKS}, extra || {});
}
const item = (D, extra) => D.certificateItemFromRow(row(extra));

test('a residential permit with every Final approved and the fee paid is ready to issue', () => {
  const D = domain(), t = item(D);
  assert.equal(t.verdict.group, 'ready');
  assert.deepEqual(Array.from(t.verdict.open), []);
  assert.deepEqual(Array.from(t.verdict.flags), []);
  assert.equal(t.status, 'Ready To Issue');
  assert.equal(D.certificateCategory(t)[0], 'Permit Ready To Issue');
});

test('an unpaid fee or a building Final not approved keeps it waiting, and the row says why', () => {
  const D = domain();
  let t = item(D, {FeePaid: 'N'});
  assert.equal(t.verdict.group, 'waiting');
  assert.deepEqual(Array.from(t.verdict.open), ['Certificate fee not paid']);
  t = item(D, {FinalResult: 'Not Approved'});
  assert.deepEqual(Array.from(t.verdict.open), ['Building: latest Final Not Approved']);
  t = item(D, {FinalResult: ''});
  assert.deepEqual(Array.from(t.verdict.open), ['Building: no Final result yet']);
  assert.equal(t.status, 'Waiting: 1 open');
  assert.equal(D.certificateCategory(t)[0], 'Needs Review');
});

test('commercial permits also need the Fire Inspection task approved; no task is flagged', () => {
  const D = domain(), id = 'BLDNCC-2099-00002';
  assert.equal(item(D, {RecordID: id, FireTask: 'Y', FireApproved: 'Y'}).verdict.group, 'ready');
  let t = item(D, {RecordID: id, FireTask: 'Y', FireApproved: 'N'});
  assert.deepEqual(Array.from(t.verdict.open), ['Fire Inspection not approved']);
  t = item(D, {RecordID: id, FireTask: "N", FireApproved: "N"});
  assert.equal(t.verdict.group, 'ready');
  assert.deepEqual(Array.from(t.verdict.flags), ['No Fire Inspection task']);
  for (const blocker of [{FeePaid:'N'}, {FinalResult:'Failed'}]) {
    const held = item(D, {RecordID:id, FireTask:'N', FireApproved:'N', ...blocker});
    assert.equal(held.verdict.group, 'waiting');
    assert.deepEqual(Array.from(held.verdict.flags), ['No Fire Inspection task']);
  }
  // Residential permits never need Fire.
  assert.equal(item(D, {FireTask: 'Y', FireApproved: 'N'}).verdict.group, 'ready');
});

test('a trade with no linked permit is flagged for a check by hand, not held', () => {
  const D = domain();
  const t = item(D, {Links: 'ELE-2099-1~New Electrical~Closed~Approved~2099-02-20|EAR-2099-9~Early Start Program~Closed~~'});
  assert.equal(t.verdict.group, 'ready');
  assert.deepEqual(Array.from(t.verdict.flags), ['No HVAC permit linked', 'No plumbing permit linked']);
  assert.match(t.comments, /^No HVAC permit linked, No plumbing permit linked$/);
});

test('a voided, withdrawn or expired trade permit is flagged and keeps the permit waiting', () => {
  const D = domain();
  for (const status of ['Void', 'Withdrawn', 'Expired']) {
    const t = item(D, {Links: LINKS.replace('Closed~CO Approved Closed', status + '~')});
    assert.equal(t.verdict.group, 'waiting', status);
    assert.deepEqual(Array.from(t.verdict.flags), ['HVAC permit HVA-2099-2 is ' + status]);
    assert.deepEqual(Array.from(t.verdict.open), ['HVAC HVA-2099-2: ' + status + ', cannot be finished']);
  }
});

test('a linked trade Final not approved names that permit', () => {
  const D = domain();
  const t = item(D, {Links: LINKS.replace('Closed~Approved~', 'Issued~Partial Approval~')});
  assert.deepEqual(Array.from(t.verdict.open), ['Electric ELE-2099-1: latest Final Partial Approval']);
});

test('the clean-up group: the task open without an invoiced COO1 fee', () => {
  const D = domain();
  const reasons = {NONE: 'No certificate fee', NEW: 'Certificate fee assessed, not invoiced', OTHER: 'Certificate fee voided or credited'};
  for (const state of Object.keys(reasons)) {
    const t = item(D, {FeeState: state, FeePaid: 'N', FinalResult: ''});
    assert.equal(t.verdict.group, 'cleanup', state);
    assert.equal(t.status, reasons[state]);
    assert.equal(D.certificateCategory(t)[0], 'Other');
  }
});

test('the Links column: malformed entries are counted and flagged, never guessed', () => {
  const D = domain();
  const out = D.parseCertificateLinks('ELE-2099-1~New Electrical~Closed~Approved~2099-02-20|broken|~x~y~z~w||');
  assert.equal(out.links.length, 1);
  assert.equal(out.unreadable, 2);
  assert.equal(out.links[0].trade, 'electrical');
  assert.equal(D.parseCertificateLinks('').links.length, 0);
  const t = item(D, {Links: LINKS + '|broken'});
  assert.ok(Array.from(t.verdict.flags).includes('Some related records could not be read'));
});

test('parses the synthetic answer, merges one item per permit and escapes Full Details', () => {
  const D = domain(), permits = new Map(), rows = D.parseCertificatesXml(XML);
  assert.equal(rows.length, 3);
  const result = D.mergeCertificateRows(permits, rows);
  assert.equal(result.skipped, 0);
  const groups = Array.from(permits.values(), p => p.cof_item.verdict.group);
  assert.deepEqual(groups, ['ready', 'waiting', 'cleanup']);
  const p = permits.get('BLDNCC-2099-00302');
  assert.equal(p.has_cof, true);
  assert.equal(p.address, '200 SAMPLE AVE');
  // The Early Start record is shown but not counted as a trade.
  const html = D.certificateDetailHtml(p);
  // 7.43: non-trade records are listed apart, not counted.
  assert.match(html, /Other related records \(not counted\)[\s\S]*Early Start/);
  assert.match(html, /HVAC permit HVA-2099-00322 is Withdrawn/);
  assert.match(html, /No plumbing permit linked/);
  const evil = D.certificateItemFromRow(row({Links: 'X<b>~New Electrical~<i>~<s>~'}));
  const q = {cof_item: evil};
  assert.doesNotMatch(D.certificateDetailHtml(q), /<b>|<i>|<s>/);
});

test('rows outside BLDNRC and BLDNCC are not this tab\'s', () => {
  const D = domain();
  const other = XML.replace('BLDNRC-2099-00303', 'BLDRES-2099-00303');
  assert.equal(D.parseCertificatesXml(other).length, 2);
});

test('CO1: unreadable evidence cannot produce Ready or give an instruction to close a task', () => {
  const D = domain();
  for (const extra of [{Links:LINKS + '|broken'}, {Links:'SYNTH~~Issued~Failed~2026-01-02'},
    {Links:LINKS.replace('Electrical~Closed','Electrical~')}, {IssuedDate:'2099-02-29'},
    {FeeState:'UNKNOWN'}, {RecordID:'BLDNCC-SYN',FireTask:'?',FireApproved:'Y'}]) {
    const t = item(D, extra);
    assert.equal(t.verdict.group,'waiting',JSON.stringify(extra));
    assert.doesNotMatch(D.certificateDetailHtml({cof_item:t}),/Ready To Issue\.|close the task/i);
  }
});

test('CO1: a repeated record number must not discard a different permit or a failed Final', () => {
  const D = domain();
  const first = XML.match(/<Details RecordID="BLDNRC[^>]+\/>/)[0];
  const second = first.replace('BLDNRC','bldnrc').replace('00301" FeeState','00399" FeeState').replace('FinalResult="Approved"','FinalResult="Failed"');
  assert.throws(() => D.parseCertificatesXml(XML.replace(first,first+second)), /duplicate|repeated/i);
});

test('CO1: time, coverage and identity can revoke both actionable groups without losing the underlying facts', () => {
  const D = domain(), now = D.parseDate('2099-02-02'), meta = {ok:true, at:now, freshness:'live'};
  const current = extra => D.certificateDataCurrent({certificates:{...meta,...extra}},now);
  assert.equal(current({}), true);
  for (const extra of [{at:D.parseDate('2099-01-01')},{at:D.parseDate('2099-03-01')},
    {source:'file'}, {partial:true}, {freshness:'unknown'}, {ok:false,stale:true}]) assert.equal(current(extra),false);
  for (const t of [item(D),item(D,{FeeState:'NONE',FeePaid:'N'})]) {
    const original=t.status;
    D.setCertificateVerdict(t,true,true);
    assert.equal(t.verdict.group,'waiting');
    assert.match(t.comments,/conflicting Accela IDs/);
    D.setCertificateVerdict(t,false,false);
    assert.match(t.comments,/Refresh/);
    D.setCertificateVerdict(t,true,false);
    assert.equal(t.status,original);
  }
});

test('an uncertain or contradictory reopening holds both issuance and clean-up', () => {
  const D = domain();
  for (const FeeState of ['INVOICED', 'NONE']) {
    for (const CoTaskReopened of ['U', '?', 'Y']) {
      const t = item(D, {FeeState, FeePaid: FeeState === 'NONE' ? 'N' : 'Y',
        CoTaskReopened, CoTaskActive: CoTaskReopened === 'Y' ? 'N' : 'Y'});
      assert.equal(t.verdict.group, 'waiting');
      assert.deepEqual(Array.from(t.verdict.open), ['Verify certificate task order in Accela']);
      assert.equal(t.verdict.flags.length, 0);
    }
  }
});

// 7.41: staff asked for three changes to the tab (synthetic data only).
const CONTACTS = fs.readFileSync(path.join(__dirname, '../fixtures/certificate_contacts.xml'), 'utf8');

test('7.41: the listed permits get their contacts; other permits are never added', () => {
  const D = domain(), permits = new Map();
  D.mergeCertificateRows(permits, D.parseCertificatesXml(XML));
  const rows = D.parseCertificateContactsXml(CONTACTS);
  D.mergeCertificateContactRows(permits, rows);
  assert.equal(permits.has('ZZZ-2099-00999'), false);
  const one = permits.get('BLDNRC-2099-00301'), two = permits.get('BLDNCC-2099-00302');
  // The contractor named twice (as professional and applicant) is one person.
  assert.equal(Object.keys(one.contacts).length, 2);
  assert.ok(Object.keys(two.contacts).length >= 1);
  assert.equal(Object.keys(permits.get('BLDNRC-2099-00303').contacts || {}).length, 0);
  // A refresh adds no second copy.
  D.mergeCertificateContactRows(permits, rows);
  assert.equal(Object.keys(one.contacts).length, 2);
  const html = D.drawerHtml(one, 'co');
  assert.match(html, /Pat Example/);
  assert.doesNotMatch(html, /No contact on file/);
});

test('7.41: the companion loads with the tab and before the Issued contacts', () => {
  const D = domain();
  assert.deepEqual(Array.from(D.reportsInSection('bcr', 'co')), ['certificates', 'certificateContacts']);
  const order = Object.keys(D.REPORT_SOURCES);
  assert.ok(order.indexOf('certificateContacts') < order.indexOf('issuedContacts'));
});

test('7.41: Days count from the certificate task start, or from issue when it is not reported', () => {
  const D = domain();
  let t = item(D, {CoTaskStart: '2099-02-15T08:00:00'});
  assert.equal(D.fmtDate(t.date), D.fmtDate(new Date(2099, 1, 15)));
  assert.equal(D.fmtDate(t.issued), D.fmtDate(new Date(2099, 0, 10)));
  assert.match(D.certificateDetailHtml({cof_item: t}), /Task Active Since<\/dt><dd>/);
  t = item(D);
  assert.equal(D.fmtDate(t.date), D.fmtDate(new Date(2099, 0, 10)));
  assert.match(D.certificateDetailHtml({cof_item: t}), /days are counted from issue/);
  // A missing task start is not a reason to hold or flag the permit.
  assert.equal(t.verdict.group, 'ready');
  assert.deepEqual(Array.from(t.verdict.flags), []);
});

test('7.41: Full Details names the inspector of each Final', () => {
  const D = domain();
  const links = 'ELE-2099-1~New Electrical~Closed~Approved~2099-02-20~Sam Test|' +
    'HVA-2099-2~New HVAC~Closed~CO Approved Closed~2099-02-21~Lee Placeholder|PLU-2099-3~New Plumbing~Closed~CO Approved Open~2099-02-22';
  const out = D.parseCertificateLinks(links);
  assert.equal(out.unreadable, 0);
  assert.deepEqual(Array.from(out.links, l => l.inspector), ['Sam Test', 'Lee Placeholder', '']);
  assert.equal(D.parseCertificateLinks('A~b~c~d~e~f~g').unreadable, 1);
  const t = item(D, {Links: links, FinalInspector: 'Alex <Sample>'});
  assert.equal(t.verdict.group, 'ready');
  const html = D.certificateDetailHtml({cof_item: t});
  assert.match(html, /Inspector<\/th>/);
  assert.match(html, /Sam Test/);
  assert.match(html, /Lee Placeholder/);
  assert.match(html, /Alex &lt;Sample&gt;/);
});

test('7.43: Full Details is one sign-off table: Building, Electric, Plumbing, HVAC, then Fire', () => {
  const D = domain();
  const links = 'ELE-2099-1~New Electrical~Closed~Approved~2099-02-20~Sam Test|' +
    'HVA-2099-2~New HVAC~Closed~CO Approved Closed~2099-02-21~Lee Placeholder|EAR-2099-9~Early Start~Closed~~';
  const t = D.certificateItemFromRow(row({RecordID: 'BLDNCC-2099-00009', Links: links, FinalInspector: 'Alex Sample',
    FireTask: 'Y', FireApproved: 'Y', FireStatus: 'Approved', FireDate: '2099-02-25T09:00:00', FireInspector: 'Pat <Example>'}));
  const html = D.certificateDetailHtml({record_id: 'BLDNCC-2099-00009', cof_item: t});
  const table = html.slice(html.indexOf('cof-signoff'), html.indexOf('</table>', html.indexOf('cof-signoff')));
  const labels = Array.from(table.matchAll(/<th scope="row">([^<]*)<\/th>/g), m => m[1]);
  assert.deepEqual(labels, ['Building', 'Electric', 'Plumbing', 'HVAC', 'Fire']);
  assert.match(table, /Building<\/th><td data-label="Record">BLDNCC-2099-00009/);
  assert.match(table, /Alex Sample/);
  assert.match(table, /No plumbing permit linked/);
  // 7.98: Fire is a task of the building permit, so its row names that permit.
  assert.match(table, /Fire<\/th><td data-label="Record">BLDNCC-2099-00009<span class="rd-sub">Workflow Task<\/span>/);
  assert.match(table, /Fire<\/th>[\s\S]*Approved[\s\S]*Pat &lt;Example&gt;/);
  assert.doesNotMatch(table, /Early Start/);
  assert.match(html, /Other related records \(not counted\)[\s\S]*EAR-2099-9/);
  // The old separate lines are gone.
  assert.doesNotMatch(html, /<dt>Fire Inspection<\/dt>|<dt>Building Final<\/dt>/);
  // A residential permit with no Fire task has no Fire row.
  const r = D.certificateItemFromRow(row());
  assert.doesNotMatch(D.certificateDetailHtml({cof_item: r}), /<th scope="row">Fire<\/th>/);
});

test('7.43: the task start says when it was read from the step before', () => {
  const D = domain();
  const t = item(D, {CoTaskStart: '2099-03-01T15:00:00', CoTaskStartFrom: 'P'});
  assert.equal(D.fmtDate(t.date), D.fmtDate(new Date(2099, 2, 1)));
  assert.match(D.certificateDetailHtml({cof_item: t}), /estimated from the latest completed earlier workflow step/);
  const u = item(D, {CoTaskStart: '2099-03-01T15:00:00', CoTaskStartFrom: 'T'});
  assert.doesNotMatch(D.certificateDetailHtml({cof_item: u}), /earlier workflow step/);
});

test('clean-up needs positive evidence of an active certificate task', () => {
  const D = domain();
  for (const CoTaskActive of ['N', '', '?', undefined]) {
    const t = item(D, {CoTaskActive, FeeState: 'NONE', FeePaid: 'N'});
    assert.equal(t.verdict.group, 'waiting');
    assert.doesNotMatch(D.certificateDetailHtml({cof_item: t}), /close the task/i);
  }
  const inactive = item(D, {CoTaskActive: 'N', CoTaskStart: '2099-02-01'});
  assert.equal(inactive.verdict.group, 'ready', 'invoiced permits have separate rules');
  assert.equal(inactive.date, inactive.issued, 'an inactive task cannot supply an activation date');
});

test('commercial Fire evidence agrees across the decision and sign-off table', () => {
  const D = domain(), RecordID = 'BLDNCC-2099-00991';
  const fire = (FireTask, FireApproved, FireStatus) => item(D, {RecordID, FireTask, FireApproved, FireStatus});
  assert.match(fire('Y', 'N', 'Pending').comments, /Fire Inspection not approved \(Pending\)/);
  assert.equal(fire('Y', 'Y', 'approved ').verdict.group, 'ready');
  for (const t of [fire('N', 'N', 'Pending'), fire('Y', 'Y', 'Pending'), fire('Y', 'N', 'Approved')]) {
    assert.equal(t.verdict.group, 'waiting');
    assert.match(t.comments, /Verify Fire Inspection/);
  }
});

test('7.81: a ready permit counts its days from the day its status was set, any other from the task start', () => {
  const D = domain(), day = d => D.fmtDate(d);
  const at = {CoTaskStatus: 'In Process', CoTaskStatusDate: '2099-03-20', CoTaskStart: '2099-02-01T08:00:00', CoTaskStartFrom: 'T'};
  const t = item(D, at);
  assert.equal(t.status, 'In Process');
  assert.deepEqual([day(t.date), day(D.reviewTasks({has_cof: true, cof_item: t}, 'cof')[0].date)], ['03/20/2099', '03/20/2099']);
  assert.match(D.certificateDetailHtml({cof_item: t}), /Task Active Since<\/dt><dd>02\/01\/2099/);
  // Not ready, a copy that is not current, no status or no status date: the task start.
  const start = [item(D, Object.assign({}, at, {FinalResult: ''})), item(D, Object.assign({}, at, {CoTaskStatus: ''})),
    item(D, Object.assign({}, at, {CoTaskStatusDate: ''}))];
  for (const x of start) assert.equal(day(x.date), '02/01/2099');
  D.setCertificateVerdict(t, false, false);
  assert.equal(day(t.date), '02/01/2099');
  D.setCertificateVerdict(t, true, false);
  assert.equal(day(t.date), '03/20/2099', 'and back');
  // Completed before with no start: the status date is known, so days are counted and nothing says they are not.
  const again = item(D, Object.assign({}, at, {CoTaskStart: '', CoTaskStartFrom: '', CoTaskReopened: 'Y'}));
  assert.equal(day(again.date), '03/20/2099');
  assert.doesNotMatch(again.comments, /start date not reported/);
  assert.doesNotMatch(D.certificateDetailHtml({cof_item: again}), /no days are counted/);
});

test('unreadable links cannot support a claim that a trade is missing', () => {
  const D = domain(), t = item(D, {Links: 'broken'});
  const html = D.certificateDetailHtml({cof_item: t});
  assert.doesNotMatch(html, /permit linked/);
  assert.match(html, /Link unknown/);
});

test('the certificate age explains which date staff are reading, even on fallback', () => {
  const D = domain(), permits = new Map();
  D.mergeCertificateRows(permits, D.parseCertificatesXml(XML));
  const clocks = Array.from(permits.values(), p => D.recordClock(p, 'co'));
  // 7.81: the first is ready with a dated status.
  assert.equal(clocks[0].from, 'the certificate task status date, 03/03/2099');
  assert.match(clocks[1].from, /earlier workflow step/);
  assert.match(clocks[2].from, /issue date/);
  for (const clock of clocks) assert.doesNotMatch(clock.label, /Since status/);
});

test('7.59: each related permit, and the permit itself, opens its own record in Accela', () => {
  const D = domain();
  const links = 'ELE-2099-1~New Electrical~Closed~Approved~2099-02-20~Sam Test~99BLD~00000~00011|' +
    'HVA-2099-2~New HVAC~Issued~~~~99BLD~00000~00022|PLU-2099-3~New Plumbing~Closed~Approved~2099-02-22~|' +
    'EAR-2099-9~Early Start~Closed~~~~99BLD~00000~00099';
  const t = item(D, {Links: links});
  assert.equal(D.parseCertificateLinks(links).unreadable, 0);
  const html = D.certificateDetailHtml({record_id: 'BLDNRC-2099-00001', accela_id1: '99BLD', accela_id2: '00000', accela_id3: '00001', cof_item: t});
  const seen = Array.from(html.matchAll(/<a class="pid" href="([^"]*)"[^>]*>([^<]*)<\/a>/g),
    m => [m[2], /ID1=([^&]*)&amp;ID2=([^&]*)&amp;ID3=([^&]*)/.exec(m[1]).slice(1).join('-')]);
  assert.deepEqual(seen, [['BLDNRC-2099-00001', '99BLD-00000-00001'], ['ELE-2099-1', '99BLD-00000-00011'],
    ['HVA-2099-2', '99BLD-00000-00022'], ['EAR-2099-9', '99BLD-00000-00099']]);
  assert.match(html, /<td data-label="Record">PLU-2099-3<\/td>/);   // no key: its number, never a guessed link
});

test('7.59: a record number typed in a comment links to that record when it is loaded', () => {
  const D = domain(), key = n => ({accela_id1: '99BLD', accela_id2: '00000', accela_id3: n});
  D.STATE.byId = new Map([['BLDNCC-2099-00007', Object.assign({record_id: 'BLDNCC-2099-00007'}, key('00007'))],
    ['LNDUSE-2099-00001', Object.assign({record_id: 'LNDUSE-2099-00001'}, key('00001'))], ['BLDNRC-2099-00005', {record_id: 'BLDNRC-2099-00005'}]]);
  const links = html => Array.from(html.matchAll(/<a class="pid" href="[^"]*ID3=(\d+)[^"]*"[^>]*>([^<]*)<\/a>/g), m => m[1] + ' ' + m[2]);
  const html = D.linkedTextHtml('See <b>bldncc-2099-00007</b>, BLDNRC-2099-00005, BLDNRC-2099-00006 & LNDUSE-2099-00001', 'LNDUSE-2099-00001');
  assert.deepEqual(links(html), ['00007 BLDNCC-2099-00007']);
  assert.equal(html.replace(/<\/?(?:a|span)[^>]*>/g, ''), 'See &lt;b&gt;BLDNCC-2099-00007&lt;/b&gt;, BLDNRC-2099-00005, BLDNRC-2099-00006 &amp; LNDUSE-2099-00001');
  for (const other of ['BLDNCC-2099-00007-A', 'BLDNCC-2099-000071234', 'XBLDNCC-2099-00007B', 'BLDNCC-2099-00007_2'])
    assert.equal(D.linkedTextHtml(other), other);
  assert.deepEqual(links(D.linkedTextHtml('BLDNCC-2099-00007 - see plans, BLDNCC-2099-00007.')), ['00007 BLDNCC-2099-00007', '00007 BLDNCC-2099-00007']);
  // A related permit that is loaded with another key: no link to either.
  const t = item(D, {Links: 'BLDNCC-2099-00007~Commercial~Issued~~~~99BLD~00000~00008'});
  const other = D.certificateDetailHtml({record_id: 'BLDNRC-2099-00001', cof_item: t});
  assert.match(other, />BLDNCC-2099-00007</); assert.deepEqual(links(other), []);
  assert.equal(D.linkedTextHtml(null), '');
  assert.equal(D.permitNumberHtml('<x>'), '&lt;x&gt;');
});

// ---- 7.78 (D-111): the certificate task's own status and comment -----------
const task = (D, extra) => item(D, Object.assign({CoTaskStatus: 'In Process', CoTaskStatusDate: '2099-03-20',
  CoTaskBy: 'Pat Example', CoTaskComment: 'Easement <pending>'}, extra || {}));

test('a ready permit has one status, its task\'s own, with the comment under it and the person as Staff', () => {
  const D = domain(), t = task(D, {Links: ''});
  const p = {record_id: 'BLDNRC-2099-00001', has_cof: true, cof_item: t, contacts: {}, designers: {}};
  const row = D.reviewTasks(p, 'cof')[0];
  assert.equal(row.actionBy, 'Pat Example');
  assert.equal(D.taskStaff(row), 'Pat Example');
  assert.equal(row.rev, '', 'the person who set a status is not its assignee');
  const html = D.renderOneRecord(p);
  assert.match(html, /class="st-pill st-city" title="[^"]*In Process, set 03\/20\/2099 by Pat Example">In Process</);
  assert.equal((html.match(/st-pill/g) || []).length, 1, 'one status on the row');
  assert.equal((html.match(/class="trk-c"/g) || []).length, 1, 'one line under it');
  assert.match(html, /Easement &lt;pending&gt;; No electrical permit linked, No HVAC permit linked/);
  assert.doesNotMatch(html, /check by hand/i);
  assert.match(D.certificateNoteHtml(p), /In Process, set 03\/20\/2099 by Pat Example[\s\S]*Easement &lt;pending&gt;/);
  assert.equal(t.status, 'In Process');
});

test('what is open comes before the comment, so a long comment never folds it away', () => {
  const D = domain(), t = task(D, {CoTaskComment: 'word '.repeat(60).trim(), FeePaid: 'N'});
  assert.match(t.comments, /^Certificate fee not paid; word word/);
  assert.equal(t.status, 'Waiting: 1 open');
  assert.match(D.certificateStatusTitle(t), /In Process/);
});

test('each ready permit has exactly one choice, a waiting one none', () => {
  const D = domain(), long = 'Long status '.repeat(9).trim();
  assert.equal(task(D, {CoTaskStatus: '', CoTaskComment: ''}).actionBy, '', 'a name without a status or comment is nobody\'s action');
  for (const [status, active, sub, says] of [['', 'Y', 'co-none', 'Ready To Issue'], ['', 'N', 'co-idle', 'Ready To Issue'],
    ['in  process', 'Y', 'co:in process', 'In Process'], ['Ready to Issue', 'Y', 'co:ready to issue', 'Ready To Issue'],
    ['Partial CoO Issued', 'N', 'co:partial coo issued', 'Partial CoO Issued'], ['Some New Status', 'Y', 'co:some new status', 'Some New Status'],
    [long, 'Y', ('co:' + long.toLowerCase()).slice(0, 80), long]]) {
    const t = task(D, {CoTaskStatus: status, CoTaskActive: active});
    assert.equal(t.verdict.group, 'ready', status);
    assert.equal(t.chip, sub);
    assert.equal(t.status, says);
    assert.equal(/Task Not Active/.test(t.comments), sub === 'co-idle', 'the row says that there is no active task');
    const p = {record_id: 'BLDNRC-2099-00001', has_cof: true, cof_item: t, contacts: {}, designers: {}};
    assert.match(D.recordSearchText(p), /ready to issue/i, 'the card finds it, whatever its status: ' + status);
    assert.equal(D.subChipCard(sub), D.CAT_READY);
    assert.ok(D.certificateSubs([{cof_item: t}]).some(s => s.value === sub), 'the Show row has ' + sub);
  }
  assert.equal(task(D, {FeePaid: 'N'}).chip, '');
  assert.equal(D.certificateStatusTitle(task(D, {FeePaid: 'N', CoTaskStatus: '', CoTaskActive: 'N'})), '', 'most waiting tasks are not active yet');
});

test('7.81: with nothing open, a settled task status is Clean-Up; it says what to do and counts from that status', () => {
  const D = domain(), day = d => D.fmtDate(d);
  for (const [raw, says] of [['Issued', 'Issued'], ['no  coo required', 'No CoO Required'], ['Closed', 'Closed'], ['VOID', 'VOID']]) {
    const t = task(D, {CoTaskStatus: raw, CoTaskStart: '2099-02-01T08:00:00', CoTaskStartFrom: 'T'});
    assert.deepEqual([t.verdict.group, t.status, t.chip, day(t.date)], ['cleanup', says, '', '03/20/2099']);
    assert.equal(D.certificateCategory(t)[0], 'Other');
    const html = D.certificateDetailHtml({cof_item: t});
    assert.match(html, /not completed in Accela\. Complete it there, or correct the status/);
    assert.doesNotMatch(html, /Ready To Issue|without an invoiced/);
    // Something still open keeps it waiting; an old copy never says to complete it.
    assert.equal(task(D, {CoTaskStatus: raw, FeePaid: 'N'}).verdict.group, 'waiting');
    D.setCertificateVerdict(t, false, false);
    assert.equal(t.verdict.group, 'waiting');
  }
});

test('the choices stay in their own view, and a saved one is kept or refused', () => {
  const D = domain(), co = D.reviewTypeDef('co'), plan = D.reviewTypeDef('plan');
  assert.equal(D.subChipOpen('co:in process', co, [D.CAT_READY]), true);
  assert.equal(D.subChipOpen('co:in process', co, []), false);
  assert.equal(D.subChipOpen('co:in process', plan, [D.CAT_READY]), false);
  assert.equal(D.subChipOpen('Balance Due', co, [D.CAT_READY]), false);
  assert.equal(D.subChipOpen('Balance Due', plan, [D.CAT_READY]), true);
  const saved = v => Array.from(D.normalizeSavedFilters({rt: 'co', cats: [D.CAT_READY], needSubs: v}).needSubs);
  assert.deepEqual(saved(['co:in process', 'co:', 'nonsense', 'co:' + 'x'.repeat(200), 5]), ['co:in process']);
  assert.equal(D.subChipLabel('co:odd status'), 'Odd Status');
  assert.equal(D.subChipLabel('co:no coo required'), 'No CoO Required');
});

test('a trade permit that is open and flagged is said once', () => {
  const D = domain(), t = item(D, {Links: LINKS.replace('HVA-2099-2~New HVAC~Closed', 'HVA-2099-2~New HVAC~Void')});
  assert.equal(t.comments, 'HVAC HVA-2099-2: Void, cannot be finished');
});

test('Full Details keeps the inactive task warning even when all trade permits passed', () => {
  const D = domain(), permits = new Map();
  D.mergeCertificateRows(permits, [row({CoTaskActive:'N'})]);
  const p = permits.values().next().value;
  assert.equal(p.cof_item.verdict.group, 'ready');
  assert.deepEqual(Array.from(p.cof_item.verdict.flags), []);
  const html = D.drawerHtml(p, 'co');
  assert.doesNotMatch(html, /Nothing flagged/);
  assert.match(html, /Check By Hand \(1\)[\s\S]*Task Not Active/);
});
