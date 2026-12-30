// Manual large-data check (development only; roadmap PERF1, scale audit of
// December 2026). Every request is answered by a local test server with
// synthetic data: no city system is contacted and nothing real is used.
//
// It loads a main report and the Assignments task list it is joined with at
// a size well above today's queues (5,000 permits by default, about five
// times the roughly 1,000 staff see, each with an open Plan Review and Zoning
// Review task) and times the operations that touch every record: the first
// load, a view switch, a search and clearing it, Metrics, My Work & Team,
// print layout and Refresh Data. It prints durations, counts and sizes only.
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
// SCALE_ISSUED=40000 (6.38) also answers the Issued Permits list with that
// many permits over twenty years, three contacts each and an inspection summary, and
// times opening it and its
// queues.
// SCALE_INTAKE=5000 (6.55) answers the Online Permits intake list with that
// many records split over Intake, Needs Information and Left At Intake, and
// times opening the tab, each queue, a search, Metrics and a Refresh. It also
// FAILS the run if the chip counts are not exactly the synthetic split, or if
// a failed intake refresh loses the list or does not say so.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), os = require('node:os');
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

// The Issued Permits answer (7.85: twenty years) with inspection summaries spread
// over the queues, and three contacts per permit.
function issuedRow(r){
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) + 'T09:00:00'; };
  const done = r % 5, age = r % 7306;
  return {id: 'ISD-2025-' + String(r).padStart(6, '0'), day, done, age};
}
function issuedXml(records){
  const parts = ['<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits" DashboardSource="database"><Issued><Details_Collection>'];
  for (let r = 0; r < records; r++) {
    const {id, day, age} = issuedRow(r);
    parts.push('<Details RecordID="' + id + '" IssuedDate="' + day(age) + '" Status="Issued" RecordGroup="Permitting" RecordType="Building"' +
      ' RecordSubType="Residential" Address="' + (100 + r) + ' Example Ave" Description="Synthetic issued permit ' + r + '" Balance="0.00"' +
      ' AssignedStaff="Example Inspector ' + (r % 25) + '" />');
  }
  parts.push('</Details_Collection></Issued></Report>');
  return parts.join('');
}
// The inspection summary (6.39: its own companion answer), spread over the queues.
function issuedInspectionsXml(records){
  const parts = ['<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections" DashboardSource="database"><Inspections><Details_Collection>'];
  for (let r = 0; r < records; r++) {
    const {id, day, done, age} = issuedRow(r);
    parts.push('<Details RecordID="' + id + '" InspectionsDone="' + done + '" InspectionsPending="' + (r % 3 ? 0 : 1) + '"' +
      (r % 3 ? '' : ' NextInspectionDate="' + day(-3) + '"') +
      (done ? ' LastInspectionDate="' + day(Math.min(age, r % 90)) + '" LastInspectionType="Example Framing" LastInspectionResult="' + (r % 4 ? 'Approved' : 'Failed') + '"' : '') + ' />');
  }
  parts.push('</Details_Collection></Inspections></Report>');
  return parts.join('');
}
function issuedContactsXml(records){
  const parts = ['<Report xmlns="DashboardIssuedContacts" Name="DashboardIssuedContacts" DashboardSource="database"><Contacts><Details_Collection>'];
  for (let r = 0; r < records; r++) {
    for (let c = 0; c < 3; c++)
      parts.push('<Details RecordID="ISD-2025-' + String(r).padStart(6, '0') + '" Kind="' + ['professional', 'contact', 'application'][c] + '" SortOrder="' + c +
        '" ContactType="Applicant" Name="Pat Example ' + (r % 500) + '" Business="Example Builder ' + (r % 300) + '" Phone="608555010' + c + '" Email="pat' + (r % 500) + '@example.com" />');
  }
  parts.push('</Details_Collection></Contacts></Report>');
  return parts.join('');
}

