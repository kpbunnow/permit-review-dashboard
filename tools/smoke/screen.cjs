// Browser scenarios: layout and screens: widths, phones, Full details window, rows, themes, focus.
// Run just these with: node tools/browser_smoke.cjs screen
"use strict";
const {captureMail, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openNoReview, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("display menu closes with Escape on its trigger or controls", async p=>{
      await p.goto(origin);await count(p,4);
      await p.locator('#displayBtn').focus();await p.keyboard.press('Enter');
      assert.equal(await p.locator('#displayMenu').isVisible(),true);
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#displayMenu').isVisible(),false);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'displayBtn');
      await p.keyboard.press('Enter');await p.locator('#themeToggle svg path').click();
      assert.equal(await p.locator('#displayMenu').isVisible(),true,'theme icon replacement must not count as an outside click');
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#displayMenu').isVisible(),false);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'displayBtn');
    });

    await scenario("Full details: Tab passes a reviews table wider than the window in both directions, in Building Code and Historic", async p=>{
      // The browser stops Tab on a table that scrolls; the next Tab used to
      // jump back to Close, so the contacts and Create Email were unreachable.
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.setViewportSize({width:1230,height:800});
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.addStyleTag({content:'#drawer .rd-table{min-width:2400px}'});
      const at=()=>p.evaluate(()=>{const e=document.activeElement;return e.id||e.className||e.tagName;});
      const walk=async(key,last)=>{const seen=[];
        for (let i=0;i<30;i++) {await p.keyboard.press(key);seen.push(await at());if (seen[i]===last) break;}
        return seen;};
      for (const view of ['plan','hist']) {
        await p.locator('input[name=rt][value='+view+']').locator('..').click();
        await p.waitForFunction(v=>document.querySelector('input[name=rt][value='+v+']').checked&&document.querySelector('.rec:not(.hidden) .cbtn'),view);
        // A permit with a contact, so its panel has controls to reach.
        const row=p.locator('.rec:not(.hidden)').filter({has:p.locator('.cbtn')}).first();
        const id=await row.getAttribute('data-record-id');
        await row.locator('.details-btn').focus();await p.keyboard.press('Enter');
        assert.equal(await at(),'drawerTitle',view);
        const contact=await p.evaluate(()=>[...document.querySelectorAll('#drawer .cpanel .cp, #drawer .cpanel .pick')].map(e=>e.className));
        assert.ok(contact.length,view+': the permit has a contact control');
        const forward=await walk('Tab','emailsel');
        assert.ok(forward.includes('rd-wrap'),view+': the wide table is a Tab stop: '+forward);
        assert.equal(forward[forward.length-1],'emailsel',view+': Tab reaches Create Email: '+forward);
        for (const c of contact) assert.ok(forward.indexOf(c)>forward.indexOf('rd-wrap'),view+': Tab reaches '+c+': '+forward);
        await p.keyboard.press('Tab');assert.equal(await at(),'drawerClose',view);
        await p.keyboard.press('Shift+Tab');assert.equal(await at(),'emailsel',view);
        const back=await walk('Shift+Tab','drawerClose');
        assert.deepEqual(['emailsel'].concat(back),forward.slice().reverse(),view+': Shift+Tab: '+back);
        await walk('Tab','emailsel');await p.keyboard.press('Escape');
        assert.equal(await p.locator('#drawer').isVisible(),false);
        assert.deepEqual(await p.evaluate(()=>[document.activeElement.className,document.activeElement.closest('.rec').dataset.recordId]),['details-btn',id],view);
      }
    });

    await scenario("200 percent equivalent zoom retains work controls, keyboard focus and detail fit",async p=>{
      await p.setViewportSize({width:960,height:480});await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();
      await p.locator('#workTabChanges').focus();await p.keyboard.press('ArrowRight');assert.equal(await p.locator('#workTabTeam').getAttribute('aria-selected'),'true');
      await p.locator('#workTabPersonal').click();await p.locator('[data-work-bucket=all]').click();await p.locator('#workBody [data-work-act=details]').first().click();await p.keyboard.press('Escape');
      assert.equal(await p.evaluate(()=>!!document.activeElement.closest('#workBody')),true);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    });

    await scenario("Full HD office monitor: aligned reading width, scaling, density and details", async p=>{
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      for(const [width,height] of [[1920,1080],[1920,960],[1536,744],[1280,650]]){
        await p.setViewportSize({width,height});await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        const layout=await p.evaluate(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          return {overflow:document.documentElement.scrollWidth>innerWidth,left:rect('.hdr-row').left,listLeft:rect('#list').left,filterLeft:rect('.fb-primary').left,
            listWidth:rect('#list').width,filterBottom:rect('.filterbar').bottom,firstBottom:rect('.rec:not(.hidden)').bottom,
            font:parseFloat(getComputedStyle(document.querySelector('.rec')).fontSize)};
        });
        assert.equal(layout.overflow,false);assert.ok(Math.abs(layout.left-layout.listLeft)<2);assert.ok(Math.abs(layout.filterLeft-layout.listLeft)<2);
        assert.ok(layout.listWidth<=1681);assert.ok(layout.font>=15);assert.ok(layout.firstBottom<height,'a full record remains visible at '+width);
        await openDisplay(p);await p.locator('input[name=density][value=compact]').locator('..').click();
        assert.equal(await p.locator('html').getAttribute('data-density'),'compact');
        await (await openDetails(p.locator('.rec:not(.hidden)').first())).click();
        const drawer=await p.locator('#drawer').evaluate(el=>({r:el.getBoundingClientRect().right,b:el.getBoundingClientRect().bottom,w:el.getBoundingClientRect().width,overflow:el.scrollWidth>el.clientWidth}));
        assert.ok(drawer.r<=width&&drawer.b<=height);assert.equal(drawer.overflow,false);assert.ok(drawer.w<=1682);await p.locator('#drawerClose').click();
        await p.locator('#workCenterBtn').click();await p.locator('[data-work-bucket=all]').click();
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        await p.locator('#workTabTeam').click();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        await p.locator('input[name=section][value=lu]').locator('..').click();
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        await openDisplay(p);
        // The wider Site Plan selector must not intercept any menu controls.
        for (const button of await p.locator('#displayMenu .density-opt, #displayMenu button').all()) {
          await button.click({trial:true, timeout:5000});
        }
        await p.locator('input[name=density][value=comfortable]').locator('..').click();
        await p.locator('#workCenterBtn').click();
        await p.waitForFunction(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).open===false);
      }
    });

    await scenario("7.36 (IWF-C): controls stay together, records start higher and stay visible, focus is kept", async p => {
      const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString().slice(0,10) + 'T09:00:00'; };
      let rows = '', insp = '', contacts = '';
      for (let i = 0; i < 30; i++) {
        const id = 'ISD-2099-05' + String(i).padStart(2, '0');
        rows += '<Details RecordID="' + id + '" IssuedDate="' + ago(5 + i * 7) +
          '" RecordGroup="Permitting" RecordType="Building" Status="Issued" Address="' + (100 + i) + ' EXAMPLE ST"/>';
        insp += '<Details RecordID="' + id + '" InspectionsDone="' + (i % 3) + '" InspectionsPending="' + (i % 2) + '"' +
          (i % 3 ? ' LastInspectionDate="' + ago(i + 2) + '" LastInspectionType="Example Rough" LastInspectionResult="' + (i % 4 ? 'Approved' : 'Failed') + '"' : '') +
          (i % 2 ? ' NextInspectionDate="' + ago(-3) + '"' : '') + '/>';
        contacts += '<Details RecordID="' + id + '" Kind="application" ContactType="Application contact" Email="test@example.com" Name="Pat Example" SortOrder="4"/>';
      }
      const db = (name, schema, body) => r => r.fulfill({contentType:'application/xml', headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':schema},
        body:'<Report xmlns="' + name + '" Name="' + name + '" DashboardSource="database"><Rows><Details_Collection>' + body + '</Details_Collection></Rows></Report>'});
      await p.route('**/db/issued_inspections.xml', db('DashboardIssuedInspections', '1', insp));
      await p.route('**/db/issued_contacts.xml', db('DashboardIssuedContacts', '1', contacts));
      await p.route('**/db/issued.xml', r => r.fulfill({contentType:'application/xml', headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},
        body:'<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>' + rows + '</Details_Collection></Issued></Report>'}));
      await p.route('**/landuse.xml', r => r.fulfill({contentType:'application/xml', body:landUseXml}));
      const geometry = () => p.evaluate(() => {
        const box = s => { const e = document.querySelector(s); const r = e && e.getBoundingClientRect(); return r && r.height ? r : null; };
        const bar = box('.filterbar'), q = box('#q'), f = box('#moreFilters'), c = box('#clear');
        const first = box('#list > .rec:not(.hidden)');
        const sticky = getComputedStyle(document.querySelector('.filterbar')).position === 'sticky';
        return {overflow: document.documentElement.scrollWidth > innerWidth, barBottom: bar.bottom, barRight: bar.right, sticky,
          q: q.top + q.height / 2, f: f.top + f.height / 2, c: c.top + c.height / 2, cRight: c.right,
          firstTop: first && first.top, firstBottom: first && first.bottom, vh: innerHeight,
          font: first && parseFloat(getComputedStyle(document.querySelector('#list > .rec:not(.hidden)')).fontSize)};
      });
      const check = async (label, needRow) => {
        const g = await geometry();
        assert.equal(g.overflow, false, label + ': sideways scroll');
        // Search, Filters and Reset share one line (Reset was alone on the right).
        assert.ok(Math.abs(g.q - g.f) < 6 && Math.abs(g.f - g.c) < 6, label + ': controls apart ' + JSON.stringify(g));
        assert.ok(g.cRight <= g.barRight + 1, label + ': Reset outside the bar');
        if (needRow) {
          assert.ok(g.firstTop >= g.barBottom - 1, label + ': first record under the controls');
          assert.ok(g.firstBottom <= g.vh, label + ': no complete record visible');
          // Compact density has always used smaller row text (6.21).
          if (!/compact/.test(label)) assert.ok(g.font >= 15, label + ': row text smaller than 15px');
        }
        return g;
      };
      for (const [width, height] of [[1920, 980], [1536, 780], [1280, 660]]) for (const density of ['comfortable', 'compact']) for (const scheme of ['light', 'dark']) {
        const label = width + 'x' + height + ' ' + density + ' ' + scheme;
        await p.setViewportSize({width, height}); await p.emulateMedia({colorScheme: scheme});
        await p.goto(origin); await count(p, 4);
        await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
        if (density === 'compact') { await openDisplay(p); await p.locator('input[name=density][value=compact]').locator('..').click(); await p.keyboard.press('Escape'); }
        await check(label + ' Building Code', true);
        await p.locator('input[name=rt][value=issued]').locator('..').click(); await count(p, 30);
        const g = await check(label + ' Issued', true);
        // 7.36 target: four complete Issued rows at 1536 x 780 (it was three).
        if (width === 1536 && density === 'comfortable') {
          const full = await p.evaluate(() => [...document.querySelectorAll('#list > .rec:not(.hidden)')].filter(r => r.getBoundingClientRect().bottom <= innerHeight).length);
          assert.ok(full >= 4, label + ': ' + full + ' complete Issued rows ' + JSON.stringify(g) + await p.evaluate(() => [...document.querySelectorAll('#list > .rec:not(.hidden)')].slice(0,5).map(r => Math.round(r.getBoundingClientRect().top)+':'+Math.round(r.getBoundingClientRect().height)).join(',') + ' strip ' + document.querySelector('.status-strip').innerText.replace(/\s+/g, ' ')));
        }
        // Searching keeps focus in the box; Reset keeps it on Reset.
        await p.locator('#q').fill('ISD-2099-0501'); await count(p, 1);
        assert.equal(await p.evaluate(() => document.activeElement.id), 'q');
        await p.locator('#clear').focus(); await p.keyboard.press('Enter'); await count(p, 4);
        assert.equal(await p.evaluate(() => document.activeElement.id), 'clear', label + ': focus after Reset');
        assert.equal(await p.locator('#q').inputValue(), '');
        // A record reached by keyboard further down is not under the sticky
        // controls, and focus returns to it when Full details closes.
        await p.locator('input[name=rt][value=issued]').locator('..').click(); await count(p, 30);
        // Scroll so ISD-2099-0512 sits under the sticky controls, start below
        // them and move back up with Shift+Tab, as a keyboard user would.
        await p.evaluate(() => { const r = document.querySelector('.rec[data-record-id="ISD-2099-0512"]'); window.scrollTo(0, r.getBoundingClientRect().top + scrollY - 20); });
        await p.locator('.rec[data-record-id="ISD-2099-0515"] .details-btn').focus({preventScroll: true});
        for (let k = 0; k < 40; k++) {
          await p.keyboard.press('Shift+Tab');
          if (await p.evaluate(() => document.activeElement.classList.contains('details-btn') && document.activeElement.closest('.rec').getAttribute('data-record-id') === 'ISD-2099-0512')) break;
        }
        assert.equal(await p.evaluate(() => document.activeElement.closest('.rec') && document.activeElement.closest('.rec').getAttribute('data-record-id')), 'ISD-2099-0512');
        const under = async () => p.evaluate(() => {
          const r = document.activeElement.getBoundingClientRect(), bar = document.querySelector('.filterbar').getBoundingClientRect();
          return {top: r.top, bottom: r.bottom, bar: getComputedStyle(document.querySelector('.filterbar')).position === 'sticky' ? bar.bottom : -1, vh: innerHeight};
        });
        let u = await under();
        assert.ok(u.top >= u.bar && u.bottom <= u.vh, label + ': focused record hidden ' + JSON.stringify(u));
        await p.keyboard.press('Enter'); await p.locator('#drawer').waitFor();
        await p.keyboard.press('Escape'); await p.locator('#drawer').waitFor({state: 'hidden'});
        assert.equal(await p.evaluate(() => document.activeElement.closest('.rec') && document.activeElement.closest('.rec').getAttribute('data-record-id')), 'ISD-2099-0512', label + ': focus after Full details');
        u = await under();
        assert.ok(u.top >= u.bar && u.bottom <= u.vh, label + ': returned record hidden ' + JSON.stringify(u));
        // Filters open and closed by keyboard; focus stays on the button.
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.locator('#moreFilters').focus(); await p.keyboard.press('Enter');
        assert.equal(await p.locator('#moreFilters').getAttribute('aria-expanded'), 'true');
        assert.equal(await p.evaluate(() => document.activeElement.id), 'moreFilters');
        await p.keyboard.press('Enter');
        // Site Plan and Certificate of Occupancy keep the same layout.
        await p.locator('input[name=section][value=lu]').locator('..').click();
        await p.waitForFunction(() => document.querySelectorAll('#list > .rec:not(.hidden)').length > 0);
        await check(label + ' Site Plan', true);
        await p.locator('input[name=section][value=bcr]').locator('..').click();
        await p.locator('input[name=rt][value=co]').locator('..').click();
        await check(label + ' Certificate of Occupancy', false);
        if (density === 'compact') { await openDisplay(p); await p.locator('input[name=density][value=comfortable]').locator('..').click(); await p.keyboard.press('Escape'); }
      }
      await p.emulateMedia({colorScheme: 'light'});
    });

    await scenario("the drawer's Copy address button keeps its label after copying", async p => {
      await p.goto(origin); await count(p, 4);
      await (await openDetails(p.locator('.rec:not(.hidden)').first())).click();
      const btn = p.locator('#drawer button.addr');
      await btn.click(); assert.equal(await btn.textContent(), 'Copied!');
      await p.waitForFunction(() => document.querySelector('#drawer button.addr').textContent === 'Copy address', null, {timeout: 3000});
    });

    await scenario("render failure restores the previous successful view", async p => {
      let delay=false,release;const gate=new Promise(resolve=>{release=resolve;});
      for(const endpoint of ['historic.xml','landuse.xml','db/tasks.xml','db/issuance.xml','db/history.xml']) await p.route('**/'+endpoint,async r=>{if(delay) await gate;await r.fulfill({status:404,body:'synthetic unavailable'});});
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled && localStorage.getItem('permit-dash-history-v1'));
      delay=true;
      const historyBefore=await p.evaluate(()=>localStorage.getItem('permit-dash-history-v1'));
      await p.evaluate(() => {
        const list = document.getElementById('list');
        Object.defineProperty(list, 'innerHTML', {configurable:true,set(){delete this.innerHTML;throw new Error('Synthetic rendering error');}});
      });
      await p.locator('#refreshBtn').click();
      // 6.29 (PERF1 A): a Refresh redraws once every report has answered.
      release();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await count(p, 4);
      assert.match(await p.locator('#loadNotice').innerText(), /Could not display/);
      assert.equal(await p.evaluate(()=>localStorage.getItem('permit-dash-history-v1')),historyBefore);
    });

    await scenario("card line and Full details: this view's task only; Full details opens the window with every review (6.20)", async p => {
      await p.goto(origin); await count(p, 4);
      const rec = p.locator('#list .rec[data-hasplan="1"][data-haszon="1"]:not(.hidden)').first();
      const id = await rec.getAttribute('data-record-id');
      // The card: one line for this view's task, no repeated labels, no task name, no status date.
      assert.equal(await rec.locator('.track:visible').count(), 1);
      assert.equal(await rec.locator('.track:visible .trk-h').count(), 0);
      assert.equal(await rec.locator('.track:visible .st-pill').count(), 1);
      assert.doesNotMatch(await rec.locator('.track:visible .trk-r').evaluate(el => {
        const c = el.cloneNode(true); c.querySelectorAll('.visually-hidden').forEach(h => h.remove()); return c.textContent;
      }), /Assigned to:|Status:|Status date|Waiting To Be Assigned/);
      // Full details opens the window directly (6.20), with every review in one table and this view's first.
      const btn = rec.locator('.details-btn');
      await btn.click();
      assert.equal(await p.locator('#drawer').isVisible(), true);
      assert.equal(await btn.getAttribute('aria-expanded'), 'true');
      assert.equal(await rec.locator('.rec-details').count(), 0);           // no panel in the card any more
      assert.equal(await p.locator('#drawerBody .drawer-btn').count(), 0);  // and no second button
      assert.match(await p.locator('#drawerTitle').innerText(), new RegExp(id));
      const heads = await p.locator('#drawerBody .rd-table tbody th').allInnerTexts();
      assert.match(heads[0], /^Building Code Review\s*\(this view\)$/);
      assert.ok(heads.some(h => /^Zoning Review$/.test(h)), heads.join('|'));
      assert.equal(await p.locator('#drawerBody .rd-table thead th').allInnerTexts().then(h => h.join('|')),
        'Review|Status|Assigned to|Department|Status date|Age|Latest comment');
      // Escape comes back to Full details.
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('details-btn'));
      assert.equal(await btn.getAttribute('aria-expanded'), 'false');
      // Another view marks its own review.
      await p.locator('input[name=rt][value=zon]').locator('..').click(); await count(p, 3);
      const zrec = p.locator('#list .rec[data-record-id="' + id + '"]');
      if (await zrec.isVisible()) {
        await zrec.locator('.details-btn').click();
        assert.match((await p.locator('#drawerBody .rd-table tbody th').allInnerTexts())[0], /^Zoning Review\s*\(this view\)$/);
        await p.keyboard.press('Escape');
      }
    });

    await scenario("inline details retain both concurrent review owners", async p=>{
      const body='<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks"><Details_Collection>'+
        '<Details RecordID="TEST-2026-0001" ProcessId="1" StepId="2" Task="Plan Review" Active="Y" Complete="N" AssignedTo="Earlier Reviewer" AssignedDate="2026-12-01T09:00:00" />'+
        '<Details RecordID="TEST-2026-0001" ProcessId="3" StepId="2" Task="Plan Review" Active="Y" Complete="N" AssignedTo="Later Reviewer" AssignedDate="2026-12-01T14:00:00" /></Details_Collection></Report>';
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const rec=p.locator('.rec[data-record-id="TEST-2026-0001"]');await rec.locator('.details-btn').click();
      const text=await p.locator('#drawerBody').innerText();
      assert.match(text,/Later Reviewer/);assert.match(text,/Also active: Earlier Reviewer since 12\/01\/2026/);
    });

    await scenario("large reports: an open contact panel is not clipped by its card and sits above the next card", async p => {
      await p.goto(origin); await count(p, 4);
      // The large-report rendering (content-visibility) clipped the panel at
      // the card's bottom edge (5.96, staff screenshot). Force it on the small fixture.
      await p.evaluate(() => document.getElementById('list').classList.add('large-report'));
      const rec = p.locator('.rec[data-record-id="TEST-2026-0001"]');
      await rec.locator('.cbtn').click();
      const panel = rec.locator('.cpanel');
      await panel.waitFor();
      const box = await panel.boundingBox(), card = await rec.boundingBox();
      assert.ok(box.y + box.height > card.y + card.height, 'the panel extends past its card');
      // The panel's own bottom edge is what is painted there: not clipped, not covered.
      // Scroll it into view first: elementFromPoint returns null off-screen
      // (CI's window is shorter than a desktop one).
      const hit = await panel.evaluate(el => {
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 4);
        return !!(at && at.closest('.cpanel'));
      });
      assert.equal(hit, true);
      await p.keyboard.press('Escape');
    });

    await scenario("contact and metrics panels support keyboard exit and restore focus", async p => {
      await p.goto(origin); await count(p, 4);
      const trigger = p.locator('.rec[data-record-id="TEST-2026-0001"] .cbtn');
      await trigger.focus(); await p.keyboard.press('Enter');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
      assert.equal(await p.evaluate(() => !!document.activeElement.closest('.cpanel')), true);
      await p.keyboard.press('Escape');
      assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
      const copy = p.locator('.rec[data-record-id="TEST-2026-0001"] .pid-copy');
      await copy.focus(); await p.keyboard.press('Escape');
      assert.equal(await p.evaluate(() => document.activeElement.classList.contains('pid')), true);
      await p.locator('#metricsBtn').click();
      const drill = p.locator('.m-drill[data-rev="Pat Reviewer"][data-bucket="ours"]');
      await drill.focus(); await p.keyboard.press('Enter');
      assert.equal(await p.evaluate(() => document.activeElement.id), 'mDrill');
      await p.keyboard.press('Escape');
      assert.equal(await drill.evaluate(el => el === document.activeElement), true);
    });

    await scenario("320px phone: no sideways page scroll, review types not clipped", async p => {
      await p.setViewportSize({width:320, height:900});
      await p.goto(origin); await count(p, 4);
      await noSidewaysScroll(p, "list");
      await p.locator('#metricsBtn').click(); await p.waitForSelector('#metricsPanel .m-table');
      await noSidewaysScroll(p, "metrics open");
      const clipped = await p.evaluate(() => {
        const seg = document.querySelector('.seg').getBoundingClientRect();
        return [...document.querySelectorAll('.seg-opt')].filter(o => o.getBoundingClientRect().right > seg.right + 1).length;
      });
      assert.equal(clipped, 0);
      const metricsScrolls = await p.locator('#metricsPanel').evaluate(el => getComputedStyle(el).overflowX);
      assert.equal(metricsScrolls, "auto");     // a wide table scrolls inside its panel
    });

    await scenario("phone, tablet and desktop: no sideways scroll, touch-sized controls, filters and bar that never dominate", async p => {
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      for (const [width, height] of [[390, 844], [820, 1100], [1440, 900], [844, 390]]) {
        await p.setViewportSize({width, height});
        await p.goto(origin); await count(p, 4);
        await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
        await p.locator('#moreFilters').click();
        await p.locator('.f-rev[value="Hannah Historian"]').locator('..').click();
        assert.ok(await p.locator('.rec:not(.hidden)').count() > 0);
        await noSidewaysScroll(p, "filters open at " + width);
        const bar = await p.locator('.filterbar').evaluate(el => ({h: el.getBoundingClientRect().height, pos: getComputedStyle(el).position}));
        // Sticky only where there is room, and then never more than about half the window.
        if (width <= 640 || height <= 560) assert.equal(bar.pos, "static", "bar at " + width + "x" + height);
        else { assert.equal(bar.pos, "sticky"); assert.ok(bar.h <= height * 0.45 + 1, "sticky bar " + bar.h + "px of " + height); }
        if (width <= 640) {
          // Every button a finger needs is at least 36px tall; text links at least 24px.
          const small = await p.evaluate(() => [...document.querySelectorAll('.filterbar button, .filterbar .seg-opt span, .rec:not(.hidden) button, #reportBadges ~ * button, header button')]
            .filter(el => el.getClientRects().length && !el.closest('.hidden,.cpanel'))
            .filter(el => el.getBoundingClientRect().height < 36).map(el => el.className + ":" + Math.round(el.getBoundingClientRect().height)));
          assert.deepEqual(small, []);
          const links = await p.evaluate(() => [...document.querySelectorAll('.rec:not(.hidden) a.pid')].map(el => el.getBoundingClientRect().height));
          assert.ok(links.every(h => h >= 24), links.join(","));
          // Status cards scroll sideways inside their strip, not the page.
          assert.equal(await p.locator('#cardsArea').evaluate(el => getComputedStyle(el).overflowX), "auto");
        }
        await (await openDetails(p.locator('.rec:not(.hidden)').first())).click();
        await noSidewaysScroll(p, "drawer open at " + width);
        await p.keyboard.press('Escape');
      }
    });

    await scenario("a very long unbroken address wraps instead of widening the page", async p => {
      const long = '<Report xmlns="Permit_Active_Workflow"><D><Details RECORD_ID="LONG-1" ADDR_LINE="' + "A".repeat(3000) +
        '" PlanReview_STATUS="Assigned for Review" /></D></Report>';
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml',body:long}));
      for (const width of [1280, 700, 375]) {
        await p.setViewportSize({width, height:800});
        await p.goto(origin); await count(p, 1);
        await noSidewaysScroll(p, "long address at " + width);
      }
    });

    await scenario("health line separates permits with no status from inactive-only ones", async p => {
      const mixed = '<Report xmlns="Permit_Active_Workflow"><D>' +
        '<Details RECORD_ID="H-1" PlanReview_STATUS="Assigned for Review" />' +
        '<Details RECORD_ID="H-2" ACTIVE_WORKFLOW="Plan Review" />' +
        '<Details RECORD_ID="H-3" PlanReview_STATUS="Withdrawn" /></D></Report>';
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml',body:mixed}));
      await p.goto(origin); await count(p, 1);
      const health = await p.locator('#dataHealth').textContent();
      assert.match(health, /1 permit with no review status in the report excluded/);
      assert.match(health, /1 inactive-only permit excluded from active views \(H-3\)/);
      assert.match(health, /no review status in the report excluded from active views \(H-2\)/);
    });

    await scenario("6.23 alignment: one line at 1200 px, balance beside the status, capitals, one permit colour", async p => {
      await p.setViewportSize({width:1200, height:900});
      // The Historic report carries Accela ids for TEST-2026-0002 (a link).
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml', body:historicXml}));
      await p.goto(origin); await count(p, 4);
      // The column headings and the one-line layout hold in a 1200 px window.
      assert.equal(await p.locator('.list-head').evaluate(el => getComputedStyle(el).display), 'grid');
      const tops = await p.locator('.rec[data-record-id="TEST-2026-0002"]').evaluate(r =>
        ['.pid', '.addr', '.details-btn', '.track.on-line .st-pill', '.age'].map(s => Math.round(r.querySelector(s).getBoundingClientRect().top)));
      assert.ok(Math.max(...tops) - Math.min(...tops) < 16, 'one line: ' + tops);
      // Addresses read in capitals; the copied text is as reported.
      const addr = p.locator('.rec[data-record-id="TEST-2026-0001"] .addr');
      assert.equal(await addr.innerText(), '100 EXAMPLE ST');
      assert.equal(await addr.getAttribute('data-copy'), '100 Example St');
      // Every permit number is the same colour, with no link arrow (6.32).
      assert.equal(await p.locator('.rec[data-record-id="TEST-2026-0002"] a.pid').innerText(), 'TEST-2026-0002');
      const colours = await p.evaluate(() => Array.from(document.querySelectorAll('.rec:not(.hidden) .pid')).map(e => getComputedStyle(e).color));
      assert.equal(new Set(colours).size, 1, colours.join(' / '));
      // The balance sits beside the status, once, when the window has room.
      await p.setViewportSize({width:1440, height:900});
      const rec = p.locator('.rec[data-record-id="TEST-2026-0001"]');
      assert.equal(await rec.locator('.balance:visible').count(), 1);
      const pill = await rec.locator('.track.on-line .st-pill').boundingBox(), bal = await rec.locator('.balance:visible').boundingBox();
      assert.ok(Math.abs((pill.y + pill.height / 2) - (bal.y + bal.height / 2)) < 4 && bal.x > pill.x + pill.width, 'balance beside status');
      // Headings are sentence case, not spaced capitals.
      await rec.locator('.details-btn').click();
      const sec = p.locator('#drawer .dr-sec').first();
      assert.equal(await sec.evaluate(el => getComputedStyle(el).textTransform), 'none');
    });

    await scenario("6.21 simpler screen: quiet source chips, display menu, no empty contact button", async p => {
      const live = body => r => r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body});
      await p.route('**/ssrs.xml', live(xml)); await p.route('**/db/tasks.xml', live(tasksXml));
      await p.goto(origin); await count(p, 4); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // A live, current source has no chip on screen; its facts stay in the
      // page (hidden) and in Support details.
      assert.equal(await p.locator('.src-badge[data-report=main]').isVisible(), false);
      assert.equal(await p.locator('.src-badge[data-report=tasks]').isVisible(), false);
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'current');
      // A source that failed (Historic is unavailable here) still shows.
      assert.equal(await p.locator('.src-badge[data-report=historic]').isVisible(), true);
      // An answer not read live (no freshness header) shows its chip.
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml',body:xml}));
      await p.locator('#refreshBtn').click(); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('.src-badge[data-report=main]').isVisible(), true);
      // Density and theme are behind one button; Escape closes and returns focus.
      assert.equal(await p.locator('input[name=density][value=compact]').locator('..').isVisible(), false);
      await p.locator('#displayBtn').click();
      assert.equal(await p.locator('#displayBtn').getAttribute('aria-expanded'), 'true');
      await p.locator('#themeToggle').click();
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#displayMenu').isVisible(), false);
      assert.equal(await p.evaluate(() => document.activeElement.id), 'displayBtn');
      await p.locator('#displayBtn').click(); await p.locator('h1').click();
      assert.equal(await p.locator('#displayMenu').isVisible(), false);           // a click elsewhere closes it
      // Load XML reports and the server version live in Support details.
      assert.equal(await p.locator('#manualLoadBtn').isVisible(), false);
      await openSupport(p); assert.equal(await p.locator('#manualLoadBtn').isVisible(), true);
      // A record without contacts has no Contact button; the columns stay aligned.
      const none = p.locator('.rec[data-record-id="TEST-2026-0003"]');
      assert.equal(await none.locator('.cbtn').count(), 0);
      assert.equal(await none.locator('.cbubble-none').count(), 1);
      // Explanations are for screen readers only.
      assert.equal(await p.locator('#statusCountScope').evaluate(e => e.getBoundingClientRect().width <= 1), true);
    });

    await scenario("rows: urgency in words, clock explained, density remembered", async p => {
      await p.goto(origin); await count(p, 4);
      // 6.15: the line shows the count only, coloured; the words are in the
      // label read aloud and the hover text; 6.21: a bare number, no "days".
      const chips = await p.locator('.rec:not(.hidden) .age').allInnerTexts();
      assert.ok(chips.every(t => /^(\d+|\u2014)$/.test(t)), chips.join("|"));
      const labels = await p.locator('.rec:not(.hidden) .age').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
      assert.ok(labels.some(t => /^Overdue \u00b7 \d+ business days/.test(t)), labels.join("|"));
      assert.ok(labels.some(t => /^No start date/.test(t)), labels.join("|"));      // TEST-2026-0004 has no date
      assert.ok(await p.locator('.rec:not(.hidden) .age.age-alert').count() > 0);
      const aria = await p.locator('.rec:not(.hidden) .age').first().getAttribute('aria-label');
      assert.match(aria, /Counted from (intake|the review's status date)/);
      assert.match(aria, /Limit for .*overdue at \d+/);
      // The date only; which date it is, in its hover text (6.15).
      const dates = await p.locator('.rec:not(.hidden) .rec-date').allInnerTexts();
      assert.ok(dates.every(d => d === "" || /^\d\d\/\d\d\/\d{4}$/.test(d)), dates.join("|"));
      const dateTitles = await p.locator('.rec:not(.hidden) .rec-date').evaluateAll(els => els.filter(e => e.textContent).map(e => e.title));
      assert.ok(dateTitles.every(d => /^Since (intake|status) \d/.test(d)), dateTitles.join("|"));
      // Permit number, address and description share the first line (5.47),
      // the description after the address; with the staff, buttons, status,
      // date and days on that same line where the list is wide enough (6.15).
      await p.setViewportSize({width:1600,height:900});
      const lineY = await p.locator('.rec:not(.hidden)', { has: p.locator('.cbtn') }).first().evaluate(r => ['.pid','.addr','.rec-desc','.cbtn','.details-btn','.age']
        .map(s => { const b = r.querySelector(s).getBoundingClientRect(); return Math.round(b.top + b.height / 2); }));
      assert.ok(Math.max(...lineY) - Math.min(...lineY) <= 6, "one line: " + lineY.join(","));
      const top = await p.locator('.rec:not(.hidden)').first().locator('.pid').boundingBox();
      const addr = await p.locator('.rec:not(.hidden)').first().locator('.addr').boundingBox();
      const desc = await p.locator('.rec:not(.hidden)').first().locator('.rec-desc').boundingBox();
      assert.ok(Math.abs(desc.y - top.y) < top.height, "description is on the permit number's line");
      assert.ok(desc.x >= addr.x + addr.width - 1, "description follows the address");
      // Density: Comfortable by default; Compact makes rows shorter and is remembered.
      assert.equal(await p.locator('html').getAttribute('data-density'), "comfortable");
      const tall = (await p.locator('.rec:not(.hidden)').first().boundingBox()).height;
      await openDisplay(p);await p.locator('input[name=density][value=compact]').locator('..').click();
      assert.equal(await p.locator('html').getAttribute('data-density'), "compact");
      const short = (await p.locator('.rec:not(.hidden)').first().boundingBox()).height;
      assert.ok(short < tall - 10, "compact " + short + " vs comfortable " + tall);
      await p.reload(); await count(p, 4);
      assert.equal(await p.locator('html').getAttribute('data-density'), "compact");
      assert.equal(await p.locator('input[name=density][value=compact]').isChecked(), true);
      // A stored value that is not a density is ignored.
      await p.evaluate(() => localStorage.setItem("permit-dash-density", "huge"));
      await p.reload(); await count(p, 4);
      assert.equal(await p.locator('html').getAttribute('data-density'), "comfortable");
    });

    await scenario("full details: a large window over the dimmed dashboard, reviews in one table, copy and email", async p => {
      await captureMail(p, "record");
      await p.setViewportSize({width:1280, height:900});
      await p.goto(origin); await count(p, 4);
      assert.equal(await p.locator('#drawerBody').innerHTML(), '');                 // nothing built until opened
      // No expander for the other department's review any more.
      assert.equal(await p.locator('.alt-toggle').count(), 0);
      assert.doesNotMatch(await p.locator('#list').innerHTML(), /Access is denied/);
      const btn = (await openDetails(p.locator('.rec[data-record-id="TEST-2026-0004"]')));
      await btn.focus(); await p.keyboard.press('Enter');
      assert.equal(await p.locator('#drawer').isVisible(), true);
      assert.equal(await p.locator('#drawer').getAttribute('aria-modal'), 'true');
      assert.equal(await p.evaluate(() => document.activeElement.id), 'drawerTitle');
      assert.equal(await p.locator('#drawerTitle').textContent(), 'Permit TEST-2026-0004');
      // Number, address and description on one line (5.47), and no "(With the City)".
      const titleBox = await p.locator('#drawerTitle').boundingBox();
      const addrBox = await p.locator('#drawerIdent .dr-addr').boundingBox();
      assert.match(await p.locator('#drawerIdent').innerText(), /400 MOCK CT/);
      assert.ok(Math.abs(addrBox.y + addrBox.height - (titleBox.y + titleBox.height)) < 12 && addrBox.x > titleBox.x + titleBox.width - 1,
        JSON.stringify([titleBox, addrBox]));
      assert.doesNotMatch(await p.locator('#drawerBody').innerText(), /With the City/);
      // Nearly the whole width, as tall as the permit needs (never past the window);
      // the dashboard behind is dimmed, inert and does not scroll.
      const box = await p.locator('#drawer').boundingBox();
      assert.ok(box.width >= 1280 * 0.94 && box.y >= 0 && box.y + box.height <= 900, JSON.stringify(box));
      assert.equal(await p.locator('#drawerBackdrop').isVisible(), true);
      assert.equal(await p.locator('main').evaluate(el => el.inert), true);
      assert.equal(await p.evaluate(() => getComputedStyle(document.body).overflow), 'hidden');
      // Reviews in one table (6.20), one row each, contacts to its right; no Clock line.
      assert.equal(await p.locator('#drawer .rd-table tbody tr').count(), 2);
      const table = await p.locator('#drawer .rd-table').boundingBox();
      const side = await p.locator('#drawer .dr-side').boundingBox();
      assert.ok(side.x >= table.x + table.width - 1, "contacts column is to the right");
      assert.ok(await p.locator('#drawer .rd-wrap').evaluate(el => el.scrollWidth <= el.clientWidth + 1), "the table fits without sideways scrolling");
      assert.doesNotMatch(await p.locator('#drawerBody').innerText(), /Clock|Counts from/);
      // Tab stays inside.
      for (let i = 0; i < 12; i++) {
        await p.keyboard.press('Tab');
        assert.equal(await p.evaluate(() => !!document.activeElement.closest('#drawer')), true);
      }
      // Copy and email work inside it, with the row's own rules.
      await p.locator('#drawer .pid-copy').click();
      assert.deepEqual(await p.evaluate(() => window.__clip), ['TEST-2026-0004']);
      await p.locator('#drawer .pick').first().check();
      await p.locator('#drawer .emailsel').click();
      await p.selectOption('#emMethod','plain');
      await p.click('#emOpen');
      await p.waitForFunction(() => window.__mail.length === 1);
      assert.match(decodeURIComponent(await p.evaluate(() => window.__mail[0])), /jo@example\.com/);
      await p.keyboard.press('Escape');
      await p.waitForSelector('#emailDialog',{state:'hidden'});
      // The next Escape closes the underlying drawer.
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#drawer').isVisible(), false);
      assert.equal(await btn.evaluate(el => el === document.activeElement), true);
      assert.equal(await p.locator('main').evaluate(el => el.inert), false);
      assert.notEqual(await p.evaluate(() => getComputedStyle(document.body).overflow), 'hidden');
      assert.equal(await p.locator('#drawerBody').innerHTML(), '');
      // A click on the dimmed edge closes it too.
      await btn.click();
      await p.mouse.click(5, 5);
      assert.equal(await p.locator('#drawer').isVisible(), false);
      // A refresh while open (e.g. the overnight age update) rebuilds it from the new data.
      await btn.click();
      await p.evaluate(() => document.getElementById('refreshBtn').click());
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#drawer').isVisible(), true);
      assert.match(await p.locator('#drawerBody').innerText(), /Alex Zoner/);
      await p.locator('#drawerClose').click();
      assert.equal(await btn.evaluate(el => el === document.activeElement), true);
    });

    await scenario("full details: fills a phone screen, and stays modal and fitted when the window is resized", async p => {
      await p.setViewportSize({width:390, height:844});
      await p.goto(origin); await count(p, 4);
      const btn = (await openDetails(p.locator('.rec[data-record-id="TEST-2026-0001"]')));
      await btn.click();
      assert.equal(await p.locator('#drawer').getAttribute('aria-modal'), 'true');
      let box = await p.locator('#drawer').boundingBox();
      assert.ok(box.x <= 0.5 && box.width >= 389 && box.height >= 843, JSON.stringify(box));
      assert.equal(await p.locator('main').evaluate(el => el.inert), true);
      for (let i = 0; i < 12; i++) {
        await p.keyboard.press('Tab');
        assert.equal(await p.evaluate(() => !!document.activeElement.closest('#drawer')), true);
      }
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      // Stacked review cells say what they are (6.25): the headings are hidden on a phone.
      const label = await p.locator('#drawer .rd-table td[data-label="Status date"]').first().evaluate(el => getComputedStyle(el, '::before').content);
      assert.equal(label, '"Status date: "');
      for (const [width, height] of [[1280, 800], [900, 700], [390, 844]]) {
        await p.setViewportSize({width, height});
        box = await p.locator('#drawer').boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width + 0.5 && box.y + box.height <= height + 0.5, width + ": " + JSON.stringify(box));
        assert.equal(await p.locator('main').evaluate(el => el.inert), true);
        assert.equal(await p.locator('#drawerBody').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
      }
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('main').evaluate(el => el.inert), false);
      assert.equal(await btn.evaluate(el => el === document.activeElement), true);
    });

    await scenario("recovery dialog over the details window returns focus inside it", async p => {
      await p.setViewportSize({width:1280,height:800});
      await p.goto(origin); await count(p,4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await (await openDetails(p.locator('.rec:not(.hidden)').first())).click();
      await p.evaluate(() => document.getElementById('openRecoveryBtn').click());
      assert.equal(await p.locator('#statusOverlay').isVisible(),true);
      assert.equal(await p.locator('#drawer').evaluate(el => el.inert),true);
      await p.locator('#returnToDataBtn').click();
      assert.equal(await p.evaluate(() => document.activeElement.id),'drawerTitle');
      assert.equal(await p.locator('main').evaluate(el => el.inert),true);
      assert.equal(await p.locator('#drawer').evaluate(el => el.inert),false);
      await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(() => !!document.activeElement.closest('#drawer')),true);
    });

    await scenario("new permit details start at the top and fallback clipboard preserves focus", async p => {
      await p.addInitScript(() => {
        Object.defineProperty(navigator,'clipboard',{value:undefined});
        document.execCommand = command => command === 'copy';
      });
      await p.setViewportSize({width:800,height:500});   // small enough that the details scroll
      await p.goto(origin); await count(p,4);
      await (await openDetails(p.locator('.rec[data-record-id="TEST-2026-0001"]'))).click();
      const copy = p.locator('#drawer .pid-copy');
      await copy.click();
      assert.equal(await copy.evaluate(el => el === document.activeElement),true);
      await p.locator('#drawerBody').evaluate(el => { el.scrollTop = el.scrollHeight; });
      assert.ok(await p.locator('#drawerBody').evaluate(el => el.scrollTop > 0));
      await p.keyboard.press('Escape');
      await (await openDetails(p.locator('.rec[data-record-id="TEST-2026-0004"]'))).click();
      assert.equal(await p.locator('#drawerBody').evaluate(el => el.scrollTop),0);
    });

    await scenario("reading surfaces and urgency text retain contrast in both themes", async p => {
      await p.goto(origin); await count(p,4);
      for (const theme of ['light','dark']) {
        await p.evaluate(theme => document.documentElement.setAttribute('data-theme',theme),theme);
        await p.waitForTimeout(250); // allow the existing colour transitions to settle
        await p.locator('#refreshBtn').focus();
        const contrast = await p.evaluate(() => {
          function rgba(value){ return value.match(/[\d.]+/g).map(Number); }
          function background(el){
            if (!el) return [255,255,255];
            const style=getComputedStyle(el);
            let c=rgba(style.backgroundColor);
            // The navy header is a gradient over a transparent background.
            // Use its lightest stop for the conservative white-ring check.
            const stops=(style.backgroundImage.match(/rgba?\([^)]*\)/g)||[]).map(rgba);
            if (stops.length) c=stops.reduce((a,b)=>luminance(a)>luminance(b) ? a : b);
            const a=c.length>3 ? c[3] : 1;
            const base=a<1 ? background(el.parentElement) : c;
            return c.slice(0,3).map((v,i)=>v*a+base[i]*(1-a));
          }
          function luminance(rgb){
            const c=rgb.slice(0,3).map(v=>{v/=255;return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;});
            return .2126*c[0]+.7152*c[1]+.0722*c[2];
          }
          const focus = document.getElementById('refreshBtn');
          const ring=luminance(rgba(getComputedStyle(focus).outlineColor)),surface=luminance(background(focus));
          const focusRatio=(Math.max(ring,surface)+.05)/(Math.min(ring,surface)+.05);
          if (focusRatio<3) throw new Error('Header focus ring contrast: '+focusRatio);
          return Array.from(document.querySelectorAll('.card-l, .rec:not(.hidden) .age-t, .rec:not(.hidden) .pid, .rec:not(.hidden) .addr'))
            .map(el=>{const fg=luminance(rgba(getComputedStyle(el).color)),bg=luminance(background(el));
              return {text:el.textContent,ratio:(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)};});
        });
        assert.ok(contrast.every(c=>c.ratio>=4.5),JSON.stringify({theme,failures:contrast.filter(c=>c.ratio<4.5)}));
      }
    });

    await scenario("the details reviews table fits at every width without overflow", async p => {
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      await p.setViewportSize({width:1440,height:1000});await p.goto(origin);await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();
      await (await openDetails(p.locator('.rec[data-record-id="LNDUSE-2026-90001"]'))).click();
      // 6.20: one table, one row per task; it fits at every width (rows stack on narrow screens).
      assert.equal(await p.locator('#drawer .rd-table tbody tr').count(),4);
      for(const width of [1440,1024,390]){
        await p.setViewportSize({width,height:844});
        await p.waitForFunction(()=>{const w=document.querySelector('#drawer .rd-wrap');return w&&w.scrollWidth<=w.clientWidth+1;});
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      }
    });

    await scenario("6.57: Report a problem shows the whole report, runs the checks and opens a draft without record data", async p => {
      await captureMail(p, "record");
      let header = null;
      await p.route("**/support.json", r => r.fulfill({contentType:"application/json", body:JSON.stringify({version:"6.57", support_email:"maintainer@example.com"})}));
      await p.route("**/diagnostics.json", r => { header = r.request().headers()["x-permit-dashboard"];
        r.fulfill({contentType:"application/json", body:JSON.stringify({schema_version:1, result:"fail",
          checks:[{check:"ssrs", status:"fail", message:"Ask the report administrator for access."}]})}); });
      await p.goto(origin); await count(p, 4);
      await p.locator('#supportDetails > summary').click();
      await p.locator('#problemBtn').click();
      assert.equal(await p.locator('#problemDialog').isVisible(), true);
      assert.equal(await p.evaluate(() => document.activeElement.id), 'problemKind');
      await p.waitForFunction(() => /maintainer@example\.com/.test(document.getElementById('problemTo').textContent));
      await p.locator('#problemWhat').fill('Refresh shows nothing');
      let preview = await p.locator('#problemPreview').textContent();
      assert.match(preview, /What happened:\nRefresh shows nothing/);
      assert.match(preview, /Where: Building Code Review > /);
      assert.match(preview, /Server version: /);
      assert.match(preview, /Connection checks: not run/);
      await p.locator('#problemChecksBtn').click();
      await p.waitForFunction(() => /Checks finished/.test(document.getElementById('problemStatus').textContent));
      assert.equal(header, 'diagnose');
      preview = await p.locator('#problemPreview').textContent();
      assert.match(preview, /- ssrs: fail\. Ask the report administrator for access\./);
      // No record data: none of the listed permit numbers appear.
      assert.doesNotMatch(preview, /TEST-2026-\d{4}/);
      await p.locator('#problemEmailBtn').click();
      await p.waitForFunction(() => window.__mail.length === 1);
      const mail = await p.evaluate(() => window.__mail[0]);
      assert.match(mail, /^mailto:maintainer@example\.com\?subject=Permit%20Dashboard%20problem%20report/);
      const sent = decodeURIComponent(mail) + (await p.evaluate(() => window.__clip.join('')));
      assert.match(sent, /Refresh shows nothing|paste/i);
      assert.doesNotMatch(sent, /TEST-2026-\d{4}/);
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#problemDialog').isVisible(), false);
    });

    await scenario("SUP1: Report a problem survives a hung, malformed or busy check, retries and close/reopen", async p => {
      await p.clock.install({time: new Date('2026-12-10T15:00:00Z')});
      let mode = 'malformed', held = null;
      const good = {schema_version:1, result:'fail', state:'cached', age_seconds:240,
        checks:[{check:'ssrs', status:'fail', message:'The report server did not answer.', role:'primary'}]};
      await p.route("**/support.json", r => r.fulfill({contentType:"application/json", body:JSON.stringify({support_email:""})}));
      await p.route("**/diagnostics.json", r => {
        if (mode === 'malformed') return r.fulfill({contentType:"application/json", body:JSON.stringify({result:'pass', checks:'all fine <b>'})});
        if (mode === 'busy') return r.fulfill({contentType:"application/json", body:JSON.stringify({schema_version:1, state:'busy'})});
        if (mode === 'hang') { held = r; return; }
        return r.fulfill({contentType:"application/json", body:JSON.stringify(good)});
      });
      await p.goto(origin); await count(p, 4);
      await p.locator('#supportDetails > summary').click();
      await p.locator('#problemBtn').click();
      const status = () => p.locator('#problemStatus').textContent();
      const preview = () => p.locator('#problemPreview').textContent();
      // Malformed: refused, said plainly, and the report can still be sent.
      await p.locator('#problemChecksBtn').click();
      await p.waitForFunction(() => /could not run/.test(document.getElementById('problemStatus').textContent));
      assert.match(await status(), /\(unexpected answer\)\. The report can still be sent/);
      assert.match(await preview(), /Connection checks: could not run \(unexpected answer\)/);
      assert.doesNotMatch(await preview(), /all fine/);
      // Busy: said at once; the earlier line is kept.
      mode = 'busy';
      await p.locator('#problemChecksBtn').click();
      await p.waitForFunction(() => /already running/.test(document.getElementById('problemStatus').textContent));
      assert.equal(await p.locator('#problemChecksBtn').isDisabled(), false);
      // Hang: the page stops waiting at the deadline.
      mode = 'hang';
      await p.locator('#problemChecksBtn').click();
      await p.waitForFunction(() => document.getElementById('problemChecksBtn').disabled);
      await p.clock.fastForward('03:01');
      await p.waitForFunction(() => /taking too long/.test(document.getElementById('problemStatus').textContent));
      assert.equal(await p.locator('#problemChecksBtn').isDisabled(), false);
      assert.match(await preview(), /could not run \(no answer in 3 minutes\)/);
      // Retry picks up the server's kept result, labelled as earlier.
      mode = 'good';
      await p.locator('#problemChecksBtn').click();
      await p.waitForFunction(() => /Checks finished/.test(document.getElementById('problemStatus').textContent));
      assert.match(await status(), /Earlier result, from a run 4 minutes ago/);
      assert.match(await preview(), /- ssrs: fail \[primary\]\. The report server did not answer\./);
      // Close during a hung run, reopen: the old answer must not land.
      mode = 'hang'; held = null;
      await p.locator('#problemChecksBtn').click();
      await p.waitForFunction(() => document.getElementById('problemChecksBtn').disabled);
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#problemDialog').isVisible(), false);
      await p.locator('#problemBtn').click();
      assert.equal(await p.locator('#problemChecksBtn').isDisabled(), false);
      assert.equal(await status(), '');
      if (held) await held.fulfill({contentType:"application/json", body:JSON.stringify({...good, result:'pass', checks:[]})}).catch(() => {});
      await p.waitForTimeout(200);
      assert.equal(await status(), '');
      assert.match(await preview(), /- ssrs: fail \[primary\]/);
    });
    // 6.94: the report asks the right questions and carries what the person
    // had chosen and done, with names and searches only by consent.
    await scenario("6.94: Report a problem carries the selections, the trail, the open permit and the server's warnings", async p => {
      let logHeader = null;
      await p.route("**/support.json", r => r.fulfill({contentType:"application/json", body:JSON.stringify({version:"6.94",
        support_email:"maintainer@example.com", app:"desktop app", server_minutes:75, python:"3.14",
        sources:{main:"auto", historic:"auto", land_use:"database"}})}));
      await p.route("**/support_log.json", r => { logHeader = r.request().headers()["x-permit-dashboard"];
        r.fulfill({contentType:"application/json", body:JSON.stringify({count:3, lines:[
          {minutes_ago:2, level:"WARNING", text:"Site Plan from live Accela data failed (504); using the daily copy"}]})}); });
      await p.goto(origin); await count(p, 4);
      await p.evaluate(() => localStorage.removeItem('permit-dash-usage'));
      await p.locator('#q').fill('TEST-2026-0002'); await p.locator('#q').press('Enter');
      await count(p, 1);
      const rec = p.locator('.rec[data-record-id="TEST-2026-0002"]');
      await (await openDetails(rec)).click();
      assert.equal(await p.locator('#drawer').isVisible(), true);
      // Full details is modal: it is closed before the header can be used,
      // and the permit last opened there is still offered.
      await p.keyboard.press('Escape');
      await p.locator('#problemBtn').click();
      assert.equal(await p.locator('#problemDialog').isVisible(), true);
      // The open permit is offered and can be cleared.
      assert.equal(await p.locator('#problemRecord').inputValue(), 'TEST-2026-0002');
      await p.locator('#problemKind').selectOption('data');
      assert.match(await p.locator('#problemTryingLabel').textContent(), /What were you looking for/);
      await p.locator('#problemTrying').fill('The plan review status');
      await p.locator('#problemExpected').fill('Approved, as in Accela');
      await p.locator('#problemWhat').fill('It shows In Review');
      await p.locator('#problemOften').selectOption('Every time I do this');
      await p.locator('#problemImpact').selectOption('I can work around it');
      await p.waitForFunction(() => /Recent server warnings \(3/.test(document.getElementById('problemPreview').textContent));
      assert.equal(logHeader, 'diagnose');
      let text = await p.locator('#problemPreview').textContent();
      for (const part of ['Kind of report: Information is wrong or missing', 'What were you looking for?\nThe plan review status',
        'What happened:\nIt shows In Review', 'How often: Every time I do this', 'Effect on work: I can work around it',
        'Permit or record: TEST-2026-0002', 'Search: \u201cTEST-2026-0002\u201d', 'Shown: 1 of ', 'Full details window: not open',
        'Incomplete information:', 'local (UTC', 'Running in: the desktop app', 'server running 1 h 15 min', 'Site Plan database',
        'Display: theme', 'Recent actions (oldest first', 'changed #q', 'clicked permit row: Full details', 'now in Building Code Review',
        '- 2 min ago WARNING Site Plan from live Accela data failed (504); using the daily copy', 'Use on this computer since']) {
        assert.ok(text.includes(part), part);
      }
      // Leaving names out drops the search text; clearing the permit drops it.
      await p.locator('#problemIncludeNames').uncheck();
      await p.locator('#problemRecord').fill('');
      text = await p.locator('#problemPreview').textContent();
      assert.match(text, /Search: \(left out\)/);
      assert.match(text, /Permit or record: \(not given\)/);
      assert.doesNotMatch(text, /TEST-2026-\d{4}/);
      // Closing and reopening must not silently put the permit back.
      assert.doesNotMatch(text, /Full details for/);
      await p.keyboard.press('Escape');
      await p.locator('#problemBtn').click();
      assert.equal(await p.locator('#problemRecord').inputValue(),'');
      assert.doesNotMatch(await p.locator('#problemPreview').textContent(), /TEST-2026-0002/);
      await p.keyboard.press('Escape');
    });

    await scenario("6.94: the connection checks run on their own when a report the open view needs has failed", async p => {
      let asked = 0;
      await p.route("**/historic.xml", r => r.fulfill({status:500, contentType:"text/plain", body:"The report server returned HTTP 500."}));
      await p.route("**/support.json", r => r.fulfill({contentType:"application/json", body:JSON.stringify({support_email:""})}));
      await p.route("**/diagnostics.json", r => { asked++;
        r.fulfill({contentType:"application/json", body:JSON.stringify({schema_version:1, result:"fail",
          checks:[{check:"ssrs_historic", status:"fail", message:"The report server did not answer.", role:"primary"}]})}); });
      await p.goto(origin); await count(p, 4);
      // A view that does not read the failed report: no automatic run.
      await p.locator('#problemBtn').click();
      await p.waitForTimeout(150);
      assert.equal(asked, 0);
      await p.keyboard.press('Escape');
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      await p.waitForFunction(() => /Incomplete information/.test(document.getElementById('viewIncomplete').textContent));
      await p.locator('#problemBtn').click();
      await p.waitForFunction(() => /Checks finished/.test(document.getElementById('problemStatus').textContent));
      assert.equal(asked, 1);
      const text = await p.locator('#problemPreview').textContent();
      assert.match(text, /- ssrs_historic: fail \[primary\]/);
      assert.match(text, /Report failures:\n- Historic[^:]*: fetch, HTTP 500/);
      assert.match(text, /Historic[^\n]* could not be loaded \(fetch, HTTP 500\)/);
      assert.match(text, /Recent server warnings: (could not be read|not available)/);
    });

    await scenario("6.94: the error screen opens an error report", async p => {
      await p.route("**/support.json", r => r.fulfill({contentType:"application/json", body:JSON.stringify({support_email:""})}));
      await p.goto(origin); await count(p, 4);
      await p.evaluate(() => { document.getElementById('problemKind').value = ''; document.getElementById('problemBtnError').click(); });
      assert.equal(await p.locator('#problemKind').inputValue(), 'error');
      assert.match(await p.locator('#problemWhatLabel').textContent(), /word for word/);
    });

    // TRIAL-22: what staff see, and what the unsent draft holds, for the
    // hand-written contact cases (DV8, tools/make_contact_cases.py) in Issued
    // permits and in Certificate of Occupancy. Every expected person and
    // address is the case's own. Delivery and the clipboard are captured:
    // nothing is sent. Each page opens ONE of the two views. A permit read by
    // both, with one answer older than the other, is not stated here: what it
    // should show waits for the maintainer.
    const ctDoc=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/contact_cases.json'),'utf8'));
    const ctAnswers=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/contact_answers.json'),'utf8'));
    const ctViews=[{rt:'issued',list:'issued',sql:'issued',contacts:'issued_contacts',note:'Issued permit contacts'},
      {rt:'co',list:'co',sql:'certificates',contacts:'certificate_contacts',note:'Certificate of Occupancy contacts'}];
    // One page on one view. go(answers) refreshes it; a null answer fails.
    const ctOpen=async (p,v,first)=>{
      let answers=first,held=null;const posts=[];
      await captureMail(p,'record');
      for (const [name,schema] of [[v.sql,'3'],[v.contacts,'1']])
        await p.route('**/db/'+name+'.xml',async r=>{await held;return answers[name]===null?r.fulfill({status:503,contentType:'text/plain',body:'unavailable'}):
          r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':schema},body:answers[name]});});
      await p.route('**/email-draft',r=>{posts.push(r.request().postDataJSON());
        return r.fulfill({contentType:'message/rfc822',body:'X-Unsent: 1\r\n\r\nTest'});});
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.goto(origin);await idle();
      await p.locator('input[name=rt][value='+v.rt+']').locator('..').click();
      await p.waitForFunction(rt=>document.querySelector('input[name=rt]:checked').value===rt,v.rt);await idle();
      const row=record=>p.locator('.rec[data-record-id="'+record+'"]');
      return {posts,row,
        // A refresh staff started, whose answers come only when finish() is
        // called: after they opened a panel, a window or a draft.
        start:async next=>{let release;held=new Promise(ok=>{release=ok;});answers=next;
          await p.locator('#refreshBtn').click();
          return async()=>{const done=p.waitForResponse(r=>r.url().includes('/db/'+v.contacts+'.xml'));release();held=null;await done;await idle();};},
        go:async next=>{answers=next;const done=p.waitForResponse(r=>r.url().includes('/db/'+v.contacts+'.xml'));
          await p.locator('#refreshBtn').click();await done;await idle();},
        panel:async record=>{const box=row(record).locator('.cpanel');
          if (await box.evaluate(e=>e.classList.contains('hidden'))) await row(record).locator('.cbtn').click();return box;}};
    };
    // The people a panel shows, in order: [name, roles, phone, address].
    const ctPeople=box=>box.locator('.contact:not(.muted)').evaluateAll(els=>els.map(e=>{
      const text=s=>{const x=e.querySelector(s);return x?x.textContent.trim():'';},m=/^(.*) \(([^()]*)\)$/.exec(text('.cn'));
      return [m?m[1]:text('.cn'),m?m[2].split(', '):[],text('.cp'),e.querySelector('.pick')?e.querySelector('.pick').dataset.email:''];}));
    const ctSame=(got,e,where)=>{
      const want=e.contacts.concat(e.application);
      // any_order: the query leaves these entries tied; match them by address.
      if (e.any_order) got=want.map(w=>got.find(g=>g[3]===w.email)||[]).concat(got.slice(want.length));
      assert.equal(got.length,want.length,where+': '+JSON.stringify(got));
      want.forEach((w,i)=>{
        assert.ok((w.names||[w.name]).includes(got[i][0]),where+' name '+got[i][0]);
        // roles null: reported in several roles; shows both once D-36 ships.
        if (w.roles) assert.deepEqual(got[i][1],w.roles,where+' roles');
        else assert.ok(got[i][1].length&&got[i][1].every(x=>w.reported.includes(x)),where+' roles '+got[i][1]);
        assert.deepEqual(got[i].slice(2),[w.phone,w.email],where);
      });
    };
    // Ticks everybody in a panel, opens the editor and chooses To, Cc, Bcc or
    // Exclude for each address as the case says.
    const ctDraft=async (p,box,record,e,where)=>{
      for (const pick of await box.locator('.pick').all()) await pick.check();
      await box.locator('.emailsel').click();
      assert.ok((await p.locator('#emContext').textContent()).startsWith(record+' '),where+' names its permit');
      assert.deepEqual((await p.locator('#emPeople label > span').allTextContents()).sort(),Object.keys(e.draft.as).sort(),where+' addresses offered');
      for (const label of await p.locator('#emPeople label').all())
        await label.locator('select').selectOption(e.draft.as[await label.locator('span').textContent()]);
    };
    const ctClose=async p=>{await p.locator('#emClose').click();await p.locator('#emailDialog').waitFor({state:'hidden'});};
    const ctOf=(plan,i)=>ctAnswers[plan+'/'+i], ctPlan=id=>ctDoc.steps.find(s=>s.id===id).steps;
    const K20='BLDNRC-2099-00020',K21='BLDNRC-2099-00021';

    for (const v of ctViews) await scenario("TRIAL-22 "+v.rt+": every permit's panel, Full details and unsent draft hold exactly its own people, To, Cc and Bcc",async p=>{
      const page=await ctOpen(p,v,ctAnswers.cases);
      const listed=ctDoc.cases.filter(c=>c.expect.lists.includes(v.list));
      await count(p,listed.length);
      let drafts=0;
      for (const c of listed) {
        const e=c.expect,where=c.id+' ('+c.title+')',row=page.row(c.record);
        if (!e.contacts.length&&!e.application.length) assert.equal(await row.locator('.cbtn').count(),0,where);
        else {
          const box=await page.panel(c.record);
          ctSame(await ctPeople(box),e,where+' row');
          if (Object.keys(e.draft.as).length) {
            await ctDraft(p,box,c.record,e,where);
            const saved=p.waitForEvent('download');await p.locator('#emOpen').click();await saved;
            assert.equal(page.posts.length,++drafts,where);
            const {to,cc,bcc}=page.posts[drafts-1];
            assert.deepEqual({to,cc,bcc},{to:e.draft.to,cc:e.draft.cc,bcc:e.draft.bcc},where+' draft');
            await ctClose(p);
          }
          // Copying a phone number copies this permit's. (Saving a draft
          // closes the row's panel, so it is opened again.)
          await page.panel(c.record);
          const phone=box.locator('.cp').first(),first=e.contacts.concat(e.application)[0];
          await p.evaluate(()=>{window.__clip=[];});await phone.click();
          await p.waitForFunction(()=>window.__clip.length===1);
          assert.ok((await p.evaluate(()=>window.__clip[0])).endsWith(first.phone.replace(/\D/g,'')),where+' phone copied');
        }
        await row.locator('.details-btn').click();
        ctSame(await ctPeople(p.locator('#drawer .cpanel')),e,where+' Full details');
        await p.keyboard.press('Escape');
      }
      assert.ok(drafts>=9,'drafts '+drafts);
      // Copy list never carries a contact's address or phone.
      await p.evaluate(()=>{window.__clip=[];});await p.locator('#copyListBtn').click();
      await p.waitForFunction(()=>window.__clip.length===1);
      const copied=await p.evaluate(()=>window.__clip[0]);
      assert.ok(copied.includes(listed[0].record));assert.doesNotMatch(copied,/@|555-01\d\d/);
      assert.deepEqual(await p.evaluate(()=>window.__mail),[],'no mail link opened');
    });

    for (const v of ctViews) for (const plan of ctDoc.steps)
      await scenario("TRIAL-22 "+v.rt+", "+plan.id+": after each refresh the row and Full details show only the permit's own people, and old or missing contacts are marked",async p=>{
        const page=await ctOpen(p,v,ctOf(plan.id,0));
        for (let i=0;i<plan.steps.length;i++) {
          const s=plan.steps[i],where='step '+i+' ('+s.title+')';
          if (i) await page.go(ctOf(plan.id,i));
          const here=Object.entries(s.expect).filter(([,e])=>e==='unknown'||e.lists.includes(v.list));
          await count(p,here.length);
          assert.deepEqual((await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.dataset.recordId))).sort(),here.map(x=>x[0]).sort(),where);
          const note=await p.locator('#viewIncomplete').textContent();
          if (!s.failed.includes(v.contacts)) assert.ok(!note.includes(v.note),where+': '+note);
          else assert.match(note,new RegExp(v.note+' could not be '+(i?'refreshed; the copy shown is from':'loaded')),where);
          for (const [record,e] of here) {
            if (e!=='unknown') ctSame(await ctPeople(await page.panel(record)),e,where+' row '+record);
            else assert.equal(await page.row(record).locator('.pick').count(),0,where);
            await page.row(record).locator('.details-btn').click();
            const drawer=p.locator('#drawer .cpanel');
            if (e!=='unknown') ctSame(await ctPeople(drawer),e,where+' Full details '+record);
            else assert.equal(await drawer.locator('.contact:not(.muted)').count(),0,where);
            await p.keyboard.press('Escape');
          }
        }
        assert.deepEqual([page.posts,await p.evaluate(()=>window.__mail)],[[],[]],'nothing drafted or sent');
      });

    for (const v of ctViews) await scenario("TRIAL-22 "+v.rt+": a refresh under an open contact panel keeps the ticks of people still there and never ticks a new address",async p=>{
      const steps=ctPlan('changed-address'),page=await ctOpen(p,v,ctOf('changed-address',0));
      const boxes={},finish=await page.start(ctOf('changed-address',1));
      // K21's panel is closed again (it would cover K20's); it keeps its tick.
      boxes[K21]=await page.panel(K21);await boxes[K21].locator('.pick').check();
      await page.row(K21).locator('.cbtn').click();
      boxes[K20]=await page.panel(K20);await boxes[K20].locator('.pick').check();
      ctSame(await ctPeople(boxes[K20]),steps[0].expect[K20],'K20 before the answer');
      await finish();
      assert.equal(await boxes[K20].isVisible(),true,'the open panel stays open');
      for (const id of [K20,K21]) ctSame(await ctPeople(boxes[id]),steps[1].expect[id],id);
      // K20's address is new, so nobody has chosen it; K21's choice stays.
      assert.equal(await boxes[K20].locator('.pick').isChecked(),false);
      assert.equal(await boxes[K21].locator('.pick').isChecked(),true);
      // Ticks in K20's closed panel are never part of K21's draft.
      await boxes[K20].locator('.pick').check();
      await page.row(K20).locator('.cbtn').click();await page.panel(K21);
      await ctDraft(p,boxes[K21],K21,steps[1].expect[K21],'K21 after the refresh');
      const saved=p.waitForEvent('download');await p.locator('#emOpen').click();await saved;
      assert.deepEqual([page.posts[0].to,page.posts[0].cc,page.posts[0].bcc],[steps[1].expect[K21].draft.to,[],[]]);
      await ctClose(p);
      // The same under Full details.
      const back=await page.start(ctOf('changed-address',0));
      await page.row(K20).locator('.details-btn').click();
      const drawer=p.locator('#drawer .cpanel');await drawer.locator('.pick').check();
      await back();
      ctSame(await ctPeople(drawer),steps[0].expect[K20],'K20 Full details');
      assert.equal(await drawer.locator('.pick').isChecked(),false);
      assert.equal(page.posts.length,1);
    });

    for (const v of ctViews) await scenario("TRIAL-22 "+v.rt+": a draft open while its permit changes, moves or leaves is never written with an old or another permit's address",async p=>{
      const page=await ctOpen(p,v,ctOf('changed-address',0));
      const chosen=ctPlan('changed-address')[0].expect[K20];
      const refused=/This record changed\. Copy any edits you need, then reopen Contacts/;
      const start=async (box,e,where)=>{await ctDraft(p,box,K20,e,where);await p.fill('#emBody','Synthetic edit');};
      const stillOurs=async (e,where)=>{
        // The dialog keeps what staff chose and typed, for the same permit.
        assert.ok((await p.locator('#emContext').textContent()).startsWith(K20+' '),where);
        assert.deepEqual(await p.locator('#emPeople label > span').allTextContents(),e.draft.to,where);
        assert.equal(await p.inputValue('#emBody'),'Synthetic edit',where);
      };
      // 1. The address changes under the dialog: refused in every way of
      //    opening a draft, then the new address is offered.
      let finish=await page.start(ctOf('changed-address',1));
      await start(await page.panel(K20),chosen,'before');
      await finish();await stillOurs(chosen,'address changed');
      for (const method of ['download','plain']) {
        await p.selectOption('#emMethod',method);await p.locator('#emOpen').click();
        assert.match(await p.locator('#emNotice').textContent(),refused,method);
        assert.equal(await p.isDisabled('#emOpen'),true,method);
      }
      await ctClose(p);
      const changed=ctPlan('changed-address')[1].expect[K20];
      await ctDraft(p,await page.panel(K20),K20,changed,'reopened');
      const saved=p.waitForEvent('download');await p.locator('#emOpen').click();await saved;
      assert.deepEqual(page.posts.map(x=>x.to),[changed.draft.to]);
      await ctClose(p);
      // 2. The permits change places: still K20's draft, never K21's.
      await page.go(ctOf('swapped-positions',0));
      finish=await page.start(ctOf('swapped-positions',1));
      await start(await page.panel(K20),chosen,'before the swap');
      await finish();await stillOurs(chosen,'positions swapped');
      await p.locator('#emOpen').click();
      assert.match(await p.locator('#emNotice').textContent(),refused);
      await ctClose(p);
      // 3. The permit leaves while its Full details and draft are open.
      const gone=Object.assign({},ctOf('swapped-positions',1));
      for (const name of [v.sql,v.contacts]) gone[name]=gone[name].split('\n').filter(l=>!l.includes('RecordID="'+K20+'"')).join('\n');
      finish=await page.start(gone);
      await page.row(K20).locator('.details-btn').click();
      await start(p.locator('#drawer .cpanel'),chosen,'from Full details');
      await finish();await stillOurs(chosen,'permit gone');
      await p.locator('#emOpen').click();
      assert.match(await p.locator('#emNotice').textContent(),refused);
      await ctClose(p);
      assert.match(await p.locator('#drawerBody').textContent(),/no longer in the report/);
      assert.equal(await p.locator('#drawer .pick').count(),0);
      await p.keyboard.press('Escape');
      assert.equal(await page.row(K20).count(),0);
      assert.deepEqual([page.posts.length,await p.evaluate(()=>window.__mail)],[1,[]],'only the checked draft was written, and nothing was sent');
    });

    await require('../manual/smoke.cjs')(scenario, origin);
};
