// Browser scenarios: Accela links and handoff.
// Run just these with: node tools/browser_smoke.cjs accela
"use strict";
const {assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openNoReview, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("full Accela numbers and district tags stay in their columns at 1200 px (6.31)", async p => {
      await p.setViewportSize({width:1200, height:900});
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml', body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      await p.waitForFunction(() => document.querySelectorAll('.rec:not(.hidden) .hist-grp').length > 0);
      const bad = await p.evaluate(() => Array.from(document.querySelectorAll('.rec:not(.hidden)')).flatMap(r => {
        const pid = r.querySelector('.pid').getBoundingClientRect(), addr = r.querySelector('.addr').getBoundingClientRect();
        const who = r.querySelector('.track.on-line .trk-who'), out = [];
        if (pid.right > addr.left) out.push(r.querySelector('.pid').textContent + ' overlaps its address');
        r.querySelectorAll('.hist-grp').forEach(t => { if (who && t.getBoundingClientRect().right > who.getBoundingClientRect().left + 1) out.push(t.textContent + ' runs into Staff'); });
        return out;
      }));
      assert.deepEqual(bad, []);
    });

    await scenario("6.35: in the desktop window an Accela link goes to the default browser through the server", async p => {
      // The Historic report carries Accela ids for TEST-2026-0002 (a link).
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml', body:historicXml}));
      await p.addInitScript(() => { window.__opened = []; window.open = function(u, n){ window.__opened.push([u, n]); return null; }; });
      const posts = []; let answer = 200;
      await p.route('**/open-accela', r => { posts.push({body: JSON.parse(r.request().postData()), header: r.request().headers()['x-permit-dashboard']});
        return r.fulfill({status: answer, contentType: 'text/plain', body: answer === 200 ? 'ok' : 'no'}); });
      const link = () => p.locator('.rec[data-record-id="TEST-2026-0002"] a.pid');
      // The desktop window (?window=app): the server opens it, no window here.
      await p.goto(origin + '/?window=app'); await count(p, 4);
      const href = await link().getAttribute('href');
      assert.match(href, /CapTabSummary\.do\?.*ID1=/);
      await link().click();
      for (let i = 0; i < 100 && posts.length < 1; i++) await p.waitForTimeout(20);
      assert.deepEqual(posts[0], {body: {url: href}, header: 'open'});
      assert.deepEqual(await p.evaluate(() => window.__opened), []);
      await p.waitForFunction(() => /handoff accepted/.test(document.getElementById('supportSummary').textContent));
      // A refused/uncertain handoff must not launch in the private profile.
      answer = 404; await link().click();
      await p.locator('#accelaNotice').waitFor();
      assert.deepEqual(await p.evaluate(() => window.__opened), []);
      assert.match(await p.locator('#accelaNotice').innerText(),/signed-in Edge/);
      assert.match(await p.locator('#supportSummary').textContent(),/handoff not confirmed \(HTTP 404\)/);
      await p.locator('#accelaDismiss').click();assert.equal(await p.locator('#accelaNotice').isVisible(),false);
      // An ordinary browser tab: one reused Accela tab, as before; no request.
      await p.goto(origin); await count(p, 4);
      await link().click();
      await p.waitForFunction(() => window.__opened.length >= 1);
      assert.deepEqual(await p.evaluate(() => window.__opened[0]), [href, 'accelaRecord']);
      assert.equal(posts.length, 2);
    });

    await scenario("Accela handoff: desktop modifier clicks, double clicks and uncertain acknowledgements", async p => {
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml', body:historicXml}));
      await p.addInitScript(() => {
        window.__opened=[];window.__copied=[];
        window.open=function(u){window.__opened.push(u);return null;};
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.__copied.push(t);}}});
      });
      let hits=0, drop=false;
      await p.route('**/open-accela',async r=>{
        hits++;
        if(drop)return r.abort('failed');
        await new Promise(resolve=>setTimeout(resolve,100));
        await r.fulfill({status:200,body:'ok'});
      });
      await p.goto(origin+'/?window=app');await count(p,4);
      const link=p.locator('.rec[data-record-id="TEST-2026-0002"] a.pid');
      const href=await link.getAttribute('href');
      const accepted=()=>p.waitForFunction(()=>/handoff accepted/.test(document.getElementById('supportSummary').textContent));
      for(const modifiers of [['Control'],['Shift'],['Meta']]) {
        const before=hits;await link.click({modifiers});await accepted();assert.equal(hits,before+1);
      }
      await link.click({button:'middle'});await accepted();assert.equal(hits,4);
      await link.dblclick();await accepted();assert.equal(hits,5);
      drop=true;await link.click();await p.locator('#accelaNotice').waitFor();
      assert.equal(hits,6);assert.deepEqual(await p.evaluate(()=>window.__opened),[]);
      await p.locator('#accelaCopyLink').click();
      await p.waitForFunction(()=>/Record link copied/.test(document.getElementById('accelaNoticeText').textContent));
      assert.equal(await p.evaluate(()=>window.__copied.at(-1)),href);
      assert.doesNotMatch(await p.locator('#supportSummary').textContent(),/99XX|CapTabSummary|ID1=/);
    });

    await scenario("Accela module setting: private-app profile keeps its confirmed module, supports custom overrides and resets alone", async p => {
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));
      const posts=[];await p.route('**/open-accela',r=>{posts.push(JSON.parse(r.request().postData()));return r.fulfill({status:200,body:'ok'});});
      const link=()=>p.locator('.rec[data-record-id="TEST-2026-0002"] a.pid');
      await p.goto(origin+'/?window=app&email=owa');await count(p,4);
      await p.evaluate(()=>localStorage.setItem('synthetic-personal-note','Synthetic note'));
      await openSupport(p);await p.locator('#accelaModuleSetting').selectOption('Permitting');
      await p.locator('#applyAccelaModule').click();
      await p.waitForURL(url=>url.searchParams.get('module')==='Permitting');await count(p,4);
      assert.match(await link().getAttribute('href'),/module=Permitting&/);
      assert.equal(new URL(p.url()).searchParams.get('window'),'app');
      assert.equal(new URL(p.url()).searchParams.get('email'),'owa');
      assert.match(await p.locator('#supportSummary').textContent(),/Accela default link module: Permitting/);
      await link().click();await p.waitForFunction(()=>/handoff accepted/.test(document.getElementById('supportSummary').textContent));
      assert.match(posts[0].url,/module=Permitting&/);
      await p.locator('.rec[data-record-id="TEST-2026-0002"] .details-btn').click();
      const detailLink=p.locator('#drawer a.pid');assert.equal(await detailLink.getAttribute('href'),posts[0].url);
      await detailLink.click({button:'middle'});
      await p.waitForFunction(()=>/handoff accepted/.test(document.getElementById('supportSummary').textContent));
      assert.equal(posts.length,2);assert.equal(posts[1].url,posts[0].url);
      await p.locator('#drawerClose').click();
      // A new app load without the query override retains its own choice.
      await p.goto(origin+'/?window=app');await count(p,4);
      assert.match(await link().getAttribute('href'),/module=Permitting&/);
      // Older per-account overrides not in the common choices remain editable.
      await p.goto(origin+'/?window=app&module=Contracts');await count(p,4);await openSupport(p);
      assert.equal(await p.locator('#accelaModuleSetting').inputValue(),'Contracts');
      await p.locator('#accelaModuleSetting').selectOption('reset');await p.locator('#applyAccelaModule').click();
      await p.waitForURL(url=>url.searchParams.get('module')==='reset');await count(p,4);
      assert.match(await link().getAttribute('href'),/module=Permitting&/);  // 6.51: the default
      assert.equal(await p.evaluate(()=>localStorage.getItem('permit-dash-accela-module')),null);
      assert.equal(await p.evaluate(()=>localStorage.getItem('synthetic-personal-note')),'Synthetic note');
    });

    await scenario("Accela browser navigation: a post-workflow reuse refusal opens the intended isolated record", async p => {
      // Entirely synthetic external site: browser WindowProxy policy only,
      // not the proprietary Accela workflow/session behavior from issue #124.
      const fakeHost='https://accela.example.invalid';
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8').replace('HOST: "https://madison-prod-av.accela.com"','HOST: "'+fakeHost+'"')}));
      await p.context().route(fakeHost+'/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic record</title><a id="workflow" href="/synthetic-workflow">Workflow</a>'}));
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.goto(origin);await count(p,4);
      const link=p.locator('.rec[data-record-id="TEST-2026-0002"] a.pid');
      const first=await link.getAttribute('href');
      const second=new URL(first);second.searchParams.set('ID3','00999');
      const pop=p.context().waitForEvent('page',{timeout:10000});await link.click();const record=await pop;
      await record.waitForURL(first,{timeout:10000});await record.waitForLoadState();
      assert.equal(await record.evaluate(()=>window.opener),null);
      await record.locator('#workflow').click();await record.waitForURL(fakeHost+'/synthetic-workflow',{timeout:10000});
      // Chromium refuses navigation of the opener-isolated external window.
      // The fallback must bypass its stale name, without creating a blank tab.
      await link.evaluate((a,url)=>a.setAttribute('href',url),second.href);
      const next=p.context().waitForEvent('page',{timeout:10000});await link.click();const b=await next;
      await b.waitForURL(second.href,{timeout:10000});await b.waitForLoadState();
      assert.equal(await b.evaluate(()=>window.opener),null);
      assert.match(await p.locator('#supportSummary').textContent(),/isolated tab requested after reuse refused/);
      assert.equal(record.url(),fakeHost+'/synthetic-workflow');
      await link.evaluate((a,url)=>a.setAttribute('href',url),first);
      const again=p.context().waitForEvent('page',{timeout:10000});await link.click();const a=await again;
      await a.waitForURL(first,{timeout:10000});await a.waitForLoadState();
      assert.equal(await a.evaluate(()=>window.opener),null);
      assert.deepEqual(p.context().pages().map(page=>page.url()).sort(),[p.url(),record.url(),second.href,first].sort());
    });
};
