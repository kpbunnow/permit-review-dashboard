"use strict";
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('fs');const path=require('path');const {load}=require('./harness');
const main=fs.readFileSync(path.join(__dirname,'../fixtures/sample_report.xml'),'utf8');
const hist=fs.readFileSync(path.join(__dirname,'../fixtures/historic_report.xml'),'utf8');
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
  assert.equal(D.supportSourceName(reports.tasks), 'not established');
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
