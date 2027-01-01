// What staff see, compared between two built pages (development only;
// refactoring plan R7, docs/reviews/REFACTORING_PLAN_7_07.md). Every request
// is answered by a local test server with the synthetic fixtures in
// tests/fixtures/ (and the browser scenarios' shared ones in
// tools/smoke/common.cjs): no city system is contacted and nothing real is
// used. Both pages see exactly the same answers, headers and clock.
//
//   NODE_PATH=$(npm root -g) node tools/compare_releases.cjs OLD.html NEW.html [OUT.json]
//
// COMPARE_KEEP=1 also writes the new page's readings into OUT.json, to check
// that each screen was read (a comparison of two blank screens finds nothing).
//
// An older page comes from git, for example:
//   git show <commit>:Permit_Review_Dashboard.html > old.html
//
// Each scenario loads the page, optionally refreshes it with changed answers,
// then opens every section and every view (queue views through the Queue
// choice) and reads what staff would read there: the status and warning
// lines, the count line, the queue chips and status cards, and the text of
// every listed row in order. The two pages' readings are compared line by
// line; only a number named as the version is ignored (`plain`), and never in
// a record. The rows on the screen can be a part of a long list, so every
// matching record is compared too, as Copy List would give it (`list`: the
// record, its person, status, date and age). Differences are printed, never
// judged: an intended change (named in CHANGELOG.md) and an unintended one
// look alike here, so read each one.
//
// Scenarios: normal, empty sources, stale (old answers), failed sources,
// a failed refresh that keeps the earlier copy, partly loaded (a companion
// and the Assignments list failing), duplicated rows, and a refresh that
// reopens a finished review and a finished LM subtask.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const {xml, historicXml, landUseXml, tasksXml} = require('./smoke/common.cjs');
const root = path.join(__dirname, '..');
const fixture = name => fs.readFileSync(path.join(root, 'tests', 'fixtures', name), 'utf8');

// The page's clock for every scenario (America/Chicago), so ages and "today"
// are the same for both pages.
const NOW = '2026-12-18T10:00:00-06:00';
const ago = hours => new Date(new Date(NOW).getTime() - hours * 3600e3).toISOString();

const certificatesXml = fixture('certificates_report.xml');
const issuedXml = fixture('issued_report.xml'), contactsXml = fixture('issued_contacts.xml'), intakeXml = fixture('intake_report.xml');
// One inspection summary per synthetic issued permit, spread over the queues.
const inspectionsXml = '<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections" DashboardSource="database"><Inspections><Details_Collection>' +
  '<Details RecordID="BLD-2099-00101" InspectionsDone="0" InspectionsPending="0" />' +
  '<Details RecordID="BLD-2099-00102" InspectionsDone="2" InspectionsPending="1" NextInspectionDate="2026-12-21T09:00:00" LastInspectionDate="2026-12-10T09:00:00" LastInspectionType="Example Framing" LastInspectionResult="Approved" />' +
  '<Details RecordID="ZON-2099-00103" InspectionsDone="1" InspectionsPending="0" LastInspectionDate="2026-12-01T09:00:00" LastInspectionType="Example Final" LastInspectionResult="Failed" />' +
  '<Details RecordID="BLD-2099-00105" InspectionsDone="3" InspectionsPending="0" LastInspectionDate="2026-11-20T09:00:00" LastInspectionType="Example Footing" LastInspectionResult="Approved" />' +
  '</Details_Collection></Inspections></Report>';
const issuanceXml = '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection>' +
  '<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="BLDNRI-2099-0001" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" AssignedTo="Example Counter" NoReview="Y" Balance="0" FeeItems="1" FeeNew="0" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />' +
  '<Details RecordGroup="Permitting" RecordType="Building" Active="Y" Complete="N" RecordID="TEST-2026-0004" ProcessId="1" StepId="9" Task="Permit Issuance" Status="Ready" AssignedTo="Example Counter" Balance="25.00" FeeItems="2" FeeNew="1" Holds="0" OtherOpenCount="0" BuildingCount="0" ProfCount="1" />' +
  '</Details_Collection></Issuance></Report>';

