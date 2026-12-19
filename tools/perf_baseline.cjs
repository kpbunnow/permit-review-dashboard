// Repeatable performance baseline (development only; refactoring plan R1/R7,
// docs/reviews/REFACTORING_PLAN_7_07.md). Every request is answered by a local
// test server with synthetic data: no city system is contacted and nothing
// real is used. It prints durations, sizes and counts only.
//
//   NODE_PATH=$(npm root -g) node tools/perf_baseline.cjs [workload ...]
//   node tools/perf_baseline.cjs --dump DIR    (the stress answers, for tools/stress_limits.py)
//
// Workloads (all by default), each measured in a fresh browser context per
// run so every run starts cold:
//   main      Active workflow 2,000 permits (+ its 4,000 Assignments tasks)
//   issued    Issued permits 50,000, one inspection summary each that
//             together count 100,000 completed inspections, 3 contacts each
//   siteplan  Site Plan 2,000 records with 25,000 LM subtasks
//   combined  all of the above in one page
// The page has no bulk list of single inspection results: the database sums
// them into one summary row per issued permit (59d-issued-inspections.js),
// so "100,000 inspection results" is the total those summaries report.
//
// Steps timed: cold load, view switch, search and clearing it, a filter
// (a queue or category), a refresh of one source, a refresh of everything,
// and the JavaScript heap after garbage collection. Each step waits for the
// page's own completion signals (a finished filter pass, a NEW source answer),
// never a fixed delay. BASELINE_RUNS (default 5) sets the repeats; the result
// is the median and the 95th percentile (nearest rank: with 5 runs that is the
// slowest run). BASELINE_OUT=file.json also writes every run. BASELINE_HTML
// measures another built page (an older build, for comparison). Slow is
// reported, never a failure; a page error, a crash or a wrong row count fails
// the run, because a fast partial answer is not a measurement.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), os = require('node:os');
const scale = require('./scale_audit.cjs');
const root = path.join(__dirname, '..');
const fixture = name => fs.readFileSync(path.join(root, 'tests', 'fixtures', name), 'utf8');

const SIZES = {main: 2000, issued: 50000, sitePlan: 2000, siteSubtasks: 25000, smallMain: 20};

// Site Plan: one active LM Agency Verification parent per record and its
// subtasks spread evenly (12 or 13 each for the default sizes), a third of
// them still open, opened inside the one-year window.
function landUseXml(records, subtasks){
  const parts = ['<Report Name="Land Use Active Workflow Tasks" xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks"><TaskTablix><Details_Collection>'];
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) + 'T00:00:00'; };
  let made = 0;
  for (let r = 0; r < records; r++) {
    const rid = 'LNDUSE-2099-' + String(r).padStart(6, '0'), opened = day(5 + r % 300);
    const common = 'Det_RecordId="' + rid + '" Det_AgencyId="MADISON" Det_TID1="99LUP" Det_TID2="00000" Det_TID3="' + String(r).padStart(6, '0') +
      '" Det_TID4="" Det_TID5="" Det_RecordType="Conditional Use" Det_DetailedDescription="Synthetic site plan ' + r +
      '" Det_RecordStatus="Received" Det_RecordOpenDate="' + opened + '" Det_SiteAddress="' + (100 + r) + ' EXAMPLE ST" Det_RespPartyName="Pat Example ' + (r % 200) +
      '" Det_RespPartyOrg="Example Holdings" Det_RespPartyEmail="pat' + (r % 200) + '@example.com" Det_ApplicantName="Sam Test ' + (r % 150) +
      '" Det_ApplicantOrg="Example Design" Det_ApplicantEmail="sam' + (r % 150) + '@example.com"';
    parts.push('<Details ' + common + ' Det_RowSource="Other Active Task" Det_ParentTask="" Det_Task="LM Agency Verification" Det_TaskStatus="In Review"' +
      ' Det_IsActive="Y" Det_IsComplete="N" Det_ActionBy="" Det_ActionByDept="" Det_AssignedTo="Lee Placeholder ' + (r % 12) + '" Det_AssignedDept="Planning"' +
      ' Det_DateAssigned="' + opened + '" Det_DateStatus="' + day(r % 30) + '" Det_Comments="" />');
    const share = Math.floor((r + 1) * subtasks / records) - made;
    for (let s = 0; s < share; s++, made++) {
      const open = (r + s) % 3 === 0;
      parts.push('<Details ' + common + ' Det_RowSource="LM Agency Verification Subtask" Det_ParentTask="LM Agency Verification" Det_Task="Example Agency ' + s +
        '" Det_TaskStatus="' + (open ? 'In Review' : 'Approved') + '" Det_IsActive="' + (open ? 'Y' : 'N') + '" Det_IsComplete="' + (open ? 'N' : 'Y') +
        '" Det_ActionBy="Example Reviewer ' + (s % 20) + '" Det_ActionByDept="Example Agency ' + s + '" Det_AssignedTo="Example Reviewer ' + (s % 20) +
        '" Det_AssignedDept="Example Agency ' + s + '" Det_DateAssigned="' + opened + '" Det_DateStatus="' + day((r + s) % 40) + '" Det_Comments="" />');
    }
  }
  parts.push('</Details_Collection></TaskTablix></Report>');
  return parts.join('');
}

