// Browser scenarios: foundation proofs (F1-F7, Q6 SQL server) and review history.
// Run just these with: node tools/browser_smoke.cjs foundation
"use strict";
const {assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("a registered fixed-field review remains searchable by its task and displayed actor", async p=>{
      const html=fs.readFileSync(path.join(root,"Permit_Review_Dashboard.html"),"utf8"),end=html.lastIndexOf("})();");
      const extension=lifecycleProfile+'\n(function(){'+
        'var merge=REPORT_SOURCES.lifecycle.merge;'+
        'REPORT_SOURCES.lifecycle.merge=function(permits,rows){var result=merge(permits,rows);permits.forEach(function(p){'+
        'if(p.has_lct){p.has_testReview=true;p.testReview_status="Assigned for Review";p.testReview_reviewer="Example Specialist";}});return result;};'+
        'REVIEW_TRACKS.lct={name:"Example",others:[],tasks:[{id:"testReview",prefix:"testReview",present:"has_testReview",label:"Example Safety Review"}]};'+
        '})();';
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:html.slice(0,end)+extension+'\n'+html.slice(end)}));
      const body='<Report xmlns="TestLifecycleRecords" Name="TestLifecycleRecords"><Details_Collection>'+
        '<Details RecordID="TEST-SEARCH-1" Address="1 Example Way" Issued="2026-12-01" AttemptId="1" Result="Fail" />'+
        '</Details_Collection></Report>';
      await p.route('**/test-lifecycle.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);
      await p.locator('input[name=section][value=lct]').locator('..').click();await count(p,1);
      assert.match(await p.locator('.rec:not(.hidden)').innerText(),/Example Specialist/);
      for(const term of ['safety','specialist','safety specialist']){
        await p.locator('#q').fill(term);await count(p,1);
      }
      await p.locator('#q').fill('specialist absent');await count(p,0);
    });

    await scenario("F5: note aliases stay editable after reload under the original personal key", async p=>{
      const old='TEST-2026-0002',alias=old.toLowerCase();
      await p.addInitScript(({old})=>localStorage.setItem('permit-dash-work-v1',JSON.stringify({version:1,personal:{[old]:{watch:true,doing:false,followup:'',note:'Retained synthetic note'}}})),{old});
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replaceAll('RECORD_ID="'+old+'"','RECORD_ID="'+alias+'"')}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();await p.locator('[data-work-bucket=watch]').click();
      const card=p.locator('[data-work-record="'+alias+'"]');await card.locator('details').evaluate(el=>el.open=true);
      assert.equal(await card.locator('textarea[name=note]').inputValue(),'Retained synthetic note');
      await card.locator('textarea[name=note]').fill('Updated synthetic note');
      await card.locator('form').evaluate(el=>el.requestSubmit());
      await p.waitForFunction(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).personal['TEST-2026-0002'].note==='Updated synthetic note');
      const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')));
      assert.equal(stored.version,1);assert.equal(stored.personal[alias],undefined);
      assert.doesNotMatch(await p.locator('#workStorage').innerText(),/Another window/);
    });

    await scenario("F3/R2: required dependencies load once, optional sources stay idle, and recovery keeps rows", async p=>{
      const html=fs.readFileSync(path.join(root,"Permit_Review_Dashboard.html"),"utf8"),end=html.lastIndexOf("})();");
      const extension=lifecycleProfile+'\nREPORT_SOURCES.requiredProof=Object.assign({},REPORT_SOURCES.lifecycle,{label:"Required proof",url:"test-required.xml",records:false,merge:function(){return {rows:0,skipped:0};},contract:Object.assign({},REPORT_SOURCES.lifecycle.contract,{depends:[],enriches:[]})});'+
        'REPORT_SOURCES.optionalProof=Object.assign({},REPORT_SOURCES.requiredProof,{url:"test-optional.xml",label:"Optional proof"});'+
        'REPORT_SOURCES.lifecycle.contract.depends=["requiredProof"];REPORT_SOURCES.lifecycle.contract.enriches=["optionalProof"];';
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:html.slice(0,end)+extension+'\n'+html.slice(end)}));
      let required=0,optional=0,fail=true;
      const empty='<Report xmlns="TestLifecycleRecords" Name="TestLifecycleRecords"><Details_Collection/></Report>';
      await p.route('**/test-required.xml',r=>{required++;return fail?r.fulfill({status:503,body:'Synthetic required source unavailable'}):r.fulfill({contentType:'application/xml',body:empty});});
      await p.route('**/test-optional.xml',r=>{optional++;return r.fulfill({contentType:'application/xml',body:empty});});
      const body=empty.replace('<Details_Collection/>','<Details_Collection><Details RecordID="TEST-REQ-1" Address="1 Example St" Issued="2026-03-02T00:00:00" AttemptId="1" Result="Fail" Inspector="Ivy Inspector" /></Details_Collection>');
      await p.route('**/test-lifecycle.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);assert.equal(required,0);assert.equal(optional,0);
      await p.locator('input[name=section][value=lct]').locator('..').click();await count(p,1);
      await p.waitForFunction(()=>/incomplete required-report coverage/.test(document.getElementById('sourceBanner').innerText));
      assert.equal(required,1);assert.equal(optional,0);
      assert.match(await p.locator('.src-badge[data-report=lifecycle]').innerText(),/Required report unavailable/);
      fail=false;await p.locator('#sourceBanner [data-act=retry]').click();
      await p.waitForFunction(()=>!document.getElementById('sourceBanner').innerText.includes('required-report coverage'));
      await count(p,1);assert.equal(required,2);assert.equal(optional,0);
      await p.locator('input[name=section][value=bcr]').locator('..').click();await count(p,4);
    });

    await scenario("F6: a test-only record view works through normal loading, filters, counts, details and saved state", async p=>{
      const html=fs.readFileSync(path.join(root,"Permit_Review_Dashboard.html"),"utf8"),end=html.lastIndexOf("})();");
      const page=html.slice(0,end)+"\n"+lifecycleProfile+"\n"+html.slice(end);
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:page}));
      let lifecycleHits=0;
      const row=(attempt,at,result)=>'<Details RecordID="TEST-2026-9101" Address="1 Issued Way" Issued="2026-03-02T00:00:00" AttemptId="'+attempt+'" AttemptAt="'+at+'" Result="'+result+'" Inspector="Ivy Inspector" />';
      await p.route('**/test-lifecycle.xml',r=>{lifecycleHits++;r.fulfill({contentType:'application/xml',
        body:'<Report xmlns="TestLifecycleRecords" Name="TestLifecycleRecords"><Details_Collection>'+row(2,'2026-03-04T14:00:00','Fail')+row(1,'2026-03-04T09:00:00','Pass')+'</Details_Collection></Report>'});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // Building Code Review is unchanged, and the profile's source is not loaded until its section opens.
      assert.equal(lifecycleHits,0);
      assert.doesNotMatch(await p.locator('#genTimeMeta').innerText(),/permits/);
      await p.locator('input[name=section][value=lct]').locator('..').click();
      await count(p,1);
      const rec=p.locator('.rec:not(.hidden)');
      assert.equal(await rec.getAttribute('data-record-id'),'TEST-2026-9101');
      assert.equal(lifecycleHits,1);
      assert.match(await p.locator('#countbar').innerText(),/^1 of 1 record/);
      const text=await rec.innerText();
      assert.match(text,/1 ISSUED WAY/);assert.match(text,/Ivy Inspector/);
      // Search and status cards are the shared ones.
      await p.locator('#q').fill('ivy');await count(p,1);
      // 6.52: every word, in any order, need not be next to each other.
      await p.locator('#q').fill('inspector issued ivy');
      await p.waitForFunction(()=>{const r=document.querySelector('.rec:not(.hidden)');return r&&/issued/i.test(Array.from(r.querySelectorAll('mark'),m=>m.textContent).join(' '))&&/ivy/i.test(Array.from(r.querySelectorAll('mark'),m=>m.textContent).join(' '));});
      await count(p,1);
      await p.locator('#q').fill('ivy nobody');await count(p,0);
      await p.locator('#q').fill('nobody here');await count(p,0);
      assert.equal(await p.locator('#emptyState').isVisible(),true);
      await p.locator('#q').fill('');await count(p,1);
      // Full Details: the registered section, keyboard close returns focus.
      const btn=(await openDetails(rec));await btn.focus();await p.keyboard.press('Enter');
      await p.waitForSelector('#drawer [data-section="lifecycle"]');
      assert.match(await p.locator('#drawer').innerText(),/2 attempt\(s\)/);
      await p.keyboard.press('Escape');
      await p.waitForFunction(()=>document.activeElement&&document.activeElement.classList.contains('details-btn'));
      // Back to review work: same four permits; then a reload reopens the saved record view.
      await p.locator('input[name=section][value=bcr]').locator('..').click();await count(p,4);
      await p.locator('input[name=section][value=lct]').locator('..').click();await count(p,1);
      await p.locator('#saveFiltersBtn').click();
      await p.reload();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'TEST-2026-9101');
    });

    await scenario("Q6: SQL foundation end to end: real server, typed scoped requests, shared views and lazy paged details", async p=>{
      const demo=await startSqlFoundationDemo();
      try {
        const seen=[];
        p.on('request',r=>{ if (r.url().indexOf('/db/sqlsyn_')>=0) seen.push(r.url().slice(demo.origin.length)); });
        await p.goto(demo.origin+'/');await count(p,4);
        assert.equal(seen.length,0,'no scoped or test source loads before its section opens');
        // Records source: one explicit scope, two views with independent membership, no review tasks.
        await p.locator('input[name=section][value=sqf]').locator('..').click();
        await count(p,4);
        assert.deepEqual(seen,['/db/sqlsyn_issued.xml?since=2026-11-01']);
        const ids=await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.getAttribute('data-record-id')).sort());
        assert.deepEqual(ids,['BLD-2099-00001','BLD-2099-00002','BLD-2099-00004','ZON-2099-00003']);
        await p.locator('input[name=rt][value=sqib]').locator('..').click();
        await count(p,2);
        await p.locator('input[name=rt][value=sqi]').locator('..').click();
        await count(p,4);
        // Lazy details for one permit: first page, then two more through server-issued cursors.
        const rec=p.locator('.rec[data-record-id="BLD-2099-00001"]');
        await rec.locator('.details-btn').click();
        const panel=p.locator('#drawerBody [data-scoped-section="sqlevents"]');
        await panel.locator('text=more exist').waitFor();
        assert.equal(await panel.locator('li[data-event]').count(),3);
        assert.match(seen[seen.length-1],/^\/db\/sqlsyn_events\.xml\?limit=3&record=BLD-2099-00001$/);
        await panel.locator('[data-scoped-more]').click();
        await p.waitForFunction(()=>document.querySelectorAll('#drawerBody li[data-event]').length===6);
        await panel.locator('[data-scoped-more]').click();
        await panel.locator('text=All 7 rows for this permit').waitFor();
        const events=await panel.locator('li[data-event]').evaluateAll(els=>els.map(e=>e.getAttribute('data-event')));
        assert.deepEqual(events,[1,2,3,4,5,6,7].map(n=>'BLD-2099-00001/00'+n));
        assert.ok(seen.some(u=>/after=[A-Za-z0-9_-]+$/.test(u)),'paged with a server-issued position');
        // A failing permit shows its own error and retry, never another permit's events.
        await p.locator('#drawerClose').click();
        const bad=p.locator('.rec[data-record-id="ZON-2099-00003"]');
        await bad.locator('.details-btn').click();
        const badPanel=p.locator('#drawerBody [data-scoped-section="sqlevents"]');
        await badPanel.locator('text=could not be loaded').waitFor();
        assert.equal(await badPanel.locator('li[data-event]').count(),0);
        assert.equal(await badPanel.locator('[data-scoped-retry]').count(),1);
        // Opened again, the window shows the same cached events without asking again.
        await p.locator('#drawerClose').click();
        const before=seen.length;
        await rec.locator('.details-btn').click();
        await p.locator('#drawer [data-scoped-section="sqlevents"] >> text=All 7 rows for this permit').waitFor();
        assert.equal(seen.length,before,'served from the scoped cache');
        await p.keyboard.press('Escape');
        // The detail source never touched the list or its counts; review work is unchanged.
        await count(p,4);
        await p.locator('input[name=section][value=bcr]').locator('..').click();await count(p,4);
        // Refused requests name the parameter, never the value, and run nothing.
        const refused=await p.evaluate(async()=>{const r=await fetch('/db/sqlsyn_events.xml?record=SECRET-1&sort=Seq');return [r.status,await r.text()];});
        assert.equal(refused[0],400);assert.doesNotMatch(refused[1],/SECRET/);
        assert.doesNotMatch(demo.log(),/BLD-2099-00001|SECRET/,'values stay out of the server log');
      } finally { demo.stop(); }
    });

    await scenario("Q6: a scoped import supersedes a pending fetch and keeps file provenance", async p=>{
      const demo=await startSqlFoundationDemo();
      let release;
      const gate=new Promise(r=>{release=r;});
      try {
        await p.route(demo.origin+'/',async route=>{
          const response=await route.fetch(),html=await response.text(),end=html.lastIndexOf("})();");
          await route.fulfill({response,body:html.slice(0,end)+'\nwindow.__scopedProof={import:scopedImport,cache:SCOPED_CACHE};\n'+html.slice(end)});
        });
        let started;
        const requested=new Promise(r=>{started=r;});
        await p.route('**/db/sqlsyn_events.xml?*',async route=>{
          const response=await route.fetch();started();await gate;await route.fulfill({response});
        });
        await p.goto(demo.origin+'/');await count(p,4);
        await p.locator('input[name=section][value=sqf]').locator('..').click();await count(p,4);
        const rec=p.locator('.rec[data-record-id="BLD-2099-00001"]');
        await rec.locator('.details-btn').click();await requested;
        const copy='<Report xmlns="DashboardSyntheticFoundation" Name="SyntheticEvents" DashboardSchema="1" DashboardScope="limit=3&amp;record=BLD-2099-00001"><Details_Collection><Details RecordID="BLD-2099-00001" Seq="009" EventType="Imported synthetic event" /></Details_Collection></Report>';
        await p.evaluate(copy=>window.__scopedProof.import('sqlsyn_events',copy,'synthetic copy'),copy);
        release();
        const panel=p.locator('#drawerBody [data-scoped-section="sqlevents"]');
        await panel.locator('text=From a downloaded file').waitFor();
        assert.match(await panel.innerText(),/Imported synthetic event/);
        assert.equal(await panel.locator('li[data-event]').count(),1);
        assert.doesNotMatch(await panel.innerText(),/live data/);
        const bad=await p.evaluate(copy=>{
          try {window.__scopedProof.import('sqlsyn_events',copy.replace('DashboardSchema="1"','DashboardSchema="99"'),'newer copy');return '';}
          catch(err){return err.message;}
        },copy);
        assert.match(bad,/unsupported schema/);
        assert.equal(await p.evaluate(()=>window.__scopedProof.cache.entries.values().next().value.source),'file');
      } finally { release();demo.stop(); }
    });

    await scenario("Q6: page cache pressure keeps partial rows with an explicit limit", async p=>{
      const demo=await startSqlFoundationDemo();
      try {
        await p.route(demo.origin+'/',async route=>{
          const response=await route.fetch(),html=await response.text(),end=html.lastIndexOf("})();");
          await route.fulfill({response,body:html.slice(0,end)+'\nSCOPED_CACHE.maxEntries=2;window.__scopedProof={cache:SCOPED_CACHE,chains:_scopedChains};\n'+html.slice(end)});
        });
        await p.goto(demo.origin+'/');await count(p,4);
        await p.locator('input[name=section][value=sqf]').locator('..').click();await count(p,4);
        const rec=p.locator('.rec[data-record-id="BLD-2099-00001"]');await rec.locator('.details-btn').click();
        const panel=p.locator('#drawerBody [data-scoped-section="sqlevents"]');
        await panel.locator('text=more exist').waitFor();await panel.locator('[data-scoped-more]').click();
        await p.waitForFunction(()=>document.querySelectorAll('#drawerBody li[data-event]').length===6);
        await panel.locator('[data-scoped-more]').click();await panel.locator('text=reached its safe cache limit').waitFor();
        assert.equal(await panel.locator('li[data-event]').count(),6);
        assert.doesNotMatch(await panel.innerText(),/All 6/);
        const held=await p.evaluate(()=>({entries:window.__scopedProof.cache.entries.size,
          keysOnly:Array.from(window.__scopedProof.chains.values()).every(c=>c.pages.every(k=>typeof k==='string'))}));
        assert.deepEqual(held,{entries:2,keysOnly:true});
      } finally {demo.stop();}
    });

    await scenario("F6: views sharing a track keep distinct selector membership and counts", async p=>{
      const html=fs.readFileSync(path.join(root,"Permit_Review_Dashboard.html"),"utf8"),end=html.lastIndexOf("})();");
      const extension=lifecycleProfile+'\nRECORD_SELECTORS.unissued=function(records){return records.filter(function(p){return p.has_lct&&recordLifecycle(p).state==="unknown";});};'+
        'SECTIONS.push({id:"lcu",label:"Unissued (test)"});'+
        'REVIEW_TYPES.push(Object.assign({},REVIEW_TYPES.filter(function(v){return v.id==="lct";})[0],{id:"lcu",section:"lcu",label:"Unissued (test)",selector:"unissued"}));';
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:html.slice(0,end)+extension+'\n'+html.slice(end)}));
      const row=(id,issued)=>'<Details RecordID="'+id+'" Address="1 Example St" Issued="'+issued+'" AttemptId="1" AttemptAt="2026-03-04T09:00:00" Result="Fail" Inspector="Ivy Inspector" />';
      await p.route('**/test-lifecycle.xml',r=>r.fulfill({contentType:'application/xml',body:'<Report xmlns="TestLifecycleRecords" Name="TestLifecycleRecords"><Details_Collection>'+row('TEST-2026-9201','2026-03-02T00:00:00')+row('TEST-2026-9202','')+'</Details_Collection></Report>'}));
      await p.goto(origin);await count(p,4);
      await p.locator('input[name=section][value=lct]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'TEST-2026-9201');
      assert.match(await p.locator('#countbar').innerText(),/^1 of 1 record/);
      await p.locator('input[name=section][value=lcu]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'TEST-2026-9202');
      assert.match(await p.locator('#countbar').innerText(),/^1 of 1 record/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      assert.match(await p.locator('#drawer').innerText(),/TEST-2026-9202/);
      await p.locator('#drawerClose').click();
      await p.locator('#metricsBtn').click();
      assert.doesNotMatch(await p.locator('#metricsPanel').innerText(),/2 records|2 permits/);
    });

    await scenario("Review History loads only when Metrics opens, once, with definitions and attribution", async p=>{
      let hits=0;
      const day=n=>{const d=new Date(Date.now()-n*86400000);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+'T00:00:00';};
      const row=(id,seq,status,n,by)=>'<Details RecordID="'+id+'" ProcessId="1" StepId="3" Task="Plan Review" Status="'+status+'" StatusDate="'+day(n)+'" Seq="'+seq+'" ActionBy="'+(by||'')+'" />';
      const body='<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory" DashboardSource="database"><History><Details_Collection>'+
        row('HIS-1',1,'Assigned for Review',30)+row('HIS-1',2,'Additional Info Required',28,'Pat Reviewer')+
        row('HIS-1',3,'Revision Received',20)+row('HIS-1',4,'Approved',15,'Sam Checker')+
        row('HIS-2',1,'Assigned for Review',10)+'</Details_Collection></History></Report>';
      await p.route('**/db/history.xml',r=>{hits++;return r.fulfill({contentType:'application/xml',body});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits,0);
      await p.locator('#metricsBtn').click();
      await p.waitForSelector('#mHistory .m-defs');
      const text=await p.locator('#mHistory').innerText();
      assert.match(text,/review history/i);assert.match(text,/live data/);assert.match(text,/Plan Review tasks/);
      assert.match(text,/median applicant wait/i);assert.match(text,/1 not decided yet/);
      assert.match(text,/Sam Checker/);assert.match(text,/Pat Reviewer/);
      await p.locator('#metricsBtn').click();await p.locator('#metricsBtn').click();
      await p.waitForSelector('#mHistory .m-defs');
      assert.equal(hits,1);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      await p.waitForFunction(()=>/Building Code and Zoning reviews only/.test(document.getElementById('mHistory').innerText));
      assert.equal(hits,1);
    });

    await scenario("F7: a bounded history payload narrows the period and says so; a truncated task is left out", async p=>{
      const day=n=>{const d=new Date(Date.now()-n*86400000);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+'T00:00:00';};
      const row=(id,seq,status,n,by,extra)=>'<Details RecordID="'+id+'" ProcessId="1" StepId="3" Task="Plan Review" Status="'+status+'" StatusDate="'+day(n)+'" Seq="'+seq+'" ActionBy="'+(by||'')+'" Bounded="Y"'+(extra||'')+' />';
      const body='<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory" DashboardSource="database"><History><Details_Collection>'+
        row('BND-1',1,'Assigned for Review',40)+row('BND-1',2,'Approved',30,'Pat Reviewer')+
        row('BND-2',1,'Assigned for Review',12)+row('BND-2',2,'Approved',10,'Sam Checker')+
        row('BND-3',1,'Assigned for Review',20,'',' Truncated="Y"')+'</Details_Collection></History></Report>';
      await p.route('**/db/history.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#metricsBtn').click();
      await p.waitForSelector('#mHistory .m-defs');
      const text=await p.locator('#mHistory').innerText();
      assert.match(text,/More review history exists than the dashboard loads at once/);
      assert.match(text,/The figures start on/);
      assert.match(text,/1 task has more than 100 statuses and is left out/);
      // Pat's decision fell on the oldest kept task's last day, not complete: only Sam's counts.
      assert.match(text,/Sam Checker/);assert.doesNotMatch(text,/Pat Reviewer/);
    });

    await scenario("F7: a cap reached today explains that no complete history period is available", async p=>{
      const d=new Date();const date=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      const body='<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><Details_Collection><Details RecordID="BND-TODAY" ProcessId="1" StepId="3" Task="Plan Review" Status="Assigned for Review" StatusDate="'+date+'T00:00:00" Seq="1" Bounded="Y" /></Details_Collection></Report>';
      await p.route('**/db/history.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);await p.locator('#metricsBtn').click();
      await p.waitForFunction(()=>/No complete review-history period/.test(document.getElementById('mHistory').innerText));
      assert.doesNotMatch(await p.locator('#mHistory').innerText(),/figures cover the whole period|No Plan Review History|not decided yet/);
    });

    await scenario("F3: an unsupported history format preserves the earlier copy and retries", async p=>{
      let schema='1';
      const body='<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><Details_Collection/></Report>';
      await p.route('**/db/history.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Schema':schema},body}));
      await p.goto(origin);await count(p,4);await p.locator('#metricsBtn').click();
      await p.waitForSelector('#historyRefresh');
      schema='3';await p.locator('#historyRefresh').click();await p.waitForSelector('#historyRetry');
      assert.match(await p.locator('#mHistory').innerText(),/newer format.*Close and reopen.*Showing the copy loaded earlier/s);
      schema='1';await p.locator('#historyRetry').click();await p.waitForSelector('#historyRefresh');
      assert.doesNotMatch(await p.locator('#mHistory').innerText(),/latest refresh failed/);
    });

    await scenario("Review History failure is shown in the panel with a retry, and the rest of Metrics works", async p=>{
      let fail=true;
      await p.route('**/db/history.xml',r=>fail?r.fulfill({status:502,contentType:'text/plain',body:'database unavailable'}):
        r.fulfill({contentType:'application/xml',body:'<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><History><Details_Collection></Details_Collection></History></Report>'}));
      await p.goto(origin);await count(p,4);
      await p.locator('#metricsBtn').click();
      await p.waitForSelector('#historyRetry');
      assert.match(await p.locator('#mHistory').innerText(),/could not be loaded: HTTP 502/);
      assert.match(await p.locator('#metricsPanel').innerText(),/needs review/i);
      fail=false;await p.locator('#historyRetry').click();
      await p.waitForFunction(()=>/No .* history in this period/.test(document.getElementById('mHistory').innerText));
    });

    await scenario("R5: a wrong history answer is a recoverable error; a failed refresh keeps the old copy and says so", async p=>{
      let mode='wrong';
      const good='<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><History><Details_Collection></Details_Collection></History></Report>';
      await p.route('**/db/history.xml',r=>mode==='wrong'?r.fulfill({contentType:'application/xml',body:'<Wrong/>'}):
        mode==='fail'?r.fulfill({status:502,contentType:'text/plain',body:'database unavailable'}):
        r.fulfill({contentType:'application/xml',body:good}));
      await p.goto(origin);await count(p,4);
      await p.locator('#metricsBtn').click();
      await p.waitForSelector('#historyRetry');
      assert.match(await p.locator('#mHistory').innerText(),/not the dashboard's review history/);
      mode='good';await p.locator('#historyRetry').click();
      await p.waitForSelector('#historyRefresh');
      mode='fail';await p.locator('#historyRefresh').click();
      await p.waitForSelector('#historyRetry');
      const text=await p.locator('#mHistory').innerText();
      assert.match(text,/latest refresh failed: HTTP 502/);assert.match(text,/Showing the copy loaded earlier/);
      assert.match(text,/No Plan Review history in this period/);
      mode='good';await p.locator('#historyRetry').click();
      await p.waitForSelector('#historyRefresh');
      assert.doesNotMatch(await p.locator('#mHistory').innerText(),/refresh failed/);
    });

    // FND-02 (docs/VIEW_COVERAGE.md): every view the page registers, found on the
    // page itself, in each state its data can be in. A view added later is held
    // to the same without a change here. The answers are those of the
    // hand-written decision cases, on the day those cases are written for.
    const everyView = require('../../tests/js/view-worlds.js'), DAY = new Date('2099-03-18T09:00:00-05:00');
    const noRows = text => text.replace(/<Details\b[^>]*\/>/g, '');
    async function everyViewPage(p){
      const file = {'/ssrs.xml': 'review_cases_main.xml', '/historic.xml': 'review_cases_historic.xml', '/db/tasks.xml': 'review_cases_tasks.xml', '/db/issuance.xml': 'issuance_cases_answer.xml',
        '/db/intake.xml': 'intake_cases_answer.xml', '/landuse.xml': 'site_plan_cases_answer.xml', '/site_approvals.xml': 'site_approvals.xml', '/db/issued.xml': 'issued_cases_answer.xml',
        '/db/issued_inspections.xml': 'issued_inspections_cases_answer.xml', '/db/issued_contacts.xml': 'issued_contacts.xml', '/db/certificates.xml': 'co_cases_answer.xml', '/db/certificate_contacts.xml': 'certificate_contacts.xml'};
      const made = JSON.parse(fs.readFileSync(path.join(root, 'docs/SOURCE_MANIFEST.json'), 'utf8')).database_views, held = [], state = {mode: 'ok', only: null, held};
      await p.clock.setFixedTime(DAY);
      for (const [url, name] of Object.entries(file)) await p.route('**' + url, async r => {
        const mode = state.only && !state.only.includes(url) ? 'ok' : state.mode, body = everyView.fixture(name), view = made[(/^\/db\/(\w+)\.xml$/.exec(url) || [])[1]];
        const fine = () => r.fulfill({contentType: 'application/xml', body: mode === 'empty' ? noRows(body) : body, headers: {'X-Dashboard-Freshness': 'live', 'X-Dashboard-Schema': String(view ? view.schema : 1),
          'X-Dashboard-Fetched-At': new Date(DAY - (mode === 'old' ? 80 * 3600e3 : 0)).toISOString()}});
        // The first load waits for the main report with a page of its own, and
        // says so there (the area sources); here it is the one that has come.
        if (url === '/ssrs.xml' && state.first && mode !== 'empty') return r.fulfill({contentType: 'application/xml', body});
        if (mode === 'fail') return r.fulfill({status: 503, contentType: 'text/plain', body: 'synthetic unavailable source'});
        return mode === 'hold' ? held.push(fine) : fine();
      });
      return state;
    }
    const viewsOf = p => p.evaluate(() => Array.from(document.querySelectorAll('input[name=rt]')).map(e => ({id: e.value, section: e.parentElement.dataset.section, queue: e.parentElement.dataset.queueOf || ''})));
    const at = (p, v) => p.evaluate(id => { const e = document.querySelector('input[name=rt]:checked'); return !!e && e.value === id; }, v.id);
    async function openView(p, v){
      if (!await p.locator('input[name=section][value="' + v.section + '"]').isChecked()) await p.locator('input[name=section][value="' + v.section + '"]').locator('..').click();
      if (!await at(p, v)) {
        if (v.queue) { await openView(p, {id: v.queue, section: v.section}); await p.locator('#queueChips [data-queue-view="' + v.id + '"]').click(); }
        else await p.locator('input[name=rt][value="' + v.id + '"]').locator('..').click();
      }
      assert.ok(await at(p, v), v.id + ' does not open');
    }
    const quiet = p => p.waitForFunction(() => !document.querySelector('#refreshBtn:disabled') && !document.querySelector('#reportBadges [data-state=loading], #reportBadges [data-state=refreshing]'));
    const say = p => p.evaluate(() => { const t = id => { const e = document.getElementById(id); return e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ').trim() : ''; };
      return {count: t('countbar'), empty: t('emptyState'), told: [t('sourceBanner'), t('viewIncomplete'), t('loadNotice'), t('loadFailure')].join(' ').trim(), rows: document.querySelectorAll('#list .rec:not(.hidden)').length}; });

    await scenario("FND-02: every view says it is loading, failed, old or empty, each in its own words, and recovers", async p => {
      p.setDefaultTimeout(8000); const state = await everyViewPage(p); state.mode = 'hold'; state.first = true;
      await p.goto(origin);
      const views = await viewsOf(p); assert.ok(views.length >= 17, views.length + ' views');
      const own = v => ['plan', 'zon'].includes(v.id);     // read the main report alone
      for (const v of views.filter(v => !own(v))) {
        await openView(p, v); const now = await say(p); if (v.id === 'sign' && now.rows) { assert.ok(now.told, 'sign does not say that more may come'); continue; }
        assert.equal(now.rows, 0, v.id); assert.doesNotMatch(now.count, /\d/, v.id + ' counts before its report is here: ' + now.count);
        assert.equal(now.empty, '', v.id + ' calls a list that is still loading empty: ' + now.empty);
      }
      state.mode = 'ok'; state.first = false; while (state.held.length) await state.held.shift()();
      await quiet(p);
      for (const v of views) { await openView(p, v); await quiet(p); const now = await say(p); assert.ok(now.rows > 0 && /^\d/.test(now.count), v.id + ' has no rows once its report is here: ' + now.count); v.rows = now.count; }
      // Refresh Data reads a report loaded on request only where it is open.
      const again = async v => { await openView(p, v); await quiet(p); await p.locator('#refreshBtn').click(); await quiet(p); };
      // Everything failed after a good load: the earlier rows stay, and that is said.
      state.mode = 'fail';
      for (const v of views) { await again(v); const now = await say(p); assert.ok(now.told, v.id + ' does not say that its refresh failed'); assert.ok(now.rows > 0 || !/\b0 of 0\b/.test(now.count) && now.empty, v.id + ' shows a failed refresh as an empty list: ' + now.count); }
      state.mode = 'ok';
      for (const v of views) { await again(v); assert.equal((await say(p)).count, v.rows, v.id + ' does not recover'); }
      state.mode = 'empty';
      for (const v of views) { await again(v); const now = await say(p); assert.equal(now.rows, 0, v.id); assert.match(now.empty, /^No (permits|records) /, v.id + ' does not say that it is empty: ' + now.empty);
        assert.equal(await p.locator('#emptyResetBtn').isVisible(), false, v.id + ' offers to reset filters that are not set'); }   // TRIAL-187-S
      everyView.held('tools/smoke/foundation.cjs::FND-02: every view says it is loading', 'counts empty loading failed recovery', views.map(v => v.id));
    });

    await scenario("FND-02: a view that never loaded its report, has an old one or misses a part says so", async p => {
      p.setDefaultTimeout(8000); const state = await everyViewPage(p); state.mode = 'fail'; state.first = true;
      await p.goto(origin); await quiet(p);
      const all = await viewsOf(p), views = all.filter(v => !['plan', 'zon'].includes(v.id));
      for (const v of views) { await openView(p, v); await quiet(p); const now = await say(p); if (v.id === 'sign' && now.rows) { assert.ok(now.told, 'sign does not say that letters may be missing'); continue; } assert.doesNotMatch(now.count, /\d/, v.id + ' counts what never loaded: ' + now.count); assert.ok(now.told && !/^No (permits|records) /.test(now.empty), v.id + ': ' + now.empty); }
      state.mode = 'old'; state.first = false; await p.locator('#refreshBtn').click(); await quiet(p);
      for (const v of all) { await openView(p, v); await quiet(p); assert.match((await say(p)).told, /\d+ (hours|days) ago|out of date/, v.id + ' does not say how old its data is'); }
      // One companion at a time: each view that reads it names it.
      const partial = {'/db/issued_inspections.xml': ['issued', 'needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired'], '/db/certificate_contacts.xml': ['co'], '/site_approvals.xml': ['lu'], '/db/issuance.xml': ['issue', 'intake', 'needinfo', 'intakeother', 'sign'], '/db/tasks.xml': ['sign', 'plan', 'zon', 'hist']}, said = [];
      for (const [url, ids] of Object.entries(partial)) {
        await p.unrouteAll(); const next = await everyViewPage(p); next.mode = 'fail'; next.only = [url];
        await p.goto(origin); await quiet(p);
        for (const v of all.filter(x => ids.includes(x.id))) { await openView(p, v); await quiet(p); said.push(v.id);
          // In the lists of reviews the assignments decide no row: the queue that asks for them says so.
          if (url === '/db/tasks.xml' && v.id !== 'sign') { await p.locator('#queuePreset').selectOption('unassigned'); assert.match((await say(p)).empty, /The person assigned is not reported or not certain for \d+ permits? in this view/, v.id); await p.locator('#queuePreset').selectOption('all'); continue; }
          assert.match((await say(p)).told, /could not be|unavailable|missing|incomplete/i, v.id + ' does not say that ' + url + ' failed'); }
      }
      everyView.held('tools/smoke/foundation.cjs::FND-02: a view that never loaded', 'stale', all.map(v => v.id));
      everyView.held('tools/smoke/foundation.cjs::FND-02: a view that never loaded', 'partial', said);
    });

    await scenario("FND-02: in every view search, sort, count, Copy List, a saved filter and the keyboard work on its own records", async p => {
      await p.addInitScript(() => { window.__clip = []; Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
        write: async items => { window.__clip.push(await (await items[0].getType('text/plain')).text()); }, writeText: async t => { window.__clip.push(t); }}}); });
      p.setDefaultTimeout(8000); await everyViewPage(p); await p.goto(origin); await quiet(p);
      const views = await viewsOf(p);
      for (const v of views) {
        await openView(p, v); await quiet(p);
        await p.evaluate(() => { window.__clip = []; }); await p.locator('#copyListBtn').click(); await p.waitForFunction(() => window.__clip.length);
        const lines = (await p.evaluate(() => window.__clip[0])).split('\r\n').map(l => l.split('\t')), first = lines.findIndex(l => l[0] === 'Record'), rows = lines.slice(first + 1), ids = rows.map(r => r[0]);
        const shown = Number(/^([\d,]+) of ([\d,]+)/.exec((await say(p)).count)[1].replace(',', ''));
        assert.equal(rows.length, shown, v.id + ': the count is not the copied list');
        assert.equal(new Set(ids).size, ids.length, v.id + ' lists a record twice');
        const drawn = await p.locator('#list .rec:not(.hidden)').evaluateAll(l => l.map(r => r.dataset.recordId)); assert.deepEqual(drawn, ids.slice(0, drawn.length), v.id + ': the copied order is not the list\'s');
        // One direction by age, whatever the direction; a row without an age is last.
        const days = rows.map(r => r[6]).filter(d => d !== '').map(Number), steps = days.slice(1).map((d, i) => Math.sign(d - days[i])).filter(Boolean); v.mixed = new Set(steps).size > 1;
        const id = ids[Math.min(2, ids.length - 1)];
        await p.locator('#q').fill(id); await p.waitForFunction(id => { const r = document.querySelectorAll('#list .rec:not(.hidden)'); return r.length === 1 && r[0].dataset.recordId === id; }, id);
        // By keyboard: into Full Details of this record and back to where it was.
        const open = p.locator('#list .rec:not(.hidden) .details-btn'); await open.focus(); await p.keyboard.press('Enter');
        await p.waitForFunction(id => document.querySelector('#drawer [data-record-id="' + id + '"]'), id);
        assert.ok(await p.evaluate(() => document.getElementById('drawer').contains(document.activeElement)), v.id + ': the focus stays behind the window');
        await p.keyboard.press('Escape'); await p.waitForFunction(() => document.activeElement && document.activeElement.matches('#list .rec:not(.hidden) .details-btn'));
        await p.locator('#q').fill('nothing has this'); await p.waitForFunction(() => !document.querySelector('#list .rec:not(.hidden)'));
        assert.match((await say(p)).empty, /match this view and your filters/, v.id);
        await p.locator('#clear').click(); await p.waitForFunction(n => document.querySelectorAll('#list .rec:not(.hidden)').length === n, drawn.length);
        assert.ok(await at(p, v), v.id + ': Reset leaves the view');
      }
      assert.deepEqual(views.filter(v => v.mixed).map(v => v.id), [], 'lists whose ages go up and down');
      // A saved filter opens its view with the card chosen in it.
      const cards = () => p.evaluate(() => Array.from(document.querySelectorAll('.f-cat:checked')).map(e => e.value));
      for (const v of views) {
        await openView(p, v); await quiet(p); const card = await p.evaluate(() => { const l = Array.from(document.querySelectorAll('.f-cat')).map(e => e.closest('label')).find(l => l.getClientRects().length); if (l) l.click(); return !!l; }); const chosen = await cards(), n = (await say(p)).count;
        assert.equal(chosen.length, card ? 1 : 0, v.id);   // a queue of one status has no cards
        await p.locator('#saveFiltersBtn').click();
        await p.reload(); await quiet(p); assert.ok(await at(p, v), v.id + ': its saved filter opens another view');
        assert.deepEqual([await cards(), (await say(p)).count], [chosen, n], v.id);
        await p.locator('#clear').click();
      }
      everyView.held('tools/smoke/foundation.cjs::FND-02: in every view search, sort', 'sorting search filters saved counts details copy keyboard', views.map(v => v.id));
    });
};
