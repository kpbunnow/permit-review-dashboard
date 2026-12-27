// TRIAL-96-G: building plans approved at a Site Plan record's location, as the
// page reads and says them. Synthetic answers only.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./harness.js');
const plain = v => JSON.parse(JSON.stringify(v));

const SITE = 'LNDSPR-2099-00001';
const row = o => Object.assign({RecordID: SITE, SiteID1: '99AAA', SiteID2: '00000', SiteID3: '00001', Result: 'approved', PermitID: 'BLDNRC-2099-00001',
  PermitID1: '99BBB', PermitID2: '00000', PermitID3: '00001', PermitStatus: 'Issued', PermitOpened: '2099-02-01', ApprovedOn: '2099-04-02',
  Place: 'parcel and address', Work: 'New storage building'}, o);
const NONE = {Result: 'none', PermitID: '', PermitID1: '', PermitID2: '', PermitID3: '', Work: '', Place: '', ApprovedOn: '', PermitStatus: '', PermitOpened: ''};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const xml = (rows, ns) => '<Report xmlns="' + (ns || 'DashboardSiteApprovals') + '" Name="x" DashboardSource="database"><Approvals><Details_Collection>' +
  rows.map(r => '<Details ' + Object.entries(r).filter(e => e[1]).map(([k, v]) => k + '="' + esc(v) + '"').join(' ') + '/>').join('') +
  '</Details_Collection></Approvals></Report>';
const task = o => Object.assign({RecordId: SITE, TID1: '99AAA', TID2: '00000', TID3: '00001', Task: 'Planning Review', IsActive: 'Y', IsComplete: 'N',
  TaskStatus: 'In Review', DateStatus: '2099-03-02', Description: 'Storage building behind the shop'}, o);

function merged(rows, tasks){
  const D = load(), permits = new Map();
  D.mergeLandUseRows(permits, tasks || [task()]);
  const info = D.mergeSiteApprovalRows(permits, D.parseSiteApprovalsXml(xml(rows)));
  D.STATE.reports = {siteApprovals: {ok: true, at: new Date(), requested: true}};
  return {D, p: permits.get(SITE), permits, info};
}
const words = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('an approved permit is named on the row with its own Accela link, and never called this record\'s permit', () => {
  const {D, p} = merged([row()]);
  const html = D.siteApprovalTagHtml(p);
  assert.match(words(html), /^Plan approved here: BLDNRC-2099-00001$/);
  assert.match(html, /&amp;ID1=99BBB&amp;ID2=00000&amp;ID3=00001&amp;/);
  assert.match(html, /may be another project/);
});

test('several: the newest approval is named and the rest are counted', () => {
  const {D, p} = merged([row(), row({PermitID: 'BLDNCC-2099-00002', PermitID3: '00002', ApprovedOn: '2099-05-01'})]);
  assert.equal(words(D.siteApprovalTagHtml(p)), 'Plan approved here: BLDNCC-2099-00002 +1');
});

test('only an approved permit puts a notice on the row; the others are in Full details, each saying why', () => {
  const {D, p} = merged([row({Result: 'check', Reason: 'other_address', Place: 'parcel, another address'}),
    row({Result: 'check', Reason: 'permit_unclear', PermitID: 'BLDNRC-2099-00002', PermitID3: '00002'}),
    row({Result: 'older', PermitID: 'BLDNRC-2099-00003', PermitID3: '00003', Conditions: 'Y'})]);
  assert.equal(D.siteApprovalTagHtml(p), '');
  assert.equal(D.siteApprovalCount([p]), 0);
  const rows = D.siteApprovalsHtml(p).split('<tr').map(r => words('<tr' + r));
  const of = id => rows.find(r => r.includes(id));
  assert.match(of('00001'), /Same parcel, different address Check: often another project/);
  assert.match(of('00002'), /Check in Accela: its approval or status is not certain/);
  assert.match(of('00003'), /Approved 4\/0?2\/2099 with conditions|Approved 04\/02\/2099 with conditions/);
  assert.match(of('00003'), /Approved before this Site Plan was opened/);
  assert.match(words(D.siteApprovalsHtml(p)), /No building plan is known to be approved here/);
});

