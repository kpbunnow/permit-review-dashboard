// Development-only synthetic benchmark; no city systems are contacted.
// All browser requests are intercepted. An optional HTML path permits comparing older builds.
const fs=require('fs');const {chromium}=require('playwright');
const path=require('node:path');
const root=path.join(__dirname,'..')+path.sep;
let html=fs.readFileSync(process.argv[2] || root+'Permit_Review_Dashboard.html','utf8');
const i=html.lastIndexOf('})();');
html=html.slice(0,i)+`window.__audit={apply};
window.__bench={};var auditRender=renderAll;renderAll=function(data){var t=performance.now();try{return auditRender(data)}finally{window.__bench.renderMs=performance.now()-t}};
`+html.slice(i);
async function main(){const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
 async function pageFor(mainXml,historicHandler){const context=await browser.newContext();const p=await context.newPage();p.setDefaultTimeout(20000);await p.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname!=='audit.test')return r.abort();if(u.pathname==='/ssrs.xml')return r.fulfill({contentType:'application/xml',body:mainXml});if(u.pathname==='/historic.xml')return historicHandler(r);if(u.pathname==='/version')return r.fulfill({body:'5.31'});if(u.pathname==='/ping')return r.fulfill({body:'ok'});return r.fulfill({contentType:'text/html',body:html});});return {p,context};}
 try {
  for(const n of [480,2000]){let rows='';for(let j=0;j<n;j++)rows+='<Details RECORD_ID="BLDRES-2026-'+(80000+j)+'" ADDR_LINE="'+(100+j)+' Example St" DESCRIPTION="Synthetic residential addition and interior alteration" Intake_STATUS_DATE="2026-10-01" PlanReview_STATUS="Assigned for Review" PlanReview_ACTION_BY_NAME_FML="Test Reviewer '+j%10+'" ZoningReview_STATUS="Assigned for Review" />';const xml='<Report xmlns="Permit_Active_Workflow">'+rows+'</Report>';
   let {p,context}=await pageFor(xml,r=>r.fulfill({status:404,body:'synthetic unavailable'}));await p.goto('http://audit.test/');await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
   console.log('BENCHMARK',await p.evaluate(n=>{const a=window.__audit;let t=performance.now();a.apply();const filterMs=performance.now()-t;t=performance.now();document.querySelector('#q').value='BLDRES-2026-80001';a.apply({textOnly:true});const searchMs=performance.now()-t;t=performance.now();document.querySelector('#q').value='review';a.apply({textOnly:true});const broadSearchMs=performance.now()-t;t=performance.now();document.querySelector('#q').value='';a.apply({textOnly:true});const clearSearchMs=performance.now()-t;return {broadSearchMs:Math.round(broadSearchMs),clearSearchMs:Math.round(clearSearchMs),permits:n,renderMs:Math.round(window.__bench.renderMs),filterMs:Math.round(filterMs),searchMs:Math.round(searchMs),elements:document.querySelectorAll('*').length}},n));await context.close();
  }
 }finally{await browser.close();}
}main().catch(e=>{console.error(e);process.exitCode=1});
