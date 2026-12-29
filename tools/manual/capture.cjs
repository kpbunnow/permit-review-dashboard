// Screenshots for the staff user manual (docs/manual/). Development only:
// drives the built dashboard with SYNTHETIC data (manual_data.cjs) in the
// pre-installed Playwright Chromium; never contacts SSRS or city systems.
//
//   node tools/manual/capture.cjs            # every picture
//   node tools/manual/capture.cjs overview   # only names containing "overview"
//
// Writes docs/manual/images/<name>.png; then run python tools/build_manual.py.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const {chromium} = require("playwright");
const {launchOffline} = require("../offline_browser.cjs");
const D = require("./manual_data.cjs");

const root = path.join(__dirname, "..", "..");
const OUT = path.join(root, "docs", "manual", "images");
const version = /VERSION = "([^"]+)"/.exec(fs.readFileSync(path.join(root, "serve_dashboard.py"), "utf8"))[1];
const main = D.mainReport(), issued = D.issued();

async function setup(context, opts) {
  opts = opts || {};
  const page = await context.newPage();
  await page.clock.install({time: D.TODAY});
  const xml = (body, fresh, schema) => r => r.fulfill({contentType: "application/xml",
    headers: Object.assign(fresh ? {"X-Dashboard-Freshness": fresh} : {}, schema ? {"X-Dashboard-Schema": String(schema)} : {}), body});
  const missing = r => r.fulfill({status: 404, contentType: "text/plain", body: "not available"});
  // Registered first, so the specific routes below win.
  await page.route("**/db/**", missing);
  await page.route("**/arrival_*.json*", missing);
  await page.route("**/ssrs.xml", xml(main.xml, "live"));
  await page.route("**/historic.xml", xml(D.fixture("historic_report.xml"), "live"));
  await page.route("**/landuse.xml", xml(D.fixture("land_use_report.xml").replace("<Report ", '<Report DashboardSource="database" '), "live"));
  await page.route("**/site_approvals.xml", xml(D.fixture("site_approvals.xml"), "live", 1));
  await page.route("**/db/tasks.xml", xml(main.tasksXml, "live", 2));
  await page.route("**/db/issuance.xml", xml(D.issuance(), "live", 3));
  await page.route("**/db/issued.xml", xml(issued.issued, "live", 3));
  await page.route("**/db/issued_inspections.xml", xml(issued.inspections, "live", 1));
  await page.route("**/db/intake.xml", xml(D.intake(), "live", 2));
  await page.route("**/db/issued_contacts.xml", xml(issued.contacts, "live", 1));
  await page.route("**/db/history.xml", xml(D.history(), "live", 1));
  await page.route("**/support.json", r => r.fulfill({contentType: "application/json", body: JSON.stringify({version, support_email: "dashboard-support@example.com"})}));
  if (opts.routes) await opts.routes(page);
  return page;
}

// Numbered callouts drawn on the page for a picture (removed after).
async function mark(page, items) {
  await page.evaluate(list => {
    list.forEach(([sel, n, where]) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error("no element for callout " + n + ": " + sel);
      const r = el.getBoundingClientRect();
      const b = document.createElement("div");
      b.className = "manual-callout";
      b.textContent = n;
      const x = where === "right" ? r.right + 4 : where === "below" || where === "above" ? r.left + r.width / 2 - 13
        : where === "inside" ? r.left + 4 : r.left - 30;
      const y = where === "below" ? r.bottom + 4 : where === "above" ? r.top - 30 : r.top + r.height / 2 - 13;
      Object.assign(b.style, {position: "fixed", left: Math.max(2, x) + "px", top: Math.max(2, y) + "px", width: "26px", height: "26px",
        borderRadius: "50%", background: "#d9480f", color: "#fff", font: "700 14px/26px system-ui, sans-serif", textAlign: "center",
        boxShadow: "0 0 0 3px #fff, 0 2px 6px rgba(0,0,0,.35)", zIndex: 99999, pointerEvents: "none"});
      document.body.appendChild(b);
    });
  }, items);
}
async function unmark(page) { await page.evaluate(() => document.querySelectorAll(".manual-callout").forEach(e => e.remove())); }

