// Browser scenarios: the Action Center (src/js/83-intelligence.js, 84-action-center.js).
// Run just these with: SMOKE_ONLY='Action Center' node tools/browser_smoke.cjs work
"use strict";
const {assert, wcagProblems} = require("./smoke/common.cjs");
const D = require("./manual/manual_data.cjs");

module.exports = async function (scenario, origin) {
  // The manual's synthetic City on its own day; `answers` replaces or fails a report.
  const start = async (p, answers) => {
    const main = D.mainReport(), iss = D.issued();
    p.answers = Object.assign({"ssrs": [main.xml], "historic": [D.fixture("historic_report.xml")], "landuse": [D.fixture("land_use_report.xml").replace("<Report ", '<Report DashboardSource="database" ')],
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

  await scenario("Action Center: the list's card, filter, copied table and print name the same permits as the recommendation", async p => {
    await p.addInitScript(() => { window.__copied = []; navigator.clipboard.write = async items => { for (const i of items) window.__copied.push(await (await i.getType("text/plain")).text()); }; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; });
    await start(p); await open(p);
    await p.locator("#actView").selectOption("issue");
    const said = {}, printed = {};
    for (const r of await p.evaluate(() => [...document.querySelectorAll("#actBody tbody tr")].map(r => ({id: r.dataset.recordId, action: r.querySelector("strong").textContent})))) said[r.id] = r.action;
    await card(p, "ready").click();
    const ready = (await rows(p)).map(r => r.id).sort();
    assert.ok(ready.length > 0);
    await p.emulateMedia({media: "print"});
    for (const id of await p.locator("#actBody tbody tr:visible").evaluateAll(l => l.map(e => e.dataset.recordId))) printed[id] = 1;
    await p.emulateMedia({media: "screen"});
    assert.deepEqual(Object.keys(printed).sort(), ready, "printed");
    await p.locator("#actBody tbody tr .act-view").first().click(); await quiet(p);
    await p.locator("#cardsArea .card", {hasText: "Ready To Issue"}).first().click();
    const drawn = await p.evaluate(() => [...document.querySelectorAll(".rec")].filter(r => r.offsetParent && !r.classList.contains("hidden")).map(r => r.dataset.recordId).sort());
    assert.deepEqual(drawn, ready, "the list's own card and filter");
    await p.locator("#copyListBtn").click();
    await p.waitForFunction(() => window.__copied.length);
    const table = await p.evaluate(() => window.__copied[0]);
    const copied = table.split(/\r?\n/).filter(l => ready.some(id => l.includes(id)));
    assert.equal(copied.length, ready.length, "copied");
    assert.ok(copied.every(l => /ready to issue/i.test(l)), "copied as ready: " + copied[0]);
  });

  await scenario("Action Center: a change stays until it is marked as seen, through refreshes, failures and a restart", async p => {
    let minute = 0;
    const refresh = async () => { await p.clock.setFixedTime(new Date(D.TODAY.getTime() + ++minute * 6e4)); await p.locator("#refreshBtn").evaluate(e => e.click()); await quiet(p); await settled(p); };
    await start(p); await open(p);
    assert.equal(await cardCount(p, "changed"), 0, "the first use counts from now");
    // One balance is paid.
    const xml = D.issuance(), paid = /<Details [^>]*RecordID="(BLD[^"]+)"[^>]* Balance="[1-9][^"]*"[^>]*>/.exec(xml);
    p.answers["db/issuance"] = [xml.replace(paid[0], paid[0].replace(/ Balance="[^"]*"/, ' Balance="0"')), 7];
    await refresh();
    assert.equal(await cardCount(p, "changed"), 1);
    await card(p, "changed").click();
    const row = p.locator("#actBody tbody tr");
    assert.equal(await row.getAttribute("data-record-id"), paid[1]);
    assert.match(await row.innerText(), /Balance no longer due/i);
    assert.match(await p.locator("#actBody thead").innerText(), /What Changed/i);
    await refresh();
    assert.equal(await row.count(), 1, "a refresh is no reading");
    await p.locator("#actSince").selectOption("prev");
    assert.equal(await row.count(), 0, "nothing since the load before");
    await p.locator("#actSince").selectOption("ack");
    await p.locator("#actSearch").fill("no such place");
    await p.waitForFunction(() => /No change matches these choices/.test(document.getElementById("actBody").textContent));
    await p.locator("#actSearch").fill("");
    await p.waitForFunction(() => document.querySelectorAll("#actBody tbody tr").length === 1);
    // Another section and back, then a failed report: nothing is lost, nothing is made up.
    await p.locator("input[name=section][value=bcr]").locator("..").click(); await quiet(p); await open(p);
    assert.equal(await cardCount(p, "changed"), 1);
    const good = p.answers["db/issuance"];
    p.answers["db/issuance"] = null; await refresh();
    assert.equal(await cardCount(p, "changed"), 0);
    assert.match(await p.locator("#actBrief").innerText(), /lists compared[^]*lists not compared/);
    if (!(await p.locator("#actSince").count())) await card(p, "changed").click();
    assert.match(await p.locator("#actChange").innerText(), /Not compared:.*data is not current/);
    p.answers["db/issuance"] = good; await refresh();
    assert.equal(await cardCount(p, "changed"), 1);
    await p.reload(); await quiet(p); await open(p);
    assert.equal(await cardCount(p, "changed"), 1, "after a restart");
    // Marked, taken back, marked again.
    await card(p, "changed").click();
    const press = async (w, id) => { await w.locator(id).click(); await w.waitForFunction(() => document.activeElement.id === "actCount"); };
    await press(p, "#actSeen");
    assert.equal(await cardCount(p, "changed"), 0);
    await press(p, "#actUnseen");
    assert.equal(await cardCount(p, "changed"), 1);
    await press(p, "#actSeen");
    await p.reload(); await quiet(p); await open(p);
    assert.equal(await cardCount(p, "changed"), 0);
    // Far fewer records than before: not compared, until the person counts from now.
    let nth = 0;
    const all = p.answers["db/certificates"];
    p.answers["db/certificates"] = [all[0].replace(/<Details [^>]*>/g, r => nth++ % 6 ? "" : r), all[1]]; await refresh();
    await card(p, "changed").click();
    assert.match(await p.locator("#actChange").innerText(), /much shorter than before/);
    await press(p, "#actRestart");
    assert.doesNotMatch(await p.locator("#actChange").innerText(), /much shorter/);
    assert.equal(await p.evaluate(() => document.activeElement.id), "actCount");
    p.answers["db/certificates"] = all; await refresh();
    assert.match(await p.locator("#actChange").innerText(), /much longer than before/);   // nor is it all new when the rest comes back
    await press(p, "#actRestart");
    assert.equal(await cardCount(p, "changed"), 0);
    // A record that left: its number only.
    p.answers["db/issuance"] = [good[0].replace(/<Details [^>]*RecordID="BLD[^>]*>/, ""), 7]; await refresh();
    assert.match(await p.locator("#actBody").innerText(), /No longer in/);
    assert.equal(await p.locator("#actBody .act-details").count(), 0);
  });

  await scenario("Action Center: two windows of one computer never undo each other's marks", async p => {
    await start(p); await open(p);
    // Some permits are held now; both windows load that.
    let n = 0;
    const paid = D.issuance().replace(/<Details [^>]*RecordID="BLD[^>]* Holds="0"[^>]*>/g, r => n++ < 6 ? r.replace(/ Holds="0"/, ' Holds="1"') : r);
    const at = m => new Date(D.TODAY.getTime() + m * 6e4), focused = w => w.waitForFunction(() => document.activeElement.id === "actCount");
    p.answers["db/issuance"] = [paid, 7];
    const load = async (w, m) => { await w.clock.setFixedTime(at(m)); await w.locator("#refreshBtn").evaluate(e => e.click()); await quiet(w); await settled(w); };
    await load(p, 1);
    const q = await p.context().newPage();
    await start(q, p.answers); await q.clock.setFixedTime(at(1)); await open(q); await load(q, 1);
    const all = await cardCount(p, "changed"); assert.ok(all > 1 && all < 7);
    for (const w of [p, q]) { assert.equal(await cardCount(w, "changed"), all); await card(w, "changed").click(); }
    // One record marked here is no longer counted in the other window, by itself.
    const id = await p.locator("#actBody tbody tr").first().getAttribute("data-record-id");
    await p.locator("#actSearch").fill(id);
    await p.waitForFunction(() => document.querySelectorAll("#actBody tbody tr").length === 1);
    await p.locator("#actSeen").click(); await focused(p);
    await q.waitForFunction(n => document.querySelectorAll("#actBody tbody tr").length === n, all - 1);
    await q.locator("#actSeen").click(); await focused(q);
    await p.locator("#actSearch").fill("");
    await p.waitForFunction(() => /Undo/.test(document.getElementById("actChange").textContent) && !document.querySelector("#actBody tbody tr"));
    await p.locator("#actUnseen").click(); await focused(p);
    assert.equal(await cardCount(p, "changed"), 1, "only its own mark");
    // The first window loads again; the second, now older, is refused and says so.
    await p.locator("#actSeen").click(); await focused(p);
    p.answers["db/issuance"] = [D.issuance(), 7]; await load(p, 9);
    assert.equal(await cardCount(p, "changed"), all);
    await p.locator("#actSeen").click(); await focused(p);
    assert.equal(await cardCount(q, "changed"), 0);
    assert.match(await q.locator("#actChange").innerText(), /older data; choose Refresh Data/);
    await q.close();
  });

  // V794-02: the browser's lock is held from a third window, so that the order is
  // certain: one window takes its mark back, then the other marks all it shows.
  await scenario("Action Center: Mark All marks what this window shows, not what another one just took back", async p => {
    await start(p); await open(p);
    let n = 0;
    const held = D.issuance().replace(/<Details [^>]*RecordID="BLD[^>]* Holds="0"[^>]*>/g, r => n++ < 6 ? r.replace(/ Holds="0"/, ' Holds="1"') : r);
    const at = m => new Date(D.TODAY.getTime() + m * 6e4), focused = w => w.waitForFunction(() => document.activeElement.id === "actCount");
    p.answers["db/issuance"] = [held, 7];
    const load = async (w, m) => { await w.clock.setFixedTime(at(m)); await w.locator("#refreshBtn").evaluate(e => e.click()); await quiet(w); await settled(w); };
    const listed = w => w.locator("#actBody tbody tr").evaluateAll(l => l.map(r => r.dataset.recordId));
    const rowsOf = (w, k) => w.waitForFunction(n => document.querySelectorAll("#actBody tbody tr").length === n, k);
    await load(p, 1);
    const q = await p.context().newPage(), third = await p.context().newPage();
    await start(q, p.answers); await q.clock.setFixedTime(at(1)); await open(q); await load(q, 1);
    await third.goto(origin + "/version");
    const hold = () => third.evaluate(() => new Promise(got => navigator.locks.request("permit-dash-visit-2", () => { got(); return new Promise(r => { window.free = r; }); })));
    const waiting = k => third.waitForFunction(async n => (await navigator.locks.query()).pending.length === n, k);
    const free = () => third.evaluate(() => window.free());
    const all = await cardCount(p, "changed");
    for (const w of [p, q]) await card(w, "changed").click();
    const id = (await listed(p))[0];
    await p.locator("#actSearch").fill(id); await rowsOf(p, 1);
    await p.locator("#actSeen").click(); await focused(p); await rowsOf(q, all - 1);
    await hold();
    await p.locator("#actUnseen").click(); await waiting(1);
    await q.locator("#actSeen").click(); await waiting(2);
    await free();
    await q.waitForFunction(() => /1 record changed in another window while you marked, and stays listed/.test(document.getElementById("actChange").textContent));
    assert.deepEqual(await listed(q), [id]);
    await p.locator("#actSearch").fill(""); await rowsOf(p, 1);
    assert.deepEqual(await listed(p), [id]);
    // The same again and again: the lock passes on faster than what was saved.
    for (let again = 0; again < 4; again++) {
      await q.locator("#actUnseen").click(); await rowsOf(q, all); await rowsOf(p, all);
      await p.locator("#actSearch").fill(id); await rowsOf(p, 1);
      await p.locator("#actSeen").click(); await focused(p); await rowsOf(q, all - 1);
      await hold();
      await p.locator("#actUnseen").click(); await waiting(1);
      await q.locator("#actSeen").click(); await waiting(2);
      await free();
      await rowsOf(q, 1);
      assert.deepEqual(await listed(q), [id], "again " + again);
      await p.locator("#actSearch").fill(""); await rowsOf(p, 1);
    }
    // Its own Undo brings back what it marked, and nothing twice.
    await q.locator("#actUnseen").click(); await rowsOf(q, all); await rowsOf(p, all);
    // New data while the mark waits: nothing is marked, and it is said.
    await hold();
    await q.locator("#actSeen").click(); await waiting(1);
    await q.clock.setFixedTime(at(5)); await q.locator("#refreshBtn").evaluate(e => e.click()); await quiet(q);
    await free();
    await q.waitForFunction(() => /New data arrived while you marked, so nothing was marked/.test(document.getElementById("actChange").textContent));
    await rowsOf(q, all);
    await q.close(); await third.close();
  });

  // V795-01: The Load Before names other lists than My Last Check would count
  // from now, so nothing can be counted from there.
  await scenario("Action Center: only the lists named under My Last Check are counted from now", async p => {
    const xml = require("fs").readFileSync(require("path").join(__dirname, "../tests/fixtures/issuance_cases_answer.xml"), "utf8"), id = "BLDRES-2099-00002";
    let minute = 0;
    // This share of the records, spread over them, and always the one that is paid.
    const cut = (share, paid) => { const ids = [...new Set([...xml.matchAll(/<Details [^>]*RecordID="([^"]+)"/g)].map(m => m[1]))], keep = new Set(ids.filter((_, i) => i * 37 % 100 < share * 100).concat(id));
      return [xml.replace(/<Details [^>]*RecordID="([^"]+)"[^>]*>/g, (r, one) => !keep.has(one) ? "" : one === id && paid ? r.replace(/ Balance="[^"]*"/, ' Balance="0"') : r), 7]; };
    const load = async a => { p.answers["db/issuance"] = a; await p.clock.setFixedTime(new Date(D.TODAY.getTime() + ++minute * 6e4)); await p.locator("#refreshBtn").evaluate(e => e.click()); await quiet(p); await settled(p); };
    const bar = () => p.locator("#actChange").innerText(), paidRow = () => p.locator('#actBody tbody tr[data-record-id="' + id + '"]').count();
    const press = async sel => { await p.locator(sel).click(); await p.waitForFunction(() => document.activeElement.id === "actCount"); };
    await start(p, {"db/issuance": cut(1)}); await open(p); await load(cut(1));
    await load(cut(.74)); await load(cut(.47, true));
    await card(p, "changed").click();
    assert.match(await bar(), /Not compared until counted from now: [^.]*Online Permits \(it is much shorter/);
    const list = async () => /Not compared until[^]*?\./.exec(await bar())[0], named = await list();
    await p.locator("#actSince").selectOption("prev");
    assert.equal(await paidRow(), 1, "the payment shows against the load before");
    assert.doesNotMatch(await bar(), /Online Permits \(/);
    assert.match(await bar(), /To count a list from now, choose My Last Check/);
    assert.equal(await p.locator("#actRestart").count(), 0);
    const kept = () => p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("permit-dash-visit-2")).ack));
    const before = await kept();
    await load(cut(.74, true));
    await p.locator("#actSince").selectOption("ack");
    assert.equal(await kept(), before);
    assert.equal(await paidRow(), 1, "and is still there in My Last Check");
    // Chosen there, with the lists named: it works, and only for those.
    await load(cut(.47, true));
    assert.equal(await list(), named);
    await press("#actRestart");
    assert.doesNotMatch(await bar(), /counted from now/);
    const was = JSON.parse(before), is = JSON.parse(await kept());
    const names = {issue: "Online Permits", plan: "Building Code", zon: "Zoning", sign: "Sign/Letter", hist: "Historic", co: "Certificate Of Occupancy", lu: "Site Plan"};
    for (const v of Object.keys(was)) assert.equal(is[v].at !== was[v].at, !!names[v] && named.includes(names[v] + " ("), v);
  });

  // V795-02: the same button while the browser's lock is held elsewhere.
  await scenario("Action Center: a start that waited while data arrived is refused, and says so", async p => {
    await start(p); await open(p);
    let minute = 0, nth = 0;
    const load = async () => { await p.clock.setFixedTime(new Date(D.TODAY.getTime() + ++minute * 6e4)); await p.locator("#refreshBtn").evaluate(e => e.click()); await quiet(p); await settled(p); };
    const all = p.answers["db/certificates"], third = await p.context().newPage();
    await third.goto(origin + "/version");
    await load();
    p.answers["db/certificates"] = [all[0].replace(/<Details [^>]*>/g, r => nth++ % 6 ? "" : r), all[1]]; await load();
    await card(p, "changed").click();
    assert.match(await p.locator("#actChange").innerText(), /until counted from now: Certificate Of Occupancy \(/);
    const kept = () => p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("permit-dash-visit-2")).ack)), before = await kept();
    await third.evaluate(() => new Promise(got => navigator.locks.request("permit-dash-visit-2", () => { got(); return new Promise(r => { window.free = r; }); })));
    await p.locator("#actRestart").click();
    await p.locator("#actRestart").click();      // the second is not taken
    await load();
    await third.evaluate(() => window.free());
    await p.waitForFunction(() => /New information arrived before the comparison could be reset/.test(document.getElementById("actChange").textContent));
    assert.equal(await kept(), before);
    await p.locator("#actRestart").click();
    await p.waitForFunction(() => !document.getElementById("actRestart"));
    assert.doesNotMatch(await p.locator("#actChange").innerText(), /New information arrived/);
    await third.close();
  });

  // D-136: the answers of serve_dashboard.last_check_answer, on one kept file.
  await scenario("Action Center: a person's last check follows them to another computer, and works alone when the folder is away", async p => {
    const file = {rev: "", lists: [], away: false, asked: 0, saves: 0};
    const share = c => c.route("**/last_check.json", r => {
      file.asked++;
      assert.equal(r.request().headers()["x-permit-dashboard"], "last-check");
      if (file.away) return r.fulfill({status: 503, contentType: "application/json", body: '{"state":"away"}'});
      if (r.request().method() === "GET") return r.fulfill({contentType: "application/json", body: JSON.stringify({state: "ok", rev: file.rev, id: file.rev && "f", lists: file.lists})});
      const b = r.request().postDataJSON();
      assert.deepEqual(Object.keys(b).sort(), ["lists", "rev"]);
      for (const l of b.lists) assert.deepEqual(Object.keys(l).sort(), ["at", "by", "n", "rules", "seen", "via", "view"]);
      if (b.rev !== file.rev) return r.fulfill({status: 409, contentType: "application/json", body: '{"state":"changed"}'});
      file.saves++; file.lists = b.lists; file.rev = require("crypto").createHash("sha256").update(JSON.stringify(b.lists)).digest("hex");
      return r.fulfill({contentType: "application/json", body: JSON.stringify({state: "ok", rev: file.rev, id: "f"})});
    });
    let n = 0;
    const held = D.issuance().replace(/<Details [^>]*RecordID="BLD[^>]* Holds="0"[^>]*>/g, r => n++ < 6 ? r.replace(/ Holds="0"/, ' Holds="1"') : r);
    const at = m => new Date(D.TODAY.getTime() + m * 6e4);
    const idle = w => w.waitForFunction(() => document.activeElement.id === "actCount");
    const load = async (w, m) => { await w.clock.setFixedTime(at(m)); await w.locator("#refreshBtn").evaluate(e => e.click()); await quiet(w); await settled(w); };
    const until = async (what, f) => { for (let i = 0; !(await f()); i++) { assert.ok(i < 100, what); await p.waitForTimeout(50); } };
    const shows = (w, k) => until("Changed shows " + k, async () => await cardCount(w, "changed") === k);
    const markOne = async (w, last) => {
      if (await card(w, "changed").getAttribute("aria-pressed") !== "true") await card(w, "changed").click();
      const id = await w.locator("#actBody tbody tr")[last ? "last" : "first"]().getAttribute("data-record-id"), was = await cardCount(w, "changed");
      await w.locator("#actSearch").fill(id);
      await w.waitForFunction(() => document.querySelectorAll("#actBody tbody tr").length === 1);
      await w.locator("#actSeen").click(); await idle(w);
      await w.locator("#actSearch").fill("");
      await shows(w, was - 1);
    };
    const saved = k => until("saved " + k, () => file.saves >= k);
    // The first computer: its first load is the last check, and is kept.
    await share(p.context()); await start(p); await open(p); await load(p, 1); await saved(1);
    p.answers["db/issuance"] = [held, 7]; await load(p, 2);
    const all = await cardCount(p, "changed"); assert.ok(all > 2);
    let s = file.saves; await markOne(p); await saved(s + 1);
    // Another computer, its first time: the changes since the check, not a new start.
    const other = await p.context().browser().newContext();
    try {
      await share(other);
      const q = await other.newPage();
      await start(q, p.answers); await open(q);
      // The first load here is no check: with data newer than the file's, all but the marked one show.
      await load(q, 13); await shows(q, all - 1);
      assert.ok(!/No comparison is available/.test(await q.locator("#actBody").innerText()));
      // Marked there while the folder is away: kept there, and said.
      file.away = true; s = file.saves;
      await markOne(q, true);
      await until("says that it is away", async () => /cannot be reached now/.test(await q.locator("#actChange").innerText()));
      // Meanwhile one here. Back again, both have both.
      file.away = false; await markOne(p); await saved(s + 1);
      await load(q, 14); await shows(q, all - 3);
      await until("no longer says so", async () => !/cannot be reached now/.test(await q.locator("#actChange").innerText()));
      await load(p, 14); await shows(p, all - 3);
      // An undo travels, too.
      await q.locator("#actSearch").fill("");
      s = file.saves; await markOne(q); await saved(s + 1); await q.locator("#actUnseen").click(); await idle(q); await saved(s + 2);
      await load(p, 15); await shows(p, all - 3);
      // A computer whose own copy is gone takes the file's, and never clears it.
      await q.evaluate(() => localStorage.removeItem("permit-dash-visit-2"));
      await q.clock.setFixedTime(at(30)); await q.reload(); await quiet(q); await open(q); await shows(q, all - 3);
      await load(p, 31); await shows(p, all - 3);
      // A second window here asks for the file and gets its answer late: what
      // the first one took back meanwhile stays taken back (7.96).
      const w = await p.context().newPage();
      await start(w, p.answers); await open(w); await load(w, 31); await shows(w, all - 3);
      await p.waitForTimeout(300);
      // `during`: the mark, too, comes while it asks, so the file is at the end
      // what it was before (the same rev).
      for (const during of [false, true]) {
        const mark = async () => { s = file.saves; await markOne(p); await saved(s + 1); await shows(w, all - 4); await p.waitForTimeout(300); };
        const before = file.rev;
        let read, free, took = false, body = "";
        const reads = new Promise(r => { read = r; }), held = new Promise(r => { free = r; });
        if (!during) { await mark(); read(); }
        await w.route("**/last_check.json", async r => {
          if (took || r.request().method() !== "GET") return r.fallback();
          took = true; await reads;
          body = JSON.stringify({state: "ok", rev: file.rev, id: "f", lists: file.lists});
          await held;
          return r.fulfill({contentType: "application/json", body});
        });
        await load(w, during ? 33 : 32); await until("asked", async () => took);
        if (during) { await mark(); read(); }
        await until("read", async () => body);
        s = file.saves; await p.locator("#actUnseen").click(); await saved(s + 1); await shows(w, all - 3); await p.waitForTimeout(300);
        if (during) assert.equal(file.rev, before);
        // Not for a moment either: the next answer would hide that it was wrong.
        await w.evaluate(() => {
          const put = window.put = window.put || Storage.prototype.setItem, key = "permit-dash-visit-2", ack = raw => JSON.stringify(Object.values(JSON.parse(raw).ack).map(c => c.n)), now = ack(localStorage.getItem(key));
          window.wrong = 0;
          Storage.prototype.setItem = function(k, v) { if (k === key && ack(v) !== now) window.wrong++; return put.call(this, k, v); };
        });
        s = file.asked; free(); await until("asked again", async () => file.asked > s);
        await p.waitForTimeout(500);
        assert.equal(await w.evaluate(() => window.wrong), 0, "the late answer is not used, during " + during);
        await shows(w, all - 3); await shows(p, all - 3);
        assert.doesNotMatch(await w.locator("#actChange").innerText(), /cannot be reached now/);
      }
    } finally { await other.close(); }
    // Nothing but numbers and codes: no address, contact or name of anybody.
    assert.ok(!/Example|@|555-01/.test(JSON.stringify(file.lists)));
    for (const l of file.lists) for (const r of Object.keys(l.n)) assert.match(r + " " + l.n[r], /^[A-Za-z]+-\d{4}-\d+ (\?|\||[A-Z,-]*~[\da-z^\/;]*~[\da-z.,?-]*~\d*~[dz]?)+$/);
  });

  await scenario("Action Center: the briefing's numbers open exactly their records, and its choices are kept", async p => {
    await start(p); await open(p);
    for (const id of await p.locator("[data-act-brief]:not(.act-brief-apart)").evaluateAll(l => l.map(e => e.dataset.actBrief))) {
      const b = p.locator(`[data-act-brief="${id}"]:not(.act-brief-apart)`), n = Number((await b.locator("strong").innerText()).replace(/,/g, ""));
      await b.click();
      assert.equal((await rows(p)).length, n, id);
    }
    await p.locator("#actBrief summary").click();
    await p.locator('[data-act-brief-item="ready"]').uncheck();
    assert.equal(await p.locator('[data-act-brief="ready"]').count(), 0);
    assert.equal(await p.locator("#actBrief details").getAttribute("open"), "");
    await p.locator("#actBriefHide").click();
    await p.reload(); await quiet(p); await open(p);
    assert.equal(await p.locator("#actBrief").isVisible(), false);
    await p.locator("#actBriefShow").click();
    assert.equal(await p.locator("#actBrief").isVisible(), true);
    assert.equal(await p.locator('[data-act-brief="ready"]').count(), 0, "the choice is kept");
    await p.locator("#actBriefHide").click();
    await p.clock.setFixedTime(new Date(D.TODAY.getTime() + 864e5)); await p.reload(); await quiet(p); await open(p);
    assert.equal(await p.locator("#actBrief").isVisible(), true, "back the next day");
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
        // The colours of this theme, not of a change of colour still under way.
        await p.evaluate(() => { document.body.offsetWidth; document.getAnimations().forEach(a => { if (a.effect.getComputedTiming().endTime < Infinity) a.finish(); }); });
        const at = w + " " + theme + " " + density, r = await p.evaluate(wcagProblems);
        r.bad.forEach(b => problems.push(at + ": " + b));
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) problems.push(at + ": " + wide + "px too wide");
      }
    }
    assert.deepEqual(problems, []);
  });
};
