// Browser scenarios: Issuance, Issued Permits and Online Permits (intake).
// Run just these with: node tools/browser_smoke.cjs issuance
"use strict";
const {catchDrafts, wcagProblems, settled, VIEW_REPORTS, captureMail, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    // 7.73 (D-106): the cards and choices, the numbers and rows, the email,
    // the copied table, Full Details, a saved view and a failed answer.
    await scenario("Sign/Letter at issuance: listed from the live answer, with its own sub-filters", async p=>{
      const S=n=>'ZONSGN-2099-0070'+n;
      const row=(n,extra)=>'<Details '+Object.entries(Object.assign({RecordID:S(n),ProcessId:1,StepId:7,Task:'Issuance',Status:'In Progress',StatusDate:'2026-12-01T00:00:00',
        RecordGroup:'Permitting',RecordType:'Zoning',Active:'Y',Complete:'N',Address:n+' EXAMPLE ST',Description:'Wall sign '+n,Balance:'0.00',FeeItems:1,FeeNew:0,FeeNewAmount:0,Holds:0,
        OtherOpenCount:0,BuildingCount:0, ProfCount:1,ZoningStatus:'Approved',ZoningStatusDate:'2026-11-30T00:00:00',ZoningActionBy:'Sign Reviewer',ApplicantName:'Pat Example',
        ApplicantEmail:'pat'+n+'@example.com'},extra)).map(([k,v])=>k+'="'+v+'"').join(' ')+' />';
      let fail=false;
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row(1)+row(2,{Balance:'25.00'})+row(3,{Balance:'310.50'})+row(4,{Holds:1})+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>fail?r.fulfill({status:503,body:'Synthetic outage'}):
        r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'7'},body}));
      const shown=async()=>(await p.locator('.rec[data-record-id^="ZONSGN-2099"]:not(.hidden)').evaluateAll(a=>a.map(x=>x.dataset.recordId.slice(-1)))).sort().join('');
      const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const card=name=>p.locator('#cardsArea .card',{hasText:name}), chip=name=>p.locator('#subChips .subchip',{hasText:name});
      await p.goto(origin);await idle();
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      await p.waitForFunction(()=>document.querySelectorAll('.rec[data-record-id^="ZONSGN"]:not(.hidden)').length===4);
      const cards=await p.locator('#cardsArea').innerText();
      assert.match(cards,/4\s+At Permit Issuance/);assert.doesNotMatch(cards,/Building Review Due|Review Done/);
      // 7.77: the Show row holds what the selected card splits into, under the cards.
      const chips=async()=>(await p.locator('#subChips .subchip:not(.hidden)').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim());
      const all=['1 Ready To Issue','2 Balance Due','1 Needs Verification'];
      assert.equal(await p.locator('#subChips').isVisible(),false,'no card, no choices');
      await card('Needs Review').click();assert.deepEqual(await chips(),['1 Assigned For Initial Review','0 Revision Received']);
      await card('Needs Review').click();assert.equal(await p.locator('#subChips').isVisible(),false);
      await card('At Permit Issuance').click();assert.deepEqual(await chips(),all);
      const [row1,row2]=[await p.locator('#subChips').boundingBox(),await p.locator('#cardsArea').boundingBox()];
      assert.ok(row2.y+row2.height<=row1.y,'Show is under the cards');
      assert.match(await p.locator('#subChips').innerText(),/^Show/);
      const cardsOn=()=>p.locator('.f-cat:checked').evaluateAll(a=>a.map(e=>e.value));
      // Letting a choice go leaves the card selected.
      await chip('Ready To Issue').click();assert.equal(await shown(),'1');assert.equal((await cardsOn()).length,1);
      await chip('Balance Due').click();assert.equal(await shown(),'123');
      await chip('Ready To Issue').click();assert.equal((await cardsOn()).length,1);
      await chip('Balance Due').click();assert.equal((await cardsOn()).length,1);assert.equal(await shown(),'1234');
      // Letting the card go lets go of its choices.
      await chip('Balance Due').click();await card('At Permit Issuance').click();
      assert.equal(await p.locator('.f-needsub:checked').count(),0);assert.equal(await shown(),'1234');
      // Removing the choice under Active Filters does the same.
      await card('At Permit Issuance').click();await chip('Needs Verification').click();assert.equal(await shown(),'4');
      // What to verify is the status's hover text, not a line on the row.
      const held=p.locator('.rec[data-record-id="'+S(4)+'"]');
      assert.doesNotMatch(await held.innerText(),/hold or lock/i);
      assert.match(await held.locator('.st-check:visible').getAttribute('title'),/1 hold or lock applied/);
      assert.equal(await p.locator("#activeFilterChips [data-kind=needsub]").count(),0);await chip("Needs Verification").click();assert.equal((await cardsOn()).length,1);
      // Two cards: the choices of both.
      await card('Needs Review').click();assert.equal((await chips()).length,5);await card('Needs Review').click();
      assert.deepEqual(await chips(),all);
      await chip('Balance Due').click();assert.equal(await shown(),'23');
      // Also after a refresh, which draws the cards again.
      await p.locator('#refreshBtn').click();await idle();assert.equal(await shown(),'23');
      assert.match(await p.locator("#subChips label:has(:checked)").innerText(),/Balance Due/);
      assert.match(await p.locator('.rec[data-record-id="'+S(2)+'"]').innerText(),/Balance Due\s+\$25\b/);
      // The other card's choices never narrow this one.
      await card('Needs Review').click();assert.equal(await shown(),'23');
      await card('Needs Review').click();
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.copied=await (await items[0].getType('text/plain')).text();}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>window.copied);
      const copied=await p.evaluate(()=>window.copied);
      assert.match(copied,/00702/);assert.match(copied,/00703/);assert.doesNotMatch(copied,/0070[14]/);
      // The sign permits' own message, only where a balance is due.
      const offered=async n=>{const r=p.locator('.rec[data-record-id="'+S(n)+'"]');await r.locator('.cbtn').click();
        await p.waitForFunction(id=>document.querySelector('.rec[data-record-id="'+id+'"] .tmpl-body label'),S(n));
        return r.locator('.tmpl-body label').allTextContents();};
      assert.ok((await offered(2)).some(t=>/Sign Permit Balance Due/.test(t)));
      await p.keyboard.press('Escape');
      await p.locator('.rec[data-record-id="'+S(3)+'"] .details-btn').click();
      const details=await p.locator('#drawer').innerText();
      assert.match(details,/Zoning Review[\s\S]*Approved/);assert.match(details,/310\.50/);
      await p.locator('#drawerClose').click();
      // Saved for the next opening; another view has no such choices.
      await openDisplay(p);await p.locator('#saveFiltersBtn').click();
      await p.reload();await idle();
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden)').length===2);assert.equal(await shown(),'23');
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await p.waitForFunction(()=>document.querySelector('input[name=rt][value=plan]').checked);
      assert.equal(await p.locator('.f-needsub:checked').count(),0);
      // A failed answer: the copy stays and says so; nothing is claimed ready.
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      fail=true;await p.locator('#refreshBtn').click();await idle();
      if (await p.locator('#clearFilters').isVisible()) await p.locator('#clearFilters').click();
      await card('At Permit Issuance').click();assert.equal(await shown(),'1234');
      assert.deepEqual(await chips(),['– Ready To Issue','– Balance Due','4 Needs Verification']);
      assert.match(await p.locator('#sourceBanner .src-msg').innerText(),/out of date\. Check sign permits at issuance in Accela/);
      assert.equal(await p.locator('#sourceBanner .src-ic').innerText(),'\u26A0');
      // Never loaded: the view says what may be missing, and no zero. Approved
      // and not at Issuance yet: on a card of its own, only while there is one.
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',
        '<Details RECORD_ID="'+S(5)+'" ZoningReview_STATUS="Approved" ZoningReview_STATUS_DATE="2026-12-01T00:00:00" ACTIVE_WORKFLOW="Fee Payment" /></Details_Collection>')}));
      await p.reload();await idle();
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      assert.match(await p.locator('body').innerText(),/Sign permits at issuance may be missing/);
      assert.match(await card('Review Done').innerText(),/^1\s+Review Done$/);
    });

    // 7.74 (D-107): the same choices in Building Code, for permits the main
    // report lists: numbers, rows, a number on its way, and none without data.
    await scenario("Building Code at issuance: the same sub-filters, each with the rows it counts", async p=>{
      const B=n=>'BLDNRC-2099-0080'+n;
      const main=[1,2,3,4,5].map(n=>'<Details RECORD_ID="'+B(n)+'" ADDR_LINE="'+n+' EXAMPLE ST" PlanReview_STATUS="Approved" PlanReview_STATUS_DATE="2026-12-01T00:00:00" ACTIVE_WORKFLOW="Permit Issuance" BALANCE_DUE="'+(n===2?'25':'0')+'" />').join('');
      const row=(n,extra)=>'<Details '+Object.entries(Object.assign({RecordID:B(n),ProcessId:1,StepId:7,Task:'Permit Issuance',Status:'Ready',StatusDate:'2026-12-01T00:00:00',
        RecordGroup:'Permitting',RecordType:'Building',Active:'Y',Complete:'N',Balance:'0.00',FeeItems:1,FeeNew:0,FeeNewAmount:0,Holds:0,OtherOpenCount:0,BuildingCount:0, ProfCount:1},extra)).map(([k,v])=>k+'="'+v+'"').join(' ')+' />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row(1)+row(2,{Balance:'25.00'})+row(3,{Holds:1})+row(4)+row(5,{FeeNew:1,FeeNewAmount:'40'})+'</Details_Collection></Issuance></Report>';
      let hold=null,fail=false;
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',main+'</Details_Collection>')}));
      await p.route('**/db/issuance.xml',async r=>{if(hold)await hold;return fail?r.fulfill({status:503,body:'Synthetic outage'}):
        r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'7'},body});});
      const shown=async()=>(await p.locator('.rec[data-record-id^="BLDNRC-2099-0080"]:not(.hidden)').evaluateAll(a=>a.map(x=>x.dataset.recordId.slice(-1)))).sort().join('');
      const total=()=>p.locator('.rec:not(.hidden)').count(), idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const chips=async()=>(await p.locator('#subChips .subchip:not(.hidden)').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim());
      const number=async name=>+(await chips()).find(t=>t.endsWith(name)).split(' ')[0];
      await p.goto(origin);await idle();
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      const issuance=()=>p.locator('#cardsArea .card',{hasText:'At Permit Issuance'}).click();await issuance();
      assert.deepEqual((await chips()).map(t=>t.replace(/^\S+ /,'')),['Ready To Issue','Balance Due','Needs Verification']);
      for(const [name,want] of [['Ready To Issue','14'],['Balance Due','2'],['Needs Verification','35']]){
        const chip=p.locator('#subChips .subchip',{hasText:name}), n=await number(name);
        await chip.click();assert.equal(await shown(),want,name);assert.equal(await total(),n,name);await chip.click();
      }
      // Zoning has no such card, so no such choices.
      await p.locator('input[name=rt][value=zon]').locator('..').click();
      assert.equal(await p.locator('#subChips .subchip:not(.hidden)',{hasText:'Ready To Issue'}).count(),0);
      // While the issuance answer is on its way: no number for any of them.
      let release;hold=new Promise(r=>{release=r;});
      await p.reload();await p.waitForFunction(()=>document.querySelectorAll('.rec').length>0);
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await issuance();
      assert.deepEqual(await chips(),['\u2026 Ready To Issue','\u2026 Balance Due','\u2026 Needs Verification']);
      fail=true;release();await idle();
      // Failed: nothing is called ready, and a zero is not claimed.
      assert.equal((await chips())[0],'\u2013 Ready To Issue');
      await p.locator('#subChips .subchip',{hasText:'Balance Due'}).click();assert.equal(await shown(),'2');
    });

    await scenario("Issuance: ready only on full evidence, reasons on every other row", async p=>{
      const row=(id,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" AssignedTo="Counter Staff" Address="'+id.slice(-2)+' EXAMPLE ST" Balance="0.00" FeeItems="2" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" '+(extra||'')+' />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('BLDISS-2026-0001')+row('BLDISS-2026-0002','FeeNew="1" FeeNewAmount="80.00"').replace('FeeNew="0" FeeNewAmount="0" ','')+
        row('BLDISS-2026-0003','Balance="40.00" FiledDate="2026-12-03" ProfBusiness="Example Trade" ProfEmail="trade@example.com"').replace('StatusDate="2026-12-01T00:00:00"','').replace('Balance="0.00" ','')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,3);
      assert.match(await p.locator('.src-badge[data-report=issuance]').innerText(),/Updated/);
      const text=async id=>p.locator('.rec[data-record-id="'+id+'"]').innerText();
      // 6.46 (staff request): a ready permit's row carries no readiness sentence.
      assert.doesNotMatch(await text('BLDISS-2026-0001'),/every fee invoiced|Confirm in Accela before issuing/);
      assert.match(await p.locator('.rec[data-record-id="BLDISS-2026-0002"]').locator('.st-check:visible').getAttribute('title'),/1 fee assessed but not invoiced \(\$80\.00\)/);
      assert.match(await text('BLDISS-2026-0003'),/Balance Due\s+\$40\s/);   // 7.58: the amount beside the status, said once
      assert.doesNotMatch(await text('BLDISS-2026-0003'),/\$40\.00/);
      // 6.21: held only by a balance, the status says so (not Accela's "Ready").
      assert.equal(await p.locator('.rec[data-record-id="BLDISS-2026-0003"] .track.on-line .st-pill').innerText(),'Balance Due');
      assert.equal(await p.locator('.rec[data-record-id="BLDISS-2026-0001"] .track.on-line .st-pill').innerText(),'Ready To Issue');
      assert.equal(await p.locator('.rec[data-record-id="BLDISS-2026-0002"] .track.on-line .st-pill').innerText(),'Needs Verification');
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.copyResult=await Promise.all(['text/plain','text/html'].map(async type=>(await items[0].getType(type)).text()));}
      }}));
      await p.locator('#copyListBtn').click();
      await p.waitForFunction(()=>window.copyResult);
      for(const table of await p.evaluate(()=>window.copyResult)){
        assert.match(table,/Needs Verification — Uninvoiced fee/);
        assert.equal((table.match(/Ready To Issue/g)||[]).length,1);
      }
      assert.match(await p.locator('#cardsArea').innerText(),/Needs Verification/);
      assert.doesNotMatch(await text('BLDISS-2026-0002'),/Check uninvoiced fee/);   // 7.62: Full Details says it
      // 7.62 (maintainer): the same columns, in the same places, as Building Code.
      const columns=()=>p.locator('.list-head').evaluate(h=>[...h.children].filter(x=>x.textContent).map(x=>x.textContent+' '+Math.round(x.getBoundingClientRect().left)));
      const online=await columns();assert.equal(online.length,7);
      const pieces=()=>p.locator('.rec:not(.hidden)').first().evaluate(r=>['.addr','.trk-who','.details-btn','.trk-st','.rec-date'].map(s=>Math.round(r.querySelector(s).getBoundingClientRect().left)));
      const placed=await pieces();
      await p.locator('input[name=rt][value=plan]').locator('..').click();assert.deepEqual(await columns(),online);assert.deepEqual(await pieces(),placed);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,3);
      // 7.70 (D-103): no row of its own between the queues and the cards; the Queue choice finds unassigned work.
      assert.equal(await p.locator('#onlineTools').count(),0);
      assert.doesNotMatch(await p.locator('body').innerText(),/Unassigned Only|Sort By Age|Includes blocked permits/);
      await p.locator('#queuePreset').selectOption('unassigned');await count(p,0);
      await p.locator('#queuePreset').selectOption('all');await count(p,3);
      const due = p.locator('.rec[data-record-id="BLDISS-2026-0003"]');
      assert.match(await due.locator('.rec-date').getAttribute('aria-label'), /^Filed 12\/03\/2026$/);
      assert.match(await due.locator('.age').innerText(), /[0-9]/);
      await (await openDetails(due)).click();
      assert.match(await p.locator('#drawer').innerText(), /Example Trade/);
      assert.match(await p.locator('#drawer').innerText(), /Counted from the date it was filed, 12\/03\/2026/);
      await p.locator('#drawerClose').click();
      // These records do not occur in the main report: Full Details must
      // still use their own issuance evidence, not its missing stage flag.
      await (await openDetails(p.locator('.rec[data-record-id="BLDISS-2026-0001"]'))).click();
      assert.match(await p.locator('#drawer .dr-record').innerText(),/Permit Issuance\s+Ready To Issue\s+Workflow Status: /);
      await p.locator('#drawerClose').click();
      await (await openDetails(p.locator('.rec[data-record-id="BLDISS-2026-0002"]'))).click();
      assert.match(await p.locator('#drawer .dr-record').innerText(),/Permit Issuance\s+Needs Verification\s+Workflow Status: /);
      assert.match(await p.locator('#drawer .dr-record').innerText(),/Next Step\s+Check uninvoiced fee/);
      await p.locator('#drawerClose').click();
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'BLDISS-2026-0001');
    });

    await scenario("D-100: permits without a review are in At Permit Issuance; filters 7.66 saved in No Review Needed open there", async p=>{
      const row=(id,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" AssignedTo="Counter Staff" Address="'+id.slice(-2)+' EXAMPLE ST" Balance="0.00" FeeItems="2" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" '+(extra||'')+' />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('BLDNRI-2026-0001','NoReview="Y"')+row('BLDNRI-2026-0002','NoReview="Y" Balance="15.00"').replace('Balance="0.00" ','')+
        row('BLDISS-2026-0003')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,3);
      assert.equal(await p.locator('[data-queue-view=noreview], input[name=rt][value=noreview], #queuePreset option[value="view:noreview"]').count(),0);
      assert.equal(await p.locator('#queueChips .queue-chips-more').innerText(),'Clean-Up');
      assert.doesNotMatch(await p.locator('.rec[data-record-id="BLDNRI-2026-0001"]').innerText(),/every fee invoiced/);
      assert.match(await p.locator('.rec[data-record-id="BLDNRI-2026-0002"]').innerText(),/Balance Due\s+\$15\s/);
      await (await openDetails(p.locator('.rec[data-record-id="BLDNRI-2026-0001"]'))).click();
      assert.match(await p.locator('#drawer').innerText(),/No plan review needed/);
      await p.locator('#drawerClose').click();
      // As 7.66 stored it: this view's choices and the view to open on.
      await p.evaluate(()=>{const saved={rt:'noreview',cats:['Permit Ready To Issue'],needSubs:[],revs:[],groups:[],taskType:'',preset:'all'};
        localStorage.setItem('permit-dash-view-filters',JSON.stringify({noreview:saved}));localStorage.setItem('permit-dash-saved-filters',JSON.stringify(saved));});
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=issue]').isChecked(),true);
      assert.equal(await p.locator('#queuePreset').inputValue(),'all');
      assert.equal(await p.locator('.f-cat[value="Permit Ready To Issue"]').isChecked(),true);
      await count(p,2);
      assert.equal(await p.locator('#saveFiltersBtn .hdr-btn-label').innerText(),'Filters Saved');
      // Clearing it clears it for good.
      await p.locator('#saveFiltersBtn').click();await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=plan]').isChecked(),true);
      // Another view was saved last: the queue's choices still wait in At Permit
      // Issuance, unless that has its own; clearing them there clears them for good.
      const kept=()=>p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('permit-dash-view-filters')||'{}')).sort());
      const put=own=>p.evaluate(own=>{const f=(rt,cat)=>({rt,cats:cat?[cat]:[],needSubs:[],revs:[],groups:[],taskType:'',preset:'all'}),plan=f('plan','');
        localStorage.setItem('permit-dash-view-filters',JSON.stringify(Object.assign({plan,noreview:f('noreview','Permit Ready To Issue')},own?{issue:f('issue','Revisions Needed')}:{})));
        localStorage.setItem('permit-dash-saved-filters',JSON.stringify(plan));},own);
      for(const own of [true,false]){
        await put(own);await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await p.locator('input[name=rt][value=issue]').locator('..').click();
        await p.waitForFunction(()=>document.querySelector('#saveFiltersBtn .hdr-btn-label').textContent==='Filters Saved');
        assert.equal(await p.locator('.f-cat[value="Permit Ready To Issue"]').isChecked(),!own);assert.equal(await p.locator('.f-cat[value="Revisions Needed"]').isChecked(),own);
      }
      await p.locator('#saveFiltersBtn').click();assert.deepEqual(await kept(),['plan']);
    });

    await scenario("the skipped rows beside the count are those of the open list, after every change of list", async p=>{
      // RA-01: the number of the list before stayed until the next refresh.
      const now=new Date().toISOString().slice(0,11)+'09:00:00',row=(id,type)=>'<Details RecordID="'+id+'" IssuedDate="'+now+'" Status="Issued" RecordGroup="Permitting" RecordType="'+type+'" RecordSubType="Residential" />';
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:
        '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+row('ISD-2026-0001','Building')+['2','3','4'].map(n=>row('ISD-2026-000'+n,'Fire')).join('')+'</Details_Collection></Issued></Report>'}));
      const said=()=>p.locator('#dataWarnBtn').innerText(),open=async(view,n)=>{await p.locator('input[name=rt][value='+view+']').locator('..').click();await count(p,n);};
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await said(),/^1 row skipped/);
      await open('issued',1);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await said(),/^3 rows skipped/);
      await open('plan',4);assert.match(await said(),/^1 row skipped/);
      await open('issued',1);assert.match(await said(),/^3 rows skipped/);
    });

    await scenario("Issued Permits (S1 trial): lists issued permits as records, cards by recency, Full Details, saved view reopens", async p=>{
      const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+'T09:00:00';};
      const row=(id,days,extra)=>'<Details RecordID="'+id+'" IssuedDate="'+ago(days)+'" Status="Issued" RecordGroup="Permitting" RecordType="Building" RecordSubType="Residential" Address="'+id.slice(-2)+' EXAMPLE ST" '+(extra||'')+' />';
      const body='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        row('ISD-2026-0001',1)+row('ISD-2026-0002',40,'Balance="40.00"')+row('ISD-2026-0003',60)+
        row('ISD-2026-0004',3,'RecordType="Fire"').replace('RecordType="Building" ','')+'</Details_Collection></Issued></Report>';
      let hits=0;
      await p.route('**/db/issued.xml',r=>{hits++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // Not asked for (and no badge) until its view opens.
      assert.equal(hits,0);assert.equal(await p.locator('.src-badge[data-report=issued]').count(),0);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,3);
      assert.equal(hits,1);assert.equal(await p.locator('.src-badge[data-report=issued]').count(),1);
      const ids=await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.getAttribute('data-record-id')).sort());
      assert.deepEqual(ids,['ISD-2026-0001','ISD-2026-0002','ISD-2026-0003']);
      // 6.46: the six queues stand above the list; the age cards are gone.
      assert.equal(await p.locator('#queueChips .queue-chip').count(),6);
      assert.match(await p.locator('#queueChips').innerText(),/About To Expire/);
      assert.equal(await p.locator('#cardsArea').isVisible(),false);
      assert.doesNotMatch(await p.locator('body').innerText(),/Issued In The Last 30 Days/);
      assert.match(await p.locator('.rec[data-record-id="ISD-2026-0002"]').innerText(),/Balance due \$40\.00/);
      assert.doesNotMatch(await p.locator('.rec[data-record-id="ISD-2026-0001"]').innerText(),/(Not Yet Assigned|Unassigned)/);
      // Issued Permits are not review work: they are absent from the review views.
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      assert.equal(await p.locator('.rec[data-record-id="ISD-2026-0001"]:not(.hidden)').count(),0);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,3);
      await (await openDetails(p.locator('.rec[data-record-id="ISD-2026-0001"]'))).click();
      await p.locator('#drFold-issued').click();
      assert.match(await p.locator('#drawer').innerText(),/Building \/ Residential/);
      await p.locator('#drawerClose').click();
      // A card the view hides never filters, even when a saved choice ticks it.
      await p.locator('.f-cat[value="Needs Review"]').evaluate(el=>{el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));});
      await count(p,3);
      await p.locator('#saveFiltersBtn').click();
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=issued]').isChecked(),true);
      await count(p,3);
    });

    await scenario("The notes of the last inspection are left in brackets in the draft, and staff are told", async p=>{
      const item={id:"notes",view:"issued",rule:"manual",name:"Result",subject:"Result for {record}",
        body:"{lastInspection} {inspectionType} {inspectionResult}\n{inspectionNotes}"};
      const html=fs.readFileSync(path.join(root,"Permit_Review_Dashboard.html"),"utf8")
        .replace("ALL_EMAIL_TEMPLATES = projectEmailTemplates([","ALL_EMAIL_TEMPLATES = projectEmailTemplates(["+JSON.stringify(item)+",");
      await p.route(origin+"/",r=>r.fulfill({contentType:"text/html",body:html}));
      const id="ISD-2099-0088", day=new Date().toISOString().slice(0,10);
      const answer=(name,attrs,schema,scope="")=>({contentType:"application/xml",
        headers:{"X-Dashboard-Freshness":"live","X-Dashboard-Schema":schema},
        body:'<Report xmlns="'+name+'" Name="'+name+'" DashboardSource="database" '+scope+'><Rows><Details_Collection>'+
          '<Details RecordID="'+id+'" '+attrs+'/></Details_Collection></Rows></Report>'});
      await p.route("**/db/issued.xml",r=>r.fulfill(answer("DashboardIssuedPermits",
        'IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"',"3")));
      await p.route("**/db/issued_contacts.xml",r=>r.fulfill(answer("DashboardIssuedContacts",
        'Kind="application" ContactType="Application Contact" Email="test@example.com" Name="Example" SortOrder="4"',"1")));
      await p.route("**/db/issued_inspections.xml",r=>r.fulfill(answer("DashboardIssuedInspections",
        'InspectionsDone="1" InspectionsPending="0" LastInspectionId="3" LastInspectionDate="'+day+'" LastInspectionType="Final" LastInspectionResult="Failed"',"1")));
      let hits=0;
      await p.route("**/db/inspections.xml*",r=>{hits++;return r.fulfill({status:503,body:"not asked for"});});
      const drafts=await catchDrafts(p);
      await p.goto(origin); await count(p,4);
      await p.locator("input[name=rt][value=issued]").locator("..").click();
      const rec=p.locator('.rec[data-record-id="'+id+'"]');
      await rec.getByText(/Last inspection .*Failed/).first().waitFor();
      await rec.locator(".cbtn").click();
      await rec.locator(".pick").first().check();
      assert.equal(await rec.locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');
      await rec.locator('input[value="studio_notes"]').check();
      assert.equal(hits,0);
      await rec.locator(".emailsel").click();
      await p.waitForFunction(()=>/Permit-draft/.test((document.querySelector(".email-note")||{}).textContent));
      assert.match(await rec.locator(".email-note").innerText(),/Fill in the parts in \[BRACKETS\] before you send it\./);
      assert.match(drafts[0][1].body,/Final Failed\n\[ENTER LAST INSPECTION NOTES\]/);
      assert.equal(hits,0);
    });

    await scenario("Issued Permits (6.33): contacts load with the view; Full Details lists completed inspections, with Try Again", async p=>{
      const day=new Date().toISOString().slice(0,10);
      const row=id=>'<Details RecordID="'+id+'" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>';
      const issued='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        row('ISD-2026-0101')+row('ISD-2026-0102')+'</Details_Collection></Issued></Report>';
      const contacts='<Report xmlns="DashboardIssuedContacts" Name="DashboardIssuedContacts" DashboardSource="database"><Contacts><Details_Collection>'+
        '<Details RecordID="ISD-2026-0101" Kind="professional" ContactType="Contractor" Business="Example Builders LLC" Phone="6085550101" Email="pat@example.com" SortOrder="1"/>'+
        '<Details RecordID="ISD-2026-0101" Kind="application" ContactType="Application Contact" Name="Lee Placeholder" Email="lee@example.com" SortOrder="4"/>'+
        '</Details_Collection></Contacts></Report>';
      const insp=(rid,n,date,result,type,comment)=>'<Details RecordID="'+rid+'" InspectionId="'+n+'" InspectionType="Example Footing" InspectionDate="'+date+'" Inspector="Pat Inspector" Result="'+result+'" ResultType="'+type+'"'+(comment?' ResultComment="'+comment+'"':'')+'/>';
      const answer=(rid,rows)=>'<Report xmlns="DashboardInspections" Name="DashboardInspections" DashboardSource="database" DashboardScope="record='+rid+'" DashboardSchema="1"><Inspections><Details_Collection>'+rows+'</Details_Collection></Inspections></Report>';
      let contactHits=0;const asked=[];let failFirst=true;
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:issued}));
      await p.route('**/db/issued_contacts.xml',r=>{contactHits++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:contacts});});
      await p.route('**/db/inspections.xml*',r=>{
        const rid=new URL(r.request().url()).searchParams.get('record');asked.push(rid);
        if(rid==='ISD-2026-0102'&&failFirst){failFirst=false;return r.fulfill({status:504,contentType:'text/plain',body:'Timed out'});}
        // The newer result has the lower ID: timestamp order must win.
        const rows=rid==='ISD-2026-0101'?insp(rid,5,'2026-10-22T16:00:00','Approved','APPROVED','Looks good')+insp(rid,9,'2026-10-22T09:00:00','No Access','DENIED','Gate locked'):'';
        return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'},body:answer(rid,rows)});
      });
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(contactHits,0);                       // not before the view opens
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,2);
      assert.equal(contactHits,1);
      const rec=p.locator('.rec[data-record-id="ISD-2026-0101"]');
      await rec.locator('.cbtn').waitFor();
      assert.match(await rec.locator('.cbtn').innerText(),/Contact \(2\)/);
      await rec.locator('.cbtn').click();
      const panel=await rec.locator('.cpanel').innerText();
      assert.match(panel,/Professionals And Contacts[\s\S]*Example Builders LLC \(Contractor\)[\s\S]*Application Contact[\s\S]*Lee Placeholder/);
      await rec.locator('.cbtn').click();
      assert.equal(asked.length,0);                      // inspections wait for Full Details
      await (await openDetails(rec)).click();
      const sec=p.locator('#drawer [data-section=inspections]');
      await sec.locator('table.insp-table').waitFor();
      assert.deepEqual(asked,['ISD-2026-0101']);
      const text=await sec.innerText();
      assert.match(text,/Inspections/);
      assert.match(text,/10\/22\/2026[\s\S]*Example Footing[\s\S]*Pat Inspector[\s\S]*Approved[\s\S]*Looks good/);
      assert.ok(text.indexOf('Looks good')<text.indexOf('Gate locked'),'newest first');
      assert.equal(await sec.locator('.st-pill.st-bad').innerText(),'No Access');
      assert.match(text,/All 2 rows for this permit/);
      await p.locator('#drawerClose').click();
      // A failed request says so in its own section and can be tried again.
      await (await openDetails(p.locator('.rec[data-record-id="ISD-2026-0102"]'))).click();
      const sec2=p.locator('#drawer [data-section=inspections]');
      await sec2.locator('[data-scoped-retry]').waitFor();
      assert.match(await sec2.innerText(),/Inspections could not be loaded/);
      await sec2.locator('[data-scoped-retry]').click();
      await p.waitForFunction(()=>/No completed inspections reported for this permit/.test(document.querySelector('#drawer [data-section=inspections]').innerText));
      assert.deepEqual(asked,['ISD-2026-0101','ISD-2026-0102','ISD-2026-0102']);
      await p.locator('#drawerClose').click();
      // Review views do not get the section.
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await (await openDetails(p.locator('.rec:not(.hidden)').first())).click();
      assert.equal(await p.locator('#drawer [data-section=inspections]').count(),0);
    });

    await scenario("issued-only startup avoids Assignments and presents record counts and metrics", async p=>{
      const day=new Date().toISOString().slice(0,10);
      const body='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        '<Details RecordID="BLD-2099-12345" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/></Details_Collection></Issued></Report>';
      let tasks=0,main=0,history=0;
      await p.addInitScript(()=>localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'issued'})));
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.route('**/db/tasks.xml',r=>{tasks++;return r.fulfill({status:504,body:'not requested'});});
      await p.route('**/ssrs.xml',r=>{main++;return r.fulfill({contentType:'application/xml',body:xml});});
      await p.route('**/db/history.xml',r=>{history++;return r.fulfill({status:404});});
      await p.goto(origin);await count(p,1);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(tasks,0);assert.equal(main,0);
      assert.match(await p.locator('#statusCountScope').innerText(),/each permit appears in one group/);
      assert.match(await p.locator('#countbar').innerText(),/^1 of 1 permits/);
      await p.locator('#metricsBtn').click();assert.match(await p.locator('#metricsPanel').innerText(),/Each record appears once/);
      assert.doesNotMatch(await p.locator('#metricsPanel').innerText(),/needs review|review done|holding these/i);assert.equal(history,0);
      await p.locator('#metricsBtn').click();await p.locator('.details-btn').click();
      // 6.36: an issued permit's Full Details leads with Inspections (no Reviews table).
      assert.match(await p.locator('#drawerBody').innerText(),/Inspections/);assert.doesNotMatch(await p.locator('#drawerBody').innerText(),/Not applicable/);await p.keyboard.press('Escape');
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);assert.equal(tasks,0);
    });

    await scenario("no-review evidence: absent tasks and Not Required are told apart in Full Details, and never bypass a check", async p=>{
      let include=true;
      const row=(id,reason,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview="Y" NoReviewReason="'+reason+'" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" '+(extra||'')+' />';
      await p.route('**/db/issuance.xml',r=>{
        let rows=row('BLDNRI-NONE','no_tasks')+row('BLDNRI-EXPLICIT','not_required').replace('FeeNew="0"','FeeNew="1"')+row('BLDNRI-BALANCE','no_tasks').replace('Balance="0"','Balance="25"')+row('BLDISS-REVIEWED','').replace('NoReview="Y"','NoReview=""');
        if(!include)rows=rows.replace('RecordID="BLDNRI-NONE" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview="Y"','RecordID="BLDNRI-NONE" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview=""');
        return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Schema':'3','X-Dashboard-Freshness':'live'},body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection>'+rows+'</Details_Collection></Report>'});
      });
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,4);
      const none=p.locator('.rec[data-record-id="BLDNRI-NONE"]');await none.locator('.details-btn').click();
      assert.match(await p.locator('#drawerBody').innerText(),/No Plan Review or Zoning Review tasks are reported/);
      assert.doesNotMatch(await p.locator('#drawerBody').innerText(),/every Plan Review.*Not Required/);await p.keyboard.press('Escape');
      const explicit=p.locator('.rec[data-record-id="BLDNRI-EXPLICIT"]');await explicit.locator('.details-btn').click();
      assert.match(await p.locator('#drawerBody').innerText(),/every Plan Review.*Not Required/s);await p.keyboard.press('Escape');
      assert.match(await explicit.locator('.st-check:visible').getAttribute('title'),/assessed but not invoiced/);
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,2);
      assert.equal(await none.isVisible(),true);
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,4);
      // A refresh that reports a review again takes the explanation away.
      include=false;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,4);
      await none.locator('.details-btn').click();
      assert.equal(await p.locator('#drawer [data-section=noreview]').count(),0);
    });

    await scenario("issuance scope excludes non-building metadata and completed stages", async p=>{
      const row=(id,type,done='N',nr='Y')=>'<Details RecordID="'+id+'" Task="Permit Issuance" RecordGroup="Permitting" RecordType="'+type+'" Active="Y" Complete="'+done+'" NoReview="'+nr+'" NoReviewReason="no_tasks" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection>'+
        row('BLD-2099-00100','Building')+row('ZON-2099-00101','Zoning','N','')+
        row('PERTEM-2099-00102','Temporary Encroachment')+row('BLD-2099-00103','Temporary')+
        row('BLD-2099-00104','Building','Y')+'</Details_Collection></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Schema':'3','X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // 6.95: Online Permits lists BLD permits only, so the zoning permit is left out too.
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,1);
      assert.deepEqual(await p.locator('.rec:not(.hidden)').evaluateAll(es=>es.map(e=>e.getAttribute('data-record-id')).sort()),['BLD-2099-00100']);
    });

    await scenario("no-review detail provenance follows live, failed-refresh and downloaded evidence", async p=>{
      const id='BLDNRI-TEST-PROVENANCE';let fail=false;
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection><Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview="Y" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" /></Details_Collection></Report>';
      await p.route('**/db/issuance.xml',r=>fail?r.fulfill({status:503,body:'Synthetic unavailable'}):r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,1);
      const rec=p.locator('.rec[data-record-id="'+id+'"]');
      await (await openDetails(rec)).click();
      assert.match(await p.locator('#drawer [data-section=noreview]').innerText(),/Current live issuance query/);
      await p.locator('#drawerClose').click();fail=true;await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await (await openDetails(rec)).click();
      assert.match(await p.locator('#drawer [data-section=noreview]').innerText(),/not current/);
      assert.doesNotMatch(await p.locator('#drawer [data-section=noreview]').innerText(),/Current live|live Accela data/);
      await p.locator('#drawerClose').click();
      await p.locator('#fileInput').setInputFiles({name:'synthetic-issuance.xml',mimeType:'application/xml',buffer:Buffer.from(body)});
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await (await openDetails(rec)).click();
      assert.match(await p.locator('#drawer [data-section=noreview]').innerText(),/Loaded issuance XML copy/);
      assert.doesNotMatch(await p.locator('#drawer [data-section=noreview]').innerText(),/Current live|live Accela data/);
    });

    await scenario("F1/F5: disputed record keys cannot show issuance ready in rows, filters or details", async p=>{
      const id='BLDRES-2026-0910';
      // No review: a permit listed under Building Code (6.45), Zoning or Sign/Letter (6.96) is left out of Ready To Issue.
      const main='<Details RECORD_ID="'+id+'" ACTIVE_WORKFLOW="Permit Issuance" T_ID1="26CAP" T_ID2="00000" T_ID3="00011" />';
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',main+'</Details_Collection>')}));
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection><Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" AccelaID1="26CAP" AccelaID2="00000" AccelaID3="00099" /></Details_Collection></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const rec=p.locator('.rec[data-record-id="'+id+'"]');
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,1);
      assert.match(await rec.locator('.st-check:visible').getAttribute('title'),/Sources disagree/);
      await (await openDetails(rec)).click();
      assert.match(await p.locator('#drawer').innerText(),/Sources disagree/);
      assert.doesNotMatch(await p.locator('#drawer .dr-record').innerText(),/Ready To Issue/);
      await p.locator('#drawerClose').click();
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,0);
    });

    await scenario("a screen reader hears the number and the name of every queue button and status card as two words", async p=>{
      // TRIAL-16-G: the Issued Permits queue buttons read "0Needs Inspection".
      // Read from the browser's own accessibility tree, not from the markup.
      await p.setViewportSize({width:1920,height:1080});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const cdp=await p.context().newCDPSession(p);
      const names=async(role,sel)=>{
        // Found and read in one step: evaluateAll takes two, and buttons drawn
        // again between them are no longer on the page and count as not shown.
        const labels=await p.evaluate(sel=>[...document.querySelectorAll(sel)].filter(e=>e.getClientRects().length).map(e=>e.textContent),sel);
        const all=(await cdp.send('Accessibility.getFullAXTree')).nodes.filter(n=>n.role&&n.role.value===role&&n.name).map(n=>n.name.value.trim());
        return labels.map(l=>all.find(x=>x.endsWith(l)&&/^(\d+|loading|not available)\b/.test(x))||'nothing ends with '+l);};
      const each=(got,least,where)=>{assert.ok(got.length>=least,where+': '+got);
        assert.deepEqual(got.filter(x=>!/^(\d+|loading|not available) \S/.test(x)),[],where);};
      // Wait for the buttons that are read next: on a slow computer the last
      // view's are still there, or the new ones not yet shown.
      const view=async(id,sel,least)=>{await p.locator('input[name=rt][value='+id+']').locator('..').click();
        await p.waitForFunction(([sel,least])=>[...document.querySelectorAll(sel)].filter(e=>e.getClientRects().length).length>=least,[sel,least]);
        each(await names('button',sel),least,id+': queue buttons');};
      each(await names('checkbox','.card-l'),4,'status cards');
      await p.locator('.f-cat[value="Needs Review"]').locator('..').click();
      each(await names('checkbox','.subchip-l'),2,'inside Needs Review');
      await p.locator('.f-cat[value="Needs Review"]').locator('..').click();
      await view('issue','#queueChips .subchip-l',4);
      await view('issued','#queueChips .subchip-l',6);
      await p.locator('[data-queue-view=needinsp]').click();
      await p.waitForFunction(()=>document.querySelectorAll('#queueChips .subchip-l').length===6);
      each(await names('button','#queueChips .subchip-l'),6,'the queue buttons inside a queue');
    });

    await scenario("latency review: queue counts invalidate after the summary fails without new rows", async p=>{
      const day=new Date().toISOString().slice(0,10);let fail=false;
      const root=(name,rows)=>'<Report xmlns="'+name+'" Name="'+name+'" DashboardSource="database"><Details_Collection>'+rows+'</Details_Collection></Report>';
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',body:root('DashboardIssuedPermits','<Details RecordID="ISD-2099-7300" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>')}));
      await p.route('**/db/issued_inspections.xml',r=>r.fulfill(fail?{status:503,body:'Synthetic failure'}:{contentType:'application/xml',body:root('DashboardIssuedInspections','<Details RecordID="ISD-2099-7300" InspectionsDone="0" InspectionsPending="0"/>')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,1);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('[data-queue-view=needinsp] .subchip-n').innerText(),'0');
      fail=true;await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('[data-queue-view=needinsp] .subchip-n').innerText(),'–');
    });

    // 6.92 (staff request): the open view says plainly when a source it
    // reads is missing, and which one; a view without the problem says nothing.
    await scenario("6.92: Incomplete information names the failed companion of the open view only", async p=>{
      const day=new Date().toISOString().slice(0,10);let fail=true, missing=true;
      const root=(name,rows)=>'<Report xmlns="'+name+'" Name="'+name+'" DashboardSource="database"><Details_Collection>'+rows+'</Details_Collection></Report>';
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:root('DashboardIssuedPermits','<Details RecordID="ISD-2099-7400" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>')}));
      await p.route('**/db/issued_contacts.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:root('DashboardIssuedContacts','<Details RecordID="ISD-2099-7400" Kind="contact" ContactType="Applicant" Name="Pat Example" SortOrder="3"/>')}));
      await p.route('**/db/issued_inspections.xml',r=>r.fulfill(fail?{status:503,body:'Synthetic failure'}:{contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:root('DashboardIssuedInspections',missing?'':'<Details RecordID="ISD-2099-7400" InspectionsDone="0" InspectionsPending="0"/>')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#viewIncomplete').isVisible(),false,'Building Code has everything it reads');
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,1);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.waitForFunction(()=>!document.getElementById('viewIncomplete').classList.contains('hidden'));
      const text=await p.locator('#viewIncomplete').innerText();
      assert.match(text,/Incomplete information: Issued Permit Inspections could not be loaded/);
      assert.doesNotMatch(text,/contacts/i);
      assert.match(await p.locator('#viewIncomplete').getAttribute('title'),/used for the Needs Inspection/);
      assert.equal(await p.locator('input[name=rt][value=issued]').locator('..').evaluate(l=>l.classList.contains('src-warn')),true);
      fail=false;await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#viewIncomplete').innerText(), /no summary for 1 issued permit/);
      const need=p.locator('[data-queue-view=needinsp] .subchip-n');
      assert.equal(await need.innerText(),'–');
      assert.ok(await p.locator('input[name=rt][value=issued]').locator('..').evaluate(l=>l.classList.contains('src-warn')));
      missing=false;await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.waitForFunction(()=>document.getElementById('viewIncomplete').classList.contains('hidden'));
      assert.equal(await need.innerText(),'0');
    });

    await scenario("6.46: issued rows only in the Issued views; Refresh and My Work leave the issued queries alone; Show More", async p=>{
      const day=new Date().toISOString().slice(0,10);
      const rows=[];for(let i=0;i<1005;i++){const date=new Date(day);date.setUTCDate(date.getUTCDate()-i);rows.push('<Details RecordID="ISD-2026-'+String(5000+i)+'" IssuedDate="'+date.toISOString().slice(0,10)+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>');}
      const body='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+rows.join('')+'</Details_Collection></Issued></Report>';
      const hits={issued:0,contacts:0,insp:0};
      await p.route('**/db/issued.xml',r=>{hits.issued++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body});});
      await p.route('**/db/issued_contacts.xml',r=>{hits.contacts++;return r.fulfill({status:404,body:'no'});});
      await p.route('**/db/issued_inspections.xml',r=>{hits.insp++;return r.fulfill({status:404,body:'no'});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // My Work follows review tasks: opening it does not fetch the issued list.
      await p.locator('#workCenterBtn').click();await p.waitForSelector('#workCenter:not(.hidden)');
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits.issued,0);
      await p.locator('#workCenterBtn').click();
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1000);
      assert.equal(hits.issued,1);
      // At most 1,000 rows are drawn; the rest wait behind Show More.
      assert.match(await p.locator('#listMore').innerText(),/first 1,000 of 1,005/);
      // 6.58: Copy List copies every match, the undrawn ones too.
      await p.evaluate(()=>{window.__clip=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.__clip=await (await items[0].getType('text/plain')).text();},
        writeText:async t=>{window.__clip=t;}}});});
      await p.locator('#copyListBtn').click();
      await p.waitForFunction(()=>window.__clip!==null);
      assert.equal((await p.evaluate(()=>window.__clip)).split('\r\n').length,1006,'a header and 1,005 permits');
      assert.match(await p.locator('#copyListBtn').innerText(),/Copied 1,005/);
      assert.equal(await p.locator('#list .rec-shell').count(),5,'unopened row bodies have not been constructed');
      const laterId=await p.locator('#list .rec.rec-capped:not(.hidden)').last().getAttribute('data-record-id');
      await p.locator('#q').fill(laterId);await count(p,1);
      assert.equal(await p.locator('.rec[data-record-id="'+laterId+'"] .details-btn').isVisible(),true,'search reaches an unopened batch');
      await p.emulateMedia({media:'print'});
      await p.waitForFunction(()=>Array.from(document.querySelectorAll('#list > .rec')).filter(r=>getComputedStyle(r).display!=='none').length===1);
      await p.emulateMedia({media:'screen'});
      await p.locator('#q').fill('');await count(p,1005);
      await p.emulateMedia({media:'print'});
      await p.waitForFunction(()=>Array.from(document.querySelectorAll('#list > .rec')).filter(r=>getComputedStyle(r).display!=='none').length===1005);
      assert.equal(await p.locator('#listMore').isVisible(),false);
      await p.emulateMedia({media:'screen'});
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1000);
      assert.equal(await p.locator('#list .rec-shell').count(),4,'print-only bodies are released; the searched row stays built');
      const cappedId=await p.locator('#list .rec.rec-capped:not(.hidden)').last().getAttribute('data-record-id');
      await p.locator('.rec:not(.hidden):not(.rec-capped) .age').first().click();
      assert.equal(await p.locator('.rec[data-record-id="'+cappedId+'"] .details-btn').isVisible(),true,'sorting draws the first batch in its new order');
      await p.locator('#listMoreBtn').click();
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1005);
      assert.equal(await p.locator('#listMore').isVisible(),false);
      // Read partway down, then insert another record above the reader.
      const changed=body.replace('</Details_Collection>', rows[1004].replace('6004','6005')+'</Details_Collection>');
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:changed}));
      await p.locator('#list .rec:not(.hidden)').nth(500).evaluate(el=>el.scrollIntoView({block:'center'}));
      const settle=()=>p.evaluate(()=>new Promise(resolve=>{
        let n=6;function tick(){if(--n)requestAnimationFrame(tick);else resolve();}tick();
      }));
      await settle();
      const anchor=await p.evaluate(()=>{
        const y=document.querySelector('.filterbar').getBoundingClientRect().bottom;
        for(let i=1;i<=65;i+=16){
          const row=document.elementFromPoint(innerWidth/2,y+i).closest('#list .rec');
          if(row)return row.dataset.recordId;
        }
      });
      assert.ok(anchor);
      const position=()=>p.locator('.rec[data-record-id="'+anchor+'"]').evaluate(el=>el.getBoundingClientRect().top);
      const before=await position();
      await p.evaluate(()=>document.querySelector('#sourceChoices [data-source=issued]').click());
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1006);
      await settle();
      assert.ok(Math.abs(await position()-before)<3,'refresh keeps the reading position and opened batches');
      await p.unroute('**/db/issued.xml');
      await p.route('**/db/issued.xml',r=>{hits.issued++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body});});
      // Back in Building Code the issued rows are not on the page at all, and
      // a Refresh leaves the issued queries alone...
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await p.waitForFunction(()=>!document.querySelector('.rec[data-record-id^="ISD-2026-5"]'));
      await p.locator('#refreshBtn').click();await p.waitForTimeout(300);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits.issued,1);
      // ...until Issued Permits is opened again, which reloads it.
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1000);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits.issued,2);
    });

    // IPERF (7.33): a list of CONFIG.LIST_PARK_ROWS or more keeps only its
    // drawn rows in the page. Everything staff do still reaches every row.
    await scenario("IPERF: a long Issued list keeps only its drawn rows in the page; search, Show More, sort, print, Copy List and a refresh reach the rest", async p=>{
      const day=new Date().toISOString().slice(0,10), n=6000;
      const row=(i,extra)=>{const date=new Date(day);date.setUTCDate(date.getUTCDate()-(i%900));
        return '<Details RecordID="ISD-2099-'+String(10000+i)+'" IssuedDate="'+date.toISOString().slice(0,10)+'" RecordGroup="Permitting" RecordType="Building" Status="Issued" Description="Synthetic permit '+i+(extra||'')+'"/>';};
      const answer=rows=>'<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+rows.join('')+'</Details_Collection></Issued></Report>';
      const rows=[];for(let i=0;i<n;i++)rows.push(row(i));
      let body=answer(rows);
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body}));
      await p.route('**/db/issued_contacts.xml',r=>r.fulfill({status:404,body:'no'}));
      await p.route('**/db/issued_inspections.xml',r=>r.fulfill({status:404,body:'no'}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      const inPage=()=>p.evaluate(()=>document.querySelectorAll('#list > .rec').length);
      const drawn=(k,timeout)=>p.waitForFunction(k=>document.querySelectorAll('#list > .rec:not(.hidden):not(.rec-capped)').length===k&&
        document.querySelectorAll('#list > .rec').length===k,k,{timeout});
      await drawn(1000);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#countbar').innerText(),/^6000 of 6000 /);
      assert.match(await p.locator('#listMore').innerText(),/first 1,000 of 6,000/);
      // Only the drawn rows are in the page, newest first, and all are readable.
      const ids=()=>p.evaluate(()=>Array.from(document.querySelectorAll('#list > .rec'),r=>r.getAttribute('data-record-id')));
      const first=await ids();
      assert.equal(new Set(first).size,1000);
      assert.equal(await p.locator('#list > .rec-shell').count(),0,'every row in the page is drawn');
      // A search finds a row that was outside the page, by text no drawn row has.
      await p.locator('#q').fill('synthetic permit 5998');
      await drawn(1);
      assert.match(await p.locator('#countbar').innerText(),/^1 of 6000 /);
      const found=p.locator('#list > .rec');
      assert.equal(await found.getAttribute('data-record-id'),'ISD-2099-15998');
      assert.equal(await found.locator('.details-btn').isVisible(),true);
      assert.equal(await p.locator('#listMore').isVisible(),false);
      // Clearing it puts the same first batch back, in the same order.
      await p.locator('#q').fill('');await drawn(1000);
      assert.deepEqual(await ids(),first);
      // Show More adds the next batch; Show All draws every row.
      await p.locator('#listMoreBtn').click();await drawn(2000);
      assert.deepEqual((await ids()).slice(0,1000),first);
      await p.locator('#listAllBtn').click();await drawn(n);
      assert.equal(await p.locator('#listMore').isVisible(),false);
      // Sorting the other way draws the oldest first, all of them still drawn.
      await p.locator('.rec:not(.hidden):not(.rec-capped) .age').first().click();
      await p.waitForFunction(f=>document.querySelector('#list > .rec').getAttribute('data-record-id')!==f,first[0]);
      const back=await ids();
      assert.equal(back.length,n);
      assert.equal(new Set(back).size,n);
      await p.locator('.rec:not(.hidden):not(.rec-capped) .age').first().click();
      await p.waitForFunction(f=>document.querySelector('#list > .rec').getAttribute('data-record-id')===f,first[0]);
      // Copy List copies every match.
      await p.evaluate(()=>{window.__clip=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.__clip=await (await items[0].getType('text/plain')).text();},
        writeText:async t=>{window.__clip=t;}}});});
      await p.locator('#copyListBtn').click();
      await p.waitForFunction(()=>window.__clip!==null);
      assert.equal((await p.evaluate(()=>window.__clip)).split('\r\n').length,n+1,'a header and every permit');
      // A new view starts at one batch again; print draws every match.
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await p.waitForFunction(()=>!document.querySelector('.rec[data-record-id^="ISD-2099-"]'));
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await drawn(1000);
      await p.locator('#q').fill('ISD');
      await p.waitForSelector('#list .pid mark');
      await p.emulateMedia({media:'print'});
      await p.waitForFunction(n=>Array.from(document.querySelectorAll('#list > .rec')).filter(r=>getComputedStyle(r).display!=='none').length===n,n);
      // The page hears of the screen only once the browser has painted all
      // 6,000 rows for paper: 8 s on a quiet computer, 16 s on a busy one, and
      // over the usual 30 s on a slow GitHub machine (#388).
      await p.emulateMedia({media:'screen'});
      await drawn(1000,120000);
      // Rows drawn for print are discarded. Showing them again with the
      // same search must also redraw the highlights.
      await p.locator('#listMoreBtn').click();await drawn(2000);
      assert.equal(await p.locator('#list > .rec .pid mark').count(),2000,'matches stay highlighted after print');
      await p.locator('#q').fill('');
      await p.waitForFunction(()=>!document.querySelector('#list .pid mark'));
      // A refresh with one record changed and one added: the changed row
      // reads the new answer, the new one is listed, the rest stay as they were.
      const drawnBefore=await ids();
      rows[0]=row(0,' renamed');rows.push(row(n));body=answer(rows);
      await p.evaluate(()=>document.querySelector('#sourceChoices [data-source=issued]').click());
      await p.waitForFunction(n=>/^\d+ of /.test(document.getElementById('countbar').textContent)&&
        document.getElementById('countbar').textContent.indexOf(n+' of '+n)===0,n+1);
      await drawn(2000);
      assert.deepEqual(await ids(),drawnBefore,'the first batch is the same rows in the same order');
      await p.locator('#q').fill('synthetic permit 0 renamed');await drawn(1);
      assert.equal(await p.locator('#list > .rec').getAttribute('data-record-id'),'ISD-2099-10000');
      await p.locator('#q').fill('synthetic permit '+n);
      await p.waitForFunction(id=>{const r=document.querySelectorAll('#list > .rec');return r.length===1&&r[0].getAttribute('data-record-id')===id;},'ISD-2099-'+(10000+n));
      // Full Details opens from a row that had been outside the page.
      await p.locator('#list > .rec .details-btn').click();
      await p.waitForSelector('#drawer:not(.hidden)');
      assert.match(await p.locator('#drawer').innerText(),new RegExp('ISD-2099-'+(10000+n)));
      // Hide that row while its window is open, close the window, then show
      // the row again: it is no longer marked open.
      await p.evaluate(()=>{const q=document.getElementById('q');q.value='synthetic permit 1';q.dispatchEvent(new Event('input',{bubbles:true}));});
      await p.waitForFunction(id=>!document.querySelector('#list .rec[data-record-id="'+id+'"]'),'ISD-2099-'+(10000+n));
      await p.keyboard.press('Escape');
      await p.waitForSelector('#drawer.hidden',{state:'attached'});
      await p.locator('#q').fill('synthetic permit '+n);
      await p.waitForFunction(id=>{const r=document.querySelectorAll('#list > .rec');return r.length===1&&r[0].getAttribute('data-record-id')===id;},'ISD-2099-'+(10000+n));
      const reopened=p.locator('#list > .rec');
      assert.equal(await reopened.evaluate(r=>r.classList.contains('is-drawer')),false);
      assert.equal(await reopened.locator('.details-btn').getAttribute('aria-expanded'),'false');
      assert.ok(await inPage()<=1000);
    });

    // IWF-A (7.37): every fact on an Issued Permit belongs to that permit,
    // across the 5,000-row boundary (CONFIG.LIST_PARK_ROWS) both ways, and
    // through delayed, failed and recovered companion answers. Two twins
    // (same address and names, different numbers, emails and inspections)
    // sit at rows 1,000 and 1,001, the edge of the first drawn batch. The
    // per-permit facts come from tools/issued_ownership.cjs, the same
    // function the unit tests use; the warm page must then equal a clean load.
    await scenario("IWF-A: across 4,999/5,000/5,001 rows and delayed, failed and recovered companions, each Issued Permit keeps its own facts, and the warm page equals a clean load", async p=>{
      const own=require('../issued_ownership.cjs');
      await captureMail(p,'record');
      const html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8').replace(/\}\)\(\);\s*<\/script>/,
        'window.__own={STATE:STATE,rows:listRows};})();</script>');
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:html}));
      // The list order (newest first, a tie in the answer's order) worked out
      // here, so the twins can be put at rows 1,000 and 1,001.
      const order=specs=>specs.slice().sort((a,b)=>(a.issued<b.issued?1:a.issued>b.issued?-1:a.r-b.r)).map(s=>s.id);
      const base=own.ownershipPermits(5001);
      const at=order(base.slice(0,4999)).map(id=>+id.slice(-6));
      const rA=at[999],rB=at[1000],last=at[4998];
      const A=own.permitSpec(rA).id,B=own.permitSpec(rB).id,LAST=own.permitSpec(last).id;
      const st={n:4999,opts:{twins:[[rA,rB]]},hold:{},fail:{},drop:{}};
      const specs=()=>own.ownershipPermits(st.n,st.opts);
      const serve=(name,build,schema)=>async r=>{
        const body=build(specs());
        if(st.fail[name])return r.fulfill({status:503,contentType:'text/plain',body:'synthetic outage'});
        if(st.hold[name]){const gate=st.hold[name];st.hold[name]=null;await gate;}
        await r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':schema},body});
      };
      await p.route('**/db/issued.xml',serve('issued',own.issuedXml,'3'));
      await p.route('**/db/issued_contacts.xml',serve('contacts',own.contactsXml,'1'));
      await p.route('**/db/issued_inspections.xml',serve('inspections',own.inspectionsXml,'1'));
      const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const listed=n=>p.waitForFunction(n=>document.getElementById('countbar').textContent.indexOf(n+' of '+n+' ')===0,n);
      const settled=()=>p.waitForFunction(()=>['issued','issuedContacts','issuedInspections'].every(id=>{
        const r=window.__own.STATE.reports[id];return r&&!r.loading;})&&!document.getElementById('refreshBtn').disabled);
      const facts=()=>p.evaluate(src=>(0,eval)('('+src+')')(window.__own.STATE.permits),own.pageFacts.toString());
      // Every permit's facts as expected; drop names the permits a companion
      // has (deliberately) not answered for.
      const whole=async what=>{
        const wrong=own.ownershipDiff(own.ownershipExpect(specs(),{drop:st.drop}),await facts());
        assert.deepEqual(wrong.slice(0,4),[],what+': '+wrong.length+' facts differ');
      };
      const ids=()=>p.evaluate(()=>window.__own.rows().filter(r=>!r.classList.contains('hidden')).map(r=>r.getAttribute('data-record-id')));
      const sameOrder=async what=>assert.deepEqual(await ids(),order(specs()),what+': the list order');
      // A ticked contact is always one of its own row's contacts.
      const picksOwned=async what=>{
        const picks=await p.evaluate(()=>Array.from(document.querySelectorAll('.pick:checked'),e=>[e.closest('[data-record-id]').getAttribute('data-record-id'),e.getAttribute('data-email')]));
        for(const [id,mail] of picks){const s=specs().find(x=>x.id===id);
          assert.ok(s&&s.contacts.some(c=>c.Email===mail),what+': '+id+' shows a ticked '+mail);}
        return picks;
      };
      const refreshAll=async n=>{await p.evaluate(()=>document.getElementById('refreshBtn').click());await listed(n);await settled();};
      await p.goto(origin);await count(p,4);await idle();
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await listed(4999);await settled();
      await whole('first load');await sameOrder('first load');
      assert.equal((await ids())[999],A);assert.equal((await ids())[1000],B);
      assert.equal(await p.locator('#list > .rec:not(.rec-capped)').count(),1000,'below the limit every row is in the page, 1,000 drawn');
      // Row 1,000: Full Details is that permit's, with its own contacts and inspection.
      await p.locator('.rec[data-record-id="'+A+'"] .details-btn').click();
      await p.waitForSelector('#drawer:not(.hidden)');
      let text=await p.locator('#drawer').innerText();
      assert.match(text,new RegExp(A));assert.match(text,new RegExp('pro'+rA+'@example\\.com'));
      assert.doesNotMatch(text,new RegExp(B+'|pro'+rB+'@|own'+rB+'@|OWN-INSP-'+rB+'\\b|Example Check '+rB+'\\b'));
      // The Accela link names the same permit's key.
      assert.match(await p.locator('#drawer a.pid').first().getAttribute('href'),new RegExp('ID3='+own.permitSpec(rA).accela[2]+'&'));
      await p.keyboard.press('Escape');await p.waitForSelector('#drawer.hidden',{state:'attached'});
      // Row 1,001 is drawn by Show More; tick its owner and draft an email.
      await p.locator('#listMoreBtn').click();
      await p.waitForFunction(()=>document.querySelectorAll('#list > .rec:not(.hidden):not(.rec-capped)').length===2000);
      const rowB=p.locator('.rec[data-record-id="'+B+'"]'),drafts=await catchDrafts(p);
      await rowB.locator('.cbtn').click();
      const mails=await rowB.locator('.pick').evaluateAll(els=>els.map(e=>e.getAttribute('data-email')).sort());
      assert.deepEqual(mails,own.permitSpec(rB).contacts.map(c=>c.Email).sort(),'the twin lists only its own contacts');
      await rowB.locator('.pick[data-email="own'+rB+'@example.com"]').check();
      await rowB.locator('.emailsel').click();
      await rowB.locator('.email-note',{hasText:'Permit-draft'}).waitFor();
      assert.deepEqual(drafts.map(d=>d[1].to),[['own'+rB+'@example.com']]);
      const mail=JSON.stringify(drafts[0][1]);
      assert.match(mail,new RegExp(B));assert.doesNotMatch(mail,new RegExp(A+'|own'+rA+'@'));
      // Up to 5,001 (rows are now kept outside the page): two new permits.
      st.n=5001;await refreshAll(5001);
      await whole('5,001 rows');await sameOrder('5,001 rows');
      await picksOwned('5,001 rows');
      assert.ok(await p.locator('#list > .rec').count()<5001,'above the limit only drawn rows are in the page');
      // Full Details on the twin at row 1,001, then a refresh that removes it:
      // the window says it is gone and never shows the permit now in its place.
      await p.locator('#q').fill(B);await p.waitForFunction(()=>document.querySelectorAll('#list > .rec:not(.hidden)').length===1);
      await p.locator('#list > .rec:not(.hidden) .details-btn').click();await p.waitForSelector('#drawer:not(.hidden)');
      st.opts={twins:[[rA,rB]],remove:[rB]};
      await p.evaluate(()=>document.getElementById('refreshBtn').click());
      await p.waitForFunction(()=>document.getElementById('countbar').textContent.indexOf('0 of 5000 ')===0);
      await settled();
      await p.waitForFunction(()=>/no longer in the report/.test(document.getElementById('drawer').innerText));
      text=await p.locator('#drawer').innerText();
      assert.doesNotMatch(text,new RegExp(A+'|@example\\.com|Example Check'),'nothing of another permit');
      await p.keyboard.press('Escape');await p.waitForSelector('#drawer.hidden',{state:'attached'});
      await p.locator('#q').fill('');await listed(5000);
      await whole('5,000 rows');await sameOrder('5,000 rows');await picksOwned('5,000 rows');
      // Down to 4,999 with the contacts answer delayed: the list and the
      // inspections show first, and no permit borrows another's contacts.
      let release;st.hold.contacts=new Promise(r=>{release=r;});
      st.opts={twins:[[rA,rB]],remove:[rB,4999]};
      await p.evaluate(()=>document.getElementById('refreshBtn').click());
      await listed(4999);
      await p.waitForFunction(()=>window.__own.STATE.reports.issuedInspections&&!window.__own.STATE.reports.issuedInspections.loading);
      await whole('4,999 rows, contacts still loading');
      release();await settled();
      await whole('4,999 rows, contacts in');await sameOrder('4,999 rows');
      // A failed contacts refresh keeps the last good answer; a permit added
      // meanwhile has no contacts (not another permit's) until it recovers.
      const before=new Set(specs().map(s=>s.id));
      st.fail.contacts=true;st.opts={twins:[[rA,rB]],remove:[rB,4999],add:3};st.n=4999;
      await refreshAll(5000);
      // Only a permit the last good answer never named lacks contacts: one
      // it did name keeps them (they are its own, from that answer).
      const added=specs().filter(s=>!before.has(s.id)).map(s=>s.id);
      assert.equal(added.length,1);
      st.drop={contacts:added};
      await whole('contacts failed');
      st.fail.contacts=false;st.drop={};
      await p.locator('#sourceRefresh summary').click();
      await p.locator('#sourceChoices button[data-source="issuedContacts"]').click();
      await p.waitForFunction(()=>!window.__own.STATE.reports.issuedContacts.loading&&window.__own.STATE.reports.issuedContacts.ok);
      await settled();
      await whole('contacts recovered');await sameOrder('contacts recovered');
      // Filter, sort and print reach the whole list and return to it.
      await p.locator('#queueChips [data-queue-view=nextinsp]').click();
      await p.waitForFunction(()=>document.querySelector('input[name=rt][value=nextinsp]').checked);
      const queue=await ids();
      assert.ok(queue.length>0&&queue.length<5000);
      assert.deepEqual(queue,order(specs()).filter(id=>queue.includes(id)),'a queue keeps the list order');
      await p.locator('#queueChips [data-queue-view=nextinsp]').click();
      await p.waitForFunction(()=>document.querySelector('input[name=rt][value=issued]').checked);
      await listed(5000);
      const first=(await ids())[0];
      await p.locator('.rec:not(.hidden):not(.rec-capped) .age').first().click();
      await p.waitForFunction(f=>window.__own.rows().filter(r=>!r.classList.contains('hidden'))[0].getAttribute('data-record-id')!==f,first);
      await p.locator('.rec:not(.hidden):not(.rec-capped) .age').first().click();
      await p.waitForFunction(f=>window.__own.rows().filter(r=>!r.classList.contains('hidden'))[0].getAttribute('data-record-id')===f,first);
      await sameOrder('sorted back');
      await p.emulateMedia({media:'print'});
      await p.waitForFunction(()=>Array.from(document.querySelectorAll('#list > .rec')).filter(r=>getComputedStyle(r).display!=='none').length===5000);
      const printed=await p.evaluate(()=>Array.from(document.querySelectorAll('#list > .rec')).filter(r=>getComputedStyle(r).display!=='none').map(r=>r.getAttribute('data-record-id')));
      assert.deepEqual(printed,order(specs()),'print lists every permit in order');
      await p.emulateMedia({media:'screen'});
      // Copy List: every row, each with its own staff.
      // (captureMail records the clipboard text in window.__clip.)
      const clips=await p.evaluate(()=>window.__clip.length);
      await p.locator('#copyListBtn').click();await p.waitForFunction(n=>window.__clip.length>n,clips);
      const lines=(await p.evaluate(()=>window.__clip[window.__clip.length-1])).split('\r\n').slice(1).map(l=>l.split('\t'));
      const staff=new Map(specs().map(s=>[s.id,s.staff]));
      assert.equal(lines.length,5000);
      for(const l of lines)assert.equal(l[3],staff.get(l[0]),l[0]+' is copied with its own staff');
      assert.equal(lines[lines.length-1][0],order(specs())[4999]);
      // The warm page equals a clean load of the same answers.
      // A row is drawn when it comes near the screen, so how many are drawn at
      // once depends on timing: scroll until the first 50 are, then compare them all.
      // By textContent: innerText is empty for a row the browser skips off screen
      // (content-visibility), which depends on the window and its fonts.
      const draw50=async()=>{
        for(let tries=0;tries<100;tries++){
          const left=await p.evaluate(()=>{const e=Array.from(document.querySelectorAll('#list > .rec:not(.hidden):not(.rec-capped)')).slice(0,50).find(e=>!e.textContent.trim());
            if(e)e.scrollIntoView({block:'center'});return !!e;});
          if(!left)break;
          await p.waitForTimeout(50);
        }
        await p.evaluate(()=>window.scrollTo(0,0));
      };
      const snap=async()=>(await draw50(),{count:await p.locator('#countbar').innerText(),
        chips:await p.locator('#queueChips [data-queue-view]').evaluateAll(els=>els.map(b=>b.getAttribute('data-queue-view')+' '+b.innerText.replace(/\s+/g,' ').trim())),
        ids:await ids(),facts:await facts(),
        drawn:await p.locator('#list > .rec:not(.hidden):not(.rec-capped)').evaluateAll(els=>els.slice(0,50).map(e=>e.getAttribute('data-record-id')+' | '+e.textContent.replace(/\s+/g,' ').trim()))});
      const warm=await snap();
      await p.reload();await count(p,4);await idle();
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await listed(5000);await settled();
      const clean=await snap();
      assert.deepEqual([warm.drawn.length,warm.drawn.filter(t=>/\| $/.test(t))],[50,[]],'fifty rows, each drawn');
      assert.deepEqual(warm,clean,'the refreshed page and a clean load agree');
      assert.ok(clean.ids.includes(LAST)||st.opts.remove.includes(last));
    });

    // IWF-D (7.38): while only the search words change, a pass reuses each
    // row's view membership and queue/staff answers (termFreeRows,
    // 80-filtering.js). Whatever it reuses, every list must equal the rules
    // worked out from the inputs (tools/perf_baseline.cjs issuedExpect): rapid
    // replacement and clearing, deep and empty searches, a staff filter and a
    // queue changed mid-search, and a refresh; and typing asks for nothing.
    await scenario("IWF-D: search with reused row answers lists exactly what the rules say through rapid typing, staff and queue changes and a refresh, and fetches nothing", async p=>{
      const {issuedExpect}=require('../perf_baseline.cjs');
      const scale=require('../scale_audit.cjs');
      let n=600;
      const html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8').replace(/\}\)\(\);\s*<\/script>/,
        'window.__sr={STATE:STATE,rows:listRows,passes:0};var __pf=perfFilter;perfFilter=function(ms){window.__sr.passes++;return __pf(ms);};})();</script>');
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:html}));
      const db=(name,schema,build)=>p.route('**/db/'+name+'.xml',r=>r.fulfill({contentType:'application/xml',
        headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':schema},body:build(n)}));
      await db('issued','3',scale.issuedXml);await db('issued_contacts','1',scale.issuedContactsXml);await db('issued_inspections','1',scale.issuedInspectionsXml);
      const asked=[];p.on('request',q=>{if(/\.xml(\?|$)/.test(q.url()))asked.push(q.url());});
      const ids=()=>p.evaluate(()=>window.__sr.rows().filter(r=>!r.classList.contains('hidden')).map(r=>r.getAttribute('data-record-id')));
      // Settled: no search timer can still fire, and the count says the list.
      const settle=async()=>{const b=await p.evaluate(()=>window.__sr.passes);await p.waitForTimeout(300);
        await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);return b;};
      const expectList=async(what,want)=>{await settle();
        assert.deepEqual(await ids(),want,what);
        assert.match(await p.locator('#countbar').innerText(),new RegExp('^'+want.length+' of '),what+': the count');
        if(want.length)assert.equal(await p.locator('#list > .rec:not(.hidden):not(.rec-capped)').first().getAttribute('data-record-id'),want[0],what+': the first row');};
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(n=>document.getElementById('countbar').textContent.indexOf(n+' of '+n)===0,n);
      await settle();
      let want=issuedExpect(n,new Date());
      const both=(a,b)=>a.filter(id=>b.includes(id));
      // Rapid replacement: each fill replaces the last before its pass runs.
      const before=asked.length;
      for(const t of ['E','Ex','Example','Example Inspector','Example Inspector 7'])await p.locator('#q').fill(t);
      await expectList('typed fast',want.search('Example Inspector 7'));
      await p.locator('#q').fill('');await p.locator('#q').fill('pat1');await p.locator('#q').fill('');
      await expectList('cleared fast',want.all);
      for(const t of ['Synthetic issued permit 599','zz9 no such permit','approved example framing','']){
        await p.locator('#q').fill(t);await expectList('search "'+t+'"',t?want.search(t):want.all);
      }
      // A staff filter ticked mid-search is applied to the reused rows.
      await p.locator('#q').fill('Example Builder 1');
      await expectList('before the staff filter',want.search('Example Builder 1'));
      await openFilters(p);
      await p.locator('.f-rev[value="Example Inspector 7"]').locator('..').click();
      await expectList('search and staff',both(want.search('Example Builder 1'),want.staff('Example Inspector 7')));
      await p.locator('#q').fill('pat 7');
      await expectList('new words, same staff',both(want.search('pat 7'),want.staff('Example Inspector 7')));
      await p.locator('.f-rev[value="Example Inspector 7"]').locator('..').click();
      await expectList('staff filter off',want.search('pat 7'));
      // A queue picked mid-search.
      await p.locator('#queueChips [data-queue-view=nextinsp]').click();
      await expectList('queue and search',both(want.queues.nextinsp,want.search('pat 7')));
      await p.locator('#q').fill('');
      await expectList('queue alone',want.queues.nextinsp);
      await p.locator('#queueChips [data-queue-view=nextinsp]').click();
      await p.locator('#q').fill('pat 7');
      await expectList('back to the whole list',want.search('pat 7'));
      assert.equal(asked.length,before,'typing, filters and queues fetch nothing');
      // A refresh with more permits: the reused answers belong to the old
      // snapshot and are not used for the new one.
      n=630;want=issuedExpect(n,new Date());
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled&&window.__sr.STATE.reports.issued.ok);
      await expectList('after a refresh',want.search('pat 7'));
      await p.locator('#q').fill('Synthetic issued permit 62');
      await expectList('a new permit found',want.search('Synthetic issued permit 62'));
    });

    await scenario("intake review: the filed clock stays independent of a joined review's intake date",async p=>{
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8');
      // 6.96: a main-report row with no review (a Building Code, Zoning or Sign/Letter one would leave every Online Permits queue).
      const joined=xml.replace('</Details_Collection>','<Details RECORD_ID="BLDRES-2099-00201" Intake_STATUS_DATE="2026-12-08T00:00:00" /></Details_Collection>');
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:joined}));
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#queueChips [data-queue-view=intake]').click();await count(p,1);
      const row=p.locator('.rec[data-record-id="BLDRES-2099-00201"]');
      assert.equal(await row.locator('.rec-date').textContent(),'12/07/2026');
      assert.equal(await row.getAttribute('data-age'),await row.getAttribute('data-itk-startdays'));
      assert.notEqual(await row.getAttribute('data-age'),await row.getAttribute('data-intake-days'));
    });

    await scenario("intake review: downloaded and failed copies do not become live trend samples; stored counts render safely",async p=>{
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8');
      let fail=false;
      await p.route('**/db/intake.xml',r=>r.fulfill(fail?{status:503,body:'synthetic outage'}:
        {contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#fileInput').setInputFiles({name:'synthetic-intake.xml',mimeType:'application/xml',buffer:Buffer.from(body)});
      await p.waitForFunction(()=>/Online Intake: ready[^\n]*source downloaded file/.test(document.getElementById('supportSummary').textContent));
      assert.equal(await p.evaluate(()=>localStorage.getItem('permit-dash-intake-trend')),null);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const history=await p.evaluate(()=>localStorage.getItem('permit-dash-intake-trend'));
      assert.deepEqual(Object.values(JSON.parse(history)),[[1,3,1,0]]);
      fail=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.evaluate(()=>localStorage.getItem('permit-dash-intake-trend')),history);
      await p.locator('#queueChips [data-queue-view=intake]').click();await count(p,1);
      await p.evaluate(()=>localStorage.setItem('permit-dash-intake-trend',JSON.stringify({'2026-12-12':[1,2,'<img src=x onerror=alert(1)>']})));
      await p.locator('#metricsBtn').click();
      assert.equal(await p.locator('#metricsPanel img').count(),0);
      assert.match(await p.locator('#metricsPanel').innerText(),/No counts yet/);
      fail=false;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#metricsPanel').innerText(),/Intake Task Still Open: 1/);
    });

    await scenario("6.51: Online Permits shows Intake, Needs Information and Ready To Issue chips; intake has its own source, the record status and one entry per contact", async p=>{
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8');
      let hits=0;
      await p.route('**/db/intake.xml',r=>{hits++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits,0,'not loaded with Building Code');
      const tab=p.locator('input[name=rt][value=issue]').locator('..');
      assert.equal((await tab.innerText()).trim(),'Online Permits');
      await tab.click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits,1,'the Online Permits tab loads the intake source for its chips');
      const chip=id=>p.locator('#queueChips [data-queue-view="'+id+'"]');
      await p.waitForFunction(()=>/^1\s*Intake/.test((document.querySelector('#queueChips [data-queue-view=intake]')||{}).innerText||''));
      assert.deepEqual((await p.locator('#queueChips [data-queue-view]').allInnerTexts()).map(t=>t.replace(/^[\d\u2026\u2013]+\s*/,'')),
        ['Intake','Needs Information','At Permit Issuance','Intake Task Still Open']);
      assert.match(await chip('needinfo').innerText(),/^3/);
      assert.equal(await chip('issue').getAttribute('aria-pressed'),'true');
      assert.equal(await p.locator('.rec[data-record-id="BLDRES-2099-00201"]:not(.hidden)').count(),0);
      await chip('intake').click();await count(p,1);
      assert.equal(await p.locator('input[name=rt][value=intake]').isChecked(),true);
      assert.match(await tab.getAttribute('class'),/is-current/);
      // D-99: every record of Needs Information falls in one group, so no card repeats the chip.
      const noCards=async()=>assert.equal(await p.locator('#cardsArea').isVisible(),false);
      const r1=p.locator('.rec[data-record-id="BLDRES-2099-00201"]');
      assert.match(await r1.innerText(),/New Submission/);
      assert.match(await r1.innerText(),/Contact/);
      // 6.53: the intake emails, and the daily counts in Metrics.
      await r1.locator('.cbtn').click();assert.equal(await r1.locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');
      assert.deepEqual((await r1.locator('.tmpl-opt:visible').allInnerTexts()).map(s=>s.trim()),['Blank Email']);
      await r1.locator('.cbtn').click();
      await p.locator('#metricsBtn').click();
      assert.match(await p.locator('#metricsPanel').innerText(),/Daily Counts On This Computer[\s\S]*Intake Task Still Open: 1/);
      assert.deepEqual(Object.values(await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-intake-trend')))),[[1,3,1,0]]);
      await p.locator('#metricsBtn').click();
      await chip('needinfo').click();await count(p,3);
      await noCards();
      await (await openDetails(p.locator('.rec[data-record-id="BLDRES-2099-00202"]'))).click();
      const sec=p.locator('#drawer [data-section=intake]');
      assert.match(await sec.innerText(),/Add'l Info Req'd[\s\S]*Pending Payment[\s\S]*Need site plan/);
      await p.locator('#drawerClose').click();
      assert.equal(await p.locator('.rec:not(.hidden) .track.on-line .st-warn').count(),3);
      const ages=()=>p.locator('.rec:not(.hidden)').evaluateAll(rows=>rows.map(r=>Number(r.dataset.age)));
      const descending=await ages();
      assert.deepEqual(descending,descending.slice().sort((a,b)=>b-a));
      await p.locator('.rec:not(.hidden) .age').first().click();
      assert.deepEqual(await ages(),descending.slice().reverse());
      await chip('intakeother').click();await count(p,1);
      const withdrawn=p.locator('.rec[data-record-id="BLDRES-2099-00204"]');
      assert.equal(await withdrawn.locator('.track.on-line .st-pill').innerText(),'Withdrawn');
      assert.doesNotMatch(await withdrawn.innerText(),/New Submission/);
      await p.locator('#queuePreset').selectOption('online-unassigned');await count(p,1);
      assert.equal(await p.locator('#queuePreset').inputValue(),'online-unassigned');
      assert.equal(await chip('intakeother').getAttribute('aria-pressed'),'true');
      await p.locator('#queuePreset').selectOption('all');   // the same queue, without Unassigned
      assert.equal(await chip('intakeother').getAttribute('aria-pressed'),'true');
      await openFilters(p);
      await p.locator('#histGroupList label[data-view="intakeother"]').filter({hasText:'Withdrawn'}).click();
      await count(p,1);
      assert.match(await p.locator('#activeFilters').innerText(),/Record Status: Withdrawn/);
      await p.locator('#clearFilters').click();
      await p.locator('#moreFilters').click();
      await (await openDetails(withdrawn)).click();
      assert.doesNotMatch(await p.locator('#drawer').innerText(),/new submission|this review is done/i);
      await p.locator('#drawerClose').click();
      // D-16: the pill is the record status; the line under the row gives the Intake status, and there is none when that is blank.
      assert.equal(await withdrawn.locator('.track.on-line .st-pill').innerText(),'Withdrawn');
      assert.equal(await withdrawn.locator('.trk-c').count(),0,'a blank Intake status adds no line');
      assert.doesNotMatch(await withdrawn.innerText(),/(Record|Intake) status/);
      // Back to Ready To Issue: the intake records are not listed there.
      await chip('issue').click();
      assert.equal(await p.locator('input[name=rt][value=issue]').isChecked(),true);
      assert.equal(await p.locator('.rec[data-record-id="BLDRES-2099-00201"]:not(.hidden)').count(),0);
      // The Queue list still offers every queue by name.
      assert.equal(await p.locator('#queuePreset option[value="view:intake"]').textContent(),'Intake');
      await p.locator('#queueChips [data-queue-view=intake]').click();await count(p,1);
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,4);
      assert.equal(await p.locator('.rec[data-record-id^="BLD"][data-record-id$="-00201"]').count(),0);
    });

    await scenario("D-101: trade permits waiting for a building permit are in Intake on a card of their own; Copy List pastes links", async p=>{
      const link=(n,state,status)=>'BLDNCC-2099-'+n+'~'+state+'~'+status+'~99BLD~00000~'+n;
      const row=(id,status,more)=>'<Details RecordID="'+id+'" RecordGroup="Permitting" RecordType="Building" RecordStatus="'+status+'" FiledDate="2026-12-01T00:00:00" Address="1 EXAMPLE ST" OtherOpenCount="0" AccelaID1="99XX1" AccelaID2="00000" AccelaID3="'+id.slice(-5)+'" '+more+'/>';
      const one=(n,state,status)=>'BuildingCount="1" BuildingPermits="'+link(n,state,status)+'"', none='BuildingCount="0" BuildingPermits=""';
      let issued=false;
      const body=()=>'<Report xmlns="DashboardOnlineIntake" Name="DashboardOnlineIntake"><Intake><Details_Collection>'+
        row('BLDRES-2099-00301','Online Submittal',none)+
        row('BLDNCH-2099-00302','In Process',issued?one('00310','I','Issued'):one('00310','W','In Process'))+
        row('BLDNCE-2099-00303','In Process',one('00311','I','Issued'))+
        row('BLDNCP-2099-00304','In Process',none)+'</Details_Collection></Intake></Report>';
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body:body()}));
      await p.addInitScript(()=>{window.__html=[];
        Object.defineProperty(navigator,'clipboard',{value:{write:async items=>{for(const t of ['text/html','text/plain'])window.__html.push(await (await items[0].getType(t)).text());}}});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.locator('#queueChips [data-queue-view=intake]').click();await count(p,3);
      const cards=async()=>(await p.locator('.card:visible').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim());
      assert.deepEqual(await cards(),['1 Waiting On Building Permit','1 New Submissions','1 Building Permit Issued']);
      const waits=p.locator('.rec[data-record-id="BLDNCH-2099-00302"]');
      assert.match(await waits.innerText(),/Waiting On Building Permit[\s\S]*Building permit not issued: BLDNCC-2099-00310 \(In Process\)/);
      assert.match(await waits.locator('.trk-c a.pid').getAttribute('href'),/ID1=99BLD&ID2=00000&ID3=00310/);
      assert.equal(await waits.locator('.age.is-alert, .age-alert').count(),0);
      await p.locator('.f-cat[value="In Line For Initial Review"]').locator('..').click();await count(p,1);
      assert.equal(await waits.isVisible(),true);
      // The pasted table: the number is the same link as in the list; the text has none.
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>window.__html.length===2);
      const [html,text]=await p.evaluate(()=>window.__html);
      assert.equal(await p.evaluate(h=>new DOMParser().parseFromString(h,'text/html').querySelector('td a').href,html),await waits.locator('a.pid').first().evaluate(a=>a.href));
      assert.match(text,/BLDNCH-2099-00302\t1 EXAMPLE ST\t.*Waiting On Building Permit — BLDNCC-2099-00310/);assert.doesNotMatch(text,/https?:/);
      await (await openDetails(waits)).click();
      assert.match(await p.locator('#drawerBody').innerText(),/Building Permit\s+BLDNCC-2099-00310: not issued \(In Process\)/);
      assert.doesNotMatch(await p.locator('#drawer').innerText(),/new submission/i,'an In Process permit');
      await p.locator('#drawerClose').click();
      await p.locator('.f-cat[value="In Line For Initial Review"]').locator('..').click();await count(p,3);
      // The building permit is issued: still in Intake, on the card that says so.
      issued=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,3);
      assert.deepEqual(await cards(),['0 Waiting On Building Permit','1 New Submissions','2 Building Permit Issued']);
      await p.locator('#queueChips [data-queue-view=intakeother]').click();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'BLDNCP-2099-00304');
    });

    await scenario("Online Permits: Records with the Intake Task Still Open follow the Days column, whatever their record status", async p=>{
      // 7.42: staff saw 45, 449, 449, 449, 0 under "Newest First": the rows
      // were sorted by record status first, with nothing marking a group.
      const item=(id,status,filed)=>'<Details RecordID="BLD-DEMO-'+id+'" RecordGroup="Permitting" RecordType="Building" RecordStatus="'+status+'" FiledDate="'+filed+'" />';
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8').replace('</Details_Collection>',
        item('A','Closed','2026-11-02')+item('B','Expired','2025-03-10')+item('C','Expired','2025-03-11')+
        item('D','In Process','2026-12-07')+item('E','Closed','2024-06-03')+'</Details_Collection>');
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.locator('#queueChips [data-queue-view="intakeother"]').click();await count(p,6);
      const days=()=>p.locator('.rec:not(.hidden)').evaluateAll(rows=>rows.map(r=>Number(r.dataset.age)));
      for (const dir of ['1','-1']) {
        if (dir==='-1') await p.locator('.rec:not(.hidden) .age').first().click();   // the queue opens newest first
        const shown=await days(), sorted=shown.slice().sort((a,b)=>dir==='1'?a-b:b-a);
        assert.deepEqual(shown,sorted,dir);
        const statuses=await p.locator('.rec:not(.hidden) .track.on-line .st-pill').allInnerTexts();
        assert.notDeepEqual(statuses,statuses.slice().sort(),'not grouped by status');
      }
      await p.locator('#queueChips [data-queue-view="issue"]').click();
      assert.match(await p.locator('#queueChips [data-queue-view="intakeother"]').getAttribute('title'),/Close its Intake task only if the permit has moved on/);
    });

    await scenario("Online Permits: newest first puts December 24 above December 23, though a holiday gives both 0 days", async p=>{
      await p.clock.setFixedTime(new Date(2026,11,27,11,42,0));
      const item=(id,filed)=>'<Details RecordID="BLD-DEMO-'+id+'" RecordGroup="Permitting" RecordType="Building" RecordStatus="Online Submittal" FiledDate="'+filed+'" />';
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8').replace(/<Details [^>]*\/>/g,'').replace('</Details_Collection>',
        item('A','2026-12-23')+item('B','2026-12-23')+item('C','2026-12-24')+item('D','2026-12-24')+item('E','2026-12-22')+'</Details_Collection>');
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.locator('#queueChips [data-queue-view="intake"]').click();await count(p,5);
      const shown=()=>p.locator('.rec:not(.hidden)').evaluateAll(rows=>rows.map(r=>r.dataset.recordId.slice(-1)+r.dataset.age).join(' '));
      assert.equal(await shown(),'E1 A0 B0 C0 D0');
      await p.locator('.rec:not(.hidden) .age').first().click();assert.equal(await shown(),'C0 D0 A0 B0 E1');
    });

    await scenario("Online Permits: cleanup status groups, unassigned staff, saved filters and copied rows agree", async p=>{
      const item=(id,status,assigned)=>'<Details RecordID="BLD-DEMO-'+id+'" RecordGroup="Permitting" RecordType="Building" RecordStatus="'+status+'" AssignedTo="'+assigned+'" FiledDate="2026-10-01" />';
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8').replace('</Details_Collection>',
        item('A','Issued','Sample Clerk')+item('B','Issued','')+item('C','Closed','')+'</Details_Collection>');
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body}));
      await p.addInitScript(()=>{
        localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'intakeother',groups:['Issued'],preset:'online-unassigned'}));
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
          write:async items=>{window.cleanupCopy=await (await items[0].getType('text/plain')).text();}
        }});
      });
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'BLD-DEMO-B');
      assert.match(await p.locator('#countbar').innerText(),/1 of 4/);
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>window.cleanupCopy);
      const copied=await p.evaluate(()=>window.cleanupCopy);
      assert.match(copied,/Issued — Intake still open/);
      assert.doesNotMatch(copied,/BLD-DEMO-A|New Submission|Withdrawn/i);
      await p.locator('#queuePreset').selectOption('all');await count(p,2);
      await p.locator('#clearFilters').click();await count(p,4);
      assert.deepEqual(await p.locator('.rec:not(.hidden) .track.on-line .st-pill').allInnerTexts(),['Closed','Issued','Issued','Withdrawn']);
      for (const width of [1920,1536,390]) {
        await p.setViewportSize({width,height:860});await noSidewaysScroll(p,'cleanup '+width);
      }
    });

    await scenario("Online Permits: Active workflow failure blocks rows and exports until retry, including after a retained refresh", async p=>{
      let fail=true;
      await p.route('**/ssrs.xml',r=>r.fulfill(fail?{status:503,body:'Synthetic outage'}:{contentType:'application/xml',body:xml}));
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},
        body:fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8')}));
      await p.addInitScript(()=>localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'intake'})));
      const retry=p.locator('#onlineRetry');
      const blocked=async()=>{
        await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled && document.getElementById('onlineRetry').offsetWidth);
        assert.equal(await p.locator('.rec:not(.hidden)').count(),0);
        assert.ok(await p.locator('#copyListBtn').isDisabled());
        assert.ok(await p.locator('#cardsArea').isHidden());
        assert.deepEqual(await p.locator('#queueChips .subchip-n').allTextContents(),Array(4).fill('–'));
      };
      await p.goto(origin);await blocked();
      fail=false;await retry.click();await count(p,1);
      assert.ok(await p.locator('#copyListBtn').isEnabled());
      assert.match(await p.locator('#queueChips [data-queue-view=intake] .subchip-n').innerText(),/^1$/);
      fail=true;await p.locator('#refreshBtn').click();await blocked();
      fail=false;await retry.click();await count(p,1);
    });

    await scenario("6.55: opening straight on Intake, the Ready To Issue chip waits for the main report and never counts Building Code permits", async p=>{
      const main=(id, review)=>'<Details RECORD_ID="'+id+'" ADDR_LINE="9 Example St" DESCRIPTION="Porch" Intake_STATUS_DATE="2026-11-02T00:00:00" BALANCE_DUE="0" ACTIVE_WORKFLOW="Permit Issuance" '+review+' />';
      let release;const gate=new Promise(r=>{release=r;});let mainHits=0;
      await p.route('**/ssrs.xml',async r=>{mainHits++;await gate;await r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',
        main('BLDRES-2026-0951','PlanReview_STATUS="Approved" ZoningReview_STATUS="Approved"')+'</Details_Collection>')});});
      const row=(id)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" Address="9 EXAMPLE ST" Balance="0.00" FeeItems="1" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},
        body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+row('BLDRES-2026-0951')+row('BLDRES-2026-0952')+row('ZONRES-2026-0953')+'</Details_Collection></Issuance></Report>'}));
      // 6.95: the zoning permit (ZONRES) is never counted either: Online Permits lists BLD permits only.
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8');
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body}));
      await p.addInitScript(()=>{
        localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'intake'}));
        // Every number the Ready To Issue chip ever shows.
        window.__issueChip=[];
        new MutationObserver(()=>{const c=document.querySelector('#queueChips [data-queue-view=issue] .subchip-n');
          if (c && window.__issueChip[window.__issueChip.length-1]!==c.textContent) window.__issueChip.push(c.textContent);}).observe(document,{subtree:true,childList:true,characterData:true});
      });
      await p.goto(origin);
      await p.waitForFunction(()=>document.querySelector('input[name=rt][value=intake]').checked);
      for (let i=0;i<100&&!mainHits;i++) await p.waitForTimeout(50);
      assert.ok(mainHits>0,'the intake queue loads the main report for the Ready To Issue count');
      release();
      await p.waitForFunction(()=>/^1\s*At Permit Issuance/.test((document.querySelector('#queueChips [data-queue-view=issue]')||{}).innerText||''));
      const seen=await p.evaluate(()=>window.__issueChip);
      assert.ok(!seen.includes('2') && !seen.includes('3'), 'Ready To Issue never counted the Building Code or zoning permit: '+seen.join(','));
      assert.equal(seen[seen.length-1],'1');
    });

    await scenario("TRIAL-43: at Permit Issuance, Not Required reviews move a permit between views; lists, chips, cards, Metrics, search and saved filters agree", async p=>{
      const N=n=>'BLDRES-2099-0880'+n, NR='Not Required';
      const main=(id,plan,zon)=>'<Details RECORD_ID="'+id+'" ADDR_LINE="9 Routing St" DESCRIPTION="Routing" Intake_STATUS_DATE="2026-11-02T00:00:00" BALANCE_DUE="0" ACTIVE_WORKFLOW="Permit Issuance"'+
        (plan===null?'':' PlanReview_STATUS="'+plan+'"')+(zon===null?'':' ZoningReview_STATUS="'+zon+'"')+' />';
      // 1 both Not Required, 2 only Zoning, 3 Building Code approved, 4 Zoning open, 5 both approved.
      const mains=[main(N(1),NR,NR),main(N(2),null,NR),main(N(3),'Approved',NR),main(N(4),NR,'Assigned for Review'),main(N(5),'Approved','Approved')].join('');
      const row=(id,none)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance"'+(none?' NoReview="Y" NoReviewReason="not_required"':'')+' Address="9 ROUTING ST" Balance="0" FeeItems="1" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />';
      let mode='late',mainFails=false,release;const gate=new Promise(r=>{release=r;});
      const bare=xml.replace(/<Details [^>]*\/>/g,'');
      await p.route('**/ssrs.xml',r=>mainFails?r.fulfill({status:503,body:'Synthetic outage'}):r.fulfill({contentType:'application/xml',body:bare.replace('</Details_Collection>',mains+'</Details_Collection>')}));
      await p.route('**/db/issuance.xml',async r=>{
        if (mode==='late') await gate;
        if (mode==='fail') return r.fulfill({status:503,body:'Synthetic outage'});
        return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},
          body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+[1,2,3,4,5].map(n=>row(N(n),n<3)).join('')+'</Details_Collection></Issuance></Report>'});});
      const shown=async()=>(await p.locator('.rec[data-record-id^="BLDRES-2099-088"]:not(.hidden)').evaluateAll(a=>a.map(x=>+x.getAttribute('data-record-id').slice(-1)))).sort().join('');
      const open=async v=>{await p.locator('input[name=rt][value='+v+']').locator('..').click();await p.waitForFunction(x=>document.querySelector('input[name=rt][value='+x+']').checked,v);};
      const lists=async(plan,zon,issue)=>{
        await open('plan');assert.equal(await shown(),plan,'Building Code');
        assert.equal(await p.locator('.card[data-cat="Permit Ready To Issue"] .card-n').innerText(),String(plan.length),'card');
        await p.locator('#metricsBtn').click();
        assert.match(await p.locator('#metricsPanel').innerText(),new RegExp('^'+plan.length+'\\nAt Permit Issuance','m'));await p.locator('#metricsBtn').click();
        await open('zon');assert.equal(await shown(),zon,'Zoning');
        await open('issue');assert.equal(await shown(),issue,'At Permit Issuance');};
      await p.goto(origin);
      await p.waitForFunction(()=>document.querySelectorAll('.rec[data-record-id^="BLDRES-2099-088"]').length===5);
      await lists('135','1245','');                       // issuance is late: nothing has gone
      release();mode='ok';
      await p.waitForFunction(()=>/^2\s*At Permit Issuance/.test((document.querySelector('#queueChips [data-queue-view=issue]')||{}).innerText||''));
      assert.equal(await shown(),'12');
      await lists('35','45','12');
      assert.match(await p.locator('.rec[data-record-id="'+N(1)+'"]').innerText(),/Ready To Issue/);
      // Search all views names the queues, not the review views.
      await p.locator('#q').fill(N(1));await p.locator('#qAll').check();await p.locator('#searchAll .sa-summary').waitFor();
      assert.deepEqual((await p.locator('#searchAll .sa-open').evaluateAll(a=>a.map(x=>x.getAttribute('data-view')))).sort(),['issue']);
      await p.locator('#qAll').uncheck();await p.locator('#q').fill('');
      const refresh=async()=>{await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);};
      mode='fail';await open('issue');await refresh();    // the kept copy: still listed, never ready
      await p.waitForFunction(id=>/Needs Verification/.test(document.querySelector('.rec[data-record-id="'+id+'"]').innerText),N(1));
      await lists('35','45','12');
      mode='ok';mainFails=true;await refresh();           // the queues are unverified: back in the review views
      await lists('135','1245','');
      mainFails=false;await refresh();
      await lists('35','45','12');
      // A saved Building Code filter opens on the same list as the view.
      await p.evaluate(()=>localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'plan',cats:['Permit Ready To Issue']})));
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.waitForFunction(()=>document.querySelectorAll('.rec[data-record-id^="BLDRES-2099-088"]:not(.hidden)').length===2);
      assert.equal(await shown(),'35');
    });

    await scenario("6.45: reviewer names and status cards follow the view; Ready To Issue leaves out Building Code and Zoning permits", async p=>{
      const main=(id, review)=>'<Details RECORD_ID="'+id+'" ADDR_LINE="9 Example St" DESCRIPTION="Porch" Intake_STATUS_DATE="2026-11-02T00:00:00" BALANCE_DUE="0" ACTIVE_WORKFLOW="Permit Issuance" '+review+' />';
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',
        main('BLDRES-2026-0951','PlanReview_STATUS="Approved" ZoningReview_STATUS="Approved"')+main('BLDRES-2026-0952','ZoningReview_STATUS="Approved"')+'</Details_Collection>')}));
      const row=(id)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" Address="9 EXAMPLE ST" Balance="0.00" FeeItems="1" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},
        body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+row('BLDRES-2026-0951')+row('BLDRES-2026-0952')+row('BLDRES-2026-0953')+'</Details_Collection></Issuance></Report>'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const names=()=>p.locator('#reviewerList .revpill:not(.hidden)').allInnerTexts().then(a=>a.map(t=>t.trim()).sort());
      const plan=await names();
      await p.locator('input[name=rt][value=zon]').locator('..').click();
      await p.waitForFunction(()=>document.querySelector('input[name=rt][value=zon]').checked);
      const zon=await names();
      assert.ok(zon.some(n=>!plan.includes(n)) || plan.some(n=>!zon.includes(n)), plan.join('|')+' / '+zon.join('|'));
      // Every name offered in a view lists something there.
      await openFilters(p);
      for (const [view, list] of [['plan', plan], ['zon', zon]]) {
        await p.locator('input[name=rt][value='+view+']').locator('..').click();
        for (const n of list) {
          const pill=p.locator('.f-rev[value="'+n+'"]').locator('..');
          await pill.click();
          await p.waitForFunction(()=>!/^0 of/.test(document.getElementById('countbar').textContent));
          await pill.click();
        }
      }
      // Zoning: no At Permit Issuance card. Historic: no Has Approved Tasks or Permit Ready To Issue.
      await p.locator('input[name=rt][value=zon]').locator('..').click();
      assert.equal(await p.locator('.card[data-cat="Permit Ready To Issue"]').isVisible(), false);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      assert.equal(await p.locator('.card[data-cat="Permit Ready To Issue"]').isVisible(), false);
      assert.equal(await p.locator('.card[data-cat="Approved \u2013 Awaiting Other Review"]').isVisible(), false);
      // Ready To Issue: the permits Building Code (6.45) and Zoning (6.96) list are left out.
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="BLDRES-2026-0953"]:not(.hidden)'));
      assert.equal(await p.locator('.rec[data-record-id="BLDRES-2026-0951"]').isVisible(), false);
      assert.equal(await p.locator('.rec[data-record-id="BLDRES-2026-0952"]').isVisible(), false);
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="BLDRES-2026-0951"]:not(.hidden)'));
    });

    await scenario("D-125 (7.87): a permit without a licensed professional is under Needs Professional, in Online Permits and Building Code, until one is added", async p=>{
      await p.clock.install({time:new Date('2026-12-08T14:00:00Z')});
      let pros='0';
      const row=(id,balance,n)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" Address="9 Example St" Balance="'+balance+'" FeeItems="2" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="'+n+'" />';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:
        '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('BLDELE-2099-00711','0.00',pros)+row('BLDELE-2099-00712','40.00',pros)+row('BLDELE-2099-00713','0.00','1')+row('BLDNRC-2099-00714','0.00',pros)+
        '</Details_Collection></Issuance></Report>'}));
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',
        '<Details RECORD_ID="BLDNRC-2099-00714" ACTIVE_WORKFLOW="Permit Issuance" PlanReview_STATUS="Approved" PlanReview_ACTION_BY_NAME_FML="Pat Example" ADDR_LINE="9 Example St" DESCRIPTION="Synthetic addition" /></Details_Collection>')}));
      await p.goto(origin);await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,3);
      const said=async id=>(await p.locator('.rec[data-record-id="'+id+'"]').innerText()).replace(/\s+/g,' ');
      const cards=async()=>(await p.locator('#cardsArea .card:visible').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim());
      assert.deepEqual(await cards(),['0 Waiting On Building Permit','0 Needs Verification','2 Needs Professional','0 Balance Due','1 Ready To Issue']);
      assert.match(await said('BLDELE-2099-00711'),/Needs Professional/);assert.doesNotMatch(await said('BLDELE-2099-00711'),/Ready To Issue|No licensed/i);
      assert.match(await said('BLDELE-2099-00712'),/Needs Professional \$40/);
      const card=p.locator('#cardsArea .card:visible',{hasText:'Needs Professional'});
      await card.click();await count(p,2);
      if(process.env.SMOKE_SHOT)await p.screenshot({path:process.env.SMOKE_SHOT+'-online.png'});
      await p.locator('.rec[data-record-id="BLDELE-2099-00711"] button',{hasText:'Full Details'}).click();
      assert.match((await p.locator('#drawer').innerText()).replace(/\s+/g,' '),/Needs Professional.*Add the licensed professional/);
      await p.keyboard.press('Escape');await card.click();await count(p,3);
      await p.locator('input[name=rt][value=plan]').locator('..').click();await p.locator('.rec[data-record-id="BLDNRC-2099-00714"]:not(.hidden)').waitFor();
      assert.match(await said('BLDNRC-2099-00714'),/Needs Professional/);
      const stage=p.locator('#cardsArea .card:visible',{hasText:'At Permit Issuance'});
      await stage.click();
      const chip=p.locator('.subchip:visible',{hasText:'Needs Professional'});
      assert.equal((await chip.innerText()).replace(/\s+/g,' ').trim(),'1 Needs Professional');
      await chip.click();await count(p,1);
      if(process.env.SMOKE_SHOT)await p.screenshot({path:process.env.SMOKE_SHOT+'-plan.png'});
      await chip.click();
      pros='1';await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>/Ready To Issue/.test(document.querySelector('.rec[data-record-id="BLDNRC-2099-00714"]').innerText));
      assert.equal(await chip.count(),0);
    });

    await scenario("D-97 (7.66): a trade permit waits for its building permit in every view, on its own card, with the building permit's link", async p=>{
      await p.clock.install({time:new Date('2026-12-08T14:00:00Z')});
      const row=(id,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" AssignedTo="Counter Staff" Address="9 Example St" Balance="0.00" FeeItems="2" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" '+extra+' />';
      const body=state=>'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('BLDNRH-2099-00701','ProfCount="1" BuildingCount="1" BuildingNotIssued="'+(state?'BLDNRC-2099-00700~'+state+'~Under Review~99BLD~00000~00700':'')+'"')+
        row('BLDELE-2099-00702','ProfCount="1" BuildingCount="0"')+'</Details_Collection></Issuance></Report>';
      let state='W';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:body(state)}));
      await p.goto(origin);await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,2);
      const said=async()=>(await p.locator('.rec[data-record-id="BLDNRH-2099-00701"]').innerText()).replace(/\s+/g,' ');
      const cards=async()=>(await p.locator('#cardsArea .card:visible').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim());
      assert.match(await said(),/Waiting On Building Permit.*BLDNRC-2099-00700/);assert.doesNotMatch(await said(),/Ready To Issue/i);
      assert.ok((await cards()).includes('1 Waiting On Building Permit'),(await cards()).join('|'));
      assert.ok((await cards()).includes('1 Ready To Issue'),(await cards()).join('|'));
      assert.match(await p.locator('.rec[data-record-id="BLDNRH-2099-00701"] a.pid',{hasText:'BLDNRC-2099-00700'}).getAttribute('href'),/ID1=99BLD&ID2=00000&ID3=00700/);
      await p.locator('#cardsArea .card:visible',{hasText:'Waiting On Building Permit'}).click();await count(p,1);
      await p.locator('#cardsArea .card:visible',{hasText:'Waiting On Building Permit'}).click();await count(p,2);
      // The building permit is issued: the next answer frees the trade permit.
      state='';await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>/Ready To Issue/.test(document.querySelector('.rec[data-record-id="BLDNRH-2099-00701"]').innerText));
      assert.equal((await cards()).includes('1 Waiting On Building Permit'),false);
      // What cannot be read is checked by hand, never ready.
      state='U';await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>/Needs Verification/.test(document.querySelector('.rec[data-record-id="BLDNRH-2099-00701"]').innerText));
      assert.doesNotMatch(await said(),/Ready To Issue/i);
    });

    await scenario("R1: other views say Ready To Issue only with the Issuance evidence, and lose it with the clock", async p=>{
      await p.clock.install({time:new Date('2026-12-08T14:00:00Z')});
      const main=(id)=>'<Details RECORD_ID="'+id+'" ADDR_LINE="9 Example St" DESCRIPTION="Porch" Intake_STATUS_DATE="2026-11-02T00:00:00" BALANCE_DUE="0" ACTIVE_WORKFLOW="Permit Issuance" PlanReview_STATUS="Approved" ZoningReview_STATUS="Approved" />';
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',main('BLDRES-2026-0901')+main('BLDRES-2026-0902')+main('BLDRES-2026-0903')+'</Details_Collection>')}));
      const row=(id,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" AssignedTo="Counter Staff" Address="9 EXAMPLE ST" Balance="0.00" FeeItems="2" '+(extra||'FeeNew="0" FeeNewAmount="0"')+' Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('BLDRES-2026-0901')+row('BLDRES-2026-0902','FeeNew="1" FeeNewAmount="80.00"')+row('BLDRES-2026-0903').replace('Balance="0.00"','Balance="355.00"')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await p.waitForSelector('.rec[data-record-id="BLDRES-2026-0901"]',{state:'attached'});
      // Building Code asks for the issuance queue too, so its verdict is the same one.
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="BLDRES-2026-0901"]').getAttribute('data-plan-sub')==='Ready To Issue');
      const sub=id=>p.locator('.rec[data-record-id="'+id+'"]').getAttribute('data-plan-sub');
      assert.equal(await sub('BLDRES-2026-0902'),'Needs Verification');
      // 7.58: the row says it in Online Permits' words, with no stage tag, and Copy List gives the same.
      const cell=async id=>(await p.locator('.rec[data-record-id="'+id+'"] .track.on-line .trk-st').innerText()).replace(/\s+/g,' ');
      assert.equal(await cell('BLDRES-2026-0901'),'Ready To Issue');
      assert.equal(await cell('BLDRES-2026-0902'),'Needs Verification');
      assert.equal(await cell('BLDRES-2026-0903'),'Balance Due $355');
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{window.copied=await (await items[0].getType('text/plain')).text();}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>window.copied);
      const copied=(await p.evaluate(()=>window.copied)).split('\r\n').map(l=>l.split('\t')).filter(c=>/090[123]$/.test(c[0])).map(c=>[c[0].slice(-4),c[4]]).sort();
      assert.deepEqual(copied,[['0901','Ready To Issue'],['0902','Needs Verification \u2014 Uninvoiced fee'],['0903','Balance Due $355']]);
      await (await openDetails(p.locator('.rec[data-record-id="BLDRES-2026-0902"]'))).click();
      const drawer=await p.locator('#drawer').innerText();
      assert.doesNotMatch(drawer,/Ready To Issue/);assert.match(drawer,/not invoiced/);
      await p.keyboard.press('Escape');
      // Four hours on with nothing reloaded: the claim is withdrawn everywhere.
      await p.clock.fastForward('04:01:00');
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="BLDRES-2026-0901"]').getAttribute('data-plan-sub')==='Needs Verification');
      await (await openDetails(p.locator('.rec[data-record-id="BLDRES-2026-0901"]'))).click();
      assert.doesNotMatch(await p.locator('#drawer').innerText(),/Ready To Issue/);
    });

    await scenario("R1: My Work handoffs require current financial evidence and clear after a failed refresh", async p=>{
      const id='BLDRES-2026-0991';let ready=false,fail=false;
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>','<Details RECORD_ID="'+id+'" PlanReview_STATUS="Approved" ACTIVE_WORKFLOW="Permit Issuance" /></Details_Collection>')}));
      await p.route('**/db/issuance.xml',r=>fail?r.fulfill({status:503,body:'Synthetic outage'}):r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection><Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Balance="0" FeeNew="'+(ready?'0':'1')+'" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" /></Details_Collection></Report>'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();await p.locator('[data-work-bucket=all]').click();
      const card=p.locator('[data-work-record="'+id+'"]');
      assert.match(await card.innerText(),/not invoiced/);assert.equal(await card.locator('.work-handoff').count(),0);
      ready=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await card.locator('.work-handoff').waitFor();assert.match(await card.innerText(),/Ready for Permit issuance/);
      fail=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await card.locator('.work-handoff').count(),0);assert.doesNotMatch(await card.innerText(),/Ready for Permit issuance/);
    });

    await scenario("6.36: Issued Permits show the Assigned To Staff, filter by it, and Full Details leads with Inspections", async p => {
      const day = new Date().toISOString().slice(0,10);
      const ten = new Date(); ten.setDate(ten.getDate() - 10); const tenAgo = ten.toISOString().slice(0,10);
      const row = (id, who) => '<Details RecordID="'+id+'" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"'+(who?' AssignedStaff="'+who+'"':'')+'/>';
      const issued = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        row('ISD-2026-0201','Robin Example')+row('ISD-2026-0202','Robin Q Example')+row('ISD-2026-0203','Casey Sample')+row('ISD-2026-0204','').replace(day, tenAgo)+'</Details_Collection></Issued></Report>';
      const insp = '<Report xmlns="DashboardInspections" Name="DashboardInspections" DashboardSource="database" DashboardScope="record=ISD-2026-0201" DashboardSchema="1"><Inspections><Details_Collection>'+
        '<Details RecordID="ISD-2026-0201" InspectionId="1" InspectionType="Example Final" InspectionDate="2026-12-01T00:00:00" Inspector="Robin Example" Result="Approved" ResultType="APPROVED"/></Details_Collection></Inspections></Report>';
      const live = {'X-Dashboard-Freshness':'live'};
      await p.route('**/db/issued.xml', r => r.fulfill({contentType:'application/xml', headers:live, body:issued}));
      await p.route('**/db/inspections.xml*', r => r.fulfill({contentType:'application/xml', headers:{...live,'X-Dashboard-Schema':'1'}, body:insp}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click(); await count(p, 4);
      // The Staff column names the assigned person, one spelling per person
      // (a tie between spellings goes to the fuller one, as in 6.34).
      for (const id of ['ISD-2026-0201', 'ISD-2026-0202'])
        assert.match(await p.locator('.rec[data-record-id="'+id+'"]').innerText(), /Robin Q Example/);
      // Days: calendar days since issued (weekends and holidays count).
      assert.equal((await p.locator('.rec[data-record-id="ISD-2026-0204"] .age').innerText()).trim().split(/\s+/)[0], '10');
      const ageTitle=await p.locator('.rec[data-record-id="ISD-2026-0204"] .age').getAttribute('title');
      assert.match(ageTitle,/10 days/);assert.doesNotMatch(ageTitle,/business|Due Soon|Overdue|Weekends and City holidays are not counted/);
      await openFilters(p);
      const pills = await p.locator('.f-rev').evaluateAll(els => els.map(e => e.value));
      assert.equal(pills.filter(v => /Robin/.test(v)).length, 1, pills.join('|'));
      await p.locator('.f-rev[value="Robin Q Example"]').locator('..').click();
      const ids = await p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.getAttribute('data-record-id')).sort());
      assert.deepEqual(ids, ['ISD-2026-0201', 'ISD-2026-0202']);
      // Full Details: Inspections first (beside Contacts And Email), the issued permit's facts folded below; no Reviews or team block.
      await p.locator('.rec[data-record-id="ISD-2026-0201"] .details-btn').click();
      await p.waitForFunction(() => /Example Final/.test(document.getElementById('drawer').innerText));
      const order = await p.locator('#drawer h3').allInnerTexts();
      assert.deepEqual(order, ['Inspections', 'Contacts And Email', 'Record Progress'], order.join('|'));
      assert.match((await p.locator('#drawer .dr-below summary').allInnerTexts())[0], /^Issued Permit Facts/);
      assert.doesNotMatch(await p.locator('#drawer').innerText(), /Next Action And Team|Reported Team Reviews|\nReviews\n/);
    });

    await scenario("6.38: the Issued Permits queues list what their rules say, from the Queue list", async p => {
      const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString().slice(0,10) + 'T09:00:00'; };
      // The last day of a shorter month: 22 months before December 29 is February 28, not March 1.
      const monthsAgo = (m) => { const d = new Date(), day = d.getDate(); d.setMonth(d.getMonth() - m); if (d.getDate() !== day) d.setDate(0); return d.toISOString().slice(0,10) + 'T09:00:00'; };
      // 6.39: the list and its inspection summary are two answers.
      const summary = [];
      const row = (id, issued, a) => {
        summary.push('<Details RecordID="'+id+'" '+Object.entries(a).map(([k,v]) => k+'="'+v+'"').join(' ')+'/>');
        return '<Details RecordID="'+id+'" IssuedDate="'+issued+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>';
      };
      const issued = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        row('ISD-2026-0301', ago(120), {InspectionsDone:'0', InspectionsPending:'0'})+                                     // Needs Inspection
        row('ISD-2026-0302', ago(200), {InspectionsDone:'2', InspectionsPending:'0', LastInspectionDate: ago(60),
            LastInspectionType:'Example Framing', LastInspectionResult:'Approved'})+                                         // Needs Next Inspection
        row('ISD-2026-0303', ago(300), {InspectionsDone:'3', InspectionsPending:'0', LastInspectionDate: ago(40),
            LastInspectionResult:'Failed'})+                                                                                // Failed follow-up
        row('ISD-2026-0304', monthsAgo(22), {InspectionsDone:'1', InspectionsPending:'1', NextInspectionDate: ago(-3),
            LastInspectionDate: ago(10), LastInspectionResult:'Failed'})+                                                   // About To Expire only
        row('ISD-2026-0306', monthsAgo(26), {InspectionsDone:'0', InspectionsPending:'0'})+                               // Need Renewal (and Needs Inspection)
        row('ISD-2026-0307', monthsAgo(32), {InspectionsDone:'2', InspectionsPending:'1', NextInspectionDate: ago(-3),
            LastInspectionDate: ago(10), LastInspectionResult:'Approved'})+                                                 // Expired Close Permit only
        row('ISD-2026-0305', ago(5), {InspectionsDone:'0', InspectionsPending:'0'})+                                       // in no queue
        '</Details_Collection></Issued></Report>';
      const summaryXml = '<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections" DashboardSource="database"><Inspections><Details_Collection>'+
        summary.join('')+'</Details_Collection></Inspections></Report>';
      let releaseSummary; const summaryHeld = new Promise(r => { releaseSummary = r; });
      await p.route('**/db/issued.xml', r => r.fulfill({contentType:'application/xml', headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'}, body:issued}));
      // The summary is held back: the list must show without it.
      await p.route('**/db/issued_inspections.xml', async r => { await summaryHeld;
        return r.fulfill({contentType:'application/xml', headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'}, body:summaryXml}); });
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click(); await count(p, 7);
      assert.doesNotMatch(await p.locator('.rec[data-record-id="ISD-2026-0301"]').innerText(), /No completed inspections/);
      // 6.44: the queue chips; an inspection queue waits for its summary.
      const chipText = () => p.locator('#queueChips button').evaluateAll(els => els.map(e =>
        e.firstChild.textContent + ' ' + e.lastChild.textContent));
      assert.deepEqual(await chipText(), ['\u2026 Needs Inspection', '\u2026 Needs Next Inspection', '\u2026 Failed Inspection Needs Follow-Up',
        '1 About To Expire', '1 Need Renewal Or Final Inspection', '1 Expired Close Permit']);
      releaseSummary();
      await p.waitForFunction(() => /No completed inspections/.test((document.querySelector('.rec[data-record-id="ISD-2026-0301"]') || {}).innerText || ''));
      await p.waitForFunction(() => /^2/.test((document.querySelector('#queueChips button') || {}).innerText || ''));
      assert.deepEqual(await chipText(), ['2 Needs Inspection', '1 Needs Next Inspection', '1 Failed Inspection Needs Follow-Up',
        '1 About To Expire', '1 Need Renewal Or Final Inspection', '1 Expired Close Permit']);
      assert.equal(await p.locator('#queueChips .queue-chip').count(), 6);
      // 7.76: the same row as in Online Permits, under the same name, here and in each queue.
      assert.deepEqual(await p.locator('#queueChips .queue-chips-l').allInnerTexts(), ['Queue']);
      // A choice opens its queue; there the open one is
      // marked, and clicking it takes you back.
      await p.locator('#queueChips [data-queue-view=expired]').click();
      await p.waitForFunction(() => document.querySelector('input[name=rt][value="expired"]').checked); await count(p, 1);
      assert.equal(await p.locator('#queueChips .queue-chip').count(), 6);
      assert.equal(await p.locator('#cardsArea').isVisible(), true);
      assert.equal(await p.locator('#queueChips [data-queue-view=expired]').getAttribute('aria-pressed'), 'true');
      await p.locator('#queueChips [data-queue-view=expired]').click();
      await p.waitForFunction(() => document.querySelector('input[name=rt][value="issued"]').checked); await count(p, 7);
      // No warning sign on the view buttons (6.44); the class stays for the tooltip.
      assert.equal(await p.locator('input[name=rt][value=issued]').locator('..').locator('span').evaluate(el => getComputedStyle(el, '::after').content), 'none');
      // 6.46: no age cards on the main view.
      assert.equal(await p.locator('#cardsArea').isVisible(), false);
      assert.equal(await p.locator('#queueChips .queue-chip').count(), 6);
      // The queues are choices in this tab's Queue list, not tabs of their own.
      assert.equal(await p.locator('#queuePreset').isVisible(),false);
      const labels = await p.locator('#queuePreset option[data-queue-of=issued][hidden]').allTextContents();
      for (const l of ['Needs Inspection', 'Needs Next Inspection', 'Failed Inspection Needs Follow-Up', 'About To Expire', 'Need Renewal Or Final Inspection', 'Expired Close Permit'])
        assert.ok(labels.includes(l), labels.join('|'));
      assert.equal(await p.locator('input[name=rt][value=needinsp]').locator('..').isVisible(), false);
      const shown = () => p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.getAttribute('data-record-id')).sort());
      for (const [view, want] of [['needinsp', ['ISD-2026-0301', 'ISD-2026-0306']], ['nextinsp', ['ISD-2026-0302']],
                                  ['failinsp', ['ISD-2026-0303']], ['expiring', ['ISD-2026-0304']],
                                  ['renewal', ['ISD-2026-0306']], ['expired', ['ISD-2026-0307']]]) {
        await p.locator('#queueChips [data-queue-view='+view+']').click();
        await p.waitForFunction(v => document.querySelector('input[name=rt][value="'+v+'"]').checked, view);
        await count(p, want.length);
        assert.deepEqual(await shown(), want, view);
        assert.doesNotMatch(await p.locator('body').innerText(), /older or unversioned copy/);
      }
      // 6.43: each queue has its own status cards, and clicking one filters.
      await p.locator('#queueChips [data-queue-view=renewal]').click(); await count(p, 1);
      let qcards = await p.locator('#cardsArea .card:visible').allInnerTexts();
      assert.deepEqual(qcards.map(t => t.replace(/\s+/g, '')),
        ['1NeverInspected', '0Inspected,NothingScheduled', '0InspectionScheduled'], qcards.join('|'));
      await p.locator('#queueChips [data-queue-view=needinsp]').click(); await count(p, 2);
      qcards = await p.locator('#cardsArea .card:visible').allInnerTexts();
      assert.deepEqual(qcards.map(t => t.replace(/\s+/g, '')), ['2NotScheduled', '0InspectionScheduled'], qcards.join('|'));
      await p.locator('#cardsArea .card[data-cat="Needs Review"]').click(); await count(p, 2);
      assert.equal(await p.locator('#subChips').isVisible(), false);
      await p.locator('#cardsArea .card[data-cat="Needs Review"]').click();
      await p.locator('#queueChips [data-queue-view=expiring]').click(); await count(p, 1);
      // The row says where its inspections stand (7.35: the result in words
      // before its type and date, then the next inspection).
      assert.match(await p.locator('.rec[data-record-id="ISD-2026-0304"]').innerText(), /Issued 22 months ago\s+Failed \d\d\/\d\d\/\d{4}[\s\S]*Next scheduled/);
      await p.locator('#queueChips [data-queue-view=nextinsp]').click(); await count(p, 1);
      assert.match(await p.locator('.rec[data-record-id="ISD-2026-0302"]').innerText(), /Approved\s*Example Framing/);
    });
    await scenario("7.35 (IWF-B): an Issued row says why its queue lists it, and the result in words", async p => {
      const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString().slice(0,10) + 'T09:00:00'; };
      const summary = [];
      const row = (id, issued, a) => {
        if (a) summary.push('<Details RecordID="'+id+'" '+Object.entries(a).map(([k,v]) => k+'="'+v+'"').join(' ')+'/>');
        return '<Details RecordID="'+id+'" IssuedDate="'+issued+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>';
      };
      const issued = '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        row('ISD-2099-0401', ago(300), {InspectionsDone:'3', InspectionsPending:'0', LastInspectionDate: ago(34),
            LastInspectionType:'Example Framing', LastInspectionResult:'Failed'})+                                         // Failed follow-up
        row('ISD-2099-0402', ago(200), {InspectionsDone:'2', InspectionsPending:'1', NextInspectionDate: ago(-3),
            LastInspectionDate: ago(51), LastInspectionType:'Example Rough', LastInspectionResult:'Approved'})+          // Needs Next, but booked
        row('ISD-2099-0403', ago(120))+                                                                                     // no summary row
        '</Details_Collection></Issued></Report>';
      const summaryXml = '<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections" DashboardSource="database"><Inspections><Details_Collection>'+
        summary.join('')+'</Details_Collection></Inspections></Report>';
      await p.route('**/db/issued.xml', r => r.fulfill({contentType:'application/xml', headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'}, body:issued}));
      await p.route('**/db/issued_inspections.xml', r => r.fulfill({contentType:'application/xml', headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'}, body:summaryXml}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click(); await count(p, 3);
      await p.waitForFunction(() => /Example Framing/.test((document.querySelector('.rec[data-record-id="ISD-2099-0401"]') || {}).innerText || ''));
      assert.equal(await p.locator('#lhDate').innerText(), 'Issued');
      assert.deepEqual([await p.locator('#lhDays').innerText(), await p.locator('#lhDays').getAttribute('title')], ['Days', 'Days Since Issue']);
      const text = id => p.locator('.rec[data-record-id="'+id+'"]').innerText();
      // All Permits: no queue reason, the result in words, the stage pill neutral.
      assert.equal(await p.locator('.row-why:visible').count(), 0);
      assert.match(await text('ISD-2099-0401'), /Failed\s*Example Framing/);
      assert.match(await text('ISD-2099-0403'), /Inspections not reported/);
      assert.doesNotMatch(await text('ISD-2099-0403'), /Nothing Scheduled/);
      assert.equal(await p.locator('.rec[data-record-id="ISD-2099-0401"] .st-pill.st-ok').count(), 0);
      assert.ok(await p.locator('.rec[data-record-id="ISD-2099-0401"] .st-pill.st-bad.isd-result').count() === 1);
      // The failed queue says why, once, and only there.
      await p.locator('#queueChips [data-queue-view=failinsp]').click(); await count(p, 1);
      assert.match(await text('ISD-2099-0401'), /Failed 34 days ago \u00b7 No inspection scheduled since/);
      assert.equal(await p.locator('.row-why:visible').count(), 1);
      // Needs Next Inspection shows the booked inspection.
      await p.locator('#queueChips [data-queue-view=nextinsp]').click(); await count(p, 1);
      assert.match(await text('ISD-2099-0402'), /Last completed 51 days ago/);
      assert.match(await text('ISD-2099-0402'), /Next scheduled \d\d\/\d\d\/\d{4}/);
      // Full Details reads the same facts.
      await (await openDetails(p.locator('.rec[data-record-id="ISD-2099-0402"]'))).click();
      await p.waitForFunction(() => /Latest Inspection/.test(document.getElementById('drawer').innerText));
      const d = await p.locator('#drawer').innerText();
      assert.match(d, /Latest Inspection\s+Approved\s+Example Rough/);
      assert.match(d, /Next Inspection\s+Next scheduled \d\d\/\d\d\/\d{4}/);
      await noSidewaysScroll(p, 'issued row reasons');
    });
    await scenario("7.16 (plan R7): an over-limit answer is refused whole; a refresh keeps the earlier copy and says so", async p=>{
      const day=new Date();day.setDate(day.getDate()-5);
      const iso=day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0')+'-'+String(day.getDate()).padStart(2,'0')+'T09:00:00';
      const body='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        '<Details RecordID="ISD-2099-7701" IssuedDate="'+iso+'" Status="Issued" RecordGroup="Permitting" RecordType="Building" Address="1 EXAMPLE ST" />'+
        '<Details RecordID="ISD-2099-7702" IssuedDate="'+iso+'" Status="Issued" RecordGroup="Permitting" RecordType="Building" Address="2 EXAMPLE ST" />'+
        '</Details_Collection></Issued></Report>';
      // The server's own 413 wording (serve_dashboard._limit_hint).
      const limit="The Issued Permits data exceeds the dashboard's safe load limit; this answer was not used. An earlier copy, if available, remains visible with its age. Ask the dashboard maintainer to review this source's load limit with the DBA.";
      let over=true;
      await p.route('**/db/issued.xml',r=>over?r.fulfill({status:413,contentType:'text/plain',body:limit}):
        r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>{const b=document.querySelector('.src-badge[data-report=issued]');return b&&b.getAttribute('data-state')!=='loading';});
      // Refused whole: no list, the limit named, never "HTTP 413" alone.
      const banner=()=>p.locator('#sourceBanner').innerText();
      assert.match(await banner(),/could not be loaded \(The Issued Permits data exceeds the dashboard's safe load limit; this answer was not used\./);
      assert.match(await banner(),/Ask the maintainer to review this source's load limit/);
      assert.doesNotMatch(await banner(),/HTTP 413/);
      assert.equal(await p.locator('.rec:not(.hidden)').count(),0);
      assert.equal(await p.locator('.src-badge[data-report=issued]').getAttribute('data-state'),'unavailable');
      assert.equal(await p.locator('#viewIncomplete').isVisible(),false,'the banner says it once');
      // A good answer, then an over-limit refresh: the earlier copy stays, with its age.
      over=false;
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,2);
      over=true;
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,2);
      assert.match(await banner(),/could not be refreshed \(The Issued Permits data exceeds the dashboard's safe load limit.*Showing the copy loaded/s);
      assert.equal(await p.locator('.src-badge[data-report=issued]').getAttribute('data-state'),'stale');
      assert.equal(await p.locator('#viewIncomplete').isVisible(),false,'the banner says it once');
    });
    await scenario("certificates: a failed read revokes ready status and a current read restores it", async p=>{
      const body=fs.readFileSync(path.join(root,'tests','fixtures/certificates_report.xml'),'utf8');
      let fail=false;
      await p.route('**/db/certificates.xml',r=>r.fulfill(fail ? {status:503,body:'unavailable'} :
        {contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body}));
      const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.goto(origin);await count(p,4);await idle();
      await p.locator('input[name=rt][value=co]').locator('..').click();await count(p,3);await idle();
      const row=p.locator('.rec[data-record-id="BLDNRC-2099-00301"]');
      for (fail of [true,false]){
        await p.locator('#refreshBtn').click(); await idle();
        if (fail) {
          assert.doesNotMatch(await row.innerText(),/Ready To Issue|In Process/);
          assert.match(await row.innerText(),/refresh/i);
          await (await openDetails(row)).click();
          assert.doesNotMatch(await p.locator('#drawerBody').innerText(),/Ready To Issue/);
          await p.keyboard.press('Escape');
        } else assert.match(await row.innerText(),/In Process/);
      }
    });

    await scenario("certificates: copied Ready status keeps the manual check warning", async p=>{
      const body=fs.readFileSync(path.join(root,"tests","fixtures","certificates_report.xml"),"utf8")
        .replace(/ Links="ELE-2099-00311[^"]*"/,"");
      await p.route("**/db/certificates.xml",r=>r.fulfill({contentType:"application/xml",
        headers:{"X-Dashboard-Freshness":"live","X-Dashboard-Schema":"2"},body}));
      await p.goto(origin); await count(p,4);
      await p.locator('input[name=rt][value=co]').locator("..").click(); await count(p,3);
      await p.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator("#copyListBtn").click(); await p.waitForFunction(()=>!!window.__clip);
      const copied=await p.evaluate(()=>window.__clip.split("\r\n").find(s=>s.startsWith("BLDNRC-2099-00301")));
      assert.match(copied,/In Process — No electrical permit linked, No HVAC permit linked/);
    });

    await scenario("certificates: Ready To Issue opens into the certificate task's own statuses, and a saved one stays (7.78)",async p=>{
      const row=(n,extra)=>'<Details RecordID="BLDNRC-2099-0060'+n+'" IssuedDate="2099-01-10T09:00:00" Status="Issued" Address="'+n+'00 EXAMPLE ST" FeeState="INVOICED" FeePaid="Y" CoTaskReopened="N" CoTaskStart="2099-02-01T08:00:00" CoTaskStartFrom="T" FinalResult="Approved" FinalDate="2099-03-01T10:00:00" '+extra+' />';
      const set=(s,c)=>'CoTaskActive="Y" CoTaskStatus="'+s+'" CoTaskStatusDate="2099-03-20" CoTaskBy="Pat Example" CoTaskComment="'+(c||'')+'"';
      let rows=[row(1,set('In Process','Waiting for the synthetic easement')),row(2,'CoTaskActive="Y" CoTaskStatus=""'),
        row(3,set('No CoO Required')),row(4,set('Odd &lt;b&gt; status')),row(5,'CoTaskActive="N" CoTaskStatus=""'),
        row(6,set('In Process')).replace('FeePaid="Y"','FeePaid="N"')];
      await p.route('**/db/certificates.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'5'},
        body:'<Report xmlns="DashboardCertificates" Name="DashboardCertificates" DashboardSource="database"><Certificates><Details_Collection>'+rows.join('')+'</Details_Collection></Certificates></Report>'}));
      const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const show=()=>p.locator('#subChips .subchip:visible').allInnerTexts().then(a=>a.map(t=>t.replace(/\s+/g,' ').trim()));
      const card=c=>p.locator('#cardsArea .card[data-cat="'+c+'"]').click();
      await p.goto(origin);await count(p,4);await idle();
      await p.locator('input[name=rt][value=co]').locator('..').click();await count(p,6);await idle();
      assert.equal(await p.locator('#subChips').isVisible(),false);
      await card('Needs Review');await count(p,1);
      await p.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      const waitingCopy=await p.evaluate(()=>window.__clip);
      assert.match(waitingCopy,/Waiting: 1 open — Certificate fee not paid/);
      assert.doesNotMatch(waitingCopy,/synthetic easement/);
      assert.equal(await p.locator('#subChips').isVisible(),false,'Waiting has no smaller choices');
      await card('Needs Review');
      // 7.81: nothing is open and staff set No CoO Required: Clean-Up, not Ready To Issue.
      await card('Other');await count(p,1);
      const settled=p.locator('.rec[data-record-id="BLDNRC-2099-00603"]');
      assert.deepEqual([await settled.locator('.st-pill').innerText(),await settled.locator('.rec-date').innerText()],['No CoO Required','03/20/2099']);
      assert.equal(await p.locator('#subChips').isVisible(),false,'Clean-Up has no smaller choices');
      await card('Other');await card('Permit Ready To Issue');await count(p,4);
      assert.deepEqual(await show(),['1 No Status Yet','1 In Process','1 Odd <b> status','1 Task Not Active']);
      await p.locator('#subChips .subchip',{hasText:'In Process'}).click();await count(p,1);
      const first=p.locator('.rec[data-record-id="BLDNRC-2099-00601"]');
      assert.match(await first.innerText(),/Pat Example[\s\S]*Waiting for the synthetic easement[\s\S]*No electrical permit linked/);
      assert.match(await p.locator('.rec[data-record-id="BLDNRC-2099-00605"]').evaluate(e=>e.textContent),/Task Not Active/);
      // One status and one line, as a row of Building Code has (7.79, D-112).
      assert.deepEqual(await first.locator('.st-pill:visible,.badge:visible').allInnerTexts(),['In Process']);
      assert.equal(await first.locator('.trk-c:visible').count(),1);
      assert.match(await p.locator("#subChips label:has(:checked)").innerText(),/In Process/);
      // The permit moves on: the choice stays, matching nothing, rather than widening.
      rows=rows.slice(1);
      await p.locator('#refreshBtn').click();await idle();await count(p,0);
      assert.ok((await show()).includes('0 In Process'));
      await p.locator('#subChips label:has(:checked)').click();await count(p,3);
      assert.ok(!(await show()).some(t=>/In Process/.test(t)));
      // The other views keep their own choices.
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,4);
      await card('Permit Ready To Issue');
      assert.ok(!(await show()).some(t=>/No Status Yet|CoO/.test(t)));
      // A saved choice is there before the list that has it has loaded.
      rows=[row(1,set('Odd &lt;b&gt; status')),row(2,'CoTaskActive="Y" CoTaskStatus=""')];
      await p.locator('#clear').click();await p.locator('input[name=rt][value=co]').locator('..').click();await p.locator('#refreshBtn').click();await idle();await count(p,2);
      await card('Permit Ready To Issue');await p.locator('#subChips .subchip',{hasText:'Odd'}).click();await count(p,1);
      await p.locator('#saveFiltersBtn').click();await p.reload();await idle();await count(p,1);
      assert.ok((await show()).includes('1 Odd <b> status'),(await show()).join('|'));
      await noSidewaysScroll(p,'certificate statuses');
    });

    await scenario("certificates: the Certificate of Occupancy tab groups, flags and Full Details",async p=>{
      // 7.26 (trial): its own tab, loaded on opening; synthetic rows only.
      const body=fs.readFileSync(path.join(root,'tests','fixtures','certificates_report.xml'),'utf8');
      let hits=0;
      await p.route('**/db/certificates.xml',r=>{hits++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body});});
      // 7.41: the tab's contacts come with it.
      let contactHits=0;
      const contacts=fs.readFileSync(path.join(root,'tests','fixtures','certificate_contacts.xml'),'utf8');
      await p.route('**/db/certificate_contacts.xml',r=>{contactHits++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'},body:contacts});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits,0);
      await p.locator('input[name=rt][value=co]').locator('..').click();await count(p,3);
      assert.equal(hits,1);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(contactHits,1);
      // 7.81 (D-115): a ready permit counts from its status, the others from the task start; the hover says which.
      assert.deepEqual([await p.locator('#lhDate').innerText(),await p.locator('#lhDays').innerText(),await p.locator('#lhDays').getAttribute('title')],['Date','Days','Calendar days since the date beside them. Point at the date to see which date it is.']);
      // Its Queue list would hold one choice, so there is none (7.76).
      assert.equal(await p.locator('#queuePreset').isVisible(),false);
      const ready=p.locator('.rec[data-record-id="BLDNRC-2099-00301"]');
      const waiting=p.locator('.rec[data-record-id="BLDNCC-2099-00302"]');
      assert.match(await ready.innerText(),/In Process/);
      assert.equal(await ready.locator('.rec-date').innerText(),'03/03/2099');
      assert.match(await ready.locator('.rec-date').getAttribute('title'),/certificate task status date 03\/03\/2099/i);
      await p.locator('#q').fill('ELE-2099-00311');await count(p,1);
      assert.match(await ready.innerText(),/In Process/);
      await p.locator('#q').fill('');await count(p,3);
      assert.match(await waiting.innerText(),/Waiting: 3 open/);
      assert.match(await waiting.innerText(),/Fire Inspection not approved \(Pending\)/);
      assert.match(await waiting.innerText(),/Withdrawn, cannot be finished; No plumbing permit linked/);
      assert.match(await p.locator('.rec[data-record-id="BLDNRC-2099-00303"]').innerText(),/No certificate fee/);
      assert.match(await p.locator('#cardsArea').innerText(),/Ready To Issue[\s\S]*Clean-Up/);
      await (await openDetails(waiting)).click();
      const dlg=p.locator('#drawer');
      assert.match(await dlg.innerText(),/Certificate of Occupancy/);
      await dlg.locator('#drFold-certificate-facts').click();await dlg.locator('#drFold-certificate-others').click();
      assert.match(await dlg.innerText(),/Other Related Records, Not Counted \(1\)[\s\S]*Early Start/);
      // 7.43: one sign-off table, Building first and Fire last.
      assert.match(await dlg.innerText(),/Building[\s\S]*Electric[\s\S]*Plumbing[\s\S]*HVAC[\s\S]*Fire\s+BLDN\S+\s+Workflow Task/);
      assert.match(await dlg.innerText(),/No plumbing permit linked/);
      assert.match(await dlg.innerText(),/Alex Sample/);
      assert.match(await dlg.innerText(),/estimated from the latest completed earlier workflow step/);
      await p.keyboard.press('Escape');
      // 7.41: contacts, the task start and each Final's inspector.
      await (await openDetails(ready)).click();
      await dlg.locator('#drFold-certificate-facts').click();
      const text=await dlg.innerText();
      assert.match(text,/Pat Example/);
      assert.doesNotMatch(text,/No contact on file/);
      assert.match(text,/Task Active Since/);
      assert.match(text,/Inspector/);
      assert.match(text,/Lee Placeholder/);
      assert.match(text,/Sam Test/);
    });
    await scenario("certificates: keyboard and screen reader pass on the tab and Full Details",async p=>{
      const fixtureOf=n=>fs.readFileSync(path.join(root,'tests','fixtures',n),'utf8');
      const answer=(url,body,schema)=>p.route(url,r=>r.fulfill({contentType:'application/xml',
        headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':schema},body}));
      await answer('**/db/certificates.xml',fixtureOf('certificates_report.xml'),'3');
      await answer('**/db/certificate_contacts.xml',fixtureOf('certificate_contacts.xml'),'1');
      // What a screen reader is given, read from the browser's own
      // accessibility tree (Chrome and Edge), not from the markup.
      const cdp=await p.context().newCDPSession(p);
      const tree=async()=>{
        const {nodes}=await cdp.send('Accessibility.getFullAXTree');
        const byId=new Map(nodes.map(n=>[n.nodeId,n]));
        const role=n=>n.role?n.role.value:'', name=n=>n.name?n.name.value:'';
        const under=(n,want,out)=>{(n.childIds||[]).forEach(id=>{const c=byId.get(id);if(!c)return;
          if(want.includes(role(c)))out.push([role(c),name(c)]);under(c,want,out);});return out;};
        return {names:want=>nodes.filter(n=>role(n)===want).map(name),
          tables:()=>nodes.filter(n=>role(n)==='table').map(n=>({name:name(n),
            columns:under(n,['columnheader'],[]).map(x=>x[1]),rows:under(n,['rowheader'],[]).map(x=>x[1])}))};
      };
      const at=()=>p.evaluate(()=>{const e=document.activeElement,o=getComputedStyle(e);
        return {what:e.id||e.className||e.tagName,record:(e.closest('.rec')||{dataset:{}}).dataset.recordId||'',
          ring:o.outlineStyle!=='none'&&parseFloat(o.outlineWidth)>=2};});
      await p.setViewportSize({width:1920,height:1080});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=co]').focus();await p.keyboard.press('Space');await count(p,3);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // The cards say their count and name as two words ("1 Waiting").
      const boxes=(await tree()).names('checkbox');
      for (const card of ['1 Waiting','1 Ready To Issue','1 Clean-Up'])
        assert.ok(boxes.includes(card),card+' in '+JSON.stringify(boxes));
      // The row's controls in reading order, each with a visible focus ring.
      const id='BLDNCC-2099-00302', row=p.locator('.rec[data-record-id="'+id+'"]');
      await row.locator('.pid').focus();
      const stops=[];
      for (let i=0;i<4;i++) {
        const s=await at();assert.equal(s.record,id);assert.ok(s.ring,'no focus ring on '+s.what);
        stops.push(s.what.split(' ')[0]);
        if (i<3) await p.keyboard.press('Tab');
      }
      assert.deepEqual(stops,['pid','addr','cbtn','details-btn']);
      // Enter opens Full Details on its title. Wide or narrow, both tables
      // have a name, every column heading and a header on every row.
      const signoff=['Inspection','Record','Record Status','Latest Result','Inspector'];
      for (const width of [1920,1000]) {
        await p.setViewportSize({width,height:900});
        await row.locator('.details-btn').focus();await p.keyboard.press('Enter');
        assert.equal((await at()).what,'drawerTitle');
        await p.locator('#drFold-certificate-others').click();
        const t=await tree();
        assert.ok(t.names('dialog').includes('Permit '+id));
        assert.deepEqual(t.tables(),[
          {name:'Sign-Offs For This Certificate',columns:signoff,rows:['Building','Electric','Plumbing','HVAC','Fire']},
          {name:'Other Related Records, Not Counted',columns:['Related Record','Category','Status'],rows:['EAR-2099-00323']}
        ],'tables at '+width);
        await p.keyboard.press('Escape');
        assert.deepEqual([(await at()).what,(await at()).record],['details-btn',id]);
      }
      // A table too wide for the window scrolls, and the browser then stops
      // Tab on it. Tab must go on to the contacts, not back to Close.
      await p.addStyleTag({content:'#drawer .rd-table{min-width:2400px}'});
      await p.keyboard.press('Enter');
      const walk=async(key,last)=>{const seen=[];
        for (let i=0;i<20;i++) {await p.keyboard.press(key);const s=await at();
          assert.ok(s.ring,'no focus ring on '+s.what);seen.push(s.what);if (s.what===last) break;}
        return seen;};
      const last='drFold-certificate-others',forward=await walk('Tab',last);
      // The actions, Close, the wide sign-off table (by the permit number in it: a
      // browser adds no stop of its own to a table with links), each contact control,
      // Create Email, then the folds; and the same stops backwards.
      const order=['pid dr-btn','pid-copy dr-btn','addr dr-btn','drawerClose','pid'];
      assert.deepEqual(forward.slice(0,5),order,'Tab: '+forward);
      assert.equal(await p.locator('#drawer .rd-wrap').first().locator('.cof-signoff').count(),1);
      assert.ok(forward.includes('cp'),'Tab reaches the contact phone: '+forward);
      assert.ok(forward.includes('pick'),'Tab reaches the contact email: '+forward);
      assert.deepEqual(forward.slice(-3),['emailsel','drFold-certificate-facts',last],'Tab reaches Create Email and the folds: '+forward);
      await p.keyboard.press('Tab');assert.equal((await at()).what,'pid dr-btn');
      await p.keyboard.press('Shift+Tab');assert.equal((await at()).what,last);
      const back=await walk('Shift+Tab','pid dr-btn');
      assert.deepEqual([last].concat(back),forward.slice().reverse(),'Shift+Tab: '+back);
      // Escape from Create Email returns to the button that opened the window.
      await walk('Tab','emailsel');await p.keyboard.press('Escape');
      assert.equal(await p.locator('#drawer').isVisible(),false);
      assert.deepEqual([(await at()).what,(await at()).record],['details-btn',id]);
      await p.keyboard.press('Enter');await walk('Tab','drawerClose');
      assert.equal((await at()).what,'drawerClose');
      // Enter on Close returns to the button that opened the window.
      await p.keyboard.press('Enter');
      assert.equal(await p.locator('#drawer').isVisible(),false);
      assert.deepEqual([(await at()).what,(await at()).record],['details-btn',id]);
    });
    await scenario("certificates: a narrow window labels each stacked sign-off, hidden text never moves the title away, and 7.47 stays invisible",async p=>{
      const fixtureOf=n=>fs.readFileSync(path.join(root,'tests','fixtures',n),'utf8');
      await p.route('**/db/certificates.xml',r=>r.fulfill({contentType:'application/xml',
        headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:fixtureOf('certificates_report.xml')}));
      await p.setViewportSize({width:1920,height:1080});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=co]').locator('..').click();await count(p,3);
      // The space that makes a screen reader say "1 Waiting" has no width.
      const gaps=await p.evaluate(()=>[...document.querySelectorAll('.card')].filter(c=>c.getClientRects().length)
        .map(c=>c.querySelector('.card-gap').getBoundingClientRect().width));
      assert.ok(gaps.length>=3);assert.deepEqual(gaps.filter(w=>w!==0),[],'card gaps: '+gaps);
      await (await openDetails(p.locator('.rec[data-record-id="BLDNCC-2099-00302"]'))).click();
      // A related record is a row header that looks like the other cells.
      const look=await p.evaluate(()=>['tbody th','tbody td'].map(s=>{const c=getComputedStyle(document.querySelector('.cof-other '+s));
        return [c.fontWeight,c.color,c.fontSize,c.fontStyle];}));
      assert.deepEqual(look[0],look[1]);
      // What each cell shows on screen: its label, when it has one, and text.
      const shown=s=>p.evaluate(s=>[...document.querySelectorAll(s+' tbody tr')].map(r=>[...r.children].map(c=>{
        const m=/^"(.*?)"/.exec(getComputedStyle(c,'::before').content);return (m?m[1]:'')+c.textContent;})),s);
      const wide=await shown('.cof-signoff');
      assert.deepEqual(wide[0],['Building','BLDNCC-2099-00302','Issued','Not Approved 03/02/2099','Not reported']);
      await p.setViewportSize({width:1000,height:900});
      const narrow=await shown('.cof-signoff');
      assert.deepEqual(narrow[0],['Building','Record: BLDNCC-2099-00302','Record Status: Issued',
        'Latest Result: Not Approved 03/02/2099','Inspector: Not reported']);
      assert.deepEqual(narrow[2],['Plumbing','Record: No plumbing permit linked','','','']);   // no label without a value
      assert.deepEqual(await shown('.cof-other'),[['EAR-2099-00323','Category: Early Start','Status: Closed']]);
      // On screen only: a screen reader already hears the column heading.
      const cdp=await p.context().newCDPSession(p);
      const cells=(await cdp.send('Accessibility.getFullAXTree')).nodes.filter(n=>n.role&&/^(cell|gridcell)$/.test(n.role.value)).map(n=>n.name.value.trim());
      assert.ok(cells.includes('Issued'),'cells: '+cells);
      assert.deepEqual(cells.filter(c=>/^(Record|Record Status|Latest Result|Inspector|Category|Status):/.test(c)),[]);
      // A screen reader brings what it reads into view, hidden captions and
      // headings too: the title and Close stay at the top. (On a low or narrow
      // window the whole window scrolls and they stick to its top.)
      await p.evaluate(()=>document.querySelectorAll('#drawer details').forEach(d=>{d.open=true;}));
      for (const [width,height] of [[1920,1080],[1000,900],[1920,500],[1280,600],[960,540],[760,900],[390,900]]) {
        await p.setViewportSize({width,height});
        const moved=await p.evaluate(()=>{const d=document.getElementById('drawer'),out=[];
          const at=()=>['drawerTitle','drawerClose'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return Math.round(r.top-d.getBoundingClientRect().top)+','+Math.round(r.left);}).join(' ');
          d.scrollTop=0;const home=at();
          document.querySelectorAll('#drawerBody *').forEach(e=>{e.scrollIntoView({block:'start'});
            if (at()!==home||d.scrollLeft) out.push(e.tagName+' '+at()+' not '+home);});
          return out;});
        assert.deepEqual(moved,[],'the title or Close moved at '+width+'x'+height);
      }
    });
    // CO2 (7.29): the decision cases (tools/make_co_cases.py) as staff see
    // them. Every listed case's row, card, Copy List line and print view must
    // say what its case expects; a few cases are opened in Full Details.
    const coAnswer=fs.readFileSync(path.join(root,'tests','fixtures','co_cases_answer.xml'),'utf8');
    const coCases=JSON.parse(fs.readFileSync(path.join(root,'tests','fixtures','co_cases.json'),'utf8')).cases;
    const coListed=coCases.filter(c=>c.expect.listed);
    const coOwn=c=>(coAnswer.split('\n').find(l=>l.includes('RecordID="'+c.record+'"')).match(/ CoTaskStatus="([^"]*)"/)||[])[1];
    // The rows with a status of their own: ready ones, and (7.81) settled ones under Clean-Up.
    const coOwnShown=coListed.filter(c=>c.expect.group==='ready'||(c.expect.group==='cleanup'&&!/certificate fee/i.test(c.expect.reason))).length;
    const coStatus=c=>c.expect.group==='ready'?coOwn(c)||'Ready To Issue':c.expect.group==='cleanup'?c.expect.reason:'Waiting: '+c.expect.open.length+' open';
    // 7.41: the tab's contacts companion, answered so only the list's own
    // state decides what the incomplete-information flag says.
    const coContacts=fs.readFileSync(path.join(root,'tests','fixtures','certificate_contacts.xml'),'utf8');
    const coRoute=async (p,state)=>(await p.route('**/db/certificate_contacts.xml',r=>r.fulfill({contentType:'application/xml',
      headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'},body:coContacts})),
      p.route('**/db/certificates.xml',r=>{
      const s=state.answer;
      if (s==='abort') return r.abort('timedout');
      return r.fulfill(typeof s==='string'?{contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:s}:s);
    }));
    const coOpen=async p=>{
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=co]').locator('..').click();await count(p,coListed.length);
    };

    await scenario("certificates CO2: every decision case shows its group in rows, cards, details, search, copy and print",async p=>{
      await coRoute(p,{answer:coAnswer});await coOpen(p);
      const shown=await p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.rec')].map(r=>
        [r.getAttribute('data-record-id'),[r.querySelector('.st-pill').textContent,r.getAttribute('data-cof-cat')]])));
      const cats={ready:'Permit Ready To Issue',waiting:'Needs Review',cleanup:'Other'};
      for (const c of coListed) {
        assert.deepEqual(shown[c.record],[coStatus(c),cats[c.expect.group]],'row: '+c.id+' ('+c.title+')');
      }
      const cards=await p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('[data-card-count]')].map(e=>[e.getAttribute('data-card-count'),+e.textContent])));
      for (const g of Object.keys(cats)) assert.equal(cards[cats[g]],coListed.filter(c=>c.expect.group===g).length,'card '+g);
      // Full Details: the open items and flags of one case per kind.
      for (const id of ['F03','X03','X04','T06','R11','F10','R12','R15','R20']) {
        const c=coCases.find(x=>x.id===id);
        await (await openDetails(p.locator('.rec[data-record-id="'+c.record+'"]'))).click();
        const text=await p.locator('#drawerBody').innerText();
        for (const item of c.expect.open.concat(c.expect.flags)) assert.ok(text.includes(item),id+': '+item);
        // FD1: the pill "Ready To Issue" and "Confirm in Accela before issuing" as the next step.
        assert[c.expect.group==='ready'?'match':'doesNotMatch'](text,/Ready To Issue\s+Next Step\s+Confirm in Accela before issuing/,id);
        if (c.expect.group!=='ready') assert.doesNotMatch(text,/Ready To Issue/,id);
        if (c.expect.group==='cleanup') assert.match(text,new RegExp(c.expect.reason));
        await p.keyboard.press('Escape');
      }
      // Search by a linked trade permit number finds its building permit.
      const t04=coCases.find(x=>x.id==='T04');
      const trade=t04.expect.open[0].split(' ')[1].replace(':','');
      await p.locator('#q').fill(trade);await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),t04.record);
      await p.locator('#q').fill('');await count(p,coListed.length);
      // Copy List: one line per permit, each with its status.
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      const lines=await p.evaluate(()=>window.__clip.split('\r\n').filter(Boolean));
      for (const c of coListed) {
        const line=lines.find(l=>l.split('\t')[0]===c.record);
        assert.ok(line&&line.includes(coStatus(c)),'copy: '+c.id);
        if (c.expect.flags.length) assert.ok(c.expect.flags.every(f=>line.includes(f)),'copy flag: '+c.id+' '+line);
      }
      // D-30: completed before, no start date: no date, no days, last in both orders.
      const undated=['R15','R16','R17','R18','R19','R20','N01','N02','N05','N06'].map(id=>coCases.find(x=>x.id===id).record).sort();
      const n01=coCases.find(x=>x.id==='N01').record,nrow=p.locator('.rec[data-record-id="'+n01+'"]');
      assert.deepEqual([await nrow.locator('.rec-date').innerText(),await nrow.locator('.age').innerText()],['','\u2014']);
      assert.match(await nrow.innerText(),/Task start date not reported/);
      // Folded after its start, the reason still shows (innerText leaves out what is folded).
      const long=p.locator('.rec[data-record-id="'+coCases.find(x=>x.id==='N06').record+'"] .task-comments');
      assert.equal(await long.getAttribute('open'),null);assert.match(await long.innerText(),/^Task start date not reported; .*\u2026\s*more$/);
      assert.match(await nrow.locator('.age').getAttribute('title'),/No start date on file, so no age can be counted\./);
      assert.deepEqual(lines.find(l=>l.split('\t')[0]===n01).split('\t').slice(-2),['','']);
      const tail=()=>p.locator('.rec:not(.hidden)').evaluateAll((els,n)=>els.slice(-n).map(e=>e.dataset.recordId).sort(),undated.length);
      assert.deepEqual(await tail(),undated);
      await p.locator('.rec:not(.hidden) .age').first().click();assert.deepEqual(await tail(),undated,'oldest first');
      await (await openDetails(nrow)).click();
      assert.match(await p.locator('#drawerBody .dr-decision').innerText(),/Task start date not reported/);
      await p.locator('#drFold-certificate-facts').click();
      assert.match(await p.locator('#drawerBody').innerText(),/Task Active Since\s+Not reported; the task was completed before, so no days are counted/);
      await p.keyboard.press('Escape');
      // Print keeps every row and its status.
      await p.emulateMedia({media:'print'});
      assert.equal(await p.locator('.rec:visible').count(),coListed.length);
      assert.equal(await p.locator('.rec:visible .st-pill',{hasNotText:/^(Waiting: |.*certificate fee)/i}).count(),coOwnShown);
      await p.emulateMedia({media:'screen'});
    });

    await scenario("C1: a failed Ready refresh explains the gap and a retry restores the certificate",async p=>{
      const state={answer:coAnswer};
      await coRoute(p,state);await coOpen(p);
      await p.locator('.card[data-cat="Permit Ready To Issue"]').click();
      const ready=p.locator('.rec:not(.hidden)');
      await ready.nth(4).evaluate(el=>el.scrollIntoView({block:'center'}));
      const here=()=>p.evaluate(()=>{
        const y=document.querySelector('.filterbar').getBoundingClientRect().bottom;
        const el=Array.from(document.querySelectorAll('#list .rec:not(.hidden)')).find(e=>e.getBoundingClientRect().bottom>y+16);
        return el && el.dataset.recordId;
      });
      await p.waitForFunction(()=>window.scrollY>0);
      const id=await here();assert.ok(id);
      const refresh=async()=>{await p.locator('#refreshBtn').evaluate(b=>b.click());await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);};
      state.answer='abort';await refresh();
      assert.equal(await ready.count(),0);
      assert.match(await p.locator('#emptyStateText').innerText(),/could not be refreshed.*confirmed ready.*Refresh Data/);
      state.answer=coAnswer;await refresh();
      assert.equal(await here(),id);
    });

    await scenario("certificates CO2: payment, completion, reopening, a bad answer, a timeout and an old copy keep the filter and never offer an action without current data",async p=>{
      const f03=coCases.find(x=>x.id==='F03'), f10=coCases.find(x=>x.id==='F10');
      const rowOf=c=>coAnswer.split('\n').find(l=>l.includes('RecordID="'+c.record+'"'));
      const paid=coAnswer.replace(rowOf(f03),rowOf(f03).replace('FeePaid="N"','FeePaid="Y"'));
      const state={answer:coAnswer};
      await coRoute(p,state);await coOpen(p);
      // Hold the synthetic response until the drawer is open. With a fixed
      // delay, a busy browser can lose the row before the click finishes.
      let drawerOpen;
      await p.unroute('**/db/certificates.xml');
      await p.route('**/db/certificates.xml',async r=>{
        await drawerOpen;
        const s=state.answer;
        if (s==='abort') return r.abort('timedout');
        return r.fulfill(typeof s==='string'?{contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:s}:s);
      });
      const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const drawer=()=>p.locator('#drawerBody').innerText();
      const refreshUnder=async c=>{
        if (await p.locator('#drawer:not(.hidden)').count()) await p.keyboard.press('Escape');
        let release;
        drawerOpen=new Promise(resolve=>{release=resolve;});
        try {
          await p.locator('#refreshBtn').click();
          await (await openDetails(p.locator('.rec[data-record-id="'+c.record+'"]'))).click();
          await p.locator('#drawer:not(.hidden)').waitFor();
        } finally {
          release();
        }
        await idle();
      };
      const waiting=coListed.filter(c=>c.expect.group==='waiting').length;
      // A filter (the Waiting card) and a search, both kept throughout.
      await p.locator('.card[data-cat="Needs Review"]').click();await count(p,waiting);
      await p.locator('#q').fill('2099');await count(p,waiting);
      const kept=async ()=>{
        assert.equal(await p.locator('.card[data-cat="Needs Review"] input').isChecked(),true);
        assert.equal(await p.locator('#q').inputValue(),'2099');
      };
      // The fee is paid: Ready in the open window; it leaves the Waiting filter.
      state.answer=paid;await refreshUnder(f03);
      assert.match(await drawer(),/Ready To Issue\s+Next Step\s+Confirm in Accela before issuing/);
      await count(p,waiting-1);await kept();
      // The certificate task is completed: no longer listed, never Ready.
      await p.keyboard.press('Escape');
      await p.locator('.card[data-cat="Needs Review"]').click();await count(p,coListed.length);
      state.answer=paid.replace(rowOf(f03).replace('FeePaid="N"','FeePaid="Y"'),'');
      await refreshUnder(f03);
      assert.doesNotMatch(await drawer(),/Ready To Issue/);
      await p.keyboard.press('Escape');
      await count(p,coListed.length-1);
      assert.equal(await p.locator('.rec[data-record-id="'+f03.record+'"]').count(),0);
      // Reopened (the row returns unpaid): Waiting again.
      state.answer=coAnswer;await refreshUnder(f10);await p.keyboard.press('Escape');
      await count(p,coListed.length);
      assert.match(await p.locator('.rec[data-record-id="'+f03.record+'"]').innerText(),/Waiting: 1 open/);
      await p.locator('.card[data-cat="Needs Review"]').click();await count(p,waiting);await kept();
      // Every kind of bad read, under an open window: nothing is Ready and no
      // instruction to close a task is given; the earlier copy stays listed.
      const stale={status:200,contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1',
        'X-Dashboard-Fetched-At':new Date(Date.now()-26*3600e3).toISOString()},body:coAnswer};
      for (const bad of ['<Report xmlns="SomethingElse"><x/></Report>','abort',stale]) {
        state.answer=bad;await refreshUnder(f03);
        const detail=await drawer();
        assert.doesNotMatch(detail,/close the task|Ready To Issue/i,JSON.stringify(bad).slice(0,40));
        assert.match(detail,/Refresh Certificate of Occupancy before acting/);
        await p.keyboard.press('Escape');
        await p.locator('.card[data-cat="Needs Review"]').click();
        await count(p,coListed.length);
        assert.equal(await p.locator('.rec:not(.hidden) .st-pill',{hasText:'Ready To Issue'}).count(),0,'no Ready without current data');
        for (const c of coListed.filter(c=>c.expect.group==='cleanup').slice(0,3)) {
          await (await openDetails(p.locator('.rec[data-record-id="'+c.record+'"]'))).click();
          assert.doesNotMatch(await drawer(),/close the task/i,c.id);
          await p.keyboard.press('Escape');
        }
        await p.locator('.card[data-cat="Needs Review"]').click();
        assert.equal(await p.locator('#q').inputValue(),'2099');
      }
      // Recovery: the warning clears, each group comes back, filters kept.
      state.answer=coAnswer;await refreshUnder(f10);
      const detail=await drawer();
      assert.doesNotMatch(detail,/Refresh Certificate of Occupancy/);
      assert.match(detail,/Certificate fee assessed, not invoiced/);
      await p.keyboard.press('Escape');
      await count(p,waiting);await kept();
      await p.locator('.card[data-cat="Needs Review"]').click();await count(p,coListed.length);
      assert.equal(await p.locator('.rec:not(.hidden) .st-pill',{hasNotText:/^(Waiting: |.*certificate fee)/i}).count(),coOwnShown);
      assert.doesNotMatch(await p.locator('#viewIncomplete').innerText(),/Certificate of Occupancy/);
    });

    // DV1: the issuance decision cases (tools/make_issuance_cases.py)
    // in a browser: rows, cards, the no-review queue, Full Details and Copy
    // list agree with the hand-written cases; then one permit is refreshed
    // through balance due, payment, a failed refresh, a new hold, its
    // release and completion.
    const dvDoc=JSON.parse(fs.readFileSync(path.join(root,'tests','fixtures','issuance_cases.json'),'utf8'));
    const dvAnswer=fs.readFileSync(path.join(root,'tests','fixtures','issuance_cases_answer.xml'),'utf8');
    const dvCats={'Ready To Issue':'Permit Ready To Issue','Balance Due':'Revisions Needed','Needs Verification':'Needs Review'};
    const dvIn=(view)=>{const seen=new Map();for(const c of dvDoc.cases)if(c.expect.views.includes(view))seen.set(c.record,c);return [...seen.values()];};
    const dvRoute=async(p,answer)=>{
      await p.route('**/db/issuance.xml',r=>{const a=answer();return a===null?r.fulfill({status:503,body:'Synthetic unavailable'}):
        r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:a});});
    };
    const dvRefresh=async p=>{await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);};
    const dvPill=(p,id)=>p.locator('.rec[data-record-id="'+id+'"] .track.on-line .st-pill');
    const dvCards=p=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('[data-card-count]')].map(e=>[e.getAttribute('data-card-count'),+e.textContent])));

    await scenario("DV1: every issuance case shows its decision in rows, cards, the no-review queue, Full Details and Copy List",async p=>{
      await dvRoute(p,()=>dvAnswer);
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      const issue=dvIn('issue');await count(p,issue.length);
      for(const c of issue)assert.equal(await dvPill(p,c.record).innerText(),c.expect.decision,'row: '+c.id+' ('+c.title+')');
      // Not listed, or listed by the query but outside every Online Permits queue.
      for(const c of dvDoc.cases.filter(x=>!x.expect.views.length))assert.equal(await p.locator('.rec[data-record-id="'+c.record+'"]:not(.hidden)').count(),0,c.id);
      const cards=await dvCards(p);
      for(const [d,cat] of Object.entries(dvCats))assert.equal(cards[cat],issue.filter(c=>c.expect.decision===d).length,'card '+d);
      for(const id of ['R22','N10','U05','R23']){
        const c=dvDoc.cases.find(x=>x.id===id);
        await (await openDetails(p.locator('.rec[data-record-id="'+c.record+'"]'))).click();
        const text=await p.locator('#drawerBody').innerText();
        assert.match(text,/needs verification/i,id);assert.doesNotMatch(text,/Ready To Issue\./,id);
        await p.keyboard.press('Escape');
      }
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;},
        write:async items=>{window.__clip=await (await items[0].getType('text/plain')).text();}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      const lines=await p.evaluate(()=>window.__clip.split(/\r?\n/).filter(Boolean));
      for(const c of issue){
        const line=lines.find(l=>l.split('\t')[0]===c.record);
        assert.ok(line&&line.includes(c.expect.decision),'copy: '+c.id);
        if(c.expect.decision==='Needs Verification')assert.ok(line.includes(c.expect.blockers.join(', ')),'copy blockers: '+c.id+' '+line);
      }
      // D-108: a record status that speaks against issuing is named: in the hover text of Needs
      // Verification (7.77), and on the row itself beside a balance.
      const row=id=>p.locator('.rec[data-record-id="'+dvDoc.cases.find(x=>x.id===id).record+'"]');
      const verify=id=>row(id).locator('.st-check:visible').getAttribute('title');
      assert.match(await verify('K15'),/Record status in Accela: Rejected/);assert.doesNotMatch(await row('K15').innerText(),/Rejected/);
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      assert.match(await verify('K16'),/Record status in Accela: Additional Info Requested/);assert.doesNotMatch(await row('K16').innerText(),/Additional Info|Check /);
      assert.match(await row('K17').innerText(),/Balance Due\s+\$25\s+Additional Info Requested/);
      assert.doesNotMatch(await row('G02').innerText(),/Requested/);
      await p.evaluate(()=>{window.__clip='';});await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      assert.match(await p.evaluate(id=>window.__clip.split(/\r?\n/).find(l=>l.startsWith(id)),dvDoc.cases.find(x=>x.id==='K17').record),/Balance Due \$25(\.00)? \u2014 Additional Info Requested/);
    });

    // A card and its choices are each view's own, and are kept while other views
    // are visited, over a refresh and with Save My Filters. A saved view of 7.75
    // or 7.76, which also noted how the card was chosen (byChip), still opens.
    await scenario("Show row: the card and its choice stay after other views, a refresh and a new start",async p=>{
      await dvRoute(p,()=>dvAnswer);
      await p.goto(origin);const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await idle();
      const view=async v=>{await p.locator('input[name=rt][value='+v+']').locator('..').click();await idle();};
      const chip=()=>p.locator('#subChips .subchip',{hasText:'Assigned For Initial Review'}),card=()=>p.locator('#cardsArea .card',{hasText:'Needs Review'});
      const on=()=>p.locator('.f-cat:checked,.f-needsub:checked').evaluateAll(a=>a.map(e=>e.value).join());
      await view('zon');await card().click();
      await view('plan');assert.equal(await p.locator('#subChips').isVisible(),false,'no card here');await card().click();await chip().click();const both=await on();
      await view('zon');assert.equal(await on(),'Needs Review');
      await view('issue');await view('plan');assert.equal(await on(),both);await p.locator('#refreshBtn').click();await idle();
      await openDisplay(p);await p.locator('#saveFiltersBtn').click();
      await p.evaluate(()=>{const k='permit-dash-view-filters',m=JSON.parse(localStorage.getItem(k));m.plan.byChip=['Needs Review'];localStorage.setItem(k,JSON.stringify(m));});
      await p.reload();await idle();assert.equal(await on(),both);assert.equal(await p.locator('#subChips .subchip:visible').count(),2);
      await chip().click();assert.equal(await on(),'Needs Review');
    });

    // D-108: one Show row in every view, and no choice there empties the list
    // against its own number. Every view of both sections, with full issuance data.
    await scenario("Show row: every view has only the choices of the selected card, under the cards, and each lists the number it shows",async p=>{
      await dvRoute(p,()=>dvAnswer);
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      await p.goto(origin);const idle=async()=>{await p.waitForTimeout(30);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled&&!document.querySelector('#reportBadges [data-state=loading],#reportBadges [data-state=refreshing]'));};await idle();
      const rows=()=>p.locator('.rec:not(.hidden)').count().then(String);
      const state=()=>p.evaluate(()=>{
        const seen=e=>!!e&&!!e.offsetParent&&e.getBoundingClientRect().height>0,sub=document.getElementById('subChips'),queue=document.getElementById('queueChips'),cards=document.getElementById('cardsArea');
        const shows=[sub,queue].filter(seen),at=e=>e.getBoundingClientRect();
        // From the top down: the queues of the view, its cards, then what a card splits into, then the list.
        const order=[queue,cards,sub,document.getElementById('list')].filter(e=>seen(e)&&at(e).height>0);
        return {shows:shows.length,ordered:order.every((e,i)=>!i||at(order[i-1]).bottom<=at(e).top+1),
          chips:seen(sub)?Array.from(sub.querySelectorAll('.subchip')).filter(seen).map(e=>[e.querySelector('input').value,e.querySelector('.subchip-n').textContent]):[]};});
      let withChoices=[],tried=0;
      for(const section of await p.locator('#sectionSwitch input').evaluateAll(a=>a.map(e=>e.value))){
        await p.locator('#sectionSwitch input[value="'+section+'"]').locator('..').click();
        for(const view of await p.locator('input[name=rt]').evaluateAll(a=>a.filter(e=>e.parentElement.offsetParent).map(e=>e.value))){
          await p.locator('input[name=rt][value="'+view+'"]').locator('..').click();await idle();
          assert.equal((await state()).chips.length,0,view+': no card, no choices');
          for(const cat of await p.locator('#cardsArea .f-cat').evaluateAll(a=>a.filter(e=>e.parentElement.offsetParent).map(e=>e.value))){
            const card=p.locator('#cardsArea .f-cat[value="'+cat+'"]').locator('..');await card.click();
            const s=await state(),before=await rows();
            assert.ok(s.shows<=1,view+': '+s.shows+' Show rows');assert.ok(s.ordered,view+': queues, cards, choices, list');
            const own={'Needs Review':/^(Under Review|Revision Received)$/,'Permit Ready To Issue':view==='co'?/^co(-none|-idle|:.+)$/:/^(Ready To Issue|Balance Due|Needs Verification|Waiting On Building Permit|Needs Professional)$/}[cat]||/^$/;
            for(const [value] of s.chips)assert.match(value,own,view+' '+cat);
            if(s.chips.length&&!withChoices.includes(view))withChoices.push(view);
            for(const [value,n] of s.chips){
              if(!/^\d+$/.test(n))continue;
              const chip=p.locator('.f-needsub[value="'+value+'"]').locator('..');
              await chip.click();assert.equal(await rows(),n,view+' '+value);await chip.click();assert.equal(await rows(),before,view+' '+value+' let go');tried++;
            }
            await card.click();
          }
        }
      }
      assert.deepEqual(withChoices.slice(0,4),['plan','zon','sign','hist']);assert.ok(!withChoices.includes('issue'));assert.ok(tried>=10,String(tried));
    });

    // The visual review of December 29, 2026: one name for one kind of row, and
    // only choices that can find something.
    await scenario("Queue row and Queue list: a row that opens another list is named Queue, and each list offers only what its view has",async p=>{
      await dvRoute(p,()=>dvAnswer);await p.goto(origin);
      const open=async v=>{await p.locator('input[name=rt][value='+v+']').locator('..').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        return p.evaluate(()=>{const seen=e=>!!e&&!!e.offsetParent;
          return {row:Array.from(document.querySelectorAll('#queueChips .queue-chips-l,#subChips .queue-chips-l')).filter(seen).map(e=>e.textContent),
            list:seen(document.getElementById('queuePreset'))?Array.from(document.querySelectorAll('#queuePreset option')).filter(o=>!o.hidden&&!o.hasAttribute('data-queue-of')).map(o=>o.textContent):null,
            heads:(()=>{const box=e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect();};
              return box(document.getElementById('lhDays')).left-box(document.getElementById('lhDate')).right;})()};});};
      const work=['All Permits','My Review Queue','Unassigned','Overdue','Waiting On Applicant'];
      for(const v of ['plan','zon','sign','hist'])assert.deepEqual(await open(v).then(s=>[s.row,s.list]),[[],work],v);   // Show opens with a card (7.77)
      assert.deepEqual((await open('issue')).row,['Queue','Clean-Up']);
      const issued=await open('issued');assert.deepEqual([issued.row,issued.list],[['Queue'],null]);
      const co=await open('co');assert.deepEqual([co.row,co.list],[[],null]);
      // "Issued Days Since Issue" read as one heading.
      assert.ok(issued.heads>=8,String(issued.heads));assert.ok(co.heads>=8,String(co.heads));
      // The list is back in the next view.
      assert.deepEqual((await open('plan')).list,work);
    });

    // 7.76 (maintainer, December 29, 2026: "make the visual WCAG 2.2 compliant").
    for(const theme of ['light','dark'])await scenario("WCAG 2.2: text, control edges and targets in every view, Full Details, the contacts and the panels, "+theme,async p=>{
      await dvRoute(p,()=>dvAnswer);
      for(const [name,schema] of [['co_cases_answer',3]])await p.route('**/db/certificates.xml',r=>r.fulfill({contentType:'application/xml',
        headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':String(schema)},body:fs.readFileSync(path.join(root,'tests','fixtures',name+'.xml'),'utf8')}));
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      await p.goto(origin);const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await idle();
      await p.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
      const problems=[];let read=0;
      const check=async where=>{await p.waitForTimeout(220);const r=await p.evaluate(wcagProblems);read+=r.read;r.bad.forEach(b=>problems.push(where+': '+b));};
      for(const section of await p.locator('#sectionSwitch input').evaluateAll(a=>a.map(e=>e.value))){
        await p.locator('#sectionSwitch input[value="'+section+'"]').locator('..').click();await idle();
        const views=await p.locator('input[name=rt]').evaluateAll(a=>a.filter(e=>e.parentElement.offsetParent).map(e=>e.value));
        for(const view of views.length?views:[section]){
          if(views.length)await p.locator('input[name=rt][value="'+view+'"]').locator('..').click();
          await idle();await check(view);
          const details=p.locator('.rec:not(.hidden) .details-btn:visible').first();
          if(await details.count()){await details.click();await check(view+' Full Details');await p.keyboard.press('Escape');}
          const contacts=p.locator('.rec:not(.hidden) .cbtn:visible').first();
          if(await contacts.count()){await contacts.click();await check(view+' contacts');await p.keyboard.press('Escape');}
        }
      }
      await p.locator('#sectionSwitch input[value=bcr]').locator('..').click();await idle();
      await p.locator('input[name=rt][value=plan]').locator('..').click();await idle();
      await p.locator('#cardsArea .card',{hasText:'Needs Review'}).click();await p.locator('#subChips .subchip:visible').first().click();await openFilters(p);await check('filters and a choice');
      for(const id of ['metricsBtn','workCenterBtn','problemBtn']){if(id==='problemBtn')await p.locator('#moreMenuBtn').click();await p.locator('#'+id).click();await check(id);await p.keyboard.press('Escape');}
      assert.deepEqual(problems,[]);assert.ok(read>400,'text read: '+read);
    });

    // The one card of Issued Permits is a data error, whatever was open before.
    await scenario("Issued Date Unreadable shows at once after a queue without cards",async p=>{
      await dvRoute(p,()=>dvAnswer);
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},
        body:'<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Details_Collection><Details RecordID="ISD-2099-7601" IssuedDate="not a date" RecordGroup="Permitting" RecordType="Building" Status="Issued"/></Details_Collection></Report>'}));
      await p.goto(origin);const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await idle();
      const view=async v=>{await p.locator('input[name=rt][value='+v+']').locator('..').click();await idle();};
      const card=p.locator('#cardsArea .card[data-cat="Other"]');
      await view('issued');await count(p,1);assert.equal(await card.isVisible(),true,'opened first');
      await view('issue');await p.locator('#queueChips [data-queue-view=needinfo]').click();await idle();
      assert.equal(await p.locator('#cardsArea').isVisible(),false);
      await view('issued');await count(p,1);assert.equal(await card.isVisible(),true,'after Needs Information');
    });

    // Read the public export independently of the DOM and the decision helpers.
    async function copiedDecision(p,id){
      await p.evaluate(()=>{window.__decision=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.__decision=await (await items[0].getType('text/plain')).text();},
        writeText:async t=>{window.__decision=t;}}});});
      await p.locator('#copyListBtn').click();
      await p.waitForFunction(()=>window.__decision!==null);
      const lines=(await p.evaluate(()=>window.__decision)).split(/\r?\n/).map(l=>l.split('\t')).filter(a=>a[0]===id);
      assert.equal(lines.length,1,id);
      return lines[0].slice(4,7);
    }

    await scenario("B1: refresh recomputes automatic ticks but keeps staff selections and clears",async p=>{
      const step=dvDoc.sequence[2],id=step.record;
      let extra='';
      await dvRoute(p,()=>step.answer.replace('<Details ','<Details ApplicantEmail="pat@example.com; bad@-example.com" ApplicantName="Pat Example" '+extra+' '));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,1);
      const row=p.locator('.rec[data-record-id="'+id+'"]'),panel=row.locator('.cpanel');
      const open=async()=>{if(!await panel.isVisible())await row.locator('.cbtn').click();};
      await open();
      assert.equal(await panel.locator('.contact-record .pid').innerText(),id);
      assert.equal(await panel.locator('.pick[data-auto]').count(),1);
      assert.match(await panel.innerText(),/bad@-example.com — Not a usable address/);
      const another='ProfName="Pat Example" ProfEmail="second@example.com"';
      extra=another;await dvRefresh(p);await open();
      assert.equal(await panel.locator('.pick').count(),2);
      assert.equal(await panel.locator('.pick:checked').count(),0);
      const address=panel.locator('.cemail').filter({hasText:'pat@example.com'});
      await address.click();assert.equal(await address.locator('.pick').isChecked(),true);
      await panel.locator('input[value=issuance_blank]').check();
      await dvRefresh(p);await open();
      assert.equal(await address.locator('.pick').isChecked(),true);
      assert.equal(await panel.locator('input[value=issuance_blank]').isChecked(),true);
      await address.click();extra='';await dvRefresh(p);await open();
      assert.equal(await panel.locator('.pick:checked').count(),0);
      assert.equal(await panel.locator('.email-summary').innerText(),'Choose an address.');
      await row.locator('.cbtn').click();await (await openDetails(row)).click();
      assert.equal(await p.locator('#drawerBody .contact-record').count(),0);
      assert.equal(await p.locator('#drawerBody .pick:checked').count(),1);
    });

    await scenario("7.83: the page never ticks a contact in doubt: reports that disagree about the record, issuance rows that conflict, a report that failed",async p=>{
      const step=dvDoc.sequence[2],id=step.record;
      const one=step.answer;
      const line=/<Details [\s\S]*?\/>/.exec(one)[0];
      const key=n=>' AccelaID1="99AAA" AccelaID2="00000" AccelaID3="'+n+'"';
      const bare=line.replace(/ AccelaID\d="[^"]*"/g,'');
      const good=one.replace(line,bare.replace('<Details ','<Details'+key('00201')+' '));
      let answer=good,main='';
      await dvRoute(p,()=>answer);
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'+
        '<Details RECORD_ID="'+id+'" ASI_EMAIL="pat@example.com" ASI_CONTACT_PERSON="Pat Example" ACTIVE_WORKFLOW="Permit Issuance" Intake_STATUS_DATE="2098-09-01T00:00:00" PlanReview_STATUS="Approved" PlanReview_STATUS_DATE="2098-09-22T00:00:00" '+main+'/></Details_Collection></Tablix1></Report>'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,1);
      const row=p.locator('.rec[data-record-id="'+id+'"]'),panel=row.locator('.cpanel');
      const ticks=async()=>{if(!await panel.isVisible())await row.locator('.cbtn').click();return panel.locator('.pick:checked').count();};
      assert.equal(await ticks(),1,'one good address');
      main='B1_PER_ID1="99BBB" B1_PER_ID2="00000" B1_PER_ID3="00999"';await dvRefresh(p);
      assert.match(await (async()=>{await (await openDetails(row)).click();const t=await p.locator('#drawerBody').innerText();
        assert.equal(await p.locator('#drawerBody .pick:checked').count(),0,'Full Details');await p.keyboard.press('Escape');return t;})(),/Sources disagree/);
      assert.equal(await ticks(),0,'two Accela keys');
      main='';await dvRefresh(p);assert.equal(await ticks(),1,'they agree again');
      answer=good.replace('</Details_Collection>',bare.replace('<Details ','<Details'+key('00201')+' ').replace(/Balance="[^"]*"/,'Balance="7"')+'</Details_Collection>');
      await dvRefresh(p);assert.equal(await ticks(),0,'issuance rows that conflict');
      answer=good;await dvRefresh(p);assert.equal(await ticks(),1);
      answer=null;await dvRefresh(p);assert.equal(await ticks(),0,'a kept copy');
      // Nor while it is asked for again.
      let go;const held=new Promise(r=>{go=r;});
      await p.route('**/db/issuance.xml',async r=>{await held;await r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:good});});
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>document.getElementById('refreshBtn').disabled);
      assert.equal(await ticks(),0,'while it loads again');
      await row.locator('.cbtn').click();assert.equal(await ticks(),0,'opened while it loads again');
      go();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await ticks(),1,'current again');
    });

    await scenario("P1: fee changes across the row, details, Copy List and Contacts",async p=>{
      const steps=dvDoc.sequence.slice(2),id=steps[0].record;
      let step=0;
      await dvRoute(p,()=>step<0?null:steps[step].answer.replace('<Details ','<Details ApplicantEmail="sample@example.com" ApplicantName="Pat Example" '));
      await p.clock.setFixedTime(new Date(2099,0,9,10));
      await p.goto(origin);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,1);
      const row=p.locator('.rec[data-record-id="'+id+'"]');
      const fee='studio_t1539278124-1947755201-1687790868';
      for(const [n,status,copy,action] of [
        [0,'Balance Due','Balance Due $120','Check payment'],
        [1,'Ready To Issue','Ready To Issue','Confirm in Accela'],
        [-1,'Needs Verification','Needs Verification — Refresh required','Refresh Data, or check Accela'],
        [2,'Needs Verification','Needs Verification — Hold or lock','Check hold or lock']
      ]){
        step=n;if(n!==0)await dvRefresh(p);
        assert.equal(await dvPill(p,id).innerText(),status);
        assert.equal((await row.innerText()).includes('$120'),n===0);
        assert.deepEqual(await copiedDecision(p,id),[copy,'01/05/2099','4']);
        await (await openDetails(row)).click();
        const detail=await p.locator('#drawerBody .dr-decision').innerText();
        assert.ok(detail.includes(status) && detail.includes(action),detail);
        assert.equal(detail.includes('$120'),n===0);
        assert.match(detail,/Workflow Status: In Progress[\s\S]*Permit Issuance status date, 01\/05\/2099/);
        await p.keyboard.press('Escape');
        await row.locator('.cbtn').click();
        assert.equal(await row.locator('.tmpl-opt input[value="'+fee+'"]').count(),n===0?1:0);
        assert.equal(await row.locator('.tmpl-opt input:checked').inputValue(),n===0?fee:'issuance_blank');
        // Issuance gave this address: while only a kept copy of it is shown, staff tick it themselves.
        assert.equal(await row.locator('.pick').isChecked(),n!==-1);
        assert.match(await row.locator('.email-summary').innerText(),n===-1?/^Choose an address\.$/:n===0?/Permit Balance Due, to 1 address/:/Blank Email, to 1 address/);
      }
    });

    await scenario("P1: a reopened certificate separates task status, issue date and manual checks",async p=>{
      const id=coCases.find(c=>c.id==='F03').record;
      const line=coAnswer.split('\n').find(l=>l.includes('RecordID="'+id+'"'));
      const next=line.replace('FeePaid="N"','FeePaid="Y"').replace('CoTaskReopened="N"','CoTaskReopened="Y"')
        .replace('CoTaskStatus=""','CoTaskStatus="In Process"').replace('CoTaskComment=""','CoTaskComment="Private fixture note"');
      const state={answer:coAnswer};
      await coRoute(p,state);await coOpen(p);
      const row=p.locator('.rec[data-record-id="'+id+'"]');
      const flag='Certificate task was reopened';
      for(const [answer,status,reason,date,basis] of [
        [coAnswer,'Waiting: 1 open','Certificate fee not paid','11/20/2026','task start'],
        [coAnswer.replace(line,next),'In Process',flag,'12/01/2026','task status date'],
        ['abort','Waiting: 1 open','Refresh Certificate of Occupancy before acting, '+flag,'11/20/2026','task start']
      ]){
        if(answer!==coAnswer){state.answer=answer;await dvRefresh(p);}
        const listed=await row.innerText();
        assert.ok(listed.includes(status) && listed.includes(date),listed);
        const [summary,from]=await copiedDecision(p,id);
        assert.equal(summary,status+' — '+reason);
        assert.equal(from,date);
        await (await openDetails(row)).click();
        const detail=await p.locator('#drawerBody .dr-decision').innerText();
        assert.ok(detail.includes(status) && detail.includes(basis+', '+date),detail);
        assert.equal(detail.includes('Ready To Issue'),status==='In Process');
        for(const label of reason.split(', '))assert.ok(detail.includes(label) && listed.includes(label),label);
        await p.keyboard.press('Escape');
      }
    });

    await scenario("P1: Issued Permits arrives after Contacts opens on a reviewed permit",async p=>{
      const step=dvDoc.sequence[3],id=step.record;
      await dvRoute(p,()=>step.answer);
      const reply=(r,body)=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':body.includes('DashboardIssuedPermits')?'3':'1'},body});
      await p.route('**/ssrs.xml',r=>reply(r,'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'+
        '<Details RECORD_ID="'+id+'" ASI_EMAIL="a@example.com" ASI_CONTACT_PERSON="Pat Example" ACTIVE_WORKFLOW="Permit Issuance" Intake_STATUS_DATE="2098-09-01T00:00:00" PlanReview_STATUS="Approved" PlanReview_STATUS_DATE="2098-09-22T00:00:00"/></Details_Collection></Tablix1></Report>'));
      let release;
      const gate=new Promise(resolve=>{release=resolve;});
      await p.route('**/db/issued.xml',async r=>{
        await gate;
        return reply(r,'<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Details_Collection><Details RecordID="'+id+'" IssuedDate="2099-01-07" RecordGroup="Permitting" RecordType="Building" Status="Issued"/></Details_Collection></Report>');
      });
      await p.clock.setFixedTime(new Date(2099,0,9,10));
      await p.goto(origin);const idle=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await idle();
      const view=v=>p.locator('input[name=rt][value='+v+']').locator('..').click();
      const row=p.locator('.rec[data-record-id="'+id+'"]');
      const reminder=row.locator('.tmpl-opt input[value="studio_t1981350196-1855480435-1981996322"]');
      try{
        const request=p.waitForRequest('**/db/issued.xml');
        await view('issued');await request;await view('plan');
        await row.locator('.cbtn').click();
        assert.ok(await reminder.isChecked());
      }finally{release();}
      // The list and its open panel are drawn again when Issued Permits has answered.
      await p.waitForFunction(()=>!document.querySelector('#reportBadges [data-state=loading],#reportBadges [data-state=refreshing]'));
      await idle();await reminder.waitFor({state:'detached'});
      if(!await row.locator('.cpanel').isVisible())await row.locator('.cbtn').click();
      assert.equal(await reminder.count(),0);
      assert.ok(await row.locator('.tmpl-opt input[value="main_blank"]').isChecked());
      await view('issued');await idle();
      assert.deepEqual(await copiedDecision(p,id),['Issued','01/07/2099','2']);
      assert.match(await row.innerText(),/01\/07\/2099[\s\S]*Issued/);
      await (await openDetails(row)).click();
      assert.match(await p.locator('#drawerBody .dr-decision').innerText(),/Issued[\s\S]*01\/07\/2099/);
      await p.keyboard.press('Escape');
    });

    await scenario("DV1: one permit through balance due, payment, a failed refresh, a new hold, its release and completion",async p=>{
      let step=0;const steps=dvDoc.sequence.slice(2),id=steps[0].record;
      await dvRoute(p,()=>step<0?null:steps[step].answer);
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,1);
      const ready=async n=>assert.equal((await dvCards(p))['Permit Ready To Issue'],n);
      assert.equal(await dvPill(p,id).innerText(),'Balance Due');await ready(0);
      step=1;await dvRefresh(p);
      assert.equal(await dvPill(p,id).innerText(),'Ready To Issue');await ready(1);
      // A failed refresh keeps the row and withdraws Ready until a current read.
      step=-1;await dvRefresh(p);
      assert.equal(await dvPill(p,id).innerText(),'Needs Verification');assert.equal(await p.locator('[data-card-count="Permit Ready To Issue"]').textContent(),'–');
      assert.match(await dvPill(p,id).getAttribute('title'),/not current; refresh or check Accela/);
      step=2;await dvRefresh(p);
      assert.equal(await dvPill(p,id).innerText(),'Needs Verification');
      assert.match(await dvPill(p,id).getAttribute('title'),/hold or lock applied/);
      // The Ready filter stays chosen while the hold is released.
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,0);
      step=3;await dvRefresh(p);await count(p,1);
      assert.equal(await dvPill(p,id).innerText(),'Ready To Issue');await ready(1);
      await (await openDetails(p.locator('.rec[data-record-id="'+id+'"]'))).click();
      assert.match(await p.locator('#drawerBody').innerText(),/Ready To Issue/);await p.keyboard.press('Escape');
      step=4;await dvRefresh(p);await count(p,0);await ready(0);
      assert.equal(await p.locator('.rec[data-record-id="'+id+'"]').count(),0);
    });

    // D-13 and D-29: old permits in the two issuance queues show their age
    // without a colour, and Online Permits never offers the Overdue queue.
    await scenario("D-13: issuance ages show without colours, Overdue is not offered, and Building Code keeps both",async p=>{
      const old=dvAnswer.replace(/ StatusDate="[^"]*"/g,' StatusDate="2098-09-22T00:00:00"');
      const main='<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'+
        '<Details RECORD_ID="BLDRES-2099-09001" ACTIVE_WORKFLOW="Permit Issuance" Intake_STATUS_DATE="2098-09-01T00:00:00" PlanReview_STATUS="Approved" PlanReview_STATUS_DATE="2098-09-22T00:00:00"/></Details_Collection></Tablix1></Report>';
      await dvRoute(p,()=>old);
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:main}));
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');
        localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'issue',preset:'overdue'}));}});
      await p.goto(origin);await settled(p,VIEW_REPORTS.issue);
      const overdue=()=>p.locator('#queuePreset option[value="overdue"]').evaluate(o=>o.hidden);
      const ages=()=>p.locator('.rec:not(.hidden) .age').evaluateAll(a=>a.map(x=>[x.innerText.trim(),x.className.match(/age-(ok|warn|alert|done|nodate)/)[1]]));
      // The saved Overdue opens as All, with every permit listed.
      assert.equal(await p.locator('input[name=rt][value=issue]').isChecked(),true);
      assert.equal(await p.locator('#queuePreset').inputValue(),'all');
      await count(p,dvIn('issue').length);
      assert.ok((await ages()).every(([d,s])=>d==='120'&&s==='ok'));
      assert.equal(await p.locator('.rec.age-warn:not(.hidden), .rec.age-alert:not(.hidden)').count(),0);
      for(const v of ['intake','needinfo','intakeother','issue']){
        await p.locator('#queueChips [data-queue-view="'+v+'"]').click();
        await settled(p,VIEW_REPORTS[v]);
        assert.equal(await overdue(),true,v);
      }
      await count(p,dvIn('issue').length);
      assert.ok((await ages()).every(([d,s])=>d==='120'&&s==='ok'));
      // Typing a letter in the closed list never picks a choice that is not shown.
      const type=async key=>{await p.waitForTimeout(1100);await p.locator('#queuePreset').focus();await p.keyboard.press(key);await p.waitForTimeout(150);
        return p.locator('#queuePreset').inputValue();};
      assert.equal(await type('o'),'all');await count(p,dvIn('issue').length);
      assert.equal(await type("n"),"all"); // Needs Information is a chip only.
      assert.ok(await p.locator("[data-queue-view=needinfo]").isVisible());
      // Building Code: the same date is red, and Overdue finds it. The choice
      // does not follow into Online Permits, and is kept for the way back.
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,1);
      assert.equal(await overdue(),false);assert.deepEqual(await ages(),[['120','alert']]);
      assert.equal(await type('o'),'overdue');await count(p,1);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,dvIn('issue').length);
      assert.equal(await p.locator('#queuePreset').inputValue(),'all');
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('#queuePreset').inputValue(),'overdue');
    });

    // Wider than D-29: a Queue choice that is not shown cannot be picked by
    // typing its first letter in the closed list, in any view, and every
    // choice that is shown can be.
    await scenario("Queue list: hidden choices cannot be typed and shown ones can be chosen, in every view",async p=>{
      await dvRoute(p,()=>dvAnswer);
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const queue=p.locator('#queuePreset');
      const open=async rt=>{
        await p.evaluate(rt=>{const r=document.querySelector('input[name=rt][value="'+rt+'"]');r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));},rt);
        await settled(p,VIEW_REPORTS[rt]);
      };
      const choices=()=>queue.locator('option').evaluateAll(o=>o.map(x=>({value:x.value,hidden:x.hidden,disabled:x.disabled})));
      const type=async key=>{await p.waitForTimeout(1100);await queue.focus();await p.keyboard.press(key);await p.waitForTimeout(150);return queue.inputValue();};
      const views=await p.locator('input[name=rt]').evaluateAll(r=>r.map(x=>x.value));
      const shown={};
      for(const rt of views.concat(views[0])){                       // and back to the first
        await open(rt);
        const all=await choices();
        assert.ok(all.every(c=>c.disabled===c.hidden),rt+' '+JSON.stringify(all.filter(c=>c.disabled!==c.hidden)));
        shown[rt]=all.filter(c=>!c.hidden).map(c=>c.value);
      }
      // By hand: what three views show.
      assert.deepEqual(shown.plan,['all','mine','unassigned','overdue','applicant']);
      assert.deepEqual(shown.lu,['all','mine','unassigned','applicant','ready','lmone','lmcheck','bpapproved','bpunchecked']);
      assert.deepEqual(shown.issue.filter(v=>!v.startsWith('view:')),['all','mine','unassigned','applicant']);
      // 7.76: no review there, so nobody assigned and none waiting for an applicant; with one choice the list is hidden.
      assert.deepEqual(shown.issued,['all']);assert.deepEqual(shown.co,['all']);
      // D-46: nor in the Issued Permits queues, where it would open Issued Permits.
      for(const rt of ['needinsp','nextinsp','failinsp','expiring','renewal','expired'])assert.ok(!shown[rt].includes('overdue'),rt);
      // 7.63: an Online Permits queue offers no choice that would silently leave it.
      for(const rt of ['needinfo','intake','intakeother'])assert.deepEqual(shown[rt].filter(v=>['mine','applicant','unassigned','overdue'].includes(v)),['mine','applicant'],rt);
      for(const rt of ['plan','zon','sign','hist'])assert.ok(shown[rt].includes('overdue'),rt);
      for(const rt of ['plan','lu','issue'])for(const value of shown[rt]){
        await open(rt);await queue.selectOption(value);
        assert.equal(await queue.inputValue(),value,rt+' '+value);
        await open(rt);await queue.selectOption('all');
      }
      // Building Code: L would be "LM Ready To Advance", N "Needs Information".
      await open('plan');
      assert.equal(await type('l'),'all');assert.equal(await type('n'),'all');assert.equal(await type('o'),'overdue');
      // Site Plan: O is its own choice there, not Overdue; N and I are Online Permits queues.
      await open('lu');
      assert.equal(await type('n'),'all');assert.equal(await type('i'),'all');assert.equal(await type('o'),'lmone');
      await open('issued');assert.equal(await queue.isVisible(),false);assert.equal(await queue.inputValue(),'all');
      await open('co');assert.equal(await queue.isVisible(),false);await open('plan');assert.equal(await queue.isVisible(),true);
      // A saved Overdue from before opens each of the two views as All.
      const answer=(url,file,schema)=>p.route(url,r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':schema},
        body:fs.readFileSync(path.join(root,'tests','fixtures',file),'utf8')}));
      await answer('**/db/issued.xml','issued_cases_answer.xml','3');await answer('**/db/certificates.xml','co_cases_answer.xml','3');
      for(const rt of ['issued','co']){
        await p.evaluate(rt=>{localStorage.clear();localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt,preset:'overdue'}));},rt);
        await p.reload();await p.waitForFunction(rt=>!document.getElementById('refreshBtn').disabled&&
          document.querySelector('input[name=rt][value='+rt+']').checked&&document.querySelector('.rec:not(.hidden)'),rt);
        await settled(p,VIEW_REPORTS[rt]);
        assert.equal(await queue.inputValue(),'all',rt);
      }
    });

    // DV2: the intake decision cases (tools/make_intake_cases.py) in a
    // browser on the cases' fixed clock (18 March 2099): chips, rows, age
    // warnings and daily counts per queue; then one permit from submission
    // to Ready To Issue across refreshes.
    const itDoc=JSON.parse(fs.readFileSync(path.join(root,'tests','fixtures','intake_cases.json'),'utf8'));
    const itAnswer=fs.readFileSync(path.join(root,'tests','fixtures','intake_cases_answer.xml'),'utf8');
    const itEmpty=itDoc.sequence[0].issuance_answer;
    const itRoute=async(p,intake,issuance)=>{
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},body:intake()}));
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body:issuance()}));
    };
    const itOpen=async p=>{
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await settled(p,VIEW_REPORTS.issue);
    };
    const itChip=(p,id)=>p.locator('#queueChips [data-queue-view="'+id+'"]');

    await scenario("DV2: every intake case is in its queue with its age warning, and the chips and daily counts agree",async p=>{
      await itRoute(p,()=>itAnswer,()=>itEmpty);await itOpen(p);
      const views={intake:'intake',needinfo:'needinfo',other:'intakeother'};
      const listed=itDoc.cases.filter(c=>c.expect.listed);
      const n=q=>listed.filter(c=>c.expect.queue===q).length;
      for(const [q,v] of Object.entries(views)){
        await p.waitForFunction(([v,k])=>new RegExp('^'+k+'\\b').test((document.querySelector('#queueChips [data-queue-view='+v+']')||{}).innerText||''),[v,n(q)]);
        await itChip(p,v).click();await count(p,n(q));
        for(const c of listed.filter(x=>x.expect.queue===q)){
          const cls=await p.locator('.rec[data-record-id="'+c.record+'"] .age').getAttribute('class');
          assert.ok(cls.includes('age-'+c.expect.level),'age: '+c.id+' '+cls);
          assert.match(await p.locator('.rec[data-record-id="'+c.record+'"] .age').innerText(),new RegExp('^\\s*'+c.expect.days+'\\b'),'days: '+c.id);
        }
      }
      for(const c of itDoc.cases.filter(x=>!x.expect.listed))assert.equal(await p.locator('.rec[data-record-id="'+c.record+'"]').count(),0,c.id);
      assert.deepEqual(Object.values(await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-intake-trend')))),[[n('intake'),n('needinfo'),n('other'),listed.filter(c=>/^B(01|02|03|06|12|14|16)$/.test(c.id)).length]]);
    });

    await scenario("Online Permits: Intake and Needs Information start with the oldest; a chosen order holds, also after Reset; Intake Task Still Open names the Intake status",async p=>{
      await p.addInitScript(()=>{
        if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');
          localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'needinfo',preset:'online-unassigned'}));}
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
          write:async items=>{window.orderCopy=await (await items[0].getType('text/plain')).text();}}});
      });
      await itRoute(p,()=>itAnswer,()=>itEmpty);
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const rows=()=>p.locator('.rec:not(.hidden)').evaluateAll(l=>l.map(r=>[r.dataset.recordId,Number(r.querySelector('.age').innerText)]));
      const inQueue=q=>itDoc.cases.filter(c=>c.expect.queue===q);
      // The order on screen and in the copied list, for the hand-written ages.
      const expectOrder=async(where,want,direction)=>{
        const shown=await rows(),ages=want.map(c=>c.expect.days).sort((a,b)=>direction*(a-b));
        assert.ok(new Set(ages).size>1,where+' can show an order');
        assert.deepEqual(shown.map(r=>r[1]),ages,where);
        await p.evaluate(()=>{window.orderCopy='';});
        await p.locator('#copyListBtn').click();await p.waitForFunction(()=>window.orderCopy);
        const copied=(await p.evaluate(()=>window.orderCopy)).split('\r\n').slice(1).map(l=>l.split('\t'));
        assert.deepEqual(copied.map(c=>[c[0],Number(c[6])]),shown,where+' copied');
      };
      const show=async(view,q)=>{await itChip(p,view).click();await count(p,inQueue(q).length);};
      const unassigned=inQueue('needinfo').filter(c=>!c.expect.staff);
      assert.ok(unassigned.length<inQueue('needinfo').length);
      await count(p,unassigned.length);
      assert.equal(await p.locator('#queuePreset').inputValue(),'online-unassigned','the saved filter is kept');
      await expectOrder('a saved filter opens oldest first',unassigned,-1);
      await p.locator('#queuePreset').selectOption('all');await count(p,inQueue('needinfo').length);
      await expectOrder('needinfo',inQueue('needinfo'),-1);
      await show('intake','intake');await expectOrder('intake',inQueue('intake'),-1);
      // Intake Task Still Open keeps the newest first; a row says its Intake status or its building permit, and the others add no line.
      await show('intakeother','other');await expectOrder('left',inQueue('other'),1);
      for(const c of inQueue('other')){
        const rec=p.locator('.rec[data-record-id="'+c.record+'"]');
        assert.deepEqual(await rec.locator('.track.on-line .trk-c').allInnerTexts(),c.expect.comments?[c.expect.comments]:[],c.id);
        assert.doesNotMatch(await rec.innerText(),/Record Status/,c.id);
      }
      // Selecting an age reverses the order in use; the choice then holds in every view and across a refresh.
      await show('needinfo','needinfo');await p.locator('.rec:not(.hidden) .age').first().click();
      await expectOrder('reversed',inQueue('needinfo'),1);
      await show('intake','intake');await expectOrder('chosen newest',inQueue('intake'),1);
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await expectOrder('chosen, after a refresh',inQueue('intake'),1);
      await show('intakeother','other');await p.locator('.rec:not(.hidden) .age').first().click();
      await expectOrder('chosen oldest',inQueue('other'),-1);
      // Reset restores the queue's default order without leaving it.
      await p.locator('#clear').click();
      assert.ok(await p.locator('input[name=rt][value=intakeother]').isChecked());
      await expectOrder('reset in place',inQueue('other'),1);
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      const plan=await p.locator('.rec:not(.hidden)').evaluateAll(l=>l.map(r=>r.dataset.age).filter(a=>a!=='').map(Number));
      assert.ok(new Set(plan).size>1);assert.deepEqual(plan,plan.slice().sort((a,b)=>a-b),'Building Code after Reset');
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await show('intakeother','other');await expectOrder('left after Reset',inQueue('other'),1);
    });

    await scenario("7.84: My Review Queue in Online Permits lists everything assigned to that person in the open queue",async p=>{
      // The two sets of cases use some numbers twice, for different Accela
      // records: a conflict, which is nobody's confirmed work (7.92). So the
      // issuance cases get numbers of their own here, but for one intake case.
      const both=itDoc.cases.find(c=>c.expect.queue==='needinfo'&&c.expect.staff).record;
      const apart=dvAnswer.replace(/RecordID="([A-Z]+)-2099-/g,'RecordID="$1-2098-')
        .replace(/RecordID="[^"]*"/,'RecordID="'+both+'"');
      await itRoute(p,()=>itAnswer,()=>apart);await itOpen(p);
      const shown=()=>p.locator('.rec:not(.hidden)').evaluateAll(l=>l.map(r=>r.dataset.recordId).sort());
      let tried=0;
      for(const [view,queue] of [['intake','intake'],['needinfo','needinfo'],['intakeother','other']]){
        await itChip(p,view).click();
        for(const name of new Set(itDoc.cases.filter(c=>c.expect.queue===queue&&c.expect.staff).map(c=>c.expect.staff))){
          await p.locator('#queuePreset').selectOption('mine');await p.locator('#myReviewer').selectOption(name);
          assert.deepEqual(await shown(),itDoc.cases.filter(c=>c.expect.queue===queue&&c.expect.staff===name&&c.record!==both).map(c=>c.record).sort(),view+' '+name);tried++;
        }
      }
      assert.ok(tried>=2,String(tried));
      // At Permit Issuance: the permits of that name under Filters, without those
      // where Accela assigns nobody and the name is only who approved it, or one number has two Accela keys (7.92).
      const assigned=new Set([...apart.matchAll(/<Details [^>]*>/g)].map(m=>m[0]).filter(r=>/ AssignedTo="[^"]+"/.test(r)).map(r=>/RecordID="([^"]*)"/.exec(r)[1]));
      const keys={};for(const [r] of apart.matchAll(/<Details [^>]*>/g)){const id=/RecordID="([^"]*)"/.exec(r)[1];(keys[id]=keys[id]||new Set()).add(/AccelaID1=.*AccelaID3="[^"]*"/.exec(r)[0]);}
      for(const id of Object.keys(keys))if(keys[id].size>1||id===both)assigned.delete(id);
      let credit=0;
      await itChip(p,'issue').click();await p.locator('#queuePreset').selectOption('all');
      const names=await p.locator('#myReviewer option').evaluateAll(l=>l.map(o=>o.value).filter(Boolean));
      let most=0;
      for(const name of names){
        await p.locator('#queuePreset').selectOption('mine');await p.locator('#myReviewer').selectOption(name);
        const mine=await shown();most=Math.max(most,mine.length);
        await p.locator('#queuePreset').selectOption('all');
        const box=p.locator('#reviewerList .f-rev[value="'+name+'"]');
        if(!await box.count()||await box.locator('..').evaluate(e=>e.classList.contains('hidden'))){assert.equal(mine.length,0,name);continue;}
        await box.evaluate(e=>e.click());const named=await shown();assert.deepEqual(mine,named.filter(id=>assigned.has(id)),name);credit+=named.length-mine.length;await box.evaluate(e=>e.click());
      }
      assert.ok(most>0,'somebody has permits at issuance');
      assert.ok(credit>0,'an approval without an assignment is there to tell apart');
    });

    await scenario("DV2: one permit from online submission through missing information and resubmission to Ready To Issue",async p=>{
      let step=0;const steps=itDoc.sequence,id=steps[0].record;
      await itRoute(p,()=>steps[step].answer,()=>steps[step].issuance_answer);await itOpen(p);
      const where=async()=>{
        const out=[];
        for(const v of ['intake','needinfo','intakeother','issue']){
          await itChip(p,v).click();
          await settled(p,VIEW_REPORTS[v]);
          if(await p.locator('.rec[data-record-id="'+id+'"]:not(.hidden)').count())out.push(v);
        }
        return out.join('+')||'none';
      };
      const seen=[];
      for(step=0;step<steps.length;step++){
        if(step)await dvRefresh(p);
        seen.push(await where());
      }
      assert.deepEqual(seen,['intake','needinfo','intake','issue']);
      assert.equal(await dvPill(p,id).innerText(),'Ready To Issue');
    });

    await scenario("DV2: refreshes move permits between the intake queues and change assignees while Unassigned Only stays on",async p=>{
      let step=0;const steps=itDoc.refreshes,views={intake:'intake',needinfo:'needinfo',other:'intakeother'};
      await itRoute(p,()=>steps[step].answer,()=>steps[step].issuance_answer);await itOpen(p);
      const row=c=>p.locator('.rec[data-record-id="'+c.record+'"]:not(.hidden)');
      const shown=()=>p.evaluate(()=>[...document.querySelectorAll('.rec:not(.hidden)')].map(r=>r.getAttribute('data-record-id')).sort());
      for(step=0;step<steps.length;step++){
        const s=steps[step],where=s.id+' ('+s.title+')';
        if(step)await dvRefresh(p);
        for(const [q,v] of Object.entries(views)){
          const want=s.cases.filter(c=>c.expect.queue===q);
          await p.waitForFunction(([v,k])=>new RegExp('^'+k+'\\b').test((document.querySelector('#queueChips [data-queue-view='+v+']')||{}).innerText||''),[v,want.length]);
          await itChip(p,v).click();await count(p,want.length);
          assert.deepEqual(await shown(),want.map(c=>c.record).sort(),v+' '+where);
          for(const c of want){
            const text=await row(c).innerText();
            for(const n of ['Pat Example','Sam Test'])assert.equal(text.includes(n),c.expect.staff===n,n+' on '+c.id+' '+where);
            assert.match(await row(c).locator('.age').innerText(),new RegExp('^\\s*'+c.expect.days+'\\b'),'days: '+c.id+' '+where);
          }
        }
        await itChip(p,'issue').click();await count(p,s.issue_staff?1:0);
        if(s.issue_staff)assert.ok((await row(s.cases[2]).innerText()).includes(s.issue_staff),'issuance staff '+where);
      }
      // Unassigned Only, kept across refreshes: A leaves the list when it is
      // assigned and returns when nobody has it.
      const free=s=>s.cases.filter(c=>c.expect.queue==='intake'&&!c.expect.staff).map(c=>c.record).sort();
      step=0;await dvRefresh(p);await itChip(p,'intake').click();await count(p,free(steps[0]).length);
      await p.locator('#queuePreset').selectOption('online-unassigned');
      for(step=0;step<steps.length;step++){
        if(step)await dvRefresh(p);
        await count(p,free(steps[step]).length);assert.deepEqual(await shown(),free(steps[step]),'unassigned '+steps[step].id);
      }
    });

    // DV3: the issued-permit decision cases (tools/make_issued_cases.py) in
    // a browser on the cases' fixed clock (18 March 2099): every Issued
    // permits queue's chip and rows, and one permit's Full Details history.
    const isFix=n=>fs.readFileSync(path.join(root,'tests','fixtures',n),'utf8');
    const isDoc=JSON.parse(isFix('issued_cases.json')),isList=isFix('issued_cases_answer.xml'),isSummary=isFix('issued_inspections_cases_answer.xml');
    const isHistory=JSON.parse(isFix('inspections_cases_answers.json'));
    const isRoute=async(p,asked)=>{
      const live=s=>({'X-Dashboard-Freshness':'live','X-Dashboard-Schema':s});
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',headers:live('3'),body:isList}));
      await p.route('**/db/issued_contacts.xml',r=>r.fulfill({contentType:'application/xml',headers:live('1'),
        body:'<Report xmlns="DashboardIssuedContacts" Name="DashboardIssuedContacts" DashboardSource="database"><Contacts><Details_Collection></Details_Collection></Contacts></Report>'}));
      await p.route('**/db/issued_inspections.xml',r=>r.fulfill({contentType:'application/xml',headers:live('1'),body:isSummary}));
      await p.route('**/db/inspections.xml*',r=>{const rid=new URL(r.request().url()).searchParams.get('record');asked.push(rid);
        return r.fulfill({contentType:'application/xml',headers:live('1'),body:isHistory[rid]});});
    };

    await scenario("DV3: every Issued Permits queue lists exactly its hand-written permits, and Full Details lists one permit's own history",async p=>{
      const asked=[];await isRoute(p,asked);
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const listed=isDoc.cases.filter(c=>c.expect.listed);
      await count(p,listed.length);
      for(const c of isDoc.cases.filter(x=>!x.expect.listed))assert.equal(await p.locator('.rec[data-record-id="'+c.record+'"]').count(),0,c.id);
      for(const q of ['needinsp','nextinsp','failinsp','expiring','renewal','expired']){
        const want=listed.filter(c=>c.expect.views.includes(q)).map(c=>c.record).sort();
        await p.waitForFunction(([q,k])=>new RegExp('^'+k+'(?!\\d)').test((document.querySelector('#queueChips [data-queue-view='+q+']')||{}).innerText||''),[q,want.length]);
        await p.locator('#queueChips [data-queue-view="'+q+'"]').click();await count(p,want.length);
        const shown=(await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.dataset.recordId))).sort();
        assert.deepEqual(shown,want,'queue '+q);
      }
      await p.locator('#queueChips [data-queue-view="nextinsp"]').click();
      for(const id of ['H01','H03']){
        const current=isDoc.cases.find(c=>c.id===id);
        const rec=p.locator('.rec[data-record-id="'+current.record+'"]');
        await (await openDetails(rec)).click();
        const sec=p.locator('#drawer [data-section=inspections]');await sec.locator('table.insp-table').waitFor();
        assert.equal(asked.at(-1),current.record);
        assert.deepEqual(await sec.locator('tr[data-inspection]').evaluateAll(els=>els.map(e=>Number(e.dataset.inspection))),current.expect.history);
        for(const [id,note] of Object.entries(current.expect.comments))assert.match(await sec.locator('tr[data-inspection="'+id+'"]').innerText(),new RegExp(note.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'comment #'+id);
        await p.locator('#drawerClose').click();
      }
    });

    await scenario("TRIAL-34-P: past midnight a failed permit whose inspection was today joins the follow-up list",async p=>{
      const id=n=>isDoc.cases.find(c=>c.id===n).record;await isRoute(p,[]);
      await p.route('**/db/issued_contacts.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'},
        body:'<Report xmlns="DashboardIssuedContacts" Name="DashboardIssuedContacts" DashboardSource="database"><Contacts><Details_Collection>'+
          '<Details RecordID="'+id('SB2')+'" Kind="professional" SortOrder="1" ContactType="Contractor" Name="Pat Example" Email="pat@example.com"/></Details_Collection></Contacts></Report>'}));
      await p.clock.install({time:new Date(2099,2,18,23,50,0)});
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const want=isDoc.cases.filter(c=>c.expect.views.includes('failinsp')).length;
      const rec=n=>p.locator('.rec[data-record-id="'+id(n)+'"]');
      await p.locator('#queueChips [data-queue-view="failinsp"]').click();await count(p,want);
      assert.equal(await rec('SB1').isVisible(),false);
      assert.match(await rec('SA1').innerText(),/Failed 40 days ago \u00b7 No upcoming inspection/);
      assert.match(await rec('SA1').innerText(),/Scheduled 03\/17\/2099, no result/);
      await p.locator('#queueChips [data-queue-view="nextinsp"]').click();
      assert.match(await rec('SF2').innerText(),/Next scheduled 03\/25\/2099\s+\u00b7\s+Scheduled 03\/02\/2099, no result/);
      // D-67: the cards read the same answer. By hand, "Nothing Scheduled"
      // gains SB2, SC2 and SH2 after midnight (their last one was today), and
      // Q07, whose approval is then 46 days old and joins the queue.
      const none=p.locator('#cardsArea .card[data-cat="Revisions Needed"]');
      const idle=isDoc.cases.filter(c=>c.expect.views.includes('nextinsp')&&(c.expect.card||c.expect.state)==='completed').length;
      assert.match(await none.innerText(),new RegExp('^'+idle+'\\s+Nothing Scheduled'));
      await p.clock.fastForward('00:15:00');
      await p.waitForFunction(rid=>/Scheduled 03\/18\/2099, no result/.test(document.querySelector('.rec[data-record-id="'+rid+'"]').textContent),id('SB2'));
      assert.match(await none.innerText(),new RegExp('^'+(idle+4)+'\\s+Nothing Scheduled'));
      await none.click();await count(p,idle+4);
      assert.equal(await rec('SB2').isVisible(),true);assert.equal(await rec('SD2').isVisible(),false);
      await none.click();
      await p.locator('#metricsBtn').click();
      assert.match(await p.locator('#metricsPanel').innerText(),new RegExp('Nothing Scheduled\\s+'+(idle+4)+'\\b|\\b'+(idle+4)+'\\s+Nothing Scheduled'));
      await p.locator('#metricsBtn').click();
      await p.locator('#queueChips [data-queue-view="failinsp"]').click();
      await rec('SB1').waitFor();
      assert.match(await rec('SB1').innerText(),/Failed 41 days ago \u00b7 No upcoming inspection/);
      assert.equal(await rec('SD1').isVisible(),false);   // scheduled for the new today
      // Search reads the new day's words too.
      await p.locator('#q').fill('03/18/2099 result');await rec('SA1').waitFor({state:'hidden'});
      assert.equal(await rec('SB1').isVisible(),true);
    });

    // QC1: what the real issuance SQL answers for two marked permits
    // (tools/make_field_trace.py), read by the page, refreshed, sorted, and
    // opened as staff do. The first has a balance due and no status yet, so
    // its age counts from Intake. Each expected value is its table cell.
    await scenario("QC1: the issuance query's dates and people reach the row, the order, Full Details and Create Email of their own permit",async p=>{
      const T=JSON.parse(isFix('field_trace_answers.json')).sources.issuance,[A,B]=['a','b'].map(k=>T.values[k][0]);
      const us=v=>v.slice(5,7)+'/'+v.slice(8,10)+'/'+v.slice(0,4),rec=id=>p.locator('.rec[data-record-id="'+id+'"]');
      const edit=(id,re)=>x=>x.split('\n').map(l=>l.includes('RecordID="'+id+'"')?l.replace(re,''):l).join('\n');
      const first=edit(A.RecordID,/ Status="[^"]*"/)(T.xml),later=edit(A.RecordID,/ Prof\w+="[^"]*"/g)(first);
      let answer=first;
      await dvRoute(p,()=>answer);
      const drafts=await catchDrafts(p);
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,2);
      const show=async(r,start,days,people)=>{
        const id=r.RecordID;
        assert.equal(await rec(id).locator('.rec-date').innerText(),us(start),id+' date');
        assert.equal((await rec(id).locator('.age').innerText()).trim(),String(days),id+' days');
        await rec(id).locator('.details-btn').click();
        const panel=p.locator('#drawer .cpanel');
        assert.ok((await p.locator('#drawerBody').innerText()).includes(us(r.IntakeDate)),id+' Intake date in Full Details');
        assert.deepEqual((await panel.locator('.pick').evaluateAll(els=>els.map(e=>e.dataset.email))).sort(),people.slice().sort(),id+' addresses');
        for(const box of await panel.locator('.pick').all())await box.check();
        const n=drafts.length;await panel.locator('.emailsel').click();await panel.locator('.email-note',{hasText:'Permit-draft'}).waitFor();
        assert.deepEqual(drafts.slice(n).map(d=>d[1].to.slice().sort()),[people.slice().sort()],id+' recipients');
        await p.keyboard.press('Escape');
      };
      const order=()=>p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.dataset.recordId));
      // Weekdays after 01/29/2099 and 02/21/2099, counted by hand (no City holiday between).
      await show(A,A.IntakeDate,34,[A.ApplicantEmail,A.ProfEmail]);
      await show(B,B.StatusDate,18,[B.ApplicantEmail,B.ProfEmail]);
      const before=await order();
      await rec(A.RecordID).locator('.age').click();const sorted=await order();
      await rec(A.RecordID).locator('.age').click();
      assert.deepEqual([sorted,await order()].map(o=>o.join()).sort(),[[A.RecordID,B.RecordID].join(),[B.RecordID,A.RecordID].join()],'sorts by age both ways, first '+before);
      // The professional is removed in Accela: nobody else's takes the place.
      answer=later;await dvRefresh(p);await count(p,2);
      await show(A,A.IntakeDate,34,[A.ApplicantEmail]);
      await show(B,B.StatusDate,18,[B.ApplicantEmail,B.ProfEmail]);
    });

    await scenario("D-22: an inspection with no date is listed, says so, and shows no count of days from it",async p=>{
      await isRoute(p,[]);await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const rec=n=>p.locator('.rec[data-record-id="'+isDoc.cases.find(c=>c.id===n).record+'"]');
      const undated=isDoc.cases.filter(c=>c.expect.failed==='undated').length;
      const card=p.locator('#cardsArea .card[data-cat="Other"]');
      await p.locator('#queueChips [data-queue-view="failinsp"]').click();
      // While a source is still loading, a card shows … in place of its number.
      await p.waitForFunction(n=>document.querySelector('#cardsArea [data-card-count="Other"]').textContent===String(n),undated);
      assert.match(await card.innerText(),new RegExp('^'+undated+'\\s+Failed, Date Not Reported'));
      assert.match(await rec('U1').innerText(),/Failed, date not reported \u00b7 Nothing scheduled[\s\S]*Failed\s+Framing Date not reported/);
      await card.click();await count(p,undated);
      // Date, days and Copy List are the issue date's, as on every row here.
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      const u1=isDoc.cases.find(c=>c.id==='U1').record,line=(await p.evaluate(()=>window.__clip)).split(/\r?\n/).find(l=>l.includes(u1)).split('\t');
      assert.deepEqual(line.slice(-2),['08/30/2098','200']);
      await p.locator('#q').fill('date not reported');await count(p,undated);await p.locator('#q').fill('');
      await (await openDetails(rec('U1'))).click();
      assert.match((await p.locator('#drawerBody').innerText()).replace(/\s+/g,' '),/Latest Inspection Failed Framing Date not reported \u00b7 1 completed Next Inspection Nothing scheduled/);
      await p.locator('#drawerClose').click();
      await p.locator('#queueChips [data-queue-view="nextinsp"]').click();
      assert.match(await rec('U5').innerText(),/Last inspection date not reported/);
      assert.equal(await rec('U1').isVisible(),false);
      assert.equal(await card.isVisible(),false,'an empty card is not shown');
    });

    // DV8: the contact cases (tools/make_contact_cases.py) in a browser on
    // the cases' fixed clock, in each view that lists them and from that view's
    // own answers alone: the open panel names exactly the permit's own people,
    // and Create Email offers exactly its own usable addresses.
    const cView={issued:{list:'issued',contacts:'issued_contacts',cases:['K01','K02','K03','K04','K05','K09','K10','K13']},
      co:{list:'certificates',contacts:'certificate_contacts'}};       // every case
    // What the screen says otherwise than the case, as "K01 people: ..." lines.
    const contactProblems=async(p,cases,drafts)=>{
      const out=[],same=(id,what,got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want))out.push(id+' '+what+': '+JSON.stringify(got)+', not '+JSON.stringify(want));};
      for(const c of cases){
        const rec=p.locator('.rec[data-record-id="'+c.record+'"]'),want=c.expect.contacts.concat(c.expect.application);
        const button=rec.locator('.cbtn');
        if(!want.length||!await button.count()){same(c.id,'has contacts',await button.count()>0,want.length>0);continue;}
        await button.click();
        same(c.id,'people',await rec.locator('.cpanel .cn').allInnerTexts(),want.map(s=>s.roles.length?s.name+' ('+s.roles.join(', ')+')':s.name));
        same(c.id,'addresses',await rec.locator('.cpanel .pick').evaluateAll(els=>els.map(e=>e.dataset.email)),want.map(s=>s.email).filter(Boolean));
        const panel=(await rec.locator('.cpanel').innerText()).replace(/\D/g,'');
        same(c.id,'phones',want.map(s=>s.phone).filter(n=>n&&!panel.includes(n.replace(/\D/g,''))),[]);
        const boxes=await rec.locator('.cpanel .pick').all();
        if(boxes.length&&await rec.locator('.emailsel').count()){
          for(const box of boxes){if(await box.isDisabled())assert.match(await box.locator('..').innerText(),/Not a usable address/);else await box.check();}
          const n=drafts.length;await rec.locator('.emailsel').click();
          if(await rec.locator('.email-note').count()){
            await rec.locator('.email-note',{hasText:'Permit-draft'}).waitFor();
            same(c.id,'recipients',drafts.slice(n).map(d=>d[1].to.slice().sort()),[Object.keys(c.expect.draft.as).sort()]);
          }else same(c.id,'recipients',[],Object.keys(c.expect.draft.as));
        }else same(c.id,'recipients',[],Object.keys(c.expect.draft.as));
        await button.click();
      }
      return out;
    };
    const contactScreens=view=>async p=>{
      const cDoc=JSON.parse(isFix('contact_cases.json')),cAns=JSON.parse(isFix('contact_answers.json')).cases,own=cView[view];
      const live=s=>({'X-Dashboard-Freshness':'live','X-Dashboard-Schema':s});
      const listed=cDoc.cases.filter(c=>c.expect.lists.includes(view)),shown=listed.filter(c=>!own.cases||own.cases.includes(c.id));
      let contacts=cAns[own.contacts];
      const drafts=await catchDrafts(p);
      await p.route('**/db/'+own.list+'.xml',r=>r.fulfill({contentType:'application/xml',headers:live('3'),body:cAns[own.list]}));
      await p.route('**/db/'+own.contacts+'.xml',r=>r.fulfill({contentType:'application/xml',headers:live('1'),body:contacts}));
      if(view==='issued')await p.route('**/db/issued_inspections.xml',r=>r.fulfill({contentType:'application/xml',headers:live('1'),
        body:'<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections" DashboardSource="database"><Inspections><Details_Collection>'+
          listed.map(c=>'<Details RecordID="'+c.record+'" InspectionsDone="0" InspectionsPending="0" InspectionsUndated="0"/>').join('')+'</Details_Collection></Inspections></Report>'}));
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      const open=async()=>{
        await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await p.locator('input[name=rt][value='+view+']').locator('..').click();
        await settled(p,VIEW_REPORTS[view]);await count(p,listed.length);
      };
      await open();
      assert.deepEqual(await contactProblems(p,shown,drafts),[]);
      // Two permits that exchange one address, in this view's answer alone, are
      // both named by these same checks, and nobody else is.
      contacts=contacts.replace(/sam\.k0[12]@/g,m=>m==='sam.k01@'?'sam.k02@':'sam.k01@');
      await open();
      const wrong=await contactProblems(p,shown,drafts);
      for(const id of ['K01','K02'])for(const what of ['addresses','recipients'])assert.ok(wrong.some(x=>x.startsWith(id+' '+what)),id+' '+what+' '+wrong);
      assert.deepEqual(wrong.filter(x=>!/^K0[12] (addresses|recipients)/.test(x)),[]);
    };
    await scenario("DV8: each Issued Permit's contact panel and email offer exactly its own hand-written people",contactScreens('issued'));
    await scenario("DV8: each Certificate of Occupancy permit's contact panel and email offer exactly its own hand-written people",contactScreens('co'));
    // D-48: a Refresh reads only the open view's contacts.
    await scenario("DV8: after a refresh in either view, a replaced or removed contact is no longer shown or offered to Create Email",async p=>{
      const steps=JSON.parse(isFix('contact_answers.json')),k20='BLDNRC-2099-00020',asked=[],drafts=await catchDrafts(p);
      let confirm=false;
      let clock=new Date(2099,2,18,9,0,0).getTime();
      const live=s=>({'X-Dashboard-Freshness':'live','X-Dashboard-Schema':s,'X-Dashboard-Snapshot':'e'.repeat(64),'X-Dashboard-Read-Started':String(clock)});
      let now=steps['issued-refresh-changed/0'];
      // An answer a step does not read is never served by it: the page would
      // have to ask for it.
      for(const [name,schema] of [['issued','3'],['issued_contacts','1'],['certificates','3'],['certificate_contacts','1']])
        await p.route('**/db/'+name+'.xml',r=>{asked.push(name);if(confirm)return r.fulfill({status:204,headers:live(schema)});return now[name]?
          r.fulfill({contentType:'application/xml',headers:live(schema),body:now[name]}):r.fulfill({status:502,contentType:'text/plain',body:'not read in this step'});});
      const ready=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // Both of a view's answers are in and drawn: its badges say loading or
      // refreshing until then, however slow the computer is.
      const reads={issued:['issued','issued_contacts'],co:['certificates','certificate_contacts']};
      const drawn=async(view,act)=>{
        const got=reads[view].map(n=>p.waitForResponse('**/db/'+n+'.xml'));
        await act();await Promise.all(got);await ready();
        await p.waitForFunction(ids=>ids.every(id=>['loading','refreshing'].indexOf(document.querySelector('#reportBadges [data-report='+id+']').dataset.state)<0),
          view==='co'?['certificates','certificateContacts']:['issued','issuedContacts']);
      };
      const open=async view=>{await drawn(view,()=>p.locator('input[name=rt][value='+view+']').locator('..').click());await count(p,2);};
      const row=p.locator('.rec[data-record-id="'+k20+'"]');
      // Who Full Details lists, and whom Create Email writes to with
      // every address ticked.
      const offered=async()=>{
        await row.locator('.details-btn').click();
        const panel=p.locator('#drawer .cpanel'),names=await panel.locator('.cn').allInnerTexts();
        const picks=await panel.locator('.pick').all();let people=[];
        for(const box of picks)await box.check();
        if(picks.length){
          drafts.length=0;await panel.locator('.emailsel').click();await panel.locator('.email-note',{hasText:'Permit-draft'}).waitFor();
          assert.equal(drafts.length,1);people=drafts[0][1].to;
        }
        await p.keyboard.press('Escape');
        return [names,people];
      };
      const refresh=async(step,view)=>{now=steps[step];asked.length=0;await p.clock.setFixedTime(new Date(clock+=60000));
        await drawn(view,()=>p.locator('#refreshBtn').click());
        assert.deepEqual(asked.slice().sort(),reads[view].slice().sort(),step);};
      await p.clock.setFixedTime(new Date(clock));
      await p.goto(origin);await ready();
      await open('co');await open('issued');
      assert.deepEqual(await offered(),[['Pat Example (Applicant)'],['pat.k20@example.com']]);
      await refresh('issued-refresh-changed/1','issued');
      assert.deepEqual(await offered(),[['Pat Example (Applicant)'],['newpat.k20@example.com']]);
      // Each response matches its own stored copy, but the two views disagree.
      confirm=true;
      await p.clock.setFixedTime(new Date(clock+=60000));
      await open('co');
      assert.deepEqual(await offered(),[['Pat Example (Applicant)'],['pat.k20@example.com']]);
      await p.clock.setFixedTime(new Date(clock+=60000));
      await p.locator('input[name=rt][value=issued]').locator('..').click();await ready();
      await refresh('issued-refresh-changed/1','issued');
      assert.deepEqual(await offered(),[['Pat Example (Applicant)'],['newpat.k20@example.com']]);
      confirm=false;
      await refresh('issued-refresh-removed/1','issued');
      assert.deepEqual(await offered(),[[],[]]);
      assert.equal(await row.locator('.cbtn').count(),0);
      // The other view, whose sources reload when it opens, and its Refresh.
      now=steps['issued-refresh-removed/2'];await p.clock.setFixedTime(new Date(clock+=60000));
      await open('co');
      assert.deepEqual(await offered(),[['Pat Example (Applicant)'],['returned.k20@example.com']]);
      await refresh('co-refresh-removed/1','co');
      assert.deepEqual(await offered(),[[],[]]);
    });
    // TRIAL-73: both views' contacts answer "unchanged" on returning to one.
    // The cases are tests/fixtures/contact_returns.cjs, in both directions.
    // A page that counts its full redraws, and a server that says "unchanged"
    // (204) when the copy the page names is the one it would send. Like the real
    // one it hands a copy out again for 20 seconds, lets a request join a read
    // that is running, and says when the read of each answer started.
    const CR=require('../../tests/fixtures/contact_returns.cjs');
    const returning=async p=>{
      const page=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8'),at='function renderAll(data){';
      assert.equal(page.split(at).length,2);
      await p.route(u=>u.pathname==='/',r=>r.fulfill({contentType:'text/html',body:page.replace(at,at+'window.__redraws=(window.__redraws||0)+1;')}));
      const s={bodies:{},failing:[],asked:[],sent:[],hold:null,reads:{},apart:{},takes:0,clock:new Date(2099,2,18,9,0,0).getTime(),view:null};
      const schema={issued:'3',issued_contacts:'1',certificates:'3',certificate_contacts:'1'};
      const serve=(url,name,body,v)=>p.route(url,async r=>{
        if(schema[name])s.asked.push(name);
        const mine=s.reads[name]=s.reads[name]||{};
        let read=mine.copy&&s.clock-mine.copy.done<20000?mine.copy:mine.run;
        if(!read){
          // apart: how much later than the others this read starts; takes: how long, in real time.
          read=mine.run={started:s.clock+(s.apart[name]||0)};
          read.ends=(async()=>{if(s.hold&&s.hold.name===name)await s.hold.until;if(s.takes)await new Promise(done=>setTimeout(done,s.takes));
            read.text=s.failing.includes(name)?undefined:body();read.done=Math.max(s.clock,read.started+s.takes);mine.run=null;if(read.text!==undefined)mine.copy=read;})();
        }
        await read.ends;
        const text=read.text;
        if(text===undefined)return r.fulfill({status:502,contentType:'text/plain',body:'not read'});
        const token=require('node:crypto').createHash('sha256').update(text).digest('hex');
        const headers={'X-Dashboard-Freshness':'live','X-Dashboard-Snapshot':token,'X-Dashboard-Read-Started':String(read.started),
          'X-Dashboard-Fetched-At':new Date(read.done).toISOString().replace(/\.\d+/,''),'X-Dashboard-Fetch-Ms':String(read.done-read.started),...(v?{'X-Dashboard-Schema':v}:{})};
        return r.request().headers()['x-dashboard-snapshot']===token?r.fulfill({status:204,headers}):r.fulfill({contentType:'application/xml',headers,body:text});
      });
      await p.route('**/*.xml*',r=>r.fulfill({status:404,contentType:'text/plain',body:'not available'}));
      for(const name of Object.keys(schema))await serve('**/db/'+name+'.xml',name,()=>s.bodies[name],schema[name]);
      await serve('**/ssrs.xml','main',()=>s.bodies.main||xml);
      await serve('**/db/issuance.xml','issuance',()=>s.bodies.issuance,'4');
      await serve('**/db/tasks.xml','tasks',()=>tasksXml);
      await p.route('**/email-draft',r=>{s.sent.push(JSON.parse(r.request().postData()));return r.fulfill({contentType:'message/rfc822',body:'Subject: test'});});
      s.idle=async view=>{
        await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await p.waitForFunction(ids=>ids.every(id=>['loading','refreshing'].indexOf(document.querySelector('#reportBadges [data-report='+id+']').dataset.state)<0),CR.VIEWS[view].ids);
        // Nothing is waiting to be drawn: the page joins near-simultaneous
        // answers for a few short turns before it draws.
        await p.evaluate(()=>new Promise(done=>setTimeout(()=>requestAnimationFrame(()=>done()),80)));
      };
      s.tick=()=>p.clock.setFixedTime(new Date(s.clock+=60000));
      s.redraws=()=>p.evaluate(()=>window.__redraws||0);
      s.show=async view=>{await p.locator('input[name=rt][value='+view+']').locator('..').click();s.view=view;await s.idle(view);};
      s.refresh=async()=>{await p.locator('#refreshBtn').click();await s.idle(s.view);};
      // Reads one view's two reports: by returning to it if it is not open
      // (it reads again after a Refresh elsewhere), else by Refresh.
      s.read=async(view,answers)=>{
        for(const [name,what] of Object.entries(answers))if(!['same','fail'].includes(what))s.bodies[name]=what;
        s.failing=Object.keys(answers).filter(n=>answers[n]==='fail');
        const before=await s.redraws();s.asked=[];await s.tick();
        if(s.view!==view)await s.show(view);
        if(!s.asked.length)await s.refresh();
        assert.deepEqual(s.asked.slice().sort(),[CR.VIEWS[view].list,CR.VIEWS[view].contacts].sort(),'reads '+view);
        s.failing=[];
        return await s.redraws()-before;
      };
      // Opens the page, then A, then B, and refreshes B: B's answer is newest,
      // and A reads its reports again when it is next opened.
      s.start=async(c,way)=>{
        s.reads={};
        Object.assign(s.bodies,CR.openAnswers(way.A,c.A),CR.openAnswers(way.B,c.B));
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);
        await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await s.show(way.A);await s.tick();await s.show(way.B);
        assert.equal(await s.read(way.B,{[CR.VIEWS[way.B].list]:'same',[CR.VIEWS[way.B].contacts]:'same'}),0,'a Refresh with nothing new');
      };
      s.row=id=>p.locator('.rec[data-record-id="'+id+'"]');
      // The whole Contact panel in the list with every address ticked, and the
      // message then written: everybody in To.
      s.tick_all=async id=>{
        if(await s.row(id).locator('.cbtn').getAttribute('aria-expanded')!=='true')await s.row(id).locator('.cbtn').click();
        for(const box of await s.row(id).locator('.cpanel .pick').all())await box.check();
      };
      // What a click on Create Email does with the panel as a refresh left it:
      // it may be closed, or ticked as before. all: the same people, all still ticked.
      s.writesToNobodyElse=async(list,where,all)=>{
        const n=s.sent.length,button=s.row(CR.K).locator('.emailsel');
        if(await button.isVisible()&&await s.row(CR.K).locator('.cpanel .pick:checked').count())await s.write(CR.K);
        const sent=s.sent.slice(n),known=list.map(c=>c[3]);
        if(all)assert.deepEqual(sent.map(m=>m.to),[known],where+' recipients');
        for(const m of sent)for(const a of m.to)assert.ok(known.includes(a),where+': wrote to '+a);
        if(await button.isVisible())await s.row(CR.K).locator('.cbtn').click();
      };
      s.write=async id=>{const n=s.sent.length;await s.row(id).locator('.emailsel').click();
        await s.row(id).locator('.email-note',{hasText:'Permit-draft'}).waitFor();
        return s.sent.slice(n).map(m=>[m.subject.startsWith(id),m.to,m.cc,m.bcc]);};
      return s;
    };
    const mailTo=list=>[true,list.map(c=>c[3]),[],[]];
    const showsExactly=async(p,s,want,where)=>{
      for(const id of [CR.K,CR.M]){
        const row=s.row(id),list=want[id];
        if(!await row.count())continue;                       // not in the open view
        if(!list.length){assert.equal(await row.locator('.cbtn').count(),0,where+' '+id+': nobody');continue;}
        if(await row.locator('.cbtn').getAttribute('aria-expanded')!=='true')await row.locator('.cbtn').click();
        const seen=await row.locator('.cpanel').evaluate(el=>{const all=q=>Array.from(el.querySelectorAll(q));
          return {names:all('.cn').map(e=>e.textContent.trim()),mails:all('.pick').map(e=>e.dataset.email),text:el.textContent};});
        const lines=list.map(c=>CR.line(...c));
        assert.deepEqual(seen.names,lines.map(l=>l[0]),where+' '+id+' people');
        assert.deepEqual(seen.mails,lines.map(l=>l[2]),where+' '+id+' addresses');
        assert.deepEqual(seen.text.match(/\(608\) 555-\d{4}/g),lines.map(l=>l[1]),where+' '+id+' phones');
        // K21's message only where K21's people are the ones that change.
        if(id===CR.M&&JSON.stringify(list)===JSON.stringify([CR.MAX])){await row.locator('.cbtn').click();continue;}
        await s.tick_all(id);
        assert.deepEqual(await s.write(id),[mailTo(list)],where+' '+id+' recipients');
        if(await row.locator('.cbtn').getAttribute('aria-expanded')==='true')await row.locator('.cbtn').click();
      }
    };
    for(const way of CR.DIRECTIONS)
      await scenario("DV8: returning to "+(way.A==='co'?"Certificate of Occupancy":"Issued Permits")+" redraws only when a shared contact differs; the panel and the recipients are exact",async p=>{
        // Three pages side by side, each with its own storage and clock and
        // every third case. All of them are cut off from the network
        // (launchOffline), and each answers every report itself.
        const errors=[],browser=p.context().browser(),more=[];
        const lane=async(page,n)=>{
          page.on('pageerror',e=>errors.push(e.message));
          const s=await returning(page);let ran=0;
          for(const c of CR.CASES.filter((_,i)=>i%3===n)){
            await s.start(c,way);
            for(const [i,step] of c.steps.entries()){
              const where='case '+c.id+' step '+(i+1)+', back to '+way.A;
              // A certificate list that cannot be read is drawn once for its own
              // reason: Ready To Issue is no longer claimed (certificateDataCurrent).
              const own=way[step.read]==='co'&&step.list==='fail'?1:0;
              // With changed people as well there are two reasons, and the two answers may
              // come far enough apart on a slow machine to be drawn one after the other.
              const drawn=await s.read(way[step.read],CR.stepAnswers(way[step.read],step)),least=Math.max(step.redraws,own);
              assert.ok(drawn>=least&&drawn<=(own&&step.redraws?own+step.redraws:least),where+' ('+c.title+'): redraws '+drawn+', expected '+least);
              await showsExactly(page,s,step.shows,where);
            }
            ran++;
          }
          return ran;
        };
        try{
          const pages=[p];
          for(let n=0;n<2;n++){more.push(await browser.newContext());pages.push(await more[n].newPage());}
          const ran=await Promise.all(pages.map(lane));
          assert.equal(ran.reduce((a,b)=>a+b),CR.CASES.length);
        }finally{for(const context of more)await context.close();}
        assert.deepEqual(errors,[]);
      });
    // D-35 and D-36: what the row's panel and Full Details say while the contacts
    // load, when they or only their list cannot be read, and when there are
    // none. Said without drawing the page again, and what is ticked stays.
    for(const way of CR.DIRECTIONS)
      await scenario("D-35: in "+(way.A==='co'?"Certificate Of Occupancy":"Issued Permits")+" contacts that are loading, failed, old or really none each say so on the row and in Full Details",async p=>{
        const s=await returning(p),A=CR.VIEWS[way.A],G='BLDNRC-2099-00022',alerts=[];
        p.on('dialog',d=>{alerts.push(d.message());d.accept();});
        const list=way.A==='co'?'Certificate Of Occupancy':'Issued Permits';
        // An open panel covers the next row, so each is closed after use.
        const panel=async(id,want)=>{const b=s.row(id).locator('.cbtn');if(await b.getAttribute('aria-expanded')!==String(want))await b.click();};
        // Both places, word for word. none: the row has no button at all.
        const says=async(id,text,where)=>{
          const row=s.row(id),none=text==='No contact on file';
          assert.equal(await row.locator('.cbtn').count(),none?0:1,where+' '+id+' button');
          if(!none){
            await panel(id,true);
            assert.deepEqual(await row.locator('.cpanel .contact.muted').allInnerTexts(),text?[text]:[],where+' '+id+' row');
            await panel(id,false);
          }
          await row.locator('.details-btn').click();
          assert.deepEqual(await p.locator('#drawerBody .cpanel .contact.muted').allInnerTexts(),text?[text]:[],where+' '+id+' Full Details');
          await p.keyboard.press('Escape');
        };
        const label=id=>s.row(id).locator('.cbtn').innerText();
        // Create Email without anybody on the page offers nobody.
        const nobody=async(id,where)=>{
          await panel(id,true);
          assert.equal(await s.row(id).locator('.cpanel .pick').count(),0,where);
          const n=alerts.length;await s.row(id).locator('.emailsel').click();
          assert.match(alerts[n]||'',/Select at least one valid contact/,where);assert.equal(await s.row(id).locator('.email-note').count(),0,where);assert.deepEqual(s.sent,[],where);
          await panel(id,false);
        };
        const both=['Contractor','Pat Example','608-555-0160','pat.k20@example.com',{kind:'professional',sort:1}];
        s.bodies[A.list]=CR.listXml(A.list,[CR.K,CR.M]);s.bodies[A.contacts]=CR.contactsXml(A.contacts,CR.people([both,CR.PAT],[]));
        let go;s.hold={name:A.contacts,until:new Promise(done=>{go=done;})};
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await p.locator('input[name=rt][value='+way.A+']').locator('..').click();s.view=way.A;
        await s.row(CR.M).locator('.cbtn').waitFor();
        for(const id of [CR.K,CR.M]){assert.equal((await label(id)).trim(),'Contact \u25be');await says(id,'Contacts are still loading.','loading');await nobody(id,'loading');}
        // The first read fails while K20's panel is open.
        await panel(CR.K,true);
        const drawn=await s.redraws();
        s.failing=[A.contacts];s.hold=null;go();await s.idle(way.A);
        assert.equal(await s.redraws(),drawn,'a failure draws nothing again');
        assert.equal(await s.row(CR.K).locator('.cbtn').getAttribute('aria-expanded'),'true','the open panel stays');
        assert.equal(await s.row(CR.K).locator('.cpanel .contact.muted').innerText(),'Contacts could not be loaded. Refresh Data to try again.','the open panel');
        await panel(CR.K,false);
        for(const id of [CR.K,CR.M]){await says(id,'Contacts could not be loaded. Refresh Data to try again.','failed');await nobody(id,'failed');}
        s.failing=[];await s.read(way.A,{[A.list]:'same',[A.contacts]:'same'});
        assert.equal((await label(CR.K)).trim(),'Contact (1) \u25be');
        await says(CR.K,'','read');await says(CR.M,'No contact on file','read');
        assert.deepEqual(await s.row(CR.K).locator('.cpanel .cn').allInnerTexts(),['Pat Example (Contractor, Applicant)']);
        await panel(CR.K,true);
        // The page ticked the only address (7.83); this is a person's own tick.
        await s.row(CR.K).locator('.cpanel .pick').click();await s.row(CR.K).locator('.cpanel .pick').check();
        // The next read of the contacts fails; the copy on screen is old.
        assert.equal(await s.read(way.A,{[A.list]:'same',[A.contacts]:'fail'}),0,'a failed refresh draws nothing again');
        const words=await p.evaluate(id=>document.querySelector('.rec[data-record-id="'+id+'"] .cpanel .contact.muted').textContent,CR.K);
        assert.match(words,/^Contacts could not be refreshed; the copy shown is from .*\d:\d\d [AP]M\. Refresh Data to try again\.$/);
        assert.equal(await s.row(CR.K).locator('.cpanel .pick').isChecked(),true,'what is ticked stays');
        const time=words.match(/from (.*M)\. /)[1];
        await says(CR.K,words,'old');await says(CR.M,'Contacts could not be refreshed. The copy from '+time+' has no contact for this permit. Refresh Data to try again.','old');
        // The contacts are read, their list is not. (The certificate view is
        // drawn once for its own reason.)
        await s.read(way.A,{[A.list]:'fail',[A.contacts]:'same'});
        await says(CR.K,'','list failed');await says(CR.M,'The '+list+' list could not be refreshed. Contacts cannot be confirmed. Refresh Data to try again.','list failed');
        await nobody(CR.M,'list failed');
        await s.read(way.A,{[A.list]:'same',[A.contacts]:'same'});
        await says(CR.K,'','both read');await says(CR.M,'No contact on file','both read');
        // The list gains a permit and the contacts cannot be read.
        await s.read(way.A,{[A.list]:CR.listXml(A.list,[CR.K,CR.M,G]),[A.contacts]:'fail'});
        await says(G,'Contacts could not be loaded. Refresh Data to try again.','gained');await nobody(G,'gained');
        await s.read(way.A,{[A.list]:'same',[A.contacts]:CR.contactsXml(A.contacts,{[CR.K]:[both,CR.PAT],[G]:[CR.SAM]})});
        await says(G,'','gained, read');await showsExactly(p,s,CR.people([['Contractor, Applicant'].concat(both.slice(1))],[]),'at the end');
      });
    // While somebody reads: Full Details and an open panel take the new words in
    // place, and during a held Refresh the row and Full Details agree.
    for(const way of CR.DIRECTIONS)
      await scenario("D-35: open details, an open panel and a held Refresh in "+(way.A==='co'?"Certificate Of Occupancy":"Issued Permits")+" keep up with the contacts",async p=>{
        const s=await returning(p),A=CR.VIEWS[way.A],B=CR.VIEWS[way.B],none='No contact on file';
        const hold=name=>{let go;s.hold={name,until:new Promise(done=>{go=done;})};return ()=>{s.hold=null;go();};};
        const drawer=()=>p.locator('#drawerBody .cpanel .contact.muted').innerText();
        const row=()=>s.row(CR.M).locator('.cpanel .contact.muted').innerText();
        const paint=()=>p.evaluate(()=>new Promise(done=>setTimeout(()=>requestAnimationFrame(()=>done()),150)));
        const badge=(id,state)=>p.waitForFunction(([id,state])=>document.querySelector('#reportBadges [data-report='+id+']').dataset.state===state,[id,state]);
        for(const v of [A,B]){s.bodies[v.list]=CR.listXml(v.list,v===A?[CR.K,CR.M]:[CR.K]);s.bodies[v.contacts]=CR.contactsXml(v.contacts,CR.people([CR.PAT],[]));}
        // Full Details is open when the first read fails.
        let go=hold(A.contacts);
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await p.locator('input[name=rt][value='+way.A+']').locator('..').click();s.view=way.A;
        await s.row(CR.M).locator('.details-btn').click();
        assert.equal(await drawer(),'Contacts are still loading.');
        s.failing=[A.contacts];let drawn=await s.redraws();go();await badge(A.ids[1],'unavailable');await paint();
        assert.equal(await drawer(),'Contacts could not be loaded. Refresh Data to try again.');
        assert.equal(await s.redraws(),drawn,'without a redraw');
        await p.keyboard.press('Escape');
        s.failing=[];await s.read(way.A,{[A.list]:'same',[A.contacts]:'same'});
        assert.equal(await s.row(CR.M).locator('.cbtn').count(),0);
        // Back in this view, its contacts are confirmed before its list: the panel
        // opened meanwhile stays when there turns out to be nobody.
        await s.tick();await s.show(way.B);await s.tick();await s.refresh();
        await s.tick();go=hold(A.list);
        const got=p.waitForResponse('**/db/'+A.contacts+'.xml');
        await p.locator('input[name=rt][value='+way.A+']').locator('..').click();s.view=way.A;await got;
        await s.row(CR.M).locator('.cbtn').click();
        assert.equal(await row(),'Contacts are still loading.');
        drawn=await s.redraws();go();await s.idle(way.A);
        assert.equal(await s.redraws(),drawn);
        assert.equal(await s.row(CR.M).locator('.cbtn').getAttribute('aria-expanded'),'true','the open panel stays');
        assert.equal(await row(),none);
        // A Refresh that holds its redraw for the list, its contacts not read.
        await s.read(way.A,{[A.list]:'same',[A.contacts]:'same'});
        assert.equal(await s.row(CR.M).locator('.cbtn').count(),0,'nobody again');
        await s.tick();go=hold(A.list);s.failing=[A.contacts];s.asked=[];
        const failed=p.waitForResponse('**/db/'+A.contacts+'.xml');
        await p.locator('#refreshBtn').click();await failed;await paint();
        assert.equal(await s.row(CR.M).locator('.cbtn').count(),1,'held: the row has its button');
        await s.row(CR.M).locator('.details-btn').click();const said=await drawer();await p.keyboard.press('Escape');
        assert.match(said,/^Contacts could not be refreshed\. The copy from .* has no contact for this permit\. Refresh Data to try again\.$/);
        await s.row(CR.M).locator('.cbtn').click();assert.equal(await row(),said,'held: the same words');
        go();await s.idle(way.A);
      });
    // V's finding on the combined 7.51: the contacts are read, their list is not, and
    // later the list's own Retry reads only the list. G joined it meanwhile.
    for(const way of CR.DIRECTIONS)for(const other of [false,true])
      await scenario("D-35: a permit that joins "+(way.A==='co'?"Certificate Of Occupancy":"Issued Permits")+" with the list's own Retry "+(other?"keeps the people the other view read, also in Create Email":"says that its contacts are not loaded yet"),async p=>{
        const s=await returning(p),A=CR.VIEWS[way.A],B=CR.VIEWS[way.B],G='BLDNRC-2099-00022';
        s.bodies[A.list]=CR.listXml(A.list,[CR.K,CR.M]);s.bodies[A.contacts]=CR.contactsXml(A.contacts,CR.people([CR.PAT],[]));
        s.bodies[B.list]=CR.listXml(B.list,[CR.K,CR.M,G]);s.bodies[B.contacts]=CR.contactsXml(B.contacts,{[CR.K]:[CR.PAT],[G]:[CR.SAM]});
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        if(other)await s.show(way.B);
        await s.tick();await s.show(way.A);
        await s.read(way.A,{[A.list]:'fail',[A.contacts]:'same'});
        for(let i=0;i<5;i++)await s.tick();
        s.bodies[A.list]=CR.listXml(A.list,[CR.K,CR.M,G]);s.asked=[];const before=await s.redraws();
        await p.locator('#sourceRefresh > summary').click();
        await p.locator('#sourceChoices button[data-source='+A.ids[0]+']').click();await s.row(G).waitFor();await s.idle(way.A);
        assert.deepEqual(s.asked,[A.list],'only the list is read');
        assert.equal(await s.redraws()-before,1,'redraws');
        assert.equal(await s.row(CR.M).locator('.cbtn').count(),0,'nobody, as before');
        const views=other?[way.A,way.B]:[way.A];
        for(const view of views){
          if(view!==way.A){await s.tick();s.hold={name:B.contacts,until:new Promise(()=>{})};
            await p.locator('input[name=rt][value='+view+']').locator('..').click();s.view=view;await s.row(G).locator('.details-btn').waitFor();}
          await s.row(G).locator('.details-btn').click();
          const drawer=await p.locator('#drawerBody .cpanel').evaluate(el=>({say:[...el.querySelectorAll('.contact.muted')].map(e=>e.textContent),mails:[...el.querySelectorAll('.pick')].map(e=>e.dataset.email)}));
          await p.keyboard.press('Escape');
          assert.deepEqual(drawer,other?{say:['Contacts cannot be confirmed. Refresh Data to try again.'],mails:[CR.SAM[3]]}:{say:['Contacts are not loaded yet. Refresh Data to load them.'],mails:[]},view+' Full Details');
          await s.row(G).locator('.cbtn').click();
          assert.deepEqual(await s.row(G).locator('.cpanel .contact.muted').allInnerTexts(),drawer.say,view+' row');
          if(other){await s.tick_all(G);assert.deepEqual(await s.write(G),[mailTo([CR.SAM])],view+' recipients');}
          if(await s.row(G).locator('.cbtn').getAttribute('aria-expanded')==='true')await s.row(G).locator('.cbtn').click();
        }
      });
    // V's finding on 7.51 at efd78e1: the person the other view read was removed in
    // Accela, or the permit only now joined this list. The page cannot tell.
    for(const way of CR.DIRECTIONS)
      await scenario("D-35: a person only the other view's older contacts name is never shown as current in "+(way.A==='co'?"Certificate Of Occupancy":"Issued Permits"),async p=>{
        const s=await returning(p),A=CR.VIEWS[way.A],B=CR.VIEWS[way.B],KAY=['Applicant','Kay Example','608-555-0165','kay.k20@example.com'];
        s.bodies[B.list]=CR.listXml(B.list,[CR.K,CR.M]);s.bodies[B.contacts]=CR.contactsXml(B.contacts,CR.people([KAY],[CR.MAX]));
        s.bodies[A.list]=CR.listXml(A.list,[CR.K,CR.M]);s.bodies[A.contacts]=CR.contactsXml(A.contacts,CR.people([],[CR.MAX]));
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await s.show(way.B);await s.tick();
        s.failing=[A.list];await s.show(way.A);s.failing=[];await s.tick();
        const before=await s.redraws();
        await p.locator('#sourceRefresh > summary').click();
        await p.locator('#sourceChoices button[data-source='+A.ids[0]+']').click();await s.row(CR.K).waitFor();await s.idle(way.A);
        assert.equal(await s.redraws()-before,1,'redraws');
        const seen=async(say,mails,where)=>{
          await s.row(CR.K).locator('.details-btn').click();
          const read=el=>({say:[...el.querySelectorAll('.contact.muted')].map(e=>e.textContent),mails:[...el.querySelectorAll('.pick')].map(e=>e.dataset.email)});
          assert.deepEqual(await p.locator('#drawerBody .cpanel').evaluate(read),{say,mails},where+' Full Details');await p.keyboard.press('Escape');
          if(!mails.length){assert.equal(await s.row(CR.K).locator('.cbtn').count(),0,where+' row');return;}
          await s.row(CR.K).locator('.cbtn').click();
          assert.deepEqual(await s.row(CR.K).locator('.cpanel').evaluate(read),{say,mails},where+' row');await s.row(CR.K).locator('.cbtn').click();
        };
        await seen(['Contacts cannot be confirmed. Refresh Data to try again.'],[KAY[3]],'after the Retry');
        // TRIAL-85: the view that read Kay says it too, before it has read anything again.
        s.hold={name:B.contacts,until:new Promise(()=>{})};
        await p.locator('input[name=rt][value='+way.B+']').locator('..').click();s.view=way.B;await s.row(CR.K).locator('.details-btn').waitFor();
        await seen(['Contacts cannot be confirmed. Refresh Data to try again.'],[KAY[3]],'in the other view');
        s.hold=null;await p.locator('input[name=rt][value='+way.A+']').locator('..').click();s.view=way.A;await s.row(CR.K).locator('.details-btn').waitFor();
        // The contacts read again alone come after that list: they cannot say that Kay
        // is gone (V, #362). Kay stays in doubt, also in Create Email.
        await s.tick();s.asked=[];const reply=p.waitForResponse('**/db/'+A.contacts+'.xml');
        await p.evaluate(id=>document.querySelector('#sourceChoices button[data-source='+id+']').click(),A.ids[1]);await reply;await s.idle(way.A);
        assert.deepEqual(s.asked,[A.contacts],'only the contacts are read');
        await seen(['Contacts cannot be confirmed. Refresh Data to try again.'],[KAY[3]],'the contacts read again alone');
        await s.tick_all(CR.K);assert.deepEqual(await s.write(CR.K),[mailTo([KAY])]);
        await s.tick();await s.refresh();
        await seen(['No contact on file'],[],'after a full read');
      });
    // The finding on #378: a Refresh within 20 seconds is handed the same two reads
    // again, whose contacts had started 1.5 seconds after their list.
    for(const way of CR.DIRECTIONS)
      await scenario("D-48: a second Refresh within 20 seconds never brings a removed person back in "+(way.A==='co'?"Certificate Of Occupancy":"Issued Permits"),async p=>{
        const s=await returning(p),A=CR.VIEWS[way.A],B=CR.VIEWS[way.B],KAY=['Applicant','Kay Example','608-555-0165','kay.k20@example.com'];
        s.bodies[B.list]=CR.listXml(B.list,[CR.K,CR.M]);s.bodies[B.contacts]=CR.contactsXml(B.contacts,CR.people([KAY],[CR.MAX]));
        s.bodies[A.list]=CR.listXml(A.list,[CR.K,CR.M]);s.bodies[A.contacts]=CR.contactsXml(A.contacts,CR.people([],[CR.MAX]));
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await s.show(way.B);await s.tick();s.apart={[A.contacts]:1500};s.takes=400;await s.show(way.A);
        const nobody=async where=>{assert.equal(await s.row(CR.K).locator('.cbtn').count(),0,where+': no Contact button');
          await s.row(CR.K).locator('.details-btn').click();assert.equal(await p.locator('#drawerBody .contact.muted').innerText(),'No contact on file',where);
          assert.equal(await p.locator('#drawerBody .pick').count(),0,where);await p.keyboard.press('Escape');};
        await nobody('read');
        for(let i=0;i<2;i++){
          const reads=[A.list,A.contacts].map(n=>s.reads[n].copy);s.clock+=5000;await p.clock.setFixedTime(new Date(s.clock));s.asked=[];await s.refresh();
          assert.deepEqual(s.asked.slice().sort(),[A.list,A.contacts].sort());assert.deepEqual([A.list,A.contacts].map(n=>s.reads[n].copy===reads[[A.list,A.contacts].indexOf(n)]),[true,true],'the same two reads');
          await nobody('refreshed');
        }
      });
    // D-71: Permit Issuance was read while Kay was the applicant; the permit was
    // then issued with Sam on file. Kay is offered and written to nowhere.
    for(const way of CR.DIRECTIONS)
      await scenario("D-71: newer contacts of "+(way.A==='co'?"Certificate Of Occupancy":"Issued Permits")+" replace the applicant of an older issuance answer, also in Create Email",async p=>{
        const s=await returning(p),A=CR.VIEWS[way.A],KAY=['Applicant','Kay Example','608-555-0165','kay.k20@example.com'];
        const issuance=who=>'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection><Details RecordID="'+CR.K+'" RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" Task="Permit Issuance" ProcessId="1" StepId="2" Balance="0" FeeItems="1" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" ApplicantName="'+who[1]+'" ApplicantPhone="'+who[2]+'" ApplicantEmail="'+who[3]+'" /></Details_Collection></Issuance></Report>';
        s.bodies.issuance=issuance(KAY);
        s.bodies[A.list]=CR.listXml(A.list,[CR.K,CR.M]);s.bodies[A.contacts]=CR.contactsXml(A.contacts,CR.people([CR.SAM],[CR.MAX]));
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        const mails=async()=>{await s.row(CR.K).locator('.cbtn').click();const m=await s.row(CR.K).locator('.cpanel .pick').evaluateAll(a=>a.map(e=>e.dataset.email));await s.row(CR.K).locator('.cbtn').click();return m;};
        await p.locator('input[name=rt][value=issue]').locator('..').click();await s.row(CR.K).waitFor();
        assert.deepEqual(await mails(),[KAY[3]],'at issuance, before anything newer');
        await s.tick();await s.show(way.A);
        assert.deepEqual(await mails(),[CR.SAM[3]],'issued');
        await s.tick_all(CR.K);assert.deepEqual(await s.write(CR.K),[mailTo([CR.SAM])],'recipients');
        await p.locator('input[name=rt][value=issue]').locator('..').click();await s.row(CR.K).locator('.cbtn').waitFor();
        assert.deepEqual(await mails(),[CR.SAM[3]],'also in Online Permits');
      });
    // The review's finding on #348: a permit Building Code lists too. Refresh Data
    // there never reads these contacts, so the words name the view that does.
    for(const way of CR.DIRECTIONS)
      await scenario("D-35: Building Code says where to refresh the contacts of "+(way.A==='co'?"Certificate Of Occupancy":"Issued Permits")+", and nothing about an old copy beside its own",async p=>{
        const s=await returning(p),A=CR.VIEWS[way.A],OWN=CR.K,label=way.A==='co'?'Certificate Of Occupancy':'Issued Permits';
        const note=async()=>{await s.row(OWN).locator('.cbtn').click();const t=await s.row(OWN).locator('.cpanel .contact.muted').allInnerTexts();
          assert.equal(await s.row(OWN).locator('.cpanel .pick[data-email="builder@example.com"]').count(),1,'its own contact');
          await s.row(OWN).locator('.cbtn').click();return t;};
        const show=async view=>{await p.locator('input[name=rt][value='+view+']').locator('..').click();s.view=view;await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
          await p.evaluate(()=>new Promise(done=>setTimeout(()=>requestAnimationFrame(()=>done()),80)));};
        const refresh=async()=>{await s.tick();s.asked=[];await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
          await p.evaluate(()=>new Promise(done=>setTimeout(()=>requestAnimationFrame(()=>done()),80)));};
        s.bodies.main=xml.replaceAll('TEST-2026-0001',OWN);
        s.bodies[A.list]=CR.listXml(A.list,[OWN]);
        s.bodies[A.contacts]=CR.contactsXml(A.contacts,{[OWN]:[['Applicant','Pat Example','608-555-0160','pat@example.com']]});
        s.failing=[A.contacts];
        await p.clock.setFixedTime(new Date(s.clock));await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await s.show(way.A);
        assert.deepEqual(await note(),['Other contacts could not be loaded. Refresh Data to try again.']);
        await show('plan');
        const there=['Other contacts could not be loaded. Open '+label+' and refresh data there to try again.'];
        assert.deepEqual(await note(),there);
        await refresh();
        assert.ok(!s.asked.includes(A.contacts),'Building Code reads no more reports');
        assert.deepEqual(await note(),there,'after a Refresh');
        // Full Details says the same.
        await s.row(OWN).locator('.details-btn').click();
        assert.deepEqual(await p.locator('#drawerBody .cpanel .contact.muted').allInnerTexts(),there);await p.keyboard.press('Escape');
        // The advice works.
        s.failing=[];await s.tick();await s.show(way.A);if(!s.asked.includes(A.contacts))await s.refresh();
        assert.deepEqual(await note(),[]);
        await show('plan');s.clock+=5*3600000;await refresh();
        assert.deepEqual(await note(),[],'five hours later, beside its own fresh contact');
        assert.equal(await s.row(OWN).locator('.cpanel .pick').count(),2);
      });
    // The addresses are ticked while the contacts are read again. Create Email
    // then writes to the people on file now, never to the ones ticked before.
    await scenario("DV8: addresses ticked while a view reads its contacts again: the email goes only to people still on file",async p=>{
      const s=await returning(p);
      for(const way of CR.DIRECTIONS)for(const id of ['1','2','5','15']){
        const c=CR.CASES.find(x=>x.id===id),name=CR.VIEWS[way.A].contacts,where='case '+id+', back to '+way.A;
        await s.start(c,way);
        const step=CR.stepAnswers(way.A,c.steps[0]);if(step[name]!=='same')s.bodies[name]=step[name];
        let go;s.hold={name,until:new Promise(done=>{go=done;})};s.asked=[];await s.tick();
        await p.locator('input[name=rt][value='+way.A+']').locator('..').click();s.view=way.A;
        await p.waitForFunction(id=>document.querySelector('.rec[data-record-id="'+id+'"] .cbtn'),CR.K);
        await s.tick_all(CR.K);
        const before=await s.redraws();
        s.hold=null;go();await s.idle(way.A);
        assert.equal(await s.redraws()-before,c.steps[0].redraws,where+' redraws');
        await s.writesToNobodyElse(c.steps[0].redraws?c.steps[0].shows[CR.K]:CR.start(c)[CR.K],where,!c.steps[0].redraws);
        // Reopened, it offers the people on file now.
        await showsExactly(p,s,c.steps[0].shows,where);
      }
    });
    // TRIAL-77: the contacts of a view asked for before a Refresh in the other
    // one, and answering after it. K20 is on that view's list only. Asked for
    // before the Refresh, they are read once more when drawn (reloadOnOpen).
    await scenario("DV8: contacts that arrive after a Refresh in the other view are shown and offered to Create Email, also with addresses ticked before",async p=>{
      const s=await returning(p),many=[CR.PAT,CR.SAM,CR.LEE],moved=[CR.PAT_MOVED,CR.SAM,CR.LEE];
      const c={A:CR.view(many,[CR.MAX]),B:CR.view([],[CR.MAX],[CR.M])};
      for(const way of CR.DIRECTIONS)for(const [what,now,ticked] of [['another address',moved],['another address',moved,true],['nobody',[]],['the same people',many,true]]){
        const A=CR.VIEWS[way.A],where=what+(ticked?', ticked before':'')+', back to '+way.A;
        const badge=()=>p.locator('#reportBadges [data-report='+A.ids[1]+']').getAttribute('data-state');
        // Opens A without waiting for its slow contacts: only its list is in.
        const openA=async()=>{await s.tick();s.asked=[];const list=p.waitForResponse('**/db/'+A.list+'.xml');
          await p.locator('input[name=rt][value='+way.A+']').locator('..').click();await list;s.view=way.A;
          await p.waitForFunction(id=>['loading','refreshing'].indexOf(document.querySelector('#reportBadges [data-report='+id+']').dataset.state)<0,A.ids[0]);
          await count(p,2);};
        await s.start(c,way);
        let go;s.hold={name:A.contacts,until:new Promise(done=>{go=done;})};
        await openA();
        assert.deepEqual(s.asked.slice().sort(),[A.list,A.contacts].sort(),where);
        await s.show(way.B);await s.tick();await s.refresh();
        await openA();
        assert.deepEqual(s.asked,[A.list],where+': the slow contacts are not asked for twice');
        assert.equal(await badge(),'refreshing',where);
        if(ticked)await s.tick_all(CR.K);
        else await showsExactly(p,s,CR.people(many,[CR.MAX]),where+', before');
        Object.assign(s.bodies,CR.stepAnswers(way.A,{list:c.A.lists,contacts:CR.people(now,[CR.MAX])}));
        const before=await s.redraws(),late=p.waitForResponse('**/db/'+A.contacts+'.xml');
        s.hold=null;go();await late;
        // Not "wait for idle": a badge that never ends must not hide who is shown.
        await p.waitForFunction(id=>document.querySelector('#reportBadges [data-report='+id+']').dataset.state!=='refreshing',A.ids[1],{timeout:10000}).catch(()=>{});
        if(ticked)await s.writesToNobodyElse(now,where,now===many);
        await showsExactly(p,s,CR.people(now,[CR.MAX]),where);
        await s.idle(way.A);
        assert.equal(await badge(),'current',where+': the badge ends');
        assert.deepEqual(s.asked,now===many?[A.list]:[A.list,A.contacts],where+': reads');
        assert.equal(await s.redraws()-before,now===many?0:1,where+': redraws');
      }
    });
    // V's sequence: both permits are on both lists. A's slow contacts were read
    // before the address changed, B's Refresh after it. Handed out again, that
    // copy is no newer.
    await scenario("DV8: a copy of contacts read before a Refresh in the other view, handed out again, never brings back the former address",async p=>{
      const s=await returning(p),now=CR.people([CR.PAT_MOVED],[CR.MAX]);
      for(const way of CR.DIRECTIONS){
        const A=CR.VIEWS[way.A],B=CR.VIEWS[way.B],where='back to '+way.A;
        await s.start({A:CR.view([CR.PAT],[CR.MAX]),B:CR.view([CR.PAT],[CR.MAX])},way);
        let go;s.hold={name:A.contacts,until:new Promise(done=>{go=done;})};
        const openA=async()=>{const list=p.waitForResponse('**/db/'+A.list+'.xml');
          await p.locator('input[name=rt][value='+way.A+']').locator('..').click();await list;s.view=way.A;
          await p.waitForFunction(id=>['loading','refreshing'].indexOf(document.querySelector('#reportBadges [data-report='+id+']').dataset.state)<0,A.ids[0]);};
        await s.tick();await openA();
        await s.show(way.B);await s.tick();
        s.bodies[B.contacts]=CR.contactsXml(B.contacts,now);await s.refresh();
        await showsExactly(p,s,now,where+', refreshed');
        await s.tick();await openA();
        await showsExactly(p,s,now,where+', before');
        // The late answer is another one than the page has, so it is drawn.
        s.bodies[A.contacts]=CR.contactsXml(A.contacts,CR.people([CR.PAT],[CR.SAM]));
        s.asked=[];const late=p.waitForResponse('**/db/'+A.contacts+'.xml');s.hold=null;go();await late;
        // As above, a badge that never ends must not hide who is shown.
        await p.waitForFunction(id=>document.querySelector('#reportBadges [data-report='+id+']').dataset.state!=='refreshing',A.ids[1],{timeout:10000}).catch(()=>{});
        await p.evaluate(()=>new Promise(done=>setTimeout(done,300)));     // and the second read it asks for
        await showsExactly(p,s,now,where+', the late answer');
        await s.show(way.B);await s.show(way.A);
        assert.ok(s.asked.includes(A.contacts),where+': asked for again');
        await showsExactly(p,s,now,where+', opened again within 20 seconds');
      }
    });
};
