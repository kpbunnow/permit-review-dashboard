// Browser scenarios: the Inspections section (6.66; in development). The
// section exists only when the local server offers today's routes; these
// scenarios answer its two endpoints with the synthetic server fixtures
// (tests/fixtures/arrival/, built by arrival_service.py itself).
// Run just these with: node tools/browser_smoke.cjs inspections
"use strict";
const {captureMail, assert, fs, path, root, count, openDisplay, openSupport, xml, watchPermitLinks, usePermitLink} = require("./common.cjs");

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

function clearDay(env){
  env.routes = []; env.stops = []; env.unassigned = []; env.source.rows = 0;
  for (const key of Object.keys(env.counts)) env.counts[key] = 0;
}

const sections = p => p.locator("#sectionSwitch .section-opt span").allInnerTexts();
const stops = p => p.locator("#arrivalsBoard .arr-stop");

// Mixed lengths catch a fixed-height placeholder and oversized gaps on
// filtered days. Use the real envelope parsers and the normal page events.
function longDay(){
  const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
  const answer = {...PROJECTED, routes: [], stops: [], unassigned: []};
  const result = review.rows[0];
  review.rows = []; review.unentered = []; review.inspectors = [];
  const summary = n => ({completed:n, matched:n, within:n, within_share:1, outside:0, flagged:0,
    mean_abs:12, mean_diff:12, no_projection:0, not_usable:0, unentered:0});
  for (let g = 0; g < 24; g++) {
    const n = 5 + g % 11, code = String(100 + g);
    const who = {inspector_id:"TEST" + code, inspector_name:"Example " + code};
    const route = {...PROJECTED.routes[0], ...who, permits:n, stops:[]};
    answer.routes.push(route);
    review.inspectors.push({...who, ...summary(n)});
    for (let j = 1; j <= n; j++) {
      const id = String(90000 + answer.stops.length);
      const parent = {...result.parent, id3:id, record_id:"SYN-2026-" + id};
      const fields = {...who, parent, position:j, route_order:String(j), inspection_id:id,
        key:[parent.agency, parent.id1, parent.id2, id, id].join("|"),
        address:j === n ? "Terminal Street" : "Sample Street"};
      route.stops.push(fields.key);
      answer.stops.push({...PROJECTED.stops[0], ...fields, status:"Scheduled", result:null});
      review.rows.push({...result, ...fields});
    }
  }
  const size = answer.stops.length;
  answer.source = {...PROJECTED.source, rows:size};
  answer.counts = {stops:size, permits:size, routes:24, projected_routes:24, projected_stops:size,
    unassigned:0, incomplete_routes:0, not_projected_routes:0};
  review.summary = {...summary(size), projected:size};
  review.source.routes = review.source.actuals = size;
  return {answer, review, size};
}

// The contrast of every piece of text under each matching element, as drawn:
// ancestors' backgrounds and opacity are combined as the browser combines
// them. A colour or picture it cannot work out is an error, never a pass.
const textContrast = (p, selector) => p.evaluate(selector => {
  const parse = text => {
    const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(text);
    if (!m) throw new Error("Cannot read the colour " + text);
    return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  };
  const over = (top, under, a) => [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a));
  const light = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const draw = (chain, i, behind) => {              // [background, text] at this depth
    const cs = getComputedStyle(chain[i]), bg = parse(cs.backgroundColor), ink = parse(cs.color);
    if (cs.backgroundImage !== "none" || cs.filter !== "none" || cs.mixBlendMode !== "normal") throw new Error("Cannot measure " + chain[i].className);
    const own = over(bg, behind, bg[3]);
    const inner = i === chain.length - 1 ? [own, over(ink, own, ink[3])] : draw(chain, i + 1, own);
    return inner.map(c => over(c, behind, +cs.opacity));
  };
  const out = [];
  document.querySelectorAll(selector).forEach(root => {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node; (node = walk.nextNode());) {
      const el = node.parentElement;
      if (!node.data.trim() || !el.checkVisibility({visibilityProperty: true})) continue;
      const chain = [];
      for (let e = el; e; e = e.parentElement) chain.unshift(e);
      const [a, b] = draw(chain, 0, [255, 255, 255]).map(light);
      out.push({text: node.data.trim(), cls: el.className, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)});
    }
  });
  return out;
}, selector);

const openInspections = async p => {
  await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
  await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
  await p.waitForFunction(() => !!document.querySelector("#arrivalsBoard .arr-stop"));
};