const ready = async page => {
  await page.waitForFunction(() => document.querySelectorAll(".rec:not(.hidden)").length > 0 && !document.getElementById("refreshBtn").disabled);
  await page.waitForTimeout(400);
};
const view = async (page, id) => { await page.locator("input[name=rt][value=" + id + "]").locator("..").click(); await page.waitForTimeout(500); };
// 7.36 (IWF-C): crops start from the header's measured bottom (it was a
// fixed 134px before the header lost its separate load-time line).
const hdrBottom = page => page.evaluate(() => Math.round(document.querySelector("header").getBoundingClientRect().bottom));
async function shot(page, name, opts) {
  opts = opts || {};
  const file = path.join(OUT, name + ".png");
  if (opts.locator) await page.locator(opts.locator).first().screenshot({path: file});
  else await page.screenshot({path: file, clip: opts.clip, fullPage: !!opts.fullPage});
  console.log("wrote docs/manual/images/" + name + ".png");
}

// name -> async (page) ; each gets a fresh page at 1440x900.
const SHOTS = {};
const firstRec = '#list .rec:not(.hidden)';
const header = {x: 0, y: 0, width: 1440, height: 134};

SHOTS["overview"] = async p => {
  await ready(p);
  await mark(p, [["#sectionSwitch", 1, "right"], [".hdr-actions", 2, "left"], ["#reviewTypes", 3, "left"], ["#q", 4, "below"],
    ["#cardsArea", 5, "below"], ["#countbar", 6, "left"], [firstRec, 7, "left"]]);
  await shot(p, "overview", {clip: {x: 0, y: 0, width: 1440, height: 760}});
};
SHOTS["header"] = async p => {
  await ready(p);
  await mark(p, [["#refreshBtn", 1, "left"], ["#workCenterBtn", 2, "below"], ["#metricsBtn", 3, "below"], ["#saveFiltersBtn", 4, "below"],
    ["#problemBtn", 5, "below"], ["#manualBtn", 6, "below"], ["#displayBtn", 7, "below"]]);
  await shot(p, "header", {clip: {x: 0, y: 0, width: 1440, height: await hdrBottom(p) + 8}});
};
SHOTS["filterbar"] = async p => {
  await ready(p);
  await mark(p, [["#reviewTypes", 1, "left"], ["#queuePreset", 2, "above"], ["#q", 3, "left"], ["#moreFilters", 4, "above"], ["#clear", 5, "above"], ["#cardsArea", 6, "below"]]);
  await shot(p, "filterbar", {clip: {x: 0, y: await hdrBottom(p) - 34, width: 1440, height: 235}});
};
SHOTS["row-anatomy"] = async p => {
  await ready(p);
  // Show one row without using the search box (its highlight would show).
  await p.evaluate(() => document.querySelectorAll("#list .rec").forEach(r => {
    if (/01202/.test(r.textContent)) r.id = "manualRow"; else r.style.display = "none";
  }));
  const one = "#manualRow";
  await mark(p, [[one + " .pid", 1, "above"], [one + " .addr", 2, "above"], [one + " .cbtn", 3, "above"],
    [one + " .details-btn", 4, "above"], [one + " .st-pill", 5, "above"], [one + " .age", 6, "above"]]);
  const box = await p.locator(one).boundingBox();
  await shot(p, "row-anatomy", {clip: {x: 0, y: box.y - 70, width: 1440, height: box.height + 90}});
};
SHOTS["age-colors"] = async p => {
  await ready(p);
  // One plain row, then the yellow (warning) and red (overdue) ones.
  const counts = await p.evaluate(() => {
    const recs = [...document.querySelectorAll("#list .rec:not(.hidden)")];
    const keep = [recs.find(r => !/age-(warn|alert)/.test(r.className))]
      .concat(recs.filter(r => r.classList.contains("age-warn")).slice(0, 2))
      .concat(recs.filter(r => r.classList.contains("age-alert")).slice(0, 2)).filter(Boolean);
    recs.forEach(r => { if (keep.indexOf(r) < 0) r.style.display = "none"; });
    return {warn: keep.filter(r => r.classList.contains("age-warn")).length, alert: keep.filter(r => r.classList.contains("age-alert")).length};
  });
  if (!counts.warn || !counts.alert) throw new Error("age-colors: synthetic data has no warning or overdue rows " + JSON.stringify(counts));
  const box = await p.locator("#list").boundingBox();
  await shot(p, "age-colors", {clip: {x: 0, y: box.y - 40, width: 1440, height: Math.min(560, box.height + 50)}});
};
SHOTS["status-card-selected"] = async p => {
  await ready(p);
  await p.locator('.f-cat').nth(2).locator("..").click(); await p.waitForTimeout(500);
  await shot(p, "status-card-selected", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: 420}});
};
SHOTS["search"] = async p => {
  await ready(p);
  await p.locator("#q").fill("garage"); await p.waitForTimeout(600);
  await shot(p, "search", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: 330}});
};
SHOTS["search-all"] = async p => {
  await ready(p);
  await p.locator("#q").fill("garage"); await p.locator("#qAll").check();
  await p.locator("#searchAll .sa-summary").waitFor(); await p.waitForTimeout(400);
  const box = await p.locator("#searchAll").boundingBox();
  await shot(p, "search-all", {clip: {x: 0, y: box.y - 70, width: 1440, height: Math.min(420, box.height + 90)}});
};
SHOTS["filters-open"] = async p => {
  await ready(p);
  await p.locator("#moreFilters").click(); await p.waitForTimeout(300);
  await p.locator('#reviewerList .revpill:not(.hidden)').first().click(); await p.waitForTimeout(500);
  await shot(p, "filters-open", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: 420}});
};
SHOTS["contact-panel"] = async p => {
  await ready(p);
  await p.locator(firstRec + " .cbtn").first().click(); await p.waitForTimeout(300);
  await p.locator(firstRec + " .tmpl-toggle").first().click(); await p.waitForTimeout(300);
  const panel = p.locator(firstRec + " .cpanel").first();
  const box = await panel.boundingBox(), rbox = await p.locator(firstRec).first().boundingBox();
  await mark(p, [[firstRec + " .cpanel .contact", 1, "left"], [firstRec + " .tmpl-toggle", 2, "left"], [firstRec + " .emailsel", 3, "left"]]);
  await shot(p, "contact-panel", {clip: {x: Math.max(0, box.x - 380), y: rbox.y - 6, width: Math.min(1440, box.width + 420), height: box.y + box.height - rbox.y + 16}});
};
SHOTS["email-preview"] = async p => {
  await p.evaluate(() => history.replaceState({}, "", "?window=app"));
  await ready(p); await view(p, "hist");
  const row = p.locator(".rec", {hasText:"BLDRPR-2026-90001"});
  await row.locator(".cbtn").click();
  await row.locator(".pick").first().check();
  await row.locator(".emailsel").click();
  await p.waitForSelector("#emailDialog[open]");
  await shot(p, "email-preview", {locator: "#emailDialog"});
};
SHOTS["full-details"] = async p => {
  await ready(p);
  await p.locator(firstRec + " .details-btn").first().click();
  await p.waitForSelector("#drawer:not(.hidden)"); await p.waitForTimeout(600);
  await p.mouse.move(700, 60);     // off the lines that open, so none looks chosen
  await shot(p, "full-details", {clip: {x: 0, y: 0, width: 1440, height: 900}});
};
SHOTS["view-historic"] = async p => {
  await ready(p); await view(p, "hist");
  await shot(p, "view-historic", {clip: {x: 0, y: 0, width: 1440, height: 760}});
};
// The Historic report still on its way: no number is a zero yet.
SHOTS["still-loading"] = async p => {
  await p.route("**/historic.xml", () => {});
  await p.reload();
  await p.waitForFunction(() => document.getElementById("statusOverlay").classList.contains("hidden"));
  await view(p, "hist"); await p.waitForTimeout(400);
  await shot(p, "still-loading", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: 210}});
};
// A refresh that failed over an earlier list: its numbers stay, its zeros do not.
SHOTS["refresh-failed"] = async p => {
  await ready(p); await view(p, "sign");
  await p.route("**/ssrs.xml", r => r.fulfill({status: 503, contentType: "text/plain", body: "not available"}));
  await p.locator("#refreshBtn").click();
  await p.waitForFunction(() => /could not be refreshed/.test(document.getElementById("sourceBanner").textContent)); await ready(p);
  await shot(p, "refresh-failed", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: 420}});
};
SHOTS["view-online-permits"] = async p => {
  await ready(p); await view(p, "issue"); await p.waitForTimeout(800);
  await shot(p, "view-online-permits", {clip: {x: 0, y: 0, width: 1440, height: 700}});
};
SHOTS["view-online-intake"] = async p => {
  await ready(p); await view(p, "issue"); await p.waitForTimeout(800);
  await p.locator('#queueChips button, #queueChips label').filter({hasText: "Intake"}).first().click(); await p.waitForTimeout(800);
  await shot(p, "view-online-intake", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: 560}});
};
SHOTS["view-issued"] = async p => {
  await ready(p); await view(p, "issued"); await p.waitForTimeout(1200);
  await shot(p, "view-issued", {clip: {x: 0, y: 0, width: 1440, height: 760}});
};
SHOTS["view-site-plan"] = async p => {
  await ready(p);
  await p.locator("input[name=section][value=lu]").locator("..").click(); await p.waitForTimeout(1200);
  await shot(p, "view-site-plan", {clip: {x: 0, y: 0, width: 1440, height: 760}});
};
SHOTS["sign-view"] = async p => {
  await ready(p); await view(p, "sign");
  await p.locator("#cardsArea .card").filter({hasText: "At Permit Issuance"}).click(); await p.waitForTimeout(400);
  await mark(p, [["#subChips", 1]]);
  await shot(p, "sign-view", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: 490}});
};
SHOTS["my-work"] = async p => {
  await ready(p);
  await p.locator("#workCenterBtn").click(); await p.waitForTimeout(400);
  await p.locator("#workPerson").selectOption({label: "Pat Reviewer"}).catch(async () => {
    const opts = await p.locator("#workPerson option").allInnerTexts(); throw new Error("names: " + opts.join(", "));
  });
  await p.waitForTimeout(700);
  await shot(p, "my-work", {clip: {x: 0, y: await hdrBottom(p) - 14, width: 1440, height: 780}});
};
SHOTS["team-workload"] = async p => {
  await ready(p);
  await p.locator("#workCenterBtn").click(); await p.waitForTimeout(400);
  await p.locator("#workTabTeam").click(); await p.waitForTimeout(600);
  await shot(p, "team-workload", {clip: {x: 0, y: await hdrBottom(p) - 14, width: 1440, height: 780}});
};
SHOTS["metrics"] = async p => {
  await ready(p);
  await p.locator("#metricsBtn").click(); await p.waitForTimeout(900);
  await shot(p, "metrics", {clip: {x: 0, y: await hdrBottom(p) - 14, width: 1440, height: 780}});
};
SHOTS["display-menu"] = async p => {
  await ready(p);
  await p.locator("#displayBtn").click(); await p.waitForTimeout(300);
  await shot(p, "display-menu", {clip: {x: 900, y: 0, width: 540, height: 300}});
};
SHOTS["dark-theme"] = async p => {
  await ready(p);
  await p.locator("#displayBtn").click(); await p.locator("#themeToggle").click(); await p.locator("#displayBtn").click();
  await p.waitForTimeout(400);
  await shot(p, "dark-theme", {clip: {x: 0, y: 0, width: 1440, height: 620}});
};
SHOTS["save-filters"] = async p => {
  await ready(p);
  await view(p, "zon");
  await p.locator("#saveFiltersBtn").click(); await p.waitForTimeout(400);
  await shot(p, "save-filters", {clip: {x: 700, y: 0, width: 740, height: await hdrBottom(p)}});
};
SHOTS["copy-list"] = async p => {
  await ready(p);
  // The page copies through the clipboard; grant it so the confirmation shows.
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"], {origin: new URL(p.url()).origin});
  await p.locator("#copyListBtn").click();
  await p.waitForFunction(() => /Copied/.test(document.getElementById("copyListBtn").textContent));
  const b = await p.locator("#copyListBtn").boundingBox();
  await shot(p, "copy-list", {clip: {x: 560, y: b.y - 24, width: 880, height: 190}});
};
SHOTS["needs-review-chips"] = async p => {
  await ready(p);
  await p.locator('#cardsArea .card', {hasText: "Needs Review"}).first().click(); await p.waitForTimeout(400);
  await mark(p, [["#subChips .subchip:last-child", 1, "right"]]);
  const b = await p.locator("#subChips").boundingBox();
  await shot(p, "needs-review-chips", {clip: {x: 0, y: await hdrBottom(p), width: 1440, height: b.y + b.height - await hdrBottom(p) + 70}});
};
SHOTS["support-details"] = async p => {
  await ready(p);
  await p.locator("#supportDetails > summary").click(); await p.waitForTimeout(300);
  await p.locator("#supportDetails").scrollIntoViewIfNeeded();
  await shot(p, "support-details", {locator: "#supportDetails"});
};
SHOTS["report-problem"] = async p => {
  await ready(p);
  await p.locator("#problemBtn").click(); await p.waitForTimeout(400);
  await p.locator("#problemKind").selectOption("error");
  await p.locator("#problemTrying").fill("Refresh the Zoning list");
  await p.locator("#problemExpected").fill("The list I had before, updated");
  await p.locator("#problemWhat").fill("After Refresh the Zoning list was empty for about a minute.");
  await p.locator("#problemOften").selectOption("Sometimes");
  await p.locator("#problemImpact").selectOption("I can work around it");
  await p.waitForTimeout(300);
  await shot(p, "report-problem", {locator: "#problemDialog"});
};
SHOTS["source-unavailable"] = async p => {
  await ready(p);
  const b = await p.locator("#reportBadges").boundingBox();
  await shot(p, "source-unavailable", {clip: {x: 0, y: b.y - 16, width: 1440, height: 170}});
};
SHOTS["source-unavailable"].opts = {routes: async page => {
  await page.route("**/db/issuance.xml", r => r.fulfill({status: 503, contentType: "text/plain", body: "Synthetic outage"}));
  await page.route("**/historic.xml", r => r.fulfill({status: 503, contentType: "text/plain", body: "Synthetic outage"}));
}};
SHOTS["load-failure"] = async p => {
  await p.waitForSelector("#statusActions:not(.hidden)", {timeout: 20000}); await p.waitForTimeout(500);
  await shot(p, "load-failure", {clip: {x: 0, y: 0, width: 1440, height: 900}});
};
SHOTS["load-failure"].opts = {routes: async page => {
  for (const u of ["**/ssrs.xml", "**/historic.xml", "**/landuse.xml", "**/db/**"]) await page.route(u, r => r.fulfill({status: 503, contentType: "text/plain", body: "Synthetic outage"}));
}};

async function main_() {
  fs.mkdirSync(OUT, {recursive: true});
  const only = process.argv.slice(2);
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", req.url === "/version" ? "text/plain" : "text/html");
    res.end(req.url === "/version" ? version : fs.readFileSync(path.join(root, "Permit_Review_Dashboard.html")));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await launchOffline(chromium);
  try {
    for (const name of Object.keys(SHOTS)) {
      if (only.length && !only.some(o => name.indexOf(o) >= 0)) continue;
      const context = await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, colorScheme: "light"});
      await context.route("**/*", r => ["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
      const page = await setup(context, SHOTS[name].opts);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(origin);
      await SHOTS[name](page, origin);
      if (errors.length) throw new Error(name + ": page errors: " + errors.join("; "));
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
}
module.exports = {SHOTS, setup, ready, view};
if (require.main === module) main_().catch(e => { console.error(e); process.exit(1); });
