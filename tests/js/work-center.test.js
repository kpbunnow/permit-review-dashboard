"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
function task(extra={}) {return {track:'plan',id:'plan',label:'Building',rev:'Alex',cat:'Needs Review',sub:'Under Review',days:2,...extra};}
test('work tracking dates reject invalid calendar days',()=>{const d=load();assert.equal(d.workDate('2026-02-30'),'');assert.equal(d.workDate('2026-12-02'),'2026-12-02');assert.equal(d.workDate('<svg>'),'');});
test('changes establish a baseline, preserve removals as unknown, and detect assignment/status changes',()=>{
 const d=load(),a={k:{record:'TEST-1',label:'Building',signature:'A',summary:'Alex; Assigned'}};
 assert.equal(d.workDiff(null,a).length,0);assert.equal(d.workDiff(a,a).length,0);
 assert.match(d.workDiff(a,{})[0].text,/does not confirm completion/);
 assert.match(d.workDiff(a,{k:{...a.k,signature:'B',summary:'Sam; Revisions'}})[0].text,/Sam; Revisions/);
 assert.match(d.workDiff({},a)[0].text,/Newly reported/);
});
test('personal action queues do not count applicant waiting or completed work as actionable',()=>{
 const d=load();d.WORK.person='Alex';
 const g={owned:[task()],mine:[task()],tasks:[task(),task({rev:'Sam'})],personal:{},handoffs:[]};
 assert.equal(d.workMatches(g,'action'),true);assert.equal(d.workMatches(g,'colleagues'),true);
 assert.equal(d.workMatches({...g,owned:[]},'action'),false);assert.equal(d.workMatches(g,'applicant'),false);
 assert.equal(d.workMatches({...g,mine:[task({cat:'Revisions Needed'})]},'applicant'),true);
 assert.equal(d.workMatches({...g,personal:{watch:true}},'watch'),true);
 assert.equal(d.workMatches({...g,personal:{followup:'2026-12-01'}},'followup'),true);
});
test('Sign and Zoning share one task rather than doubling the workload',()=>{
 const d=load(); const p={record_id:'ZON-TEST',has_zon:true,zon_status:'Assigned for Review',zon_reviewer:'Alex'};
 const ts=d.workTasks(p);assert.equal(ts.length,1);assert.equal(ts[0].track,'zon');assert.equal(ts[0].source,'main');
});
test('team summary escapes text and next actions do not invent dependency blockers',()=>{
 const d=load(); const ts=[task({label:'<svg>',rev:'<b>Alex</b>',status:'<img>'})];
 const h=d.workTeamHtml(ts);assert.match(h,/&lt;svg&gt;/);assert.doesNotMatch(h,/<svg>/);
 assert.match(d.workNext({},[task()],'Alex'),/Your next action/);
 assert.doesNotMatch(d.workNext({},[task({rev:'Sam'})],'Alex'),/blocked/i);
 assert.equal(d.workHandoffs({},[]).length,0);assert.equal(d.workHandoffs({ready:true},[])[0].type,'Permit issuance');
});
test('storage failure is visible and never claims successful save',()=>{
 const d=load({localStorage:{getItem(){return null;},setItem(){throw Error('quota');}}});
 assert.equal(d.workSave(),false);assert.match(d.WORK.storageError,/not been saved/);
});
test('corrupt personal preferences do not execute markup or accept invalid dates',()=>{
 const saved={version:1,person:'Alex',personal:{'TEST':{note:'<img>',watch:true,followup:'2026-13-01'}},events:[]};
 const d=load({localStorage:{getItem(){return JSON.stringify(saved);}}});d.workLoad();
 assert.equal(d.WORK.personal.TEST.note,'<img>');assert.equal(d.WORK.personal.TEST.followup,'');
});
test('observation baselines advance only for successful server loads',()=>{
 const d=load();d.STATE.permits=[{record_id:'TEST',has_plan:true,plan_status:'Assigned for Review',plan_reviewer:'Alex'}];
 d.STATE.reports={main:{ok:true,source:'server',at:new Date('2026-11-26T10:00:00Z')}};d.observeWork();assert.equal(d.WORK.events.length,0);
 d.STATE.permits[0].plan_reviewer='Sam';d.STATE.reports.main={ok:false,stale:true,source:'server',at:new Date('2026-11-26T10:00:00Z')};d.observeWork();assert.equal(d.WORK.events.length,0);
 d.STATE.reports.main={ok:true,source:'file',at:new Date('2026-11-26T11:00:00Z')};d.observeWork();assert.equal(d.WORK.events.length,0);
 d.STATE.reports.main={ok:true,source:'server',at:new Date('2026-11-26T12:00:00Z')};d.observeWork();assert.equal(d.WORK.events.length,1);assert.match(d.WORK.events[0].text,/Sam/);
 d.observeWork();assert.equal(d.WORK.events.length,1);
});
test('LM handoff first observation remains stable until readiness disappears',()=>{
 const d=load();d.STATE.permits=[{record_id:'TEST',ready:true}];
 const set=at=>{d.STATE.reports={main:{ok:true,source:'server',at:new Date(at)}};d.observeWork();};
 set('2026-11-26T10:00:00Z');const first=d.workFirstSeen('TEST','Permit issuance');
 set('2026-11-26T11:00:00Z');assert.equal(d.workFirstSeen('TEST','Permit issuance'),first);
 d.STATE.permits[0].ready=false;set('2026-11-26T12:00:00Z');d.STATE.permits[0].ready=true;set('2026-11-26T13:00:00Z');assert.notEqual(d.workFirstSeen('TEST','Permit issuance'),first);
});
test('Land Use observation keys survive task ordering changes',()=>{
 const d=load();const p={record_id:'LNDUSE-TEST',lu_tasks:[{id:'lu0',task:'Planning',label:'Planning',active:true,activityKnown:true,complete:false,completionKnown:true,status:'In Review'}]};
 const a=d.workTasks(p)[0].key;p.lu_tasks[0].id='lu9';assert.equal(d.workTasks(p)[0].key,a);
});
test('malformed saved history entries are discarded',()=>{
 const saved={version:1,sources:{main:{at:'2026-11-26',items:{broken:null}}}};
 const d=load({localStorage:{getItem(){return JSON.stringify(saved);}}});d.workLoad();assert.equal(Object.keys(d.WORK.sources.main.items).length,0);
});
