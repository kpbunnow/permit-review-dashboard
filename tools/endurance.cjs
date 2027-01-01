// A long workday in one dashboard window (development only; never in CI).
// Every request is answered by a local test server with synthetic data.
//
//   NODE_PATH=$(npm root -g) node tools/endurance.cjs [--cycles N] [--minutes 0] [--seed 1] [--functional] [--out FILE.json]
//
// One window stays open. In each cycle the reports change or fail (FAULTS, each
// kind once before any comes again), time moves on 25 minutes (so a run passes
// midnights and a month end), and the window is used as staff use it: refresh,
// every section, search, cards, Full Details, contacts, an email draft, Copy
// List, My Work & Team, the Action Center with Mark As Seen and Undo. Now and
// then a second window is opened and closed, the window is opened again, and the
// browser's storage is full or cleared.
//
// After every CHECK cycles all reports answer again, and then:
//  1. the long-used page must read exactly like a page just opened with the same
//     saved choices, in every view (compare_releases.readEverything). A wrong
//     Ready, a repeated record, an old answer used or a refresh that no longer
//     works all show as a difference;
//  2. heap, DOM nodes, listeners, timers, open requests and storage are read after
//     garbage collection, always in the same state, so growth is not the data's.
// The first third counts as warm-up. Growth is reported only when the later
// readings rise steadily (`trend`), never for one high reading.
//
// Two answers, kept apart (`judge`): does the window work like a new one, and do
// its resources stay level? The second needs MIN_CYCLES cycles. With fewer, or
// when the run stops early, the verdict is INCOMPLETE (exit code 2), never PASSED.
// --functional asks for the first answer only and says so.
//
// --minutes N runs for that long in real time instead of a number of cycles. The
// clock of the page is moved on, so this says nothing about a real eight hours.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const C = require('./compare_releases.cjs');
const CHECK = 4, STEP_MS = 25 * 60e3, START = Date.parse('2026-12-31T08:00:00-06:00');

