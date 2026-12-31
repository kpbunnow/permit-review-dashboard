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
  taskRow("TEST-2026-0001", 5, "Plan Review", "") + taskRow("TEST-2026-0001", 6, "Zoning Review", "") + // unassigned, as Accela says it
  taskRow("TEST-2026-0002", 1, "Plan Review", "Pat Reviewer") + taskRow("TEST-2026-0003", 2, "Plan Review", "Sam Checker") +
  taskRow("TEST-2026-0004", 3, "Zoning Review", "Alex Zoner") + taskRow("ZON-TEST-0005", 4, "Zoning Review", "Sign Reviewer") +
  '</Details_Collection></Tasks></Report>';
// Density and theme sit behind the Display settings button (6.21).
const openDisplay = async p => {
  if (await p.locator('#moreMenu').evaluate(e => e.classList.contains('hidden'))) await p.locator('#moreMenuBtn').click();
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

// WCAG 2.2 AA as drawn (7.76): text at 4.5:1 (large 3:1), a control's edge or
// fill at 3:1 against what is around it, and targets of 24 by 24 pixels, or
// with that much room (1.4.3, 1.4.11, 2.5.8). Returns what fails.
function wcagProblems() {
  const rgba = v => { const m = v.match(/[\d.]+/g).map(Number); return m.length < 4 ? m.concat(1) : m; };
  const lum = c => { const x = c.slice(0, 3).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * x[0] + .7152 * x[1] + .0722 * x[2]; };
  const ratio = (a, b) => { a = lum(a); b = lum(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
  const over = (f, g) => [0, 1, 2].map(i => f[i] * f[3] + g[i] * (1 - f[3]));
  const back = e => {
    if (!e) return [255, 255, 255];
    const st = getComputedStyle(e), stops = (st.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(rgba);
    const c = stops.length ? stops.reduce((a, b) => lum(a) > lum(b) ? a : b) : rgba(st.backgroundColor);
    return c[3] < 1 ? over(c, back(e.parentElement)) : c;
  };
  const name = e => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).join(".") : "");
  const seen = e => e.checkVisibility({opacityProperty: true, visibilityProperty: true}) && e.getClientRects().length > 0;
  const bad = new Set(), hidden = e => e.closest(":disabled,[aria-disabled=true],[aria-hidden=true]");
  let read = 0;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement;
    if (!/[\p{L}\p{N}]/u.test(n.data) || /^(SCRIPT|STYLE|OPTION)$/.test(e.tagName) || !seen(e) || hidden(e)) continue;
    const st = getComputedStyle(e), size = parseFloat(st.fontSize), b = back(e), r = ratio(over(rgba(st.color), b), b);
    if (!size) continue;
    read++;
    if (r < (size >= 24 || (size >= 18.66 && st.fontWeight >= 700) ? 3 : 4.5)) bad.add("text " + r.toFixed(2) + " " + name(e) + ": " + n.data.trim().slice(0, 30));
  }
  document.querySelectorAll("button,select,input:not([type=checkbox]):not([type=radio]),textarea,.card,.subchip,.revpill span,.seg").forEach(e => {
    if (!seen(e) || hidden(e)) return;
    const st = getComputedStyle(e), line = rgba(st.borderTopColor);
    if (!parseFloat(st.borderTopWidth) || st.borderTopStyle === "none" || !line[3]) return;
    const out = back(e.parentElement), r = Math.max(ratio(over(line, out), out), ratio(back(e), out));
    if (r < 3) bad.add("edge " + r.toFixed(2) + " " + name(e));
  });
  // A smaller target passes when a 24px circle on it meets no other target (2.5.8, spacing).
  const targets = Array.from(document.querySelectorAll("button,select,input,textarea,summary,.card,.subchip,.queue-chip,a.pid")).filter(e => seen(e) && !hidden(e) && !e.closest("label.card,label.subchip,label.revpill,label.seg-opt") || (seen(e) && e.matches("label.card,label.subchip")))
    .map(e => ({e, r: (e.matches("input") && e.closest("label") || e).getBoundingClientRect()})).filter(t => {   // a checkbox is as large as its label; on top where it is
      const hit = t.r.width && document.elementFromPoint(t.r.left + t.r.width / 2, t.r.top + t.r.height / 2);
      return hit && (t.e.contains(hit) || hit.contains(t.e) && hit.tagName === "LABEL");
    });
  targets.filter(t => t.r.width < 23.9 || t.r.height < 23.9).forEach(t => {
    const x = t.r.left + t.r.width / 2, y = t.r.top + t.r.height / 2;
    const near = targets.find(o => o !== t && !o.e.contains(t.e) && !t.e.contains(o.e) &&
      Math.hypot(Math.max(o.r.left - x, 0, x - o.r.right), Math.max(o.r.top - y, 0, y - o.r.bottom)) < 12);
    if (near) bad.add("target " + Math.round(t.r.width) + "x" + Math.round(t.r.height) + " " + name(t.e) + " near " + name(near.e));
  });
  return {read, bad: Array.from(bad)};
}

module.exports = { wcagProblems,settled, VIEW_REPORTS, captureMail, catchDrafts, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll, watchPermitLinks, usePermitLink, clipboardText};
