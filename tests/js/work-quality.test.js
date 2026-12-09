"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),{load}=require('./harness');
function lu(extra={}){return {id:'lu0',task:'Agency Review',label:'Agency Review',status:'In Review',reviewer:'Alex',active:true,activityKnown:true,complete:false,completionKnown:true,date:new Date('2026-11-20'),...extra};}
function record(extra={}){return {record_id:'LNDUSE-2026-12345',intake_date:new Date('2026-11-01'),lu_tasks:[lu()],...extra};}
test('complete well-formed work is clear; known Land Use statuses do not flood checks',()=>{
 const d=load();assert.equal(d.workQualityIssues(record()).length,0);
 assert.equal(d.workQualityIssues({record_id:'TEST',has_plan:true,plan_status:'Approved'}).length,0);
 assert.equal(d.workQualityIssues(record({lu_record_status:'Closed',lu_tasks:[lu({reviewer:'',status:'Mystery',date:null})]})).length,0);
});
test('actionable missing reviewer is reported without confusing a previous actor with an assignee',()=>{
 const d=load();const issues=d.workQualityIssues(record({lu_tasks:[lu({reviewer:'',actionBy:'Previous Actor'})]}));
 assert.equal(issues.filter(i=>i.kind==='assignment').length,1);assert.match(issues[0].detail,/previous actor/);
 const b=d.workQualityIssues({record_id:'TEST',has_plan:true,plan_status:'Assigned for Review',plan_status_date:new Date()});
 assert.match(b.find(i=>i.kind==='assignment').detail,/may not expose/);
 assert.equal(d.workQualityIssues(record({lu_tasks:[lu({reviewer:'',status:'Additional Info Required'})]})).some(i=>i.kind==='assignment'),false);
});
test('missing status/date checks preserve unknowns and flag intake only once per record',()=>{
 const d=load();const issues=d.workQualityIssues(record({intake_date:null,lu_tasks:[lu({status:'<mystery>',date:null}),lu({id:'lu1',label:'Other',task:'Other',date:null})]}));
 assert.equal(issues.filter(i=>i.kind==='status').length,1);
 assert.equal(issues.filter(i=>i.detail.includes('intake/open date')).length,1);
 assert.equal(issues.filter(i=>i.detail.includes('task status date')).length,2);
});
test('explicit flags, unknown flags, and inactive LM evidence remain distinct',()=>{
 const d=load();assert.equal(d.workQualityIssues(record({lu_tasks:[lu({status:'Approved'})]})).filter(i=>i.kind==='flags').length,1);
 assert.equal(d.workQualityIssues(record({lu_tasks:[lu({complete:true,status:'In Review'})]})).filter(i=>i.kind==='flags').length,1);
 assert.equal(d.workQualityIssues(record({lu_tasks:[lu({complete:true,status:'Approved'})]})).length,0); // active + complete alone is not an error
 assert.equal(d.workQualityIssues(record({lu_tasks:[lu({completionKnown:false,activityKnown:false})]})).filter(i=>i.kind==='flags').length,2);
 const issues=d.workQualityIssues(record({lu_tasks:[lu({task:'LM Agency Verification',label:'LM Agency Verification'}),lu({id:'lu1',parent:'LM Agency Verification',active:false,completionKnown:false})]}));
 assert.equal(issues.filter(i=>i.kind==='flags').length,1);assert.equal(issues.some(i=>i.kind==='assignment'),false);
});
test('Sign and Zoning checks are not counted twice and quality queue ignores personal name',()=>{
 const d=load();const p={record_id:'ZON-TEST',has_zon:true,zon_status:'Unmapped status',zon_status_date:new Date(),intake_date:new Date()};
 const checks=d.workQualityIssues(p);assert.equal(checks.filter(i=>i.kind==='status').length,1);
 d.WORK.person='Someone Else';assert.equal(d.workMatches({p},'quality'),true);
});
test('quality evidence is escaped and filtered without mutating workflow facts',()=>{
 const d=load(),p=record({lu_tasks:[lu({status:'<img src=x>'})]});d.STATE.reports={};
 const before=JSON.stringify(p),html=d.renderWorkQuality([{p}], '');assert.match(html,/&lt;img src=x&gt;/);assert.doesNotMatch(html,/<img src=x>/);
 d.WORK.qualityType='assignment';assert.match(d.renderWorkQuality([{p}],''),/No matching checks/);
 assert.equal(JSON.stringify(p),before);
});


test('Site Plan data checks use the same approval owner but keep incomplete flags visible',()=>{
 const d=load();
 const p=record({lu_tasks:[lu({reviewer:'',status:'Approved',actionBy:'Approval Example'})]});
 const before=JSON.stringify(p), issues=d.workQualityIssues(p);
 assert.equal(issues.filter(i=>i.kind==='assignment').length,0);
 assert.equal(issues.filter(i=>i.kind==='flags').length,1);
 assert.equal(issues.find(i=>i.kind==='flags').reviewer,'Approval Example');
 assert.equal(JSON.stringify(p),before);
 p.lu_tasks[0].status='Revision Received';
 assert.equal(d.workQualityIssues(p).filter(i=>i.kind==='assignment').length,1);
});