function pageHtml(file){
  let html = fs.readFileSync(file, 'utf8');
  const end = html.lastIndexOf('})();');
  return html.slice(0, end) +
    'window.__b={STATE:STATE,PERF:PERF,passes:0,loads:{}};var bFilter=perfFilter;perfFilter=function(ms){window.__b.passes++;return bFilter(ms);};' +
    'var bSource=perfSource;perfSource=function(id,facts){window.__b.loads[id]=(window.__b.loads[id]||0)+1;return bSource(id,facts);};' +
    html.slice(end);
}

function bodiesFor(workload, html){
  const big = workload === 'combined', mainN = big || workload === 'main' ? SIZES.main : SIZES.smallMain;
  const issuedN = big || workload === 'issued' ? SIZES.issued : 0;
  const siteN = big || workload === 'siteplan' ? SIZES.sitePlan : 0;
  const xml = 'application/xml', b = {
    '/': [html, 'text/html'], '/version': ['perf-baseline', 'text/plain'], '/ping': ['ok', 'text/plain'],
    '/ssrs.xml': [scale.mainXml(mainN), xml], '/db/tasks.xml': [scale.tasksXml(mainN), xml],
    '/historic.xml': [fixture('historic_report.xml'), xml],
    '/landuse.xml': [siteN ? landUseXml(siteN, SIZES.siteSubtasks) : fixture('land_use_report.xml'), xml],
    '/db/issued.xml': [issuedN ? scale.issuedXml(issuedN) : fixture('issued_report.xml'), xml],
  };
  if (issuedN) {
    b['/db/issued_contacts.xml'] = [scale.issuedContactsXml(issuedN), xml];
    b['/db/issued_inspections.xml'] = [scale.issuedInspectionsXml(issuedN), xml];
  }
  return {bodies: b, sizes: {main: mainN, tasks: mainN * 2, issued: issuedN, issuedContacts: issuedN * 3,
    issuedInspectionSummaries: issuedN, completedInspections: issuedN * 2, sitePlanRecords: siteN, sitePlanSubtasks: siteN ? SIZES.siteSubtasks : 0}};
}

