// Browser scenarios: My Work, data checks and Metrics drill-downs.
// Run just these with: node tools/browser_smoke.cjs work
"use strict";
const {assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("latency review: Metrics jumps draw a capped review record", async p=>{
      const rows=[];for(let i=0;i<1005;i++) rows.push('<Details RECORD_ID="BLD-2099-'+(7100+i)+'" PlanReview_STATUS="Assigned for Review" PlanReview_ACTION_BY_NAME_FML="Example Reviewer"/>');
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'+rows.join('')+'</Details_Collection></Tablix1></Report>'}));
      // Metrics credits work to the person assigned, not the last who acted (7.92).
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',body:tasksXml.replace(/<Details .*(?=<\/Details_Collection>)/s,rows.map((x,i)=>taskRow('BLD-2099-'+(7100+i),i+1,'Plan Review','Example Reviewer')).join(''))}));
      await p.goto(origin);await count(p,1005);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const id=await p.locator('#list > .rec.rec-capped:not(.hidden)').last().getAttribute('data-record-id');
      await p.locator('#metricsBtn').click();
      await p.locator('.m-drill[data-rev="Example Reviewer"][data-bucket="ours"]').click();
      await p.locator('.m-jump[data-id="'+id+'"]').click();
      const row=p.locator('.rec[data-record-id="'+id+'"]');
      assert.equal(await row.isVisible(),true);
      assert.equal(await row.evaluate(r=>document.activeElement===r),true);
    });

    await scenario("two windows preserve different notes, detect same-record conflicts and recover drafts", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();await p.locator('[data-work-bucket=all]').click();
      const other=await p.context().newPage();
      await other.route('**/ssrs.xml',r=>r.fulfill({body:xml,contentType:'application/xml'}));await other.route('**/historic.xml',r=>r.fulfill({status:404,body:'offline'}));await other.route('**/landuse.xml',r=>r.fulfill({status:404,body:'offline'}));
      await other.goto(origin);await other.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await other.locator('[data-work-bucket=all]').click();
      async function edit(page,id,note){const card=page.locator('[data-work-record="'+id+'"]');if(!await card.locator('details').getAttribute('open'))await card.locator('summary').click();await card.locator('[name=note]').fill(note);await card.locator('button[type=submit]').click();}
      await edit(p,'TEST-2026-0002','First window');await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      await edit(other,'TEST-2026-0003','Second window');await other.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      const stored=await other.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')));assert.equal(stored.personal['TEST-2026-0002'].note,'First window');assert.equal(stored.personal['TEST-2026-0003'].note,'Second window');
      await edit(other,'TEST-2026-0002','Competing draft');await other.waitForFunction(()=>document.getElementById('workStorage').textContent.includes('Another window'));
      assert.equal(await other.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).personal['TEST-2026-0002'].note),'First window');
      await other.locator('#workReload').click();await other.locator('[data-work-bucket=all]').click();assert.equal(await other.locator('[data-work-record="TEST-2026-0002"] [name=note]').inputValue(),'Competing draft');
      await other.close();
    });

    await scenario("data checks cover report gaps, filter evidence and open affected records", async p=>{
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks"><Details RecordId="LNDUSE-2026-77771" Task="Agency Review" TaskStatus="Approved" AssignedTo="" IsActive="Y" IsComplete="N"/><Details RecordId="LNDUSE-2026-77772" Task="Other Review" TaskStatus="Strange Status" AssignedTo="Other Planner" IsActive="Y"/></Report>'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      await p.locator('[data-work-bucket=quality]').click();assert.match(await p.locator('#workBody').innerText(),/independent of your selected name/);
      assert.match(await p.locator('#workBody').innerText(),/77771/);assert.match(await p.locator('#workBody').innerText(),/77772/);
      await p.locator('#workQualityType').selectOption('flags');assert.match(await p.locator('#workBody').innerText(),/completion flag N/);
      await p.locator('#workBody [data-work-record="LNDUSE-2026-77771"] [data-work-act=details]').click();assert.match(await p.locator('#drawerTitle').innerText(),/77771/);await p.locator('#drawerClose').click();
      await p.locator('#workQualityType').selectOption('status');assert.match(await p.locator('#workBody').innerText(),/Strange Status/);
      await p.locator('#workSearch').fill('no matching issue');assert.match(await p.locator('#workBody').innerText(),/No matching checks/);
      await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    });

    // TRIAL-116-P: the handoff is followed because Pat approved the permit, which only
    // the main report says; the issuance answer comes well before it.
    await scenario("My Work, Changes: a handoff still ready is no change while the main report is loading or has failed, and one that ended shows once", async p=>{
      const id='BLDNRC-2099-0116';let main='ok',ready=true,release=()=>{};
      await p.addInitScript(()=>{if(!localStorage.getItem('permit-dash-work-v1'))localStorage.setItem('permit-dash-work-v1',JSON.stringify({version:1,person:'Pat Example',open:true,personal:{}}));});
      const body='<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection><Details RECORD_ID="'+id+'" PlanReview_STATUS="Approved" PlanReview_ACTION_BY_NAME_FML="Pat Example" ACTIVE_WORKFLOW="Permit Issuance"/></Details_Collection></Tablix1></Report>';
      await p.unroute('**/historic.xml');await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body:tasksXml}));
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection><Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Balance="0" FeeNew="'+(ready?'0':'1')+'" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1"/></Details_Collection></Report>'}));
      await p.route('**/ssrs.xml',async r=>{
        if(main==='held')await new Promise(ok=>{release=ok;});
        return main==='failed'?r.fulfill({status:503,body:'Synthetic outage'}):r.fulfill({contentType:'application/xml',body});
      });
      const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const saved=()=>p.evaluate(()=>{const h=JSON.parse(localStorage.getItem('permit-dash-history-v1')||'null')||{sources:{},events:[]};
        return {events:h.events.map(e=>e.text).filter(t=>/Permit issuance/.test(t)),handoffs:Object.keys((h.sources.issuance||{items:{}}).items).length};});
      await p.goto(origin);await idle();
      await p.waitForFunction(()=>/handoff/.test(localStorage.getItem('permit-dash-history-v1')||''));
      assert.deepEqual(await saved(),{events:[],handoffs:1});
      main='held';await p.reload();
      await p.locator('.rec').first().waitFor({state:'attached'});
      await p.waitForTimeout(400);
      assert.deepEqual(await saved(),{events:[],handoffs:1});
      main='ok';release();await idle();await p.waitForTimeout(100);
      assert.deepEqual((await saved()).events,[]);
      main='failed';await p.reload();await idle();await p.waitForTimeout(100);
      assert.deepEqual(await saved(),{events:[],handoffs:1});
      // It really ends while the main report fails: the issuance report proves it, once.
      ready=false;await p.locator('#refreshBtn').click();await idle();
      await p.waitForFunction(()=>/No longer reported: Permit issuance/.test(localStorage.getItem('permit-dash-history-v1')));
      main='ok';await p.locator('#refreshBtn').click();await idle();await p.waitForTimeout(100);
      assert.equal((await saved()).events.length,1);
      await p.locator('#workTabChanges').click();
      assert.match(await p.locator('#workBody').innerText(),/No longer reported: Permit issuance ready for handoff/);
    });

    // D-06, D-07: the permit lists' own box and button.
    await scenario("My Work: when nothing matches, Reset Filters clears the search, count or check type and keeps the queue and the name, and Full Details looks as in the lists", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const look=sel=>p.locator(sel).first().evaluate(e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return [e.innerText,Math.round(r.width),Math.round(r.height),c.fontSize,c.fontWeight,c.borderRadius,c.color];});
      const inList=await look('.rec:not(.hidden) .details-btn'),records=p.locator('#workBody [data-work-record]'),empty=p.locator('#workBody .empty-state');
      await p.locator('#workCenterBtn').click();await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      await p.locator('[data-work-bucket=all]').click();const all=await records.count();assert.ok(all>1);
      assert.deepEqual(await look('#workBody [data-work-act=details]'),inList);
      assert.match(await p.locator('#workBody [data-work-act=details]').first().getAttribute('aria-label'),/^Full Details for TEST-/);
      const queue=()=>p.locator('#workCenter [data-work-bucket][aria-pressed=true]').getAttribute('data-work-bucket');
      // A search in a queue: its records are back, in the same queue.
      await p.locator('[data-work-bucket=action][aria-pressed]').click();const mine=await records.count();assert.ok(mine&&mine<all);
      await p.locator('#workSearch').fill('no such words');
      await empty.locator('button').focus();await p.keyboard.press('Enter');
      assert.equal(await records.count(),mine);assert.equal(await queue(),'action');assert.equal(await p.locator('#workSearch').inputValue(),'');
      // An empty queue is a place, not a filter: a button only for a search.
      await p.locator('[data-work-bucket=watch]').click();
      assert.match(await empty.innerText(),/No matching work/);assert.equal(await empty.locator('button').count(),0);
      await p.locator('#workSearch').fill('no such words');await empty.locator('button').click();
      assert.equal(await queue(),'watch');assert.equal(await empty.locator('button').count(),0);
      assert.equal(await p.locator('#workPerson').inputValue(),'Pat Reviewer');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'workSearch');
      // Data Checks stay data checks.
      await p.locator('[data-work-bucket=quality]').click();const checks=await records.count();
      await p.locator('#workSearch').fill('no such words');await empty.locator('button').click();
      assert.equal(await records.count(),checks);assert.equal(await p.locator('#workQualityType').inputValue(),'all');
      const none=await p.locator('#workQualityType').evaluate(async s=>{for (const v of [...s.options].map(o=>o.value)) {s=document.getElementById('workQualityType');s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));if (document.querySelector('#workBody .empty-state')) return v;} return '';});
      assert.ok(none,'a check type without a finding');await empty.locator('button').click();
      assert.equal(await p.locator('#workQualityType').inputValue(),'all');assert.equal(await records.count(),checks);assert.equal(await queue(),'quality');
      // Nothing to reset, no button; a search that hides the changes is named.
      await p.locator('[data-work-bucket=changes]').click();
      assert.match(await empty.innerText(),/No observed changes yet/);assert.equal(await empty.locator('button').count(),0);
      await p.locator('#workSearch').fill('no such words');assert.match(await empty.innerText(),/No observed change matches your search/);
      assert.equal(await empty.locator('button').innerText(),'Reset Filters');
      await empty.locator('button').click();
      // A count whose tasks are gone after a refresh.
      await p.locator('#workTabTeam').click();await p.locator('[data-work-staff="Pat Reviewer"] [data-work-count=action]').first().click();
      for (const [u,body] of [['**/ssrs.xml',xml],['**/db/tasks.xml',tasksXml]]) await p.route(u,r=>r.fulfill({contentType:'application/xml',body:body.replaceAll('Pat Reviewer','Sam Test')}));
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await empty.locator('button').click();assert.equal(await records.count(),all);
    });

    await scenario("My Work: no Reset Filters while no report has loaded, or when all failed", async p=>{
      let release;const held=new Promise(r=>{release=r;});
      for (const u of ['**/*.xml','**/*.xml?*']) await p.route(u,async r=>{await held;await r.fulfill({status:503,body:'offline'});});
      await p.goto(origin);
      const empty=p.locator('#workBody .empty-state');
      const none=async when=>{for (const q of ['all','watch','quality']) {
        // The loading or failure dialog lies over the page: work the panel itself.
        await p.locator('[data-work-bucket='+q+']').evaluate(e=>e.click());
        await p.locator('#workSearch').evaluate(e=>{e.value='no such words';e.dispatchEvent(new Event('input',{bubbles:true}));});
        await p.waitForTimeout(300);
        assert.equal(await empty.count(),1,when+': '+q);assert.equal(await empty.locator('button').count(),0,when+': '+q);}};
      await p.evaluate(()=>document.getElementById('workCenterBtn').click());
      await none('loading');release();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await none('all failed');
    });

    // V, 7.54: these three list what this computer saved, with or without a report.
    await scenario("My Work: Reset Filters brings back saved changes and tracked records that a search hides, also with no report loaded", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      const backup={format:'permit-dashboard-personal',version:1,person:'Pat Reviewer',personal:{'TEST-2099-0777':{watch:true,doing:false,followup:'2020-01-01',note:'Synthetic note'}}};
      await p.locator('#workImport').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
      await p.locator('#workImportApply').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('backup restored'));
      for (const [u,body] of [['**/ssrs.xml',xml],['**/db/tasks.xml',tasksXml]]) await p.route(u,r=>r.fulfill({contentType:'application/xml',body:body.replaceAll('Pat Reviewer','Sam Test')}));
      await p.waitForTimeout(1100);await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const records=p.locator('#workBody [data-work-record]'),empty=p.locator('#workBody .empty-state');
      const open=q=>p.locator('[data-work-bucket='+q+']').first().evaluate(e=>e.click());
      await open('changes');const changes=await records.count();assert.ok(changes>0,'the reassigned tasks are saved changes');
      await p.waitForTimeout(500);
      for (const u of ['**/*.xml','**/*.xml?*']) await p.route(u,r=>r.fulfill({status:503,body:'offline'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const search=v=>p.locator('#workSearch').evaluate((e,x)=>{e.value=x;e.dispatchEvent(new Event('input',{bubbles:true}));},v);
      if (!await p.locator('#workBody').isVisible()) await p.evaluate(()=>document.getElementById('workCenterBtn').click());
      for (const [q,n] of [['changes',changes],['watch',1],['followup',1]]) {
        await open(q);assert.equal(await records.count(),n,q);
        await search('no such words');await empty.waitFor();
        await empty.locator('button').evaluate(e=>e.click());
        assert.deepEqual([await records.count(),await p.locator('#workSearch').inputValue()],[n,''],q);
      }
      // A queue that lists report records only has nothing to bring back.
      await open('all');await search('no such words');await empty.waitFor();assert.equal(await empty.locator('button').count(),0);
    });

    await scenario("workload counts drill into exact tasks, compact rows and record return", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();
      assert.match(await p.locator('#workFreshness').innerText(),/incomplete/);
      await p.locator('#workTabTeam').click();const row=p.locator('[data-work-staff="Pat Reviewer"]').first();
      await row.locator('[data-work-count=action]').click();
      assert.equal(await p.locator('#workBody [data-work-record]').count(),1);
      assert.match(await p.locator('#workBody').innerText(),/Pat Reviewer/);
      await p.locator('#workLayout').selectOption('table');assert.equal(await p.locator('.work-compact').count(),1);
      await p.locator('#workBody [data-work-act=details]').click();await p.locator('#drawerClose').click();
      assert.equal(await p.locator('#workBody [data-work-act=details]').evaluate(el=>el===document.activeElement),true);
      await p.locator('#workTabChanges').focus();await p.keyboard.press('ArrowRight');assert.equal(await p.locator('#workTabTeam').getAttribute('aria-selected'),'true');
      await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    });

    await scenario("personal backup restore is reviewed, preserves conflicts and surfaces due reminders", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();
      const backup={format:'permit-dashboard-personal',version:1,person:'Pat Reviewer',personal:{'TEST-2026-0002':{watch:true,doing:false,followup:'2020-01-01',note:'Private original'}}};
      const upload=async value=>p.locator('#workImport').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
      await upload(backup);await p.locator('#workImportApply').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('backup restored'));assert.match(await p.locator('#workDue').innerText(),/1 personal follow-ups/);
      await p.locator('#workDue button').click();assert.equal(await p.locator('#workBody [data-work-record]').count(),1);
      backup.personal['TEST-2026-0002'].note='Replacement';await upload(backup);await p.locator('#workImportApply').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('backup restored'));
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).personal['TEST-2026-0002'].note),'Private original');
      await upload(backup);await p.locator('#workImportReplace').check();await p.locator('#workImportApply').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('backup restored'));
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).personal['TEST-2026-0002'].note),'Replacement');
      const downloadPromise=p.waitForEvent('download');await p.locator('#workExport').click();const download=await downloadPromise;
      const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(exported.personal['TEST-2026-0002'].note,'Replacement');assert.equal(exported.sources,undefined);
      await upload(backup);await p.locator('#workImportPreview').waitFor({state:'visible'});await p.locator('#workImportCancel').click();
      await upload(backup);await p.locator('#workImportPreview').waitFor({state:'visible'});await p.locator('#workImportCancel').click();
      await upload({bad:true});await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('Invalid backup'));assert.equal(await p.locator('#workImportPreview').isVisible(),false);
    });

    await scenario("ARCH-07: an old or failed report takes back the advice on its own tasks, and a refresh gives it back", async p => {
      const ready=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);let fail=false;
      await p.route('**/db/tasks.xml',r=>fail?r.fulfill({status:503,body:'Synthetic outage'}):r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:tasksXml}));
      await p.goto(origin);await count(p,4);await ready();
      await p.locator('#workCenterBtn').click();await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      await p.locator('#workBuckets [data-work-bucket=action]').click();
      const card=p.locator('.work-record[data-work-record]').first();
      assert.match(await card.innerText(),/Your next action: review /);
      fail=true;await p.locator('#refreshBtn').click();await ready();
      assert.match(await card.innerText(),/Reported as yours: .*Refresh Data, or check Accela, before acting on it\. Not current: Assignments/);
      await p.locator('#workLayout').selectOption('table');
      assert.match(await p.locator('.work-compact').first().innerText(),/Reported as yours: /);
      await p.locator('[data-work-act=details]').first().click();await p.locator('#drFold-team').click();
      const text=await p.locator('#drawerBody').innerText();
      assert.match(text,/Reported as yours: /);assert.match(text,/Pat Reviewer\s*\(you\)/);assert.doesNotMatch(text,/Your next action/);
      await p.locator('#drawerClose').click();
      fail=false;await p.locator('#refreshBtn').click();await ready();
      assert.match(await p.locator('.work-compact').first().innerText(),/Your next action: review /);
    });

    await scenario("daily work spans reports, persists personal tracking and exposes team workload", async p => {
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:fs.readFileSync(path.join(root,'tests/fixtures/land_use_report.xml'),'utf8')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();
      await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      assert.match(await p.locator('#workSummary').innerText(),/actionable tasks across/);
      await p.locator('[data-work-bucket=all]').click();
      const card=p.locator('.work-record[data-work-record]').first();
      const id=await card.getAttribute('data-work-record');
      await card.locator('summary').click();
      await card.locator('[name=watch]').check();await card.locator('[name=doing]').check();
      await card.locator('[name=followup]').fill('2026-12-04');
      await card.locator('[name=note]').fill('<img src=x onerror=alert(1)> call applicant');
      await card.locator('button[type=submit]').click();
      await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      assert.match(await p.locator('#workMessage').innerText(),/saved/);
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#workCenter').isVisible(),true);
      assert.equal(await p.locator('#workPerson').inputValue(),'Pat Reviewer');
      await p.locator('[data-work-bucket=watch]').click();
      assert.equal(await p.locator('.work-record[data-work-record]').count(),1);
      assert.match(await p.locator('#workBody').innerText(),/Personal.*in progress/);
      await p.locator('#workBody summary').click();assert.equal(await p.locator('#workBody [name=note]').inputValue(),'<img src=x onerror=alert(1)> call applicant');
      assert.equal(await p.locator('#workBody img').count(),0);
      await p.locator('#workBody [name=note]').fill('Unsaved draft during refresh');
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#workBody [name=note]').inputValue(),'Unsaved draft during refresh');
      await p.locator('#workBody button[type=submit]').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      await p.locator('[data-work-act=details]').click();assert.match(await p.locator('#drawerBody').innerText(),/Your next action: /);
      await p.locator('#drFold-team').click();assert.match(await p.locator('#drawerBody').innerText(),/Next Action And Team/);await p.locator('#drawerClose').click();
      await p.locator('[data-work-bucket=team]').click();assert.match(await p.locator('#workBody').innerText(),/Staff Workload By Review Task/);
      await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await p.locator('#workTabPersonal').click();await p.locator('[data-work-bucket=followup]').click();assert.match(await p.locator('#workBody').innerText(),/2026-12-04/);
    });

    await scenario("work changes ignore failed refreshes and qualify records that leave a report", async p => {
      let stage=0;
      const report=()=>'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+(stage===2?'':'<Details RecordId="LNDUSE-2026-88777" TID4="1" TID5="1" Task="Agency Task" IsActive="Y" IsComplete="N" AssignedTo="'+(stage===1?'Sam Planner':'Alex Planner')+'" TaskStatus="In Review"/>')+'</Report>';
      await p.route('**/landuse.xml',r=>stage===3?r.fulfill({status:503,body:'offline'}):r.fulfill({contentType:'application/xml',body:report()}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();
      // 6.29 (PERF1 E): changes are tracked only for the chosen person.
      await p.locator('#workPerson').selectOption({label:'Alex Planner'});
      await p.locator('[data-work-bucket=changes]').click();assert.match(await p.locator('#workBody').innerText(),/No observed changes/);
      stage=1;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#workBody').innerText(),/No longer yours: [^\n]*Sam Planner/);
      await p.locator('#workBody [data-work-act=details]').click();assert.match(await p.locator('#drawerTitle').innerText(),/88777/);await p.locator('#drawerClose').click();
      await p.locator('[data-work-ack]').click();assert.match(await p.locator('#workBody').innerText(),/Acknowledged/);
      // Choosing a name starts a quiet baseline: Sam now holds the task.
      await p.locator('#workPerson').selectOption({label:'Sam Planner'});
      // Alex's acknowledged event stays stored, outside Sam's personal list.
      stage=3;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);assert.equal(await p.locator('#workBody .work-record').count(),0);
      stage=2;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#workBody').innerText(),/does not confirm completion/);
      await p.locator('[data-work-act=ack-all]').click();assert.equal(await p.locator('[data-work-ack]').count(),0);
    });

    await scenario("metrics drill-down reveals a filtered-out permit", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#q').fill('no such permit'); await count(p, 0);
      await p.locator('#metricsBtn').click();
      await p.locator('.m-drill[data-rev="Pat Reviewer"][data-bucket="ours"]').click();
      await p.locator('#mDrill .m-jump').click(); await count(p, 4);
      assert.equal(await p.locator('#q').inputValue(), '');
    });

    await scenario("metrics jump also clears a queue preset that hides the permit", async p => {
      await p.goto(origin); await count(p, 4);
      await p.selectOption('#queuePreset', 'unassigned');
      await p.locator('#metricsBtn').click();
      await p.locator('.m-drill[data-rev="Pat Reviewer"][data-bucket="ours"]').click();
      const id = await p.locator('#mDrill .m-jump').first().getAttribute('data-id');
      await p.locator('#mDrill .m-jump').first().click();
      assert.equal(await p.locator('#queuePreset').inputValue(), 'all');
      assert.equal(await p.locator('.rec[data-record-id="' + id + '"]').isVisible(), true);
      assert.equal(await p.evaluate(i => document.activeElement.getAttribute('data-record-id'), id), id);
    });

    await scenario("personal change lists and acknowledgments stay with their selected person", async p=>{
      await p.addInitScript(()=>{
        const at=new Date().toISOString();
        localStorage.setItem('permit-dash-work-v1',JSON.stringify({version:1,person:'Pat Reviewer',personal:{}}));
        localStorage.setItem('permit-dash-history-v1',JSON.stringify({version:2,sources:{},events:[
          {id:'pat',record:'TEST-2026-0002',text:'Synthetic Pat change',person:'Pat Reviewer',at},
          {id:'sam',record:'TEST-2026-0003',text:'Synthetic Sam change',person:'Sam Checker',at},
          {id:'legacy',record:'TEST-2026-0004',text:'Synthetic legacy change',at,seen:true}]}));
      });
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();await p.locator('#workTabChanges').click();
      assert.match(await p.locator('#workBody').innerText(),/Synthetic Pat change/);
      assert.doesNotMatch(await p.locator('#workBody').innerText(),/Synthetic Sam change|Synthetic legacy change/);
      const patCount=await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-history-v1')).events.filter(e=>e.person==='Pat Reviewer'&&!e.seen).length);
      assert.equal(await p.locator('#workTabChanges').innerText(),'Changes ('+patCount+')');
      await p.locator('#workPerson').selectOption('Sam Checker');
      assert.match(await p.locator('#workBody').innerText(),/Synthetic Sam change/);
      assert.doesNotMatch(await p.locator('#workBody').innerText(),/Synthetic Pat change/);
      await p.locator('[data-work-act=ack-all]').click();
      await p.waitForFunction(()=>{const h=JSON.parse(localStorage.getItem('permit-dash-history-v1'));return h.events.find(e=>e.id==='sam').seen;});
      const events=await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-history-v1')).events);
      assert.equal(!!events.find(e=>e.id==='pat').seen,false);assert.equal(events.find(e=>e.id==='legacy').seen,true);
      await p.locator('#workPerson').selectOption('');
      assert.doesNotMatch(await p.locator('#workBody').innerText(),/Synthetic Pat change|Synthetic Sam change/);
      assert.match(await p.locator('#workTabChanges').innerText(),/\(0\)/);
    });

    await scenario("empty results explain reset and metrics explain their scope", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#q').fill('no such permit'); await count(p, 0);
      assert.match(await p.locator('#emptyState').innerText(), /No permits match/);
      await p.locator('#emptyResetBtn').click(); await count(p, 4);
      assert.equal(await p.locator('#q').evaluate(el => el === document.activeElement), true);
      await p.locator('#metricsBtn').click();
      // Read to screen readers, not shown (6.23, staff request).
      assert.match(await p.locator('#metricsScope').textContent(), /filters do not change/);
      assert.ok((await p.locator('#metricsScope').evaluate(el => el.getBoundingClientRect().width)) <= 1);
    });

  // The Action Center's scenarios, in a file of their own.
  await require("../action_center_smoke.cjs")(scenario, origin);
};
