// Browser scenarios: search, filters, queue presets, saved views and Staff names.
// Run just these with: node tools/browser_smoke.cjs filters
"use strict";
const {captureMail, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("All Views guidance follows the checkbox while the local result stays empty",async p=>{
      await p.goto(origin);await count(p,4);
      await p.locator("#q").fill("zzz-no-synthetic-match");await count(p,0);
      const hint=p.locator("#emptyStateText");
      assert.match(await hint.innerText(),/tick All Views/);
      await p.locator("#qAll").check();
      assert.doesNotMatch(await hint.innerText(),/tick All Views/);
      await p.locator("#qAll").uncheck();
      assert.match(await hint.innerText(),/tick All Views/);
    });
    await scenario("queue view transitions do not leak the outgoing queue into the next visit", async p=>{
      const row=(id,who)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" AssignedTo="'+who+'" NoReview="Y" Balance="0" FeeItems="1" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection>'+
        row('BLDNRI-2099-0001','Example Counter')+row('BLDNRI-2099-0002','Example Other')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',body}));
      const filed=(id,who)=>'<Details RecordID="'+id+'" RecordGroup="Permitting" RecordType="Building" RecordStatus="Online Submittal" IntakeStatus="" Task="Intake" Active="Y" Complete="N" AssignedTo="'+who+'" FiledDate="2026-12-01T00:00:00"/>';
      await p.route('**/db/intake.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'2'},
        body:'<Report xmlns="DashboardOnlineIntake" Name="DashboardOnlineIntake"><Intake><Details_Collection>'+filed('BLDRES-2099-0003','Example Counter')+filed('BLDRES-2099-0004','Example Other')+'</Details_Collection></Intake></Report>'}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,2);
      await p.locator('#queueChips [data-queue-view=intake]').click();await count(p,2);
      const picked=p.locator('#reviewerList .f-rev[value="Example Counter"]');
      await picked.evaluate(e=>e.click());await count(p,1);
      await p.locator("#queuePreset").selectOption("online-unassigned");await count(p,0);
      assert.ok(await picked.isChecked());
      await p.locator("#queuePreset").selectOption("all");await count(p,1);
      await picked.evaluate(e=>e.click());await count(p,2);
      // 7.83: Mine stays in Intake. Return to the parent using the chip.
      assert.deepEqual(await p.locator('#queuePreset option[value=mine]').evaluate(o=>[o.hidden,o.disabled]),[false,false]);
      await p.locator('#queueChips [data-queue-view=issue]').click();
      await p.locator('#queuePreset').selectOption('mine');
      await p.locator('#myReviewer').selectOption('Example Counter');await count(p,1);
      await p.locator('#queueChips [data-queue-view=intake]').click();
      assert.equal(await p.locator('.rec:not(.hidden)').count(),2,'the Intake queue must not inherit Mine from the exit action');
      assert.doesNotMatch(await p.locator('#activeFilterChips').innerText(),/Queue:/);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      assert.equal(await p.locator('#queuePreset').inputValue(),'mine','parent queue survives the child-view transition');
      await count(p,1);
      await p.locator('#queueChips [data-queue-view=intake]').click();await count(p,2);
      await p.locator('#saveFiltersBtn').click();
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,2);
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,2);
      assert.ok(await p.locator('input[name=rt][value=intake]').isChecked());
    });

    await scenario("latency review: saved staff filters survive row-family changes", async p=>{
      const day=new Date().toISOString().slice(0,10);
      const body='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        ['Alpha','Beta'].map((name,i)=>'<Details RecordID="ISD-2099-710'+i+'" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued" AssignedStaff="Example '+name+'"/>').join('')+'</Details_Collection></Issued></Report>';
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,2);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await openFilters(p);await p.locator('.f-rev[value="Example Alpha"]').locator('..').click();await count(p,1);
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,4);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,1);
      assert.match(await p.locator('#activeFilters').innerText(),/Example Alpha/);
      await p.locator('#q').fill('ISD-2099-7100');await count(p,1);
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,0); // search is shared across views
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,1);
      assert.match(await p.locator('.rec:not(.hidden) .pid mark').innerText(),/ISD-2099-7100/);
    });

    await scenario("6.26: no Other reviews view; task rows for a permit no report lists add nothing", async p=>{
      const extra='<Details RecordID="OTH-2026-0003" ProcessId="7" StepId="13" Task="Plan Review" Active="Y" Complete="N" AssignedTo="Other Reviewer" AssignedDept="Building" Address="13 EXAMPLE ST" />';
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',body:tasksXml.replace('</Details_Collection>',extra+'</Details_Collection>')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=other]').count(),0);
      assert.equal(await p.locator('.rec[data-record-id="OTH-2026-0003"]').count(),0);
      assert.equal(await p.locator('.src-badge[data-report=tasks]').getAttribute('data-state'),'current');
    });

    await scenario("6.87: a Zoning Letter only the task list names is listed under Sign/Letter", async p=>{
      const extra='<Details RecordID="ZONZL-2026-0009" ProcessId="8" StepId="2" Task="Zoning Review" Status="Assigned for Review" StatusDate="2026-03-05T00:00:00" Active="Y" Complete="N" AssignedTo="Letter Reviewer" ActionBy="Letter Reviewer" Address="9 EXAMPLE ST" Description="Zoning letter" />';
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',body:tasksXml.replace('</Details_Collection>',extra+'</Details_Collection>')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=sign]').locator('..').innerText().then(t=>/Sign\/Letter/.test(t)),true);
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      const row=p.locator('.rec:not(.hidden)[data-record-id="ZONZL-2026-0009"]');
      await row.waitFor();
      assert.match(await row.innerText(),/9 EXAMPLE ST/);
      assert.match(await row.innerText(),/Letter Reviewer/);
      // 7.76: no Sign or Letter label on a row; Full Details says which it is.
      assert.equal(await p.locator('.rec .badge.sign').count(),0);
      // Its Full Details, Metrics and My Work read it like any record (no contacts, no balance).
      await (await openDetails(row)).click();
      const details=await p.locator('#drawer').innerText();
      assert.match(details,/ZONZL-2026-0009[\s\S]*Zoning Review/);
      assert.match(details,/Counted from the earliest assignment or status date, \d\d\/\d\d\/\d{4}/);
      assert.doesNotMatch(details,/Sign permit/i);
      await p.locator('#drawerClose').click();
      await p.locator('#metricsBtn').click();
      assert.match(await p.locator('#metricsPanel').innerText(),/Letter Reviewer\t1/);
      await p.locator('#metricsBtn').click();
      await p.locator('#workCenterBtn').click();
      await p.locator('#workCenterBtn').click();
      await p.locator('input[name=rt][value=zon]').locator('..').click();
      assert.equal(await p.locator('.rec:not(.hidden)[data-record-id="ZONZL-2026-0009"]').count(),0);
    });

    await scenario("TRIAL-17: a Zoning Letter that the issuance answer also names is listed under Sign/Letter", async p=>{
      const id='ZONZL-2099-0002', extra='<Details RecordID="'+id+'" ProcessId="8" StepId="2" Task="Zoning Review" Status="Assigned for Review" StatusDate="2026-03-05T00:00:00" Active="Y" Complete="N" AssignedTo="Pat Example" Address="9 EXAMPLE ST" />';
      const issuance='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection><Details RecordID="'+id+'" RecordGroup="Permitting" RecordType="Zoning" Active="Y" Complete="N" Task="Permit Issuance" ProcessId="8" StepId="3" Balance="0" FeeItems="1" FeeNew="0" Holds="0" OtherOpenCount="1" BuildingCount="0" ProfCount="1" OtherOpen="Zoning Review" NoReview="N" /></Details_Collection></Issuance></Report>';
      let asked=0;
      await p.route('**/db/issuance.xml',r=>{asked++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:issuance});});
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',body:tasksXml.replace('</Details_Collection>',extra+'</Details_Collection>')}));
      await p.goto(origin);await count(p,4);
      // Read the issuance answer, then look for the letter.
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.waitForFunction(()=>document.querySelector('.src-badge[data-report=issuance]')?.dataset.state==='current');
      assert.ok(asked>0);
      assert.equal(await p.locator('.rec:not(.hidden)[data-record-id="'+id+'"]').count(),0,'Online Permits lists BLD records only');
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      const row=p.locator('.rec:not(.hidden)[data-record-id="'+id+'"]');
      await row.waitFor();
      assert.equal(await p.locator('.rec[data-record-id="'+id+'"]').count(),1);
      assert.match(await row.innerText(),/Pat Example/);
    });

    await scenario("TRIAL-81: rows of one age keep one order: date in the chosen order (7.61), then record number, in the list and Copy List, after every redraw", async p=>{
      // A Saturday, a Sunday and the Friday before; two records on the Saturday.
      const rows=[['BLD-2026-0903','2026-03-08'],['BLD-2026-0902','2026-03-07'],['BLD-2026-0901','2026-03-07'],['BLD-2026-0904','2026-03-02'],['BLD-2026-0905','2026-03-10']];
      const xml=list=>'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'+list.map(([id,day])=>
        '<Details RECORD_ID="'+id+'" ADDR_LINE="1 EXAMPLE ST" ACTIVE_WORKFLOW="Plan Review" Intake_STATUS_DATE="2026-02-02T00:00:00" PlanReview_STATUS="Additional Info Required" PlanReview_ACTION_BY_NAME_FML="Pat Example" PlanReview_STATUS_DATE="'+day+'T00:00:00"/>').join('')+'</Details_Collection></Tablix1></Report>';
      let list=rows;
      await captureMail(p,'record');
      await p.clock.setFixedTime(new Date(2026,2,16,9,0,0));
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:xml(list)}));
      await p.goto(origin);await count(p,5);
      const ids=()=>p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.dataset.recordId.slice(-1)).join(''));
      const ages=await p.locator('.rec:not(.hidden)').evaluateAll(els=>Object.fromEntries(els.map(e=>[e.dataset.recordId.slice(-1),e.dataset.age])));
      assert.ok(ages[1]===ages[2]&&ages[2]===ages[3]&&+ages[4]>+ages[1]&&+ages[1]>+ages[5],JSON.stringify(ages));
      assert.equal(await ids(),'53124');
      const view=async v=>p.locator('input[name=rt][value='+v+']').locator('..').click();
      await view('issue');await view('plan');await count(p,5);assert.equal(await ids(),'53124','back from another view');
      for(const next of [rows.slice().reverse(),[rows[1],rows[3],rows[0],rows[4],rows[2]]]){
        list=next;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await count(p,5);assert.equal(await ids(),'53124','after a refresh in another order');
      }
      await p.locator('.rec:not(.hidden) .age').first().click();
      assert.equal(await ids(),'41235','oldest first: ages and dates turn round, record numbers do not');
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>window.__clip.length>0);
      const copied=await p.evaluate(()=>window.__clip.at(-1).split(/\r?\n/).map(l=>/^BLD-2026-090(\d)/.exec(l)).filter(Boolean).map(m=>m[1]).join(''));
      assert.equal(copied,'41235');
    });

    await scenario("Sign/Letter keeps signs and warns about missing zoning letters", async p=>{
      await p.route('**/db/tasks.xml',r=>r.fulfill({status:502,body:'database unavailable'}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      assert.match(await p.locator('#sourceBanner').innerText(),/Zoning letters may be missing/);
      assert.equal(await p.locator('.rec:not(.hidden)[data-record-id="ZON-TEST-0005"]').count(),1);
    });

    await scenario("Sign/Letter can load a letter from Assignments alone", async p=>{
      const extra='<Details RecordID="ZONZL-2099-0001" Task="Zoning Review" AssignedDate="2026-03-05T00:00:00" Active="Y" Complete="N" />';
      await p.route('**/*.xml',r=>r.request().url().endsWith('/db/tasks.xml')
        ? r.fulfill({contentType:'application/xml',body:tasksXml.replace('</Details_Collection>',extra+'</Details_Collection>')})
        : r.fulfill({status:502,body:'database unavailable'}));
      await p.goto(origin);
      await p.locator('input[name=rt][value=sign]').locator('..').click();
      const row=p.locator('.rec:not(.hidden)[data-record-id="ZONZL-2099-0001"]');
      await row.waitFor();
      assert.match(await row.locator('.rec-date').getAttribute('title'),/Since earliest task date/);
    });

    await scenario("6.26: a saved Other reviews view opens the first view instead", async p=>{
      await p.addInitScript(()=>localStorage.setItem('permit-dash-saved-filters',JSON.stringify({rt:'other'})));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=plan]').isChecked(),true);
      assert.equal(await p.locator('#statusOverlay').isVisible(),false);
    });

    await scenario("current assignment comes from the live task list and says when it is not reported", async p=>{
      // Reassigned in Accela: the report still names the last actor.
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',body:tasksXml.replace('AssignedTo="Pat Reviewer"','AssignedTo="Casey Owner"')}));
      await p.goto(origin);await count(p,4);
      const rec=p.locator('.rec[data-record-id="TEST-2026-0002"]');
      assert.match(await rec.innerText(),/Assigned To:\s*Casey Owner/);
      await p.unroute('**/db/tasks.xml');
      await p.route('**/db/tasks.xml',r=>r.fulfill({status:502,contentType:'text/plain',body:'database unavailable'}));
      await p.reload();await count(p,4);
      const row=p.locator('.rec[data-record-id="TEST-2026-0002"]');
      // 6.15: the line shows the name only; "Last Action By" is the hover text and the label read aloud.
      assert.match(await row.innerText(),/Last Action By:\s*Pat Reviewer/);assert.doesNotMatch(await row.innerText(),/Assigned To:/);
      assert.match(await row.locator('.track.on-line .trk-who').getAttribute('title'),/^Last Action By: Pat Reviewer/);
      assert.equal(await row.locator('.track.on-line .trk-who .visually-hidden').evaluate(e=>e.getBoundingClientRect().width<=1),true);
      await row.getByText('Full Details').click();
      assert.match(await p.locator('#drawer').innerText(),/Not reported\s*\(last action by Pat Reviewer\)/);
    });

    await scenario("load, review types, search and highlighting", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#q').fill('Garage'); await count(p, 1);
      await p.waitForSelector('mark');
      assert.match(await p.locator('mark').first().innerText(), /garage/i);
      await p.locator('#clear').click(); await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      await p.locator('input[name=rt][value=zon]').locator('..').click(); await count(p, 3);
      await p.locator('input[name=rt][value=sign]').locator('..').click(); await count(p, 1);
      assert.match(await p.locator('.rec:not(.hidden)').innerText(), /ZON-TEST/);
    });

    await scenario("category, subcategory, reviewer, saved view and refresh", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('.f-cat[value="Needs Review"]').locator('..').click(); await count(p, 1);
      await p.locator('.f-needsub').first().locator('..').click();
      await openFilters(p); await p.locator('.f-rev[value="Pat Reviewer"]').locator('..').click();
      await p.locator('#saveFiltersBtn').click();
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await count(p, 1);
      assert.equal(await p.locator('.f-needsub').first().isChecked(), true);
      await p.reload(); await count(p, 1);
      assert.equal(await p.locator('.f-rev[value="Pat Reviewer"]').isChecked(), true);
      await p.evaluate(() => localStorage.setItem('permit-dash-saved-filters', '{"rt":"\\\"","cats":7,"revs":{}}'));
      await p.reload(); await count(p, 4);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
    });

    await scenario("department filters and queue presets survive switching and saved reloads", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#queuePreset').selectOption('mine'); await count(p, 0);
      assert.match(await p.locator('#emptyStateText').innerText(), /Choose your reviewer name/);
      await p.locator('#myReviewer').selectOption('Pat Reviewer'); await count(p, 1);
      await p.locator('#saveFiltersBtn').click();
      await p.locator('input[name=rt][value=zon]').locator('..').click(); await count(p, 3);
      assert.equal(await p.locator('#queuePreset').inputValue(), 'all');
      await p.locator('#queuePreset').selectOption('unassigned'); await count(p, 1);
      await p.locator('#saveFiltersBtn').click();
      await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 1);
      assert.equal(await p.locator('#queuePreset').inputValue(), 'mine');
      await p.reload(); await count(p, 1);
      assert.equal(await p.locator('input[name=rt]:checked').inputValue(), 'zon');
      await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 1);
      assert.equal(await p.locator('#queuePreset').inputValue(), 'mine');
      assert.equal(await p.locator('#myReviewer').inputValue(), 'Pat Reviewer');
    });

    await scenario("without Assignments an empty review queue says whose data is missing", async p => {
      await p.route("**/db/tasks.xml", r => r.fulfill({status: 404, contentType: "text/plain", body: "not available"}));
      await p.goto(origin); await count(p, 4);
      const text = () => p.locator("#emptyStateText").innerText();
      await p.locator("#queuePreset").selectOption("unassigned"); await count(p, 0);
      assert.match(await text(), /The person assigned is not reported or not certain for \d+ permits? in this view, so work may be missing here/);
      await p.locator("#queuePreset").selectOption("mine"); await count(p, 0);
      const me = await p.locator("#myReviewer option").evaluateAll(o => o.map(x => x.value).filter(Boolean)[0]);
      assert.ok(me, "a name is offered"); { await p.locator("#myReviewer").selectOption(me); assert.match(await text(), /The person assigned is not reported/); }
      assert.match(await p.locator("#activeFilterChips").innerText(), /My Review Queue \(.+\), \d+ Not Reported/);
      await p.locator("#q").fill("zzz"); await p.locator("#queuePreset").selectOption("all"); await count(p, 0);
      assert.match(await text(), /match this view and your filters/);
    });

    await scenario("contact controls hydrate once and remain searchable before opening", async p => {
      await p.goto(origin); await count(p, 4);
      assert.equal(await p.locator('.cpanel input').count(), 0);
      await p.locator('#q').fill('builder@example.com'); await count(p, 1);
      const rec = p.locator('.rec:not(.hidden)');
      await rec.locator('.cbtn').click();
      assert.equal(await rec.locator('.cpanel').getAttribute('data-hydrated'), '1');
      assert.ok(await rec.locator('.cpanel input').count() > 0);
      assert.ok(await rec.locator('.cpanel mark').count() > 0);
      const controls = await rec.locator('.cpanel input').count();
      await rec.locator('.cbtn').click(); await rec.locator('.cbtn').click();
      assert.equal(await rec.locator('.cpanel input').count(), controls);
      await p.locator('#clear').click();
      await p.locator('#q').fill('Deck'); await count(p, 1);
      const highlighted = await p.locator('.rec:not(.hidden) mark').first().elementHandle();
      await p.locator('#queuePreset').selectOption('unassigned'); await count(p, 1);
      assert.equal(await highlighted.evaluate(el => el.isConnected), true);
    });

    await scenario("6.33: the reviewer filter finds the person the Staff column shows (last actor, first-name-only assignee)", async p => {
      // Accela often stores an assignee's first name only ("Terry") while the
      // person who acted is stored in full; and an unassigned task shows its
      // last actor in Staff. Filtering by that name must find both.
      const t = '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
        taskRow("TEST-2026-0002", 1, "Plan Review", "Terry").replace('ActionBy="Terry"', 'ActionBy="Terry Example"') +
        taskRow("TEST-2026-0003", 2, "Plan Review", "").replace('ActionBy=""', 'ActionBy="Terry Example"') +
        taskRow("TEST-2026-0004", 3, "Zoning Review", "Alex Zoner") + '</Details_Collection></Tasks></Report>';
      await p.route("**/db/tasks.xml", route => route.fulfill({contentType:"application/xml",body:t}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      const staff = await p.locator('.rec[data-record-id="TEST-2026-0003"]').innerText();
      assert.match(staff, /Terry Example/);
      await openFilters(p);
      assert.equal(await p.locator('.f-rev[value="Terry"]').count(), 0, 'the first-name-only assignee folds into the full name');
      await p.locator('.f-rev[value="Terry Example"]').locator('..').click();
      const ids = await p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.getAttribute('data-record-id')).sort());
      assert.deepEqual(ids, ["TEST-2026-0002", "TEST-2026-0003"]);
    });

    await scenario("ambiguous assignment stays separate from the last actor in Staff filters", async p => {
      const t = '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
        taskRow("TEST-2026-0002", 1, "Plan Review", "Alex").replace('ActionBy="Alex"', 'ActionBy="Alex Beta"') +
        taskRow("TEST-2026-0003", 2, "Plan Review", "Alex Alpha") + '</Details_Collection></Tasks></Report>';
      await p.route("**/db/tasks.xml", route => route.fulfill({contentType:"application/xml",body:t}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await openFilters(p);
      await p.locator('.f-rev[value="Alex"]').locator('..').click(); await count(p, 1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'), 'TEST-2026-0002');
      await p.locator('#clearFilters').click();
      await openFilters(p);
      await p.locator('.f-rev[value="Alex Alpha"]').locator('..').click(); await count(p, 1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'), 'TEST-2026-0003');
    });

    await scenario("6.34: one person written two ways (nickname, formal name) is one Staff name and one filter pill", async p => {
      // A nickname on one task and the formal name on two others: one person
      // (the report's first-name-only spellings are in staff-names.test.js).
      const t = '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
        taskRow("TEST-2026-0002", 1, "Plan Review", "Katherine Example") +
        taskRow("TEST-2026-0004", 3, "Zoning Review", "Katherine Example") +
        taskRow("TEST-2026-0003", 2, "Plan Review", "Katie Example") + '</Details_Collection></Tasks></Report>';
      await p.route("**/db/tasks.xml", route => route.fulfill({contentType:"application/xml",body:t}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      for (const id of ["TEST-2026-0002", "TEST-2026-0003"]) {
        assert.match(await p.locator('.rec[data-record-id="' + id + '"] .trk-who').first().innerText(), /Katherine Example\s*$/);
      }
      await openFilters(p);
      const pills = await p.locator('.f-rev').evaluateAll(els => els.map(e => e.value));
      assert.equal(pills.filter(v => /Example/.test(v) && /Kat/.test(v)).length, 1, pills.join("|"));
      await p.locator('.f-rev[value="Katherine Example"]').locator('..').click();
      const ids = await p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.getAttribute('data-record-id')).sort());
      assert.deepEqual(ids, ["TEST-2026-0002", "TEST-2026-0003"]);
    });

    await scenario("filter bar: collapsed extras, removable chips, counts and resets", async p => {
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.goto(origin); await count(p, 4);
      // Department, queue and search are visible at once; reviewers are tucked away.
      assert.equal(await p.locator('#q').isVisible(), true);
      assert.equal(await p.locator('#queuePreset').isVisible(), true);
      assert.equal(await p.locator('#reviewerList').isVisible(), false);
      assert.equal(await p.locator('#moreFilters').getAttribute('aria-expanded'), "false");
      assert.equal(await p.locator('#activeFilters').isVisible(), false);         // nothing active yet
      // Pick a reviewer, collapse the area: the toggle counts it and a chip shows it.
      await openFilters(p);
      await p.locator('.f-rev[value="Pat Reviewer"]').locator('..').click(); await count(p, 1);
      await p.locator('#moreFilters').click();
      assert.equal(await p.locator('#reviewerList').isVisible(), false);
      assert.equal(await p.locator('#moreFiltersCount').innerText(), "1");
      assert.match(await p.locator('#moreFilters').getAttribute('aria-label'), /1 active/);
      // Search, queue and status add chips too.
      await p.locator('#q').fill('Garage'); await p.waitForTimeout(250);
      await p.selectOption('#queuePreset', 'overdue'); await p.waitForTimeout(50);
      const chips = await p.locator('.fchip').allInnerTexts();
      assert.ok(chips.some(c => /^Search: \u201cGarage\u201d/.test(c)), chips.join("|"));
      assert.ok(chips.some(c => /^Queue: Overdue/.test(c)), chips.join("|"));
      assert.ok(chips.some(c => /^Reviewer: Pat Reviewer/.test(c)), chips.join("|"));
      // Removing a chip by keyboard drops that filter and keeps focus in the chip row.
      const revChip = p.locator('.fchip', { hasText: 'Reviewer: Pat Reviewer' });
      assert.equal(await revChip.getAttribute('aria-label'), "Remove filter: Reviewer: Pat Reviewer");
      await revChip.focus(); await p.keyboard.press('Enter');
      assert.equal(await p.locator('.f-rev[value="Pat Reviewer"]').isChecked(), false);
      assert.equal(await p.locator('#moreFiltersCount').isVisible(), false);
      assert.ok(await p.evaluate(() => document.activeElement.classList.contains("fchip") || document.activeElement.id === "clearFilters"));
      // "Clear Filters" clears every filter but keeps the department.
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      await openFilters(p);
      await p.locator('.f-hgrp[value="Landmark"]').locator('..').click();
      assert.ok((await p.locator('.fchip').allInnerTexts()).some(c => /^District: Landmark/.test(c)));
      await p.locator('#clearFilters').click();
      assert.equal(await p.locator('input[name=rt][value=hist]').isChecked(), true);
      assert.equal(await p.locator('#q').inputValue(), "");
      assert.equal(await p.locator('#queuePreset').inputValue(), "all");
      assert.equal(await p.locator('#activeFilters').isVisible(), false);
      await count(p, 7);
      // Reset still returns to the first view, as before.
      await p.locator('#clear').click(); await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      assert.equal(await p.locator('input[name=rt][value=plan]').isChecked(), true);
    });

    await scenario("filtering keeps row order; a very long name stays inside the Staff column", async p => {
      await p.goto(origin); await count(p, 4);
      const order = () => p.$$eval('#list .rec', e => e.map(x => x.getAttribute('data-record-id')).join(','));
      const o1 = await order();
      // Several filter changes that do not change ages: same order.
      await p.locator('.f-cat[value="Needs Review"]').locator('..').click(); await count(p, 1);
      await p.locator('#clear').click(); await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      assert.equal(await order(), o1);
      // Every row shares one set of column widths (6.15 grid; the old
      // per-column measuring was removed in 6.24): a much longer name is cut
      // short inside its column instead of pushing the status along.
      const longName = "Reviewer With An Extraordinarily Long Display Name For Measuring";
      await p.route('**/ssrs.xml', r => r.fulfill({contentType:'application/xml',body:xml.replace(/Pat Reviewer/g, longName)}));
      await p.route('**/db/tasks.xml', r => r.fulfill({contentType:'application/xml',body:tasksXml.replace(/Pat Reviewer/g, longName)}));
      const statusX = () => p.$$eval('#list .rec:not(.hidden) .track.on-line .trk-st', e => e.map(x => Math.round(x.getBoundingClientRect().left)));
      const before = new Set(await statusX());
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await count(p, 4);
      const who = p.locator('#list .rec:not(.hidden) .track.on-line .trk-who', {hasText: 'Extraordinarily'}).first();
      const fit = await who.evaluate(el => ({over: el.scrollWidth > el.clientWidth, right: el.getBoundingClientRect().right,
        next: el.closest('.rec').querySelector('.cbubble, .details-btn').getBoundingClientRect().left}));
      assert.ok(fit.over && fit.right <= fit.next, 'long name cut short inside its column: ' + JSON.stringify(fit));
      assert.deepEqual(new Set(await statusX()), before);
    });

    await scenario("6.58: Copy List copies the matching permits in list order as a table, without contacts", async p=>{
      await p.addInitScript(()=>{window.__clip=[];window.__html=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.__clip.push(await (await items[0].getType('text/plain')).text());
          window.__html.push(await (await items[0].getType('text/html')).text());},
        writeText:async t=>{window.__clip.push(t);}}});});
      await p.goto(origin);await count(p,4);
      const ids=await p.locator('.rec:not(.hidden)').evaluateAll(rs=>rs.map(r=>r.getAttribute('data-record-id')));
      await p.locator('#copyListBtn').click();
      await p.waitForFunction(()=>window.__clip.length===1);
      const lines=(await p.evaluate(()=>window.__clip[0])).split('\r\n');
      assert.equal(lines[0],'Record\tAddress\tDescription\tStaff\tStatus\tDate\tDays');
      assert.deepEqual(lines.slice(1).map(l=>l.split('\t')[0]),ids,'every row, in the order shown');
      lines.slice(1).forEach(l=>assert.equal(l.split('\t').length,7));
      // The Days cell is the number on the row's age badge.
      const first=await p.locator('.rec:not(.hidden)').first();
      assert.equal(lines[1].split('\t')[6],(await first.locator('.age-t').innerText()).replace('\u2014',''));
      assert.match(await p.evaluate(()=>window.__html[0]),/^<table/);
      // No contact details: no email addresses or phone numbers from the report.
      assert.doesNotMatch(lines.join('\n'),/@example\.com|555-01/);
      assert.match(await p.locator('#copyListBtn').innerText(),/Copied 4 permits/);
      // A search narrows what is copied.
      await p.locator('#q').fill(ids[1]);await count(p,1);
      await p.locator('#copyListBtn').click();
      await p.waitForFunction(()=>window.__clip.length===2);
      const narrowed=(await p.evaluate(()=>window.__clip[1])).split('\r\n');
      assert.equal(narrowed.length,2);assert.equal(narrowed[1].split('\t')[0],ids[1]);
      await p.waitForFunction(()=>document.getElementById('copyListBtn').textContent==='Copy List',null,{timeout:6000});
    });

    // TRIAL-78-O: when the browser refuses its clipboard, the older copy
    // command is used, and it answers true even when nothing is selected. A
    // text box outside an open dialog cannot be selected, so "Copied" was
    // said while the old text stayed. __clip is what the command really took.
    await scenario("a refused clipboard: every copy says Copied only for text really taken, also with a dialog open", async p=>{
      await p.addInitScript(()=>{
        window.__clip='earlier text';window.__fail=false;window.__mail=[];
        const no=()=>new Promise((_,r)=>setTimeout(()=>r(new DOMException('refused','NotAllowedError')),window.__wait||0));
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:no,writeText:no}});
        document.addEventListener('copy',e=>{const t=e.target;
          if(t.tagName==='TEXTAREA'&&t.selectionEnd>t.selectionStart)window.__clip=t.value.slice(t.selectionStart,t.selectionEnd);},true);
        const real=document.execCommand;
        document.execCommand=function(){return window.__fail?false:real.apply(document,arguments);};
        const click=HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click=function(){if(/^mailto:/i.test(this.href))window.__mail.push(this.href);else click.call(this);};
      });
      const day=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/arrival/derived_projected.json'),'utf8'));
      await p.route('**/arrival_status.json',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({format:'DashboardArrivalStatus',schema:1,available:true,origin:'share',category:null,model:null,stale:false,validation:null,route_source:'synthetic'})}));
      await p.route('**/arrival_predictions.json*',r=>{const now=new Date().toISOString();
        return r.fulfill({contentType:'application/json',body:JSON.stringify({...day,date:new URL(r.request().url()).searchParams.get('date'),calculated_at:now,source:{...day.source,fetched_at:now,freshness:'synthetic'}})});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const clip=()=>p.evaluate(()=>window.__clip);
      const reset=(fail,wait)=>p.evaluate(([f,w])=>{window.__clip='earlier text';window.__fail=f;window.__wait=w;},[!!fail,wait||0]);
      const says=(sel,re)=>p.waitForFunction(([s,r])=>new RegExp(r).test(document.querySelector(s).textContent),[sel,re.source]);
      const focused=()=>p.evaluate(()=>document.activeElement.id);
      const boxes=()=>p.evaluate(()=>document.querySelectorAll('textarea[readonly]').length);
      const before=await boxes();
      // Copy List, then with a dialog opened before the refusal arrives.
      await p.locator('#copyListBtn').click();await says('#copyListBtn',/^Copied 4 permits$/);
      assert.equal((await clip()).split('\n').length,5);
      assert.equal(await focused(),'copyListBtn');
      await reset(false,400);
      await p.locator('#copyListBtn').click();await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
      await p.locator('#problemKind').focus();
      await p.waitForFunction(()=>window.__clip!=='earlier text');
      assert.match(await clip(),/^Record\t/);
      assert.equal(await focused(),'problemKind','focus stays in the dialog');
      // Report A Problem: Copy Text.
      await reset();
      await p.locator('#problemCopyBtn').click();await says('#problemStatus',/^Copied\./);
      assert.equal(await clip(),(await p.locator('#problemPreview').textContent()).replace(/\r\n/g,'\n'));
      assert.equal(await focused(),'problemCopyBtn');
      assert.equal(await p.locator('#problemDialog').evaluate(d=>d.open),true);
      await reset(true);
      await p.locator('#problemCopyBtn').click();await says('#problemStatus',/^Could not copy\./);
      await p.locator('#problemCloseBtn').click();
      await p.waitForFunction(()=>document.getElementById('copyListBtn').textContent==='Copy List',null,{timeout:6000});
      await p.locator('#copyListBtn').click();await says('#copyListBtn',/^Could not copy$/);
      assert.equal(await clip(),'earlier text');
      // The page cannot take the focus when the refusal arrives: the command
      // still answers true there, with nothing copied.
      await p.waitForFunction(()=>document.getElementById('copyListBtn').textContent==='Copy List',null,{timeout:6000});
      await reset(false,300);await p.locator('#copyListBtn').click();
      await p.evaluate(()=>{document.body.inert=true;});await says('#copyListBtn',/^(Could not copy|Copied .*)$/);
      assert.deepEqual([await p.locator('#copyListBtn').textContent(),await clip()],['Could not copy','earlier text']);
      await p.evaluate(()=>{document.body.inert=false;});
      // Full Details: the permit number and the address.
      const rec=p.locator('.rec:not(.hidden)',{has:p.locator('.cbtn')}).first(),id=await rec.getAttribute('data-record-id');
      await reset();
      await rec.locator('.details-btn').click();
      await p.locator('#drawer .pid-copy').click();await p.waitForFunction(v=>window.__clip===v,id);
      const addr=p.locator('#drawer button.addr');
      await addr.click();await p.waitForFunction(v=>window.__clip===v,await addr.getAttribute('data-copy'));
      assert.equal(await p.locator('#drawer').isVisible(),true);
      await p.keyboard.press('Escape');
      // Inspections has its own Copy List.
      await reset();
      await p.locator('#sectionSwitch .section-opt',{hasText:'Inspections'}).click();
      await p.locator('#arrivalsBoard .arr-stop').first().waitFor();
      await p.locator('#arrCopy').click();await says('#arrCopy',/^Copied \d+ inspections$/);
      assert.equal((await clip()).split('\n').length-1,Number(/\d+/.exec(await p.locator('#arrCopy').textContent())[0]));
      assert.equal(await boxes(),before,'no text box is left behind');
    });

    // TRIAL-78-O: these buttons said "Copied!" without waiting for the
    // answer. Every one, with only the browser's clipboard refused (the older
    // copy command works) and with that refused too. The buttons with a
    // message elsewhere (Copy List, Report A Problem, email) are above.
    await scenario("a refused clipboard: each copy button says Copied only when it was, else Could not copy without moving its neighbours", async p=>{
      await p.addInitScript(()=>{
        window.__clip='earlier text';window.__fail=false;
        const no=()=>Promise.reject(new DOMException('refused','NotAllowedError'));
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:no,writeText:no}});
        document.addEventListener('copy',e=>{const t=e.target;
          if(t.tagName==='TEXTAREA'&&t.selectionEnd>t.selectionStart)window.__clip=t.value.slice(t.selectionStart,t.selectionEnd);},true);
        const real=document.execCommand;
        document.execCommand=function(){return window.__fail?false:real.apply(document,arguments);};
      });
      await p.route('**/open-accela',r=>r.abort('failed'));
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',body:historicXml}));   // gives a permit its Accela link
      await p.setViewportSize({width:1920,height:1080});
      await p.goto(origin+'/?window=app');await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const reset=fail=>p.evaluate(f=>{window.__clip='earlier text';window.__fail=f;},fail);
      const clip=()=>p.evaluate(()=>window.__clip);
      // Where everything beside the button is, to the pixel.
      const around=btn=>btn.evaluate(b=>Array.from((b.closest('#drawer')||b.closest('.rec')).querySelectorAll('*'))
        .filter(e=>e!==b&&!b.contains(e)&&!e.contains(b)&&e.offsetParent&&!e.closest('mark')).map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top)].join();}).join(' '));
      // Until the button says it could not copy (or stops saying it), or time is up.
      const becomes=(btn,failed,ms)=>btn.evaluate((b,[f,m])=>new Promise(r=>{const end=Date.now()+m,
        t=setInterval(()=>{if((b.textContent==='Could not copy')===f||Date.now()>end){clearInterval(t);r();}},20);}),[failed,ms]);
      const check=async(name,btn,want,said)=>{
        await btn.evaluate(b=>{b.style.transition='none';});
        const label=(await btn.textContent()).toUpperCase(),before=await around(btn);
        const named=name==='balance'?'Balance '+await btn.textContent():null;
        if(named)assert.equal(await btn.and(p.getByRole('button',{name:named,exact:true})).count(),1,'the balance button says what the amount is');
        await reset(false);await btn.click();
        await p.waitForFunction(()=>window.__clip!=='earlier text');
        assert.equal(await btn.textContent(),said,name);
        // A screen reader hears the message: no fixed name covers it.
        const heard=async text=>assert.equal(await btn.and(p.getByRole('button',{name:text,exact:true})).count(),1,name+' is announced as '+text);
        await heard(said);assert.equal(await clip(),want,name);
        // At once again, now with every way refused: the success look goes too.
        await reset(true);await btn.click();
        await becomes(btn,true,700);assert.equal(await btn.textContent(),'Could not copy',name);await heard('Could not copy');
        assert.equal(await clip(),'earlier text',name);
        assert.equal(await btn.evaluate(b=>b.classList.contains('copied')||b.style.color!==''),false,name+' does not look like a success');
        assert.equal(await around(btn),before,name+' moves nothing beside it');
        assert.equal(await btn.evaluate(b=>{const row=b.closest('.rec'),d=row&&row.querySelector('.rec-date'),r=b.getBoundingClientRect(),q=d&&d.getBoundingClientRect();
          return b.scrollWidth>b.clientWidth+1||!!(q&&q.width&&q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top);}),false,name+' is whole and leaves the date readable');
        return async()=>{await becomes(btn,false,6000);
          assert.equal((await btn.textContent()).toUpperCase(),label,name+' has its label back');
          assert.equal(await btn.evaluate(b=>b.style.margin),'',name);
          if(named)assert.equal(await btn.and(p.getByRole('button',{name:named,exact:true})).count(),1,name+' has its name back');};
      };
      const rec=p.locator('.rec[data-record-id="TEST-2026-0001"]'),done=[];
      const addr=rec.locator('.addr'),bal=rec.locator('.balance:visible');
      done.push(await check('address',addr,await addr.getAttribute('data-copy'),'Copied!'));
      done.push(await check('balance',bal,await bal.getAttribute('data-copy'),'Copied!'));
      await rec.locator('.cbtn').click();
      const phone=rec.locator('button.cp').first(),dial=await phone.getAttribute('data-dial');
      done.push(await check('phone',phone,dial,'Copied '+dial));
      for(const back of done.splice(0))await back();
      await p.keyboard.press('Escape');
      await rec.locator('.details-btn').click();
      const d=p.locator('#drawer'),da=d.locator('button.addr'),dp=d.locator('button.cp').first();
      done.push(await check('Copy Permit Number',d.locator('.pid-copy'),'TEST-2026-0001','Copied!'));
      done.push(await check('Copy Address',da,await da.getAttribute('data-copy'),'Copied!'));
      done.push(await check('phone in Full Details',dp,await dp.getAttribute('data-dial'),'Copied '+await dp.getAttribute('data-dial')));
      for(const back of done.splice(0))await back();
      await p.locator('#drawerClose').click();
      // Pressed on the message's edge while it is about to end: the label, which
      // is narrower, waits for the button to be let go, so the press counts.
      const wide=await bal.evaluate(b=>b.getBoundingClientRect().width);
      await reset(true);await bal.click();await becomes(bal,true,700);
      const box=await bal.boundingBox();assert.ok(box.width>wide+8,'the message is wider than the label');
      await p.waitForTimeout(3500);
      await p.mouse.move(box.x+2,box.y+box.height/2);await p.mouse.down();await p.waitForTimeout(1200);
      assert.equal(await bal.textContent(),'Could not copy','no change under the press');
      await reset(false);await p.mouse.up();
      await p.waitForFunction(()=>window.__clip!=='earlier text');assert.equal(await clip(),await bal.getAttribute('data-copy'));
      // The two buttons that answer in a line of their own.
      const link=p.locator('.rec[data-record-id="TEST-2026-0002"] a.pid'),href=await link.getAttribute('href');
      const line=(sel,re)=>p.waitForFunction(([s,r])=>new RegExp(r).test(document.querySelector(s).textContent),[sel,re.source]);
      await link.click();await p.locator('#accelaNotice').waitFor();
      await reset(false);await p.locator('#accelaCopyLink').click();await line('#accelaNoticeText',/^Record link copied/);
      assert.equal(await clip(),href);
      await reset(true);await p.locator('#accelaCopyLink').click();await line('#accelaNoticeText',/could not be copied/);
      await p.locator('#accelaDismiss').click();
      await p.locator('#workCenterBtn').click();await p.locator('[data-work-bucket=all]').click();
      const sum=p.locator('#workCenter [data-work-act=copy-summary]').first();
      await reset(false);await sum.click();await line('#workMessage',/summary copied/);
      assert.match(await clip(),/^Record: /);
      await reset(true);await sum.click();await line('#workMessage',/^Copy failed/);
      assert.equal(await clip(),'earlier text');
    });

    // TRIAL-78-O: Copy List clicked before the queue's rows arrive said
    // "Nothing to copy", which reads as an empty queue.
    await scenario("Copy List says Still loading until the view's own list arrives, and Nothing to copy only for an empty, failed or filtered one", async p=>{
      await p.addInitScript(()=>{window.__clip=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.__clip.push(await (await items[0].getType('text/plain')).text());}}});});
      const full=fs.readFileSync(path.join(root,'tests/fixtures/intake_report.xml'),'utf8');
      const none=full.replace(/<Details [^>]*\/>/g,'');
      let answer=full,release=null;
      const hold=()=>new Promise(r=>{release=r;});let gate=hold();
      await p.route('**/db/intake.xml',async r=>{await gate;
        return r.fulfill(answer?{contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'},body:answer}:{status:503,body:'synthetic outage'});});
      const btn=p.locator('#copyListBtn');
      const ready=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // Blanked first, so the last message (held for 4 s) is never read as the new one.
      const press=async want=>{await btn.evaluate(b=>{b.firstChild.data='\u2026';});
        await btn.click();await p.waitForFunction(()=>document.getElementById('copyListBtn').textContent!=='\u2026');
        assert.equal(await btn.textContent(),want);};
      const open=async()=>{await p.goto(origin);await count(p,4);await ready();
        await p.locator('input[name=rt][value=issue]').locator('..').click();
        await p.locator('#queueChips [data-queue-view=intake]').click();};
      // First open: loading, with and without words in the search; then the rows.
      await open();
      await press('Still loading');
      assert.equal(await p.evaluate(()=>window.__clip.length),0);
      release();await p.waitForFunction(()=>/^[1-9]/.test(document.getElementById('countbar').textContent));
      const n=Number(/^\d+/.exec(await p.locator('#countbar').textContent())[0]);assert.equal(n,1);
      await press('Copied 1 record');
      assert.equal((await p.evaluate(()=>window.__clip[0])).split('\r\n').length,n+1);
      await p.locator('#q').fill('no such words');await count(p,0);
      await press('Nothing to copy');
      // A refresh: rows on screen are copied, and a filtered list stays "Nothing to copy".
      gate=hold();await p.locator('#refreshBtn').click();
      await press('Nothing to copy');
      await p.locator('#q').fill('');await count(p,n);
      await press('Copied 1 record');
      release();await ready();
      // Failed, then really empty (also while the empty one is refreshed).
      answer='';gate=Promise.resolve();await open();
      await p.waitForFunction(()=>/Online Intake report could not be loaded/.test(document.getElementById('sourceBanner').textContent));
      await press('Nothing to copy');
      answer=none;await open();
      await p.waitForFunction(()=>!/until the Online Intake/.test(document.getElementById('emptyStateText').textContent));await ready();
      await press('Nothing to copy');
      gate=hold();await p.locator('#refreshBtn').click();
      await press('Nothing to copy');
      release();
    });

    // TRIAL-78-O: some lists need a second source to know their rows: the
    // inspection summary for three Issued Permits queues, the task list for
    // the letters in Sign/Letter. Contacts only add details and never count.
    await scenario("Copy List says Still loading while any source that decides the rows is loading, never for contacts or after a failure", async p=>{
      await p.addInitScript(()=>{window.__clip=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        write:async items=>{window.__clip.push(await (await items[0].getType('text/plain')).text());}}});});
      const daysAgo=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
      const db=(ns,el,rows)=>({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'},
        body:'<Report xmlns="'+ns+'" Name="'+ns+'" DashboardSource="database"><'+el+'><Details_Collection>'+rows+'</Details_Collection></'+el+'></Report>'});
      const never=new Promise(()=>{});
      let gate,release,summary;const hold=()=>{gate=new Promise(r=>{release=r;});};
      let down=false;
      await p.route('**/db/issued.xml',r=>r.fulfill(down?{status:503,body:'synthetic outage'}:db('DashboardIssuedPermits','Issued','<Details RecordID="ISD-2099-0001" IssuedDate="'+daysAgo(120)+'" RecordGroup="Permitting" RecordType="Building" Status="Issued" />')));
      await p.route('**/db/issued_contacts.xml',()=>never);
      await p.route('**/db/issued_inspections.xml',async r=>{await gate;await r.fulfill(summary?db('DashboardIssuedInspections','Inspections',summary):{status:503,body:'synthetic outage'});});
      const btn=p.locator('#copyListBtn');
      const press=async want=>{await btn.evaluate(b=>{b.firstChild.data='\u2026';});
        await btn.click();await p.waitForFunction(()=>document.getElementById('copyListBtn').textContent!=='\u2026');
        assert.equal(await btn.textContent(),want);};
      const queue=v=>p.locator('#queueChips [data-queue-view='+v+']').click();
      const open=async(n=1)=>{hold();await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
        await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,n);};
      await open();
      await press('Copied 1 permit');                     // the whole list needs no summary
      for(const v of ['needinsp','nextinsp','failinsp']){await queue(v);await count(p,0);await press('Still loading');}
      // Picked by the issue date alone: really empty, whatever still loads.
      await queue('expiring');await count(p,0);await press('Nothing to copy');
      // The list itself failed: nothing can be listed, whatever its summary brings.
      down=true;await open(0);
      for(const v of ['needinsp','failinsp']){await queue(v);await count(p,0);
        await p.waitForFunction(()=>/could not be loaded/.test(document.getElementById('sourceBanner').textContent));await press('Nothing to copy');}
      down=false;release();await open();
      // The list fails with its earlier copy kept, after a summary that failed:
      // that copy and the summary still coming can list the permit.
      await queue('needinsp');release();
      await p.waitForFunction(()=>/Issued Permit Inspections could not be loaded/.test(document.getElementById('viewIncomplete').textContent));
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      down=true;hold();summary='<Details RecordID="ISD-2099-0001" InspectionsDone="0" InspectionsPending="0" />';
      const failed=p.waitForResponse(r=>/\/db\/issued\.xml/.test(r.url())&&r.status()===503);
      await p.locator('#refreshBtn').click();await failed;await p.waitForTimeout(500);await count(p,0);
      await press('Still loading');
      release();await count(p,1);await press('Copied 1 permit');
      down=false;summary='';await open();
      // The summary fails; the contacts are still on their way.
      await queue('needinsp');release();
      await p.waitForFunction(()=>/Issued Permit Inspections could not be loaded/.test(document.getElementById('viewIncomplete').textContent));
      await press('Nothing to copy');
      summary='<Details RecordID="ISD-2099-0001" InspectionsDone="0" InspectionsPending="0" />';
      await open();await queue('needinsp');await press('Still loading');
      release();await count(p,1);await press('Copied 1 permit');
      await queue('failinsp');await count(p,0);await press('Nothing to copy');
      // Sign/Letter with no sign in the report: its letters come from the tasks.
      let answer;const tasks=new Promise(r=>{answer=r;});
      await p.route('**/db/tasks.xml',async r=>{await tasks;await r.fulfill({status:503,body:'synthetic outage'});});
      // With a sign on the list, a search that finds none is an answer, not a wait.
      let signs=true;
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:signs?xml:xml.replace(/<Details RECORD_ID="ZON-TEST-0005"[^>]*\/>/,'')}));
      const sign=async()=>{await p.goto(origin);await p.waitForFunction(()=>/[1-9]/.test(document.getElementById('countbar').textContent));
        await p.locator('input[name=rt][value=sign]').locator('..').click();};
      await sign();await count(p,1);await p.locator('#q').fill('no such words');await count(p,0);
      await press('Nothing to copy');
      signs=false;await sign();await p.locator('#q').fill('');await count(p,0);
      await press('Still loading');
      answer();await p.waitForFunction(()=>/Assignments report is unavailable/.test(document.getElementById('sourceBanner').textContent));
      await press('Nothing to copy');
    });

    // DV5: the review-view decision cases (tools/make_review_cases.py) in a
    // browser on the cases' fixed clock (18 March 2099): the main report,
    // Historic and the live task list as the server answers them; each view
    // lists exactly its hand-written records, and a reassigned review names
    // its current assignee where the report alone names the last actor.
    await scenario("DV5: Building Code, Zoning, Sign/Letter and Historic list exactly their hand-written records with current assignees",async p=>{
      const rvFix=n=>fs.readFileSync(path.join(root,'tests','fixtures',n),'utf8');
      const doc=JSON.parse(rvFix('review_cases.json'));
      const live={'X-Dashboard-Freshness':'live'};
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:rvFix('review_cases_main.xml')}));
      await p.route('**/historic.xml',r=>r.fulfill({contentType:'application/xml',headers:live,body:rvFix('review_cases_historic.xml')}));
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',headers:live,body:rvFix('review_cases_tasks.xml')}));
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const shown=async()=>(await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.dataset.recordId))).sort();
      for(const v of ['plan','zon','sign','hist']){
        const want=doc.cases.filter(c=>c.expect.views.includes(v)).map(c=>c.record).sort();
        await p.locator('input[name=rt][value='+v+']').locator('..').click();await count(p,want.length);
        assert.deepEqual(await shown(),want,'view '+v);
      }
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      const rec=id=>p.locator('.rec[data-record-id="'+doc.cases.find(c=>c.id===id).record+'"]');
      // A02: reassigned at 14:00; the 08:00 assignee is not the owner.
      assert.match(await rec('A02').innerText(),/Assigned To:?\s*Sam Test/);
      // S02: no live task: the report's last actor, said as such.
      assert.match(await rec('S02').innerText(),/Last Action By:?\s*Pat Example/);
      // A05: Building Code approved; the open Zoning and Landmark tasks do
      // not put it back on the Needs Review card.
      await p.locator('.card[data-cat="Needs Review"]').click();
      const needs=doc.cases.filter(c=>c.expect.views.includes('plan')&&c.expect.plan&&c.expect.plan[0]==='Needs Review').map(c=>c.record).sort();
      await count(p,needs.length);
      assert.deepEqual(await shown(),needs);
      assert.equal(await rec('A05').evaluate(e=>e.classList.contains('hidden')),true);
    });

    // 7.39: "All Views" search. Off by default and never saved; lists each
    // matching record with exactly the views whose own list shows it; opens
    // one; names the views it could not search and loads them only on a click.
    await scenario("all views search: opt-in, honest about each view, opens the record", async p=>{
      const day=new Date().toISOString().slice(0,10);
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',body:'<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        '<Details RecordID="ISD-2099-7390" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued" AssignedStaff="Example Alpha"/></Details_Collection></Issued></Report>'}));
      const asked=[];p.on('request',r=>{const u=new URL(r.url());if(/\.xml$/.test(u.pathname))asked.push(u.pathname);});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#qAll').isChecked(),false,'off when the page opens');
      assert.equal(await p.locator('#searchAll').isHidden(),true);
      await p.locator('#q').fill('test-2026');
      await p.waitForFunction(()=>document.getElementById('q').value==='test-2026');
      assert.equal(await p.locator('#searchAll').isHidden(),true,'the ordinary search does not open the panel');
      const before=asked.length;
      await p.locator('#qAll').check();
      await p.locator('#searchAll .sa-summary').waitFor();
      const listed=await p.$$eval('#searchAll tbody tr',rs=>rs.map(r=>({id:r.getAttribute('data-record-id'),
        views:[...r.querySelectorAll('.sa-open')].map(b=>b.getAttribute('data-view'))})));
      assert.ok(listed.length>=2,'several fixture records match: '+JSON.stringify(listed));
      assert.match(await p.locator('#searchAll .sa-missing').innerText(),/Not searched: .*not loaded/);
      assert.equal(asked.length,before,'ticking the box loads nothing');
      // Parity: every view of the page's tabs, for every listed record, either
      // shows the record with the same words or is not listed for it.
      for(const v of [...new Set(listed.flatMap(x=>x.views))]){
        await p.locator('#qAll').check();await p.locator('#searchAll .sa-summary').waitFor();
        await p.locator('#searchAll .sa-open[data-view="'+v+'"]').first().click();
        assert.equal(await p.locator('#qAll').isChecked(),false,'opening a view turns the box off');
        assert.equal(await p.locator('input[name=rt][value="'+v+'"]').isChecked()||await p.locator('#queuePreset').inputValue()==='view:'+v,true,'opened '+v);
        assert.equal(await p.locator('#q').inputValue(),'test-2026','the words stay');
        const shown=await p.$$eval('.rec:not(.hidden)',rs=>rs.map(r=>r.getAttribute('data-record-id')));
        for(const x of listed){
          assert.equal(shown.includes(x.id),x.views.includes(v),x.id+' in '+v+': panel '+x.views.join(',')+' list '+shown.join(','));
        }
      }
      // Opening focuses the record.
      await p.locator('#qAll').check();await p.locator('#searchAll .sa-summary').waitFor();
      const first=listed[0];
      await p.locator('#searchAll .sa-open[data-record-id="'+first.id+'"][data-view="'+first.views[0]+'"]').click();
      await p.waitForFunction(id=>{const r=document.activeElement&&document.activeElement.closest('.rec');return r&&r.getAttribute('data-record-id')===id;},first.id);
      // A word no record has.
      await p.locator('#qAll').check();
      await p.locator('#q').fill('zzzz-nothing');
      await p.waitForFunction(()=>/No loaded record/.test(document.getElementById('searchAll').innerText));
      // Load and search the rest: only now are the other reports asked for.
      await p.locator('#q').fill('2099');
      await p.locator('#searchAll .sa-summary').waitFor();
      const n0=asked.length;
      await p.locator('#searchAllLoad').click();
      // A record view's record is found from a review view: the page draws
      // one family of views at a time, and the search reads the records.
      await p.locator('#searchAll tr[data-record-id="ISD-2099-7390"] .sa-open[data-view="issued"]').waitFor({timeout:20000});
      await p.waitForFunction(()=>!/\(loading\)/.test(document.getElementById('searchAll').innerText),null,{timeout:20000});
      assert.ok(asked.includes('/db/issued.xml'),'the Load button asks for the views not loaded');
      // The smoke server has no other database views: those say so, and can be asked for again.
      assert.match(await p.locator('#searchAll .sa-missing').innerText(),/could not be loaded/);
      assert.doesNotMatch(await p.locator('#searchAll .sa-missing').innerText(),/Issued Permits/);
      await p.locator('#searchAll .sa-open[data-view="issued"][data-record-id="ISD-2099-7390"]').click();
      await p.waitForFunction(()=>{const r=document.activeElement&&document.activeElement.closest('.rec');return r&&r.getAttribute('data-record-id')==='ISD-2099-7390';});
      assert.equal(await p.locator('input[name=rt][value=issued]').isChecked(),true);
      await p.locator('#qAll').check();await p.locator('#searchAll .sa-summary').waitFor();
      // Print leaves it out; a phone does not scroll sideways.
      await p.emulateMedia({media:'print'});
      assert.equal(await p.locator('#searchAll').isVisible(),false,'not printed');
      await p.emulateMedia({media:'screen'});
      await p.setViewportSize({width:390,height:800});
      await noSidewaysScroll(p,'all views panel');
      await p.setViewportSize({width:1280,height:900});
      // Not saved, and Reset clears it.
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await p.locator('#q').fill('');
      await p.locator('#saveFiltersBtn').click();
      await p.reload();await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#qAll').isChecked(),false,'never restored on a reload');
      await p.locator('#qAll').check();
      await p.locator('#clear').click();
      assert.equal(await p.locator('#qAll').isChecked(),false,'Reset clears it');
      assert.equal(await p.locator('#searchAll').isHidden(),true);
    });
};
