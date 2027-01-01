// Browser scenarios: Site Plan Review (Land Use report).
// Run just these with: node tools/browser_smoke.cjs landuse
"use strict";
const {catchDrafts, captureMail, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll, watchPermitLinks, usePermitLink, settled, VIEW_REPORTS} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("displayed search phrases and closed Land Use counts agree with visible work",async p=>{
      await p.route('**/landuse.xml',r=>r.fulfill({body:'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks"><Details RecordId="LNDUSE-2026-88881" RecordStatus="Closed" Task="Closed Type" AssignedTo="Closed Planner" TaskStatus="In Review" IsActive="Y" IsComplete="N"/><Details RecordId="LNDUSE-2026-88882" RecordStatus="Open" Task="Open Type" AssignedTo="Open Planner" TaskStatus="Plans Not Received" IsActive="Y" IsComplete="N"/></Report>',contentType:'application/xml'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#q').fill('Revisions Needed');await count(p,1);await p.locator('#q').fill('Waiting To Be Assigned');assert.ok(await p.locator('.rec:not(.hidden)').count()>0);
      await p.locator('#q').fill('');await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('#countbar').innerText(),'1 of 1 records shown');assert.doesNotMatch(await p.locator('#landTaskType').innerText(),/Closed Type/);
      await p.locator('#metricsBtn').click();assert.doesNotMatch(await p.locator('#metricsPanel').innerText(),/Closed Planner/);
      await openSupport(p);await p.locator('#manualLoadBtn').click();assert.match(await p.locator('#openLandUseReportLink').getAttribute('href'),/Land/);
    });

    await scenario("large reports keep late search matches, old Land Use readiness and full print content",async p=>{
      const data=require('../performance_audit.cjs').synthetic(1200);
      await p.route('**/ssrs.xml',r=>r.fulfill({body:data.main,contentType:'application/xml'}));await p.route('**/landuse.xml',r=>r.fulfill({body:data.land,contentType:'application/xml'}));
      // Site Plan's report loads when its section opens (5.71), so the 1,000-record
      // threshold is reached with both reports after the switch below.
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#q').fill('TEST-2026-1199');await count(p,1);assert.match(await p.locator('#countbar').innerText(),/1 of 800/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();assert.match(await p.locator('#drawerTitle').innerText(),/1199/);await p.locator('#drawerClose').click();
      await p.locator('input[name=section][value=lu]').locator('..').click();await p.locator('#showLandReady').click();await count(p,400);
      assert.equal(await p.locator('#list').evaluate(el=>el.classList.contains('large-report')),true);
      await p.emulateMedia({media:'print'});assert.equal(await p.locator('.rec:not(.hidden)').first().evaluate(el=>getComputedStyle(el).contentVisibility),'visible');await p.emulateMedia({media:'screen'});
    });

    await scenario("Land Use Review: its own section, records with their tasks, filters, email and details", async p => {
      await captureMail(p);
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.route("**/landuse.xml", route => route.fulfill({contentType:"application/xml",body:landUseXml}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // Opens on Building Code Review, which shows only its own reports.
      assert.deepEqual(await p.locator('#sectionSwitch .section-opt span').allInnerTexts(), ["Action Center", "Building Code Review", "Site Plan Review"]);
      assert.equal(await p.locator('input[name=section][value=bcr]').isChecked(), true);
      assert.deepEqual(await p.locator('.src-badge').evaluateAll(els => els.map(e => e.dataset.report)), ["main", "historic", "issuance", "tasks"]);
      assert.match(await p.locator('.src-badge[data-report=tasks]').innerText(), /Assignments/);
      await openFilters(p);
      assert.equal(await p.locator('#reviewerList .revpill:not(.hidden)', {hasText: 'Lee Planner'}).count(), 0);
      // Land Use Review: no view buttons (one view), its records and badge.
      await p.locator('input[name=section][value=lu]').locator('..').click();
      await count(p, 4);
      assert.equal(await p.locator('#reviewTypes').isVisible(), false);
      assert.equal(await p.locator('#countbar').innerText(), "4 of 4 records shown");
      // The header has no total of its own (7.59), and the building report's
      // data notes (its skipped row) are not Land Use's.
      assert.doesNotMatch(await p.locator('#genTimeMeta').innerText(), /\d records?\b/);
      assert.equal(await p.locator('#dataHealthBox').isVisible(), false);
      assert.deepEqual(await p.locator('.src-badge').evaluateAll(els => els.map(e => e.dataset.report)), ["landuse", "siteApprovals"]);
      assert.equal(await p.locator('.src-badge[data-report=landuse]').getAttribute('data-state'), 'current');
      // One row per record with each open task: who has it, its department, its status.
      const cu = p.locator('.rec[data-record-id="LNDUSE-2026-90001"]');
      // 6.21: the row shows the main task only; all four stay in the row's
      // model (search, filters) and Full Details.
      assert.equal(await cu.locator('.track:visible').count(), 1);
      // SP1 (7.20): only the lead task is drawn; the other three are drawn
      // when a filter or search first shows them.
      assert.equal(await cu.locator('.track').count(), 1);
      assert.equal(await cu.locator('.tasks-toggle').count(), 0);
      const cuText = await cu.textContent();
      assert.match(cuText, /101 EXAMPLE ST/);
      // 6.15: the person's name only on the line; the department is in its hover text.
      assert.match(cuText, /Lee Planner/); assert.doesNotMatch(cuText, /Lee Planner \u00b7 Planning/);
      assert.match(await cu.locator('.track.on-line .trk-who').getAttribute('title'), /Lee Planner \(Planning\)/);
      assert.equal(await cu.locator('.lead-tag').count(), 0);
      assert.equal(await cu.locator('.rec-date').innerText(), '11/04/2026');
      assert.equal(await cu.locator('.rec-date').getAttribute('title'), 'Since status 11/04/2026');
      assert.equal(await p.locator('.rec[data-record-id="LNDMAP-2026-90002"] .rec-date').getAttribute('title'), 'Since opened 11/16/2026');
      // No time limits yet: ages are shown, never flagged.
      assert.equal(await p.locator('.rec.age-warn:not(.hidden), .rec.age-alert:not(.hidden)').count(), 0);
      const chips = await p.locator('.rec:not(.hidden) .age').allInnerTexts();
      assert.ok(chips.every(t => !/Overdue|Due Soon/.test(t)), chips.join("|"));
      assert.match(await p.locator('.rec:not(.hidden) .age').first().getAttribute('title'), /No time limit is set for Site Plan tasks yet/);
      // Status cards: no "Permit Ready To Issue"; finished tasks are "Complete".
      assert.equal(await p.locator('.card[data-cat="Permit Ready To Issue"]').isVisible(), false);
      assert.match(await p.locator('.card[data-cat="Approved \u2013 Awaiting Other Review"]').innerText(), /Has Completed Tasks/);
      // Reviewer list is Land Use's own; the group filter is by department.
      const revs = await p.locator('#reviewerList .revpill:not(.hidden)').allInnerTexts();
      assert.ok(revs.includes("Lee Planner") && revs.includes("Kim Reviewer") && !revs.includes("Pat Reviewer"), revs.join("|"));
      assert.equal(await p.locator('#histGroupLabel').innerText(), "Department");
      const depts = await p.locator('#histGroupList .revpill:not(.hidden)').allInnerTexts();
      assert.deepEqual(depts, ["City Engineering", "Fire Department", "Planning"]);
      await p.locator('#histGroupList .revpill:not(.hidden)', {hasText: 'Fire Department'}).click();
      await count(p, 1);
      assert.match(await p.locator('#activeFilterChips').innerText(), /Department: Fire Department/);
      // SP1: the filter draws the task it matched, in the record's own row.
      assert.match(await cu.locator('.track:visible').allInnerTexts().then(t => t.join("|")), /Fire Department/);
      const fire = cu.locator('.track[data-task-id="lu3"]');
      assert.equal(await fire.isVisible(), true);
      assert.match(await fire.innerText(), /Fire Department \(LM Agency Verification\)[\s\S]*Additional Info Required/);
      assert.equal(await cu.locator('.track').count(), 2);       // only the match was drawn
      await p.locator('#clearFilters').click(); await count(p, 4);
      // Cleared: the drawn task folds away and the lead is back on the line.
      assert.equal(await fire.isVisible(), false);
      assert.equal(await cu.locator('.track.on-line').getAttribute('data-task-id'), 'lu0');
      // Department and reviewer must hold for the same task.
      await p.locator('#histGroupList .revpill:not(.hidden)', {hasText: 'Planning'}).click();
      await p.locator('#reviewerList .revpill:not(.hidden)', {hasText: 'Finn Fire'}).click();
      await count(p, 0);
      await p.locator('#clearFilters').click(); await count(p, 4);
      await p.selectOption('#queuePreset', 'applicant'); await count(p, 1);
      await p.selectOption('#queuePreset', 'unassigned'); await count(p, 1);
      // Reset stays in Land Use Review.
      await p.locator('#clear').click(); await count(p, 4);
      assert.equal(await p.locator('input[name=section][value=lu]').isChecked(), true);
      // Contact panel: applicant and responsible party; a blank email draft.
      const map = p.locator('.rec[data-record-id="LNDMAP-2026-90002"]');
      await map.locator('.cbtn').click();
      assert.match(await map.locator('.cpanel').innerText(), /Applicant[\s\S]*Sam Sample/i);
      assert.equal(await map.locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');
      assert.deepEqual((await map.locator('.tmpl-opt:visible').allInnerTexts()).map(t => t.trim()), ["Blank Email"]);
      const drafts = await catchDrafts(p);
      await map.locator('.pick').first().check();
      await map.locator('.emailsel').click();
      await p.waitForFunction(() => /Permit-draft/.test((document.querySelector('.email-note') || {}).textContent));
      assert.deepEqual(drafts.map(d => d[1].to), [['sam@example.com']]);
      assert.match(drafts[0][1].subject, /^LNDMAP-2026-90002 - 202 SAMPLE AVE, #3/);
      await p.keyboard.press('Escape');
      // Full Details: the record's facts and every task.
      await (await openDetails(cu)).click();
      const details = await p.locator('#drawerBody').innerText();
      assert.match(details, /Opened\s+11\/02\/2026/);
      assert.match(details, /Record Type\s+Conditional Use/);
      assert.equal(await p.locator('#drawer tr[data-track]').count(), 4);
      await p.keyboard.press('Escape');
      // Back to Building Code Review: its own list, reviewers and reports.
      await p.locator('input[name=section][value=bcr]').locator('..').click();
      await count(p, 4);
      assert.equal(await p.locator('#reviewTypes').isVisible(), true);
      assert.equal(await p.locator('#reviewerList .revpill:not(.hidden)', {hasText: 'Lee Planner'}).count(), 0);
      assert.match(await p.locator('#dataHealthSummary').textContent(), /1 row skipped/);
      assert.doesNotMatch(await p.locator('#genTimeMeta').innerText(), /records/);
    });

    await scenario("Land Use Review: an unpublished report touches nothing else, and an export can be loaded", async p => {
      // (the default route answers 404 for /landuse.xml)
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      assert.equal(await p.locator('.src-badge[data-report=landuse]').count(), 0);
      // Not asked for until its section opens (5.71), so nothing to warn about yet.
      assert.equal(await p.locator('input[name=section][value=lu]').locator('..').evaluate(el => el.classList.contains('src-warn')), false);
      await p.locator('input[name=section][value=lu]').locator('..').click();
      await count(p, 0);
      await p.waitForFunction(() => /could not be loaded/.test(document.getElementById('sourceBanner').innerText));
      assert.match(await p.locator('#sourceBanner').innerText(), /Site Plan report could not be loaded \(HTTP 404\)/);
      assert.match(await p.locator('#emptyStateText').innerText(), /no records until the Site Plan report loads|no permits until the Site Plan report loads/);
      await p.locator('#fileInput').setInputFiles({name:'land use.xml',mimeType:'application/xml',buffer:Buffer.from(landUseXml)});
      await count(p, 4);
      assert.equal(await p.locator('.src-badge[data-report=landuse]').getAttribute('data-state'), 'file');
      await p.locator('input[name=section][value=bcr]').locator('..').click();
      await count(p, 4);
    });

    await scenario("Land Use Review: data read straight from the database says so on its badge", async p => {
      const fromDb = landUseXml.replace('Name="Land Use Active Workflow Tasks"', 'Name="Land Use Active Workflow Tasks" DashboardSource="database"');
      await p.route("**/landuse.xml", route => route.fulfill({contentType:"application/xml",body:fromDb}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=section][value=lu]').locator('..').click(); await count(p, 4);
      const badge = p.locator('.src-badge[data-report=landuse]');
      assert.equal(await badge.getAttribute('data-state'), 'current');
      assert.match(await badge.innerText(), /database/);
      assert.match(await badge.getAttribute('title'), /read straight from the database/);
      assert.doesNotMatch(await badge.getAttribute('title'), /not published/);
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
    });

    await scenario("Land Use Review: saved filters reopen in Land Use Review", async p => {
      await p.route("**/landuse.xml", route => route.fulfill({contentType:"application/xml",body:landUseXml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=section][value=lu]').locator('..').click(); await count(p, 4);
      await p.selectOption('#queuePreset', 'applicant'); await count(p, 1);
      await p.locator('#saveFiltersBtn').click();
      await p.reload(); await count(p, 1);
      assert.equal(await p.locator('input[name=section][value=lu]').isChecked(), true);
      assert.equal(await p.locator('#queuePreset').inputValue(), 'applicant');
    });

    await scenario("Land Use source may finish after the normal report deadline without blocking Building", async p => {
      const html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8')
        .replace('REPORT_TIMEOUT_MS: 160000','REPORT_TIMEOUT_MS: 500')
        .replace('LAND_USE_REPORT_TIMEOUT_MS: 310000','LAND_USE_REPORT_TIMEOUT_MS: 2500');
      await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:html}));
      await p.route('**/landuse.xml',async r=>{
        await new Promise(resolve=>setTimeout(resolve,900));
        await r.fulfill({contentType:'application/xml',body:landUseXml});
      });
      await p.goto(origin);await count(p,4);
      assert.equal(await p.locator('#statusOverlay').isVisible(),false);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,4);
      assert.equal(await p.locator('.src-badge[data-report=landuse]').getAttribute('data-state'),'current');
    });

    await scenario("Land Use latest same-day incomplete task remains in the applicant queue", async p => {
      const rows='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+
        '<Details RecordId="LNDUSE-2026-99998" Task="Planning Review" TaskStatus="In Review" AssignedTo="Earlier Reviewer" DateStatus="2026-11-25T09:00:00" IsComplete="N"/>'+
        '<Details RecordId="LNDUSE-2026-99998" Task="Planning Review" TaskStatus="Incomplete" AssignedTo="Latest Reviewer" DateStatus="2026-11-25T15:00:00" IsComplete="N"/></Report>';
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:rows}));
      await p.goto(origin);await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('.card[data-cat="Revisions Needed"] .card-n').innerText(),'1');
      assert.equal(await p.locator('.card[data-cat^="Approved"] .card-n').innerText(),'0');
      await p.locator('#queuePreset').selectOption('applicant');await count(p,1);
      assert.match(await p.locator('.rec:not(.hidden)').innerText(),/Latest Reviewer/);
      assert.doesNotMatch(await p.locator('.rec:not(.hidden)').innerText(),/Earlier Reviewer/);
    });

    await scenario("multi-task records show the main task, keep matching tasks visible and find long comments", async p => {
      const comment='Review the access route and proposed site layout. '.repeat(5)+'Unique turnaround requirement.';
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml.replace('Show fire lane on site plan.',comment)}));
      await p.goto(origin);await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,4);
      const cu=p.locator('.rec[data-record-id="LNDUSE-2026-90001"]');
      assert.match(await p.locator('#statusCountScope').textContent(),/record can appear in multiple statuses/);
      assert.equal(await p.locator('#statusCountScope').evaluate(e=>e.getBoundingClientRect().width<=1),true);   // 6.21: screen readers only
      assert.match(await p.locator('.card[data-cat^="Approved"] .card-l').innerText(),/Has Completed Tasks/);
      // 6.21: one line (the main task), no task summary or disclosure.
      assert.equal(await cu.locator('.track:visible').count(),1);
      assert.equal(await cu.locator('.task-summary, .tasks-toggle').count(),0);
      await p.locator('#queuePreset').selectOption('applicant');await count(p,1);
      assert.equal(await cu.locator('.track:visible').count(),1);
      assert.match(await cu.locator('.track:visible').innerText(),/Fire Department/);
      assert.equal(await cu.locator('.track:visible').evaluate(el=>el.classList.contains('is-filter-match')),true);
      assert.equal(await cu.locator('.task-comments').evaluate(el=>el.open),false);
      await p.locator('#q').fill('Unique turnaround requirement');
      await p.waitForFunction(()=>document.querySelector('.task-comments').open);
      assert.ok(await cu.locator('.task-comments mark:visible').count()>0);
      await p.locator('#q').fill('');
      await p.waitForFunction(()=>!document.querySelector('.task-comments').open);
      assert.equal(await cu.locator('.track:visible').count(),1);
      assert.equal(await cu.locator('.track.is-filter-match:visible').count(),1);
      await (await openDetails(cu)).click();
      assert.equal(await p.locator('#drawer tr[data-track]').count(),4);
      assert.match(await p.locator('#drawerBody').innerText(),/Unique turnaround requirement/);
    });

    await scenario("Land Use task type and assigned staff match the same open task and persist", async p => {
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      await p.goto(origin);await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,4);
      await p.locator('#landTaskType').selectOption('Fire Department');await count(p,1);
      await openFilters(p);
      assert.equal(await p.locator('#reviewerListLabel').innerText(),'Assigned Staff (Open Tasks)');
      await p.locator('.f-rev[value="Lee Planner"]').locator('..').click();await count(p,0);
      await p.locator('.f-rev[value="Lee Planner"]').locator('..').click();
      await p.locator('.f-rev[value="Finn Fire"]').locator('..').click();await count(p,1);
      assert.match(await p.locator('.rec:not(.hidden) .track:visible').innerText(),/Fire Department/);
      assert.match(await p.locator('#activeFilterChips').innerText(),/Open Task: Fire Department[\s\S]*|Assigned Staff: Finn Fire/);
      await p.locator('#saveFiltersBtn').click();await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,1);
      assert.equal(await p.locator('input[name=section][value=lu]').isChecked(),true);
      assert.equal(await p.locator('#landTaskType').inputValue(),'Fire Department');
      assert.equal(await p.locator('.f-rev[value="Finn Fire"]').isChecked(),true);
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,1);
      assert.equal(await p.locator('#landTaskType').inputValue(),'Fire Department');
      await p.locator('input[name=section][value=bcr]').locator('..').click();await count(p,4);
      assert.equal(await p.locator('#landTaskTypeLabel').isVisible(),false);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('#landTaskType').inputValue(),'Fire Department');
      await p.locator('.fchip[data-kind=tasktype]').click();await count(p,1);
      assert.equal(await p.locator('#landTaskType').inputValue(),'');
      await p.locator('#clearFilters').click();await count(p,4);
      assert.equal(await p.locator('#landTaskType option[value="Traffic Engineering"]').count(),0); // completed only
    });

    await scenario("Site Plan LM parent filter includes open assigned subtasks with honest counts and saved state", async p => {
      const parent='LM Agency Verification';
      const id=n=>'LNDUSE-2099-9900'+n;
      const row=(n,task,link,staff,active='Y',complete='N',dept='Fire',status='Received')=>
        '<Details RecordId="'+id(n)+'" RecordStatus="'+status+'" Task="'+task+'" ParentTask="'+link+'" AssignedTo="'+staff+
        '" AssignedDept="'+dept+'" TaskStatus="In Review" IsActive="'+active+'"'+(complete===null?'':' IsComplete="'+complete+'"')+'/>';
      const body='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+
        row(1,parent,'','','Y','N','Planning')+row(1,'Fire Review',parent,'Finn Example')+
        row(1,'Traffic Review',parent,'Terry Example','Y','N','Traffic')+row(1,'Zoning Review','','Zoe Example','Y','N','Planning')+
        row(2,parent,'','','Y','N','Planning')+row(2,'Fire Review',parent,'Finn Example','Y','Y')+
        row(3,parent,'','','Y','N','Planning')+row(3,'Fire Review',parent,'Finn Example','N','N')+
        row(4,parent,'','','Y','N','Planning')+row(4,'Fire Review',parent,'Finn Example','Y',null)+
        row(5,'Fire Review',parent,'Finn Example')+
        row(6,parent,'','','N','N','Planning')+row(6,'Fire Review',parent,'Finn Example')+
        row(7,parent,'','Pat Parent','Y','N','Planning')+row(7,'Fire Review',parent,'Finn Example')+
        row(8,'Fire Review',parent,'Finn Example','Y','N','Fire','Closed')+'</Report>';
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,7);
      const option=p.locator('#landTaskType option').filter({hasText:parent});
      assert.match(await option.innerText(),/7 open; includes subtasks/,'each parent group counts records once, including child-only and inactive-parent records');
      await p.locator('#landTaskType').selectOption(parent);await count(p,7);
      assert.match(await p.locator('#landTaskHint').innerText(),/Includes open subtasks/);
      await openFilters(p);
      const staff=name=>p.locator('.f-rev[value="'+name+'"]').locator('..');
      await staff('Finn Example').click();await count(p,4);
      assert.deepEqual(await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.getAttribute('data-record-id')).sort()),[1,5,6,7].map(id));
      assert.equal(await p.locator('.rec:not(.hidden) .track:visible').count(),4);
      for(const text of await p.locator('.rec:not(.hidden) .track:visible').allInnerTexts()) assert.match(text,/Fire Review[\s\S]*Finn Example/);
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Planning"]').locator('..').click();await count(p,0);
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Planning"]').locator('..').click();await count(p,4);
      await staff('Finn Example').click();await staff('Zoe Example').click();await count(p,0);
      await staff('Zoe Example').click();await staff('Pat Parent').click();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),id(7));
      await staff('Pat Parent').click();await staff('Finn Example').click();await count(p,4);
      await p.locator('#saveFiltersBtn').click();await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,4);
      assert.equal(await p.locator('#landTaskType').inputValue(),parent);
      assert.equal(await p.locator('.f-rev[value="Finn Example"]').isChecked(),true);
      await p.locator('#clearFilters').click();await p.locator('#queuePreset').selectOption('ready');await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),id(2),'strict readiness still requires all children explicitly complete');
      await openFilters(p);await staff('Finn Example').click();await count(p,0,'completed child assignees do not become ready-parent assignees');
    });

    await scenario("Site Plan date and copy follow the filtered child and saved filters survive its completion", async p => {
      let finished=false;
      const report=()=>'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks" DashboardSource="database">'+
        '<Details RecordId="LNDUSE-2026-88021" Task="LM Agency Verification" DateStatus="2026-10-01" IsActive="Y" IsComplete="N" AssignedTo="Parent Planner" TaskStatus="In Review"/>'+
        '<Details RecordId="LNDUSE-2026-88021" Task="Fire Review" ParentTask="LM Agency Verification" DateStatus="2026-11-18" AssignedTo="Fire Reviewer" AssignedDept="Fire" '+
        (finished?'IsActive="N" IsComplete="Y" TaskStatus="Approved"':'IsActive="Y" IsComplete="N" TaskStatus="In Review"')+'/>'+
        '<Details RecordId="LNDUSE-2026-88022" Task="Fire Review" IsActive="Y" IsComplete="N" AssignedTo="Another Reviewer" AssignedDept="Safety" TaskStatus="In Review"/></Report>';
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:report()}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,2);await openFilters(p);
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Fire"]').locator('..').click();
      await count(p,1);
      assert.match(await p.locator('.rec:not(.hidden) .rec-date').innerText(),/11\/18\/2026/);
      // Hide the selected child, remove its filter while hidden, then
      // reveal the parent. Its date and age must not keep the child's clock.
      await p.locator('#q').fill('absent task');await count(p,0);
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Fire"]').locator('..').click();
      await p.locator('#q').fill('');await count(p,2);
      const parentRow=p.locator('.rec[data-record-id="LNDUSE-2026-88021"]');
      assert.equal(await parentRow.locator('.rec-date').innerText(),'10/01/2026');
      assert.match(await parentRow.locator('.track.on-line').innerText(),/Parent Planner/);
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Fire"]').locator('..').click();
      await count(p,1);
      await p.locator('.f-rev[value="Fire Reviewer"]').locator('..').click();
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      assert.match(await p.evaluate(()=>window.__clip),/Fire Reviewer.*11\/18\/2026/);
      await p.locator('#saveFiltersBtn').click();
      finished=true;
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,0);
      assert.match(await p.locator('#landAdvanceTitle').innerText(),/^1 record ready to advance$/);
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,0);
      assert.equal(await p.locator('.f-rev[value="Fire Reviewer"]').isChecked(),true);
      assert.equal(await p.locator('.f-hgrp[value="Fire"]').isChecked(),true);
      await p.locator('#clearFilters').click();await count(p,2);
    });

    await scenario("7.10: refresh and section switches keep each valid choice, a closed Site Plan choice stays empty, a removed record's details show only that it is gone", async p => {
      let stage = 0;
      const report = () => stage === 0 ? landUseXml
        : landUseXml.replace(/<Details [^>]*RecordId="LNDMAC-2026-90004"[^>]*\/>/g, '');
      await p.route('**/landuse.xml', r => r.fulfill({contentType:'application/xml', body: report()}));
      const refresh = async () => { await p.locator('#refreshBtn').click(); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled); };
      const order = () => p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.dataset.recordId));
      await p.goto(origin); await count(p, 4); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // Building Code: the oldest-first sort, a reviewer and a search survive
      // a refresh and a trip to Site Plan and back.
      await p.locator('.age').first().click();
      await openFilters(p); await p.locator('.revpill:not(.hidden) .f-rev').first().locator('..').click();
      const reviewer = await p.locator('.f-rev:checked').getAttribute('value');
      const building = await order();
      await refresh(); assert.deepEqual(await order(), building, 'a refresh keeps the sort and filters');
      await p.locator('input[name=section][value=lu]').locator('..').click(); await count(p, 4);
      await p.locator('#landTaskType').selectOption('Planning Review'); await count(p, 1);
      await p.locator('input[name=section][value=bcr]').locator('..').click();
      assert.deepEqual(await order(), building, 'the other section keeps its choices');
      assert.equal(await p.locator('.f-rev:checked').getAttribute('value'), reviewer);
      await p.locator('input[name=section][value=lu]').locator('..').click(); await count(p, 1);
      assert.equal(await p.locator('#landTaskType').inputValue(), 'Planning Review');
      // Its only record leaves the report while its details are open.
      await (await openDetails(p.locator('.rec[data-record-id="LNDMAC-2026-90004"]'))).click();
      assert.match(await p.locator('#drawerIdent').innerText(), /Add patio/);
      assert.match(await p.locator('#drawerBody').innerText(), /Minor Alteration/);
      stage = 1;
      await p.evaluate(() => document.getElementById('refreshBtn').click());
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal((await p.locator('#drawerBody').innerText()).trim(), 'This record is no longer in the report.');
      assert.equal(await p.locator('#drawerIdent').innerText(), '');
      await p.locator('#drawerClose').click();
      // The choice with nothing left to match stays, matching nothing.
      await count(p, 0);
      assert.equal(await p.locator('#landTaskType').inputValue(), 'Planning Review');
      assert.match(await p.locator('#landTaskType option:checked').innerText(), /no open tasks/);
      assert.equal(await p.locator('.rec[data-record-id="LNDMAC-2026-90004"]').count(), 0);
      await p.locator('#clearFilters').click(); await count(p, 3);
    });

    await scenario("a previous actor remains visible without becoming an assigned staff filter", async p => {
      const report='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+
        '<Details RecordId="LNDUSE-2026-88000" Task="Planning Review" TaskStatus="In Review" IsActive="Y" IsComplete="N" ActionBy="Previous Actor" ActionByDept="Old Department"/>'+
        '<Details RecordId="LNDUSE-2026-88000" Task="Fire Review" TaskStatus="In Review" IsActive="Y" IsComplete="N" AssignedTo="Actual Assignee"/></Report>';
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:report}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,1);await openFilters(p);
      assert.equal(await p.locator('.f-rev[value="Previous Actor"]').count(),0);
      await p.locator('.f-rev[value="Actual Assignee"]').locator('..').click();
      await p.locator('#landTaskType').selectOption('Planning Review');await count(p,0);
      await p.locator('#landTaskType').selectOption('Fire Review');await count(p,1);
      await p.locator('#clearFilters').click();await p.locator('#queuePreset').selectOption('unassigned');await count(p,1);
      assert.match(await p.locator('.track:visible').innerText(),/Planning Review/);
      // 6.32: the unassigned task's Staff shows the last actor, said as such.
      assert.match(await p.locator('.track:visible .trk-who').getAttribute('title'),/^Last Action By: Previous Actor[\s\S]*unassigned/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      assert.match(await p.locator('#drawerBody').innerText(),/Previous Actor\s*Last action \(Old Department\); unassigned/);
    });

    await scenario("approval actors fill missing Site Plan ownership with visible provenance", async p => {
      const body='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks" DashboardSource="database">'+
        '<Details RecordId="LNDUSE-2026-88019" Task="Fire Review" ParentTask="LM Agency Verification" TaskStatus="Approved" IsActive="Y" IsComplete="N" ActionBy="Avery Example"/>'+
        '<Details RecordId="LNDUSE-2026-88019" Task="Planning Review" TaskStatus="In Review" IsActive="Y" IsComplete="N" ActionBy="Previous Example"/>'+
        '</Report>';
      await p.route('**/landuse.xml', r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin); await count(p,4); await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click(); await count(p,1);
      await openFilters(p); assert.equal(await p.locator('.f-rev[value="Previous Example"]').count(),0);
      await p.locator('.f-rev[value="Avery Example"]').locator('..').click(); await count(p,1);
      // 6.15: the name only on the line. 6.32: no "(from approval)" anywhere.
      assert.match(await p.locator('.track:visible').innerText(),/Assigned To:\s*Avery Example/);
      assert.match(await p.locator('.track:visible .trk-who').getAttribute('title'),/^Assigned To: Avery Example/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      const drawerText = await p.locator('#drawerBody').innerText();
      assert.match(drawerText,/Avery Example/); assert.doesNotMatch(drawerText,/from approval/);
    });

    await scenario("Site Plan rejects a mixed report before it can hide an unfinished LM child", async p => {
      let mixed = false;
      const report = () => '<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">' +
        '<Details RecordId="LNDUSE-2026-88025" Task="LM Agency Verification" IsActive="Y" IsComplete="N"/>' +
        '<Details RecordId="LNDUSE-2026-88025" ParentTask="LM Agency Verification" Task="Fire" IsActive="N" IsComplete="Y"/>' +
        '<Details ' + (mixed ? 'xmlns="OtherReport" ' : '') +
        'RecordId="LNDUSE-2026-88025" ParentTask="LM Agency Verification" Task="Traffic" IsActive="Y" IsComplete="N"/></Report>';
      await p.route('**/landuse.xml', r => r.fulfill({contentType:'application/xml', body:report()}));
      await p.goto(origin); await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click(); await count(p,1);
      assert.match(await p.locator('.land-progress').innerText(),/1\/2 complete/);
      mixed = true;
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#landAdvanceAlert').isVisible(),false);
      assert.match(await p.locator('.land-progress').innerText(),/1\/2 complete/);
      assert.equal(await p.locator('#sourceBanner').isVisible(),true);
    });

    await scenario("strict LM readiness is discoverable across sections and clears when a subtask reopens", async p => {
      function report(reopen=false){
        return '<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+
          '<Details RecordId="LNDUSE-2026-88001" Task="LM Agency Verification" IsActive="Y" IsComplete="N" AssignedTo="Parent Planner" TaskStatus="In Review"/>'+
          '<Details RecordId="LNDUSE-2026-88001" ParentTask="LM Agency Verification" Task="Traffic Engineering" IsActive="'+(reopen?'Y':'N')+'" IsComplete="'+(reopen?'N':'Y')+'" TaskStatus="Approved"/>'+
          '<Details RecordId="LNDUSE-2026-88001" ParentTask="LM Agency Verification" Task="Fire Review" IsActive="N" IsComplete="Y" TaskStatus="Approved"/>'+
          '<Details RecordId="LNDUSE-2026-88002" Task="LM Agency Verification" IsActive="Y" IsComplete="N" AssignedTo="Other Planner"/>'+
          '<Details RecordId="LNDUSE-2026-88002" ParentTask="LM Agency Verification" Task="Traffic Engineering" IsActive="N" TaskStatus="Approved"/></Report>'; // missing completion is not proof
      }
      let reopened=false;
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:report(reopened)}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // Site Plan's report is fetched when its section (or My Work) opens (5.71);
      // from then on its ready count shows from Building Code Review too.
      assert.equal(await p.locator('.land-ready-count').isVisible(),false);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,2);
      await p.locator('input[name=section][value=bcr]').locator('..').click();await count(p,4);
      assert.match(await p.locator('.land-ready-count').innerText(),/^1 ready\*$/);
      assert.equal(await p.locator('#landAdvanceAlert').isVisible(),false);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,2);
      assert.match(await p.locator('#landAdvanceTitle').innerText(),/^1 record ready in the loaded copy$/);
      assert.match(await p.innerText('#genTimeMeta'),/date range unverified/);
      await p.emulateMedia({media:'print'});
      assert.match(await p.innerText('#genTimeMeta'),/^Loaded \w+ \d+, \d{4}.* CT[\s\S]*date range unverified/);
      await p.emulateMedia({media:'screen'});
      assert.match(await p.locator('.land-ready-badge').innerText(),/in loaded copy/);
      await p.selectOption('#queuePreset','lmcheck'); await count(p,1);
      assert.match(await p.innerText('.rec:not(.hidden)'),/88002[\s\S]*Check LM Workflow/);
      assert.equal(await p.locator('.land-ready-badge').count(),1);
      await p.locator('#q').fill('no such record');await count(p,0);
      assert.equal(await p.locator('#landAdvanceAlert').isVisible(),true);
      await p.locator('#showLandReady').click();await count(p,1);
      assert.equal(await p.locator('#q').inputValue(),'');
      assert.equal(await p.locator('#queuePreset').inputValue(),'ready');
      assert.match(await p.locator('.rec:not(.hidden)').innerText(),/88001/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      assert.match(await p.locator('.land-ready-detail').innerText(),/All 2 reported subtasks are explicitly complete/);
      await p.keyboard.press('Escape');await p.locator('#saveFiltersBtn').click();
      await p.reload();await count(p,1);assert.equal(await p.locator('#queuePreset').inputValue(),'ready');
      reopened=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,0);
      assert.equal(await p.locator('#landAdvanceAlert').isVisible(),false);
      assert.equal(await p.locator('.land-ready-count').isVisible(),false);
      assert.equal(await p.locator('.land-ready-badge').count(),0);
    });

    await scenario("downloaded readiness is qualified as a loaded copy and fits a phone", async p => {
      const report='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+
        '<Details RecordId="LNDUSE-2026-88003" Task="LM Agency Verification" IsActive="Y" IsComplete="N"/>'+
        '<Details RecordId="LNDUSE-2026-88003" ParentTask="LM Agency Verification" Task="Traffic Engineering" IsActive="N" IsComplete="Y"/></Report>';
      await p.setViewportSize({width:390,height:844});await p.goto(origin);await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#fileInput').setInputFiles({name:'ready-synthetic.xml',mimeType:'application/xml',buffer:Buffer.from(report)});
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,1);
      assert.match(await p.locator('#landAdvanceTitle').innerText(),/ready in the loaded copy/);
      assert.match(await p.locator('#landAdvanceText').innerText(),/Data may be out of date/);
      assert.equal(await p.locator('#landAdvanceAlert').evaluate(el=>el.classList.contains('is-cached')),true);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await openFilters(p);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await p.locator('#showLandReady').click();await count(p,1);
    });
    await scenario("SP1 (7.20): rows draw only the lead task; search draws the child it finds, keyboard focus and copy follow it through a refresh", async p => {
      const report='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks" DashboardSource="database">'+
        '<Details RecordId="LNDUSE-2026-88031" Task="LM Agency Verification" DateStatus="2026-10-01" IsActive="Y" IsComplete="N" AssignedTo="Parent Planner" TaskStatus="In Review"/>'+
        '<Details RecordId="LNDUSE-2026-88031" Task="Traffic Review" ParentTask="LM Agency Verification" DateStatus="2026-11-02" AssignedTo="Sam Test" AssignedDept="Traffic" IsActive="Y" IsComplete="N" TaskStatus="In Review"/>'+
        '<Details RecordId="LNDUSE-2026-88031" Task="Fire Review" ParentTask="LM Agency Verification" DateStatus="2026-11-18" AssignedTo="Lee Placeholder" AssignedDept="Fire" IsActive="Y" IsComplete="N" TaskStatus="In Review" Comments="Fire lane width, turning radius and the hydrant locations were checked against the submitted site plan sheets; one item remains open before approval: hydrant zebrawood spacing needs a revised sheet."/>'+
        '<Details RecordId="LNDUSE-2026-88032" Task="Planning Review" DateStatus="2026-11-20" AssignedTo="Pat Example" AssignedDept="Planning" IsActive="Y" IsComplete="N" TaskStatus="In Review"/></Report>';
      let hits=0;
      await p.route('**/landuse.xml',r=>{hits++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:report});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,2);
      const row=p.locator('.rec[data-record-id="LNDUSE-2026-88031"]');
      // Three open tasks, one drawn: the lead, on the line, with its own date.
      assert.equal(await row.locator('.track').count(),1);
      assert.match(await row.locator('.track.on-line').innerText(),/Parent Planner/);
      assert.equal(await row.locator('.rec-date').innerText(),'10/01/2026');
      // Typed search finds the undrawn child by its comment and draws it.
      await p.locator('#q').focus();await p.keyboard.type('zebrawood');await count(p,1);
      const fire=row.locator('.track[data-label="LM Agency Verification \u203a Fire Review"]');
      assert.equal(await fire.isVisible(),true);
      assert.equal(await row.locator('.track').count(),2);
      assert.equal(await row.locator('.rec-date').innerText(),'11/18/2026');
      assert.match(await fire.locator('.task-comments').innerText(),/zebrawood/);
      assert.equal(await fire.locator('.task-comments').evaluate(d=>d.open),true);
      // Keyboard: focus the comment, then refresh; focus and the child stay.
      await fire.locator('.task-comments summary').focus();
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      assert.match(await p.evaluate(()=>window.__clip),/LNDUSE-2026-88031.*Lee Placeholder.*11\/18\/2026/);
      await fire.locator('.task-comments summary').focus();
      await p.locator('#refreshBtn').evaluate(b=>b.click());await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits,2);await count(p,1);
      assert.equal(await fire.isVisible(),true);
      assert.equal(await row.locator('.track').count(),2);
      assert.equal(await row.locator('.rec-date').innerText(),'11/18/2026');
      assert.equal(await p.evaluate(()=>{const a=document.activeElement;return !!a&&!!a.closest('.track[data-label="LM Agency Verification \u203a Fire Review"]')&&a.matches('.task-comments summary');}),true);
      // Print shows the same task as the screen.
      await p.emulateMedia({media:'print'});
      assert.equal(await fire.isVisible(),true);
      await p.emulateMedia({media:'screen'});
      // Cleared: the child folds away, the lead and its clock are back.
      await p.locator('#q').fill('');await count(p,2);
      assert.equal(await fire.isVisible(),false);
      assert.match(await row.locator('.track.on-line').innerText(),/Parent Planner/);
      assert.equal(await row.locator('.rec-date').innerText(),'10/01/2026');
      // Counts read the record's tasks, not what is drawn: the Traffic task
      // was never drawn and still filters.
      await openFilters(p);
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Traffic"]').locator('..').click();
      await count(p,1);
      assert.equal(await row.locator('.track[data-label="LM Agency Verification \u203a Traffic Review"]').isVisible(),true);
      assert.equal(await row.locator('.rec-date').innerText(),'11/02/2026');
    });
    await scenario("SP2 (7.21): One Agency Remaining lists the record whose last LM review is open, follows that task, and moves on refresh", async p => {
      let state='one';
      const child=(task,dept,who,date,open)=>'<Details RecordId="LNDUSE-2026-88041" Task="'+task+'" ParentTask="LM Agency Verification" DateStatus="'+date+'" AssignedTo="'+who+'" AssignedDept="'+dept+'" '+
        (open?'IsActive="Y" IsComplete="N" TaskStatus="In Review"':'IsActive="N" IsComplete="Y" TaskStatus="Approved"')+'/>';
      const report=()=>'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks" DashboardSource="database">'+
        '<Details RecordId="LNDUSE-2026-88041" Task="LM Agency Verification" DateStatus="2026-10-01" IsActive="Y" IsComplete="N" AssignedTo="Parent Planner" TaskStatus="In Review"/>'+
        child('Traffic Review','Traffic','Sam Test','2026-11-02',state==='reopened')+
        child('Fire Review','Fire','Lee Placeholder','2026-11-18',state==='one')+
        // Two open children in one department: not one remaining.
        '<Details RecordId="LNDUSE-2026-88042" Task="LM Agency Verification" DateStatus="2026-10-05" IsActive="Y" IsComplete="N" TaskStatus="In Review"/>'+
        '<Details RecordId="LNDUSE-2026-88042" Task="Fire Review" ParentTask="LM Agency Verification" DateStatus="2026-11-10" AssignedDept="Fire" IsActive="Y" IsComplete="N" TaskStatus="In Review"/>'+
        '<Details RecordId="LNDUSE-2026-88042" Task="Fire Hydrants" ParentTask="LM Agency Verification" DateStatus="2026-11-11" AssignedDept="Fire" IsActive="Y" IsComplete="N" TaskStatus="In Review"/>'+
        // A missing completion flag: Check LM Workflow, never one remaining.
        '<Details RecordId="LNDUSE-2026-88043" Task="LM Agency Verification" DateStatus="2026-10-06" IsActive="Y" IsComplete="N" TaskStatus="In Review"/>'+
        '<Details RecordId="LNDUSE-2026-88043" Task="Fire Review" ParentTask="LM Agency Verification" DateStatus="2026-11-12" IsActive="Y" TaskStatus="In Review"/></Report>';
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:report()}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,3);
      assert.match(await p.locator('#queuePreset option[value="lmone"]').innerText(),/^One Agency Remaining \(1\)$/);
      await p.selectOption('#queuePreset','lmone');await count(p,1);
      const row=p.locator('.rec:not(.hidden)');
      assert.equal(await row.getAttribute('data-record-id'),'LNDUSE-2026-88041');
      // The row's line is the remaining child: staff, its date and age.
      assert.match(await row.locator('.track.on-line').innerText(),/Fire Review[\s\S]*Lee Placeholder/);
      assert.equal(await row.locator('.rec-date').innerText(),'11/18/2026');
      assert.match(await row.locator('.land-progress').innerText(),/^LM 1\/2 complete \u00b7 1 left$/);
      assert.match(await row.locator('.land-progress').getAttribute('title'),/One Agency Remaining: Fire Review \(Fire\), assigned to Lee Placeholder\./);
      // Staff and department filters read the same child.
      await openFilters(p);
      await p.locator('.f-rev[value="Parent Planner"]').locator('..').click();await count(p,0);
      assert.match(await p.locator('#emptyState').innerText(),/exactly one LM agency review left/);
      await p.locator('.f-rev[value="Parent Planner"]').locator('..').click();
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Fire"]').locator('..').click();await count(p,1);
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      const copied=await p.evaluate(()=>window.__clip);
      assert.match(copied,/LNDUSE-2026-88041.*Lee Placeholder.*11\/18\/2026/);
      assert.doesNotMatch(copied,/88042|88043/);
      await (await openDetails(row)).click();
      assert.match(await p.locator('#drawerBody').innerText(),/One Agency Remaining: Fire Review \(Fire\), assigned to Lee Placeholder\./);
      await p.keyboard.press('Escape');
      // 7.65: the agency is named first on the row, and in Copy List.
      assert.match(await p.locator('.rec:not(.hidden) .track.on-line .trk-h').innerText(),/^Fire Review \(LM Agency Verification\)$/);
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      assert.match(await p.evaluate(()=>window.__clip),/1 left: Fire Review\t/);
      await p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="Fire"]').locator('..').click();
      // The last child finished: the record leaves this queue for Ready to advance.
      state='done';
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,0);
      assert.match(await p.locator('#queuePreset option[value="lmone"]').innerText(),/\(0\)$/);
      assert.match(await p.locator('#landAdvanceTitle').innerText(),/^1 record ready to advance$/);
      await p.selectOption('#queuePreset','ready');await count(p,1);
      // Reopened: back in One Agency Remaining, on the reopened child.
      state='reopened';
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,0);
      await p.selectOption('#queuePreset','lmone');await count(p,1);
      assert.match(await p.locator('.rec:not(.hidden) .track.on-line').innerText(),/Traffic Review[\s\S]*Sam Test/);
      await p.selectOption('#queuePreset','lmcheck');
      assert.ok(await p.locator('.rec:not(.hidden)[data-record-id="LNDUSE-2026-88043"]').count()===1);
    });

    // DV4: the Site Plan decision cases (tools/make_site_plan_cases.py) in a
    // browser on the cases' fixed clock (18 March 2099): the list, each LM
    // queue's records, and one case's staff and department filters set with
    // the real controls (the same open task, or nothing).
    await scenario("DV4: Site Plan lists exactly its hand-written records, each LM queue its verdict, and staff with department match one open task",async p=>{
      const spFix=n=>fs.readFileSync(path.join(root,'tests','fixtures',n),'utf8');
      const doc=JSON.parse(spFix('site_plan_cases.json')),answer=spFix('site_plan_cases_answer.xml');
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:answer}));
      await p.clock.setFixedTime(new Date(2099,2,18,9,0,0));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();
      const cases=doc.cases.filter(c=>!c.expect.refused),listed=cases.filter(c=>c.expect.listed),withTask=listed.filter(c=>!c.expect.bare);
      await count(p,withTask.length);
      // D-138: the row's own status, and its card.
      for(const c of listed.filter(x=>x.expect.waiting))assert.match(await p.locator('.rec[data-record-id="'+c.record+'"]').innerText(),/Waiting On Applicant/,c.id);
      const shown=async()=>(await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.dataset.recordId))).sort();
      assert.deepEqual(await shown(),withTask.map(c=>c.record).sort());
      for(const [preset,lm] of [['ready','ready'],['lmone','one'],['lmcheck','check']]){
        const want=listed.filter(c=>c.expect.lm===lm).map(c=>c.record).sort();
        await p.selectOption('#queuePreset',preset);await count(p,want.length);
        assert.deepEqual(await shown(),want,'queue '+preset);
        // D-25: the queue's own count agrees with the records it lists.
        if(preset==='lmcheck')assert.equal(await p.locator('#queuePreset option[value="lmcheck"]').textContent(),'Check LM Workflow ('+want.length+')');
        for(const c of listed.filter(x=>x.expect.lm===lm&&x.expect.tag)){
          const tag=p.locator('.rec[data-record-id="'+c.record+'"] .rec-tags');
          assert.equal((await tag.innerText()).replace(/\s+/g,' ').trim(),c.expect.tag.replace(' in loaded copy',''),c.id);
        }
      }
      assert.match(await p.locator('#queuePreset option[value="lmone"]').innerText(),new RegExp('\\('+listed.filter(c=>c.expect.lm==='one').length+'\\)$'));
      // D-42: the date is in Full Details, reached with the keyboard, and in the hover text; not on the row.
      const ready=p.locator('.rec[data-record-id="'+doc.cases.find(c=>c.id==='P01').record+'"]');
      await p.selectOption('#queuePreset','ready');
      assert.doesNotMatch(await ready.innerText(),/complete since/);
      assert.match(await ready.locator('.land-ready-badge').getAttribute('title'),/All agencies complete since 03\/16\/2099\./);
      await (await openDetails(ready)).focus();await p.keyboard.press('Enter');
      assert.match(await p.locator('#drawerBody .land-ready-detail').innerText(),/All agencies complete since 03\/16\/2099\./);
      await p.keyboard.press('Escape');
      // D-44: the record with no task: its flag, no staff or status, and its age from opening.
      await p.selectOption('#queuePreset','lmcheck');
      const bare=p.locator('.rec[data-record-id="'+doc.cases.find(c=>c.id==='P21').record+'"]');
      assert.equal(await bare.locator('.track:visible').count(),0);
      assert.equal(await bare.locator('.rec-date').innerText(),'03/02/2099');
      // D-68: its age and Full Details name the open task and its status.
      for(const c of listed.filter(x=>x.expect.none)){
        const rec=p.locator('.rec[data-record-id="'+c.record+'"]');
        assert.ok((await rec.locator('.age').getAttribute('title')).includes('('+c.expect.none[1]+')'),c.id);
        await (await openDetails(rec)).click();
        assert.ok((await p.locator('#drawerBody').innerText()).includes(c.expect.none[0]),c.id);
        await p.keyboard.press('Escape');
      }
      // Search reuses the pass's answers and must keep it; Copy List and Metrics agree.
      const nCheck=listed.filter(c=>c.expect.lm==='check').length;
      await p.locator('#q').fill('P21');await count(p,1);await p.locator('#q').fill('no such record');await count(p,0);
      await p.locator('#q').fill('');await count(p,nCheck);
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      const lines=(await p.evaluate(()=>window.__clip)).split(/\r?\n/).filter(l=>/LND[A-Z]+-2099/.test(l));
      assert.equal(lines.length,nCheck);
      const p21=lines.find(l=>l.includes(doc.cases.find(c=>c.id==='P21').record)).split('\t');
      assert.deepEqual(p21.slice(3,7),['','','03/02/2099','12'],'no staff or status; opened date and days');
      assert.match(p21[7],/^LM agency open|^LM finished|^Check LM Workflow$/,'7.63: the row\'s tag has its own column');
      // TRIAL-118: the mark is copied too, on its record only.
      const marked=lines.filter(l=>/Incomplete: task without a name/.test(l)).map(l=>l.split('\t')[0]).sort();
      assert.deepEqual(marked,listed.filter(c=>c.expect.unnamed).map(c=>c.record).sort());
      // All Views finds a record that only this queue lists, and opens it there.
      await p.selectOption('#queuePreset','all');await p.locator('#qAll').check();await p.locator('#q').fill('P21');
      await p.locator('#searchAll .sa-open').click();
      assert.equal(await p.locator('#queuePreset').inputValue(),'lmcheck');assert.equal(await bare.isVisible(),true);
      await p.locator('#q').fill('');await p.selectOption('#queuePreset','lmcheck');await count(p,nCheck);
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,nCheck);
      await p.selectOption('#queuePreset','all');await count(p,withTask.length);
      const f01=doc.cases.find(c=>c.id==='F01').record,row=p.locator('.rec[data-record-id="'+f01+'"]');
      const isShown=async()=>(await row.count())===1&&!(await row.evaluate(e=>e.classList.contains('hidden')));
      await openFilters(p);
      const staff=n=>p.locator('.f-rev[value="'+n+'"]').locator('..'),dept=n=>p.locator('#histGroupList label[data-view="lu"] .f-hgrp[value="'+n+'"]').locator('..');
      // FT02: Pat's task and the Traffic task are different tasks.
      await staff('Pat Example').click();await dept('Traffic Engineering').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await isShown(),false,'FT02');
      // FT03: Sam holds the open Traffic subtask itself.
      await staff('Pat Example').click();await staff('Sam Test').click();
      assert.equal(await isShown(),true,'FT03');
      assert.match(await row.locator('.track.on-line').innerText(),/Traffic Engineering[\s\S]*Sam Test/);
      // FT04: Lee only finished a task: history, never offered as open-task staff.
      const lee=p.locator('.f-rev[value="Lee Placeholder"]').locator('..');
      assert.equal((await lee.count())===0||!(await lee.isVisible()),true,'FT04');
    });
    // TRIAL-93-L: the page's own reader (scanner first, DOMParser for the rest)
    // against this browser's DOMParser, on every hand-written answer
    // (tests/fixtures/land_use_scan_cases.cjs) and the Site Plan fixtures.
    await scenario("TRIAL-93-L: Site Plan's two readers agree, and DOMParser still reads what the scanner hands over",async p=>{
      const {CASES}=require(path.join(root,'tests/fixtures/land_use_scan_cases.cjs'));
      const html=fs.readFileSync(path.join(root,'Permit_Review_Dashboard.html'),'utf8'),end=html.lastIndexOf('})();');
      await p.route(u=>u.href===origin||u.href===origin+'/',r=>r.fulfill({contentType:'text/html',
        body:html.slice(0,end)+'window.__lu={read:parseLandUseXml,doc:readLandUseDocument};'+html.slice(end)}));
      await p.goto(origin);
      const fixtures=['land_use_report.xml'].map(name=>({name,text:fs.readFileSync(path.join(root,'tests/fixtures',name),'utf8'),by:'parser'}));
      const got=await p.evaluate(cases=>{
        const Real=DOMParser;let used=0;
        window.DOMParser=function(){const d=new Real();this.parseFromString=(t,k)=>{used++;return d.parseFromString(t,k);};};
        const run=f=>{try{const r=f();return {rows:Array.from(r),via:r.via};}catch(e){return {error:e.message};}};
        return cases.map(c=>{used=0;const page=run(()=>window.__lu.read(c.text,'X'));const n=used;return {page,used:n,doc:run(()=>window.__lu.doc(c.text,'X'))};});
      },CASES.concat(fixtures).map(c=>({text:c.text})));
      CASES.concat(fixtures).forEach((c,i)=>{
        const g=got[i];
        assert.equal(g.used,c.by==='parser'?1:0,c.name+': DOMParser used');
        if(c.error)assert.match(g.page.error||'',c.error,c.name);
        else assert.deepEqual(g.page,g.doc,c.name+': the two readers');
        if(c.rows)assert.deepEqual(g.page,{rows:JSON.parse(JSON.stringify(c.rows)),via:c.via||''},c.name);
      });
    });

    // TRIAL-96-G: from the server's answer to the row, the queue, Full Details
    // and Accela. Only an approved permit is announced (D-88, D-90).
    const approvals=fs.readFileSync(path.join(root,'tests/fixtures/site_approvals.xml'),'utf8');
    await scenario("a building plan approved at a Site Plan location: the row, its Accela link, the queue and Full Details",async p=>{
      const opened=await watchPermitLinks(p,true);
      await p.clock.setFixedTime(new Date(2026,2,10,9,0,0));
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      await p.route('**/site_approvals.xml',r=>r.fulfill({contentType:'application/xml',body:approvals}));
      await p.goto(origin+'/?window=app');await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // Nothing of it in Building Code Review.
      assert.equal(await p.locator('.site-approved:visible').count(),0);
      await p.locator('input[name=section][value=lu]').locator('..').click();
      await p.locator('.site-approved:visible').waitFor();
      const total=await p.locator('.rec:not(.hidden)').count();
      const tag=p.locator('.rec:not(.hidden) .site-approved');
      assert.equal(await tag.count(),1);
      assert.equal((await tag.innerText()).replace(/\s+/g,' '),'Plan approved here: BLDNCC-2099-00011 +1');
      await usePermitLink(p,tag.locator('a'),opened,'the building permit on the row');
      // It covers nothing (it once ran under the Contact button).
      for(const width of [1920,1536,1280,1000,600]){await p.setViewportSize({width,height:900});
        assert.deepEqual(await tag.evaluate(e=>{const mine=[e,...e.querySelectorAll('a')].flatMap(x=>[...x.getClientRects()]);
          return [...e.closest('.rec').querySelectorAll('.rec-desc,.addr,.land-progress,.track.on-line .trk-who,.track.on-line .trk-h,.cbtn,.details-btn,.track.on-line .st-pill,.rec-date,.age')].filter(o=>[...o.getClientRects()].some(b=>
            mine.some(r=>r.left<b.right-1&&b.left<r.right-1&&r.top<b.bottom-1&&b.top<r.bottom-1))).map(o=>o.className);}),[],'covers nothing at '+width);}
      assert.match(await tag.locator('a').getAttribute('href'),/ID1=99BLD&ID2=00000&ID3=00011/);
      assert.equal(await p.locator('#drawer').isVisible(),false);
      // The queue lists what its number says, and nothing about tasks changes.
      assert.equal(await p.locator('#queuePreset option[value=bpapproved]').textContent(),'Building Plan Approved Here (1+)');
      assert.equal(await p.locator('#queuePreset option[value=bpapproved]').getAttribute('aria-label'),'Building Plan Approved Here, count at least 1');
      const tracks=await p.locator('.rec[data-record-id="LNDUSE-2026-90001"] .track:visible').count();
      await p.selectOption('#queuePreset','bpapproved');await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden) .track:visible').count(),tracks);
      // 7.63: what the row says can be searched for (the report came after the
      // first search text was built), and Copy List has the permit's number.
      await p.selectOption('#queuePreset','all');
      for(const words of ['Plan approved here','BLDNCC-2099-00011','bldncc-2099-00012']){
        await p.locator('#q').fill(words);await count(p,1);
      }
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      const sheet=(await p.evaluate(()=>window.__clip)).split(/\r?\n/).map(l=>l.split('\t'));
      assert.equal(sheet[0][8],'Building Plan Approved Here');assert.equal(sheet[1][8],'BLDNCC-2099-00011, BLDNCC-2099-00012');
      await p.locator('#q').fill('');await p.selectOption('#queuePreset','bpapproved');await count(p,1);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      const sec=p.locator('#drawerBody [data-section=site_approvals]');
      assert.match(await sec.innerText(),/2 building plans are approved at this location\. The same place is not always the same project/);
      assert.deepEqual(await sec.locator(':scope > .rd-wrap tbody th').allInnerTexts(),['This Site Plan','BLDNCC-2099-00011','BLDNCC-2099-00012']);
      await sec.locator('details[data-fold="site-older"] summary').press('Enter');
      assert.match(await sec.locator('details[data-fold="site-older"]').innerText(),/Approved Before This Site Plan Was Opened \(1\)[\s\S]*BLDNCC-2099-00013/);
      assert.match(await sec.locator('tr.site-this').innerText(),/Convert retail to restaurant with outdoor seating/);
      assert.match(await sec.locator('tbody tr').nth(1).innerText(),/retail space to restaurant[\s\S]*Approved 0?2\/20\/2026 with conditions[\s\S]*Issued[\s\S]*Same parcel and address/);
      await usePermitLink(p,sec.locator('tbody th a').nth(1),opened,'a building permit in Full Details');
      await p.keyboard.press('Escape');
      await p.selectOption('#queuePreset','all');await count(p,total);
      // Another address on the parcel: no notice, but in Full Details to check.
      const details=async id=>{await (await openDetails(p.locator('.rec[data-record-id="'+id+'"]'))).click();
        const text=await sec.innerText();await p.keyboard.press('Escape');return text;};
      assert.match(await details('LNDSPR-2026-90003'),/BLDNRC-2099-00014[\s\S]*different address[\s\S]*Often another project/);
      assert.match(await details('LNDMAP-2026-90002'),/None found/);
      assert.match(await details('LNDMAC-2026-90004'),/could not be compared fully: its location could not be compared/);
      // A saved filter keeps the queue; a phone is not pushed sideways.
      await p.selectOption('#queuePreset','bpapproved');
      await p.setViewportSize({width:390,height:844});await noSidewaysScroll(p,'approved here');
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();await noSidewaysScroll(p,'Full Details');
    });
    await scenario("Site Plan without record keys reports unchecked locations instead of zero approvals",async p=>{
      const fallback=landUseXml.replace(/Det_TID[123]="[^"]*"/g,'');
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:fallback}));
      await p.route('**/site_approvals.xml',r=>r.fulfill({contentType:'application/xml',body:approvals}));
      await p.goto(origin);await p.waitForFunction(()=>document.querySelector('.rec:not(.hidden)'));
      await p.locator('input[name=section][value=lu]').locator('..').click();
      await settled(p,VIEW_REPORTS.lu);
      assert.equal(await p.locator('#queuePreset option[value=bpapproved]').textContent(),'Building Plan Approved Here (–)');
      assert.match(await p.locator('body').innerText(), /Building plans could not be checked for [1-9]/);
      await p.selectOption('#queuePreset','bpapproved');
      assert.match(await p.locator('#emptyState').innerText(), /Some records could not be checked/);
      await p.selectOption('#queuePreset','bpunchecked');
      const open=await p.locator('.rec:not(.hidden)').count();assert.ok(open>0);
      assert.equal(await p.locator('#queuePreset option[value=bpunchecked]').textContent(),'Building Plan Not Checked ('+open+')');
    });
    await scenario("the Building Plans At Site Plan Locations slow or failed: the list does not wait, the queue has no false zero and Full Details says so",async p=>{
      let release;const wait=new Promise(r=>{release=r;});let ok=false;
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      await p.route('**/site_approvals.xml',async r=>{if(ok)return r.fulfill({contentType:'application/xml',body:approvals});await wait;
        return r.fulfill({status:502,contentType:'text/plain',body:'Synthetic outage. Click Refresh to try again.'});});
      await p.goto(origin);await p.waitForFunction(()=>document.querySelector('.rec:not(.hidden)'));
      await p.locator('input[name=section][value=lu]').locator('..').click();
      const rec=p.locator('.rec[data-record-id="LNDUSE-2026-90001"]:not(.hidden)');await rec.waitFor();
      const option=p.locator('#queuePreset option[value=bpapproved]'),sec=p.locator('#drawerBody [data-section=site_approvals]');
      assert.equal(await option.textContent(),'Building Plan Approved Here (\u2026)');
      await (await openDetails(rec)).click();assert.match(await sec.innerText(),/Looking for building plans/);
      assert.doesNotMatch(await p.locator('#drawerBody').innerText(),/still loading/);
      await p.keyboard.press('Escape');
      release();await settled(p,VIEW_REPORTS.lu);
      assert.equal(await option.textContent(),'Building Plan Approved Here (\u2013)');
      await (await openDetails(rec)).click();assert.match(await sec.innerText(),/could not be loaded/);await p.keyboard.press('Escape');
      await p.selectOption('#queuePreset','bpapproved');
      assert.match(await p.locator('#emptyState').innerText(),/may be incomplete/);
      // No answer at all: every open record is unchecked, and is listed as such.
      await p.selectOption('#queuePreset','bpunchecked');assert.ok(await p.locator('.rec:not(.hidden)').count()>1);
      await p.selectOption('#queuePreset','bpapproved');
      ok=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await count(p,1);assert.equal(await option.textContent(),'Building Plan Approved Here (1+)');
      // A refresh that fails keeps the copy, and Full Details says that it did.
      ok=false;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      assert.match(await sec.innerText(),/This may be out of date[\s\S]*approved at this location/);
      await p.keyboard.press('Escape');
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      await p.locator('#copyListBtn').click();await p.waitForFunction(()=>!!window.__clip);
      assert.match(await p.evaluate(()=>window.__clip),/BLDNCC-2099-00011.*May be out of date/);
    });
    // 7.65: one record from the queue to Full Details, Back, refresh and copy.
    // Each step says what a reviewer must read there; nothing may move to
    // another record or outlive the answer it came from.
    await scenario("one Site Plan record followed through queue, details, Back, a changed answer, a failed one, a retry and copy",async p=>{
      const ID='LNDUSE-2026-90001',rows=/<Details RecordID="LNDUSE-2026-90001"[^>]*\/>\n/g;
      const none=approvals.replace(rows,'').replace('<Details RecordID="LNDMAP','<Details RecordID="'+ID+'" SiteID1="26LUP" SiteID2="00000" SiteID3="90001" Result="none"/>\n<Details RecordID="LNDMAP');
      let answer=approvals,plans=landUseXml,hold=null;
      await p.route('**/landuse.xml',r=>plans?r.fulfill({contentType:'application/xml',body:plans}):r.fulfill({status:502,contentType:'text/plain',body:'Synthetic outage.'}));
      await p.route('**/site_approvals.xml',async r=>{if(hold)await hold;
        return answer?r.fulfill({contentType:'application/xml',body:answer}):r.fulfill({status:502,contentType:'text/plain',body:'Synthetic outage.'});});
      await p.clock.setFixedTime(new Date(2026,2,10,9,0,0));
      await p.setViewportSize({width:1280,height:420});
      await p.goto(origin+'/?window=app');await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await settled(p,VIEW_REPORTS.lu);
      const sec=p.locator('#drawerBody [data-section=site_approvals]'),rec=p.locator('.rec[data-record-id="'+ID+'"]');
      const start=()=>p.evaluate(()=>document.getElementById('refreshBtn').click());
      const done=()=>p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const queue=v=>p.locator('#queuePreset option[value='+v+']').textContent();
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__clip=t;}}}));
      const cell=async id=>{await p.evaluate(()=>{window.__clip='';document.getElementById('copyListBtn').click();});await p.waitForFunction(()=>!!window.__clip);
        const line=(await p.evaluate(()=>window.__clip)).split(/\r?\n/).map(l=>l.split('\t')).find(l=>l[0]===id);return line&&line[8].trim();};
      const place=()=>p.evaluate(()=>({y:Math.round(scrollY),q:document.getElementById('q').value,queue:document.getElementById('queuePreset').value,
        at:document.activeElement.className+' '+((document.activeElement.closest('.rec')||{dataset:{}}).dataset.recordId||'')}));
      // The keyboard alone: open, unfold, and Escape back to the same button,
      // scroll position, search and queue.
      await p.locator('#q').fill('2026');
      await p.getByText('Active filters:').waitFor();   // its line moves the list down
      const button=await openDetails(rec);await button.scrollIntoViewIfNeeded();await button.focus();
      const before=await place();assert.ok(before.y>0,'the page is scrolled');
      await p.keyboard.press('Enter');await sec.waitFor();
      assert.match(await sec.innerText(),/BLDNCC-2099-00011[\s\S]*Confirm that the descriptions are the same project/);
      await sec.locator('details[data-fold="site-older"] summary').press('Enter');
      await p.keyboard.press('Escape');assert.deepEqual(await place(),before);
      assert.equal(await cell(ID),'BLDNCC-2099-00011, BLDNCC-2099-00012');
      // A failed refresh, then a retry still running: the same evidence, marked.
      answer='';await start();await done();
      const old='BLDNCC-2099-00011, BLDNCC-2099-00012, May be out of date. Check Accela.';
      assert.equal(await cell(ID),old);assert.equal(await cell('LNDMAP-2026-90002'),'May be out of date. Check Accela.');
      const flag=await p.locator('body').innerText();
      assert.equal((flag.match(/could not be checked for 1 open record/g)||[]).length,1,'said once');
      let free;hold=new Promise(r=>{free=r;});await start();
      await p.waitForFunction(()=>document.getElementById('refreshBtn').disabled);
      assert.equal(await queue('bpapproved'),'Building Plan Approved Here (1+)');
      assert.equal(await cell(ID),old);assert.equal(await cell('LNDMAP-2026-90002'),'May be out of date. Check Accela.');
      await button.click();assert.match(await sec.innerText(),/^[^\n]*\n+This may be out of date/);
      // The approval is gone from the answer that arrives (reopened or revoked)
      // while the window is open: nothing of it stays anywhere.
      answer=none;free();hold=null;await done();
      assert.match(await sec.innerText(),/None found/);assert.doesNotMatch(await sec.innerText(),/BLDNCC|out of date/);
      await p.keyboard.press('Escape');assert.equal((await place()).at,before.at);
      assert.equal(await p.locator('.site-approved').count(),0);assert.equal(await cell(ID),'');
      assert.equal(await queue('bpapproved'),'Building Plan Approved Here (\u2013)');   // one record is not checked: no zero
      await p.locator('#q').fill('BLDNCC-2099-00011');await count(p,0);await p.locator('#q').fill('');
      // The queue of what was not checked: that record only, with its reason.
      assert.equal(await queue('bpunchecked'),'Building Plan Not Checked (1)');
      await p.selectOption('#queuePreset','bpunchecked');await count(p,1);
      assert.equal(await cell('LNDMAC-2026-90004'),'Not checked (its location could not be compared)');
      // The number now belongs to another Accela record: it gets no approval
      // by its number, and joins the unchecked ones.
      answer=approvals;plans=landUseXml.replace(/(Det_TID3=")90001"/g,'$190009"');assert.notEqual(plans,landUseXml);
      await start();await done();await count(p,2);
      assert.equal(await p.locator('.site-approved').count(),0);
      assert.match(await cell(ID),/^Not checked \(it was not in the last building plan check\)$/);
      // The right record again: its approvals return and it leaves the queue.
      plans=landUseXml;await start();await done();await count(p,1);
      await p.selectOption('#queuePreset','bpapproved');await count(p,1);
      assert.equal(await cell(ID),'BLDNCC-2099-00011, BLDNCC-2099-00012');
      // The Site Plan report itself fails: the copied list starts by saying so.
      assert.match(await p.evaluate(()=>window.__clip),/^Record\t/);
      plans='';await start();await done();
      assert.match(await cell(ID),/^BLDNCC-2099-00011, BLDNCC-2099-00012/);
      assert.match(await p.evaluate(()=>window.__clip),/^This list may be incomplete or out of date\. [^\n]*could not be refreshed; the copy shown is from [^\n]*Check Accela\.\r?\nRecord\t/);
    });
};
