// Browser scenarios: loading reports: lazy sources, refresh, failures, downloaded files and recovery.
// Run just these with: node tools/browser_smoke.cjs sources
"use strict";
const {assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openNoReview, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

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
        await p.waitForFunction(()=>/Active workflow \(\d+ s\)/.test(document.getElementById('sourceProgress').textContent));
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

    await scenario("reports load with the section that uses them, once, and My work loads them all", async p=>{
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

    await scenario("opening My work fetches the reports its combined counts need", async p=>{
      let landuse=0;
      await p.route('**/landuse.xml',r=>{landuse++;r.fulfill({contentType:'application/xml',body:landUseXml});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(landuse,0);
      const fetched=p.waitForResponse(r=>r.url().endsWith('/landuse.xml'));
      await p.locator('#workCenterBtn').click();await fetched;assert.equal(landuse,1);
      // My work stays open across a reload, so the next start loads everything at once.
      await p.reload();await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);assert.equal(landuse,2);
    });

    await scenario("late supplemental data preserves open comments, contact choices and keyboard focus",async p=>{
      let release;const gate=new Promise(resolve=>{release=resolve;});
      await p.route('**/historic.xml',async r=>{await gate;await r.fulfill({body:historicXml,contentType:'application/xml'});});
      await p.route('**/landuse.xml',r=>r.fulfill({body:landUseXml.replace('Det_Comments=""','Det_Comments="'+('Synthetic long comment. '.repeat(15))+'"'),contentType:'application/xml'}));
      await p.goto(origin);await count(p,4);await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,4);
      const row=p.locator('.rec[data-record-id="LNDUSE-2026-90001"]');const comments=row.locator('.track:visible .task-comments').first();await comments.locator('summary').click();
      await row.locator('.cbtn').click();await row.locator('.tmpl-toggle').click();await row.locator('.pick').first().check();const email=await row.locator('.pick').first().getAttribute('data-email');
      const template=await row.locator('input[type=radio]:checked').inputValue();release();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await comments.evaluate(el=>el.open),true);
      assert.equal(await row.locator('.cpanel').isVisible(),true);assert.equal(await row.locator('.tmpl-body').evaluate(el=>el.classList.contains('open')),true);
      assert.equal(await row.locator('input[type=radio]:checked').inputValue(),template);assert.equal(await row.locator('.pick:checked').getAttribute('data-email'),email);
      assert.equal(await row.locator('.pick:checked').evaluate(el=>el===document.activeElement),true);
    });

    await scenario("Email refresh: changed review blocks the old draft and resets the hidden choice", async p=>{
      const requests=[];
      await p.route("**/email-draft", r=>{requests.push(r.request().method());return r.fulfill({body:"unexpected"});});
      await p.goto(origin);await count(p,4);
      const done=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await done();
      const row=p.locator('.rec[data-record-id="TEST-2026-0001"]');
      await row.locator('.cbtn').click();
      await row.locator('.pick').first().check();
      assert.equal(await row.locator('.tmpl-body input:checked').inputValue(),'in_line');
      await row.locator('.emailsel').click();
      assert.match(await p.inputValue('#emBody'),/in line for review/);
      await p.route('**/ssrs.xml',r=>r.fulfill({body:xml.replace('PlanReview_STATUS="NULL"','PlanReview_STATUS="Additional Info Required"'),contentType:'application/xml'}));
      await p.evaluate(()=>document.getElementById('refreshBtn').click());await done();
      await p.click('#emOpen');
      assert.match(await p.innerText('#emNotice'),/record changed/);
      assert.deepEqual(requests,[]);
      await p.click('#emCancel');
      assert.equal(await row.locator('.tmpl-body input:checked').inputValue(),'main_blank');
    });

    await scenario("refresh keeps Full details contact choices and keyboard focus", async p=>{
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
      const timestamp = await p.locator('#genTimeMeta').innerText();
      let requests = 0;
      p.on('request', r => { if (/ssrs.xml|historic.xml/.test(r.url())) requests++; });
      await p.clock.setSystemTime(new Date('2026-11-23T14:00:00Z'));
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await p.waitForFunction(before => document.querySelector('.rec:not(.hidden) .age').textContent !== before, before);
      assert.equal(await p.locator('#genTimeMeta').innerText(), timestamp);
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
      assert.match(await p.locator('#sourceBanner').innerText(), /Active workflow report could not be refreshed \(HTTP 503\)\. Showing the copy loaded/);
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

    await scenario("data notes live in Support details, one summary line, open on request, and stay as left", async p => {
      await p.goto(origin); await count(p, 4);
      // 6.21: a skipped row may be unseen work, so a short warning stays on
      // screen; the notes themselves are in Support details.
      assert.match(await p.locator('#dataWarn').innerText(), /^Some report rows could not be listed \(1\)/);
      assert.equal(await p.locator('#dataHealthBox').isVisible(), false);
      await openSupport(p);
      const box = p.locator('#dataHealthBox');
      assert.equal(await box.evaluate(el => el.open), false);
      assert.match(await p.locator('#dataHealthSummary').innerText(), /^Data notes: 1 row skipped/);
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
      assert.match(await p.locator('.src-badge[data-report=main]').innerText(), /Active workflow\s+Updated \d+:\d\d [AP]M \u00b7 (live data|source age unknown)/);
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

    await scenario("7.11: a refresh with one changed source matches a fresh load of the same data in every view, Copy list and print", async p => {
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
          await p.waitForFunction(() => !/^0 of 0 /.test(document.getElementById('countbar').innerText));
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
          await p.waitForFunction(() => document.getElementById('copyListBtn').textContent === 'Copy list', null, {timeout: 6000});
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
