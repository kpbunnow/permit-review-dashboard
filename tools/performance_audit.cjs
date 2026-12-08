// Offline development benchmark. Every request is fulfilled with synthetic data.
// Roadmap D2: sizes 1,000 / 5,000 / 10,000 by default (AUDIT_SIZES), and the
// page's own timings (PERF: parse, render, filter p95) compared with the
// proposed budgets. Over budget is reported, never a failure: the numbers
// depend on the machine, which is printed with them.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const root=path.join(__dirname,'..');
function synthetic(n){
 const main=[],land=[];
 for(let i=1;i<=n;i++){
  if(i%3){main.push(`<Details RECORD_ID="TEST-2026-${i}" ADDR_LINE="${i} Example St" Intake_STATUS_DATE="2026-01-02" PlanReview_STATUS="Assigned for Review" PlanReview_ACTION_BY_NAME_FML="Example Reviewer ${i%8}" PlanReview_STATUS_DATE="2026-11-20"/>`);}
  else {land.push(`<Details RecordId="LNDUSE-2026-${i}" SiteAddress="${i} Example St" RecordOpenDate="2020-01-02" Task="LM Agency Verification" TaskStatus="In Review" IsActive="Y" IsComplete="N" AssignedTo="Example Planner ${i%8}"/>`);
   for(let j=0;j<3;j++)land.push(`<Details RecordId="LNDUSE-2026-${i}" ParentTask="LM Agency Verification" Task="Agency ${j}" IsActive="N" IsComplete="Y" TaskStatus="Approved"/>`);
  }
 }
 return {main:'<Report xmlns="Permit_Active_Workflow">'+main.join('')+'</Report>',land:'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+land.join('')+'</Report>'};
}
async function main(){
 const os=require('node:os');
 console.log(JSON.stringify({machine:{cpus:os.cpus().length,model:(os.cpus()[0]||{}).model,memoryGb:Math.round(os.totalmem()/1e9),platform:os.platform(),node:process.version}}));
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 try{for(const n of (process.env.AUDIT_SIZES || '1000,5000,10000').split(',').map(Number)){
  const context=await browser.newContext({viewport:{width:1536,height:864}}),p=await context.newPage(),data=synthetic(n),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());
   if(u.hostname!=='audit.test')return r.abort();
   if(u.pathname==='/ssrs.xml')return r.fulfill({body:data.main,contentType:'application/xml'});
   if(u.pathname==='/landuse.xml')return r.fulfill({body:data.land,contentType:'application/xml'});
   if(u.pathname==='/historic.xml'||u.pathname.startsWith('/db/'))return r.fulfill({status:404,body:'synthetic unavailable source'});
   if(u.pathname==='/version'||u.pathname==='/ping')return r.fulfill({body:'ok'});
   let html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8');const end=html.lastIndexOf('})();');html=html.slice(0,end)+'window.__audit={STATE,PERF,perfP95,taskCalls:0};var originalAuditTasks=reviewTasks;reviewTasks=function(p,t){window.__audit.taskCalls++;return originalAuditTasks(p,t);};'+html.slice(end);return r.fulfill({body:html,contentType:'text/html'});
  });
  const start=performance.now();await p.goto('http://audit.test');await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled,{},{timeout:180000});const loadMs=performance.now()-start;
  // Site Plan's report loads when its section opens (5.71): open it, wait, come back.
  await p.locator('input[name=section][value=lu]').locator('..').click();
  await p.waitForFunction(()=>window.__audit.STATE.reports&&window.__audit.STATE.reports.landuse&&window.__audit.STATE.reports.landuse.ok,{},{timeout:180000});
  await p.locator('input[name=section][value=bcr]').locator('..').click();
  async function time(run){const s=performance.now();await run();return Math.round(performance.now()-s);}
  const coverage=await p.evaluate(()=>({taskCalls:window.__audit.taskCalls,records:window.__audit.STATE.byId.size,ready:Array.from(window.__audit.STATE.landReadiness.values()).filter(r=>r.ready).length}));if(coverage.records!==n||coverage.ready!==Math.floor(n/3))throw Error('Synthetic coverage mismatch');
  const searchMs=await time(async()=>{await p.locator('#q').fill('Example St');await p.waitForTimeout(180);await p.locator('#countbar').innerText();});
  const detailMs=await time(async()=>{await p.locator('.rec:not(.hidden) .drawer-btn').first().click();await p.locator('#drawerClose').click();});
  const workMs=await time(async()=>{await p.locator('#workCenterBtn').click();await p.locator('#workTabTeam').click();});
  // 20 filter passes with alternating terms, timed by the page itself.
  for(let i=0;i<20;i++){await p.locator('#q').fill(i%2?'Example Reviewer '+(i%8):'TEST-2026-'+i);}
  await p.locator('#q').fill('');
  const page=await p.evaluate(()=>{const P=window.__audit.PERF,f=P.filters.slice(-20);return {renderMs:Math.round(P.renderMs),filterP95Ms:Math.round(window.__audit.perfP95(f)),
    parse:Object.fromEntries(Object.entries(P.sources).map(([k,v])=>[k,{parseMs:Math.round(v.parseMs),kb:Math.round(v.bytes/1024),rows:v.rows}]))};});
  const budget=n===1000?{renderMs:2000,filterP95Ms:200}:null;
  const verdict=budget?{render:page.renderMs<=budget.renderMs?'within':'over',filter:page.filterP95Ms<=budget.filterP95Ms?'within':'over'}:undefined;
  console.log(JSON.stringify({records:n,loadMs:Math.round(loadMs),searchMs,detailMs,workMs,page,budget,verdict,coverage,domNodes:await p.locator('*').count(),errors}));
  if(errors.length)throw Error(errors.join('; '));await context.close();
 }}finally{await browser.close();}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={synthetic};