test('Full details puts this record\'s description above the permit\'s, both escaped', () => {
  const {D, p} = merged([row({Work: '<img src=x onerror=alert(1)>'})]);
  const html = D.siteApprovalsHtml(p);
  assert.ok(html.indexOf('Storage building behind the shop') < html.indexOf('&lt;img src=x'));
  assert.doesNotMatch(html, /<img/);
  assert.match(words(html), /A building plan is approved at this location\. The same place is not always the same project/);
});

test('none, not comparable, not in the answer, loading and failed each say so, and never "none found" wrongly', () => {
  const none = merged([row(NONE)]);
  assert.match(words(none.D.siteApprovalsHtml(none.p)), /^None found\. A permit entered under another address and parcel would not be found\.$/);
  const unable = merged([row(Object.assign({}, NONE, {Result: 'unable', Reason: 'location_missing'}))]);
  assert.match(words(unable.D.siteApprovalsHtml(unable.p)), /could not be compared fully/);
  assert.doesNotMatch(words(unable.D.siteApprovalsHtml(unable.p)), /None found/);
  const {D, p} = merged([]);
  assert.match(D.siteApprovalsHtml(p), /could not be checked for building plans/);
  D.STATE.reports.siteApprovals = {loading: true, requested: true};
  assert.match(D.siteApprovalsHtml(p), /Looking for building plans/);
  D.STATE.reports.siteApprovals = {ok: false, error: 'HTTP 502', requested: true};
  assert.match(D.siteApprovalsHtml(p), /could not be loaded/);
  assert.doesNotMatch(D.siteApprovalsHtml(p), /None found/);
});

