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
 assert.deepEqual(Array.from(D.reportsInSection('bcr','issued')),['issued']);
 const html=D.inlineDetailsHtml(p,'issued');assert.match(html,/Not applicable/);assert.doesNotMatch(html,/Not Yet Assigned/);
 const metrics=D.metricsHtml(D.collectMetrics('isd'),'isd');
 assert.match(metrics,/Each record appears once/);assert.doesNotMatch(metrics,/needs review|Review Done|holding these|Who is working/i);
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
