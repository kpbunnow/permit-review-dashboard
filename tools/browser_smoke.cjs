// Development-only browser regressions. Never contacts SSRS or city systems.
// Install Playwright separately; see README. Kept outside tests/ so Node's
// dependency-free unit runner does not discover it.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const root = path.join(__dirname, "..");
const version = /VERSION = "([^"]+)"/.exec(fs.readFileSync(path.join(root, "serve_dashboard.py"), "utf8"))[1];
const fixture = fs.readFileSync(path.join(root, "tests/fixtures/sample_report.xml"), "utf8");
const xml = fixture.replace("</Details_Collection>", '<Details RECORD_ID="ZON-TEST-0005" ZoningReview_STATUS="Assigned for Review" ZoningReview_ACTION_BY_NAME_FML="Sign Reviewer" /></Details_Collection>');
const historicXml = fs.readFileSync(path.join(root, "tests/fixtures/historic_report.xml"), "utf8");
const landUseXml = fs.readFileSync(path.join(root, "tests/fixtures/land_use_report.xml"), "utf8");
// Foundation F6 (5.86): a TEST-ONLY record-oriented profile, injected into a
// copy of the page by one scenario; never part of the shipped file.
const lifecycleProfile = fs.readFileSync(path.join(root, "tests/fixtures/lifecycle_profile.js"), "utf8");
// Roadmap Q6 (6.01): the real Python server with synthetic database views
// (tools/sql_foundation_demo.py), started by one scenario.
const { spawn } = require("node:child_process");
async function startSqlFoundationDemo() {
  const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
  const child = spawn(python, [path.join(root, "tools/sql_foundation_demo.py"), "--port", "0"], {stdio: ["pipe", "pipe", "pipe"]});
  let log = "";
  child.stderr.on("data", d => { log += d; });
  const port = await new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => reject(new Error("demo server did not start\n" + log)), 20000);
    child.stdout.on("data", d => { out += d; const m = /READY (\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(+m[1]); } });
    child.on("exit", code => { clearTimeout(timer); reject(new Error("demo server exited " + code + "\n" + log)); });
  });
  return {origin: "http://127.0.0.1:" + port, log: () => log, stop: () => { child.stdin.end(); child.kill(); }};
}
// Synthetic live task list (/db/tasks.xml, 5.70): the main fixture's
// reviewers are also the current assignees, so the work and filter
// scenarios see the same people as before assignment came from Accela.
const taskRow = (id, step, task, who) => '<Details RecordID="' + id + '" ProcessId="9' + step + '" StepId="' + step +
  '" Task="' + task + '" Active="Y" Complete="N" AssignedTo="' + who + '" AssignedDate="2026-03-04T00:00:00" AssignedDept="Example Section" ActionBy="' + who + '" />';
const tasksXml = '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
  taskRow("TEST-2026-0002", 1, "Plan Review", "Pat Reviewer") + taskRow("TEST-2026-0003", 2, "Plan Review", "Sam Checker") +
  taskRow("TEST-2026-0004", 3, "Zoning Review", "Alex Zoner") + taskRow("ZON-TEST-0005", 4, "Zoning Review", "Sign Reviewer") +
  '</Details_Collection></Tasks></Report>';
// Density and theme sit behind the Display settings button (6.21).
const openDisplay = async p => {
  if (await p.locator('#displayMenu').evaluate(e => e.classList.contains('hidden'))) await p.locator('#displayBtn').click();
};
// Load XML reports is in Support details (6.21).
const openSupport = async p => {
  if (!(await p.locator('#supportDetails').evaluate(e => e.open))) await p.locator('#supportDetails > summary').click();
};
// No-review issuance (6.21) has no tab: it is a Queue choice of Issuance.
const openNoReview = async p => {
  if (!(await p.locator('input[name=rt][value=issue]').isChecked())) await p.locator('input[name=rt][value=issue]').locator('..').click();
  await p.locator('#queuePreset').selectOption('view:noreview');
};
// Reviewer and district pills live in the collapsible "Filters" area.
const openFilters = async p => {
  if (await p.locator('#moreFilters').getAttribute('aria-expanded') !== 'true') await p.locator('#moreFilters').click();
};
const count = async (page, n) => {
  await page.waitForFunction(n => document.querySelectorAll(".rec:not(.hidden)").length === n, n);
  assert.equal(await page.locator(".rec:not(.hidden)").count(), n);
};

