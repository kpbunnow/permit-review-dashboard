// A person's own settings through an update, a rollback and a second update
// (development only; never in CI). tools/rehearse_update.py does the same for files.
//
//   NODE_PATH=$(npm root -g) node tools/rehearse_profiles.cjs 7.58=8f14ac9 7.86=fead40d ... [--out FILE.json]
//
// Each argument is a version staff had and its commit here; the page is that
// commit's own built file. In one browser profile the OLD page's own controls make
// the choices (theme, density, Accela module, saved filters, reviewer, Inspections
// choices, a tracked permit with a note and follow-up, an acknowledged change, the
// Action Center's person and last check). Then the profile is opened by the current
// page, the old one, the current one, and by both at once. Every choice must read
// the same each time. No choice is written by hand, so no format is invented.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), {execFileSync} = require('node:child_process');
const C = require('./compare_releases.cjs');
const root = path.join(__dirname, '..'), NOW = '2026-12-18T10:00:00-06:00';
const arrival = fs.readFileSync(path.join(root, 'tests/fixtures/arrival/derived_projected.json'), 'utf8');
const STATUS = {format: 'DashboardArrivalStatus', schema: 1, available: true, origin: 'share', category: null, model: null, stale: false, validation: null, route_source: 'synthetic'};
// Keys the page itself rewrites on every start, or that changed on purpose.
const MOVES = {'permit-dash-usage': 'counts of use', 'permit-dash-work-v1': 'whether its panel is open (notes, follow-ups and choices are compared apart)', 'permit-dash-history-v1': 'what My Work & Team compared last', 'permit-dash-intake-trend': 'daily counts',
  'permit-dash-view-filters': 'the choices of every view, written again with the same meaning (read on the page below)',
  'permit-dash-visit': 'last check before 7.95: left in place, not read (approved reset, 7.95)', 'permit-dash-visit-2': 'the last check itself moves on',
  'permit-dash-visit-2-turn': 'window turn number', 'permit-dash-email-signature': 'not used since 7.72'};

// Runs in the page: what a person sees of their own choices.
function choices(){
  const v = id => { const e = document.getElementById(id); return e ? e.value : null; }, d = document.documentElement.dataset;
  return {theme: d.theme || 'light', density: d.density, cards: Array.from(document.querySelectorAll('#cardsArea input:checked')).map(e => e.value).join(), reviewer: v('myReviewer'), module: v('accelaModuleSetting')};
}