test('a copy that could not be refreshed, or is old, says so beside what it found and beside "None found"', () => {
  for (const r of [row(), row(NONE)]) {
    const {D, p} = merged([r]), good = {ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live', schema: 1};
    D.STATE.reports = {siteApprovals: good};
    assert.doesNotMatch(D.siteApprovalsHtml(p), /out of date/);
    for (const bad of [{ok: false, stale: true, error: 'HTTP 502'}, {at: new Date(Date.now() - 5 * 3600e3)}]) {
      D.STATE.reports = {siteApprovals: Object.assign({}, good, bad)};
      assert.match(words(D.siteApprovalsHtml(p)), /^This may be out of date\. Building plans at Site Plan locations /);
    }
    D.STATE.reports = {siteApprovals: Object.assign({}, good, {loading: true})};
    assert.doesNotMatch(D.siteApprovalsHtml(p), /out of date/, 'a refresh over a good copy is no gap');
  }
});

test('a permit is given only to the record it was matched to: not to another key, an unlisted record or a Building Code permit', () => {
  const other = merged([row({SiteID3: '00009'})]);
  assert.equal(other.p.site_approvals, undefined);
  assert.equal(other.info.skipped, 1);
  const unlisted = merged([row({RecordID: 'LNDSPR-2099-00404'})]);
  assert.equal(unlisted.permits.size, 1, 'a companion adds no record');
  const {D} = other, permits = new Map([[SITE, {record_id: SITE, has_plan: true}]]);
  assert.equal(D.mergeSiteApprovalRows(permits, [row()]).skipped, 1);
});

test('an answer that cannot be trusted is refused whole', () => {
  const D = load(), read = (rows, ns) => () => D.parseSiteApprovalsXml(xml(rows, ns));
  assert.throws(read([row()], 'DashboardSomethingElse'));
  assert.throws(read([row({Result: 'match'})]), /unknown result/);
  assert.throws(read([row({PermitID: ''})]), /which permit/);
  assert.throws(read([row({Result: 'none'})]), /which permit/);
  assert.throws(read([row(), row()]), /listed twice/);
  assert.throws(read([row({RecordID: ''})]), /RecordID/);
});

test('the queue counts open records with an approved permit, and lists exactly those', () => {
  const two = [task(), task({RecordId: 'LNDUSE-2099-00002', TID3: '00002'}), task({RecordId: 'LNDUSE-2099-00003', TID3: '00003', RecordStatus: 'Closed'})];
  const {D, permits} = merged([row(), row(Object.assign({}, NONE, {RecordID: 'LNDUSE-2099-00002', SiteID3: '00002'})),
    row({RecordID: 'LNDUSE-2099-00003', SiteID3: '00003'})], two);
  const all = Array.from(permits.values());
  assert.equal(D.siteApprovalCount(all), 1);
  assert.deepEqual(plain(all.filter(p => D.landUseListedWithoutTask(p, 'bpapproved')).map(p => p.record_id)), [SITE]);
});

test('a display number alone cannot attach an approval to an unidentified Site Plan', () => {
  for (const ids of [{TID1:'', TID2:'', TID3:''}, {TID1:'', TID2:'00000', TID3:'00001'}]) {
    const {D, p, info} = merged([row()], [task(ids)]);
    assert.equal(D.siteApprovalCount([p]), 0);
    assert.equal(info.skipped, 1);
    assert.equal(D.siteApprovalTagHtml(p), '');
    assert.equal(info.uncheckedSites, 1);
    D.STATE.reports = {siteApprovals: {ok:true, at:new Date(), uncheckedSites:info.uncheckedSites}};
    assert.match(words(D.siteApprovalsHtml(p)), /could not be checked/);
  }
});

test('a damaged approval must not announce a permit without its key or approval date', () => {
  const D = load();
  for (const bad of [{PermitID2:''}, {ApprovedOn:''}, {ApprovedOn:'unavailable'}, {SiteID1:''}]) {
    assert.throws(() => D.parseSiteApprovalsXml(xml([row(bad)])), /key|date/);
  }
});

test('a location match cannot link to a different loaded permit with the same number', () => {
  const {D, p} = merged([row()]);
  const other = {record_id: row().PermitID, accela_id1:'99BBB', accela_id2:'00000', accela_id3:'00999'};
  D.STATE.byId = new Map([[other.record_id, other]]);
  for (const html of [D.siteApprovalTagHtml(p), D.siteApprovalsHtml(p)]) {
    assert.match(html, /BLDNRC-2099-00001/);
    assert.doesNotMatch(html, /href=/);
  }
  other.accela_id3 = '00001';
  assert.match(D.siteApprovalTagHtml(p), /href=/);
});

test('7.63: the search finds what the row says, and Copy list carries it in its own columns', () => {
  const el = p => ({getAttribute: k => (k === 'data-record-id' ? p.record_id : null)});
  const copied = r => { const {D, p, permits} = merged(r); D.STATE.permits = [p]; D.STATE.byId = permits; return plain(D.listCopyRow(el(p), 'lu')); };
  const {D, p} = merged([row(), row({PermitID: 'BLDNCC-2099-00002', PermitID3: '00002', ApprovedOn: '2099-05-01'})]);
  const text = D.buildSearchBlob(p, [], []).toLowerCase();
  for (const word of ['plan approved here', 'bldnrc-2099-00001', 'bldncc-2099-00002', 'unassigned']) assert.ok(text.includes(word), word);
  // A permit the row does not announce does not make the record a match.
  const close = merged([row({Result: 'check', Reason: 'other_address', Place: 'parcel, another address'})]);
  assert.ok(!close.D.buildSearchBlob(close.p, [], []).toLowerCase().includes('bldnrc-2099-00001'));
  const two = copied([row(), row({PermitID: 'BLDNCC-2099-00002', PermitID3: '00002', ApprovedOn: '2099-05-01'})]);
  assert.equal(two.length, D.SITE_PLAN_COPY_COLUMNS.length);
  assert.equal(two[3], 'Unassigned');
  assert.equal(two[8], 'BLDNCC-2099-00002, BLDNRC-2099-00001');
  assert.equal(copied([row(NONE)])[8], '', 'looked, and none found');
  assert.equal(copied([row(Object.assign({}, NONE, {Result: 'unable', Reason: 'location_missing'}))])[8], 'Not checked');
  assert.equal(copied([])[8], 'Not checked');
});

test('7.63: the words for nobody assigned are the row\'s, and only a Site Plan record is found by them', () => {
  const D = load();
  assert.deepEqual(['iss', 'itk', 'lu', 'plan', 'zon', 'hist', 'isd'].map(t => D.noStaffText(t, '', 'In Review', 'Needs Review')),
    ['Unassigned', 'Unassigned', 'Unassigned', '', '', '', '']);
  const p = D.makePermit('BLD-2099-00001');
  Object.assign(p, {iss_item: {}, has_iss: true, ready: true});
  assert.ok(!/\bunassigned\b/.test(D.buildSearchBlob(p, [], []).toLowerCase()));
  assert.equal(D.noStaffText('lu', 'Pat Example', 'In Review', 'Needs Review'), '');
  assert.equal(D.noStaffText('lu', '', 'Check workflow flags', 'Needs Review'), 'Verify in Accela');
});