const ANSWERS = {'/db/certificates.xml': certificatesXml, '/ssrs.xml': xml, '/historic.xml': historicXml, '/landuse.xml': landUseXml, '/db/tasks.xml': tasksXml,
  '/db/issuance.xml': issuanceXml, '/db/issued.xml': issuedXml, '/db/issued_contacts.xml': contactsXml,
  '/site_approvals.xml': fixture('site_approvals.xml'),
  '/db/certificate_contacts.xml': fixture('certificate_contacts.xml'),
  '/db/issued_inspections.xml': inspectionsXml, '/db/intake.xml': intakeXml};
const FRESHNESS = {'/landuse.xml': 'unknown'};
// Each version's own server answers the schema its page expects; an answer older
// than the page draws a warning no staff member sees. Found by what the page
// says one row of the source is.
const ROW_OF = {'/db/issued.xml': 'one row per issued permit"', '/db/issuance.xml': 'one row per active Permit Issuance task', '/db/tasks.xml': 'one row per active workflow task',
  '/db/intake.xml': 'one row per BLD record with an open Intake task', '/db/certificates.xml': 'one row per issued BLDNRC or BLDNCC permit'};
function schemaOf(html, url){
  const at = ROW_OF[url] ? html.indexOf('grain: "' + ROW_OF[url]) : -1, m = at < 0 ? null : /schema: (\d+)/.exec(html.slice(at, at + 1500));
  return m ? m[1] : '1';
}

const noRows = text => text.replace(/<Details\b[^>]*\/>/g, '');
// The first <Details .../> row containing `marker`, written twice.
const twice = (text, marker) => { const m = text.match(new RegExp('<Details\\b[^>]*' + marker + '[^>]*/>')); return text.replace(m[0], m[0] + m[0]); };
const fail = (status, body) => ({status, body: body || 'synthetic unavailable source'});

const reopenedMain = xml.replace(/(RECORD_ID="TEST-2026-0004"[^>]*?)PlanReview_STATUS="Approved"/g, '$1PlanReview_STATUS="Assigned for Review"');
const reopenedLand = landUseXml.replace(/(Det_Task="Traffic Engineering"[^>]*?)Det_TaskStatus="[^"]*"/, '$1Det_TaskStatus="In Review"')
  .replace(/(Det_Task="Traffic Engineering"[^>]*?)Det_IsActive="N"/, '$1Det_IsActive="Y"')
  .replace(/(Det_Task="Traffic Engineering"[^>]*?)Det_IsComplete="Y"/, '$1Det_IsComplete="N"');

// Each scenario is a list of steps: the first is the load, each later one a
// Refresh. A step maps a path to an answer (text, {status, body} or
// {headers, body}); unnamed paths keep ANSWERS.
const SCENARIOS = {
  normal: [{}],
  empty: [{'/db/certificates.xml': noRows(certificatesXml), '/db/issued.xml': noRows(issuedXml), '/db/issued_contacts.xml': noRows(contactsXml), '/db/issued_inspections.xml': noRows(inspectionsXml),
    '/site_approvals.xml': noRows(ANSWERS['/site_approvals.xml']), '/landuse.xml': noRows(landUseXml), '/db/intake.xml': noRows(intakeXml), '/db/issuance.xml': noRows(issuanceXml), '/historic.xml': noRows(historicXml)}],
  stale: [{'/db/certificates.xml': {headers: {'X-Dashboard-Fetched-At': ago(26)}, body: certificatesXml},
    '/ssrs.xml': {headers: {'X-Dashboard-Fetched-At': ago(72), 'X-Dashboard-Freshness': 'daily copy'}, body: xml},
    '/landuse.xml': {headers: {'X-Dashboard-Fetched-At': ago(30)}, body: landUseXml},
    '/db/issued.xml': {headers: {'X-Dashboard-Fetched-At': ago(26)}, body: issuedXml}}],
  failed: [{'/db/certificates.xml': fail(503), '/historic.xml': fail(500, 'Report server: the report could not run.'), '/landuse.xml': fail(503), '/site_approvals.xml': fail(503),
    '/db/issued.xml': fail(502, 'Database: timed out.'), '/db/intake.xml': fail(504)}],
  failed_refresh: [{}, {'/db/certificates.xml': fail(503), '/ssrs.xml': fail(503), '/landuse.xml': fail(503), '/site_approvals.xml': fail(503), '/db/issued.xml': fail(502)}],
  partly_loaded: [{'/db/tasks.xml': fail(502, 'database unavailable'), '/db/issued_contacts.xml': fail(500), '/db/issued_inspections.xml': fail(504)}],
  duplicated: [{'/db/certificates.xml': twice(certificatesXml, 'BLDNRC-2099-00301'), '/ssrs.xml': twice(xml, 'TEST-2026-0002'), '/db/issued.xml': twice(issuedXml, 'BLD-2099-00102'),
    '/landuse.xml': twice(landUseXml, 'LNDMAP-2026-90002'), '/db/intake.xml': twice(intakeXml, 'BLDRES-2099-00202')}],
  reopened: [{}, {'/ssrs.xml': reopenedMain, '/landuse.xml': reopenedLand}],
};

