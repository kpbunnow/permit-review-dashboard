// Manual large-data check (development only; roadmap PERF1, scale audit of
// December 2026). Every request is answered by a local test server with
// synthetic data: no city system is contacted and nothing real is used.
//
// It loads a main report and the Assignments task list it is joined with at
// a size well above today's queues (5,000 permits by default, about five
// times the roughly 1,000 staff see, each with an open Plan Review and Zoning
// Review task) and times the operations that touch every record: the first
// load, a view switch, a search and clearing it, Metrics, My work & team,
// print layout and Refresh data. It prints durations, counts and sizes only.
// Slow is reported, never a failure; a page error or crash fails the run.
//
// Until 6.25 it loaded the whole 244,000-task list (every active task, for the
// Other reviews view); 6.26 removed that view and reads only the four review
// tasks, so the size that matters is the main report's.
//
//   NODE_PATH=tools/browser/node_modules node tools/scale_audit.cjs
//
// SCALE_RECORDS changes the size (SCALE_RECORDS=1000 for today's queues,
// 20000 for a stress run); SCALE_PDF=1 also renders the print output to a PDF.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), os = require('node:os');
const {chromium} = require('playwright');
const root = path.join(__dirname, '..');
const fixture = name => fs.readFileSync(path.join(root, 'tests', 'fixtures', name), 'utf8');

const PLAN = ['', 'Assigned for Review', 'Additional Info Required', 'Approved', 'Under Review'];
const ZON = ['', 'Assigned for Review', 'Approved', 'Not Required', 'Additional Info Required'];
const id = r => 'BLD-2025-' + String(r).padStart(6, '0');

// The main report: one row per permit, statuses spread over the cards.
function mainXml(records){
  const parts = ['<Report xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"><Tablix1><Details_Collection>'];
  for (let r = 0; r < records; r++) {
    const day = String(1 + r % 28).padStart(2, '0'), plan = PLAN[r % PLAN.length], zon = ZON[(r >> 1) % ZON.length];
    parts.push('<Details RECORD_ID="' + id(r) + '" ADDR_LINE="' + (100 + r) + ' Example St" DESCRIPTION="Synthetic permit ' + r +
      '" Intake_STATUS_DATE="2026-10-' + day + 'T00:00:00" BALANCE_DUE="' + (r % 7 ? 0 : 125.5) + '" ACTIVE_WORKFLOW="Plan Review"' +
      ' PlanReview_STATUS="' + (plan || 'NULL') + '"' + (plan ? ' PlanReview_ACTION_BY_NAME_FML="Example Reviewer ' + (r % 40) + '" PlanReview_STATUS_DATE="2026-11-' + day + 'T00:00:00"' : '') +
      ' ZoningReview_STATUS="' + (zon || 'NULL') + '"' + (zon ? ' ZoningReview_ACTION_BY_NAME_FML="Example Zoner ' + (r % 12) + '" ZoningReview_STATUS_DATE="2026-11-' + day + 'T00:00:00"' : '') +
      ' Prof_Business_Name="Example Builder ' + (r % 300) + '" Prof_Phone1="60855501' + String(r % 100).padStart(2, '0') + '" Prof_Email="builder' + (r % 300) + '@example.com" />');
  }
  parts.push('</Details_Collection></Tablix1></Report>');
  return parts.join('');
}

// The Assignments answer: an open Plan Review and Zoning Review per permit,
// the only task names it carries since 6.26.
function tasksXml(records){
  const parts = ['<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>'];
  for (let r = 0; r < records; r++) {
    ['Plan Review', 'Zoning Review'].forEach((task, step) => {
      parts.push('<Details RecordID="' + id(r) + '" ProcessId="' + (1000 + r) + '" StepId="' + step + '" Task="' + task +
        '" Active="Y" Complete="N" AssignedTo="Example Reviewer ' + ((r + step) % 40) +
        '" AssignedDate="2025-03-04T00:00:00" AssignedDept="Example Section ' + (r % 12) +
        '" ActionBy="Example Reviewer ' + ((r + 3) % 40) + '" />');
    });
  }
  parts.push('</Details_Collection></Tasks></Report>');
  return parts.join('');
}

// The page, with a counter of completed filter passes (the same hook as
// performance_audit.cjs) so a search is timed to the pass it started.
function pageHtml(){
  let html = fs.readFileSync(path.join(root, 'Permit_Review_Dashboard.html'), 'utf8');
  const end = html.lastIndexOf('})();');
  return html.slice(0, end) +
    'window.__scale={STATE:STATE,PERF:PERF,passes:0,taskLoads:0};var scaleFilter=perfFilter;perfFilter=function(ms){window.__scale.passes++;return scaleFilter(ms);};' +
    'var scaleSource=perfSource;perfSource=function(id,facts){if(id==="tasks")window.__scale.taskLoads++;return scaleSource(id,facts);};' +
    html.slice(end);
}