async function rehearse(browser, name, oldHtml, newHtml){
  const task = person => C.ANSWERS['/landuse.xml'].replace('</Details_Collection>', '<Details Det_RecordId="LNDUSE-2026-88777" Det_TID4="1" Det_TID5="1" Det_Task="Agency Task" Det_IsActive="Y" Det_IsComplete="N" Det_AssignedTo="' + person + '" Det_TaskStatus="In Review" /></Details_Collection>');
  let html = oldHtml, world = {'/landuse.xml': task('Alex Planner')}, at = new Date(NOW).toISOString();
  const fails = [], notes = [], errors = [];
  const server = http.createServer((q, r) => {
    const url = q.url.split('?')[0], say = (type, body, more) => { r.writeHead(200, Object.assign({'Content-Type': type}, more)); r.end(body); };
    if (url === '/') return say('text/html', html);
    if (url === '/version') return say('text/plain', 'rehearsal');
    if (url === '/ping') return say('text/plain', 'ok');
    if (url === '/arrival_status.json') return say('application/json', JSON.stringify(STATUS));
    if (url === '/arrival_predictions.json') {
      const env = JSON.parse(arrival); env.date = new URL(q.url, 'http://x').searchParams.get('date');
      env.source.fetched_at = env.calculated_at = at; env.source.freshness = 'synthetic';
      return say('application/json', JSON.stringify(env));
    }
    const body = world[url] || C.ANSWERS[url];
    if (!body) { r.writeHead(404); return r.end(); }
    say('application/xml', body, {'X-Dashboard-Freshness': 'live', 'X-Dashboard-Fetched-At': at,
      'X-Dashboard-Schema': url === '/db/intake.xml' ? C.intakeSchema(html) : url === '/db/issued.xml' ? '3' : '1'});
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const context = await browser.newContext({viewport: {width: 1600, height: 950}, timezoneId: 'America/Chicago'});
  const open = async (p, page) => { html = page; await p.goto(origin); await C.settle(p); };
  const tab = async () => { const p = await context.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date(at)); return p; };
  const keys = p => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const pick = (p, id, at) => p.evaluate(([i, n]) => { const e = document.getElementById(i); if (!e || !e.options || e.options.length < 2) return null;
    e.value = e.options[n < 0 ? e.options.length - 1 : n].value; e.dispatchEvent(new Event('change', {bubbles: true})); return e.value; }, [id, at]);
  const section = async (p, id) => { const s = p.locator('input[name=section][value="' + id + '"]'); if (!await s.count()) return false; await s.locator('..').click(); await C.settle(p); return true; };
  // The Action Center's person, the work kept for a permit and the Inspections choices.
  const read = async (p, rid) => {
    const out = await p.evaluate(choices);
    if (await section(p, 'act')) out.staff = await p.locator('#actStaff').inputValue();
    if (await section(p, 'insp')) out.inspections = await p.locator('#arrSaveChoices').innerText().then(t => t.toLowerCase()) + ' ' + await p.locator('#arrSort').inputValue();
    await section(p, 'bcr');
    const work = JSON.parse((await keys(p))['permit-dash-work-v1'] || '{}');
    out.acknowledged = JSON.stringify((JSON.parse((await keys(p))['permit-dash-history-v1'] || '{}').events || []).filter(e => e.seen).map(e => e.id));
    out.work = JSON.stringify((work.personal || {})[rid]);
    // And what the page itself shows of it.
    if (await p.locator('#workCenter').isHidden()) await p.locator('#workCenterBtn').click();
    await p.locator('#workTabPersonal').click(); await p.locator('[data-work-bucket=all]').first().click();
    const own = p.locator('#workBody [data-work-record="' + rid + '"]').first();
    out.note = await own.count() ? await own.locator('[name=note]').evaluate(e => e.value) + ' ' + await own.locator('[name=followup]').evaluate(e => e.value) : 'not listed';
    await p.locator('#workCenterBtn').click();
    return out;
  };
  const same = (where, a, b) => { for (const k in a) if (b[k] !== undefined && a[k] !== b[k]) fails.push(where + ': ' + k + ' was ' + a[k] + ', is ' + b[k]); };
  try {
    const p = await tab();
    await open(p, oldHtml);
    if (await pick(p, 'accelaModuleSetting', -1)) { await p.evaluate(() => document.getElementById('applyAccelaModule').click()); await p.waitForTimeout(300); await C.settle(p); }
    await p.evaluate(() => { document.getElementById('themeToggle').click(); const d = document.querySelector('input[name=density]:not(:checked)'); d.checked = true; d.dispatchEvent(new Event('change', {bubbles: true})); });
    const person = await pick(p, 'myReviewer', 1);
    if (await section(p, 'insp')) { await pick(p, 'arrSort', 1); await p.locator('#arrSaveChoices').click(); }
    await section(p, 'bcr');
    const some = await p.evaluate(() => { const all = Array.from(document.querySelectorAll('#cardsArea input[type=checkbox]')); if (!all.length) return 0;
      all.forEach((e, i) => { const on = i === 0; if (e.checked !== on) { e.checked = on; e.dispatchEvent(new Event('change', {bubbles: true})); } }); return all.length; });
    await p.waitForTimeout(200); await p.locator('#saveFiltersBtn').click();
    await section(p, 'lu'); await p.locator('#workCenterBtn').click();
    await p.clock.setFixedTime(new Date(Date.parse(NOW) + 60e3));     // of two lists read, the later one is kept
    await p.locator('#workPerson').selectOption('Alex Planner'); await p.locator('[data-work-bucket=all]').first().click();
    const card = p.locator('#workBody [data-work-record]').first(), rid = await card.getAttribute('data-work-record');
    await card.locator('summary').first().click();
    await card.locator('[name=watch]').check(); await card.locator('[name=followup]').fill('2026-12-28'); await card.locator('[name=note]').fill('Synthetic note');
    await card.locator('button[type=submit]').click(); await p.waitForTimeout(300);
    const act = await section(p, 'act');
    if (act) { await p.locator('[data-act-scope=mine]').click(); await pick(p, 'actStaff', 2); if (await p.locator('#actSeen').count()) await p.locator('#actSeen').click(); await p.waitForTimeout(200); }
    world = {'/landuse.xml': task('Sam Planner')};   // something changes, and is acknowledged
    at = new Date(Date.parse(NOW) + 3600e3).toISOString();
    await p.clock.setFixedTime(new Date(at));
    await section(p, 'lu'); await p.locator('#refreshBtn').click(); await C.settle(p);
    await p.evaluate(() => { const b = document.getElementById('workCenterBtn'); if (document.getElementById('workCenter').classList.contains('hidden')) b.click(); document.getElementById('workTabChanges').click(); });
    await p.waitForTimeout(200);
    const ack = p.locator('[data-work-ack]');
    if (await ack.count()) { await ack.first().click(); await p.waitForTimeout(200); } else fails.push('no change to acknowledge in the old page');
    await open(p, oldHtml);
    const before = await read(p, rid), raw = await keys(p);
    if (!before.work || !/Synthetic note/.test(before.work) || !some || !before.cards || /,/.test(before.cards) || !person || before.acknowledged === '[]') fails.push('the old page did not keep a choice: ' + JSON.stringify(before));
    for (const [step, page] of [['update', newHtml], ['rollback', oldHtml], ['second update', newHtml]]) {
      await open(p, page);
      same(step, before, await read(p, rid));
      const now = await keys(p);
      for (const k in raw) if (!(k in now)) fails.push(step + ': ' + k + ' is gone');
        else if (now[k] !== raw[k] && !MOVES[k]) fails.push(step + ': ' + k + ' changed');
        else if (now[k] !== raw[k] && !notes.includes(k + ' changes: ' + MOVES[k])) notes.push(k + ' changes: ' + MOVES[k]);
    }
    // Both open at once, as when one window was left open over an update.
    const older = await tab();
    await open(older, oldHtml); await open(p, newHtml);
    await section(p, 'act'); if (await p.locator('#actSeen').count()) { await p.locator('#actSeen').click(); await p.waitForTimeout(200); }
    const seen = (await keys(p))['permit-dash-visit-2'];
    await section(older, 'bcr');
    if (await older.locator('#workCenter').isHidden()) await older.locator('#workCenterBtn').click();
    await older.locator('#workTabPersonal').click(); await older.locator('[data-work-bucket=all]').first().click();
    const again = older.locator('#workBody [data-work-record="' + rid + '"]').first();
    await again.locator('summary').first().click(); await again.locator('[name=note]').fill('Synthetic note, older window'); await again.locator('button[type=submit]').click(); await older.waitForTimeout(300);
    await older.locator('#refreshBtn').click(); await C.settle(older);
    await p.locator('#sectionSwitch').waitFor(); await section(p, 'bcr');
    const both = await keys(p);
    if (!/older window/.test(both['permit-dash-work-v1'])) fails.push('both open: the older window\'s note was lost');
    if (seen && both['permit-dash-visit-2'] !== seen && !/^7\.95/.test(name)) fails.push('both open: the older window changed the newer one\'s last check');
    await open(p, newHtml);
    const last = await read(p, rid); if (last.work && /older window/.test(last.work)) { last.work = before.work; last.note = before.note; } same('after both were open', before, last);
    return {version: name, kept: before, keys: Object.keys(raw).sort(), notes, errors, fails};
  } finally { await context.close(); server.close(); server.closeAllConnections(); }
}

async function main(){
  const args = process.argv.slice(2), at = args.indexOf('--out'), out = at < 0 ? null : args.splice(at, 2)[1];
  if (!args.length) throw Error('Usage: node tools/rehearse_profiles.cjs VERSION=COMMIT ... [--out FILE.json]');
  const {chromium} = require('playwright'), {launchOffline} = require('./offline_browser.cjs');
  const browser = await launchOffline(chromium), newHtml = C.instrument(path.join(root, 'Permit_Review_Dashboard.html'));
  const results = [];
  try {
    await Promise.all(args.map(async a => {
      const [version, commit] = a.split('=');
      const marker = 'var _reportPaintBatches = new Map();';
      const html = execFileSync('git', ['show', commit + ':Permit_Review_Dashboard.html'], {cwd: root, maxBuffer: 1 << 26, encoding: 'utf8'}).replace(marker, marker + 'window.__comparePaints = _reportPaintBatches;');
      results.push(await rehearse(browser, version, html, newHtml));
    }));
  } finally { await browser.close(); }
  results.sort((a, b) => a.version < b.version ? -1 : 1);
  for (const r of results) {
    console.log((r.fails.length || r.errors.length ? 'FAIL ' : 'PASS ') + r.version + ': ' + r.keys.length + ' saved items' + (r.notes.length ? '\n  ' + r.notes.join('\n  ') : ''));
    for (const f of r.fails.concat(r.errors.map(e => 'page error: ' + e))) console.log('  ! ' + f);
    if (r.fails.length || r.errors.length) process.exitCode = 1;
  }
  if (out) fs.writeFileSync(out, JSON.stringify(results, null, 1) + '\n');
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
