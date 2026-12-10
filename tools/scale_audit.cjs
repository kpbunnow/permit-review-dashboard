// Manual large-data check (development only; roadmap PERF1, scale audit of
// December 2026). Every request is answered by a local test server with
// synthetic data: no city system is contacted and nothing real is used.
//
// It loads an Assignments-shaped task list at the city's full size (about
// 100,000 records and 244,000 open tasks by default, which leaves about
// 44,000 records listed after the page's own filtering) and times the
// operations that touch every record: the first load, a view switch, a search
// and clearing it, Metrics, My work & team, print layout and Refresh data.
// It prints durations, counts and sizes only. Slow is reported, never a
// failure; a page error or crash fails the run.
//
//   NODE_PATH=tools/browser/node_modules node tools/scale_audit.cjs
//
// SCALE_RECORDS / SCALE_TASKS change the size (SCALE_RECORDS=20000
// SCALE_TASKS=50000 for a quick run); SCALE_PDF=1 also renders the print
// output to a PDF (slow at full size: tens of megabytes).
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), os = require('node:os');
const {chromium} = require('playwright');
const root = path.join(__dirname, '..');
const fixture = name => fs.readFileSync(path.join(root, 'tests', 'fixtures', name), 'utf8');

const TASK_NAMES = ['Plan Review', 'Zoning Review', 'Inspections', 'Permit Issuance',
  'Fire Review', 'Engineering Review', 'Traffic Review', 'Water Review'];

// The Assignments answer, written in pieces (it is tens of megabytes).
function tasksXml(records, tasks){
  const parts = ['<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>'];
  for (let i = 0; i < tasks; i++) {
    const r = i % records, step = (i / records) | 0;
    parts.push('<Details RecordID="BLD-2025-' + String(r).padStart(6, '0') + '" ProcessId="' + (1000 + r) +
      '" StepId="' + step + '" Task="' + TASK_NAMES[step % TASK_NAMES.length] +
      '" Active="Y" Complete="N" AssignedTo="Example Reviewer ' + (i % 40) +
      '" AssignedDate="2025-03-04T00:00:00" AssignedDept="Example Section ' + (i % 12) +
      '" ActionBy="Example Reviewer ' + ((i + 3) % 40) + '" />');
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
    'window.__scale={STATE:STATE,PERF:PERF,passes:0};var scaleFilter=perfFilter;perfFilter=function(ms){window.__scale.passes++;return scaleFilter(ms);};' +
    html.slice(end);
}

async function main(){
  const records = +(process.env.SCALE_RECORDS || 100000), tasks = +(process.env.SCALE_TASKS || 244000);
  console.log(JSON.stringify({machine: {cpus: os.cpus().length, model: (os.cpus()[0] || {}).model,
    memoryGb: Math.round(os.totalmem() / 1e9), platform: os.platform(), node: process.version}}));
  const bodies = {
    '/': [pageHtml(), 'text/html'],
    '/version': ['scale-audit', 'text/plain'],
    '/ping': ['ok', 'text/plain'],
    '/ssrs.xml': [fixture('sample_report.xml'), 'application/xml'],
    '/historic.xml': [fixture('historic_report.xml'), 'application/xml'],
    '/db/issued.xml': [fixture('issued_report.xml'), 'application/xml'],
    '/db/tasks.xml': [tasksXml(records, tasks), 'application/xml'],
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
    console.log(JSON.stringify({records, tasks, payloadMb, after}));

    await lap('view_other', async () => { await p.locator('input[name=rt][value=other]').locator('..').click(); });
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
    await lap('refresh', async () => { await p.locator('#refreshBtn').click(); await p.waitForFunction(() => document.getElementById('refreshBtn').disabled, null, {timeout: 5000}).catch(() => {}); await idle(); });
    const end = await p.evaluate(() => ({heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
      listed: document.querySelectorAll('.rec').length}));
    console.log(JSON.stringify({ms, end, errors}));
    if (errors.length) throw Error(errors.join('; '));
  } finally { await browser.close(); server.close(); }
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = {tasksXml};
