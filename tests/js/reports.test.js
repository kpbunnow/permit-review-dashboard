"use strict";
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('fs');const path=require('path');const {load}=require('./harness');
const main=fs.readFileSync(path.join(__dirname,'../fixtures/sample_report.xml'),'utf8');
const hist=fs.readFileSync(path.join(__dirname,'../fixtures/historic_report.xml'),'utf8');
test('near-simultaneous source completions share a bounded paint and await it',async()=>{
 const timers=[];const D=load({setTimeout:(fn,ms)=>{timers.push({fn,ms});return 1;}},'_loadSeq=7; STATE.testPaints=0; paintAvailableReports=function(){STATE.testPaints++;};');
 const a=D.scheduleReportPaint(7),b=D.scheduleReportPaint(7);
 assert.equal(a,b);assert.equal(timers.length,1);assert.equal(timers[0].ms,D.CONFIG.SOURCE_PAINT_BATCH_MS);
 assert.equal(D.STATE.testPaints,0);timers.shift().fn();await Promise.all([a,b]);assert.equal(D.STATE.testPaints,1);
 const c=D.scheduleReportPaint(7);assert.notEqual(c,a);timers.shift().fn();await c;assert.equal(D.STATE.testPaints,2);
});
test('an earlier load leaves the paint to a Refresh that holds it, and a current paint failure reaches the loader',async()=>{
 const timers=[];const D=load({setTimeout:fn=>{timers.push(fn);return 1;}},'_loadSeq=8; _holdPaintSeq=8; paintAvailableReports=function(){throw new Error("Synthetic render failure");};');
 const stale=D.scheduleReportPaint(7);timers.shift()();await stale;
 const current=D.scheduleReportPaint(8);const refused=assert.rejects(current,/Synthetic render failure/);timers.shift()();await refused;
});
// TRIAL-77: its answer is stored, so once nothing holds the paint it is shown.
test('an earlier load draws its own late answer when no Refresh holds the paint',async()=>{
 const timers=[];const D=load({setTimeout:fn=>{timers.push(fn);return 1;}},'_loadSeq=8; STATE.paints=0; paintAvailableReports=function(){STATE.paints++;};');
 const late=D.scheduleReportPaint(7);timers.shift()();await late;assert.equal(D.STATE.paints,1);
 // Its other report is arriving too: one paint for both.
 const p=D.REPORT_SOURCES.issuedContacts;p.fetchSeq=7;p.loading=true;p.fetchToken=p.readingToken={};
 const both=D.scheduleReportPaint(7,['issued','issuedContacts']);timers.shift()();assert.equal(D.STATE.paints,1);
 p.loading=false;timers.shift()();await both;assert.equal(D.STATE.paints,2);
});
test('combining sources never mutates the retained main snapshot',()=>{
 const D=load();D.REPORT_SOURCES.main.snapshot=D.parseReportXml(main);
 D.REPORT_SOURCES.historic.snapshot=D.parseHistoricXml(hist);
 const before=D.REPORT_SOURCES.main.snapshot.permits.get('TEST-2026-0002');
 const a=D.combineReports();const b=D.combineReports();
 assert.equal(before.has_hist,false);assert.equal(a.permits.get('TEST-2026-0002').has_hist,true);
 assert.equal(a.permits.size,b.permits.size);assert.notEqual(a.permits.get('TEST-2026-0002'),before);
});
test('file detection identifies each report without relying on its filename',()=>{
 const D=load();assert.equal(D.parseReportFile(main,'anything.xml').report,'main');
 assert.equal(D.parseReportFile(hist,'anything-else.xml').report,'historic');
 assert.throws(()=>D.parseReportFile('<WrongReport/>','report.xml'),/not a recognized/);
});


test('support source and aggregate state follow committed metadata, including lazy and failed sources', () => {
  const D = load(), at = new Date('2026-12-08T12:00:00Z');
  const reports = {main: {ok: true, at, source: 'server', via: 'database'},
    landuse: {ok: false, requested: false}, tasks: {ok: false, requested: true, source: 'server'}};
  assert.equal(D.supportSourceSummary(reports), 'database');
  assert.equal(D.supportSourceName(reports.tasks), 'local server (backend not stated)');
  assert.equal(D.supportLoadState(reports, false, null, true), 'partial');
  reports.tasks.ok = true; reports.tasks.at = at; reports.tasks.via = 'database';
  assert.equal(D.supportLoadState(reports, false, null, true), 'ready');
  reports.landuse.loading = true; reports.landuse.requested = true;
  assert.equal(D.supportLoadState(reports, false, null, true), 'loading');
  Object.assign(reports.landuse, {loading: false, ok: true, at, source: 'server', via: 'database'});
  assert.equal(D.supportLoadState(reports, false, null, true), 'ready');
  assert.equal(D.supportSourceSummary(reports), 'database');
  reports.landuse.source = 'file'; assert.match(D.supportSourceSummary(reports), /mixed sources.*downloaded file/);
  reports.landuse.source = 'server'; reports.landuse.via = 'ssrs'; assert.match(D.supportSourceSummary(reports), /mixed sources.*report server/);
  assert.equal(D.supportLoadState({}, false, null, false), 'not loaded');
  assert.equal(D.supportLoadState({main:{ok:false}}, false, {}, false), 'unavailable');
});

test("record batches wait briefly for an arriving sibling, never for SQL, a stale token or a stalled body", async()=>{
  const timers=[];
  const D=load({setTimeout:fn=>{timers.push(fn);return 1;}},
    "_loadSeq=7; STATE.paints=0; paintAvailableReports=function(){STATE.paints++;};");
  const p=D.REPORT_SOURCES.issuedContacts, group=["issued","issuedContacts"];
  p.fetchSeq=7;p.loading=true;p.fetchToken={};
  for(const old of [null,{}]){
    p.readingToken=old;
    const paint=D.scheduleReportPaint(7,group);timers.shift()();await paint;
    assert.equal(timers.length,0);
  }
  p.readingToken=p.fetchToken;
  const paint=D.scheduleReportPaint(7,group);
  timers.shift()();assert.equal(D.STATE.paints,2);
  assert.equal(D.scheduleReportPaint(7,group),paint);
  p.loading=false;timers.shift()();await paint;
  assert.equal(D.STATE.paints,3);
  p.loading=true;
  const stalled=D.scheduleReportPaint(7,group);
  for(let i=0;i<=D.CONFIG.SOURCE_PAINT_EXTRA_TURNS;i++)timers.shift()();
  await stalled;assert.equal(D.STATE.paints,4);assert.equal(timers.length,0);
});
