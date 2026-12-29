// Shared fixtures and helpers for the browser scenarios in tools/smoke/*.cjs.
// Development-only; never contacts SSRS or city systems. The runner is
// tools/browser_smoke.cjs.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const root = path.join(__dirname, "..", "..");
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
// Load XML Reports is in Support Details (6.21).
const openSupport = async p => {
  if (!(await p.locator('#supportDetails').evaluate(e => e.open))) await p.locator('#supportDetails > summary').click();
};
// Reviewer and district pills live in the collapsible "Filters" area.
const openFilters = async p => {
  if (await p.locator('#moreFilters').getAttribute('aria-expanded') !== 'true') await p.locator('#moreFilters').click();
};
const count = async (page, n) => {
  await page.waitForFunction(n => document.querySelectorAll(".rec:not(.hidden)").length === n, n);
  assert.equal(await page.locator(".rec:not(.hidden)").count(), n);
};
// 6.20: "Full Details" (.details-btn) opens the details window directly.
// Returns that button.
async function openDetails(rec) {
  return rec.locator('.details-btn');
}
// Layout on a phone: nothing may push the page sideways (the header buttons
// used to force ~560px; the metrics table and an unbroken address too).
const noSidewaysScroll = async (p, label) => {
  const w = await p.evaluate(() => ({ page: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
  assert.ok(w.page <= w.view, label + ": page is " + w.page + "px wide in a " + w.view + "px window");
};

// Mail links are recorded in window.__mail instead of opening a mail
// program (6.59: the one copy of what ten scenarios did by hand). clipboard
// "record": each copy is recorded in window.__clip; "deny": every copy
// fails, as on a computer that blocks the clipboard.
async function captureMail(p, clipboard){
  await p.addInitScript(mode => {
    window.__mail = []; window.__clip = [];
    const real = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (/^mailto:/i.test(this.href)) { window.__mail.push(this.href); return; }
      return real.call(this);
    };
    if (mode === "record") {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: t => { window.__clip.push(t); return Promise.resolve(); } } });
    } else if (mode === "deny") {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
      document.execCommand = () => false;
    }
  }, clipboard || "");
}

// Create Email (7.75): every draft the page asks the server for, as [what, the
// message]. The desktop window is told it opened; a browser gets the file.
// state.status answers otherwise: 503, this computer cannot open drafts.
async function catchDrafts(p, state){
  const drafts = [];
  await p.route("**/email-draft", async r => {
    const what = r.request().headers()["x-permit-dashboard"];
    if (state && state.hold) await state.hold;
    if (state && state.status) return r.fulfill({status: state.status, body: "refused"});
    const data = r.request().postDataJSON();
    // As email_drafts.py: such text is refused, whoever wrote it.
    if (/[\x00-\x08\x0b-\x1f\x7f]/.test(data.body) || /[\x00-\x1f\x7f{}]/.test(data.subject)) return r.fulfill({status: 400, body: "refused"});
    drafts.push([what, data]);
    await r.fulfill(what === "draft-open" ? {body: "ok"} : {contentType: "message/rfc822", body: "X-Unsent: 1\r\n\r\nTest"});
  });
  return drafts;
}

