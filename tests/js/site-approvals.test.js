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

test('only an approved permit puts a notice on the row; the others are in Full Details, each saying why', () => {
  const {D, p} = merged([row({Result: 'check', Reason: 'other_address', Place: 'parcel, another address'}),
    row({Result: 'check', Reason: 'permit_unclear', PermitID: 'BLDNRC-2099-00002', PermitID3: '00002'}),
    row({Result: 'older', PermitID: 'BLDNRC-2099-00003', PermitID3: '00003', Conditions: 'Y'})]);
  assert.equal(D.siteApprovalTagHtml(p), '');
  assert.equal(D.siteApprovalCount([p]), 0);
  const rows = D.siteApprovalsHtml(p).split('<tr').map(r => words('<tr' + r));
  const of = id => rows.find(r => r.includes(id));
  assert.match(of('00001'), /Same parcel, different address Often another project\. Confirm the address and the project/);
  assert.match(of('00002'), /Confirm its approval and status in Accela: they are not certain/);
  assert.match(of('00003'), /Approved 4\/0?2\/2099 with conditions|Approved 04\/02\/2099 with conditions/);
  assert.match(of('00003'), /Approved before this Site Plan was opened/);
  assert.match(words(D.siteApprovalsHtml(p)), /No building plan is known to be approved here/);
});

