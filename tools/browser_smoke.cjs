// Development-only browser regressions. Never contacts SSRS or city systems.
// Install Playwright separately; see README. Kept outside tests/ so Node's
// dependency-free unit runner does not discover it.
//
// The scenarios live in tools/smoke/<area>.cjs, one file per area (split in
// 6.54; shared fixtures and helpers are in tools/smoke/common.cjs). This file
// starts the page server and the browser and runs them:
//   node tools/browser_smoke.cjs                 every area (CI and releases)
//   node tools/browser_smoke.cjs historic work   just those areas
//   SMOKE_ONLY=<regex> node tools/browser_smoke.cjs   scenarios by name
//   SMOKE_CHANNEL=msedge node tools/browser_smoke.cjs  in installed Edge
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const {assert, root, version, xml, tasksXml} = require("./smoke/common.cjs");
// Every area, in the order they run. A new area file must be listed here.
const AREAS = ["sources", "filters", "screen", "work", "issuance", "foundation", "historic", "landuse", "accela", "inspections"];

async function main() {
  const chosen = process.argv.slice(2);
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
    browser = await chromium.launch({headless: true,
      ...(process.env.SMOKE_CHANNEL ? {channel:process.env.SMOKE_CHANNEL} : {}),
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
    if (process.env.SMOKE_CHANNEL) console.log("Browser: " + process.env.SMOKE_CHANNEL + " " + browser.version());
    let passed = 0;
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
        passed++;
        console.log("PASS " + name);
      } finally { await context.close(); }
    }

    for (const area of (chosen.length ? chosen : AREAS)) {
      await require("./smoke/" + area + ".cjs")(scenario, origin);
    }
    assert.ok(passed, "No browser scenarios ran. Check SMOKE_ONLY and the selected areas.");
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