// D-51: a permit number is a link to Accela and nothing else. Fills the
// clipboard, watches every way a page can write to it, and lists each Accela
// record that opens: through the server in the desktop window; in a browser, in
// the reused tab or (middle-click, Ctrl+click) in one the browser opens itself.
// A tab the browser opens escapes the runner's network block, so that last step
// is stopped here once the page has let it through, and the page is given a
// host that does not exist: no test may ever reach the city's Accela.
const FAKE_ACCELA = "https://accela.example.invalid";
async function watchPermitLinks(p, app){
  const opened = [], host = 'HOST: "https://madison-prod-av.accela.com"';
  const html = fs.readFileSync(path.join(root, "Permit_Review_Dashboard.html"), "utf8");
  assert.equal(html.split(host).length, 2);
  await p.route(u => u.pathname === "/", r => r.fulfill({contentType: "text/html", body: html.replace(host, 'HOST: "' + FAKE_ACCELA + '"')}));
  await p.addInitScript(() => {
    window.__clipboard = "copied earlier"; window.__tab = [];
    const put = t => { window.__clipboard = t; return Promise.resolve(); };
    Object.defineProperty(navigator, "clipboard", {configurable: true, value: {writeText: put,
      write: async items => put(await (await items[0].getType("text/plain")).text())}});
    document.execCommand = c => { if (c === "copy") put(document.activeElement.value || String(getSelection())); return true; };
    const tab = {closed: false, focus(){}, location: {set href(u){ window.__tab.push(u); }}};
    window.open = u => { window.__tab.push(u); return tab; };
    for (const type of ["click", "auxclick"]) window.addEventListener(type, ev => {
      const link = ev.target.closest && ev.target.closest("a[target=_blank]");
      if (link && !ev.defaultPrevented) { ev.preventDefault(); window.__tab.push(link.href); }
    });
  });
  await p.route("**/open-accela", r => { opened.push(JSON.parse(r.request().postData()).url); return r.fulfill({status: 200, body: "ok"}); });
  return opened;
}
const clipboardText = p => p.evaluate(() => window.__clipboard);
// Uses one permit link in every way: each opens exactly its own record, once.
async function usePermitLink(p, link, opened, where){
  const href = await link.getAttribute("href");
  assert.ok(href.startsWith(FAKE_ACCELA + "/"), where + " has a link");
  const ways = {click: () => link.click(), "middle-click": () => link.click({button: "middle"}),
    "Ctrl+click": () => link.click({modifiers: ["Control"]}), Enter: async () => { await link.focus(); await p.keyboard.press("Enter"); }};
  for (const [way, act] of Object.entries(ways)) {
    opened.length = 0; await p.evaluate(() => { window.__tab.length = 0; });
    await act();
    const seen = async () => opened.concat(await p.evaluate(() => window.__tab));
    for (let i = 0; i < 150 && !(await seen()).length; i++) await p.waitForTimeout(20);
    await p.waitForTimeout(30);              // a second launch would show by now
    assert.deepEqual(await seen(), [href], where + ", " + way + " opens its record once");
    assert.equal(await clipboardText(p), "copied earlier", where + ", " + way + " leaves the clipboard alone");
  }
  assert.equal(p.context().pages().length, 1, where + ": no real tab opened");
}

// Every report of `ids` has answered and is drawn, however slow the answer:
// its (hidden) badge says loading or refreshing until then, and idle while
// nobody has asked for it. Opening a view asks for its reports without ever
// disabling Refresh, so waiting for that button proves nothing there.
async function settled(p, ids){
  await p.waitForFunction(ids => ids.every(id => {
    const badge = document.querySelector('#reportBadges [data-report="' + id + '"]');
    return !!badge && !["idle", "loading", "refreshing"].includes(badge.dataset.state);
  }), ids);
}
const VIEW_REPORTS = {
  plan: ["main", "tasks"], zon: ["main", "tasks"], sign: ["main", "tasks"], hist: ["historic"], lu: ["landuse", "siteApprovals"],
  issue: ["main", "issuance", "intake"], issued: ["issued", "issuedContacts", "issuedInspections"],
  co: ["certificates", "certificateContacts"]};
for (const queue of ["intake", "needinfo", "intakeother"]) VIEW_REPORTS[queue] = VIEW_REPORTS.issue;
for (const queue of ["needinsp", "nextinsp", "failinsp", "expiring", "renewal", "expired"]) VIEW_REPORTS[queue] = VIEW_REPORTS.issued;

module.exports = {settled, VIEW_REPORTS, captureMail, catchDrafts, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll, watchPermitLinks, usePermitLink, clipboardText};
