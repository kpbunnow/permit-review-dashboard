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