async function main(){
  const records = +(process.env.SCALE_RECORDS || 5000);
  console.log(JSON.stringify({machine: {cpus: os.cpus().length, model: (os.cpus()[0] || {}).model,
    memoryGb: Math.round(os.totalmem() / 1e9), platform: os.platform(), node: process.version}}));
  const bodies = {
    '/': [pageHtml(), 'text/html'],
    '/version': ['scale-audit', 'text/plain'],
    '/ping': ['ok', 'text/plain'],
    '/ssrs.xml': [mainXml(records), 'application/xml'],
    '/historic.xml': [fixture('historic_report.xml'), 'application/xml'],
    '/db/issued.xml': [fixture('issued_report.xml'), 'application/xml'],
    '/db/tasks.xml': [tasksXml(records), 'application/xml'],
  };
  const payloadMb = Math.round(Buffer.byteLength(bodies['/db/tasks.xml'][0]) / 1e5) / 10;
  const server = http.createServer((q, r) => {
    const hit = bodies[q.url.split('?')[0]];
    if (!hit) { r.writeHead(404, {'Content-Type': 'text/plain'}); return r.end('synthetic unavailable source'); }
    r.writeHead(200, {'Content-Type': hit[1], 'X-Dashboard-Freshness': 'live'}); r.end(hit[0]);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})});
  const errors = [], ms = {};
  try {
    const p = await (await browser.newContext({viewport: {width: 1600, height: 900}})).newPage();
    p.setDefaultTimeout(900000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('crash', () => errors.push('page crashed'));
    const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const lap = async (name, run) => { const s = Date.now(); await run(); await settle(); ms[name] = Date.now() - s; console.log(JSON.stringify({lap: name, ms: ms[name]})); };
    const idle = () => p.waitForFunction(() => !document.getElementById('refreshBtn').disabled &&
      window.__scale.STATE.reports && window.__scale.STATE.reports.tasks && window.__scale.STATE.reports.tasks.ok);
    const search = async text => {
      const before = await p.evaluate(() => window.__scale.passes);
      await p.locator('#q').fill(text);
      await p.waitForFunction(b => window.__scale.passes > b, before);
    };

    await lap('load', async () => { await p.goto(origin); await idle(); });
    const after = await p.evaluate(() => ({
      listed: document.querySelectorAll('.rec').length,
      shown: document.querySelectorAll('.rec:not(.hidden)').length,
      domNodes: document.getElementsByTagName('*').length,
      heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
      storageKb: (() => { let n = 0; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } } catch (e) { return null; } return Math.round(n / 1024); })(),
      parse: Object.fromEntries(Object.entries(window.__scale.PERF.sources).map(([k, v]) => [k, {parseMs: Math.round(v.parseMs || 0), rows: v.rows}])),
      renderMs: Math.round(window.__scale.PERF.renderMs || 0),
    }));
    console.log(JSON.stringify({records, tasks: records * 2, payloadMb, after}));

    await lap('view_zoning', async () => { await p.locator('input[name=rt][value=zon]').locator('..').click(); });
    await lap('search', () => search('Example Reviewer 7'));
    await lap('search_clear', () => search(''));
    await lap('view_building', async () => { await p.locator('input[name=rt][value=plan]').locator('..').click(); });
    await lap('metrics', async () => { await p.locator('#metricsBtn').click(); await p.waitForSelector('#metricsPanel:not(.hidden)'); });
    await p.locator('#metricsBtn').click();
    await lap('work', async () => { await p.locator('#workCenterBtn').click(); await p.waitForSelector('#workCenter:not(.hidden), [data-work-panel]:not(.hidden)', {state: 'attached'}).catch(() => {}); });
    await p.keyboard.press('Escape');
    // Print expands every row (content-visibility is screen only): the time
    // to lay the whole list out for paper, then back.
    await lap('print_layout', async () => {
      await p.emulateMedia({media: 'print'});
      await p.evaluate(() => document.body.getBoundingClientRect().height);
      await p.emulateMedia({media: 'screen'});
    });
    if (process.env.SCALE_PDF) {
      await lap('print_pdf', async () => {
        const out = path.join(os.tmpdir(), 'scale_audit.pdf');
        await p.pdf({path: out});
        console.log(JSON.stringify({pdfMb: Math.round(fs.statSync(out).size / 1e5) / 10}));
        fs.unlinkSync(out);
      });
    }
    // Fast refreshes can finish before Playwright observes a disabled button.
    // Waiting five seconds for that transient state inflated the published
    // 6.26 refresh timing. Require a NEW task answer and completed refresh.
    const taskLoads = await p.evaluate(() => window.__scale.taskLoads);
    await lap('refresh', async () => {
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(before => window.__scale.taskLoads > before &&
        !document.getElementById('refreshBtn').disabled, taskLoads);
      await idle();
    });
    const end = await p.evaluate(() => ({heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
      listed: document.querySelectorAll('.rec').length, taskLoads: window.__scale.taskLoads}));
    if (end.taskLoads !== taskLoads + 1) throw Error('Refresh must commit exactly one new Assignments answer');
    console.log(JSON.stringify({ms, end, errors}));
    if (errors.length) throw Error(errors.join('; '));
  } finally { await browser.close(); server.close(); }
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = {mainXml, tasksXml};
