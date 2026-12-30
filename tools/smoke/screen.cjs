// Browser scenarios: layout and screens: widths, phones, Full Details window, rows, themes, focus.
// Run just these with: node tools/browser_smoke.cjs screen
"use strict";
const {catchDrafts, captureMail, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("7.83 filter bar keeps search, Days, Reset and Refresh accessible across views", async p => {
      const D=require("../manual/manual_data.cjs"), issued=D.issued();
      for(const [file,body,schema] of [
        ["ssrs",D.mainReport().xml],["historic",historicXml],["landuse",landUseXml],
        ["db/issuance",D.issuance(),3],["db/intake",D.intake(),2],["db/issued",issued.issued,3],
        ["db/issued_contacts",issued.contacts,1],["db/issued_inspections",issued.inspections,1]
      ]) await p.route("**/"+file+".xml*",r=>r.fulfill({contentType:"application/xml",body,
        headers:{"X-Dashboard-Freshness":"live",...(schema?{"X-Dashboard-Schema":String(schema)}:{})}}));
      await p.setViewportSize({width:1920,height:1080});
      await p.goto(origin);
      await p.waitForSelector(".rec");
      await p.keyboard.press("Control+k");
      assert.equal(await p.evaluate(()=>document.activeElement.id),"q");
      const days=p.locator("#lhDays");
      const first=await days.getAttribute("aria-label");
      await days.focus();await p.keyboard.press("Enter");
      assert.notEqual(await days.getAttribute("aria-label"),first);
      assert.equal(await p.evaluate(()=>document.activeElement.id),"lhDays");
      for(const section of ["bcr","lu"]){
        await p.locator('#sectionSwitch input[value='+section+']').evaluate(e=>e.click());
        const views=await p.locator("input[name=rt]").evaluateAll((els,s)=>els.map(e=>e.value).filter(id=>(id==="lu")===(s==="lu")),section);
        assert.ok(views.length);
        for(const id of views){
          await p.locator('input[name=rt][value="'+id+'"]').evaluate(e=>e.click());
          await p.waitForFunction(()=>!document.querySelector('#reportBadges [data-state=loading],#reportBadges [data-state=refreshing]'));
          for(const width of [1920,1536,1366,1280,700]){
            await p.setViewportSize({width,height:width===700?900:800});
            const result=await p.evaluate(async()=>{
              const el=s=>document.querySelector(s),rect=s=>el(s).getBoundingClientRect();
              const heights=[],measure=()=>heights.push(rect(".filterbar").height);
              el("#clear").click();
              const q=el("#q"),queue=el("#queuePreset"),cards=!!el("#cardsArea").offsetHeight;
              const inline=rect("#q").width>0&&rect("#q").bottom>rect("#clear").top&&rect("#q").top<rect("#clear").bottom;
              const fits=()=>document.documentElement.scrollWidth<=innerWidth&&rect("#refreshBtn").right<=innerWidth&&rect("#refreshBtn").bottom<=innerHeight;
              let visible=fits();
              measure();
              const pick=s=>{const item=[...document.querySelectorAll(s)].find(e=>e.offsetWidth);if(item)item.click();measure();};
              pick("#cardsArea .card");pick("#subChips .subchip");
              q.value="e";q.dispatchEvent(new Event("input"));await new Promise(resolve=>setTimeout(resolve,160));
              measure();
              if(queue.offsetWidth&&queue.querySelector('option[value=mine]:enabled')){
                queue.value="mine";queue.dispatchEvent(new Event("change"));measure();
              }
              visible=visible&&fits();
              el("#clear").click();
              return {inline,visible,cards,heights,rt:el("input[name=rt]:checked").value,term:q.value};
            });
            const label=id+" "+width+" "+JSON.stringify(result);
            assert.ok(result.inline&&result.visible,label);
            assert.equal(result.rt,id,label);assert.equal(result.term,"",label);
            if(width>=1366&&result.cards)assert.ok(Math.max(...result.heights)-Math.min(...result.heights)<=10,label);
          }
        }
      }
    });

    await scenario("display menu closes with Escape on its trigger or controls", async p=>{
      await p.goto(origin);await count(p,4);
      await p.locator('#moreMenuBtn').focus();await p.keyboard.press('Enter');
      assert.equal(await p.locator('#moreMenu').isVisible(),true);
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#moreMenu').isVisible(),false);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'moreMenuBtn');
      await p.keyboard.press('Enter');await p.locator('#themeToggle svg path').click();
      assert.equal(await p.locator('#moreMenu').isVisible(),true,'theme icon replacement must not count as an outside click');
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#moreMenu').isVisible(),false);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'moreMenuBtn');
    });

    await scenario("7.83: Report A Problem gives the focus back to More; Reset keeps the reviewer's own name; labels line up", async p=>{
      await p.setViewportSize({width:1536,height:730});
      await p.goto(origin);await count(p,4);
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
      assert.equal(await p.evaluate(()=>document.activeElement.id),'problemKind');
      await p.keyboard.press('Escape');
      await p.waitForFunction(()=>document.activeElement.id==='moreMenuBtn');
      await p.locator('#queuePreset').selectOption('mine');
      const name=await p.locator('#myReviewer option').nth(1).getAttribute('value');
      await p.locator('#myReviewer').selectOption(name);
      await p.locator('#clear').click();await count(p,4);
      await p.locator('#queuePreset').selectOption('mine');
      assert.equal(await p.locator('#myReviewer').inputValue(),name);
      const mid=await p.evaluate(()=>['#countbar','#copyListBtn','#refreshBtn','.list-head span:nth-child(1)','#lhDays'].map(s=>{
        const r=document.querySelector(s).getBoundingClientRect();return (r.top+r.bottom)/2;}));
      assert.ok(Math.abs(mid[0]-mid[2])<=2&&Math.abs(mid[1]-mid[2])<=2&&Math.abs(mid[3]-mid[4])<=2,mid.join());
    });

    await scenario("7.83: nothing in the filter bar is cut off with many choices; Tab in it never moves the list; the printout has the count and the date", async p=>{
      const D=require("../manual/manual_data.cjs");
      await p.route("**/ssrs.xml*",r=>r.fulfill({contentType:"application/xml",headers:{"X-Dashboard-Freshness":"live"},body:D.mainReport().xml}));
      await p.route("**/db/issuance.xml*",r=>r.fulfill({contentType:"application/xml",headers:{"X-Dashboard-Freshness":"live","X-Dashboard-Schema":"3"},body:D.issuance()}));
      for(const [width,height] of [[1366,768],[1440,900],[1920,1080]]){
        await p.setViewportSize({width,height});await p.goto(origin);await p.waitForSelector(".rec");
        await p.waitForFunction(()=>!document.getElementById("refreshBtn").disabled);
        const cut=()=>p.evaluate(()=>[...document.querySelectorAll(".filterbar .card,.filterbar .fchip,.filterbar .queue-chip,.filterbar button,.filterbar .cards")]
          .filter(e=>e.offsetWidth).filter(e=>{const r=e.getBoundingClientRect(),h=e.parentElement.closest(".cards,.fb-choices")?.getBoundingClientRect();
            return e.scrollWidth>e.clientWidth+1||r.right>innerWidth||(h&&(r.right>h.right+1||r.bottom>h.bottom+1));}).map(e=>e.className+" "+e.innerText.slice(0,40)));
        await p.locator("#queuePreset").selectOption("mine");
        assert.deepEqual(await cut(),[],width+" My Review Queue");
        await p.locator("#queuePreset").selectOption("all");
        await p.locator('.card[data-cat="Needs Review"]').click();await p.locator("#q").fill("e");
        await openFilters(p);
        for(const i of [0,1,2])await p.locator("#reviewerList label:not(.hidden)").nth(i).click();
        await p.waitForFunction(()=>document.querySelectorAll("#activeFilterChips .fchip").length>=4);
        assert.deepEqual(await cut(),[],width+" three reviewers");
        await p.locator("#clear").click();await p.locator("#moreFilters").click();
        await p.evaluate(()=>scrollTo(0,300));const y=await p.evaluate(()=>scrollY);assert.ok(y>0);
        for(const [from,to] of [["#saveFiltersBtn","refreshBtn"],["#moreFilters","clear"]]){
          await p.locator(from).evaluate(e=>e.focus({preventScroll:true}));await p.keyboard.press("Tab");
          assert.equal(await p.evaluate(()=>document.activeElement.id),to);
          assert.equal(await p.evaluate(()=>scrollY),y,"Tab to "+to);
        }
      }
      await p.locator("#moreMenuBtn").focus();await p.keyboard.press("Enter");
      for(let i=0;i<6&&await p.locator("#moreMenu").isVisible();i++)await p.keyboard.press("Tab");
      assert.equal(await p.locator("#moreMenu").isVisible(),false,"More closes when Tab leaves it");
      await p.emulateMedia({media:"print"});
      assert.match(await p.locator("#countbar").innerText(),/\d+ of \d+/);
      assert.equal(await p.locator("#countbar").isVisible(),true);
      assert.match(await p.locator("#genTimeMeta").innerText(),/^Loaded \w+ \d+, \d{4}/);
      for(const s of ["#q","#refreshBtn","#copyListBtn","#cardsArea","#queuePreset"])assert.equal(await p.locator(s).isVisible(),false,s);
      await p.emulateMedia({media:"screen"});
      assert.match(await p.locator("#genTimeMeta").innerText(),/^Loaded \d+:\d\d [AP]M CT$/);
    });

    await scenario("Full Details: Tab passes a reviews table wider than the window in both directions, in Building Code and Historic", async p=>{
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
        // A permit with a contact, so its panel has controls to reach; in
        // Building Code one with other open work, whose table comes before it.
        const row=view==='plan'?p.locator('.rec[data-record-id="TEST-2026-0004"]'):p.locator('.rec:not(.hidden)').filter({has:p.locator('.cbtn')}).first();
        const id=await row.getAttribute('data-record-id');
        await row.locator('.details-btn').focus();await p.keyboard.press('Enter');
        assert.equal(await at(),'drawerTitle',view);
        const contact=await p.evaluate(()=>[...document.querySelectorAll('#drawer .cpanel .cp, #drawer .cpanel .pick')].map(e=>e.className));
        assert.ok(contact.length,view+': the permit has a contact control');
        // The folded table of workflow values, opened, is a wide table at the end.
        await p.evaluate(()=>{document.querySelector('#drawer [data-fold=values]').open=true;});
        await p.keyboard.press('Tab');
        const first=await at(),forward=[first].concat((await walk('Tab',first)).slice(0,-1));
        assert.match(first,/dr-btn/,view+': the actions come first');
        assert.equal(forward[forward.length-1],'rd-wrap',view+': the opened wide table is the last Tab stop: '+forward);
        assert.ok(forward.indexOf('pid-copy dr-btn')<forward.indexOf('drawerClose')&&forward.includes('pid-copy dr-btn'),view+': '+forward);
        const at0=forward.indexOf(view==='plan'?'rd-wrap':'drawerClose');
        assert.ok(at0>0&&at0<forward.indexOf('emailsel'),view+': '+forward);
        for (const c of contact.concat('emailsel')) assert.ok(forward.indexOf(c)>at0,view+': Tab reaches '+c+': '+forward);
        // TRIAL-46-G: reached from the last control before it, and back, the
        // table below the contacts scrolls with the arrow keys and focus stays
        // in the window (until 7.54 Tab jumped from the contacts to Close).
        const wide=()=>p.evaluate(()=>{const e=document.activeElement;return [e.className,!!e.closest('.dr-below')];});
        // The arrow keys scroll smoothly: read the place once it stands still.
        const place=()=>p.evaluate(async()=>{const e=document.activeElement;let was=-1,same=0;
          while (same<10) {same=e.scrollLeft===was?same+1:0;was=e.scrollLeft;await new Promise(r=>requestAnimationFrame(r));}
          return was;});
        for (const key of ['Shift+Tab','Tab']) {
          if (key==='Tab') await p.locator('#drawer [data-fold=values] summary').focus();
          await p.keyboard.press(key);
          assert.deepEqual(await wide(),['rd-wrap',true],view+': '+key+' reaches the table below the contacts');
          const from=await place();
          await p.keyboard.press('ArrowRight');
          assert.ok(await place()>from,view+': '+key+': the arrow key scrolls the table');
        }
        await p.keyboard.press('Tab');
        assert.equal(await at(),first,view+': from the last table back to the first control');
        const back=await walk('Shift+Tab',first);
        assert.deepEqual([first].concat(back.slice(0,-1).reverse()),forward,view+': Shift+Tab: '+back);
        await walk('Tab','emailsel');await p.keyboard.press('Escape');
        assert.equal(await p.locator('#drawer').isVisible(),false);
        assert.deepEqual(await p.evaluate(()=>[document.activeElement.className,document.activeElement.closest('.rec').dataset.recordId]),['details-btn',id],view);
      }
    });

    await scenario("Full Details: hidden text in the reviews table never scrolls the title and Close away, in Building Code and Historic", async p=>{
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.setViewportSize({width:960,height:540});
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      for (const view of ['plan','hist']) {
        await p.locator('input[name=rt][value='+view+']').locator('..').click();
        await p.waitForFunction(v=>document.querySelector('input[name=rt][value='+v+']').checked&&document.querySelector('.rec:not(.hidden) .cbtn'),view);
        await p.locator('.rec:not(.hidden)').filter({has:p.locator('.cbtn')}).first().locator('.details-btn').click();
        // This low the whole window scrolls; the title and Close stick to its top.
        const r=await p.evaluate(()=>{const d=document.getElementById('drawer'),b=document.getElementById('drawerBody'),out=[];
          b.querySelectorAll('details').forEach(f=>{f.open=true;});
          const at=()=>['drawerTitle','drawerClose'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return Math.round(r.top-d.getBoundingClientRect().top)+','+Math.round(r.left);}).join(' ');
          const home=at();
          b.querySelectorAll('*').forEach(e=>{e.scrollIntoView({block:'start'});
            if (at()!==home||d.scrollLeft) out.push(e.tagName+'.'+e.className+' '+at()+' not '+home);});
          return {out,hidden:b.querySelectorAll('.rd-wrap .visually-hidden').length,scrolls:d.scrollHeight>d.clientHeight};});
        assert.ok(r.hidden&&r.scrolls,view+': hidden text in a window that scrolls');
        assert.deepEqual(r.out,[],view+': the title or Close moved');
        await p.keyboard.press('Escape');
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
        for (const button of await p.locator('#moreMenu .density-opt, #moreMenu button').all()) {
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
        contacts += '<Details RecordID="' + id + '" Kind="application" ContactType="Application Contact" Email="test@example.com" Name="Pat Example" SortOrder="4"/>';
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
        await p.locator('#clear').focus(); await p.keyboard.press('Enter'); await count(p, 30);
        assert.equal(await p.evaluate(() => document.activeElement.id), 'clear', label + ': focus after Reset');
        assert.equal(await p.locator('#q').inputValue(), '');
        // A record reached by keyboard further down is not under the sticky
        // controls, and focus returns to it when Full Details closes.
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
        assert.equal(await p.evaluate(() => document.activeElement.closest('.rec') && document.activeElement.closest('.rec').getAttribute('data-record-id')), 'ISD-2099-0512', label + ': focus after Full Details');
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

    await scenario("the drawer's Copy Address button keeps its label after copying", async p => {
      await p.goto(origin); await count(p, 4);
      await (await openDetails(p.locator('.rec:not(.hidden)').first())).click();
      const btn = p.locator('#drawer button.addr');
      // Said once the clipboard has answered, no longer in the click itself (TRIAL-78-O).
      await btn.click(); await p.waitForFunction(() => document.querySelector('#drawer button.addr').textContent === 'Copied!', null, {timeout: 3000});
      await p.waitForFunction(() => document.querySelector('#drawer button.addr').textContent === 'Copy Address', null, {timeout: 3000});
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

    await scenario("card line and Full Details: this view's task only; Full Details opens the window with every review (6.20)", async p => {
      await p.goto(origin); await count(p, 4);
      const rec = p.locator('#list .rec[data-hasplan="1"][data-haszon="1"]:not(.hidden)').first();
      const id = await rec.getAttribute('data-record-id');
      // The card: one line for this view's task, no repeated labels, no task name, no status date.
      assert.equal(await rec.locator('.track:visible').count(), 1);
      assert.equal(await rec.locator('.track:visible .trk-h').count(), 0);
      assert.equal(await rec.locator('.track:visible .st-pill').count(), 1);
      assert.doesNotMatch(await rec.locator('.track:visible .trk-r').evaluate(el => {
        const c = el.cloneNode(true); c.querySelectorAll('.visually-hidden').forEach(h => h.remove()); return c.textContent;
      }), /Assigned To:|Status:|Status Date|Waiting To Be Assigned/);
      // Full Details opens the window directly (6.20), with this view's review first and the other in the table.
      const btn = rec.locator('.details-btn');
      await btn.click();
      assert.equal(await p.locator('#drawer').isVisible(), true);
      assert.equal(await btn.getAttribute('aria-expanded'), 'true');
      assert.equal(await rec.locator('.rec-details').count(), 0);           // no panel in the card any more
      assert.equal(await p.locator('#drawerBody .drawer-btn').count(), 0);  // and no second button
      assert.match(await p.locator('#drawerTitle').innerText(), new RegExp(id));
      assert.equal(await p.locator('#drawerBody .dr-decision dt').first().innerText(), 'Building Code Review');
      assert.deepEqual(await p.locator('#drawerBody tr[data-track] th').allInnerTexts(), ['Zoning Review']);
      assert.equal(await p.locator('#drawerBody .dr-work .rd-table thead th').allInnerTexts().then(h => h.join('|')),
        'Review|Status|Assigned To|Department|Status Date|Age|Latest Comment');
      // Escape comes back to Full Details.
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('details-btn'));
      assert.equal(await btn.getAttribute('aria-expanded'), 'false');
      // Another view marks its own review.
      await p.locator('input[name=rt][value=zon]').locator('..').click(); await count(p, 3);
      const zrec = p.locator('#list .rec[data-record-id="' + id + '"]');
      if (await zrec.isVisible()) {
        await zrec.locator('.details-btn').click();
        assert.equal(await p.locator('#drawerBody .dr-decision dt').first().innerText(), 'Zoning Review');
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

    await scenario("contact panels: opening one row's closes any other, in both orders, by mouse and keyboard, and a refresh keeps the open one", async p => {
      // Two panels could be open at once: the lower row's covered the upper
      // one's, and a panel does not name its permit.
      await p.setViewportSize({width:1920,height:1080});
      let hold=null;
      await p.route('**/ssrs.xml',async r=>{await hold;return r.fulfill({contentType:'application/xml',body:xml});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const ids=await p.locator('.rec:not(.hidden)').filter({has:p.locator('.cbtn')}).evaluateAll(els=>els.map(e=>e.dataset.recordId));
      assert.ok(ids.length>=2,'two rows with contacts: '+ids);
      const btn=id=>p.locator('.rec[data-record-id="'+id+'"] .cbtn'),box=id=>p.locator('.rec[data-record-id="'+id+'"] .cpanel');
      // The rows whose panel shows, and those whose button says so.
      const open=()=>p.evaluate(()=>['.cbubble > .cpanel:not(.hidden)','.cbtn[aria-expanded="true"]'].map(s=>
        [...document.querySelectorAll('#list '+s)].map(e=>e.closest('.rec').dataset.recordId)));
      const only=async (id,where)=>assert.deepEqual(await open(),id?[[id],[id]]:[[],[]],where);
      const focused=()=>p.evaluate(()=>{const e=document.activeElement;return [e.className,(e.closest('.rec')||{dataset:{}}).dataset.recordId||''];});
      const mouse=async id=>btn(id).click(),key=k=>async id=>{await btn(id).focus();await p.keyboard.press(k);};
      const ways=[['mouse',mouse],['Enter',key('Enter')],['Space',key('Space')]];
      for (const [upper,lower] of [[ids[0],ids[1]],[ids[1],ids[0]]]) for (const [name,press] of ways) {
        const where=name+', '+upper+' then '+lower;
        // By script where a panel lies over the other row's button, as it
        // does over the next row; the keyboard reaches it either way.
        await press(upper);await only(upper,where);
        if (name==='mouse') await btn(lower).evaluate(e=>e.click());else await press(lower);
        await only(lower,where);
        // Opening moves focus into the panel, as before.
        assert.deepEqual(await p.evaluate(()=>{const e=document.activeElement;return [!!e.closest('.cpanel'),e.closest('.rec').dataset.recordId];}),[true,lower],where+' focus');
        // Nothing of the first covers the second: its heading can be clicked.
        assert.equal(await box(lower).evaluate(e=>{const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+30,r.y+15);return e.contains(h);}),true,where);
        // The same button closes its own panel, and Escape returns to it.
        await press(lower);await only(null,where+' closed');
        await press(lower);await box(lower).locator('.tmpl-toggle').focus();await p.keyboard.press('Escape');
        await only(null,where+' Escape');assert.deepEqual(await focused(),['cbtn',lower],where+' Escape focus');
      }
      // Ticks and the chosen template survive being closed by another panel.
      const [a,b]=ids;
      await mouse(a);await box(a).locator('.pick').first().check();assert.equal(await box(a).locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');
      await btn(b).focus();await p.keyboard.press('Enter');await only(b,'b replaces a');
      assert.equal(await box(b).locator('.pick:checked:not([data-auto])').count(),0,'manual choices never follow to a different panel');
      await btn(a).focus();await p.keyboard.press('Enter');await only(a,'a again');
      assert.equal(await box(a).locator('.pick').first().isChecked(),true);
      assert.equal(await box(a).locator('.tmpl-body').evaluate(e=>e.classList.contains('open')),true);
      // A click inside the panel leaves it; one outside closes it, as before.
      await box(a).locator('.csection').first().click();await only(a,'inside');
      await p.locator('#countbar').click();await only(null,'outside');
      // A refresh that arrives under an open panel keeps that one, with its ticks.
      let release;hold=new Promise(ok=>{release=ok;});
      await p.locator('#refreshBtn').click();await mouse(b);await btn(a).evaluate(e=>e.click());
      release();hold=null;await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await only(a,'after a refresh');assert.equal(await box(a).locator('.pick').first().isChecked(),true);
    });

    await scenario("contact panels: a panel left open in a row the search took out of a long Issued list closes when another opens", async p => {
      // 5,100 permits: a row the search does not match leaves the page (7.33)
      // and comes back as it was.
      const rows=(name,row)=>{const text=fs.readFileSync(path.join(root,'tests/fixtures',name),'utf8'),at=text.indexOf('<Details ');
        return text.slice(0,at)+Array.from({length:5100},(_,i)=>row('ISD-2099-'+String(10000+i),i)).join('\n')+'\n</Details_Collection>'+text.split('</Details_Collection>')[1];};
      const serve=(name,schema,body)=>p.route('**/db/'+name+'.xml',r=>r.fulfill({contentType:'application/xml',
        headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':schema},body}));
      await serve('issued','3',rows('issued_report.xml',id=>'<Details RecordID="'+id+'" IssuedDate="2026-11-02T00:00:00" Status="Issued" RecordGroup="Permitting" RecordType="Building" RecordSubType="Residential" RecordCategory="Alteration" />'));
      await serve('issued_contacts','1',rows('issued_contacts.xml',(id,i)=>'<Details RecordID="'+id+'" Kind="contact" ContactType="Owner" Name="Pat Example '+i+'" Phone="608-555-0100" Email="p'+i+'@example.com" SortOrder="3" />'));
      await p.clock.setFixedTime(new Date(2026,10,20,10,0,0));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled&&document.querySelectorAll('.rec:not(.hidden) .cbtn').length>0);
      const rec=id=>p.locator('.rec[data-record-id="'+id+'"]');
      const shown=()=>p.evaluate(()=>[...document.querySelectorAll('.cbubble > .cpanel:not(.hidden)')].map(e=>e.closest('.rec').dataset.recordId));
      const search=async (text,first,n)=>{await p.locator('#q').focus();await p.keyboard.press('Control+A');await p.keyboard.type(text);
        await rec(first).locator('.cbtn').waitFor();await count(p,n);};
      const [a,b]=['ISD-2099-10000','ISD-2099-10001'];
      await search(a,a,1);await rec(a).locator('.cbtn').focus();await p.keyboard.press('Enter');
      await rec(a).locator('.pick').check();assert.deepEqual(await shown(),[a]);
      await search(b,b,1);assert.equal(await rec(a).count(),0,'the first row left the page');
      await rec(b).locator('.cbtn').focus();await p.keyboard.press('Enter');
      await search('ISD-2099-1000',a,10);
      assert.deepEqual(await shown(),[b]);
      assert.equal(await rec(a).locator('.cbtn').getAttribute('aria-expanded'),'false');
      await rec(a).locator('.cbtn').focus();await p.keyboard.press('Enter');
      assert.deepEqual(await shown(),[a]);assert.equal(await rec(a).locator('.pick').isChecked(),true);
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
      await p.locator('#metricsBtn').click();
      const drill = p.locator('.m-drill[data-rev="Pat Reviewer"][data-bucket="ours"]');
      await drill.focus(); await p.keyboard.press('Enter');
      assert.equal(await p.evaluate(() => document.activeElement.id), 'mDrill');
      await p.keyboard.press('Escape');
      assert.equal(await drill.evaluate(el => el === document.activeElement), true);
    });

    await scenario("Refresh Data stays at hand while the list scrolls (7.81)", async p => {
      const many = Array.from({length: 60}, (_, i) => '<Details RECORD_ID="BLDNRC-2099-009' + String(i).padStart(2, "0") + '" ADDR_LINE="' + i + ' EXAMPLE ST" DESCRIPTION="Synthetic ' + i +
        '" Intake_STATUS_DATE="2026-01-05T00:00:00" ACTIVE_WORKFLOW="Building Code Review" PlanReview_STATUS="Assigned for Review" PlanReview_STATUS_DATE="2026-01-06T00:00:00" />').join("");
      const body = xml.replace(/(<Details [\s\S]*?)(?=<Details )/, m => many + m);
      let reads = 0, hold = null;
      await p.route("**/ssrs.xml*", async route => { reads++; if (hold) await hold; await route.fulfill({contentType: "application/xml", body}); });
      const idle = () => p.waitForFunction(() => !document.getElementById("refreshBtn").disabled);
      const pin = p.locator("#refreshPin"), shown = () => pin.isVisible();
      let btn;
      const past = on => p.waitForFunction(v => document.documentElement.hasAttribute("data-past-header") === v, on);
      for (const [width, height] of [[1920, 1080], [1536, 864], [1366, 768], [1280, 800], [700, 900], [1100, 800], [820, 1100], [390, 844], [844, 390], [1366, 500]]) {
        await p.setViewportSize({width, height});
        await p.goto(origin); await idle(); await past(false);
        const where = width + "x" + height;
        assert.equal(await shown(), false, where + ": one Refresh Data at the top");
        if(width>=700 && height>560) { await openFilters(p); await p.waitForSelector("#moreFilterArea:visible"); }
        if(width>=700 && height>560)assert.ok((await p.locator("#refreshBtn").boundingBox()).y>=0);
        const floating=width<=640||height<=560;
        btn=floating?pin:p.locator('#refreshBtn');
        await p.evaluate(() => window.scrollTo(0, 1800)); await past(floating);
        assert.equal(await shown(), floating, where + ": and one further down");
        const box = await btn.boundingBox();
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height && box.height >= 34, where + " " + JSON.stringify(box));
        await noSidewaysScroll(p, "refresh button at " + where);
        // At the very end the last row is clear of it.
        await p.evaluate(() => window.scrollTo(0, 1e6));
        const last = await p.evaluate(() => [...document.querySelectorAll(".rec:not(.hidden)")].pop().getBoundingClientRect().bottom);
        assert.ok(floating ? last <= (await btn.boundingBox()).y : last > (await btn.boundingBox()).y, where + ": the last row is not covered");
        await p.evaluate(() => window.scrollTo(0, 1800));
        await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        // One press reads once, says so, ignores a second press, and leaves the reader where they were.
        const top = await p.evaluate(() => scrollY), before = reads;
        let release; hold = new Promise(r => { release = r; });
        await btn.evaluate(el=>el.focus({preventScroll:true})); await p.keyboard.press("Enter");
        await p.waitForFunction(() => document.getElementById("refreshBtn").disabled);
        assert.equal(await pin.getAttribute("aria-disabled"), "true");
        await p.keyboard.press("Enter");
        release(); hold = null; await idle();
        assert.equal(reads, before + 1, where + ": one read");
        assert.equal(await pin.getAttribute("aria-disabled"), "false");
        assert.match(await btn.innerText(), /Refresh Data/);
        assert.ok(await btn.evaluate(el => el === document.activeElement), where + ": the button keeps the focus");
        assert.ok(Math.abs(await p.evaluate(() => scrollY) - top) < 60, where + ": the list stays in place " + top + " to " + await p.evaluate(()=>scrollY));
        // Back at the top it is gone, and the focus is on the header's own button.
        await p.evaluate(() => window.scrollTo(0, 0)); await past(false);
        assert.equal(await shown(), false, where);
        assert.equal(await p.evaluate(() => document.activeElement.id), "refreshBtn", where);
      }
      btn = pin;
      await p.setViewportSize({width: 1440, height: 500});
      // A refresh that fails is said on the button: the notice above the list is out of sight.
      const warn = p.locator("#refreshPinWarn");
      await p.evaluate(() => window.scrollTo(0, 1800)); await past(true);
      assert.equal(await warn.isVisible(), false);
      await p.unroute("**/ssrs.xml*"); await p.route("**/ssrs.xml*", r => r.fulfill({status: 503, body: "down"}));
      await btn.click(); await idle(); await warn.waitFor({state: "visible"});
      assert.match(await btn.innerText(), /Refresh Data\s+\S+ Some Data Was Not Refreshed/);
      // Scrolled to the top while it runs, the focus waits for the header's button.
      let go; const held = new Promise(r => { go = r; });
      await p.unroute("**/ssrs.xml*"); await p.route("**/ssrs.xml*", async r => { await held; await r.fulfill({contentType: "application/xml", body}); });
      await btn.evaluate(el=>el.focus({preventScroll:true})); await p.keyboard.press("Enter");
      await p.evaluate(() => window.scrollTo(0, 0)); await past(false); go(); await idle();
      assert.equal(await p.evaluate(() => document.activeElement.id), "refreshBtn", "focus after a scroll mid-refresh");
      // Pressed at the top and scrolled down before it ends: the page stays, and the focus is on the button in sight.
      await p.unroute("**/ssrs.xml*"); let end; const wait = new Promise(r => { end = r; });
      await p.route("**/ssrs.xml*", async r => { await wait; await r.fulfill({status: 503, body: "down"}); });
      await p.locator("#refreshBtn").focus(); await p.keyboard.press("Enter");
      await p.evaluate(() => window.scrollTo(0, 1800)); await past(true); end(); await idle();
      assert.ok(await p.evaluate(() => scrollY) > 1500, "the page stays when a refresh ends");
      assert.equal(await p.evaluate(() => document.activeElement.id), "refreshPin");
      // The longest label fits the narrowest phone.
      await warn.waitFor({state: "visible"}); await p.setViewportSize({width: 320, height: 800});
      const small = await btn.boundingBox();
      assert.ok(small.x >= 0 && small.x + small.width <= 320, JSON.stringify(small));
      await p.setViewportSize({width: 1440, height: 900});
      await p.unroute("**/ssrs.xml*"); await p.route("**/ssrs.xml*", r => r.fulfill({contentType: "application/xml", body}));
      await p.evaluate(() => window.scrollTo(0, 0)); await past(false); await p.locator("#refreshBtn").click(); await idle();
      await p.evaluate(() => window.scrollTo(0, 1800)); await past(false);
      await warn.waitFor({state: "hidden"});
      await p.locator('input[name=section][value=lu], #sectionSwitch input[value=lu]').first().locator("..").click();
      await p.evaluate(() => { document.querySelector("main").style.minHeight = "3000px"; window.scrollTo(0, 1200); });
      await past(false);
      assert.equal(await shown(), false, "Site Plan uses the sticky button");
      assert.ok((await p.locator("#refreshBtn").boundingBox()).y >= 0);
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
      for (const [width, height] of [[390, 844], [820, 1100], [1440, 900], [844, 390], [1366, 500]]) {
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
      assert.match(health, /1 permit with no review status in the report/);
      assert.match(health, /1 inactive-only permit excluded from the review lists \(H-3\)/);
      assert.match(health, /no review status in the report \(H-2\)/);
      // Historic has not answered here: what may be missing work is said all the same,
      // and only the finished permit waits (review of 7.59).
      assert.match(await p.locator('#dataWarn').innerText(), /1 with no review status$/);
      assert.match(await p.locator('#dataWarn').getAttribute('class'), /is-warn/);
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

    // User test, December 2026: "transition:all" animated the ring in from 0px,
    // a third of a second after Tab reached the button.
    await scenario("the focus ring is there at once on every control Tab reaches", async p => {
      await p.goto(origin); await count(p, 4); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('#moreFilters').click();
      const seen = new Set();
      for (let i = 0; i < 90 && !seen.has('cbtn'); i++) {
        await p.keyboard.press('Tab');
        const at = await p.evaluate(() => { const e = document.activeElement, on = e.matches('input[type=radio], input[type=checkbox]') && e.nextElementSibling || e;
          const c = getComputedStyle(on), moving = /[1-9]/.test(c.transitionDuration) ? c.transitionProperty : '', o = getComputedStyle(e);
          return {what: e.className || e.id, moving, ring: parseFloat(o.outlineWidth), own: on === e}; });
        assert.doesNotMatch(at.moving, /\ball\b|outline/, JSON.stringify(at));
        if (at.own && /cbtn|fb-clear/.test(at.what)) assert.ok(at.ring >= 3, JSON.stringify(at));
        at.what.split(' ').forEach(c => seen.add(c));
      }
      assert.ok(seen.has('cbtn') && seen.has('fb-clear'), [...seen].join());
    });

    // User test, December 2026: one failed refresh was said three times.
    await scenario("one outage is one notice, which names what else failed", async p => {
      const live = body => r => r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body});
      const down = r => r.fulfill({status: 503, body: 'synthetic outage'});
      await p.route('**/ssrs.xml', live(xml)); await p.route('**/db/tasks.xml', live(tasksXml));
      await p.route('**/db/issuance.xml', live('<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Details_Collection></Details_Collection></Report>'));
      await p.goto(origin); await count(p, 4); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.route('**/ssrs.xml', down); await p.route('**/db/tasks.xml', down);
      await p.locator('#refreshBtn').click(); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      const banner = p.locator('#sourceBanner .src-msg');
      assert.match(await banner.innerText(), /Active Workflow report could not be refreshed.*Also failed, used by other views: .*Assignments/s);
      assert.equal(await p.locator('#viewIncomplete').isVisible(), false);
      assert.equal(await p.locator('.src-badge:visible').count(), 0);
      // Sign/Letter reads both: each is still named once.
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      const text = await banner.innerText();
      assert.equal(text.split('Assignments').length - 1, 1, text); assert.equal(text.split('Active Workflow').length - 1, 1, text);
      assert.match(text, /Check zoning letters in Accela/);
      // My Work names the failed reports; the rest is one click away.
      await p.locator('#workCenterBtn').click();
      const work = p.locator('#workFreshness');
      assert.match(await work.innerText(), /Refresh failed: Active Workflow, Assignments\..*Missing data is not evidence of completion/s);
      assert.doesNotMatch(await work.innerText(), /Not loaded yet/);
      await work.locator('summary').click(); assert.match(await work.innerText(), /Not loaded yet/);
      // The way back to one good list.
      await p.route('**/ssrs.xml', live(xml)); await p.route('**/db/tasks.xml', live(tasksXml));
      await p.locator('#sourceBanner [data-act=retry]').click(); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
    });

    await scenario("6.21 simpler screen: quiet source chips, display menu, no empty contact button", async p => {
      const live = body => r => r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body});
      await p.route('**/ssrs.xml', live(xml)); await p.route('**/db/tasks.xml', live(tasksXml));
      await p.goto(origin); await count(p, 4); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // A live, current source has no chip on screen; its facts stay in the
      // page (hidden) and in Support Details.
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
      await p.locator('#moreMenuBtn').click();
      assert.equal(await p.locator('#moreMenuBtn').getAttribute('aria-expanded'), 'true');
      await p.locator('#themeToggle').click();
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#moreMenu').isVisible(), false);
      assert.equal(await p.evaluate(() => document.activeElement.id), 'moreMenuBtn');
      await p.locator('#moreMenuBtn').click(); await p.locator('h1').click();
      assert.equal(await p.locator('#moreMenu').isVisible(), false);           // a click elsewhere closes it
      // Load XML Reports and the server version live in Support Details.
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
      assert.ok(labels.some(t => /^No Start Date/.test(t)), labels.join("|"));      // TEST-2026-0004 has no date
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
      assert.match(await p.locator('#drawerBody').innerText(), /Waiting On\s+Other review\s+Under Review\n/);
      // Nearly the whole width, as tall as the permit needs (never past the window);
      // the dashboard behind is dimmed, inert and does not scroll.
      const box = await p.locator('#drawer').boundingBox();
      assert.ok(box.width >= 1280 * 0.94 && box.y >= 0 && box.y + box.height <= 900, JSON.stringify(box));
      assert.equal(await p.locator('#drawerBackdrop').isVisible(), true);
      assert.equal(await p.locator('main').evaluate(el => el.inert), true);
      assert.equal(await p.evaluate(() => getComputedStyle(document.body).overflow), 'hidden');
      // This view's review leads, the other open one is in the table (FD1), contacts to its right; no Clock line.
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#drawer dl[data-track], #drawer tr[data-track]')].map(e => e.tagName + ' ' + e.dataset.track)), ['DL plan', 'TR zon']);
      const table = await p.locator('#drawer .dr-work .rd-table').boundingBox();
      const side = await p.locator('#drawer .dr-side').boundingBox();
      assert.ok(side.x >= table.x + table.width - 1, "contacts column is to the right");
      assert.ok(await p.locator('#drawer .dr-work .rd-wrap').evaluate(el => el.scrollWidth <= el.clientWidth + 1), "the table fits without sideways scrolling");
      assert.doesNotMatch(await p.locator('#drawerBody').innerText(), /Clock|Counts from/);
      // Tab stays inside.
      for (let i = 0; i < 12; i++) {
        await p.keyboard.press('Tab');
        assert.equal(await p.evaluate(() => !!document.activeElement.closest('#drawer')), true);
      }
      // Copy and email work inside it, with the row's own rules.
      await p.locator('#drawer .pid-copy').click();
      assert.deepEqual(await p.evaluate(() => window.__clip), ['TEST-2026-0004']);
      const drafts = await catchDrafts(p);
      await p.locator('#drawer .pick').first().check();
      await p.locator('#drawer .emailsel').click();
      await p.waitForFunction(() => /Permit-draft/.test((document.querySelector('#drawer .email-note') || {}).textContent));
      assert.deepEqual(drafts.map(d => d[1].to), [['jo@example.com']]);
      assert.equal(await p.locator('#drawer .emailsel').evaluate(el => el === document.activeElement), true);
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
      const label = await p.locator('#drawer .rd-table td[data-label="Status Date"]').first().evaluate(el => getComputedStyle(el, '::before').content);
      assert.equal(label, '"Status Date: "');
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
      // This small, the window itself scrolls under the number and Close.
      await p.locator('#drawer').evaluate(el => { el.scrollTop = el.scrollHeight; });
      assert.ok(await p.locator('#drawer').evaluate(el => el.scrollTop > 0));
      await p.keyboard.press('Escape');
      await (await openDetails(p.locator('.rec[data-record-id="TEST-2026-0004"]'))).click();
      assert.deepEqual(await p.evaluate(() => ['drawer','drawerBody'].map(id => document.getElementById(id).scrollTop)),[0,0]);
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
          const ring=luminance(rgba(getComputedStyle(focus).outlineColor)),surface=luminance(background(focus.parentElement));
          const focusRatio=(Math.max(ring,surface)+.05)/(Math.min(ring,surface)+.05);
          if (focusRatio<3) throw new Error('Refresh focus ring contrast: '+focusRatio);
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
      // One row per task (6.20); every table, the folded ones too, fits at every width (rows stack on narrow screens).
      assert.equal(await p.locator('#drawer tr[data-track]').count(),4);
      await p.evaluate(()=>document.querySelectorAll('#drawer details').forEach(d=>{d.open=true;}));
      for(const width of [1440,1024,390]){
        await p.setViewportSize({width,height:844});
        await p.waitForFunction(()=>{const w=[...document.querySelectorAll('#drawer .rd-wrap')];return w.length>1&&w.every(x=>x.scrollWidth<=x.clientWidth+1);});
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      }
    });

    await scenario("6.57: Report A Problem shows the whole report, runs the checks and opens a draft without record data", async p => {
      await captureMail(p, "record");
      let header = null;
      await p.route("**/support.json", r => r.fulfill({contentType:"application/json", body:JSON.stringify({version:"6.57", support_email:"maintainer@example.com"})}));
      await p.route("**/diagnostics.json", r => { header = r.request().headers()["x-permit-dashboard"];
        r.fulfill({contentType:"application/json", body:JSON.stringify({schema_version:1, result:"fail",
          checks:[{check:"ssrs", status:"fail", message:"Ask the report administrator for access."}]})}); });
      await p.goto(origin); await count(p, 4);
      await p.locator('#supportDetails > summary').click();
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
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

    await scenario("SUP1: Report A Problem survives a hung, malformed or busy check, retries and close/reopen", async p => {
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
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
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
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
      assert.equal(await p.locator('#problemChecksBtn').isDisabled(), false);
      assert.equal(await status(), '');
      if (held) await held.fulfill({contentType:"application/json", body:JSON.stringify({...good, result:'pass', checks:[]})}).catch(() => {});
      await p.waitForTimeout(200);
      assert.equal(await status(), '');
      assert.match(await preview(), /- ssrs: fail \[primary\]/);
    });
    // 6.94: the report asks the right questions and carries what the person
    // had chosen and done, with names and searches only by consent.
    await scenario("6.94: Report A Problem carries the selections, the trail, the open permit and the server's warnings", async p => {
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
      // Full Details is modal: it is closed before the header can be used,
      // and the permit last opened there is still offered.
      await p.keyboard.press('Escape');
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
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
        'Permit or record: TEST-2026-0002', 'Search: \u201cTEST-2026-0002\u201d', 'Shown: 1 of ', 'Full Details window: not open',
        'Incomplete information:', 'local (UTC', 'Running in: the desktop app', 'server running 1 h 15 min', 'Site Plan database',
        'Display: theme', 'Recent actions (oldest first', 'changed #q', 'clicked permit row: Full Details', 'now in Building Code Review',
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
      assert.doesNotMatch(text, /Full Details for/);
      await p.keyboard.press('Escape');
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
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
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
      await p.waitForTimeout(150);
      assert.equal(asked, 0);
      await p.keyboard.press('Escape');
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      await p.waitForFunction(() => /Historic report could not be loaded/.test(document.getElementById('sourceBanner').textContent));
      await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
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

    await require('../manual/smoke.cjs')(scenario, origin);
    // Full Details against its written inventory (tests/fixtures/details_inventory.json).
    await require("../details_inventory.cjs")(scenario, origin);
};
