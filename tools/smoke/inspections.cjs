// Browser scenarios: the Inspections section (6.66; in development). The
// section exists only when the local server offers today's routes; these
// scenarios answer its two endpoints with the synthetic server fixtures
// (tests/fixtures/arrival/, built by arrival_service.py itself).
// Run just these with: node tools/browser_smoke.cjs inspections
"use strict";
const {assert, fs, path, root, count} = require("./common.cjs");

const DIR = path.join(root, "tests/fixtures/arrival");
const PROJECTED = JSON.parse(fs.readFileSync(path.join(DIR, "derived_projected.json"), "utf8"));
const STATUS = {format: "DashboardArrivalStatus", schema: 1, available: true, origin: "share", category: null,
  model: null, stale: false, validation: null, route_source: "synthetic"};

// Answer for the date the page asks for, read just now, so the board is
// current whatever day the scenarios run.
async function serveArrivals(p, opts) {
  opts = opts || {};
  const status = Object.assign({}, STATUS, opts.status || {});
  await p.route("**/arrival_status.json", r => r.fulfill({contentType: "application/json", body: JSON.stringify(status)}));
  await p.route("**/arrival_predictions.json*", r => {
    const date = new URL(r.request().url()).searchParams.get("date");
    const env = JSON.parse(JSON.stringify(opts.answer || PROJECTED));
    env.date = date;
    if (env.source.fetched_at) env.source.fetched_at = new Date().toISOString();
    // As the server's developer route file answers (FixtureRouteSource).
    if (env.source.state === "complete" && status.route_source === "synthetic") env.source.freshness = "synthetic";
    env.calculated_at = new Date().toISOString();
    if (opts.change) opts.change(env);
    return r.fulfill({status: opts.status_code || 200, contentType: "application/json", body: JSON.stringify(env)});
  });
}

const sections = p => p.locator("#sectionSwitch .section-opt span").allInnerTexts();
const stops = p => p.locator("#arrivalsBoard .arr-stop");

module.exports = async function (scenario, origin) {
  await scenario("Inspections: no section while the route source is the shipped placeholder", async p => {
    await serveArrivals(p, {status: {route_source: "not_verified"}});
    let asked = 0;
    p.on("request", req => { if (/arrival_predictions/.test(req.url())) asked++; });
    await p.goto(origin); await count(p, 4);
    await p.waitForTimeout(2500);                 // past the start-up read delay
    assert.deepEqual(await sections(p), ["Building Code Review", "Site Plan Review"]);
    assert.equal(await p.locator("#arrivalsPanel").isVisible(), false);
    assert.equal(asked, 0, "no routes are read");
  });

  await scenario("Inspections: synthetic routes open as their own board and leave the permit list as it was", async p => {
    await serveArrivals(p);
    await p.goto(origin); await count(p, 4);
    await p.locator("#q").fill("TEST-2026-0002"); await count(p, 1);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 3);
    assert.deepEqual(await sections(p), ["Building Code Review", "Site Plan Review", "Inspections"]);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    assert.equal(await p.locator(".filterbar").isVisible(), false);
    assert.equal(await p.locator(".list-wrap").isVisible(), false);
    assert.equal(await p.locator("#metricsBtn").isVisible(), false);
    const board = await p.locator("#arrivalsBoard").innerText();
    assert.match(board, /Synthetic test data from a developer file: not real inspections\./);
    assert.match(board, /Route-based projection; does not account for actual progress\./);
    assert.match(board, /11 of 11 inspections/);
    assert.match(await p.locator("#arrivalsFresh").innerText(), /^Routes for \d{4}-\d\d-\d\d · read /);
    // Display-only choices: search, hide completed, inspector, sort.
    await p.locator("#arrSearch").fill("SYN-2026-01003");
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 2);
    assert.match(await p.locator("#arrivalsBoard").innerText(), /2 of 11 inspections/);
    await p.locator("#arrSearch").fill("");
    await p.locator("#arrInspectorsLabel").click();
    const first = p.locator("#arrInspectors input").first();
    await first.check();
    assert.match(await p.locator("#arrInspectorsLabel").innerText(), /^Inspectors \(1\)$/);
    const shown = await stops(p).count();
    assert.ok(shown > 0 && shown < 11, "one inspector's stops: " + shown);
    await first.uncheck();
    await p.locator("#arrSort").selectOption("street");
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    // Every stop's permit opens through the shared handler (copying its number).
    assert.equal(await p.locator("#arrivalsBoard .arr-stop[data-record-id^='SYN-']").count(), 11);
    // Back to the permits: the same view, search and list as before.
    await p.locator("#sectionSwitch input[value=bcr]").locator("..").click();
    await count(p, 1);
    assert.equal(await p.locator("#q").inputValue(), "TEST-2026-0002");
    assert.equal(await p.locator("#arrivalsPanel").isVisible(), false);
    assert.equal(await p.locator("#sectionSwitch input[value=bcr]").isChecked(), true);
    // Refresh while on the board keeps the Inspections switch position.
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.locator("#refreshBtn").click();
    await p.waitForFunction(() => !document.getElementById("refreshBtn").disabled);
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    assert.equal(await p.locator("#sectionSwitch input[value=insp]").isChecked(), true);
    assert.equal(await p.locator(".list-wrap").isVisible(), false);
  });

  await scenario("Inspections: a failed route read shows advice and no stops", async p => {
    await serveArrivals(p, {answer: {format: PROJECTED.format, schema: PROJECTED.schema, date: "",
      source: {state: "failed", category: "query"}, calculated_at: new Date().toISOString(), routes: [], stops: [], unassigned: []}});
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 3);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => /could not be read/.test(document.getElementById("arrivalsBoard").textContent));
    assert.equal(await stops(p).count(), 0);
    assert.doesNotMatch(await p.locator("#arrivalsBoard").innerText(), /Routes may not be entered yet/);
  });

  await scenario("Inspections: a malformed answer is refused whole", async p => {
    await serveArrivals(p, {change: env => { env.stops[0].prediction = {pred_min: "soon"}; }});
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 3);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => /could not be read \(/.test(document.getElementById("arrivalsBoard").textContent));
    assert.equal(await stops(p).count(), 0);
  });
};
