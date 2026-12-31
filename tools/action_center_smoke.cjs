// Browser scenarios: the Action Center (src/js/83-intelligence.js, 84-action-center.js).
// Run just these with: SMOKE_ONLY='Action Center' node tools/browser_smoke.cjs work
"use strict";
const {assert, wcagProblems} = require("./smoke/common.cjs");
const D = require("./manual/manual_data.cjs");

module.exports = async function (scenario, origin) {
  // The manual's synthetic City on its own day; `answers` replaces or fails a report.
  const start = async (p, answers) => {
    const main = D.mainReport(), iss = D.issued();
    p.answers = Object.assign({"ssrs": [main.xml], "historic": [D.fixture("historic_report.xml")], "landuse": [D.fixture("land_use_report.xml")],
      "site_approvals": [D.fixture("site_approvals.xml"), 1], "db/tasks": [main.tasksXml, 2], "db/issuance": [D.issuance(), 7],
      "db/issued": [iss.issued, 3], "db/issued_contacts": [iss.contacts, 1], "db/issued_inspections": [iss.inspections, 1],
      "db/intake": [D.intake(), 2], "db/certificates": [D.fixture("co_cases_answer.xml"), 3]}, answers);
    p.asked = {};
    await p.clock.setFixedTime(D.TODAY);
    for (const name of Object.keys(p.answers)) await p.route("**/" + name + ".xml", r => {
      p.asked[name] = (p.asked[name] || 0) + 1;
      const a = p.answers[name];
      return a ? r.fulfill({contentType: "application/xml", headers: Object.assign({"X-Dashboard-Freshness": "live"}, a[1] ? {"X-Dashboard-Schema": String(a[1])} : {}), body: a[0]})
        : r.fulfill({status: 503, contentType: "text/plain", body: "not available"});
    });
    await p.goto(origin);
    await quiet(p);
  };
  const quiet = async p => {
    await p.waitForFunction(() => document.documentElement.dataset.layout !== undefined || document.querySelectorAll(".rec").length);
    await p.waitForFunction(() => !document.getElementById("refreshBtn").disabled && !document.querySelector("#reportBadges [data-state=loading],#reportBadges [data-state=refreshing]"));
  };
  const open = async p => { await p.locator('input[name=section][value=act]').locator("..").click(); await quiet(p); await settled(p); };
  // Its own lists are asked for when it opens: wait until each has come or failed.
  const settled = p => p.waitForFunction(() => !/Still loading/.test(document.getElementById("actBody").textContent) && !/\(loading\)/.test(document.getElementById("actNotice").textContent));
  // Every row, not only the first 100 drawn.
  const rows = p => p.evaluate(() => { for (let b; (b = document.querySelector("#actBody .act-more"));) b.click(); return [...document.querySelectorAll("#actBody tbody tr")].map(r => ({id: r.dataset.recordId, view: r.dataset.view, action: r.querySelector("strong").textContent})); });
  const card = (p, id) => p.locator('[data-act-group="' + id + '"]');
  const cardCount = async (p, id) => Number((await card(p, id).locator(".card-n").innerText()).replace(/,/g, ""));

  await scenario("Action Center: every card counts its rows, and every record is in the list it opens", async p => {
    await start(p);
    assert.equal(await p.locator("#actionsPanel").isVisible(), false);
    await open(p);
    assert.equal(await p.title(), "Action Center – Permit Review Dashboard");
    assert.equal(await p.locator("#list").isVisible(), false);
    const all = await rows(p);
    assert.ok(all.length > 8);
    assert.equal(new Set(all.map(r => r.id)).size, all.length);
    let sum = 0;
    for (const id of ["attention", "ready", "waiting"]) {
      const n = await cardCount(p, id);
      await card(p, id).click();
      assert.equal((await rows(p)).length, n, id);
      await card(p, id).click();
      sum += n;
    }
    assert.equal(sum, all.length);
    assert.equal(await p.locator("#actCount").innerText(), all.length + " records");
    // The lists themselves, by view.
    const byView = {};
    all.forEach(r => (byView[r.view] = byView[r.view] || []).push(r.id));
    const views = Object.keys(byView).sort();
    for (const v of ["co", "hist", "intake", "issue", "lu", "needinfo", "plan", "sign", "zon"]) assert.ok(views.includes(v), v + " in " + views);
    for (const view of views) {
      await p.locator('input[name=section][value=' + (view === "lu" ? "lu" : "bcr") + ']').locator("..").click();
      await p.locator('input[name=rt][value=' + view + ']').evaluate(e => e.click()); await quiet(p);
      const listed = await p.evaluate(() => [...document.querySelectorAll("#list .rec:not(.hidden)")].map(r => r.dataset.recordId));
      for (const id of byView[view]) assert.ok(listed.includes(id), id + " in " + view);
      if (view === "issue") {
        const ready = await p.evaluate(() => [...document.querySelectorAll("#list .rec:not(.hidden)")].filter(r => /Ready To Issue/i.test(r.innerText)).map(r => r.dataset.recordId).sort());
        assert.deepEqual(all.filter(r => r.view === "issue" && r.action === "Confirm in Accela").map(r => r.id).sort(), ready);
      }
    }
  });

  await scenario("Action Center: Full Details opens over it for the finding's list, and the keyboard returns to the row", async p => {
    await start(p); await open(p);
    const row = p.locator("#actBody tbody tr").filter({hasText: "New online submittal"}).first(), id = await row.getAttribute("data-record-id");
    await row.locator(".act-details").focus();
    await p.keyboard.press("Enter");
    await p.waitForSelector("#drawer:not(.hidden)");
    assert.match(await p.locator("#drawer").innerText(), new RegExp(id));
    assert.match(await p.locator("#drawer").innerText(), /Intake/);
    await p.keyboard.press("Escape");
    assert.equal(await p.evaluate(() => document.activeElement.dataset.actKey), "d:" + id);
    // Refreshing keeps the place.
    await p.locator("#refreshBtn").evaluate(e => e.click()); await quiet(p);
    assert.equal(await p.evaluate(() => document.activeElement.dataset.actKey), "d:" + id);
  });

  await scenario("Action Center: Full Details gives the row's own next action, its progress and the linked permits", async p => {
    await start(p); await open(p);
    await p.waitForFunction(() => document.querySelectorAll("#actBody tr").length > 20);
    while (await p.locator(".act-more").count()) await p.locator(".act-more").click();
    // The first row of each list and action, one window each.
    const picks = await p.evaluate(() => { const o = {}; document.querySelectorAll("#actBody tr[data-view]").forEach(r => {
      const act = r.querySelector(".act-next strong"); if (act) o[r.dataset.view + "|" + act.textContent.trim()] = o[r.dataset.view + "|" + act.textContent.trim()] || r.querySelector(".act-details").dataset.actKey; }); return o; });
    let linked = 0, said = 0;
    for (const k of Object.keys(picks)) {
      const [view, action] = k.split("|");
      await p.locator(`[data-act-key="${picks[k]}"]`).click(); await p.waitForSelector("#drawer:not(.hidden)");
      const w = await p.evaluate(() => ({step: [...document.querySelectorAll("#drawer .dd-cell.dd-next")].map(e => e.textContent).join(" "),
        progress: document.querySelectorAll("#drawer .pg-step").length, related: [...document.querySelectorAll("#drawer .related-records tbody tr")].map(e => e.textContent).join(" "),
        folded: !!document.querySelector("#drawer details .pg-step")}));
      assert.ok(w.progress > 0 && !w.folded, k + ": progress in sight");
      if (/^Next Step/.test(w.step) && !["lu", "co", "issued"].includes(view) && !/readiness not verified/.test(w.step)) { said++; assert.ok(w.step.includes(action), k + " / " + w.step); }
      if (/Linked in Accela/.test(w.related)) linked++;
      await p.keyboard.press("Escape");
    }
    assert.ok(said >= 5 && linked >= 1, said + " / " + linked);
  });

  await scenario("Action Center: a row opens its list on that record, and the choices are kept for the way back", async p => {
    await start(p); await open(p);
    await card(p, "waiting").click();
    await p.locator("#actSort").selectOption("oldest");
    const before = await rows(p), row = p.locator("#actBody tbody tr").last(), id = await row.getAttribute("data-record-id"), view = await row.getAttribute("data-view");
    await row.locator(".act-view").click(); await quiet(p);
    assert.equal(await p.locator("#actionsPanel").isVisible(), false);
    assert.equal(await p.locator("input[name=rt]:checked").inputValue(), view);
    assert.equal(await p.locator('#list .rec[data-record-id="' + id + '"]').isVisible(), true);
    await open(p);
    assert.deepEqual(await rows(p), before);
    assert.equal(await card(p, "waiting").getAttribute("aria-pressed"), "true");
    assert.equal(await p.evaluate(() => document.activeElement.dataset.actKey), "v:" + id);
  });

  await scenario("Action Center: my work, search and the opening page are this computer's own", async p => {
    await start(p); await open(p);
    const all = (await rows(p)).length;
    await p.locator('[data-act-scope=mine]').click();
    assert.match(await p.locator("#actBody").innerText(), /Choose your name/);
    await p.locator("#actStaff").selectOption("Counter Staff");
    const mine = (await rows(p)).length;
    assert.ok(mine > 0 && mine < all);
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('#actBody td[data-label="Staff"]')].every(c => c.textContent === "Counter Staff")));
    await p.locator("#actStartHere").check();
    await p.reload(); await quiet(p);
    assert.equal(await p.locator("#actionsPanel").isVisible(), true, "opens here");
    assert.equal((await rows(p)).length, mine);
    await p.keyboard.press("Control+k");
    assert.equal(await p.evaluate(() => document.activeElement.id), "actSearch");
    const id = (await rows(p))[0].id;
    await p.keyboard.type(id);
    await p.waitForFunction(() => document.querySelectorAll("#actBody tbody tr").length === 1);
    await p.locator("#actReset").click();
    assert.equal((await rows(p)).length, mine);
    await p.locator("#actStartHere").uncheck();
    await p.reload(); await quiet(p);
    assert.equal(await p.locator("#actionsPanel").isVisible(), false);
  });

  await scenario("Action Center: a report that fails or never came is named, and nothing it decided stays ready", async p => {
    await start(p); await open(p);
    await p.locator("#actView").selectOption("issue");
    assert.ok(await cardCount(p, "ready") > 0);
    p.answers["db/issuance"] = null;
    await p.locator("#refreshBtn").evaluate(e => e.click()); await quiet(p);
    assert.equal(await cardCount(p, "ready"), 0, "old evidence is not ready");
    assert.ok(await cardCount(p, "unchecked") > 0);
    assert.match(await p.locator("#actNotice").innerText(), /Incomplete information/);
    // Never loaded: the list is named, and an empty choice does not read as finished.
    await p.unrouteAll();
    await start(p, {"db/intake": null, "db/issuance": null}); await open(p);
    assert.match(await p.locator("#actNotice").innerText(), /Not included:.*Online Permits/);
    if (!(await rows(p)).length) assert.match(await p.locator(".act-empty").innerText(), /No list could be loaded/);
  });

  await scenario("Action Center: over My Work its lists load and stay current, and a failed one is asked for alone", async p => {
    await start(p);
    await p.locator("#workCenterBtn").click(); await quiet(p); await open(p);
    assert.equal(p.asked["db/intake"], 1);
    const all = (await rows(p)).length;
    p.answers["db/intake"] = [D.intake().replace(/BLDRES-2099-00201/g, "BLDRES-2099-00299"), 2];
    await p.locator("#refreshBtn").evaluate(e => e.click()); await quiet(p);
    const now = (await rows(p)).map(r => r.id);
    assert.ok(now.includes("BLDRES-2099-00299") && !now.includes("BLDRES-2099-00201"), "a refresh replaces the list");
    await p.unrouteAll(); await p.evaluate(() => localStorage.clear());
    await start(p, {"db/intake": null}); await open(p);
    p.answers["db/intake"] = [D.intake(), 2];
    const before = Object.assign({}, p.asked);
    await p.locator("#actLoad").focus(); await p.keyboard.press("Enter"); await quiet(p);
    await p.waitForFunction(n => document.getElementById("actCount").textContent === n + " records", all);
    const again = Object.keys(p.asked).filter(k => p.asked[k] !== (before[k] || 0));
    assert.deepEqual(again, ["db/intake"]);
    assert.equal(await p.evaluate(() => document.activeElement === document.body), false, "the keyboard keeps its place");
  });

  await scenario("Action Center: opening on it says loading, then failed, never that nothing needs action", async p => {
    await p.addInitScript(() => localStorage.setItem("permit-dash-action-center", '{"open":true}'));
    let free; const held = new Promise(r => { free = r; });
    await p.route("**/ping", r => r.fulfill({body: ""}));
    const main = D.mainReport();
    await p.clock.setFixedTime(D.TODAY);
    await p.route("**/db/**", r => r.fulfill({status: 503, body: ""}));
    await p.route("**/ssrs.xml", async r => { await held; await r.fulfill({status: 503, body: main.xml.slice(0, 0)}); });
    await p.goto(origin);
    await p.waitForSelector(".act-empty");
    await p.waitForTimeout(400);
    assert.match(await p.locator(".act-empty").innerText(), /Still loading/);
    free();
    await p.waitForFunction(() => /No list could be loaded/.test(document.querySelector("#actBody").innerText), null, {timeout: 15000});
  });

  await scenario("Action Center: the long Issued Permits queries are not run for it", async p => {
    await start(p); await open(p);
    assert.equal(p.asked["db/issued"], undefined);
    assert.match(await p.locator("#actNotice.act-quiet").innerText(), /Not included: Issued Permits/);
    const before = Object.assign({}, p.asked);
    await p.locator("#actLoadIssued").click(); await quiet(p);
    await p.waitForFunction(() => document.getElementById("actNotice").classList.contains("hidden"));
    assert.deepEqual(Object.keys(p.asked).filter(k => p.asked[k] !== (before[k] || 0)).sort(), ["db/issued", "db/issued_contacts", "db/issued_inspections"]);
    await p.locator("#actView").selectOption("expired");
    assert.ok((await rows(p)).every(r => r.action === "Close the expired permit"));
  });

  await scenario("Action Center: fits common screens in both themes and densities, with WCAG 2.2 AA contrast and targets", async p => {
    await start(p); await open(p);
    await card(p, "attention").click();
    const problems = [];
    for (const [w, h] of [[1920, 1080], [1536, 864], [1366, 768], [1100, 800], [1024, 768], [901, 800], [820, 900], [390, 800]]) {
      await p.setViewportSize({width: w, height: h});
      for (const theme of ["light", "dark"]) for (const density of w > 1000 ? ["comfortable", "compact"] : ["comfortable"]) {
        await p.evaluate(([t, d]) => { document.documentElement.dataset.theme = t; document.documentElement.dataset.density = d; }, [theme, density]);
        await p.waitForTimeout(220);
        const at = w + " " + theme + " " + density, r = await p.evaluate(wcagProblems);
        r.bad.forEach(b => problems.push(at + ": " + b));
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) problems.push(at + ": " + wide + "px too wide");
      }
    }
    assert.deepEqual(problems, []);
  });
};