const big = (() => {                                  // 1,500 more permits under review
  const row = C.ANSWERS['/ssrs.xml'].match(/<Details\b[^>]*RECORD_ID="TEST-2026-0002"[^>]*\/>/)[0];
  const more = Array.from({length: 1500}, (_, i) => row.replace('TEST-2026-0002', 'TEST-2099-' + (1000 + i))).join('');
  return C.ANSWERS['/ssrs.xml'].replace('</Details_Collection>', more + '</Details_Collection>');
})();
const every = f => Object.fromEntries(Object.keys(C.ANSWERS).map(k => [k, f(C.ANSWERS[k])]));
const cut = text => text.slice(0, Math.floor(text.length * 0.6));
const S = C.SCENARIOS;
const FAULTS = {
  normal: {}, one_failed: S.failed_refresh[1], many_failed: every(() => ({status: 503, body: 'synthetic unavailable source'})),
  partial: S.partly_loaded[0], empty: S.empty[0], stale: S.stale[0], repeated_rows: S.duplicated[0], reopened: S.reopened[1],
  malformed: every(cut), html_page: every(() => '<html><body>Sign in</body></html>'), larger: {'/ssrs.xml': big},
  slow: every(body => ({body, delay: 400})), dropped: every(body => ({body, drop: true})), twice: {__twice: true, '/ssrs.xml': {body: C.ANSWERS['/ssrs.xml'], delay: 300}}
};
const random = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const median = a => { const s = a.slice().sort((x, y) => x - y), h = Math.floor(s.length / 2); return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

// Steady growth after the first third (warm-up): the second half of the rest above
// its first half by more than `least`, and later readings above earlier ones in most
// pairs (Kendall's tau). Fewer than MIN_READINGS say nothing. Pure.
const KEPT = 6, after = n => n - Math.floor(n / 3);    // readings left after the warm-up
const MIN_READINGS = (() => { let n = 1; while (after(n) < KEPT) n++; return n; })();
const MIN_CYCLES = MIN_READINGS * CHECK, DEFAULT_CYCLES = MIN_CYCLES + CHECK;
function trend(values, least){
  const kept = values.slice(Math.floor(values.length / 3)), half = Math.floor(kept.length / 2);
  if (kept.length < KEPT) return {enough: false, grows: false};
  let up = 0, pairs = 0;
  kept.forEach((a, i) => kept.slice(i + 1).forEach(b => { pairs++; up += Math.sign(b - a); }));
  const rise = +(median(kept.slice(half)) - median(kept.slice(0, half))).toFixed(2), tau = +(up / pairs).toFixed(2);
  return {enough: true, rise, tau, grows: rise > least && tau > .5};
}

// What a run shows. Pure. r: {readings, errors, differences, asked (cycles, 0 for
// a run by time), completed, stopped (why it ended early)}.
const LEAST = {heapMB: 2, nodes: 500, listeners: 50, timers: 3, storageKB: 20};
function judge(r, functionalOnly){
  const growth = Object.fromEntries(Object.entries(LEAST).map(([k, least]) => [k, trend(r.readings.map(x => x[k]), least)]));
  const problems = [], missing = [], unread = Object.keys(LEAST).filter(k => r.readings.some(x => !Number.isFinite(x[k])));
  // A value that was not read says nothing about growth.
  if (unread.length) missing.push('not measured: ' + unread.join(', '));
  if (r.errors.length) problems.push(r.errors.length + ' page errors');
  if (r.differences.length) problems.push(r.differences.length + ' differences from a page just opened');
  if (r.readings.some(x => x.requests)) problems.push('a request stayed open');
  if (r.readings.some(x => x.repeatedRows)) problems.push('a record is listed twice');
  if (r.stopped) missing.push('the run stopped in cycle ' + (r.completed + 1) + ': ' + r.stopped);
  else if (r.completed < r.asked) missing.push(r.completed + ' of ' + r.asked + ' cycles completed');
  if (!r.readings.length) missing.push('no comparison with a page just opened (' + CHECK + ' cycles are needed for one)');
  const functional = problems.length ? 'failed' : missing.length ? 'incomplete' : 'passed';
  const grows = Object.keys(growth).filter(k => growth[k].grows), enough = Object.values(growth).every(g => g.enough);
  grows.forEach(k => problems.push(k + ' grows'));
  if (!enough && !functionalOnly) missing.push('growth not judged: ' + r.readings.length + ' readings, ' + MIN_READINGS + ' are needed (' + MIN_CYCLES + ' cycles)');
  const resources = grows.length ? 'grow' : enough && !unread.length ? 'level' : 'not judged';
  const verdict = problems.length ? 'PROBLEMS' : missing.length ? 'INCOMPLETE' : functionalOnly && !enough ? 'FUNCTIONAL CHECKS PASSED, growth not judged' : 'PASSED';
  return {functional, resources, growth, problems, missing, verdict, exit: problems.length ? 1 : missing.length ? 2 : 0};
}

// The dashboard's own timers, counted inside its script (`instrument`): those of
// Playwright's clock and of this tool are not in it. Each leaves when it fires or
// is cleared, so the count itself cannot grow. Also run by the test.
function tapTimers(w){
  const open = new Set();
  return {open,
    setTimeout(f, ms, ...a){ const id = w.setTimeout(() => { open.delete(id); f(...a); }, ms); open.add(id); return id; },
    clearTimeout(id){ open.delete(id); w.clearTimeout(id); },
    setInterval(f, ms, ...a){ const id = w.setInterval(f, ms, ...a); open.add(id); return id; },
    clearInterval(id){ open.delete(id); w.clearInterval(id); }};
}
const TAP = 'var __tap = (' + tapTimers + ')(window), setTimeout = __tap.setTimeout, clearTimeout = __tap.clearTimeout, setInterval = __tap.setInterval, clearInterval = __tap.clearInterval; window.__timers = __tap.open;';

async function run(o){
  const {chromium} = require('playwright'), {launchOffline} = require('./offline_browser.cjs');
  const file = o.html || path.join(__dirname, '..', 'Permit_Review_Dashboard.html'), html = C.instrument(file, TAP).replace(/\bwindow\.((?:set|clear)(?:Timeout|Interval))\(/g, '$1(');
  let world = {}, now = START, open = 0;
  const server = http.createServer((q, r) => {
    const url = q.url.split('?')[0], say = (status, type, body, headers) => { r.writeHead(status, Object.assign({'Content-Type': type}, headers)); r.end(body); };
    if (url === '/') return say(200, 'text/html', html);
    if (url === '/version') return say(200, 'text/plain', 'endurance');
    if (url === '/ping' || url === '/health') return say(200, 'text/plain', 'ok');
    if (url === '/email-draft') { q.resume(); return q.on('end', () => say(200, 'application/json', '{"opened":true}')); }
    const a = url in world ? world[url] : C.ANSWERS[url];
    if (a === undefined) return say(404, 'text/plain', 'synthetic unavailable source');
    if (a.status) return say(a.status, 'text/plain', a.body);
    const body = typeof a === 'string' ? a : a.body, head = Object.assign({'X-Dashboard-Freshness': url === '/landuse.xml' ? 'unknown' : 'live',
      'X-Dashboard-Fetched-At': new Date(now).toISOString(), 'X-Dashboard-Schema': C.schemaOf(html, url)}, a.headers);
    if (a.drop) { r.writeHead(200, Object.assign({'Content-Type': 'application/xml', 'Content-Length': Buffer.byteLength(body)}, head)); r.write(cut(body)); return setTimeout(() => r.destroy(), 20); }
    open++; r.on('close', () => { open--; });
    setTimeout(() => say(200, 'application/xml', body, head), a.delay || 0);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const origin = 'http://127.0.0.1:' + server.address().port + '/', browser = await launchOffline(chromium), errors = [], differences = [], readings = [], steps = {};
  const size = {viewport: {width: 1600, height: 900}, timezoneId: 'America/Chicago'};
  const init = kept => {
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: () => Promise.resolve(), write: () => Promise.resolve()}});
    if (kept) for (const k in kept) localStorage.setItem(k, kept[k]);
  };
  const page = async (context, kept) => {
    const p = await context.newPage();
    p.setDefaultTimeout(20000);
    p.on('pageerror', e => errors.push({cycle, message: e.message}));
    await p.addInitScript(init, kept || null);
    await p.clock.setFixedTime(new Date(now));
    await p.goto(origin); await C.settle(p);
    return p;
  };
  const section = async (p, id) => { await p.locator('input[name=section][value="' + id + '"]').locator('..').click(); await C.settle(p); };
  const timed = async (name, f) => { const t = process.hrtime.bigint(); await f(); (steps[name] = steps[name] || []).push(Number(process.hrtime.bigint() - t) / 1e6); };
  const press = async (p, selector) => { const at = p.locator(selector).first(); if (!await at.count() || !await at.isVisible() || !await at.isEnabled()) return false; await at.click(); return true; };
  const refresh = async p => { await press(p, '#refreshBtn'); await C.settle(p); };
  const did = {};
  const use = async (p, rnd) => {
    const count = (k, yes) => { if (yes) did[k] = (did[k] || 0) + 1; };
    for (const sec of (await p.$$eval('input[name=section]', l => l.map(e => e.value)))) {
      await section(p, sec);
      if (sec === 'act') {
        count('changed', await press(p, '[data-act-group="changed"]'));
        if (await press(p, '#actSeen')) { count('mark', true); await p.waitForTimeout(60); count('undo', await press(p, '#actUnseen')); await p.waitForTimeout(60); }
        count('restart', await press(p, '#actRestart'));
        await p.waitForTimeout(60);
        continue;
      }
      if (!await p.locator('#q').isVisible()) continue;
      const views = await p.$$eval('input[name=rt]', l => l.filter(e => e.parentElement.getClientRects().length).map(e => e.value));
      if (views.length) { await p.locator('input[name=rt][value="' + views[Math.floor(rnd() * views.length)] + '"]').locator('..').click(); await C.settle(p); }
      await timed('search', async () => { await p.locator('#q').fill('2026'); await p.waitForTimeout(250); });
      await p.locator('#q').fill(''); await p.waitForTimeout(250);
      count('card', await press(p, '#cardsArea button:visible'));
      count('copy', await press(p, '#copyListBtn'));
      await press(p, '#clear');
      const details = p.locator('#list .rec:not(.hidden) .details-btn');
      if (await details.count()) { await timed('details', async () => { await details.first().click(); await p.locator('#drawerClose').waitFor(); }); await p.locator('#drawerClose').click(); count('details', true); }
      const contact = p.locator('#list .rec:not(.hidden) .cbtn');
      if (await contact.count()) {
        await contact.first().click(); await p.waitForTimeout(60);
        const mail = p.locator('.cpanel:visible button', {hasText: 'Create Email'});
        if (await mail.count() && await mail.first().isEnabled()) { await mail.first().click(); await p.waitForTimeout(60); count('email', true); }
        await p.keyboard.press('Escape'); count('contact', true);
      }
    }
    if (await press(p, '#workCenterBtn')) { count('work', true); await p.waitForTimeout(60); await press(p, '#workCenterBtn'); }
  };
  // Every view, and the Action Center's own panel: the list view that is still
  // chosen behind it is each window's own. An Undo belongs to the window, too.
  const read = async q => {
    const screens = await C.readEverything(q);
    for (const k of Object.keys(screens)) if (k.startsWith('act/')) delete screens[k];
    await section(q, 'act');
    await q.evaluate(() => { const b = document.getElementById('actReset'); if (b) b.click(); });
    for (const group of ['', 'changed']) {
      if (group) await press(q, '[data-act-group="changed"]');
      await q.waitForTimeout(80);
      screens['Action Center ' + group] = await q.evaluate(() => {
        const text = e => e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ').trim() : '';
        return {rows: Array.from(document.querySelectorAll('#actBody tbody tr')).map(text), cards: text(document.getElementById('actCards')),
          count: text(document.getElementById('actCount')), notice: text(document.getElementById('actNotice'))};
      });
    }
    await q.evaluate(() => { const b = document.getElementById('actReset'); if (b) b.click(); });
    return screens;
  };
  const kept = p => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const context = await browser.newContext(size), rnd = random(o.seed), began = Date.now();
  let cycle = 0, completed = 0, stopped = '', p = await page(context), deck = [];
  const cdp = async q => { const c = await context.newCDPSession(q); await c.send('Performance.enable'); await c.send('HeapProfiler.enable'); return c; };
  let client = await cdp(p);
  // A section with nothing of its own, no filters, no panel: always the same.
  const rest = async q => { await section(q, 'bcr'); await press(q, '#clear'); await C.settle(q); };
  try {
    for (cycle = 1; o.minutes ? Date.now() - began < o.minutes * 60e3 : cycle <= o.cycles; completed = cycle++) {
      if (!deck.length) deck = Object.keys(FAULTS).map(k => [rnd(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      // Not right before a reading: the page holds one copy of the longer list (3.5 MB
      // for 1,500 permits) until it is used again with other data, and that is no growth.
      if (cycle % CHECK === 0 && deck[deck.length - 1] === 'larger') {
        if (deck.length > 1) deck.splice(-2, 2, deck[deck.length - 1], deck[deck.length - 2]); else deck.push('normal');
      }
      const fault = deck.pop(); world = FAULTS[fault]; did[fault] = (did[fault] || 0) + 1;
      now += STEP_MS;
      await p.clock.setFixedTime(new Date(now));
      if (world.__twice) await p.evaluate(() => { const b = document.getElementById('refreshBtn'); b.click(); b.click(); b.click(); });
      await refresh(p);
      await use(p, rnd);
      if (cycle % 5 === 0) {                           // a second window, closed while it loads
        const q = await context.newPage(); await q.clock.setFixedTime(new Date(now)); await q.goto(origin); if (cycle % 10) await C.settle(q); await q.close();
      }
      if (cycle % 7 === 0) await p.evaluate(() => { const put = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; window.__put = () => { Storage.prototype.setItem = put; }; });
      if (cycle % 7 === 1) await p.evaluate(() => { if (window.__put) window.__put(); window.__put = null; });
      if (cycle % 13 === 0) await p.evaluate(() => localStorage.clear());
      if (cycle % CHECK) continue;
      world = {}; now += 60e3;
      await p.evaluate(() => { if (window.__put) window.__put(); window.__put = null; });
      await p.clock.setFixedTime(new Date(now));
      await rest(p); await timed('refresh', () => refresh(p));
      const own = await browser.newContext(size), q = await page(own, await kept(p));
      // Once through first: lists load when they are opened, and the other page has them.
      await C.readEverything(q); await rest(q);
      const fresh = await read(q), used = await read(p);
      for (const d of C.compare({screens: fresh}, {screens: used})) differences.push(Object.assign({cycle}, d));
      await own.close();
      await rest(p);
      for (let i = 0; i < 3; i++) { await client.send('HeapProfiler.collectGarbage'); await p.waitForTimeout(100); }
      const m = Object.fromEntries((await client.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
      const own2 = await p.evaluate(() => ({timers: window.__timers.size, storage: Object.entries(localStorage).reduce((n, [k, v]) => n + k.length + v.length, 0),
        elements: document.getElementsByTagName('*').length, ids: (l => l.length - new Set(l).size)(Array.from(document.querySelectorAll('#list > .rec')).map(e => e.dataset.recordId))}));
      readings.push({cycle, seconds: Math.round((Date.now() - began) / 1000), heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2), nodes: m.Nodes, listeners: m.JSEventListeners, requests: open,
        timers: own2.timers, storageKB: +(own2.storage / 1024).toFixed(1), elements: own2.elements, repeatedRows: own2.ids});
      if (o.say) o.say(JSON.stringify(readings[readings.length - 1]));
    }
  } catch (e) {
    stopped = String(e && e.message || e).split('\n')[0];    // what was read so far is still reported
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
  const said = judge({readings, errors, differences, asked: o.minutes ? 0 : o.cycles, completed, stopped}, o.functional);
  return {seed: o.seed, asked: o.minutes ? o.minutes + ' minutes' : o.cycles, cycles: completed, minutes: +((Date.now() - began) / 60e3).toFixed(1), clockHours: +((now - START) / 3600e3).toFixed(1), done: did,
    ms: Object.fromEntries(Object.entries(steps).map(([k, v]) => [k, {n: v.length, median: Math.round(median(v)), max: Math.round(Math.max(...v)), firstHalf: Math.round(median(v.slice(0, Math.ceil(v.length / 2)))), lastHalf: Math.round(median(v.slice(Math.floor(v.length / 2))))}])),
    ...said, readings, errors: errors.slice(0, 20), differenceCount: differences.length, differences: differences.slice(0, 40)};
}

async function main(){
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
  const out = await run({cycles: Number(arg('cycles', DEFAULT_CYCLES)), minutes: Number(arg('minutes', 0)), seed: Number(arg('seed', 1)), html: arg('html'), functional: process.argv.includes('--functional'), say: console.log});
  if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(out, null, 1) + '\n');
  const {readings, ...short} = out;
  console.log(JSON.stringify(short, null, 1));
  console.log(out.verdict + (out.problems.concat(out.missing).length ? ': ' + out.problems.concat(out.missing).join('; ') : ''));
  process.exitCode = out.exit;
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = {run, trend, judge, tapTimers, FAULTS, CHECK, MIN_READINGS, MIN_CYCLES, DEFAULT_CYCLES};
