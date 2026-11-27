'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{load}=require('./harness');
test('search includes displayed status and blank-field placeholders for active reviews',()=>{
 const d=load();const p={record_id:'TEST',has_plan:true,plan_status:'Additional Info Required',contacts:{},designers:{}};
 assert.match(d.buildSearchBlob(p,[],[]),/revisions needed/);assert.match(d.buildSearchBlob(p,[],[]),/waiting to be assigned/);
 p.plan_status='';assert.match(d.buildSearchBlob(p,[],[]),/application in line/);
 p.plan_status='Assigned for Review';assert.match(d.buildSearchBlob(p,[],[]),/assigned for initial review/);
});
test('closed Land Use is excluded by the track rule across membership, categories, roster and header',()=>{
 const d=load(),p={record_id:'LNDUSE-2026-77771',has_lu:true,lu_record_status:'Closed',lu_tasks:[{id:'lu0',task:'Planning',label:'Planning',status:'In Review',reviewer:'Closed Planner',active:true,activityKnown:true,complete:false,completionKnown:true}]};
 assert.equal(d.reviewTasks(p,'lu').length,0);assert.equal(d.permitInReviewType(p,'lu'),false);assert.equal(d.permitCategories(p).length,0);
 assert.equal(d.permitInSection(p,'lu'),false);assert.equal(d.buildReviewerRoster([p]).reviewers.length,0);
 assert.equal(d.healthCounts([p]).noStatus,0);
 p.lu_record_status='Open';assert.equal(d.reviewTasks(p,'lu').length,1);
});
test('negative received wording stays with the applicant; positive received wording is city review',()=>{
 const d=load();for(const status of ['Plans Not Received','Not Yet Received','Revisions Not Resubmitted'])assert.equal(d.landUseCategory({status})[0],'Revisions Needed');
 assert.equal(d.landUseCategory({status:'Revision Received'})[1],'Revision Received');assert.notEqual(d.landUseCategory({status:'Not Approved'})[1],'Approved');
});
test('Land Use street drops city/state with or without ZIP and preserves units',()=>{
 const d=load();for(const s of ['123 MAIN ST, MADISON, WI ','123 MAIN ST, MADISON, WI 53703','123 MAIN ST, WI'])assert.equal(d.luStreet(s),'123 MAIN ST');
 assert.equal(d.luStreet('123 MAIN ST, UNIT 4, MADISON, WI'),'123 MAIN ST, UNIT 4');assert.equal(d.luStreet('123 MAIN ST, UNIT 4'),'123 MAIN ST, UNIT 4');
});
test('Central timestamps and configurable coverage notes remain consistent',()=>{
 const d=load();assert.match(d.centralTimestamp('2026-07-01T18:00:00Z'),/1:00:00 PM CT/);assert.match(d.centralTimestamp('2026-01-01T18:00:00Z'),/12:00:00 PM CT/);
 d.CONFIG.LAND_USE.WINDOW_NOTE='';assert.equal(d.landUseWindowNote(),'');
});
test('task cache requires exact snapshot identity and current age day',()=>{
 const d=load(),p={record_id:'TEST',has_plan:true,plan_status:'Assigned for Review'};
 d.STATE.byId=new Map([['TEST',p]]);d.STATE.taskCacheDay=d.STATE.today.getTime();d.STATE.tasks=new Map([['TEST',{plan:[{cached:true}]}]]);
 assert.equal(d.tasksFor(p,'plan')[0].cached,true);assert.equal(d.tasksFor({...p},'plan')[0].cached,undefined);
 d.STATE.taskCacheDay--;assert.equal(d.tasksFor(p,'plan')[0].cached,undefined);
});