async function runOnce(browser, origin, workload, sizes){
  const context = await browser.newContext({viewport: {width: 1600, height: 900}});
  const p = await context.newPage(), errors = [], ms = {}, facts = {};
  p.setDefaultTimeout(+(process.env.BASELINE_STEP_TIMEOUT || 900000));
  p.on('pageerror', e => errors.push(e.message));
  p.on('crash', () => errors.push('page crashed'));
  const cdp = await context.newCDPSession(p);
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const lap = async (name, run) => { if (process.env.BASELINE_TRACE) console.log('step ' + workload + ' ' + name); const s = performance.now(); await run(); await settle(); ms[name] = Math.round(performance.now() - s); };
  const heap = async name => {
    await cdp.send('HeapProfiler.collectGarbage');
    facts[name] = Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6);
  };
  const loads = () => p.evaluate(() => Object.assign({}, window.__b.loads));
  const ok = ids => p.waitForFunction(ids => !document.getElementById('refreshBtn').disabled &&
    ids.every(id => window.__b.STATE.reports && window.__b.STATE.reports[id] && window.__b.STATE.reports[id].ok), ids);
  const fresh = (ids, before) => p.waitForFunction(([ids, before]) => !document.getElementById('refreshBtn').disabled &&
    ids.every(id => (window.__b.loads[id] || 0) > (before[id] || 0)), [ids, before]);
  const search = async text => {
    const before = await p.evaluate(() => window.__b.passes);
    await p.locator('#q').fill(text);
    await p.waitForFunction(b => window.__b.passes > b, before);
  };
  const shown = () => p.evaluate(() => document.querySelectorAll('#list .rec:not(.hidden)').length);
  const view = v => p.locator('input[name=rt][value="' + v + '"]').locator('..').click();
  const section = s => p.locator('input[name=section][value="' + s + '"]').locator('..').click();
  const queue = v => p.evaluate(v => { const q = document.getElementById('queuePreset'); q.value = v; q.dispatchEvent(new Event('change', {bubbles: true})); }, v);
  const refreshOne = async id => {
    const before = await loads();
    if (!await p.evaluate(() => document.getElementById('sourceRefresh').open)) await p.locator('#sourceRefresh summary').click();
    await p.locator('#sourceChoices button[data-source="' + id + '"]').click();
    await fresh([id], before);
  };
  const refreshAll = async ids => { const before = await loads(); await p.locator('#refreshBtn').click(); await fresh(ids, before); };
  const expect = async (what, want) => { const n = await shown(); if (n !== want) throw Error(workload + ': ' + what + ' lists ' + n + ', expected ' + want); };
  try {
    await lap('cold_load', async () => { await p.goto(origin); await ok(['main', 'tasks']); });
    await heap('heap_after_load_mb');
    if (workload === 'main' || workload === 'combined') {
      facts.building_code_rows = await shown();
      if (!facts.building_code_rows) throw Error(workload + ': Building Code lists no permits');
      await lap('view_switch', () => view('zon'));
      await lap('search', () => search('Example Reviewer 7'));
      await lap('search_clear', () => search(''));
      await lap('filter', async () => { const b = await p.evaluate(() => window.__b.passes);
        await p.locator('label.card[data-cat]:not(.card-empty):visible').first().click(); await p.waitForFunction(b => window.__b.passes > b, b); });
      await view('plan');
      await lap('refresh_one', () => refreshOne('tasks'));
      await lap('refresh_all', () => refreshAll(['main', 'tasks']));
    }
    if (workload === 'issued' || workload === 'combined') {
      await lap('issued_open', async () => { await view('issued'); await ok(['issued', 'issuedContacts', 'issuedInspections']); });
      await expect('Issued permits', sizes.issued);
      await lap('issued_filter', async () => { await queue('view:nextinsp');
        await p.waitForFunction(() => document.querySelector('input[name=rt][value=nextinsp]').checked); });
      await lap('issued_view_switch', async () => { await queue('all');
        await p.waitForFunction(() => document.querySelector('input[name=rt][value=issued]').checked); });
      await lap('issued_search', () => search('Example Inspector 7'));
      await lap('issued_search_clear', () => search(''));
      await lap('issued_refresh_one', () => refreshOne('issuedInspections'));
      await lap('issued_refresh_all', () => refreshAll(['issued', 'issuedContacts', 'issuedInspections']));
      await expect('Issued permits after refresh', sizes.issued);
    }
    if (workload === 'siteplan' || workload === 'combined') {
      await lap('siteplan_open', async () => { await section('lu'); await ok(['landuse']); });
      await expect('Site Plan', sizes.sitePlanRecords);
      await lap('siteplan_search', () => search('Lee Placeholder 3'));
      await lap('siteplan_search_clear', () => search(''));
      await lap('siteplan_filter', async () => { const b = await p.evaluate(() => window.__b.passes);
        await p.locator('label.card[data-cat]:not(.card-empty):visible').first().click(); await p.waitForFunction(b => window.__b.passes > b, b); });
      await p.locator('label.card[data-cat]:not(.card-empty):visible').first().click();
      await lap('siteplan_refresh_one', () => refreshOne('landuse'));
      await expect('Site Plan after refresh', sizes.sitePlanRecords);
    }
    await heap('heap_end_mb');
    facts.dom_nodes = await p.evaluate(() => document.getElementsByTagName('*').length);
    facts.parse_ms = await p.evaluate(() => Object.fromEntries(Object.entries(window.__b.PERF.sources)
      .map(([k, v]) => [k, Math.round(v.parseMs || 0)])));
    facts.render_ms = await p.evaluate(() => Math.round(window.__b.PERF.renderMs || 0));
    // 7.11 (plan R4): the last redraw's steps, so a slower redraw shows where.
    facts.render_phases = await p.evaluate(() => Object.fromEntries(Object.entries(window.__b.PERF.phases || {})
      .map(([k, v]) => [k, Math.round(v)])));
    if (errors.length) throw Error(workload + ': ' + errors.join('; '));
    return {ms, facts};
  } finally { await context.close(); }
}

const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const p95 = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };

async function main(){
  // Loaded here so the generators can be tested without a browser.
  const {chromium} = require('playwright');
  const runs = +(process.env.BASELINE_RUNS || 5);
  const picked = process.argv.slice(2).length ? process.argv.slice(2) : ['main', 'issued', 'siteplan', 'combined'];
  for (const w of picked) if (!['main', 'issued', 'siteplan', 'combined'].includes(w)) throw Error('Unknown workload ' + w);
  const htmlFile = process.env.BASELINE_HTML || path.join(root, 'Permit_Review_Dashboard.html');
  const browser = await chromium.launch({headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
  const version = (fs.readFileSync(path.join(root, 'serve_dashboard.py'), 'utf8').match(/^VERSION = "([^"]+)"/m) || [])[1];
  const machine = {cpus: os.cpus().length, model: (os.cpus()[0] || {}).model, memoryGb: Math.round(os.totalmem() / 1e9),
    platform: os.platform() + ' ' + os.release(), node: process.version, browser: 'Chromium ' + browser.version() + ' headless', viewport: '1600x900'};
  const report = {version, date: new Date().toISOString().slice(0, 10), runs, machine, workloads: {}};
  console.log(JSON.stringify({version, runs, machine}));
  try {
    for (const workload of picked) {
      const {bodies, sizes} = bodiesFor(workload, pageHtml(htmlFile));
      const payloadMb = Object.fromEntries(Object.entries(bodies).filter(([k]) => k.endsWith('.xml'))
        .map(([k, [body]]) => [k, Math.round(Buffer.byteLength(body) / 1e5) / 10]));
      const server = http.createServer((q, r) => {
        const hit = bodies[q.url.split('?')[0]];
        if (!hit) { r.writeHead(404, {'Content-Type': 'text/plain'}); return r.end('synthetic unavailable source'); }
        r.writeHead(200, {'Content-Type': hit[1], 'X-Dashboard-Freshness': 'live', 'X-Dashboard-Schema': q.url.split('?')[0] === '/db/issued.xml' ? '3' : '1'});
        r.end(hit[0]);
      });
      await new Promise(r => server.listen(0, '127.0.0.1', r));
      const all = [];
      try {
        for (let i = 0; i < runs; i++) {
          const one = await runOnce(browser, 'http://127.0.0.1:' + server.address().port + '/', workload, sizes);
          all.push(one);
          console.log(JSON.stringify({workload, run: i + 1, ms: one.ms, heap: [one.facts.heap_after_load_mb, one.facts.heap_end_mb]}));
        }
      } finally { server.close(); }
      const keys = Object.keys(all[0].ms).concat(['heap_after_load_mb', 'heap_end_mb', 'render_ms', 'dom_nodes']);
      const summary = Object.fromEntries(keys.map(k => {
        const xs = all.map(a => k in a.ms ? a.ms[k] : a.facts[k]);
        return [k, {median: median(xs), p95: p95(xs)}];
      }));
      report.workloads[workload] = {sizes, payloadMb, summary, parseMsMedian: Object.fromEntries(Object.keys(all[0].facts.parse_ms)
        .map(k => [k, median(all.map(a => a.facts.parse_ms[k] || 0))])), runs: all};
      console.log(JSON.stringify({workload, sizes, payloadMb, summary}));
    }
  } finally { await browser.close(); }
  if (process.env.BASELINE_OUT) fs.writeFileSync(process.env.BASELINE_OUT, JSON.stringify(report, null, 1) + '\n');
  // A Markdown table for docs/PERFORMANCE_BASELINE.md.
  for (const [w, r] of Object.entries(report.workloads)) {
    console.log('\n### ' + w + '\n\n| Step | Median | p95 |\n|---|---:|---:|');
    for (const [k, v] of Object.entries(r.summary)) console.log('| ' + k + ' | ' + v.median + ' | ' + v.p95 + ' |');
  }
}
// --dump DIR writes the combined workload's answers (the plan's stress sizes)
// to DIR, one file per path, for tools/stress_limits.py.
function dump(dir){
  const {bodies, sizes} = bodiesFor('combined', '');
  fs.mkdirSync(dir, {recursive: true});
  for (const [url, [body]] of Object.entries(bodies)) if (url.endsWith('.xml'))
    fs.writeFileSync(path.join(dir, url.slice(1).replace(/\//g, '_')), body);
  fs.writeFileSync(path.join(dir, 'sizes.json'), JSON.stringify(sizes) + '\n');
}
if (require.main === module) {
  if (process.argv[2] === '--dump') dump(process.argv[3]);
  else main().catch(e => { console.error(e); process.exitCode = 1; });
}
module.exports = {landUseXml, bodiesFor, median, p95, dump};
