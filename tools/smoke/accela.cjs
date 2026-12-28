// Browser scenarios: Accela links and handoff.
// Run just these with: node tools/browser_smoke.cjs accela
"use strict";
const {assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openNoReview, openFilters, count, openDetails, noSidewaysScroll, watchPermitLinks, usePermitLink, clipboardText} = require("./common.cjs");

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
      const detailLink=p.locator('#drawer a.pid.dr-btn');assert.equal(await detailLink.getAttribute('href'),posts[0].url);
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
    // D-51 (TRIAL-65-G): a permit number is a link and nothing else. What was
    // on the clipboard before stays there, whichever way the link is used, in
    // every view of both permit sections, in Full Details, in the desktop
    // window and in a browser tab. Inspections has its own in inspections.cjs.
    const caseAnswers = {'ssrs.xml':['review_cases_main.xml'], 'historic.xml':['review_cases_historic.xml'], 'landuse.xml':['site_plan_cases_answer.xml'],
      'db/tasks.xml':['review_cases_tasks.xml'], 'db/issuance.xml':['issuance_cases_answer.xml','3'], 'db/issued.xml':['issued_cases_answer.xml','3'],
      'db/issued_inspections.xml':['issued_inspections_cases_answer.xml','1'], 'db/intake.xml':['intake_cases_answer.xml','1'], 'db/certificates.xml':['co_cases_answer.xml','4']};
    const everyView = async (p, url) => {
      for (const [name, [file, schema]] of Object.entries(caseAnswers)) {
        const body = fs.readFileSync(path.join(root, 'tests/fixtures', file), 'utf8');
        await p.route('**/' + name, r => r.fulfill({contentType:'application/xml', body,
          headers:Object.assign({'X-Dashboard-Freshness':'live'}, schema ? {'X-Dashboard-Schema':schema} : {})}));
      }
      await p.clock.setFixedTime(new Date(2099, 2, 18, 9, 0, 0));
      await p.goto(url); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled && document.querySelector('.rec:not(.hidden)'));
      return p.locator('input[name=rt]').evaluateAll(all => all.map(e => e.value));
    };
    const openView = async (p, rt) => {
      await p.evaluate(rt => { const r = document.querySelector('input[name=rt][value="' + rt + '"]'); r.checked = true; r.dispatchEvent(new Event('change', {bubbles:true})); }, rt);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled && document.querySelector('.rec:not(.hidden) a.pid'));
    };
    for (const app of [true, false]) await scenario("D-51: in " + (app ? "the desktop window" : "a browser tab") + " a permit number only opens Accela and never touches the clipboard, in every view and Full Details", async p => {
      const opened = await watchPermitLinks(p, app);
      const views = await everyView(p, origin + (app ? '/?window=app' : '/'));
      assert.deepEqual(views.slice().sort(), ['co','expired','expiring','failinsp','hist','intake','intakeother','issue','issued','lu','needinfo','needinsp','nextinsp','noreview','plan','renewal','sign','zon']);
      for (const rt of views) {
        await openView(p, rt);
        const row = p.locator('.rec:not(.hidden)', {has:p.locator('a.pid')}).first();
        await usePermitLink(p, row.locator('a.pid').first(), opened, rt);   // the row's own number comes before any it names
        await row.locator('.details-btn').click();
        await usePermitLink(p, p.locator('#drawer a.pid.dr-btn'), opened, rt + ' Full Details');
        await usePermitLink(p, p.locator('#drawerTitle a.pid'), opened, rt + ' Full Details title');
        await p.keyboard.press('Escape');
      }
    });

    for (const app of [true, false]) await scenario("7.59: in " + (app ? "the desktop window" : "a browser tab") + " a permit number opens Accela of a related permit, in the title of Full Details and in the matches of all views", async p => {
      const opened = await watchPermitLinks(p, app);
      await everyView(p, origin + (app ? '/?window=app' : '/'));
      const good = async (area, where, own) => {
        const links = p.locator(area + ' a.pid:not(.dr-btn)');
        assert.ok(await links.count(), where + ' shows no link');
        assert.deepEqual(await links.evaluateAll(all => all.filter(a => !/ID1=[^&]+&ID2=[^&]+&ID3=[^&]+/.test(a.href)).map(a => a.textContent)), [], where);
        if (own) assert.equal(await links.first().textContent(), own, where);
        await usePermitLink(p, links.first(), opened, where);
      };
      await openView(p, 'co');
      const co = await p.evaluate(() => [...document.querySelectorAll('.rec:not(.hidden)')].map(r => r.dataset.recordId).filter(id => /^BLDN/.test(id)));
      let table = false;
      for (const id of co) {
        await p.locator('.rec[data-record-id="' + id + '"] .details-btn').click();
        if (await p.locator('#drawer .cof-signoff a.pid').count() > 1) {
          table = true;
          const all = p.locator('#drawer .cof-signoff a.pid');
          assert.equal(await all.first().textContent(), id);
          await usePermitLink(p, all.nth(1), opened, 'a trade permit');
          assert.equal(await all.nth(1).evaluate(a => getComputedStyle(a).fontSize === getComputedStyle(a.closest('td')).fontSize), true);
        }
        await p.keyboard.press('Escape');
        if (table) break;
      }
      assert.ok(table, 'no certificate with a linked trade permit');
      const named = co[0], lu = await openView(p, 'lu').then(() => p.locator('.rec:not(.hidden)').first().getAttribute('data-record-id'));
      await p.locator('.rec:not(.hidden) .details-btn').first().click();
      await good('#drawerTitle', 'Site Plan title', lu);
      await p.keyboard.press('Escape');
      await p.locator('#q').fill(named); await p.locator('#qAll').check(); await p.locator('#searchAll .sa-table').waitFor();
      await good('#searchAll', 'all views', named);
      await p.locator('#qAll').uncheck(); await p.locator('#q').fill('');
    });

    await scenario("7.59: in My Work, data checks, the email window and a comment a permit number opens Accela", async p => {
      const opened = await watchPermitLinks(p, true);
      const body = xml.replace('DESCRIPTION="Deck addition"', 'T_ID1="99TST" T_ID2="00000" T_ID3="00001" DESCRIPTION="Deck addition, see TEST-2026-0002" PlanReview_COMMENTS="Same site as TEST-2026-0002."')
        .replace('PlanReview_STATUS="NULL"', 'PlanReview_STATUS="Revisions Required"')
        .replace('DESCRIPTION="Garage &amp; shed"', '$& Prof_Business_Name="Example Co" Prof_Email="shed@example.com"');
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml', body:historicXml}));   // it has the keys
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml', body}));
      await p.goto(origin + '/?window=app'); await count(p, 4);
      const href = await p.locator('.rec[data-record-id="TEST-2026-0002"] a.pid').getAttribute('href');
      const good = async (link, where) => { assert.equal(await link.getAttribute('href'), href, where); await usePermitLink(p, link, opened, where); };
      await p.locator('.rec[data-record-id="TEST-2026-0001"] .details-btn').click();
      await good(p.locator('#drawerIdent a.pid'), 'a description');
      await good(p.locator('#drawerBody a.pid', {hasText:'TEST-2026-0002'}).first(), 'a comment');
      // A refresh keeps the focus on each kind of link, and Escape still closes.
      for (const sel of ['#drawerActions a.pid', '#drawerIdent a.pid', '#drawerBody a.pid']) {
        const link = p.locator(sel).first(), was = await link.getAttribute('href');
        await link.focus(); await p.evaluate(() => { window.__old = document.activeElement; document.getElementById('refreshBtn').click(); });
        await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled && !window.__old.isConnected);
        assert.deepEqual(await p.evaluate(() => [document.activeElement.getAttribute('href'), document.activeElement.classList.contains('dr-btn')]),
          [was, sel.includes('Actions')], sel);
      }
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#drawer').isVisible(), false);
      const row = p.locator('.rec[data-record-id="TEST-2026-0002"]');
      await row.locator('.cbtn').click(); await row.locator('.pick').first().check(); await row.locator('.emailsel').click(); await p.locator('#emailDialog').waitFor();
      await good(p.locator('#emContext a.pid'), 'the email window');
      await p.keyboard.press('Escape');
      await p.locator('#workCenterBtn').click(); await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      await p.locator('[data-work-bucket=all]').click();
      await good(p.locator('#workBody [data-work-record="TEST-2026-0002"] h3 a.pid'), 'My Work');
      await p.locator('[data-work-bucket=quality]').click();
      await usePermitLink(p, p.locator('#workBody h3 a.pid').first(), opened, 'data checks');
    });

    await scenario("D-51: no permit number has a copy menu or a second Tab stop, linked or not, and its text can still be selected and copied", async p => {
      const opened = await watchPermitLinks(p, true);
      for (const rt of await everyView(p, origin + '/?window=app')) {
        await openView(p, rt);
        // Rows far down a long list are placeholders until they are near.
        const bad = await p.evaluate(() => [...document.querySelectorAll('#list .rec')].filter(r => r.querySelector('.pid')).filter(r => {
          const pid = r.querySelector('.pid'), box = pid.parentElement;
          return box.children.length !== 1 || box.textContent !== r.dataset.recordId || /cop(y|ies)/i.test(pid.title);
        }).map(r => r.dataset.recordId));
        assert.deepEqual(bad, [], rt);
      }
      await openView(p, 'issued');
      const at = () => p.evaluate(() => { const e = document.activeElement, r = e.closest('.rec'); return [r && r.dataset.recordId, e.className.split(' ')[0]]; });
      for (const kind of ['a.pid', 'span.pid']) {
        const row = p.locator('.rec:not(.hidden)', {has:p.locator(kind)}).first(), id = await row.getAttribute('data-record-id');
        const pid = row.locator('.pid'); await pid.scrollIntoViewIfNeeded(); const before = await row.boundingBox();
        // Resting on it, or tabbing to it, shows nothing more and moves nothing.
        await pid.hover(); await p.waitForTimeout(200);
        assert.deepEqual(await row.boundingBox(), before, kind);
        assert.equal(await row.locator('.pid-wrap').evaluate(e => e.innerText), id, kind);
        await pid.focus(); await p.keyboard.press('Escape');
        assert.deepEqual(await at(), [id, 'pid'], kind + ' keeps focus after Escape');
        await p.keyboard.press('Tab');
        assert.deepEqual(await at(), [id, 'addr'], kind + ' next Tab stop');
        // The advice after a failed handoff: copy the number, search Accela.
        const b = await pid.boundingBox(), y = b.y + b.height / 2;
        await p.mouse.move(b.x + b.width + 3, y); await p.mouse.down();
        await p.mouse.move(b.x + b.width / 2, y, {steps:5}); await p.mouse.move(b.x - 3, y, {steps:5}); await p.mouse.up();
        assert.equal((await p.evaluate(() => getSelection().toString())).trim(), id, kind + ' selected with the mouse');
      }
      // Full Details has it in its title, and its own Copy Permit Number button.
      const row = p.locator('.rec:not(.hidden)', {has:p.locator('a.pid')}).first(), id = await row.getAttribute('data-record-id');
      await row.locator('.details-btn').click();
      assert.ok((await p.locator('#drawerTitle').innerText()).includes(id));
      assert.notEqual(await p.locator('#drawerTitle').evaluate(e => getComputedStyle(e).userSelect), 'none');
      assert.equal(await clipboardText(p), 'copied earlier');
      await p.locator('#drawer .pid-copy').click();
      assert.equal(await clipboardText(p), id);
      assert.deepEqual(opened, []);
    });
};