async function main() {
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", req.url === "/version" ? "text/plain" : "text/html");
    res.end(req.url === "/version" ? version : fs.readFileSync(path.join(root, "Permit_Review_Dashboard.html")));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({headless: true,
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
    // 6.20: "Full details" (.details-btn) opens the details window directly.
// Returns that button.
async function openDetails(rec) {
  return rec.locator('.details-btn');
}

async function scenario(name, run) {
      // SMOKE_ONLY=<regex> runs just the matching scenarios while developing;
      // CI and release checks always run them all.
      if (process.env.SMOKE_ONLY && !new RegExp(process.env.SMOKE_ONLY, "i").test(name)) return;
      const context = await browser.newContext();
      // A link-handler regression must never send a native popup to city
      // Accela. Specific synthetic routes can fulfill fake external pages;
      // every other off-loopback network request is refused before I/O.
      await context.route('**/*',r=>{
        const host=new URL(r.request().url()).hostname;
        return ['127.0.0.1','localhost','[::1]'].includes(host) ? r.continue() : r.abort('blockedbyclient');
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", err => errors.push(err.message));
      await page.route("**/ssrs.xml", route => route.fulfill({contentType:"application/xml",body:xml}));
      // By default the Historic report is unavailable (as when the city
      // server is down), so every scenario below sees only the main report.
      // The Historic scenarios replace this route.
      await page.route("**/historic.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      // The Land Use report is not published yet, so by default it answers 404
      // too; the Land Use scenarios replace this route.
      await page.route("**/landuse.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not published"}));
      await page.route("**/db/tasks.xml", route => route.fulfill({contentType:"application/xml",body:tasksXml}));
      // The issuance queue (5.72) is unavailable unless a scenario provides it.
      await page.route("**/db/issuance.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      // The issued-permit summary (6.10) too, unless a scenario provides it.
      await page.route("**/db/issued.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      // Its contacts and a permit's inspections (6.33) too.
      await page.route("**/db/issued_contacts.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      // Their inspection summary (6.39) too.
      await page.route("**/db/issued_inspections.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      await page.route("**/db/inspections.xml*", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      // Online intake (6.50) too, unless a scenario provides it.
      await page.route("**/db/intake.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      // Review history (5.75) too; it is only asked for when Metrics opens.
      await page.route("**/db/history.xml", route => route.fulfill({status:404,contentType:"text/plain",body:"not available"}));
      try {
        await run(page);
        assert.deepEqual(errors, []);
        console.log("PASS " + name);
      } finally { await context.close(); }
    }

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

    await scenario("Issuance: ready only on full evidence, reasons on every other row", async p=>{
      const row=(id,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" AssignedTo="Counter Staff" Address="'+id.slice(-2)+' EXAMPLE ST" Balance="0.00" FeeItems="2" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" '+(extra||'')+' />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('ISS-2026-0001')+row('ISS-2026-0002','FeeNew="1" FeeNewAmount="80.00"').replace('FeeNew="0" FeeNewAmount="0" ','')+
        row('ISS-2026-0003','Balance="40.00"').replace('Balance="0.00" ','')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,3);
      assert.match(await p.locator('.src-badge[data-report=issuance]').innerText(),/Updated/);
      const text=async id=>p.locator('.rec[data-record-id="'+id+'"]').innerText();
      // 6.46 (staff request): a ready permit's row carries no readiness sentence.
      assert.doesNotMatch(await text('ISS-2026-0001'),/every fee invoiced|Confirm in Accela before issuing/);
      assert.match(await text('ISS-2026-0002'),/1 fee assessed but not invoiced \(\$80\.00\)/);
      assert.match(await text('ISS-2026-0003'),/Balance due \$40\.00/);
      // 6.21: held only by a balance, the status says so (not Accela's "Ready").
      assert.equal(await p.locator('.rec[data-record-id="ISS-2026-0003"] .track.on-line .st-pill').innerText(),'Balance due');
      assert.equal(await p.locator('.rec[data-record-id="ISS-2026-0001"] .track.on-line .st-pill').innerText(),'Ready');
      assert.match(await p.locator('#cardsArea').innerText(),/Needs verification/);
      // These records do not occur in the main report: Full details must
      // still use their own issuance evidence, not its missing stage flag.
      await (await openDetails(p.locator('.rec[data-record-id="ISS-2026-0001"]'))).click();
      assert.match(await p.locator('#drawer .dr-record').innerText(),/Permit Issuance\s+Ready to issue/);
      await p.locator('#drawerClose').click();
      await (await openDetails(p.locator('.rec[data-record-id="ISS-2026-0002"]'))).click();
      assert.match(await p.locator('#drawer .dr-record').innerText(),/Permit Issuance\s+At Permit Issuance; needs verification/);
      await p.locator('#drawerClose').click();
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'ISS-2026-0001');
    });

    await scenario("No-review issuance: lists only permits whose reviews are all Not Required; they stay in Issuance; saved view reopens", async p=>{
      const row=(id,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" AssignedTo="Counter Staff" Address="'+id.slice(-2)+' EXAMPLE ST" Balance="0.00" FeeItems="2" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" '+(extra||'')+' />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('NRI-2026-0001','NoReview="Y"')+row('NRI-2026-0002','NoReview="Y" Balance="15.00"').replace('Balance="0.00" ','')+
        row('ISS-2026-0003')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,3);
      await openNoReview(p);await count(p,2);
      const ids=await p.locator('.rec:not(.hidden)').evaluateAll(els=>els.map(e=>e.getAttribute('data-record-id')).sort());
      assert.deepEqual(ids,['NRI-2026-0001','NRI-2026-0002']);
      assert.doesNotMatch(await p.locator('.rec[data-record-id="NRI-2026-0001"]').innerText(),/every fee invoiced/);
      assert.match(await p.locator('.rec[data-record-id="NRI-2026-0002"]').innerText(),/Balance due \$15\.00/);
      await (await openDetails(p.locator('.rec[data-record-id="NRI-2026-0001"]'))).click();
      assert.match(await p.locator('#drawer').innerText(),/No plan review needed/);
      await p.locator('#drawerClose').click();
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,1);
      await p.locator('#saveFiltersBtn').click();
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=noreview]').isChecked(),true);
      await count(p,1);
      // 6.21: no tab of its own; Issuance's tab shows selected and the Queue
      // names it. Choosing another queue returns to Issuance.
      assert.equal(await p.locator('input[name=rt][value=noreview]').locator('..').isVisible(),false);
      assert.match(await p.locator('input[name=rt][value=issue]').locator('..').getAttribute('class'),/is-current/);
      assert.equal(await p.locator('#queuePreset').inputValue(),'view:noreview');
      await p.locator('#queuePreset').selectOption('all');
      assert.equal(await p.locator('input[name=rt][value=issue]').isChecked(),true);
      assert.equal(await p.locator('#queuePreset option[value="view:noreview"]').evaluate(o=>o.hidden),false);
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      assert.equal(await p.locator('#queuePreset option[value="view:noreview"]').evaluate(o=>o.hidden),true);
    });

    await scenario("queue view transitions do not leak the outgoing queue into the next visit", async p=>{
      const row=(id,who)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" AssignedTo="'+who+'" NoReview="Y" Balance="0" FeeItems="1" FeeNew="0" Holds="0" OtherOpenCount="0" />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection>'+
        row('NRI-2099-0001','Example Counter')+row('NRI-2099-0002','Example Other')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await openNoReview(p);await count(p,2);
      await p.locator('#queuePreset').selectOption('mine');
      await p.locator('#myReviewer').selectOption('Example Counter');await count(p,1);
      await p.locator('#queuePreset').selectOption('view:noreview');
      assert.equal(await p.locator('.rec:not(.hidden)').count(),2,'No-review queue must not inherit Mine from the exit action');
      assert.doesNotMatch(await p.locator('#activeFilterChips').innerText(),/Queue:/);
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      assert.equal(await p.locator('#queuePreset').inputValue(),'mine','parent queue survives the child-view transition');
      await count(p,1);
      await p.locator('#queuePreset').selectOption('view:noreview');await count(p,2);
      await p.locator('#saveFiltersBtn').click();
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,2);
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,2);
      assert.equal(await p.locator('#queuePreset').inputValue(),'view:noreview');
    });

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

    await scenario("Issued permits (S1 trial): lists issued permits as records, cards by recency, Full details, saved view reopens", async p=>{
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
      // 6.46: the six queues are the view's cards; the age cards are gone.
      assert.equal(await p.locator('#queueChips .queue-card').count(),6);
      assert.match(await p.locator('#queueChips').innerText(),/About To Expire/);
      assert.equal(await p.locator('#cardsArea').isVisible(),false);
      assert.doesNotMatch(await p.locator('body').innerText(),/Issued in the last 30 days/);
      assert.match(await p.locator('.rec[data-record-id="ISD-2026-0002"]').innerText(),/Balance due \$40\.00/);
      assert.doesNotMatch(await p.locator('.rec[data-record-id="ISD-2026-0001"]').innerText(),/Not Yet Assigned/);
      // Issued permits are not review work: they are absent from the review views.
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      assert.equal(await p.locator('.rec[data-record-id="ISD-2026-0001"]:not(.hidden)').count(),0);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,3);
      await (await openDetails(p.locator('.rec[data-record-id="ISD-2026-0001"]'))).click();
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

    await scenario("Issued permits (6.33): contacts load with the view; Full details lists completed inspections, with Try again", async p=>{
      const day=new Date().toISOString().slice(0,10);
      const row=id=>'<Details RecordID="'+id+'" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>';
      const issued='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+
        row('ISD-2026-0101')+row('ISD-2026-0102')+'</Details_Collection></Issued></Report>';
      const contacts='<Report xmlns="DashboardIssuedContacts" Name="DashboardIssuedContacts" DashboardSource="database"><Contacts><Details_Collection>'+
        '<Details RecordID="ISD-2026-0101" Kind="professional" ContactType="Contractor" Business="Example Builders LLC" Phone="6085550101" Email="pat@example.com" SortOrder="1"/>'+
        '<Details RecordID="ISD-2026-0101" Kind="application" ContactType="Application contact" Name="Lee Placeholder" Email="lee@example.com" SortOrder="4"/>'+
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
      assert.match(panel,/Professionals and contacts[\s\S]*Example Builders LLC \(Contractor\)[\s\S]*Application contact[\s\S]*Lee Placeholder/);
      await rec.locator('.cbtn').click();
      assert.equal(asked.length,0);                      // inspections wait for Full details
      await (await openDetails(rec)).click();
      const sec=p.locator('#drawer [data-section=inspections]');
      await sec.locator('table.insp-table').waitFor();
      assert.deepEqual(asked,['ISD-2026-0101']);
      const text=await sec.innerText();
      assert.match(text,/Inspections/);
      assert.match(text,/10\/22\/2026[\s\S]*Example Footing[\s\S]*Pat Inspector[\s\S]*Approved[\s\S]*Looks good/);
      assert.ok(text.indexOf('Looks good')<text.indexOf('Gate locked'),'newest first');
      assert.equal(await sec.locator('.st-pill.st-warn').innerText(),'No Access');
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
      assert.match(await p.locator('#genTimeMeta').innerText(),/1 permit\b/);
      await p.locator('#metricsBtn').click();assert.match(await p.locator('#metricsPanel').innerText(),/Each record appears once/);
      assert.doesNotMatch(await p.locator('#metricsPanel').innerText(),/needs review|review done|holding these/i);assert.equal(history,0);
      await p.locator('#metricsBtn').click();await p.locator('.details-btn').click();
      // 6.36: an issued permit's Full details leads with Inspections (no Reviews table).
      assert.match(await p.locator('#drawerBody').innerText(),/Inspections/);assert.doesNotMatch(await p.locator('#drawerBody').innerText(),/Not applicable/);await p.keyboard.press('Escape');
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);assert.equal(tasks,0);
    });

    await scenario("no-review queue includes absent-task workflows with distinct evidence, readiness and schema coverage", async p=>{
      let schema='3',include=true;
      const row=(id,reason,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview="Y" NoReviewReason="'+reason+'" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" '+(extra||'')+' />';
      await p.route('**/db/issuance.xml',r=>{
        let rows=row('NRI-NONE','no_tasks')+row('NRI-EXPLICIT','not_required').replace('FeeNew="0"','FeeNew="1"')+row('NRI-BALANCE','no_tasks').replace('Balance="0"','Balance="25"')+row('ISS-REVIEWED','').replace('NoReview="Y"','NoReview=""');
        if(!include)rows=rows.replace('RecordID="NRI-NONE" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview="Y"','RecordID="NRI-NONE" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview=""');
        return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Schema':schema,'X-Dashboard-Freshness':'live'},body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection>'+rows+'</Details_Collection></Report>'});
      });
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await openNoReview(p);await count(p,3);
      const none=p.locator('.rec[data-record-id="NRI-NONE"]');await none.locator('.details-btn').click();
      assert.match(await p.locator('#drawerBody').innerText(),/No Plan Review or Zoning Review tasks are reported/);
      assert.doesNotMatch(await p.locator('#drawerBody').innerText(),/every Plan Review.*Not Required/);await p.keyboard.press('Escape');
      const explicit=p.locator('.rec[data-record-id="NRI-EXPLICIT"]');await explicit.locator('.details-btn').click();
      assert.match(await p.locator('#drawerBody').innerText(),/every Plan Review.*Not Required/s);await p.keyboard.press('Escape');
      assert.match(await explicit.innerText(),/assessed but not invoiced/);
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,1);
      assert.equal(await none.isVisible(),true);
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,3);
      include=false;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,2);
      schema='1';await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await count(p,2);
      assert.match(await p.locator('#sourceBanner').innerText(),/cannot confirm full coverage/);
    });

    await scenario("issuance scope excludes non-building metadata and completed stages in both queues", async p=>{
      const row=(id,type,done='N',nr='Y')=>'<Details RecordID="'+id+'" Task="Permit Issuance" RecordGroup="Permitting" RecordType="'+type+'" Active="Y" Complete="'+done+'" NoReview="'+nr+'" NoReviewReason="no_tasks" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection>'+
        row('BLD-2099-00100','Building')+row('ZON-2099-00101','Zoning','N','')+
        row('PERTEM-2099-00102','Temporary Encroachment')+row('BLD-2099-00103','Temporary')+
        row('BLD-2099-00104','Building','Y')+'</Details_Collection></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Schema':'3','X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,2);
      assert.deepEqual(await p.locator('.rec:not(.hidden)').evaluateAll(es=>es.map(e=>e.getAttribute('data-record-id')).sort()),['BLD-2099-00100','ZON-2099-00101']);
      await openNoReview(p);await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'BLD-2099-00100');
    });

    await scenario("no-review detail provenance follows live, failed-refresh and downloaded evidence", async p=>{
      const id='NRI-TEST-PROVENANCE';let fail=false;
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection><Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="2" Task="Permit Issuance" NoReview="Y" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" /></Details_Collection></Report>';
      await p.route('**/db/issuance.xml',r=>fail?r.fulfill({status:503,body:'Synthetic unavailable'}):r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await openNoReview(p);await count(p,1);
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
      // Zoning only: since 6.45 a permit listed under Building Code is left out of Ready To Issue.
      const main='<Details RECORD_ID="'+id+'" ZoningReview_STATUS="Approved" ACTIVE_WORKFLOW="Permit Issuance" T_ID1="26CAP" T_ID2="00000" T_ID3="00011" />';
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',main+'</Details_Collection>')}));
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection><Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Balance="0" FeeNew="0" Holds="0" OtherOpenCount="0" AccelaID1="26CAP" AccelaID2="00000" AccelaID3="00099" /></Details_Collection></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const rec=p.locator('.rec[data-record-id="'+id+'"]');
      assert.equal(await rec.getAttribute('data-zon-sub'),'Needs verification');
      await p.locator('input[name=rt][value=issue]').locator('..').click();await count(p,1);
      assert.match(await rec.innerText(),/Sources disagree/);
      await (await openDetails(rec)).click();
      assert.match(await p.locator('#drawer').innerText(),/Sources disagree/);
      assert.doesNotMatch(await p.locator('#drawer .dr-record').innerText(),/Ready to issue/);
      await p.locator('#drawerClose').click();
      await p.locator('.f-cat[value="Permit Ready To Issue"]').locator('..').click();await count(p,0);
    });

    await scenario("latency review: Metrics jumps draw a capped review record", async p=>{
      const rows=[];for(let i=0;i<1005;i++) rows.push('<Details RECORD_ID="BLD-2099-'+(7100+i)+'" PlanReview_STATUS="Assigned for Review" PlanReview_ACTION_BY_NAME_FML="Example Reviewer"/>');
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:'<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'+rows.join('')+'</Details_Collection></Tablix1></Report>'}));
      await p.goto(origin);await count(p,1005);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      const id=await p.locator('#list > .rec.rec-capped').last().getAttribute('data-record-id');
      await p.locator('#metricsBtn').click();
      await p.locator('.m-drill[data-rev="Example Reviewer"][data-bucket="ours"]').click();
      await p.locator('.m-jump[data-id="'+id+'"]').click();
      const row=p.locator('.rec[data-record-id="'+id+'"]');
      assert.equal(await row.isVisible(),true);
      assert.equal(await row.evaluate(r=>document.activeElement===r),true);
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

    await scenario("latency review: queue counts invalidate after the summary fails without new rows", async p=>{
      const day=new Date().toISOString().slice(0,10);let fail=false;
      const root=(name,rows)=>'<Report xmlns="'+name+'" Name="'+name+'" DashboardSource="database"><Details_Collection>'+rows+'</Details_Collection></Report>';
      await p.route('**/db/issued.xml',r=>r.fulfill({contentType:'application/xml',body:root('DashboardIssuedPermits','<Details RecordID="ISD-2099-7300" IssuedDate="'+day+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>')}));
      await p.route('**/db/issued_inspections.xml',r=>r.fulfill(fail?{status:503,body:'Synthetic failure'}:{contentType:'application/xml',body:root('DashboardIssuedInspections','<Details RecordID="ISD-2099-7300" InspectionsDone="0" InspectionsPending="0"/>')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=issued]').locator('..').click();await count(p,1);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('[data-queue-view=needinsp] .card-n').innerText(),'0');
      fail=true;await p.locator('#refreshBtn').click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('[data-queue-view=needinsp] .card-n').innerText(),'…');
    });

    await scenario("6.46: issued rows only in the Issued views; Refresh and My work leave the issued queries alone; Show more", async p=>{
      const day=new Date().toISOString().slice(0,10);
      const rows=[];for(let i=0;i<1005;i++){const date=new Date(day);date.setUTCDate(date.getUTCDate()-i);rows.push('<Details RecordID="ISD-2026-'+String(5000+i)+'" IssuedDate="'+date.toISOString().slice(0,10)+'" RecordGroup="Permitting" RecordType="Building" Status="Issued"/>');}
      const body='<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'+rows.join('')+'</Details_Collection></Issued></Report>';
      const hits={issued:0,contacts:0,insp:0};
      await p.route('**/db/issued.xml',r=>{hits.issued++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'3'},body});});
      await p.route('**/db/issued_contacts.xml',r=>{hits.contacts++;return r.fulfill({status:404,body:'no'});});
      await p.route('**/db/issued_inspections.xml',r=>{hits.insp++;return r.fulfill({status:404,body:'no'});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      // My work follows review tasks: opening it does not fetch the issued list.
      await p.locator('#workCenterBtn').click();await p.waitForSelector('#workCenter:not(.hidden)');
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits.issued,0);
      await p.locator('#workCenterBtn').click();
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1000);
      assert.equal(hits.issued,1);
      // At most 1,000 rows are drawn; the rest wait behind Show more.
      assert.match(await p.locator('#listMore').innerText(),/first 1,000 of 1,005/);
      assert.equal(await p.locator('#list .rec-shell').count(),5,'unopened row bodies have not been constructed');
      const laterId=await p.locator('#list .rec.rec-capped').last().getAttribute('data-record-id');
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
      const cappedId=await p.locator('#list .rec.rec-capped').last().getAttribute('data-record-id');
      await p.locator('.rec:not(.hidden):not(.rec-capped) .age').first().click();
      assert.equal(await p.locator('.rec[data-record-id="'+cappedId+'"] .details-btn').isVisible(),true,'sorting draws the first batch in its new order');
      await p.locator('#listMoreBtn').click();
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1005);
      assert.equal(await p.locator('#listMore').isVisible(),false);
      // Back in Building Code the issued rows are not on the page at all, and
      // a Refresh leaves the issued queries alone...
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await p.waitForFunction(()=>!document.querySelector('.rec[data-record-id^="ISD-2026-5"]'));
      await p.locator('#refreshBtn').click();await p.waitForTimeout(300);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits.issued,1);
      // ...until Issued permits is opened again, which reloads it.
      await p.locator('input[name=rt][value=issued]').locator('..').click();
      await p.waitForFunction(()=>document.querySelectorAll('.rec:not(.hidden):not(.rec-capped)').length===1000);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits.issued,2);
    });

    await scenario("6.51: Online Permits shows Intake, Needs Information and Ready To Issue chips; intake has its own source, the record status and one entry per contact", async p=>{
      const body=fs.readFileSync(path.join(root,'tests','fixtures','intake_report.xml'),'utf8');
      let hits=0;
      await p.route('**/db/intake.xml',r=>{hits++;return r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live','X-Dashboard-Schema':'1'},body});});
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits,0,'not loaded with Building Code');
      const tab=p.locator('input[name=rt][value=issue]').locator('..');
      assert.equal((await tab.innerText()).trim(),'Online Permits');
      await tab.click();
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(hits,1,'the Online Permits tab loads the intake source for its chips');
      const chip=id=>p.locator('#queueChips [data-queue-view="'+id+'"]');
      await p.waitForFunction(()=>/^1\s*Intake/.test((document.querySelector('#queueChips [data-queue-view=intake]')||{}).innerText||''));
      assert.deepEqual((await p.locator('#queueChips [data-queue-view]').allInnerTexts()).map(t=>t.replace(/^[\d\u2026]+\s*/,'')),
        ['Intake','Needs Information','Ready To Issue','No review needed (trial)','Left at Intake']);
      assert.match(await chip('needinfo').innerText(),/^3/);
      assert.equal(await chip('issue').getAttribute('aria-pressed'),'true');
      assert.equal(await p.locator('.rec[data-record-id="BLDRES-2099-00201"]:not(.hidden)').count(),0);
      await chip('intake').click();await count(p,1);
      assert.equal(await p.locator('input[name=rt][value=intake]').isChecked(),true);
      assert.match(await tab.getAttribute('class'),/is-current/);
      const card=cat=>p.locator('.card[data-cat="'+cat+'"]');
      assert.match(await card('Needs Review').innerText(),/1[\s\S]*New submissions/);
      const r1=p.locator('.rec[data-record-id="BLDRES-2099-00201"]');
      assert.match(await r1.innerText(),/New submission/);
      assert.match(await r1.innerText(),/Contact/);
      // 6.53: the intake emails, and the daily counts in Metrics.
      await r1.locator('.cbtn').click();await r1.locator('.tmpl-toggle').click();
      assert.deepEqual((await r1.locator('.tmpl-opt:visible').allInnerTexts()).map(s=>s.trim()),['In Line For Review','Blank email']);
      await r1.locator('.cbtn').click();
      await p.locator('#metricsBtn').click();
      assert.match(await p.locator('#metricsPanel').innerText(),/Daily counts on this computer[\s\S]*Left at Intake: 1/);
      assert.deepEqual(Object.values(await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-intake-trend')))),[[1,3,1]]);
      await p.locator('#metricsBtn').click();
      await chip('needinfo').click();await count(p,3);
      assert.match(await card('Revisions Needed').innerText(),/3[\s\S]*Needs Information/);
      await (await openDetails(p.locator('.rec[data-record-id="BLDRES-2099-00202"]'))).click();
      const sec=p.locator('#drawer [data-section=intake]');
      assert.match(await sec.innerText(),/Add'l Info Req'd[\s\S]*Pending Payment[\s\S]*Need site plan/);
      await p.locator('#drawerClose').click();
      await chip('intakeother').click();await count(p,1);
      assert.match(await p.locator('.rec[data-record-id="BLDRES-2099-00204"]').innerText(),/Record status Withdrawn/);
      // Back to Ready To Issue: the intake records are not listed there.
      await chip('issue').click();
      assert.equal(await p.locator('input[name=rt][value=issue]').isChecked(),true);
      assert.equal(await p.locator('.rec[data-record-id="BLDRES-2099-00201"]:not(.hidden)').count(),0);
      // The Queue list still offers every queue by name.
      assert.equal(await p.locator('#queuePreset option[value="view:intake"]').textContent(),'Intake');
      await p.locator('#queuePreset').selectOption('view:intake');await count(p,1);
      await p.locator('input[name=rt][value=plan]').locator('..').click();await count(p,4);
      assert.equal(await p.locator('.rec[data-record-id^="BLD"][data-record-id$="-00201"]').count(),0);
    });

    await scenario("6.45: reviewer names and status cards follow the view; Ready To Issue leaves out Building Code permits", async p=>{
      const main=(id, review)=>'<Details RECORD_ID="'+id+'" ADDR_LINE="9 Example St" DESCRIPTION="Porch" Intake_STATUS_DATE="2026-11-02T00:00:00" BALANCE_DUE="0" ACTIVE_WORKFLOW="Permit Issuance" '+review+' />';
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',
        main('BLDRES-2026-0951','PlanReview_STATUS="Approved" ZoningReview_STATUS="Approved"')+main('ZONRES-2026-0952','ZoningReview_STATUS="Approved"')+'</Details_Collection>')}));
      const row=(id)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" Address="9 EXAMPLE ST" Balance="0.00" FeeItems="1" FeeNew="0" FeeNewAmount="0" Holds="0" OtherOpenCount="0" />';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},
        body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+row('BLDRES-2026-0951')+row('ZONRES-2026-0952')+'</Details_Collection></Issuance></Report>'}));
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
      // Zoning: no At Permit Issuance card. Historic: no Has approved tasks or Permit Ready To Issue.
      await p.locator('input[name=rt][value=zon]').locator('..').click();
      assert.equal(await p.locator('.card[data-cat="Permit Ready To Issue"]').isVisible(), false);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      assert.equal(await p.locator('.card[data-cat="Permit Ready To Issue"]').isVisible(), false);
      assert.equal(await p.locator('.card[data-cat="Approved \u2013 Awaiting Other Review"]').isVisible(), false);
      // Ready To Issue: the permit Building Code lists is left out.
      await p.locator('input[name=rt][value=issue]').locator('..').click();
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="ZONRES-2026-0952"]:not(.hidden)'));
      assert.equal(await p.locator('.rec[data-record-id="BLDRES-2026-0951"]').isVisible(), false);
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="BLDRES-2026-0951"]:not(.hidden)'));
    });

    await scenario("R1: other views say Ready to issue only with the Issuance evidence, and lose it with the clock", async p=>{
      await p.clock.install({time:new Date('2026-12-08T14:00:00Z')});
      const main=(id)=>'<Details RECORD_ID="'+id+'" ADDR_LINE="9 Example St" DESCRIPTION="Porch" Intake_STATUS_DATE="2026-11-02T00:00:00" BALANCE_DUE="0" ACTIVE_WORKFLOW="Permit Issuance" PlanReview_STATUS="Approved" ZoningReview_STATUS="Approved" />';
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>',main('BLDRES-2026-0901')+main('BLDRES-2026-0902')+'</Details_Collection>')}));
      const row=(id,extra)=>'<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" StatusDate="2026-12-01T00:00:00" AssignedTo="Counter Staff" Address="9 EXAMPLE ST" Balance="0.00" FeeItems="2" '+(extra||'FeeNew="0" FeeNewAmount="0"')+' Holds="0" OtherOpenCount="0" />';
      const body='<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>'+
        row('BLDRES-2026-0901')+row('BLDRES-2026-0902','FeeNew="1" FeeNewAmount="80.00"')+'</Details_Collection></Issuance></Report>';
      await p.route('**/db/issuance.xml',r=>r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body}));
      await p.goto(origin);await p.waitForSelector('.rec[data-record-id="BLDRES-2026-0901"]',{state:'attached'});
      // Building Code asks for the issuance queue too, so its verdict is the same one.
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="BLDRES-2026-0901"]').getAttribute('data-plan-sub')==='Ready to issue');
      const sub=id=>p.locator('.rec[data-record-id="'+id+'"]').getAttribute('data-plan-sub');
      assert.equal(await sub('BLDRES-2026-0902'),'Needs verification');
      await (await openDetails(p.locator('.rec[data-record-id="BLDRES-2026-0902"]'))).click();
      const drawer=await p.locator('#drawer').innerText();
      assert.doesNotMatch(drawer,/Ready to issue/);assert.match(drawer,/not invoiced/);
      await p.keyboard.press('Escape');
      // Four hours on with nothing reloaded: the claim is withdrawn everywhere.
      await p.clock.fastForward('04:01:00');
      await p.waitForFunction(()=>document.querySelector('.rec[data-record-id="BLDRES-2026-0901"]').getAttribute('data-plan-sub')==='Needs verification');
      await (await openDetails(p.locator('.rec[data-record-id="BLDRES-2026-0901"]'))).click();
      assert.doesNotMatch(await p.locator('#drawer').innerText(),/Ready to issue/);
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

    await scenario("R1: My work handoffs require current financial evidence and clear after a failed refresh", async p=>{
      const id='BLDRES-2026-0991';let ready=false,fail=false;
      await p.route('**/ssrs.xml',r=>r.fulfill({contentType:'application/xml',body:xml.replace('</Details_Collection>','<Details RECORD_ID="'+id+'" PlanReview_STATUS="Approved" ACTIVE_WORKFLOW="Permit Issuance" /></Details_Collection>')}));
      await p.route('**/db/issuance.xml',r=>fail?r.fulfill({status:503,body:'Synthetic outage'}):r.fulfill({contentType:'application/xml',headers:{'X-Dashboard-Freshness':'live'},body:'<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Details_Collection><Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="'+id+'" ProcessId="1" StepId="9" Task="Permit Issuance" Balance="0" FeeNew="'+(ready?'0':'1')+'" Holds="0" OtherOpenCount="0" /></Details_Collection></Report>'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();await p.locator('[data-work-bucket=all]').click();
      const card=p.locator('[data-work-record="'+id+'"]');
      assert.match(await card.innerText(),/not invoiced/);assert.equal(await card.locator('.work-handoff').count(),0);
      ready=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await card.locator('.work-handoff').waitFor();assert.match(await card.innerText(),/Ready for Permit issuance/);
      fail=true;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await card.locator('.work-handoff').count(),0);assert.doesNotMatch(await card.innerText(),/Ready for Permit issuance/);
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
      assert.match(await p.locator('#genTimeMeta').innerText(),/5 permits/);
      await p.locator('input[name=section][value=lct]').locator('..').click();
      await count(p,1);
      const rec=p.locator('.rec:not(.hidden)');
      assert.equal(await rec.getAttribute('data-record-id'),'TEST-2026-9101');
      assert.equal(lifecycleHits,1);
      assert.match(await p.locator('#genTimeMeta').innerText(),/1 record/);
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
      // Full details: the registered section, keyboard close returns focus.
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
      assert.match(await p.locator('#genTimeMeta').innerText(),/1 record/);
      await p.locator('input[name=section][value=lcu]').locator('..').click();await count(p,1);
      assert.equal(await p.locator('.rec:not(.hidden)').getAttribute('data-record-id'),'TEST-2026-9202');
      assert.match(await p.locator('#genTimeMeta').innerText(),/1 record/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      assert.match(await p.locator('#drawer').innerText(),/TEST-2026-9202/);
      await p.locator('#drawerClose').click();
      await p.locator('#metricsBtn').click();
      assert.doesNotMatch(await p.locator('#metricsPanel').innerText(),/2 records|2 permits/);
    });

    await scenario("Review history loads only when Metrics opens, once, with definitions and attribution", async p=>{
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
      assert.doesNotMatch(await p.locator('#mHistory').innerText(),/figures cover the whole period|No Plan Review history|not decided yet/);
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

    await scenario("Review history failure is shown in the panel with a retry, and the rest of Metrics works", async p=>{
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

    await scenario("6.26: no Other reviews view; task rows for a permit no report lists add nothing", async p=>{
      const extra='<Details RecordID="OTH-2026-0003" ProcessId="7" StepId="13" Task="Plan Review" Active="Y" Complete="N" AssignedTo="Other Reviewer" AssignedDept="Building" Address="13 EXAMPLE ST" />';
      await p.route('**/db/tasks.xml',r=>r.fulfill({contentType:'application/xml',body:tasksXml.replace('</Details_Collection>',extra+'</Details_Collection>')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('input[name=rt][value=other]').count(),0);
      assert.equal(await p.locator('.rec[data-record-id="OTH-2026-0003"]').count(),0);
      assert.equal(await p.locator('.src-badge[data-report=tasks]').getAttribute('data-state'),'current');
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
      assert.match(await rec.innerText(),/Assigned to:\s*Casey Owner/);
      await p.unroute('**/db/tasks.xml');
      await p.route('**/db/tasks.xml',r=>r.fulfill({status:502,contentType:'text/plain',body:'database unavailable'}));
      await p.reload();await count(p,4);
      const row=p.locator('.rec[data-record-id="TEST-2026-0002"]');
      // 6.15: the line shows the name only; "Last action by" is the hover text and the label read aloud.
      assert.match(await row.innerText(),/Last action by:\s*Pat Reviewer/);assert.doesNotMatch(await row.innerText(),/Assigned to:/);
      assert.match(await row.locator('.track.on-line .trk-who').getAttribute('title'),/^Last action by: Pat Reviewer/);
      assert.equal(await row.locator('.track.on-line .trk-who .visually-hidden').evaluate(e=>e.getBoundingClientRect().width<=1),true);
      await row.getByText('Full details').click();
      assert.match(await p.locator('#drawer').innerText(),/Not reported\s*\(last action by Pat Reviewer\)/);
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
    await scenario("refresh removal returns row focus to a visible search control",async p=>{
      let remove=false;await p.route('**/ssrs.xml',r=>r.fulfill({body:remove?xml.replace(/<Details RECORD_ID="TEST-2026-0002"[^>]*\/>/g,''):xml,contentType:'application/xml'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('.rec[data-record-id="TEST-2026-0002"] .addr').focus();
      remove=true;await p.evaluate(()=>document.getElementById('refreshBtn').click());await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#q').evaluate(el=>el===document.activeElement),true);
    });

    await scenario("displayed search phrases and closed Land Use counts agree with visible work",async p=>{
      await p.route('**/landuse.xml',r=>r.fulfill({body:'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks"><Details RecordId="LNDUSE-2026-88881" RecordStatus="Closed" Task="Closed Type" AssignedTo="Closed Planner" TaskStatus="In Review" IsActive="Y" IsComplete="N"/><Details RecordId="LNDUSE-2026-88882" RecordStatus="Open" Task="Open Type" AssignedTo="Open Planner" TaskStatus="Plans Not Received" IsActive="Y" IsComplete="N"/></Report>',contentType:'application/xml'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#q').fill('Revisions Needed');await count(p,1);await p.locator('#q').fill('Waiting To Be Assigned');assert.ok(await p.locator('.rec:not(.hidden)').count()>0);
      await p.locator('#q').fill('');await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,1);
      assert.match(await p.locator('#genTimeMeta').innerText(),/1 record/);assert.doesNotMatch(await p.locator('#landTaskType').innerText(),/Closed Type/);
      await p.locator('#metricsBtn').click();assert.doesNotMatch(await p.locator('#metricsPanel').innerText(),/Closed Planner/);
      await openSupport(p);await p.locator('#manualLoadBtn').click();assert.match(await p.locator('#openLandUseReportLink').getAttribute('href'),/Land/);
    });

    await scenario("large reports keep late search matches, old Land Use readiness and full print content",async p=>{
      const data=require('./performance_audit.cjs').synthetic(1200);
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

    await scenario("two windows preserve different notes, detect same-record conflicts and recover drafts", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();await p.locator('[data-work-bucket=all]').click();
      const other=await p.context().newPage();
      await other.route('**/ssrs.xml',r=>r.fulfill({body:xml,contentType:'application/xml'}));await other.route('**/historic.xml',r=>r.fulfill({status:404,body:'offline'}));await other.route('**/landuse.xml',r=>r.fulfill({status:404,body:'offline'}));
      await other.goto(origin);await other.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await other.locator('[data-work-bucket=all]').click();
      async function edit(page,id,note){const card=page.locator('[data-work-record="'+id+'"]');if(!await card.locator('details').getAttribute('open'))await card.locator('summary').click();await card.locator('[name=note]').fill(note);await card.locator('button[type=submit]').click();}
      await edit(p,'TEST-2026-0002','First window');await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      await edit(other,'TEST-2026-0003','Second window');await other.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      const stored=await other.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')));assert.equal(stored.personal['TEST-2026-0002'].note,'First window');assert.equal(stored.personal['TEST-2026-0003'].note,'Second window');
      await edit(other,'TEST-2026-0002','Competing draft');await other.waitForFunction(()=>document.getElementById('workStorage').textContent.includes('Another window'));
      assert.equal(await other.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).personal['TEST-2026-0002'].note),'First window');
      await other.locator('#workReload').click();await other.locator('[data-work-bucket=all]').click();assert.equal(await other.locator('[data-work-record="TEST-2026-0002"] [name=note]').inputValue(),'Competing draft');
      await other.close();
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
        await openDisplay(p);await p.locator('input[name=density][value=comfortable]').locator('..').click();
        await p.locator('#workCenterBtn').click();
        await p.waitForFunction(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).open===false);
      }
    });

    await scenario("data checks cover report gaps, filter evidence and open affected records", async p=>{
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks"><Details RecordId="LNDUSE-2026-77771" Task="Agency Review" TaskStatus="Approved" AssignedTo="" IsActive="Y" IsComplete="N"/><Details RecordId="LNDUSE-2026-77772" Task="Other Review" TaskStatus="Strange Status" AssignedTo="Other Planner" IsActive="Y"/></Report>'}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      await p.locator('[data-work-bucket=quality]').click();assert.match(await p.locator('#workBody').innerText(),/independent of your selected name/);
      assert.match(await p.locator('#workBody').innerText(),/77771/);assert.match(await p.locator('#workBody').innerText(),/77772/);
      await p.locator('#workQualityType').selectOption('flags');assert.match(await p.locator('#workBody').innerText(),/completion flag N/);
      await p.locator('#workBody [data-work-record="LNDUSE-2026-77771"] [data-work-act=details]').click();assert.match(await p.locator('#drawerTitle').innerText(),/77771/);await p.locator('#drawerClose').click();
      await p.locator('#workQualityType').selectOption('status');assert.match(await p.locator('#workBody').innerText(),/Strange Status/);
      await p.locator('#workSearch').fill('no matching issue');assert.match(await p.locator('#workBody').innerText(),/No matching checks/);
      await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    });

    await scenario("workload counts drill into exact tasks, compact rows and record return", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();
      assert.match(await p.locator('#workFreshness').innerText(),/incomplete/);
      await p.locator('#workTabTeam').click();const row=p.locator('[data-work-staff="Pat Reviewer"]').first();
      await row.locator('[data-work-count=action]').click();
      assert.equal(await p.locator('#workBody [data-work-record]').count(),1);
      assert.match(await p.locator('#workBody').innerText(),/Pat Reviewer/);
      await p.locator('#workLayout').selectOption('table');assert.equal(await p.locator('.work-compact').count(),1);
      await p.locator('#workBody [data-work-act=details]').click();await p.locator('#drawerClose').click();
      assert.equal(await p.locator('#workBody [data-work-act=details]').evaluate(el=>el===document.activeElement),true);
      await p.locator('#workTabChanges').focus();await p.keyboard.press('ArrowRight');assert.equal(await p.locator('#workTabTeam').getAttribute('aria-selected'),'true');
      await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    });
    await scenario("personal backup restore is reviewed, preserves conflicts and surfaces due reminders", async p=>{
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);await p.locator('#workCenterBtn').click();
      const backup={format:'permit-dashboard-personal',version:1,person:'Pat Reviewer',personal:{'TEST-2026-0002':{watch:true,doing:false,followup:'2020-01-01',note:'Private original'}}};
      const upload=async value=>p.locator('#workImport').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
      await upload(backup);await p.locator('#workImportApply').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('backup restored'));assert.match(await p.locator('#workDue').innerText(),/1 personal follow-ups/);
      await p.locator('#workDue button').click();assert.equal(await p.locator('#workBody [data-work-record]').count(),1);
      backup.personal['TEST-2026-0002'].note='Replacement';await upload(backup);await p.locator('#workImportApply').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('backup restored'));
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).personal['TEST-2026-0002'].note),'Private original');
      await upload(backup);await p.locator('#workImportReplace').check();await p.locator('#workImportApply').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('backup restored'));
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-work-v1')).personal['TEST-2026-0002'].note),'Replacement');
      const downloadPromise=p.waitForEvent('download');await p.locator('#workExport').click();const download=await downloadPromise;
      const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(exported.personal['TEST-2026-0002'].note,'Replacement');assert.equal(exported.sources,undefined);
      await upload(backup);await p.locator('#workImportPreview').waitFor({state:'visible'});await p.locator('#workImportCancel').click();
      await upload(backup);await p.locator('#workImportPreview').waitFor({state:'visible'});await p.locator('#workImportCancel').click();
      await upload({bad:true});await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('Invalid backup'));assert.equal(await p.locator('#workImportPreview').isVisible(),false);
    });

    await scenario("daily work spans reports, persists personal tracking and exposes team workload", async p => {
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:fs.readFileSync(path.join(root,'tests/fixtures/land_use_report.xml'),'utf8')}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();
      await p.locator('#workPerson').selectOption({label:'Pat Reviewer'});
      assert.match(await p.locator('#workSummary').innerText(),/actionable tasks across/);
      await p.locator('[data-work-bucket=all]').click();
      const card=p.locator('.work-record[data-work-record]').first();
      const id=await card.getAttribute('data-work-record');
      await card.locator('summary').click();
      await card.locator('[name=watch]').check();await card.locator('[name=doing]').check();
      await card.locator('[name=followup]').fill('2026-12-04');
      await card.locator('[name=note]').fill('<img src=x onerror=alert(1)> call applicant');
      await card.locator('button[type=submit]').click();
      await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      assert.match(await p.locator('#workMessage').innerText(),/saved/);
      await p.reload();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#workCenter').isVisible(),true);
      assert.equal(await p.locator('#workPerson').inputValue(),'Pat Reviewer');
      await p.locator('[data-work-bucket=watch]').click();
      assert.equal(await p.locator('.work-record[data-work-record]').count(),1);
      assert.match(await p.locator('#workBody').innerText(),/Personal.*in progress/);
      await p.locator('#workBody summary').click();assert.equal(await p.locator('#workBody [name=note]').inputValue(),'<img src=x onerror=alert(1)> call applicant');
      assert.equal(await p.locator('#workBody img').count(),0);
      await p.locator('#workBody [name=note]').fill('Unsaved draft during refresh');
      await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#workBody [name=note]').inputValue(),'Unsaved draft during refresh');
      await p.locator('#workBody button[type=submit]').click();await p.waitForFunction(()=>document.getElementById('workMessage').textContent.includes('saved for'));
      await p.locator('[data-work-act=details]').click();assert.match(await p.locator('#drawerBody').innerText(),/Next action and team/);await p.locator('#drawerClose').click();
      await p.locator('[data-work-bucket=team]').click();assert.match(await p.locator('#workBody').innerText(),/Staff workload by review task/);
      await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await p.locator('#workTabPersonal').click();await p.locator('[data-work-bucket=followup]').click();assert.match(await p.locator('#workBody').innerText(),/2026-12-04/);
    });
    await scenario("work changes ignore failed refreshes and qualify records that leave a report", async p => {
      let stage=0;
      const report=()=>'<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+(stage===2?'':'<Details RecordId="LNDUSE-2026-88777" TID4="1" TID5="1" Task="Agency Task" IsActive="Y" IsComplete="N" AssignedTo="'+(stage===1?'Sam Planner':'Alex Planner')+'" TaskStatus="In Review"/>')+'</Report>';
      await p.route('**/landuse.xml',r=>stage===3?r.fulfill({status:503,body:'offline'}):r.fulfill({contentType:'application/xml',body:report()}));
      await p.goto(origin);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();
      // 6.29 (PERF1 E): changes are tracked only for the chosen person.
      await p.locator('#workPerson').selectOption({label:'Alex Planner'});
      await p.locator('[data-work-bucket=changes]').click();assert.match(await p.locator('#workBody').innerText(),/No observed changes/);
      stage=1;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#workBody').innerText(),/No longer yours: [^\n]*Sam Planner/);
      await p.locator('#workBody [data-work-act=details]').click();assert.match(await p.locator('#drawerTitle').innerText(),/88777/);await p.locator('#drawerClose').click();
      await p.locator('[data-work-ack]').click();assert.match(await p.locator('#workBody').innerText(),/Acknowledged/);
      // Choosing a name starts a quiet baseline: Sam now holds the task.
      await p.locator('#workPerson').selectOption({label:'Sam Planner'});
      // Alex's acknowledged event stays stored, outside Sam's personal list.
      stage=3;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);assert.equal(await p.locator('#workBody .work-record').count(),0);
      stage=2;await p.locator('#refreshBtn').click();await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      assert.match(await p.locator('#workBody').innerText(),/does not confirm completion/);
      await p.locator('[data-work-act=ack-all]').click();assert.equal(await p.locator('[data-work-ack]').count(),0);
    });

    await scenario("load, review types, search and highlighting", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#q').fill('Garage'); await count(p, 1);
      await p.waitForSelector('mark');
      assert.match(await p.locator('mark').first().innerText(), /garage/i);
      await p.locator('#clear').click(); await count(p, 4);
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

    await scenario("metrics drill-down reveals a filtered-out permit", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#q').fill('no such permit'); await count(p, 0);
      await p.locator('#metricsBtn').click();
      await p.locator('.m-drill[data-rev="Pat Reviewer"][data-bucket="ours"]').click();
      await p.locator('#mDrill .m-jump').click(); await count(p, 4);
      assert.equal(await p.locator('#q').inputValue(), '');
    });
    await scenario("metrics jump also clears a queue preset that hides the permit", async p => {
      await p.goto(origin); await count(p, 4);
      await p.selectOption('#queuePreset', 'unassigned');
      await p.locator('#metricsBtn').click();
      await p.locator('.m-drill[data-rev="Pat Reviewer"][data-bucket="ours"]').click();
      const id = await p.locator('#mDrill .m-jump').first().getAttribute('data-id');
      await p.locator('#mDrill .m-jump').first().click();
      assert.equal(await p.locator('#queuePreset').inputValue(), 'all');
      assert.equal(await p.locator('.rec[data-record-id="' + id + '"]').isVisible(), true);
      assert.equal(await p.evaluate(i => document.activeElement.getAttribute('data-record-id'), id), id);
    });
    await scenario("the drawer's Copy address button keeps its label after copying", async p => {
      await p.goto(origin); await count(p, 4);
      await (await openDetails(p.locator('.rec:not(.hidden)').first())).click();
      const btn = p.locator('#drawer button.addr');
      await btn.click(); assert.equal(await btn.textContent(), 'Copied!');
      await p.waitForFunction(() => document.querySelector('#drawer button.addr').textContent === 'Copy address', null, {timeout: 3000});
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

    await scenario("Historic reviewer and category must match the same review task", async p => {
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      await openFilters(p); await p.locator('.f-rev[value="Lena Landmark"]').locator('..').click(); await count(p, 2);
      await p.locator('.f-cat[value="Revisions Needed"]').locator('..').click(); await count(p, 0);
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

    await scenario("personal change lists and acknowledgments stay with their selected person", async p=>{
      await p.addInitScript(()=>{
        const at=new Date().toISOString();
        localStorage.setItem('permit-dash-work-v1',JSON.stringify({version:1,person:'Pat Reviewer',personal:{}}));
        localStorage.setItem('permit-dash-history-v1',JSON.stringify({version:2,sources:{},events:[
          {id:'pat',record:'TEST-2026-0002',text:'Synthetic Pat change',person:'Pat Reviewer',at},
          {id:'sam',record:'TEST-2026-0003',text:'Synthetic Sam change',person:'Sam Checker',at},
          {id:'legacy',record:'TEST-2026-0004',text:'Synthetic legacy change',at,seen:true}]}));
      });
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('#workCenterBtn').click();await p.locator('#workTabChanges').click();
      assert.match(await p.locator('#workBody').innerText(),/Synthetic Pat change/);
      assert.doesNotMatch(await p.locator('#workBody').innerText(),/Synthetic Sam change|Synthetic legacy change/);
      const patCount=await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-history-v1')).events.filter(e=>e.person==='Pat Reviewer'&&!e.seen).length);
      assert.equal(await p.locator('#workTabChanges').innerText(),'Changes ('+patCount+')');
      await p.locator('#workPerson').selectOption('Sam Checker');
      assert.match(await p.locator('#workBody').innerText(),/Synthetic Sam change/);
      assert.doesNotMatch(await p.locator('#workBody').innerText(),/Synthetic Pat change/);
      await p.locator('[data-work-act=ack-all]').click();
      await p.waitForFunction(()=>{const h=JSON.parse(localStorage.getItem('permit-dash-history-v1'));return h.events.find(e=>e.id==='sam').seen;});
      const events=await p.evaluate(()=>JSON.parse(localStorage.getItem('permit-dash-history-v1')).events);
      assert.equal(!!events.find(e=>e.id==='pat').seen,false);assert.equal(events.find(e=>e.id==='legacy').seen,true);
      await p.locator('#workPerson').selectOption('');
      assert.doesNotMatch(await p.locator('#workBody').innerText(),/Synthetic Pat change|Synthetic Sam change/);
      assert.match(await p.locator('#workTabChanges').innerText(),/\(0\)/);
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
    await scenario("empty results explain reset and metrics explain their scope", async p => {
      await p.goto(origin); await count(p, 4);
      await p.locator('#q').fill('no such permit'); await count(p, 0);
      assert.match(await p.locator('#emptyState').innerText(), /No permits match/);
      await p.locator('#emptyResetBtn').click(); await count(p, 4);
      assert.equal(await p.locator('#q').evaluate(el => el === document.activeElement), true);
      await p.locator('#metricsBtn').click();
      // Read to screen readers, not shown (6.23, staff request).
      assert.match(await p.locator('#metricsScope').textContent(), /filters do not change/);
      assert.ok((await p.locator('#metricsScope').evaluate(el => el.getBoundingClientRect().width)) <= 1);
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

    // Layout on a phone: nothing may push the page sideways (the header buttons
    // used to force ~560px; the metrics table and an unbroken address too).
    const noSidewaysScroll = async (p, label) => {
      const w = await p.evaluate(() => ({ page: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
      assert.ok(w.page <= w.view, label + ": page is " + w.page + "px wide in a " + w.view + "px window");
    };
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

    await scenario("Historic view: lists, filters and ages like the other three", async p => {
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.goto(origin); await count(p, 4);
      // Labels: "Review" is dropped, a fourth option is added.
      // (Land Use's button exists but belongs to the other section, so it is hidden.)
      const labels = await p.locator('.seg-opt:not(.hidden) span').allInnerTexts();
      assert.deepEqual(labels, ["Building Code", "Zoning", "Sign", "Historic", "Online Permits", "No-review issuance (trial)", "Intake (trial)", "Needs Information (trial)", "Records left at Intake (trial)", "Issued permits", "Needs Inspection", "Needs Next Inspection", "Failed Inspection Needs Follow-up", "About To Expire", "Need Renewal Or Final Inspection", "Expired Close Permit"]);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      // Seven unfinished Historic permits; Not Required and approval-only are excluded.
      await count(p, 7);
      // "N of M" counts the permits in THIS review type, not every permit loaded.
      assert.equal(await p.locator('#countbar').innerText(), "7 of 7 permits shown");
      const text = await p.locator('.rec:not(.hidden)').allInnerTexts();
      assert.ok(!text.some(t => /BLDRPR-2026-90003/.test(t)), "approval-only permit is not Historic work");
      assert.ok(text.some(t => /BLDRPR-2026-90001/.test(t) && /Third Lake Ridge/.test(t)));
      // A permit that is in both reports shows its Historic review here.
      assert.ok(text.some(t => /TEST-2026-0002/.test(t) && /Hannah Historian/.test(t) && /Revisions Needed/.test(t)));
      // District / landmark bubbles in each header, and a filter for the seven groups.
      const bubbles = await p.locator('.rec:not(.hidden) .badge.hist-grp').allInnerTexts();
      assert.ok(bubbles.includes("Third Lake Ridge") && bubbles.includes("Landmark") && bubbles.includes("Adjacent to Landmark"));
      assert.doesNotMatch(text.join(" "), /Task:/);      // the Task line is gone
      await openFilters(p); const groupPills = await p.locator('#histGroupList .revpill span').allInnerTexts();
      assert.deepEqual(groupPills, ["Marquette Bungalows", "Third Lake Ridge", "First Settlement", "Mansion Hill", "University Heights", "Landmark", "Adjacent to Landmark"]);
      await openFilters(p); await p.locator('.f-hgrp[value="Landmark"]').locator('..').click(); await count(p, 3);        // TEST-2026-0002, -90007, -90008
      await openFilters(p); await p.locator('.f-hgrp[value="Adjacent to Landmark"]').locator('..').click(); await count(p, 4);   // either group
      await openFilters(p); await p.locator('.f-hgrp[value="Landmark"]').locator('..').click(); await openFilters(p); await p.locator('.f-hgrp[value="Adjacent to Landmark"]').locator('..').click();
      await count(p, 7);
      // The group row and bubbles belong to this view only.
      await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      assert.equal(await p.locator('#histGroupList').isVisible(), false);
      assert.equal(await p.locator('.rec:not(.hidden) .badge.hist-grp').first().isVisible(), false);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      // The reviewer filter lists the Historic reviewers, and narrows the list.
      await openFilters(p); await p.locator('.f-rev[value="Hannah Historian"]').locator('..').click();
      await count(p, 3);      // her unfinished records; approval-only is excluded
      // Reset goes back to the Building tab (as for every view); return to Historic.
      await p.locator('#clear').click(); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      // Status cards work on this view; Approved is labelled plainly.
      assert.match(await p.locator('.card[data-cat^="Approved"] .card-l').innerText(), /^Has approved tasks$/);
      await p.locator('.f-cat[value="Revisions Needed"]').locator('..').click(); await count(p, 2);      // TEST-2026-0002 and -90008 (its Historic task wants a resubmit)
      // The other views never show a Historic-only permit.
      await p.locator('#clear').click(); await count(p, 4);
      assert.doesNotMatch(await p.locator('#list').innerText(), /BLDRPR-2026-90001/);
      // Two tasks: Landmark Review and Local Historic Review, told apart by label.
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      const rec8 = p.locator('.rec', { hasText: 'BLDRPR-2026-90008' });
      // Both tasks are on the record; the row shows the one that decides
      // status, age and queue (Local Historic: Revisions Needed outranks
      // Landmark's Approved). 6.21: no "Most urgent" tag or "Show all";
      // Full details lists both.
      assert.deepEqual((await rec8.locator('.track.t-hist').evaluateAll(es => es.map(e => e.getAttribute('data-label')))).sort(), ["Landmark Review", "Local Historic Review"]);
      // 6.51 (staff request): one line, no task names, no balance in Historic.
      assert.equal(await rec8.locator('.track.t-hist:visible').count(), 1);
      assert.equal(await rec8.locator('.track.t-hist:visible').getAttribute('data-label'), "Local Historic Review");
      assert.equal(await rec8.locator('.trk-h:visible').count(), 0);
      assert.equal(await p.locator('#list .balance:visible').count(), 0);
      assert.equal(await rec8.locator('.track.t-hist-hld.is-lead').count(), 1);
      assert.equal(await rec8.locator('.lead-tag, .tasks-toggle, .task-summary').count(), 0);
      const rec7 = p.locator('.rec', { hasText: 'BLDRPR-2026-90007' });
      // 5.97: one task on the card, so no name (the view button says Historic); Full details names it.
      assert.equal(await rec7.locator('.track.t-hist:not(.hidden)').count(), 1);
      assert.equal(await rec7.locator('.track.t-hist:not(.hidden) .trk-h').count(), 0);   // only Landmark has data
      assert.equal(await rec7.locator('.track.t-hist:not(.hidden)').getAttribute('data-label'), "Landmark Review");
      const rec9 = p.locator('.rec', { hasText: 'BLDRPR-2026-90009' });
      assert.equal(await rec9.locator('.track.t-hist:not(.hidden)').count(), 1);   // neither: one block
      assert.equal(await rec9.locator('.track.t-hist:not(.hidden)').getAttribute('data-label'), "Local Historic Review");
      // A reviewer on either task finds the permit.
      await openFilters(p); await p.locator('.f-rev[value="Lena Landmark"]').locator('..').click(); await count(p, 2);   // -90007 and -90008
      await p.locator('#clear').click(); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      // Header line names what was set aside.
      const health = await p.locator('#dataHealth').textContent();
      assert.match(health, /1 inactive-only permit excluded from active views \(BLDRPR-2026-90004\)/);
      assert.match(health, /unrecognized status/);
    });

    await scenario("Historic view: its own email template, sent by copy-and-paste", async p => {
      await p.addInitScript(() => {
        window.__mail = []; window.__clip = [];
        const real = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (/^mailto:/i.test(this.href)) { window.__mail.push(this.href); return; }
          return real.call(this);
        };
        Object.defineProperty(navigator, "clipboard", { value: { writeText: t => { window.__clip.push(t); return Promise.resolve(); } } });
      });
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      const rec = p.locator('.rec', { hasText: 'BLDRPR-2026-90001' });
      await rec.locator('.cbtn').click();
      await rec.locator('.tmpl-toggle').click();
      // Only the Historic template is offered here, and it is the ticked one.
      const shown = await rec.locator('.tmpl-opt:visible').allInnerTexts();
      assert.deepEqual(shown.map(s => s.trim()), ["Historic or Landmark Application Instructions"]);
      assert.equal(await rec.locator('.tmpl-opt:visible input').isChecked(), true);
      await rec.locator('.pick').first().check();
      await rec.locator('.emailsel').click();
      const mail = await p.evaluate(() => window.__mail);
      const clip = await p.evaluate(() => window.__clip);
      assert.equal(mail.length, 1);
      const url = decodeURIComponent(mail[0]);
      assert.match(url, /windows@example\.com/);
      assert.match(url, /BLDRPR-2026-90001 - 10 1 EXAMPLE ST - Historic or Landmark Application Instructions/);
      assert.match(url, /Paste the message here \(Ctrl\+V\)/);
      assert.ok(mail[0].length <= 1900);
      assert.equal(clip.length, 1);
      assert.match(clip[0], /We have received your online application BLDRPR-2026-90001 at 10 1 EXAMPLE ST for:\n\nReplace 3 windows/);
      assert.match(clip[0], /Illustrated Design Standards \(PDF\)/);
      assert.match(await rec.locator('.emailsel').innerText(), /Message copied/);
      // On another view the same permit offers the ordinary templates, not this one.
      await p.locator('#clear').click(); await count(p, 4);
      const rec2 = p.locator('.rec', { hasText: 'TEST-2026-0002' });
      await rec2.locator('.cbtn').click();
      await rec2.locator('.tmpl-toggle').click();
      const other = (await rec2.locator('.tmpl-opt:visible').allInnerTexts()).map(s => s.trim());
      assert.ok(other.length >= 3 && !other.some(s => /Historic or Landmark/.test(s)));
    });

    await scenario("Historic view: the metrics count each open task under its own reviewer", async p => {
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      await p.locator('#metricsBtn').click();
      const rowFor = async name => (await p.locator('#metricsPanel tr', { hasText: name }).first().innerText())
        .split(/\t/).map(s => s.trim());
      const head = (await p.locator('#metricsPanel thead tr').first().innerText()).split(/\t/).map(s => s.trim());
      const done = head.findIndex(h => /review done/i.test(h));
      assert.ok(done > 0, head.join("|"));
      // BLDRPR-2026-90008: Lena's Landmark task is approved, Hannah's Local
      // Historic task wants a resubmit. Lena's approved task now counts for her.
      assert.equal((await rowFor("Lena Landmark"))[done], "1");
      // ...and the permit-level totals still count that permit once.
      assert.match(await p.locator('#metricsPanel').innerText(), /Lena Landmark/);
    });

    await scenario("Historic view: a long email whose copy fails is not opened as a paste note", async p => {
      // If the clipboard write is refused, the draft must NOT open saying
      // "paste" (that would paste whatever was copied before); the full link
      // is tried instead, with an explanation.
      await p.addInitScript(() => {
        window.__mail = [];
        const real = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (/^mailto:/i.test(this.href)) { window.__mail.push(this.href); return; }
          return real.call(this);
        };
        Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
        document.execCommand = () => false;
      });
      const dialogs = [];
      p.on("dialog", d => { dialogs.push(d.message()); d.accept(); });
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      const rec = p.locator('.rec', { hasText: 'BLDRPR-2026-90001' });
      await rec.locator('.cbtn').click();
      await rec.locator('.pick').first().check();
      await rec.locator('.emailsel').click();
      await p.waitForFunction(() => window.__mail.length === 1);
      const url = decodeURIComponent(await p.evaluate(() => window.__mail[0]));
      assert.doesNotMatch(url, /Paste the message here/);
      assert.match(url, /Certificate of Approval/);
      assert.equal(dialogs.length, 1);
      assert.match(dialogs[0], /could not be copied/);
    });

    await scenario("Historic view: a failed refresh keeps the last good Historic data", async p => {
      let historicUp = true;
      await p.route("**/historic.xml", route => historicUp
        ? route.fulfill({contentType:"application/xml",body:historicXml})
        : route.fulfill({status:500,contentType:"text/plain",body:"The report server returned HTTP 500."}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      historicUp = false;
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => /could not be refreshed/.test(document.getElementById("sourceBanner").textContent));
      await count(p, 7);                                     // still there
      assert.match(await p.locator('#sourceBanner').innerText(), /Historic report could not be refreshed \(HTTP 500\)\. Showing the copy loaded/);
      historicUp = true;
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => document.getElementById("sourceBanner").classList.contains("hidden"));
      await count(p, 7);
    });

    await scenario("Historic view: when its report fails, the other three keep working and it says why", async p => {
      // (the default route already answers 404)
      await p.goto(origin); await count(p, 4);
      // Working views carry no warning; the Historic badge and button do.
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      assert.match(await p.locator('.src-badge[data-report=historic]').getAttribute('title'), /Unavailable\. HTTP 404/);
      assert.equal(await p.locator('input[name=rt][value=hist]').locator('..').evaluate(el => el.classList.contains('src-warn')), true);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 0);
      assert.match(await p.locator('#sourceBanner').innerText(), /Historic report could not be loaded \(HTTP 404\)/);
      assert.match(await p.locator('#emptyStateText').innerText(), /no permits until the Historic report loads/);
      assert.doesNotMatch(await p.locator('#dataHealth').textContent(), /Historic/);   // said once, not twice
      await p.locator('input[name=rt][value=zon]').locator('..').click(); await count(p, 3);
    });

    await scenario("Historic view: a report with moved columns is refused, not misread", async p => {
      const moved = historicXml.replace(/cell0=/g, "cellX=").replace(/cell1=/g, "cell0=").replace(/cellX=/g, "cell1=");
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:moved}));
      await p.goto(origin); await count(p, 4);
      assert.match(await p.locator('.src-badge[data-report=historic]').getAttribute('title'), /different layout/);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 0);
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

    await scenario("6.36: Issued permits show the Assigned to Staff, filter by it, and Full details leads with Inspections", async p => {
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
      assert.match(ageTitle,/10 days/);assert.doesNotMatch(ageTitle,/business|Due soon|Overdue|Weekends and City holidays are not counted/);
      await openFilters(p);
      const pills = await p.locator('.f-rev').evaluateAll(els => els.map(e => e.value));
      assert.equal(pills.filter(v => /Robin/.test(v)).length, 1, pills.join('|'));
      await p.locator('.f-rev[value="Robin Q Example"]').locator('..').click();
      const ids = await p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.getAttribute('data-record-id')).sort());
      assert.deepEqual(ids, ['ISD-2026-0201', 'ISD-2026-0202']);
      // Full details: Inspections first (beside Contacts and email), Issued last; no Reviews or team block.
      await p.locator('.rec[data-record-id="ISD-2026-0201"] .details-btn').click();
      await p.waitForFunction(() => /Example Final/.test(document.getElementById('drawer').innerText));
      const order = await p.locator('#drawer h3').allInnerTexts();
      assert.deepEqual(order.slice(0, 3), ['Inspections', 'Contacts and email', 'Issued'], order.join('|'));
      assert.doesNotMatch(await p.locator('#drawer').innerText(), /Next action and team|Reported team reviews|\nReviews\n/);
    });

    await scenario("6.38: the Issued permits queues list what their rules say, from the Queue list", async p => {
      const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString().slice(0,10) + 'T09:00:00'; };
      const monthsAgo = (m) => { const d = new Date(); d.setMonth(d.getMonth() - m); return d.toISOString().slice(0,10) + 'T09:00:00'; };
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
      // 6.46: on the main view the queues are its cards (.queue-card).
      const chipText = () => p.locator('#queueChips button').evaluateAll(els => els.map(e =>
        e.firstChild.textContent + ' ' + e.lastChild.textContent));
      assert.deepEqual(await chipText(), ['\u2026 Needs Inspection', '\u2026 Needs Next Inspection', '\u2026 Failed Inspection Needs Follow-up',
        '1 About To Expire', '1 Need Renewal Or Final Inspection', '1 Expired Close Permit']);
      releaseSummary();
      await p.waitForFunction(() => /No completed inspections/.test((document.querySelector('.rec[data-record-id="ISD-2026-0301"]') || {}).innerText || ''));
      await p.waitForFunction(() => /^2/.test((document.querySelector('#queueChips button') || {}).innerText || ''));
      assert.deepEqual(await chipText(), ['2 Needs Inspection', '1 Needs Next Inspection', '1 Failed Inspection Needs Follow-up',
        '1 About To Expire', '1 Need Renewal Or Final Inspection', '1 Expired Close Permit']);
      assert.equal(await p.locator('#queueChips .queue-card').count(), 6);
      assert.equal(await p.locator('#queueChips .queue-chips-l').count(), 0);
      // A card opens its queue; there the queues are chips, the open one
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
      assert.equal(await p.locator('#queueChips .queue-card').count(), 6);
      // The queues are choices in this tab's Queue list, not tabs of their own.
      const labels = await p.locator('#queuePreset option:not([hidden])').allInnerTexts();
      for (const l of ['Needs Inspection', 'Needs Next Inspection', 'Failed Inspection Needs Follow-up', 'About To Expire', 'Need Renewal Or Final Inspection', 'Expired Close Permit'])
        assert.ok(labels.includes(l), labels.join('|'));
      assert.equal(await p.locator('input[name=rt][value=needinsp]').locator('..').isVisible(), false);
      const shown = () => p.locator('.rec:not(.hidden)').evaluateAll(els => els.map(e => e.getAttribute('data-record-id')).sort());
      for (const [view, want] of [['needinsp', ['ISD-2026-0301', 'ISD-2026-0306']], ['nextinsp', ['ISD-2026-0302']],
                                  ['failinsp', ['ISD-2026-0303']], ['expiring', ['ISD-2026-0304']],
                                  ['renewal', ['ISD-2026-0306']], ['expired', ['ISD-2026-0307']]]) {
        await p.locator('#queuePreset').selectOption('view:' + view);
        await p.waitForFunction(v => document.querySelector('input[name=rt][value="'+v+'"]').checked, view);
        await count(p, want.length);
        assert.deepEqual(await shown(), want, view);
        assert.doesNotMatch(await p.locator('body').innerText(), /older or unversioned copy/);
      }
      // 6.43: each queue has its own status cards, and clicking one filters.
      await p.locator('#queuePreset').selectOption('view:renewal'); await count(p, 1);
      let qcards = await p.locator('#cardsArea .card:visible').allInnerTexts();
      assert.deepEqual(qcards.map(t => t.replace(/\s+/g, '')),
        ['1Neverinspected', '0Inspected,nothingscheduled', '0Inspectionscheduled'], qcards.join('|'));
      await p.locator('#queuePreset').selectOption('view:needinsp'); await count(p, 2);
      qcards = await p.locator('#cardsArea .card:visible').allInnerTexts();
      assert.deepEqual(qcards.map(t => t.replace(/\s+/g, '')), ['2Notscheduled', '0Inspectionscheduled'], qcards.join('|'));
      await p.locator('#cardsArea .card[data-cat="Needs Review"]').click(); await count(p, 2);
      assert.equal(await p.locator('#subChips').isVisible(), false);
      await p.locator('#cardsArea .card[data-cat="Needs Review"]').click();
      await p.locator('#queuePreset').selectOption('view:expiring'); await count(p, 1);
      // The row says where its inspections stand.
      assert.match(await p.locator('.rec[data-record-id="ISD-2026-0304"]').innerText(), /Last inspection .*\(Failed\).*Next scheduled/);
      await p.locator('#queuePreset').selectOption('view:nextinsp'); await count(p, 1);
      assert.match(await p.locator('.rec[data-record-id="ISD-2026-0302"]').innerText(), /Last inspection .*\(Approved, Example Framing\)/);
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
      // "Clear filters" clears every filter but keeps the department.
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
      await p.locator('#clear').click(); await count(p, 4);
      assert.equal(await p.locator('input[name=rt][value=plan]').isChecked(), true);
    });

    await scenario("filtering keeps row order; a very long name stays inside the Staff column", async p => {
      await p.goto(origin); await count(p, 4);
      const order = () => p.$$eval('#list .rec', e => e.map(x => x.getAttribute('data-record-id')).join(','));
      const o1 = await order();
      // Several filter changes that do not change ages: same order.
      await p.locator('.f-cat[value="Needs Review"]').locator('..').click(); await count(p, 1);
      await p.locator('#clear').click(); await count(p, 4);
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

    await scenario("superseded Historic responses cannot replace newer fallback data", async p => {
      let held, calls = 0, ready;
      const intercepted = new Promise(resolve => { ready = resolve; });
      await p.route('**/historic.xml', r => {
        calls++;
        if (calls === 1) { held = r; ready(); return; }
        return calls === 2
          ? r.fulfill({contentType:'application/xml',body:historicXml.replace(/Hannah Historian/g,'New Reviewer')})
          : r.fulfill({status:503,body:'synthetic outage'});
      });
      await p.goto(origin); await intercepted;
      await p.locator('#fileInput').setInputFiles({name:'manual.xml',mimeType:'application/xml',buffer:Buffer.from(fixture)});
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      const oldResponse = p.waitForResponse('**/historic.xml');
      await held.fulfill({contentType:'application/xml',body:historicXml.replace(/Hannah Historian/g,'Old Reviewer')});
      await (await oldResponse).finished(); await p.waitForTimeout(100);
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      assert.match(await p.locator('#list').innerText(), /New Reviewer/);
      assert.doesNotMatch(await p.locator('#list').innerText(), /Old Reviewer/);
    });

    await scenario("main data renders while Historic is still pending", async p => {
      let held, ready; const waiting = new Promise(resolve => { ready = resolve; });
      await p.route('**/historic.xml', r => { held = r; ready(); });
      await p.goto(origin); await waiting; await count(p, 4);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      assert.equal(await p.locator('#refreshBtn').isDisabled(), true);
      await held.fulfill({contentType:'application/xml',body:historicXml});
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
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
    await scenario("Historic remains usable when the main report fails", async p => {
      await p.route('**/ssrs.xml', r => r.fulfill({status:503,body:'synthetic main outage'}));
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.goto(origin); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      assert.equal(await p.locator('.src-badge[data-report=historic]').getAttribute('data-state'), 'current');
      // The main report's failure is not hidden behind the working Historic one.
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'unavailable');
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      assert.match(await p.locator('#sourceBanner').innerText(), /Active workflow report could not be loaded \(HTTP 503\)/);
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

    await scenario("full details: a large window over the dimmed dashboard, reviews in one table, copy and email", async p => {
      await p.addInitScript(() => {
        window.__mail = []; window.__clip = [];
        const real = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (/^mailto:/i.test(this.href)) { window.__mail.push(this.href); return; }
          return real.call(this);
        };
        Object.defineProperty(navigator, "clipboard", { value: { writeText: t => { window.__clip.push(t); return Promise.resolve(); } } });
      });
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
      await p.waitForFunction(() => window.__mail.length === 1);
      assert.match(decodeURIComponent(await p.evaluate(() => window.__mail[0])), /jo@example\.com/);
      // Escape closes it and returns focus to the button; the page is usable again.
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

    await scenario("Land Use Review: its own section, records with their tasks, filters, email and details", async p => {
      await p.addInitScript(() => {
        window.__mail = [];
        const real = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (/^mailto:/i.test(this.href)) { window.__mail.push(this.href); return; }
          return real.call(this);
        };
      });
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.route("**/landuse.xml", route => route.fulfill({contentType:"application/xml",body:landUseXml}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      // Opens on Building Code Review, which shows only its own reports.
      assert.deepEqual(await p.locator('#sectionSwitch .section-opt span').allInnerTexts(), ["Building Code Review", "Site Plan Review"]);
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
      // The header counts this section's records, and the building report's
      // data notes (its skipped row) are not Land Use's.
      assert.match(await p.locator('#genTimeMeta').innerText(), /\u00b7 4 records$/);
      assert.equal(await p.locator('#dataHealthBox').isVisible(), false);
      assert.deepEqual(await p.locator('.src-badge').evaluateAll(els => els.map(e => e.dataset.report)), ["landuse"]);
      assert.equal(await p.locator('.src-badge[data-report=landuse]').getAttribute('data-state'), 'current');
      // One row per record with each open task: who has it, its department, its status.
      const cu = p.locator('.rec[data-record-id="LNDUSE-2026-90001"]');
      // 6.21: the row shows the main task only; all four stay in the row's
      // model (search, filters) and Full details.
      assert.equal(await cu.locator('.track:visible').count(), 1);
      assert.equal(await cu.locator('.track').count(), 4);
      assert.equal(await cu.locator('.tasks-toggle').count(), 0);
      const cuText = await cu.textContent();
      assert.match(cuText, /101 EXAMPLE ST/);
      assert.match(cuText, /LM Agency Verification \u203a Fire Department/);
      // 6.15: the person's name only on the line; the department is in its hover text.
      assert.match(cuText, /Lee Planner/); assert.doesNotMatch(cuText, /Lee Planner \u00b7 Planning/);
      assert.match(await cu.locator('.track.on-line .trk-who').getAttribute('title'), /Lee Planner \(Planning\)/);
      assert.match(cuText, /Additional Info Required/);
      assert.equal(await cu.locator('.lead-tag').count(), 0);
      assert.equal(await cu.locator('.rec-date').innerText(), '11/04/2026');
      assert.equal(await cu.locator('.rec-date').getAttribute('title'), 'Since status 11/04/2026');
      assert.equal(await p.locator('.rec[data-record-id="LNDMAP-2026-90002"] .rec-date').getAttribute('title'), 'Since opened 11/16/2026');
      // No time limits yet: ages are shown, never flagged.
      assert.equal(await p.locator('.rec.age-warn:not(.hidden), .rec.age-alert:not(.hidden)').count(), 0);
      const chips = await p.locator('.rec:not(.hidden) .age').allInnerTexts();
      assert.ok(chips.every(t => !/Overdue|Due soon/.test(t)), chips.join("|"));
      assert.match(await p.locator('.rec:not(.hidden) .age').first().getAttribute('title'), /No time limit is set for Site Plan tasks yet/);
      // Status cards: no "Permit Ready To Issue"; finished tasks are "Complete".
      assert.equal(await p.locator('.card[data-cat="Permit Ready To Issue"]').isVisible(), false);
      assert.match(await p.locator('.card[data-cat="Approved \u2013 Awaiting Other Review"]').innerText(), /Has completed tasks/);
      // Reviewer list is Land Use's own; the group filter is by department.
      const revs = await p.locator('#reviewerList .revpill:not(.hidden)').allInnerTexts();
      assert.ok(revs.includes("Lee Planner") && revs.includes("Kim Reviewer") && !revs.includes("Pat Reviewer"), revs.join("|"));
      assert.equal(await p.locator('#histGroupLabel').innerText(), "Department");
      const depts = await p.locator('#histGroupList .revpill:not(.hidden)').allInnerTexts();
      assert.deepEqual(depts, ["City Engineering", "Fire Department", "Planning", "Traffic Engineering"]);
      await p.locator('#histGroupList .revpill:not(.hidden)', {hasText: 'Fire Department'}).click();
      await count(p, 1);
      assert.match(await p.locator('#activeFilterChips').innerText(), /Department: Fire Department/);
      await p.locator('#clearFilters').click(); await count(p, 4);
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
      await map.locator('.tmpl-toggle').click();
      assert.deepEqual((await map.locator('.tmpl-opt:visible').allInnerTexts()).map(t => t.trim()), ["Blank email"]);
      await map.locator('.pick').first().check();
      await map.locator('.emailsel').click();
      await p.waitForFunction(() => window.__mail.length === 1);
      const mail = decodeURIComponent(await p.evaluate(() => window.__mail[0]));
      assert.match(mail, /^mailto:sam@example\.com\?subject=LNDMAP-2026-90002 - 202 SAMPLE AVE, #3/);
      await p.keyboard.press('Escape');
      // Full details: the record's facts and every task.
      await (await openDetails(cu)).click();
      const details = await p.locator('#drawerBody').innerText();
      assert.match(details, /Opened\s+11\/02\/2026/);
      assert.match(details, /Record type\s+Conditional Use/);
      assert.equal(await p.locator('#drawer .rd-table tbody tr').count(), 4);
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

    await scenario("Historic from the database: a blank active Landmark task stays beside an approved companion", async p => {
      // Roadmap A2: presence comes from the explicit workflow flags.
      const xml = '<Report xmlns="ActiveLandmarkHistoricReviewPermits" Name="ActiveLandmarkHistoricReviewPermits" DashboardSource="database">' +
        '<Tablix1><Details_Collection><Details RecordID="BLDRES-2026-77001" Address="1 EXAMPLE ST" IntakeDate="2026-11-02T00:00:00" ' +
        'Tasks="Landmark Review, Permit Issuance" HistoricStatus="Approved" HistoricReviewer="Example Companion" ' +
        'LandmarkActive="Y" LandmarkComplete="N" HistoricActive="N" HistoricComplete="Y" /></Details_Collection></Tablix1></Report>';
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:xml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 1);
      const rec = p.locator('.rec[data-record-id="BLDRES-2026-77001"]');
      // One task on the card (5.97: no name; the block is the Landmark one).
      assert.equal(await rec.locator('.track:visible').getAttribute('data-label'), "Landmark Review");
      assert.doesNotMatch(await rec.innerText(), /Example Companion/);
      await (await openDetails(rec)).click();
      assert.match(await p.locator('.dr-record').innerText(), /Local Historic Review: Approved by Example Companion/);
      assert.equal(await p.locator('#drawer .rd-table tbody tr').count(), 1);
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
      assert.match(await p.locator('.card[data-cat^="Approved"] .card-l').innerText(),/Has completed tasks/);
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
      assert.equal(await p.locator('#drawer .rd-table tbody tr').count(),4);
      assert.match(await p.locator('#drawerBody').innerText(),/Unique turnaround requirement/);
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

    await scenario("Land Use task type and assigned staff match the same open task and persist", async p => {
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:landUseXml}));
      await p.goto(origin);await count(p,4);
      await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,4);
      await p.locator('#landTaskType').selectOption('Fire Department');await count(p,1);
      await openFilters(p);
      assert.equal(await p.locator('#reviewerListLabel').innerText(),'Assigned staff (open tasks)');
      await p.locator('.f-rev[value="Lee Planner"]').locator('..').click();await count(p,0);
      await p.locator('.f-rev[value="Lee Planner"]').locator('..').click();
      await p.locator('.f-rev[value="Finn Fire"]').locator('..').click();await count(p,1);
      assert.match(await p.locator('.rec:not(.hidden) .track:visible').innerText(),/Fire Department/);
      assert.match(await p.locator('#activeFilterChips').innerText(),/Open task: Fire Department[\s\S]*|Assigned staff: Finn Fire/);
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
      await p.locator('#landTaskType').selectOption('Traffic Engineering');await count(p,0); // only its completed task was reported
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

    await scenario("a previous actor is offered as the Staff name it shows but never matches another open task", async p => {
      const report='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks">'+
        '<Details RecordId="LNDUSE-2026-88000" Task="Planning Review" TaskStatus="In Review" IsActive="Y" IsComplete="N" ActionBy="Previous Actor" ActionByDept="Old Department"/>'+
        '<Details RecordId="LNDUSE-2026-88000" Task="Fire Review" TaskStatus="In Review" IsActive="Y" IsComplete="N" AssignedTo="Actual Assignee"/></Report>';
      await p.route('**/landuse.xml',r=>r.fulfill({contentType:'application/xml',body:report}));
      await p.goto(origin);await count(p,4);await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,1);await openFilters(p);
      // 6.33: the filter offers the name the Staff column shows (the last
      // actor on the unassigned task), so choosing it finds that task.
      assert.equal(await p.locator('.f-rev[value="Previous Actor"]').count(),1);
      await p.locator('.f-rev[value="Actual Assignee"]').locator('..').click();
      await p.locator('#landTaskType').selectOption('Planning Review');await count(p,0);
      await p.locator('#landTaskType').selectOption('Fire Review');await count(p,1);
      await p.locator('#clearFilters').click();await p.locator('#queuePreset').selectOption('unassigned');await count(p,1);
      assert.match(await p.locator('.track:visible').innerText(),/Planning Review/);
      // 6.32: the unassigned task's Staff shows the last actor, said as such.
      assert.match(await p.locator('.track:visible .trk-who').getAttribute('title'),/^Last action by: Previous Actor[\s\S]*not yet assigned/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      assert.match(await p.locator('#drawerBody').innerText(),/Previous Actor\s*Last action \(Old Department\); not yet assigned/);
    });

    await scenario("approval actors fill missing Site Plan ownership with visible provenance", async p => {
      const body='<Report Name="Land Use Active Workflow Tasks" xmlns="LandUseActiveWorkflowTasks" DashboardSource="database">'+
        '<Details RecordId="LNDUSE-2026-88019" Task="Fire Review" ParentTask="LM Agency Verification" TaskStatus="Approved" IsActive="Y" IsComplete="N" ActionBy="Avery Example"/>'+
        '<Details RecordId="LNDUSE-2026-88019" Task="Planning Review" TaskStatus="In Review" IsActive="Y" IsComplete="N" ActionBy="Previous Example"/>'+
        '</Report>';
      await p.route('**/landuse.xml', r=>r.fulfill({contentType:'application/xml',body}));
      await p.goto(origin); await count(p,4); await p.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=section][value=lu]').locator('..').click(); await count(p,1);
      await openFilters(p); assert.equal(await p.locator('.f-rev[value="Previous Example"]').count(),1);   // 6.33: as Staff shows it
      await p.locator('.f-rev[value="Avery Example"]').locator('..').click(); await count(p,1);
      // 6.15: the name only on the line. 6.32: no "(from approval)" anywhere.
      assert.match(await p.locator('.track:visible').innerText(),/Assigned to:\s*Avery Example/);
      assert.match(await p.locator('.track:visible .trk-who').getAttribute('title'),/^Assigned to: Avery Example/);
      await (await openDetails(p.locator('.rec:not(.hidden)'))).click();
      const drawerText = await p.locator('#drawerBody').innerText();
      assert.match(drawerText,/Avery Example/); assert.doesNotMatch(drawerText,/from approval/);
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
      // Site Plan's report is fetched when its section (or My work) opens (5.71);
      // from then on its ready count shows from Building Code Review too.
      assert.equal(await p.locator('.land-ready-count').isVisible(),false);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,2);
      await p.locator('input[name=section][value=bcr]').locator('..').click();await count(p,4);
      assert.match(await p.locator('.land-ready-count').innerText(),/^1 ready$/);
      assert.equal(await p.locator('#landAdvanceAlert').isVisible(),false);
      await p.locator('input[name=section][value=lu]').locator('..').click();await count(p,2);
      assert.match(await p.locator('#landAdvanceTitle').innerText(),/^1 record ready to advance$/);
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
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