module.exports = async function (scenario, origin) {
  await scenario("Inspections: deferred groups keep scroll, focus, search, copy and print on both boards", async p => {
    const {answer, review, size} = longDay();
    await captureMail(p, "record");
    await p.setViewportSize({width:1920, height:960});
    await serveArrivals(p, {answer});
    await p.route("**/arrival_review.json*", r => r.fulfill({json:review}));
    await p.goto(origin); await count(p, 4);
    await p.locator("#refreshBtn").focus();
    await p.locator("#sectionSwitch input[value=insp]").evaluate(el=>el.click());
    assert.equal(await p.evaluate(()=>document.activeElement.id),"refreshBtn");
    const search = p.locator("#arrSearch");
    await search.waitFor();await p.keyboard.press("Control+k");
    assert.equal(await p.evaluate(()=>document.activeElement.id),"arrSearch");
    assert.ok(await p.locator("header #refreshBtn").isVisible());
    for (const today of [true, false]) {
      if (!today) await p.locator("#arrModeReview").click();
      const root = today ? "#arrivalsBoard" : "#arrReviewBody";
      const groups = p.locator(root + " .arr-group");
      await p.waitForFunction(root => document.querySelectorAll(root+" .arr-group").length === 24, root);
      assert.equal(await groups.locator("[data-stop]").count(), size);
      assert.equal(await groups.first().evaluate(el => getComputedStyle(el).contentVisibility), "visible");
      const last = groups.last();
      await p.waitForFunction(root => {
        const group = document.querySelector(root + ' [data-group="i:TEST123"]');
        return group && !group.querySelector(".pid").checkVisibility({contentVisibilityAuto:true});
      }, root);
      assert.equal(await last.evaluate(el => getComputedStyle(el).contentVisibility), "auto");
      const link = groups.nth(17).locator(".pid").first();
      await link.focus();
      await p.waitForFunction(() => {
        const r = document.activeElement.getBoundingClientRect();
        return r.top > 0 && r.bottom < innerHeight;
      });
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const y = await link.evaluate(el => el.getBoundingClientRect().top);
      const refresh = today ? "#arrRefresh" : "#arrReviewRefresh";
      await p.locator(refresh).dispatchEvent("click");
      await p.waitForFunction(id => !document.querySelector(id).disabled, refresh);
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await link.evaluate(el => document.activeElement === el));
      const shift = await link.evaluate(el => el.getBoundingClientRect().top) - y;
      assert.ok(Math.abs(shift) < 4, root + " focused link moved " + shift + " px on refresh");
      await p.keyboard.press("Tab");
      assert.ok(await groups.nth(17).evaluate(el => el.contains(document.activeElement)));
      await search.fill("terminal");
      assert.equal(await groups.locator("[data-stop]").count(), 24);
      assert.equal(await last.locator("mark").first().textContent(), "Terminal");
      assert.equal(await last.evaluate(el => el.style.getPropertyValue("--arr-rows")), "1");
      await groups.first().locator(".arr-toggle").click();
      await p.locator(today ? "#arrCopy" : "#arrReviewCopy").click();
      const lines = (await p.evaluate(() => window.__clip.at(-1))).split("\r\n");
      assert.equal(lines.length, 25);
      assert.ok(lines.at(-1).includes(answer.stops.at(-1).parent.record_id));
      await p.emulateMedia({media:"print"});
      assert.ok(await groups.evaluateAll(gs => gs.every(g => getComputedStyle(g).contentVisibility === "visible")));
      assert.equal(await groups.locator("[data-stop]:visible").count(), 24);
      if (today) {
        const table = groups.first().locator(".arr-stops-wrap");
        assert.equal(await table.evaluate(el => getComputedStyle(el).display), "table");
        assert.equal(await table.locator(".arr-stop").evaluate(el => getComputedStyle(el).breakInside), "avoid");
      }
      await p.emulateMedia({media:"screen"});
      assert.equal(await groups.first().locator(".arr-toggle").getAttribute("aria-expanded"), "false");
      await search.fill("");
    }
  });

  // 6.92 (staff request): inside one long inspector list, a refresh that
  // drops a stop above the one being read keeps that stop where it was.
  await scenario("Inspections: a refresh keeps the stop being read in place inside a long group", async p => {
    const {answer} = longDay();
    const big = answer.routes[0];
    for (let j = big.stops.length + 1; j <= 160; j++) {
      const id = String(80000 + j), proto = answer.stops[0];
      const parent = {...proto.parent, id3: id, record_id: "SYN-2026-" + id};
      const key = [parent.agency, parent.id1, parent.id2, id, id].join("|");
      big.stops.push(key);
      answer.stops.push({...proto, parent, key, inspection_id: id, position: j, route_order: String(j)});
    }
    big.permits = big.stops.length;
    answer.source.rows = answer.counts.stops = answer.stops.length;
    answer.counts.projected_stops = answer.counts.permits = answer.stops.length;
    let reads = 0;
    await p.setViewportSize({width: 1600, height: 900});
    const resulted = PROJECTED.stops.find(s => s.result);
    await serveArrivals(p, {answer, change: env => {
      if (++reads > 1) {               // the second read: stop 5 of the long list has a result
        const done = env.stops.find(s => s.key === env.routes[0].stops[4]);
        Object.assign(done, {status: resulted.status, result: resulted.result, entered: resulted.entered, actual: resulted.actual});
      }
    }});
    await p.goto(origin); await count(p, 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.locator("#arrHideDone").check();           // so that stop leaves the list
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard [data-stop]").length > 300);
    const target = p.locator('#arrivalsBoard [data-stop$="|80120"]');
    await target.evaluate(el => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 300));
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const before = await target.evaluate(el => el.getBoundingClientRect().top);
    await p.locator("#arrRefresh").dispatchEvent("click");
    await p.waitForFunction(() => !document.getElementById("arrRefresh").disabled);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(reads >= 2);
    assert.equal(await p.locator('#arrivalsBoard [data-group="' + "i:" + big.inspector_id + '"] [data-stop]').count(), 159, "one stop above it left the list");
    const shift = await target.evaluate(el => el.getBoundingClientRect().top) - before;
    assert.ok(Math.abs(shift) < 4, "the stop being read moved " + shift + " px on refresh");
    // 7.81: the pinned Refresh Data reads the inspections again too, from here.
    const read = reads;
    await p.locator("#refreshPin").click();
    await p.waitForFunction(() => !document.getElementById("refreshBtn").disabled && !document.getElementById("arrRefresh").disabled);
    assert.equal(reads, read + 1);
    assert.ok(Math.abs(await target.evaluate(el => el.getBoundingClientRect().top) - before) < 4, "in place after Refresh Data too");
  });

  await scenario("Inspections: street predictions list the stops under their columns and four categories", async p => {
    const answer = JSON.parse(fs.readFileSync(path.join(DIR, "derived_street.json"), "utf8"));
    await serveArrivals(p, {answer});
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    const text = await p.locator("#arrivalsBoard").innerText();
    // 6.83 (maintainer): no model or travel details for staff; Permit,
    // Site Address, Inspection Type, Category, Projected Arrival; 6.84:
    // then Actual Arrival, Status and Notes.
    assert.doesNotMatch(text, /Street-network travel|estimated drive|Model |not a supported arrival engine/);
    assert.deepEqual(await p.locator("#arrivalsBoard .arr-stops-head").first().locator("span").allInnerTexts(),
      ["Permit", "Site Address", "Inspection Type", "Category", "Projected Arrival", "Actual Arrival", "Status", "Notes"]);
    const cats = await p.locator("#arrivalsBoard .arr-stop .arr-cat").allInnerTexts();
    assert.ok(cats.length === 11 && cats.every(c => ["Building", "Plumbing", "Electric", "HVAC"].includes(c)), cats.join());
    // Report A Problem is in the header in this section too.
    await p.locator("#moreMenuBtn").click();
    assert.equal(await p.locator("header #problemBtn").isVisible(), true);
    // 6.87: the user manual beside it, opened from this server in a new window.
    assert.equal(await p.locator("header #manualBtn").isVisible(), true);
    assert.equal(await p.locator("header #manualBtn").getAttribute("href"), "manual.html");
    assert.equal(await p.locator("header #manualBtn").getAttribute("target"), "_blank");
  });
  await scenario("Inspections: entered results show their time, status and notes; later stops follow them", async p => {
    const answer = JSON.parse(fs.readFileSync(path.join(DIR, "derived_progress.json"), "utf8"));
    await serveArrivals(p, {answer});
    let accuracyReads = 0;
    await p.route("**/arrival_accuracy.json", r => { accuracyReads++; return r.fulfill({status: 404, body: "x"}); });
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 12);
    const text = await p.locator("#arrivalsBoard").innerText();
    assert.match(text, /No result yet/);
    assert.match(text, /later stops follow the one entered at 9:50 AM/);
    assert.match(text, /projected from that result/);
    assert.equal(await p.locator('#arrivalsBoard [data-stop$="|810004"] .arr-time').innerText(), "9:50 AM");
    // 6.84 (maintainer): Actual Arrival, Status and Notes after the projection.
    assert.deepEqual(await p.locator("#arrivalsBoard .arr-stops-head").nth(1).locator("span").allInnerTexts(),
      ["Permit", "Site Address", "Inspection Type", "Category", "Projected Arrival", "Actual Arrival", "Status", "Notes"]);
    const done = p.locator('#arrivalsBoard [data-stop$="|810001"]');
    assert.equal(await done.locator(".arr-actual").innerText(), "8:42 AM");
    assert.equal(await done.locator(".arr-status").innerText(), "Approved");
    assert.equal(await done.locator(".arr-note").innerText(), "Footings poured to plan. Rebar spacing checked.");
    assert.match(await done.locator(".arr-when").innerText(), /No projected time: Accela cleared the route order of other stops on this route/, "D-08: worked out without the cleared stop");
    // 6.85: a resulted stop whose route order Accela cleared stays, first in
    // its inspector's list, with its entered time and no projection.
    const cleared = p.locator('#arrivalsBoard [data-stop$="|810012"]');
    assert.equal(await cleared.locator(".arr-when").innerText(), "Resulted; route order cleared in Accela");
    assert.equal(await cleared.locator(".arr-actual").innerText(), "8:20 AM");
    assert.equal(await p.locator("#arrivalsBoard .arr-stops-wrap").nth(1).locator(".arr-stop").first().getAttribute("data-stop"),
      await cleared.getAttribute("data-stop"));
    // Every column lines up with its name (one grid per inspector).
    const xs = await p.evaluate(() => {
      const g = document.querySelectorAll("#arrivalsBoard .arr-stops-wrap")[1];
      const head = Array.from(g.querySelectorAll(".arr-stops-head span"), s => Math.round(s.getBoundingClientRect().left));
      const row = Array.from(g.querySelectorAll(".arr-stop")[0].children, s => Math.round(s.getBoundingClientRect().left));
      return {head, row};
    });
    assert.deepEqual(xs.row, xs.head);
    await p.locator("#arrStatus").selectOption("Approved");
    assert.equal(await p.locator("#arrivalsBoard .arr-stop").count(), 3);
    await p.locator("#arrStatus").selectOption("");
    await p.locator("#arrSearch").fill("rebar");
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 1);
    assert.equal(await p.locator("#arrivalsBoard .arr-note mark").innerText(), "Rebar");
    await p.locator("#arrSearch").fill("");
    assert.equal(await p.locator("#arrivalsBoard .arr-done").count(), 3);
    await p.locator("#arrHideDone").check();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 9);
    // 6.84: the accuracy panel is gone and nothing asks for it.
    assert.equal(await p.locator("#arrAccuracy").count(), 0);
    assert.doesNotMatch(await p.locator("#arrivalsPanel").innerText(), /How close were the projected times/);
    assert.equal(accuracyReads, 0);
  });
  await scenario("INSP1 (7.22): Needs Attention lists unassigned work and stops waiting for a result, and never a clean board from missing evidence", async p => {
    await captureMail(p, "record");
    const answer = JSON.parse(fs.readFileSync(path.join(DIR, "derived_progress.json"), "utf8"));
    let stage = "base";
    await serveArrivals(p, {answer, change(env){
      const find = id => env.stops.find(x => x.inspection_id === id);
      if (stage === "late" || stage === "moved") find("810002").entered = {time: "9:12 AM", status: "Approved", note: ""};
      if (stage === "moved") {
        const key = env.unassigned.pop(), route = env.routes.find(r => r.inspector_id === "EIZXX"), stop = find("810011");
        stop.inspector_id = "EIZXX"; stop.position = route.stops.length + 1; route.stops.push(key);
        env.counts.unassigned = 0;
      }
      if (stage === "results_failed") env.entered_results = {state: "unavailable"};
      if (stage === "empty") clearDay(env);
      if (stage === "failed") { for (const k of Object.keys(env)) if (!["format", "schema", "date", "calculated_at"].includes(k)) delete env[k];
        Object.assign(env, {source: {state: "failed", category: "timeout"}, model: null, engine: null, counts: null,
          routes: [], unassigned: [], stops: []}); }
    }});
    await p.goto(origin); await count(p, 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 12);
    const label = () => p.locator("#arrAttentionLabel").innerText();
    const refresh = async () => { await p.locator("#arrRefresh").click(); await p.waitForFunction(() => !document.getElementById("arrRefresh").disabled); };
    assert.equal(await label(), "Needs Attention (2)");
    await p.locator("#arrAttention").check();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 2);
    // Each reason on its stop; route order kept; each stop once (by key).
    const keys = await stops(p).evaluateAll(els => els.map(e => e.getAttribute("data-stop")));
    assert.deepEqual(keys.map(k => k.split("|").pop()), ["810002", "810011"]);
    assert.equal(new Set(keys).size, 2);
    assert.equal(await p.locator('#arrivalsBoard [data-stop$="|810002"] .arr-attn').innerText(), "No result entered, though a later stop on this route has one");
    assert.equal(await p.locator('#arrivalsBoard [data-stop$="|810011"] .arr-attn').innerText(), "Not assigned to an inspector");
    let text = await p.locator("#arrivalsBoard").innerText();
    assert.match(text, /2 of 12 inspections/);
    assert.match(text, /2 inspections need attention today/);
    assert.match(text, /1 route is missing information on a stop/);
    assert.match(text, /1 route has no projected times/);
    // The stops with a past projected time and no result after them are not flagged.
    assert.equal(await p.locator('#arrivalsBoard [data-stop$="|810005"]').count(), 0);
    assert.match(await p.locator("#arrivalsScope").innerText(), /needing attention only/);
    // Copy List: the flagged stops, with their reasons.
    await p.locator("#arrCopy").click();
    await p.waitForFunction(() => window.__clip.length === 1);
    const lines = (await p.evaluate(() => window.__clip[0])).split("\r\n");
    assert.equal(lines.length, 3);
    assert.match(lines[1].split("\t")[11], /^Needs attention: No result entered/);
    assert.match(lines[2].split("\t")[11], /^Needs attention: Not assigned/);
    // Print shows the same list and what it could not check.
    await p.emulateMedia({media: "print"});
    assert.ok(await p.locator("#arrivalsBoard .arr-attn-notes").isVisible());
    assert.equal(await stops(p).count(), 2);
    await p.emulateMedia({media: "screen"});
    // It intersects the other filters.
    await p.locator("#arrInspectorsLabel").click();
    await p.locator('#arrInspectors input[value="BIZAA"]').check();
    await p.locator("#arrInspectorsLabel").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 1);
    await p.locator("#arrInspectorsLabel").click();
    await p.locator('#arrInspectors input[value="BIZAA"]').uncheck();
    await p.locator("#arrInspectorsLabel").click();
    // A late-entered result removes its flag; a reassignment removes the other.
    stage = "late"; await refresh();
    assert.equal(await label(), "Needs Attention (1)");
    assert.deepEqual((await stops(p).evaluateAll(els => els.map(e => e.getAttribute("data-stop")))).map(k => k.split("|").pop()), ["810011"]);
    stage = "moved"; await refresh();
    assert.equal(await label(), "Needs Attention (0)");
    assert.equal(await stops(p).count(), 0);
    assert.match(await p.locator("#arrivalsBoard").innerText(), /Nothing needs attention within these filters/);
    // Results that could not be read never read as a clean board.
    stage = "results_failed"; await refresh();
    text = await p.locator("#arrivalsBoard").innerText();
    assert.match(text, /entered results could not be read, so stops still waiting for a result cannot be checked/);
    assert.doesNotMatch(text, /Nothing needs attention/);
    assert.equal(await stops(p).count(), 1, "the unassigned stop is still listed");
    // An empty day, then a recovered one: the choice stays, counts follow.
    stage = "empty"; await refresh();
    assert.ok(await p.locator("#arrAttention").isChecked());
    assert.equal(await label(), "Needs Attention (0)");
    assert.match(await p.locator("#arrivalsBoard").innerText(), /No inspections are on today's routes/);
    await p.locator("#arrCopy").click();
    assert.match(await p.locator("#arrCopy").innerText(), /Nothing to copy/);
    stage = "base"; await refresh();
    assert.ok(await p.locator("#arrAttention").isChecked());
    assert.equal(await label(), "Needs Attention (2)");
    assert.equal(await stops(p).count(), 2);
    // A failed route read: no count, no stops, nothing that looks clean.
    stage = "failed"; await refresh();
    assert.equal(await label(), "Needs Attention");
    text = await p.locator("#arrivalsBoard").innerText();
    assert.match(text, /could not be read/);
    assert.doesNotMatch(text, /Nothing needs attention|need attention today/);
    stage = "base"; await refresh();
    await p.locator("#arrAttention").uncheck();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 12);
  });
  await scenario("INSP2 (7.23): a permit opens its exact inspections by Accela identity, the stop is focused, and Back returns to the row", async p => {
    // TEST-2026-0001 is the parent of two stops under another label; a loaded
    // SYN-2026-01002 shares a stop's label but is a different record; the
    // route's SYN-2026-01005 is in no list (route-only).
    const main = xml.replace('RECORD_ID="TEST-2026-0001" ', 'RECORD_ID="TEST-2026-0001" B1_PER_ID1="26SYN" B1_PER_ID2="00000" B1_PER_ID3="70003" ')
      .replace("</Details_Collection>", '<Details RECORD_ID="SYN-2026-01002" B1_PER_ID1="26SYN" B1_PER_ID2="00000" B1_PER_ID3="70099" ' +
        'ADDR_LINE="200 Sample Ave" DESCRIPTION="Porch" Intake_STATUS_DATE="2026-03-02T00:00:00" ACTIVE_WORKFLOW="Plan Review" ' +
        'PlanReview_STATUS="NULL" ZoningReview_STATUS="NULL" /></Details_Collection>');
    await p.route("**/ssrs.xml", r => r.fulfill({contentType: "application/xml", body: main}));
    await captureMail(p, "record");
    await serveArrivals(p);
    let reads = 0;
    p.on("request", r => { if (/arrival_predictions\.json/.test(r.url())) reads++; });
    await p.goto(origin); await count(p, 5);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    // An Inspections search that hides every stop, to be put back later.
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await stops(p).first().waitFor();
    // Reproduce same-day filters retained when the last matching stop left.
    await p.evaluate(() => {
      const status = document.getElementById("arrStatus");
      status.add(new Option("Previous (no stops)", "Previous", true, true));
      const box = document.createElement("input");
      box.type = "checkbox"; box.checked = true; box.value = "SYNTHETIC";
      document.getElementById("arrInspectors").appendChild(box);
      status.dispatchEvent(new Event("change"));
    });
    await p.locator("#arrSearch").fill("zzzz-no-match");
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 0);
    await p.locator('#sectionSwitch input[value="bcr"]').first().locator("..").click();
    await p.waitForFunction(() => !document.documentElement.getAttribute("data-layout"));
    await p.locator("#q").fill("2026");
    await p.waitForFunction(() => document.querySelectorAll(".rec[data-record-id]:not(.hidden)").length >= 2);
    const shownBefore = await p.locator(".rec[data-record-id]:not(.hidden)").count();
    const section = p.locator('#drawerBody [data-section="today_inspections"]');
    // Missing keys: no match is attempted.
    await p.locator('.rec[data-record-id="TEST-2026-0003"] .details-btn').click();
    await section.waitFor();
    assert.match(await section.innerText(), /no full Accela ID/);
    await p.keyboard.press("Escape");
    // Same label, different parent: its stop is not this permit's.
    await p.locator('.rec[data-record-id="SYN-2026-01002"] .details-btn').click();
    assert.match(await section.innerText(), /No inspection on today's routes for this permit/);
    await p.keyboard.press("Escape");
    // Two stops on the parent with another label, each with its own button.
    await p.locator('.rec[data-record-id="TEST-2026-0001"] .details-btn').click();
    await p.waitForFunction(() => /2 inspections on today/.test(document.querySelector('#drawerBody [data-section="today_inspections"]').textContent));
    const buttons = section.locator(".arr-goto");
    assert.equal(await buttons.count(), 2);
    assert.match(await buttons.nth(1).getAttribute("data-arr-goto"), /\|70003\|810004$/);
    // Keyboard: Enter lands on that exact stop, filters cleared and said so.
    await buttons.nth(1).focus();
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.documentElement.getAttribute("data-layout") === "routes");
    assert.match(await p.evaluate(() => document.activeElement.getAttribute("data-stop")), /\|810004$/);
    assert.ok(await p.locator("#arrivalsBoard .arr-focus").isVisible());
    assert.equal(await p.locator("#arrSearch").inputValue(), "");
    assert.ok(await p.locator("#arrBackBar").isVisible());
    assert.equal(await p.locator("#arrBack").innerText(), "Back to TEST-2026-0001");
    assert.match(await p.locator("#arrBackNote").innerText(), /filters were cleared/);
    // Back: the same list, filters and row, with focus on its Full Details.
    await p.locator("#arrBack").focus();
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => !document.documentElement.getAttribute("data-layout"));
    assert.equal(await p.locator("#q").inputValue(), "2026");
    assert.equal(await p.locator(".rec[data-record-id]:not(.hidden)").count(), shownBefore);
    assert.equal(await p.evaluate(() => document.activeElement.closest(".rec") && document.activeElement.closest(".rec").getAttribute("data-record-id")), "TEST-2026-0001");
    assert.equal(await p.locator("#arrSearch").inputValue(), "zzzz-no-match", "the Inspections search is put back");
    assert.equal(await p.locator("#arrStatus").inputValue(), "Previous");
    assert.equal(await p.locator("#arrInspectors input:checked").inputValue(), "SYNTHETIC");
    await p.locator("#arrInspectors input:checked").evaluate(el => { el.checked = false; });
    await p.locator("#arrStatus").evaluate(el => { el.value = ""; });
    // From the board: Details finds the record by identity, not by label.
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.locator("#arrSearch").fill("");
    await stops(p).first().waitFor();
    assert.equal(await p.locator("#arrBackBar").isVisible(), false);
    await p.locator('#arrivalsBoard [data-stop$="|810003"] .arr-details').click();
    await p.waitForFunction(() => /TEST-2026-0001/.test(document.getElementById("drawerTitle").textContent));
    await p.keyboard.press("Escape");
    // A shared label (SYN-2026-01002 is loaded as another record): route-only.
    await p.locator('#arrivalsBoard [data-stop$="|810002"] .arr-details').click();
    await p.waitForFunction(() => /not in any list loaded/.test(document.getElementById("drawerBody").textContent));
    assert.match(await section.innerText(), /1 inspection on today/);
    await p.keyboard.press("Escape");
    // A route-only permit: its Accela link and today's inspection.
    await p.locator('#arrivalsBoard [data-stop$="|810005"] .arr-details').click();
    await p.waitForFunction(() => /SYN-2026-01005/.test(document.getElementById("drawerTitle").textContent));
    assert.equal(await p.locator("#drawer a.pid").count(), 2);   // its number and Open In Accela
    // Show on Today's routes from the board's own window: no Back needed.
    await section.locator(".arr-goto").click();
    assert.match(await p.evaluate(() => document.activeElement.getAttribute("data-stop")), /\|810005$/);
    assert.equal(await p.locator("#arrBackBar").isVisible(), false);
    assert.equal(reads, 1, "one shared read serves the details and the board");
  });
  await scenario("Inspections: an earlier day's results compare projected and entered times", async p => {
    const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
    await serveArrivals(p);
    const asked = [];
    await p.route("**/arrival_review.json*", r => {
      const date = new URL(r.request().url()).searchParams.get("date");
      asked.push(date);
      const body = Object.assign({}, review, {date: date || review.date});
      const json = JSON.stringify(body);
      return r.fulfill({contentType: "application/json", body: date ? json.replace(/Sam Test/g, "Sam Updated") : json});
    });
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    assert.equal(asked.length, 0, "the earlier day is read only when asked for");
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => !!document.querySelector("#arrReviewBody .arr-rv-sum"));
    assert.equal(await p.locator("#arrivalsBoard").isVisible(), false);
    assert.equal(await p.locator("#arrivalsTitle").innerText(), "Earlier Day's Inspection Results");
    assert.deepEqual(asked, [null], "the server picks the previous weekday");
    assert.equal(await p.locator("#arrReviewDate").inputValue(), review.date);
    const text = await p.locator("#arrReviewBody").innerText();
    assert.match(text, /Results Entered/i);
    assert.match(text, /Outside by 105 min/);
    assert.match(text, /Projected, No Result Entered/);
    assert.doesNotMatch(text, /BIZAA|BIZCC/, "inspector names only");
    assert.equal(await p.locator("#arrReviewBody tr.arr-rv-alert").count(), 1, "a row more than 300 minutes off is red");
    assert.match(await p.locator("#arrReviewBody .arr-rv-sum tfoot").innerText(), /All Inspectors/);
    assert.deepEqual(await p.locator("#arrReviewInspector option").allInnerTexts(), ["All Inspectors", "Jo Sample", "Pat Example", "Sam Test"]);
    // 6.83: results entered in the same minute at two sites are compared.
    assert.equal(await p.locator("#arrReviewBody td", {hasText: "Same minute as another site"}).count(), 2);
    // 6.82: three tiles are Show filters; a second press shows everything again.
    await p.locator('#arrReviewBody button[data-show="unentered"]').click();
    assert.equal(await p.locator("#arrReviewShow").inputValue(), "unentered");
    assert.equal(await p.locator("#arrReviewBody tr[data-stop]").count(), 1);
    assert.equal(await p.locator('#arrReviewBody button[data-show="unentered"]').getAttribute("aria-pressed"), "true");
    await p.locator('#arrReviewBody button[data-show="unentered"]').click();
    assert.equal(await p.locator("#arrReviewShow").inputValue(), "");
    await p.locator('#arrReviewBody button[data-show="no_projection"]').click();
    assert.equal(await p.locator("#arrReviewBody tr[data-stop]").count(), 3);
    await p.locator("#arrReviewShow").selectOption("flag");
    assert.equal(await p.locator("#arrReviewBody tr[data-stop]").count(), 3);
    assert.equal(await p.locator('#arrReviewBody button[data-show="flag"]').getAttribute("aria-pressed"), "true");
    // 6.83: the one search box applies here too, with its words marked.
    await p.locator("#arrReviewShow").selectOption("");
    await p.locator("#arrSearch").fill("sam test");
    await p.waitForFunction(() => document.querySelectorAll("#arrReviewBody .arr-group").length === 1);
    assert.equal(await p.locator("#arrReviewBody .arr-group h3").innerText(), "Sam Test");
    assert.equal(await p.locator("#arrReviewBody .arr-group h3 mark").count(), 2);
    await p.locator("#arrSearch").fill("no such words");
    await p.waitForFunction(() => /No inspection matches these choices/.test(document.getElementById("arrReviewBody").textContent));
    await p.locator("#arrModeToday").click();
    assert.equal(await p.locator("#arrivalsBoard .arr-stop").count(), 0);
    await p.locator("#arrSearch").fill("");
    await p.locator("#arrModeReview").click();
    await p.locator("#arrReviewDate").fill("2026-12-10");
    await p.waitForFunction(() => /12\/10\/2026/.test(document.getElementById("arrReviewFresh").textContent));
    assert.deepEqual(asked, [null, "2026-12-10"]);
    assert.match(await p.locator("#arrReviewInspector").textContent(), /Sam Updated/);
    await p.locator("#arrModeToday").click();
    assert.equal(await p.locator("#arrivalsBoard").isVisible(), true);
    assert.equal(await p.locator("#arrivalsTitle").innerText(), "Today's Inspections");
  });
  await scenario("Inspections: earlier-day AM/PM slips are their own highlighted group", async p => {
    // 6.89 (maintainer): every entered time that looks like an AM/PM slip.
    const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
    const slip = review.rows.find(x => x.reason === "time_unreadable");
    slip.reason = "am_pm";
    slip.actual = {minutes: 135, time: "2:15 AM"};
    await serveArrivals(p);
    await p.route("**/arrival_review.json*", r => r.fulfill({contentType: "application/json", body: JSON.stringify(review)}));
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => !!document.querySelector('#arrReviewBody [data-group="ampm"]'));
    const groups = await p.locator("#arrReviewBody .arr-group").evaluateAll(gs => gs.map(g => g.getAttribute("data-group")));
    assert.equal(groups[0], "ampm", "first, ahead of the inspectors");
    assert.equal(await p.locator('#arrReviewBody [data-group="ampm"] h3').innerText(), "AM/PM");
    const row = p.locator('#arrReviewBody [data-group="ampm"] tr.arr-rv-ampm');
    assert.equal(await row.count(), 1);
    assert.match(await row.innerText(), /2:15 AM[\s\S]*AM\/PM slip/);
    // The whole row is highlighted: every cell has the same background.
    const backgrounds = await row.locator("td").evaluateAll(tds => tds.map(td => getComputedStyle(td).backgroundColor));
    assert.ok(backgrounds.length === 10 && backgrounds.every(b => b === backgrounds[0] && b !== "rgba(0, 0, 0, 0)"), backgrounds.join());
    assert.equal(await p.locator('#arrReviewBody tr[data-stop="' + slip.key + '"]').count(), 1, "not repeated in its inspector's table");
  });
  await scenario("Inspections: wrong-day comparison answers are refused and a retry recovers", async p => {
    const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
    await serveArrivals(p);
    let wrong = false;
    await p.route("**/arrival_review.json*", r => {
      const requested = new URL(r.request().url()).searchParams.get("date");
      return r.fulfill({contentType: "application/json", body: JSON.stringify(Object.assign({}, review,
        {date: wrong ? review.date : requested || review.date}))});
    });
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator('#sectionSwitch input[value=insp]').locator('..').click();
    await p.locator('#arrModeReview').click();
    await p.waitForFunction(() => !!document.querySelector('#arrReviewBody .arr-rv-sum'));
    wrong = true;
    await p.locator('#arrReviewDate').fill('2026-12-10');
    await p.waitForFunction(() => /another or invalid day/.test(document.getElementById('arrReviewBody').textContent));
    assert.equal(await p.locator('#arrReviewBody tr[data-stop]').count(), 0);
    assert.equal(await p.locator('#arrReviewDate').inputValue(), '2026-12-10');
    wrong = false;
    await p.locator('#arrReviewRefresh').click();
    await p.waitForFunction(() => !!document.querySelector('#arrReviewBody .arr-rv-sum'));
    assert.match(await p.locator('#arrReviewFresh').innerText(), /12\/10\/2026/);
  });
  await scenario("Inspections: an inspector with no entered results remains selectable", async p => {
    const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review_empty.json"), "utf8"));
    await serveArrivals(p);
    await p.route("**/arrival_review.json*", r => r.fulfill({contentType: "application/json", body: JSON.stringify(review)}));
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator('#sectionSwitch input[value=insp]').locator('..').click();
    await p.locator('#arrModeReview').click();
    await p.waitForFunction(() => !!document.querySelector('#arrReviewBody .arr-rv-sum'));
    await p.locator('#arrReviewInspector').selectOption('BIZCC');
    assert.equal(await p.locator('#arrReviewBody tr[data-stop]').count(), 2);
    assert.match(await p.locator('#arrReviewBody').innerText(), /Projected, No Result Entered/);
  });
  await scenario("Inspections: no section while the route source is the shipped placeholder", async p => {
    await serveArrivals(p, {status: {route_source: "not_verified"}});
    let asked = 0;
    p.on("request", req => { if (/arrival_predictions/.test(req.url())) asked++; });
    await p.goto(origin); await count(p, 4);
    await p.waitForTimeout(2500);                 // past the start-up read delay
    assert.deepEqual(await sections(p), ["Action Center", "Building Code Review", "Site Plan Review"]);
    assert.equal(await p.locator("#arrivalsPanel").isVisible(), false);
    assert.equal(asked, 0, "no routes are read");
  });

  await scenario("Inspections: synthetic routes open as their own board and leave the permit list as it was", async p => {
    await serveArrivals(p);
    await p.goto(origin); await count(p, 4);
    await p.locator("#q").fill("TEST-2026-0002"); await count(p, 1);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    assert.deepEqual(await sections(p), ["Action Center", "Building Code Review", "Site Plan Review", "Inspections"]);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    assert.equal(await p.locator(".filterbar").isVisible(), false);
    assert.equal(await p.locator(".list-wrap").isVisible(), false);
    assert.equal(await p.locator("#metricsBtn").isVisible(), false);
    const board = await p.locator("#arrivalsBoard").innerText();
    assert.match(board, /Synthetic test data from a developer file: not real inspections\./);
    assert.match(board, /Route-based projection; does not account for actual progress\./);
    assert.match(board, /11 of 11 inspections/);
    assert.match(await p.locator("#arrivalsFresh").innerText(), /^Routes for \d\d\/\d\d\/\d{4} · read /);
    // Display-only choices: search, hide completed, inspector, sort.
    await p.locator("#arrSearch").fill("SYN-2026-01003");
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 2);
    assert.match(await p.locator("#arrivalsBoard").innerText(), /2 of 11 inspections/);
    // 6.83: like the permit lists' search, the words are marked and every
    // word must match somewhere.
    assert.deepEqual(await p.locator("#arrivalsBoard mark").allInnerTexts(), ["SYN-2026-01003", "SYN-2026-01003"]);
    await p.locator("#arrSearch").fill("sample framing");
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 1);
    assert.equal(await p.locator("#arrivalsBoard .arr-stop .arr-type mark").innerText(), "Framing");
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

  // 7.44: a middle-click on a stop's permit number in the desktop window
  // takes the dashboard's Accela handoff, as in the permit lists.
  await scenario("Inspections: a middle-click on a permit number takes the Accela handoff in the desktop window", async p => {
    await serveArrivals(p);
    const posts = [];
    await p.route("**/open-accela", r => { posts.push(JSON.parse(r.request().postData())); return r.fulfill({status: 200, body: "ok"}); });
    await p.goto(origin + "/?window=app"); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    const link = p.locator("#arrivalsBoard .arr-permit a.pid").first();
    await link.click({button: "middle"});
    await p.waitForFunction(() => /handoff accepted/.test(document.getElementById("supportSummary").textContent));
    assert.equal(posts.length, 1);
    assert.equal(posts[0].url, await link.getAttribute("href"));
  });

  for (const app of [true, false]) await scenario("D-51: in " + (app ? "the desktop window" : "a browser tab") + " a permit number on both Inspections boards only opens Accela and never touches the clipboard", async p => {
    const opened = await watchPermitLinks(p, app), review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
    await serveArrivals(p);
    await p.route("**/arrival_review.json*", r => r.fulfill({contentType: "application/json", body: JSON.stringify(review)}));
    await p.goto(origin + (app ? "/?window=app" : "/")); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    const at = () => p.evaluate(() => { const e = document.activeElement; return [(e.closest("[data-stop]") || {dataset: {}}).dataset.stop, e.className.split(" ")[0]]; });
    for (const board of ["#arrivalsBoard", "#arrReviewBody"]) {
      if (board === "#arrReviewBody") {
        await p.locator("#arrModeReview").click();
        await p.waitForFunction(() => !!document.querySelector("#arrReviewBody a.pid"));
      }
      const alone = await p.locator(board + " .pid-wrap").evaluateAll(all => all.map(e => [e.children.length, e.textContent === e.closest("[data-record-id]").dataset.recordId]));
      assert.ok(alone.length); assert.ok(alone.every(([n, own]) => n === 1 && own), board + " " + JSON.stringify(alone));
      assert.equal(await p.locator(board + " .pid-copy, " + board + " .pid-menu").count(), 0);
      await usePermitLink(p, p.locator(board + " a.pid").first(), opened, board);
    }
    // Today's board: the next stop after the number is Details, and a refresh
    // keeps focus on the number.
    await p.locator("#arrModeToday").click();
    const link = p.locator("#arrivalsBoard a.pid").first();
    await link.focus(); const stop = (await at())[0];
    const read = p.waitForResponse(r => r.url().includes("/arrival_predictions.json"));
    await p.evaluate(() => { document.querySelector("#arrivalsBoard a.pid").dataset.old = "1"; document.getElementById("arrRefresh").click(); });
    await read; await p.waitForFunction(() => !document.querySelector("#arrivalsBoard a.pid[data-old]"));
    assert.deepEqual(await at(), [stop, "pid"]);
    await p.keyboard.press("Tab");
    assert.deepEqual(await at(), [stop, "arr-details"]);
    await p.locator("#arrivalsBoard .arr-details").first().click();
    await usePermitLink(p, p.locator("#drawer a.pid.dr-btn"), opened, "Inspections Full Details");
  });

  await scenario("7.36 (IWF-C): the Inspections board keeps its layout under the shorter header", async p => {
    await serveArrivals(p);
    for (const [width, height] of [[1920, 980], [1536, 780], [1280, 660]]) {
      await p.setViewportSize({width, height});
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
      await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
      await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
      const g = await p.evaluate(() => {
        const r = s => document.querySelector(s).getBoundingClientRect();
        return {overflow: document.documentElement.scrollWidth > innerWidth, header: r("header").bottom,
          refresh: r("#refreshBtn").top, sections: r("#sectionSwitch").top, search: r("#arrSearch").bottom,
          stop: r("#arrivalsBoard .arr-stop").top, vh: innerHeight};
      });
      const label = width + "x" + height + " " + JSON.stringify(g);
      assert.equal(g.overflow, false, label);
      // 7.83: one line on a city screen; a narrower window may take two.
      if (width >= 1340) assert.ok(Math.abs(g.refresh - g.sections) <= 8 && g.header <= 70, label);
      else assert.ok(g.header <= 160, label);
      assert.ok(g.search > g.header && g.stop < g.vh, label);
    }
  });

  await scenario("Inspections: keyboard folding survives a refresh with focus kept; Copy List copies the shown stops", async p => {
    await captureMail(p, "record");
    await serveArrivals(p);
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    await p.waitForFunction(() => /Today's inspections read: 11 inspections\./.test(document.getElementById("arrivalsLive").textContent));
    // The first group's heading is a button: fold it from the keyboard.
    const toggle = p.locator("#arrivalsBoard .arr-toggle").first();
    await toggle.focus();
    await p.keyboard.press("Enter");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(await p.locator("#arrivalsBoard .arr-stop:visible").count(), 10);   // the first group, Building, has one stop
    assert.match(await p.locator("#arrivalsBoard").innerText(), /11 of 11 inspections/);      // folded stops still count
    // A refresh redraws the board: the group stays folded and keeps focus.
    await p.locator("#arrRefresh").click();
    await p.locator("#arrivalsBoard .arr-toggle").first().focus();
    await p.locator("#arrSort").selectOption("time");          // a redraw while the toggle...
    await p.locator("#arrivalsBoard .arr-toggle").first().focus();
    await p.locator("#arrHideDone").dispatchEvent("change");   // ...has focus
    assert.equal(await p.locator("#arrivalsBoard .arr-toggle").first().getAttribute("aria-expanded"), "false");
    assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains("arr-toggle")), true);
    await p.keyboard.press(" ");
    assert.equal(await p.locator("#arrivalsBoard .arr-toggle").first().getAttribute("aria-expanded"), "true");
    // Copy List: one row per shown inspection, under the board's columns.
    await p.locator("#arrSearch").fill("SYN-2026-01003");
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 2);
    await p.locator("#arrCopy").click();
    await p.waitForFunction(() => window.__clip.length === 1);
    const lines = (await p.evaluate(() => window.__clip[0])).split("\r\n");
    assert.equal(lines[0].split("\t")[0], "Inspector");
    assert.equal(lines.length, 3);
    assert.ok(lines.slice(1).every(l => l.split("\t")[2] === "SYN-2026-01003"));
    assert.match(await p.locator("#arrCopy").innerText(), /Copied 2 inspections/);
  });

  await scenario("Inspections: a failed route read shows advice and no stops", async p => {
    await serveArrivals(p, {answer: {format: PROJECTED.format, schema: PROJECTED.schema, date: "",
      source: {state: "failed", category: "query"}, calculated_at: new Date().toISOString(), routes: [], stops: [], unassigned: []}});
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => /could not be read/.test(document.getElementById("arrivalsBoard").textContent));
    assert.equal(await stops(p).count(), 0);
    assert.doesNotMatch(await p.locator("#arrivalsBoard").innerText(), /Routes may not be entered yet/);
  });

  await scenario("Inspections: a malformed answer is refused whole", async p => {
    await serveArrivals(p, {change: env => { env.stops[0].prediction = {pred_min: "soon"}; }});
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => /could not be read \(/.test(document.getElementById("arrivalsBoard").textContent));
    assert.equal(await stops(p).count(), 0);
  });

  await scenario("Inspections: problem reports name the visible section rather than its hidden permit view", async p => {
    await serveArrivals(p);
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator('#sectionSwitch input[value=insp]').locator('..').click();
    await openSupport(p);
    await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
    assert.match(await p.locator('#problemPreview').innerText(), /Where: Inspections \(insp\)/);
    // 6.94: the Inspections choices, not the hidden permit view's filters.
    assert.match(await p.locator('#problemPreview').innerText(), /Inspections view: today's inspections\nSearch: none\nInspectors: /);
    await p.keyboard.press('Escape');
    await p.locator('#sectionSwitch input[value=bcr]').locator('..').click();
    await p.locator('#moreMenuBtn').click();await p.locator('#problemBtn').click();
    assert.match(await p.locator('#problemPreview').innerText(), /Where: Building Code Review > Building Code \(plan\)/);
  });

  await scenario("Inspections: an unanswered refresh times out, retains the prior read and can recover", async p => {
    const html = fs.readFileSync(path.join(root, "Permit_Review_Dashboard.html"), "utf8")
      // Shorten only the deliberately stalled refresh. The initial status
      // probe and recovery must still work on a busy test machine.
      .replace("REQUEST_TIMEOUT_MS: 120000",
        "get REQUEST_TIMEOUT_MS(){ return window.testStalledRefresh ? 250 : 120000; }");
    await p.route(origin + "/", r => r.fulfill({contentType: "text/html", body: html}));
    await serveArrivals(p);
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    await p.waitForFunction(() => !document.getElementById("arrRefresh").disabled);
    const hang = () => {}; // deliberately no headers/body from this synthetic endpoint
    await p.route("**/arrival_predictions.json*", hang);
    await p.evaluate(() => { window.testStalledRefresh = true; });
    await p.locator("#arrRefresh").click();
    await p.waitForFunction(() => /latest read failed/.test(document.getElementById("arrivalsBoard").textContent));
    assert.equal(await p.locator("#arrRefresh").isEnabled(), true);
    assert.equal(await stops(p).count(), 11);
    await p.unroute("**/arrival_predictions.json*", hang);
    await p.evaluate(() => { window.testStalledRefresh = false; });
    await p.locator("#arrRefresh").click();
    await p.waitForFunction(() => !document.getElementById("arrRefresh").disabled &&
      !/latest read failed/.test(document.getElementById("arrivalsBoard").textContent));
    assert.equal(await stops(p).count(), 11);
  });

  // 6.92 (staff request): fold or open every inspector group at once.
  await scenario("Inspections: Collapse All and Expand All cover every group in both views and survive a refresh", async p => {
    const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
    await serveArrivals(p);
    await p.route("**/arrival_review.json*", r => r.fulfill({json: review}));
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    const states = root => p.locator(root + " .arr-toggle").evaluateAll(ts => ts.map(t => t.getAttribute("aria-expanded")));
    await p.locator("#arrFoldAll").click();
    assert.ok((await states("#arrivalsBoard")).every(v => v === "false"));
    assert.equal(await p.locator("#arrivalsBoard .arr-stop:visible").count(), 0);
    assert.match(await p.locator("#arrivalsBoard").innerText(), /11 of 11 inspections/);
    await p.locator("#arrRefresh").click();
    await p.waitForFunction(() => !document.getElementById("arrRefresh").disabled);
    assert.ok((await states("#arrivalsBoard")).every(v => v === "false"), "a refresh keeps them folded");
    await p.locator("#arrivalsBoard .arr-toggle").first().click();
    const one = await states("#arrivalsBoard");
    assert.equal(one[0], "true");
    assert.ok(one.slice(1).every(v => v === "false"));
    await p.locator("#arrOpenAll").click();
    assert.ok((await states("#arrivalsBoard")).every(v => v === "true"));
    assert.equal(await p.locator("#arrivalsBoard .arr-stop:visible").count(), 11);
    // Earlier Day's results: its groups fold the same way.
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrReviewBody .arr-group").length > 2);
    await p.locator("#arrReviewFoldAll").click();
    assert.ok((await states("#arrReviewBody")).every(v => v === "false"));
    assert.equal(await p.locator("#arrReviewBody .arr-rv tbody tr:visible").count(), 0);
    await p.locator("#arrReviewBody .arr-toggle").first().press("Enter");
    assert.equal((await states("#arrReviewBody"))[0], "true");
    await p.locator("#arrReviewOpenAll").click();
    assert.ok((await states("#arrReviewBody")).every(v => v === "true"));
  });

  await scenario("Inspections: an empty refresh keeps today's selected route, category and status", async p => {
    let empty = false;
    await serveArrivals(p, {change(env){
      if (empty) clearDay(env);
    }});
    await p.goto(origin);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await stops(p).first().waitFor();
    await p.locator("#arrInspectorsLabel").click();
    const box = p.locator('#arrInspectors input[value="BIZAA"]');
    await box.check();
    await p.locator("#arrInspectorsLabel").click();
    await p.locator("#arrCategory").selectOption("Building");
    await p.locator("#arrStatus").selectOption("Scheduled");
    const matching = await stops(p).count();
    assert.ok(matching > 0 && matching < 11);
    for (empty of [true, false]) {
      await p.locator("#arrRefresh").click();
      await p.waitForFunction(() => !document.getElementById("arrRefresh").disabled);
      assert.equal(await stops(p).count(), empty ? 0 : matching);
      assert.equal(await p.locator("#arrStatus").inputValue(), "Scheduled");
      assert.equal(await p.locator("#arrCategory").inputValue(), "Building");
      assert.ok(await box.isChecked());
      const labels = await p.locator('#arrInspectors label:has(input:checked), #arrCategory option:checked, #arrStatus option:checked').allTextContents();
      assert.equal(labels.length, 3);
      for (const label of labels) assert.equal(label.includes("(no stops)"), empty);
    }
  });

  await scenario("Inspections: a hidden automatic refresh resumes even with a fresh route snapshot", async p => {
    await p.addInitScript(() => {
      const schedule = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...args) => {
        if (ms >= 540000 && ms <= 660000) {
          window.refreshWhileHidden = fn;
          return -7;
        }
        return schedule(fn, ms, ...args);
      };
    });
    let reads = 0;
    await serveArrivals(p, {change(){ reads++; }});
    await p.goto(origin);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await stops(p).first().waitFor();
    await p.evaluate(() => {
      Object.defineProperty(document, "hidden", {configurable:true, value:true});
      const timer = window.refreshWhileHidden;
      window.refreshWhileHidden = null;
      timer();
      Object.defineProperty(document, "hidden", {configurable:true, value:false});
      document.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await p.waitForFunction(() => !!window.refreshWhileHidden, null, {timeout:4000});
    assert.equal(reads, 2, "a single read restarts polling");
  });

  // D-06, D-07: the permit lists' own box and button, on both views.
  await scenario("Inspections: when nothing matches, Reset Filters shows every inspection again, and Full Details looks as in the lists", async p => {
    await serveArrivals(p);
    const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
    await p.route("**/arrival_review.json*", r => r.fulfill({contentType: "application/json", body: JSON.stringify(review)}));
    await p.goto(origin);
    await p.waitForFunction(() => !document.getElementById("refreshBtn").disabled);
    const look = sel => p.locator(sel).first().evaluate(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect();
      return [e.innerText, Math.round(r.width), Math.round(r.height), c.fontSize, c.fontWeight, c.borderRadius, c.color]; });
    const inList = await look(".rec:not(.hidden) .details-btn");
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await stops(p).first().waitFor();
    assert.deepEqual(await look("#arrivalsBoard .arr-details"), inList);
    assert.match(await p.locator("#arrivalsBoard .arr-details").first().getAttribute("aria-label"), /^Full Details for SYN-/);
    const all = await stops(p).count(), focused = () => p.evaluate(() => document.activeElement.id);
    // Every filter at once; the sort is not a filter and stays.
    const sort = await p.locator("#arrSort option").nth(1).getAttribute("value");
    await p.locator("#arrSort").selectOption(sort);
    await p.locator("#arrCategory").selectOption({index: 1}); await p.locator("#arrStatus").selectOption({index: 1});
    await p.locator("#arrHideDone").check(); await p.locator("#arrAttention").check();
    await p.locator("#arrInspectors input").first().evaluate(e => { e.checked = true; e.dispatchEvent(new Event("change", {bubbles: true})); });
    await p.locator("#arrSearch").fill("no such words");
    const reset = p.locator("#arrivalsBoard .empty-state button");
    assert.equal(await reset.innerText(), "Reset Filters");
    await reset.focus(); await p.keyboard.press("Enter");
    assert.equal(await stops(p).count(), all);
    assert.equal(await focused(), "arrSearch");
    assert.deepEqual(await p.evaluate(() => [...["arrSearch", "arrCategory", "arrStatus", "arrSort"].map(id => document.getElementById(id).value),
      document.getElementById("arrHideDone").checked, document.getElementById("arrAttention").checked,
      document.querySelectorAll("#arrInspectors input:checked").length]), ["", "", "", sort, false, false, 0]);
    await p.locator("#arrModeReview").click();
    const rows = p.locator("#arrReviewBody tr[data-stop]");
    await rows.first().waitFor();
    const every = await rows.count(), day = await p.locator("#arrReviewDate").inputValue();
    await p.locator("#arrReviewShow").selectOption("flag"); await p.locator("#arrReviewInspector").selectOption({index: 1});
    await p.locator("#arrSearch").fill("no such words");
    await p.locator("#arrReviewBody .empty-state button").click();
    assert.equal(await rows.count(), every);
    assert.deepEqual([await focused(), await p.locator("#arrReviewShow").inputValue(), await p.locator("#arrReviewInspector").inputValue(),
      await p.locator("#arrReviewDate").inputValue()], ["arrSearch", "", "", day]);
  });

  // 6.92 (staff request): optional personal defaults for Inspections.
  await scenario("Inspections: saved filters survive an empty first read and failed storage writes are visible", async p => {
    let empty = true;
    await serveArrivals(p, {change(env){
      if (empty) clearDay(env);
    }});
    await p.addInitScript(() => localStorage.setItem("permit-dash-inspections-defaults",
      JSON.stringify({open:true, choices:{inspectors:["BIZAA"]}})));
    await p.goto(origin);
    await p.locator("#arrivalsBoard .arr-empty").waitFor();
    const save = p.locator("#arrSaveChoices");
    assert.ok(await save.isDisabled());
    empty = false;
    await p.locator("#arrRefresh").click();
    await stops(p).first().waitFor();
    assert.ok(await p.locator('#arrInspectors input[value="BIZAA"]').isChecked());
    assert.equal(await save.innerText(), "Choices Saved");
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("denied"); }; });
    await p.locator("#arrStartHere").click();
    assert.ok(await p.locator("#arrStartHere").isChecked());
    assert.match(await p.locator("#arrPrefsNotice").innerText(), /could not save/i);
    await save.click();
    assert.equal(await save.innerText(), "Choices Saved");
  });

  await scenario("7.63: a Status choice saved in Accela's other spelling still filters", async p => {
    await serveArrivals(p);
    await p.addInitScript(() => localStorage.setItem("permit-dash-inspections-defaults",
      JSON.stringify({open:true, choices:{status:"SCHEDULED"}})));
    await p.goto(origin);
    await stops(p).first().waitFor();
    assert.equal(await p.locator("#arrStatus").inputValue(), "Scheduled");
    assert.ok(await p.locator("#arrStatus option").count() > 1);
    assert.equal(await p.locator("#arrSaveChoices").innerText(), "Choices Saved");
    await p.locator("#arrSaveChoices").click();
    assert.equal(await p.locator("#arrSaveChoices").innerText(), "Save My Choices");
  });

  await scenario("Inspections: saved choices and Open The Dashboard Here return after a reload; clearing forgets them", async p => {
    await serveArrivals(p);
    await p.goto(origin); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 11);
    const first = p.locator("#arrInspectors input").first();
    const who = await first.getAttribute("value");
    await p.locator("#arrInspectors").locator("..").locator("summary").click();
    await first.check();
    await p.locator("#arrInspectors").locator("..").locator("summary").click();   // close the picker
    await p.locator("#arrSort").selectOption("street");
    await p.locator("#arrHideDone").check();
    assert.equal(await p.locator("#arrSaveChoices").innerText(), "Save My Choices");
    await p.locator("#arrSaveChoices").click();
    assert.equal(await p.locator("#arrSaveChoices").innerText(), "Choices Saved");
    // One place to open on: the Action Center's own box gives way.
    await p.evaluate(() => { const b = document.getElementById("actStartHere"); b.checked = true; b.dispatchEvent(new Event("change", {bubbles: true})); });
    await p.locator("#arrStartHere").check();
    assert.deepEqual(await p.evaluate(() => [document.getElementById("actStartHere").checked, JSON.parse(localStorage.getItem("permit-dash-action-center")).open]), [false, false]);
    const shown = await stops(p).count();
    await p.reload(); await count(p, 4);
    // Opens on Inspections with the same choices, without a click.
    await p.waitForFunction(() => document.documentElement.getAttribute("data-layout") === "routes");
    await p.waitForFunction(n => document.querySelectorAll("#arrivalsBoard .arr-stop").length === n, shown);
    assert.equal(await p.locator("#arrInspectors input[value=\"" + who + "\"]").isChecked(), true);
    assert.equal(await p.locator("#arrSort").inputValue(), "street");
    assert.equal(await p.locator("#arrHideDone").isChecked(), true);
    assert.equal(await p.locator("#arrStartHere").isChecked(), true);
    assert.equal(await p.locator("#arrSaveChoices").innerText(), "Choices Saved");
    // A change offers an update; clicking when they match forgets them.
    await p.locator("#arrSort").selectOption("route");
    assert.equal(await p.locator("#arrSaveChoices").innerText(), "Update Saved Choices");
    await p.locator("#arrSort").selectOption("street");
    await p.locator("#arrSaveChoices").click();
    assert.equal(await p.locator("#arrSaveChoices").innerText(), "Save My Choices");
    await p.locator("#arrStartHere").uncheck();
    await p.reload(); await count(p, 4);
    await p.waitForFunction(() => document.querySelectorAll("#sectionSwitch .section-opt").length === 4);
    assert.equal(await p.evaluate(() => document.documentElement.getAttribute("data-layout")), null, "opens on the permit lists again");
    assert.equal(await p.evaluate(() => localStorage.getItem("permit-dash-inspections-defaults")), null);
  });

  // D-08, D-09, D-23, D-24: the cleared-order day (tools/make_arrival_cases.py,
  // order_cases) on both boards, at its own clock.
  await scenario("DV6: cleared route orders show no wrong time on either board, and finished stops mark earlier ones", async p => {
    const read = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "arrival_cases_days.json"), "utf8")).reads.find(r => r.expected.id === "ORD1");
    const why = " Accela cleared the route order of other stops on this route";
    await p.clock.setFixedTime(new Date(read.expected.at));
    await serveArrivals(p, {answer: read.today, status: {route_source: "live"}});
    await p.route("**/arrival_review.json*", r => r.fulfill({json: read.review}));
    await p.goto(origin);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 48);
    const when = (board, id, cell) => p.locator(board + ' [data-stop$="|' + id + '"] ' + cell).textContent();
    for (const [id, want] of Object.entries(read.expected.stops)) {
      const text = await when("#arrivalsBoard", id, ".arr-when");
      assert.equal(text.includes("No projected time:" + why), want.reasons.length === 1, id);
      assert.equal(/No result yet/.test(text), want.progress === "passed", id);
      if (want.projected) assert.ok(text.startsWith(want.projected), id + " " + text);
    }
    assert.equal(await p.locator("#arrAttentionLabel").innerText(), "Needs Attention (6)");
    // D-11: ticked, it says how many finished stops have no place on the route.
    const cleared = /Accela cleared the route order of 12 finished stops\. An earlier stop still waiting for a result may be missing from this list\./;
    assert.doesNotMatch(await p.locator("#arrivalsBoard").innerText(), cleared);
    await p.locator("#arrAttention").check();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 6);
    assert.match(await p.locator("#arrivalsBoard .arr-attn-notes").innerText(), cleared);
    await p.emulateMedia({media: "print"});
    assert.equal(await p.locator("#arrivalsBoard .arr-attn-notes").isVisible(), true);
    await p.emulateMedia({media: null});
    await p.locator("#arrAttention").uncheck();
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrReviewBody [data-stop]").length === 24);
    const row = id => p.locator('#arrReviewBody [data-stop$="|' + id + '"]').textContent();
    assert.match(await row("52013"), new RegExp("No projection:" + why));     // was 80 min off
    assert.match(await row("52031"), /\+10 min.*Within/);                      // entered before the cleared stop
    assert.match(await row("52014"), new RegExp("No projection:" + why));     // still listed, no time
    assert.match(await row("52024"), /10:51 AM/);
  });
  // D-39, D-50: the called-off day (off_cases). The board is first read before
  // BIF1's second stop is cancelled, then refreshed.
  await scenario("DV6: a Cancelled Or Rescheduled inspection stays on the board without a time, and later stops skip it", async p => {
    const read = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "arrival_cases_days.json"), "utf8")).reads.find(r => r.expected.id === "OFF1");
    const stopOf = (env, id) => env.stops.find(s => s.inspection_id === id);
    let cancelled = false;
    await captureMail(p, "record");
    await p.clock.setFixedTime(new Date(read.expected.at));
    await serveArrivals(p, {answer: read.today, status: {route_source: "live"}, change: env => {
      if (cancelled) return;
      env.source.snapshot_hash = "0".repeat(64);
      const s = stopOf(env, "61012");
      Object.assign(s, {status: "Scheduled", flags: [], progress: "planned"});
      s.prediction = JSON.parse(JSON.stringify(Object.assign({}, stopOf(env, "61082").prediction)));     // 9:36 AM
    }});
    await p.route("**/arrival_review.json*", r => r.fulfill({json: read.review}));
    await p.goto(origin);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-stop").length === 35);
    const when = id => p.locator('#arrivalsBoard [data-stop$="|' + id + '"] .arr-when').textContent();
    assert.match(await when("61012"), /^9:36 AM/);
    cancelled = true;
    await p.locator("#arrRefresh").click();
    await p.waitForFunction(() => /^Cancelled$/.test(document.querySelector('#arrivalsBoard [data-stop$="|61012"] .arr-when').textContent));
    assert.match(await p.locator("#arrivalsPanel").innerText(), /Route change observed at 1:00 PM CT\./);
    const flagWord = f => f.includes("cancelled") ? "Cancelled" : f.includes("rescheduled") ? "Rescheduled" : "";
    for (const [id, want] of Object.entries(read.expected.stops)) {
      const text = await when(id);
      if (flagWord(want.flags)) assert.equal(text, flagWord(want.flags), id);
      else if (want.projected) assert.ok(text.startsWith(want.projected), id + " " + text);
    }
    for (const [who, ids] of Object.entries(read.expected.routes)) {
      const keys = await p.locator('#arrivalsBoard [data-group="i:' + who + '"] .arr-stop').evaluateAll(els => els.map(e => e.getAttribute("data-stop").split("|").pop()));
      assert.deepEqual(keys, ids, who);
    }
    assert.match(await p.locator("#arrivalsBoard .arr-counts").innerText(), /6 cancelled, 3 rescheduled$/);
    assert.equal(await p.locator("#arrAttentionLabel").innerText(), "Needs Attention (0)");
    // Not completed: Hide Completed keeps them, and Copy List says why there is no time.
    await p.locator("#arrHideDone").check();
    assert.equal(await p.locator('#arrivalsBoard [data-stop$="|61073"]').count(), 1);
    await p.locator("#arrCopy").click();
    await p.waitForFunction(() => window.__clip.length > 0);
    const copied = await p.evaluate(() => window.__clip.join("\n"));
    assert.match(copied, /Cancelled: no projected time/);
    assert.match(copied, /Rescheduled: no projected time/);
    // Printed as shown.
    await p.emulateMedia({media: "print"});
    assert.equal(await p.locator('#arrivalsBoard [data-stop$="|61032"] .arr-when').isVisible(), true);
    await p.emulateMedia({media: null});
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrReviewBody [data-stop]").length === 30);
    const row = id => p.locator('#arrReviewBody [data-stop$="|' + id + '"]').textContent();
    assert.match(await row("62012"), /CancelledCancelled$/);
    assert.match(await row("62032"), /RescheduledRescheduled$/);
    assert.doesNotMatch(await row("62042"), /within|outside| min/i);
    // Their own card filters them; the Show choice says the same.
    await p.locator('#arrReviewBody [data-show="called_off"]').click();
    await p.waitForFunction(() => document.querySelectorAll("#arrReviewBody [data-stop]").length === 5);
    assert.equal(await p.locator("#arrReviewShow option:checked").innerText(), "Cancelled Or Rescheduled");
    assert.equal(await p.locator("#arrReviewBody .arr-name").innerText(), "Cancelled Or Rescheduled");
  });
  // DV6: the arrival decision cases (tools/make_arrival_cases.py) on their
  // fixed clock (10:31 AM in Madison, 18 March 2099): the server's own
  // answers for today and the day before. Each route lists its stops in the
  // hand-written order, results with a cleared route order first; times
  // moved by an entered result, compressed into the day and slowed at midday
  // are the ones worked out by hand; Needs Attention, Copy List and the
  // earlier day's same-parent match follow.
  await scenario("DV6: inspection routes, times, Needs Attention and the earlier day match the hand-written cases", async p => {
    const fix = n => JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", n), "utf8"));
    const doc = fix("arrival_cases.json"), expected = doc.expected[0];
    const today = fix("arrival_cases_today.json"), review = fix("arrival_cases_review.json");
    await captureMail(p, "record");
    await p.clock.setFixedTime(new Date("2099-03-18T15:31:00Z"));
    await serveArrivals(p, {answer: today, status: {route_source: "live"}});
    await p.route("**/arrival_review.json*", r => r.fulfill({json: review}));
    await p.goto(origin);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(n => document.querySelectorAll("#arrivalsBoard .arr-stop").length === n, expected.counts.stops);
    for (const [who, route] of Object.entries(expected.routes)) {
      const keys = await p.locator('#arrivalsBoard [data-group="i:' + who + '"] .arr-stop').evaluateAll(els => els.map(e => e.getAttribute("data-stop").split("|").pop()));
      assert.deepEqual(keys, route.stops, who);
    }
    // textContent: groups below the fold are drawn later (content-visibility).
    const time = id => p.locator('#arrivalsBoard [data-stop$="|' + id + '"] .arr-time').textContent();
    assert.equal(await time("1103"), "9:20 AM");    // follows P2's 9:20 result at the same address
    assert.equal(await time("2303"), "10:44 AM");   // follows the 10:05 result
    assert.equal(await time("2102"), "12:06 PM");   // a drive in the midday slowdown
    assert.equal(await time("2204"), "3:15 PM");    // compressed into the day
    assert.match(await p.locator('#arrivalsBoard [data-stop$="|2302"]').textContent(), /Resulted; route order cleared in Accela/);
    assert.equal(await p.locator("#arrAttentionLabel").innerText(), "Needs Attention (4)");
    await p.locator("#arrCopy").click();
    await p.waitForFunction(() => window.__clip.length === 1);
    const lines = (await p.evaluate(() => window.__clip[0])).split("\r\n");
    assert.equal(lines.length, expected.counts.stops + 1);
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => /was rough/i.test(document.getElementById("arrReviewBody").textContent));
    const changed = await p.locator('#arrReviewBody [data-stop$="|9115"]').textContent();
    // Entered after two results whose orders were cleared: not compared (D-23).
    assert.match(changed, /No projection: Accela cleared the route order of other stops on this route/);
    assert.match(await p.locator('#arrReviewBody [data-stop$="|9101"]').textContent(), /\+10 min.*Within/);
    assert.match(changed, /BLDNRC-2099-00095/);
  });

  // D-04: a finished stop's projection was drawn at 60% opacity.
  for (const theme of ["light", "dark"]) await scenario("D-04: every text on a finished stop has a contrast of at least 4.5:1 in the " + theme + " theme, and finished stops differ by more than colour", async p => {
    const review = JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"));
    const progress = JSON.parse(fs.readFileSync(path.join(DIR, "derived_progress.json"), "utf8"));
    const slip = review.rows.find(x => x.reason === "time_unreadable");
    slip.reason = "am_pm"; slip.actual = {minutes: 135, time: "2:15 AM"};
    // Finished stops with a time (one also with a tied order), then finished
    // stops with no time, among them one whose route order was cleared.
    let answer = JSON.parse(JSON.stringify(PROJECTED));
    const entered = progress.stops.find(s => s.key.endsWith("|810001"));
    for (const id of ["|810001", "|810008"]) Object.assign(answer.stops.find(s => s.key.endsWith(id)),
      {status: entered.status, result: entered.result, entered: entered.entered, actual: entered.actual});
    await p.route("**/arrival_status.json", r => r.fulfill({json: STATUS}));
    await p.route("**/arrival_predictions.json*", r => {
      const now = new Date().toISOString();
      return r.fulfill({json: {...answer, date: new URL(r.request().url()).searchParams.get("date"), calculated_at: now,
        source: {...answer.source, fetched_at: now, freshness: "synthetic"}}});
    });
    await p.route("**/arrival_review.json*", r => r.fulfill({json: review}));
    await p.addInitScript(() => { const add = () => { const s = document.createElement("style"); s.textContent = "*{transition:none!important}"; document.head.append(s); }; document.addEventListener("DOMContentLoaded", add); });
    await p.goto(origin); await count(p, 4);
    if (await p.evaluate(() => document.documentElement.dataset.theme || "light") !== theme) {
      await openDisplay(p); await p.locator("#themeToggle").click(); await p.keyboard.press("Escape");
    }
    assert.equal(await p.evaluate(() => document.documentElement.dataset.theme || "light"), theme);
    await openInspections(p);
    const check = async (selector, words) => {
      const found = await textContrast(p, selector);
      for (const w of words) assert.ok(found.some(t => t.text.includes(w)), selector + " shows " + w);
      assert.deepEqual(found.filter(t => t.ratio < 4.5), [], theme + " " + selector);
    };
    const done = "#arrivalsBoard .arr-done", later = "#arrivalsBoard .arr-stop:not(.arr-done)";
    assert.equal(await p.locator(done).count(), 2);
    await check(done, ["Low Confidence", "Same order as another stop", "Full Details", "8:42 AM", "Rebar"]);
    // Told apart without colour: regular type instead of bold for the
    // projection, and an entered time beside it.
    const weight = s => p.locator(s + " .arr-time").evaluateAll(all => Array.from(new Set(all.map(e => getComputedStyle(e).fontWeight))));
    assert.deepEqual([await weight(done), await weight(later)], [["400"], ["700"]]);
    assert.ok((await p.locator(done + " .arr-actual").allInnerTexts()).every(t => t));
    assert.ok((await p.locator(later + " .arr-actual").allInnerTexts()).every(t => !t));
    await p.locator("#arrSearch").fill("rebar");
    await p.waitForFunction(() => !!document.querySelector("#arrivalsBoard .arr-done mark"));
    await check(done, ["Rebar"]);
    await p.locator("#arrSearch").fill("");
    answer = progress;
    await p.locator("#arrRefresh").click();
    await p.waitForFunction(() => document.querySelectorAll("#arrivalsBoard .arr-done").length === 3);
    await check(done, ["Resulted; route order cleared in Accela", "No projected time"]);
    // The Earlier Day's results: every row there is a finished stop.
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => !!document.querySelector("#arrReviewBody tr.arr-rv-ampm"));
    assert.equal(await p.locator("#arrReviewBody tr.arr-rv-alert").count(), 1);
    await check("#arrReviewBody", ["2:15 AM", "Within", "Same minute as another site"]);
  });

  // TRIAL-79: as in the permit lists (7.50), an unread board is not an empty one.
  await scenario("Copy List in Inspections says Still loading until the board or the earlier day has been read, then Nothing to copy only for an empty or failed one", async p => {
    let stage = "base", gate, release;
    const hold = () => { gate = new Promise(r => { release = r; }); };
    hold();
    await serveArrivals(p, {change: env => { if (stage === "empty") clearDay(env); }});
    await p.route("**/arrival_predictions.json*", async r => { await gate; return stage === "failed" ? r.fulfill({status: 503, body: "synthetic outage"}) : r.fallback(); });
    await p.route("**/arrival_review.json*", async r => { await gate; return stage === "failed" ? r.fulfill({status: 503, body: "synthetic outage"}) :
      r.fulfill({json: JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"))}); });
    await p.addInitScript(() => { window.__clip = []; Object.defineProperty(navigator, "clipboard", {configurable: true, value: {
      write: async items => { window.__clip.push(await (await items[0].getType("text/plain")).text()); }}}); });
    // Blanked first, so the last message (held for 4 s) is never read as the new one.
    const press = async (id, want) => {
      await p.locator(id).evaluate(b => { b.firstChild.data = "?"; }); await p.locator(id).click();
      await p.waitForFunction(id => document.querySelector(id).textContent !== "?", id);
      assert.match(await p.locator(id).textContent(), want);
    };
    const refreshed = () => p.waitForFunction(() => !document.getElementById("arrRefresh").disabled && !/Reading today/.test(document.getElementById("arrivalsBoard").textContent));
    await p.goto(origin); await count(p, 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await press("#arrCopy", /^Still loading$/);
    assert.equal(await p.evaluate(() => window.__clip.length), 0);
    release(); await stops(p).first().waitFor();
    await press("#arrCopy", /^Copied \d+ inspections$/);
    // A refresh over a board on screen copies that board.
    hold(); await p.locator("#arrRefresh").click();
    await press("#arrCopy", /^Copied \d+ inspections$/);
    stage = "empty"; release(); await p.waitForFunction(() => /No inspections are on today/.test(document.getElementById("arrivalsBoard").textContent));
    await press("#arrCopy", /^Nothing to copy$/);
    // The earlier day has its own list and button.
    hold(); stage = "base"; await p.locator("#arrModeReview").click();
    const review = await p.evaluate(() => [...document.querySelectorAll("#arrivalsPanel button")].find(b => /review.*copy|copy.*review/i.test(b.id)).id);
    await press("#" + review, /^Still loading$/);
    release(); await p.waitForFunction(() => /\d/.test(document.getElementById("arrReviewBody").textContent) && !/Reading that day/.test(document.getElementById("arrReviewBody").textContent));
    await press("#" + review, /^Copied \d+ inspections$/);
    // Failed with no board at all: not still loading for ever.
    stage = "failed"; await p.goto(origin); await count(p, 4);
    await p.locator("#sectionSwitch input[value=insp]").locator("..").click();
    await p.waitForFunction(() => /could not be read/.test(document.getElementById("arrivalsBoard").textContent)); await refreshed();
    await press("#arrCopy", /^Nothing to copy$/);
  });

  // D-05: "Loaded ..." describes the permit reports, not the routes.
  await scenario("D-05: the header's permit load line is hidden in Inspections, also after switching and refreshing, and shown in the other sections", async p => {
    await serveArrivals(p);
    await p.route("**/arrival_review.json*", r => r.fulfill({json: JSON.parse(fs.readFileSync(path.join(DIR, "derived_review.json"), "utf8"))}));
    await p.goto(origin); await count(p, 4);
    const line = p.locator("#genTimeMeta");
    const go = id => p.locator("#sectionSwitch input[value=" + id + "]").locator("..").click();
    const shown = async (where, text) => { assert.equal(await line.isVisible(), true, where); assert.match(await line.innerText(), text, where); };
    const hidden = async where => {
      assert.equal(await line.isVisible(), false, where);
      assert.doesNotMatch(await p.locator("header").innerText(), /Loaded|\d+ (permit|record)/, where);
    };
    await shown("at the start", /^Loaded .* CT$/);
    await openInspections(p); await hidden("Inspections");
    for (const button of ["#arrRefresh", "#refreshBtn"]) {
      await p.locator(button).click();
      await p.waitForFunction(b => !document.querySelector(b).disabled, button);
      await hidden("after " + button);
    }
    await p.locator("#arrModeReview").click();
    await p.waitForFunction(() => !!document.querySelector("#arrReviewBody .arr-rv-sum"));
    await hidden("Earlier Day's results");
    await go("lu");
    await line.waitFor({state: "visible"});  // empty until the section's own report has answered
    await shown("Site Plan Review", /Loaded|unavailable/);
    await go("insp"); await hidden("back from Site Plan Review");
    await go("bcr"); await shown("Building Code Review", /^Loaded .* CT$/);
    await go("insp"); await hidden("back from Building Code Review");
    await go("bcr"); await shown("Building Code Review again", /^Loaded .* CT$/);
  });

  await scenario("TRIAL-72-I: a refresh keeps focus on a stop's Details button, on its permit number and on its inspector's heading", async p => {
    await serveArrivals(p);
    await p.goto(origin); await count(p, 4);
    await openInspections(p);
    for (const cls of ["arr-details", "pid", "arr-toggle"]) {
      const at = () => p.evaluate(() => { const e = document.activeElement, s = e.closest("[data-stop]"), g = e.closest("[data-group]");
        return [e.classList[0], s && s.dataset.stop, g && g.dataset.group]; });
      await p.locator("#arrivalsBoard ." + cls).nth(1).focus();
      const before = await at();
      assert.equal(before[0], cls);
      await p.evaluate(() => { document.querySelector("#arrivalsBoard .arr-stop").dataset.old = "1"; document.getElementById("arrRefresh").click(); });
      await p.waitForFunction(() => !document.querySelector("#arrivalsBoard [data-old]") && !document.getElementById("arrRefresh").disabled);
      assert.deepEqual(await at(), before);
    }
    // The key still works on the button that kept the focus.
    await p.locator("#arrivalsBoard .arr-details").nth(1).focus();
    await p.locator("#arrRefresh").dispatchEvent("click");
    await p.waitForFunction(() => !document.getElementById("arrRefresh").disabled);
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.getElementById("drawer").checkVisibility());
  });
};