test('Full Details puts this record\'s description above the permit\'s, both escaped', () => {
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
  assert.match(D.siteApprovalsHtml(p), /Not checked: it was not in the last building plan check\. Look in Accela/);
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
      assert.match(words(D.siteApprovalsHtml(p)), /^This may be out of date\. Building Plans At Site Plan Locations /);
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
    assert.match(words(D.siteApprovalsHtml(p)), /Not checked: the Site Plan report gave no complete Accela key for it/);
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

test('7.63: the search finds what the row says, and Copy List carries it in its own columns', () => {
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
  assert.equal(copied([row(Object.assign({}, NONE, {Result: 'unable', Reason: 'no_usable_location'}))])[8], 'Not checked (it has no usable address or parcel)');
  assert.equal(copied([])[8], 'Not checked (it was not in the last building plan check)');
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

// ---- 7.65: what was not checked, the certain apart from the uncertain ------
const ids = n => ({RecordId: 'LNDUSE-2099-0000' + n, TID3: '0000' + n});
const at = n => ({RecordID: 'LNDUSE-2099-0000' + n, SiteID3: '0000' + n});
const unable = (n, reason) => row(Object.assign({}, NONE, at(n), {Result: 'unable', Reason: reason}));
const live = o => Object.assign({ok: true, loading: false, requested: true, at: new Date(), source: 'server', freshness: 'live', schema: 1}, o);

test('7.65: "Building Plan Not Checked" lists each open record once, says why, and is never mixed with an LM queue', () => {
  const tasks = [task(), task({Task: 'Fire Review'}), task(ids(2)), task(ids(3)), task(Object.assign(ids(4), {TID1: ''})),
    task(ids(5)), task(Object.assign(ids(6), {RecordStatus: 'Closed'}))];
  const {D, permits, info} = merged([row(), unable(2, 'no_usable_location'), unable(3, 'a_reason_from_a_newer_server'), unable(6, 'no_usable_location')], tasks);
  const all = Array.from(permits.values()), why = Object.fromEntries(all.map(p => [p.record_id, D.siteUncheckedReason(p)]));
  assert.deepEqual(plain(all.filter(D.siteUnchecked).map(p => p.record_id)), ['LNDUSE-2099-00002', 'LNDUSE-2099-00003', 'LNDUSE-2099-00004', 'LNDUSE-2099-00005']);
  assert.equal(D.siteUncheckedCount(all), info.uncheckedSites, 'the queue, its number and the notice agree');
  assert.equal(why['LNDUSE-2099-00002'], 'it has no usable address or parcel');
  assert.equal(why['LNDUSE-2099-00003'], 'its location could not be compared');
  assert.match(why['LNDUSE-2099-00004'], /no complete Accela key/);
  assert.match(why['LNDUSE-2099-00005'], /not in the last building plan check/);
  assert.equal(why[SITE], '');
  for (const p of all) assert.equal(D.landUseListedWithoutTask(p, 'bpunchecked'), D.siteUnchecked(p));
});

test('7.65: a known count survives a partial check, and only a whole check gives a zero', () => {
  const two = [task(), task(ids(2))], say = (rows, wait) => { const {D, permits} = merged(rows, two); return D.siteApprovalCountText(Array.from(permits.values()), wait); };
  const none2 = row(Object.assign({}, NONE, at(2)));
  assert.equal(say([row(), none2], ''), '1');
  assert.equal(say([row(NONE), none2], ''), '0');
  assert.equal(say([row(), unable(2, 'no_usable_location')], 'missing'), '1+');
  assert.equal(say([row(), unable(2, 'no_usable_location')], 'loading'), '1+', 'a refresh checks nothing yet');
  assert.equal(say([row(), none2], 'missing'), '1', 'an old whole copy is old, not partial');
  assert.equal(say([row(NONE), unable(2, 'no_usable_location')], 'missing'), '\u2013');
  assert.equal(say([], 'loading'), '\u2026');
});

test('7.65: before the first answer nothing is called unchecked; once it failed, every open record is', () => {
  const {D, p} = merged([]);
  D.STATE.reports = {siteApprovals: {loading: true, requested: true}};
  assert.equal(D.siteUnchecked(p), false);
  D.STATE.reports = {siteApprovals: {ok: false, requested: true}};
  assert.equal(D.siteUncheckedReason(p), 'the building plans could not be loaded');
  assert.equal(D.siteUnchecked(p), true);
});

test('7.65: an old copy stays marked while a retry runs', () => {
  for (const r of [row(), row(NONE)]) {
    const {D, p} = merged([r]);
    D.STATE.reports = {siteApprovals: live({ok: false, stale: true, loading: true, error: 'HTTP 502'})};
    assert.match(words(D.siteApprovalsHtml(p)), /^This may be out of date\./);
    D.STATE.byId = new Map([[SITE, p]]); D.STATE.permits = [p];
    assert.match(D.listCopyRow({getAttribute: k => (k === 'data-record-id' ? SITE : null)}, 'lu', D.siteApprovalGap())[8], /May be out of date/);
  }
});

test('7.65: one notice for one report: a failed refresh keeps the unchecked records in the same sentence', () => {
  const D = load(), now = new Date(), of = more => plain(D.viewCompleteness('lu', {landuse: live(), siteApprovals: live(more)}, now)).filter(x => x.id === 'siteApprovals');
  assert.equal(of({}).length, 0);
  assert.equal(of({uncheckedSites: 1}).length, 1);
  assert.match(of({uncheckedSites: 1})[0].detail, /could not be checked for 1 open record\. Choose Building Plan Not Checked under Queue to see which/);
  const failed = of({uncheckedSites: 2, ok: false, stale: true});
  assert.equal(failed.length, 1);
  assert.match(failed[0].text, /could not be refreshed.*, and could not be checked for 2 open records/);
});

test('7.65: Full Details keeps the less certain permits in folds when something better is known, each with what to confirm', () => {
  const second = (n, o) => row(Object.assign({PermitID: 'BLDNRC-2099-0000' + n, PermitID3: '0000' + n}, o));
  const older = second(3, {Result: 'older'}), check = second(2, {Result: 'check', Reason: 'other_address', Place: 'parcel, another address'});
  const parts = rows => { const {D, p} = merged(rows), html = D.siteApprovalsHtml(p); return {html, sight: html.replace(/<details[\s\S]*?<\/details>/g, '')}; };
  const all = parts([row({Place: 'address, no parcel to compare'}), check, older]);
  assert.match(words(all.sight), /BLDNRC-2099-00001 .*Same address Confirm the parcel \(it could not be compared\) and the project/);
  for (const id of ['00002', '00003']) assert.ok(!all.sight.includes('BLDNRC-2099-' + id) && all.html.includes('BLDNRC-2099-' + id));
  assert.match(all.html, /data-fold="site-check"[\s\S]*data-fold="site-older"/);
  const close = parts([check, older]);
  assert.ok(close.sight.includes('BLDNRC-2099-00002') && close.sight.includes('This Site Plan') && !close.sight.includes('BLDNRC-2099-00003'));
  assert.ok(parts([older]).sight.includes('BLDNRC-2099-00003'));
  // Part of the comparison failed: what was found stays, and the rest is said.
  const part = merged([row(), row(Object.assign({}, NONE, {Result: 'unable', Reason: 'location_not_exact'}))]);
  assert.match(words(part.D.siteApprovalsHtml(part.p)), /A building plan is approved.*could not be compared fully: its address or parcel is incomplete or unclear.*BLDNRC-2099-00001/);
});
