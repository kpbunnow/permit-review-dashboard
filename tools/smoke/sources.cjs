// Browser scenarios: loading reports: lazy sources, refresh, failures, downloaded files and recovery.
// Run just these with: node tools/browser_smoke.cjs sources
"use strict";
const {catchDrafts, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("single source refresh waits, reuses identical data and rejects a mismatched confirmation", async p=>{
      const token='a'.repeat(64), requests=[];
      let release;
      const wait=new Promise(resolve=>{release=resolve;});
      await p.route('**/ssrs.xml',async r=>{
        requests.push(r.request().headers()['x-dashboard-snapshot']);
        if(requests.length===2)await wait;
        const headers={'X-Dashboard-Snapshot':requests.length===3?'b'.repeat(64):token};
        return requests.length===1 || requests.length===4 ?
          r.fulfill({headers,contentType:'application/xml',body:xml}):r.fulfill({headers,status:204});
      });
      await p.goto(origin);await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      let others=0;
      p.on('request',r=>{if(/\.xml$/.test(r.url())&&!r.url().endsWith('/ssrs.xml'))others++;});
      await p.locator('#sourceRefresh summary').click();
      const btn=p.locator('#sourceChoices [data-source=main]');
      await p.evaluate(()=>{window.original=document.querySelector('#list .rec:not(.hidden)');});
      await btn.click();
      try{
        await p.waitForFunction(()=>/Active Workflow \(\d+ s\)/.test(document.getElementById('sourceProgress').textContent));
        assert.ok(await p.evaluate(()=>window.original.isConnected));
        assert.ok(await p.locator('#refreshBtn').isDisabled());
      }finally{release();}
      const done=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await done();
      assert.ok(await p.evaluate(()=>window.original.isConnected));
      assert.match(await p.locator('#supportSummary').textContent(),/unchanged \(reused in memory\)/);
      assert.equal(await p.locator('#sourceProgress').textContent(),'');
      await btn.click();await done();
      assert.match(await btn.innerText(),/Retry/);
      await count(p,4);
      await btn.click();await done();
      assert.doesNotMatch(await btn.innerText(),/Retry/);
      assert.deepEqual(requests,['new',token,token,token]);
      assert.equal(others,0);
    });

    await scenario("file replacement invalidates reuse and late replies cannot end a newer refresh", async p=>{
      const token='c'.repeat(64);
      let hold;
      let first=true;
      await p.route('**/ssrs.xml',route=>{
        if(!first){hold(route);return;}
        first=false;
        return route.fulfill({contentType:'application/xml',body:xml,headers:{'X-Dashboard-Snapshot':token}});
      });
      await p.goto(origin);await count(p,4);
      const done=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await done();
      await p.locator('#sourceRefresh summary').click();
      const btn=p.locator('#sourceChoices [data-source=main]');
      const request=async()=>{
        const intercepted=new Promise(resolve=>{hold=resolve;});
        await btn.click();return intercepted;
      };
      const old=await request();
      assert.equal(old.request().headers()['x-dashboard-snapshot'],token);
      const manual='<Report xmlns="Permit_Active_Workflow"><Details RECORD_ID="TEST-MANUAL" PlanReview_STATUS="Assigned for Review" /></Report>';
      await p.locator('#fileInput').setInputFiles({name:'chosen.xml',mimeType:'application/xml',buffer:Buffer.from(manual)});
      await count(p,1);await done();
      const next=await request();
      assert.equal(next.request().headers()['x-dashboard-snapshot'],'new');
      const response=p.waitForResponse('**/ssrs.xml');
      await old.fulfill({status:204,headers:{'X-Dashboard-Snapshot':token}});
      // A 204 is complete at the headers. Waiting for a body completion
      // event can hang indefinitely in Chromium on an intercepted 204.
      assert.equal((await response).status(), 204);
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.ok(await p.locator('#refreshBtn').isDisabled());
      await count(p,1);
      await next.fulfill({contentType:'application/xml',body:xml});
      await done();await count(p,4);
    });

    await scenario("reports load with the section that uses them, once, and My Work loads them all", async p=>{
      const hits={landuse:0,tasks:0};let release;const gate=new Promise(r=>{release=r;});
      await p.route('**/landuse.xml',async r=>{hits.landuse++;await gate;await r.fulfill({contentType:'application/xml',body:landUseXml});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits.landuse,0);
      await p.locator('#supportDetails > summary').click();assert.match(await p.locator('#supportSummary').innerText(),/Site Plan: not loaded yet/i);
      // Switching back and forth while it loads shares the one request.
      await p.locator('input[name=section][value=lu]').locator('..').click();
      await p.locator('input[name=section][value=bcr]').locator('..').click();
      await p.locator('input[name=section][value=lu]').locator('..').click();
      release();await count(p,4);assert.equal(hits.landuse,1);
      // A refresh keeps every shown copy current.
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);assert.equal(hits.landuse,2);
    });

    await scenario("support details update after a lazy source commits and identify SQL and partial loads", async p => {
      let release; const gate=new Promise(r=>{release=r;});
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('<Report ', '<Report DashboardSource="database" ')}));
      await p.route('**/landuse.xml',async r=>{await gate; await r.fulfill({contentType:'application/xml',body:landUseXml.replace('<Report ', '<Report DashboardSource="database" ')});});
      await p.goto(origin); await count(p,4); await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#supportDetails > summary').click();
      assert.match(await p.locator('#supportSummary').innerText(), /State: partial/);
      assert.match(await p.locator('#supportSummary').innerText(), /Source: database/);
      await p.locator('input[name=section][value=lu]').locator('..').click();
      await p.waitForFunction(()=>/Site Plan: loading/.test(document.getElementById('supportSummary').textContent));
      assert.match(await p.locator('#supportSummary').innerText(), /State: loading/);
      release(); await count(p,4);
      await p.waitForFunction(()=>/Site Plan: ready/.test(document.getElementById('supportSummary').textContent));
      const text=await p.locator('#supportSummary').innerText();
      assert.doesNotMatch(text,/Site Plan: loading/); assert.match(text,/Site Plan: ready.*source database/);
      assert.doesNotMatch(text,/TEST-|Reviewer|http:|\.xml/);
    });

    await scenario("opening My Work fetches the reports its combined counts need", async p=>{
      let landuse=0;
      await p.route('**/landuse.xml',r=>{landuse++;r.fulfill({contentType:'application/xml',body:landUseXml});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(landuse,0);
      const fetched=p.waitForResponse(r=>r.url().endsWith('/landuse.xml'));
      await p.locator('#workCenterBtn').click();await fetched;assert.equal(landuse,1);
      // My Work stays open across a reload, so the next start loads everything at once.
      await p.reload();await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);assert.equal(landuse,2);
    });

    await scenario("late supplemental data preserves open comments, contact choices and keyboard focus",async p=>{
      let release;const gate=new Promise(resolve=>{release=resolve;});
      await p.route('**/historic.xml',async r=>{await gate;await r.fulfill({body:historicXml,contentType:'application/xml'});});
      await p.route('**/landuse.xml',r=>r.fulfill({body:landUseXml.replace('Det_Comments=""','Det_Comments="'+('Synthetic long comment. '.repeat(15))+'"'),contentType:'application/xml'}));
      await p.goto(origin);await count(p,4);await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,4);
      const row=p.locator('.rec[data-record-id="LNDUSE-2026-90001"]');const comments=row.locator('.track:visible .task-comments').first();await comments.locator('summary').click();
      await row.locator('.cbtn').click();assert.equal(await row.locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');await row.locator('.pick').first().check();const email=await row.locator('.pick').first().getAttribute('data-email');
      const template=await row.locator('input[type=radio]:checked').inputValue();release();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await comments.evaluate(el=>el.open),true);
      assert.equal(await row.locator('.cpanel').isVisible(),true);assert.equal(await row.locator('.tmpl-body').evaluate(el=>el.classList.contains('open')),true);
      assert.equal(await row.locator('input[type=radio]:checked').inputValue(),template);assert.equal(await row.locator('.pick:checked').getAttribute('data-email'),email);
      assert.equal(await row.locator('.pick:checked').evaluate(el=>el===document.activeElement),true);
    });

    await scenario("Email refresh: after a changed review the old template is not used, and the choice is reset", async p=>{
      const drafts=await catchDrafts(p);
      const item={id:"line",view:"plan",rule:"card_inline",name:"In line",subject:"{record}",body:"Your plan is in line for review."};
      const html=fs.readFileSync(path.join(root,"Permit_Review_Dashboard.html"),"utf8")
        .replace("ALL_EMAIL_TEMPLATES = projectEmailTemplates([","ALL_EMAIL_TEMPLATES = projectEmailTemplates(["+JSON.stringify(item)+",");
      await p.route(origin+"/",r=>r.fulfill({contentType:"text/html",body:html}));
      await p.goto(origin+"/");await count(p,4);
      const done=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await done();
      const row=p.locator('.rec[data-record-id="TEST-2026-0001"]');
      await row.locator('.cbtn').click();
      await row.locator('.pick').first().check();
      assert.equal(await row.locator('.tmpl-body input:checked').inputValue(),'main_blank');
      assert.equal(await row.locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');
      await row.locator('input[value="studio_line"]').check();
      const said=()=>p.waitForFunction(n=>/Permit-draft/.test((document.querySelector('.email-note')||{}).textContent),0);
      await row.locator('.emailsel').click();await said();
      assert.match(drafts[0][1].body,/in line for review/);
      await p.route('**/ssrs.xml',r=>r.fulfill({body:xml.replace('PlanReview_STATUS="NULL"','PlanReview_STATUS="Additional Info Required"'),contentType:'application/xml'}));
      await p.evaluate(()=>document.getElementById('refreshBtn').click());await done();
      assert.equal(await row.locator('.tmpl-body input:checked').inputValue(),'main_blank');
      if(!await row.locator('.emailsel').isVisible())await row.locator('.cbtn').click();
      if(!await row.locator('.pick').first().isChecked())await row.locator('.pick').first().check();
      await row.locator('.emailsel').click();await said();
      assert.equal(drafts.length,2);assert.equal(drafts[1][1].body,'');
    });

    await scenario("Email templates: the page's own choice follows view and evidence, a person's choice stays, in the row and Full Details", async p=>{
      const ready=xml.replace(/(RECORD_ID="TEST-2026-0002"[^>]*?)ACTIVE_WORKFLOW="[^"]*" PlanReview_STATUS="[^"]*"/,'$1ACTIVE_WORKFLOW="Permit Issuance" PlanReview_STATUS="Approved"')
        .replace(/(RECORD_ID="TEST-2026-0002"[^>]*?)ZoningReview_STATUS="Not Required"/,'$1ZoningReview_STATUS="Approved" Prof_Business_Name="Example Builders" Prof_Email="builder@example.com"');
      assert.notEqual(ready,xml);
      let fee=0;
      await p.route('**/ssrs.xml',r=>r.fulfill({body:ready,contentType:'application/xml'}));
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},
        body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
          '<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="TEST-2026-0002" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" Address="200 Sample Ave" '+'Balance="0.00" FeeItems="2" FeeNew="'+fee+'" FeeNewAmount="'+80*fee+'" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1"/></Details_Collection></Issuance></Report>'}));
      const done=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const refresh=async()=>{await p.evaluate(()=>document.getElementById('refreshBtn').click());await done();};
      await p.goto(origin);await count(p,4);await done();
      const REMINDER='studio_t1981350196-1855480435-1981996322', row=p.locator('.rec[data-record-id="TEST-2026-0002"]');
      const view=async v=>{await p.locator('input[name=rt][value='+v+']').locator('..').click();await row.waitFor();};
      const chosen=box=>(box||row).locator('.tmpl-opt input:checked').inputValue();
      await row.locator('.cbtn').click();
      assert.equal(await chosen(),REMINDER);
      await view('zon');assert.equal(await chosen(),'main_blank');
      await view('plan');assert.equal(await chosen(),REMINDER);
      // New evidence against it withdraws the page's choice, and later brings it back.
      fee=1;await refresh();assert.equal(await chosen(),'main_blank');
      fee=0;await refresh();assert.equal(await chosen(),REMINDER);
      // A person's Blank Email stays, through another view and a refresh.
      const pick=id=>row.locator('.tmpl-opt input[value="'+id+'"]').evaluate(e=>e.click());   // the panel closes with the view
      await pick('main_blank');
      await view('zon');await refresh();await view('plan');assert.equal(await chosen(),'main_blank');
      // So does a person's reminder: they decided it is right.
      await pick(REMINDER);
      fee=1;await refresh();assert.equal(await chosen(),REMINDER);
      fee=0;await refresh();
      const drawer=p.locator('#drawer');
      await (await openDetails(row)).click();
      assert.equal(await chosen(drawer),REMINDER);
      fee=1;await refresh();assert.equal(await chosen(drawer),'main_blank');
    });

    await scenario("refresh keeps Full Details contact choices and keyboard focus", async p=>{
      await p.goto(origin);await count(p,4);
      const done=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await done();
      await (await openDetails(p.locator('.rec[data-record-id="TEST-2026-0001"]'))).click();
      const pick=p.locator('#drawerBody .pick').first();
      await pick.check();await pick.focus();
      const email=await pick.getAttribute('data-email');
      await p.evaluate(()=>document.getElementById('refreshBtn').click());await done();
      assert.equal(await pick.getAttribute('data-email'),email);
      assert.ok(await pick.isChecked());
      assert.ok(await pick.evaluate(el=>el===document.activeElement));
    });

    await scenario("refresh removal returns row focus to a visible search control",async p=>{
      let remove=false;await p.route('**/ssrs.xml',r=>r.fulfill({body:remove?xml.replace(/<Details RECORD_ID="TEST-2026-0002"[^>]*\/>/g,''):xml,contentType:'application/xml'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('.rec[data-record-id="TEST-2026-0002"] .addr').focus();
      remove=true;await p.evaluate(()=>document.getElementById('refreshBtn').click());await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#q').evaluate(el=>el===document.activeElement),true);
    });

    await scenario("returning after midnight refreshes ages without fetching reports", async p => {
      await p.clock.install({time:new Date('2026-11-20T14:00:00Z')});
      await p.goto(origin); await count(p, 4);
      await p.locator('#fileInput').setInputFiles({name:'daily.xml',mimeType:'application/xml',buffer:Buffer.from(fixture)});
      await count(p, 4);
      assert.match(await p.locator('#sourceBanner').innerText(), /daily.xml/);
      const before = await p.locator('.rec:not(.hidden) .age').first().innerText();
      assert.equal(await p.locator("#genTimeMeta").innerText(),"Loaded 8:00 AM CT");
      const timestamp=await p.locator("#genTimeMeta").getAttribute("title");
      let requests = 0;
      p.on('request', r => { if (/ssrs.xml|historic.xml/.test(r.url())) requests++; });
      await p.clock.setSystemTime(new Date('2026-11-23T14:00:00Z'));
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await p.waitForFunction(before => document.querySelector(".rec:not(.hidden) .age").textContent !== before, before);
      assert.equal(await p.locator('#genTimeMeta').innerText(), 'Loaded November 20, 2026 at 8:00 AM CT');
      assert.equal(await p.locator('#genTimeMeta').getAttribute('title'), timestamp);
      assert.equal(requests, 0);
    });

    await scenario("network failure offers file fallback", async p => {
      await p.route('**/ssrs.xml', r => r.fulfill({status:503,body:'Synthetic network failure'}));
      await p.goto(origin); await p.waitForSelector('#manualLoad:not(.hidden)');
      await p.locator('#fileInput').setInputFiles({name:'synthetic.xml',mimeType:'application/xml',buffer:Buffer.from(fixture)});
      await count(p, 4);
      assert.match(await p.locator('#sourceBanner').innerText(), /synthetic.xml/);
    });

    await scenario("a manually loaded file supersedes a pending network response", async p => {
      let held;
      const intercepted = new Promise(resolve => { held = resolve; });
      await p.route('**/ssrs.xml', route => held(route));
      await p.goto(origin); const route = await intercepted;
      const manual = '<Report xmlns="Permit_Active_Workflow"><Details RECORD_ID="TEST-MANUAL" PlanReview_STATUS="Assigned for Review" /></Report>';
      await p.locator('#fileInput').setInputFiles({name:'chosen.xml',mimeType:'application/xml',buffer:Buffer.from(manual)});
      await count(p, 1);
      const completed = p.waitForResponse('**/ssrs.xml');
      await route.fulfill({contentType:'application/xml',body:xml}); await completed;
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#sourceBanner').innerText(), /chosen.xml/);
      await count(p, 1);
    });

    await scenario("a file that fails to read does not discard a pending network response", async p => {
      let held;
      const intercepted = new Promise(resolve => { held = resolve; });
      await p.route('**/ssrs.xml', route => held(route));
      await p.goto(origin); const route = await intercepted;
      await p.locator('#fileInput').setInputFiles({name:'signin.xml',mimeType:'application/xml',buffer:Buffer.from('<html><body>Sign in</body></html>')});
      await p.waitForSelector('#statusOverlay:not(.hidden) #statusErr:not(.hidden)');
      assert.equal(await p.locator('#refreshBtn').isDisabled(), true);    // the fetch is still running
      await route.fulfill({contentType:'application/xml',body:xml});
      await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'current');
    });

    await scenario("failed refresh keeps data, successful retry clears stale notice", async p => {
      await p.goto(origin); await count(p, 4);
      assert.match(await p.locator('#dataHealth').textContent(), /1 row skipped/);
      await p.route('**/ssrs.xml', r => r.fulfill({status:503,body:'Synthetic network failure'}));
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await count(p, 4);
      assert.match(await p.locator('#sourceBanner').innerText(), /Active Workflow report could not be refreshed \(HTTP 503\)\. Showing the copy loaded/);
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'stale');
      assert.equal(await p.locator('#loadNotice').isVisible(), false);           // one notice, not two
      assert.equal(await p.locator('#refreshBtn').evaluate(el => el === document.activeElement), true);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml',body:xml}));
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'current');
    });

    await scenario("empty report, wrong schema, and data quality notices", async p => {
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml',body:'<Report xmlns="Permit_Active_Workflow"/>'}));
      await p.goto(origin);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await count(p, 0);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml',body:'<Report xmlns="WrongReport"/>'}));
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#sourceBanner').innerText(), /could not be refreshed/);
      const data = '<Report xmlns="Permit_Active_Workflow"><Details RECORD_ID="TEST-UNKNOWN" PlanReview_STATUS="Synthetic unknown"/><Details RECORD_ID="ZON-TEST-INACTIVE" ZoningReview_STATUS="Withdrawn"/></Report>';
      await p.locator('#fileInput').setInputFiles({name:'quality.xml',mimeType:'application/xml',buffer:Buffer.from(data)});
      await count(p, 1);
      const health = await p.locator('#dataHealth').textContent();
      assert.match(health, /unrecognized status/); assert.match(health, /inactive-only/);
      await p.locator('input[name=rt][value=sign]').locator('..').click(); await count(p, 0);
    });

    await scenario("data notes live in Support Details, one summary line, open on request, and stay as left", async p => {
      await p.goto(origin); await count(p, 4);
      // 6.21: a skipped row may be unseen work, so a short warning stays on
      // screen; the notes themselves are in Support Details.
      const unlisted = p.locator('#dataWarnBtn');
      assert.match(await unlisted.innerText(), /^1 row skipped( \u00b7 \d+ not in a review list)?$/);
      assert.match(await p.locator('#dataWarn').getAttribute('class'), /is-warn/);
      assert.match(await unlisted.getAttribute('title'), /^Some report rows could not be listed \(1\)/);
      assert.equal(await p.locator('#dataHealthBox').isVisible(), false);
      await openSupport(p);
      const box = p.locator('#dataHealthBox');
      assert.equal(await box.evaluate(el => el.open), false);
      assert.match(await p.locator('#dataHealthSummary').innerText(), /^Data Notes: 1 row skipped/);
      assert.equal(await p.locator('#dataHealth').isVisible(), false);          // the long notes are tucked away
      const height = await box.evaluate(el => el.getBoundingClientRect().height);
      assert.ok(height < 40, "summary is one line: " + height);
      await box.locator('summary').focus(); await p.keyboard.press('Enter');
      assert.equal(await p.locator('#dataHealth').isVisible(), true);
      assert.match(await p.locator('#dataHealth li').first().innerText(), /1 row skipped: missing permit number/);
      // The browser fires "toggle" a moment after the click; the choice is saved then.
      await p.waitForFunction(() => localStorage.getItem('permit-dash-health-open') === '1');
      await p.reload(); await count(p, 4);
      assert.equal(await p.locator('#dataHealthBox').evaluate(el => el.open), true);   // remembered
      // 7.59: the count beside the list opens the notes that name them.
      await p.evaluate(() => { document.getElementById('dataHealthBox').open = false; document.getElementById('supportDetails').open = false; });
      await unlisted.click();
      assert.equal(await box.isVisible(), true); assert.equal(await box.evaluate(el => el.open && el.contains(document.activeElement)), true);
    });

    await scenario("held Refresh keeps displayed data timestamps until that snapshot is painted", async p => {
      const html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8').replace(/\}\)\(\);\s*<\/script>/,
        'window.__reviewRefresh={STATE:STATE,REPORT_SOURCES:REPORT_SOURCES};})();</script>');
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:html}));
      let hold=false,release;const gate=new Promise(r=>{release=r;});
      const old=new Date(Date.now()-60000).toISOString(),next=new Date(Date.now()-30000).toISOString();
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Fetched-At':hold?next:old},body:xml}));
      await p.route('**/historic.xml',async r=>{if(hold)await gate;await r.fulfill({status:404});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      hold=true;await p.locator('#refreshBtn').click();
      await p.waitForFunction(stamp=>{const p=window.__reviewRefresh.REPORT_SOURCES.main;return !p.loading&&p.at.toISOString()===stamp;},next);
      assert.equal(await p.evaluate(()=>window.__reviewRefresh.STATE.reports.main.at.toISOString()),old);
      assert.equal(await p.evaluate(()=>window.__reviewRefresh.STATE.reports.main.loading),true);
      release();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.evaluate(()=>window.__reviewRefresh.STATE.reports.main.at.toISOString()),next);
      assert.equal(await p.evaluate(()=>window.__reviewRefresh.STATE.reports.main.loading),false);
    });

    await scenario("a Refresh keeps the list and says so until every report has answered (6.29)", async p => {
      let hold=false,release;const gate=new Promise(resolve=>{release=resolve;});
      await p.route('**/historic.xml',async r=>{if(hold) await gate;await r.fallback();});
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      hold=true;
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>/once every report has answered/.test(document.getElementById('loadNotice').textContent) && !document.getElementById('loadNotice').classList.contains('hidden'));
      assert.equal(await p.locator('#refreshBtn').isDisabled(), true);
      await count(p, 4);
      release();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#loadNotice').isHidden(), true);
      await count(p, 4);
    });

    await scenario("TRIAL-80: Issued Permits' slow contacts neither redraw Building Code during its Refresh nor hide the note", async p => {
      const gate=()=>{let open;const wait=new Promise(done=>{open=done;});return {open,wait};},contacts=gate(),main=gate();let hold=false;
      const live=s=>({'X-Dashboard-Freshness':'live','X-Dashboard-Schema':s});
      const issued='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits"><Issued><Details_Collection><Details RecordID="BLDRES-2099-00080" IssuedDate="2099-01-05T00:00:00" RecordGroup="Permitting" RecordType="Building" /></Details_Collection></Issued></Report>';
      const people='<Report xmlns="DashboardIssuedContacts" Name="DashboardIssuedContacts"><Contacts><Details_Collection><Details RecordID="BLDRES-2099-00080" Kind="contact" ContactType="Applicant" Name="Pat Example" Phone="608-555-0180" SortOrder="3" /></Details_Collection></Contacts></Report>';
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:live('3'),body:issued}));
      await p.route('**/db/issued_contacts.xml',async r=>{await contacts.wait;await r.fulfill({contentType:'application/xml',headers:live('1'),body:people});});
      await p.route('**/historic.xml',async r=>{if(hold)await main.wait;await r.fallback();});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,1);
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,4);
      hold=true;await p.locator('#refreshBtn').click();
      const noted=()=>p.evaluate(()=>/once every report has answered/.test(document.getElementById('loadNotice').textContent)&&!document.getElementById('loadNotice').classList.contains('hidden'));
      await p.waitForFunction(()=>/once every report has answered/.test(document.getElementById('loadNotice').textContent));
      // A redraw builds the rows again, so a mark on one is lost.
      await p.evaluate(()=>{document.querySelector('#list .rec').dataset.kept='1';});
      const came=p.waitForResponse('**/db/issued_contacts.xml');contacts.open();await (await came).finished();await p.waitForTimeout(400);
      assert.equal(await p.locator('#list .rec[data-kept]').count(),1,'not drawn while the Refresh runs');
      assert.equal(await noted(),true,'the note stays');
      main.open();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#list .rec[data-kept]').count(),0,'drawn by the Refresh');assert.equal(await p.locator('#loadNotice').isHidden(),true);
      await count(p,4);await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,1);
      await p.locator('.rec:not(.hidden) .cbtn').click();assert.match(await p.locator('.rec:not(.hidden) .cpanel').innerText(),/Pat Example/);
    });

    await scenario("recovery dialog traps focus and support details omit report data", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#supportDetails > summary').click();
      const support = await p.locator('#supportSummary').innerText();
      assert.match(support, /Report rows: 7/);
      assert.doesNotMatch(support, /TEST-|Example|Pat Reviewer|example\.com|\.xml|http:/);
      await p.route('**/ssrs.xml', r => r.fulfill({status:503,body:'Synthetic failure'}));
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('#sourceBanner [data-act=help]').click();
      assert.equal(await p.locator('main').evaluate(el => el.inert), true);
      for (let i = 0; i < 15; i++) {
        await p.keyboard.press('Tab');
        assert.equal(await p.evaluate(() => !!document.activeElement.closest('#statusOverlay')), true);
      }
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      assert.equal(await p.locator('#sourceBanner [data-act=help]').evaluate(el => el === document.activeElement), true);
      await p.locator('#sourceBanner [data-act=help]').click();
      await p.locator('#fileInput').setInputFiles({name:'recovered.xml',mimeType:'application/xml',buffer:Buffer.from(fixture)});
      await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // Focus lands on the banner that now names the downloaded copy, not on <body>.
      assert.equal(await p.evaluate(() => document.activeElement.id), 'sourceBanner');
      assert.match(await p.locator('#sourceBanner').innerText(), /recovered\.xml/);
    });

    await scenario("parse recovery help diagnoses report content instead of the network", async p => {
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'text/html',body:'<html>Sign in</html>'}));
      await p.goto(origin); await p.waitForSelector('#statusActions:not(.hidden)');
      await p.locator('#helpBtn').click();
      assert.match(await p.locator('#statusMsg').innerText(), /contents were not a recognized/);
      assert.equal(await p.locator('main').evaluate(el => el.inert), true);
      await p.locator('#statusSupport summary').click();
      assert.match(await p.locator('#errorSupportSummary').innerText(), /failed at parse/);
    });

    await scenario("source failure updates health without replacing working rows or open contacts", async p => {
      let held, ready; const waiting = new Promise(resolve => { ready = resolve; });
      await p.route('**/historic.xml', r => { held = r; ready(); });
      await p.goto(origin); await waiting; await count(p, 4);
      // A record with contacts (6.21: none, no Contact button).
      const rec = p.locator('.rec:not(.hidden)', { has: p.locator('.cbtn') }).first();
      await rec.locator('.cbtn').click();
      const panel = await rec.locator('.cpanel').elementHandle();
      await held.fulfill({status:503,body:'synthetic outage'});
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await panel.evaluate(el => el.isConnected && !el.classList.contains('hidden')), true);
      assert.equal(await p.locator('.src-badge[data-report=historic]').getAttribute('data-state'), 'unavailable');
    });

    await scenario("both downloaded reports can recover an offline dashboard", async p => {
      await p.route('**/ssrs.xml', r => r.fulfill({status:503,body:'synthetic offline'}));
      await p.goto(origin); await p.waitForSelector('#statusActions:not(.hidden)');
      await p.locator('#fileInput').setInputFiles([
        {name:'main.xml',mimeType:'application/xml',buffer:Buffer.from(fixture)},
        {name:'historic.xml',mimeType:'application/xml',buffer:Buffer.from(historicXml)}]);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      assert.match(await p.locator('#sourceBanner').innerText(), /downloaded copy of the Historic report \(historic\.xml\)/);
    });

    await scenario("report freshness: refreshing, current and not refreshed recently, per report", async p => {
      await p.clock.install({time:new Date('2026-11-20T14:00:00Z')});
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'current');
      assert.match(await p.locator('.src-badge[data-report=main]').innerText(), /Active Workflow\s+Updated \d+:\d\d [AP]M \u00b7 (live data|source age unknown)/);
      assert.equal(await p.locator('.src-badge.is-view').getAttribute('data-report'), 'main');
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      // Left open all afternoon: both reports say so, and the banner offers Refresh.
      await p.clock.setSystemTime(new Date('2026-11-20T19:00:00Z'));
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'old');
      assert.match(await p.locator('.src-badge[data-report=main]').innerText(), /Loaded 5 hours ago/);
      assert.match(await p.locator('#sourceBanner').innerText(), /last loaded 5 hours ago/);
      // While refreshing, the old copy stays and the badge says so; the banner's button is disabled.
      let held, ready; const waiting = new Promise(resolve => { ready = resolve; });
      await p.route('**/ssrs.xml', r => { held = r; ready(); });
      await p.locator('#sourceBanner [data-act=retry]').click(); await waiting;
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'refreshing');
      await count(p, 4);
      await held.fulfill({contentType:'application/xml',body:fixture});
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'current');
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
    });

    await scenario("a stalled supplemental request times out without blocking the main views", async p => {
      const shortDeadline = fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8').replace('HISTORIC_REPORT_TIMEOUT_MS: 270000','HISTORIC_REPORT_TIMEOUT_MS: 300');
      await p.route(origin+'/', r => r.fulfill({contentType:'text/html',body:shortDeadline}));
      await p.route('**/historic.xml', () => {});
      // Historic has its own deadline since 5.63 (it may try the database first).
      assert.notEqual(shortDeadline.indexOf('HISTORIC_REPORT_TIMEOUT_MS: 300'), -1);
      await p.goto(origin); await count(p,4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('.src-badge[data-report=historic]').getAttribute('title'), /timed out/);
      assert.equal(await p.locator('#statusOverlay').isVisible(),false);
    });

    // TRIAL-30 (D-03): "0 Ready To Issue" while the report was still coming read
    // as no work, and up to five notices said that it was loading.
    await scenario("TRIAL-30: slow, failed and empty reports in every view: no zero until it is known, one notice while loading, a true zero stays 0", async p => {
      const none = name => '<Report xmlns="'+name+'" Name="'+name+'" DashboardSource="database"><Details_Collection></Details_Collection></Report>';
      const empty = {'/ssrs.xml': xml.replace(/<Details\b[^>]*\/>/g, ''), '/historic.xml': historicXml.replace(/<Details\b[^>]*\/>/g, ''),
        '/landuse.xml': landUseXml.replace(/<Details\b[^>]*\/>/g, ''), '/db/tasks.xml': none('DashboardWorkflowTasks'), '/db/issuance.xml': none('DashboardPermitIssuance'),
        '/site_approvals.xml': none('DashboardSiteApprovals'),
        '/db/issued.xml': none('DashboardIssuedPermits'), '/db/issued_contacts.xml': none('DashboardIssuedContacts'), '/db/issued_inspections.xml': none('DashboardIssuedInspections'),
        '/db/intake.xml': none('DashboardOnlineIntake'), '/db/certificates.xml': none('DashboardCertificates'), '/db/certificate_contacts.xml': none('DashboardCertificateContacts')};
      // Every answer waits, except the one that lets the page open.
      let opener = '', held = [], outcome = '';
      const send = (r, url) => outcome === 'failed' ? r.fulfill({status: 503, body: 'synthetic outage'}) :
        r.fulfill({contentType: 'application/xml', headers: {'X-Dashboard-Freshness': 'live', 'X-Dashboard-Schema': {'/db/issuance.xml': '3', '/db/issued.xml': '3', '/db/certificates.xml': '3', '/db/intake.xml': '2'}[url] || '1'}, body: url === opener && url === '/ssrs.xml' ? xml : url === opener ? historicXml : empty[url]});
      await p.route(u => u.pathname in empty, r => {
        const url = new URL(r.request().url()).pathname;
        if (url === opener) { const was = outcome; outcome = ''; const sent = send(r, url); outcome = was; return sent; }
        if (outcome) return send(r, url);
        held.push(() => send(r, url));
      });
      const settle = async how => { outcome = how; held.splice(0).forEach(f => f());
        await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled && !document.querySelector('.src-badge[data-state=loading]')); };
      const read = () => p.evaluate(() => {
        const shown = e => e.getClientRects().length > 0, text = e => e.textContent.replace(/\s+/g, ' ').trim();
        const numbers = [...document.querySelectorAll('#cardsArea .card-n, #subChips .subchip-n, #queueChips .card-n, #queueChips .subchip-n')].filter(shown)
          .map(e => [text(e), e.getAttribute('aria-label')]);
        const out = {numbers, metrics: [...document.querySelectorAll('#metricsPanel .m-n')].map(text), count: text(document.getElementById('countbar')),
          header: text(document.getElementById('genTimeMeta')), notices: []};
        for (const id of ['viewIncomplete', 'sourceBanner', 'emptyState', 'reportBadges']) if (shown(document.getElementById(id)) &&
          (id !== 'reportBadges' || [...document.querySelectorAll('#reportBadges .src-badge')].some(shown))) out.notices.push(id);
        out.banner = shown(document.getElementById('sourceBanner')) ? text(document.querySelector('#sourceBanner .src-msg')) : '';
        out.yellow = text(document.getElementById('viewIncompleteText')); out.others = text(document.getElementById('sourceProgress'));
        return out;
      });
      const views = [['plan', 'Active Workflow'], ['zon', 'Active Workflow'], ['sign', 'Active Workflow'], ['hist', 'Historic'], ['issue', 'Issuance'],
        ['intake', 'Online Intake'], ['needinfo', 'Online Intake'], ['intakeother', 'Online Intake'], ['issued', 'Issued Permits'], ['needinsp', 'Issued Permits'],
        ['nextinsp', 'Issued Permits'], ['failinsp', 'Issued Permits'], ['expiring', 'Issued Permits'], ['renewal', 'Issued Permits'], ['expired', 'Issued Permits'],
        ['co', 'Certificate Of Occupancy'], ['lu', 'Site Plan']];
      assert.deepEqual((await (await p.goto(origin), p.locator('input[name=rt]').evaluateAll(els => els.map(e => e.value)))).sort(), views.map(v => v[0]).sort(), 'every view');
      const parents = {intake: 'issue', needinfo: 'issue', intakeother: 'issue', needinsp: 'issued', nextinsp: 'issued', failinsp: 'issued', expiring: 'issued', renewal: 'issued', expired: 'issued'};
      for (const how of ['failed', 'empty']) for (const [view, label] of views) {
        held = []; outcome = ''; opener = ['plan', 'zon', 'sign'].includes(view) ? '/historic.xml' : '/ssrs.xml';
        await p.goto(origin); await p.waitForFunction(() => document.getElementById('statusOverlay').classList.contains('hidden'));
        if (view === 'lu') await p.locator('input[name=section][value=lu]').locator('..').click();
        else await p.locator('input[name=rt][value=' + (parents[view] || view) + ']').locator('..').click();
        if (parents[view]) await p.locator('#queueChips [data-queue-view='+view+']').click();
        await p.locator('#metricsBtn').click();
        // Slow: nothing says 0, everything not known is "\u2026" (heard as "loading"), and one notice names the report.
        const slow = await read(), at = view + ' slow ' + JSON.stringify(slow);
        assert.ok(slow.numbers.length + slow.metrics.length > 1, at);
        assert.ok(slow.numbers.every(n => n[0] === '\u2026' && n[1] === 'loading'), at);
        assert.ok(slow.metrics.every(n => n === '\u2026loading'), at);
        assert.match(slow.count, /^\u2026 (permits|records) shownCount loading$/, at);
        assert.doesNotMatch(slow.header, /\b0 (permit|record)/, at);
        assert.deepEqual(slow.notices, ['viewIncomplete'], at);
        assert.match(slow.yellow, new RegExp('Incomplete information: .*' + label + ' is still loading.*(permits|records) appear here when they arrive\\.'), at);
        assert.equal(slow.others.includes(label), false, at);
        if (view === 'sign') assert.match(slow.yellow, /Assignments is still loading.*Zoning letters may be missing\./);
        if (view === 'lu') assert.deepEqual(await p.locator('#queuePreset option[value=lmcheck], #queuePreset option[value=lmone], #queuePreset option[value=bpapproved], #queuePreset option[value=bpunchecked]').evaluateAll(els => els.map(e => [e.textContent, e.getAttribute('aria-label')])),
          [['One Agency Remaining (\u2026)', 'One Agency Remaining, count loading'], ['Check LM Workflow (\u2026)', 'Check LM Workflow, count loading'], ['Building Plan Approved Here (\u2026)', 'Building Plan Approved Here, count loading'], ['Building Plan Not Checked (\u2026)', 'Building Plan Not Checked, count loading']]);
        await settle(how);
        const end = await read(), was = view + ' ' + how + ' ' + JSON.stringify(end);
        const want = how === 'failed' ? ['\u2013', 'not available'] : ['0', null];
        assert.ok(end.numbers.length && end.numbers.every(n => n[0] === want[0] && n[1] === want[1]), was);
        assert.doesNotMatch(JSON.stringify(end), /\u2026/, was);
        if (how === 'failed') {
          assert.equal(end.count, 'Count not available', was);
          assert.ok(end.metrics.length && end.metrics.every(n => n === '\u2013not available'), was);
          assert.ok(end.notices.includes('sourceBanner') && end.notices.includes('emptyState'), was);
          // 7.59: the banner says it once, for this view and the others.
          assert.match(end.banner, new RegExp(label + ' report could not be loaded'), was);
          assert.ok(!end.notices.includes('viewIncomplete') && end.yellow === '', was);
        } else {
          assert.match(end.count, /^0 of 0 (permits|records) shown$/, was);
          assert.ok(end.metrics.every(n => n === '0'), was);
          assert.ok(end.notices.includes('emptyState') && !end.notices.includes('viewIncomplete') && !end.notices.includes('sourceBanner'), was);
        }
      }
      require('../../tests/js/view-worlds.js').held('tools/smoke/sources.cjs::TRIAL-30: slow, failed and empty reports in every view', 'empty loading failed', views.map(v => v[0]));
    });

    await scenario("TRIAL-30: a refresh keeps the earlier numbers; the seconds are shown but not announced; assistive technology hears loading and not available", async p => {
      let gate = Promise.resolve(), release = () => {}, status = 200;
      const hold = () => { gate = new Promise(r => { release = r; }); };
      await p.route('**/historic.xml', async r => { await gate; await r.fulfill(status === 200 ? {contentType: 'application/xml', body: historicXml} : {status, body: 'synthetic outage'}); });
      hold(); await p.goto(origin); await count(p, 4);
      const needs = () => p.getByRole('checkbox', {name: /Needs Review$/});
      // A view that does not read the slow report: its numbers stand, and one line names it.
      assert.match(await p.locator('#sourceProgress').innerText(), /^Still loading Historic/);
      assert.equal(await p.locator('#viewIncomplete').isVisible(), false);
      assert.match(await p.locator('#countbar').innerText(), /^4 of 4 permits shown$/);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      assert.equal(await p.getByRole('checkbox', {name: 'loading Needs Review', exact: true}).count(), 1, await p.locator('#cardsArea').ariaSnapshot());
      assert.match(await p.locator('#countbar').ariaSnapshot(), /Count loading/);
      const said = await p.locator('#viewIncompleteText').innerText();
      await p.evaluate(() => { window.__said = 0; new MutationObserver(() => { window.__said++; }).observe(document.getElementById('viewIncompleteText'), {childList: true, characterData: true, subtree: true}); });
      await p.waitForFunction(() => /^Waiting \d+ s$/.test(document.getElementById('viewIncompleteTime').textContent));
      const first = await p.locator('#viewIncompleteTime').textContent();
      await p.waitForFunction(t => document.getElementById('viewIncompleteTime').textContent !== t, first);
      assert.equal(await p.evaluate(() => window.__said), 0, 'the seconds are not announced');
      assert.equal(await p.locator('#viewIncompleteText').innerText(), said);
      assert.equal(await p.locator('#viewIncompleteTime').evaluate(e => !!e.closest('[aria-live], [role=status]')), false);
      status = 503; release();
      await p.waitForFunction(() => document.getElementById('countbar').textContent === 'Count not available');
      assert.equal(await p.getByRole('checkbox', {name: 'not available Needs Review', exact: true}).count(), 1);
      assert.equal(await p.locator('#viewIncompleteTime').textContent(), '');
      // Retry from the banner: loading again, then the list, with its numbers and no label left behind.
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      status = 200; hold(); await p.locator('#sourceBanner [data-act=retry]').click();
      await p.waitForFunction(() => /^\u2026/.test(document.getElementById('countbar').textContent));
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      release(); await count(p, 7); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#cardsArea [aria-label]').count(), 0);
      const numbers = () => p.evaluate(() => [document.getElementById('countbar').textContent, document.getElementById('genTimeMeta').textContent,
        ...[...document.querySelectorAll('#cardsArea .card')].map(e => e.innerText)]);
      const before = await numbers(); assert.equal(before[0], '7 of 7 permits shown');
      hold(); await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => document.querySelector('.src-badge[data-report=historic]').getAttribute('data-state') === 'refreshing');
      assert.deepEqual(await numbers(), before, 'the kept list keeps its numbers');
      status = 503; release(); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // After a failed refresh the kept list and its numbers stay; a zero of that copy is no longer vouched for.
      const zeros = before.filter(t => /^0\s/.test(t)).length, after = await numbers();
      assert.ok(zeros > 0);
      assert.deepEqual(after, before.map(t => t.replace(/^0(?=\s)/, '\u2013')));
      await count(p, 7);
      assert.ok(await needs().count());
    });

    // Review of TRIAL-30: the chip said "\u2013" while the count line beside it said
    // "0 of 0", because each had its own idea of a report that can be counted.
    await scenario("TRIAL-30: every place that shows a count agrees about a zero in every state of its report", async p => {
      const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
      const db = (name, rows) => ({contentType: 'application/xml', headers: {'X-Dashboard-Freshness': 'live', 'X-Dashboard-Schema': name === 'DashboardIssuedPermits' ? '3' : '1'},
        body: '<Report xmlns="' + name + '" Name="' + name + '" DashboardSource="database"><Details_Collection>' + rows + '</Details_Collection></Report>'});
      const permit = '<Details RecordID="ISD-2099-0701" IssuedDate="' + daysAgo(120) + '" RecordGroup="Permitting" RecordType="Building" Status="Issued" />';
      // Inspected yesterday with another one booked: in none of the six queues.
      const done = '<Details RecordID="ISD-2099-0701" InspectionsDone="1" InspectionsPending="1" NextInspectionDate="' + daysAgo(-3) + '" LastInspectionDate="' + daysAgo(1) + '" LastInspectionType="Example Framing" LastInspectionResult="Approved" />';
      let gate = Promise.resolve(), release = () => {}, answer = 'complete';
      const hold = () => { gate = new Promise(r => { release = r; }); };
      await p.route('**/db/issued.xml', r => r.fulfill(db('DashboardIssuedPermits', permit)));
      await p.route('**/db/issued_contacts.xml', r => r.fulfill(db('DashboardIssuedContacts', '')));
      await p.route('**/db/issued_inspections.xml', async r => { await gate;
        await r.fulfill(answer === 'failed' ? {status: 503, body: 'synthetic outage'} : db('DashboardIssuedInspections', answer === 'complete' ? done : '')); });
      await p.route('**/landuse.xml', async r => { await gate;
        await r.fulfill(answer === 'failed' ? {status: 503, body: 'synthetic outage'} : {contentType: 'application/xml', body: landUseXml.replace(/<Details\b[^>]*\/>/g, '')}); });
      const idle = () => p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // Every place that shows a count of the open view, as the sign it shows.
      const signs = () => p.evaluate(() => {
        const shown = e => e.getClientRects().length > 0, first = t => t.trim().charAt(0), out = {};
        const queue = document.getElementById('queuePreset').value.slice(5);
        const own = document.querySelector('#queueChips [data-queue-view="' + queue + '"] .subchip-n');
        if (own) out.chip = first(own.textContent);
        const count = document.getElementById('countbar').textContent;
        out.count = count === 'Count not available' ? '\u2013' : first(count);
        out.cards = [...new Set([...document.querySelectorAll('#cardsArea .card-n')].filter(shown).map(e => first(e.textContent)))].join('');
        out.metrics = [...new Set([...document.querySelectorAll('#metricsPanel .m-n')].map(e => first(e.textContent)))].join('') ||
          (/Nothing matches/.test(document.getElementById('metricsPanel').textContent) ? '0' : '?');
        if (document.querySelector('input[name=section]:checked').value === 'lu')
          out.options = [...new Set([...document.querySelectorAll('#queuePreset option[value=lmcheck], #queuePreset option[value=lmone]')].map(e => /\((.)\)/.exec(e.textContent)[1]))].join('');
        return out;
      });
      const agree = async (what, sign) => { const seen = await signs();
        assert.ok(Object.keys(seen).length >= 4, JSON.stringify(seen));
        for (const [place, s] of Object.entries(seen)) assert.equal(s, sign, what + ', ' + place + ': ' + JSON.stringify(seen)); };
      const refresh = async (next, during, end) => {
        answer = next; hold(); await p.locator('#refreshBtn').click();
        await p.waitForFunction(() => /Refreshing/.test(document.getElementById('loadNotice').textContent) || document.getElementById('refreshBtn').disabled);
        await agree('refreshing towards ' + next, during);
        release(); await idle(); await agree(next, end);
      };
      for (const view of ['needinsp', 'lu']) {
        answer = 'complete'; hold(); await p.goto(origin); await count(p, 4);
        if (view === 'lu') await p.locator('input[name=section][value=lu]').locator('..').click();
        else { await p.locator('input[name=rt][value=issued]').locator('..').click(); await count(p, 1); await p.locator('#queueChips [data-queue-view='+view+']').click(); }
        await p.locator('#metricsBtn').click();
        await agree(view + ' first load', '\u2026');
        release(); await p.waitForFunction(() => /^0 of 0 /.test(document.getElementById('countbar').textContent)); await idle();
        await agree(view + ' complete', '0');
        await refresh('complete', '0', '0');
        await refresh('failed', '0', '\u2013');
        await refresh('complete', '\u2026', '0');
        if (view === 'needinsp') {
          // The reviewer's case: one permit has no summary, so it might belong here.
          await refresh('incomplete', '0', '\u2013');
          assert.match(await p.locator('#viewIncomplete').innerText(), /no summary for 1 issued permit/);
          assert.match(await p.locator('#emptyStateText').innerText(), /Issued Permit Inspections report is missing, incomplete or out of date/);
          await refresh('complete', '\u2026', '0');
        }
      }
    });

    // V's findings on TRIAL-30: with one report failed and the other on its way,
    // the page promised records that could not come and hid the way to recover.
    await scenario("TRIAL-30: views that need two reports say the right thing in every pairing of loaded, loading and failed", async p => {
      const none = name => '<Report xmlns="' + name + '" Name="' + name + '" DashboardSource="database"><Details_Collection></Details_Collection></Report>';
      const noMain = xml.replace(/<Details\b[^>]*\/>/g, '');
      const families = [
        {tab: 'issue', views: ['issue', 'intake', 'needinfo', 'intakeother'], first: {'/db/issuance.xml': none('DashboardPermitIssuance'), '/db/intake.xml': none('DashboardOnlineIntake')}, second: {'/ssrs.xml': noMain}},
        {tab: 'issued', views: ['needinsp', 'nextinsp', 'failinsp'], first: {'/db/issued.xml': none('DashboardIssuedPermits')}, second: {'/db/issued_inspections.xml': none('DashboardIssuedInspections')}},
        {tab: 'sign', views: ['sign'], first: {'/ssrs.xml': noMain}, second: {'/db/tasks.xml': none('DashboardWorkflowTasks'), '/db/issuance.xml': none('DashboardPermitIssuance')}}];
      let how = {}, body = {};
      await p.route(u => u.pathname in body, r => { const url = new URL(r.request().url()).pathname;
        if (how[url] === 'loading') return;
        return how[url] === 'failed' ? r.fulfill({status: 503, body: 'synthetic outage'}) :
          r.fulfill({contentType: 'application/xml', headers: {'X-Dashboard-Freshness': 'live', 'X-Dashboard-Schema': /issu(ance|ed)\.xml/.test(url) ? '3' : /intake/.test(url) ? '2' : '1'}, body: body[url]}); });
      for (const fam of families) for (const a of ['loaded', 'loading', 'failed']) for (const b of ['loaded', 'loading', 'failed']) {
        // Historic (and the main report where it is not under test) opens the page.
        body = Object.assign({'/historic.xml': historicXml}, fam.first, fam.second); how = {};
        Object.keys(fam.first).forEach(u => { how[u] = a; }); Object.keys(fam.second).forEach(u => { how[u] = b; });
        await p.goto(origin); await p.waitForFunction(() => document.getElementById('statusOverlay').classList.contains('hidden'));
        await p.locator('input[name=rt][value=' + fam.tab + ']').locator('..').click();
        // Until only the held reports are still loading.
        const held = Object.keys(how).filter(u => how[u] === 'loading').length;
        await p.waitForFunction(n => document.querySelectorAll('.src-badge[data-state=loading]').length === n, held);
        const order = fam.tab === 'sign' ? ['loading', 'failed'] : ['failed', 'loading'], want = order.find(w => w === a || w === b) || 'loaded';
        for (const view of fam.views) {
          if (view !== fam.tab) await p.locator('#queueChips [data-queue-view='+view+']').click();
          const sign = {loaded: '0', loading: '\u2026', failed: '\u2013'}[want], what = view + ': ' + a + ' + ' + b;
          await p.waitForFunction(([v, sign, blocked]) => { const c = document.getElementById('countbar').textContent;
            const chip = document.querySelector('#queueChips [data-queue-view="' + v + '"] .subchip-n');
            return (sign === '\u2013' ? c === (blocked ? 'Queue unverified' : 'Count not available') : c.charAt(0) === sign) && (!chip || chip.textContent === sign);
          }, [view, sign, fam.tab === 'issue' && b !== 'loaded'], {timeout: 5000}).catch(async () => assert.fail(what + ' expected ' + sign + ', shows ' + await p.locator('#countbar').textContent() + ' / ' + await p.locator('#queueChips').textContent()));
          const promised = /appear here when they arrive/.test(await p.locator('#viewIncompleteText').textContent());
          assert.equal(promised, a === 'loading' && want === 'loading', what + ': the promise');
          assert.equal(await p.locator('#emptyState').isVisible(), want !== 'loading', what + ': the reason');
          if (fam.tab === 'issue' && b === 'failed') {
            assert.match(await p.locator('#emptyStateText').innerText(), /needs current Active Workflow data/, what);
            assert.equal(await p.locator('#onlineRetry').isVisible(), true, what);
          }
        }
      }
      // The way back works while Online Intake is still on its way.
      body = Object.assign({'/historic.xml': historicXml}, families[0].first, families[0].second);
      how = {'/ssrs.xml': 'failed', '/db/intake.xml': 'loading'};
      await p.goto(origin); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click(); await p.locator('#queueChips [data-queue-view=intake]').click();
      assert.equal(await p.locator('#countbar').textContent(), 'Queue unverified');
      how['/ssrs.xml'] = 'loaded'; await p.locator('#onlineRetry').click();
      await p.waitForFunction(() => /^\u2026/.test(document.getElementById('countbar').textContent) && /The records appear here when they arrive/.test(document.getElementById('viewIncompleteText').textContent));
      assert.equal(await p.locator('#emptyState').isVisible(), false);
    });

    await scenario("TRIAL-30: a chip says what its list says through a failed refresh and its retry, and keeps the keyboard focus", async p => {
      const intake = fs.readFileSync(path.join(root, 'tests/fixtures/intake_report.xml'), 'utf8');
      let status = 200, gate = Promise.resolve(), release = () => {};
      await p.route('**/db/intake.xml', async r => { await gate; await r.fulfill(status === 200 ? {contentType: 'application/xml', headers: {'X-Dashboard-Freshness': 'live', 'X-Dashboard-Schema': '2'}, body: intake} : {status, body: 'synthetic outage'}); });
      const idle = () => p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.goto(origin); await count(p, 4); await idle();
      await p.locator('input[name=rt][value=issue]').locator('..').click(); await p.locator('#queueChips [data-queue-view=intake]').click();
      await p.waitForFunction(() => /^[1-9]/.test(document.getElementById('countbar').textContent)); await idle();
      // An earlier copy shows its records; its zeros read as loading or not available.
      const read = () => p.evaluate(() => ({chip: document.querySelector('[data-queue-view=intake] .subchip-n').textContent, count: /^\S+/.exec(document.getElementById('countbar').textContent)[0],
        card: [...document.querySelectorAll('#cardsArea .card-n')].filter(e => e.getClientRects().length).map(e => e.textContent.replace(/[\u2013\u2026]/, '0'))}));
      const first = await read(); assert.equal(first.chip, first.count); assert.equal(first.card.length, 3, 'its three cards (D-101)'); assert.equal(String(first.card.reduce((n, c) => n + Number(c), 0)), first.count, 'the cards add up to the list');
      status = 503; await p.locator('#refreshBtn').click(); await idle();
      assert.deepEqual(await read(), first, 'after a failed refresh');
      assert.match(await p.locator('#sourceBanner').innerText(), /Online Intake report could not be refreshed.*Showing the copy loaded/s);
      status = 200; gate = new Promise(r => { release = r; });
      await p.locator('#sourceRefresh summary').click();
      await p.evaluate(() => { document.querySelector('#sourceChoices [data-source=intake]').click(); document.querySelector('[data-queue-view=intake]').focus(); });
      assert.deepEqual(await read(), first, 'during the retry');
      assert.doesNotMatch(await p.locator('#viewIncomplete').innerText(), /appear here when they arrive/, 'an earlier copy is on screen');
      release(); await idle();
      assert.deepEqual(await read(), first);
      assert.equal(await p.evaluate(() => document.activeElement.getAttribute('data-queue-view')), 'intake', 'focus stays on the chip');
    });

    await scenario("TRIAL-30: a report that times out ends the wait, and Report A Problem says the count in words", async p => {
      const html = fs.readFileSync(path.join(root, 'Permit_Review_Dashboard.html'), 'utf8'), short = html.replace('HISTORIC_REPORT_TIMEOUT_MS: 270000', 'HISTORIC_REPORT_TIMEOUT_MS: 2500');
      assert.notEqual(short, html);
      await p.route(origin + '/', r => r.fulfill({contentType: 'text/html', body: short}));
      await p.route('**/historic.xml', () => {});
      await p.route('**/support.json', r => r.fulfill({contentType: 'application/json', body: '{"support_email":""}'}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      assert.match(await p.locator('#countbar').textContent(), /^\u2026/);
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
      await p.waitForFunction(() => /Shown: /.test(document.getElementById('problemPreview').textContent));
      assert.match(await p.locator('#problemPreview').textContent(), /Shown: not known \(loading\)\n/);
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => document.getElementById('countbar').textContent === 'Count not available');
      assert.match(await p.locator('#sourceBanner').innerText(), /timed out/);
      assert.doesNotMatch(await p.locator('#cardsArea').innerText() + await p.locator('#viewIncomplete').innerText(), /\u2026|still loading/);
    });

    await scenario("7.11: a refresh with one changed source matches a fresh load of the same data in every view, Copy List and print", async p => {
      // Each load samples today. Keep the comparison on one day even if a
      // runner crosses midnight while waiting for the Copy buttons to reset.
      await p.clock.setFixedTime(new Date('2026-11-20T16:00:00Z'));
      // Refactoring plan R4: a refresh reuses day counts and builds view
      // membership and search text once per snapshot. Whatever it reuses, the
      // page must end exactly as a fresh load of the final reports would.
      await p.addInitScript(() => { window.__clip = []; Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
        write: async items => { window.__clip.push(await (await items[0].getType('text/plain')).text()); },
        writeText: async t => { window.__clip.push(t); }}}); });
      let stage = 0;
      const main = () => stage === 0 ? xml : xml.replace('PlanReview_STATUS="NULL"', 'PlanReview_STATUS="Additional Info Required"');
      const land = () => stage === 0 ? landUseXml : landUseXml.replace(/<Details [^>]*RecordId="LNDMAC-2026-90004"[^>]*\/>/g, '');
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml', body: main()}));
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml', body: historicXml}));
      await p.route('**/landuse.xml', r => r.fulfill({contentType:'application/xml', body: land()}));
      const idle = () => p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      const view = async (section, rt) => {
        await p.locator('input[name=section][value=' + section + ']').locator('..').click();
        if (rt) await p.locator('input[name=rt][value=' + rt + ']').locator('..').click();
        // Historic and Site Plan load when first opened; the Refresh button
        // may still be enabled before that load starts, so wait for rows.
        if (rt === 'hist' || section === 'lu')
          await p.waitForFunction(() => !/^(0 of 0|\u2026) /.test(document.getElementById('countbar').innerText));
        await idle();
      };
      const snapshot = async () => {
        const out = {};
        for (const [section, rt] of [['bcr','plan'], ['bcr','zon'], ['bcr','sign'], ['bcr','hist'], ['lu', null]]) {
          await view(section, rt);
          const key = rt || section;
          out[key] = {
            count: await p.locator('#countbar').innerText(),
            chips: await p.locator('input[name=rt]').evaluateAll(els => els.map(e => e.parentElement.innerText.trim())),
            rows: await p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.dataset.recordId + ' | ' + e.innerText.replace(/\s+/g, ' ').trim()))
          };
          const n = await p.evaluate(() => window.__clip.length);
          await p.locator('#copyListBtn').click();
          await p.waitForFunction(n => window.__clip.length > n, n);
          out[key].copy = await p.evaluate(() => window.__clip[window.__clip.length - 1]);
          await p.waitForFunction(() => document.getElementById('copyListBtn').textContent === 'Copy List', null, {timeout: 6000});
          await p.emulateMedia({media: 'print'});
          out[key].print = (await p.locator('#list').innerText()).replace(/\s+/g, ' ').trim();
          await p.emulateMedia({media: 'screen'});
        }
        return out;
      };
      await p.goto(origin); await count(p, 4); await idle();
      const first = await snapshot();             // every source loaded, before the change
      stage = 1;
      await view('bcr', 'plan');
      await p.locator('#refreshBtn').click(); await idle();
      await view('lu', null); await p.locator('#refreshBtn').click(); await idle();
      const refreshed = await snapshot();
      assert.notDeepEqual(refreshed.plan.rows, first.plan.rows, 'the changed review shows after the refresh');
      assert.ok(!refreshed.lu.rows.some(r => r.startsWith('LNDMAC-2026-90004 ')), 'the removed Site Plan record is gone');
      await p.reload(); await idle();
      const fresh = await snapshot();
      for (const key of Object.keys(fresh)) assert.deepEqual(refreshed[key], fresh[key], key + ': the refresh equals a fresh load');
    });
    // IPERF (7.33): the plain-answer reader (scanSourceRows) is the page's
    // own code, taken from the built file, run beside this browser's
    // DOMParser on every case and every database fixture: it reads exactly
    // DOMParser's rows or refuses the answer, and never accepts what
    // DOMParser rejects.
    await scenario("IPERF: the plain-answer reader gives DOMParser's rows for every fixture and refuses what DOMParser refuses", async p=>{
      const html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8');
      const src=(/var XML_SCAN_TAG[\s\S]*?\nfunction scanDecode[\s\S]*?\n}\n/.exec(html)||[])[0];
      assert.ok(src&&/function scanSourceRows/.test(src),'scanner source not found in the built page');
      const {NS,CASES}=require(path.join(root,'tests/fixtures/xml_scan_cases.cjs'));
      const dir=path.join(root,'tests/fixtures'), fixtures=[];
      for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.xml'))){
        const text=fs.readFileSync(path.join(dir,name),'utf8').replace(/^\uFEFF/,'');
        const ns=(/<Report\b[^>]*\bxmlns="([^"]+)"/.exec(text)||[])[1];
        if(ns&&/^Dashboard/.test(ns))fixtures.push([name,text,'rows',ns]);
      }
      await p.goto(origin);
      const problems=await p.evaluate(({src,cases})=>{
        const scanSourceRows=new Function(src+'\nreturn scanSourceRows;')();
        const ref=(text,ns)=>{
          const doc=new DOMParser().parseFromString(text,'application/xml');
          if(doc.querySelector('parsererror'))return null;
          const root=doc.documentElement;
          const rows=Array.from(doc.getElementsByTagNameNS(ns,'Details'),el=>{const o={};el.getAttributeNames().forEach(n=>{o[n]=el.getAttribute(n);});return o;});
          return {rows,via:root.getAttribute('DashboardSource')||'',root:root.localName,ns:root.namespaceURI};
        };
        const out=[];
        for(const [name,text,expect,ns] of cases){
          const got=scanSourceRows(text,ns), want=ref(text,ns);
          if(expect==='invalid'&&want)out.push(name+': DOMParser reads it');
          if(expect!=='invalid'&&!want)out.push(name+': DOMParser refuses it');
          if(expect==='rows'&&!got)out.push(name+': the scanner refused it');
          if(expect!=='rows'&&got)out.push(name+': the scanner read it');
          if(got&&(!want||want.root!=='Report'||want.ns!==ns||JSON.stringify(got)!==JSON.stringify({rows:want.rows,via:want.via})))
            out.push(name+': rows differ '+JSON.stringify(got).slice(0,160)+' / '+JSON.stringify(want).slice(0,160));
        }
        return out;
      },{src,cases:CASES.map(c=>c.concat([NS])).concat(fixtures)});
      assert.deepEqual(problems,[]);
      assert.ok(fixtures.length>=10,fixtures.length+' database fixtures');
    });
};
