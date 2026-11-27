'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{load}=require('./harness');
const entry=note=>({watch:true,doing:false,note,followup:''});
test('three-way personal merge preserves different records and refuses competing same-record edits',()=>{
 const d=load();const base={A:entry('original')};
 const result=d.workMergePersonal(base,{A:entry('mine')},{A:entry('original'),B:entry('other window')});
 assert.equal(result.A.note,'mine');assert.equal(result.B.note,'other window');
 assert.throws(()=>d.workMergePersonal(base,{A:entry('mine')},{A:entry('theirs')}),/Another window/);
 assert.equal(Object.keys(d.workMergePersonal(base,{},base)).length,0);
 assert.throws(()=>d.workMergePersonal(base,{}, {A:entry('theirs')}),/Another window/);
});
test('history merge preserves acknowledgments and chooses newest source snapshot',()=>{
 const d=load();const a={id:'one',at:'2026-11-01',seen:false};
 const r=d.workMergeHistory({sources:{main:{at:'2026-11-01'}},events:[a]}, {sources:{main:{at:'2026-11-02'}},events:[{...a,seen:true}]});
 assert.equal(r.events[0].seen,true);assert.equal(r.sources.main.at,'2026-11-02');
});
test('history quota failure leaves personal notes saved with a visible warning',()=>{
 const values={};const d=load({localStorage:{getItem:k=>values[k]||null,setItem(k,v){if(k==='permit-dash-history-v1')throw Error('quota');values[k]=v;}}});
 d.WORK.personal.A=entry('important');assert.equal(d.workCommit(),true);
 assert.equal(JSON.parse(values['permit-dash-work-v1']).personal.A.note,'important');assert.match(d.WORK.storageError,/history is only in this window/);
});
test('unsupported tracking versions and corrupt JSON are never overwritten',()=>{
 for(const raw of ['{"version":99,"personal":{}}','broken json']){let writes=0;
  const d=load({localStorage:{getItem:()=>raw,setItem(){writes++;}}});assert.equal(d.workCommit(),false);assert.equal(writes,0);
 }
});
test('version-1 inline history migrates without losing personal records or acknowledgment',()=>{
 const values={'permit-dash-work-v1':JSON.stringify({version:1,person:'Alex',personal:{A:entry('keep')},sources:{main:{at:'2026-11-01',items:{}}},events:[{id:'one',record:'A',text:'Observed',at:'2026-11-01',seen:true}]})};
 const d=load({localStorage:{getItem:k=>values[k]||null,setItem:(k,v)=>{values[k]=v;}}});d.workLoad();assert.equal(d.workCommit(),true);
 const personal=JSON.parse(values['permit-dash-work-v1']),history=JSON.parse(values['permit-dash-history-v1']);
 assert.equal(personal.personal.A.note,'keep');assert.equal(personal.sources,undefined);assert.equal(history.events[0].seen,true);
});
test('origin-wide quota evicts optional history before refusing a personal note',()=>{
 const values={'permit-dash-history-v1':JSON.stringify({version:1,sources:{main:{at:'2026-11-01',items:{},padding:'x'.repeat(500)}},events:[]})};
 const d=load({localStorage:{getItem:k=>values[k]||null,removeItem:k=>{delete values[k];},setItem(k,v){
  const bytes=Object.entries(values).filter(([key])=>key!==k).reduce((n,[,value])=>n+value.length,0)+v.length;
  if(bytes>900){const e=Error('quota');e.name='QuotaExceededError';throw e;}values[k]=v;
 }}});
 d.WORK.personal.A=entry('important '.repeat(35));assert.equal(d.workCommit(),true);
 assert.match(JSON.parse(values['permit-dash-work-v1']).personal.A.note,/important/);
 assert.match(d.WORK.storageError,/history is only in this window/);
});