// What staff read on the screen, as plain text per element.
function readScreen(){
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const text = e => e.innerText.replace(/\s+/g, ' ').trim();
  const out = {};
  ['statusTitle', 'statusMsg', 'statusErr', 'genTimeMeta', 'reportBadges', 'dataWarn', 'viewIncomplete', 'countbar',
   'sourceBanner', 'loadNotice', 'loadFailure', 'emptyState', 'queueChips', 'cardsArea', 'subChips', 'landAdvanceAlert', 'listMore']
    .forEach(id => { const e = document.getElementById(id); if (shown(e) && text(e)) out[id] = text(e); });
  out.rows = Array.from(document.querySelectorAll('#list .rec')).filter(shown).map(text);
  // A section with a page of its own (Action Center, Inspections) has no list rows.
  const panel = ['actionsPanel', 'arrivalsPanel'].map(id => document.getElementById(id)).find(shown);
  if (panel) out.panel = text(panel);
  else if (window.__compareList) out.list = window.__compareList();
  return out;
}

async function settle(p){
  await p.waitForLoadState('networkidle');
  // A tab can trigger a lazy read after the initial networkidle event.
  // Its own retry and batched paint do not disable the global refresh button.
  await p.waitForFunction(() => !document.querySelector('#refreshBtn:disabled, #sourceChoices button[aria-disabled="true"]') &&
    (!window.__comparePaints || !window.__comparePaints.size));
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// Every section and view the page offers, read in turn.
async function readEverything(p){
  const screens = {};
  const sections = await p.$$eval('input[name=section]', els => els.map(e => e.value));
  for (const section of sections.length ? sections : ['']) {
    if (section) { await p.locator('input[name=section][value="' + section + '"]').locator('..').click(); await settle(p); }
    // Only this section's views (each view's label names its section).
    const views = await p.$$eval('input[name=rt]', (els, sec) => els.filter(e => !sec || (e.parentElement.getAttribute('data-section') || sec) === sec)
      .map(e => ({id: e.value, visible: e.parentElement.getClientRects().length > 0})), section);
    const queues = await p.$$eval('#queuePreset option', els => els.map(e => e.value).filter(v => v.indexOf('view:') === 0).map(v => v.slice(5)));
    const checked = () => p.evaluate(() => { const e = document.querySelector('input[name=rt]:checked'); return e ? e.value : ''; });
    // The view the section opens on (a section with one view shows no view choice).
    const current = await checked();
    if (current) screens[(section || 'page') + '/' + current] = await p.evaluate(readScreen);
    for (const v of views) {
      if (screens[(section || 'page') + '/' + v.id]) continue;
      if (v.visible) await p.locator('input[name=rt][value="' + v.id + '"]').locator('..').click();
      else if (queues.indexOf(v.id) >= 0) await p.evaluate(id => { const q = document.getElementById('queuePreset'); q.value = 'view:' + id;
        q.dispatchEvent(new Event('change', {bubbles: true})); }, v.id);
      else continue;
      await settle(p);
      if (await checked() === v.id) screens[(section || 'page') + '/' + v.id] = await p.evaluate(readScreen);
    }
  }
  return screens;
}

async function runScenario(browser, html, steps){
  const context = await browser.newContext({viewport: {width: 1600, height: 900}, timezoneId: 'America/Chicago'});
  const p = await context.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.clock.setFixedTime(new Date(NOW));
  let step = 0;
  const server = http.createServer((q, r) => {
    const url = q.url.split('?')[0];
    if (url === '/') { r.writeHead(200, {'Content-Type': 'text/html'}); return r.end(html); }
    if (url === '/version') { r.writeHead(200, {'Content-Type': 'text/plain'}); return r.end('compare'); }
    if (url === '/ping' || url === '/health') { r.writeHead(200, {'Content-Type': 'text/plain'}); return r.end('ok'); }
    const own = steps[Math.min(step, steps.length - 1)];
    const answer = url in own ? own[url] : ANSWERS[url];
    if (answer === undefined) { r.writeHead(404, {'Content-Type': 'text/plain'}); return r.end('synthetic unavailable source'); }
    if (typeof answer === 'object' && answer.status) { r.writeHead(answer.status, {'Content-Type': 'text/plain'}); return r.end(answer.body); }
    const body = typeof answer === 'object' ? answer.body : answer;
    r.writeHead(200, Object.assign({'Content-Type': 'application/xml', 'X-Dashboard-Freshness': FRESHNESS[url] || 'live',
      'X-Dashboard-Fetched-At': ago(0), 'X-Dashboard-Schema': schemaOf(html, url)}, (typeof answer === 'object' && answer.headers) || {}));
    r.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    await p.goto('http://127.0.0.1:' + server.address().port + '/');
    await settle(p);
    // Views that load their own report on first opening (Issued Permits,
    // Online Permits) are opened once before any refresh, so the refresh
    // covers them too.
    await readEverything(p);
    for (step = 1; step < steps.length; step++) {
      await p.locator('input[name=section][value=bcr]').first().locator('..').click().catch(() => {});
      await settle(p);
      await p.locator('#refreshBtn').click();
      await settle(p);
    }
    const screens = await readEverything(p);
    return {screens, errors};
  } finally { await context.close(); server.close(); }
}

// The page's own version, where the words say that it is one ("Version 7.96",
// "v7.96"). Every other number stays: until 7.97 this took out any 12.34, so a
// balance of $25.00 read the same as $0.00 or $95.00. Never used on a record.
const plain = s => s.replace(/\b(version |v)\d+\.\d{2}\b/gi, '$1N.NN');

// Every matching record, by its number: a record missing from one page is one
// difference, not one for each row after it.
function compareLists(screen, a, b){
  const out = [], at = list => { const m = new Map(); list.forEach(r => m.set(r[0], (m.get(r[0]) || []).concat(r.join(' | ')))); return m; };
  const x = at(a), y = at(b), say = v => v ? v.join(' // ') : '(none)';
  for (const id of new Set([...x.keys(), ...y.keys()])) if (say(x.get(id)) !== say(y.get(id))) out.push({screen, what: 'record ' + id, old: say(x.get(id)), new: say(y.get(id))});
  const order = list => list.map(r => r[0]).join();
  if (!out.length && order(a) !== order(b)) out.push({screen, what: 'order of the records', old: order(a).slice(0, 300), new: order(b).slice(0, 300)});
  return out;
}

function compare(oldRun, newRun){
  const out = [];
  const keys = Array.from(new Set(Object.keys(oldRun.screens).concat(Object.keys(newRun.screens)))).sort();
  for (const k of keys) {
    const a = oldRun.screens[k], b = newRun.screens[k];
    if (!a || !b) { out.push({screen: k, what: 'screen', old: a ? 'shown' : 'absent', new: b ? 'shown' : 'absent'}); continue; }
    // The Action Center and Inspections have no list; their text is compared.
    if (a.rows && !a.list && !b.list && !(a.panel && b.panel)) out.push({screen: k, what: 'complete list not compared', old: 'not given', new: 'not given'});
    for (const field of Array.from(new Set(Object.keys(a).concat(Object.keys(b))))) {
      if (field === 'list') {
        // A page too old to give its list is said, never passed over.
        if (a.list && b.list) out.push(...compareLists(k, a.list, b.list));
        else out.push({screen: k, what: 'complete list not compared', old: a.list ? 'given' : 'not given', new: b.list ? 'given' : 'not given'});
      } else if (field === 'rows') {
        const n = Math.max(a.rows.length, b.rows.length);
        for (let i = 0; i < n; i++) if ((a.rows[i] || '') !== (b.rows[i] || ''))
          out.push({screen: k, what: 'row ' + (i + 1), old: a.rows[i] || '(none)', new: b.rows[i] || '(none)'});
      } else if (plain(a[field] || '') !== plain(b[field] || '')) out.push({screen: k, what: field, old: a[field] || '(none)', new: b[field] || '(none)'});
    }
  }
  return out;
}

// The source button is re-enabled before the batched render runs.
// Observe the actual queue in the local test copies only, and every record
// that matches, drawn or not, in the words of Copy List.
function completeList(){
  var rt = reviewType(), gap = trackFor(rt) === "lu" && typeof siteApprovalGap === "function" && siteApprovalGap();
  return listRows().filter(function(r){ return !r.classList.contains("hidden"); })
    .map(function(r){ return listCopyRow(r, rt, gap).map(function(c){ return String(listCopyCell(c)); }); });
}
function instrument(file, more){
  const marker = 'var _reportPaintBatches = new Map();', html = fs.readFileSync(file, 'utf8');
  if (html.split(marker).length !== 2) throw Error(file + ': not a dashboard page this tool can watch');
  const able = ['listRows', 'listCopyRow', 'listCopyCell'].every(n => html.includes('\nfunction ' + n + '('));
  return html.replace(marker, () => marker + 'window.__comparePaints = _reportPaintBatches;' + (able ? 'window.__compareList = ' + completeList + ';' : '') + (more || ''));
}

async function main(){
  const [oldFile, newFile, outFile] = process.argv.slice(2);
  if (!oldFile || !newFile) throw Error('Usage: node tools/compare_releases.cjs OLD.html NEW.html [OUT.json]');
  const {chromium} = require('playwright');
  const {launchOffline} = require('./offline_browser.cjs');
  const browser = await launchOffline(chromium);
  const oldHtml = instrument(oldFile), newHtml = instrument(newFile);
  const report = {now: NOW, scenarios: {}};
  let total = 0;
  try {
    for (const [name, steps] of Object.entries(SCENARIOS)) {
      const a = await runScenario(browser, oldHtml, steps), b = await runScenario(browser, newHtml, steps);
      const diffs = compare(a, b);
      total += diffs.length;
      report.scenarios[name] = {screens: Object.keys(b.screens).length,
        rows: Object.values(b.screens).reduce((n, s) => n + s.rows.length, 0), oldErrors: a.errors, newErrors: b.errors, differences: diffs};
      if (process.env.COMPARE_KEEP) report.scenarios[name].readings = b.screens;
      console.log('\n## ' + name + ': ' + Object.keys(b.screens).length + ' screens, ' + diffs.length + ' differences' +
        (a.errors.length || b.errors.length ? ' (page errors: old ' + a.errors.length + ', new ' + b.errors.length + ')' : ''));
      for (const d of diffs) console.log('- ' + d.screen + ' ' + d.what + '\n    old: ' + d.old + '\n    new: ' + d.new);
      for (const e of b.errors) console.log('- new page error: ' + e);
    }
  } finally { await browser.close(); }
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1) + '\n');
  console.log('\n' + total + ' differences in ' + Object.keys(SCENARIOS).length + ' scenarios');
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = {SCENARIOS, ANSWERS, compare, compareLists, plain, settle, readEverything, schemaOf, instrument, runScenario};