// The Online Permits intake answer (6.55): record r is Intake (r % 3 == 0),
// Needs Information (1: by task status, or by record status every fourth) or
// Left At Intake (2), with an applicant and a professional on each.
function intakeSplit(records){
  const n = [0, 0, 0];
  for (let r = 0; r < records; r++) n[r % 3]++;
  return {intake: n[0], needinfo: n[1], intakeother: n[2]};
}
function intakeXml(records){
  const parts = ['<Report xmlns="DashboardOnlineIntake" Name="DashboardOnlineIntake" DashboardSource="database"><Intake><Details_Collection>'];
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) + 'T09:00:00'; };
  for (let r = 0; r < records; r++) {
    const kind = r % 3, byRecord = kind === 1 && r % 4 === 1;
    const status = kind === 0 ? 'Online Submittal' : kind === 1 ? (byRecord ? 'Additional Info Required' : 'Pending Payment') : ['In Process', 'Issued', 'Withdrawn'][r % 3 === 2 ? (r >> 2) % 3 : 0];
    parts.push('<Details RecordID="BLDRES-2099-' + String(r).padStart(6, '0') + '" FiledDate="' + day(r % 40) + '" RecordStatus="' + status + '" RecordStatusDate="' + day(r % 30) + '"' +
      ' RecordGroup="Permitting" RecordType="Building" RecordSubType="Residential" RecordCategory="NA" Address="' + (100 + r) + ' Example Ln" Description="Synthetic online submittal ' + r + '" Balance="' + (r % 5 ? '0.00' : '75.00') + '"' +
      (kind === 1 && !byRecord ? ' IntakeStatus="Add&apos;l Info Req&apos;d" IntakeStatusDate="' + day(r % 20) + '" IntakeComment="Synthetic request ' + r + '"' : '') +
      ' ApplicantName="Pat Example ' + (r % 400) + '" ApplicantPhone="60855501' + String(r % 100).padStart(2, '0') + '" ApplicantEmail="pat' + (r % 400) + '@example.com"' +
      ' ProfType="Contractor" ProfBusiness="Example Builder ' + (r % 300) + '" ProfPhone="6085550199" ProfEmail="builder' + (r % 300) + '@example.com" />');
  }
  parts.push('</Details_Collection></Intake></Report>');
  return parts.join('');
}

// The page, with a counter of completed filter passes (the same hook as
// performance_audit.cjs) so a search is timed to the pass it started.
function pageHtml(){
  let html = fs.readFileSync(path.join(root, 'Permit_Review_Dashboard.html'), 'utf8');
  const end = html.lastIndexOf('})();');
  return html.slice(0, end) +
    'window.__scale={rows:listRows,matches:()=>listRows().filter(r=>!r.classList.contains("hidden")),STATE:STATE,PERF:PERF,pageSize:CONFIG.LIST_PAGE_ROWS,passes:0,taskLoads:0};var scaleFilter=perfFilter;perfFilter=function(ms){window.__scale.passes++;return scaleFilter(ms);};' +
    'var scaleSource=perfSource;perfSource=function(id,facts){if(id==="tasks")window.__scale.taskLoads++;if(id==="intake")window.__scale.intakeLoads=(window.__scale.intakeLoads||0)+1;return scaleSource(id,facts);};' +
    html.slice(end);
}

