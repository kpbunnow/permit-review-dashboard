// Development-only browser regressions. Never contacts SSRS or city systems.
// Install Playwright separately; see README. Kept outside tests/ so Node's
// dependency-free unit runner does not discover it.
//
// The scenarios live in tools/smoke/<area>.cjs, one file per area (split in
// 6.54; shared fixtures and helpers are in tools/smoke/common.cjs). This file
// starts the page server and the browser and runs them:
//   node tools/browser_smoke.cjs                 every area (CI and releases)
//   node tools/browser_smoke.cjs --parallel      all areas in two isolated processes
//   node tools/browser_smoke.cjs historic work   just those areas
//   SMOKE_ONLY=<regex> node tools/browser_smoke.cjs   scenarios by name
//   SMOKE_CHANNEL=msedge node tools/browser_smoke.cjs  in installed Edge
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { runWorker } = require("./browser_worker.cjs");
const {launchOffline, isBrowsersOwn} = require("./offline_browser.cjs");
const {assert, root, version, xml, tasksXml} = require("./smoke/common.cjs");
// Every area, in the order they run. A new area file must be listed here.
const AREAS = ["sources", "filters", "screen", "work", "issuance", "foundation", "historic", "landuse", "accela", "inspections"];

// Before any scenario: with no Playwright route in the way, a real middle-click
// and Ctrl+click on an outside link must be refused and noticed, and this
// computer must still answer. If not, nothing runs.
async function checkNothingGetsOut(browser, origin) {
  const context = await browser.newContext(), page = await context.newPage(), host = "accela.example.invalid";
  assert.equal((await page.goto(origin + "/version")).status(), 200);
  await page.setContent('<a href="https://accela.example.invalid/record" target="_blank" rel="noopener">BLDNRC-2099-00001</a>');
  for (const how of [{button: "middle"}, {modifiers: ["Control"]}]) {
    browser.refusedHosts();
    await page.locator("a").click(how);
    let seen = [];
    for (let i = 0; i < 250 && !seen.includes(host); i++) {
      await new Promise(resolve => setTimeout(resolve, 20)); seen = seen.concat(browser.refusedHosts());
    }
    assert.ok(seen.includes(host), "The browser is not cut off from the network (" + JSON.stringify(how) + ")");
  }
  await context.close();
  browser.refusedHosts();
}

// Issuance and Accela took about as long as the other eight areas together.
// Launch separate Node processes so each has its own browser, proxy, ephemeral
// port and fixtures. No shell, no new runner, no changes to scoped replays.
async function parallel(run = runWorker, log = console.log) {
  const first = ["issuance", "accela"];
  const groups = [first, AREAS.filter(a => !first.includes(a))];
  assert.deepEqual(groups.flat().sort(), [...AREAS].sort());
  const results = await Promise.allSettled(groups.map(async (areas, index) => {
    assert.ok(areas.length, "Empty browser group");
    const {stdout, stderr, streamed} = await run(process.execPath, [__filename, ...areas], {label:"worker-"+(index+1), log});
    if (stderr) process.stderr.write(stderr);
    if (!streamed) log(stdout.trimEnd());
    const completed = [...stdout.matchAll(/^AREA ([a-z]+) [1-9]\d* passed /gm)].map(m => m[1]);
    assert.deepEqual(completed, areas, "Incomplete browser coverage");
  }));
  const errors = results.filter(r => r.status === "rejected").map(r => r.reason);
  if (errors.length) throw new AggregateError(errors, "Browser group failed");
}

