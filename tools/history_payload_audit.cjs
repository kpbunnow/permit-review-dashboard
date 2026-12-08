// Native-browser maximum history payload audit. All input is generated and all
// network requests are intercepted; never connects to city services.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..');
let html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8');
const end=html.lastIndexOf('})();');
html=html.slice(0,end)+'window.__historyAudit={parseHistoryXml,historyMetrics,readReportBody,CONFIG,HISTORY,historyEnsure};'+html.slice(end);
const prefix='<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><Details_Collection>';
const suffix='</Details_Collection></Report>';
function row(i,instances,padding){
  const task=i%instances, seq=Math.floor(i/instances)+1;
  return '<Details RecordID="TEST-'+String(task).padStart(5,'0')+'" ProcessId="1" StepId="3" Task="'+(task%2?'Zoning Review':'Plan Review')+'" Status="'+['Assigned for Review','Additional Info Required','Re-Submitted','Approved'][seq%4]+'" StatusDate="2026-12-01T00:00:00" Seq="'+seq+'" ActionBy="Test Reviewer'+padding+'" Bounded="N" Truncated="N" />';
}
function fixture(instances,limit){
  const rows=100000;
  let bytes=Buffer.byteLength(prefix+suffix);
  for(let i=0;i<rows;i++)bytes+=Buffer.byteLength(row(i,instances,''));
  const extra=limit-1024-bytes; assert.ok(extra>0);
  const each=Math.floor(extra/rows), remainder=extra%rows;
  const parts=[prefix];
  for(let i=0;i<rows;i++)parts.push(row(i,instances,'x'.repeat(each+(i<remainder?1:0))));
  parts.push(suffix);const text=parts.join('');assert.equal(Buffer.byteLength(text),limit-1024);return text;
}
async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 try{
  console.log(JSON.stringify({machine:{platform:process.platform,node:process.version,chromium:browser.version(),cpus:require('node:os').availableParallelism(),memoryMiB:Math.round(require('node:os').totalmem()/1048576)},viewport:'1536x864',synthetic:true}));
  for(const instances of [15000,1000]){
   const context=await browser.newContext({viewport:{width:1536,height:864}});const page=await context.newPage();
   await page.route('**/*',r=>r.request().url()==='http://audit.test/'?r.fulfill({contentType:'text/html',body:html}):r.fulfill({status:503,body:'Synthetic unavailable'}));
   await page.goto('http://audit.test/');await page.waitForFunction(()=>window.__historyAudit);
   const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
   const limit=await page.evaluate(()=>window.__historyAudit.CONFIG.HISTORY.MAX_BYTES);
   const body=fixture(instances,limit);
   const result=await page.evaluate(({body,instances})=>{
    const a=window.__historyAudit,t=performance.now(),rows=a.parseHistoryXml(body);
    const parsed=performance.now();const metrics=['plan','zon'].map(track=>a.historyMetrics(rows,track,new Date(2026,11,8)));
    const finished=performance.now();
    // Keep rows reachable while CDP samples heap; DOMParser's document has
    // been released by the parser. Timings cover native parsing + aggregation.
    window.__heldHistory=rows;
    const measuredInstances=metrics.reduce((n,m)=>n+m.instances,0);
    if(measuredInstances!==instances)throw Error('Instance totals disagree');
    return {rows:rows.length,instances:measuredInstances,parseMs:Math.round(parsed-t),metricsMs:Math.round(finished-parsed),tracks:metrics.length};
   },{body,instances});
   const metrics=await cdp.send('Performance.getMetrics');const heap=metrics.metrics.find(x=>x.name==='JSHeapUsedSize').value;
   assert.equal(result.rows,100000);assert.ok(heap<256*1048576,'JS heap budget 256 MiB');
   const system=await browser.newBrowserCDPSession();
   const processes=(await system.send('SystemInfo.getProcessInfo')).processInfo;
   let rss=0;
   if(process.platform==='linux')for(const process of processes){
    try{const status=fs.readFileSync('/proc/'+process.id+'/status','utf8');rss+=Number(/VmHWM:\s+(\d+)/.exec(status)?.[1]||0)*1024;}catch{}
   }
   // Sum process high-water RSS conservatively; shared pages may be counted
   // more than once. Windows working-set acceptance is a separate pilot gate.
   if(rss)assert.ok(rss<1536*1048576,'browser process high-water sum budget 1536 MiB');
   console.log(JSON.stringify({...result,bytes:Buffer.byteLength(body),jsHeapMiB:Math.round(heap/1048576),heapBudgetMiB:256,browserHighWaterSumMiB:rss?Math.round(rss/1048576):null,browserBudgetMiB:1536}));
   await page.evaluate(({prefix,suffix})=>{
    const a=window.__historyAudit;
    try{a.parseHistoryXml(prefix+'<Details RecordID="TEST" Task="Plan Review" Status="Approved" />'.repeat(100001)+suffix);throw Error('Expected row rejection');}
    catch(e){if(!e.budget)throw e;}
   },{prefix,suffix});
   // Model the previous 15,000 x 100 (1.5m row) theoretical answer as a
   // stream; cancellation must happen before a DOM or full body is built.
   const rejection=await page.evaluate(async()=>{
    const a=window.__historyAudit;let generated=0,cancelled=false;
    const chunk=new TextEncoder().encode('<Details RecordID="TEST" Task="Plan Review" Status="Approved" />'.repeat(1000));
    const response=new Response(new ReadableStream({pull(c){if(generated>=1500000)c.close();else{generated+=1000;c.enqueue(chunk);}},cancel(){cancelled=true;}}));
    try{await a.readReportBody(response,a.CONFIG.HISTORY.MAX_BYTES);throw Error('Expected rejection');}
    catch(e){if(!e.budget)throw e;return {plannedRows:1500000,generatedRows:generated,cancelled};}
   });
   assert.equal(rejection.cancelled,true);assert.ok(rejection.generatedRows<1500000);console.log(JSON.stringify(rejection));
   // Exercise real browser fetch/render error handling, including last-good
   // retention and retry, with a deliberately small test-only byte cap.
   await page.route('**/db/history.xml',r=>r.fulfill({contentType:'application/xml',body:prefix+suffix}));
   await page.evaluate(async()=>{const a=window.__historyAudit;a.CONFIG.HISTORY.MAX_BYTES=1024;a.historyEnsure('plan',true);await a.HISTORY.loading;if(a.HISTORY.error)throw a.HISTORY.error;});
   await page.route('**/db/history.xml',r=>r.fulfill({contentType:'application/xml',body:'x'.repeat(1025)}));
   await page.evaluate(async()=>{const a=window.__historyAudit,previous=a.HISTORY.rows,at=a.HISTORY.at;a.historyEnsure('plan',true);await a.HISTORY.loading;if(!a.HISTORY.error.budget||a.HISTORY.rows!==previous||a.HISTORY.at!==at)throw Error('Last-good history lost');});
   await page.route('**/db/history.xml',r=>r.fulfill({contentType:'application/xml',body:prefix+suffix}));
   await page.evaluate(async()=>{const a=window.__historyAudit;a.historyEnsure('plan',true);await a.HISTORY.loading;if(a.HISTORY.error)throw a.HISTORY.error;});
   console.log('PASS history last-good retention and retry');await context.close();
  }
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