async function main(){
  // Loaded here so the data generators can be required without a browser.
  const {chromium} = require('playwright');
  const {launchOffline} = require('./offline_browser.cjs');
  const records = +(process.env.SCALE_RECORDS || 5000);
  console.log(JSON.stringify({machine: {cpus: os.cpus().length, model: (os.cpus()[0] || {}).model,
    memoryGb: Math.round(os.totalmem() / 1e9), platform: os.platform(), node: process.version}}));
  const bodies = {
    '/': [pageHtml(), 'text/html'],
    '/version': ['scale-audit', 'text/plain'],
    '/ping': ['ok', 'text/plain'],
    '/ssrs.xml': [mainXml(records), 'application/xml'],
    '/historic.xml': [fixture('historic_report.xml'), 'application/xml'],
    '/db/issued.xml': [process.env.SCALE_ISSUED ? issuedXml(+process.env.SCALE_ISSUED) : fixture('issued_report.xml'), 'application/xml'],
    '/db/tasks.xml': [tasksXml(records), 'application/xml'],
  };
  if (process.env.SCALE_ISSUED) {
    bodies['/db/issued_contacts.xml'] = [issuedContactsXml(+process.env.SCALE_ISSUED), 'application/xml'];
    bodies['/db/issued_inspections.xml'] = [issuedInspectionsXml(+process.env.SCALE_ISSUED), 'application/xml'];
  }
  const intakeRecords = +(process.env.SCALE_INTAKE || 0);
  if (intakeRecords) bodies['/db/intake.xml'] = [intakeXml(intakeRecords), 'application/xml'];
  let failIntake = false;
  const payloadMb = Math.round(Buffer.byteLength(bodies['/db/tasks.xml'][0]) / 1e5) / 10;
  const server = http.createServer((q, r) => {
    if (failIntake && q.url.split('?')[0] === '/db/intake.xml') { r.writeHead(503, {'Content-Type': 'text/plain'}); return r.end('synthetic outage'); }
    const hit = bodies[q.url.split('?')[0]];
    if (!hit) { r.writeHead(404, {'Content-Type': 'text/plain'}); return r.end('synthetic unavailable source'); }
    r.writeHead(200, {'Content-Type': hit[1], 'X-Dashboard-Freshness': 'live', 'X-Dashboard-Schema': q.url.split('?')[0] === '/db/issued.xml' ? '3' : '1'}); r.end(hit[0]);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await launchOffline(chromium);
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
      listed: window.__scale.rows().length,
      shown: window.__scale.matches().length,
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
      listed: window.__scale.rows().length, taskLoads: window.__scale.taskLoads}));
    if (end.taskLoads !== taskLoads + 1) throw Error('Refresh must commit exactly one new Assignments answer');
    if (process.env.SCALE_ISSUED) {
      const issuedMb = Math.round(Buffer.byteLength(bodies['/db/issued.xml'][0]) / 1e5) / 10;
      await lap('view_issued', async () => {
        await p.locator('input[name=rt][value=issued]').locator('..').click();
        await p.waitForFunction(() => window.__scale.STATE.reports.issued && window.__scale.STATE.reports.issued.ok &&
          window.__scale.STATE.reports.issuedContacts && window.__scale.STATE.reports.issuedContacts.ok &&
          window.__scale.STATE.reports.issuedInspections && window.__scale.STATE.reports.issuedInspections.ok &&
          !document.getElementById('refreshBtn').disabled);
      });
      // Guard both sides of the optimization. A fast partial result or
      // constructing every offscreen body is a regression. Count matches and
      // capped rows in the logical list, but verify actual bodies in the DOM.
      const initial = await p.evaluate(() => ({
        pageSize: window.__scale.pageSize,
        matches: window.__scale.matches().length,
        opened: document.querySelectorAll('#list .rec:not(.hidden):not(.rec-shell)').length,
        capped: window.__scale.matches().filter(r => r.classList.contains('rec-capped')).length
      }));
      if (initial.matches !== +process.env.SCALE_ISSUED || initial.opened + initial.capped !== initial.matches ||
          initial.opened !== Math.min(initial.matches, initial.pageSize || initial.matches))
        throw Error('Unexpected issued population or batch: ' + JSON.stringify(initial));
      console.log(JSON.stringify({initialIssued: initial}));
      for (const view of ['needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired', 'issued'])
        await lap('queue_' + view, async () => {
          await p.evaluate(v => { const q = document.getElementById('queuePreset'); q.value = v === 'issued' ? 'all' : 'view:' + v; q.dispatchEvent(new Event('change', {bubbles: true})); }, view);
          await p.waitForFunction(v => document.querySelector('input[name=rt][value="' + v + '"]').checked, view);
        });
      const shown = await p.evaluate(() => window.__scale.matches().length);
      if (shown !== initial.matches) throw Error('Returning to Issued Permits lost the full list: ' + shown);
      console.log(JSON.stringify({issued: +process.env.SCALE_ISSUED, issuedMb, shown,
        heapMb: await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null)}));
    }
    if (intakeRecords) {
      const intakeMb = Math.round(Buffer.byteLength(bodies['/db/intake.xml'][0]) / 1e5) / 10, want = intakeSplit(intakeRecords);
      const chips = () => p.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('#queueChips [data-queue-view]'))
        .map(b => [b.getAttribute('data-queue-view'), b.querySelector('.subchip-n, .card-n').textContent])));
      await lap('view_online_permits', async () => {
        await p.locator('input[name=rt][value=issue]').locator('..').click();
        await p.waitForFunction(() => window.__scale.STATE.reports.intake && window.__scale.STATE.reports.intake.ok &&
          !document.getElementById('refreshBtn').disabled && /^\d/.test((document.querySelector('#queueChips [data-queue-view=intake]') || {}).textContent || ''));
      });
      const counted = await chips();
      for (const k of Object.keys(want)) if (+counted[k] !== want[k]) throw Error('Online Permits chip ' + k + ' shows ' + counted[k] + ', expected ' + want[k]);
      for (const view of ['intake', 'needinfo', 'intakeother'])
        await lap('queue_' + view, async () => {
          await p.locator('#queueChips [data-queue-view="' + view + '"]').click();
          await p.waitForFunction(v => document.querySelector('input[name=rt][value="' + v + '"]').checked, view);
          const shown = await p.evaluate(() => window.__scale.matches().length);
          if (shown !== want[view]) throw Error('queue ' + view + ' lists ' + shown + ', expected ' + want[view]);
        });
      await lap('intake_search', () => search('Example Builder 42 Ln'));
      const found = await p.evaluate(() => window.__scale.matches().length);
      await lap('intake_search_clear', () => search(''));
      await lap('intake_metrics', async () => { await p.locator('#metricsBtn').click(); await p.waitForSelector('#metricsPanel:not(.hidden)'); });
      const trend = await p.locator('#metricsPanel').innerText();
      if (!/Daily Counts On This Computer/.test(trend)) throw Error('the intake Metrics panel has no daily counts');
      await p.locator('#metricsBtn').click();
      const loads = await p.evaluate(() => window.__scale.intakeLoads || 0);
      await lap('intake_refresh', async () => {
        await p.locator('#refreshBtn').click();
        await p.waitForFunction(b => (window.__scale.intakeLoads || 0) > b && !document.getElementById('refreshBtn').disabled, loads);
      });
      // Recovery: a failed refresh keeps every listed record and says so.
      const listed = await p.evaluate(() => window.__scale.matches().length);
      failIntake = true;
      await lap('intake_failed_refresh', async () => {
        await p.locator('#refreshBtn').click();
        await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled && window.__scale.STATE.reports.intake &&
          window.__scale.STATE.reports.intake.stale);
      });
      const kept = await p.evaluate(() => window.__scale.matches().length);
      if (kept !== listed) throw Error('a failed intake refresh changed the list from ' + listed + ' to ' + kept);
      failIntake = false;
      await lap('intake_recovered', async () => {
        await p.locator('#refreshBtn').click();
        await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled && window.__scale.STATE.reports.intake &&
          window.__scale.STATE.reports.intake.ok && !window.__scale.STATE.reports.intake.stale);
      });
      console.log(JSON.stringify({intake: intakeRecords, intakeMb, chips: counted, searchFound: found, keptAfterFailure: kept,
        heapMb: await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null)}));
    }
    console.log(JSON.stringify({ms, end, errors}));
    if (errors.length) throw Error(errors.join('; '));
  } finally { await browser.close(); server.close(); }
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = {mainXml, tasksXml, issuedRow, issuedXml, issuedContactsXml, issuedInspectionsXml, intakeXml, intakeSplit};