async function main() {
  const chosen = process.argv.slice(2);
  if (chosen.includes("--parallel")) {
    assert.ok(chosen.length === 1 && !process.env.SMOKE_ONLY, "Parallel runs require the full suite");
    return parallel();
  }
  if (!process.env.DASHBOARD_SMOKE_CHILD) {
    return runWorker(process.execPath, [__filename, ...chosen], {label:"worker-1"});
  }
  const { chromium } = require("playwright");
  const unknown = chosen.filter(a => AREAS.indexOf(a) === -1);
  if (unknown.length) throw new Error("Unknown area " + unknown.join(", ") + "; choose from " + AREAS.join(", "));
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", req.url === "/version" ? "text/plain" : "text/html");
    res.end(req.url === "/version" ? version : fs.readFileSync(path.join(root, "Permit_Review_Dashboard.html")));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    // SMOKE_CHANNEL=msedge (6.57) runs the scenarios in the installed
    // Microsoft Edge, the browser staff see the dashboard in on Windows.
    browser = await launchOffline(chromium, process.env.SMOKE_CHANNEL ? {channel:process.env.SMOKE_CHANNEL} : {});
    if (process.env.SMOKE_CHANNEL) console.log("Browser: " + process.env.SMOKE_CHANNEL + " " + browser.version());
    await checkNothingGetsOut(browser, origin);
    let passed = 0, activeArea;
    async function scenario(name, run) {
      // SMOKE_ONLY=<regex> runs just the matching scenarios while developing;
      // CI and release checks always run them all.
      if (process.env.SMOKE_ONLY && !new RegExp(process.env.SMOKE_ONLY, "i").test(name)) return;
      const start = performance.now();
      console.log("START " + activeArea + " / " + name);
      try {
        await runScenario(name, run);
      } catch (cause) {
        const elapsed = Math.round(performance.now() - start);
        throw new Error(activeArea + " / " + name + " failed after " + elapsed +
          " ms. Replay with node tools/browser_smoke.cjs " + activeArea, {cause});
      }
      passed++;
      console.log("PASS " + name);
      console.log("END " + activeArea + " / " + name + " in " + Math.round(performance.now()-start) + " ms");
    }

    async function runScenario(name, run) {
      const context = await browser.newContext();
      // A link-handler regression must never reach city Accela. Specific
      // synthetic routes can fulfill fake external pages; any other request
      // off this computer is refused and fails the scenario: here, or for what
      // the browser does before a route sees it, by launchOffline's proxy.
      const outside = [], faked = new Set();
      context.on('requestfinished',r=>faked.add(new URL(r.url()).hostname));   // only a route can have answered it
      await context.route('**/*',r=>{
        const host=new URL(r.request().url()).hostname;
        if (['127.0.0.1','localhost','[::1]'].includes(host)) return r.continue();
        outside.push(host); return r.abort('blockedbyclient');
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
      // No building plan found at any Site Plan location (TRIAL-96-G).
      await page.route("**/site_approvals.xml", route => route.fulfill({contentType:"application/xml",
        body:'<Report xmlns="DashboardSiteApprovals" Name="DashboardSiteApprovals" DashboardSource="database"><Approvals><Details_Collection></Details_Collection></Approvals></Report>'}));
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
      } finally {
        // A tab the browser has just opened may not have asked for its page yet.
        await page.evaluate(() => 1).catch(() => {});       // a tab opened by the last step is known after this
        if (context.pages().length > 1) await new Promise(resolve => setTimeout(resolve, 200));
        await context.close();
        outside.push(...browser.refusedHosts().filter(host => !faked.has(host) && !isBrowsersOwn(host)));
        if (outside.length) console.error("REFUSED in \"" + name + "\": " + Array.from(new Set(outside)).join(", "));
      }
      assert.deepEqual(outside, [], '"' + name + '" tried to reach an outside address');
    }

    for (const area of (chosen.length ? chosen : AREAS)) {
      activeArea = area;
      console.log("BEGIN " + area);
      const before = passed, started = Date.now();
      await require("./smoke/" + area + ".cjs")(scenario, origin);
      if (!process.env.SMOKE_ONLY) assert.ok(passed > before, "No scenarios ran for " + area);
      console.log("AREA " + area + " " + (passed - before) + " passed in " + (Date.now() - started) + " ms");
    }
    assert.ok(passed, "No browser scenarios ran. Check SMOKE_ONLY and the selected areas.");
  } finally {
    console.log("CLOSING");
    try { if (browser) await browser.close(); }
    finally { await new Promise(resolve => server.close(resolve)); }
  }
}
module.exports = {parallel, AREAS};
if (require.main === module) main().catch(err => { console.error(err); process.exitCode = 1; });
